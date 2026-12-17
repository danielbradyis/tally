// Reader for files exported from GraphPad Prism (CSV or TXT from its Export button, or pasted text): job prism-reader.
// Step 0: what exists (data.js CSV reading, the engine's front door) on Daniel's five real exports, before new code.
// Steps 1 to 4: source/web/prism-export.js and prism-map.json.
// This reader refuses .pzfx and .prism content; .pzfx tables are read by prism-pzfx.js (tests/prism-pzfx.test.mjs,
// step 5, 28 Nov 2026, on the conditions of tally/docs/jobs/prism-explore/LEGAL.md). The fixtures here are Daniel's own exports.
// Run from tally/:  node --test tests/prism-export.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { load, META } from '../engine/results/index.mjs';

const here = path.dirname(fileURLToPath(import.meta.url)), web = path.join(here, '..', 'source', 'web');
const fixtures = path.join(here, 'fixtures', 'prism'), raw = path.join(here, '..', 'docs', 'design', 'raw');
const FILES = {
  'tukey-sericin.txt': '2026-11-26-daniel-prism-export-tukey-sericin-session_01UZiJVARDhxpt4ZGJ3dQi3y.txt',
  'water-content-data.csv': '2026-11-26-daniel-prism-export-water-content-data-session_01UZiJVARDhxpt4ZGJ3dQi3y.csv',
  'water-content-data.txt': '2026-11-26-daniel-prism-export-water-content-data-session_01UZiJVARDhxpt4ZGJ3dQi3y.txt',
  'water-content-2way-anova.csv': '2026-11-26-daniel-prism-export-water-content-2way-anova-session_01UZiJVARDhxpt4ZGJ3dQi3y.csv',
  'water-content-2way-anova.txt': '2026-11-26-daniel-prism-export-water-content-2way-anova-session_01UZiJVARDhxpt4ZGJ3dQi3y.txt',
};
const bytes = name => fs.readFileSync(path.join(fixtures, name));
const text = name => bytes(name).toString('utf8');
const sha = b => createHash('sha256').update(b).digest('hex');

/* ---------- step 0: what exists ---------- */

const ctx = { TextDecoder };
vm.createContext(ctx);
for (const f of ['stats.js', 'data.js']) vm.runInContext(fs.readFileSync(path.join(web, f), 'utf8'), ctx, { filename: f });
const D = ctx.TallyData;
/* data.js runs in its own context, so its arrays are copied before a deep comparison */
const plain = v => JSON.parse(JSON.stringify(v));

test('step 0: the fixtures are Daniel\'s five exports, unchanged', () => {
  for (const [name, original] of Object.entries(FILES)) assert.equal(sha(bytes(name)), sha(fs.readFileSync(path.join(raw, original))), name);
});

test('step 0: data.js decodeBytes and parseDelimited read each export (BOM dropped, CRLF, the delimiter given, never guessed since 29 Nov 2026; all but the results CSV are rectangles)', () => {
  const shape = { 'tukey-sericin.txt': [50, 9, '\t'], 'water-content-data.csv': [4, 31, ','], 'water-content-data.txt': [4, 31, '\t'],
    'water-content-2way-anova.csv': [29, 8, ','], 'water-content-2way-anova.txt': [29, 8, '\t'] };
  for (const [name, [rows, cols, delim]] of Object.entries(shape)) {
    const decoded = D.decodeBytes(bytes(name));
    assert.equal(decoded.note, null, name + ' is UTF-8');
    assert.notEqual(decoded.text.charCodeAt(0), 0xfeff, name + ': byte-order mark dropped');
    const p = D.parseDelimited(decoded.text, delim);
    assert.equal(p.delim, delim, name);
    assert.equal(p.rows.length, rows, name + ' rows');
    /* the results CSV is ragged: three rows hold an unquoted comma inside a cell (the finding below) */
    if (name === 'water-content-2way-anova.csv') assert.deepEqual([...new Set(p.rows.map(r => r.length))].sort(), [8, 9], name + ' widths');
    else for (const r of p.rows) assert.equal(r.length, cols, name + ' width');
    for (const r of p.rows) for (const c of r) assert.ok(!/[\r\n]/.test(c), name + ': no line break left in a cell');
  }
});

test('step 0: data.js gives the CSV and the TXT of one export the same cells', () => {
  for (const base of ['water-content-data', 'water-content-2way-anova']) {
    const a = plain(D.parseDelimited(D.decodeBytes(bytes(base + '.txt')).text, '\t').rows);
    /* the results CSV holds unquoted commas inside cells ("F (2, 24) = 1.750"), so its cells differ: recorded below */
    const b = plain(D.parseDelimited(D.decodeBytes(bytes(base + '.csv')).text, ',').rows);
    if (base === 'water-content-data') assert.deepEqual(b, a);
    else assert.equal(b.length, a.length);
  }
});

