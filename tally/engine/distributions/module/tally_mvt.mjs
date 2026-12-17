// Studentized range, Dunnett's many-to-one distribution and multivariate normal and t rectangle
// probabilities for Tally, in plain JavaScript on top of tally_dist (Boost.Math in WebAssembly).
// MIT, Copyright (c) 2026 Daniel Brady. No eval, no generated code, no dependency.
//
// Written from the formulas in the papers, not from any program:
//   Copenhaver and Holland 1988 (J. Statist. Comput. Simul. 30: 1-15): the studentized range as an
//     integral over the scale s of the range of k normals, by Gauss quadrature.
//   Dunnett 1955 (JASA 50: 1096-1121), Dunnett and Sobel 1955: with correlations rho_ij = l_i l_j
//     (a shared control, equal or unequal group sizes) the multivariate normal probability is a
//     one-dimensional integral over the shared normal variable.
//   Genz 1992 (J. Comput. Graph. Statist. 1: 141-149), Genz and Bretz 2002, 2009: any correlation,
//     by the sequential conditioning transformation and a randomised Richtmyer lattice.
//   Piessens et al. 1983 (QUADPACK): the 7 and 15 point Gauss-Kronrod pair and its error rule.
//
// create(dist) takes the loaded tally_dist functions; load(source) loads them first. The result:
//   tukey_cdf | tukey_sf (q, k, df, nranges = 1)        tukey_quantile | tukey_isf (p, k, df, nranges = 1)
//   dunnett_lambdas(n0, [n1, ...])                       l_i = sqrt(n_i / (n0 + n_i))
//   dunnett_cdf | dunnett_sf (c, lambdas, df, sides)     sides 2: max |T_i|; sides 1: max T_i
//   dunnett_quantile | dunnett_isf (p, lambdas, df, sides)
//   dunnett_adjust(tStatistics, lambdas, df, alternative)  single-step adjusted p values;
//                                                        alternative 'two-sided' | 'greater' | 'less'
//   one_factor(corr)                                     the lambdas when rho_ij = l_i l_j, else null
//   mvt_cdf(lower, upper, corr, df, options)             { value, error, points, converged }
//   maxt_cdf(c, corr, df, sides, options)                { value, error, method }; quadrature when
//   maxt_quantile(p, corr, df, sides, options)           one_factor(corr) exists, else 'qmc'
// k and nranges are real, k in [2, 2000], nranges in [1, 100]; at most 1000 lambdas; at most 1000 variables in mvt_cdf; df is at least 1,
// Infinity allowed. Bad input gives NaN (null from dunnett_lambdas, one_factor and dunnett_adjust when the
// list itself is bad); nothing throws; an integral that does not settle gives NaN, never a best guess.
// options: { abseps: 1e-6, maxpts: min(4e6, 1.2e7 / k), seed: 20261118 }; abseps is an absolute error in the
// probability, so a tail below about 1e-5 is not resolved: maxt_quantile then gives NaN, not a guess. The quasi-Monte Carlo error is 3.5
// standard errors over 12 random shifts: an estimate, not a proof; same seed, same answer.
import { load as loadDist } from './tally_dist.mjs';

// Gauss-Kronrod 7 and 15 point rule on [-1, 1] (abscissae, Kronrod weights, Gauss weights).
export const GK = Object.freeze({
  x: [0.991455371120812639, 0.949107912342758525, 0.864864423359769073, 0.741531185599394440,
    0.586087235467691130, 0.405845151377397167, 0.207784955007898468, 0],
  wk: [0.022935322010529225, 0.063092092629978553, 0.104790010322250184, 0.140653259715525919,
    0.169004726639267903, 0.190350578064785410, 0.204432940075298892, 0.209482141084727828],
  wg: [0.129484966168869693, 0.279705391489276668, 0.381830050505118945, 0.417959183673469388],
});

function gk(f, a, b) {
  const c = 0.5 * (a + b), h = 0.5 * (b - a), f0 = f(c);
  let k = GK.wk[7] * f0, g = GK.wg[3] * f0;
  for (let i = 0; i < 7; i++) {
    const dx = h * GK.x[i], v = f(c - dx) + f(c + dx);
    k += GK.wk[i] * v;
    if (i & 1) g += GK.wg[(i - 1) >> 1] * v;
  }
  return [k * h, g * h];
}

