// J6 point 109 (Daniel's trial, 3 Dec 2026): "you've identified 319 subjects in 169 containers". He selected the 151
// female rows as one container and pressed Done (Next container did not work for him, point 107); every row not
// selected was then made a container of its own, so 1 + 168 = 169, and the read-back said only "319 silkworms in 169
// containers". The read-back now says how the containers are made up whenever some hold several and others one, so a
// count built that way is seen before it is agreed. Nested data with their own cage column still count right.
// Fixture: tests/fixtures/j6/silkworm-109.tsv (the shape of his sheet: 319 rows, no ID column, sex, cocoon weight).
// Run from tally/: node --test tests/j6-109.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const here = path.dirname(fileURLToPath(import.meta.url)), web = path.join(here, '..', 'source', 'web');
const store = new Map();
const ctx = vm.createContext({ console, localStorage: { getItem: k => (store.has(k) ? store.get(k) : null), setItem: (k, v) => { store.set(k, String(v)); } } });
ctx.globalThis = ctx; ctx.UI = { el: () => ({}) };
for (const f of ['stats.js', 'data.js', 'i18n.js', 'sheet.js', 'grid.js', 'panel.js']) vm.runInContext(fs.readFileSync(path.join(web, f), 'utf8'), ctx, { filename: f });
const { Grid: G, TallyPanel: P } = ctx;
const C = P.columns;
const H = createRequire(import.meta.url)(path.join(web, 'handover.js'));
const SILK = { subject: 'silkworm', subjects: 'silkworms', Subject: 'Silkworm', holder: 'container', holders: 'containers' };
const LARVA = { subject: 'larva', subjects: 'larvae', Subject: 'Larva', holder: 'cage', holders: 'cages' };

function pasted(text, rows) {
  const t = { name: 't', rows, cols: Array.from({ length: 4 }, (_, i) => ({ name: `Column ${i + 1}`, cells: new Array(rows).fill('') })) };
  G._bind({ table: () => t, setTable: () => {}, changed: () => {}, columnsChanged: () => {}, say: () => {} }); G.reset();
  G.paste(text);
  return t;
}
const range = (a, b) => Array.from({ length: b - a }, (_, i) => a + i);

test('109: the trial\'s 151 rows picked as one container and Done: the read-back says 1 container holds 151 and the other 168 are each alone', () => {
  const t = pasted(fs.readFileSync(path.join(here, 'fixtures', 'j6', 'silkworm-109.tsv'), 'utf8'), 330);
  C.setRole(t, 1, 'measure', true);
  assert.ok(C.makeHolders(t, [range(0, 151)], 'container') >= 0);
  const b = C.readback(t);
  assert.deepEqual([b.n, b.holders === undefined ? b.k : b.holders], [319, 169], 'the counts as the sheet now says');
  const lines = C.readbackLines(t, SILK);
  assert.equal(lines[0], '319 silkworms in 169 containers.');
  assert.ok(lines.includes('1 container holds 151 silkworms, and each of the other 168 silkworms is in a container of its own.'), lines.join(' | '));
  assert.equal(lines[lines.length - 1], 'Is this correct?');
});

test('109: two containers picked (females, then males): 319 silkworms in 2 containers, no line about containers of one', () => {
  const t = pasted(fs.readFileSync(path.join(here, 'fixtures', 'j6', 'silkworm-109.tsv'), 'utf8'), 330);
  C.setRole(t, 1, 'measure', true);
  C.makeHolders(t, [range(0, 151), range(151, 319)], 'container');
  const lines = C.readbackLines(t, SILK);
  assert.equal(lines[0], '319 silkworms in 2 containers.');
  assert.equal(lines.some(x => /of its own/.test(x)), false, lines.join(' | '));
});

test('109: nested data, larvae inside cages with the sheet\'s own Cage column: 40 larvae in 8 cages, and the hand-over counts 8, never 40', () => {
  const rows = ['Larva\tDiet\tCage\tMass (mg)'];
  ['Leaf', 'Pellet'].forEach((diet, d) => { for (let c = 0; c < 4; c++) for (let i = 0; i < 5; i++) rows.push([`${diet[0]}${c + 1}-${i + 1}`, diet, `${diet[0]}${c + 1}`, 100 + 12 * d + 3 * c + i * 0.5].join('\t')); });
  const t = pasted(rows.join('\n'), 45);
  C.setRole(t, 3, 'measure', true); C.setRole(t, 0, 'id'); C.setRole(t, 1, 'given');
  assert.equal(C.ownHolder(t, 2), true);
  C.engineInto(t, { answers: { o_reach: { id: 'shared' } } });
  const lines = C.readbackLines(t, LARVA);
  assert.equal(lines[0], '40 larvae in 8 cages.');
  assert.equal(lines.some(x => /of its own/.test(x)), false);
  const sheet = { cols: t.cols.map(c => ({ name: c.name, cells: c.cells.slice(0, 40) })), labels: H.forSheet(t.meta) };
  const w = H.find({ cols: sheet.cols, labels: sheet.labels, options: {} });
  assert.equal(w.ok, true, JSON.stringify(w));
  assert.equal(new Set(sheet.cols[w.holder].cells).size, 8);
});

test('109: a real mix, 8 pots of 2 and 4 pots of 1 (fewer than half alone): no extra line', () => {
  const t = pasted(['Plant\tFeed\tHeight (cm)', ...Array.from({ length: 20 }, (_, i) => `P${i + 1}\t${i < 10 ? 'A' : 'B'}\t${10 + i}`)].join('\n'), 25);
  C.setRole(t, 2, 'measure', true); C.setRole(t, 0, 'id'); C.setRole(t, 1, 'given');
  C.makeHolders(t, Array.from({ length: 8 }, (_, k) => [2 * k, 2 * k + 1]), 'pot');
  const lines = C.readbackLines(t, { subject: 'plant', subjects: 'plants', holder: 'pot', holders: 'pots' });
  assert.equal(lines[0], '20 plants in 12 pots.');
  assert.equal(lines.some(x => /of its own/.test(x)), false, lines.join(' | '));
});
