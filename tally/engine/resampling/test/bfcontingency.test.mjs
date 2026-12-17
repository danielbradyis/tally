// Bayes factor for a contingency table (catalogue 28.1; Gunel and Dickey 1974, Jamil et al. 2017) against
// docs/jobs/partly-finish/b/refs-28.1.json (R 4.3.3, BayesFactor 0.9.12.4.7: 20 tables x 4 or 5 sampling plans) and
// the stored case G10.bayesContingency.1 (SciPy quadrature, docs/research/2026-11-16 R reference values/
// refs-bayes-misc.json). Tolerance: 1e-8 on the log Bayes factor, absolute (sums of log-gamma values up to about
// 1e4 in size, each good to about 1e-12).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { contingencyBayesFactor, contingencyBayesFactorFromColumns, SAMPLING_PLANS } from '../bfcontingency.mjs';

const REF = JSON.parse(readFileSync(new URL('../../../docs/jobs/partly-finish/b/refs-28.1.json', import.meta.url), 'utf8')).cases;
const near = (got, want, tol, label) => {
  assert.ok(typeof got === 'number' && Number.isFinite(got), `${label}: got ${got}`);
  assert.ok(Math.abs(got - want) <= tol, `${label}: got ${got}, expected ${want}`);
};
const noBadNumbers = (o, path = 'result') => {
  if (typeof o === 'number') assert.ok(Number.isFinite(o), `${path} is ${o}`);
  else if (o && typeof o === 'object') for (const [k, v] of Object.entries(o)) noBadNumbers(v, path + '.' + k);
};
const PLANS = [['poisson', {}, 'poisson'], ['joint_multinomial', {}, 'joint_multinomial'],
  ['independent_multinomial', { fixedMargin: 'rows' }, 'independent_multinomial_rows'], ['independent_multinomial', { fixedMargin: 'columns' }, 'independent_multinomial_columns'],
  ['hypergeometric', {}, 'hypergeometric']];
const transpose = t => t[0].map((_, j) => t.map(r => r[j]));

test('the four sampling plans are listed', () => {
  assert.deepEqual([...SAMPLING_PLANS], ['poisson', 'joint_multinomial', 'independent_multinomial', 'hypergeometric']);
});

test('log Bayes factor against BayesFactor: every table, prior concentration and sampling plan', () => {
  let compared = 0;
  for (const [id, c] of Object.entries(REF)) for (const [sampling, extra, key] of PLANS) {
    if (c[key] === undefined) continue;
    const r = contingencyBayesFactor(c.table, { sampling, priorConcentration: c.prior_concentration, ...extra });
    assert.equal(r.ok, true, `${id} ${key}: ${r.reason}`); assert.equal(r.analysis, 'bayes_factor_contingency');
    near(r.logBf10, c[key], 1e-8, `${id} ${key}`);
    if (r.bf10 !== null) near(Math.log(r.bf10), c[key], 1e-8, `${id} ${key} bf10`);
    noBadNumbers(r); compared++;
  }
  assert.equal(compared, 20 * 4 + 10);
});

test('the stored case G10.bayesContingency.1 (SciPy quadrature)', () => {
  const r = contingencyBayesFactor([[13, 27], [22, 18]], { sampling: 'independent_multinomial', fixedMargin: 'rows' });
  near(r.bf10, 2.0449425059025654, 2e-6, 'BF10'); near(r.logBf10, 0.7153696746264727, 1e-6, 'log BF10');
  assert.equal(r.prior.concentration, 1);
});

