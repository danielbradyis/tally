// Writes test/fixtures/strata-cases.json: job N's datasets and Tally's lines for each.
// Then: python3 -I tools/session-tester/test/make_strata_refs.py writes test/fixtures/strata-refs.json. Run from tally/.
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { load } from './load.mjs';
import { STRATA } from './strata-cases.mjs';
const { C, D, A } = load();
const cases = STRATA.map(c => { const ch = C.choose(c.facts), d = D.make(c.spec); return { name: c.name, sides: c.spec.sides, choice: { label: ch.label, id: ch.id, summary: ch.summary || null, blocks: ch.blocks, sexWithin: !!ch.sexWithin }, dataset: d, tally: A.run(d, c.spec.sides, ch, 'second') }; });
writeFileSync(resolve(import.meta.dirname, 'fixtures', 'strata-cases.json'), JSON.stringify({ made_by: 'test/make-strata-fixtures.mjs', date: '2026-11-12', cases }, null, 1));
console.log('wrote', cases.length, 'cases');
for (const c of cases) console.log(c.name.padEnd(26), c.choice.label.padEnd(36), c.tally.ok ? 'p=' + c.tally.lines.find(l => l[0] === 'p')[1].toPrecision(4) : c.tally.message);
