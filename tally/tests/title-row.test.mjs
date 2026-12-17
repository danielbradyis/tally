// Job title-row-build (27 Nov 2026), design key title-row-b: the label rows of the datasheet without a page.
// Step 0 (the code the job builds on, tested before any new code): column details through save and open
// (sheet.js cleanMeta, metaOf, applyMeta), and row 1 of a paste as the title row (grid.js paste, sheet.js setTitles).
// Steps 1 to 3: the label fields, copying them across columns, and the field of research.
// The same in the built page: tests/title-row-page.test.mjs.
// Run from tally/: node --test tests/title-row.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url)), web = path.join(here, '..', 'source', 'web');
const FIELD_TREE = JSON.parse(fs.readFileSync(path.join(here, '..', '..', 'shared', 'field-chooser', 'field-tree.json'), 'utf8'));   // the field tree the page loads before field.js (window.OSCAIL_FIELD_TREE)
function load(files, extra) {
  const ctx = vm.createContext(Object.assign({ console }, extra || {}));
  ctx.globalThis = ctx;
  ctx.UI = { el: () => ({}) };   /* grid.js reads UI.el at load; no page is drawn here */
  for (const f of files) if (fs.existsSync(path.join(web, f))) vm.runInContext(fs.readFileSync(path.join(web, f), 'utf8'), ctx, { filename: f });
  return ctx;
}
const ctx = load(['stats.js', 'data.js', 'i18n.js', 'sheet.js', 'grid.js', 'labels.js', 'field.js']);
const { TallyData: D, TallySheet: X, Grid: G } = ctx;
const plain = v => JSON.parse(JSON.stringify(v));

/* the page's side, as grid.js uses it */
function bind(t) {
  const said = [], calls = { changed: 0, columns: 0 };
  G._bind({ table: () => t, setTable: o => { t = o; }, changed: () => calls.changed++, columnsChanged: () => calls.columns++, say: (m, k) => said.push([m, k]) });
  G.reset();
  return { said, calls, t: () => t };
}
const empty = (cols = 4, rows = 20) => ({ name: 'Sheet', rows, cols: Array.from({ length: cols }, (_, j) => ({ name: `Column ${j + 1}`, cells: new Array(rows).fill('') })) });
/* the data of the design picture TR-B.png (docs/jobs/question-flow/title-row-window/style-b.html) */
const TRB = ['Mouse ID\tDiet\tWeight day 0 (g)\tWeight day 7 (g)\tWeight day 14 (g)',
  ...Array.from({ length: 8 }, (_, k) => { const i = k + 1; return [`M${String(i).padStart(2, '0')}`, i % 2 ? 'Low fat' : 'High fat', (21 + i * 0.2).toFixed(1), (22 + i * 0.3).toFixed(1), (23 + i * 0.4).toFixed(1)].join('\t'); })].join('\n');
const pasted = () => { const b = bind(empty()); G.paste(TRB); return b; };

/* ---------- step 0: what exists ---------- */

test('step 0: column details survive save and open unchanged (metaOf, JSON, applyMeta)', () => {
  const t = { name: 's', rows: 2, cols: [{ name: 'Plant', cells: ['P1', 'P2'] }, { name: 'Height 3 Mar (cm)', cells: ['1', '2'] }] };
  X.applyMeta(t, { cols: [{ what: 'one plant', width: 9.5 }, { unit: 'cm', date: '3 Mar' }], marks: { '0,1': { kind: 'note', text: 'wet' } },
    labels: { sheet: { layout: 'wide', paired: true }, cols: [{ role: 'id' }, { role: 'measure', unit: 'cm', sort: 'number' }] } });
  const saved = JSON.stringify(X.metaOf(t));
  const u = { name: 's', rows: 2, cols: [{ name: 'Plant', cells: ['P1', 'P2'] }, { name: 'Height 3 Mar (cm)', cells: ['1', '2'] }] };
  X.applyMeta(u, JSON.parse(saved));
  assert.equal(JSON.stringify(X.metaOf(u)), saved);
  assert.deepEqual(plain(u.meta.cols[1]), { what: '', holds: '', unit: 'cm', calc: null, date: '3 Mar' });
  assert.deepEqual(plain(u.meta.cols[0]), { what: 'one plant', holds: '', unit: '', calc: null, width: 9.5 });
  assert.deepEqual(plain(u.meta.marks), { '0,1': { kind: 'note', text: 'wet' } });
  assert.deepEqual(plain(u.meta.labels.cols), [{ role: 'id' }, { role: 'measure', unit: 'cm', sort: 'number' }]);
});

