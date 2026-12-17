// The supernodal path against R lme4 and lmerTest on one large crossed design beyond the dense limit:
// 1,700 x 60 levels (1,694 seen), 10,000 rows, random intercepts on both, REML and ML (sparse-data.mjs;
// make-sparse-refs.R regenerates the same data and writes sparse-refs.json). Estimates, SE, variances,
// criteria, AIC, BIC, BLUPs and conditional SDs to 1e-6 relative; lmerTest's Satterthwaite df, from a
// numerical Hessian, to 1e-4. Run: npm test (from tally/engine/mixed).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { createMixed, DENSE_MAX } from '../mixed.mjs';
import { crossed } from './sparse-data.mjs';

const here = p => new URL(p, import.meta.url);
const la = await loadLinalg(readFileSync(here('../../linalg/pkg/tally_linalg.wasm')));
const mixed = createMixed({ la, dist: await loadDist() });
const R = JSON.parse(readFileSync(here('sparse-refs.json'), 'utf8'));
const close = (label, x, y, tol) => assert.ok(Math.abs(x - y) <= tol * Math.max(1, Math.abs(y)), `${label}: Tally ${x}, R ${y}`);
const each = (label, xs, ys, tol) => { assert.equal(xs.length, ys.length, label); xs.forEach((x, i) => close(`${label}[${i}]`, x, ys[i], tol)); return xs.length; };

const d = crossed(R.args.seed, R.args.ng, R.args.nh, R.args.rows);
const model = { response: 'y', terms: ['arm', 't'], random: [{ group: 'g' }, { group: 'h' }] };
test('data match the R script', () => {
  assert.equal(d.y.length, R.n);
  close('sum of y', d.y.reduce((s, v) => s + v, 0), R.ysum, 1e-12);
});
test('large crossed design, REML: supernodal by default, equal to lme4 and lmerTest', () => {
  const f = mixed.fit(model, d);
  assert.equal(f.ok, true, f.reason); assert.equal(f.size.algebra, 'supernodal'); assert.ok(f.size.q > DENSE_MAX);
  assert.equal(f.size.q, R.levels.g + R.levels.h);
  const rr = R.reml, T = 1e-6; let n = 0;
  n += each('fixef', f.coefficients, rr.fixef, T); n += each('se', f.se, rr.se, T);
  close('var g', f.varcomp[0].cov[0][0], rr.varcomp['g.(Intercept)'], T); close('var h', f.varcomp[1].cov[0][0], rr.varcomp['h.(Intercept)'], T);
  close('sigma2', f.sigma2, rr.varcomp['Residual.NA'], T); close('REML criterion', f.criterion, rr.remlCrit, T); n += 4;
  const re = mixed.ranef(f), byName = (k, lev) => { const i = re[k].levels.indexOf(lev); assert.ok(i >= 0, lev); return i; };
  n += each('ranef g', rr.ranefG.levels.map(l => re[0].values[byName(0, l)][0]), rr.ranefG.value, T);
  n += each('condSd g', rr.ranefG.levels.map(l => re[0].condSd[byName(0, l)][0]), rr.ranefG.condSd, T);
  n += each('ranef h', rr.ranefH.levels.map(l => re[1].values[byName(1, l)][0]), rr.ranefH.value, T);
  n += each('condSd h', rr.ranefH.levels.map(l => re[1].condSd[byName(1, l)][0]), rr.ranefH.condSd, T);
  f.names.forEach((_, j) => {
    const row = f.names.map((_, i) => (i === j ? 1 : 0)), s = mixed.test(f, [row], { df: 'satterthwaite' });
    assert.equal(s.ok, true, s.reason);
    close(`sat df ${j}`, s.ddf, rr.satDf[j], 1e-4); close(`sat t ${j}`, Math.sign(f.coefficients[j]) * Math.sqrt(s.F), rr.satT[j], T); n += 2;
  });
  assert.ok(f.tests.every(t => t.ok && t.method === 'kenward-roger')); // Kenward-Roger runs too (not checked by R here: pbkrtest needs n-by-n matrices)
  console.log(`  ${n} values against lme4 / lmerTest`);
});
test('large crossed design, ML: equal to lme4', () => {
  const f = mixed.fit({ ...model, method: 'ML' }, d), rr = R.ml, T = 1e-6;
  assert.equal(f.ok, true, f.reason); assert.equal(f.size.algebra, 'supernodal');
  each('fixef', f.coefficients, rr.fixef, T);
  close('var g', f.varcomp[0].cov[0][0], rr.varcomp['g.(Intercept)'], T); close('var h', f.varcomp[1].cov[0][0], rr.varcomp['h.(Intercept)'], T);
  close('sigma2', f.sigma2, rr.varcomp['Residual.NA'], T); close('deviance', f.criterion, rr.deviance, T); close('AIC', f.aic, rr.aic, T); close('BIC', f.bic, rr.bic, T);
});
