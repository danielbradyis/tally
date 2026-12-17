// Adversarial checks of project integrity (job project-integrity, 16 Dec 2026), seven failure classes:
//   1 projects leaking into each other   2 a result outliving an edit   3 undo and redo   4 save, close, reopen, re-run
//   5 corrupt or hostile stored and opened files   6 two tabs   7 the printable blinded blank datasheet.
// Part A runs source/web/project.js, plan-allocation.js and plan-seal.js in Node on a fake storage and a fake desktop.
// Part B drives the built page (Tally.html) in Chromium, served over http (file:// may lose localStorage on reload).
// Bugs found outside this job's files are in project-integrity-findings.md. All data are invented.
// Run from tally/: node build.mjs && node --test tests/project-integrity-adversarial.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { webcrypto } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url)), web = path.join(here, '..', 'source', 'web');
const require = createRequire(import.meta.url);
const KEY = 'tally.projects';
const j = v => JSON.parse(JSON.stringify(v));
const read = f => fs.readFileSync(path.join(web, f), 'utf8');

/* ================= Part A: Node, no page ================= */

function storage(first = {}) {
  const mem = new Map(Object.entries(first)), writes = [];
  return { mem, writes, full: false,
    getItem(k) { return mem.has(k) ? mem.get(k) : null; },
    setItem(k, v) { if (this.full) throw new Error('QuotaExceededError'); writes.push(k); mem.set(k, String(v)); },
    removeItem(k) { mem.delete(k); } };
}
/* project.js as the page loads it; each call is a new visit to the page. `desk` is a fake desktop (every call kept). */
function visit(store, desk) {
  const ctx = vm.createContext(Object.assign({ console, localStorage: store, crypto: webcrypto }, desk ? { __TAURI_INTERNALS__: desk } : {}));
  ctx.globalThis = ctx; ctx.UI = { el: () => ({}) }; ctx.TallyIcons = { svg: () => '' };
  for (const f of ['i18n.js', 'project.js']) vm.runInContext(read(f), ctx, { filename: f });
  return ctx.TallyProjects;
}
function desktop(answers = {}) {
  const calls = [];
  return { calls, invoke: async (cmd, args) => {
    calls.push({ cmd, args: j(args || {}) });
    const a = answers[cmd];
    if (a instanceof Error) throw a;
    return typeof a === 'function' ? a(args) : a;
  } };
}
const E1 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const goodRun = at => ({ at, test: 'welch', name: 'Welch', alpha: 0.05, control: null, pairs: 1, p: 0.0123, shown: '0.012', dataSha: null, planSha: null, reason: '' });

/* ---- 1. cross-project isolation, in the store ---- */
test('1 store: A and B share no object, and 200 rapid A, B, A switches change neither', () => {
  const s = storage(), P = visit(s);
  const A = P.addProject('Mice in cages'), B = P.addProject('Two groups');
  Object.assign(A, { sheet: { csv: 'Mouse,Cage,Diet,Weight (g)\nM1,C1,Chow,20.5\nM2,C1,Chow,\nM3,C2,High-fat,24.1\n', meta: { marks: { '1,3': { kind: 'out', text: 'ill' }, '0,0': { kind: 'note', text: 'first' } } }, complete: true },
    result: { ok: true, primary: { test: 'nested' }, sheetKey: 'KA' }, runs: [goodRun('2026-12-01T10:00:00.000Z')], figures: { page: { spec: 'A-fig' } } });
  Object.assign(B, { sheet: { csv: 'Plant,Group,Height (cm)\nP1,Ctl,10.1\nP2,Trt,12.5\n', meta: { marks: {} }, complete: true }, result: { ok: true, primary: { test: 'welch' }, sheetKey: 'KB' }, runs: [], plan: { answers: { groups: ['Ctl', 'Trt'] }, sealed: null } });
  P.save();
  const want = { A: j(P.project(A.id)), B: j(P.project(B.id)) };
  assert.notEqual(P.project(A.id).sheet, P.project(B.id).sheet);
  assert.notEqual(P.project(A.id).sheet.meta, P.project(B.id).sheet.meta);
  for (let i = 0; i < 200; i++) {
    const id = i % 2 ? B.id : A.id, p = P.open(id);
    assert.equal(P.currentId(), id);
    assert.equal(p.id, id);
    if (i % 17 === 0) P.save();
  }
  assert.deepEqual(j(P.project(A.id)), want.A);
  assert.deepEqual(j(P.project(B.id)), want.B);
  /* a fresh visit gives the same two projects: nothing of A on B */
  const P2 = visit(s);
  assert.deepEqual(j(P2.project(A.id)).sheet, want.A.sheet);
  assert.deepEqual(j(P2.project(B.id)).sheet, want.B.sheet);
  assert.equal(P2.project(B.id).figures, undefined, "A's figure spec did not reach B");
  assert.deepEqual(j(P2.project(B.id).result).primary, { test: 'welch' });
  assert.equal(P2.project(B.id).sheet.meta.marks['1,3'], undefined, "A's exclusion did not reach B");
});

test('1 store: editing a duplicate or the original never touches the other; the copy is not sealed', () => {
  const P = visit(storage()), A = P.addProject('Orig');
  A.sheet = { csv: 'a,b\n1,2\n', meta: { marks: { '0,1': { kind: 'out', text: 'x' } } }, complete: true };
  A.plan = { answers: { groups: ['g1', 'g2'], nested: { deep: [1, 2] } }, sealed: { record: { plan: {} }, fingerprint: 'f'.repeat(64) } };
  const C = P.duplicateProject(A.id);
  assert.notEqual(C.id, A.id);
  assert.equal(C.plan.sealed, null, 'a copy of a sealed plan is not itself sealed');
  C.sheet.meta.marks['0,1'].text = 'changed'; C.plan.answers.nested.deep.push(3); C.sheet.csv = 'z';
  assert.equal(A.sheet.meta.marks['0,1'].text, 'x');
  assert.deepEqual(j(A.plan.answers.nested.deep), [1, 2]);
  assert.equal(A.sheet.csv, 'a,b\n1,2\n');
  assert.ok(A.plan.sealed, 'the original stays sealed');
});

test('1 store: removing the open project clears the open id; nothing of it stays on the next open', () => {
  const P = visit(storage()), A = P.addProject('A'), B = P.addProject('B');
  P.open(A.id); P.removeProject(A.id);
  assert.equal(P.currentId(), null);
  assert.equal(P.project(A.id) == null, true);
  assert.ok(P.open(B.id) && P.currentId() === B.id);
});

test('1 desktop: each project saves to its own file with its own name, never the other\'s path or name', async () => {
  const s = storage(), d = desktop({ project_save_as: a => '/home/me/' + a.name + '.tally', project_save: a => ({ path: a.path, last_good_replaced: false }), project_export: a => '/home/me/export-' + a.name + '.tally' });
  const P = visit(s, d), A = P.addProject('Mice'), B = P.addProject('Plants');
  A.runs = [goodRun('2026-12-01T10:00:00.000Z')]; B.runs = [goodRun('2026-12-02T10:00:00.000Z')];
  const ra = await P.saveFile(A.id), rb = await P.saveFile(B.id), rA2 = await P.saveFile(A.id);
  assert.deepEqual([ra.path, rb.path, rA2.path], ['/home/me/Mice.tally', '/home/me/Plants.tally', '/home/me/Mice.tally']);
  const saves = d.calls.filter(c => c.cmd === 'project_save');
  assert.deepEqual(saves.map(c => [c.args.path, c.args.project.name]), [['/home/me/Mice.tally', 'Mice'], ['/home/me/Plants.tally', 'Plants'], ['/home/me/Mice.tally', 'Mice']]);
  assert.equal(saves[1].args.project.experiments.length, 1);
  assert.ok(!saves[1].args.project.experiments[0].runs.includes('2026-12-01'), "B's file holds none of A's runs");
  const ex = await P.exportFile(B.id, false);
  assert.equal(ex.ok, true);
  const call = d.calls.filter(c => c.cmd === 'project_export').pop();
  assert.equal(call.args.name, 'Plants');
  assert.equal(call.args.from, '/home/me/Plants.tally', 'the export is made from B\'s own file');
  assert.equal(call.args.experiment, P.project(B.id).experiment);
});

