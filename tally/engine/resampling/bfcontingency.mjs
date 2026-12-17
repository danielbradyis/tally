// Bayes factor for an R x C contingency table, catalogue 28.1: evidence for an association between the row and the
// column classification (H1) against independence (H0).
// MIT, Copyright (c) 2026 Daniel Brady. Written from the published mathematics:
//   Gunel and Dickey 1974 (Biometrika 61:545); Jamil, Ly, Morey, Love, Marsman and Wagenmakers 2017 (Behav Res
//   Methods 49:638). Counts y_rc, total N; prior concentration a for every cell (default 1, and at least 1);
//   D(v) = prod Gamma(v_i) / Gamma(sum v_i); xi_r = C a - (C - 1) for every row, xi_c = R a - (R - 1) for every
//   column. Which formula applies depends on how the data were collected (the sampling plan), which the user states:
//   joint multinomial (only N fixed):
//     BF01 = D(row totals + xi_r) D(column totals + xi_c) D(a) / ( D(xi_r) D(xi_c) D(y + a) )
//   independent multinomial (one margin fixed, here written for fixed rows):
//     BF01 = D(column totals + xi_c) / D(xi_c)  x  prod over rows of D(a_row) / D(y_row + a_row)
//   Poisson (nothing fixed): the joint multinomial factor times the ratio of two gamma-Poisson terms for the total,
//     BF01 = BF01(joint) x [ G(N + s0) / G(s0) x b^s0 / (1 + b)^(N + s0) ] / [ G(N + s1) / G(s1) x b^s1 / (1 + b)^(N + s1) ],
//     s1 = R C a, s0 = s1 - (R - 1)(C - 1), rate b = R C a / N (the prior mean of the total equals the observed
//     total: Gunel and Dickey's choice, kept by Jamil et al.; it is the one place where the prior uses the data).
//   hypergeometric (both margins fixed; 2 x 2 only): BF10 = P1(y) / P0(y), P0 the hypergeometric probability of the
//     table, P1 the Dirichlet-multinomial probability of the table divided by its sum over every table with the same
//     margins.
// Evidence grows in the order Poisson, joint, independent, hypergeometric as more is fixed by design, so the plan is
// never guessed: it must be given.
// Bad input gives { ok: false, analysis, reason }; nothing here throws on data or returns NaN.
import { lgamma } from './bfdaprior.mjs';

export const SAMPLING_PLANS = Object.freeze(['poisson', 'joint_multinomial', 'independent_multinomial', 'hypergeometric']);
const ANALYSIS = 'bayes_factor_contingency';
const LOG_MAX = Math.log(Number.MAX_VALUE);
const CONVENTIONS = Object.freeze({
  direction: 'bf10: evidence for an association over independence; bf01 is its inverse',
  prior: 'Gunel and Dickey 1974: the same concentration for every cell (default 1); for the Poisson plan the prior rate is R C a / N',
  sampling: 'the sampling plan is the user\'s statement of what was fixed by design; it is never chosen from the data',
  units: 'every count is one experimental unit; several rows per unit are refused when rows are given; unit names and categories are compared as text without surrounding spaces',
  size: 'counts or a prior concentration so large that rounding would exceed 1e-6 in the log Bayes factor are refused (about ten million per cell)',
});
const refuse = (reason, extra = {}) => ({ ok: false, analysis: ANALYSIS, reason, ...extra });
const isNum = v => typeof v === 'number' && Number.isFinite(v);
const isCount = v => typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= Number.MAX_SAFE_INTEGER;
const lost = v => v === null || v === undefined || (typeof v === 'string' && v.trim() === '') || (typeof v === 'number' && Number.isNaN(v));
const isName = u => typeof u === 'string' || typeof u === 'boolean' || isNum(u);
const MAX_TABLES = 1e6;      // hypergeometric plan: the most tables with the given margins that are summed
const ROUNDING_LIMIT = 1e-6; // the largest rounding error allowed in the log Bayes factor

