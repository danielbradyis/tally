// Statistics batch 5 (8 Dec 2026): Hsu MCB (5.21), actuarial life table (12.8), row and column summaries, normalising,
// transforms and linearising plots (1.6), Table 1 (1.22), data checks (1.15). References: refs-sb3.json, made by
// make_refs_sb3.py (NumPy, SciPy 1.18.1 incl. multivariate_t, pandas). Tolerances: Dunnett critical values 2e-4 (the
// SciPy reference is a randomised lattice integral, about 1e-5 in probability); MCB limits 2e-4 x the standard error;
// closed forms 1e-12 relative; chi-square P 1e-9.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load } from '../index.mjs';

const REF = JSON.parse(readFileSync(new URL('./refs-sb3.json', import.meta.url), 'utf8'));
const near = (got, want, tol, what) => assert.ok(Number.isFinite(got) && Math.abs(got - want) <= tol * Math.max(1, Math.abs(want)), `${what}: ${got} vs ${want}`);
const A = await load();

test('5.21 Hsu MCB: critical values match SciPy multivariate t; constrained intervals match', () => {
  for (const [k, r] of REF.mcb.entries()) {
    const g = A.hsu_mcb(r.groups.map(values => ({ values })));
    assert.equal(g.ok, true);
    near(g.sdPooled, r.sd, 1e-12, `case ${k} sd`);
    g.groups.forEach((x, i) => { near(x.critical, r.crit[i], 2e-4, `case ${k} d ${i}`); near(x.lower, r.lower[i], 2e-4, `case ${k} lower ${i}`); near(x.upper, r.upper[i], 2e-4, `case ${k} upper ${i}`); });
  }
  const s = A.hsu_mcb(REF.mcb[0].groups.map(values => ({ values: values.map(v => -v) })), { best: 'smallest' });
  s.groups.forEach((x, i) => near(x.upper, REF.mcb[0].upper[i], 2e-4, `smallest ${i}`));
  assert.equal(A.hsu_mcb([{ values: [1, 2] }]).reason, 'two_groups_needed');
  assert.equal(A.hsu_mcb([{ values: [1, 2] }, { values: [2, 3] }], { best: 'top' }).reason, 'bad_best');
  const two = A.hsu_mcb([{ values: [1, 2, 3] }, { values: [4, 5, 6] }]); assert.equal(two.groups[0].verdict, 'not_the_best');
});

test('12.8 actuarial life table equals the Cutler-Ederer definitions in NumPy', () => {
  const r = REF.life, g = A.life_table({ time: r.time, event: r.event, breaks: r.breaks });
  assert.equal(g.ok, true);
  r.rows.forEach((w, j) => {
    const x = g.intervals[j];
    assert.equal(x.entering, w.entering); assert.equal(x.events, w.events); assert.equal(x.withdrawn, w.withdrawn);
    near(x.proportionTerminating, w.q, 1e-12, `q ${j}`); near(x.cumulativeSurvival, w.S, 1e-12, `S ${j}`); near(x.se, w.se, 1e-12, `se ${j}`);
    if (w.density !== null) { near(x.density, w.density, 1e-12, `f ${j}`); near(x.hazard, w.hazard, 1e-12, `h ${j}`); }
  });
  const t = A.life_table({ breaks: [0, 1, 2], events: [10, 5, 2], withdrawn: [2, 0, 1] });
  assert.equal(t.intervals[0].entering, 20); near(t.intervals[0].proportionTerminating, 10 / 19, 1e-12, 'summary q');
  assert.equal(A.life_table({ breaks: [0, 2, 1], time: [1], event: [1] }).reason, 'breaks_not_increasing');
});

test('1.6 summaries, fraction of total, normalise, baseline, transforms and linearising plots equal NumPy', () => {
  const r = REF.tr, c = { columns: r.columns };
  A.row_column_summaries(c).rows.forEach((x, i) => near(x.mean, r.rowMeans[i], 1e-12, `row mean ${i}`));
  A.fraction_of_total(c).columns.a.forEach((v, i) => near(v, r.fracColA[i], 1e-12, `frac col ${i}`));
  A.fraction_of_total(c, { of: 'row' }).columns.b.forEach((v, i) => near(v, r.fracRowB[i], 1e-12, `frac row ${i}`));
  A.normalise_columns(c).columns.a.forEach((v, i) => near(v, r.normA[i], 1e-12, `norm ${i}`));
  A.remove_baseline(c).columns.b.forEach((v, i) => near(v, r.baseB[i], 1e-12, `base ${i}`));
  A.transform_columns(c, { fn: 'log10' }).columns.b.forEach((v, i) => near(v, r.log10B[i], 1e-12, `log10 ${i}`));
  const lg = A.transform_columns(c, { fn: 'logit' }); assert.deepEqual(lg.columns.b, [null, 0, null, null]); assert.deepEqual(lg.skipped.b, [0, 2, 3]);
  const sc = A.linearise({ x: [1, 3, 8], y: [5, 9, 12] }, { plot: 'scatchard' });
  assert.deepEqual(sc.x, r.scatchardX); sc.y.forEach((v, i) => near(v, r.scatchardY[i], 1e-12, `scatchard ${i}`));
  const h = A.linearise({ x: [1, 3, 8], y: [5, 9, 12] }, { plot: 'hill', ymax: 15 });
  h.x.forEach((v, i) => near(v, r.hillX[i], 1e-12, `hill x ${i}`)); h.y.forEach((v, i) => near(v, r.hillY[i], 1e-12, `hill y ${i}`));
  assert.equal(A.transform_columns(c, { fn: 'constructor' }).reason, 'bad_fn');
  assert.equal(A.linearise({ x: [1], y: [1] }, { plot: 'hill' }).reason, 'ymax_needed');
});

