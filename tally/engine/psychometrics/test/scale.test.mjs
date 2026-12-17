// Scale scoring and Cronbach's alpha (catalogue 15.1) against docs/jobs/partly-finish/e/refs-15.1.json
// (NumPy 2.5.3, SciPy 1.18.1 F quantiles, pingouin 0.7.0). Tolerance 1e-10 relative: every value is closed-form
// arithmetic on at most 60 rows, and the F quantile of the distributions module agrees with SciPy to that level.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { load } from '../../distributions/module/tally_dist.mjs';
import { createScale } from '../scale.mjs';
import { readJson, data, comparer, noBadNumbers, refused } from './helpers.mjs';

const refs = readJson('refs-15.1.json');
const dist = await load();
const S = createScale({ dist });
const { near, state } = comparer(1e-10);
const optionsOf = d => (d.reverse ? { reverse: d.reverse, scaleMin: d.scaleMin, scaleMax: d.scaleMax } : {});

test('alpha, standardised alpha and the Feldt interval match the references', () => {
  assert.equal(refs.cases.length, 5);
  for (const c of refs.cases) {
    const d = c.rows ? { rows: c.rows } : data[c.data], e = c.alpha;
    for (const g of ['0.95', '0.9']) {
      const r = S.alpha(d.rows, { ...optionsOf(d), confidence: Number(g) });
      assert.equal(r.ok, true, c.id + ' ' + JSON.stringify(r).slice(0, 200)); noBadNumbers(r);
      assert.equal(r.analysis, 'cronbach_alpha');
      assert.equal(r.n, e.n); assert.equal(r.k, e.k); assert.equal(r.rowsGiven, d.rows.length); assert.equal(r.rowsDropped, d.rows.length - e.n);
      near(r.alpha, e.alpha, c.id + ' alpha');
      near(r.alphaStandardized, e.alphaStandardized, c.id + ' standardised');
      near(r.meanInterItemCorrelation, e.meanInterItemCorrelation, c.id + ' mean r');
      near(r.minInterItemCorrelation, e.minInterItemCorrelation, c.id + ' min r');
      near(r.maxInterItemCorrelation, e.maxInterItemCorrelation, c.id + ' max r');
      near(r.interval.lower, e.feldt[g][0], c.id + ' lower ' + g);
      near(r.interval.upper, e.feldt[g][1], c.id + ' upper ' + g);
      assert.equal(r.interval.confidence, Number(g));
      assert.ok(r.interval.lower < r.alpha && r.alpha < r.interval.upper);
      assert.ok(r.conventions.missing.includes('complete'));
      near(r.alpha, e.alphaAnova, c.id + ' alpha by analysis of variance');
    }
  }
  assert.ok(state.compared >= 40, 'compared ' + state.compared);
});

test('scores match the references under three missing-item rules', () => {
  for (const c of refs.cases.filter(c => c.data)) {
    const d = data[c.data];
    for (const share of ['0.2', '0', '0.5']) {
      const r = S.score(d.rows, { ...optionsOf(d), maxMissingShare: Number(share) });
      assert.equal(r.ok, true); assert.equal(r.analysis, 'scale_scores'); noBadNumbers(r);
      const e = c.scores[share];
      assert.equal(r.scores.length, e.length);
      let scored = 0;
      e.forEach((want, i) => {
        const got = r.scores[i];
        assert.equal(got.answered, want.answered);
        if (want.sum === null) { assert.equal(got.sum, null); assert.equal(got.mean, null); }
        else { scored++; near(got.sum, want.sum, `${c.id} sum ${i}`); near(got.mean, want.mean, `${c.id} mean ${i}`); }
      });
      assert.equal(r.scored, scored); assert.equal(r.notScored, e.length - scored);
    }
  }
});

test('the default rule scores a row when at most a fifth of its items are missing', () => {
  const r = S.score([[1, 2, 3, 4, 5], [1, null, 3, 4, 5], [1, null, null, 4, 5], [null, null, null, null, null]]);
  assert.deepEqual(r.scores.map(s => s.sum), [15, 16.25, null, null]);
  assert.equal(r.maxMissingShare, 0.2);
  assert.ok(r.conventions.missing.length > 0);
});

