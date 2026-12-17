// Reader for Excel .xlsx files: source/web/excel-xlsx.js (job excel-e).
// Fixtures: tests/fixtures/excel/, written by tests/fixtures/excel/make-fixtures.py (openpyxl, Python's zipfile and
// LibreOffice, in the build container only; none of them ships). Expected values in expected.json are openpyxl's
// reading of the same files, not this reader's. Other files are built here in code.
// Run from tally/:  node --test tests/excel-xlsx.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import zlib from 'node:zlib';
import { createHash, webcrypto } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url)), web = path.join(here, '..', 'source', 'web');

/* ---------- step 0: what the reader builds on, tested before the reader was written ---------- */

test('step 0: tr and trn fill {name} places and leave an unknown place as written', () => {
  const ctx = {};
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(web, 'i18n.js'), 'utf8'), ctx, { filename: 'i18n.js' });
  const T = ctx.TALLY_T;
  assert.equal(T.tr('plain'), 'plain');
  assert.equal(T.tr('{a} of {b}', { a: 1, b: 'two' }), '1 of two');
  assert.equal(T.tr('{a} and {missing}', { a: 'x' }), 'x and {missing}');
  assert.equal(T.tr('{name}', { name: '<b>{name}</b>' }), '<b>{name}</b>', 'a filled value is not filled again');
  assert.equal(T.trn(1, '{n} sheet', '{n} sheets'), '1 sheet');
  assert.equal(T.trn(3, '{n} sheet', '{n} sheets'), '3 sheets');
});

test('step 0: the platform unzips raw deflate, stops on damage, and can be stopped part way', async () => {
  const plain = Buffer.from('abc'.repeat(50000));
  const packed = zlib.deflateRawSync(plain);
  const inflate = async (bytes, limit) => {
    const ds = new DecompressionStream('deflate-raw');
    const w = ds.writable.getWriter();
    w.write(bytes).catch(() => {}); w.close().catch(() => {});
    const r = ds.readable.getReader(), parts = [];
    let n = 0;
    for (;;) {
      const { done, value } = await r.read();
      if (done) break;
      n += value.length; parts.push(value);
      if (n > limit) { await r.cancel().catch(() => {}); return 'over'; }
    }
    return Buffer.concat(parts);
  };
  assert.deepEqual(await inflate(packed, 1e9), plain);
  assert.equal(await inflate(packed, 1000), 'over');
  await assert.rejects(inflate(packed.subarray(0, packed.length - 20), 1e9));
  await assert.rejects(inflate(Buffer.from([0xff, 0xff, 0xff, 0xff, 0xff]), 1e9));
});

