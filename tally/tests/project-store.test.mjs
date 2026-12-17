// The projects kept on this computer: source/web/project.js, localStorage "tally.projects" (job project-d-3).
// Step 0: what the store does today (read, clean, save, runs), written before any change to it.
// Step 1: the one-time move of each stored project to a project with one experiment (experiments-design DESIGN.md).
// Step 2: the list of runs to and from the lines of runs.jsonl (file-formats SPEC.md 1.6.13).
// All data are invented. Run from tally/: node --test tests/project-store.test.mjs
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
const j = v => JSON.parse(JSON.stringify(v));

/* a storage that counts what is written; `full` makes every write fail, as a full or private storage does */
export function storage(first = {}) {
  const mem = new Map(Object.entries(first)), writes = [];
  return { mem, writes, full: false,
    getItem(k) { return mem.has(k) ? mem.get(k) : null; },
    setItem(k, v) { if (this.full) throw new Error('QuotaExceededError'); writes.push(k); mem.set(k, String(v)); },
    removeItem(k) { mem.delete(k); } };
}
/* project.js as the page loads it, on a storage; each call is a new visit to the page */
export function visit(store, extra = {}) {
  const ctx = vm.createContext(Object.assign({ console, localStorage: store, crypto: webcrypto }, extra));
  ctx.globalThis = ctx;
  ctx.UI = { el: () => ({}) };
  ctx.TallyIcons = { svg: () => '' };
  vm.runInContext(fs.readFileSync(path.join(web, 'i18n.js'), 'utf8'), ctx, { filename: 'i18n.js' });
  vm.runInContext(fs.readFileSync(path.join(web, 'project.js'), 'utf8'), ctx, { filename: 'project.js' });
  return ctx.TallyProjects;
}
/* a stored value of the form used until this job (v 1), as result.js and the shell leave it */
export const RUN = { at: '2026-11-28T09:15:02.345Z', test: 'welchanova', name: 'Welch’s one-way ANOVA', alpha: 0.05, control: 'Leaf', pairs: 3, p: 0.0123456789, shown: '0.012',
  dataSha: 'a'.repeat(64), planSha: 'b'.repeat(64), reason: '' };
export const OLD = () => ({ v: 1,
  folders: [{ id: 'f-1', name: 'Diet studies', open: true }],
  projects: [
    { id: 'p-one', folder: 'f-1', name: 'Mouse diets', title: 'Diets and mass', example: null, plan: { answers: { measure: 'Mass (g)' }, sealed: null },
      sheet: { csv: 'Diet,Mass (g)\nLeaf,1.5\nPellet,2.5\n', meta: { marks: {} }, complete: true }, result: { ok: true, at: '2026-11-28T09:16:40.001Z', primary: { test: 'welchanova' } },
      runs: [RUN, Object.assign({}, RUN, { at: '2026-11-28T09:16:40.001Z', reason: 'One value was mistyped' })], at: 1764321300000 },
    { id: 'p-two', folder: null, name: 'Empty', title: 'Empty', example: 'silkdiets', plan: { answers: {}, sealed: null }, sheet: null, result: null, runs: [], at: 1764321400000 },
  ] });

/* ---------- step 0: the store as it is today ---------- */

test('step 0: with nothing stored the page starts with no projects and writes nothing until a save', () => { /* Changed 2 Dec 2026 on Daniel's words (raw/2026-12-02-daniel-sure-not-done-before-trial-data-labelled-what-can-start-now-split-jobs-session_01UZiJVAZ31SkDs1S9pcysqa.txt; raw/2026-12-01-daniel-own-list-file-built-red-mark-on-dashboard-only-silkworm-useless-field-examples-guide-walks-done-*): a new user starts with no projects. */
  const s = storage(), P = visit(s);
  const st = P.load();
  assert.deepEqual([st.folders.length, st.projects.length], [0, 0]);
  assert.equal(s.mem.has(KEY), false);
  P.save();
  assert.equal(s.mem.has(KEY), true);
});

test('step 0: what is saved is read back the same on the next visit: folders, plan, sheet, result and runs', () => {
  const s = storage({ [KEY]: JSON.stringify(OLD()) });
  const a = j(visit(s).load());
  assert.deepEqual(a.projects.map(p => p.id), ['p-one', 'p-two']);
  assert.deepEqual(a.projects[0].sheet, OLD().projects[0].sheet);
  assert.deepEqual(a.projects[0].result, OLD().projects[0].result);
  assert.deepEqual(a.projects[0].runs, OLD().projects[0].runs);
  assert.deepEqual(a.projects[0].plan, OLD().projects[0].plan);
  assert.deepEqual(a.folders, OLD().folders);
  const P = visit(s); P.load(); P.save();
  assert.deepEqual(j(visit(s).load()), a, 'a save and a new visit change nothing');
});

test('step 0: added projects and folders are saved; a removed folder leaves its projects in no folder', () => {
  const s = storage({ [KEY]: JSON.stringify(OLD()) }), P = visit(s);
  const f = P.addFolder('New folder'), p = P.addProject('Third', f.id);
  assert.match(p.id, /^p-[a-z0-9]+$/);
  P.open(p.id); assert.equal(P.project().name, 'Third'); assert.equal(P.currentId(), p.id);
  P.removeFolder(f.id);
  const again = j(visit(s).load());
  assert.deepEqual(again.projects.map(x => [x.name, x.folder]), [['Mouse diets', 'f-1'], ['Empty', null], ['Third', null]]);
  assert.deepEqual(again.folders.map(x => x.name), ['Diet studies']);
});

test('step 0: a damaged stored value is never trusted: the page starts with no projects instead', () => { /* Changed 2 Dec 2026 on Daniel's words (raw/2026-12-02-daniel-sure-not-done-before-trial-data-labelled-what-can-start-now-split-jobs-session_01UZiJVAZ31SkDs1S9pcysqa.txt; raw/2026-12-01-daniel-own-list-file-built-red-mark-on-dashboard-only-silkworm-useless-field-examples-guide-walks-done-*): a new user starts with no projects. */
  for (const bad of ['{not json', 'null', '[]', '"text"', '{"v":1}', '{"v":1,"folders":{},"projects":[]}', '{"v":0,"folders":[],"projects":[]}']) {
    const s = storage({ [KEY]: bad }), st = visit(s).load();
    assert.equal(st.projects.length, 0, bad);
    assert.equal(s.mem.get(KEY), bad, 'reading alone leaves the stored value as it was');
  }
});

