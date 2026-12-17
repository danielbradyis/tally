// "Include the data" on an export, from the page's side (job include-data, 1 Dec 2026): source/web/project.js exportFile,
// which calls project_export of src-tauri/src/project_file.rs. The cutting of the data is in shared/oscail-format
// (tests/tally_export.rs, which reads the exported file's own bytes). Here the desktop is a fake that records each call.
// All data are invented. Run from tally/: node --test tests/include-data.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { webcrypto } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url)), web = path.join(here, '..', 'source', 'web');
function storage(first = {}) {
  const mem = new Map(Object.entries(first));
  return { mem, getItem: k => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => { mem.set(k, String(v)); }, removeItem: k => { mem.delete(k); } };
}
function desktop(answers = {}) {
  const calls = [];
  return { calls, invoke: async (cmd, args) => {
    calls.push({ cmd, args: JSON.parse(JSON.stringify(args)) });
    const a = answers[cmd];
    if (a instanceof Error) throw a;
    return typeof a === 'function' ? a(args) : a;
  } };
}
function visit(store, tauri) {
  const ctx = vm.createContext(Object.assign({ console, localStorage: store, crypto: webcrypto }, tauri ? { __TAURI_INTERNALS__: tauri } : {}));
  ctx.globalThis = ctx; ctx.UI = { el: () => ({}) }; ctx.TallyIcons = { svg: () => '' };
  for (const f of ['i18n.js', 'project.js']) vm.runInContext(fs.readFileSync(path.join(web, f), 'utf8'), ctx, { filename: f });
  return ctx.TallyProjects;
}
const FULL = { project_save_as: '/home/me/Mice.tally', project_save: { path: '/home/me/Mice.tally', last_good_replaced: true }, project_export: '/home/me/Mice-copy.tally' };
const exported = d => d.calls.filter(c => c.cmd === 'project_export');

test('the default is one constant and it is ticked (Daniel, 28 Nov 2026)', () => {
  const P = visit(storage());
  assert.equal(P.DEFAULT_INCLUDE_DATA, true);
  const p = P.addProject('Mice');
  assert.equal(P.includeOf(P.project(p.id)), P.DEFAULT_INCLUDE_DATA);
});

test('an export sends the tick as a plain true or false after the project is saved; no tick given means the remembered one', async () => {
  const d = desktop(FULL), P = visit(storage(), d), p = P.addProject('Mice');
  const a = await P.exportFile(p.id);
  assert.equal(a.ok, true); assert.equal(a.includeData, true);
  assert.deepEqual(d.calls.map(c => c.cmd), ['project_save_as', 'project_save', 'project_export']);
  assert.match(exported(d)[0].args.experiment, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/, 'one experiment is named');
  assert.deepEqual(exported(d)[0].args, { name: 'Mice', from: '/home/me/Mice.tally', experiment: P.project(p.id).experiment, includeData: true });
  const b = await P.exportFile(p.id, false);
  assert.equal(b.includeData, false);
  assert.equal(exported(d)[1].args.includeData, false);
});

test('the choice is remembered for the next export, and kept in the stored project', async () => {
  const s = storage(), d = desktop(FULL), P = visit(s, d), p = P.addProject('Mice');
  await P.exportFile(p.id, false);
  assert.equal(P.includeOf(P.project(p.id)), false);
  await P.exportFile(p.id);
  assert.equal(exported(d)[1].args.includeData, false, 'unticked last time, unticked this time');
  const P2 = visit(storage({ 'tally.projects': s.mem.get('tally.projects') }), desktop(FULL));
  assert.equal(P2.includeOf(P2.load().projects.find(x => x.id === p.id)), false, 'kept after a restart');
  await P.exportFile(p.id, true);
  assert.equal(P.includeOf(P.project(p.id)), true);
});

test('a refused or cancelled export changes nothing remembered', async () => {
  const d = desktop({ ...FULL, project_export: null }), P = visit(storage(), d), p = P.addProject('Mice');
  assert.equal((await P.exportFile(p.id, false)).why, 'cancel');
  assert.equal(P.includeOf(P.project(p.id)), true);
  const d2 = desktop({ ...FULL, project_export: new Error('no') }), P2 = visit(storage(), d2), q = P2.addProject('Rats');
  assert.equal((await P2.exportFile(q.id, false)).why, 'refused');
  assert.equal(P2.includeOf(P2.project(q.id)), true);
});

test('only true or false is stored; anything else is dropped on reading', () => {
  const p = { id: 'p-x', folder: null, name: 'X', title: 'X', plan: { answers: {}, sealed: null }, sheet: null, result: null, runs: [], at: 1, exportData: { project: 'yes' } };
  const P = visit(storage({ 'tally.projects': JSON.stringify({ v: 1, folders: [], projects: [p] }) }));
  const got = P.load().projects[0];
  assert.equal(got.exportData, undefined);
  assert.equal(P.includeOf(got), true);
});

test('the window names only what the file holds: the experiment and its runs, never sheets (fix round 1, finding 3)', () => {
  const P = visit(storage()), p = P.addProject('Mice');
  const words = P.exportSent(p, true);
  assert.ok(/runs/.test(words) && !/sheet/i.test(words), words);
  const ex = P.project(p.id); ex.example = 'silkdiets'; ex.title = 'Silkworm diets';
  assert.equal(P.exportSent(ex, true), words.replace('Mice', 'Silkworm diets'), 'an example project names no sheet either');
  assert.ok(!/every sheet and result/.test(fs.readFileSync(path.join(web, 'project.js'), 'utf8')));
  assert.ok(fs.readFileSync(path.join(web, 'project.js'), 'utf8').includes("tr('Export experiment')"));
});

test('opening an unticked export says Data not included, and the project remembers it for its report (finding 4)', async () => {
  const E = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const open = flag => desktop({ project_open: { path: '/p/A.tally', name: 'A', data_not_included: flag, experiments: [{ id: E, name: 'W', runs: '' }] } });
  const P = visit(storage(), open(true)), r = await P.openFile();
  assert.equal(r.ok, true); assert.equal(r.dataNotIncluded, true);
  assert.equal(P.project(r.id).dataNotIncluded, true);
  const P2 = visit(storage(), open(false)), r2 = await P2.openFile();
  assert.equal(r2.dataNotIncluded, false); assert.equal(P2.project(r2.id).dataNotIncluded, undefined);
  const rp = fs.readFileSync(path.join(web, 'report-page.js'), 'utf8');
  assert.ok(rp.includes("p.dataNotIncluded") && rp.includes("tr('Data not included')"), 'the report says it');
});

test('in a plain browser nothing is exported', async () => {
  const P = visit(storage()), p = P.addProject('Mice');
  assert.deepEqual({ ...(await P.exportFile(p.id, false)) }, { ok: false, why: 'desktop' });
});

test('the trial send-back says the 1 Dec words and its rows carry no data values', () => {
  const q = fs.readFileSync(path.join(web, 'qflow.js'), 'utf8');
  assert.ok(q.includes('Your raw data have not been included, unless you choose to include them.'));
  const rows = q.slice(q.indexOf('rows() {'), q.indexOf('rows() {') + 1200);
  assert.ok(!/sheet|csv|\.data\b/.test(rows.split('\n').slice(1, 9).join('\n')), 'rows() reads runs only');
});
