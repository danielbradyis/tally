// Writes test/fixtures/tied-cases.json: the datasets of the tied-to-one-side cases and Tally's lines for each.
// Then: python3 -I tools/session-tester/test/make_tied_refs.py writes test/fixtures/tied-refs.json. Run from tally/.
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { load } from './load.mjs';
import { TIED, dataset } from './tied-cases.mjs';
const { C, D, A } = load();
const cases = TIED.map(c => { const ch = C.choose(c.facts), d = dataset(D, c); return { name: c.name, sides: c.spec.sides, choice: { label: ch.label, id: ch.id, describe: !!ch.describe, summary: ch.summary, start: ch.start, unitCol: ch.unitCol || null, blocks: ch.blocks }, dataset: d, tally: A.run(d, c.spec.sides, ch, 'second') }; });
writeFileSync(resolve(import.meta.dirname, 'fixtures', 'tied-cases.json'), JSON.stringify({ made_by: 'test/make-tied-fixtures.mjs', date: '2026-11-12', cases }, null, 1));
console.log('wrote', cases.length, 'tied cases');