test('step 0: damaged parts are dropped field by field, the rest is kept', () => {
  const o = OLD();
  o.folders.push(null, { id: 'f-x' }, { id: 'f-2', name: 'Kept', open: 'yes' });
  o.projects.push(null, 'text', { id: 'p-noname' }, { id: 'p-three', name: 'Three', folder: 7, title: 9, plan: 'x', sheet: { csv: 5 }, result: 'x', runs: 'x', at: 'soon' });
  const st = j(visit(storage({ [KEY]: JSON.stringify(o) })).load());
  assert.deepEqual(st.folders.map(f => [f.id, f.open]), [['f-1', true], ['f-2', true]]);
  assert.deepEqual(st.projects.map(p => p.id), ['p-one', 'p-two', 'p-three']);
  const t = st.projects[2];
  assert.deepEqual([t.folder, t.title, t.plan, t.sheet, t.result, t.runs], [null, 'Three', { answers: {}, sealed: null }, null, null, []]);
  assert.ok(Number.isFinite(t.at));
});

test('step 0: runs are checked one by one: a run without a time or a test is dropped, a wrong field is emptied, at most 1000 are kept', () => {
  const o = OLD();
  o.projects[0].runs = [RUN, null, { test: 'welch' }, { at: '2026-11-28T10:00:00.000Z' }, { at: '2026-11-28T10:00:00.000Z', test: 'welch', name: 5, alpha: '0.05', control: null, pairs: Infinity, p: 'small', shown: 7, dataSha: 5, planSha: 'x'.repeat(129), reason: {} }];
  const r = j(visit(storage({ [KEY]: JSON.stringify(o) })).load()).projects[0].runs;
  assert.deepEqual(r, [RUN, { at: '2026-11-28T10:00:00.000Z', test: 'welch', name: '', alpha: null, control: '', pairs: null, p: null, shown: '', dataSha: null, planSha: null, reason: '' }]);
  o.projects[0].runs = Array.from({ length: 1005 }, (_, i) => Object.assign({}, RUN, { reason: String(i) }));
  const many = visit(storage({ [KEY]: JSON.stringify(o) })).load().projects[0].runs;
  assert.deepEqual(j([many.length, many[0].reason, many[999].reason]), [1000, '5', '1004']);
});

test('step 0: when the storage cannot be written the projects last the visit and nothing is thrown', () => {
  const s = storage({ [KEY]: JSON.stringify(OLD()) }); s.full = true;
  const P = visit(s);
  assert.doesNotThrow(() => P.addProject('Not kept', null));
  assert.equal(P.load().projects.length, 3);
  assert.equal(visit(s).load().projects.length, 2);
});

/* Faults found in step 0, kept as tests. Both are how the store behaves before this job. */
/* fault 1 fixed in job sheet-size (29 Nov 2026): a sheet of more than 4 million characters used to be read as no sheet,
   without a word, and the next save wrote the project back without it. What was stored is kept as it was. */
test('sheet-size (a): a stored sheet of more than 4 million characters is kept on reading, and a save writes it back whole', () => {
  const o = OLD(), big = 'Diet,Mass (g)\r\n' + 'Leaf,1.5\r\n'.repeat(4e5 + 1);
  o.projects[0].sheet.csv = big;
  assert.ok(big.length > 4e6);
  for (const P of [visit(storage({ [KEY]: JSON.stringify(o) })), moving(storage({ [KEY]: JSON.stringify(o) }))]) assert.equal(P.load().projects[0].sheet.csv, big);
  const s = storage({ [KEY]: JSON.stringify(o) }), P = moving(s);
  P.load(); P.save();
  assert.equal(kept(s).projects[0].experiments[0].sheet.csv, big, 'written back whole');
});

/* (b) fixed in job sheet-size: a save that the storage refuses (full, private window) used to pass without a word */
test('sheet-size (b): a refused save says so once, keeps the stored copy, tries again on the next change and says when it holds again', () => {
  const said = [], s = storage({ [KEY]: JSON.stringify(OLD()) });
  const P = visit(s, { TallyApp: { say: (m, k) => said.push([m, k]) } });
  P.load(); s.full = true;
  const text = s.mem.get(KEY);
  assert.equal(P.save(), false, 'save tells its caller');
  P.addProject('Second change', null);
  assert.equal(said.length, 1, 'said once while it keeps failing');
  assert.equal(said[0][1], 'error');
  assert.match(said[0][0], /not stored on this computer/);
  assert.match(said[0][0], /Save the datasheet as CSV/, 'names the action that exists (fix round 1)');
  assert.match(said[0][0], /other changes last until Tally is closed/);
  assert.doesNotMatch(said[0][0], /project as a file/);
  assert.equal(s.mem.get(KEY), text, 'the stored copy is as it was');
  s.full = false;
  assert.equal(P.save(), true);
  assert.equal(said.length, 2); assert.equal(said[1][1], 'info');
  assert.match(said[1][0], /stored on this computer again/);
  assert.equal(kept(s).projects.length, 3, 'the next change wrote everything, the project added meanwhile too');
  s.full = true; P.save();
  assert.equal(said.length, 3, 'a new failure is said again');
});
/* fix round 1, reviewer A: a later message (or a click) can hide the error while saving still fails */
test('sheet-size (b): a failed save says it again when the message area no longer shows it', () => {
  const said = [], msg = { hidden: true, textContent: '' };
  const say = (m, k) => { said.push([m, k]); msg.hidden = false; msg.textContent = m; };
  const s = storage(), P = visit(s, { TallyApp: { say }, document: { getElementById: id => (id === 'msg' ? msg : null), documentElement: { style: { setProperty: () => {} } } }, Event: class {}, dispatchEvent: () => {} });
  P.load(); s.full = true;
  P.save(); P.save();
  assert.equal(said.length, 1, 'not repeated while it shows');
  say('The silkworm example: 24 larvae weighed on four days.', 'info');   /* another message takes its place */
  P.save();
  assert.equal(said.length, 3); assert.equal(said[2][1], 'error');
  msg.hidden = true;                                                       /* a click hides it */
  P.save();
  assert.equal(said.length, 4); assert.equal(said[3][1], 'error');
});
/* fix round 1, reviewer A: stored text that cannot be read used to be replaced by the example project on the next save */
test('sheet-size: stored text that cannot be read survives saves byte for byte, and the user is told', () => {
  for (const text of ['{"v":1,"folders":[', '{"v":1}', '[1,2,3]', 'null']) {
    const said = [], s = storage({ [KEY]: text }), P = moving(s, { TallyApp: { say: (m, k) => said.push([m, k]) } });
    P.load(); P.save(); P.addProject('New', null);
    assert.equal(s.mem.get(KEY), text, text + ': kept');
    assert.ok(said.length >= 1, text + ': told'); assert.equal(said[0][1], 'error');
    assert.match(said[0][0], /could not read the projects stored on this computer/);
    assert.match(said[0][0], /Save the datasheet as CSV/);
  }
  const empty = storage({ [KEY]: '' }), Q = visit(empty); Q.load(); Q.save();
  assert.notEqual(empty.mem.get(KEY), '', 'an empty value is nothing stored: the store begins');
});
test('sheet-size (b): without the page (no TallyApp) a refused save still throws nothing', () => {
  const s = storage(); s.full = true;
  const P = visit(s); P.load();
  assert.doesNotThrow(() => P.save());
});

