// Deming and weighted Deming regression (ids deming, wdeming) at the results level, against R 4.3.3 mcr 1.3.3.1:
// the data and expected values of ../../nls/test/refs-deming.json (made by ../../nls/test/make-deming-refs.R).
// The maths is ../../nls/deming.mjs (its own tests: ../../nls/test/deming.test.mjs); this file checks the wiring.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load, META, ALIASES } from '../index.mjs';

const A = await load();
const REF = JSON.parse(readFileSync(new URL('../../nls/test/refs-deming.json', import.meta.url), 'utf8'));
const { d1, d2, d4 } = REF.data, C = REF.cases;
const near = (got, want, rel, what) => assert.ok(Number.isFinite(got) && Math.abs(got - want) <= rel * Math.max(1e-300, Math.abs(want)), `${what}: ${got} vs ${want}`);
const G = d => [{ name: 'reference', values: [...d.x] }, { name: 'test', values: [...d.y] }];
const dataOf = key => (key.endsWith('.neg') ? d4 : key.startsWith('wdeming') ? d2 : d1);
const TOL = 1e-8;
// slope and intercept: estimate, SE and both interval ends against one R block ({ est, se, lo, hi })
function matches(slope, intercept, r, what) {
  for (const [k, got] of [['slope', slope], ['intercept', intercept]]) {
    if (got.estimate !== undefined) near(got.estimate, r.est[k], TOL, `${what} ${k}`);
    near(got.se, r.se[k], TOL, `${what} se ${k}`);
    near(got.ci[0], r.lo[k], TOL, `${what} lower ${k}`); near(got.ci[1], r.hi[k], TOL, `${what} upper ${k}`);
  }
}

test('wired: ids, aliases, part and function', () => {
  assert.deepEqual(META.deming, { part: 'assoc', fn: 'deming', options: {}, input: 'groups' });
  assert.deepEqual(META.wdeming, { part: 'assoc', fn: 'deming', options: { weighted: true }, input: 'groups' });
  assert.equal(ALIASES.deming_regression, 'deming'); assert.equal(ALIASES.weighted_deming, 'wdeming');
  assert.ok(!A.unavailable.includes('deming')); assert.ok(!A.unavailable.includes('wdeming'));
  assert.equal(A.weighted_deming, A.wdeming);
});

const DEMING = ['deming.ratio1', 'deming.ratio0.6944', 'deming.ratio4', 'deming.neg'];
for (const key of DEMING) test(`${key}: slope, intercept, jackknife SEs and intervals (primary) and Strike's analytic ones against R mcr (1e-8)`, () => {
  const c = C[key], d = dataOf(key), r = A.deming(G(d), { errorRatio: c.errorRatio });
  assert.equal(r.ok, true); assert.equal(r.analysis, 'deming'); assert.equal(r.scale, 'raw');
  assert.equal(r.effect.kind, 'slope'); assert.equal(r.effect.method, c.errorRatio === 1 ? 'orthogonal' : 'deming');
  assert.equal(r.effect.interval, 'jackknife'); assert.equal(r.effect.level, 0.95); assert.equal(r.effect.df, d.x.length - 2);
  assert.equal(r.errorRatio, c.errorRatio); assert.equal(r.errorRatioGiven, true);
  // review: an intercept interval that leaves out 0 (constant bias) is said beside the slope-only class
  if (c.jackknife.lo.intercept <= 0 && 0 <= c.jackknife.hi.intercept) assert.ok(!('warnings' in r)); else assert.deepEqual(r.warnings, ['intercept_excludes_0_class_is_slope_only']);
  matches(r.effect, r.intercept, c.jackknife, 'jackknife');
  near(r.effect.estimate, c.own.slope, 1e-12, 'slope, own closed form'); near(r.intercept.estimate, c.own.intercept, 1e-12, 'intercept, own closed form');
  assert.equal(r.analytic.method, 'strike_1991'); assert.equal(r.analytic.ignoresErrorRatio, true);
  matches(r.analytic.slope, r.analytic.intercept, c.analytical, 'analytic');
  // experimental units: every pair counted once
  assert.equal(r.counts.pairs, d.x.length); assert.equal(r.counts.lostPairs, 0); assert.deepEqual(r.groups.map(g => g.n), [d.x.length, d.x.length]);
  // the calls made from the intervals R gives
  assert.equal(r.agreement.slopeIncludes1, c.jackknife.lo.slope <= 1 && 1 <= c.jackknife.hi.slope);
  assert.equal(r.agreement.interceptIncludes0, c.jackknife.lo.intercept <= 0 && 0 <= c.jackknife.hi.intercept);
  assert.equal(r.resultClass, r.agreement.slopeIncludes1 ? 'C0_inconclusive' : 'C0_difference');
  // the gaps of OPEN-ITEMS.md (nls, Deming) are stated in every result
  assert.deepEqual(r.notes, ['no_bootstrap_se', 'jackknife_not_bias_corrected', 'analytic_se_ignores_error_ratio']);
  assert.equal(r.jackknife.biasCorrected, false); assert.ok(Number.isFinite(r.jackknife.mean.slope));
  assert.ok(!('test' in r));   // mcr gives no p-value, so none is made up
});

