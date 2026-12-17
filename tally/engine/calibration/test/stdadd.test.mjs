// Standard addition (catalogue 23.19): every case of docs/jobs/partly-finish/f/refs-23.19.json (R 4.3.3 closed forms to
// 1e-10; investr 1.4.2 Wald limits to 1e-5 and inversion limits to 1e-7, both found numerically by investr), the worked
// example printed in Miller and Miller (6th ed., 5.8), rules that always hold, the refusals and the unit check.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load } from '../../distributions/module/tally_dist.mjs';
import { createStandardAddition } from '../stdadd.mjs';

const refs = JSON.parse(readFileSync(new URL('../../../docs/jobs/partly-finish/f/refs-23.19.json', import.meta.url), 'utf8'));
const dist = await load();
const S = createStandardAddition({ dist });
const near = (got, want, label, rel = 1e-10) => {
  assert.ok(typeof got === 'number' && Number.isFinite(got), `${label}: got ${got}`);
  assert.ok(Math.abs(got - want) <= rel * Math.max(Math.abs(want), 1e-300), `${label}: got ${got}, expected ${want}`);
};
const noBadNumbers = (o, path = 'result') => {
  if (typeof o === 'number') assert.ok(Number.isFinite(o), `${path} is ${o}`);
  else if (o && typeof o === 'object') for (const [k, v] of Object.entries(o)) noBadNumbers(v, path + '.' + k);
};
const refused = (r, reason) => { assert.equal(r.ok, false); assert.equal(r.analysis, 'calibration.standard_addition'); assert.equal(r.reason, reason); noBadNumbers(r); };
const silver = refs.cases[0].inputs;

assert.equal(refs.cases.length, 6);
for (const c of refs.cases) test('against R and investr: ' + c.id, () => {
  const e = c.expect, r = S.estimate(c.inputs.x, c.inputs.y, { level: c.inputs.level });
  assert.equal(r.ok, true); assert.equal(r.analysis, 'calibration.standard_addition'); noBadNumbers(r);
  assert.equal(r.n, e.n); assert.equal(r.df, e.df);
  for (const k of ['intercept', 'slope', 'sigma', 'r2', 'estimate', 'se', 'g']) near(r[k], e[k], k);
  near(r.wald.lower, e.waldLower, 'Wald lower'); near(r.wald.upper, e.waldUpper, 'Wald upper');
  near(r.estimate, e.investrEstimate, 'investr estimate', 1e-6); near(r.wald.lower, e.investrWaldLower, 'investr Wald lower', 2e-5); near(r.wald.upper, e.investrWaldUpper, 'investr Wald upper', 2e-5);
  near(r.fieller.lower, e.investrInversionLower, 'Fieller lower', 1e-7); near(r.fieller.upper, e.investrInversionUpper, 'Fieller upper', 1e-7);
  assert.ok(r.fieller.lower < r.estimate && r.estimate < r.fieller.upper);
});

test('the worked example printed in Miller and Miller (silver, 5.8): 17.3, s = 0.749, 95% limits +/- 1.9', () => {
  const r = S.estimate(silver.x, silver.y);
  assert.equal(r.intercept.toFixed(4), '0.3218'); assert.equal(r.slope.toFixed(4), '0.0186');
  assert.equal(r.estimate.toFixed(1), '17.3'); assert.equal(r.se.toFixed(2), '0.75'); assert.equal(((r.wald.upper - r.wald.lower) / 2).toFixed(1), '1.9');
});

