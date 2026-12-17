// Seeded simulation of nbreg's size and power (NOTES.md, "nbreg: size at small samples, step 2"). Not part of npm test.
// Run from tally/engine/results: node test/nbreg-size-sim.mjs '<cells as JSON>' <data sets a cell> <seed>
// cell: { id, n: [units per side], theta (null = Poisson), thetaBySide, rr (rate ratio of side 2; 1 if absent), rate (3),
//         cov (log-rate slope of a normal covariate), cov2 (slope of a second, 0/1 covariate), covSide (the covariate's mean
//         is covSide x side index), expo ([low, high] of the uniform exposure, default [0.5, 3]) }.
// One JSON line a cell: rejection counts at 0.05 over all data sets (all) and among those on the Poisson-limit path
// (onLim): f = the test as given, chi2 = the LR on chi-squared (the route before), ciOut = an interval excludes 1,
// sideHolm = any side's (Holm) P under 0.05, miss = the first interval does not hold the true ratio; held = data sets
// with the P withheld (a fit at theta's lower limit failed), counted in ok as not rejected; low = data sets tested
// at theta's lower limit (fitted theta under NB_THETA_LOW). Rejection given release = all.f / (ok - held).
// The small-theta grid (NOTES.md, step 3): node test/nbreg-size-sim.mjs --low-grid prints its cells as JSON.
// The grid behind NOTES.md: seed 5151, 4,000 data sets a cell, cells listed in nbreg-size-sim.json with the results.
// Small theta (step 3): the cells of --low-grid, seeds 8181 and 9292, results in nbreg-low-sim.json.
// MIT License, Copyright (c) 2026 Daniel Brady.
import { load } from '../groups.mjs';
import { loadDist } from '../../lm/boost-dist.mjs';
// seeded generators: mulberry32, Marsaglia-Tsang gamma, Poisson by inversion, negative binomial as gamma-Poisson
export function rng(seed) { let a = seed >>> 0; const u = () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const norm = () => { let x, y, s; do { x = 2 * u() - 1; y = 2 * u() - 1; s = x * x + y * y; } while (s >= 1 || s === 0); return x * Math.sqrt(-2 * Math.log(s) / s); };
  const gamma = k => { if (k < 1) return gamma(k + 1) * Math.pow(u() || 1e-300, 1 / k); const d = k - 1 / 3, c = 1 / Math.sqrt(9 * d); for (;;) { let x, v; do { x = norm(); v = 1 + c * x; } while (v <= 0); v = v * v * v; const w = u(); if (w < 1 - 0.0331 * x * x * x * x || Math.log(w) < 0.5 * x * x + d * (1 - v + Math.log(v))) return d * v; } };
  const pois = mu => { if (mu > 500) return Math.max(0, Math.round(mu + Math.sqrt(mu) * norm())); let k = 0, p = Math.exp(-mu), s = p; const w = u(); while (w > s && k < 5000) { k++; p *= mu / k; s += p; } return k; };
  const nb = (mu, theta) => pois(theta === Infinity ? mu : mu * gamma(theta) / theta);
  return { u, norm, gamma, pois, nb };
}
const G = await load(), dist = await loadDist();
if (process.argv[2] === '--low-grid') { // the cells of the small-theta grid, ids 3001 on
  const g = []; let id = 3001; const cv = [{}, { cov: 0.5 }, { cov: 0.5, cov2: 0.7 }];
  for (const theta of [0.2, 0.3, 0.35, 0.4, 0.5]) for (const n of [[3, 3], [6, 6], [10, 10], [20, 20], [30, 30], [6, 14], [10, 30]]) for (const c of cv) g.push({ id: id++, n, theta, ...c });
  for (const theta of [0.1, 1, 3]) for (const n of [[10, 10], [30, 30]]) g.push({ id: id++, n, theta });
  for (const theta of [0.2, 0.3, 0.5]) g.push({ id: id++, n: [10, 10, 10], theta });
  g.push({ id: id++, n: [20, 20], theta: 0.5, rr: 2.5 }, { id: id++, n: [10, 10], theta: 1, rr: 2.5 }, { id: id++, n: [20, 20], theta: 3, rr: 1.8 });
  // asked for by the rule check: the step at a fitted theta of 1 (true theta 0.7), and a large mean (rate 50)
  for (const n of [[6, 6], [10, 10], [6, 14], [20, 20]]) g.push({ id: id++, n, theta: 0.7 });
  for (const theta of [0.2, 0.5]) g.push({ id: id++, n: [10, 10], theta, rate: 50 });
  for (const n of [[10, 10], [30, 30]]) g.push({ id: id++, n, theta: 0.05 }); // below the range asked for
  console.log(JSON.stringify(g)); process.exit(0);
}
if (process.argv[2] === '--sides-grid') { // theta by side (step 4): ids 5001 on; null cells, then power cells
  const g = []; let id = 5001; const T = (n, thetaBySide, x = {}) => g.push({ id: id++, n, thetaBySide, ...x });
  for (const n of [[4, 10], [10, 4], [6, 20], [20, 6], [10, 10], [3, 10], [10, 3], [10, 30], [30, 10]]) { T(n, [0.5, 3]); T(n, [3, 0.5]); } // the S2 cells
  T([6, 20, 20], [0.5, 3, 3]); T([20, 20, 6], [3, 3, 0.5]); T([10, 10, 10], [0.5, 3, 3]); T([10, 10, 10], [3, 3, 0.5]); T([6, 20, 20], [3, 0.5, 0.5]);
  T([20, 20], [0.5, 3]); T([6, 20], [0.2, 3]); T([20, 6], [3, 0.2]); T([3, 10], [0.2, 3]); T([6, 20], [0.1, 3]); T([6, 20], [0.2, null]);
  T([6, 20], [0.8, 3]); T([6, 20], [1.3, 3]); T([6, 60], [0.2, 3]); T([50, 50], [0.2, 3]); T([20, 30], [0.2, 3]); T([30, 30], [0.2, 3]); T([10, 10], [0.2, 3]);
  T([6, 20], [0.5, 3], { rate: 0.5 }); T([6, 20], [0.5, 3], { expo: [0.1, 5] }); T([6, 20], [0.5, 3], { cov: 0.5, covSide: 0.8 });
  T([6, 20, 20], [0.2, 3, 3]); T([6, 6, 20], [0.5, 0.5, 3]); T([4, 10, 20], [0.5, 3, 3]); T([4, 10, 20], [3, 0.5, 3]); T([6, 10, 10, 20], [0.5, 3, 3, 3]);
  T([6, 20], [0.5, 0.5]); T([10, 10], [0.2, 0.2]); T([10, 10], [10, 10]); T([6, 20], [3, 3]);
  // the small-theta grid cells with unequal sides (step 3), theta equal by side
  for (const theta of [0.2, 0.3, 0.35, 0.4, 0.5]) for (const n of [[6, 14], [10, 30]]) for (const c of [{}, { cov: 0.5 }, { cov: 0.5, cov2: 0.7 }]) g.push({ id: id++, n, theta, ...c });
  // power
  g.push({ id: 5901, n: [6, 20], theta: 0.5, rr: 3 }, { id: 5902, n: [10, 10], theta: 3, rr: 2 }, { id: 5903, n: [20, 20], theta: 0.5, rr: 2.5 }, { id: 5904, n: [6, 20], theta: 3, rr: 2.5 },
    { id: 5905, n: [30, 30], theta: 1, rr: 1.8 }, { id: 5906, n: [10, 10, 10], theta: 1, rr: 2.5 }, { id: 5907, n: [6, 20], thetaBySide: [0.5, 3], rr: 2 });
  console.log(JSON.stringify(g)); process.exit(0);
}
const cells = JSON.parse(process.argv[2]), reps = +process.argv[3], seed0 = +process.argv[4] || 1;
const M = ['f', 'chi2', 'ciOut', 'sideHolm', 'miss', 'estOut']; // estOut: a ratio's estimate lies outside its own interval
for (const c of cells) {
  const r = rng(seed0 + 7919 * c.id), ns = c.n, K = ns.length, rate = c.rate ?? 3;
  const R = { ...c, ok: 0, lim: 0, refused: {}, all: {}, onLim: {}, disagree: 0, ciMismatch: 0, heldBy: {} }; M.forEach(m => { R.all[m] = 0; R.onLim[m] = 0; });
  for (let s = 0; s < reps; s++) {
    const y = [], e = [], side = [], x = [], x2 = [];
    const [e0, e1] = c.expo || [0.5, 3];
    ns.forEach((m, k) => { for (let i = 0; i < m; i++) { const ex = e0 + (e1 - e0) * r.u(), xv = r.norm() + (c.covSide || 0) * k, x2v = r.u() < 0.5 ? 1 : 0; e.push(ex); x.push(xv); x2.push(x2v); side.push(k);
      const th = c.thetaBySide ? c.thetaBySide[k] : c.theta; y.push(r.nb(rate * (c.cov ? Math.exp(c.cov * xv) : 1) * (c.cov2 ? Math.exp(c.cov2 * x2v) : 1) * ex * (k === 1 ? (c.rr || 1) : 1), th == null ? Infinity : th)); } });
    const o = G.nbreg({ sides: ns.map((_, k) => 's' + k), y, exposure: e, side, ...(c.cov != null ? { covariates: c.cov2 != null ? { x, x2 } : { x } } : {}) });
    if (!o.ok) { R.refused[o.reason] = (R.refused[o.reason] || 0) + 1; continue; }
    R.ok++; const L = o.family === 'poisson'; if (L) R.lim++;
    if (!o.test) { R.held = (R.held || 0) + 1; R.heldBy[o.testReason] = (R.heldBy[o.testReason] || 0) + 1; continue; } // withheld: counted as no rejection, in ok
    const lowRoute = o.test.thetaBasis === 'lower_limit'; if (lowRoute) R.low = (R.low || 0) + 1;
    const g = o.effect.ratios, hit = { f: o.test.p < 0.05, chi2: dist.chi2Sf(o.test.lr, o.test.lrDf) < 0.05, ciOut: g.some(q => q.ci && (q.ci[0] > 1 || q.ci[1] < 1)), sideHolm: g.some(q => (K > 2 ? q.pHolm : q.p) < 0.05), miss: !!g[0].ci && !(g[0].ci[0] <= (c.rr || 1) && g[0].ci[1] >= (c.rr || 1)), estOut: g.some(q => q.ci && !(q.ci[0] <= q.estimate && q.estimate <= q.ci[1])) };
    if (K === 2 && hit.f !== hit.ciOut) R.disagree++;
    for (const q of g) if (q.ci && (q.ci[0] > 1 || q.ci[1] < 1) !== (q.p < 0.05)) R.ciMismatch++;
    for (const m of M) if (hit[m]) { R.all[m]++; if (L) R.onLim[m]++; }
    if (lowRoute && hit.f) R.lowF = (R.lowF || 0) + 1; // rejections among the data sets tested at theta's lower limit
  }
  console.log(JSON.stringify(R));
}
