// Tally engine, power (meansextra): sample-size functions for means designs that power.mjs does not have, built on its fPower and
// Dunnett quantile. MIT, Copyright (c) 2026 Daniel Brady. Job plan-novice L3a (10 Dec 2026). Reference: results/test/samplesize-means.ref.py
// (scipy noncentral F, a Monte Carlo of the test itself, and a simulated Dunnett quantile); the output is samplesize-means.ref.out.
//
//   const X = createMeansExtra(P);   // P from createPower
//   X.withinN({ design, ... })       whole n per group (repeated) or per sequence (crossover) for a target power
//   X.withinPower({ design, n, ... })
//   X.dunnettN({ treatments, d, alpha, power }) / X.dunnettPower({ treatments, n, d, alpha })
//
// design 'repeated': g groups of subjects (default 1) measured m times, correlation rho between any two measurements of a subject
//   (compound symmetry, sphericity assumed; G*Power "repeated measures, within factors", Cohen's f on the marginal SD sd):
//   effect 'time':        F, df1 = m - 1, df2 = (N - g)(m - 1), lambda = f^2 N m / (1 - rho)
//   effect 'interaction': F, df1 = (g - 1)(m - 1), df2 = (N - g)(m - 1), lambda = f^2 N m / (1 - rho)
//   effect 'between':     F, df1 = g - 1, df2 = N - g, lambda = f^2 N m / (1 + (m - 1) rho)
//   effect 'contrast':    one pairwise difference delta between two times: F(1, (N - g)(m - 1)), lambda = N delta^2 / (2 sd^2 (1 - rho))
//   (m = 2, g = 1 contrast is the paired t test with dz = delta / (sd sqrt(2 (1 - rho))), df N - 1.)
// design 'crossover': t treatments given to every subject in s sequences of balanced order (Williams; s = t for even t, 2 t for odd
//   t; t = 2 is AB/BA), n subjects per sequence, N = s n, p = t periods, within-subject SD sdw; period and subject effects in the
//   model, no carryover: residual df = (N - 2)(t - 1), a pairwise contrast has variance 2 sdw^2 / N (Jones and Kenward 2015, ch. 3;
//   Chow and Liu 2008 for t = 2): effect 'contrast': F(1, df), lambda = N delta^2 / (2 sdw^2); effect 'omnibus':
//   F(t - 1, df), lambda = N t f^2 with f = SD of the t treatment means / sdw.
// Dunnett: per-comparison power of one treatment against the control at the Dunnett critical value (two-sided, equal n, k treatments).
const num = (x) => typeof x === 'number' && Number.isFinite(x);
const pos = (x) => num(x) && x > 0;
const prob = (x) => num(x) && x > 0 && x < 1;
const bad = (why, extra = {}) => ({ n: NaN, power: NaN, why, ...extra });