test('rules that always hold: shift and scale, item order, reversing twice, reversing every item', () => {
  const d = data.continuous, base = S.alpha(d.rows);
  const moved = S.alpha(d.rows.map(r => r.map((v, j) => 3 * v + 10 * j - 4)));
  near(moved.alpha, base.alpha, 'shift and common scale'); near(moved.interval.lower, base.interval.lower, 'shift lower');
  const perm = S.alpha(d.rows.map(r => [r[2], r[0], r[3], r[1]]));
  near(perm.alpha, base.alpha, 'item order'); near(perm.alphaStandardized, base.alphaStandardized, 'item order std');
  const L = data.likert, opt = { scaleMin: 1, scaleMax: 5 };
  const flip = rows => rows.map(r => r.map((v, j) => (v === null ? null : (L.reverse.includes(j) ? 6 - v : v))));
  near(S.alpha(flip(L.rows), opt).alpha, S.alpha(L.rows, { ...opt, reverse: L.reverse }).alpha, 'reverse by hand');
  near(S.alpha(L.rows, { ...opt, reverse: [0, 1, 3, 5] }).alpha, S.alpha(L.rows, { ...opt, reverse: L.reverse }).alpha, 'reversing the other items');
  const s1 = S.score(L.rows, { ...opt, reverse: L.reverse }), s2 = S.score(flip(L.rows), opt);
  assert.deepEqual(s1.scores, s2.scores);
  for (const s of s1.scores) if (s.sum !== null) near(s.sum, s.mean * 6, 'sum is mean times k');
});

test('a forgotten reverse key is flagged', () => {
  const L = data.likert, r = S.alpha(L.rows, { scaleMin: 1, scaleMax: 5 });
  assert.equal(r.ok, true);
  assert.ok(r.warnings.includes('negative_inter_item_correlations_check_reverse_keys'));
  assert.deepEqual(S.alpha(L.rows, { scaleMin: 1, scaleMax: 5, reverse: L.reverse }).warnings, []);
});

test('experimental units: several rows per respondent are refused; one row each gives n = respondents', () => {
  // 4 people answering on 3 occasions: 12 rows but 4 independent respondents
  const rows = [], unit = [];
  for (let p = 0; p < 4; p++) for (let o = 0; o < 3; o++) { rows.push([p + o, p + 1, p + o % 2]); unit.push('person ' + p); }
  assert.deepEqual(S.alpha(rows, { unit }), { ok: false, analysis: 'cronbach_alpha', reason: 'several_rows_per_unit_rows_are_not_independent', rows: 12, units: 4 });
  assert.deepEqual(S.score(rows, { unit }), { ok: false, analysis: 'scale_scores', reason: 'several_rows_per_unit_rows_are_not_independent', rows: 12, units: 4 });
  assert.equal(S.alpha(rows, { unit: [1, '1', ' 1 ', 2, 3, 4, 5, 6, 7, 8, 9, 10] }).reason, 'several_rows_per_unit_rows_are_not_independent');
  const ok = S.alpha(data.continuous.rows, { unit: data.continuous.rows.map((_, i) => 'r' + i) });
  assert.equal(ok.ok, true); assert.equal(ok.n, 25); assert.equal(ok.units, 25);
  refused(S.alpha(rows, { unit: [1, 2] }), 'cronbach_alpha', 'unit_length_differs');
});

test('bad input is refused, never thrown, never NaN', () => {
  const good = data.continuous.rows;
  const A = (rows, o) => S.alpha(rows, o), a = 'cronbach_alpha';
  refused(A(), a, 'rows_missing'); refused(A([]), a, 'rows_missing'); refused(A('text'), a, 'rows_missing');
  refused(A([[1, 2], 5, [3, 4]]), a, 'row_not_an_array');
  refused(A([[1, 2], [1, 2, 3], [3, 4]]), a, 'rows_differ_in_length');
  refused(A([[1], [2], [3]]), a, 'too_few_items');
  refused(A([[1, 2], [2, 'high'], [3, 4]]), a, 'non_numeric_value');
  refused(A([[1, 2], [2, '3'], [3, 4]]), a, 'non_numeric_value');
  refused(A([[1, 2], [2, Infinity], [3, 4]]), a, 'non_numeric_value');
  refused(A([[1, 2], [2, true], [3, 4]]), a, 'non_numeric_value');
  refused(A([[1, 2], [2, 3]]), a, 'too_few_complete_rows');
  refused(A([[1, 2], [2, null], [3, NaN], [undefined, 4], [5, 5]]), a, 'too_few_complete_rows');
  refused(A([[1, 2], [1, 2], [1, 2], [1, 2]]), a, 'no_variation');
  refused(A([[1, 2], [2, 1], [3, 0], [4, -1]]), a, 'no_variation'); // the total never varies
  refused(A(good, { reverse: [0] }), a, 'scale_range_needed_to_reverse');
  refused(A(good, { reverse: [9], scaleMin: 0, scaleMax: 30 }), a, 'reverse_bad_index');
  refused(A(good, { reverse: [0, 0], scaleMin: 0, scaleMax: 30 }), a, 'reverse_bad_index');
  refused(A(good, { reverse: 'all', scaleMin: 0, scaleMax: 30 }), a, 'reverse_bad_index');
  refused(A(good, { scaleMin: 5, scaleMax: 1 }), a, 'bad_scale_range');
  refused(A(good, { scaleMin: 1 }), a, 'bad_scale_range');
  refused(A(data.likert.rows, { scaleMin: 1, scaleMax: 4 }), a, 'value_outside_scale');
  for (const confidence of [0, 1, 1.2, -0.5, 'high', NaN]) refused(A(good, { confidence }), a, 'bad_confidence');
  for (const maxMissingShare of [-0.1, 1, 2, 'some', NaN]) refused(S.score(good, { maxMissingShare }), 'scale_scores', 'bad_missing_rule');
  refused(S.score([[1, 2], [2, 'x']]), 'scale_scores', 'non_numeric_value');
  refused(createScale({}).alpha(good), a, 'distributions_missing');
  // one constant item: raw alpha stands, the standardised one cannot be worked out
  const r = A([[1, 2, 3], [1, 3, 4], [1, 4, 6], [1, 5, 5]]);
  assert.equal(r.ok, true); assert.equal(r.alphaStandardized, null); assert.ok(r.warnings.includes('item_without_variation')); noBadNumbers(r);
  // very large and very small values stay finite
  for (const f of [1e150, 1e-150]) { const big = A(good.map(row => row.map(v => v * f))); assert.equal(big.ok, true); noBadNumbers(big); near(big.alpha, A(good).alpha, 'scale ' + f); }
});

