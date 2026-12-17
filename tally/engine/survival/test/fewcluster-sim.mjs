// Seeded null simulation for the few-cluster rule of sv.cox (QUESTIONS.md 19 November 2026,
// "Cox few clusters: score-space CR2"). Vials of flies, treatment per vial, all true coefficients 0.
// Run by hand: node test/fewcluster-sim.mjs [reps] > test/fewcluster-sim.json (about 10 minutes at 2000).
// fewcluster.test.mjs re-runs one cell from its stored seed and checks the stored table.
import { readFileSync } from 'node:fs';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { createSurvival } from '../survival.mjs';

export const SETTINGS = {
  // shared gamma frailty variance 0.5, 10 flies per vial, follow-up to day 40 (about 25 % censored)
  frailty: { theta: 0.5, end: 40, sizes: [10, 10] },
  // no frailty, 6 to 14 flies per vial, follow-up to day 12 (about 67 % censored)
  censored: { theta: 0, end: 12, sizes: [6, 14] },
};
export const DESIGNS = ['vial', 'mixed']; export const QS = [1, 2, 3]; export const GS = [5, 6, 8, 10, 12, 15, 20];
const rng = (seed) => { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
function rgamma(u, k) {
  if (k < 1) return rgamma(u, k + 1) * Math.pow(u(), 1 / k);
  const d = k - 1 / 3, c = 1 / Math.sqrt(9 * d);
  for (;;) { let x, v; do { x = Math.sqrt(-2 * Math.log(u())) * Math.cos(2 * Math.PI * u()); v = 1 + c * x; } while (v <= 0); v = v * v * v; const w = u(); if (w < 1 - 0.0331 * x ** 4 || Math.log(w) < 0.5 * x * x + d * (1 - v + Math.log(v))) return d * v; }
}
// One data set. 'vial': a (q+1)-level treatment per vial, levels assigned cyclically from a random
// start; 'mixed': q = 1 one fly-level binary column, else a vial-level binary treatment and q - 1
// fly-level binary columns. Exponential times, mean 30 days, rounded up to whole days (ties).
export function dataset(u, { theta, end, sizes }, design, q, G) {
  const time = [], event = [], cluster = [], X = Array.from({ length: q }, () => []), off = Math.floor(u() * G);
  for (let g = 0; g < G; g++) {
    const fr = theta > 0 ? rgamma(u, 1 / theta) * theta : 1, lv = (g + off) % (design === 'vial' ? q + 1 : 2);
    const m = sizes[0] + Math.floor(u() * (sizes[1] - sizes[0] + 1));
    for (let k = 0; k < m; k++) {
      const t = -Math.log(u()) * 30 / fr;
      time.push(Math.ceil(Math.min(t, end))); event.push(t <= end ? 1 : 0); cluster.push(g);
      for (let a = 0; a < q; a++) X[a].push(design === 'vial' ? +(lv === a + 1) : a === 0 && q > 1 ? +(lv === 1) : +(u() < 0.5));
    }
  }
  return { time, event, cluster, x: Object.fromEntries(X.map((c, a) => ['x' + a, c])) };
}
// Rejections at 0.05 of the first coefficient (the vial-level treatment wherever there is one) and
// of the joint test, for the rule (cluster.small) and, for comparison, the old values.
export function cell(sv, dist, setting, design, q, G, reps, seed) {
  const u = rng(seed), c = { setting, design, q, G, seed, reps, fits: 0, refusedFit: 0, coefTests: 0, coefRefused: 0, coefReject: 0, jointTests: 0, jointRefused: 0, jointReject: 0, oldT: 0, oldChi2: 0, oldChi2Tests: 0, dfMedian: null };
  const dfs = [];
  for (let r = 0; r < reps; r++) {
    const f = sv.cox(dataset(u, SETTINGS[setting], design, q, G));
    if (!f.ok || !f.cluster || !f.cluster.small || !f.cluster.small.ok) { c.refusedFit++; continue; }
    c.fits++; const s = f.cluster.small; dfs.push(s.df[0]);
    if (s.p[0] == null) c.coefRefused++; else { c.coefTests++; if (s.p[0] < 0.05) c.coefReject++; }
    if (!s.wald.ok) c.jointRefused++; else { c.jointTests++; if (s.wald.p < 0.05) c.jointReject++; }
    if (f.cluster.scaled.p[0] < 0.05) c.oldT++;
    if (f.cluster.wald.ok) { c.oldChi2Tests++; if (f.cluster.wald.p < 0.05) c.oldChi2++; }
  }
  dfs.sort((a, b) => a - b); c.dfMedian = dfs.length ? +dfs[dfs.length >> 1].toFixed(3) : null;
  return c;
}
export async function engine() {
  const here = (p) => new URL(p, import.meta.url);
  const dist = await loadDist();
  return { dist, sv: createSurvival({ la: await loadLinalg(readFileSync(here('../../linalg/pkg/tally_linalg.wasm'))), dist }) };
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const reps = +process.argv[2] || 2000, { sv, dist } = await engine(), cells = [];
  let seed = 20261119;
  for (const setting of Object.keys(SETTINGS)) for (const design of DESIGNS) for (const q of QS) for (const G of GS) {
    cells.push(cell(sv, dist, setting, design, q, G, reps, seed++)); process.stderr.write('.');
  }
  process.stdout.write(JSON.stringify({ made: 'node test/fewcluster-sim.mjs ' + reps, file: fileURLToPath(import.meta.url).split('/').pop(), cells }, null, 1) + '\n');
}
