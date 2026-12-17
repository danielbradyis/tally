// Tally engine, rhythm: the single-component cosinor (small circadian core, 25 November 2026).
// MIT, Copyright (c) 2026 Daniel Brady.
//
// Model: y = M + beta cos(2 pi t / period) + gamma sin(2 pi t / period) + error, the period given
// by the caller (default 24), fitted by least squares with the linear-model core (../lm/lm.mjs).
// Written from the published mathematics (no program was consulted):
//   Nelson W, Tong YL, Lee JK, Halberg F (1979) Methods for cosinor-rhythmometry. Chronobiologia
//     6: 305-323: the model, the zero-amplitude F test, the confidence ellipse, and the limits
//     read from it (pp. 309-310: tangents from the origin, shortest and longest distance).
//   Bingham C, Arbogast B, Cornelissen Guillaume G, Lee JK, Halberg F (1982) Inferential
//     statistical methods for estimating and comparing cosinor parameters. Chronobiologia 9:
//     397-439, equations 29 to 33.
//   Cornelissen G (2014) Cosinor-based rhythmometry. Theor Biol Med Model 11: 16, equation 12.
// As read in tally/docs/research/reports/2026-11-24-circadian-statistics-review/sections/Section-1.md.
//
// What is returned
//   mesor M, amplitude A = sqrt(beta^2 + gamma^2), acrophase = the time of the peak of the fitted
//   curve, atan2(gamma, beta) * period / (2 pi), in [0, period), in the units of the times and
//   counted from the caller's time 0 (not Cornelissen's negative degrees).
//   Zero-amplitude test: F = (MSS / 2) / (RSS / (N - 3)) on (2, N - 3) degrees of freedom, which is
//   the overall F of the linear model.
//   Limits for amplitude and acrophase come from the JOINT confidence ellipse of (beta, gamma),
//     (b - bhat)' S (b - bhat) <= 2 sigma^2 F(1 - alpha; 2, N - 3),
//   S the inverse of the (beta, gamma) block of (X'X)^-1: amplitude limits are the shortest and
//   longest distance from the origin to the ellipse, acrophase limits the two rays from the origin
//   that touch it. They are conservative (the pair covers both values with probability at least
//   1 - alpha). When p is at or above alpha the ellipse covers the origin and no limits exist:
//   limits is null and the warning names it. The narrower separate limits (Bingham 1982
//   pp. 410-412) are not given: the research marks them as open.
//   The mesor's limits are the ordinary t limits of the intercept and are always given.
//
// THE UNIT. Every row must be a different experimental unit (animal, culture, plot): the F test
// and all limits assume independent rows. options.unit is one label for each row. When a unit
// has more than one row (one animal measured at several times) the estimates are still returned,
// and the test, its degrees of freedom, r2, the standard errors and the limits are null with a
// named warning: Tally does not pool rows silently. Without options.unit each row is taken as one unit and the warning says so.
//
// SIZE OF THE NUMBERS. Before the fit the mean of the values is taken away and what is left is
// divided by its largest absolute value; the results are scaled back and the mean is added back
// to the mesor. So values of any size a number can hold
// (1e-300 to 1e300) give the same F, p and limits as the same data at an ordinary size, and values
// on a large offset (1e14 + y) give those of y. rss and mss are squares of the scale:
// where one cannot be written as a number it is null with the warning
// 'sum_of_squares_outside_the_number_range'; sigma, F, p and the limits do not depend on it.
//
// Refused (an Error with .code): fewer than 4 distinct time points in the cycle (times one period
// apart are one point), text where a number is needed, values that are all the same, a bad period
// or alpha. Rows with a missing time or value are left out, counted and named in the warnings.
//
//   const cosinor = createCosinor({ la, dist });   // la: loadLinalg(...); dist: loadDist()
//   const r = cosinor(times, values, { period: 24, alpha: 0.05, unit: labels });

import { createLm } from '../lm/lm.mjs';
import { refuse, readNumber, readColumn, readPeriod, readUnits, distinctTimePoints } from './input.mjs';

export const MIN_TIME_POINTS = 4;
const TAU = 2 * Math.PI;
const GRID = 720; // steps round the ellipse when looking for its nearest and farthest points

// Upper quantile of F on (2, d2) degrees of freedom: P(F > f) = (1 + 2 f / d2)^(-d2 / 2), exactly.
export const fUpperQuantile2 = (alpha, d2) => (d2 / 2) * (Math.pow(alpha, -2 / d2) - 1);

const wrapPi = a => Math.atan2(Math.sin(a), Math.cos(a));
function toTime(angle, period) {
  let f = angle / TAU; f -= Math.floor(f);
  const t = f * period;
  return t >= period ? 0 : t;
}

