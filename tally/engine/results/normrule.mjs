// When is a Shapiro-Wilk check run at all? Below these sizes it cannot catch clearly skewed data at least half the time,
// so it is not run: the check carries outcome 'not_run', reason 'too_few_to_judge' and the counts the page words
// ("Normality check: not run. With {n} {units}, this check cannot reliably tell normal from non-normal data").
// Pooled rule raised from df 14 to 24 on a third R check (20,000 sets in each of 200 cells: power only 0.30 to 0.55 at df 14 to 19).
// Second simulation (29 Nov 2026, 5.68 million sets; docs/jobs/engine-review-2026-11-29/verify-out-normality-sim-2/REPORT.md): GEE holder means need residual df >= 33 (power .38 to .45 at 24), dose curves n - p >= 17 (power .39 at 14).
// Rules from two independent reviewers' own R simulations (Daniel, 29 Nov 2026; the safer option where they differed).
// Each rule returns null (run the check) or the check to put in its place. `basis` tells the page which words to use:
//   'pairs' (n pairs), 'values' (n values of one sample), 'smallest_group' / 'smallest_cell' (m values in it),
//   'in_groups' / 'in_cells' (N values in k groups or cells, only the residual df fails), 'table' (N units, k conditions),
//   'curve' (N values, p fitted parameters).
// The older rule of results.mjs (WITHIN_PER_GROUP) keeps its own codes there.
export const NOT_RUN = 'not_run', TOO_FEW = 'too_few_to_judge';
export const ONE_SAMPLE_MIN = 12, LINE_MIN = 16, GROUP_MIN = 4, POOLED_DF_MIN = 24, TABLE_DF_MIN = 40, CURVE_DF_MIN = 17, GEE_DF_MIN = 33;
const sum = a => a.reduce((s, v) => s + v, 0);

export function notRun(on, rule, counts) {
  return { id: 'residual_shape', method: 'shapiro_wilk', on, outcome: NOT_RUN, reason: TOO_FEW, rule, ...counts, switchesTest: false };   // only this check is not run: the result itself stands
}
// One sample, or the differences of pairs: n >= 12.
export function oneSampleRule(on, n, basis = 'values') {
  return n >= ONE_SAMPLE_MIN ? null : notRun(on, 'one_sample_n_12', { basis, n, needs: ONE_SAMPLE_MIN });
}
// Residuals of a straight line: n >= 16 pairs.
export function lineRule(on, n) {
  return n >= LINE_MIN ? null : notRun(on, 'line_n_16', { basis: 'pairs', n, needs: LINE_MIN });
}
// Pooled residuals of k groups or cells: smallest >= 4 AND residual df >= max(24, 12 + k). `sizes` are the group or cell sizes
// that feed the check; `dfRes` the residual degrees of freedom of the model; `cells` words it as cells.
export function pooledRule(on, sizes, dfRes, cells = false, dfMin = POOLED_DF_MIN) {
  const k = sizes.length, N = sum(sizes);
  let m = Infinity; for (const s of sizes) if (s < m) m = s;
  const needDf = Math.max(dfMin, 12 + k), rule = dfMin === POOLED_DF_MIN ? 'pooled_smallest_4_df_24' : 'pooled_smallest_4_df_' + dfMin;
  if (m >= GROUP_MIN && dfRes >= needDf) return null;
  return m < GROUP_MIN
    ? notRun(on, rule, { basis: cells ? 'smallest_cell' : 'smallest_group', n: m, smallest: m, total: N, k, needs: GROUP_MIN, dfRes, needsDf: needDf })
    : notRun(on, rule, { basis: cells ? 'in_cells' : 'in_groups', n: N, smallest: m, total: N, k, needs: GROUP_MIN, dfRes, needsDf: needDf });
}
// Residuals of a units x conditions table: k = 2 tests the differences (oneSampleRule on the n pairs); k >= 3 needs (n - 1)(k - 1) >= 40.
export function tableRule(on, n, k, fitted = 0) {   // fitted: further parameters the model took out of the residual df (crossover3: k - 1 for the period)
  if (k <= 2) return oneSampleRule(on, n, 'pairs');
  return (n - 1) * (k - 1) - fitted >= TABLE_DF_MIN ? null : notRun(on, 'table_df_40', { basis: 'table', n, k, needs: TABLE_DF_MIN, dfRes: (n - 1) * (k - 1) - fitted });
}
// Residuals of a dose curve: n - parameters >= 17 (simulated for LL4 and exponential decay; other curve designs not).
export function curveRule(on, n, p) {
  return n - p >= CURVE_DF_MIN ? null : notRun(on, 'curve_df_17', { basis: 'curve', n, parameters: p, needs: CURVE_DF_MIN, dfRes: n - p });
}
