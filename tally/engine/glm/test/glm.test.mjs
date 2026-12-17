// GLM core against reference numbers (statsmodels, SciPy, one R output; numbers only, no code
// taken): refs.json is made by make-refs.py. Run: npm test (from tally/engine/glm).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { createGlm, lgamma, digamma, trigamma } from '../glm.mjs';

const here = p => new URL(p, import.meta.url);
const refs = new Map(JSON.parse(readFileSync(here('refs.json'), 'utf8')).cases.map(c => [c.id, c]));
const stored = new Map(JSON.parse(readFileSync(here('../../../docs/research/2026-11-followup/reference-values.json'), 'utf8')).cases.map(c => [c.id, c]));
const la = await loadLinalg(readFileSync(here('../../linalg/pkg/tally_linalg.wasm')));
const dist = await loadDist();
const glm = createGlm({ la, dist });

const close = (got, want, rel, abs = 1e-12) => Number.isFinite(got) && Math.abs(got - want) <= abs + rel * Math.abs(want);
// Lists every value of `got` that misses `want` (numbers, arrays and nested arrays).
function misses(label, got, want, rel, abs, out = []) {
  if (Array.isArray(want)) { assert.equal(got.length, want.length, label + ': length'); want.forEach((w, i) => misses(label + '[' + i + ']', got[i], w, rel, abs, out)); }
  else if (!close(got, want, rel, abs)) out.push(`${label}: got ${got}, expected ${want}`);
  return out;
}
const fitOf = id => { const c = refs.get(id); const f = glm.fit(c.model, c.data); assert.equal(f.ok, true, id + ': ' + f.reason); return [c, f]; };
const live = (f, key) => f[key].filter((_, j) => Number.isFinite(f.coefficients[j]));
const SIMPLE = ['coefficients', 'se', 'deviance', 'pearsonChi2', 'nullDeviance', 'dfResidual', 'logLik', 'aic', 'dispersion', 'theta', 'penalizedLogLik'];

test('every reference case: estimates, standard errors, p, deviance, Pearson, likelihood', () => {
  let values = 0;
  for (const [id, c] of refs) {
    const [, f] = fitOf(id), bad = [], { rel, abs } = c.tol;
    for (const key of SIMPLE) if (key in c.expect) { misses(key, f[key], c.expect[key], key === 'theta' ? c.tol.relTheta : rel, abs, bad); values += [].concat(c.expect[key]).length; }
    if (c.expect.p) { misses('p', f.pValues, c.expect.p, Math.max(rel, 1e-7), 1e-300, bad); values += c.expect.p.length; }
    if (c.expect.seJoint) misses('seJoint', f.seJoint, c.expect.seJoint, 1e-6, abs, bad);
    if (c.expect.seTheta) misses('seTheta', f.seTheta, c.expect.seTheta, 1e-6, abs, bad);
    if (c.expect.fitted) misses('fitted', f.fitted, c.expect.fitted, rel, abs, bad);
    if (c.expect.residualsDeviance) { misses('deviance residuals', f.residuals.deviance, c.expect.residualsDeviance, 1e-7, 1e-9, bad); misses('pearson residuals', f.residuals.pearson, c.expect.residualsPearson, 1e-7, 1e-9, bad); misses('leverage', f.leverage, c.expect.leverage, 1e-7, 1e-9, bad); }
    assert.deepEqual(bad, [], id);
  }
  assert.ok(refs.size === 19 && values > 150, 'cases ' + refs.size + ', values ' + values);
});

test('profile-likelihood limits and likelihood-ratio tests match SciPy profiles', () => {
  let n = 0;
  for (const [id, c] of refs) {
    if (!c.expect.profile) continue;
    const [, f] = fitOf(id), rows = glm.profile(f), bad = [];
    rows.forEach((r, j) => {
      misses('limits ' + r.name, [r.lower, r.upper], c.expect.profile[j], c.tol.relProfile, 1e-9, bad);
      assert.ok(r.lower < r.estimate && r.estimate < r.upper && !r.lowerOpen && !r.upperOpen, id + ' ' + r.name);
      if (c.expect.lr) misses('lr ' + r.name, r.lr.statistic, c.expect.lr[j], 1e-6, 1e-8, bad);
      if (c.expect.lrP) misses('lr p ' + r.name, r.lr.p, c.expect.lrP[j], 1e-6, 1e-300, bad);
      n += 2;
    });
    assert.deepEqual(bad, [], id);
  }
  assert.ok(n >= 60, 'limits checked: ' + n);
});

test('profile limits differ from Wald limits (deliberate error) and an unreached cutoff is reported open', () => {
  const [c, f] = fitOf('glm.binary.logit.profile'), rows = glm.profile(f);
  const wrong = rows.filter((r, j) => close(r.lower, c.expect.wald95[j][0], 1e-3) && close(r.upper, c.expect.wald95[j][1], 1e-3));
  assert.equal(wrong.length, 0, 'Wald limits given as profile limits must fail');
  const open = glm.profile(f, { which: 'x1', maxFactor: 0.5 })[0];
  assert.ok(open.lowerOpen && open.upperOpen && open.lower === -Infinity && open.upper === Infinity);
  const one = glm.profile(f, { which: ['x2'], level: 0.9 })[0];
  assert.ok(one.lower > rows[2].lower && one.upper < rows[2].upper, 'a 90% interval lies inside the 95% one');
});

