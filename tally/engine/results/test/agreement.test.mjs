// Batch 3 (24 Nov 2026): Fleiss' kappa and Krippendorff's alpha in the engine (assoc.mjs `fleiss`, `krippendorff`;
// numbers in agreement.mjs) against the 8 cases 16.7.* of refs-batch3.json (a copy of
// tally/docs/jobs/batch3/refs-batch3.json: R 4.3.3 formula routes, irr 0.85, statsmodels 0.15.0, PyPI krippendorff 0.9.0).
// Then: the engine and Emmi's copy (tally/emmi/stats/agreement.js) give equal results on every reference case; rules
// that always hold; every refusal. Run: node --test engine/results/test/agreement.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { load } from '../assoc.mjs';

const CASES = JSON.parse(readFileSync(new URL('./refs-batch3.json', import.meta.url), 'utf8')).cases.filter(c => c.id.startsWith('16.7.'));
const REF = new Map(CASES.map(c => [c.id, c]));
const A = await load();
const Emmi = createRequire(import.meta.url)('../../../emmi/stats/agreement.js');
const close = (got, want, what, rel = 1e-9) => assert.ok(Number.isFinite(got) && Math.abs(got - want) <= 1e-12 + rel * Math.abs(want), `${what}: got ${got}, expected ${want}`);
// the references hold rows = units, columns = raters; the engine takes one group per rater
const raters = sheet => sheet[0].map((_, j) => ({ name: 'rater ' + (j + 1), values: sheet.map(r => r[j]) }));
const LEVELS = ['nominal', 'ordinal', 'interval', 'ratio'];
const noNaN = (v, path = 'r') => { if (typeof v === 'number') assert.ok(!Number.isNaN(v), path); else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) noNaN(x, path + '.' + k); };

