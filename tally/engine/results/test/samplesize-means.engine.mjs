// Writes samplesize-means.engine.json: the engine's answer for every case, committed before the reference is run.
// Run: node samplesize-means.engine.mjs
import { writeFileSync } from 'node:fs';
import { loadPower } from '../../power/power.mjs';
import { createSizer } from '../samplesize-means.mjs';
import { CASES } from './samplesize-means.cases.mjs';
const S = createSizer(await loadPower(), null);
const out = {};
for (const c of CASES) {
  const r = S.size(c.plan);
  out[c.id] = r.ok ? { perGroup: r.perGroup, total: r.total, unit: r.unit, method: r.method, groupSizes: r.groupSizes, convention: r.convention && r.convention.what } : { reason: r.reason };
}
writeFileSync(new URL('./samplesize-means.engine.json', import.meta.url), JSON.stringify(out, null, 1) + '\n');
console.log(Object.keys(out).length, 'cases');
