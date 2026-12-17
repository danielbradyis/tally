// Permanent tests for the findings of the review of 12.6 (docs/jobs/partly-finish/g/REVIEW-12.6.md); the shared core means
// each is tested for the trend test (12.6) and the weighted test (12.7). References: docs/jobs/partly-finish/g/logrank-refs-2-r.json
// (R 4.3.3, survival 3.5.8), made by logrank-refs-2.R.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { createLogrankTrend } from '../logrank-trend.mjs';
import { createWeightedLogrank } from '../weighted-logrank.mjs';

const R = JSON.parse(readFileSync(new URL('../../../docs/jobs/partly-finish/g/logrank-refs-2-r.json', import.meta.url), 'utf8'));
const dist = await loadDist(), T = createLogrankTrend({ dist }), WL = createWeightedLogrank({ dist });
const near = (label, got, want, rel = 1e-9) => { assert.ok(typeof got === 'number' && Number.isFinite(got), `${label}: got ${got}`); assert.ok(Math.abs(got - want) <= rel * Math.abs(want), `${label}: got ${got}, reference ${want}`); };
const noBadNumbers = (o, path = 'result') => {
  if (typeof o === 'number') assert.ok(Number.isFinite(o), `${path} is ${o}`);
  else if (o && typeof o === 'object') for (const [k, v] of Object.entries(o)) noBadNumbers(v, path + '.' + k);
};

test('finding 1: times that differ only by floating-point fuzz are tied, as in R survdiff, and the result says so', () => {
  const d = { time: [0.3, 0.1 + 0.2, 0.5, 0.6, 0.7, 0.8], event: [1, 1, 1, 1, 0, 1], group: [1, 2, 3, 1, 2, 3] };
  assert.notEqual(d.time[0], d.time[1]); // 0.30000000000000004
  const t = T.trend(d), w = WL.test(d, { weights: 'logrank' });
  near('trend', t.statistic, R.fuzz.survdiff.trend_chisq); near('K - 1 df', w.statistic, R.fuzz.survdiff.chisq);
  w.groups.forEach((g, j) => near('E' + j, g.expected, R.fuzz.survdiff.exp[j]));
  assert.deepEqual(t.warnings, ['near_equal_times_treated_as_tied']); assert.deepEqual(w.warnings, ['near_equal_times_treated_as_tied']);
  assert.equal(t.nearEqualTimes, 1); assert.equal(w.nearEqualTimes, 1);
  // typed as the same number: same answer, no warning
  const typed = T.trend({ ...d, time: [0.3, 0.3, 0.5, 0.6, 0.7, 0.8] });
  near('typed', typed.statistic, t.statistic, 1e-12); assert.deepEqual(typed.warnings, []); assert.equal(typed.nearEqualTimes, 0);
  // a real difference, however small beside the times, is not a tie
  const apart = T.trend({ ...d, time: [0.3, 0.300001, 0.5, 0.6, 0.7, 0.8] });
  assert.deepEqual(apart.warnings, []); assert.ok(Math.abs(apart.statistic - t.statistic) > 0.01);
  // the same for every weight: fuzz and typed agree
  for (const weights of ['gehan-breslow', 'tarone-ware', 'peto-prentice', 'modified-peto', 'fleming-harrington'])
    near(weights, WL.test(d, { weights }).statistic, WL.test({ ...d, time: [0.3, 0.3, 0.5, 0.6, 0.7, 0.8] }, { weights }).statistic, 1e-12);
});

test('finding 2: a group that is never at risk at an event time does not make wide scores a refusal', () => {
  const d = { time: [1, 1, 1, 2, 3, 4, 5, 6, 7, 8], event: [0, 0, 0, 1, 1, 0, 1, 1, 1, 1], group: [3, 3, 3, 1, 2, 1, 2, 1, 2, 1] };
  const base = T.trend(d), wide = T.trend(d, { scores: [1, 2, 1e7] });
  assert.equal(base.ok, true); assert.equal(wide.ok, true, wide.reason);
  near('same test', wide.statistic, base.statistic); near('same p', wide.p, base.p);
  // the groups that can be compared have the same score: nothing to test
  assert.equal(T.trend(d, { scores: [4, 4, 9] }).reason, 'zero_variance');
});

