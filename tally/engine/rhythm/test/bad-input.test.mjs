// Bad input for the cosinor, the circular mean and the Rayleigh test: every case gives a named
// refusal (an Error with .code) or a named warning with null in place of the number, never a
// wrong number. Experimental units: nested labels give the right n or a warning.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { createCosinor } from '../cosinor.mjs';
import { circularMean, rayleigh } from '../circular.mjs';

const la = await loadLinalg(readFileSync(new URL('../../linalg/pkg/tally_linalg.wasm', import.meta.url)));
const cosinor = createCosinor({ la, dist: await loadDist() });
const refused = (fn, code) => assert.throws(fn, e => {
  assert.equal(e.refusal, true, 'a refusal, not a crash: ' + e.message);
  assert.equal(e.code, code, e.message);
  assert.ok(e.message.startsWith('rhythm: ') && e.message.length > 20);
  return true;
});
// no NaN, undefined or Infinity anywhere in a result
function clean(r, path = 'result') {
  for (const [k, v] of Object.entries(r)) {
    if (typeof v === 'number') assert.ok(Number.isFinite(v), `${path}.${k} is ${v}`);
    else if (v === undefined) assert.fail(`${path}.${k} is undefined`);
    else if (v && typeof v === 'object' && !Array.isArray(v)) clean(v, path + '.' + k);
  }
  return r;
}
const T = [0, 2, 4, 6, 8, 10, 12, 14, 16, 18, 20, 22];
const Y = [5.1, 6.9, 8.2, 9.4, 8.8, 7.1, 5.3, 3.2, 1.9, 1.1, 1.8, 3.4];
const U = T.map((_, i) => 'animal ' + (i + 1));

test('text where a number is needed is refused, never read or dropped', () => {
  for (const bad of ['abc', '3', '3.5', true, false, Infinity, -Infinity, {}, [1]]) {
    const t = T.slice(); t[3] = bad;
    const y = Y.slice(); y[5] = bad;
    refused(() => cosinor(t, Y, { unit: U }), 'not_a_number');
    refused(() => cosinor(T, y, { unit: U }), 'not_a_number');
    refused(() => circularMean(t), 'not_a_number');
    refused(() => rayleigh(t), 'not_a_number');
    refused(() => circularMean(T, { weights: y }), 'not_a_number');
  }
  assert.throws(() => cosinor(['abc', ...T.slice(1)], Y), /row 1 is "abc"/);
});

test('missing values: the row is left out, counted and named; the answer is that of the complete rows', () => {
  const full = cosinor(T, Y, { unit: U });
  for (const gone of [null, undefined, NaN, '', '  ', 'NA']) {
    const t = [...T, 9, gone], y = [...Y, gone, 4], u = [...U, 'x', 'y'];
    const r = clean(cosinor(t, y, { unit: u }));
    assert.equal(r.n, 12); assert.equal(r.units, 12); assert.equal(r.nMissing, 2); assert.deepEqual(r.missingRows, [12, 13]);
    assert.ok(r.warnings.includes('rows_with_a_missing_time_or_value_left_out'));
    assert.equal(r.amplitude, full.amplitude); assert.equal(r.p, full.p); assert.deepEqual(r.limits, full.limits);
    const m = clean(circularMean([...T.slice(0, 5), gone], { unit: [...U.slice(0, 5), 'z'] }));
    assert.equal(m.n, 5); assert.equal(m.nMissing, 1); assert.ok(m.warnings.includes('rows_with_a_missing_time_left_out'));
    assert.equal(m.mean, circularMean(T.slice(0, 5)).mean);
    const w = clean(circularMean([1, 2, 3, 4], { weights: [1, gone, 2, 1] }));
    assert.equal(w.n, 3); assert.ok(w.warnings.includes('rows_with_a_missing_time_or_weight_left_out'));
    assert.equal(w.mean, circularMean([1, 3, 4], { weights: [1, 2, 1] }).mean);
    const z = clean(rayleigh([1, 2, 3, 4, 5, 6, gone]));
    assert.equal(z.n, 6); assert.equal(z.p, rayleigh([1, 2, 3, 4, 5, 6]).p);
  }
  // missing rows can take the data below 4 time points
  refused(() => cosinor([0, 6, 12, 18, 3], [1, 2, null, 4, NaN]), 'fewer_than_4_time_points');
  refused(() => circularMean([null, 'NA', '']), 'no_times');
  refused(() => rayleigh([]), 'no_times');
});

