// The project file on the desktop, from the page's side: source/web/project.js openFile and saveFile, which call
// the commands of src-tauri/src/project_file.rs (project_open, project_save_as, project_save) only when the page runs
// inside Tally's desktop program. Here the desktop is a fake that records each call (job project-d-3-b, 29 Nov 2026).
// All data are invented. Run from tally/: node --test tests/project-file.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { webcrypto } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url)), web = path.join(here, '..', 'source', 'web');
const KEY = 'tally.projects';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const E1 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', E2 = 'bbbbbbbb-bbbb-4bbb-9bbb-bbbbbbbbbbbb';
const RUN = { at: '2026-11-28T09:15:02.345Z', test: 'welchanova', name: 'Welch', alpha: 0.05, control: 'Leaf', pairs: 3, p: 0.0123, shown: '0.012', dataSha: null, planSha: null, reason: '' };
/* a line as another Tally may have written it: alpha "0.050" reads back as the number 0.05 */
const LINE_1 = '{"at":"2026-11-28T09:15:02Z","test":"welchanova","name":"Welch","alpha":"0.050","control":"Leaf","pairs":3,"p":"0.0123","shown":"0.012","dataSha":null,"planSha":null,"reason":null}\n';

function storage(first = {}) {
  const mem = new Map(Object.entries(first));
  return { mem, getItem: k => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => { mem.set(k, String(v)); }, removeItem: k => { mem.delete(k); } };
}
/* the desktop: answers[cmd] is a value or a function of the arguments; every call is kept */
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
  ctx.globalThis = ctx;
  ctx.UI = { el: () => ({}) };
  ctx.TallyIcons = { svg: () => '' };
  vm.runInContext(fs.readFileSync(path.join(web, 'i18n.js'), 'utf8'), ctx, { filename: 'i18n.js' });
  vm.runInContext(fs.readFileSync(path.join(web, 'project.js'), 'utf8'), ctx, { filename: 'project.js' });
  return ctx.TallyProjects;
}
const saved = (p = {}) => ({ path: '/home/me/Mice.tally', last_good_replaced: true, ...p });
const lineOf = r => JSON.stringify({ at: r.at.replace(/\.\d+Z$/, 'Z'), test: r.test, name: r.name, alpha: String(r.alpha), control: r.control, pairs: r.pairs, p: String(r.p), shown: r.shown, dataSha: null, planSha: null, reason: r.reason || null }) + '\n';

test('in a plain browser nothing is called and both say so', async () => {
  const P = visit(storage());
  P.load();
  assert.deepEqual({ ...(await P.saveFile('p-silk')) }, { ok: false, why: 'desktop' });
  assert.deepEqual({ ...(await P.openFile()) }, { ok: false, why: 'desktop' });
});

test('a first save asks where, then sends the project: its name, each experiment with a lasting id, and its runs', async () => {
  const s = storage(), d = desktop({ project_save_as: '/home/me/Mice.tally', project_save: saved() }), P = visit(s, d);
  const p = P.addProject('Mice');
  P.project(p.id).runs = [RUN];
  const r = await P.saveFile(p.id);
  assert.equal(r.ok, true);
  assert.equal(r.path, '/home/me/Mice.tally');
  assert.deepEqual(d.calls.map(c => c.cmd), ['project_save_as', 'project_save']);
  assert.deepEqual(d.calls[0].args, { name: 'Mice', from: null });
  const sent = d.calls[1].args;
  assert.equal(sent.path, '/home/me/Mice.tally');
  assert.equal(sent.project.name, 'Mice');
  assert.equal(sent.project.experiments.length, 1);
  const [e] = sent.project.experiments;
  assert.match(e.id, UUID);
  assert.equal(e.name, 'Mice');
  assert.equal(e.runs, lineOf(RUN));
  assert.deepEqual(Object.keys(e).sort(), ['id', 'name', 'runs']);
  assert.equal(JSON.parse(s.mem.get(KEY)).projects.find(x => x.id === p.id).experiments[0].id, e.id, 'the id is kept for the next visit');
});

