// Tally engine, results: small helpers for the design-of-experiments rows of statistics batch 15 (8 Dec 2026): ordinary
// least squares with its coefficient table and ANOVA parts, log det(X'X), and seeded shuffles. Plain JavaScript.
// MIT, Copyright (c) 2026 Daniel Brady.
import { invert } from './regkit.mjs';
import { plain, isList, fin } from './sbkit.mjs';

// OLS of y on the columns of X (rows), names one per column. -> { coef, vcov, rss, df, sigma2, fitted, residuals, table } or null
// when X'X is singular. table rows: name, estimate, se, t, p, interval (t with df = n - p).
export function ols(X, y, names, dist, level = 0.95) {
  const n = X.length, p = X[0].length;
  if (n <= p) return null;
  const XtX = Array.from({ length: p }, () => new Array(p).fill(0)), Xty = new Array(p).fill(0);
  for (let i = 0; i < n; i++) { const r = X[i]; for (let a = 0; a < p; a++) { Xty[a] += r[a] * y[i]; for (let b = a; b < p; b++) XtX[a][b] += r[a] * r[b]; } }
  for (let a = 0; a < p; a++) for (let b = 0; b < a; b++) XtX[a][b] = XtX[b][a];
  const inv = invert(XtX, 1e-11);
  if (!inv) return null;
  const coef = inv.map(r => r.reduce((s, v, j) => s + v * Xty[j], 0));
  // one refinement step against rounding (residual of the normal equations)
  const res0 = XtX.map((r, a) => Xty[a] - r.reduce((s, v, j) => s + v * coef[j], 0));
  for (let a = 0; a < p; a++) coef[a] += inv[a].reduce((s, v, j) => s + v * res0[j], 0);
  const fitted = X.map(r => r.reduce((s, v, j) => s + v * coef[j], 0)), residuals = y.map((v, i) => v - fitted[i]);
  let rss = 0; for (const e of residuals) rss += e * e;
  const df = n - p, sigma2 = rss / df, vcov = inv.map(r => r.map(v => v * sigma2));
  const q = dist.tInv(1 - (1 - level) / 2, df);
  const table = names.map((name, j) => { const se = Math.sqrt(Math.max(0, vcov[j][j])), t = coef[j] / se;
    return { name, estimate: coef[j], se, t: se > 0 ? t : null, p: se > 0 ? dist.tTwoSided(t, df) : null, interval: [coef[j] - q * se, coef[j] + q * se] }; });
  return { coef, vcov, rss, df, sigma2, fitted, residuals, table, XtXinv: inv };
}
// F row of an ANOVA table
export const fRow = (source, ss, df, msErr, dfErr, dist) => {
  const ms = ss / df, F = msErr > 0 ? ms / msErr : null;
  return { source, df, ss, ms, F, p: F === null ? null : dist.fSf(F, df, dfErr) };
};
// pure error from replicated rows (rows equal to 1e-9 relative): { ss, df }
export function pureError(X, y) {
  const g = new Map();
  X.forEach((r, i) => { const k = r.map(v => Math.round(v * 1e9) / 1e9).join(','); if (!g.has(k)) g.set(k, []); g.get(k).push(y[i]); });
  let ss = 0, df = 0;
  for (const a of g.values()) { if (a.length < 2) continue; const m = a.reduce((s, v) => s + v, 0) / a.length; for (const v of a) ss += (v - m) ** 2; df += a.length - 1; }
  return { ss, df, distinct: g.size };
}
// log det of a symmetric positive definite matrix by Cholesky; -Infinity when not positive definite
export function logDetSpd(M) {
  const n = M.length, L = M.map(r => r.slice());
  let ld = 0;
  for (let j = 0; j < n; j++) {
    let d = L[j][j]; for (let k = 0; k < j; k++) d -= L[j][k] * L[j][k];
    if (!(d > 1e-12 * (Math.abs(M[j][j]) || 1))) return -Infinity;
    const s = Math.sqrt(d); L[j][j] = s; ld += 2 * Math.log(s);
    for (let i = j + 1; i < n; i++) { let v = L[i][j]; for (let k = 0; k < j; k++) v -= L[i][k] * L[j][k]; L[i][j] = v / s; }
  }
  return ld;
}
// Fisher-Yates shuffle in place with rng.below
export function shuffle(a, rng) { for (let i = a.length - 1; i > 0; i--) { const j = rng.below(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; }
// a whole number in [lo, hi] or the default when undefined -> the number, or null when bad
export const intIn = (v, lo, hi, dflt) => (v === undefined ? dflt : Number.isInteger(v) && v >= lo && v <= hi ? v : null);
// names: undefined -> defaults; else a list of k distinct non-empty strings, none '__proto__' -> list or null
export function namesOk(v, k, prefix) {
  if (v === undefined) return Array.from({ length: k }, (_, i) => prefix + (i + 1));
  if (!isList(v) || v.length !== k) return null;
  const a = Array.from(v);
  if (a.some(s => typeof s !== 'string' || s === '' || s === '__proto__' || s.length > 100) || new Set(a).size !== k) return null;
  return a;
}
// { name: list of numbers } with equal lengths -> { names, cols, n } or { reason, column }
export function numericColumns(rec, field, maxCols = 30) {
  if (!plain(rec)) return { reason: 'columns_missing', column: field };
  const names = Object.keys(rec);
  if (!names.length) return { reason: 'columns_missing', column: field };
  if (names.length > maxCols) return { reason: 'too_many_columns', column: field, max: maxCols };
  const cols = []; let n = null;
  for (const k of names) {
    if (k === '__proto__' || k.length > 100) return { reason: 'bad_name', column: field };
    const v = rec[k];
    if (!isList(v)) return { reason: 'values_missing', column: k };
    const a = Array.from(v);
    if (a.some(x => !fin(x) || Math.abs(x) > 1e75)) return { reason: 'values_not_numbers', column: k };
    if (n !== null && a.length !== n) return { reason: 'lengths_differ', column: k };
    n = a.length; cols.push(a);
  }
  return { names, cols, n };
}
