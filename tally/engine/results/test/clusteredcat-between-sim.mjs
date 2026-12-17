// Seeded null simulation for clusteredcat, groups between holders (not part of `npm test`):
//   node test/clusteredcat-between-sim.mjs [runs] > test/clusteredcat-between-sim.json
// Type I error at 0.05 of the main P on the project's rule (score-space CR2 by holder, t on the Bell-McCaffrey df; the
// smallest Holm P with several ratios), beside the rule it replaced, computed from the same fits: the joint HC0 Wald
// F(q, G - 1) (`wald`) and the first ratio's HC0 x G/(G - 1) t on G - 1 df. No group effect; holder random effects
// (sd tau) on the logits. Holders go to groups in turn ('balanced') or the control takes half of them ('control_half').
// Each cell: runs, refused, share with a P, rejections among those with their Monte Carlo SE.
import { load } from '../clusteredcat.mjs';
import { loadDist } from '../../lm/boost-dist.mjs';
const C = await load(), dist = await loadDist(), N = Number(process.argv[2]) || 2000;
function rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const norm = r => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());
const draw = (r, eta) => { const mx = Math.max(...eta), w = eta.map(e => Math.exp(e - mx)), s = w.reduce((a, b) => a + b); let x = r() * s, j = 0; while (j < w.length - 1 && x > w[j]) { x -= w[j]; j++; } return 'k' + j; };
function gen(r, { G, m, J, K, tau, unequal, half }) {
  const cat = [], grp = [], vial = [];
  for (let g = 0; g < G; g++) {
    const u = Array.from({ length: J }, (_, j) => (j ? tau * norm(r) : 0)), mg = unequal ? 3 + Math.floor(r() * 13) : m;
    const a = half ? (g < Math.ceil(G / 2) ? 0 : 1 + (g % (K - 1))) : g % K;
    for (let i = 0; i < mg; i++) { cat.push(draw(r, u.map((v, j) => (j ? v + 0.3 * (j - 1) : 0)))); grp.push('g' + a); vial.push('h' + g); }
  }
  return { cat, grp, vial };
}
const cells = [];
for (const K of [2, 3]) for (const J of [2, 3, 4]) for (const G of K === 2 ? [5, 6, 8, 12, 20] : [6, 9, 12, 15, 20])
  for (const v of [{ m: 6, tau: 1 }, { m: 4, tau: 0 }, { m: 0, tau: 1, unequal: true }, ...(K === 3 ? [{ m: 0, tau: 1, unequal: true, half: true }] : [])]) cells.push({ K, J, G, ...v });
const out = [], se = (p, n) => (n ? +Math.sqrt(p * (1 - p) / n).toFixed(4) : null), rate = (k, n) => (n ? +(k / n).toFixed(4) : null);
cells.forEach((sc, ci) => {
  const r = rng(20261120 + 7919 * ci);
  let fitted = 0, withP = 0, rej = 0, refused = 0, oldF = 0, oldT = 0;
  for (let it = 0; it < N; it++) {
    const res = C.clusteredcat(gen(r, sc), { group: 'grp', holder: 'vial', outcome: 'cat' });
    if (!res.ok) { refused++; continue; }
    fitted++;
    const c0 = res.effect.contrasts[0];
    if (res.wald.ok && res.wald.p < 0.05) oldF++;
    if (dist.tTwoSided(c0.logEstimate / c0.seHc0, sc.G - 1) < 0.05) oldT++;
    if (!res.test) continue;
    withP++; if (res.test.p < 0.05) rej++;
  }
  const row = { design: 'between_holders', groups: sc.K, categories: sc.J, holders: sc.G, allocation: sc.half ? 'control_half' : 'balanced', unitsPerHolder: sc.unequal ? '3-15' : sc.m, tau: sc.tau,
    runs: N, refused, fitted, withP, typeI: rate(rej, withP), mcse: se(rej / withP, withP),
    before: { jointF: rate(oldF, fitted), jointFMcse: se(oldF / fitted, fitted), firstRatioT: rate(oldT, fitted), firstRatioTMcse: se(oldT / fitted, fitted) } };
  out.push(row); console.error(JSON.stringify(row));
});
console.log(JSON.stringify({ made: 'clusteredcat-between-sim.mjs', seed: 20261120, alpha: 0.05, cells: out }, null, 1));
