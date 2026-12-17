// Job engine-fix-3c: rows left open by engine-fix-3b (docs/jobs/engine-fix-3b/LOG.md) and its review.
// R 4.3.3; each test names the R call its values come from.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { loadDist } from '../boost-dist.mjs';
import { createLm } from '../lm.mjs';
import { createRobust } from '../robust.mjs';

const here = (p) => new URL(p, import.meta.url);
const la = await loadLinalg(readFileSync(here('../../linalg/pkg/tally_linalg.wasm'))), dist = await loadDist();
const lm = createLm({ la, dist }), robust = createRobust({ la, dist });
const near = (got, want, label, rel = 1e-6) => assert.ok(Math.abs(got - want) <= rel * Math.max(1, Math.abs(want)), `${label}: got ${got}, R ${want}`);

// clubSandwich 0.5.10: vcovCR(lm(y ~ x + z[, weights = w]), cluster = g, type = "CR2"), coef_test(test = "Satterthwaite"),
// Wald_test(constrain_zero(2:3), test = "HTZ"), on x as given. The slopes' numbers do not change when x is moved.
const X0 = [1.2, 2.5, 3.1, 4.8, 5.0, 6.7, 7.3, 8.9, 9.4, 10.6, 11.1, 12.8, 13.5, 14.2, 15.9, 16.3, 17.7, 18.4];
const CR2_DATA = {
  z: [0.3, 1.1, 0.7, 2.2, 1.9, 0.4, 2.8, 1.3, 0.9, 2.1, 1.6, 0.2, 2.5, 1.8, 0.6, 1.4, 2.9, 1.0],
  y: [2.1, 3.9, 3.2, 6.8, 5.1, 7.9, 6.6, 10.2, 9.1, 12.4, 10.3, 13.9, 12.2, 16.1, 15.0, 17.8, 16.2, 20.3],
  g: X0.map((_, i) => 'c' + (1 + Math.floor(i / 3))),
};
const CR2_W = [1, 2, 1, 3, 1, 2, 2, 1, 1, 3, 2, 1, 1, 1, 2, 3, 1, 2];
const CR2_R = {
  plain: { vx: 0.00219780528175, vz: 0.0980224458026, cxz: -0.0121752537532, dfx: 2.939336585, dfz: 4.603443507, htz: [453.5723986, 2.616199161, 0.0004740055461] },
  weighted: { vx: 0.00443593901775, vz: 0.136143659838, cxz: -0.0210883401268, dfx: 2.488520287, dfz: 3.902068256, htz: [265.713787, 2.438935547, 0.001400109692] },
};
for (const [kind, r] of Object.entries(CR2_R)) for (const offset of [0, 2.46e6]) {
  test(`robust.mjs CR2 ${kind}, x + ${offset}: covariance, Satterthwaite df and HTZ as clubSandwich on x as given`, () => {
    const d = { ...CR2_DATA, x: X0.map((v) => v + offset) };
    const f = lm.fit({ response: 'y', terms: ['x', 'z'], ...(kind === 'weighted' ? { weights: CR2_W } : {}) }, d);
    const v = robust.vcov(f, { type: 'CR2', cluster: 'g' });
    near(v.cov[1][1], r.vx, 'var x', 1e-9); near(v.cov[2][2], r.vz, 'var z', 1e-9); near(v.cov[1][2], r.cxz, 'cov x z', 1e-9); // var x was 3e-6 relative off at 2.46e6
    const c = robust.coefficients(f, { type: 'CR2', cluster: 'g' });
    near(c.rows[1].df, r.dfx, 'df x', 1e-7); near(c.rows[2].df, r.dfz, 'df z', 1e-7);
    const w = robust.wald(f, [[0, 1, 0], [0, 0, 1]], { type: 'CR2', cluster: 'g' });
    near(w.F, r.htz[0], 'HTZ F', 1e-7); near(w.df2, r.htz[1], 'HTZ df', 1e-7); near(w.p, r.htz[2], 'HTZ p', 1e-6);
  });
}

test('lm.mjs weighted fit, x + 2.46e6: centred before weighting, SEs as R on x as given (summary(lm(y ~ x + z, weights = w)))', () => {
  const w = [1.3, 2.7, 0.9, 3.1, 1.1, 2.3, 2.9, 0.7, 1.9, 3.3, 2.1, 0.3, 1.7, 0.6, 2.2, 3.7, 1.4, 2.6];
  const f = lm.fit({ response: 'y', terms: ['x', 'z'], weights: w }, { ...CR2_DATA, x: X0.map((v) => Math.floor(v * 3) / 8 + 2.46e6) });
  near(f.coefficients[1], 2.59130876260245, 'x', 1e-11); near(f.coefficients[2], -0.325982245943799, 'z', 1e-11); // z was -0.32598224613 (5e-10 off)
  near(f.se[1], 0.153592371538588, 'se x', 1e-11); near(f.se[2], 0.387312015455656, 'se z', 1e-11); // were 2e-10 off
});

