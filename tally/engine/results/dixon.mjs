// Tally engine, results (outliers): Dixon's ratio tests r10, r11, r21 and r22 for one outlier at either end of a small
// sample from a normal distribution. Catalogue 1.13 (26 Nov 2026): r10 (Dixon's Q) is also in basic.mjs ('outliers',
// method 'dixon'); this file adds the other three ratios and the usual choice of ratio by sample size.
// Flags only: a flag marks a value for the researcher to look at; nothing is removed or changed (action 'flag_only').
// MIT, Copyright (c) 2026 Daniel Brady. Clean-room, from Dixon 1951 (Ann. Math. Statist. 22:68-78), sorted values
// x1 <= ... <= xn, the suspect value at the high end (the low end is the mirror image):
//   r10 = (xn - x[n-1]) / (xn - x1)   n 3 to 30     recommended for n = 3 to 7
//   r11 = (xn - x[n-1]) / (xn - x2)   n 4 to 30     recommended for n = 8 to 10   (leaves out one value at the far end)
//   r21 = (xn - x[n-2]) / (xn - x2)   n 5 to 30     recommended for n = 11 to 13  (looks past one neighbour of the suspect)
//   r22 = (xn - x[n-2]) / (xn - x3)   n 6 to 30     recommended for n = 14 to 30
// options.ratio 'auto' (default) takes the recommended ratio for n (Dixon 1951; the same ranges as Rorabacher 1991,
// Anal. Chem. 63:139-146); a named ratio is used as asked, with the note 'not_the_recommended_ratio_for_this_n'.
// Critical values, two-sided (each end at alpha / 2), alpha 0.10, 0.05 or 0.01: computed from the distribution of the
// ratio for normal samples by numerical integration, to 5 places (docs/jobs/dixon-noec/make_refs_dixon.py), checked
// there by a finer grid (1e-12), by Monte Carlo (2 * 10^6 samples per n, largest difference 0.001) and, for r10, against
// the table already in basic.mjs (equal to 5 places). Printed tables (Rorabacher 1991, 3 places) differ in the third
// place for some n (r10: up to 0.006, basic.mjs); the paper could not be opened, so its other columns are not typed here.
// A value is flagged when its ratio is greater than the critical value. No P value: the table gives the decision only.
// Each end is tested at alpha / 2, so a flag at either end comes in at most alpha of normal samples (less where both
// ends tend to be flagged together: r22 at n = 6, about 0.03 at alpha 0.05, by simulation in the tests).
// input: a list of numbers, { values, holders } or [{ name, values, holders }] (describe.mjs readColumn). With holders
// (the cage, tank, plate of each value) the test is on the holder means, n is the number of holders and `row` is the
// holder's place in order of first appearance (from 0).
// Refusals { ok: false, analysis: 'outliers', method: 'dixon_ratio', reason }: readColumn's, fewer_than_3_values,
// dixon_needs_3_to_30_values, bad_ratio, <ratio>_needs_<n>_to_30_values, bad_alpha, no_spread.
// An end where the ratio's denominator is zero (ties) is not tested: ratio null, reason 'no_spread_at_this_end'.
//   dixonRatio(input, { ratio, alpha })
import { readColumn } from './describe.mjs';

export const DIXON_N_MAX = 30;
// i - 1 values left out at the far end, j - 1 neighbours looked past, smallest n, recommended n
export const DIXON_RATIOS = Object.freeze({
  r10: Object.freeze({ skipFar: 0, skipNear: 0, nMin: 3, recommended: [3, 7] }),
  r11: Object.freeze({ skipFar: 1, skipNear: 0, nMin: 4, recommended: [8, 10] }),
  r21: Object.freeze({ skipFar: 1, skipNear: 1, nMin: 5, recommended: [11, 13] }),
  r22: Object.freeze({ skipFar: 2, skipNear: 1, nMin: 6, recommended: [14, 30] }) });