/* ---------- step 1: the one-time move to a project with one experiment ---------- */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
/* a visit with the move switched on, before the first read */
const moving = (s, extra) => { const P = visit(s, extra); P._test.move(true); return P; };
const kept = s => JSON.parse(s.mem.get(KEY));

test('move: the old form in, the new form out: each stored project is a project with one experiment, under the same storage name', () => {
  const old = OLD(), s = storage({ [KEY]: JSON.stringify(old) });
  const st = j(moving(s).load()), now = kept(s);
  assert.deepEqual(Object.keys(now), ['v', 'folders', 'projects']);
  assert.equal(now.v, 2);
  assert.deepEqual(now.folders, old.folders);
  assert.deepEqual([...s.mem.keys()].sort(), [KEY, 'tally.projects.v1-backup'], 'no other name is used');
  now.projects.forEach((p, i) => {
    const o = old.projects[i];
    assert.deepEqual(Object.keys(p).sort(), ['at', 'experiments', 'folder', 'id', 'name']);
    assert.deepEqual([p.id, p.folder, p.name, p.at], [o.id, o.folder, o.name, o.at]);
    assert.equal(p.experiments.length, 1);
    const e = p.experiments[0];
    assert.match(e.id, UUID);
    assert.deepEqual(Object.keys(e).sort(), ['example', 'id', 'plan', 'result', 'runs', 'sheet', 'title']);
    assert.deepEqual([e.title, e.example, e.plan, e.sheet, e.result, e.runs], [o.title, o.example, o.plan, o.sheet, o.result, o.runs]);
  });
  assert.notEqual(now.projects[0].experiments[0].id, now.projects[1].experiments[0].id);
  /* the pages work on the same records as before, each now knowing its experiment */
  const B = visit(storage({ [KEY]: JSON.stringify(old) })); B._test.move(false);
  const before = j(B.load());
  assert.deepEqual(st.projects.map(p => { const o = Object.assign({}, p); delete o.experiment; return o; }), before.projects);
  assert.deepEqual(st.projects.map(p => p.experiment), now.projects.map(p => p.experiments[0].id));
});

test('move: run twice gives the same: the second visit writes nothing, and saves on later visits keep every experiment’s id', () => {
  const s = storage({ [KEY]: JSON.stringify(OLD()) });
  moving(s).load();
  const first = s.mem.get(KEY), writes = s.writes.length;
  assert.equal(writes, 2, 'the move is two writes: the backup, then the new form');
  const st = j(moving(s).load());
  assert.equal(s.mem.get(KEY), first);
  assert.equal(s.writes.length, writes, 'nothing is written when the stored value is already the new form');
  const P = moving(s); P.load(); P.save();
  assert.deepEqual(kept(s), JSON.parse(first), 'a save writes the same content');
  assert.deepEqual(j(moving(s).load()), st);
  /* also with the switch off: a stored new form is read and stays the new form */
  const Q = visit(s); const q = j(Q.load()); Q.save();
  assert.deepEqual(q, st);
  assert.deepEqual(kept(s), JSON.parse(first));
});

test('move: nothing is lost: fields this Tally does not know, entries that are not records and values of the wrong type all come through, and the move can be undone exactly', () => {
  const old = OLD();
  old.extra = { kept: [1, 2, { deep: true }] };
  old.folders.push(null, { id: 'f-x', colour: 'red' });
  old.projects[0].colour = '#009E73';                      /* a field no version of the pages reads */
  old.projects[0].sheet.csv = 'a,b\n' + '1.50,2\n'.repeat(1000);
  old.projects[0].sheet.meta = { labels: { unit: [0] }, marks: { 'r1c1': { kind: 'attn', text: 'check' } }, future: null };
  old.projects.push(null, 'text', 7, ['a'], { name: 'no id' }, { id: 'p-odd', name: 5, title: {}, plan: 'x', sheet: { csv: 5 }, runs: 'x', at: 'soon', folder: 9 }, {});
  const text = JSON.stringify(old), s = storage({ [KEY]: text });
  const P = moving(s); P.load();
  const now = kept(s);
  assert.equal(now.v, 2);
  assert.deepEqual(j(P._test.back(now)), old, 'undoing the move gives the old value, field for field');
  assert.equal(JSON.stringify(now).includes('"colour":"#009E73"'), true);
  assert.deepEqual(now.extra, old.extra);
  assert.deepEqual(now.projects.slice(2, 6), [null, 'text', 7, ['a']]);
  assert.deepEqual(now.projects[0].experiments[0].sheet, old.projects[0].sheet);
  /* the same holds for any stored value of the old form: the parts of one, taken apart and put together */
  const T = P._test; let n = 0; const id = () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;
  const values = [null, 0, -1.5, '', 'x', true, [], [null, { a: 1 }], {}, { v: 1 }, { id: 'p', name: 'n' }];
  for (const a of values) for (const b of values) {
    const o = { v: 1, folders: [a], projects: [{ id: 'p-1', folder: a, name: b, at: a, title: b, plan: a, sheet: b, result: a, runs: b, other: [a, b] }, b] };
    const m = T.toExperiments(j(o), id);
    assert.ok(m && m.v === 2);
    assert.deepEqual(j(T.back(m)), o);
  }
});

