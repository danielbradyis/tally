// Omega hierarchical (STATS-LIST 15.1): rules that must always hold, and bad input. Closed forms only; the
// reference numbers are in omegah.test.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load } from '../../distributions/module/tally_dist.mjs';
import { createRng } from '../../resampling/rng.mjs';
import { createOmegaHierarchical, schmidLeiman } from '../omegah.mjs';
import { createReliability } from '../reliability.mjs';
import { data as dataE, noBadNumbers, refused } from './helpers.mjs';
import { THURSTONE, exactRows } from './exact.mjs';

const data = JSON.parse(readFileSync(new URL('../../../docs/jobs/partly-b3-psychometrics/data-omega.json', import.meta.url), 'utf8'));
const O = createOmegaHierarchical(), R = createReliability({ dist: await load() });
const A = 'omega_hierarchical';
const near = (got, want, tol, label) => assert.ok(typeof got === 'number' && Number.isFinite(got) && Math.abs(got - want) <= tol, `${label}: got ${got}, expected ${want}`);
const sum = a => a.reduce((s, v) => s + v, 0);
// correlation (or covariance) matrix of a higher-order model: pattern P, factor correlations Phi, uniquenesses to fill the diagonal
const implied = (P, Phi) => P.map((a, i) => P.map((b, j) => (i === j ? 1 : sum(a.map((x, q) => x * sum(b.map((y, w) => Phi[q][w] * y)))))));
const P3 = [[0.8, 0, 0], [0.7, 0, 0], [0.6, 0, 0], [0, 0.8, 0], [0, 0.7, 0], [0, 0.6, 0], [0, 0, 0.8], [0, 0, 0.7], [0, 0, 0.6]];

test('omega hierarchical <= omega total, both in (0, 1], on every scale and both ways of dividing', () => {
  const runs = [O.fromCorrelation(THURSTONE), O.fromCorrelation(THURSTONE, { factors: 2 }), O.omegaHierarchical(data.three.rows), O.omegaHierarchical(data.four.rows, { factors: 4 }),
    O.omegaHierarchical(data.four.rows, { factors: 3 }), O.omegaHierarchical(data.two.rows, { factors: 2 }), O.omegaHierarchical(dataE.binary.rows, { factors: 2 })];
  // and 40 random tables with three blocks of related items: whatever comes back, the order holds
  const rng = createRng(77);
  let ok = 0;
  for (let s = 0; s < 40; s++) {
    const n = 40 + rng.below(100), rows = Array.from({ length: n }, () => { const g = rng.uniform(), f = [rng.uniform(), rng.uniform(), rng.uniform()]; return Array.from({ length: 9 }, (_, j) => (0.6 + 0.2 * (s % 5)) * g + 1.2 * f[Math.floor(j / 3)] + rng.uniform()); });
    const r = O.omegaHierarchical(rows); noBadNumbers(r);
    if (r.ok) { ok++; runs.push(r); } else assert.equal(typeof r.reason, 'string');
  }
  assert.ok(ok >= 20, 'random tables analysed: ' + ok);
  for (const r of runs) {
    assert.equal(r.ok, true); noBadNumbers(r);
    for (const [h, t] of [[r.omegaHierarchical, r.omegaTotal], [r.omegaHierarchicalStandardized, r.omegaTotalStandardized]]) {
      if (h === undefined) continue;
      assert.ok(h >= 0 && h <= t && t <= 1, `omega_h ${h}, omega_t ${t}`);
    }
    // the general and group loadings keep each item's communality: c^2 + sum f^2 = diag(L Phi L')
    r.generalLoadings.forEach((c, i) => {
      const L = r.firstOrder.loadings[i], Phi = r.firstOrder.factorCorrelations, m = r.factors;
      let h = 0; for (let a = 0; a < m; a++) for (let b = 0; b < m; b++) h += L[a] * Phi[a][b] * L[b];
      if (m <= 3 && !r.warnings.includes('second_order_uniqueness_at_lower_bound')) near(c * c + sum(r.groupLoadings[i].map(v => v * v)), h, 1e-6, 'communality ' + i);
    });
  }
});

