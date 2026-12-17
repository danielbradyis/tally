// Item analysis (catalogue 15.9) against docs/jobs/partly-finish/e/refs-15.9.json (R 4.3.3: psych 2.4.1 alpha for
// item-total, item-rest and alpha if an item is deleted; psychometric item.exam for the same correlations, difficulty
// and the upper-lower discrimination index; base R for the 27% groups). Tolerance 1e-10 relative: closed-form arithmetic.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createItems } from '../items.mjs';
import { readJson, data, comparer, noBadNumbers, refused } from './helpers.mjs';

const refs = readJson('refs-15.9.json');
const I = createItems();
const { near, state } = comparer(1e-10);
const A = 'item_analysis';
const input = c => {
  const d = data[c.data];
  const rows = c.rowCount ? d.rows.slice(c.firstRow, c.firstRow + c.rowCount) : d.rows;
  const options = {};
  if (d.reverse) options.reverse = d.reverse;
  if (c.scale) { options.scaleMin = c.scale[0]; options.scaleMax = c.scale[1]; }
  if (c.share) options.groupShare = c.share;
  return { rows, options };
};

test('item statistics match psych, psychometric and base R', () => {
  assert.equal(refs.cases.length, 5);
  for (const c of refs.cases) {
    const { rows, options } = input(c), e = c.expect, r = I.analyse(rows, options);
    assert.equal(r.ok, true, c.id + ' ' + JSON.stringify(r).slice(0, 200)); noBadNumbers(r); assert.equal(r.analysis, A);
    assert.equal(r.n, e.n); assert.equal(r.k, e.k); near(r.alpha, e.alpha, c.id + ' alpha');
    assert.equal(r.groups.wanted, e.groups.wanted); assert.equal(r.groups.upperN, e.groups.upperN); assert.equal(r.groups.lowerN, e.groups.lowerN);
    near(r.groups.upperCut, e.groups.upperCut, c.id + ' upper cut'); near(r.groups.lowerCut, e.groups.lowerCut, c.id + ' lower cut');
    r.items.forEach((it, j) => {
      const tag = `${c.id} item ${j} `;
      assert.equal(it.index, j);
      near(it.mean, e.mean[j], tag + 'mean'); near(it.sd, e.sd[j], tag + 'sd'); near(it.sd, e.psychometric.sd[j], tag + 'sd psychometric');
      near(it.itemTotal, e.itemTotal[j], tag + 'item-total'); near(it.itemTotal, e.psychometric.itemTotal[j], tag + 'item-total psychometric');
      near(it.itemRest, e.itemRest[j], tag + 'item-rest'); near(it.itemRest, e.psychometric.itemRest[j], tag + 'item-rest psychometric');
      near(it.alphaIfDeleted, e.alphaIfDeleted[j], tag + 'alpha if deleted');
      near(it.upperMean, e.upperMean[j], tag + 'upper mean'); near(it.lowerMean, e.lowerMean[j], tag + 'lower mean');
      const overlap = e.groups.lowerCut >= e.groups.upperCut; // a respondent in both groups: the index is left out
      if (e.difficulty) { near(it.difficulty, e.difficulty[j], tag + 'difficulty'); if (overlap) assert.equal(it.discriminationIndex, null); else near(it.discriminationIndex, e.discriminationIndex[j], tag + 'D'); }
      else { assert.equal(it.difficulty, null); assert.equal(it.discriminationIndex, null); }
      if (e.psychometric.discrimination) { near(it.discriminationIndex, e.psychometric.discrimination[j], tag + 'D psychometric'); near(it.difficulty, e.psychometric.difficulty[j], tag + 'difficulty psychometric'); }
    });
    assert.equal(r.warnings.includes('difficulty_needs_the_answer_scale'), !e.difficulty);
    assert.equal(r.warnings.includes('upper_and_lower_groups_overlap'), e.groups.lowerCut >= e.groups.upperCut, c.id);
  }
  assert.ok(state.compared >= 250, 'compared ' + state.compared);
});

test('right or wrong items (0 and 1 only) need no stated scale', () => {
  const a = I.analyse(data.binary.rows), b = I.analyse(data.binary.rows, { scaleMin: 0, scaleMax: 1 });
  assert.deepEqual(a.items, b.items); assert.ok(a.items.every(it => it.difficulty !== null));
});

