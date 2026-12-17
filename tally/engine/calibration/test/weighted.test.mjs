// Weighted calibration (catalogue 23.1): every case of docs/jobs/partly-finish/f/refs-23.1.json (R 4.3.3 lm and anova,
// chemCal 0.2.3, investr 1.4.2; made by make_refs_23.1.R) to 1e-9 relative (closed forms on both sides; investr's own
// numerical Wald limits to 1e-6). The weighted inversion limits have no package to compare with: their reference is
// uniroot on the same equation in R, which checks the algebra, not the method (the method was checked by the reviewer's
// coverage simulation, REVIEW-23.1.md); the unknown's weight fixed at the estimate is chemCal's convention too. Plus rules that always hold, the refusals and the experimental-unit check.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load } from '../../distributions/module/tally_dist.mjs';
import { createCalibration } from '../weighted.mjs';

const refs = JSON.parse(readFileSync(new URL('../../../docs/jobs/partly-finish/f/refs-23.1.json', import.meta.url), 'utf8'));
const dist = await load();
const C = createCalibration({ dist });
const near = (got, want, label, rel = 1e-9, floor = 1e-12) => {
  assert.ok(typeof got === 'number' && Number.isFinite(got), `${label}: got ${got}`);
  const d = Math.abs(got - want), scale = Math.max(Math.abs(want), 1e-300);
  assert.ok(d / scale <= rel || d <= floor, `${label}: got ${got}, expected ${want}, relative difference ${d / scale}`);
};
const noBadNumbers = (o, path = 'result') => {
  if (typeof o === 'number') assert.ok(Number.isFinite(o), `${path} is ${o}`);
  else if (o && typeof o === 'object') for (const [k, v] of Object.entries(o)) noBadNumbers(v, path + '.' + k);
};
const X = [1, 1, 2, 2, 5, 5, 10, 10, 20, 20, 50, 50];
const Y = [10.2, 9.9, 19.7, 20.6, 50.9, 49.2, 99.1, 102.3, 204.0, 196.2, 489.5, 512.4];

assert.equal(refs.cases.length, 12);
for (const c of refs.cases) {
  test('fit against R: ' + c.id, () => {
    const e = c.expect, r = C.fit(c.inputs.x, c.inputs.y, { weights: c.weights });
    assert.equal(r.ok, true); assert.equal(r.analysis, 'calibration.weighted'); noBadNumbers(r);
    assert.equal(r.n, e.n); assert.equal(r.df, e.df); assert.equal(r.weights, c.weights);
    for (const k of ['intercept', 'slope', 'seIntercept', 'seSlope', 'sigma', 'r2', 'weightedRss', 'tSlope', 'sumAbsRelativeErrorPct']) near(r[k], e[k], k);
    near(r.pSlope, e.pSlope, 'pSlope', 1e-7, 0);
    for (const j of [0, 1]) { near(r.interceptCi[j], e.interceptCi[j], 'interceptCi'); near(r.slopeCi[j], e.slopeCi[j], 'slopeCi'); }
    assert.equal(r.standards.length, e.n);
    r.standards.forEach((s, i) => { near(s.backCalculated, e.backCalculated[i], 'back ' + i); near(s.relativeErrorPct, e.relativeErrorPct[i], 'RE ' + i, 1e-7); });
    if (e.lackOfFit) {
      assert.equal(r.lackOfFit.available, true);
      // the lack-of-fit sum is a difference of two sums: its relative error grows as it gets small beside them
      for (const k of ['ss', 'F']) near(r.lackOfFit[k], e.lackOfFit[k], 'lof ' + k, 1e-7);
      near(r.lackOfFit.pureErrorSs, e.lackOfFit.pureErrorSs, 'pure error');
      near(r.lackOfFit.p, e.lackOfFit.p, 'lof p', 1e-6, 0);
      assert.equal(r.lackOfFit.df, e.lackOfFit.df); assert.equal(r.lackOfFit.pureErrorDf, e.lackOfFit.pureErrorDf);
    } else {
      assert.deepEqual(r.lackOfFit, { available: false, reason: 'no_replicated_standard' });
    }
  });
  test('back-calculated unknowns against chemCal, investr and uniroot: ' + c.id, () => {
    const e = c.expect;
    for (const u of e.inverse) {
      const r = C.inverse(c.inputs.x, c.inputs.y, [new Array(u.m).fill(u.y0)], { weights: c.weights });
      assert.equal(r.ok, true); noBadNumbers(r);
      const g = r.unknowns[0], tag = ` y0=${u.y0} m=${u.m}`;
      assert.equal(g.status, 'within'); assert.equal(g.m, u.m);
      near(g.estimate, u.estimate, 'estimate' + tag); near(g.se, Math.abs(u.se), 'se' + tag);
      near(g.wald.lower, Math.min(u.waldLower, u.waldUpper), 'Wald lower' + tag); near(g.wald.upper, Math.max(u.waldLower, u.waldUpper), 'Wald upper' + tag);
      near(g.inversion.lower, u.inversionLower, 'inversion lower' + tag, 1e-8); near(g.inversion.upper, u.inversionUpper, 'inversion upper' + tag, 1e-8);
      near(g.weightAtEstimate, u.weightAtEstimate, 'weight' + tag);
      assert.ok(g.inversion.lower < g.estimate && g.estimate < g.inversion.upper);
      // investr pools the spread of the unknown's own readings into s (n + m - 3 degrees of freedom) when m > 1: another
      // convention (checked in R, NOTES.md), so it is compared for a single reading only
      if (u.investrInversionLower !== undefined && u.m === 1) {
        near(g.inversion.lower, u.investrInversionLower, 'investr inversion lower' + tag, 1e-8); near(g.inversion.upper, u.investrInversionUpper, 'investr inversion upper' + tag, 1e-8);
        near(g.wald.lower, u.investrWaldLower, 'investr Wald lower' + tag, 1e-6); near(g.wald.upper, u.investrWaldUpper, 'investr Wald upper' + tag, 1e-6);
      }
    }
    const r90 = C.inverse(c.inputs.x, c.inputs.y, [e.inverse90.y0], { weights: c.weights, level: 0.90 }).unknowns[0];
    near(r90.wald.lower, Math.min(e.inverse90.waldLower, e.inverse90.waldUpper), '90% lower'); near(r90.wald.upper, Math.max(e.inverse90.waldLower, e.inverse90.waldUpper), '90% upper');
  });
}

