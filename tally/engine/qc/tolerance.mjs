// Tolerance intervals, catalogue 22.10: limits that hold at least a share P ("coverage") of a population, with a
// stated confidence. MIT, Copyright (c) 2026 Daniel Brady. Written from the published mathematics:
//   Normal, one-sided:  k = t'_(confidence; n-1, z_P sqrt(n)) / sqrt(n), the noncentral t quantile
//                       (Owen 1968, Technometrics 10:445; Guttman 1970, Statistical Tolerance Regions).
//                       Out of the range of the noncentral t (large n): the same k from the integral over the
//                       standardised mean of a chi-square tail (see oneSidedIntegral).
//   Normal, two-sided:  the exact factor k solves
//                         confidence = 2 * integral_0^inf  Pr( chi2_nu > nu r(z)^2 / k^2 ) sqrt(n) phi(sqrt(n) z) dz,
//                       nu = n - 1, where r(z) solves Phi(z + r) - Phi(z - r) = P
//                       (Wald and Wolfowitz 1946, Ann Math Stat 17:208, exact form; Odeh and Owen 1980, Tables for
//                       Normal Tolerance Limits, Sampling Plans and Screening). No approximation is used.
//   (the one-sided integral is used whenever the noncentral t is out of range; kMethod names it)
//   Normal, two-sided, approximate: Howe 1969 (JASA 64:610), k = z_((1+P)/2) sqrt(nu (1 + 1/n) / chi2_(1-g; nu));
//                       given beside the exact factor for comparison only (the same formula as qc/trend.mjs timePoint).
//   Distribution-free:  Wilks 1941 (Ann Math Stat 12:91): the share of the population between the order statistics
//                       X(r) and X(s) is Beta(s - r, n - s + r + 1), whatever the distribution (continuous).
// createTolerance({ dist }): dist is the loaded distributions module (engine/distributions/module/tally_dist.mjs).
// Bad input gives { error: code }; nothing here returns NaN or Infinity.

const CONVENTIONS = Object.freeze({
  normalTwoSided: 'exact factor from the Wald-Wolfowitz / Odeh-Owen integral, solved numerically; Howe 1969 is given only as the approximate value',
  normalOneSided: 'noncentral t quantile divided by the square root of n; where that is out of range (large n) the same factor is taken from its one-dimensional integral and named in kMethod; left out with a warning only if neither can be worked out',
  sd: 'standard deviation with divisor n - 1',
  units: 'every value must come from a different experimental unit; several values per unit are refused',
});
const NP_CONVENTIONS = Object.freeze({
  rule: 'Wilks 1941 order statistics; the same number of values is trimmed from each end, as many as the confidence allows (the tightest symmetric interval that still reaches the confidence)',
  notReached: 'when even (smallest, largest) does not reach the confidence no interval is given; the confidence that (smallest, largest) does reach is reported',
  ties: 'tied values do not change the rule (the theory assumes a continuous measurement; with ties the stated confidence is a lower bound)',
  units: 'every value must come from a different experimental unit; several values per unit are refused',
});