test('rules that always hold', () => {
  const d = data.continuous, base = I.analyse(d.rows);
  // correlations and alpha if deleted do not change when every item is shifted and all are multiplied by one number
  const moved = I.analyse(d.rows.map(r => r.map((v, j) => 2 * v + 5 * j)));
  base.items.forEach((it, j) => { near(moved.items[j].itemRest, it.itemRest, 'shift item-rest'); near(moved.items[j].itemTotal, it.itemTotal, 'shift item-total'); near(moved.items[j].alphaIfDeleted, it.alphaIfDeleted, 'shift alpha'); });
  // the order of the rows does not matter, even with tied totals
  const b = data.binary.rows, rev = I.analyse(b.slice().reverse()), fwd = I.analyse(b);
  assert.deepEqual(rev.groups, fwd.groups);
  fwd.items.forEach((it, j) => { near(rev.items[j].discriminationIndex, it.discriminationIndex, 'row order D'); near(rev.items[j].itemRest, it.itemRest, 'row order item-rest'); });
  // an item is always more strongly related to a total that contains it
  for (const it of fwd.items) assert.ok(it.itemTotal > it.itemRest);
  // two items: item-rest is the correlation of the two, and there is no alpha with one item left
  const two = I.analyse(d.rows.map(r => r.slice(0, 2)));
  near(two.items[0].itemRest, two.items[1].itemRest, 'two items'); assert.equal(two.items[0].alphaIfDeleted, null);
  // difficulty on a scale turns round when the item is reverse-keyed
  const L = data.likert, o = { scaleMin: 1, scaleMax: 5 };
  const plain = I.analyse(L.rows, o), flipped = I.analyse(L.rows, { ...o, reverse: [0] });
  near(flipped.items[0].difficulty, 1 - plain.items[0].difficulty, 'reverse difficulty');
});

test('a negative item-rest correlation is flagged as a possible forgotten reverse key', () => {
  const L = data.likert, r = I.analyse(L.rows, { scaleMin: 1, scaleMax: 5 });
  assert.ok(r.warnings.includes('negative_item_rest_correlation_check_reverse_keys'));
  assert.deepEqual(r.items.filter(it => it.itemRest < -1e-12).map(it => it.index), r.negativeItems);
  assert.deepEqual(I.analyse(L.rows, { scaleMin: 1, scaleMax: 5, reverse: L.reverse }).warnings, []);
});

test('experimental units: several rows per respondent are refused', () => {
  const rows = [], unit = [];
  for (let p = 0; p < 4; p++) for (let o = 0; o < 3; o++) { rows.push([p + o, p + 1, p + o % 2]); unit.push('person ' + p); }
  assert.deepEqual(I.analyse(rows, { unit }), { ok: false, analysis: A, reason: 'several_rows_per_unit_rows_are_not_independent', rows: 12, units: 4 });
  const ok = I.analyse(data.continuous.rows, { unit: data.continuous.rows.map((_, i) => 'r' + i) });
  assert.equal(ok.ok, true); assert.equal(ok.n, 25); assert.equal(ok.units, 25);
});

test('bad input is refused, never thrown, never NaN', () => {
  const good = data.continuous.rows;
  refused(I.analyse(), A, 'rows_missing'); refused(I.analyse([[1, 2], [2, 'x'], [3, 4]]), A, 'non_numeric_value');
  refused(I.analyse([[1], [2], [3]]), A, 'too_few_items'); refused(I.analyse([[1, 2], [2, 3]]), A, 'too_few_complete_rows');
  refused(I.analyse([[1, 2], [1, 2], [1, 2]]), A, 'no_variation');
  for (const groupShare of [0, 0.51, -1, 'third', NaN]) refused(I.analyse(good, { groupShare }), A, 'bad_group_share');
  refused(I.analyse(data.likert.rows, { scaleMin: 1, scaleMax: 4 }), A, 'value_outside_scale');
  // one constant item: its correlations cannot be worked out; the rest stands
  const r = I.analyse([[1, 2, 3], [1, 3, 4], [1, 4, 6], [1, 5, 5], [1, 2, 2]]);
  assert.equal(r.ok, true); noBadNumbers(r); assert.equal(r.items[0].itemTotal, null); assert.equal(r.items[0].itemRest, null);
  assert.ok(r.items[1].itemRest !== null); assert.ok(r.warnings.includes('item_without_variation'));
  // everyone has the same total in both groups: no discrimination index, never 0/0
  const flat = I.analyse([[1, 0], [0, 1], [1, 0], [0, 1]]); assert.equal(flat.ok, false); assert.equal(flat.reason, 'no_variation');
  // all totals tied except one: the two groups overlap, the index is left out with a warning
  const tied = I.analyse([[1, 1, 0], [1, 0, 1], [0, 1, 1], [1, 1, 0], [1, 0, 1], [0, 1, 1], [1, 1, 1]], { groupShare: 0.5 });
  assert.equal(tied.ok, true); noBadNumbers(tied); assert.ok(tied.warnings.includes('upper_and_lower_groups_overlap')); assert.equal(tied.items[0].discriminationIndex, null);
  for (const f of [1e150, 1e-150]) { const big = I.analyse(good.map(row => row.map(v => v * f))); assert.equal(big.ok, true); noBadNumbers(big); near(big.items[0].itemRest, I.analyse(good).items[0].itemRest, 'scale ' + f); }
});

