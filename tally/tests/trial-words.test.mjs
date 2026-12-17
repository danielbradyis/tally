// Job trial-words (28 Nov 2026). Daniel, 18 Nov 2026 (docs/STATE.md, item 8a; ledger L2-506): never "made-up
// data"; say "simulated data". The source of the old screens (app.js, data.js, wizard.js) and the example files
// hold neither "made up" nor "made-up", and the two lines about the silkworm example say "simulated" through tr().
// Run from tally/: node --test tests/trial-words.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const web = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'source', 'web');
const read = f => fs.readFileSync(path.join(web, f), 'utf8');
const MADE_UP = /made[- ]?up/i;
const examples = fs.readdirSync(path.join(web, 'examples')).map(f => path.join('examples', f));

test('the pattern catches the rejected wordings', () => {
  for (const t of ['Made-up data for learning.', 'are made up for learning', 'madeup']) assert.match(t, MADE_UP);
  assert.doesNotMatch('Simulated data for learning.', MADE_UP);
});

for (const f of ['app.js', 'data.js', 'wizard.js', 'test-chooser.js', 'lessons.json', ...examples]) {
  test(`${f} never says "made up" or "made-up"`, () => {
    const hits = read(f).split('\n').map((l, i) => [i + 1, l]).filter(([, l]) => MADE_UP.test(l)).map(([n, l]) => `${f}:${n} ${l.trim().slice(0, 120)}`);
    assert.deepEqual(hits, []);
  });
}

test('there is at least one example file, so the check above reads something', () => {
  assert.ok(examples.some(f => f.endsWith('silkworm.csv')));
});

test('app.js says "simulated" in the example message through tr(); About has no silkworm line', () => {
  const s = read('app.js');
  assert.ok(s.includes("say(tr('The silkworm example: 24 larvae weighed on four days. Simulated data for learning.'))"));
  assert.ok(!s.includes('The example silkworm data are simulated'));   /* Daniel, 2 Dec 2026: no silkworm for trial users */
});

test('the outlier lesson says the example data are "simulated for teaching"', () => {
  const texts = []; JSON.stringify(JSON.parse(read('lessons.json')), (k, v) => { if (typeof v === 'string') texts.push(v); return v; });
  assert.equal(texts.filter(t => t.includes("Tally's example data (simulated for teaching)")).length, 1);
  assert.equal(texts.filter(t => MADE_UP.test(t)).length, 0);
});