test('step 0: the platform gives SHA-256 (the known answer for "abc")', async () => {
  const d = await webcrypto.subtle.digest('SHA-256', new TextEncoder().encode('abc'));
  assert.equal(Buffer.from(d).toString('hex'), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  assert.equal(createHash('sha256').update('abc').digest('hex'), Buffer.from(d).toString('hex'));
});

/* ---------- the reader ---------- */

const dir = path.join(here, 'fixtures', 'excel');
const load = (extra = {}, drop = []) => {
  const ctx = { TextDecoder, DecompressionStream, crypto: webcrypto, ...extra };
  for (const k of drop) delete ctx[k];
  vm.createContext(ctx);
  for (const f of ['i18n.js', 'excel-xlsx.js']) vm.runInContext(fs.readFileSync(path.join(web, f), 'utf8'), ctx, { filename: f });
  return ctx.TallyExcel;
};
const X = load();
const plain = v => JSON.parse(JSON.stringify(v));
const read = async (input, opts) => plain(await X.readXlsx(input, opts));
const bytes = name => fs.readFileSync(path.join(dir, name));
const EXPECTED = JSON.parse(fs.readFileSync(path.join(dir, 'expected.json'), 'utf8'));
const colName = c => { let s = ''; for (c += 1; c > 0; c = Math.floor((c - 1) / 26)) s = String.fromCharCode(65 + (c - 1) % 26) + s; return s; };
const ref = c => colName(c.col) + (c.row + 1);
const at = (sheet, r) => sheet.cells.find(c => ref(c) === r);

/* a zip written here, so that each field can be made to lie: files are { name, data, store, and any of
   usize, csize, crc, flags, method, localName, offset to overwrite what is true } */
function zip(files, o = {}) {
  const locals = [], cds = [];
  let pos = 0;
  for (const f of files) {
    const data = Buffer.isBuffer(f.data) ? f.data : Buffer.from(f.data, 'utf8'), name = Buffer.from(f.name, 'utf8');
    const method = f.method !== undefined ? f.method : f.store ? 0 : 8;
    const body = f.body || (f.store ? data : zlib.deflateRawSync(data));
    const crc = f.crc !== undefined ? f.crc : zlib.crc32(data), usize = f.usize !== undefined ? f.usize : data.length, csize = f.csize !== undefined ? f.csize : body.length;
    const lname = f.localName !== undefined ? Buffer.from(f.localName, 'utf8') : name;
    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(f.flags || 0, 6); lh.writeUInt16LE(method, 8);
    lh.writeUInt32LE(crc, 14); lh.writeUInt32LE(csize, 18); lh.writeUInt32LE(usize, 22); lh.writeUInt16LE(lname.length, 26);
    const offset = f.offset !== undefined ? f.offset : pos;
    if (f.offset === undefined) { locals.push(lh, lname, body); pos += 30 + lname.length + body.length; }
    const cd = Buffer.alloc(46);
    cd.writeUInt32LE(0x02014b50, 0); cd.writeUInt16LE(20, 4); cd.writeUInt16LE(20, 6); cd.writeUInt16LE(f.flags || 0, 8); cd.writeUInt16LE(method, 10);
    cd.writeUInt32LE(crc, 16); cd.writeUInt32LE(csize, 20); cd.writeUInt32LE(usize, 24); cd.writeUInt16LE(name.length, 28); cd.writeUInt32LE(offset, 42);
    cds.push(cd, name);
  }
  const cdBuf = Buffer.concat(cds), comment = Buffer.from(o.comment || ''), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(o.total !== undefined ? o.total : files.length, 8); end.writeUInt16LE(o.total !== undefined ? o.total : files.length, 10);
  end.writeUInt32LE(o.cdSize !== undefined ? o.cdSize : cdBuf.length, 12); end.writeUInt32LE(o.cdOff !== undefined ? o.cdOff : pos, 16); end.writeUInt16LE(comment.length, 20);
  return Buffer.concat([...locals, cdBuf, end, comment]);
}
const NS = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/';
const sheetXml = data => `<?xml version="1.0" encoding="UTF-8"?><worksheet ${NS}><sheetData>${data}</sheetData></worksheet>`;
const STYLES = `<styleSheet ${NS}><numFmts><numFmt numFmtId="164" formatCode="[h]:mm"/></numFmts><cellStyleXfs><xf numFmtId="14"/></cellStyleXfs><cellXfs><xf numFmtId="0"/><xf numFmtId="14"/><xf numFmtId="164"/></cellXfs></styleSheet>`;
/* the files of a small workbook; o overrides any part, o.sheets is a list of sheet XML or of { name, xml, state, type, target, external } */
function parts(o = {}) {
  const sheets = (o.sheets || [sheetXml('<row r="1"><c r="A1"><v>1</v></c></row>')]).map((s, i) => typeof s === 'string' ? { xml: s } : s).map((s, i) => ({ name: 'S' + (i + 1), type: 'worksheet', target: `worksheets/sheet${i + 1}.xml`, ...s }));
  const files = [
    { name: '_rels/.rels', data: o.rootRels || `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${o.relBase || REL}officeDocument" Target="xl/workbook.xml"/></Relationships>` },
    { name: 'xl/workbook.xml', data: o.workbook || `<workbook ${NS}>${o.pr || ''}<sheets>${sheets.map((s, i) => `<sheet name="${s.name}" sheetId="${i + 1}"${s.state ? ` state="${s.state}"` : ''} r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>` },
    { name: 'xl/_rels/workbook.xml.rels', data: o.rels || `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((s, i) => `<Relationship Id="rId${i + 1}" Type="${o.relBase || REL}${s.type}" Target="${s.target}"${s.external ? ' TargetMode="External"' : ''}/>`).join('')}<Relationship Id="rIdS" Type="${o.relBase || REL}sharedStrings" Target="sharedStrings.xml"/><Relationship Id="rIdT" Type="${o.relBase || REL}styles" Target="styles.xml"/></Relationships>` },
    { name: 'xl/sharedStrings.xml', data: o.sst || `<sst ${NS}><si><t>zero</t></si><si><t>one</t></si></sst>` },
    { name: 'xl/styles.xml', data: o.styles || STYLES },
    ...sheets.filter(s => s.xml !== undefined).map((s, i) => ({ name: 'xl/' + (s.file || s.target), data: s.xml })),
    ...(o.extra || []),
  ];
  return o.change ? o.change(files) || files : files;
}
const book = (o, z) => zip(parts(o), z);
const cellsOf = async (data, o = {}, opts) => { const r = await read(book({ ...o, sheets: [sheetXml(data)] }), opts); assert.equal(r.ok, true, r.message); return r; };
const messages = new Set();
async function refused(input, code, opts, reader = X) {
  const r = await reader.readXlsx(input, opts);
  assert.equal(r.ok, false, 'expected ' + code);
  assert.equal(r.code, code, r.message);
  assert.ok(typeof r.message === 'string' && r.message.length > 10 && !/[{}]/.test(r.message), code + ' has a plain message: ' + r.message);
  assert.deepEqual(Object.keys(r).sort(), ['code', 'message', 'ok']);
  messages.add(r.message);
  return r;
}

test('xlsx: every fixture reads as openpyxl reads it (values, types, dates, merged blocks, hidden sheets, rows and columns)', async () => {
  let checked = 0;
  for (const name of ['written.xlsx', 'written-1904.xlsx', 'raw.xlsx', 'libre.xlsx']) {
    const e = EXPECTED[name], r = await read(bytes(name), { name });
    assert.equal(r.ok, true, name + ': ' + r.message);
    assert.equal(r.kind, 'xlsx');
    assert.equal(r.date1904, e.date1904, name);
    assert.deepEqual(r.sheets.map(s => s.name), e.sheets.map(s => s.name), name);
    assert.deepEqual(r.sheets.map(s => s.state), e.sheets.map(s => s.state), name);
    r.sheets.forEach((s, i) => {
      const want = e.sheets[i].cells, got = {};
      assert.equal(s.index, i);
      assert.equal(s.hidden, e.sheets[i].state !== 'visible');
      for (const c of s.cells) if (c.type !== 'empty') got[ref(c)] = c;
      assert.deepEqual(Object.keys(got).sort(), Object.keys(want).sort(), `${name} ${s.name}: the same cells hold a value`);
      for (const k of Object.keys(want)) {
        const w = want[k], g = got[k], where = `${name} ${s.name}!${k}`;
        if (w.type === 'elapsed') { assert.equal(g.type, 'number', where); assert.equal(g.elapsed, true, where); assert.equal(g.value, w.value, where); }
        else if (name.startsWith('written') && s.name === 'Types' && k === 'G8') {
          /* the one stated difference: openpyxl hands back Excel's _xHHHH_ escapes as written; Excel and the format undo them, and so does Tally */
          assert.equal(w.value, '_x0041_ and _x000D_'); assert.equal(g.value, 'A and \r');
        } else if (name === 'libre.xlsx' && k === 'F4') {
          /* the other stated difference, found by this test: LibreOffice has no 29 February 1900, so it writes 28 February 1900 as
             day 60, which Excel shows as 29 February 1900. openpyxl reads day 60 as 28 February; Tally gives what Excel shows, flagged. */
          assert.equal(w.value, '1900-02-28'); assert.deepEqual(g, { row: 3, col: 5, type: 'date', value: '1900-02-29', part: 'date', serial: 60, noSuchDay: true });
          assert.deepEqual(r.warnings.map(x => [x.code, x.sheet, x.count]), [['date-1900-feb-29', 'libre', 1]]);
        } else { assert.equal(g.type, w.type, where); assert.ok(g.value === w.value, `${where}: ${JSON.stringify(g.value)} against ${JSON.stringify(w.value)}`); assert.equal(g.elapsed, undefined, where); }
        checked++;
      }
      assert.deepEqual(s.merged.map(m => m.ref).sort(), e.sheets[i].merged, name + ' merged');
      for (const m of s.merged) assert.equal(colName(m.left) + (m.top + 1) + ':' + colName(m.right) + (m.bottom + 1), m.ref);
      assert.deepEqual(s.hiddenRows.map(x => x + 1), e.sheets[i].hiddenRows, name + ' hidden rows');
      assert.deepEqual(s.hiddenCols.map(x => colName(x[0])), e.sheets[i].hiddenCols, name + ' hidden columns');
      assert.equal(s.rows, s.cells.reduce((m, c) => Math.max(m, c.row + 1), 0));
      assert.equal(s.cols, s.cells.reduce((m, c) => Math.max(m, c.col + 1), 0));
    });
  }
  assert.ok(checked > 150, checked + ' cells compared');
});

test('xlsx: the result names the file, its size, its date and its SHA-256, and nothing about who made it', async () => {
  for (const name of ['written.xlsx', 'raw.xlsx', 'libre.xlsx']) {
    const b = bytes(name), r = await read(b, { name: 'C:\\Users\\someone\\Desktop\\' + name, lastModified: Date.UTC(2026, 10, 28, 9, 30) });
    assert.deepEqual(r.file, { name, size: b.length, modified: '2026-11-28T09:30:00.000Z', sha256: createHash('sha256').update(b).digest('hex') });
    assert.equal(r.file.sha256, EXPECTED[name].sha256);
    assert.equal(r.file.size, EXPECTED[name].size);
    assert.deepEqual(Object.keys(r).sort(), ['date1904', 'file', 'kind', 'ok', 'sheets', 'warnings']);
    assert.doesNotMatch(JSON.stringify(r), /openpyxl|LibreOffice|creator|lastModifiedBy|someone/, 'no author, program or folder');
  }
  const r = await read(bytes('raw.xlsx'), { name: '/home/a/b.xlsx', lastModified: new Date(0) });
  assert.equal(r.file.name, 'b.xlsx'); assert.equal(r.file.modified, '1970-01-01T00:00:00.000Z');
  for (const bad of [undefined, null, 'never', NaN, 1e20]) assert.equal((await read(bytes('raw.xlsx'), { lastModified: bad })).file.modified, null);
  assert.equal((await read(bytes('raw.xlsx'))).file.name, '');
  /* an ArrayBuffer and a view into a larger buffer read the same */
  const b = bytes('raw.xlsx'), big = new Uint8Array(b.length + 20); big.set(b, 7);
  assert.equal((await read(big.buffer.slice(7, 7 + b.length))).file.sha256, EXPECTED['raw.xlsx'].sha256);
  assert.equal((await read(big.subarray(7, 7 + b.length))).file.sha256, EXPECTED['raw.xlsx'].sha256);
});

test('xlsx: the built-in SHA-256 agrees with Node at every awkward length, and is what is used where the platform has none', async () => {
  for (const n of [0, 1, 3, 55, 56, 57, 63, 64, 65, 119, 120, 127, 128, 1000, 65537, 300001]) {
    const b = Buffer.alloc(n); for (let i = 0; i < n; i++) b[i] = (i * 131 + (i >> 8) * 7 + 5) & 255;
    assert.equal(X._test.sha256(b), createHash('sha256').update(b).digest('hex'), 'length ' + n);
  }
  assert.equal(X._test.sha256(Buffer.from('abc')), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  const noCrypto = load({}, ['crypto']), broken = load({ crypto: { subtle: { digest: async () => { throw new Error('no'); } } } });
  for (const reader of [noCrypto, broken]) assert.equal((await reader.readXlsx(bytes('libre.xlsx'))).file.sha256, EXPECTED['libre.xlsx'].sha256);
  assert.equal(X._test.crc32(Buffer.from('123456789')), 0xcbf43926);
});

test('xlsx: a formula gives the value Excel saved, flagged as a formula; the formula text is not returned', async () => {
  const s = (await read(bytes('raw.xlsx'))).sheets[0];
  assert.equal(s.name, 'Formulas & text');
  assert.deepEqual(at(s, 'A2'), { row: 1, col: 0, type: 'number', value: 7.25, formula: true });
  assert.deepEqual(at(s, 'D2'), { row: 1, col: 3, type: 'text', value: 'plain!', formula: true });
  assert.deepEqual(at(s, 'E2'), { row: 1, col: 4, type: 'boolean', value: false, formula: true });
  assert.deepEqual(at(s, 'F2'), { row: 1, col: 5, type: 'error', value: '#DIV/0!', formula: true });
  assert.deepEqual(at(s, 'G2'), { row: 1, col: 6, type: 'date', value: '2024-03-05', part: 'date', serial: 45356, formula: true });
  assert.deepEqual(at(s, 'B2'), { row: 1, col: 1, type: 'number', value: 3 });
  assert.doesNotMatch(JSON.stringify(s), /SUM|DATE\(/);
  const l = (await read(bytes('libre.xlsx'))).sheets[0];
  assert.deepEqual(at(l, 'D4'), { row: 3, col: 3, type: 'number', value: 27.25, formula: true });
  assert.deepEqual(at(l, 'E2'), { row: 1, col: 4, type: 'text', value: 'control-0', formula: true });
  /* a formula with no saved result (as openpyxl writes one) is an empty cell, and the reader says so */
  const w = await read(bytes('written.xlsx'));
  assert.deepEqual(at(w.sheets[0], 'A8'), { row: 7, col: 0, type: 'empty', value: null, formula: true });
  const warn = w.warnings.filter(x => x.code === 'formula-no-value');
  assert.equal(warn.length, 1); assert.equal(warn[0].sheet, 'Types'); assert.equal(warn[0].count, 1);
  assert.match(warn[0].message, /"Types", 1 formula has no saved result/);
  const two = await cellsOf('<row r="1"><c r="A1"><f>1+1</f></c><c r="B1"><f>2+2</f><v></v></c><c r="C1" t="str"><f>""</f><v></v></c></row>');
  assert.match(two.warnings[0].message, /2 formulas have no saved result/);
  assert.deepEqual(two.sheets[0].cells[2], { row: 0, col: 2, type: 'text', value: '', formula: true });
});

test('xlsx: text: shared, inside the cell, in several runs; the phonetic guide is left out; cells without positions follow on', async () => {
  const s = (await read(bytes('raw.xlsx'))).sheets[0];
  assert.deepEqual(['A1', 'B1', 'C1', 'D1'].map(k => at(s, k).value), ['plain', 'bold and plain', '\u6771\u4eac', 'a < b & c \u00e9 \u03b1']);
  assert.equal(at(s, 'A3').value, 'inside the cell'); assert.equal(at(s, 'B3').value, 'two runs');
  assert.deepEqual(['A4', 'B4', 'C4'].map(k => at(s, k).value), [10, 20, 'plain']);
  assert.deepEqual(at(s, 'XFD7'), { row: 6, col: 16383, type: 'number', value: 1 });
  assert.equal(s.cols, 16384); assert.equal(s.rows, 7);
  assert.deepEqual(s.merged, [{ ref: 'A9:B10', top: 8, left: 0, bottom: 9, right: 1 }]);
  assert.deepEqual(s.cells.map(c => c.row * 16384 + c.col), s.cells.map(c => c.row * 16384 + c.col).sort((a, b) => a - b), 'reading order');
  const r = await cellsOf('<row r="2"><c r="B2" t="inlineStr"><is><t>a</t><rPh><t>NO</t></rPh></is></c><c r="C2" t="s"><v>1</v></c><c r="D2" t="str"><v><![CDATA[<b>&amp;]]> &lt;i&gt; &#65;</v></c><c r="E2" s="1"/><c r="F2" t="inlineStr"><is><t></t></is></c><c r="G2" t="inlineStr"/></row>');
  assert.deepEqual(r.sheets[0].cells.map(c => [ref(c), c.type, c.value]), [['B2', 'text', 'a'], ['C2', 'text', 'one'], ['D2', 'text', '<b>&amp; <i> A'], ['E2', 'empty', null], ['F2', 'text', ''], ['G2', 'empty', null]]);
});

test('xlsx: Excel\'s _xHHHH_ escapes are undone only for characters text may hold', async () => {
  const r = await cellsOf('<row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="C1" t="s"><v>2</v></c><c r="D1" t="inlineStr"><is><t>_x00e9_</t></is></c><c r="E1" t="str"><v>_x0009_|</v></c></row>',
    { sst: `<sst ${NS}><si><t>_x0041__x000A_b</t></si><si><t>_x005F_x0041_</t></si><si><t>_x0000_ _xD800_ _xFFFF_ _x41_ _xZZZZ_</t></si></sst>` });
  assert.deepEqual(r.sheets[0].cells.map(c => c.value), ['A\nb', '_x0041_', '_x0000_ _xD800_ _xFFFF_ _x41_ _xZZZZ_', '\u00e9', '\t|']);
});

test('xlsx: values that are not what the file says they are become text, with a warning; nothing is guessed', async () => {
  const r = await cellsOf('<row r="1"><c r="A1"><v>12abc</v></c><c r="B1"><v>NaN</v></c><c r="C1"><v>1e999</v></c><c r="D1" t="b"><v>2</v></c><c r="E1" t="q"><v>5</v></c><c r="F1"><v>0x10</v></c><c r="G1"><v> 7</v></c><c r="H1"><v>-1.5E-3</v></c><c r="I1"><v>.5</v></c><c r="J1"><v>5.</v></c></row>');
  assert.deepEqual(r.sheets[0].cells.map(c => [c.type, c.value]), [['text', '12abc'], ['text', 'NaN'], ['text', '1e999'], ['text', '2'], ['text', '5'], ['text', '0x10'], ['text', ' 7'], ['number', -0.0015], ['number', 0.5], ['number', 5]]);
  assert.deepEqual(r.warnings.map(w => [w.code, w.count, w.sheet]), [['bad-value', 7, 'S1']]);
});

test('xlsx: dates: the 1900 system and its 29 February 1900, the 1904 system, times, rounding, and what is not a date', async () => {
  const f = (v, d, t) => X._test.fromSerial(v, d, t);
  const day = (v, d) => { const r = f(v, d); return r && r.value; };
  /* 1900 system: Excel's own table of day numbers */
  assert.deepEqual([1, 2, 31, 32, 59, 60, 61, 62, 366, 367, 36526, 45356, 2958465].map(v => day(v, false)),
    ['1900-01-01', '1900-01-02', '1900-01-31', '1900-02-01', '1900-02-28', '1900-02-29', '1900-03-01', '1900-03-02', '1900-12-31', '1901-01-01', '2000-01-01', '2024-03-05', '9999-12-31']);
  assert.deepEqual(plain(f(60, false)), { part: 'date', value: '1900-02-29', noSuchDay: true });
  assert.deepEqual(plain(f(60.5, false)), { part: 'datetime', value: '1900-02-29T12:00:00', noSuchDay: true });
  assert.equal(f(59, false).noSuchDay, undefined); assert.equal(f(61, false).noSuchDay, undefined);
  /* 1904 system: day 0 is 1 January 1904 (see fix 1 below); no 29 February 1900 */
  assert.deepEqual([1, 59, 60, 61, 1461, 1462, 43894, 2957003].map(v => day(v, true)), ['1904-01-02', '1904-02-29', '1904-03-01', '1904-03-02', '1908-01-01', '1908-01-02', '2024-03-05', '9999-12-31']);
  assert.equal(f(60, true).noSuchDay, undefined);
  /* the same day in the two systems is 1462 apart */
  for (const v of [1463, 20000, 45356.75]) assert.equal(day(v, false), day(v - 1462, true));
  /* times */
  assert.deepEqual(plain(f(0, false)), { part: 'time', value: '00:00:00' });
  assert.deepEqual(plain(f(0.5, true, true)), { part: 'time', value: '12:00:00' });
  assert.deepEqual(plain(f(0.75 + 1 / 86400000, false)), { part: 'time', value: '18:00:00.001' });
  assert.deepEqual(plain(f(45356.25, false)), { part: 'datetime', value: '2024-03-05T06:00:00' });
  assert.deepEqual(plain(f(45356.999999999, false)), { part: 'date', value: '2024-03-06' }, 'rounds up into the next day');
  assert.deepEqual(plain(f(0.999999999, false)), { part: 'date', value: '1900-01-01' });
  assert.deepEqual(plain(f(59.999999999, false)), { part: 'date', value: '1900-02-29', noSuchDay: true });
  /* not dates */
  for (const v of [-1, -0.5, 2958466, 1e15, NaN, Infinity]) assert.equal(f(v, false), null, String(v));
  assert.equal(f(2957004, true), null);

  /* in a file */
  const d = '<row r="1"><c r="A1" s="1"><v>59</v></c><c r="B1" s="1"><v>60</v></c><c r="C1" s="1"><v>61</v></c><c r="D1" s="1"><v>-3</v></c><c r="E1" s="2"><v>1.5</v></c><c r="F1" s="9"><v>61</v></c><c r="G1" s="1"><v>3000000</v></c><c r="H1" s="1" t="s"><v>1</v></c><c r="I1" s="x"><v>61</v></c></row>';
  const r = await cellsOf(d), c = r.sheets[0].cells;
  assert.equal(r.date1904, false);
  assert.deepEqual(c[0], { row: 0, col: 0, type: 'date', value: '1900-02-28', part: 'date', serial: 59 });
  assert.deepEqual(c[1], { row: 0, col: 1, type: 'date', value: '1900-02-29', part: 'date', serial: 60, noSuchDay: true });
  assert.deepEqual(c[2], { row: 0, col: 2, type: 'date', value: '1900-03-01', part: 'date', serial: 61 });
  assert.deepEqual(c[3], { row: 0, col: 3, type: 'number', value: -3 });
  assert.deepEqual(c[4], { row: 0, col: 4, type: 'number', value: 1.5, elapsed: true });
  assert.deepEqual(c[5], { row: 0, col: 5, type: 'number', value: 61 }, 'a style the file does not define is General');
  assert.deepEqual(c[6], { row: 0, col: 6, type: 'number', value: 3000000 });
  assert.deepEqual(c[7], { row: 0, col: 7, type: 'text', value: 'one' }, 'text in a date-formatted cell stays text');
  assert.deepEqual(c[8], { row: 0, col: 8, type: 'number', value: 61 });
  assert.deepEqual(r.warnings.map(w => [w.code, w.count]), [['date-1900-feb-29', 1], ['date-out-of-range', 2]]);
  for (const pr of ['<workbookPr date1904="1"/>', '<workbookPr date1904="true"/>']) {
    const m = await cellsOf(d, { pr });
    assert.equal(m.date1904, true);
    assert.deepEqual(m.sheets[0].cells.slice(0, 3).map(x => x.value), ['1904-02-29', '1904-03-01', '1904-03-02']);
    assert.deepEqual(m.warnings.map(w => w.code), ['date-out-of-range']);
  }
  assert.equal((await cellsOf(d, { pr: '<workbookPr date1904="0"/>' })).date1904, false);
  /* the 1904 fixture holds the same days as the 1900 one, with different day numbers */
  const a = (await read(bytes('written.xlsx'))).sheets[0], b = (await read(bytes('written-1904.xlsx'))).sheets[0];
  assert.equal(at(a, 'E2').value, '2024-02-29'); assert.equal(at(b, 'E2').value, '2024-02-29');
  assert.equal(at(a, 'E2').serial - at(b, 'E2').serial, 1462);
});

test('xlsx: dates written as text in the file (the strict form) are checked, not guessed', async () => {
  const r = await cellsOf('<row r="1"><c r="A1" t="d"><v>2024-03-05</v></c><c r="B1" t="d"><v>2024-03-05T06:30:00Z</v></c><c r="C1" t="d"><v>2024-02-30</v></c><c r="D1" t="d"><v>yesterday</v></c><c r="E1" t="d"><v>2024-03-05T00:00:00.000</v></c><c r="F1" t="d"><v>2023-02-29</v></c><c r="G1" t="d"><v>0099-12-31T23:59:59.5</v></c><c r="H1" t="d"><v>2024-03-05T24:00:00</v></c></row>', { relBase: 'http://purl.oclc.org/ooxml/officeDocument/relationships/' });
  assert.deepEqual(r.sheets[0].cells.map(c => [c.type, c.value, c.part]), [['date', '2024-03-05', 'date'], ['date', '2024-03-05T06:30:00', 'datetime'], ['text', '2024-02-30', undefined], ['text', 'yesterday', undefined],
    ['date', '2024-03-05', 'date'], ['text', '2023-02-29', undefined], ['date', '0099-12-31T23:59:59.500', 'datetime'], ['text', '2024-03-05T24:00:00', undefined]]);
  assert.equal(r.sheets[0].cells[0].serial, null);
  assert.deepEqual(r.warnings.map(w => [w.code, w.count]), [['date-out-of-range', 4]]);
});

test('xlsx: which number formats are dates', () => {
  const k = X._test.formatKind;
  for (const id of [14, 15, 16, 17, 22, 27, 36, 50, 58]) assert.equal(k(id), 1, 'built-in ' + id);
  for (const id of [18, 19, 20, 21, 45, 47]) assert.equal(k(id), 3, 'built-in time ' + id);
  for (const id of [0, 1, 2, 3, 4, 9, 10, 11, 12, 13, 23, 26, 37, 44, 48, 49, 59, 163, 164, 999]) assert.equal(k(id), 0, 'built-in ' + id);
  assert.equal(k(46), 2);
  for (const c of ['hh:mm:ss', 'h:mm AM/PM']) assert.equal(k(200, c), 3, c);
  for (const c of ['yyyy-mm-dd', 'd/m/yy', '[$-409]d\\-mmm\\-yy;@', 'mmm yyyy', '[Red]dd/mm', 'DD.MM.YYYY', '"Week of" d mmm']) assert.equal(k(200, c), 1, c);
  for (const c of ['General', '0.00', '#,##0', '0%', '0.00E+00', '@', '# ?/?', '[Red]0.00;[Blue]-0.00', '0 "days"', '0\\d', '#,##0.00 [$USD]', '_-* #,##0.00_-;_d', '"yyyy"0', '*d0']) assert.equal(k(200, c), 0, c);
  for (const c of ['[h]:mm', '[hh]:mm:ss', '[m]:ss', '[s]', '[H]:MM']) assert.equal(k(200, c), 2, c);
  assert.equal(k(14, '0.00'), 0, 'a format the file defines wins over the built-in number');
});

test('xlsx: hidden and very hidden sheets are flagged; a chart sheet is listed, not read, and said', async () => {
  const w = await read(bytes('written.xlsx'));
  assert.deepEqual(w.sheets.map(s => [s.name, s.hidden, s.state, s.kind]), [['Types', false, 'visible', 'worksheet'], ['Merged', false, 'visible', 'worksheet'], ['Hidden', true, 'hidden', 'worksheet'], ['Very hidden', true, 'veryHidden', 'worksheet'], ['Empty', false, 'visible', 'worksheet']]);
  assert.equal(at(w.sheets[2], 'A1').value, 'out of sight', 'a hidden sheet is still read');
  assert.deepEqual(w.sheets[4].cells, []); assert.equal(w.sheets[4].rows, 0);
  assert.deepEqual(w.sheets[1].hiddenRows, [2]); assert.deepEqual(w.sheets[1].hiddenCols, [[2, 2]]);
  const one = sheetXml('<row r="1"><c r="A1"><v>1</v></c></row>');
  const r = await read(book({ sheets: [{ xml: one, state: 'hidden' }, { xml: '<chartsheet/>', type: 'chartsheet', target: 'chartsheets/sheet1.xml', name: 'Fig &lt;1&gt;' }, { xml: one, state: 'bogus', target: '/xl/worksheets/s3.xml', file: 'worksheets/s3.xml' }, { xml: one, state: 'veryHidden', target: './worksheets/../worksheets/s4.xml', file: 'worksheets/s4.xml' }] }));
  assert.equal(r.ok, true, r.message);
  assert.deepEqual(r.sheets.map(s => [s.name, s.hidden, s.state, s.kind, s.cells.length]), [['S1', true, 'hidden', 'worksheet', 1], ['Fig <1>', false, 'visible', 'chart', 0], ['S3', false, 'visible', 'worksheet', 1], ['S4', true, 'veryHidden', 'worksheet', 1]]);
  assert.deepEqual(r.warnings.map(x => [x.code, x.sheet]), [['sheet-not-data', 'Fig <1>']]);
});

test('xlsx: macros are never read: a workbook that holds them opens with a warning, and unneeded parts are never unpacked', async () => {
  const junk = { name: 'xl/vbaProject.bin', data: 'x', body: Buffer.from([0xff, 0xff, 0xff]), usize: 4e9 };
  const media = { name: 'xl/media/image1.png', data: 'x', body: Buffer.from([0xff, 0xff, 0xff]), usize: 4e9 }, props = { name: 'docProps/core.xml', data: '<!DOCTYPE x><x>&bomb;' };
  const r = await read(book({ extra: [junk, media, props] }));
  assert.equal(r.ok, true, r.message);
  assert.deepEqual(r.warnings.map(w => w.code), ['macros']);
  assert.equal(r.sheets[0].cells[0].value, 1);
});

test('xlsx: not a workbook: empty, not bytes, text, an old .xls, a binary workbook, another zip, too large', async () => {
  await refused(new Uint8Array(0), 'empty-file');
  for (const v of [null, undefined, 'PK text', 42, {}, [80, 75, 3, 4]]) await refused(v, 'not-bytes');
  await refused(Buffer.from('a,b\n1,2\n'), 'not-xlsx');
  await refused(Buffer.from('<?xml version="1.0"?><workbook/>'.padEnd(64)), 'not-xlsx');
  await refused(Buffer.concat([Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]), Buffer.alloc(600)]), 'old-or-locked');
  await refused(zip([{ name: 'word/document.xml', data: '<w/>' }]), 'not-xlsx');
  await refused(zip([{ name: 'mimetype', data: 'x', store: true }]), 'not-xlsx');
  await refused(book({ rootRels: `<Relationships><Relationship Id="r" Type="${REL}officeDocument" Target="xl/workbook.bin"/></Relationships>`, extra: [{ name: 'xl/workbook.bin', data: 'x' }] }), 'xlsb');
  await refused(book({ workbook: `<workbook ${NS}><sheets/></workbook>` }), 'no-sheets');
  await refused(bytes('raw.xlsx'), 'too-large', { limits: { bytes: 1000 } });
  assert.match((await refused(Buffer.alloc(3 * 1048576 + 1, 80), 'too-large', { limits: { bytes: 3 * 1048576 } })).message, /3 MB/);
  assert.equal((await read(bytes('raw.xlsx'), { limits: { bytes: bytes('raw.xlsx').length } })).ok, true, 'exactly at the limit is read');
});

test('xlsx: a damaged or dishonest zip is refused: cut short, lists that disagree, zip64, too many parts, password', async () => {
  const good = book();
  assert.equal((await read(good)).ok, true);
  assert.equal((await read(book({}, { comment: 'a note' }))).ok, true, 'a zip comment is allowed');
  await refused(good.subarray(0, good.length - 1), 'zip-damaged');
  await refused(good.subarray(0, 40), 'zip-damaged');
  await refused(Buffer.concat([good, Buffer.from('junk')]), 'zip-damaged');
  await refused(book({}, { total: 3 }), 'zip-damaged');                      /* fewer parts counted than listed */
  await refused(book({}, { total: 9 }), 'zip-damaged');                      /* more parts counted than listed */
  await refused(book({}, { cdOff: 5 }), 'zip-damaged');
  await refused(book({}, { cdOff: 0xfffffff0 }), 'zip-damaged');
  await refused(book({}, { cdSize: 0x7fffffff }), 'zip-damaged');
  await refused(book({ change: f => { f[1].localName = 'xl/workbook.xmm'; } }), 'zip-damaged');   /* two names for one part */
  await refused(book({ change: f => { f[1].localName = 'xl/workbook.xmlx'; } }), 'zip-damaged');
  await refused(book({ change: f => { f[1].offset = 0x7ffffff0; } }), 'zip-damaged');
  await refused(book({ change: f => { f[1].csize = 0x7ffffff0; } }), 'zip-damaged');
  await refused(book({ change: f => { f[3].store = true; f[3].usize = f[3].data.length + 1; } }), 'zip-damaged');   /* stored, two sizes */
  await refused(book({ change: f => { f[1].body = Buffer.from([0xff, 0xff, 0xff, 0xff]); } }), 'zip-damaged');     /* not deflate data */
  await refused(book({ change: f => { const d = zlib.deflateRawSync(Buffer.from(f[1].data)); f[1].body = d.subarray(0, d.length - 4); } }), 'zip-damaged');
  await refused(book({}, { total: 0xffff }), 'zip64');
  await refused(book({}, { cdOff: 0xffffffff }), 'zip64');
  await refused(book({ change: f => { f[5].usize = 0xffffffff; } }), 'zip64');
  await refused(book({ extra: Array.from({ length: 20 }, (_, i) => ({ name: 'x' + i, data: '' })) }), 'zip-entries', { limits: { entries: 25 } });
  assert.equal((await read(book({ extra: Array.from({ length: 19 }, (_, i) => ({ name: 'x' + i, data: '' })) }), { limits: { entries: 25 } })).ok, true);
  for (const flags of [1, 0x41, 0x2000]) await refused(book({ change: f => { f[5].flags = flags; } }), 'zip-encrypted');
  await refused(book({ change: f => { f[1].method = 12; } }), 'zip-method');
  await refused(book({ change: f => { f[1].crc = 12345; } }), 'zip-crc');
  await refused(book({ change: f => { f[5].store = true; f[5].crc = 1; } }), 'zip-crc');
});

test('xlsx: names that try to leave the file, or name a part twice, are refused', async () => {
  for (const name of ['../evil.xml', 'xl/../../evil.xml', '/etc/passwd', 'xl\\workbook2.xml', 'C:/x.xml', 'c:x', 'a//b', './a', 'a/./b', 'a/..', 'nul\0.xml', '..']) await refused(book({ extra: [{ name, data: 'x' }] }), 'zip-path');
  assert.equal((await read(book({ extra: [{ name: 'xl/media/', data: '' }, { name: 'a..b/c...d', data: '' }, { name: 'xl/caf\u00e9 \u6f22.xml', data: '' }] }))).ok, true, 'a folder entry and dots inside a name are fine');
  await refused(book({ extra: [{ name: 'xl/workbook.xml', data: '<other/>' }] }), 'zip-duplicate');
  await refused(book({ extra: [{ name: 'XL/Workbook.XML', data: '<other/>' }] }), 'zip-duplicate');
  await refused(book({ extra: [{ name: 'xl/media', data: '' }, { name: 'xl/media/', data: '' }] }), 'zip-duplicate');
  /* targets inside the workbook */
  const one = sheetXml('');
  await refused(book({ sheets: [{ xml: one, target: '../../outside.xml', file: 'worksheets/sheet1.xml' }] }), 'zip-path');
  await refused(book({ sheets: [{ xml: one, target: 'worksheets/nothere.xml', file: 'worksheets/sheet1.xml' }] }), 'missing-part');
  await refused(book({ sheets: [{ xml: one, target: 'file:///etc/passwd', file: 'worksheets/sheet1.xml' }] }), 'missing-part');
  await refused(book({ sheets: [{ xml: one, target: 'https://example.org/sheet1.xml', file: 'worksheets/sheet1.xml', external: true }] }), 'missing-part');
  await refused(book({ sheets: [{ xml: one, target: 'worksheets/sheet1.xml', external: true }] }), 'missing-part');
  await refused(book({ sheets: [{ xml: one, target: 'media/' , file: 'worksheets/sheet1.xml' }], extra: [{ name: 'xl/media/', data: '' }] }), 'missing-part');
  await refused(book({ workbook: `<workbook ${NS}><sheets><sheet name="a" sheetId="1"/></sheets></workbook>` }), 'missing-part');
  await refused(book({ workbook: `<workbook ${NS}><sheets><sheet name="a" sheetId="1" r:id="rId77"/></sheets></workbook>` }), 'missing-part');
  await refused(book({ change: f => f.filter(x => x.name !== 'xl/_rels/workbook.xml.rels') }), 'missing-part');
  await refused(book({ change: f => f.filter(x => x.name !== 'xl/sharedStrings.xml') }), 'missing-part');
  /* a link out of the file is never followed: an external shared-text, styles or workbook link is passed over for the one inside */
  const out = (type, target) => `<Relationship Id="x${type}" Type="${REL}${type}" Target="${target}" TargetMode="External"/>`;
  const ext = await read(book({ rootRels: `<Relationships>${out('officeDocument', 'xl/styles.xml')}<Relationship Id="r" Type="${REL}officeDocument" Target="/xl/workbook.xml"/></Relationships>`,
    rels: `<Relationships>${out('sharedStrings', 'styles.xml')}${out('styles', 'https://example.org/s.xml')}<Relationship Id="rId1" Type="${REL}worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="s" Type="${REL}sharedStrings" Target="sharedStrings.xml"/><Relationship Id="t" Type="${REL}styles" Target="styles.xml"/></Relationships>`,
    sheets: [sheetXml('<row><c t="s"><v>1</v></c><c s="1"><v>61</v></c><c t="inlineStr"><v>9</v><is><t>inside</t></is></c></row>')] }));
  assert.equal(ext.ok, true, ext.message);
  assert.deepEqual(ext.sheets[0].cells.map(c => c.value), ['one', '1900-03-01', 'inside']);
  /* a workbook without shared text or styles at all is fine */
  const bare = await read(zip([{ name: 'xl/workbook.xml', data: `<workbook ${NS}><sheets><sheet name="a" sheetId="1" r:id="r1"/></sheets></workbook>` }, { name: 'xl/_rels/workbook.xml.rels', data: `<Relationships><Relationship Id="r1" Type="${REL}worksheet" Target="s.xml"/></Relationships>` }, { name: 'xl/s.xml', data: sheetXml('<row><c s="1"><v>61</v></c></row>'), store: true }]));
  assert.equal(bare.ok, true, bare.message);
  assert.deepEqual(bare.sheets[0].cells, [{ row: 0, col: 0, type: 'number', value: 61 }]);
});

