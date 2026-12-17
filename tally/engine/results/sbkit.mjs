// Tally engine, results: small helpers shared by the statistics batches of 8 Dec 2026 (ratiostats, moses, audps, lmdiag,
// evalue, platequality, symmetry and later files). Plain JavaScript, no dependency.
// MIT, Copyright (c) 2026 Daniel Brady.
export const MAX_SIZE = 1e75;   // sums of squares stay finite (as describe.mjs)
export const refuse = (analysis, reason, extra = {}) => ({ ok: false, analysis, reason, ...extra });
export const isList = v => Array.isArray(v) || ArrayBuffer.isView(v);
export const fin = v => typeof v === 'number' && Number.isFinite(v);
export const sum = a => { let s = 0; for (const v of a) s += v; return s; };
export const mean = a => sum(a) / a.length;
export const variance = a => { const m = mean(a); let s = 0; for (const v of a) s += (v - m) * (v - m); return s / (a.length - 1); };
export const sd = a => Math.sqrt(variance(a));
export const maxOf = a => { let m = -Infinity; for (const v of a) if (v > m) m = v; return m; };
export const minOf = a => { let m = Infinity; for (const v of a) if (v < m) m = v; return m; };
export const allFinite = a => { for (const v of a) if (!Number.isFinite(v)) return false; return true; };
export const sorted = a => [...a].sort((x, y) => x - y);
export const median = a => { const s = sorted(a), n = s.length; return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2; };
export const plain = v => v !== null && typeof v === 'object' && !isList(v);
// a list of finite numbers no larger than MAX_SIZE -> { values } or { reason }
export function numbers(v, { min = 1 } = {}) {
  if (!isList(v)) return { reason: 'values_missing' };
  const a = Array.from(v);
  if (a.some(x => x === null || x === undefined || (typeof x === 'number' && Number.isNaN(x)))) return { reason: 'missing_values' };
  if (a.some(x => !fin(x))) return { reason: 'values_not_numbers' };
  if (a.some(x => Math.abs(x) > MAX_SIZE)) return { reason: 'values_too_large' };
  if (a.length < min) return { reason: 'too_few_values', min };
  return { values: a };
}
// log of the gamma function (Lanczos, g = 7, n = 9; relative error below 1e-14 for x > 0)
const LG = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059,
  12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
export function lgamma(x) {
  if (x < 0.5) return Math.log(Math.PI / Math.abs(Math.sin(Math.PI * x))) - lgamma(1 - x);
  x -= 1;
  let a = LG[0];
  const t = x + 7.5;
  for (let i = 1; i < 9; i++) a += LG[i] / (x + i);
  return 0.5 * Math.log(2 * Math.PI) + (x + 0.5) * Math.log(t) - t + Math.log(a);
}
// log of n choose k; -Infinity outside 0 <= k <= n
export const lchoose = (n, k) => (k < 0 || k > n || n < 0 ? -Infinity : lgamma(n + 1) - lgamma(k + 1) - lgamma(n - k + 1));
// average ranks (1-based) of a list, and whether any value is tied
export function ranks(a) {
  const idx = a.map((v, i) => i).sort((i, j) => a[i] - a[j]), r = new Array(a.length);
  let tied = false;
  for (let i = 0; i < idx.length;) {
    let j = i;
    while (j + 1 < idx.length && a[idx[j + 1]] === a[idx[i]]) j++;
    if (j > i) tied = true;
    for (let k = i; k <= j; k++) r[idx[k]] = (i + j) / 2 + 1;
    i = j + 1;
  }
  return { ranks: r, tied };
}
// least squares by Householder QR with column pivoting. X: rows of numbers (n x p), y: n numbers.
// -> { coef (null for a column left out), kept (column indexes), rank, fitted, residuals, rss }
export function leastSquares(X, y, tol = 1e-7) {
  const n = X.length, p = n ? X[0].length : 0;
  const A = X.map(r => r.slice()), b = y.slice(), perm = [...Array(p).keys()];
  const norms = Array.from({ length: p }, (_, j) => Math.sqrt(sum(A.map(r => r[j] * r[j]))));
  const scale = norms.map(v => (v > 0 ? v : 1));
  let rank = 0;
  const colNorm = (j, from) => { let s = 0; for (let i = from; i < n; i++) s += A[i][j] * A[i][j]; return Math.sqrt(s); };
  for (let k = 0; k < Math.min(n, p); k++) {
    // pivot: the remaining column with the largest relative norm
    let best = k, bv = -1;
    for (let j = k; j < p; j++) { const v = colNorm(j, k) / scale[perm[j]]; if (v > bv) { bv = v; best = j; } }
    if (bv <= tol) break;
    if (best !== k) { for (const r of A) [r[k], r[best]] = [r[best], r[k]]; [perm[k], perm[best]] = [perm[best], perm[k]]; }
    const alpha = -Math.sign(A[k][k] || 1) * colNorm(k, k);
    const v = new Array(n).fill(0);
    for (let i = k; i < n; i++) v[i] = A[i][k];
    v[k] -= alpha;
    const vv = sum(v.slice(k).map(x => x * x));
    if (vv > 0) {
      for (let j = k; j < p; j++) { let d = 0; for (let i = k; i < n; i++) d += v[i] * A[i][j]; d = 2 * d / vv; for (let i = k; i < n; i++) A[i][j] -= d * v[i]; }
      let d = 0; for (let i = k; i < n; i++) d += v[i] * b[i]; d = 2 * d / vv; for (let i = k; i < n; i++) b[i] -= d * v[i];
    }
    rank = k + 1;
  }
  const z = new Array(rank).fill(0);
  for (let i = rank - 1; i >= 0; i--) { let s = b[i]; for (let j = i + 1; j < rank; j++) s -= A[i][j] * z[j]; z[i] = s / A[i][i]; }
  const coef = new Array(p).fill(null);
  for (let i = 0; i < rank; i++) coef[perm[i]] = z[i];
  const fitted = X.map(r => { let s = 0; for (let j = 0; j < p; j++) if (coef[j] !== null) s += r[j] * coef[j]; return s; });
  const residuals = y.map((v, i) => v - fitted[i]);
  return { coef, kept: perm.slice(0, rank).sort((a, c) => a - c), rank, fitted, residuals, rss: sum(residuals.map(e => e * e)) };
}
