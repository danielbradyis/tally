// engine-fix-1 job G (item 12 of tally/docs/jobs/engine-confirm-1/CONFIRM.md). Permanent tests, written before the fix.
// When every model holding a term has Akaike weight 0 by underflow (delta above about 1490), the conditional average
// divided 0 by 0: NaN. MuMIn 1.47.5 gives NA on the same data, so the expected value is NOT a package's output; it
// follows from a rule that always holds: the conditional average uses only the models that hold the term, with their
// weights rescaled to sum to 1, and exp(-(delta - c)/2) rescaled is the same for every constant c. So the conditional
// average over the holders equals the average of the holders taken alone. With one holder it is that model's own
// estimate and SE: R 4.3.3 lm(y ~ x2) on item12-data.json gives 0.138706633023, SE 0.112233616811
// (item12-modelavg.R.out.txt). Tally's own header promises "No result holds NaN or Infinity".
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load } from '../modelavg.mjs';
const M = await load();
const rel = (got, want, tol, what) => assert.ok(Math.abs(got - want) <= tol * Math.abs(want), `${what}: got ${got}, want ${want}`);
const noNaN = (o) => { for (const v of Object.values(o)) assert.ok(!(typeof v === 'number' && !Number.isFinite(v)), JSON.stringify(o)); };

test('item 12: one holder of x2 with weight 0 by underflow: conditional x2 is that model (R lm 0.138707, SE 0.112234)', () => {
  const d = JSON.parse(readFileSync(new URL('../../../docs/jobs/engine-confirm-1/item12-data.json', import.meta.url), 'utf8'));
  const r = M.averageLinear({ data: d, response: 'y', models: [{ name: 'm1', terms: ['x1'] }, { name: 'm2', terms: ['x2'] }] }, { criterion: 'aic' });
  assert.equal(r.ok, true);
  rel(r.models.find(m => m.name === 'm2').delta, 11468.06207, 1e-9, 'delta'); // R: AIC(m2) - AIC(m1)
  assert.equal(r.models.find(m => m.name === 'm2').weight, 0);                 // R: exp(-delta/2) = 0
  const c = r.conditional.find(t => t.term === 'x2');
  rel(c.estimate, 0.138706633023, 1e-9, 'estimate');
  rel(c.se, 0.112233616811, 1e-9, 'se');
  rel(c.adjustedSe, 0.1123016471106, 1e-8, 'adjusted se');          // R: se x qt(0.975, 1998) / qnorm(0.975)
  assert.ok(c.lower < c.estimate && c.estimate < c.upper);
  assert.equal(c.nModels, 1);
  for (const t of [...r.conditional, ...r.full]) noNaN(t);
  // the full average is untouched: a term whose models have no weight counts as 0
  assert.equal(r.full.find(t => t.term === 'x2').estimate, 0);
});
test('item 12: two holders, both underflowed: the conditional average equals the two averaged alone', () => {
  const A = { name: 'A', aic: 100, coefficients: { x1: 5 }, se: { x1: 0.5 } };
  const B = { name: 'B', aic: 5100, coefficients: { x2: 1 }, se: { x2: 0.1 } };
  const C = { name: 'C', aic: 5102, coefficients: { x2: 2 }, se: { x2: 0.2 } };
  const all = M.modelAverage([A, B, C]), alone = M.modelAverage([B, C]);
  assert.equal(all.ok, true); assert.equal(alone.ok, true);
  const c = all.conditional.find(t => t.term === 'x2'), a = alone.conditional.find(t => t.term === 'x2');
  // R arithmetic: weights exp(0), exp(-1) rescaled = 0.731058578630005, 0.268941421369995;
  // estimate 1.268941421369995; se sqrt(sum w (se^2 + (b - est)^2)) = 0.463335921208988
  rel(c.estimate, 1.268941421369995, 1e-12, 'estimate');
  rel(c.se, 0.463335921208988, 1e-12, 'se');
  rel(c.estimate, a.estimate, 1e-12, 'same as alone'); rel(c.se, a.se, 1e-12, 'se same as alone');
  rel(c.lower, a.lower, 1e-12, 'lower'); rel(c.upper, a.upper, 1e-12, 'upper');
  noNaN(c);
});
test('item 12: weights that do not underflow give the same conditional average as before (rule: holders alone)', () => {
  const A = { name: 'A', aic: 100, coefficients: { x1: 5 }, se: { x1: 0.5 } };
  const B = { name: 'B', aic: 103, coefficients: { x2: 1 }, se: { x2: 0.1 } };
  const C = { name: 'C', aic: 105, coefficients: { x2: 2 }, se: { x2: 0.2 } };
  const c = M.modelAverage([A, B, C]).conditional.find(t => t.term === 'x2');
  rel(c.estimate, 1.268941421369995, 1e-12, 'estimate'); rel(c.se, 0.463335921208988, 1e-12, 'se');
});