test('xlsx: zip bombs: the stated size, the true size, the ratio, the total and overlapping parts are all capped', async () => {
  const big = Buffer.alloc(8 * 1048576, 32), bigSheet = Buffer.concat([Buffer.from(sheetXml('').replace('</worksheet>', '')), big, Buffer.from('</worksheet>')]);
  const withSheet = (over = {}) => book({ change: f => { Object.assign(f[5], { data: bigSheet }, over); } });
  assert.ok(withSheet().length < 20000, 'the bomb is small on disk');
  /* honest about its size: refused by ratio before anything is unpacked */
  await refused(withSheet(), 'zip-ratio');
  assert.match((await refused(withSheet(), 'zip-ratio')).message, /200 times/);
  assert.equal((await read(withSheet(), { limits: { ratio: 2000 } })).ok, true, 'the same file reads when the cap is lifted, so the cap is what refused it');
  /* honest, and within the ratio, but over the total */
  await refused(withSheet(), 'zip-too-large', { limits: { ratio: 2000, inflated: 4 * 1048576 } });
  await refused(bytes('raw.xlsx'), 'zip-too-large', { limits: { inflated: 3000 } });   /* the total counts every part read */
  assert.match((await refused(bytes('raw.xlsx'), 'zip-too-large', { limits: { inflated: 300 } })).message, /1 MB/);
  /* lying about its size: says it is small, unpacks large; stopped at the stated size */
  await refused(withSheet({ usize: 1000, crc: zlib.crc32(bigSheet.subarray(0, 1000)) }), 'zip-size');
  await refused(withSheet({ usize: bigSheet.length - 1 }), 'zip-size', { limits: { ratio: 2000 } });
  await refused(withSheet({ usize: bigSheet.length + 1 }), 'zip-size', { limits: { ratio: 2000 } });
  await refused(book({ change: f => { f[5].usize = f[5].data.length + 1; } }), 'zip-size');
  await refused(book({ change: f => { f[5].usize = 0; } }), 'zip-size');
  /* under the ratio floor a small part may compress well */
  const small = sheetXml('<row r="1"><c r="A1"><v>1</v></c></row>' + ' '.repeat(500000));
  assert.equal((await read(book({ sheets: [small] }))).ok, true);
  await refused(book({ sheets: [small] }), 'zip-ratio', { limits: { ratioFrom: 1000 } });
  /* many names laid over one piece of data */
  const files = parts(), first = zip(files), sheetOffset = (() => { let p = 0; for (const f of files.slice(0, 5)) p += 30 + Buffer.byteLength(f.name) + zlib.deflateRawSync(Buffer.from(f.data)).length; return p; })();
  assert.equal(first.readUInt32LE(sheetOffset), 0x04034b50);
  await refused(zip([...files, { ...files[5], name: 'xl/worksheets/sheet2.xml', offset: sheetOffset }]), 'zip-damaged');   /* a second name for the same data */
  /* the data of one part inside the data of another */
  const inner = zip([{ name: 'a', data: 'x', store: true }]);
  const outerData = Buffer.concat([Buffer.from('pad'), inner.subarray(0, 32)]);
  const z = zip([{ name: 'b', data: outerData, store: true }, { name: 'a', data: 'x', store: true, offset: 30 + 1 + 3 }, ...parts()]);
  await refused(z, 'zip-overlap');
});