test('step 0 finding: a results CSV from Prism is not valid CSV: "F (DFn, DFd)" and "F (2, 24) = 1.750" are unquoted', () => {
  const csv = plain(D.parseDelimited(D.decodeBytes(bytes('water-content-2way-anova.csv')).text, ',').rows);
  const txt = plain(D.parseDelimited(D.decodeBytes(bytes('water-content-2way-anova.txt')).text, '\t').rows);
  assert.deepEqual(txt[11].slice(0, 6), ['ANOVA table', 'SS', 'DF', 'MS', 'F (DFn, DFd)', 'P value']);
  assert.deepEqual(csv[11].slice(0, 7), ['ANOVA table', 'SS', 'DF', 'MS', 'F (DFn', ' DFd)', 'P value'], 'the existing reader splits the heading in two');
  assert.deepEqual(csv[12].slice(4, 7), ['F (2', ' 24) = 1.750', 'P=0.1953'], 'and the F cell, moving the P value one column right');
  assert.equal(txt[12][4], 'F (2, 24) = 1.750');
});

test('step 0 finding: data.js keeps a decimal comma as text and knows no groups or results sheets (so a new reader is needed)', () => {
  assert.equal(D.parseNumber('9,63064833'), null);
  assert.equal(D.parseNumber('9.63064833'), 9.63064833);
  const t = D.tableFromText(D.decodeBytes(bytes('water-content-data.csv')).text, 'x');
  assert.equal(t.cols.length, 31);
  assert.equal(t.cols.filter(c => c.name === 'Male').length, 10, 'ten columns all named Male: the replicates of one group are not joined');
  assert.equal(t.cols[0].name, 'Column 1', 'the row titles become a column with a made-up name');
});

test('step 0: the engine loads whole and its two-way test runs on the exported data', async () => {
  const A = await load();
  assert.deepEqual(A.unavailable, []);
  assert.ok('twoway' in META && typeof A.twoway === 'function');
  const rows = D.parseDelimited(D.decodeBytes(bytes('water-content-data.txt')).text, '\t').rows;
  const value = [], row = [], column = [];
  for (const r of rows.slice(1)) for (let j = 1; j < r.length; j++) {
    if (r[j] === '' || rows[0][j] === 'Mixed') continue;
    value.push(D.parseNumber(r[j])); row.push(r[0]); column.push(rows[0][j]);
  }
  assert.equal(value.length, 30);
  const res = await A.twoway({ value, row, column }, { response: 'value', factor: 'row', by: 'column' });
  assert.equal(res.ok, true);
  assert.equal(res.test.type, 3);
  assert.equal(res.test.residualDf, 24);
  assert.deepEqual(res.test.rows.map(r => r.term), ['row', 'column', 'row:column']);
  assert.deepEqual(res.cells.map(c => c.n), [5, 5, 5, 5, 5, 5]);
});

/* ---------- step 1: source/web/prism-export.js, the data table ---------- */

for (const f of ['i18n.js', 'prism-export.js']) vm.runInContext(fs.readFileSync(path.join(web, f), 'utf8'), ctx, { filename: f });
const P = ctx.TallyPrism;
const codes = r => plain(r.warnings).map(w => w.code);
/* the exported table with a decimal comma, as Prism writes it then: tabs or semicolons between cells */
const withComma = delim => text('water-content-data.txt').replace(/\./g, ',').replace(/\t/g, delim);

test('step 1: the data export reads the same from TXT and CSV: row titles, three groups of ten replicates, blanks counted', () => {
  const a = plain(P.readData(bytes('water-content-data.txt'))), b = plain(P.readData(bytes('water-content-data.csv')));
  assert.equal(a.ok, true);
  assert.equal(a.delimiter, '\t'); assert.equal(b.delimiter, ',');
  assert.deepEqual(a.table, b.table);
  assert.deepEqual(a.warnings, []);
  const t = a.table;
  assert.deepEqual(t.rowTitles, ['Hap1', 'Hap2', 'Hap1/2']);
  assert.deepEqual(t.groups.map(g => [g.title, g.replicates]), [['Male', 10], ['Female', 10], ['Mixed', 10]]);
  assert.equal(t.rows, 3);
  assert.equal(t.values, 60); assert.equal(t.blanks, 30); assert.deepEqual(t.unread, []);
  assert.deepEqual(t.groups[0].values[0], [9.63064833, 9.446361097, 9.547906188, 9.421967751, 9.406034778, null, null, null, null, null]);
  assert.equal(t.groups[1].values[2][4], 8.24540999);
  assert.equal(t.groups[2].values[1][9], 10.5605645);
  for (const g of t.groups) for (const r of g.values) assert.equal(r.length, 10);
});

test('step 1: text gives the same table as bytes, and a pasted table without the byte-order mark too', () => {
  const a = plain(P.readData(bytes('water-content-data.txt')).table);
  assert.deepEqual(plain(P.readData(text('water-content-data.txt')).table), a);
  assert.deepEqual(plain(P.readData(text('water-content-data.txt').replace(/^﻿/, '').replace(/\r\n/g, '\n')).table), a);
});

