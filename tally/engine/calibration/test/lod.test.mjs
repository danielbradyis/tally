// Limits of detection and quantification (catalogue 23.2): every case of docs/jobs/partly-finish/f/refs-23.2.json
// (R 4.3.3, made by make_refs_23.2.R) to 1e-10 relative (sums and one division on both sides), the worked example printed
// in the Eurachem guide (3rd ed. 2025, 5.3.4, Example 4), rules that always hold, the refusals and the unit check.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load } from '../../distributions/module/tally_dist.mjs';
import { createLimits } from '../lod.mjs';

const refs = JSON.parse(readFileSync(new URL('../../../docs/jobs/partly-finish/f/refs-23.2.json', import.meta.url), 'utf8'));
const dist = await load();
const L = createLimits({ dist });
const near = (got, want, label, rel = 1e-10) => {
  assert.ok(typeof got === 'number' && Number.isFinite(got), `${label}: got ${got}`);
  const d = Math.abs(got - want);
  assert.ok(d / Math.max(Math.abs(want), 1e-300) <= rel, `${label}: got ${got}, expected ${want}`);
};
const noBadNumbers = (o, path = 'result') => {
  if (typeof o === 'number') assert.ok(Number.isFinite(o), `${path} is ${o}`);
  else if (o && typeof o === 'object') for (const [k, v] of Object.entries(o)) noBadNumbers(v, path + '.' + k);
};
const refused = (r, reason) => { assert.equal(r.ok, false); assert.equal(r.analysis, 'calibration.limits'); assert.equal(r.reason, reason); noBadNumbers(r); };

assert.equal(refs.cases.length, 12);
for (const c of refs.cases) test('against R: ' + c.id, () => {
  const i = c.inputs, e = c.expect;
  if (c.route === 'ich') {
    const r = L.ich(i.x, i.y, { sigma: i.sigma, blank: i.blank, intercepts: i.intercepts, weights: i.weights });
    assert.equal(r.ok, true); assert.equal(r.analysis, 'calibration.limits'); assert.equal(r.route, 'ICH Q2(R2)'); noBadNumbers(r);
    assert.equal(r.sigmaSource, i.sigma);
    for (const k of ['sigma', 'slope', 'lod', 'loq']) near(r[k], e[k], k);
    assert.equal(r.lodMultiplier, 3.3); assert.equal(r.loqMultiplier, 10);
    assert.ok(r.lod > 0 && r.loq > r.lod);
  } else {
    const r = L.eurachem(i.results, { n: i.n, nb: i.nb === null ? undefined : i.nb, blankCorrected: i.nb !== null, kQ: i.kQ });
    assert.equal(r.ok, true); assert.equal(r.route, 'Eurachem 2025'); noBadNumbers(r);
    assert.equal(r.m, e.m); assert.equal(r.df, e.m - 1);
    for (const k of ['s0', 'sPrime0', 'lod', 'loq', 'lodStudent', 'studentMultiplier']) near(r[k], e[k], k, k.includes('tudent') ? 1e-8 : 1e-10);
    assert.equal(r.lodMultiplier, 3); assert.equal(r.kQ, i.kQ);
  }
});

test('the worked example printed in the Eurachem guide (5.3.4, Example 4): s0 = 1 mg/kg from 10 results', () => {
  // ten results with standard deviation exactly 1: five at -a and five at +a, a = sqrt(9/10)
  const a = Math.sqrt(0.9), results = [2 - a, 2 + a, 2 - a, 2 + a, 2 - a, 2 + a, 2 - a, 2 + a, 2 - a, 2 + a];
  const c1 = L.eurachem(results, { n: 1, blankCorrected: true, nb: 1 }), c2 = L.eurachem(results, { n: 2, blankCorrected: true, nb: 2 });
  near(c1.s0, 1, 's0', 1e-12);
  assert.equal(c1.sPrime0.toFixed(1), '1.4'); near(c1.sPrime0, Math.SQRT2, 'case 1', 1e-12);
  near(c2.sPrime0, 1, 'case 2', 1e-12);
  // Annex: with 10 replicates the Student multiplier is 2 x 1.83 = 3.7
  assert.equal(c1.studentMultiplier.toFixed(1), '3.7');
});

test('rules that always hold', () => {
  const x = refs.cases[0].inputs.x, y = refs.cases[0].inputs.y;
  const base = L.ich(x, y), yk = L.ich(x, y.map(v => v * 1e6)), xk = L.ich(x.map(v => v * 1000), y);
  near(yk.lod, base.lod, 'response unit'); near(xk.lod, base.lod * 1000, 'concentration unit'); near(base.loq / base.lod, 10 / 3.3, 'ratio');
  const res = refs.cases.find(c => c.route === 'eurachem').inputs.results;
  const e1 = L.eurachem(res), e4 = L.eurachem(res, { n: 4 }), shifted = L.eurachem(res.map(v => v + 100)), scaled = L.eurachem(res.map(v => v * 1e-150));
  near(e4.lod, e1.lod / 2, 'averaging 4 halves the limit'); near(shifted.lod, e1.lod, 'shift', 1e-9); near(scaled.lod, e1.lod * 1e-150, 'scale', 1e-12);
  near(e1.loq / e1.lod, 10 / 3, 'ratio'); assert.equal(e1.n, 1); assert.equal(e1.blankCorrected, false); assert.equal(e1.nb, null);
  for (const r of [base, e1]) { assert.ok(typeof r.conventions.route === 'string'); assert.ok(r.warnings.includes('indicative_until_confirmed_with_samples_at_the_limit')); }
  noBadNumbers(L.ich(x.map(v => v * 1e150), y.map(v => v * 1e-150))); noBadNumbers(L.ich(x.map(v => v * 1e-150), y.map(v => v * 1e150)));
});

