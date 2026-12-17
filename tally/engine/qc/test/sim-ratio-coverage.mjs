// Coverage simulation for the gauge ratio interval theta = part/GRR (crossed, balanced, ANOVA method).
// Run: node test/sim-ratio-coverage.mjs (every cell, about 25 min on one core; writes test/sim-ratio-coverage.json), or
// with two arguments (cell range) to print that part as JSON, so parts can run in parallel and be joined. Seeded (resampling/rng.mjs, xoshiro128**, seed 20261119 + cell index,
// streams 0 and 1); mean squares drawn directly, MS_k = E[MS_k] chi2(df_k)/df_k (chi-square by inverse CDF), which is
// exactly their joint law under the normal random-effects model. For each cell: the engine's interval (MLS inverted,
// `ratioCrossed`) at 20000 reps (Monte Carlo SE of a 0.025 tail 0.0011), and two candidates screened at 2000 reps
// (SE 0.0035): GCI (generalised pivot, Hamada and Weerahandi 2000; W1 integrated exactly, the other three by 12-point
// Gauss-Legendre in probability) and a Satterthwaite F interval (theta-hat / F with Satterthwaite df for part and GRR).
import { writeFileSync } from 'node:fs';
import { load } from '../../distributions/module/tally_dist.mjs';
import { createRng } from '../../resampling/rng.mjs';
import { createGauge } from '../gauge.mjs';
const d = await load();
const { ratioCrossed } = createGauge({ dist: d });
const A = 0.025;

function gl(n) { const x = [], w = []; for (let i = 1; i <= n; i++) { let z = Math.cos(Math.PI * (i - 0.25) / (n + 0.5)), pp; for (let k = 0; k < 100; k++) { let p1 = 1, p2 = 0; for (let j = 1; j <= n; j++) { const p3 = p2; p2 = p1; p1 = ((2 * j - 1) * z * p2 - (j - 1) * p3) / j; } pp = n * (z * p1 - p2) / (z * z - 1); const z1 = z; z = z1 - p1 / pp; if (Math.abs(z - z1) < 1e-15) break; } x.push((1 - z) / 2); w.push(1 / ((1 - z * z) * pp * pp)); } return { x, w }; }
const NQ = 12, Q = gl(NQ);
function gci(m, df, p, o, r) {
  const { x, w } = Q, W2 = x.map(u => d.chi2_quantile(u, df.O)), W3 = x.map(u => d.chi2_quantile(u, df.PO)), W4 = x.map(u => d.chi2_quantile(u, df.E));
  const F = X => { let s = 0; for (let i = 0; i < NQ; i++) for (let j = 0; j < NQ; j++) { const t3 = m.PO * df.PO / W3[j], g23 = m.O * df.O / W2[i] / (p * r) + (p - 1) * t3 / (p * r); for (let k = 0; k < NQ; k++) { const g = g23 + (r - 1) * m.E * df.E / W4[k] / r; s += w[i] * w[j] * w[k] * d.chi2_sf(m.P * df.P / (t3 + X * o * r * g), df.P); } } return s; };
  const inv = t => { if (F(0) >= t) return 0; let lo = 0, hi = 1; while (F(hi) < t) { lo = hi; hi *= 4; if (hi > 1e12) return Infinity; } for (let it = 0; it < 40 && hi - lo > 1e-4 * hi; it++) { const mm = (lo + hi) / 2; if (F(mm) < t) lo = mm; else hi = mm; } return (lo + hi) / 2; };
  return [inv(A), inv(1 - A)];
}
function satt(m, df, p, o, r) {
  const P = (m.P - m.PO) / (o * r), cs = [[1 / (p * r), m.O, df.O], [(p - 1) / (p * r), m.PO, df.PO], [(r - 1) / r, m.E, df.E]];
  const G = cs.reduce((s, [c, v]) => s + c * v, 0), nG = G * G / cs.reduce((s, [c, v, k]) => s + (c * v) ** 2 / k, 0);
  if (P <= 0) return [0, Infinity];
  const nP = (P * o * r) ** 2 / (m.P ** 2 / df.P + m.PO ** 2 / df.PO), th = P / G;
  return [th / d.f_isf(A, nP, nG), th / d.f_isf(1 - A, nP, nG)];
}
const designs = [[10, 3, 3], [5, 2, 2], [10, 3, 2], [20, 4, 3], [10, 2, 3], [5, 3, 2]], thetas = [0.25, 1, 4, 16];
// GRR = 1 split into operator, interaction, error: balanced, error-dominated, operator-dominated
const splits = [[0.3, 0.2, 0.5], [0.05, 0, 0.95], [0.7, 0.1, 0.2]];
const cells = []; for (const des of designs) for (const theta of thetas) for (let s = 0; s < splits.length; s++) cells.push({ des, theta, split: s });
const [from, to] = process.argv.length > 3 ? [+process.argv[2], +process.argv[3]] : [0, cells.length];
const out = [];
for (let ci = from; ci < to; ci++) {
  const { des: [p, o, r], theta, split } = cells[ci], S = splits[split];
  const E = { P: S[2] + r * S[1] + o * r * theta, O: S[2] + r * S[1] + p * r * S[0], PO: S[2] + r * S[1], E: S[2] };
  const df = { P: p - 1, O: o - 1, PO: (p - 1) * (o - 1), E: p * o * (r - 1) };
  const res = { p, o, r, theta, operator: S[0], interaction: S[1], error: S[2] };
  for (const [name, reps, stream] of [['mls', 20000, 0], ['gci', 2000, 1], ['satterthwaite', 2000, 1]]) {
    const rng = createRng(20261119 + ci, stream), U = () => { let u; do u = rng.uniform(); while (u === 0); return u; };
    let lo = 0, hi = 0;
    for (let k = 0; k < reps; k++) {
      const m = {}; for (const key of ['P', 'O', 'PO', 'E']) m[key] = E[key] * d.chi2_quantile(U(), df[key]) / df[key];
      let L, Uu;
      if (name === 'mls') { const t = ratioCrossed({ msP: m.P, msO: m.O, msPO: m.PO, msE: m.E, p, o, r }, null, 0.95).theta; L = t.lower; Uu = t.upper; }
      else [L, Uu] = (name === 'gci' ? gci : satt)(m, df, p, o, r);
      if (theta < L) lo++; if (theta > Uu) hi++;
    }
    res[name] = { reps, below: lo / reps, above: hi / reps };
  }
  out.push(res);
}
const json = JSON.stringify({ source: 'test/sim-ratio-coverage.mjs', nominalTail: A, cells: out }, null, 1);
if (process.argv.length > 3) console.log(json); else writeFileSync(new URL('sim-ratio-coverage.json', import.meta.url), json + '\n');
