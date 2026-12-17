// Tally engine, basictests: 1.18 two variances (F test and Bonett), 1.19 one variance against a claimed value.
// MIT, Copyright (c) 2026 Daniel Brady. Sources and choices: tally/docs/jobs/block-basictests/NOTES.md.
import { TOO_SMALL, SMALLEST, subnormal, sizeReason, spreadReason, resultOk, optionsOf, TOO_LARGE, fin, refuse, readSample, fieldOf, sharedHolder, readOptions, mean, variance, pOf } from './core.mjs';

export function createVariances(B) {
  const zq = p => B.norm_quantile(p);

  /** Two variances, x against y, null ratio var(x) / var(y) = options.ratio (default 1).
   *  f: F = (s1^2 / s2^2) / ratio on n1 - 1, n2 - 1 df; interval for the ratio as R var.test.
   *  bonett: Bonett (2006) interval exp(ln(c s1^2 / s2^2) -+ z se), se^2 = sum (g - (n_i - 3) / n_i) / (n_i - 1), g the
   *  pooled kurtosis about trimmed means (trim 1 / (2 sqrt(n_i - 4)) per sample), c = [n1 / (n1 - z)] / [n2 / (n2 - z)];
   *  its P value is the alpha whose interval has the null ratio as an end (the interval inverted, as Minitab).
   *  Needs n >= 2 per sample for F, n >= 5 for Bonett (else bonett null with bonettReason). */
  function twoVariances(x, y, options = {}) {
    const test = 'two_variances';
    options = optionsOf(options);
    const o = readOptions(options); if (o.reason) return refuse(test, o.reason);
    const ratio0 = options.ratio === undefined ? 1 : options.ratio;
    if (!fin(ratio0) || ratio0 <= 0) return refuse(test, 'bad_ratio');
    const a = readSample(x); if (a.reason) return refuse(test, a.reason, { sample: 1, ...fieldOf(a) });
    const b = readSample(y); if (b.reason) return refuse(test, b.reason, { sample: 2, ...fieldOf(b) });
    if (sharedHolder(a, b)) return refuse(test, 'same_unit_in_both_groups');
    const n1 = a.x.length, n2 = b.x.length;
    if (n1 < 2 || n2 < 2) return refuse(test, 'too_few_values', { n1, n2, needs: 2 });
    const v1 = variance(a.x), v2 = variance(b.x);
    const w1 = spreadReason(v1, a.x), w2 = spreadReason(v2, b.x);
    if (w1) return refuse(test, w1, { sample: 1, n1, n2 });
    if (w2) return refuse(test, w2, { sample: 2, n1, n2 });
    const { alternative, level } = o, alpha = 1 - level, d1 = n1 - 1, d2 = n2 - 1;
    const est = v1 / v2, F = est / ratio0;
    if (!fin(est) || !fin(F)) return refuse(test, TOO_LARGE);
    if (est < SMALLEST || F < SMALLEST) return refuse(test, TOO_SMALL);
    const p = pOf(alternative, B.f_cdf(F, d1, d2), B.f_sf(F, d1, d2));
    const lo = alternative === 'less' ? 0 : est / B.f_quantile(1 - (alternative === 'two-sided' ? alpha / 2 : alpha), d1, d2);
    const hi = alternative === 'greater' ? Infinity : est / B.f_quantile(alternative === 'two-sided' ? alpha / 2 : alpha, d1, d2);
    const out = { ok: true, test, alternative, level, nullRatio: ratio0, n1, n2, nMissing1: a.nMissing, nMissing2: b.nMissing,
      variance1: v1, variance2: v2, ratio: est,
      f: { statistic: F, df1: d1, df2: d2, p, ci: [lo, hi] },
      bonett: null, warnings: ['f_test_needs_normal_data_even_mild_non_normality_misleads_use_bonett'] };
    if (n1 < 5 || n2 < 5) { out.bonettReason = 'needs_5_values_per_sample'; return checked(out, a.x, b.x); }
    const t1 = 1 / (2 * Math.sqrt(n1 - 4)), t2 = 1 / (2 * Math.sqrt(n2 - 4));
    const m1 = trimmedMean(a.x, t1), m2 = trimmedMean(b.x, t2);
    // deviations divided by sqrt(d1 v1 + d2 v2) first (kurtosis has no scale), so fourth powers cannot underflow or overflow
    const sq = Math.sqrt(d1 * v1 + d2 * v2);
    let s4 = 0;
    for (const v of a.x) s4 += ((v - m1) / sq) ** 4;
    for (const v of b.x) s4 += ((v - m2) / sq) ** 4;
    const kurt = (n1 + n2) * s4;
    // kept from review round 1: refused when the unscaled fourth powers overflow (values near 1e77 and above)
    let big = 0;
    for (const v of a.x) big = Math.max(big, Math.abs(v - m1));
    for (const v of b.x) big = Math.max(big, Math.abs(v - m2));
    if (!fin(big ** 4)) return refuse(test, TOO_LARGE);
    if (!fin(sq) || !fin(m1) || !fin(m2) || !fin(s4) || !fin(kurt)) return refuse(test, TOO_LARGE);
    const se2 = (kurt - (n1 - 3) / n1) / d1 + (kurt - (n2 - 3) / n2) / d2;
    if (!(se2 > 0)) { out.bonettReason = 'kurtosis_estimate_too_small'; return checked(out, a.x, b.x); }
    const se = Math.sqrt(se2), nMin = Math.min(n1, n2);
    const lnc = z => Math.log(n1 / (n1 - z)) - Math.log(n2 / (n2 - z));
    const end = (z, sign) => (Math.abs(z) < nMin ? Math.exp(Math.log(est) + lnc(z) + sign * z * se) : null);
    const zTwo = zq(1 - alpha / 2), zOne = zq(1 - alpha);
    const ci = alternative === 'two-sided' ? [end(zTwo, -1), end(zTwo, 1)]
      : alternative === 'greater' ? [end(zOne, -1), Infinity] : [0, end(zOne, 1)];
    // one-sided P for 'greater': 1 - Phi(z*), z* the root of ln(est / ratio0) + ln c(z) - z se = 0 (lower end = ratio0)
    const pUpper = invert(z => Math.log(est / ratio0) + lnc(z) - z * se, nMin);
    const pLower = invert(z => -(Math.log(est / ratio0) + lnc(z)) - z * se, nMin); // upper end = ratio0
    const bp = pOf(alternative, pLower.p, pUpper.p);
    out.bonett = { ci: ci.some(v => v === null) ? null : ci, se, pooledKurtosis: kurt, p: bp,
      trim1: t1, trim2: t2, trimmedMean1: m1, trimmedMean2: m2 };
    if (ci.some(v => v === null)) out.bonett.ciReason = 'level_too_high_for_n';
    if (pUpper.bound || pLower.bound) out.bonett.pIsBound = true;
    return checked(out, a.x, b.x);
  }
  function checked(out, x, y) {
    const f = out.f, bo = out.bonett, alt = out.alternative;
    const ok = resultOk([out.ratio, f.statistic, f.p], f.ci, alt, 0, Infinity)
      && (!bo || resultOk([bo.p, bo.se, bo.pooledKurtosis], bo.ci, alt, 0, Infinity));
    return ok ? out : refuse(out.test, sizeReason(x, y));
  }
  // P = 1 - Phi(z*), z* the root of h nearest 0 (h decreases near 0; c(z) grows without bound as z nears n, so a far
  // root is not the P value): steps of 0.05 out from 0 to the first sign change, then bisection. |z| < min(n), at most 38;
  // no sign change inside that range: the P value is the bound at its end (bound: true).
  function invert(h, nMin) {
    const zmax = Math.min(38, nMin * (1 - 1e-9)), h0 = h(0), d = h0 > 0 ? 1 : -1;
    let z = 0;
    while (Math.abs(z + d * 0.05) < zmax && h(z + d * 0.05) * h0 > 0) z += d * 0.05;
    if (Math.abs(z + d * 0.05) >= zmax) {
      const zEnd = d * zmax;
      if (h(zEnd) * h0 > 0) return { p: B.norm_sf(zEnd), bound: true };
    }
    let lo = Math.min(z, z + d * 0.05), hi = Math.max(z, z + d * 0.05);
    if (Math.abs(hi) > zmax) hi = zmax;
    if (Math.abs(lo) > zmax) lo = -zmax;
    if (h0 === 0) return { p: 0.5, bound: false };
    for (let k = 0; k < 200 && hi - lo > 1e-15; k++) {
      const mid = (lo + hi) / 2;
      if (h(mid) > 0) lo = mid; else hi = mid;
    }
    return { p: B.norm_sf((lo + hi) / 2), bound: false };
  }

  /** One variance against a claimed value (options.variance or options.sd, one of them). Chi-square = (n - 1) s^2 / v0 on
   *  n - 1 df; equal-tailed interval for the variance and for the SD (as EnvStats varTest). n >= 2. */
  function oneVariance(x, options = {}) {
    const test = 'one_variance';
    options = optionsOf(options);
    const o = readOptions(options); if (o.reason) return refuse(test, o.reason);
    const hasV = options.variance !== undefined, hasS = options.sd !== undefined;
    if (hasV === hasS) return refuse(test, hasV ? 'give_variance_or_sd_not_both' : 'no_claimed_value');
    const c = hasV ? options.variance : options.sd;
    if (!fin(c) || c <= 0) return refuse(test, 'claimed_value_not_positive');
    const v0 = hasV ? c : c * c;
    if (!fin(v0)) return refuse(test, TOO_LARGE);
    if (v0 < SMALLEST) return refuse(test, TOO_SMALL);
    const a = readSample(x); if (a.reason) return refuse(test, a.reason, fieldOf(a));
    const n = a.x.length;
    if (n < 2) return refuse(test, 'too_few_values', { n, needs: 2 });
    const v = variance(a.x), df = n - 1, chi2 = df * v / v0, { alternative, level } = o, alpha = 1 - level;
    const w = spreadReason(v, a.x);
    if (w) return refuse(test, w, { n });
    if (!fin(chi2)) return refuse(test, v0 < 1 ? TOO_SMALL : TOO_LARGE);
    if (chi2 < SMALLEST) return refuse(test, TOO_SMALL);
    const p = pOf(alternative, B.chi2_cdf(chi2, df), B.chi2_sf(chi2, df));
    const tail = alternative === 'two-sided' ? alpha / 2 : alpha;
    const lo = alternative === 'less' ? 0 : df * v / B.chi2_quantile(1 - tail, df);
    const hi = alternative === 'greater' ? Infinity : df * v / B.chi2_quantile(tail, df);
    const out = { ok: true, test, alternative, level, n, nMissing: a.nMissing, claimedVariance: v0, variance: v, sd: Math.sqrt(v),
      statistic: chi2, df, p, ci: [lo, hi], ciSD: [Math.sqrt(lo), Math.sqrt(hi)],
      warnings: ['chi_square_variance_test_needs_normal_data_heavy_tails_give_wrong_p'] };
    return resultOk([chi2, p, out.sd], out.ci, alternative, 0, Infinity) && resultOk([], out.ciSD, alternative, 0, Infinity) ? out : refuse(test, sizeReason(a.x));
  }
  return { twoVariances, oneVariance };
}

// mean after cutting g = floor(n trim) values from each end (floating-point product, as R mean(x, trim) and SciPy trim_mean)
export function trimmedMean(x, trim) {
  const s = [...x].sort((p, q) => p - q), n = s.length, g = Math.floor(n * trim);
  return mean(s.slice(g, n - g));
}
