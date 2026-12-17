// Bayes factor design analysis (BFDA) for the default JZS two-sample t test (MASTER_SPEC TA-E-11).
// Written from: Rouder, Speckman, Sun, Morey and Iverson (2009) Psychon Bull Rev 16:225, eq. 1 with a
// Cauchy scale r (the JZS Bayes factor as an integral over g); Schonbrodt and Wagenmakers (2018)
// Psychon Bull Rev 25:128 (fixed-N and sequential BFDA: rates of evidence for H1, for H0 and
// inconclusive, under an H1 effect and under H0). No BFDA (GPL) code: its numbers are the check.
//   bf10(t, n1, n2, r), logBf10(...)  two-sided JZS BF10 of a two-sample t statistic (adaptive
//     Gauss-Kronrod 7-15 on u = log g over (-60, 60), integrand scaled by its peak, tolerance 1e-13
//     of the total, at most 20,000 panels).
//   cutoffs(design)     per look n: tH1 (|t| at which BF10 = boundaryBF10), tH0 (|t| at which
//     BF01 = boundaryBF01, or null: unreachable), maxBF01 = 1 / bf10(0). BF10 rises with |t| at a
//     fixed n, so each trial needs only its |t| at each look.
//   reachability(design, { limit }) -> { h1: {reachable, ...}, h0: {reachable, maxBF01, atN,
//     reachedAt} }: reachedAt is the smallest n on the look grid (nMin + k step) at which the
//     boundary can be reached (searched to `limit`, default 10,000 per group).
//   seal(design, { policy }) -> { sealed, reasons, statement } (TA-E-11: a policy design with an
//     unreachable boundary is refused; a registered design is sealed with the statement printed).
//   simulate(design, { delta, nsim, seed }) -> rates { correct, misleading, inconclusive } with
//     Monte Carlo SE and Wilson 95% interval, meanN, stopN counts; delta 0 is H0. Fixed-N: nMin = nMax.
//   exactFixedN(design, delta, nct) -> the same rates exactly, from the noncentral t (fixed-N only).
// design = { rscale = sqrt(2)/2, boundaryBF10 = 10, boundaryBF01 = 6, nMin = 20, step = 5, nMax = 100 }
// (DEFAULT, Daniel 18 November 2026). Equal groups. Normal data, sd 1 in both groups; y has mean delta.
// Under H1 "correct" is BF10 >= boundaryBF10 and "misleading" BF01 >= boundaryBF01; under H0 the
// other way round. A stop at a look is taken when |t| >= tH1 (H1) or |t| <= tH0 (H0).
import { createRng } from './rng.mjs';
import { wilson } from './power.mjs';

const bad = m => { throw new Error('bfda: ' + m); };
export const DEFAULT = Object.freeze({ rscale: Math.SQRT1_2, boundaryBF10: 10, boundaryBF01: 6, nMin: 20, step: 5, nMax: 100 });
const LOG2PI = Math.log(2 * Math.PI);
const XK = [0.991455371120812639, 0.949107912342758525, 0.864864423359769073, 0.741531185599394440,
  0.586087235467691130, 0.405845151377397167, 0.207784955007898468, 0];
const WK = [0.022935322010529225, 0.063092092629978553, 0.104790010322250184, 0.140653259715525919,
  0.169004726639267903, 0.190350578064785410, 0.204432940075298892, 0.209482141084727828];
const WG = [0.129484966168869693, 0.279705391489276668, 0.381830050505118945, 0.417959183673469388];

function gk(f, a, b) {
  const c = (a + b) / 2, h = (b - a) / 2, fc = f(c);
  let k = WK[7] * fc, g = WG[3] * fc;
  for (let i = 0; i < 7; i++) {
    const s = f(c - h * XK[i]) + f(c + h * XK[i]);
    k += WK[i] * s; if (i % 2 === 1) g += WG[(i - 1) / 2] * s;
  }
  return { v: k * h, err: Math.abs((k - g) * h) };
}
// Adaptive Gauss-Kronrod on [a, b] for an integrand scaled so its peak is about 1: the tolerance is
// absolute against the coarse total, and at most `cap` panels are made, so the loop always ends.
export function integrate(f, a, b, tol = 1e-13, panels = 240, cap = 20000) {
  const h = (b - a) / panels, stack = [];
  let whole = 0;
  for (let i = 0; i < panels; i++) { const x = a + i * h, r = gk(f, x, x + h); whole += r.v; stack.push([x, x + h, r]); }
  const scale = Math.max(whole, 1e-300), parts = [];
  let made = panels;
  while (stack.length) {
    const [x, y, r] = stack.pop();
    if (r.err <= tol * scale * (y - x) / (b - a) || made >= cap) { parts.push(r.v); continue; }
    const m = (x + y) / 2; made += 2;
    stack.push([x, m, gk(f, x, m)], [m, y, gk(f, m, y)]);
  }
  parts.sort((p, q) => Math.abs(p) - Math.abs(q));
  let total = 0; for (const p of parts) total += p;
  return total;
}