test('finding 3: scores too large or too small to square are refused by name; large offsets are fine', () => {
  const d = { time: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], event: [1, 1, 0, 1, 1, 1, 0, 1, 1, 1, 1, 0], group: [1, 2, 3, 1, 2, 3, 1, 2, 3, 1, 2, 3] };
  const base = T.trend(d);
  for (const scores of [[0, 1e160, 2e160], [0, 1e-170, 2e-170], [1e308, 1e308, -1e308]]) { const r = T.trend(d, { scores }); assert.equal(r.ok, false); assert.equal(r.reason, 'scores_not_usable'); noBadNumbers(r); }
  near('offset 1e15', T.trend(d, { scores: [1e15 + 1, 1e15 + 2, 1e15 + 3] }).statistic, base.statistic, 1e-9);
  near('scale 1e100', T.trend(d, { scores: [1e100, 2e100, 3e100] }).statistic, base.statistic, 1e-9);
  near('scale 1e-100', T.trend(d, { scores: [1e-100, 2e-100, 3e-100] }).statistic, base.statistic, 1e-9);
});

test('finding 4: a column that mixes numbers and text is refused (1 and "1" would be two groups, clusters or strata)', () => {
  const ok = { time: [1, 2, 3, 4, 5, 6], event: [1, 1, 0, 1, 1, 0], group: [1, 1, 2, 2, 3, 3] };
  for (const f of [(d, o) => T.trend(d, o), (d, o) => WL.test(d, o)]) {
    assert.equal(f({ ...ok, group: [1, '1', 2, 2, 3, 3] }, { order: [1, '1', 2, 3] }).reason, 'mixed_label_types');
    assert.equal(f({ ...ok, strata: ['a', 'a', 'a', 2, 2, 2] }).reason, 'mixed_label_types');
    assert.equal(f({ ...ok, cluster: [1, '1', 2, 3, 4, 5] }).reason, 'mixed_label_types');
    assert.equal(f({ ...ok, group: [{}, {}, 2, 2, 3, 3] }).reason, 'label_not_text_or_number');
    assert.equal(f({ ...ok, strata: ['a', 'a', 'a', 'b', 'b', 'b'], cluster: [1, 2, 3, 4, 5, 6] }).ok, true); // columns may differ from each other
  }
});

test('finding 5: the conventions say that the direction and z compare weighted events', () => {
  assert.match(T.trend({ time: [1, 2, 3, 4, 5, 6], event: [1, 1, 0, 1, 1, 0], group: [1, 1, 2, 2, 3, 3] }, { weights: 'peto-prentice' }).conventions.statistic, /weighted/);
  assert.match(WL.test({ time: [1, 2, 3, 4, 5, 6], event: [1, 1, 0, 1, 1, 0], group: [1, 1, 2, 2, 3, 3] }).conventions.statistic, /weighted/);
});

test('finding 6: rho or gamma with another weight is refused; all-tied data is refused by name; a group missing from a stratum matches R', () => {
  const ok = { time: [1, 2, 3, 4, 5, 6], event: [1, 1, 0, 1, 1, 0], group: [1, 1, 2, 2, 3, 3] };
  assert.equal(T.trend(ok, { weights: 'logrank', rho: 5 }).reason, 'rho_gamma_only_for_fleming_harrington');
  assert.equal(WL.test(ok, { gamma: 1 }).reason, 'rho_gamma_only_for_fleming_harrington');
  assert.equal(WL.test(ok, { weights: 'tarone-ware', rho: 0 }).reason, 'rho_gamma_only_for_fleming_harrington');
  assert.equal(T.trend({ time: [3, 3, 3, 3, 3, 3], event: [1, 1, 1, 1, 1, 1], group: [1, 1, 2, 2, 3, 3] }).reason, 'zero_variance');
  const m = R.miss.data, d = { time: m.time, event: m.event, group: m.group, strata: m.strata }, ref = R.miss.survdiff_strata;
  const a = WL.test(d, { weights: 'logrank', order: [1, 2, 3] }), b = WL.test(d, { weights: 'fleming-harrington', rho: 1, gamma: 0, order: [1, 2, 3] });
  near('log-rank', a.statistic, ref.rho0.chisq); assert.equal(a.df, ref.rho0.df); assert.equal(a.nStrata, 3);
  near('FH(1,0)', b.statistic, ref.rho1.chisq);
  a.groups.forEach((g, j) => { near('O' + j, g.observed, ref.rho0.obs[j]); near('E' + j, g.expected, ref.rho0.exp[j]); for (let k = 0; k < 3; k++) near(`V${j}${k}`, a.variance[j][k], ref.rho0.var[j][k]); });
  near('trend', T.trend(d).statistic, ref.rho0.trend_chisq); near('trend FH(1,0)', T.trend(d, { weights: 'fleming-harrington', rho: 1, gamma: 0 }).statistic, ref.rho1.trend_chisq);
});

