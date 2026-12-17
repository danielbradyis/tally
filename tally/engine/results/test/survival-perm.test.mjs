// results/survival.mjs: the cluster permutation P of the robust score statistic (the main test with clusters when the
// Cox ladder reaches its score-test rung), against R 4.3.3 and survival 3.5.8 (refs-survival-perm-r.json, made by
// make_refs_survival_perm.R: coxph(..., cluster = vial, iter.max = 0)$rscore over every distinct arrangement, the same
// rule written out in R). Size under the null: sim-survival-score.json (sim_survival_score.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load } from '../survival.mjs';

const P = JSON.parse(readFileSync(new URL('./refs-survival-perm-r.json', import.meta.url)));
const L = JSON.parse(readFileSync(new URL('./refs-survival-ladder-r.json', import.meta.url)));
const V = await load();
const near = (label, got, want, rel, abs = 1e-12) => assert.ok(Number.isFinite(got) && Math.abs(got - want) <= abs + rel * Math.abs(want), `${label}: got ${got}, R ${want}`);
const cols = (rs, extra) => ({ time: rs.map(r => r.time), event: rs.map(r => r.event), group: rs.map(r => r.group), ...extra });
const two = L.data.filter(r => r.group !== 'b');
const check = (label, t, ref, unit) => {
  assert.equal(t.method, 'cox_robust_score_permutation', label);
  near(label + ' T', t.value, ref.statistic, 1e-8); near(label + ' chi-squared P', t.approximate.p, ref.chisqP, 1e-8);
  assert.equal(t.permutation.exact, true, label); assert.equal(t.permutation.arrangements, ref.arrangements, label);
  near(label + ' P', t.p, ref.p, 1e-8); near(label + ' smallest P', t.permutation.smallestP, ref.smallestP, 1e-8);
  assert.equal(t.permutation.reachesAlpha, ref.smallestP <= 0.05, label); assert.equal(t.permutation.unit, unit, label);
  assert.equal(t.permutation.failed, 0, label);
};

test('vials 4 v 4, one group each: exact over 70 arrangements (R)', () => {
  const r = V.kaplanmeier(cols(two, { cluster: two.map(q => q.vial) }), { order: ['a', 'c'] });
  assert.equal(r.cox.rung, 'score_test'); check('4v4', r.test, P.vial44, 'vial');
  assert.equal(r.test.p < 0.05, true); assert.equal(r.resultClass, 'C7');
});

test('vials 2 v 3: 10 arrangements, the smallest P is 0.1, so 0.05 cannot be reached; no chi-squared fallback (R)', () => {
  const five = two.filter(q => ['v1', 'v2', 'v8', 'v9', 'v10'].includes(q.vial));
  const r = V.kaplanmeier(cols(five, { cluster: five.map(q => q.vial) }), { order: ['a', 'c'] });
  check('2v3', r.test, P.vial23, 'vial'); assert.equal(r.test.permutation.reachesAlpha, false); assert.equal(r.test.p, 0.1);
});

test('three groups, 2 vials each: 90 arrangements, joint T, smallest P 6/90 (R)', () => {
  const six = L.data.filter(q => ['v1', 'v2', 'v5', 'v6', 'v9', 'v10'].includes(q.vial));
  const r = V.kaplanmeier(cols(six, { cluster: six.map(q => q.vial) }), { order: ['a', 'b', 'c'] });
  assert.equal(r.cox.rung, 'score_test'); check('2/2/2', r.test, P.vial222, 'vial'); assert.equal(r.test.joint, true);
  assert.equal(r.resultClass, 'C0_inconclusive');
});

test('a vial holding two groups: its flies permuted within it, the one-group vials among themselves, 120 arrangements (R)', () => {
  const r = V.kaplanmeier(cols(two, { cluster: P.mixedData }), { order: ['a', 'c'] });
  check('mixed', r.test, P.mixed, 'vial_and_fly_within_vial');
});

test('stratlogrank with vials: vials permuted within their stratum, 36 arrangements (R)', () => {
  const r = V.stratlogrank(cols(two, { cluster: two.map(q => q.vial), strata: P.strataData }), { order: ['a', 'c'] });
  assert.equal(r.cox.rung, 'score_test'); check('strata', r.test, P.strata, 'vial');
  assert.equal(r.logrank.information, true);
});

test('more than 10,000 arrangements: 9,999 seeded draws, reproducible, within 4 Monte Carlo SE of the exact P (R, 126,000)', () => {
  const data = cols(L.data, { cluster: L.data.map(q => q.vial) }), r = V.kaplanmeier(data, { order: ['a', 'b', 'c'] }), t = r.test;
  assert.equal(t.permutation.exact, false); assert.equal(t.permutation.draws, 9999); assert.equal(t.permutation.seed, 20261119);
  assert.equal(t.permutation.arrangements, 126000); assert.equal(t.permutation.unit, 'vial_and_fly_within_vial');
  near('P formula', t.p, (1 + t.permutation.atLeastObserved) / 10000, 1e-15); assert.ok(t.permutation.smallestP >= 1e-4 && t.permutation.smallestP <= 0.05, String(t.permutation.smallestP)); // drawn: (1 + draws at the largest T) / 10,000
  assert.equal(V.kaplanmeier(data, { order: ['a', 'b', 'c'] }).test.p, t.p); // same seed, same P
  if (P.mixed3) {
    near('T', t.value, P.mixed3.statistic, 1e-8); assert.equal(P.mixed3.arrangements, 126000);
    const se = Math.sqrt(P.mixed3.p * (1 - P.mixed3.p) / 9999);
    assert.ok(Math.abs(t.p - P.mixed3.p) <= 4 * se + 1e-4, `drawn P ${t.p}, exact R ${P.mixed3.p}`);
  }
});

test('exact path handles more than 65,536 arrangements without spreading them (review finding 8), and equals R exactly', () => {
  if (!P.mixed3) return;
  const d = L.data, g = d.map(q => q.group), order = ['a', 'b', 'c'];
  const pm = V.scorePermutation({ time: d.map(q => q.time), ev: d.map(q => q.event), g, order, strata: null, cluster: d.map(q => q.vial) }, P.mixed3.statistic, { exactMax: 200000 });
  assert.equal(pm.permutation.exact, true); assert.equal(pm.permutation.arrangements, 126000);
  near('exact P', pm.p, P.mixed3.p, 1e-8); near('smallest P', pm.permutation.smallestP, P.mixed3.smallestP, 1e-8);
});
