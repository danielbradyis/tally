// McDonald's omega and split-half reliability, catalogue 15.3. MIT, Copyright (c) 2026 Daniel Brady.
// Written from the published mathematics:
//   Omega:      one common factor fitted by maximum likelihood to the Pearson correlations of the complete rows
//               (mlfactor.mjs; Joreskog 1967). With loadings l_i and error variances t_i on the items' own scale,
//               omega = (sum l)^2 / ((sum l)^2 + sum t) (McDonald 1999, Test Theory, chapter 6): the share of the
//               variance of the sum score that the common factor explains.
//   Fit:        chi-square = (n - 1 - (2k + 5)/6 - 2/3) * minimum of the discrepancy (Bartlett 1950), on
//               ((k - 1)^2 - k - 1)/2 degrees of freedom: the test that one factor is enough.
//   Split-half: A and B are the sums of the two halves. r = Pearson correlation of A and B;
//               Spearman-Brown = 2r/(1 + r) (Spearman 1910; Brown 1910);
//               Guttman = 2 (1 - (var A + var B)/var(A + B)) (Guttman 1945, lambda 4 for the split; Flanagan-Rulon).
//               For up to 20 items every split into halves is also worked out.
// createReliability({ dist }): dist is the loaded distributions module.
// Refusals { ok: false, analysis, reason }: those of common.mjs readTable, and distributions_missing,
// too_few_items_for_factor_model, too_many_items (over 100), too_few_complete_rows, item_without_variation, correlation_matrix_singular,
// not_converged, no_variation, bad_split, numbers_out_of_range. Nothing here throws or returns NaN or Infinity.
import { refuse, readTable, completeRows, covariance, correlation, allFinite } from './common.mjs';
import { mlFactor } from './mlfactor.mjs';

const OMEGA_CONVENTIONS = Object.freeze({
  model: 'one common factor, maximum likelihood on Pearson correlations, uniquenesses kept at or above 0.005; the search starts from three points and keeps the best fit',
  omega: 'omega is for the plain sum of the items on their own scale; omegaStandardized is for the sum after every item is given standard deviation 1',
  fit: 'likelihood-ratio chi-square with Bartlett\'s correction; a small p says one factor does not describe the items, and omega for one factor then misstates the reliability; the test assumes roughly normal answers and is only approximate for few-category or right-or-wrong items',
  missing: 'complete rows only: a respondent with any unanswered item is left out and counted in rowsDropped',
  units: 'one row per respondent; several rows for one respondent are refused',
});
const SPLIT_CONVENTIONS = Object.freeze({
  split: 'odd-even puts the 1st, 3rd, 5th ... item in half a; first-last puts the first half of the items (the larger half when the number is odd) in half a',
  coefficients: 'Spearman-Brown assumes the two halves have equal variance; the Guttman coefficient does not',
  allSplits: 'smallest, mean and largest coefficient over every way of splitting the items into two halves (up to 20 items)',
  missing: 'complete rows only: a respondent with any unanswered item is left out and counted in rowsDropped',
  units: 'one row per respondent; several rows for one respondent are refused',
});
const MAX_ITEMS_ALL_SPLITS = 20;

