// Catalogue 12.9, tests added after review round 1 (tally/docs/jobs/partly-finish/c/REVIEW-12.9.md): every reported
// number against R, heavy censoring (35 of 50 censored), a covariate far from zero, a group with no failures, fixed
// scale, no intercept, the count rules at their edges, the normal's far tail. References: R 4.3.3, survival 3.5-8,
// tally/docs/jobs/partly-finish/c/refs/make-parametric2-refs.R -> refs-parametric2.json. Tolerances as in
// parametric-r.test.mjs; z, P, AIC and Wald limits are arithmetic on the same estimates (1e-6 relative).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { createParametric } from '../parametric.mjs';

const here = p => new URL(p, import.meta.url);
const R = JSON.parse(readFileSync(here('../../../docs/jobs/partly-finish/c/refs/refs-parametric2.json'), 'utf8'));
const ps = createParametric({ dist: await loadDist() });
const H = R.heavy, spec = { time: 'time', event: 'event', terms: ['x', 'grp'] };
const near = (got, want, tol, what) => assert.ok(Number.isFinite(got) && Math.abs(got - want) <= tol, `${what}: got ${got}, expected ${want}, difference ${Math.abs(got - want)} > ${tol}`);
const rel = (got, want, r, what) => near(got, want, r * Math.abs(want) + 1e-12, what);
const finiteOrNull = (o, path = 'result') => {
  if (typeof o === 'number') assert.ok(Number.isFinite(o), `${path} is ${o}`);
  else if (Array.isArray(o)) o.forEach((v, i) => finiteOrNull(v, `${path}[${i}]`));
  else if (o && typeof o === 'object') for (const k of Object.keys(o)) finiteOrNull(o[k], `${path}.${k}`);
};

for (const family of Object.keys(H.fits)) test(`12.9 review 3: ${family}, 70% censored: every reported number matches R`, () => {
  const ref = H.fits[family], f = ps.fit(H.data, { ...spec, family });
  assert.equal(f.ok, true, f.reason); assert.equal(f.events, ref.events); assert.equal(f.censored, ref.n - ref.events);
  ref.coef.forEach((b, j) => {
    const c = f.coefficients[j], se = ref.se[j];
    near(c.coef, b, 1e-7 * Math.abs(b) + 1e-6 * se, `${family} coef ${j}`); rel(c.se, se, 1e-5, `${family} se ${j}`); rel(c.z, ref.z[j], 1e-5, `${family} z ${j}`); rel(c.p, ref.p[j], 1e-4, `${family} p ${j}`);
    near(c.wald.lower, ref.waldLower[j], 1e-5 * se, `${family} Wald lower ${j}`); near(c.wald.upper, ref.waldUpper[j], 1e-5 * se, `${family} Wald upper ${j}`);
  });
  rel(f.scale.value, ref.scale, 1e-7, 'scale'); rel(f.scale.wald.lower, ref.scaleWald[0], 1e-5, 'scale Wald lower'); rel(f.scale.wald.upper, ref.scaleWald[1], 1e-5, 'scale Wald upper');
  rel(f.logLik, ref.logLik, 1e-10, 'logLik'); rel(f.logLikNull, ref.logLikNull, 1e-10, 'null logLik'); rel(f.aic, ref.aic, 1e-10, 'AIC');
  near(f.lrTest.chi2, ref.lrChi2, 1e-7, 'LR chi2'); assert.equal(f.lrTest.df, ref.lrDf); rel(f.lrTest.p, ref.lrP, 1e-6, 'LR P');
  const cx = f.coefficients[1], cg = f.coefficients[2];
  near(cx.lr.lower, ref.lrX[0], 2e-5 * ref.se[1], 'LR lower x'); near(cx.lr.upper, ref.lrX[1], 2e-5 * ref.se[1], 'LR upper x'); near(cg.lr.lower, ref.lrGrp[0], 2e-5 * ref.se[2], 'LR lower grp'); near(cg.lr.upper, ref.lrGrp[1], 2e-5 * ref.se[2], 'LR upper grp');
  if (family !== 'logistic') { // time ratio = exp(coefficient), with exp of the likelihood-ratio limits
    rel(cx.timeRatio.value, Math.exp(ref.coef[1]), 1e-6, 'time ratio'); rel(cx.timeRatio.lower, Math.exp(ref.lrX[0]), 1e-4, 'time ratio lower'); rel(cx.timeRatio.upper, Math.exp(ref.lrX[1]), 1e-4, 'time ratio upper');
    assert.ok(Math.abs(cx.timeRatio.lower - Math.exp(ref.waldLower[1])) > 1e-4, 'the time-ratio limits are the likelihood-ratio ones, not Wald');
  }
  finiteOrNull(f);
});