test('rules that always hold: units, row order, dilution factor', () => {
  const base = S.estimate(silver.x, silver.y), yk = S.estimate(silver.x, silver.y.map(v => v * 1e4)), xk = S.estimate(silver.x.map(v => v / 1000), silver.y);
  const idx = silver.x.map((_, i) => i).reverse(), rev = S.estimate(idx.map(i => silver.x[i]), idx.map(i => silver.y[i]));
  for (const [o, f] of [[yk, 1], [xk, 1e-3], [rev, 1]]) { near(o.estimate, base.estimate * f, 'estimate', 1e-9); near(o.se, base.se * f, 'se', 1e-9); near(o.fieller.lower, base.fieller.lower * f, 'Fieller', 1e-9); near(o.fieller.upper, base.fieller.upper * f, 'Fieller', 1e-9); }
  const dil = S.estimate(silver.x, silver.y, { dilution: 25 });
  near(dil.estimate, base.estimate, 'measured solution'); assert.equal(dil.dilution, 25);
  near(dil.sample.estimate, base.estimate * 25, 'sample'); near(dil.sample.se, base.se * 25, 'sample se'); near(dil.sample.wald.lower, base.wald.lower * 25, 'sample Wald'); near(dil.sample.fieller.upper, base.fieller.upper * 25, 'sample Fieller');
  near(base.sample.estimate, base.estimate, 'no dilution');
  // a falling response (signal quenched by the analyte) gives the same concentration as its mirror image
  const neg = S.estimate(silver.x, silver.y.map(v => -v)); near(neg.estimate, base.estimate, 'mirror', 1e-9); near(neg.fieller.upper, base.fieller.upper, 'mirror', 1e-9);
  for (const k of [1e150, 1e-150]) noBadNumbers(S.estimate(silver.x.map(v => v * k), silver.y.map(v => v / k)));
  assert.ok(typeof base.conventions.estimate === 'string' && typeof base.conventions.fieller === 'string');
});

test('warnings: slope not distinguishable from zero, no unspiked sample, few levels, small additions, estimate not positive', () => {
  const flat = S.estimate([0, 1, 2, 3, 4, 5], [5.1, 4.7, 5.6, 4.9, 5.4, 5.2]); noBadNumbers(flat);
  assert.ok(flat.g >= 1); assert.equal(flat.fieller, null); assert.ok(flat.warnings.includes('slope_not_distinguishable_from_zero_fieller_interval_unbounded'));
  assert.ok(S.estimate([1, 2, 3, 4, 5], [2.1, 3.0, 4.2, 4.9, 6.1]).warnings.includes('no_unspiked_sample'));
  assert.ok(S.estimate([0, 1, 2, 3, 4], [20.1, 21.0, 22.2, 22.9, 24.1]).warnings.includes('largest_addition_is_smaller_than_the_estimate'));
  const negative = S.estimate([0, 1, 2, 3, 4], [-1.1, 0.1, 0.9, 2.1, 2.9]);
  assert.ok(negative.estimate < 0); assert.ok(negative.warnings.includes('estimate_is_not_positive'));
  const perfect = S.estimate([0, 1, 2, 3, 4], [2, 3, 4, 5, 6]); noBadNumbers(perfect);
  assert.equal(perfect.se, 0); near(perfect.estimate, 2, 'perfect', 1e-12); assert.ok(perfect.warnings.includes('perfect_fit_no_residual_spread'));
  const rep = S.estimate(refs.cases[2].inputs.x, refs.cases[2].inputs.y); assert.equal(rep.lackOfFit.available, true); assert.ok(rep.lackOfFit.p > 0.05);
});

test('experimental units: repeat readings of one spiked solution are averaged, n counts solutions', () => {
  const x = [], y = [], unit = [], my = [];
  silver.x.forEach((xv, p) => { const reads = [silver.y[p] - 0.004, silver.y[p] + 0.001, silver.y[p] + 0.006]; for (const v of reads) { x.push(xv); y.push(v); unit.push('s' + p); } my.push(reads.reduce((s, v) => s + v, 0) / 3); });
  const nested = S.estimate(x, y, { unit }), means = S.estimate(silver.x, my), naive = S.estimate(x, y);
  assert.equal(nested.n, 7); assert.equal(nested.readings, 21); assert.equal(nested.df, 5); assert.equal(naive.df, 19);
  near(nested.se, means.se, 'se', 1e-9); near(nested.fieller.lower, means.fieller.lower, 'Fieller', 1e-9);
  assert.ok(nested.warnings.includes('readings_averaged_within_unit')); assert.ok(naive.warnings.includes('assumes_each_reading_is_a_separate_preparation'));
});

