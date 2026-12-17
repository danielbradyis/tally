// Batch 3 (24 Nov 2026): parallel-line and slope-ratio assays against R 4.3.3: the 5 cases 10.16.* of
// tally/docs/jobs/batch3/refs-batch3.json (copy read from ../../results/test/refs-batch3.json; ANOVA by anova(lm),
// Fieller limits by three routes) and refs-assay-extra.json (make_refs_assay_extra.R: unequal doses and replicates,
// 90% and 99%, 2 doses, Fieller g >= 1). Then rules that always hold, and every refusal.
// Run: node --test engine/lm/test/assay.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { loadDist } from '../boost-dist.mjs';
import { createLm } from '../lm.mjs';
import { createAssay } from '../assay.mjs';

const here = p => new URL(p, import.meta.url), read = f => JSON.parse(readFileSync(here(f), 'utf8'));
const CASES = read('../../results/test/refs-batch3.json').cases.filter(c => c.id.startsWith('10.16.')), REF = new Map(CASES.map(c => [c.id, c])), X = read('./refs-assay-extra.json');
const la = await loadLinalg(readFileSync(here('../../linalg/pkg/tally_linalg.wasm'))), dist = await loadDist();
const assay = createAssay({ lm: createLm({ la, dist }), dist });
const close = (got, want, what, rel = 1e-6) => assert.ok(Number.isFinite(got) && Math.abs(got - want) <= 1e-9 + rel * Math.abs(want), `${what}: got ${got}, expected ${want}`);
const noNaN = (v, path = 'r') => { if (typeof v === 'number') assert.ok(Number.isFinite(v), path + ' = ' + v); else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) noNaN(x, path + '.' + k); };
const PL = (a, o = {}) => assay.parallelLine(a.prep, a.dose, a.response, { standard: 'S', ...o }), SR = (a, o = {}) => assay.slopeRatio(a.prep, a.dose, a.response, { standard: 'S', ...o });