test('absorb.mjs: the cap message does not send the caller to the method the same model is refused on', async () => {
  const { createAbsorb } = await import('../absorb.mjs');
  const ab = createAbsorb({ la, dist }), n = 6000, d = { y: [], g: [], f: [], x: [] };
  for (let i = 0; i < n; i++) { d.y.push(Math.sin(i)); d.g.push('g' + (i % 3)); d.f.push('f' + (i % 400)); d.x.push(Math.cos(3 * i)); }
  const model = { response: 'y', terms: ['g', 'x', 'f'], intercept: false };
  assert.throws(() => ab.fit(model, d, { fixedEffects: ['f'], method: 'within' }), /dummies/);
  assert.throws(() => ab.fit(model, d, { fixedEffects: ['f'], method: 'dummies' }), (e) => /cap/.test(e.message) && !/use method: 'within'/.test(e.message) && /intercept/.test(e.message));
});

test('wrappers.mjs crossover2x2: a sequence with one subject gives the treatment effect, and the carry-over test as R with a caution (t.test(var.equal = TRUE): t 0.5490856, df 2, p 0.6380613)', async () => {
  const { createWrappers } = await import('../wrappers.mjs'); const { loadMvt } = await import('../boost-dist.mjs');
  const W = createWrappers({ la, dist, mvt: await loadMvt() });
  const d = { subject: [1, 1, 2, 2, 3, 3, 4, 4], period: [1, 2, 1, 2, 1, 2, 1, 2], sequence: ['AB', 'AB', 'AB', 'AB', 'AB', 'AB', 'BA', 'BA'],
    treatment: ['A', 'B', 'A', 'B', 'A', 'B', 'B', 'A'], y: [10.1, 8.2, 11.5, 9.9, 9.7, 8.8, 7.9, 10.4] };
  const r = W.crossover2x2(d, { test: 'A', reference: 'B', log: false });
  near(r.diff, 1.983333333, 'treatment A - B', 1e-9); near(r.se, 0.2962731472, 'se', 1e-9); near(r.pTreatment, 0.02159461852, 'p', 1e-9); // summary(lm(y ~ subject + period + treatment))
  // Fix round 1: the pooled variance comes from the other sequence alone (as R's t.test(var.equal = TRUE), and as the
  // treatment P of the same result pools); it leans wholly on equal variances, so the result carries a caution.
  near(r.carryover.t, 0.5490856, 't', 1e-6); assert.equal(r.carryover.df, 2); near(r.carryover.p, 0.6380613, 'p', 1e-6); // was t, df, p NaN and no reason
  assert.equal(r.carryover.ok, true); assert.equal(r.carryover.caution, 'sequence_with_one_subject'); assert.deepEqual(r.carryover.sequenceSizes, [3, 1]);
  // one subject in each sequence: no variance at all, refused; totals that do not vary: refused
  const one = { subject: [1, 1, 4, 4], period: [1, 2, 1, 2], sequence: ['AB', 'AB', 'BA', 'BA'], treatment: ['A', 'B', 'B', 'A'], y: [10.1, 8.2, 7.9, 10.4] };
  let c1; try { c1 = W.crossover2x2(one, { test: 'A', reference: 'B', log: false }).carryover; } catch { c1 = null; }
  if (c1) { assert.equal(c1.ok, false); assert.equal(c1.reason, 'sequence_with_one_subject'); }
  const flat = { subject: [1, 1, 2, 2, 3, 3, 4, 4], period: [1, 2, 1, 2, 1, 2, 1, 2], sequence: ['AB', 'AB', 'AB', 'AB', 'BA', 'BA', 'BA', 'BA'], treatment: ['A', 'B', 'A', 'B', 'B', 'A', 'B', 'A'], y: [5, 3, 6, 2, 3, 5, 1, 7] };
  assert.equal(W.crossover2x2(flat, { test: 'A', reference: 'B', log: false }).carryover.reason, 'no_spread');
  const two = { subject: [...d.subject, 5, 5], period: [...d.period, 1, 2], sequence: [...d.sequence, 'BA', 'BA'], treatment: [...d.treatment, 'B', 'A'], y: [...d.y, 8.4, 9.9] };
  const c2 = W.crossover2x2(two, { test: 'A', reference: 'B', log: false }).carryover; assert.equal(c2.ok, true); assert.equal(c2.caution, undefined);
});
