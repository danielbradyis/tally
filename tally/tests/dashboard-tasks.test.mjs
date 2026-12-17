// Job today-box (5 Dec 2026): the Today box's task model (dashboard-tasks.js): each status gives the right task, no
// time or date is ever made up, and a damaged kept setting falls back safely.
// Run from tally/: node --test tests/dashboard-tasks.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const store = {};
const ctx = { localStorage: { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); } } }; ctx.globalThis = ctx;
for (const f of ['dashboard.js', 'dashboard-tasks.js']) vm.runInNewContext(fs.readFileSync(path.join(here, '..', 'source', 'web', f), 'utf8'), ctx);
const M = ctx.TallyDash.model, T = ctx.TallyTasks;
const j = x => JSON.parse(JSON.stringify(x));
const pj = (id, name, extra = {}) => Object.assign({ id, name, title: name + ' exp', experiment: id + '-e', plan: { answers: {}, sealed: null }, sheet: null, result: null, at: 1 }, extra);
const P = [
  pj('p1', 'Metabolic health'),
  pj('p2', 'Silkworm diets', { plan: { answers: { done: 1 }, sealed: null }, sheet: { csv: 'a', complete: true } }),
  pj('p3', 'Seed germination', { plan: { answers: {}, sealed: { x: 1 } }, sheet: { csv: 'a' } }),
  pj('p4', 'Fin regrowth', { runs: [{ at: '2026-12-01T10:00:00Z', test: 'welch' }] })];
const planReady = a => a.done === 1;

test('each status gives its task, opening the page its card or next step opens; ready is flagged and first', () => {
  const r = j(T.tasksOf(P, M, { planReady }));
  assert.deepEqual(r.today.map(t => [t.project, t.verb, t.page, t.flag]), [['p2', 'run', 'result', true], ['p1', 'finish', 'plan', false], ['p3', 'collect', 'data', false]]);
  assert.deepEqual(r.done.map(t => [t.project, t.verb, t.page]), [['p4', 'analysed', 'result']]);
  assert.deepEqual(r.attention.map(t => [t.project, t.verb, t.page]), [['p2', 'stamp', 'plan']]);
  assert.deepEqual(r.next, []);
  assert.equal(r.today[0].chip, 'SD'); assert.equal(r.today[0].title, 'Silkworm diets exp');
});

test('no time or date is ever made up, even when runs and changes carry moments', () => {
  const r = j(T.tasksOf(P.map(p => Object.assign({}, p, { at: Date.now() })), M, { planReady }));
  for (const t of [...r.today, ...r.attention, ...r.done]) { assert.equal(t.time, null); assert.equal(t.date, null); }
  assert.equal(r.next.length, 0);
});

test('stamp reminder: only for a ready experiment with a finished, unsealed plan; a sealed plan or an unfinished one gives none', () => {
  const sealed = pj('s', 'Sealed', { plan: { answers: { done: 1 }, sealed: { x: 1 } }, sheet: { csv: 'a', complete: true } });
  const unfinished = pj('u', 'Unfinished', { sheet: { csv: 'a', complete: true } });
  assert.equal(T.tasksOf([sealed, unfinished], M, { planReady }).attention.length, 0);
  assert.equal(T.tasksOf([P[1]], M, {}).attention.length, 0, 'no planReady given: nothing is guessed');
  assert.equal(T.tasksOf([P[1]], M, { planReady: () => { throw new Error('x'); } }).attention.length, 0, 'a failing check gives nothing');
});

test('a tick moves a task to done; other experiments of a project give their own tasks', () => {
  const two = pj('q', 'Two', { others: [{ id: 'q-e2', title: 'Second', plan: { answers: {}, sealed: { x: 1 } }, sheet: { csv: 'a' } }] });
  const r = j(T.tasksOf([two], M, { done: { 'q-e|finish': 1 } }));
  assert.deepEqual(r.today.map(t => t.key), ['q-e2|collect']);
  assert.deepEqual(r.done.map(t => [t.key, t.done]), [['q-e|finish', true]]);
});

test('kept settings: damaged values fall back to Today, Show done off, no ticks; prune keeps only live ticks', () => {
  for (const bad of [null, 'x', 5, [], { v: 2, view: 'next' }, { v: 1, view: 'week', showDone: 'yes', done: [] }, { v: 1, done: { ['k'.repeat(200)]: 1, a: true, b: 2 } }])
    assert.deepEqual(j(T.cleanSettings(bad)), { v: 1, view: 'today', showDone: false, done: {} });
  assert.deepEqual(j(T.cleanSettings({ v: 1, view: 'next', showDone: true, done: { 'a|run': 1 } })), { v: 1, view: 'next', showDone: true, done: { 'a|run': 1 } });
  store[T.KEY] = '{not json'; T._reset(); assert.equal(T.load().view, 'today');
  const s = T.cleanSettings({ v: 1, done: { 'p1-e|finish': 1, 'gone|run': 1 } });
  assert.deepEqual(j(T.prune(s, T.tasksOf(P, M, {}).today).done), { 'p1-e|finish': 1 });
});

test('the chip: first letters of the first two words; names from files are plain text', () => {
  assert.equal(T.initials('Metabolic health'), 'MH'); assert.equal(T.initials('zebrafish'), 'ZE'); assert.equal(T.initials('<img src=x>'), 'IS'); assert.equal(T.initials(''), '?');
});
