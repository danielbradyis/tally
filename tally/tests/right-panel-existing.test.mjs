// Job right-panel-build, step 0 (test what exists first, 26 Nov 2026): the existing code the right panel builds on,
// without a page: Grid.paste (source/web/grid.js) and the sheet's column details (source/web/sheet.js, the tree
// build.mjs packs into Tally.html; source/stats/ is only read for its fonts). The page's question hooks
// (qflow.js: TallyQuestions.open and goto, window.TRIAL_HOST) are in tests/right-panel-existing-page.test.mjs.
// Run from tally/: node --test tests/right-panel-existing.test.mjs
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
for (const f of ['stats.js', 'data.js', 'i18n.js', 'sheet.js', 'grid.js']) vm.runInContext(fs.readFileSync(path.join(web, f), 'utf8'), ctx, { filename: f });
const { TallyData: D, TallySheet: X, Grid: G } = ctx;

const empty = (cols = 4, rows = 6) => ({ name: 't', rows, cols: Array.from({ length: cols }, (_, j) => ({ name: `N${j + 1}`, cells: new Array(rows).fill('') })) });   /* named columns: a sheet that already has its titles */
function bind(t) {
  const said = [], calls = { changed: 0 };
  const app = { table: () => t, setTable: o => { t = o; }, changed: () => calls.changed++, columnsChanged: () => {}, say: (m, k) => said.push([m, k]) };
  G._bind(app); G.reset();
  return { said, calls, t: () => t };
}
const cells = t => t.cols.map(c => [...c.cells]);