test('the next save goes to the same file without a dialog, and adds only the new runs after the bytes already there', async () => {
  const d = desktop({ project_open: { path: '/home/me/Mice.tally', name: 'Mice', experiments: [{ id: E1, name: 'Weights', runs: LINE_1 }] }, project_save: saved() });
  const P = visit(storage(), d);
  P.load();
  const o = await P.openFile();
  assert.equal(o.ok, true);
  const p = P.project(o.id);
  assert.equal(p.runs.length, 1);
  assert.equal(p.runs[0].alpha, 0.05);
  p.runs.push(Object.assign({}, RUN, { at: '2026-11-28T10:00:00.000Z', reason: 'new data' }));
  await P.saveFile(o.id);
  const e = d.calls.at(-1).args.project.experiments[0];
  assert.deepEqual(d.calls.map(c => c.cmd), ['project_open', 'project_save']);
  assert.ok(e.runs.startsWith(LINE_1), 'the line read from the file goes back byte for byte');
  assert.equal(e.runs, LINE_1 + lineOf(p.runs[1]));
  await P.saveFile(o.id);
  assert.equal(d.calls.at(-1).args.project.experiments[0].runs, e.runs, 'a save with no new run sends the same bytes');
});

test('opening a file makes a project of it: name, first experiment, further experiments kept with their runs', async () => {
  const s = storage(), d = desktop({ project_open: { path: '/p/Two.tally', name: 'Two', experiments: [{ id: E1, name: 'Weights', runs: '' }, { id: E2, name: 'Counts', runs: LINE_1 }] }, project_save: saved({ path: '/p/Two.tally' }) });
  const P = visit(s, d);
  const before = P.load().projects.length;
  const o = await P.openFile();
  assert.equal(o.ok, true);
  const p = P.project(o.id);
  assert.equal(P.load().projects.length, before + 1);
  assert.deepEqual([p.name, p.title, p.experiment, p.runs.length, p.others.length, p.others[0].id, p.others[0].title, p.others[0].runs.length], ['Two', 'Weights', E1, 0, 1, E2, 'Counts', 1]);
  assert.ok(JSON.parse(s.mem.get(KEY)).projects.some(x => x.name === 'Two'), 'kept on this computer');
  await P.saveFile(o.id);
  const sent = d.calls.at(-1).args;
  assert.equal(sent.path, '/p/Two.tally');
  assert.deepEqual(sent.project.experiments, [{ id: E1, name: 'Weights', runs: '' }, { id: E2, name: 'Counts', runs: LINE_1 }]);
});

test('Save As asks again and carries the open file\'s project to the new place', async () => {
  const d = desktop({ project_open: { path: '/p/A.tally', name: 'A', experiments: [{ id: E1, name: 'W', runs: '' }] }, project_save_as: '/p/B.tally', project_save: a => saved({ path: a.path }) });
  const P = visit(storage(), d);
  P.load();
  const o = await P.openFile();
  const r = await P.saveFile(o.id, true);
  assert.equal(r.path, '/p/B.tally');
  assert.deepEqual(d.calls[1], { cmd: 'project_save_as', args: { name: 'A', from: '/p/A.tally' } });
  await P.saveFile(o.id);
  assert.equal(d.calls.at(-1).args.path, '/p/B.tally', 'later saves go to the new file');
});

test('a cancelled dialog or a refused save changes nothing and says why', async () => {
  const P = visit(storage(), desktop({ project_save_as: null, project_open: null }));
  const p = P.addProject('Mice');
  assert.deepEqual({ ...(await P.saveFile(p.id)) }, { ok: false, why: 'cancel' });
  assert.deepEqual({ ...(await P.openFile()) }, { ok: false, why: 'cancel' });
  const d = desktop({ project_save_as: '/p/M.tally', project_save: new Error('Nothing was saved: the file would not pass its own checks (1.6.13-append-only).') });
  const Q = visit(storage(), d);
  const q = Q.addProject('Mice');
  const r = await Q.saveFile(q.id);
  assert.deepEqual([r.ok, r.why], [false, 'refused']);
  assert.match(r.message, /append-only/);
  await Q.saveFile(q.id);
  assert.equal(d.calls.filter(c => c.cmd === 'project_save_as').length, 2, 'a path whose save failed is not remembered');
  assert.deepEqual({ ...(await Q.saveFile('no-such')) }, { ok: false, why: 'project' });
});

