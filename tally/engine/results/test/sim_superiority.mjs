// Seeded coverage simulation for the probability-of-superiority interval (NOTES.md, "Probability of superiority
// interval"). Run: node test/sim_superiority.mjs [reps]. Synthetic data only, fixed seed; prints a JSON summary.
// MIT, Copyright (c) 2026 Daniel Brady.
import { loadDist } from '../../lm/boost-dist.mjs';
import { makeRng } from '../../ranks/core.mjs';
import { superiorityInterval, METHODS } from '../superiority.mjs';

const SIM_METHODS = METHODS.filter(m => !['brunner_munzel_t', 'hanley_mcneil_logit'].includes(m)); // the two dropped in round 1
const REPS = Number(process.argv[2]) || 4000;
const dist = await loadDist();
const rng = makeRng(20261119).uniform;
const u = () => { const v = rng(); return v > 0 ? v : 1e-300; };
const norm = () => Math.sqrt(-2 * Math.log(u())) * Math.cos(2 * Math.PI * rng());
const Phi = x => 1 - dist.normSf(x);
// Discrete scales: draw from probabilities; true theta from the two probability vectors.
const draw = p => { let r = rng(), k = 0; while (k < p.length - 1 && r >= p[k]) { r -= p[k]; k++; } return k; };
const thetaDiscrete = (py, px) => { let t = 0; py.forEach((a, i) => px.forEach((b, j) => { t += a * b * (i > j ? 1 : i === j ? 0.5 : 0); })); return t; };
const pois = mu => { const p = []; let q = Math.exp(-mu), s = 0; for (let k = 0; k < 40; k++) { p.push(q); s += q; q *= mu / (k + 1); } return p.map(v => v / s); };
// Five-point scale: a latent normal shift cut at fixed thresholds (many ties).
const cuts = [-1.2, -0.4, 0.4, 1.2];
const ordinal = d => { const c = [...cuts.map(k => Phi(k - d)), 1]; return c.map((v, i) => v - (i ? c[i - 1] : 0)); };

const scenarios = [];
for (const theta of [0.5, 0.7, 0.85, 0.95, 0.99]) {
  const d = Math.SQRT2 * dist.normInv(theta); // shift giving Phi(d / sqrt 2) = theta
  scenarios.push({ id: `normal_equal_sd_${theta}`, ties: false, theta, gy: () => norm() + d, gx: () => norm() });
  // y sd 3, x sd 1: theta = Phi(d / sqrt(10))
  const d3 = Math.sqrt(10) * dist.normInv(theta);
  scenarios.push({ id: `normal_sd_ratio_3_${theta}`, ties: false, theta, gy: () => 3 * norm() + d3, gx: () => norm() });
  // y sd 1.5, x sd 1: theta = Phi(d / sqrt(3.25)) (a milder spread ratio)
  const d15 = Math.sqrt(3.25) * dist.normInv(theta);
  scenarios.push({ id: `normal_sd_ratio_1.5_${theta}`, ties: false, theta, gy: () => 1.5 * norm() + d15, gx: () => norm() });
  // second round (19 November): x the more variable group (sd 3), and spread ratio 5 in both directions
  scenarios.push({ id: `normal_x_sd_3_${theta}`, ties: false, theta, gy: () => norm() + d3, gx: () => 3 * norm() });
  const d5 = Math.sqrt(26) * dist.normInv(theta);
  scenarios.push({ id: `normal_sd_ratio_5_${theta}`, ties: false, theta, gy: () => 5 * norm() + d5, gx: () => norm() });
  scenarios.push({ id: `normal_x_sd_5_${theta}`, ties: false, theta, gy: () => norm() + d5, gx: () => 5 * norm() });
}
for (const theta of [0.3, 0.1]) { // theta below 0.5, y the more variable group
  const d3 = Math.sqrt(10) * dist.normInv(theta);
  scenarios.push({ id: `normal_sd_ratio_3_${theta}`, ties: false, theta, gy: () => 3 * norm() + d3, gx: () => norm() });
}
{ const d = Math.sqrt(5) * dist.normInv(0.85); // lognormal, log sd 2 against 1
  scenarios.push({ id: 'lognormal_sd_2_0.85', ties: false, theta: 0.85, gy: () => Math.exp(2 * norm() + d), gx: () => Math.exp(norm()) }); }