test('warnings: few replicates, standards far above the limits', () => {
  assert.ok(L.eurachem([1, 2, 3, 2, 1]).warnings.includes('fewer_than_6_replicates'));
  assert.ok(!L.eurachem([1, 2, 3, 2, 1, 2]).warnings.includes('fewer_than_6_replicates'));
  assert.ok(L.eurachem([1, 2, 3, 2, 1, 2], { kQ: 7 }).warnings.includes('kQ_is_not_one_of_5_6_10'));
  const far = L.ich([100, 200, 300, 400, 500], [1000.2, 1999.9, 3000.1, 3999.8, 5000.3]);
  assert.ok(far.loq < 100); assert.ok(far.warnings.includes('lowest_standard_is_above_the_quantification_limit'));
});

test('experimental units: repeat readings of one replicate are averaged, m counts replicates', () => {
  const results = [], unit = [], means = [];
  [0.021, 0.034, 0.018, 0.027, 0.030, 0.015].forEach((v, k) => { for (const d of [-0.002, 0.001, 0.004]) { results.push(v + d); unit.push('rep' + k); } means.push(v + 0.001); });
  const nested = L.eurachem(results, { unit }), plain = L.eurachem(means), naive = L.eurachem(results);
  assert.equal(nested.m, 6); assert.equal(nested.readings, 18); near(nested.s0, plain.s0, 's0', 1e-9);
  assert.ok(nested.warnings.includes('readings_averaged_within_unit'));
  assert.equal(naive.m, 18); assert.ok(naive.warnings.includes('assumes_each_value_is_a_separate_replicate'));
  assert.ok(!nested.warnings.includes('assumes_each_value_is_a_separate_replicate'));
  refused(L.eurachem([1, 2, 3], { unit: ['a', 'b'] }), 'unit_list_must_match_the_values');
  // the calibration line counts preparations too
  const x = [1, 1, 2, 2, 3, 3, 4, 4], y = [1.1, 1.3, 2.0, 2.2, 2.9, 3.3, 4.1, 3.9];
  const li = L.ich(x, y, { unit: ['a', 'a', 'b', 'b', 'c', 'c', 'd', 'd'] });
  assert.equal(li.n, 4); assert.ok(li.warnings.includes('readings_averaged_within_unit'));
});

test('refusals: { ok: false, analysis, reason }, never a throw, never NaN', () => {
  const x = [1, 2, 3, 4, 5], y = [2.1, 3.9, 6.2, 7.8, 10.1];
  refused(L.eurachem([5]), 'too_few_values');
  refused(L.eurachem([]), 'too_few_values');
  refused(L.eurachem([1, null, NaN, '']), 'too_few_values');
  refused(L.eurachem('abc'), 'values_must_be_a_list');
  refused(L.eurachem([1, 2, 'x']), 'values_must_be_numbers');
  refused(L.eurachem([1, 2, Infinity]), 'values_must_be_numbers');
  refused(L.eurachem([1, 2, 3], { n: 0 }), 'n_must_be_a_whole_number_of_1_or_more');
  refused(L.eurachem([1, 2, 3], { n: 1.5 }), 'n_must_be_a_whole_number_of_1_or_more');
  refused(L.eurachem([1, 2, 3], { blankCorrected: true }), 'nb_must_be_a_whole_number_of_1_or_more');
  refused(L.eurachem([1, 2, 3], { blankCorrected: true, nb: 0 }), 'nb_must_be_a_whole_number_of_1_or_more');
  refused(L.eurachem([1, 2, 3], { nb: 2 }), 'nb_given_without_blank_correction');
  refused(L.eurachem([1, 2, 3], { kQ: 0 }), 'kQ_must_be_a_positive_number');
  refused(L.ich(x, y, { sigma: 'noise' }), 'unknown_sigma_source');
  refused(L.ich(x, y, { sigma: 'blank' }), 'blank_values_needed');
  refused(L.ich(x, y, { sigma: 'blank', blank: [3] }), 'too_few_values');
  refused(L.ich(x, y, { sigma: 'intercepts', intercepts: [1] }), 'too_few_values');
  assert.ok(L.ich(x, y, { sigma: 'intercepts', intercepts: [1, 2, 1.5] }).warnings.includes('fewer_than_6_values_for_sigma'));
  refused(L.ich(x, y, { sigma: 'residual', weights: '1/x' }), 'residual_route_needs_an_unweighted_line');
  refused(L.ich(x, y, { sigma: 'residual', blank: [1, 2, 3] }), 'the_two_sigma_sources_are_not_mixed');
  refused(L.ich(x, [5, 5, 5, 5, 5]), 'slope_is_zero');
  refused(L.ich([1, 2], [1, 2]), 'too_few_values');
  refused(L.ich([1, 2, 'x'], [1, 2, 3]), 'values_must_be_numbers');
  refused(L.ich([2, 2, 2], [1, 2, 3]), 'x_is_constant');
});

