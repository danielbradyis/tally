// Job right-panel-build, step 1 (26 Nov 2026): row 1 of a paste is the title row (the name as typed, its unit read
// from its brackets), and the right panel's opening cards say what the sheet holds. Without a page; the same in the
// built page: tests/right-panel-page.test.mjs. The data are the pictures' own (docs/jobs/right-panel-pictures/panel.json).
// Run from tally/: node --test tests/right-panel-paste.test.mjs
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
ctx.UI = { el: () => ({}) };
for (const f of ['stats.js', 'data.js', 'i18n.js', 'sheet.js', 'grid.js', 'panel.js']) vm.runInContext(fs.readFileSync(path.join(web, f), 'utf8'), ctx, { filename: f });
const { TallySheet: X, Grid: G, TallyPanel: P } = ctx;
const PJ = JSON.parse(fs.readFileSync(path.join(here, '..', 'docs', 'jobs', 'right-panel-pictures', 'panel.json'), 'utf8'));
const d = PJ.data, TSV = [d.columns.join('\t'), ...d.plant.map((p, i) => [p, d.feed[i], d.h1[i], d.h2[i] ?? '', d.h3[i] ?? ''].join('\t'))].join('\n');

/* a new project's sheet, as shell.js makes it: 4 unnamed columns, 20 empty rows */
const fresh = (cols = 4, rows = 20) => ({ name: 't', rows, cols: Array.from({ length: cols }, (_, j) => ({ name: `Column ${j + 1}`, cells: new Array(rows).fill('') })) });
function bind(t) {
  const said = [], calls = { changed: 0, columns: 0 };
  G._bind({ table: () => t, setTable: o => { t = o; }, changed: () => calls.changed++, columnsChanged: () => calls.columns++, say: (m, k) => said.push([m, k]) }); G.reset();
  return { said, calls, t: () => t };
}
const j = v => JSON.parse(JSON.stringify(v));

test('the pictures\' data pasted into a new sheet: row 1 gives the titles, the 20 lines under it are rows 1 to 20', () => {
  const t = fresh(), h = bind(t);
  G.paste(TSV);
  assert.deepEqual(j(t.cols.map(c => c.name)), d.columns);
  assert.equal(t.rows, 20);
  assert.deepEqual(j(t.cols[0].cells), d.plant);
  assert.deepEqual(j(t.cols[2].cells), d.h1.map(String));
  assert.equal(t.cols[4].cells[6], '', 'a blank stays a blank');
  assert.equal(t.cols.every(c => c.cells.length === 20), true);
  assert.deepEqual(h.said, [], 'no message at the bottom: the panel says what was pasted, once');
  assert.equal(h.calls.changed, 1); assert.equal(h.calls.columns, 1);
});

test('the unit is read from the brackets of each title, and nothing else is guessed', () => {
  const t = fresh(); bind(t);
  G.paste(TSV);
  /* changed 27 Nov 2026 on Daniel's words of that day ("if they're dates, they will tell you they're the dates. There will be a field for that."): the date a title names is a field of the title row, beside its unit */
  assert.deepEqual(j(t.meta.cols), [0, 1, 2, 3, 4].map(i => Object.assign({ what: '', holds: '', unit: i > 1 ? 'cm' : '', calc: null }, i > 1 ? { date: ['3 Mar', '17 Mar', '31 Mar'][i - 2] } : {})));
  for (const [name, unit] of [['Height 3 Mar (cm)', 'cm'], ['Silk (%)', '%'], ['Weight', ''], ['(first) weight', ''], ['Dose (mg / kg) ', 'mg / kg'], ['Odd ((x))', ''], ['Empty ()', '']]) assert.equal(X.unitOf(name), unit, name);
});