test('rules that always hold: units of y and of x, order of rows, a single number as the unknown', () => {
  for (const weights of ['1', '1/x', '1/x2']) {
    const base = C.inverse(X, Y, [[60, 62], 300], { weights });
    const yk = C.inverse(X, Y.map(v => v * 1000), [[60000, 62000], 300000], { weights });
    const xk = C.inverse(X.map(v => v / 8), Y, [[60, 62], 300], { weights });
    const idx = X.map((_, i) => i).reverse();
    const rev = C.inverse(idx.map(i => X[i]), idx.map(i => Y[i]), [[62, 60], [300]], { weights });
    for (const j of [0, 1]) {
      const b = base.unknowns[j];
      for (const [o, f] of [[yk, 1], [xk, 1 / 8], [rev, 1]]) {
        const u = o.unknowns[j];
        near(u.estimate, b.estimate * f, 'estimate', 1e-10); near(u.se, b.se * f, 'se', 1e-9);
        near(u.wald.lower, b.wald.lower * f, 'wald', 1e-9); near(u.inversion.upper, b.inversion.upper * f, 'inversion', 1e-9);
      }
    }
    near(yk.slope, base.slope * 1000, 'slope'); near(xk.slope, base.slope * 8, 'slope'); near(yk.r2, base.r2, 'r2'); near(xk.lackOfFit.F, base.lackOfFit.F, 'F', 1e-7);
    // more readings of the unknown: a narrower interval, the same estimate
    const one = C.inverse(X, Y, [61], { weights }).unknowns[0], three = C.inverse(X, Y, [[61, 61, 61]], { weights }).unknowns[0];
    assert.equal(one.estimate, three.estimate); assert.ok(three.se < one.se);
    assert.ok(three.inversion.upper - three.inversion.lower < one.inversion.upper - one.inversion.lower);
  }
});

