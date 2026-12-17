// Opening a file on the real page (job project-d-3): the one open path of app.js (the file picker, a dropped file),
// for a CSV as before and for an Excel .xlsx workbook through TallyExcel.readXlsx (source/web/excel-xlsx.js).
// Step 0 tests say what the page did before this job; the fault found there (an .xlsx opened as a table of
// unreadable text) is the permanent test "an .xlsx never opens as text".
// All data are invented. Run from tally/: node build.mjs && node --test tests/open-file-page.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { dashFirst } from './start-dashboard.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const PAGE = pathToFileURL(path.join(here, '..', 'Tally.html')).href;
const { chromium } = createRequire(import.meta.url)('playwright');
const fixture = name => fs.readFileSync(path.join(here, 'fixtures', 'excel', name));
const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

/* a small workbook written here (stored or packed entries), so the test chooses every cell */
function zip(files) {
  const locals = [], cds = []; let pos = 0;
  for (const f of files) {
    const data = Buffer.from(f.data, 'utf8'), name = Buffer.from(f.name, 'utf8'), body = zlib.deflateRawSync(data), crc = zlib.crc32(data);
    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(8, 8); lh.writeUInt32LE(crc, 14); lh.writeUInt32LE(body.length, 18); lh.writeUInt32LE(data.length, 22); lh.writeUInt16LE(name.length, 26);
    const cd = Buffer.alloc(46);
    cd.writeUInt32LE(0x02014b50, 0); cd.writeUInt16LE(20, 4); cd.writeUInt16LE(20, 6); cd.writeUInt16LE(8, 10); cd.writeUInt32LE(crc, 16); cd.writeUInt32LE(body.length, 20); cd.writeUInt32LE(data.length, 24); cd.writeUInt16LE(name.length, 28); cd.writeUInt32LE(pos, 42);
    locals.push(lh, name, body); cds.push(cd, name); pos += 30 + name.length + body.length;
  }
  const cdBuf = Buffer.concat(cds), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10); end.writeUInt32LE(cdBuf.length, 12); end.writeUInt32LE(pos, 16);
  return Buffer.concat([...locals, cdBuf, end]);
}
const NS = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/';
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const col = c => String.fromCharCode(65 + c);
/* sheets: [{ name, state, rows: [[cell]], hiddenRows: [row] }]; a cell is text, a number, or null for no cell */
export function workbook(sheets) {
  const xml = s => `<?xml version="1.0" encoding="UTF-8"?><worksheet ${NS}><sheetData>${s.rows.map((r, i) => `<row r="${i + 1}"${(s.hiddenRows || []).includes(i) ? ' hidden="1"' : ''}>${r.map((v, c) => v === null ? '' : typeof v === 'number' ? `<c r="${col(c)}${i + 1}"><v>${v}</v></c>` : `<c r="${col(c)}${i + 1}" t="inlineStr"><is><t xml:space="preserve">${esc(v)}</t></is></c>`).join('')}</row>`).join('')}</sheetData></worksheet>`;
  return zip([
    { name: '_rels/.rels', data: `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}officeDocument" Target="xl/workbook.xml"/></Relationships>` },
    { name: 'xl/workbook.xml', data: `<workbook ${NS}><sheets>${sheets.map((s, i) => `<sheet name="${esc(s.name)}" sheetId="${i + 1}"${s.state ? ` state="${s.state}"` : ''} r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>` },
    { name: 'xl/_rels/workbook.xml.rels', data: `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((s, i) => `<Relationship Id="rId${i + 1}" Type="${REL}worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}</Relationships>` },
    ...sheets.map((s, i) => ({ name: `xl/worksheets/sheet${i + 1}.xml`, data: xml(s) })),
  ]);
}
const HOSTILE = '<img src=x onerror="window.__hit=1">';
const DIETS = [['Diet', 'Mass (mg)', HOSTILE], ['Leaf', 101.5, 'a'], ['Leaf', 99.25, 'b'], ['Pellet', 0.30000000000000004, 'c'], ['Pellet', 120, '=1+1']];

async function open(b) {
  const c = await b.newContext({ viewport: { width: 1440, height: 900 } });
  const p = await c.newPage(), errors = [];
  p.on('pageerror', e => errors.push(String(e))); p.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  p.on('dialog', d => d.accept());
  await (await dashFirst(p)).goto(PAGE);
  return { p, errors };
}
const pick = async (p, name, buffer, mimeType = 'text/csv') => { await p.setInputFiles('#fileIn', { name, mimeType, buffer }); await p.waitForFunction(() => !document.getElementById('msg').hidden, null, { timeout: 30000 }); };
/* the open table without the empty rows and columns the Datasheet adds around it for typing */
const table = p => p.evaluate(() => { const t = window.TallyApp.table(); if (!t) return null;
  let rows = t.rows; while (rows > 0 && t.cols.every(c => (c.cells[rows - 1] || '') === '')) rows--;
  const cols = t.cols.map(c => [c.name, ...c.cells.slice(0, rows)]); while (cols.length && /^Column \d+$/.test(cols[cols.length - 1][0]) && cols[cols.length - 1].slice(1).every(v => v === '')) cols.pop();
  return { name: t.name, rows, cols }; });
const said = p => p.evaluate(() => { const m = document.getElementById('msg'); return [m.className, m.textContent]; });

/* ---------- step 0: the open path before this job ---------- */

test('step 0: a CSV picked through the page’s file input opens as a table on the Datasheet, in a project of its own, and the page says so', async () => {
  const b = await chromium.launch();
  try {
    const { p, errors } = await open(b);
    assert.equal(await p.evaluate(() => document.getElementById('fileIn').type), 'file');
    await pick(p, 'diets.csv', Buffer.from('Diet,Mass (mg)\nLeaf,101.5\nLeaf,99.25\nPellet,118\n'));
    assert.deepEqual(await table(p), { name: 'diets', rows: 3, cols: [['Diet', 'Leaf', 'Leaf', 'Pellet'], ['Mass (mg)', '101.5', '99.25', '118']] });
    assert.equal(await p.evaluate(() => document.getElementById('data').hidden), false);
    const pr = await p.evaluate(() => { const x = window.TallyProjects.project(); return x ? [x.name, x.sheet && x.sheet.csv.split(/\r?\n/)[1]] : null; });
    /* one more empty column shows since the columns are narrower (changed 5 Dec 2026 on Daniel's words, design/raw/2026-12-05-daniel-no-row-number-fallback-same-width-smaller-cells-preview-cost-session_01UZiJVCuHyTSv8Uu18GMX1r.txt: "Just make them smaller") */
    const shownCols = await p.evaluate(() => window.TallyApp.table().cols.length);   /* as many as the Datasheet shows (narrower columns since 8 Dec 2026) */
    assert.deepEqual(pr, ['diets', 'Leaf,101.5' + ','.repeat(shownCols - 2)], 'the project keeps the sheet, with the empty columns the Datasheet shows');
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('step 0: a file the page cannot read as a table is refused in words and no table opens', async () => {
  const b = await chromium.launch();
  try {
    const { p } = await open(b);
    await pick(p, 'wide.csv', Buffer.from(Array.from({ length: 20000 }, (_, i) => i).join(',') + '\n'));
    const [kind, text] = await said(p);
    assert.equal(kind, 'msg-error');
    assert.match(text, /^Could not open wide\.csv: /);
    assert.equal(await table(p), null);
  } finally { await b.close(); }
});

test('the page tells the size of the file’s own table (found in step 0: a file of 3 rows and 2 columns was announced as "26 rows, 7 columns", the empty rows and columns of the Datasheet counted in)', async () => {
  const b = await chromium.launch();
  try {
    const { p } = await open(b);
    await pick(p, 'diets.csv', Buffer.from('Diet,Mass (mg)\nLeaf,101.5\nLeaf,99.25\nPellet,118\n'));
    assert.deepEqual(await said(p), ['msg-info', 'Opened diets.csv: 3 rows, 2 columns.']);
  } finally { await b.close(); }
});

/* ---------- the fault found in step 0, and the Excel reader on the page (step 3) ---------- */

test('an .xlsx never opens as text: the cells of its first sheet with data are the table (found in step 0: it opened as rows of unreadable characters)', async () => {
  const b = await chromium.launch();
  try {
    const { p, errors } = await open(b);
    await pick(p, 'diets.xlsx', workbook([{ name: 'Weights', rows: DIETS }]), XLSX);
    const t = await table(p);
    assert.ok(t, 'a table opened');
    assert.ok(!JSON.stringify(t).includes('PK'), 'no zip bytes in a cell');
    assert.deepEqual(t, { name: 'diets', rows: 4, cols: [['Diet', 'Leaf', 'Leaf', 'Pellet', 'Pellet'], ['Mass (mg)', '101.5', '99.25', '0.30000000000000004', '120'], [HOSTILE, 'a', 'b', 'c', '=1+1']] });
    assert.deepEqual(await said(p), ['msg-info', 'Opened diets.xlsx: 4 rows, 3 columns.']);
    assert.equal(await p.evaluate(() => document.getElementById('data').hidden), false);
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('text from an .xlsx reaches the page as text, never as markup: a column name, a cell, a sheet name and the file name', async () => {
  const b = await chromium.launch();
  try {
    const { p, errors } = await open(b);
    await pick(p, '<img src=x onerror="window.__hit=2">.xlsx', workbook([{ name: 'Empty', rows: [] }, { name: '<svg onload="window.__hit=3">', rows: [[HOSTILE, 'n'], [HOSTILE, 1]] }, { name: 'More', rows: [['a'], [1]] }]), XLSX);
    await p.waitForTimeout(300);
    assert.equal(await p.evaluate(() => window.__hit), undefined, 'nothing from the file ran');
    assert.equal(await p.evaluate(() => document.querySelectorAll('img[src="x"], svg[onload]').length), 0, 'no element was made from the file’s text');
    const [, text] = await said(p);
    assert.ok(text.includes('<svg onload="window.__hit=3">'), 'the sheet name is shown as written: ' + text);
    assert.equal((await table(p)).cols[0][0], HOSTILE);
    /* every page of the project that shows the sheet's words */
    for (const v of ['data', 'plan', 'result', 'figures', 'report']) { await p.evaluate(v => window.TallyApp.show(v), v); await p.waitForTimeout(250); }
    assert.equal(await p.evaluate(() => window.__hit), undefined);
    assert.equal(await p.evaluate(() => document.querySelectorAll('img[src="x"], svg[onload]').length), 0);
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('a workbook with several sheets: the first shown sheet that holds data opens, a hidden one is passed over, and the page says which sheet it was', async () => {
  const b = await chromium.launch();
  try {
    const { p, errors } = await open(b);
    await pick(p, 'three.xlsx', workbook([{ name: 'Secret', state: 'hidden', rows: [['h'], [1]] }, { name: 'Blank', rows: [] }, { name: 'Weights', rows: [['Mass'], [2], [3]] }, { name: 'Later', rows: [['z'], [9]] }]), XLSX);
    assert.deepEqual(await table(p), { name: 'three', rows: 2, cols: [['Mass', '2', '3']] });
    assert.deepEqual(await said(p), ['msg-warn', 'Opened three.xlsx: 2 rows, 1 column. Tally opened the sheet Weights; the workbook has 3 other sheets.']);
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('the reader’s own fixtures open on the page with the values Excel saved (dates as text, formulas by their value)', async () => {
  const b = await chromium.launch();
  try {
    const { p, errors } = await open(b);
    await pick(p, 'libre.xlsx', fixture('libre.xlsx'), XLSX);
    const t = await table(p);
    assert.deepEqual(t.cols.slice(0, 4).map(c => c.slice(0, 3)), [['group', 'control', 'treated'], ['dose', '0', '10'], ['weight', '12.5', '14.75'], ['ratio', '6.25', '7.375']]);
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('a file that is not a readable workbook is refused in the reader’s words and the open table stays', async () => {
  const b = await chromium.launch();
  try {
    const { p, errors } = await open(b);
    await pick(p, 'diets.csv', Buffer.from('Diet,Mass\nLeaf,1\n'));
    const before = await table(p);
    await p.evaluate(() => { document.getElementById('msg').hidden = true; });
    const cut = workbook([{ name: 'S', rows: DIETS }]);
    await pick(p, 'cut.xlsx', cut.subarray(0, cut.length - 40), XLSX);
    const [kind, text] = await said(p);
    assert.equal(kind, 'msg-error');
    assert.match(text, /^Could not open cut\.xlsx: \S/);
    assert.ok(!/[{}]|undefined|\[object/.test(text), text);
    assert.deepEqual(await table(p), before);
    await p.evaluate(() => { document.getElementById('msg').hidden = true; });
    await pick(p, 'none.xlsx', workbook([{ name: 'Blank', rows: [] }]), XLSX);
    assert.deepEqual(await said(p), ['msg-warn', 'none.xlsx has no sheet with data in it.']);
    assert.deepEqual(await table(p), before);
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('the file picker offers .xlsx beside CSV and TSV, and a dropped .xlsx opens the same way', async () => {
  const b = await chromium.launch();
  try {
    const { p, errors } = await open(b);
    assert.ok((await p.evaluate(() => document.getElementById('fileIn').accept)).split(',').includes('.xlsx'));
    const bytes = [...workbook([{ name: 'S', rows: [['Mass'], [5]] }])];
    await p.evaluate(([bytes, type]) => { const dt = new DataTransfer(); dt.items.add(new File([new Uint8Array(bytes)], 'dropped.xlsx', { type }));
      window.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true })); }, [bytes, XLSX]);
    await p.waitForFunction(() => !!window.TallyApp.table(), null, { timeout: 30000 });
    assert.deepEqual(await table(p), { name: 'dropped', rows: 1, cols: [['Mass', '5']] });
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('a row hidden in Excel is part of the table and the page says so; the names the page keeps things under are all on the fixed list', async () => {
  const b = await chromium.launch();
  try {
    const { p, errors } = await open(b);
    await pick(p, 'hidden.xlsx', workbook([{ name: 'S', rows: [['Mass'], [1], [99], [3]], hiddenRows: [2] }]), XLSX);
    assert.deepEqual(await table(p), { name: 'hidden', rows: 3, cols: [['Mass', '1', '99', '3']] });
    assert.deepEqual(await said(p), ['msg-warn', 'Opened hidden.xlsx: 3 rows, 1 column. Rows or columns hidden in Excel are shown here.']);
    for (const v of ['plan', 'data', 'result', 'report', 'data']) { await p.evaluate(v => window.TallyApp.show(v), v); await p.waitForTimeout(300); }
    await p.evaluate(() => { window.TallyApp.changed(); window.TallyProjects.save(); });
    await p.waitForTimeout(1200);   // past the recovery copy and the shell's save
    const keys = await p.evaluate(() => Object.keys(localStorage));
    const FIXED = /^tally\.(projects|textsize|prefs|recovery|labelrows|titlerow|field|panels|figures\.looks|questions\.session\.v1|panel\.v1\.p\..+|questions\.v1\..+)$/;   /* tests/storage-names.test.mjs */
    assert.ok(keys.includes('tally.projects') && keys.includes('tally.recovery'), keys.join(' '));
    for (const k of keys) assert.match(k, FIXED);
    assert.equal(await p.evaluate(() => { const x = window.TallyProjects.project(); return x.name === 'hidden' && x.sheet.csv.startsWith('Mass'); }), true, 'the sheet is kept in the project');
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});