test('all 5 reference cases 10.16.* are read', () => assert.equal(CASES.length, 5));
for (const c of CASES.filter(c => c.fn === 'parallelLineAssay')) test(`parallel line, ${c.id}: ANOVA partition (df, SS, F, p), slopes, log potency, potency, Fieller limits, C, t as R`, () => {
  const e = c.expect, r = PL(c.args);
  assert.equal(r.status, 'ok', r.reason); noNaN(r);
  for (const k of ['preparations', 'regression', 'nonParallelism', 'nonLinearity', 'treatments']) {
    assert.equal(r.anova[k].df, e.df[k], k + ' df'); close(r.anova[k].ss, e.ss[k], k + ' SS');
    if (k !== 'treatments') { close(r.anova[k].F, e.F[k], k + ' F'); close(r.anova[k].p, e.p[k], k + ' p'); }
  }
  assert.equal(r.residual.df, e.df.residual); close(r.residual.ss, e.ss.residual, 'residual SS'); close(r.residual.ms, e.residualMS, 'residual MS');
  close(r.slope.common, e.commonSlope, 'common slope'); close(r.slope.se, e.seSlope, 'se slope'); close(r.slope.standard, e.slopesSeparate.S, 'slope S'); close(r.slope.test, e.slopesSeparate.T, 'slope T');
  close(r.interceptDifference, e.interceptDifference, 'intercept difference'); close(r.logPotency, e.logPotency, 'log potency'); close(r.potency, e.potencyRatio, 'potency');
  for (const k of [0, 1]) { close(r.logLimits[k], e.fiellerLogLimits[k], 'log limit ' + k); close(r.limits[k], e.potencyLimits[k], 'limit ' + k); close(r.logLimits[k], e.fiellerClosedForm[k], 'closed form ' + k); close(r.logLimits[k], e.fiellerProfile[k], 'profile ' + k); }
  close(r.fieller.C, e.C, 'C'); close(r.fieller.t, e.t, 't'); assert.equal(r.fieller.df, e.df.residual);
  assert.ok(r.limits[0] < r.potency && r.potency < r.limits[1]);
  assert.deepEqual(r.direction, { ratio: 'dose_of_standard_per_dose_of_test_for_equal_response', above1: 'test_preparation_stronger' });
});
test('10.16.parallel.1: a valid assay (regression significant, no sign of non-parallelism or non-linearity)', () => {
  const r = PL(REF.get('10.16.parallel.1').args);
  assert.deepEqual(r.validity, { regression: 'passed', parallelism: 'passed', linearity: 'passed' }); assert.equal(r.valid, true); assert.deepEqual(r.warnings, []);
});
for (const id of ['10.16.parallel.nonparallel', '10.16.parallel.4dose']) test(`${id}: non-parallelism is significant: the numbers are returned, flagged invalid`, () => {
  const r = PL(REF.get(id).args);
  assert.equal(r.status, 'ok'); assert.equal(r.validity.parallelism, 'failed'); assert.equal(r.valid, false); assert.deepEqual(r.warnings, ['non_parallelism_significant']);
  assert.ok(Number.isFinite(r.potency) && r.limits.every(Number.isFinite));
});
for (const c of CASES.filter(c => c.fn === 'slopeRatioAssay')) test(`slope ratio, ${c.id}: F tests, intercept, slopes, ratio, Fieller limits, residual sums of squares as R`, () => {
  const e = c.expect, r = SR(c.args);
  assert.equal(r.status, 'ok', r.reason); noNaN(r);
  for (const k of ['slopeDifference', 'regression', 'intersection', 'nonLinearity']) { assert.equal(r.tests[k].df, e.df[k], k + ' df'); close(r.tests[k].F, e.F[k], k + ' F'); close(r.tests[k].p, e.p[k], k + ' p'); }
  assert.equal(r.residual.df, e.df.residual); close(r.residual.ms, e.residualMS, 'residual MS');
  close(r.intercept, e.intercept, 'intercept'); close(r.slope.standard, e.slopeS, 'slope S'); close(r.slope.test, e.slopeT, 'slope T'); close(r.potency, e.potencyRatio, 'ratio');
  for (const k of [0, 1]) { close(r.limits[k], e.fiellerLimits[k], 'limit ' + k); close(r.limits[k], e.fiellerProfile[k], 'profile ' + k); }
  close(r.fieller.t, e.t, 't'); close(r.rss.commonIntercept, e.rssCommonIntercept, 'rss A'); close(r.rss.separateIntercepts, e.rssSeparateIntercepts, 'rss B'); close(r.rss.groups, e.rssGroups, 'rss groups');
  const bad = c.id.endsWith('nonintersect');
  assert.equal(r.validity.intersection, bad ? 'failed' : 'passed'); assert.equal(r.valid, !bad); assert.deepEqual(r.warnings, bad ? ['lines_do_not_meet_at_dose_0'] : []);
  assert.deepEqual(r.direction, { ratio: 'slope_of_test_over_slope_of_standard', above1: 'test_preparation_stronger' });
});