test('move: a broken stored value fails safely: it is left exactly as it was, nothing is written, and the page still starts', () => {
  const odd = OLD(); odd.projects[0].experiments = [{ id: 'x' }];   /* an old-form project that already has a field of that name */
  for (const bad of ['{not json', '', 'null', '[]', '"text"', '7', '{"v":1}', '{"v":1,"folders":{},"projects":[]}', '{"v":1,"folders":[],"projects":{}}', '{"v":0,"folders":[],"projects":[]}',
    '{"v":"1","folders":[],"projects":[]}', '{"v":2,"folders":[]}', '{"v":3,"folders":[],"projects":[{"id":"p","name":"from a newer Tally"}]}', JSON.stringify(odd), JSON.stringify(OLD()).slice(0, 200)]) {
    const s = storage({ [KEY]: bad }), P = moving(s);
    let st; assert.doesNotThrow(() => { st = P.load(); }, bad);
    assert.ok(Array.isArray(st.projects), 'the page starts' );
    /* polish (a), 3 Dec 2026: the right contents, not only an array. A whole old-form value that cannot be moved (odd) is shown as it was stored;
       anything else broken gives a fresh start, with nothing of the broken value shown. */
    const shown = v => JSON.parse(JSON.stringify([v.folders, v.projects.map(x => [x.id, x.folder, x.name, x.at, x.plan, x.sheet, x.result, x.runs])]));
    assert.deepEqual(shown(st), bad === JSON.stringify(odd) ? shown(odd) : [[], []], 'what the page shows: ' + bad.slice(0, 40)); /* Changed 2 Dec 2026 on Daniel's words (raw/2026-12-02-daniel-sure-not-done-before-trial-data-labelled-what-can-start-now-split-jobs-session_01UZiJVAZ31SkDs1S9pcysqa.txt; raw/2026-12-01-daniel-own-list-file-built-red-mark-on-dashboard-only-silkworm-useless-field-examples-guide-walks-done-*): a new user starts with no projects. */
    assert.equal(s.mem.get(KEY), bad, 'left untouched: ' + bad.slice(0, 40));
    assert.equal(s.writes.length, 0, 'nothing written: ' + bad.slice(0, 40));
  }
});

test('move: the old data stay until the new form is written: a storage that is full, or that does not hold the write, keeps the old value byte for byte', () => {
  const text = JSON.stringify(OLD());
  const full = storage({ [KEY]: text }); full.full = true;
  const st = j(moving(full).load());
  assert.equal(full.mem.get(KEY), text);
  assert.deepEqual(st.projects.map(p => p.id), ['p-one', 'p-two'], 'the work is still shown');
  full.full = false;
  moving(full).load();
  assert.equal(kept(full).v, 2, 'the move happens on the next visit that can write');
  assert.deepEqual(j(moving(full)._test.back(kept(full))), OLD());
  /* a storage that takes the write but keeps something else */
  const lossy = storage({ [KEY]: text }), set = lossy.setItem;
  lossy.setItem = function (k, v) { set.call(this, k, v === text ? v : String(v).slice(0, 50)); };
  const st2 = j(moving(lossy).load());
  assert.equal(lossy.mem.get(KEY), text, 'the old value is put back');
  assert.deepEqual(st2.projects.map(p => p.id), ['p-one', 'p-two']);
  /* no random numbers, no ids: no move */
  const none = storage({ [KEY]: text });
  assert.deepEqual(j(moving(none, { crypto: undefined }).load()).projects.map(p => p.id), ['p-one', 'p-two']);
  assert.equal(none.mem.get(KEY), text);
  assert.equal(none.writes.length, 0);
});

test('move: work stored by a newer Tally is never written over, also not by a later save (before this job the example project replaced it at the first save)', () => {
  const newer = '{"v":3,"folders":[],"projects":[{"id":"p","name":"from a newer Tally"}],"more":true}';
  for (const P of [visit, moving]) {
    const s = storage({ [KEY]: newer }), X = P(s);
    X.load(); X.addProject('Made here', null); X.addFolder('F'); X.save();
    assert.equal(s.mem.get(KEY), newer);
    assert.equal(X.load().projects.some(p => p.name === 'Made here'), true, 'the work lasts the visit');
  }
});

test('the new form on later visits: a project made on the page gets its experiment id at the first save and keeps it; further experiments in a project are kept untouched', () => {
  const s = storage({ [KEY]: JSON.stringify(OLD()) }), P = moving(s);
  P.load(); const p = P.addProject('Made here', null);
  const made = kept(s).projects.find(x => x.id === p.id);
  assert.deepEqual([made.name, made.experiments.length, UUID.test(made.experiments[0].id), made.experiments[0].title], ['Made here', 1, true, 'Made here']);
  const Q = moving(s); Q.load(); Q.save();
  assert.equal(kept(s).projects.find(x => x.id === p.id).experiments[0].id, made.experiments[0].id);
  /* a second experiment, as a later Tally will add it */
  const two = kept(s), second = { id: '11111111-2222-4333-8444-555555555555', title: 'Second experiment', plan: { answers: { measure: 'Length' }, sealed: null }, sheet: { csv: 'x\n1\n' }, result: null, runs: [], unknown: [1] };
  two.projects[0].experiments.push(second);
  s.mem.set(KEY, JSON.stringify(two));
  const R = moving(s), st = R.load();
  assert.equal(st.projects[0].title, 'Diets and mass', 'the pages show the first experiment');
  st.projects[0].title = 'Renamed'; R.save();
  assert.deepEqual(kept(s).projects[0].experiments.map(e => e.title), ['Renamed', 'Second experiment']);
  assert.deepEqual(kept(s).projects[0].experiments[1], second);
});

test('as shipped the move is on: an old-form value is moved at the first read, a save keeps the new form, and the work is the same', () => {
  const old = OLD(), s = storage({ [KEY]: JSON.stringify(old) }), P = visit(s);
  P.load();
  assert.equal(kept(s).v, 2);
  P.save();
  assert.equal(kept(s).v, 2);
  assert.equal(kept(s).projects[0].experiments[0].result.ok, true);
  assert.deepEqual(kept(s).projects[0].experiments[0].runs, old.projects[0].runs);
});

/* ---------- step 2: the list of runs as the lines of runs.jsonl (SPEC 1.6.13) ---------- */

const P0 = visit(storage());
const RUST = fs.readFileSync(path.join(here, '..', '..', 'shared', 'oscail-format', 'src', 'tally.rs'), 'utf8');
const FIELDS = ['at', 'test', 'name', 'alpha', 'control', 'pairs', 'p', 'shown', 'dataSha', 'planSha', 'reason'];

