// Tally engine, results: population structure by principal components of genotypes (catalogue row 19.11, part;
// statistics batch 10, 8 Dec 2026). Plain JavaScript. MIT, Copyright (c) 2026 Daniel Brady.
//
//   genotypePca({ genotypes, individuals }, { components, frequency })
//
// Patterson N, Price AL, Reich D (2006) Population structure and eigenanalysis. PLoS Genet 2: e190. For each marker j with
// mean count mu_j over the typed individuals and allele frequency p_j, M[i][j] = (C[i][j] - mu_j) / sqrt(p_j (1 - p_j)),
// 0 for a missing genotype. p_j = (1 + sum C) / (2 + 2 n_j) (the paper's estimate, frequency 'posterior', the default) or
// mean / 2 (frequency 'sample', as scikit-allel's Patterson scaler). A marker the same in every typed individual is left
// out. Eigenvalues are those of M M' / m (m markers used), largest first; scores are U S (the rows of M projected on the
// axes, as scikit-allel's pca coordinates); varianceExplained = eigenvalue / sum of eigenvalues.
// Tracy-Widom statistics (the paper's equations 9 and 10, applied in turn as EIGENSOFT's twstats does): for component k
// the tail lambda_k .. lambda_r of the r non-zero eigenvalues (m' = r - k + 1 of them) gives the effective number of
// markers n' = (m' + 1) (sum lambda)^2 / ((m' - 1) sum lambda^2 - (sum lambda)^2), the statistic l = m' lambda_k / sum lambda,
// mu = (sqrt(n' - 1) + sqrt(m'))^2 / n', sigma = (sqrt(n' - 1) + sqrt(m')) / n' (1 / sqrt(n' - 1) + 1 / sqrt(m'))^(1/3),
// x = (l - mu) / sigma, P = 1 - F1(x), F1 the Tracy-Widom distribution for real matrices, computed as the Fredholm
// determinant det(I - K), K(u, v) = Ai(u + v + x) on (0, infinity) (Ferrari and Spohn 2005), by Gauss-Legendre quadrature
// with 64 nodes (Bornemann 2010); absolute error in P below about 1e-8; a P below 1e-10 is given as null with pBelow 1e-10. Admixture proportions (ADMIXTURE-style) and DAPC
// (the rest of row 19.11) are not here.
//
// Options: components (default 10, 1 to 50, at most r), frequency 'posterior' or 'sample'.
// Refusals: genotypes_missing, bad_genotypes, bad_genotype, too_few_loci, bad_individuals, duplicate_individuals,
// bad_components, bad_frequency, no_marker_varies, eigen_failed, too_large.
import { refuse, plain } from './sbkit.mjs';
import { readGenotypes, readNames, readWhole, symEigen } from './sb10kit.mjs';

const MAX_N = 500, MAX_WORK = 8e8;

// Airy function Ai(x) for x >= -8: Maclaurin series for x <= 5 (absolute error near 1e-13), the asymptotic series above
const C1 = 0.355028053887817239, C2 = 0.258819403792806798;
export function airyAi(x) {
  if (x <= 5) {
    const x3 = x * x * x; let f = 1, g = x, tf = 1, tg = x;
    for (let k = 1; k < 200; k++) {
      tf *= x3 / ((3 * k - 1) * (3 * k)); tg *= x3 / ((3 * k) * (3 * k + 1)); f += tf; g += tg;
      if (Math.abs(tf) + Math.abs(tg) < 1e-18 * (Math.abs(f) + Math.abs(g))) break;
    }
    return C1 * f - C2 * g;
  }
  const z = 2 / 3 * x * Math.sqrt(x); let s = 1, u = 1, best = Infinity;
  for (let k = 1; k < 40; k++) {
    u *= -((6 * k - 5) * (6 * k - 3) * (6 * k - 1)) / ((2 * k - 1) * 216 * k) / z;   // u_k / zeta^k with alternating sign
    if (Math.abs(u) > best) break; best = Math.abs(u); s += u;
  }
  return Math.exp(-z) / (2 * Math.sqrt(Math.PI) * Math.sqrt(Math.sqrt(x))) * s;
}
// Gauss-Legendre nodes and weights on [-1, 1] (Newton's method on the Legendre polynomial)
function gaussLegendre(n) {
  const x = new Float64Array(n), w = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    let z = Math.cos(Math.PI * (i + 0.75) / (n + 0.5)), dp = 0;
    for (let it = 0; it < 100; it++) {
      let p0 = 1, p1 = z;
      for (let k = 2; k <= n; k++) { const p2 = ((2 * k - 1) * z * p1 - (k - 1) * p0) / k; p0 = p1; p1 = p2; }
      dp = n * (z * p1 - p0) / (z * z - 1);
      const dz = p1 / dp; z -= dz; if (Math.abs(dz) < 1e-16) break;
    }
    x[i] = z; w[i] = 2 / ((1 - z * z) * dp * dp);
  }
  return { x, w };
}
const GL = gaussLegendre(64);
// the Tracy-Widom distribution function for real (GOE) matrices, F1(s)
export function tracyWidom1(s) {
  if (!Number.isFinite(s)) return s > 0 ? 1 : 0;
  if (s < -8) return 0;
  if (s > 40) return 1;
  const L = 14 - Math.min(s, 0), n = GL.x.length, u = new Float64Array(n), sw = new Float64Array(n);
  for (let i = 0; i < n; i++) { u[i] = L / 2 * (GL.x[i] + 1); sw[i] = Math.sqrt(L / 2 * GL.w[i]); }
  const A = Array.from({ length: n }, (_, i) => Float64Array.from({ length: n }, (_, j) => (i === j ? 1 : 0) - sw[i] * airyAi(u[i] + u[j] + s) * sw[j]));
  let det = 1;   // LU with partial pivoting
  for (let k = 0; k < n; k++) {
    let p = k; for (let i = k + 1; i < n; i++) if (Math.abs(A[i][k]) > Math.abs(A[p][k])) p = i;
    if (p !== k) { const t = A[p]; A[p] = A[k]; A[k] = t; det = -det; }
    const d = A[k][k]; det *= d; if (d === 0) return 0;
    for (let i = k + 1; i < n; i++) { const f = A[i][k] / d; if (f) for (let j = k + 1; j < n; j++) A[i][j] -= f * A[k][j]; }
  }
  return Math.min(1, Math.max(0, det));
}
// Tracy-Widom test of each leading eigenvalue in turn (Patterson et al. 2006)
export function twTests(values, count) {
  const out = [], r = values.length;
  for (let k = 0; k < count; k++) {
    const t = values.slice(k), mm = t.length;
    let s1 = 0, s2 = 0; for (const v of t) { s1 += v; s2 += v * v; }
    const dn = mm * s2 - s1 * s1, np = dn > 0 ? (mm + 2) * s1 * s1 / dn : null;   // Patterson et al. 2006 eq. 10 with mm eigenvalues (as EIGENSOFT dotwcalc; science review of batch 10)
    if (mm < 3 || np === null || !(np > 1)) { out.push({ component: k + 1, statistic: null, p: null, effectiveMarkers: np }); continue; }
    const l = mm * t[0] / s1, a = Math.sqrt(np - 1) + Math.sqrt(mm), mu = a * a / np, sg = a / np * Math.cbrt(1 / Math.sqrt(np - 1) + 1 / Math.sqrt(mm));
    const x = (l - mu) / sg;
    const P = 1 - tracyWidom1(x);   // below 1e-10 the quadrature cannot resolve P: given as a bound
    out.push({ component: k + 1, statistic: x, p: P < 1e-10 ? null : P, pBelow: P < 1e-10 ? 1e-10 : null, effectiveMarkers: np });
  }
  return out;
}

