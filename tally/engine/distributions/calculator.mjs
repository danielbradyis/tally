// Tally engine, distributions: the probability calculator. Catalogue 1.21 (25 Nov 2026). No data: a distribution, its
// parameters and either a value (giving the density and both tail areas) or a probability (giving the quantile); also
// the area between two values and the points of a curve for a picture. For teaching and for reading tables.
// MIT, Copyright (c) 2026 Daniel Brady. No visible words (names and reasons are codes); no eval; nothing here throws on
// bad input and no result holds NaN or Infinity.
//
//   const C = await load();
//   C.families()                                  the 17 distributions with their parameters
//   C.probability({ dist, params, x })            density, lower = P(X <= x), upper = P(X > x)
//                                                 counts also: atLeast = P(X >= x), below = P(X < x)
//   C.quantile({ dist, params, p, tail })         the x with P(X <= x) = p (tail 'lower', default) or P(X > x) = p ('upper');
//                                                 for counts the smallest x with P(X <= x) >= p (lower), P(X > x) <= p (upper)
//   C.between({ dist, params, from, to })         P(from <= X <= to)
//   C.curve({ dist, params, from, to, points })   x, density and lower over a grid (counts: every whole number in range)
//
// Tail areas and quantiles: Boost.Math in WebAssembly (module/tally_dist.mjs), with closed forms for the exponential,
// uniform and Weibull and the normal routines for the lognormal. Densities are computed here from the standard formulas
// (Johnson, Kotz and Balakrishnan, Continuous Univariate Distributions, 2nd ed., 1994-95; Johnson, Kemp and Kotz,
// Univariate Discrete Distributions, 3rd ed., 2005), with ln Gamma from the Lanczos approximation (g = 7, 9 terms;
// Lanczos 1964, SIAM J Numer Anal B 1:86):
//   noncentral chi-square  sum_j Poisson(j; nc/2) x central chi-square density on df + 2j
//   noncentral F           the same mixture over F-type densities with df1 + 2j
//   noncentral t           C sum_k Gamma((df + k + 1)/2) z^k / k!,  z = nc x sqrt(2) / sqrt(df + x^2)
//                          (JKB eq 31.15), summed to the end of its mass; where it alternates strongly the integral
//                          form of the density is used (see pdfNct). A small noncentral t tail area is integrated
//                          here too (see nctSmallLower): Boost.Math is slow and, far out, inaccurate there
// Densities through ln Gamma are good to about 1e-16 n ln n relative (measured 3e-10 at a size of 1e5). Above a size of 1e5 (df / 2,
// shape, a or b, the number of trials, a Poisson mean or count, the population total) the density is withheld: null
// with densityReason 'parameters_too_large_for_density'; the tail areas and quantiles are still given. The t density
// has no such limit (its ln Gamma ratio is taken from a series). A density that is unbounded at the point asked
// (chi-square with df below 2 at 0, and the like) is null with densityReason 'unbounded_here'. Where a density cannot
// be worked out to full accuracy (an overflow; a noncentral t integral that does not settle) it is null
// with densityReason 'density_not_computable_here'. A null density never stops the tail areas from being given.
// Limits of the distribution routines (refused as outside_computable_range): noncentral df up to 1e4, noncentrality
// up to 100 (t) or 1e4 (chi-square, F); negative binomial p above 1e-4; hypergeometric total below 1e7; binomial n
// below 2^31; Poisson mean below 2e9.
// Parameters (all required unless a default is shown):
//   normal { mean = 0, sd = 1 }   t { df }   chi_square { df }   f { df1, df2 }   beta { a, b }   gamma { shape, scale = 1 }
//   lognormal { meanlog = 0, sdlog = 1 }   exponential { rate = 1 }   uniform { min = 0, max = 1 }   weibull { shape, scale = 1 }
//   noncentral_t { df, nc }   noncentral_chi_square { df, nc }   noncentral_f { df1, df2, nc }
//   binomial { n, p }   poisson { mean }   negative_binomial { successes, p } (failures before that many successes)
//   hypergeometric { total, marked, sample } (marked items in a sample drawn without replacement)
// Refusals { ok: false, analysis: 'probability_calculator', reason, ... }: request_missing, unknown_distribution,
// bad_parameter and unknown_parameter (with `parameter`), bad_x, bad_p (must be above 0 and below 1), bad_tail,
// bad_range, bad_points, range_too_wide (a curve of counts over more than 2001 values: give from and to),
// outside_computable_range (the distribution routines cannot work at these parameters).
import { load as loadBoost, DOMAIN } from './module/tally_dist.mjs';

const A = 'probability_calculator';
const refuse = (reason, extra = {}) => ({ ok: false, analysis: A, reason, ...extra });
const fin = v => typeof v === 'number' && Number.isFinite(v);
const pos = v => fin(v) && v > 0;
const whole = v => Number.isInteger(v) && v >= 0;
const LN_SQRT_2PI = 0.9189385332046727;
export const DENSITY_SIZE_MAX = 1e5;   // above this, ln Gamma differences cost more than 1e-10 of a density: it is withheld
const LANCZOS = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
/** ln Gamma(x) for x > 0. */
export function lnGamma(x) {
  if (x < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * x)) - lnGamma(1 - x);   // reflection
  const y = x - 1; let a = LANCZOS[0]; const t = y + 7.5;
  for (let i = 1; i < 9; i++) a += LANCZOS[i] / (y + i);
  return LN_SQRT_2PI + (y + 0.5) * Math.log(t) - t + Math.log(a);
}
const lnChoose = (n, k) => (k === 0 || k === n ? 0 : lnGamma(n + 1) - lnGamma(k + 1) - lnGamma(n - k + 1));   // exact at the ends
const xlogy = (x, y) => (x === 0 ? 0 : x * Math.log(y));        // 0 ln 0 = 0
const xlog1py = (x, y) => (x === 0 ? 0 : x * Math.log1p(y));

