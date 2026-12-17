// The data grid (source/web/grid.js) without a page: column insert and delete, marks and column details moving
// with their column, undo and redo; and the selection line's numbers (Stats.describe on the parsed cells) against
// R (docs/jobs/sheet-basics/selection-refs.R, SD with n - 1, blanks and "NA" left out).
// The same line as drawn in the page, and the header and row numbers staying in view: tests/grid-page.test.mjs.
// Run from tally/: node --test tests/grid.test.mjs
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
ctx.UI = { el: () => ({}) };   /* grid.js reads UI.el at load; no page is drawn here */
for (const f of ['stats.js', 'data.js', 'i18n.js', 'sheet.js', 'grid.js']) vm.runInContext(fs.readFileSync(path.join(web, f), 'utf8'), ctx, { filename: f });
const { TallyData: D, TallySheet: X, Grid: G, Stats: S } = ctx;
const REFS = JSON.parse(fs.readFileSync(path.join(here, '..', 'docs', 'jobs', 'sheet-basics', 'selection-refs.json'), 'utf8'));

/* a small sheet: A animal code, B group, C and D measurements, E = D / C x 100; marks in B, C, D, E */
function sheet() {
  const t = { name: 'cages', rows: 3, cols: [
    { name: 'Worm', cells: ['W1', 'W2', 'W3'] }, { name: 'Diet', cells: ['Leaf', 'Leaf', 'Pellet'] },
    { name: 'Cocoon (g)', cells: ['1.6', '1.7', '1.5'] }, { name: 'Shell (g)', cells: ['0.2', '0.3', '0.25'] },
    { name: 'Silk (%)', cells: ['', '', ''] }] };
  X.applyMeta(t, { cols: [{ what: 'one larva', holds: 'Animal code' }, { what: 'food', holds: 'Group' },
    { holds: 'Measurement', unit: 'gram (g)' }, { holds: 'Measurement', unit: 'gram (g)' },
    { holds: 'Calculated', unit: 'percent (%)', calc: { op: 'ratio100', a: 3, b: 2 } }], marks: {} });
  X.setMark(t, 0, 1, 'note', 'b'); X.setMark(t, 1, 2, 'out', 'c'); X.setMark(t, 2, 3, 'died', 'd'); X.setMark(t, 0, 4, 'attn', 'e');
  return t;
}
/* the page's side, as grid.js uses it: the table, setTable, and the calls it makes after a change */
function bind(t) {
  const said = [], calls = { changed: 0, columns: 0 };
  const app = { table: () => t, setTable: (o, why) => { t = o; calls.why = why; }, changed: () => calls.changed++, columnsChanged: () => calls.columns++, say: (m, k) => said.push([m, k]) };
  G._bind(app); G.reset();
  return { app, said, calls, t: () => t };
}
const plain = t => JSON.parse(JSON.stringify({ name: t.name, rows: t.rows, cols: t.cols, meta: t.meta || null }));   /* no details: undefined and null are the same */
const markAt = (t, r, c) => (X.mark(t, r, c) || {}).text;

test('insert a column: cells, column details and marks right of it move one column right', () => {
  const t = sheet(); bind(t);
  G.insertCol(2);
  assert.equal(t.cols.length, 6);
  assert.deepEqual([...t.cols.map(c => c.name)].filter((_, j) => j !== 2), ['Worm', 'Diet', 'Cocoon (g)', 'Shell (g)', 'Silk (%)']);
  assert.deepEqual([...t.cols[2].cells], ['', '', '']);
  assert.equal(t.meta.cols.length, 6);
  assert.equal(t.meta.cols[3].unit, 'gram (g)'); assert.equal(t.meta.cols[2].holds, '');
  assert.deepEqual({ ...t.meta.cols[5].calc }, { op: 'ratio100', a: 4, b: 3 }, 'the calculation follows its source columns');
  assert.equal(markAt(t, 0, 1), 'b', 'left of the insert: unchanged');
  assert.equal(markAt(t, 1, 3), 'c'); assert.equal(markAt(t, 2, 4), 'd'); assert.equal(markAt(t, 0, 5), 'e');
  assert.equal(Object.keys(t.meta.marks).length, 4);
  assert.equal(t.cols[5].cells[0], String(+(0.2 / 1.6 * 100).toFixed(6)), 'still calculated after the insert');
});

