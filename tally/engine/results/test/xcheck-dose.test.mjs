// Cross-check: doseResponse (results/models.mjs) LL4 fit, EDp, its Gauss-Newton SE and profile interval, and the
// LL3 (floor 0) sensitivity EDp interval, against refits written out in base R (xcheck_dose.R; stored output
// xcheck-dose.json; drc is not in Ubuntu's archive). Simulated data.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load } from '../results.mjs';

const REF = JSON.parse(readFileSync(new URL('./xcheck-dose.json', import.meta.url)));
const R = await load();
const near = (got, want, rel, what) => assert.ok(Math.abs(got - want) <= rel * Math.max(1e-300, Math.abs(want)), `${what}: ${got} vs ${want}`);

// A profile limit is { state, value }; R gives null where the RSS stays under the cutoff to 1000 times the estimate.
const lim = (got, want, what) => (want == null ? assert.equal(got.state, 'open', what) : (assert.equal(got.state, 'value', what), near(got.value, want, 1e-6, what)));

for (const c of REF.cases) {
  test(`doseResponse ${c.id}: LL4 estimates, ED${c.p}, Gauss-Newton SE and profile interval as the R refit`, () => {
    const r = R.doseResponse({ dose: c.data.dose, y: c.data.y, block: c.data.block }, { ed: c.p });
    assert.ok(r.ok, r.reason);
    const e = r.curve.estimates, w = c.ll4.estimates;
    for (const k of ['b', 'c', 'd']) near(e[k], w[k], 1e-6, k);
    near(r.effect.estimate, c.ll4.ed, 1e-6, 'ED'); near(r.curve.rss, c.ll4.rss, 1e-9, 'rss');
    near(r.effect.wald.se, c.ll4.se, 1e-5, 'Gauss-Newton SE');
    lim(r.effect.ci[0], c.ll4.ci[0], 'profile lo'); lim(r.effect.ci[1], c.ll4.ci[1], 'profile hi');
    if (c.ll3 && c.ll3.ci) {
      const s = r.sensitivity.result; assert.ok(s, 'LL3 fitted');
      near(s.ed.estimate, c.ll3.ed, 1e-6, 'LL3 ED'); lim(s.ed.ci[0], c.ll3.ci[0], 'LL3 lo'); lim(s.ed.ci[1], c.ll3.ci[1], 'LL3 hi');
    }
  });
}
