// Seeded coverage simulation for the van Elteren weighted probability-of-superiority interval (README.md,
// "van Elteren interval"). Run: node test/sim_vanelteren.mjs [reps]. Synthetic data only, fixed seed; prints JSON.
// MIT, Copyright (c) 2026 Daniel Brady.
import { loadDist } from '../../lm/boost-dist.mjs';
import { makeRng } from '../../ranks/core.mjs';
import { vanElterenInterval, VE_METHODS } from '../tables.mjs';

const REPS = Number(process.argv[2]) || 4000;
const dist = await loadDist();
const rng = makeRng(20261119).uniform;
const u = () => { const v = rng(); return v > 0 ? v : 1e-300; };
const norm = () => Math.sqrt(-2 * Math.log(u())) * Math.cos(2 * Math.PI * rng());
const Phi = x => 1 - dist.normSf(x);
const draw = p => { let r = rng(), k = 0; while (k < p.length - 1 && r >= p[k]) { r -= p[k]; k++; } return k; };
const thetaDiscrete = (py, px) => { let t = 0; py.forEach((a, i) => px.forEach((b, j) => { t += a * b * (i > j ? 1 : i === j ? 0.5 : 0); })); return t; };
const pois = mu => { const p = []; let q = Math.exp(-mu), s = 0; for (let k = 0; k < 40; k++) { p.push(q); s += q; q *= mu / (k + 1); } return p.map(v => v / s); };
const cuts = [-1.2, -0.4, 0.4, 1.2];
const ordinal = d => { const c = [...cuts.map(k => Phi(k - d)), 1]; return c.map((v, i) => v - (i ? c[i - 1] : 0)); };

// A scenario gives, per stratum k (k = 0..K-1), generators gy(k), gx(k) and the true stratum theta(k).
const scenarios = [];
const off = k => 0.7 * k; // stratum location offsets (strata differ in level)
for (const theta of [0.5, 0.7, 0.85, 0.95, 0.99]) {
  const d = Math.SQRT2 * dist.normInv(theta), d3 = Math.sqrt(10) * dist.normInv(theta);
  scenarios.push({ id: `normal_equal_sd_${theta}`, ties: false, gy: k => () => norm() + d + off(k), gx: k => () => norm() + off(k), th: () => theta });
  scenarios.push({ id: `normal_y_sd_3_${theta}`, ties: false, gy: k => () => 3 * norm() + d3 + off(k), gx: k => () => norm() + off(k), th: () => theta });
  scenarios.push({ id: `normal_x_sd_3_${theta}`, ties: false, gy: k => () => norm() + d3 + off(k), gx: k => () => 3 * norm() + off(k), th: () => theta });
  // spread ratio 5 (y the more variable group): added after independent check B (small, more variable group in every stratum)
  const d5 = Math.sqrt(26) * dist.normInv(theta);
  scenarios.push({ id: `normal_y_sd_5_${theta}`, ties: false, gy: k => () => 5 * norm() + d5 + off(k), gx: k => () => norm() + off(k), th: () => theta });
}
{ // theta differing by stratum (0.55 to 0.9, repeating after 5 strata), unequal spread in the larger strata
  const tk = [0.55, 0.9, 0.7, 0.8, 0.6];
  scenarios.push({ id: 'normal_theta_by_stratum', ties: false, gy: k => { const s = k % 2 ? 2 : 1, d = Math.sqrt(1 + s * s) * dist.normInv(tk[k % 5]); return () => s * norm() + d + off(k); }, gx: k => () => norm() + off(k), th: k => tk[k % 5] }); }
for (const dd of [0, 0.6, 1.4, 2.4]) { // five-point scale; stratum level offsets move both groups (stratum thetas then differ)
  scenarios.push({ id: `five_point_${dd}`, ties: true, gy: k => { const p = ordinal(dd + 0.4 * k - 0.8); return () => draw(p); }, gx: k => { const p = ordinal(0.4 * k - 0.8); return () => draw(p); },
    th: k => thetaDiscrete(ordinal(dd + 0.4 * k - 0.8), ordinal(0.4 * k - 0.8)) });
}
for (const [my, mx] of [[1, 1], [2, 1], [4, 1], [6, 1]]) {
  const py = pois(my), px = pois(mx);
  scenarios.push({ id: `poisson_${my}_${mx}`, ties: true, gy: () => () => draw(py), gx: () => () => draw(px), th: () => thetaDiscrete(py, px) });
}
for (const [p, q] of [[0.5, 0.5], [0.8, 0.3], [0.95, 0.5]])
  scenarios.push({ id: `binary_${p}_${q}`, ties: true, gy: () => () => +(rng() < p), gx: () => () => +(rng() < q), th: () => p * (1 - q) + 0.5 * (p * q + (1 - p) * (1 - q)) });