test('refusals: { ok: false, analysis, reason }, never a throw, never NaN', () => {
  refused(S.estimate([0, 1], [1, 2]), 'too_few_values');
  refused(S.estimate([0, 1, 2], [1, 2]), 'x_and_y_must_have_the_same_length');
  refused(S.estimate('a', 'b'), 'x_and_y_must_be_lists');
  refused(S.estimate([0, 1, 'x'], [1, 2, 3]), 'values_must_be_numbers');
  refused(S.estimate([1, 1, 1], [1, 2, 3]), 'x_is_constant');
  refused(S.estimate([0, 1, 2, 3], [5, 5, 5, 5]), 'y_is_constant');
  refused(S.estimate([0, 1, 2, 3], [1, 2, 3, 4.1], { level: 0 }), 'level_must_be_between_0_and_1');
  refused(S.estimate([0, 1, 2, 3], [1, 2, 3, 4.1], { dilution: 0 }), 'dilution_must_be_a_positive_number');
  refused(S.estimate([0, 1, 2, 3], [1, 2, 3, 4.1], { dilution: 'x' }), 'dilution_must_be_a_positive_number');
  refused(S.estimate([-1, 0, 1, 2], [1, 2, 3, 4.1]), 'added_amounts_must_not_be_negative');
  refused(S.estimate([0, 1, 2, 3], [1, 2, 3, 4.1], { weights: '1/x' }), 'unknown_option');
  refused(S.estimate([0, 1, 2, 3], [1, 2, 3, 4.1], 5), 'options_must_be_an_object');
  refused(S.estimate([0, 1, 2, 3], [1, 2, 3, 4.1], { unit: ['a', 'a', 'b', 'c'] }), 'unit_spans_several_standards');
});

// Permanent tests for the review of 25 Nov 2026 (docs/jobs/partly-finish/f/REVIEW-23.19.md).
test('review 1: the assumptions name constant volume, equal scatter and known additions', () => {
  const a = S.estimate(silver.x, silver.y).conventions;
  assert.ok(a.assumptions.includes('same final volume')); assert.ok(a.assumptions.includes('volume-corrected')); assert.ok(a.assumptions.includes('scatter')); assert.ok(a.assumptions.includes('without error'));
  assert.ok(a.estimate.includes('concentration'));
});
test('review 2 to 4: two-level design not warned, additions under twice the estimate, g above 0.05, g at or above 1', () => {
  const twoLevel = S.estimate([0, 0, 0, 80, 80, 80], [0.32, 0.33, 0.31, 1.80, 1.83, 1.78]);
  near(twoLevel.estimate, 17.26, 'two-level estimate', 2e-3); assert.ok(!twoLevel.warnings.some(w => w.startsWith('fewer_than')));
  assert.ok(twoLevel.warnings.includes('linearity_cannot_be_checked_with_fewer_than_3_levels'));
  assert.ok(!S.estimate(silver.x, silver.y).warnings.includes('linearity_cannot_be_checked_with_fewer_than_3_levels'));
  const s = S.estimate(silver.x, silver.y); // largest addition 30 against an estimate of 17.3: under twice
  assert.ok(s.warnings.includes('largest_addition_is_less_than_twice_the_estimate')); assert.ok(!s.warnings.includes('largest_addition_is_smaller_than_the_estimate'));
  assert.ok(!S.estimate([0, 10, 20, 40, 60], [0.32, 0.51, 0.69, 1.07, 1.44]).warnings.some(w => w.startsWith('largest_addition')));
  assert.ok(!s.warnings.includes('usual_limits_are_approximate_use_the_fieller_limits'));
  const noisy = refs.cases.find(c => c.id === '23.19.noisy.0.95'), n = S.estimate(noisy.inputs.x, noisy.inputs.y);
  assert.ok(n.g > 0.05 && n.g < 1); assert.ok(n.warnings.includes('usual_limits_are_approximate_use_the_fieller_limits')); assert.ok(n.wald !== null);
  const flat = S.estimate([0, 1, 2, 3, 4, 5], [5.1, 4.7, 5.6, 4.9, 5.4, 5.2]);
  assert.equal(flat.wald, null); assert.equal(flat.sample.wald, null); assert.equal(flat.fieller, null); noBadNumbers(flat);
  const spans = S.estimate([0, 1, 2, 3, 4, 5], [0.4, 1.9, 1.6, 4.1, 3.6, 5.9]);
  assert.ok(spans.fieller.lower < 0); assert.ok(spans.warnings.includes('limits_include_zero'));
});
test('review 5: a unit label that is not text or a number is refused, never thrown', () => {
  refused(S.estimate([0, 1, 2], [1, 2, 3.1], { unit: [Object.create(null), 'b', 'c'] }), 'unit_labels_must_be_text_or_numbers');
  refused(S.estimate([0, 1, 2], [1, 2, 3.1], { unit: [{}, 'b', 'c'] }), 'unit_labels_must_be_text_or_numbers');
});