test('step 0: stored details that are damaged or too long are dropped, never passed on', () => {
  const t = { name: 's', rows: 1, cols: [{ name: 'A', cells: ['1'] }, { name: 'B', cells: ['2'] }] };
  X.applyMeta(t, { cols: [{ what: 'x'.repeat(121), holds: 'Nonsense', unit: 7, width: 900, date: 'y'.repeat(41), zzz: '<b>' }, 'text'], marks: { 'a,b': { kind: 'note' }, '0,0': { kind: 'bad' } } });
  assert.deepEqual(plain(t.meta), { cols: [{ what: '', holds: '', unit: '', calc: null }, { what: '', holds: '', unit: '', calc: null }], marks: {} });
  for (const bad of [null, 7, 'x', [], { cols: 'no' }]) { X.applyMeta(t, bad); assert.equal(t.meta.cols.length, 2); }
});

test('step 0: row 1 of a paste into an empty sheet is the title row: names as typed, unit and date read from them, data from row 2', () => {
  const { t, calls } = pasted(), s = t();
  assert.deepEqual(s.cols.map(c => c.name), ['Mouse ID', 'Diet', 'Weight day 0 (g)', 'Weight day 7 (g)', 'Weight day 14 (g)']);
  assert.deepEqual(s.cols.map(c => c.cells[0]), ['M01', 'Low fat', '21.2', '22.3', '23.4']);
  assert.deepEqual(s.cols.map(c => c.cells[7]), ['M08', 'High fat', '22.6', '24.4', '26.2']);
  assert.deepEqual(plain(s.meta.cols.map(c => [c.unit, c.date ?? null])), [['', null], ['', null], ['g', 'day 0'], ['g', 'day 7'], ['g', 'day 14']]);
  assert.equal(calls.columns, 1);
  assert.ok(X.titled(s));
  assert.deepEqual([...X.title(s, 2)], ['Weight (g)', 'day 0']);
  assert.deepEqual([...X.title(s, 0)], ['Mouse ID', '']);
  assert.deepEqual(plain(X.parts(s, 4)), { name: 'Weight day 14 (g)', base: 'Weight', unit: 'g', date: 'day 14', when: { text: 'day 14', kind: 'day', n: 14 } });
});

test('step 0: a paste never takes titles from numbers, nor in a sheet that already holds titles or data; undo gives the empty sheet back', () => {
  const a = bind(empty()); G.paste('1\t2\n3\t4');
  assert.deepEqual(a.t().cols.slice(0, 2).map(c => c.name), ['Column 1', 'Column 2']);
  assert.equal(a.t().cols[0].cells[0], '1');
  const b = pasted(); G.select(0, 0, 0, 0); G.paste('X\tY\n1\t2');
  assert.deepEqual(b.t().cols.slice(0, 2).map(c => c.name), ['Mouse ID', 'Diet']);
  assert.equal(b.t().cols[0].cells[0], 'X');
  G.undo(); G.undo();
  assert.deepEqual(plain(b.t().cols.slice(0, 2).map(c => c.name)), ['Column 1', 'Column 2']);
  assert.equal(b.t().cols[0].cells[0], '');
});

/* ---------- step 1: the label fields and copying them (sheet.js), without a page ---------- */

const FIRST = ['holds', 'one', '-', 'species', 'strain', 'started', 'kept', 'by'];   /* no Notes row since the header audit of 8 Dec 2026 */
const rowsOf = (t, c, o) => plain(X.labelFields(t, c, o).map(f => f.k || '-'));
/* column A of the picture, filled in */
function filled() {
  const b = pasted(), t = b.t();
  X.setLabel(t, 0, 'holds', 'id'); X.setLabel(t, 0, 'one', 'mouse'); X.setLabel(t, 0, 'species', 'Mus musculus');
  X.setLabel(t, 0, 'strain', 'C57BL/6J'); X.setLabel(t, 0, 'started', '28 Oct 2026'); X.setLabel(t, 0, 'kept', 'Room 2, rack 1');
  return t;
}
const TICKED = () => X.FIELDS.filter(f => f.k && f.tick).map(f => f.k);
const shown = (t, k) => plain([0, 1, 2, 3, 4].map(c => { const a = X.label(t, c, k); return a.text ? a.text + (a.copied ? ' (grey)' : '') : ''; }));

