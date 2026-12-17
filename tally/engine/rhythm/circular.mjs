// Tally engine, rhythm: the circular mean (plain and weighted) and the Rayleigh test
// (small circadian core, 25 November 2026). MIT, Copyright (c) 2026 Daniel Brady.
//
// Times on a cycle of a given period (default 24) are turned into angles, theta = 2 pi t / period.
// Written from the published mathematics (no program was consulted; R's `circular` was run for
// numbers only, tally/docs/jobs/circadian-core/refs-circadian-core.R):
//   Mean direction and mean resultant length: C = sum(w cos theta) / sum(w), S = sum(w sin theta)
//     / sum(w), R = sqrt(C^2 + S^2), mean = atan2(S, C) (Batschelet 1981 Circular Statistics in
//     Biology; Zar 2010 Biostatistical Analysis ch. 26; Berens 2009 J Stat Softw 31(10) section 2).
//     With weights w of zero or more (activity counts at each time) the mean is the centre of
//     gravity of the record (tally/docs/research/2026-11-circadian-rhythms.md section 2c item 1).
//   Rayleigh test of uniformity: z = n R^2 with the UNCORRECTED R, also for binned or tied times
//     (same file, item 4; Humphreys and Ruxton 2017 Behav Ecol Sociobiol 71: 167). The grouping
//     correction of R is not applied and not returned here.
//
// The Rayleigh p. References print different formulas, so the result names the one used (pMethod):
//   p = exp(-z) [1 + (2z - z^2) / (4n) - (24z - 132z^2 + 76z^3 - 9z^4) / (288 n^2)]
// at every n. (R's circular 0.5-0 gives this value below n = 50 and exp(-z) from n = 50; that
// switch makes a jump, at n = 50 exp(-z) is 6 percent high at p = 0.01, and the series is within
// 0.4 percent of exact at n of 49 to 200: review of 25 Nov 2026 row 7.) A formula is an approximation, and in the far tail it is
// wrong by any amount (at n = 10 and R = 0.90 the series gives 4.6e-7 where the exact p is 1.9e-5;
// at n = 12 it falls to 0 and then RISES as R rises). So a p is a NUMBER only where the formula was
// checked against an exact reference and found within 5 percent of it (review of 25 Nov 2026 row 6;
// the reference: tally/docs/jobs/circadian-core/refs-rayleigh-exact.py and .json, importance
// sampling under uniformity, 1,000,000 draws or more for each point, n of 5 to 200, p from 0.5 down
// to 1e-6; every point of that table is a test):
//   n below 5: p is null ('n_below_5_rayleigh_p_not_given'): the "n of 5 or more" rule of the
//     textbooks has not been checked here.
//   n of 5 or more: the bound is 0.02 at n = 5, 0.01 at n of 6 to 9 and 0.001 from n = 10
//     (rayleighPBound). Where the formula gives 0.9 of the bound or more, p is that number and
//     pBelow is null. Where it gives less, p is null, pBelow is the bound (read: "p is below
//     0.001") and the warning is 'rayleigh_p_formula_fails_here_p_is_very_small'. The number is
//     given down to 0.9 of the bound, not to the bound, so that the bound is true even where the
//     formula reads a little low (1 percent at n = 10); the exact p falls as R rises.
//   n from 5 to 9: a p that is given also carries 'n_below_10_rayleigh_p_is_an_approximation'.
//   z and R are returned in every case. The exact p (Kluyver's integral) is not computed here.
//
// THE UNIT. For the plain mean and the Rayleigh test every row is one experimental unit (one
// animal's time). options.unit is one label for each row; when a unit has more than one row the
// Rayleigh z and p are null with a named warning (n would be wrong), and the mean and R are
// returned as a description, with the warning. Without options.unit each row is taken as one unit
// and the warning says so. A weighted mean describes one record (one unit's amounts over time);
// if options.unit names more than one unit there, the warning says the units were pooled.
//
// Refused (an Error with .code): no usable row, text where a number is needed, a negative weight,
// weights that are all zero, weights given to the Rayleigh test. Rows with a missing time (or
// weight) are left out, counted and named in the warnings.

import { refuse, readNumber, readColumn, readPeriod, readUnits, cycleFraction } from './input.mjs';

const TAU = 2 * Math.PI;
export const R_ZERO = 1e-12; // a mean resultant length at or below this is 0: no mean direction
export const RAYLEIGH_MIN_N = 5; // below this no p is given
export const RAYLEIGH_SMALL_N = 10; // below this the p carries a warning
export const RAYLEIGH_GIVEN_FROM = 0.9; // a p is a number from this fraction of the bound upwards
// The bound stated where no number is given ("p is below this"); see the head of this file.
export const rayleighPBound = n => (n < 6 ? 0.02 : n < 10 ? 0.01 : 0.001);