/**
 * Limits from the ellipse (b - bhat)' S (b - bhat) = c. S = [[s11, s12], [s12, s22]].
 * Returns null when the ellipse covers the origin.
 */
export function ellipseLimits(b1, b2, s11, s12, s22, c, period) {
  // Worked in units of the amplitude and of the largest entry of S, so that very small or very
  // large numbers cannot run out of the number range part way (review of 25 Nov 2026, row 2).
  const unit = Math.hypot(b1, b2), sUnit = Math.max(Math.abs(s11), Math.abs(s12), Math.abs(s22));
  if (!(unit > 0) || !(sUnit > 0) || !Number.isFinite(unit) || !Number.isFinite(sUnit)) return null;
  b1 /= unit; b2 /= unit; s11 /= sUnit; s12 /= sUnit; s22 /= sUnit; c = c / unit / sUnit / unit;
  const q0 = s11 * b1 * b1 + 2 * s12 * b1 * b2 + s22 * b2 * b2;
  if (!(q0 > c) || !(c >= 0)) return null;
  const amplitude = 1, phi = Math.atan2(b2, b1);
  // S = L L' (Cholesky); with z = L' b the ellipse is a circle of radius sqrt(c) round zhat.
  const l11 = Math.sqrt(s11), l21 = s12 / l11, l22 = Math.sqrt(s22 - l21 * l21), rho = Math.sqrt(c);
  const back = (z1, z2) => { const w2 = z2 / l22; return [(z1 - l21 * w2) / l11, w2]; }; // b = L'^-1 z
  // Amplitude: nearest and farthest points of the ellipse from the origin. On the ellipse
  // b(theta) = bhat + rho L'^-1 (cos theta, sin theta); the distance is stationary where b . b' = 0.
  const point = th => { const [u1, u2] = back(rho * Math.cos(th), rho * Math.sin(th)); return [b1 + u1, b2 + u2]; };
  const slope = th => { const p = point(th), [d1, d2] = back(-rho * Math.sin(th), rho * Math.cos(th)); return p[0] * d1 + p[1] * d2; };
  let lower = Infinity, upper = -Infinity;
  const take = th => { const p = point(th), d = Math.hypot(p[0], p[1]); if (d < lower) lower = d; if (d > upper) upper = d; };
  if (rho === 0) { lower = upper = amplitude; } else {
    let a = 0, fa = slope(0);
    for (let i = 1; i <= GRID; i++) {
      const b = (TAU * i) / GRID, fb = slope(b);
      if (fa === 0) take(a);
      else if (fb !== 0 && (fa < 0) !== (fb < 0)) {
        let lo = a, hi = b, flo = fa;
        for (let k = 0; k < 200 && hi - lo > 1e-16 * (1 + Math.abs(lo)); k++) {
          const mid = (lo + hi) / 2, fm = slope(mid);
          if (fm === 0) { lo = hi = mid; break; }
          if ((flo < 0) !== (fm < 0)) hi = mid; else { lo = mid; flo = fm; }
        }
        take((lo + hi) / 2);
      }
      a = b; fa = fb;
    }
    // Close the cycle: the double 2 pi is 2.4e-16 short of 2 pi, so a stationary point between the last grid point
    // and angle 0 (the far or near point when b2 is within rounding of 0) lies in no grid interval. It is at angle 0
    // to within that gap.
    const f0 = slope(0);
    if (fa === 0) take(a);
    else if (f0 !== 0 && (fa < 0) !== (f0 < 0)) take(0);
  }
  if (!Number.isFinite(lower) || !Number.isFinite(upper)) return null;
  // Acrophase: the two rays from the origin that touch the ellipse. In z the tangent points of a
  // circle of radius rho round zhat, seen from the origin at distance d, lie at the angle psi
  // (cos psi = rho / d) either side of the direction from zhat to the origin.
  const z1 = l11 * b1 + l21 * b2, z2 = l22 * b2, d = Math.hypot(z1, z2);
  const cosPsi = Math.min(1, rho / d), sinPsi = Math.sqrt(Math.max(0, 1 - cosPsi * cosPsi));
  const e1 = -z1 / d, e2 = -z2 / d;
  const diffs = [1, -1].map(sign => {
    const r1 = cosPsi * e1 - sign * sinPsi * e2, r2 = sign * sinPsi * e1 + cosPsi * e2;
    const [t1, t2] = back(z1 + rho * r1, z2 + rho * r2);
    return wrapPi(Math.atan2(t2, t1) - phi);
  });
  const below = Math.min(diffs[0], diffs[1]), above = Math.max(diffs[0], diffs[1]);
  return {
    amplitudeLower: lower * unit, amplitudeUpper: upper * unit,
    acrophaseLower: toTime(phi + below, period), acrophaseUpper: toTime(phi + above, period),
    acrophaseBelow: -below * period / TAU, acrophaseAbove: above * period / TAU,
  };
}