test('the header of a titled column is its measurement, then its unit, with the date on the next line, and a column not yet named shows nothing', () => {
  /* changed 27 Nov 2026 on Daniel's words of that day: "you write height in C and D, and then the date, and then the unit. Well, you write the unit after the measurement ... I corrected this already, and now it's back again. So I don't want to see this in the build." (24 Nov: "it should be height, centimeters, and then on the next row, 3 March.") */
  const t = fresh(6); bind(t);
  assert.equal(X.titled(t), true);
  assert.deepEqual(j(X.title(t, 0)), ['', '']);
  G.paste(TSV);
  assert.deepEqual(j(X.title(t, 2)), ['Height (cm)', '3 Mar']);
  assert.equal(t.cols[2].name, 'Height 3 Mar (cm)', 'the name as typed is kept');
  assert.deepEqual(j(X.title(t, 5)), ['', ''], 'the sixth column got no title');
  assert.deepEqual(j(X.title(t, 0)), ['Plant', '']); t.meta.cols[0].what = 'one plant';
  assert.deepEqual(j(X.title(t, 0)), ['Plant', 'one plant'], 'a column without a date shows what it is on its second line, as before');
});

test('undo takes the titles, the units and the rows away again; redo gives them back', () => {
  const t = fresh(), h = bind(t), before = JSON.stringify({ c: t.cols, m: t.meta || null });
  G.paste(TSV);
  G.undo();
  assert.equal(JSON.stringify({ c: h.t().cols.slice(0, 4), m: null }), before, 'the four columns as they were');
  assert.equal(h.t().cols.every((c, i) => X.defaultName(c.name, i)), true);
  G.redo();
  assert.deepEqual(j(h.t().cols.map(c => c.name)), d.columns);
  assert.equal(h.t().meta.cols[3].unit, 'cm');
});

test('a first line of numbers only is data, never titles', () => {
  const t = fresh(), h = bind(t);
  G.paste('4.8\t10.1\n5.2\t11.0');
  assert.deepEqual(j(t.cols.slice(0, 2).map(c => c.cells.slice(0, 3))), [['4.8', '5.2', ''], ['10.1', '11.0', '']]);
  assert.equal(X.defaultName(t.cols[0].name, 0), true);
  /* since 29 Nov 2026 new data wait in the right panel for the user to confirm the names row (none here): nothing is said below */
  assert.equal(X.pending(t), true); assert.equal(X.namesRow(t), -1); assert.deepEqual(h.said, []);
});

test('a title or a value already in a column is never replaced by a pasted first line', () => {
  let t = fresh(); t.cols[1].name = 'Feed'; bind(t);
  G.paste('Plant\tDiet\nP01\tA');
  assert.deepEqual(j(t.cols.slice(0, 2).map(c => [c.name, ...c.cells.slice(0, 2)])), [['Column 1', 'Plant', 'P01'], ['Feed', 'Diet', 'A']], 'a named column: cells only');
  t = fresh(); t.cols[0].cells[7] = '3'; bind(t);
  G.paste('Plant\tFeed\nP01\tA');
  assert.equal(t.cols[0].name, 'Column 1'); assert.equal(t.cols[0].cells[0], 'Plant'); assert.equal(t.cols[0].cells[7], '3');
  t = fresh(); t.cols[0].cells[0] = ' '; X.applyMeta(t, { cols: [{ holds: 'Group' }], marks: {} }); bind(t);
  G.paste('Plant\nP01');
  assert.equal(t.cols[0].name, 'Column 1', 'a column with the older details: cells only');
});

test('only the columns the paste lands on are looked at; a blank title leaves its column unnamed; spaces are tidied', () => {
  const t = fresh(5); t.cols[0].name = 'Plant'; t.cols[0].cells[0] = 'P01'; const h = bind(t);
  G.paste('x'); G.undo();   /* the selection stays on row 1, column 1 without a page: the next paste is made through takesTitles */
  assert.equal(X.takesTitles(t, 0, 1, [['Feed', '', '  Height   3 Mar  (cm) '], ['A', 'x', '4.8']]), true);
  assert.equal(X.takesTitles(t, 0, 0, [['Feed'], ['A']]), false, 'column 1 has its title');
  assert.equal(X.takesTitles(t, 1, 1, [['Feed'], ['A']]), false, 'not on row 1');
  assert.equal(X.takesTitles(t, 0, 1, []), false);
  X.setTitles(t, 1, ['Feed', '', '  Height   3 Mar  (cm) ']);
  assert.deepEqual(j(h.t().cols.map(c => c.name)), ['Plant', 'Feed', 'Column 3', 'Height 3 Mar (cm)', 'Column 5']);
  assert.equal(t.meta.cols[3].unit, 'cm');
});