test('rules that always hold', () => {
  for (const [id, c] of Object.entries(REF)) {
    const t = c.table, a = c.prior_concentration, tt = transpose(t);
    for (const sampling of ['poisson', 'joint_multinomial']) {
      const r = contingencyBayesFactor(t, { sampling, priorConcentration: a });
      near(contingencyBayesFactor(tt, { sampling, priorConcentration: a }).logBf10, r.logBf10, 1e-9, id + ' transpose ' + sampling);
      near(contingencyBayesFactor([...t].reverse(), { sampling, priorConcentration: a }).logBf10, r.logBf10, 1e-9, id + ' row order ' + sampling);
      near(contingencyBayesFactor(t.map(row => [...row].reverse()), { sampling, priorConcentration: a }).logBf10, r.logBf10, 1e-9, id + ' column order ' + sampling);
      near(r.bf10 * r.bf01, 1, 1e-9, 'bf10 x bf01');
    }
    // rows fixed in a table = columns fixed in its transpose
    near(contingencyBayesFactor(tt, { sampling: 'independent_multinomial', fixedMargin: 'columns', priorConcentration: a }).logBf10,
      contingencyBayesFactor(t, { sampling: 'independent_multinomial', fixedMargin: 'rows', priorConcentration: a }).logBf10, 1e-9, id + ' fixed margin');
  }
  // proportional rows: evidence for independence, growing with the size of the table
  const flat = n => contingencyBayesFactor([[n, 2 * n], [2 * n, 4 * n]], { sampling: 'joint_multinomial' }).logBf10;
  assert.ok(flat(10) < 0 && flat(100) < flat(10) && flat(1000) < flat(100));
  // a very strong table: the factor itself is too large to show, the log is given
  const huge = contingencyBayesFactor([[4000, 10], [10, 4000]], { sampling: 'joint_multinomial' });
  assert.equal(huge.ok, true); assert.equal(huge.bf10, null); assert.ok(huge.logBf10 > 709);
  assert.ok(huge.warnings.includes('bayes_factor_too_extreme_to_show_use_the_log')); noBadNumbers(huge);
});

test('the prior is stated; the Poisson plan says its rate comes from the table total', () => {
  const p = contingencyBayesFactor([[13, 27], [22, 18]], { sampling: 'poisson' });
  assert.equal(p.prior.family, 'gunel_dickey'); assert.equal(p.prior.concentration, 1); assert.equal(p.prior.rate, 4 / 80);
  assert.ok(p.warnings.includes('prior_rate_set_from_the_table_total'));
  const j = contingencyBayesFactor([[13, 27], [22, 18]], { sampling: 'joint_multinomial', priorConcentration: 2.5 });
  assert.equal(j.prior.concentration, 2.5); assert.equal('rate' in j.prior, false); assert.deepEqual(j.warnings, []);
  assert.equal(j.rows, 2); assert.equal(j.columns, 2); assert.equal(j.n, 80);
});

test('bad input is refused, never thrown, never NaN', () => {
  const t = [[13, 27], [22, 18]], J = { sampling: 'joint_multinomial' };
  const refused = (r, reason) => { assert.equal(r.ok, false); assert.equal(r.analysis, 'bayes_factor_contingency'); assert.equal(r.reason, reason, r.reason); noBadNumbers(r); };
  refused(contingencyBayesFactor(t), 'sampling_plan_not_given'); refused(contingencyBayesFactor(t, {}), 'sampling_plan_not_given');
  refused(contingencyBayesFactor(t, { sampling: 'binomial' }), 'unknown_sampling_plan');
  refused(contingencyBayesFactor(t, 'poisson'), 'bad_options');
  refused(contingencyBayesFactor(t, { sampling: 'independent_multinomial' }), 'fixed_margin_not_given');
  refused(contingencyBayesFactor(t, { sampling: 'independent_multinomial', fixedMargin: 'both' }), 'bad_fixed_margin');
  refused(contingencyBayesFactor([[1, 2, 3], [4, 5, 6]], { sampling: 'hypergeometric' }), 'hypergeometric_needs_a_2_by_2_table');
  for (const bad of [null, undefined, 5, 'table', [], [[1, 2]], [[1], [2]], [1, 2, 3, 4]]) refused(contingencyBayesFactor(bad, J), 'table_needs_2_rows_and_2_columns');
  refused(contingencyBayesFactor([[1, 2], [3]], J), 'table_not_rectangular');
  for (const cell of [-1, 2.5, 'x', null, NaN, Infinity, undefined]) refused(contingencyBayesFactor([[1, cell], [3, 4]], J), 'counts_must_be_whole_numbers');
  refused(contingencyBayesFactor([[0, 0], [0, 0]], J), 'no_counts');
  refused(contingencyBayesFactor([[0, 0], [3, 4]], J), 'empty_row_or_column');
  refused(contingencyBayesFactor([[0, 2], [0, 4]], J), 'empty_row_or_column');
  for (const a of [0, 0.5, -1, 'x', NaN, Infinity]) refused(contingencyBayesFactor(t, { ...J, priorConcentration: a }), 'prior_concentration_must_be_a_number_from_1');
});

