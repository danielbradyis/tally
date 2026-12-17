// Seeded simulation for cluster.small with strata (QUESTIONS.md 19 November 2026, "stratified CR2: risk-set centring").
// Holders (vials) of flies nested in 2 experiments (strata), a k-level treatment per holder, baseline hazard x 1 and
// x 1.8 by experiment. 'old' = cox(..., { centring: 'never' }) (the rule before: liberal, most with strata), 'new' = the rule
// (the risk-set centring term in the CR2 adjustment and its df). Per cell: rejection at 0.05 of the first contrast
// (level 1 against the reference) under each, the Bonferroni family-wise rejection over the k - 1 contrasts against
// the reference (new), and the cover of the 95% interval of the first contrast (new). Null cells: all hazard ratios 1.
// 'hr2' cells: level 1 has hazard ratio 2 (no frailty, so 2 is also the ratio the Cox model estimates).
// Designs: 'balanced' = each group's holders split evenly between the experiments, 10 flies a holder;
// 'imbalanced' = shares of a group's holders in experiment 1 of 0.7, 0.4, 0.6, 0.3 by group, 6 to 14 flies a holder;
// 'none' = no strata (one experiment), 6 to 14 flies a holder.
// Settings: frailty variance theta (gamma; 'lognormal': a log-normal holder effect instead), follow-up end (40: about 25% censored; 12: about 67%).
// 'crossover' cells (results/survival3.mjs crossovertime with holders): 2 conditions in 2 periods, strata = subject,
// cluster = holder, each holder one order, 5 subjects a holder; holder-by-period log-normal effect (sd), period effect
// 1.3; the centring term is 0 there (each stratum lies in one holder), so old = new.
// Run by hand: node test/stratcr2-sim.mjs [reps] [part of 4, 0-3] [third of that part, 0-2, or x] [from cell index] > part.json; node test/stratcr2-sim.mjs merge <parts>
// stratcr2.test.mjs re-runs cells from their stored seeds and checks the stored table.
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { engine } from './fewcluster-sim.mjs';

