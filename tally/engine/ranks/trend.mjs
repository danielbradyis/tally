// Wrappers on the exact core. Formulas: Hollander, Wolfe and Chicken (2014): Hodges-Lehmann estimates and
// their intervals (3.2, 3.3, 4.2, 4.3), Jonckheere-Terpstra (6.2), Page (7.2), Kendall's W (7.1 comment);
// Cochran (1954) and Armitage (1955) for the trend in proportions. Two-sided P = twice the smaller tail.
import {
  checkNumbers, fail, isCount, midranks, subsetSumDist, signSumDist, convolve, tails, cdf,
  makeRng, mcTwoSided, hasDist, dist, mcTooLarge, normalOrRefuse,
} from './core.mjs';

const median = (sorted) => { const n = sorted.length, h = n >> 1; return n % 2 ? sorted[h] : (sorted[h - 1] + sorted[h]) / 2; };
const hasTies = (sorted) => { for (let i = 1; i < sorted.length; i++) if (sorted[i] === sorted[i - 1]) return true; return false; };
const seq = (n) => Array.from({ length: n }, (_, i) => i + 1);

// Order-statistic interval: the null distribution d of the count statistic (0 .. M), the M sorted
// values; convention of R's wilcox.test: k = smallest count with P(count <= k) >= alpha / 2, at least 1.
function orderInterval(values, d, M, conf) {
  const alpha = (1 - conf) / 2, c = cdf(d);
  let k = 0;
  while (k < M && c[k] < alpha) k++;
  if (k === 0) k = 1;
  return { ci: [values[k - 1], values[M - k]], achievedConf: 1 - 2 * c[k - 1], method: 'exact' };
}

// Asymptotic interval as R's wilcox.test (stats:::wilcox.test.default, R 4.3.3, two-sided, correct = TRUE).
// W(d) = continuity- and tie-corrected normal score of the test on x - d (two samples: x - d against y).
// R solves W(d) = +-z with uniroot (tol 1e-4). W is a step function that jumps only at the sorted values v
// (Walsh averages or differences), so the root is the value where W crosses z; it is found here exactly by
// binary search, and R's answer lies within its tolerance of it. Between two values the test sees no zeros
// and no ties other than equal data values, so there W = (C - M/2 - sign(C - M/2) / 2) / S with C the count
// of values above d and S fixed (closed form, checked against the literal W in the tests).
function scoreAt(x, y, d) {
  if (y) {
    const n = x.length, m = y.length, N = n + m, all = new Float64Array(N);
    for (let i = 0; i < n; i++) all[i] = x[i] - d;
    all.set(y, n);
    const { ranks, ties } = midranks(all);
    let dz = -n * (n + 1) / 2 - n * m / 2;
    for (let i = 0; i < n; i++) dz += ranks[i];
    const t3 = ties.reduce((a, t) => a + t * t * t - t, 0);
    return (dz - Math.sign(dz) * 0.5) / Math.sqrt((n * m / 12) * ((N + 1) - t3 / (N * (N - 1))));
  }
  const xd = Array.from(x, (v) => v - d).filter((v) => v !== 0), nx = xd.length;
  const { ranks, ties } = midranks(xd.map(Math.abs));
  let zd = -nx * (nx + 1) / 4;
  for (let i = 0; i < nx; i++) if (xd[i] > 0) zd += ranks[i];
  const t3 = ties.reduce((a, t) => a + t * t * t - t, 0);
  return (zd - Math.sign(zd) * 0.5) / Math.sqrt(nx * (nx + 1) * (2 * nx + 1) / 24 - t3 / 48);
}
const groupCubes = (sorted) => {
  let s = 0;
  for (let i = 0; i < sorted.length;) { let j = i; while (j + 1 < sorted.length && sorted[j + 1] === sorted[i]) j++; const t = j - i + 1; s += t * t * t - t; i = j + 1; }
  return s;
};
export function scoreBetween(x, y, M) { // W on an open stretch between values, as a function of C
  let S;
  if (y) {
    const n = x.length, m = y.length, N = n + m;
    const t3 = groupCubes(Float64Array.from(x).sort()) + groupCubes(Float64Array.from(y).sort());
    S = Math.sqrt((n * m / 12) * ((N + 1) - t3 / (N * (N - 1))));
  } else {
    const n = x.length;
    S = Math.sqrt(n * (n + 1) * (2 * n + 1) / 24 - groupCubes(Float64Array.from(x).sort()) / 48);
  }
  return (C) => { const z = C - M / 2; return (z - Math.sign(z) * 0.5) / S; };
}
export { scoreAt };