for (const key of ['wdeming.ratio1', 'wdeming.ratio0.8', 'wdeming.neg']) test(`${key}: Linnet weighted Deming slope, intercept, jackknife SEs and intervals against R mcr WDeming (1e-8)`, () => {
  const c = C[key], d = dataOf(key), r = A.wdeming(G(d), { errorRatio: c.errorRatio });
  assert.equal(r.ok, true); assert.equal(r.analysis, 'wdeming'); assert.equal(r.effect.method, 'wdeming'); assert.equal(r.effect.interval, 'jackknife');
  assert.equal(r.errorRatio, c.errorRatio);
  matches(r.effect, r.intercept, c.jackknife, 'jackknife');
  assert.ok(!('analytic' in r)); assert.ok(Number.isInteger(r.iterations) && r.iterations >= 1);
  assert.deepEqual(r.notes, ['no_bootstrap_se', 'jackknife_not_bias_corrected', 'no_analytic_se_for_weighted']);
  assert.equal(r.counts.pairs, d.x.length);
  // the same through the option of the deming id
  assert.deepEqual(A.deming(G(d), { errorRatio: c.errorRatio, weighted: true }), r);
});

test('error ratio not given: 1 is used (orthogonal) and the result says so', () => {
  const r = A.deming(G(d1)), c = C['deming.ratio1'];
  assert.equal(r.errorRatio, 1); assert.equal(r.errorRatioGiven, false); assert.deepEqual(r.warnings, ['error_ratio_assumed_1', 'intercept_excludes_0_class_is_slope_only']);
  matches(r.effect, r.intercept, c.jackknife, 'default ratio');
  assert.deepEqual(A.wdeming(G(d2)).warnings, ['error_ratio_assumed_1', 'intercept_excludes_0_class_is_slope_only']);
  assert.deepEqual(A.deming(G(d1), { errorRatio: null }).warnings, ['error_ratio_assumed_1', 'intercept_excludes_0_class_is_slope_only']);
  assert.deepEqual(A.deming(G(d1), { errorRatio: 4 }).warnings, undefined);   // ratio 4: the intercept interval holds 0
});

test('invariant: swapping the measures with the error ratio inverted gives the inverse line', () => {
  for (const lambda of [0.7, 1, 4]) {
    const f = A.deming(G(d1), { errorRatio: lambda }), g = A.deming(G({ x: d1.y, y: d1.x }), { errorRatio: 1 / lambda });
    near(g.effect.estimate, 1 / f.effect.estimate, 1e-12, `slope, ratio ${lambda}`);
    near(g.intercept.estimate, -f.intercept.estimate / f.effect.estimate, 1e-10, `intercept, ratio ${lambda}`);
    assert.equal(g.errorRatio, 1 / lambda);
  }
});

test('invariant: a change of units of both measures rescales the line (slope kept, intercept and its SE scaled)', () => {
  const k = 1000, f = A.deming(G(d1), { errorRatio: 0.6 }), g = A.deming(G({ x: d1.x.map(v => k * v), y: d1.y.map(v => k * v) }), { errorRatio: 0.6 });
  near(g.effect.estimate, f.effect.estimate, 1e-11, 'slope'); near(g.effect.se, f.effect.se, 1e-9, 'se slope');
  near(g.intercept.estimate, k * f.intercept.estimate, 1e-9, 'intercept'); near(g.intercept.se, k * f.intercept.se, 1e-9, 'se intercept');
});

test('lost pairs leave and are counted; the fit is the fit of the complete pairs', () => {
  const g = G(d1); g[0].values.splice(3, 0, null, 5); g[1].values.splice(3, 0, 7, NaN);
  const r = A.deming(g, { errorRatio: 4, planned: 45, missing: { counts: [3], reason: 'unrelated' } });
  assert.equal(r.counts.pairs, 40); assert.equal(r.counts.lostPairs, 2); assert.equal(r.counts.planned, 45); assert.equal(r.counts.missing, 3);
  matches(r.effect, r.intercept, C['deming.ratio4'].jackknife, 'after lost pairs');
});