// ---- extra R cases
const F4 = (got, e, what) => { assert.equal(got.df, e.df, what + ' df'); close(got.ss, e.ss, what + ' SS'); close(got.F, e.F, what + ' F'); close(got.p, e.p, what + ' p'); };
for (const [name, c] of Object.entries(X.parallel)) test(`parallel line, extra R case ${name}`, () => {
  const a = c.args, e = c.expect, r = assay.parallelLine(a.prep, a.dose, a.response, { standard: a.standard, level: a.conf });
  assert.equal(r.status, 'ok', r.reason); assert.equal(r.standard, a.standard);
  F4(r.anova.preparations, e.preparations, 'preparations'); F4(r.anova.regression, e.regression, 'regression'); F4(r.anova.nonParallelism, e.nonParallelism, 'non-parallelism');
  if (e.nonLinearity === null) { assert.equal(r.anova.nonLinearity, null); assert.equal(r.validity.linearity, 'not_testable'); assert.ok(r.warnings.includes('linearity_not_testable_2_doses')); } else F4(r.anova.nonLinearity, e.nonLinearity, 'non-linearity');
  assert.equal(r.residual.df, e.residual.df); close(r.residual.ms, e.residual.ms, 'residual MS');
  close(r.slope.common, e.commonSlope, 'slope'); close(r.interceptDifference, e.interceptDifference, 'difference'); close(r.logPotency, e.logPotency, 'M'); close(r.potency, e.potency, 'potency'); close(r.fieller.g, e.g, 'g');
  if (e.limits === null) {   // g >= 1: the slope cannot be told from 0, no limits, and the reason
    assert.ok(r.fieller.g >= 1); assert.equal(r.limits, null); assert.equal(r.logLimits, null); assert.equal(r.fieller.C, null); assert.equal(r.limitsReason, 'slope_not_distinguishable_from_zero');
    assert.ok(r.warnings.includes('slope_not_distinguishable_from_zero_no_limits')); assert.equal(r.validity.regression, 'failed'); assert.equal(r.valid, false); assert.ok(Number.isFinite(r.potency));
  } else for (const k of [0, 1]) { close(r.logLimits[k], e.logLimits[k], 'log limit ' + k); close(r.limits[k], e.limits[k], 'limit ' + k); }
});
for (const [name, c] of Object.entries(X.slopeRatio)) test(`slope ratio, extra R case ${name}`, () => {
  const a = c.args, e = c.expect, r = assay.slopeRatio(a.prep, a.dose, a.response, { standard: a.standard, level: a.conf });
  assert.equal(r.status, 'ok', r.reason);
  F4(r.tests.slopeDifference, e.slopeDifference, 'slope difference'); F4(r.tests.regression, e.regression, 'regression'); F4(r.tests.intersection, e.intersection, 'intersection'); F4(r.tests.nonLinearity, e.nonLinearity, 'non-linearity');
  close(r.intercept, e.intercept, 'intercept'); close(r.slope.standard, e.slopeS, 'slope S'); close(r.slope.test, e.slopeT, 'slope T'); close(r.potency, e.potency, 'ratio'); close(r.fieller.g, e.g, 'g');
  if (e.limits === null) { assert.equal(r.limits, null); assert.equal(r.limitsReason, 'slope_not_distinguishable_from_zero'); assert.ok(r.warnings.includes('slope_not_distinguishable_from_zero_no_limits')); }
  else for (const k of [0, 1]) close(r.limits[k], e.limits[k], 'limit ' + k);
});

