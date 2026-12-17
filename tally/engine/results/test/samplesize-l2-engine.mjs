// Prints the engine's answer for every case of samplesize-l2-cases.mjs: node samplesize-l2-engine.mjs > samplesize-l2-engine.out.json
import { load } from '../index.mjs';
import { CASES } from './samplesize-l2-cases.mjs';
const A = await load(), out = {};
for (const [k, plan] of Object.entries(CASES)) {
  const r = await A.samplesize(plan);
  out[k] = { ok: r.ok, perGroup: r.perGroup, perGroupFinal: r.perGroupFinal, totalFinal: r.totalFinal, total: r.total, totalSubjects: r.totalSubjects, deff: r.deff, perGroupIndividual: r.perGroupIndividual, floorApplied: r.floorApplied, reason: r.reason };
}
console.log(JSON.stringify(out, null, 1));
