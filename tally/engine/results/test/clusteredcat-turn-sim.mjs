// Seeded null simulation for clusteredcat (not part of `npm test`): node test/clusteredcat-turn-sim.mjs [runs] > test/clusteredcat-turn-sim.json
// Part 1, conditions in turn (`period`): type I error at 0.05 of the main P (CR2 t, Bell-McCaffrey df; smallest Holm P with
// several ratios) with few holders. No condition effect; a period effect; holder random effects (sd tau) on the logits.
// Part 2, the between-holder route as it was when clusteredcat-turn-sim.json was made (HC0 x G/(G - 1), t(G - 1), joint
// F(q, G - 1)), for comparison with the rule. That route is on the CR2 rule since clusteredcat-3, so a rerun gives the
// rule's numbers in part 2; its own simulation, with the old rule beside it, is test/clusteredcat-between-sim.mjs.
// Each cell: runs, share with a P, rejections among those (typeI) with its Monte Carlo SE.
import { load } from '../clusteredcat.mjs';
const C = await load(), N = Number(process.argv[2]) || 2000;
function rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const norm = r => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());
const ORD = { 2: [['A', 'B'], ['B', 'A']], 3: [['A', 'B', 'C'], ['B', 'C', 'A'], ['C', 'A', 'B']] }; // a Latin square for 3 (2+ holders in each order is the rule)
const draw = (r, eta) => { const mx = Math.max(...eta), w = eta.map(e => Math.exp(e - mx)), s = w.reduce((a, b) => a + b); let x = r() * s, j = 0; while (j < w.length - 1 && x > w[j]) { x -= w[j]; j++; } return 'k' + j; };
function gen(r, { G, m, J, K, tau, unequal, turn }) {
  const cat = [], cond = [], per = [], vial = [];
  for (let g = 0; g < G; g++) {
    const u = Array.from({ length: J }, (_, j) => (j ? tau * norm(r) : 0)), mg = unequal ? 3 + Math.floor(r() * 13) : m;
    const seq = turn ? ORD[K][g % ORD[K].length] : [ORD[K][0][g % K]];
    seq.forEach((c, t) => { for (let i = 0; i < mg; i++) { cat.push(draw(r, u.map((v, j) => (j ? v + 0.3 * (j - 1) + 0.5 * t * (j === 1 ? 1 : -0.5) : 0)))); cond.push(c); per.push('p' + t); vial.push('h' + g); } });
  }
  return { cat, cond, per, vial };
}
const cells = [];
for (const K of [2, 3]) for (const J of [2, 3]) for (const G of K === 2 ? [5, 6, 8, 12, 20] : [6, 7, 9, 12, 18]) for (const v of [{ m: 4, tau: 0 }, { m: 10, tau: 1 }, { m: 0, tau: 1, unequal: true }]) cells.push({ turn: true, K, J, G, ...v });
for (const K of [2, 3]) for (const J of [2, 3]) for (const G of [6, 8, 12, 20]) cells.push({ turn: false, K, J, G, m: 6, tau: 1 });
const out = [];
cells.forEach((sc, ci) => {
  const r = rng(20261119 + 7919 * ci);
  let fitted = 0, withP = 0, rej = 0, rejT = 0, refused = 0;
  for (let it = 0; it < N; it++) {
    const d = gen(r, sc), res = C.clusteredcat(d, { group: 'cond', holder: 'vial', outcome: 'cat', ...(sc.turn ? { period: 'per' } : {}) });
    if (!res.ok) { refused++; continue; }
    fitted++;
    if (!res.test) continue;
    withP++; if (res.test.p < 0.05) rej++;
    if (!sc.turn && res.effect.contrasts[0].p < 0.05) rejT++;
  }
  const p = rej / withP, row = { design: sc.turn ? 'in_turn' : 'between_holders', conditions: sc.K, categories: sc.J, holders: sc.G, unitsPerHolderPeriod: sc.unequal ? '3-15' : sc.m, tau: sc.tau,
    runs: N, refused, withP, typeI: withP ? +p.toFixed(4) : null, mcse: withP ? +Math.sqrt(p * (1 - p) / withP).toFixed(4) : null, ...(sc.turn ? {} : { typeIFirstRatioT: +(rejT / withP).toFixed(4) }) };
  out.push(row); console.error(JSON.stringify(row));
});
console.log(JSON.stringify({ made: 'clusteredcat-turn-sim.mjs', seed: 20261119, alpha: 0.05, cells: out }, null, 1));
