// Catalogue 13.13: interval for the difference of two paired proportions (Newcombe 1998 method 10, Tango 1998
// score, Bonett and Price 2012) against docs/jobs/partly-finish/b/refs-13.13.json (R 4.3.3: ratesci 1.1.1 and,
// for Tango, PropCIs as a second tool). Tolerances: closed forms (Newcombe, Bonett-Price) 1e-10; Tango 1e-7 against
// ratesci and 1e-6 against PropCIs (both solve the score equation by iteration and stop early).
// The first test is of code that already existed (the Newcombe interval inside mcnemar, engine/results/tables.mjs),
// which until now was compared only with a hand-worked formula.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load } from '../index.mjs';
import { load as loadDist } from '../../distributions/module/tally_dist.mjs';
import { createPairedProportions, PAIRED_DIFFERENCE_METHODS } from '../pairedprop.mjs';

const REF = JSON.parse(readFileSync(new URL('../../../docs/jobs/partly-finish/b/refs-13.13.json', import.meta.url), 'utf8')).cases;
const dist = await loadDist();
const P = createPairedProportions({ dist });
const near = (got, want, tol, label) => {
  assert.ok(typeof got === 'number' && Number.isFinite(got), `${label}: got ${got}`);
  assert.ok(Math.abs(got - want) <= tol, `${label}: got ${got}, expected ${want}`);
};
const noBadNumbers = (o, path = 'result') => {
  if (typeof o === 'number') assert.ok(Number.isFinite(o), `${path} is ${o}`);
  else if (o && typeof o === 'object') for (const [k, v] of Object.entries(o)) noBadNumbers(v, path + '.' + k);
};
const T4 = t => ({ bothYes: t[0], yesOnlySecond: t[1], yesOnlyFirst: t[2], bothNo: t[3] });
const label = c => `[${c.table}] level ${c.level}`;

test('existing code first: the Newcombe interval of mcnemar agrees with ratesci', async () => {
  const A = await load();
  let checked = 0;
  for (const c of REF.filter(r => r.level === 0.95)) {
    const [a, b, cc, d] = c.table;
    const rows = [...Array(a).fill(['yes', 'yes']), ...Array(b).fill(['no', 'yes']), ...Array(cc).fill(['yes', 'no']), ...Array(d).fill(['no', 'no'])];
    const r = A.mcnemar([{ name: 'first', values: rows.map(x => x[0]) }, { name: 'second', values: rows.map(x => x[1]) }], {});
    if (!r.ok) continue;
    near(r.effect.estimate, c.difference, 1e-12, label(c) + ' estimate');
    near(r.effect.ci[0], c.newcombe[0], 1e-10, label(c) + ' existing newcombe low'); near(r.effect.ci[1], c.newcombe[1], 1e-10, label(c) + ' existing newcombe high');
    checked++;
  }
  assert.ok(checked >= 8, 'tables checked: ' + checked);
});

test('the three methods are listed; Newcombe is the one given by rule', () => {
  assert.deepEqual([...PAIRED_DIFFERENCE_METHODS], ['newcombe', 'tango', 'bonett_price']);
  const r = P.difference(T4([10, 5, 3, 20]));
  assert.equal(r.ok, true); assert.equal(r.analysis, 'paired_proportion_difference');
  assert.equal(r.effect.method, 'newcombe'); assert.deepEqual(r.effect.ci, r.intervals.newcombe.ci);
  assert.deepEqual(Object.keys(r.intervals), ['newcombe', 'tango', 'bonett_price']);
});