// Stratum sizes [m_k (group 2), n_k (group 1)]: 2, 3 and 5 strata, even and uneven, small strata included.
const layouts = {
  K2_5_15: [[5, 5], [15, 15]], K2_uneven: [[4, 10], [12, 6]],
  K3_small_to_large: [[3, 3], [8, 8], [20, 20]], K3_uneven: [[5, 10], [10, 5], [6, 6]],
  K5_small: [[3, 3], [3, 3], [3, 3], [3, 3], [3, 3]], K5_uneven: [[2, 4], [4, 2], [6, 6], [10, 3], [3, 10]],
  K4_with_singletons: [[1, 4], [4, 1], [8, 8], [12, 12]],
  K12_1v3: Array(12).fill([1, 3]), K6_3v1: Array(6).fill([3, 1]), K10_2v2: Array(10).fill([2, 2]), K2_50v50: [[50, 50], [50, 50]], // check A
  K3_small_y_3v10: [[3, 10], [3, 10], [3, 10]], K2_small_y_4v15: [[4, 15], [4, 15]], // check B: small y group in every stratum
};

const rows = [];
for (const s of scenarios) for (const [lid, L] of Object.entries(layouts)) {
  const w = L.map(([m, n]) => m * n / (m + n + 1)), W = w.reduce((a, b) => a + b, 0);
  const theta = L.reduce((a, _, k) => a + w[k] / W * s.th(k), 0);
  const gens = L.map((_, k) => [s.gy(k), s.gx(k)]);
  const acc = Object.fromEntries(VE_METHODS.map(m => [m, { cover: 0, below: 0, above: 0, none: 0, width: 0 }]));
  for (let r = 0; r < REPS; r++) {
    const pairs = L.map(([m, n], k) => ({ y: Array.from({ length: m }, gens[k][0]), x: Array.from({ length: n }, gens[k][1]) }));
    for (const m of VE_METHODS) {
      const res = vanElterenInterval(pairs, { method: m }, dist), a = acc[m];
      if (!res.ci) { a.none++; continue; }
      const [lo, hi] = res.ci;
      if (lo <= theta && theta <= hi) a.cover++; else if (hi < theta) a.below++; else a.above++;
      a.width += Math.min(hi, 1) - Math.max(lo, 0);
    }
  }
  for (const m of VE_METHODS) { const a = acc[m]; rows.push({ scenario: s.id, ties: s.ties, theta, layout: lid, method: m, coverage: a.cover / REPS, missLow: a.below / REPS, missHigh: a.above / REPS, noInterval: a.none / REPS, meanWidth: a.width / Math.max(1, REPS - a.none) }); }
}
const summary = {};
for (const m of VE_METHODS) {
  const r = rows.filter(q => q.method === m), cov = r.map(q => q.coverage);
  const part = f => { const z = r.filter(f).map(q => q.coverage); return { mean: z.reduce((s, v) => s + v, 0) / z.length, min: Math.min(...z) }; };
  summary[m] = { cells: r.length, mean: cov.reduce((s, v) => s + v, 0) / cov.length, min: Math.min(...cov), below093: r.filter(q => q.coverage < 0.93).length, below0943: r.filter(q => q.coverage < 0.943).length,
    ties: part(q => q.ties), noTies: part(q => !q.ties), theta95: part(q => q.theta > 0.9), meanWidth: r.reduce((s, q) => s + q.meanWidth, 0) / r.length };
}
const r4 = v => (typeof v === 'number' ? Math.round(v * 1e4) / 1e4 : v);
const round = o => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, v && typeof v === 'object' ? round(v) : r4(v)]));
const columns = Object.keys(rows[0]);
console.log(JSON.stringify({ seed: 20261119, reps: REPS, script: 'test/sim_vanelteren.mjs', summary: round(summary), columns, rows: rows.map(q => columns.map(c => r4(q[c]))) }));
