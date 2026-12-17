// Policy 5.3a worst-rank analysis for deaths, three or more groups (results.mjs worstRankMulti, through welchAnova with
// missing reason 'died') against a separately written R reference (make_refs_worst_rank_multi.R, R 4.3.3, base R
// kruskal.test, exact Mann-Whitney with ties by full enumeration and from coin 1.4.3, p.adjust Holm padded to the
// planned size; stored output refs-worst-rank-multi.json). P values and H at 1e-8, U, worst value, labels and `same`
// exactly. Synthetic data from fixed seeds.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load } from '../results.mjs';

const REF = JSON.parse(readFileSync(new URL('./refs-worst-rank-multi.json', import.meta.url)));
const R = await load();
const near = (x, y) => Math.abs(x - y) <= 1e-8 * Math.max(1, Math.abs(y));
const run = c => R.welchAnova(c.groups.map((v, i) => ({ name: 'G' + i, values: v })), { log: c.log, ...(c.control === null ? {} : { control: c.control }),
  missing: { counts: c.died, reason: 'died', worse: c.worse } });

for (const c of REF.cases) {
  test(`worst rank, 3+ groups, ${c.id}: Kruskal-Wallis and each comparison match R`, () => {
    const r = run(c);
    assert.equal(r.ok, true);
    assert.equal(r.sensitivity.id, 'worst_rank'); assert.equal(r.sensitivity.basis, 'policy_5_3a'); assert.equal(r.sensitivity.replaces, 'games_howell');
    const s = r.sensitivity.result;
    assert.equal(s.worse, c.worse); assert.equal(s.worstValue, c.worstValue);
    assert.ok(near(s.kruskalWallis.value, c.kw.H), `H ${s.kruskalWallis.value} vs R ${c.kw.H}`); assert.equal(s.kruskalWallis.df, c.kw.df);
    assert.ok(near(s.kruskalWallis.p, c.kw.p), `KW p ${s.kruskalWallis.p} vs R ${c.kw.p}`);
    assert.deepEqual(s.family, { adjustment: 'holm', size: c.pairs.length }); assert.equal(r.effect.family.size, c.pairs.length);
    assert.equal(s.pairs.length, r.effect.pairs.length);
    s.pairs.forEach((q, n) => {
      const e = c.pairs[n];
      assert.deepEqual(q.of, e.of, 'comparison order as R');
      if (e.notTestable) { assert.equal(q.reason, 'not_testable', `${q.of}: every unit died`); assert.equal(q.pHolm, undefined); return; }
      assert.deepEqual(q.of, r.effect.pairs[n].of, 'same order as the primary family');
      assert.equal(q.U, e.U, `${q.of} U`); assert.equal(q.method, 'exact');
      assert.ok(near(q.p, e.p), `${q.of} p ${q.p} vs R ${e.p}`); assert.ok(near(q.p, e.pCoin), `${q.of} p vs coin`);
      assert.ok(near(q.pHolm, e.pHolm), `${q.of} Holm ${q.pHolm} vs R ${e.pHolm}`);
      assert.equal(!!q.sensitivityOnly, e.sensitivityOnly, `${q.of} tested in the sensitivity analysis only`);
      assert.equal(q.same, e.same === null ? undefined : e.same, `${q.of} same`);
    });
  });
}

test('worst rank, 3+ groups: the reference covers the policy 5.3a cases', () => {
  const ps = REF.cases.flatMap(c => c.pairs);
  assert.ok(ps.some(p => p.sensitivityOnly) && ps.some(p => p.same === false) && ps.some(p => p.same === true), 'left-out group, same and different');
  const dead = REF.cases.find(c => c.id === 'alldead.4g'), r = run(dead);
  assert.ok(r.sensitivity.result.pairs.some(q => q.reason === 'not_testable'), 'a comparison in which every unit died keeps its slot');
  assert.ok(ps.some(p => Math.abs(p.p - p.pCoinSymmetric) > 1e-6), 'a case where the tied null is asymmetric');
  assert.ok(REF.cases.some(c => c.worse === 'high') && REF.cases.some(c => c.log), 'high is bad, and a ratio');
});

test('worst rank, 3+ groups: Games-Howell stays without deaths; tipping point for possibly related losses', () => {
  const c = REF.cases[0], groups = c.groups.map((v, i) => ({ name: 'G' + i, values: v }));
  assert.equal(R.welchAnova(groups, { missing: { counts: [0, 0, 0], reason: 'died' } }).sensitivity.id, 'games_howell');
  assert.equal(R.welchAnova(groups, { missing: { counts: c.died, reason: 'possibly_related' } }).sensitivity.id, 'tipping_point');
});

test('worst rank, 3+ groups: every unit in the study died gives C7, every_unit_died (policy 5.3a)', () => {
  const r = R.welchAnova([{ name: 'A', values: [] }, { name: 'B', values: [] }, { name: 'C', values: [] }], { missing: { counts: [3, 3, 3], reason: 'died' } });
  assert.equal(r.ok, false); assert.equal(r.reason, 'every_unit_died'); assert.equal(r.resultClass, 'C7');
});