// Adaptive integral over a list of panels [a, b]. A panel is halved until its 7 and 15 point values
// agree to (200 |K - G| / |total|)^1.5 <= rel (the QUADPACK rule, against the running total).
// NaN when the integrand is not finite, a panel can no longer be halved, or 6,000 panels are used.
function integrate(f, panels, rel) {
  const stack = [];
  let total = 0;
  for (const [a, b] of panels) { const [k, g] = gk(f, a, b); stack.push([a, b, k, g]); total += k; }
  const lim = Math.pow(rel, 2 / 3) / 200;
  let budget = 6000;
  while (stack.length) {
    if (!Number.isFinite(total)) return NaN;
    const [a, b, k, g] = stack.pop();
    if (Math.abs(k - g) <= lim * Math.abs(total)) continue;
    const m = 0.5 * (a + b);
    if (!(m > a && m < b) || --budget < 0) return NaN;
    const [k1, g1] = gk(f, a, m), [k2, g2] = gk(f, m, b);
    total += k1 + k2 - k;
    stack.push([a, m, k1, g1], [m, b, k2, g2]);
  }
  return total;
}

function split(a, b, width) {
  const n = Math.min(4096, Math.max(1, Math.ceil((b - a) / width))), out = [];
  for (let i = 0; i < n; i++) out.push([a + (b - a) * i / n, i === n - 1 ? b : a + (b - a) * (i + 1) / n]);
  return out;
}

const LN2PI = Math.log(2 * Math.PI);
const stirling = (x) => { const y = 1 / (x * x); return (1 / 12 - y * (1 / 360 - y * (1 / 1260 - y / 1680))) / x; };
// lgamma(a) - ((a - 1/2) ln a - a + ln(2 pi)/2), for a > 0.
function stirlingRemainder(a) {
  if (a >= 20) return stirling(a);
  const n = Math.ceil(20 - a), x = a + n;
  let lg = (x - 0.5) * Math.log(x) - x + 0.5 * LN2PI + stirling(x);
  for (let i = 0; i < n; i++) lg -= Math.log(a + i);
  return lg - ((a - 0.5) * Math.log(a) - a + 0.5 * LN2PI);
}

// Density of s = sqrt(chi-squared_df / df) and the points that frame it. The variable is v = s - base:
// base 0 for small df (far tails live near s = 0), base 1 above df 10,000 (everything lives within
// a few 1/sqrt(2 df) of s = 1, and s itself would lose those digits).
function scaleDensity(df) {
  const a = df / 2, c0 = Math.LN2 + 0.5 * Math.log(a / (2 * Math.PI)) - stirlingRemainder(a), base = df > 1e4 ? 1 : 0;
  const density = (v) => {
    const d = base ? v : v - 1, s = base ? 1 + v : v;
    if (s <= 0) return df === 1 ? Math.exp(c0 + 0.5) : 0;
    if (Math.abs(d) >= 0.02) return Math.exp(c0 + (df - 1) * Math.log(s) - df * d * (1 + d / 2));
    let t = 0; // log1p(d) - d by its series, to keep the digits when df is large
    for (let j = 12; j >= 2; j--) t = ((j & 1) ? 1 : -1) / j + d * t;
    return Math.exp(c0 - Math.log1p(d) + df * (t * d * d - d * d / 2));
  };
  const mode = base ? -(1 / df) / (1 + Math.sqrt(1 - 1 / df)) : Math.sqrt((df - 1) / df);
  const sd = 1 / Math.sqrt(2 * df), half = 38.6 / Math.sqrt(df);
  return { density, base, mode, sd, lo: Math.max(-base, mode - half), hi: mode + half };
}

function xorshift(seed) {
  let x = (seed >>> 0) || 1;
  return () => { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x / 4294967296; };
}
function primes(n) {
  const out = [];
  for (let c = 2; out.length < n; c++) if (out.every((p) => c % p !== 0)) out.push(c);
  return out;
}