function toTime(angle, period) {
  let f = angle / TAU; f -= Math.floor(f);
  const t = f * period;
  return t >= period ? 0 : t;
}

function read(times, options, what) {
  readColumn(times, 'times');
  const period = readPeriod(options);
  const weighted = options.weights !== undefined;
  if (weighted && (!Array.isArray(options.weights) || options.weights.length !== times.length)) refuse('weights_wrong_length', 'one weight for each time is needed');
  const warnings = [], rows = [], missingRows = [], t = [], w = [];
  times.forEach((tv, i) => {
    const a = readNumber(tv, 'time', i), b = weighted ? readNumber(options.weights[i], 'weight', i) : 1;
    if (a === null || b === null) { missingRows.push(i); return; }
    if (b < 0) refuse('negative_weight', 'the weight in row ' + (i + 1) + ' is ' + b + '; a weight is an amount of zero or more (a centre of gravity is only for data that cannot be negative)');
    rows.push(i); t.push(a); w.push(b);
  });
  if (missingRows.length) warnings.push(weighted ? 'rows_with_a_missing_time_or_weight_left_out' : 'rows_with_a_missing_time_left_out');
  if (!t.length) refuse('no_times', what + ': there is no row with a time');
  // Weights are divided by the largest before they are summed: C and S are the same for weights of any common size,
  // and a sum that leaves the number range (weights near 1e308) or products that lose their digits (weights near
  // 5e-324) must not change them. sumWeights stays the plain sum (Infinity when it leaves the number range: the
  // results front door refuses such a result, results/test/rhythm-ids.test.mjs "review row 3").
  const wMax = w.reduce((m, v) => Math.max(m, v), 0);
  if (weighted && !(wMax > 0)) refuse('weights_all_zero', 'every weight is 0; there is nothing to average');
  const ws = w.map(v => v / wMax), sumScaled = ws.reduce((s, v) => s + v, 0);
  const sumWeights = w.reduce((s, v) => s + v, 0);
  let units = null, repeated = false;
  if (options.unit !== undefined) {
    const u = readUnits(options.unit, rows, times.length);
    units = u.count; repeated = u.repeated.length > 0;
  }
  // angles from the fraction of the cycle, so times many cycles away lose no digits
  let C = 0, S = 0;
  t.forEach((v, i) => { const a = TAU * cycleFraction(v, period); C += ws[i] * Math.cos(a); S += ws[i] * Math.sin(a); });
  C /= sumScaled; S /= sumScaled;
  const R = Math.min(1, Math.hypot(C, S));
  return { period, weighted, warnings, rows, missingRows, n: t.length, sumWeights, units, repeated, C, S, R };
}

function describe(d, method) {
  const defined = d.R > R_ZERO;
  if (!defined) d.warnings.push('resultant_length_zero_mean_not_defined');
  return {
    method, period: d.period, n: d.n, units: d.units, unitsStated: d.units !== null,
    nMissing: d.missingRows.length, missingRows: d.missingRows,
    C: d.C, S: d.S, resultantLength: defined ? d.R : 0,
    mean: defined ? toTime(Math.atan2(d.S, d.C), d.period) : null,
    meanRadians: defined ? Math.atan2(d.S, d.C) : null,
  };
}

/**
 * Mean time on the cycle and mean resultant length R (0 = spread evenly, 1 = all at one time).
 * times: one number for each row. options: period (default 24), weights (one amount of zero or
 * more for each row: the weighted mean, or centre of gravity), unit (one label for each row).
 * Returns { method, period, n (rows used), units, unitsStated, nMissing, missingRows, weighted,
 *   sumWeights (null when not weighted), C, S, resultantLength, mean (in [0, period), in the units
 *   of the times; null when R is 0), meanRadians, conventions, warnings }.
 */
export function circularMean(times, options = {}) {
  const d = read(times, options, 'circular mean');
  if (d.weighted) { if (d.units !== null && d.units > 1) d.warnings.push('weights_from_more_than_one_unit_pooled'); }
  else if (d.units === null) d.warnings.push('unit_not_stated_each_row_taken_as_one_unit');
  else if (d.repeated) d.warnings.push('unit_in_more_than_one_row_n_is_rows_not_units');
  return {
    ...describe(d, d.weighted ? 'weighted circular mean (centre of gravity)' : 'circular mean'),
    weighted: d.weighted, sumWeights: d.weighted ? d.sumWeights : null,
    conventions: {
      angle: 'theta = 2 pi t / period; times one period apart are the same point',
      mean: 'atan2(sum w sin theta, sum w cos theta) * period / (2 pi), in [0, period), in the units of the times',
      resultantLength: 'sqrt(C^2 + S^2) with C, S the (weighted) means of cos theta and sin theta; not corrected for grouping',
      weights: d.weighted ? 'amounts of zero or more at each time; the result describes one record' : 'none: every row counts once',
      unit: d.weighted ? 'the weights are one unit\'s amounts over time' : 'every row is one experimental unit; rows are never pooled',
    },
    warnings: d.warnings,
  };
}

