// Log-rank test for trend (catalogue 12.6) against docs/jobs/partly-finish/g/logrank-refs-r.json
// (R 4.3.3, survival 3.5.8 survdiff: s'(O - E) and s'Vs from its own O, E and covariance; survMisc 0.5.6 comp: the trend
// test under each weight), plus rules that always hold, the refusals and the experimental-unit check.
// Tolerance 1e-9 relative on statistics (sums of a few hundred terms in double precision; the tools agree with each
// other to about 1e-13), 1e-8 on P values (the chi-squared tail is computed by different libraries).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { createLogrankTrend } from '../logrank-trend.mjs';

const R = JSON.parse(readFileSync(new URL('../../../docs/jobs/partly-finish/g/logrank-refs-r.json', import.meta.url), 'utf8')).cases;
const T = createLogrankTrend({ dist: await loadDist() });
const near = (label, got, want, rel = 1e-9) => {
  assert.ok(typeof got === 'number' && Number.isFinite(got), `${label}: got ${got}`);
  assert.ok(Math.abs(got - want) <= rel * Math.abs(want) + 1e-300, `${label}: got ${got}, reference ${want}`);
};
const noBadNumbers = (o, path = 'result') => {
  if (typeof o === 'number') assert.ok(Number.isFinite(o), `${path} is ${o}`);
  else if (o && typeof o === 'object') for (const [k, v] of Object.entries(o)) noBadNumbers(v, path + '.' + k);
};
const data = (key, strata = false) => { const d = R[key].data; return { time: d.time, event: d.event, group: d.group, ...(strata ? { strata: d.strata } : {}) }; };
const ORDER = { lung3: undefined, sim4: undefined, small2: ['ctl', 'trt'] };
const WEIGHTS = { 1: ['logrank'], n: ['gehan-breslow'], sqrtN: ['tarone-ware'], S1: ['peto-prentice'], S2: ['modified-peto'],
  'FH_p=1_q=1': ['fleming-harrington', 1, 1], 'FH_p=0_q=1': ['fleming-harrington', 0, 1], 'FH_p=0.5_q=2': ['fleming-harrington', 0.5, 2] };
const opt = (W) => { const [weights, rho, gamma] = WEIGHTS[W]; return weights === 'fleming-harrington' ? { weights, rho, gamma } : { weights }; };
const checkTrend = (label, r, ref) => {
  assert.equal(r.ok, true, `${label}: ${r.reason}`); assert.equal(r.analysis, 'logrank-trend'); assert.equal(r.df, 1); noBadNumbers(r);
  near(label + ' u', r.u, ref.u); near(label + ' variance', r.variance, ref.var); near(label + ' z', r.z, ref.z);
  near(label + ' chi-squared', r.statistic, ref.chisq); near(label + ' p', r.p, ref.p, 1e-8);
};

test('equal and given scores, plain and stratified: s\'(O - E) and s\'Vs from R survdiff, three data sets', () => {
  let n = 0;
  for (const key of Object.keys(R)) {
    const t = R[key].trend_from_survdiff, order = ORDER[key];
    checkTrend(`${key} equal`, T.trend(data(key), { order }), t.equal); n++;
    checkTrend(`${key} given`, T.trend(data(key), { order, scores: t.given.scores }), t.given); n++;
    checkTrend(`${key} strata equal`, T.trend(data(key, true), { order }), t.strata_equal); n++;
    checkTrend(`${key} strata given`, T.trend(data(key, true), { order, scores: t.strata_given.scores }), t.strata_given); n++;
    checkTrend(`${key} FH(1,0) equal`, T.trend(data(key), { order, weights: 'fleming-harrington', rho: 1, gamma: 0 }), t.rho1_equal); n++;
  }
  assert.equal(n, 15);
});

test('trend under each weight against survMisc (three or more groups), plain and summed over strata', () => {
  let n = 0;
  for (const key of ['lung3', 'sim4']) {
    const seen = new Set();
    for (const run of Object.values(R[key].survMisc)) for (const row of run.tft) {
      if (seen.has(row.W)) continue; seen.add(row.W);
      assert.deepEqual(run.scores, R[key].data.group.filter((g, i, a) => a.indexOf(g) === i).sort((a, b) => a - b).map((_, i) => i + 1));
      const r = T.trend(data(key), opt(row.W));
      assert.equal(r.ok, true); noBadNumbers(r);
      near(`${key} ${row.W} |u|`, Math.abs(r.u), Math.abs(row.Q)); near(`${key} ${row.W} variance`, r.variance, row.Var);
      near(`${key} ${row.W} chi-squared`, r.statistic, row.chiSq); near(`${key} ${row.W} p`, r.p, row.pChisq, 1e-8); n++;
    }
    assert.equal(seen.size, 8);
    for (const row of R[key].trend_strata_survMisc) {
      const r = T.trend(data(key, true), opt(row.W));
      assert.equal(r.stratified, true); assert.equal(r.nStrata, 2);
      near(`${key} strata ${row.W} variance`, r.variance, row.Var); near(`${key} strata ${row.W} chi-squared`, r.statistic, row.chiSq); near(`${key} strata ${row.W} p`, r.p, row.p, 1e-8); n++;
    }
  }
  assert.equal(n, 32);
});

