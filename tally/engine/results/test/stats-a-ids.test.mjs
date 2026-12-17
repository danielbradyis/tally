// Job stats-a (28 Nov 2026): the front doors of rows 6.5 (rankbiserial, cliffdelta, rankbiserialpaired) and 10.25
// (curve-parameter-test) in index.mjs. The numbers are those of the reference files of rankbiserial.test.mjs and
// ../../nls/test/paramtest.test.mjs (SciPy); here they are read through load(). Experimental units: nested data
// (larvae inside cages, several readings of one animal) give the number of units or a refusal, never the number of rows.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load, META, ALIASES } from '../index.mjs';

const A = await load();
const PYR = JSON.parse(readFileSync(new URL('./refs-rankbiserial-py.json', import.meta.url)));
const PYS = JSON.parse(readFileSync(new URL('./refs-superiority-py.json', import.meta.url)));
const PYP = JSON.parse(readFileSync(new URL('../../nls/test/refs-paramtest-py.json', import.meta.url)));
const near = (got, want, tol, what) => assert.ok(typeof got === 'number' && Math.abs(got - want) <= tol, `${what}: ${got} vs ${want}`);
const relNear = (got, want, tol, what) => near(got, want, tol * Math.abs(want), what);
const g2 = (a, b) => [{ name: 'a', values: a }, { name: 'b', values: b }];

test('the four ids are registered, with their other spellings, and none is unavailable', () => {
  for (const id of ['rankbiserial', 'cliffdelta', 'rankbiserialpaired', 'curve-parameter-test']) { assert.ok(id in META, id); assert.equal(typeof A[id], 'function'); assert.ok(!A.unavailable.includes(id), id); }
  assert.equal(ALIASES.rank_biserial, 'rankbiserial'); assert.equal(ALIASES.cliff_delta, 'cliffdelta'); assert.equal(ALIASES.rank_biserial_paired, 'rankbiserialpaired'); assert.equal(ALIASES.curve_parameter_test, 'curve-parameter-test');
  assert.equal(A.cliff_delta, A.cliffdelta);
});

test('rankbiserial and cliffdelta: the SciPy estimate, the default interval of the probability of superiority carried over, Cliff on request', () => {
  for (const [id, c] of Object.entries(PYR.two)) {
    const r = A.rankbiserial(g2(c.a, c.b), {}), k = A.cliffdelta(g2(c.a, c.b), { method: 'cliff' }), mw = A.mannwhitney(g2(c.a, c.b), {});
    assert.equal(r.ok, true, id); assert.equal(r.analysis, 'rank_biserial'); assert.equal(r.effect.kind, 'rank_biserial'); assert.equal(r.effect.alsoKnownAs, 'cliff_delta'); assert.deepEqual(r.effect.of, [1, 0]);
    near(r.effect.estimate, c.somers_d_scipy, 1e-12, id + ' estimate'); assert.equal(r.effect.method, 'newcombe_5_bm'); assert.equal(r.effect.level, 0.95);
    // every result shows the probability of superiority beside it, and the two agree: r = 2 PS - 1, limits too; the same PS as mannwhitney
    near(r.effect.estimate, 2 * r.superiority.estimate - 1, 1e-15, id); near(r.effect.ci[0], 2 * r.superiority.ci[0] - 1, 1e-15, id); near(r.effect.ci[1], 2 * r.superiority.ci[1] - 1, 1e-15, id);
    assert.deepEqual(r.superiority.ci, mw.superiority.ci, id + ' as mannwhitney'); near(r.superiority.estimate, mw.superiority.estimate, 1e-15, id);
    assert.deepEqual(r.counts.byGroup, [c.a.length, c.b.length]);
    assert.equal(k.analysis, 'cliff_delta'); assert.equal(k.effect.kind, 'cliff_delta'); near(k.effect.estimate, c.somers_d_scipy, 1e-12, id + ' delta');
    if (c.cliff_ci) { near(k.effect.ci[0], c.cliff_ci[0], 1e-9, id + ' Cliff lower'); near(k.effect.ci[1], c.cliff_ci[1], 1e-9, id + ' Cliff upper'); }
    else { assert.equal(k.effect.ci, null); assert.equal(k.effect.reason, 'estimate_at_bound'); assert.ok(r.effect.ci, 'the default still gives an interval at the bound'); }
    // swapping the groups changes the sign
    near(A.rankbiserial(g2(c.b, c.a), {}).effect.estimate, -r.effect.estimate, 1e-12, id + ' swapped');
  }
  const u = PYS.sd_ratio_3_5_15, r = A.rankbiserial(g2(u.a, u.b), { level: 0.9 });
  near(r.effect.ci[0], 2 * u.level90[0] - 1, 2e-8, '90% lower'); near(r.effect.ci[1], 2 * u.level90[1] - 1, 2e-8, '90% upper'); assert.equal(r.superiority.level, 0.9);
});

