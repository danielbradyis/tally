// Shared gamma frailty (frailty.mjs) against R survival 3.5.8 (R 4.3.3): coxph(Surv(time, status) ~
// ... + frailty(cluster, distribution = 'gamma')) with Efron and Breslow ties, for two simulated data
// sets made from fixed seeds and stored by test/frailty-r.R (our own data): one shaped like R
// survival's kidney table (38 clusters of 2; kidney itself has no licence on the allowed list, AGENTS.md
// rule 3, so it is neither stored nor fetched) and one of 40 clusters of 5. R's numbers and the data
// are in test/frailty-r.json; regenerate with `Rscript test/frailty-r.R` (from tally/engine/survival).
// R was run with a tight theta tolerance (frailty eps 1e-10, coxph eps 1e-12) so the comparisons test
// the engine, not R's stopping rule; R's default tolerance (eps 1e-5) is checked separately.
// Run: npm test (from tally/engine/survival).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { createFrailty } from '../frailty.mjs';

const here = (p) => new URL(p, import.meta.url);
const json = (p) => JSON.parse(readFileSync(here(p), 'utf8'));
const la = await loadLinalg(readFileSync(here('../../linalg/pkg/tally_linalg.wasm')));
const fr = createFrailty({ la, dist: await loadDist() });
const close = (got, want, rel, abs = 0) => Number.isFinite(got) && Math.abs(got - want) <= abs + rel * Math.abs(want);
const near = (label, got, want, rel, abs) => assert.ok(close(got, want, rel, abs), `${label}: got ${got}, expected ${want} (rel ${rel}, abs ${abs ?? 0})`);

const R = json('frailty-r.json');
const kd = R.kidlike.data, kidlike = { time: kd.time, event: kd.event, cluster: kd.cluster, x: { age: kd.age, sexmale: kd.sexmale } };
const sd = R.sim.data, sim = { time: sd.time, event: sd.event, cluster: sd.cluster, x: { trt: sd.trt, z: sd.z } };

// Observed (19 November 2026): theta rel <= 6e-7, coefficients abs <= 7e-6 (kidney-shaped Efron; 7e-8
// elsewhere), IL rel <= 1e-11, SEs rel <= 1e-5, log frailties abs <= 6e-5. The tolerances below leave a margin over these.
function compare(name, f, r, G) {
  assert.equal(f.ok, true); assert.equal(f.boundary, false); assert.deepEqual(f.warnings, []); assert.equal(f.G, G);
  near(name + ' theta', f.theta, r.theta, 1e-5);
  r.coefficients.forEach((b, a) => near(name + ' coef ' + a, f.coefficients[a], b, 1e-5, 1e-6));
  near(name + ' integrated (I-) likelihood', f.logLikIntegrated, r.logLikIntegrated, 1e-9);
  near(name + ' Cox log partial likelihood', f.logLikCox, r.logLikCox, 1e-12);
  // R's loglik[2] is the partial likelihood at the penalised fit without the penalty; the engine's
  // logLikPenalised includes it (R's fit$penalty)
  near(name + ' penalised log-likelihood', f.logLikPenalised, r.logLikPartial - r.penalty, 1e-5);
  // the engine's test is 2 (IL - Cox) on the chi-squared mixture; R prints a different LR test
  // (penalised likelihood on the frailty degrees of freedom), so the statistic is built from R's parts
  near(name + ' 2 (IL - Cox)', f.test.statistic, 2 * (r.logLikIntegrated - r.logLikCox), 0, 1e-7);
  near(name + ' mixture p', f.test.p, 0.5 * (1 - chi1cdf(2 * (r.logLikIntegrated - r.logLikCox))), 1e-6);
  r.seFull.forEach((s, a) => near(name + ' se (full information) ' + a, f.se[a], s, 2e-5));
  r.se.forEach((s, a) => near(name + ' seSparse (R default printed se) ' + a, f.seSparse[a], s, 2e-5));
  r.se2Full.forEach((s, a) => near(name + ' se2 (R sparse = FALSE) ' + a, f.se2[a], s, 2e-5));
  r.se2.forEach((s, a) => near(name + ' se2Sparse (R default printed se2) ' + a, f.se2Sparse[a], s, 2e-5));
  r.frailty.forEach((w, g) => near(name + ' log frailty ' + g, f.frailty[g], w, 0, 2e-4));
  // R at its default theta tolerance stops within about 7e-5 (relative) of the tight value
  near(name + ' theta vs R default tolerance', f.theta, r.thetaDefault, 3e-4);
}
// P(chi2_1 <= x) = erf(sqrt(x / 2)), erf by its Taylor series (x here is below 20)
function chi1cdf(x) {
  const z = Math.sqrt(x / 2); let term = z, sum = z;
  for (let n = 1; n < 200; n++) { term *= -z * z / n; sum += term / (2 * n + 1); }
  return 2 / Math.sqrt(Math.PI) * sum;
}

for (const ties of ['efron', 'breslow']) {
  test(`kidney-shaped simulated set (38 clusters of 2, variance 1, 49 of 76 events, tied days), ${ties}: R coxph frailty gamma`, () =>
    compare('kidlike ' + ties, fr.fit(kidlike, { ties }), R.kidlike.fits[ties], 38));
  test(`simulated (40 clusters of 5, variance 0.5, tied days), ${ties}: R coxph frailty gamma`, () =>
    compare('sim ' + ties, fr.fit(sim, { ties }), R.sim.fits[ties], 40));
}

test('Efron and Breslow give different R references (the ties option reaches both fits)', () => {
  assert.ok(Math.abs(R.sim.fits.efron.theta - R.sim.fits.breslow.theta) > 0.05);
  const e = fr.fit(sim, { ties: 'efron' }), b = fr.fit(sim, { ties: 'breslow' });
  assert.ok(!close(e.theta, R.sim.fits.breslow.theta, 1e-3)); assert.ok(!close(b.theta, R.sim.fits.efron.theta, 1e-3));
});
