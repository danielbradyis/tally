// BFDA with other analysis priors, a design prior and unequal groups (MASTER_SPEC TA-E-11, the rest
// after bfda.mjs). Written from: Gronau, Ly and Wagenmakers (2020) Am Stat 74:25 ("Informed Bayesian
// t-tests": BF of a two-sample t for a shifted, scaled t prior on delta, also truncated; their
// "Oosterwijk prior" t(location 0.350, scale 0.102, df 3) is the informed example in the tests);
// Morey and Wagenmakers (2014) Stat Probab Lett 92:121 (one-sided JZS, the prior truncated to one
// side); Schonbrodt and Wagenmakers (2018) Psychon Bull Rev 25:128 (BFDA with a design prior: the
// effect is drawn per simulated study). No BFDA or BayesFactor (GPL) code was read.
//   logBfPrior(t, n1, n2, prior) natural log BF10 of a two-sample t statistic for
//     prior = { family: 'cauchy' | 't' | 'normal', location = 0, scale, df (t only),
//               side: 'two' | 'positive' | 'negative' }  ('positive': delta > 0, the prior truncated
//     and renormalised). BF = int pi(delta) f(t | nu, delta sqrt(ne)) d delta / f(t | nu, 0),
//     nu = n1 + n2 - 2, ne = n1 n2 / (n1 + n2). The noncentral t density is written as
//     I(lambda) = int_0^inf s^nu exp(-nu s^2 / 2) phi(t s - lambda) ds (constants cancel against
//     I(0), which is closed: Gamma((nu+1)/2) 2^((nu-1)/2) (nu + t^2)^(-(nu+1)/2) / sqrt(2 pi));
//     inner integral on w = log s around its peak (closed form), outer over delta on the hull of
//     the likelihood and prior regions, both adaptive Gauss-Kronrod, scaled by their peaks.
//   regions(design) per look: { n1, n2, h1: [a, b] (H1 when t <= a or t >= b; -Infinity / Infinity
//     = no such side), h0: [c, d] or null (H0 when c <= t <= d), maxBF01 }. Signed t: group 2 minus
//     group 1. BF(t) must fall then rise in t (true for a one-sided prior by monotone likelihood
//     ratio; checked on a grid for the others: 'regions-not-intervals' otherwise).
//   simulate(design, { effect, nsim, seed, dist }) effect: a number, or { family: 'normal', mean, sd }
//     (design prior: delta drawn once per simulated study). Rates as bfda.mjs. Point 0 is H0.
//   exactFixedN(design, effect, nct) the rates of a fixed-N design from the noncentral t (a normal
//     design prior by quadrature over delta).
// design = bfda.mjs DEFAULT plus { prior (default the two-sided Cauchy with scale rscale), ratio = 1 }:
//   group 2 has round(ratio n1) at each look (n1 runs over nMin, nMin + step, ..., nMax).
import { createRng } from './rng.mjs';
import { wilson } from './power.mjs';
import { DEFAULT, integrate } from './bfda.mjs';

const bad = m => { throw new Error('bfda prior: ' + m); };
const LOG2PI = Math.log(2 * Math.PI);
const LANCZOS = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059,
  12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
export function lgamma(x) {
  if (x < 0.5) return Math.log(Math.PI / Math.abs(Math.sin(Math.PI * x))) - lgamma(1 - x);
  x -= 1; let a = LANCZOS[0]; const t = x + 7.5;
  for (let i = 1; i < 9; i++) a += LANCZOS[i] / (x + i);
  return 0.5 * LOG2PI + (x + 0.5) * Math.log(t) - t + Math.log(a);
}