test('insert at the left edge and at the right end', () => {
  const t = sheet(); bind(t);
  G.insertCol(0);
  assert.equal(t.cols[1].name, 'Worm'); assert.equal(markAt(t, 0, 2), 'b'); assert.deepEqual({ ...t.meta.cols[5].calc }, { op: 'ratio100', a: 4, b: 3 });
  G.insertCol(t.cols.length);
  assert.equal(t.cols.length, 7); assert.deepEqual([...t.cols[6].cells], ['', '', '']); assert.equal(markAt(t, 0, 5), 'e');
});

test('delete a column: its marks go, marks right of it move left, a calculation that used it stops', () => {
  const t = sheet(); bind(t);
  G.deleteCol(2);   /* Cocoon, a source of Silk (%) */
  assert.deepEqual([...t.cols.map(c => c.name)], ['Worm', 'Diet', 'Shell (g)', 'Silk (%)']);
  assert.equal(t.meta.cols.length, 4);
  assert.equal(t.meta.cols[3].calc, null, 'its source is gone, so it is no longer calculated');
  assert.equal(markAt(t, 1, 2), undefined, 'the mark in the deleted column is gone');
  assert.equal(markAt(t, 2, 2), 'd'); assert.equal(markAt(t, 0, 3), 'e'); assert.equal(markAt(t, 0, 1), 'b');
  assert.equal(Object.keys(t.meta.marks).length, 3);
});

test('delete a column left of a calculation keeps the calculation on its sources', () => {
  const t = sheet(); bind(t);
  G.deleteCol(0);
  assert.deepEqual({ ...t.meta.cols[3].calc }, { op: 'ratio100', a: 2, b: 1 });
  assert.equal(markAt(t, 0, 0), 'b'); assert.equal(markAt(t, 1, 1), 'c');
});

test('the last column cannot be deleted; nothing changes and nothing is added to undo', () => {
  const t = { name: 'one', rows: 2, cols: [{ name: 'A', cells: ['1', '2'] }] };
  const b = bind(t), before = plain(t);
  G.deleteCol(0);
  assert.deepEqual(plain(t), before);
  assert.equal(b.said.length, 1); assert.equal(b.said[0][1], 'warn');
  G.undo();
  assert.equal(b.calls.why, undefined, 'there was nothing to undo');
});

test('undo restores exactly (cells, names, details, marks); redo does the change again exactly', () => {
  const t = sheet(), b = bind(t), before = plain(t);
  G.insertCol(1); const afterInsert = plain(b.t());
  G.deleteCol(3); const afterDelete = plain(b.t());
  G.undo(); assert.deepEqual(plain(b.t()), afterInsert);
  G.undo(); assert.deepEqual(plain(b.t()), before);
  assert.equal(b.calls.why, 'undo');
  G.redo(); assert.deepEqual(plain(b.t()), afterInsert);
  G.redo(); assert.deepEqual(plain(b.t()), afterDelete);
});

test('a new change after undo clears redo', () => {
  const t = sheet(), b = bind(t);
  G.insertCol(1); G.undo(); G.deleteCol(0);
  const now = plain(b.t()); G.redo();
  assert.deepEqual(plain(b.t()), now);
});

test('a table without details: insert and delete still work and undo', () => {
  const t = { name: 'p', rows: 2, cols: [{ name: 'A', cells: ['1', '2'] }, { name: 'B', cells: ['3', '4'] }] };
  const b = bind(t), before = plain(t);
  G.insertCol(1); assert.deepEqual([...t.cols.map(c => c.name)], ['A', 'Column 3', 'B']);
  G.deleteCol(0); assert.deepEqual([...b.t().cols.map(c => c.name)], ['Column 3', 'B']);
  G.undo(); G.undo(); assert.deepEqual(plain(b.t()), before);
});

/* FINDING (step 0, 24 Nov): grid.js:94 names a new column "Column <count + 1>", which can repeat a name already in
   the table (delete "Column 1" of three, insert: a second "Column 3"); analyses pick columns by name. */
test('a new column never repeats an existing column name', () => {
  const t = { name: 'p', rows: 1, cols: [{ name: 'Column 1', cells: [''] }, { name: 'Column 2', cells: [''] }, { name: 'Column 3', cells: [''] }] };
  bind(t);
  G.deleteCol(0); G.insertCol(0);
  const names = t.cols.map(c => c.name);
  assert.equal(new Set(names).size, names.length, `names: ${names.join(', ')}`);
});

