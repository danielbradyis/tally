// From a workbook read by TallyExcel.readXlsx to a Tally table, without a page (job project-d-3).
// Step 0: the reader's entry point as app.js will call it. Step 3: which sheet opens and what text each cell becomes
// (TallyData.workbookTable in source/web/data.js). The page itself: tests/open-file-page.test.mjs.
// All data are invented. Run from tally/: node --test tests/open-xlsx.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { webcrypto } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url)), web = path.join(here, '..', 'source', 'web');
const ctx = vm.createContext({ console, TextDecoder, DecompressionStream, crypto: webcrypto });
ctx.globalThis = ctx;
for (const f of ['stats.js', 'data.js', 'i18n.js', 'excel-xlsx.js']) vm.runInContext(fs.readFileSync(path.join(web, f), 'utf8'), ctx, { filename: f });
const X = ctx.TallyExcel, D = ctx.TallyData, j = v => JSON.parse(JSON.stringify(v));
const fixture = name => fs.readFileSync(path.join(here, 'fixtures', 'excel', name));

/* ---------- step 0: the entry point as it is ---------- */

test('step 0: readXlsx takes the bytes a picked file gives (a Uint8Array or an ArrayBuffer) and its name, and gives sheets of cells', async () => {
  const buf = fixture('libre.xlsx'), bytes = new Uint8Array(buf);
  for (const input of [bytes, bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)]) {
    const r = await X.readXlsx(input, { name: 'C:\\data\\libre.xlsx' });
    assert.equal(r.ok, true, r.message);
    assert.deepEqual([r.kind, r.file.name, r.file.size, r.sheets.length > 0], ['xlsx', 'libre.xlsx', buf.length, true]);
    const c = r.sheets[0].cells[0];
    assert.deepEqual(j([c.row, c.col, c.type, c.value]), [0, 0, 'text', 'group']);
  }
});

test('step 0: readXlsx never throws: text, nothing and an old .xls are refused with a code and a plain sentence', async () => {
  for (const input of [new TextEncoder().encode('Diet,Mass\nLeaf,1\n'), new Uint8Array(0), new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0, 0, 0, 0]), null, 'text']) {
    const r = await X.readXlsx(input, { name: 'x.xlsx' });
    assert.equal(r.ok, false);
    assert.ok(typeof r.code === 'string' && r.code && typeof r.message === 'string' && r.message.length > 10 && !/[{}]/.test(r.message), JSON.stringify(r));
  }
});

/* ---------- step 3: from the reader's workbook to a table ---------- */

const cell = (row, col, type, value, more) => Object.assign({ row, col, type, value }, more || {});
const sheet = (name, cells, more) => Object.assign({ name, index: 0, hidden: false, state: 'visible', kind: 'worksheet', rows: 0, cols: 0, cells, merged: [], hiddenRows: [], hiddenCols: [] }, more || {});
const shape = w => w && j({ sheet: w.sheet, others: w.others, hidden: w.hidden, name: w.table.name, rows: w.table.rows, cols: w.table.cols.map(c => [c.name, ...c.cells]) });

test('every kind of cell becomes the text a CSV would hold: text as written, a number that reads back the same, dates, TRUE and FALSE, Excel’s error text, nothing for an empty cell', () => {
  const w = D.workbookTable({ sheets: [sheet('S', [
    cell(0, 0, 'text', 'Kind'), cell(0, 1, 'text', 'Value'),
    cell(1, 0, 'text', '  spaces kept  '), cell(1, 1, 'number', 0.1 + 0.2),
    cell(2, 0, 'text', '=1+1'), cell(2, 1, 'number', -1.5e-7),
    cell(3, 0, 'text', 'line one\nline two'), cell(3, 1, 'number', 1e21),
    cell(4, 0, 'text', '00123'), cell(4, 1, 'date', '2026-11-28', { part: 'date', serial: 46354 }),
    cell(5, 0, 'boolean', true), cell(5, 1, 'date', '2026-11-28T09:15:00', { part: 'datetime', serial: 46354.38 }),
    cell(6, 0, 'boolean', false), cell(6, 1, 'date', '09:15:00', { part: 'time', serial: 0.38 }),
    cell(7, 0, 'error', '#DIV/0!'), cell(7, 1, 'number', 42, { formula: true }),
    cell(8, 0, 'empty', null), cell(8, 1, 'number', 0),
  ])] }, 'book');
  assert.deepEqual(shape(w), { sheet: 'S', others: 0, hidden: false, name: 'book', rows: 8, cols: [
    ['Kind', '  spaces kept  ', '=1+1', 'line one\nline two', '00123', 'TRUE', 'FALSE', '#DIV/0!', ''],
    ['Value', '0.30000000000000004', '-1.5e-7', '1e+21', '2026-11-28', '2026-11-28T09:15:00', '09:15:00', '42', '0']] });
  for (const c of w.table.cols) for (const v of c.cells) assert.equal(typeof v, 'string');
  for (const v of [0.1 + 0.2, -1.5e-7, 1e21, 5e-324, 123456789.1234568]) assert.equal(Number(D.workbookTable({ sheets: [sheet('S', [cell(0, 0, 'text', 'x'), cell(1, 0, 'number', v)])] }).table.cols[0].cells[0]), v);
});