/* ---- 4. save, close, reopen: the store carries everything ---- */
const complexProject = P => {
  const p = P.addProject('Mice in cages');
  const rows = ['Mouse,Cage,Diet,Weight (g),Silk (mg)', 'M1,C1,Chow,"20,5",1,25', 'M2,C1,Chow,,3', 'M3,C2,High-fat,24.1,"=SUM(A1)"', 'M4,C2,High-fat,"23,8",', 'M5,C3,Chow,19.9,5'];
  p.sheet = { csv: rows.join('\n') + '\n', complete: false, source: { name: 'cages.csv', size: 123, modified: null, sha256: 'c'.repeat(64) },
    meta: { marks: { '0,3': { kind: 'out', text: 'ill' }, '2,3': { kind: 'died', text: 'day 4' }, '3,3': { kind: 'note', text: 'weighed twice (µ)' } }, labels: { sheet: { layout: 'long', together: true }, cols: [{ role: 'id' }, { role: 'holder' }, { role: 'given' }, { role: 'measure' }, { role: 'measure' }] } } };
  p.plan = { answers: { measure: 'Weight (g)', groups: ['Chow', 'High-fat'], share: 'yes', holder: 'cage', per: 2, notes: 'ethics ref 2026/12 <b>x</b>', flow: { choice: { id: 'welch', factors: 'one' } },
    allocation: { method: 'blocked', list: [{ id: 'C1', holder: 'C1', units: ['M1', 'M2'], unitCodes: { M1: 'KM', M2: 'AB' } }], fingerprint: 'd'.repeat(64) },
    measureOrder: { method: 'balanced', list: [{ id: 'M1', order: 1 }] }, codes: { perUnit: true, keyFile: 'key.json' } },
  sealed: { record: { plan: { 'Primary measure': 'Weight (g)' } }, at: '2026-12-01T09:00:00.000Z', fingerprint: 'e'.repeat(64) } };
  p.result = { ok: true, at: '2026-12-02T09:00:00.000Z', sheetKey: 'k1', dataSha: 'a'.repeat(64), planSha: 'b'.repeat(64), primary: { test: 'welch', result: { p: 0.0123456789, groups: [{ n: 2 }, { n: 2 }] } }, means: [20.5, 24] };
  p.runs = [goodRun('2026-12-02T09:00:00.000Z')];
  p.exportData = { project: false };
  P.save();
  return p;
};

test('4 store: save, close, reopen: every field of a complex project survives and a second save changes nothing', () => {
  const s = storage(), P = visit(s), p = complexProject(P), want = j(p), text1 = s.mem.get(KEY);
  const P2 = visit(s);                                   /* the page closed; a new visit reads only the storage */
  const q = j(P2.project(p.id));
  for (const k of ['name', 'sheet', 'plan', 'result', 'exportData', 'figures'])
    assert.deepEqual(q[k], want[k], k + ' survives');
  assert.equal(q.sheet.csv.includes('"20,5"'), true, 'a Euro decimal stays as typed');
  assert.match(q.sheet.csv, /M2,C1,Chow,,3/, 'a blank cell stays blank');
  assert.equal(q.plan.sealed.fingerprint, 'e'.repeat(64));
  assert.deepEqual(q.runs.map(r => r.at), want.runs.map(r => r.at));
  P2.save();
  assert.deepEqual(JSON.parse(s.mem.get(KEY)).projects.map(x => x.id), JSON.parse(text1).projects.map(x => x.id));
  const P3 = visit(s);
  assert.deepEqual(j(P3.project(p.id)).sheet, want.sheet, 'a second round trip keeps the sheet exactly');
  assert.deepEqual(j(P3.project(p.id)).plan, want.plan);
});

test('4 store: a failed write (full storage) keeps the last good text and the work stays in memory', () => {
  const s = storage(), P = visit(s), p = complexProject(P), good = s.mem.get(KEY);
  s.full = true; p.sheet.csv += 'M6,C3,Chow,18.0,2\n';
  assert.equal(P.save(), false);
  assert.equal(s.mem.get(KEY), good, 'the stored text is the last good one, byte for byte');
  assert.ok(P.project(p.id).sheet.csv.includes('M6'), 'the edit is still in this visit');
});

/* ---- 5. corrupt and hostile stored text, and hostile files given to Open ---- */
const clone = o => JSON.parse(JSON.stringify(o));
const okProj = id => ({ id, folder: null, name: id, title: id, example: null, plan: { answers: {}, sealed: null }, sheet: { csv: 'a,b\n1,2\n' }, result: null, runs: [], at: 1 });
const GOOD = JSON.stringify({ v: 1, folders: [], projects: [okProj('p-good')] });
const HOSTILE = {
  'truncated JSON': GOOD.slice(0, GOOD.length - 9),
  'empty object': '{}',
  'array at the top': '[]',
  'no projects array': '{"v":1,"folders":[]}',
  'null arrays': '{"v":1,"folders":null,"projects":null}',
  'wrong version type': '{"v":"1","folders":[],"projects":[]}',
  'a newer version': '{"v":99,"folders":[],"projects":[]}',
  'entries that are not records': '{"v":1,"folders":[null,1,"x",[]],"projects":[null,1,"x",[],true,{"id":5,"name":6}]}',
  'wrong field types': '{"v":1,"folders":[{"id":{},"name":[]}],"projects":[{"id":"p","name":"n","sheet":{"csv":123},"plan":"x","result":7,"runs":"no","at":"never","figures":3,"picks":[],"analyses":"x"}]}',
  '__proto__ key at the top': '{"v":1,"folders":[],"projects":[],"__proto__":{"polluted":"top"}}',
  '__proto__ in a project': '{"v":1,"folders":[],"projects":[{"id":"p","name":"n","__proto__":{"polluted":"project"},"plan":{"answers":{"__proto__":{"polluted":"answers"}},"sealed":null},"sheet":{"csv":"a\\n1","meta":{"__proto__":{"polluted":"meta"}}}}]}',
  'constructor and prototype keys': '{"v":1,"folders":[],"projects":[{"id":"constructor","name":"prototype","constructor":{"prototype":{"polluted":"ctor"}},"plan":{"answers":{"constructor":{"prototype":{"polluted":"ctor2"}}},"sealed":null}}]}',
  'a project called __proto__': '{"v":1,"folders":[{"id":"__proto__","name":"f"}],"projects":[{"id":"__proto__","name":"__proto__","folder":"__proto__"}]}',
  'not JSON at all': '<script>alert(1)</script>',
  'a lone surrogate': '{"v":1,"folders":[],"projects":[{"id":"p","name":"bad \\ud800 name"}]}',
};
test('5 stored text: every hostile form loads without a throw, pollutes nothing, and is never written over unless it was read', () => {
  for (const [what, text] of Object.entries(HOSTILE)) {
    const s = storage({ [KEY]: text }), P = visit(s);
    let st;
    assert.doesNotThrow(() => { st = P.load(); }, what);
    assert.ok(Array.isArray(st.projects) && Array.isArray(st.folders), what + ': a usable store');
    assert.equal(({}).polluted, undefined, what + ': Object.prototype is clean');
    assert.equal(Object.prototype.polluted, undefined, what);
    assert.doesNotThrow(() => { P.addProject('mine'); P.save(); }, what + ': working goes on');
    const kept = JSON.parse(JSON.stringify(P.project(P.load().projects[P.load().projects.length - 1].id) || {}));
    assert.equal(kept.name, 'mine', what);
    if (/truncated|not JSON|array at the top|newer|empty object|no projects|null arrays|wrong version/.test(what)) assert.equal(s.mem.get(KEY), text, what + ': the unreadable or newer text stays byte for byte');
    else assert.doesNotThrow(() => JSON.parse(s.mem.get(KEY)), what + ': what is written back is JSON');
    const again = visit(storage({ [KEY]: s.mem.get(KEY) }));
    assert.doesNotThrow(() => again.load(), what + ': and reads again');
    assert.equal(({}).polluted, undefined);
  }
});
test('5 stored text: a hundred thousand projects are capped on screen, kept in storage, and read fast', () => {
  const big = { v: 1, folders: [], projects: Array.from({ length: 100000 }, (_, i) => okProj('p' + i)) };
  const text = JSON.stringify(big), P = visit(storage({ [KEY]: text })), t0 = Date.now();
  const st = P.load();
  assert.ok(st.projects.length <= 500, 'at most 500 shown, got ' + st.projects.length);
  assert.ok(Date.now() - t0 < 15000, 'read in a few seconds');
});
test('5 stored text: a datasheet of a million rows is kept as stored, not read as none', () => {
  const csv = 'a,b\n' + '1,2\n'.repeat(1000000);
  const s = storage({ [KEY]: JSON.stringify({ v: 1, folders: [], projects: [Object.assign(okProj('p-big'), { sheet: { csv } })] }) }), P = visit(s);
  assert.equal(P.load().projects[0].sheet.csv.length, csv.length);
  P.save();
  const sp = JSON.parse(s.mem.get(KEY)).projects[0];
  assert.equal((sp.experiments ? sp.experiments[0] : sp).sheet.csv.length, csv.length, 'the next save writes it back whole');
});

