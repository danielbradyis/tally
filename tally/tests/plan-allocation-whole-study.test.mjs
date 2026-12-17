// Job plan-novice l1k (11 Dec 2026): designs sized for the whole study (a straight line over given amounts, correlation, partial
// correlation: a.sizing.total equals a.sizing.perGroup) hold the study's total in perGroupFinal. The list spreads totalFinal over the
// groups as evenly as possible (ceil(totalFinal / k) each), never perGroupFinal once per group. Designs sized per group are unchanged.
// No browser: plan-allocation.js runs in Node with the real shared/allocation. Run from tally/: node --test tests/plan-allocation-whole-study.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const AL = require('../../shared/allocation/allocation.js');
let lastKey = null;
globalThis.OscailAllocation = Object.assign({}, AL, { makeKey: (...x) => (lastKey = AL.makeKey(...x)) });
globalThis.TALLY_T = { tr: (s, v) => String(s).replace(/\{(\w+)\}/g, (m, k) => (v && v[k] != null ? v[k] : m)) };
globalThis.UI = { el: (tag, attrs, ...kids) => ({ tag, attrs: attrs || {}, kids: kids.flat(Infinity).filter(Boolean), textContent: '', addEventListener() {}, replaceChildren() {} }) };
globalThis.TallyPlan = { groupsOf: a => a.groups || [], unitIsHolder: () => false, subj: () => ({ one: 'plot', many: 'plots' }), holderName: () => 'tray', render() {} };
require('../source/web/plan-allocation.js');
const P = globalThis.TallyPlanAllocation;
const AMOUNTS = ['0 g', '10 g', '20 g', '40 g'];
const project = a => ({ id: 'p' + Math.random(), name: 't', plan: { answers: a, sealed: false } });
const count = list => list.reduce((m, u) => ((m[u] = (m[u] || 0) + 1), m), {});

test('regression over 4 amounts, totalFinal 82: 82 to 84 units in all, equal across amounts', async () => {
  const a = { groups: AMOUNTS, flow: { answers: {} }, sizing: { design: 'regression', unit: 'subjects', perGroup: 73, total: 73, perGroupFinal: 82, totalFinal: 82 } };
  assert.equal(P.perGroup(a), 21);
  const p = project(a);
  const r = await P.make(p, { save() {} }, { method: 'blocked', order: 'balanced' });
  assert.ok(!r.error, r.error);
  const n = a.allocation.list.length;
  assert.ok(n >= 82 && n <= 84, `units ${n}`);
  assert.equal(new Set(a.allocation.list.map(x => x.id)).size, n, 'no unit repeated');
  const per = Object.values(count(lastKey.rows.map(x => x.group)));
  assert.equal(per.length, 4); assert.ok(Math.max(...per) - Math.min(...per) <= 0, 'equal across amounts: ' + per);
  assert.ok(!r.warnings.some(w => /room for/i.test(w)), 'no room note');
});

test('partial correlation and correlation spread their total too; per-group, paired and crossover designs are unchanged', () => {
  assert.equal(P.perGroup({ groups: ['A', 'B', 'C'], flow: { answers: {} }, sizing: { design: 'partial_cor', perGroup: 40, total: 40, perGroupFinal: 45, totalFinal: 45 } }), 15);
  assert.equal(P.perGroup({ groups: ['A', 'B'], flow: { answers: {} }, sizing: { design: 'correlation', perGroup: 29, total: 29, perGroupFinal: 33, totalFinal: 33 } }), 17);
  assert.equal(P.perGroup({ groups: ['A', 'B'], flow: { answers: {} }, sizing: { design: 'spearman', perGroup: 31, total: 31, perGroupFinal: 35, totalFinal: 35 } }), 18);   /* spearman is sized for the whole study too (review l1k) */
  assert.equal(P.perGroup({ groups: ['A', 'B', 'C'], flow: { answers: {} }, sizing: { design: 'anova', perGroup: 20, total: 60, perGroupFinal: 23, totalFinal: 69 } }), 23);
  assert.equal(P.perGroup({ groups: ['A', 'B'], flow: { answers: {} }, sizing: { design: 'groups', perGroup: 12, total: 24, perGroupFinal: 14, totalFinal: 28 } }), 14);
  /* paired: n pairs, one of each group in every pair, stored as perGroup = total = n: n per group, never split */
  assert.equal(P.perGroup({ groups: ['A', 'B'], flow: { answers: {} }, sizing: { design: 'paired', unit: 'pairs', perGroup: 44, total: 44, perGroupFinal: 49, totalFinal: 49 } }), 49);
  /* a crossover's routing stores N as perGroup and total: crossTotal deals with it, so perGroup is left as it was */
  assert.equal(P.perGroup({ groups: ['A', 'B'], flow: { answers: {} }, sizing: { design: 'crossover', perGroup: 20, total: 20, perGroupFinal: 22, totalFinal: 22 } }), 22);
});