export function genotypePca(input, options = {}) {
  const id = 'genotype_pca', q = plain(input) ? input : {}, o = plain(options) ? options : {};
  const freq = o.frequency === undefined ? 'posterior' : o.frequency;
  if (freq !== 'posterior' && freq !== 'sample') return refuse(id, 'bad_frequency');
  const cq = readWhole(id, o.components, 10, 1, 50, 'bad_components'); if (cq.ok === false) return cq;
  const g = readGenotypes(id, q.genotypes, { minRows: 4, maxCells: 1e7 }); if (g.ok === false) return g;
  const { G, n, m } = g;
  if (n > MAX_N) return refuse(id, 'too_large', { individuals: n, max: MAX_N });
  if (n * (n + 1) / 2 * m > MAX_WORK) return refuse(id, 'too_large', { work: n * (n + 1) / 2 * m, max: MAX_WORK });
  let names = null;
  if (q.individuals !== undefined) { const r = readNames(id, q.individuals, n, 'individuals'); if (r.ok === false) return r; names = r.names; }
  const keep = [], mu = [], sd = [], left = [];
  let missing = 0;
  for (let j = 0; j < m; j++) {
    let s = 0, c = 0, lo = Infinity, hi = -Infinity;
    for (let i = 0; i < n; i++) { const v = G[i][j]; if (Number.isNaN(v)) { missing++; continue; } s += v; c++; if (v < lo) lo = v; if (v > hi) hi = v; }
    if (!c || lo === hi) { left.push(j + 1); continue; }
    const p = freq === 'posterior' ? (1 + s) / (2 + 2 * c) : s / (2 * c);
    keep.push(j); mu.push(s / c); sd.push(Math.sqrt(p * (1 - p)));
  }
  const k = keep.length;
  if (!k) return refuse(id, 'no_marker_varies');
  const M = G.map(r => { const z = new Float64Array(k); for (let t = 0; t < k; t++) { const v = r[keep[t]]; z[t] = Number.isNaN(v) ? 0 : (v - mu[t]) / sd[t]; } return z; });
  const X = Array.from({ length: n }, () => new Float64Array(n));
  for (let i = 0; i < n; i++) { const a = M[i]; for (let j = 0; j <= i; j++) { const b = M[j]; let s = 0; for (let t = 0; t < k; t++) s += a[t] * b[t]; X[i][j] = X[j][i] = s / k; } }
  const e = symEigen(X); if (!e) return refuse(id, 'eigen_failed');
  const tol = 1e-10 * Math.max(e.values[0], 0);
  const r = e.values.filter(v => v > tol).length;
  if (r < 1) return refuse(id, 'no_marker_varies');
  const nc = Math.min(cq.value, r), vals = e.values.slice(0, r);
  let total = 0; for (const v of vals) total += v;
  const scores = Array.from({ length: n }, (_, i) => Array.from({ length: nc }, (_, c) => e.vectors[i][c] * Math.sqrt(vals[c] * k)));
  // a fixed sign for each axis: the entry of largest absolute value is positive
  for (let c = 0; c < nc; c++) { let bi = 0; for (let i = 1; i < n; i++) if (Math.abs(scores[i][c]) > Math.abs(scores[bi][c])) bi = i; if (scores[bi][c] < 0) for (let i = 0; i < n; i++) scores[i][c] = -scores[i][c]; }
  return {
    method: 'patterson_price_reich_2006', frequency: freq, individuals: names, markersUsed: k, markersLeftOut: left, missingCells: missing,
    eigenvalues: vals, varianceExplained: vals.slice(0, nc).map(v => v / total), scores, components: nc,
    tracyWidom: twTests(vals, Math.min(nc, Math.max(r - 2, 0))),
    notes: ['admixture_proportions_not_estimated_here'],
  };
}