test('one general factor and no group factors: omega hierarchical = omega total = the one-factor omega', () => {
  for (const rows of [data.one.rows, data.three.rows, dataE.continuous.rows]) {
    const r = O.omegaHierarchical(rows, { factors: 1 }), one = R.omega(rows);
    assert.equal(r.ok, true); assert.equal(one.ok, true); noBadNumbers(r);
    assert.equal(r.omegaHierarchical, r.omegaTotal); assert.equal(r.omegaHierarchicalStandardized, r.omegaTotalStandardized);
    near(r.omegaHierarchical, one.omega, 1e-12, 'raw'); near(r.omegaHierarchicalStandardized, one.omegaStandardized, 1e-12, 'standardised');
    assert.deepEqual(r.groupLoadings, rows[0].map(() => [])); assert.deepEqual(r.secondOrderLoadings, [1]); assert.equal(r.explainedCommonVariance, 1);
    assert.ok(r.warnings.includes('no_group_factors_omega_hierarchical_equals_omega_total'));
  }
  // group factors asked for where the data hold one factor only: the group loadings found are negligible or the analysis is refused
  const l = [0.8, 0.7, 0.6, 0.75, 0.5, 0.65, 0.7, 0.6, 0.55], C = l.map((a, i) => l.map((b, j) => (i === j ? 1 : a * b)));
  const r = O.fromCorrelation(C, { factors: 3 });
  assert.equal(r.ok, false); assert.equal(typeof r.reason, 'string');
});

test('a higher-order model that holds exactly is taken apart exactly (three and four group factors, own scale)', () => {
  const g3 = [0.8, 0.6, 0.7], Phi3 = g3.map((a, i) => g3.map((b, j) => (i === j ? 1 : a * b))), C = implied(P3, Phi3);
  const r = O.fromCorrelation(C);
  assert.equal(r.ok, true, JSON.stringify(r).slice(0, 200));
  const c = P3.map(row => sum(row.map((v, k) => v * g3[k]))), V = sum(C.map(sum));
  near(r.omegaHierarchicalStandardized, sum(c) ** 2 / V, 1e-7, 'omega_h'); near(r.observed.omegaHierarchicalStandardized, sum(c) ** 2 / V, 1e-7, 'observed omega_h');
  const u = C.map((row, i) => 1 - sum(P3[i].map((a, q) => a * sum(P3[i].map((b, w) => Phi3[q][w] * b)))));
  near(r.omegaTotalStandardized, 1 - sum(u) / V, 1e-7, 'omega_t');
  c.forEach((v, i) => near(r.generalLoadings[i], v, 1e-6, 'general ' + i));
  // the same model with unequal item spreads, from rows: the coefficients of the weighted sum
  const sd = [2, 1, 3, 0.5, 1.5, 1, 4, 0.7, 1.2], S = C.map((row, i) => row.map((v, j) => v * sd[i] * sd[j]));
  const q = O.omegaHierarchical(exactRows(S, 120, 9));
  assert.equal(q.ok, true); noBadNumbers(q);
  const VS = sum(S.map(sum));
  near(q.omegaHierarchical, sum(c.map((v, i) => v * sd[i])) ** 2 / VS, 1e-7, 'raw omega_h'); near(q.omegaTotal, 1 - sum(u.map((v, i) => v * sd[i] ** 2)) / VS, 1e-7, 'raw omega_t');
  near(q.omegaHierarchicalStandardized, r.omegaHierarchicalStandardized, 1e-7, 'standardised from rows');
  // four group factors: the general factor is fitted by maximum likelihood and still found exactly
  const g4 = [0.8, 0.6, 0.7, 0.5], Phi4 = g4.map((a, i) => g4.map((b, j) => (i === j ? 1 : a * b)));
  const P4 = Array.from({ length: 12 }, (_, i) => [0, 1, 2, 3].map(k => (k === Math.floor(i / 3) ? 0.8 - 0.1 * (i % 3) : 0))), C4 = implied(P4, Phi4);
  const r4 = O.fromCorrelation(C4, { factors: 4 });
  assert.equal(r4.ok, true, JSON.stringify(r4).slice(0, 200));
  near(r4.omegaHierarchicalStandardized, sum(P4.map(row => sum(row.map((v, k) => v * g4[k])))) ** 2 / sum(C4.map(sum)), 1e-6, 'omega_h, four factors');
});