for (const [k, r] of Object.entries(REFS)) {
  test(`selection numbers match R: ${k} (n ${r.n}; ${r.blank} blank and ${r.na} NA left out)`, () => {
    const nums = r.cells.map(D.parseNumber).filter(v => v !== null && v !== undefined);
    assert.equal(r.cells.filter(c => D.cellKind(c) === 'blank').length, r.blank);
    assert.equal(r.cells.filter(c => c === 'NA' && D.parseNumber(c) === null).length, r.na, '"NA" is not a number');
    const d = S.describe(nums), close = (a, b) => assert.ok(Math.abs(a - b) <= 1e-12 * Math.max(1, Math.abs(b)), `${a} vs R ${b}`);
    assert.equal(d.n, r.n);
    close(d.sum, r.sum); close(d.mean, r.mean);
    if (r.sd === null) assert.equal(d.sd, null); else close(d.sd, r.sd);
  });
}

/* ---------- step 1 (TS-S-22): rows inserted and deleted anywhere ---------- */
test('insert a row above: cells and marks of that row and below move down one; the new row is blank', () => {
  const t = sheet(); bind(t);
  G.insertRows(1, 1);
  assert.equal(t.rows, 4);
  assert.deepEqual([...t.cols[0].cells], ['W1', '', 'W2', 'W3']);
  assert.ok(t.cols.every(c => c.cells.length === 4));
  assert.equal(markAt(t, 0, 1), 'b', 'above the insert: unchanged');
  assert.equal(markAt(t, 2, 2), 'c'); assert.equal(markAt(t, 3, 3), 'd'); assert.equal(markAt(t, 0, 4), 'e');
  assert.equal(Object.keys(t.meta.marks).length, 4);
  assert.equal(t.cols[4].cells[1], '', 'no calculation without values');
  assert.equal(t.cols[4].cells[2], String(+(0.3 / 1.7 * 100).toFixed(6)), 'the calculation moved with its row');
});

test('insert a row below the last row, and several rows at the top', () => {
  const t = sheet(), b = bind(t);
  G.insertRows(3, 1);
  assert.equal(t.rows, 4); assert.equal(t.cols[0].cells[3], ''); assert.equal(markAt(t, 2, 3), 'd');
  G.insertRows(0, 2);
  assert.equal(b.t().rows, 6); assert.deepEqual([...t.cols[0].cells.slice(0, 3)], ['', '', 'W1']); assert.equal(markAt(t, 2, 1), 'b'); assert.equal(markAt(t, 4, 3), 'd');
});

test('delete rows in the middle: their marks go, marks below move up', () => {
  const t = sheet(); bind(t);
  G.deleteRows(1, 1);
  assert.equal(t.rows, 2);
  assert.deepEqual([...t.cols[0].cells], ['W1', 'W3']);
  assert.equal(markAt(t, 1, 2), undefined, 'the mark of the deleted row is gone');
  assert.equal(markAt(t, 1, 3), 'd'); assert.equal(markAt(t, 0, 1), 'b'); assert.equal(markAt(t, 0, 4), 'e');
  assert.equal(Object.keys(t.meta.marks).length, 3);
});

test('delete the last row, and a range past the end, safely', () => {
  const t = sheet(); bind(t);
  G.deleteRows(2, 2);
  assert.equal(t.rows, 2); assert.deepEqual([...t.cols[0].cells], ['W1', 'W2']); assert.equal(markAt(t, 2, 3), undefined);
  G.deleteRows(1, 50);
  assert.equal(t.rows, 1); assert.deepEqual([...t.cols[0].cells], ['W1']);
  const before = plain(t); G.deleteRows(5, 9);
  assert.deepEqual(plain(t), before, 'rows past the end: nothing happens');
});

test('delete all rows: one blank row is left, no marks, every column the same length', () => {
  const t = sheet(); bind(t);
  G.deleteRows(0, 2);
  assert.equal(t.rows, 1);
  assert.ok(t.cols.every(c => c.cells.length === 1 && c.cells[0] === ''));
  assert.deepEqual({ ...t.meta.marks }, {});
});

test('row insert and delete undo exactly and redo exactly', () => {
  const t = sheet(), b = bind(t), before = plain(t);
  G.insertRows(2, 1); const a1 = plain(b.t());
  G.deleteRows(0, 1); const a2 = plain(b.t());
  G.deleteRows(0, b.t().rows - 1); const a3 = plain(b.t());
  G.undo(); assert.deepEqual(plain(b.t()), a2);
  G.undo(); assert.deepEqual(plain(b.t()), a1);
  G.undo(); assert.deepEqual(plain(b.t()), before);
  G.redo(); G.redo(); G.redo(); assert.deepEqual(plain(b.t()), a3);
});

