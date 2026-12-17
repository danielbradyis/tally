// Tally engine, results: confidence interval for the probability of superiority
// theta = P(Y > X) + 0.5 P(Y = X), Y from the group named first in `of`, X from the second.
// MIT, Copyright (c) 2026 Daniel Brady. Clean-room, from the formulas cited beside each method.
//
//   superiorityInterval(y, x, { level, method }, { tInv })
//     -> { estimate, ci: [lo, hi], level, method, se, df? } or { estimate, ci: null, level, method, reason }
//
// Default method 'newcombe_5_bm' (chosen on the seeded coverage simulation in NOTES.md, "Probability of superiority
// interval", 19 November second round): the Newcombe (2006, Stat Med 25:543-557) method 5 score interval with its
// variance raised to the Brunner and Munzel (2000) variance (equal to DeLong's) where that is larger, and the t
// quantile at the Brunner-Munzel df (at least 1). Each part is published; the combination (the factor kappa) is
// Oscail's own and is validated by the simulation only. At estimate 0 or 1, or with no placement spread, it is
// plain Newcombe 5. 'auto' is the earlier default (Brunner-Munzel on the logit scale, Pauly, Asendorf and
// Konietschke 2016, with Newcombe 5 where that does not exist; `fallbackFrom` then gives the reason). The single
// methods are kept for the simulation and the reference tests.
// tInv(p, df): lower-tail t quantile (df = Infinity gives the normal quantile), as boost-dist.mjs tInv.

const sum = a => a.reduce((s, v) => s + v, 0);
const varN1 = a => { const m = sum(a) / a.length; return sum(a.map(v => (v - m) * (v - m))) / (a.length - 1); };
const logit = p => Math.log(p / (1 - p)), expit = l => 1 / (1 + Math.exp(-l));

// Placements (DeLong, DeLong and Clarke-Pearson 1988; Brunner and Munzel 2000 in rank form), ties count half:
// py[j] = share of x below y[j]; px[i] = share of y above x[i]. mean(py) = mean(px) = theta-hat.
export function placements(y, x) {
  // Sorted copies and binary search, O(n log n) (crash sweep B7: the double loop took minutes at 200,000 a group); each count is
  // a whole number of halves, so every value equals the sum of 1, 0.5 and 0 terms the double loop gave.
  const below = (sorted, v, strict) => { let lo = 0, hi = sorted.length; while (lo < hi) { const m = (lo + hi) >>> 1; if (strict ? sorted[m] < v : sorted[m] <= v) lo = m + 1; else hi = m; } return lo; };
  const sx = Float64Array.from(x).sort(), sy = Float64Array.from(y).sort();
  const py = y.map(v => (below(sx, v, true) + 0.5 * (below(sx, v, false) - below(sx, v, true))) / x.length);
  const px = x.map(u => ((sy.length - below(sy, u, false)) + 0.5 * (below(sy, u, false) - below(sy, u, true))) / y.length);
  return { py, px, estimate: sum(py) / y.length };
}

// Brunner and Munzel (2000) variance of theta-hat (equal to the DeLong variance), with the
// Satterthwaite-type degrees of freedom of the Brunner-Munzel test.
function bmVariance(py, px) {
  const ny = py.length, nx = px.length, sy = varN1(py) / ny, sx = varN1(px) / nx, v = sy + sx;
  const df = v > 0 ? v * v / (sy * sy / (ny - 1) + sx * sx / (nx - 1)) : NaN;
  return { v, df };
}

// Newcombe (2006, Stat Med 25:543-557) method 5: score-type interval from the Hanley and McNeil (1982)
// variance with N* = (m + n) / 2, solved for theta by bisection on each side of theta-hat.
// `k` (default 1) multiplies the variance: method 'newcombe_5_bm' below.
const vN5 = (t, m, n) => { const Ns = (m + n) / 2; return t * (1 - t) / (m * n) * (1 + (Ns - 1) * (1 - t) / (2 - t) + (Ns - 1) * t / (1 + t)); };
function newcombe5(th, m, n, z, k = 1) {
  const f = t => (t - th) * (t - th) - z * z * k * vN5(t, m, n);
  const root = (lo, hi) => { // f(lo) and f(hi) differ in sign
    const flo = f(lo);
    for (let i = 0; i < 200 && Math.abs(hi - lo) > 1e-15; i++) { const mid = (lo + hi) / 2, fm = f(mid); if ((fm > 0) === (flo > 0)) lo = mid; else hi = mid; }
    return (lo + hi) / 2;
  };
  return [th <= 0 ? 0 : root(0, th), th >= 1 ? 1 : root(1, th)];
}