test('very large and very small numbers give no NaN or Infinity', () => {
  for (const [kx, ky] of [[1e150, 1e-150], [1e-150, 1e150], [1e120, 1e120], [1e-120, 1e-120]]) for (const weights of ['1', '1/x', '1/x2']) {
    const r = C.inverse(X.map(v => v * kx), Y.map(v => v * ky), [61 * ky], { weights });
    assert.equal(r.ok, true); noBadNumbers(r);
    const b = C.inverse(X, Y, [61], { weights });
    near(r.unknowns[0].estimate, b.unknowns[0].estimate * kx, 'estimate', 1e-9); near(r.r2, b.r2, 'r2', 1e-9);
  }
});

test('outside the standards: no estimate, the status says which side', () => {
  const r = C.inverse(X, Y, [1, 9000, 61], { weights: '1/x' });
  assert.equal(r.unknowns[0].status, 'below_lowest_standard'); assert.equal(r.unknowns[0].estimate, null); assert.equal(r.unknowns[0].wald, null); assert.equal(r.unknowns[0].inversion, null);
  assert.equal(r.unknowns[1].status, 'above_highest_standard'); assert.equal(r.unknowns[1].estimate, null);
  assert.equal(r.unknowns[2].status, 'within');
  assert.ok(r.warnings.includes('an_unknown_is_outside_the_standards'));
  assert.deepEqual(r.range, { xMin: 1, xMax: 50 });
});

test('slope not distinguishable from zero: the inversion interval is unbounded and is not given', () => {
  const r = C.inverse([1, 2, 3, 4, 5, 6], [5.1, 4.7, 5.6, 4.9, 5.4, 5.2], [5.2]);
  assert.equal(r.ok, true); noBadNumbers(r);
  const u = r.unknowns[0];
  assert.ok(u.g >= 1); assert.equal(u.inversion, null);
  assert.ok(r.warnings.includes('slope_not_distinguishable_from_zero_inversion_interval_unbounded'));
});

test('a perfect line: zero-width intervals, no NaN', () => {
  const r = C.inverse([1, 2, 3, 4, 4], [3, 5, 7, 9, 9], [6]);
  assert.equal(r.ok, true); noBadNumbers(r);
  assert.equal(r.sigma, 0); assert.equal(r.unknowns[0].estimate, 2.5); assert.equal(r.unknowns[0].se, 0);
  assert.deepEqual(r.unknowns[0].wald, { lower: 2.5, upper: 2.5 });
  assert.equal(r.tSlope, null); assert.equal(r.pSlope, null);
  assert.deepEqual(r.lackOfFit, { available: false, reason: 'no_spread_within_standards' });
  assert.ok(r.warnings.includes('perfect_fit_no_residual_spread'));
});

test('experimental units: repeat readings of one preparation are averaged, n counts preparations', () => {
  // 6 standards, each prepared twice, each preparation read 3 times: 36 readings, 12 units
  const x = [], y = [], unit = [], mx = [], my = [];
  X.forEach((xv, p) => {
    const reads = [Y[p] - 0.3, Y[p] + 0.1, Y[p] + 0.2];
    for (const v of reads) { x.push(xv); y.push(v); unit.push('prep' + p); }
    mx.push(xv); my.push(reads.reduce((s, v) => s + v, 0) / 3);
  });
  const nested = C.fit(x, y, { weights: '1/x', unit }), means = C.fit(mx, my, { weights: '1/x' }), naive = C.fit(x, y, { weights: '1/x' });
  assert.equal(nested.n, 12); assert.equal(nested.readings, 36); assert.equal(nested.units, 12); assert.equal(nested.df, 10);
  near(nested.slope, means.slope, 'slope', 1e-12); near(nested.seSlope, means.seSlope, 'se', 1e-10); near(nested.lackOfFit.p, means.lackOfFit.p, 'lof p', 1e-9);
  assert.ok(nested.warnings.includes('readings_averaged_within_unit'));
  assert.ok(!nested.warnings.includes('assumes_each_reading_is_a_separate_preparation'));
  assert.equal(naive.n, 36); assert.equal(naive.units, null);
  assert.ok(naive.warnings.includes('assumes_each_reading_is_a_separate_preparation'));
  // a unit cannot hold two concentrations
  const bad = C.fit([1, 2, 3, 4], [1, 2, 3, 4], { unit: ['a', 'a', 'b', 'c'] });
  assert.deepEqual({ ok: bad.ok, analysis: bad.analysis, reason: bad.reason }, { ok: false, analysis: 'calibration.weighted', reason: 'unit_spans_several_standards' });
  assert.equal(C.fit([1, 2, 3], [1, 2, 3], { unit: ['a', 'b'] }).reason, 'unit_list_must_match_the_values');
  assert.equal(C.fit([1, 2, 3], [1, 2, 3], { unit: ['a', null, 'b'] }).reason, 'unit_missing_for_a_value');
});