for (const [p, q] of [[0.5, 0.5], [0.8, 0.3], [0.95, 0.5]]) // two-value data
  scenarios.push({ id: `binary_${p}_${q}`, ties: true, theta: p * (1 - q) + 0.5 * (p * q + (1 - p) * (1 - q)), gy: () => +(rng() < p), gx: () => +(rng() < q) });
for (const dd of [0, 0.6, 1.4, 2.4]) {
  const py = ordinal(dd), px = ordinal(0);
  scenarios.push({ id: `five_point_${dd}`, ties: true, theta: thetaDiscrete(py, px), gy: () => draw(py), gx: () => draw(px) });
}
for (const [my, mx] of [[1, 1], [2, 1], [4, 1], [6, 1]]) {
  const py = pois(my), px = pois(mx);
  scenarios.push({ id: `poisson_${my}_${mx}`, ties: true, theta: thetaDiscrete(py, px), gy: () => draw(py), gx: () => draw(px) });
}
const sizes = [[5, 5], [10, 10], [20, 20], [30, 30], [5, 15], [15, 5], [10, 30], [30, 10]];

const rows = [];
for (const s of scenarios) for (const [ny, nx] of sizes) {
  const acc = Object.fromEntries(SIM_METHODS.map(m => [m, { cover: 0, below: 0, above: 0, none: 0, width: 0, out01: 0 }]));
  for (let r = 0; r < REPS; r++) {
    const y = Array.from({ length: ny }, s.gy), x = Array.from({ length: nx }, s.gx);
    for (const m of SIM_METHODS) {
      const res = superiorityInterval(y, x, { method: m }, dist), a = acc[m];
      if (!res.ci) { a.none++; continue; } // no interval counts as a miss
      const [lo, hi] = res.ci;
      if (lo <= s.theta && s.theta <= hi) a.cover++; else if (hi < s.theta) a.below++; else a.above++;
      a.width += Math.min(hi, 1) - Math.max(lo, 0); if (lo < 0 || hi > 1) a.out01++;
    }
  }
  for (const m of SIM_METHODS) { const a = acc[m]; rows.push({ scenario: s.id, ties: s.ties, theta: s.theta, ny, nx, method: m, coverage: a.cover / REPS, missLow: a.below / REPS, missHigh: a.above / REPS, noInterval: a.none / REPS, meanWidth: a.width / Math.max(1, REPS - a.none), outside01: a.out01 / REPS }); }
}
// Summary per method: mean coverage, minimum, share of cells below 0.93 (2 SE of 4000 reps below 0.95 is about 0.943).
const summary = {};
for (const m of SIM_METHODS) {
  const r = rows.filter(q => q.method === m), cov = r.map(q => q.coverage);
  const part = f => { const z = r.filter(f).map(q => q.coverage); return { mean: z.reduce((s, v) => s + v, 0) / z.length, min: Math.min(...z) }; };
  summary[m] = { cells: r.length, mean: cov.reduce((s, v) => s + v, 0) / cov.length, min: Math.min(...cov), below093: r.filter(q => q.coverage < 0.93).length, below0943: r.filter(q => q.coverage < 0.943).length,
    ties: part(q => q.ties), noTies: part(q => !q.ties), n5: part(q => Math.min(q.ny, q.nx) === 5), theta95: part(q => q.theta > 0.9),
    meanWidth: r.reduce((s, q) => s + q.meanWidth, 0) / r.length };
}
// Stored form (test/sim-superiority.json): numbers rounded to 4 decimals, rows as arrays under `columns`.
const r4 = v => (typeof v === 'number' ? Math.round(v * 1e4) / 1e4 : v);
const round = o => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, v && typeof v === 'object' ? round(v) : r4(v)]));
const columns = Object.keys(rows[0]);
console.log(JSON.stringify({ seed: 20261119, reps: REPS, script: 'test/sim_superiority.mjs', summary: round(summary), columns, rows: rows.map(q => columns.map(c => r4(q[c]))) }));
