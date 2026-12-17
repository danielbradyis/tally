// distances.mjs (batch 5, row 17.9) against R (vegan 2.7.8 vegdist, cluster 2.1.8.3 daisy, stats::mahalanobis) and
// SciPy 1.18.1: tally/docs/jobs/batch5/refs-batch5.json, all five cases of item 17.9, to 1e-8 relative (absolute only
// where the reference is exactly 0). Where the tools differ (two empty rows, presence or absence: vegan NaN, SciPy 0) the result is
// null with a warning, the vegan answer. Mahalanobis refuses a covariance that is singular (as R does) and also one
// that is nearly singular (R refuses only an exactly singular one): both are asserted below.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load, jaccardBinary, jaccardAbundance } from '../distances.mjs';

const REFS = JSON.parse(readFileSync(new URL('../../../docs/jobs/batch5/refs-batch5.json', import.meta.url), 'utf8')).cases.filter(c => c.item === '17.9');
const ref = id => REFS.find(c => c.id === id);
const D = await load();
const TOL = 1e-8;
let worst = 0;
const close = (got, want, what) => {
  if (want === null) { assert.equal(got, null, what + ': want null, got ' + got); return; }
  assert.equal(typeof got, 'number', what + ': got ' + got);
  const d = want === 0 ? Math.abs(got) : Math.abs(got - want) / Math.abs(want);   // true relative error, also below 1 (review 1, row 13); absolute only when the reference is exactly 0
  worst = Math.max(worst, d);
  assert.ok(d <= TOL, `${what}: got ${got}, want ${want}`);
};
const closeAll = (got, want, what) => {
  assert.equal(got.length, want.length, what + ': length');
  want.forEach((w, i) => (Array.isArray(w) ? closeAll(got[i], w, `${what}[${i}]`) : close(got[i], w, `${what}[${i}]`)));
};
const noNaN = r => assert.ok(!/NaN|Infinity/.test(JSON.stringify(r, (k, v) => (typeof v === 'number' && !Number.isFinite(v) ? String(v) : v))), 'NaN or Infinity in the result');
const symmetric = (M, lo, hi) => {
  for (let i = 0; i < M.length; i++) {
    assert.equal(M[i][i], 0, 'diagonal ' + i);
    for (let j = 0; j < i; j++) {
      assert.equal(M[i][j], M[j][i], `symmetric ${i},${j}`);
      if (M[i][j] !== null) assert.ok(M[i][j] >= lo && M[i][j] <= hi, `range ${i},${j}: ${M[i][j]}`);
    }
  }
};
const gowerInput = c => ({ columns: { x: c.inputs.x, y: c.inputs.y, grade: c.inputs.grade, colour: c.inputs.colour },
  types: { x: 'numeric', y: 'numeric', grade: 'ordered', colour: 'nominal' }, levels: { grade: c.inputs.grade_levels } });

test('the reference file has the five cases of item 17.9', () => {
  assert.deepEqual(REFS.map(c => c.id), ['17.9.jaccard', '17.9.gower', '17.9.gower.constant', '17.9.mahalanobis', '17.9.mahalanobis.singular']);
});

