// Policy 5.3 tipping point for three or more groups (results.mjs tippingMulti, through welchAnova with missing reason
// 'possibly_related') against an independent R implementation (make_refs_tipping_multi.R, R 4.3.3; stored output
// refs-tipping-multi.json): base R t, p.adjust Holm padded to the planned family size, a dense 20000-step grid on a wider
// range, then bisection in the first changed cell. Shifts at 1e-8 (relative above 1), classes and reasons exactly.
// Both directions for C3, C4, C5 and C0_inconclusive (policy 5.3, 19 November 2026).
// Synthetic data from fixed seeds.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load } from '../results.mjs';

const REF = JSON.parse(readFileSync(new URL('./refs-tipping-multi.json', import.meta.url)));
const R = await load();
const BOTH = ['C3', 'C4', 'C5', 'C0_inconclusive'];
const mean = (c, g) => { const v = c.groups[g].values.map(c.log ? Math.log : x => x); return v.reduce((x, y) => x + y, 0) / v.length; };

for (const c of REF.cases) {
  test(`tipping point, 3+ groups, ${c.id}: each comparison matches R`, () => {
    const groups = c.groups.map((g, i) => ({ name: 'G' + i, values: g.values }));
    const r = R.welchAnova(groups, { sesoi: c.sesoi ?? undefined, log: c.log, ...(c.control === null ? {} : { control: c.control }),
      missing: { counts: c.missing, reason: 'possibly_related' } });
    assert.equal(r.ok, true);
    assert.equal(r.sensitivity.id, 'tipping_point'); assert.equal(r.sensitivity.replaces, 'games_howell');
    const got = r.sensitivity.result.pairs;
    assert.equal(got.length, c.pairs.length);
    c.pairs.forEach((e, n) => {
      const s = got[n];
      assert.deepEqual(s.of, e.of, 'comparison order');
      if (e.reason) { assert.equal(s.reason, e.reason); assert.equal(s.delta, null); return; }
      assert.equal(s.baseClass, e.baseClass, `base class ${e.of}`);
      assert.equal(s.primaryClass, r.effect.pairs[n].resultClass); assert.equal(s.primaryClass, e.primaryClass, 'primary class as R');
      const near = (x, y) => Math.abs(x - y) <= 1e-8 * Math.max(1, y);
      const sg = (Math.sign(mean(c, e.of[0]) - mean(c, e.of[1])) || 1) > 0, [i, j] = [e.of[1], e.of[0]];
      const names = { toward: sg ? { higher: i, lower: j } : { higher: j, lower: i } };
      names.apart = { higher: names.toward.lower, lower: names.toward.higher };
      assert.equal(e.both, BOTH.includes(e.primaryClass), 'R: both directions exactly for C3, C4, C5, C0_inconclusive');
      const meanFill = e.delta === 0;
      // one direction against R; returns the shift used to order the directions (null: never changes)
      const one = (x, f, lab) => {
        assert.equal(x.higher, names[lab].higher, `${lab} higher`); assert.equal(x.lower, names[lab].lower, `${lab} lower`);
        if (meanFill) {
          if (f.beyond === 'never') { assert.ok(x.deltaBeyondMeanFill === null || x.deltaBeyondMeanFill > f.dmax, `${lab} beyond: R none to ${f.dmax}, engine ${x.deltaBeyondMeanFill}`); return x.deltaBeyondMeanFill; }
          assert.ok(near(x.deltaBeyondMeanFill, f.beyond), `${lab} beyond ${x.deltaBeyondMeanFill} vs R ${f.beyond}`); assert.equal(x.classBeyondMeanFill, f.beyondAfter); return f.beyond;
        }
        if (f.never) {
          assert.ok(x.delta === null ? x.reason === 'class_never_changes' : x.delta > f.dmax, `${lab}: R no change up to ${f.dmax}, engine ${x.delta}`); return x.delta;
        }
        assert.ok(near(x.delta, f.delta), `${c.id} ${e.of} ${lab}: delta ${x.delta} vs R ${f.delta}`); assert.equal(x.classAtDelta, f.after, `${lab} class after`); return f.delta;
      };
      if (!e.both) {
        assert.deepEqual(s.directionsSearched, ['toward']); assert.equal(s.direction, 'toward');
        if (!meanFill && !e.never) assert.equal(s.changesAtMeanFill, false);
        if (meanFill) { assert.equal(s.delta, 0); assert.equal(s.changesAtMeanFill, true); assert.equal(s.classAtDelta, e.after); }
        one(s, e, 'toward'); return;
      }
      assert.deepEqual(s.directionsSearched, ['toward', 'apart']); assert.equal(s.changesAtMeanFill, meanFill);
      const by = Object.fromEntries(s.byDirection.map(x => [x.direction, x]));
      const kT = one(by.toward, e, 'toward'), kA = one(by.apart, e.apart, 'apart');
      const order = kA !== null && (kT === null || kA < kT) ? ['apart', 'toward'] : ['toward', 'apart'];
      assert.deepEqual(s.byDirection.map(x => x.direction), order, 'smaller shift first');
      if (meanFill) { assert.equal(s.delta, 0); assert.equal(s.classAtDelta, e.after); return; }
      const found = [kT, kA].filter(x => x !== null);
      if (!found.length) assert.equal(s.reason, 'class_never_changes'); else assert.ok(near(s.delta, Math.min(...found)), 'top delta: the smaller');
    });
  });
}

