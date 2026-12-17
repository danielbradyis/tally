// Identification check (mixed-7): a random term confounded with the fixed part (every column of its Z in
// the fixed columns) or dependent on another random term is refused, REML and ML, on every algebra path;
// near-confounded and ordinary designs still fit and equal lme4 / pbkrtest at 1e-6. Data: confound-data.mjs;
// R numbers: make-confound-refs.R -> confound-refs.json. R itself fits the confounded designs: the REML
// criterion is the same from two starts while theta moves (the flat direction), with at most a convergence
// warning; that is checked below on the reference file. Run: npm test (from tally/engine/mixed).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { createMixed, IDENT_TOL } from '../mixed.mjs';
import { designs } from './confound-data.mjs';

const here = p => new URL(p, import.meta.url);
const la = await loadLinalg(readFileSync(here('../../linalg/pkg/tally_linalg.wasm')));
const mixed = createMixed({ la, dist: await loadDist() });
const R = JSON.parse(readFileSync(here('confound-refs.json'), 'utf8'));
const D = JSON.parse(readFileSync(here('confound-data.json'), 'utf8'));
const close = (label, x, y, tol) => assert.ok(Math.abs(x - y) <= tol * Math.max(1, Math.abs(y)), `${label}: Tally ${x}, R ${y}`);
const each = (label, xs, ys, tol) => { assert.equal(xs.length, ys.length, label); xs.forEach((x, i) => close(`${label}[${i}]`, x, ys[i], tol)); };

test('data match the file R read', () => {
  for (const [k, v] of Object.entries(designs)) assert.deepEqual(v.data, D[k], k);
});