// An interval whose combination of published parts is Oscail's own and rests on the stored coverage simulations only says so
// in its result: validation SIMULATION_ONLY ('newcombe_5_bm' here, 'score_u' for matched pairs below). Science review
// a3f671f54e35a5f6e, 29 Nov 2026.
export const SIMULATION_ONLY = 'interval_validated_by_simulation_only';
export const FEW_PAIRS = 'fewer_than_15_pairs_interval_may_cover_less';
export const METHODS = ['auto', 'newcombe_5_bm', 'newcombe_5', 'brunner_munzel_t', 'brunner_munzel_logit', 'hanley_mcneil_logit'];

export function superiorityInterval(y, x, { level = 0.95, method = 'newcombe_5_bm' } = {}, { tInv }) {
  const ny = y.length, nx = x.length;
  const { py, px, estimate } = placements(y, x), out = { estimate, level, method };
  if (ny < 2 || nx < 2) return { ...out, ci: null, reason: 'fewer_than_2_units' };
  const a = (1 + level) / 2;
  if (method === 'auto') {
    const r = superiorityInterval(y, x, { level, method: 'brunner_munzel_logit' }, { tInv });
    return r.ci ? r : { ...superiorityInterval(y, x, { level, method: 'newcombe_5' }, { tInv }), fallbackFrom: { method: 'brunner_munzel_logit', reason: r.reason } };
  }
  if (method === 'newcombe_5') return { ...out, ci: newcombe5(estimate, ny, nx, tInv(a, Infinity)) };
  if (method === 'newcombe_5_bm') {
    // Newcombe 5 score interval with its variance raised to the Brunner-Munzel variance where that is larger
    // (kappa = max(1, V_BM / V_N5(theta-hat))), and the t quantile at the Brunner-Munzel df (at least 1);
    // estimate 0 or 1 or no placement spread: kappa = 1 and the normal quantile, so plain Newcombe 5.
    const { v, df } = bmVariance(py, px), vn = vN5(estimate, ny, nx);
    const kappa = estimate > 0 && estimate < 1 && vn > 0 ? Math.max(1, v / vn) : 1;
    const q = v > 0 ? tInv(a, Math.max(df, 1)) : tInv(a, Infinity);
    return { ...out, ci: newcombe5(estimate, ny, nx, q, kappa), se: Math.sqrt(v), kappa, ...(v > 0 ? { df } : {}), validation: SIMULATION_ONLY };
  }
  if (method === 'hanley_mcneil_logit') {
    const t = estimate, v = (t * (1 - t) + (ny - 1) * (t / (2 - t) - t * t) + (nx - 1) * (2 * t * t / (1 + t) - t * t)) / (ny * nx);
    if (!(t > 0 && t < 1) || !(v > 0)) return { ...out, ci: null, reason: 'estimate_at_bound' };
    const se = Math.sqrt(v) / (t * (1 - t)), z = tInv(a, Infinity);
    return { ...out, ci: [expit(logit(t) - z * se), expit(logit(t) + z * se)], se: Math.sqrt(v) };
  }
  const { v, df } = bmVariance(py, px), se = Math.sqrt(v);
  if (!(v > 0)) return { ...out, ci: null, reason: 'no_placement_spread', se };
  const q = tInv(a, df);
  if (method === 'brunner_munzel_t') return { ...out, ci: [estimate - q * se, estimate + q * se], se, df };
  if (method === 'brunner_munzel_logit') {
    if (!(estimate > 0 && estimate < 1)) return { ...out, ci: null, reason: 'estimate_at_bound', se, df };
    const sl = se / (estimate * (1 - estimate));
    return { ...out, ci: [expit(logit(estimate) - q * sl), expit(logit(estimate) + q * sl)], se, df };
  }
  throw new Error('unknown_method');
}