/* ---------- step 2 (TS-S-26): Ctrl+arrow to the edge of the data, Ctrl+End to the last used cell ---------- */
/* column A: 1 2 3 _ _ 6 7 _ 9 ; row 0 across: x x _ x */
const jt = () => ({ name: 'j', rows: 9, cols: [
  { name: 'A', cells: ['1', '2', '3', '', '', '6', '7', '', '9'] }, { name: 'B', cells: ['x', '', '', '', '', '', '', '', ''] },
  { name: 'C', cells: ['', '', '', '', '', '', '', '', ''] }, { name: 'D', cells: ['x', '', '', '', '', '', 'y', '', ''] }] });
test('Ctrl+Down: inside a block to its last filled cell, then to the next filled cell, then to the edge', () => {
  const t = jt(), J = (r, c, dr, dc) => [...G.jump(t, r, c, dr, dc)];
  assert.deepEqual(J(0, 0, 1, 0), [2, 0], 'last filled before the blank');
  assert.deepEqual(J(2, 0, 1, 0), [5, 0], 'next filled cell');
  assert.deepEqual(J(5, 0, 1, 0), [6, 0]);
  assert.deepEqual(J(6, 0, 1, 0), [8, 0]);
  assert.deepEqual(J(8, 0, 1, 0), [8, 0], 'already at the last row');
  assert.deepEqual(J(3, 0, 1, 0), [5, 0], 'from a blank: the next filled cell');
  assert.deepEqual(J(0, 2, 1, 0), [8, 2], 'an empty column: to the last row');
});
test('Ctrl+Up, Ctrl+Left, Ctrl+Right follow the same rule', () => {
  const t = jt(), J = (r, c, dr, dc) => [...G.jump(t, r, c, dr, dc)];
  assert.deepEqual(J(8, 0, -1, 0), [6, 0]);
  assert.deepEqual(J(6, 0, -1, 0), [5, 0]);
  assert.deepEqual(J(5, 0, -1, 0), [2, 0]);
  assert.deepEqual(J(2, 0, -1, 0), [0, 0]);
  assert.deepEqual(J(0, 0, -1, 0), [0, 0]);
  assert.deepEqual(J(0, 0, 0, 1), [0, 1]);
  assert.deepEqual(J(0, 1, 0, 1), [0, 3]);
  assert.deepEqual(J(0, 3, 0, -1), [0, 1]);
  assert.deepEqual(J(4, 1, 0, 1), [4, 3], 'an empty row: to the last column');
});
test('Ctrl+End goes to the last used row and the last used column', () => {
  assert.deepEqual([...G.lastUsed(jt())], [8, 3]);
  assert.deepEqual([...G.lastUsed({ name: 'e', rows: 2, cols: [{ name: 'A', cells: ['', ''] }] })], [0, 0], 'an empty table: the first cell');
});

/* ---------- step 3 (TS-S-29): column widths ---------- */
test('fit width: the longest value or header line of the column, plus padding', () => {
  const t = sheet(), m = (s, kind) => String(s).length * (kind === 'head' ? 10 : 8);
  t.cols[1].cells[2] = 'Pellet with a long label';
  assert.equal(G.fitWidth(t, 1, m, 12), 24 * 8 + 12, 'the long cell value');
  assert.equal(G.fitWidth(t, 0, m, 12), 'Animal code'.length * 10 + 12, 'a header line longer than every value');
  assert.equal(G.fitWidth(t, 3, m, 12), Math.max(...X.header(t, 3).map(s => s.length * 10), 5 * 8) + 12, 'values as shown (0.200, 0.250)');
});
test('a set width is kept with the column details, moves with its column, and is undoable', () => {
  const t = sheet(), b = bind(t), before = plain(t);
  G.setWidth(2, 9.5);
  assert.equal(t.meta.cols[2].width, 9.5);
  G.insertCol(0);
  assert.equal(b.t().meta.cols[3].width, 9.5, 'moved with its column');
  G.undo(); G.undo();
  assert.deepEqual(plain(b.t()), before);
});
test('stored widths: a sensible number is kept, anything else is dropped', () => {
  const t = { name: 'w', rows: 1, cols: [{ name: 'A', cells: [''] }, { name: 'B', cells: [''] }, { name: 'C', cells: [''] }] };
  X.applyMeta(t, { cols: [{ width: 7.25 }, { width: 'wide' }, { width: 1e9 }], marks: {} });
  assert.equal(t.meta.cols[0].width, 7.25);
  assert.equal('width' in t.meta.cols[1], false); assert.equal('width' in t.meta.cols[2], false);
});