test('cosinor: fewer than 4 distinct time points is refused with the count', () => {
  refused(() => cosinor([6, 6, 6, 6, 6], [1, 2, 3, 4, 5]), 'fewer_than_4_time_points'); // one time point
  refused(() => cosinor([6], [1]), 'fewer_than_4_time_points');
  refused(() => cosinor([], []), 'fewer_than_4_time_points');
  refused(() => cosinor([0, 8, 16, 0, 8, 16], [1, 5, 3, 2, 6, 3]), 'fewer_than_4_time_points'); // three
  // times one period apart are one point: 0, 24, 48 and 72 h are a single time of day
  refused(() => cosinor([0, 24, 48, 72, 96], [1, 2, 3, 4, 5]), 'fewer_than_4_time_points');
  refused(() => cosinor([0, 6, 12, 24, 30], [1, 2, 3, 4, 5]), 'fewer_than_4_time_points');
  assert.throws(() => cosinor([0, 6, 12, 24, 30], [1, 2, 3, 4, 5]), /these data have 3/);
  // the same times are 5 points of a 48 h cycle
  assert.equal(clean(cosinor([0, 6, 12, 24, 30], [1, 2, 3, 4, 6], { period: 48 })).timePoints, 5);
  // exactly 4 is allowed
  assert.equal(clean(cosinor([0, 6, 12, 18], [5.1, 9.2, 5.3, 0.9])).timePoints, 4);
});

test('cosinor: constant values are refused', () => {
  refused(() => cosinor(T, T.map(() => 3.7), { unit: U }), 'values_constant');
  refused(() => cosinor(T, T.map(() => 0), { unit: U }), 'values_constant');
});

test('cosinor: a curve with no scatter at all gives a warning, not a silent p', () => {
  const y = T.map(v => 10 + 3 * Math.cos(2 * Math.PI * (v - 5) / 24));
  const r = cosinor(T, y, { unit: U });
  assert.ok(r.warnings.includes('essentially_perfect_fit_test_and_limits_unreliable'));
  assert.ok(Math.abs(r.amplitude - 3) < 1e-12 && Math.abs(r.acrophase - 5) < 1e-11 && Math.abs(r.mesor - 10) < 1e-12);
});

test('other bad arguments are refused by name', () => {
  refused(() => cosinor(T, Y.slice(1)), 'lengths_differ');
  refused(() => cosinor('0,2,4', Y), 'not_a_column');
  refused(() => cosinor(T, undefined), 'not_a_column');
  refused(() => circularMean(12), 'not_a_column');
  for (const period of [0, -24, NaN, Infinity, '24', null]) {
    refused(() => cosinor(T, Y, { period }), 'bad_period');
    refused(() => circularMean(T, { period }), 'bad_period');
    refused(() => rayleigh(T, { period }), 'bad_period');
  }
  for (const alpha of [0, 1, -0.05, 5, '0.05', NaN, null]) refused(() => cosinor(T, Y, { alpha }), 'bad_alpha');
  refused(() => cosinor(T, Y, { unit: U.slice(1) }), 'unit_labels_wrong_length');
  refused(() => cosinor(T, Y, { unit: 'animal' }), 'unit_labels_wrong_length');
  refused(() => cosinor(T, Y, { unit: [...U.slice(1), null] }), 'unit_label_missing');
  refused(() => rayleigh(T, { unit: [...U.slice(1), ' '] }), 'unit_label_missing');
  refused(() => circularMean(T, { unit: [...U.slice(1), NaN] }), 'unit_label_missing');
  assert.throws(() => createCosinor({ la }), e => e.code === 'no_distributions');
});

test('weights: negative, all zero, wrong length and weights for the Rayleigh test are refused', () => {
  refused(() => circularMean([1, 2, 3], { weights: [1, -0.5, 2] }), 'negative_weight');
  refused(() => circularMean([1, 2, 3], { weights: [0, 0, 0] }), 'weights_all_zero');
  refused(() => circularMean([1, 2, 3], { weights: [1, 2] }), 'weights_wrong_length');
  refused(() => circularMean([1, 2, 3], { weights: 5 }), 'weights_wrong_length');
  refused(() => rayleigh([1, 2, 3, 4, 5], { weights: [1, 1, 1, 1, 1] }), 'rayleigh_takes_no_weights');
});

