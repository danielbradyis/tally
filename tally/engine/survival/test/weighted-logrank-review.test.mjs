// Permanent tests for the findings of the review of 12.7 (docs/jobs/partly-finish/g/REVIEW-12.7.md). References:
// docs/jobs/partly-finish/g/logrank-refs-4-r.json (R 4.3.3, survMisc 0.5.6), logrank-refs-4-py.json (lifelines 0.30.3) and
// logrank-refs-4-exact.json (the same statistic in 50-digit arithmetic, mpmath).
// Stratified Peto-Prentice, modified Peto and Fleming-Harrington with gamma > 0 on three or more groups have no tool that
// gives the K - 1 df statistic; they are held by the two-group stratified values here and by the stratified trend tests
// under the same weights (logrank-trend.test.mjs), which use the same U and V.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { createLogrankTrend } from '../logrank-trend.mjs';
import { createWeightedLogrank } from '../weighted-logrank.mjs';

const ref = (f) => JSON.parse(readFileSync(new URL('../../../docs/jobs/partly-finish/g/' + f, import.meta.url), 'utf8'));
const R = ref('logrank-refs-4-r.json'), P = ref('logrank-refs-4-py.json'), X = ref('logrank-refs-4-exact.json'); // X: 50-digit arithmetic (logrank-refs-4-exact.py)
const dist = await loadDist(), WL = createWeightedLogrank({ dist }), T = createLogrankTrend({ dist });
const near = (label, got, want, rel = 1e-9) => { assert.ok(typeof got === 'number' && Number.isFinite(got), `${label}: got ${got}`); assert.ok(Math.abs(got - want) <= rel * Math.abs(want), `${label}: got ${got}, reference ${want}`); };
const fh = (rho, gamma) => ({ weights: 'fleming-harrington', rho, gamma });
const LL = { logrank: { weights: 'logrank' }, wilcoxon: { weights: 'gehan-breslow' }, 'tarone-ware': { weights: 'tarone-ware' }, peto: { weights: 'peto-prentice' }, fh_0_1: fh(0, 1), fh_0_2: fh(0, 2), fh_1_1: fh(1, 1) };
const MISC = { 1: { weights: 'logrank' }, n: { weights: 'gehan-breslow' }, sqrtN: { weights: 'tarone-ware' }, S1: { weights: 'peto-prentice' }, S2: { weights: 'modified-peto' }, 'FH_p=1_q=1': fh(1, 1), 'FH_p=0.5_q=2': fh(0.5, 2) };

test('finding 1: the answer does not depend on the order of the groups, even when one group has almost no variance', () => {
  const d = R.early.data, x = { time: d.time, event: d.event, group: d.group };
  for (const [name, o] of Object.entries(LL)) for (const order of [['A', 'B', 'C'], ['A', 'C', 'B'], ['B', 'A', 'C'], ['B', 'C', 'A'], ['C', 'A', 'B'], ['C', 'B', 'A']]) {
    const r = WL.test(x, { ...o, order });
    assert.equal(r.ok, true, `${name} ${order}: ${r.reason}`); assert.equal(r.df, 2);
    near(`${name} ${order}`, r.statistic, Number(X[name]), 1e-10);
  }
  // a still later weight
  for (const order of [['A', 'B', 'C'], ['B', 'C', 'A'], ['C', 'A', 'B']]) near('FH(0,4) ' + order, WL.test(x, { ...fh(0, 4), order }).statistic, Number(X.fh_0_4), 1e-10);
  // lifelines agrees where its own arithmetic holds (it loses precision on this data with late weights: FH(0,2) 162.77 against 1551.41)
  for (const name of ['logrank', 'wilcoxon', 'tarone-ware', 'peto']) near('lifelines ' + name, WL.test(x, LL[name]).statistic, P.early[name].chisq, 1e-9);
});

test('finding 2: two groups without ties, plain and stratified, every weight (survMisc summed over strata; lifelines plain)', () => {
  const d = R.untied2.data, x = { time: d.time, event: d.event, group: d.group };
  assert.equal(new Set(d.time).size, d.time.length);
  for (const row of R.untied2.survMisc_plain) near('plain ' + row.W, WL.test(x, MISC[row.W]).statistic, row.chiSq);
  for (const row of R.untied2.survMisc_strata_summed) { const r = WL.test({ ...x, strata: d.strata }, MISC[row.W]); assert.equal(r.nStrata, 2); near('strata ' + row.W, r.statistic, row.chiSq); }
  assert.equal(R.untied2.survMisc_strata_summed.length, 7);
  for (const [name, o] of Object.entries(LL)) { const r = WL.test(x, o); near('lifelines ' + name, r.statistic, P.untied2[name].chisq); near('lifelines p ' + name, r.p, P.untied2[name].p, 1e-8); }
});

test('findings 4 to 6: the group never at risk is named; a non-finite label is refused; rho or gamma null is not given', () => {
  const never = WL.test({ time: [1, 1, 3, 4, 5, 6], event: [0, 0, 1, 1, 1, 0], group: ['c', 'c', 'a', 'a', 'b', 'b'] });
  assert.equal(never.reason, 'group_never_at_risk_at_an_event_time'); assert.deepEqual(never.groups, ['c']);
  const ok = { time: [1, 2, 3, 4, 5, 6], event: [1, 1, 0, 1, 1, 0], group: [1, 1, 2, 2, 3, 3] };
  for (const f of [(d, o) => WL.test(d, o), (d, o) => T.trend(d, o)]) {
    assert.equal(f({ ...ok, group: [Infinity, Infinity, 2, 2, 3, 3] }).reason, 'label_not_text_or_number');
    assert.equal(f({ ...ok, strata: [1, 1, 1, -Infinity, 2, 2] }).reason, 'label_not_text_or_number');
    assert.equal(f({ ...ok, cluster: [1, 2, 3, 4, 5, Infinity] }).reason, 'label_not_text_or_number');
    assert.equal(f(ok, { weights: 'gehan-breslow', rho: null, gamma: null }).ok, true);
    assert.equal(f(ok, { weights: 'fleming-harrington', rho: null, gamma: null }).rho, 1);
    assert.equal(f(ok, { weights: 'gehan-breslow', rho: 0 }).reason, 'rho_gamma_only_for_fleming_harrington');
  }
});
