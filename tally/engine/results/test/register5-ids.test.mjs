// Register 5 (25 Nov 2026) at the front door (index.mjs): five statistics built and tested in the engine, reached here.
//   logrank-trend         ../../survival/logrank-trend.mjs (12.6)    trend(data, options)
//   weighted-logrank      ../../survival/weighted-logrank.mjs (12.7) test(data, options)
//   calibration.weighted  ../../calibration/weighted.mjs (23.1)      fit(x, y, options); inverse(x, y, unknowns, options) when the input has `unknowns`
//   calibration.limits    ../../calibration/lod.mjs (23.2)           ich(x, y, options) from { x, y, ... }; eurachem(results, options) from { results, ... }
//   calibration.linearity ../../calibration/linearity.mjs (23.3)     check(x, y, options)
// Each id is the `analysis` name the file already gives, so its result passes through unchanged. The id `calibration`
// (probability calibration curve, crossval.mjs) is a different method and stays as it was.
// Here: registration (this file fails when any of the five is missing), other spellings, that the front door gives the
// same result as the file called directly and the stored reference answers (R survival 3.5.8 survdiff,
// docs/jobs/partly-finish/g/logrank-refs-r.json; R 4.3.3 lm, chemCal and investr, docs/jobs/partly-finish/f/refs-23.*.json),
// that bad input is refused { ok: false, analysis, reason }, and that no NaN or Infinity comes out.
// Run: node --test engine/results/test/register5-ids.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load, META, ALIASES } from '../index.mjs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { load as loadBoost } from '../../distributions/module/tally_dist.mjs';
import { createLogrankTrend } from '../../survival/logrank-trend.mjs';
import { createWeightedLogrank } from '../../survival/weighted-logrank.mjs';
import { createCalibration } from '../../calibration/weighted.mjs';
import { createLimits } from '../../calibration/lod.mjs';
import { createLinearity } from '../../calibration/linearity.mjs';

const here = p => new URL(p, import.meta.url);
const json = p => JSON.parse(readFileSync(here(p), 'utf8'));
const LR = json('../../../docs/jobs/partly-finish/g/logrank-refs-r.json').cases;
const case_ = (file, id) => json('../../../docs/jobs/partly-finish/f/' + file).cases.find(c => c.id === id);
const A = await load();
const dist = await loadDist(), boost = await loadBoost();
const T = createLogrankTrend({ dist }), WL = createWeightedLogrank({ dist });
const C = createCalibration({ dist: boost }), L = createLimits({ dist: boost }), LIN = createLinearity({ dist: boost });

const IDS = { 'logrank-trend': 'logranktrend', 'weighted-logrank': 'weightedlogrank', 'calibration.weighted': 'calweighted',
  'calibration.limits': 'callimits', 'calibration.linearity': 'callinearity' };
const SPELLINGS = { logrank_trend: 'logrank-trend', weighted_logrank: 'weighted-logrank', weighted_calibration: 'calibration.weighted',
  detection_limits: 'calibration.limits', lod_loq: 'calibration.limits', linearity: 'calibration.linearity' };
const noNaN = (r, what) => { const bad = []; JSON.stringify(r, (k, v) => { if (typeof v === 'number' && !Number.isFinite(v)) bad.push(k + ' = ' + v); return v; }); assert.deepEqual(bad, [], what + ': NaN or Infinity'); };
let compared = 0;
const near = (got, want, label, tol = 1e-9) => {
  assert.ok(typeof got === 'number' && Number.isFinite(got), label + ': got ' + got);
  assert.ok(Math.abs(got - want) <= tol * Math.abs(want) + 1e-300, `${label}: got ${got}, reference ${want}`); compared += 1;
};
// the front door's answer is the file's answer, field for field
const same = (id, got, want) => { assert.deepEqual(got, want, id); noNaN(got, id); assert.equal(got.analysis, id); };
const refused = (id, got, want) => {
  same(id, got, want);
  assert.equal(got.ok, false, id); assert.equal(typeof got.reason, 'string', id); assert.ok(got.reason.length > 0, id);
};

test('the five are registered, each as its own part, with their other spellings; calibration (crossval) unchanged', () => {
  for (const [id, part] of Object.entries(IDS)) {
    assert.ok(id in META, id + ' missing from MAP in index.mjs');
    assert.equal(META[id].part, part, id); assert.equal(META[id].input, 'data', id);
    assert.equal(typeof A[id], 'function', id);
  }
  assert.deepEqual(A.unavailable, []);
  for (const [alias, id] of Object.entries(SPELLINGS)) { assert.equal(ALIASES[alias], id, alias); assert.strictEqual(A[alias], A[id], alias); }
  assert.deepEqual(META.calibration, { part: 'crossval', fn: 'calibration', options: {}, input: 'data' });
});

