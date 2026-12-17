// Writes the engine's answers for samplesize-other.cases.json to samplesize-other.engine.json. Run from tally/:
//   node engine/results/test/samplesize-other.engine.mjs
// The reference (samplesize-other.ref.py) is run only after this output is committed.
import { readFileSync, writeFileSync } from 'node:fs';
import { loadPower } from '../../power/power.mjs';
import { createSizer } from '../samplesize-other.mjs';
const cases = JSON.parse(readFileSync(new URL('./samplesize-other.cases.json', import.meta.url), 'utf8'));
const S = createSizer(await loadPower(), null);
const out = {};
for (const [name, plan] of Object.entries(cases)) { const r = S.size(plan); out[name] = { ok: r.ok, perGroup: r.perGroup, total: r.total, unit: r.unit, events: r.events, reason: r.reason }; }
writeFileSync(new URL('./samplesize-other.engine.json', import.meta.url), JSON.stringify(out, null, 1) + '\n');