/* ---------- step 4 (TS-S-30): the selection line's numbers, from the grid's own function, against R ---------- */
for (const [k, r] of Object.entries(REFS)) {
  test(`selStats matches R: ${k}, blanks and NA counted apart`, () => {
    const t = { name: k, rows: r.cells.length, cols: [{ name: 'V', cells: r.cells }, { name: 'W', cells: r.cells.map(() => '') }] };
    const s = G.selStats(t, 0, r.cells.length, 0, 0), close = (a, b) => assert.ok(Math.abs(a - b) <= 1e-12 * Math.max(1, Math.abs(b)), `${a} vs R ${b}`);
    assert.equal(s.n, r.n); assert.equal(s.blank, r.blank, 'the row past the end is not counted'); assert.equal(s.na, r.na);
    close(s.sum, r.sum); close(s.mean, r.mean);
    if (r.sd === null) assert.equal(s.sd, null); else close(s.sd, r.sd);
    assert.equal(G.selStats(t, 0, r.cells.length - 1, 0, 1).blank, r.blank + r.cells.length, 'a blank column adds its cells as blanks');
  });
}
test('selStats: text other than NA is neither a number nor a blank; na, N/A count as NA', () => {
  const t = { name: 's', rows: 5, cols: [{ name: 'V', cells: ['2', 'na', 'N/A', 'Leaf', ' '] }] };
  const s = G.selStats(t, 0, 4, 0, 0);
  assert.deepEqual([s.n, s.na, s.blank, s.text], [1, 2, 1, 1]);
});

/* ---------- step 5 (TS-S-31): a value of the wrong kind is shown, never blocked or changed ---------- */
test('text in a measurement column and a group label that differs only by case or spaces are found', () => {
  const t = sheet();
  t.rows = 6; for (const c of t.cols) while (c.cells.length < 6) c.cells.push('');
  t.cols[1].cells.splice(0, 6, 'Leaf', 'Leaf', 'Pellet', 'leaf ', 'Pel  let', 'Pellet');
  t.cols[2].cells.splice(0, 6, '1.6', 'heavy', '1.5', 'NA', '', '1,7');
  const stored = JSON.stringify(t.cols);
  const g = X.misfits(t, 1), m = X.misfits(t, 2);
  assert.deepEqual([0, 1, 2, 3, 4, 5].map(r => g(r) && g(r).kind), [null, null, null, 'variant', 'variant', null]);
  assert.equal(g(3).like, 'Leaf'); assert.equal(g(4).like, 'Pellet');
  assert.deepEqual([0, 1, 2, 3, 4, 5].map(r => m(r) && m(r).kind), [null, 'text', null, null, null, D.parseNumber('1,7') === null ? 'text' : null], 'NA and blanks are fine');
  assert.equal(X.misfits(t, 0)(1), null, 'other columns are not checked');
  assert.equal(JSON.stringify(t.cols), stored, 'checking changes nothing');
  X.recalc(t); assert.deepEqual([...t.cols[1].cells], ['Leaf', 'Leaf', 'Pellet', 'leaf ', 'Pel  let', 'Pellet']); assert.equal(t.cols[2].cells[1], 'heavy');
});
test('a wrong-kind value can still be pasted and is stored exactly as pasted', () => {
  const t = sheet(); bind(t);
  G.paste('W1\tleaf \theavy');
  assert.deepEqual([t.cols[0].cells[0], t.cols[1].cells[0], t.cols[2].cells[0]], ['W1', 'leaf ', 'heavy']);
  assert.equal(X.misfits(t, 2)(0).kind, 'text'); assert.equal(X.misfits(t, 1)(0).kind, 'variant');
});
test('bidirectional controls pasted or in a pasted title are dropped; Arabic letters and numbers stay', () => {
  const t = sheet(); bind(t);
  G.paste('A‮\t5\nالدواء‬\t‏6');
  assert.deepEqual([t.cols[0].cells[0], t.cols[1].cells[0], t.cols[0].cells[1], t.cols[1].cells[1]], ['A', '5', 'الدواء‬'.replace('‬', ''), '\u200F6']);   /* a cell that would read as a number once cleaned stays as typed */
  assert.equal(D.stripBidi('Gr⁦oup'), 'Group'); assert.equal(D.stripBidi('الدواء'), 'الدواء'); assert.equal(D.stripBidi(5), 5);
  const h = D.tableFromRows([['⁦', 'x'], ['1', '2']]); assert.equal(h.cols[0].name, 'Column 1');
});
test('a pasted cell that would read as a number once cleaned stays as typed', () => {
  const t = sheet(); bind(t);
  G.paste('‮12\tA⁦');
  assert.deepEqual([t.cols[0].cells[0], t.cols[1].cells[0]], ['‮12', 'A']);
  assert.equal(D.stripBidiCell('‮12'), '‮12'); assert.equal(D.stripBidiCell('x‮'), 'x');
});