// Permanent tests for the review of 25 Nov 2026 (docs/jobs/partly-finish/f/REVIEW-23.2.md).
test('review 1: no spread gives no limit (Eurachem Quick Reference 3, note 1: a non-zero standard deviation is needed)', () => {
  const x = [1, 2, 3, 4, 5], y = [2.1, 3.9, 6.2, 7.8, 10.1];
  refused(L.eurachem([4, 4, 4, 4, 4, 4]), 'no_spread_limit_cannot_be_estimated');
  refused(L.eurachem([0, 0, 0]), 'no_spread_limit_cannot_be_estimated');
  refused(L.ich(x, [2, 4, 6, 8, 10]), 'no_spread_limit_cannot_be_estimated');
  refused(L.ich(x, y, { sigma: 'blank', blank: [3, 3, 3, 3, 3, 3] }), 'no_spread_limit_cannot_be_estimated');
  refused(L.ich(x, y, { sigma: 'intercepts', intercepts: [1, 1, 1] }), 'no_spread_limit_cannot_be_estimated');
});
test('review 2 to 4: kQ above 3, a true or false blank correction, no options of the other route', () => {
  const res = [0.021, 0.034, 0.018, 0.027, 0.030, 0.015], x = [1, 2, 3, 4, 5], y = [2.1, 3.9, 6.2, 7.8, 10.1];
  refused(L.eurachem(res, { kQ: 1 }), 'kQ_must_be_above_3'); refused(L.eurachem(res, { kQ: 3 }), 'kQ_must_be_above_3'); refused(L.eurachem(res, { kQ: 1e-320 }), 'kQ_must_be_above_3');
  const k4 = L.eurachem(res, { kQ: 4 }); assert.ok(k4.loq > k4.lod);
  refused(L.eurachem(res, { blankCorrected: 1 }), 'blankCorrected_must_be_true_or_false'); refused(L.eurachem(res, { blankCorrected: 'yes', nb: 1 }), 'blankCorrected_must_be_true_or_false');
  refused(L.ich(x, y, { sigma: 'blank', blank: res, kQ: 5 }), 'unknown_option'); refused(L.ich(x, y, { n: 3 }), 'unknown_option');
  refused(L.eurachem(res, { sigma: 'blank' }), 'unknown_option'); refused(L.eurachem(res, 'abc'), 'options_must_be_an_object'); refused(L.ich(x, y, 7), 'options_must_be_an_object');
  refused(L.ich(x, y, { blankUnit: ['a'] }), 'blankUnit_needs_the_blank_route');
  assert.equal(L.ich(x, y, null).ok, true); assert.equal(L.eurachem(res, null).ok, true); // null options are read as none (second look)
  refused(L.ich(x, y, { weights: null }), 'unknown_weights'); refused(L.ich(x, y, { weights: 1 }), 'unknown_weights');
});
test('review 5 to 8: citations, unit warnings and labels, results far from zero', () => {
  const x = [1, 2, 3, 4, 5], y = [2.1, 3.9, 6.2, 7.8, 10.1];
  const i = L.ich(x, y, { sigma: 'blank', blank: [3.1, 2.4, 4.0] });
  assert.ok(i.conventions.status.includes('3.2.3.5') && !i.conventions.status.includes('Eurachem'));
  assert.ok(i.warnings.includes('fewer_than_6_values_for_sigma') && !i.warnings.includes('fewer_than_6_replicates'));
  assert.ok(i.conventions.sigma.includes('standard error of one line'));
  const u = L.eurachem([1, 1.1, 1.2, 1.3, 2, 3, 2.5], { unit: ['a', 'a', 'a', 'a', 'b', 'c', 'd'] });
  assert.ok(u.warnings.includes('units_have_unequal_numbers_of_readings')); assert.ok(u.conventions.units.includes('same number of readings'));
  refused(L.eurachem([1, 2, 3], { unit: [{}, {}, {}] }), 'unit_labels_must_be_text_or_numbers');
  const farOff = L.eurachem([100.01, 100.02, 99.99, 100, 100.03, 99.98]);
  assert.ok(farOff.warnings.includes('results_are_not_near_zero_concentration'));
  assert.ok(!L.eurachem([0.021, 0.034, 0.018, 0.027, 0.030, 0.015], { kQ: 10 }).warnings.includes('results_are_not_near_zero_concentration'));
});