// ---------------------------------------------------------------------------------------------------------------
// Row 6.5: rank-biserial correlation and Cliff's delta (job stats-a, 28 Nov 2026).
//
// Two independent groups. With U the Mann-Whitney count of pairs in which y is above x (ties count half),
//   r = 2 U / (ny nx) - 1                       Glass (1965) rank-biserial in the form of Kerby (2014, simple difference)
//   delta = [#(y > x) - #(y < x)] / (ny nx)     Cliff (1993)
// are the same number, and both are 2 theta - 1 with theta the probability of superiority above. So the interval is
// the interval of theta carried over, [2 lo - 1, 2 hi - 1]: the result never shows a theta and an r that disagree,
// and the default is the one already chosen for theta on its coverage simulation ('newcombe_5_bm'). Any method of
// METHODS may be named. 'cliff' is Cliff's own interval (Cliff 1993, Psychol Bull 114:494-509; Cliff 1996, Ordinal
// Methods for Behavioral Data Analysis; Feng and Cliff 2004, J Mod Appl Stat Methods 3:322-332): the unbiased variance
//   s2 = [nx^2 sum_i (d_i. - d)^2 + ny^2 sum_j (d_.j - d)^2 - sum_ij (d_ij - d)^2] / [ny nx (ny - 1)(nx - 1)],
// never taken below (1 - d^2) / (ny nx - 1), and the asymmetric limits
//   [d - d^3 -+ q s sqrt((1 - d^2)^2 + q^2 s^2)] / (1 - d^2 + q^2 s^2),   q the t quantile at ny + nx - 2 df
// (the result names it: quantile { distribution: 't', df }; with it the documented example of R effsize cliff.delta is
// reproduced to 7 digits, science review a3f671f54e35a5f6e, 29 Nov 2026),
// kept for comparison with other programs; it is not the default: on the stored seeded grid (test/sim-rankbiserial.json,
// node test/sim_rankbiserial.mjs) it covers less than the default in most cells, and at d = -1 or 1 it gives no interval
// (reason 'estimate_at_bound').
//   rankBiserial(y, x, { level, method }, { tInv }) -> { estimate, ci: [lo, hi] | null, level, method, se?, df?, reason? }
//   cliffDelta: the same function under its other name.
export const RANK_METHODS = [...METHODS, 'cliff'];
export function cliffVariance(y, x) {
  const ny = y.length, nx = x.length, { py, px, estimate } = placements(y, x), d = 2 * estimate - 1;
  let ties = 0; for (const v of y) for (const u of x) if (u === v) ties++;
  const rows = sum(py.map(p => (2 * p - 1 - d) ** 2)), cols = sum(px.map(p => (2 * p - 1 - d) ** 2));
  const cells = ny * nx - ties - ny * nx * d * d;   // sum over pairs of (d_ij - d)^2, d_ij = sign(y_i - x_j)
  const unbiased = (nx * nx * rows + ny * ny * cols - cells) / (ny * nx * (ny - 1) * (nx - 1)), floor = (1 - d * d) / (ny * nx - 1);
  return { d, unbiased, floor, variance: Math.max(unbiased, floor) };
}
export function rankBiserial(y, x, { level = 0.95, method = 'newcombe_5_bm' } = {}, { tInv }) {
  if (!RANK_METHODS.includes(method)) throw new Error('unknown_method');
  if (method !== 'cliff') {
    const { estimate, ci, ...rest } = superiorityInterval(y, x, { level, method }, { tInv });
    const out = { ...rest, estimate: 2 * estimate - 1, ci: ci && [2 * ci[0] - 1, 2 * ci[1] - 1] };
    if (typeof out.se === 'number') out.se = 2 * out.se;
    return out;
  }
  const ny = y.length, nx = x.length, d0 = 2 * placements(y, x).estimate - 1, out = { estimate: d0, level, method };
  if (ny < 2 || nx < 2) return { ...out, ci: null, reason: 'fewer_than_2_units' };
  const df = ny + nx - 2, { d, variance } = cliffVariance(y, x), z = tInv((1 + level) / 2, df), s = Math.sqrt(variance);
  if (!(Math.abs(d) < 1) || !(variance > 0)) return { ...out, ci: null, reason: 'estimate_at_bound', se: s };
  const k = z * s * Math.sqrt((1 - d * d) ** 2 + z * z * variance), den = 1 - d * d + z * z * variance;
  return { ...out, ci: [(d - d ** 3 - k) / den, (d - d ** 3 + k) / den], se: s, df, quantile: { distribution: 't', df } };
}
export const cliffDelta = rankBiserial;

