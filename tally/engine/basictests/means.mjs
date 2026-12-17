// Tally engine, basictests: 2.13 Yuen trimmed-means t test (two independent samples), 2.14 one-sample Z test, known sigma.
// MIT, Copyright (c) 2026 Daniel Brady. Sources and choices: tally/docs/jobs/block-basictests/NOTES.md.
import { TOO_SMALL, SMALLEST, subnormal, sizeReason, spreadReason, resultOk, optionsOf, TOO_LARGE, fin, refuse, readSample, fieldOf, sharedHolder, readOptions, mean, variance, pOf } from './core.mjs';

// g = floor(n trim) per tail (floating-point product, as R and engine/results/describe.mjs); the g smallest values are
// set to the (g+1)th smallest and the g largest to the (g+1)th largest; s_w^2 has divisor n - 1 (as WRS2 and SciPy).
function trimmedParts(x, trim) {
  const s = [...x].sort((p, q) => p - q), n = s.length, g = Math.floor(n * trim), h = n - 2 * g;
  const tm = mean(s.slice(g, n - g));
  const w = s.map((v, i) => (i < g ? s[g] : i >= n - g ? s[n - g - 1] : v));
  const sw2 = variance(w);
  return { n, g, h, w, trimmedMean: tm, winsorisedVariance: sw2, d: (n - 1) * sw2 / (h * (h - 1)) };
}

export function createMeans(B) {
  /** Yuen (1974) test: difference of trimmed means x minus y, against options.delta (default 0). trim per tail, 0 up to
   *  (not including) 0.5, default 0.2. se^2 = d1 + d2, d = (n - 1) s_w^2 / (h (h - 1)), Welch-type
   *  df = (d1 + d2)^2 / (d1^2 / (h1 - 1) + d2^2 / (h2 - 1)); interval diff -+ t se. trim 0 is Welch's t test.
   *  As WRS2::yuen and SciPy ttest_ind(trim=, equal_var=False). Needs h = n - 2g >= 2 per sample. */
  function yuen(x, y, options = {}) {
    const test = 'yuen';
    options = optionsOf(options);
    const o = readOptions(options); if (o.reason) return refuse(test, o.reason);
    const trim = options.trim === undefined ? 0.2 : options.trim, delta = options.delta === undefined ? 0 : options.delta;
    if (!fin(trim) || trim < 0 || trim >= 0.5) return refuse(test, 'bad_trim');
    if (!fin(delta)) return refuse(test, 'bad_delta');
    const a = readSample(x); if (a.reason) return refuse(test, a.reason, { sample: 1, ...fieldOf(a) });
    const b = readSample(y); if (b.reason) return refuse(test, b.reason, { sample: 2, ...fieldOf(b) });
    if (sharedHolder(a, b)) return refuse(test, 'same_unit_in_both_groups');
    if (a.x.length < 2 || b.x.length < 2) return refuse(test, 'too_few_values', { n1: a.x.length, n2: b.x.length });
    const p1 = trimmedParts(a.x, trim), p2 = trimmedParts(b.x, trim);
    if (p1.h < 2 || p2.h < 2) return refuse(test, 'too_few_values_after_trimming', { kept1: p1.h, kept2: p2.h, needs: 2 });
    const se2 = p1.d + p2.d;
    if (![p1.trimmedMean, p2.trimmedMean, p1.winsorisedVariance, p2.winsorisedVariance, se2, p1.trimmedMean - p2.trimmedMean].every(fin)) return refuse(test, TOO_LARGE);
    for (const q of [p1, p2]) {
      const w = spreadReason(q.winsorisedVariance, q.w, null);
      if (w || subnormal(q.d)) return refuse(test, w || TOO_SMALL);
    }
    if (!(se2 > 0)) return refuse(test, 'no_spread_after_winsorising');
    // df with d1, d2 divided by the larger first: their squares underflow near 1e-90 (0 / 0) and overflow near 1e154
    const dm = Math.max(p1.d, p2.d), e1 = p1.d / dm, e2 = p2.d / dm;
    const se = Math.sqrt(se2), df = (e1 + e2) * (e1 + e2) / (e1 * e1 / (p1.h - 1) + e2 * e2 / (p2.h - 1));
    const diff = p1.trimmedMean - p2.trimmedMean, t = (diff - delta) / se, { alternative, level } = o, alpha = 1 - level;
    const p = pOf(alternative, B.t_cdf(t, df), B.t_sf(t, df));
    const tc = B.t_quantile(1 - (alternative === 'two-sided' ? alpha / 2 : alpha), df);
    const ci = [alternative === 'less' ? -Infinity : diff - tc * se, alternative === 'greater' ? Infinity : diff + tc * se];
    const part = (q, s) => ({ n: q.n, nMissing: s.nMissing, trimmed: q.g, kept: q.h, trimmedMean: q.trimmedMean, winsorisedVariance: q.winsorisedVariance });
    if (!resultOk([t, df, p, diff, se], ci, alternative, -Infinity, Infinity)) return refuse(test, sizeReason(a.x, b.x));
    return { ok: true, test, alternative, level, trim, delta, sample1: part(p1, a), sample2: part(p2, b),
      difference: diff, se, statistic: t, df, p, ci, notes: ['compares_trimmed_means_not_means'], warnings: [] };
  }

  /** One-sample Z test with a known population SD (options.sigma > 0) against options.mu (default 0):
   *  z = (mean - mu) / (sigma / sqrt(n)); interval mean -+ z(1 - a/2) sigma / sqrt(n). n >= 1.
   *  Warns when sigma equals the sample SD (to 1 part in 1000, so a rounded SD is caught): sigma was then estimated, and the t test is right. */
  function zTest(x, options = {}) {
    const test = 'z_one_sample';
    options = optionsOf(options);
    const o = readOptions(options); if (o.reason) return refuse(test, o.reason);
    const sigma = options.sigma, mu = options.mu === undefined ? 0 : options.mu;
    if (sigma === undefined) return refuse(test, 'no_sigma');
    if (!fin(sigma) || sigma <= 0) return refuse(test, 'sigma_not_positive');
    if (sigma < SMALLEST) return refuse(test, TOO_SMALL);
    if (!fin(mu)) return refuse(test, 'bad_mu');
    const a = readSample(x); if (a.reason) return refuse(test, a.reason, fieldOf(a));
    const n = a.x.length;
    if (n < 1) return refuse(test, 'too_few_values', { n, needs: 1 });
    const m = mean(a.x), se = sigma / Math.sqrt(n), z = (m - mu) / se, { alternative, level } = o, alpha = 1 - level;
    const p = pOf(alternative, B.norm_cdf(z), B.norm_sf(z));
    const zc = B.norm_quantile(1 - (alternative === 'two-sided' ? alpha / 2 : alpha));
    const ci = [alternative === 'less' ? -Infinity : m - zc * se, alternative === 'greater' ? Infinity : m + zc * se];
    if (!fin(m) || !fin(m - mu)) return refuse(test, TOO_LARGE);
    if (se < SMALLEST) return refuse(test, TOO_SMALL);
    if (!resultOk([z, p, se], ci, alternative, -Infinity, Infinity)) return refuse(test, sizeReason(a.x, [mu]));
    const warnings = [];
    if (n > 1) { const sd = Math.sqrt(variance(a.x)); if (Math.abs(sd - sigma) <= 1e-3 * sigma) warnings.push('sigma_equals_sample_sd_use_t_test'); }
    return { ok: true, test, alternative, level, n, nMissing: a.nMissing, mean: m, mu, sigma, se, statistic: z, p, ci, warnings };
  }
  return { yuen, zTest };
}