function checkPrior(p = {}) {
  const q = { family: 'cauchy', location: 0, scale: DEFAULT.rscale, side: 'two', ...p };
  if (!['cauchy', 't', 'normal'].includes(q.family)) bad('prior family must be "cauchy", "t" or "normal"');
  if (q.family === 'cauchy') q.df = 1;
  if (!(q.scale > 0) || !Number.isFinite(q.location) || (q.family === 't' && !(q.df >= 1))) bad('prior needs scale > 0, a finite location and df >= 1 for t (heavier tails are not supported)');
  if (!['two', 'positive', 'negative'].includes(q.side)) bad('prior side must be "two", "positive" or "negative"');
  return q;
}
// log density of the untruncated prior
function logPrior(q) {
  if (q.family === 'normal') return d => -0.5 * LOG2PI - Math.log(q.scale) - 0.5 * ((d - q.location) / q.scale) ** 2;
  const k = q.df, c = lgamma((k + 1) / 2) - lgamma(k / 2) - 0.5 * Math.log(k * Math.PI) - Math.log(q.scale);
  return d => c - (k + 1) / 2 * Math.log1p(((d - q.location) / q.scale) ** 2 / k);
}
// prior mass on the side kept (1 for two-sided)
function sideMass(q) {
  if (q.side === 'two') return 1;
  const lp = logPrior(q), z = q.location / q.scale;
  if (q.family === 'cauchy') return q.side === 'positive' ? 0.5 + Math.atan(z) / Math.PI : 0.5 - Math.atan(z) / Math.PI;
  // integrate the kept side itself (no 1 - x cancellation when it holds little mass), on
  // theta = atan((delta - mu) / scale); scaled by the largest value of the integrand there
  const f = th => { const c = Math.cos(th); return lp(q.location + q.scale * Math.tan(th)) + Math.log(q.scale / (c * c)); };
  const [a, b] = q.side === 'positive' ? [Math.atan(-z), Math.PI / 2 - 1e-12] : [-Math.PI / 2 + 1e-12, Math.atan(-z)];
  let peak = -Infinity; for (let i = 0; i <= 400; i++) peak = Math.max(peak, f(a + (b - a) * i / 400));
  return Math.exp(peak) * integrate(th => Math.exp(f(th) - peak), a, b, 1e-13, 64);
}

/** log I(lambda) / I(0) (see the header). */
function makeLogLr(t, nu) {
  const tt = nu + t * t;
  const logI0 = lgamma((nu + 1) / 2) + (nu - 1) / 2 * Math.LN2 - (nu + 1) / 2 * Math.log(tt) - 0.5 * LOG2PI;
  const at = lambda => {
    const y = (lambda * t + Math.sqrt(lambda * lambda * t * t + 4 * tt * (nu + 1))) / (2 * tt), w0 = Math.log(y);
    const sd = 1 / Math.sqrt(tt * y * y + nu + 1);
    const g = w => { const s = Math.exp(w); return (nu + 1) * w - nu * s * s / 2 - (t * s - lambda) ** 2 / 2 - 0.5 * LOG2PI; };
    return { w0, sd, g, peak: g(w0) };
  };
  const exact = lambda => {
    const { w0, sd, g, peak } = at(lambda);
    // below the peak g falls only linearly, as (nu + 1) w, so with few df the lower tail is long: the lower limit is
    // where that tail is below e^-40 (12 SDs left 6e-7 of the integral out at 2 df)
    const v = integrate(w => Math.exp(g(w) - peak), w0 - Math.max(12 * sd, 40 / (nu + 1)), w0 + 12 * sd, 1e-11, 8, 400);
    return peak + Math.log(v) - logI0;
  };
  // Laplace approximation: only to place the outer integral and scale it, never in the result
  const laplace = lambda => { const { sd, peak } = at(lambda); return peak + Math.log(sd) + 0.5 * LOG2PI - logI0; };
  return { exact, laplace };
}

