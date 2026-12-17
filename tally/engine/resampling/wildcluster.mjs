// The wild cluster restricted bootstrap for a linear model (TA-G9-10; decision of 18 November
// 2026, pipeline/tally-v1/QUESTIONS.md, "Curve-fit covariance and few-cluster intervals").
// Written from the method: Cameron, Gelbach and Miller 2008 (Rev Econ Stat 90:414-427);
// Roodman, Nielsen, MacKinnon and Webb 2019 (Stata J 19:4-60); Webb 2014 (six-point weights);
// MacKinnon and Webb 2017 (few treated clusters). fwildclusterboot and boottest are GPL:
// their numbers are references, no code was read.
//
// The test of H0: c'beta = r.
//   1. Fit by least squares: beta^, residuals u^, A = (X'X)^-1. CR1 variance of c'beta^:
//      f sum_g (c'A X_g'u^_g)^2, f = G/(G-1) (N-1)/(N-K); t = (c'beta^ - r) / se.
//   2. Impose the null: beta~ = beta^ - A c (c'beta^ - r) / (c'A c), u~ = y - X beta~.
//   3. For each weight vector w (one weight per cluster): y* = X beta~ + w_g u~. Refit, CR1, t*.
//      Nothing is refitted row by row: with s_g = X_g'u~_g and S = sum_h w_h s_h,
//      c'beta* - r = sum_g w_g c'A s_g and the cluster score of the refit is
//      c'A X_g'u*_g = w_g c'A s_g - (c'A X_g'X_g A) S, which is the same arithmetic.
//      s_g is linear in r, so each draw keeps five numbers and P(r) costs one pass (the interval).
//   4. P = share of draws with |t*| > |t| (symmetric two-tailed, strict, as boottest);
//      `pTiesCounted` uses >=. A draw within TIE_TOL (relative) of |t| is a tie: the all +1
//      vector reproduces t exactly and rounding must not count it as larger (stored point,
//      refs-rules-notes.md: a raw > gives 301 where 300 is right).
//   5. Interval: the two null values r where P(r) crosses 1 - level, by bisection on the same draws.
// Unrestricted (WCU, `type: 'unrestricted'`): y* = X beta^ + w_g u^_g (no null imposed) and
//   t* = (c'beta* - c'beta^) / se*, so the draws do not depend on r (delta = 0 in step 3) and
//   P(r) = share of |t*| > |c'beta^ - r| / se; the interval inverts that the same way.
// Mammen weights (`weights: 'mammen'`): (1 - sqrt 5)/2 with probability (sqrt 5 + 1)/(2 sqrt 5),
//   else (1 + sqrt 5)/2; sampled with one uniform per cluster. Enumerated ('all'), each of the
//   2^G vectors counts with its probability, so P is a probability sum (counts stay vector counts).
// Weights and draws when 'auto' (TA-G9-10): 11 clusters or fewer: Webb's six points
// (+-sqrt(1/2), +-1, +-sqrt(3/2)), 9,999 seeded draws; 12 or 13: Rademacher (+-1), all 2^G
// enumerated; 14 or more: Rademacher, 9,999 seeded draws. Monte Carlo runs state
// `mcSe` = sqrt(p (1 - p) / draws); an enumeration has mcSe 0.
// Fewer than 5 clusters: no P and no interval (`reason: 'fewer-than-5-clusters'`).
// `warning: 'few-treated-clusters'` when the tested 0/1 column has 2 or fewer clusters on
// either side (unreliable even with these weights).

import { createRng } from './rng.mjs';
import { groupRows } from './bootstrap.mjs';

export const TIE_TOL = 1e-9;
export const MIN_CLUSTERS = 5;
export const DEFAULT_DRAWS = 9999;
export const ENUMERATE_LIMIT = 134217728; // 2^27 weight vectors at most
export const STORE_LIMIT = 4194304;       // draws kept for the interval (5 numbers each)
const WEBB = [-Math.sqrt(1.5), -1, -Math.sqrt(0.5), Math.sqrt(0.5), 1, Math.sqrt(1.5)];
const RADEMACHER = [-1, 1];
const SQRT5 = Math.sqrt(5);
const MAMMEN = [(1 - SQRT5) / 2, (1 + SQRT5) / 2];
export const MAMMEN_P = (SQRT5 + 1) / (2 * SQRT5); // probability of the negative point

function bad(message) { throw new Error('wild cluster bootstrap: ' + message); }

