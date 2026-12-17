// Tally engine, results: genomic relationship matrix and GBLUP (catalogue row 19.12, part; statistics batch 10, 8 Dec 2026).
// Plain JavaScript. MIT, Copyright (c) 2026 Daniel Brady.
//
//   genomicRelationship({ genotypes, individuals }, { frequencies })
//   gblup({ genotypes, phenotype, individuals }, { h2, frequencies })
//
// VanRaden PM (2008) Efficient methods to compute genomic predictions. J Dairy Sci 91: 4414-4423, method 1:
// Z = M - 2p (M the 0/1/2 count of one allele, p its base frequency), G = Z Z' / (2 sum p (1 - p)). Base frequencies are
// the sample's own (the mean count over typed individuals / 2) unless options.frequencies gives one per marker (each
// strictly between 0 and 1). Missing genotypes: the cell is set to 2p (Z = 0), the mean imputation VanRaden used; the count
// of missing cells is returned. With sample frequencies a marker the same in every typed individual carries no information
// and is left out (named in markersLeftOut); with given frequencies every marker is kept.
//
// GBLUP: y = 1 mu + g + e, g ~ N(0, G sigma_g^2), e ~ N(0, I sigma_e^2), fitted on the individuals with a phenotype
// (training); breeding values for every individual, g_hat = G[all, train] V^-1 (y - 1 mu_hat), V = G[train, train] + delta I,
// delta = (1 - h2) / h2, mu_hat by generalised least squares (Henderson 1975; the same as the mixed model equations). h2 here
// is sigma_g^2 / (sigma_g^2 + sigma_e^2) on the scale of G (genomic heritability). options.h2: a number strictly between 0
// and 1, or 'reml' (the default): restricted maximum likelihood (Patterson and Thompson 1971) maximised over log delta in
// [-12, 12] by a grid and Brent's method, by the spectral form of Kang et al. (2008, EMMA): the REML likelihood is
// computed on an orthonormal basis of the space orthogonal to the intercept, where Q' G Q = U diag(xi) U' and
// l(delta) = -1/2 [(n - 1) log(sum eta^2 / (xi + delta)) + sum log(xi + delta)] + constant, eta = U' Q' y. A boundary
// estimate (h2 near 0 or 1) is named in warnings. Cross-validated prediction accuracy (the rest of row 19.12) is not here.
//
// Refusals: genotypes_missing, bad_genotypes, bad_genotype, too_few_loci, bad_individuals, duplicate_individuals,
// bad_frequencies, no_marker_varies, phenotype_missing, bad_phenotype, too_few_phenotypes, phenotype_no_spread, bad_h2,
// not_positive_definite, reml_failed, too_large.
import { refuse, plain, isList, fin } from './sbkit.mjs';
import { readGenotypes, readNames, isMissing, symEigen, cholesky, cholSolve, gridBrent } from './sb10kit.mjs';

const MAX_N = 3000, MAX_WORK = 1.5e9, MAX_N_GBLUP = 2000, MAX_TRAIN_REML = 500;