export const DIXON_SOURCE = 'numerical_integration_of_the_ratio_distribution_for_normal_samples_checked_by_monte_carlo';
// TABLE[ratio][alpha][n - nMin], n = nMin to 30
const TABLE = {
  r10: {
    0.1: [0.94126, 0.76553, 0.64236, 0.56242, 0.50733, 0.46707, 0.43627, 0.41186, 0.39195, 0.37536, 0.36128, 0.34913, 0.33854, 0.32919, 0.32087, 0.3134, 0.30664, 0.3005, 0.29488, 0.28972, 0.28495, 0.28053, 0.27642, 0.27258, 0.26899, 0.26562, 0.26244, 0.25945],
    0.05: [0.97021, 0.82975, 0.71024, 0.62751, 0.56895, 0.5256, 0.4922, 0.46559, 0.44384, 0.42567, 0.41022, 0.39689, 0.38524, 0.37496, 0.36579, 0.35756, 0.35011, 0.34334, 0.33714, 0.33144, 0.32617, 0.32129, 0.31674, 0.3125, 0.30852, 0.30479, 0.30128, 0.29796],
    0.01: [0.99397, 0.92066, 0.8232, 0.7427, 0.68108, 0.63363, 0.59627, 0.56613, 0.54129, 0.52043, 0.50262, 0.48721, 0.47372, 0.46179, 0.45115, 0.44158, 0.43291, 0.42502, 0.4178, 0.41115, 0.405, 0.3993, 0.394, 0.38904, 0.38439, 0.38003, 0.37592, 0.37204] },
  r11: {
    0.1: [0.95497, 0.80671, 0.69111, 0.61119, 0.55398, 0.51117, 0.47789, 0.4512, 0.42926, 0.41086, 0.39516, 0.38159, 0.3697, 0.3592, 0.34983, 0.3414, 0.33378, 0.32684, 0.32049, 0.31465, 0.30925, 0.30425, 0.2996, 0.29526, 0.29119, 0.28737, 0.28377],
    0.05: [0.97741, 0.86247, 0.75435, 0.6742, 0.615, 0.56995, 0.53458, 0.50603, 0.48246, 0.46262, 0.44565, 0.43095, 0.41806, 0.40664, 0.39645, 0.38728, 0.37897, 0.3714, 0.36446, 0.35808, 0.35218, 0.34671, 0.34161, 0.33685, 0.33239, 0.3282, 0.32426],
    0.01: [0.99547, 0.93776, 0.85482, 0.78135, 0.72226, 0.67518, 0.63721, 0.60604, 0.58002, 0.55794, 0.53895, 0.52243, 0.50789, 0.49498, 0.48342, 0.473, 0.46355, 0.45493, 0.44701, 0.43973, 0.43298, 0.42672, 0.42088, 0.41543, 0.41031, 0.4055, 0.40097] },
  r21: {
    0.1: [0.97609, 0.87763, 0.78389, 0.71084, 0.65457, 0.61039, 0.57487, 0.54568, 0.52125, 0.50045, 0.48251, 0.46684, 0.45302, 0.44072, 0.42969, 0.41973, 0.41068, 0.40241, 0.39481, 0.38781, 0.38132, 0.3753, 0.36968, 0.36443, 0.3595, 0.35487],
    0.05: [0.98809, 0.91404, 0.83002, 0.75972, 0.70367, 0.65881, 0.62233, 0.59213, 0.56672, 0.54501, 0.52623, 0.5098, 0.49528, 0.48234, 0.47072, 0.46021, 0.45066, 0.44192, 0.43389, 0.42648, 0.41962, 0.41324, 0.40729, 0.40172, 0.39649, 0.39157],
    0.01: [0.99762, 0.9618, 0.90144, 0.84128, 0.78883, 0.74468, 0.70765, 0.67639, 0.64973, 0.62674, 0.60672, 0.58912, 0.5735, 0.55954, 0.54697, 0.53559, 0.52521, 0.51571, 0.50698, 0.4989, 0.49141, 0.48445, 0.47794, 0.47185, 0.46613, 0.46074] },
  r22: {
    0.1: [0.97926, 0.8917, 0.80499, 0.73519, 0.68014, 0.63615, 0.60033, 0.5706, 0.54551, 0.52403, 0.5054, 0.48907, 0.47461, 0.46171, 0.45011, 0.43962, 0.43006, 0.42132, 0.41328, 0.40586, 0.39899, 0.39259, 0.38662, 0.38104, 0.3758],
    0.05: [0.98969, 0.92446, 0.84786, 0.78168, 0.72759, 0.68349, 0.64711, 0.61666, 0.59081, 0.56859, 0.54925, 0.53225, 0.51718, 0.5037, 0.49156, 0.48056, 0.47054, 0.46136, 0.45291, 0.44511, 0.43787, 0.43113, 0.42484, 0.41895, 0.41342],
    0.01: [0.99795, 0.96674, 0.91293, 0.85774, 0.80841, 0.76604, 0.72993, 0.69905, 0.67244, 0.64932, 0.62904, 0.61111, 0.59513, 0.58079, 0.56784, 0.55607, 0.54533, 0.53546, 0.52637, 0.51796, 0.51015, 0.50287, 0.49606, 0.48968, 0.48369] } };

