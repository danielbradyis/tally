// Walks the two o_cross session fixtures (B3: 'before' and 'matched') in a browser and stores, for each, the made-up
// dataset and the result lines the tester shows, for ocross.test.mjs. Run from tally/ after building the tester page:
//   node tools/session-tester/build.mjs && node tools/session-tester/test/make-ocross-fixtures.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve, join } from 'node:path';
const here = import.meta.dirname, dir = mkdtempSync(join(tmpdir(), 'ocross-'));
const walks = [['sports-before', '{"typical":25,"lowest":15,"highest":35,"smallest":2}'], ['sports-matched', '{"typical":40,"smallest":30}']];
const cases = {};
for (const [plan, numbers] of walks) {
  try { execFileSync('node', [resolve(here, 'walk.mjs'), 'sports', resolve(here, plan + '.json')], { env: { ...process.env, EXPECT_END: '1', FILES: dir, FILESTAG: plan, NUMBERS: numbers }, encoding: 'utf8' }); }
  catch (e) { /* the walk reports the known {lost_item} slot on r_other_excl and exits 1; the files are written before that */ }
  const c = JSON.parse(readFileSync(join(dir, `context-${plan}.json`), 'utf8'));
  cases[plan] = { choice: c.choice.id, sides: c.sides, numbers: c.numbers.used, notes: c.datasetNotes2, dataset: c.dataset, analysis: c.analysis.lines };
}
writeFileSync(resolve(here, 'fixtures', 'ocross-cases.json'), JSON.stringify({ made: 'make-ocross-fixtures.mjs', cases }, null, 1) + '\n');
console.log('wrote fixtures/ocross-cases.json:', Object.entries(cases).map(([k, v]) => k + ' ' + v.choice).join(', '));
