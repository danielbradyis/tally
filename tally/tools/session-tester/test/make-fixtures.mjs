// Writes test/fixtures/analyse-cases.json (the datasets and Tally's results) and test/fixtures/samples.json (large
// generator samples for SciPy). Then: python3 test/make_refs.py writes test/fixtures/refs.json. Run from tally/:
//   node tools/session-tester/test/make-fixtures.mjs && python3 tools/session-tester/test/make_refs.py
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { load, CASES } from './load.mjs';
const { C, D, A } = load(), out = resolve(import.meta.dirname, 'fixtures');
const cases = CASES.map(c => { const ch = C.choose(c.facts), d = D.make(c.spec); return { name: c.name, choice: { label: ch.label, id: ch.id, summary: ch.summary, start: ch.start, blocks: ch.blocks, sexWithin: ch.sexWithin }, f2: c.f2, sides: c.spec.sides, dataset: d, tally: A.run(d, c.spec.sides, ch, c.f2) }; });
writeFileSync(resolve(out, 'analyse-cases.json'), JSON.stringify({ made_by: 'test/make-fixtures.mjs', date: '2026-11-11', cases }, null, 1));
export const SAMPLES = [
  ['normal', { kind: 'number', sides: ['a'], effects: [0], sizes: [2000], typical: 10, sd: 2, digits: 6 }],
  ['count-negbin', { kind: 'count', sides: ['a'], effects: [0], sizes: [2000], typical: 8, sd: 4 }],
  ['count-poisson', { kind: 'count', sides: ['a'], effects: [0], sizes: [2000], typical: 6, sd: 2 }],
  ['time', { kind: 'time', sides: ['a'], effects: [0], sizes: [2000], typical: 10, followUp: 1e9, digits: 6 }],
];
const samples = SAMPLES.map(([name, spec], i) => { const d = D.make({ seed: 77 + i, ...spec }); const vi = d.columns.indexOf(spec.kind === 'time' ? 'time' : 'value'); return { name, spec, values: d.rows.map(r => r[vi]) }; });
writeFileSync(resolve(out, 'samples.json'), JSON.stringify({ made_by: 'test/make-fixtures.mjs', samples }));
console.log('wrote', cases.length, 'cases and', samples.length, 'samples');