test('missing values are left out and counted; warnings on the number of standards', () => {
  const r = C.fit([1, 2, null, 5, 10, 20, 50, 7], [10.2, 19.7, 33, 50.9, NaN, 204.0, 489.5, ''], {});
  assert.equal(r.ok, true); assert.equal(r.n, 5); assert.equal(r.missing, 3); assert.equal(r.levels, 5);
  assert.ok(r.warnings.includes('missing_values_left_out'));
  assert.ok(r.warnings.includes('fewer_than_6_standards'));
  assert.ok(!r.warnings.includes('fewer_than_5_standards'));
  assert.ok(C.fit([1, 2, 3, 4], [1, 2.1, 2.9, 4]).warnings.includes('fewer_than_5_standards'));
  assert.ok(typeof r.conventions.weights === 'string' && typeof r.conventions.inverse === 'string');
});

test('refusals: { ok: false, analysis, reason }, never a throw, never NaN', () => {
  const refused = (r, reason) => { assert.equal(r.ok, false); assert.equal(r.analysis, 'calibration.weighted'); assert.equal(r.reason, reason); noBadNumbers(r); };
  refused(C.fit([1, 2], [1, 2]), 'too_few_values');
  refused(C.fit([1, 2, null, 4], [1, 2, 3, null]), 'too_few_values');
  refused(C.fit([], []), 'too_few_values');
  refused(C.fit([1, 2, 3], [1, 2]), 'x_and_y_must_have_the_same_length');
  refused(C.fit('abc', [1, 2, 3]), 'x_and_y_must_be_lists');
  refused(C.fit(undefined, undefined), 'x_and_y_must_be_lists');
  refused(C.fit([1, 2, 'high', 4], [1, 2, 3, 4]), 'values_must_be_numbers');
  refused(C.fit([1, 2, 3, 4], [1, 2, Infinity, 4]), 'values_must_be_numbers');
  refused(C.fit([3, 3, 3, 3], [1, 2, 3, 4]), 'x_is_constant');
  refused(C.fit([0, 1, 2, 3], [1, 2, 3, 4], { weights: '1/x' }), 'weights_need_positive_x');
  refused(C.fit([-1, 1, 2, 3], [1, 2, 3, 4], { weights: '1/x2' }), 'weights_need_positive_x');
  refused(C.fit([1, 2, 3, 4], [1, 2, 3, 4], { weights: '1/y' }), 'unknown_weights');
  refused(C.fit([1, 2, 3, 4], [1, 2, 3, 4], { level: 1 }), 'level_must_be_between_0_and_1');
  refused(C.inverse([1, 2, 3, 4], [5, 5, 5, 5], [5]), 'y_is_constant');
  refused(C.inverse([1, 2, 3, 4], [1, 2, 3, 4.1], ['x']), 'unknown_readings_must_be_numbers');
  refused(C.inverse([1, 2, 3, 4], [1, 2, 3, 4.1], [[]]), 'unknown_readings_must_be_numbers');
  refused(C.inverse([1, 2, 3, 4], [1, 2, 3, 4.1], 7), 'unknowns_must_be_a_list');
  assert.equal(C.fit([0, 1, 2, 3], [1, 2, 3, 4.2]).ok, true); // a zero standard is fine without weights
  assert.equal(C.fit([1, 2, 3, 4], [5, 5, 5, 5]).ok, true); // a flat line can be fitted; nothing can be read from it
});