export function logBfPrior(t, n1, n2, prior) {
  if (!Number.isFinite(t) || !(n1 >= 2) || !(n2 >= 2)) bad('needs a finite t and two groups of at least 2');
  const q = checkPrior(prior), nu = n1 + n2 - 2, rne = Math.sqrt(n1 * n2 / (n1 + n2));
  const lp = logPrior(q), llr = makeLogLr(t, nu);
  const W = Math.sqrt(1 + t * t / (2 * nu)) / rne, dc = t / rne;
  let lo = Math.min(dc - 40 * W, q.location - 40 * q.scale), hi = Math.max(dc + 40 * W, q.location + 40 * q.scale);
  if (q.side === 'positive') lo = Math.max(lo, 0);
  if (q.side === 'negative') hi = Math.min(hi, 0);
  if (!(hi > lo)) return -Infinity;
  // place the outer integral: where the (Laplace) integrand is within e^-60 of its peak, from a scan
  // of 801 points over the hull (one more scan step on each side), then exact Gauss-Kronrod there
  const ha = d => lp(d) + llr.laplace(rne * d), M = 800, step = (hi - lo) / M;
  let peak = -Infinity, first = -1, last = -1;
  const hs = [];
  for (let i = 0; i <= M; i++) { hs.push(ha(lo + i * step)); peak = Math.max(peak, hs[i]); }
  hs.forEach((v, i) => { if (v > peak - 60) { if (first < 0) first = i; last = i; } });
  const a = lo + Math.max(0, first - 1) * step, b = lo + Math.min(M, last + 1) * step;
  const v = integrate(d => Math.exp(lp(d) + llr.exact(rne * d) - peak), a, b, 1e-11, 12, 2000);
  return peak + Math.log(v) - Math.log(sideMass(q));
}

function checkDesign(design) {
  const d = { ...DEFAULT, ratio: 1, ...design };
  for (const k of ['nMin', 'step', 'nMax']) if (!Number.isInteger(d[k]) || d[k] < 1) bad(k + ' must be a whole number of at least 1');
  if (d.nMin < 2 || d.nMax < d.nMin || (d.nMax - d.nMin) % d.step) bad('need 2 <= nMin <= nMax on the grid nMin + k step');
  if (!(d.boundaryBF10 > 1) || !(d.boundaryBF01 > 1)) bad('boundaries must exceed 1');
  if (!(d.ratio > 0) || Math.round(d.ratio * d.nMin) < 2) bad('ratio must give group 2 at least 2 at the first look');
  d.prior = checkPrior(d.prior ?? { family: 'cauchy', scale: d.rscale });
  return d;
}

// root of f (f(a) and f(b) of opposite signs) by the Illinois method
function root(f, a, b, fa = f(a), fb = f(b)) {
  let side = 0;
  for (let i = 0; i < 100; i++) {
    const c = (a * fb - b * fa) / (fb - fa), fc = f(c);
    if (fc === 0 || Math.abs(b - a) < 1e-13 * Math.max(1, Math.abs(c))) return c;
    if (fc * fb > 0) { b = c; fb = fc; if (side === -1) fa /= 2; side = -1; } else { a = c; fa = fc; if (side === 1) fb /= 2; side = 1; }
    if (Math.abs(b - a) < 1e-13 * Math.max(1, Math.abs(c))) return (a + b) / 2;
  }
  return (a + b) / 2;
}
// from x0 (where f has the sign s0) step outward in direction dir until f changes sign; then the root
function outward(f, x0, dir) {
  const f0 = f(x0);
  let x = x0, fx = f0, step = 1;
  while (Math.abs(x) < 1e3) {
    const y = x + dir * step, fy = f(y);
    if (fy * f0 <= 0) return root(f, x, y, fx, fy);
    x = y; fx = fy; step *= 2;
  }
  return dir * Infinity;
}