test('step 1: the rows are the fields of FLOW version 6 in its order; a measurement column adds its four; species and strain only for living things', () => {
  const t = pasted().t();
  assert.deepEqual(plain(X.labelFields(t, 0).map(f => f.sec || f.name)), ['This column holds', 'Each row is one', 'More information', 'Species', 'Strain or line', 'Date started', 'Where kept', 'Measured by']);
  assert.deepEqual(plain(X.labelFields(t, 0).filter(f => f.rec).map(f => f.name)), ['Species', 'Strain or line']);
  /* Changed 4 Dec 2026 on Daniel's "visible Unit row": a column of numbers shows its Unit row at once; the other measurement rows wait for "A measurement". */
  assert.deepEqual(rowsOf(t, 2), ['holds', 'one', 'unit', ...FIRST.slice(2)], 'a column of numbers not yet said to be a measurement has the Unit row only');
  assert.deepEqual(rowsOf(t, 0), FIRST, 'a column of words has no measurement rows');
  X.setLabel(t, 2, 'holds', 'measure');
  assert.deepEqual(plain(X.labelFields(t, 2).map(f => f.sec || f.name)), ['This column holds', 'Unit', 'Type of number', 'Date measured', 'More information', 'Species', 'Strain or line', 'Date started', 'Where kept', 'Measured by']);
  assert.deepEqual(rowsOf(t, 0, { living: false }), ['holds', 'one', '-', 'started', 'kept', 'by']);
  /* ticked for copying when the rows open: as the picture; Date measured is not ("each column usually has its own date") */
  assert.deepEqual(plain(X.FIELDS.filter(f => f.k && !f.tick).map(f => f.name)), ['This column holds', 'Date measured', 'Measured by', 'Notes']);
});

test('step 1: a measurement column starts from its title: what was measured, the unit and the date measured', () => {
  const t = pasted().t(); X.setLabel(t, 3, 'holds', 'measure');
  assert.deepEqual(['measured', 'unit', 'dmeasured', 'sort'].map(k => X.labelValue(t, 3, k)), ['Weight', 'g', 'day 7', 'number']);
  X.setLabel(t, 3, 'sort', 'number');
  assert.equal(X.label(t, 3, 'sort').text, 'A measured amount, such as 21.4');
  assert.equal(X.label(t, 3, 'holds').text, 'A measurement');
});

test('step 1: a unit typed in the label row is the unit of the title; a date typed there is the date under the title', () => {
  const t = pasted().t();
  assert.equal(X.setLabel(t, 2, 'unit', 'kg'), true, 'the title changed');
  assert.equal(t.cols[2].name, 'Weight day 0 (kg)');
  assert.deepEqual([...X.title(t, 2)], ['Weight (kg)', 'day 0']);
  X.setLabel(t, 2, 'dmeasured', '28 Oct 2026, 09:00');
  assert.equal(X.title(t, 2)[1], '28 Oct 2026, 09:00', 'the time is kept');
  assert.equal(t.cols[2].name, 'Weight day 0 (kg)', 'the title as typed is kept');
  assert.equal(X.labelValue(t, 2, 'dmeasured'), '28 Oct 2026, 09:00');
  /* a title whose brackets hold no unit keeps them when a unit is typed */
  const u = { name: 's', rows: 1, cols: [{ name: 'Weight (before)', cells: ['1'] }] }; X.applyMeta(u, null);
  assert.equal(X.setLabel(u, 0, 'unit', 'g'), false);
  assert.equal(u.cols[0].name, 'Weight (before)');
  assert.deepEqual([...X.title(u, 0)], ['Weight (before) (g)', '']);
  /* never two columns of one name (two stop the hand-over): the title is then left as typed */
  const v = pasted().t(); X.setLabel(v, 3, 'unit', 'kg'); v.cols[2].name = 'Weight day 7 (kg)';
  const w = pasted().t(); w.cols[3].name = 'Weight day 0 (kg)'; X.setLabel(w, 2, 'unit', 'kg');
  assert.equal(w.cols[2].name, 'Weight day 0 (g)'); assert.equal(w.meta.cols[2].unit, 'kg');
});

test('step 1: "One is called" has its plural beside it: worked out, or as typed', () => {
  assert.deepEqual(['mouse', 'plant', 'fruit fly', 'larva', 'box', 'colony', 'child', 'day', ''].map(X.plural), ['mice', 'plants', 'fruit flies', 'larvae', 'boxes', 'colonies', 'children', 'days', '']);
  const t = pasted().t(); X.setLabel(t, 0, 'one', 'mouse');
  assert.equal(X.labelValue(t, 0, 'many'), 'mice');
  X.setLabel(t, 0, 'many', 'mouses'); assert.equal(X.labelValue(t, 0, 'many'), 'mouses');
  X.setLabel(t, 0, 'many', ''); assert.equal(X.labelValue(t, 0, 'many'), 'mice');
});