// Densities of the central families.
const pdfNorm = z => Math.exp(-0.5 * z * z - LN_SQRT_2PI);
// ln[Gamma(y + 1/2) / Gamma(y)]: the difference of two ln Gamma values loses digits as y grows, so from y = 50 the
// asymptotic series is used (Tricomi and Erdelyi 1951; terms to y^-7, below 1e-16 there).
function lnGammaRatioHalf(y) {
  if (y < 50) return lnGamma(y + 0.5) - lnGamma(y);
  const u = 1 / y, u2 = u * u;
  return 0.5 * Math.log(y) - u / 8 + u * u2 / 192 - u * u2 * u2 / 640 + 17 * u * u2 * u2 * u2 / 14336;
}
// log(1 + x^2 / v): past |x| = 1e150 the square overflows, and it is 2 log|x| - log v to the last digit
const pdfT = (x, v) => Math.exp(lnGammaRatioHalf(v / 2) - 0.5 * Math.log(v * Math.PI) - (v + 1) / 2 * (Math.abs(x) > 1e150 ? 2 * Math.log(Math.abs(x)) - Math.log(v) : Math.log1p(x / v * x)));
function pdfGamma(x, k, scale) {
  if (x < 0) return 0;
  if (x === 0) return k < 1 ? null : k === 1 ? 1 / scale : 0;                      // unbounded at 0 when the shape is below 1
  const u = x / scale; return Math.exp((k - 1) * Math.log(u) - u - lnGamma(k)) / scale;
}
function pdfBeta(x, a, b) {
  if (x < 0 || x > 1) return 0;
  if (x === 0) return a < 1 ? null : a === 1 ? b : 0;
  if (x === 1) return b < 1 ? null : b === 1 ? a : 0;
  return Math.exp(lnGamma(a + b) - lnGamma(a) - lnGamma(b) + (a - 1) * Math.log(x) + (b - 1) * Math.log1p(-x));
}
// F-type density with numerator "half df" a (not necessarily d1 / 2: the noncentral mixture shifts it), ratio r = d1 / d2.
function pdfFType(x, a, b, r) {
  if (x < 0) return 0;
  if (x === 0) return a < 1 ? null : a === 1 ? r * Math.exp(lnGamma(a + b) - lnGamma(a) - lnGamma(b)) : 0;
  return Math.exp(lnGamma(a + b) - lnGamma(a) - lnGamma(b) + a * Math.log(r) + (a - 1) * Math.log(x) - (a + b) * Math.log1p(r * x));
}
// Poisson-weighted sum of term(j), j = 0, 1, ..., weights Poisson(j; m), started at the largest weight.
function poissonMix(m, term) {
  if (m === 0) { const f = term(0); return f === null ? null : Number.isFinite(f) ? f : NaN; }
  const w = j => Math.exp(xlogy(j, m) - m - lnGamma(j + 1)), j0 = Math.floor(m);
  // beyond m + 40 sqrt(m) + 40 the Poisson weights are below 1e-300 of the total: a fixed, short loop even when every
  // term underflows to 0
  const top = Math.ceil(m + 40 * Math.sqrt(m) + 40);
  let total = 0;
  const add = j => { const f = term(j); if (f === null) return null; const t = w(j) * f; if (!Number.isFinite(t)) return NaN; total += t; return t; };
  for (let j = j0; j >= 0; j--) { const t = add(j); if (t === null) return null; if (Number.isNaN(t)) return NaN; if (t < 1e-18 * total && j < j0) break; }
  for (let j = j0 + 1; j <= top; j++) { const t = add(j); if (t === null) return null; if (Number.isNaN(t)) return NaN; if (total > 0 && t < 1e-18 * total) break; }
  return total;
}

