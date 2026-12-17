// Tally engine: power and sample size. MIT, Copyright (c) 2026 Daniel Brady.
// Plain JavaScript on the distributions module (Boost.Math in WebAssembly) and tally_mvt. No eval, no dependency.
// Written from the formulas in the papers and textbooks named beside each function, not from any program.
//
//   const P = await loadPower();            // or createPower(dist, mvt) with the loaded modules
//   P.tPower({ design, d, n | n1, n2, alpha, sides, sdRatio })      -> { power, df, ncp } (Welch: exact, method 'welch_exact')
//   P.tN({ design, d, power, alpha, sides, ratio, sdRatio })         -> { nExact, n, n1, n2, power }
//   P.tDetectable({ n, sd, sdDf, alpha, comparisons, power, sides }) -> { detectable: [lo, hi], margin: [lo, hi], sdUpper, df, alphaEach }
//   P.tDetectableCurve({ nFrom, nTo, ...same })                      -> [ tDetectable per whole n ] (bad input: { ok: false, reason })
//   P.anovaPower({ k, n, f } | { means, sd, n | ns })                -> { power, df1, df2, lambda, f }
//   P.anovaN({ k, f, power } | { means, sd, power })                 -> { nExact, n, power }
//   P.fPower({ df1, df2, lambda, alpha })                            -> { power, critical }
//   P.interactionPower({ difference, sd, n | ns, extraTerms })       -> { power, df2, lambda }
//   P.interactionN({ difference, sd, power, extraTerms })            -> { nExact, n, power }
//   P.propPower({ p1, p2, n | n1, n2, alpha, sides })                -> { power }
//   P.propN({ p1, p2, power, ratio, alpha, sides })                  -> { nExact, n1, n2, power }
//   P.corPower({ r, n, alpha, sides })   P.corN({ r, power })        -> { power } | { nExact, n, power }
//   P.survivalHazardRatio({ controlDead, morePer100 })               -> { hazardRatio, treatedDead }
//   P.survivalEvents({ hazardRatio | controlDead + morePer100, power, ratio, method, alpha, sides })
//   P.survivalN({ controlDead, morePer100, power, ratio, method, [accrual, duration, deadBy, dropoutHazard | lostShare] })   -> events, deaths per group, n per group
//   P.survivalPower({ controlDead, morePer100, n | nControl, nTreated | events, ratio, method })
//   P.eachControlPower({ d, nLine, nControls, alpha, sides })        -> { power, df, critical }
//   P.eachControlN({ d, power, alpha, sides })                       -> { n, power }
//   P.eachControlPower/N({ diff, sds: [line, ...controls], nLine, nControls, criticalDf: 'sample' | 'planning' })  (Welch contrasts)
//   P.allContrastsPower({ ncp, corr, df, alpha, sides })             -> { power, error, critical }  (any correlation)
//   P.regressionPower({ u, v, f2 } | { n, p, u, r2, r2Reduced })     P.regressionN({ p, u, r2 | f2, power })
//   P.tostPower({ design, diff, margin | lower, upper, sd | ratio, cv, n | n1, n2, alpha | level | purpose })   P.tostN(...)
//   P.designEffect({ m, icc, nTotal } | { sizes, icc })   P.designEffect3({ unitsPerSubcluster, ... })
//   P.pilotSdUpper({ sd, n, conf })   P.safeguardPower({ dObserved, n1, n2, ciLevel })   P.mdesCluster({ J, n, icc, r2School, r2Pupil, P })
//   P.iccRange({ y: [[...group], ...], conf, plannedClusterSize, interval })   (unequal sizes: n0, Wald exact interval by default, or Searle n0 or Thomas-Hultquist; Smith SE x sqrt(N/(N-1)))
//   P.spearmanPower/N({ r, n })   P.partialCorPower/N({ r, q, n })   P.varianceRatioPower/N({ ratio, n | n1, n2, allocation })
//   P.poissonRatesPower/N({ rate1, rate2, exposure, n | n1, n2, allocation, dispersion })   P.kappaPower/N({ kappa0, kappa1, prevalence | props, raters, n, method, reps, seed })   P.kappaCIN({ kappa0, kappaL, kappaU, prevalence | props, raters, alpha })
//   P.factorialPower/N({ levels: [a, b, ...], term: [0] | [0, 1] ..., f, n (per cell) | nTotal })
//   P.nphPower({ controlHazards, cuts, hazardRatios | delay, hazardRatio, accrual, duration, dropoutHazard, ratio, n, method: 'lakatos' | 'simulation',
//             test: 'logrank' | 'fh' (rho, gamma) | 'rmst' (tau) | 'maxcombo' (weights) })   P.nphN(...)
//   P.nphStatistic({ time, event, group, test, rho, gamma, tau, weights, alpha, sides })     -> { z, p, ... } (the test on data)
//   P.lachinFoulkesN({ controlHazard, hazardRatio, accrual, duration, dropoutHazard, ratio, scale: 'logHazardRatio' | 'difference' })   P.lachinFoulkesPower({ ..., n })
// One-sided directions: t, correlation, Spearman and partial correlation test the sign of the effect as given (a negative r with
// sides 1 gives power near 0); Poisson rates and the variance ratio test in the direction of the effect; kappa refuses kappa1 < kappa0.
// alpha defaults to 0.05, sides to 2, power to 0.8. Bad input gives NaN fields (reason in `why`); nothing throws.
// Results carry codes, never words (the words live in Tally's words files).
import { load as loadDist } from '../distributions/module/tally_dist.mjs';
import { create as createMvt, dunnett_lambdas, GK } from '../distributions/module/tally_mvt.mjs';

export async function loadPower(source) {
  const dist = await loadDist(source);
  return createPower(dist, createMvt(dist));
}

const num = (x) => typeof x === 'number' && Number.isFinite(x);
const pos = (x) => num(x) && x > 0;
const prob = (x) => num(x) && x > 0 && x < 1;
const bad = (why, shape) => Object.freeze({ ...shape, why });
const DF_MAX = 1e4, DELTA_MAX = 100, LAMBDA_MAX = 1e4; // the noncentral guard of tally_dist
const DF_BIG = 1e9; // past this many df the scale S = sqrt(chi2_df / df) is taken as 1 (the normal or chi-squared limit)

// 15-point Gauss-Kronrod sum of f over [a, b] cut into `panels` equal panels (smooth integrands only).
function quad(f, a, b, panels) {
  const w = (b - a) / panels;
  let total = 0;
  for (let p = 0; p < panels; p++) {
    const c = a + (p + 0.5) * w, h = 0.5 * w;
    let s = GK.wk[7] * f(c);
    for (let i = 0; i < 7; i++) s += GK.wk[i] * (f(c - h * GK.x[i]) + f(c + h * GK.x[i]));
    total += s * h;
  }
  return total;
}

// ln Gamma(x), x > 0: Lanczos 1964 with g = 7 and 9 terms (Godfrey's coefficients), about 1e-14 relative.
const LG = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059,
  12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
function lgamma(x) {
  if (x < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * x)) - lgamma(1 - x);
  x -= 1;
  let a = LG[0];
  for (let i = 1; i < 9; i++) a += LG[i] / (x + i);
  const t = x + 7.5;
  return 0.5 * Math.log(2 * Math.PI) + (x + 0.5) * Math.log(t) - t + Math.log(a);
}

// Smallest real x in [lo, hi] with f(x) >= target, f increasing: bisection to 1e-10 relative. NaN if hi falls short.
function solveUp(f, target, lo, hi) {
  if (!(f(hi) >= target)) return NaN;
  if (f(lo) >= target) return lo;
  for (let i = 0; i < 200 && hi - lo > 1e-10 * hi; i++) {
    const m = 0.5 * (lo + hi);
    if (f(m) >= target) hi = m; else lo = m;
  }
  return hi;
}
// Whole n from the real root x of solveUp: the smallest whole n >= ceil(lo) with f(n) >= target, decided by f itself at n - 1
// and n (power-11, 2026-11-19). solveUp stops within 1e-10 x of the root (3e-5 at n = 300,000), so ceil(x) alone was one too
// high when the root lay that close below a whole number, and the 1e-9 guard one too low when it lay within 1e-9 above one.
function wholeUp(f, target, x, lo) {
  const min = Math.ceil(lo);
  let n = Math.max(min, Math.ceil(x - 1e-9));
  for (let i = 0; i < 4 && n - 1 >= min && f(n - 1) >= target; i++) n--;
  for (let i = 0; i < 4 && !(f(n) >= target); i++) n++;
  return n;
}
// Smallest whole number n >= lo with f(n) >= target (f increasing), searching up to hi.
function solveWhole(f, target, lo, hi) {
  if (f(lo) >= target) return lo;
  let step = 1, a = lo, b = lo;
  while (b < hi) { b = Math.min(hi, a + step); if (f(b) >= target) break; a = b; step *= 2; }
  if (!(f(b) >= target)) return NaN;
  while (b - a > 1) { const m = Math.floor((a + b) / 2); if (f(m) >= target) b = m; else a = m; }
  return b;
}