test('step 1: Copy to all: the ticked rows of the open column go to every column in use, in grey; the open column and the empty filler columns get nothing', () => {
  const t = filled();
  for (let j = 5; j < 9; j++) t.cols.push({ name: `Column ${j + 1}`, cells: new Array(t.rows).fill('') });   /* the columns that only fill the sheet's width */
  assert.deepEqual(plain(X.usedCols(t)), [0, 1, 2, 3, 4]);
  const r = X.copyLabels(t, 0, TICKED(), X.usedCols(t), false);
  assert.deepEqual(plain(r), { cells: 20, cols: 4, renamed: false });
  assert.deepEqual(shown(t, 'one'), ['mouse', 'mouse (grey)', 'mouse (grey)', 'mouse (grey)', 'mouse (grey)']);
  assert.deepEqual(shown(t, 'species'), ['Mus musculus', 'Mus musculus (grey)', 'Mus musculus (grey)', 'Mus musculus (grey)', 'Mus musculus (grey)']);
  assert.deepEqual(shown(t, 'kept').slice(1), new Array(4).fill('Room 2, rack 1 (grey)'));
  assert.deepEqual(shown(t, 'holds'), ['The ID of each mouse', '', '', '', ''], 'This column holds is not ticked: not copied');
  assert.equal(X.labelValue(t, 3, 'many'), 'mice');
  for (let j = 5; j < 9; j++) assert.equal(t.meta.cols[j].info, undefined);
  assert.deepEqual(plain(t.meta.cols[0].copied ?? null), null, 'nothing in the open column is marked copied');
});

test('step 1: ticked rows only: an unticked row and an empty answer are never copied', () => {
  const t = filled();
  X.copyLabels(t, 0, ['species'], [1, 2, 3, 4], false);
  assert.deepEqual(plain(t.meta.cols[1].info), { species: 'Mus musculus' });
  assert.deepEqual(plain(t.meta.cols[1].copied), ['species']);
  const before = JSON.stringify(t.meta);
  assert.deepEqual(plain(X.copyLabels(t, 0, ['by', 'notes'], [1, 2, 3, 4], true)), { cells: 0, cols: 0, renamed: false });   /* ticked but empty */
  assert.deepEqual(plain(X.copyLabels(t, 0, [], [1, 2, 3, 4], true)), { cells: 0, cols: 0, renamed: false });
  assert.equal(JSON.stringify(t.meta), before);
});

test('step 1: grey and own: Copy to all keeps the answer a column has of its own; a copied answer that is then typed over becomes the column\'s own', () => {
  const t = filled();
  X.setLabel(t, 1, 'kept', 'Room 5');                         /* column B says what was different */
  X.copyLabels(t, 0, TICKED(), X.usedCols(t), false);
  assert.deepEqual(shown(t, 'kept'), ['Room 2, rack 1', 'Room 5', 'Room 2, rack 1 (grey)', 'Room 2, rack 1 (grey)', 'Room 2, rack 1 (grey)']);
  X.setLabel(t, 2, 'strain', 'BALB/c');                       /* typed over a copied answer */
  assert.deepEqual(plain(X.label(t, 2, 'strain')), { value: 'BALB/c', text: 'BALB/c', copied: false });
  X.setLabel(t, 0, 'strain', 'C57BL/6N');
  X.copyLabels(t, 0, TICKED(), X.usedCols(t), false);         /* copied again after a correction: grey ones follow, own ones stay */
  assert.deepEqual(shown(t, 'strain'), ['C57BL/6N', 'C57BL/6N (grey)', 'BALB/c', 'C57BL/6N (grey)', 'C57BL/6N (grey)']);
  X.setLabel(t, 3, 'species', '');                            /* an answer taken out is empty, not grey */
  assert.deepEqual(plain(X.label(t, 3, 'species')), { value: '', text: '', copied: false });
  assert.ok(!t.meta.cols[3].copied.includes('species'));
});

test('step 1: Copy to selected: only the selected columns, and there it replaces an own answer too', () => {
  const t = filled();
  X.setLabel(t, 3, 'kept', 'Room 5'); X.setLabel(t, 1, 'kept', 'Room 9');
  const r = X.copyLabels(t, 0, TICKED(), [2, 3, 4], true);
  assert.equal(r.cols, 3);
  assert.deepEqual(shown(t, 'kept'), ['Room 2, rack 1', 'Room 9', 'Room 2, rack 1 (grey)', 'Room 2, rack 1 (grey)', 'Room 2, rack 1 (grey)']);
  assert.deepEqual(shown(t, 'one'), ['mouse', '', 'mouse (grey)', 'mouse (grey)', 'mouse (grey)']);
  assert.deepEqual(plain(X.copyLabels(t, 0, TICKED(), [0, 99], true)), { cells: 0, cols: 0, renamed: false }, 'the open column and a column that is not there take nothing');
});

