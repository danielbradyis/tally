// Job group-doors-units (26 Nov 2026). The group doors (welch, logwelch, welchanova, dunnettt3, tamhanet2, brownforsythe,
// levene, bartlett, kstwo, mannwhitney, kruskal, eachcontrol) and the experimental unit the user names (Daniel, 26 Nov:
// the statistics follow the unit that is named; scope page Q106).
// Nested data: larvae (rows) inside cages (units), 2 to 4 larvae a cage, 4 to 6 cages a group.
// Reference: tally/docs/jobs/group-doors-units/reference.py (SciPy 1.18.1: ttest_ind equal_var False, mannwhitneyu exact,
// ks_2samp exact, kruskal, levene center mean and median, bartlett; statsmodels 0.15.0 anova_oneway use_var unequal; the
// Brown-Forsythe (1974) and Dunnett (1980) T3 formulas written out there), stored in refs-group-doors-units.json:
// `units` = the answers on the cage means, `rows` = the answers on the larvae as given.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load } from '../index.mjs';

const J = JSON.parse(readFileSync(new URL('./refs-group-doors-units.json', import.meta.url), 'utf8'));
const A = await load();
const NO_UNIT = 'assumes_each_value_is_a_separate_unit', AVERAGED = 'rows_averaged_within_units', SHARED = 'unit_names_shared_between_groups_counted_as_separate_units';
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol * (1e-300 + Math.abs(b)), `${what}: got ${a}, reference ${b}`);
const sumOf = a => a.reduce((s, v) => s + v, 0);

// the three forms of each data set: larvae with their cage (`nested`), larvae alone (`rows`), cage means (`means`)
const SETS = {};
for (const key of ['two', 'three']) {
  const g = J[key].groups;
  SETS[key] = { nested: g, rows: g.map(q => ({ name: q.name, values: q.values })), means: g.map((q, i) => ({ name: q.name, values: J[key].unitMeans[i] })),
    holders: g.map(q => q.holders), cages: J[key].units.n, larvae: J[key].rows.n };
}
const pairsAre = (got, ref, pKey, what) => ref.forEach((p, i) => { const q = got.find(x => x.of[0] === p.of[0] && x.of[1] === p.of[1]);
  near(q.t, p.t, 1e-10, what + ' t ' + i); near(q.df, p.df, 1e-10, what + ' df ' + i); near(pKey === 'pHolm' ? q.pHolm : q.p, p[pKey], 1e-8, what + ' ' + pKey + ' ' + i); });