test('step 1: the delimiter is the first of tab, semicolon, comma that gives every row one width', () => {
  assert.equal(P.readData('\tA\tA\nr1\t1\t2\nr2\t3\t4\n').delimiter, '\t');
  assert.equal(P.readData(';A;A\nr1;1;2\nr2;3;4\n').delimiter, ';');
  assert.equal(P.readData(',A,A\nr1,1,2\nr2,3,4\n').delimiter, ',');
  /* a title holding a comma does not break a tab file */
  const r = plain(P.readData('\tA, old\tA, old\nr1\t1\t2\n'));
  assert.equal(r.delimiter, '\t');
  assert.deepEqual(r.table.groups.map(g => [g.title, g.replicates]), [['A, old', 2]]);
  const ragged = P.readData('\tA\tA\nr1\t1\nr2\t3\t4\n');
  assert.equal(ragged.ok, false); assert.equal(ragged.code, 'ragged');
});

test('step 1: refusals carry a code and a sentence: empty, over-size, not text, NUL bytes, .pzfx and .prism content', () => {
  const refused = (input, code, opts) => { const r = P.readData(input, opts); assert.equal(r.ok, false, code); assert.equal(r.code, code); assert.ok(typeof r.message === 'string' && r.message.length > 10, code + ' has a sentence'); assert.ok(!/[{}]/.test(r.message), code + ': placeholders filled'); };
  refused(new Uint8Array(0), 'empty');
  refused('', 'empty');
  refused(' \r\n \n', 'empty');
  refused(bytes('water-content-data.txt'), 'too-large', { maxBytes: 100 });
  refused(text('water-content-data.txt'), 'too-large', { maxBytes: 100 });
  refused(new Uint8Array(P.MAX_BYTES + 1), 'too-large');
  /* a table over the reader's limits says which limit, in data.js's words (fuzz-fix round 1) */
  const rows = P.readData('A\tB\n' + '1\t2\n'.repeat(D.LIMITS.rows + 1));
  assert.equal(rows.code, 'too-large'); assert.match(rows.message, /1,048,576 rows/);
  const res = P.readResults('A\tB\n' + '1\t2\n'.repeat(D.LIMITS.rows + 1));
  assert.equal(res.code, 'too-large'); assert.match(res.message, /1,048,576 rows/);
  refused(Buffer.from('\tA\tA\nr1\t1\u0000\t2\n'), 'not-text');
  refused(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0x0d]), 'not-text');
  refused(42, 'not-text');
  refused(Buffer.from('PK\u0003\u0004rest of a zip'), 'prism-file');
  refused('PK\u0003\u0004rest of a zip', 'prism-file');
  refused('<?xml version="1.0" encoding="UTF-8"?><GraphPadPrismFile PrismXMLVersion="5.00"></GraphPadPrismFile>', 'prism-file');
  refused('﻿  <GraphPadPrismFile PrismXMLVersion="5.00">', 'prism-file');
  refused(fs.readFileSync(path.join(here, '..', 'docs', 'jobs', 'prism-samples', 'files', 'sbp.pzfx')), 'prism-file');
  refused('\tA\tA\n', 'no-data');
  refused('\tA\tA\nr1\t\t\n', 'no-data');
  /* a results sheet (first row all blank) is not taken for a data table */
  refused(bytes('water-content-2way-anova.txt'), 'not-a-data-table');
});

test('step 1: a decimal comma is read only when the delimiter is not a comma, and said', () => {
  const dot = plain(P.readData(bytes('water-content-data.txt')).table);
  for (const delim of ['\t', ';']) {
    const r = plain(P.readData(withComma(delim)));
    assert.equal(r.ok, true); assert.equal(r.delimiter, delim); assert.equal(r.decimal, ',');
    assert.deepEqual(codes(r), ['decimal-comma']);
    assert.deepEqual(r.table, dot, 'the same numbers as the export with a decimal point');
  }
  assert.equal(P.readData(bytes('water-content-data.txt')).decimal, '.');
  /* comma as delimiter: "9,63" is two cells, so the widths differ and the file is refused, never half-read */
  const r = P.readData(',A,A\nr1,9,63,9,45\nr2,1,2\n');
  assert.equal(r.ok, false); assert.equal(r.code, 'ragged');
  /* a decimal point anywhere means the comma is not a decimal sign: that cell is reported, not converted */
  const mixed = plain(P.readData('\tA\tA\nr1\t1.5\t1,234\n'));
  assert.equal(mixed.decimal, '.');
  assert.deepEqual(mixed.table.unread, [{ group: 0, row: 0, replicate: 1, text: '1,234' }]);
});

test('step 1: a cell that is neither a number nor blank is reported with its place and never read as blank', () => {
  const r = plain(P.readData('\tA\tA\tB\nr1\t1\t2*\t3\nr2\tn/a\t\t12 mg\n'));
  assert.equal(r.ok, true);
  assert.deepEqual(r.table.unread, [{ group: 0, row: 0, replicate: 1, text: '2*' }, { group: 0, row: 1, replicate: 0, text: 'n/a' }, { group: 1, row: 1, replicate: 0, text: '12 mg' }]);
  assert.deepEqual(r.table.groups[0].values, [[1, '2*'], ['n/a', null]]);
  assert.deepEqual(r.table.groups[1].values, [[3], ['12 mg']]);
  assert.equal(r.table.values, 2); assert.equal(r.table.blanks, 1);
  const w = r.warnings.find(x => x.code === 'cells-not-numbers');
  assert.equal(w.count, 3); assert.match(w.message, /^3 cells .*"2\*"/);
  /* basic rule: every cell is a number, a blank or reported */
  const t = r.table, cells = t.groups.reduce((n, g) => n + g.replicates * t.rows, 0);
  assert.equal(t.values + t.blanks + t.unread.length, cells);
});