test('sesoi: slope classed against 1 on the ratio rule', () => {
  const lo = C['deming.ratio1'].jackknife.lo.slope, hi = C['deming.ratio1'].jackknife.hi.slope;   // about 0.998 to 1.089: holds 1
  assert.ok(lo < 1 && hi > 1);
  // ratio 4: the intercept interval (-0.043 to 1.044) holds 0, so the slope decides alone
  assert.ok(C['deming.ratio4'].jackknife.lo.intercept < 0 && C['deming.ratio4'].jackknife.lo.slope > 1);
  assert.equal(A.deming(G(d1), { errorRatio: 4, sesoi: 1.2 }).resultClass, 'C3');    // leaves out 1, inside 1/1.2 to 1.2
  assert.equal(A.deming(G(d1), { errorRatio: 4, sesoi: 1.05 }).resultClass, 'C2');   // reaches past 1.05
  assert.equal(A.deming(G(d1), { errorRatio: 1, sesoi: 1.05 }).resultClass, 'C4');   // holds 1, reaches past 1.05
  const k = 0.9 / C['deming.ratio4'].own.slope, sc = { x: d1.x, y: d1.y.map(v => k * v) };   // y scaled: slope near 0.9, the intercept interval still holds 0
  const s5 = A.deming(G(sc), { errorRatio: 4 * k * k, sesoi: 1.5 });
  assert.equal(s5.agreement.slopeIncludes1, false); assert.equal(s5.agreement.interceptIncludes0, true); assert.equal(s5.resultClass, 'C3'); assert.ok(!('warnings' in s5));
  assert.equal(A.deming(G(d4), { errorRatio: 1.3 }).resultClass, 'C0_difference');   // negative slope: far from 1
  assert.equal(A.deming(G(d4), { errorRatio: 1.3 }).agreement.interceptIncludes0, false);
});

// Review finding (23 Nov 2026): the class came from the slope alone, so a slope interval inside the margins gave C5
// ("equivalent") while the intercept interval left out 0 (a constant bias). C5 is never given then: C4 and a warning.
test('review: an intercept interval that leaves out 0 never gives C5; C4 and a warning instead (deming, wdeming, analytic fallback)', () => {
  const W = 'intercept_excludes_0_class_is_slope_only';
  // d1, ratio 1 (R mcr): slope 0.998 to 1.089 (inside 1/1.2 to 1.2, holds 1), intercept 0.0326 to 1.1056 (leaves out 0)
  const j = C['deming.ratio1'].jackknife;
  assert.ok(j.lo.slope > 1 / 1.2 && j.hi.slope < 1.2 && j.lo.slope < 1 && j.hi.slope > 1 && j.lo.intercept > 0);
  const r = A.deming(G(d1), { errorRatio: 1, sesoi: 1.2 });
  assert.equal(r.agreement.interceptIncludes0, false); assert.equal(r.resultClass, 'C4'); assert.deepEqual(r.warnings, [W]);
  // weighted, d2, ratio 1 (R mcr WDeming): slope 0.968 to 1.032, intercept 0.209 to 1.496
  const wj = C['wdeming.ratio1'].jackknife;
  assert.ok(wj.lo.slope > 1 / 1.2 && wj.hi.slope < 1.2 && wj.lo.slope < 1 && wj.hi.slope > 1 && wj.lo.intercept > 0);
  const w = A.wdeming(G(d2), { errorRatio: 1, sesoi: 1.2 });
  assert.equal(w.agreement.interceptIncludes0, false); assert.equal(w.resultClass, 'C4'); assert.deepEqual(w.warnings, [W]);
  // analytic fallback (jackknife skipped above 20 000 pairs): slope holds 1, intercept 0.5 with a tiny SE
  const n = 20001, x = Array.from({ length: n }, (_, i) => 1 + i / 100), y = x.map((v, i) => 0.5 + v + 0.5 * Math.sin(i));
  const a = A.deming(G({ x, y }), { errorRatio: 1, sesoi: 1.2 });
  assert.equal(a.effect.interval, 'analytic'); assert.equal(a.agreement.slopeIncludes1, true); assert.equal(a.agreement.interceptIncludes0, false);
  assert.equal(a.resultClass, 'C4'); assert.deepEqual(a.warnings, ['jackknife_skipped_analytic_interval_ignores_error_ratio', W]);
  // without a sesoi the class is the slope's, with the warning
  const u = A.deming(G(d1), { errorRatio: 1 }); assert.equal(u.resultClass, 'C0_inconclusive'); assert.deepEqual(u.warnings, [W]);
  // an intercept interval that holds 0 keeps C5 (the line y = x with noise)
  const e = A.deming(G({ x: x.slice(0, 200), y: x.slice(0, 200).map((v, i) => v + 0.05 * Math.sin(3 * i)) }), { errorRatio: 1, sesoi: 1.2 });
  assert.equal(e.agreement.interceptIncludes0, true); assert.equal(e.resultClass, 'C5'); assert.ok(!('warnings' in e));
});