function asymptoticInterval(x, y, v, M, conf) {
  let alpha = 1 - conf, achieved = conf;
  const lo = v[0], hi = v[M - 1]; // R's mumin and mumax
  const wLo = scoreAt(x, y, lo), wHi = scoreAt(x, y, hi);
  if (!Number.isFinite(wLo) || !Number.isFinite(wHi)) { // all values zero or tied: R gives NaN
    return { ci: [NaN, NaN], achievedConf: 0, method: 'normal' };
  }
  const D = dist();
  if (!y) { // one sample: R widens alpha until both ends bracket the root
    while (wLo - D.norm_isf(alpha / 2) < 0 || wHi + D.norm_isf(alpha / 2) > 0) alpha *= 2;
    if (alpha >= 1 || 1 - conf < alpha * 0.75) achieved = 1 - Math.min(1, alpha);
    if (alpha >= 1) { const s = Float64Array.from(x).sort(); const md = median(s); return { ci: [md, md], achievedConf: achieved, method: 'normal' }; }
  }
  const W = scoreBetween(x, y, M);
  const root = (zq) => {
    if (wLo - zq <= 0) return lo;
    if (wHi - zq >= 0) return hi;
    // smallest k (1 .. M-1) with W < zq on the stretch just below v[k] (C = M - k); W falls as k rises
    let a = 1, b = M; // answer in [a, b]; b = M means no stretch qualifies
    while (a < b) { const mid = (a + b) >> 1; if (W(M - mid) < zq) b = mid; else a = mid + 1; }
    return v[a - 1];
  };
  const z = D.norm_isf(alpha / 2);
  return { ci: [root(z), root(-z)], achievedConf: achieved, method: 'normal' };
}

// Hodges-Lehmann estimate with its interval.
//   hodgesLehmann(x)      one sample (or paired differences): median of the Walsh averages
//   hodgesLehmann(x, y)   two samples: median of the differences x - y
// options: { conf = 0.95, method = 'auto' | 'exact' | 'normal' }. 'auto' follows R's wilcox.test: exact
// order-statistic interval when there are fewer than 50 values per group and no ties or zeros, otherwise
// the asymptotic interval (asymptoticInterval); also asymptotic when the exact distribution is too large.
// 'exact' with ties gives the order-statistic interval, whose confidence then holds only approximately.
// On the asymptotic path one sample drops its zero values first, as R does (estimate included).
// The estimate is the median of the Walsh averages (or differences) on every path. On the asymptotic path R's
// wilcox.test instead reports where uniroot (tol 1e-4) stops on W(d) = 0; W is a step function, so with an even
// count of averages every d between the two middle ones is a root and R's number is one point of that step
// (x = 1, 1, 2, 5: R 1.707792, the step is 1.5 to 2, the median here 1.75). The two agree whenever the step is a point.
export function hodgesLehmann(x, y, options = {}) {
  if (y && !Array.isArray(y) && !ArrayBuffer.isView(y)) { options = y; y = undefined; }
  const { conf = 0.95, method = 'auto' } = options;
  if (!(conf > 0 && conf < 1)) fail('bad_confidence');
  if (method !== 'auto' && method !== 'exact' && method !== 'normal') fail('bad_method');
  checkNumbers(x);
  const n = x.length;
  if (n === 0) fail('empty_group');
  let v, M, m = 0;
  if (y) {
    checkNumbers(y);
    m = y.length;
    if (m === 0) fail('empty_group');
    M = n * m;
    if (M > 2e7) fail('too_large');
    v = new Float64Array(M);
    for (let i = 0, k = 0; i < n; i++) for (let j = 0; j < m; j++) v[k++] = x[i] - y[j];
  } else {
    M = n * (n + 1) / 2;
    if (M > 2e7) fail('too_large');
    v = new Float64Array(M);
    for (let i = 0, k = 0; i < n; i++) for (let j = i; j < n; j++) v[k++] = (x[i] + x[j]) / 2;
  }
  v.sort();
  const pooled = Float64Array.from(y ? [...x, ...y] : Array.from(x, Math.abs)).sort();
  const ties = hasTies(pooled) || (!y && pooled[0] === 0);
  const small = y ? n < 50 && m < 50 : n < 50;
  let d = null;
  if (method === 'exact' || (method === 'auto' && small && !ties)) {
    d = y ? subsetSumDist(seq(n + m), n) : signSumDist(seq(n)); // index of d is the count U or V
  }
  if (d) return { estimate: median(v), conf, ties, ...orderInterval(v, d, M, conf) };
  if (!y && pooled[0] === 0) { // R drops zero values before its asymptotic interval (Wilcoxon's rule)
    const nz = Array.from(x).filter((t) => t !== 0), k = nz.length;
    if (k === 0) return { estimate: NaN, conf, ties, ci: [NaN, NaN], achievedConf: 0, method: 'normal' };
    M = k * (k + 1) / 2; v = new Float64Array(M);
    for (let i = 0, j0 = 0; i < k; i++) for (let j = i; j < k; j++) v[j0++] = (nz[i] + nz[j]) / 2;
    v.sort(); x = nz;
  }
  return { estimate: median(v), conf, ties, ...asymptoticInterval(x, y, v, M, conf) };
}