test('xlsx: XML that could reach outside the file or exhaust the computer is refused, in every part', async () => {
  const xxe = '<?xml version="1.0"?><!DOCTYPE x [<!ENTITY xxe SYSTEM "file:///etc/passwd">]>', laughs = '<?xml version="1.0"?><!DOCTYPE lolz [<!ENTITY lol "lol"><!ENTITY lol2 "&lol;&lol;&lol;&lol;&lol;&lol;&lol;&lol;&lol;&lol;">]>';
  for (const head of [xxe, laughs, '<!DOCTYPE x SYSTEM "http://example.org/x.dtd">']) {
    await refused(book({ rootRels: head + '<Relationships/>' }), 'xml-doctype');
    await refused(book({ workbook: head + `<workbook ${NS}><sheets><sheet name="&xxe;" r:id="rId1"/></sheets></workbook>` }), 'xml-doctype');
    await refused(book({ rels: head + '<Relationships/>' }), 'xml-doctype');
    await refused(book({ sst: head + `<sst ${NS}><si><t>&xxe;&lol2;</t></si></sst>` }), 'xml-doctype');
    await refused(book({ styles: head + `<styleSheet ${NS}/>` }), 'xml-doctype');
    await refused(book({ sheets: [head + `<worksheet ${NS}><sheetData><row><c t="inlineStr"><is><t>&xxe;</t></is></c></row></sheetData></worksheet>`] }), 'xml-doctype');
  }
  await refused(book({ sheets: [sheetXml('<row/>') + '<!ENTITY a "b">'] }), 'xml-doctype');
  /* an entity nobody declared */
  await refused(book({ sst: `<sst ${NS}><si><t>&xxe;</t></si></sst>` }), 'xml-entity');
  await refused(book({ sheets: [sheetXml('<row><c t="str"><v>&nbsp;</v></c></row>')] }), 'xml-entity');
  await refused(book({ sheets: [sheetXml('<row><c t="str"><v>&#0;</v></c></row>')] }), 'xml-entity');
  await refused(book({ sheets: [sheetXml('<row><c t="str"><v>&#xD800;</v></c></row>')] }), 'xml-entity');
  await refused(book({ sheets: [sheetXml('<row><c r="&bad;"><v>1</v></c></row>')] }), 'xml-entity');
  await refused(book({ workbook: `<workbook ${NS}><sheets><sheet name="&file;" r:id="rId1"/></sheets></workbook>` }), 'xml-entity');
  /* markup that does not close */
  for (const bad of ['<worksheet><sheetData><row></sheetData></worksheet>', '<worksheet><sheetData>', '<worksheet/><worksheet/>', 'text', '', sheetXml('<row r="1"><c r="A1" r="B1"/></row>'), sheetXml('<row r="1"><c r=A1/></row>'), sheetXml('<row r="1"><c r="A1" 1x="2"/></row>'), '<worksheet><c r="A1"<v/></c></worksheet>', '<worksheet><!-- open</worksheet>', '<worksheet><![CDATA[ open</worksheet>', '<worksheet></worksheet>trailing', '<1/>', '<worksheet><?pi open</worksheet>'])
    await refused(book({ sheets: [bad] }), 'xml-malformed');
  await refused(book({ sst: '<sst><si><t>a</si></sst>' }), 'xml-malformed');
  await refused(book({ styles: '<styleSheet><cellXfs><xf numFmtId="1" numFmtId="2"/></cellXfs></styleSheet>' }), 'xml-malformed');
  /* depth */
  await refused(book({ sheets: ['<a>'.repeat(65) + '</a>'.repeat(65)] }), 'xml-too-deep');
  assert.equal((await read(book({ sheets: ['<a>'.repeat(64) + '</a>'.repeat(64)] }))).ok, true);
  await refused(book({ sst: '<a>'.repeat(200000) }), 'xml-too-deep');
  /* text encodings */
  await refused(book({ sheets: ['<?xml version="1.0" encoding="ISO-8859-1"?><worksheet/>'] }), 'xml-encoding');
  await refused(book({ sheets: [Buffer.concat([Buffer.from('<worksheet><sheetData><row><c t="str"><v>'), Buffer.from([0xc3, 0x28, 0xff]), Buffer.from('</v></c></row></sheetData></worksheet>')])] .map(d => ({ xml: d })) }), 'xml-encoding');
  const utf16 = Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from('<?xml version="1.0" encoding="UTF-16"?>' + sheetXml('<row><c t="str"><v>caf\u00e9</v></c></row>').replace(/<\?xml[^>]*>/, ''), 'utf16le')]);
  const u = await read(book({ sheets: [{ xml: utf16 }] }));
  assert.equal(u.ok, true, u.message); assert.equal(u.sheets[0].cells[0].value, 'caf\u00e9');
  const bom = await read(book({ sheets: [{ xml: Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(sheetXml('<row><c><v>5</v></c></row>'))]) }] }));
  assert.equal(bom.sheets[0].cells[0].value, 5);
  /* a name taken from the file into a message is cut down to letters and digits */
  assert.doesNotMatch((await refused(book({ sheets: ['<?xml version="1.0" encoding="<img src=x>{name}"?><worksheet/>'] }), 'xml-encoding')).message, /[<>{}]/);
  assert.doesNotMatch((await refused(book({ sheets: [sheetXml('<row><c t="str"><v>&{a}>"\';</v></c></row>')] }), 'xml-entity')).message, /[<>{}']/);
  /* markup inside text stays text */
  const t = await cellsOf('<row><c t="str"><v>&lt;script&gt;alert(1)&lt;/script&gt;</v></c><c t="inlineStr"><is><t><![CDATA[<img src=x onerror=alert(1)>]]></t></is></c></row>');
  assert.deepEqual(t.sheets[0].cells.map(c => c.value), ['<script>alert(1)</script>', '<img src=x onerror=alert(1)>']);
});

