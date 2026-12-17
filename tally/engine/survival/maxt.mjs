// Multivariate t rectangle probabilities and max-|t| quantiles for any correlation, singular ones
// included (all pairwise differences of k groups: k(k-1)/2 contrasts of rank k-1), for the
// simultaneous intervals of the clustered Cox fit (survival.mjs, clusterMaxT).
// MIT, Copyright (c) 2026 Daniel Brady. No eval, no generated code, no dependency.
//
// Written from the papers, not from any program:
//   Genz 1992 (J. Comput. Graph. Statist. 1: 141-149); Genz and Bretz 2002 (J. Comput. Graph.
//   Statist. 11: 950-971) and 2009 (Lecture Notes in Statistics 195), section 4.1.3: the
//   sequential conditioning transformation on the Cholesky factor, a randomised Richtmyer lattice
//   (square roots of primes, baker's transform, 12 random shifts, error 3.5 standard errors), and
//   singular correlation through a rank-revealing (pivoted) Cholesky factor in which each
//   dependent row joins the variable of its last non-zero entry, its limits intersected with that
//   variable's limits.
// ../distributions/module/tally_mvt.mjs does the non-singular case and refuses singular ones; this
// file is kept in survival/ because only the clustered Cox uses it (AGENTS.md folder rule).
//
// createMaxT(B) takes the loaded tally_dist functions (norm_cdf, norm_quantile, chi2_quantile,
// t_quantile, t_isf, norm_isf); loadMaxT() loads them first. The result:
//   mvtCdf(lower, upper, corr, df, options)   { value, error, points, converged, rank }
//   maxtCdf(c, corr, df, sides, options)       P(max |T_i| <= c) (sides 2) or P(max T_i <= c) (sides 1)
//   maxtQuantile(p, corr, df, sides, options)  { value, error, points, converged, rank }; converged:
//                                              error (in c) at most 1e-3; the error is an estimate
//                                              (probability error at the bracket midpoint / slope at the root)
// df > 0 (Infinity: normal). options: { abseps: 1e-5, maxpts: 4e6, seed: 20261119 }; same seed,
// same answer. Bad input or an integral that does not settle gives NaN, never a best guess.
import { load as loadDist } from '../distributions/module/tally_dist.mjs';

const RANK_TOL = 1e-10, DEP_TOL = 1e-9, SHIFTS = 12;
const isNum = (x) => typeof x === 'number';
function xorshift(seed) {
  let x = (seed >>> 0) || 1;
  return () => { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x / 4294967296; };
}
function primes(n) {
  const out = [];
  for (let c = 2; out.length < n; c++) if (out.every((p) => c % p !== 0)) out.push(c);
  return out;
}

// Rank-revealing Cholesky of a correlation matrix with diagonal pivoting: rows (in pivot order)
// of L, r columns. The first r rows are lower triangular; each later row depends on the first r.
// Each row joins the variable (column) of its last entry above DEP_TOL. Null when not a correlation.
export function pivotedFactor(corr) {
  const k = corr.length, A = corr.map((row) => row.slice()), order = [...Array(k).keys()], L = Array.from({ length: k }, () => new Float64Array(k));
  let r = 0;
  for (let j = 0; j < k; j++) {
    let best = j;
    for (let i = j + 1; i < k; i++) if (A[order[i]][order[i]] > A[order[best]][order[best]]) best = i;
    [order[j], order[best]] = [order[best], order[j]];
    const piv = A[order[j]][order[j]];
    if (!(piv > RANK_TOL)) break;
    const d = Math.sqrt(piv), pj = order[j];
    L[pj][j] = d;
    for (let i = j + 1; i < k; i++) { const pi = order[i]; L[pi][j] = A[pi][pj] / d; }
    for (let i = j + 1; i < k; i++) { const pi = order[i]; for (let m = j + 1; m < k; m++) { const pm = order[m]; A[pi][pm] -= L[pi][j] * L[pm][j]; } }
    r++;
  }
  if (r === 0) return null;
  const rows = order.map((o) => ({ index: o, l: Array.from(L[o].slice(0, r)) }));
  const groups = Array.from({ length: r }, () => []);
  for (const row of rows) {
    let last = -1;
    for (let j = 0; j < r; j++) if (Math.abs(row.l[j]) > DEP_TOL) last = j;
    // a row whose norm is not 1 is not reproduced by the factor: the matrix was not positive semidefinite
    const norm = row.l.reduce((s, v) => s + v * v, 0);
    if (last < 0 || Math.abs(norm - 1) > 1e-7) return null;
    groups[last].push(row);
  }
  return { rank: r, groups };
}

