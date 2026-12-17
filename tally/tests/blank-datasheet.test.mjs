// Blank data sheet (source/web/plan-seal.js blankDatasheetCsv, blankSheetModel, blankSheetNodes): with an allocation the rows follow the
// measuring order and carry the blinded Code, never a group name; without one they are the planned rows plus a note. Run from tally/.
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const tally = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const el = (tag, attrs, ...kids) => ({ tag, attrs: attrs || {}, kids: kids.flat().filter(k => k != null) });
const ctx = vm.createContext({ console, UI: { el }, TallyIcons: { svg: () => '' } });
ctx.globalThis = ctx;
for (const f of ['source/web/i18n.js', 'source/web/plan-seal.js']) vm.runInContext(fs.readFileSync(path.join(tally, f), 'utf8'), ctx, { filename: f });
const PS = ctx.TallyPlanSeal;
/* the page as text: only el nodes' text, as the browser would show it (text is never parsed as HTML) */
const text = n => (n.attrs.text != null ? String(n.attrs.text) : '') + n.kids.map(text).join(' ');
const tags = (n, t, out = []) => { if (n.tag === t) out.push(n); n.kids.forEach(k => tags(k, t, out)); return out; };

const base = { name: 'Diet study', title: 'Diet <b>study</b>', plan: { sealed: { record: { plan: { 'Primary measure': 'Weight (g)' } } }, answers: {
  groups: ['Leaf', 'Pellet'], measure: 'Weight (g)', share: 'yes', holder: 'cage', per: 2, perGroup: 4,
  flow: { answers: { o_sex: { id: 'both' } }, choice: { start: true, several: { items: [{ role: 'main', name: 'Weight (g)' }, { role: 'secondary', name: 'Silk length (mm)' }] } } } } } };

test('without an allocation: planned rows, real group names, a note, every measure column and Notes', () => {
  const m = PS.blankSheetModel(base);
  assert.equal(m.allocated, false);
  assert.match(m.note, /not been run/);
  assert.deepEqual(Array.from(m.hdr), ['Subject_ID', 'Cage_ID', 'Sex', 'Group', 'Start_Weight', 'Weight (g)', 'Silk length (mm)', 'Notes']);
  assert.ok(PS.blankDatasheetCsv(base).includes('Leaf'));
});

const alloc = JSON.parse(JSON.stringify(base));
alloc.plan.answers.allocation = { list: [
  { id: 'C1', holder: 'C1', units: ['U1', 'U2'], unitCodes: { U1: 'K7', U2: 'B2' }, stratum: 'Female' },
  { id: 'C2', holder: 'C2', units: ['U3', 'U4'], unitCodes: { U3: 'Q9', U4: 'A4' }, stratum: 'Male' }] };
alloc.plan.answers.measureOrder = { list: [{ order: 1, id: 'U3' }, { order: 2, id: 'U1' }, { order: 3, id: 'U4' }, { order: 4, id: 'U2' }] };

test('with an allocation: measuring order, blinded Code, no group name anywhere', () => {
  const csv = PS.blankDatasheetCsv(alloc), lines = csv.trim().split('\r\n');
  assert.equal(lines[0], 'Measuring_order,Subject_ID,Cage_ID,Sex,Code,Start_Weight,Weight (g),Silk length (mm),Notes');
  assert.deepEqual(lines.slice(1).map(l => l.split(',').slice(0, 5).join(',')), ['1,U3,C2,Male,Q9', '2,U1,C1,Female,K7', '3,U4,C2,Male,A4', '4,U2,C1,Female,B2']);
  assert.ok(!/Leaf|Pellet|Group/.test(csv), 'no real group name or Group column');
  assert.equal(PS.blankSheetModel(alloc).note, '');
});

test('printable sheet: title, date line, grid with the same columns, text only', () => {
  const nodes = PS.blankSheetNodes(alloc), page = { tag: 'div', attrs: {}, kids: nodes };
  assert.equal(text(nodes[0]), 'Diet <b>study</b>');   /* title kept as text, never parsed */
  assert.match(text(nodes[1]), /Date:.*Experimenter:/);
  const [table] = tags(page, 'table');
  assert.equal(tags(table, 'th').length, 9);
  assert.equal(tags(table, 'tr').length, 5);
  assert.ok(!/Leaf|Pellet/.test(text(page)));
  assert.ok(!Object.values(JSON.stringify(page)).join('').includes('innerHTML'));
  assert.match(text({ tag: 'div', attrs: {}, kids: PS.blankSheetNodes(base) }), /allocation has not been run/);
});