export const SETTINGS = { frailty: { theta: 0.5, end: 40 }, frailtyCensored: { theta: 0.5, end: 12 }, censored: { theta: 0, end: 12 } };
export const HR2 = { light: { theta: 0, end: 40 }, censored: { theta: 0, end: 12 } };
export const KS = [2, 4], HS = [3, 5, 8, 20], SHARE = [0.7, 0.4, 0.6, 0.3], HAZ = [1, 1.8];
const rng = (seed) => { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
const rnorm = (u) => Math.sqrt(-2 * Math.log(1 - u())) * Math.cos(2 * Math.PI * u());
function rgamma(u, k) {
  if (k < 1) return rgamma(u, k + 1) * Math.pow(u(), 1 / k);
  const d = k - 1 / 3, c = 1 / Math.sqrt(9 * d);
  for (;;) { let x, v; do { x = rnorm(u); v = 1 + c * x; } while (v <= 0); v = v * v * v; const w = u(); if (w < 1 - 0.0331 * x ** 4 || Math.log(w) < 0.5 * x * x + d * (1 - v + Math.log(v))) return d * v; }
}
export function dataset(u, { theta, end, lnsd = 0 }, k, h, design, hr = 1) {
  const time = [], event = [], cluster = [], strata = [], X = Array.from({ length: k - 1 }, () => []);
  let g = 0;
  for (let lv = 0; lv < k; lv++) {
    const in0 = design === 'none' ? h : design === 'balanced' ? Math.floor(h / 2) + (h % 2 && lv % 2 === 0 ? 1 : 0) : Math.min(h - 1, Math.max(1, Math.round(SHARE[lv] * h)));
    for (let v = 0; v < h; v++, g++) {
      const s = v < in0 ? 0 : 1, fr = theta > 0 ? rgamma(u, 1 / theta) * theta : lnsd > 0 ? Math.exp(lnsd * rnorm(u)) : 1, m = design === 'balanced' ? 10 : 6 + Math.floor(u() * 9);
      for (let i = 0; i < m; i++) {
        const t = -Math.log(1 - u()) * 30 / (fr * HAZ[s] * (lv === 1 ? hr : 1));
        time.push(Math.ceil(Math.min(t, end))); event.push(t <= end ? 1 : 0); cluster.push(g); strata.push(s);
        for (let a = 0; a < k - 1; a++) X[a].push(+(lv === a + 1));
      }
    }
  }
  return { time, event, cluster, ...(design === 'none' ? {} : { strata }), x: Object.fromEntries(X.map((c, a) => ['x' + a, c])) };
}
// 2 x 2 interaction (results/survival.mjs coxinteraction): v holders a cell, columns within, treatment and their
// product (the tested coefficient). sizes 'equal' 10 flies; 'range' 6 to 14; 'veryUnequal' every 4th holder of a cell
// 25, the rest 6 (sizeRatio 0.54 to 0.69: refused by the size guard); 'big13' the same with 13 (sizeRatio 0.72 at 3
// and 0.75 at 5 holders a cell, just inside the guard; 0.68 at 4: refused); 'strata' = 2 experiments, holders of a cell alternating.
export function interaction(u, { theta, end }, v, sizes) {
  const time = [], event = [], cluster = [], strata = [], w = [], t = [], wt = [];
  for (let g = 0; g < 4 * v; g++) {
    const cellOf = g % 4, fr = theta > 0 ? rgamma(u, 1 / theta) * theta : 1, s = sizes === 'strata' ? (g >> 2) % 2 : 0;
    const m = sizes === 'range' ? 6 + Math.floor(u() * 9) : sizes === 'veryUnequal' ? ((g >> 2) % 4 === 0 ? 25 : 6) : sizes === 'big13' ? ((g >> 2) % 4 === 0 ? 13 : 6) : 10;
    for (let i = 0; i < m; i++) {
      const x = -Math.log(1 - u()) * 30 / (fr * HAZ[s]);
      time.push(Math.ceil(Math.min(x, end))); event.push(x <= end ? 1 : 0); cluster.push(g); strata.push(s); w.push(cellOf & 1); t.push(cellOf >> 1); wt.push((cellOf & 1) * (cellOf >> 1));
    }
  }
  return { time, event, cluster, ...(sizes === 'strata' ? { strata } : {}), x: { within: w, treatment: t, interaction: wt } };
}
export function crossover(u, { sd, end }, h) {
  const time = [], event = [], cluster = [], strata = [], cond = [], per = [];
  for (let g = 0; g < 2 * h; g++) {
    const order = g < h ? 0 : 1, eff = [Math.exp(sd * rnorm(u)), Math.exp(sd * rnorm(u))];
    for (let j = 0; j < 5; j++) {
      const fr = -Math.log(1 - u());
      for (let p = 0; p < 2; p++) {
        const t = -Math.log(1 - u()) * 20 / (fr * eff[p] * (p ? 1.3 : 1) + 1e-12);
        time.push(Math.ceil(Math.min(t, end))); event.push(t <= end ? 1 : 0); cluster.push(g); strata.push(g * 5 + j); cond.push(+(p !== order)); per.push(p);
      }
    }
  }
  return { time, event, cluster, strata, x: { cond, per } };
}
const rate = (r, n) => (n ? +(r / n).toFixed(4) : null), mcse = (r, n) => (n ? +Math.sqrt((r / n) * (1 - r / n) / n).toFixed(4) : null);
export function cell(sv, dist, spec, reps) {
  const u = rng(spec.seed), k = spec.k, c = { ...spec, reps, fits: 0, refused: 0, tests: 0, oldReject: 0, newReject: 0, modelReject: 0, cover: 0, family: 0, familyTests: 0 };
  let df = 0; const truth = Math.log(spec.hr || 1);
  for (let r = 0; r < reps; r++) {
    const d = spec.kind === 'crossover' ? crossover(u, spec.setting, spec.h) : spec.kind === 'interaction' ? interaction(u, spec.setting, spec.h, spec.design) : dataset(u, spec.setting, k, spec.h, spec.design, spec.hr || 1);
    const a = spec.kind === 'interaction' ? 2 : 0; // the tested coefficient
    const f = sv.cox(d, { ties: 'efron' });
    if (!f.ok || !f.cluster.small.ok) { c.refused++; continue; }
    c.fits++; const s = f.cluster.small;
    if (s.p[a] == null) { c.refused++; continue; }
    c.tests++; df += s.df[a];
    if (s.p[a] < 0.05) c.newReject++; if (f.p[a] < 0.05) c.modelReject++;
    if (Math.log(s.lower[a]) <= truth && truth <= Math.log(s.upper[a])) c.cover++;
    if (spec.kind !== 'crossover') { const o = sv.cox(d, { ties: 'efron', centring: 'never' }).cluster.small; if (o.p[a] != null && o.p[a] < 0.05) c.oldReject++; }
    if (spec.kind !== 'interaction' && k > 2 && s.p.every((v) => v != null)) { c.familyTests++; if (s.p.some((v) => v < 0.05 / (k - 1))) c.family++; }
  }
  const n = c.tests;
  return { ...c, old: spec.kind === 'crossover' ? null : rate(c.oldReject, n), new: rate(c.newReject, n), mcse: mcse(c.newReject, n), model: rate(c.modelReject, n), coverage: rate(c.cover, n),
    familywise: rate(c.family, c.familyTests), dfMean: n ? +(df / n).toFixed(2) : null };
}
export function specs() {
  const out = []; let seed = 20261301;
  for (const [name, setting] of Object.entries(SETTINGS)) for (const design of ['balanced', 'imbalanced']) for (const k of KS) for (const h of HS) out.push({ kind: 'null', name, setting, design, k, h, seed: seed++ });
  for (const [name, setting] of Object.entries(HR2)) for (const k of KS) for (const h of HS) out.push({ kind: 'hr2', name, setting, design: 'imbalanced', k, h, hr: 2, seed: seed++ });
  for (const sd of [0, 0.5]) for (const end of [60, 15]) for (const h of HS) out.push({ kind: 'crossover', name: 'sd' + sd + (end === 15 ? 'censored' : ''), setting: { sd, end }, k: 2, h, seed: seed++ });
  // no strata (one experiment, 6 to 14 flies a holder): the term applies to every clustered fit
  for (const [name, setting] of Object.entries(SETTINGS)) for (const k of KS) for (const h of HS) out.push({ kind: 'null', name, setting, design: 'none', k, h, seed: seed++ });
  for (const [name, setting] of [['frailty', SETTINGS.frailty], ['censored', SETTINGS.censored]]) for (const design of ['equal', 'range', 'veryUnequal', 'strata']) for (const h of [3, 4, 5]) out.push({ kind: 'interaction', name, setting, design, k: 2, h, seed: seed++ });
  for (const [name, setting] of [['frailty', SETTINGS.frailty], ['frailtyCensored', SETTINGS.frailtyCensored]]) for (const h of [3, 4, 5]) out.push({ kind: 'interaction', name, setting, design: 'big13', k: 2, h, seed: seed++ });
  // log-normal holder effect (SD 0.6 on the log hazard), no strata, 2 groups, 3 and 5 holders a group (the cells of the cluster audit)
  for (const end of [40, 12]) for (const h of [3, 5]) out.push({ kind: 'null', name: 'lognormal' + (end === 12 ? 'Censored' : ''), setting: { theta: 0, lnsd: 0.6, end }, design: 'none', k: 2, h, seed: seed++ });
  return out;
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  if (process.argv[2] === 'merge') {
    const parts = process.argv.slice(3).map((f) => JSON.parse(readFileSync(f, 'utf8'))), cells = [...new Map(parts.flatMap((p) => p.cells).map((c) => [c.seed, c])).values()].sort((a, b) => a.seed - b.seed); // a cell run twice is the same cell
    process.stdout.write(JSON.stringify({ made: 'node test/stratcr2-sim.mjs ' + parts[0].reps + ' (in parts, merged)', reps: parts[0].reps, alpha: 0.05, cells }, null, 1) + '\n');
  } else {
    const reps = +process.argv[2] || 4000, part = process.argv[3] == null || process.argv[3] === 'x' ? null : +process.argv[3], { sv, dist } = await engine(), cells = [];
    const sub = process.argv[4] == null || process.argv[4] === 'x' ? null : +process.argv[4]; // a part split again in 3 (the 20-holder cells are the slow ones)
    const from = +(process.argv[5] || 0); // cells from this index only (cells added later)
    specs().forEach((spec, i) => { if (i < from || (part != null && (i % 4 !== part || (sub != null && (i >> 2) % 3 !== sub)))) return; cells.push(cell(sv, dist, spec, reps)); process.stderr.write(JSON.stringify(cells.at(-1)) + '\n'); });
    process.stdout.write(JSON.stringify({ reps, cells }) + '\n');
  }
}