/** The rule of TA-G9-10: which weights and how many draws for G clusters. */
export function rule(G) {
  if (G <= 11) return { weights: 'webb', draws: DEFAULT_DRAWS, enumerate: false };
  if (G <= 13) return { weights: 'rademacher', draws: Math.pow(2, G), enumerate: true };
  return { weights: 'rademacher', draws: DEFAULT_DRAWS, enumerate: false };
}

/**
 * Weights and draws for G clusters (shared by the scalar and the joint test). input.weights,
 * input.draws, input.seed, input.rng as in wildClusterCore. next(d, w) fills w with vector d;
 * when Mammen vectors are enumerated, prob[d] is that vector's probability.
 */
export function drawPlan(G, input) {
  const auto = rule(G);
  const weights = input.weights == null || input.weights === 'auto' ? auto.weights : input.weights;
  if (weights !== 'rademacher' && weights !== 'webb' && weights !== 'mammen') bad('weights must be "auto", "rademacher", "webb" or "mammen"');
  const points = weights === 'webb' ? WEBB : weights === 'mammen' ? MAMMEN : RADEMACHER, base = points.length;
  const mammen = weights === 'mammen';
  let draws = input.draws == null || input.draws === 'auto' ? ((input.weights == null || input.weights === 'auto' || weights === auto.weights) ? (auto.enumerate ? 'all' : auto.draws) : DEFAULT_DRAWS) : input.draws;
  const enumerate = draws === 'all';
  if (enumerate) {
    draws = Math.pow(base, G);
    if (!(draws <= ENUMERATE_LIMIT)) bad('too many weight vectors to enumerate (' + base + '^' + G + ')');
  } else if (!Number.isInteger(draws) || draws < 1) bad('draws must be "auto", "all" or a whole number of at least 1');
  const rng = enumerate ? null : (input.rng || createRng(input.seed ?? 1)); // seed 1 when none is given
  // Mammen enumerated: each vector's probability (all others are equally likely).
  const prob = enumerate && mammen ? new Float64Array(draws) : null;
  const logP = mammen ? [Math.log(MAMMEN_P), Math.log(1 - MAMMEN_P)] : null;
  const digit = new Int32Array(G);
  const next = (d, w) => {
    if (enumerate) {
      if (d > 0) { let g = 0; while (digit[g] === base - 1) { digit[g] = 0; g++; } digit[g]++; }
      for (let g = 0; g < G; g++) w[g] = points[digit[g]];
      if (prob) { let lp = 0; for (let g = 0; g < G; g++) lp += logP[digit[g]]; prob[d] = Math.exp(lp); }
    } else if (mammen) for (let g = 0; g < G; g++) w[g] = points[rng.uniform() < MAMMEN_P ? 0 : 1];
    else for (let g = 0; g < G; g++) w[g] = points[rng.below(base)];
  };
  return { weights, draws, enumerate, rng, prob, next };
}

/**
 * The core, on plain arrays. input: { X (N rows of K), residuals, coefficients, xtxInv (K by K),
 * groups (row numbers per cluster), c (K weights), nullValue, type ('restricted' or 'unrestricted'),
 * weights ('auto', 'rademacher', 'webb', 'mammen'), draws, seed, level, rng }.
 */