test('cells keep their place: an empty row and column before the data stay, gaps are empty cells, empty cells after the data are not part of the table', () => {
  const w = D.workbookTable({ sheets: [sheet('S', [cell(2, 1, 'text', 'Mass'), cell(3, 1, 'number', 5), cell(5, 3, 'number', 7), cell(9, 9, 'empty', null), cell(8, 8, 'text', '')])] });
  assert.deepEqual(shape(w).cols, [['Column 1', '', '', '', '', '', ''], ['Column 2', '', '', 'Mass', '5', '', ''], ['Column 3', '', '', '', '', '', ''], ['Column 4', '', '', '', '', '', '7']]);
});

test('which sheet: the first that is shown, is a sheet of cells and holds a value; hidden sheets, chart sheets and empty sheets are passed over; none at all gives null', () => {
  const data = n => [cell(0, 0, 'text', n), cell(1, 0, 'number', 1)];
  const book = { sheets: [sheet('Hidden', data('h'), { hidden: true, state: 'hidden' }), sheet('Very', data('v'), { hidden: true, state: 'veryHidden' }), sheet('Chart', [], { kind: 'chart' }), sheet('Blank', []), sheet('OnlyEmpty', [cell(0, 0, 'empty', null)]), sheet('Data', data('d')), sheet('Later', data('l'))] };
  assert.deepEqual(shape(D.workbookTable(book, 'b')), { sheet: 'Data', others: 6, hidden: false, name: 'b', rows: 1, cols: [['d', '1']] });
  assert.equal(D.workbookTable({ sheets: book.sheets.slice(0, 5) }), null);
  for (const none of [null, {}, { sheets: [] }, { sheets: [null, {}, { kind: 'worksheet' }] }]) assert.equal(D.workbookTable(none), null);
});

test('rows or columns hidden in Excel are part of the table, and the table says it has some', () => {
  const cells = [cell(0, 0, 'text', 'a'), cell(0, 1, 'text', 'b'), cell(1, 0, 'number', 1), cell(1, 1, 'number', 2), cell(2, 0, 'number', 99), cell(2, 1, 'number', 3)];
  const rowsHidden = D.workbookTable({ sheets: [sheet('S', cells, { hiddenRows: [2] })] }), colsHidden = D.workbookTable({ sheets: [sheet('S', cells, { hiddenCols: [[1, 1]] })] });
  assert.deepEqual(shape(rowsHidden).cols, [['a', '1', '99'], ['b', '2', '3']]);
  assert.deepEqual([rowsHidden.hidden, colsHidden.hidden, D.workbookTable({ sheets: [sheet('S', cells)] }).hidden], [true, true, false]);
  assert.equal(D.workbookTable({ sheets: [sheet('S', cells, { hiddenRows: [500], hiddenCols: [[40, 16383]] })] }).hidden, false, 'hidden rows and columns beyond the data are no part of it');
});

test('a sheet too large for a Tally table is refused in plain words before any table is built', () => {
  const far = D.workbookTable.bind(null, { sheets: [sheet('S', [cell(0, 0, 'text', 'a'), cell(1048575, 16383, 'number', 1)])] });
  assert.throws(far, e => e.plain === true && /columns|cells/.test(e.message));
  const tall = D.workbookTable.bind(null, { sheets: [sheet('S', [cell(0, 0, 'text', 'a'), cell(1048575, D.LIMITS.cols - 1, 'number', 1)])] });
  if ((1048576 * D.LIMITS.cols) > D.LIMITS.cells) assert.throws(tall, e => e.plain === true && /cells/.test(e.message));
});

test('the reader and the table together, on the fixtures: every cell of the opened sheet is the text of the value openpyxl read from the same file', async () => {
  const EXPECTED = JSON.parse(fs.readFileSync(path.join(here, 'fixtures', 'excel', 'expected.json'), 'utf8'));
  const colName = c => { let s = ''; for (c += 1; c > 0; c = Math.floor((c - 1) / 26)) s = String.fromCharCode(65 + (c - 1) % 26) + s; return s; };
  let compared = 0;
  for (const file of ['libre.xlsx', 'written.xlsx']) {
    const r = await X.readXlsx(new Uint8Array(fixture(file)), { name: file });
    assert.equal(r.ok, true, r.message);
    const w = D.workbookTable(r, file), rows = [w.table.cols.map(c => c.name), ...Array.from({ length: w.table.rows }, (_, i) => w.table.cols.map(c => c.cells[i]))];
    const exp = EXPECTED[file].sheets.find(s => s.name === w.sheet) || EXPECTED[file].sheets[0];
    for (const [ref, e] of Object.entries(exp.cells)) {
      const m = /^([A-Z]+)(\d+)$/.exec(ref), row = Number(m[2]) - 1, col = w.table.cols.findIndex((_, i) => colName(i) === m[1]);
      if (col < 0 || row >= rows.length) continue;
      const got = rows[row][col];
      /* the first row is the column names (trimmed, as for a CSV); openpyxl leaves Excel's _xHHHH_ escapes as written, the reader undoes them (excel-e log) */
      if (e.type === 'text') { if (row > 0 && !/_x[0-9A-Fa-f]{4}_/.test(e.value)) { assert.equal(got, e.value, `${file} ${ref}`); compared++; } }
      else if (e.type === 'number') { assert.equal(Number(got), e.value, `${file} ${ref}`); compared++; }
      else if (e.type === 'boolean') { assert.equal(got, e.value ? 'TRUE' : 'FALSE', `${file} ${ref}`); compared++; }
    }
  }
  assert.ok(compared >= 20, 'cells compared: ' + compared);
});