test('12.9 review 3: quantiles (log-logistic, logistic, Weibull): estimate, SE and Wald limits match R', () => {
  for (const family of Object.keys(H.quantile)) {
    const ref = H.quantile[family], q = ps.quantile(ps.fit(H.data, { ...spec, family }), ref.p, H.at);
    assert.equal(q.ok, true, family + ' ' + q.reason);
    rel(q.estimate, ref.estimate, 1e-7, family + ' estimate'); rel(q.se, ref.se, 1e-5, family + ' SE'); rel(q.wald.lower, ref.waldLower, 1e-5, family + ' Wald lower'); rel(q.wald.upper, ref.waldUpper, 1e-5, family + ' Wald upper');
    assert.ok(q.lr.lower < q.estimate && q.estimate < q.lr.upper);
  }
});

test('12.9 review 3: a scale fixed at 0.5, and a model without an intercept (R)', () => {
  const ref = H.fixedScale, f = ps.fit(H.data, { ...spec, family: 'weibull', scale: 0.5 });
  assert.equal(f.ok, true, f.reason); assert.equal(f.scale.value, 0.5); assert.equal(f.scale.fixed, true);
  ref.coef.forEach((b, j) => { near(f.coefficients[j].coef, b, 1e-7 * Math.abs(b) + 1e-6 * ref.se[j], 'fixed-scale coef ' + j); rel(f.coefficients[j].se, ref.se[j], 1e-5, 'fixed-scale se ' + j); });
  rel(f.logLik, ref.logLik, 1e-10, 'fixed-scale logLik'); rel(f.aic, ref.aic, 1e-10, 'fixed-scale AIC'); rel(f.lrTest.p, ref.lrP, 1e-6, 'fixed-scale LR P');
  const n = H.noIntercept, g = ps.fit(H.data, { ...spec, family: 'weibull', intercept: false });
  assert.equal(g.ok, true, g.reason); rel(g.logLik, n.logLik, 1e-10, 'no-intercept logLik'); rel(g.scale.value, n.scale, 1e-7, 'no-intercept scale');
  rel(g.coefficients.find(c => c.term === 'x').coef, n.coef[n.names.indexOf('x')], 1e-6, 'no-intercept x'); assert.equal(g.lrTest, null);
});

test('12.9 review 2: a covariate far from zero (Julian day) fits, and matches the centred fit in R', () => {
  const J = R.julian, f = ps.fit(J.data, { time: 'time', event: 'event', terms: ['day'], family: 'weibull' });
  assert.equal(f.ok, true, f.reason + ' ' + JSON.stringify(f.column ?? ''));
  const b = f.coefficients[1];
  near(b.coef, J.slope, 1e-6 * J.slopeSe, 'slope'); rel(b.se, J.slopeSe, 1e-5, 'slope SE'); rel(f.scale.value, J.scale, 1e-7, 'scale'); rel(f.logLik, J.logLik, 1e-10, 'logLik');
  near(f.coefficients[0].coef + b.coef * J.centre, J.interceptAtCentre, 1e-6, 'the line at the centre day');
  const q = ps.quantile(f, 0.5, { day: J.medianAt });
  assert.equal(q.ok, true, q.reason); rel(q.estimate, J.median, 1e-6, 'median at a day'); assert.ok(q.lr.lower < q.estimate && q.estimate < q.lr.upper);
  finiteOrNull(f);
});

test('12.9 review 1: a group with no failures has no finite estimate: said, with the one likelihood-ratio limit that exists (R)', () => {
  const N = R.noFailures;
  for (const [family, lower] of [['weibull', N.weibullLower], ['exponential', N.exponentialLower]]) {
    const f = ps.fit(N.data, { time: 'time', event: 'event', terms: ['g'], family });
    assert.equal(f.ok, true, f.reason);
    const c = f.coefficients.find(v => v.term === 'gb');
    assert.equal(c.coef, null); assert.equal(c.se, null); assert.equal(c.z, null); assert.equal(c.p, null); assert.equal(c.wald, null); assert.equal(c.timeRatio.value, null);
    near(c.lr.lower, lower, 1e-4, family + ' lower limit'); assert.equal(c.lr.upper, null); rel(c.timeRatio.lower, Math.exp(lower), 1e-4, 'time ratio lower'); assert.equal(c.timeRatio.upper, null);
    assert.ok(f.warnings.includes('coefficient_has_no_finite_estimate')); assert.deepEqual(f.notEstimable, ['gb']);
    finiteOrNull(f);
    const q = ps.quantile(f, 0.1, { g: 'b' });
    assert.equal(q.ok, false); assert.equal(q.reason, 'no-finite-estimate');
    assert.equal(ps.quantile(f, 0.1, { g: 'a' }).ok, true); // the group with failures still has its quantile
  }
});