test('Newcombe, Tango and Bonett-Price against the references, 14 tables at four levels', () => {
  for (const c of REF) {
    const r = P.difference(T4(c.table), { level: c.level });
    assert.equal(r.ok, true, label(c));
    assert.equal(r.n, c.n); near(r.difference, c.difference, 1e-14, label(c) + ' difference');
    near(r.intervals.newcombe.ci[0], c.newcombe[0], 1e-10, label(c) + ' newcombe low'); near(r.intervals.newcombe.ci[1], c.newcombe[1], 1e-10, label(c) + ' newcombe high');
    near(r.intervals.tango.ci[0], c.tango[0], 1e-7, label(c) + ' tango low'); near(r.intervals.tango.ci[1], c.tango[1], 1e-7, label(c) + ' tango high');
    // PropCIs gives the difference the other way round (first minus second)
    near(r.intervals.tango.ci[0], -c.tango_propcis[1], 1e-6, label(c) + ' tango low (PropCIs)'); near(r.intervals.tango.ci[1], -c.tango_propcis[0], 1e-6, label(c) + ' tango high (PropCIs)');
    near(r.intervals.bonett_price.ci[0], c.bonett_price[0], 1e-10, label(c) + ' bonett-price low'); near(r.intervals.bonett_price.ci[1], c.bonett_price[1], 1e-10, label(c) + ' bonett-price high');
    near(r.intervals.bonett_price.centre, c.bonett_price_centre, 1e-10, label(c) + ' bonett-price centre');
    noBadNumbers(r);
  }
});

test('rules that always hold', () => {
  for (const c of REF) {
    const [a, b, cc, d] = c.table, r = P.difference(T4(c.table), { level: c.level });
    // the two occasions exchanged: the difference and every interval change sign
    const s = P.difference(T4([a, cc, b, d]), { level: c.level });
    // yes and no exchanged: the same
    const f = P.difference(T4([d, cc, b, a]), { level: c.level });
    for (const m of PAIRED_DIFFERENCE_METHODS) {
      const [lo, hi] = r.intervals[m].ci;
      near(s.intervals[m].ci[0], -hi, 1e-9, label(c) + ' swap ' + m); near(s.intervals[m].ci[1], -lo, 1e-9, label(c) + ' swap ' + m);
      near(f.intervals[m].ci[0], -hi, 1e-9, label(c) + ' flip ' + m); near(f.intervals[m].ci[1], -lo, 1e-9, label(c) + ' flip ' + m);
      assert.ok(lo >= -1 && hi <= 1 && lo <= hi, label(c) + ' inside -1..1 ' + m);
      if (m !== 'bonett_price') assert.ok(lo <= r.difference + 1e-12 && hi >= r.difference - 1e-12, label(c) + ' holds the estimate ' + m);
      // a higher level never gives a narrower interval
      const wide = P.difference(T4(c.table), { level: (1 + c.level) / 2 }).intervals[m].ci;
      assert.ok(wide[0] <= lo + 1e-9 && wide[1] >= hi - 1e-9, label(c) + ' level ' + m);
    }
  }
});

test('the Tango limits solve the score equation', () => {
  // at each limit the score statistic equals the normal quantile: checked with the statistic written out here
  const z = dist.norm_isf(0.025);
  const score = (b, c, n, D) => { const A = 2 * n, B = -b - c + (2 * n - b + c) * D, C = -c * D * (1 - D), q = (Math.sqrt(B * B - 4 * A * C) - B) / (2 * A); return (b - c - n * D) / Math.sqrt(n * (2 * q + D * (1 - D))); };
  for (const t of [[10, 5, 3, 20], [53, 16, 8, 9], [35, 2, 25, 38]]) {
    const r = P.difference(T4(t)), n = t[0] + t[1] + t[2] + t[3];
    near(score(t[1], t[2], n, r.intervals.tango.ci[0]), z, 1e-7, 'lower limit'); near(score(t[1], t[2], n, r.intervals.tango.ci[1]), -z, 1e-7, 'upper limit');
  }
});

