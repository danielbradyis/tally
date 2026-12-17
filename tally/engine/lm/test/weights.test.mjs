// Case weights against R 4.3.3 (lm(weights =), car, emmeans, sandwich, clubSandwich), numbers only:
// weights-refs.json, made by weights-refs.R. Two cases: all weights above 0, and four zero weights.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { createLm } from '../lm.mjs';
import { createEmm } from '../emm.mjs';
import { createRobust } from '../robust.mjs';
import { loadDist } from '../boost-dist.mjs';

const refs = JSON.parse(readFileSync(new URL('weights-refs.json', import.meta.url), 'utf8'));
const la = await loadLinalg(readFileSync(new URL('../../linalg/pkg/tally_linalg.wasm', import.meta.url)));
const dist = await loadDist();
const lm = createLm({ la, dist }), emm = createEmm({ la, dist }), robust = createRobust({ la, dist });
const TOL = 1e-9;
const close = (a, b, tol = TOL) => Number.isFinite(a) && Math.abs(a - b) <= 1e-12 + tol * Math.abs(b);
const same = (got, want, label, tol) => {
  assert.equal(got.length, want.length, label + ': length');
  got.forEach((g, i) => assert.ok(close(g, want[i], tol), `${label}[${i}]: got ${g}, expected ${want[i]}`));
};
const model = { response: 'y', terms: ['A', 'B', 'x', 'A:B'], weights: 'w' };
const dataFor = key => ({ ...refs.data, w: key === 'positive' ? refs.data.w : refs.data.w0 });
const flat = m => m.flat(); // covariance matrices are symmetric, so row by row equals column by column

for (const key of ['positive', 'zeros']) {
  const ref = refs.cases[key], data = dataFor(key);
  const fit = lm.fit(model, data);

  test(`weights ${key}: coefficients, errors, t, p, sigma, R squared, df, residuals`, () => {
    same(fit.coefficients, ref.coef, 'coef'); same(fit.se, ref.se, 'se'); same(fit.t, ref.t, 't'); same(fit.pValues, ref.p, 'p');
    assert.ok(close(fit.sigma, ref.sigma) && close(fit.r2, ref.r2) && close(fit.rss, ref.rss), 'sigma, r2, rss');
    assert.equal(fit.dfResidual, ref.dfResidual);
    same(fit.residuals, ref.residuals, 'residuals'); same(fit.fitted, ref.fitted, 'fitted');
  });

  test(`weights ${key}: Types I, II and III`, () => {
    for (const type of [1, 2, 3]) {
      const t = lm.anova(fit, { type }), r = ref['type' + type];
      // car's type III table starts with the intercept; every table ends with the residual row.
      const lo = type === 3 ? 1 : 0, n = t.rows.length;
      same(t.rows.map(x => x.df), r.df.slice(lo, lo + n), `type${type} df`);
      same(t.rows.map(x => x.ss), r.ss.slice(lo, lo + n), `type${type} ss`);
      same(t.rows.map(x => x.F), r.F.slice(lo, lo + n), `type${type} F`);
      same(t.rows.map(x => x.p), r.p.slice(lo, lo + n), `type${type} p`);
    }
  });

  test(`weights ${key}: marginal means`, () => {
    for (const w of ['equal', 'proportional']) {
      const a = emm.emmeans(fit, 'A', { weights: w }), r = ref['emm.A.' + w];
      same(a.rows.map(x => x.estimate), r.est, `A ${w} est`); same(a.rows.map(x => x.se), r.se, `A ${w} se`);
      const ab = emm.emmeans(fit, ['A', 'B'], { weights: w }), rb = ref['emm.AB.' + w];
      same(ab.rows.map(x => x.estimate), rb.est, `AB ${w} est`); same(ab.rows.map(x => x.se), rb.se, `AB ${w} se`);
    }
  });

  test(`weights ${key}: HC0 to HC4 and CR0, CR1, CR2 (clubSandwich 0.7.0)`, () => {
    for (const type of ['HC0', 'HC1', 'HC2', 'HC3', 'HC4']) same(flat(robust.vcov(fit, { type }).cov), ref[type], type, 1e-8);
    for (const type of ['CR0', 'CR1', 'CR2']) same(flat(robust.vcov(fit, { type, cluster: 'cl' }).cov), ref[type], type, 1e-8);
  });
}

test('weights: equal weights of 1 change nothing; a constant weight changes the fit only through sigma scale-free results', () => {
  const plain = lm.fit({ response: 'y', terms: model.terms }, refs.data);
  const ones = lm.fit({ ...model, weights: new Array(refs.data.y.length).fill(1) }, refs.data);
  same(ones.coefficients, plain.coefficients, 'coef', 1e-12); same(ones.se, plain.se, 'se', 1e-12);
  const five = lm.fit({ ...model, weights: new Array(refs.data.y.length).fill(5) }, refs.data);
  same(five.coefficients, plain.coefficients, 'coef x5', 1e-12);
  assert.ok(close(five.sigma, plain.sigma * Math.sqrt(5), 1e-12), 'sigma scales with the square root of a constant weight');
});

test('weights: refused when negative, missing, infinite or all zero; a zero-weight level is aliased', () => {
  const n = refs.data.y.length, bad = w => assert.throws(() => lm.fit({ ...model, weights: w }, refs.data), /lm:/);
  bad(refs.data.w.map((v, i) => (i === 0 ? -1 : v))); bad(refs.data.w.slice(1)); bad(refs.data.w.map((v, i) => (i === 0 ? Infinity : v)));
  bad(new Array(n).fill(0)); bad(refs.data.w.map((v, i) => (i === 0 ? null : v)));
  // every row of level "lo" of A weighted 0: R gives NA for that coefficient and so does lm.mjs
  const w = refs.data.A.map((a, i) => (a === 'lo' ? 0 : refs.data.w[i]));
  const f = lm.fit({ response: 'y', terms: ['A', 'x'], weights: w }, refs.data);
  assert.deepEqual(f.aliased.map(a => a.column), ['Alo']);
});

test('weights: a deliberate error (weights ignored) fails the reference', () => {
  const f = lm.fit({ response: 'y', terms: model.terms }, dataFor('positive'));
  assert.ok(!close(f.coefficients[1], refs.cases.positive.coef[1]));
});