/** Natural log of the two-sided JZS BF10 for a two-sample t (Rouder et al. 2009 eq. 1, Cauchy scale r). */
export function logBf10(t, n1, n2, r = DEFAULT.rscale) {
  if (!Number.isFinite(t) || !(n1 >= 2) || !(n2 >= 2) || !(r > 0)) bad('bf10 needs a finite t, two groups of at least 2 and r > 0');
  const nu = n1 + n2 - 2, ne = n1 * n2 / (n1 + n2), q = t * t / nu;
  const l0 = -(nu + 1) / 2 * Math.log1p(q);
  // log integrand in u = log g: prior density of g (inverse gamma 1/2, 1/2) times the likelihood ratio, times g
  const lf = u => {
    const g = Math.exp(u), a = 1 + ne * g * r * r;
    return -0.5 * Math.log(a) - (nu + 1) / 2 * Math.log1p(q / a) - 0.5 * u - 1 / (2 * g) - 0.5 * LOG2PI - l0;
  };
  let peak = -Infinity;
  for (let i = 0; i <= 1200; i++) peak = Math.max(peak, lf(-60 + i * 0.1)); // scale by the peak so BF10 of 1e300 still integrates
  return peak + Math.log(integrate(u => Math.exp(lf(u) - peak), -60, 60));
}
export const bf10 = (t, n1, n2, r = DEFAULT.rscale) => Math.exp(logBf10(t, n1, n2, r));

function looks(d) {
  const out = [];
  for (let n = d.nMin; n <= d.nMax; n += d.step) out.push(n);
  if (out[out.length - 1] !== d.nMax) bad('nMax must lie on the look grid nMin + k step');
  return out;
}
function check(design) {
  const d = { ...DEFAULT, ...design };
  for (const k of ['nMin', 'step', 'nMax']) if (!Number.isInteger(d[k]) || d[k] < 1) bad(k + ' must be a whole number of at least 1');
  if (d.nMin < 2 || d.nMax < d.nMin) bad('need 2 <= nMin <= nMax');
  if (!(d.boundaryBF10 > 1) || !(d.boundaryBF01 > 1) || !(d.rscale > 0)) bad('boundaries must exceed 1 and rscale must be positive');
  return d;
}
// root of log bf10(t) = target on [0, hi] by bisection then secant (bf10 rises with |t|)
function tAt(n, r, target) {
  const f = t => logBf10(t, n, n, r) - Math.log(target);
  let lo = 0, hi = 1;
  if (f(lo) >= 0) return null;
  while (f(hi) < 0) { lo = hi; hi *= 2; if (hi > 1e4) bad('no cut-off below |t| = 10,000'); }
  for (let i = 0; i < 200 && hi - lo > 1e-14 * hi; i++) { const m = (lo + hi) / 2; if (f(m) < 0) lo = m; else hi = m; }
  return (lo + hi) / 2;
}

export function cutoffs(design = {}) {
  const d = check(design);
  return looks(d).map(n => {
    const maxBF01 = 1 / bf10(0, n, n, d.rscale);
    return { n, tH1: tAt(n, d.rscale, d.boundaryBF10), tH0: maxBF01 >= d.boundaryBF01 ? tAt(n, d.rscale, 1 / d.boundaryBF01) ?? 0 : null, maxBF01 };
  });
}

export function reachability(design = {}, { limit = 10000 } = {}) {
  const d = check(design), cut = cutoffs(d), last = cut[cut.length - 1];
  const h0 = { reachable: cut.some(c => c.tH0 !== null), maxBF01: last.maxBF01, atN: last.n, reachedAt: null };
  if (h0.reachable) h0.reachedAt = cut.find(c => c.tH0 !== null).n;
  else {
    // maxBF01 rises with n (evidence for H0 grows about as sqrt(n)): bisection on the look grid
    let lo = Math.ceil((d.nMax - d.nMin) / d.step), hi = lo;
    const at = k => 1 / bf10(0, d.nMin + k * d.step, d.nMin + k * d.step, d.rscale);
    while (at(hi) < d.boundaryBF01) { lo = hi; hi = hi * 2 + 1; if (d.nMin + hi * d.step > limit) { hi = Math.floor((limit - d.nMin) / d.step); if (at(hi) < d.boundaryBF01) hi = null; break; } }
    if (hi !== null) { while (hi - lo > 1) { const m = (lo + hi) >> 1; if (at(m) < d.boundaryBF01) lo = m; else hi = m; } h0.reachedAt = d.nMin + hi * d.step; }
  }
  // BF10 is unbounded in |t|, so the H1 boundary is reachable at every look
  return { h1: { reachable: true, reachedAt: d.nMin }, h0 };
}

