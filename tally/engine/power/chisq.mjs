// Tally engine: power for chi-square designs and the log-rank test with more than two groups. MIT, Copyright (c) 2026 Daniel Brady.
// Plan-novice L3b (10 Dec 2026). Built on P.fPower with an endless denominator, which is the noncentral chi-squared test
// (power.mjs: df2 beyond 1e9 gives P(chi2'_df1(lambda) > chi2_{1-alpha, df1})). Written from the formulas, not from any program.
//
//   const C = createChisq(P);                       // P from createPower or loadPower
//   C.cohenW({ probs })                             -> { w, df }   w = sqrt(sum (p - e)^2 / e), e from the margins of probs (independence)
//   C.chisqPower({ w, df | rows, cols, n, alpha })  -> { power, df, lambda }   lambda = n w^2 (Cohen 1988, ch. 7)
//   C.chisqN({ w, df | rows, cols, power, alpha })  -> { nExact, n, df, power }   n is the whole total over all cells
//   C.logrankKEvents({ hazardRatios, shares, power, alpha })  -> { events, eventsExact, df, lambda1, power }
//   C.logrankKPower({ hazardRatios, shares, events, alpha })  -> { power, lambda, df }
// Log-rank with k groups (k - 1 df; Schoenfeld 1981, Biometrika 68:316; the k-group form is in Machin et al. 2009, Sample Size
// Tables for Clinical Studies, ch. 7): under proportional hazards with hazard ratios HR_i and shares p_i of the subjects the
// statistic is chi-squared on k - 1 df with noncentrality lambda = D sum p_i (ln HR_i - mean)^2, mean = sum p_i ln HR_i, D the
// number of events (small effects: events fall in proportion to p_i). For k = 2 this is Schoenfeld's D p (1 - p) ln(HR)^2.
// Bad input gives NaN fields with `why`; nothing throws.
const num = (x) => typeof x === 'number' && Number.isFinite(x);
const pos = (x) => num(x) && x > 0;
const prob = (x) => num(x) && x > 0 && x < 1;
const bad = (why, shape) => Object.freeze({ ...shape, why });
const BIG = 1e10; // an endless denominator for fPower