test('rankbiserialpaired: the SciPy signed-rank sum and the stored intervals; group 2 minus group 1', () => {
  for (const [id, c] of Object.entries(PYR.paired)) {
    const before = c.d.map((_, i) => 10 + i), after = c.d.map((v, i) => 10 + i + v), d = after.map((v, i) => v - before[i]);
    if (d.some((v, i) => v !== c.d[i])) continue;   // only sets whose differences survive the addition exactly
    const r = A.rankbiserialpaired([{ name: 'before', values: before }, { name: 'after', values: after }], {});
    assert.equal(r.ok, true, id); assert.equal(r.analysis, 'rank_biserial_paired'); assert.equal(r.effect.kind, 'rank_biserial_matched_pairs');
    near(r.effect.estimate, c.r, 1e-12, id + ' r'); near(r.signedRanks.positive, c.t_plus_scipy, 1e-12, id + ' T+');
    near(r.effect.ci[0], c.score_u[0], 1e-9, id + ' lower'); near(r.effect.ci[1], c.score_u[1], 1e-9, id + ' upper');
    assert.equal(r.effect.zerosDropped, c.zeros); assert.deepEqual(r.counts, { pairs: c.d.length, used: c.n, unit: 'pair' });
    near(A.rankbiserialpaired([{ name: 'after', values: after }, { name: 'before', values: before }], {}).effect.estimate, -c.r, 1e-12, id + ' swapped');
  }
  const z = PYR.paired.ties_zeros_15, zero = z.d.map(() => 0);
  const r = A.rankbiserialpaired(g2(zero, z.d), { method: 'fisher_z', level: 0.95 });
  near(r.effect.ci[0], z.fisher_z[0], 1e-9, 'fisher z lower'); near(r.effect.ci[1], z.fisher_z[1], 1e-9, 'fisher z upper'); assert.equal(r.effect.zerosDropped, 1);
  near(A.rankbiserialpaired(g2(zero, z.d), { level: 0.9 }).effect.ci[0], z.score_u_90[0], 1e-9, '90% lower');
});

test('experimental units, two groups: larvae inside cages are refused or averaged to one value per cage, n = cages', () => {
  const cage = (name, vals) => ({ name, values: vals.flat(), holders: vals.flatMap((v, i) => v.map(() => name + i)) });
  const a = cage('a', [[1, 2, 3], [4, 5, 6], [2, 3, 4], [1, 1, 2]]), b = cage('b', [[5, 6, 7], [8, 9, 7], [2, 2, 2], [6, 7, 9]]);
  for (const id of ['rankbiserial', 'cliffdelta']) {
    const no = A[id]([a, b], {});
    assert.equal(no.ok, false); assert.equal(no.reason, 'units_repeated'); assert.equal(no.units, 8); assert.equal(no.rows, 24);
    const r = A[id]([a, b], { duplicates: 'average' });
    assert.equal(r.ok, true); assert.deepEqual(r.counts.byGroup, [4, 4]); assert.equal(r.counts.total, 8); assert.deepEqual(r.units, { stated: true, n: 8, rows: 24, averaged: true });
    assert.ok(r.warnings.includes('rows_averaged_within_units'));
    // cage means: a 2 5 3 4/3, b 6 8 2 22/3: of 16 pairs b is above a in 13, below in 2 and level in 1 (2 and 2)
    near(r.effect.estimate, (13 - 2) / 16, 1e-15, 'delta on cage means'); near(r.superiority.estimate, 13.5 / 16, 1e-15, 'PS on cage means');
    const flat = A[id](g2([2, 5, 3, 4 / 3], [6, 8, 2, 22 / 3]), {});
    assert.deepEqual(r.effect.ci, flat.effect.ci, 'the interval is that of the 8 cage means, not of the 24 larvae');
    assert.notDeepEqual(A[id](g2(a.values, b.values), {}).effect.ci, r.effect.ci);
    assert.ok(flat.warnings.includes('assumes_each_value_is_a_separate_unit')); assert.equal(flat.units.stated, false);
    // one value per cage with the cage named: no warning
    const named = A[id]([{ name: 'a', values: [2, 5, 3, 4 / 3], holders: ['a0', 'a1', 'a2', 'a3'] }, { name: 'b', values: [6, 8, 2, 22 / 3], holders: ['b0', 'b1', 'b2', 'b3'] }], {});
    assert.equal(named.units.n, 8); assert.deepEqual(named.warnings, []);
    assert.equal(A[id]([{ ...a, Holders: a.holders, holders: undefined }, b], {}).reason, 'holder_key_misspelt');
  }
});