test('nested-model tests: chi-squared, F with an estimated dispersion, joint Wald', () => {
  let [c, f] = fitOf('glm.binary.logit.profile');
  let small = glm.fit({ ...c.model, terms: ['x1'] }, c.data), r = glm.compare(small, f);
  assert.deepEqual(misses('lr', [r.difference, r.df, r.p], [c.expect.compare.difference, 2, c.expect.compare.p], 1e-8), []);
  assert.deepEqual(glm.compare(f, small), r, 'either order');
  const w = glm.wald(f, [[0, 0, 1, 0], [0, 0, 0, 1]]);
  assert.deepEqual(misses('wald', [w.W, w.p], [c.expect.wald.W, c.expect.wald.p], 1e-8), []);
  assert.equal(glm.wald(f, [[0, 0, 1, 0], [0, 0, 2, 0]]).reason, 'hypotheses-dependent');
  for (const id of ['glm.quasipoisson.offset', 'glm.gamma.log', 'glm.gamma.inverse', 'glm.inverseGaussian.inverseSquared', 'glm.inverseGaussian.log']) {
    [c, f] = fitOf(id);
    small = glm.fit({ ...c.model, terms: ['x'] }, c.data); r = glm.compare(small, f);
    assert.equal(r.type, 'F');
    assert.deepEqual(misses(id, [r.statistic, r.df1, r.df2, r.p], [c.expect.compare.F, c.expect.compare.df1, c.expect.compare.df2, c.expect.compare.p], 1e-7), []);
  }
  // Firth: the penalised likelihood-ratio test keeps the larger model's penalty
  for (const [id, terms] of [['glm.firth.logit.binary', ['x1']]]) {
    [c, f] = fitOf(id);
    r = glm.compare(glm.fit({ ...c.model, terms }, c.data), f);
    assert.deepEqual(misses(id, [r.difference, r.df, r.p], [c.expect.compare.difference, 2, c.expect.compare.p], 1e-6), []);
  }
  [c, f] = fitOf('glm.inverseGaussian.log');
  const other = glm.fit({ ...c.model, terms: ['g'] }, c.data);
  assert.throws(() => glm.compare(other, glm.fit({ ...c.model, terms: ['x'] }, c.data)), /same number/);
  assert.throws(() => glm.compare(glm.fit({ ...c.model, terms: [] }, c.data), glm.fit({ ...c.model, terms: ['x'], link: 'inverseSquared' }, c.data)), /differ in family, link/);
  const x2 = c.data.x.map(v => v * v);
  assert.throws(() => glm.compare(other, glm.fit({ ...c.model, terms: ['x', 'x2'] }, { ...c.data, x2 })), /not nested/);
});

test('quasi-binomial fly data: R glm output, t reference with residual df (SETTLED point 3)', () => {
  const [c, f] = fitOf('glm.quasibinomial.fly'), R = c.expect.R, rel = c.tol.relR;
  assert.deepEqual([...misses('coef', f.coefficients, R.coefficients, rel), ...misses('se', f.se, R.se, rel), ...misses('p', f.pValues, R.p, rel, 1e-300),
    ...misses('dispersion', f.dispersion, R.dispersion, rel)], []);
  assert.equal(f.statisticType, 't'); assert.equal(f.dfResidual, 41);
  assert.ok(close(f.pValues[1], 0.4587, 5e-4) && close(f.pValues[2], 0.0115, 5e-3));
  // deliberate error: the normal reference (statsmodels' default) gives 0.4544 and 0.0081 and must fail
  assert.ok(!close(c.expect.pNormal[1], f.pValues[1], 1e-3) && !close(c.expect.pNormal[2], f.pValues[2], 1e-2));
  assert.equal(f.logLik, null); assert.equal(f.aic, null);
});

test('stored cases G7.logistic.1 (TA-E-4), G11.poisson.1, G11.negbin.1', () => {
  let c = stored.get('G7.logistic.1'), e = c.expect;
  let f = glm.fit({ response: 'outcome', terms: ['age', 'exposed'], family: 'binomial' }, c.args[0]);
  assert.deepEqual(misses('G7', [...f.coefficients, ...f.se, f.pValues[2], f.logLik, Math.exp(f.coefficients[2])],
    [e.b0, e.bAge, e.bExposed, e.se0, e.seAge, e.seExposed, e.pExposed, e.logLik, e.ORexposed], 1e-9), []);
  assert.equal(f.coefficients[2].toFixed(6), '1.780757'); assert.equal(f.se[2].toFixed(5), '1.03663');
  assert.equal(f.pValues[2].toFixed(8), '0.08582716'); assert.equal(f.logLik.toFixed(5), '-11.96557');
  c = stored.get('G11.poisson.1'); e = c.expect;
  const data = { ...c.args[0], off: c.args[0].effort.map(Math.log) };
  f = glm.fit({ response: 'count', terms: ['cover'], family: 'poisson', offset: 'off' }, data);
  assert.deepEqual(misses('G11.poisson', [...f.coefficients, f.deviance, f.pearsonChi2], [e.b0, e.b1, e.deviance, e.pearsonChi2], 1e-9), []);
  // the stored SEs come from an IRLS run stopped at 1e-8, so they hold to 1e-7 only
  assert.deepEqual(misses('G11.poisson se', f.se, [e.se0, e.se1], 1e-7), []);
  e = stored.get('G11.negbin.1').expect;
  f = glm.fit({ response: 'count', terms: ['cover'], family: 'negativeBinomial', offset: 'off' }, data);
  assert.deepEqual(misses('G11.negbin', [...f.coefficients, f.theta, 1 / f.theta, f.logLik, ...f.se, f.seJoint[1]],
    [e.b0, e.b1, e.theta, e.alpha, e.logLik, e.se0_glm, e.se1_glm, e.se1_mle], 1e-5), []);
  // deliberate error: the two standard-error conventions differ and are not interchangeable
  assert.ok(!close(f.se[1], e.se1_mle, 1e-2));
});