test('the order of the items, a change of an item\'s unit, and rows with a missing answer', () => {
  const rows = data.three.rows, a = O.omegaHierarchical(rows), order = [4, 0, 8, 2, 6, 1, 7, 3, 5];
  const b = O.omegaHierarchical(rows.map(r => order.map(j => r[j])));
  near(b.omegaHierarchical, a.omegaHierarchical, 1e-6, 'permuted omega_h'); near(b.omegaTotal, a.omegaTotal, 1e-6, 'permuted omega_t');
  order.forEach((j, i) => near(b.generalLoadings[i], a.generalLoadings[j], 1e-6, 'permuted general loading'));
  const c = O.omegaHierarchical(rows.map(r => r.map((v, j) => (j === 2 ? 100 * v - 7 : v))));
  near(c.omegaHierarchicalStandardized, a.omegaHierarchicalStandardized, 1e-8, 'rescaled, standardised'); assert.ok(Math.abs(c.omegaHierarchical - a.omegaHierarchical) > 0.01);
  const d = O.omegaHierarchical([...rows, [1, null, 3, 4, 5, 6, 7, 8, 9], [NaN, 2, 3, 4, 5, 6, 7, 8, 9]]);
  assert.equal(d.rowsDropped, 2); assert.equal(d.n, rows.length); assert.equal(d.omegaHierarchical, a.omegaHierarchical);
  // a reverse-keyed item given as collected and declared comes to the same as the item turned by hand
  const lik = dataE.likert, turned = lik.rows.map(r => r.map((v, j) => (v !== null && lik.reverse.includes(j) ? 6 - v : v)));
  const e1 = O.omegaHierarchical(lik.rows, { factors: 1, reverse: lik.reverse, scaleMin: 1, scaleMax: 5 }), e2 = O.omegaHierarchical(turned, { factors: 1 });
  assert.equal(e1.ok, true); assert.equal(e1.omegaHierarchical, e2.omegaHierarchical); assert.equal(e1.rowsDropped, 7);
  // very large and very small units do not overflow
  for (const f of [1e150, 1e-150]) { const z = O.omegaHierarchical(rows.map(r => r.map(v => v * f))); assert.equal(z.ok, true); noBadNumbers(z); near(z.omegaHierarchical, a.omegaHierarchical, 1e-7, 'scaled by ' + f); }
});

test('respondents are the units: several rows for one respondent are refused, one row each is counted', () => {
  const rows = data.three.rows, unit = rows.map((_, i) => 'r' + i);
  assert.equal(O.omegaHierarchical(rows, { unit }).units, rows.length);
  // nested data: each larva measured twice inside its cage is two rows of one unit, not two respondents
  const twice = rows.slice(0, 60).flatMap(r => [r, r.map(v => v + 0.01)]), cage = twice.map((_, i) => 'larva' + Math.floor(i / 2));
  const r = O.omegaHierarchical(twice, { unit: cage });
  refused(r, A, 'several_rows_per_unit_rows_are_not_independent'); assert.equal(r.units, 60); assert.equal(r.rows, 120);
});

test('no general factor: uncorrelated or negatively correlated group factors are refused, never given a made-up loading', () => {
  // found 26 Nov 2026 while building: with uncorrelated factors the one-factor fit of the identity matrix returned
  // one arbitrary loading (0.41, 0, 0) and an omega hierarchical of 0.04
  const I3 = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  assert.equal(schmidLeiman(P3, I3).error, 'factors_not_positively_correlated_no_general_factor');
  refused(O.fromCorrelation(implied(P3, I3)), A, 'factors_not_positively_correlated_no_general_factor');
  refused(O.fromCorrelation(implied(P3, [[1, -0.3, -0.2], [-0.3, 1, -0.25], [-0.2, -0.25, 1]])), A, 'factors_not_positively_correlated_no_general_factor');
  const P2 = [[0.8, 0], [0.7, 0], [0.6, 0], [0.5, 0], [0, 0.8], [0, 0.7], [0, 0.6], [0, 0.5]];
  refused(O.fromCorrelation(implied(P2, [[1, 0], [0, 1]]), { factors: 2 }), A, 'factors_not_positively_correlated_no_general_factor');
  refused(O.fromCorrelation(implied(P2, [[1, -0.3], [-0.3, 1]]), { factors: 2 }), A, 'factors_not_positively_correlated_no_general_factor');
  // only two of three group factors are related: their one correlation cannot fix a general factor
  const r = schmidLeiman(P3, [[1, 0.5, 0], [0.5, 1, 0], [0, 0, 1]]);
  assert.equal(r.error, 'general_factor_not_identified');
  refused(O.fromCorrelation(implied(P3, [[1, 0.5, 0], [0.5, 1, 0], [0, 0, 1]])), A, 'general_factor_not_identified');
  // two group factors: both general loadings are the square root of the factor correlation, and it is said
  const two = O.fromCorrelation(implied(P2, [[1, 0.49], [0.49, 1]]), { factors: 2 });
  assert.equal(two.ok, true); two.secondOrderLoadings.forEach(v => near(v, 0.7, 1e-6, 'second-order')); assert.ok(two.warnings.includes('two_group_factors_general_loadings_set_equal'));
});