test('experimental units, matched pairs: several pairs from one animal are refused or averaged to one pair per animal, n = animals', () => {
  const before = [10, 11, 12, 20, 21, 30, 31, 32, 40], after = [12, 14, 13, 19, 21, 35, 36, 34, 44], animal = ['m1', 'm1', 'm1', 'm2', 'm2', 'm3', 'm3', 'm3', 'm4'];
  const groups = [{ name: 'before', values: before }, { name: 'after', values: after }];
  const no = A.rankbiserialpaired(groups, { holders: animal });
  assert.equal(no.ok, false); assert.equal(no.reason, 'units_repeated'); assert.equal(no.units, 4); assert.equal(no.rows, 9);
  const r = A.rankbiserialpaired(groups, { holders: animal, duplicates: 'average' });
  // animal means of after - before: 2, -0.5, 4, 4: |d| midranks 0.5 -> 1, 2 -> 2, 4 4 -> 3.5 each: T+ = 9, T- = 1
  assert.equal(r.ok, true); assert.deepEqual(r.counts, { pairs: 4, used: 4, unit: 'pair' }); assert.deepEqual(r.units, { stated: true, n: 4, rows: 9, averaged: true });
  assert.equal(r.signedRanks.positive, 9); assert.equal(r.signedRanks.negative, 1); near(r.effect.estimate, 0.8, 1e-15, 'r on animal means');
  assert.ok(r.warnings.includes('rows_averaged_within_units'));
  assert.deepEqual(r.effect.ci, A.rankbiserialpaired(g2([0, 0, 0, 0], [2, -0.5, 4, 4]), {}).effect.ci, 'the interval of 4 animals, not of 9 rows');
  const plain = A.rankbiserialpaired(groups, {});
  assert.equal(plain.counts.pairs, 9); assert.ok(plain.warnings.includes('assumes_each_value_is_a_separate_unit'));
  // the unit column with the data instead; both places must agree; one label per pair
  assert.equal(A.rankbiserialpaired([{ ...groups[0], holders: animal }, groups[1]], { duplicates: 'average' }).units.n, 4);
  assert.equal(A.rankbiserialpaired([{ ...groups[0], holders: animal }, groups[1]], { holders: [...animal].reverse() }).reason, 'holder_and_holders_differ');
  assert.equal(A.rankbiserialpaired(groups, { holders: ['m1', 'm2'] }).reason, 'holders_length_differs');
  assert.equal(A.rankbiserialpaired(groups, { holders: 'animal' }).reason, 'holders_length_differs');
  assert.equal(A.rankbiserialpaired(groups, { Holders: animal }).reason, 'holder_key_misspelt');
  assert.equal(A.rankbiserialpaired(groups, { holders: animal, duplicates: 'drop' }).reason, 'bad_duplicates');
});