test('step 1: the answers only a measurement has (unit, sort of number) go only to measurement columns; a column of numbers not yet labelled is labelled a measurement in grey', () => {
  const t = filled();
  X.setLabel(t, 2, 'holds', 'measure'); X.setLabel(t, 2, 'sort', 'number'); X.setLabel(t, 2, 'unit', 'mg');
  X.setLabel(t, 1, 'holds', 'group');
  X.copyLabels(t, 2, ['measured', 'unit', 'sort', 'dmeasured'], [0, 1, 3, 4], true);
  assert.deepEqual(shown(t, 'sort'), ['', '', 'A measured amount, such as 21.4', 'A measured amount, such as 21.4 (grey)', 'A measured amount, such as 21.4 (grey)']);
  assert.deepEqual(shown(t, 'unit'), ['', '', 'mg', 'mg (grey)', 'mg (grey)']);
  assert.deepEqual(shown(t, 'holds'), ['The ID of each mouse', 'A group', 'A measurement', 'A measurement (grey)', 'A measurement (grey)']);
  assert.deepEqual(shown(t, 'dmeasured'), ['', '', 'day 0', 'day 0 (grey)', 'day 0 (grey)'], 'Date measured is copied when the user ticks it');
  assert.deepEqual(plain(t.cols.map(c => c.name)), ['Mouse ID', 'Diet', 'Weight day 0 (mg)', 'Weight day 7 (mg)', 'Weight day 14 (mg)']);
  assert.equal(t.meta.cols[0].unit, ''); assert.equal(t.meta.cols[1].unit, '');
  /* Copy to all keeps the unit a title has of its own */
  const u = filled(); X.setLabel(u, 2, 'holds', 'measure'); X.setLabel(u, 2, 'unit', 'mg');
  X.copyLabels(u, 2, ['unit'], X.usedCols(u), false);
  assert.deepEqual(shown(u, 'unit'), ['', '', 'mg', 'g', 'g']);
});

test('step 1: the label answers survive save and open; a sheet saved before them opens as before; damaged ones are dropped', () => {
  const t = filled(); X.setLabel(t, 0, 'many', 'mouses'); X.setLabel(t, 2, 'holds', 'measure'); X.setLabel(t, 2, 'sort', 'count'); X.setLabel(t, 0, 'notes', 'n'.repeat(300));
  X.copyLabels(t, 0, TICKED(), X.usedCols(t), false);
  const saved = JSON.stringify(X.metaOf(t)), csv = D.tableToText(t, ',', { safe: false });
  const u = D.tableFromText(csv, 'Sheet'); X.applyMeta(u, JSON.parse(saved));
  assert.deepEqual(plain(X.metaOf(u)), JSON.parse(saved));
  assert.equal(JSON.stringify(X.metaOf(D.tableFromText(csv, 'Sheet') && X.applyMeta(D.tableFromText(csv, 'Sheet'), JSON.parse(JSON.stringify(X.metaOf(u)))))), JSON.stringify(X.metaOf(u)), 'a second save is the same text');
  assert.deepEqual(plain(u.meta.cols[0].info), { holds: 'id', one: 'mouse', many: 'mouses', species: 'Mus musculus', strain: 'C57BL/6J', started: '28 Oct 2026', kept: 'Room 2, rack 1', notes: 'n'.repeat(300) });
  assert.deepEqual(plain(u.meta.cols[2].copied), ['one', 'species', 'strain', 'started', 'kept']);
  assert.deepEqual(shown(u, 'species')[4], 'Mus musculus (grey)');
  /* a file from before the label rows: no info, no copied, and nothing added on open */
  const old = D.tableFromText(csv, 'Sheet'); X.applyMeta(old, { cols: [{}, {}, { unit: 'g', date: 'day 0' }], marks: {} });
  assert.deepEqual(plain(old.meta.cols[2]), { what: '', holds: '', unit: 'g', calc: null, date: 'day 0' });
  assert.equal(X.labelValue(old, 0, 'species'), '');
  /* damaged: wrong kinds, unknown choices, too long, unknown fields */
  const bad = D.tableFromText(csv, 'Sheet');
  X.applyMeta(bad, { cols: [{ info: { holds: 'zzz', sort: 7, one: 'x'.repeat(61), species: ['a'], strain: '<b>ok</b>', nope: 'x', __proto__: { kept: 'p' } }, copied: ['strain', 'nope', 7, 'strain'] }, { info: 'text', copied: 'one' }, { info: [], copied: [] }] });
  assert.deepEqual(plain(bad.meta.cols[0]), { what: '', holds: '', unit: '', calc: null, info: { strain: '<b>ok</b>' }, copied: ['strain'] });
  assert.deepEqual(plain(bad.meta.cols[1]), { what: '', holds: '', unit: '', calc: null });
  assert.deepEqual(plain(bad.meta.cols[2]), { what: '', holds: '', unit: '', calc: null });
  assert.equal(X.setLabel(bad, 0, 'holds', 'zzz'), false); assert.equal(X.labelValue(bad, 0, 'holds'), '');
  X.setLabel(bad, 0, 'one', 'x'.repeat(61)); assert.equal(X.labelValue(bad, 0, 'one'), '', 'an answer that is too long is not kept');
});