test('logrank-trend: the file\'s result and R survdiff (sim4, four ordered groups; small2 stratified)', () => {
  const d = LR.sim4.data, data = { time: d.time, event: d.event, group: d.group }, ref = LR.sim4.trend_from_survdiff.equal;
  const r = A['logrank-trend'](data, {});
  same('logrank-trend', r, T.trend(data, {}));
  assert.equal(r.ok, true, r.reason);
  near(r.u, ref.u, 'u'); near(r.variance, ref.var, 'variance'); near(r.z, ref.z, 'z'); near(r.statistic, ref.chisq, 'chi-squared'); near(r.p, ref.p, 'p', 1e-8);
  const s = LR.small2.data, sdata = { time: s.time, event: s.event, group: s.group, strata: s.strata }, sref = LR.small2.trend_from_survdiff.strata_equal;
  const rs = A['logrank-trend'](sdata, { order: ['ctl', 'trt'] });
  same('logrank-trend', rs, T.trend(sdata, { order: ['ctl', 'trt'] }));
  near(rs.statistic, sref.chisq, 'stratified chi-squared'); near(rs.p, sref.p, 'stratified p', 1e-8);
});

test('logrank-trend: bad input is refused, as the file refuses it', () => {
  const s = LR.small2.data;
  for (const [data, opt] of [[{ time: s.time, event: s.event, group: s.group }, {}],   // text groups: an order is never guessed
    [{ time: [1, 2, 3], event: [1, 0], group: [1, 2, 3] }, {}], [null, {}], [{ time: s.time, event: s.event, group: s.group }, { order: ['ctl', 'trt'], weights: 'none' }]])
    refused('logrank-trend', A['logrank-trend'](data, opt), T.trend(data, opt));
});

test('weighted-logrank: the file\'s result and R survdiff, rho 0 and rho 1 (small2)', () => {
  const s = LR.small2.data, data = { time: s.time, event: s.event, group: s.group }, R = LR.small2.survdiff;
  const plain = A['weighted-logrank'](data, { weights: 'logrank' });
  same('weighted-logrank', plain, WL.test(data, { weights: 'logrank' }));
  near(plain.statistic, R.rho0.chisq, 'log-rank chi-squared'); near(plain.p, R.rho0.p, 'log-rank p', 1e-8); assert.equal(plain.df, R.rho0.df);
  const o = { weights: 'fleming-harrington', rho: 1, gamma: 0 }, fh = A['weighted-logrank'](data, o);
  same('weighted-logrank', fh, WL.test(data, o));
  near(fh.statistic, R.rho1.chisq, 'rho 1 chi-squared'); near(fh.p, R.rho1.p, 'rho 1 p', 1e-8);
  same('weighted-logrank', A['weighted-logrank'](data), WL.test(data));   // default weights (Gehan-Breslow)
});

test('weighted-logrank: bad input is refused, as the file refuses it', () => {
  const s = LR.small2.data;
  for (const [data, opt] of [[{ time: s.time, event: s.event, group: s.group }, { weights: 'none' }],
    [{ time: [1, 2], event: [1, 2], group: ['a', 'b'] }, {}], [{ time: [1, 2, 3, 4], event: [1, 1, 1, 1], group: ['a', 'a', 'a', 'a'] }, {}], ['text', {}]])
    refused('weighted-logrank', A['weighted-logrank'](data, opt), WL.test(data, opt));
});

test('calibration.weighted: fit and inverse, the file\'s result and R lm, chemCal, investr (rep6x3, 1/x)', () => {
  const c = case_('refs-23.1.json', '23.1.rep6x3.1/x'), e = c.expect, { x, y } = c.inputs, o = { weights: c.weights };
  const r = A['calibration.weighted']({ x, y }, o);
  same('calibration.weighted', r, C.fit(x, y, o));
  assert.equal(r.ok, true, r.reason);
  for (const k of ['intercept', 'slope', 'seIntercept', 'seSlope', 'sigma', 'r2', 'weightedRss']) near(r[k], e[k], k);
  near(r.lackOfFit.F, e.lackOfFit.F, 'lack-of-fit F', 1e-7); near(r.lackOfFit.p, e.lackOfFit.p, 'lack-of-fit p', 1e-6);
  const u = e.inverse[0], unknowns = [new Array(u.m).fill(u.y0)];
  const inv = A['calibration.weighted']({ x, y, unknowns }, o);
  same('calibration.weighted', inv, C.inverse(x, y, unknowns, o));
  near(inv.unknowns[0].estimate, u.estimate, 'unknown estimate'); near(inv.unknowns[0].se, Math.abs(u.se), 'unknown se');
  near(inv.unknowns[0].inversion.lower, u.inversionLower, 'inversion lower', 1e-8); near(inv.unknowns[0].inversion.upper, u.inversionUpper, 'inversion upper', 1e-8);
  // a unit list given with the data is the same as given in the options
  const unit = x.map((_, i) => 'p' + i);
  assert.deepEqual(A['calibration.weighted']({ x, y, unit }, o), C.fit(x, y, { ...o, unit }));
});