test('curve-parameter-test: the SciPy numbers through the door', () => {
  for (const [id, c] of Object.entries(PYP).filter(([, v]) => v && v.model)) for (const t of c.tests) {
    const r = A['curve-parameter-test']({ model: c.model, x: c.x, y: c.y, parameter: t.parameter, value: t.value }, {}), w = `${id} ${t.parameter} against ${t.value}`;
    assert.equal(r.ok, true, w); assert.equal(r.analysis, 'curve-parameter-test'); assert.equal(r.model, c.model); assert.equal(r.df, c.df); assert.equal(r.n, c.x.length);
    relNear(r.wald.t, t.wald_t, 1e-6, w + ' wald t'); relNear(r.wald.p, t.wald_p, 1e-5, w + ' wald p'); relNear(r.profile.F, t.F, 1e-6, w + ' F'); relNear(r.profile.p, t.profile_p, 1e-5, w + ' p');
    assert.equal(r.reported, 'profile'); assert.equal(r.p, r.profile.p); assert.equal(r.differs, t.profile_p < 0.05); assert.equal(r.inside, t.profile_p > 0.05);
  }
  const c = PYP.ryegrass, at = A['curve-parameter-test']({ model: 'LL4', x: c.x, y: c.y, parameter: 'e', value: c.estimates.e }, { level: 0.9 });
  assert.equal(at.level, 0.9); assert.ok(at.p > 0.999, 'against the fitted value p = 1'); assert.equal(at.differs, false);
  // options.fit go to the fit: with the bottom held at 0 the same question has another answer, and the bottom cannot be tested
  const held = A['curve-parameter-test']({ model: 'LL4', x: c.x, y: c.y, parameter: 'e', value: 3.5 }, { fit: { fixed: { c: 0 } } });
  assert.equal(held.ok, true); assert.equal(held.df, c.df + 1);
  const not = A['curve-parameter-test']({ model: 'LL4', x: c.x, y: c.y, parameter: 'c', value: 0.2 }, { fit: { fixed: { c: 0 } } });
  assert.equal(not.ok, false); assert.equal(not.reason, 'unknown_parameter'); assert.deepEqual(not.parameters, ['b', 'd', 'e']);
});

test('every door refuses what it cannot read with a reason and never throws', () => {
  const ok2 = g2([1, 2, 3], [2, 3, 4]);
  for (const id of ['rankbiserial', 'cliffdelta', 'rankbiserialpaired']) {
    const want = id === 'rankbiserial' ? 'rank_biserial' : id === 'cliffdelta' ? 'cliff_delta' : 'rank_biserial_paired';
    for (const bad of [undefined, null, 3, 'x', {}, [], [ok2[0]], [...ok2, ok2[0]]]) { const r = A[id](bad, {}); assert.equal(r.ok, false, id); assert.equal(r.reason, 'wrong_number_of_groups', id + ' ' + JSON.stringify(bad)); assert.equal(r.analysis, want); }
    for (const bad of [g2([1, 'x', 3], [1, 2, 3]), g2([1, NaN, 3], [1, 2, 3]), g2([1, Infinity, 3], [1, 2, 3]), [{ name: 'a' }, ok2[1]], [null, ok2[1]], g2('123', [1, 2, 3])]) assert.equal(A[id](bad, {}).reason, 'values_not_numbers', id);
    assert.equal(A[id](g2([], []), {}).reason, 'empty_group', id);
    for (const [o, option] of [[{ level: 1 }, 'level'], [{ level: 0 }, 'level'], [{ level: '0.9' }, 'level'], [{ method: 'nonsense' }, 'method'], [{ method: 'constructor' }, 'method'], [3, 'options'], ['x', 'options'], [[], 'options'], [{ Level: 0.9 }, 'Level'], [{ duplicate: 'average' }, 'duplicate'], [{ sesoi: 1 }, 'sesoi']]) {
      const r = A[id](ok2, o); assert.equal(r.ok, false, id + ' ' + JSON.stringify(o)); assert.equal(r.reason, 'bad-option'); assert.equal(r.option, option, id + ' ' + JSON.stringify(o));
    }
    assert.equal(A[id](ok2, null).ok, true); assert.equal(A[id](ok2).ok, true);
  }
  assert.equal(A.rankbiserial(g2([], [1, 2]), {}).reason, 'empty_group');
  assert.equal(A.rankbiserialpaired(g2([1, 2, 3], [1, 2]), {}).reason, 'unequal_lengths');
  assert.equal(A.rankbiserialpaired(g2([1, 2, 3], [1, 2, 3]), {}).reason, 'all_differences_zero');
  const one = A.rankbiserial(g2([1], [2, 3]), {}); assert.equal(one.ok, true); assert.equal(one.effect.ci, null); assert.equal(one.effect.reason, 'fewer_than_2_units'); assert.equal(one.effect.estimate, 1);
  const pair1 = A.rankbiserialpaired(g2([1, 5], [1, 7]), {}); assert.equal(pair1.ok, true); assert.equal(pair1.effect.ci, null); assert.equal(pair1.effect.reason, 'fewer_than_2_units');
  // text from a file stays data: a group name is passed through untouched, never run or built into a message
  assert.equal(A.rankbiserial([{ name: '<img src=x onerror=alert(1)>', values: [1, 2] }, { name: '__proto__', values: [2, 3] }], {}).groups[0].name, '<img src=x onerror=alert(1)>');

  const T = A['curve-parameter-test'], x = PYP.ryegrass.x, y = PYP.ryegrass.y, q = { model: 'LL4', x, y, parameter: 'e', value: 3 };
  for (const bad of [undefined, null, 3, 'x', [], {}]) assert.equal(T(bad, {}).reason, 'model_needed');
  assert.equal(T({ ...q, parameter: undefined }, {}).reason, 'parameter_needed'); assert.equal(T({ ...q, parameter: 3 }, {}).reason, 'parameter_needed');
  assert.equal(T({ ...q, value: undefined }, {}).reason, 'value_needed'); assert.equal(T({ ...q, value: null }, {}).reason, 'value_needed');
  for (const v of ['3', NaN, Infinity, {}, []]) assert.equal(T({ ...q, value: v }, {}).reason, 'bad_value', String(v));
  for (const v of [0, -1]) { const r = T({ ...q, value: v }, {}); assert.equal(r.reason, 'value_outside_range'); assert.deepEqual(r.range, { lower: 0, upper: Infinity }); }
  for (const p of ['zz', 'constructor', '__proto__', 'toString']) { const r = T({ ...q, parameter: p }, {}); assert.equal(r.ok, false); assert.equal(r.reason, 'unknown_parameter'); assert.deepEqual(r.parameters, ['b', 'c', 'd', 'e']); }
  for (const lv of [0, 1, '0.9', -1]) { const r = T(q, { level: lv }); assert.equal(r.reason, 'bad-option', String(lv)); assert.equal(r.option, 'level'); }
  for (const f of [null, 3, 'x', []]) { const r = T(q, { fit: f }); assert.equal(r.reason, 'bad-option'); assert.equal(r.option, 'fit'); }
  for (const o of [3, 'x', []]) { const r = T(q, o); assert.equal(r.reason, 'bad-option'); assert.equal(r.option, 'options'); }
  assert.equal(T(q, { Level: 0.9 }).option, 'Level'); assert.equal(T(q, { starts: [] }).option, 'starts'); assert.equal(T(q, null).ok, true); assert.equal(T(q).ok, true);
  for (const m of ['NOPE', 3, {}, { names: ['a'], f: () => 1 }]) { const r = T({ ...q, model: m }, {}); assert.equal(r.ok, false, JSON.stringify(m)); assert.equal(r.reason, 'fit_failed'); }
  assert.equal(T({ ...q, x: [1, 2], y: [1, 2] }, {}).reason, 'fit_failed'); assert.equal(T({ ...q, x: 'abc' }, {}).ok, false);
});

