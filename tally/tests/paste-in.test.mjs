// Paste and .xlsx in; the detector suggests, the user confirms (Daniel, 29 Nov 2026, with the manager's ruling of the
// same day: .csv read at commas and .tsv at tabs, by extension, never guessed; anything else refused). Also the second
// factor by the user's label (handover.js withSecond), and old saved sheets reopening unchanged.
// Run from tally/: node --test tests/paste-in.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url)), web = f => path.join(here, '..', 'source', 'web', f);
function context() {
  const store = new Map();
  const ctx = vm.createContext({ console, localStorage: { getItem: k => (store.has(k) ? store.get(k) : null), setItem: (k, v) => { store.set(k, String(v)); } } });
  ctx.globalThis = ctx; ctx.UI = { el: () => ({}) };
  for (const f of ['stats.js', 'data.js', 'i18n.js', 'sheet.js', 'grid.js', 'handover.js']) vm.runInContext(fs.readFileSync(web(f), 'utf8'), ctx, { filename: f });
  return ctx;
}
const { TallyData: D, TallySheet: X, Grid: G, TallyHandover: H } = context();
const plain = v => JSON.parse(JSON.stringify(v));
const names = t => Array.from(t.cols, c => c.name);
const fresh = name => ({ name, cols: [], rows: 0 });
const TITLE = 'Experiment 7: body weights, November 2026';

test('a .csv is read at commas and a .tsv at tabs, never guessed', () => {
  assert.deepEqual(plain(D.readFileText('a,b\n1,2\n', 'csv').rows), [['a', 'b'], ['1', '2']]);
  assert.deepEqual(plain(D.readFileText('a\tb\n1,5\t2\n', 'tsv').rows), [['a', 'b'], ['1,5', '2']]);
  assert.equal(D.readFileText('Name,Notes\nA,"x;y"\nB,"p;q"\n', 'csv').rows[1][1], 'x;y', 'quoted semicolons in the notes (as Tally saves them): split at commas only');
  assert.throws(() => D.readFileText('Name,Notes\nA,x;y\nB,p;q\n', 'csv'), e => e.plain === true, 'unquoted semicolons on every line under the first: refused, never guessed');
  assert.equal(D.guessDelimiter, undefined, 'no delimiter guessing is left');
  assert.deepEqual(plain(D.parseDelimited('sep=;\na;b\n').rows), [['sep=;'], ['a;b']], 'no "sep=" line is read as a delimiter');
});

test('a file that does not use its delimiter is refused in plain words, never loaded as one column', () => {
  const words = (fn) => { try { fn(); } catch (e) { assert.equal(e.plain, true); return e.message; } assert.fail('not refused'); };
  assert.equal(words(() => D.readFileText('Maus;Gruppe\nM1;A\n', 'csv')), 'This file does not use commas between columns, so Tally cannot read it safely. Open it in Excel and paste the data in.');
  assert.equal(words(() => D.readFileText('a\tb\n1\t2\n'.replace(/\t/g, ';'), 'csv')).startsWith('This file does not use commas'), true);
  assert.equal(words(() => D.readFileText('a,b\n1,2\n', 'tsv')), 'This file does not use tabs between columns, so Tally cannot read it safely. Open it in Excel and paste the data in.');
  assert.equal(words(() => D.readFileText('a\n', 'txt')), 'Tally opens Excel workbooks (.xlsx). For a CSV file, open it in Excel and paste the data in.');
  assert.deepEqual(plain(D.readFileText('Mouse\nM1\nM2\n', 'csv').rows), [['Mouse'], ['M1'], ['M2']], 'one column with no semicolon or tab: read');
  assert.deepEqual(plain(D.readFileText('Mouse\n', 'tsv').rows), [['Mouse']], 'one line: read');
});

test('the detector suggests title lines and the names row; it no longer decides', () => {
  const rows = [[TITLE], ['Mouse', 'Group', 'Weight (g)'], ['M1', 'A', '10.19'], ['M2', 'B', '11.2']];
  assert.equal(D.suggestNames(rows), 1);
  assert.equal(D.suggestNames([[TITLE, '', ''], ['Lab 3', '', ''], ...rows.slice(1)]), 2, 'two title lines, with the empty cells a spreadsheet copies');
  assert.equal(D.suggestNames([['1', '2'], ['3', '4']]), -1, 'no text in the first row: no names');
  const t = D.tableFromRows(rows, 'c055');
  assert.deepEqual(names(t), ['Experiment 7: body weights, November 2026', 'Column 2', 'Column 3'], 'tableFromRows takes rows as they are');
  assert.equal(t.titleLine, undefined);
});