export function createCosinor({ la, dist } = {}) {
  if (!dist || typeof dist.fSf !== 'function' || typeof dist.tInv !== 'function') refuse('no_distributions', 'createCosinor needs the distributions module (loadDist)');
  const lm = createLm({ la, dist });

  /**
   * Single-component cosinor at a period the caller gives.
   * times, values: one number for each row (missing: null, undefined, NaN, '' or 'NA').
   * options: period (default 24, in the units of the times), alpha (default 0.05),
   *          unit (one label for each row: the experimental unit the row comes from).
   * Returns { method, period, alpha, n (rows used), units (distinct units; null when not given),
   *   unitsStated, timePoints (distinct points of the cycle), nMissing, missingRows,
   *   mesor, beta, gamma, amplitude, acrophase, acrophaseRadians,
   *   se: { mesor, beta, gamma }, mesorLower, mesorUpper,
   *   F, df1, df2, p, rss, mss, sigma, r2,
   *   limits: { amplitudeLower, amplitudeUpper, acrophaseLower, acrophaseUpper, acrophaseBelow,
   *             acrophaseAbove } or null,
   *   conventions, warnings }.
   * acrophaseLower is before the acrophase and acrophaseUpper after it, both in [0, period); when
   * the interval passes the end of the cycle acrophaseLower is the larger number. acrophaseBelow
   * and acrophaseAbove are the two widths. A value that is not defined is null and its reason is
   * in warnings. When a unit has more than one row: F, df1, df2, p, r2, sigma, se, the mesor's
   * limits and limits are all null; the estimates, rss and mss describe the rows and are given.
   */
  return function cosinor(times, values, options = {}) {
    readColumn(times, 'times'); readColumn(values, 'values');
    if (times.length !== values.length) refuse('lengths_differ', 'there are ' + times.length + ' times and ' + values.length + ' values; one of each is needed in every row');
    const period = readPeriod(options);
    const alpha = options.alpha === undefined ? 0.05 : options.alpha;
    if (typeof alpha !== 'number' || !(alpha > 0 && alpha < 1)) refuse('bad_alpha', 'alpha must be a number between 0 and 1');
    const warnings = [], rows = [], missingRows = [], t = [], y = [];
    times.forEach((tv, i) => {
      const a = readNumber(tv, 'time', i), b = readNumber(values[i], 'value', i);
      if (a === null || b === null) { missingRows.push(i); return; }
      rows.push(i); t.push(a); y.push(b);
    });
    if (missingRows.length) warnings.push('rows_with_a_missing_time_or_value_left_out');
    const n = t.length;
    const timePoints = distinctTimePoints(t, period);
    if (timePoints < MIN_TIME_POINTS) {
      refuse('fewer_than_4_time_points', 'a cosinor needs at least ' + MIN_TIME_POINTS + ' distinct time points in the cycle; these data have ' + timePoints
        + ' (times one period apart count as one point)');
    }
    if (y.every(v => v === y[0])) refuse('values_constant', 'every value is the same (' + y[0] + '); there is nothing to fit');
    let units = null, repeated = false;
    if (options.unit !== undefined) {
      const u = readUnits(options.unit, rows, times.length);
      units = u.count; repeated = u.repeated.length > 0;
      if (repeated) warnings.push('unit_in_more_than_one_row_rows_not_independent_no_test_no_limits');
    } else warnings.push('unit_not_stated_each_row_taken_as_one_unit');

    // The fit is done on z = (y - centre) / spread: centre the mean of the values, spread the
    // largest absolute value of what is left (above 0: the values are not all the same). The mean
    // is taken away BEFORE any division, so values on a large offset keep every digit they have.
    // Values near the top of the number range are first multiplied by 1/4 (exact), so that neither
    // the mean nor a difference can overflow.
    const largest = a => a.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
    const pre = largest(y) > 1e307 ? 0.25 : 1, u = y.map(v => v * pre), scale = largest(u);
    const centre = scale * (u.reduce((s, v) => s + v / scale, 0) / n), d = u.map(v => v - centre);
    const spread = largest(d);
    if (!(spread > 0)) refuse('values_constant', 'the values are the same to the last digit a number holds; there is nothing to fit');
    const ys = d.map(v => v / spread);
    const back = v => v * spread / pre; // a difference of values, in the caller's units
    const level = v => (centre + v * spread) / pre; // a value, in the caller's units
    const squares = v => { // a sum of squares back in the caller's units, or null when it leaves the number range
      const x = v * spread * spread / pre / pre;
      if (Number.isFinite(x) && (x >= 2.3e-308 || v === 0)) return x;
      if (!warnings.includes('sum_of_squares_outside_the_number_range')) warnings.push('sum_of_squares_outside_the_number_range');
      return null;
    };
    const w = TAU / period;
    const fit = lm.fit({ response: 'y', terms: ['c', 's'] }, { y: ys, c: t.map(v => Math.cos(w * v)), s: t.map(v => Math.sin(w * v)) });
    if (fit.rank !== 3) refuse('time_points_do_not_fix_the_curve', 'the time points do not determine a mesor, amplitude and acrophase');
    const [m0, b0, g0] = fit.coefficients; // of z
    const mesor = level(m0), beta = back(b0), gamma = back(g0);
    const amplitude = back(Math.hypot(b0, g0)), phi = Math.atan2(g0, b0);
    const mean = ys.reduce((s, v) => s + v, 0) / n;
    const mss = fit.fitted.reduce((s, v) => s + (v - mean) * (v - mean), 0);
    const df2 = fit.dfResidual, rss = fit.rss;
    const out = {
      method: 'cosinor', period, alpha, n, units, unitsStated: options.unit !== undefined, timePoints,
      nMissing: missingRows.length, missingRows,
      mesor, beta, gamma, amplitude, acrophase: amplitude > 0 ? toTime(phi, period) : null, acrophaseRadians: amplitude > 0 ? phi : null,
      se: { mesor: null, beta: null, gamma: null }, mesorLower: null, mesorUpper: null,
      F: null, df1: repeated ? null : 2, df2: repeated ? null : df2, p: null, rss: squares(rss), mss: squares(mss), sigma: null, r2: repeated ? null : fit.r2,
      limits: null,
      conventions: {
        model: 'y = mesor + beta cos(2 pi t / period) + gamma sin(2 pi t / period)',
        acrophase: 'time of the peak of the fitted curve, in the units of the times, from time 0 of the times, in [0, period)',
        test: 'zero-amplitude F = (MSS / 2) / (RSS / (N - 3)) on (2, N - 3) degrees of freedom (the overall F of the linear model)',
        limits: 'amplitude and acrophase: joint confidence ellipse of (beta, gamma), 2 sigma^2 F(1 - alpha; 2, N - 3); conservative; none when p is at or above alpha',
        acrophaseLimits: 'lower is before the acrophase and upper after it; lower is the larger number when the interval passes the end of the cycle',
        mesorLimits: 'mesor +/- t(1 - alpha / 2; N - 3) standard errors',
        unit: 'every row is one experimental unit; rows are never pooled',
        period: 'given by the caller, not estimated',
      },
      warnings,
    };
    if (!(amplitude > 0)) warnings.push('amplitude_zero_acrophase_not_defined');
    if (repeated) return out;
    const sigma2 = rss / df2;
    out.sigma = back(Math.sqrt(sigma2));
    out.se = { mesor: back(fit.se[0]), beta: back(fit.se[1]), gamma: back(fit.se[2]) };
    const tq = -dist.tInv(alpha / 2, df2); // t(1 - alpha / 2) from the lower tail: 1 - alpha / 2 rounds to 1 below alpha 2.2e-16
    out.mesorLower = level(m0 - tq * fit.se[0]); out.mesorUpper = level(m0 + tq * fit.se[0]);
    const F = (mss / 2) / sigma2;
    if (Number.isNaN(F)) { warnings.push('no_test_fitted_and_residual_variation_both_zero'); return out; }
    out.F = F;
    out.p = rss === 0 ? 0 : dist.fSf(out.F, 2, df2);
    // The measure of R's summary.lm (residual variance below 1e-30 of the fitted values' mean
    // square), taken about the mean: the mean was removed before the fit, so an offset costs no digits.
    if (sigma2 < (mss / (n - 1)) * 1e-30) warnings.push('essentially_perfect_fit_test_and_limits_unreliable');
    if (!(out.p < alpha)) { warnings.push('no_amplitude_or_acrophase_limits_p_at_or_above_alpha'); return out; }
    // S = inverse of the (beta, gamma) block of (X'X)^-1
    const c22 = fit.unscaledCov[1][1], c23 = fit.unscaledCov[1][2], c33 = fit.unscaledCov[2][2], det = c22 * c33 - c23 * c23;
    out.limits = ellipseLimits(b0, g0, c33 / det, -c23 / det, c22 / det, 2 * sigma2 * fUpperQuantile2(alpha, df2), period);
    if (out.limits !== null) { out.limits.amplitudeLower = back(out.limits.amplitudeLower); out.limits.amplitudeUpper = back(out.limits.amplitudeUpper); }
    if (out.limits === null) warnings.push('no_amplitude_or_acrophase_limits_p_at_or_above_alpha');
    return out;
  };
}