export function wildClusterCore(input) {
  const { X, residuals: u, coefficients: beta, xtxInv: A, groups, c } = input;
  const N = X.length, K = beta.length, G = groups.length;
  const r0 = input.nullValue ?? 0, level = input.level ?? 0.95;
  if (!(level > 0 && level < 1)) bad('level must lie between 0 and 1');
  if (c.length !== K || !c.some(v => v !== 0)) bad('the tested combination must have one weight per coefficient, not all 0');
  if (!Number.isFinite(r0)) bad('the null value must be a finite number');
  if (G < 2) bad('at least 2 clusters are needed');
  const type = input.type ?? 'restricted';
  if (type !== 'restricted' && type !== 'unrestricted') bad('type must be "restricted" or "unrestricted"');
  const restricted = type === 'restricted';
  if (N <= K) bad('more rows than coefficients are needed');
  const f = (G / (G - 1)) * ((N - 1) / (N - K));
  const Ac = A.map(row => row.reduce((s, v, j) => s + v * c[j], 0));
  const cAc = Ac.reduce((s, v, j) => s + v * c[j], 0);
  const est = beta.reduce((s, v, j) => s + v * c[j], 0);
  // Per cluster: q0 = c'A X_g'u^_g, qm = c'A m_g, s0 = X_g'u^_g, m = X_g'X_g A c / c'Ac, P = c'A X_g'X_g A.
  const q0 = new Float64Array(G), qm = new Float64Array(G);
  const s0 = [], sm = [], P = [];
  groups.forEach((rows, g) => {
    const xtx = Array.from({ length: K }, () => new Float64Array(K)), s = new Float64Array(K);
    for (const i of rows) {
      const x = X[i];
      for (let a = 0; a < K; a++) { s[a] += x[a] * u[i]; for (let b = 0; b < K; b++) xtx[a][b] += x[a] * x[b]; }
    }
    const h = new Float64Array(K); // X_g'X_g A c
    for (let a = 0; a < K; a++) for (let b = 0; b < K; b++) h[a] += xtx[a][b] * Ac[b];
    const m = h.map(v => v / cAc), p = new Float64Array(K);
    for (let j = 0; j < K; j++) for (let b = 0; b < K; b++) p[j] += h[b] * A[b][j];
    s0.push(s); sm.push(m); P.push(p);
    for (let a = 0; a < K; a++) { q0[g] += Ac[a] * s[a]; qm[g] += Ac[a] * m[a]; }
  });
  let v = 0; for (let g = 0; g < G; g++) v += q0[g] * q0[g];
  const se = Math.sqrt(f * v), t = (est - r0) / se;
  const out = {
    estimate: est, nullValue: r0, type, G, N, K, level,
    cr1: { se, t, df: G - 1 },
    defined: false, reason: null, warning: null,
    weights: null, draws: null, enumerated: null, seed: null, generator: null,
    countGreater: null, countGreaterOrEqual: null, degenerate: null, drawWarning: null, p: null, pTiesCounted: null, mcSe: null, interval: null,
  };
  if (!(se > 0) || !Number.isFinite(se)) { out.reason = 'zero-variance'; return out; }
  if (G < MIN_CLUSTERS) { out.reason = 'fewer-than-5-clusters'; return out; }

  const plan = drawPlan(G, input);
  const { weights, draws, enumerate, rng } = plan;
  const keep = draws <= STORE_LIMIT;
  const D = keep ? new Float64Array(5 * draws) : null; // n0, nm, AA, AB, BB per draw
  const prob = plan.prob;
  let massGreater = 0, massGeq = 0;
  const bootDelta = (delta) => (restricted ? delta : 0);
  const w = new Float64Array(G), S0 = new Float64Array(K), Sm = new Float64Array(K);
  const delta0 = est - r0, absT = Math.abs(t);
  let greater = 0, geq = 0, degenerate = 0;
  const tally = (n0, nm, AA, AB, BB, delta, at) => { // delta: the null imposed on the draws (0 for WCU)
    const num = n0 + delta * nm, den = f * (AA + 2 * delta * AB + delta * delta * BB);
    // Singular on paper (sum_g (a_g + delta b_g)^2 = 0) but for rounding: |2 delta AB| <= AA + delta^2 BB bounds the cancellation.
    if (!(den > 1e-12 * f * (AA + delta * delta * BB))) return 0;
    const a = Math.abs(num) / Math.sqrt(den), tol = TIE_TOL * Math.max(a, at);
    return a - at > tol ? 2 : a - at >= -tol ? 1 : -1;
  };
  for (let d = 0; d < draws; d++) {
    plan.next(d, w);
    S0.fill(0); Sm.fill(0);
    let n0 = 0, nm = 0;
    for (let g = 0; g < G; g++) {
      const wg = w[g], a = s0[g], b = sm[g];
      for (let j = 0; j < K; j++) { S0[j] += wg * a[j]; Sm[j] += wg * b[j]; }
      n0 += wg * q0[g]; nm += wg * qm[g];
    }
    let AA = 0, AB = 0, BB = 0;
    for (let g = 0; g < G; g++) {
      const p = P[g];
      let pa = 0, pb = 0;
      for (let j = 0; j < K; j++) { pa += p[j] * S0[j]; pb += p[j] * Sm[j]; }
      const ag = w[g] * q0[g] - pa, bg = w[g] * qm[g] - pb;
      AA += ag * ag; AB += ag * bg; BB += bg * bg;
    }
    if (keep) { const o = 5 * d; D[o] = n0; D[o + 1] = nm; D[o + 2] = AA; D[o + 3] = AB; D[o + 4] = BB; }
    const code = tally(n0, nm, AA, AB, BB, bootDelta(delta0), absT);
    // A degenerate draw (refit CR1 variance 0: t* undefined or infinite) counts as exceeding |t| (conservative).
    if (code === 2 || code === 0) { greater++; geq++; if (code === 0) degenerate++; } else if (code === 1) geq++;
    if (prob) { if (code === 2 || code === 0) { massGreater += prob[d]; massGeq += prob[d]; } else if (code === 1) massGeq += prob[d]; }
  }
  Object.assign(out, {
    defined: true, weights, draws, enumerated: enumerate, seed: rng ? rng.seed : null, generator: rng ? rng.generator : null,
    countGreater: greater, countGreaterOrEqual: geq, degenerate,
    p: prob ? massGreater : greater / draws, pTiesCounted: prob ? massGeq : geq / draws,
  });
  out.mcSe = enumerate ? 0 : Math.sqrt(out.p * (1 - out.p) / draws);
  out.drawWarning = degenerate > 0.01 * draws ? 'many-degenerate-draws' : null;

  // Interval by test inversion on the stored draws: inside means P(r) > 1 - level.
  if (!keep) { out.interval = { reason: 'too-many-draws-for-interval' }; return out; }
  const alpha = 1 - level;
  const pAt = (r) => {
    const delta = est - r, at = Math.abs(delta) / se;
    const bd = bootDelta(delta);
    let n = 0;
    for (let d = 0; d < draws; d++) { const o = 5 * d; const k = tally(D[o], D[o + 1], D[o + 2], D[o + 3], D[o + 4], bd, at); if (k === 2 || k === 0) n += prob ? prob[d] : 1; }
    return prob ? n : n / draws;
  };
  const limit = (sign) => {
    let inside = est, step = 2 * se, outside = null;
    for (let i = 0; i < 60; i++) {
      const r = est + sign * step;
      if (pAt(r) > alpha) { inside = r; step *= 2; } else { outside = r; break; }
    }
    if (outside == null) return NaN;
    for (let i = 0; i < 200; i++) {
      const mid = (inside + outside) / 2;
      if (mid === inside || mid === outside) break;
      if (pAt(mid) > alpha) inside = mid; else outside = mid;
    }
    return (inside + outside) / 2;
  };
  if (!(pAt(est) > alpha)) { out.interval = { reason: 'interval-empty' }; return out; }
  const lower = limit(-1), upper = limit(1);
  out.interval = Number.isFinite(lower) && Number.isFinite(upper) ? { lower, upper } : { reason: 'interval-not-bounded', lower, upper };
  return out;
}