// ---- rules that always hold
test('swapping the labels standard and test inverts the potency and its limits; the ANOVA does not change (parallel line and slope ratio)', () => {
  for (const id of ['10.16.parallel.1', '10.16.parallel.4dose', '10.16.parallel.nonparallel']) {
    const a = REF.get(id).args, r = PL(a), s = PL(a, { standard: 'T' });
    assert.equal(s.standard, 'T'); assert.equal(s.test, 'S');
    close(s.potency, 1 / r.potency, 'potency', 1e-10); close(s.limits[0], 1 / r.limits[1], 'lower', 1e-10); close(s.limits[1], 1 / r.limits[0], 'upper', 1e-10); close(s.logPotency, -r.logPotency, 'M', 1e-10);
    for (const k of ['preparations', 'regression', 'nonParallelism', 'nonLinearity']) close(s.anova[k].F, r.anova[k].F, k, 1e-9);
    close(s.slope.standard, r.slope.test, 'slopes swap', 1e-10);
  }
  for (const id of ['10.16.slopeRatio.1', '10.16.slopeRatio.nonintersect']) {
    const a = REF.get(id).args, r = SR(a), s = SR(a, { standard: 'T' });
    close(s.potency, 1 / r.potency, 'ratio', 1e-10); close(s.limits[0], 1 / r.limits[1], 'lower', 1e-9); close(s.limits[1], 1 / r.limits[0], 'upper', 1e-9);
    for (const k of ['slopeDifference', 'regression', 'intersection', 'nonLinearity']) close(s.tests[k].F, r.tests[k].F, k, 1e-9);
  }
});
test('the dose unit of both preparations changes nothing in the ratio, its limits or the F tests (mg to micrograms)', () => {
  for (const id of ['10.16.parallel.1', '10.16.parallel.4dose']) {
    const a = REF.get(id).args, r = PL(a), s = PL({ ...a, dose: a.dose.map(d => d * 1000) });
    close(s.potency, r.potency, 'potency', 1e-9); close(s.limits[0], r.limits[0], 'lower', 1e-9); close(s.limits[1], r.limits[1], 'upper', 1e-9); close(s.slope.common, r.slope.common, 'slope', 1e-9);
    for (const k of ['preparations', 'regression', 'nonParallelism', 'nonLinearity']) close(s.anova[k].F, r.anova[k].F, k, 1e-7);
  }
  const a = REF.get('10.16.slopeRatio.1').args, r = SR(a), s = SR({ ...a, dose: a.dose.map(d => d * 1000) });
  close(s.potency, r.potency, 'ratio', 1e-9); close(s.limits[0], r.limits[0], 'lower', 1e-8); close(s.limits[1], r.limits[1], 'upper', 1e-8); close(s.intercept, r.intercept, 'intercept', 1e-8);
  for (const k of ['slopeDifference', 'regression', 'intersection', 'nonLinearity']) close(s.tests[k].F, r.tests[k].F, k, 1e-6);
});
test('diluting the test preparation k-fold (its doses written k times larger) divides the potency and its limits by k (parallel line and slope ratio)', () => {
  const a = REF.get('10.16.parallel.1').args, r = PL(a), k = 4, s = PL({ ...a, dose: a.dose.map((d, i) => (a.prep[i] === 'T' ? d * k : d)) });
  close(s.potency, r.potency / k, 'potency', 1e-9); close(s.limits[0], r.limits[0] / k, 'lower', 1e-9); close(s.limits[1], r.limits[1] / k, 'upper', 1e-9);
  const b = REF.get('10.16.slopeRatio.1').args, q = SR(b), u = SR({ ...b, dose: b.dose.map((d, i) => (b.prep[i] === 'T' ? d * k : d)) });
  close(u.potency, q.potency / k, 'ratio', 1e-9); close(u.limits[0], q.limits[0] / k, 'lower', 1e-8); close(u.limits[1], q.limits[1] / k, 'upper', 1e-8);
});
test('the order of the rows does not matter; the response unit does not matter for the ratio; a higher level gives wider limits', () => {
  const a = REF.get('10.16.parallel.4dose').args, n = a.prep.length, idx = Array.from({ length: n }, (_, i) => (i * 7) % n), r = PL(a);
  const s = PL({ prep: idx.map(i => a.prep[i]), dose: idx.map(i => a.dose[i]), response: idx.map(i => a.response[i]) });
  close(s.potency, r.potency, 'potency', 1e-10); close(s.limits[0], r.limits[0], 'lower', 1e-9); close(s.anova.nonLinearity.F, r.anova.nonLinearity.F, 'F', 1e-8);
  const u = PL({ ...a, response: a.response.map(v => 100 * v + 3) }); close(u.potency, r.potency, 'potency', 1e-9); close(u.limits[1], r.limits[1], 'upper', 1e-9);
  const [l90, l95, l99] = [0.9, 0.95, 0.99].map(level => PL(a, { level }).limits);
  assert.ok(l99[0] < l95[0] && l95[0] < l90[0] && l90[1] < l95[1] && l95[1] < l99[1]);
});
test('sums of squares add up: preparations + regression + non-parallelism + non-linearity = treatments; treatments + residual = total', () => {
  for (const c of CASES.filter(c => c.fn === 'parallelLineAssay')) {
    const r = PL(c.args), y = c.args.response, m = y.reduce((s, v) => s + v, 0) / y.length, total = y.reduce((s, v) => s + (v - m) ** 2, 0), A = r.anova;
    close(A.preparations.ss + A.regression.ss + A.nonParallelism.ss + A.nonLinearity.ss, A.treatments.ss, 'treatments', 1e-10); close(A.treatments.ss + r.residual.ss, total, 'total', 1e-10);
    assert.equal(A.preparations.df + A.regression.df + A.nonParallelism.df + A.nonLinearity.df, A.treatments.df); assert.equal(A.treatments.df + r.residual.df, y.length - 1);
  }
});

