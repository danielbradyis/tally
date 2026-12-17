// Two-sample Kolmogorov-Smirnov test (id kstwo) against SciPy 1.18.1 (refs-kstwo.json, made by make_refs_kstwo.py)
// and cases worked by hand.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load, META, ALIASES } from '../index.mjs';

const A = await load();
const near = (got, want, rel = 1e-8, what = '') => assert.ok(Math.abs(got - want) <= rel * Math.max(1e-300, Math.abs(want)), `${what}: ${got} vs ${want}`);
const G = d => Object.entries(d).map(([name, values]) => ({ name, values }));

test('wired: id, aliases, part and function', () => {
  assert.deepEqual(META.kstwo, { part: 'results', fn: 'ksTwo', options: {}, input: 'groups' });
  assert.equal(ALIASES.ks_two, 'kstwo'); assert.equal(ALIASES.kolmogorov_smirnov, 'kstwo');
  assert.ok(!A.unavailable.includes('kstwo'));
});

// By hand 1. a = 1,2,3,7; b = 4,5,6,8 (n 4 each). F1 - F2 in quarters after each pooled value: 1,2,3,2,1,0,1,0, so D = 3/4.
// p: of the C(8,4) = 70 orderings, those whose path leaves |i - j| <= 2. Paths that stay inside, row by row
// (i = values of a taken, j = of b): 1 1 1 / 1 2 3 3 / 1 3 6 9 9 / 3 9 18 27 / 9 27 54, so 54 stay and 16 leave:
// p = 16/70 = 8/35 (also 2 C(8,1) / C(8,4), the reflection formula for equal n).
// By hand 2. a = 1,2,3; b = 4,5,6: D = 1; only the 2 fully separated orderings of C(6,3) = 20 reach it: p = 1/10.
// By hand 3. a = 1,3,5,7; b = 2,4,6: F1 - F2 in twelfths 3,-1,2,-2,1,-3,0, so D = 1/4, the smallest possible: p = 1.
test('by hand: D and the exact p', () => {
  const r = A.kstwo(G({ a: [1, 2, 3, 7], b: [4, 5, 6, 8] }));
  assert.equal(r.ok, true); assert.equal(r.analysis, 'ks_two');
  assert.equal(r.test.statistic, 'D'); assert.equal(r.test.method, 'exact'); assert.equal(r.test.sided, 'two');
  assert.equal(r.test.value, 0.75); near(r.test.p, 8 / 35, 1e-14, 'p'); assert.equal(typeof r.test.shown, 'string');
  assert.deepEqual(r.test.n, [4, 4]); assert.deepEqual(r.groups.map(g => g.n), [4, 4]); assert.deepEqual(r.counts.byGroup, [4, 4]);
  assert.equal(r.test.ties, false); assert.deepEqual(r.warnings, ['assumes_each_value_is_a_separate_unit']); assert.equal(r.test.location, 3); assert.equal(r.test.sign, 1);
  const s = A.kstwo(G({ a: [1, 2, 3], b: [4, 5, 6] }));
  assert.equal(s.test.value, 1); near(s.test.p, 0.1, 1e-14, 'p separated');
  const t = A.kstwo(G({ a: [1, 3, 5, 7], b: [2, 4, 6] }));
  assert.equal(t.test.value, 0.25); assert.equal(t.test.p, 1); assert.deepEqual(t.test.n, [4, 3]);
});

const REF = JSON.parse(readFileSync(new URL('./refs-kstwo.json', import.meta.url)));
const CASES = Object.entries(REF.cases);
// The generated sets: the whole-number formulas of make_refs_kstwo.py.
const gen = g => [Array.from({ length: g.n[0] }, (_, i) => (g.a[0] * i + g.c[0]) % g.m), Array.from({ length: g.n[1] }, (_, j) => ((g.a[1] * j + g.c[1]) % g.m) * g.scale + g.shift)];
const GEN = Object.entries(REF.generated).map(([name, c]) => { const [a, b] = gen(c.gen); return [name, { ...c, data: { a, b } }]; });
const ALL = [...CASES, ...GEN];