test('expected against observed information (deliberate error): probit', () => {
  const [c, f] = fitOf('glm.binary.probit.information');
  assert.ok(f.se.some((s, j) => !close(s, c.expect.seObserved[j], 1e-4)), 'observed-information SEs must not pass as the engine\'s');
});

const sep = { x: [1, 2, 3, 4, 5, 6, 7, 8], z: [1, 0, 1, 1, 0, 0, 1, 0], y: [0, 0, 0, 0, 1, 1, 1, 1] };
test('glm.separation: a perfectly separated outcome is refused and the predictor named', () => {
  let f = glm.fit({ response: 'y', terms: ['z', 'x'], family: 'binomial' }, sep);
  assert.equal(f.ok, false); assert.equal(f.reason, 'separation');
  assert.deepEqual([f.separation.kind, f.separation.alone, f.separation.terms], ['complete', true, ['x']]);
  assert.ok(!('coefficients' in f), 'no estimate is returned');
  for (const link of ['probit', 'cloglog']) {
    f = glm.fit({ response: 'y', terms: ['z', 'x'], family: 'binomial', link }, sep);
    assert.deepEqual([f.reason, f.separation.terms], ['separation', ['x']], link);
  }
  f = glm.fit({ response: 'y', terms: ['x'], family: 'binomial' }, sep);
  assert.deepEqual([f.reason, f.separation.kind, f.separation.terms], ['separation', 'complete', ['x']]);
  // quasi-complete: a tie at the boundary
  const q = { x: [1, 2, 3, 4, 4, 5, 6, 7], y: [0, 0, 0, 0, 1, 1, 1, 1] };
  f = glm.fit({ response: 'y', terms: ['x'], family: 'binomial' }, q);
  assert.deepEqual([f.reason, f.separation.kind, f.separation.terms], ['separation', 'quasi', ['x']]);
  // a factor level with no events, with a covariate that overlaps
  const g = { g: ['a', 'a', 'a', 'a', 'b', 'b', 'b', 'b', 'c', 'c', 'c', 'c'], x: [1, 2, 3, 4, 1, 2, 3, 4, 1, 2, 3, 4], y: [0, 0, 0, 0, 0, 1, 0, 1, 1, 0, 1, 1] };
  f = glm.fit({ response: 'y', terms: ['x', 'g'], family: 'binomial' }, g);
  assert.deepEqual([f.reason, f.separation.kind, f.separation.alone, f.separation.terms], ['separation', 'quasi', true, ['g']]);
  // grouped data: one dose with every animal dead and the rest overlapping is still estimable
  const t = { d: [1, 2, 3, 4], s: [0, 3, 7, 10], m: [10, 10, 10, 10] };
  assert.equal(glm.fit({ response: 's', trials: 'm', terms: ['d'], family: 'binomial' }, t).ok, true);
  f = glm.fit({ response: 's', trials: 'm', terms: ['d'], family: 'binomial' }, { d: [1, 2, 3, 4], s: [0, 0, 10, 10], m: [10, 10, 10, 10] });
  assert.deepEqual([f.reason, f.separation.kind], ['separation', 'complete']);
  // separated only by two predictors together
  const two = { a: [0, 2, 0, 1, 3, 0, 2, 1, 2], b: [0, 0, 2, 1, 0, 3, 2, 2, 1], y: [0, 0, 0, 0, 1, 1, 1, 1, 1] }; // y = 1 when a + b is 3 or more
  f = glm.fit({ response: 'y', terms: ['a', 'b'], family: 'binomial' }, two);
  assert.deepEqual([f.reason, f.separation.alone, f.separation.terms], ['separation', false, ['a', 'b']]);
  assert.equal(glm.fit({ response: 'y', terms: ['x'], family: 'binomial' }, { x: [1, 2, 3], y: [1, 1, 1] }).reason, 'outcome-constant');
  // grouped data with a row of some successes: that row cannot move, so the separation is quasi-complete
  f = glm.fit({ response: 's', trials: 'm', terms: ['d'], family: 'binomial' }, { d: [1, 2, 3, 4, 5], s: [0, 0, 2, 5, 5], m: [5, 5, 5, 5, 5] });
  assert.deepEqual([f.reason, f.separation.kind], ['separation', 'quasi']);
});