const A = 'outliers', METHOD = 'dixon_ratio';
const refuse = (reason, extra = {}) => ({ ok: false, analysis: A, method: METHOD, reason, ...extra });

/** The critical value of a ratio ('r10', 'r11', 'r21', 'r22') for n values at two-sided alpha 0.1, 0.05 or 0.01; null if not tabulated. */
export function dixonCritical(ratio, n, alpha) {
  const d = DIXON_RATIOS[ratio], col = d && Object.hasOwn(TABLE[ratio], String(alpha)) ? TABLE[ratio][String(alpha)] : null;
  return col && Number.isInteger(n) && n >= d.nMin && n <= DIXON_N_MAX ? col[n - d.nMin] : null;
}
/** The ratio Dixon recommends for n values (3 to 30); null outside that range. */
export function dixonRecommended(n) {
  for (const [name, d] of Object.entries(DIXON_RATIOS)) if (n >= d.recommended[0] && n <= d.recommended[1]) return name;
  return null;
}

export function dixonRatio(input, options = {}) {
  const o = options || {}, q = readColumn(A, input, { options: o });
  if (q.ok === false) return refuse(q.reason);
  const n = q.x.length, base = { n, unit: q.unit };
  if (n < 3) return refuse('fewer_than_3_values', base);
  if (n > DIXON_N_MAX) return refuse('dixon_needs_3_to_30_values', base);
  const alpha = o.alpha === undefined || o.alpha === null ? 0.05 : o.alpha;
  if (!(typeof alpha === 'number' && Object.hasOwn(TABLE.r10, String(alpha)))) return refuse('bad_alpha', { ...base, allowed: [0.1, 0.05, 0.01] });
  const asked = o.ratio === undefined || o.ratio === null ? 'auto' : o.ratio, recommended = dixonRecommended(n);
  if (asked !== 'auto' && !(typeof asked === 'string' && Object.hasOwn(DIXON_RATIOS, asked))) return refuse('bad_ratio', { ...base, allowed: ['auto', ...Object.keys(DIXON_RATIOS)] });
  const ratio = asked === 'auto' ? recommended : asked, d = DIXON_RATIOS[ratio];
  if (n < d.nMin) return refuse(`${ratio}_needs_${d.nMin}_to_30_values`, base);
  const s = q.x.map((value, row) => ({ value, row })).sort((a, b) => a.value - b.value || a.row - b.row);
  const v = k => s[k].value;
  if (!(v(n - 1) > v(0))) return refuse('no_spread', base);
  const critical = dixonCritical(ratio, n, alpha), i = d.skipFar, j = d.skipNear + 1;
  // differences of the stored values; a ratio is a quotient of two such differences, each exact to one rounding step
  const end = (name, gap, width, at) => {
    const head = { end: name, row: at.row, value: at.value };
    if (!(width > 0)) return { ...head, ratio: null, reason: 'no_spread_at_this_end', flagged: false };
    const r = gap / width;
    return { ...head, ratio: r, flagged: r > critical };
  };
  const top = s.find(e => e.value === v(n - 1));   // of tied largest values, the first row
  const low = end('low', v(j) - v(0), v(n - 1 - i) - v(0), s[0]), high = end('high', v(n - 1) - v(n - 1 - j), v(n - 1) - v(i), top);
  const flagged = [low, high].filter(e => e.flagged).map(e => ({ row: e.row, value: e.value, end: e.end, statistic: ratio, statisticValue: e.ratio, critical, rule: METHOD }));
  const notes = ['assumes_normal_values', d.skipNear ? 'three_outliers_at_one_end_can_mask' : 'two_outliers_at_one_end_can_mask'];
  if (asked === 'auto') notes.push('ratio_chosen_by_n');
  else if (ratio !== recommended) notes.push('not_the_recommended_ratio_for_this_n');
  if (low.ratio === null || high.ratio === null) notes.push('one_end_not_tested_no_spread');
  return { ok: true, analysis: A, method: METHOD, action: 'flag_only', removed: 0, ...base,
    rule: { test: 'dixon_1951', ratio, recommendedRatio: recommended, sides: 'two', alpha, n: [d.nMin, DIXON_N_MAX], flagIf: 'ratio > critical, at each end', criticalSource: DIXON_SOURCE },
    ratio, critical, low, high, p: null, pReason: 'table_only', flagged, counts: { ...q.counts, total: n, flagged: flagged.length }, notes };
}