// ---- refusals: a reason, never a throw, never NaN
test('refusals', () => {
  const a = REF.get('10.16.parallel.1').args;
  for (const [fn, name] of [[assay.parallelLine, 'parallel'], [assay.slopeRatio, 'slope ratio']]) {
    const bad = (r, reason) => { assert.equal(r.status, 'failed', name + ' ' + reason); assert.equal(r.reason, reason, name); assert.ok(!JSON.stringify(r).includes('NaN')); };
    const o = { standard: 'S' };
    bad(fn(null, a.dose, a.response, o), 'columnsMissing'); bad(fn(a.prep, 'x', a.response, o), 'columnsMissing'); bad(fn(a.prep, a.dose, undefined, o), 'columnsMissing');
    bad(fn(a.prep, a.dose.slice(1), a.response, o), 'lengthsDiffer');
    bad(fn(a.prep, a.dose.map((v, i) => (i === 2 ? null : v)), a.response, o), 'missingValues'); bad(fn(a.prep, a.dose, a.response.map((v, i) => (i === 2 ? NaN : v)), o), 'missingValues');
    bad(fn(a.prep.map((v, i) => (i === 2 ? null : v)), a.dose, a.response, o), 'missingValues');
    bad(fn(a.prep, a.dose.map((v, i) => (i === 2 ? '1' : v)), a.response, o), 'valuesNotNumbers'); bad(fn(a.prep, a.dose, a.response.map((v, i) => (i === 2 ? Infinity : v)), o), 'valuesNotNumbers');
    for (const level of [0, 1, 95, '0.95']) bad(fn(a.prep, a.dose, a.response, { ...o, level }), 'badLevel');
    bad(fn(a.prep.map(() => 'S'), a.dose, a.response, o), 'needsTwoPreparations'); bad(fn(a.prep.map((v, i) => (i < 4 ? 'U' : v)), a.dose, a.response, o), 'needsTwoPreparations');
    bad(fn(a.prep, a.dose, a.response, {}), 'noStandardNamed'); bad(fn(a.prep, a.dose, a.response), 'noStandardNamed'); bad(fn(a.prep, a.dose, a.response, { standard: 'ref' }), 'standardNotInData');
    bad(fn(a.prep, a.dose.map((v, i) => (i === 0 ? 0 : v)), a.response, o), 'nonPositiveDose'); bad(fn(a.prep, a.dose.map((v, i) => (i === 0 ? -1 : v)), a.response, o), 'nonPositiveDose');
    bad(fn(a.prep, a.dose.map((v, i) => (a.prep[i] === 'T' ? 1 : v)), a.response, o), 'fewerThanTwoDosesInAPreparation');
    bad(fn(['S', 'S', 'T', 'T'], [1, 2, 1, 2], [1, 2, 2, 3], o), 'noReplicates');
    bad(fn(['S', 'S', 'S', 'S', 'T', 'T', 'T', 'T'], [1, 1, 2, 2, 1, 1, 2, 2], [1, 1, 2, 2, 2, 2, 3, 3], o), 'noResidualVariance');
  }
});
