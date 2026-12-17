// Seeded null simulation for catslope (not part of `npm test`):
//   node test/catslope-sim.mjs [runs] > test/catslope-sim.json        (CATSLOPE_SHARD=i/k runs every k-th cell from i)
// Type I error at 0.05 of the main P (score-space CR2 by subject, t on the Bell-McCaffrey df; the smallest Holm P
// with several ratios) for the group x time coefficients, beside two rules it does not use, from the same fits: the
// joint HC0 Wald F(q, G - 1) (`wald`) and the first ratio's HC0 x G/(G - 1) t on G - 1 df. No group x time effect
// for a subject; the marginal (population-averaged) coefficient that is tested is then close to zero, not exactly zero,
// because the subject effects attenuate the group effect and the time trend unevenly (at most about 0.006 per unit
// of time in the 'slopes' cells, by a population fit in R: small beside the SEs, and it can only raise the rates below);
// a group effect (0.4 a group) and a time trend (0.5 over the study) on the first non-reference category; subject
// random effects (sd tau) on each logit. Readings at times 0..T-1. Variants: 'intercepts' (complete readings),
// 'slopes' (also a random time slope per subject and logit, sd 0.5 over the study), 'dropout' (each subject keeps
// its first ceil(T/2)..T readings at random, unrelated to the outcome), 'control_half' (3 groups: the control has
// as many subjects as the others together).
// Keep runs at 4,000 or fewer: the cells' random streams are 7919 seeds apart and would overlap beyond that.
// Each cell: runs, refused, share with a P, rejections among those with their Monte Carlo SE. A fit gets no P when a
// category was seen in fewer than 3 subjects of some group (`sparse_category`) or a df is below 3; `noP` counts the reasons.
import { load } from '../clusteredcat.mjs';
import { loadDist } from '../../lm/boost-dist.mjs';
const C = await load(), dist = await loadDist(), N = Number(process.argv[2]) || 2000;
const [shard, shards] = (process.env.CATSLOPE_SHARD || '0/1').split('/').map(Number);
function rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const norm = r => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());
const draw = (r, eta) => { const mx = Math.max(...eta), w = eta.map(e => Math.exp(e - mx)), s = w.reduce((a, b) => a + b); let x = r() * s, j = 0; while (j < w.length - 1 && x > w[j]) { x -= w[j]; j++; } return 'k' + j; };
function gen(r, { n, J, K, T, tau, slope, dropout, half }) {
  const cat = [], grp = [], day = [], id = [], sizes = Array.from({ length: K }, (_, a) => (half && a === 0 ? n * (K - 1) : n));
  let s = 0;
  sizes.forEach((ng, a) => { for (let i = 0; i < ng; i++, s++) {
    const u = Array.from({ length: J }, (_, j) => (j ? tau * norm(r) : 0)), v = Array.from({ length: J }, (_, j) => (j && slope ? slope * norm(r) : 0));
    const keep = dropout ? Math.ceil(T / 2) + Math.floor(r() * (T - Math.ceil(T / 2) + 1)) : T;
    for (let t = 0; t < keep; t++) {
      const x = t / (T - 1);
      cat.push(draw(r, u.map((b, j) => (j ? b + v[j] * x + 0.3 * (j - 1) + (j === 1 ? 0.4 * a + 0.5 * x : 0) : 0)))); grp.push('g' + a); day.push(t); id.push('s' + s);
    }
  } });
  return { cat, grp, day, id };
}
const cells = [];
for (const K of [2, 3]) for (const J of [3, 4]) for (const T of [3, 4, 6]) for (const n of [5, 8, 12, 20])
  for (const v of [{ variant: 'intercepts', tau: 1 }, { variant: 'slopes', tau: 1, slope: 0.5 }, { variant: 'dropout', tau: 1, dropout: true }, ...(K === 3 && T !== 4 ? [{ variant: 'control_half', tau: 1, half: true }] : [])]) cells.push({ K, J, T, n, ...v });
const SEED = 20261122;   // 20261121 was the run the sparse-category rule was chosen from (before the rule: 23 of 157 cells above 0.055, up to 0.097)
const RAW = process.env.CATSLOPE_RAW, raw = [];   // CATSLOPE_RAW=file: one line a fit (cell, main P, smallest df, smallest design df, fewest subjects with a category in a group, smallest group x category count, readings, smallest ratio P, design effect)
const out = [], se = (p, k) => (k ? +Math.sqrt(p * (1 - p) / k).toFixed(4) : null), rate = (k, m) => (m ? +(k / m).toFixed(4) : null);
cells.forEach((sc, ci) => {
  if (ci % shards !== shard) return;
  const r = rng(SEED + 7919 * ci);
  let fitted = 0, withP = 0, rej = 0, refused = 0, oldF = 0, oldT = 0, G = 0; const why = {}, noP = {};
  for (let it = 0; it < N; it++) {
    const res = C.catslope(gen(r, sc), { group: 'grp', time: 'day', subject: 'id', outcome: 'cat' });
    if (!res.ok) { refused++; why[res.reason] = (why[res.reason] || 0) + 1; continue; }
    fitted++; G = res.model.clusters;
    const c0 = res.effect.contrasts[0];
    if (res.wald.ok && res.wald.p < 0.05) oldF++;
    if (dist.tTwoSided(c0.logEstimate / c0.seHc0, G - 1) < 0.05) oldT++;
    if (RAW) raw.push([ci, +(res.test ? res.test.p : -1).toFixed(5), +Math.min(...res.effect.contrasts.map(c => c.df)).toFixed(2), +Math.min(...res.effect.contrasts.map(c => c.designDf)).toFixed(2), Math.min(...res.groups.flatMap(g => g.subjectsWith)), Math.min(...res.groups.flatMap(g => g.counts)), res.model.n, +Math.min(...res.effect.contrasts.map(c => c.p ?? -1)).toFixed(5), +res.checks[0].value.toFixed(3)].join(','));
    if (!res.test) { noP[res.testReason] = (noP[res.testReason] || 0) + 1; continue; }
    withP++; if (res.test.p < 0.05) rej++;
  }
  const row = { cell: ci, groups: sc.K, categories: sc.J, times: sc.T, subjectsPerGroup: sc.n, subjects: G, variant: sc.variant, tau: sc.tau,
    runs: N, refused, refusedWhy: why, fitted, noP, withP, typeI: rate(rej, withP), mcse: se(rej / withP, withP),
    notUsed: { jointF: rate(oldF, fitted), firstRatioT: rate(oldT, fitted) } };
  out.push(row); console.error(JSON.stringify(row));
});
if (RAW) (await import('node:fs')).writeFileSync(RAW, raw.join('\n') + '\n');
console.log(JSON.stringify({ made: 'catslope-sim.mjs', seed: SEED, alpha: 0.05, cells: out }, null, 1));