test('reference file: SciPy version stored, at least 5 data sets of the kinds asked for', () => {
  assert.match(REF.tool, /^SciPy 1\.18\.1 /);
  for (const k of ['small_no_ties', 'unequal_n', 'ties_between_groups', 'identical_samples', 'all_values_equal']) assert.ok(k in REF.cases, k);
  assert.ok('large_n' in REF.generated && 'above_10000_units' in REF.generated);
  for (const [name, c] of GEN) assert.deepEqual([c.data.a.slice(0, 3), c.data.b.slice(0, 3)], c.first, name + ': generated as in Python');
});

test('against SciPy ks_2samp: D (1e-10), n per group, exact p (1e-8), the method chosen as SciPy auto chooses', () => {
  for (const [name, c] of ALL) {
    const r = A.kstwo(G(c.data));
    assert.equal(r.ok, true, name); near(r.test.value, c.D, 1e-10, name + ' D'); if (c.D === 0) assert.equal(r.test.value, 0);
    assert.deepEqual(r.test.n, c.n, name + ' n'); assert.deepEqual(r.groups.map(g => g.n), c.n); assert.deepEqual(r.counts, { byGroup: c.n, total: c.n[0] + c.n[1] });
    assert.equal(r.test.ties, c.ties_between_groups, name + ' ties');
    assert.equal(r.test.method, c.auto.is === 'exact' ? 'exact' : 'asymptotic', name + ' method');
    if (r.test.method === 'exact') { near(r.test.p, c.exact.p, 1e-8, name + ' exact p'); near(r.test.p, c.auto.p, 1e-8, name + ' SciPy auto p'); }
    else near(r.test.p, c.limit.p, 1e-8, name + ' limit p');
    assert.ok(r.test.p >= 0 && r.test.p <= 1); assert.equal(typeof r.test.shown, 'string');
  }
});

test('against SciPy kstwobign: the asymptotic p on request (1e-8), every data set', () => {
  for (const [name, c] of ALL) {
    const r = A.kstwo(G(c.data), { method: 'asymptotic' });
    assert.equal(r.test.method, 'asymptotic', name); near(r.test.value, c.D, 1e-10, name + ' D'); near(r.test.p, c.limit.p, 1e-8, name + ' p');
  }
});

// SciPy's own method "asymp" is kstwo.sf(D, round(n1 n2 / (n1 + n2))), not Kolmogorov's limit, so it is not matched
// to 1e-8: both are approximations of the exact p. Above 10 000 units they agree to a few per cent, and the limit
// is as near the exact p as SciPy's version is, to the same order.
test('above 10 000 units: the limit p lies within 3% of SciPy method "asymp" and of the exact p', () => {
  const c = REF.generated.above_10000_units, r = A.kstwo(G(GEN.find(g => g[0] === 'above_10000_units')[1].data));
  assert.equal(r.test.method, 'asymptotic'); assert.ok(Math.max(...c.n) > 10000);
  near(r.test.p, c.asymp.p, 0.03, 'SciPy asymp'); near(r.test.p, c.exact.p, 0.03, 'SciPy exact');
});

test('the exact p beyond the reference sizes: 10 000 units per group finishes and is a probability; forced exact above that falls back with a warning', () => {
  const a = Array.from({ length: 10000 }, (_, i) => i), b = a.map(v => v + 8999.5);   // D = 0.9, a wide band
  const t0 = Date.now(), r = A.kstwo(G({ a, b }));
  assert.equal(r.test.method, 'exact'); near(r.test.value, 0.9, 1e-12); assert.ok(r.test.p >= 0 && r.test.p < 1e-300 && Date.now() - t0 < 20000);
  const c = GEN.find(g => g[0] === 'above_10000_units')[1], f = A.kstwo(G(c.data), { method: 'exact' });
  assert.equal(f.test.method, 'asymptotic'); assert.ok(f.warnings.includes('exact_not_available_above_10000_units')); near(f.test.p, c.limit.p, 1e-8);
});

