// Tally engine, results (nct): the noncentrality at which a noncentral t has a given cdf at t, for the intervals of
// standardised differences (Hedges g, one-sample d, paired d_z; Steiger and Fouladi 1997). MIT, Copyright (c) 2026 Daniel Brady.
// The distribution module (../distributions) answers the noncentral t only for df <= 10,000 and |delta| <= 100
// (its checked domain) and gives NaN outside. Outside, the cdf is integrated here from its definition:
//   T = (Z + delta) / S, S = sqrt(chi2_df / df):  P(T <= t) = E[ Phi(t S - delta) ],
// by 8-point Gauss-Legendre panels over the range of S that holds all but 2e-16 of its mass, with panels no wider than
// half the width of the step of Phi in S (1 / |t|). Uses only the module's normal cdf and chi-squared quantiles.
// If the integral would need too many panels, or anything is not finite, the answer is NaN and the caller gives no
// interval (ci null with ciReason): never a wrong interval.
const GL_X = [0.1834346424956498, 0.525532409916329, 0.7966664774136267, 0.9602898564975363];
const GL_W = [0.362683783378362, 0.3137066458778873, 0.2223810344533745, 0.1012285362903763];
const MAX_PANELS = 60000, TAIL = 1e-16;

export function createNct({ B, Stats }) {
  // P(T <= t) by quadrature; NaN when not computable
  function cdfIntegral(t, df, delta) {
    if (!(df > 0) || !Number.isFinite(t) || !Number.isFinite(delta) || !Number.isFinite(df)) return NaN;
    const sLo = Math.sqrt(B.chi2_quantile(TAIL, df) / df), sHi = Math.sqrt(B.chi2_isf(TAIL, df) / df);
    if (!(sLo >= 0) || !(sHi > sLo) || !Number.isFinite(sHi)) return NaN;
    const panels = Math.max(64, Math.ceil((sHi - sLo) * Math.abs(t) * 2));
    if (panels > MAX_PANELS) return NaN;
    // density of S: 2 (df/2)^(df/2) / Gamma(df/2) s^(df-1) exp(-df s^2 / 2), by logs
    const lc = Math.LN2 + (df / 2) * Math.log(df / 2) - Stats.lnGamma(df / 2), w = (sHi - sLo) / panels;
    const f = s => (s > 0 ? Math.exp(lc + (df - 1) * Math.log(s) - df * s * s / 2) * B.norm_cdf(t * s - delta) : 0);
    let sum = 0;
    for (let i = 0; i < panels; i++) {
      const mid = sLo + (i + 0.5) * w, h = w / 2;
      for (let j = 0; j < 4; j++) sum += GL_W[j] * (f(mid - h * GL_X[j]) + f(mid + h * GL_X[j])) * h;
    }
    return Number.isFinite(sum) ? Math.min(1, Math.max(0, sum)) : NaN;
  }
  // the module inside its domain (unchanged numbers there), the integral outside
  function cdf(t, df, delta) {
    const v = B.nct_cdf(t, df, delta);
    return Number.isFinite(v) ? v : cdfIntegral(t, df, delta);
  }
  // delta with P(T <= t | delta) = target (0 < target < 1); the cdf falls as delta rises. NaN when not computable.
  function solve(t, df, target) {
    // the same search as before the fix round (start t +- 10, steps of 10, bisection to 1e-12), so inside the module's
    // domain the numbers are unchanged; every value is checked, and a value that is not finite ends the search
    // Work cap (crash sweep B1): the first 50 steps are 10 as before (so t within about 500 gives the same bracket and numbers);
    // after that each step doubles and at most 120 steps are tried a side, so a huge t returns NaN (noncentral_t_not_computable) in seconds.
    let lo = t - 10, hi = t + 10, step = 10;
    for (let i = 0; ; i++) { const v = cdf(t, df, lo); if (!Number.isFinite(v) || i > 120) return NaN; if (!(v < target)) break; if (i >= 50) step *= 2; lo -= step; }
    step = 10;
    for (let i = 0; ; i++) { const v = cdf(t, df, hi); if (!Number.isFinite(v) || i > 120) return NaN; if (!(v > target)) break; if (i >= 50) step *= 2; hi += step; }
    for (let i = 0; i < 200 && hi - lo > 1e-12 * (1 + Math.abs(lo)); i++) {
      const m = (lo + hi) / 2, v = cdf(t, df, m);
      if (!Number.isFinite(v)) return NaN;
      if (v > target) lo = m; else hi = m;
    }
    return (lo + hi) / 2;
  }
  // The two noncentrality limits for the interval of a standardised difference at `level`, checked:
  // -> { limits: [lo, hi] } with lo < t < hi, or { limits: null, ciReason }. t: the t statistic (the estimate's own noncentrality).
  function interval(t, df, level) {
    const a = solve(t, df, 1 - (1 - level) / 2), b = solve(t, df, (1 - level) / 2);
    if (!Number.isFinite(a) || !Number.isFinite(b)) return { limits: null, ciReason: 'noncentral_t_not_computable' };
    if (!(a < b) || !(a < t && t < b)) return { limits: null, ciReason: 'noncentral_t_limits_not_consistent' };
    return { limits: [a, b] };
  }
  return { cdf, cdfIntegral, solve, interval };
}