test('tipping point, 3+ groups: Games-Howell stays the sensitivity without possibly related losses', () => {
  const c = REF.cases[0], groups = c.groups.map((g, i) => ({ name: 'G' + i, values: g.values }));
  assert.equal(R.welchAnova(groups).sensitivity.id, 'games_howell');
  assert.equal(R.welchAnova(groups, { missing: { counts: c.missing, reason: 'unrelated' } }).sensitivity.id, 'games_howell');
  assert.equal(R.welchAnova(groups, { missing: { counts: [0, 0, 0], reason: 'possibly_related' } }).sensitivity.id, 'games_howell');
});

// results-14: computableTo against test/make_refs_tipping_multi_computable.R (the overflow point of each log
// comparison). The engine reports it only when its search met it: always when it searched to the end.
test('tipping point, 3+ groups: computableTo matches R where the search met not_computable', () => {
  const CT = JSON.parse(readFileSync(new URL('./refs-tipping-multi-computable.json', import.meta.url)));
  let seen = 0;
  for (const e of CT.pairs) {
    const c = REF.cases.find(x => x.id === e.id);
    const r = R.welchAnova(c.groups.map((g, i) => ({ name: 'G' + i, values: g.values })), { sesoi: c.sesoi ?? undefined, log: c.log,
      ...(c.control === null ? {} : { control: c.control }), missing: { counts: c.missing, reason: 'possibly_related' } });
    const p = r.sensitivity.result.pairs.find(q => q.of[0] === e.of[0] && q.of[1] === e.of[1]);
    if (!p.byDirection && e.direction === 'apart') continue;   // a single-direction class: 'apart' is not searched
    const s = p.byDirection ? p.byDirection.find(q => q.direction === e.direction) : p;
    const toEnd = s.delta === null || s.deltaBeyondMeanFill === null;
    if (s.computableTo === undefined) { assert.ok(!toEnd, `${e.id} ${e.of}: searched to the end without computableTo`); continue; }
    assert.ok(Math.abs(s.computableTo - e.computableTo) <= 1e-8 * e.computableTo, `${e.id} ${e.of}: ${s.computableTo} vs R ${e.computableTo}`);
    assert.equal(s.notComputableNotPersistent, undefined); seen++;
  }
  assert.ok(seen >= 3, 'at least three comparisons reach the overflow');
});