export function createMeansExtra(P) {
  const lastDown = (at, want, n, floor) => { while (n > floor && at(n - 1) >= want) n--; return n; };
  function smallest(at, want, lo) {
    if (at(lo) >= want) return lastDown(at, want, lo, lo);
    let hi = lo * 2;
    while (!(at(hi) >= want)) { lo = hi; hi *= 2; if (hi > 1e8) return NaN; }
    while (hi - lo > 1) { const m = Math.floor((lo + hi) / 2); if (at(m) >= want) hi = m; else lo = m; }
    return lastDown(at, want, hi, lo + 1);
  }
  const fp = (df1, df2, lambda, alpha) => (df2 > 0 && lambda >= 0 ? P.fPower({ df1, df2, lambda, alpha }).power : NaN);

  // the F test for a design at n (per group, or per sequence) -> { alpha, mult, at(n) } or { why }
  function setup(o) {
    const alpha = o.alpha === undefined ? 0.05 : o.alpha;
    if (!prob(alpha)) return { why: 'alpha' };
    const effect = o.effect === undefined ? 'time' : o.effect;
    if (o.design === 'repeated') {
      const g = o.groups === undefined ? 1 : o.groups, m = o.times, rho = o.rho;
      if (!(Number.isInteger(g) && g >= 1 && g <= 50) || !(Number.isInteger(m) && m >= 2 && m <= 50)) return { why: 'groups_or_times' };
      if (!(num(rho) && rho > -1 / (m - 1) && rho < 1)) return { why: 'rho' };
      if (!['time', 'interaction', 'between', 'contrast'].includes(effect)) return { why: 'effect' };
      if ((effect === 'interaction' || effect === 'between') && g < 2) return { why: 'groups_or_times' };
      const f2 = effect === 'contrast' ? (num(o.delta) && o.delta !== 0 && pos(o.sd) ? (o.delta / o.sd) ** 2 / 2 : NaN) : (pos(o.f) ? o.f * o.f : NaN);
      if (!(f2 > 0)) return { why: 'effect' };
      const w = effect === 'between' ? m / (1 + (m - 1) * rho) : effect === 'contrast' ? 1 / (1 - rho) : m / (1 - rho);
      const df1 = effect === 'time' ? m - 1 : effect === 'interaction' ? (g - 1) * (m - 1) : effect === 'between' ? g - 1 : 1;
      return { alpha, mult: g, at: (n) => { const N = g * n; return { df1, df2: effect === 'between' ? N - g : (N - g) * (m - 1), lambda: f2 * N * w, N }; } };
    }
    if (o.design === 'crossover') {
      const t = o.treatments;
      if (!(Number.isInteger(t) && t >= 2 && t <= 20)) return { why: 'treatments' };
      const e = effect === 'time' ? 'contrast' : effect;
      if (e !== 'contrast' && e !== 'omnibus') return { why: 'effect' };
      const f2 = e === 'contrast' ? (num(o.delta) && o.delta !== 0 && pos(o.sdw) ? (o.delta / o.sdw) ** 2 / 2 : NaN) : (pos(o.f) ? o.f * o.f : NaN);
      if (!(f2 > 0)) return { why: 'effect' };
      const s = t % 2 === 0 ? t : 2 * t;
      return { alpha, mult: s, at: (n) => { const N = s * n; return { df1: e === 'contrast' ? 1 : t - 1, df2: (N - 2) * (t - 1), lambda: e === 'contrast' ? N * f2 : N * t * f2, N }; } };
    }
    return { why: 'design' };
  }
  function withinPower(o = {}) {
    const s = setup(o);
    if (s.why) return { power: NaN, why: s.why };
    if (!(num(o.n) && o.n >= 1)) return { power: NaN, why: 'n' };
    const r = s.at(o.n);
    return { power: fp(r.df1, r.df2, r.lambda, s.alpha), ...r, sequences: o.design === 'crossover' ? s.mult : undefined };
  }
  function withinN(o = {}) {
    const s = setup(o), want = o.power === undefined ? 0.8 : o.power;
    if (s.why) return bad(s.why);
    if (!prob(want) || want <= s.alpha) return bad('power');
    const at = (n) => { const r = s.at(n); return fp(r.df1, r.df2, r.lambda, s.alpha); };
    let lo = 2;
    while (!(s.at(lo).df2 > 0)) lo++;
    const n = smallest(at, want, lo);
    return Number.isNaN(n) ? bad('not_reached') : { n, N: s.at(n).N, power: at(n), sequences: o.design === 'crossover' ? s.mult : undefined };
  }

  // ---- Dunnett ----
  function dunnettPower(o = {}) {
    const k = o.treatments, n = o.n, alpha = o.alpha === undefined ? 0.05 : o.alpha;
    if (!(Number.isInteger(k) && k >= 1 && k <= 50) || !(num(n) && n >= 2) || !num(o.d) || o.d === 0 || !prob(alpha)) return { power: NaN, why: 'input' };
    const df = n * (k + 1) - (k + 1), lam = P.mvt.dunnett_lambdas(n, Array(k).fill(n));
    const c = P.mvt.dunnett_isf(alpha, lam, df, 2);
    if (!(c > 0 && Number.isFinite(c))) return { power: NaN, why: 'not_computed' };
    const delta2 = (o.d * Math.sqrt(n / 2)) ** 2;
    // P(|T| > c) for the noncentral t: the F(1, df) power at the alpha whose critical value is c^2 (bisection on alpha)
    let lo = 1e-14, hi = 0.999;
    for (let i = 0; i < 200 && hi - lo > 1e-15; i++) { const a = (lo + hi) / 2; if (P.fPower({ df1: 1, df2: df, lambda: 0, alpha: a }).critical > c * c) lo = a; else hi = a; }
    return { power: P.fPower({ df1: 1, df2: df, lambda: delta2, alpha: (lo + hi) / 2 }).power, critical: c, df };
  }
  function dunnettN(o = {}) {
    const want = o.power === undefined ? 0.8 : o.power, alpha = o.alpha === undefined ? 0.05 : o.alpha;
    if (!prob(want) || !prob(alpha) || want <= alpha) return bad('power');
    if (dunnettPower({ ...o, n: 3 }).why) return bad('input');
    const at = (n) => dunnettPower({ ...o, n }).power;
    const n = smallest(at, want, 2);
    return Number.isNaN(n) ? bad('not_reached') : { n, power: at(n) };
  }
  return { withinPower, withinN, dunnettPower, dunnettN };
}