function build(id, q, o, maxN) {
  const g = readGenotypes(id, q.genotypes, { minRows: 2, maxCells: 1e7 }); if (g.ok === false) return g;
  const { G, n, m } = g;
  if (n > maxN) return refuse(id, 'too_large', { individuals: n, max: maxN });
  if (n * (n + 1) / 2 * m > MAX_WORK) return refuse(id, 'too_large', { work: n * (n + 1) / 2 * m, max: MAX_WORK });
  let names = null;
  if (q.individuals !== undefined) { const r = readNames(id, q.individuals, n, 'individuals'); if (r.ok === false) return r; names = r.names; }
  let p;
  if (o.frequencies !== undefined) {
    const f = o.frequencies;
    if (!isList(f) || f.length !== m || !Array.from(f).every(v => fin(v) && v > 0 && v < 1)) return refuse(id, 'bad_frequencies', { needed: m });
    p = Float64Array.from(f);
  } else {
    p = new Float64Array(m);
    for (let j = 0; j < m; j++) { let s = 0, c = 0; for (let i = 0; i < n; i++) { const v = G[i][j]; if (!Number.isNaN(v)) { s += v; c++; } } p[j] = c ? s / (2 * c) : NaN; }
  }
  const keep = [], left = [];
  for (let j = 0; j < m; j++) if (p[j] > 0 && p[j] < 1) keep.push(j); else left.push(j);
  if (!keep.length) return refuse(id, 'no_marker_varies');
  const k = keep.length; let scale = 0, missing = 0;
  for (const j of keep) scale += 2 * p[j] * (1 - p[j]);
  const Z = G.map(r => { const z = new Float64Array(k); for (let t = 0; t < k; t++) { const j = keep[t], v = r[j]; if (Number.isNaN(v)) missing++; else z[t] = v - 2 * p[j]; } return z; });
  const K = Array.from({ length: n }, () => new Float64Array(n));
  for (let i = 0; i < n; i++) { const zi = Z[i]; for (let j = 0; j <= i; j++) { const zj = Z[j]; let s = 0; for (let t = 0; t < k; t++) s += zi[t] * zj[t]; K[i][j] = K[j][i] = s / scale; } }
  return { K, n, m, names, p, keep, left, missing, frequencies: o.frequencies !== undefined ? 'given' : 'sample' };
}

export function genomicRelationship(input, options = {}) {
  const id = 'genomic_relationship', q = plain(input) ? input : {}, o = plain(options) ? options : {};
  const b = build(id, q, o, MAX_N); if (b.ok === false) return b;
  const { K, n } = b; let dm = 0, om = 0;
  for (let i = 0; i < n; i++) { dm += K[i][i]; for (let j = 0; j < i; j++) om += K[i][j]; }
  return {
    method: 'vanraden_2008_method_1', frequencies: b.frequencies, individuals: b.names, matrix: K.map(r => Array.from(r)),
    markersUsed: b.keep.length, markersLeftOut: b.left.map(j => j + 1), missingCells: b.missing, missingHandling: 'set_to_2p_mean_imputation',
    meanDiagonal: dm / n, meanOffDiagonal: n > 1 ? om / (n * (n - 1) / 2) : null, alleleFrequencies: Array.from(b.p),
  };
}

