// Tally engine, results (describe): summaries of one column. Batch 4 (24 Nov 2026), catalogue rows 1.1, 1.3, 1.5.
// MIT, Copyright (c) 2026 Daniel Brady. Clean-room, from the formulas cited beside each part; every number is tested
// against R or SciPy output in test/describe.test.mjs (refs-batch4.json).
//
//   const D = await load();
//   D.harmonicMean(input)                      n / sum(1/x); refused when any value is 0 or negative
//   D.weightedMean({ values, weights })        sum(w x) / sum(w)
//   D.trimmedMean(input, { trim, level })      trimmed mean, its standard error and interval; the winsorised mean and SD
//   D.winsorised(input, { trim })              winsorised mean and SD (order statistics)
//   D.mad(input)                               median absolute deviation, raw and times 1.4826
//   D.skewKurt(input)                          skewness and kurtosis with standard errors; the two shape tests
//   D.mEstimators(input)                       Huber and Tukey biweight M-estimates of location
//
// input: a list of numbers, { values, holders } or [{ name, values, holders }] (one column). Units: when `holders`
// (one label per value: the cage, tank, plate; also spelt `holder`, in the input or the options: units.mjs) is given,
// every summary is of the holder means and n is the number of holders (unit: 'holder_means', counts: { values,
// holders }); the weighted mean refuses holders. A key that differs from these only in capitals is refused.
// Refusals { ok: false, analysis, reason }: values_missing, one_column_only, missing_values (null, undefined or NaN:
// refused, never dropped), values_not_numbers, values_too_large (beyond 1e75), no_values, holders_length_differs, holder_missing,
// holder_key_misspelt, holder_and_holders_differ, then each
// function's own (below). No result holds NaN or Infinity: a number that is not defined is null, with a reason beside it.
import { load as loadBoost } from '../distributions/module/tally_dist.mjs';
import { algorithmA } from '../qc/robust.mjs';
import { holdersOf } from './units.mjs';

const refuse = (analysis, reason, extra = {}) => ({ ok: false, analysis, reason, ...extra });
const sum = a => { let s = 0; for (const v of a) s += v; return s; };
const mean = a => sum(a) / a.length;
const variance = a => { const m = mean(a); let s = 0; for (const v of a) s += (v - m) * (v - m); return s / (a.length - 1); };
const sorted = a => [...a].sort((x, y) => x - y);
const medianSorted = s => { const h = s.length >> 1; return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2; };
const median = a => medianSorted(sorted(a));
const isMissing = v => v === null || v === undefined || (typeof v === 'number' && Number.isNaN(v));
const isList = a => Array.isArray(a) || ArrayBuffer.isView(a);
const fin = v => typeof v === 'number' && Number.isFinite(v);
const numOrNull = v => (fin(v) ? v : null);
const MAX_SIZE = 1e75;
export const MAD_CONSTANT = 1.4826;                     // R's mad(): the rounded 1 / qnorm(0.75)
export const MAD_CONSTANT_EXACT = 1.482602218505602;    // 1 / qnorm(0.75), SciPy median_abs_deviation(scale = 'normal')

// One column -> { x, unit, counts } or a refusal. With holders: the mean of each holder, in order of first appearance.
export function readColumn(analysis, input, { holdersAllowed = true, options } = {}) {
  let src = input;
  if (Array.isArray(src) && src.length && src.every(g => g !== null && typeof g === 'object' && !isList(g))) {
    if (src.length !== 1) return refuse(analysis, 'one_column_only');
    src = src[0];
  }
  const values = isList(src) ? src : src && typeof src === 'object' ? src.values : null;
  if (!isList(values)) return refuse(analysis, 'values_missing');
  const v = Array.from(values);
  if (v.some(isMissing)) return refuse(analysis, 'missing_values');
  if (v.some(y => !fin(y))) return refuse(analysis, 'values_not_numbers');
  if (v.some(y => Math.abs(y) > MAX_SIZE)) return refuse(analysis, 'values_too_large');   // sums of powers would overflow
  if (!v.length) return refuse(analysis, 'no_values');
  const h = holdersOf(src, options);
  if (h.reason) return refuse(analysis, h.reason);
  const holders = h.holders;
  if (holders === undefined) return { x: v, unit: 'values', counts: { values: v.length } };
  if (!holdersAllowed) return refuse(analysis, 'holders_not_supported');
  if (!isList(holders) || holders.length !== v.length) return refuse(analysis, 'holders_length_differs');
  const by = new Map();
  for (let i = 0; i < v.length; i++) {
    const h = holders[i];
    if (isMissing(h) || h === '') return refuse(analysis, 'holder_missing');
    const key = typeof h + ':' + String(h);
    if (!by.has(key)) by.set(key, []);
    by.get(key).push(v[i]);
  }
  return { x: [...by.values()].map(mean), unit: 'holder_means', counts: { values: v.length, holders: by.size } };
}
const head = (analysis, q) => ({ ok: true, analysis, n: q.x.length, unit: q.unit, counts: q.counts });
const levelOf = o => { const l = o && o.level !== undefined && o.level !== null ? o.level : 0.95; return fin(l) && l > 0 && l < 1 ? l : null; };