// Where the series stops being usable for a given n: the first z = n R^2 (up to its largest
// value, n, and no further than SERIES_Z_MAX) at which the bracket is 0 or below, or the p would
// stop falling as z rises. Past that point no number is ever given.
const SERIES_Z_MAX = 30; // exp(-30) is far below every bound
const seriesOf = (n, z) => 1 + (2 * z - z * z) / (4 * n) - (24 * z - 132 * z * z + 76 * z * z * z - 9 * z * z * z * z) / (288 * n * n);
const slopeOf = (n, z) => (2 - 2 * z) / (4 * n) - (24 - 264 * z + 228 * z * z - 36 * z * z * z) / (288 * n * n);
const usable = (n, z) => seriesOf(n, z) > 0 && slopeOf(n, z) < seriesOf(n, z);
const limits = new Map();
export function rayleighSeriesLimit(n) {
  if (!limits.has(n)) {
    const STEPS = 20000, top = Math.min(n, SERIES_Z_MAX);
    let limit = top;
    for (let i = 1; i <= STEPS; i++) {
      if (usable(n, (top * i) / STEPS)) continue;
      let lo = (top * (i - 1)) / STEPS, hi = (top * i) / STEPS;
      for (let k = 0; k < 60; k++) { const mid = (lo + hi) / 2; if (usable(n, mid)) lo = mid; else hi = mid; }
      limit = lo;
      break;
    }
    limits.set(n, limit);
  }
  return limits.get(n);
}

// The Rayleigh p for n of 5 or more: { p, pBelow, method }. p is a number where the formula gives
// at least RAYLEIGH_GIVEN_FROM of the bound; otherwise p is null and pBelow is the bound.
export function rayleighP(n, R) {
  const z = n * R * R, bound = rayleighPBound(n);
  const value = z < rayleighSeriesLimit(n) ? Math.exp(-z) * seriesOf(n, z) : 0;
  const method = 'exp(-z) [1 + (2z - z^2)/(4n) - (24z - 132z^2 + 76z^3 - 9z^4)/(288 n^2)], z = n R^2, at every n';
  const given = value >= RAYLEIGH_GIVEN_FROM * bound;
  return { p: given ? Math.min(1, value) : null, pBelow: given ? null : bound, method: method + '; a number only where it is at least ' + RAYLEIGH_GIVEN_FROM + ' of the bound ' + bound + ', otherwise pBelow' };
}

/**
 * Rayleigh test of uniformity round the cycle (against one preferred time), on the uncorrected R.
 * times: one number for each experimental unit. options: period (default 24), unit (labels).
 * Returns the fields of circularMean (not weighted) and z = n R^2, p, pBelow, pMethod. z and p are
 * null, with the reason in warnings, when a unit has more than one row; p is null below n = 5.
 * From n = 5, p is a number where the formula is known to be within 5 percent of the exact p;
 * otherwise p is null and pBelow is a bound the p is below (0.02, 0.01 or 0.001; see the head of
 * this file). pBelow is null whenever p is a number or no test is made.
 */
export function rayleigh(times, options = {}) {
  if (options.weights !== undefined) refuse('rayleigh_takes_no_weights', 'the Rayleigh test counts experimental units, one time each; it takes no weights');
  const d = read(times, options, 'Rayleigh test');
  const out = {
    ...describe(d, 'Rayleigh test'), z: null, p: null, pBelow: null, pMethod: null,
    conventions: {
      angle: 'theta = 2 pi t / period; times one period apart are the same point',
      statistic: 'z = n R^2 with the uncorrected mean resultant length R, also for binned or tied times',
      p: 'the formula named in pMethod, given as a number only where it is within 5 percent of the exact p; otherwise p is null and pBelow is a bound the p is below; null with no bound below n = 5',
      unit: 'n is the number of experimental units, one time each; rows are never pooled',
    },
    warnings: d.warnings,
  };
  if (d.units === null) d.warnings.push('unit_not_stated_each_row_taken_as_one_unit');
  if (d.repeated) { d.warnings.push('unit_in_more_than_one_row_rows_not_independent_no_test'); return out; }
  out.z = d.n * d.R * d.R;
  if (d.n < RAYLEIGH_MIN_N) { d.warnings.push('n_below_5_rayleigh_p_not_given'); return out; }
  const r = rayleighP(d.n, d.R);
  out.p = r.p; out.pBelow = r.pBelow; out.pMethod = r.method;
  if (r.p === null) d.warnings.push('rayleigh_p_formula_fails_here_p_is_very_small');
  if (r.p !== null && d.n < RAYLEIGH_SMALL_N) d.warnings.push('n_below_10_rayleigh_p_is_an_approximation');
  return out;
}
