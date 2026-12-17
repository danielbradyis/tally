// Job handover-2026-12-08 (Daniel, 8 Dec 2026, TASK 1 and TASK 3): the header audit (docs/jobs/handover-2026-12-08/HEADER-AUDIT.md) and the
// questions the panel no longer asks. Without a page: the label rows nothing reads are gone from the screen (and an answer already saved is
// still kept), every field that is read lets the panel skip its question when it is filled, the design's answers settle the same questions,
// and the sheet's clear columns are filled while a sheet that could be read two ways is left to the questions.
// Run from tally/: node --test tests/header-audit.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const ctx = vm.createContext({ console, localStorage: { getItem: () => null, setItem() {}, removeItem() {} } });
ctx.globalThis = ctx; ctx.UI = { el: () => ({}) };
for (const f of ['stats.js', 'data.js', 'i18n.js', 'sheet.js', 'grid.js', 'panel.js', 'handover.js']) vm.runInContext(fs.readFileSync(path.join(here, '..', 'source', 'web', f), 'utf8'), ctx, { filename: f });
const { TallySheet: X, Grid: G, TallyPanel: P } = ctx, C = P.columns;
const plain = v => JSON.parse(JSON.stringify(v));
function sheet(rows) {
  let t = { name: 'S', rows: 30, cols: rows[0].map((n, j) => ({ name: n, cells: Object.assign(new Array(30).fill(''), rows.slice(1).map(r => r[j])) })) };
  G._bind({ table: () => t, setTable: o => { t = o; }, changed() {}, columnsChanged() {}, say() {} }); G.reset();
  X.ensure(t); return t;
}
const MICE = [['Mouse ID', 'Cage', 'Diet', 'Weight (g)'], ...[1, 2, 3, 4, 5, 6].map(i => ['M' + i, 'C' + Math.ceil(i / 2), i <= 3 ? 'Control' : 'High fat', String(20 + i)])];
const compared = { answers: { o_differs: { id: 'yes' } } };

test('the header rows nothing reads (What was measured, Notes) are not drawn; a value saved before is still kept and read', () => {
  const t = sheet(MICE);
  X.setLabel(t, 3, 'holds', 'measure');
  const keys = X.labelFields(t, 3).map(f => f.k).filter(Boolean);
  assert.ok(!keys.includes('notes') && !keys.includes('measured'), keys.join(' '));
  for (const k of ['holds', 'one', 'unit', 'sort', 'dmeasured', 'species', 'strain', 'started', 'kept', 'by']) assert.ok(keys.includes(k), 'kept: ' + k);
  X.setLabel(t, 0, 'notes', 'fed at 9');
  const again = X.applyMeta({ name: 'S', rows: t.rows, cols: plain(t.cols) }, JSON.parse(JSON.stringify(X.metaOf(t))));
  assert.equal(X.labelValue(again, 0, 'notes'), 'fed at 9', 'no saved answer is lost (rule 8)');
  /* the rows that stay have plain words to start from */
  const ph = Object.fromEntries(X.FIELDS.filter(f => f.k).map(f => [f.k, f.ph || '']));
  for (const k of ['species', 'strain', 'kept', 'by']) assert.ok(ph[k], 'a placeholder for ' + k);
});

test('each header field that is read lets the panel skip its question when it is filled', () => {
  const t = sheet(MICE);
  C.setRole(t, 3, 'measure'); C.setRole(t, 0, 'id');
  const ask = () => C.steps(t, {}, compared);
  for (const id of ['C20', 'C21', 'C28']) assert.ok(ask().includes(id), 'asked while empty: ' + id);
  X.setLabel(t, 3, 'started', '3 Mar 2026'); assert.ok(!ask().includes('C20'), 'Date started: the start day is not asked');
  X.setLabel(t, 3, 'kept', 'Room 2'); assert.ok(!ask().includes('C21'), 'Where kept: the room is not asked');
  X.setLabel(t, 3, 'by', 'AB'); assert.ok(!ask().includes('C28'), 'Measured by: who measured is not asked');
  X.setLabel(t, 3, 'sort', 'count'); assert.deepEqual(plain(C.titleAnswers(t).o_kind), { id: 'count' }, 'Sort of number answers o_kind');
  const u = sheet(MICE); C.setRole(u, 3, 'measure'); X.setLabel(u, 1, 'holds', 'id');
  assert.ok(!C.steps(u, {}, compared).includes('C4'), 'This column holds: the ID column is not asked');
});

test('the design\'s answers settle the start day, the room, who measured and the sharing; "Change" asks again', () => {
  const t = sheet(MICE); C.setRole(t, 3, 'measure');
  const f = { answers: { o_differs: { id: 'yes' }, s_start: { id: 'same' }, s_place: { id: 'more' }, o_who: { id: 'part' }, o_together: { id: 'alone' } } };
  const K = C.known(t, f);
  assert.deepEqual([K.start, K.rooms, K.measurers], ['one', 'several', 'several']);
  const s = C.steps(t, {}, f);
  for (const id of ['C20', 'C21', 'C28', 'C11']) assert.ok(!s.includes(id), 'not asked: ' + id);
  assert.ok(s.includes('C27'), 'several rooms: whether their conditions were the same is still asked');
  const again = C.steps(t, {}, Object.assign({}, f, { reask: ['C21', 'C11'] }));
  assert.ok(again.includes('C21') && again.includes('C11'), 'asked again after Change');
  assert.equal(C.togetherFrom({ answers: { o_together: { id: 'nd' } } }), '', 'not decided settles nothing');
});