test('new data arrive with the suggestion pre-marked and wait for the user; a title line is kept, never deleted', () => {
  const raw = [[TITLE], ['Mouse', 'Group', 'Weight (g)'], ['M1', 'A', '10.19'], ['M2', 'B', '11.2']];
  const t = X.arrive(fresh('w'), raw.map(r => r.slice()));
  assert.equal(X.pending(t), true);
  assert.deepEqual(names(t), ['Mouse', 'Group', 'Weight (g)']); assert.equal(t.rows, 2);
  assert.deepEqual(plain(t.meta.above), [[TITLE]]); assert.equal(X.namesRow(t), 1);
  assert.equal(t.meta.cols[2].unit, 'g', 'the names row gives the units, as a paste does');
  assert.deepEqual(plain(X.rawRows(t)), raw, 'the rows as they came in, read back from the sheet');
  /* the user picks the first row for the names, then none, then the suggestion again: nothing is lost */
  X.layout(t, 0); assert.deepEqual(names(t), [TITLE, 'Column 2', 'Column 3']); assert.equal(t.rows, 3); assert.equal(t.meta.above, undefined);
  X.layout(t, -1); assert.deepEqual(names(t), ['Column 1', 'Column 2', 'Column 3']); assert.equal(t.rows, 4); assert.equal(t.cols[0].cells[0], TITLE);
  X.layout(t, 1); assert.deepEqual(plain(X.rawRows(t)), raw); assert.equal(X.pending(t), true);
  X.confirm(t); assert.equal(X.pending(t), false); assert.deepEqual(plain(t.meta.above), [[TITLE]], 'confirmed: the title line stays');
  /* saved and opened again: the title line and the state come back; Save as CSV writes it first */
  const back = X.applyMeta(D.tableFromText(D.tableToText(t, ',', { safe: false }), 'w', { header: true }), JSON.parse(JSON.stringify(X.metaOf(t))));
  assert.deepEqual(plain(back.meta.above), [[TITLE]]); assert.equal(X.pending(back), false);
  const saved = D.tableToText(t, ',', { above: t.meta.above });
  assert.equal(saved.split('\r\n')[0], '"Experiment 7: body weights, November 2026"');
  const again = X.arrive(fresh('w'), D.readFileText(saved, 'csv').rows);
  assert.deepEqual(names(again), ['Mouse', 'Group', 'Weight (g)'], 'the saved file reopens with the title suggested again');
});

test('an unconfirmed sheet stays unconfirmed through save and reopen; a damaged record is dropped', () => {
  const t = X.arrive(fresh('p'), [['Mouse', 'Weight'], ['M1', '3']]);
  const m = JSON.parse(JSON.stringify(X.metaOf(t)));
  assert.deepEqual(m.check, { names: true, raw: ['Mouse', 'Weight'] });
  assert.equal(X.pending(X.applyMeta(D.tableFromText(D.tableToText(t, ',', { safe: false }), 'p', { header: true }), m)), true);
  const r = X.applyMeta(D.tableFromRows([['a'], ['1']], 'b', { header: true }), { cols: [], marks: {}, check: { names: true, raw: [7] } });
  assert.deepEqual(plain(r.meta.check), { names: true }, 'a damaged names row is dropped, the state kept');
  for (const bad of [{ above: 'x' }, { above: [[1]] }, { above: new Array(21).fill(['a']) }, { check: { names: 'yes' } }]) {
    const c = X.applyMeta(D.tableFromRows([['a'], ['1']], 'b'), Object.assign({ cols: [], marks: {} }, bad));
    assert.equal(c.meta.above, undefined); assert.equal(X.pending(c), false);
  }
});

