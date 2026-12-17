// Tally engine, results: small helpers for statistics batch 21 (natresp.mjs, ordscale.mjs, dcor.mjs, gme.mjs, interact.mjs,
// mediation.mjs). MIT, Copyright (c) 2026 Daniel Brady. Plain JavaScript, no dependency.
//   chol(A) -> lower factor or null (not positive definite relative to the diagonal); cholSolve(L, r); spdInverse(A) -> inverse or null
//   cdf(link, dist) -> { F, f, df } for 'logit' or 'probit' (F the distribution function, f its density, df the density's slope)
//   guard(id, fn): fn's result, or { ok: false, analysis: id, reason: 'internal_error', detail } when fn throws (no throw escapes)
//   badLabel(k): a column name that is refused ('__proto__', 'constructor', 'prototype', longer than 80, empty)
import { refuse } from './sbkit.mjs';

export function chol(A) {
  const p = A.length, L = Array.from({ length: p }, () => new Float64Array(p));
  for (let j = 0; j < p; j++) {
    let s = A[j][j]; for (let k = 0; k < j; k++) s -= L[j][k] * L[j][k];
    if (!(A[j][j] > 0) || !(s > 1e-12 * A[j][j])) return null;
    L[j][j] = Math.sqrt(s);
    for (let i = j + 1; i < p; i++) { let t = A[i][j]; for (let k = 0; k < j; k++) t -= L[i][k] * L[j][k]; L[i][j] = t / L[j][j]; }
  }
  return L;
}
export function cholSolve(L, r) {
  const p = L.length, z = new Array(p);
  for (let i = 0; i < p; i++) { let s = r[i]; for (let k = 0; k < i; k++) s -= L[i][k] * z[k]; z[i] = s / L[i][i]; }
  for (let i = p - 1; i >= 0; i--) { let s = z[i]; for (let k = i + 1; k < p; k++) s -= L[k][i] * z[k]; z[i] = s / L[i][i]; }
  return z;
}
// inverse of a symmetric positive definite matrix, scaled to unit diagonal first for conditioning; null when not positive definite
export function spdInverse(A) {
  const p = A.length, d = A.map((r, i) => (r[i] > 0 ? 1 / Math.sqrt(r[i]) : NaN));
  if (d.some(v => !Number.isFinite(v))) return null;
  const S = A.map((r, i) => r.map((v, j) => v * d[i] * d[j])), L = chol(S);
  if (!L) return null;
  const inv = Array.from({ length: p }, (_, j) => cholSolve(L, Array.from({ length: p }, (_, i) => +(i === j))));
  return inv.map((r, i) => r.map((v, j) => v * d[i] * d[j]));
}
const SQ2PI = Math.sqrt(2 * Math.PI);
export const phi = x => Math.exp(-0.5 * x * x) / SQ2PI;
export function cdf(link, dist) {
  if (link === 'logit') {
    const F = x => (x >= 0 ? 1 / (1 + Math.exp(-x)) : Math.exp(x) / (1 + Math.exp(x)));
    return { F, f: x => { const e = Math.exp(-Math.abs(x)); return e / ((1 + e) * (1 + e)); }, df: x => { const p = F(x), e = Math.exp(-Math.abs(x)), f = e / ((1 + e) * (1 + e)); return f * (1 - 2 * p); },
      Fc: x => F(-x), q: p => Math.log(p / (1 - p)) };
  }
  return { F: x => dist.normSf(-x), f: phi, df: x => -x * phi(x), Fc: x => dist.normSf(x), q: p => dist.normInv(p) };
}
export function guard(id, fn) {
  return (...args) => { try { return fn(...args); } catch (e) { return refuse(id, 'internal_error', { detail: String((e && e.message) || e).slice(0, 200) }); } };
}
export const badLabel = k => typeof k !== 'string' || !k || k.length > 80 || k === '__proto__' || k === 'constructor' || k === 'prototype';
// the quantile of sorted values at p by rule 7 (linear between order statistics, NumPy's default)
export const q7 = (s, p) => { const h = (s.length - 1) * p, lo = Math.floor(h), hi = Math.min(lo + 1, s.length - 1); return s[lo] + (h - lo) * (s[hi] - s[lo]); };