test('review 15.1: whole-number answers give the exact whole-number sum', () => {
  assert.equal(S.score([[2, 2, 3]]).scores[0].sum, 7);
  assert.equal(S.score([[5, 5, 5, 5, 5, 4]]).scores[0].sum, 29);
  const ones = S.score([[1, 1, 1, 1, 1, 1, 1]]).scores[0];
  assert.equal(ones.sum, 7); assert.equal(ones.mean, 1);
  const L = data.likert, r = S.score(L.rows, { reverse: L.reverse, scaleMin: 1, scaleMax: 5 });
  L.rows.forEach((row, i) => {
    if (row.some(v => v === null)) return;
    const exact = row.reduce((s, v, j) => s + (L.reverse.includes(j) ? 6 - v : v), 0);
    assert.equal(r.scores[i].sum, exact, 'row ' + i); assert.equal(r.scores[i].mean, exact / 6, 'row ' + i);
  });
  // a sum too large for a number is refused, never Infinity; just below that it is still given
  refused(S.score([[1.7e308, 1.7e308, 1.7e308]]), 'scale_scores', 'numbers_out_of_range');
  const huge = S.score([[5e307, 5e307, 5e307]]); assert.equal(huge.ok, true); noBadNumbers(huge); assert.equal(huge.scores[0].sum, 1.5e308);
});

test('review 15.1: a unit label that is blank or not a text or number is refused, never thrown', () => {
  const rows = [[1, 2], [2, 3], [3, 5]], a = 'cronbach_alpha';
  refused(S.alpha(rows, { unit: [Object.create(null), 1, 2] }), a, 'unit_bad_value');
  refused(S.alpha(rows, { unit: [{}, {}, {}] }), a, 'unit_bad_value');
  refused(S.alpha(rows, { unit: [NaN, 1, 2] }), a, 'unit_bad_value');
  refused(S.alpha(rows, { unit: [true, 1, 2] }), a, 'unit_bad_value');
  for (const blank of [undefined, null, '', '   ']) {
    refused(S.alpha(rows, { unit: [blank, blank, 'c'] }), a, 'unit_missing');
    refused(S.score(rows, { unit: ['a', blank, 'c'] }), 'scale_scores', 'unit_missing');
  }
});

test('review 15.1: the stated assumptions are the right ones', () => {
  const r = S.alpha(data.continuous.rows);
  assert.ok(r.assumptions.includes('With uncorrelated errors alpha is a lower bound'));
  assert.ok(r.assumptions.includes('with correlated errors it can be too high'));
  assert.ok(r.assumptions.includes('equal item error variances and covariances'));
  assert.ok(!r.assumptions.includes('otherwise it is a lower bound'));
});

test('review 15.1, second look: values too large to square are refused as out of range, not as constant', () => {
  refused(S.alpha([[1.7e308, 1e308], [-1.7e308, -1e308], [1.6e308, 1.2e308], [1.5e308, 0.5e308]]), 'cronbach_alpha', 'numbers_out_of_range');
});

test('review 15.9, third look (shared covariance): alpha keeps a small real variation on a very large value', () => {
  const d = data.continuous.rows;
  const zeroOne = d.map((row, i) => [i % 3 === 0 ? 1 : 0, row[1], row[2], row[3]]), shifted = zeroOne.map(row => [1e13 + row[0], row[1], row[2], row[3]]);
  const a = S.alpha(zeroOne), b = S.alpha(shifted);
  assert.deepEqual(b.warnings, a.warnings); near(b.alpha, a.alpha, 'alpha beside 1e13'); near(b.alphaStandardized, a.alphaStandardized, 'standardised alpha beside 1e13');
  // and an item that differs only by rounding is constant
  assert.ok(S.alpha(d.map((row, i) => [i % 2 ? 0.1 + 0.2 : 0.3, row[1], row[2], row[3]])).warnings.includes('item_without_variation'));
});