test('an old project\'s sheet reopens unchanged: its fixed comma text, no confirm step', () => {
  /* as shell.js keep() stored it before 29 Nov 2026 (names first; semicolons, tabs and commas inside cells) */
  const old = { csv: 'Mouse,Note,Weight (g)\r\nM1,"a;b",10.5\r\nM2,"tab\there","1,5"\r\n', meta: { cols: [{ what: '', holds: 'Animal code', unit: '', calc: null }, { what: '', holds: '', unit: '', calc: null }, { what: '', holds: 'Measurement', unit: 'g', calc: null }], marks: { '1,2': { kind: 'out', text: 'odd' } } } };
  const t = X.applyMeta(D.tableFromText(old.csv, 'Old', { header: true }), old.meta);
  assert.deepEqual(names(t), ['Mouse', 'Note', 'Weight (g)']);
  assert.deepEqual(plain(t.cols.map(c => c.cells)), [['M1', 'M2'], ['a;b', 'tab\there'], ['10.5', '1,5']]);
  assert.equal(X.pending(t), false); assert.equal(t.meta.above, undefined);
  assert.equal(D.tableToText(t, ',', { safe: false }), old.csv, 'written back byte for byte');
  assert.deepEqual(plain(X.metaOf(t)), plain(Object.assign({}, old.meta)), 'its details unchanged, no new fields');
  /* a sheet whose names all look like numbers stays the names (header: true) */
  assert.deepEqual(names(D.tableFromText('1,2\r\n3,4\r\n', 'n', { header: true })), ['1', '2']);
});

test('a paste is split at tabs; with no tab, one column, a line per row', () => {
  const said = [];
  let t = { name: 's', cols: [{ name: 'Column 1', cells: [] }], rows: 0 };
  G._bind({ table: () => t, setTable: o => { t = o; }, changed: () => {}, columnsChanged: () => {}, say: (m, k) => said.push([m, k]) });
  G.paste('Mouse,Weight\nM1,1;5\nM2,2');
  assert.equal(t.cols.length, 1); assert.deepEqual(plain(t.cols[0].cells.slice(0, 2)), ['M1,1;5', 'M2,2']); assert.equal(t.cols[0].name, 'Mouse,Weight');
  assert.equal(X.pending(t), true, 'new data: waiting for the user');
  t = { name: 's', cols: [{ name: 'Column 1', cells: [] }], rows: 0 };
  G.paste(TITLE + '\t\t\nMouse\tGroup\tWeight (g)\nM1\tA\t10.19\nM2\tB\t11.2');
  assert.deepEqual(names(t), ['Mouse', 'Group', 'Weight (g)']); assert.deepEqual(plain(t.meta.above), [[TITLE]]); assert.equal(X.pending(t), true);
});

test('the second factor is the column the user labelled, never one found by its name', () => {
  const cols = [{ name: 'Mouse' }, { name: 'Group' }, { name: 'Sex' }, { name: 'Weight (g)' }];
  const labels = { cols: [{ role: 'id' }, { role: 'given' }, { role: 'none' }, { role: 'measure' }], sheet: { differs: 'given', together: false } };
  const meta = held => ({ cols: cols.map((c, j) => ({ info: held.includes(j) ? { holds: 'group' } : {} })) });
  assert.equal(H.withSecond(labels, meta([1, 2])).cols[2].role, 'kind', 'labelled in its label row as a group');
  assert.equal(H.withSecond(labels, meta([1])), labels, 'a column named Sex but not labelled: unchanged');
  const two = { cols: [{ role: 'none' }, { role: 'given' }, { role: 'none' }, { role: 'measure' }], sheet: {} };
  assert.equal(H.withSecond(two, meta([0, 2])), two, 'two such columns: nothing guessed');
  assert.equal(H.withSecond(labels, null), labels);
  assert.equal(H.withSecond.length, 2);
  assert.equal(labels.cols[2].role, 'none', 'the sheet\'s own labels are not changed');
});

/* review of 29 Nov 2026, must-fix 1 and 2: delimiters are counted outside quotes; Tally's own one-column files open;
   a semicolon file is refused even when its commas split it into several columns */