export function createPower(B, M) {
  const Phi = B.norm_cdf, z = B.norm_quantile;
  const common = (o) => {
    const alpha = o.alpha === undefined ? 0.05 : o.alpha, sides = o.sides === undefined ? 2 : o.sides;
    return prob(alpha) && (sides === 1 || sides === 2) ? { alpha, sides } : null;
  };
  const target = (o) => (o.power === undefined ? 0.8 : o.power);

  // P(T > c) for a noncentral t. Beyond the df guard of tally_dist (df > 1e4): T > c is Z + delta > c S with
  // S = sqrt(chi2_df / df), which is within 1e-9 of normal there, mean 1 - 1/(4 df) + 1/(32 df^2) and variance
  // 1/(2 df) - 1/(8 df^2); so P = Phi((delta - c mean) / sqrt(1 + c^2 variance)) (engine-fix-2, 29 Nov 2026: was the
  // limit Phi(delta - c) with a normal critical value, which put n 1 below R power.t.test at df just above 1e4).
  // Beyond the delta guard: 0 / 1 when certain.
  function nctSf(c, df, delta) {
    if (df > DF_MAX) { const m = 1 - 1 / (4 * df) + 1 / (32 * df * df), v = 1 / (2 * df) - 1 / (8 * df * df); return Phi((delta - c * m) / Math.sqrt(1 + c * c * v)); }
    if (Math.abs(delta) <= DELTA_MAX) return B.nct_sf(c, df, delta);
    // T > c is Z > c S - delta with S = sqrt(chi2_df / df). Beyond the guard only a certain answer is given:
    // 1 or 0 when the margin is 9 SDs of Z at the 1e-16 point of S; otherwise NaN, never a guess.
    const far = Math.sqrt((c > 0 ? B.chi2_isf(1e-16, df) : B.chi2_quantile(1e-16, df)) / df);
    if (delta - c * far > 9) return 1;
    const near = Math.sqrt((c > 0 ? B.chi2_quantile(1e-16, df) : B.chi2_isf(1e-16, df)) / df);
    if (c * near - delta > 9) return 0;
    return NaN;
  }
  // The central t critical value at any df (the central t has no guard; past 1e9 it is the normal one).
  const tCrit = (tail, df) => (df > 1e9 ? z(1 - tail) : B.t_isf(tail, df));
  // Power of a t test with critical value from the central t: both rejection tails when sides = 2.
  function tCore(df, ncp, alpha, sides) {
    if (!(df > 0) || !num(ncp)) return NaN;
    const c = tCrit(alpha / sides, df);
    const up = nctSf(c, df, ncp);
    return sides === 2 ? up + nctSf(c, df, -ncp) : up;
  }

  // ---- Welch two-group power, exact (Moser, Stevens and Watts 1989; Moser and Stevens 1992), added 19 November 2026 ----
  // a = SD1^2 / n1, b = SD2^2 / n2, f1 = n1 - 1, f2 = n2 - 1, X_i = f_i s_i^2 / SD_i^2 ~ chi2(f_i). With G = X1 + X2 ~ chi2(f1 + f2)
  // and B = X1 / G ~ Beta(f1 / 2, f2 / 2), independent: s1^2 / n1 + s2^2 / n2 = G k(B), k(B) = a B / f1 + b (1 - B) / f2, and the
  // Satterthwaite df of the sample variances depends on B only. Given B the test rejects when a noncentral t (df f1 + f2,
  // ncp = diff / sqrt(a + b)) passes h(B) = c(B) sqrt((f1 + f2) k(B) / (a + b)), c(B) the t critical value at that df, so
  //   power = int_0^1 Beta(B; f1 / 2, f2 / 2) [P(T' > h(B)) + (two-sided) P(T'(-ncp) > h(B))] dB,
  // the exact power of the Welch test. B = sin^2(theta) removes the endpoint singularity of the Beta density (f_i >= 1).
  function welchExact(n1, n2, a, b, diff, alpha, sides) {
    const f1 = n1 - 1, f2 = n2 - 1, f = f1 + f2, al = f1 / 2, be = f2 / 2, ncp = diff / Math.sqrt(a + b);
    const tail = alpha / sides, logC = Math.log(2) + lgamma(al + be) - lgamma(al) - lgamma(be);
    // theta over the Beta mass from 1e-15 to 1 - 1e-15 (the rest cannot change the power by more than 2e-15)
    const lo = Math.asin(Math.sqrt(B.beta_quantile(1e-15, al, be))), hi = Math.asin(Math.sqrt(B.beta_isf(1e-15, al, be)));
    if (!(hi > lo)) return NaN;
    // f beyond the noncentral guard: P(T' > h) = E Phi(ncp - h S), S = sqrt(chi2_f / f), by quadrature over S (not the normal limit)
    const S = f > DF_MAX ? scaleNodes(f, 8) : null;
    const sfT = (h, d) => {
      if (!S) return nctSf(h, f, d);
      let t = 0;
      for (let j = 0; j < S.s.length; j++) t += S.w[j] * Phi(d - h * S.s[j]);
      return t;
    };
    // The sample df moves fastest where the two variance terms are equal (q1 = q2 at B = x*); with f1 or f2 = 1 that step is
    // sharp, so the integral is split there and each side graded towards x* (review round 1: 16 even panels missed it by 7e-6).
    const xs = b * f1 / (a * f2 + b * f1), ts = Math.min(hi, Math.max(lo, Math.asin(Math.sqrt(xs))));
    const g = (th) => {
      const s = Math.sin(th), c = Math.cos(th), x = s * s;
      const q1 = a * x / f1, q2 = b * (1 - x) / f2, df = (q1 + q2) ** 2 / (q1 * q1 / f1 + q2 * q2 / f2);
      // the central t quantile is used at any df up to 1e9 (the noncentral guard does not apply; z at 1e4 would be off by 2e-4)
      const h = (df > 1e9 ? z(1 - tail) : B.t_isf(tail, df)) * Math.sqrt(f * (q1 + q2) / (a + b));
      const p = sides === 2 ? sfT(h, ncp) + sfT(h, -ncp) : sfT(h, ncp);
      return Math.exp(logC + (2 * al - 1) * Math.log(s) + (2 * be - 1) * Math.log(c)) * p;
    };
    // geometric pieces towards ts on each side (widths halving down to 2^-10 of the side), each integrated by adaptive
    // Gauss-Kronrod (15-point Kronrod against 7-point Gauss, bisect until they agree within 1e-11): review round 2 found a second
    // sharp step where h(B) crosses the noncentrality (large ncp and f), which fixed panels missed by 3e-5.
    const agk = (u, v, depth) => {
      const m = 0.5 * (u + v), hw = 0.5 * (v - u), fm = g(m);
      let k = GK.wk[7] * fm, gs = GK.wg[3] * fm;
      for (let i = 0; i < 7; i++) {
        const fs = g(m - hw * GK.x[i]) + g(m + hw * GK.x[i]);
        k += GK.wk[i] * fs;
        if (i % 2 === 1) gs += GK.wg[(i - 1) / 2] * fs;
      }
      k *= hw; gs *= hw;
      if (!Number.isFinite(k)) return NaN;
      return Math.abs(k - gs) <= 1e-11 || depth >= 40 ? k : agk(u, m, depth + 1) + agk(m, v, depth + 1);
    };
    let total = 0;
    for (const [from, to] of [[lo, ts], [hi, ts]]) {
      if (from === to) continue;
      let u = from;
      for (let k = 1; k <= 10; k++) {
        const v = to + (from - to) / 2 ** k;
        total += agk(Math.min(u, v), Math.max(u, v), 0);
        u = v;
      }
      total += agk(Math.min(u, to), Math.max(u, to), 0);
    }
    return total;
  }

  // ---- t tests (noncentral t; Cohen 1988 ch. 2; Welch: exact, welchExact above) ----
  // design: 'one-sample' | 'paired' (d of the differences) | 'two-sample' | 'welch'.
  // d is the standardised difference; for 'welch' d = difference / SD of group 1 and sdRatio = SD2 / SD1.
  // sides = 1 tests the upper tail (d > 0; a negative d gives power near 0). For 'welch', df is the Satterthwaite df at the planning SDs (a guide only).
  function tPower(o = {}) {
    const shape = { power: NaN, df: NaN, ncp: NaN };
    const c = common(o);
    if (!c) return bad('alpha_or_sides', shape);
    if (!num(o.d)) return bad('effect', shape);
    let df, ncp;
    if (o.design === 'one-sample' || o.design === 'paired') {
      if (!(num(o.n) && o.n > 1)) return bad('n', shape);
      df = o.n - 1; ncp = o.d * Math.sqrt(o.n);
    } else if (o.design === 'two-sample' || o.design === 'welch') {
      const n1 = o.n1 === undefined ? o.n : o.n1, n2 = o.n2 === undefined ? o.n : o.n2;
      if (!(num(n1) && num(n2) && n1 > 1 && n2 > 1)) return bad('n', shape);
      if (o.design === 'two-sample') {
        df = n1 + n2 - 2; ncp = o.d * Math.sqrt(n1 * n2 / (n1 + n2));
      } else {
        const r = o.sdRatio === undefined ? 1 : o.sdRatio;
        if (!pos(r)) return bad('sd_ratio', shape);
        const v1 = 1 / n1, v2 = r * r / n2;
        df = (v1 + v2) ** 2 / (v1 * v1 / (n1 - 1) + v2 * v2 / (n2 - 1));
        ncp = o.d / Math.sqrt(v1 + v2);
      }
    } else return bad('design', shape);
    let power, method;
    if (o.design === 'welch') {
      const n1 = o.n1 === undefined ? o.n : o.n1, n2 = o.n2 === undefined ? o.n : o.n2, r = o.sdRatio === undefined ? 1 : o.sdRatio;
      power = welchExact(n1, n2, 1 / n1, r * r / n2, o.d, c.alpha, c.sides);
      method = 'welch_exact';
      // the Satterthwaite approximation at the planning SDs only where the exact integral cannot compute (labelled)
      if (!Number.isFinite(power)) { power = tCore(df, ncp, c.alpha, c.sides); method = 'welch_satterthwaite_approx'; }
      else power = Math.min(1, Math.max(0, power));
    } else power = tCore(df, ncp, c.alpha, c.sides);
    if (Number.isNaN(power)) return bad(Math.abs(ncp) > DELTA_MAX ? 'noncentrality_outside_domain' : 'not_computed', shape);
    if (method === 'welch_satterthwaite_approx') return { power, df, ncp, method, assumes: ['welch_satterthwaite_approx'] };
    return method ? { power, df, ncp, method } : { power, df, ncp };
  }
  // n for a target power. ratio = n2 / n1 (two groups). nExact is the real-valued n (n1 for two groups).
  function tN(o = {}) {
    const shape = { nExact: NaN, n: NaN, n1: NaN, n2: NaN, power: NaN };
    const c = common(o), want = target(o), ratio = o.ratio === undefined ? 1 : o.ratio;
    if (!c) return bad('alpha_or_sides', shape);
    if (!prob(want) || want <= c.alpha) return bad('power', shape);
    if (!num(o.d) || o.d === 0 || (c.sides === 1 && o.d < 0)) return bad('effect', shape);
    if (!pos(ratio)) return bad('ratio', shape);
    const two = o.design === 'two-sample' || o.design === 'welch';
    if (!two && o.design !== 'one-sample' && o.design !== 'paired') return bad('design', shape);
    const at = (n) => (two ? tPower({ ...o, n: undefined, n1: n, n2: n * ratio }) : tPower({ ...o, n })).power;
    const lo = o.design === 'welch' ? Math.max(2, 2 / ratio) : two ? Math.max(1 + 1e-9, (1 + 1e-9) / ratio, 3 / (1 + ratio)) : 2; // df >= 1: below that the power is not monotone in n
    const nExact = solveUp(at, want, lo, 1e9);
    if (Number.isNaN(nExact)) return bad('not_reached', shape);
    const n1 = wholeUp(at, want, nExact, lo), n2 = two ? Math.ceil(n1 * ratio - 1e-9) : NaN; // n2 from the whole n1, to keep the ratio
    const power = (two ? tPower({ ...o, n: undefined, n1, n2 }) : tPower({ ...o, n: n1 })).power;
    return two ? { nExact, n: n1, n1, n2, power } : { nExact, n: n1, n1: NaN, n2: NaN, power };
  }

  // ---- Detectable difference for a planned n (inverse of tPower), added 19 November 2026 ----
  // Two-sample t, equal n per group, df 2(n - 1), alphaEach = alpha / comparisons (Bonferroni). margin = t_{1 - alphaEach / sides}(df)
  // sd sqrt(2 / n) (half-width of the interval for one pair); detectable = the true difference with the given power from the
  // noncentral t (root of tCore in the ncp, not the central-t sum (t_a + t_b) sd sqrt(2 / n)). The range [lo, hi] uses sd and its
  // one-sided 80% upper limit sdUpper = sd sqrt(sdDf / chi2_0.20(sdDf)) (Browne 1995); without sdDf, hi = lo. Bad input:
  // { ok: false, reason }; a difference past the noncentral guard (ncp > 100) gives reason 'not_computed', also inside a curve.
  // sides 1 uses the one-sided critical value t_{1 - alphaEach}(df) for the margin, matching the one-sided test.
  function detectableSetup(o) {
    const alpha = o.alpha === undefined ? 0.05 : o.alpha, power = o.power === undefined ? 0.8 : o.power;
    const comparisons = o.comparisons === undefined ? 1 : o.comparisons, sides = o.sides === undefined ? 2 : o.sides;
    if (!prob(alpha)) return { reason: 'alpha' };
    if (!(Number.isInteger(comparisons) && comparisons >= 1)) return { reason: 'comparisons' };
    if (!(sides === 1 || sides === 2)) return { reason: 'sides' };
    const alphaEach = alpha / comparisons;
    if (!prob(power) || power <= alphaEach) return { reason: 'power' }; // at zero difference the power is alphaEach (either sides)
    if (!pos(o.sd)) return { reason: 'sd' };
    if (o.sdDf !== undefined && !(num(o.sdDf) && o.sdDf >= 1)) return { reason: 'sd_df' };
    const sdUpper = o.sdDf === undefined ? o.sd : o.sd * Math.sqrt(o.sdDf / B.chi2_quantile(0.2, o.sdDf));
    if (!pos(sdUpper)) return { reason: 'sd_df' };
    return { alpha, power, sides, alphaEach, sdUpper };
  }
  function detectableAt(n, sd, s) {
    if (!(num(n) && n >= 2)) return { ok: false, reason: 'n' };
    const df = 2 * (n - 1), k = Math.sqrt(2 / n);
    const crit = tCrit(s.alphaEach / s.sides, df); // as tCore
    const ncp = solveUp((x) => tCore(df, x, s.alphaEach, s.sides), s.power, 0, DELTA_MAX);
    if (!num(crit) || Number.isNaN(ncp)) return { ok: false, reason: 'not_computed' };
    return {
      ok: true, n, detectable: [ncp * k * sd, ncp * k * s.sdUpper], margin: [crit * k * sd, crit * k * s.sdUpper], sdUpper: s.sdUpper,
      df, alphaEach: s.alphaEach, method: 'noncentral_t', assumes: ['normal_errors', 'equal_variances', 'equal_n', 'bonferroni'],
    };
  }
  function tDetectable(o = {}) {
    const s = detectableSetup(o);
    if (s.reason) return { ok: false, reason: s.reason };
    return detectableAt(o.n, o.sd, s);
  }
  function tDetectableCurve(o = {}) {
    const s = detectableSetup(o);
    if (s.reason) return { ok: false, reason: s.reason };
    const { nFrom, nTo } = o;
    if (!(Number.isInteger(nFrom) && Number.isInteger(nTo) && nFrom >= 2 && nTo >= nFrom && nTo - nFrom <= 10000)) return { ok: false, reason: 'n' };
    const out = [];
    for (let n = nFrom; n <= nTo; n++) out.push(detectableAt(n, o.sd, s));
    return out;
  }

  // ---- F tests (noncentral F) ----
  function fPower(o = {}) {
    const shape = { power: NaN, critical: NaN };
    const alpha = o.alpha === undefined ? 0.05 : o.alpha;
    if (!prob(alpha)) return bad('alpha_or_sides', shape);
    if (!pos(o.df1) || !pos(o.df2) || !(num(o.lambda) && o.lambda >= 0)) return bad('df_or_lambda', shape);
    // beyond the guard the limit F = chi-squared / df1 is used for the critical value too, so lambda = 0 gives alpha exactly
    const tLarge = o.df1 === 1 && o.df2 > DF_MAX; // one numerator df beyond the guard: the two-sided t test (tCore), not the chi-squared limit
    const critical = tLarge ? tCrit(alpha / 2, o.df2) ** 2
      : o.df2 > DF_BIG && o.df1 <= DF_MAX ? B.chi2_isf(alpha, o.df1) / o.df1 : B.f_isf(alpha, o.df1, Math.min(o.df2, 1e9));
    let power;
    if (o.df1 > DF_MAX) return bad('df_outside_domain', shape);
    else if (o.lambda > LAMBDA_MAX) {
      // Beyond the guard: df1 = 1 is a t test; otherwise 1 only when certain (the noncentral chi-squared numerator
      // is 9 of its SDs above the critical value at the 1e-16 point of the denominator), else no answer.
      if (o.df1 === 1) power = tCore(o.df2, Math.sqrt(o.lambda), alpha, 2);
      else {
        const d2 = Math.min(o.df2, 1e9), s2 = B.chi2_isf(1e-16, d2) / d2;
        power = (o.df1 + o.lambda - o.df1 * critical * s2) / Math.sqrt(2 * (o.df1 + 2 * o.lambda)) > 9 ? 1 : NaN;
      }
      if (Number.isNaN(power)) return bad('noncentrality_outside_domain', shape);
    }
    else if (tLarge) power = tCore(o.df2, Math.sqrt(o.lambda), alpha, 2);
    else if (o.df2 > DF_BIG) power = B.ncchi2_sf(o.df1 * critical, o.df1, o.lambda); // df2 -> infinity: df1 F -> chi-squared
    else if (o.df2 > DF_MAX) { // beyond the guard of the noncentral F: F > c is chi2'_df1(lambda) > df1 c S^2, averaged over S = sqrt(chi2_df2 / df2)
      const S = scaleNodes(o.df2, 8); power = 0;
      for (let k = 0; k < S.s.length; k++) power += S.w[k] * B.ncchi2_sf(o.df1 * critical * S.s[k] * S.s[k], o.df1, o.lambda);
    }
    else power = B.ncf_sf(critical, o.df1, o.df2, o.lambda);
    return Number.isNaN(power) ? bad('not_computed', shape) : { power, critical };
  }

  // One-way ANOVA (Cohen 1988 ch. 8): lambda = f^2 N, or from the means: lambda = sum n_i (m_i - weighted mean)^2 / sd^2.
  function anovaPower(o = {}) {
    const shape = { power: NaN, df1: NaN, df2: NaN, lambda: NaN, f: NaN };
    let k, N, lambda;
    if (Array.isArray(o.means)) {
      k = o.means.length;
      const ns = Array.isArray(o.ns) ? o.ns : o.means.map(() => o.n);
      if (k < 2 || ns.length !== k || !o.means.every(num) || !ns.every((v) => num(v) && v >= 1) || !pos(o.sd)) return bad('means_sd_or_n', shape);
      N = ns.reduce((a, b) => a + b, 0);
      const grand = o.means.reduce((a, m, i) => a + m * ns[i], 0) / N;
      lambda = o.means.reduce((a, m, i) => a + ns[i] * (m - grand) ** 2, 0) / (o.sd * o.sd);
    } else {
      k = o.k;
      if (!(Number.isInteger(k) && k >= 2) || !(num(o.n) && o.n >= 1) || !(num(o.f) && o.f >= 0)) return bad('k_n_or_f', shape);
      N = k * o.n; lambda = o.f * o.f * N;
    }
    const df1 = k - 1, df2 = N - k;
    if (!(df2 > 0)) return bad('n', shape);
    const r = fPower({ df1, df2, lambda, alpha: o.alpha });
    return r.why ? bad(r.why, shape) : { power: r.power, df1, df2, lambda, f: Math.sqrt(lambda / N) };
  }
  function anovaN(o = {}) { // equal group sizes
    const shape = { nExact: NaN, n: NaN, power: NaN };
    const want = target(o), alpha = o.alpha === undefined ? 0.05 : o.alpha;
    if (!prob(alpha)) return bad('alpha_or_sides', shape);
    if (!prob(want) || want <= alpha) return bad('power', shape);
    const at = (n) => anovaPower({ ...o, ns: undefined, n }).power;
    const probe = anovaPower({ ...o, ns: undefined, n: 2 });
    if (probe.why) return bad(probe.why, shape);
    if (!(probe.lambda > 0)) return bad('effect', shape);
    const nExact = solveUp(at, want, 1 + 1 / (probe.df1 + 1), 1e9); // from df2 = 1
    if (Number.isNaN(nExact)) return bad('not_reached', shape);
    const n = wholeUp(at, want, nExact, 2);
    return { nExact, n, power: at(n) };
  }

  // Two-by-two interaction in a linear model (for example sex by treatment): the contrast
  // m11 - m12 - m21 + m22 = difference (the difference between the two differences), residual SD sd,
  // cell sizes ns = [n11, n12, n21, n22] (or n for all four). lambda = difference^2 / (sd^2 sum 1/n_ij),
  // df1 = 1, df2 = N - 4 - extraTerms (other model terms, default 0). Scheffe 1959 sec. 4.1; Cohen 1988 ch. 8.
  function interactionPower(o = {}) {
    const shape = { power: NaN, df2: NaN, lambda: NaN };
    const ns = Array.isArray(o.ns) ? o.ns : [o.n, o.n, o.n, o.n], extra = o.extraTerms === undefined ? 0 : o.extraTerms;
    if (ns.length !== 4 || !ns.every((v) => num(v) && v >= 1)) return bad('n', shape);
    if (!num(o.difference) || !pos(o.sd)) return bad('effect', shape);
    if (!(Number.isInteger(extra) && extra >= 0)) return bad('extra_terms', shape);
    const df2 = ns[0] + ns[1] + ns[2] + ns[3] - 4 - extra;
    if (!(df2 > 0)) return bad('n', shape);
    const lambda = (o.difference / o.sd) ** 2 / ns.reduce((a, v) => a + 1 / v, 0);
    const r = fPower({ df1: 1, df2, lambda, alpha: o.alpha });
    return r.why ? bad(r.why, shape) : { power: r.power, df2, lambda, assumes: ['normal_errors', 'equal_variances'] };
  }
  function interactionN(o = {}) { // n per cell, equal cells
    const shape = { nExact: NaN, n: NaN, power: NaN };
    const want = target(o), alpha = o.alpha === undefined ? 0.05 : o.alpha, extra = o.extraTerms === undefined ? 0 : o.extraTerms;
    if (!prob(alpha)) return bad('alpha_or_sides', shape);
    if (!prob(want) || want <= alpha) return bad('power', shape);
    if (!num(o.difference) || o.difference === 0 || !pos(o.sd)) return bad('effect', shape);
    if (!(Number.isInteger(extra) && extra >= 0)) return bad('extra_terms', shape);
    const at = (n) => interactionPower({ ...o, ns: undefined, n }).power;
    const nExact = solveUp(at, want, (5 + extra) / 4, 1e9) // from df2 = 1;
    if (Number.isNaN(nExact)) return bad('not_reached', shape);
    const n = wholeUp(at, want, nExact, Math.max(2, (5 + extra) / 4));
    return { nExact, n, power: at(n), assumes: ['normal_errors', 'equal_variances'] };
  }

  // ---- two proportions: the z test with the pooled SE under the null (the chi-squared test without
  // continuity correction), normal approximation (Fleiss, Levin and Paik 2003, sec. 4.2). Both tails when sides = 2.
  function propPower(o = {}) {
    const shape = { power: NaN };
    const c = common(o);
    if (!c) return bad('alpha_or_sides', shape);
    const n1 = o.n1 === undefined ? o.n : o.n1, n2 = o.n2 === undefined ? o.n : o.n2;
    if (!prob(o.p1) || !prob(o.p2)) return bad('proportion', shape);
    if (!pos(n1) || !pos(n2)) return bad('n', shape);
    const pb = (n1 * o.p1 + n2 * o.p2) / (n1 + n2);
    const se0 = Math.sqrt(pb * (1 - pb) * (1 / n1 + 1 / n2)), se1 = Math.sqrt(o.p1 * (1 - o.p1) / n1 + o.p2 * (1 - o.p2) / n2);
    const zc = z(1 - c.alpha / c.sides), diff = Math.abs(o.p1 - o.p2);
    const power = Phi((diff - zc * se0) / se1) + (c.sides === 2 ? Phi((-diff - zc * se0) / se1) : 0);
    return { power, method: 'pooled_z_normal_approx' };
  }
  function propN(o = {}) { // ratio = n2 / n1
    const shape = { nExact: NaN, n1: NaN, n2: NaN, power: NaN };
    const c = common(o), want = target(o), ratio = o.ratio === undefined ? 1 : o.ratio;
    if (!c) return bad('alpha_or_sides', shape);
    if (!prob(want) || want <= c.alpha) return bad('power', shape);
    if (!prob(o.p1) || !prob(o.p2) || o.p1 === o.p2) return bad('proportion', shape);
    if (!pos(ratio)) return bad('ratio', shape);
    const at = (n) => propPower({ ...o, n: undefined, n1: n, n2: n * ratio }).power;
    const nExact = solveUp(at, want, 1e-6, 1e12);
    if (Number.isNaN(nExact)) return bad('not_reached', shape);
    const n1 = wholeUp(at, want, nExact, 1e-6), n2 = Math.ceil(n1 * ratio - 1e-9);
    return { nExact, n1, n2, power: propPower({ ...o, n: undefined, n1, n2 }).power, method: 'pooled_z_normal_approx' };
  }

  // ---- correlation (Pearson r against 0): Fisher's z. The test is the t test of r, so the critical r is
  // tc / sqrt(tc^2 + n - 2); z(r) is taken as normal with mean atanh(rho) + rho / (2 (n - 1)) (Fisher 1921's
  // bias term) and SD 1 / sqrt(n - 3). An approximation, as in Cohen 1988 ch. 3.
  function corPower(o = {}) {
    const shape = { power: NaN };
    const c = common(o);
    if (!c) return bad('alpha_or_sides', shape);
    if (!(num(o.r) && Math.abs(o.r) < 1)) return bad('effect', shape);
    if (!(num(o.n) && o.n > 3)) return bad('n', shape);
    const tc = tCrit(c.alpha / c.sides, o.n - 2);
    const zc = Math.atanh(Math.sqrt(tc * tc / (tc * tc + o.n - 2)));
    const zr = Math.atanh(o.r) + o.r / (2 * (o.n - 1)), s = Math.sqrt(o.n - 3);
    const power = c.sides === 2 ? Phi((Math.abs(zr) - zc) * s) + Phi((-Math.abs(zr) - zc) * s) : Phi((zr - zc) * s);
    return { power, method: 'fisher_z_approx' };
  }
  function corN(o = {}) {
    const shape = { nExact: NaN, n: NaN, power: NaN };
    const c = common(o), want = target(o);
    if (!c) return bad('alpha_or_sides', shape);
    if (!prob(want) || want <= c.alpha) return bad('power', shape);
    if (!(num(o.r) && Math.abs(o.r) < 1) || o.r === 0 || (c.sides === 1 && o.r < 0)) return bad('effect', shape);
    const at = (n) => corPower({ ...o, n }).power;
    const nExact = solveUp(at, want, 4, 1e12);
    if (Number.isNaN(nExact)) return bad('not_reached', shape);
    const n = wholeUp(at, want, nExact, 4);
    return { nExact, n, power: at(n), method: 'fisher_z_approx' };
  }

  // ---- two-group survival, sized by events (log-rank test) ----
  // From the two plain numbers of the fly questions: controlDead = share of controls dead by the end (0 to 1),
  // morePer100 = how many more out of 100 must die to matter (negative: fewer). ASSUMPTION `proportional_hazards`:
  // S_treated(t) = S_control(t)^HR at every t, so HR = ln(1 - treatedDead) / ln(1 - controlDead).
  function survivalHazardRatio(o = {}) {
    const shape = { hazardRatio: NaN, treatedDead: NaN };
    if (!prob(o.controlDead) || !num(o.morePer100)) return bad('proportion', shape);
    const treatedDead = o.controlDead + o.morePer100 / 100;
    if (!prob(treatedDead)) return bad('proportion', shape);
    return { hazardRatio: Math.log1p(-treatedDead) / Math.log1p(-o.controlDead), treatedDead, assumes: ['proportional_hazards'] };
  }
  // The log-rank drift per sqrt(event), ratio = nTreated / nControl:
  //   'schoenfeld' (Schoenfeld 1981, 1983): |ln HR| sqrt(ratio) / (1 + ratio)
  //   'freedman'   (Freedman 1982):         |HR - 1| sqrt(ratio) / (1 + ratio HR)
  function drift(hr, ratio, method) {
    if (method === 'schoenfeld') return Math.abs(Math.log(hr)) * Math.sqrt(ratio) / (1 + ratio);
    if (method === 'freedman') return Math.abs(hr - 1) * Math.sqrt(ratio) / (1 + ratio * hr);
    return NaN;
  }
  function survivalSetup(o, shape) {
    const c = common(o), ratio = o.ratio === undefined ? 1 : o.ratio, method = o.method === undefined ? 'schoenfeld' : o.method;
    if (!c) return bad('alpha_or_sides', shape);
    if (!pos(ratio)) return bad('ratio', shape);
    if (method !== 'schoenfeld' && method !== 'freedman') return bad('method', shape);
    let hr = o.hazardRatio, treatedDead = NaN;
    if (o.controlDead !== undefined || o.morePer100 !== undefined) {
      const h = survivalHazardRatio(o);
      if (h.why) return bad(h.why, shape);
      hr = h.hazardRatio; treatedDead = h.treatedDead;
    }
    if (!pos(hr) || hr === 1) return bad('effect', shape);
    return { ...c, ratio, method, hr, treatedDead, k: drift(hr, ratio, method) };
  }
  // Deaths needed: D = (z_{1 - alpha/sides} + z_power)^2 / drift^2 (the closed form; the far tail is ignored).
  function survivalEvents(o = {}) {
    const shape = { events: NaN, eventsExact: NaN, hazardRatio: NaN };
    const s = survivalSetup(o, shape), want = target(o);
    if (s.why) return s;
    if (!prob(want) || want <= s.alpha) return bad('power', shape);
    const eventsExact = ((z(1 - s.alpha / s.sides) + z(want)) / s.k) ** 2;
    return { events: Math.ceil(eventsExact - 1e-9), eventsExact, hazardRatio: s.hr, method: s.method, assumes: ['proportional_hazards'] };
  }
  // Chance a subject's death is seen, psi(l) = l / (l + eta) [1 - (exp(-(l + eta)(T - R)) - exp(-(l + eta) T)) / ((l + eta) R)]
  // (Lachin and Foulkes 1986, eq. for exponential survival, uniform entry over R, study length T, loss at hazard eta);
  // R = 0 gives l / (l + eta) (1 - exp(-(l + eta) T)).
  const seenChance = (eta, R, T) => (l) => {
    const s = l + eta;
    const seen = R > 0 ? 1 - (Math.exp(-s * (T - R)) - Math.exp(-s * T)) / (s * R) : 1 - Math.exp(-s * T);
    return l / s * seen;
  };
  // Staggered entry and loss to follow-up for the survival-by-events rows. Used when any of accrual, dropoutHazard,
  // lostShare, duration, deadBy is given (duration is then required). duration T = time from the first entry to the end; accrual R = entry spread uniformly over [0, R];
  // deadBy (default T) = the follow-up time at which controlDead applies (no loss); loss: dropoutHazard eta per unit
  // time, or lostShare = share lost by deadBy if none died, eta = -ln(1 - lostShare) / deadBy. ASSUMPTION
  // `exponential_survival`: lc = -ln(1 - controlDead) / deadBy, lt = HR lc. With R = 0, eta = 0, deadBy = T this is
  // the all-followed case exactly. Returns null when no such option is given, else the per-group chance of a seen death.
  function followSetup(o, s) {
    if (o.accrual === undefined && o.dropoutHazard === undefined && o.lostShare === undefined && o.duration === undefined && o.deadBy === undefined) return null;
    const T = o.duration, R = o.accrual === undefined ? 0 : o.accrual, deadBy = o.deadBy === undefined ? T : o.deadBy;
    if (!pos(T) || !(num(R) && R >= 0 && R <= T) || !pos(deadBy)) return { why: 'times' };
    if (o.dropoutHazard !== undefined && o.lostShare !== undefined) return { why: 'dropout' };
    const eta = o.lostShare !== undefined ? (num(o.lostShare) && o.lostShare >= 0 && o.lostShare < 1 ? -Math.log1p(-o.lostShare) / deadBy : NaN)
      : o.dropoutHazard === undefined ? 0 : o.dropoutHazard;
    if (!(num(eta) && eta >= 0)) return { why: 'dropout' };
    if (!prob(o.controlDead)) return { why: 'proportion' };
    const lc = -Math.log1p(-o.controlDead) / deadBy, lt = lc * s.hr, psi = seenChance(eta, R, T);
    return { pC: psi(lc), pT: psi(lt), dropoutHazard: eta, controlHazard: lc, treatedHazard: lt };
  }
  const FOLLOW_ASSUMES = ['proportional_hazards', 'exponential_survival', 'uniform_accrual', 'dropout_same_in_both_groups'];
  // Total n = deaths / (share expected to die). ASSUMPTION `all_followed_to_end` (no accrual or loss options): every
  // subject is followed to the end, with no loss and no staggered entry, so a control dies with probability controlDead.
  // With the options above the shares are the chances of a seen death, psi, as gsDesign::nSurv(method = 'Schoenfeld' | 'Freedman').
  function survivalN(o = {}) {
    const shape = { events: NaN, eventsExact: NaN, hazardRatio: NaN, nExact: NaN, n: NaN, nControl: NaN, nTreated: NaN, deathsControl: NaN, deathsTreated: NaN, power: NaN };
    if (o.controlDead === undefined || o.morePer100 === undefined) return bad('proportion', shape);
    const e = survivalEvents(o);
    if (e.why) return bad(e.why, shape);
    const s = survivalSetup(o, shape), f = followSetup(o, s);
    if (f && f.why) return bad(f.why, shape);
    const pC = f ? f.pC : o.controlDead, pT = f ? f.pT : s.treatedDead;
    const nExact = e.eventsExact * (1 + s.ratio) / (pC + s.ratio * pT);
    const nControl = Math.ceil(nExact / (1 + s.ratio) - 1e-9), nTreated = Math.ceil(nExact * s.ratio / (1 + s.ratio) - 1e-9);
    const deathsControl = nControl * pC, deathsTreated = nTreated * pT;
    return { events: e.events, eventsExact: e.eventsExact, hazardRatio: s.hr, treatedDead: s.treatedDead, nExact, n: nControl + nTreated, nControl, nTreated,
      deathsControl, deathsTreated, power: Phi(s.k * Math.sqrt(deathsControl + deathsTreated) - z(1 - s.alpha / s.sides)),
      ...(f ? { seenControl: pC, seenTreated: pT, dropoutHazard: f.dropoutHazard, controlHazard: f.controlHazard } : {}),
      method: s.method, assumes: f ? FOLLOW_ASSUMES : ['proportional_hazards', 'all_followed_to_end'] };
  }
  // Power from the deaths (events), or from the group sizes and the two shares (with the follow-up options of
  // survivalN when given). One tail, as the closed form.
  function survivalPower(o = {}) {
    const shape = { power: NaN, events: NaN, hazardRatio: NaN };
    let ratio = o.ratio, events = o.events, f = null;
    const nC = o.nControl === undefined ? o.n : o.nControl, nT = o.nTreated === undefined ? o.n : o.nTreated;
    if (events === undefined) {
      if (!pos(nC) || !pos(nT)) return bad('n', shape);
      ratio = nT / nC;
    }
    const s = survivalSetup({ ...o, ratio }, shape);
    if (s.why) return s;
    if (events === undefined) {
      if (Number.isNaN(s.treatedDead)) return bad('proportion', shape);
      f = followSetup(o, s);
      if (f && f.why) return bad(f.why, shape);
      events = f ? nC * f.pC + nT * f.pT : nC * o.controlDead + nT * s.treatedDead;
    }
    if (!pos(events)) return bad('events', shape);
    return { power: Phi(s.k * Math.sqrt(events) - z(1 - s.alpha / s.sides)), events, hazardRatio: s.hr, method: s.method,
      assumes: o.events !== undefined ? ['proportional_hazards'] : f ? FOLLOW_ASSUMES : ['proportional_hazards', 'all_followed_to_end'] };
  }

  // ---- "differs from each of the controls" (intersection-union test; Berger 1982) ----
  // One line against k controls in a one-way layout with a pooled SD: the line counts only if every contrast
  // is significant in the same direction, each at the unadjusted level alpha (sides 2: |t_i| > t_{1 - alpha/2},
  // all with one sign). d[i] = (line mean - control i mean) / SD. The k statistics are a noncentral
  // multivariate t with the shared-line correlation rho_ij = l_i l_j (tally_mvt's dunnett_lambdas, the line
  // in the place of the shared group): T_i = (l_i Z0 + sqrt(1 - l_i^2) E_i + delta_i) / S, so
  //   P(all T_i > c) = E_S E_Z0 prod_i Phi((delta_i + l_i Z0 - c S) / sqrt(1 - l_i^2)),
  // a two-dimensional integral done by Gauss-Kronrod panels (Dunnett and Sobel 1955's reduction, noncentral).
  function allBeyond(c, lam, delta, df) {
    if (lam.length === 1) return nctSf(c, df > DF_BIG ? Infinity : df, delta[0]); // one control: T is one noncentral t
    const root = lam.map((l) => Math.sqrt(1 - l * l));
    // The integrand in Z0 steps over a width of about root_i / l_i (a control far larger than the line: l_i near 1),
    // so the panels scale with the largest l_i / root_i (34 to 4000); 34 fixed panels were 1e-5 off at 9,000 controls.
    const zPanels = Math.min(4000, Math.max(34, Math.ceil(17 * Math.max(...lam.map((l, i) => Math.abs(l) / Math.max(root[i], 1e-12))))));
    const inner = (s) => quad((x) => {
      let p = Math.exp(-0.5 * x * x) / Math.sqrt(2 * Math.PI);
      for (let i = 0; i < lam.length && p > 0; i++) p *= Phi((delta[i] + lam[i] * x - c * s) / root[i]);
      return p;
    }, -8.5, 8.5, zPanels);
    if (df > DF_BIG) return inner(1); // S = 1: the multivariate normal limit
    if (df > DF_MAX) { const S = scaleNodes(df, 8); let t = 0; for (let k = 0; k < S.s.length; k++) t += S.w[k] * inner(S.s[k]); return t; }
    const lo = Math.sqrt(B.chi2_quantile(1e-15, df) / df), hi = Math.sqrt(B.chi2_isf(1e-15, df) / df);
    const h = df / 2, logC = Math.log(2) + h * Math.log(h) - lgamma(h);
    return quad((s) => Math.exp(logC + (df - 1) * Math.log(s) - h * s * s) * inner(s), lo, hi, 24);
  }
  function eachControlSetup(o, shape) {
    const c = common(o);
    if (!c) return bad('alpha_or_sides', shape);
    const nc = Array.isArray(o.nControls) ? o.nControls : null;
    const k = nc ? nc.length : 0;
    const d = Array.isArray(o.d) ? o.d : nc ? nc.map(() => o.d) : null;
    if (!k || k > 50 || !d || d.length !== k || !d.every(num)) return bad('effect', shape);
    if (!(num(o.nLine) && o.nLine >= 1) || !nc.every((v) => num(v) && v >= 1)) return bad('n', shape);
    const df = o.nLine + nc.reduce((a, b) => a + b, 0) - (k + 1);
    if (!(df >= 1)) return bad('n', shape);
    const lam = dunnett_lambdas(o.nLine, nc);
    if (!lam) return bad('n', shape);
    return { ...c, k, df, lam, delta: d.map((v, i) => v / Math.sqrt(1 / o.nLine + 1 / nc[i])) };
  }
  function eachControlPower(o = {}) {
    const shape = { power: NaN, df: NaN, critical: NaN };
    if (o.sds !== undefined) return eachControlWelchPower(o, shape);
    const s = eachControlSetup(o, shape);
    if (s.why) return s;
    const critical = tCrit(s.alpha / s.sides, s.df);
    let power = allBeyond(critical, s.lam, s.delta, s.df);
    if (s.sides === 2) power += allBeyond(critical, s.lam, s.delta.map((v) => -v), s.df);
    return Number.isFinite(power) ? { power: Math.min(1, Math.max(0, power)), df: s.df, critical } : bad('not_computed', shape);
  }
  // Whole n per group (the line and every control the same) for a target power; d as in eachControlPower, k = d.length.
  function eachControlN(o = {}) {
    const shape = { n: NaN, power: NaN };
    const c = common(o), want = target(o);
    if (!c) return bad('alpha_or_sides', shape);
    if (!prob(want) || want <= c.alpha) return bad('power', shape);
    const e = o.sds !== undefined ? o.diff : o.d; // with sds: raw differences and Welch contrasts
    if (o.sds !== undefined && (!Array.isArray(o.sds) || !Array.isArray(e) || o.sds.length !== e.length + 1 || !o.sds.every(pos))) return bad('sds', shape);
    if (!Array.isArray(e) || !e.length || e.length > 50 || !e.every((v) => num(v) && v !== 0)) return bad('effect', shape);
    if (e.some((v) => v * e[0] < 0) || (c.sides === 1 && e[0] < 0)) return bad('effect_directions', shape);
    if (o.criticalDf !== undefined && (o.sds === undefined || (o.criticalDf !== 'sample' && o.criticalDf !== 'planning'))) return bad('criticalDf', shape);
    const at = (n) => eachControlPower({ ...o, nLine: n, nControls: e.map(() => n) }).power;
    const n = solveWhole(at, want, 2, 1e7);
    return Number.isNaN(n) ? bad('not_reached', shape) : { n, power: at(n), ...(o.sds !== undefined ? { method: o.criticalDf === 'planning' ? 'welch_planning_df_approx' : 'welch_sample_df' } : {}) };
  }

  // ---- each control with unequal variances (Welch contrasts), added 19 November 2026 ----
  // diff[i] = line mean - control i mean (raw units); sds = [SD line, SD control 1, ..., SD control k]. Contrast i is the
  // Welch statistic T_i = (Ybar_L - Ybar_i) / sqrt(sL^2 / nL + s_i^2 / n_i), the line SD estimated from the line only.
  // With aL = SD_L / sqrt(nL), b_i = SD_i / sqrt(n_i), uL = sL^2 / SD_L^2 ~ chi2(nL - 1) / (nL - 1), u_i likewise, independent:
  //   P(all T_i > c_i) = E_uL E_Z0 prod_i E_ui Phi((diff_i + aL Z0 - c_i sqrt(aL^2 uL + b_i^2 u_i)) / b_i)   (exact),
  // because given uL and the line mean the k contrasts are independent. The critical c_i = t_{1 - alpha/sides} at the
  // Satterthwaite df of the planning SDs (criticalDf: 'planning', labelled approx), or by default (criticalDf: 'sample', added
  // 2026-11-19) at the Satterthwaite df of the sample SDs at each node, as the Welch test itself: then the power is exact.
  // nodes and weights for S = sqrt(chi2_df / df). Beyond 1e9 df: S = 1. Between the noncentral guard (1e4) and 1e9 the
  // weights are rescaled to sum to 1 (the density's constant loses digits there); up to the guard they are as they were.
  function scaleNodes(df, panels) {
    if (df > DF_BIG) return { s: [1], w: [1] };
    if (df > DF_MAX) {
      const sd = 1 / Math.sqrt(2 * df), lo = 1 - 9 * sd, h = df / 2, s = [], w = [];
      gkNodes(lo, 1 + 9 * sd, panels, (x, wt) => { s.push(x); w.push(wt * Math.exp((df - 1) * Math.log(x) - h * (x * x - 1))); });
      const total = w.reduce((a, b) => a + b, 0);
      return { s, w: w.map(v => v / total) };
    }
    const lo = Math.sqrt(B.chi2_quantile(1e-15, df) / df), hi = Math.sqrt(B.chi2_isf(1e-15, df) / df);
    const h = df / 2, logC = Math.log(2) + h * Math.log(h) - lgamma(h), s = [], w = [];
    gkNodes(lo, hi, panels, (x, wt) => { s.push(x); w.push(wt * Math.exp(logC + (df - 1) * Math.log(x) - h * x * x)); });
    return { s, w };
  }
  function gkNodes(a, b, panels, put) {
    const width = (b - a) / panels;
    for (let p = 0; p < panels; p++) {
      const c = a + (p + 0.5) * width, hh = 0.5 * width;
      put(c, GK.wk[7] * hh);
      for (let i = 0; i < 7; i++) { put(c - hh * GK.x[i], GK.wk[i] * hh); put(c + hh * GK.x[i], GK.wk[i] * hh); }
    }
  }
  // sample = true: the critical value of contrast i at each node is t at the Satterthwaite df of the sample variances
  // (aL^2 uL, b_i^2 u_i), the df the Welch test itself uses, so the integral is the exact power of that test.
  function allBeyondWelch(diff, aL, b, c, dfL, dfs, sample, alphaTail) {
    const SL = scaleNodes(dfL, 8), SI = dfs.map((df) => scaleNodes(df, 8)), Z = { x: [], w: [] };
    const thr = diff.map((_, i) => SL.s.map((sl) => {
      const vL = aL * aL * sl * sl;
      return SI[i].s.map((si) => {
        const vi = b[i] * b[i] * si * si, se = Math.sqrt(vL + vi);
        if (!sample) return c[i] * se;
        const df = (vL + vi) ** 2 / (vL * vL / dfL + vi * vi / dfs[i]);
        return tCrit(alphaTail, df) * se;
      });
    }));
    // The integrand in Z0 steps over a width of about b_i / aL: panels scale with aL / min b (12 to 400).
    const zPanels = Math.min(400, Math.max(12, Math.ceil(4 * aL / Math.min(...b))));
    gkNodes(-8.5, 8.5, zPanels, (x, wt) => { Z.x.push(x); Z.w.push(wt * Math.exp(-0.5 * x * x) / Math.sqrt(2 * Math.PI)); });
    let total = 0;
    for (let a = 0; a < SL.s.length; a++) {
      for (let q = 0; q < Z.x.length; q++) {
        let prod = SL.w[a] * Z.w[q];
        for (let i = 0; i < diff.length && prod > 0; i++) {
          const m = diff[i] + aL * Z.x[q], S = SI[i], t = thr[i][a];
          let p = 0;
          for (let j = 0; j < S.s.length; j++) p += S.w[j] * Phi((m - t[j]) / b[i]);
          prod *= p;
        }
        total += prod;
      }
    }
    return total;
  }
  function eachControlWelchPower(o, shape) {
    const c = common(o);
    if (!c) return bad('alpha_or_sides', shape);
    const nc = Array.isArray(o.nControls) ? o.nControls : null, k = nc ? nc.length : 0;
    if (!k || k > 20 || !Array.isArray(o.diff) || o.diff.length !== k || !o.diff.every(num)) return bad('effect', shape);
    if (!Array.isArray(o.sds) || o.sds.length !== k + 1 || !o.sds.every(pos)) return bad('sds', shape);
    if (!(num(o.nLine) && o.nLine >= 2) || !nc.every((v) => num(v) && v >= 2)) return bad('n', shape);
    const aL = o.sds[0] / Math.sqrt(o.nLine), b = nc.map((v, i) => o.sds[i + 1] / Math.sqrt(v));
    const df = b.map((bi, i) => (aL * aL + bi * bi) ** 2 / (aL ** 4 / (o.nLine - 1) + bi ** 4 / (nc[i] - 1)));
    const critical = df.map((v) => tCrit(c.alpha / c.sides, v));
    const mode = o.criticalDf === undefined ? 'sample' : o.criticalDf;
    if (mode !== 'sample' && mode !== 'planning') return bad('criticalDf', shape);
    const sample = mode === 'sample', at = c.alpha / c.sides, dfs = nc.map((v) => v - 1);
    let power = allBeyondWelch(o.diff, aL, b, critical, o.nLine - 1, dfs, sample, at);
    if (c.sides === 2) power += allBeyondWelch(o.diff.map((v) => -v), aL, b, critical, o.nLine - 1, dfs, sample, at);
    // df and critical: the planning-SD values (exact critical values when criticalDf is 'planning'; a guide only with 'sample').
    return Number.isFinite(power) ? { power: Math.min(1, Math.max(0, power)), df, critical, method: sample ? 'welch_sample_df' : 'welch_planning_df_approx', assumes: ['normal_errors'] }
      : bad('not_computed', shape);
  }

  // ---- all of k correlated t statistics beyond the critical value, any correlation (added 19 November 2026) ----
  // T_i = (Z_i + ncp_i) / S, Z ~ N(0, corr), S = sqrt(chi2_df / df) (df Infinity: S = 1), one critical value c = t_{1 - alpha/sides}(df).
  // P(all T_i > c) = E_S P(Z_i > c S - ncp_i for all i): Genz and Bretz (2009) separation of variables with S as one more
  // coordinate, randomised Richtmyer lattice (12 shifts, fixed seed), as tally_mvt's mvt_cdf with limits that move with S.
  // Sides 2 adds P(all T_i < -c). For contrasts against one shared group with any design, or any correlated set of contrasts.
  function allContrastsPower(o = {}) {
    const shape = { power: NaN, error: NaN, critical: NaN };
    const c = common(o);
    if (!c) return bad('alpha_or_sides', shape);
    const R = o.corr, d = o.ncp, k = Array.isArray(d) ? d.length : 0, df = o.df;
    if (!k || k > 100 || !d.every(num)) return bad('effect', shape);
    if (!(df === Infinity || (num(df) && df >= 1))) return bad('df', shape);
    if (!Array.isArray(R) || R.length !== k) return bad('corr', shape);
    const L = [];
    for (let i = 0; i < k; i++) {
      if (!Array.isArray(R[i]) || R[i].length !== k || !R[i].every(num) || Math.abs(R[i][i] - 1) > 1e-10) return bad('corr', shape);
      L.push(new Float64Array(k));
      for (let j = 0; j <= i; j++) {
        if (!(Math.abs(R[i][j] - R[j][i]) <= 1e-10)) return bad('corr', shape);
        let s = R[i][j];
        for (let m = 0; m < j; m++) s -= L[i][m] * L[j][m];
        if (i === j) { if (!(s > 1e-12)) return bad('corr_not_positive_definite', shape); L[i][i] = Math.sqrt(s); } else L[i][j] = s / L[j][j];
      }
    }
    const finite = df !== Infinity && df <= DF_BIG, critical = finite ? B.t_isf(c.alpha / c.sides, df) : z(1 - c.alpha / c.sides);
    if (k === 1) {
      const power = c.sides === 2 ? nctSf(critical, finite ? df : Infinity, d[0]) + nctSf(critical, finite ? df : Infinity, -d[0]) : nctSf(critical, finite ? df : Infinity, d[0]);
      return Number.isFinite(power) ? { power, error: 0, critical } : bad('not_computed', shape);
    }
    const dims = k - 1 + (finite ? 1 : 0), M = 12, maxN = Math.floor(2e6 / (M * k));
    const root = [], primesList = [];
    for (let p = 2; primesList.length < dims; p++) if (primesList.every((q) => p % q)) primesList.push(p);
    for (const p of primesList) root.push(Math.sqrt(p));
    let seed = 20261119 >>> 0;
    const rand = () => { seed ^= seed << 13; seed >>>= 0; seed ^= seed >>> 17; seed ^= seed << 5; seed >>>= 0; return seed / 4294967296; };
    const shift = Array.from({ length: M }, () => root.map(() => rand()));
    const y = new Float64Array(k), w = new Float64Array(dims);
    const one = (sign) => {
      const s = finite ? Math.sqrt(B.chi2_quantile(Math.min(1 - 1e-16, Math.max(1e-16, w[dims - 1])), df) / df) : 1;
      let f = 1;
      for (let i = 0; i < k; i++) {
        let t = 0;
        for (let j = 0; j < i; j++) t += L[i][j] * y[j];
        const lo = Phi((critical * s - sign * d[i] - t) / L[i][i]), e = 1 - lo; // P(Z_i beyond the moving limit | earlier)
        if (!(e > 0)) return 0;
        f *= e;
        if (i < k - 1) y[i] = z(Math.min(1 - 1e-16, Math.max(1e-300, lo + w[i] * e)));
      }
      return f;
    };
    const sums = new Float64Array(M);
    let done = 0, value = NaN, error = Infinity;
    for (let n = 512; ; n = done) {
      for (let m = 0; m < M; m++) for (let i = done + 1; i <= done + n; i++) {
        for (let j = 0; j < dims; j++) { const v = i * root[j] + shift[m][j]; w[j] = Math.abs(2 * (v - Math.floor(v)) - 1); }
        sums[m] += one(1) + (c.sides === 2 ? one(-1) : 0);
      }
      done += n;
      value = 0;
      for (let m = 0; m < M; m++) value += sums[m] / done / M;
      let ss = 0;
      for (let m = 0; m < M; m++) ss += (sums[m] / done - value) ** 2;
      error = 3.5 * Math.sqrt(ss / (M * (M - 1)));
      if (!Number.isFinite(value)) return bad('not_computed', shape);
      if (error <= 1e-5 || 2 * done > maxN) break;
    }
    return { power: Math.min(1, Math.max(0, value)), error, critical, method: 'genz_bretz_qmc' };
  }


  // ---- catalogue 26.2 (regression, equivalence), 26.3, 26.7 to 26.9, and Lachin-Foulkes survival ----
  // Cohen 1988 ch. 9: the F test of u predictors added to a model with p predictors in n subjects.
  // f2 = (R2 full - R2 reduced) / (1 - R2 full); error df v = n - p - 1; lambda = f2 (u + v + 1) (the fixed-predictor form, as pwr.f2.test).
  // Give { u, v, f2 } or { n, p, u (default p), r2, r2Reduced (default 0) }.
  function regressionSetup(o, shape) {
    let u = o.u, v = o.v, f2 = o.f2;
    if (v === undefined && o.n !== undefined) {
      const p = o.p === undefined ? o.u : o.p;
      if (!(Number.isInteger(p) && p >= 1) || !(num(o.n) && o.n > p + 1)) return bad('n_or_predictors', shape);
      if (u === undefined) u = p;
      if (!(Number.isInteger(u) && u >= 1 && u <= p)) return bad('n_or_predictors', shape);
      v = o.n - p - 1;
    }
    if (f2 === undefined && o.r2 !== undefined) {
      const red = o.r2Reduced === undefined ? 0 : o.r2Reduced;
      if (!(num(o.r2) && o.r2 > 0 && o.r2 < 1) || !(num(red) && red >= 0 && red < o.r2)) return bad('r2', shape);
      f2 = (o.r2 - red) / (1 - o.r2);
    }
    if (!pos(u) || !pos(v) || !(num(f2) && f2 >= 0)) return bad('u_v_or_f2', shape);
    const c = common({ alpha: o.alpha, sides: 2 });
    if (!c) return bad('alpha_or_sides', shape);
    return { u, v, f2, alpha: c.alpha };
  }
  function regressionPower(o = {}) {
    const shape = { power: NaN, lambda: NaN, f2: NaN, u: NaN, v: NaN };
    const s = regressionSetup(o, shape);
    if (s.why) return s;
    const lambda = s.f2 * (s.u + s.v + 1);
    const r = fPower({ df1: s.u, df2: s.v, lambda, alpha: s.alpha });
    return r.why ? bad(r.why, shape) : { power: r.power, lambda, f2: s.f2, u: s.u, v: s.v, critical: r.critical, assumes: ['normal_errors', 'equal_variances', 'fixed_predictors'] };
  }
  // Whole n for a target power (default 0.8), with p, u and r2 or f2 as above (no n, no v).
  function regressionN(o = {}) {
    const shape = { n: NaN, power: NaN };
    const want = target(o);
    if (!prob(want)) return bad('power', shape);
    const p = o.p === undefined ? o.u : o.p;
    if (!(Number.isInteger(p) && p >= 1)) return bad('n_or_predictors', shape);
    const at = (n) => regressionPower({ ...o, n, p, u: o.u === undefined ? p : o.u, v: undefined }).power;
    if (regressionPower({ ...o, n: p + 2, p, u: o.u === undefined ? p : o.u, v: undefined }).why) return regressionPower({ ...o, n: p + 2, p, u: o.u === undefined ? p : o.u, v: undefined });
    const n = solveWhole(at, want, p + 2, 1e8);
    return Number.isNaN(n) ? bad('not_reached', shape) : { n, power: at(n), assumes: ['normal_errors', 'equal_variances', 'fixed_predictors'] };
  }

  // Equivalence by two one-sided t tests (TOST; Schuirmann 1987), exact power (Phillips 1990, by integrating over the SD estimate):
  //   P(reject both) = E_w [ max(0, Phi((U - delta)/(sigma a) - t w) - Phi((L - delta)/(sigma a) + t w)) ],  w = sqrt(chi2_df / df),
  // a = standard-error factor of the design, t = the t quantile at 1 - alpha (each test at alpha, so the interval is 1 - 2 alpha).
  // Level: alpha (per side), or level (interval, 0.90 or 0.95), or purpose 'clinical' (0.95, the default) | 'bioequivalence' (0.90).
  // design: 'parallel' (n per group, allocation = n2 / n1; `ratio` is the geometric mean ratio on the log scale), 'paired' (pairs; also one sample), 'crossover' (2 x 2, n per sequence, within-subject SD).
  // Raw scale: { diff, margin | lower, upper, sd }. Log scale: { ratio, cv, lowerRatio = 0.8, upperRatio = 1.25 }
  // (sd = sqrt(ln(1 + cv^2)), diff = ln ratio, limits = ln of the ratio limits).
  function tostSetup(o, shape) {
    let alpha = o.alpha;
    if (alpha === undefined) {
      if (o.level !== undefined) alpha = (1 - o.level) / 2;
      else if (o.purpose === undefined || o.purpose === 'clinical') alpha = 0.025;
      else if (o.purpose === 'bioequivalence') alpha = 0.05;
      else return bad('purpose', shape);
    }
    if (!prob(alpha) || alpha >= 0.5) return bad('alpha_or_level', shape);
    let diff, lower, upper, sd;
    if (o.cv !== undefined || o.ratio !== undefined) {
      const lo = o.lowerRatio === undefined ? 0.8 : o.lowerRatio, up = o.upperRatio === undefined ? 1.25 : o.upperRatio;
      if (!pos(o.cv) || !pos(o.ratio) || !pos(lo) || !pos(up) || !(lo < up)) return bad('log_scale_input', shape);
      sd = Math.sqrt(Math.log1p(o.cv * o.cv)); diff = Math.log(o.ratio); lower = Math.log(lo); upper = Math.log(up);
      // paired: cv is the within-subject CV (as PowerTOST's design "paired"), so the SD of the differences of the logs
      // is sqrt(2) times the within-subject log SD (cv was read as the CV of the differences: power 0.87 for 0.56)
      if (o.design === 'paired') sd *= Math.SQRT2;
    } else {
      diff = o.diff === undefined ? 0 : o.diff; sd = o.sd;
      lower = o.lower === undefined ? (pos(o.margin) ? -o.margin : NaN) : o.lower; upper = o.upper === undefined ? o.margin : o.upper;
      if (!num(diff) || !pos(sd) || !num(lower) || !num(upper) || !(lower < upper)) return bad('margin_or_sd', shape);
    }
    return { alpha, diff, lower, upper, sd };
  }
  function tostDesign(o, n, shape) { // -> { a, df } for the group sizes
    const design = o.design === undefined ? 'parallel' : o.design;
    if (design === 'parallel') {
      const n1 = o.n1 !== undefined ? o.n1 : n, n2 = o.n2 !== undefined ? o.n2 : n * (o.allocation === undefined ? 1 : o.allocation);
      if (!(num(n1) && n1 >= 1) || !(num(n2) && n2 >= 1) || n1 + n2 < 3) return bad('n', shape);
      return { a: Math.sqrt(1 / n1 + 1 / n2), df: n1 + n2 - 2, n1, n2 };
    }
    if (design === 'paired') return num(n) && n >= 2 ? { a: Math.sqrt(1 / n), df: n - 1, n1: n, n2: NaN } : bad('n', shape);
    if (design === 'crossover') {
      const n1 = o.n1 !== undefined ? o.n1 : n, n2 = o.n2 !== undefined ? o.n2 : n;
      if (!(num(n1) && n1 >= 1) || !(num(n2) && n2 >= 1) || n1 + n2 < 3) return bad('n', shape);
      return { a: Math.sqrt((1 / n1 + 1 / n2) / 2), df: n1 + n2 - 2, n1, n2 };
    }
    return bad('design', shape);
  }
  function tostCore(s, a, df) {
    const sa = s.sd * a, up = (s.upper - s.diff) / sa, lo = (s.lower - s.diff) / sa;
    const tc = tCrit(s.alpha, df);
    const wStar = (up - lo) / (2 * tc);                    // beyond it the interval is empty
    const wLo = df > DF_MAX ? 1 - 12 / Math.sqrt(2 * df) : Math.sqrt(B.chi2_quantile(1e-17, df) / df);
    const wHi = Math.min(wStar, df > DF_MAX ? 1 + 12 / Math.sqrt(2 * df) : Math.sqrt(B.chi2_isf(1e-17, df) / df));
    if (!(wHi > wLo)) return 0;
    const half = df / 2, logC = Math.log(2) + half * Math.log(half) - lgamma(half);
    const f = (w) => { // density of w times the conditional power
      const dens = Math.exp(logC + (df - 1) * Math.log(w) - half * w * w);
      const inner = Phi(up - tc * w) - Phi(lo + tc * w);
      return inner > 0 ? dens * inner : 0;
    };
    return quad(f, wLo, wHi, 96);
  }
  // Assumptions of the t-based TOST: normal data (log-normal when ratio / cv are given; for paired, the differences), one SD
  // shared by the groups or periods (not paired), and for the crossover no carry-over.
  const tostAssumes = (o) => { const d = o.design === undefined ? 'parallel' : o.design;
    return [o.ratio !== undefined || o.cv !== undefined ? 'log_normal_data' : 'normal_data', ...(d === 'paired' ? [] : ['equal_variances']), ...(d === 'crossover' ? ['no_carryover'] : [])]; };
  function tostPower(o = {}) {
    const shape = { power: NaN, alpha: NaN, df: NaN };
    const s = tostSetup(o, shape);
    if (s.why) return s;
    const d = tostDesign(o, o.n, shape);
    if (d.why) return d;
    const power = tostCore(s, d.a, d.df);
    return Number.isFinite(power) ? { power: Math.min(1, Math.max(0, power)), alpha: s.alpha, df: d.df, assumes: tostAssumes(o) } : bad('not_computed', shape);
  }
  // Whole n (per group, pair, or sequence) for the target power; allocation as in tostPower for parallel groups.
  function tostN(o = {}) {
    const shape = { n: NaN, power: NaN, alpha: NaN };
    const want = target(o);
    if (!prob(want)) return bad('power', shape);
    const s = tostSetup(o, shape);
    if (s.why) return s;
    if (s.diff <= s.lower || s.diff >= s.upper) return bad('true_difference_outside_limits', shape);
    const design = o.design === undefined ? 'parallel' : o.design;
    const at = (n) => tostPower({ ...o, n, n1: undefined, n2: undefined }).power;
    const n = solveWhole(at, want, 2, 1e8);
    if (Number.isNaN(n)) return bad('not_reached', shape);
    const n2 = design === 'parallel' ? Math.ceil(n * (o.allocation === undefined ? 1 : o.allocation) - 1e-9) : NaN;
    return { n, n2, power: at(n), alpha: s.alpha, assumes: tostAssumes(o) };
  }

  // 26.3 Design effect. Equal clusters of m: 1 + (m - 1) icc. Unequal sizes: Eldridge, Ashby and Kerry 2006,
  // 1 + ((cv^2 + 1) mbar - 1) icc, cv = SD / mean of the sizes with divisor k.
  function designEffect(o = {}) {
    const shape = { deff: NaN, effectiveN: NaN, meanSize: NaN, cv: NaN };
    if (!(num(o.icc) && o.icc >= 0 && o.icc <= 1)) return bad('icc', shape);
    if (Array.isArray(o.sizes)) {
      const k = o.sizes.length;
      if (k < 2 || !o.sizes.every((v) => num(v) && v >= 1)) return bad('sizes', shape);
      const total = o.sizes.reduce((a, b) => a + b, 0), mean = total / k;
      const cv = Math.sqrt(o.sizes.reduce((a, v) => a + (v - mean) ** 2, 0) / k) / mean;
      const deff = 1 + ((cv * cv + 1) * mean - 1) * o.icc;
      return { deff, effectiveN: total / deff, meanSize: mean, cv, nTotal: total };
    }
    if (!pos(o.m) || o.m < 1) return bad('m', shape);
    const deff = 1 + (o.m - 1) * o.icc;
    return { deff, effectiveN: num(o.nTotal) ? o.nTotal / deff : NaN, meanSize: o.m, cv: 0 };
  }
  // Three levels (Teerenstra et al. 2008): 1 + (n1 - 1) rho1 + n1 (n2 - 1) rho2.
  function designEffect3(o = {}) {
    const n1 = o.unitsPerSubcluster, n2 = o.subclustersPerCluster, r1 = o.iccSameSubcluster, r2 = o.iccSameClusterOnly;
    if (!pos(n1) || !pos(n2) || !(num(r1) && r1 >= 0 && r1 <= 1) || !(num(r2) && r2 >= 0 && r2 <= r1)) return bad('input', { deff: NaN });
    return { deff: 1 + (n1 - 1) * r1 + n1 * (n2 - 1) * r2 };
  }

  // 26.7 One-sided upper confidence limit of a pilot SD (Browne 1995): s sqrt((n - 1) / chi2_{1 - conf}(n - 1)).
  function pilotSdUpper(o = {}) {
    const shape = { limits: [] };
    const confs = Array.isArray(o.conf) ? o.conf : [o.conf === undefined ? 0.8 : o.conf];
    if (!pos(o.sd) || !(num(o.n) && o.n >= 2) || !confs.length || !confs.every(prob)) return bad('sd_n_or_conf', shape);
    const limits = confs.map((c) => { const factor = Math.sqrt((o.n - 1) / B.chi2_quantile(1 - c, o.n - 1)); return { conf: c, factor, ucl: o.sd * factor }; });
    return { limits };
  }
  // 26.7 Safeguard power (Perugini, Gallucci and Costantini 2014): plan with the lower limit of the two-sided ciLevel
  // interval (default 0.6) of the earlier study's d from the noncentral t, not with d. n per group is the t test's.
  function safeguardPower(o = {}) {
    const shape = { dSafeguard: NaN, ncpLower: NaN, nPerGroupSafeguard: NaN, nPerGroupNaive: NaN };
    const ci = o.ciLevel === undefined ? 0.6 : o.ciLevel, c = common(o);
    if (!c || !prob(ci) || !pos(o.dObserved) || !(num(o.n1) && o.n1 >= 2) || !(num(o.n2) && o.n2 >= 2)) return bad('input', shape);
    const k = Math.sqrt(1 / o.n1 + 1 / o.n2), df = o.n1 + o.n2 - 2, tObs = o.dObserved / k, p = (1 + ci) / 2;
    if (df > DF_MAX || tObs > DELTA_MAX) return bad('noncentrality_outside_domain', shape);
    // the ncp at which the observed t is the p-th centile: cdf decreases in ncp
    let lo = -10, hi = tObs;
    for (let i = 0; i < 200 && hi - lo > 1e-13 * Math.max(1, Math.abs(hi)); i++) { const m = 0.5 * (lo + hi); if (B.nct_cdf(tObs, df, m) > p) lo = m; else hi = m; }
    const ncpLower = 0.5 * (lo + hi), dSafeguard = ncpLower * k;
    const naive = tN({ design: 'two-sample', d: o.dObserved, power: o.power, alpha: c.alpha, sides: c.sides });
    if (!(dSafeguard > 0)) return { ...bad('safeguard_effect_not_positive', shape), ncpLower, dSafeguard, nPerGroupNaive: naive.nExact };
    const safe = tN({ design: 'two-sample', d: dSafeguard, power: o.power, alpha: c.alpha, sides: c.sides });
    return { dSafeguard, ncpLower, nPerGroupSafeguard: safe.nExact, nPerGroupNaive: naive.nExact, nSafeguard: safe.n };
  }

  // 26.8 Minimum detectable effect size, clusters randomised, two levels (Bloom, Richburg-Hayes and Black 2007):
  // MDES = M sqrt(rho (1 - R2school) / (P (1 - P) J) + (1 - rho)(1 - R2pupil) / (P (1 - P) J n)), M = t_{1 - alpha/sides} + t_power, df = J - g - 2.
  function mdesCluster(o = {}) {
    const shape = { mdes: NaN, multiplier: NaN, se: NaN, df: NaN };
    const c = common(o), want = target(o), P = o.P === undefined ? 0.5 : o.P, g = o.schoolCovariates === undefined ? 0 : o.schoolCovariates;
    const r2s = o.r2School === undefined ? 0 : o.r2School, r2p = o.r2Pupil === undefined ? 0 : o.r2Pupil;
    if (!c || !prob(want) || !prob(P)) return bad('alpha_power_or_P', shape);
    if (!(Number.isInteger(o.J) && o.J > g + 2) || !(Number.isInteger(g) && g >= 0) || !pos(o.n) || !(num(o.icc) && o.icc >= 0 && o.icc < 1) ||
      !(num(r2s) && r2s >= 0 && r2s < 1) || !(num(r2p) && r2p >= 0 && r2p < 1)) return bad('J_n_icc_or_r2', shape);
    const df = o.J - g - 2, multiplier = B.t_isf(c.alpha / c.sides, df) + B.t_quantile(want, df);
    const v = P * (1 - P) * o.J;
    const se = Math.sqrt(o.icc * (1 - r2s) / v + (1 - o.icc) * (1 - r2p) / (v * o.n));
    return { mdes: multiplier * se, multiplier, se, df };
  }

  // 26.9 ICC from k groups of m (one-way ANOVA, Searle 1971), exact interval from F (Shrout and Fleiss 1979, ICC(1)),
  // large-sample SE (Fisher 1925; Donner 1986), and the design effect at the lower limit (floored at 0), the estimate and the upper limit
  // for a planned cluster size.
  // Unequal group sizes (added 19 November 2026): the ANOVA estimate with n0 = (N - sum n_i^2 / N) / (k - 1) (Searle 1971; Donner 1986
  // eq. 2.2); the interval is Wald's exact interval by default (below); option 'searle_n0' is the equal-size formula with n0 in place of
  // m (Searle 1971; Donner 1986 section 3; the interval R's ICC::ICCest gives). SE: Smith (1956) as given by Donner (1986) times
  // sqrt(N / (N - 1)), which equals Fisher's SE at equal sizes (Smith's variance there is (N - 1) / N of Fisher's), so the SE has no jump
  // between equal and unequal sizes (power-10; QUESTIONS.md 2026-11-19 power-10: the grid could not separate the two, the larger and
  // continuous one was taken). The scaled SE runs about 0 to 18% above the simulated SD at ICC 0.05 to 0.5 and 7 to 25% below at
  // 0.8 (test/icc_wald_reference.json, field se): the interval, not the SE, carries the inference. Equal sizes give exactly the
  // equal-size results. The estimate is not forced inside the Wald limits (Wald does not invert the n0 estimator); rarely it falls outside.
  // Thomas and Hultquist (1978, Ann Stat 6:582): F* = nh S_u^2 / MSW with nh the harmonic mean size and S_u^2 the variance of the
  // unweighted group means, referred to F(k - 1, N - k); the same interval formula with (F*, nh) in place of (F, n0)
  // (`interval: 'thomas_hultquist'`). Default at unequal sizes since power-10 (QUESTIONS.md 2026-11-19, power-10): Wald's (1940, Ann Math
  // Stat 11:96) exact interval (Burdick and Graybill 1992, section 6.2): with w_i = n_i (1 - rho) / (1 + (n_i - 1) rho),
  // H(rho) = sum w_i (ybar_i - ybar_w)^2 / ((k - 1) MSW) is F(k - 1, N - k) at the true rho and decreases in rho, so the limits solve
  // H = F upper and lower points (bisection to full double precision). Exact under the normal one-way model at every ICC and every
  // design; equal to the equal-size formula at equal sizes. Seeded grid (test/icc_wald_reference.json, 6 designs x 6 ICCs x 20,000):
  // Wald within Monte Carlo error of 0.95 in every cell; Searle n0 falls to about 0.88 at ICC 0.2 to 0.8, Thomas-Hultquist near ICC 0.
  // Searle n0 (`'searle_n0'`, R's ICC::ICCest) and Thomas-Hultquist stay as options. Limits are clamped to [-1 / (n_max - 1), 1], the range in which
  // the equal-correlation model is valid for every group (`clamped: true` when that moved a limit; both limits at the floor when the
  // data fit no ICC in range).
  const ICC_DEFAULT_INTERVAL = 'wald';
  // Wald limit: the rho in (floor, 1) with H(rho) = c; -Infinity (clamped to the floor) when H just above the floor is already at or below c.
  function waldLimit(c, ns, means, k, msw, floor) {
    const H = (rho) => {
      let sw = 0, swy = 0;
      const w = ns.map((n, i) => { const v = n * (1 - rho) / (1 + (n - 1) * rho); sw += v; swy += v * means[i]; return v; });
      const yw = swy / sw;
      return w.reduce((t, v, i) => t + v * (means[i] - yw) ** 2, 0) / ((k - 1) * msw);
    };
    let lo = floor + 1e-9 * (1 - floor), hi = 1 - 1e-12;
    if (!(H(lo) > c)) return -Infinity; // below the floor: the clamp sets it and flags it
    for (let i = 0; i < 400; i++) {
      const mid = (lo + hi) / 2;
      if (mid <= lo || mid >= hi) break;
      if (H(mid) > c) lo = mid; else hi = mid;
    }
    return (lo + hi) / 2;
  }
  function iccRange(o = {}) {
    const shape = { icc: NaN, lower: NaN, upper: NaN, se: NaN, deffLower: NaN, deffEstimate: NaN, deffUpper: NaN };
    const y = o.y, conf = o.conf === undefined ? 0.95 : o.conf;
    if (!Array.isArray(y) || y.length < 2 || !prob(conf)) return bad('groups_or_conf', shape);
    if (!y.every((g) => Array.isArray(g) && g.length >= 1 && g.every(num))) return bad('groups_of_numbers', shape);
    const k = y.length, ns = y.map((g) => g.length), N = ns.reduce((a, b) => a + b, 0), m = ns[0];
    const equal = ns.every((v) => v === m);
    if (equal && m < 2) return bad('equal_groups_of_two_or_more_numbers', shape);
    if (!(N - k >= 1)) return bad('groups_of_numbers', shape);
    const means = y.map((g) => g.reduce((a, b) => a + b, 0) / g.length), grand = y.flat().reduce((a, b) => a + b, 0) / N;
    const msb = means.reduce((a, v, i) => a + ns[i] * (v - grand) ** 2, 0) / (k - 1);
    const msw = y.reduce((a, g, i) => a + g.reduce((b, v) => b + (v - means[i]) ** 2, 0), 0) / (N - k);
    if (!(msw > 0)) return bad('no_variation_within_groups', shape);
    const s2 = ns.reduce((a, v) => a + v * v, 0), s3 = ns.reduce((a, v) => a + v ** 3, 0);
    const n0 = equal ? m : (N - s2 / N) / (k - 1), d1 = k - 1, d2 = N - k, a = (1 - conf) / 2;
    const icc = (msb - msw) / (msb + (n0 - 1) * msw), F = msb / msw;
    const interval = o.interval === undefined ? ICC_DEFAULT_INTERVAL : o.interval;
    if (interval !== 'wald' && interval !== 'searle_n0' && interval !== 'thomas_hultquist') return bad('interval', shape);
    const th = !equal && interval === 'thomas_hultquist', wald = !equal && interval === 'wald';
    const nh = k / ns.reduce((t, v) => t + 1 / v, 0), mu = means.reduce((t, v) => t + v, 0) / k;
    const Fi = th ? nh * means.reduce((t, v) => t + (v - mu) ** 2, 0) / (k - 1) / msw : F, size = th ? nh : n0;
    const FL = Fi / B.f_isf(a, d1, d2), FU = Fi * B.f_isf(a, d2, d1);
    const floor = -1 / (Math.max(...ns) - 1);
    const rawL = wald ? waldLimit(B.f_isf(a, d1, d2), ns, means, k, msw, floor) : (FL - 1) / (FL + size - 1);
    const rawU = wald ? waldLimit(1 / B.f_isf(a, d2, d1), ns, means, k, msw, floor) : (FU - 1) / (FU + size - 1);
    const clamp = (v) => Math.min(Math.max(v, floor), 1), lower = clamp(rawL), upper = clamp(rawU), r = icc;
    // SE: Fisher's form at equal sizes; Smith's times sqrt(N / (N - 1)) at unequal sizes, the same value at equal sizes (no jump).
    const se = equal ? Math.sqrt(2 * (1 - r) ** 2 * (1 + (m - 1) * r) ** 2 / (m * (m - 1) * (k - 1)))
      : Math.sqrt(N / (N - 1) * 2 * (1 - r) ** 2 / n0 ** 2 * ((1 + r * (n0 - 1)) ** 2 / (N - k)
        + ((k - 1) * (1 - r) * (1 + r * (2 * n0 - 1)) + r * r * (s2 - 2 * s3 / N + s2 * s2 / (N * N))) / (k - 1) ** 2));
    const extra = equal ? {} : { method: wald ? 'wald_exact' : th ? 'thomas_hultquist_approx' : 'searle_n0_approx', ...(th ? { harmonicSize: nh } : {}) };
    if (lower !== rawL || upper !== rawU) extra.clamped = true;
    const out = { icc, F, lower, upper, se, groups: k, groupSize: n0, ...extra };
    if (o.plannedClusterSize !== undefined) {
      if (!pos(o.plannedClusterSize)) return bad('plannedClusterSize', shape);
      const de = (r) => 1 + (o.plannedClusterSize - 1) * Math.max(0, r);
      Object.assign(out, { deffLower: de(lower), deffEstimate: de(icc), deffUpper: de(upper) });
    }
    return out;
  }

  // ---- rest of catalogue 26.1 (added 19 November 2026) ----
  // Generic n solver for a power function of one n: smallest real n with power >= target, and the whole n.
  function nFrom(at0, want, lo, shape, extra = {}) {
    const seen = new Map(), at = (n) => (seen.has(n) ? seen.get(n) : (seen.set(n, at0(n)), seen.get(n))); // whole-n checks reuse values (QMC calls cost about 0.3 s)
    const nExact = solveUp(at, want, lo, 1e9);
    if (Number.isNaN(nExact)) return bad('not_reached', shape);
    const n = wholeUp(at, want, nExact, lo);
    return { nExact, n, power: at(n), ...extra };
  }
  const needWant = (o, c) => { const want = target(o); return prob(want) && want > c.alpha ? want : null; };

  // Spearman's rho against 0: Fisher's z of r_s. Under rho_s = 0 its variance is taken as 1 / (n - 3), giving the critical
  // value; under rho_s it is (1 + rho_s^2 / 2) / (n - 3) (Bonett and Wright 2000, Psychometrika 65:23) around atanh(rho_s), so
  //   power = Phi((|atanh rho_s| sqrt(n - 3) - z_{1-alpha/sides}) / sqrt(1 + rho_s^2 / 2))  (+ the far tail when sides = 2),
  //   n = 3 + ((z_{1-alpha/sides} + z_power sqrt(1 + rho_s^2 / 2)) / atanh rho_s)^2 with one tail.
  // An approximation: two-sided, within 0.007 of 40,000-trial simulations of cor.test(method = 'spearman') for n 10 to 200, rho_s 0.2 to 0.8
  // (the fixtures in r_check.json hold 20,000-trial runs at relative 0.02); one-sided runs low at small n (0.864 against 0.885 at
  // rho_s 0.8, n 10; science review 19 Nov) and has no fixture;
  // the Bonett-Wright variance under both hypotheses ran up to 0.08 low at small n (QUESTIONS.md 2026-11-19).
  function spearmanPower(o = {}) {
    const shape = { power: NaN };
    const c = common(o);
    if (!c) return bad('alpha_or_sides', shape);
    if (!(num(o.r) && Math.abs(o.r) < 1)) return bad('effect', shape);
    if (!(num(o.n) && o.n > 3)) return bad('n', shape);
    const m = Math.atanh(o.r) * Math.sqrt(o.n - 3), v = Math.sqrt(1 + o.r * o.r / 2), zc = z(1 - c.alpha / c.sides);
    return { power: c.sides === 2 ? Phi((Math.abs(m) - zc) / v) + Phi((-Math.abs(m) - zc) / v) : Phi((m - zc) / v), method: 'fisher_z_bonett_wright_approx', assumes: ['bonett_wright_variance'] };
  }
  function spearmanN(o = {}) {
    const shape = { nExact: NaN, n: NaN, power: NaN };
    const c = common(o);
    if (!c) return bad('alpha_or_sides', shape);
    const want = needWant(o, c);
    if (!want) return bad('power', shape);
    if (!(num(o.r) && Math.abs(o.r) < 1) || o.r === 0 || (c.sides === 1 && o.r < 0)) return bad('effect', shape);
    return nFrom((n) => spearmanPower({ ...o, n }).power, want, 4, shape, { method: 'fisher_z_bonett_wright_approx', assumes: ['bonett_wright_variance'] });
  }
  // Partial correlation controlling for q variables: the Pearson calculation (corPower, Fisher's z) with n - q in place
  // of n (the partial r from n subjects behaves as a simple r from n - q; Fisher 1924). q = 0 is corPower.
  function partialCorPower(o = {}) {
    const shape = { power: NaN };
    const q = o.q === undefined ? 0 : o.q;
    if (!(Number.isInteger(q) && q >= 0)) return bad('q', shape);
    if (!(num(o.n) && o.n - q > 3)) return bad('n', shape);
    return corPower({ ...o, n: o.n - q });
  }
  function partialCorN(o = {}) {
    const shape = { nExact: NaN, n: NaN, power: NaN };
    const q = o.q === undefined ? 0 : o.q;
    if (!(Number.isInteger(q) && q >= 0)) return bad('q', shape);
    const r = corN(o);
    if (r.why) return r;
    return { nExact: r.nExact + q, n: r.n + q, power: r.power, method: r.method };
  }

  // Two variances, F test of s1^2 / s2^2 (normal data): under ratio rho = sigma1^2 / sigma2^2 the statistic / rho is
  // F(n1 - 1, n2 - 1), so power = P(F > Fu / rho) + P(F < Fl / rho) with equal tails alpha / 2 (exact).
  // sides = 1 tests in the direction of rho.
  function varianceRatioPower(o = {}) {
    const shape = { power: NaN, df1: NaN, df2: NaN };
    const c = common(o);
    if (!c) return bad('alpha_or_sides', shape);
    const rho = o.ratio;
    if (!pos(rho)) return bad('effect', shape);
    const n1 = o.n1 === undefined ? o.n : o.n1, n2 = o.n2 === undefined ? o.n : o.n2;
    if (!(num(n1) && n1 > 1 && num(n2) && n2 > 1)) return bad('n', shape);
    const d1 = n1 - 1, d2 = n2 - 1;
    let power;
    if (c.sides === 2) power = B.f_sf(B.f_isf(c.alpha / 2, d1, d2) / rho, d1, d2) + B.f_cdf(B.f_quantile(c.alpha / 2, d1, d2) / rho, d1, d2);
    else power = rho >= 1 ? B.f_sf(B.f_isf(c.alpha, d1, d2) / rho, d1, d2) : B.f_cdf(B.f_quantile(c.alpha, d1, d2) / rho, d1, d2);
    return { power, df1: d1, df2: d2, assumes: ['normal_data'] };
  }
  function varianceRatioN(o = {}) { // allocation = n2 / n1
    const shape = { nExact: NaN, n: NaN, n1: NaN, n2: NaN, power: NaN };
    const c = common(o), k = o.allocation === undefined ? 1 : o.allocation;
    if (!c) return bad('alpha_or_sides', shape);
    const want = needWant(o, c);
    if (!want) return bad('power', shape);
    if (!pos(o.ratio) || o.ratio === 1) return bad('effect', shape);
    if (!pos(k)) return bad('allocation', shape);
    const at = (n1) => varianceRatioPower({ ...o, n: undefined, n1, n2: Math.max(2, k * n1) }).power;
    const n1Exact = solveUp(at, want, 2, 1e9);
    if (Number.isNaN(n1Exact)) return bad('not_reached', shape);
    const n1 = solveWhole((m) => varianceRatioPower({ ...o, n: undefined, n1: m, n2: Math.max(2, Math.ceil(k * m - 1e-9)) }).power, want, 2, 1e9); // from 2: rounding n2 up can lower n1 by about 1 / allocation
    const n2 = Math.max(2, Math.ceil(k * n1 - 1e-9));
    return { nExact: n1Exact, n: n1, n1, n2, power: varianceRatioPower({ ...o, n: undefined, n1, n2 }).power, assumes: ['normal_data'] };
  }

  // Two Poisson rates (counts over exposure t per subject; rate2 / rate1 tested on the log scale): Wald statistic
  // ln(r2-hat / r1-hat) with variance V / n1, V = 1 / (t rate1) + 1 / (k t rate2), k = n2 / n1, taken at the
  // alternative rates under both hypotheses (Zhu and Lakkis 2014, Stat Med 33:376, method 1, here with Poisson variances; as
  // statsmodels power_poisson_ratio_2indep(method_var = 'alt')). dispersion > 1 multiplies V (quasi-Poisson, as statsmodels; not the
  // paper's negative binomial model). Both tails counted when sides = 2.
  function poissonSetup(o, shape) {
    const c = common(o), k = o.allocation === undefined ? 1 : o.allocation, t = o.exposure === undefined ? 1 : o.exposure,
      phi = o.dispersion === undefined ? 1 : o.dispersion;
    if (!c) return bad('alpha_or_sides', shape);
    if (!pos(o.rate1) || !pos(o.rate2) || o.rate1 === o.rate2) return bad('effect', shape);
    if (!pos(k) || !pos(t) || !(num(phi) && phi >= 1)) return bad('allocation_exposure_or_dispersion', shape);
    return { ...c, k, effect: Math.log(o.rate2 / o.rate1), V: phi * (1 / (t * o.rate1) + 1 / (k * t * o.rate2)) };
  }
  function poissonCore(s, n1) {
    const m = s.effect * Math.sqrt(n1 / s.V), zc = z(1 - s.alpha / s.sides);
    return s.sides === 2 ? Phi(Math.abs(m) - zc) + Phi(-Math.abs(m) - zc) : Phi(Math.abs(m) - zc);
  }
  function poissonRatesPower(o = {}) {
    const shape = { power: NaN };
    const n1 = o.n1 === undefined ? o.n : o.n1;
    const s = poissonSetup({ ...o, allocation: o.n2 !== undefined && pos(n1) ? o.n2 / n1 : o.allocation }, shape);
    if (s.why) return s;
    if (!pos(n1)) return bad('n', shape);
    return { power: poissonCore(s, n1), rateRatio: Math.exp(s.effect), assumes: ['poisson_counts', 'wald_log_ratio'] };
  }
  function poissonRatesN(o = {}) {
    const shape = { nExact: NaN, n1: NaN, n2: NaN, power: NaN };
    const s = poissonSetup(o, shape);
    if (s.why) return s;
    const want = needWant(o, s);
    if (!want) return bad('power', shape);
    const nExact = solveUp((n) => poissonCore(s, n), want, 1e-9, 1e12);
    if (Number.isNaN(nExact)) return bad('not_reached', shape);
    // smallest whole n1 with n2 = ceil(k n1) whole reaching the target, searched from 1 (rounding n2 up can lower n1 by about 1 / k)
    const atWhole = (m) => poissonRatesPower({ ...o, n: undefined, n1: m, n2: Math.ceil(s.k * m - 1e-9) }).power;
    const n1 = solveWhole(atWhole, want, 1, 1e12), n2 = Math.ceil(s.k * n1 - 1e-9);
    return { nExact, n1, n2, power: poissonRatesPower({ ...o, n: undefined, n1, n2 }).power, assumes: ['poisson_counts', 'wald_log_ratio'] };
  }

  // Cohen's kappa, two raters, a yes/no rating with the same chance of "yes" (prevalence p) for both (Donner and
  // Eliasziw 1992, Stat Med 11:1511): the three outcomes both-yes, one-each, both-no have chances
  //   P1 = p^2 + p(1 - p) kappa, P2 = 2 p (1 - p)(1 - kappa), P3 = (1 - p)^2 + p(1 - p) kappa,
  // and the goodness-of-fit chi-squared (1 df) against kappa0 has noncentrality n S, S = sum (P_i(kappa1) - P_i(kappa0))^2 / P_i(kappa0).
  // sides = 1 (the test that kappa exceeds kappa0; kappa1 < kappa0 refused): power = Phi(sqrt(n S) - z_{1 - alpha}) (no reference fixture);
  // sides = 2 (default; the paper's goodness-of-fit test, as kappaSize::PowerBinary): power = P(noncentral chi2_1(n S) > chi2_{1, 1 - alpha}) = Phi(sqrt(n S) - z_{1-alpha/2}) + Phi(-sqrt(n S) - z_{1-alpha/2}).
  // More categories or raters (added 2026-11-19): props = [chance of category 1, ...] (sum 1) in place of prevalence, raters = R.
  // Each subject's ratings follow the common-kappa agreement model: with chance kappa all R raters give one category (category j with
  // chance props[j]), otherwise they rate independently; the outcomes are the counts per category (all compositions of R), and
  // S sums over them. At R = 2 this is the three-outcome model above (and Bartfay and Donner 2001 for nominal ratings); for
  // yes/no with R raters it reproduces kappaSize::PowerBinary (Altaye, Donner and Klar 2001). With 3 or more categories AND 3 or
  // more raters (added 2026-11-19, power-7) the same model and test are used; kappaSize 1.2 there uses a model not identified (its N
  // from 7% above to 64% below this one), so the reference is a seeded R simulation of the 1-df likelihood-ratio test with the category chances
  // as planned (test/make_r_check5.R). Patterns are capped at 200,000 ('too_many_rating_patterns').
  // Number of rating patterns (counts per category summing to R): C(R + c - 1, c - 1).
  const patternCount = (c, R) => Math.round(Math.exp(lgamma(R + c) - lgamma(c) - lgamma(R + 1)));
  // Chances of each rating pattern under independence (ind) and under all-agree (ag); P(kappa) = (1 - kappa) ind + kappa ag.
  function kappaCells(props, R) {
    const lf = (n) => lgamma(n + 1), c = props.length, ind = [], ag = [];
    const visit = (j, left, x) => {
      if (j === c - 1) {
        x[j] = left;
        let logm = lf(R);
        for (let i = 0; i < c; i++) logm += x[i] * Math.log(props[i]) - lf(x[i]);
        const all = x.findIndex((v) => v === R);
        ind.push(Math.exp(logm)); ag.push(all >= 0 ? props[all] : 0);
        return;
      }
      for (let v = 0; v <= left; v++) { x[j] = v; visit(j + 1, left - v, x); }
    };
    visit(0, R, new Array(c).fill(0));
    return { ind, ag };
  }
  // S = sum over patterns of (P(kn) - P(kd))^2 / P(kd) under the common-kappa agreement model (denominator at kd).
  function kappaS(props, R, kd, kn) {
    const { ind, ag } = kappaCells(props, R);
    let S = 0;
    for (let i = 0; i < ind.length; i++) { const a = (1 - kd) * ind[i] + kd * ag[i], b = (1 - kn) * ind[i] + kn * ag[i]; S += (b - a) ** 2 / a; }
    return S;
  }
  // Category chances and raters shared by kappaPower/N and kappaCIN: an array, or a string naming what is wrong.
  function kappaProps(o, R) {
    let props;
    if (o.props !== undefined) {
      if (o.prevalence !== undefined || !Array.isArray(o.props) || o.props.length < 2 || o.props.length > 10 || !o.props.every(prob)
        || Math.abs(o.props.reduce((t, v) => t + v, 0) - 1) > 1e-9) return 'props';
      props = o.props;
    } else if (prob(o.prevalence)) props = [o.prevalence, 1 - o.prevalence];
    else return 'effect';
    if (!(Number.isInteger(R) && R >= 2 && R <= 50)) return 'raters';
    if (patternCount(props.length, R) > 2e5) return 'too_many_rating_patterns';
    return props;
  }
  function kappaSetup(o, shape) {
    const alpha = o.alpha === undefined ? 0.05 : o.alpha, sides = o.sides === undefined ? 2 : o.sides;
    if (!prob(alpha) || (sides !== 1 && sides !== 2)) return bad('alpha_or_sides', shape);
    const k0 = o.kappa0 === undefined ? 0 : o.kappa0, k1 = o.kappa1, R = o.raters === undefined ? 2 : o.raters;
    const props = kappaProps(o, R);
    if (typeof props === 'string') return bad(props, shape);
    // kappa in [0, 1) only: negative kappa has no reference (kappaSize refuses it).
    if (!(num(k0) && k0 >= 0 && k0 < 1) || !(num(k1) && k1 >= 0 && k1 < 1) || k0 === k1 || (sides === 1 && k1 < k0)) return bad('effect', shape);
    const S = kappaS(props, R, k0, k1);
    if (!(S > 0) || !Number.isFinite(S)) return bad('effect', shape);
    const assumes = R === 2 && props.length === 2 ? ['same_prevalence_both_raters'] : ['same_category_chances_all_raters', 'common_kappa_agreement_model'];
    return { alpha, sides, S, assumes, props, R, k0, k1 };
  }
  // With 1 df the noncentral chi-squared is (Z + sqrt(lambda))^2, so its tail is two normal tails (exact).
  const kappaCore = (s, n) => { const m = Math.sqrt(n * s.S); return s.sides === 1 ? Phi(m - z(1 - s.alpha)) : Phi(m - z(1 - s.alpha / 2)) + Phi(-m - z(1 - s.alpha / 2)); };
  function kappaPower(o = {}) {
    const shape = { power: NaN };
    const s = kappaSetup(o, shape);
    if (s.why) return s;
    if (!pos(o.n)) return bad('n', shape);
    const method = kappaMethod(o, s);
    if (method === 'simulation') return kappaSimulate(s, o, shape);
    if (method !== 'analytic') return bad('method', shape);
    return { power: kappaCore(s, o.n), method: 'analytic', assumes: s.assumes };
  }
  // Seeded simulation (method: 'simulation', reps default 4000, seed default 1): n subjects' rating patterns drawn from the agreement
  // model at kappa1; the 1-df likelihood-ratio test of kappa = kappa0 with the category chances as planned (the MLE of kappa over
  // [smallest kappa keeping every chance >= 0, 1); the log-likelihood is concave in kappa, so the root of its slope is bisected);
  // sides 2: LR > chi2_{1, 1 - alpha}; sides 1: signed root of LR > z_{1 - alpha}. Added 2026-11-19 (power-7) because the
  // asymptotic form is up to 0.21 optimistic (n 8; 0.12 at n 29 and 32) with 3+ categories and 3+ raters (test/r_check5.json).
  function kappaSimFn(s, o, shape) {
    const reps = o.reps === undefined ? 4000 : o.reps, seed = o.seed === undefined ? 1 : o.seed;
    if (!(Number.isInteger(reps) && reps >= 10 && reps <= 1e6)) return bad('reps', shape);
    if (!(Number.isInteger(seed) && seed >= 0 && seed < 4294967296)) return bad('seed', shape);
    const { ind, ag } = kappaCells(s.props, s.R), m = ind.length, cum = new Float64Array(m);
    let t = 0;
    for (let i = 0; i < m; i++) { t += (1 - s.k1) * ind[i] + s.k1 * ag[i]; cum[i] = t; }
    // Guide table (power-8): a start near the smallest i with cum[i] >= u, then exact steps down and up, so the cell drawn is the
    // one the bisection over cum gave (same seed, same results), in about one comparison instead of log2 m.
    const guide = new Int32Array(m + 1);
    for (let g = 0, i = 0; g <= m; g++) { while (i < m - 1 && cum[i] < (g / m) * t) i++; guide[g] = i; }
    let kmin = -Infinity;   // every all-agree chance (1 - k) p^R + k p >= 0: k >= -p^(R-1) / (1 - p^(R-1)) for each p
    for (const p of s.props) { const q = p ** (s.R - 1); kmin = Math.max(kmin, -q / (1 - q)); }
    kmin += 1e-9;
    const kmax = 1 - 1e-9, crit = s.sides === 1 ? z(1 - s.alpha) : B.chi2_isf(s.alpha, 1), cnt = new Float64Array(m), occ = new Int32Array(m);
    let no = 0;   // occupied cells this rep (the sums run over these only)
    const ll = (k) => { let v = 0; for (let j = 0; j < no; j++) { const i = occ[j]; v += cnt[i] * Math.log((1 - k) * ind[i] + k * ag[i]); } return v; };
    const slope = (k) => { let v = 0; for (let j = 0; j < no; j++) { const i = occ[j]; v += cnt[i] * (ag[i] - ind[i]) / ((1 - k) * ind[i] + k * ag[i]); } return v; };
    const curve = (k) => { let v = 0; for (let j = 0; j < no; j++) { const i = occ[j], d = (ag[i] - ind[i]) / ((1 - k) * ind[i] + k * ag[i]); v -= cnt[i] * d * d; } return v; };
    // work per call about reps (n log2 m + 100 min(n, m)); callers refuse past 4e8 (a few seconds)
    const work = (n) => reps * (n * Math.log2(m + 1) + 100 * Math.min(n, m));
    const f = (n) => {
      let st = seed >>> 0, hits = 0;
      const rnd = () => { st = (st + 0x6D2B79F5) >>> 0; let x = st; x = Math.imul(x ^ (x >>> 15), x | 1); x ^= x + Math.imul(x ^ (x >>> 7), x | 61); return (((x ^ (x >>> 14)) >>> 0) + 0.5) / 4294967296; };
      for (let r = 0; r < reps; r++) {
        for (let j = 0; j < no; j++) cnt[occ[j]] = 0;
        no = 0;
        for (let j = 0; j < n; j++) {
          const u = rnd() * t;
          let lo = guide[Math.min(m, Math.max(0, Math.floor((u / t) * m)))];
          while (lo > 0 && cum[lo - 1] >= u) lo--;
          while (lo < m - 1 && cum[lo] < u) lo++;
          if (cnt[lo] === 0) occ[no++] = lo;
          cnt[lo]++;
        }
        // concave log-likelihood: safeguarded Newton on its slope inside a shrinking bracket
        let a = kmin, b = kmax, kh;
        if (slope(a) <= 0) kh = a; else if (slope(b) >= 0) kh = b;
        else {
          kh = Math.min(Math.max(s.k0, a + 1e-6), b - 1e-6);
          for (let it = 0; it < 100; it++) {
            let g = 0, cv = 0;   // slope(kh) and curve(kh) in one pass, each term as in slope and curve (same rounding)
            for (let j = 0; j < no; j++) { const i = occ[j], den = (1 - kh) * ind[i] + kh * ag[i], d = (ag[i] - ind[i]) / den; g += cnt[i] * (ag[i] - ind[i]) / den; cv -= cnt[i] * d * d; }
            if (g > 0) a = kh; else b = kh;
            let nx = kh - g / cv;
            if (!(nx > a && nx < b)) nx = (a + b) / 2;
            const done = Math.abs(nx - kh) < 1e-12 || b - a < 1e-12;
            kh = nx;
            if (done) break;
          }
        }
        const lr = Math.max(0, 2 * (ll(kh) - ll(s.k0)));
        if (s.sides === 1 ? (kh > s.k0 && Math.sqrt(lr) > crit) : lr > crit) hits++;
      }
      return hits / reps;
    };
    return { f, work, reps, seed };
  }
  // Default: simulation with 3+ categories and 3+ raters (the asymptotic form misses the LR test by -0.21 to +0.06 at n 8 to 86
  // there, test/r_check5.json); analytic elsewhere (kappaSize Power*/PowerBinary reproduced). method: 'analytic' forces the closed form.
  const kappaMethod = (o, s) => o.method === undefined ? (s.props.length > 2 && s.R > 2 ? 'simulation' : 'analytic') : o.method;
  function kappaSimulate(s, o, shape) {
    if (!(o.n >= 2)) return bad('n', shape);
    const S = kappaSimFn(s, o, shape);
    if (S.why) return S;
    const n = Math.round(o.n);
    if (S.work(n) > 4e8) return bad('simulation_too_large', shape);
    const power = S.f(n);
    return { power, mcse: Math.sqrt(power * (1 - power) / S.reps), method: 'simulation', reps: S.reps, seed: S.seed, n, assumes: [...s.assumes, 'category_chances_as_planned'] };
  }
  function kappaN(o = {}) {
    const shape = { nExact: NaN, n: NaN, power: NaN };
    const s = kappaSetup(o, shape);
    if (s.why) return s;
    const want = needWant(o, s);
    if (!want) return bad('power', shape);
    const method = kappaMethod(o, s);
    if (method === 'simulation') {
      // Simulated power is not monotone in n (discreteness of the patterns: e.g. 4 categories, 6 raters, n 36..41: 0.74, 0.78,
      // 0.82, 0.75, 0.80, 0.83). Rule: bracket hi (power >= target, doubling from the analytic n); lower end L where the power is
      // below target - 0.05 (shrinking by 0.9); then the first n in L + 1 .. hi reaching the target (same seed at every n), by a
      // full scan when hi - L <= 60, else a coarse scan in steps of ceil((hi - L) / 30); from the first coarse point reaching it,
      // back to the last earlier coarse point below target - d (d = 0.01 + 4 MC SE, about 0.035), then every n from there. A larger n can fall below the target again; mcse is that of the returned n.
      const S = kappaSimFn(s, o, shape);
      if (S.why) return S;
      const a = nFrom((n) => kappaCore(s, n), want, 2, shape, {});
      if (a.why) return a;
      // Work cap (power-8): `spent` sums the work of every new evaluation, so the 4e9 total is strict (the doubling steps cost
      // more than later ones, so the earlier estimate evals x work(k) could undercount).
      let spent = 0;
      const memo = new Map();
      const fits = (n) => memo.has(n) || spent + S.work(n) <= 4e9;
      const f = (n) => { if (!memo.has(n)) { spent += S.work(n); memo.set(n, S.f(n)); } return memo.get(n); };
      let hi = Math.max(2, a.n);
      for (;;) {
        if (hi > 1e6 || S.work(hi) > 4e8 || !fits(hi)) return bad('simulation_too_large', shape);
        if (f(hi) >= want) break;
        hi *= 2;
      }
      let L = hi, low = false;
      while (L > 2) {
        L = Math.max(2, Math.floor(L * 0.9));
        if (!fits(L)) return bad('simulation_too_large', shape);
        if (f(L) < want - 0.05) { low = true; break; }
      }
      const from = low ? L + 1 : 2, step = hi - from + 1 <= 60 ? 1 : Math.ceil((hi - from + 1) / 30);
      const first = (lo, top, by) => {
        for (let k = lo; k <= top; k += by) {
          if (!fits(k)) return -1;
          if (f(k) >= want) return k;
        }
        return top;
      };
      let n = first(from, hi, step);
      if (n > 0 && step > 1) {
        // Back up past every coarse point within d of the target: ripple plus correlated Monte Carlo wobble (about 0.01 at
        // n near 540) is as large as the change over one coarse step, so an n between earlier coarse points can reach it.
        const d = 0.01 + 4 * Math.sqrt(want * (1 - want) / S.reps);
        let b = n - step;
        while (b >= from) {
          if (!fits(b)) return bad('simulation_too_large', shape);
          if (f(b) < want - d) break;
          b -= step;
        }
        n = first(Math.max(from, b + 1), n, 1);
      }
      if (n < 0) return bad('simulation_too_large', shape);
      const power = f(n);
      return { nExact: a.nExact, n, power, mcse: Math.sqrt(power * (1 - power) / S.reps), method: 'simulation', reps: S.reps, seed: S.seed, assumes: [...s.assumes, 'category_chances_as_planned'] };
    }
    if (method !== 'analytic') return bad('method', shape);
    return nFrom((n) => kappaCore(s, n), want, 2, shape, { method: 'analytic', assumes: s.assumes });
  }

  // Confidence-interval approach (Donner and Rotondi 2010 for yes/no; Rotondi and Donner 2012 for more categories; kappaSize CI*):
  // the smallest n at which the expected data at the planned kappa0 put the goodness-of-fit interval's limit at kappaL (and kappaU):
  // n = ceiling(crit / S(kappaL)), S with its denominator at the limit, crit the chi2_1 quantile at 1 - 2 alpha with one limit
  // (a one-sided 100(1 - alpha)% bound) or 1 - alpha with both (the larger n). Same agreement model and props as kappaPower.
  function kappaCIN(o = {}) {
    const shape = { nExact: NaN, n: NaN };
    const alpha = o.alpha === undefined ? 0.05 : o.alpha, R = o.raters === undefined ? 2 : o.raters;
    if (!prob(alpha) || alpha >= 0.5) return bad('alpha_or_sides', shape);
    const props = kappaProps(o, R);
    if (typeof props === 'string') return bad(props, shape);
    const k0 = o.kappa0, kL = o.kappaL, kU = o.kappaU === undefined || o.kappaU === null ? null : o.kappaU;
    const inK = (k) => num(k) && k >= 0 && k < 1;
    if (!inK(k0) || !inK(kL) || !(kL < k0) || (kU !== null && !(num(kU) && kU > k0 && kU < 1))) return bad('effect', shape);
    const crit = B.chi2_isf(kU === null ? 2 * alpha : alpha, 1);
    const nL = crit / kappaS(props, R, kL, k0), nU = kU === null ? 0 : crit / kappaS(props, R, kU, k0), nExact = Math.max(nL, nU);
    if (!Number.isFinite(nExact)) return bad('effect', shape);
    const assumes = R === 2 && props.length === 2 ? ['same_prevalence_both_raters'] : ['same_category_chances_all_raters', 'common_kappa_agreement_model'];
    return { nExact, n: Math.ceil(nExact - 1e-9), assumes };
  }

  // Factorial designs (fixed effects, n subjects per cell, all cells crossed): a main effect or an interaction is a
  // noncentral F test with df1 = product over its factors of (levels - 1), df2 = N - cells, lambda = f^2 N (Cohen 1988
  // ch. 8, f for the effect; the convention of G*Power's "main effects and interactions" and WebPower::wp.kanova).
  // levels: [a, b, ...]; term: indices of the factors in the effect, e.g. [0] for A, [0, 1] for A x B.
  function factorialSetup(o, shape) {
    const lv = o.levels, term = o.term === undefined ? [0] : o.term;
    if (!Array.isArray(lv) || lv.length < 1 || !lv.every((x) => Number.isInteger(x) && x >= 2)) return bad('levels', shape);
    if (!Array.isArray(term) || term.length < 1 || new Set(term).size !== term.length || !term.every((i) => Number.isInteger(i) && i >= 0 && i < lv.length)) return bad('term', shape);
    if (!pos(o.f)) return bad('effect', shape);
    const alpha = o.alpha === undefined ? 0.05 : o.alpha;
    if (!prob(alpha)) return bad('alpha_or_sides', shape);
    return { alpha, cells: lv.reduce((a, b) => a * b, 1), df1: term.reduce((a, i) => a * (lv[i] - 1), 1), f2: o.f * o.f };
  }
  function factorialAt(s, n) {
    const N = n * s.cells, df2 = N - s.cells;
    return { ...fPower({ df1: s.df1, df2, lambda: s.f2 * N, alpha: s.alpha }), df1: s.df1, df2, lambda: s.f2 * N, nTotal: N };
  }
  function factorialPower(o = {}) {
    const shape = { power: NaN, df1: NaN, df2: NaN, lambda: NaN };
    const s = factorialSetup(o, shape);
    if (s.why) return s;
    const n = o.n !== undefined ? o.n : o.nTotal / s.cells;
    if (!(num(n) && n * s.cells > s.cells)) return bad('n', shape);
    const r = factorialAt(s, n);
    return { power: r.power, df1: r.df1, df2: r.df2, lambda: r.lambda, nTotal: r.nTotal };
  }
  function factorialN(o = {}) { // n per cell, equal cells
    const shape = { nExact: NaN, n: NaN, nTotal: NaN, power: NaN };
    const s = factorialSetup(o, shape), want = target(o);
    if (s.why) return s;
    if (!prob(want) || want <= s.alpha) return bad('power', shape);
    const at = (n) => factorialAt(s, n).power;
    const nExact = solveUp(at, want, 1 + 1e-9, 1e9);
    if (Number.isNaN(nExact)) return bad('not_reached', shape);
    const n = wholeUp(at, want, nExact, 2);
    return { nExact, n, nTotal: n * s.cells, power: at(n) };
  }

  // Lachin-Foulkes (1986) sample size for two exponential survival curves (as written there, by the difference in hazards):
  // uniform accrual over R, total study length T (follow-up T - R), loss to follow-up at hazard eta (same in both groups).
  // psi(l) = l / (l + eta) [1 - (exp(-(l + eta)(T - R)) - exp(-(l + eta) T)) / ((l + eta) R)] is the chance a subject's event is seen;
  // phi(l) = l^2 / psi(l); with Q the share of subjects in each group and lbar = Qc lc + Qt lt,
  //   N = [z_{1 - alpha/sides} sqrt(phi(lbar)(1/Qc + 1/Qt)) + z_power sqrt(phi(lc)/Qc + phi(lt)/Qt)]^2 / (lc - lt)^2.
  // Default scale: the log hazard ratio, the scale the log-rank test and Cox regression test, as Schoenfeld above (decided 2026-11-19,
  // QUESTIONS.md; matches gsDesign::nSurv). scale: 'difference' gives the 1986 paper's hazard-difference test (PASS, nQuery, Stata's default).
  const LF_DEFAULT_SCALE = 'logHazardRatio';
  function lfSetup(o, shape) {
    const c = common(o), eta = o.dropoutHazard === undefined ? 0 : o.dropoutHazard, ratio = o.ratio === undefined ? 1 : o.ratio;
    if (!c) return bad('alpha_or_sides', shape);
    if (!pos(o.controlHazard) || !pos(o.hazardRatio) || o.hazardRatio === 1) return bad('hazards', shape);
    if (!pos(o.duration) || !(num(o.accrual) && o.accrual >= 0 && o.accrual <= o.duration) || !(num(eta) && eta >= 0) || !pos(ratio)) return bad('times_dropout_or_ratio', shape);
    const lc = o.controlHazard, lt = lc * o.hazardRatio, T = o.duration, R = o.accrual;
    const psi = seenChance(eta, R, T);
    const scale = o.scale === undefined ? LF_DEFAULT_SCALE : o.scale;
    if (scale !== 'logHazardRatio' && scale !== 'difference') return bad('scale', shape);
    // Log hazard ratio: Var(ln l-hat) = 1 / (n psi(l)) by the delta method, so phi(l) = 1 / psi(l) and the effect is ln(lc / lt).
    const log = scale === 'logHazardRatio';
    return { ...c, lc, lt, ratio, psi, scale, phi: log ? (l) => 1 / psi(l) : (l) => l * l / psi(l),
      effect: log ? Math.abs(Math.log(o.hazardRatio)) : Math.abs(lc - lt), Qc: 1 / (1 + ratio), Qt: ratio / (1 + ratio) };
  }
  function lfPowerAt(s, N, nC, nT) {
    const Qc = nC / N, Qt = nT / N, lbar = Qc * s.lc + Qt * s.lt;
    const zA = z(1 - s.alpha / s.sides);
    const zB = (s.effect * Math.sqrt(N) - zA * Math.sqrt(s.phi(lbar) * (1 / Qc + 1 / Qt))) / Math.sqrt(s.phi(s.lc) / Qc + s.phi(s.lt) / Qt);
    return Phi(zB);
  }
  function lachinFoulkesN(o = {}) {
    const shape = { nExact: NaN, n: NaN, nControl: NaN, nTreated: NaN, power: NaN };
    const s = lfSetup(o, shape), want = target(o);
    if (s.why) return s;
    if (!prob(want) || want <= s.alpha / s.sides) return bad('power', shape);
    const zA = z(1 - s.alpha / s.sides), zB = z(want), lbar = s.Qc * s.lc + s.Qt * s.lt;
    const nExact = (zA * Math.sqrt(s.phi(lbar) * (1 / s.Qc + 1 / s.Qt)) + zB * Math.sqrt(s.phi(s.lc) / s.Qc + s.phi(s.lt) / s.Qt)) ** 2 / s.effect ** 2;
    if (!Number.isFinite(nExact) || nExact > 1e12) return bad('not_reached', shape);
    const nControl = Math.ceil(nExact * s.Qc - 1e-9), nTreated = Math.ceil(nExact * s.Qt - 1e-9), n = nControl + nTreated;
    // The other scale's N, so the report can state both (difference scale: the paper's own numbers).
    const otherScale = o.otherScale === false ? undefined : lachinFoulkesN({ ...o, scale: s.scale === 'difference' ? 'logHazardRatio' : 'difference', otherScale: false });
    return { nExact, n, nControl, nTreated, scale: s.scale, ...(otherScale ? { otherScale: { scale: otherScale.scale, nExact: otherScale.nExact, n: otherScale.n } } : {}), power: lfPowerAt(s, n, nControl, nTreated), eventsControl: nControl * s.psi(s.lc), eventsTreated: nTreated * s.psi(s.lt),
      assumes: ['exponential_survival', 'proportional_hazards', 'uniform_accrual', 'dropout_same_in_both_groups'] };
  }
  function lachinFoulkesPower(o = {}) {
    const shape = { power: NaN };
    const s = lfSetup(o, shape);
    if (s.why) return s;
    const nC = o.nControl === undefined ? o.n / (1 + s.ratio) : o.nControl, nT = o.nTreated === undefined ? (o.n === undefined ? NaN : o.n * s.ratio / (1 + s.ratio)) : o.nTreated;
    if (!pos(nC) || !pos(nT)) return bad('n', shape);
    return { power: lfPowerAt(s, nC + nT, nC, nT), scale: s.scale, eventsControl: nC * s.psi(s.lc), eventsTreated: nT * s.psi(s.lt),
      assumes: ['exponential_survival', 'proportional_hazards', 'uniform_accrual', 'dropout_same_in_both_groups'] };
  }

  // ---- non-proportional hazards: log-rank test, piecewise exponential survival (added 19 November 2026) ----
  // cuts = [t1 < t2 < ...] (time from each subject's entry); controlHazards and hazardRatios (treated / control) hold one value per
  // interval (cuts.length + 1). Shortcut for a delayed effect: one control hazard, `delay` and one `hazardRatio` (ratio 1 before delay).
  // Entry uniform over [0, accrual], analysis at `duration` from the first entry, loss to follow-up at `dropoutHazard` in both groups,
  // allocation ratio = treated / control.
  // Lakatos (1988, Biometrics 44:229): time cut into small steps; in step i with d_i the expected events per subject, theta_i the
  // hazard ratio and phi_i = treated / control at risk, the log-rank statistic is about normal with mean
  //   sqrt(n) sum d_i [phi theta / (1 + phi theta) - phi / (1 + phi)] / sqrt(sum d_i phi / (1 + phi)^2)  and variance 1.
  // `steps` (default 4000) equal steps over [0, duration]; at-risk numbers at each step's midpoint.
  function nphSetup(o, shape) {
    const alpha = o.alpha === undefined ? 0.05 : o.alpha, sides = o.sides === undefined ? 2 : o.sides;
    if (!prob(alpha) || (sides !== 1 && sides !== 2)) return bad('alpha_or_sides', shape);
    let cuts, h0, hr;
    if (o.delay !== undefined) {
      if (!pos(o.delay) || !Array.isArray(o.controlHazards) || o.controlHazards.length !== 1 || !pos(o.controlHazards[0]) || !pos(o.hazardRatio) || o.cuts !== undefined || o.hazardRatios !== undefined) return bad('hazards', shape);
      cuts = [o.delay]; h0 = [o.controlHazards[0], o.controlHazards[0]]; hr = [1, o.hazardRatio];
    } else {
      cuts = o.cuts === undefined ? [] : o.cuts; h0 = o.controlHazards; hr = o.hazardRatios;
      if (!Array.isArray(cuts) || !cuts.every(pos) || cuts.some((v, i) => i > 0 && v <= cuts[i - 1])) return bad('cuts', shape);
      if (!Array.isArray(h0) || !Array.isArray(hr) || h0.length !== cuts.length + 1 || hr.length !== cuts.length + 1 || !h0.every(pos) || !hr.every(pos)) return bad('hazards', shape);
    }
    const A = o.accrual === undefined ? 0 : o.accrual, T = o.duration, eta = o.dropoutHazard === undefined ? 0 : o.dropoutHazard;
    const ratio = o.ratio === undefined ? 1 : o.ratio, steps = o.steps === undefined ? 4000 : o.steps;
    if (!(num(A) && A >= 0) || !pos(T) || A > T || !(num(eta) && eta >= 0) || !pos(ratio) || !(Number.isInteger(steps) && steps >= 10 && steps <= 1e6)) return bad('design', shape);
    if (hr.every((v) => v === 1) || hr.every((v, i) => v === 1 || (i > 0 && cuts[i - 1] >= T))) return bad('effect', shape);
    const h1 = h0.map((v, i) => v * hr[i]);
    const cum = (h) => (t) => { let H = 0, a = 0; for (let i = 0; i < h.length; i++) { const b = i < cuts.length ? cuts[i] : Infinity; if (t <= a) break; H += h[i] * (Math.min(t, b) - a); a = b; } return H; };
    return { alpha, sides, cuts, h0, h1, A, T, eta, r1: ratio / (1 + ratio), r0: 1 / (1 + ratio), steps, H0: cum(h0), H1: cum(h1) };
  }
  // Test choice (added 19 November 2026, power-6): `test` = 'logrank' (default), 'fh' (Fleming-Harrington weighted log-rank,
  // weight S(t-)^rho (1 - S(t-))^gamma with S the pooled Kaplan-Meier survival; `rho`, `gamma`, default 0, 0), 'rmst' (difference
  // in restricted mean survival time up to `tau`, Kaplan-Meier estimates, Greenwood-type variance) or 'maxcombo' (the largest
  // |Z| of several Fleming-Harrington statistics, `weights` = [[rho, gamma], ...], default [[0,0],[0,1],[1,0],[1,1]]).
  // Weighted log-rank, asymptotic (the Lakatos sums with weight w_i): mean sqrt(n) sum w d (...) / sqrt(sum w^2 d phi/(1+phi)^2).
  // The pooled survival limit is r0 S0 + r1 S1 (censoring is the same in both groups here), taken at each step's midpoint.
  // Max-combo, asymptotic: the statistics are jointly normal with correlation sum w_a w_b d v / sqrt(...), v = phi/(1+phi)^2
  // (the null form, as the variance above); the critical value is the multivariate normal quantile of the maximum
  // (tally_mvt maxt_quantile) and power is 1 - P(all statistics inside it) at the means (tally_mvt mvt_cdf, df infinite).
  // RMST, asymptotic: mu_g = int_0^tau S_g, Var(mu_g hat) = (1 / n_g) int_0^tau (int_t^tau S_g)^2 h_g(t) / (S_g(t) G(t)) dt, with
  // G the chance of still being followed (entry and loss); Z = (mu_1 - mu_0) / sqrt(Var_1 + Var_0). tau must be <= duration.
  function nphTest(o, s, shape) {
    const t = o.test === undefined ? 'logrank' : o.test;
    const fhPair = (p) => Array.isArray(p) && p.length === 2 && p.every((v) => num(v) && v >= 0 && v <= 5);
    if (t === 'logrank') return { test: t, weights: [[0, 0]] };
    if (t === 'fh') {
      const pr = [o.rho === undefined ? 0 : o.rho, o.gamma === undefined ? 0 : o.gamma];
      return fhPair(pr) ? { test: t, weights: [pr] } : bad('weights', shape);
    }
    if (t === 'maxcombo') {
      const w = o.weights === undefined ? [[0, 0], [0, 1], [1, 0], [1, 1]] : o.weights;
      if (!Array.isArray(w) || w.length < 2 || w.length > 10 || !w.every(fhPair)) return bad('weights', shape);
      return { test: t, weights: w };
    }
    if (t === 'rmst') return pos(o.tau) && o.tau <= s.T ? { test: t, tau: o.tau } : bad('tau', shape);
    return bad('test', shape);
  }
  function nphLakatos(s, weights) {
    const dt = s.T / s.steps, C = (t) => (s.A > 0 ? Math.min(1, Math.max(0, (s.T - t) / s.A)) : 1), K = weights.length;
    const nums = new Float64Array(K), cov = Array.from({ length: K }, () => new Float64Array(K)), w = new Float64Array(K);
    let events = 0;
    for (let i = 0; i < s.steps; i++) {
      const a = i * dt, b = a + dt, m = a + dt / 2;
      const c = Math.exp(-s.eta * m) * C(m);
      const y1 = s.r1 * Math.exp(-s.H1(m)) * c, y0 = s.r0 * Math.exp(-s.H0(m)) * c;
      if (!(y0 > 0 && y1 > 0)) continue;
      const g1 = s.H1(b) - s.H1(a), g0 = s.H0(b) - s.H0(a), d = y1 * g1 + y0 * g0;
      const phi = y1 / y0, th = g1 / g0, v = phi / (1 + phi) ** 2, S = s.r0 * Math.exp(-s.H0(m)) + s.r1 * Math.exp(-s.H1(m));
      for (let k = 0; k < K; k++) w[k] = (weights[k][0] ? S ** weights[k][0] : 1) * (weights[k][1] ? (1 - S) ** weights[k][1] : 1);
      for (let k = 0; k < K; k++) { nums[k] += w[k] * d * (phi * th / (1 + phi * th) - phi / (1 + phi)); for (let j = 0; j <= k; j++) cov[k][j] += w[k] * w[j] * d * v; }
      events += d;
    }
    const e = Array.from(nums, (x, k) => -x / Math.sqrt(cov[k][k])); // e > 0 when the treated group does better
    const corr = Array.from({ length: K }, (_, k) => Array.from({ length: K }, (_, j) => (k === j ? 1 : (k > j ? cov[k][j] : cov[j][k]) / Math.sqrt(cov[k][k] * cov[j][j]))));
    return { e, e1: e[0], corr, eventsPerSubject: events };
  }
  function nphRmst(s, tau) {
    const steps = s.steps, dt = tau / steps, C = (t) => (s.A > 0 ? Math.min(1, Math.max(0, (s.T - t) / s.A)) : 1);
    const one = (H) => { // midpoint sums from tau back to 0: mu and n_g Var
      let tail = 0, v = 0;
      for (let i = steps - 1; i >= 0; i--) {
        const a = i * dt, m = a + dt / 2, Sm = Math.exp(-H(m)), G = Math.exp(-s.eta * m) * C(m);
        const area = tail + Sm * dt / 2; // int_m^tau S
        if (G > 0) v += area * area * (H(a + dt) - H(a)) / (Sm * G);
        tail += Math.exp(-H(a)) / 6 * dt + Sm * 4 / 6 * dt + Math.exp(-H(a + dt)) / 6 * dt; // Simpson panel
      }
      return { mu: tail, v };
    };
    const g1 = one(s.H1), g0 = one(s.H0);
    const sd = Math.sqrt(g1.v / s.r1 + g0.v / s.r0);
    return { e1: (g1.mu - g0.mu) / sd, difference: g1.mu - g0.mu, rmst: [g0.mu, g1.mu] };
  }
  // Power at n for the chosen test (asymptotic). Max-combo needs the critical value once per design (cached on s).
  function nphAt(s, A, n) {
    if (A.corr === undefined || A.corr.length === 1) return nphPowerAt(s, A.e1, n);
    const k = A.corr.length, rn = Math.sqrt(n), c = A.crit;
    const lo = A.e.map((e) => (s.sides === 2 ? -c - e * rn : -Infinity)), hi = A.e.map((e) => c - e * rn);
    const r = M.mvt_cdf(lo, hi, A.corr, Infinity, { abseps: 1e-5 });
    return 1 - r.value;
  }
  function nphAnalytic(s, T, shape) {
    if (T.test === 'rmst') { const R = nphRmst(s, T.tau); return { ...R, method: 'rmst_asymptotic' }; }
    const L = nphLakatos(s, T.weights);
    // The usual weights are linearly dependent (1 = S + (1 - S)), so the correlation is singular: shrink it by 1e-9 towards the
    // identity so the Cholesky factor exists (tally_mvt needs a positive definite matrix; the change in power is below 1e-5).
    L.corr = L.corr.map((row, a) => row.map((v, b) => (a === b ? 1 : v * (1 - 1e-9))));
    if (T.test !== 'maxcombo') return { ...L, method: T.test === 'fh' ? 'weighted_lakatos' : 'lakatos' };
    const key = JSON.stringify([s.alpha, s.sides, L.corr]);
    let crit = critCache.get(key);
    if (crit === undefined) {
      crit = M.maxt_quantile(1 - s.alpha, L.corr, Infinity, s.sides, { abseps: 1e-5 }).value;
      if (critCache.size >= 64) critCache.delete(critCache.keys().next().value);
      critCache.set(key, crit);
    }
    if (!Number.isFinite(crit)) return bad('not_computed', shape);
    return { ...L, crit, method: 'maxcombo_asymptotic' };
  }
  // The max-combo critical value depends on alpha, sides and the correlation only, and maxt_quantile is deterministic (fixed
  // seed), so it is kept per instance (at most 64 designs; about 1.2 s each to compute). power-8, 2026-11-19.
  const critCache = new Map();
  // Max-combo whole n (power-8, 2026-11-19): the same n and power as nFrom's bisection of the QMC power (each QMC call about
  // 0.3 s; the bisection took about 60), found as the whole n with power(n) >= target > power(n - 1). The marginal powers bound
  // the max-combo power (largest marginal <= power <= their sum), bracketing it; a coarse QMC (2e4 points) bisected to half a
  // subject gives a start, then full-precision steps up or down. nExact: linear interpolation of the full power between n - 1
  // and n (the bisection's root differs from it by the curvature and QMC wobble over one subject, recorded in NOTES.md).
  // Falls back to nFrom (the old search) if the walk does not settle within 8 steps or the root is within 0.02 of a whole n.
  function nphMaxN(s, A, want, shape, extra) {
    const memo = new Map(), at = (n) => { if (!memo.has(n)) memo.set(n, nphAt(s, A, n)); return memo.get(n); };
    if (!(at(1e9) >= want)) return bad('not_reached', shape);
    const c = A.crit, marg = (n) => A.e.map((e) => { const m = e * Math.sqrt(n); return s.sides === 1 ? Phi(m - c) : Phi(m - c) + Phi(-m - c); });
    const lowB = (n) => Math.max(...marg(n)), upB = (n) => marg(n).reduce((a, b) => a + b, 0);
    let a = Math.max(2, Math.floor(solveUp(upB, want, 2, 1e9))), b = Math.ceil(solveUp(lowB, want, 2, 1e9));
    // Past about 1e6 subjects the 2e4-point start is too rough for a short walk: the old search decides (review, power-8).
    if (b > 1e6) return nFrom((n) => nphAt(s, A, n), want, 2, shape, extra);
    if (!(b >= a)) b = 1e9;
    const rough = (n) => { const rn = Math.sqrt(n);
      return 1 - M.mvt_cdf(A.e.map((e) => (s.sides === 2 ? -c - e * rn : -Infinity)), A.e.map((e) => c - e * rn), A.corr, Infinity, { abseps: 1e-300, maxpts: 2e4 }).value; };
    while (b - a > 0.5 && b > a * (1 + 1e-12)) { const m = 0.5 * (a + b); if (rough(m) >= want) b = m; else a = m; }
    let j = Math.max(2, Math.ceil(b)), steps = 0;
    while (!(at(j) >= want)) { j++; if (++steps > 8) return nFrom((n) => nphAt(s, A, n), want, 2, shape, extra); }
    while (j > 2 && at(j - 1) >= want) { j--; if (++steps > 8) return nFrom((n) => nphAt(s, A, n), want, 2, shape, extra); }
    if (j === 2 && at(2) >= want) return { nExact: 2, n: 2, power: at(2), ...extra };
    const nExact = j - 1 + (want - at(j - 1)) / (at(j) - at(j - 1));
    // Knife edge: a root within 0.02 of a whole number (the interpolation sat within 3.5e-3 of the bisection root in 24
    // designs) could put the bisection's ceiling on the other side, so the old search decides there (same n, same nExact).
    if (nExact - (j - 1) < 0.02 || j - nExact < 0.02) return nFrom((n) => nphAt(s, A, n), want, 2, shape, extra);
    return { nExact, n: j, power: at(j), ...extra };
  }
  const nphPowerAt = (s, e1, n) => { const m = e1 * Math.sqrt(n);
    return s.sides === 1 ? Phi(m - z(1 - s.alpha)) : Phi(m - z(1 - s.alpha / 2)) + Phi(-m - z(1 - s.alpha / 2)); };
  const NPH_ASSUMES = ['piecewise_exponential_survival', 'uniform_accrual', 'dropout_same_in_both_groups'];
  function nphPower(o = {}) {
    const shape = { power: NaN, events: NaN };
    const s = nphSetup(o, shape);
    if (s.why) return s;
    if (!(num(o.n) && o.n >= 2)) return bad('n', shape);
    const T = nphTest(o, s, shape);
    if (T.why) return T;
    if (o.method === 'simulation') return nphSimulate(s, T, o, shape);
    if (o.method !== undefined && o.method !== 'lakatos' && o.method !== 'analytic') return bad('method', shape);
    const A = nphAnalytic(s, T, shape);
    if (A.why) return A;
    const ev = T.test === 'rmst' ? nphLakatos(s, [[0, 0]]).eventsPerSubject : A.eventsPerSubject;
    const out = { power: nphAt(s, A, o.n), events: ev * o.n, drift: A.e1 * Math.sqrt(o.n), test: T.test, method: A.method, assumes: NPH_ASSUMES };
    if (T.test === 'rmst') { out.rmst = A.rmst; out.difference = A.difference; }
    if (T.test === 'maxcombo') { out.critical = A.crit; out.corr = A.corr; }
    return out;
  }
  function nphN(o = {}) {
    const shape = { nExact: NaN, n: NaN, events: NaN, power: NaN };
    const s = nphSetup(o, shape);
    if (s.why) return s;
    const want = needWant(o, s);
    if (!want) return bad('power', shape);
    const T = nphTest(o, s, shape);
    if (T.why) return T;
    if (o.method !== undefined && o.method !== 'lakatos' && o.method !== 'analytic') return bad('method', shape);
    const A = nphAnalytic(s, T, shape);
    if (A.why) return A;
    if (s.sides === 1 && !((A.e || [A.e1]).some((e) => e > 0))) return bad('effect', shape);
    const extra = { test: T.test, method: A.method, assumes: NPH_ASSUMES };
    const out = A.corr !== undefined && A.corr.length > 1 ? nphMaxN(s, A, want, shape, extra) : nFrom((n) => nphAt(s, A, n), want, 2, shape, extra);
    if (out.why) return out;
    const ev = T.test === 'rmst' ? nphLakatos(s, [[0, 0]]).eventsPerSubject : A.eventsPerSubject;
    return { ...out, events: ev * out.n };
  }
  // Seeded simulation (method: 'simulation', reps default 2000, seed default 1): entry, piecewise exponential survival by inverting
  // the cumulative hazard, exponential loss, censoring at the analysis; ties by the hypergeometric variance. Weighted statistics
  // take the pooled Kaplan-Meier survival just before each time. Max-combo: p = 1 - P(all |Z_k| < max |z|) under the
  // multivariate normal with the correlation estimated from the same data (sum w_a w_b V_j); reject when p < alpha.
  // RMST: Kaplan-Meier area to tau per group, variance sum_{t_j <= tau} A_j^2 d_j / (Y_j (Y_j - d_j)) (A_j the area from t_j
  // to tau); where a group's follow-up ends before tau its curve is carried flat (counted in `rmstShort`).
  function nphSimulate(s, T, o, shape) {
    const reps = o.reps === undefined ? 2000 : o.reps, seed = o.seed === undefined ? 1 : o.seed, n = Math.round(o.n);
    if (!(Number.isInteger(reps) && reps >= 10) || n * reps > 5e7 || !Number.isInteger(seed)) return bad('reps', shape);
    let st = seed >>> 0;
    const rnd = () => { st = (st + 0x6D2B79F5) >>> 0; let t = st; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return (((t ^ (t >>> 14)) >>> 0) + 0.5) / 4294967296; };
    const inv = (h, E) => { let a = 0; for (let i = 0; i < h.length; i++) { const b = i < s.cuts.length ? s.cuts[i] : Infinity, step = h[i] * (b - a); if (E <= step) return a + E / h[i]; E -= step; a = b; } return Infinity; };
    const n1 = Math.round(n * s.r1), tt = new Float64Array(n), ev = new Uint8Array(n), arm = new Uint8Array(n), idx = new Array(n);
    let hits = 0, events = 0, short = 0;
    for (let r = 0; r < reps; r++) {
      for (let j = 0; j < n; j++) {
        const g = j < n1 ? 1 : 0, entry = s.A * rnd(), x = inv(g ? s.h1 : s.h0, -Math.log(rnd())), l = s.eta > 0 ? -Math.log(rnd()) / s.eta : Infinity;
        const c = Math.min(l, s.T - entry);
        tt[j] = Math.min(x, c); ev[j] = x <= c ? 1 : 0; arm[j] = g; idx[j] = j;
      }
      const res = nphStat(tt, ev, arm, idx, s, T, false);
      if (res.reject) hits++;
      events += res.events; if (res.short) short++;
    }
    const power = hits / reps;
    const out = { power, mcse: Math.sqrt(power * (1 - power) / reps), events: events / reps, test: T.test, method: 'simulation', reps, seed, assumes: NPH_ASSUMES };
    if (T.test === 'rmst') out.rmstShort = short;
    return out;
  }
  // The test on one data set (tt time, ev 1 = event, arm 1 = treated, idx a scratch index array). exact = true: the max-combo
  // p-value to 1e-6 (the simulation only needs the side of alpha, found from bounds and a coarse integral first).
  function nphStat(tt, ev, arm, idx, s, T, exact) {
    const n = tt.length;
    let n1 = 0; for (let j = 0; j < n; j++) n1 += arm[j];
    idx.sort((p, q) => tt[p] - tt[q]);
    const crit = z(1 - s.alpha / s.sides), side = (Z) => (s.sides === 1 ? Phi(-Z) : 2 * Phi(-Math.abs(Z)));
    let events = 0; for (let j = 0; j < n; j++) events += ev[j];
    if (T.test === 'rmst') {
      const km = [[], []], Yg = [n - n1, n1];
      for (let j = 0; j < n;) {
        let k = j; const d = [0, 0], c = [0, 0];
        while (k < n && tt[idx[k]] === tt[idx[j]]) { const q = idx[k]; c[arm[q]]++; if (ev[q]) d[arm[q]]++; k++; }
        for (let g = 0; g < 2; g++) { if (d[g] > 0) km[g].push([tt[idx[j]], d[g], Yg[g]]); Yg[g] -= c[g]; }
        j = k;
      }
      let short = false;
      const res = [0, 1].map((g) => {
        const pts = km[g].filter((p) => p[0] <= T.tau), Sv = []; let S = 1, prev = 0, mu = 0;
        for (const [t, d, Y] of pts) { mu += S * (t - prev); prev = t; S *= 1 - d / Y; Sv.push(S); }
        mu += S * (T.tau - prev);
        let maxT = 0; for (let j = 0; j < n; j++) if (arm[j] === g && tt[j] > maxT) maxT = tt[j];
        if (maxT < T.tau && S > 0) short = true;
        let v = 0, area = S * (T.tau - prev); // area from the last event time to tau
        for (let i = pts.length - 1; i >= 0; i--) {
          const [t, d, Y] = pts[i];
          if (Y > d) v += area * area * d / (Y * (Y - d));
          area += (i > 0 ? Sv[i - 1] : 1) * (t - (i > 0 ? pts[i - 1][0] : 0));
        }
        return { mu, v };
      });
      const se = Math.sqrt(res[0].v + res[1].v), Z = se > 0 ? (res[1].mu - res[0].mu) / se : 0;
      return { z: Z, p: side(Z), reject: s.sides === 1 ? Z > crit : Math.abs(Z) > crit, events, short, rmst: [res[0].mu, res[1].mu], difference: res[1].mu - res[0].mu, se };
    }
    const W = T.weights, K = W.length, U = new Float64Array(K), V = Array.from({ length: K }, () => new Float64Array(K)), w = new Float64Array(K);
    let Y1 = n1, Y = n, Sp = 1;
    for (let j = 0; j < n;) {
      let k = j, d = 0, d1 = 0, c1 = 0;
      while (k < n && tt[idx[k]] === tt[idx[j]]) { const q = idx[k]; if (ev[q]) { d++; if (arm[q]) d1++; } if (arm[q]) c1++; k++; }
      if (d > 0) {
        const hv = Y > 1 ? d * (Y1 / Y) * (1 - Y1 / Y) * (Y - d) / (Y - 1) : 0;
        for (let m = 0; m < K; m++) w[m] = (W[m][0] ? Sp ** W[m][0] : 1) * (W[m][1] ? (1 - Sp) ** W[m][1] : 1);
        for (let m = 0; m < K; m++) { U[m] += w[m] * (d1 - d * Y1 / Y); for (let q = 0; q <= m; q++) V[m][q] += w[m] * w[q] * hv; }
        Sp *= 1 - d / Y;
      }
      Y -= k - j; Y1 -= c1; j = k;
    }
    const Z = Array.from(U, (u, m) => (V[m][m] > 0 ? -u / Math.sqrt(V[m][m]) : 0));
    if (T.test !== 'maxcombo') return { z: Z[0], p: side(Z[0]), reject: s.sides === 1 ? Z[0] > crit : Math.abs(Z[0]) > crit, events };
    // Max-combo: statistics with no information (all weights zero) are dropped; p = 1 - P(all Z_k inside the largest).
    const keep = Z.map((_, m) => m).filter((m) => V[m][m] > 0);
    if (!keep.length) return { z: 0, p: 1, reject: false, events, statistics: Z };
    const zmax = Math.max(...keep.map((m) => (s.sides === 2 ? Math.abs(Z[m]) : Z[m])));
    const out = (p, reject) => ({ z: zmax, p, reject, events, statistics: Z });
    const p1 = side(zmax);
    if (keep.length === 1) return out(p1, p1 < s.alpha);
    // Bounds: p is at least the single-statistic p of zmax and at most K times it (Bonferroni).
    if (!exact && p1 >= s.alpha) return out(p1, false);
    if (!exact && keep.length * p1 < s.alpha) return out(keep.length * p1, true);
    // Singular correlation (dependent weights): shrink by 1e-9 towards the identity, as in the asymptotic form.
    const R = keep.map((a) => keep.map((b) => (a === b ? 1 : (a > b ? V[a][b] : V[b][a]) / Math.sqrt(V[a][a] * V[b][b]) * (1 - 1e-9))));
    const lo = keep.map(() => (s.sides === 2 ? -zmax : -Infinity)), hi = keep.map(() => zmax);
    let q = M.mvt_cdf(lo, hi, R, Infinity, { abseps: exact ? 1e-6 : 1e-3 });
    if (!exact && Math.abs(1 - q.value - s.alpha) < 2 * q.error) q = M.mvt_cdf(lo, hi, R, Infinity, { abseps: 1e-5 });
    return out(1 - q.value, 1 - q.value < s.alpha);
  }
  // The test on data: time, event (1 or 0), group (1 = treated, 0 = control), with the nph test options; for checks and for Tally.
  function nphStatistic(o = {}) {
    const shape = { z: NaN, p: NaN };
    const alpha = o.alpha === undefined ? 0.05 : o.alpha, sides = o.sides === undefined ? 2 : o.sides;
    if (!prob(alpha) || (sides !== 1 && sides !== 2)) return bad('alpha_or_sides', shape);
    // Array.from fills holes of a sparse array with undefined, so every element is checked (a NaN time would never advance the tie loop).
    const t = Array.isArray(o.time) ? Array.from(o.time) : null, e = Array.isArray(o.event) ? Array.from(o.event) : null, g = Array.isArray(o.group) ? Array.from(o.group) : null, n = t ? t.length : 0;
    if (n < 2 || !e || !g || e.length !== n || g.length !== n || !t.every((v) => num(v) && v >= 0) || !e.every((v) => v === 0 || v === 1) || !g.every((v) => v === 0 || v === 1)) return bad('data', shape);
    if (!g.includes(0) || !g.includes(1)) return bad('data', shape);
    const s = { alpha, sides, T: Infinity };
    const T = nphTest(o, s, shape);
    if (T.why) return T;
    const r = nphStat(Float64Array.from(t), Uint8Array.from(e), Uint8Array.from(g), Array.from({ length: n }, (_, i) => i), s, T, true);
    // RMST: tau beyond a group's last follow-up (survRM2 refuses such data), or no variance (too few events), gives no answer.
    if (T.test === 'rmst' && r.short) return bad('tau_beyond_follow_up', shape);
    if (T.test === 'rmst' && !(r.se > 0)) return bad('no_variance', shape);
    delete r.reject; delete r.short;
    return r;
  }

  // Anything that is not an object (null, a number, a string) is treated as no input, so nothing throws.
  const safe = (fn) => (o) => fn(o !== null && typeof o === 'object' ? o : {});
  const api = { tPower, tN, tDetectable, tDetectableCurve, fPower, anovaPower, anovaN, interactionPower, interactionN, propPower, propN, corPower, corN,
    survivalHazardRatio, survivalEvents, survivalN, survivalPower, eachControlPower, eachControlN, allContrastsPower,
    regressionPower, regressionN, tostPower, tostN, designEffect, designEffect3, pilotSdUpper, safeguardPower, mdesCluster, iccRange,
    lachinFoulkesN, lachinFoulkesPower, spearmanPower, spearmanN, partialCorPower, partialCorN, varianceRatioPower, varianceRatioN,
    poissonRatesPower, poissonRatesN, kappaPower, kappaN, kappaCIN, factorialPower, factorialN, nphPower, nphN, nphStatistic };
  for (const name of Object.keys(api)) api[name] = safe(api[name]);
  return Object.freeze({ ...api, mvt: M });
}