const FAR = 1e6; // a t value standing for the limit of a monotone Bayes factor
export function regionsAt(n1, n2, d) {
  const L = t => logBfPrior(t, n1, n2, d.prior), l10 = Math.log(d.boundaryBF10), l01 = -Math.log(d.boundaryBF01);
  const G = 8, grid = [];
  for (let i = -8; i <= 8; i++) grid.push([i * G / 8, L(i * G / 8)]);
  let im = 0; grid.forEach((g, i) => { if (g[1] < grid[im][1]) im = i; });
  for (let i = 1; i < grid.length; i++) {
    const up = grid[i][1] - grid[i - 1][1], slack = 1e-9 * Math.max(1, Math.abs(grid[i][1]));
    if ((i <= im && up > slack) || (i > im && up < -slack)) return { n1, n2, reason: 'regions-not-intervals' };
  }
  // minimum: golden section between the grid neighbours (the edge if BF is monotone there)
  let a = grid[Math.max(0, im - 1)][0], b = grid[Math.min(grid.length - 1, im + 1)][0];
  const gr = (Math.sqrt(5) - 1) / 2;
  let x1 = b - gr * (b - a), x2 = a + gr * (b - a), f1 = L(x1), f2 = L(x2);
  for (let i = 0; i < 60 && b - a > 1e-7; i++) {
    if (f1 < f2) { b = x2; x2 = x1; f2 = f1; x1 = b - gr * (b - a); f1 = L(x1); } else { a = x1; x1 = x2; f1 = f2; x2 = a + gr * (b - a); f2 = L(x2); }
  }
  let tMin = (a + b) / 2, lMin = L(tMin);
  if (grid[im][1] < lMin) { tMin = grid[im][0]; lMin = grid[im][1]; }
  const atLeft = im === 0, atRight = im === grid.length - 1;
  if (atLeft || atRight) { // monotone on the grid: it must stay so further out, or the regions are not intervals
    let prev = grid[im][1];
    for (const far of [16, 64, 256]) { const v = L(atLeft ? -far : far); if (v > prev + 1e-9 * Math.max(1, Math.abs(prev))) return { n1, n2, reason: 'regions-not-intervals' }; prev = v; }
  }
  const f10 = t => L(t) - l10, f01 = t => L(t) - l01;
  const h1 = [
    atLeft ? -Infinity : (grid[0][1] >= l10 ? root(f10, grid[0][0], tMin) : outward(f10, grid[0][0], -1)),
    atRight ? Infinity : (grid[grid.length - 1][1] >= l10 ? root(f10, tMin, grid[grid.length - 1][0]) : outward(f10, grid[grid.length - 1][0], 1)),
  ];
  // a monotone BF: is the minimum below the H0 boundary somewhere past the grid edge?
  let h0 = null;
  if (atLeft || atRight) {
    const edge = atLeft ? -G : G;
    // BF01 rises monotonically to a finite limit on that side: the cut-off is where it crosses the boundary,
    // inside the grid (step in from the edge) or between the edge and a far point (a bracketed root)
    const far = [128, FAR / G].map(k => edge * k).find(t => f01(t) <= 0);
    if (L(edge) <= l01) { const other = outward(f01, edge, atLeft ? 1 : -1); h0 = atLeft ? [-Infinity, other] : [other, Infinity]; }
    else if (far !== undefined) { const other = root(f01, far, edge); h0 = atLeft ? [-Infinity, other] : [other, Infinity]; }
  } else if (lMin <= l01) h0 = [outward(f01, tMin, -1), outward(f01, tMin, 1)];
  // a monotone BF has no smallest value: BF01 rises towards its limit on the far side (finite for a one-sided
  // prior), read at |t| = 1e6
  return { n1, n2, h1, h0, maxBF01: atLeft || atRight ? Math.exp(-L(atLeft ? -FAR : FAR)) : Math.exp(-lMin), tMin: atLeft ? -Infinity : atRight ? Infinity : tMin };
}

export function regions(design = {}) {
  const d = checkDesign(design), out = [];
  for (let n = d.nMin; n <= d.nMax; n += d.step) out.push(regionsAt(n, Math.round(d.ratio * n), d));
  const badLook = out.find(r => r.reason);
  if (badLook) bad(badLook.reason + ' at n1 = ' + badLook.n1);
  return out;
}

function checkEffect(effect) {
  if (typeof effect === 'number' && Number.isFinite(effect)) return { family: 'point', mean: effect, sd: 0 };
  if (effect && effect.family === 'normal' && Number.isFinite(effect.mean) && effect.sd > 0) return { family: 'normal', mean: effect.mean, sd: effect.sd };
  bad('effect must be a number or { family: "normal", mean, sd > 0 }');
}