test('no false alarm: one overlapping point, and a very strong effect, are fitted', () => {
  const y = [0, 0, 0, 1, 0, 1, 1, 1];
  const f = glm.fit({ response: 'y', terms: ['x'], family: 'binomial' }, { x: sep.x, y });
  assert.equal(f.ok, true);
  const strong = { x: [], y: [] };
  for (let i = 0; i < 400; i++) { strong.x.push(i / 400); strong.y.push(i < 196 || i === 203 ? 0 : i === 190 ? 1 : 1); }
  strong.y[190] = 1;
  const s = glm.fit({ response: 'y', terms: ['x'], family: 'binomial' }, strong);
  assert.equal(s.ok, true); assert.ok(s.coefficients[1] > 50 && Number.isFinite(s.se[1]));
});

test('no false alarm: one far row does not hide a real overlap (second reviewer\'s case)', () => {
  const data = { x: [0, 1, 2, 3, 4, 5, 5.005, 6, 7, 10000], y: [0, 0, 0, 0, 0, 1, 0, 1, 1, 1] };
  // SciPy 1.18.1 direct maximisation: coefficients and minus log-likelihood
  const want = { logit: [-33.405, 6.678, 1.40558], probit: [-16.276, 3.254, 1.40046], cloglog: [-26.80, 5.28, null] };
  for (const [link, [b0, b1, nll]] of Object.entries(want)) {
    const f = glm.fit({ response: 'y', terms: ['x'], family: 'binomial', link }, data);
    assert.equal(f.ok, true, link + ': ' + f.reason);
    assert.ok(close(f.coefficients[0], b0, 2e-3) && close(f.coefficients[1], b1, 2e-3), link + ' ' + f.coefficients);
    if (nll) assert.ok(close(-f.logLik, nll, 1e-5), link + ' ' + f.logLik);
  }
});

test('count models: a group of zeros is an estimate at the boundary; Firth fits it', () => {
  const c = refs.get('glm.firth.poisson.zeroGroup');
  for (const family of ['poisson', 'negativeBinomial']) {
    const f = glm.fit({ ...c.model, family, firth: false }, c.data);
    assert.deepEqual([f.ok, f.reason, f.separation.terms], [false, 'estimate-at-boundary', ['g']], family);
  }
  assert.equal(glm.fit(c.model, c.data).ok, true);
});

test('Firth closed forms: a 2 x 2 table is the table with a half added; one Poisson mean is (sum + 1/2) / n', () => {
  const [a, b, cc, d] = [7, 3, 0, 9]; // exposed events, exposed non-events, unexposed events, unexposed non-events
  const data = { x: [1, 1, 0, 0], s: [a, cc, 0, 0], m: [a + b, cc + d, 0, 0] };
  data.x = [1, 0]; data.s = [a, cc]; data.m = [a + b, cc + d];
  const f = glm.fit({ response: 's', trials: 'm', terms: ['x'], family: 'binomial', firth: true }, data);
  assert.ok(close(f.coefficients[1], Math.log((a + 0.5) * (d + 0.5) / ((b + 0.5) * (cc + 0.5))), 1e-9), 'log odds ratio ' + f.coefficients[1]);
  assert.ok(close(f.coefficients[0], Math.log((cc + 0.5) / (d + 0.5)), 1e-9));
  assert.equal(glm.fit({ response: 's', trials: 'm', terms: ['x'], family: 'binomial' }, data).reason, 'separation');
  const y = [0, 2, 1, 0, 4, 1];
  const p = glm.fit({ response: 'y', terms: [], family: 'poisson', firth: true }, { y });
  assert.ok(close(Math.exp(p.coefficients[0]), (8 + 0.5) / 6, 1e-10));
  // an outcome that never varies is refused by maximum likelihood and fitted by Firth: (0 + 1/2) / (n + 1)
  const never = glm.fit({ response: 'y', terms: [], family: 'binomial', firth: true }, { y: [0, 0, 0, 0, 0] });
  assert.ok(never.ok && close(1 / (1 + Math.exp(-never.coefficients[0])), 0.5 / 6, 1e-7));
  // deliberate error: the Firth estimate is not the maximum-likelihood one
  const [c, ff] = fitOf('glm.firth.logit.binary'), ml = glm.fit({ ...c.model, firth: false }, c.data);
  assert.ok(ml.coefficients.every((v, j) => !close(v, ff.coefficients[j], 1e-3)));
});