// Gauss-Legendre nodes and weights on [-1, 1]: roots of the Legendre polynomial by Newton's method on the
// three-term recurrence; weights 2 / ((1 - x^2) P_m'(x)^2).
function gaussLegendre(m) {
  const x = new Array(m), w = new Array(m);
  for (let i = 0; i < Math.ceil(m / 2); i++) {
    let t = Math.cos(Math.PI * (i + 0.75) / (m + 0.5)), dp = 1;
    for (let it = 0; it < 100; it++) {
      let p0 = 1, p1 = t;
      for (let j = 2; j <= m; j++) { const p2 = ((2 * j - 1) * t * p1 - (j - 1) * p0) / j; p0 = p1; p1 = p2; }
      dp = m * (t * p1 - p0) / (t * t - 1);
      const step = p1 / dp;
      t -= step;
      if (Math.abs(step) < 1e-16) break;
    }
    // derivative at the converged root
    let p0 = 1, p1 = t;
    for (let j = 2; j <= m; j++) { const p2 = ((2 * j - 1) * t * p1 - (j - 1) * p0) / j; p0 = p1; p1 = p2; }
    dp = m * (t * p1 - p0) / (t * t - 1);
    x[i] = -t; x[m - 1 - i] = t;
    w[i] = w[m - 1 - i] = 2 / ((1 - t * t) * dp * dp);
  }
  if (m % 2 === 1) x[(m - 1) / 2] = 0;
  return { x, w };
}
const GL = gaussLegendre(24);
const PANELS = 20, UMAX = 9.5; // the standardised mean beyond 9.5 has probability below 1e-20
const INV_SQRT_2PI = 1 / Math.sqrt(2 * Math.PI);
const phi = v => INV_SQRT_2PI * Math.exp(-0.5 * v * v);

// A power of two close to the largest absolute value. Dividing by it is exact, and keeps squares of very large or very
// small values from becoming Infinity or 0.
function unitOf(values) {
  let big = 0;
  for (const e of values) big = Math.max(big, Math.abs(e));
  return big > 0 ? 2 ** Math.max(-1074, Math.min(1023, Math.floor(Math.log2(big)))) : 1;
}

