// Tally engine, results: distance correlation with a permutation test (catalogue row 8.35, first part).
// MIT, Copyright (c) 2026 Daniel Brady. Clean-room, from Szekely, Rizzo and Bakirov (2007) Ann Stat 35:2769-2794 (dCov, dCor,
// double-centred distance matrices), Szekely and Rizzo (2013) J Multivar Anal 117:193-213 (bias-corrected dCor and its t test)
// and Szekely and Rizzo (2014) Ann Stat 42:2382-2412 (U-centring); formulas only. Information beside the planned correlation.
//   a_ij = |x_i - x_j| (Euclidean over the columns of x), A_ij = a_ij - a_i. - a_.j + a.. (row, column and grand means);
//   dCov^2_n = mean(A_ij B_ij); dCor^2 = dCov^2 / sqrt(dVar^2(x) dVar^2(y)); dCor = its square root (0 to 1).
//   Bias-corrected: U-centred A~_ij = a_ij - a_i+ / (n - 2) - a_+j / (n - 2) + a_++ / ((n - 1)(n - 2)) (sums, i != j, diagonal 0);
//   dCov*^2 = sum_{i != j} A~ B~ / (n (n - 3)); R* = dCov*^2(x, y) / sqrt(dCov*^2(x, x) dCov*^2(y, y)) (may be below 0);
//   t = sqrt(v - 1) R* / sqrt(1 - R*^2), v = n (n - 3) / 2, df v - 1, one-sided upper P (Szekely and Rizzo 2013).
//   Permutation test of independence: statistic n dCov^2_n, rows of y permuted (makeRng(seed), Fisher-Yates from the last row),
//   P = (1 + #{T_b >= T}) / (B + 1) (Davison and Hinkley 1997, 4.2.5); a T_b within 1e-12 relative of T counts as >= T.
// Input { x, y }: each a list of numbers or a plain object of columns (multivariate; every column the same length).
// Options: permutations (whole number 0 or 99 to 100000, default 999), seed (needed when permutations > 0).
// Work cap: rows above 2000 refused too_large (two n x n matrices); (permutations + 1) x n^2 above 3e8 refused too_much_work
//   before any matrix is formed (the slowest allowed case is timed in test/sb21.test.mjs).
// Refusals { ok: false, analysis: 'distance_correlation', reason }: numbers() reasons (with column), lengths_differ,
//   bad_column_name, too_many_columns (above 50), too_few_rows (below 5), no_spread (x or y constant, with column),
//   bad_permutations, seed_needed, bad_seed, too_large, too_much_work.
import { refuse, numbers, plain, isList } from './sbkit.mjs';
import { nearConstant } from './zerotest.mjs';
import { makeRng } from '../ranks/core.mjs';
import { guard, badLabel } from './sb21kit.mjs';