test('all 8 reference cases 16.7.* are read', () => assert.equal(CASES.length, 8));
for (const c of CASES.filter(c => c.fn === 'fleissKappa')) test(`fleiss, ${c.id}: kappa, SE under no agreement, z, P, kappa per category with SE, z, P, units used`, () => {
  const e = c.expect, r = A.fleiss(raters(c.args.ratings));
  assert.equal(r.ok, true, r.reason); assert.equal(r.analysis, 'fleiss'); noNaN(r);
  close(r.effect.estimate, e.kappa, 'kappa'); close(r.test.se0, e.se, 'se'); close(r.test.value, e.z, 'z'); close(r.test.p, e.p, 'p', 1e-8);
  close(r.agreement.observed, e.pBar, 'P bar'); close(r.agreement.expected, e.pBarE, 'P bar e');
  assert.equal(r.counts.units, e.subjectsUsed); assert.equal(r.counts.raters, e.raters); assert.equal(r.counts.leftOut, c.args.ratings.length - e.subjectsUsed); assert.equal(r.counts.total, c.args.ratings.length);
  assert.deepEqual(r.categories.map(x => x.level), e.categories);
  r.categories.forEach((x, j) => { close(x.kappa, e.kappaByCategory[j], 'kappa of category ' + x.level); close(x.se0, e.seCategory, 'se category'); close(x.z, e.zByCategory[j], 'z category'); close(x.p, e.pByCategory[j], 'p category', 1e-8); });
  assert.deepEqual(r.warnings, r.counts.leftOut ? ['units_with_a_missing_rating_left_out'] : []);
  assert.equal(r.effect.ci, null);
});
test('16.7.fleiss.missing: 3 of 24 units have a lost rating and are left out, counted and named in the warnings', () => {
  const r = A.fleiss(raters(REF.get('16.7.fleiss.missing').args.ratings));
  assert.equal(r.counts.leftOut, 3); assert.equal(r.counts.units, 21); assert.deepEqual(r.warnings, ['units_with_a_missing_rating_left_out']);
});
test('16.7.fleiss.unusedcat: a category in the declared list that nobody used changes nothing and gets no kappa of its own', () => {
  const c = REF.get('16.7.fleiss.unusedcat'), g = raters(c.args.ratings), a = A.fleiss(g), b = A.fleiss(g, { levels: [1, 2, 3, 4] }), d = A.fleiss(g, { levels: [1, 2, 3, 4, 5, 6] });
  assert.deepEqual(b, a); assert.deepEqual(d, a); assert.deepEqual(a.categories.map(x => x.level), [1, 2, 3]);
});
for (const c of CASES.filter(c => c.fn === 'krippendorffAlpha')) test(`krippendorff, ${c.id}: alpha, observed and expected disagreement at the four levels; units and ratings used`, () => {
  const e = c.expect, g = raters(c.args.ratings);
  for (const level of LEVELS) {
    const r = A.krippendorff(g, { level });
    assert.equal(r.ok, true, r.reason); assert.equal(r.analysis, 'krippendorff'); assert.equal(r.level, level); noNaN(r);
    close(r.effect.estimate, e[level].alpha, level + ' alpha'); close(r.disagreement.observed, e[level].observedDisagreement, level + ' D_o'); close(r.disagreement.expected, e[level].expectedDisagreement, level + ' D_e');
    assert.equal(r.counts.units, e.unitsUsed); assert.equal(r.counts.ratings, e.nPairable); assert.equal(r.counts.leftOut, c.args.ratings.length - e.unitsUsed);
    assert.deepEqual(r.warnings, r.counts.leftOut ? ['units_with_fewer_than_2_ratings_left_out'] : []);
  }
  assert.deepEqual(A.krippendorff(g), A.krippendorff(g, { level: 'nominal' }), 'nominal is the default');
});
test('16.7.kripp.1 (complete data, 4 raters): the engine follows Krippendorff 2011, not irr 0.85, which differs by 0.004 to 0.005 there', () => {
  const c = REF.get('16.7.kripp.1'), g = raters(c.args.ratings);
  for (const level of LEVELS) { const d = Math.abs(A.krippendorff(g, { level }).effect.estimate - c.expect[level].irrAlpha); assert.ok(d > 0.004 && d < 0.006, `${level}: ${d}`); }
});
test('16.7.kripp.missing: 4 units with fewer than 2 ratings are left out and counted; 20 + ratings lost are counted', () => {
  const c = REF.get('16.7.kripp.missing'), r = A.krippendorff(raters(c.args.ratings));
  assert.equal(r.counts.leftOut, 4); assert.equal(r.counts.total, 25); assert.equal(r.counts.missingRatings, c.args.ratings.flat().filter(v => v === null).length);
});

// ---- one implementation in two places: the engine and Emmi's copy agree on every reference case
test('engine = Emmi (tally/emmi/stats/agreement.js) on all 8 reference cases, to 1e-12', () => {
  for (const c of CASES) {
    const g = raters(c.args.ratings);
    if (c.fn === 'fleissKappa') {
      const e = Emmi.fleissKappa(c.args.ratings), r = A.fleiss(g);
      close(r.effect.estimate, e.kappa, c.id + ' kappa', 1e-12); close(r.test.value, e.z, c.id + ' z', 1e-12); assert.equal(r.counts.units, e.units); assert.equal(r.counts.leftOut, e.leftOut);
      close(r.test.p, e.p, c.id + ' p', 1e-6);   // Emmi's normal tail is the page's stats.js, the engine's is Boost
    } else for (const level of LEVELS) {
      const e = Emmi.krippendorffAlpha(c.args.ratings, { level }), r = A.krippendorff(g, { level });
      close(r.effect.estimate, e.alpha, `${c.id} ${level}`, 1e-12); assert.equal(r.counts.units, e.pairableUnits); assert.equal(r.counts.ratings, e.pairableValues);
    }
  }
});