test('step 1: only adjacent columns with one title join; untitled columns and a title used apart are kept separate and said', () => {
  const r = plain(P.readData('\tA\tA\tB\tA\t\t\nr1\t1\t2\t3\t4\t5\t6\n'));
  assert.deepEqual(r.table.groups.map(g => [g.title, g.replicates]), [['A', 2], ['B', 1], ['A', 1], ['', 1], ['', 1]]);
  assert.deepEqual(codes(r).sort(), ['title-repeated', 'untitled-columns']);
  /* a table with no row titles (every column titled) keeps its first column as data */
  const c = plain(P.readData('Control,Treated\n1,2\n3,4\n'));
  assert.equal(c.table.rowTitles, null);
  assert.deepEqual(c.table.groups.map(g => g.values), [[[1], [3]], [[2], [4]]]);
  /* an untitled first column of numbers could be row titles or data: kept as data, and said */
  const u = plain(P.readData('\tA\tA\n1\t5\t6\n2\t7\t8\n'));
  assert.equal(u.table.rowTitles, null);
  assert.deepEqual(codes(u), ['first-column-untitled', 'untitled-columns']);
  assert.equal(u.table.values, 6);
});

test('step 1: the engine run on the reader\'s table uses only what the reader gives (30 values of Male and Female)', async () => {
  const A = await load(), t = P.readData(bytes('water-content-data.csv')).table;
  const value = [], row = [], column = [];
  for (const g of t.groups) if (g.title !== 'Mixed') g.values.forEach((reps, i) => { for (const v of reps) if (typeof v === 'number') { value.push(v); row.push(t.rowTitles[i]); column.push(g.title); } });
  assert.equal(value.length, 30);
  const res = await A.twoway({ value, row, column }, { response: 'value', factor: 'row', by: 'column' });
  assert.equal(res.ok, true); assert.equal(res.test.residualDf, 24);
});

/* ---------- step 3: source/web/prism-map.json (Prism table kinds and analyses to Tally's) ---------- */

const MAPFILE = JSON.parse(fs.readFileSync(path.join(web, 'prism-map.json'), 'utf8'));

test('step 3: every id in prism-map.json is an engine id; the rows are MAP.md\'s; only titles seen on a real sheet are listed', () => {
  assert.equal(MAPFILE.analyses.length, 50, 'the 49 rows of MAP.md, plus Tukey after two-way (Daniel\'s export)');
  for (const a of MAPFILE.analyses) {
    assert.ok(a.table && a.analysis && Array.isArray(a.printed) && Array.isArray(a.ids) && a.state, a.analysis);
    for (const id of a.ids) assert.ok(id in META, id + ' is an engine id');
    if (a.state === 'none') assert.deepEqual(a.ids, [], a.analysis);
    else assert.ok(a.ids.length > 0, a.analysis);
  }
  assert.equal(MAPFILE.analyses.filter(a => a.state === 'none').length, 4);
  const printed = MAPFILE.analyses.flatMap(a => a.printed);
  assert.deepEqual(printed, ['Two-way ANOVA', "Holm-Sidak's multiple comparisons test", "Tukey's multiple comparisons test"]);
  assert.equal(new Set(printed).size, printed.length, 'a printed title names one row only');
  assert.deepEqual(MAPFILE.tables.map(t => t.kind), ['column', 'grouped', 'nested', 'xy', 'survival']);
});

/* ---------- step 2: the results sheet ---------- */

const R = name => plain(P.readResults(bytes(name), { map: MAPFILE }));
const cut = r => ({ tableAnalysed: r.tableAnalysed, test: r.test, columnsUsed: r.columnsUsed, factors: r.factors, nValues: r.nValues, sections: r.sections, decimal: r.decimal });

test('step 2: the results TXT gives the test, the table analysed, the columns used and the factor names', () => {
  const r = R('water-content-2way-anova.txt');
  assert.equal(r.ok, true); assert.equal(r.repaired, false); assert.equal(r.delimiter, '\t');
  assert.deepEqual(r.warnings, []);
  assert.equal(r.tableAnalysed, 'Escaralata_Water content_invers');
  assert.deepEqual(r.test, { printed: 'Two-way ANOVA', variant: 'Ordinary', ids: ['twoway', 'logtwoway', 'twowayvar'], state: 'built', table: 'grouped' });
  assert.deepEqual(r.columnsUsed, ['Male', 'Female'], 'the table also holds Mixed, which was not analysed');
  assert.deepEqual(r.factors, { rows: { name: 'Haplotype', levels: 3 }, columns: { name: 'Sex', levels: 2 } });
  assert.equal(r.nValues, 30);
  assert.deepEqual(r.sections.map(s => [s.title, s.rows.length]), [['Table Analyzed', 0], ['Two-way ANOVA', 1], ['Source of Variation', 3], ['ANOVA table', 5], ['Difference between column means', 5], ['Data summary', 3]]);
});

