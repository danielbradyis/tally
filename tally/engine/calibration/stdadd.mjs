// Standard addition, catalogue 23.19: known amounts of the analyte are added to portions of the sample, the response
// is regressed on the amount added, and the sample's concentration is where the line meets zero response, sign
// changed. MIT, Copyright (c) 2026 Daniel Brady. Written from the published mathematics:
//   Estimate   xE = a / b, a the intercept and b the slope of the unweighted line y = a + b x_added
//              (Miller and Miller 2010, Statistics and Chemometrics for Analytical Chemistry, 6th ed., 5.8).
//   Usual      s_xE = (s / |b|) sqrt(1/n + ybar^2 / (b^2 Sxx)), limits xE +/- t(n - 2) s_xE (Miller eq. 5.13).
//   Fieller    the exact limits for the ratio a / b: the x at which the confidence band of the line holds zero,
//              (ybar + b (x - xbar))^2 = t^2 s^2 (1/n + (x - xbar)^2 / Sxx), sign changed (Fieller 1954, J R Stat Soc
//              B 16:175). They are not symmetric, and do not exist when g = t^2 s^2 / (b^2 Sxx) >= 1.
//   Design     additions should reach well above the sample's own concentration, and the response must be linear down
//              to zero with no blank offset: the method corrects rotational (slope) matrix effects only
//              (Ellison and Thompson 2008, Analyst 133:992).
// createStandardAddition({ dist }). Results are { ok: true, analysis, ... } or { ok: false, analysis, reason }; no NaN.
import { readPairs, weightedLine, lackOfFit } from './weighted.mjs';

const ANALYSIS = 'calibration.standard_addition';
const OPTIONS = ['level', 'dilution', 'unit'];
const CONVENTIONS = Object.freeze({
  estimate: 'x is the added concentration in the measured solution; concentration of the analyte in that solution = intercept / slope of the unweighted line of response on x; sample = that times the dilution factor (a pure number)',
  wald: 'usual limits: estimate +/- t x standard error (Miller and Miller eq. 5.13), n - 2 degrees of freedom',
  fieller: 'Fieller limits: exact for the ratio intercept / slope under the model, not symmetric; the usual limits are an approximation that holds while g is below about 0.05 and are not given when g is 1 or more, where the slope cannot be told from zero and the Fieller limits do not exist either',
  assumptions: 'every solution has the same final volume (made to volume), or the responses were volume-corrected first; the response is linear from zero to the highest addition and is zero when no analyte is present (no blank offset); the scatter is the same at every addition; the added amounts are known without error. None of these can be checked from these data alone',
  design: 'additions should reach several times the estimate; replicates at zero and at one high addition give the tightest limits (Ellison and Thompson 2008) but cannot show curvature',
  units: 'readings that share a unit (one spiked solution read several times) are averaged first; n counts solutions',
});

