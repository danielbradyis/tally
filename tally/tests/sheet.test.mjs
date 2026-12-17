// Datasheet details (source/web/sheet.js, design sheet M1): the silkworm diets example's header lines, the calculated
// Silk productivity column against the numbers in EXAMPLE.md, marks, "complete", and stored details that are damaged.
// Run from tally/: node --test tests/sheet.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url)), web = path.join(here, '..', 'source', 'web');
const ctx = vm.createContext({ console });
ctx.globalThis = ctx;
for (const f of ['data.js', 'i18n.js', 'sheet.js']) vm.runInContext(fs.readFileSync(path.join(web, f), 'utf8'), ctx, { filename: f });
ctx.TALLY_EXAMPLES = { silkdiets: fs.readFileSync(path.join(web, 'examples', 'silkworm-diets.csv'), 'utf8') };
const { TallyData: D, TallySheet: X } = ctx;
const example = () => X.exampleMeta(D.example('silkdiets'), 'silkdiets');

test('silkworm diets: five columns, four header lines, the unit only on line 4', () => {
  const t = example();
  assert.equal(t.cols.length, 5);
  assert.deepEqual([...X.header(t, 2)], ['Cocoon weight', '', 'Measurement', 'gram (g)']);
  assert.deepEqual([...X.header(t, 0)], ['Worm', 'one larva', 'Animal code', '']);
  assert.equal(X.letter(0), 'A'); assert.equal(X.letter(26), 'AA');
});

test('Silk productivity is shell / cocoon x 100 and its diet means match EXAMPLE.md (12.396, 15.407, 15.396)', () => {
  const t = example(), diet = t.cols[1].cells, pct = t.cols[4].cells.map(Number);
  assert.ok(X.isCalc(t, 4));
  const mean = g => { const v = pct.filter((_, i) => diet[i] === g); return v.reduce((a, b) => a + b, 0) / v.length; };
  assert.equal(mean('Leaf').toFixed(3), '12.396');
  assert.equal(mean('Blend').toFixed(3), '15.407');
  assert.equal(mean('Pellet').toFixed(3), '15.396');
});

test('a blank measurement makes the sheet not complete; a mark with a reason completes it again', () => {
  const t = example();
  assert.equal(X.complete(t), true);
  t.cols[2].cells[3] = ''; X.recalc(t);
  assert.equal(t.cols[4].cells[3], '', 'no productivity without a cocoon weight');
  assert.equal(X.complete(t), false);
  X.setMark(t, 3, 2, 'died', 'Died on day 20');
  assert.equal(X.complete(t), true);
  assert.equal(X.mark(t, 3, 2).kind, 'died');
  X.setMark(t, 3, 2, null);
  assert.equal(X.mark(t, 3, 2), null);
});

test('a column shows every number with the same decimals: Silk shell 0.28 and 0.25 show as 0.280 and 0.250', () => {
  const t = example();
  assert.equal(X.decimals(t, 3), 3);
  assert.equal(X.shown(t, 3, t.cols[3].cells[9]), '0.280');
  assert.equal(X.shown(t, 3, t.cols[3].cells[11]), '0.250');
  assert.equal(t.cols[3].cells[9], '0.28', 'the cell keeps what was typed');
  assert.equal(X.shown(t, 4, t.cols[4].cells[0]), '11.21', 'calculated: 2 decimals');
  assert.equal(X.shown(t, 1, 'Leaf'), 'Leaf');
});

test('damaged stored details are dropped, never trusted', () => {
  const t = example();
  X.applyMeta(t, { cols: [{ what: 5, holds: 'Nonsense', unit: 'x'.repeat(500), calc: { op: 'eval', a: 0, b: 1 } }, null, { calc: { op: 'ratio100', a: 99, b: 0 } }],
    marks: { '1,1': { kind: 'out', text: 'ok' }, 'x,1': { kind: 'out' }, '2,2': { kind: 'script', text: 'no' }, '3,3': { kind: 'note', text: 7 } } });
  assert.deepEqual({ ...t.meta.cols[0] }, { what: '', holds: '', unit: '', calc: null });
  assert.equal(t.meta.cols[2].calc, null);
  assert.deepEqual(Object.keys(t.meta.marks).sort(), ['1,1', '3,3']);
  assert.equal(t.meta.marks['3,3'].text, '');
});