// Joint test (`wildClusterJoint`; createWildCluster().testJoint): H0: R beta = r, q rows.
//   Wald statistic W = d'(R V R')^-1 d / q, d = R beta^ - r, V the CR1 variance (as above).
//   Restricted (default): beta~ = beta^ - A R'(R A R')^-1 d, u~ = y - X beta~; y* = X beta~ + w_g u~;
//   W* tests R beta* = r. Unrestricted: y* = X beta^ + w_g u^, W* tests R beta* = R beta^.
//   Per draw, with s_g = X_g'u_g (u~ or u^) and S = sum w_g s_g: numerator R A S, cluster score
//   of the refit R A X_g'u*_g = w_g R A s_g - (R A X_g'X_g A) S. P = share with W* > W, the
//   same tie rule on sqrt(W) (so q = 1 gives the scalar test's P). No interval (a region).
// Case weights (createWildCluster with a weighted fit): rows with weight 0 leave the test (they
//   add nothing to any score, as in the fit); the others enter as sqrt(w_i) x_i and sqrt(w_i) u_i,
//   the least squares problem whose solution is the weighted fit. N and G count those rows and
//   the clusters that have at least one of them.

/** Cholesky solve of the q by q matrix V (rows) for b; null when V is not positive definite
 *  (a pivot at or below 1e-12 of its diagonal entry counts as 0: singular but for rounding). */