test('aliased columns, zero weights, offsets and trials', () => {
  const [c, f] = fitOf('glm.poisson.offset');
  const twice = c.data.x.map(v => 2 * v + 1);
  const a = glm.fit({ ...c.model, terms: ['x', 'twice', 'tr'] }, { ...c.data, twice });
  assert.deepEqual(a.aliased, [{ column: 'twice', term: 'twice' }]);
  assert.ok(Number.isNaN(a.coefficients[2]) && a.rank === 4 && a.dfResidual === f.dfResidual);
  assert.deepEqual(misses('aliased fit', live(a, 'coefficients'), f.coefficients, 1e-9), []);
  assert.deepEqual(misses('aliased se', live(a, 'se'), f.se, 1e-9), []);
  // a zero-weight row leaves the fit but keeps its fitted value
  const w = c.data.y.map((_, i) => (i === 3 ? 0 : 1));
  const drop = k => Object.fromEntries(Object.entries(c.data).map(([key, col]) => [key, col.filter((_, i) => i !== k)]));
  const z = glm.fit({ ...c.model, weights: w }, c.data), d = glm.fit(c.model, drop(3));
  assert.deepEqual(misses('zero weight', z.coefficients, d.coefficients, 1e-10), []);
  assert.ok(z.nUsed === 29 && Number.isFinite(z.fitted[3]) && Number.isNaN(z.residuals.deviance[3]));
  // an offset equal to a constant moves the intercept only
  const off2 = c.data.off.map(v => v + Math.log(7));
  const o = glm.fit({ ...c.model, offset: off2 }, c.data);
  assert.ok(close(o.coefficients[0], f.coefficients[0] - Math.log(7), 1e-9) && close(o.coefficients[1], f.coefficients[1], 1e-9) && close(o.deviance, f.deviance, 1e-9));
  // grouped binomial equals the same data one row per animal
  const g = { d: [1, 2, 3, 4], s: [1, 3, 6, 9], m: [10, 10, 10, 10] }, long = { d: [], y: [] };
  g.d.forEach((dv, i) => { for (let k = 0; k < g.m[i]; k++) { long.d.push(dv); long.y.push(k < g.s[i] ? 1 : 0); } });
  const fg = glm.fit({ response: 's', trials: 'm', terms: ['d'], family: 'binomial' }, g), fl = glm.fit({ response: 'y', terms: ['d'], family: 'binomial' }, long);
  assert.deepEqual(misses('grouped', [...fg.coefficients, ...fg.se], [...fl.coefficients, ...fl.se], 1e-9), []);
});

test('convergence is reported: iteration limit, step halving, no overdispersion', () => {
  const [c, f] = fitOf('glm.gamma.inverse');
  assert.ok(f.converged && f.iterations < 30);
  assert.deepEqual([glm.fit({ ...c.model, control: { maxit: 2 } }, c.data).ok, glm.fit({ ...c.model, control: { maxit: 2 } }, c.data).reason], [false, 'not-converged']);
  // inverse link with a steep slope: full steps leave the region mu > 0, halving brings them back
  const x = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], y = [0.11, 0.1, 0.13, 0.2, 0.33, 0.5, 1.2, 2.6, 9, 60];
  const h = glm.fit({ response: 'y', terms: ['x'], family: 'gamma', link: 'inverse' }, { x, y });
  assert.ok(h.ok ? h.fitted.every(v => v > 0) : ['no-valid-step', 'not-converged'].includes(h.reason), 'either a valid fit or a stated reason');
  // creeping fits (complementary log-log with a wide offset; found by the two reviewers' sweeps): Fisher
  // scoring needed more than 100 and more than 200 iterations; with Newton steps both end at the SciPy maximum
  for (const slow of JSON.parse(readFileSync(here('slow-case.json'), 'utf8')).cases) {
    const sf = glm.fit(slow.model, slow.data);
    assert.equal(sf.ok, true, slow.id + ': ' + sf.reason); assert.ok(sf.iterations < 40, slow.id + ' iterations ' + sf.iterations);
    assert.deepEqual(misses(slow.id, sf.coefficients, slow.expect.coefficients, 1e-8, 1e-10), []);
    assert.ok(close(-sf.logLik, slow.expect.negLogLik, 1e-11), slow.id);
  }
  // counts less variable than Poisson: theta has no finite maximum
  const u = glm.fit({ response: 'y', terms: ['x'], family: 'negativeBinomial' }, { x: [1, 2, 3, 4, 5, 6, 7, 8], y: [2, 3, 3, 4, 5, 5, 6, 7] });
  assert.deepEqual([u.ok, u.reason], [false, 'no-overdispersion']);
  const sat = glm.fit({ response: 'y', terms: ['x'], family: 'gamma', dispersion: undefined }, { x: [1, 2], y: [1, 3] });
  assert.equal(sat.reason, 'no-residual-df');
});

test('bad input is refused with a message', () => {
  const d = { y: [0, 1, 2, 3], x: [1, 2, 3, 4], m: [1, 1, 1, 1] };
  const t = (model, re) => assert.throws(() => glm.fit({ response: 'y', terms: ['x'], ...model }, d), re);
  t({ family: 'normal' }, /unknown family/); t({ family: 'poisson', link: 'logit' }, /no "logit" link/);
  t({ family: 'binomial' }, /between 0 and 1/); t({ family: 'binomial', trials: 'm' }, /between 0 and its trials/);
  t({ family: 'gamma' }, /above 0/); t({ family: 'poisson', weights: [1, -1, 1, 1] }, /0 or more/);
  t({ family: 'poisson', offset: [0, 0, NaN, 0] }, /finite/); t({ family: 'gamma', firth: true }, /Firth/);
  t({ family: 'poisson', theta: 2 }, /theta/); t({ family: 'poisson', dispersion: 'fixed' }, /dispersion/);
  assert.throws(() => glm.fit({ response: 'y', terms: ['x'], family: 'poisson' }, { y: [1, -2], x: [1, 2] }), /count must be 0 or more/);
  assert.throws(() => glm.profile({ ok: true }), /needs a fit/);
  // units given (one row per unit) since job glm-units: without them the fit also warns that it took every row as a separate unit
  assert.deepEqual(glm.fit({ response: 'y', terms: ['x'], family: 'poisson', units: [1, 2, 3, 4] }, { y: [0.5, 1.5, 2, 4.2], x: [1, 2, 3, 4] }).warnings, ['non-integer-response']);
  assert.deepEqual(glm.fit({ response: 'y', terms: ['x'], family: 'poisson', units: [1, 2, 3, 4] }, { y: [0, 1, 2, 4], x: [1, 2, 3, 4] }).warnings, []);
});