// Jonckheere-Terpstra test for ordered groups (given in their order).
// statistic = number of pairs (earlier group, later group) with earlier < later, plus half the ties.
// pGreater: values rise along the order. options: { method = 'auto' | 'exact' | 'montecarlo' | 'normal', B = 20000, seed = 1 }
// Exact (no ties): the statistic is a sum of independent Mann-Whitney counts, each group against all earlier ones.
export function jonckheere(groups, options = {}) {
  const { method = 'auto', B = 20000, seed = 1 } = options;
  if (!Array.isArray(groups) || groups.length < 2) fail('bad_input');
  groups.forEach((g) => { checkNumbers(g); if (g.length === 0) fail('empty_group'); });
  const sizes = groups.map((g) => g.length), all = groups.flat(), N = all.length;
  if (N > 20000) fail('too_large');
  const { ranks, ties, tied } = midranks(all);
  const code = Float64Array.from(ranks);
  const jtOf = (c) => {
    let s = 0;
    for (let g = 0, start = 0; g < sizes.length; start += sizes[g++]) {
      const end = start + sizes[g];
      for (let i = start; i < end; i++) { const a = c[i]; for (let j = end; j < N; j++) s += a < c[j] ? 1 : a === c[j] ? 0.5 : 0; }
    }
    return s;
  };
  const JT = jtOf(code);
  const sum = (f, a) => a.reduce((s, t) => s + f(t), 0);
  const mean = (N * N - sum((t) => t * t, sizes)) / 4;
  const f1 = (t) => t * (t - 1) * (2 * t + 5), f2 = (t) => t * (t - 1) * (t - 2), f3 = (t) => t * (t - 1);
  const variance = (f1(N) - sum(f1, sizes) - sum(f1, ties)) / 72
    + (N > 2 ? sum(f2, sizes) * sum(f2, ties) / (36 * N * (N - 1) * (N - 2)) : 0)
    + sum(f3, sizes) * sum(f3, ties) / (8 * N * (N - 1));
  const out = { statistic: JT, mean, variance, ties: tied, normal: null };
  if (hasDist() && variance > 0) {
    const D = dist(), z = (JT - mean) / Math.sqrt(variance);
    out.normal = { z, p: Math.min(1, 2 * D.norm_sf(Math.abs(z))), pLess: D.norm_cdf(z), pGreater: D.norm_sf(z) };
  }
  if (method === 'normal') return out.normal ? { ...out, method: 'normal', ...out.normal } : fail('distributions_not_loaded');
  if (method !== 'montecarlo' && !tied) {
    let d = { offset: 0, step: 1, p: Float64Array.of(1) }, before = sizes[0], ok = true, work = 0;
    for (let g = 1; g < sizes.length && ok; g++) {
      const m = Math.min(sizes[g], before), cost = (before + sizes[g]) * m * (m * Math.max(sizes[g], before) + 1); // work of the shift step
      work += cost + d.p.length * (before * sizes[g] + 1); // plus the convolution; summed over the groups
      if (work > 2e8) { ok = false; break; }
      const u = subsetSumDist(seq(before + sizes[g]), sizes[g], 2e8);
      if (!u) { ok = false; break; }
      d = convolve(d, { offset: 0, step: 1, p: u.p });
      before += sizes[g];
    }
    if (ok) return { ...out, method: 'exact', ...tails(d, JT) };
  }
  if (method === 'exact') fail(tied ? 'exact_needs_no_ties' : 'too_large_for_exact');
  let pairs = N * N; // comparisons in one draw: pairs in different groups
  for (const s of sizes) pairs -= s * s;
  if (mcTooLarge(pairs / 6, B)) return normalOrRefuse(out); // a comparison is about a third of a work unit (measured)
  const rng = makeRng(seed), c = code.slice();
  let lo = 0, hi = 0;
  for (let b = 0; b < B; b++) {
    for (let i = N - 1; i > 0; i--) { const q = rng.below(i + 1), t = c[i]; c[i] = c[q]; c[q] = t; }
    const s = jtOf(c);
    if (s <= JT) lo++;
    if (s >= JT) hi++;
  }
  return { ...out, method: 'montecarlo', B, seed, ...mcTwoSided(lo, hi, B) };
}