export function createChisq(P) {
  const power = (df, lambda, alpha) => { const r = P.fPower({ df1: df, df2: BIG, lambda, alpha }); return r.why ? NaN : r.power; };
  // smallest whole x >= lo with at(x) >= want (at increasing)
  function whole(at, want, lo) {
    if (at(lo) >= want) return lo;
    let a = lo, b = lo, step = 1;
    while (b < 1e12) { b = a + step; if (at(b) >= want) break; a = b; step *= 2; }
    if (!(at(b) >= want)) return NaN;
    while (b - a > 1) { const m = Math.floor((a + b) / 2); if (at(m) >= want) b = m; else a = m; }
    return b;
  }
  function root(at, want) { // continuous x with at(x) = want
    let lo = 1e-6, hi = 4;
    while (!(at(hi) >= want) && hi < 1e9) hi *= 2;
    if (!(at(hi) >= want)) return NaN;
    for (let i = 0; i < 200 && hi - lo > 1e-12 * hi; i++) { const m = 0.5 * (lo + hi); if (at(m) >= want) hi = m; else lo = m; }
    return hi;
  }
  function dfOf(o, shape) {
    if (o.df !== undefined) return Number.isInteger(o.df) && o.df >= 1 ? o.df : bad('df', shape);
    if (!(Number.isInteger(o.rows) && o.rows >= 2 && Number.isInteger(o.cols) && o.cols >= 2)) return bad('table', shape);
    return (o.rows - 1) * (o.cols - 1);
  }
  function cohenW(o = {}) {
    const shape = { w: NaN, df: NaN };
    const p = o.probs;
    if (!Array.isArray(p) || p.length < 2 || !p.every((r) => Array.isArray(r) && r.length === p[0].length && r.length >= 2 && r.every((v) => num(v) && v >= 0))) return bad('table', shape);
    const tot = p.flat().reduce((a, b) => a + b, 0);
    if (!(tot > 0)) return bad('table', shape);
    const q = p.map((r) => r.map((v) => v / tot)), rs = q.map((r) => r.reduce((a, b) => a + b, 0)), cs = q[0].map((_, j) => q.reduce((a, r) => a + r[j], 0));
    if (rs.some((v) => v <= 0) || cs.some((v) => v <= 0)) return bad('empty_margin', shape);
    let s = 0;
    q.forEach((r, i) => r.forEach((v, j) => { const e = rs[i] * cs[j]; s += (v - e) ** 2 / e; }));
    return { w: Math.sqrt(s), df: (p.length - 1) * (p[0].length - 1) };
  }
  function chisqPower(o = {}) {
    const shape = { power: NaN, df: NaN, lambda: NaN };
    const alpha = o.alpha === undefined ? 0.05 : o.alpha;
    if (!prob(alpha)) return bad('alpha', shape);
    if (!pos(o.w)) return bad('effect', shape);
    const df = dfOf(o, shape); if (df.why) return df;
    if (!pos(o.n)) return bad('n', shape);
    const lambda = o.n * o.w * o.w, p = power(df, lambda, alpha);
    return Number.isNaN(p) ? bad('not_computed', shape) : { power: p, df, lambda, assumes: ['expected_counts_large'] };
  }
  function chisqN(o = {}) {
    const shape = { nExact: NaN, n: NaN, df: NaN, power: NaN };
    const alpha = o.alpha === undefined ? 0.05 : o.alpha, want = o.power === undefined ? 0.8 : o.power;
    if (!prob(alpha)) return bad('alpha', shape);
    if (!prob(want) || want <= alpha) return bad('power', shape);
    if (!pos(o.w)) return bad('effect', shape);
    const df = dfOf(o, shape); if (df.why) return df;
    const at = (n) => power(df, n * o.w * o.w, alpha);
    const nExact = root(at, want);
    if (Number.isNaN(nExact)) return bad('not_reached', shape);
    const n = whole(at, want, Math.max(1, Math.ceil(nExact - 1e-6) - 2));
    return { nExact, n, df, power: at(n), assumes: ['expected_counts_large'] };
  }
  function logrankSetup(o, shape) {
    const hr = o.hazardRatios;
    if (!Array.isArray(hr) || hr.length < 2 || !hr.every(pos)) return bad('hazards', shape);
    const k = hr.length, p = o.shares === undefined ? hr.map(() => 1 / k) : o.shares;
    if (!Array.isArray(p) || p.length !== k || !p.every(prob) || Math.abs(p.reduce((a, b) => a + b, 0) - 1) > 1e-9) return bad('shares', shape);
    const lh = hr.map(Math.log), m = lh.reduce((a, v, i) => a + p[i] * v, 0), v = lh.reduce((a, x, i) => a + p[i] * (x - m) ** 2, 0);
    if (!(v > 0)) return bad('effect', shape);
    return { k, df: k - 1, lambda1: v };
  }
  function logrankKPower(o = {}) {
    const shape = { power: NaN, lambda: NaN, df: NaN };
    const alpha = o.alpha === undefined ? 0.05 : o.alpha;
    if (!prob(alpha)) return bad('alpha', shape);
    const s = logrankSetup(o, shape); if (s.why) return s;
    if (!pos(o.events)) return bad('events', shape);
    const p = power(s.df, o.events * s.lambda1, alpha);
    return Number.isNaN(p) ? bad('not_computed', shape) : { power: p, lambda: o.events * s.lambda1, df: s.df };
  }
  function logrankKEvents(o = {}) {
    const shape = { events: NaN, eventsExact: NaN, df: NaN, lambda1: NaN, power: NaN };
    const alpha = o.alpha === undefined ? 0.05 : o.alpha, want = o.power === undefined ? 0.8 : o.power;
    if (!prob(alpha)) return bad('alpha', shape);
    if (!prob(want) || want <= alpha) return bad('power', shape);
    const s = logrankSetup(o, shape); if (s.why) return s;
    const at = (d) => power(s.df, d * s.lambda1, alpha);
    const eventsExact = root(at, want);
    if (Number.isNaN(eventsExact)) return bad('not_reached', shape);
    const events = whole(at, want, Math.max(1, Math.ceil(eventsExact - 1e-6) - 2));
    return { events, eventsExact, df: s.df, lambda1: s.lambda1, power: at(events), assumes: ['proportional_hazards'] };
  }
  return { cohenW, chisqPower, chisqN, logrankKPower, logrankKEvents };
}