test('what the result reports: groups in order with scores, counts, direction', () => {
  const r = T.trend(data('lung3'));
  assert.deepEqual(r.groups.map((g) => g.group), [0, 1, 2]); assert.deepEqual(r.scores, [1, 2, 3]);
  near('observed', r.groups.reduce((s, g) => s + g.observed, 0), 163, 0); near('expected total', r.groups.reduce((s, g) => s + g.expected, 0), 163, 1e-12);
  R.lung3.survdiff.rho0.obs.forEach((o, j) => { near('O' + j, r.groups[j].observed, o, 0); near('E' + j, r.groups[j].expected, R.lung3.survdiff.rho0.exp[j]); });
  assert.equal(r.n, 226); assert.equal(r.nEvents, 163); assert.equal(r.groups.reduce((s, g) => s + g.n, 0), 226);
  assert.equal(r.weights, 'logrank'); assert.equal(r.stratified, false); assert.deepEqual(r.warnings, []);
  assert.ok(r.z > 0); assert.equal(r.direction, 'more_events_than_expected_at_higher_scores'); // worse ECOG score, more deaths
  assert.equal(T.trend(data('lung3'), { order: [2, 1, 0] }).direction, 'fewer_events_than_expected_at_higher_scores');
});

test('rules that always hold', () => {
  const d = data('sim4'), base = T.trend(d, { scores: [0, 1, 3, 10] });
  // a + b * scores: same chi-squared; the sign of z follows b
  const moved = T.trend(d, { scores: [5, 3, -1, -15] });
  near('affine scores chi-squared', moved.statistic, base.statistic, 1e-10); near('affine scores z', moved.z, -base.z, 1e-10);
  // only the order of the times matters
  near('monotone change of time', T.trend({ ...d, time: d.time.map((t) => Math.log(t) * 7 + 3) }, { scores: [0, 1, 3, 10] }).statistic, base.statistic, 1e-12);
  // the order of the rows does not matter
  const perm = d.time.map((_, i) => i).sort((a, b) => ((a * 7919) % 120) - ((b * 7919) % 120));
  near('rows shuffled', T.trend({ time: perm.map((i) => d.time[i]), event: perm.map((i) => d.event[i]), group: perm.map((i) => d.group[i]) }, { scores: [0, 1, 3, 10] }).statistic, base.statistic, 1e-10);
  // reversing the order with equal scores flips z only
  const up = T.trend(d), down = T.trend(d, { order: [4, 3, 2, 1] });
  near('reversed order z', down.z, -up.z, 1e-10); near('reversed order chi-squared', down.statistic, up.statistic, 1e-10);
  // two groups: the trend test is the log-rank test
  near('two groups = log-rank', T.trend(data('small2'), { order: ['ctl', 'trt'] }).statistic, R.small2.survdiff.rho0.chisq);
  // one direction of trend can never exceed the test on K - 1 df
  assert.ok(up.statistic <= R.sim4.survdiff.rho0.chisq + 1e-9);
  // text labels given in order are the same as numbers
  const names = { 1: 'none', 2: 'low', 3: 'mid', 4: 'high' };
  near('labels with order', T.trend({ ...d, group: d.group.map((g) => names[g]) }, { order: ['none', 'low', 'mid', 'high'] }).statistic, up.statistic, 1e-12);
});

