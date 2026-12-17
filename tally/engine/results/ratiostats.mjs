// Tally engine, results: ratio statistics (catalogue row 1.26), as SPSS RATIO STATISTICS gives them, for a
// numerator and a denominator per case (an assessed value and a sale price; a measured and a reference amount).
// MIT, Copyright (c) 2026 Daniel Brady. Clean-room, from the IAAO Standard on Ratio Studies (2013), section 9 and
// appendix B (formulas only):
//   r_i = numerator_i / denominator_i
//   weighted mean = sum(numerator) / sum(denominator)
//   COD = 100 * mean(|r_i - median r|) / median r          (coefficient of dispersion, about the median)
//   PRD = mean r / weighted mean                              (price-related differential)
//   COV mean-centred   = 100 * SD(r) / mean r                 (SD with n - 1)
//   COV median-centred = 100 * sqrt(sum (r_i - median r)^2 / (n - 1)) / median r   (SPSS's median-centred COV)
// Numbers only; no test. Reference: test/refs-sb1.json (NumPy).
//   ratioStats({ numerator, denominator })
// Refusals { ok: false, analysis: 'ratio_statistics', reason }: numerator_missing, denominator_missing (or the list
// reasons of sbkit numbers(): missing_values, values_not_numbers, values_too_large, too_few_values), lengths_differ,
// denominator_not_positive, ratio_overflow (a ratio beyond 1e75), median_not_positive (COD needs a positive median ratio).
import { refuse, numbers, mean, sd, median, plain, sum, minOf, maxOf, allFinite } from './sbkit.mjs';

const ID = 'ratio_statistics';
export function ratioStats(input) {
  const q = plain(input) ? input : {};
  const a = numbers(q.numerator, { min: 2 }), b = numbers(q.denominator, { min: 2 });
  if (a.reason) return refuse(ID, a.reason === 'values_missing' ? 'numerator_missing' : a.reason, { column: 'numerator' });
  if (b.reason) return refuse(ID, b.reason === 'values_missing' ? 'denominator_missing' : b.reason, { column: 'denominator' });
  const x = a.values, y = b.values;
  if (x.length !== y.length) return refuse(ID, 'lengths_differ');
  if (y.some(v => v <= 0)) return refuse(ID, 'denominator_not_positive');
  const r = x.map((v, i) => v / y[i]), n = r.length;
  if (!allFinite(r) || maxOf(r.map(Math.abs)) > 1e75 || !Number.isFinite(sum(x)) || !Number.isFinite(sum(y))) return refuse(ID, 'ratio_overflow');
  const med = median(r), m = mean(r);
  if (!(med > 0)) return refuse(ID, 'median_not_positive');
  const wmean = sum(x) / sum(y);
  const cod = 100 * mean(r.map(v => Math.abs(v - med))) / med;
  const covMedian = 100 * Math.sqrt(sum(r.map(v => (v - med) ** 2)) / (n - 1)) / med;
  return { ok: true, analysis: ID, n, ratios: r, median: med, mean: m, weightedMean: wmean, sd: sd(r), min: minOf(r), max: maxOf(r),
    cod, prd: m / wmean, covMean: 100 * sd(r) / m, covMedian, method: 'iaao_2013' };
}
