// Limits of detection and quantification, catalogue 23.2, by one of two routes that are never mixed; the route and its
// convention are printed in the result. MIT, Copyright (c) 2026 Daniel Brady. Written from the published texts:
//   ICH Q2(R2) (2023), 3.2.3.3: DL = 3.3 sigma / S, QL = 10 sigma / S, S the slope of the calibration line; sigma is
//     the residual standard deviation of the line, the standard deviation of blank responses, or the standard
//     deviation of the y-intercepts of several calibration lines.
//   Eurachem, The Fitness for Purpose of Analytical Methods, 3rd ed. 2025, 5.3 and Figure 4: s0 = standard deviation
//     of m results (in the units the method reports) at or near zero concentration, under repeatability conditions;
//     s'0 = s0 / sqrt(n) when results are means of n replicates and no blank is subtracted;
//     s'0 = s0 sqrt(1/n + 1/nb) when a blank that is the mean of nb observations is subtracted;
//     LOD = 3 s'0; LOQ = kQ s'0 with kQ = 10 (IUPAC default; 5 and 6 are also used). Annex: the rigorous multiplier
//     for few replicates is 2 t(0.95, m - 1) (3.7 for 10 replicates); it is given beside the 3 s'0 value.
// createLimits({ dist }). Results are { ok: true, analysis, ... } or { ok: false, analysis, reason }; no NaN, no Infinity.
import { createCalibration, unitOf, WEIGHTS } from './weighted.mjs';

const ANALYSIS = 'calibration.limits';
const ICH_CONVENTIONS = Object.freeze({
  route: 'ICH Q2(R2) 3.2.3.3: detection limit = 3.3 x sigma / slope, quantification limit = 10 x sigma / slope',
  sigma: 'sigma is, as named in sigmaSource, the residual standard deviation of the calibration line (unweighted line only), the standard deviation of blank responses, or the standard deviation of the intercepts of several calibration lines (the standard error of one line\'s intercept is not used); fewer than 6 values for sigma are warned (a threshold taken from common validation practice; ICH asks for an appropriate number)',
  status: 'indicative until confirmed by analysing samples at or near the limit (ICH Q2(R2) 3.2.3.5)',
  units: 'readings that share a unit are averaged first',
});
const EURACHEM_CONVENTIONS = Object.freeze({
  route: 'Eurachem 2025, 5.3: LOD = 3 x s\'0, LOQ = kQ x s\'0',
  sPrime0: 's\'0 = s0 / sqrt(n) without blank correction; s0 x sqrt(1/n + 1/nb) with blank correction (Figure 4); n = replicates averaged for a reported result, nb = blank observations averaged for the correction',
  s0: 'standard deviation (divisor m - 1) of m results near zero concentration, in the units the method reports, under repeatability conditions',
  student: 'lodStudent uses 2 x t(0.95, m - 1) in place of 3 (Eurachem Annex B); it is given for comparison',
  status: 'indicative until confirmed by measuring samples at the limit',
  units: 'readings that share a unit are averaged first; the limit then applies to a result that is the mean of the same number of readings',
});
const isMissing = e => e === null || e === undefined || e === '' || (typeof e === 'number' && Number.isNaN(e));