// [door id, data set, options, check(result, reference block)]
const DOORS = [
  ['welch', 'two', {}, (r, R) => { near(r.test.value, R.welch.t, 1e-10, 't'); near(r.test.df, R.welch.df, 1e-10, 'df'); near(r.test.p, R.welch.p, 1e-9, 'p');
    near(r.effect.estimate, R.welch.diff, 1e-10, 'difference'); near(r.effect.ci[0], R.welch.ci[0], 1e-8, 'lower'); near(r.effect.ci[1], R.welch.ci[1], 1e-8, 'upper'); }],
  ['mannwhitney', 'two', {}, (r, R) => { assert.equal(r.test.value, R.mannWhitney.U); assert.equal(r.test.method, 'exact'); near(r.test.p, R.mannWhitney.p, 1e-10, 'p'); }],
  ['kstwo', 'two', {}, (r, R) => { near(r.test.value, R.ks.D, 1e-12, 'D'); near(r.test.p, R.ks.p, 1e-10, 'p'); }],
  ['levene', 'two', {}, (r, R) => { near(r.test.value, R.leveneMean.F, 1e-9, 'F'); near(r.test.p, R.leveneMean.p, 1e-9, 'p'); }],
  ['levene', 'two', { center: 'median' }, (r, R) => { near(r.test.value, R.leveneMedian.F, 1e-9, 'F'); near(r.test.p, R.leveneMedian.p, 1e-9, 'p'); }],
  ['bartlett', 'two', {}, (r, R) => { near(r.test.value, R.bartlett.K2, 1e-9, 'K2'); near(r.test.p, R.bartlett.p, 1e-9, 'p'); }],
  ['brownforsythe', 'two', {}, (r, R) => { near(r.test.value, R.brownForsythe.F, 1e-10, 'F'); near(r.test.df[1], R.brownForsythe.df[1], 1e-10, 'df2'); near(r.test.p, R.brownForsythe.p, 1e-9, 'p'); }],
  ['welchanova', 'three', {}, (r, R) => { near(r.test.value, R.welchAnova.F, 1e-10, 'F'); near(r.test.df[1], R.welchAnova.df[1], 1e-10, 'df2'); near(r.test.p, R.welchAnova.p, 1e-9, 'p'); pairsAre(r.effect.pairs, R.pairs, 'pHolm', 'pair'); }],
  ['brownforsythe', 'three', {}, (r, R) => { near(r.test.value, R.brownForsythe.F, 1e-10, 'F'); near(r.test.value, R.brownForsytheStatsmodelsF, 1e-10, 'F (statsmodels)'); near(r.test.df[1], R.brownForsythe.df[1], 1e-10, 'df2'); near(r.test.p, R.brownForsythe.p, 1e-9, 'p'); }],
  ['kruskal', 'three', {}, (r, R) => { near(r.test.value, R.kruskal.H, 1e-10, 'H'); near(r.test.p, R.kruskal.p, 1e-9, 'p'); }],
  ['levene', 'three', {}, (r, R) => { near(r.test.value, R.leveneMean.F, 1e-9, 'F'); near(r.test.p, R.leveneMean.p, 1e-9, 'p'); }],
  ['levene', 'three', { center: 'median' }, (r, R) => { near(r.test.value, R.leveneMedian.F, 1e-9, 'F'); near(r.test.p, R.leveneMedian.p, 1e-9, 'p'); }],
  ['bartlett', 'three', {}, (r, R) => { near(r.test.value, R.bartlett.K2, 1e-9, 'K2'); near(r.test.p, R.bartlett.p, 1e-9, 'p'); }],
  ['dunnettt3', 'three', {}, (r, R) => pairsAre(r.effect.pairs, R.pairs, 'dunnettT3', 'T3')],
  ['tamhanet2', 'three', {}, (r, R) => pairsAre(r.effect.pairs, R.pairs, 'tamhaneT2', 'T2')],
  ['eachcontrol', 'three', { line: 2, controls: [0, 1], rule: 'each' }, (r, R) => pairsAre(r.effect.contrasts, R.pairs.filter(p => p.of[0] === 2), 'p', 'line against control')],
];
const label = ([id, set, o]) => id + (o.center ? ' (' + o.center + ')' : '') + ', ' + set + ' groups';
const countOf = r => (r.counts.byGroup || r.groups.map(g => g.n));

// ---------------------------------------------------------------- step 0: what the doors did before this job
for (const d of DOORS) {
  const [id, set, o, check] = d, S = SETS[set];
  test(`existing, ${label(d)}: one value per cage, no unit named: the SciPy answer on the cage means`, () => {
    const r = A[id](S.means, o);
    assert.equal(r.ok, true, r.reason); check(r, J[set].units); assert.deepEqual(countOf(r), S.cages);
  });
  test(`existing, ${label(d)}: larvae with no unit named are each counted as a unit (the SciPy answer on the rows)`, () => {
    const r = A[id](S.rows, o);
    assert.equal(r.ok, true, r.reason); check(r, J[set].rows); assert.deepEqual(countOf(r), S.larvae);
  });
}
test('existing: log analyses on one value per cage are the analyses of the logs (welch, welchanova, brownforsythe)', () => {
  const lg = g => g.map(q => ({ name: q.name, values: q.values.map(Math.log) }));
  near(A.logwelch(SETS.two.means).test.value, A.welch(lg(SETS.two.means)).test.value, 1e-12, 't');
  near(A.logwelchanova(SETS.three.means).test.value, A.welchanova(lg(SETS.three.means)).test.value, 1e-12, 'F');
  near(A.logbrownforsythe(SETS.three.means).test.value, A.brownforsythe(lg(SETS.three.means)).test.value, 1e-12, 'F*');
});

