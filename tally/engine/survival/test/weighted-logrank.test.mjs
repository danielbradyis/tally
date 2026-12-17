// Weighted log-rank tests (catalogue 12.7: Gehan-Breslow-Wilcoxon, Tarone-Ware, Peto-Prentice, modified Peto,
// Fleming-Harrington) against docs/jobs/partly-finish/g/logrank-refs-r.json (R 4.3.3, survival 3.5.8 survdiff rho 0, 1, 0.5
// with its weighted O, E and covariance; survMisc 0.5.6 comp for three or more groups) and logrank-refs-py.json
// (statsmodels 0.15.0 survdiff gb, tw, fh, plain and stratified; lifelines 0.30.3 wilcoxon, tarone-ware, peto,
// fleming-harrington p, q), plus the engine's own log-rank (survival.mjs), rules that always hold, the refusals and the
// experimental-unit check. survMisc's two-group values are not used: its variance differs from the other three tools
// when event times are tied (NOTES.md, faults found).
// Tolerance 1e-9 relative on statistics (the tools agree with each other to about 1e-13), 1e-8 on P values.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { createSurvival } from '../survival.mjs';
import { createWeightedLogrank } from '../weighted-logrank.mjs';

const here = (p) => new URL(p, import.meta.url);
const R = JSON.parse(readFileSync(here('../../../docs/jobs/partly-finish/g/logrank-refs-r.json'), 'utf8')).cases;
const P = JSON.parse(readFileSync(here('../../../docs/jobs/partly-finish/g/logrank-refs-py.json'), 'utf8')).cases;
const dist = await loadDist();
const WL = createWeightedLogrank({ dist });
const KEYS = ['lung3', 'sim4', 'small2'];
const ORDER = { lung3: [0, 1, 2], sim4: [1, 2, 3, 4], small2: ['ctl', 'trt'] };
let compared = 0;
const near = (label, got, want, rel = 1e-9) => {
  compared++;
  assert.ok(typeof got === 'number' && Number.isFinite(got), `${label}: got ${got}`);
  assert.ok(Math.abs(got - want) <= rel * Math.abs(want) + 1e-300, `${label}: got ${got}, reference ${want}`);
};
const noBadNumbers = (o, path = 'result') => {
  if (typeof o === 'number') assert.ok(Number.isFinite(o), `${path} is ${o}`);
  else if (o && typeof o === 'object') for (const [k, v] of Object.entries(o)) noBadNumbers(v, path + '.' + k);
};
const data = (key, strata = false) => { const d = R[key].data; return { time: d.time, event: d.event, group: d.group, ...(strata ? { strata: d.strata } : {}) }; };
const run = (key, o, strata = false) => { const r = WL.test(data(key, strata), { order: ORDER[key], ...o }); assert.equal(r.ok, true, `${key}: ${r.reason}`); assert.equal(r.analysis, 'weighted-logrank'); noBadNumbers(r); return r; };
const fh = (rho, gamma) => ({ weights: 'fleming-harrington', rho, gamma });

test('R survdiff: chi-squared, df, P, weighted O and E per group and the full covariance, rho 0, 1 and 0.5, plain and stratified', () => {
  for (const key of KEYS) {
    for (const [name, o, strata] of [['rho0', { weights: 'logrank' }, false], ['rho1', fh(1, 0), false], ['rho0.5', fh(0.5, 0), false], ['rho0', { weights: 'logrank' }, true], ['rho1', fh(1, 0), true]]) {
      const ref = R[key][strata ? 'survdiff_strata' : 'survdiff'][name], r = run(key, o, strata), label = `${key} ${name}${strata ? ' strata' : ''}`;
      near(label + ' chi-squared', r.statistic, ref.chisq); assert.equal(r.df, ref.df); near(label + ' p', r.p, ref.p, 1e-8);
      r.groups.forEach((g, j) => { near(`${label} weighted O - E ${j}`, g.score, ref.obs[j] - ref.exp[j], 1e-8); for (let k = 0; k < r.groups.length; k++) near(`${label} V ${j}${k}`, r.variance[j][k], ref.var[j][k], 1e-9); });
      if (name === 'rho0') r.groups.forEach((g, j) => { near(`${label} O ${j}`, g.observed, ref.obs[j], 0); near(`${label} E ${j}`, g.expected, ref.exp[j]); });
      assert.equal(r.stratified, strata); assert.equal(r.nStrata, strata ? 2 : 1);
    }
  }
});

