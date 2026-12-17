// Catalogue 12.9: parametric survival (accelerated failure time and location-scale families) for ordinary
// right-censored times. Reference numbers: R 4.3.3, survival 3.5-8 survreg (numbers only), and likelihood-ratio
// limits found in R by refitting with the parameter held fixed: tally/docs/jobs/partly-finish/c/refs/
// make-parametric-refs.R -> refs-parametric.json.
// Tolerances: survreg was run to a relative tolerance of 1e-13, so coefficients and scale agree to 1e-7, the
// log-likelihood to 1e-10, the covariance to 1e-5. Likelihood-ratio limits come from root-finding on both sides:
// 2e-5 of the estimate's standard error scale; the quantile limits in R sit on a nested one-dimensional search: 2e-4.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { createParametric } from '../parametric.mjs';

const here = p => new URL(p, import.meta.url);
const R = JSON.parse(readFileSync(here('../../../docs/jobs/partly-finish/c/refs/refs-parametric.json'), 'utf8'));
const dist = await loadDist();
const ps = createParametric({ dist });
const data = R.data, spec = { time: 'time', event: 'event', terms: ['x', 'grp'] };
const near = (got, want, tol, what) => assert.ok(Number.isFinite(got) && Math.abs(got - want) <= tol, `${what}: got ${got}, expected ${want}, difference ${Math.abs(got - want)} > ${tol}`);
const noNaN = (o, path = 'result') => {
  if (typeof o === 'number') assert.ok(!Number.isNaN(o), `${path} is NaN`);
  else if (Array.isArray(o)) o.forEach((v, i) => noNaN(v, `${path}[${i}]`));
  else if (o && typeof o === 'object') for (const k of Object.keys(o)) noNaN(o[k], `${path}.${k}`);
};

for (const family of Object.keys(R.fits)) test(`12.9 ${family}: coefficients, scale, log-likelihood, covariance and the overall test match survreg`, () => {
  const ref = R.fits[family], f = ps.fit(data, { ...spec, family });
  assert.equal(f.ok, true, f.reason); assert.equal(f.analysis, 'parametric-survival'); assert.equal(f.family, family);
  assert.equal(f.n, ref.n); assert.equal(f.events, ref.events); assert.equal(f.censored, ref.n - ref.events);
  assert.deepEqual(f.coefficients.map(c => c.term), ref.names);
  ref.coef.forEach((b, j) => { near(f.coefficients[j].coef, b, 1e-7 * Math.abs(b) + 1e-9, `${family} ${ref.names[j]}`); near(f.coefficients[j].se, Math.sqrt(ref.vcov[j][j]), 1e-5 * Math.sqrt(ref.vcov[j][j]), `${family} se ${ref.names[j]}`); });
  near(f.scale.value, ref.scale, 1e-7 * ref.scale, family + ' scale'); near(f.logLik, ref.logLik, 1e-10 * Math.abs(ref.logLik), family + ' logLik'); near(f.logLikNull, ref.logLikNull, 1e-10 * Math.abs(ref.logLikNull), family + ' null logLik');
  const k = ref.vcov.length; // survreg: coefficients then log(scale); the exponential has no scale row
  for (let i = 0; i < k; i++) for (let j = 0; j < k; j++) near(f.vcov[i][j], ref.vcov[i][j], 1e-5 * Math.sqrt(ref.vcov[i][i] * ref.vcov[j][j]), `${family} vcov ${i},${j}`);
  assert.equal(f.vcov.length, k);
  near(f.lrTest.chi2, 2 * (ref.logLik - ref.logLikNull), 1e-7, family + ' LR chi2'); assert.equal(f.lrTest.df, 2);
  if (family === 'weibull') near(f.shape, 1 / ref.scale, 1e-7 / ref.scale, 'shape');
  if (family === 'exponential') { assert.equal(f.scale.value, 1); assert.equal(f.scale.fixed, true); }
  assert.equal('timeRatio' in f.coefficients[1], ['weibull', 'exponential', 'lognormal', 'loglogistic'].includes(family));
  noNaN(f);
});