export function cholSolve(V, b) {
  const q = b.length, L = V.map(r => Float64Array.from(r));
  for (let j = 0; j < q; j++) {
    let d = L[j][j];
    for (let k = 0; k < j; k++) d -= L[j][k] * L[j][k];
    if (!(d > 1e-12 * V[j][j])) return null;
    L[j][j] = Math.sqrt(d);
    for (let i = j + 1; i < q; i++) { let v = L[i][j]; for (let k = 0; k < j; k++) v -= L[i][k] * L[j][k]; L[i][j] = v / L[j][j]; }
  }
  const z = Float64Array.from(b);
  for (let i = 0; i < q; i++) { for (let k = 0; k < i; k++) z[i] -= L[i][k] * z[k]; z[i] /= L[i][i]; }
  for (let i = q - 1; i >= 0; i--) { for (let k = i + 1; k < q; k++) z[i] -= L[k][i] * z[k]; z[i] /= L[i][i]; }
  return z;
}

/**
 * The joint core, on plain arrays. input: { X, residuals, coefficients, xtxInv, groups,
 * R (q rows of K), nullValue (q numbers, default 0), type, weights, draws, seed, rng }.
 */
export function wildClusterJoint(input) {
  const { X, residuals: u, coefficients: beta, xtxInv: A, groups } = input;
  const N = X.length, K = beta.length, G = groups.length;
  const R = input.R;
  if (!Array.isArray(R) || R.length < 1 || R.some(row => !row || row.length !== K || !Array.from(row).every(Number.isFinite))) bad('R must be rows of one finite weight per coefficient');
  const q = R.length;
  if (q > K) bad('more restrictions than coefficients');
  const r0 = input.nullValue == null ? new Array(q).fill(0) : Array.from(input.nullValue);
  if (r0.length !== q || !r0.every(Number.isFinite)) bad('the null values must be one finite number per restriction');
  if (G < 2) bad('at least 2 clusters are needed');
  const type = input.type ?? 'restricted';
  if (type !== 'restricted' && type !== 'unrestricted') bad('type must be "restricted" or "unrestricted"');
  if (N <= K) bad('more rows than coefficients are needed');
  const f = (G / (G - 1)) * ((N - 1) / (N - K));
  const RA = R.map(row => { const o = new Float64Array(K); for (let j = 0; j < K; j++) for (let a = 0; a < K; a++) o[j] += row[a] * A[a][j]; return o; });
  const RAR = RA.map(ra => R.map(row => ra.reduce((s, v, j) => s + v * row[j], 0)));
  const est = R.map(row => row.reduce((s, v, j) => s + v * beta[j], 0));
  const d0 = est.map((v, i) => v - r0[i]);
  // Residuals the draws are built on.
  let ub = u;
  if (type === 'restricted') {
    const lam = cholSolve(RAR, d0);
    if (!lam) bad('the restrictions are not linearly independent');
    const shift = new Float64Array(K); // beta^ - beta~ = A R' lam
    for (let i = 0; i < q; i++) for (let j = 0; j < K; j++) shift[j] += RA[i][j] * lam[i];
    ub = X.map((x, n) => u[n] + x.reduce((s, v, j) => s + v * shift[j], 0));
  } else if (!cholSolve(RAR, d0)) bad('the restrictions are not linearly independent');
  // Per cluster: z0 = R A X_g'u^_g (observed), z = R A s_g (draws), M = R A X_g'X_g A.
  const Z0 = [], Z = [], S = [], M = [];
  for (const rows of groups) {
    const xtx = Array.from({ length: K }, () => new Float64Array(K)), s = new Float64Array(K), s0 = new Float64Array(K);
    for (const i of rows) {
      const x = X[i];
      for (let a = 0; a < K; a++) { s[a] += x[a] * ub[i]; s0[a] += x[a] * u[i]; for (let b = 0; b < K; b++) xtx[a][b] += x[a] * x[b]; }
    }
    const xa = xtx.map(row => { const o = new Float64Array(K); for (let j = 0; j < K; j++) for (let b = 0; b < K; b++) o[j] += row[b] * A[b][j]; return o; });
    M.push(RA.map(ra => { const o = new Float64Array(K); for (let j = 0; j < K; j++) for (let a = 0; a < K; a++) o[j] += ra[a] * xa[a][j]; return o; }));
    Z.push(RA.map(ra => ra.reduce((t, v, j) => t + v * s[j], 0)));
    Z0.push(RA.map(ra => ra.reduce((t, v, j) => t + v * s0[j], 0)));
    S.push(s);
  }
  const V = Array.from({ length: q }, () => new Float64Array(q));
  for (const z of Z0) for (let a = 0; a < q; a++) for (let b = 0; b < q; b++) V[a][b] += f * z[a] * z[b];
  const sol = cholSolve(V, d0);
  const wald = sol ? d0.reduce((s, v, i) => s + v * sol[i], 0) : NaN;
  const out = {
    estimate: est, nullValue: r0, type, q, G, N, K,
    cr1: { vcov: V.map(r => Array.from(r)), wald, F: wald / q, df1: q, df2: G - 1 },
    defined: false, reason: null,
    weights: null, draws: null, enumerated: null, seed: null, generator: null,
    countGreater: null, countGreaterOrEqual: null, degenerate: null, drawWarning: null, p: null, pTiesCounted: null, mcSe: null,
  };
  // V has rank at most G - 1 (the scores sum to 0), so G <= q is refused before the variance is looked at.
  if (G < MIN_CLUSTERS) { out.reason = 'fewer-than-5-clusters'; return out; }
  if (G <= q) { out.reason = 'fewer-clusters-than-restrictions'; return out; }
  if (!sol || !Number.isFinite(wald)) { out.reason = 'singular-variance'; return out; }
  const plan = drawPlan(G, input), { draws, prob } = plan;
  const w = new Float64Array(G), St = new Float64Array(K), num = new Float64Array(q), e = new Float64Array(q);
  const Vb = Array.from({ length: q }, () => new Float64Array(q));
  const at = Math.sqrt(wald);
  let greater = 0, geq = 0, degenerate = 0, massGreater = 0, massGeq = 0;
  for (let dr = 0; dr < draws; dr++) {
    plan.next(dr, w);
    St.fill(0); num.fill(0);
    for (let g = 0; g < G; g++) { const wg = w[g], s = S[g], z = Z[g]; for (let j = 0; j < K; j++) St[j] += wg * s[j]; for (let a = 0; a < q; a++) num[a] += wg * z[a]; }
    for (const row of Vb) row.fill(0);
    for (let g = 0; g < G; g++) {
      const Mg = M[g], z = Z[g];
      for (let a = 0; a < q; a++) { let v = w[g] * z[a]; const m = Mg[a]; for (let j = 0; j < K; j++) v -= m[j] * St[j]; e[a] = v; }
      for (let a = 0; a < q; a++) for (let b = 0; b <= a; b++) Vb[a][b] += e[a] * e[b];
    }
    for (let a = 0; a < q; a++) for (let b = 0; b <= a; b++) { Vb[a][b] *= f; Vb[b][a] = Vb[a][b]; }
    const z = cholSolve(Vb, num);
    let code;
    if (!z) { code = 0; degenerate++; } else { // degenerate (singular refit variance): counts as exceeding W, as in the scalar test
      let W = 0; for (let a = 0; a < q; a++) W += num[a] * z[a];
      const a = Math.sqrt(Math.max(W, 0)), tol = TIE_TOL * Math.max(a, at);
      code = a - at > tol ? 2 : a - at >= -tol ? 1 : -1;
    }
    if (code === 2 || code === 0) { greater++; geq++; } else if (code === 1) geq++;
    if (prob) { if (code === 2 || code === 0) { massGreater += prob[dr]; massGeq += prob[dr]; } else if (code === 1) massGeq += prob[dr]; }
  }
  Object.assign(out, {
    defined: true, weights: plan.weights, draws, enumerated: plan.enumerate, seed: plan.rng ? plan.rng.seed : null, generator: plan.rng ? plan.rng.generator : null,
    countGreater: greater, countGreaterOrEqual: geq, degenerate,
    p: prob ? massGreater : greater / draws, pTiesCounted: prob ? massGeq : geq / draws,
  });
  out.mcSe = plan.enumerate ? 0 : Math.sqrt(out.p * (1 - out.p) / draws);
  out.drawWarning = degenerate > 0.01 * draws ? 'many-degenerate-draws' : null;
  return out;
}

