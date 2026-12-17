// Faults confirmed against R in docs/jobs/engine-review-2026-11-29/verify-out-edge6 (f18-22-ranks; re-checked in
// verify-out-recheck2) and fixed in job engine-fix-3b. R values: quade.test, cor.test(method = "kendall", exact = TRUE),
// PMCMRplus frdAllPairsConoverTest, as recorded in that folder's REPORT.md and .R.out files.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { load, signSumDist } from '../index.mjs';
import { seasonalKendall } from '../seasonal.mjs';

const R = await load();
test('blocks.mjs quade with identical rankings in every block: F NaN, exact P (1/k!)^(b-1) (quade.test: 0.027778)', () => {
  const q = R.quade([[1, 2, 3], [2, 3, 4], [3, 4, 5]]);
  assert.ok(Number.isNaN(q.F)); assert.ok(Math.abs(q.p - 0.027777777777777776) < 1e-15); // was F Infinity, p 0
  const c = R.quade([[1, 1, 1], [2, 2, 2], [3, 3, 3]]); assert.ok(Number.isNaN(c.F) && Number.isNaN(c.p));
});
test('assoc.mjs exact Kendall P in the far tail is positive (cor.test: 1.28939e-25 at n 25, monotone)', () => {
  const x = Array.from({ length: 25 }, (_, i) => i + 1);
  for (const y of [x, x.slice().reverse()]) { const p = R.kendallTauB(x, y).test.p; assert.ok(Math.abs(p / 1.28939e-25 - 1) < 1e-5, 'p ' + p); } // was -5.7566e-18
  assert.ok(Math.abs(R.mannKendall(x).p / 1.28939e-25 - 1) < 1e-5);
});
test('core.mjs signSumDist with a zero score sums to 1 (0.25 x 4)', () => {
  assert.deepEqual(Array.from(signSumDist([0, 1, 2]).p), [0.25, 0.25, 0.25, 0.25]); // was 0.125 x 4
});
test('seasonal.mjs: V = 0 by cancelling covariances is not called no_variation', () => {
  const r = seasonalKendall([1, 3, 2, 2, 3, 1], { period: 2, dependence: true });
  assert.equal(r.varS, 0); assert.equal(r.note, 'variance_zero_covariances_cancel');
  assert.equal(seasonalKendall([1, 2, 1, 2, 1, 2], { period: 2 }).note, 'no_variation');
});
test('blocks.mjs friedmanPosthoc conover with identical rankings: statistic -Infinity, P 0 (PMCMRplus)', () => {
  for (const o of [{ method: 'conover', adjust: 'holm' }, { method: 'conover' }]) for (const p of R.friedmanPosthoc([[1, 2, 3], [1, 2, 3], [1, 2, 3]], o).pairs) {
    assert.equal(p.statistic, -Infinity); assert.equal(p.p, 0); // was NaN, NaN
  }
});