test('bad input is refused with a reason, never a throw and never NaN', () => {
  const ok = { time: [1, 2, 3, 4, 5, 6], event: [1, 1, 0, 1, 1, 0], group: [1, 1, 2, 2, 3, 3] };
  const refused = (d, o, reason) => {
    let r; assert.doesNotThrow(() => { r = T.trend(d, o); });
    assert.equal(r.ok, false, `expected ${reason}`); assert.equal(r.analysis, 'logrank-trend'); assert.equal(r.reason, reason); noBadNumbers(r);
  };
  assert.equal(T.trend(ok).ok, true);
  refused(undefined, undefined, 'data_missing'); refused(null, undefined, 'data_missing'); refused('text', undefined, 'data_missing');
  refused({ event: ok.event, group: ok.group }, undefined, 'time_missing');
  refused({ time: ok.time, group: ok.group }, undefined, 'event_missing');
  refused({ time: ok.time, event: ok.event }, undefined, 'group_missing');
  refused({ time: [], event: [], group: [] }, undefined, 'too_few_rows');
  refused({ time: [1], event: [1], group: [1] }, undefined, 'too_few_rows');
  refused({ ...ok, event: [1, 1, 0] }, undefined, 'columns_differ_in_length');
  refused({ ...ok, time: [1, 2, null, 4, 5, 6] }, undefined, 'missing_value');
  refused({ ...ok, time: [1, 2, NaN, 4, 5, 6] }, undefined, 'missing_value');
  refused({ ...ok, group: [1, 1, 2, undefined, 3, 3] }, undefined, 'missing_value');
  refused({ ...ok, event: [1, 1, 0, null, 1, 0] }, undefined, 'missing_value');
  refused({ ...ok, time: [1, 2, 'three', 4, 5, 6] }, undefined, 'time_not_a_number');
  refused({ ...ok, time: [1, 2, Infinity, 4, 5, 6] }, undefined, 'time_not_a_number');
  refused({ ...ok, event: [1, 1, 0, 2, 1, 0] }, undefined, 'event_not_0_or_1');
  refused({ ...ok, event: [1, 1, 0, 'dead', 1, 0] }, undefined, 'event_not_0_or_1');
  refused({ ...ok, group: [1, 1, 1, 1, 1, 1] }, undefined, 'one_group');
  refused({ ...ok, event: [0, 0, 0, 0, 0, 0] }, undefined, 'no_events');
  refused({ ...ok, group: ['a', 'a', 'b', 'b', 'c', 'c'] }, undefined, 'group_order_needed');
  refused(ok, { order: [1, 2] }, 'order_does_not_match_groups'); refused(ok, { order: [1, 2, 2] }, 'order_does_not_match_groups'); refused(ok, { order: 'up' }, 'order_does_not_match_groups');
  refused(ok, { scores: [1, 2] }, 'scores_do_not_match_groups'); refused(ok, { scores: [1, 'x', 3] }, 'scores_not_numbers'); refused(ok, { scores: [1, NaN, 3] }, 'scores_not_numbers');
  refused(ok, { scores: [2, 2, 2] }, 'scores_constant');
  refused(ok, { weights: 'made-up' }, 'unknown_weights');
  refused(ok, { weights: 'fleming-harrington', rho: -1, gamma: 0 }, 'rho_gamma_not_valid'); refused(ok, { weights: 'fleming-harrington', rho: 'a' }, 'rho_gamma_not_valid');
  refused({ ...ok, start: [0, 0, 0, 0, 0, 0] }, undefined, 'delayed_entry_not_supported');
  refused({ ...ok, strata: [1, 1, 1] }, undefined, 'columns_differ_in_length');
  // constant: the only death happens when one group alone is at risk, so nothing can be compared
  refused({ time: [1, 1, 1, 5], event: [0, 0, 0, 1], group: [1, 2, 3, 3] }, undefined, 'zero_variance');
  // every time the same and every row an event: still a valid (if empty) comparison, never NaN
  const flat = T.trend({ time: [3, 3, 3, 3, 3, 3], event: [1, 1, 1, 1, 1, 1], group: [1, 1, 2, 2, 3, 3] });
  noBadNumbers(flat); assert.ok(flat.ok === false ? flat.reason === 'zero_variance' : flat.statistic === 0);
});

test('experimental units: rows nested in clusters give a warning and the cluster count; independent rows give none', () => {
  // 4 cages per dose, 5 larvae per cage: the rows are larvae, the units are cages
  const time = [], event = [], group = [], cage = [];
  for (let g = 0; g < 3; g++) for (let c = 0; c < 4; c++) for (let l = 0; l < 5; l++) { time.push(3 + ((g * 7 + c * 5 + l * 3) % 11)); event.push((g + c + l) % 4 === 0 ? 0 : 1); group.push(g); cage.push(`d${g}c${c}`); }
  const nested = T.trend({ time, event, group, cluster: cage });
  assert.equal(nested.ok, true); assert.equal(nested.n, 60); assert.equal(nested.nClusters, 12);
  assert.deepEqual(nested.warnings, ['rows_within_clusters_treated_as_independent']); noBadNumbers(nested);
  const plain = T.trend({ time, event, group });
  assert.deepEqual(plain.warnings, []); assert.equal(plain.nClusters, undefined); near('same numbers', nested.statistic, plain.statistic, 0);
  const oneEach = T.trend({ time, event, group, cluster: time.map((_, i) => i) });
  assert.deepEqual(oneEach.warnings, []); assert.equal(oneEach.nClusters, 60);
  assert.equal(T.trend({ time, event, group, cluster: cage.slice(1) }).reason, 'columns_differ_in_length');
  assert.equal(T.trend({ time, event, group, cluster: cage.map((c, i) => (i === 4 ? null : c)) }).reason, 'missing_value');
});