test('step 2: the numbers keep the digits Prism printed, in every cell form seen', () => {
  const r = R('water-content-2way-anova.txt');
  const row = (s, l) => P.find(r, s, l);
  assert.deepEqual(plain(row('ANOVA table', 'Haplotype').cells), [
    { kind: 'number', text: '34.16', value: 34.16, valueText: '34.16' },
    { kind: 'number', text: '2', value: 2, valueText: '2' },
    { kind: 'number', text: '17.08', value: 17.08, valueText: '17.08' },
    { kind: 'f', text: 'F (2, 24) = 107.8', dfn: 2, dfd: 24, value: 107.8, valueText: '107.8' },
    { kind: 'p', text: 'P<0.0001', op: '<', value: 0.0001, valueText: '0.0001' }]);
  assert.deepEqual(plain(row('ANOVA table', 'Interaction').by['F (DFn, DFd)']), { kind: 'f', text: 'F (2, 24) = 1.750', dfn: 2, dfd: 24, value: 1.75, valueText: '1.750' });
  assert.deepEqual(plain(row('ANOVA table', 'Sex').by['P value']), { kind: 'p', text: 'P=0.3714', op: '=', value: 0.3714, valueText: '0.3714' });
  assert.equal(row('ANOVA table', 'Residual').cells.length, 3, 'trailing blank cells dropped, none invented');
  assert.deepEqual(plain(row('Source of Variation', 'Haplotype').cells.map(c => c.kind)), ['number', 'bound', 'text', 'text']);
  assert.deepEqual(plain(row('Source of Variation', 'Haplotype').by['P value']), { kind: 'bound', text: '<0.0001', op: '<', value: 0.0001, valueText: '0.0001' });
  assert.equal(row('Source of Variation', 'Haplotype').by['P value summary'].text, '****');
  assert.deepEqual(plain(row('Difference between column means', '95% CI of difference').cells), [{ kind: 'range', text: '-0.4324 to 0.1676', low: -0.4324, high: 0.1676, lowText: '-0.4324', highText: '0.1676' }]);
  assert.equal(row('Difference between column means', 'Mean of Female').cells[0].text, '9.530', 'the trailing zero is kept');
  assert.equal(row('Two-way ANOVA', 'Alpha').cells[0].value, 0.05);
  /* half a unit in the last printed digit */
  for (const [t, h] of [['107.8', 0.05], ['24', 0.5], ['0.8299', 0.00005], ['1.750', 0.0005], ['-0.1324', 0.00005], ['42.00', 0.005], ['1.5e-3', 0.00005], ['.5', 0.05], ['9,63', 0.005]]) assert.ok(Math.abs(P.halfUnit(t) - h) < h * 1e-9, t);
  assert.ok(Number.isNaN(P.halfUnit('ns')));
});

test('step 2: Prism\'s results CSV (unquoted commas inside cells) is repaired to the same cells as the TXT, and said', () => {
  const csv = R('water-content-2way-anova.csv'), txt = R('water-content-2way-anova.txt');
  assert.equal(csv.ok, true); assert.equal(csv.repaired, true); assert.equal(csv.delimiter, ',');
  assert.deepEqual(csv.warnings.map(w => [w.code, w.count]), [['csv-repaired', 4]], 'the heading and three F cells');
  assert.deepEqual(cut(csv), cut(txt));
});

test('step 2: a results CSV that cannot be repaired safely is refused with a plain reason, never half-read', () => {
  /* a comma inside a cell with no brackets round it: nothing says which two cells belong together */
  const bad = text('water-content-2way-anova.csv').replace('Escaralata_Water content_invers', 'Water, content');
  const r = P.readResults(bad, { map: MAPFILE });
  assert.equal(r.ok, false); assert.equal(r.code, 'results-ragged'); assert.match(r.message, /TXT/);
  /* the same title in the TXT is no trouble */
  const ok = P.readResults(text('water-content-2way-anova.txt').replace('Escaralata_Water content_invers', 'Water, content'), { map: MAPFILE });
  assert.equal(ok.tableAnalysed, 'Water, content');
  const ragged = P.readResults('\t\t\nA\t1\nB\t1\t2\t3\n');
  assert.equal(ragged.ok, false); assert.equal(ragged.code, 'results-ragged');
  for (const [input, code] of [['', 'empty'], [Buffer.from('PK\u0003\u0004x'), 'prism-file'], ['<?xml version="1.0"?><GraphPadPrismFile/>', 'prism-file'], [Buffer.from('label\tvalue\nrow one\t1\u0000\nrow two\t2\n'), 'not-text']]) {
    const x = P.readResults(input); assert.equal(x.ok, false); assert.equal(x.code, code);
  }
});

