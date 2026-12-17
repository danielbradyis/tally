// tally/engine/results/effectci.mjs: intervals on overall effect sizes by inverting a noncentral distribution
// (Steiger and Fouladi 1997; Steiger 2004, Psychol Methods 9:164; Smithson 2003, Confidence Intervals, Sage QASS 140).
// Method and references: tally/docs/research/2026-11-22 effect-size intervals.md. Level 95% everywhere, with
// `truncatedAtZero` when the lower limit is cut off at 0 (pipeline/tally-v2/QUESTIONS.md, 2026-11-22): the F and
// chi-square tests are one-sided, so a 95% interval can start at 0 while P < 0.05.
// Uses the engine's Boost noncentral F and chi-square cdf (distributions/, domain lambda <= 1e4, NaN outside).

export const LAMBDA_MAX = 1e4;

// lambda with cdf(x; lambda) = target. The cdf falls as lambda rises. NaN when the root lies beyond LAMBDA_MAX.
function solve(cdf, target) {
  const top = cdf(LAMBDA_MAX);
  if (!(top <= target)) return NaN;
  let lo = 0, hi = 1;
  while (hi < LAMBDA_MAX && cdf(hi) > target) { lo = hi; hi = Math.min(LAMBDA_MAX, hi * 2); }
  for (let i = 0; i < 200 && hi - lo > 1e-12 * (1 + lo); i++) { const m = (lo + hi) / 2; if (cdf(m) > target) lo = m; else hi = m; }
  return (lo + hi) / 2;
}

/** Equal-tailed interval on the noncentrality lambda of a statistic x whose cdf is cdf(x; lambda).
 *  Returns { lambda: [lo, hi], truncatedAtZero } or { reason } when a limit lies beyond the Boost domain. */
export function ncpInterval(cdf, level = 0.95) {
  const a = (1 - level) / 2, c0 = cdf(0);
  if (!Number.isFinite(c0)) return { reason: 'interval_not_computed' };
  const lo = c0 <= 1 - a ? 0 : solve(cdf, 1 - a), hi = c0 <= a ? 0 : solve(cdf, a);
  if (Number.isNaN(lo) || Number.isNaN(hi)) return { reason: 'noncentrality_beyond_domain' };
  return { lambda: [lo, hi], truncatedAtZero: c0 <= 1 - a };
}

/** Interval on population (partial) eta squared from an observed F with df1, df2 and n units: lambda = n f^2, so
 *  eta^2 = f^2 / (1 + f^2) = lambda / (lambda + n) (Cohen 1988; Steiger 2004), for one-way and for each term of a
 *  factorial design (n = total units, whatever the other terms; corrected 22 Nov after science review: not
 *  df1 + df2 + 1, which differs from n when the design has more terms). n defaults to df1 + df2 + 1, the one-way n.
 *  The same interval serves eta and omega squared (both estimate the same population quantity). B: the Boost module. */
export function etaSquaredInterval(B, F, df1, df2, level = 0.95, n = df1 + df2 + 1) {
  if (!(F >= 0) || !(df1 > 0) || !(df2 > 0)) return { ci: null, reason: 'interval_not_computed' };
  const r = ncpInterval(l => B.ncf_cdf(F, df1, df2, l), level);
  if (r.reason) return { ci: null, reason: r.reason };
  return { ci: r.lambda.map(l => l / (l + n)), level, lambda: r.lambda, truncatedAtZero: r.truncatedAtZero, method: 'noncentral_f_inversion', conversion: 'lambda_over_lambda_plus_n' };
}

/** Cramer's V interval from Pearson X^2 with df on an r x c table of N: V = sqrt(lambda / (N (m - 1))), m = min(r, c).
 *  Convention: lambda alone, not lambda + df. Smithson 2003 converts with (lambda + df), which matches the expected
 *  value of the sample V^2 (E[X^2] = df + lambda) but never covers V = 0 (its lower limit is at least
 *  sqrt(df / (N (m - 1)))), so it cannot be an interval on the population V that the bias-corrected point estimates.
 *  The population V under the noncentral approximation is sqrt(lambda / (N (m - 1))) (Cohen's w^2 = lambda / N).
 *  V cannot exceed 1, so each limit is held in [0, 1] (R's effectsize::cramers_v does the same).
 *  Note: the interval divides by m - 1 (plain table size), while Bergsma's corrected point (cramersVCorrected) divides
 *  by min(r~ - 1, c~ - 1), the bias-corrected row and column counts; the two denominators differ slightly at small N.
 *  No interval when X^2 lies at or below the lower (1 - level) / 2 point of the central chi-square (X^2 = 0 always
 *  does): the cdf only falls as lambda rises, so no lambda solves the upper limit's equation, and "0 to 0" would
 *  claim a certainty the data do not give (stats-finish-1, N10). ci: null, reason 'chi_square_too_small'. */
export function cramersVInterval(B, chi2, df, N, m, level = 0.95) {
  const cdf = l => B.ncchi2_cdf(chi2, df, l);
  if (cdf(0) <= (1 - level) / 2) return { ci: null, reason: 'chi_square_too_small' };
  const r = ncpInterval(cdf, level);
  if (r.reason) return { ci: null, reason: r.reason };
  return { ci: r.lambda.map(l => Math.min(1, Math.max(0, Math.sqrt(l / (N * (m - 1)))))), level, lambda: r.lambda, truncatedAtZero: r.truncatedAtZero, method: 'noncentral_chi2_inversion', conversion: 'lambda' };
}

/** Bias-corrected Cramer's V (Bergsma 2013, J Korean Stat Soc 42:323). */
export function cramersVCorrected(chi2, N, r, c) {
  const phi2 = Math.max(0, chi2 / N - (r - 1) * (c - 1) / (N - 1));
  const rt = r - (r - 1) ** 2 / (N - 1), ct = c - (c - 1) ** 2 / (N - 1), d = Math.min(rt - 1, ct - 1);
  return d > 0 ? Math.sqrt(phi2 / d) : NaN;
}
