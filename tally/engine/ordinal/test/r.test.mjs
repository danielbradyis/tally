// Ordinal and multinomial regression against R (MASS::polr with profile confint, nnet::multinom):
// r.json is made by r.R (Rscript test/r.R > test/r.json). Run: npm test (from tally/engine/ordinal).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { createOrdinal } from '../ordinal.mjs';

const here = (p) => new URL(p, import.meta.url);
const R = JSON.parse(readFileSync(here('r.json'), 'utf8'));
const la = await loadLinalg(readFileSync(here('../../linalg/pkg/tally_linalg.wasm')));
const ord = createOrdinal({ la, dist: await loadDist() });
const worst = {};
function cmp(kind, got, want, tol, bad, label) {
  got.forEach((g, i) => {
    const d = Math.abs(g - want[i]) / Math.max(1, Math.abs(want[i]));
    worst[kind] = Math.max(worst[kind] || 0, d);
    if (!(d <= tol)) bad.push(`${label} ${kind}[${i}]: got ${g}, R ${want[i]}`);
  });
}
// Tolerances (relative, or absolute below 1): polr stops on optim's reltol and takes its Hessian
// by differencing the gradient; confint.polr interpolates a profile spline; multinom is analytic.
// r.R fits R on centred predictors (an exact reparametrisation; see there); R's uncentred output
// ("raw") lost up to 3e-4 on dataset B and is checked at 1e-3.
const TOL = { coef: 1e-6, se: 1e-5, logLik: 1e-9, limit: 2e-3, mnCoef: 1e-5, mnSe: 1e-5, raw: 1e-3 };

test('MASS::polr, logit and probit: coefficients, cutpoints, SEs, log-likelihood, profile limits', () => {
  for (const c of R.cases) for (const link of ['logit', 'probit']) {
    const r = c['polr_' + link], f = ord.fit({ response: 'y', terms: c.terms, link }, c.data), bad = [], label = c.id + ' ' + link;
    assert.equal(f.ok, true, label + ': ' + f.reason); assert.deepEqual(f.names, r.names, label);
    cmp('coefficients', f.coefficients, r.coefficients, TOL.coef, bad, label); cmp('cutpoints', f.thresholds, r.zeta, TOL.coef, bad, label);
    cmp('se', f.se, r.se, TOL.se, bad, label); cmp('seCutpoints', f.seThresholds, r.seZeta, TOL.se, bad, label);
    cmp('logLik', [f.logLik], r.logLik, TOL.logLik, bad, label);
    cmp('raw', [...f.coefficients, ...f.thresholds, ...f.se, ...f.seThresholds], [...r.raw.coefficients, ...r.raw.zeta, ...r.raw.se], TOL.raw, bad, label);
    const p = ord.profile(f);
    cmp('lower', p.map((x) => x.lower), r.lower, TOL.limit, bad, label); cmp('upper', p.map((x) => x.upper), r.upper, TOL.limit, bad, label);
    assert.deepEqual(bad, [], label);
  }
});

test('nnet::multinom: coefficients, SEs, log-likelihood', () => {
  for (const c of R.cases) {
    const r = c.multinom, f = ord.multinomial({ response: 'y', terms: c.terms }, c.data), bad = [];
    assert.equal(f.ok, true, c.id + ': ' + f.reason); assert.equal(f.coefficients.length, r.coefficients.length);
    f.coefficients.forEach((row, k) => { cmp('mnCoef', row, r.coefficients[k], TOL.mnCoef, bad, c.id); cmp('mnSe', f.se[k], r.se[k], TOL.mnSe, bad, c.id); });
    cmp('logLik', [f.logLik], r.logLik, TOL.logLik, bad, c.id);
    cmp('raw', [...f.coefficients.flat(), ...f.se.flat()], [...r.raw.coefficients, ...r.raw.se], TOL.raw, bad, c.id);
    assert.deepEqual(bad, [], c.id);
  }
  console.log('# largest differences from R: ' + JSON.stringify(worst, (k, v) => (typeof v === 'number' ? Number(v.toPrecision(2)) : v)));
});