test('statsmodels: Gehan-Breslow, Tarone-Ware and Fleming-Harrington (rho, 0), plain and stratified', () => {
  for (const key of KEYS) {
    for (const [name, o] of [['logrank', { weights: 'logrank' }], ['gb', { weights: 'gehan-breslow' }], ['tw', { weights: 'tarone-ware' }], ['fh1', fh(1, 0)], ['fh0.5', fh(0.5, 0)]]) {
      const ref = P[key].statsmodels[name], a = run(key, o), b = run(key, o, true);
      near(`${key} ${name}`, a.statistic, ref.chisq); near(`${key} ${name} p`, a.p, ref.p, 1e-8);
      near(`${key} ${name} strata`, b.statistic, ref.strata_chisq); near(`${key} ${name} strata p`, b.p, ref.strata_p, 1e-8);
    }
  }
});

test('lifelines: Gehan-Breslow (wilcoxon), Tarone-Ware, Peto-Prentice and Fleming-Harrington (rho, gamma)', () => {
  const map = { logrank: { weights: 'logrank' }, wilcoxon: { weights: 'gehan-breslow' }, 'tarone-ware': { weights: 'tarone-ware' }, peto: { weights: 'peto-prentice' },
    fh_p1_q0: fh(1, 0), fh_p0_q1: fh(0, 1), fh_p1_q1: fh(1, 1), 'fh_p0.5_q2': fh(0.5, 2) };
  for (const key of KEYS) {
    assert.deepEqual(Object.keys(P[key].lifelines).sort(), Object.keys(map).sort());
    for (const [name, o] of Object.entries(map)) { const ref = P[key].lifelines[name], r = run(key, o); near(`${key} ${name}`, r.statistic, ref.chisq); near(`${key} ${name} p`, r.p, ref.p, 1e-8); assert.equal(r.df, ref.df); }
  }
});

test('survMisc, three or more groups: all six weights, the modified Peto weight among them', () => {
  const map = { 1: { weights: 'logrank' }, n: { weights: 'gehan-breslow' }, sqrtN: { weights: 'tarone-ware' }, S1: { weights: 'peto-prentice' }, S2: { weights: 'modified-peto' },
    'FH_p=1_q=1': fh(1, 1), 'FH_p=0_q=1': fh(0, 1), 'FH_p=0.5_q=2': fh(0.5, 2) };
  for (const key of ['lung3', 'sim4']) {
    const seen = new Set();
    for (const set of Object.values(R[key].survMisc)) for (const row of set.lrt) {
      seen.add(row.W); const r = run(key, map[row.W]);
      near(`${key} ${row.W}`, r.statistic, row.chiSq); assert.equal(r.df, row.df); near(`${key} ${row.W} p`, r.p, row.pChisq, 1e-8);
    }
    assert.equal(seen.size, 8);
  }
});

test('the reference comparisons all ran', () => { assert.equal(compared, 436); });

test('the engine\'s own log-rank (survival.mjs): same statistic for log-rank and Tarone-Ware weights, plain and stratified', async () => {
  const sv = createSurvival({ la: await loadLinalg(readFileSync(here('../../linalg/pkg/tally_linalg.wasm'))), dist });
  for (const key of KEYS) for (const strata of [false, true]) for (const weights of ['logrank', 'tarone-ware']) {
    const old = sv.logrank(data(key, strata), { weights }), r = WL.test(data(key, strata), { weights });
    near(`${key} ${weights}`, r.statistic, old.statistic, 1e-10); near(`${key} ${weights} p`, r.p, old.p, 1e-9); assert.equal(r.df, old.df);
    assert.deepEqual(r.groups.map((g) => g.group), old.groups.map((g) => g.group)); // order of first appearance when no order is given
  }
});

test('what the result reports', () => {
  const r = WL.test(data('small2'));
  assert.equal(r.weights, 'gehan-breslow'); // the default of this row
  assert.equal(r.rho, null); assert.equal(r.gamma, null); assert.equal(r.df, 1); assert.equal(r.n, 24); assert.equal(r.nEvents, 15);
  assert.deepEqual(r.groups.map((g) => [g.group, g.n]), [['ctl', 12], ['trt', 12]]); assert.deepEqual(r.warnings, []);
  near('two groups: chi-squared is z squared', r.z * r.z, r.statistic, 1e-12);
  assert.ok(r.z > 0); // control (first group) has more events than expected: scale 8 against 14
  assert.equal(WL.test(data('small2'), { order: ['trt', 'ctl'] }).z, -r.z);
  assert.equal(WL.test(data('sim4')).z, undefined); // z only for two groups
  const f = WL.test(data('sim4'), { weights: 'fleming-harrington' }); assert.equal(f.rho, 1); assert.equal(f.gamma, 0);
});