test('xlsx: a flood of entities is decoded in linear time and memory; astral and bad numeric entities', async () => {
  const flood = '&amp;'.repeat(2e6), t0 = Date.now(), before = process.memoryUsage().rss;
  const f = await read(book({ sheets: [sheetXml(`<row><c t="str"><v>${flood}</v></c></row>`)], change: fl => { fl[fl.length - 1].store = true; } }));
  assert.equal(f.sheets[0].cells[0].value, '&'.repeat(2e6), f.message);
  assert.ok(Date.now() - t0 < 4000, 'time');
  assert.ok(process.memoryUsage().rss - before < 400 * 1048576, 'memory');
  const a = await cellsOf('<row><c t="str"><v>x&#x1F600;&#128512;&lt;&gt;&quot;&apos;y</v></c></row>');
  assert.equal(a.sheets[0].cells[0].value, 'x\u{1F600}\u{1F600}<>"\'y');
  for (const bad of ['&#0;', '&#xD800;', '&#xFFFF;', '&#x110000;', '&nbsp;', '&amp', '&;', '&#12']) await refused(book({ sheets: [sheetXml(`<row><c t="str"><v>a${bad}b</v></c></row>`)] }), 'xml-entity');
});

test('xlsx: limits on sheets, text, cells and merged blocks; positions off the sheet, out of order or given twice', async () => {
  const one = sheetXml('<row r="1"><c r="A1"><v>1</v></c></row>');
  await refused(book({ sheets: [one, one, one] }), 'too-many-sheets', { limits: { sheets: 2 } });
  assert.equal((await read(book({ sheets: [one, one] }), { limits: { sheets: 2 } })).ok, true);
  const sst = `<sst ${NS}>${'<si><t>x</t></si>'.repeat(11)}</sst>`;
  await refused(book({ sst }), 'too-many-strings', { limits: { strings: 10 } });
  assert.equal((await read(book({ sst }), { limits: { strings: 11 } })).ok, true);
  /* one long piece of text used by many cells: small in the file, large once every cell has it */
  const long = `<sst ${NS}><si><t>${'y'.repeat(1000)}</t></si></sst>`, many = sheetXml('<row r="1">' + '<c t="s"><v>0</v></c>'.repeat(50) + '</row>');
  await refused(book({ sst: long, sheets: [many] }), 'too-much-text', { limits: { textChars: 49999 } });
  assert.equal((await read(book({ sst: long, sheets: [many] }), { limits: { textChars: 50000 } })).ok, true);
  await refused(book({ sheets: [sheetXml('<row><c t="inlineStr"><is><t>12345678901</t></is></c></row>')] }), 'too-much-text', { limits: { textChars: 10 } });
  /* cells are counted over the whole workbook, empty ones included */
  const five = sheetXml('<row r="1"><c r="A1"/><c r="B1"/><c r="C1"><v>1</v></c></row><row r="2"><c r="A2"/><c r="B2"/></row>');
  await refused(book({ sheets: [five, five] }), 'too-many-cells', { limits: { cells: 9 } });
  assert.equal((await read(book({ sheets: [five, five] }), { limits: { cells: 10 } })).ok, true);
  const merges = n => `<worksheet ${NS}><sheetData/><mergeCells>${Array.from({ length: n }, (_, i) => `<mergeCell ref="A${2 * i + 1}:B${2 * i + 1}"/>`).join('')}</mergeCells></worksheet>`;
  await refused(book({ sheets: [merges(6)] }), 'too-many-merged', { limits: { merged: 5 } });
  assert.equal((await read(book({ sheets: [merges(5)] }), { limits: { merged: 5 } })).sheets[0].merged.length, 5);
  /* the limits are fixed for the caller to see, and cannot be changed from outside */
  assert.equal(X.LIMITS.bytes, 100 * 1048576); assert.equal(X.LIMITS.inflated, 256 * 1048576); assert.equal(X.LIMITS.ratio, 200); assert.equal(X.LIMITS.cells, 2e6);
  assert.ok(Object.isFrozen(X.LIMITS) && Object.isFrozen(X));

  for (const c of ['<row r="1"><c r="XFE1"/></row>', '<row r="1"><c r="AAAA1"/></row>', '<row r="1"><c r="a1"/></row>', '<row r="1"><c r="A0"/></row>', '<row r="1"><c r="$A$1"/></row>', '<row r="1"><c r="A"/></row>', '<row r="1"><c r=""/></row>', '<row r="1"><c r="A1:B2"/></row>',
    '<row r="0"/>', '<row r="1048577"/>', '<row r="-1"/>', '<row r="1e3"/>', '<row r="1.0"/>', '<row r="1048576"/><row/>', '<row r="1"><c r="XFD1"/><c/></row>'])
    await refused(book({ sheets: [sheetXml(c)] }), 'bad-ref');
  for (const c of ['<row r="1"><c r="A1"><v>1</v></c><c r="A1"><v>2</v></c></row>', '<row r="1"><c r="B1"/><c r="A1"/></row>', '<row r="2"><c r="A1"/></row>', '<row r="2"/><row r="1"/>', '<row r="3"/><row r="3"/>', '<row r="1"><c r="B1"/></row><row r="1"><c r="C1"/></row>'])
    await refused(book({ sheets: [sheetXml(c)] }), 'cell-order');
  for (const m of ['A1', 'B2:A1', 'A2:A1', 'A1:XFE1', 'A1:A1048577', 'A1:B2:C3', '', '$A$1:$B$2', 'A1:B2 '])
    await refused(book({ sheets: [`<worksheet ${NS}><sheetData/><mergeCells><mergeCell ref="${m}"/></mergeCells></worksheet>`] }), 'bad-ref');
  await refused(book({ sheets: [`<worksheet ${NS}><sheetData/><mergeCells><mergeCell/></mergeCells></worksheet>`] }), 'bad-ref');
  for (const v of ['2', '-1', '1.0', '99999999999', 'x', ' 1'])
    await refused(book({ sheets: [sheetXml(`<row r="1"><c r="A1" t="s"><v>${v}</v></c></row>`)] }), 'bad-string-index');
  /* the last row and column of a sheet are read; the size the sheet claims for itself is not believed */
  const edge = await read(book({ sheets: [`<worksheet ${NS}><dimension ref="A1:B2"/><sheetData><row r="1048576"><c r="XFD1048576"><v>9</v></c></row></sheetData><mergeCells><mergeCell ref="A1:XFD1048576"/></mergeCells></worksheet>`] }));
  assert.deepEqual(edge.sheets[0].cells, [{ row: 1048575, col: 16383, type: 'number', value: 9 }]);
  assert.equal(edge.sheets[0].rows, 1048576); assert.equal(edge.sheets[0].cols, 16384);
  assert.deepEqual(edge.sheets[0].merged, [{ ref: 'A1:XFD1048576', top: 0, left: 0, bottom: 1048575, right: 16383 }]);
  /* cells outside the sheet's table of cells (in another part of the sheet's markup) are not data */
  const outside = await read(book({ sheets: [`<worksheet ${NS}><row r="1"><c r="A1"><v>1</v></c></row><sheetData><row r="1"><c r="A1"><v>2</v></c></row></sheetData><extLst><ext><sheetData><row r="1"><c r="A1"><v>3</v></c></row></sheetData></ext></extLst></worksheet>`] }));
  assert.deepEqual(outside.sheets[0].cells.map(c => c.value), [2]);
});

