// Node counts and times: the network search against the old search (ffh_old.mjs, default budget 5e7), on the
// tables of r_ffh.json. Run: node test/bench_ffh.mjs (about 1 min). Prints one line per table.
import { readFileSync } from 'node:fs';
import { load } from '../index.mjs';
import { ffhOld } from './ffh_old.mjs';
const R = await load();
const ref = JSON.parse(readFileSync(new URL('r_ffh.json', import.meta.url), 'utf8'));
console.log('id | shape | n | R s | new: nodes, pasts, ms | old: nodes, ms');
for (const c of ref.cases) {
  const t = c.table, n = t.flat().reduce((a, b) => a + b, 0);
  let t0 = Date.now(), nw;
  try { const o = R.fisherFreemanHalton(t, { method: 'exact' }); nw = `${o.nodes}, ${o.pasts}`; } catch (e) { nw = 'refused'; }
  const msNew = Date.now() - t0;
  t0 = Date.now(); const o = ffhOld(t); const msOld = Date.now() - t0;
  console.log(`${c.id} | ${t.length} x ${t[0].length} | ${n} | ${c.rSeconds} | ${nw}, ${msNew} | ${o.method === 'exact' ? o.nodes : 'over budget'}, ${msOld}`);
}