test('step 2: the Tukey sheet reads with its families; what it does not say is not assumed', () => {
  const r = R('tukey-sericin.txt');
  assert.equal(r.ok, true);
  assert.deepEqual(r.test, { printed: "Tukey's multiple comparisons test", variant: null, ids: ['named_posthoc'], state: 'built (which named tests: check per name in job 7)', table: 'grouped' });
  assert.equal(r.tableAnalysed, null); assert.equal(r.columnsUsed, null); assert.equal(r.factors, null); assert.equal(r.nValues, null);
  assert.deepEqual(r.warnings.map(w => w.code), ['table-not-named', 'columns-not-named']);
  const s = P.find(r, "Tukey's multiple comparisons test");
  assert.deepEqual(plain(s.families), ['Hap1', 'Hap1/2', 'Hap2', 'Female', 'Male']);
  assert.equal(s.rows.length, 9);
  assert.deepEqual(plain(s.rows.map(x => x.family)), ['Hap1', 'Hap1/2', 'Hap2', 'Female', 'Female', 'Female', 'Male', 'Male', 'Male']);
  const row = s.rows[6];
  assert.equal(row.label, 'Hap1 vs. Hap2');
  assert.deepEqual(plain(row.by['95.00% CI of diff.']), { kind: 'range', text: '0.001874 to 0.5094', low: 0.001874, high: 0.5094, lowText: '0.001874', highText: '0.5094' });
  assert.equal(row.by['Adjusted P Value'].text, '0.0480');
  const d = P.find(r, 'Test details');
  assert.equal(d.rows.length, 9);
  assert.deepEqual(plain(d.rows[8].cells.map(c => c.text)), ['0.8717', '1.330', '-0.4580', '0.1044', '8', '8', '6.202', '42.00']);
  assert.equal(P.find(r, 'Number of families').header[0], '5');
});

test('step 2: without the map, or with a title the map does not list, no test is named', () => {
  const none = plain(P.readResults(bytes('water-content-2way-anova.txt')));
  assert.equal(none.test, null); assert.deepEqual(none.warnings.map(w => w.code), ['test-not-named']);
  const other = plain(P.readResults(text('water-content-2way-anova.txt').replace('Two-way ANOVA', 'Some other analysis'), { map: MAPFILE }));
  assert.equal(other.test, null);
  assert.equal(other.tableAnalysed, 'Escaralata_Water content_invers');
});

test('step 2: a results sheet with a decimal comma (tabs between cells) gives the same values, and says so', () => {
  const dot = R('water-content-2way-anova.txt');
  const r = plain(P.readResults(text('water-content-2way-anova.txt').replace(/(\d)\.(\d)/g, '$1,$2'), { map: MAPFILE }));
  assert.equal(r.ok, true); assert.equal(r.decimal, ',');
  assert.deepEqual(r.warnings.map(w => w.code), ['decimal-comma']);
  const vals = x => x.sections.flatMap(s => s.rows.flatMap(row => row.cells.map(c => [c.kind, c.value, c.dfn, c.dfd, c.low, c.high, c.op])));
  assert.deepEqual(vals(r), vals(dot));
  assert.equal(P.find(r, 'ANOVA table', 'Haplotype').cells[0].text, '34,16', 'the text stays as written');
});

/* ---------- step 4: Tally's engine against Prism's printed results ---------- */

