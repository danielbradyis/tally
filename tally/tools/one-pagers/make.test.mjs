// Every one-pager's numbers equal a fresh run of Tally's engine on its stored real data, and its figure file exists and is the one the
// script makes now. Run in tally/: node --test tools/one-pagers/make.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { SPECS } from './specs.mjs';
import { buildSheet, OUT, sha } from './sheet.mjs';

const near = (a, b, where) => {
  if (typeof a === 'number' && typeof b === 'number') return assert.ok(Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(b)), where + ': stored ' + a + ', engine ' + b);
  if (Array.isArray(a) && Array.isArray(b)) { assert.equal(a.length, b.length, where + ' length'); return a.forEach((x, i) => near(x, b[i], where + '[' + i + ']')); }
  if (a && b && typeof a === 'object' && typeof b === 'object') { for (const k of Object.keys(a)) near(a[k], b[k], where + '.' + k); return undefined; }
  return assert.deepEqual(a, b, where);
};

test('there is one sheet file and one figure file for every example, and the index lists them', () => {
  const ids = Object.keys(SPECS).sort(), index = JSON.parse(fs.readFileSync(path.join(OUT, 'index.json'), 'utf8')).map(x => x.id).sort();
  assert.deepEqual(index, ids);
  for (const id of ids) { assert.ok(fs.existsSync(path.join(OUT, id + '.json')), id + '.json'); assert.ok(fs.existsSync(path.join(OUT, id + '.svg')), id + '.svg'); }
});

for (const id of Object.keys(SPECS)) {
  test(id + ': stored numbers, words and figure equal a fresh run of the engine and the figure code', async () => {
    const stored = JSON.parse(fs.readFileSync(path.join(OUT, id + '.json'), 'utf8')), file = fs.readFileSync(path.join(OUT, stored.figure.file), 'utf8');
    const made = await buildSheet(id, SPECS[id]), sheet = JSON.parse(JSON.stringify(made.sheet)), svg = made.svg;   /* through JSON, as stored */
    near(stored.result.engine, sheet.result.engine, 'engine');
    assert.deepEqual(stored.result.words, sheet.result.words);
    assert.deepEqual(stored.result.rows, sheet.result.rows);
    assert.equal(stored.example.dataSha, sheet.example.dataSha, 'the data are the stored real data');
    assert.equal(sha(file), stored.figure.svgSha, 'the figure file is the one recorded');
    assert.equal(sha(svg), stored.figure.svgSha, 'the script makes this figure now');
    assert.match(file, /^<svg xmlns=/);
    assert.ok(stored.example.source && stored.example.licence && stored.example.question, 'citation and licence carried');
    assert.ok(stored.report.methods && stored.notFor && stored.needs.length, 'the sheet has its words');
    assert.equal(stored.madeBy, 'tools/one-pagers/make.mjs');
  });
}