// ---------------------------------------------------------------- reference cases
test('17.9.jaccard: presence or absence, every pair; two empty rows give null with a warning (vegan), not 0 (SciPy)', () => {
  const c = ref('17.9.jaccard'), r = D.jaccard({ matrix: c.inputs.matrix, names: c.inputs.rows });
  assert.equal(r.ok, true); noNaN(r);
  assert.equal(r.form, 'presence_absence'); assert.equal(r.formula, '1_minus_shared_over_present_in_either'); assert.equal(r.n, 6);
  closeAll(r.distances, c.expect.binary, 'binary');
  assert.deepEqual(r.undefinedPairs, [['r2', 'r5']]); assert.deepEqual(r.warnings, ['two_empty_rows_distance_not_defined']);
  // SciPy agrees everywhere except the pair of empty rows
  c.python.binary.forEach((row, i) => row.forEach((w, j) => { if (!(i !== j && c.expect.binary[i][j] === null)) close(r.distances[i][j], w, `scipy binary ${i},${j}`); }));
});
test('17.9.jaccard: abundance form (1 - sum of the smaller over sum of the larger), every pair, R and SciPy', () => {
  const c = ref('17.9.jaccard'), r = D.jaccard({ matrix: c.inputs.matrix, names: c.inputs.rows }, { form: 'abundance' });
  assert.equal(r.ok, true); noNaN(r);
  assert.equal(r.form, 'abundance'); assert.equal(r.formula, '1_minus_sum_of_smaller_over_sum_of_larger');
  closeAll(r.distances, c.expect.abundance, 'abundance'); closeAll(r.distances, c.python.abundance, 'abundance python');
  assert.deepEqual(r.undefinedPairs, [['r2', 'r5']]); assert.deepEqual(r.warnings, ['two_empty_rows_distance_not_defined']);
});
test('17.9.gower: two numeric columns (one value missing), an ordered and a nominal column, every pair', () => {
  const c = ref('17.9.gower'), r = D.gower(gowerInput(c));
  assert.equal(r.ok, true); noNaN(r);
  closeAll(r.distances, c.expect.dist, 'gower'); closeAll(r.distances, c.python.dist, 'gower python');
  assert.deepEqual(r.columns.map(q => q.type), ['numeric', 'numeric', 'ordered', 'nominal']);
  close(r.columns[0].range, c.expect.column_ranges.x, 'range x'); close(r.columns[1].range, c.expect.column_ranges.y, 'range y');
  assert.equal(r.columns[2].range, 2); assert.equal(r.columns[0].missing, 1);
  assert.deepEqual(r.warnings, []); assert.equal(r.conventions.missing, 'mean_over_the_columns_both_rows_have');
});
test('17.9.gower: the column types are found without being given (levels given means ordered)', () => {
  const c = ref('17.9.gower'), g = gowerInput(c), r = D.gower({ columns: g.columns, levels: g.levels });
  assert.deepEqual(r.columns.map(q => q.type), ['numeric', 'numeric', 'ordered', 'nominal']);
  closeAll(r.distances, c.expect.dist, 'gower, types found');
});
test('17.9.gower.constant: a column with one value gives 0 for every pair, with a warning', () => {
  const c = ref('17.9.gower.constant'), r = D.gower({ columns: { z: c.inputs.z } });
  assert.equal(r.ok, true); noNaN(r);
  closeAll(r.distances, c.expect.dist, 'gower constant');
  assert.deepEqual(r.warnings, ['column_has_one_value_adds_nothing']); assert.deepEqual(r.constantColumns, ['z']);
});
test('17.9.mahalanobis: centre, distance and squared distance of every row, and between two given points', () => {
  const c = ref('17.9.mahalanobis'), e = c.expect, r = D.mahalanobis({ matrix: c.inputs.matrix }, { from: c.inputs.point_p, to: c.inputs.point_q });
  assert.equal(r.ok, true); noNaN(r);
  assert.equal(r.covariance, 'of_the_rows_divisor_n_minus_1'); assert.equal(r.centreRule, 'column_means'); assert.equal(r.n, 8);
  closeAll(r.centre, e.centroid, 'centroid'); closeAll(r.squaredDistance, e.squared_from_centroid, 'squared');
  closeAll(r.distance, e.distance_from_centroid, 'distance');
  close(r.pair.squaredDistance, e.squared_p_q, 'squared p q'); close(r.pair.distance, e.distance_p_q, 'distance p q');
  closeAll(r.centre, c.python.centroid, 'centroid python'); closeAll(r.squaredDistance, c.python.squared_from_centroid, 'squared python');
  closeAll(r.distance, c.python.distance_from_centroid, 'distance python');
  close(r.pair.squaredDistance, c.python.squared_p_q, 'squared p q python'); close(r.pair.distance, c.python.distance_p_q, 'distance p q python');
  assert.deepEqual(r.warnings, []);
});
test('17.9.mahalanobis: a covariance that is given (the reference covariance, then the identity)', () => {
  const c = ref('17.9.mahalanobis'), e = c.expect;
  const a = D.mahalanobis({ matrix: c.inputs.matrix }, { cov: c.inputs.cov });
  assert.equal(a.ok, true); assert.equal(a.covariance, 'given'); closeAll(a.squaredDistance, e.squared_from_centroid, 'squared, covariance given');
  const I = [[1, 0, 0], [0, 1, 0], [0, 0, 1]], b = D.mahalanobis({ matrix: c.inputs.matrix }, { cov: I });
  assert.equal(b.ok, true); noNaN(b); closeAll(b.squaredDistance, e.cov_given_squared_from_centroid_identity, 'squared, identity');
  // no table at all: two points and a covariance
  const p = D.mahalanobis(null, { cov: c.inputs.cov, from: c.inputs.point_p, to: c.inputs.point_q });
  assert.equal(p.ok, true); assert.equal(p.n, 0); close(p.pair.squaredDistance, e.squared_p_q, 'two points, covariance given');
});
test('17.9.mahalanobis.singular: a column that is twice another is refused, as R refuses', () => {
  const c = ref('17.9.mahalanobis.singular'), r = D.mahalanobis({ matrix: c.inputs.matrix });
  assert.ok(/singular/.test(c.expect.error));
  assert.equal(r.ok, false); assert.equal(r.analysis, 'mahalanobis'); assert.equal(r.reason, 'covariance_singular'); noNaN(r);
});
test('a nearly singular covariance is refused too (R would return numbers here; Tally does not trust them)', () => {
  const c = ref('17.9.mahalanobis.singular');
  const near = c.inputs.matrix.map((r, i) => [r[0], r[1], r[2] + (i % 2 ? 1e-9 : -1e-9)]);
  const r = D.mahalanobis({ matrix: near });
  assert.equal(r.ok, false); assert.equal(r.reason, 'covariance_singular'); assert.equal(r.rule, 'refused_when_singular_or_nearly_singular');
  const given = D.mahalanobis(null, { cov: [[1, 2], [2, 4]], from: [0, 0], to: [1, 1] });
  assert.equal(given.ok, false); assert.equal(given.reason, 'covariance_singular');
});
test('largest difference from the reference (item 17.9)', t => { t.diagnostic('max relative difference 17.9: ' + worst.toExponential(2)); assert.ok(worst <= TOL); });

