// Job engine-fix-3c: rows left open by engine-fix-3b (docs/jobs/engine-fix-3b/LOG.md). R 4.3.3; each test names its R call.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pelt } from '../pelt.mjs';

const json = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8'));
const near = (got, want, label, rel = 1e-6) => assert.ok(Math.abs(got - want) <= rel * Math.max(1, Math.abs(want)), `${label}: got ${got}, R ${want}`);

test('pelt.mjs: a step of 1 under noise of SD 1e-9 has one change, at 50 (R optimal partitioning with the cost summed per segment; f23-pelt.R)', () => {
  const d = json('engine-fix-3c-pelt.json'); // set.seed(1); c(rep(0, 50), rep(1, 50)) + rnorm(100, sd = 1e-9)
  assert.deepEqual(pelt(d.y, { sigma: 1e-9 }).changePoints, [50]); // was 16 change points: the cost was a difference of prefix sums near 1e19
  assert.deepEqual(pelt(d.y).changePoints, [50]); // was 4
  const cost = pelt(d.y, { sigma: 1e-9 }).cost; // R: F[n + 1] of the same recursion
  near(cost, 89.0726657130, 'penalised cost', 1e-6);
  // the same series on a large level
  assert.deepEqual(pelt(d.y.map((v) => v * 1e9 + 1e9), { sigma: 1 }).changePoints, [50]);
});

test('tables.mjs mantelHaenszel exact part with a far-out table: estimate and limits as fisher.test, not an overflowed root', async () => {
  const { load } = await import('../index.mjs'); const R = await load();
  // R, the same conditional likelihood (dhyper(log = TRUE)) with uniroot(tol = 1e-14): OR 357.5961233, CI 237.0975987 to 551.1232077.
  // fisher.test(matrix(c(950, 50, 50, 950), 2)) prints 357.8135, 235.4917 to 544.1156, p 0: its uniroot runs at the default
  // tolerance (1.2e-4, for the limits on 1 / psi), so it agrees to 0.1 % and 2 % only.
  const one = R.mantelHaenszel([[[950, 50], [50, 950]]]).exact; // was 1.142e26 with limits 1.142e26, 1.142e26
  near(one.oddsRatio, 357.5961233, 'OR', 1e-8); near(one.ci[0], 237.0975987, 'lower', 1e-8); near(one.ci[1], 551.1232077, 'upper', 1e-8);
  near(one.oddsRatio, 357.8135233, 'OR, fisher.test', 1e-3); near(one.ci[0], 235.4916574, 'lower, fisher.test', 2e-2); near(one.ci[1], 544.1155518, 'upper, fisher.test', 2e-2);
  assert.equal(one.p, 0); assert.equal(one.pGreater, 0); near(one.pLess, 1, 'pLess', 1e-12);
  // ten strata 95/5/5/95 (mantelhaen.test(exact = TRUE) stops: "f() values at end points not of opposite sign"); reference: the
  // conditional distribution convolved in logs in R (dhyper(log = TRUE), log-sum-exp) and uniroot on log psi
  const ten = R.mantelHaenszel(Array.from({ length: 10 }, () => [[95, 5], [5, 95]])).exact; // was 1.142e26
  near(ten.oddsRatio, 328.3425345, 'ten OR', 1e-8); near(ten.ci[0], 219.6829948, 'ten lower', 1e-8); near(ten.ci[1], 500.8837632, 'ten upper', 1e-8);
  // an ordinary table is unchanged: mantelhaen.test(array(c(12,5,4,14, 9,6,3,11), c(2,2,2)), exact = TRUE)
  const small = R.mantelHaenszel([[[12, 4], [5, 14]], [[9, 3], [6, 11]]]).exact;
  near(small.oddsRatio, 6.478764892, 'small OR', 1e-4); near(small.ci[0], 1.97483082, 'small lower', 1e-3); near(small.ci[1], 23.81458872, 'small upper', 1e-3); // R's uniroot at its default tolerance
  near(small.p, 0.0005305296205508, 'small p', 1e-9);
});

test('trend.mjs hodgesLehmann, normal path: the median of the Walsh averages, inside the step where R wilcox.test(conf.int = TRUE) stops', async () => {
  const { load } = await import('../index.mjs'); const R = await load();
  const h = R.hodgesLehmann([1, 1, 2, 5]); // R: 1.707792 (uniroot on a step function; any d in 1.5 to 2 is a root)
  assert.equal(h.method, 'normal'); assert.equal(h.estimate, 1.75); assert.ok(1.5 < 1.707792 && 1.707792 < 2 && 1.5 < h.estimate && h.estimate < 2);
});
