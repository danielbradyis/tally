// Brown and Forsythe (1974) test of equal means (ids brownforsythe, logbrownforsythe) against statsmodels 0.15.0 and
// SciPy 1.18.1 (refs-brownforsythe.json, made by make_refs_brownforsythe.py) and one case worked by hand.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load, META, ALIASES } from '../index.mjs';

const A = await load();
const near = (got, want, rel = 1e-8, what = '') => assert.ok(Math.abs(got - want) <= rel * Math.max(1e-300, Math.abs(want)), `${what}: ${got} vs ${want}`);
const G = d => Object.entries(d).map(([name, values]) => ({ name, values }));

test('wired: ids, aliases, part and function', () => {
  assert.deepEqual(META.brownforsythe, { part: 'results', fn: 'brownForsythe', options: {}, input: 'groups' });
  assert.deepEqual(META.logbrownforsythe.options, { log: true });
  assert.equal(ALIASES.brown_forsythe, 'brownforsythe');
  assert.ok(!A.unavailable.includes('brownforsythe'));
});

// By hand. a = 1,2,3 (n 3, mean 2, s2 1); b = 2,4,6,8 (n 4, mean 5, s2 20/3); c = 5,5,6,8,11 (n 5, mean 7, s2 6.5); N 12.
// Grand mean (6 + 20 + 35) / 12 = 61/12. Numerator 3 (37/12)^2 + 4 (1/12)^2 + 5 (23/12)^2 = (4107 + 4 + 2645) / 144 = 563/12.
// Denominator (9/12) 1 + (8/12)(20/3) + (7/12) 6.5 = 3/4 + 40/9 + 91/24 = 647/72. F* = (563/12)(72/647) = 3378/647.
// c = (54, 320, 273) / 647; 1/df2 = (54^2 / 2 + 320^2 / 3 + 273^2 / 4) / 647^2 = (17496 + 409600 + 223587) / (12 * 418609) = 650683 / (12 * 418609); df2 = 5023308/650683.
test('by hand: three groups of 3, 4 and 5', () => {
  const r = A.brownforsythe([{ name: 'a', values: [1, 2, 3] }, { name: 'b', values: [2, 4, 6, 8] }, { name: 'c', values: [5, 5, 6, 8, 11] }]);
  assert.equal(r.ok, true); assert.equal(r.analysis, 'brown_forsythe');
  assert.equal(r.test.statistic, 'F'); assert.equal(r.test.method, 'brown_forsythe_1974');
  near(r.test.value, 3378 / 647, 1e-13, 'F*'); assert.equal(r.test.df[0], 2); near(r.test.df[1], 5023308 / 650683, 1e-13, 'df2');
  assert.ok(r.test.p > 0 && r.test.p < 1 && typeof r.test.shown === 'string');
  assert.deepEqual(r.groups.map(g => g.n), [3, 4, 5]); assert.deepEqual(r.counts.byGroup, [3, 4, 5]);
});

const REF = JSON.parse(readFileSync(new URL('./refs-brownforsythe.json', import.meta.url)));
const CASES = Object.entries(REF.cases);

test('against statsmodels and SciPy: F*, df1, df2 and p, raw and log scale', () => {
  assert.ok(CASES.length >= 5);
  for (const [name, c] of CASES) for (const [scale, id] of [['raw', 'brownforsythe'], ['log', 'logbrownforsythe']]) {
    const r = A[id](G(c.data)), want = c[scale], what = name + ' ' + scale;
    assert.equal(r.ok, true, what); assert.equal(r.scale, scale); assert.equal(r.analysis, 'brown_forsythe');
    near(r.test.value, want.F, 1e-10, what + ' F*'); assert.equal(r.test.df[0], want.df[0], what + ' df1');
    near(r.test.df[1], want.df[1], 1e-10, what + ' df2'); near(r.test.p, want.p, 1e-8, what + ' p');
    assert.deepEqual(r.groups.map(g => g.n), Object.values(c.data).map(v => v.length), what + ' n');
    assert.deepEqual(r.leftOut || [], []);
  }
});

test('two groups: F* is the square of Welch t, on Welch df, with the same p; the rest is the welch result', () => {
  const c = REF.cases.two_groups, g = G(c.data), r = A.brownforsythe(g), w = A.welch(g);
  near(r.test.value, c.raw.welch_t.t ** 2, 1e-10, 't^2'); near(r.test.df[1], c.raw.welch_t.df, 1e-10, 'df'); near(r.test.p, c.raw.welch_t.p, 1e-8, 'p');
  near(r.test.value, w.test.value ** 2, 1e-12); near(r.test.p, w.test.p, 1e-9);
  assert.deepEqual(r.effect, w.effect); assert.deepEqual(r.counts, w.counts); assert.equal(r.resultClass, w.resultClass);
});

test('three or more groups: everything but the test is the welchanova result', () => {
  const g = G(REF.cases.unequal_n_and_spread.data), r = A.brownforsythe(g, { control: 0 }), w = A.welchanova(g, { control: 0 });
  assert.deepEqual(r.effect, w.effect); assert.deepEqual(r.checks, w.checks); assert.deepEqual(r.sensitivity, w.sensitivity); assert.deepEqual(r.groups, w.groups);
  assert.notEqual(r.test.value, w.test.value);
});

