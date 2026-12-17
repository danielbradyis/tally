// Timing of the block-diagonal path against the dense path (NOTES.md table). Not a test: run
//   node test/bench-block.mjs [levels...] [--dense-limit=500]
// Synthetic data from a fixed seed: 8 rows per level, two arms, a numeric covariate; random
// intercepts, and random intercepts and slopes (unstructured). Dense fits above --dense-limit levels are
// estimated: mean time per evaluation at the largest dense size run, times (q ratio)^3, times the
// number of evaluations the block fit used.
import { readFileSync } from 'node:fs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { createMixed } from '../mixed.mjs';
const here = p => new URL(p, import.meta.url);
const la = await loadLinalg(readFileSync(here('../../linalg/pkg/tally_linalg.wasm')));
const mixed = createMixed({ la, dist: await loadDist() });
const args = process.argv.slice(2), lim = Number((args.find(a => a.startsWith('--dense-limit=')) || '=500').split('=')[1]);
const levelsList = args.filter(a => !a.startsWith('--')).map(Number);
function data(nl, seed) {
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const norm = () => Math.sqrt(-2 * Math.log(rnd())) * Math.cos(2 * Math.PI * rnd());
  const d = { y: [], g: [], arm: [], t: [] };
  for (let l = 0; l < nl; l++) {
    const u0 = norm(), u1 = 0.3 * norm(), arm = l % 2 ? 'a' : 'b';
    for (let r = 0; r < 8; r++) { const t = r / 2; d.g.push('g' + l); d.arm.push(arm); d.t.push(t); d.y.push(2 + (arm === 'a') + 0.4 * t + u0 + u1 * t + 0.7 * norm()); }
  }
  return d;
}
const models = {
  intercepts: { response: 'y', terms: ['arm', 't'], random: [{ group: 'g' }] },
  slopes: { response: 'y', terms: ['arm', 't'], random: [{ group: 'g', slopes: ['t'] }] },
};
const perEval = {};
for (const nl of levelsList.length ? levelsList : [100, 500, 2000]) for (const [name, model] of Object.entries(models)) {
  const d = data(nl, 12345 + nl);
  const time = algebra => { const t0 = performance.now(), f = mixed.fit({ ...model, algebra }, d); return { f, ms: performance.now() - t0 }; };
  const b = time('block');
  let dense;
  if (nl <= lim) { const r = time('dense'); dense = r.ms.toFixed(0) + ' ms'; perEval[name] = { ms: r.ms / r.f.convergence.evaluations, q: r.f.size.q }; if (Math.abs(r.f.criterion - b.f.criterion) > 1e-8 * Math.abs(b.f.criterion)) dense += ' (criterion differs!)'; }
  else { // per evaluation at the largest measured size, scaled by (q ratio)^3, times this fit's evaluations
    const ref = perEval[name];
    dense = ref ? '~' + (ref.ms * (b.f.size.q / ref.q) ** 3 * b.f.convergence.evaluations / 1000).toFixed(0) + ' s (estimate)' : 'not run';
  }
  console.log(`${String(nl).padStart(5)} levels, ${name.padEnd(10)} n ${d.y.length}: block ${b.f.ok ? b.ms.toFixed(0) + ' ms (' + b.f.convergence.evaluations + ' evaluations)' : b.f.reason}, dense ${dense}`);
}