test('12.9 likelihood-ratio limits of the coefficients and the scale match limits found in R by refitting (Weibull, log-normal)', () => {
  for (const family of ['weibull', 'lognormal']) {
    const f = ps.fit(data, { ...spec, family }), ref = R.lr[family];
    for (const term of ['x', 'grptrt']) {
      const c = f.coefficients.find(v => v.term === term), tol = 2e-5 * c.se;
      near(c.lr.lower, ref[term].lower, tol, `${family} ${term} lower`); near(c.lr.upper, ref[term].upper, tol, `${family} ${term} upper`);
      assert.ok(c.wald.lower < c.coef && c.coef < c.wald.upper);
    }
    near(f.scale.lr.lower, ref.scale.lower, 2e-5 * ref.scale.estimate, family + ' scale lower'); near(f.scale.lr.upper, ref.scale.upper, 2e-5 * ref.scale.estimate, family + ' scale upper');
  }
});

test('12.9 Bp life: B10 and the median at stated covariate values, with likelihood-ratio limits (R)', () => {
  for (const [id, family, p] of [['weibull.b10', 'weibull', 0.1], ['weibull.median', 'weibull', 0.5], ['lognormal.b10', 'lognormal', 0.1]]) {
    const f = ps.fit(data, { ...spec, family }), ref = R.quantile[id], q = ps.quantile(f, p, R.at);
    assert.equal(q.ok, true, id + ' ' + q.reason); assert.equal(q.analysis, 'parametric-survival-quantile'); assert.equal(q.p, p);
    near(q.estimate, ref.estimate, 1e-7 * ref.estimate, id + ' estimate'); near(q.seLog, ref.seLog, 1e-5 * ref.seLog, id + ' SE (log)');
    near(q.lr.lower, ref.lower, 2e-4 * ref.estimate, id + ' lower'); near(q.lr.upper, ref.upper, 2e-4 * ref.estimate, id + ' upper');
    noNaN(q);
  }
});

test('12.9 a life test without covariates: shape, characteristic life and B10 (R); B10 needs no covariate values', () => {
  const s = R.small, f = ps.fit(s.data, { time: 'time', event: 'event', family: 'weibull' });
  assert.equal(f.ok, true, f.reason); assert.equal(f.events, 13); assert.equal(f.n, 20);
  near(f.shape, s.shape, 1e-7 * s.shape, 'shape'); near(f.characteristicLife, s.characteristicLife, 1e-7 * s.characteristicLife, 'characteristic life');
  const q = ps.quantile(f, 0.1);
  near(q.estimate, s.b10.estimate, 1e-7 * s.b10.estimate, 'B10'); near(q.lr.lower, s.b10.lower, 2e-4 * s.b10.estimate, 'B10 lower'); near(q.lr.upper, s.b10.upper, 2e-4 * s.b10.estimate, 'B10 upper');
  assert.ok(!f.warnings.includes('fewer_than_5_failures'));
});

test('12.9 few failures: a warning below five, a refusal below two', () => {
  const w = R.few, f = ps.fit(w.data, { time: 'time', event: 'event', family: 'weibull' });
  assert.equal(f.ok, true, f.reason); assert.equal(f.events, 4); assert.ok(f.warnings.includes('fewer_than_5_failures'));
  const b0 = [].concat(w.fit.coef)[0]; // one coefficient: the JSON holds a bare number
  near(f.coefficients[0].coef, b0, 1e-7 * Math.abs(b0), 'intercept'); near(f.scale.value, w.fit.scale, 1e-7 * w.fit.scale, 'scale'); near(f.logLik, w.fit.logLik, 1e-10 * Math.abs(w.fit.logLik), 'logLik');
  const one = { time: w.data.time, event: w.data.event.map((e, i) => (e && w.data.time[i] === Math.min(...w.data.time) ? 1 : 0)) };
  const r = ps.fit(one, { time: 'time', event: 'event', family: 'weibull' });
  assert.equal(r.ok, false); assert.equal(r.analysis, 'parametric-survival'); assert.equal(r.reason, 'too-few-failures'); assert.equal(r.events, 1);
  assert.equal(ps.fit({ time: [5, 6, 7, 8], event: [0, 0, 0, 0] }, { time: 'time', event: 'event' }).reason, 'too-few-failures');
});

