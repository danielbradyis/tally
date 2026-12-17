// Seeded size simulation for the robust (cluster) score test at beta = 0, the main test of results/survival.mjs when
// the Cox ladder reaches its score-test rung with a cluster column (pipeline/tally-v1/QUESTIONS.md, 19 November, "robust score test: small samples").
// Run: node test/sim_survival_score.mjs parametric 5000 > a.json; node test/sim_survival_score.mjs permutation 2000 2 > b.json;
// node test/sim_survival_score.mjs permutation 2000 3 > c.json; node test/sim_survival_score.mjs merge a.json b.json c.json
// > test/sim-survival-score.json. Synthetic data only, fixed seeds (one per part and number of groups).
// A fourth part, SIM_EXACT_MAX=1000 SIM_G=8 ... permutation 2000 3, enumerates the 560 arrangements of the 3-group G = 8 cells.
// The permutation part runs results/survival.mjs's own scorePermutation (the shipped code) with at most 500 arrangements
// enumerated and 199 seeded draws otherwise (a drawn permutation P (1 + b) / (B + 1) has size at most alpha for any B
// when the draws are random; one seeded draw set reused for every data set is exact only on average over draw sets, so
// a cell can sit off 0.05 by more than its Monte Carlo SE: see the fourth part; the shipped 9,999 draws shrink that); each candidate rejects when its P is at most 0.05.
// MIT, Copyright (c) 2026 Daniel Brady.
// Under the null: vials of about 10 flies, treatment given by vial, a shared gamma frailty per vial, exponential death
// times counted in whole days (tied), follow-up ended at day 40. The statistic T = U' D^-1 U (D the uncentred sum of the
// cluster score outer products, as coxph's rscore) comes from the engine (sv.scoreTest); each candidate reference is
// applied to the same T. Rejection rate at 0.05 with its Monte Carlo SE, sqrt(r (1 - r) / reps).
import { loadDist } from '../../lm/boost-dist.mjs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { readFileSync } from 'node:fs';
import { makeRng } from '../../ranks/core.mjs';
import { createSurvival } from '../../survival/survival.mjs';
import { createSurvival as createResults } from '../survival.mjs';
import { loadMaxT } from '../../survival/maxt.mjs';

const [PART = 'parametric', REPS_ARG, GROUPS_ARG] = process.argv.slice(2);
if (PART === 'merge') {
  const parts = process.argv.slice(3).map(f => JSON.parse(readFileSync(f, 'utf8')));
  process.stdout.write(JSON.stringify({ script: 'test/sim_survival_score.mjs', alpha: 0.05, parts }) + '\n');
  process.exit(0);
}
const REPS = Number(REPS_ARG) || 5000, GROUPS = GROUPS_ARG ? [Number(GROUPS_ARG)] : [2, 3], ALPHA = 0.05;
const SEED = 20261119 + (PART === 'permutation' ? 10 * GROUPS[0] : 0);
const dist = await loadDist();
const la = await loadLinalg(readFileSync(new URL('../../linalg/pkg/tally_linalg.wasm', import.meta.url)));
const sv = createSurvival({ la, dist }), V = createResults({ sv, dist, maxt: await loadMaxT() });
const rng = makeRng(SEED).uniform;
const u = () => { const v = rng(); return v > 0 ? v : 1e-300; };
const norm = () => Math.sqrt(-2 * Math.log(u())) * Math.cos(2 * Math.PI * rng());
// gamma(shape k, scale 1/k), mean 1 (Marsaglia and Tsang 2000; k < 1 by the u^(1/k) boost)
function gamma(k) {
  if (k < 1) return gamma(k + 1) * Math.pow(u(), 1 / k);
  const d = k - 1 / 3, c = 1 / Math.sqrt(9 * d);
  for (;;) { let x, v; do { x = norm(); v = 1 + c * x; } while (v <= 0); v = v * v * v; const w = u();
    if (Math.log(w) < 0.5 * x * x + d - d * v + d * Math.log(v)) return d * v; }
}
const draw = n => Math.floor(rng() * n);