// ---------------------------------------------------------------- step 1: the unit is named
// Found in step 0 (a wrong number, kept here for good): welch on the larvae of 4 and 5 cages gave t on 22.6 df, p 0.0021,
// with the cages named and not a word; the answer for 4 and 5 cages is t on 6.86 df, p 0.063.
const FAULT = {}, STEP2 = {};
const named = (S, how) => (how === 'in the groups' ? [S.nested, {}] : how === 'in the options, a list for each group' ? [S.rows, { holders: S.holders }]
  : how === 'in the options, one list in group order' ? [S.rows, { holder: S.holders.flat() }] : null);
const WAYS = ['in the groups', 'in the options, a list for each group', 'in the options, one list in group order'];
for (const d of DOORS) {
  const [id, set, o, check] = d, S = SETS[set], cages = sumOf(S.cages), larvae = sumOf(S.larvae), FAULT = id === 'eachcontrol' ? STEP2 : {};
  test(`${label(d)}: larvae inside named cages are refused by default: never the larvae as units`, FAULT, () => {
    for (const way of WAYS) {
      const [g, extra] = named(S, way), r = A[id](g, { ...o, ...extra });
      assert.equal(r.ok, false, way); assert.equal(r.reason, 'units_repeated', way); assert.equal(r.units, cages); assert.equal(r.rows, larvae); assert.equal(r.instead, 'average');
      assert.match(r.message, new RegExp('The ' + larvae + ' values come from only ' + cages + ' units')); assert.equal(typeof r.analysis, 'string');
    }
  });
  test(`${label(d)}: duplicates "average": the cage means are analysed, n is the cages (SciPy on the cage means)`, FAULT, () => {
    for (const way of WAYS) {
      const [g, extra] = named(S, way), r = A[id](g, { ...o, ...extra, duplicates: 'average' });
      assert.equal(r.ok, true, way + ': ' + r.reason); check(r, J[set].units);
      assert.deepEqual(r.units, { stated: true, n: cages, rows: larvae, averaged: true }); assert.deepEqual(countOf(r), S.cages);
      assert.ok(r.warnings.includes(AVERAGED)); assert.ok(!r.warnings.includes(NO_UNIT));
      assert.deepEqual(r.groups.map(q => q.n), S.cages);
    }
  });
  test(`${label(d)}: no unit named: the same numbers as before, and the result says each value was taken as a unit`, FAULT, () => {
    const r = A[id](S.rows, o);
    assert.equal(r.ok, true, r.reason); assert.deepEqual(r.units, { stated: false, n: null, rows: larvae });
    // kstwo too since 26 Nov (unit-polish, Daniel's words raw/2026-11-26-daniel-yes-go-ahead-with-the-three-fixes-session_01UZiJVARDhxpt4ZGJ3dQi3y.txt)
    assert.ok(r.warnings.includes(NO_UNIT));
  });
  test(`${label(d)}: one value per named cage: the same result as the cage means alone, n stated, no unit warning`, FAULT, () => {
    const withNames = S.means.map((q, i) => ({ ...q, holders: [...new Set(S.holders[i])] })), r = A[id](withNames, o), plain = A[id](S.means, o);
    assert.equal(r.ok, true, r.reason); assert.deepEqual(r.units, { stated: true, n: cages, rows: cages });
    assert.ok(!r.warnings.includes(NO_UNIT) && !r.warnings.includes(AVERAGED));
    const bare = x => { const { units, warnings, ...rest } = x; return rest; };
    assert.deepEqual(bare(r), bare(plain));
  });
}
for (const d of DOORS) test(`${label(d)}: a unit that cannot be applied is refused, never dropped`, d[0] === 'eachcontrol' ? STEP2 : {}, () => {
  {
    const [id, set, o] = d, S = SETS[set], why = (g, extra) => { const r = A[id](g, { ...o, ...extra }); assert.equal(r.ok, false, label(d)); return r.reason; };
    assert.equal(why([S.nested[0], ...S.rows.slice(1)], {}), 'holders_missing_for_a_group', label(d));
    assert.equal(why([{ ...S.nested[0], holders: S.holders[0].slice(1) }, ...S.nested.slice(1)], {}), 'holders_length_differs', label(d));
    assert.equal(why(S.rows, { holders: S.holders.flat().slice(1) }), 'holders_length_differs', label(d));
    assert.equal(why(S.rows, { holders: S.holders.slice(1) }), 'holders_length_differs', label(d));
    assert.equal(why(S.rows, { holders: 'cage' }), 'holders_length_differs', label(d));
    assert.equal(why(S.rows, { Holders: S.holders }), 'holder_key_misspelt', label(d));
    assert.equal(why([{ ...S.rows[0], Holder: S.holders[0] }, ...S.rows.slice(1)], {}), 'holder_key_misspelt', label(d));
    assert.equal(why([{ ...S.nested[0], holders: S.holders[0].map((h, i) => (i ? h : null)) }, ...S.nested.slice(1)], {}), 'holder_missing', label(d));
    assert.equal(why(S.nested, { holders: S.holders.map(h => h.map(x => x + '!')) }), 'holder_and_holders_differ', label(d));
    assert.equal(why(S.nested, { duplicates: 'sum' }), 'bad_duplicates', label(d));
    // the same unit column given twice is one column
    assert.equal(A[id](S.nested, { ...o, holders: S.holders, duplicates: 'average' }).ok, true, label(d));
  }
});
test('unit names are kept apart by group, and the result says so when a name is used in two groups', FAULT, () => {
  // "cage 1" of the control and "cage 1" of the treated are two cages (a unit belongs to one group)
  const S = SETS.two, r = A.welch(S.nested, { duplicates: 'average' });
  assert.deepEqual(r.warnings, [AVERAGED, SHARED]); assert.equal(r.units.n, 9);
  const apart = S.nested.map((q, i) => ({ ...q, holders: q.holders.map(h => q.name + ' ' + h) })), u = A.welch(apart, { duplicates: 'average' });
  assert.deepEqual(u.warnings, [AVERAGED]); assert.equal(u.test.value, r.test.value);
});
test('log analyses with a named unit: the cage mean is taken on the measured scale, then the log', FAULT, () => {
  const S = SETS.two, r = A.logwelch(S.nested, { duplicates: 'average' }), u = A.logwelch(S.means);
  assert.deepEqual(r.units, { stated: true, n: 9, rows: sumOf(S.larvae), averaged: true }); near(r.test.value, u.test.value, 1e-12, 't'); near(r.test.df, u.test.df, 1e-12, 'df');
  assert.equal(A.logwelch(S.nested).reason, 'units_repeated');
  assert.equal(A.logwelchanova(SETS.three.nested).reason, 'units_repeated'); assert.equal(A.logbrownforsythe(SETS.three.nested).reason, 'units_repeated');
});
test('input the analysis refuses anyway is still refused by the analysis; the unit is read first', FAULT, () => {
  assert.equal(A.welch([{ name: 'a', values: [1, 'x', 3], holders: ['p', 'q', 'r'] }, { name: 'b', values: [1, 2, 3], holders: ['p', 'q', 'r'] }]).reason, 'values_not_numbers');
  assert.equal(A.welch([SETS.two.nested[0]]).reason, 'units_repeated'); assert.equal(A.welch([SETS.two.nested[0]], { duplicates: 'average' }).reason, 'wrong_number_of_groups');
  assert.equal(A.kruskal(SETS.two.nested, { duplicates: 'average' }).reason, 'wrong_number_of_groups'); assert.equal(A.kruskal(SETS.two.means).reason, 'wrong_number_of_groups');
  // 4 cages of larvae against 1 cage: the cage means leave one unit, so the test is refused; the larvae are not the n
  const one = [SETS.two.nested[0], { name: 'one cage', values: [9.1, 10.4, 11.2], holders: ['c', 'c', 'c'] }], r = A.welch(one, { duplicates: 'average' });
  assert.equal(r.ok, false); assert.equal(r.reason, 'fewer_than_2_units'); assert.deepEqual(r.counts.byGroup, [4, 1]);
});

