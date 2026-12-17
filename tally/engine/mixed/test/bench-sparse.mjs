// Timing table for NOTES.md: supernodal against dense on crossed and nested designs (one fit each, REML).
// Run: node test/bench-sparse.mjs [names...]   (names: c200 c1000 c1000s n50-20 n50-20-5; default all)
import { readFileSync } from 'node:fs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { createMixed } from '../mixed.mjs';
import { crossed, nested3 } from './sparse-data.mjs';

const here = p => new URL(p, import.meta.url);
const la = await loadLinalg(readFileSync(here('../../linalg/pkg/tally_linalg.wasm')));
const mixed = createMixed({ la, dist: await loadDist() });
const X = { response: 'y', terms: ['arm', 't'] };
const runs = {
  c200: ['crossed 200 x 200, 40,000 rows (random cells), intercepts', () => crossed(1, 200, 200, 40000), { ...X, random: [{ group: 'g' }, { group: 'h' }] }],
  c1000: ['crossed 1,000 x 50, 10,000 rows, intercepts', () => crossed(2, 1000, 50, 10000), { ...X, random: [{ group: 'g' }, { group: 'h' }] }],
  c1000s: ['crossed 1,000 x 50, 10,000 rows, slope on g', () => crossed(3, 1000, 50, 10000), { ...X, random: [{ group: 'g', slopes: ['t'] }, { group: 'h' }] }],
  'n50-20': ['nested 50 / 20, 5 rows per plot', () => nested3(4, 50, 20, 1, 5), { ...X, random: [{ group: 'b' }, { group: ['b', 'p'] }] }],
  'n50-20-5': ['nested 50 / 20 / 5, 2 rows per subplot', () => nested3(5, 50, 20, 5, 2), { ...X, random: [{ group: 'b' }, { group: ['b', 'p'] }, { group: ['b', 'p', 's'] }] }],
};
const names = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(runs);
for (const name of names) {
  const [label, gen, model] = runs[name], d = gen();
  const row = [label];
  for (const algebra of ['auto', 'supernodal', 'dense']) {
    const t0 = performance.now(), f = mixed.fit({ ...model, algebra }, d), s = (performance.now() - t0) / 1000;
    row.push(f.ok ? `${algebra === 'auto' ? f.size.algebra + ' ' : ''}${s.toFixed(2)} s (q ${f.size.q}, crit ${f.criterion.toFixed(6)}${f.size.factorEntries ? ', L ' + f.size.factorEntries : ''})` : `${f.reason} (${s.toFixed(2)} s)`);
    if (algebra === 'supernodal' && !f.ok) break;
  }
  console.log(row.join(' | '));
}