/**
 * createWildCluster({ lm, dist }).test(fit, { param, cluster, nullValue, type, weights, draws, seed, level })
 * fit: from lm.fit (case weights allowed; no aliased columns). param: a coefficient name, its
 * position, or one weight per coefficient. cluster: a data column name or one value per row.
 * Adds cr1.p (t on G - 1 df, information beside the bootstrap) and treatedClusters.
 * testJoint(fit, { params: [param, ...], nullValues, cluster, type, weights, draws, seed }):
 * the joint test of every param = its null value; adds cr1.p (F on q and G - 1 df, information).
 * `weights` names the bootstrap weight scheme; case (regression) weights come from the fit itself.
 * Degenerate draws (refit CR1 variance singular) count as exceeding the observed statistic;
 * `degenerate` gives their number and `drawWarning: 'many-degenerate-draws'` flags more than 1%.
 */
export function createWildCluster({ lm, dist } = {}) {
  if (!lm || typeof lm.designMatrix !== 'function') bad('lm (from createLm) is needed');
  function combination(fit, param) {
    const K = fit.p, names = fit.names;
    if (typeof param === 'string') {
      const j = names.indexOf(param);
      if (j < 0) bad('no coefficient is named "' + param + '"');
      return names.map((_, i) => (i === j ? 1 : 0));
    }
    if (Number.isInteger(param)) {
      if (param < 0 || param >= K) bad('param is not a coefficient position');
      return names.map((_, i) => (i === param ? 1 : 0));
    }
    if (param && param.length === K) return Array.from(param);
    bad('param must be a coefficient name, a position or one weight per coefficient');
  }
  // The rows that enter the test, scaled by the square root of their case weight.
  function prepare(fit, cluster) {
    if (!fit || !fit.model) bad('a fit from lm.fit is needed');
    if (fit.aliased && fit.aliased.length) bad('the model has aliased columns; remove them first');
    const ids = typeof cluster === 'string' ? fit.data[cluster] : cluster;
    groupRows(ids, fit.n, 'cluster'); // checks the column (one value per row)
    const X0 = lm.designMatrix(fit.model, fit.data).X;
    const cw = fit.weights;
    const rows = cw ? X0.map((_, i) => i).filter(i => cw[i] > 0) : X0.map((_, i) => i);
    const sw = cw ? rows.map(i => Math.sqrt(cw[i])) : null;
    const X = sw ? rows.map((i, k) => X0[i].map(v => v * sw[k])) : X0;
    const residuals = sw ? rows.map((i, k) => fit.residuals[i] * sw[k]) : fit.residuals;
    const groups = groupRows(rows.map(i => ids[i]), rows.length, 'cluster');
    return { X, X0: rows.map(i => X0[i]), residuals, groups, caseWeights: !!cw };
  }
  function test(fit, options = {}) {
    const c = combination(fit, options.param);
    const { X, X0, residuals, groups, caseWeights } = prepare(fit, options.cluster);
    const out = wildClusterCore({
      X, residuals, coefficients: fit.coefficients, xtxInv: fit.unscaledCov, groups, c,
      nullValue: options.nullValue, type: options.type, weights: options.weights, draws: options.draws, seed: options.seed, level: options.level, rng: options.rng,
    });
    out.caseWeights = caseWeights;
    out.cr1.p = dist && typeof dist.tTwoSided === 'function' ? dist.tTwoSided(out.cr1.t, out.cr1.df) : NaN;
    out.clusterSizes = groups.map(g => g.length);
    const single = c.filter(v => v !== 0).length === 1 ? c.findIndex(v => v !== 0) : -1;
    out.treatedClusters = null;
    if (single >= 0 && X0.every(row => row[single] === 0 || row[single] === 1)) {
      const treated = groups.filter(rows => rows.some(i => X0[i][single] === 1)).length;
      const control = groups.filter(rows => rows.some(i => X0[i][single] === 0)).length;
      out.treatedClusters = treated; out.controlClusters = control;
      if (Math.min(treated, control) <= 2) out.warning = 'few-treated-clusters';
    }
    return out;
  }
  function testJoint(fit, options = {}) {
    if (!Array.isArray(options.params) || options.params.length < 1) bad('params must list at least one coefficient or combination');
    const Rm = options.params.map(p => combination(fit, p));
    const { X, residuals, groups, caseWeights } = prepare(fit, options.cluster);
    const out = wildClusterJoint({
      X, residuals, coefficients: fit.coefficients, xtxInv: fit.unscaledCov, groups, R: Rm,
      nullValue: options.nullValues, type: options.type, weights: options.weights, draws: options.draws, seed: options.seed, rng: options.rng,
    });
    out.caseWeights = caseWeights;
    out.cr1.p = dist && typeof dist.fSf === 'function' ? dist.fSf(out.cr1.F, out.cr1.df1, out.cr1.df2) : NaN;
    out.clusterSizes = groups.map(g => g.length);
    return out;
  }
  return { test, testJoint, rule };
}
