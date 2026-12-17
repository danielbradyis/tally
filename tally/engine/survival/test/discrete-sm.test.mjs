// discrete.mjs fit (STATS-LIST 24.4) against statsmodels 0.15 GLM Binomial (logit, cloglog) on the
// person-period rows (discrete-sm.json, make-discrete-refs.py): coefficients, expected-information SE,
// log-likelihood, LR test, hazards and survival with intervals at x = 0. Sets: ties (80 subjects, 6
// periods, many events per period), heavy (150 subjects, 85% censored, two periods with no event), tv
// (long form, a time-varying covariate, late entry), B (54 subjects, no event in periods 2, 5, 6), fly (refs-interval.json, also R glm).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { createDiscrete } from '../discrete.mjs';

const ref = JSON.parse(readFileSync(new URL('./discrete-sm.json', import.meta.url), 'utf8'));
const Rint = JSON.parse(readFileSync(new URL('../../../docs/research/2026-11-16 R reference values/refs-interval.json', import.meta.url), 'utf8'));
const dt = createDiscrete({ dist: await loadDist() });
const near = (what, got, want, rel) => assert.ok(Math.abs(got - want) <= rel * Math.max(1, Math.abs(want)), `${what}: ${got} vs ${want}`);
const asInput = (d) => (d.long ? { id: d.long.id, period: d.long.period, event: d.long.event, x: { z: d.long.z, x: d.long.x } } : d);
const pick = (d, covs) => { const o = { ...d, x: Object.fromEntries(covs.map((k) => [k, d.x[k]])) }; if (!covs.length) delete o.x; return o; };

for (const c of ref.cases) {
  test(`fit ${c.id} against statsmodels GLM`, () => {
    const f = dt.fit(pick(asInput(ref.data[c.set]), c.covariates), { link: c.link, time: c.time });
    assert.equal(f.ok, true, f.reason);
    assert.equal(f.rowsFitted, c.rows);
    near('logLik', f.logLik, c.logLik, 1e-9);
    near('logLik0', f.logLik0, c.logLik0, 1e-9);
    // AIC counts every period dummy, boundary ones too (statsmodels and R glm on the full design; review F1)
    assert.equal(f.parameters, c.k, 'parameters as statsmodels k');
    near('AIC', f.aic, c.aic, 1e-6);
    if (c.covariates.length) near('LR', f.lr.statistic, c.lr, 1e-6);
    c.coef.forEach((k, r) => {
      assert.equal(f.coefficients[r].term, k.term);
      near(`coef ${k.term}`, f.coefficients[r].coef, k.coef, 1e-7);
      near(`SE ${k.term}`, f.coefficients[r].se, k.seExpected, 1e-6);
      near(`ratio ${k.term}`, f.coefficients[r].ratio, Math.exp(k.coef), 1e-7);
    });
    assert.equal(f.periods.length, c.hazard.length - (f.periods[0].period - 1));
    f.periods.forEach((p) => {
      const j = p.period - 1;
      near(`hazard ${p.period}`, p.hazard, c.hazard[j], 1e-7);
      near(`survival ${p.period}`, p.survival, c.survival[j], 1e-7);
      for (const [k, K] of [['hazardLower', 'hazardLower'], ['hazardUpper', 'hazardUpper'], ['survivalLower', 'survivalLower'], ['survivalUpper', 'survivalUpper']]) {
        if (c[K][j] === null) assert.equal(p[k], null, `${k} ${p.period} has no interval`);
        else near(`${k} ${p.period}`, p[k], c[K][j], 1e-6);
      }
    });
  });
}

test('fly: R glm cloglog (refs-interval.json G6.icPh.fly) coefficients, expected SE and logLik', () => {
  const R = Rint.cases.find((k) => k.id === 'G6.icPh.fly').expect;
  const f = dt.fit(ref.data.fly, { link: 'cloglog' });
  R.coef.forEach((b, r) => near(`coef ${r}`, f.coefficients[r].coef, b, 1e-6));
  R.seExpected.forEach((s, r) => near(`SE ${r}`, f.coefficients[r].se, s, 1e-5));
  near('logLik', f.logLik, R.logLik, 1e-8);
  assert.equal(f.n, 120);
});