// Fix round (science review a3f671f54e35a5f6e, 29 Nov 2026), 2: the label and the small-sample warning reach the result.
test('the doors say when an interval rests on simulation only, and the paired door warns below 15 pairs', () => {
  const LABEL = 'interval_validated_by_simulation_only', LOW = 'fewer_than_15_pairs_interval_may_cover_less';
  const c = PYR.two.continuous_8_12, r = A.rankbiserial(g2(c.a, c.b), {});
  assert.equal(r.effect.validation, LABEL); assert.equal(r.superiority.validation, LABEL); assert.ok(!r.warnings.includes(LOW));
  assert.equal(A.cliffdelta(g2(c.a, c.b), { method: 'cliff' }).effect.validation, undefined);
  assert.deepEqual(A.cliffdelta(g2(c.a, c.b), { method: 'cliff' }).effect.quantile, { distribution: 't', df: c.a.length + c.b.length - 2 });
  const d = PYR.paired.mixture_20.d, zero = d.map(() => 0);
  const big = A.rankbiserialpaired(g2(zero, d), {}), small = A.rankbiserialpaired(g2(zero.slice(0, 10), d.slice(0, 10)), {});
  assert.equal(big.effect.validation, LABEL); assert.ok(!big.warnings.includes(LOW)); assert.equal(big.effect.caution, undefined);
  assert.equal(small.effect.validation, LABEL); assert.ok(small.warnings.includes(LOW)); assert.equal(small.effect.caution, LOW);
  const fz = A.rankbiserialpaired(g2(zero.slice(0, 10), d.slice(0, 10)), { method: 'fisher_z' });
  assert.equal(fz.effect.validation, undefined); assert.ok(!fz.warnings.includes(LOW));
});