export function gblup(input, options = {}) {
  const id = 'gblup', q = plain(input) ? input : {}, o = plain(options) ? options : {};
  const h2opt = o.h2 === undefined ? 'reml' : o.h2;
  if (h2opt !== 'reml' && !(fin(h2opt) && h2opt > 0 && h2opt < 1)) return refuse(id, 'bad_h2');
  const b = build(id, q, o, MAX_N_GBLUP); if (b.ok === false) return b;
  const { K, n } = b, y = q.phenotype;
  if (!isList(y)) return refuse(id, 'phenotype_missing');
  if (y.length !== n) return refuse(id, 'bad_phenotype', { needed: n });
  const train = [];
  for (let i = 0; i < n; i++) { const v = y[i]; if (isMissing(v)) continue; if (!fin(v) || Math.abs(v) > 1e100) return refuse(id, 'bad_phenotype', { row: i + 1 }); train.push(i); }
  const nt = train.length;
  if (nt < 5) return refuse(id, 'too_few_phenotypes', { min: 5 });
  const yt = Float64Array.from(train, i => y[i]);
  let ym = 0; for (const v of yt) ym += v; ym /= nt;
  let ss = 0; for (const v of yt) ss += (v - ym) ** 2;
  if (!(ss > 1e-24 * Math.max(1, ym * ym) * nt)) return refuse(id, 'phenotype_no_spread');
  const Ktt = train.map(i => Float64Array.from(train, j => K[i][j]));
  const warnings = [];
  let delta, reml = null;
  if (h2opt === 'reml') {
    if (nt > MAX_TRAIN_REML) return refuse(id, 'too_large', { training: nt, max: MAX_TRAIN_REML, why: 'reml' });
    // Householder reflector H with H 1 / sqrt(n) = e1: rows 2..n of H span the space orthogonal to the intercept
    const v = new Float64Array(nt).fill(1 / Math.sqrt(nt)); v[0] -= 1; let vv = 0; for (const t of v) vv += t * t;
    const Kv = Ktt.map(r => { let s = 0; for (let j = 0; j < nt; j++) s += r[j] * v[j]; return s; });
    let vKv = 0; for (let i = 0; i < nt; i++) vKv += v[i] * Kv[i];
    const c = 2 / vv, M = [];
    for (let i = 1; i < nt; i++) { const r = new Float64Array(nt - 1); for (let j = 1; j < nt; j++) r[j - 1] = Ktt[i][j] - c * v[i] * Kv[j] - c * Kv[i] * v[j] + c * c * vKv * v[i] * v[j]; M.push(r); }
    let vy = 0; for (let i = 0; i < nt; i++) vy += v[i] * yt[i];
    const Hy = Float64Array.from(yt, (t, i) => t - c * vy * v[i]).subarray(1);
    const e = symEigen(M); if (!e) return refuse(id, 'reml_failed');
    const xi = e.values.map(t => Math.max(t, 0)), eta = xi.map((_, kk) => { let s = 0; for (let i = 0; i < nt - 1; i++) s += e.vectors[i][kk] * Hy[i]; return s; });
    const df = nt - 1;
    const negL = ld => { const d = Math.exp(ld); let a = 0, l = 0; for (let kk = 0; kk < df; kk++) { a += eta[kk] * eta[kk] / (xi[kk] + d); l += Math.log(xi[kk] + d); } return 0.5 * (df * Math.log(a) + l); };
    const r = gridBrent(negL, -12, 12, 48);
    if (!Number.isFinite(r.f)) return refuse(id, 'reml_failed');
    delta = Math.exp(r.x);
    let a = 0; for (let kk = 0; kk < df; kk++) a += eta[kk] * eta[kk] / (xi[kk] + delta);
    const sg = a / df;
    if (r.x > 11.9) warnings.push('h2_estimate_at_lower_boundary');
    if (r.x < -11.9) warnings.push('h2_estimate_at_upper_boundary');
    reml = { sigmaG2: sg, sigmaE2: delta * sg, logLikelihood: -r.f - 0.5 * df * (1 + Math.log(2 * Math.PI / df)) - 0.5 * Math.log(nt) };   // Harville's REML form, with log det(X'V^-1 X)
  } else delta = (1 - h2opt) / h2opt;
  const V = Ktt.map((r, i) => { const s = Float64Array.from(r); s[i] += delta; return s; });
  const L = cholesky(V); if (!L) return refuse(id, 'not_positive_definite');
  const v1 = cholSolve(L, new Float64Array(nt).fill(1)), vy = cholSolve(L, yt);
  let s1 = 0, sy = 0; for (let i = 0; i < nt; i++) { s1 += v1[i]; sy += vy[i]; }
  const mu = sy / s1, alpha = cholSolve(L, Float64Array.from(yt, t => t - mu));
  const bv = Array.from({ length: n }, (_, i) => { let s = 0; for (let t = 0; t < nt; t++) s += K[i][train[t]] * alpha[t]; return s; });
  const inTrain = new Uint8Array(n); for (const i of train) inTrain[i] = 1;
  return {
    method: 'gblup_vanraden_method_1', h2: 1 / (1 + delta), h2Source: h2opt === 'reml' ? 'reml' : 'given', delta, mu,
    reml, individuals: b.names, breedingValues: bv, phenotyped: Array.from(inTrain, t => t === 1), training: nt,
    markersUsed: b.keep.length, missingCells: b.missing, frequencies: b.frequencies, warnings,
  };
}