test('log-gamma, digamma and trigamma at known values', () => {
  const g = 0.5772156649015329;
  assert.deepEqual(misses('special', [lgamma(0.5), lgamma(1), lgamma(10), lgamma(100.5), digamma(1), digamma(0.5), digamma(30), trigamma(1), trigamma(0.5), trigamma(40)],
    [0.5 * Math.log(Math.PI), 0, Math.log(362880), 361.43554046777757, -g, -g - 2 * Math.log(2), 3.384438132685525, Math.PI ** 2 / 6, Math.PI ** 2 / 2, 0.025315103841291032] /* SciPy 1.18.1 for the three long ones */, 1e-13, 1e-14), []);
});

test('separation against linear programming: every random dataset, three links', () => {
  const sets = JSON.parse(readFileSync(here('separation-refs.json'), 'utf8')).cases, count = { none: 0, quasi: 0, complete: 0 }, bad = [];
  for (const link of ['logit', 'probit', 'cloglog']) sets.forEach((s, k) => {
    const data = { y: s.y }, terms = s.X[0].map((_, j) => 'x' + j);
    terms.forEach((name, j) => { data[name] = s.X.map(r => r[j]); });
    const f = glm.fit({ response: 'y', terms, family: 'binomial', link }, data);
    const got = f.ok ? 'none' : f.reason === 'separation' ? f.separation.kind : f.reason;
    if (got !== s.truth) bad.push(link + ' ' + k + ': ' + s.truth + ' -> ' + got);
    count[s.truth]++;
  });
  assert.deepEqual(bad, []);
  assert.ok(count.none >= 90 && count.quasi >= 30 && count.complete >= 300, JSON.stringify(count));
});

test('glm.separation.plannedFirth: the sealed default step fits Firth on separation and says so; without it, refused', async () => {
  const { SEPARATION_PLAN_DEFAULT } = await import('../glm.mjs');
  assert.equal(SEPARATION_PLAN_DEFAULT, 'firth');
  const model = { response: 'y', terms: ['x'], family: 'binomial' };
  // planned step: Firth, flagged, equal to a direct Firth fit
  const f = glm.fit({ ...model, onSeparation: SEPARATION_PLAN_DEFAULT }, sep), direct = glm.fit({ ...model, firth: true }, sep);
  assert.equal(f.ok, true); assert.equal(f.method, 'firth');
  assert.deepEqual(f.fallback, { from: 'ml', trigger: 'separation', kind: 'complete', alone: true, terms: ['x'], planned: true });
  assert.ok(f.warnings.includes('firth-fitted-toward-half'));
  f.coefficients.forEach((v, j) => assert.ok(close(v, direct.coefficients[j], 1e-12)));
  assert.ok(f.coefficients.every(Number.isFinite) && f.se.every(Number.isFinite));
  const pr = glm.profile(f, { which: 'x' })[0], prd = glm.profile(direct, { which: 'x' })[0];
  assert.ok(close(pr.lower, prd.lower, 1e-9) && close(pr.upper, prd.upper, 1e-9), 'profile limits on the penalised likelihood');
  // quasi-complete separation by a factor level: Firth too
  const g = { g: ['a', 'a', 'a', 'a', 'b', 'b', 'b', 'b', 'c', 'c', 'c', 'c'], x: [1, 2, 3, 4, 1, 2, 3, 4, 1, 2, 3, 4], y: [0, 0, 0, 0, 0, 1, 0, 1, 1, 0, 1, 1] };
  const q = glm.fit({ response: 'y', terms: ['x', 'g'], family: 'binomial', onSeparation: 'firth' }, g);
  assert.deepEqual([q.ok, q.method, q.fallback.kind, q.fallback.terms], [true, 'firth', 'quasi', ['g']]);
  // no separation: the planned step is not used, the maximum-likelihood fit is returned unchanged
  const ok = { x: [1, 2, 3, 4, 5, 6, 7, 8], y: [0, 1, 0, 0, 1, 0, 1, 1] };
  const a = glm.fit({ ...model, onSeparation: 'firth' }, ok), b = glm.fit(model, ok);
  assert.equal(a.method, undefined); assert.equal(a.fallback, undefined);
  a.coefficients.forEach((v, j) => assert.equal(v, b.coefficients[j]));
  // left out (or removed by the user): refused, predictor named, no estimate
  for (const m of [model, { ...model, onSeparation: 'refuse' }]) {
    const r = glm.fit(m, sep);
    assert.deepEqual([r.ok, r.reason, r.fallback, r.separation.terms], [false, 'separation', 'none-planned', ['x']]);
    assert.ok(!('coefficients' in r));
  }
  // probit and cloglog: no Firth is built, so refused even when Firth is planned; the link is never switched
  for (const link of ['probit', 'cloglog']) {
    const r = glm.fit({ ...model, link, onSeparation: 'firth' }, sep);
    assert.deepEqual([r.ok, r.reason, r.fallback], [false, 'separation', 'not-available'], link);
  }
  assert.throws(() => glm.fit({ ...model, onSeparation: 'yes' }, sep), /onSeparation/);
});

