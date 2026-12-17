// J6 point 105 (Daniel's trial, 3 Dec 2026): "The data is also shown at me with huge amount of precision ... for a
// weight in grams, you only need one or two decimal places." A column showed every value with the most decimals any
// one cell had (up to 10): spreadsheet noise (1.7234999999999999) or a worked-out value (1.7183333333) set the whole
// column. The sheet now shows each column to 3 significant figures of its typical value, at least 2 decimals and never
// more than were typed; spreadsheet noise never counts as typed decimals. The cell keeps exactly what was typed.
// Fixture: tests/fixtures/j6/cocoon-105.tsv. Run from tally/: node --test tests/j6-105.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url)), web = path.join(here, '..', 'source', 'web');
const ctx = vm.createContext({ console }); ctx.globalThis = ctx; ctx.UI = { el: () => ({}) };
for (const f of ['stats.js', 'data.js', 'i18n.js', 'sheet.js', 'grid.js']) vm.runInContext(fs.readFileSync(path.join(web, f), 'utf8'), ctx, { filename: f });
const { TallySheet: X, Grid: G } = ctx;
const COCOON = fs.readFileSync(path.join(here, 'fixtures', 'j6', 'cocoon-105.tsv'), 'utf8');
const col = (name, cells) => ({ name, cells });
const sheetOf = cols => ({ name: 'S', rows: cols[0].cells.length, cols });

test('105: the trial\'s cocoon weights in grams show 2 decimals in the sheet; the cells keep what was typed', () => {
  let t = { name: 'S', rows: 20, cols: Array.from({ length: 4 }, (_, j) => col(`Column ${j + 1}`, new Array(20).fill(''))) };
  G._bind({ table: () => t, setTable: o => { t = o; }, changed: () => {}, columnsChanged: () => {}, say: () => {} }); G.reset();
  G.paste(COCOON);
  const d = X.shownDecimals ? X.shownDecimals(t, 2) : X.decimals(t, 2);
  assert.equal(d, 2, 'decimals shown');
  assert.equal(X.shown(t, 2, t.cols[2].cells[0], d), '1.72');
  assert.equal(t.cols[2].cells[0], '1.7234999999999999', 'the stored value is never rounded');
});

test('105: spreadsheet noise is not typed precision: 1.7234999999999999 counts as 4 decimals (1.7235)', () => {
  assert.equal(X.decimals(sheetOf([col('W', ['1.7234999999999999', '1.5'])]), 0), 4);
  assert.equal(X.decimals(sheetOf([col('W', ['0.30000000000000004'])]), 0), 1);
});

test('105: small values keep 3 significant figures; values typed with fewer decimals keep what was typed', () => {
  const sd = t => (X.shownDecimals ? X.shownDecimals(t, 0) : X.decimals(t, 0));
  assert.equal(sd(sheetOf([col('Shell', ['0.19345678', '0.247', '0.229'])])), 3, 'silk shell weights near 0.2 g');
  assert.equal(sd(sheetOf([col('Dose', ['0.000123456', '0.000234'])])), 6, 'tiny values are not shown as 0.00');
  assert.equal(sd(sheetOf([col('Weight', ['21.2', '22.3'])])), 1, 'typed with one decimal: one shown');
  assert.equal(sd(sheetOf([col('Count', ['12', '15'])])), 0);
  assert.equal(sd(sheetOf([col('Mass', ['172.35', '180.5'])])), 2, 'at least 2 decimals when typed with 2');
});

test('105: a value that is not zero is never shown as 0 in a column of large values (independent check)', () => {
  const t = sheetOf([col('Mass', ['172.35', '180.5', '0.004', '0'])]);
  const d = X.shownDecimals(t, 0);
  assert.equal(d, 2);
  assert.equal(X.shown(t, 0, '0.004', X.cellDecimals('0.004', d)), '0.004');
  assert.equal(X.shown(t, 0, '0', X.cellDecimals('0', d)), '0.00');
  assert.equal(X.shown(t, 0, '172.35', X.cellDecimals('172.35', d)), '172.35');
});
