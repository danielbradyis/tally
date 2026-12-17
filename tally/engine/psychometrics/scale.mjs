// Scale scoring and Cronbach's alpha, catalogue 15.1. MIT, Copyright (c) 2026 Daniel Brady.
// Written from the published mathematics:
//   Reverse-keyed item: scale minimum + scale maximum - answer. The two ends of the answer scale must be given.
//   Missing-item rule:  a respondent is scored when at most `maxMissingShare` of the items are unanswered (default
//                       one fifth; Downey and King 1998, J Gen Psychol 125:175); score = mean of the answered items
//                       times the number of items (prorating).
//   Alpha:              k/(k-1) (1 - sum of item variances / variance of the total) (Cronbach 1951, Psychometrika
//                       16:297), on the rows with every item answered. Standardised alpha = k r / (1 + (k-1) r),
//                       r the mean inter-item Pearson correlation.
//   Interval:           Feldt 1965 (Psychometrika 30:357): (1 - alpha)/(1 - estimate) follows F(n-1, (n-1)(k-1)).
// createScale({ dist }): dist is the loaded distributions module (engine/distributions/module/tally_dist.mjs).
// Refusals { ok: false, analysis, reason }: rows_missing, options_not_an_object, row_not_an_array,
// rows_differ_in_length, too_few_items, bad_scale_range, reverse_bad_index, scale_range_needed_to_reverse,
// unit_length_differs, unit_bad_value, unit_missing, several_rows_per_unit_rows_are_not_independent (with rows, units), non_numeric_value,
// value_outside_scale, bad_missing_rule, bad_confidence, distributions_missing, too_few_complete_rows, no_variation,
// numbers_out_of_range. Nothing here throws or returns NaN or Infinity.
import { refuse, readTable, completeRows, covariance, correlation, allFinite } from './common.mjs';

const SCORE_CONVENTIONS = Object.freeze({
  reverse: 'a reverse-keyed item is scored as scale minimum + scale maximum - answer',
  missing: 'a respondent is scored when at most the stated share of the items is unanswered; the sum is the mean of the answered items times the number of items',
  units: 'one row per respondent; several rows for one respondent are refused',
});
const ALPHA_CONVENTIONS = Object.freeze({
  alpha: 'Cronbach 1951, variances with divisor n - 1, Pearson correlations',
  missing: 'complete rows only: a respondent with any unanswered item is left out and counted in rowsDropped',
  interval: 'Feldt 1965, F with n - 1 and (n - 1)(k - 1) degrees of freedom',
  units: 'one row per respondent; several rows for one respondent are refused',
});
const ASSUMPTIONS = 'With uncorrelated errors alpha is a lower bound to reliability, reached when the items are essentially tau-equivalent (every item measures one common factor equally well); with correlated errors it can be too high. Omega is the coefficient to report when the items differ in how well they measure the factor. The Feldt interval is exact for normal answers with equal item error variances and covariances; approximate otherwise, including for few-category items.';

export function createScale({ dist } = {}) {
  function score(rows, options = {}) {
    const A = 'scale_scores';
    const t = readTable(rows, options);
    if (t.error) return refuse(A, t.error, t.extra);
    const share = options.maxMissingShare === undefined ? 0.2 : options.maxMissingShare;
    if (!(typeof share === 'number' && share >= 0 && share < 1)) return refuse(A, 'bad_missing_rule');
    const { x, k } = t;
    const allowed = Math.floor(share * k + 1e-9); // the largest number of unanswered items that is still scored
    let scored = 0;
    const scores = x.map(row => {
      let answered = 0, total = 0;
      for (const v of row) if (v !== null) { answered++; total += v; }
      if (k - answered > allowed || answered === 0) return { answered, mean: null, sum: null };
      scored++;
      // plain addition, so whole-number answers give the exact whole-number sum; only when the total leaves the range
      // of a number is each answer divided by the count first
      const mean = Number.isFinite(total) ? total / answered : row.reduce((s, v) => (v === null ? s : s + v / answered), 0);
      return { answered, mean, sum: answered === k && Number.isFinite(total) ? total : mean * k };
    });
    const out = { ok: true, analysis: A, k, rows: x.length, units: t.units, scored, notScored: x.length - scored, maxMissingShare: share,
      maxMissingItems: allowed, reversed: t.reversed, scores, conventions: SCORE_CONVENTIONS, warnings: [] };
    return allFinite(out) ? out : refuse(A, 'numbers_out_of_range');
  }

  function alpha(rows, options = {}) {
    const A = 'cronbach_alpha';
    const t = readTable(rows, options);
    if (t.error) return refuse(A, t.error, t.extra);
    const confidence = options.confidence === undefined ? 0.95 : options.confidence;
    if (!(typeof confidence === 'number' && confidence > 0 && confidence < 1)) return refuse(A, 'bad_confidence');
    if (!dist || typeof dist.f_isf !== 'function') return refuse(A, 'distributions_missing');
    const c = completeRows(t.x), n = c.length, k = t.k;
    if (n < 3) return refuse(A, 'too_few_complete_rows', { rowsGiven: t.x.length, complete: n });
    const { S } = covariance(c);
    let trace = 0, total = 0;
    for (let i = 0; i < k; i++) { trace += S[i][i]; for (let j = 0; j < k; j++) total += S[i][j]; }
    if (!Number.isFinite(total) || !Number.isFinite(trace)) return refuse(A, 'numbers_out_of_range');
    // the total does not vary when its variance is zero up to rounding of the sums that make it
    if (!(total > 1e-14 * trace)) return refuse(A, 'no_variation');
    const a = k / (k - 1) * (1 - trace / total);
    const warnings = [];
    const R = correlation(S);
    let std = null, rMean = null, rMin = null, rMax = null;
    if (R) {
      let s = 0; rMin = Infinity; rMax = -Infinity;
      for (let i = 0; i < k; i++) for (let j = 0; j < i; j++) { s += R[i][j]; rMin = Math.min(rMin, R[i][j]); rMax = Math.max(rMax, R[i][j]); }
      rMean = s / (k * (k - 1) / 2);
      const denominator = 1 + (k - 1) * rMean;
      std = denominator > 1e-12 ? k * rMean / denominator : null;
      if (rMin < 0) warnings.push('negative_inter_item_correlations_check_reverse_keys');
    } else warnings.push('item_without_variation');
    if (a < 0) warnings.push('alpha_negative');
    const df1 = n - 1, df2 = (n - 1) * (k - 1), tail = (1 - confidence) / 2;
    const lower = 1 - (1 - a) * dist.f_isf(tail, df1, df2), upper = 1 - (1 - a) * dist.f_isf(1 - tail, df1, df2);
    const out = { ok: true, analysis: A, n, k, units: t.units === null ? null : n, rowsGiven: t.x.length, rowsDropped: t.x.length - n, reversed: t.reversed,
      alpha: a, interval: { lower, upper, confidence, method: 'Feldt 1965', df1, df2 }, alphaStandardized: std,
      meanInterItemCorrelation: rMean, minInterItemCorrelation: rMin, maxInterItemCorrelation: rMax,
      assumptions: ASSUMPTIONS, conventions: ALPHA_CONVENTIONS, warnings };
    return allFinite(out) ? out : refuse(A, 'numbers_out_of_range');
  }

  return Object.freeze({ score, alpha });
}
