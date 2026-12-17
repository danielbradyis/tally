// Job plan-novice L1h: the allocation step never stops a walk. A layout too small grows or is left out (nothing dropped); one group
// (o_differs "no": one-sample, agreement, correlations) has nothing to share out, so the step says so in one sentence and is done.
// No browser. Run from tally/: node --test tests/plan-allocation-reach.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
globalThis.OscailAllocation = require('../../shared/allocation/allocation.js');
globalThis.OscailLayoutGrid = require('../../shared/layout-grid/layout-grid.js');
const fill = (s, v) => String(s).replace(/\{(\w+)\}/g, (m, k) => (v && v[k] != null ? v[k] : m));
globalThis.TALLY_T = { tr: fill };
function el(tag, attrs, ...kids) {
  const n = { tag, attrs: attrs || {}, kids: kids.flat(Infinity).filter(Boolean), value: '', textContent: (attrs && attrs.text) || '', addEventListener() {}, replaceChildren(...k) { this.kids = k.filter(Boolean); } };
  return n;
}
globalThis.UI = { el };
globalThis.TallyPlan = { groupsOf: a => a.groups || [], unitIsHolder: () => false, subj: () => ({ one: 'subject', many: 'subjects' }), holderName: () => 'cage', render() {} };
require('../source/web/plan-allocation.js');
const P = globalThis.TallyPlanAllocation;
const project = a => ({ id: 'p' + Math.random(), name: 't', plan: { answers: a, sealed: false, layoutShape: { layers: 1, rows: 3, cols: 4, rowStyle: 'letters', layerPrefix: 'Shelf' } } });
const ctx = { save() {} };
const walk = n => [n, ...(n.kids || []).flatMap(walk)];
const texts = n => walk(n).map(x => x.attrs && x.attrs.text).filter(Boolean).join(' | ');

test('more units than the saved layout can ever hold: allocated without the layout, every unit kept', async () => {
  const p = project({ groups: ['A', 'B'], n: 128, sizing: { perGroupFinal: 128 }, layout: { layers: 1, rows: 3, cols: 4, cells: {}, groups: [] }, flow: { choice: null, answers: {} } });
  const r = await P.make(p, ctx, { method: 'blocked', order: 'balanced', useLayout: true });
  assert.ok(!r.error, r.error);
  assert.equal(p.plan.answers.allocation.list.length, 256);
  assert.ok(!p.plan.answers.allocation.layoutShape, 'no layout picture when it cannot hold them');
  assert.match(r.warnings.join(' '), /240/);
});

test('units that fit by growing the layout still use it', async () => {
  const p = project({ groups: ['A', 'B'], n: 60, sizing: { perGroupFinal: 60 }, flow: { choice: null, answers: {} } });
  const r = await P.make(p, ctx, { method: 'blocked', order: 'balanced', useLayout: true });
  assert.ok(!r.error, r.error);
  assert.equal(p.plan.answers.allocation.list.length, 120);
  assert.ok(p.plan.answers.allocation.layoutShape.layers >= 10);
});

test('one group: nothing to share out, said once, and nothing blocks the seal', async () => {
  const a = { groups: [], n: 34, flow: { choice: null, answers: { o_differs: { id: 'no' } } } };
  assert.equal(P.noGroups(a), true);
  const s = P.section(project(a), ctx, null);
  const t = texts(s);
  assert.match(t, /one group/i);
  assert.ok(!walk(s).some(x => x.attrs && x.attrs['data-act'] === 'allocate'), 'no allocate button');
  assert.equal(P.sealBlock(a), '');
  assert.deepEqual(P.sealItems(a), []);
  const r = await P.make(project(a), ctx, { method: 'blocked', order: 'balanced' });
  assert.ok(r.error && !/at least two groups/.test(r.error), r.error);
});

test('a correlation (two measures on each subject) is one group, not 2 x n places', () => {
  const a = { groups: ['Height', 'Weight'], n: 128, sizing: { perGroupFinal: 128 }, flow: { choice: null, answers: { o_differs: { id: 'no' } } } };
  assert.equal(P.noGroups(a), true);
  assert.ok(!walk(P.section(project(a), ctx, null)).some(x => x.attrs && x.attrs['data-act'] === 'allocate'));
});

test('two real groups are not "one group"', () => {
  assert.equal(P.noGroups({ groups: ['A', 'B'], flow: { answers: { o_differs: { id: 'yes' } } } }), false);
});