test('calibration.weighted: bad input is refused, as the file refuses it', () => {
  const c = case_('refs-23.1.json', '23.1.rep6x3.1'), { x, y } = c.inputs;
  refused('calibration.weighted', A['calibration.weighted']({ x: 'abc', y }, {}), C.fit('abc', y, {}));
  refused('calibration.weighted', A['calibration.weighted']({ x, y: y.slice(1) }, {}), C.fit(x, y.slice(1), {}));
  refused('calibration.weighted', A['calibration.weighted']({ x, y }, { weights: '1/y' }), C.fit(x, y, { weights: '1/y' }));
  refused('calibration.weighted', A['calibration.weighted']({ x, y, unknowns: 5 }, {}), C.inverse(x, y, 5, {}));
  refused('calibration.weighted', A['calibration.weighted'](null, {}), C.fit(undefined, undefined, {}));
});

test('calibration.limits: ICH and Eurachem, the file\'s result and R', () => {
  for (const id of ['23.2.ich.residual.low', '23.2.ich.blank.low']) {
    const c = case_('refs-23.2.json', id), { x, y, sigma, blank } = c.inputs, o = { sigma, ...(blank ? { blank } : {}) };
    const r = A['calibration.limits']({ x, y, ...(blank ? { blank } : {}) }, { sigma });
    same('calibration.limits', r, L.ich(x, y, o));
    assert.equal(r.ok, true, r.reason);
    for (const k of ['sigma', 'slope', 'lod', 'loq']) near(r[k], c.expect[k], id + ' ' + k);
  }
  const c = case_('refs-23.2.json', '23.2.eurachem.n2.nb2.kQ6'), i = c.inputs, o = { n: i.n, nb: i.nb, blankCorrected: true, kQ: i.kQ };
  const r = A['calibration.limits']({ results: i.results }, o);
  same('calibration.limits', r, L.eurachem(i.results, o));
  for (const k of ['s0', 'sPrime0', 'lod', 'loq']) near(r[k], c.expect[k], 'eurachem ' + k, 1e-10);
  near(r.lodStudent, c.expect.lodStudent, 'eurachem lodStudent', 1e-8);
});

test('calibration.limits: bad input is refused, as the file refuses it or as both routes given at once', () => {
  const c = case_('refs-23.2.json', '23.2.ich.residual.low'), { x, y } = c.inputs;
  refused('calibration.limits', A['calibration.limits']({ x, y }, { sigma: 'guess' }), L.ich(x, y, { sigma: 'guess' }));
  refused('calibration.limits', A['calibration.limits']({ x, y }, { sigma: 'blank' }), L.ich(x, y, { sigma: 'blank' }));
  refused('calibration.limits', A['calibration.limits']({ results: [0.1, 0.2, 0.3] }, { n: 0 }), L.eurachem([0.1, 0.2, 0.3], { n: 0 }));
  refused('calibration.limits', A['calibration.limits']({ results: [0.1] }, {}), L.eurachem([0.1], {}));
  refused('calibration.limits', A['calibration.limits']({ x, y }, { colour: 'red' }), L.ich(x, y, { colour: 'red' }));
  const both = A['calibration.limits']({ x, y, results: [0.1, 0.2, 0.3] }, {});
  assert.deepEqual(both, { ok: false, analysis: 'calibration.limits', reason: 'give_x_and_y_or_results_not_both' });
});

test('calibration.linearity: the file\'s result and R lm (curved, quadratic term)', () => {
  const c = case_('refs-23.3.json', '23.3.curved.1'), e = c.expect, { x, y } = c.inputs, o = { weights: c.weights };
  const r = A['calibration.linearity']({ x, y }, o);
  same('calibration.linearity', r, LIN.check(x, y, o));
  assert.equal(r.ok, true, r.reason);
  near(r.quadratic.coef, e.quadratic.coef, 'quadratic coef', 1e-8); near(r.quadratic.p, e.quadratic.p, 'quadratic p', 1e-6);
});

test('calibration.linearity: bad input is refused, as the file refuses it', () => {
  const c = case_('refs-23.3.json', '23.3.curved.1'), { x, y } = c.inputs;
  refused('calibration.linearity', A['calibration.linearity']({ x, y }, { alpha: 2 }), LIN.check(x, y, { alpha: 2 }));
  refused('calibration.linearity', A['calibration.linearity']({ x: [1, 2], y: [1] }, {}), LIN.check([1, 2], [1], {}));
  refused('calibration.linearity', A['calibration.linearity']({ x, y }, { weights: 'x' }), LIN.check(x, y, { weights: 'x' }));
});

test('compared against references', () => { assert.ok(compared >= 30, 'only ' + compared); });
