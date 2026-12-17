// Step 0 of partly-b8-survival (STATS-LIST 24.4): the existing discrete-time part, ic.ph in interval.mjs
// on a common grid (`grid: true`), against statsmodels GLM Binomial(cloglog) on person-period data with one
// intercept per period (discrete-sm.json, made by tally/docs/jobs/partly-b8-survival/make-discrete-refs.py).
// ic.ph reports observed-information SEs; statsmodels' own observed Hessian is the reference for those.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { createInterval } from '../interval.mjs';

const ref = JSON.parse(readFileSync(new URL('./discrete-sm.json', import.meta.url), 'utf8'));
const ic = createInterval({ dist: await loadDist() });
const near = (what, got, want, rel) => assert.ok(Math.abs(got - want) <= rel * Math.max(1, Math.abs(want)), `${what}: ${got} vs ${want}`);

for (const id of ['ties.cloglog.dummies.x+g', 'fly.cloglog.dummies.B+C']) {
  test(`S0 ic.ph on a grid equals the discrete-time cloglog GLM: ${id}`, () => {
    const c = ref.cases.find((k) => k.id === id), d = ref.data[c.set];
    // subject form -> intervals: an event in period t is (t-1, t]; censored after period t is (t, Infinity)
    const left = d.time.map((t, i) => (d.event[i] ? t - 1 : t)), right = d.time.map((t, i) => (d.event[i] ? t : Infinity));
    const f = ic.ph({ left, right, x: d.x });
    assert.equal(f.ok, true, f.reason);
    assert.equal(f.grid, true);
    c.coef.forEach((k, r) => {
      assert.equal(f.coefficients[r].term, k.term);
      near(`coef ${k.term}`, f.coefficients[r].coef, k.coef, 1e-6);
      near(`observed SE ${k.term}`, f.coefficients[r].se, k.seObserved, 1e-5);
    });
    near('logLik', f.logLik, c.logLik, 1e-8);
  });
}
