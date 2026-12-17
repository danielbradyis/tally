// Seeded null simulation of nbtwoway and nbthreeway (NOTES.md, "nbtwoway and nbthreeway: size at small samples").
// Not part of npm test. Run from tally/engine/results: node test/nbwrappers-size-sim.mjs '<cells as JSON>' <data sets> <seed>
// cell: { id, way: 2 | 3, n (units per cell), theta (null = Poisson) }; 2 levels a factor, rate 3, exposure uniform 0.5 to 3.
// Rejections at 0.05 of the numbers of the chi-squared route (kept under `unadjusted`): int = interaction LR on
// chi-squared, intF = LR on F(df, residual df), intQ = LR over max(1, Pearson ratio) on F, con / conF / conQ = any
// contrast with Holm P under 0.05 on the same three references, con1 = the first contrast unadjusted, qpInt = the
// quasi-Poisson interaction F. rejPois: the same among fits that fell back to Poisson. Results: nbwrappers-size-sim.json.
// MIT License, Copyright (c) 2026 Daniel Brady.
import { load as loadC } from '../counts.mjs';
import { load as loadT } from '../threefactor.mjs';
import { loadDist } from '../../lm/boost-dist.mjs';
export function rng(seed) { let a = seed >>> 0; const u = () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const norm = () => { let x, y, s; do { x = 2 * u() - 1; y = 2 * u() - 1; s = x * x + y * y; } while (s >= 1 || s === 0); return x * Math.sqrt(-2 * Math.log(s) / s); };
  const gamma = k => { if (k < 1) return gamma(k + 1) * Math.pow(u() || 1e-300, 1 / k); const d = k - 1 / 3, c = 1 / Math.sqrt(9 * d); for (;;) { let x, v; do { x = norm(); v = 1 + c * x; } while (v <= 0); v = v * v * v; const w = u(); if (w < 1 - 0.0331 * x * x * x * x || Math.log(w) < 0.5 * x * x + d * (1 - v + Math.log(v))) return d * v; } };
  const pois = mu => { if (mu > 500) return Math.max(0, Math.round(mu + Math.sqrt(mu) * norm())); let k = 0, p = Math.exp(-mu), s = p; const w = u(); while (w > s && k < 5000) { k++; p *= mu / k; s += p; } return k; };
  const nb = (mu, theta) => pois(theta === Infinity ? mu : mu * gamma(theta) / theta);
  return { u, norm, gamma, pois, nb };
}
const C = await loadC(), T = await loadT(), dist = await loadDist();
const cells = JSON.parse(process.argv[2]), reps = +process.argv[3], seed0 = +process.argv[4] || 1;
const holm = p => { const idx = p.map((_, i) => i).sort((a, b) => p[a] - p[b]); let run = 0; const out = []; idx.forEach((i, r) => { run = Math.max(run, Math.min(1, (p.length - r) * p[i])); out[i] = run; }); return out; };
for (const c of cells) {
  const r = rng(seed0 + 7919 * c.id), lv = c.levels || (c.way === 3 ? [2, 2, 2] : [2, 2]);
  const R = { ...c, ok: 0, pois: 0, refused: {}, rej: { int: 0, intF: 0, intQ: 0, con: 0, conF: 0, conQ: 0, con1: 0, con1Q: 0, qpInt: 0 }, rejPois: { int: 0, intF: 0, intQ: 0, con: 0, conF: 0, conQ: 0, con1: 0, con1Q: 0, qpInt: 0 } };
  for (let s = 0; s < reps; s++) {
    const d = { y: [], A: [], B: [], C: [], days: [] };
    for (let a = 0; a < lv[0]; a++) for (let b = 0; b < lv[1]; b++) for (let cc = 0; cc < (lv[2] || 1); cc++) for (let i = 0; i < c.n; i++) {
      const ex = 0.5 + 2.5 * r.u(); d.days.push(ex); d.A.push('a' + a); d.B.push('b' + b); d.C.push('c' + cc); d.y.push(r.nb(3 * ex, c.theta == null ? Infinity : c.theta)); }
    let o = c.way === 3 ? T.nbthreeway(d, { response: 'y', factor: 'A', by: ['B', 'C'], exposure: 'days', control: 'a0' }) : C.nbtwoway(d, { response: 'y', factor: 'A', by: 'B', exposure: 'days', control: 'a0' });
    if (!o.ok) { R.refused[o.reason] = (R.refused[o.reason] || 0) + 1; continue; }
    o = { ...o, ...o.unadjusted }; // the withheld numbers
    R.ok++; const P = o.model.family === 'poisson'; if (P) R.pois++;
    const it = o.interaction, dfr = o.model.dfResidual, con = o.effect.contrasts, hit = {};
    hit.int = it.p < 0.05; hit.intF = dist.fSf(it.value / it.df, it.df, dfr) < 0.05;
    const phi = Math.max(1, o.model.pearsonRatio ?? 1); hit.intQ = dist.fSf(it.value / it.df / phi, it.df, dfr) < 0.05;
    hit.conQ = holm(con.map(q => dist.fSf(q.value / phi, 1, dfr))).some(p => p < 0.05); hit.con1 = con[0].p < 0.05; hit.con1Q = dist.fSf(con[0].value / phi, 1, dfr) < 0.05;
    hit.con = con.some(q => q.pHolm < 0.05); hit.conF = holm(con.map(q => dist.fSf(q.value, 1, dfr))).some(p => p < 0.05);
    const sn = c.way === 3 ? o.sensitivityFamily : o.sensitivity; hit.qpInt = !!(sn && sn.result && sn.result.interaction.p < 0.05);
    for (const k in hit) if (hit[k]) { R.rej[k]++; if (P) R.rejPois[k]++; }
  }
  console.log(JSON.stringify(R));
}