// table: a list of rows of counts. options: sampling (one of SAMPLING_PLANS, required), fixedMargin ('rows' or
// 'columns', required for independent_multinomial), priorConcentration (default 1).
export function contingencyBayesFactor(table, options) {
  if (options !== undefined && options !== null && (typeof options !== 'object' || Array.isArray(options))) return refuse('bad_options');
  const opt = options || {};
  if (!Array.isArray(table) || table.length < 2 || !table.every(Array.isArray) || table[0].length < 2) return refuse('table_needs_2_rows_and_2_columns');
  const R = table.length, C = table[0].length;
  if (table.some(row => row.length !== C)) return refuse('table_not_rectangular');
  for (const row of table) for (let j = 0; j < C; j++) if (!isCount(row[j])) return refuse('counts_must_be_whole_numbers');
  if (opt.sampling === undefined || opt.sampling === null) return refuse('sampling_plan_not_given', { known: [...SAMPLING_PLANS] });
  const sampling = opt.sampling;
  if (!SAMPLING_PLANS.includes(sampling)) return refuse('unknown_sampling_plan', { known: [...SAMPLING_PLANS] });
  let fixedMargin = null;
  if (sampling === 'independent_multinomial') {
    if (opt.fixedMargin === undefined || opt.fixedMargin === null) return refuse('fixed_margin_not_given');
    if (opt.fixedMargin !== 'rows' && opt.fixedMargin !== 'columns') return refuse('bad_fixed_margin');
    fixedMargin = opt.fixedMargin;
  }
  if (sampling === 'hypergeometric' && (R !== 2 || C !== 2)) return refuse('hypergeometric_needs_a_2_by_2_table');
  const a = opt.priorConcentration === undefined || opt.priorConcentration === null ? 1 : opt.priorConcentration;
  if (!isNum(a) || a < 1) return refuse('prior_concentration_must_be_a_number_from_1');
  const rowTotals = table.map(row => row.reduce((s, v) => s + v, 0)), colTotals = table[0].map((_, j) => table.reduce((s, row) => s + row[j], 0));
  const N = rowTotals.reduce((s, v) => s + v, 0);
  if (!isCount(N)) return refuse('counts_must_be_whole_numbers');
  if (N === 0) return refuse('no_counts');
  if (rowTotals.some(v => v === 0) || colTotals.some(v => v === 0)) return refuse('empty_row_or_column');

  // Every log-gamma value used is added up in size: the answer is a difference of such values, so its rounding
  // error is about 2.2e-16 times that sum. With very large counts or a very large prior concentration that error
  // would be as large as the answer; then no number is given.
  let size = 0;
  const lg = (x) => { const v = lgamma(x); size += Math.abs(v); return v; };
  const logD = (v) => { let sum = 0, t = 0; for (const e of v) { sum += lg(e); t += e; } return sum - lg(t); };
  const xiR = C * a - (C - 1), xiC = R * a - (R - 1);
  const rowsPlus = rowTotals.map(v => v + xiR), colsPlus = colTotals.map(v => v + xiC);
  const cellsPlus = table.flat().map(v => v + a);
  const logJoint01 = logD(rowsPlus) + logD(colsPlus) + logD(new Array(R * C).fill(a)) - logD(new Array(R).fill(xiR)) - logD(new Array(C).fill(xiC)) - logD(cellsPlus);
  const prior = { family: 'gunel_dickey', concentration: a, rowMarginConcentration: xiR, columnMarginConcentration: xiC };
  const warnings = [];
  let logBf01;
  if (sampling === 'joint_multinomial') logBf01 = logJoint01;
  else if (sampling === 'poisson') {
    const s1 = R * C * a, s0 = s1 - (R - 1) * (C - 1), b = R * C * a / N;
    const total = (sh) => { const t1 = sh * Math.log(b), t2 = (N + sh) * Math.log1p(b); size += Math.abs(t1) + Math.abs(t2); return lg(N + sh) - lg(sh) + t1 - t2; };
    logBf01 = logJoint01 + total(s0) - total(s1);
    prior.rate = b; prior.totalShapeAssociation = s1; prior.totalShapeIndependence = s0; warnings.push('prior_rate_set_from_the_table_total');
  } else if (sampling === 'independent_multinomial') {
    const byRows = fixedMargin === 'rows';
    const lines = byRows ? table : table[0].map((_, j) => table.map(row => row[j])); // the fixed groups
    const len = byRows ? C : R, freePlus = byRows ? colsPlus : rowsPlus, xiFree = byRows ? xiC : xiR, nFree = byRows ? C : R;
    logBf01 = logD(freePlus) - logD(new Array(nFree).fill(xiFree));
    for (const line of lines) logBf01 += logD(new Array(len).fill(a)) - logD(line.map(v => v + a));
  } else {
    // 2 x 2 with both margins fixed: every table with these margins is set by its first cell
    size = 0; // the joint factor above is not used by this plan
    const lo = Math.max(0, rowTotals[0] - colTotals[1]), hi = Math.min(rowTotals[0], colTotals[0]);
    if (hi - lo + 1 > MAX_TABLES) return refuse('too_many_tables_for_the_hypergeometric_plan', { tables: hi - lo + 1, most: MAX_TABLES });
    const lchooseWith = g => (n, x) => g(n + 1) - g(x + 1) - g(n - x + 1);
    // log Dirichlet-multinomial probability of the table with first cell x, rows as groups; g is the log-gamma used
    const m1With = g => (x) => {
      const t = [[x, rowTotals[0] - x], [colTotals[0] - x, rowTotals[1] - colTotals[0] + x]], lc = lchooseWith(g);
      let sum = 0;
      for (const row of t) sum += lc(row[0] + row[1], row[0]) + g(row[0] + a) + g(row[1] + a) - g(row[0] + row[1] + 2 * a) - (2 * g(a) - g(2 * a));
      return sum;
    };
    const m1 = m1With(lgamma), x0 = table[0][0];
    // the sum over every table with these margins, as a running log-sum (no list of a million entries is spread)
    let top = -Infinity;
    for (let x = lo; x <= hi; x++) { const v = m1(x); if (v > top) top = v; }
    let acc = 0;
    for (let x = lo; x <= hi; x++) acc += Math.exp(m1(x) - top);
    const logP1 = m1With(lg)(x0) - (top + Math.log(acc)); // the size of the observed table's terms sets the rounding bound
    const lchoose = lchooseWith(lg);
    const logP0 = lchoose(colTotals[0], x0) + lchoose(colTotals[1], rowTotals[0] - x0) - lchoose(N, rowTotals[0]);
    logBf01 = logP0 - logP1;
  }
  const logBf10 = -logBf01, roundingErrorBound = 2.2e-16 * size;
  if (!(roundingErrorBound <= ROUNDING_LIMIT)) return refuse('too_large_for_an_accurate_result', { limit: ROUNDING_LIMIT });
  if (!isNum(logBf10)) return refuse('could_not_compute');
  let bf10 = null, bf01 = null;
  if (Math.abs(logBf10) < LOG_MAX) { bf10 = Math.exp(logBf10); bf01 = Math.exp(-logBf10); }
  if (bf10 === null || bf10 === 0 || bf01 === 0 || !isNum(bf10) || !isNum(bf01)) { bf10 = isNum(bf10) && bf10 > 0 ? bf10 : null; bf01 = isNum(bf01) && bf01 > 0 ? bf01 : null; warnings.push('bayes_factor_too_extreme_to_show_use_the_log'); }
  return { ok: true, analysis: ANALYSIS, method: 'gunel_dickey_1974', sampling, ...(fixedMargin ? { fixedMargin } : {}), rows: R, columns: C, n: N,
    table: table.map(row => [...row]), prior, bf10, bf01, logBf10, roundingErrorBound, warnings, conventions: CONVENTIONS };
}