export function createReliability({ dist } = {}) {
  function omega(rows, options = {}) {
    const A = 'mcdonald_omega';
    const t = readTable(rows, options);
    if (t.error) return refuse(A, t.error, t.extra);
    if (!dist || typeof dist.chi2_sf !== 'function') return refuse(A, 'distributions_missing');
    const k = t.k, c = completeRows(t.x), n = c.length;
    if (k < 3) return refuse(A, 'too_few_items_for_factor_model');
    if (n < k + 2) return refuse(A, 'too_few_complete_rows', { rowsGiven: t.x.length, complete: n, needed: k + 2 });
    const { S, unit } = covariance(c);
    const R = correlation(S);
    if (!R) return refuse(A, 'item_without_variation');
    const fit = mlFactor(R, 1);
    if (fit.error) return refuse(A, fit.error);
    if (!fit.converged) return refuse(A, 'not_converged');
    const sd = S.map((row, i) => Math.sqrt(row[i]) * unit);
    const std = fit.loadings.map(row => row[0]), loadings = std.map((l, i) => l * sd[i]), errorVariances = fit.uniquenesses.map((u, i) => u * sd[i] * sd[i]);
    const ratio = (l, e) => { const top = l.reduce((s, v) => s + v, 0) ** 2; return top / (top + e.reduce((s, v) => s + v, 0)); };
    // the ratio is worked out on loadings divided by the largest standard deviation, so very large values do not overflow
    const big = Math.max(...sd);
    const warnings = [];
    if (std.some(l => l < -1e-12)) warnings.push('negative_loading_check_reverse_keys');
    if (fit.atBound.length > 0) warnings.push('uniqueness_at_lower_bound');
    const df = ((k - 1) * (k - 1) - k - 1) / 2;
    const chi2 = df > 0 ? Math.max(0, (n - 1 - (2 * k + 5) / 6 - 2 / 3) * fit.objective) : null;
    const out = { ok: true, analysis: A, n, k, units: t.units === null ? null : n, rowsGiven: t.x.length, rowsDropped: t.x.length - n, reversed: t.reversed,
      omega: ratio(std.map((l, i) => l * (sd[i] / big)), fit.uniquenesses.map((u, i) => u * (sd[i] / big) ** 2)), omegaStandardized: ratio(std, fit.uniquenesses),
      loadings, errorVariances, loadingsStandardized: std, uniquenesses: fit.uniquenesses.slice(),
      fit: { objective: fit.objective, chi2, df, p: df > 0 ? dist.chi2_sf(chi2, df) : null }, converged: true, iterations: fit.iterations,
      itemsAtLowerBound: fit.atBound, conventions: OMEGA_CONVENTIONS, warnings };
    return allFinite(out) ? out : refuse(A, 'numbers_out_of_range');
  }

  // r, Spearman-Brown and Guttman for the split with membership inA, from the covariance matrix
  function coefficients(S, inA) {
    let va = 0, vb = 0, cab = 0;
    const k = S.length;
    for (let i = 0; i < k; i++) for (let j = 0; j < k; j++) { if (inA[i] && inA[j]) va += S[i][j]; else if (!inA[i] && !inA[j]) vb += S[i][j]; else cab += S[i][j] / 2; }
    const total = va + vb + 2 * cab;
    const r = va > 0 && vb > 0 ? Math.max(-1, Math.min(1, cab / Math.sqrt(va * vb))) : null;
    return { r, spearmanBrown: r !== null && 1 + r > 1e-12 ? 2 * r / (1 + r) : null, guttman: 2 * (1 - (va + vb) / total) };
  }

  function splitHalf(rows, options = {}) {
    const A = 'split_half';
    const t = readTable(rows, options);
    if (t.error) return refuse(A, t.error, t.extra);
    const k = t.k, c = completeRows(t.x), n = c.length;
    const split = options.split === undefined ? 'odd-even' : options.split;
    let a, name;
    if (split === 'odd-even') { name = split; a = Array.from({ length: k }, (_, j) => j).filter(j => j % 2 === 0); }
    else if (split === 'first-last') { name = split; a = Array.from({ length: Math.ceil(k / 2) }, (_, j) => j); }
    else if (Array.isArray(split) && split.length >= 1 && split.length < k && split.every(j => Number.isInteger(j) && j >= 0 && j < k) && new Set(split).size === split.length) { name = 'custom'; a = split.slice().sort((x, y) => x - y); }
    else return refuse(A, 'bad_split');
    if (n < 3) return refuse(A, 'too_few_complete_rows', { rowsGiven: t.x.length, complete: n });
    const { S } = covariance(c);
    let total = 0, trace = 0;
    for (let i = 0; i < k; i++) { trace += S[i][i]; for (let j = 0; j < k; j++) total += S[i][j]; }
    if (!Number.isFinite(total) || !Number.isFinite(trace)) return refuse(A, 'numbers_out_of_range');
    if (!(total > 1e-14 * trace)) return refuse(A, 'no_variation');
    const inA = new Array(k).fill(false); for (const j of a) inA[j] = true;
    const one = coefficients(S, inA);
    if (one.r === null) return refuse(A, 'no_variation');
    const warnings = [];
    if (a.length * 2 !== k) warnings.push('halves_unequal_length');
    if (one.spearmanBrown === null) warnings.push('halves_run_exactly_opposite_no_spearman_brown');
    if (one.r < 0) warnings.push('negative_half_correlation');
    let allSplits = null;
    if (k <= MAX_ITEMS_ALL_SPLITS) {
      // every subset of size floor(k/2); with an even k item 0 is kept in half a so each split is counted once
      const h = Math.floor(k / 2), even = k % 2 === 0, pick = new Array(k).fill(false);
      const acc = { count: 0, g: [Infinity, 0, -Infinity], sb: [Infinity, 0, -Infinity], sbCount: 0 };
      const visit = (start, left) => {
        if (left === 0) {
          const v = coefficients(S, pick); acc.count++;
          acc.g[0] = Math.min(acc.g[0], v.guttman); acc.g[1] += v.guttman; acc.g[2] = Math.max(acc.g[2], v.guttman);
          if (v.spearmanBrown !== null) { acc.sbCount++; acc.sb[0] = Math.min(acc.sb[0], v.spearmanBrown); acc.sb[1] += v.spearmanBrown; acc.sb[2] = Math.max(acc.sb[2], v.spearmanBrown); }
          return;
        }
        for (let j = start; j <= k - left; j++) { pick[j] = true; visit(j + 1, left - 1); pick[j] = false; }
      };
      if (even) { pick[0] = true; visit(1, h - 1); } else visit(0, h);
      const complete = acc.sbCount === acc.count;
      if (!complete) warnings.push('some_splits_without_spearman_brown');
      allSplits = { count: acc.count, guttman: { min: acc.g[0], mean: acc.g[1] / acc.count, max: acc.g[2] },
        spearmanBrown: complete ? { min: acc.sb[0], mean: acc.sb[1] / acc.count, max: acc.sb[2] } : null };
    } else warnings.push('too_many_items_for_every_split');
    const out = { ok: true, analysis: A, n, k, units: t.units === null ? null : n, rowsGiven: t.x.length, rowsDropped: t.x.length - n, reversed: t.reversed,
      split: { name, a, b: Array.from({ length: k }, (_, j) => j).filter(j => !inA[j]) }, r: one.r, spearmanBrown: one.spearmanBrown, guttman: one.guttman,
      allSplits, conventions: SPLIT_CONVENTIONS, warnings };
    return allFinite(out) ? out : refuse(A, 'numbers_out_of_range');
  }

  return Object.freeze({ omega, splitHalf });
}