// Cochran-Armitage test for a trend in proportions.
// events[i] of totals[i] at score scores[i] (default 0, 1, 2, ...). pGreater: the proportion rises with the score.
// Large-sample: chi2 = z^2 on 1 df with the binomial variance (as R's prop.trend.test). Exact: the conditional
// distribution of sum(score * events) given the total events (needs whole-number scores).
// options: { scores, method = 'auto' | 'exact' | 'montecarlo', B = 100000, seed = 1 }
export function cochranArmitage(events, totals, options = {}) {
  const k = events && events.length;
  if (!Array.isArray(events) || !Array.isArray(totals) || k !== totals.length || k < 2) fail('bad_input');
  const { scores = seq(k).map((v) => v - 1), method = 'auto', B = 100000, seed = 1 } = options;
  checkNumbers(scores);
  if (scores.length !== k) fail('bad_input');
  for (let i = 0; i < k; i++) if (!isCount(events[i]) || !isCount(totals[i]) || events[i] > totals[i]) fail('counts_not_whole');
  let N = 0, E = 0, sn = 0, snn = 0, sx = 0;
  for (let i = 0; i < k; i++) { N += totals[i]; E += events[i]; sn += totals[i] * scores[i]; snn += totals[i] * scores[i] * scores[i]; sx += events[i] * scores[i]; }
  if (N === 0) fail('no_information');
  const pbar = E / N, T = sx - pbar * sn, variance = pbar * (1 - pbar) * (snn - sn * sn / N);
  const z = variance > 0 ? T / Math.sqrt(variance) : NaN;
  const out = { statistic: sx, z, chi2: z * z, df: 1, normal: null };
  if (hasDist() && variance > 0) {
    const D = dist();
    out.normal = { p: D.chi2_sf(z * z, 1), pLess: D.norm_cdf(z), pGreater: D.norm_sf(z) };
  }
  if (!(variance > 0)) return { ...out, method: 'none', p: 1, pLess: 1, pGreater: 1 };
  const whole = scores.every(Number.isInteger);
  // one item per subject from here on: refuse to build it for very large tables
  if (N > 2e6 || (method === 'montecarlo' || !whole ? mcTooLarge(E, B) : false)) return method === 'exact' ? fail('too_large_for_exact') : normalOrRefuse(out);
  const items = [];
  for (let i = 0; i < k; i++) for (let q = 0; q < totals[i]; q++) items.push(scores[i]);
  if (method !== 'montecarlo' && whole) {
    const d = subsetSumDist(items, E);
    if (d) return { ...out, method: 'exact', ...tails(d, sx) };
  }
  if (method === 'exact') fail(whole ? 'too_large_for_exact' : 'exact_needs_whole_scores');
  if (mcTooLarge(E, B)) return normalOrRefuse(out);
  const rng = makeRng(seed), a = Float64Array.from(items), eps = 1e-9 * Math.max(1, Math.abs(sx));
  let lo = 0, hi = 0;
  for (let b = 0; b < B; b++) {
    let s = 0;
    for (let i = 0; i < E; i++) { const j = i + rng.below(N - i), t = a[i]; a[i] = a[j]; a[j] = t; s += a[i]; }
    if (s <= sx + eps) lo++;
    if (s >= sx - eps) hi++;
  }
  return { ...out, method: 'montecarlo', B, seed, ...mcTwoSided(lo, hi, B) };
}

function blockRanks(data) {
  if (!Array.isArray(data) || data.length === 0) fail('bad_input');
  const k = data[0] && data[0].length;
  if (!(k >= 2)) fail('bad_input');
  return data.map((row) => { checkNumbers(row); if (row.length !== k) fail('bad_input'); return midranks(row); });
}