// Permanent tests for the review of 25 Nov 2026 (docs/jobs/partly-finish/f/REVIEW-23.1.md).
test('review 1: m counts preparations of the unknown; readings of one preparation go in an inner list and are averaged', () => {
  for (const weights of ['1', '1/x2']) {
    const nested = C.inverse(X, Y, [[[60, 62, 64]], [[60, 62, 64], [61, 63]], [62, 62]], { weights }).unknowns;
    const flat = C.inverse(X, Y, [62, [62, 62]], { weights }).unknowns;
    assert.equal(nested[0].m, 1); assert.equal(nested[0].readings, 3); assert.equal(nested[1].m, 2); assert.equal(nested[1].readings, 5); assert.equal(nested[2].m, 2);
    near(nested[0].estimate, flat[0].estimate, 'estimate', 1e-12); near(nested[0].se, flat[0].se, 'three readings of one preparation are one value', 1e-12);
    near(nested[1].se, flat[1].se, 'two preparations', 1e-12); near(nested[1].inversion.lower, flat[1].inversion.lower, 'inversion', 1e-12);
  }
  // standards read 3 times each and averaged: an unknown read another number of times has another variance; warned
  const x = [], y = [], unit = [];
  X.forEach((xv, p) => { for (const d of [-0.3, 0.1, 0.2]) { x.push(xv); y.push(Y[p] + d); unit.push('prep' + p); } });
  const same = C.inverse(x, y, [[[60, 62, 64]]], { unit }), other = C.inverse(x, y, [61], { unit });
  assert.ok(!same.warnings.some(w => w.startsWith('unknown_read_')));
  assert.ok(other.warnings.includes('unknown_read_less_often_than_the_standards_interval_too_narrow'));
  assert.ok(C.inverse(X, Y, [[[60, 62]]]).warnings.includes('unknown_read_more_often_than_the_standards_interval_too_wide'));
  assert.deepEqual(same.readingsPerUnit, { min: 3, max: 3 });
  const uneven = C.fit(x.slice(1), y.slice(1), { unit: unit.slice(1) });
  assert.ok(uneven.warnings.includes('units_have_unequal_numbers_of_readings'));
  assert.ok(typeof same.conventions.unknowns === 'string');
  assert.equal(C.inverse(X, Y, [[[60, 'a']]]).reason, 'unknown_readings_must_be_numbers');
  assert.equal(C.inverse(X, Y, [[[]]]).reason, 'unknown_readings_must_be_numbers');
});

test('review 2: a reading on the lowest or highest standard of the line is inside the range', () => {
  const x = [0.1, 0.2, 0.3, 0.4, 0.7], y = x.map(v => 0.3 + 0.7 * v);
  for (const weights of ['1', '1/x', '1/x2']) {
    const r = C.inverse(x, y, [0.3 + 0.7 * 0.1, 0.3 + 0.7 * 0.7, 0.3 + 0.7 * 0.0999, 0.3 + 0.7 * 0.7001], { weights });
    noBadNumbers(r);
    assert.equal(r.unknowns[0].status, 'within'); near(r.unknowns[0].estimate, 0.1, 'low end', 1e-9);
    assert.equal(r.unknowns[1].status, 'within'); near(r.unknowns[1].estimate, 0.7, 'high end', 1e-9);
    assert.equal(r.unknowns[2].status, 'below_lowest_standard'); assert.equal(r.unknowns[3].status, 'above_highest_standard');
  }
  assert.ok(C.fit(X, Y).conventions.range.includes('scatter'));
  // an interval that runs past the standards while the estimate is inside is flagged
  const edge = C.inverse(X, Y, [11, 100]).unknowns;
  assert.equal(edge[0].intervalLeavesRange, true); assert.equal(edge[1].intervalLeavesRange, false);
});

test('review 3: hostile magnitudes are refused or answered, never NaN or Infinity', () => {
  const a = C.inverse([1e-160, 1, 2, 3], [1, 2, 3, 4.1], [2.5], { weights: '1/x2' });
  assert.deepEqual({ ok: a.ok, reason: a.reason }, { ok: false, reason: 'x_range_too_wide_for_weights' });
  const b = C.inverse(X, Y, [61], { level: 1 - 1e-16 }); noBadNumbers(b);
  assert.equal(b.ok, false); assert.equal(b.reason, 'level_too_extreme');
  const c = C.inverse([1, 2, 3, 4], [1e-300, 2e-300, 3e-300, 4.1e-300], [[1e308, -1e308]]); noBadNumbers(c);
  assert.equal(c.ok, false); assert.equal(c.reason, 'unknown_reading_out_of_range');
  noBadNumbers(C.inverse([1e-12, 1, 2, 3], [1, 2, 3, 4.1], [2.5], { weights: '1/x2' }));
  assert.ok(C.fit(X, Y, { weights: '1/x' }).conventions.r2.includes('weighted'));
});
