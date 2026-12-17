// engine-fix-1 job I (items 14 and 15 of tally/docs/jobs/engine-confirm-1/CONFIRM.md). Permanent tests, written before the fix.
import test from 'node:test';
import assert from 'node:assert/strict';
import { ellipseLimits } from '../cosinor.mjs';
import { circularMean } from '../circular.mjs';
const near = (got, want, tol, what) => assert.ok(typeof got === 'number' && Math.abs(got - want) <= tol, `${what}: got ${got}, want ${want}`);

// item 14. With S the identity and c = 0.25 the region is a circle of radius 0.5 round (b1, b2); for |b| = 1 the
// nearest and farthest points from the origin are at 0.5 and 1.5 (geometry; R base in item14-16.R.out.txt: 0.5 1.5).
// At b2 = -1e-16 the farthest point sits at an angle just below 2 pi, between the last grid point (the double 2 pi is
// 2.4e-16 short of 2 pi) and 0: it was missed and both limits came out 0.5.
test('item 14: ellipseLimits with the far point at angle 0: limits 0.5 and 1.5 (geometry, R)', () => {
  for (const g of [-1e-16, -1e-17, -3e-17, -2e-16, -1e-300, 0, 1e-300, 1e-17, 1e-16, -1e-10, 1e-10]) {
    const r = ellipseLimits(1, g, 1, 0, 1, 0.25, 24);
    assert.ok(r, 'b2 = ' + g);
    near(r.amplitudeLower, 0.5, 1e-12, 'lower, b2 = ' + g);
    near(r.amplitudeUpper, 1.5, 1e-12, 'upper, b2 = ' + g);
  }
});
test('item 14: a circle round a point at any angle has limits |b| - r and |b| + r (rotation changes nothing)', () => {
  for (let k = 0; k < 720; k++) {
    const phi = (2 * Math.PI * k) / 720;
    for (const eps of [0, 1e-16, -1e-16]) {
      const r = ellipseLimits(Math.cos(phi + eps), Math.sin(phi + eps), 1, 0, 1, 0.25, 24);
      assert.ok(r, 'angle step ' + k);
      near(r.amplitudeLower, 0.5, 1e-12, 'lower at step ' + k); near(r.amplitudeUpper, 1.5, 1e-12, 'upper at step ' + k);
    }
  }
  // mirrored far point (b1 negative): the near point is then at angle 0
  for (const g of [-1e-16, 0, 1e-16]) { const r = ellipseLimits(-1, g, 1, 0, 1, 0.25, 24); near(r.amplitudeLower, 0.5, 1e-12, 'lower'); near(r.amplitudeUpper, 1.5, 1e-12, 'upper'); }
});

// item 15. Times 0 and 1 h of 24 with equal weights: mean 0.5 h, R = cos(pi / 24) = 0.9914448613738104 (R base).
// R's `circular` 0.5.0 gives NA at weights of 1e308 (the sum is Inf) and 0.5 at weights of 1, so the expected value at
// 1e308 is NOT a package's output: it follows from a rule that always holds. C = sum(w cos) / sum(w) and
// S = sum(w sin) / sum(w) are unchanged when every weight is multiplied by the same positive number, so the answer
// for weights (k, k) is the answer for weights (1, 1) at every k.
test('item 15: weights of 1e308 each give the same mean and R as weights of 1 each (0.5 h, R 0.9914448613738104)', () => {
  for (const k of [1, 1e300, 1e308, 8e307, 1e-300, 1e-320, 5e-324]) {
    const r = circularMean([0, 1], { period: 24, weights: [k, k] });
    near(r.mean, 0.5, 1e-12, 'mean at weights ' + k);
    near(r.resultantLength, 0.9914448613738104, 1e-12, 'R at weights ' + k);
    assert.ok(!r.warnings.includes('resultant_length_zero_mean_not_defined'));
    for (const key of ['C', 'S', 'mean', 'meanRadians', 'resultantLength']) assert.ok(Number.isFinite(r[key]), key + ' at weights ' + k);
    assert.equal(r.sumWeights, k + k); // the plain sum, as before (Infinity at 1e308: the results front door refuses that result)
  }
  assert.equal(circularMean([0, 1], { period: 24, weights: [1, 1] }).sumWeights, 2);
  assert.equal(circularMean([0, 1], { period: 24, weights: [1e300, 1e300] }).sumWeights, 2e300);
});
// unequal weights 3, 1, 2 at 1, 5 and 22 h: R base arithmetic gives mean 0.5756587802353629 h, R 0.8241157752037513
test('item 15: unequal weights times any common size give the same answer (R base: 0.575659 h, R 0.824116)', () => {
  for (const k of [1, 5e307, 1e-310, 1e-322]) {
    const r = circularMean([1, 5, 22], { period: 24, weights: [3 * k, 1 * k, 2 * k] });
    near(r.mean, 0.5756587802353629, 1e-9, 'mean at scale ' + k);
    near(r.resultantLength, 0.8241157752037513, 1e-9, 'R at scale ' + k);
  }
});
test('item 15: refusals stand: all-zero weights and a negative weight', () => {
  assert.throws(() => circularMean([0, 1], { period: 24, weights: [0, 0] }), e => e.code === 'weights_all_zero');
  assert.throws(() => circularMean([0, 1], { period: 24, weights: [1, -1] }), e => e.code === 'negative_weight');
});
