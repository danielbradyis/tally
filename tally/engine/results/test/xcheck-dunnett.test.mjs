// Cross-check: twoWay (results/models.mjs) Dunnett simultaneous intervals, critical values and adjusted P against
// R lm + emmeans with the multivariate t from mvtnorm at abseps 1e-6, and multcomp::glht's
// single-step P as a second route. Numbers from xcheck_dunnett.R, stored in xcheck-dunnett.json (simulated data).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load } from '../results.mjs';

const REF = JSON.parse(readFileSync(new URL('./xcheck-dunnett.json', import.meta.url)));
const R = await load();
const near = (got, want, rel, what) => assert.ok(Math.abs(got - want) <= rel * Math.max(1, Math.abs(want)), `${what}: ${got} vs ${want}`);

for (const c of REF.cases) {
  test(`twoWay Dunnett, ${c.id}: estimate, SE, critical value, simultaneous interval and adjusted P as R`, () => {
    const d = c.data, r = R.twoWay({ y: d.y, g: d.g, s: d.s, b: d.b }, { response: 'y', factor: 'g', by: 's', block: 'b', control: c.control, eachLevel: c.eachLevel, log: c.log });
    assert.ok(r.ok, r.reason);
    assert.equal(r.effect.contrasts.length, c.rows.length, 'number of contrasts');
    const tf = c.log ? Math.log : v => v;
    for (const w of c.rows) {
      const [lev] = w.contrast.split(' - '), e = r.effect.contrasts.find(x => x.of[0] === lev && (w.at == null || x.at.s === w.at));
      assert.ok(e, 'row ' + w.contrast + ' ' + w.at);
      const k = `${w.contrast} ${w.at ?? ''}`;
      near(tf(e.estimate), w.estimate, 1e-9, k + ' estimate'); near(e.se, w.se, 1e-9, k + ' se'); assert.equal(e.df, w.df);
      near(e.critical, w.critical, 2e-5, k + ' critical');   // R: Monte Carlo at abseps 1e-6, so about 1e-5 in the quantile
      near(tf(e.simultaneousCi[0]), w.lower, 2e-5, k + ' lower'); near(tf(e.simultaneousCi[1]), w.upper, 2e-5, k + ' upper');
      near(e.pDunnett, w.pDunnett, 3e-6, k + ' P Dunnett');
      near(e.pDunnett, w.pMultcomp, 1e-3, k + ' P multcomp (default precision)');
    }
  });
}