test('ties: between groups a warning and the SciPy exact p, never below the true permutation p; inside one group no warning', () => {
  const c = REF.cases.ties_between_groups, r = A.kstwo(G(c.data));
  assert.deepEqual(r.warnings, ['ties_between_groups_p_conservative', 'assumes_each_value_is_a_separate_unit']); assert.equal(r.test.ties, true);
  near(r.test.p, c.exact.p, 1e-8); assert.ok(r.test.p >= c.brute.p, 'conservative');
  assert.deepEqual(A.kstwo(G(c.data), { method: 'asymptotic' }).warnings, ['ties_between_groups', 'assumes_each_value_is_a_separate_unit']);
  const w = REF.cases.ties_within_one_group_only, s = A.kstwo(G(w.data));
  assert.deepEqual(s.warnings, ['assumes_each_value_is_a_separate_unit']); assert.equal(s.test.ties, false); near(s.test.p, w.brute.p, 1e-10, 'brute force');
  for (const [name, q] of CASES) if (q.brute && !q.ties_between_groups) near(A.kstwo(G(q.data)).test.p, q.brute.p, 1e-10, name + ' brute force');
});

test('identical samples and all values equal: D = 0, p = 1, a tie warning, no NaN', () => {
  for (const k of ['identical_samples', 'all_values_equal']) for (const method of ['auto', 'asymptotic']) {
    const r = A.kstwo(G(REF.cases[k].data), { method });
    assert.equal(r.ok, true); assert.equal(r.test.value, 0); assert.equal(r.test.p, 1); assert.equal(r.test.shown, '1.0'); assert.equal(r.test.sign, 0);
    assert.equal(r.warnings.length, 2); assert.equal(r.warnings[1], 'assumes_each_value_is_a_separate_unit'); assert.ok(!/NaN|Infinity/.test(JSON.stringify(r)));
  }
});

test('rules that always hold: D and p unchanged by a monotone transform of both samples; symmetric in the two groups', () => {
  const ups = [v => 3.5 * v - 120, v => Math.exp(v / 1e4), v => v ** 3, v => Math.atan(v), v => Math.log(v + 1e3)];
  for (const [name, c] of ALL) {
    const g = G(c.data), r = A.kstwo(g);
    for (const f of ups) {
      const m = A.kstwo(g.map(x => ({ name: x.name, values: x.values.map(f) })));
      assert.equal(m.test.value, r.test.value, name + ' increasing transform D'); assert.equal(m.test.p, r.test.p, name + ' p'); assert.equal(m.test.sign, r.test.sign);
    }
    const down = A.kstwo(g.map(x => ({ name: x.name, values: x.values.map(v => -v) })));   // decreasing: D kept, the sign turns
    assert.equal(down.test.value, r.test.value, name + ' decreasing transform D'); near(down.test.p, r.test.p, 1e-12, name + ' p'); assert.equal(down.test.sign, -r.test.sign || 0);
    const turned = A.kstwo([...g].reverse());
    assert.equal(turned.test.value, r.test.value, name + ' groups swapped D'); near(turned.test.p, r.test.p, 1e-12, name + ' swapped p');
    assert.deepEqual(turned.test.n, [...r.test.n].reverse()); assert.equal(turned.test.sign, -r.test.sign || 0);
    const shuffled = A.kstwo(g.map(x => ({ name: x.name, values: [...x.values].reverse() })));   // order within a group
    assert.equal(shuffled.test.value, r.test.value); assert.equal(shuffled.test.p, r.test.p);
  }
});

test('units: n is the number of values given per group; one unit in a group is enough; the input is not changed', () => {
  const c = REF.cases.one_unit_against_five, g = G(c.data), before = JSON.stringify(g), r = A.kstwo(g);
  assert.equal(r.ok, true); assert.deepEqual(r.test.n, [1, 5]); assert.deepEqual(r.counts.byGroup, [1, 5]); assert.equal(r.counts.total, 6);
  near(r.test.value, 0.6, 1e-12); assert.equal(r.test.p, 1); assert.equal(JSON.stringify(g), before);
  const one = A.kstwo(G({ a: [1], b: [2] })); assert.equal(one.test.value, 1); assert.equal(one.test.p, 1); assert.deepEqual(one.test.n, [1, 1]);
  const u = REF.cases.unequal_n.data, v = G(u), unsorted = JSON.stringify(v); A.kstwo(v); assert.equal(JSON.stringify(v), unsorted);
});

