// Out-of-specification check (qc/oot.mjs oos, catalogue 22.21). Hand-worked values: a result is out of specification when
// it lies strictly outside the limits; distance = how far beyond the limit it breaks.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { load } from '../../distributions/module/tally_dist.mjs';
import { createOot } from '../oot.mjs';

const oot = createOot({ dist: await load() });
const near = (a, b, l) => assert.ok(Math.abs(a - b) < 1e-12, `${l}: ${a} vs ${b}`);

test('oos: two-sided limits, limit hit and distance', () => {
  const r = oot.oos([95.0, 94.9, 105.0, 105.3, 100, { batch: 'A', time: 6, value: 93.2 }], { lower: 95, upper: 105 });
  assert.equal(r.ok, true); assert.equal(r.nOutOfSpec, 3);
  assert.deepEqual(r.results.map(x => x.outOfSpec), [false, true, false, true, false, true]);
  assert.deepEqual(r.results.map(x => x.limit), [null, 'lower', null, 'upper', null, 'lower']);
  near(r.results[1].distance, 0.1, 'below'); near(r.results[3].distance, 0.3, 'above'); near(r.results[5].distance, 1.8, 'row');
  assert.equal(r.results[5].batch, 'A'); assert.equal(r.results[5].time, 6); assert.equal(r.results[0].distance, null);
  assert.equal(r.results[3].limitValue, 105);
});

test('oos: one-sided limits (impurity: upper only; assay: lower only)', () => {
  const u = oot.oos([0.4, 0.5, 0.51], { upper: 0.5 });
  assert.deepEqual(u.results.map(x => x.outOfSpec), [false, false, true]); near(u.results[2].distance, 0.01, 'upper');
  const l = oot.oos([-1e9, 90], { lower: 90 });
  assert.deepEqual(l.results.map(x => x.limit), ['lower', null]);
});

test('oos: rounding to the specification decimals before comparison (USP half away from zero)', () => {
  const r = oot.oos([94.95, 94.94, 1.005, 105.04, 105.05], { lower: 95, upper: 105, decimals: 1 });
  assert.deepEqual(r.results.map(x => x.compared), [95.0, 94.9, 1.0, 105.0, 105.1]);
  assert.deepEqual(r.results.map(x => x.outOfSpec), [false, true, true, false, true]);
  assert.equal(oot.oos([1.005], { upper: 2, decimals: 2 }).results[0].compared, 1.01);
  assert.equal(oot.oos([-0.05], { lower: -1, decimals: 1 }).results[0].compared, -0.1);
  assert.equal(oot.oos([2.5], { upper: 3, decimals: 0 }).results[0].compared, 3);
});

test('oos: every individual result is judged, replicates are not averaged', () => {
  const r = oot.oos([{ batch: 'A', time: 3, value: 94 }, { batch: 'A', time: 3, value: 96.5 }], { lower: 95 });
  assert.equal(r.results.length, 2); assert.equal(r.nOutOfSpec, 1);
});

test('oos: bad input refused', () => {
  const bad = [[[], { lower: 1 }, 'no_results'], [[1], {}, 'no_limits'], [[1], { lower: 2, upper: 1 }, 'limits_out_of_order'],
    [[1], { lower: 1, upper: 1 }, 'limits_out_of_order'], [[1], { lower: NaN }, 'lower_invalid'], [[1], { upper: '5' }, 'upper_invalid'],
    [[NaN], { lower: 0 }, 'value_invalid'], [[null], { lower: 0 }, 'value_invalid'], [['3'], { lower: 0 }, 'value_invalid'],
    [[1], { lower: 0, decimals: 1.5 }, 'decimals_invalid'], [[1], { lower: 0, decimals: -1 }, 'decimals_invalid'], ['x', { lower: 0 }, 'no_results']];
  for (const [v, s, reason] of bad) { const r = oot.oos(v, s); assert.equal(r.ok, false); assert.equal(r.reason, reason, JSON.stringify([v, s])); }
  assert.equal(oot.oos([1, 2, Infinity], { lower: 0 }).row, 2);
});
