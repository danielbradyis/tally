// Step 0 (test what exists first): the propensity score that lives inside did.mjs (doubly robust cell, Sant'Anna and
// Zhao 2020) against a hand computation in NumPy with statsmodels Logit and OLS (propensity-refs.json, key didDr; made by
// tally/docs/jobs/partly-b4-did/make_ps_refs.py). The score itself is not returned by did.attGt, so it is checked
// through the estimate and its standard error, which both depend on every fitted score.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { did, glm, close } from './ref.mjs';
const R = JSON.parse(readFileSync(new URL('./propensity-refs.json', import.meta.url), 'utf8')).didDr;
const panel = (d) => {
  const o = { id: [], t: [], g: [], y: [], x: { x1: [], x2: [] } };
  d.D.forEach((D, i) => { for (const t of [1, 2]) { o.id.push(i); o.t.push(t); o.g.push(D ? 2 : 0); o.y.push(t === 1 ? d.y1[i] : d.y2[i]); o.x.x1.push(d.x1[i]); o.x.x2.push(d.x2[i]); } });
  return o;
};
test('existing doubly robust cell: estimate and SE match statsmodels Logit + NumPy by hand', () => {
  const f = did.attGt(panel(R.data), { controlGroup: 'nevertreated', estMethod: 'dr' });
  assert.equal(f.ok, true);
  const c = f.cells.find((x) => x.g === 2 && x.t === 2);
  assert.ok(close(c.att, R.expect.att, 1e-8), `att ${c.att} want ${R.expect.att}`);
  assert.ok(close(c.se, R.expect.se, 1e-8), `se ${c.se} want ${R.expect.se}`);
});
test('the logistic fit did.mjs calls (glm.fit, binomial logit) gives the statsmodels coefficients', () => {
  const d = R.data, pf = glm.fit({ response: 'D', terms: ['x1', 'x2'], intercept: true, family: 'binomial', link: 'logit', onSeparation: 'refuse' }, { D: d.D, x1: d.x1, x2: d.x2 });
  assert.equal(pf.ok, true);
  pf.coefficients.forEach((b, j) => assert.ok(close(b, R.expect.gamma[j], 1e-8), `gamma ${j}`));
  assert.ok(close(Math.min(...pf.fitted), R.expect.psMin, 1e-8) && close(Math.max(...pf.fitted), R.expect.psMax, 1e-8));
});
test('existing code: a covariate that separates the groups is refused in words, not crashed', () => {
  const d = { ...R.data, x1: R.data.D.map((D, i) => (D ? 1 : -1) * (1 + Math.abs(R.data.x1[i]))) };
  const f = did.attGt(panel(d), { controlGroup: 'nevertreated', estMethod: 'dr' });
  // The only cell is refused, so the whole fit is refused ('no-cells') and carries the cell's own refusal.
  assert.equal(f.ok, false);
  assert.equal(f.reason, 'no-cells');
  const bad = f.refusedCells.find((x) => x.g === 2 && x.t === 2);
  assert.equal(bad.reason, 'propensity-failed');
  assert.match(f.message, /propensity-failed/);
});
