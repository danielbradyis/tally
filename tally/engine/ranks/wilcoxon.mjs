// Wilcoxon signed-rank and Mann-Whitney (Wilcoxon rank-sum) tests with exact null distributions,
// ties included, by the shift algorithm (core.mjs); Monte Carlo with a fixed seed where exact is too large.
// Formulas: Hollander, Wolfe and Chicken (2014), sections 3.1 and 4.1. Two-sided P = twice the smaller tail.
import { checkNumbers, fail, midranks, subsetSumDist, signSumDist, tails, makeRng, mcTwoSided, hasDist, dist, mcTooLarge, normalOrRefuse } from './core.mjs';

const wholeScores = (ranks, tied) => Array.from(ranks, (r) => (tied ? Math.round(2 * r) : r));
const normalPart = (stat, mean, variance) => {
  if (!hasDist() || !(variance > 0)) return null;
  const D = dist(), sd = Math.sqrt(variance);
  const cc = Math.sign(stat - mean) * 0.5; // continuity correction, as R
  const z = (stat - mean - cc) / sd;
  return {
    z, p: Math.min(1, 2 * D.norm_sf(Math.abs(z))),
    pLess: D.norm_cdf((stat - mean + 0.5) / sd), pGreater: D.norm_sf((stat - mean - 0.5) / sd),
  };
};

// Signed-rank test of the differences d (or x - y for pairs). Zero differences are dropped (Wilcoxon's
// rule; Pratt's is not offered). statistic = sum of the ranks of the positive differences.
// options: { mu = 0, method = 'auto' | 'exact' | 'montecarlo', B = 100000, seed = 1 }
export function signedRank(x, y, options = {}) {
  if (y && !Array.isArray(y) && !ArrayBuffer.isView(y)) { options = y; y = undefined; }
  checkNumbers(x);
  if (y) { checkNumbers(y); if (y.length !== x.length) fail('unequal_lengths'); }
  const { mu = 0, method = 'auto', B = 100000, seed = 1 } = options;
  const d = [];
  for (let i = 0; i < x.length; i++) { const v = (y ? x[i] - y[i] : x[i]) - mu; if (v !== 0) d.push(v); }
  const n = d.length, zeros = x.length - n;
  if (n === 0) return { statistic: 0, n, zeros, method: 'none', p: 1, pLess: 1, pGreater: 1, ties: false };
  const { ranks, ties, tied } = midranks(d.map(Math.abs));
  let V = 0;
  for (let i = 0; i < n; i++) if (d[i] > 0) V += ranks[i];
  const scale = tied ? 2 : 1, scores = wholeScores(ranks, tied);
  let tieSum = 0;
  for (const t of ties) tieSum += t * t * t - t;
  const out = { statistic: V, n, zeros, ties: tied, normal: normalPart(V, n * (n + 1) / 4, n * (n + 1) * (2 * n + 1) / 24 - tieSum / 48) };
  const exact = method === 'montecarlo' ? null : signSumDist(scores);
  if (exact) return { ...out, method: 'exact', ...tails(exact, V * scale) };
  if (method === 'exact') fail('too_large_for_exact');
  if (mcTooLarge(n, B)) return normalOrRefuse(out);
  const rng = makeRng(seed), v = Math.round(V * scale);
  let lo = 0, hi = 0;
  for (let b = 0; b < B; b++) {
    let s = 0;
    for (let i = 0; i < n; i++) if (rng.u32() & 1) s += scores[i];
    if (s <= v) lo++;
    if (s >= v) hi++;
  }
  return { ...out, method: 'montecarlo', B, seed, ...mcTwoSided(lo, hi, B) };
}

// Mann-Whitney test. statistic U = number of pairs with x > y, plus half the ties (R's W);
// pGreater is the P that x tends to be larger.
// options: { method = 'auto' | 'exact' | 'montecarlo', B = 100000, seed = 1 }
export function mannWhitney(x, y, options = {}) {
  checkNumbers(x); checkNumbers(y);
  const { method = 'auto', B = 100000, seed = 1 } = options;
  const m = x.length, n = y.length, N = m + n;
  if (m === 0 || n === 0) fail('empty_group');
  const { ranks, ties, tied } = midranks([...x, ...y]);
  let W = 0;
  for (let i = 0; i < m; i++) W += ranks[i];
  const U = W - m * (m + 1) / 2;
  const scale = tied ? 2 : 1, scores = wholeScores(ranks, tied);
  let tieSum = 0;
  for (const t of ties) tieSum += t * t * t - t;
  const out = { statistic: U, rankSum: W, m, n, ties: tied, normal: normalPart(U, m * n / 2, m * n / 12 * (N + 1 - tieSum / (N * (N - 1)))) };
  const exact = method === 'montecarlo' ? null : subsetSumDist(scores, m);
  if (exact) return { ...out, method: 'exact', ...tails(exact, W * scale) };
  if (method === 'exact') fail('too_large_for_exact');
  if (mcTooLarge(m, B)) return normalOrRefuse(out);
  const rng = makeRng(seed), w = Math.round(W * scale), a = Int32Array.from(scores);
  let lo = 0, hi = 0;
  for (let b = 0; b < B; b++) {
    let s = 0;
    for (let i = 0; i < m; i++) { // partial shuffle: a random subset of size m
      const j = i + rng.below(N - i), t = a[i];
      a[i] = a[j]; a[j] = t; s += a[i];
    }
    if (s <= w) lo++;
    if (s >= w) hi++;
  }
  return { ...out, method: 'montecarlo', B, seed, ...mcTwoSided(lo, hi, B) };
}