test('rules that always hold: shift, scale, group order; equal group sizes give the ordinary ANOVA F', () => {
  for (const [name, c] of CASES) {
    const g = G(c.data), r = A.brownforsythe(g);
    const moved = A.brownforsythe(g.map(x => ({ name: x.name, values: x.values.map(v => 3.5 * v - 120) })));
    near(moved.test.value, r.test.value, 1e-9, name + ' shift and scale F*'); near(moved.test.df[1], r.test.df[1], 1e-9, name + ' df2'); near(moved.test.p, r.test.p, 1e-7, name + ' p');
    const turned = A.brownforsythe([...g].reverse());
    near(turned.test.value, r.test.value, 1e-12, name + ' order'); near(turned.test.df[1], r.test.df[1], 1e-12);
  }
  const eq = G(REF.cases.fly_fat_equal_n.data), f = A.anova(eq);
  assert.equal(f.ok, true); near(A.brownforsythe(eq).test.value, f.test.value, 1e-12, 'equal n: F* = F');
  const un = G(REF.cases.unequal_n_and_spread.data);
  assert.ok(Math.abs(A.brownforsythe(un).test.value - A.anova(un).test.value) > 0.1, 'unequal n: not the ANOVA F');
});

test('units: n is the number of values given per group; a group with fewer than 2 units leaves the test', () => {
  const d = REF.cases.unequal_n_and_spread.data, g = G(d);
  const r = A.brownforsythe([g[0], { name: 'one', values: [7.7] }, g[1], g[2]]);
  assert.equal(r.ok, true); assert.deepEqual(r.leftOut, [1]); assert.deepEqual(r.counts.byGroup, [5, 1, 8, 12]);
  near(r.test.value, REF.cases.unequal_n_and_spread.raw.F, 1e-10); assert.equal(r.test.df[0], 2);
  const e = A.brownforsythe([g[0], { name: 'none', values: [] }, g[1]]);   // two groups left: the two-group value
  assert.deepEqual(e.leftOut, [1]); near(e.test.value, A.brownforsythe([g[0], g[1]]).test.value, 1e-12); assert.equal(e.test.df[0], 1);
});

test('refusals give a reason, never NaN', () => {
  const g = G(REF.cases.unequal_n_and_spread.data), two = G(REF.cases.two_groups.data);
  const refused = [
    [A.brownforsythe([two[0], { name: 'one', values: [3] }]), 'fewer_than_2_units'],
    [A.brownforsythe([g[0], { name: 'one', values: [3] }, { name: 'none', values: [] }]), 'fewer_than_2_groups_with_2_units'],
    [A.brownforsythe([{ name: 'a', values: [2, 2, 2] }, { name: 'b', values: [5, 5] }, { name: 'c', values: [7, 7, 7, 7] }]), 'a_group_has_no_spread'],
    [A.brownforsythe([g[0], g[1], { name: 'flat', values: [4, 4, 4] }]), 'a_group_has_no_spread'],
    [A.brownforsythe([{ name: 'a', values: [2, 2, 2] }, { name: 'b', values: [5, 5] }]), 'no_spread'],
    [A.brownforsythe([g[0], g[1], { name: 'gap', values: [1, NaN, 3] }]), 'values_not_numbers'],
    [A.brownforsythe([g[0], g[1], { name: 'gap', values: [1, null, 3] }]), 'values_not_numbers'],
    [A.brownforsythe([two[0], { name: 'gap', values: [1, undefined, 3] }]), 'values_not_numbers'],
    [A.brownforsythe([g[0]]), 'wrong_number_of_groups'], [A.brownforsythe([]), 'wrong_number_of_groups'], [A.brownforsythe(null), 'wrong_number_of_groups'],
    [A.logbrownforsythe([g[0], g[1], { name: 'neg', values: [1, -2, 3] }]), 'log_needs_positive_values'],
    [A.brownforsythe(g, { missing: { counts: [1, 0], reason: 'unrelated' } }), 'bad_missing_counts'],
  ];
  for (const [r, reason] of refused) {
    assert.equal(r.ok, false, reason); assert.equal(r.reason, reason); assert.equal(r.analysis, 'brown_forsythe');
    assert.ok(!('test' in r), reason + ': no test numbers'); assert.ok(!/NaN|Infinity/.test(JSON.stringify(r) + String(r.test)), reason);
  }
  // two groups, one with no spread: Welch's t is defined, so is F*
  const flat = A.brownforsythe([two[0], { name: 'flat', values: [50, 50, 50] }]);
  assert.equal(flat.ok, true); near(flat.test.value, A.welch([two[0], { name: 'flat', values: [50, 50, 50] }]).test.value ** 2, 1e-12); near(flat.test.df[1], 5, 1e-12);
});

test('missing units: the counts are reported and the test uses the units measured', () => {
  const g = G(REF.cases.unequal_n_and_spread.data);
  const r = A.brownforsythe(g, { missing: { counts: [1, 0, 2], reason: 'unrelated' }, planned: [6, 8, 14] });
  assert.equal(r.ok, true); assert.deepEqual(r.counts.missing, [1, 0, 2]); assert.deepEqual(r.counts.planned, [6, 8, 14]);
  near(r.test.value, REF.cases.unequal_n_and_spread.raw.F, 1e-10);
});
