// 8.34 step 0 (partly-b11-basictests, 26 Nov 2026): tests of the existing compare_correlations (independent groups and
// dependent overlapping) before the nonoverlapping case is built on it. Run: node --test engine/basictests/test/compare-existing.test.mjs
// Published reference: Diedenhofen B, Musch J (2015) cocor: a comprehensive solution for the statistical comparison of
// correlations. PLoS ONE 10(4): e0121945 (CC BY), section "Examples", cocor output for the aptitude data, n = 291 and 334.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { load } from '../index.mjs';
import { published } from './check.mjs';

const T = await load();


test('independent groups: cocor published example (fisher1925 z = 1.5869, p = 0.1125; zou2007 -0.0281 to 0.2637)', () => {
  const r = published(T.compareCorrelations, { r1: 0.3213, n1: 291, r2: 0.2024, n2: 334 }, ['r1', 'r2'],
    { statistic: 1.5869, p: 0.1125, 'ci.0': -0.0281, 'ci.1': 0.2637 });
  assert.equal(r.ok, true); assert.equal(r.kind, 'independent');
});
test('dependent overlapping: cocor published example (steiger1980 z = -2.7513, p = 0.0059; zou2007 -0.3689 to -0.0630)', () => {
  const r = published(T.compareCorrelations, { r12: 0.1038, r13: 0.3213, r23: 0.0257, n: 291 }, ['r12', 'r13', 'r23'],
    { statistic: -2.7513, p: 0.0059, 'ci.0': -0.3689, 'ci.1': -0.0630 });
  assert.equal(r.ok, true); assert.equal(r.kind, 'dependent_overlapping');
});
// Experimental units (TALLY-RULES 4): larvae inside cages. Each row is a larva; holders name its cage. Several larvae
// from one cage are not independent subjects, so the comparison is refused (average per cage first).
const cages = ['c1', 'c1', 'c1', 'c2', 'c2', 'c2', 'c3', 'c3', 'c3', 'c4', 'c4', 'c4'];
const L = { len: [3.1, 3.4, 2.9, 4.0, 4.2, 3.8, 2.5, 2.7, 2.6, 3.6, 3.3, 3.9], wt: [11, 12, 10, 15, 16, 14, 9, 10, 9, 13, 12, 14],
  age: [5, 6, 5, 7, 7, 6, 4, 4, 5, 6, 6, 7], temp: [21, 22, 21, 24, 23, 24, 20, 20, 21, 22, 23, 23] };
test('nested data (larvae in cages): repeated cages are refused, never counted as n = 12', () => {
  const dep = T.compareCorrelations({ j: L.len, k: L.wt, h: L.age, holders: cages });
  assert.equal(dep.ok, false); assert.equal(dep.reason, 'repeated_units');
  const ind = T.compareCorrelations({ x1: L.len, y1: L.wt, holders1: cages, x2: L.age, y2: L.temp, holders2: cages.map(c => c + 'b') });
  assert.equal(ind.ok, false); assert.equal(ind.reason, 'repeated_units');
  // the cage means (one row per cage, n = 4) are accepted with n = 4
  const m = k => [0, 3, 6, 9].map(i => (L[k][i] + L[k][i + 1] + L[k][i + 2]) / 3);
  const ok = T.compareCorrelations({ j: m('len'), k: m('wt'), h: m('age'), holders: ['c1', 'c2', 'c3', 'c4'] });
  assert.equal(ok.ok, true); assert.equal(ok.n, 4);
});
// Fault found in step 0: six correlations of two pairs with no variable in common (r12 against r34) also hold the keys
// r12, r13, r23 and n, so they were read as the overlapping case and r12 was compared with r13 (a wrong test, ok: true).
test('six correlations (r12 against r34, no shared variable) are never read as the overlapping case', () => {
  const r = T.compareCorrelations({ r12: 0.1038, r34: 0.2679, r13: 0.0257, r14: 0.1713, r23: 0.3213, r24: 0.4731, n: 291 });
  assert.notEqual(r.kind, 'dependent_overlapping', JSON.stringify(r));
  const raw = T.compareCorrelations({ j: [1, 2, 3, 4, 5], k: [2, 1, 4, 3, 6], h: [5, 3, 4, 1, 2], m: [1, 3, 2, 5, 4] });
  assert.notEqual(raw.kind, 'dependent_overlapping', JSON.stringify(raw));
});