// Fix round, 3: the unit of each row of a curve. `holders` (one label per row: the well, the animal), with the data or in the
// options, is read through units.mjs as the paired door reads it: several rows of one unit are refused, or averaged on request.
// The same wells read three times are 12 wells, not 36 values.
test('experimental units, curves: the same wells read three times are refused or averaged to one value per well (curve-parameter-test and the IC50 doors)', () => {
  const NO_UNIT = 'assumes_each_value_is_a_separate_unit', AVERAGED = 'rows_averaged_within_units';
  const triple = (x, y) => ({ x: x.flatMap(v => [v, v, v]), y: y.flatMap(v => [v - 1, v, v + 1]), holders: x.flatMap((_, i) => ['w' + i, 'w' + i, 'w' + i]) });
  { // curve-parameter-test, Puromycin (12 wells)
    const c = PYP.puromycin, T = A['curve-parameter-test'], t = triple(c.x, c.y), ask = { model: 'MM', parameter: 'K', value: 0.1 };
    const once = T({ ...ask, x: c.x, y: c.y }, {});
    const no = T({ ...ask, ...t }, {});
    assert.equal(no.ok, false); assert.equal(no.analysis, 'curve-parameter-test'); assert.equal(no.reason, 'units_repeated'); assert.equal(no.units, 12); assert.equal(no.rows, 36); assert.equal(no.instead, 'average');
    const avg = T({ ...ask, ...t }, { duplicates: 'average' });
    assert.equal(avg.ok, true); assert.equal(avg.n, 12); assert.equal(avg.df, 10); assert.deepEqual(avg.units, { stated: true, n: 12, rows: 36, averaged: true }); assert.deepEqual(avg.warnings, [AVERAGED]);
    near(avg.profile.F, once.profile.F, 1e-9, 'F of the 12 well means'); near(avg.p, once.p, 1e-12, 'p of the 12 well means'); near(avg.wald.t, once.wald.t, 1e-9, 't');
    // the unit column in the options instead of with the data: the same
    const { holders, ...rows } = t; assert.deepEqual(T({ ...ask, ...rows }, { holders, duplicates: 'average' }), avg);
    // no unit named: every row counted as a unit, and the result says so
    assert.deepEqual(once.warnings, [NO_UNIT]); assert.deepEqual(once.units, { stated: false, n: null, rows: 12 });
    const flat = T({ ...ask, ...rows }, {}); assert.equal(flat.df, 34); assert.deepEqual(flat.warnings, [NO_UNIT]); assert.ok(flat.p < avg.p, 'three reads counted as three wells give a smaller p');
    // one row per well with the well named: no warning
    const named = T({ ...ask, x: c.x, y: c.y, holders: c.x.map((_, i) => 'w' + i) }, {}); assert.deepEqual(named.warnings, []); assert.deepEqual(named.units, { stated: true, n: 12, rows: 12 }); assert.equal(named.p, once.p);
    // refusals of the unit column
    assert.equal(T({ ...ask, ...rows, holders: ['a', 'b'] }, {}).reason, 'holders_length_differs'); assert.equal(T({ ...ask, ...rows, holders: 'well' }, {}).reason, 'holders_length_differs');
    assert.equal(T({ ...ask, ...rows, Holders: holders }, {}).reason, 'holder_key_misspelt'); assert.equal(T({ ...ask, ...rows }, { Holder: holders }).reason, 'holder_key_misspelt');
    assert.equal(T({ ...ask, ...t }, { holders: [...holders].reverse() }).reason, 'holder_and_holders_differ');
    assert.equal(T({ ...ask, ...t }, { duplicates: 'drop' }).reason, 'bad_duplicates');
    // one well cannot hold two concentrations
    const mixed = T({ ...ask, ...rows, holders: holders.map((h, i) => (i === 6 ? 'w0' : h)) }, { duplicates: 'average' }); assert.equal(mixed.ok, false); assert.equal(mixed.reason, 'holder_spans_several_levels'); assert.equal(mixed.column, 'x');
    // per-row weights cannot follow rows that are averaged
    const w = T({ ...ask, ...t }, { duplicates: 'average', fit: { weights: t.x.map(() => 1) } }); assert.equal(w.ok, false); assert.equal(w.reason, 'weights_with_averaged_units');
  }
  { // the IC50 doors: ten wells
    const x = [0.01, 0.03, 0.1, 0.3, 1, 3, 10, 30, 100, 300], y = [99, 97, 92, 80, 55, 28, 12, 5, 2, 1], t = triple(x, y);
    for (const id of ['ic50-absolute', 'ic50-relative', 'ic50-rules']) {
      const once = A[id]({ model: 'LL4', x, y }, {}), no = A[id]({ model: 'LL4', ...t }, {});
      assert.equal(once.ok, true, id);
      assert.equal(no.ok, false, id); assert.equal(no.analysis, id); assert.equal(no.reason, 'units_repeated'); assert.equal(no.units, 10); assert.equal(no.rows, 30);
      const avg = A[id]({ model: 'LL4', ...t }, { duplicates: 'average' });
      assert.equal(avg.ok, true, id); assert.deepEqual(avg.units, { stated: true, n: 10, rows: 30, averaged: true }); assert.ok(avg.warnings.includes(AVERAGED), id);
      for (const w of once.warnings) assert.ok(avg.warnings.includes(w), id + ' keeps ' + w);
      if (id !== 'ic50-rules') { near(avg.estimate, once.estimate, 1e-9 * once.estimate, id + ' estimate of the 10 well means'); near(avg.interval.lower, once.interval.lower, 1e-7, id + ' lower'); near(avg.interval.upper, once.interval.upper, 1e-7, id + ' upper'); }
      else assert.equal(avg.concentrations, 10);
      if (id === 'ic50-absolute') { assert.equal(avg.df, 6); const { holders, ...rows } = t; assert.equal(A[id]({ model: 'LL4', ...rows }, {}).df, 26, 'without the unit column the 30 reads are 30 wells'); }
      const { holders, ...rows } = t;
      assert.deepEqual(A[id]({ model: 'LL4', ...rows }, { holders, duplicates: 'average' }), avg, id + ': the unit column in the options');
      assert.equal(A[id]({ model: 'LL4', ...rows, holders: ['a'] }, {}).reason, 'holders_length_differs', id);
      assert.equal(A[id]({ model: 'LL4', ...rows, Holders: holders }, {}).reason, 'holder_key_misspelt', id);
      assert.equal(A[id]({ model: 'LL4', ...t }, { duplicates: 'drop' }).reason, 'bad_duplicates', id);
      const named = A[id]({ model: 'LL4', x, y, holders: x.map((_, i) => 'w' + i) }, {});
      assert.deepEqual(named.units, { stated: true, n: 10, rows: 10 }); assert.deepEqual(named.warnings, once.warnings, id + ': one row per well, named: no further warning');
    }
  }
});