// ---------------------------------------------------------------- pure pieces (also used by the tests)
/** The g smallest values replaced by x(g+1) and the g largest by x(n-g), g = floor(n trim) (order statistics: WRS2
 *  winmean and winvar, SciPy mstats.winsorize; not psych's clipping at interpolated quantiles). */
export function winsorise(x, trim) {
  const s = sorted(x), n = s.length, g = Math.floor(n * trim);   // floor of the floating-point product, exactly as R's mean(x, trim)
  const lo = s[g], hi = s[n - g - 1];
  return { g, sorted: s, values: s.map(v => (v < lo ? lo : v > hi ? hi : v)) };
}
/** Moments about the mean: m2, m3, m4 with divisor n, on values centred and scaled by the largest deviation (no overflow). */
function moments(x) {
  // deviations from the first value (exact or nearly so when the values share a large offset), then from their own
  // mean: the rounding error of mean(x) itself, of the size of the offset's last bits, never enters the powers
  const n = x.length, x0 = x[0], dev = x.map(v => v - x0), md = mean(dev), m = x0 + md;
  let size = 0; for (const v of dev) if (Math.abs(v - md) > size) size = Math.abs(v - md);
  if (!(size > 0)) return { n, m, m2: 0, m3: 0, m4: 0, flat: true };
  let e1 = 0; for (const v of dev) e1 += (v - md) / size;
  const corr = e1 / n;                                // what is left of the mean after rounding: taken off below
  let a2 = 0, a3 = 0, a4 = 0;
  for (const v of dev) { const d = (v - md) / size - corr, d2 = d * d; a2 += d2; a3 += d2 * d; a4 += d2 * d2; }
  // flat: the spread is rounding error of the values (all equal but for the last bits)
  return { n, m, size, m2: a2 / n, m3: a3 / n, m4: a4 / n, flat: !(size > 1e-13 * Math.max(Math.abs(m), size)) };
}
/** D'Agostino's (1970) skewness test, the transformation as moments::agostino.test and SciPy skewtest: z only. */
export function dagostinoZ(g1, n) {
  let y = g1 * Math.sqrt((n + 1) * (n + 3) / (6 * (n - 2)));
  const beta2 = 3 * (n * n + 27 * n - 70) * (n + 1) * (n + 3) / ((n - 2) * (n + 5) * (n + 7) * (n + 9));
  const W2 = -1 + Math.sqrt(2 * (beta2 - 1)), delta = 1 / Math.sqrt(0.5 * Math.log(W2)), alpha = Math.sqrt(2 / (W2 - 1));
  y /= alpha;
  return delta * Math.log(y + Math.sqrt(y * y + 1));
}
/** Anscombe and Glynn's (1983) kurtosis test, as moments::anscombe.test and SciPy kurtosistest: z only (b2 = m4 / m2^2). */
export function anscombeZ(b2, n) {
  const E = 3 * (n - 1) / (n + 1), V = 24 * n * (n - 2) * (n - 3) / ((n + 1) * (n + 1) * (n + 3) * (n + 5));
  const x = (b2 - E) / Math.sqrt(V);
  const rb1 = 6 * (n * n - 5 * n + 2) / ((n + 7) * (n + 9)) * Math.sqrt(6 * (n + 3) * (n + 5) / (n * (n - 2) * (n - 3)));
  const A = 6 + 8 / rb1 * (2 / rb1 + Math.sqrt(1 + 4 / (rb1 * rb1)));
  const den = 1 + x * Math.sqrt(2 / (A - 4));
  if (den === 0) return NaN;
  const t2 = Math.sign(den) * Math.cbrt((1 - 2 / A) / Math.abs(den));
  return (1 - 2 / (9 * A) - t2) / Math.sqrt(2 / (9 * A));
}

