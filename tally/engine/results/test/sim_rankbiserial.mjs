// Seeded coverage grid for the intervals of row 6.5 (superiority.mjs rankBiserial and rankBiserialPaired).
// Run: node engine/results/test/sim_rankbiserial.mjs [reps = 2000]  -> writes test/sim-rankbiserial.json (about 2 minutes).
// Two groups: normal, log-normal and rounded (five-point ties) data, shifts and spread ratios, sizes 5 to 30; the true value
// from 400 000 pairs. Matched pairs: normal, skewed, half-unit ties, heavy tails (t, 2 df) and two mixtures, sizes 6 to 40;
// the true value from 400 000 pairs of differences (zero differences are redrawn: the estimate drops them).
// A method with no interval (estimate at -1 or 1) counts as covering only when the true value is that bound.
import { writeFileSync } from 'node:fs';
import { rankBiserial, rankBiserialPaired, PAIRED_METHODS } from '../superiority.mjs';
import { loadDist } from '../../lm/boost-dist.mjs';

const SEED = 20261128, REPS = +process.argv[2] || 2000, TRUE_N = 400000, dist = await loadDist();
let a = SEED >>> 0;
const U = () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };   // mulberry32
const norm = () => { let u = 0; while (u === 0) u = U(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * U()); };
const covers = (r, truth) => (r.ci ? r.ci[0] <= truth && truth <= r.ci[1] : Math.abs(truth - r.estimate) < 1e-12);
const rows = [];

const TWO = { normal: (sh, sd) => [norm, () => sh + sd * norm()], lognormal: (sh, sd) => [() => Math.exp(norm()), () => Math.exp(sh + sd * norm())],
  ties5: (sh, sd) => [() => Math.round(norm()), () => Math.round(sh + sd * norm())] };
const TWO_METHODS = ['newcombe_5_bm', 'cliff'];
for (const g of Object.keys(TWO)) for (const [sh, sd] of [[0, 1], [0.7, 1], [1.5, 1], [0, 3], [1.5, 3], [3, 1]]) for (const [ny, nx] of [[5, 5], [5, 15], [15, 5], [10, 10], [30, 10], [30, 30]]) {
  const [gx, gy] = TWO[g](sh, sd);
  let w = 0; for (let i = 0; i < TRUE_N; i++) { const y = gy(), x = gx(); w += y > x ? 1 : y === x ? 0.5 : 0; }
  const truth = 2 * w / TRUE_N - 1, hit = TWO_METHODS.map(() => 0), none = TWO_METHODS.map(() => 0);
  for (let r = 0; r < REPS; r++) {
    const y = Array.from({ length: ny }, gy), x = Array.from({ length: nx }, gx);
    TWO_METHODS.forEach((m, k) => { const res = rankBiserial(y, x, { method: m }, dist); if (covers(res, truth)) hit[k]++; if (!res.ci) none[k]++; });
  }
  TWO_METHODS.forEach((m, k) => rows.push(['two', `${g}_shift_${sh}_sd_${sd}`, ny, nx, m, +truth.toFixed(4), hit[k] / REPS, none[k]]));
}

const PAIRED = { normal: mu => mu + norm(), skew: mu => Math.exp(norm()) - 1.6 + mu, ties: mu => Math.round(2 * (mu + norm())) / 2,
  heavy: mu => mu + norm() / Math.sqrt((norm() ** 2 + norm() ** 2) / 2), mix: mu => mu + (U() < 0.8 ? 1 + 0.2 * norm() : -3 + 0.5 * norm()),
  mix2: mu => mu + (U() < 0.5 ? 0.3 * norm() : 4 * norm()) };
for (const g of Object.keys(PAIRED)) for (const mu of [0, 0.4, 0.8, 1.5]) for (const n of [6, 10, 20, 40]) {
  const gen = () => { let v = 0; while (v === 0) v = PAIRED[g](mu); return v; };
  let w = 0; for (let i = 0; i < TRUE_N; i++) { const s = gen() + gen(); w += s > 0 ? 1 : s === 0 ? 0.5 : 0; }
  const truth = 2 * w / TRUE_N - 1, hit = PAIRED_METHODS.map(() => 0), none = PAIRED_METHODS.map(() => 0);
  for (let r = 0; r < REPS; r++) {
    const d = Array.from({ length: n }, gen);
    PAIRED_METHODS.forEach((m, k) => { const res = rankBiserialPaired(d, { method: m }, dist); if (covers(res, truth)) hit[k]++; if (!res.ci) none[k]++; });
  }
  PAIRED_METHODS.forEach((m, k) => rows.push(['paired', `${g}_shift_${mu}`, n, null, m, +truth.toFixed(4), hit[k] / REPS, none[k]]));
}
writeFileSync(new URL('./sim-rankbiserial.json', import.meta.url), JSON.stringify({ seed: SEED, reps: REPS, trueValuePairs: TRUE_N, level: 0.95,
  columns: ['design', 'scenario', 'ny', 'nx', 'method', 'truth', 'coverage', 'noInterval'], rows }).replace(/\],\[/g, '],\n[') + '\n');
for (const [design, methods] of [['two', TWO_METHODS], ['paired', PAIRED_METHODS]]) for (const m of methods) {
  const c = rows.filter(r => r[0] === design && r[4] === m).map(r => r[6]);
  console.log(design, m, 'cells', c.length, 'min', Math.min(...c), 'mean', (c.reduce((s, v) => s + v, 0) / c.length).toFixed(4), 'below 0.93:', c.filter(v => v < 0.93).length, 'below 0.90:', c.filter(v => v < 0.9).length);
}