// Fix round, 4: after averaging, every count in the result is of units.
test('paired and two-group results after averaging: groups[].n is the number of units, not of rows', () => {
  const before = [10, 11, 12, 20, 21, 30, 31, 32, 40], after = [12, 14, 13, 19, 21, 35, 36, 34, 44], animal = ['m1', 'm1', 'm1', 'm2', 'm2', 'm3', 'm3', 'm3', 'm4'];
  const groups = [{ name: 'before', values: before }, { name: 'after', values: after }];
  const r = A.rankbiserialpaired(groups, { holders: animal, duplicates: 'average' });
  assert.deepEqual(r.groups, [{ name: 'before', n: 4 }, { name: 'after', n: 4 }]); assert.equal(r.counts.pairs, 4); assert.equal(r.units.n, 4); assert.equal(r.units.rows, 9);
  assert.deepEqual(A.rankbiserialpaired(groups, {}).groups, [{ name: 'before', n: 9 }, { name: 'after', n: 9 }]);
  const cage = (name, vals) => ({ name, values: vals.flat(), holders: vals.flatMap((v, i) => v.map(() => name + i)) });
  const two = A.rankbiserial([cage('a', [[1, 2, 3], [4, 5, 6], [2, 3, 4]]), cage('b', [[5, 6, 7], [8, 9, 7], [6, 7, 9], [1, 2]])], { duplicates: 'average' });
  assert.deepEqual(two.groups, [{ name: 'a', n: 3 }, { name: 'b', n: 4 }]); assert.deepEqual(two.counts.byGroup, [3, 4]);
});