test('xlsx: without the platform\'s unzip the reader says so; a stored (not compressed) workbook still reads', async () => {
  const none = load({}, ['DecompressionStream']);
  await refused(book(), 'no-unzip', undefined, none);
  const stored = zip(parts().map(f => ({ ...f, store: true })));
  const r = plain(await none.readXlsx(stored));
  assert.equal(r.ok, true, r.message); assert.equal(r.sheets[0].cells[0].value, 1);
});

test('xlsx: damage anywhere never throws: every cut and many flipped bytes give a result or a plain refusal', async () => {
  const b = bytes('raw.xlsx'), codes = new Set();
  const check = async input => {
    const r = await X.readXlsx(input);
    if (r.ok) { assert.equal(r.kind, 'xlsx'); return; }
    assert.ok(typeof r.code === 'string' && typeof r.message === 'string' && r.message.length > 10 && !/[{}]/.test(r.message), r.code);
    assert.notEqual(r.code, 'unreadable', 'every refusal has its own code');
    codes.add(r.code); messages.add(r.message);
  };
  for (let n = 0; n < b.length; n += 7) await check(b.subarray(0, n));
  let seed = 12345;
  const rnd = n => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed % n; };
  for (let i = 0; i < 1500; i++) { const c = Buffer.from(b); for (let k = 0, m = 1 + rnd(3); k < m; k++) c[rnd(c.length)] ^= 1 << rnd(8); await check(c); }
  /* damage inside the parts themselves, repacked with true sizes and checksums */
  const files = parts({ sheets: [sheetXml('<row r="1"><c r="A1" t="s"><v>1</v></c><c r="B1" s="1"><v>61</v></c><c r="C1" t="inlineStr"><is><t>a&amp;b</t></is></c></row>')] });
  for (let i = 0; i < 1500; i++) {
    const which = 1 + rnd(files.length - 1), d = Buffer.from(files[which].data), at = rnd(d.length);
    const mode = rnd(3), e = mode === 0 ? Buffer.concat([d.subarray(0, at), d.subarray(at + 1 + rnd(5))]) : mode === 1 ? Buffer.concat([d.subarray(0, at), Buffer.from('<&"\'>/!['[rnd(8)]), d.subarray(at)]) : (d[at] = 32 + rnd(95), d);
    await check(zip(files.map((f, k) => k === which ? { ...f, data: e } : f)));
  }
  assert.ok(codes.has('zip-damaged') && codes.has('xml-malformed'), [...codes].join(' '));
});

