// Lin's concordance correlation coefficient with its Fisher-z interval against R 4.3.3, DescTools 0.99.60
// CCC(ci = "z-transform") (refs-batch1.json, cases B1.ccc.*), rules that always hold, and every refusal.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load } from '../assoc.mjs';

const A = await load();
const REF = new Map(JSON.parse(readFileSync(new URL('./refs-batch1.json', import.meta.url), 'utf8')).cases.map(c => [c.id, c]));
const XY = (x, y) => [{ name: 'first', values: x }, { name: 'second', values: y }];
const near = (got, want, tol, what) => assert.ok(Number.isFinite(got) && Math.abs(got - want) <= tol.abs + tol.rel * Math.abs(want), `${what}: ${got} vs ${want}`);

for (const id of ['B1.ccc.1', 'B1.ccc.2']) test(id + ': rho_c, interval, Pearson r, bias correction and se of z, as DescTools::CCC', () => {
  const c = REF.get(id), e = c.expect, r = A.ccc(XY(c.args.x, c.args.y));
  assert.equal(r.ok, true); assert.equal(r.analysis, 'ccc'); assert.equal(r.effect.method, 'lin_1989_fisher_z'); assert.equal(r.effect.level, c.args.conf);
  near(r.effect.estimate, e.rhoC, c.tol, 'rhoC'); near(r.effect.ci[0], e.lower, c.tol, 'lower'); near(r.effect.ci[1], e.upper, c.tol, 'upper');
  near(r.pearson, e.pearsonR, c.tol, 'pearsonR'); near(r.biasCorrection, e.cb, c.tol, 'cb'); near(r.effect.seZ, e.seZ, c.tol, 'seZ');
  near(r.effect.estimate, e.handRhoC, c.tol, 'handRhoC'); near(r.effect.ci[0], e.handLower, c.tol, 'handLower'); near(r.effect.ci[1], e.handUpper, c.tol, 'handUpper');
  assert.equal(r.counts.pairs, c.args.x.length); assert.deepEqual(r.groups.map(g => g.n), [c.args.x.length, c.args.y.length]);
});

test('rules that always hold', () => {
  const { x, y } = REF.get('B1.ccc.2').args, tol = { rel: 1e-12, abs: 1e-14 }, r = A.ccc(XY(x, y));
  // perfect agreement gives exactly 1, with the interval at the point
  const same = A.ccc(XY(x, x));
  assert.equal(same.ok, true); assert.equal(same.effect.estimate, 1); assert.deepEqual(same.effect.ci, [1, 1]); assert.equal(same.biasCorrection, 1);
  // the mirror image about a shared mean gives exactly -1
  const mirror = A.ccc(XY([1, 2, 3, 4, 5], [5, 4, 3, 2, 1]));
  assert.equal(mirror.effect.estimate, -1); assert.deepEqual(mirror.effect.ci, [-1, -1]);
  // swapping the two measures gives the same value and interval
  const swapped = A.ccc(XY(y, x));
  near(swapped.effect.estimate, r.effect.estimate, tol, 'swap'); near(swapped.effect.ci[0], r.effect.ci[0], tol, 'swap lower'); near(swapped.effect.ci[1], r.effect.ci[1], tol, 'swap upper');
  near(swapped.locationShift, -r.locationShift, tol, 'u turns'); near(swapped.scaleShift, 1 / r.scaleShift, tol, 'v inverts');
  // the same shift and scale on both measures change nothing; a shift on one lowers rho_c but not r
  const both = A.ccc(XY(x.map(v => 2.5 * v - 4), y.map(v => 2.5 * v - 4)));
  near(both.effect.estimate, r.effect.estimate, tol, 'both moved'); near(both.effect.ci[0], r.effect.ci[0], tol, 'both moved lower');
  const one = A.ccc(XY(x, y.map(v => v + 10)));
  near(one.pearson, r.pearson, tol, 'r'); assert.ok(one.effect.estimate < r.effect.estimate);
  // rho_c = r C_b, |rho_c| <= |r|, C_b = 2 / (v + 1/v + u^2), and the interval holds the estimate inside -1..1
  for (const q of [r, swapped, one]) {
    near(q.effect.estimate, q.pearson * q.biasCorrection, tol, 'r Cb'); assert.ok(Math.abs(q.effect.estimate) <= Math.abs(q.pearson));
    near(q.biasCorrection, 2 / (q.scaleShift + 1 / q.scaleShift + q.locationShift ** 2), tol, 'Cb');
    assert.ok(-1 <= q.effect.ci[0] && q.effect.ci[0] < q.effect.estimate && q.effect.estimate < q.effect.ci[1] && q.effect.ci[1] <= 1);
  }
  // no linear relation (r = 0 exactly): rho_c = 0 with a finite interval about it
  const flat = A.ccc(XY([1, 2, 3, 4, 5], [2, 1, 4, 1, 2]));
  assert.equal(flat.pearson, 0); assert.equal(flat.effect.estimate, 0); assert.ok(flat.effect.ci[0] < 0 && flat.effect.ci[1] > 0 && flat.effect.ci[1] < 1);
  // a lost pair leaves, and is counted
  const lost = A.ccc(XY([...x, null], [...y, 3]));
  near(lost.effect.estimate, r.effect.estimate, tol, 'lost pair'); assert.equal(lost.counts.pairs, x.length); assert.equal(lost.counts.lostPairs, 1);
});

test('invalid input is refused with a reason, never a number', () => {
  for (const bad of [null, undefined, 'x', [], [{ name: 'a', values: [1, 2, 3] }]]) assert.deepEqual(A.ccc(bad), { ok: false, analysis: 'ccc', reason: 'wrong_number_of_groups' });
  assert.equal(A.ccc([{ name: 'a', values: [1, 2, 3] }, null]).reason, 'values_not_numbers');
  assert.equal(A.ccc(XY([1, 2, 3], [1, 2])).reason, 'unaligned_pairs');
  assert.equal(A.ccc(XY([1, 2, 'x'], [1, 2, 3])).reason, 'values_not_numbers');
  assert.equal(A.ccc(XY([1, 2, Infinity], [1, 2, 3])).reason, 'values_not_numbers');
  assert.equal(A.ccc(XY([[1, 2], [3, 4], [5, 6]], [1, 2, 3])).reason, 'values_not_numbers');   // nested, not one value per unit
  const few = A.ccc(XY([1, 2], [1, 3]));
  assert.equal(few.reason, 'fewer_than_3_pairs'); assert.equal(few.counts.pairs, 2);
  assert.equal(A.ccc(XY([], [])).reason, 'fewer_than_3_pairs');
  assert.equal(A.ccc(XY([1, 2, 3, null], [1, 2, null, 4])).reason, 'fewer_than_3_pairs');
  assert.equal(A.ccc(XY([4, 4, 4, 4], [1, 2, 3, 4])).reason, 'a_group_has_no_spread');
  assert.equal(A.ccc(XY([1, 2, 3, 4], [7, 7, 7, 7])).reason, 'a_group_has_no_spread');
  assert.equal(A.ccc(XY([1, 2, 3], [1, 2, 4]), { missing: { counts: [1, 2], reason: 'unrelated' } }).reason, 'bad_missing_counts');
});