test('step 1: the label answers move with their column and come back with undo', () => {
  const b = pasted(), t = b.t();
  X.setLabel(t, 1, 'kept', 'Room 5');
  G.insertCol(0);
  assert.equal(X.labelValue(b.t(), 2, 'kept'), 'Room 5'); assert.equal(X.labelValue(b.t(), 1, 'kept'), '');
  G.deleteCol(0);
  assert.equal(X.labelValue(b.t(), 1, 'kept'), 'Room 5');
  G.record('Label'); X.setLabel(b.t(), 1, 'kept', 'Room 6');
  G.undo(); assert.equal(X.labelValue(b.t(), 1, 'kept'), 'Room 5');
  G.redo(); assert.equal(X.labelValue(b.t(), 1, 'kept'), 'Room 6');
});

/* ---------- step 2: the bar's Copy to all and Copy to selected (labels.js), without a page ---------- */

/* labels.js with the grid's side stood in: what it records for undo, and that it asks for a redraw */
function bar(t) {
  const L = ctx.TallyLabels, calls = { record: [], changed: 0, render: 0 };
  L.reset();
  L.mount({ table: () => t, record: l => calls.record.push(l), changed: () => calls.changed++, render: () => calls.render++, focus: () => {} }, { rows: { addEventListener() {} }, bar: null });
  return { L, calls };
}

test('step 2: Copy to all copies the ticked rows of the open column, and only those, to every column in use; it is one step for Undo', () => {
  const t = filled(), { L, calls } = bar(t);
  L.start(0);
  assert.deepEqual(plain(L.state()), { active: true, open: 0, picked: [], ticks: { holds: false, one: true, measured: true, unit: true, sort: true, dmeasured: false, species: true, strain: true, started: true, kept: true, by: false, notes: false } });
  L.setTick('kept', false); L.setTick('holds', true);
  L.copyAll();
  assert.deepEqual(shown(t, 'species'), ['Mus musculus', 'Mus musculus (grey)', 'Mus musculus (grey)', 'Mus musculus (grey)', 'Mus musculus (grey)']);
  assert.deepEqual(shown(t, 'kept'), ['Room 2, rack 1', '', '', '', ''], 'a row that is not ticked is not copied');
  assert.deepEqual(shown(t, 'holds').slice(1), new Array(4).fill('The ID of each mouse (grey)'), 'a row the user ticks is copied');
  assert.deepEqual([plain(calls.record), calls.changed], [['Copy labels'], 1]);
});

test('step 2: Ctrl and click selects several columns (never the open one), a plain click opens a column and clears them; Copy to selected copies to the selected ones only', () => {
  const t = filled(), { L, calls } = bar(t);
  L.start(0);
  L.pick(2, true); L.pick(3, true); L.pick(4, true); L.pick(0, true);
  assert.deepEqual(plain(L.state().picked), [2, 3, 4]);
  L.pick(3, true); assert.deepEqual(plain(L.state().picked), [2, 4], 'a second Ctrl and click takes a column out');
  L.pick(3, true);
  assert.equal(L.state().open, 0, 'selecting does not open');
  X.setLabel(t, 3, 'kept', 'Room 5');
  L.copySelected();
  assert.deepEqual(shown(t, 'one'), ['mouse', '', 'mouse (grey)', 'mouse (grey)', 'mouse (grey)']);
  assert.deepEqual(shown(t, 'kept'), ['Room 2, rack 1', '', 'Room 2, rack 1 (grey)', 'Room 2, rack 1 (grey)', 'Room 2, rack 1 (grey)']);
  assert.deepEqual(shown(t, 'holds'), ['The ID of each mouse', '', '', '', ''], 'This column holds is not ticked');
  assert.deepEqual(plain(calls.record), ['Copy labels']);
  L.pick(1, false);
  assert.deepEqual(plain([L.state().open, L.state().picked]), [1, []]);
  L.done(); assert.equal(L.state().active, false);
});

/* ---------- step 3: the field of research (field.js), without a page ---------- */

function fieldCtx(stored, packs) {
  const mem = new Map(Object.entries(stored || {}));
  const c = load(['i18n.js', 'field.js'], { localStorage: { getItem: k => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)) } });
  c.OSCAIL_FIELD_TREE = FIELD_TREE;
  c.TRIAL_PACKS = packs || Object.fromEntries(['cells', 'education', 'flies', 'mice', 'plants', 'psychology', 'silk-materials', 'silkworms', 'sports'].map(id => [id, { id, name: id[0].toUpperCase() + id.slice(1) }]));
  return { F: c.TallyField, mem, c };
}