const refused = {
  nestedArm: { cause: 'confounded-with-fixed', drop: ['holder'], effects: [['(Intercept)']] },
  crossedSite: { cause: 'confounded-with-fixed', drop: ['site'], effects: [['(Intercept)']] },
  slopeAliased: { cause: 'confounded-with-fixed', drop: ['holder'], effects: [['x']] },
  sameAsFixedTwoTerms: { cause: 'dependent-random-terms', drop: ['holder:arm'], effects: [['(Intercept)'], ['(Intercept)']] },
};
for (const [k, want] of Object.entries(refused)) test(`confounded: ${k} is refused, REML and ML, every path`, () => {
  const { model, data } = designs[k];
  for (const method of ['REML', 'ML']) for (const algebra of ['auto', 'dense', 'supernodal']) {
    const f = mixed.fit({ ...model, method, algebra }, data);
    assert.equal(f.ok, false, `${k} ${method} ${algebra}`);
    assert.equal(f.reason, 'random-term-not-identified');
    assert.equal(f.detail.cause, want.cause); assert.deepEqual(f.detail.drop, want.drop);
    assert.deepEqual(f.detail.parameters.map(p => p.effects), want.effects);
  }
  const r = R[k]; // lme4 fits it: equal criterion from two starts, theta moved, Kenward-Roger still reported
  close('R criterion from two starts', r.remlCrit2, r.remlCrit, 1e-9);
  const th = [].concat(r.theta), th2 = [].concat(r.theta2); // a single theta is unboxed by jsonlite
  assert.ok(Math.max(...th.map((t, i) => Math.abs(t - th2[i]))) > 0.1, `${k}: R theta did not move`);
  assert.equal(r.singular, false); assert.ok(r.kr.seAdj.length > 0);
});
test('controls: the margin to the tolerance is wide on both sides', () => {
  for (const k of Object.keys(refused)) { const r = mixed.identify(designs[k].model, designs[k].data); assert.ok(r.problem); assert.ok(Math.min(...r.ratio) < 1e-25 || r.minEigen < 1e-14, k); }
  for (const k of ['nestedStray', 'splitPlot', 'crossedPlate', 'slopeControl', 'slopeShift', 'diagShift']) {
    const r = mixed.identify(designs[k].model, designs[k].data);
    assert.equal(r.problem, null, k); assert.ok(Math.min(...r.ratio) > 1e6 * IDENT_TOL && r.minEigen > 1e6 * IDENT_TOL, k);
  }
});
for (const k of ['nestedStray', 'splitPlot', 'crossedPlate', 'slopeControl']) test(`near-confounded or ordinary: ${k} fits and equals lme4 and pbkrtest`, () => {
  const { model, data } = designs[k], r = R[k], T = 1e-6;
  for (const algebra of ['auto', 'dense', 'supernodal']) {
    const f = mixed.fit({ ...model, algebra }, data);
    assert.equal(f.ok, true, `${k} ${algebra}: ${f.reason}`);
    assert.deepEqual(f.names, r.names);
    each('fixef', f.coefficients, r.fixef, T); each('se', f.se, r.se, T); close('REML criterion', f.criterion, r.remlCrit, T);
    close('sigma2', f.sigma2, r.varcomp['Residual.NA.NA'], T);
    f.varcomp.forEach(c => c.effects.forEach((ea, a) => c.effects.forEach((eb, b) => {
      if (b > a) return;
      const key = a === b ? `${c.label}.${ea}.NA` : `${c.label}.${eb}.${ea}`;
      assert.ok(key in r.varcomp, key); close(key, c.cov[a][b], r.varcomp[key], T);
    })));
    each('Kenward-Roger SE', f.seAdj, r.kr.seAdj, T);
    each('Kenward-Roger df', f.tests.map(t => t.df), r.kr.ddf, T);
  }
});
test('uncentred slope (x + 1000), unstructured: fits; equal to the centred fit (the model is invariant to the shift)', () => {
  // lme4 1.1-35.1 stops early here (bobyqa code 3, criterion 149.34 against 143.71): the invariance is the reference.
  const a = mixed.fit(designs.slopeControl.model, designs.slopeControl.data), r = R.slopeControl, T = 1e-6;
  assert.ok(R.slopeShift.remlCrit > r.remlCrit + 1, 'the R reference no longer fails: compare with it instead');
  for (const algebra of ['auto', 'dense', 'supernodal']) {
    const f = mixed.fit({ ...designs.slopeShift.model, algebra }, designs.slopeShift.data);
    assert.equal(f.ok, true, `${algebra}: ${f.reason}`);
    close('REML criterion', f.criterion, r.remlCrit, T); close('sigma2', f.sigma2, a.sigma2, T);
    close('intercept', f.coefficients[0], r.fixef[0] - 1000 * r.fixef[1], T);
    each('other fixef', f.coefficients.slice(1), r.fixef.slice(1), T); each('other se', f.se.slice(1), r.se.slice(1), T);
    close('var of slope', f.varcomp[0].cov[1][1], a.varcomp[0].cov[1][1], T);
    each('Kenward-Roger SE (not intercept)', f.seAdj.slice(1), r.kr.seAdj.slice(1), T); // mixed-8: off by 1e-3 before
    each('Kenward-Roger df (not intercept)', f.tests.slice(1).map(t => t.df), r.kr.ddf.slice(1), T);
  }
});
test('uncentred slope (x + 1000), diagonal covariance: identified, fits at least as well as lme4', () => {
  // mixed-7 found every start stopping at 149.637 (slope variance 0) where lme4 reaches 149.554; fixed on mixed-8
  // (standardised columns): never above lme4's criterion. Full comparison with R: shift.test.mjs.
  const id = mixed.identify(designs.diagShift.model, designs.diagShift.data);
  assert.equal(id.problem, null); assert.ok(id.minEigen > 1e-6, String(id.minEigen));
  assert.deepEqual(R.diagShift.msgs, []); // lme4 fits it without a message
  for (const algebra of ['auto', 'dense', 'supernodal']) assert.equal(mixed.fit({ ...designs.diagShift.model, algebra }, designs.diagShift.data).ok, true, algebra);
  const f = mixed.fit(designs.diagShift.model, designs.diagShift.data), s = Math.sqrt(R.diagShift.varcomp['Residual.NA.NA']);
  assert.ok(f.criterion <= R.diagShift.remlCrit, `criterion ${f.criterion} above lme4's ${R.diagShift.remlCrit}`);
  assert.ok(f.varcomp[1].cov[0][0] > 1e-6, 'slope variance away from 0');
  close('Tally criterion at the lme4 point', mixed.evaluate(f, [R.diagShift.theta[0] * s, R.diagShift.theta[1] * s, s], 0).crit, R.diagShift.remlCrit, 1e-6);
});
test('the absorption ratio equals an independent dense computation in R', () => {
  each('slopeControl', mixed.identify(designs.slopeControl.model, designs.slopeControl.data).ratio, R.gram.slopeControl, 1e-9);
  each('nestedStray', mixed.identify(designs.nestedStray.model, designs.nestedStray.data).ratio, [].concat(R.gram.nestedStray), 1e-9);
});
test('the dependence test does not depend on where a slope covariate sits (shift 0 to 1e7, unstructured and diagonal)', () => {
  // review of mixed-7: in the raw basis x + 1000 was refused; with coordinates orthonormalised, x + 1e6 still was.
  const base = designs.slopeControl.data, got = {};
  for (const covariance of ['unstructured', 'diagonal']) for (const by of [0, 1e3, 1e6, 1e7]) {
    const r = mixed.identify({ ...designs.slopeControl.model, random: [{ group: 'holder', slopes: ['x'], covariance }] }, { ...base, x: base.x.map(v => v + by) });
    assert.equal(r.problem, null, `${covariance} +${by}`); (got[covariance] ||= []).push(r.minEigen);
  }
  each('unstructured, same at every shift', got.unstructured, got.unstructured.map(() => got.unstructured[0]), 1e-6);
});