const ID = 'distance_correlation', MAX_N = 2000, MAX_WORK = 3e8;
function readCols(v, name) {
  if (isList(v)) { const r = numbers(v); return r.reason ? { reason: r.reason, column: name } : { cols: [r.values] }; }
  if (!plain(v)) return { reason: 'values_missing', column: name };
  const keys = Object.keys(v);
  if (!keys.length) return { reason: 'values_missing', column: name };
  if (keys.length > 50) return { reason: 'too_many_columns', column: name };
  const cols = [];
  for (const k of keys) {
    if (badLabel(k)) return { reason: 'bad_column_name', column: name };
    const r = numbers(v[k]); if (r.reason) return { reason: r.reason, column: name + '.' + k };
    cols.push(r.values);
  }
  return { cols };
}
function distances(cols, n) {
  const a = new Float64Array(n * n);
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
    let s = 0; for (const c of cols) { const d = c[i] - c[j]; s += d * d; }
    a[i * n + j] = a[j * n + i] = Math.sqrt(s);
  }
  return a;
}
// double-centred (V) and U-centred copies of a distance matrix
function centre(a, n) {
  const row = new Float64Array(n); let tot = 0;
  for (let i = 0; i < n; i++) { let s = 0; for (let j = 0; j < n; j++) s += a[i * n + j]; row[i] = s; tot += s; }
  const A = new Float64Array(n * n), U = new Float64Array(n * n);
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    const v = a[i * n + j];
    A[i * n + j] = v - row[i] / n - row[j] / n + tot / (n * n);
    U[i * n + j] = i === j ? 0 : v - row[i] / (n - 2) - row[j] / (n - 2) + tot / ((n - 1) * (n - 2));
  }
  return { A, U };
}
const dot = (P, Q) => { let s = 0; for (let k = 0; k < P.length; k++) s += P[k] * Q[k]; return s; };
// sum_ij A_ij B_{perm i, perm j}
function permDot(A, B, perm, n) {
  let s = 0;
  for (let i = 0; i < n; i++) { const pi = perm[i] * n, ai = i * n; for (let j = 0; j < n; j++) s += A[ai + j] * B[pi + perm[j]]; }
  return s;
}
// for checking: the permutation statistics n dCov^2 for given permutations (lists of row indexes)
export function dcorPermStats({ x, y }, perms) {
  const X = readCols(x, 'x'), Y = readCols(y, 'y'), n = X.cols[0].length;
  const A = centre(distances(X.cols, n), n).A, B = centre(distances(Y.cols, n), n).A;
  return perms.map(p => permDot(A, B, p, n) / n);
}
export function createDcor({ dist }) {
  function dcor(input, options = {}) {
    const q = plain(input) ? input : {}, o = plain(options) ? options : {};
    const Bn = o.permutations === undefined ? 999 : o.permutations;
    if (!(Number.isInteger(Bn) && (Bn === 0 || (Bn >= 99 && Bn <= 100000)))) return refuse(ID, 'bad_permutations');
    if (Bn > 0 && (o.seed === undefined || o.seed === null)) return refuse(ID, 'seed_needed');
    if (Bn > 0 && !(Number.isInteger(o.seed) && o.seed >= 0 && o.seed < 2 ** 32)) return refuse(ID, 'bad_seed');
    const X = readCols(q.x, 'x'); if (X.reason) return refuse(ID, X.reason, { column: X.column });
    const Y = readCols(q.y, 'y'); if (Y.reason) return refuse(ID, Y.reason, { column: Y.column });
    const n = X.cols[0].length;
    if ([...X.cols, ...Y.cols].some(c => c.length !== n)) return refuse(ID, 'lengths_differ');
    if (n < 5) return refuse(ID, 'too_few_rows');
    if (n > MAX_N) return refuse(ID, 'too_large');
    if ((Bn + 1) * n * n > MAX_WORK) return refuse(ID, 'too_much_work');
    if (X.cols.every(nearConstant)) return refuse(ID, 'no_spread', { column: 'x' });
    if (Y.cols.every(nearConstant)) return refuse(ID, 'no_spread', { column: 'y' });
    const cx = centre(distances(X.cols, n), n), cy = centre(distances(Y.cols, n), n), n2 = n * n;
    const vxy = dot(cx.A, cy.A) / n2, vxx = dot(cx.A, cx.A) / n2, vyy = dot(cy.A, cy.A) / n2;
    if (!(vxx > 0) || !(vyy > 0)) return refuse(ID, 'no_spread');
    const dcor2 = Math.max(0, vxy) / Math.sqrt(vxx * vyy);
    const k = n * (n - 3), uxy = dot(cx.U, cy.U) / k, uxx = dot(cx.U, cx.U) / k, uyy = dot(cy.U, cy.U) / k;
    const rStar = uxx > 0 && uyy > 0 ? uxy / Math.sqrt(uxx * uyy) : null;
    const v = n * (n - 3) / 2;
    let tTest = null;
    if (rStar !== null && Math.abs(rStar) < 1) {
      const t = Math.sqrt(v - 1) * rStar / Math.sqrt(1 - rStar * rStar), p2 = dist.tTwoSided(t, v - 1);
      tTest = { t, df: v - 1, p: t > 0 ? p2 / 2 : 1 - p2 / 2 };
    }
    let perm = null;
    if (Bn > 0) {
      const T = n * vxy, rng = makeRng(o.seed), idx = Int32Array.from({ length: n }, (_, i) => i);
      let hits = 0;
      for (let b = 0; b < Bn; b++) {
        for (let i = n - 1; i > 0; i--) { const j = rng.below(i + 1), t = idx[i]; idx[i] = idx[j]; idx[j] = t; }
        const Tb = permDot(cx.A, cy.A, idx, n) / n;
        if (Tb >= T - 1e-12 * Math.abs(T)) hits++;
      }
      perm = { statistic: T, permutations: Bn, seed: o.seed, exceed: hits, p: (hits + 1) / (Bn + 1) };
    }
    return { ok: true, analysis: ID, n, columns: { x: X.cols.length, y: Y.cols.length },
      dcov: Math.sqrt(Math.max(0, vxy)), dvarX: Math.sqrt(vxx), dvarY: Math.sqrt(vyy), dcor: Math.sqrt(dcor2), dcor2,
      biasCorrected: { dcov2: uxy, dcor: rStar, tTest }, permutation: perm, warnings: [] };
  }
  return { dcor: guard(ID, dcor) };
}