test('step 4: A.twoway on Male and Female agrees with Prism\'s results sheet to half a unit in the last printed digit', async () => {
  const A = await load();
  const data = P.readData(bytes('water-content-data.txt')), sheet = P.readResults(bytes('water-content-2way-anova.txt'), { map: MAPFILE });
  assert.ok(sheet.test.ids.includes('twoway'));
  /* only the columns the sheet names, as rows x columns with the replicates as values */
  const t = data.table, value = [], row = [], column = [];
  for (const g of t.groups) if (sheet.columnsUsed.includes(g.title)) g.values.forEach((reps, i) => { for (const v of reps) if (typeof v === 'number') { value.push(v); row.push(t.rowTitles[i]); column.push(g.title); } });
  assert.equal(value.length, sheet.nValues);
  const res = await A.twoway({ value, row, column }, { response: 'value', factor: 'row', by: 'column' });
  assert.equal(res.ok, true); assert.equal(res.test.type, 3);
  assert.equal(res.levels.row.length, sheet.factors.rows.levels); assert.equal(res.levels.column.length, sheet.factors.columns.levels);

  let compared = 0;
  const near = (got, printed, what) => { const tol = P.halfUnit(printed), want = Number(printed); assert.ok(Number.isFinite(tol) && Number.isFinite(got), what); assert.ok(Math.abs(got - want) <= tol * (1 + 1e-9), `${what}: Tally ${got}, Prism ${printed} (tolerance ${tol})`); compared++; };
  const exact = (got, want, what) => { assert.equal(got, want, what); compared++; };
  const anova = l => P.find(sheet, 'ANOVA table', l).by, source = l => P.find(sheet, 'Source of Variation', l).by;
  const terms = { Interaction: 'row:column', [sheet.factors.rows.name]: 'row', [sheet.factors.columns.name]: 'column' };
  const resDf = res.test.residualDf;
  for (const [label, term] of Object.entries(terms)) {
    const e = res.test.rows.find(x => x.term === term), a = anova(label), f = a['F (DFn, DFd)'];
    near(e.ss, a.SS.valueText, label + ' SS');
    exact(e.df, a.DF.value, label + ' DF');
    near(e.ss / e.df, a.MS.valueText, label + ' MS');
    exact(e.df, f.dfn, label + ' F numerator df'); exact(resDf, f.dfd, label + ' F denominator df');
    near(e.F, f.valueText, label + ' F');
    for (const p of [a['P value'], source(label)['P value']]) {
      if (p.op === '<') { assert.ok(e.p < p.value, `${label} P: Tally ${e.p}, Prism ${p.text}`); compared++; }
      else near(e.p, p.valueText, label + ' P');
    }
  }
  const residual = anova('Residual'), ms = res.test.sigma ** 2;
  exact(resDf, residual.DF.value, 'Residual DF');
  near(ms, residual.MS.valueText, 'Residual MS (sigma squared)');
  near(ms * resDf, residual.SS.valueText, 'Residual SS (sigma squared x df)');
  exact(res.test.alpha, P.find(sheet, 'Two-way ANOVA', 'Alpha').cells[0].value, 'Alpha');
  /* column means from the engine's cells (weighted by n), and their difference */
  const mean = c => { const cs = res.cells.filter(x => x.levels.column === c), n = cs.reduce((s, x) => s + x.n, 0); return cs.reduce((s, x) => s + x.n * x.mean, 0) / n; };
  const diff = l => P.find(sheet, 'Difference between column means', l).cells[0];
  const [c1, c2] = sheet.columnsUsed;
  near(mean(c1), diff('Mean of ' + c1).valueText, 'Mean of ' + c1);
  near(mean(c2), diff('Mean of ' + c2).valueText, 'Mean of ' + c2);
  near(mean(c1) - mean(c2), diff('Difference between means').valueText, 'Difference between means');
  exact(res.cells.reduce((s, x) => s + x.n, 0), sheet.nValues, 'Number of values');
  assert.equal(compared, 32, 'every comparable number was compared');

  /* What cannot be compared, because A.twoway does not return it: listed so that nobody takes it as checked. */
  const notCompared = ['% of total variation (3 rows)', 'Total SS', 'Total DF', 'SE of difference (column means)', '95% CI of difference (column means)', 'P value summary and Significant? (stars and Yes or No: no number)'];
  assert.equal(notCompared.length, 6);
  assert.ok(!('totalSs' in res.test) && !('total' in res.test), 'the engine returns no total row; if it ever does, compare it here');
});

test('step 4: the tolerance bites: the engine run on all three groups, or on changed data, does not agree', async () => {
  const A = await load(), t = P.readData(bytes('water-content-data.txt')).table, sheet = P.readResults(bytes('water-content-2way-anova.txt'), { map: MAPFILE });
  const run = async (keep, bump) => {
    const value = [], row = [], column = [];
    for (const g of t.groups) if (keep(g.title)) g.values.forEach((reps, i) => { for (const v of reps) if (typeof v === 'number') { value.push(v + (value.length === 0 ? bump : 0)); row.push(t.rowTitles[i]); column.push(g.title); } });
    const res = await A.twoway({ value, row, column }, { response: 'value', factor: 'row', by: 'column' });
    /* the row factor's SS (the interaction SS would not show the third group: Mixed holds the Male and Female values again) */
    const e = res.test.rows.find(x => x.term === 'row'), printed = P.find(sheet, 'ANOVA table', 'Haplotype').by.SS.valueText;
    return Math.abs(e.ss - Number(printed)) <= P.halfUnit(printed);
  };
  assert.equal(await run(g => g !== 'Mixed', 0), true);
  assert.equal(await run(() => true, 0), false, 'with Mixed, which Prism did not analyse');
  assert.equal(await run(g => g !== 'Mixed', 0.1), false, 'one value changed by 0.1');
});

/* ---------- fix round, 28 Nov 2026 (two reviews) ---------- */

