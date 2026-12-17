// Levene (mean-centred), its median form (Brown-Forsythe spread test) and Bartlett against R 4.3.3: car::leveneTest and
// stats::bartlett.test (refs-batch1.json, cases B1.levene.*, B1.bartlett.*), a cross-check against the page's
// Stats.brownForsythe, rules that always hold, and every refusal.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load } from '../results.mjs';

const R = await load();
const REF = new Map(JSON.parse(readFileSync(new URL('./refs-batch1.json', import.meta.url), 'utf8')).cases.map(c => [c.id, c]));
const G = lists => lists.map((values, i) => ({ name: 'g' + (i + 1), values }));
const near = (got, want, tol, what) => assert.ok(Number.isFinite(got) && Math.abs(got - want) <= tol.abs + tol.rel * Math.abs(want), `${what}: ${got} vs ${want}`);

for (const id of ['B1.levene.1', 'B1.levene.2']) test(id + ': Levene about the mean, and about the median (Brown-Forsythe), as car::leveneTest', () => {
  const c = REF.get(id), e = c.expect, lists = c.args.groups;
  const m = R.levene(G(lists));
  assert.equal(m.ok, true); assert.equal(m.analysis, 'levene'); assert.equal(m.center, 'mean'); assert.equal(m.test.method, 'levene_1960_mean');
  near(m.test.value, e.F, c.tol, 'F'); assert.deepEqual(m.test.df, [e.df1, e.df2]); near(m.test.p, e.p, c.tol, 'p');
  assert.deepEqual(m.counts.byGroup, lists.map(v => v.length)); assert.equal(m.counts.total, lists.flat().length);
  const b = R.levene(G(lists), { center: 'median' });
  assert.equal(b.test.method, 'brown_forsythe_1974_median');
  near(b.test.value, e.bfF, c.tol, 'bfF'); assert.deepEqual(b.test.df, [e.bfDf1, e.bfDf2]); near(b.test.p, e.bfP, c.tol, 'bfP');
  // the page's own Brown-Forsythe spread test (source/web/stats.js) against the same R values
  const old = globalThis.Stats.brownForsythe(lists);
  assert.equal(old.ok, true); near(old.F, e.bfF, c.tol, 'Stats.brownForsythe F'); near(old.p, e.bfP, c.tol, 'Stats.brownForsythe p');
  assert.equal(old.df1, e.bfDf1); assert.equal(old.df2, e.bfDf2);
});

for (const id of ['B1.bartlett.1', 'B1.bartlett.2']) test(id + ': Bartlett as stats::bartlett.test', () => {
  const c = REF.get(id), e = c.expect, r = R.bartlett(G(c.args.groups));
  assert.equal(r.ok, true); assert.equal(r.analysis, 'bartlett'); assert.equal(r.test.statistic, 'K2');
  near(r.test.value, e.K2, c.tol, 'K2'); assert.equal(r.test.df, e.df); near(r.test.p, e.p, c.tol, 'p');
  assert.deepEqual(r.counts.byGroup, c.args.groups.map(v => v.length));
});

test('rules that always hold: shift, scale and group order leave the tests unchanged; equal spreads give K2 = 0', () => {
  const lists = REF.get('B1.levene.2').args.groups, tol = { rel: 1e-9, abs: 1e-12 };
  for (const [fn, opt] of [['levene', {}], ['levene', { center: 'median' }], ['bartlett', {}]]) {
    const a = R[fn](G(lists), opt), moved = R[fn](G(lists.map(v => v.map(y => 3 * y + 7))), opt), turned = R[fn](G([...lists].reverse()), opt);
    near(moved.test.value, a.test.value, tol, fn + ' 3y + 7'); near(turned.test.value, a.test.value, tol, fn + ' reversed');
    near(turned.test.p, a.test.p, tol, fn + ' reversed p');
  }
  const same = R.bartlett(G([[1, 2, 3, 4], [11, 12, 13, 14], [5, 6, 7, 8]]));
  assert.ok(Math.abs(same.test.value) < 1e-12); near(same.test.p, 1, { rel: 1e-9, abs: 0 }, 'p');
  // two groups: Levene's F is the square of Student's t on the absolute deviations (F(1, N - 2))
  const [x, y] = [lists[0], lists[2]], two = R.levene(G([x, y]));
  assert.deepEqual(two.test.df, [1, x.length + y.length - 2]);
  // log scale: the same as taking logs first
  near(R.levene(G(lists), { log: true }).test.value, R.levene(G(lists.map(v => v.map(Math.log)))).test.value, tol, 'log');
  near(R.bartlett(G(lists), { log: true }).test.value, R.bartlett(G(lists.map(v => v.map(Math.log)))).test.value, tol, 'log');
});

test('invalid input is refused with a reason, never a number', () => {
  const ok = [[1, 2, 4], [2, 5, 9], [3, 4, 8]];
  for (const fn of ['levene', 'bartlett']) {
    for (const bad of [null, undefined, 'x', [], G([[1, 2, 3]])]) assert.deepEqual(R[fn](bad), { ok: false, analysis: fn, reason: 'wrong_number_of_groups' }, fn);
    assert.equal(R[fn]([{ name: 'a', values: [1, 2, 3] }, null]).reason, 'values_not_numbers');
    assert.equal(R[fn](G([[1, 2, NaN], [1, 2, 3]])).reason, 'values_not_numbers');
    assert.equal(R[fn](G([[1, 2, '3'], [1, 2, 3]])).reason, 'values_not_numbers');
    assert.equal(R[fn](G([[1, 2, Infinity], [1, 2, 3]])).reason, 'values_not_numbers');
    // nested data not yet summarised to one value per unit (larvae inside cages) is refused, not flattened
    assert.equal(R[fn]([{ name: 'cages', values: [[1, 2], [3, 4]] }, { name: 'b', values: [1, 2, 3] }]).reason, 'values_not_numbers');
    const few = R[fn](G([ok[0], [5], ok[2]]));
    assert.equal(few.ok, false); assert.equal(few.reason, 'fewer_than_2_per_group'); assert.deepEqual(few.counts.byGroup, [3, 1, 3]);
    assert.equal(R[fn](G([ok[0], [], ok[2]])).reason, 'fewer_than_2_per_group');
    assert.equal(R[fn](G([[1, 2, 0], [1, 2, 3]]), { log: true }).reason, 'log_needs_positive_values');
  }
  assert.equal(R.levene(G(ok), { center: 'trimmed' }).reason, 'bad_center');
  // no spread: every value equal; and 2 values per group about the mean (both deviations equal, F would be x / 0)
  assert.equal(R.levene(G([[4, 4, 4], [7, 7, 7]])).reason, 'no_spread');
  assert.equal(R.levene(G([[0.1, 0.4], [1.3, 2.9], [10.2, 10.9]])).reason, 'no_spread');
  assert.equal(R.levene(G([[0.1, 0.4], [1.3, 2.9], [10.2, 10.9]]), { center: 'median' }).reason, 'no_spread');
  assert.equal(R.bartlett(G([[4, 4, 4], [1, 2, 3]])).reason, 'a_group_has_no_spread');
  // a group without spread is fine for Levene when the others have some
  assert.equal(R.levene(G([[4, 4, 4], [1, 2, 6], [2, 3, 9]])).ok, true);
});