const f2 = v => v.toFixed(2);
export function seal(design = {}, { policy = true } = {}) {
  const d = check(design), r = reachability(d), reasons = [];
  if (!r.h0.reachable) {
    reasons.push(`H0 boundary unreachable, largest BF01 ${f2(r.h0.maxBF01)}, reached at ${r.h0.reachedAt ?? 'more than 10,000'} per group`);
  }
  const sealed = policy ? reasons.length === 0 : true;
  return { sealed, policy, reasons, statement: reasons.length ? reasons.join('; ') : null, reachability: r, design: d };
}

/** Simulate the design: delta = standardised effect in the trial (0 = H0). */
export function simulate(design = {}, { delta = 0.5, nsim = 10000, seed = 1, dist } = {}) {
  const d = check(design);
  if (!dist || typeof dist.normInv !== 'function') bad('dist (from loadDist) is needed for normal deviates');
  if (!Number.isInteger(nsim) || nsim < 1) bad('nsim must be a whole number of at least 1');
  const cut = cutoffs(d), rng = createRng(seed), TWO53 = 9007199254740992;
  const normal = () => { const u = rng.uniform(); return dist.normInv(u === 0 ? 1 / TWO53 : u); };
  let h1 = 0, h0 = 0, sumN = 0;
  const stopN = new Map();
  for (let s = 0; s < nsim; s++) {
    // Welford running mean and sum of squares per group; x ~ N(0,1), y ~ N(delta,1), drawn in pairs
    let n = 0, mx = 0, my = 0, sx = 0, sy = 0, end = 0, stopAt = d.nMax;
    for (const c of cut) {
      while (n < c.n) {
        n++;
        const x = normal(), y = delta + normal(), dx = x - mx, dy = y - my;
        mx += dx / n; my += dy / n; sx += dx * (x - mx); sy += dy * (y - my);
      }
      const sp = Math.sqrt((sx + sy) / (2 * n - 2)), t = Math.abs((my - mx) / (sp * Math.sqrt(2 / n)));
      if (t >= c.tH1) { end = 1; stopAt = n; break; }
      if (c.tH0 !== null && t <= c.tH0) { end = -1; stopAt = n; break; }
    }
    if (end === 1) h1++; else if (end === -1) h0++;
    sumN += stopAt; stopN.set(stopAt, (stopN.get(stopAt) ?? 0) + 1);
  }
  // mcSe from the rate; a Wilson 95% interval too, so a rate of 0 or 1 is not given zero uncertainty
  const rate = k => ({ rate: k / nsim, mcSe: Math.sqrt((k / nsim) * (1 - k / nsim) / nsim), interval: wilson(k, nsim, 1.959963984540054) });
  const underH0 = delta === 0, inc = nsim - h1 - h0;
  return {
    delta, nsim, seed, generator: rng.generator,
    correct: rate(underH0 ? h0 : h1), misleading: rate(underH0 ? h1 : h0), inconclusive: rate(inc),
    h1Evidence: h1, h0Evidence: h0, meanN: sumN / nsim, stopN: Object.fromEntries([...stopN].sort((a, b) => a[0] - b[0])), cutoffs: cut,
  };
}

/** Exact fixed-N rates from the noncentral t (nct = tally_dist load(): nct_cdf, nct_sf). */
export function exactFixedN(design, delta, nct) {
  const d = check(design);
  if (d.nMin !== d.nMax) bad('exact rates are for a fixed-N design (nMin = nMax)');
  const [c] = cutoffs(d), n = c.n, df = 2 * n - 2, ncp = delta * Math.sqrt(n / 2);
  const pH1 = nct.nct_sf(c.tH1, df, ncp) + nct.nct_cdf(-c.tH1, df, ncp);
  const pH0 = c.tH0 === null ? 0 : nct.nct_cdf(c.tH0, df, ncp) - nct.nct_cdf(-c.tH0, df, ncp);
  return { n, h1Evidence: pH1, h0Evidence: pH0, inconclusive: 1 - pH1 - pH0, cutoff: c };
}