export function createLimits({ dist } = {}) {
  if (!dist) throw new Error('createLimits needs the distributions module: createLimits({ dist })');
  const C = createCalibration({ dist });
  const refuse = (reason, extra = {}) => ({ ok: false, analysis: ANALYSIS, reason, ...extra });

  // Standard deviation of a list: missing left out and counted, text refused, readings sharing a unit averaged.
  function spread(values, unit) {
    if (!Array.isArray(values)) return { error: 'values_must_be_a_list' };
    if (unit !== undefined && unit !== null && (!Array.isArray(unit) || unit.length !== values.length)) return { error: 'unit_list_must_match_the_values' };
    const hasUnit = Array.isArray(unit), groups = new Map(), raw = [];
    let missing = 0;
    for (let i = 0; i < values.length; i++) {
      const e = values[i];
      if (isMissing(e)) { missing++; continue; }
      if (typeof e !== 'number' || !Number.isFinite(e)) return { error: 'values_must_be_numbers' };
      raw.push(e);
      if (hasUnit) {
        if (isMissing(unit[i])) return { error: 'unit_missing_for_a_value' };
        if (typeof unit[i] !== 'string' && typeof unit[i] !== 'number') return { error: 'unit_labels_must_be_text_or_numbers' };
        if (String(unit[i]).trim() === '') return { error: 'unit_missing_for_a_value' };
        const label = String(unit[i]).trim();
        if (!groups.has(label)) groups.set(label, []);
        groups.get(label).push(e);
      }
    }
    const scale = unitOf(raw);
    const v = hasUnit ? [...groups.values()].map(g => g.reduce((s, e) => s + e / scale, 0) / g.length) : raw.map(e => e / scale);
    const m = v.length;
    if (m < 2) return { error: 'too_few_values', n: m, needed: 2 };
    const equal = v.every(e => e === v[0]);
    const mean = v.reduce((s, e) => s + e, 0) / m;
    const sd = equal ? 0 : Math.sqrt(v.reduce((s, e) => s + (e - mean) * (e - mean), 0) / (m - 1)) * scale;
    return { m, readings: raw.length, missing, sd, mean: equal ? v[0] * scale : mean * scale, averaged: hasUnit && raw.length > m, hasUnit,
      unequal: hasUnit && new Set([...groups.values()].map(g => g.length)).size > 1 };
  }
  const unitWarnings = (s, warnings) => {
    if (s.missing > 0) warnings.push('missing_values_left_out');
    if (s.averaged) warnings.push('readings_averaged_within_unit');
    if (s.unequal) warnings.push('units_have_unequal_numbers_of_readings');
    if (!s.hasUnit) warnings.push('assumes_each_value_is_a_separate_replicate');
  };

  // Options must be an object and hold only this route's own keys: an option of the other route is never ignored silently.
  function checkOptions(options, allowed) {
    if (options === null) return null; // null is read as no options
    if (typeof options !== 'object' || Array.isArray(options)) return refuse('options_must_be_an_object');
    const extra = Object.keys(options).filter(k => !allowed.includes(k));
    return extra.length ? refuse('unknown_option', { options: extra }) : null;
  }

  // ich(x, y, { sigma = 'residual' | 'blank' | 'intercepts', blank, intercepts, weights = '1', unit, blankUnit })
  function ich(x, y, options = {}) {
    const bad = checkOptions(options, ['sigma', 'blank', 'intercepts', 'weights', 'unit', 'blankUnit']);
    if (bad) return bad;
    const { sigma: source = 'residual', blank, intercepts, weights = '1', unit, blankUnit } = options || {};
    if (!['residual', 'blank', 'intercepts'].includes(source)) return refuse('unknown_sigma_source');
    const given = { blank: blank !== undefined && blank !== null, intercepts: intercepts !== undefined && intercepts !== null };
    if ((source === 'residual' && (given.blank || given.intercepts)) || (source === 'blank' && given.intercepts) || (source === 'intercepts' && given.blank)) return refuse('the_two_sigma_sources_are_not_mixed');
    if (source === 'blank' && !given.blank) return refuse('blank_values_needed');
    if (source === 'intercepts' && !given.intercepts) return refuse('intercept_values_needed');
    if (!Object.prototype.hasOwnProperty.call(WEIGHTS, weights) || typeof weights !== 'string') return refuse('unknown_weights');
    if (source === 'residual' && weights !== '1') return refuse('residual_route_needs_an_unweighted_line');
    if (source !== 'blank' && blankUnit !== undefined && blankUnit !== null) return refuse('blankUnit_needs_the_blank_route');
    const f = C.fit(x, y, { weights, unit });
    if (!f.ok) { const { ok, analysis, ...rest } = f; return { ok: false, analysis: ANALYSIS, ...rest }; }
    if (f.slope === null || f.sigma === null) return refuse('a_value_is_too_large_or_too_small_to_show');
    if (f.slope === 0) return refuse('slope_is_zero');
    const warnings = f.warnings.filter(w => w !== 'perfect_fit_no_residual_spread');
    let sigma, sigmaN = null;
    if (source === 'residual') sigma = f.sigma;
    else {
      const s = spread(source === 'blank' ? blank : intercepts, source === 'blank' ? blankUnit : undefined);
      if (s.error) { const { error, ...rest } = s; return refuse(error, rest); }
      sigma = s.sd; sigmaN = s.m;
      if (source === 'blank') { if (s.averaged) warnings.push('blank_readings_averaged_within_unit'); if (s.unequal) warnings.push('blank_units_have_unequal_numbers_of_readings'); if (!s.hasUnit) warnings.push('assumes_each_blank_value_is_a_separate_replicate'); }
      if (s.m < 6) warnings.push('fewer_than_6_values_for_sigma');
    }
    if (sigma === 0) return refuse('no_spread_limit_cannot_be_estimated');
    const S = Math.abs(f.slope), lod = 3.3 * sigma / S, loq = 10 * sigma / S;
    if (!Number.isFinite(lod) || !Number.isFinite(loq) || (sigma > 0 && lod === 0)) return refuse('a_value_is_too_large_or_too_small_to_show');
    if (f.range.xMin > loq) warnings.push('lowest_standard_is_above_the_quantification_limit');
    warnings.push('indicative_until_confirmed_with_samples_at_the_limit');
    return { ok: true, analysis: ANALYSIS, route: 'ICH Q2(R2)', sigmaSource: source, sigma, sigmaN, slope: f.slope, intercept: f.intercept, weights, n: f.n, readings: f.readings, levels: f.levels,
      lodMultiplier: 3.3, loqMultiplier: 10, lod, loq, lowestStandard: f.range.xMin, warnings, conventions: ICH_CONVENTIONS };
  }

  // eurachem(results, { n = 1, blankCorrected = false, nb, kQ = 10, unit })
  function eurachem(results, options = {}) {
    const bad = checkOptions(options, ['n', 'blankCorrected', 'nb', 'kQ', 'unit']);
    if (bad) return bad;
    const { n = 1, blankCorrected = false, nb, kQ = 10, unit } = options || {};
    const whole = v => Number.isInteger(v) && v >= 1;
    if (!whole(n)) return refuse('n_must_be_a_whole_number_of_1_or_more');
    if (typeof blankCorrected !== 'boolean') return refuse('blankCorrected_must_be_true_or_false');
    if (blankCorrected === true && !whole(nb)) return refuse('nb_must_be_a_whole_number_of_1_or_more');
    if (blankCorrected !== true && nb !== undefined && nb !== null) return refuse('nb_given_without_blank_correction');
    if (!(typeof kQ === 'number' && kQ > 0 && Number.isFinite(kQ))) return refuse('kQ_must_be_a_positive_number');
    if (!(kQ > 3)) return refuse('kQ_must_be_above_3'); // at 3 or below the quantification limit would not exceed the detection limit
    const s = spread(results, unit);
    if (s.error) { const { error, ...rest } = s; return refuse(error, rest); }
    if (s.sd === 0) return refuse('no_spread_limit_cannot_be_estimated', { m: s.m });
    const factor = blankCorrected === true ? Math.sqrt(1 / n + 1 / nb) : 1 / Math.sqrt(n);
    const sPrime0 = s.sd * factor, df = s.m - 1;
    const studentMultiplier = 2 * (df <= 1e4 ? dist.t_quantile(0.95, df) : dist.norm_quantile(0.95));
    const warnings = [];
    unitWarnings(s, warnings);
    if (s.m < 6) warnings.push('fewer_than_6_replicates');
    if (![5, 6, 10].includes(kQ)) warnings.push('kQ_is_not_one_of_5_6_10');
    const lod = 3 * sPrime0, loq = kQ * sPrime0, lodStudent = studentMultiplier * sPrime0;
    if (Math.abs(s.mean) > loq) warnings.push('results_are_not_near_zero_concentration'); // Eurachem 5.3.2: blanks or samples near the limit
    warnings.push('indicative_until_confirmed_with_samples_at_the_limit');
    if (![lod, loq, lodStudent].every(Number.isFinite)) return refuse('a_value_is_too_large_or_too_small_to_show');
    return { ok: true, analysis: ANALYSIS, route: 'Eurachem 2025', m: s.m, readings: s.readings, missing: s.missing, df, mean: s.mean, s0: s.sd,
      n, blankCorrected: blankCorrected === true, nb: blankCorrected === true ? nb : null, sPrime0, lodMultiplier: 3, kQ, lod, loq, studentMultiplier, lodStudent, warnings, conventions: EURACHEM_CONVENTIONS };
  }

  return { ich, eurachem };
}