export function createStandardAddition({ dist } = {}) {
  if (!dist) throw new Error('createStandardAddition needs the distributions module: createStandardAddition({ dist })');
  const refuse = (reason, extra = {}) => ({ ok: false, analysis: ANALYSIS, reason, ...extra });

  // estimate(added, response, { level = 0.95, dilution = 1, unit })
  function estimate(added, response, options = {}) {
    if (options === null) options = {};
    if (typeof options !== 'object' || Array.isArray(options)) return refuse('options_must_be_an_object');
    const extra = Object.keys(options).filter(k => !OPTIONS.includes(k));
    if (extra.length) return refuse('unknown_option', { options: extra });
    const { level = 0.95, dilution = 1, unit } = options;
    if (!(typeof level === 'number' && level > 0 && level < 1)) return refuse('level_must_be_between_0_and_1');
    if (!(typeof dilution === 'number' && dilution > 0 && Number.isFinite(dilution))) return refuse('dilution_must_be_a_positive_number');
    const c = readPairs(added, response, unit);
    if (c.error) { const { error, ...rest } = c; return refuse(error, rest); }
    const n = c.x.length;
    if (n < 3) return refuse('too_few_values', { n, needed: 3 });
    if (c.x.some(v => v < 0)) return refuse('added_amounts_must_not_be_negative');
    if (c.x.every(v => v === c.x[0])) return refuse('x_is_constant');
    const line = weightedLine(c.x, c.y, 0);
    if (line.error) return refuse('a_value_is_too_large_or_too_small_to_show');
    if (line.syy === 0) return refuse('y_is_constant');
    if (line.b === 0) return refuse('slope_is_zero');
    const { ux, uy, df } = line;
    const tq = df <= 1e4 ? dist.t_quantile(1 - (1 - level) / 2, df) : dist.norm_quantile(1 - (1 - level) / 2);
    if (!Number.isFinite(tq) || !(tq > 0)) return refuse('level_too_extreme');
    const warnings = [];
    let hidden = false;
    const shown = (v, ...factors) => { let r = v; for (const k of factors) r *= k; if (!Number.isFinite(r) || (r === 0 && v !== 0)) { hidden = true; return null; } return r; };
    const xE = line.a / line.b; // scaled
    const se = (line.sigma / Math.abs(line.b)) * Math.sqrt(1 / n + line.ybar * line.ybar / (line.b * line.b * line.sxx));
    const cc = tq * tq * line.s2, g = cc / (line.b * line.b * line.sxx);
    let fiellerScaled = null;
    if (g < 1) {
      const den = line.b * line.b - cc / line.sxx, root = Math.sqrt(cc * (line.ybar * line.ybar / line.sxx + den / n));
      const c1 = -(line.xbar + (-line.b * line.ybar - root) / den), c2 = -(line.xbar + (-line.b * line.ybar + root) / den);
      fiellerScaled = [Math.min(c1, c2), Math.max(c1, c2)];
    } else warnings.push('slope_not_distinguishable_from_zero_fieller_interval_unbounded');
    const pack = (k) => ({
      estimate: shown(xE, ux, k), se: se === 0 ? 0 : shown(se, ux, k),
      wald: !(g < 1) ? null : { lower: shown(xE - tq * se, ux, k), upper: shown(xE + tq * se, ux, k) },
      fieller: fiellerScaled === null ? null : { lower: shown(fiellerScaled[0], ux, k), upper: shown(fiellerScaled[1], ux, k) },
    });
    const inSolution = pack(1), lof = lackOfFit(line, dist);
    let xMax = c.x[0];
    for (const v of c.x) if (v > xMax) xMax = v;
    if (c.missing > 0) warnings.push('missing_values_left_out');
    if (c.averaged) warnings.push('readings_averaged_within_unit');
    if (c.readingsPerUnit && c.readingsPerUnit.min !== c.readingsPerUnit.max) warnings.push('units_have_unequal_numbers_of_readings');
    if (c.units === null) warnings.push('assumes_each_reading_is_a_separate_preparation');
    if (!c.x.some(v => v === 0)) warnings.push('no_unspiked_sample');
    if (lof.levels < 3) warnings.push('linearity_cannot_be_checked_with_fewer_than_3_levels');
    if (g > 0.05 && g < 1) warnings.push('usual_limits_are_approximate_use_the_fieller_limits');
    if ((fiellerScaled !== null && fiellerScaled[0] <= 0 && fiellerScaled[1] >= 0) || (g < 1 && xE - tq * se <= 0 && xE + tq * se >= 0)) warnings.push('limits_include_zero');
    if (line.rss === 0) warnings.push('perfect_fit_no_residual_spread');
    if (!(xE > 0)) warnings.push('estimate_is_not_positive');
    else if (xMax / ux < xE) warnings.push('largest_addition_is_smaller_than_the_estimate');
    else if (xMax / ux < 2 * xE) warnings.push('largest_addition_is_less_than_twice_the_estimate');
    const result = {
      ok: true, analysis: ANALYSIS, level, n, readings: c.readings, units: c.units, missing: c.missing, levels: lof.levels, df,
      intercept: shown(line.a, uy), slope: shown(line.b, uy, 1 / ux), sigma: line.sigma === 0 ? 0 : shown(line.sigma, uy), r2: 1 - line.rss / line.syy,
      ...inSolution, g: Number.isFinite(g) ? g : null, dilution, sample: pack(dilution),
      lackOfFit: lof.available ? { available: true, df: lof.df, pureErrorDf: lof.pureErrorDf, F: lof.F, p: lof.p } : { available: false, reason: lof.reason },
      largestAddition: xMax, warnings, conventions: CONVENTIONS,
    };
    if (hidden) warnings.push('a_value_is_too_large_or_too_small_to_show');
    return result;
  }
  return { estimate };
}
