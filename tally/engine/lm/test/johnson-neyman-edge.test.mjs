// engine-fix-1 job C (item 6 of tally/docs/jobs/engine-confirm-1/CONFIRM.md). Permanent test, written before the fix.
// y ~ x * m with m constant (2): R 4.3.3 lm gives (Intercept) 0.3171810, x 0.4838927, m NA, x:m NA, df.residual 8;
// emmeans 1.10.0 emtrends gives nonEst away from m = 2 (item05-06-bacon-jn.R.out.txt). With no x:m coefficient there is
// no Johnson-Neyman region: the answer is "not estimable", never "significant nowhere" (never: true).
import test from 'node:test';
import assert from 'node:assert/strict';
import { dist, la, lm } from '../../did/test/ref.mjs';
import { createEmm } from '../emm.mjs';
import { createSlopes } from '../slopes.mjs';
import { loadMvt } from '../boost-dist.mjs';
const sl = createSlopes({ emm: createEmm({ la, dist, mvt: await loadMvt() }), dist });
const x = [-0.626, 0.184, -0.836, 1.595, 0.330, -0.820, 0.487, 0.738, 0.576, -0.305];
const e = [1.512, 0.390, -0.621, -2.215, 1.125, -0.045, -0.016, 0.944, 0.821, 0.594];
const y = x.map((v, i) => v + e[i]);
const notEstimable = (jn) => {
  assert.equal(jn.estimable, false);
  assert.equal(jn.reason, 'not-estimable');
  assert.equal(jn.never, false); assert.equal(jn.always, false);
  assert.deepEqual(jn.roots, []); assert.equal(jn.significantOutside, null);
};
test('item 6: constant moderator (x:m aliased) gives not-estimable, never `never: true`', () => {
  const fit = lm.fit({ response: 'y', terms: ['x', 'm', 'x:m'] }, { x, m: x.map(() => 2), y });
  assert.ok(Math.abs(fit.coefficients[0] - 0.3171810) < 5e-7 && Math.abs(fit.coefficients[1] - 0.4838927) < 5e-7); // R
  assert.equal(fit.dfResidual, 8);
  notEstimable(sl.johnsonNeyman(fit, 'x', 'm'));
});
test('item 6: no residual degrees of freedom (4 rows, 4 coefficients) gives not-estimable', () => {
  const fit = lm.fit({ response: 'y', terms: ['x', 'm', 'x:m'] }, { x: [1, 2, 3, 5], m: [1, 3, 2, 7], y: [1.2, 0.7, 3.1, 2.2] });
  assert.equal(fit.dfResidual, 0);
  notEstimable(sl.johnsonNeyman(fit, 'x', 'm'));
});
test('item 6: an ordinary fit is unchanged: no estimable flag is false, and always/never/roots are still reported', () => {
  const m = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
  const fit = lm.fit({ response: 'y', terms: ['x', 'm', 'x:m'] }, { x, m, y });
  const jn = sl.johnsonNeyman(fit, 'x', 'm');
  assert.notEqual(jn.estimable, false);
  assert.ok(jn.always || jn.never || jn.roots.length === 2);
});