test('step 3: the fields are the ones of FLOW version 6, grouped as there', () => {
  const { F } = fieldCtx();
  assert.deepEqual(plain(F.GROUPS.map(g => [g.name, g.subs.map(x => x[1])])), [
    ['Life sciences', ['Animals', 'Plants', 'Cells', 'Microbes', 'Ecology']],
    ['Medicine and health', []],
    ['Physical sciences and engineering', ['Chemistry', 'Physics', 'Earth and space', 'Materials', 'Engineering']],
    ['Social sciences', ['Psychology', 'Education', 'Economics', 'Sociology']],
    ['Humanities', ['Linguistics, including corpus linguistics', 'Other']],
    ['Something else', []]]);
});

test('step 3: asked once: needed when nothing is kept; not after a choice, nor after Skip; a damaged record counts as nothing', () => {
  const a = fieldCtx(); assert.equal(a.F.need(), true); assert.equal(a.F.label(), ''); assert.equal(a.F.living(), false);   /* Proposed 1 Dec 2026 (see tally/docs/design/raw/2026-12-01-daniel-primary-field-first-box-text-species-not-for-most-fields-design-stage-table-session_01UZiJVChbFxZjhVNA3FtfKu.txt) (chooser-b, for the manager's yes) on Daniel's words: "Species and Strain are not offered by default: most fields do not use them, they are mostly biology" (raw/2026-12-01-daniel-primary-field-first-box-text-species-not-for-most-fields-design-stage-table-session_01UZiJVChbFxZjhVNA3FtfKu.txt) */
  a.F.choose('life.animals');
  /* Changed 1 Dec 2026 on Daniel's words: two levels, domain and panel, with the study under the panel (raw/2026-12-01-daniel-1-yes-users-add-own-with-ai-prompt-and-file-move-on-session_01UZiJVChbFxZjhVNA3FtfKu.txt, "1 yes"); the old six-field pin is replaced, not removed. */
  assert.equal(a.F.need(), false); assert.equal(a.F.label(), 'Integrative Biology');
  /* Changed 1 Dec 2026 on Daniel's words: two levels, domain and panel, with the study under the panel (raw/2026-12-01-daniel-1-yes-users-add-own-with-ai-prompt-and-file-move-on-session_01UZiJVChbFxZjhVNA3FtfKu.txt, "1 yes"); the old six-field pin is replaced, not removed. */
  assert.deepEqual(JSON.parse(a.mem.get('tally.field')), { v: 2, fields: ['LS2'], skipped: false });
  const again = fieldCtx(Object.fromEntries(a.mem)); assert.equal(again.F.need(), false); assert.equal(again.F.chosen().name, 'Integrative Biology');
  const s = fieldCtx(); s.F.skip(); assert.equal(s.F.need(), false); assert.equal(s.F.label(), '');
  /* Changed 1 Dec 2026 on Daniel's words: two levels, domain and panel, with the study under the panel (raw/2026-12-01-daniel-1-yes-users-add-own-with-ai-prompt-and-file-move-on-session_01UZiJVChbFxZjhVNA3FtfKu.txt, "1 yes"); the old six-field pin is replaced, not removed. */
  assert.deepEqual(JSON.parse(s.mem.get('tally.field')), { v: 2, fields: [], skipped: true });
  for (const bad of ['{', '7', '{"v":1,"field":"<b>"}', '{"v":2,"field":"life.animals"}', '{"v":1,"field":["life.animals"]}', 'null']) {
    const b = fieldCtx({ 'tally.field': bad }); assert.equal(b.F.need(), true, bad); assert.equal(b.F.label(), '', bad);
  }
  /* Changed 1 Dec 2026 on Daniel's words: two levels, domain and panel, with the study under the panel (raw/2026-12-01-daniel-1-yes-users-add-own-with-ai-prompt-and-file-move-on-session_01UZiJVChbFxZjhVNA3FtfKu.txt, "1 yes"); the old six-field pin is replaced, not removed. */
  a.F.choose('nonsense'); assert.equal(a.F.chosen().name, 'Integrative Biology', 'an unknown field is not kept');
});