test('from two yes/no columns: the table is counted; a repeated unit is refused', () => {
  const first = ['yes', 'yes', 'no', 'no', 'yes', 'no', 'no', 'yes'], second = ['yes', 'no', 'yes', 'no', 'yes', 'yes', 'yes', 'no'];
  const r = P.fromPairs(first, second);
  assert.deepEqual(r.table, { bothYes: 2, yesOnlySecond: 3, yesOnlyFirst: 2, bothNo: 1 });
  assert.equal(r.n, 8); near(r.difference, 1 / 8, 1e-15, 'difference');
  assert.ok(r.warnings.includes('assumes_each_pair_is_a_separate_unit'));
  assert.deepEqual(P.fromPairs([true, false, 1, 0], [1, 1, false, 0]).table, { bothYes: 1, yesOnlySecond: 1, yesOnlyFirst: 1, bothNo: 1 });
  // two teeth from each of 4 patients, each tooth judged twice: the patient is the unit, 8 pairs are not 8 units
  const patient = [1, 1, 2, 2, 3, 3, 4, 4];
  assert.deepEqual(P.fromPairs(first, second, { units: patient }), { ok: false, analysis: 'paired_proportion_difference', reason: 'several_pairs_per_unit_pairs_are_not_independent', pairs: 8, units: 4 });
  const ok = P.fromPairs(first, second, { units: [1, 2, 3, 4, 5, 6, 7, 8] });
  assert.equal(ok.ok, true); assert.equal(ok.n, 8); assert.ok(!ok.warnings.includes('assumes_each_pair_is_a_separate_unit'));
  assert.equal(P.fromPairs(first, second, { units: [1, 2] }).reason, 'unit_list_must_match_the_pairs');
});

test('bad input is refused, never thrown, never NaN', () => {
  const refused = (r, reason) => { assert.equal(r.ok, false); assert.equal(r.analysis, 'paired_proportion_difference'); assert.equal(r.reason, reason); noBadNumbers(r); };
  refused(P.difference(T4([0, 0, 0, 0])), 'no_pairs');
  refused(P.difference(T4([1, 2, 3, -1])), 'counts_must_be_whole_numbers');
  refused(P.difference(T4([1, 2.5, 3, 4])), 'counts_must_be_whole_numbers');
  refused(P.difference(T4([1, 'x', 3, 4])), 'counts_must_be_whole_numbers');
  refused(P.difference(T4([1, null, 3, 4])), 'counts_must_be_whole_numbers');
  refused(P.difference(T4([1, NaN, 3, 4])), 'counts_must_be_whole_numbers');
  refused(P.difference(T4([1, Infinity, 3, 4])), 'counts_must_be_whole_numbers');
  for (const junk of [undefined, null, 5, 'abc', [1, 2, 3, 4]]) refused(P.difference(junk), 'counts_must_be_whole_numbers');
  for (const level of [0, 1, 1.5, -0.2, 'x', NaN]) refused(P.difference(T4([3, 4, 5, 6]), { level }), 'bad_level');
  refused(P.difference(T4([3, 4, 5, 6]), { method: 'wald' }), 'unknown_method');
  refused(P.fromPairs(['yes', 'no'], ['yes']), 'columns_differ_in_length');
  refused(P.fromPairs(['yes', 'maybe'], ['yes', 'no']), 'values_not_yes_no');
  refused(P.fromPairs(['yes', null], ['yes', 'no']), 'missing_values');
  refused(P.fromPairs(['yes', 'no'], ['yes', '']), 'missing_values');
  refused(P.fromPairs('yes', ['yes']), 'values_not_yes_no');
  refused(P.fromPairs([], []), 'no_pairs');
  // one pair, and a table with every pair the same: intervals still inside -1..1, no NaN
  for (const t of [[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 0, 1], [7, 0, 0, 0], [0, 0, 5, 0]]) { const r = P.difference(T4(t)); assert.equal(r.ok, true, String(t)); noBadNumbers(r); }
  // very large counts
  const big = P.difference(T4([4e8, 1e8, 9e7, 5e8])); assert.equal(big.ok, true); noBadNumbers(big);
  assert.ok(big.intervals.tango.ci[0] < big.difference && big.difference < big.intervals.tango.ci[1]);
  // a method asked for by name becomes the main interval
  assert.equal(P.difference(T4([3, 4, 5, 6]), { method: 'tango' }).effect.method, 'tango');
});