test('the sheet\'s clear columns are filled; a sheet that could be read two ways is left to the questions', () => {
  const t = sheet(MICE);
  const got = C.sheetFill(t, { answers: { o_together: { id: 'together' } }, words: { holder: 'cage', holders: 'cages' } }, []);
  assert.deepEqual(plain(got), ['C1', 'C4', 'C12']);
  assert.deepEqual(plain(C.labelsOf(t).cols.map(c => c.role)), ['id', 'holder', 'none', 'measure']);
  /* two columns of numbers beside the groups: which is the measurement is asked */
  const u = sheet([['Mouse ID', 'Diet', 'Weight (g)', 'Length (cm)'], ...[1, 2, 3, 4].map(i => ['M' + i, i <= 2 ? 'A' : 'B', String(20 + i), String(6 + i / 10)])]);
  assert.deepEqual(plain(C.sheetFill(u, {}, [])), []);
  /* a column of numbers that is a code or a time beside the groups (Batch 1, 2) is not a measurement (Daniel's mouse study, 8 Dec 2026) */
  const m = sheet([['Mouse ID', 'Diet', 'Batch', 'Liver TG (mg/g)'], ...[1, 2, 3, 4, 5, 6, 7, 8].map(i => ['M' + i, i % 2 ? 'Control' : 'Beta-glucan', String(i <= 4 ? 1 : 2), String(40 + i)])]);
  assert.deepEqual(plain(C.sheetFill(m, { answers: { s_start: { id: 'several' } } }, [])), ['start', 'C1', 'C4']);
  assert.deepEqual(plain(C.labelsOf(m).cols.map(c => c.role)), ['id', 'none', 'start', 'measure']);
  const m2 = sheet([['Mouse ID', 'Diet', 'Batch', 'Liver TG (mg/g)'], ...[1, 2, 3, 4, 5, 6, 7, 8].map(i => ['M' + i, i % 2 ? 'Control' : 'Beta-glucan', String(i <= 4 ? 1 : 2), String(40 + i)])]);
  assert.deepEqual(plain(C.sheetFill(m2, {}, [])), ['C1', 'C4'], 'no design that names start days: the batch is not labelled, and is still not the measurement');
  /* side by side, no group column: every column of numbers is a measurement */
  const w = sheet([['Control', 'Treated'], ['4.1', '5.2'], ['3.9', '5.8'], ['4.4', '6.1']]);
  assert.deepEqual(plain(C.sheetFill(w, {}, [])), ['C1']);
  assert.deepEqual(plain(C.labelsOf(w).cols.map(c => c.role)), ['measure', 'measure']);
  /* numbers only, with a column of codes or times: not guessed (review, 8 Dec 2026) */
  const n = sheet([['Group', 'Day', 'Weight'], ['1', '0', '20.1'], ['1', '7', '21.3'], ['2', '0', '19.8'], ['2', '7', '23.4'], ['3', '0', '20.6'], ['3', '7', '24.9']]);
  assert.deepEqual(plain(C.sheetFill(n, {}, [])), []);
  /* an ID column with a value twice is not an ID column */
  const d = sheet([['Mouse ID', 'Weight'], ['M1', '20'], ['M1', '21'], ['M2', '22']]);
  assert.ok(!C.sheetFill(d, {}, []).includes('C4'), 'no ID column filled');
  /* filled once: a fill the user changed (done) is never made again */
  const e = sheet(MICE); assert.deepEqual(plain(C.sheetFill(e, {}, ['C1', 'C4'])), []);
});

test('observational data already in (a fresh analysis, nothing given): no room, shelf or cage question unless the sheet shows a place; the read-back in plain words', () => {
  const t = sheet([['Animal ID', 'Sex', 'Weight (g)'], ...[1, 2, 3, 4, 5, 6].map(i => ['A' + i, i % 2 ? 'Female' : 'Male', String(20 + i)])]);
  C.setRole(t, 2, 'measure'); C.setRole(t, 0, 'id'); C.setRole(t, 1, 'given');
  const f = { fresh: true, answers: { o_differs: { id: 'no' } } };
  const s = C.steps(t, {}, f);
  for (const id of ['C11', 'C12', 'C21', 'C22', 'C23', 'C24', 'C25', 'C26', 'C27']) assert.ok(!s.includes(id), 'not asked: ' + id + ' (' + s.join(' ') + ')');
  assert.ok(C.steps(t, {}, { fresh: true, answers: { o_differs: { id: 'yes' } } }).includes('C11'), 'something given: sharing is asked');
  const u = sheet([['Animal ID', 'Sex', 'Cage', 'Weight (g)'], ...[1, 2, 3, 4, 5, 6].map(i => ['A' + i, i % 2 ? 'Female' : 'Male', 'C' + Math.ceil(i / 2), String(20 + i)])]);
  C.setRole(u, 3, 'measure'); C.setRole(u, 0, 'id'); C.setRole(u, 1, 'given');
  assert.ok(C.steps(u, {}, f).includes('C11'), 'a Cage column on the sheet: sharing is asked');
  C.labelsOf(t).sheet.together = false;
  const lines = C.readbackLines(t, { observed: true, subject: 'one you measured', subjects: 'ones you measured' });
  assert.ok(lines.some(l => /3 with Sex: Female and 3 with Sex: Male\./.test(l)), lines.join(' | '));
  assert.ok(!lines.some(l => /got Sex/.test(l)), 'never "got Sex Female"');
});
