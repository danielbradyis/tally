// Prints the engine's answer for novice-cases.mjs: node novice-engine.mjs > novice-engine.out.json (run from engine/planning/test)
import { load } from '../../results/index.mjs';
import { CASES } from './novice-cases.mjs';
const A = await load(), out = {};
for (const [k, o] of Object.entries(CASES)) {
  const r = await A.plannovice(o);
  if (!r.ok) { out[k] = { ok: false, why: r.why }; continue; }
  if (o.op === 'convention') out[k] = { n: r.table.map((x) => x.n), values: r.table.map((x) => x.value), marked: r.planning.value, extra: r.table.map((x) => x.p2 ?? x.treatedDead ?? x.rate2 ?? x.shareExplained ?? null) };
  else if (o.op === 'detectableAt') out[k] = { detectable: r.detectable };
  else if (o.op === 'holderReturn') out[k] = { holders: r.rows.map((x) => x.holders), subjects: r.rows.map((x) => x.subjects) };
  else out[k] = { n: r.table.map((x) => x.n), sd: r.table.map((x) => x.sd ?? x.sdDiff ?? null) };
}
console.log(JSON.stringify(out));