test('from two columns of categories: the table is counted; a repeated unit is refused', () => {
  const genotype = ['wt', 'wt', 'wt', 'ko', 'ko', 'ko', 'wt', 'ko'], outcome = ['alive', 'alive', 'dead', 'dead', 'dead', 'alive', 'alive', 'dead'];
  const r = contingencyBayesFactorFromColumns(genotype, outcome, { sampling: 'joint_multinomial' });
  assert.equal(r.ok, true); assert.deepEqual(r.rowLevels, ['wt', 'ko']); assert.deepEqual(r.columnLevels, ['alive', 'dead']);
  assert.deepEqual(r.table, [[3, 1], [1, 3]]); assert.equal(r.n, 8);
  near(r.logBf10, contingencyBayesFactor([[3, 1], [1, 3]], { sampling: 'joint_multinomial' }).logBf10, 0, 'same as the table');
  assert.ok(r.warnings.includes('assumes_each_row_is_a_separate_unit'));
  // two pups from each of 4 litters: the litter is the unit, 8 rows are not 8 units
  const litter = [1, 1, 2, 2, 3, 3, 4, 4];
  assert.deepEqual(contingencyBayesFactorFromColumns(genotype, outcome, { sampling: 'joint_multinomial', units: litter }),
    { ok: false, analysis: 'bayes_factor_contingency', reason: 'several_rows_per_unit_rows_are_not_independent', rows: 8, units: 4 });
  assert.equal(contingencyBayesFactorFromColumns(genotype, outcome, { sampling: 'joint_multinomial', units: [1, '1', 2, 3, 4, 5, 6, 7] }).reason, 'several_rows_per_unit_rows_are_not_independent');
  const ok = contingencyBayesFactorFromColumns(genotype, outcome, { sampling: 'joint_multinomial', units: [1, 2, 3, 4, 5, 6, 7, 8] });
  assert.equal(ok.ok, true); assert.ok(!ok.warnings.includes('assumes_each_row_is_a_separate_unit'));
  const refused = (x, reason) => { assert.equal(x.ok, false); assert.equal(x.reason, reason, x.reason); };
  refused(contingencyBayesFactorFromColumns(genotype, outcome.slice(1), { sampling: 'joint_multinomial' }), 'columns_differ_in_length');
  refused(contingencyBayesFactorFromColumns(genotype, outcome.map((v, i) => (i === 2 ? null : v)), { sampling: 'joint_multinomial' }), 'missing_values');
  refused(contingencyBayesFactorFromColumns(genotype, outcome.map((v, i) => (i === 2 ? ' ' : v)), { sampling: 'joint_multinomial' }), 'missing_values');
  refused(contingencyBayesFactorFromColumns(genotype, outcome.map(() => 'alive'), { sampling: 'joint_multinomial' }), 'table_needs_2_rows_and_2_columns');
  refused(contingencyBayesFactorFromColumns(genotype, outcome.map((v, i) => (i === 2 ? {} : v)), { sampling: 'joint_multinomial' }), 'values_not_categories');
  refused(contingencyBayesFactorFromColumns('wt', outcome, { sampling: 'joint_multinomial' }), 'values_not_categories');
  refused(contingencyBayesFactorFromColumns(genotype, outcome, { sampling: 'joint_multinomial', units: [1, 2] }), 'unit_list_must_match_the_rows');
  refused(contingencyBayesFactorFromColumns(genotype, outcome, { sampling: 'joint_multinomial', units: [{}, 2, 3, 4, 5, 6, 7, 8] }), 'bad_unit_list');
});