// rho_ij = l_i l_j for every pair? Returns the l_i (each |l_i| < 1) or null.
export function one_factor(corr) {
  const k = Array.isArray(corr) ? corr.length : 0;
  if (!k || !corr.every((r) => Array.isArray(r) && r.length === k && r.every(Number.isFinite))) return null;
  let bi = 0, bj = 0, best = 0;
  for (let i = 0; i < k; i++) {
    if (Math.abs(corr[i][i] - 1) > 1e-10) return null;
    for (let j = i + 1; j < k; j++) {
      if (Math.abs(corr[i][j] - corr[j][i]) > 1e-10) return null;
      if (Math.abs(corr[i][j]) > best) { best = Math.abs(corr[i][j]); bi = i; bj = j; }
    }
  }
  const lam = new Array(k).fill(0);
  if (best > 0) {
    let l = -1;
    for (let m = 0; m < k; m++) if (m !== bi && m !== bj && corr[bi][m] * corr[bj][m] !== 0 && (l < 0 || Math.abs(corr[bi][m] * corr[bj][m]) > Math.abs(corr[bi][l] * corr[bj][l]))) l = m;
    const sq = l < 0 ? best : corr[bi][bj] * corr[bi][l] / corr[bj][l];
    if (!(sq > 0 && sq < 1)) return null;
    lam[bi] = Math.sqrt(sq);
    for (let m = 0; m < k; m++) if (m !== bi) lam[m] = corr[bi][m] / lam[bi];
  }
  for (let i = 0; i < k; i++) {
    if (!(Math.abs(lam[i]) < 1)) return null;
    for (let j = i + 1; j < k; j++) if (Math.abs(lam[i] * lam[j] - corr[i][j]) > 1e-10) return null;
  }
  return lam;
}

export function dunnett_lambdas(n0, n) {
  if (!(n0 > 0 && Number.isFinite(n0)) || !Array.isArray(n) || !n.length || !n.every((v) => v > 0 && Number.isFinite(v))) return null;
  return n.map((v) => Math.sqrt(v / (n0 + v)));
}