test('review 15.9: totals that tie except for rounding are tied (the result does not depend on item order)', () => {
  const rows = [[.1, .2, .3], [.3, .2, .1], [.1, .1, .1], [.3, .3, .3], [.2, .2, .3], [.1, .3, .3], [.3, .3, .1]];
  const o = { scaleMin: 0, scaleMax: 1, groupShare: 0.3 };
  const r = I.analyse(rows, o), whole = I.analyse(rows.map(x => x.map(v => Math.round(v * 10))), { scaleMin: 0, scaleMax: 10, groupShare: 0.3 });
  assert.equal(r.groups.lowerN, 3); assert.equal(whole.groups.lowerN, 3); assert.equal(r.groups.upperN, whole.groups.upperN);
  r.items.forEach((it, j) => near(it.discriminationIndex, whole.items[j].discriminationIndex, 'D item ' + j));
  near(r.items[0].discriminationIndex, 0.058333333333333334, 'D item 0'); // (mean upper - mean lower) by hand on the whole numbers
  const swapped = I.analyse(rows.map(x => [x[2], x[1], x[0]]), o);
  near(swapped.items[2].discriminationIndex, r.items[0].discriminationIndex, 'item order');
  assert.deepEqual(swapped.groups.lowerN, r.groups.lowerN);
});

test('review 15.9: a constant item is seen as constant whatever its size, and a varying item whatever its scale', () => {
  const d = data.continuous.rows, base = I.analyse(d.map(r => r.slice(1)));
  for (const constant of [0.1, 10000000000.3, 1e15 + 0.3, -123456789.1]) {
    const r = I.analyse(d.map(row => [constant, row[1], row[2], row[3]]));
    assert.equal(r.ok, true, String(constant)); noBadNumbers(r);
    assert.equal(r.items[0].itemTotal, null); assert.equal(r.items[0].itemRest, null); assert.equal(r.items[0].sd, 0);
    assert.ok(r.warnings.includes('item_without_variation')); assert.ok(!r.warnings.includes('negative_item_rest_correlation_check_reverse_keys'));
    // the other items are as if the constant item were not there (alpha if deleted aside)
    for (let j = 1; j < 4; j++) { near(r.items[j].itemRest, base.items[j - 1].itemRest, `constant ${constant} item-rest ${j}`); near(r.items[j].itemTotal, base.items[j - 1].itemTotal, `constant ${constant} item-total ${j}`); }
    assert.deepEqual([r.groups.upperN, r.groups.lowerN], [base.groups.upperN, base.groups.lowerN]);
    near(r.items[0].alphaIfDeleted, base.alpha, 'alpha without the constant item');
  }
  const full = I.analyse(d);
  for (const f of [1e-8, 1e-12, 1e8]) {
    const r = I.analyse(d.map(row => [row[0] * f, row[1], row[2], row[3]]));
    assert.ok(r.items[0].itemRest !== null, 'scale ' + f); assert.ok(!r.warnings.includes('item_without_variation'));
    near(r.items[0].itemRest, full.items[0].itemRest, 'item-rest at scale ' + f); // a correlation does not depend on the item's unit
  }
  near(I.analyse(d.map(row => [row[0] * 1e-8, row[1], row[2], row[3]])).items[0].itemRest, 0.2628893020768068, 'reviewer NumPy value');
});

test('review 15.9: a half-and-half split with an odd number of respondents leaves the middle one out', () => {
  const r = I.analyse([[1, 2], [2, 2], [3, 4], [4, 4], [5, 7]], { groupShare: 0.5, scaleMin: 0, scaleMax: 10 });
  assert.equal(r.groups.wanted, 2); assert.equal(r.groups.upperN, 2); assert.equal(r.groups.lowerN, 2);
  assert.ok(!r.warnings.includes('upper_and_lower_groups_overlap')); near(r.items[0].discriminationIndex, 0.3, 'D');
  assert.equal(I.analyse([[1, 2], [2, 3], [4, 4]], { groupShare: 0.5 }).groups.wanted, 1);
});