test('a file whose runs the page cannot keep whole, or whose name it cannot keep, is not opened', async () => {
  for (const experiments of [[{ id: E1, name: 'W', runs: 'not a line\n' }], [{ id: 'p-1', name: 'W', runs: '' }], []]) {
    const s = storage(), P = visit(s, desktop({ project_open: { path: '/p/X.tally', name: 'X', experiments } }));
    const n = P.load().projects.length;
    const r = await P.openFile();
    assert.equal(r.ok, false);
    assert.equal(P.load().projects.length, n);
    assert.equal(s.mem.has(KEY), false, 'nothing written');
  }
  const P = visit(storage(), desktop({ project_open: { path: '/p/X.tally', name: 'n'.repeat(121), experiments: [{ id: E1, name: 'W', runs: '' }] } }));
  P.load();
  assert.deepEqual({ ...(await P.openFile()) }, { ok: false, why: 'name' });
});

test('the move of stored work is on (Daniel, 29 Nov 2026, move-on)', () => {
  assert.match(fs.readFileSync(path.join(web, 'project.js'), 'utf8'), /\n  let MOVE = true;\n/);
});

/* fix round 1 of job project-file-2 */
test('a project whose runs the desktop held back opens, says why in words, and saves only its new runs with the reason', async () => {
  const d = desktop({ project_open: { path: '/p/Big.tally', name: 'Big', experiments: [{ id: E1, name: 'Weights', runs: '', held: 'too-many-runs' }, { id: E2, name: 'Counts', runs: LINE_1 }] }, project_save: saved({ path: '/p/Big.tally' }) });
  const P = visit(storage(), d);
  P.load();
  const o = await P.openFile();
  assert.equal(o.ok, true, 'never refused for its runs');
  assert.equal(o.held.length, 1);
  assert.equal(o.held[0].experiment, E1);
  assert.equal(o.held[0].why, 'too-many-runs');
  assert.match(o.held[0].message, /stay in the project file/);
  const p = P.project(o.id);
  assert.equal(p.runs.length, 0);
  p.runs.push(Object.assign({}, RUN));
  await P.saveFile(o.id);
  const [e1, e2] = d.calls.at(-1).args.project.experiments;
  assert.deepEqual({ ...e1 }, { id: E1, name: 'Weights', runs: lineOf(p.runs[0]), held: 'too-many-runs' }, 'only the new run, after the file\'s own');
  assert.equal(e2.held, undefined);
  await P.saveFile(o.id);
  assert.deepEqual({ ...d.calls.at(-1).args.project.experiments[0] }, { id: E1, name: 'Weights', runs: '', held: 'too-many-runs' }, 'nothing new the next time');
});

test('a refused open gives words for its code, never the raw text, and an unknown reason is refused', async () => {
  const P = visit(storage(), desktop({ project_open: Object.assign(new Error('C:\\Users\\me\\secret <b>'), {}) }));
  P.load();
  const r = await P.openFile();
  assert.equal(r.ok, false);
  assert.doesNotMatch(r.message, /secret|Users/);
  const Q = visit(storage(), { invoke: async () => { throw 'damaged'; } });
  Q.load();
  const q = await Q.openFile();
  assert.equal(q.code, 'damaged');
  assert.match(q.message, /damaged/);
  const R = visit(storage(), desktop({ project_open: { path: '/p/X.tally', name: 'X', experiments: [{ id: E1, name: 'W', runs: '', held: 'whatever' }] } }));
  R.load();
  assert.equal((await R.openFile()).why, 'experiments');
});
