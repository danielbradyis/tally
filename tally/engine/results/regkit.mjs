// Tally engine, results: small helpers for the regression and causal rows of statistics batch 11 (8 Dec 2026): named
// columns, symmetric inverses and Wald summaries. Plain JavaScript, no dependency.
// MIT, Copyright (c) 2026 Daniel Brady.
import { numbers, plain, isList } from './sbkit.mjs';

// { name: list } -> { names, cols } or { reason, column }. Names are taken in their given order; '__proto__', an empty
// name or more than maxCols columns are refused; every column must have length n (when n is given) and be finite.
export function namedColumns(rec, { n = null, maxCols = 50, field = 'x', allowEmpty = false } = {}) {
  if (rec === undefined || rec === null) return allowEmpty ? { names: [], cols: [] } : { reason: 'columns_missing', column: field };
  if (!plain(rec)) return { reason: 'columns_not_named', column: field };
  const names = Object.keys(rec);
  if (!names.length && !allowEmpty) return { reason: 'columns_missing', column: field };
  if (names.length > maxCols) return { reason: 'too_many_columns', column: field, max: maxCols };
  const cols = [];
  for (const k of names) {
    if (k === '__proto__' || k === '' || k.length > 200) return { reason: 'bad_name', column: field };
    const v = numbers(rec[k]);
    if (v.reason) return { reason: v.reason, column: k };
    if (n !== null && v.values.length !== n) return { reason: 'lengths_differ', column: k };
    if (n === null) n = v.values.length;
    cols.push(v.values);
  }
  return { names, cols };
}
// a list of finite numbers of length n -> { values } or { reason, column }
export function column(v, field, n = null) {
  const r = numbers(v);
  if (r.reason) return { reason: r.reason, column: field };
  if (n !== null && r.values.length !== n) return { reason: 'lengths_differ', column: field };
  return r;
}
// Gauss-Jordan inverse with partial pivoting; null when singular (pivot below tol times the largest diagonal)
export function invert(M, tol = 1e-12) {
  const n = M.length, A = M.map((r, i) => [...r, ...Array.from({ length: n }, (_, j) => (i === j ? 1 : 0))]);
  let big = 0; for (let i = 0; i < n; i++) big = Math.max(big, Math.abs(M[i][i]));
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
    if (!(Math.abs(A[p][c]) > tol * (big || 1))) return null;
    [A[c], A[p]] = [A[p], A[c]];
    const d = A[c][c];
    for (let k = 0; k < 2 * n; k++) A[c][k] /= d;
    for (let r = 0; r < n; r++) if (r !== c) { const f = A[r][c]; if (f) for (let k = 0; k < 2 * n; k++) A[r][k] -= f * A[c][k]; }
  }
  return A.map(r => r.slice(n));
}
export const matVec = (M, v) => M.map(r => { let s = 0; for (let j = 0; j < v.length; j++) s += r[j] * v[j]; return s; });
// Wald rows: estimate, se, z (or t with df), p, interval at level
const fexp = v => { const e = Math.exp(v); return Number.isFinite(e) && e > 0 ? e : null; };
export function waldRows(names, b, V, dist, level, { df = null, exp = false } = {}) {
  const q = df === null ? -dist.normInv((1 - level) / 2) : dist.tInv(1 - (1 - level) / 2, df);
  return names.map((name, j) => {
    const se = Math.sqrt(Math.max(0, V[j][j])), s = b[j] / se;
    const p = df === null ? 2 * dist.normSf(Math.abs(s)) : dist.tTwoSided(s, df);
    const row = { name, estimate: b[j], se, [df === null ? 'z' : 't']: s, p, interval: [b[j] - q * se, b[j] + q * se] };
    // a ratio that overflows (e.g. an intercept at a calendar-year origin) is null, not Infinity (code review of batch 11)
    if (exp) { row.oddsRatio = fexp(b[j]); row.oddsRatioInterval = [fexp(row.interval[0]), fexp(row.interval[1])]; }
    return row;
  });
}
// cross-validation folds: o.foldIds (whole numbers 1..K, every fold used, length n) or o.folds = K (2..20) with o.seed
// (whole number 0 to 2^32 - 1; a random permutation of the rows by makeRng, row perm[i] in fold i mod K + 1).
// -> { fold: Int32Array of 0-based folds, K, seed } or { reason } (bad_folds, bad_fold_ids, seed_needed, bad_seed, too_few_rows)
export function foldsOf(o, n, makeRng) {
  if (o.foldIds !== undefined) {
    if (!isList(o.foldIds) || o.foldIds.length !== n) return { reason: 'bad_fold_ids' };
    const f = new Int32Array(n); let K = 0;
    for (let i = 0; i < n; i++) { const v = o.foldIds[i]; if (!(Number.isInteger(v) && v >= 1 && v <= 20)) return { reason: 'bad_fold_ids' }; f[i] = v - 1; if (v > K) K = v; }
    const used = new Array(K).fill(0); for (const v of f) used[v]++;
    if (K < 2 || used.some(c => c === 0)) return { reason: 'bad_fold_ids' };
    return { fold: f, K, seed: null };
  }
  const K = o.folds;
  if (!(Number.isInteger(K) && K >= 2 && K <= 20)) return { reason: 'bad_folds' };
  if (K > n) return { reason: 'too_few_rows' };
  if (o.seed === undefined) return { reason: 'seed_needed' };
  if (!isSeed(o.seed)) return { reason: 'bad_seed' };
  const rng = makeRng(o.seed), perm = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i--) { const j = rng.below(i + 1); const t = perm[i]; perm[i] = perm[j]; perm[j] = t; }
  const f = new Int32Array(n); for (let i = 0; i < n; i++) f[perm[i]] = i % K;
  return { fold: f, K, seed: o.seed };
}
// glmnet's summary of fold errors: cvm = mean squared error over all held-out rows, cvsd = sqrt(weighted variance of the
// fold mean squared errors (weights the fold sizes) / (K - 1)). sse[k][l] = sum of squared errors of fold k at setting l.
export function cvSummary(sse, sizes) {
  const K = sse.length, L = sse[0].length, N = sizes.reduce((s, v) => s + v, 0), cvm = [], cvsd = [];
  for (let l = 0; l < L; l++) {
    let m = 0; for (let k = 0; k < K; k++) m += sse[k][l]; m /= N;
    let v = 0; for (let k = 0; k < K; k++) v += sizes[k] * (sse[k][l] / sizes[k] - m) ** 2; v /= N;
    cvm.push(m); cvsd.push(Math.sqrt(v / (K - 1)));
  }
  return { cvm, cvsd };
}
export const levelOf = o => (o.level === undefined ? 0.95 : o.level);
export const goodLevel = l => typeof l === 'number' && l > 0.5 && l < 1;
export const isSeed = s => Number.isInteger(s) && s >= 0 && s <= 4294967295;
export { isList };