test('step 3: the question packs are reused where a field is one of them: one pack starts the new sheet with its words, several or none leave the pack to be asked', () => {
  const map = id => { const x = fieldCtx(); x.F.choose(id); return plain(x.F.packs()); };
  /* Changed 1 Dec 2026 on Daniel's words: two levels, domain and panel, with the study under the panel (raw/2026-12-01-daniel-1-yes-users-add-own-with-ai-prompt-and-file-move-on-session_01UZiJVChbFxZjhVNA3FtfKu.txt, "1 yes"); the old six-field pin is replaced, not removed. */
  assert.deepEqual([map('life.plants'), map('life.cells'), map('social.psychology'), map('social.education')], [['plants'], ['cells'], ['psychology'], ['education']]);
  /* Changed 1 Dec 2026 on Daniel's words: two levels, domain and panel, with the study under the panel (raw/2026-12-01-daniel-1-yes-users-add-own-with-ai-prompt-and-file-move-on-session_01UZiJVChbFxZjhVNA3FtfKu.txt, "1 yes"); the old six-field pin is replaced, not removed. */
  const several = fieldCtx(); several.F.setFields(['mice', 'flies', 'silkworms']); assert.deepEqual(plain(several.F.packs()), ['mice', 'flies', 'silkworms'], 'the old animals list is three studies ticked in order; the first is the sheet\'s pack');
  for (const id of ['life.animals', 'life.microbes', 'life.ecology', 'medicine', 'physical.chemistry', 'physical.materials', 'social.economics', 'humanities.linguistics', 'humanities.other', 'else']) assert.deepEqual(map(id), [], id);
  const p = fieldCtx(); p.F.choose('life.plants');
  assert.equal(p.F.apply('p1'), true);
  assert.deepEqual(JSON.parse(p.mem.get('tally.questions.v1.p.p1')), { visits: [], pack: 'plants', at: 1 });
  p.mem.set('tally.questions.v1.p.p2', '{"visits":[],"pack":"mice","at":3}');
  assert.equal(p.F.apply('p2'), false); assert.equal(JSON.parse(p.mem.get('tally.questions.v1.p.p2')).pack, 'mice', 'a run that exists is never replaced');
  const a = fieldCtx(); a.F.choose('life.animals'); assert.equal(a.F.apply('p1'), false); assert.equal(a.mem.has('tally.questions.v1.p.p1'), false);
  const gone = fieldCtx(null, {}); gone.F.choose('life.plants'); assert.deepEqual(plain(gone.F.packs()), [], 'a pack this build does not have is not used');
});

test('step 3: species and strain are asked of living things only; the bar names the sheet\'s pack when it has one', () => {
  const liv = id => { const x = fieldCtx(); x.F.choose(id); return x.F.living(); };
  /* Proposed 1 Dec 2026 (see tally/docs/design/raw/2026-12-01-daniel-primary-field-first-box-text-species-not-for-most-fields-design-stage-table-session_01UZiJVChbFxZjhVNA3FtfKu.txt) (chooser-b, for the manager's yes) on Daniel's words: "Species and Strain are not offered by default: most fields do not use them, they are mostly biology" (raw/2026-12-01-daniel-primary-field-first-box-text-species-not-for-most-fields-design-stage-table-session_01UZiJVChbFxZjhVNA3FtfKu.txt) */
  assert.deepEqual(['life.animals', 'life.microbes', 'medicine', 'else'].map(liv), [false, false, false, false]);   /* panels and Something else: no living study */
  assert.deepEqual(['physical.physics', 'social.psychology', 'humanities.linguistics'].map(liv), [false, false, false]);
  const x = fieldCtx({ 'tally.questions.v1.p.p9': '{"visits":[],"pack":"mice","at":1}' }); x.F.choose('physical.physics');
  x.c.TallyProjects = { currentId: () => 'p9', project: () => ({ id: 'p9' }) };
  /* Proposed 1 Dec 2026 (see tally/docs/design/raw/2026-12-01-daniel-primary-field-first-box-text-species-not-for-most-fields-design-stage-table-session_01UZiJVChbFxZjhVNA3FtfKu.txt) (API-BRIEF step 4): the chip names the sheet's own pack first, then the other ticks */
  assert.equal(x.F.label(), 'Mice · Condensed Matter Physics'); assert.equal(x.F.living(), true);
  x.c.TallyProjects = { currentId: () => 'p8', project: () => ({ id: 'p8' }) };
  /* Changed 1 Dec 2026 on Daniel's words: two levels, domain and panel, with the study under the panel (raw/2026-12-01-daniel-1-yes-users-add-own-with-ai-prompt-and-file-move-on-session_01UZiJVChbFxZjhVNA3FtfKu.txt, "1 yes"); the old six-field pin is replaced, not removed. */
  assert.equal(x.F.label(), 'Condensed Matter Physics'); assert.equal(x.F.living(), false);
});

test('a bidirectional control typed in a label is dropped: the unit gives "Weight (ml)"', () => {
  const t = pasted().t();
  X.setLabel(t, 2, 'unit', '‮ml');
  assert.deepEqual([...X.title(t, 2)], ['Weight (ml)', 'day 0']);
});