test('12.9 review 3: the count rules at their edges: exactly two failures fit with a warning, exactly five without (R)', () => {
  const two = ps.fit(R.counts.two.data, { time: 'time', event: 'event' }), five = ps.fit(R.counts.five.data, { time: 'time', event: 'event' });
  assert.equal(two.ok, true, two.reason); assert.equal(two.events, 2); assert.ok(two.warnings.includes('fewer_than_5_failures'));
  rel(two.coefficients[0].coef, R.counts.two.coef, 1e-7, 'two failures intercept'); rel(two.scale.value, R.counts.two.scale, 1e-7, 'two failures scale');
  assert.equal(five.ok, true); assert.equal(five.events, 5); assert.ok(!five.warnings.includes('fewer_than_5_failures'));
  rel(five.coefficients[0].coef, R.counts.five.coef, 1e-7, 'five failures intercept'); rel(five.scale.value, R.counts.five.scale, 1e-7, 'five failures scale');
});

test('12.9 review 3: the normal far tail: a censored value 41.7 scale units out (R, pnorm on the log scale)', () => {
  const T = R.farTail, f = ps.fit({ time: T.time, event: T.event }, { time: 'time', event: 'event', family: 'gaussian', scale: 1 });
  assert.equal(f.ok, true, f.reason); rel(f.coefficients[0].coef, T.mu, 1e-7, 'mean'); rel(f.coefficients[0].se, T.se, 1e-5, 'SE'); rel(f.logLik, T.logLik, 1e-9, 'logLik');
});

test('12.9 review 10 and 11: typed arrays are read; no result holds Infinity', () => {
  const d = { time: Float64Array.from(H.data.time), event: Uint8Array.from(H.data.event), x: Float64Array.from(H.data.x), grp: H.data.grp };
  const a = ps.fit(d, spec), b = ps.fit(H.data, spec);
  assert.equal(a.ok, true, a.reason); assert.equal(a.logLik, b.logLik);
  const huge = ps.fit({ ...H.data, time: H.data.time.map(t => t * 1e300) }, spec);
  if (huge.ok) finiteOrNull(huge);
  const sep = ps.fit({ ...H.data, grp: H.data.event.map(e => (e ? 'failed' : 'not')) }, spec); // a factor that separates failures from the rest
  if (sep.ok) { finiteOrNull(sep); assert.ok(sep.warnings.includes('coefficient_has_no_finite_estimate')); }
});

// ---- added after review round 2 (REVIEW-12.9.md, A to C) ----

test('12.9 review round 2: beside a coefficient with no finite estimate, everything that is estimable is still given (R: the group with failures fitted alone)', () => {
  const N = R.noFailures, A = N.groupA;
  for (const [levels, withFailures] of [[{ a: 'a', b: 'b' }, 'a'], [{ a: 'trt', b: 'ctl' }, 'trt']]) { // second: the group without failures is the reference level
    const d = { ...N.data, g: N.data.g.map(v => levels[v]) };
    const f = ps.fit(d, { time: 'time', event: 'event', terms: ['g'], family: 'weibull' });
    assert.equal(f.ok, true, f.reason); assert.ok(f.warnings.includes('coefficient_has_no_finite_estimate'));
    rel(f.scale.value, A.scale, 1e-6, 'scale'); rel(f.scale.lr.lower, A.scaleLower, 2e-5, 'scale lower'); rel(f.scale.lr.upper, A.scaleUpper, 2e-5, 'scale upper');
    const q = ps.quantile(f, 0.1, { g: withFailures });
    assert.equal(q.ok, true, `${withFailures}: ${q.reason}`);
    rel(q.estimate, A.b10, 1e-6, 'B10'); rel(q.se, A.b10Se, 1e-4, 'B10 SE'); rel(q.lr.lower, A.b10Lower, 2e-4, 'B10 lower'); rel(q.lr.upper, A.b10Upper, 2e-4, 'B10 upper');
    assert.equal(ps.quantile(f, 0.1, { g: withFailures === 'a' ? 'b' : 'ctl' }).reason, 'no-finite-estimate');
    if (withFailures === 'a') { // the intercept is group a's own: estimable, with its numbers
      const b0 = f.coefficients[0]; rel(b0.coef, A.intercept, 1e-6, 'intercept'); rel(b0.se, A.interceptSe, 1e-4, 'intercept SE'); assert.ok(b0.lr.lower < b0.coef && b0.coef < b0.lr.upper);
      assert.deepEqual(f.notEstimable, ['gb']);
    } else assert.deepEqual(f.notEstimable.slice().sort(), ['(Intercept)', 'gtrt']);
    finiteOrNull(f); finiteOrNull(q);
  }
});

test('12.9 review round 2: a small fit where no coefficient has a finite estimate still answers quickly', () => {
  const d = { time: [3, 5, 6, 8, 9, 11, 12, 14, 15, 17, 18, 20, 21], event: [0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0, 0], x: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13], g: ['a', 'b', 'a', 'b', 'a', 'b', 'a', 'b', 'a', 'b', 'a', 'b', 'a'] };
  const t0 = Date.now(), f = ps.fit(d, { time: 'time', event: 'event', terms: ['x', 'g', 'x:g'], family: 'logistic' });
  assert.ok(Date.now() - t0 < 5000, `took ${Date.now() - t0} ms`);
  if (f.ok) finiteOrNull(f); else assert.equal(typeof f.reason, 'string');
});