test('build.mjs packs source/web/sheet.js and grid.js into the page, and nothing of source/stats/ but its fonts', () => {
  const b = fs.readFileSync(path.join(here, '..', 'build.mjs'), 'utf8');
  assert.match(b, /const SHELL = \[[^\]]*'sheet\.js'/);
  assert.match(b, /const FILES = \[[^\]]*'grid\.js'/);
  assert.deepEqual([...b.matchAll(/'source', 'stats', '([^']+)'/g)].map(m => m[1]), ['fonts.css']);
});

test('paste into a sheet that has its titles: cells only, from the selected cell; the names stay; undo gives it back', () => {
  const t = empty(); t.cols[1].cells[2] = 'x'; const h = bind(t);
  G.paste('a\tb\n1\t2');
  assert.deepEqual(h.t().cols.map(c => c.name), ['N1', 'N2', 'N3', 'N4']);
  assert.deepEqual(cells(h.t()).map(c => c.slice(0, 3)), [['a', '1', ''], ['b', '2', 'x'], ['', '', ''], ['', '', '']]);
  G.undo();
  assert.equal(h.t().cols[0].cells[0], ''); assert.equal(h.t().cols[1].cells[2], 'x');
});

test('paste: tab-separated text fills right and down, grows the table, and says how many rows', () => {
  const t = empty(2, 2), h = bind(t);
  G.paste('1\t2\t3\r\n4\t5\t6\r\n7\t8\t9');
  assert.equal(h.t().cols.length, 3); assert.equal(h.t().rows, 3);
  assert.deepEqual(cells(h.t()), [['1', '4', '7'], ['2', '5', '8'], ['3', '6', '9']]);
  assert.equal(h.t().cols[2].name, 'Column 3', 'a column made by a paste gets the next default name');
  assert.deepEqual(h.t().cols.slice(0, 2).map(c => c.name), ['N1', 'N2']);
  assert.equal(h.calls.changed, 1);
  assert.match(h.said[0][0], /^Pasted 3 rows\./);
});

/* since 29 Nov 2026 a paste is split at tabs only: with no tab, one column, a line per row (tests/paste-in.test.mjs) */
test('paste: tabs only; a quoted cell keeps its tab; ragged rows leave the rest untouched', () => {
  const t = empty(3, 3); t.cols[2].cells[1] = 'keep'; const h = bind(t);
  G.paste('1\t"2\t5"\t3\n4');
  assert.deepEqual(cells(h.t()), [['1', '4', ''], ['2\t5', '', ''], ['3', 'keep', '']]);
  const u = empty(3, 3); u.cols[2].cells[1] = 'keep'; const k = bind(u);
  G.paste('1,"2,5",3\n4');
  assert.deepEqual(cells(k.t()), [['1,"2,5",3', '4', ''], ['', '', ''], ['', 'keep', '']], 'no tab: one column');
});

test('paste keeps the text exactly: leading zeros, a decimal comma, a date-like name, a formula as text', () => {
  const t = empty(4, 2), h = bind(t);
  G.paste('00123\t1,5\tSEPT9\t=1+1');
  assert.deepEqual(cells(h.t()).map(c => c[0]), ['00123', '1,5', 'SEPT9', '=1+1']);
});

test('paste, then undo gives back every cell, name and detail; redo pastes again', () => {
  const t = empty(2, 2); X.applyMeta(t, { cols: [{ what: 'one plant', unit: 'cm' }, {}], marks: {} });
  const before = JSON.stringify({ c: t.cols, m: t.meta }), h = bind(t);
  G.paste('5\t6\n7\t8');
  assert.notEqual(JSON.stringify({ c: h.t().cols, m: h.t().meta }), before);
  G.undo();
  assert.equal(JSON.stringify({ c: h.t().cols, m: h.t().meta }), before);
  G.redo();
  assert.equal(JSON.stringify(cells(h.t())), JSON.stringify([['5', '7'], ['6', '8']]));
});

test('paste is refused, with nothing changed, when the table would be too wide', () => {
  const t = empty(2, 2), h = bind(t);
  G.paste(Array.from({ length: D.LIMITS.cols + 1 }, () => 'x').join('\t'));
  assert.equal(h.t().cols.length, 2); assert.equal(h.calls.changed, 0);
  assert.equal(h.said[0][1], 'error'); assert.match(h.said[0][0], /^Could not paste: /);
});

test('paste is refused, with nothing changed, when the table would have more rows than a file may (fuzz-fix round 1)', () => {
  const t = empty(1, 1), h = bind(t);
  G.paste('1\n'.repeat(D.LIMITS.rows + 1));
  assert.equal(h.t().rows, 1); assert.equal(h.calls.changed, 0);
  assert.equal(h.said[0][1], 'error'); assert.match(h.said[0][0], /^Could not paste: the table would have more than 1,048,576 rows/);
});

test('paste onto a calculated column is refused', () => {
  const t = empty(3, 2); X.applyMeta(t, { cols: [{ calc: { op: 'ratio100', a: 1, b: 2 } }, {}, {}], marks: {} });
  const h = bind(t);
  G.paste('9');
  assert.equal(h.said[0][1], 'warn'); assert.equal(h.calls.changed, 0);
});

test('an empty paste does nothing', () => {
  const t = empty(), h = bind(t);
  G.paste('');
  assert.equal(h.calls.changed, 0); assert.equal(h.said.length, 0);
});

test('column details: the unit is taken off the name only when the column has a unit; four header lines', () => {
  const t = { name: 't', rows: 1, cols: [{ name: 'Height 3 Mar (cm)', cells: ['4.8'] }, { name: 'Height 17 Mar (cm)', cells: ['10.1'] }] };
  X.applyMeta(t, { cols: [{ what: 'tallest shoot', holds: 'Measurement', unit: 'cm' }, {}], marks: {} });
  assert.deepEqual([...X.header(t, 0)], ['Height 3 Mar', 'tallest shoot', 'Measurement', 'cm']);
  assert.deepEqual([...X.header(t, 1)], ['Height 17 Mar (cm)', '', '', '']);
});

test('column details: only what, holds, unit, calc and width are kept; anything else stored with them is dropped', () => {
  const t = empty(2, 1);
  X.applyMeta(t, { cols: [{ what: 'w', holds: 'Group', unit: 'u', width: 9, zzz: { a: 1 } }, { holds: 'no such thing', unit: 7 }], marks: {}, zzz: 1 });
  assert.deepEqual(JSON.parse(JSON.stringify(t.meta)), { cols: [{ what: 'w', holds: 'Group', unit: 'u', calc: null, width: 9 }, { what: '', holds: '', unit: '', calc: null }], marks: {} });
  assert.deepEqual(Object.keys(X.metaOf(t)).sort(), ['cols', 'marks']);
});

test('column details survive being saved and read again (metaOf, JSON, applyMeta), and follow the number of columns', () => {
  const t = empty(2, 1);
  X.applyMeta(t, { cols: [{ what: 'w', holds: 'Group', unit: 'u' }, {}], marks: { '0,1': { kind: 'note', text: 'n' } } });
  const kept = JSON.parse(JSON.stringify(X.metaOf(t))), u = empty(2, 1);
  X.applyMeta(u, kept);
  assert.deepEqual(JSON.parse(JSON.stringify(u.meta)), JSON.parse(JSON.stringify(t.meta)));
  u.cols.push({ name: 'Column 3', cells: [''] });
  assert.equal(X.ensure(u).cols.length, 3);
  u.cols.length = 1;
  assert.equal(X.ensure(u).cols.length, 1);
});

test('text from a paste is kept as text in the cell (escaping is the page\'s job: tests/right-panel-existing-page.test.mjs)', () => {
  const t = empty(1, 1), h = bind(t);
  G.paste('<img src=x onerror=alert(1)>');
  assert.equal(h.t().cols[0].cells[0], '<img src=x onerror=alert(1)>');
});