test('circular: one time point is described, with no test', () => {
  const m = clean(circularMean([7.5], { unit: ['a'] }));
  assert.equal(m.n, 1); assert.equal(m.resultantLength, 1); assert.ok(Math.abs(m.mean - 7.5) < 1e-12);
  const r = clean(rayleigh([7.5], { unit: ['a'] }));
  assert.equal(r.p, null); assert.ok(r.warnings.includes('n_below_5_rayleigh_p_not_given'));
  for (let n = 1; n < 5; n++) assert.equal(rayleigh(T.slice(0, n)).p, null);
  assert.ok(rayleigh(T.slice(0, 5)).p > 0);
});

test('units: when no unit is stated the result says each row was taken as one unit', () => {
  for (const r of [cosinor(T, Y), circularMean(T), rayleigh(T)]) {
    assert.equal(r.unitsStated, false); assert.equal(r.units, null);
    assert.ok(r.warnings.includes('unit_not_stated_each_row_taken_as_one_unit'));
  }
  for (const r of [cosinor(T, Y, { unit: U }), circularMean(T, { unit: U }), rayleigh(T, { unit: U })]) {
    assert.equal(r.unitsStated, true); assert.equal(r.units, 12); assert.equal(r.n, 12);
    assert.ok(!r.warnings.some(w => w.startsWith('unit_')));
  }
});

test('units: the labels 1, "1" and " 1 " are one unit', () => {
  const u = [1, '1', ' 1 ', 2, '2 ', 3, 4, 5, 6, 7, 8, 9];
  const c = clean(cosinor(T, Y, { unit: u }));
  assert.equal(c.units, 9, '12 rows, 9 units'); assert.equal(c.n, 12);
  assert.ok(c.warnings.includes('unit_in_more_than_one_row_rows_not_independent_no_test_no_limits'));
  assert.equal(c.F, null); assert.equal(c.p, null); assert.equal(c.limits, null); assert.equal(c.sigma, null);
  assert.deepEqual(c.se, { mesor: null, beta: null, gamma: null }); assert.equal(c.mesorLower, null); assert.equal(c.mesorUpper, null);
  assert.equal(c.amplitude, cosinor(T, Y, { unit: U }).amplitude, 'the estimates are still given');
  const r = clean(rayleigh(T.slice(0, 8), { unit: u.slice(0, 8) }));
  assert.equal(r.units, 5); assert.equal(r.z, null); assert.equal(r.p, null);
  assert.ok(r.warnings.includes('unit_in_more_than_one_row_rows_not_independent_no_test'));
  const m = clean(circularMean(T.slice(0, 8), { unit: u.slice(0, 8) }));
  assert.equal(m.units, 5); assert.equal(m.n, 8);
  assert.ok(m.warnings.includes('unit_in_more_than_one_row_n_is_rows_not_units'));
});

