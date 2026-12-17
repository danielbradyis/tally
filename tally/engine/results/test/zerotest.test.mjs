// Unit tests for the shared rounding-noise guard (zerotest.mjs), 9 Dec 2026: the relative rules and the magnitude floor.
import test from 'node:test';
import assert from 'node:assert/strict';
import { isConstant, ssIsZero, rssIsZero, sumSquares, ROUND_FLOOR } from '../zerotest.mjs';

test('zerotest: isConstant and ssIsZero', () => {
  assert.equal(isConstant([0.1, 0.1, 0.1]), true); assert.equal(isConstant([0.1, 0.2]), false);
  const a = [0.1 + 0.2, 0.3, 0.3]; const m = (a[0] + a[1] + a[2]) / 3; let ss = 0; for (const v of a) ss += (v - m) ** 2;
  assert.equal(ssIsZero(ss, a), true);
  assert.equal(ssIsZero(2, [1, 2, 3]), false);
});

test('zerotest: rssIsZero relative rule unchanged with two arguments', () => {
  assert.equal(rssIsZero(1e-25, 1), true); assert.equal(rssIsZero(1e-19, 1), false); assert.equal(rssIsZero(0, 0), true); assert.equal(rssIsZero(NaN, 1), true);
});

test('zerotest: magnitude floor scales with the sum of squared values', () => {
  assert.equal(ROUND_FLOOR, 1e6 * Number.EPSILON ** 2);
  assert.equal(sumSquares([1, -2, 3]), 14);
  // y near 1e6 with a spread of 0.03: tss about 2e-3, so 1e-20 x tss is 2e-23, below the rounding of storage (about 1e-20 per value)
  const y = Array.from({ length: 30 }, (_, i) => 1e6 + 0.001 * (i + 1)), q = sumSquares(y);
  assert.equal(rssIsZero(3e-19, 2.2e-3), false);
  assert.equal(rssIsZero(3e-19, 2.2e-3, q), true);
  // real noise of SD 1e-3 on the same mean is far above the floor
  assert.equal(rssIsZero(3e-5, 2.2e-3, q), false);
  // the floor never lowers the relative line
  assert.equal(rssIsZero(1e-25, 1, 0), true);
  assert.equal(rssIsZero(1e-12, 1, 1), false);
  assert.equal(rssIsZero(1e-26, 1, 1), true);
});