// Extreme and degenerate input returns a refusal or a fit, never an exception (results A3 reviewer, 19 November 2026):
// the first-step halving read the linear predictor of an invalid step (no eta) and threw at glm.mjs:305.
test('extreme counts: a refusal with a code, not a throw', () => {
  const huge = glm.fit({ response: 'y', terms: [], family: 'poisson' }, { y: [1e308, 1e308, 1, 2] });
  assert.equal(huge.ok, false);
  assert.equal(huge.reason, 'no-valid-step');
  const inv = glm.fit({ response: 'y', terms: ['x'], family: 'gamma', link: 'inverse' }, { y: [1e9, 2e9, 3, 4, 5, 6], x: [1, 2, 3, 4, 5, 6] });
  assert.ok(inv.ok || typeof inv.reason === 'string');
  if (inv.ok) assert.doesNotThrow(() => glm.profile(inv, {}));
});

test('negative binomial on counts 1e9, 2e9, 3, 4, 5, 6 (two groups, intercept only, with an offset): a fit or a coded refusal', () => {
  const y = [1e9, 2e9, 3, 4, 5, 6], g = ['a', 'a', 'a', 'b', 'b', 'b'], off = Array(6).fill(0);
  for (const terms of [[], ['g']]) {
    let f;
    assert.doesNotThrow(() => { f = glm.fit({ response: 'y', terms, family: 'negativeBinomial', offset: 'off' }, { y, g, off }); });
    assert.ok(f.ok ? Number.isFinite(f.theta) && f.theta > 0 : typeof f.reason === 'string');
  }
});

test('degenerate counts (all zeros, one observation, a huge constant) give codes, not exceptions', () => {
  for (const family of ['poisson', 'negativeBinomial']) {
    for (const y of [[0, 0, 0, 0, 0, 0], [5], [1e9, 1e9, 1e9, 1e9], [1e12, 1, 1e12, 1]]) {
      let f;
      assert.doesNotThrow(() => { f = glm.fit({ response: 'y', terms: [], family }, { y }); }, JSON.stringify([family, y]));
      assert.ok(f.ok || typeof f.reason === 'string');
    }
  }
  assert.equal(glm.fit({ response: 'y', terms: [], family: 'negativeBinomial' }, { y: [0, 0, 0, 0, 0, 0] }).reason, 'estimate-at-boundary');
  assert.equal(glm.fit({ response: 'y', terms: [], family: 'negativeBinomial' }, { y: [5] }).reason, 'no-overdispersion');
});

test('AIC convention is named, and every fit says what a reference covers (validated, unvalidated)', () => {
  const [, g] = fitOf('glm.gamma.log'), [, ig] = fitOf('glm.inverseGaussian.log');
  for (const f of [g, ig]) {
    assert.equal(f.aicConvention, 'statsmodels');
    assert.ok(close(f.aic, -2 * f.logLik + 2 * f.rank, 1e-12));           // the dispersion is not counted
    assert.ok(!close(f.aic, -2 * f.logLik + 2 * (f.rank + 1), 1e-8));       // R's +1 would miss the reference
  }
  const [, nb] = fitOf('glm.negbin.offset');
  assert.equal(nb.aicConvention, 'R=statsmodels'); assert.ok(close(nb.aic, -2 * nb.logLik + 2 * (nb.rank + 1), 1e-12)); // theta counted
  assert.equal(fitOf('glm.quasipoisson.offset')[1].aicConvention, null);
  const [, po] = fitOf('glm.poisson.offset');
  assert.equal(po.validated, 'reference'); assert.equal(po.unvalidated, undefined); // fitted now R-checked (glm-r.test.mjs)
  assert.equal(g.validated, 'reference'); assert.equal(g.unvalidated, undefined); // residuals, leverage, fitted R-checked
  assert.equal(fitOf('glm.binom.logit.grouped')[1].unvalidated, undefined); // binomial aic R-checked
  const [, fl] = fitOf('glm.firth.logit.binary');
  assert.equal(fl.validated, 'reference'); assert.equal(fl.aicConvention, null); assert.ok(['deviance', 'nullDeviance', 'pearsonChi2', 'pValues', 'logLik', 'aic'].every(k => fl.unvalidated.includes(k)));
  const nbf = fitOf('glm.negbin.fixedTheta')[1]; assert.ok(['aic', 'nullDeviance', 'pValues'].every(k => nbf.unvalidated.includes(k)));
  assert.ok(['deviance', 'nullDeviance', 'pearsonChi2'].every(k => !fitOf('glm.quasipoisson.offset')[1].unvalidated.includes(k))); // R-checked
  assert.ok(['deviance', 'nullDeviance', 'pearsonChi2'].every(k => glm.fit(refs.get('glm.quasibinomial.fly').model, refs.get('glm.quasibinomial.fly').data).unvalidated.includes(k))); // quasi-binomial: not
  const c = refs.get('glm.quasibinomial.fly'), qp = glm.fit({ ...c.model, link: 'probit' }, c.data);
  assert.equal(qp.ok, true); assert.equal(qp.validated, 'selfOnly');      // no case for quasi-binomial probit
  const fp = refs.get('glm.firth.poisson.zeroGroup');
  const big = glm.fit(fp.model, fp.data), small = glm.fit({ ...fp.model, terms: fp.model.terms.slice(0, 1) }, fp.data);
  assert.equal(glm.compare(small, big).unvalidated, true);
  const pr = refs.get('glm.binom.probit.grouped'); assert.equal(glm.compare(glm.fit({ ...pr.model, terms: ['x'] }, pr.data), glm.fit(pr.model, pr.data)).unvalidated, true); // no case for probit compare                 // penalised LR test: reference for binomial logit only
  assert.equal(glm.compare(fitOf('glm.binary.logit.profile')[1], glm.fit({ ...refs.get('glm.binary.logit.profile').model, terms: ['x1'] }, refs.get('glm.binary.logit.profile').data)).unvalidated, undefined);
});

