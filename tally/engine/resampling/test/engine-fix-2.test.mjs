// Faults confirmed in R by docs/jobs/engine-review-2026-11-29/verify-out/REPORT.md (rows 8 and 9).
// Reference: the direct integral of the Bayes factor's definition in R 4.3.3 (checks/bfdaprior-outward-regionsAt.R;
// BayesFactor 0.9.12.4.7 agrees at t = 2 and -2 but is unstable at large |t|).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadDist } from '../../lm/boost-dist.mjs';
import { load } from '../../distributions/module/tally_dist.mjs';
import { regionsAt, exactFixedN, simulate } from '../bfdaprior.mjs';

const dist = await loadDist(), B = await load();
const prior = { family: 'cauchy', location: 0, scale: Math.SQRT2 / 2, side: 'positive' };
const design = { prior, boundaryBF10: 10, boundaryBF01: 30, nMin: 30, nMax: 30, step: 5, ratio: 1, rscale: Math.SQRT1_2 };
const near = (got, want, tol, label) => assert.ok(Math.abs(got - want) <= tol, `${label}: got ${got}, R ${want}`);

test('row 8: one-sided prior, the H0 region ends where BF01 crosses its boundary (t = -15.34895), not at +Infinity', () => {
  const reg = regionsAt(30, 30, design);
  assert.equal(reg.h0[0], -Infinity);
  near(reg.h0[1], -15.34895, 1e-4, 'H0 cut-off');
  const ex = exactFixedN(design, 0, B);
  near(ex.h1Evidence, 0.0045921, 1e-6, 'P(H1)');
  assert.ok(ex.h0Evidence >= 0 && ex.h0Evidence < 1e-15, 'P(H0) about 2.2e-22: got ' + ex.h0Evidence);
  near(ex.inconclusive, 0.99541, 1e-5, 'inconclusive');
  const sim = simulate(design, { effect: 0, nsim: 2000, seed: 1, dist });
  assert.equal(sim.h0Evidence, 0);
  assert.ok(sim.inconclusive.rate > 0.98, 'inconclusive rate: ' + sim.inconclusive.rate);
});

test('row 9: one-sided prior, maxBF01 is the finite limit of BF01 (33.32527), not Infinity', () => {
  near(regionsAt(30, 30, design).maxBF01, 33.32527, 1e-4, 'maxBF01');
});

test('row 8: a boundary above the limit of BF01 leaves no H0 region', () => {
  assert.equal(regionsAt(30, 30, { ...design, boundaryBF01: 40 }).h0, null);
});