export function create(dist) {
  const Phi = dist.norm_cdf, Q = dist.norm_sf, PhiInv = dist.norm_quantile;
  const phi = (x) => Math.exp(-0.5 * x * x - 0.5 * LN2PI);

  // P(x < Z < x + w) for a standard normal Z, w >= 0, with no loss of digits.
  function band(x, w) {
    if (w < 0.02) {
      const m = x + w / 2, h2 = w * w / 4, m2 = m * m;
      return w * phi(m) * (1 + h2 * ((m2 - 1) / 6 + h2 * ((m2 * (m2 - 6) + 3) / 120 + h2 * (m2 * (m2 * (m2 - 15) + 45) - 15) / 5040)));
    }
    if (x >= 0) return Q(x) - Q(x + w);
    return x + w <= 0 ? Phi(x + w) - Phi(x) : 1 - Phi(x) - Q(x + w);
  }

  // Range of k standard normals: P(range <= w), or P(range > w) when upper (both without cancellation).
  // x is the smallest value: k phi(x) band(x, w)^(k-1), or k phi(x) (Q(x)^(k-1) - band(x, w)^(k-1)).
  function rangeOne(w, k, upper) {
    if (!(w > 0)) return upper ? 1 : 0;
    if (w > 80) return upper ? 0 : 1; // P(range > 80) is below 1e-300 for every k allowed
    const km1 = k - 1, L = Math.sqrt((upper ? w * w / 2 : 0) + 74 + 2 * Math.log(k));
    if (!upper) return Math.min(1, integrate((x) => k * phi(x) * Math.pow(band(x, w), km1), split(-L, L, 1.5), 3e-15));
    // phi(x) is zero in double precision beyond 39, so the window stops there; an empty window is a tail below 1e-300.
    const lo = Math.max(-L, -39), hi = Math.min(L - w, 39);
    if (!(hi > lo)) return 0;
    return Math.min(1, integrate((x) => {
      const qx = Q(x);
      if (!(qx > 0)) return 0;
      const rho = Q(x + w) / qx;
      const lg = rho < 0.5 ? Math.log1p(-rho) : Math.log(band(x, w) / qx);
      return -k * phi(x) * Math.pow(qx, km1) * Math.expm1(km1 * lg);
    }, split(lo, hi, 1.5), 3e-15));
  }
  function rangeMany(w, k, r, upper) {
    if (r === 1) return rangeOne(w, k, upper);
    if (!upper) return Math.pow(rangeOne(w, k, false), r);
    const one = rangeOne(w, k, false);
    return one < 0.5 ? 1 - Math.pow(one, r) : -Math.expm1(r * Math.log1p(-rangeOne(w, k, true)));
  }

  // Dunnett, given the scale: P(all |l_i z + r_i e_i| <= a) or P(all l_i z + r_i e_i <= a), integrated
  // over the shared normal z; upper gives one minus that, without cancellation.
  function dunnettOne(a, lam, rr, sides, upper) {
    if (sides === 2 && !(a > 0)) return upper ? 1 : 0;
    if (a > 40) return upper ? 0 : 1; // every tail beyond 40 is below 1e-300
    if (a < -40) return upper ? 1 : 0;
    const k = lam.length;
    // Every l_i = 0: the variables are independent given the scale and nothing depends on z, so the integral is its
    // integrand. With sides = 2 this is the studentised maximum modulus (Dunnett's T3); the same value, far faster.
    if (lam.every((l) => l === 0)) {
      const q = sides === 2 ? 2 * Q(a) : Q(a), p = () => (sides === 2 ? band(-a, 2 * a) : Phi(a));
      return upper ? -Math.expm1(k * (q < 0.5 ? Math.log1p(-q) : Math.log(p()))) : Math.pow(p(), k);
    }
    const B = Math.min(39, Math.sqrt(78 + (upper ? Math.max(a, 0) ** 2 : (a < 0 ? k * a * a : 0))));
    const f = (z) => {
      let prod = 1, sum = 0;
      for (let i = 0; i < k; i++) {
        const A = a / rr[i], u = lam[i] * z / rr[i];
        const p = () => (sides === 2 ? band(-A - u, 2 * A) : Phi(A - u));
        if (!upper) { prod *= p(); continue; }
        const q = sides === 2 ? Q(A - u) + Q(A + u) : Q(A - u);
        sum += q < 0.5 ? Math.log1p(-q) : Math.log(p());
      }
      return phi(z) * (upper ? -Math.expm1(sum) : prod);
    };
    const minR = Math.min(...rr.map((r, i) => (lam[i] === 0 ? Infinity : r / Math.abs(lam[i]))));
    return Math.min(1, integrate(f, split(-B, B, Math.min(1.5, Math.max(0.25, 4 * minR))), 3e-15));
  }

  // Integral over s of density(s) G(scale s), G monotone and between 0 and 1 (in v = s - base, see scaleDensity). Panels whose largest
  // possible share is below 1e-18 of a lower bound of the whole are left out before any work is done.
  function overScale(G, scale, df) {
    if (df === Infinity) return G(scale);
    const sd = scaleDensity(df), pts = [sd.lo, sd.hi];
    if (sd.mode > sd.lo) pts.push(sd.mode);
    for (let d = sd.sd / 2; d < sd.hi - sd.mode; d *= 2) pts.push(sd.mode - d, sd.mode + d);
    for (let j = -8; j <= 8; j++) pts.push(Math.pow(2, j) / Math.abs(scale) - sd.base);
    const xs = pts.filter((p) => p >= sd.lo && p <= sd.hi).sort((p, q) => p - q)
      .filter((p, i, all) => i === 0 || p - all[i - 1] > 1e-12 * Math.max(Math.abs(p), Math.abs(all[i - 1])));
    const fv = xs.map(sd.density), gv = xs.map((v, i) => (fv[i] > 0 ? G(scale * (v + sd.base)) : 0));
    let lower = 0;
    const upperShare = [];
    for (let i = 0; i + 1 < xs.length; i++) {
      const w = xs[i + 1] - xs[i];
      lower += w * Math.min(fv[i], fv[i + 1]) * Math.min(gv[i], gv[i + 1]);
      upperShare.push(w * Math.max(fv[i], fv[i + 1]) * Math.max(gv[i], gv[i + 1]));
    }
    const panels = [];
    for (let i = 0; i + 1 < xs.length; i++) if (upperShare[i] > 1e-18 * lower) panels.push([xs[i], xs[i + 1]]);
    if (!panels.length) return 0;
    return integrate((v) => { const f = sd.density(v); return f > 0 ? f * G(scale * (v + sd.base)) : 0; }, panels, 1e-13);
  }

  const isNum = (v) => typeof v === 'number';
  const okDf = (df) => df === Infinity || (isNum(df) && df >= 1 && Number.isFinite(df));
  const okRange = (k, df, r) => isNum(k) && isNum(r) && k >= 2 && k <= 2000 && r >= 1 && r <= 100 && okDf(df);
  const clamp = (v) => (Number.isNaN(v) ? NaN : Math.min(1, Math.max(0, v)));

  function tukey(q, k, df, r, upper) {
    if (!isNum(q) || Number.isNaN(q) || !okRange(k, df, r)) return NaN;
    if (q <= 0) return upper ? 1 : 0;
    if (q === Infinity) return upper ? 0 : 1;
    return clamp(overScale((w) => rangeMany(w, k, r, upper), q, df));
  }
  const okLam = (lam) => Array.isArray(lam) && lam.length > 0 && lam.length <= 1000 && lam.every((l) => isNum(l) && Math.abs(l) < 1);
  function dunnett(c, lam, df, sides, upper) {
    if (!isNum(c) || Number.isNaN(c) || !okLam(lam) || !okDf(df) || (sides !== 1 && sides !== 2)) return NaN;
    if (c === Infinity) return upper ? 0 : 1;
    if (c === -Infinity || (sides === 2 && c <= 0)) return upper ? 1 : 0;
    const rr = lam.map((l) => Math.sqrt((1 - l) * (1 + l)));
    return clamp(overScale((a) => dunnettOne(a, lam, rr, sides, upper), c, df));
  }

  // Root of lowerFn(x) = p (or upperFn(x) = p when tail), working on the log of the smaller tail:
  // secant steps kept inside a bracket [lo, hi] (widened first when needed), bisection otherwise.
  // The bracket ends may be infinite (the t quantile overflows in extreme tails): they are capped.
  function invert(lowerFn, upperFn, p, tail, lo, hi, positive) {
    const small = p <= 0.5, useUpper = tail === small, target = small ? p : 1 - p;
    const fn = useUpper ? upperFn : lowerFn;
    // A positive variable is solved on its logarithm, any other on asinh: both stay smooth in far tails.
    const X = positive ? Math.exp : Math.sinh, U = positive ? Math.log : Math.asinh, cap = (u) => Math.min(709, Math.max(-709, u));
    const g = (u) => Math.log(fn(X(u)) / target);
    let a = cap(U(lo)), b = cap(U(hi));
    if (!(b > a)) b = a + 1e-9;
    let fa = g(a), fb = g(b);
    for (let i = 0, d = Math.max(b - a, 1); fa !== 0 && fb !== 0 && fa * fb > 0 && i < 12; i++, d *= 2) {
      a = cap(a - d); b = cap(b + d); fa = g(a); fb = g(b);
    }
    if (fa === 0) return X(a);
    if (fb === 0) return X(b);
    if (!(fa * fb < 0)) return NaN;
    let x0 = a, f0 = fa, x1 = b, f1 = fb; // the two newest points; a and b always bracket the root
    for (let i = 0; i < 300; i++) {
      let x = x1 - f1 * (x1 - x0) / (f1 - f0);
      if (!(x > a && x < b)) x = 0.5 * (a + b);
      const fx = g(x);
      if (Number.isNaN(fx)) return NaN;
      if (fx * fa > 0) { a = x; fa = fx; } else { b = x; fb = fx; }
      const size = Math.max(Math.abs(x), 1);
      if (Math.abs(fx) < 2e-13 || b - a <= 1e-14 * size || Math.abs(x - x1) <= 4e-16 * size) return X(x);
      x0 = x1; f0 = f1; x1 = x; f1 = fx;
    }
    return NaN;
  }
  const okP = (p) => isNum(p) && p >= 0 && p <= 1;
  // One t (or normal) variable: quantile from an upper-tail or a lower-tail probability, and the
  // quantile of |T| from both (lowP + upP = 1; the smaller one is the exact one).
  const tIsf = (q, df) => (df === Infinity ? dist.norm_isf(q) : dist.t_isf(q, df));
  const tQ = (q, df) => (df === Infinity ? dist.norm_quantile(q) : dist.t_quantile(q, df));
  const tAbs = (lowP, upP, df) => (upP < 0.5 ? tIsf(upP / 2, df) : tQ(0.5 + lowP / 2, df));

  function tukeyInv(p, k, df, r, tail) {
    if (!okP(p) || !okRange(k, df, r)) return NaN;
    if (tail ? p >= 1 : p <= 0) return 0;
    if (tail ? p <= 0 : p >= 1) return Infinity;
    const lowP = tail ? 1 - p : p, upP = tail ? p : 1 - p;
    // Any one pair is below the range; Bonferroni over the pairs and ranges is above it.
    const lo = Math.max(Math.SQRT2 * tAbs(lowP, upP, df), 1e-300), hi = Math.SQRT2 * tIsf(upP / (r * k * (k - 1)), df);
    return invert((x) => tukey(x, k, df, r, false), (x) => tukey(x, k, df, r, true), p, tail, lo, Math.max(hi, 2 * lo), true);
  }
  function dunnettInv(p, lam, df, sides, tail) {
    if (!okP(p) || !okLam(lam) || !okDf(df) || (sides !== 1 && sides !== 2)) return NaN;
    if (tail ? p >= 1 : p <= 0) return sides === 2 ? 0 : -Infinity;
    if (tail ? p <= 0 : p >= 1) return Infinity;
    const lowP = tail ? 1 - p : p, upP = tail ? p : 1 - p, each = upP / (sides * lam.length);
    // One comparison alone is below the critical value; Bonferroni over the comparisons is above it.
    const lower = (x) => dunnett(x, lam, df, sides, false), upper = (x) => dunnett(x, lam, df, sides, true);
    if (sides === 2) {
      const lo = Math.max(tAbs(lowP, upP, df), 1e-300);
      return invert(lower, upper, p, tail, lo, Math.max(tIsf(each, df), 2 * lo), true);
    }
    const lo = upP < 0.5 ? tIsf(upP, df) : tQ(lowP, df), hi = each < 0.5 ? tIsf(each, df) : lo;
    return invert(lower, upper, p, tail, lo, Math.max(hi, lo + 1e-9 * Math.max(1, Math.abs(lo))), false);
  }

  // Genz and Bretz: P(lower < T < upper) for a multivariate t (df = Infinity: normal) with
  // correlation corr, by randomised quasi-Monte Carlo. Deterministic for a given seed.
  function mvt_cdf(lower, upper, corr, df, options = {}) {
    const bad = { value: NaN, error: NaN, points: 0, converged: false };
    const k = Array.isArray(corr) ? corr.length : 0;
    if (!k || k > 1000 || !okDf(df) || !Array.isArray(lower) || !Array.isArray(upper) || lower.length !== k || upper.length !== k) return bad;
    const L = [];
    for (let i = 0; i < k; i++) { // Cholesky factor, row by row
      if (!Array.isArray(corr[i]) || corr[i].length !== k || !isNum(lower[i]) || !isNum(upper[i]) || Number.isNaN(lower[i]) || Number.isNaN(upper[i]) || Math.abs(corr[i][i] - 1) > 1e-10) return bad;
      L.push(new Float64Array(k));
      for (let j = 0; j <= i; j++) {
        if (!(Math.abs(corr[i][j] - corr[j][i]) <= 1e-10)) return bad;
        let s = corr[i][j];
        for (let m = 0; m < j; m++) s -= L[i][m] * L[j][m];
        // A pivot of 0 (to 1e-10) is a variable that is a combination of the earlier ones (a singular correlation,
        // e.g. all pairwise differences): its diagonal is 0 and its limits are joined to those of the last earlier
        // variable it depends on (Genz and Bretz 2009, section 5.2). A negative pivot is not a correlation matrix.
        if (i === j) { if (!(s > -1e-8)) return bad; L[i][i] = s > 1e-10 ? Math.sqrt(s) : 0; } else L[i][j] = L[j][j] === 0 ? 0 : s / L[j][j];
      }
    }
    const deps = L.map(() => []); // deps[j]: dependent rows whose last non-zero coefficient is on variable j
    for (let i = 0; i < k; i++) if (L[i][i] === 0) {
      let last = -1; for (let j = 0; j < i; j++) if (L[i][j] !== 0) last = j;
      if (last < 0) return bad;
      deps[last].push(i);
    }
    const abseps = options.abseps > 0 ? options.abseps : 1e-6, maxpts = options.maxpts > 0 ? options.maxpts : Math.min(4e6, Math.floor(1.2e7 / k));
    const finite = df !== Infinity, dims = k - 1 + (finite ? 1 : 0), M = 12;
    const cdf = (x) => (x === Infinity ? 1 : x === -Infinity ? 0 : Phi(x));
    if (dims === 0) return { value: Math.max(0, cdf(upper[0]) - cdf(lower[0])), error: 0, points: 0, converged: true }; // lower above upper: an empty interval
    const root = primes(dims).map(Math.sqrt), rand = xorshift(options.seed === undefined ? 20261118 : options.seed);
    const shift = Array.from({ length: M }, () => root.map(() => rand()));
    const sums = new Float64Array(M), y = new Float64Array(k), w = new Float64Array(dims);
    const one = () => {
      const s = finite ? Math.sqrt(dist.chi2_quantile(w[dims - 1], df) / df) : 1;
      let f = 1;
      for (let i = 0; i < k; i++) {
        let t = 0;
        for (let j = 0; j < i; j++) t += L[i][j] * y[j];
        if (L[i][i] === 0) continue; // dependent: its limits were joined to an earlier variable
        let zl = (s * lower[i] - t) / L[i][i], zu = (s * upper[i] - t) / L[i][i];
        for (const r of deps[i]) {
          let tr = 0; for (let j = 0; j < i; j++) tr += L[r][j] * y[j];
          const c = L[r][i], a = (s * lower[r] - tr) / c, b = (s * upper[r] - tr) / c;
          zl = Math.max(zl, c > 0 ? a : b); zu = Math.min(zu, c > 0 ? b : a);
        }
        const d = cdf(zl), e = cdf(zu);
        if (!(e > d)) return 0;
        f *= e - d;
        if (i < k - 1) y[i] = PhiInv(Math.min(1 - 1e-16, Math.max(1e-300, d + w[i] * (e - d))));
      }
      return f;
    };
    let done = 0, value = NaN, error = Infinity;
    for (let n = 256; ; n = done) {
      for (let m = 0; m < M; m++) {
        for (let i = done + 1; i <= done + n; i++) {
          for (let j = 0; j < dims; j++) { const v = i * root[j] + shift[m][j]; w[j] = Math.abs(2 * (v - Math.floor(v)) - 1); }
          sums[m] += one();
        }
      }
      done += n;
      value = 0;
      for (let m = 0; m < M; m++) value += sums[m] / done / M;
      let ss = 0;
      for (let m = 0; m < M; m++) ss += (sums[m] / done - value) ** 2;
      error = 3.5 * Math.sqrt(ss / (M * (M - 1)));
      if (Number.isNaN(value)) return bad;
      if (error <= abseps || 2 * M * done > maxpts) break;
    }
    return { value: clamp(value), error, points: M * done, converged: error <= abseps };
  }

  function maxt_cdf(c, corr, df, sides, options) {
    const lam = one_factor(corr);
    if (lam) return { value: dunnett(c, lam, df, sides, false), error: 0, method: 'quadrature' };
    if (!isNum(c) || Number.isNaN(c) || (sides !== 1 && sides !== 2) || !Array.isArray(corr)) return { value: NaN, error: NaN, method: 'qmc' };
    const k = corr.length, r = mvt_cdf(new Array(k).fill(sides === 2 ? -c : -Infinity), new Array(k).fill(c), corr, df, options);
    if (sides === 2 && c <= 0 && !Number.isNaN(r.value)) return { value: 0, error: 0, method: 'qmc' };
    return { value: r.value, error: r.error, method: 'qmc', points: r.points, converged: r.converged };
  }
  // Any correlation: the root is found on a fixed, smaller point set (a smooth function of c), then
  // corrected with full runs; the error is the probability error divided by the slope.
  function maxt_quantile(p, corr, df, sides, options = {}) {
    const lam = one_factor(corr);
    if (lam) return { value: dunnettInv(p, lam, df, sides, false), error: 0, method: 'quadrature' };
    const bad = { value: NaN, error: NaN, method: 'qmc' };
    if (!isNum(p) || !(p > 0 && p < 1) || !okDf(df) || (sides !== 1 && sides !== 2) || !Array.isArray(corr)) return bad;
    const k = corr.length, lo = tIsf((1 - p) / sides, df), hi = tIsf((1 - p) / (sides * k), df);
    const coarse = { seed: options.seed, abseps: 1e-300, maxpts: 1e5 };
    const F = (c) => maxt_cdf(c, corr, df, sides, coarse).value;
    let x = invert(F, (c) => 1 - F(c), p, false, lo, Math.max(hi, lo + 1e-9), sides === 2);
    if (Number.isNaN(x)) return bad;
    const h = 1e-3 * Math.max(1, Math.abs(x)), slope = (F(x + h) - F(x - h)) / (2 * h);
    if (!(slope > 0)) return bad;
    const tailP = Math.min(p, 1 - p), full = { ...options, abseps: Math.min(options.abseps > 0 ? options.abseps : 1e-6, tailP / 100) };
    let r = maxt_cdf(x, corr, df, sides, full);
    for (let i = 0; i < 3 && Math.abs(r.value - p) > r.error / 4; i++) {
      x -= (r.value - p) / slope;
      r = maxt_cdf(x, corr, df, sides, full);
    }
    // The probability must be known far better than the tail it marks, and the root must be met.
    if (!(r.error <= tailP / 10) || !(Math.abs(r.value - p) <= Math.max(r.error, 1e-12))) return bad;
    return { value: x, error: (r.error + Math.abs(r.value - p)) / slope, method: 'qmc', points: r.points, converged: r.converged };
  }

  function dunnett_adjust(t, lam, df, alternative = 'two-sided') {
    if (!Array.isArray(t)) return null;
    return t.map((v) => (alternative === 'two-sided' ? dunnett(Math.abs(v), lam, df, 2, true)
      : alternative === 'greater' ? dunnett(v, lam, df, 1, true)
        : alternative === 'less' ? dunnett(-v, lam, df, 1, true) : NaN));
  }

  return Object.freeze({
    tukey_cdf: (q, k, df, nranges = 1) => tukey(q, k, df, nranges, false),
    tukey_sf: (q, k, df, nranges = 1) => tukey(q, k, df, nranges, true),
    tukey_quantile: (p, k, df, nranges = 1) => tukeyInv(p, k, df, nranges, false),
    tukey_isf: (p, k, df, nranges = 1) => tukeyInv(p, k, df, nranges, true),
    dunnett_lambdas, one_factor,
    dunnett_cdf: (c, lam, df, sides = 2) => dunnett(c, lam, df, sides, false),
    dunnett_sf: (c, lam, df, sides = 2) => dunnett(c, lam, df, sides, true),
    dunnett_quantile: (p, lam, df, sides = 2) => dunnettInv(p, lam, df, sides, false),
    dunnett_isf: (p, lam, df, sides = 2) => dunnettInv(p, lam, df, sides, true),
    dunnett_adjust, mvt_cdf, maxt_cdf, maxt_quantile,
  });
}

export async function load(source) {
  return create(await loadDist(source));
}
