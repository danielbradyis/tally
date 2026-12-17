// Writes test/fixtures/family-cases.json: the follow-up comparisons with three or more sides and several main
// results (audit items 4 and 5, 11 November 2026), with Tally's results. Then make_family_refs.py writes the
// references. Run from tally/:
//   node tools/session-tester/test/make-family-fixtures.mjs && python3 -I tools/session-tester/test/make_family_refs.py
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { load, FAMILY } from './load.mjs';
const { C, D, A } = load(), out = resolve(import.meta.dirname, 'fixtures');
export const build = c => {
  const ch = C.choose(c.facts);
  if (c.type === 'follow') {
    const d = D.make(c.spec), r = A.run(d, c.spec.sides, ch, 'second');
    return { name: c.name, type: c.type, sides: c.spec.sides, choice: { id: ch.id, follow: ch.follow, summary: ch.summary, start: ch.start, blocks: ch.blocks, label: ch.label }, dataset: d, tally: r };
  }
  const d = D.makeSeveral(c.spec), r = A.runSeveral(d, c.spec.sides, ch.family, 'second');
  const items = ch.family.items.map(it => ({ j: it.j, role: it.role, label: it.label, choice: it.choice ? { id: it.choice.id, summary: it.choice.summary, start: it.choice.start } : null }));
  return { name: c.name, type: c.type, sides: c.spec.sides, rule: ch.family.rule, items, dataset: d, tally: r };
};
if (process.argv[1] === import.meta.filename) {
  const cases = FAMILY.map(build);
  writeFileSync(resolve(out, 'family-cases.json'), JSON.stringify({ made_by: 'test/make-family-fixtures.mjs', date: '2026-11-11', cases }, null, 1));
  console.log('wrote', cases.length, 'family cases');
}