export function createTolerance({ dist } = {}) {
  if (!dist) throw new Error('createTolerance needs the distributions module: createTolerance({ dist })');
  const err = (code, extra = {}) => ({ error: code, ...extra });
  const isProb = p => typeof p === 'number' && p > 0 && p < 1;

  // Half-width r with Phi(z + r) - Phi(z - r) = P. Monotone in r; safeguarded Newton from an upper start.
  function halfWidth(z, P, zCentral, zOne) {
    let lo = 0, hi = Math.abs(z) + zCentral + 1, r = Math.max(zCentral, Math.abs(z) + zOne);
    for (let it = 0; it < 200; it++) {
      // the difference of two tails is used so that no accuracy is lost when both are near 1
      const f = 1 - dist.norm_sf(z + r) - dist.norm_cdf(z - r) - P;
      if (f > 0) hi = r; else lo = r;
      const d = phi(z + r) + phi(z - r);
      let next = d > 0 ? r - f / d : NaN;
      if (!(next > lo && next < hi)) next = 0.5 * (lo + hi);
      if (Math.abs(next - r) <= 4e-16 * Math.max(1, r)) { r = next; break; }
      r = next;
    }
    return r;
  }

  const howe = (n, P, confidence) => {
    const nu = n - 1;
    return dist.norm_quantile((1 + P) / 2) * Math.sqrt((nu * (1 + 1 / n)) / dist.chi2_quantile(1 - confidence, nu));
  };

  // Exact two-sided factor.
  function twoSidedExact(n, P, confidence) {
    const nu = n - 1, rootN = Math.sqrt(n);
    const zCentral = dist.norm_quantile((1 + P) / 2), zOne = dist.norm_quantile(P);
    const h = UMAX / PANELS, wts = [], r2 = [];
    for (let p = 0; p < PANELS; p++) {
      for (let i = 0; i < GL.x.length; i++) {
        const u = h * (p + 0.5 + 0.5 * GL.x[i]); // u = sqrt(n) z
        const r = halfWidth(u / rootN, P, zCentral, zOne);
        wts.push(GL.w[i] * 0.5 * h * 2 * phi(u));
        r2.push(nu * r * r);
      }
    }
    const reached = k => { let s = 0; const k2 = k * k; for (let i = 0; i < wts.length; i++) s += wts[i] * dist.chi2_sf(r2[i] / k2, nu); return s; };
    const g = k => reached(k) - confidence;
    // bracket round the Howe value, then bisection kept with secant steps
    let a = howe(n, P, confidence), b = a;
    if (!(a > 0) || !Number.isFinite(a)) a = b = zCentral;
    let fa = g(a), fb = fa;
    for (let it = 0; it < 200 && fa > 0; it++) { b = a; fb = fa; a *= 0.8; fa = g(a); }
    for (let it = 0; it < 200 && fb < 0; it++) { a = b; fa = fb; b *= 1.25; fb = g(b); }
    if (!(fa <= 0 && fb >= 0)) return null;
    let k = 0.5 * (a + b);
    for (let it = 0; it < 200; it++) {
      let c = fb !== fa ? b - fb * (b - a) / (fb - fa) : 0.5 * (a + b);
      if (!(c > a && c < b) || it % 3 === 2) c = 0.5 * (a + b);
      const fc = g(c);
      k = c;
      if (fc === 0) break;
      if (fc < 0) { a = c; fa = fc; } else { b = c; fb = fc; }
      if (b - a <= 2e-15 * b) { k = 0.5 * (a + b); break; }
    }
    return k;
  }

  function oneSidedNct(n, P, confidence) {
    const delta = dist.norm_quantile(P) * Math.sqrt(n);
    if (dist.why('nct', n - 1, delta) !== null) return null;
    const q = dist.nct_quantile(confidence, n - 1, delta);
    return Number.isFinite(q) ? q / Math.sqrt(n) : null;
  }

  // The same factor without the noncentral t (which is out of range at large n). With Z standard normal,
  // delta = z_P sqrt(n) and S^2 = chi2_nu / nu, k solves  confidence = Pr(Z + delta <= k sqrt(n) S).  For k > 0 and
  // given Z = z this is 1 when z + delta <= 0 and Pr(chi2_nu >= nu (z + delta)^2 / (n k^2)) otherwise, so
  //   confidence = Phi(lo) + integral_lo^hi phi(z) Pr(chi2_nu >= nu (z + delta)^2 / (n k^2)) dz,
  // where [lo, hi] is where that probability is neither 1 nor 0: S lies within 12 / sqrt(2 nu) of 1 (and above 0)
  // except with probability far below 1e-20. Gauss-Legendre panels on [lo, hi], placed afresh for every k.
  // k = 0 exactly when confidence = Phi(-delta); a negative k is minus the factor for (1 - P, 1 - confidence).
  function positiveFactor(n, delta, confidence) {
    const nu = n - 1, rootN = Math.sqrt(n), spread = 12 / Math.sqrt(2 * nu);
    const reached = k => {
      const lo = Math.max(1 - spread, 0) * k * rootN - delta, hi = (1 + spread) * k * rootN - delta;
      const a = Math.max(lo, -UMAX), b = Math.min(hi, UMAX), h = (b - a) / PANELS, k2n = k * k * n;
      let s = dist.norm_cdf(lo);
      if (h > 0) for (let p = 0; p < PANELS; p++) for (let i = 0; i < GL.x.length; i++) {
        const z = a + h * (p + 0.5 + 0.5 * GL.x[i]);
        s += GL.w[i] * 0.5 * h * phi(z) * dist.chi2_sf(nu * (z + delta) * (z + delta) / k2n, nu);
      }
      return s;
    };
    const g = k => reached(k) - confidence;
    // bracket: the factor is near z_P at large n; doubled or halved until the sign changes
    let b = Math.max(Math.abs(delta) / rootN, 1e-3), fb = g(b);
    for (let it = 0; it < 1100 && fb < 0; it++) { b *= 2; fb = g(b); }
    let a = b / 2, fa = g(a);
    for (let it = 0; it < 1100 && fa > 0; it++) { b = a; fb = fa; a /= 2; fa = g(a); }
    if (!(fa <= 0 && fb >= 0) || !Number.isFinite(b) || !(a > 0)) return null;
    let k = 0.5 * (a + b);
    for (let it = 0; it < 300; it++) {
      let c = fb !== fa ? b - fb * (b - a) / (fb - fa) : 0.5 * (a + b);
      if (!(c > a && c < b) || it % 3 === 2) c = 0.5 * (a + b);
      const fc = g(c);
      k = c;
      if (fc === 0) break;
      if (fc < 0) { a = c; fa = fc; } else { b = c; fb = fc; }
      if (b - a <= 2e-15 * b) { k = 0.5 * (a + b); break; }
    }
    return Number.isFinite(k) ? k : null;
  }
  function oneSidedIntegral(n, P, confidence) {
    const delta = dist.norm_quantile(P) * Math.sqrt(n);
    if (!Number.isFinite(delta)) return null;
    const atZero = dist.norm_cdf(-delta); // the confidence that k = 0 reaches
    if (confidence === atZero) return 0;
    if (confidence > atZero) return positiveFactor(n, delta, confidence);
    const mirror = positiveFactor(n, -delta, 1 - confidence);
    return mirror === null ? null : -mirror;
  }

  // oneSidedFactor(n, coverage, confidence, method): 'noncentral t' or 'integral'.
  function oneSidedFactor(n, P, confidence, method) {
    if (!Number.isInteger(n) || n < 2 || !isProb(P) || !isProb(confidence)) return null;
    if (method === 'noncentral t') return oneSidedNct(n, P, confidence);
    if (method === 'integral') return oneSidedIntegral(n, P, confidence);
    return null;
  }
  // The noncentral t where it answers; beyond its range the integral. k is null only when both fail.
  function oneSidedExact(n, P, confidence) {
    const t = oneSidedNct(n, P, confidence);
    if (t !== null) return { k: t, method: 'noncentral t' };
    const i = oneSidedIntegral(n, P, confidence);
    return { k: i, method: i === null ? 'noncentral t' : 'integral' };
  }

  // factors(n, coverage, confidence): the factors alone, for a table.
  function factors(n, coverage, confidence) {
    if (!Number.isInteger(n) || n < 2) return err('too_few_values', { n: Number.isInteger(n) ? n : null, needed: 2 });
    if (!isProb(coverage) || !isProb(confidence)) return err('coverage_and_confidence_must_be_between_0_and_1');
    const warnings = [];
    const kTwo = twoSidedExact(n, coverage, confidence), one = oneSidedExact(n, coverage, confidence), kOne = one.k;
    if (kTwo === null) warnings.push('two_sided_factor_not_found');
    if (kOne === null) warnings.push('one_sided_factor_outside_the_range_that_can_be_computed');
    const kHowe = howe(n, coverage, confidence);
    return { n, df: n - 1, coverage, confidence, kTwoSided: kTwo, kOneSided: kOne, kOneSidedMethod: one.method, kTwoSidedApproximate: Number.isFinite(kHowe) ? kHowe : null, warnings, conventions: CONVENTIONS };
  }

  // Values in, missing ones (null, undefined, NaN, empty text) left out and counted; anything else non-numeric refused.
  function clean(x, unit) {
    const list = Array.isArray(x) ? x : [x];
    if (unit !== undefined && (!Array.isArray(unit) || unit.length !== list.length)) return err('unit_list_must_match_the_values');
    const v = [], seen = new Map();
    let missing = 0;
    for (let i = 0; i < list.length; i++) {
      const e = list[i];
      if (e === null || e === undefined || e === '' || (typeof e === 'number' && Number.isNaN(e))) { missing++; continue; }
      if (typeof e !== 'number' || !Number.isFinite(e)) return err('values_must_be_numbers');
      if (unit !== undefined) {
        const u = unit[i];
        if (u === null || u === undefined || (typeof u === 'number' && Number.isNaN(u))) return err('unit_missing_for_a_value');
        const label = String(u).trim(); // labels are compared as trimmed text: 1, "1" and " 1 " are one unit
        if (label === '') return err('unit_missing_for_a_value');
        seen.set(label, (seen.get(label) || 0) + 1);
      }
      v.push(e);
    }
    if (unit !== undefined && seen.size < v.length) return err('several_values_per_unit_values_are_not_independent', { values: v.length, units: seen.size });
    return { v, missing, units: unit !== undefined ? seen.size : null };
  }

  // normal(x, { coverage, confidence, unit }): mean +/- k sd (two-sided) and mean + k sd, mean - k sd (one-sided bounds).
  function normal(x, options = {}) {
    const { coverage = 0.95, confidence = 0.95, unit } = options || {};
    if (!isProb(coverage) || !isProb(confidence)) return err('coverage_and_confidence_must_be_between_0_and_1');
    const c = clean(x, unit);
    if (c.error) return c;
    const v = c.v, n = v.length;
    if (n < 2) return err('too_few_values', { n, needed: 2 });
    // worked out in units of `scale` (a power of two near the largest absolute value), so that sums and squares of very
    // large or very small values stay in range; put back into the data's unit at the end
    const scale = unitOf(v), w = v.map(e => e / scale);
    const meanW = w.reduce((s, e) => s + e, 0) / n;
    const allEqual = v.every(e => e === v[0]);
    const sdW = allEqual ? 0 : Math.sqrt(w.reduce((s, e) => s + (e - meanW) ** 2, 0) / (n - 1));
    const m = allEqual ? v[0] : meanW * scale;
    const sdRaw = sdW * scale, sd = Number.isFinite(sdRaw) ? sdRaw : null;
    const f = factors(n, coverage, confidence);
    const warnings = [...f.warnings];
    if (c.missing > 0) warnings.push('missing_values_left_out');
    if (n < 5) warnings.push('very_few_values_interval_is_very_wide');
    if (sdW === 0) warnings.push('all_values_equal_no_spread');
    if (c.units === null) warnings.push('assumes_each_value_is_a_separate_unit');
    let tooLarge = sd === null;
    const lim = (k, sign) => {
      if (k === null) return null;
      if (sdW === 0) return m;
      const value = (meanW + sign * k * sdW) * scale;
      if (!Number.isFinite(value)) { tooLarge = true; return null; }
      return value;
    };
    const twoSided = { k: f.kTwoSided, lower: lim(f.kTwoSided, -1), upper: lim(f.kTwoSided, 1), kMethod: 'exact' };
    const oneSided = { k: f.kOneSided, lower: lim(f.kOneSided, -1), upper: lim(f.kOneSided, 1), kMethod: f.kOneSidedMethod };
    const approximate = { k: f.kTwoSidedApproximate, lower: lim(f.kTwoSidedApproximate, -1), upper: lim(f.kTwoSidedApproximate, 1), kMethod: 'Howe 1969' };
    if (tooLarge) warnings.push('a_limit_is_too_large_to_show');
    return {
      method: 'normal_tolerance_interval', n, units: c.units === null ? n : c.units, missing: c.missing, df: n - 1, mean: m, sd, coverage, confidence,
      twoSided, oneSided, approximate,
      warnings, conventions: CONVENTIONS,
    };
  }

  // Confidence that [X(m+1), X(n-m)] holds at least P of the population, and that X(n-m) (or X(m+1)) is a one-sided bound.
  // X(r)..X(s) holds a Beta(s - r, n - s + r + 1) share; with r = m + 1, s = n - m that is Beta(n - 2m - 1, 2m + 2).
  const confTwo = (n, m, P) => dist.beta_sf(P, n - 2 * m - 1, 2 * m + 2);
  const confOne = (n, m, P) => dist.beta_sf(P, n - m, m + 1);

  // smallestN(coverage, confidence): the smallest n for which (smallest, largest) is a two-sided interval, and the
  // largest (or smallest) value a one-sided bound. Two-sided: 1 - n P^(n-1) + (n-1) P^n >= confidence; one-sided: 1 - P^n.
  function smallestN(coverage, confidence) {
    if (!isProb(coverage) || !isProb(confidence)) return err('coverage_and_confidence_must_be_between_0_and_1');
    const CAP = 2 ** 40;
    const first = (ok, start) => { // ok(n) is false then true as n grows; start is the smallest n allowed
      if (ok(start)) return start;
      let hi = 2 * start;
      while (!ok(hi)) { hi *= 2; if (hi > CAP) return null; }
      let lo = hi / 2; // ok(lo) is false
      while (hi - lo > 1) { const mid = Math.floor((lo + hi) / 2); if (ok(mid)) hi = mid; else lo = mid; }
      return hi;
    };
    const two = first(n => confTwo(n, 0, coverage) >= confidence, 2);
    // one-sided: 1 - P^n >= confidence, written with logarithms so that P near 1 loses nothing
    const one = first(n => -Math.expm1(n * Math.log(coverage)) >= confidence, 1);
    const warnings = [];
    if (two === null || one === null) warnings.push('sample_size_needed_is_too_large_to_work_out');
    return {
      coverage, confidence, nTwoSided: two, nOneSided: one,
      confidenceAtNTwoSided: two === null ? null : confTwo(two, 0, coverage),
      confidenceAtNOneSided: one === null ? null : -Math.expm1(one * Math.log(coverage)),
      warnings, conventions: NP_CONVENTIONS,
    };
  }

  // nonparametric(x, { coverage, confidence, unit }): distribution-free interval from the sorted values.
  function nonparametric(x, options = {}) {
    const { coverage = 0.95, confidence = 0.95, unit } = options || {};
    if (!isProb(coverage) || !isProb(confidence)) return err('coverage_and_confidence_must_be_between_0_and_1');
    const c = clean(x, unit);
    if (c.error) return c;
    const s = c.v.slice().sort((a, b) => a - b), n = s.length;
    if (n < 2) return err('too_few_values', { n, needed: 2 });
    const warnings = [];
    if (c.missing > 0) warnings.push('missing_values_left_out');
    if (c.units === null) warnings.push('assumes_each_value_is_a_separate_unit');
    if (new Set(s).size < n) warnings.push('tied_values_stated_confidence_is_a_lower_bound');
    const confidenceMinMax = confTwo(n, 0, coverage), confidenceMax = confOne(n, 0, coverage);
    let m2 = null, m1 = null;
    if (confidenceMinMax >= confidence) { m2 = 0; while (n - 2 * (m2 + 1) - 1 >= 1 && confTwo(n, m2 + 1, coverage) >= confidence) m2++; }
    if (confidenceMax >= confidence) { m1 = 0; while (n - (m1 + 1) >= 1 && confOne(n, m1 + 1, coverage) >= confidence) m1++; }
    const need = smallestN(coverage, confidence);
    if (m2 === null) warnings.push('too_few_values_to_reach_this_confidence_two_sided');
    if (m1 === null) warnings.push('too_few_values_to_reach_this_confidence_one_sided');
    return {
      method: 'distribution_free_tolerance_interval', n, units: c.units === null ? n : c.units, missing: c.missing, coverage, confidence,
      twoSided: m2 === null
        ? { trimEachEnd: null, lower: null, upper: null, confidenceReached: null }
        : { trimEachEnd: m2, lower: s[m2], upper: s[n - 1 - m2], confidenceReached: confTwo(n, m2, coverage) },
      oneSided: m1 === null
        ? { trim: null, lower: null, upper: null, confidenceReached: null }
        : { trim: m1, lower: s[m1], upper: s[n - 1 - m1], confidenceReached: confOne(n, m1, coverage) },
      confidenceMinMax, confidenceLargestAlone: confidenceMax,
      nNeededTwoSided: need.nTwoSided, nNeededOneSided: need.nOneSided,
      warnings, conventions: NP_CONVENTIONS,
    };
  }

  return { factors, normal, nonparametric, smallestN, oneSidedFactor };
}
