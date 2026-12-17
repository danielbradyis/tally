// engine-fix-1 job A (items 1, 2, 3 of tally/docs/jobs/engine-confirm-1/CONFIRM.md). Permanent tests, written before the fix.
// Expected values are R 4.3.3 output (item01-03-basictests.R.out.txt) or Zou (2007) MOVER, never Tally's own output.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { load } from '../index.mjs';
import { variance } from '../core.mjs';
const T = await load();
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg ?? ''} got ${a}, expected ${b}`);

// item 1. R: var(rep(0.1, 3)) = 0; var.test F = NaN; t.test "data are essentially constant".
// The mean of [.1,.1,.1] in doubles is 0.10000000000000002, so the deviations are not exactly 0 unless equal data are caught first.
test('item 1: variance of all-equal data is exactly 0 (R var = 0)', () => {
  assert.equal(variance([0.1, 0.1, 0.1]), 0);
  assert.equal(variance([0.3, 0.3, 0.3]), 0);
  assert.equal(variance(Array(6).fill(0.1)), 0);
  assert.equal(variance(Array(7).fill(1e-7)), 0);
});
test('item 1: twoVariances refuses all-equal samples (no_spread), as it already does for .3 x 3', () => {
  const r = T.twoVariances([0.1, 0.1, 0.1], [0.1, 0.1, 0.1]);
  assert.equal(r.ok, false); assert.equal(r.reason, 'no_spread');
  const q = T.twoVariances([1, 2, 4], [0.1, 0.1, 0.1]);
  assert.equal(q.ok, false); assert.equal(q.reason, 'no_spread');
});
test('item 1: oneVariance refuses an all-equal sample', () => {
  const r = T.oneVariance([0.1, 0.1, 0.1], { variance: 1 });
  assert.equal(r.ok, false); assert.equal(r.reason, 'no_spread');
});
test('item 1: yuen refuses two all-equal samples (R t.test: data are essentially constant)', () => {
  const r = T.yuen([0.1, 0.1, 0.1], [0.2, 0.2, 0.2]);
  assert.equal(r.ok, false); assert.match(r.reason, /^no_spread/);
});
test('item 1: data with real spread are untouched (R var(c(.1,.2,.4)) = 0.02333333)', () => {
  near(variance([0.1, 0.2, 0.4]), 0.0233333333333333, 1e-15);
});

// item 2. R: cor(rep(0.1, 6), 1:6) is NA with "the standard deviation is zero".
test('item 2: a constant column of 0.1 is refused (no_spread), not given r = 0', () => {
  const x1 = Array(6).fill(0.1), y1 = [1, 2, 3, 4, 5, 6], x2 = [1, 2, 3, 4, 5, 7], y2 = [2, 1, 4, 3, 6, 5];
  for (const input of [{ x1, y1, x2, y2 }, { x1: y1, y1: x1, x2, y2 }, { x1: x2, y1: y2, x2: x1, y2: y1 }]) {
    const r = T.compareCorrelations(input);
    assert.equal(r.ok, false); assert.equal(r.reason, 'no_spread');
  }
  const d = T.compareCorrelations({ j: y1, k: x1, h: y2 });
  assert.equal(d.ok, false); assert.equal(d.reason, 'no_spread');
  const n = T.compareCorrelations({ j: y1, k: x2, h: y2, m: x1 });
  assert.equal(n.ok, false); assert.equal(n.reason, 'no_spread');
});

// item 3. Zou (2007) MOVER with the sign of z kept; R base arithmetic, r1 .5, r2 .2, n 20 each, one-sided (greater):
// level 0.30 L = 0.4532548288, 0.50 L = 0.3, 0.70 L = 0.1441526327, 0.95 L = -0.1872686104.
test('item 3: independent one-sided Zou lower bound keeps the sign of z (R)', () => {
  const ref = { 0.3: 0.4532548288, 0.5: 0.3, 0.7: 0.1441526327, 0.95: -0.1872686104 };
  for (const [level, L] of Object.entries(ref)) {
    const r = T.compareCorrelations({ r1: 0.5, n1: 20, r2: 0.2, n2: 20 }, { alternative: 'greater', level: +level });
    assert.equal(r.ok, true); near(r.ci[0], L, 1e-9, `level ${level}`); assert.equal(r.ci[1], 2);
  }
  // mirrored: the upper bound for 'less' on the swapped pair is minus the lower bound above
  const m = T.compareCorrelations({ r1: 0.2, n1: 20, r2: 0.5, n2: 20 }, { alternative: 'less', level: 0.3 });
  near(m.ci[1], -0.4532548288, 1e-9); assert.equal(m.ci[0], -2);
});
// For the two dependent kinds no R value was stored. A rule that always holds is used instead: the z quantile at a
// one-sided level p is minus the one at 1 - p, so the lower bound at level 0.3 is the upper bound at level 0.7
// (which was already right, level above 0.5), and a lower bound at a level below 0.5 lies above the estimate.
test('item 3: dependent kinds, lower bound at level 0.3 equals the upper bound at level 0.7', () => {
  const inputs = [{ r12: 0.5, r13: 0.2, r23: 0.3, n: 20 }, { r12: 0.5, r34: 0.2, r13: 0.3, r14: 0.2, r23: 0.2, r24: 0.3, n: 20 },
    { r1: 0.5, n1: 20, r2: 0.2, n2: 20 }];
  for (const input of inputs) for (const p of [0.3, 0.1, 0.45]) {
    const lo = T.compareCorrelations(input, { alternative: 'greater', level: p });
    const hi = T.compareCorrelations(input, { alternative: 'less', level: 1 - p });
    assert.equal(lo.ok, true); assert.equal(hi.ok, true);
    near(lo.ci[0], hi.ci[1], 1e-12, `level ${p}`);
    assert.ok(lo.ci[0] > lo.difference, `lower bound at level ${p} must lie above the estimate`);
    const up = T.compareCorrelations(input, { alternative: 'less', level: p });
    const dn = T.compareCorrelations(input, { alternative: 'greater', level: 1 - p });
    near(up.ci[1], dn.ci[0], 1e-12); assert.ok(up.ci[1] < up.difference);
  }
});