export function createMaxT(B) {
  const Phi = (x) => (x === Infinity ? 1 : x === -Infinity ? 0 : B.norm_cdf(x)), PhiInv = B.norm_quantile;
  const okCorr = (corr) => Array.isArray(corr) && corr.length > 0 && corr.length <= 500
    && corr.every((row, i) => Array.isArray(row) && row.length === corr.length && Math.abs(row[i] - 1) <= 1e-10
      && row.every((v, j) => isNum(v) && Math.abs(v - corr[j][i]) <= 1e-10 && Math.abs(v) <= 1 + 1e-10));
  const okDf = (df) => df === Infinity || (isNum(df) && df > 0 && df <= 1e6);

  // A fixed lattice rule: N points per shift. Returns the M shift means; the estimate is their mean.
  function lattice(F, lower, upper, df, N, seed) {
    const { rank, groups } = F, finite = df !== Infinity, off = finite ? 1 : 0, dims = rank - 1 + off;
    const one = (w) => {
      const s = finite ? Math.sqrt(B.chi2_quantile(Math.min(1 - 1e-16, Math.max(1e-300, w[0])), df) / df) : 1;
      const y = new Float64Array(rank);
      let f = 1;
      for (let j = 0; j < rank; j++) {
        let a = -Infinity, b = Infinity;
        for (const row of groups[j]) {
          let t = 0;
          for (let m = 0; m < j; m++) t += row.l[m] * y[m];
          const lj = row.l[j], lo = (s * lower[row.index] - t) / lj, hi = (s * upper[row.index] - t) / lj;
          const lo2 = lj > 0 ? lo : hi, hi2 = lj > 0 ? hi : lo;
          if (lo2 > a) a = lo2;
          if (hi2 < b) b = hi2;
        }
        const d = Phi(a), e = Phi(b);
        if (!(e > d)) return 0;
        f *= e - d;
        if (j < rank - 1) y[j] = PhiInv(Math.min(1 - 1e-16, Math.max(1e-300, d + w[j + off] * (e - d))));
      }
      return f;
    };
    if (dims === 0) { const v = one([]); return { means: new Array(SHIFTS).fill(v) }; }
    const root = primes(dims).map(Math.sqrt), rand = xorshift(seed), w = new Float64Array(dims), means = [];
    for (let m = 0; m < SHIFTS; m++) {
      const shift = root.map(() => rand());
      let sum = 0;
      for (let i = 1; i <= N; i++) {
        for (let j = 0; j < dims; j++) { const v = i * root[j] + shift[j]; w[j] = Math.abs(2 * (v - Math.floor(v)) - 1); }
        sum += one(w);
      }
      means.push(sum / N);
    }
    return { means };
  }
  const summary = (means) => {
    const v = means.reduce((s, x) => s + x, 0) / means.length;
    const ss = means.reduce((s, x) => s + (x - v) ** 2, 0);
    return { value: Math.min(1, Math.max(0, v)), error: 3.5 * Math.sqrt(ss / (means.length * (means.length - 1))) };
  };
  const opts = (o = {}) => ({ abseps: o.abseps > 0 ? o.abseps : 1e-5, maxpts: o.maxpts > 0 ? o.maxpts : 4e6, seed: o.seed === undefined ? 20261119 : o.seed });

  // P(lower < T < upper), N doubled from 512 per shift until the error is below abseps.
  function cdfWith(F, lower, upper, df, o) {
    let N = 512, out;
    for (;;) {
      out = summary(lattice(F, lower, upper, df, N, o.seed).means);
      if (Number.isNaN(out.value)) return { value: NaN, error: NaN, points: SHIFTS * N, converged: false, rank: F.rank };
      if (out.error <= o.abseps || SHIFTS * N * 2 > o.maxpts) break;
      N *= 2;
    }
    return { ...out, points: SHIFTS * N, converged: out.error <= o.abseps, rank: F.rank, N };
  }
  function mvtCdf(lower, upper, corr, df, options) {
    const bad = { value: NaN, error: NaN, points: 0, converged: false, rank: 0 };
    if (!okCorr(corr) || !okDf(df) || !Array.isArray(lower) || !Array.isArray(upper) || lower.length !== corr.length || upper.length !== corr.length) return bad;
    if (lower.some((v) => !isNum(v) || Number.isNaN(v)) || upper.some((v) => !isNum(v) || Number.isNaN(v))) return bad;
    const F = pivotedFactor(corr);
    return F ? cdfWith(F, lower, upper, df, opts(options)) : bad;
  }
  const bounds = (c, k, sides) => [new Array(k).fill(sides === 2 ? -c : -Infinity), new Array(k).fill(c)];
  function maxtCdf(c, corr, df, sides, options) {
    if (!isNum(c) || Number.isNaN(c) || (sides !== 1 && sides !== 2)) return { value: NaN, error: NaN, points: 0, converged: false, rank: 0 };
    if (!Array.isArray(corr)) return { value: NaN, error: NaN, points: 0, converged: false, rank: 0 };
    if (sides === 2 && c <= 0) return { value: 0, error: 0, points: 0, converged: true, rank: 0 };
    return mvtCdf(...bounds(c, corr.length, sides), corr, df, options);
  }
  // Root of P(max <= c) = p on one fixed lattice (a smooth, increasing function of c): N is set by
  // a first run at the bracket's midpoint (error at most abseps), then safeguarded secant steps
  // inside [one-test quantile, Bonferroni quantile]. error = probability error / slope.
  function maxtQuantile(p, corr, df, sides, options) {
    const bad = { value: NaN, error: NaN, points: 0, converged: false, rank: 0 };
    if (!isNum(p) || !(p > 0.5 && p < 1) || !okCorr(corr) || !okDf(df) || (sides !== 1 && sides !== 2)) return bad;
    const F = pivotedFactor(corr); if (!F) return bad;
    const o = opts(options), k = corr.length, tail = 1 - p, isf = (q) => (df === Infinity ? B.norm_isf(q) : B.t_isf(q, df));
    let lo = isf(tail / sides), hi = isf(tail / (sides * k));
    // a first run at the bracket's midpoint sets N (the probability error target, or maxpts when
    // the integrand converges slowly, as all pairs at few df: kinks where grouped limits meet)
    const first = cdfWith(F, ...bounds((lo + hi) / 2, k, sides), df, { ...o, abseps: Math.min(o.abseps, tail / 100) });
    if (!Number.isFinite(first.value)) return bad;
    const N = first.N, G = (c) => summary(lattice(F, ...bounds(c, k, sides), df, N, o.seed).means).value - p;
    if (hi - lo < 1e-12) return { value: lo, error: 0, points: SHIFTS * N, converged: true, rank: F.rank };
    let glo = G(lo), ghi = G(hi);
    // the lattice estimate can sit just off the exact ends (one test, Bonferroni): widen a little
    for (let i = 0; glo > 0 && i < 10; i++) { lo -= 0.05 * (hi - lo) + 1e-6; glo = G(lo); }
    for (let i = 0; ghi < 0 && i < 10; i++) { hi += 0.05 * (hi - lo) + 1e-6; ghi = G(hi); }
    if (!(glo <= 0 && ghi >= 0)) return bad;
    let x0 = lo, g0 = glo, x1 = hi, g1 = ghi, x = (lo + hi) / 2, side = 0;
    for (let i = 0; i < 100; i++) {
      x = x1 - g1 * (x1 - x0) / (g1 - g0);
      if (!(x > lo && x < hi)) x = (lo + hi) / 2;
      const gx = G(x);
      if (Math.abs(gx) <= 1e-6 * Math.abs(g1 - g0) / (x1 - x0) || hi - lo < 1e-10) break; // within 1e-6 of the lattice root
      if (gx < 0) { lo = x; glo = gx; if (side === -1) ghi /= 2; side = -1; } else { hi = x; ghi = gx; if (side === 1) glo /= 2; side = 1; }
      x0 = lo; g0 = glo; x1 = hi; g1 = ghi; // Illinois: the regula falsi bracket, the stale end halved
    }
    const slope = (g1 - g0) / (x1 - x0); // the last secant through the bracket
    if (!(slope > 0)) return bad;
    // converged: the critical value is known to 1e-3 (probability error / slope)
    const error = first.error / slope;
    return { value: x, error, points: SHIFTS * N, converged: error <= 1e-3, probabilityError: first.error, rank: F.rank };
  }
  return Object.freeze({ mvtCdf, maxtCdf, maxtQuantile });
}

let pending = null;
export function loadMaxT(source) {
  if (!pending) pending = loadDist(source).then(createMaxT).catch((e) => { pending = null; throw e; });
  return pending;
}