test('review: a jackknife that fails (a leave-one-out fit with no slope) is called failed, not skipped', () => {
  const d = { x: [1, 2, 3, 10], y: [1, 1, 1, 5] };   // without the last pair the second measure has no spread
  const r = A.deming(G(d), { errorRatio: 1 });
  assert.equal(r.ok, true); assert.equal(r.effect.interval, 'analytic'); assert.ok(r.warnings.includes('jackknife_failed_analytic_interval_ignores_error_ratio'));
  assert.ok(!r.warnings.some(w => w.startsWith('jackknife_skipped')));
  const w = A.wdeming(G(d), { errorRatio: 1 });
  assert.equal(w.ok, true); assert.equal(w.intervalReason, 'jackknife_failed'); assert.deepEqual(w.warnings, ['jackknife_failed_no_interval']); assert.equal(w.resultClass, 'not_computable');
});

test('jackknife skipped: Deming falls back to the analytic interval with a warning; weighted Deming gives estimates and no interval', () => {
  const n = 20001, x = Array.from({ length: n }, (_, i) => 1 + i / 100), y = x.map((v, i) => 0.5 + 1.02 * v + 0.1 * Math.sin(i));
  const r = A.deming(G({ x, y }), { errorRatio: 1 });
  assert.equal(r.ok, true); assert.equal(r.effect.interval, 'analytic'); assert.ok(!('jackknife' in r));
  assert.deepEqual(r.warnings, ['jackknife_skipped_analytic_interval_ignores_error_ratio', 'intercept_excludes_0_class_is_slope_only']);   // intercept 0.5, tiny SE
  assert.deepEqual(r.effect.ci, r.analytic.slope.ci); assert.equal(r.effect.se, r.analytic.slope.se); assert.ok(r.effect.ci[0] < 1.02 && 1.02 < r.effect.ci[1]);
  const m = 2001, w = A.wdeming(G({ x: x.slice(0, m), y: y.slice(0, m) }), { errorRatio: 1 });
  assert.equal(w.ok, true); assert.ok(Number.isFinite(w.effect.estimate) && Number.isFinite(w.intercept.estimate));
  assert.equal(w.effect.interval, null); assert.ok(Number.isNaN(w.effect.ci[0]) && Number.isNaN(w.effect.se) && Number.isNaN(w.intercept.ci[1]));
  assert.equal(w.intervalReason, 'jackknife_needs_at_most_2000_pairs'); assert.deepEqual(w.warnings, ['jackknife_skipped_no_interval']);
  assert.equal(w.resultClass, 'not_computable'); assert.deepEqual(w.agreement, { slopeIncludes1: null, interceptIncludes0: null });
});

test('bad input is refused with a reason, never a throw', () => {
  const x = [1, 2, 3, 4], y = [1.1, 2.2, 2.9, 4.2], g = (a, b) => [{ name: 'a', values: a }, { name: 'b', values: b }];
  assert.equal(A.deming([{ name: 'a', values: x }]).reason, 'wrong_number_of_groups');
  assert.equal(A.deming(g(x, [1, 2, 3])).reason, 'unaligned_pairs');
  assert.equal(A.deming(g(x, [1, 'b', 3, 4])).reason, 'values_not_numbers');
  const few = A.deming(g([1, 2], [1, 2])); assert.equal(few.reason, 'fewer_than_3_pairs'); assert.equal(few.resultClass, 'C7'); assert.equal(few.counts.pairs, 2);
  for (const bad of [0, -1, Infinity, NaN, '2', 1e12, 1e-13]) assert.equal(A.deming(g(x, y), { errorRatio: bad }).reason, 'bad_error_ratio', String(bad));
  assert.equal(A.deming(g(x, y), { weighted: 'yes' }).reason, 'bad_weighted');
  assert.equal(A.deming(g(x, [2, 2, 2, 2])).reason, 'a_group_has_no_spread');
  assert.equal(A.deming(g(x, [1, 3, 3, 1])).reason, 'no_linear_association');
  assert.equal(A.wdeming(g([0, 2, 3, 4], y)).reason, 'weighted_needs_positive_values');
  assert.equal(A.deming(g(x, y), { missing: { counts: [1, 2], reason: 'unrelated' } }).reason, 'bad_missing_counts');
  for (const r of [A.deming(null), A.wdeming(g(x, null)), A.deming(g(x, y), { errorRatio: {} })]) assert.equal(r.ok, false);
});