// ---- permanent tests from the review of 25 Nov 2026 (docs/jobs/partly-finish/b/REVIEW-13.13.md) ----
test('review 1: the same unit written as 1 and "1", or with a trailing space, is one unit; blank names are missing', () => {
  const f = ['yes', 'no'], s = ['no', 'no'];
  for (const units of [[1, '1'], ['A', 'A '], [' b', 'b'], [true, 'true']]) {
    assert.deepEqual(P.fromPairs(f, s, { units }), { ok: false, analysis: 'paired_proportion_difference', reason: 'several_pairs_per_unit_pairs_are_not_independent', pairs: 2, units: 1 });
  }
  for (const units of [[' ', 'x'], ['', 'x'], [null, 'x'], [NaN, 'x']]) assert.equal(P.fromPairs(f, s, { units }).reason, 'missing_values');
  for (const units of [[{ id: 1 }, { id: 2 }], [Object.create(null), 'x'], [[1], [2]], [Symbol('a'), 'x'], [Infinity, 'x']]) assert.equal(P.fromPairs(f, s, { units }).reason, 'bad_unit_list');
  assert.equal(P.fromPairs(f, s, { units: ['a', 'A'] }).ok, true); // capital and small letters are different names
  // blank yes/no cells are missing, and spaces around yes or no do not matter
  assert.equal(P.fromPairs(['yes', '  '], s).reason, 'missing_values');
  assert.deepEqual(P.fromPairs([' yes', 'no '], ['no', 'no']).table, { bothYes: 0, yesOnlySecond: 0, yesOnlyFirst: 1, bothNo: 1 });
});

test('review 7: Bonett-Price as the leading interval carries its own centre and says when the plain difference is outside it', () => {
  const r = P.difference(T4([0, 7, 0, 0]), { level: 0.5, method: 'bonett_price' });
  assert.equal(r.effect.estimate, 1); near(r.effect.centre, r.intervals.bonett_price.centre, 0, 'centre');
  assert.ok(r.effect.ci[1] < 1); assert.ok(r.warnings.includes('difference_outside_the_bonett_price_interval'));
  assert.ok(!P.difference(T4([10, 5, 3, 20]), { method: 'bonett_price' }).warnings.includes('difference_outside_the_bonett_price_interval'));
  assert.ok(!P.difference(T4([0, 7, 0, 0]), { level: 0.5 }).warnings.includes('difference_outside_the_bonett_price_interval'));
});

test('review 6: Tango with one cell holding nearly every pair', () => {
  const r = P.difference(T4([1, 1, 8999999999999990, 1]));
  // true upper limit -0.9999999999999985 (the reviewer's 45-digit value). With 9e15 pairs the score's variance is a
  // difference of two numbers near 2, so the limit is found to about 3e-12 only; the error must stay on the wide side.
  const upper = r.intervals.tango.ci[1];
  assert.ok(upper >= -0.9999999999999985 && upper - -0.9999999999999985 <= 1e-11, 'upper: ' + upper);
  // a merely large table is exact to the tolerance of the references
  const big = P.difference(T4([400000, 90000, 60000, 450000])), small = P.difference(T4([400, 90, 60, 450]));
  assert.ok(big.intervals.tango.ci[0] > small.intervals.tango.ci[0] && big.intervals.tango.ci[1] < small.intervals.tango.ci[1]);
});

test('review: options that are not a list of settings are refused', () => {
  for (const o of ['tango', 5, true, ['tango']]) { const r = P.difference(T4([3, 4, 5, 6]), o); assert.equal(r.ok, false); assert.equal(r.reason, 'bad_options'); }
  assert.equal(P.fromPairs(['yes'], ['no'], 'tango').reason, 'bad_options');
});