test('a one-column file Tally saved opens, as .csv and as .tsv; quoted semicolons and tabs count nothing', () => {
  const t = { name: 'n', cols: [{ name: 'Note', cells: ['a; b', 'c\td', 'plain'] }], rows: 3 };
  for (const [kind, delim] of [['csv', ','], ['tsv', '\t']]) {
    const text = D.tableToText(t, delim, { safe: false });
    const rows = plain(D.readFileText(text, kind).rows);
    assert.deepEqual(rows, [['Note'], ['a; b'], ['c\td'], ['plain']], kind);
  }
  assert.deepEqual(plain(D.readFileText('Weight\n10.1\n10.2\n', 'tsv').rows), [['Weight'], ['10.1'], ['10.2']], 'a one-column .tsv with no tab');
  assert.deepEqual(plain(D.readFileText('Note\n"a; b"\n"c;d"\n', 'csv').rows), [['Note'], ['a; b'], ['c;d']], 'a one-column .csv with quoted semicolons');
  assert.deepEqual(plain(D.readFileText('Name\tNote\nA\t"x, y"\n', 'tsv').rows), [['Name', 'Note'], ['A', 'x, y']]);
});
test('a .tsv is refused only when it has no tab and its lines hold commas or semicolons outside quotes', () => {
  assert.throws(() => D.readFileText('a;b\n1;2\n', 'tsv'), e => e.plain === true);
  assert.throws(() => D.readFileText('a,b\n1,2\n', 'tsv'), e => e.plain === true);
  assert.equal(D.readFileText('"a,b"\n"1;2"\n', 'tsv').rows.length, 2, 'quoted: one column');
});
test('a semicolon .csv with decimal commas is refused, never opened as wrong columns', () => {
  for (const text of ['Versuch 7, Gewicht\nMaus;Gruppe\n1;8,6\n2;9,1\n', 'Versuch 7\nMaus;Gruppe\n1;8,6\n', 'Maus;Gruppe;Gewicht\n1;A;8,6\n2;B;9,1\n', 'Maus;Gruppe;Gewicht\r\nM1;A;8,6\r\n', 'Versuch 7\nMaus;Gruppe;Gewicht (g)\nM1;C;8,6\n', 'sep=;\nMaus;Gewicht\nM1;8,6\n'])
    assert.throws(() => D.readFileText(text, 'csv'), e => e.plain === true && /does not use commas/.test(e.message), JSON.stringify(text));
  assert.equal(D.readFileText('Mouse,Note\nM1,"fed;ok"\nM2,"late;ill"\n', 'csv').rows.length, 3, 'quoted semicolons on every line: a comma file');
});

test('a real name "Column 9" in the names row survives a change of names row (meta.check.raw)', () => {
  const raw = [['Column 9', 'Weight'], ['M1', '3'], ['M2', '4']];
  const t = X.arrive(fresh('c'), raw.map(r => r.slice()));
  assert.deepEqual(names(t), ['Column 9', 'Weight']);
  X.layout(t, -1); assert.equal(t.cols[0].cells[0], 'Column 9', 'no names row: the row is data, its name kept');
  X.layout(t, 0); assert.deepEqual(plain(X.rawRows(t)), raw);
});
test('a paste of blank cells only into an empty sheet changes nothing', () => {
  let t = { name: 's', cols: [{ name: 'Column 1', cells: ['', ''] }], rows: 2 };
  G._bind({ table: () => t, setTable: o => { t = o; }, changed: () => assert.fail('changed'), columnsChanged: () => {}, say: () => {} });
  G.paste('\t\n\t\n');
  assert.equal(X.pending(t), false); assert.equal(t.meta, undefined);
});
test('the Result page and the Analyse page offer nothing while the names are not confirmed', () => {
  const src = f => fs.readFileSync(web(f), 'utf8');
  assert.match(src('result.js'), /if \(d\.pending\) return reasonPage\(host, p, d\.reason\);/, 'before any stored result is shown');
  assert.match(src('result.js'), /d0 = gather\(p\); if \(d0\.reason\) return reasonPage/, 'the confirm page too');
  assert.match(src('wizard.js'), /root\.TallySheet\.pending\(t\)\) \{ parts\.push\(el\('p', \{ class: 'empty', text: root\.TALLY_T \? root\.TALLY_T\.tr\('Confirm the column names first\.'\)/);
});
test('the desktop reads .xlsx, .csv and .tsv, and no longer reads or saves .txt (lib.rs)', () => {
  const rs = fs.readFileSync(path.join(here, '..', 'src-tauri', 'src', 'lib.rs'), 'utf8');
  assert.match(rs, /const READ_EXT: &\[&str\] = &\["xlsx", "csv", "tsv"\];/);
  assert.match(rs, /const SAVE_EXT: &\[&str\] = &\["csv", "tsv", "svg", "png", "docx", "json"\];/);
  assert.match(rs, /"Tables \(Excel, CSV, TSV\)"/);
  assert.doesNotMatch(rs, /&\["tsv", "txt"\]/);
  /* the desktop's file comes to the page as bytes and goes to the same reader as the browser's (excel-xlsx.js by isWorkbook) */
  const app = fs.readFileSync(web('app.js'), 'utf8');
  assert.match(app, /const bytes = new Uint8Array\(await invoke\('read_file', \{ path \}\)\); await openBytes\(bytes, base\(path\), path\);/);
  assert.match(app, /if \(root\.TallyExcel && isWorkbook\(bytes, name\)\) return openWorkbook\(bytes, name\);/);
});