test('12.9 rules that always hold: the unit of time moves only the intercept; the exponential is the Weibull with scale 1; the Weibull in hours and its extreme-value fit on log hours agree', () => {
  const a = ps.fit(data, { ...spec, family: 'weibull' }), b = ps.fit({ ...data, time: data.time.map(t => t * 24) }, { ...spec, family: 'weibull' });
  near(b.coefficients[0].coef, a.coefficients[0].coef + Math.log(24), 1e-8, 'intercept'); near(b.coefficients[1].coef, a.coefficients[1].coef, 1e-9, 'slope'); near(b.scale.value, a.scale.value, 1e-9, 'scale');
  near(b.logLik, a.logLik - a.events * Math.log(24), 1e-7, 'log-likelihood moves by events times ln 24');
  const e = ps.fit(data, { ...spec, family: 'exponential' }), w1 = ps.fit(data, { ...spec, family: 'weibull', scale: 1 });
  near(w1.logLik, e.logLik, 1e-9, 'exponential logLik'); near(w1.coefficients[1].coef, e.coefficients[1].coef, 1e-9, 'exponential slope');
  const ev = ps.fit({ ...data, time: data.time.map(Math.log) }, { ...spec, family: 'extreme' });
  near(ev.coefficients[2].coef, a.coefficients[2].coef, 1e-8, 'group effect'); near(ev.scale.value, a.scale.value, 1e-8, 'scale');
  // reordering rows changes nothing
  const idx = data.time.map((_, i) => i).reverse(), rev = Object.fromEntries(Object.entries(data).map(([k, v]) => [k, idx.map(i => v[i])]));
  near(ps.fit(rev, { ...spec, family: 'weibull' }).logLik, a.logLik, 1e-9, 'reordered');
});

test('12.9 probability-plot positions for complete data: (i - 0.3) / (n + 0.4), display only (R ppoints)', () => {
  const t = [41, 12, 77, 30, 55, 19, 63, 25, 90, 48, 35, 70, 15], r = ps.plotPositions(t);
  assert.equal(r.ok, true); assert.equal(r.analysis, 'probability-plot-positions'); assert.equal(r.role, 'display-only');
  const sorted = t.slice().sort((a, b) => a - b);
  r.points.forEach((p, i) => { assert.equal(p.time, sorted[i]); near(p.position, R.ppoints.values[i], 1e-14, 'position ' + i); });
  const c = ps.plotPositions(t, t.map((_, i) => (i % 3 ? 1 : 0)));
  assert.equal(c.ok, false); assert.equal(c.reason, 'censored-positions-not-built');
  // ties share the mean of their positions
  const tied = ps.plotPositions([5, 5, 9]);
  near(tied.points[0].position, (R.ppoints.values.length, ((1 - 0.3) / 3.4 + (2 - 0.3) / 3.4) / 2), 1e-14, 'tied'); assert.equal(tied.points[0].position, tied.points[1].position);
});

test('12.9 experimental units: one row per unit; repeated units are refused, unlabelled rows carry a warning', () => {
  const unit = data.time.map((_, i) => 'u' + i), ok = ps.fit({ ...data, unit }, { ...spec, unit: 'unit' });
  assert.equal(ok.ok, true); assert.ok(!ok.warnings.includes('assumes_each_row_is_a_separate_unit')); assert.equal(ok.n, 60);
  const rep = ps.fit({ ...data, unit: unit.map((u, i) => 'cage' + (i % 12)) }, { ...spec, unit: 'unit' });
  assert.equal(rep.ok, false); assert.equal(rep.reason, 'several-rows-per-unit'); assert.equal(rep.units, 12);
  assert.ok(ps.fit(data, spec).warnings.includes('assumes_each_row_is_a_separate_unit'));
});

