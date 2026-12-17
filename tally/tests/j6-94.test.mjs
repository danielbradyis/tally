// J6 point 94 (Daniel's trial, 3 Dec 2026): "Copy to all" will not copy to the left. In the trial he inserted a column
// to the left of B and copied labels to all; the new column, blank until he filled it, got nothing, because only columns
// with a title or data counted as in use. Every column up to the last one in use is in use; only the empty columns that
// fill the sheet's width at the right are not.
// Run from tally/: node --test tests/j6-94.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url)), web = path.join(here, '..', 'source', 'web');
const ctx = vm.createContext({ console }); ctx.globalThis = ctx; ctx.UI = { el: () => ({}) };
for (const f of ['stats.js', 'data.js', 'i18n.js', 'sheet.js', 'grid.js', 'labels.js']) vm.runInContext(fs.readFileSync(path.join(web, f), 'utf8'), ctx, { filename: f });
const { TallySheet: X, Grid: G } = ctx;
const SILK = fs.readFileSync(path.join(here, '..', 'source', 'stats', 'examples', 'silkworm.csv'), 'utf8').replace(/,/g, '\t');

function sheet() {
  let t = { name: 'Sheet', rows: 30, cols: Array.from({ length: 9 }, (_, j) => ({ name: `Column ${j + 1}`, cells: new Array(30).fill('') })) };
  G._bind({ table: () => t, setTable: o => { t = o; }, changed: () => {}, columnsChanged: () => {}, say: () => {} });
  G.reset(); G.paste(SILK);
  return () => t;
}

test('94: a blank column inserted to the left of B is in use: Copy to all from a column to its right fills it', () => {
  const T = sheet(); G.insertCol(1);
  const t = T(); assert.equal(t.cols[1].cells.every(v => v === ''), true, 'the inserted column is blank');
  const to = X.usedCols(t).filter(c => c !== 4);
  assert.ok(to.includes(1), 'the inserted column is in use: ' + JSON.stringify([...to]));
  X.setLabel(t, 4, 'started', '1 Oct 2026');
  X.copyLabels(t, 4, ['started'], to, false);
  assert.equal(X.labelValue(t, 1, 'started'), '1 Oct 2026');
  assert.equal(X.labelValue(t, 0, 'started'), '1 Oct 2026', 'column A, left of the open column');
});

test('94: the empty columns that only fill the sheet at the right stay out', () => {
  const T = sheet(); const t = T();
  const used = [...X.usedCols(t)];
  assert.deepEqual(used, [0, 1, 2, 3, 4, 5]);
  X.copyLabels(t, 0, ['started'], used, false);
  for (let j = 6; j < t.cols.length; j++) assert.equal(X.labelValue(t, j, 'started'), '');
});