test('1.22 Table 1 by group equals pandas, with missing values counted and no tests', () => {
  const r = REF.t1, g = A.table_1({ group: r.group, variables: { age: r.age, sex: r.sex } });
  assert.equal(g.ok, true); assert.equal(g.tests, 'none_by_design');
  for (const grp of Object.keys(r.byGroup)) {
    const w = r.byGroup[grp], age = g.variables[0].byGroup.find(x => x.group === grp), sex = g.variables[1].byGroup.find(x => x.group === grp);
    assert.equal(age.n, w.n); assert.equal(age.missing, w.missing);
    for (const f of ['mean', 'sd', 'median', 'q1', 'q3']) near(age[f], w[f], 1e-12, `${grp} ${f}`);
    assert.equal(sex.n, w.sexN); assert.equal(sex.levels.find(l => l.level === 'F').count, w.F);
  }
  assert.equal(A.table_1({ variables: { a: [1, 2], b: [1] } }).reason, 'lengths_differ');
});

test('1.15 data checks: Benford chi-square and MAD, last digits, repeated values, copied columns', () => {
  const r = REF.dc, g = A.data_checks({ values: r.values }, { decimals: 2 });
  assert.equal(g.ok, true);
  assert.deepEqual(g.benford.digits.map(d => d.count), r.counts);
  near(g.benford.chiSquare, r.chi, 1e-10, 'chi'); near(g.benford.p, r.p, 1e-9, 'p'); near(g.benford.mad, r.mad, 1e-12, 'mad');
  assert.deepEqual(g.lastDigits.counts, r.lastCounts); near(g.lastDigits.chiSquare, r.lastChi, 1e-10, 'last chi'); near(g.lastDigits.p, r.lastP, 1e-9, 'last p');
  const c = A.data_checks({ columns: { a: [1, 2, 3], b: [1, 2, 3], c: [3, 4, 5], d: [2, 4, 6], e: [5, 1, 9] } });
  assert.deepEqual(c.copiedColumns.map(x => x.relation + ':' + x.columns.join('')), ['identical:ab', 'constant_difference:ac', 'constant_ratio:ad', 'constant_difference:bc', 'constant_ratio:bd']);
  assert.equal(c.repeated.totalRepeated, 5);
});

test('1.15 fix round (science review): first digit without rounding, constant columns not flagged', () => {
  const g = A.data_checks({ values: [0.9999999999999999, 1.9999999999999998, 29.999999999999996] });
  assert.deepEqual(g.benford.digits.filter(d => d.count).map(d => d.digit), [1, 2, 9]);
  assert.deepEqual(g.benford.warnings, ['fewer_than_100_values', 'spans_under_2_orders_of_magnitude']);
  assert.deepEqual(A.data_checks({ columns: { a: [1, 2, 3], z: [0, 0, 0], k: [5, 5, 5], k2: [7, 7, 7] } }).copiedColumns, []);
});

test('batch 5 fix round (code review): group caps, prototype names, large inputs', () => {
  const uneq = Array.from({ length: 7 }, (_, k) => ({ values: Array.from({ length: 3 + (k % 2) }, (_, i) => i + k) }));
  assert.equal(A.hsu_mcb(uneq).reason, 'too_many_groups_of_unequal_size');
  assert.equal(A.transform_columns(JSON.parse('{"columns":{"__proto__":[1,2],"b":[1,2]}}'), { fn: 'ln' }).reason, 'bad_column_name');
  assert.equal(A.data_checks(JSON.parse('{"columns":{"__proto__":[1,2],"b":[1,2]}}')).reason, 'bad_column_name');
  assert.equal(A.remove_baseline({ columns: { a: [1, 2] } }, { baseline: 'constructor' }).reason, 'bad_baseline');
  assert.equal(A.data_checks({ values: new Array(1e6 + 1).fill(1) }).reason, 'too_many_values');
});