// ---- rules that always hold
const sheet1 = REF.get('16.7.fleiss.1').args.ratings, sheetK = REF.get('16.7.kripp.missing').args.ratings;
test('relabelling the categories changes nothing (Fleiss, nominal alpha): numbers to names, and a permutation of the numbers', () => {
  const names = { 1: 'round', 2: 'wrinkled', 3: 'absent', 4: 'd', 5: 'e' }, perm = { 1: 3, 2: 1, 3: 2, 4: 5, 5: 4 };
  for (const f of [v => (v === null ? null : names[v]), v => (v === null ? null : perm[v])]) {
    const a = A.fleiss(raters(sheet1)), b = A.fleiss(raters(sheet1.map(r => r.map(f))));
    close(b.effect.estimate, a.effect.estimate, 'kappa', 1e-12); close(b.test.value, a.test.value, 'z', 1e-12);
    assert.deepEqual(b.categories.map(x => x.kappa).sort(), a.categories.map(x => x.kappa).sort());
    const x = A.krippendorff(raters(sheetK)), y = A.krippendorff(raters(sheetK.map(r => r.map(f))));
    close(y.effect.estimate, x.effect.estimate, 'alpha', 1e-12);
  }
});
test('reordering the raters or the units changes nothing (Fleiss; alpha at all four levels)', () => {
  const a = A.fleiss(raters(sheet1)), rev = sheet1.map(r => [r[2], r[0], r[3], r[1]]), units = [...sheet1].reverse();
  for (const s of [rev, units]) { const b = A.fleiss(raters(s)); close(b.effect.estimate, a.effect.estimate, 'kappa', 1e-12); close(b.test.se0, a.test.se0, 'se', 1e-12); b.categories.forEach((x, j) => close(x.kappa, a.categories[j].kappa, 'category', 1e-12)); }
  for (const level of LEVELS) {
    const x = A.krippendorff(raters(sheetK), { level });
    for (const s of [sheetK.map(r => [r[3], r[1], r[0], r[2]]), [...sheetK].reverse()]) close(A.krippendorff(raters(s), { level }).effect.estimate, x.effect.estimate, level, 1e-12);
  }
});
test('perfect agreement gives exactly 1 (Fleiss kappa, every category kappa, alpha at every level), with or without lost ratings for alpha', () => {
  const s = [[1, 1, 1], [2, 2, 2], [3, 3, 3], [1, 1, 1], [2, 2, 2], [5, 5, 5]], f = A.fleiss(raters(s));
  assert.equal(f.effect.estimate, 1); f.categories.forEach(x => close(x.kappa, 1, 'category', 1e-12));
  for (const level of LEVELS) { assert.equal(A.krippendorff(raters(s), { level }).effect.estimate, 1); assert.equal(A.krippendorff(raters(s.map((r, i) => (i === 2 ? [3, null, 3] : r))), { level }).effect.estimate, 1); }
});
test('ratings independent of the unit: kappa and alpha near 0, never above 1; alpha interval level is unchanged by a shift of the values, ratio by a change of scale', () => {
  let seed = 7; const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  const s = Array.from({ length: 400 }, () => Array.from({ length: 3 }, () => 1 + Math.floor(rnd() * 4)));
  const f = A.fleiss(raters(s)); assert.ok(Math.abs(f.effect.estimate) < 0.06, `kappa ${f.effect.estimate}`); assert.ok(Math.abs(f.test.value) < 3.5);
  assert.ok(Math.abs(A.krippendorff(raters(s)).effect.estimate) < 0.06);
  const a = A.krippendorff(raters(sheetK), { level: 'interval' }), b = A.krippendorff(raters(sheetK.map(r => r.map(v => (v === null ? null : 10 * v + 100)))), { level: 'interval' });
  close(b.effect.estimate, a.effect.estimate, 'interval alpha under a shift and scale', 1e-12);
  const c = A.krippendorff(raters(sheetK), { level: 'ratio' }), d = A.krippendorff(raters(sheetK.map(r => r.map(v => (v === null ? null : 1000 * v)))), { level: 'ratio' });
  close(d.effect.estimate, c.effect.estimate, 'ratio alpha under a change of unit', 1e-12);
});
test('ordinal alpha with named categories uses the order given in options.levels; without it, it is refused', () => {
  const name = { 1: 'none', 2: 'mild', 3: 'moderate', 4: 'strong', 5: 'severe' }, s = sheetK.map(r => r.map(v => (v === null ? null : name[v])));
  const want = A.krippendorff(raters(sheetK), { level: 'ordinal' }).effect.estimate;
  close(A.krippendorff(raters(s), { level: 'ordinal', levels: ['none', 'mild', 'moderate', 'strong', 'severe'] }).effect.estimate, want, 'ordinal', 1e-12);
  assert.equal(A.krippendorff(raters(s), { level: 'ordinal' }).reason, 'levels_needed_for_order');
  assert.equal(A.krippendorff(raters(s), { level: 'interval', levels: ['none', 'mild', 'moderate', 'strong', 'severe'] }).reason, 'values_not_numbers');
});
test('2 raters: Fleiss\' kappa is not Cohen\'s kappa (pooled category shares), and equals nominal alpha up to the small-sample term', () => {
  const c = REF.get('16.7.fleiss.2raters'), g = raters(c.args.ratings), f = A.fleiss(g), k = A.kappa(g), al = A.krippendorff(g);
  assert.ok(Math.abs(f.effect.estimate - k.effect.estimate) > 1e-4);
  // alpha = 1 - (1 - kappa_fleiss) (n - 1) / n with n = 2 N ratings, when both use the same pooled shares (Krippendorff 2011)
  const n = 2 * c.args.ratings.length; close(al.effect.estimate, 1 - (1 - f.effect.estimate) * (n - 1) / n, 'alpha from Fleiss kappa', 1e-12);
});