// ---- second look (REVIEW-12.6.md): the tie rule is R's own, taken from its documentation and from numbers
// (docs/jobs/partly-finish/g/logrank-refs-3-ties-r.json: aeqSurv on 400 probe sets of times; survdiff on six data sets)
import { adjustTimes } from '../weighted-logrank-core.mjs';
const TIES = JSON.parse(readFileSync(new URL('../../../docs/jobs/partly-finish/g/logrank-refs-3-ties-r.json', import.meta.url), 'utf8'));

test('second look: which times are tied agrees with R aeqSurv on every probe, value for value', () => {
  assert.ok(TIES.probes.length >= 350);
  let merged = 0;
  for (const [i, p] of TIES.probes.entries()) {
    const a = adjustTimes(p.time);
    assert.deepEqual(a.time, p.adjusted, `probe ${i}`);
    if (a.nearEqualTimes > 0) merged++;
    assert.equal(a.nearEqualTimes, new Set(p.time).size - new Set(p.adjusted).size);
  }
  assert.ok(merged > 300);
});

test('second look: fuzz around zero, tiny times, mean-relative ties, large times, chains and strata all match R survdiff', () => {
  assert.deepEqual(Object.keys(TIES.cases), ['zero', 'tiny', 'meanrel', 'large', 'chain', 'strata']);
  for (const [key, c] of Object.entries(TIES.cases)) {
    const d = { time: c.data.time, event: c.data.event, group: c.data.group, ...(c.data.strata ? { strata: c.data.strata } : {}) };
    const w = WL.test(d, { weights: 'logrank', order: [1, 2, 3] }), t = T.trend(d);
    assert.equal(w.ok, true, `${key}: ${w.reason}`); assert.equal(t.ok, true, `${key}: ${t.reason}`);
    near(`${key} K - 1 df`, w.statistic, c.survdiff.chisq, 1e-8); // chain: the reference is zero but for rounding (3.4e-31), so it is compared as zero
    if (c.survdiff.trend_chisq < 1e-20) assert.ok(Math.abs(t.statistic) < 1e-20, `${key} trend: got ${t.statistic}`); else near(`${key} trend`, t.statistic, c.survdiff.trend_chisq, 1e-8);
    w.groups.forEach((g, j) => near(`${key} E${j}`, g.expected, c.survdiff.exp[j], 1e-9));
  }
  // every case has ties made by the rule, and says so. In 'large' the two times near 1e10 stay apart but the mean size of
  // the times is so large that 1, 2, ..., 6 become one time: R's rule, kept so that Tally and R agree, and always warned.
  assert.equal(WL.test(TIES.cases.large.data, { weights: 'logrank' }).nearEqualTimes, 5);
  for (const key of ['zero', 'tiny', 'meanrel', 'large', 'chain', 'strata']) { const c = TIES.cases[key].data; assert.deepEqual(T.trend({ time: c.time, event: c.event, group: c.group, ...(c.strata ? { strata: c.strata } : {}) }).warnings, ['near_equal_times_treated_as_tied'], key); }
  assert.equal(T.trend(TIES.cases.chain.data).nearEqualTimes, 3);
});

// ---- third look (REVIEW-12.6.md): the result says how far apart the tied times were
test('third look: the largest gap that was tied is reported, so large or offset times cannot be tied unseen', () => {
  const event = [1, 1, 1, 1, 0, 1, 1, 1, 1, 0, 1, 1], group = [1, 2, 3, 1, 2, 3, 3, 2, 1, 1, 2, 3];
  const offset = { time: event.map((_, i) => 70000001 + i), event, group };
  const t = T.trend(offset), w = WL.test(offset, { weights: 'logrank' });
  near('trend as R survdiff', t.statistic, 0.825, 1e-9); near('K - 1 df as R survdiff', w.statistic, 1.1, 1e-9); // reviewer's R run: 0.824999999999998 and 1.1
  assert.equal(t.nearEqualTimes, 11); assert.equal(t.largestGapTied, 1); assert.equal(w.largestGapTied, 1);
  const moved = T.trend({ ...offset, time: offset.time.map((v) => v - 7e7) });
  assert.equal(moved.nearEqualTimes, 0); assert.equal(moved.largestGapTied, 0); assert.deepEqual(moved.warnings, []);
  const fuzz = T.trend({ time: [0.3, 0.1 + 0.2, 0.5, 0.6, 0.7, 0.8], event: [1, 1, 1, 1, 0, 1], group: [1, 2, 3, 1, 2, 3] });
  assert.ok(fuzz.largestGapTied > 0 && fuzz.largestGapTied < 1e-15);
  assert.match(WL.test(offset).conventions.statistic, /variance_singular/);
});