// ---------------------------------------------------------------- step 2: eachcontrol, the unit given in the options
// Found in step 0: `holders` in the options of eachcontrol was dropped without a word (stated false, the 47 larvae counted).
test('eachcontrol: holders in the options are used (a list for each group, or one list in group order), never dropped', STEP2, () => {
  const S = SETS.three, o = { line: 2, controls: [0, 1], rule: 'each' }, cages = sumOf(S.cages), larvae = sumOf(S.larvae);
  for (const holders of [S.holders, S.holders.flat()]) {
    const no = A.eachcontrol(S.rows, { ...o, holders });
    assert.equal(no.ok, false); assert.equal(no.analysis, 'each_control'); assert.equal(no.reason, 'units_repeated'); assert.equal(no.units, cages); assert.equal(no.rows, larvae);
    const av = A.eachcontrol(S.rows, { ...o, holders, duplicates: 'average' }), inGroups = A.eachcontrol(S.nested, { ...o, duplicates: 'average' });
    assert.equal(av.ok, true, av.reason); assert.deepEqual(av.units, { stated: true, n: cages, rows: larvae, averaged: true }); assert.deepEqual(av, inGroups);
    pairsAre(av.effect.contrasts, J.three.units.pairs.filter(p => p.of[0] === 2), 'p', 'line against control');
  }
  assert.equal(A.eachcontrol(S.rows, { ...o, holders: S.holders.slice(1) }).reason, 'holders_length_differs');
  assert.equal(A.eachcontrol(S.rows, { ...o, holders: 'cage' }).reason, 'holders_length_differs');
  assert.equal(A.eachcontrol(S.rows, { ...o, HOLDERS: S.holders }).reason, 'holder_key_misspelt');
});
test('splitsex: its two Welch tests count holders, stated as the unit (no "each value is a unit" warning inside)', () => {
  const rows = [];
  ['wild', 'mutant'].forEach((side, s) => { for (let h = 0; h < 4; h++) for (const sex of ['F', 'M']) for (let k = 0; k < 3; k++) rows.push({ side, holder: side + h, sex, value: 10 + s + 0.3 * h + (sex === 'F' ? 0.5 + 0.07 * h * (h + s) : 0) + 0.1 * k * (h + 1) }); });
  const r = A.splitsex({ sides: ['wild', 'mutant'], rows });
  assert.equal(r.ok, true, r.reason);
  for (const part of [r.main, r.interaction]) { assert.deepEqual(part.units, { stated: true, n: 8, rows: 8 }); assert.deepEqual(part.warnings, []); assert.deepEqual(part.counts.byGroup, [4, 4]); }
});
test('a group without values has no unit to name: the other groups keep theirs (welchanova leaves the empty group out)', () => {
  const S = SETS.three, apart = S.nested.map(q => ({ ...q, holders: q.holders.map(h => q.name + ' ' + h) }));
  for (const empty of [{ name: 'lost', values: [] }, { name: 'lost', values: [], holders: [] }]) {
    const r = A.welchanova([...apart, empty], { duplicates: 'average' }), three = A.welchanova(apart, { duplicates: 'average' });
    assert.equal(r.ok, true, r.reason); assert.deepEqual(r.leftOut, [3]); assert.deepEqual(r.units, three.units); assert.deepEqual(r.warnings, [AVERAGED]);
    assert.equal(r.test.value, three.test.value); assert.deepEqual(r.counts.byGroup, [4, 5, 6, 0]);
  }
});
