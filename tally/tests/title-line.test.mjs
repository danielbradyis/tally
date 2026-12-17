// A title line above the column names (job walk-fix-b, 29 Nov 2026; walk finding P9, case c055 of
// docs/jobs/engine-review-2026-11-29/verify-out-walk). Before this the line "Experiment 7: body weights, November 2026"
// became column A's name, the real names a row of data, the other columns unnamed, and nothing was said. Now, opened
// (data.js tableFromText, app.js opened) or pasted into an empty sheet (grid.js paste), the line is left out, the
// line under it gives the names, and the user is told.
// Changed 29 Nov 2026 (Daniel: paste and .xlsx in; the detector suggests, the user confirms; the manager's ruling: .csv
// at commas, .tsv at tabs, never guessed): the title line is now suggested (data.js suggestNames, sheet.js arrive),
// kept above the sheet (meta.above) and confirmed by the user in the right panel; nothing decides it unseen.
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const web = f => path.join(here, '..', 'source', 'web', f);
const case055 = JSON.parse(fs.readFileSync(path.join(here, '..', 'docs', 'jobs', 'engine-review-2026-11-29', 'verify-out-walk', 'c055.json'), 'utf8'));
const TITLE = 'Experiment 7: body weights, November 2026';   /* the walk's title line (verify-out-walk/gen.mjs sheetText) */
const q = s => (/[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s);
const tsv = [TITLE, case055.header.join('\t'), ...case055.rows.map(r => r.join('\t'))].join('\n');
const csv = [q(TITLE), case055.header.map(q).join(','), ...case055.rows.map(r => r.map(q).join(','))].join('\n');

function context() {
  const store = new Map();
  const ctx = vm.createContext({ console, localStorage: { getItem: k => (store.has(k) ? store.get(k) : null), setItem: (k, v) => { store.set(k, String(v)); } } });
  ctx.globalThis = ctx; ctx.UI = { el: () => ({}) };
  for (const f of ['stats.js', 'data.js', 'i18n.js', 'sheet.js', 'grid.js']) vm.runInContext(fs.readFileSync(web(f), 'utf8'), ctx, { filename: f });
  return ctx;
}

/* a file opened (app.js openText): read by its own delimiter, then the detector's suggestion, waiting for the user */
const opened = (ctx, text, kind) => { const p = ctx.TallyData.readFileText(text, kind); return ctx.TallySheet.arrive({ name: 'x', cols: [], rows: 0 }, p.rows, p.delim); };
const cut1 = t => Array.from(t.cols, c => c.name);

test('c055 opened as a file (.csv or .tsv): the title line is suggested and kept above, the names are the header, 18 rows of data', () => {
  const ctx = context();
  for (const [text, kind] of [[csv, 'csv'], [tsv, 'tsv']]) {
    const t = opened(ctx, text, kind);
    assert.deepEqual(cut1(t), ['Mouse', 'Group', 'Weight (g)']);
    assert.equal(t.rows, 18); assert.equal(t.cols[0].cells[0], 'M1'); assert.equal(t.cols[2].cells[0], '10.19');
    assert.deepEqual(Array.from(t.meta.above, r => Array.from(r)), [[TITLE]]);
    assert.equal(ctx.TallySheet.pending(t), true, 'waiting for the user to confirm');
  }
});

test('no title line: a plain header, a one-column sheet, a lone first cell above data, and a stored datasheet are read as before', () => {
  const D = context().TallyData;
  const plain = D.tableFromText([case055.header.join(','), 'M1,Control,10.19', 'M2,Control,10.46'].join('\n'), 'x');
  assert.deepEqual(Array.from(plain.cols, c => c.name), ['Mouse', 'Group', 'Weight (g)']);
  /* one column: the first line is its name */
  const one = D.tableFromText(['Weight (g)', 'Note', '10.1', '10.2'].join('\n'), 'x');
  assert.equal(one.cols[0].name, 'Weight (g)'); assert.equal(one.rows, 3);
  /* a lone text cell above a line holding a number is a header with one name, not a title */
  const lone = D.tableFromText(['Mouse,,', 'M1,Control,10.19', 'M2,Control,10.46'].join('\n'), 'x');
  assert.equal(lone.cols[0].name, 'Mouse'); assert.equal(lone.rows, 2);
  /* Tally's own stored sheet: the first line is always the header */
  const stored = D.tableFromText([q(TITLE), 'a,b', 'c,d'].join('\n'), 'x', { header: true });
  assert.equal(stored.cols[0].name, TITLE);
  assert.equal(D.titleAbove([['Title'], ['a', 'b']]), null, 'no data under the names');
  /* the detector suggests no title line for any of these (since 29 Nov 2026 it only suggests: data.js suggestNames) */
  const sug = text => D.suggestNames(D.parseDelimited(text).rows, ',');
  assert.deepEqual([[case055.header.join(','), 'M1,Control,10.19', 'M2,Control,10.46'].join('\n'), 'Weight (g)\nNote\n10.1\n10.2', 'Mouse,,\nM1,Control,10.19\nM2,Control,10.46'].map(sug), [0, 0, 0]);
});

test('review round 3: a first row with blank cells beside its one name is a header, never a title (Gene,, and Strain,)', () => {
  const D = context().TallyData;
  const gene = D.tableFromText('Gene,,\nTP53,up,liver\nMYC,down,lung', 'x');
  assert.deepEqual(Array.from(gene.cols, c => c.name), ['Gene', 'Column 2', 'Column 3']); assert.equal(gene.rows, 2);
  const strain = D.tableFromText('Strain,\nC57,KO\nBALB,WT', 'x');
  assert.deepEqual(Array.from(strain.cols, c => c.name), ['Strain', 'Column 2']); assert.equal(strain.rows, 2);
  /* the names line must be as wide as the data under it, with no blank name */
  const narrow = D.tableFromText('Title\nMouse,Weight\nM1,10,extra\nM2,11,more', 'x');
  assert.equal(narrow.cols[0].name, 'Title');
  const gap = D.tableFromText('Title\nMouse,,Weight\nM1,a,10\nM2,b,11', 'x');
  const sug = text => D.suggestNames(D.parseDelimited(text).rows, ',');
  assert.deepEqual(['Gene,,\nTP53,up,liver\nMYC,down,lung', 'Strain,\nC57,KO\nBALB,WT', 'Title\nMouse,Weight\nM1,10,extra\nM2,11,more', 'Title\nMouse,,Weight\nM1,a,10\nM2,b,11'].map(sug), [0, 0, 0, 0], 'no title suggested');
  assert.equal(gap.cols[0].name, 'Title');
});
test('review round 3: a one-column file whose later lines hold a stray tab stays one column', () => {
  const D = context().TallyData;
  const t = D.tableFromText('Comment\nfoo\tbar\nbaz', 'x');
  assert.equal(t.cols.length, 1); assert.equal(t.cols[0].name, 'Comment'); assert.deepEqual(Array.from(t.cols[0].cells), ['foo\tbar', 'baz']);
  /* a comma inside the text of every later line is not a reason to change the delimiter of a comma file */
  const notes = D.tableFromText('Name,Notes\nA,x;y\nB,p;q', 'x');
  assert.deepEqual(Array.from(notes.cols, c => c.name), ['Name', 'Notes']); assert.equal(notes.cols[1].cells[0], 'x;y');
});
test('review round 3: a title line holding commas above comma-separated names is suggested; semicolon names are never guessed', () => {
  const ctx = context();
  const c = opened(ctx, 'Experiment 7: body weights, November 2026\nMouse,Group,Weight (g)\nM1,Control,10.19\nM2,Treated,10.99', 'csv');
  assert.deepEqual(cut1(c), ['Mouse', 'Group', 'Weight (g)']); assert.equal(c.rows, 2); assert.equal(Array.from(c.meta.above[0]).join(','), TITLE);
  assert.throws(() => opened(ctx, 'Experiment 7\nMouse;Group;Weight (g)\nM1;C;8', 'csv'), e => e.plain === true, 'one column of semicolons: refused');
});

test('review round 4: a ragged .tsv keeps its tabs and its names; a .csv with semicolons in its notes keeps its commas; a paste is split at tabs only', () => {
  const ctx = context();
  const tsvR = 'Name\tGroup\tWeight\tNote\nSmith, J\tC\t8.6\nJones, A\tT\t9.1\tlate\nBrown, K\tC\t7.9\n';
  const a = opened(ctx, tsvR, 'tsv');
  assert.deepEqual(cut1(a), ['Name', 'Group', 'Weight', 'Note']); assert.equal(a.meta.above, undefined);
  assert.equal(a.rows, 3); assert.equal(a.cols[0].cells[0], 'Smith, J'); assert.equal(a.cols[3].cells[1], 'late');
  /* since round 2 of the 29 Nov review a semicolon on every line under the first refuses a .csv; Tally's own Save quotes them */
  assert.throws(() => opened(ctx, 'Mouse,Group,Weight,Note\nM1,C,8.6,fed;ok\nM2,T,9.1,fed;ok,extra\n', 'csv'), e => e.plain === true);
  const csvR = 'Mouse,Group,Weight,Note\nM1,C,8.6,"fed;ok"\nM2,T,9.1,"fed;ok",extra\n';
  const b = opened(ctx, csvR, 'csv');
  assert.deepEqual(cut1(b).slice(0, 4), ['Mouse', 'Group', 'Weight', 'Note']); assert.equal(b.cols[3].cells[0], 'fed;ok'); assert.equal(b.cols[4].cells[1], 'extra');
  /* pasted (grid.js paste): tabs; with no tab one column, a line per row */
  for (const [text, first, width] of [[tsvR, 'Smith, J', 4], [csvR, 'M1,C,8.6,"fed;ok"', 1]]) {
    const c2 = context(), t = { name: 't', rows: 20, cols: Array.from({ length: 5 }, (_, i) => ({ name: `Column ${i + 1}`, cells: new Array(20).fill('') })) };
    c2.Grid._bind({ table: () => t, setTable: () => {}, changed: () => {}, columnsChanged: () => {}, say: () => {} }); c2.Grid.reset();
    c2.Grid.paste(text);
    assert.equal(t.cols[0].cells[0], first); assert.equal(t.cols.filter((c, j) => !c2.TallySheet.defaultName(c.name, j)).length, width);
  }
});
test('review round 4: a semicolon file under a title, pasted, is one column a line per row, never guessed, and waits for the user', () => {
  const ctx = context(), t = { name: 't', rows: 20, cols: Array.from({ length: 3 }, (_, i) => ({ name: `Column ${i + 1}`, cells: new Array(20).fill('') })) };
  ctx.Grid._bind({ table: () => t, setTable: () => {}, changed: () => {}, columnsChanged: () => {}, say: () => {} }); ctx.Grid.reset();
  ctx.Grid.paste('Experiment 7\nMouse;Group;Weight (g)\nM1;C;8,6');
  assert.equal(t.cols[0].name, 'Experiment 7'); assert.equal(t.cols[0].cells[0], 'Mouse;Group;Weight (g)'); assert.equal(t.cols[0].cells[1], 'M1;C;8,6');
  assert.equal(ctx.TallySheet.pending(t), true);
});

/* review round 5: every input the reviews named, with its delimiter, title (or none), names and rows, in one table */
const CASES = [
  ['ragged tab file, a comma in a name', 'Name\tGroup\tWeight\tNote\nSmith, J\tC\t8.6\nJones, A\tT\t9.1\tlate\nBrown, K\tC\t7.9\n', '\t', null, ['Name', 'Group', 'Weight', 'Note'], 3],
  ['ragged comma file, semicolons in its notes', 'Mouse,Group,Weight,Note\nM1,C,8.6,fed;ok\nM2,T,9.1,fed;ok,extra\n', ',', null, ['Mouse', 'Group', 'Weight', 'Note', 'Column 5'], 2],
  ['regular tab file, commas in cells', 'Name\tScore\nSmith, J\t3\nJones, A\t4', '\t', null, ['Name', 'Score'], 2],
  ['comma file, semicolons in cells', 'Name,Notes\nA,x;y\nB,p;q', ',', null, ['Name', 'Notes'], 2],
  ['semicolon file, decimal commas', 'Maus;Gruppe;Gewicht\nM1;C;8,6\nM2;T;9,1', ';', null, ['Maus', 'Gruppe', 'Gewicht'], 2],
  ['ragged semicolon file, decimal commas', 'Maus;Gruppe;Gewicht;Notiz\nM1;C;8,6\nM2;T;9,1;spät', ';', null, ['Maus', 'Gruppe', 'Gewicht', 'Notiz'], 2],
  ['one-field title above tab names', 'Weights\nMouse\tWeight\nM1\t8.6\nM2\t9.1', '\t', 'Weights', ['Mouse', 'Weight'], 2],
  ['comma title above tab names (c055 opened)', tsv, '\t', TITLE, ['Mouse', 'Group', 'Weight (g)'], 18],
  ['quoted title above comma names (c055 opened)', csv, ',', TITLE, ['Mouse', 'Group', 'Weight (g)'], 18],
  ['comma title above comma data', `${TITLE}\nMouse,Group,Weight (g)\nM1,Control,10.19\nM2,Treated,10.99`, ',', TITLE, ['Mouse', 'Group', 'Weight (g)'], 2],
  ['one-field title above semicolon data', 'Experiment 7\nMouse;Group;Weight (g)\nM1;C;8,6', ';', 'Experiment 7', ['Mouse', 'Group', 'Weight (g)'], 1],
  ['comma title above semicolon data', 'Versuch 7, Gewicht\nMaus;Gruppe;Gewicht (g)\nM1;C;8,6\nM2;T;9,1', ';', 'Versuch 7, Gewicht', ['Maus', 'Gruppe', 'Gewicht (g)'], 2],
  ['one name and blank names (Gene,,)', 'Gene,,\nTP53,up,liver\nMYC,down,lung', ',', null, ['Gene', 'Column 2', 'Column 3'], 2],
  ['one name and a blank name (Strain,)', 'Strain,\nC57,KO\nBALB,WT', ',', null, ['Strain', 'Column 2'], 2],
  ['one column, a stray tab', 'Comment\nfoo\tbar\nbaz', ',', null, ['Comment'], 2],
  ['one column, semicolons in its text', 'Notes\nfed;ok\nfed;late', ',', null, ['Notes'], 2],
  ['ragged tab file, CRLF', 'Name\tGroup\tWeight\tNote\r\nSmith, J\tC\t8.6\r\nJones, A\tT\t9.1\tlate\r\n', '\t', null, ['Name', 'Group', 'Weight', 'Note'], 2],
  ['comma title above semicolon data, CRLF', 'Versuch 7, Gewicht\r\nMaus;Gruppe;Gewicht (g)\r\nM1;C;8,6\r\nM2;T;9,1\r\n', ';', 'Versuch 7, Gewicht', ['Maus', 'Gruppe', 'Gewicht (g)'], 2],
  ['semicolons and decimal commas, no names', 'M1;8,6\nM2;9,1', ';', null, ['M1', '8,6'], 1],
  /* review round 6: a title above semicolon names with text data (three or more names), or with one number */
  ['one-field title above three semicolon names, text data', 'Versuch 7\nMaus;Gruppe;Geschlecht\nM1;K;w\nM2;T;m\n', ';', 'Versuch 7', ['Maus', 'Gruppe', 'Geschlecht'], 2],
  ['comma title above three semicolon names, text data', 'Versuch 7, Notizen\nMaus;Gruppe;Geschlecht\nM1;K;w\nM2;T;m\n', ';', 'Versuch 7, Notizen', ['Maus', 'Gruppe', 'Geschlecht'], 2],
  ['one-field title above two semicolon names, a number', 'Experiment 7\nMouse;Weight\nM1;8,6', ';', 'Experiment 7', ['Mouse', 'Weight'], 1],
];
test('review round 5: every reviewed input, opened by its own delimiter: names, rows and the suggested title; semicolons are never guessed', () => {
  const ctx = context();
  for (const [what, text, delim, title, names, rows] of CASES) {
    const kind = delim === '\t' ? 'tsv' : 'csv';
    let t; try { t = opened(ctx, text, kind); } catch (e) { assert.equal(e.plain, true, what); assert.ok(delim === ';' || names.length === 1 || text.split(/\r?\n/).slice(1).filter(Boolean).every(l => l.includes(';')), what + ': only a semicolon file, one column holding semicolons or tabs, or unquoted semicolons on every line under the first (the fail-safe rules), is refused'); continue; }
    if (delim === ';') { assert.notDeepEqual(cut1(t), names, what + ': a semicolon file is never read at semicolons'); continue; }
    const above = t.meta.above ? Array.from(t.meta.above[0]).join(delim === '\t' ? ' ' : delim) : null;
    assert.equal(above, title, what + ': title');
    assert.deepEqual(cut1(t), names, what + ': names');
    assert.equal(t.rows, rows, what + ': rows');
  }
  /* pasted into named columns: every line is data, split at tabs */
  for (const [what, text] of CASES) {
    const c2 = context(), t = { name: 't', rows: 30, cols: Array.from({ length: 6 }, (_, i) => ({ name: 'ABCDEF'[i], cells: new Array(30).fill('') })) };
    c2.Grid._bind({ table: () => t, setTable: () => {}, changed: () => {}, columnsChanged: () => {}, say: () => {} }); c2.Grid.reset();
    c2.Grid.paste(text);
    const first = Array.from(c2.TallyData.parseDelimited(text, '\t').rows[0], v => v.trim());
    assert.deepEqual(t.cols.slice(0, first.length).map(c => String(c.cells[0]).trim()), first, what + ': pasted');
  }
});

test('c055 pasted into an empty sheet: the title line is suggested and kept above, the names go to the header, and the panel asks the user', () => {
  const ctx = context(), G = ctx.Grid, said = [];
  const t = { name: 't', rows: 20, cols: Array.from({ length: 3 }, (_, i) => ({ name: `Column ${i + 1}`, cells: new Array(20).fill('') })) };
  G._bind({ table: () => t, setTable: () => {}, changed: () => {}, columnsChanged: () => {}, say: (m, k) => said.push([m, k]) }); G.reset();
  G.paste(tsv);
  assert.deepEqual(Array.from(t.cols, c => c.name), ['Mouse', 'Group', 'Weight (g)']);
  assert.equal(t.cols[0].cells[0], 'M1'); assert.equal(t.cols[2].cells[17], '12.61');
  assert.deepEqual(Array.from(t.meta.above, r => Array.from(r)), [[TITLE]]); assert.equal(ctx.TallySheet.pending(t), true);
  assert.deepEqual(said, [], 'nothing said below: the right panel asks');
  /* the same text pasted into a sheet that already has its names keeps every line as typed */
  const ctx2 = context(), t2 = { name: 't', rows: 20, cols: ['A', 'B', 'C'].map(n => ({ name: n, cells: new Array(20).fill('') })) };
  ctx2.Grid._bind({ table: () => t2, setTable: () => {}, changed: () => {}, columnsChanged: () => {}, say: () => {} }); ctx2.Grid.reset();
  ctx2.Grid.paste(tsv);
  assert.equal(t2.cols[0].cells[0], TITLE); assert.equal(t2.cols[0].cells[1], 'Mouse');
});
