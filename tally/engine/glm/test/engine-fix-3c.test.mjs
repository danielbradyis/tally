// Job engine-fix-3c: rows left open by engine-fix-3b (docs/jobs/engine-fix-3b/LOG.md), found in
// docs/jobs/engine-review-2026-11-29/verify-out-edge3 (glm1.mjs, glm2.mjs). R 4.3.3, sandwich, statmod.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { createGlm } from '../glm.mjs';

const la = await loadLinalg(readFileSync(new URL('../../linalg/pkg/tally_linalg.wasm', import.meta.url))), dist = await loadDist(), glm = createGlm({ la, dist });
const near = (got, want, label, rel = 1e-6) => assert.ok(Math.abs(got - want) <= rel * Math.max(1, Math.abs(want)), `${label}: got ${got}, R ${want}`);

test('glm.mjs cloglog with a fitted mean of exactly 1: Pearson, robust and quasi results as R (glm binomial("cloglog"); vcovHC HC0; quasibinomial)', () => {
  const cl = { x: [-2, -1, 0, 1, 2, 12], n: [20, 20, 20, 20, 20, 20], d: [1, 3, 9, 16, 20, 20] };
  const f = glm.fit({ response: 'd', trials: 'n', terms: ['x'], family: 'binomial', link: 'cloglog' }, cl);
  near(f.coefficients[0], -0.6091360287, 'intercept', 1e-7); near(f.coefficients[1], 1.164044809, 'slope', 1e-7);
  near(f.pearsonChi2, 0.2442824299, 'Pearson', 1e-6); // was NaN
  const hc = glm.robust(f, { type: 'HC0' }).cov; near(hc[0][0], 0.002079238876, 'HC0 intercept', 1e-5); near(hc[1][1], 0.001622061037, 'HC0 slope', 1e-5); // were NaN
  const q = glm.fit({ response: 'd', trials: 'n', terms: ['x'], family: 'binomial', link: 'cloglog', dispersion: 'estimate' }, cl);
  near(q.dispersion, 0.06107073793, 'quasi dispersion', 1e-6); near(q.se[0], 0.05226147842, 'quasi se', 1e-5); near(q.se[1], 0.05047077581, 'quasi se slope', 1e-5); // were NaN
});
test('glm.mjs: the planned Firth step with an estimated dispersion on separated data is a refusal, not a throw', () => {
  const m = { response: 'y', terms: ['x'], family: 'binomial', dispersion: 'estimate', onSeparation: 'firth' };
  const r = glm.fit(m, { y: [0, 0, 0, 1, 1, 1], x: [1, 2, 3, 4, 5, 6] }); // threw "an estimated dispersion cannot be combined with Firth ..."
  assert.equal(r.ok, false); assert.equal(r.reason, 'separation'); assert.equal(r.fallback, 'not-available-with-estimated-dispersion');
  assert.equal(glm.fit(m, { y: [0, 1, 0, 1, 1, 0], x: [1, 2, 3, 4, 5, 6] }).ok, true);
  assert.throws(() => glm.fit({ ...m, firth: true }, { y: [0, 1, 0, 1, 1, 0], x: [1, 2, 3, 4, 5, 6] }), /estimated dispersion/); // asked for outright: still a caller error
});
test('glm.mjs binomial without an intercept and an outcome that is all 0: fitted as R (glm(y ~ x - 1, binomial): 0, SE 0.632455532, deviance 5.545177444)', () => {
  const r = glm.fit({ response: 'y', terms: ['x'], intercept: false, family: 'binomial' }, { y: [0, 0, 0, 0], x: [-1, 1, -2, 2] }); // was refused 'outcome-constant'
  assert.equal(r.ok, true, r.reason); assert.ok(Math.abs(r.coefficients[0]) < 1e-12); near(r.se[0], 0.632455532, 'se', 1e-8); near(r.deviance, 5.545177444, 'deviance', 1e-9);
  assert.equal(glm.fit({ response: 'y', terms: ['x'], family: 'binomial' }, { y: [0, 0, 0, 0], x: [-1, 1, -2, 2] }).reason, 'outcome-constant'); // with an intercept: still refused
  assert.equal(glm.fit({ response: 'y', terms: ['x'], intercept: false, family: 'binomial' }, { y: [0, 0, 0, 0], x: [1, 1, 2, 2] }).ok, false); // all on one side: no finite estimate
});
test('tweedie.mjs: a converged fit whose means span 12 orders of magnitude is not "estimate-at-boundary" (statmod tweedie(var.power = 1.5, link.power = 0): -3.472941629, 3.4835463)', async () => {
  const { createTweedie } = await import('../tweedie.mjs'); const tw = createTweedie({ la, dist });
  const f = tw.fit({ response: 'y', terms: ['x'], power: 1.5 }, { y: [0, 3, 50, 2e3, 6e4, 1.5e6, 5e7, 1e9, 4e10], x: [0, 1, 2, 3, 4, 5, 6, 7, 8] }); // was refused
  assert.equal(f.ok, true, f.reason); near(f.coefficients[0], -3.472941629, 'intercept', 1e-6); near(f.coefficients[1], 3.4835463, 'slope', 1e-6); // R stops at its default epsilon 1e-8
  near(f.se[0], 0.5377140432, 'se intercept', 1e-5); near(f.se[1], 0.06890156428, 'se slope', 1e-5);
  // a group whose responses are all 0 still has no finite estimate
  const g = tw.fit({ response: 'y', terms: ['g'], power: 1.5, factors: { g: true } }, { y: [0, 0, 0, 0, 2, 3, 5, 4], g: ['a', 'a', 'a', 'a', 'b', 'b', 'b', 'b'] });
  assert.equal(g.ok, false); assert.equal(g.reason, 'estimate-at-boundary');
});