test('rules that always hold', () => {
  const ALL = [{ weights: 'logrank' }, { weights: 'gehan-breslow' }, { weights: 'tarone-ware' }, { weights: 'peto-prentice' }, { weights: 'modified-peto' }, fh(1, 0), fh(0, 1), fh(0.5, 2)];
  const d = data('sim4'), ds = data('sim4', true);
  const perm = d.time.map((_, i) => i).sort((a, b) => ((a * 7919) % 120) - ((b * 7919) % 120));
  for (const o of ALL) for (const x of [d, ds]) {
    const base = WL.test(x, o), label = `${o.weights} ${o.rho ?? ''} ${o.gamma ?? ''}${x.strata ? ' strata' : ''}`;
    // which group is left out of the quadratic form does not matter: any order of the groups gives the same test
    near(label + ' group order', WL.test(x, { ...o, order: [3, 1, 4, 2] }).statistic, base.statistic, 1e-9);
    // only the order of the times matters
    near(label + ' monotone time', WL.test({ ...x, time: x.time.map((t) => Math.exp(t / 9) - 5) }, o).statistic, base.statistic, 1e-9);
    // the order of the rows does not matter
    const shuffled = Object.fromEntries(Object.entries(x).map(([k, c]) => [k, perm.map((i) => c[i])]));
    near(label + ' rows shuffled', WL.test(shuffled, o).statistic, base.statistic, 1e-9);
    // the weighted O - E sum to zero and each row of the covariance sums to zero
    assert.ok(Math.abs(base.groups.reduce((s, g) => s + g.score, 0)) <= 1e-9 * Math.max(...base.groups.map((g) => Math.abs(g.score))));
    for (const row of base.variance) assert.ok(Math.abs(row.reduce((s, v) => s + v, 0)) <= 1e-9 * Math.max(...row.map(Math.abs)));
    // doubling every row doubles nothing it should not: the statistic is positive and P is a probability
    assert.ok(base.statistic >= 0 && base.p >= 0 && base.p <= 1);
  }
  // Fleming-Harrington (0, 0) is the log-rank test
  near('FH(0,0) = log-rank', WL.test(d, fh(0, 0)).statistic, WL.test(d, { weights: 'logrank' }).statistic, 1e-12);
  // a stratum column with one value is no stratification
  near('one stratum', WL.test({ ...d, strata: d.time.map(() => 'all') }).statistic, WL.test(d).statistic, 0);
  // no censoring and no ties, two groups: Gehan-Breslow weights n = number at risk; multiplying every weight by a constant changes nothing,
  // so Tarone-Ware on the squares of nothing is not tested here; instead: all weights agree when there is a single event time
  const one = { time: [5, 5, 5, 5, 9, 9, 9, 9], event: [1, 1, 1, 0, 0, 0, 0, 0], group: ['a', 'a', 'b', 'b', 'a', 'a', 'b', 'b'] };
  const lr = WL.test(one, { weights: 'logrank' }).statistic;
  for (const o of ALL.filter((w) => !(w.gamma > 0))) near('single event time ' + o.weights, WL.test(one, o).statistic, lr, 1e-12);
});