// REML for y = X b + g + e, g ~ N(0, K sigma_g^2), e ~ N(0, I sigma_e^2), with any fixed-effect matrix X (rows n x p, full
// column rank; statistics batch 13, 8 Dec 2026, for gwas.mjs). Spectral form of Kang et al. (2008, EMMA): with S = I - X(X'X)^-1 X',
// the n - p largest eigenvalues of S (K + I) S are xi + 1 and their vectors U; eta = U'y and
// -2 l(delta) = (n - p) log(sum eta^2 / (xi + delta)) + sum log(xi + delta) + constant; maximised over log delta in [-12, 12]
// by a grid of 48 and Brent's method. -> { delta, sigmaG2, sigmaE2, h2, atBoundary } or null (X not of full rank, eigen failure).
export function remlDelta(K, y, X) {
  const n = K.length, p = X[0].length, df = n - p;
  if (df < 2) return null;
  const Q = [];   // orthonormal basis of the columns of X (modified Gram-Schmidt, two passes)
  for (let j = 0; j < p; j++) {
    const v = Float64Array.from(X, r => r[j]);
    let s0 = 0; for (let i = 0; i < n; i++) s0 += v[i] * v[i]; s0 = Math.sqrt(s0);
    for (let pass = 0; pass < 2; pass++) for (const q of Q) { let d = 0; for (let i = 0; i < n; i++) d += q[i] * v[i]; for (let i = 0; i < n; i++) v[i] -= d * q[i]; }
    let s = 0; for (let i = 0; i < n; i++) s += v[i] * v[i]; s = Math.sqrt(s);
    if (!(s > 1e-9 * s0)) return null;
    for (let i = 0; i < n; i++) v[i] /= s;
    Q.push(v);
  }
  const AQ = Q.map(q => { const r = new Float64Array(n); for (let i = 0; i < n; i++) { let s = q[i]; const Ki = K[i]; for (let k = 0; k < n; k++) s += Ki[k] * q[k]; r[i] = s; } return r; });
  const QAQ = Q.map(a => AQ.map(b => { let s = 0; for (let i = 0; i < n; i++) s += a[i] * b[i]; return s; }));
  // A = K + I; S A S = A - QQ'A - AQQ' + QQ'AQQ' = A + sum_a [Q_a (T_a - AQ_a)' - AQ_a Q_a'], T_a = sum_b (Q'AQ)_ab Q_b
  const T = Q.map((_, a) => { const t = new Float64Array(n); for (let b = 0; b < p; b++) { const c = QAQ[a][b], qb = Q[b]; for (let i = 0; i < n; i++) t[i] += c * qb[i]; } return t; });
  const M = Array.from({ length: n }, () => new Float64Array(n));
  for (let i = 0; i < n; i++) for (let j = 0; j <= i; j++) {
    let s = K[i][j] + (i === j ? 1 : 0);
    for (let a = 0; a < p; a++) s += Q[a][i] * (T[a][j] - AQ[a][j]) - AQ[a][i] * Q[a][j];
    M[i][j] = M[j][i] = s;
  }
  const e = symEigen(M); if (!e) return null;
  const xi = new Float64Array(df), eta = new Float64Array(df);
  for (let k = 0; k < df; k++) { xi[k] = Math.max(e.values[k] - 1, 0); let s = 0; for (let i = 0; i < n; i++) s += e.vectors[i][k] * y[i]; eta[k] = s; }
  const negL = ld => { const d = Math.exp(ld); let a = 0, l = 0; for (let k = 0; k < df; k++) { a += eta[k] * eta[k] / (xi[k] + d); l += Math.log(xi[k] + d); } return 0.5 * (df * Math.log(a) + l); };
  const r = gridBrent(negL, -12, 12, 48);
  if (!Number.isFinite(r.f)) return null;
  const delta = Math.exp(r.x);
  let a = 0; for (let k = 0; k < df; k++) a += eta[k] * eta[k] / (xi[k] + delta);
  const sg = a / df;
  return { delta, sigmaG2: sg, sigmaE2: delta * sg, h2: 1 / (1 + delta),
    atBoundary: r.x > 11.9 ? 'h2_estimate_at_lower_boundary' : r.x < -11.9 ? 'h2_estimate_at_upper_boundary' : null };
}
