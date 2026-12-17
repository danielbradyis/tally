// Part A step 1 (4 Dec 2026), the title row. Daniel, 4 Dec 2026 (tally/docs/design/raw/2026-12-04-daniel-discard-sketch-start-part-a-real-app-session_01UZiJVASpD3iQbLyM1LR9LA.txt):
// "predictive units box, spreadsheet-style Copy, visible Unit row, "?" help in place, and one Done button".
// Table side without a page (sheet.js); the built page: tests/title-row-parta-page.test.mjs.
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const web = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'source', 'web');
const ctx = vm.createContext({ console }); ctx.globalThis = ctx; ctx.UI = { el: () => ({}) };
for (const f of ['stats.js', 'data.js', 'i18n.js', 'sheet.js']) vm.runInContext(fs.readFileSync(path.join(web, f), 'utf8'), ctx, { filename: f });
const X = ctx.TallySheet, D = ctx.TallyData;
const sug = s => Array.from(X.unitSuggest(s));

test('predictive units: what is typed is offered with real characters', () => {
  assert.equal(sug('um')[0], 'µm');
  assert.equal(sug('mL-1')[0], 'mL⁻¹');
  assert.equal(sug('mL^-1')[0], 'mL⁻¹');
  assert.equal(sug('degC')[0], '°C');
  assert.equal(sug('m^2')[0], 'm²');
  assert.ok(sug('mg').includes('mg/mL'), 'common SI units by their first letters');
  assert.deepEqual(sug(''), []);
  assert.ok(sug('m').length <= 6);
});
test('the Unit row is there at once for a column of numbers, and not for a column of words', () => {
  const t = D.fromRows ? null : null;
  const num = { name: 'Weight', cells: ['1.5', '2.1', '3.3'] }, txt = { name: 'Diet', cells: ['Low', 'High', 'Low'] };
  const tab = { cols: [txt, num], meta: null };
  X.ensure(tab);
  const keys = c => Array.from(X.labelFields(tab, c, { living: false }), f => f.k).filter(Boolean);
  assert.ok(keys(1).includes('unit'), 'numbers: Unit shown without choosing "A measurement"');
  assert.ok(!keys(1).includes('measured') && !keys(1).includes('sort'), 'the other measurement rows wait for "A measurement"');
  assert.ok(!keys(0).includes('unit'), 'words: no Unit row');
});
test('a unit typed once and copied to selected columns is grey and replaces nothing it should not', () => {
  const tab = { cols: [{ name: 'A', cells: ['1', '2'] }, { name: 'B', cells: ['3', '4'] }, { name: 'C', cells: ['5', '6'] }], meta: null };
  X.ensure(tab); X.setLabel(tab, 0, 'unit', 'mg');
  X.copyLabels(tab, 0, ['unit'], [1, 2], true);
  assert.deepEqual(JSON.parse(JSON.stringify([1, 2].map(j => X.label(tab, j, 'unit')))), [{ value: 'mg', text: 'mg', copied: true }, { value: 'mg', text: 'mg', copied: true }]);
});