// ---------------------------------------------------------------- rules that always hold
test('Jaccard and Gower: symmetric, zero diagonal, between 0 and 1', () => {
  const j = ref('17.9.jaccard');
  symmetric(D.jaccard(j.inputs.matrix).distances, 0, 1); symmetric(D.jaccard(j.inputs.matrix, { form: 'abundance' }).distances, 0, 1);
  symmetric(D.gower(gowerInput(ref('17.9.gower'))).distances, 0, 1);
});
test('Jaccard: identical rows are 0 apart, rows that share nothing are 1 apart; the abundance form on 0 and 1 data is the presence form', () => {
  assert.equal(jaccardBinary([3, 0, 1], [1, 0, 9]), 0); assert.equal(jaccardAbundance([3, 0, 1], [3, 0, 1]), 0);
  assert.equal(jaccardBinary([3, 0, 0], [0, 2, 0]), 1); assert.equal(jaccardAbundance([3, 0, 0], [0, 2, 0]), 1);
  assert.equal(jaccardBinary([0, 0], [0, 0]), null); assert.equal(jaccardAbundance([0, 0], [0, 0]), null);
  const B = [[1, 0, 1, 1, 0], [0, 0, 1, 1, 1], [1, 1, 0, 0, 0], [1, 0, 1, 1, 0]];
  assert.deepEqual(D.jaccard(B).distances, D.jaccard(B, { form: 'abundance' }).distances);
  // abundance Jaccard = 2B / (1 + B), B the Bray-Curtis distance
  const a = [3, 4, 0, 0, 2, 1], b = [1, 0, 0, 5, 0, 0];
  const bc = a.reduce((s, v, k) => s + Math.abs(v - b[k]), 0) / a.reduce((s, v, k) => s + v + b[k], 0);
  assert.ok(Math.abs(jaccardAbundance(a, b) - 2 * bc / (1 + bc)) < 1e-14);
  // the abundance form does not change when both rows are multiplied by the same number
  assert.ok(Math.abs(jaccardAbundance(a.map(v => 7 * v), b.map(v => 7 * v)) - jaccardAbundance(a, b)) < 1e-14);
});
test('Jaccard obeys the triangle rule on the reference rows (both forms)', () => {
  const X = ref('17.9.jaccard').inputs.matrix.filter(r => r.some(v => v > 0));
  for (const form of ['presence_absence', 'abundance']) {
    const M = D.jaccard(X, { form }).distances;
    for (let i = 0; i < M.length; i++) for (let j = 0; j < M.length; j++) for (let k = 0; k < M.length; k++) assert.ok(M[i][j] <= M[i][k] + M[k][j] + 1e-12, `${form} ${i} ${j} ${k}`);
  }
});
test('Gower does not change when a numeric column changes its unit or the rows change order', () => {
  const c = ref('17.9.gower'), g = gowerInput(c), base = D.gower(g).distances;
  const g2 = { ...g, columns: { ...g.columns, x: g.columns.x.map(v => (v === null ? null : 1000 * v + 5)), y: g.columns.y.map(v => v / 3) } };
  D.gower(g2).distances.forEach((row, i) => row.forEach((v, j) => assert.ok(Math.abs(v - base[i][j]) < 1e-12, `${i},${j}`)));
  const ord = [7, 3, 0, 5, 1, 6, 2, 4], g3 = { ...g, columns: Object.fromEntries(Object.entries(g.columns).map(([k, v]) => [k, ord.map(i => v[i])])) };
  D.gower(g3).distances.forEach((row, a) => row.forEach((v, b) => assert.ok(Math.abs(v - base[ord[a]][ord[b]]) < 1e-12)));
});
test('Gower on one numeric column is |difference| / range; on one nominal column it is 0 or 1', () => {
  const r = D.gower({ columns: { v: [1, 3, 5, 11] } }).distances;
  assert.ok(Math.abs(r[0][1] - 0.2) < 1e-15 && Math.abs(r[0][3] - 1) < 1e-15 && Math.abs(r[1][2] - 0.2) < 1e-15);
  assert.deepEqual(D.gower({ columns: { c: ['a', 'b', 'a'] } }).distances, [[0, 1, 0], [1, 0, 1], [0, 1, 0]]);
});
test('Mahalanobis does not change when a column changes its unit or is shifted; the squared distances sum to (n - 1) p', () => {
  const c = ref('17.9.mahalanobis'), X = c.inputs.matrix, base = D.mahalanobis(X, { from: c.inputs.point_p, to: c.inputs.point_q });
  const f = r => [1000 * r[0] - 7, r[1] / 37, r[2] + 4], other = D.mahalanobis(X.map(f), { from: f(c.inputs.point_p), to: f(c.inputs.point_q) });
  base.squaredDistance.forEach((v, i) => assert.ok(Math.abs(other.squaredDistance[i] - v) < 1e-9 * Math.max(1, v), 'row ' + i));
  assert.ok(Math.abs(other.pair.squaredDistance - base.pair.squaredDistance) < 1e-9 * base.pair.squaredDistance);
  assert.ok(Math.abs(base.squaredDistance.reduce((a, b) => a + b, 0) - 7 * 3) < 1e-9);
  base.distance.forEach((d, i) => assert.ok(Math.abs(d * d - base.squaredDistance[i]) < 1e-12));
  // the two-point distance is symmetric, and 0 from a point to itself
  const back = D.mahalanobis(X, { from: c.inputs.point_q, to: c.inputs.point_p });
  assert.ok(Math.abs(back.pair.distance - base.pair.distance) < 1e-12);
  assert.equal(D.mahalanobis(X, { from: [1, 2, 3], to: [1, 2, 3] }).pair.distance, 0);
});
test('Mahalanobis with the identity covariance is the straight-line distance; a given centre is used', () => {
  const r = D.mahalanobis([[3, 4], [0, 0], [6, 8]], { cov: [[1, 0], [0, 1]], center: [0, 0] });
  assert.equal(r.centreRule, 'given'); r.distance.forEach((d, i) => assert.ok(Math.abs(d - [5, 0, 10][i]) < 1e-12));
});