export function simulate(design = {}, { effect = 0.5, nsim = 10000, seed = 1, dist, regions: given } = {}) {
  const d = checkDesign(design), e = checkEffect(effect);
  if (!dist || typeof dist.normInv !== 'function') bad('dist (from loadDist) is needed for normal deviates');
  if (!Number.isInteger(nsim) || nsim < 1) bad('nsim must be a whole number of at least 1');
  const reg = given ?? regions(d), rng = createRng(seed), TWO53 = 9007199254740992;
  const normal = () => { const u = rng.uniform(); return dist.normInv(u === 0 ? 1 / TWO53 : u); };
  let h1 = 0, h0 = 0, sumN = 0;
  const stopN = new Map();
  for (let s = 0; s < nsim; s++) {
    const delta = e.family === 'point' ? e.mean : e.mean + e.sd * normal();
    let n1 = 0, n2 = 0, mx = 0, my = 0, sx = 0, sy = 0, end = 0, stopAt = reg[reg.length - 1];
    for (const c of reg) {
      while (n1 < c.n1) { n1++; const x = normal(), dx = x - mx; mx += dx / n1; sx += dx * (x - mx); }
      while (n2 < c.n2) { n2++; const y = delta + normal(), dy = y - my; my += dy / n2; sy += dy * (y - my); }
      const sp = Math.sqrt((sx + sy) / (n1 + n2 - 2)), t = (my - mx) / (sp * Math.sqrt(1 / n1 + 1 / n2));
      if (t <= c.h1[0] || t >= c.h1[1]) { end = 1; stopAt = c; break; }
      if (c.h0 && t >= c.h0[0] && t <= c.h0[1]) { end = -1; stopAt = c; break; }
    }
    if (end === 1) h1++; else if (end === -1) h0++;
    const tot = stopAt.n1 + stopAt.n2;
    sumN += tot; stopN.set(tot, (stopN.get(tot) ?? 0) + 1);
  }
  const rate = k => ({ rate: k / nsim, mcSe: Math.sqrt((k / nsim) * (1 - k / nsim) / nsim), interval: wilson(k, nsim, 1.959963984540054) });
  const underH0 = e.family === 'point' && e.mean === 0, inc = nsim - h1 - h0;
  return {
    effect: e, nsim, seed, generator: rng.generator, prior: d.prior, ratio: d.ratio,
    correct: rate(underH0 ? h0 : h1), misleading: rate(underH0 ? h1 : h0), inconclusive: rate(inc),
    h1Evidence: h1, h0Evidence: h0, meanTotalN: sumN / nsim, stopTotalN: Object.fromEntries([...stopN].sort((a, b) => a[0] - b[0])), regions: reg,
  };
}

export function exactFixedN(design, effect, nct) {
  const d = checkDesign(design), e = checkEffect(effect);
  if (d.nMin !== d.nMax) bad('exact rates are for a fixed-N design (nMin = nMax)');
  const [c] = regions(d), df = c.n1 + c.n2 - 2, rne = Math.sqrt(c.n1 * c.n2 / (c.n1 + c.n2));
  const F = (x, ncp) => (x === -Infinity ? 0 : x === Infinity ? 1 : nct.nct_cdf(x, df, ncp));
  const S = (x, ncp) => (x === Infinity ? 0 : x === -Infinity ? 1 : nct.nct_sf(x, df, ncp));
  const at = delta => { const ncp = delta * rne; return [F(c.h1[0], ncp) + S(c.h1[1], ncp), c.h0 ? F(c.h0[1], ncp) - F(c.h0[0], ncp) : 0]; };
  let pH1, pH0;
  if (e.family === 'point') [pH1, pH0] = at(e.mean);
  else {
    const w = z => Math.exp(-0.5 * z * z) / Math.sqrt(2 * Math.PI);
    pH1 = integrate(z => w(z) * at(e.mean + e.sd * z)[0], -10, 10, 1e-12, 40);
    pH0 = integrate(z => w(z) * at(e.mean + e.sd * z)[1], -10, 10, 1e-12, 40);
  }
  return { n1: c.n1, n2: c.n2, h1Evidence: pH1, h0Evidence: pH0, inconclusive: 1 - pH1 - pH0, regions: c };
}
