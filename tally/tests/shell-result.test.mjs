// The shell's save after an edit (source/web/shell.js tableChanged) must never wipe a result made after that edit
// (polish-1 REVIEW item (e), 28 Nov 2026: under load the 400 ms save fired after a later run and cleared its result).
// A controlled clock: the shell's timers run only when the test says so.
// Run from tally/: node --test tests/shell-result.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url)), tally = path.join(here, '..');

function load({ read, data } = {}) {
  const timers = new Map(), said = []; let next = 1, saves = 0, shownTable = null;
  const project = { id: 'p1', name: 'P', plan: { answers: {} }, sheet: { csv: 'a\n1' }, result: null };
  const table = { name: 'P', rows: 1, cols: [{ name: 'a', cells: ['1'] }] };
  const ctx = vm.createContext({
    console, TALLY_START_DASHBOARD: true,   // the old start (Projects); the clean launch is tested in clean-launch-page.test.mjs
    setTimeout: (fn, ms) => { const id = next++; timers.set(id, { fn, ms }); return id; },
    clearTimeout: id => { timers.delete(id); },
    document: { getElementById: () => null },
    TALLY_T: { tr: (s, v) => s.replace(/\{(\w+)\}/g, (m, k) => (v && k in v ? v[k] : m)) },
    TallyApp: { show: () => {}, table: () => table, projectTable: t => { shownTable = t; }, say: (m, k) => said.push([m, k]) },
    TallyData: data || { tableToText: t => t.cols.map(c => c.name + '\n' + c.cells.join('\n')).join(','), tableFromText: read || (() => table), example: () => null },
    TallyProjects: { project: () => project, open: () => project, save: () => { saves++; }, rail: () => {} },
  });
  ctx.globalThis = ctx;
  vm.runInContext(fs.readFileSync(path.join(tally, 'source/web/shell.js'), 'utf8'), ctx, { filename: 'shell.js' });
  const fire = () => { const all = [...timers.values()]; timers.clear(); all.forEach(t => t.fn()); };
  return { shell: ctx.TallyShell, project, timers, fire, saves: () => saves, said, shown: () => shownTable };
}

test('a result made after an edit, before the delayed save fires, is kept (the save fires late, as under load)', () => {
  const { shell, project, timers, fire } = load();
  project.result = { ok: true, at: 'old' };
  shell.tableChanged();                       // the user edits the sheet
  assert.equal(timers.size, 1, 'the save waits');
  const fresh = { ok: true, at: 'new' };
  project.result = fresh;                     // the user runs the test straight away; the run ends before the save fires
  fire();                                     // the late save
  assert.equal(project.result, fresh, 'the fresh result is still there');
});

test('an edit makes the old result go at once, and the save still records the sheet', () => {
  const { shell, project, fire, saves } = load();
  project.result = { ok: true, at: 'old' };
  shell.tableChanged();
  assert.equal(project.result, null, 'the old result is gone as soon as the data change');
  fire();
  assert.equal(project.result, null);
  assert.equal(saves(), 1, 'saved once');
  assert.match(project.sheet.csv, /a/);
});

test('several quick edits: one save, after the last', () => {
  const { shell, timers, fire, saves } = load();
  shell.tableChanged(); shell.tableChanged(); shell.tableChanged();
  assert.equal(timers.size, 1);
  fire();
  assert.equal(saves(), 1);
});

test('a stored datasheet that cannot be read: the reason is shown and no save replaces it with an empty sheet (fuzz-fix round 1)', () => {
  const tooBig = () => { const e = new Error('it has more than 1,048,576 rows, the most a Tally table can hold.'); e.plain = true; throw e; };
  const { shell, project, fire, saves, said } = load({ read: tooBig });
  shell.openProject('p1', 'data');
  assert.equal(said.length, 1); assert.equal(said[0][1], 'error');
  assert.match(said[0][0], /could not be read: it has more than 1,048,576 rows/);
  shell.tableChanged();                       // the user edits the empty sheet shown instead
  fire();
  assert.equal(project.sheet.csv, 'a\n1', 'the stored datasheet is as it was');
  assert.equal(saves(), 0);
});

/* job sheet-size (c), 29 Nov 2026: a stored datasheet always begins with its header line (data.js tableToText writes
   it), so it is read back with that line as the header, even when every name looks like a number or is empty */
test('sheet-size (c): a saved datasheet whose column names look like numbers reopens with the same names and rows', () => {
  const dctx = vm.createContext({ console }); dctx.globalThis = dctx;
  for (const f of ['stats.js', 'data.js']) vm.runInContext(fs.readFileSync(path.join(tally, 'source/web', f), 'utf8'), dctx, { filename: f });
  const D = dctx.TallyData;
  for (const names of [['5', '10'], ['5', ''], ['', '']]) {
    const t = { name: 'P', rows: 2, cols: names.map((n, j) => ({ name: n, cells: [String(j + 1), String(j + 3)] })) };
    const { shell, project, shown } = load({ data: D });
    project.sheet = { csv: D.tableToText(t, ',', { safe: false }) };
    shell.openProject('p1', 'data');
    const back = shown();
    assert.equal(back.rows, 2, names.join('|') + ': no row gained');
    assert.deepEqual(JSON.parse(JSON.stringify(back.cols.map(c => c.name))), names.map((n, j) => n || 'Column ' + (j + 1)));
    assert.deepEqual(JSON.parse(JSON.stringify(back.cols.map(c => c.cells.slice(0, 2)))), t.cols.map(c => c.cells));
  }
  /* a file opened from disk keeps the guess: a first line of numbers is data there */
  assert.equal(D.tableFromText('5,10\r\n1,2\r\n', 'F').rows, 2);
});

/* job sheet-size (c), app.js: the recovery copy (tally.recovery) is written by tableToText too, so restoring it reads
   its first line as the header. restoreRecovery is taken from app.js as it stands and run on the real data.js. */
test('sheet-size (c): a recovered table whose column names look like numbers keeps its header', () => {
  const src = fs.readFileSync(path.join(tally, 'source/web/app.js'), 'utf8');
  const fn = /  function restoreRecovery\(rec\) \{[\s\S]*?\n  \}\n/.exec(src);
  assert.ok(fn, 'restoreRecovery found in app.js');
  const ctx = vm.createContext({ console }); ctx.globalThis = ctx;
  for (const f of ['stats.js', 'data.js']) vm.runInContext(fs.readFileSync(path.join(tally, 'source/web', f), 'utf8'), ctx, { filename: f });
  let got = null;
  Object.assign(ctx, { D: ctx.TallyData, setTable: t => { got = t; }, show: () => {}, cannotOpen: (n, e) => { throw e; } });
  vm.runInContext(fn[0] + '\nglobalThis.restoreRecovery = restoreRecovery;', ctx, { filename: 'app.js restoreRecovery' });
  const t = { name: 'R', rows: 1, cols: [{ name: '5', cells: ['1'] }, { name: '10', cells: ['2'] }] };
  ctx.restoreRecovery({ name: 'R', csv: ctx.TallyData.tableToText(t, ',', { safe: false }) });
  assert.equal(got.rows, 1, 'no row gained');
  assert.deepEqual(JSON.parse(JSON.stringify(got.cols.map(c => c.name))), ['5', '10']);
});