// ---------------------------------------------------------------- awkward input: a defined answer or a named reason
test('missing values: Gower uses the columns both rows have; a pair with none in common is null with a warning', () => {
  const r = D.gower({ columns: { a: [1, null, 3, 5], b: [null, 'x', 'y', ''], c: [NaN, undefined, 2, 4] }, names: ['p', 'q', 'r', 's'] });
  assert.equal(r.ok, true); noNaN(r);
  assert.equal(r.distances[0][1], null); assert.equal(r.distances[1][3], null); assert.deepEqual(r.undefinedPairs, [['p', 'q'], ['q', 's']]);
  assert.deepEqual(r.warnings, ['rows_share_no_column_distance_not_defined']);
  assert.ok(Math.abs(r.distances[0][2] - 0.5) < 1e-15);            // column a only: |1 - 3| / 4
  assert.equal(r.distances[1][2], 1);                              // column b only: x against y
  assert.ok(Math.abs(r.distances[2][3] - 0.75) < 1e-15);           // a 0.5 and c 1; b is missing for row s
  assert.deepEqual(r.columns.map(q => q.missing), [1, 2, 2]);
});
test('ties and a single value: all rows equal gives all zeros; a single nominal value is named as adding nothing', () => {
  const j = D.jaccard([[1, 2, 0], [1, 2, 0], [1, 2, 0]]); assert.deepEqual(j.distances, [[0, 0, 0], [0, 0, 0], [0, 0, 0]]); assert.deepEqual(j.warnings, []);
  const g = D.gower({ columns: { c: ['a', 'a', 'a'], v: [1, 2, 3] } }); assert.deepEqual(g.constantColumns, ['c']); assert.deepEqual(g.warnings, ['column_has_one_value_adds_nothing']);
  assert.ok(Math.abs(g.distances[0][2] - 0.5) < 1e-15);
  const m = D.mahalanobis([[1, 2], [1, 2], [1, 2], [1, 2]]); assert.equal(m.ok, false); assert.equal(m.reason, 'covariance_singular');
});
test('refusals carry a reason', () => {
  const why = (f, ...a) => { const r = D[f](...a); assert.equal(r.ok, false, f + ' ' + JSON.stringify(a)); assert.equal(r.analysis, f); noNaN(r); return r.reason; };
  for (const f of ['jaccard', 'mahalanobis']) {
    assert.equal(why(f, 'abc'), 'matrix_missing'); assert.equal(why(f, {}), 'matrix_missing');
    assert.equal(why(f, [[1, 2]]), 'fewer_than_2_rows'); assert.equal(why(f, [[1, 2], 3]), 'row_not_a_list');
    assert.equal(why(f, [[1, 2], [1]]), 'rows_differ_in_length'); assert.equal(why(f, [[], []]), 'no_columns');
    assert.equal(why(f, [[1, null], [1, 2]]), 'missing_values'); assert.equal(why(f, [[1, NaN], [1, 2]]), 'missing_values');
    assert.equal(why(f, [[1, 'x'], [1, 2]]), 'values_not_numbers'); assert.equal(why(f, [[1, Infinity], [1, 2]]), 'values_not_numbers');
    assert.equal(why(f, { matrix: [[1, 2], [3, 4]], names: ['a'] }), 'names_length_differs');
  }
  assert.equal(why('jaccard', null), 'matrix_missing'); assert.equal(why('jaccard', [[1, -2], [1, 2]]), 'negative_value');
  assert.equal(why('jaccard', [[1, 2], [1, 2]], { form: 'binary' }), 'bad_form');
  assert.equal(why('gower', null), 'columns_missing'); assert.equal(why('gower', [[1, 2]]), 'columns_missing'); assert.equal(why('gower', { columns: {} }), 'columns_missing');
  assert.equal(why('gower', { columns: { a: 5 } }), 'columns_missing'); assert.equal(why('gower', { columns: { a: [1, 2], b: [1] } }), 'columns_differ_in_length');
  assert.equal(why('gower', { columns: { a: [1] } }), 'fewer_than_2_rows'); assert.equal(why('gower', { columns: { a: [1, 2] }, types: { a: 'ratio' } }), 'bad_type');
  assert.equal(why('gower', { columns: { a: ['lo', 'hi'] }, types: { a: 'ordered' } }), 'levels_missing');
  assert.equal(why('gower', { columns: { a: ['lo', 'mid'] }, levels: { a: ['lo', 'hi'] } }), 'value_not_in_levels');
  assert.equal(why('gower', { columns: { a: [1, 'x'] }, types: { a: 'numeric' } }), 'column_not_numeric');
  assert.equal(why('gower', { columns: { a: [1, Infinity] } }), 'column_not_numeric');
  assert.equal(why('gower', { columns: { a: [1, 2] }, names: ['only one'] }), 'names_length_differs');
  const X = [[1, 2], [2, 1], [3, 5], [4, 3]];
  assert.equal(why('mahalanobis', null), 'matrix_missing');
  assert.equal(why('mahalanobis', [[1, 2, 3], [2, 1, 5], [3, 5, 1]]), 'covariance_singular');   // fewer rows than columns plus one
  assert.equal(why('mahalanobis', X, { center: [1] }), 'bad_center'); assert.equal(why('mahalanobis', X, { center: [1, NaN] }), 'bad_center');
  assert.equal(why('mahalanobis', X, { cov: [[1, 0]] }), 'bad_cov'); assert.equal(why('mahalanobis', X, { cov: [[1, 0.5], [0.2, 1]] }), 'bad_cov');
  assert.equal(why('mahalanobis', X, { cov: [[1, 0, 0], [0, 1, 0], [0, 0, 1]] }), 'bad_cov');
  assert.equal(why('mahalanobis', X, { cov: [[1, 0], [0, -1]] }), 'covariance_singular');
  assert.equal(why('mahalanobis', X, { from: [1, 2] }), 'bad_point'); assert.equal(why('mahalanobis', X, { from: [1, 2], to: [1] }), 'bad_point');
  assert.equal(why('mahalanobis', null, { cov: [[1, 0], [0, 1]] }), 'nothing_to_measure');
});

