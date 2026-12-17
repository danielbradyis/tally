// Tally engine, results: null and power simulation for `holders` with holder variances that differ between the groups.
// MIT, Copyright (c) 2026 Daniel Brady. Clean-room. Run from tally/engine/results:
//   node test/holders-hetero-sim.mjs null 4000 [filter]   > part.json     (filter: text in the cell tag, e.g. "G5x")
//   node test/holders-hetero-sim.mjs power 2000 [filter]
//   node test/holders-hetero-sim.mjs null 10000 "G5x2 e05 m4" stage2    (a null cell at or above 0.055 again, fresh stream)
//   node test/holders-hetero-sim.mjs join part1.json ...  > test/holders-hetero-sim.json
// Fault (cluster-audit): the Kenward-Roger t of the random-intercept model rejects about 0.07 with no true effect when
// the groups have G and 2G holders and the group with fewer holders has the larger holder variance (R pbkrtest agrees).
// Each data set gives three P values: `main` (holders as built: with holder counts that differ, the larger of the model
// P and the Welch P, so `main` is also the rate at which both reject; else the model), `model` (Kenward-Roger, the route
// before) and `welch` (Welch on holder means whatever the counts). `welchRoute`: data sets whose main result is Welch.
// Cells: G = 3, 5, 8, 20 holders in the first group, G or 2G in the second (and 4G at G = 3 and 5, null only); holder ICC equal (0.05, 0.3), `het` (0.3 in
// the first, smaller, group and 0.05 in the second) or `rev` (0.05 and 0.3); 4 units a holder, or `u` 3 to 15 at random.
// `cover` (power rows): share of main 95% intervals (the span of the model and Welch intervals) that hold the true
// difference; in null rows it is 1 - main, because the span leaves out 0 exactly when both P are below 0.05.
// Total variance 1 in both groups. Power: the second group shifted by 2.8 true standard errors of the difference of
// holder means (about 80% for a z test). One independent stream per cell and mode (sfc32, as cluster-audit.mjs).
import { readFileSync } from 'node:fs';
import { load } from '../index.mjs';
const ARG = process.argv.slice(2), MODE = ARG[0], SEED = 20261119, ALPHA = 0.05, LINE = 0.055;
if (MODE === 'join') {
  const cells = ARG.slice(1).flatMap(f => JSON.parse(readFileSync(f, 'utf8')));
  console.log(JSON.stringify({ made: 'holders-hetero-sim.mjs', seed: SEED, alpha: ALPHA, line: LINE, p: { main: 'holders as built (holder counts differ: the larger of the model and Welch P)', model: 'Kenward-Roger on the random-intercept model (the route before)', welch: 'Welch t on holder means, any counts' }, cells }, null, 1));
  process.exit(0);
}
const A = await load(), N = Number(ARG[1]) || 1000, FILTER = ARG[2] || '', STAGE = ARG[3] || '';   // a stage label gives a fresh stream (rerun of a cell at or above the line)
function rng(key) {
  let h = 1779033703 ^ key.length;
  for (let i = 0; i < key.length; i++) { h = Math.imul(h ^ key.charCodeAt(i), 3432918353); h = h << 13 | h >>> 19; }
  const next = () => { h = Math.imul(h ^ h >>> 16, 2246822507); h = Math.imul(h ^ h >>> 13, 3266489909); return (h ^= h >>> 16) >>> 0; };
  let a = next(), b = next(), c = next(), d = next();
  const r = () => { a |= 0; b |= 0; c |= 0; d |= 0; const t = (a + b | 0) + d | 0; d = d + 1 | 0; a = b ^ b >>> 9; b = c + (c << 3) | 0; c = c << 21 | c >>> 11; c = c + t | 0; return (t >>> 0) / 4294967296; };
  for (let i = 0; i < 20; i++) r();
  return r;
}
const norm = r => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());
const mean = a => a.reduce((s, v) => s + v, 0) / a.length;
const icc = (v, j) => (v === 'e05' ? 0.05 : v === 'e30' ? 0.3 : (v === 'het') === (j === 0) ? 0.3 : 0.05);
const cells = [];
for (const G of [3, 5, 8, 20]) for (const ratio of [1, 2]) for (const v of ['e05', 'e30', 'het', 'rev']) cells.push({ G, ratio, v, m: 4 });
for (const G of [3, 5, 8, 20]) for (const v of ['e30', 'het']) cells.push({ G, ratio: 2, v, m: 'u' });
for (const G of [3, 5]) for (const v of ['e30', 'het']) cells.push({ G, ratio: 4, v, m: 4 });
for (const G of [2, 4]) for (const v of ['e30', 'het']) cells.push({ G, ratio: 4, v, m: 4 });
for (const v of ['e30', 'het']) cells.push({ G: 4, ratio: 2, v, m: 4 });   // a small group against a much larger one (after the statistical check)
for (const G of [3, 5, 8, 20]) cells.push({ G, ratio: 1, v: 'het', m: 'u' });   // equal counts, unequal variance, unequal holder sizes: stays on the model (after the statistical check)
const out = [];
for (const sc of cells) {
  if (MODE === 'power' && sc.ratio !== 2) continue;   // the route only changes cells with unequal holder counts
  const tag = `G${sc.G}x${sc.ratio} ${sc.v} m${sc.m}`; if (FILTER && !tag.includes(FILTER)) continue;
  const r = rng([SEED, 'holders-hetero', MODE, tag, ...(STAGE ? [STAGE] : [])].join('|')), mBar = sc.m === 'u' ? 9 : sc.m;
  const vj = j => icc(sc.v, j) + (1 - icc(sc.v, j)) / mBar;
  const shift = MODE === 'power' ? 2.8 * Math.sqrt(vj(0) / sc.G + vj(1) / (sc.ratio * sc.G)) : 0;
  const rej = { main: 0, model: 0, welch: 0, cover: 0 }; let n = 0, refused = 0, welchRoute = 0;
  for (let it = 0; it < N; it++) {
    const y = [], g = [], h = [], hm = [[], []];
    for (let j = 0; j < 2; j++) for (let k = 0; k < (j ? sc.ratio * sc.G : sc.G); k++) {
      const x = icc(sc.v, j), z = norm(r), nn = sc.m === 'u' ? 3 + Math.floor(r() * 13) : sc.m, vals = [];
      for (let i = 0; i < nn; i++) { const val = j * shift + Math.sqrt(x) * z + Math.sqrt(1 - x) * norm(r); vals.push(val); y.push(val); g.push('g' + j); h.push('h' + j + '_' + k); }
      hm[j].push(mean(vals));
    }
    const res = A.holders({ y, g, h }, { response: 'y', group: 'g', holder: 'h' });
    const w = A.welch(hm.map((values, j) => ({ name: 'g' + j, values })), {});
    if (!res.ok || !w.ok || !Number.isFinite(res.test.p)) { refused++; continue; }
    const model = res.equalVariance ? res.equalVariance.test.p : res.test.p;
    if (res.model.route === 'welch_on_holder_means') welchRoute++;
    n++; if (res.effect.ci[0] <= shift && shift <= res.effect.ci[1]) rej.cover++; if (res.test.p < ALPHA) rej.main++; if (model < ALPHA) rej.model++; if (w.test.p < ALPHA) rej.welch++;
  }
  const f = k => +(rej[k] / n).toFixed(4);
  const row = { mode: MODE, ...(STAGE ? { stage: STAGE } : {}), holders: [sc.G, sc.ratio * sc.G], icc: [icc(sc.v, 0), icc(sc.v, 1)], unitsPerHolder: sc.m === 'u' ? '3-15' : sc.m, ...(MODE === 'power' ? { shift: +shift.toFixed(4) } : {}),
    n, refused, welchRoute, main: f('main'), model: f('model'), welch: f('welch'), ...(MODE === 'power' ? { cover: f('cover') } : {}), mcse: +Math.sqrt(Math.max(f('main'), 0.0001) * (1 - f('main')) / n).toFixed(4) };
  out.push(row); console.error(JSON.stringify(row));
}
console.log(JSON.stringify(out));
