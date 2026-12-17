// Step 0 of job partly-b6-mixed (test what exists first): the code the Hausman test and the delta adjustment
// stand beside, on the panel data of catalogue row 9.2 (refs-step2.json, C9.2.re.1 and C9.2.hausmannegative.1).
//   1. the within (fixed effects) estimator of lm/absorb.mjs against the stored fe.coef and fe.se (NumPy, checked by
//      R plm) at 1e-8;
//   2. the random-intercept REML fit of mixed.mjs against the REML criterion written out in NumPy (b6-s0-refs.json,
//      made by docs/jobs/partly-b6-mixed/make_refs_s0.py) at 1e-6, and the coefficients of statsmodels MixedLM at
//      1e-6. statsmodels' standard errors are not compared: they come from a numerical Hessian and are up to 0.3%
//      from the exact ones (found in step 0; mixed.mjs agrees with the exact ones);
//   3. Tally has no multiple imputation (STATS-LIST 27.5 "not done"); the missing-data code that exists is the
//      tipping-point search (results/tipping.mjs) and the MMRM (mixed/repeated.mjs), whose own tests are run in step 0.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { createAbsorb } from '../../lm/absorb.mjs';
import { createMixed } from '../mixed.mjs';

const here = p => new URL(p, import.meta.url);
const la = await loadLinalg(readFileSync(here('../../linalg/pkg/tally_linalg.wasm')));
const dist = await loadDist();
const cases = JSON.parse(readFileSync(here('../../../docs/research/2026-11-16 R reference values/refs-step2.json'), 'utf8')).cases.filter(c => c.id.startsWith('C9.2.'));
const s0 = JSON.parse(readFileSync(here('./b6-s0-refs.json'), 'utf8')).cases;
const near = (got, want, label, rel) => assert.ok(Number.isFinite(got) && Math.abs(got - want) <= rel * Math.abs(want), `${label}: got ${got}, expected ${want}`);

test('two C9.2 cases are present', () => assert.deepEqual(cases.map(c => c.id), ['C9.2.re.1', 'C9.2.hausmannegative.1']));

for (const c of cases) {
  const d = { ...c.args, unit: c.args.unit.map(u => 'u' + u) };
  test(`${c.id}: within estimator of absorb.mjs matches the stored fixed-effects values`, () => {
    for (const method of ['within', 'dummies']) {
      const f = createAbsorb({ la, dist }).fit({ response: 'y', terms: ['x1', 'x2', 'unit'] }, d, { fixedEffects: ['unit'], method });
      const at = n => f.names ? f.names.indexOf(n) : -1;
      for (const x of ['x1', 'x2']) {
        const j = at(x);
        assert.ok(j >= 0, `${method}: column ${x} not found in ${JSON.stringify(f.names)}`);
        near(f.coefficients[j], c.expect['fe.coef.' + x], `${method} coef ${x}`, 1e-8);
        near(f.se[j], c.expect['fe.se.' + x], `${method} se ${x}`, 1e-8);
      }
    }
  });
  test(`${c.id}: random-intercept REML fit of mixed.mjs matches REML written out in NumPy`, () => {
    const r = s0.find(s => s.id === c.id);
    const f = createMixed({ la, dist }).fit({ response: 'y', terms: ['x1', 'x2'], random: [{ group: 'unit', intercept: true }] }, d);
    assert.equal(f.ok, true, f.reason);
    r.coef.forEach((v, j) => near(f.coefficients[j], v, 'coef ' + j, 1e-6));
    r.statsmodels.coef.forEach((v, j) => near(f.coefficients[j], v, 'statsmodels coef ' + j, 1e-6));
    r.se.forEach((v, j) => near(f.se[j], v, 'se ' + j, 1e-6));
    near(f.varcomp[0].cov[0][0], r.varUnit, 'unit variance', 1e-6);
    near(f.sigma2, r.varResidual, 'residual variance', 1e-6);
  });
}