// ---- permanent tests from the review of 25 Nov 2026 (docs/jobs/partly-finish/b/REVIEW-28.1.md) ----
test('review 1: the hypergeometric plan with many possible tables neither throws nor hangs', () => {
  const r = contingencyBayesFactor([[100000, 100000], [100000, 100000]], { sampling: 'hypergeometric' });
  assert.equal(r.ok, true); noBadNumbers(r); assert.ok(r.logBf10 < 0);
  const big = contingencyBayesFactor([[3e7, 3e7], [3e7, 3e7]], { sampling: 'hypergeometric' });
  assert.equal(big.ok, false); assert.ok(['too_many_tables_for_the_hypergeometric_plan', 'too_large_for_an_accurate_result'].includes(big.reason), big.reason);
  // the running sum gives the same answer as before on an ordinary table (BayesFactor: 0.34662460808522)
  near(contingencyBayesFactor([[3, 2], [1, 6]], { sampling: 'hypergeometric' }).logBf10, 0.34662460808522, 1e-10, 'small table');
});

test('review 2 and 3: counts or a prior so large that rounding would spoil the answer are refused, never answered wrongly', () => {
  const plans = [['joint_multinomial', {}], ['poisson', {}], ['independent_multinomial', { fixedMargin: 'rows' }]];
  for (const [sampling, extra] of plans) {
    for (const n of [1e15, 1e12, 1e10, 1e9]) {
      const r = contingencyBayesFactor([[n, n + 1000], [n + 1000, n]], { sampling, ...extra });
      assert.equal(r.ok, false, `${sampling} ${n}`); assert.equal(r.reason, 'too_large_for_an_accurate_result'); noBadNumbers(r);
    }
    // a million per cell is answered: the reviewer's 60-digit check found an error of 2e-8 there
    const ok = contingencyBayesFactor([[1e6, 1e6 + 1000], [1e6 + 1000, 1e6]], { sampling, ...extra });
    assert.equal(ok.ok, true, sampling); assert.ok(ok.roundingErrorBound <= 1e-6);
  }
  // exact values from the reviewer's 60-digit arithmetic, 1e15 per cell: -16.638 (joint); the old code gave -30
  for (const a of [1e12, 1e13, 1e15, 1e17, 1e300]) for (const sampling of ['joint_multinomial', 'hypergeometric']) {
    const r = contingencyBayesFactor([[3, 2], [1, 6]], { sampling, priorConcentration: a });
    assert.equal(r.ok, false, `${sampling} a ${a}`); assert.equal(r.reason, 'too_large_for_an_accurate_result');
  }
  // a concentration of a million is still exact to the tolerance (reviewer: error under 7e-8)
  const a6 = contingencyBayesFactor([[3, 2], [1, 6]], { sampling: 'joint_multinomial', priorConcentration: 1e6 });
  assert.equal(a6.ok, true); assert.ok(Math.abs(a6.logBf10) < 1e-4);
});

test('review 4: categories are compared as text, as units are: 1 and "1" are one level', () => {
  const r = contingencyBayesFactorFromColumns([1, '1', 2, 2, 1, '1 '], ['a', 'b', 'a', 'b', 'b', 'a'], { sampling: 'joint_multinomial' });
  assert.equal(r.ok, true); assert.deepEqual(r.rowLevels, ['1', '2']); assert.deepEqual(r.table, [[2, 2], [1, 1]]);
  const b = contingencyBayesFactorFromColumns([true, 'true', false, false, true, false], ['a', 'b', 'a', 'b', 'b', 'a'], { sampling: 'joint_multinomial' });
  assert.deepEqual(b.rowLevels, ['true', 'false']);
});

test('review 8: the prior is given in full', () => {
  const p = contingencyBayesFactor([[5, 9, 2], [7, 8, 1]], { sampling: 'poisson', priorConcentration: 2.5 });
  assert.deepEqual(p.prior, { family: 'gunel_dickey', concentration: 2.5, rowMarginConcentration: 3 * 2.5 - 2, columnMarginConcentration: 2 * 2.5 - 1,
    rate: 6 * 2.5 / 32, totalShapeAssociation: 15, totalShapeIndependence: 13 });
});