// ---- refusals: a reason code, never a throw, never NaN
test('refusals', () => {
  const g = raters(sheet1), bad = (r, an, reason) => { assert.equal(r.ok, false, reason); assert.equal(r.analysis, an); assert.equal(r.reason, reason); assert.ok(!JSON.stringify(r).includes('NaN')); };
  for (const [an, f] of [['fleiss', A.fleiss], ['krippendorff', A.krippendorff]]) {
    for (const x of [null, undefined, 'x', [], [g[0]]]) bad(f(x), an, 'wrong_number_of_groups');
    bad(f([g[0], null]), an, 'bad_values'); bad(f([g[0], { name: 'b', values: 'abc' }]), an, 'bad_values');
    bad(f([g[0], { name: 'b', values: g[1].values.map((v, i) => (i ? v : {})) }]), an, 'bad_values'); bad(f([g[0], { name: 'b', values: g[1].values.map((v, i) => (i ? v : Infinity)) }]), an, 'bad_values');
    bad(f([g[0], { name: 'b', values: g[1].values.slice(1) }]), an, 'unaligned_pairs');
    for (const levels of ['abc', [], [1, 1, 2]]) bad(f(g, { levels }), an, 'bad_levels');
    bad(f(g, { levels: [1, 2] }), an, 'value_not_in_levels');
  }
  bad(A.fleiss(raters([[1, 1], [2, null], [null, 1]])), 'fleiss', 'fewer_than_2_complete_units');
  bad(A.fleiss(raters([[1, 1, 1], [1, 1, 1], [1, 1, 1]])), 'fleiss', 'one_category_used');
  bad(A.krippendorff(g, { level: 'rank' }), 'krippendorff', 'bad_level');
  bad(A.krippendorff(raters([[1, null], [null, 2], [3, null]])), 'krippendorff', 'no_unit_with_2_ratings');
  bad(A.krippendorff(raters([[1, 1], [1, 1], [1, null]])), 'krippendorff', 'no_variation');
  bad(A.krippendorff(raters([[-1, 1], [2, 1], [1, 1]]), { level: 'ratio' }), 'krippendorff', 'ratio_needs_values_of_0_or_more');
});
