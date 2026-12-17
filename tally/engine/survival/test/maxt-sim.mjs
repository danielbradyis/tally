// Seeded null simulation for the joint df rule of sv.clusterMaxT (QUESTIONS.md 19 November 2026,
// "Cox few clusters: max-t df rule"): vials of flies, a (k)-level treatment per vial, all true
// log hazard ratios 0; family-wise rejection at 0.05 of each family (each against the reference,
// all pairs) under each candidate rule: 'min' (smallest per-contrast Bell-McCaffrey or design df),
// 'eta' (HTZ eta of the treatment block, with its design eta), 'own' (each contrast its own df),
// Bonferroni over the per-contrast cluster.small t tests, and 'hybrid' (max-t on 'min' when the
// smallest df is 8 or more, Bonferroni below).
// Run by hand: node test/maxt-sim.mjs [reps] > test/maxt-sim.json
import { pathToFileURL, fileURLToPath } from 'node:url';
import { dataset, engine, SETTINGS } from './fewcluster-sim.mjs';
import { loadMaxT } from '../maxt.mjs';

export const QS = [2, 3]; export const GS = [6, 8, 10, 12, 15, 20];
const rng = (seed) => { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
// Family-wise rejection at alpha: P(max |T| <= max|t|) > 1 - alpha, integrated only between the
// one-test and the Bonferroni quantiles (outside them the answer is known).
function reject(M, dist, tmax, corr, df, alpha) {
  const k = corr.length, one = dist.tInv(1 - alpha / 2, df), bon = dist.tInv(1 - alpha / (2 * k), df);
  if (tmax <= one) return false;
  if (tmax >= bon) return true;
  return M.maxtCdf(tmax, corr, df, 2, { abseps: 2e-4 }).value > 1 - alpha;
}
export function cell(sv, dist, M, setting, q, G, reps, seed, alpha = 0.05) {
  const u = rng(seed), out = { setting, q, G, seed, reps, fits: 0 };
  for (const fam of ['control', 'pairs']) for (const r of ['min', 'eta', 'own', 'bonf', 'hybrid', 'refused']) out[fam + '_' + r] = 0;
  const dfs = [];
  for (let i = 0; i < reps; i++) {
    const f = sv.cox(dataset(u, SETTINGS[setting], 'vial', q, G));
    if (!f.ok || !f.cluster || !f.cluster.small || !f.cluster.small.ok) continue;
    out.fits++;
    for (const fam of ['control', 'pairs']) {
      const e = sv.clusterMaxT(f, { family: fam, dfRule: 'eta', intervals: false });
      const m = sv.clusterMaxT(f, { family: fam, dfRule: 'min', intervals: false });
      if (!m.ok) { out[fam + '_refused']++; continue; }
      const t = m.rows.map((r) => Math.abs(r.t)), tmax = Math.max(...t), k = t.length;
      if (fam === 'control') dfs.push(m.df);
      const rm = reject(M, dist, tmax, m.corr, m.df, alpha), rb = m.rows.some((r, a) => dist.tTwoSided(t[a], r.df) < alpha / k);
      if (rm) out[fam + '_min']++;
      if (m.df >= 8 ? rm : rb) out[fam + '_hybrid']++; // max-t on the smallest df from 8 df, Bonferroni below
      if (e.ok && reject(M, dist, tmax, e.corr, e.df, alpha)) out[fam + '_eta']++;
      if (m.rows.some((r, a) => reject(M, dist, t[a], m.corr, r.df, alpha))) out[fam + '_own']++;
      if (rb) out[fam + '_bonf']++;
    }
  }
  dfs.sort((a, b) => a - b); out.minDfMedian = dfs.length ? +dfs[dfs.length >> 1].toFixed(3) : null;
  return out;
}
if (process.argv[1] === fileURLToPath(import.meta.url) && process.argv[2] !== 'strata') {
  const reps = +(process.argv[2] || 1000), { sv, dist } = await engine(), M = await loadMaxT(), cells = [];
  let seed = 20261119;
  for (const setting of Object.keys(SETTINGS)) for (const q of QS) for (const G of GS) { cells.push(cell(sv, dist, M, setting, q, G, reps, seed++)); process.stderr.write(JSON.stringify(cells.at(-1)) + '\n'); }
  process.stdout.write(JSON.stringify({ reps, alpha: 0.05, cells }, null, 1) + '\n');
}

// Stratified route (results-24: stratlogrank with clusters and the survival2 cox_cluster_cr2 sensitivity
// call sv.cox with strata and cluster, Efron, then sv.clusterMaxT(fit, { family, control: 0, level, maxt })).
// Vials nested in experiments (strata), every level in every experiment, levels cyclic within an experiment
// from a random start; baseline hazard x 1, 1.8, 0.6, 1.3 by experiment; all true log hazard ratios 0.
// The rule as the results call it (dfRule 'hybrid': max-t on the smallest df from 8 df, Bonferroni on each
// contrast's own df below; the decision by reject() above, which is the engine's adjusted P < 0.05 without
// the limits); refused fits (a contrast under 3 df) counted apart. Monte Carlo SE sqrt(r(1 - r)/n).
// Run by hand: node test/maxt-sim.mjs strata [reps]  (adds 'strata' cells to maxt-sim.json)
export const STRATA = [[2, 6], [2, 8], [2, 12], [3, 8], [4, 8], [3, 15]]; // experiments x vials per experiment
const HAZ = [1, 1.8, 0.6, 1.3];
export function datasetS(u, { theta, end, sizes }, k, S, perS) {
  const time = [], event = [], cluster = [], strata = [], X = Array.from({ length: k - 1 }, () => []);
  let g = 0;
  for (let s = 0; s < S; s++) {
    const off = Math.floor(u() * k);
    for (let v = 0; v < perS; v++, g++) {
      const fr = theta > 0 ? rgammaS(u, 1 / theta) * theta : 1, lv = (v + off) % k, m = sizes[0] + Math.floor(u() * (sizes[1] - sizes[0] + 1));
      for (let i = 0; i < m; i++) {
        const t = -Math.log(u()) * 30 / (fr * HAZ[s]);
        time.push(Math.ceil(Math.min(t, end))); event.push(t <= end ? 1 : 0); cluster.push(g); strata.push(s);
        for (let a = 0; a < k - 1; a++) X[a].push(+(lv === a + 1));
      }
    }
  }
  return { time, event, cluster, strata, x: Object.fromEntries(X.map((c, a) => ['x' + a, c])) };
}
function rgammaS(u, k) {
  if (k < 1) return rgammaS(u, k + 1) * Math.pow(u(), 1 / k);
  const d = k - 1 / 3, c = 1 / Math.sqrt(9 * d);
  for (;;) { let x, v; do { x = Math.sqrt(-2 * Math.log(u())) * Math.cos(2 * Math.PI * u()); v = 1 + c * x; } while (v <= 0); v = v * v * v; const w = u(); if (w < 1 - 0.0331 * x ** 4 || Math.log(w) < 0.5 * x * x + d * (1 - v + Math.log(v))) return d * v; }
}
export function cellS(sv, dist, M, setting, settings, k, S, perS, reps, seed, alpha = 0.05) {
  const u = rng(seed), out = { setting, k, strata: S, perStratum: perS, seed, reps, fits: 0 };
  for (const fam of ['control', 'pairs']) for (const r of ['maxt', 'bonferroni', 'refused', 'reject']) out[fam + '_' + r] = 0;
  for (let i = 0; i < reps; i++) {
    const f = sv.cox(datasetS(u, settings[setting], k, S, perS), { ties: 'efron' });
    if (!f.ok || !f.cluster || !f.cluster.small || !f.cluster.small.ok) continue;
    out.fits++;
    for (const fam of ['control', 'pairs']) {
      const m = sv.clusterMaxT(f, { family: fam, control: 0, level: 1 - alpha, intervals: false });
      if (!m.ok) { out[fam + '_refused']++; continue; }
      const t = m.rows.map((r) => Math.abs(r.t)), q = t.length, mx = m.method === 'max-t';
      out[fam + '_' + (mx ? 'maxt' : 'bonferroni')]++;
      if (mx ? reject(M, dist, Math.max(...t), m.corr, m.df, alpha) : m.rows.some((r, a) => dist.tTwoSided(t[a], r.df) < alpha / q)) out[fam + '_reject']++;
    }
  }
  for (const fam of ['control', 'pairs']) {
    const n = out.fits - out[fam + '_refused'], r = n ? out[fam + '_reject'] / n : null;
    out[fam + '_rate'] = r; out[fam + '_mcse'] = n ? Math.sqrt(r * (1 - r) / n) : null;
  }
  return out;
}
if (process.argv[1] === fileURLToPath(import.meta.url) && process.argv[2] === 'strata') {
  const { readFileSync, writeFileSync } = await import('node:fs'), { SETTINGS: ST } = await import('./fewcluster-sim.mjs');
  const reps = +(process.argv[3] || 2000), { sv, dist } = await engine(), M = await loadMaxT(), cells = [];
  let seed = 20261241;
  for (const setting of Object.keys(ST)) for (const k of [3, 4]) for (const [S, perS] of STRATA) { cells.push(cellS(sv, dist, M, setting, ST, k, S, perS, reps, seed++)); process.stderr.write(JSON.stringify(cells.at(-1)) + '\n'); }
  const file = new URL('maxt-sim.json', import.meta.url), J = JSON.parse(readFileSync(file, 'utf8'));
  J.strata = { made: 'node test/maxt-sim.mjs strata ' + reps, reps, alpha: 0.05, cells };
  writeFileSync(file, JSON.stringify(J, null, 1) + '\n');
}