// Two columns of categories on the same rows (one row per unit); options as above plus units (a name for each row's unit).
export function contingencyBayesFactorFromColumns(rowVar, colVar, options) {
  if (options !== undefined && options !== null && (typeof options !== 'object' || Array.isArray(options))) return refuse('bad_options');
  const opt = options || {};
  if (!Array.isArray(rowVar) || !Array.isArray(colVar)) return refuse('values_not_categories');
  if (rowVar.length !== colVar.length) return refuse('columns_differ_in_length');
  const n = rowVar.length;
  let hasUnits = false;
  if (opt.units !== undefined && opt.units !== null) {
    if (!Array.isArray(opt.units) || opt.units.length !== n) return refuse('unit_list_must_match_the_rows');
    if (opt.units.some(lost)) return refuse('missing_values', { where: 'units' });
    if (!opt.units.every(isName)) return refuse('bad_unit_list');
    const distinct = new Set(opt.units.map(u => String(u).trim()));
    if (distinct.size !== n) return refuse('several_rows_per_unit_rows_are_not_independent', { rows: n, units: distinct.size });
    hasUnits = true;
  }
  let missing = 0;
  for (let i = 0; i < n; i++) if (lost(rowVar[i]) || lost(colVar[i])) missing++;
  if (missing) return refuse('missing_values', { rows: missing });
  for (let i = 0; i < n; i++) if (!isName(rowVar[i]) || !isName(colVar[i])) return refuse('values_not_categories');
  const key = v => String(v).trim(); // categories are compared as text, as unit names are: 1 and '1' are one level
  const rowLevels = [], colLevels = [], ri = new Map(), ci = new Map(), cells = [];
  for (let i = 0; i < n; i++) {
    const r = key(rowVar[i]), c = key(colVar[i]);
    if (!ri.has(r)) { ri.set(r, rowLevels.length); rowLevels.push(r); }
    if (!ci.has(c)) { ci.set(c, colLevels.length); colLevels.push(c); }
    cells.push([ri.get(r), ci.get(c)]);
  }
  const table = rowLevels.map(() => new Array(colLevels.length).fill(0));
  for (const [r, c] of cells) table[r][c]++;
  const out = contingencyBayesFactor(table, opt);
  if (!out.ok) return out;
  if (!hasUnits) out.warnings.push('assumes_each_row_is_a_separate_unit');
  return { ...out, rowLevels, columnLevels: colLevels };
}