test('bad input is refused with a reason, never an error thrown or a NaN', () => {
  const rows = data.three.rows, T = THURSTONE;
  // fewer than three items per group factor: by count, and in the solution found
  refused(O.omegaHierarchical(data.one.rows), A, 'fewer_than_three_items_per_group_factor');
  refused(O.omegaHierarchical(rows.map(r => r.slice(0, 8))), A, 'fewer_than_three_items_per_group_factor');
  refused(O.fromCorrelation(T, { factors: 4 }), A, 'fewer_than_three_items_per_group_factor');
  const found = O.omegaHierarchical(data.one.rows, { factors: 2 });
  refused(found, A, 'fewer_than_three_items_per_group_factor'); assert.ok(found.itemsPerGroupFactor.some(c => c < 3));
  refused(O.omegaHierarchical(data.four.rows, { factors: 5 }), A, 'fewer_than_three_items_per_group_factor');
  // singular matrices
  refused(O.omegaHierarchical(rows.map(r => r.map((v, j) => (j === 8 ? 2 * r[0] + 1 : v)))), A, 'correlation_matrix_singular');
  refused(O.omegaHierarchical(rows.map(r => r.map((v, j) => (j === 8 ? r[0] + r[1] + r[2] : v)))), A, 'correlation_matrix_singular');
  refused(O.fromCorrelation(T.map((row, i) => row.map((v, j) => (i === 8 ? T[0][j] : j === 8 ? T[i][0] : v)).map((v, j) => (i === 8 && j === 8 ? 1 : v)))), A, 'correlation_matrix_singular');
  refused(O.omegaHierarchical(rows.map(r => r.map((v, j) => (j === 3 ? 5 : v)))), A, 'item_without_variation');
  // missing values
  refused(O.omegaHierarchical(rows.map(r => r.map((v, j) => (j === 0 ? null : v)))), A, 'too_few_complete_rows');
  refused(O.omegaHierarchical(rows.slice(0, 10)), A, 'too_few_complete_rows');
  refused(O.omegaHierarchical(rows.map((r, i) => (i % 2 ? r : r.map(() => undefined))).slice(0, 20)), A, 'too_few_complete_rows');
  refused(O.fromCorrelation(T.map((row, i) => row.map((v, j) => (i === 2 && j === 5 ? NaN : v)))), A, 'bad_correlation_matrix');
  refused(O.fromCorrelation(T.map((row, i) => row.map((v, j) => (i === 2 && j === 5 ? null : v)))), A, 'bad_correlation_matrix');
  // not a table, not numbers
  for (const bad of [undefined, null, [], 'abc', 5, {}]) refused(O.omegaHierarchical(bad), A, 'rows_missing');
  refused(O.omegaHierarchical([1, 2, 3]), A, 'row_not_an_array');
  refused(O.omegaHierarchical([[1, 2, 3], [1, 2]]), A, 'rows_differ_in_length');
  refused(O.omegaHierarchical(rows.map((r, i) => (i === 4 ? r.map(() => 'x') : r))), A, 'non_numeric_value');
  refused(O.omegaHierarchical(rows.map((r, i) => (i === 4 ? r.map(() => Infinity) : r))), A, 'non_numeric_value');
  refused(O.omegaHierarchical(rows, null), A, 'options_not_an_object');
  refused(O.omegaHierarchical(rows.map(r => r.slice(0, 2)), { factors: 1 }), A, 'too_few_items_for_factor_model');
  // the number of factors
  for (const f of [0, -1, 1.5, '3', null, NaN, Infinity]) refused(O.omegaHierarchical(rows, { factors: f }), A, 'bad_factor_count');
  for (const f of [0, 2.5, 'x']) refused(O.fromCorrelation(T, { factors: f }), A, 'bad_factor_count');
  // not a correlation matrix
  for (const bad of [undefined, null, [], [[1]], 'abc', [[1, 0.5], [0.5]], [[1, 0.2, 0.3], [0.2, 1, 0.4], [0.3, 0.9, 1]], [[2, 0.2, 0.3], [0.2, 1, 0.4], [0.3, 0.4, 1]], [[1, 1.2, 0.3], [1.2, 1, 0.4], [0.3, 0.4, 1]]]) refused(O.fromCorrelation(bad), A, 'bad_correlation_matrix');
  refused(O.fromCorrelation(T, null), A, 'options_not_an_object');
  refused(O.fromCorrelation([[1, 0.5], [0.5, 1]], { factors: 1 }), A, 'too_few_items_for_factor_model');
  assert.equal(schmidLeiman([[0.5, 'a']], [[1, 0], [0, 1]]).error, 'bad_loadings'); assert.equal(schmidLeiman([], []).error, 'bad_loadings'); assert.equal(schmidLeiman([[0.5, 0.2]], [[1]]).error, 'bad_loadings');
  // more than 100 items
  const wide = Array.from({ length: 110 }, (_, i) => Array.from({ length: 101 }, (__, j) => Math.sin(i * (j + 1)) + Math.cos(i + j * j)));
  refused(O.omegaHierarchical(wide, { factors: 1 }), A, 'too_many_items');
});