test('runs: the eleven fields and their order are those of the project-file library (shared/oscail-format tally.rs RUN_FIELDS)', () => {
  const m = /pub const RUN_FIELDS: \[&str; 11\] = \[([^\]]+)\];/.exec(RUST);
  assert.ok(m, 'RUN_FIELDS found in tally.rs');
  assert.deepEqual(m[1].split(',').map(x => x.trim().replace(/"/g, '')), FIELDS);
  assert.deepEqual(j(P0.RUN_FIELDS), FIELDS);
  /* the moment's form the library takes: exactly 20 characters, no thousandths */
  assert.match(RUST, /pub fn is_moment\(s: &str\) -> bool \{\s*let b = s\.as_bytes\(\);\s*if b\.len\(\) != 20 /);
});

test('runs: every field of a run, as text or count in the file’s form, on one line with one line feed and no other byte', () => {
  const r = P0.runsToJsonl([RUN]);
  assert.deepEqual(j([r.lines, r.left, r.emptied]), [1, [], []]);
  assert.equal(r.text, '{"at":"2026-11-28T09:15:02Z","test":"welchanova","name":"Welch’s one-way ANOVA","alpha":"0.05","control":"Leaf","pairs":3,"p":"0.0123456789","shown":"0.012","dataSha":"' + 'a'.repeat(64) + '","planSha":"' + 'b'.repeat(64) + '","reason":null}\n');
  const o = JSON.parse(r.text);
  assert.deepEqual(Object.keys(o), FIELDS, 'all eleven, in order');
  assert.deepEqual([typeof o.at, typeof o.test, typeof o.name, typeof o.alpha, typeof o.control, typeof o.pairs, typeof o.p, typeof o.shown, typeof o.dataSha, typeof o.planSha], ['string', 'string', 'string', 'string', 'string', 'number', 'string', 'string', 'string', 'string']);
  assert.equal(P0._test.isMoment(o.at), true);
  assert.equal(o.at.length, 20);
});

test('runs: a value that was not recorded is null, all eleven fields are still there, and nothing is invented', () => {
  const bare = { at: '2026-11-28T10:00:00.000Z', test: 'welch', name: '', alpha: null, control: '', pairs: null, p: null, shown: '', dataSha: null, planSha: null, reason: '' };
  for (const run of [bare, { at: bare.at, test: 'welch' }]) {
    const r = P0.runsToJsonl([run]);
    assert.equal(r.text, '{"at":"2026-11-28T10:00:00Z","test":"welch","name":null,"alpha":null,"control":null,"pairs":null,"p":null,"shown":null,"dataSha":null,"planSha":null,"reason":null}\n');
    assert.deepEqual(j(r.emptied), []);
  }
});

test('runs: the time loses its thousandths, cut and never rounded up; a time that is not a real moment leaves the run out, by name', () => {
  const line = at => { const x = P0.runLine({ at, test: 't' }); return x.line ? x.line.at : x.why; };
  assert.equal(line('2026-11-28T09:15:02.999Z'), '2026-11-28T09:15:02Z');
  assert.equal(line('2026-12-31T23:59:59.999Z'), '2026-12-31T23:59:59Z');
  assert.equal(line('2026-11-28T09:15:02Z'), '2026-11-28T09:15:02Z');
  assert.equal(line('2024-02-29T00:00:00.000Z'), '2024-02-29T00:00:00Z');
  for (const bad of ['2026-02-29T00:00:00.000Z', '2026-13-01T00:00:00Z', '2026-11-31T00:00:00Z', '2026-11-28T24:00:00Z', '2026-11-28T09:60:00Z', '2026-11-28T09:15:60Z', '2026-11-28T09:15:02+01:00', '2026-11-28T09:15:02',
    '2026-11-28 09:15:02Z', '2026-11-28', 'yesterday', '', null, 1764321302345, '２０２６-11-28T09:15:02Z', '2026-11-28T09:15:02.Z']) assert.equal(line(bad), 'at', String(bad));
  /* the same answers as tally.rs is_moment and is_day give (its rules: 20 ASCII characters, a real day, h < 24, m < 60, s < 60) */
  for (const [t, ok] of [['2026-11-28T09:15:02Z', true], ['2000-02-29T23:59:59Z', true], ['1900-02-29T00:00:00Z', false], ['2026-04-31T00:00:00Z', false], ['2026-00-10T00:00:00Z', false], ['2026-01-00T00:00:00Z', false],
    ['2026-11-28T09:15:02.345Z', false], ['2026-11-28t09:15:02Z', false], ['2026-11-28T09:15:02z', false], [' 2026-11-28T09:15:02Z', false]]) assert.equal(P0._test.isMoment(t), ok, t);
  const r = P0.runsToJsonl([RUN, Object.assign({}, RUN, { at: 'yesterday' }), Object.assign({}, RUN, { test: '' }), Object.assign({}, RUN, { test: 'x'.repeat(65) }), Object.assign({}, RUN, { test: 'bad\ud800' }), null, Object.assign({}, RUN, { test: 'x'.repeat(64) })]);
  assert.equal(r.lines, 2);
  assert.deepEqual(j(r.left), [{ index: 1, why: 'at' }, { index: 2, why: 'test' }, { index: 3, why: 'test' }, { index: 4, why: 'test' }, { index: 5, why: 'at' }]);
  assert.equal(r.text.split('\n').length, 3);
});

test('runs: alpha and p are text that reads back as exactly the same number; a count is a whole number from 0', () => {
  for (const v of [0.05, 0.01, 0.1 + 0.2, 1.2e-7, 5e-324, 1e-300, 0, 1, 0.049999999999999996, 2.2250738585072014e-308, 0.3333333333333333, 1e21]) {
    const o = P0.runLine({ at: RUN.at, test: 't', alpha: v, p: v }).line;
    assert.equal(typeof o.p, 'string');
    assert.equal(Number(o.p), v, o.p); assert.equal(Number(o.alpha), v);
    assert.match(o.p, /^-?\d+(\.\d+)?(e[+-]?\d+)?$/);
    assert.equal(j(P0.runsFromJsonl(JSON.stringify(o) + '\n')).runs[0].p, v);
  }
  assert.equal(P0.runLine({ at: RUN.at, test: 't', alpha: 0.05 }).line.alpha, '0.05');
  assert.equal(P0.runLine({ at: RUN.at, test: 't', p: 1.2e-7 }).line.p, '1.2e-7');
  const x = P0.runLine({ at: RUN.at, test: 't', alpha: '0.05', p: NaN, pairs: 2.5, name: 7, control: 'a\udc00', shown: {}, dataSha: 'A'.repeat(64), planSha: 'abc', reason: 'r'.repeat(501) });
  assert.deepEqual(j(x.emptied), ['name', 'alpha', 'control', 'pairs', 'p', 'shown', 'dataSha', 'planSha', 'reason'], 'a value that does not fit the form is null and named, never changed to fit');
  assert.deepEqual(j(FIELDS.slice(2).map(k => x.line[k])), new Array(9).fill(null));
  for (const [pairs, out] of [[0, 0], [3, 3], [-1, null], [1.5, null], [Infinity, null], ['3', null]]) assert.equal(P0.runLine({ at: RUN.at, test: 't', pairs }).line.pairs, out);
  assert.equal(P0.runLine({ at: RUN.at, test: 't', reason: 'é'.repeat(500) }).line.reason, 'é'.repeat(500), 'characters are counted, not bytes, as tally.rs does');
});

test('runs: round trip. The page’s runs to lines and back are the same runs, but for the thousandths of the time; lines to runs and back are the same bytes', () => {
  const runs = [RUN, Object.assign({}, RUN, { at: '2026-11-28T09:16:40.001Z', reason: 'One value was mistyped', control: '', pairs: null, planSha: null }),
    { at: '2026-11-29T00:00:00.000Z', test: 'mannwhitney', name: 'Mann-Whitney “U”, <b>&\n\ttab \\ 漢字 🧪', alpha: 0.01, control: '', pairs: 0, p: 1e-12, shown: '<0.001', dataSha: 'c'.repeat(64), planSha: null, reason: '' }];
  const out = P0.runsToJsonl(runs);
  assert.equal(out.lines, 3);
  const back = P0.runsFromJsonl(out.text);
  assert.equal(back.ok, true);
  assert.deepEqual(j(back.runs), runs.map(r => Object.assign({}, r, { at: r.at.replace(/\.\d+Z$/, 'Z') })));
  assert.equal(P0.runsToJsonl(back.runs).text, out.text, 'the same bytes again');
  /* and through the store's own cleaning: a run read from a file is kept by the page as it is */
  const o = OLD(); o.projects[0].runs = j(back.runs);
  assert.deepEqual(j(visit(storage({ [KEY]: JSON.stringify(o) })).load()).projects[0].runs, j(back.runs));
  assert.deepEqual(j(P0.runsToJsonl([])), { text: '', lines: 0, left: [], emptied: [] });
  assert.deepEqual(j(P0.runsFromJsonl('')), { ok: true, runs: [] });
  /* no line holds a raw line feed or carriage return, whatever the text */
  assert.equal(out.text.split('\n').length, 4);
  assert.ok(!out.text.includes('\r'));
});

test('runs: reading refuses what the library refuses, with the line and the field, and gives no runs at all', () => {
  const good = P0.runsToJsonl([RUN]).text, o = JSON.parse(good), line = c => JSON.stringify(Object.assign({}, o, c)) + '\n';
  const no = (text, n, why) => assert.deepEqual(j(P0.runsFromJsonl(text)), { ok: false, line: n, why }, JSON.stringify(text).slice(0, 80));
  no(good.slice(0, -1), 1, 'line-feed');
  no(good + good.slice(0, -1), 2, 'line-feed');
  no(good + '\n', 2, 'object');                      /* an empty line */
  no(' ' + good, 1, 'object'); no(good.slice(0, -1) + ' \n', 1, 'object'); no(good.slice(0, -1) + '\r\n', 1, 'object');
  no('[]\n', 1, 'object'); no('{"at":}\n', 1, 'json'); no(good + '{}\n', 2, 'at');
  for (const k of FIELDS) { const c = Object.assign({}, o); delete c[k]; no(good + JSON.stringify(c) + '\n', 2, k); }
  no(line({ at: '2026-11-28T09:15:02.345Z' }), 1, 'at'); no(line({ at: null }), 1, 'at'); no(line({ at: '2026-02-30T00:00:00Z' }), 1, 'at');
  no(line({ test: '' }), 1, 'test'); no(line({ test: null }), 1, 'test'); no(line({ test: 'x'.repeat(65) }), 1, 'test');
  for (const k of ['name', 'alpha', 'control', 'p', 'shown', 'reason']) no(line({ [k]: 5 }), 1, k);
  no(line({ pairs: '3' }), 1, 'pairs'); no(line({ pairs: 1.5 }), 1, 'pairs'); no(line({ pairs: -1 }), 1, 'pairs');
  no(line({ dataSha: 'abc' }), 1, 'dataSha'); no(line({ planSha: 'B'.repeat(64) }), 1, 'planSha'); no(line({ reason: 'r'.repeat(501) }), 1, 'reason');
  no(null, 0, 'text');
  /* a field the specification does not name is passed over; text that is not a number gives no number */
  const r = P0.runsFromJsonl(line({ later: { any: 1 }, alpha: 'five', p: '0.050' }));
  assert.equal(r.ok, true);
  assert.deepEqual(j([r.runs[0].alpha, r.runs[0].p, Object.keys(r.runs[0])]), [null, 0.05, FIELDS]);
});

/* ---------- fix round 1 (29 Nov 2026, two reviews) ---------- */

test('fix 1: a valid runs.jsonl read, saved and opened again keeps every run and every character: the store’s limits are the file’s (test 64, reason 500, long names)', () => {
  const line = c => JSON.stringify(Object.assign({ at: '2026-11-29T08:00:00Z', test: 't', name: null, alpha: '0.05', control: null, pairs: null, p: '0.5', shown: null, dataSha: 'a'.repeat(64), planSha: 'b'.repeat(64), reason: null }, c)) + '\n';
  const text = line({ test: 't'.repeat(41) }) + line({ test: 'u'.repeat(64), reason: 'r'.repeat(301), name: 'n'.repeat(400) }) + line({ reason: 'é'.repeat(500), control: 'c'.repeat(121), shown: 's'.repeat(41), name: 'n'.repeat(5000) });
  const read = P0.runsFromJsonl(text);
  assert.equal(read.ok, true);
  assert.equal(read.runs.length, 3);
  for (const on of [false, true]) {
    const s = storage({ [KEY]: JSON.stringify(OLD()) }), P = visit(s); P._test.move(on);
    P.load().projects[0].runs = j(read.runs); P.save();
    const Q = visit(s); Q._test.move(on);
    const back = j(Q.load().projects[0].runs);
    assert.deepEqual(back, j(read.runs), 'kept intact, move ' + (on ? 'on' : 'off'));
    assert.equal(P0.runsToJsonl(back).text, text, 'and the same bytes as lines again');
    Q.save();
    assert.deepEqual(j(visit(s).load().projects[0].runs), j(read.runs), 'also after a second save');
  }
  /* what the file would refuse is still dropped or emptied by the store */
  const o = OLD(); o.projects[0].runs = [Object.assign({}, RUN, { test: 'x'.repeat(65) }), Object.assign({}, RUN, { reason: 'r'.repeat(501), name: 'n'.repeat(1e5 + 1) })];
  const kept = j(visit(storage({ [KEY]: JSON.stringify(o) })).load().projects[0].runs);
  assert.deepEqual([kept.length, kept[0].reason, kept[0].name], [1, '', '']);
});

test('fix 2: with the move on, a save writes the new form only when the move succeeded (or nothing was stored): after a failed move the old form is written, never a new form made from the cleaned records', () => {
  const old = OLD(); old.projects[0].colour = '#009E73';   /* a field the cleaned records do not carry */
  const text = JSON.stringify(old);
  /* the move's write fails once (storage full at that moment), later writes work */
  const s = storage({ [KEY]: text }); s.full = true;
  const P = moving(s); P.load(); s.full = false;
  P.save();
  assert.equal(kept(s).v, 1, 'still the old form');
  assert.equal(kept(s).projects[0].result.ok, true);
  const again = moving(s); again.load();
  assert.equal(kept(s).v, 2, 'the move itself happens on the next visit, from the stored value');
  /* no ids could be made at the read: the same */
  const none = storage({ [KEY]: text }), N = moving(none, { crypto: undefined });
  N.load(); N.save();
  assert.equal(kept(none).v, 1);
  /* a stored value the move refused (it would not undo exactly) */
  const odd = OLD(); odd.projects[0].experiments = [{ id: 'x' }];
  const so = storage({ [KEY]: JSON.stringify(odd) }), O = moving(so); O.load(); O.save();
  assert.equal(kept(so).v, 1);
  /* nothing stored: a new store starts in the new form; with the move off it starts in the old one */
  const fresh = storage(), F = moving(fresh); F.load(); F.save();
  assert.equal(kept(fresh).v, 2);
  const off = storage(), G = visit(off); G._test.move(false); G.load(); G.save();
  assert.equal(kept(off).v, 1);
});

test('fix 3: when no id can be made for a new experiment, the new form is not written at all: no experiment is ever stored with an empty id', () => {
  const s = storage({ [KEY]: JSON.stringify(OLD()) });
  moving(s).load();
  const first = s.mem.get(KEY);
  const P = moving(s, { crypto: undefined }); P.load();
  P.addProject('Made without random numbers', null);
  assert.equal(s.mem.get(KEY), first, 'the stored value is as it was');
  assert.equal(P.load().projects.some(p => p.name === 'Made without random numbers'), true, 'the project lasts the visit');
  assert.equal(P._test.nested({ folders: [], projects: [{ id: 'p', name: 'n' }] }), null);
  /* a save that needs no new id still works without random numbers */
  const Q = moving(s, { crypto: undefined }); Q.load().projects[0].title = 'Renamed'; Q.save();
  assert.equal(kept(s).projects[0].experiments[0].title, 'Renamed');
  for (const p of kept(s).projects) for (const e of p.experiments) assert.match(e.id, UUID);
});

/* ---------- fix round 2 (29 Nov 2026, the fix-diff review) ---------- */

test('fix round 2: a runs.jsonl the page’s store cannot keep whole is refused in plain terms, never read in part: more than 1,000 runs, or a name, control or shown text over 100,000 characters', () => {
  const line = c => JSON.stringify(Object.assign({ at: '2026-11-29T08:00:00Z', test: 't', name: null, alpha: '0.05', control: null, pairs: null, p: '0.5', shown: null, dataSha: null, planSha: null, reason: null }, c)) + '\n';
  const lines = n => Array.from({ length: n }, (_, i) => line({ reason: String(i) })).join('');
  /* the most the store keeps is read whole and comes back whole after a save */
  const most = P0.runsFromJsonl(lines(1000));
  assert.deepEqual([most.ok, most.runs.length], [true, 1000]);
  const s = storage({ [KEY]: JSON.stringify(OLD()) }), P = visit(s);
  P.load().projects[0].runs = j(most.runs); P.save();
  assert.equal(P0.runsToJsonl(j(visit(s).load().projects[0].runs)).text, lines(1000), 'the same bytes: the file would still begin as it did');
  /* one more run than the store keeps */
  assert.deepEqual(j(P0.runsFromJsonl(lines(1001))), { ok: false, line: 1001, why: 'too-many-runs' });
  assert.deepEqual(j(P0.runsFromJsonl(lines(1001) + line({ name: 'n'.repeat(100001) }))), { ok: false, line: 1001, why: 'too-many-runs' });
  /* a text longer than the store keeps */
  for (const k of ['name', 'control', 'shown']) {
    assert.deepEqual(j(P0.runsFromJsonl(line({}) + line({ [k]: 'x'.repeat(100001) }))), { ok: false, line: 2, why: k + '-too-long' });
    const fits = P0.runsFromJsonl(line({ [k]: 'é'.repeat(100000) }));
    assert.equal(fits.ok, true, k);
    const o = OLD(); o.projects[0].runs = j(fits.runs);
    assert.equal(j(visit(storage({ [KEY]: JSON.stringify(o) })).load()).projects[0].runs[0][k], 'é'.repeat(100000), 'what is read is kept by the store');
  }
  /* writing is in step: such a text is never written, it is null and named */
  const w = P0.runLine({ at: RUN.at, test: 't', name: 'x'.repeat(100001), control: 'x'.repeat(100000) });
  assert.deepEqual(j([w.line.name, w.line.control.length, w.emptied]), [null, 100000, ['name']]);
  assert.equal(P0.RUNS_MOST, 1000);
});

/* ---------- move-on fix round 1: a copy of the old text, set once, before the move ---------- */
const BACKUP = 'tally.projects.v1-backup';

test('backup: the old text is copied byte for byte to tally.projects.v1-backup before the move, and the move happens', () => {
  const text = JSON.stringify(OLD()), s = storage({ [KEY]: text });
  moving(s).load();
  assert.equal(s.mem.get(BACKUP), text);
  assert.equal(kept(s).v, 2);
});

test('backup: when the copy cannot be written (storage full) nothing moves and the old text stays exactly; a later visit moves', () => {
  const text = JSON.stringify(OLD()), s = storage({ [KEY]: text }); s.full = true;
  const P = moving(s); const st = P.load();
  assert.equal(s.mem.get(KEY), text);
  assert.equal(s.mem.has(BACKUP), false);
  assert.equal(st.projects.length, 2, 'the work is still read');
  s.full = false;
  moving(s).load();
  assert.equal(kept(s).v, 2);
  assert.equal(s.mem.get(BACKUP), text);
});

test('backup: never written again: a second visit, and a save, leave it as it was', () => {
  const text = JSON.stringify(OLD()), s = storage({ [KEY]: text });
  const P = moving(s); P.load(); P.save();
  const n = s.writes.filter(k => k === BACKUP).length;
  const Q = moving(s); Q.load(); Q.save();
  assert.equal(s.mem.get(BACKUP), text);
  assert.equal(s.writes.filter(k => k === BACKUP).length, n);
  assert.equal(n, 1);
});

test('backup: a stale copy (the move failed, form 1 was saved again) is replaced by the newest form 1 text, then the move completes', () => {
  const text = JSON.stringify(OLD()), s = storage({ [KEY]: text }), real = s.setItem.bind(s);
  s.setItem = (k, v) => { if (k === KEY && s.blockMove) throw new Error('QuotaExceededError'); real(k, v); };
  s.blockMove = true;
  moving(s).load();
  assert.equal(s.mem.get(BACKUP), text, 'the first attempt wrote the backup');
  assert.equal(s.mem.get(KEY), text, 'the failed move left form 1');
  const o = OLD(); o.projects[0].name = 'Saved again'; const newer = JSON.stringify(o);
  s.mem.set(KEY, newer); s.blockMove = false;
  moving(s).load();
  assert.equal(kept(s).v, 2, 'the move completed');
  assert.equal(s.mem.get(BACKUP), newer, 'the backup is the newest form 1 text');
  const n = s.writes.filter(k => k === BACKUP).length;
  moving(s).load();
  assert.equal(s.writes.filter(k => k === BACKUP).length, n, 'after the move it is never written again');
});

/* ---------- job old-experiments (3 Dec 2026): a save keeps everything the stored value held that no page shows ---------- */

/* stored values of every form found in these tests, with fields and entries no page reads */
const E2 = '11111111-2222-4333-8444-555555555555', E3 = '66666666-7777-4888-9999-000000000000';
const ODD = () => { const o = OLD(); o.projects[0].experiments = [{ id: 'x' }]; return o; };          /* polish step 2: an old-form project that already has the field */
const ODD2 = () => { const o = OLD(); o.projects[1].experiments = [{ id: 'a' }, { id: 'b', title: 'B' }]; return o; };
const RICH1 = () => { const o = OLD(); o.extra = { kept: [1, { deep: true }] }; o.folders[0].colour = 'red'; o.projects[0].colour = '#009E73'; o.projects[1].future = { n: 1 }; return o; };
const FORM2 = () => ({ v: 2, extra: 'top', folders: [{ id: 'f-1', name: 'Diet studies', open: false, colour: 'red' }], projects: [
  { id: 'p-one', folder: 'f-1', name: 'Mouse diets', at: 1764321300000, pinned: true,
    experiments: [Object.assign({ id: E2, colour: '#009E73', dataNotIncluded: true }, (({ id, folder, name, at, ...r }) => r)(OLD().projects[0])),
      { id: E3, title: 'Second', plan: { answers: {}, sealed: null }, sheet: null, result: null, runs: [], unknown: [1] }] },
  { id: 'p-two', folder: null, name: 'Empty', at: 1764321400000, experiments: [{ id: '22222222-2222-4222-8222-222222222222', title: 'Empty', example: 'silkdiets', plan: { answers: {}, sealed: null }, sheet: null, result: null, runs: [] }] }] });
const DAMAGED = () => { const o = OLD(); o.folders.push(null, { id: 'f-x', colour: 'red' }); o.projects.push(null, 'text', 7, ['a'], { name: 'no id' }, { id: 'p-odd', name: 5 }, {}); return o; };

test('old-experiments: an old-form project that already has an experiments field keeps it unchanged through a load and a save (fails before this job)', () => {
  for (const P of [visit, moving]) for (const make of [ODD, ODD2]) {
    const s = storage({ [KEY]: JSON.stringify(make()) }), X = P(s);
    X.load(); X.save();
    const got = kept(s), want = make();
    for (const i of [0, 1]) assert.deepEqual(got.projects[i].experiments, want.projects[i].experiments, 'experiments kept: project ' + i);
    assert.deepEqual(got, want, 'the stored value is as it was');
  }
});

test('old-experiments: load then save without edits gives back the same stored value, for every stored form', () => {
  /* form 1 that moves: compared with the moved value, which is what the load leaves stored */
  for (const make of [OLD, RICH1]) {
    const s = storage({ [KEY]: JSON.stringify(make()) }), X = moving(s);
    X.load(); const moved = kept(s); assert.equal(moved.v, 2);
    X.save(); assert.deepEqual(kept(s), moved, 'form 1 moved, then saved');
    const Y = moving(s); Y.load(); Y.save(); assert.deepEqual(kept(s), moved, 'a later visit');
    assert.deepEqual(j(Y._test.back(kept(s))), make(), 'and the move still undoes to the old value');
  }
  /* form 1 with the move off, the unmovable forms, and form 2: compared with what was stored */
  for (const [P, make, off] of [[visit, OLD, true], [visit, RICH1, true], [moving, ODD, false], [moving, ODD2, false], [moving, FORM2, false], [visit, FORM2, false]]) {
    const s = storage({ [KEY]: JSON.stringify(make()) }), X = P(s);
    if (off) X._test.move(false);
    X.load(); X.save();
    assert.deepEqual(kept(s), make(), 'round trip: ' + make.name);
  }
});

test('old-experiments: entries the page cannot show (damaged folders and projects) are kept by a save, after the page’s own', () => {
  for (const P of [visit, moving]) {
    const s = storage({ [KEY]: JSON.stringify(DAMAGED()) }), X = P(s);
    const st = X.load(); assert.deepEqual(j(st.projects.map(p => p.id)), ['p-one', 'p-two'], 'only whole projects are shown');
    const want = s.writes.length ? kept(s) : DAMAGED();   /* with the move on: the moved value the load left stored */
    X.save();
    const got = kept(s);
    assert.deepEqual(got.folders.slice(1), want.folders.slice(1));
    assert.deepEqual(got.projects.slice(2), want.projects.slice(2));
    X.save(); assert.deepEqual(kept(s).projects.slice(2), want.projects.slice(2), 'never doubled');
  }
});

test('old-experiments: edits still win: a deleted project or folder stays deleted, a removed figure record stays removed, a changed field is saved, unknown fields stay', () => {
  for (const P of [visit, moving]) for (const make of [RICH1, FORM2]) {
    const raw = make();
    if (make === RICH1) raw.projects[0].figures = { layout: 'group' }; else raw.projects[0].experiments[0].figures = { layout: 'group' };
    const s = storage({ [KEY]: JSON.stringify(raw) }), X = P(s), st = X.load();
    const one = st.projects[0];
    assert.deepEqual(j(one.figures), { layout: 'group' });
    delete one.figures; one.title = 'Renamed';
    st.projects = st.projects.filter(p => p.id !== 'p-two'); X.save();
    X.removeFolder('f-1');
    const got = kept(s), p = got.projects;
    assert.deepEqual(p.map(x => x.id), ['p-one']);
    assert.deepEqual(got.folders, []);
    const rec = got.v === 2 ? p[0].experiments[0] : p[0];
    assert.equal(rec.title, 'Renamed');
    assert.equal('figures' in rec, false, 'the removed figure record is not brought back');
    assert.equal(p[0].folder, null);
    assert.equal(JSON.stringify(got).includes('#009E73'), true, 'the unknown field stays');
    assert.equal(JSON.stringify(got).includes('"kept"') || make === FORM2, true, 'the unknown top-level field stays');
  }
});

test('old-experiments: a project opened from a file made without its data keeps that mark in the new form', () => {
  const s = storage({ [KEY]: JSON.stringify(FORM2()) }), X = visit(s); X.load(); X.save();
  assert.equal(kept(s).projects[0].experiments[0].dataNotIncluded, true);
  assert.equal(visit(s).load().projects[0].dataNotIncluded, true);
});
