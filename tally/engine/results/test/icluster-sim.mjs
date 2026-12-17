// Seeded null simulation for the few-cluster rule of results/icluster.mjs (QUESTIONS.md 19 November 2026,
// "icluster few vials: CR2"). Flies in vials, 2 lines x 2 treatments, gamma vial frailty, Weibull times, checked
// once a day; no line, treatment or interaction effect (a true null for the ratio of hazard ratios).
// Run by hand: node test/icluster-sim.mjs [reps] > test/icluster-sim.json; both CR2 roots: node test/icluster-sim.mjs roots
// [reps] [design] (icluster-sim-roots.json). icluster.test.mjs re-runs one cell
// from its stored seed and checks the stored table.
import { pathToFileURL, fileURLToPath } from 'node:url';
import { load } from '../icluster.mjs';

// 'nested': each vial holds one cell, vials per cell as listed (balanced or unbalanced);
// 'crossed': each vial holds both lines (half each), treatment per vial, vials split between treatments.
export const DESIGNS = [
  { id: 'nested-2222', kind: 'nested', per: [2, 2, 2, 2] }, { id: 'nested-2233', kind: 'nested', per: [2, 2, 3, 3] },
  { id: 'nested-2235', kind: 'nested', per: [2, 2, 3, 5] }, { id: 'nested-3333', kind: 'nested', per: [3, 3, 3, 3] },
  { id: 'nested-2348', kind: 'nested', per: [2, 3, 4, 8] }, { id: 'nested-4444', kind: 'nested', per: [4, 4, 4, 4] },
  { id: 'nested-5555', kind: 'nested', per: [5, 5, 5, 5] },
  ...[5, 6, 8, 10, 12, 15, 20].map(G => ({ id: 'crossed-' + G, kind: 'crossed', G })),
];
export const SETTING = { theta: 0.5, shape: 2.2, scale: 20, end: 30, sizes: [8, 12] };
export const rng = (seed) => { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
function rgamma(u, k) {
  if (k < 1) return rgamma(u, k + 1) * Math.pow(u(), 1 / k);
  const d = k - 1 / 3, c = 1 / Math.sqrt(9 * d);
  for (;;) { let x, v; do { x = Math.sqrt(-2 * Math.log(u())) * Math.cos(2 * Math.PI * u()); v = 1 + c * x; } while (v <= 0); v = v * v * v; const w = u(); if (w < 1 - 0.0331 * x ** 4 || Math.log(w) < 0.5 * x * x + d * (1 - v + Math.log(v))) return d * v; }
}
// One data set: frailty z (mean 1, variance theta) per vial; T = scale (E / z)^(1/shape), E exponential; seen alive
// at the last whole day before T, found dead at the next; alive at day `end` = censored.
export function dataset(u, design, s = SETTING) {
  const d = { lastAlive: [], foundDead: [], treatment: [], within: [], cluster: [] };
  const vials = [];
  if (design.kind === 'nested') design.per.forEach((m, c) => { for (let k = 0; k < m; k++) vials.push({ w: c >> 1, t: c & 1 }); });
  else { const off = Math.floor(u() * 2); for (let g = 0; g < design.G; g++) vials.push({ w: null, t: (g + off) % 2 }); }
  vials.forEach((v, g) => {
    const z = rgamma(u, 1 / s.theta) * s.theta, m = s.sizes[0] + Math.floor(u() * (s.sizes[1] - s.sizes[0] + 1));
    for (let k = 0; k < m; k++) {
      const T = s.scale * Math.pow(-Math.log(u()) / z, 1 / s.shape), w = v.w == null ? k % 2 : v.w;
      if (T >= s.end) { d.lastAlive.push(s.end); d.foundDead.push(null); }
      else { const a = Math.floor(T); d.lastAlive.push(a); d.foundDead.push(a + 1); }
      d.within.push(w ? 'mut' : 'wt'); d.treatment.push(v.t ? 'yeast' : 'std'); d.cluster.push('v' + g);
    }
  });
  return d;
}
// counts after the first CHECKPOINT data sets are stored too, so the test can re-run a cell quickly
export const CHECKPOINT = 150;
export const OPT = { withinLevels: ['wt', 'mut'], treatmentLevels: ['std', 'yeast'] };
// Rejections at 0.05 of the main test (the interaction) and of the fixed sensitivity, with the old (Mancl-DeRouen,
// scaled Weibull) values kept as information where the result carries them.
export function cell(I, design, reps, seed) {
  const u = rng(seed), c = { design: design.id, G: design.G || design.per.reduce((a, b) => a + b, 0), seed, reps, refused: 0, tests: 0, noP: 0, reject: 0, sensTests: 0, sensReject: 0, oldTests: 0, oldReject: 0, oldSensTests: 0, oldSensReject: 0, dfMedian: null };
  const dfs = [];
  for (let r = 0; r < reps; r++) {
    if (r === CHECKPOINT) c.first = { reps: r, refused: c.refused, tests: c.tests, reject: c.reject, sensTests: c.sensTests, sensReject: c.sensReject, oldReject: c.oldReject, oldSensReject: c.oldSensReject };
    const f = I.icluster(dataset(u, design), OPT);
    if (!f.ok) { c.refused++; continue; }
    if (f.test && f.test.p != null) { c.tests++; dfs.push(f.test.df); if (f.test.p < 0.05) c.reject++; } else c.noP++;
    const s = f.sensitivity && f.sensitivity.result && f.sensitivity.result.effect;
    if (s && s.p != null) { c.sensTests++; if (s.p < 0.05) c.sensReject++; }
    const o = f.information && f.information.manclDeRouen;
    if (o && o.p != null) { c.oldTests++; if (o.p < 0.05) c.oldReject++; }
    const os = f.sensitivity && f.sensitivity.scaled;
    if (os && os.p != null) { c.oldSensTests++; if (os.p < 0.05) c.oldSensReject++; }
  }
  dfs.sort((a, b) => a - b); c.dfMedian = dfs.length ? +dfs[dfs.length >> 1].toFixed(3) : null;
  return c;
}
// Both CR2 adjustment roots on the same data sets (QUESTIONS.md 19 November 2026, "icluster CR2 root"): rejections
// at 0.05 and coverage of the 95% interval (a true ratio of 1) for the interaction, the two simple effects and the
// two line ratios, counted among the data sets that get a P; SE ratio glm / whitened on the interaction.
export const CONTRASTS = ['interaction', 'simple0', 'simple1', 'line0', 'line1'];
export function rootsCell(I, design, reps, seed) {
  const u = rng(seed), c = { design: design.id, G: design.G || design.per.reduce((a, b) => a + b, 0), seed, reps, refused: 0 };
  const roots = ['whitened', 'glm'], ratios = [];
  roots.forEach(k => { c[k] = { tests: 0, reject: 0, covered: CONTRASTS.map(() => 0), answered: CONTRASTS.map(() => 0), dfMedian: null, dfs: [] }; });
  for (let r = 0; r < reps; r++) {
    const d = dataset(u, design), fits = roots.map(k => I.icluster(d, { ...OPT, cr2Root: k }));
    if (!fits[0].ok) { c.refused++; continue; }
    fits.forEach((f, j) => {
      const s = c[roots[j]], parts = [f.effect, f.follow.effects[0], f.follow.effects[1], f.line[0], f.line[1]];
      if (f.test && f.test.p != null) { s.tests++; s.dfs.push(f.test.df); if (f.test.p < 0.05) s.reject++; }
      parts.forEach((q, i) => { if (q.p != null) { s.answered[i]++; if (q.ci[0] <= 1 && 1 <= q.ci[1]) s.covered[i]++; } });
    });
    if (fits[0].effect.se > 0 && fits[1].effect.se > 0) ratios.push(fits[1].effect.se / fits[0].effect.se);
  }
  roots.forEach(k => { const s = c[k]; s.dfs.sort((a, b) => a - b); s.dfMedian = s.dfs.length ? +s.dfs[s.dfs.length >> 1].toFixed(3) : null; delete s.dfs; });
  ratios.sort((a, b) => a - b);
  c.seRatio = ratios.length ? { median: +ratios[ratios.length >> 1].toFixed(4), min: +ratios[0].toFixed(4), max: +ratios[ratios.length - 1].toFixed(4) } : null;
  return c;
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url && process.argv[2] === 'roots') {
  const reps = +(process.argv[3] || 2000), only = process.argv[4], I = await load(), cells = [];
  DESIGNS.forEach((d, k) => { if (!only || d.id === only) cells.push(rootsCell(I, d, reps, 20261190 + k)); });
  console.log(JSON.stringify({ made: `node test/icluster-sim.mjs roots ${reps}`, file: fileURLToPath(import.meta.url).split('/').pop(), setting: SETTING, cells }, null, 1));
} else if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const reps = +(process.argv[2] || 2000), only = process.argv[3], I = await load(), cells = [];
  DESIGNS.forEach((d, k) => { if (!only || d.id === only) cells.push(cell(I, d, reps, 20261190 + k)); });
  console.log(JSON.stringify({ made: `node test/icluster-sim.mjs ${reps}`, file: fileURLToPath(import.meta.url).split('/').pop(), setting: SETTING, cells }, null, 1));
}