test('review 2: a test is named only when the design printed beside its title is the one the map lists; any other design is not named', () => {
  const sheet = design => plain(P.readResults(text('water-content-2way-anova.txt').replace('Two-way ANOVA\tOrdinary', 'Two-way ANOVA' + (design === null ? '\t' : '\t' + design)), { map: MAPFILE }));
  assert.deepEqual(MAPFILE.analyses.find(a => a.printed.includes('Two-way ANOVA')).variant, ['Ordinary']);
  const ok = sheet('Ordinary');
  assert.equal(ok.test.printed, 'Two-way ANOVA'); assert.equal(ok.test.variant, 'Ordinary'); assert.deepEqual(ok.warnings, []);
  assert.equal(sheet(' ordinary ').test.variant, 'ordinary', 'spaces and capitals apart');
  for (const design of ['Repeated measures', 'Matching: Stacked', 'Mixed-effects model', 'Ordinary, more', null]) {
    const r = sheet(design);
    assert.equal(r.ok, true, String(design));
    assert.equal(r.test, null, `"${design}" is not the ordinary two-way test: nothing is named, no engine id is offered`);
    assert.deepEqual(r.warnings.map(w => w.code), ['test-not-named'], String(design));
    /* the rest of the sheet is still read */
    assert.equal(r.tableAnalysed, 'Escaralata_Water content_invers'); assert.equal(r.nValues, 30);
  }
  /* an entry that lists no design is not matched by a sheet that prints one: the design is not known to be the same test */
  const tukey = d => plain(P.readResults(text('tukey-sericin.txt').replace(/(Tukey's multiple comparisons test)\t[^\r\n]*/, '$1' + d), { map: MAPFILE }));
  assert.equal(tukey('\tRepeated measures\t\t\t\t\t\t\t').test, null);
  assert.equal(plain(P.readResults(bytes('tukey-sericin.txt'), { map: MAPFILE })).test.printed, "Tukey's multiple comparisons test", 'column headings are not a design');
  /* a map entry with a design list is matched only on that list */
  const own = { analyses: [{ table: 'grouped', printed: ['Two-way ANOVA'], variant: ['Repeated measures'], ids: ['mmrm'], state: 'built' }] };
  assert.equal(plain(P.readResults(bytes('water-content-2way-anova.txt'), { map: own })).test, null);
  assert.deepEqual(plain(P.readResults(text('water-content-2way-anova.txt').replace('\tOrdinary', '\tRepeated measures'), { map: own })).test.ids, ['mmrm']);
});

test('review 3: a column heading that is also a built-in name ("constructor", "toString", "__proto__") is kept like any other', () => {
  const r = P.readResults('\t\t\t\t\nSection\tconstructor\ttoString\t__proto__\thasOwnProperty\n    Row one\t1\t2\t3\t4\n');
  assert.equal(r.ok, true);
  const by = r.sections[0].rows[0].by;
  assert.deepEqual(Object.keys(by), ['constructor', 'toString', '__proto__', 'hasOwnProperty']);
  assert.deepEqual(Object.keys(by).map(k => by[k].value), [1, 2, 3, 4]);
  assert.equal(Object.getPrototypeOf(by), null, 'no inherited names to collide with');
  assert.equal(by.valueOf, undefined);
  /* a heading used twice keeps its first column, as before */
  const twice = P.readResults('\t\t\nSection\tA\tA\n    Row\t1\t2\n').sections[0].rows[0].by;
  assert.deepEqual(Object.keys(twice), ['A']); assert.equal(twice.A.value, 1);
});

test('review 5: a comma that could mark thousands (every comma cell is 1 to 3 digits, a comma, exactly three digits) is not read as a decimal comma', () => {
  for (const input of ['\tA\tA\nr1\t1,234\t2,500\n', ';A;A\nr1;1,234;2,500\nr2;;12,000\n', '\tA\tA\nr1\t1,234\t7\n']) {
    const r = P.readData(input);
    assert.equal(r.ok, false, input); assert.equal(r.code, 'comma-ambiguous');
    assert.match(r.message, /1,234/); assert.ok(!/[{}]/.test(r.message));
  }
  /* one cell that cannot be thousands settles it: a decimal comma, with the usual warning */
  for (const [input, values] of [['\tA\tA\nr1\t1,234\t2,5\n', [1.234, 2.5]], ['\tA\tA\nr1\t0,234\t2,500\n', [0.234, 2.5]], ['\tA\tA\nr1\t1,2345\t2,500\n', [1.2345, 2.5]], ['\tA\tA\nr1\t1234,567\t2,500\n', [1234.567, 2.5]]]) {
    const r = plain(P.readData(input));
    assert.equal(r.ok, true, input); assert.equal(r.decimal, ','); assert.deepEqual(r.warnings.map(w => w.code), ['decimal-comma']);
    assert.deepEqual(r.table.groups[0].values[0], values);
  }
  /* Daniel's table with a decimal comma is unchanged, and a decimal point beside "1,234" still leaves that cell unread */
  assert.equal(P.readData(withComma('\t')).ok, true);
  assert.deepEqual(plain(P.readData('\tA\tA\nr1\t1.5\t1,234\n')).table.unread.map(u => u.text), ['1,234']);
  /* the results sheet follows the same rule */
  const res = P.readResults('\t\t\nSection\tA\tB\n    Row\t1,234\t2,500\n');
  assert.equal(res.ok, false); assert.equal(res.code, 'comma-ambiguous');
  assert.equal(P.readResults(text('water-content-2way-anova.txt').replace(/(\d)\.(\d)/g, '$1,$2')).decimal, ',');
});

test('review 7: the map says what its ids mean: candidates, the first being the test Prism ran', () => {
  assert.match(MAPFILE.about, /candidates/);
  assert.match(MAPFILE.about, /first/);
  /* and the data keep that promise where a sheet was seen: the first id of the ordinary two-way entry is the plain test */
  assert.equal(MAPFILE.analyses.find(a => a.printed.includes('Two-way ANOVA')).ids[0], 'twoway');
});