test('units, nested data: 4 larvae in each of 6 cages, the cage is the unit', () => {
  // each cage is sampled at one time; its 4 larvae are not 4 independent values
  const cageTime = [0, 4, 8, 12, 16, 20], cageLevel = [4.2, 6.9, 8.8, 7.1, 3.6, 2.2], within = [-0.3, 0.1, 0.4, -0.2];
  const t = [], y = [], cage = [], larva = [];
  cageTime.forEach((ct, c) => within.forEach((d, l) => { t.push(ct); y.push(cageLevel[c] + d * (1 + c / 10)); cage.push('cage ' + (c + 1)); larva.push('c' + c + 'l' + l); }));
  // larvae passed as rows with the cage as the unit: 24 rows, 6 units, no test
  const pooled = clean(cosinor(t, y, { unit: cage }));
  assert.equal(pooled.n, 24); assert.equal(pooled.units, 6);
  assert.equal(pooled.p, null); assert.equal(pooled.F, null); assert.equal(pooled.limits, null);
  assert.ok(pooled.warnings.includes('unit_in_more_than_one_row_rows_not_independent_no_test_no_limits'));
  // the right analysis: one value for each cage (the caller's mean), n = 6, residual df 3
  const means = cageTime.map((_, c) => within.reduce((s, d) => s + cageLevel[c] + d * (1 + c / 10), 0) / 4);
  const right = clean(cosinor(cageTime, means, { unit: cageTime.map((_, c) => 'cage ' + (c + 1)) }));
  assert.equal(right.n, 6); assert.equal(right.units, 6); assert.equal(right.df2, 3); assert.ok(right.p > 0 && right.p < 1);
  assert.deepEqual(right.warnings.filter(w => w.startsWith('unit_')), []);
  // what silent pooling would have claimed: residual df 21 and a far smaller p. Tally only gives
  // that when the caller states that every larva is its own unit.
  const claimed = cosinor(t, y, { unit: larva });
  assert.equal(claimed.df2, 21); assert.ok(claimed.p < right.p / 100);
  // equal cage sizes: the estimates agree, only the test differs
  assert.ok(Math.abs(pooled.amplitude - right.amplitude) < 1e-12 && Math.abs(pooled.acrophase - right.acrophase) < 1e-10);

  // the same for emergence times: 3 times from each of 5 animals
  const animal = [], times = [];
  [9.5, 10.2, 8.8, 11.0, 9.9].forEach((centre, a) => [-0.4, 0, 0.5].forEach(d => { animal.push('animal ' + a); times.push(centre + d); }));
  const ray = clean(rayleigh(times, { unit: animal }));
  assert.equal(ray.n, 15); assert.equal(ray.units, 5); assert.equal(ray.z, null); assert.equal(ray.p, null);
  assert.ok(ray.warnings.includes('unit_in_more_than_one_row_rows_not_independent_no_test'));
  const perAnimal = [0, 1, 2, 3, 4].map(a => circularMean(times.slice(3 * a, 3 * a + 3), { weights: [1, 1, 1] }).mean);
  const ok = clean(rayleigh(perAnimal, { unit: [0, 1, 2, 3, 4].map(a => 'animal ' + a) }));
  assert.equal(ok.n, 5); assert.equal(ok.units, 5); assert.ok(ok.z > 0);
});

test('units: weights pooled over more than one unit are named', () => {
  const m = circularMean([1, 2, 3, 4], { weights: [3, 5, 2, 1], unit: ['a', 'a', 'b', 'b'] });
  assert.ok(m.warnings.includes('weights_from_more_than_one_unit_pooled')); assert.equal(m.units, 2);
  assert.deepEqual(circularMean([1, 2, 3, 4], { weights: [3, 5, 2, 1], unit: ['a', 'a', ' a', 'a '] }).warnings, []);
  assert.deepEqual(circularMean([1, 2, 3, 4], { weights: [3, 5, 2, 1] }).warnings, []);
});

test('review row 8: when a unit repeats, nothing that belongs to the test is returned: df1, df2 and r2 are null too', () => {
  const u = [1, '1', ' 1 ', 2, '2 ', 3, 4, 5, 6, 7, 8, 9];
  const c = clean(cosinor(T, Y, { unit: u })), full = cosinor(T, Y, { unit: U });
  assert.ok(c.warnings.includes('unit_in_more_than_one_row_rows_not_independent_no_test_no_limits'));
  // residual degrees of freedom count rows as if independent, and r2 reads as a result of the fit to independent rows
  assert.equal(c.df2, null, 'df2'); assert.equal(c.r2, null, 'r2'); assert.equal(c.df1, null, 'df1');
  assert.equal(c.F, null); assert.equal(c.p, null); assert.equal(c.sigma, null); assert.equal(c.limits, null);
  // what describes the rows is still there
  assert.equal(c.n, 12); assert.equal(c.units, 9); assert.equal(c.mesor, full.mesor); assert.equal(c.amplitude, full.amplitude); assert.equal(c.acrophase, full.acrophase);
  assert.equal(c.rss, full.rss); assert.equal(c.mss, full.mss);
  // and with one row for each unit they are given
  assert.equal(full.df1, 2); assert.equal(full.df2, 9); assert.ok(full.r2 > 0.9 && full.r2 < 1);
  // nested data: 4 larvae in each of 6 cages, the cage as the unit
  const t = [], y = [], cage = [];
  [0, 4, 8, 12, 16, 20].forEach((ct, k) => [-0.3, 0.1, 0.4, -0.2].forEach(d => { t.push(ct); y.push([4.2, 6.9, 8.8, 7.1, 3.6, 2.2][k] + d); cage.push('cage ' + k); }));
  const pooled = clean(cosinor(t, y, { unit: cage }));
  assert.equal(pooled.n, 24); assert.equal(pooled.units, 6); assert.equal(pooled.df2, null); assert.equal(pooled.r2, null);
});