// M-estimation pieces. psi functions on the standardised residual u, with their derivatives.
const PSI = {
  huber: k => ({ psi: u => (Math.abs(u) <= k ? u : k * Math.sign(u)), d: u => (Math.abs(u) <= k ? 1 : 0), w: u => (Math.abs(u) <= k ? 1 : k / Math.abs(u)) }),
  bisquare: c => ({ psi: u => { const t = (u / c) ** 2; return t < 1 ? u * (1 - t) ** 2 : 0; }, d: u => { const t = (u / c) ** 2; return t < 1 ? (1 - t) * (1 - 5 * t) : 0; },
    w: u => { const t = (u / c) ** 2; return t < 1 ? (1 - t) ** 2 : 0; } }),
};
const TOL = 1e-10, MAX_ITER = 1000;
/** MASS::huber(y, k): the scale stays at mad(y) (centre the median, constant 1.4826); mu <- mean of the values
 *  clamped to mu -+ k s, from the median, until the change is below TOL s. */
function huberFixedScale(y, k, s) {
  let mu = median(y), iterations = 0, converged = false;
  while (iterations < MAX_ITER) {
    const lo = mu - k * s, hi = mu + k * s;
    let t = 0; for (const v of y) t += v < lo ? lo : v > hi ? hi : v;
    const next = t / y.length; iterations++;
    const done = Math.abs(next - mu) <= TOL * s;
    mu = next;
    if (done) { converged = true; break; }
  }
  return { location: mu, iterations, converged };
}
/** MASS::rlm(y ~ 1) for a location: reweighted least squares from the mean, the scale re-estimated at every pass as
 *  median(|residual|) / 0.6745 (about 0, the rounded 0.6745), until the location changes by less than TOL of the scale.
 *  SE as summary.rlm (method XtX, one parameter). */
function rlmLocation(y, fam) {
  const n = y.length;
  let mu = mean(y), s = NaN, iterations = 0, converged = false;
  while (iterations < MAX_ITER) {
    s = median(y.map(v => Math.abs(v - mu))) / 0.6745;
    if (!(s > 0)) return { zeroScale: true };
    let sw = 0, swy = 0;
    for (const v of y) { const w = fam.w((v - mu) / s); sw += w; swy += w * v; }
    if (!(sw > 0)) return { noWeight: true };
    const next = swy / sw; iterations++;
    const done = Math.abs(next - mu) <= TOL * s;
    mu = next;
    if (done) { converged = true; break; }
  }
  const u = y.map(v => (v - mu) / s), pp = u.map(fam.d), mn = mean(pp);
  const S = s * s * sum(u.map(v => fam.psi(v) ** 2)) / (n - 1), kappa = 1 + variance(pp) / (n * mn * mn);
  const se = Math.sqrt(S) * kappa / (mn * Math.sqrt(n));
  // mean psi' can be 0 or negative for a redescending psi (most values far out): then no SE
  const seOk = fin(se) && se > 0 && mn > 0;
  return { location: mu, scale: s, se: seOk ? se : null, ...(seOk ? {} : { seReason: 'not_computable' }), iterations, converged };
}