// candidate references for the same statistic T (G clusters, p columns)
const REFS = PART === 'permutation' ? { permutation: null } : {
  chi2: (T, G, p) => dist.chi2Sf(T, p),                                         // current: unscaled chi-squared(p)
  chi2_scaled: (T, G, p) => dist.chi2Sf(T * (G - 1) / G, p),                    // variance x G/(G-1)
  f_g1: (T, G, p) => dist.fSf(T / p, p, G - 1),                                 // T / p on F(p, G-1)
  f_g1_scaled: (T, G, p) => dist.fSf(T * (G - 1) / G / p, p, G - 1),            // both
  hotelling: (T, G, p) => (T >= G ? 0 : dist.fSf((G - p) * T / (p * (G - T)), p, G - p)), // centred: Hotelling T^2 -> F(p, G-p)
};

function scenario({ G, groups, balance, frailty }) {
  const k = 1 / frailty, counts = Object.fromEntries(Object.keys(REFS).map(r => [r, 0]));
  let done = 0, failed = 0, events = 0, n = 0;
  // vials per group: balanced as even as possible; unbalanced: the first group gets about two thirds
  const per = [];
  if (balance === 'balanced') for (let j = 0; j < G; j++) per.push(j % groups);
  else { const a = Math.max(1, Math.round(G * (groups === 2 ? 1 / 3 : 1 / 5))); for (let j = 0; j < G; j++) per.push(j < (groups - 1) * a ? 1 + Math.floor(j / a) : 0); }
  for (let r = 0; r < REPS; r++) {
    const time = [], event = [], cluster = [], gr = [];
    for (let j = 0; j < G; j++) {
      const z = frailty > 0 ? gamma(k) : 1, m = balance === 'balanced' ? 10 : 6 + draw(9);   // unbalanced: 6 to 14 flies
      for (let i = 0; i < m; i++) {
        const t = Math.ceil(-Math.log(u()) / (z / 20));
        time.push(Math.min(t, 40)); event.push(t <= 40 ? 1 : 0); cluster.push('v' + j); gr.push(per[j]);
      }
    }
    const x = {}; for (let q = 1; q < groups; q++) x['g' + q] = gr.map(v => (v === q ? 1 : 0));
    const s = sv.scoreTest({ time, event, x, cluster }, { ties: 'efron' });
    if (!s.ok) { failed++; continue; }
    done++; n += time.length; events += event.reduce((a, b) => a + b, 0);
    if (PART === 'permutation') {
      const pm = V.scorePermutation({ time, ev: event, g: gr.map(String), order: Array.from({ length: groups }, (_, q) => String(q)), strata: null, cluster }, s.statistic, { exactMax: Number(process.env.SIM_EXACT_MAX) || 500, draws: 199 });
      if (pm.p <= ALPHA) counts.permutation++;
    } else for (const [id, f] of Object.entries(REFS)) if (f(s.statistic, G, groups - 1) < ALPHA) counts[id]++;
  }
  const size = Object.fromEntries(Object.entries(counts).map(([id, c]) => { const p = c / done; return [id, { rate: +p.toFixed(4), mcse: +Math.sqrt(p * (1 - p) / done).toFixed(4) }]; }));
  return { G, groups, balance, frailty, done, failed, meanN: +(n / done).toFixed(1), eventShare: +(events / n).toFixed(3), size };
}

const cells = [];
for (const groups of GROUPS) for (const frailty of [0.5, 0]) for (const balance of ['balanced', 'unbalanced'])
  for (const G of (process.env.SIM_G ? process.env.SIM_G.split(',').map(Number) : [5, 6, 8, 10, 15, 20])) cells.push(scenario({ G, groups, balance, frailty }));
process.stdout.write(JSON.stringify({ part: PART, seed: SEED, reps: REPS, groups: GROUPS, alpha: ALPHA, references: Object.keys(REFS), cells }) + '\n');