test('a title is kept as the text it is, whatever it holds, and is cut at 300 characters', () => {
  const t = fresh(2); bind(t);
  G.paste('<img src=x onerror=alert(1)>\t' + 'n'.repeat(400) + '\n1\t2');
  assert.equal(t.cols[0].name, '<img src=x onerror=alert(1)>');
  assert.equal(t.cols[1].name.length, 300);
});

test('a sheet with the older column details keeps its four header lines', () => {
  const t = fresh(2); X.applyMeta(t, { cols: [{ what: 'one larva', holds: 'Animal code' }, { holds: 'Measurement', unit: 'gram (g)' }], marks: {} });
  assert.equal(X.titled(t), false);
  assert.deepEqual(j(X.header(t, 1)), ['Column 2', '', 'Measurement', 'gram (g)']);
});

test('the panel opens with "Paste your raw data into the spreadsheet." and, once the sheet holds data, says nothing of its own above the questions', () => {
  /* changed 27 Nov 2026 on Daniel's words of that day: "Now let's label the data. 5 columns, 12 rows... Do you need to say that? That's just extra text, and they can see the number of columns and rows." */
  const t = fresh(), h = bind(t);
  assert.deepEqual(j(P.card(t)), { id: 'P0', lines: [PJ.nodes.P0.q] });
  assert.deepEqual(j(P.card(null)), { id: 'P0', lines: [PJ.nodes.P0.q] });
  G.paste(TSV);
  /* since 29 Nov 2026 the panel first asks which row holds the column names (the detector's choice, row 1, marked) */
  assert.equal(P.card(t).id, 'P2'); assert.equal(P.card(t).names, 0);
  X.confirm(t);
  assert.deepEqual(j(P.card(t)), { id: 'P1', cols: 5, rows: 20, lines: [] });
  G.undo();
  assert.equal(P.card(h.t()).id, 'P0', 'after undo the sheet is empty again');
});

test('the counts follow the sheet: one column and one row; typed values without titles; titles without rows; rows down to the last value', () => {
  let t = fresh(); t.cols[0].cells[0] = '4.8';
  /* changed 27 Nov 2026 on Daniel's words of that day (the counts are not said: "they can see the number of columns and rows"); the counts themselves are still kept on the card */
  assert.deepEqual([P.card(t).cols, P.card(t).rows, j(P.card(t).lines)], [1, 1, []]);
  t = fresh(); t.cols[0].name = 'Plant'; t.cols[1].name = 'Feed';
  assert.deepEqual([P.card(t).cols, P.card(t).rows], [2, 0]);
  t = fresh(); t.cols[0].cells[2] = 'a'; t.cols[3].cells[11] = 'b';
  assert.deepEqual(j(P.extent(t)), { cols: 2, rows: 12 });
  t = fresh(); t.cols[0].cells[2] = '   ';
  assert.equal(P.card(t).id, 'P0', 'spaces alone are not data');
});

test('the panel\'s own words are the ones Daniel gave or released, and name nobody', () => {
  assert.deepEqual([P.WORDS.label, P.WORDS.test], PJ.frame.switch);
  assert.deepEqual([P.WORDS.undo, P.WORDS.redo], [PJ.frame.undo, PJ.frame.redo]);
  assert.equal(P.WORDS.paste, PJ.nodes.P0.q); assert.equal(P.WORDS.now, undefined);   /* changed 27 Nov 2026 on Daniel's words of that day: "There's something unusual about now let's label the data ... That's just extra text" */
  assert.equal(/\bTally\b|\bHelp me\b|Great/.test(JSON.stringify(P.WORDS)), false);
});