// Page's test for an ordered alternative in blocks. data: rows are blocks, columns the conditions in the
// predicted order. statistic L = sum over columns of (column number * rank sum). pGreater: ranks rise along the order.
// Exact: each block's ranks are permuted (ties kept as midranks) and the blocks convolved.
// options: { method = 'auto' | 'exact' | 'montecarlo' | 'normal', B = 100000, seed = 1 }
export function page(data, options = {}) {
  const { method = 'auto', B = 100000, seed = 1 } = options;
  const blocks = blockRanks(data), n = blocks.length, k = data[0].length;
  let L = 0, variance = 0, tied = false;
  const jbar = (k + 1) / 2;
  let ssj = 0;
  for (let j = 1; j <= k; j++) ssj += (j - jbar) ** 2;
  for (const b of blocks) {
    let ssr = 0;
    for (let j = 0; j < k; j++) { L += (j + 1) * b.ranks[j]; ssr += (b.ranks[j] - jbar) ** 2; }
    variance += ssj * ssr / (k - 1); // exact permutation variance of the block's term
    if (b.tied) tied = true;
  }
  const mean = n * k * jbar * jbar;
  const out = { statistic: L, mean, variance, blocks: n, conditions: k, ties: tied, normal: null };
  if (hasDist() && variance > 0) {
    const D = dist(), z = (L - mean) / Math.sqrt(variance);
    out.normal = { z, p: Math.min(1, 2 * D.norm_sf(Math.abs(z))), pLess: D.norm_cdf(z), pGreater: D.norm_sf(z) };
  }
  if (method === 'normal') return out.normal ? { ...out, method: 'normal', ...out.normal } : fail('distributions_not_loaded');
  const width = k * k * (k + 1) + 1; // 2 * (largest block term) + 1
  if (method !== 'montecarlo' && k <= 9 && n * n * width * width <= 4e8) {
    const cache = new Map();
    const blockDist = (ranks) => {
      const r2 = Array.from(ranks, (r) => Math.round(2 * r)).sort((a, b) => a - b), key = r2.join(',');
      if (cache.has(key)) return cache.get(key);
      const p = new Float64Array(width), used = new Uint8Array(k);
      let count = 0;
      const walk = (j, s) => {
        if (j === k) { p[s]++; count++; return; }
        for (let i = 0; i < k; i++) if (!used[i]) { used[i] = 1; walk(j + 1, s + (j + 1) * r2[i]); used[i] = 0; }
      };
      walk(0, 0);
      for (let i = 0; i < width; i++) p[i] /= count;
      const d = { offset: 0, step: 1, p };
      cache.set(key, d);
      return d;
    };
    let d = { offset: 0, step: 1, p: Float64Array.of(1) };
    for (const b of blocks) d = convolve(d, blockDist(b.ranks));
    return { ...out, method: 'exact', ...tails(d, 2 * L) };
  }
  if (method === 'exact') fail('too_large_for_exact');
  if (mcTooLarge(n * k, B)) return normalOrRefuse(out);
  const rng = makeRng(seed), rows = blocks.map((b) => Float64Array.from(b.ranks)), eps = 1e-9 * L;
  let lo = 0, hi = 0;
  for (let b = 0; b < B; b++) {
    let s = 0;
    for (const r of rows) {
      for (let i = k - 1; i > 0; i--) { const q = rng.below(i + 1), t = r[i]; r[i] = r[q]; r[q] = t; }
      for (let j = 0; j < k; j++) s += (j + 1) * r[j];
    }
    if (s <= L + eps) lo++;
    if (s >= L - eps) hi++;
  }
  return { ...out, method: 'montecarlo', B, seed, ...mcTwoSided(lo, hi, B) };
}

// Kendall's coefficient of concordance W, corrected for ties, with the Friedman chi-squared test.
// data: rows are judges (blocks), columns the items ranked.
export function kendallW(data) {
  const blocks = blockRanks(data), n = blocks.length, k = data[0].length;
  const colSum = new Float64Array(k);
  let tieSum = 0;
  for (const b of blocks) {
    for (let j = 0; j < k; j++) colSum[j] += b.ranks[j];
    for (const t of b.ties) tieSum += t * t * t - t;
  }
  let S = 0;
  for (let j = 0; j < k; j++) S += (colSum[j] - n * (k + 1) / 2) ** 2;
  const denom = n * n * (k * k * k - k) - n * tieSum;
  const W = denom > 0 ? 12 * S / denom : NaN;
  const chi2 = n * (k - 1) * W;
  return {
    W, chi2, df: k - 1, p: hasDist() && denom > 0 ? dist().chi2_sf(chi2, k - 1) : NaN,
    meanRankCorrelation: n > 1 ? (n * W - 1) / (n - 1) : NaN, judges: n, items: k, rankSums: Array.from(colSum),
  };
}