test('refusals give a reason, never NaN: fewer than 1 unit in a group, missing values, wrong groups or options', () => {
  const two = G(REF.cases.small_no_ties.data);
  const refused = [
    [A.kstwo([two[0], { name: 'none', values: [] }]), 'empty_group'], [A.kstwo([{ name: 'none', values: [] }, two[1]]), 'empty_group'],
    [A.kstwo([{ name: 'a', values: [] }, { name: 'b', values: [] }]), 'empty_group'],
    [A.kstwo([two[0], { name: 'gap', values: [1, NaN, 3] }]), 'values_not_numbers'], [A.kstwo([two[0], { name: 'gap', values: [1, null, 3] }]), 'values_not_numbers'],
    [A.kstwo([two[0], { name: 'gap', values: [1, undefined, 3] }]), 'values_not_numbers'], [A.kstwo([two[0], { name: 'gap', values: [1, '2', 3] }]), 'values_not_numbers'],
    [A.kstwo([two[0], { name: 'inf', values: [1, Infinity] }]), 'values_not_numbers'], [A.kstwo([two[0], { name: 'no values' }]), 'values_not_numbers'],
    [A.kstwo([two[0]]), 'wrong_number_of_groups'], [A.kstwo([two[0], two[1], two[0]]), 'wrong_number_of_groups'], [A.kstwo([]), 'wrong_number_of_groups'], [A.kstwo(null), 'wrong_number_of_groups'],
    [A.kstwo(two, { method: 'fast' }), 'bad_method'], [A.kstwo(two, { missing: { counts: [1], reason: 'unrelated' } }), 'bad_missing_counts'], [A.kstwo(two, { planned: [8] }), 'bad_planned_counts'],
  ];
  for (const [r, reason] of refused) {
    assert.equal(r.ok, false, reason); assert.equal(r.reason, reason); assert.equal(r.analysis, 'ks_two');
    assert.ok(!('test' in r), reason + ': no test numbers'); assert.ok(!/NaN|Infinity/.test(JSON.stringify(r)), reason);
  }
  assert.deepEqual(A.kstwo([two[0], { name: 'none', values: [] }]).counts.byGroup, [8, 0]);
});

test('missing units: the counts are reported and the test uses the units measured', () => {
  const c = REF.cases.unequal_n, r = A.kstwo(G(c.data), { missing: { counts: [1, 2], reason: 'unrelated' }, planned: [8, 14] });
  assert.equal(r.ok, true); assert.deepEqual(r.counts.missing, [1, 2]); assert.deepEqual(r.counts.planned, [8, 14]); assert.deepEqual(r.test.n, [7, 12]);
  near(r.test.value, c.D, 1e-10); near(r.test.p, c.exact.p, 1e-8);
});

test('the limit of the exact p: 10 000 against 10 000 units is exact, 10 000 against 10 001 is asymptotic (either order)', () => {
  const a = Array.from({ length: 10000 }, (_, i) => i), b = a.map(v => v + 0.5), c = [...b, 10000.5];
  const at = A.kstwo(G({ a, b }));
  assert.equal(at.ok, true); assert.deepEqual(at.test.n, [10000, 10000]); assert.equal(at.test.method, 'exact');
  near(at.test.value, 1 / 10000, 1e-12, 'D'); assert.equal(at.test.p, 1); assert.deepEqual(at.warnings, ['assumes_each_value_is_a_separate_unit']);
  for (const g of [G({ a, c }), G({ c, a })]) {
    const over = A.kstwo(g);
    assert.equal(over.ok, true); assert.equal(Math.max(...over.test.n), 10001); assert.equal(over.test.method, 'asymptotic');
    assert.ok(over.test.p > 0.99 && over.test.p <= 1); assert.deepEqual(over.warnings, ['assumes_each_value_is_a_separate_unit']);
  }
});