test('bad input is refused with a reason, never a throw and never NaN', () => {
  const ok = { time: [1, 2, 3, 4, 5, 6], event: [1, 1, 0, 1, 1, 0], group: ['a', 'a', 'b', 'b', 'c', 'c'] };
  const refused = (d, o, reason) => {
    let r; assert.doesNotThrow(() => { r = WL.test(d, o); });
    assert.equal(r.ok, false, `expected ${reason}`); assert.equal(r.analysis, 'weighted-logrank'); assert.equal(r.reason, reason); noBadNumbers(r);
  };
  assert.equal(WL.test(ok).ok, true);
  refused(undefined, undefined, 'data_missing'); refused(null, undefined, 'data_missing'); refused(7, undefined, 'data_missing'); refused([1, 2], undefined, 'data_missing');
  refused({ event: ok.event, group: ok.group }, undefined, 'time_missing');
  refused({ time: ok.time, group: ok.group }, undefined, 'event_missing');
  refused({ time: ok.time, event: ok.event }, undefined, 'group_missing');
  refused({ time: [], event: [], group: [] }, undefined, 'too_few_rows'); refused({ time: [1], event: [1], group: ['a'] }, undefined, 'too_few_rows');
  refused({ ...ok, group: ['a', 'b'] }, undefined, 'columns_differ_in_length'); refused({ ...ok, strata: [1] }, undefined, 'columns_differ_in_length');
  refused({ ...ok, time: [1, 2, null, 4, 5, 6] }, undefined, 'missing_value'); refused({ ...ok, time: [1, 2, NaN, 4, 5, 6] }, undefined, 'missing_value');
  refused({ ...ok, group: ['a', 'a', '', 'b', 'c', 'c'] }, undefined, 'missing_value'); refused({ ...ok, strata: [1, 1, 1, null, 1, 1] }, undefined, 'missing_value');
  refused({ ...ok, time: [1, 2, '3', 4, 5, 6] }, undefined, 'time_not_a_number'); refused({ ...ok, time: [1, 2, -Infinity, 4, 5, 6] }, undefined, 'time_not_a_number');
  refused({ ...ok, event: [1, 1, 0, 3, 1, 0] }, undefined, 'event_not_0_or_1'); refused({ ...ok, event: [1, 1, 0, 'yes', 1, 0] }, undefined, 'event_not_0_or_1');
  refused({ ...ok, group: ['a', 'a', 'a', 'a', 'a', 'a'] }, undefined, 'one_group');
  refused({ ...ok, event: [0, 0, 0, 0, 0, 0] }, undefined, 'no_events');
  refused(ok, { weights: 'wilcoxon-ish' }, 'unknown_weights'); refused(ok, { weights: 7 }, 'unknown_weights');
  refused(ok, fh(-0.5, 0), 'rho_gamma_not_valid'); refused(ok, fh(1, Infinity), 'rho_gamma_not_valid'); refused(ok, fh('1', 0), 'rho_gamma_not_valid');
  refused(ok, { order: ['a', 'b'] }, 'order_does_not_match_groups'); refused(ok, { order: ['a', 'b', 'd'] }, 'order_does_not_match_groups');
  refused({ ...ok, start: [0, 0, 0, 0, 0, 0] }, undefined, 'delayed_entry_not_supported');
  // a group whose rows are all censored before the first event is never compared with anything
  refused({ time: [1, 1, 3, 4, 5, 6], event: [0, 0, 1, 1, 1, 0], group: ['c', 'c', 'a', 'a', 'b', 'b'] }, undefined, 'group_never_at_risk_at_an_event_time');
  // every row an event at the same time: no information, refused, never 0/0
  refused({ time: [3, 3, 3, 3], event: [1, 1, 1, 1], group: ['a', 'a', 'b', 'b'] }, undefined, 'variance_singular');
  // late-effect weights give weight 0 to the first event time; with one event time nothing is left
  refused({ time: [5, 5, 5, 5, 9, 9], event: [1, 1, 1, 0, 0, 0], group: ['a', 'a', 'b', 'b', 'a', 'b'] }, fh(0, 1), 'variance_singular');
  // boolean events are read as 1 and 0
  near('boolean events', WL.test({ ...ok, event: ok.event.map(Boolean) }).statistic, WL.test(ok).statistic, 0);
});

test('experimental units: rows nested in clusters give a warning and the cluster count; independent rows give none', () => {
  const time = [], event = [], group = [], cage = [];
  for (let g = 0; g < 3; g++) for (let c = 0; c < 4; c++) for (let l = 0; l < 5; l++) { time.push(3 + ((g * 7 + c * 5 + l * 3) % 11)); event.push((g + c + l) % 4 === 0 ? 0 : 1); group.push('dose' + g); cage.push(`d${g}c${c}`); }
  const nested = WL.test({ time, event, group, cluster: cage });
  assert.equal(nested.ok, true); assert.equal(nested.n, 60); assert.equal(nested.nClusters, 12); noBadNumbers(nested);
  assert.deepEqual(nested.warnings, ['rows_within_clusters_treated_as_independent']);
  const plain = WL.test({ time, event, group });
  assert.deepEqual(plain.warnings, []); assert.equal(plain.nClusters, undefined); near('same numbers', nested.statistic, plain.statistic, 0);
  assert.deepEqual(WL.test({ time, event, group, cluster: time.map((_, i) => 'row' + i) }).warnings, []);
  assert.equal(WL.test({ time, event, group, cluster: cage.slice(2) }).reason, 'columns_differ_in_length');
});