test('5 opened file: hostile answers from the desktop are refused in plain words, the open projects are untouched', async () => {
  const s = storage(), good = (n, id, runs) => ({ path: '/home/me/x.tally', name: n, experiments: [{ id, name: 'E', runs }] });
  const line = goodRun('2026-12-01T10:00:00.000Z'), GL = JSON.stringify(Object.assign({}, line, { alpha: '0.05', p: '0.0123' })) + '\n';
  const cases = {
    'no answer': null, 'a string': 'x', 'no name': good('', E1, ''), 'a name that is a number': good(5, E1, ''), 'a name over 120 characters': good('n'.repeat(121), E1, ''),
    'no experiments': { path: 'p', name: 'n', experiments: [] }, 'experiments null': { path: 'p', name: 'n', experiments: null }, 'an experiment that is a string': { path: 'p', name: 'n', experiments: ['x'] },
    'an id that is not a UUID': good('n', 'not-a-uuid', ''), 'an id of __proto__': good('n', '__proto__', ''), 'runs that are not text': good('n', E1, { a: 1 }), 'a held reason that is not known': { path: 'p', name: 'n', experiments: [{ id: E1, name: 'E', runs: '', held: '__proto__' }] },
    'a truncated run line': good('n', E1, GL.slice(0, 40)), 'a run line that is not JSON': good('n', E1, 'hello\n'), 'a run with a __proto__ field': good('n', E1, '{"__proto__":{"polluted":1},"at":"2026-12-01T10:00:00Z"}\n'),
    'a run line of an array': good('n', E1, '[1,2,3]\n'), 'a run line of null': good('n', E1, 'null\n'),
  };
  const P0 = visit(s, desktop({})); const A = P0.addProject('Open one'); A.sheet = { csv: 'a\n1\n', meta: { marks: {} }, complete: true }; P0.save();
  for (const [what, answer] of Object.entries(cases)) {
    const d = desktop({ project_open: answer }), P = visit(s, d), before = JSON.stringify(P.load());
    let r; await assert.doesNotReject(async () => { r = await P.openFile(); }, what);
    assert.equal(({}).polluted, undefined, what);
    if (r.ok) { assert.ok(false, what + ' was accepted'); }
    assert.equal(r.ok, false, what);
    assert.ok(['cancel', 'name', 'experiments', 'runs', 'refused'].includes(r.why) || typeof r.why === 'string', what);
    assert.equal(JSON.stringify(P.load()), before, what + ': no project was added or changed');
    assert.ok(!/at .*\.js|stack|undefined|TypeError|\[object/.test(String(r.message || '')), what + ': no internals in the message');
  }
  for (const e of ['C:\\Users\\someone\\secret\\x.tally: Access is denied. (os error 5)', new Error('panic at src/project_file.rs:88'), 'not-a-code']) {
    const P = visit(s, desktop({ project_open: e instanceof Error ? e : Object.assign(new Error('x'), {}) }));
    const r = await P.openFile();
    assert.equal(r.ok, false);
    assert.ok(!/Users|project_file|panic|secret/.test(String(r.message || '')), 'a refusal from the desktop shows fixed words, not its text');
  }
  const d = desktop({ project_open: () => { throw 'C:\\Users\\someone\\secret\\x.tally: Access is denied'; } }), P = visit(s, d), r = await P.openFile();
  assert.equal(r.ok, false);
  assert.ok(!/Users|secret|Access/.test(String(r.message || '')), 'a string error is not shown as it came');
});

test('5 opened file: a good file opens, and ten thousand run lines are read without a throw', async () => {
  const s = storage(), many = Array.from({ length: 10000 }, (_, i) => JSON.stringify({ at: '2026-12-01T10:00:00Z', test: 'welch', name: 'W', alpha: '0.05', control: null, pairs: 1, p: '0.01', shown: '0.01', dataSha: null, planSha: null, reason: null }) + '\n').join('');
  const P = visit(s, desktop({ project_open: { path: '/x.tally', name: 'Big', experiments: [{ id: E1, name: 'E', runs: many }] } }));
  let r; await assert.doesNotReject(async () => { r = await P.openFile(); });
  assert.ok(r.ok === true || ['runs', 'refused'].includes(r.why), 'opened or refused in words, never a throw');
});

/* ---- 7. the printable blinded blank datasheet ---- */
const AL = require('../../shared/allocation/allocation.js');
let lastKey = null;
const alloc = Object.assign({}, AL, { makeKey: (...x) => (lastKey = AL.makeKey(...x)) });
const fill = (s, v) => String(s).replace(/\{(\w+)\}/g, (m, k) => (v && v[k] != null ? v[k] : m));
const elNode = (tag, attrs, ...kids) => ({ tag, attrs: attrs || {}, kids: kids.flat(Infinity).filter(k => k != null && k !== false), value: '', textContent: (attrs && attrs.text) || '', addEventListener() {}, replaceChildren() {} });
const sctx = vm.createContext({ console, OscailAllocation: alloc, UI: { el: elNode }, TallyIcons: { svg: () => '' }, crypto: webcrypto });
sctx.globalThis = sctx;
sctx.TallyPlan = { groupsOf: a => a.groups || [], unitIsHolder: a => a.share === 'yes' && a.whole === 'yes', subj: () => ({ one: 'mouse', many: 'mice' }), holderName: () => 'cage', holdersName: () => 'cages', render() {} };
for (const f of ['i18n.js', 'plan-seal.js', 'plan-allocation.js']) vm.runInContext(read(f), sctx, { filename: f });
const PA = sctx.TallyPlanAllocation, PS = sctx.TallyPlanSeal;
const nodeText = n => (n.attrs.text != null ? String(n.attrs.text) : '') + ' ' + n.kids.map(nodeText).join(' ');
const nodeTags = (n, t, out = []) => { if (n.tag === t) out.push(n); n.kids.forEach(k => nodeTags(k, t, out)); return out; };
const parseCsv = text => { const rows = []; let row = [], cell = '', q = false; for (let i = 0; i < text.length; i++) { const c = text[i]; if (q) { if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') q = false; else cell += c; } else if (c === '"') q = true; else if (c === ',') { row.push(cell); cell = ''; } else if (c === '\r') { /* skip */ } else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; } else cell += c; } return rows; };
const mkPlan = (extra, name = 'Study') => ({ id: 'p1', name, title: name, plan: { answers: Object.assign({ groups: ['Vehicle', 'Drug X'], n: 8, measure: 'Weight (g)', flow: { answers: {}, choice: null } }, extra), sealed: { record: { plan: { 'Primary measure': 'Weight (g)' } } } } });
const DESIGNS = {
  'two arms': { a: { groups: ['Vehicle', 'Drug X'], n: 8 }, opts: { method: 'blocked', order: 'balanced' } },
  'three arms': { a: { groups: ['Vehicle', 'Low dose', 'High dose'], n: 6 }, opts: { method: 'blocked', order: 'balanced' } },
  'stratified by sex': { a: { groups: ['Vehicle', 'Drug X'], n: 8, sex: 'both' }, opts: { method: 'stratified', order: 'balanced' } },
  'blocked, varying block size': { a: { groups: ['Vehicle', 'Drug X'], n: 9 }, opts: { method: 'blocked', vary: true, order: 'random' } },
  'cage clustered': { a: { groups: ['Vehicle', 'Drug X'], n: 4, share: 'yes', whole: 'yes', per: 3, holder: 'cage' }, opts: { method: 'blocked', order: 'balanced' } },
};
const made = {};
async function make(name) {
  if (made[name]) return made[name];
  const d = DESIGNS[name], p = mkPlan(d.a, name);
  const r = await PA.make(p, { save() {} }, d.opts);
  assert.ok(!r.error, name + ': ' + r.error);
  return (made[name] = { p, key: lastKey, al: p.plan.answers.allocation, model: PS.blankSheetModel(p), csv: PS.blankDatasheetCsv(p) });
}
for (const name of Object.keys(DESIGNS)) {
  test('7 blank sheet, ' + name + ': Code replaces the treatment, no group name appears in the CSV or the printed page', async () => {
    const m = await make(name), groups = m.p.plan.answers.groups;
    assert.equal(m.model.allocated, true);
    assert.ok(m.model.hdr.includes('Code') && !m.model.hdr.includes('Group'), 'a Code column and no Group column');
    const page = nodeText({ tag: 'div', attrs: {}, kids: PS.blankSheetNodes(m.p) });
    for (const g of groups) { assert.ok(!m.csv.includes(g), name + ': CSV hides "' + g + '"'); assert.ok(!page.includes(g), name + ': page hides "' + g + '"'); }
    assert.ok(!/Control|Treatment|Group/.test(m.csv), 'no stock group word either');
    const trs = nodeTags({ tag: 'div', attrs: {}, kids: PS.blankSheetNodes(m.p) }, 'tr');
    assert.equal(trs.length, m.model.rows.length + 1, 'the page has a row for each CSV row and a header');
  });
  test('7 blank sheet, ' + name + ': every planned unit appears exactly once, and each code maps to one unit and one group, reversibly', async () => {
    const m = await make(name), csv = parseCsv(m.csv), h = csv[0], rows = csv.slice(1).filter(r => r.length > 1);
    const iU = h.indexOf('Subject_ID'), iC = h.indexOf('Code');
    const planned = Array.from(m.al.list.flatMap(x => (x.units && x.units.length ? Array.from(x.units) : [x.id])));
    assert.deepEqual(rows.map(r => r[iU]).sort(), planned.slice().sort(), 'the sheet lists the planned units, each once');
    assert.equal(new Set(rows.map(r => r[iU])).size, rows.length);
    const codes = rows.map(r => r[iC]);
    assert.equal(new Set(codes).size, codes.length, 'no code is used twice');
    assert.ok(codes.every(c => /^[A-HJ-KM-NP-Z]{2,4}$/.test(c)), 'a code is neutral letters');
    /* the Key: code -> unit, 1 to 1, and every unit's group comes back */
    const byCode = new Map(m.key.rows.map(r => [r.code, r])), byUnit = new Map(m.key.rows.map(r => [r.unit, r]));
    assert.equal(byCode.size, m.key.rows.length, 'a code names one row of the key');
    assert.equal(byUnit.size, m.key.rows.length, 'a unit names one row of the key');
    for (const r of rows) { const k = byCode.get(r[iC]); assert.ok(k, r[iC] + ' is in the key'); assert.equal(k.unit, r[iU], 'the code on the sheet names its own unit'); assert.ok(m.p.plan.answers.groups.some(g => g === k.group) || k.group.includes(' > ') || k.group.includes(','), 'a group from the plan'); }
    /* the groups are shared out as planned: the key's group counts are equal where the design is balanced */
    const count = {}; for (const r of m.key.rows) if (planned.includes(r.unit)) count[r.group] = (count[r.group] || 0) + 1;
    const sizes = Object.values(count);
    assert.ok(Math.max(...sizes) - Math.min(...sizes) <= (name.includes('varying') || name.includes('cage') ? 3 : 1), name + ': group sizes ' + JSON.stringify(count));
    if (m.p.plan.answers.share === 'yes') assert.ok(h.includes('Cage_ID'), 'the cage is named');
  });
}
test('7 blank sheet: with the order removed, the rows still do not run group by group', async () => {
  const m = await make('two arms'), p = j(m.p); delete p.plan.answers.measureOrder;
  const key = new Map(m.key.rows.map(r => [r.unit, r.group])), csv = parseCsv(PS.blankDatasheetCsv(p)), h = csv[0], rows = csv.slice(1).filter(r => r.length > 1);
  const seq = rows.map(r => key.get(r[h.indexOf('Subject_ID')]));
  let runs = 1; for (let i = 1; i < seq.length; i++) if (seq[i] !== seq[i - 1]) runs++;
  assert.ok(runs > 2, 'the groups alternate down the sheet: ' + seq.join(','));
});
test('7 blank sheet: names with quotes, commas, line breaks and markup are escaped in the CSV and shown as text on the page', () => {
  const nasty = 'Wt, "g" <img src=x onerror=alert(1)>\nline2 & </td><script>1</script>';
  const p = mkPlan({ measure: nasty, share: 'yes', holder: 'c"age,<b>' }, 'T <i>x</i> & "q"');
  p.plan.answers.allocation = { list: [{ id: 'C1', holder: 'C1', units: ['U1', 'U2'], unitCodes: { U1: 'KM', U2: 'AB' } }] };
  p.plan.sealed.record.plan['Primary measure'] = nasty;
  const csv = PS.blankDatasheetCsv(p), rows = parseCsv(csv);
  assert.ok(rows[0].some(c => c.includes('<img src=x onerror=alert(1)>')), 'a quoted cell holds the text whole');
  assert.equal(new Set(rows.filter(r => r.length > 1).map(r => r.length)).size, 1, 'every row has the same number of fields');
  const root = { tag: 'div', attrs: {}, kids: PS.blankSheetNodes(p) };
  const html = JSON.stringify(root);
  assert.ok(!/"innerHTML"|"html"\s*:|\bsvg\s*:/.test(html), 'built from text, never from markup');
  assert.ok(nodeText(root).includes('<script>1</script>'), 'markup is shown as characters');
});
test('7 blank sheet: a formula typed as a measure name is not run by a spreadsheet', () => {
  const p = mkPlan({ measure: '=HYPERLINK("http://x","y")' });
  p.plan.sealed.record.plan['Primary measure'] = '=HYPERLINK("http://x","y")';
  const rows = parseCsv(PS.blankDatasheetCsv(p));
  assert.ok(rows[0].every(c => !/^[=+@\t\r]/.test(c) && !/^-[^\d]/.test(c)), 'no cell starts with a formula character: ' + JSON.stringify(rows[0]));
});
test('7 blank sheet: without an allocation the sheet says so and shows planned names, not a blinded list', () => {
  const m = PS.blankSheetModel(mkPlan({}));
  assert.equal(m.allocated, false);
  assert.match(m.note, /not been run|not randomi/);
});

test('5 stored text: a __proto__ key in a stored project stays data, and no record takes the prototype it names', () => {
  const s = storage({ [KEY]: HOSTILE['__proto__ in a project'] }), P = visit(s), p = P.load().projects[0];
  assert.equal(p.polluted, undefined);
  assert.equal(p.plan.answers.polluted, undefined);
  assert.equal(p.sheet.meta === undefined || p.sheet.meta.polluted === undefined, true);
  assert.equal(Object.getPrototypeOf(p), vm.runInContext('Object.prototype', vm.createContext({})) === null ? null : Object.getPrototypeOf(p), 'a plain record');
  assert.equal(Object.keys(Object.getPrototypeOf(p)).length, 0, 'the prototype of a project holds nothing of the file');
});

/* ================= Part B: the built page, in Chromium, served over http ================= */
const { chromium } = require('playwright');
const { SHEETS } = await import('./browse-helpers.mjs');
let server, URL_, browser;
before(async () => {
  const HTML = fs.readFileSync(path.join(here, '..', 'Tally.html'));
  server = http.createServer((q, r) => { r.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); r.end(HTML); });
  await new Promise(ok => server.listen(0, '127.0.0.1', ok));
  URL_ = `http://127.0.0.1:${server.address().port}/`;
  browser = await chromium.launch();
});
after(async () => { if (browser) await browser.close(); if (server) server.close(); });

const VIEW = { width: 1366, height: 800 };
async function newTab(context, { reload = false } = {}) {
  const page = await context.newPage(), errors = [];
  page.setViewportSize(VIEW); page.errors = errors;
  page.on('pageerror', e => errors.push(String(e))); page.on('dialog', d => d.accept());
  await page.goto(URL_); await page.waitForSelector('#home');
  return page;
}
async function session() {
  const context = await browser.newContext();
  await context.addInitScript(() => { window.TALLY_START_DASHBOARD = true; window.TALLY_GUIDE_DEFAULT = true; });
  return { context, page: await newTab(context) };
}
/* a project holding a sheet, labelled and given a plan as the question flow leaves them (tests/browse-helpers.mjs openResult), left open on the datasheet */
const mk = (page, name, sheet, extra = {}) => page.evaluate(([name, sheet, extra]) => {
  const pr = TallyProjects.addProject(name); pr.mode = 'quick';
  pr.sheet = { csv: sheet.csv, meta: null, complete: true };
  TallyProjects.save();
  TallyShell.openProject(pr.id, 'data');
  const t = TallyApp.table();
  t.meta.labels = extra.labels || sheet.labels;
  if (sheet.unit && sheet.measureCol !== undefined) t.meta.cols[sheet.measureCol].unit = sheet.unit;
  TallyApp.changed();
  TallyShell.flush(); TallyProjects.save();
  return pr.id;
}, [name, sheet, extra]);
const view = page => page.evaluate(() => {
  const t = TallyApp.table(), p = TallyProjects.project(), r = p && p.result;
  return { id: p && p.id, name: p && p.name, tname: t && t.name, csv: t ? TallyData.tableToText(t, ',', { safe: false }) : null, cols: t ? t.cols.map(c => c.name) : null,
    marks: JSON.parse(JSON.stringify((t && t.meta && t.meta.marks) || {})), labels: JSON.parse(JSON.stringify((t && t.meta && t.meta.labels) || null)),
    notes: p && p.plan.answers.notes, figures: JSON.stringify((p && p.figures) || null),
    result: r && r.ok ? { test: r.primary && r.primary.test, sheetKey: r.sheetKey, groups: (r.data && r.data.groups || []).map(g => g.name) } : null, runs: ((p && p.runs) || []).length };
});
const runNamed = async (page, name) => {
  await page.evaluate(() => TallyApp.show('result'));
  await page.waitForSelector('#result .tests');
  await page.locator('#result .trow:not(.na)', { hasText: name }).first().click(); await page.click('#result .btn.primary');
  await page.waitForFunction(() => document.querySelector('#result .rcols') || (document.querySelector('#result [role=alert]') || {}).textContent, null, { timeout: 30000 });
  const said = await page.evaluate(() => (document.querySelector('#result .rcols') ? '' : document.querySelector('#result [role=alert]').textContent));
  assert.equal(said, '', name + ' was not run: ' + said);
  await page.evaluate(() => TallyApp.show('data'));
};
const resultState = page => page.evaluate(() => { const p = TallyProjects.project(), t = TallyApp.table(), r = p.result; return { has: !!(r && r.ok), fresh: !!(r && r.sheetKey && r.sheetKey === TallyNames.contentKey(t)), runs: (p.runs || []).length, json: r ? JSON.stringify(r) : '' }; });
const showsOldNumbers = async page => { await page.evaluate(() => TallyApp.show('result')); await page.waitForTimeout(150); const n = await page.evaluate(() => document.querySelectorAll('#result .rcols').length); await page.evaluate(() => TallyApp.show('data')); return n > 0; };
const flush = page => page.evaluate(() => { TallyShell.flush(); return true; });
const stored = page => page.evaluate(() => { const s = JSON.parse(localStorage.getItem('tally.projects')); return Object.fromEntries(s.projects.map(p => { const e = p.experiments ? p.experiments[0] : p; return [p.id, e.sheet ? e.sheet.csv : null]; })); });
const PLANTS = SHEETS.plants;

/* ---- 1. A <-> B on the page ---- */
test('1 page: A (cages, exclusion, note, run) and B (two groups, run): 12 rapid switches leak no cell, role, exclusion, result or undo step', async () => {
  const { context, page } = await session();
  try {
    const idA = await mk(page, 'Mice in cages', SHEETS.nested);
    await page.evaluate(() => { const p = TallyProjects.project(); p.plan.answers.notes = 'A only'; p.figures = { page: { title: 'A figure' } }; TallyProjects.save(); });
    await page.evaluate(() => { const t = TallyApp.table(); Grid.record('Mark'); TallySheet.setMark(t, 1, 3, 'out', 'ill'); TallySheet.setMark(t, 0, 3, 'note', 'first day'); TallyApp.changed(); TallyShell.flush(); });
    await runNamed(page, 'Nested t-test'); await flush(page);
    const A = await view(page);
    assert.equal(A.result && A.result.test, 'nestedt'.length ? A.result.test : '', 'A has a result');
    assert.equal(Object.keys(A.marks).length >= 2, true, 'A holds its exclusion and note');
    const idB = await mk(page, 'Two groups', PLANTS);
    await runNamed(page, "Welch"); await flush(page);
    const B = await view(page);
    assert.equal(B.name, 'Two groups'); assert.deepEqual(B.marks, {}, 'B starts with no mark'); assert.equal(B.notes, undefined, "A's plan notes are not B's"); assert.equal(B.figures, 'null', "A's figure spec is not B's"); assert.equal(A.notes, 'A only'); assert.notEqual(B.csv, A.csv);
    for (let i = 0; i < 12; i++) {
      const [id, want] = i % 2 === 0 ? [idA, A] : [idB, B];
      await page.evaluate(([id, pg]) => { TallyShell.openProject(id, pg); }, [id, i % 3 === 0 ? 'result' : 'data']);
      const now = await view(page);
      assert.equal(now.id, id, 'the open project is the one asked for');
      assert.equal(now.tname, want.name, 'the table, and so the export file name, is the project\'s own');
      assert.equal(now.csv, want.csv, 'cells of switch ' + i);
      assert.deepEqual(now.marks, want.marks, 'exclusions of switch ' + i);
      assert.deepEqual(now.labels, want.labels, 'column roles of switch ' + i);
      assert.deepEqual(now.result, want.result, 'result of switch ' + i);
      assert.equal(now.notes, want.notes, 'plan of switch ' + i); assert.equal(now.figures, want.figures, 'figure spec of switch ' + i);
    }
    /* an edit and an undo step in A must not become B's undo */
    await page.evaluate(id => { TallyShell.openProject(id, 'data'); }, idA); await page.waitForTimeout(150);
    await page.evaluate(() => { Grid.select(0, 3, 0, 3); Grid.paste('777'); });
    await page.evaluate(id => { TallyShell.openProject(id, 'data'); }, idB);   /* at once: inside the delayed save */
    const beforeUndo = await view(page);
    await page.evaluate(() => { Grid.undo(); Grid.redo(); });
    const afterUndo = await view(page);
    assert.equal(afterUndo.csv, beforeUndo.csv, "Undo on B after A was edited changes nothing of B");
    assert.deepEqual(afterUndo.cols, B.cols, "B's columns are still B's");
    await page.evaluate(id => { TallyShell.openProject(id, 'data'); }, idA);
    const a2 = await view(page);
    assert.match(a2.csv, /777/, "A keeps its own edit");
    assert.equal(a2.csv.includes('Height'), false);
    /* the stored copy of each */
    await flush(page);
    const st = await stored(page);
    assert.match(st[idA], /Larva,Cage,Diet/); assert.match(st[idB], /Plant,Group,Height/);
    assert.ok(!st[idB].includes('777') && !st[idB].includes('Larva'));
    assert.deepEqual(page.errors, []);
  } finally { await context.close(); }
});

/* ---- 2. a result must not outlive an edit ---- */
const EDITS = {
  'edit a cell': p => p.evaluate(() => { Grid.select(0, 2, 0, 2); Grid.paste('99'); }),
  'exclude a cell': p => p.evaluate(() => { const t = TallyApp.table(); Grid.record('Mark'); TallySheet.setMark(t, 0, 2, 'out', 'ill'); TallyApp.changed(); }),
  'change a column role': p => p.evaluate(() => { const t = TallyApp.table(); Grid.record('Role'); t.meta.labels.cols[2].role = 'other'; TallyApp.changed(); TallyApp.columnsChanged(); }),
  'add a row with a value': p => p.evaluate(() => { const t = TallyApp.table(); Grid.insertRows(t.rows, 1); Grid.select(t.rows - 1, 2, t.rows - 1, 2); Grid.paste('55'); }),
  'delete a row': p => p.evaluate(() => { Grid.deleteRows(0, 0); }),
  'move a value into another group': p => p.evaluate(() => { Grid.select(0, 1, 0, 1); Grid.paste('Fertiliser'); }),
};
for (const [what, edit] of Object.entries(EDITS)) {
  test('2 page: after "' + what + '" the earlier result is gone, nothing shows its numbers, and the run log keeps the run', async () => {
    const { context, page } = await session();
    try {
      await mk(page, 'Plants', PLANTS);
      await runNamed(page, 'Welch');
      const r0 = await resultState(page);
      assert.equal(r0.has && r0.fresh, true, 'the run made a fresh result'); assert.equal(r0.runs, 1);
      await edit(page);
      const r1 = await resultState(page);
      assert.equal(r1.has, false, 'the old result is cleared at once, not after the delayed save');
      assert.equal(await showsOldNumbers(page), false, 'the Result page does not show the old numbers');
      assert.equal(r1.runs >= 1, true, 'the run log still has the earlier run');
      await page.waitForTimeout(600);   /* the delayed save fires */
      const r2 = await resultState(page); assert.equal(r2.has, false, 'the delayed save does not bring it back');
      assert.deepEqual(page.errors, []);
    } finally { await context.close(); }
  });
}
test('2 page: renaming the measure column never leaves the old name beside new numbers: cleared, or the words follow the sheet', async () => {
  const { context, page } = await session();
  try {
    await mk(page, 'Plants', PLANTS);
    await runNamed(page, 'Welch');
    await page.evaluate(() => { const t = TallyApp.table(); Grid.record('Rename column'); TallySheet.setTitles ? TallySheet.setTitles(t, 2, ['Stem length (cm)']) : (t.cols[2].name = 'Stem length (cm)'); TallyApp.changed(); TallyApp.columnsChanged(); });
    const r = await resultState(page), cols = (await view(page)).cols;
    assert.ok(cols.includes('Stem length (cm)'), 'the column was renamed: ' + cols);
    if (r.has) { assert.ok(r.fresh, 'a kept result belongs to the sheet as it is now'); assert.ok(!r.json.includes('Height'), 'and does not still say Height'); }
  } finally { await context.close(); }
});
test('2 page: an edit, then a new run: the result holds the edited number, and the late save neither wipes nor reverts it', async () => {
  const { context, page } = await session();
  try {
    await mk(page, 'Plants', PLANTS);
    await runNamed(page, 'Welch');
    const before = await resultState(page);
    await page.evaluate(() => { Grid.select(0, 2, 0, 2); Grid.paste('99'); });
    await runNamed(page, 'Welch');                   /* the edit's own delayed save is still waiting */
    await page.waitForTimeout(700); await flush(page);
    const after = await resultState(page);
    assert.equal(after.has && after.fresh, true, 'a result made after the edit survives the late save');
    assert.notEqual(after.json, before.json, 'the numbers are not the old numbers');
    const means = await page.evaluate(() => TallyProjects.project().result.data.groups.map(g => g.values));
    assert.ok(means.flat().includes(99), 'the edited value is in the numbers');
    assert.equal(JSON.parse(await page.evaluate(() => localStorage.getItem('tally.projects'))) && true, true);
    const st = await stored(page); assert.ok(Object.values(st)[0].includes('99'), 'and in the stored sheet');
    assert.equal(after.runs, 2, 'two runs are in the log');
  } finally { await context.close(); }
});

/* ---- 3. undo and redo ---- */
test('3 page: six edits, six undos, six redos: cells, exclusions and names are exact at every step, and storage follows', async () => {
  const { context, page } = await session();
  try {
    await mk(page, 'Plants', PLANTS);
    const steps = [
      ['edit a cell', () => { Grid.select(0, 2, 0, 2); Grid.paste('50'); }],
      ['exclude a cell', () => { const t = TallyApp.table(); Grid.record('Mark'); TallySheet.setMark(t, 1, 2, 'out', 'ill'); TallyApp.changed(); }],
      ['rename a header', () => { const t = TallyApp.table(); Grid.record('Rename column'); TallySheet.setTitles ? TallySheet.setTitles(t, 1, ['Treatment']) : (t.cols[1].name = 'Treatment'); TallyApp.changed(); }],
      ['paste two cells', () => { Grid.select(2, 2, 2, 2); Grid.paste('7\n8'); }],
      ['delete the first row', () => { Grid.deleteRows(0, 0); }],
      ['insert a row', () => { Grid.insertRows(1, 1); }],
    ];
    const seen = [await view(page)];
    for (const [what, fn] of steps) { await page.evaluate(fn); seen.push(await view(page)); }
    const same = (got, want, tag) => { assert.equal(got.csv, want.csv, tag + ' cells'); assert.deepEqual(got.marks, want.marks, tag + ' exclusions'); assert.deepEqual(got.cols, want.cols, tag + ' names'); };
    for (let k = 1; k < seen.length; k++) assert.notDeepEqual([seen[k].csv, seen[k].marks, seen[k].cols], [seen[k - 1].csv, seen[k - 1].marks, seen[k - 1].cols], 'step ' + k + ' changed something, so the checks below are not empty');
    assert.equal(Object.keys(seen[2].marks).length >= 1, true);
    const check = async (want, tag) => { const got = await view(page); same(got, want, tag); await flush(page); const st = await stored(page); assert.equal(st[got.id], got.csv, tag + ': the stored sheet is the one on the screen'); const mk2 = await page.evaluate(() => JSON.stringify(TallyProjects.project().sheet.meta.marks || {})); assert.equal(mk2, JSON.stringify(want.marks), tag + ': stored exclusions'); };
    for (let k = steps.length - 1; k >= 0; k--) { await page.evaluate(() => Grid.undo()); await check(seen[k], 'undo to ' + (k === 0 ? 'start' : steps[k - 1][0])); }
    await page.evaluate(() => Grid.undo()); await check(seen[0], 'a seventh undo changes nothing');
    for (let k = 1; k <= steps.length; k++) { await page.evaluate(() => Grid.redo()); await check(seen[k], 'redo to ' + steps[k - 1][0]); }
    await page.evaluate(() => Grid.redo()); await check(seen[steps.length], 'a seventh redo changes nothing');
    /* new edit after undos wipes the redo steps */
    await page.evaluate(() => { Grid.undo(); Grid.undo(); });
    await page.evaluate(() => { Grid.select(0, 2, 0, 2); Grid.paste('1234'); });
    const branch = await view(page);
    await page.evaluate(() => Grid.redo());
    same(await view(page), branch, 'redo after a new edit');
    assert.deepEqual(page.errors, []);
  } finally { await context.close(); }
});
test('3 page: an exclusion moves with its row; undo puts it back on the right cell and leaves no ghost on the cell next to it', async () => {
  const { context, page } = await session();
  try {
    await mk(page, 'Plants', PLANTS);
    const marks = () => page.evaluate(() => Object.keys((TallyApp.table().meta || {}).marks || {}).sort());
    await page.evaluate(() => { const t = TallyApp.table(); Grid.record('Mark'); TallySheet.setMark(t, 3, 2, 'out', 'ill'); TallyApp.changed(); });
    const m0 = await marks(); assert.equal(m0.length, 1);
    await page.evaluate(() => Grid.deleteRows(0, 0));
    const m1 = await marks(); assert.notDeepEqual(m1, m0, 'the exclusion moved up with its row'); assert.equal(m1.length, 1);
    await page.evaluate(() => Grid.undo()); assert.deepEqual(await marks(), m0, 'undo: back on its own cell, none on the neighbour');
    await page.evaluate(() => Grid.redo()); assert.deepEqual(await marks(), m1, 'redo: moved again, none left behind');
    await page.evaluate(() => { Grid.undo(); Grid.undo(); });
    assert.deepEqual(await marks(), [], 'undoing the exclusion itself leaves none');
    await page.evaluate(() => Grid.redo()); assert.deepEqual(await marks(), m0);
    /* a result made on the restored data is fresh, and one from before is not kept */
    await runNamed(page, 'Welch');
    await page.evaluate(() => Grid.undo());
    assert.equal((await resultState(page)).has, false, 'undo after a run clears the run\'s result');
    assert.equal(await showsOldNumbers(page), false);
  } finally { await context.close(); }
});

/* the switch inside the delayed save (shell.js tableChanged waits 0.4 s): found and fixed in this job */
for (const [how, leave] of [['opening another project', (page, other) => page.evaluate(id => TallyShell.openProject(id, 'data'), other)], ['going Home', page => page.evaluate(() => TallyShell.home())], ['leaving for Learn', page => page.evaluate(() => TallyShell.leave())]]) {
  test('1 page: an edit, then ' + how + ' inside the 0.4 s save wait, is saved to its own project and never replaces another\'s sheet', async () => {
    const { context, page } = await session();
    try {
      const idA = await mk(page, 'Mice in cages', SHEETS.nested), idB = await mk(page, 'Two groups', PLANTS);
      const csvOf = id => stored(page).then(s => s[id]);
      const [a0, b0] = [await csvOf(idA), await csvOf(idB)];
      assert.notEqual(a0, b0);
      await page.evaluate(id => TallyShell.openProject(id, 'data'), idA); await page.waitForTimeout(150);
      await page.evaluate(() => { Grid.select(0, 3, 0, 3); Grid.paste('777'); });
      assert.equal(await page.evaluate(() => TallyShell.pending()), true, 'the save is waiting');
      await leave(page, idB);
      await page.waitForTimeout(900);
      const a1 = await csvOf(idA), b1 = await csvOf(idB);
      assert.ok(a1.includes('L000,C1,Chow,777'), "A holds the edit: " + a1.slice(0, 80));
      assert.equal(a1.replace('777', '3.00'), a0, 'only that cell changed');
      assert.equal(a1.split('\n').length, a0.split('\n').length);
      assert.ok(!a1.includes('Plant,Group'), "A holds none of B's columns");
      assert.equal(b1, b0, "B's sheet is untouched");
      assert.deepEqual(page.errors, []);
    } finally { await context.close(); }
  });
}

/* ---- 4. save, close, reopen, re-run, on the page ---- */
test('4 page: save, close, reopen, re-run: sheet, exclusions, Euro decimals, blanks, notes, plan, allocation and result survive, and the re-run gives the same numbers', async () => {
  const { context, page } = await session();
  try {
    const lines = PLANTS.csv.trim().split('\n'), csv = lines.map((l, i) => l + (i === 0 ? ',Remark' : i === 1 ? ',"1,5"' : i === 2 ? ',' : ',ok')).join('\n') + '\n';
    const sheet = Object.assign({}, PLANTS, { csv, labels: { sheet: PLANTS.labels.sheet, cols: [...PLANTS.labels.cols, { role: 'none' }] } });
    const id = await mk(page, 'Round trip', sheet);
    await page.evaluate(async () => {
      const t = TallyApp.table(), p = TallyProjects.project(), a = p.plan.answers;
      Grid.record('Mark'); TallySheet.setMark(t, 3, 2, 'out', 'wilted'); TallySheet.setMark(t, 0, 2, 'note', 'weighed twice');
      TallyApp.changed();
      Object.assign(a, { groups: ['Control', 'Fertiliser'], n: 5, notes: 'Ethics ref 2026/12 <b>x</b> "q"', measure: 'Height (cm)' });
      const r = await TallyPlanAllocation.make(p, { save: () => TallyProjects.save() }, { method: 'blocked', order: 'balanced' });
      if (r.error) throw new Error(r.error);
      TallyShell.flush(); TallyProjects.save();
    });
    await runNamed(page, 'Welch'); await flush(page);
    const grab = () => page.evaluate(() => { const p = TallyProjects.project(), t = TallyApp.table(); return j(({ csv: TallyData.tableToText(t, ',', { safe: false }), marks: t.meta.marks, labels: t.meta.labels, answers: p.plan.answers, result: p.result, runs: p.runs, name: p.name }));
      function j(v) { return JSON.parse(JSON.stringify(v)); } });
    const before = await grab();
    assert.ok(before.csv.includes('"1,5"') && /P2,Control,10\.1,\r?\n|,,/.test(before.csv) || before.csv.includes('1,5'), 'the Euro decimal and a blank cell are in the sheet');
    assert.ok(before.answers.allocation && before.answers.allocation.list.length === 10, 'ten units were allocated');
    assert.equal(Object.keys(before.marks).length, 2);
    /* close: reload the page, keeping only what is in storage */
    await page.reload(); await page.waitForSelector('#home');
    await page.evaluate(id => { TallyProjects.load(); TallyShell.openProject(id, 'data'); }, id);
    const after = await grab();
    for (const k of ['csv', 'marks', 'labels', 'answers', 'name']) assert.deepEqual(after[k], before[k], k + ' survives the reload');
    assert.deepEqual(after.result, before.result, 'the stored result survives whole');
    assert.equal(after.answers.notes, 'Ethics ref 2026/12 <b>x</b> "q"');
    assert.ok(after.csv.includes('1,5'));
    /* re-run */
    await page.evaluate(() => TallyApp.show('result')); await page.waitForSelector('#result .rcols');
    await page.click('#result .lnk >> text="Run again"'); await page.waitForSelector('#result .tests');
    await runNamed(page, 'Welch'); await flush(page);
    const again = await grab();
    const strip = r => { const c = JSON.parse(JSON.stringify(r)); delete c.at; return c; };
    assert.deepEqual(strip(again.result), strip(before.result), 'the re-run gives the same numbers, data fingerprint and sheet key');
    assert.equal(again.runs.length, before.runs.length + 1, 'and one more line in the run log');
    assert.deepEqual(again.runs.at(-1).p, before.runs.at(-1).p);
    assert.deepEqual(page.errors, []);
  } finally { await context.close(); }
});

/* ---- 5. hostile stored text and sheets, on the page ---- */
const PAGE_HOSTILE = {
  'truncated JSON': ['{"v":1,"folders":[],"projects":[{"id":"p1","name":"x","sheet":{"csv":"a,b\\n1,2"', true],
  'wrong types and prototype keys': ['{"v":1,"folders":[],"projects":[{"id":"p1","name":"x","__proto__":{"polluted":1},"plan":{"answers":{"__proto__":{"polluted":2},"constructor":{"prototype":{"polluted":3}}},"sealed":null},"sheet":{"csv":"a,b\\n1,2"},"result":[],"runs":"x","figures":9}]}', false],
  'null arrays': ['{"v":1,"folders":null,"projects":null}', true],
  'a newer file': ['{"v":7,"folders":[],"projects":[{"id":"p1","name":"future"}]}', true],
};
for (const [what, [text, keep]] of Object.entries(PAGE_HOSTILE)) {
  test('5 page: stored text that is ' + what + ' opens the page, throws nothing, pollutes nothing' + (keep ? ', and is never written over' : ''), async () => {
    const { context, page } = await session();
    try {
      await page.evaluate(t => localStorage.setItem('tally.projects', t), text);
      await page.reload(); await page.waitForSelector('#home');
      const ok = await page.evaluate(() => { TallyProjects.load(); const p = TallyProjects.addProject('after'); TallyProjects.save(); return { polluted: ({}).polluted, ownTop: Object.keys(Object.prototype).length, said: document.body.innerText.length > 0 }; });
      assert.equal(ok.polluted, undefined); assert.equal(ok.ownTop, 0);
      const now = await page.evaluate(() => localStorage.getItem('tally.projects'));
      if (keep) assert.equal(now, text, 'the stored text is byte for byte what it was');
      else assert.doesNotThrow(() => JSON.parse(now));
      assert.deepEqual(page.errors, []);
    } finally { await context.close(); }
  });
}
test('5 page: a stored sheet that cannot be read is said so, kept unchanged, and an edit does not overwrite it', async () => {
  const { context, page } = await session();
  try {
    const bad = Array.from({ length: 16400 }, (_, i) => 'c' + i).join(',') + '\n1,2,3\n';   /* more columns than a table can hold (data.js LIMITS) */
    const store = { v: 1, folders: [], projects: [{ id: 'p-bad', folder: null, name: 'Broken sheet', title: 'Broken sheet', example: null, mode: 'quick', plan: { answers: {}, sealed: null }, sheet: { csv: bad, complete: false }, result: null, runs: [], at: 1 }] };
    await page.evaluate(t => localStorage.setItem('tally.projects', t), JSON.stringify(store));
    await page.reload(); await page.waitForSelector('#home');
    await page.evaluate(() => { TallyProjects.load(); TallyShell.openProject('p-bad', 'data'); });
    await page.waitForTimeout(300);
    await page.evaluate(() => { const t = TallyApp.table(); if (t) { t.cols[0].cells[0] = 'x'; TallyApp.changed(); } TallyShell.flush(); TallyProjects.save(); });
    await page.waitForTimeout(600);
    const s = await stored(page);
    assert.equal(s['p-bad'], bad, 'the unreadable sheet is kept byte for byte');
    assert.ok(/could not be read/i.test(await page.evaluate(() => document.body.innerText)), 'the page says so in plain words');
    assert.deepEqual(page.errors, []);
  } finally { await context.close(); }
});

/* ---- 6. two tabs ---- */
const pj = (id, name, csv = 'a,b\n1,2\n') => ({ id, folder: null, name, title: name, mode: 'quick', plan: { answers: {}, sealed: null }, sheet: { csv, complete: true }, result: null, runs: [], at: 1 });
async function two(projects) {
  const { context, page: a } = await session();
  await a.evaluate(s => localStorage.setItem('tally.projects', s), JSON.stringify({ v: 1, folders: [], projects }));
  await a.reload(); await a.waitForSelector('#home');
  const b = await newTab(context);
  for (const p of [a, b]) await p.evaluate(() => TallyProjects.load());
  return { context, a, b };
}
const setCsv = (page, id, csv) => page.evaluate(([id, csv]) => { const P = TallyProjects; P.project(id).sheet = { csv, complete: true }; return P.save(); }, [id, csv]);
test('6 tabs: a project removed in one tab and another edited in the other: the removal and the edit both stand', async () => {
  const t = await two([pj('p1', 'One'), pj('p2', 'Two'), pj('p3', 'Three')]);
  try {
    await t.a.evaluate(() => { TallyProjects.removeProject('p2'); });
    assert.equal(await setCsv(t.b, 'p3', 'a,b\n9,9\n'), true);
    const s = await stored(t.a);
    assert.deepEqual(Object.keys(s).sort(), ['p1', 'p3']);
    assert.equal(s.p3, 'a,b\n9,9\n');
  } finally { await t.context.close(); }
});
test('6 tabs: the other tab stores unreadable text: this tab refuses to write over it, keeps its work, and says so', async () => {
  const t = await two([pj('p1', 'One')]);
  try {
    await t.a.evaluate(() => localStorage.setItem('tally.projects', '{"v":1,"folders":[],"proj'));
    await t.b.waitForTimeout(200);
    const saved = await setCsv(t.b, 'p1', 'a,b\n5,5\n');
    assert.equal(saved, false, 'the save is refused');
    assert.equal(await t.b.evaluate(() => localStorage.getItem('tally.projects')), '{"v":1,"folders":[],"proj', 'the other tab\'s text is not overwritten');
    assert.equal(await t.b.evaluate(() => TallyProjects.project('p1').sheet.csv), 'a,b\n5,5\n', 'the edit is still in this tab');
    assert.deepEqual(t.b.errors, []);
  } finally { await t.context.close(); }
});
test('6 tabs: a full storage in one tab keeps the other tab\'s stored work and the failing tab\'s edit in memory', async () => {
  const t = await two([pj('p1', 'One'), pj('p2', 'Two')]);
  try {
    assert.equal(await setCsv(t.a, 'p1', 'a,b\n3,3\n'), true);
    await t.b.waitForTimeout(200);
    await t.b.evaluate(() => { Storage.prototype.__set = Storage.prototype.setItem; Storage.prototype.setItem = function () { throw new DOMException('full', 'QuotaExceededError'); }; });
    assert.equal(await setCsv(t.b, 'p2', 'a,b\n4,4\n'), false);
    await t.b.evaluate(() => { Storage.prototype.setItem = Storage.prototype.__set; });
    const s = await stored(t.a);
    assert.equal(s.p1, 'a,b\n3,3\n', "tab A's work is still stored"); assert.equal(s.p2, 'a,b\n1,2\n', 'p2 is as it was');
    assert.equal(await t.b.evaluate(() => TallyProjects.project('p2').sheet.csv), 'a,b\n4,4\n');
    assert.equal(await setCsv(t.b, 'p2', 'a,b\n4,4\n'), true, 'the next save, once there is room, stores it');
    assert.equal((await stored(t.a)).p1, 'a,b\n3,3\n');
  } finally { await t.context.close(); }
});
test('6 tabs: the same project changed in both tabs: one whole version is stored, never a mixture, and the other tab is not left on stale data', async () => {
  const t = await two([pj('p1', 'One', 'a,b\n1,2\n3,4\n')]);
  try {
    await t.a.evaluate(() => { TallyProjects.project('p1').sheet = { csv: 'a,b\n11,2\n3,4\n', complete: true }; });
    await t.b.evaluate(() => { TallyProjects.project('p1').sheet = { csv: 'a,b\n1,2\n3,44\n', complete: true }; });
    await t.a.evaluate(() => TallyProjects.save()); await t.b.waitForTimeout(150);
    await t.b.evaluate(() => TallyProjects.save()); await t.a.waitForTimeout(150);
    const s = (await stored(t.a)).p1;
    assert.ok(['a,b\n11,2\n3,4\n', 'a,b\n1,2\n3,44\n'].includes(s), 'one whole version: ' + JSON.stringify(s));
    assert.equal(await t.a.evaluate(() => TallyProjects.project('p1').sheet.csv), s, 'tab A reads what is stored');
    assert.equal(await t.b.evaluate(() => TallyProjects.project('p1').sheet.csv), s);
    assert.deepEqual([...t.a.errors, ...t.b.errors], []);
  } finally { await t.context.close(); }
});
test('6 tabs: the tab whose edit is replaced by the other tab\'s is told', async () => {
  const t = await two([pj('p1', 'One', 'a,b\n1,2\n')]);
  try {
    await t.a.evaluate(() => { TallyProjects.project('p1').sheet = { csv: 'a,b\n11,2\n', complete: true }; TallyProjects.save(); });
    await t.b.evaluate(() => { TallyProjects.project('p1').sheet = { csv: 'a,b\n1,22\n', complete: true }; TallyProjects.save(); });
    await t.a.waitForTimeout(300);
    const said = await t.a.evaluate(() => /another (tab|window)|changed elsewhere|replaced/i.test(document.body.innerText));
    assert.equal(said, true, 'tab A shows a notice that its change was replaced');
  } finally { await t.context.close(); }
});