export function createCalculator({ B }) {
  const ok = v => (Number.isFinite(v) ? v : NaN);
  // ---- Noncentral t where a tail area is small (review of the last fix, Finding 1, 25 Nov 2026) ----
  // The Boost.Math routine takes up to 4 ms for one small tail area (70 ms at df 0.01), which froze a curve of 4001
  // points for up to 54 s, and in the far tail opposite the noncentrality it is not accurate (df 30, nc 20, x = -1e6:
  // 4.0e-277 where the true value is 7.2e-271). A small tail area is therefore integrated here, from the definition
  // T = (Z + nc) / sqrt(V / df), Z standard normal, V chi-square on df (JKB ch. 31), with s the distance of Z + nc
  // from 0 and r = df / x^2:
  //   x < 0:  P(T <= x) = integral over s > 0 of phi(s + nc) P(V <= r s^2)
  //   x > 0:  P(T <= x) = Phi(-nc) + integral over s > 0 of phi(s - nc) P(V > r s^2)
  // Every term is positive, so nothing is lost by subtraction however small the area. The chi-square areas are
  // Boost.Math's (fast and exact to rounding). Measured: equal to the central t area at nc = 0 to 1e-15 relative and to
  // the Boost.Math noncentral t wherever that routine is good (areas above 1e-6: 1e-12).
  //
  // bellTrapezium(g, u0, h) ("bell"): the integral over all u of a single-peaked g >= 0 that falls away at least exponentially on both
  // sides, by the trapezium rule (for such a function its error falls faster than any power of the step). It climbs
  // from u0 to the peak, sums outwards until a term is below 1e-17 of the sum, and halves the step until two
  // interleaved sums agree to 1e-11. NaN when it cannot (g underflows at u0, or no agreement): the caller falls back.
  function bellTrapezium(g, u0, h) {
    let c = u0, gc = g(c), n = 1;
    if (!(gc > 0) || gc === Infinity) return NaN;
    for (const dir of [1, -1]) for (;;) { const t = g(c + dir * h); if (++n > 4000) return NaN; if (!(t > gc)) break; c += dir * h; gc = t; }
    const side = (start, dir, total) => { let s = 0; for (let k = 0; ; k++) { const t = g(start + dir * k * h); if (++n > 40000 || !(t >= 0) || t === Infinity) return NaN; s += t; if (t <= 1e-17 * (total + s)) return s; } };
    const sum = off => { const up = side(c + off, 1, 0); return up + side(c + off - h, -1, up); };
    let a = sum(0);
    for (let i = 0; i < 6; i++) {
      const b = sum(h / 2);
      if (!(a > 0) || !(b > 0)) return NaN;
      if (Math.abs(a - b) <= 1e-11 * (a + b) / 2) return (a + b) / 2 * h;
      a += b; h /= 2;
    }
    return NaN;
  }
  // bellAdaptive(g, u0, h): the same integral as bell, for large df (review round 1, 26 Nov 2026). There the peak is
  // narrow (width about 1 / sqrt(2 df)) but one side can fall away slowly (as e^u where g is proportional to s), so a
  // single fine step costs thousands of points. It climbs to the peak with step h as bell does, steps outwards with
  // doubling steps until g is below 1e-22 of the peak, then integrates adaptively by 15-point Gauss-Kronrod: the
  // piece with the largest error estimate |K15 - G7| is halved until the sum of the estimates is below 1e-12 of the
  // integral (K15 itself is far more accurate than that estimate). NaN when it cannot (as bell).
  const GK_X = [0.991455371120812639, 0.949107912342758525, 0.864864423359769073, 0.741531185599394440, 0.586087235467691130, 0.405845151377397167, 0.207784955007898468, 0];
  const GK_WK = [0.022935322010529225, 0.063092092629978553, 0.104790010322250184, 0.140653259715525919, 0.169004726639267903, 0.190350578064785410, 0.204432940075298892, 0.209482141084727828];
  const GK_WG = [0.129484966168869693, 0.279705391489276668, 0.381830050505118945, 0.417959183673469388];
  function bellAdaptive(g, u0, h) {
    let c = u0, gc = g(c), n = 1;
    if (!(gc > 0) || gc === Infinity) return NaN;
    for (const dir of [1, -1]) for (;;) { const t = g(c + dir * h); if (++n > 4000) return NaN; if (!(t > gc)) break; c += dir * h; gc = t; }
    const ends = [];
    for (const dir of [-1, 1]) {
      let e = c, step = h;
      for (let i = 0; ; i++) { e += dir * step; step *= 2; const t = g(e); if (i > 60 || !(t >= 0) || t === Infinity) return NaN; if (t <= 1e-22 * gc) break; }
      ends.push(e);
    }
    const piece = (a, b) => {
      const m = (a + b) / 2, r = (b - a) / 2; let k = 0, gs = 0;
      for (let i = 0; i < 8; i++) {
        const f = i === 7 ? g(m) : g(m - r * GK_X[i]) + g(m + r * GK_X[i]);
        if (!(f >= 0) || f === Infinity) return null;
        k += GK_WK[i] * f; if (i % 2) gs += GK_WG[(i - 1) / 2] * f;
      }
      return { a, b, k: k * r, e: Math.abs(k - gs) * r };
    };
    const list = [];
    for (const [a, b] of [[ends[0], c], [c, ends[1]]]) for (let j = 0; j < 2; j++) { const p = piece(a + (b - a) * j / 2, a + (b - a) * (j + 1) / 2); if (!p) return NaN; list.push(p); }
    for (let it = 0; it < 400; it++) {
      let sum = 0, err = 0, w = 0;
      for (let i = 0; i < list.length; i++) { sum += list[i].k; err += list[i].e; if (list[i].e > list[w].e) w = i; }
      if (!(sum > 0)) return NaN;
      if (err <= 1e-10 * sum) return sum;
      const { a, b } = list[w], m = (a + b) / 2, p = piece(a, m), q = piece(m, b);
      if (!p || !q) return NaN;
      list.splice(w, 1, p, q);
    }
    return NaN;
  }
  const NCT_R_MIN = 1e-24;   // below this r the chi-square area is its first term, (r s^2 / 2)^(df/2) / Gamma(df/2 + 1), to 1e-19
  // P(T <= x; df v, noncentrality d) by the integrals above: accurate wherever the answer is small. 1 where it is
  // plainly not small (x > 0 with d <= 0: at least a half); NaN where the integral cannot be done here.
  function nctSmallLower(x, v, d) {
    const p0 = B.norm_cdf(-d);
    if (x * x === 0) return p0;                                  // |x| below 1e-162: the area at 0
    if (x > 0 && d <= 0) return 1;
    if (x < 0 && p0 === 0) return 0;                             // P(T <= x) < P(T <= 0) = Phi(-d), itself below the smallest number
    const r = v / x / x;
    if (x < 0 && r < NCT_R_MIN) { const x0 = -Math.sqrt(v / NCT_R_MIN) / 2; return nctSmallLower(x0, v, d) * Math.pow(x0 / x, v); }   // the far tail is an exact power law
    const c = Math.min(d * d / 2, 700), h = Math.min(0.25, 1 / Math.sqrt(2 * (v + 1))), k = Math.exp(-c - LN_SQRT_2PI);
    const bell = v > NCT_BOOST_DF ? bellAdaptive : bellTrapezium;
    if (x < 0) {
      const s0 = 2 * (v + 1) / (d + Math.sqrt(d * d + 4 * (v + 1) * (1 + r)));   // near the peak: s (s + d) + r s^2 = df + 1
      return k * bell(u => { const s = Math.exp(u); return s * Math.exp(c - (s + d) * (s + d) / 2) * B.chi2_cdf(r * s * s, v); }, Math.log(s0), h);
    }
    // start near the peak: s = nc where the chi-square area is still near 1 there, else s = x, where r s^2 = df and the
    // area falls away (at large df it falls within about 1 / sqrt(2 df) of that point; review round 1, 26 Nov 2026)
    return p0 + k * bell(u => { const s = Math.exp(u); return s * Math.exp(c - (s - d) * (s - d) / 2) * B.chi2_sf(r * s * s, v); }, Math.log(Math.max(d / (1 + r), Math.min(d, x))), h);
  }
  // Tail areas: the integral where either tail is below NCT_SMALL (Boost.Math is slow from about 1e-3 down), the
  // Boost.Math routine elsewhere and wherever the integral cannot be done. At most one integral is asked for at a point
  // that is not deep in a tail (review round 1, 26 Nov 2026: running both before the fallback made curves at df 1e4
  // take 3 to 8 s, as the integral's step shrinks as 1 / sqrt(2 df)):
  //   df above 200: Boost.Math first (fast there, and equal to the integral to 1e-9 wherever its area is 1e-6 or more:
  //     calculator-nct-speed.test.mjs); the integral only where Boost.Math gives an area below 1e-6 (it is not right
  //     there: df 201, nc 100, x 30 gives 0, true 3.1e-267), or first where the approximation puts the tail below 1e-4.
  //   df up to 200: the tail that a normal approximation (Abramowitz and Stegun 26.7.10) says is the smaller is
  //     integrated; the other only if the first turns out above 1 - NCT_SMALL (the guess was wrong).
  const NCT_SMALL = 0.01, NCT_BOOST_DF = 200, NCT_BOOST_GOOD = 1e-6;
  const nctApproxLower = (x, v, d) => B.norm_cdf((x * (1 - 1 / (4 * v)) - d) / Math.sqrt(1 + x * x / (2 * v)));
  // A Boost.Math value outside [0, 1] (df 1e4, nc 37.5, x 72.77: nct_cdf 1.0000000000066; also NaN, "series did not
  // converge") is taken as not available (second look, 26 Nov 2026): the tails then come from the integrals, the
  // other tail's when that is small, else this tail's; NaN only when neither can be had. nctSmallLower's quick 1
  // ("at least a half", x > 0 with nc <= 0, and the mirror) is never given as a value.
  const unitOk = b => b >= 0 && b <= 1;
  function nctTail(x, v, d, upper) {
    const boost = () => (upper ? B.nct_sf(x, v, d) : B.nct_cdf(x, v, d));
    if (d === 0) return boost();
    const tail = lo => (lo ? nctSmallLower(x, v, d) : nctSmallLower(-x, v, -d));     // lower tail, or upper tail
    const exact = (lo, a) => unitOk(a) && !(lo ? x > 0 && d <= 0 : x < 0 && d >= 0);  // not the quick 1
    const give = (lo, a) => (lo === !upper ? a : 1 - a);                               // tail lo as the tail asked for
    if (v > NCT_BOOST_DF) {
      // where the normal approximation puts this tail below 1e-4, Boost.Math (slow there) is skipped; this only
      // chooses the order: the integral is kept only if it is below NCT_SMALL, and Boost.Math answers otherwise
      const a = upper ? 1 - nctApproxLower(x, v, d) : nctApproxLower(x, v, d);
      let s;
      if (a < 1e-4) { s = tail(!upper); if (s >= 0 && s < NCT_SMALL) return s; }
      const b = boost(); if (unitOk(b) && !(b < NCT_BOOST_GOOD)) return b;
      if (s === undefined) { s = tail(!upper); if (s >= 0 && s < NCT_SMALL) return s; }
      if (unitOk(b)) return b;
      const o = tail(upper);
      if (o >= 0 && o < NCT_SMALL) return 1 - o;
      return exact(!upper, s) ? s : exact(upper, o) ? 1 - o : NaN;
    }
    let small = !(nctApproxLower(x, v, d) >= 0.5), a = tail(small);
    if (!(a < NCT_SMALL) && a > 1 - NCT_SMALL) { small = !small; a = tail(small); }
    if (a < NCT_SMALL) return give(small, a);
    const b = boost();
    return unitOk(b) ? b : exact(small, a) ? give(small, a) : NaN;
  }
  const nctLower = (x, v, d) => nctTail(x, v, d, false), nctUpper = (x, v, d) => nctTail(x, v, d, true);
  // Noncentral t density. A negative noncentrality is mirrored (f(x; nc) = f(-x; -nc)), so nc > 0 below.
  //   x >= 0: every term of the series is positive; it is summed to the end of its mass (no fixed cap: the largest
  //           term sits near k* = (z^2/2 + sqrt(z^4/4 + 2 z^2 df)) / 2).
  //   x < 0:  the series alternates and loses about exp(2 |w|) digits, w = z sqrt((df + 1) / 2); it is used for
  //           |w| <= 3 only. Beyond that the integral form of the density is used (JKB eq 31.14):
  //           f(x) = K integral over y > 0 of y^df exp(-(y - m)^2 / 2), m = nc x / sqrt(df + x^2),
  //           K = df^(df/2) exp(-df nc^2 / (2 (df + x^2))) / [sqrt(pi) Gamma(df/2) 2^((df-1)/2) (df + x^2)^((df+1)/2)],
  //           every term positive (no tail areas: before 25 Nov 2026 two slow ones were asked for at every point).
  //           Should that integral fail, the tail-area identity f(x) = (df / x) [F(x sqrt(1 + 2/df); df + 2, nc)
  //           - F(x; df, nc)] is the fallback.
  function pdfNct(x, v, d) {
    if (d === 0) return pdfT(x, v);
    if (d < 0) return pdfNct(-x, v, -d);
    const z = d * x * Math.SQRT2 / Math.sqrt(v + x * x), w = z * Math.sqrt((v + 1) / 2);
    if (w < -3) {
      const m = d * x / Math.sqrt(v + x * x), lnK = v / 2 * Math.log(v) - d * d / 2 - 0.5 * Math.log(Math.PI) - lnGamma(v / 2) - (v - 1) / 2 * Math.LN2 - (v + 1) / 2 * Math.log(v + x * x);
      // ln of the integrand in u = ln y (K exp(-df nc^2 / ...) exp(-m^2 / 2) = exp(lnK)); its peak is at y (y - m) = df + 1
      const L = u => { const y = Math.exp(u); return lnK + (v + 1) * u - y * y / 2 + m * y; }, u0 = Math.log(2 * (v + 1) / (Math.sqrt(m * m + 4 * (v + 1)) - m)), L0 = L(u0);
      if (Math.exp(L0) === 0) return 0;                          // below the smallest positive number
      const q = Math.exp(L0) * (v > NCT_BOOST_DF ? bellAdaptive : bellTrapezium)(u => Math.exp(L(u) - L0), u0, Math.min(0.25, 1 / Math.sqrt(2 * (v + 1))));
      if (q >= 0) return q;
      const f = (v / x) * (nctLower(x * Math.sqrt(1 + 2 / v), v + 2, d) - nctLower(x, v, d));
      return f >= 0 ? f : NaN;
    }
    const az = Math.abs(z), lnC = v / 2 * Math.log(v) - d * d / 2 - 0.5 * Math.log(Math.PI) - lnGamma(v / 2) - (v + 1) / 2 * Math.log(v + x * x);
    const peak = (az * az / 2 + Math.sqrt(az ** 4 / 4 + 2 * az * az * v)) / 2, last = Math.ceil(peak + 40 * Math.sqrt(peak + 1) + 60);
    if (z > 0 && peak > 64) return pdfNctPositive(lnC, v, az, peak, last);
    let sum = 0;
    for (let k = 0; k <= last; k++) {
      const mag = Math.exp(lnC + lnGamma((v + k + 1) / 2) + xlogy(k, az) - lnGamma(k + 1));
      if (!Number.isFinite(mag)) return NaN;
      sum += z < 0 && k % 2 ? -mag : mag;
      if (k > peak && mag < 1e-18 * Math.abs(sum)) break;
    }
    return sum >= 0 ? sum : NaN;
  }
  // The all-positive series (z > 0) when its mass sits far from k = 0 (calculator nct speed job, 26 Nov 2026): summed
  // outwards from its largest term instead of from k = 0, which cost two ln Gamma values for each of up to 2e4 terms
  // (a curve of 4001 points at df 50, nc 100 took 2.9 s). Terms are scaled by the one at the peak, so nothing
  // underflows before the end. Each parity (k even, k odd) steps by two with the exact ratio
  // t(k + 2) / t(k) = z^2 (df + k + 1) / (2 (k + 1) (k + 2)), started afresh from ln Gamma every 32 steps so that
  // rounding cannot build up. The terms rise to one peak and then fall, so each walk stops at the first term below
  // 1e-19 of the sum beyond the peak.
  function pdfNctPositive(lnC, v, az, peak, last) {
    const lnT = k => lnGamma((v + k + 1) / 2) + xlogy(k, az) - lnGamma(k + 1), k0 = Math.min(Math.floor(peak), last), L0 = lnT(k0), z2 = az * az;
    if (!Number.isFinite(L0)) return NaN;
    let sum = 0;
    for (const start of [k0, k0 + 1]) {
      let t = 0;
      for (let k = start, i = 0; k <= last; k += 2, i++) {                         // upwards
        t = i % 32 === 0 ? Math.exp(lnT(k) - L0) : t * z2 * (v + k - 1) / (2 * k * (k - 1));
        if (!Number.isFinite(t)) return NaN;
        sum += t;
        if (k > peak && t < 1e-19 * sum) break;
      }
      for (let k = start - 2, i = 1; k >= 0; k -= 2, i++) {                        // downwards
        t = i % 32 === 0 ? Math.exp(lnT(k) - L0) : (i === 1 ? Math.exp(lnT(k) - L0) : t * 2 * (k + 1) * (k + 2) / (z2 * (v + k + 1)));
        if (!Number.isFinite(t)) return NaN;
        sum += t;
        if (t < 1e-19 * sum) break;
      }
    }
    const f = Math.exp(lnC + L0) * sum;
    return f >= 0 ? f : NaN;
  }
  const noncentralOk = (df, nc) => df <= DOMAIN.dfMax && Math.abs(nc) <= DOMAIN.nctDeltaMax;
  // Each family: its parameters [name, default (undefined = required), check]; whether it is a count; and its five
  // functions of (x or p, q) with q the checked parameters.
  const F = {
    normal: { params: [['mean', 0, fin], ['sd', 1, pos]],
      pdf: (x, q) => pdfNorm((x - q.mean) / q.sd) / q.sd, cdf: (x, q) => B.norm_cdf((x - q.mean) / q.sd), sf: (x, q) => B.norm_sf((x - q.mean) / q.sd),
      quantile: (p, q) => q.mean + q.sd * B.norm_quantile(p), isf: (p, q) => q.mean + q.sd * B.norm_isf(p) },
    t: { params: [['df', undefined, pos]],
      pdf: (x, q) => pdfT(x, q.df), cdf: (x, q) => B.t_cdf(x, q.df), sf: (x, q) => B.t_sf(x, q.df), quantile: (p, q) => B.t_quantile(p, q.df), isf: (p, q) => B.t_isf(p, q.df) },
    chi_square: { size: q => q.df / 2, params: [['df', undefined, pos]],
      pdf: (x, q) => pdfGamma(x, q.df / 2, 2), cdf: (x, q) => (x <= 0 ? 0 : B.chi2_cdf(x, q.df)), sf: (x, q) => (x <= 0 ? 1 : B.chi2_sf(x, q.df)),
      quantile: (p, q) => B.chi2_quantile(p, q.df), isf: (p, q) => B.chi2_isf(p, q.df) },
    f: { size: q => Math.max(q.df1, q.df2) / 2, params: [['df1', undefined, pos], ['df2', undefined, pos]],
      pdf: (x, q) => pdfFType(x, q.df1 / 2, q.df2 / 2, q.df1 / q.df2), cdf: (x, q) => (x <= 0 ? 0 : B.f_cdf(x, q.df1, q.df2)), sf: (x, q) => (x <= 0 ? 1 : B.f_sf(x, q.df1, q.df2)),
      quantile: (p, q) => B.f_quantile(p, q.df1, q.df2), isf: (p, q) => B.f_isf(p, q.df1, q.df2) },
    beta: { size: q => Math.max(q.a, q.b), params: [['a', undefined, pos], ['b', undefined, pos]],
      pdf: (x, q) => pdfBeta(x, q.a, q.b), cdf: (x, q) => (x <= 0 ? 0 : x >= 1 ? 1 : B.beta_cdf(x, q.a, q.b)), sf: (x, q) => (x <= 0 ? 1 : x >= 1 ? 0 : B.beta_sf(x, q.a, q.b)),
      quantile: (p, q) => B.beta_quantile(p, q.a, q.b), isf: (p, q) => B.beta_isf(p, q.a, q.b) },
    gamma: { size: q => q.shape, params: [['shape', undefined, pos], ['scale', 1, pos]],
      pdf: (x, q) => pdfGamma(x, q.shape, q.scale), cdf: (x, q) => (x <= 0 ? 0 : B.gamma_cdf(x, q.shape, q.scale)), sf: (x, q) => (x <= 0 ? 1 : B.gamma_sf(x, q.shape, q.scale)),
      quantile: (p, q) => B.gamma_quantile(p, q.shape, q.scale), isf: (p, q) => B.gamma_isf(p, q.shape, q.scale) },
    lognormal: { params: [['meanlog', 0, fin], ['sdlog', 1, pos]],
      pdf: (x, q) => (x <= 0 ? 0 : pdfNorm((Math.log(x) - q.meanlog) / q.sdlog) / (q.sdlog * x)),
      cdf: (x, q) => (x <= 0 ? 0 : B.norm_cdf((Math.log(x) - q.meanlog) / q.sdlog)), sf: (x, q) => (x <= 0 ? 1 : B.norm_sf((Math.log(x) - q.meanlog) / q.sdlog)),
      quantile: (p, q) => Math.exp(q.meanlog + q.sdlog * B.norm_quantile(p)), isf: (p, q) => Math.exp(q.meanlog + q.sdlog * B.norm_isf(p)) },
    exponential: { params: [['rate', 1, pos]],
      pdf: (x, q) => (x < 0 ? 0 : q.rate * Math.exp(-q.rate * x)), cdf: (x, q) => (x <= 0 ? 0 : -Math.expm1(-q.rate * x)), sf: (x, q) => (x <= 0 ? 1 : Math.exp(-q.rate * x)),
      quantile: (p, q) => -Math.log1p(-p) / q.rate, isf: (p, q) => -Math.log(p) / q.rate },
    uniform: { params: [['min', 0, fin], ['max', 1, fin]], check: q => (q.max > q.min && Number.isFinite(q.max - q.min) ? null : 'max'),
      pdf: (x, q) => (x < q.min || x > q.max ? 0 : 1 / (q.max - q.min)), cdf: (x, q) => (x <= q.min ? 0 : x >= q.max ? 1 : (x - q.min) / (q.max - q.min)),
      sf: (x, q) => (x <= q.min ? 1 : x >= q.max ? 0 : (q.max - x) / (q.max - q.min)), quantile: (p, q) => q.min + p * (q.max - q.min), isf: (p, q) => q.max - p * (q.max - q.min) },
    weibull: { params: [['shape', undefined, pos], ['scale', 1, pos]],
      pdf: (x, q) => { if (x < 0) return 0; if (x === 0) return q.shape < 1 ? null : q.shape === 1 ? 1 / q.scale : 0; const u = x / q.scale; return q.shape / q.scale * Math.exp((q.shape - 1) * Math.log(u) - u ** q.shape); },
      cdf: (x, q) => (x <= 0 ? 0 : -Math.expm1(-((x / q.scale) ** q.shape))), sf: (x, q) => (x <= 0 ? 1 : Math.exp(-((x / q.scale) ** q.shape))),
      quantile: (p, q) => q.scale * (-Math.log1p(-p)) ** (1 / q.shape), isf: (p, q) => q.scale * (-Math.log(p)) ** (1 / q.shape) },
    noncentral_t: { params: [['df', undefined, pos], ['nc', undefined, fin]], check: q => (noncentralOk(q.df, q.nc) ? null : 'outside'),
      pdf: (x, q) => pdfNct(x, q.df, q.nc), cdf: (x, q) => nctLower(x, q.df, q.nc), sf: (x, q) => nctUpper(x, q.df, q.nc),
      quantile: (p, q) => B.nct_quantile(p, q.df, q.nc), isf: (p, q) => B.nct_isf(p, q.df, q.nc) },
    noncentral_chi_square: { params: [['df', undefined, pos], ['nc', undefined, v => fin(v) && v >= 0]], check: q => (q.df <= DOMAIN.dfMax && q.nc <= DOMAIN.lambdaMax ? null : 'outside'),
      pdf: (x, q) => (x < 0 ? 0 : poissonMix(q.nc / 2, j => pdfGamma(x, q.df / 2 + j, 2))),
      cdf: (x, q) => (x <= 0 ? 0 : B.ncchi2_cdf(x, q.df, q.nc)), sf: (x, q) => (x <= 0 ? 1 : B.ncchi2_sf(x, q.df, q.nc)),
      quantile: (p, q) => B.ncchi2_quantile(p, q.df, q.nc), isf: (p, q) => B.ncchi2_isf(p, q.df, q.nc) },
    noncentral_f: { params: [['df1', undefined, pos], ['df2', undefined, pos], ['nc', undefined, v => fin(v) && v >= 0]],
      check: q => (q.df1 <= DOMAIN.dfMax && q.df2 <= DOMAIN.dfMax && q.nc <= DOMAIN.lambdaMax ? null : 'outside'),
      pdf: (x, q) => (x < 0 ? 0 : poissonMix(q.nc / 2, j => pdfFType(x, q.df1 / 2 + j, q.df2 / 2, q.df1 / q.df2))),
      cdf: (x, q) => (x <= 0 ? 0 : B.ncf_cdf(x, q.df1, q.df2, q.nc)), sf: (x, q) => (x <= 0 ? 1 : B.ncf_sf(x, q.df1, q.df2, q.nc)),
      quantile: (p, q) => B.ncf_quantile(p, q.df1, q.df2, q.nc), isf: (p, q) => B.ncf_isf(p, q.df1, q.df2, q.nc) },
    binomial: { discrete: true, size: q => q.n, params: [['n', undefined, v => whole(v) && v >= 1], ['p', undefined, v => fin(v) && v >= 0 && v <= 1]], support: q => [0, q.n],
      pdf: (k, q) => Math.exp(lnChoose(q.n, k) + xlogy(k, q.p) + xlog1py(q.n - k, -q.p)),
      cdf: (k, q) => B.binom_cdf(k, q.n, q.p), sf: (k, q) => B.binom_sf(k, q.n, q.p), quantile: (p, q) => B.binom_quantile(p, q.n, q.p), isf: (p, q) => B.binom_isf(p, q.n, q.p) },
    poisson: { discrete: true, size: (q, x) => Math.max(q.mean, x), params: [['mean', undefined, pos]], support: () => [0, Infinity],
      pdf: (k, q) => Math.exp(xlogy(k, q.mean) - q.mean - lnGamma(k + 1)),
      cdf: (k, q) => B.pois_cdf(k, q.mean), sf: (k, q) => B.pois_sf(k, q.mean), quantile: (p, q) => B.pois_quantile(p, q.mean), isf: (p, q) => B.pois_isf(p, q.mean) },
    negative_binomial: { discrete: true, size: (q, x) => Math.max(q.successes, x), params: [['successes', undefined, pos], ['p', undefined, v => fin(v) && v > 0 && v <= 1]], support: () => [0, Infinity],
      pdf: (k, q) => Math.exp(lnGamma(k + q.successes) - lnGamma(q.successes) - lnGamma(k + 1) + q.successes * Math.log(q.p) + xlog1py(k, -q.p)),
      cdf: (k, q) => B.nbinom_cdf(k, q.successes, q.p), sf: (k, q) => B.nbinom_sf(k, q.successes, q.p),
      quantile: (p, q) => B.nbinom_quantile(p, q.successes, q.p), isf: (p, q) => B.nbinom_isf(p, q.successes, q.p) },
    hypergeometric: { discrete: true, size: q => q.total, params: [['total', undefined, v => whole(v) && v >= 1], ['marked', undefined, whole], ['sample', undefined, whole]],
      check: q => (q.marked > q.total ? 'marked' : q.sample > q.total ? 'sample' : null), support: q => [Math.max(0, q.sample + q.marked - q.total), Math.min(q.sample, q.marked)],
      pdf: (k, q) => Math.exp(lnChoose(q.marked, k) + lnChoose(q.total - q.marked, q.sample - k) - lnChoose(q.total, q.sample)),
      cdf: (k, q) => B.hyper_cdf(k, q.marked, q.sample, q.total), sf: (k, q) => B.hyper_sf(k, q.marked, q.sample, q.total),
      quantile: (p, q) => B.hyper_quantile(p, q.marked, q.sample, q.total), isf: (p, q) => B.hyper_isf(p, q.marked, q.sample, q.total) },
  };

  // The checked request: { f, q, dist } or a refusal.
  function read(request) {
    if (!request || typeof request !== 'object' || Array.isArray(request)) return refuse('request_missing');
    const dist = request.dist;
    if (typeof dist !== 'string' || !Object.prototype.hasOwnProperty.call(F, dist)) return refuse('unknown_distribution');
    const f = F[dist], given = request.params === undefined || request.params === null ? {} : request.params;
    if (typeof given !== 'object' || Array.isArray(given)) return refuse('bad_parameter', { dist });
    const names = f.params.map(p => p[0]), q = {};
    for (const k of Object.keys(given)) if (!names.includes(k)) return refuse('unknown_parameter', { dist, parameter: k });
    for (const [name, def, check] of f.params) {
      const v = given[name] === undefined || given[name] === null ? def : given[name];
      if (v === undefined || !check(v)) return refuse('bad_parameter', { dist, parameter: name });
      q[name] = v;
    }
    const bad = f.check ? f.check(q) : null;
    if (bad === 'outside') return refuse('outside_computable_range', { dist });
    if (bad) return refuse('bad_parameter', { dist, parameter: bad });
    return { f, q, dist };
  }
  // Tail areas at x. For counts the areas are those of the largest whole number <= x.
  function tails(f, q, x) {
    if (!f.discrete) return { lower: f.cdf(x, q), upper: f.sf(x, q) };
    const [lo, hi] = f.support(q), k = Math.floor(x);
    if (k < lo) return { lower: 0, upper: 1 };
    if (k >= hi) return { lower: 1, upper: 0 };
    return { lower: f.cdf(k, q), upper: f.sf(k, q) };
  }
  // The density (or probability of one count): a number; null where it is unbounded; TOO_LARGE where the parameters
  // are beyond DENSITY_SIZE_MAX (the tail areas are still given).
  const TOO_LARGE = Symbol('too large');
  // The lower tail alone (a curve needs no upper tail, and the far upper tail of a noncentral distribution is slow).
  function lowerTail(f, q, x) {
    if (!f.discrete) return f.cdf(x, q);
    const [lo, hi] = f.support(q), k = Math.floor(x);
    return k < lo ? 0 : k >= hi ? 1 : f.cdf(k, q);
  }
  function mass(f, q, x) {
    if (f.size && f.size(q, Math.abs(x)) > DENSITY_SIZE_MAX) return TOO_LARGE;
    if (!f.discrete) { const d = f.pdf(x, q); return d === 0 ? 0 : d; }        // never -0
    const [lo, hi] = f.support(q);
    return Number.isInteger(x) && x >= lo && x <= hi ? Math.min(1, f.pdf(x, q)) : 0;   // a probability: rounding in ln Gamma must not take it above 1
  }
  const unit = v => fin(v) && v >= 0 && v <= 1 + 1e-12;
  const clip = v => Math.min(1, Math.max(0, v));

  function probability(request) {
    const r = read(request); if (r.ok === false) return r;
    const { f, q, dist } = r, x = request.x;
    if (!fin(x)) return refuse('bad_x', { dist });
    const t = tails(f, q, x), m = mass(f, q, x), failed = m !== TOO_LARGE && m !== null && !(fin(m) && m >= 0), d = m === TOO_LARGE || failed ? null : m;
    if (!unit(t.lower) || !unit(t.upper)) return refuse('outside_computable_range', { dist });
    const out = { ok: true, analysis: A, dist, params: q, discrete: !!f.discrete, x, density: d, densityKind: f.discrete ? 'probability' : 'density', lower: clip(t.lower), upper: clip(t.upper) };
    if (d === null) out.densityReason = m === TOO_LARGE ? 'parameters_too_large_for_density' : failed ? 'density_not_computable_here' : 'unbounded_here';
    if (f.discrete) {
      const b = tails(f, q, Math.ceil(x) - 1);                                 // P(X < x) = P(X <= ceil(x) - 1)
      if (!unit(b.lower) || !unit(b.upper)) return refuse('outside_computable_range', { dist });
      out.below = clip(b.lower); out.atLeast = clip(b.upper);
    }
    return out;
  }

  // Counts: the smallest x with P(X <= x) >= p (lower) or P(X > x) <= p (upper). The comparison allows for rounding in
  // the tail area (1e-13 relative): for one trial with p = 0.9, P(X <= 0) is 0.1 exactly but 0.09999999999999998 in
  // floating point, and the answer for p = 0.1 is 0, not 1.
  const EDGE = 1e-13;
  function quantileOf(f, q, p, upper) {
    let x = upper ? f.isf(p, q) : f.quantile(p, q);
    if (!f.discrete || !Number.isFinite(x)) return ok(x);
    const [lo, hi] = f.support(q), reached = k => (upper ? tails(f, q, k).upper <= p * (1 + EDGE) : tails(f, q, k).lower >= p * (1 - EDGE));
    x = Math.min(Math.max(Math.round(x), lo), Number.isFinite(hi) ? hi : x);
    for (let i = 0; i < 4 && x - 1 >= lo && reached(x - 1); i++) x--;
    for (let i = 0; i < 4 && !reached(x) && x + 1 <= hi; i++) x++;
    return reached(x) ? x : NaN;
  }
  function quantile(request) {
    const r = read(request); if (r.ok === false) return r;
    const { f, q, dist } = r, p = request.p, tail = request.tail === undefined || request.tail === null ? 'lower' : request.tail;
    if (tail !== 'lower' && tail !== 'upper') return refuse('bad_tail', { dist });
    if (!(fin(p) && p > 0 && p < 1)) return refuse('bad_p', { dist });
    const x = quantileOf(f, q, p, tail === 'upper');
    if (!fin(x)) return refuse('outside_computable_range', { dist });
    return { ok: true, analysis: A, dist, params: q, discrete: !!f.discrete, p, tail, x };
  }

  function between(request) {
    const r = read(request); if (r.ok === false) return r;
    const { f, q, dist } = r, a = request.from, b = request.to;
    if (!fin(a) || !fin(b) || !(b >= a)) return refuse('bad_range', { dist });
    // P(a <= X <= b), from whichever pair of tails is the smaller so that nothing is lost by subtraction near 1
    const ta = f.discrete ? tails(f, q, Math.ceil(a) - 1) : tails(f, q, a), tb = tails(f, q, b);
    if (![ta.lower, ta.upper, tb.lower, tb.upper].every(unit)) return refuse('outside_computable_range', { dist });
    const p = ta.lower <= tb.upper ? tb.lower - ta.lower : ta.upper - tb.upper;
    return { ok: true, analysis: A, dist, params: q, discrete: !!f.discrete, from: a, to: b, p: clip(p) };
  }

  function curve(request) {
    const r = read(request); if (r.ok === false) return r;
    const { f, q, dist } = r, has = k => request[k] !== undefined && request[k] !== null;
    let a = has('from') ? request.from : quantileOf(f, q, 0.001, false), b = has('to') ? request.to : quantileOf(f, q, 0.001, true);
    if ((has('from') && !fin(a)) || (has('to') && !fin(b))) return refuse('bad_range', { dist });
    if (!fin(a) || !fin(b)) return refuse('outside_computable_range', { dist });
    if (!(b > a) && !(f.discrete && b === a)) return refuse('bad_range', { dist });
    let xs;
    if (f.discrete) {
      a = Math.ceil(a); b = Math.floor(b);
      if (b < a) return refuse('bad_range', { dist });                          // no whole number between from and to
      if (b - a > 2000) return refuse('range_too_wide', { dist, from: a, to: b });
      xs = Array.from({ length: b - a + 1 }, (_, i) => a + i);
    } else {
      const points = has('points') ? request.points : 201;
      if (!(Number.isInteger(points) && points >= 2 && points <= 4001)) return refuse('bad_points', { dist });
      xs = Array.from({ length: points }, (_, i) => a + (b - a) * i / (points - 1));
    }
    const density = [], lower = []; let withheld = null;
    for (const x of xs) {
      const m = mass(f, q, x), failed = m !== TOO_LARGE && m !== null && !(fin(m) && m >= 0), d = m === TOO_LARGE || failed ? null : m, low = lowerTail(f, q, x);
      if (m === TOO_LARGE) withheld = 'parameters_too_large_for_density'; else if (failed && !withheld) withheld = 'density_not_computable_here';
      if (!unit(low)) return refuse('outside_computable_range', { dist });
      density.push(d); lower.push(clip(low));
    }
    return { ok: true, analysis: A, dist, params: q, discrete: !!f.discrete, densityKind: f.discrete ? 'probability' : 'density', x: xs, density, lower,
      ...(withheld ? { densityReason: withheld } : {}) };
  }

  const families = () => Object.entries(F).map(([dist, f]) => ({ dist, discrete: !!f.discrete, params: f.params.map(([name, def]) => (def === undefined ? { name, required: true } : { name, required: false, default: def })) }));
  return { families, probability, quantile, between, curve };
}

let pending = null;
/** Loads the distributions module once; options.distBytes: its WebAssembly bytes (the browser passes them). */
export function load(options = {}) {
  if (!pending) pending = loadBoost((options || {}).distBytes).then(B => createCalculator({ B })).catch(e => { pending = null; throw e; });
  return pending;
}