export function createDescribe({ B }) {
  const tQ = (p, df) => B.t_quantile(p, df);
  const p2 = z => Math.min(1, 2 * B.norm_sf(Math.abs(z)));

  /** Harmonic mean n / sum(1 / x) (as psych::harmonic.mean for positive values). Not defined when any value is 0 or
   *  negative: refused with reason not_positive (the counts of zeros and negatives beside it). */
  function harmonicMean(input, options) {
    const an = 'harmonicmean', q = readColumn(an, input, { options }); if (q.ok === false) return q;
    const zeros = q.x.filter(v => v === 0).length, negatives = q.x.filter(v => v < 0).length;
    if (zeros || negatives) return refuse(an, 'not_positive', { n: q.x.length, zeros, negatives });
    const h = q.x.length / sum(q.x.map(v => 1 / v));
    if (!fin(h)) return refuse(an, 'not_computable', { n: q.x.length });
    return { ...head(an, q), harmonicMean: h, method: 'n_over_sum_of_reciprocals' };
  }

  /** Weighted mean sum(w x) / sum(w) (R weighted.mean). A weight of 0 drops its value; a negative weight is refused.
   *  frequencySD: only when every weight is a whole number, the SD of the values repeated w times (divisor sum(w) - 1);
   *  it is not an SD of the unrepeated values, and null (frequencySDReason) for other weights. Refusals: weights_missing,
   *  lengths_differ, weights_not_numbers, negative_weight, weights_sum_to_zero, holders_not_supported. */
  function weightedMean(input, options) {
    const an = 'weightedmean';
    if (input === null || typeof input !== 'object' || isList(input)) return refuse(an, isList(input) ? 'weights_missing' : 'values_missing');
    const hw = holdersOf(input, options); if (hw.reason) return refuse(an, hw.reason);
    const q = readColumn(an, { values: input.values, holders: hw.holders }, { holdersAllowed: false }); if (q.ok === false) return q;
    if (!isList(input.weights)) return refuse(an, 'weights_missing');
    const w = Array.from(input.weights), x = q.x;
    if (w.length !== x.length) return refuse(an, 'lengths_differ');
    if (w.some(isMissing)) return refuse(an, 'missing_values');
    if (w.some(v => !fin(v))) return refuse(an, 'weights_not_numbers');
    if (w.some(v => v < 0)) return refuse(an, 'negative_weight');
    // scaled by the largest weight and value: no overflow in the sums
    let wmax = 0; for (const v of w) if (v > wmax) wmax = v;
    if (!(wmax > 0)) return refuse(an, 'weights_sum_to_zero', { n: x.length });
    let sw = 0, swx = 0; for (let i = 0; i < x.length; i++) { const r = w[i] / wmax; sw += r; swx += r * x[i]; }
    const m = swx / sw, sumW = sum(w), whole = w.every(Number.isInteger);
    if (!fin(m) || !fin(sumW)) return refuse(an, 'not_computable', { n: x.length });
    let fsd = null, why = whole ? null : 'weights_are_not_whole_numbers';
    if (whole && sumW > 1) { let ss = 0; for (let i = 0; i < x.length; i++) ss += w[i] * (x[i] - m) ** 2; fsd = numOrNull(Math.sqrt(ss / (sumW - 1))); if (fsd === null) why = 'not_computable'; }
    else if (whole) why = 'weights_sum_to_1';
    return { ...head(an, q), nUsed: w.filter(v => v > 0).length, weightedMean: m, sumWeights: sumW, method: 'sum_wx_over_sum_w',
      frequencySD: fsd, ...(fsd === null ? { frequencySDReason: why } : { frequencySDMeaning: 'sd_of_values_repeated_by_whole_number_weights' }) };
  }

  function trimOf(o) { const t = o && o.trim !== undefined && o.trim !== null ? o.trim : 0.2; return fin(t) && t >= 0 && t < 0.5 ? t : null; }
  function winsorBlock(x, trim) {
    const w = winsorise(x, trim), n = x.length, v = n > 1 ? variance(w.values) : null;
    return { w, block: { mean: mean(w.values), variance: v, sd: v === null ? null : Math.sqrt(v), ...(v === null ? { sdReason: 'one_value' } : {}), divisor: 'n_minus_1',
      convention: 'order_statistics_g_smallest_and_g_largest_replaced_as_wrs2_and_scipy' } };
  }

  /** Trimmed mean: g = floor(n trim) values cut from each end (R mean(x, trim); the product in floating point, as R).
   *  se: Tukey and McLaughlin (1963), s_w / ((1 - 2 trim) sqrt(n)) with the nominal trim and s_w the winsorised SD: the
   *  form of WRS2::trimse, used by the one-sample trimmed-mean (Yuen) test. ci: trimmed mean -+ t(df = n - 2g - 1) se.
   *  seOther: the same with g / n in place of the trim (differs when n trim is not whole) and sqrt((n - 1) s_w^2 / (h (h - 1))),
   *  h = n - 2g, with their intervals. trim: 0 up to (not including) 0.5, default 0.2. Refusals: bad_trim, bad_level. */
  function trimmedMean(input, options = {}) {
    const an = 'trimmedmean', q = readColumn(an, input, { options }); if (q.ok === false) return q;
    const trim = trimOf(options), level = levelOf(options);
    if (trim === null) return refuse(an, 'bad_trim');
    if (level === null) return refuse(an, 'bad_level');
    const x = q.x, n = x.length, { w, block } = winsorBlock(x, trim), g = w.g, h = n - 2 * g, df = h - 1;
    const tm = mean(w.sorted.slice(g, n - g));
    const out = { ...head(an, q), trim, g, kept: h, trimmedMean: tm, trimRule: 'g_is_floor_of_n_times_trim_per_tail',
      se: null, seMethod: 'tukey_mclaughlin_1963_nominal_trim_as_wrs2_trimse', df: df >= 1 ? df : null, level, ci: null, seOther: null, winsorised: block };
    const sw = block.sd, why = n < 2 ? 'one_value' : !(sw > 0) ? 'no_spread_after_winsorising' : df < 1 ? 'no_degrees_of_freedom' : null;
    if (why) { out.seReason = why; out.ciReason = why; return out; }
    const tc = tQ(1 - (1 - level) / 2, df), band = se => { const lo = tm - tc * se, hi = tm + tc * se; return fin(se) && se > 0 && lo < tm && tm < hi ? [lo, hi] : null; };
    const se = sw / ((1 - 2 * trim) * Math.sqrt(n)), seG = sw / ((1 - 2 * g / n) * Math.sqrt(n)), seY = Math.sqrt((n - 1) * sw * sw / (h * (h - 1)));
    out.se = numOrNull(se); out.ci = band(se);
    if (out.se === null) out.seReason = 'not_computable';
    if (out.ci === null) out.ciReason = 'not_computable';
    out.seOther = { gOverN: { se: numOrNull(seG), ci: band(seG), method: 'tukey_mclaughlin_with_g_over_n' }, yuen: { se: numOrNull(seY), ci: band(seY), method: 'yuen_sqrt_n_minus_1_sw2_over_h_h_minus_1' } };
    return out;
  }

  /** Winsorised mean and SD by order statistics (see winsorise); SD with divisor n - 1. Refusal: bad_trim. */
  function winsorised(input, options = {}) {
    const an = 'winsorised', q = readColumn(an, input, { options }); if (q.ok === false) return q;
    const trim = trimOf(options); if (trim === null) return refuse(an, 'bad_trim');
    const { w, block } = winsorBlock(q.x, trim);
    return { ...head(an, q), trim, g: w.g, ...block };
  }

  /** MAD = median(|x - median(x)|), plain medians (R mad(low = FALSE, high = FALSE)); madScaled = 1.4826 MAD (R's
   *  default), madScaledExact with 1 / qnorm(0.75). MAD = 0 (half or more of the values equal the median) is reported
   *  as 0 with madIsZero and the warning mad_zero_values_tied: it is then no measure of spread. */
  function mad(input, options) {
    const an = 'mad', q = readColumn(an, input, { options }); if (q.ok === false) return q;
    const med = median(q.x), raw = median(q.x.map(v => Math.abs(v - med)));
    if (!fin(med) || !fin(raw)) return refuse(an, 'not_computable', { n: q.x.length });
    return { ...head(an, q), median: med, mad: raw, madScaled: MAD_CONSTANT * raw, constant: MAD_CONSTANT, madScaledExact: MAD_CONSTANT_EXACT * raw, constantExact: MAD_CONSTANT_EXACT,
      madIsZero: raw === 0, warnings: raw === 0 ? ['mad_zero_values_tied'] : [] };
  }

  /** Skewness and kurtosis. Main: G1 and G2 (type 2: SPSS, SAS, Excel SKEW and KURT, the page's own; G2 is excess
   *  kurtosis) with their exact normal-theory standard errors (Cramer 1997; Joanes and Gill 1998):
   *    SE(G1) = sqrt(6 n (n - 1) / ((n - 2)(n + 1)(n + 3))),  SE(G2) = sqrt(24 n (n - 1)^2 / ((n - 3)(n - 2)(n + 3)(n + 5))),
   *  and z = G / SE. Also g1 = m3 / m2^1.5, g2 = m4 / m2^2 - 3 (type 1), b1 = m3 / s^3, b2 = m4 / s^4 - 3 (type 3, Minitab).
   *  tests.skewness: D'Agostino (1970), refused below 8 values; tests.kurtosis: Anscombe and Glynn (1983), refused below
   *  20 values (the approximation holds from 20). Refusals: fewer_than_3_values, no_spread. With 3 values the kurtosis
   *  block is null (kurtosisReason fewer_than_4_values). The SEs assume a normal population and are not a test of
   *  normality by themselves (notes). */
  function skewKurt(input, options) {
    const an = 'skewness', q = readColumn(an, input, { options }); if (q.ok === false) return q;
    const x = q.x, n = x.length;
    if (n < 3) return refuse(an, 'fewer_than_3_values', { n });
    const mo = moments(x);
    if (mo.flat) return refuse(an, 'no_spread', { n });
    const g1 = mo.m3 / mo.m2 ** 1.5, g2 = mo.m4 / (mo.m2 * mo.m2) - 3, r = (n - 1) / n;   // s^2 = m2 n / (n - 1)
    const G1 = Math.sqrt(n * (n - 1)) / (n - 2) * g1, seG1 = Math.sqrt(6 * n * (n - 1) / ((n - 2) * (n + 1) * (n + 3)));
    const out = { ...head(an, q), skewness: { G1, se: seG1, z: G1 / seG1, g1, b1: g1 * r ** 1.5, main: 'G1_type_2' }, kurtosis: null,
      tests: { skewness: null, kurtosis: null }, notes: ['se_assumes_normal_population', 'se_ratio_is_not_a_normality_test'] };
    if (n < 4) out.kurtosisReason = 'fewer_than_4_values';
    else {
      const G2 = (n - 1) / ((n - 2) * (n - 3)) * ((n + 1) * g2 + 6), seG2 = Math.sqrt(24 * n * (n - 1) ** 2 / ((n - 3) * (n - 2) * (n + 3) * (n + 5)));
      out.kurtosis = { G2, se: seG2, z: G2 / seG2, g2, b2: (g2 + 3) * r * r - 3, main: 'G2_type_2_excess' };
    }
    const shape = (z, method) => (fin(z) ? { statistic: 'z', method, value: z, p: p2(z), sided: 'two' } : null);
    if (n < 8) out.tests.skewnessReason = 'fewer_than_8_values';
    else { out.tests.skewness = shape(dagostinoZ(g1, n), 'dagostino_1970'); if (!out.tests.skewness) out.tests.skewnessReason = 'not_computable'; }
    if (n < 20) out.tests.kurtosisReason = 'fewer_than_20_values';
    else { out.tests.kurtosis = shape(anscombeZ(g2 + 3, n), 'anscombe_glynn_1983'); if (!out.tests.kurtosis) out.tests.kurtosisReason = 'not_computable'; }
    return out;
  }

  /** M-estimates of location, each iterated until the location changes by less than 1e-10 of the scale.
   *    huber            MASS::huber(y, k = 1.5): Huber's psi, the scale held at 1.4826 MAD.
   *    huberProposal2   MASS::hubers(y, k = 1.5): location and scale together (Huber's proposal 2), by the shared
   *                     core ../qc/robust.mjs algorithmA with exact constants (the same fixed point).
   *    biweight         Tukey's biweight (bisquare, c = 4.685) as MASS::rlm(y ~ 1, psi = psi.bisquare): from the mean, the
   *                     scale median|residual| / 0.6745 re-estimated at every pass; se as summary.rlm, t on n - 1 df.
   *                     Redescending: more than one solution can exist; this is the one reached from the mean.
   *    huberRlm         MASS::rlm(y ~ 1, k = 1.345), the same way.
   *    biweightOneStep  one step from the median with c = 6 and the raw MAD (astropy biweight_location): another estimator.
   *  R's own defaults stop earlier (rlm acc 1e-4: differs from these values in the 5th digit; huber and hubers tol 1e-6:
   *  7th digit); notes say so. Refusals: fewer_than_3_values, scale_zero (MAD = 0, half or more of the values tied:
   *  no M-estimate is defined; R's three functions give three different answers there, none with a warning). */
  function mEstimators(input, options) {
    const an = 'mestimators', q = readColumn(an, input, { options }); if (q.ok === false) return q;
    const y = q.x, n = y.length;
    if (n < 3) return refuse(an, 'fewer_than_3_values', { n });
    const med = median(y), rawMad = median(y.map(v => Math.abs(v - med))), s0 = MAD_CONSTANT * rawMad;
    if (!(rawMad > 0) || !fin(s0)) return refuse(an, 'scale_zero', { n, median: numOrNull(med) });
    const warnings = [];
    const h = huberFixedScale(y, 1.5, s0);
    const a = algorithmA(y, { constants: 'exact', tol: 1e-12 });
    if (a.error) return refuse(an, a.error === 'scale_zero' ? 'scale_zero' : 'not_computable', { n });
    const rl = (fam, name) => { const r = rlmLocation(y, fam); return r.zeroScale ? { zero: true } : r.noWeight ? { none: true } : { ...r, method: name, df: n - 1 }; };
    const bi = rl(PSI.bisquare(4.685), 'tukey_biweight_c_4.685_as_mass_rlm_psi_bisquare'), hr = rl(PSI.huber(1.345), 'huber_k_1.345_as_mass_rlm');
    if (bi.zero || hr.zero) return refuse(an, 'scale_zero', { n, median: med });
    // one step from the median (astropy.stats.biweight_location, c = 6, raw MAD)
    let num = 0, den = 0; for (const v of y) { const u = (v - med) / (6 * rawMad); if (Math.abs(u) < 1) { const w = (1 - u * u) ** 2; num += (v - med) * w; den += w; } }
    const out = { ...head(an, q), median: med, madScaled: s0,
      huber: { k: 1.5, location: h.location, scale: s0, scaleHeld: 'mad_times_1.4826', method: 'huber_k_1.5_mad_scale_as_mass_huber', iterations: h.iterations, converged: h.converged },
      huberProposal2: { k: 1.5, location: a.xRobust, scale: a.sRobust, method: 'huber_proposal_2_k_1.5_as_mass_hubers', iterations: a.iterations, converged: a.converged },
      biweight: bi.none ? null : bi, huberRlm: hr,
      biweightOneStep: den > 0 ? { c: 6, location: med + num / den, method: 'one_step_from_median_raw_mad_as_astropy_biweight_location' } : null,
      tolerance: TOL, notes: ['iterated_to_1e-10_of_scale', 'r_rlm_default_stops_at_1e-4_and_differs_in_5th_digit', 'r_huber_default_tol_1e-6_differs_in_7th_digit', 'biweight_redescending_solution_reached_from_mean'], warnings };
    if (bi.none) out.biweightReason = 'no_value_within_the_biweight_window';
    for (const [k, r] of [['huber', out.huber], ['huberProposal2', out.huberProposal2], ['biweight', out.biweight], ['huberRlm', out.huberRlm]]) if (r && !r.converged) warnings.push(k + '_not_converged');
    return out;
  }

  return { harmonicMean, weightedMean, trimmedMean, winsorised, mad, skewKurt, mEstimators,
    ANALYSES: ['harmonicmean', 'weightedmean', 'trimmedmean', 'winsorised', 'mad', 'skewness', 'mestimators'] };
}

let pending = null;
export function load(options = {}) {
  if (!pending) pending = loadBoost(options.distBytes).then(B => createDescribe({ B })).catch(e => { pending = null; throw e; });
  return pending;
}
