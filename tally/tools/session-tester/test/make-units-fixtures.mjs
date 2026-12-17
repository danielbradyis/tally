// Writes test/fixtures/units-cases.json: the datasets of the litter, pool and whole-holder cases and Tally's lines.
// Then: python3 -I tools/session-tester/test/make_units_refs.py writes test/fixtures/units-refs.json. Run from tally/.
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { load } from './load.mjs';
import { UNITS } from './units-cases.mjs';
const { C, D, A } = load();
const cases = UNITS.map(c => { const ch = C.choose(c.facts); if (ch.summary && c.spec.holderCol) ch.unitCol = c.spec.holderCol; const d = D.make(c.spec); return { name: c.name, sides: c.spec.sides, choice: { label: ch.label, id: ch.id, summary: ch.summary, start: ch.start, sexWithin: ch.sexWithin, unitCol: ch.unitCol || null, blocks: ch.blocks }, dataset: d, tally: A.run(d, c.spec.sides, ch, 'second') }; });
writeFileSync(resolve(import.meta.dirname, 'fixtures', 'units-cases.json'), JSON.stringify({ made_by: 'test/make-units-fixtures.mjs', date: '2026-11-12', cases }, null, 1));
console.log('wrote', cases.length, 'unit cases');