// ---------------------------------------------------------------- review 1, row 12: extreme magnitudes
test('review 1 row 12: values near the largest number: a defined answer or a named refusal, never NaN and never a throw', () => {
  const g = D.gower({ columns: { a: [-1e308, 1e308, 0] } }); noNaN(g);
  assert.equal(g.ok, false); assert.equal(g.reason, 'column_range_too_large'); assert.equal(g.column, 'a');
  const ok = D.gower({ columns: { a: [-8e307, 8e307, 0] } }); noNaN(ok); assert.equal(ok.ok, true); assert.ok(Math.abs(ok.distances[0][2] - 0.5) < 1e-15);
  // abundance Jaccard does not depend on the unit: the same answer at 1e307 as at 1
  const X = [[3, 0, 1, 2], [3, 4, 0, 1], [1, 0, 0, 5]], big = D.jaccard(X.map(r => r.map(v => v * 1e307)), { form: 'abundance' }), plain = D.jaccard(X, { form: 'abundance' }); noNaN(big);
  big.distances.forEach((row, i) => row.forEach((v, j) => assert.ok(Math.abs(v - plain.distances[i][j]) < 1e-12, `${i},${j}: ${v}`)));
  const M = [[1, 2], [2, 1], [9, 9], [8, 9.5], [3, 5]];
  let r; assert.doesNotThrow(() => { r = D.mahalanobis(M.map(q => q.map(v => v * 1e200))); }); noNaN(r); assert.equal(r.ok, false); assert.equal(r.reason, 'values_too_large');
  assert.doesNotThrow(() => { r = D.mahalanobis(M.map(q => q.map(v => v * 1e-200))); }); noNaN(r); assert.equal(r.ok, false); assert.equal(r.reason, 'values_too_small');
  assert.doesNotThrow(() => { r = D.mahalanobis(M, { cov: [[1e200, 0], [0, 1e200]] }); }); noNaN(r); assert.equal(r.ok, false); assert.equal(r.reason, 'values_too_large');
  assert.equal(D.mahalanobis(M.map(q => q.map(v => v * 1e100))).ok, true);
});