test('xlsx: every refusal and warning is a plain sentence in British English, with no em dash and no markup', async () => {
  const w = await read(bytes('written.xlsx'));
  for (const x of w.warnings) messages.add(x.message);
  for (const o of [{ sheets: [{ xml: '<chartsheet/>', type: 'chartsheet' }] }, { extra: [{ name: 'xl/vbaProject.bin', data: 'x' }] }]) for (const x of (await read(book(o))).warnings) messages.add(x.message);
  for (const d of ['<row><c s="1"><v>60</v></c><c s="1"><v>-1</v></c><c><v>x</v></c></row>', '<row><c s="1"><v>60</v></c><c s="1"><v>60</v></c><c s="1"><v>-1</v></c><c s="1"><v>-1</v></c><c><v>x</v></c><c><v>y</v></c></row>']) for (const x of (await cellsOf(d)).warnings) messages.add(x.message);
  assert.ok(messages.size >= 40, messages.size + ' different messages seen');
  for (const m of messages) {
    assert.doesNotMatch(m, /[\u2014\u2013{}<>]/, m);
    assert.doesNotMatch(m, /\b(color|center|program\b.*\bfavorite|analyze|unzip|inflate|XML|CRC|entity|DOCTYPE|undefined|NaN|null)\b/i, m);
    assert.match(m, /^[A-Z].*\.$/s, m);
  }
  /* every sentence in the reader goes through tr or trn: the source has no bare message */
  const src = fs.readFileSync(path.join(web, 'excel-xlsx.js'), 'utf8');
  assert.equal((src.match(/new Refuse\('[a-z0-9-]+', (?!tr\()/g) || []).length, 0);
  assert.equal((src.match(/warn\('[a-z0-9-]+', (?!trn?\()/g) || []).length, 0);
  assert.doesNotMatch(src, /\beval\b|new Function|innerHTML|document\.|fetch\(|XMLHttpRequest|import\(|require\(/, 'the reader runs nothing, fetches nothing and touches no page');
});

/* ---------- fix round (29 Nov 2026): each of these failed before its fix ---------- */

test('fix 1: in the 1904 system day 0 is 1 January 1904; a time is a time only when the number format shows a time alone', async () => {
  /* Expected values follow Excel's own rule (the 1904 system counts from 1 January 1904 as day 0), not openpyxl,
     which reads every value under one day as a time of day in both systems and so loses that date. */
  const f = (v, d, t) => plain(X._test.fromSerial(v, d, t));
  assert.deepEqual(f(0, true), { part: 'date', value: '1904-01-01' });
  assert.deepEqual(f(0.5, true), { part: 'datetime', value: '1904-01-01T12:00:00' });
  assert.deepEqual(f(0.5, true, true), { part: 'time', value: '12:00:00' });
  assert.deepEqual(f(0, true, true), { part: 'time', value: '00:00:00' });
  assert.deepEqual(f(0.25, false), { part: 'time', value: '06:00:00' }, 'the 1900 system has no day 0, so a value under one day is a time');
  assert.deepEqual(f(0.25, false, true), { part: 'time', value: '06:00:00' });
  const k = X._test.formatKind;
  for (const id of [18, 19, 20, 21, 45, 47]) assert.equal(k(id), 3, 'built-in time ' + id);
  for (const id of [14, 15, 16, 17, 22]) assert.equal(k(id), 1, 'built-in date ' + id);
  for (const c of ['hh:mm:ss', 'h:mm AM/PM', 'h:mm', 'mm:ss', 'mm:ss.0', 'h "h" mm', '[$-409]h:mm:ss AM/PM', 'h:mm A/P']) assert.equal(k(200, c), 3, c);
  for (const c of ['yyyy-mm-dd', 'yyyy-mm-dd hh:mm', 'd/m/yy h:mm', 'mmm', 'mmmm h:mm', 'mm', 'm/d', 'yy']) assert.equal(k(200, c), 1, c);
  /* in a file: styles 1 date (14), 3 time (21), 4 date and time (22) */
  const styles = `<styleSheet ${NS}><cellXfs><xf numFmtId="0"/><xf numFmtId="14"/><xf numFmtId="164"/><xf numFmtId="21"/><xf numFmtId="22"/></cellXfs></styleSheet>`;
  const d = '<row r="1"><c r="A1" s="1"><v>0</v></c><c r="B1" s="4"><v>0.5</v></c><c r="C1" s="3"><v>0.5</v></c><c r="D1" s="3"><v>0</v></c><c r="E1" s="1"><v>0.75</v></c><c r="F1" s="3"><v>2.5</v></c></row>';
  const m = await cellsOf(d, { pr: '<workbookPr date1904="1"/>', styles });
  assert.deepEqual(m.sheets[0].cells.map(c => [c.part, c.value, c.serial]), [['date', '1904-01-01', 0], ['datetime', '1904-01-01T12:00:00', 0.5], ['time', '12:00:00', 0.5], ['time', '00:00:00', 0], ['datetime', '1904-01-01T18:00:00', 0.75], ['datetime', '1904-01-03T12:00:00', 2.5]]);
  const w = await cellsOf(d, { styles });
  assert.deepEqual(w.sheets[0].cells.map(c => [c.part, c.value]), [['time', '00:00:00'], ['time', '12:00:00'], ['time', '12:00:00'], ['time', '00:00:00'], ['time', '18:00:00'], ['datetime', '1900-01-02T12:00:00']]);
});

test('fix 2: the name in front of a part\'s data must be the name in the list: shorter, longer or one byte different are all refused', async () => {
  for (const localName of ['xl/workbook.xm', 'xl/workbook.xmlx', 'xl/workbook.xmm', 'xl/workbook.XML', 'xl/sharedStrings.xml'.slice(0, 15)])
    await refused(book({ change: f => { f[1].localName = localName; } }), 'zip-damaged');
  for (const [i, localName] of [[5, 'xl/worksheets/sheet1.xm'], [5, 'xl/worksheets/sheet1.xmll'], [5, 'xl/worksheets/sheet2.xml'], [0, '_rels/.relt']])
    await refused(book({ change: f => { f[i].localName = localName; } }), 'zip-damaged');
});

test('fix 3: unzipping feeds the platform about 64 KB at a time, so a part that lies about its size is stopped within one piece', async () => {
  const fed = [];
  const Counting = function (format) {
    const ds = new DecompressionStream(format), w = ds.writable.getWriter();
    return { readable: ds.readable, writable: { getWriter: () => ({ get ready() { return w.ready; }, write(c) { fed.push(c.length); return w.write(c); }, close() { return w.close(); }, abort(r) { return w.abort(r); } }) } };
  };
  const reader = load({ DecompressionStream: Counting });
  /* data that barely compresses: about 1 MB in the zip, said to be 1,000 bytes */
  let seed = 7; const noise = Buffer.alloc(1048576); for (let i = 0; i < noise.length; i++) { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; noise[i] = 97 + ((seed >>> 8) & 0xffff) % 26; }
  const sheet = Buffer.concat([Buffer.from(`<worksheet ${NS}><sheetData/><!--`), noise, Buffer.from('--></worksheet>')]);
  const honest = book({ change: f => { f[5].data = sheet; } });
  assert.ok(honest.length > 500000, 'the part is large in the zip: ' + honest.length);
  fed.length = 0;
  assert.equal((await reader.readXlsx(honest)).ok, true);
  assert.ok(Math.max(...fed) <= 65536, 'no piece over 64 KB: ' + Math.max(...fed));
  assert.ok(fed.filter(n => n === 65536).length >= 7, 'the large part went in as several pieces');
  fed.length = 0;
  await refused(book({ change: f => { f[5].data = sheet; f[5].usize = 1000; } }), 'zip-size', undefined, reader);
  const big = fed.filter(n => n === 65536).length;
  assert.ok(big <= 2, `stopped after ${big} pieces of the lying part, not all of it`);
});

test('fix 4: a sheet name is cut to 31 characters and loses direction and control characters, in the result and in every warning', async () => {
  const one = sheetXml('<row r="1"><c r="A1"><f>1</f></c></row>');
  const long = 'A'.repeat(29) + '\u{1F9EA}' + 'BCDEFG', rtl = 'ok‮gnp.exe⁦‏؜\u0085\u007F&#9;&#10;end';
  const r = await read(book({ sheets: [{ xml: one, name: long }, { xml: one, name: rtl }, { xml: one, name: 'Plain name' }, { xml: '<chartsheet/>', type: 'chartsheet', name: 'C'.repeat(40) }] }));
  assert.equal(r.ok, true, r.message);
  assert.deepEqual(r.sheets.map(s => s.name), ['A'.repeat(29) + '\u{1F9EA}B', 'okgnp.exeend', 'Plain name', 'C'.repeat(31)]);
  const bad = /[\u0000-\u001f\u007f-\u009f؜‎‏‪-‮⁦-⁩]/;
  assert.doesNotMatch(JSON.stringify(plain(r.sheets.map(s => s.name))) + r.warnings.map(w => w.message + w.sheet).join(''), bad);
  assert.equal(r.warnings.some(w => w.message.includes('C'.repeat(32)) || w.message.includes('BCD')), false, 'no warning carries the uncut name');
  const changed = r.warnings.filter(w => w.code === 'sheet-name-changed');
  assert.deepEqual(changed.map(w => w.sheet), ['A'.repeat(29) + '\u{1F9EA}B', 'okgnp.exeend', 'C'.repeat(31)]);
  for (const w of changed) { assert.ok(w.message.includes('"' + w.sheet + '"')); messages.add(w.message.replace(w.sheet, 'S')); }
  assert.deepEqual(r.warnings.filter(w => w.code === 'formula-no-value').map(w => w.sheet), ['A'.repeat(29) + '\u{1F9EA}B', 'okgnp.exeend', 'Plain name']);
  assert.equal((await read(book({ sheets: [{ xml: one, name: 'x'.repeat(31) }] }))).warnings.some(w => w.code === 'sheet-name-changed'), false, '31 characters is not cut');

  /* zero-width characters are stripped; names that look alike after cleaning are refused */
  const zw = await read(book({ sheets: [{ xml: one, name: 'Da\u200Bta\u00AD\uFEFF\u2060' }] }));
  assert.deepEqual(zw.sheets.map(s => s.name), ['Data']);
  assert.deepEqual((await read(book({ sheets: [{ xml: one, name: 'a\u200Cb\u200Dc' }] }))).sheets.map(s => s.name), ['a\u200Cb\u200Dc'], 'joiners are kept');
  assert.ok(zw.warnings.some(w => w.code === 'sheet-name-changed'));
  for (const pair of [['Da\u200Bta', 'Data'], ['\u202EData', 'Da\u200Bta'], ['Data', 'DATA']]) {
    const r = await refused(book({ sheets: [{ xml: one, name: pair[0] }, { xml: one, name: pair[1] }] }), 'duplicate-sheet-name');
    assert.doesNotMatch(r.message, /[\u200b\u202e]/);
  }
  assert.equal((await read(book({ sheets: [{ xml: one, name: 'Data' }, { xml: one, name: 'Data2' }] }))).ok, true);
  for (const pair of [['CO\u2082', 'CO2'], ['x\u00B2', 'x2'], ['\u30C7\u30FC\u30BF\uFF11', '\u30C7\u30FC\u30BF1']]) assert.equal((await read(book({ sheets: [{ xml: one, name: pair[0] }, { xml: one, name: pair[1] }] }))).ok, true, pair[0] + ' and ' + pair[1] + ' are different names');
  await refused(book({ sheets: [{ xml: one, name: 'Sheet1' }, { xml: one, name: 'sheet1' }] }), 'duplicate-sheet-name');
});

test('xlsx: too many cells is refused before the full parse, prefixed cell tags counted too', async () => {
  const row = `<row r="1">${'<x:c><x:v>1</x:v></x:c>'.repeat(30)}</row>`;
  const xml = `<x:worksheet xmlns:x="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><x:sheetData>${row}<broken`;   /* would be malformed if parsed */
  await refused(book({ sheets: [xml] }), 'too-many-cells', { limits: { cells: 20 } });
  const plainXml = `<worksheet ${NS}><sheetData>${'<row><c><v>1</v></c></row>'.repeat(30)}<broken`;
  await refused(book({ sheets: [plainXml] }), 'too-many-cells', { limits: { cells: 20 } });
});

test('xlsx: a t="d" time keeps the milliseconds, and digits beyond them are cut, not rounded into the next second', async () => {
  const r = await cellsOf('<row><c t="d"><v>2024-03-05T23:59:59.9999</v></c><c t="d"><v>2024-03-05T10:00:00.5</v></c><c t="d"><v>2024-03-05T10:00:00.0004</v></c><c t="d"><v>2024-03-05T10:00:00.123456789</v></c></row>');
  assert.deepEqual(r.sheets[0].cells.map(c => c.value), ['2024-03-05T23:59:59.999', '2024-03-05T10:00:00.500', '2024-03-05T10:00:00', '2024-03-05T10:00:00.123']);
});

test('fix 5: merged blocks and hidden column ranges are counted over the whole workbook; no part is read twice', async () => {
  const s = n => `<worksheet ${NS}><cols>${'<col min="1" max="2" hidden="1"/>'.repeat(n)}</cols><sheetData/><mergeCells>${Array.from({ length: n }, (_, i) => `<mergeCell ref="A${i + 1}:B${i + 1}"/>`).join('')}</mergeCells></worksheet>`;
  await refused(book({ sheets: [s(3), s(3)] }), 'too-many-merged', { limits: { merged: 5 } });
  assert.equal((await read(book({ sheets: [s(3), s(2)] }), { limits: { merged: 5 } })).ok, true);
  await refused(book({ sheets: [s(3), s(3)] }), 'too-many-hidden', { limits: { hiddenRanges: 5 } });
  assert.equal((await read(book({ sheets: [s(3), s(2)] }), { limits: { hiddenRanges: 5 } })).ok, true);
  assert.equal(X.LIMITS.hiddenRanges, 100000);
  const one = sheetXml('<row r="1"><c r="A1"><v>1</v></c></row>');
  await refused(book({ sheets: [{ xml: one }, { target: 'worksheets/sheet1.xml' }] }), 'part-twice');
  await refused(book({ sheets: [{ xml: one }, { target: 'worksheets/../worksheets/SHEET1.xml' }] }), 'part-twice');
  await refused(book({ sheets: [{ xml: one }, { target: 'sharedStrings.xml' }] }), 'part-twice');
  await refused(book({ sheets: [{ xml: one }, { target: 'workbook.xml' }] }), 'part-twice');
});

test('fix 6: without Tally\'s words loaded the reader still answers, with a fixed English sentence, and never throws', async () => {
  const ctx = { TextDecoder, DecompressionStream, crypto: webcrypto };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(web, 'excel-xlsx.js'), 'utf8'), ctx, { filename: 'excel-xlsx.js' });
  for (const input of [Buffer.from('not a zip'), null, book({}, { total: 9 }), bytes('written.xlsx')]) {
    const r = plain(await ctx.TallyExcel.readXlsx(input));
    if (!r.ok) assert.deepEqual(r, { ok: false, code: 'unreadable', message: 'The file could not be read.' });
  }
});

test('fix 7: this test file is in the list npm test runs', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(here, '..', 'package.json'), 'utf8'));
  assert.match(pkg.scripts.test, /tests\/prism-pzfx\.test\.mjs tests\/excel-xlsx\.test\.mjs /);
});