test('review 15.9: polish (scale range, assumed scale, groups swollen by ties)', () => {
  refused(I.analyse(data.continuous.rows, { scaleMin: -1.5e308, scaleMax: 1.5e308 }), A, 'bad_scale_range');
  const assumed = I.analyse([[0, 1, 1], [1, 1, 0], [0, 0, 0], [1, 1, 1], [0, 1, 0], [1, 0, 1]]);
  assert.deepEqual(assumed.scale, { min: 0, max: 1, assumed: true });
  assert.deepEqual(I.analyse(data.binary.rows, { scaleMin: 0, scaleMax: 1 }).scale, { min: 0, max: 1, assumed: false });
  const swollen = I.analyse([[1, 5], [2, 4], [3, 3], [4, 2], [5, 1.5]]);
  assert.equal(swollen.groups.wanted, 1); assert.equal(swollen.groups.lowerN, 4);
  assert.ok(swollen.warnings.includes('group_much_larger_than_wanted_because_of_ties'));
  assert.ok(!I.analyse(data.binary.rows).warnings.includes('group_much_larger_than_wanted_because_of_ties'));
});

test('review 15.9, second look: 200,000 rows do not throw; an item that varies only by rounding is constant', () => {
  const many = I.analyse(Array.from({ length: 200000 }, (_, i) => [i % 2, (i >> 1) % 2, i % 3 === 0 ? 1 : 0]));
  assert.equal(many.ok, true); noBadNumbers(many); assert.equal(many.n, 200000);
  const d = data.continuous.rows, base = I.analyse(d.map(r => r.slice(1)));
  const r = I.analyse(d.map((row, i) => [i % 2 ? 0.1 + 0.2 : 0.3, row[1], row[2], row[3]]));
  assert.equal(r.items[0].itemRest, null); assert.ok(r.warnings.includes('item_without_variation')); assert.ok(!r.warnings.includes('negative_item_rest_correlation_check_reverse_keys'));
  for (let j = 1; j < 4; j++) near(r.items[j].itemRest, base.items[j - 1].itemRest, 'beside a rounding-only item ' + j);
  // a real, small variation on a large value is not mistaken for rounding
  const real = I.analyse(d.map((row, i) => [1e9 + row[0], row[1], row[2], row[3]]));
  assert.ok(real.items[0].itemRest !== null); assert.ok(Math.abs(real.items[0].itemRest - I.analyse(d).items[0].itemRest) < 1e-6);
});

test('review 15.9, third look: a small real variation on a very large value is not taken for rounding', () => {
  const d = data.continuous.rows, plain = I.analyse(d);
  const a = I.analyse(d.map(row => [1e12 + 0.01 * row[0], row[1], row[2], row[3]]));
  assert.ok(a.items[0].itemRest !== null); assert.ok(Math.abs(a.items[0].itemRest - 0.26302) < 1e-4, String(a.items[0].itemRest)); // reviewer's NumPy value
  const zeroOne = d.map((row, i) => [i % 3 === 0 ? 1 : 0, row[1], row[2], row[3]]), shifted = zeroOne.map(row => [1e13 + row[0], row[1], row[2], row[3]]);
  near(I.analyse(shifted).items[0].itemRest, I.analyse(zeroOne).items[0].itemRest, 'whole numbers beside 1e13');
  assert.ok(Math.abs(I.analyse(shifted).items[0].itemRest - -0.13029) < 1e-4);
  assert.ok(!I.analyse(shifted).warnings.includes('item_without_variation'));
  assert.ok(plain.items[0].itemRest !== null);
});

test('review 15.9, fourth look: no reverse-key warning at a correlation of zero to rounding; means stay exact', () => {
  const r = I.analyse([[.3, .3], [.3, .2], [.2, .2], [.3, .2], [.2, .2], [.3, .1]]);
  assert.ok(Math.abs(r.items[0].itemRest) < 1e-12); assert.ok(!r.warnings.includes('negative_item_rest_correlation_check_reverse_keys')); assert.deepEqual(r.negativeItems, []);
  const b = data.binary.rows, a = I.analyse(b);
  a.items.forEach((it, j) => assert.equal(it.mean, b.reduce((s, row) => s + row[j], 0) / b.length, 'mean of item ' + j));
});
