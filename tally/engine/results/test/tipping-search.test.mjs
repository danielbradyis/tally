// tipping.mjs tippingSearch on stub class functions (results-14 review): computableTo and the
// notComputableNotPersistent flag on both paths, which no data case reaches.
import test from 'node:test';
import assert from 'node:assert/strict';
import { tippingSearch, namesFor } from '../tipping.mjs';
const N = namesFor(0, 1, 1);   // single-direction stubs: 'P' is not a two-direction class

const near = (x, y) => Math.abs(x - y) <= 1e-9 * Math.max(1, Math.abs(y));
const stub = (base, overflow, change, after) => d => (d === 0 ? base : d >= change ? after : d >= overflow[0] && d < overflow[1] ? 'not_computable' : 'P');

test('tippingSearch: overflow that persists gives computableTo and class_never_changes', () => {
  const s = tippingSearch(d => (d >= 7 ? 'not_computable' : 'P'), 'P', 1, 'natural_log', N);
  assert.equal(s.delta, null); assert.equal(s.reason, 'class_never_changes'); assert.ok(near(s.computableTo, 7)); assert.equal(s.notComputableNotPersistent, undefined);
});
test('tippingSearch: a change past the overflow is flagged (positive delta)', () => {
  const s = tippingSearch(stub('P', [5, 10], 20, 'Q'), 'P', 1, 'measure', N);
  assert.ok(near(s.delta, 20)); assert.ok(near(s.computableTo, 5)); assert.equal(s.notComputableNotPersistent, true);
});
test('tippingSearch: a beyond-mean-fill change past the overflow is flagged (delta 0)', () => {
  const s = tippingSearch(stub('M', [5, 10], 20, 'Q'), 'P', 1, 'measure', N);
  assert.equal(s.delta, 0); assert.ok(near(s.deltaBeyondMeanFill, 20)); assert.ok(near(s.computableTo, 5)); assert.equal(s.notComputableNotPersistent, true);
});
test('tippingSearch: no overflow met, no computableTo', () => {
  const s = tippingSearch(d => (d >= 3 ? 'Q' : 'P'), 'P', 1, 'measure', N);
  assert.ok(near(s.delta, 3)); assert.equal(s.computableTo, undefined); assert.equal(s.notComputableNotPersistent, undefined);
});
