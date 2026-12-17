// Tally engine, results: helpers for statistics batch 10 (8 Dec 2026; population genetics and phylogenetic comparative
// methods): genotype tables, names, seeds, permutations, a symmetric eigen solver and Cholesky. Plain JavaScript.
// MIT, Copyright (c) 2026 Daniel Brady.
//
// The eigen solver is Householder reduction to tridiagonal form followed by the implicit QL method with Wilkinson shifts
// (Golub and Van Loan, Matrix Computations, 4th ed., sections 8.3 and 8.4; the public-domain EISPACK tred2 and tql2 order of
// work). O(n^3), about 9 n^3 flops with vectors.
import { refuse, isList, fin } from './sbkit.mjs';
import { makeRng } from '../ranks/core.mjs';

export const isMissing = v => v === null || v === undefined || (typeof v === 'number' && Number.isNaN(v));

// a seed: a whole number 0 to 2^32 - 1, required -> { seed } or a refusal
export function readSeed(id, seed) {
  if (seed === undefined || seed === null) return refuse(id, 'seed_needed');
  if (!Number.isInteger(seed) || seed < 0 || seed > 4294967295) return refuse(id, 'bad_seed');
  return { seed };
}
// a whole-number option in [lo, hi] with a default -> { value } or a refusal named reason
export function readWhole(id, v, def, lo, hi, reason) {
  if (v === undefined || v === null) return { value: def };
  if (!Number.isInteger(v) || v < lo || v > hi) return refuse(id, reason, { min: lo, max: hi });
  return { value: v };
}
// a list of distinct names (strings, not '__proto__') of length n -> { names } or a refusal
export function readNames(id, v, n, what) {
  if (!isList(v) || v.length !== n) return refuse(id, 'bad_' + what, { needed: n });
  const seen = new Set();
  for (const s of v) {
    if (typeof s !== 'string' || !s.length || s.length > 200) return refuse(id, 'bad_' + what);
    if (s === '__proto__') return refuse(id, 'bad_' + what, { name: s });
    if (seen.has(s)) return refuse(id, 'duplicate_' + what, { name: s });
    seen.add(s);
  }
  return { names: Array.from(v) };
}
// genotypes: rows of 0, 1 or 2 copies (or 0 or 1 with ploidy 1), missing as null -> { G (Float64Array rows, NaN for missing), n, m }
export function readGenotypes(id, G, { ploidy = 2, minRows = 2, minCols = 1, maxCells = 2e7 } = {}) {
  if (!isList(G) || G.length < minRows) return refuse(id, 'genotypes_missing', { minRows });
  if (!isList(G[0])) return refuse(id, 'bad_genotypes');
  const n = G.length, m = G[0].length;
  if (m < minCols) return refuse(id, 'too_few_loci', { min: minCols });
  if (n * m > maxCells) return refuse(id, 'too_large', { cells: n * m, max: maxCells });
  const out = new Array(n);
  for (let i = 0; i < n; i++) {
    const r = G[i];
    if (!isList(r) || r.length !== m) return refuse(id, 'bad_genotypes', { row: i + 1 });
    const a = new Float64Array(m);
    for (let j = 0; j < m; j++) {
      const v = r[j];
      if (isMissing(v)) { a[j] = NaN; continue; }
      if (!Number.isInteger(v) || v < 0 || v > ploidy) return refuse(id, 'bad_genotype', { row: i + 1, locus: j + 1 });
      a[j] = v;
    }
    out[i] = a;
  }
  return { G: out, n, m };
}
// k factorial, or Infinity above 20
export const factorial = k => { let f = 1; for (let i = 2; i <= k; i++) { f *= i; if (f > 1e18) return Infinity; } return f; };
// Visit permutations of 0..k-1: every one (Heap's algorithm, the identity first) when k! <= B, else the identity then B
// random ones (Fisher-Yates with makeRng(seed)). visit(perm) is called with a reused Int32Array. -> { exact, count }
export function permutations(k, B, seed, visit) {
  const p = new Int32Array(k); for (let i = 0; i < k; i++) p[i] = i;
  if (factorial(k) <= B + 1) {
    const c = new Int32Array(k); let count = 1; visit(p);
    for (let i = 1; i < k;) {
      if (c[i] < i) { const j = i % 2 ? c[i] : 0; const t = p[j]; p[j] = p[i]; p[i] = t; visit(p); count++; c[i]++; i = 1; }
      else { c[i] = 0; i++; }
    }
    return { exact: true, count };
  }
  visit(p);
  const rng = makeRng(seed);
  for (let b = 0; b < B; b++) {
    for (let i = 0; i < k; i++) p[i] = i;
    for (let i = k - 1; i > 0; i--) { const j = rng.below(i + 1); const t = p[i]; p[i] = p[j]; p[j] = t; }
    visit(p);
  }
  return { exact: false, count: B + 1 };
}
// Symmetric eigen decomposition of A (array of rows, n x n). -> { values (largest first), vectors (vectors[i][k] = entry i of
// vector k) } or null when the QL iteration does not converge. With wantVectors false only the values are formed.
export function symEigen(A, wantVectors = true) {
  const n = A.length, V = A.map(r => Float64Array.from(r)), d = new Float64Array(n), e = new Float64Array(n);
  for (let j = 0; j < n; j++) d[j] = V[n - 1][j];
  // Householder reduction to tridiagonal form
  for (let i = n - 1; i > 0; i--) {
    let scale = 0, h = 0;
    for (let k = 0; k < i; k++) scale += Math.abs(d[k]);
    if (scale === 0) {
      e[i] = d[i - 1];
      for (let j = 0; j < i; j++) { d[j] = V[i - 1][j]; V[i][j] = 0; V[j][i] = 0; }
    } else {
      for (let k = 0; k < i; k++) { d[k] /= scale; h += d[k] * d[k]; }
      let f = d[i - 1], g = Math.sqrt(h);
      if (f > 0) g = -g;
      e[i] = scale * g; h -= f * g; d[i - 1] = f - g;
      for (let j = 0; j < i; j++) e[j] = 0;
      for (let j = 0; j < i; j++) {
        f = d[j]; V[j][i] = f; g = e[j] + V[j][j] * f;
        for (let k = j + 1; k <= i - 1; k++) { g += V[k][j] * d[k]; e[k] += V[k][j] * f; }
        e[j] = g;
      }
      f = 0;
      for (let j = 0; j < i; j++) { e[j] /= h; f += e[j] * d[j]; }
      const hh = f / (h + h);
      for (let j = 0; j < i; j++) e[j] -= hh * d[j];
      for (let j = 0; j < i; j++) {
        f = d[j]; g = e[j];
        for (let k = j; k <= i - 1; k++) V[k][j] -= f * e[k] + g * d[k];
        d[j] = V[i - 1][j]; V[i][j] = 0;
      }
    }
    d[i] = h;
  }
  // accumulate the transformations
  for (let i = 0; i < n - 1; i++) {
    V[n - 1][i] = V[i][i]; V[i][i] = 1;
    const h = d[i + 1];
    if (h !== 0) {
      for (let k = 0; k <= i; k++) d[k] = V[k][i + 1] / h;
      for (let j = 0; j <= i; j++) {
        let g = 0;
        for (let k = 0; k <= i; k++) g += V[k][i + 1] * V[k][j];
        for (let k = 0; k <= i; k++) V[k][j] -= g * d[k];
      }
    }
    for (let k = 0; k <= i; k++) V[k][i + 1] = 0;
  }
  for (let j = 0; j < n; j++) { d[j] = V[n - 1][j]; V[n - 1][j] = 0; }
  if (n) V[n - 1][n - 1] = 1;
  e[0] = 0;
  // implicit QL on the tridiagonal (d diagonal, e sub-diagonal)
  for (let i = 1; i < n; i++) e[i - 1] = e[i];
  if (n) e[n - 1] = 0;
  let f = 0, tst1 = 0;
  const eps = 2 ** -52;
  for (let l = 0; l < n; l++) {
    tst1 = Math.max(tst1, Math.abs(d[l]) + Math.abs(e[l]));
    let m = l;
    while (m < n) { if (Math.abs(e[m]) <= eps * tst1) break; m++; }
    if (m > l) {
      let iter = 0;
      do {
        if (++iter > 60) return null;
        let g = d[l], p = (d[l + 1] - g) / (2 * e[l]), r = Math.hypot(p, 1);
        if (p < 0) r = -r;
        d[l] = e[l] / (p + r); d[l + 1] = e[l] * (p + r);
        const dl1 = d[l + 1]; let h = g - d[l];
        for (let i = l + 2; i < n; i++) d[i] -= h;
        f += h;
        p = d[m];
        let c = 1, c2 = c, c3 = c, s = 0, s2 = 0;
        const el1 = e[l + 1];
        for (let i = m - 1; i >= l; i--) {
          c3 = c2; c2 = c; s2 = s;
          g = c * e[i]; h = c * p; r = Math.hypot(p, e[i]);
          e[i + 1] = s * r; s = e[i] / r; c = p / r;
          p = c * d[i] - s * g;
          d[i + 1] = h + s * (c * g + s * d[i]);
          if (wantVectors) for (let k = 0; k < n; k++) { const Vk = V[k]; h = Vk[i + 1]; Vk[i + 1] = s * Vk[i] + c * h; Vk[i] = c * Vk[i] - s * h; }
        }
        p = -s * s2 * c3 * el1 * e[l] / dl1;
        e[l] = s * p; d[l] = c * p;
      } while (Math.abs(e[l]) > eps * tst1);
    }
    d[l] += f; e[l] = 0;
  }
  for (let i = 0; i < n; i++) if (!Number.isFinite(d[i])) return null;
  const order = Array.from({ length: n }, (_, i) => i).sort((a, b) => d[b] - d[a]);
  const values = order.map(i => d[i]);
  if (!wantVectors) return { values };
  const vectors = V.map(row => order.map(i => row[i]));
  return { values, vectors };
}
// Cholesky factor (lower, rows as Float64Array) of a symmetric positive definite matrix, or null
export function cholesky(A) {
  const n = A.length, L = Array.from({ length: n }, () => new Float64Array(n));
  for (let i = 0; i < n; i++) {
    const Li = L[i], Ai = A[i];
    for (let j = 0; j <= i; j++) {
      const Lj = L[j]; let s = Ai[j];
      for (let k = 0; k < j; k++) s -= Li[k] * Lj[k];
      if (i === j) { if (!(s > 1e-13 * Math.abs(Ai[i])) || !Number.isFinite(s)) return null; Li[i] = Math.sqrt(s); }
      else Li[j] = s / Lj[j];
    }
  }
  return L;
}
// solve L L' x = b for one vector b
export function cholSolve(L, b) {
  const n = L.length, y = new Float64Array(n);
  for (let i = 0; i < n; i++) { let s = b[i]; const Li = L[i]; for (let k = 0; k < i; k++) s -= Li[k] * y[k]; y[i] = s / Li[i]; }
  for (let i = n - 1; i >= 0; i--) { let s = y[i]; for (let k = i + 1; k < n; k++) s -= L[k][i] * y[k]; y[i] = s / L[i][i]; }
  return y;
}
export const cholLogDet = L => { let s = 0; for (let i = 0; i < L.length; i++) s += 2 * Math.log(L[i][i]); return s; };
// generalised least squares with covariance C (Cholesky factor L given): X rows n x p, y n -> { coef, cov (unscaled (X'C^-1X)^-1),
// resid, rss (r'C^-1 r) } or null when X'C^-1X is singular
export function gls(L, X, y) {
  const n = X.length, p = X[0].length;
  const Xi = Array.from({ length: p }, (_, j) => cholSolve(L, Float64Array.from(X, r => r[j])));   // C^-1 x_j
  const yi = cholSolve(L, Float64Array.from(y));
  const XtX = Array.from({ length: p }, (_, a) => Array.from({ length: p }, (_, b) => { let s = 0; for (let i = 0; i < n; i++) s += X[i][a] * Xi[b][i]; return s; }));
  const Xty = Array.from({ length: p }, (_, a) => { let s = 0; for (let i = 0; i < n; i++) s += X[i][a] * yi[i]; return s; });
  const F = cholesky(XtX); if (!F) return null;
  const cov = Array.from({ length: p }, (_, j) => { const e = new Float64Array(p); e[j] = 1; return Array.from(cholSolve(F, e)); });
  const coef = Array.from(cholSolve(F, Xty));
  const resid = y.map((v, i) => { let f = 0; for (let j = 0; j < p; j++) f += X[i][j] * coef[j]; return v - f; });
  const ri = cholSolve(L, Float64Array.from(resid));
  let rss = 0; for (let i = 0; i < n; i++) rss += resid[i] * ri[i];
  return { coef, cov, resid, rss };
}
// Brent's minimiser of a function of one variable on [a, b] (Brent 1973, chapter 5) -> { x, f }
export function brentMin(fn, a, b, tol = 1e-10) {
  const g = 0.3819660112501051;
  let x = a + g * (b - a), w = x, v = x, fx = fn(x), fw = fx, fv = fx, d = 0, e = 0;
  for (let it = 0; it < 200; it++) {
    const m = 0.5 * (a + b), t1 = tol * Math.abs(x) + 1e-12, t2 = 2 * t1;
    if (Math.abs(x - m) <= t2 - 0.5 * (b - a)) break;
    let useGolden = true;
    if (Math.abs(e) > t1) {
      let r = (x - w) * (fx - fv), q = (x - v) * (fx - fw), p = (x - v) * q - (x - w) * r;
      q = 2 * (q - r); if (q > 0) p = -p; else q = -q;
      if (Math.abs(p) < Math.abs(0.5 * q * e) && p > q * (a - x) && p < q * (b - x)) {
        e = d; d = p / q; const u = x + d; if (u - a < t2 || b - u < t2) d = x < m ? t1 : -t1; useGolden = false;
      }
    }
    if (useGolden) { e = (x < m ? b : a) - x; d = g * e; }
    const u = Math.abs(d) >= t1 ? x + d : x + (d > 0 ? t1 : -t1), fu = fn(u);
    if (fu <= fx) { if (u < x) b = x; else a = x; v = w; fv = fw; w = x; fw = fx; x = u; fx = fu; }
    else { if (u < x) a = u; else b = u;
      if (fu <= fw || w === x) { v = w; fv = fw; w = u; fw = fu; } else if (fu <= fv || v === x || v === w) { v = u; fv = fu; } }
  }
  return { x, f: fx };
}
// minimise on [a, b]: a grid of k points, then Brent in the best cell (the end points are also tried) -> { x, f }
export function gridBrent(fn, a, b, k = 20) {
  let bi = 0, bf = Infinity; const xs = [];
  for (let i = 0; i <= k; i++) { const x = a + (b - a) * i / k, f = fn(x); xs.push(x); if (f < bf) { bf = f; bi = i; } }
  const lo = xs[Math.max(0, bi - 1)], hi = xs[Math.min(k, bi + 1)], r = brentMin(fn, lo, hi);
  return r.f < bf ? r : { x: xs[bi], f: bf };
}
export { fin };