test('dispersionFloor: a quasi-Poisson dispersion never below the floor; standard errors, F and profile follow it', () => {
  const d = { y: [4, 5, 4, 5, 8, 9, 8, 9, 5, 4, 9, 8], g: [0, 0, 0, 0, 1, 1, 1, 1, 0, 0, 1, 1] }, m = { response: 'y', terms: ['g'], family: 'poisson', dispersion: 'estimate' };
  const raw = glm.fit(m, d), fl = glm.fit({ ...m, dispersionFloor: 1 }, d), po = glm.fit({ response: 'y', terms: ['g'], family: 'poisson' }, d);
  assert.ok(raw.dispersion < 0.1); assert.equal(fl.dispersion, 1); assert.equal(fl.dispersionFloored, true); assert.equal(fl.dispersionUnfloored, raw.dispersion); assert.equal('dispersionFloor' in raw, false);
  assert.ok(close(fl.se[1], po.se[1], 1e-12) && close(fl.se[1], raw.se[1] / Math.sqrt(raw.dispersion), 1e-12), 'se at dispersion 1 is the Poisson se');
  const s0 = { response: 'y', terms: [], family: 'poisson', dispersion: 'estimate' };
  const c = glm.compare(glm.fit({ ...s0, dispersionFloor: 1 }, d), fl), cr = glm.compare(glm.fit(s0, d), raw);
  assert.ok(close(c.statistic, cr.statistic * raw.dispersion, 1e-12), 'F is divided by the floored dispersion'); assert.ok(c.p > cr.p);
  const pf = glm.profile(fl, { which: ['g'] })[0], pr = glm.profile(raw, { which: ['g'] })[0];
  assert.ok(pf.lower < pr.lower && pf.upper > pr.upper, 'the profile interval is wider with the floor');
  // a dispersion above the floor is left alone
  const over = { y: [0, 9, 1, 14, 2, 30, 0, 21], g: [0, 0, 0, 0, 1, 1, 1, 1] }, a = glm.fit(m, over), b = glm.fit({ ...m, dispersionFloor: 1 }, over);
  assert.ok(a.dispersion > 1); assert.equal(b.dispersion, a.dispersion); assert.equal(b.dispersionFloored, false);
  assert.throws(() => glm.fit({ response: 'y', terms: ['g'], family: 'poisson', dispersionFloor: 1 }, d), /dispersionFloor/);
  assert.throws(() => glm.fit({ ...m, dispersionFloor: -1 }, d), /dispersionFloor/);
});

test('profile reference { scale, df }: the LR over the scale on F(1, df), limits at t squared times the scale', () => {
  const d = { y: [2, 31, 7, 44, 9, 120, 3, 60], g: [0, 0, 0, 0, 1, 1, 1, 1] }, f = glm.fit({ response: 'y', terms: ['g'], family: 'negativeBinomial' }, d);
  assert.equal(f.ok, true, f.reason);
  const plain = glm.profile(f, { which: ['g'] })[0], ref = glm.profile(f, { which: ['g'], reference: { scale: 1.5, df: 5 } })[0];
  assert.ok(close(ref.lr.statistic, plain.lr.statistic / 1.5, 1e-9), 'the statistic is divided by the scale');
  assert.ok(close(ref.lr.p, dist.fSf(plain.lr.statistic / 1.5, 1, 5), 1e-9) && ref.lr.type === 'F' && ref.lr.df2 === 5);
  assert.ok(ref.lower < plain.lower && ref.upper > plain.upper, 'wider than the chi-squared interval');
  // at each limit the plain statistic equals t(0.975, 5)^2 x 1.5: checked by a profile whose level is set to hit that cutoff
  const z = Math.sqrt(1.5) * dist.tInv(0.975, 5), level = 1 - 2 * dist.normSf(z), same = glm.profile(f, { which: ['g'], level })[0];
  assert.ok(close(same.lower, ref.lower, 1e-7) && close(same.upper, ref.upper, 1e-7), 'the same limits as a chi-squared profile at the matching level');
  // deliberate error: the scale left out gives other limits
  const noScale = glm.profile(f, { which: ['g'], reference: { scale: 1, df: 5 } })[0];
  assert.ok(Math.abs(noScale.upper - ref.upper) > 1e-3);
  assert.throws(() => glm.profile(f, { reference: { scale: 0.5, df: 5 } }), /reference/);
  assert.throws(() => glm.profile(glm.fit({ response: 'y', terms: ['g'], family: 'poisson', dispersion: 'estimate' }, d), { reference: { scale: 1, df: 5 } }), /reference/);
});