test('12.9 bad input: a refusal in the common shape, never a throw, never NaN', () => {
  const refused = (r, reason, analysis = 'parametric-survival') => { assert.equal(r.ok, false, JSON.stringify(r).slice(0, 200)); assert.equal(r.analysis, analysis); assert.equal(r.reason, reason); noNaN(r); };
  refused(ps.fit(null, spec), 'bad-data');
  refused(ps.fit(data, null), 'bad-option');
  refused(ps.fit(data, { ...spec, family: 'gamma' }), 'unknown-family');
  refused(ps.fit(data, { ...spec, time: 'absent' }), 'missing-column');
  refused(ps.fit(data, { ...spec, terms: ['x', 'nope'] }), 'missing-column');
  refused(ps.fit({ ...data, time: data.time.map((t, i) => (i === 3 ? null : t)) }, spec), 'missing-values');
  refused(ps.fit({ ...data, x: data.x.map((t, i) => (i === 7 ? NaN : t)) }, spec), 'missing-values');
  refused(ps.fit({ ...data, time: data.time.map((t, i) => (i === 3 ? 'long' : t)) }, spec), 'time-not-numeric');
  refused(ps.fit({ ...data, time: data.time.map((t, i) => (i === 3 ? 0 : t)) }, spec), 'time-not-positive');
  refused(ps.fit({ ...data, time: data.time.map((t, i) => (i === 3 ? -4 : t)) }, { ...spec, family: 'lognormal' }), 'time-not-positive');
  assert.equal(ps.fit({ ...data, time: data.time.map((t, i) => (i === 3 ? -4 : t)) }, { ...spec, family: 'gaussian' }).ok, true); // a location-scale family takes any real value
  refused(ps.fit({ ...data, event: data.event.map((e, i) => (i === 2 ? 2 : e)) }, spec), 'event-not-0-or-1');
  refused(ps.fit({ ...data, x: data.x.map(() => 3) }, spec), 'effects-not-estimable');
  // engine-fix-3b: was refused too-few-values (3 rows, 3 parameters); survreg fits it: 1.57067211, 0.09804788, scale 0.03016606
  { const f = ps.fit({ time: [5, 6, 7], event: [1, 1, 1], x: [1, 2, 4] }, { time: 'time', event: 'event', terms: ['x'] }); assert.ok(Math.abs(f.coefficients[0].coef - 1.57067211) < 1e-6 && Math.abs(f.coefficients[1].coef - 0.09804788) < 1e-6 && Math.abs(f.scale.value - 0.03016606) < 1e-6, JSON.stringify(f).slice(0, 300)); }
  refused(ps.fit({ time: [5, 6], event: [1, 1], x: [1, 2] }, { time: 'time', event: 'event', terms: ['x'] }), 'too-few-values');
  refused(ps.fit({ time: [5, 5, 5, 5, 5], event: [1, 1, 1, 1, 1] }, { time: 'time', event: 'event' }), 'times-all-equal');
  refused(ps.fit(data, { ...spec, level: 1 }), 'bad-level');
  refused(ps.fit(data, { ...spec, scale: -1 }), 'bad-option');
  const f = ps.fit(data, spec);
  refused(ps.quantile(null, 0.1), 'not-a-fit', 'parametric-survival-quantile');
  refused(ps.quantile(f, 0), 'bad-p', 'parametric-survival-quantile');
  refused(ps.quantile(f, 0.1), 'covariate-values-needed', 'parametric-survival-quantile');
  refused(ps.quantile(f, 0.1, { x: 45, grp: 'other' }), 'unknown-level', 'parametric-survival-quantile');
  refused(ps.quantile(f, 0.1, { x: 'old', grp: 'trt' }), 'bad-covariate-value', 'parametric-survival-quantile');
  refused(ps.plotPositions(null), 'bad-data', 'probability-plot-positions');
  refused(ps.plotPositions([1, null, 3]), 'missing-values', 'probability-plot-positions');
});
