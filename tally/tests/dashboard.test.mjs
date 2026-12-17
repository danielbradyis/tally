// Job dashboard-build, step 1 (1 Dec 2026): the dashboard model (status words, order, move, timeline, saved choices).
// Run from tally/: node --test tests/dashboard.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const ctx = { localStorage: { getItem: () => null, setItem() {} } }; ctx.globalThis = ctx;
vm.runInNewContext(fs.readFileSync(path.join(here, '..', 'source', 'web', 'dashboard.js'), 'utf8'), ctx);
const M = ctx.TallyDash.model;
const DAY = 86400000, j = x => JSON.parse(JSON.stringify(x));   // objects made in the vm context have another prototype

test('statuses are the four and no more; the first experiment is the project\'s own fields', () => {
  const p = { id: 'p1', name: 'A', title: 'First', plan: { answers: {}, sealed: null }, sheet: null, result: null, runs: [], experiment: 'e1', others: [{ id: 'e2', title: 'Second', plan: { answers: {}, sealed: { x: 1 } }, sheet: { csv: 'a', complete: true } }, { id: 'e3', title: 'Third', runs: [{ at: '2026-11-01T00:00:00Z', test: 'welch' }] }] };
  const ex = M.experiments(p);
  assert.deepEqual(j(ex.map(e => e.title)), ['First', 'Second', 'Third']);
  assert.deepEqual(j(ex.map(M.statusOf)), ['draft', 'ready', 'result']);
  assert.equal(M.statusOf({ plan: { sealed: {} }, sheet: { csv: 'a' } }), 'collecting');
  assert.equal(M.statusOf({ plan: {}, example: 'silkdiets' }), 'collecting');
  assert.equal(M.nextOf('draft'), 'finish'); assert.equal(M.nextOf('ready'), 'run'); assert.equal(M.nextOf('result'), null);
});

test('order: pinned first, then the person\'s own order, then last changed; Move up and down hold', () => {
  const l = [{ id: 'a', at: 3 }, { id: 'b', at: 2 }, { id: 'c', at: 1 }], pr = M.cleanPrefs(null);
  assert.deepEqual(j(M.ordered(l, pr).map(p => p.id)), ['a', 'b', 'c']);
  pr.pins = ['c']; assert.deepEqual(j(M.ordered(l, pr).map(p => p.id)), ['c', 'a', 'b']);
  pr.pins = []; assert.equal(M.move(M.ordered(l, pr), 'a', 1, pr), true);
  assert.deepEqual(j(M.ordered(l, pr).map(p => p.id)), ['b', 'a', 'c']);
  assert.equal(M.move(M.ordered(l, pr), 'b', -1, pr), false, 'the first cannot go up');
  assert.equal(M.moveBefore(M.ordered(l, pr), 'c', 'b', pr), true);
  assert.deepEqual(j(M.ordered(l, pr).map(p => p.id)), ['c', 'b', 'a']);
  assert.equal(M.moveBefore(M.ordered(l, pr), 'c', 'zz', pr), false);
});

test('timeline: one fixed lane; a day shows at most two dots then +n; past and today marked; the lane never grows', () => {
  const now = Date.parse('2026-12-01T10:00:00'), ps = [];
  for (let i = 0; i < 5; i++) ps.push({ id: 'p' + i, name: 'P' + i, at: now - 3600000 });
  ps.push({ id: 'old', name: 'Old', at: now - 40 * DAY, runs: [{ at: new Date(now - 2 * DAY).toISOString() }] });
  const days = M.timeline(ps, now, () => '#000');
  assert.equal(days.length, 28 + 21 + 1);
  const today = days.find(d => d.today); assert.equal(today.shown.length, 2); assert.equal(today.more, 3);
  assert.equal(days.filter(d => d.dots.some(x => x.id === 'old')).length, 1, 'a change 40 days ago is outside the lane; its run is inside');
  assert.ok(days.filter(d => d.monday).every(d => new Date(d.t).getDay() === 1));
});

test('saved choices are checked field by field; damaged ones are dropped', () => {
  const d = M.cleanPrefs({ v: 1, view: 'x', show: { status: 'yes', next: false }, pins: ['a', 5, 'b'], size: { a: 'L', b: 'XL' }, colour: { a: 2, b: 99 }, markers: { e1: { shape: 3, colour: 1 }, e2: { shape: 99, colour: 1 } }, last: { id: 'p', page: 'plan' } });
  assert.equal(d.view, 'cards'); assert.equal(d.show.status, true); assert.equal(d.show.next, false); assert.equal(d.show.result, false);
  assert.deepEqual(j(d.pins), ['a', 'b']); assert.deepEqual(j(d.size), { a: 'L' }); assert.deepEqual(j(d.colour), { a: 2 }); assert.deepEqual(Object.keys(d.markers), ['e1']);
  assert.deepEqual(j(d.last), { id: 'p', page: 'plan' });
  assert.deepEqual(j(M.cleanPrefs('junk').pins), []);
});

test('when: today, yesterday, then the date', () => {
  const tr = s => s, now = Date.parse('2026-12-01T10:00:00');
  assert.equal(M.when(now - 1000, now, tr), 'Today'); assert.equal(M.when(now - DAY, now, tr), 'Yesterday');
  assert.equal(M.when(Date.parse('2026-11-20T10:00:00'), now, tr), '20 Nov');
});