// Row 2.15 (job stats-g2-s2, 10 Dec 2026): the Brunner-Munzel test (Brunner and Munzel 2000, Biom J 42:17-25) of theta = 1/2,
// two-sided: W = (theta-hat - 1/2) / se on the Brunner-Munzel df, with se and df those of bmVariance above, and the interval the
// Brunner-Munzel t interval ('brunner_munzel_t'), as the R package brunnermunzel gives them. No spread of the placements (the groups
// do not overlap, or every value is tied): no test (reason 'no_placement_spread').
//   brunnerMunzelTest(y, x, { level }, { tInv, tTwoSided }) -> { estimate, ci, level, se, df, statistic, p } or { estimate, ci: null, level, reason }
export function brunnerMunzelTest(y, x, { level = 0.95 } = {}, { tInv, tTwoSided }) {
  const r = superiorityInterval(y, x, { level, method: 'brunner_munzel_t' }, { tInv });
  if (!r.ci) return { estimate: r.estimate, ci: null, level, reason: r.reason };
  const statistic = (r.estimate - 0.5) / r.se;
  return { estimate: r.estimate, ci: r.ci, level, se: r.se, df: r.df, statistic, p: tTwoSided(statistic, r.df) };
}

// Matched pairs (the Wilcoxon signed-rank test): with the differences d = second - first, zero differences dropped
// (Wilcoxon's rule, as the test), and T+ and T- the sums of the midranks of |d| of the positive and negative
// differences,
//   r = (T+ - T-) / (T+ + T-)        matched-pairs rank-biserial (King and Minium; Kerby 2014, simple difference).
// T+ is also the count of pairs i <= j with d_i + d_j > 0 (a tie d_i + d_j = 0 counts half), so
// p = T+ / [n (n + 1) / 2] is a one-sample U statistic and r = 2 p - 1.
// T+ includes the i = j terms (d_i + d_i > 0 is d_i > 0, the rank of a difference counted against itself), so at a finite n
// p mixes P(d > 0), weight 2 / (n + 1), with P(d_i + d_j > 0) for two different pairs, weight (n - 1) / (n + 1); the
// U-statistic variance below is taken over the other differences only (the i = j term left out of h1).
// Interval, default 'score_u' (chosen on the stored seeded coverage grid, test/sim-rankbiserial.json): a score interval
// for p in the form of Wilson (1927). The variance of p is taken as V(t) = k 4 t (1 - t) V0, with V0 = (2n + 1) / [6 n (n + 1)]
// the variance of p when the differences are symmetric about 0 (Wilcoxon 1945; exact without ties, and never too small
// with them), so the limits are the roots of (p - t)^2 = q^2 V(t). k = max(1, VU / [4 p (1 - p) V0]) raises it to the
// U-statistic variance VU = 4 s2(h1) / n where that is larger (Hoeffding 1948; Sen 1960: h1_i the share of the other
// differences d_j with d_i + d_j > 0, ties half), and q is the t quantile at n - 1 df; at p = 0 or 1, k = 1 and q is
// the normal quantile. Each part is published; the combination is Oscail's own and is validated by the simulation only
// (as 'newcombe_5_bm' above). 'score' is the same with k = 1 and the normal quantile. 'fisher_z' is the interval other
// programs give (tanh of atanh(r) -+ z sqrt(4 V0)); it is kept for comparison only: on the same grid it covers too
// little away from r = 0 and has no interval at r = -1 or 1.
// A 'score_u' result carries validation SIMULATION_ONLY, and with fewer than 15 pairs used caution FEW_PAIRS: on the grid
// every cell that covers below 0.93 has 10 pairs (0.88 to 0.90 with two-peaked differences, where all ten differences are
// often positive although the true value is far from 1).
//   rankBiserialPaired(d, { level, method }, { tInv })
//     -> { estimate, ci: [lo, hi] | null, level, method, n, zeros, tPlus, tMinus, kappa?, df?, se?, validation?, caution?, reason? }
export function signedRankSums(d) {
  const nz = d.filter(v => v !== 0), n = nz.length;
  let plus = 0;
  const part = new Array(n).fill(0);   // part[i] = sum over j (j = i included) of h(d_i, d_j)
  for (let i = 0; i < n; i++) for (let j = i; j < n; j++) {
    // sign of d_i + d_j from the two sizes and signs, not from the sum: +Infinity + -Infinity is NaN (differences of finite values
    // near 1.7e308 overflow), and R's midranks of |d| tie the two (T+ 3.5, T- 2.5 for Inf, -Inf, 1)
    const x = nz[i], y = nz[j], ax = Math.abs(x), ay = Math.abs(y), lead = ax > ay ? x : ay > ax ? y : (x > 0) === (y > 0) ? x : 0;
    const h = lead > 0 ? 1 : lead === 0 ? 0.5 : 0;
    plus += h; part[i] += h; if (j !== i) part[j] += h;
  }
  const total = n * (n + 1) / 2;
  return { n, zeros: d.length - n, plus, minus: total - plus, total, part, nz };
}
export const PAIRED_METHODS = ['score_u', 'score', 'fisher_z'];
export function rankBiserialPaired(d, { level = 0.95, method = 'score_u' } = {}, { tInv }) {
  if (!PAIRED_METHODS.includes(method)) throw new Error('unknown_method');
  const q = signedRankSums(d), n = q.n, base = { level, method, n, zeros: q.zeros, tPlus: q.plus, tMinus: q.minus };
  if (n === 0) return { estimate: null, ci: null, ...base, reason: 'all_differences_zero' };
  const p = q.plus / q.total, r = (q.plus - q.minus) / q.total, out = { estimate: r, ...base };
  if (n < 2) return { ...out, ci: null, reason: 'fewer_than_2_units' };
  const v0 = (2 * n + 1) / (6 * n * (n + 1)), z = tInv((1 + level) / 2, Infinity), inside = p > 0 && p < 1;
  if (method === 'fisher_z') {
    if (!inside) return { ...out, ci: null, reason: 'estimate_at_bound' };
    const se = 2 * Math.sqrt(v0), a = Math.atanh(r);
    return { ...out, ci: [Math.tanh(a - z * se), Math.tanh(a + z * se)], se };
  }
  let kappa = 1, quant = z, extra = {};
  if (method === 'score_u' && inside) {
    const h1 = q.part.map((c, i) => (c - (q.nz[i] > 0 ? 1 : 0)) / (n - 1)), vu = 4 * varN1(h1) / n;
    kappa = Math.max(1, vu / (4 * p * (1 - p) * v0)); quant = tInv((1 + level) / 2, n - 1);
    extra = { kappa, df: n - 1, se: 2 * Math.sqrt(vu) };
  }
  const c = quant * quant * 4 * v0 * kappa, a = 1 + c, b = 2 * p + c, disc = Math.sqrt(Math.max(0, b * b - 4 * a * p * p));
  const lo = p <= 0 ? 0 : (b - disc) / (2 * a), hi = p >= 1 ? 1 : (b + disc) / (2 * a);
  return { ...out, ci: [2 * lo - 1, 2 * hi - 1], ...extra, ...(method === 'score_u' ? { validation: SIMULATION_ONLY, ...(n < 15 ? { caution: FEW_PAIRS } : {}) } : {}) };
}
