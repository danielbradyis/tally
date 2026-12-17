// MIT License, Copyright (c) 2026 Daniel Brady.
// The report's data comes from the hand-over's analysis ledger (handover.js ledgerOf), never recounted (audit Stops 1 to 3).
// Run from tally/: node --test tests/ledger-report-page.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { load } from '../engine/results/index.mjs';
import { reportContext, WEB } from './result-registry-render.mjs';

const A = await load();
async function rep({ cols, roles, sheet, marks, test: tid, groups, holds, extra }) {
  const rctx = reportContext(WEB);
  const t = { rows: cols[0].cells.length, cols, meta: { cols: holds || roles.map(r => ({ holds: r === 'id' ? 'ID' : r === 'given' ? 'Group' : 'Measurement' })) } };
  const left = marks.map(m => ({ row: m.row, col: m.col, why: m.text, text: m.text }));
  const labels = { cols: roles.map(role => ({ role })), sheet: Object.assign({ left }, sheet) };
  rctx.TallyHandover = Object.assign({}, rctx.TallyHandover, { forSheet: () => labels });
  rctx.TallyPlan = { subj: () => ({ one: 'mouse', many: 'mice' }) };
  const X = { mark: (tb, r, j) => { const m = marks.find(q => q.row === r && q.col === j); return m ? { kind: 'out', text: m.text } : null; }, decimals: () => 2, plural: w => (w.endsWith('s') ? w : w + 's') };
  const p = { id: 'p', name: 'P', plan: { answers: Object.assign({ org: 'mouse', groups }, extra || {}), sealed: null }, result: { ok: true, planned: { id: tid, test: tid, control: '' }, primary: { test: tid, result: { ok: true } } } };
  return rctx.TallyReport.compute(t, p, A, rctx.TallyEngineAdapter, X);
}
const ids = Array.from({ length: 12 }, (_, i) => 'M' + (i + 1)), grp = [...Array(6).fill('A'), ...Array(6).fill('B')];
const w = ids.map((_, i) => String(20 + i * 0.7 + (i >= 6 ? 3 : 0)));
const nums = c => Array.from(c.results[c.plan.measures[0].key].input.groups, g => g.values.length);

test('Stop 1: a mark on the Group cell leaves the unit out; 12 entered, 5 + 6 analysed, reason and why from the ledger', async () => {
  const c = await rep({ cols: [{ name: 'Mouse', cells: ids }, { name: 'Group', cells: grp }, { name: 'Weight (g)', cells: w }], roles: ['id', 'given', 'measure'], sheet: { layout: 'long', together: false }, marks: [{ row: 1, col: 1, text: 'invalid assignment' }], test: 'welch', groups: ['A', 'B'] });
  assert.equal(c.reason, undefined, String(c.reason));
  assert.equal(c.data.entered, 12);
  assert.deepEqual(nums(c), [5, 6]);
  const L = c.data.ledgers[c.plan.measures[0].key];
  assert.equal(L.entered, 12);
  assert.equal(L.analysed, 11);
  assert.equal(c.data.leftOut.length, 1);
  const o = c.data.leftOut[0];
  assert.equal(o.id, 'M2');
  assert.equal(o.group, 'A');
  assert.equal(o.reason, 'invalid assignment');
  assert.equal(o.why, 'excluded');
  assert.equal(o.entirely, true);
  assert.equal(c.data.ledgerWarnings, undefined);
});

test('Stop 2: each outcome has its own ledger, in both column orders', async () => {
  const len = ids.map((_, i) => (i >= 8 ? '' : String(5 + i * 0.3 + (i >= 6 ? 1 : 0))));
  const w2 = w.map((v, i) => (i === 1 ? '' : v));
  for (const order of [0, 1]) {
    const mc = [{ name: 'Weight (g)', cells: w2 }, { name: 'Length (cm)', cells: len }];
    if (order) mc.reverse();
    const c = await rep({ cols: [{ name: 'Mouse', cells: ids }, { name: 'Group', cells: grp }, ...mc], roles: ['id', 'given', 'measure', 'measure'], sheet: { layout: 'long', together: false }, marks: [], test: 'welch', groups: ['A', 'B'] });
    assert.equal(c.reason, undefined, String(c.reason));
    const by = {};
    for (const m of c.plan.measures) by[m.name] = c.data.ledgers[m.key];
    const pg = L => Array.from(L.perGroup, g => g.analysed);
    assert.deepEqual(pg(by.Weight), [5, 6], 'order ' + order);
    assert.deepEqual(pg(by.Length), [6, 2], 'order ' + order);
    assert.equal(c.data.entered, 12);
    assert.equal(c.data.entered, c.data.ledgers[c.plan.measures[0].key].entered);
  }
});

test('Stop 3: paired wide, one incomplete and one excluded unit, counted once each; 12 entered, 10 analysed', async () => {
  const bx = ids.map((_, i) => String(10 + i)), ay = ids.map((_, i) => (i === 1 ? '' : String(12 + i * 1.1)));
  const c = await rep({ cols: [{ name: 'Mouse', cells: ids }, { name: 'Before', cells: bx }, { name: 'After', cells: ay }], roles: ['id', 'measure', 'measure'], sheet: { layout: 'wide', paired: true, together: false }, marks: [{ row: 2, col: 1, text: 'failed QC' }], test: 'pairedt', groups: ['Before', 'After'] });
  assert.equal(c.reason, undefined, String(c.reason));
  assert.equal(c.data.entered, 12);
  const L = c.data.ledgers[c.plan.measures[0].key];
  assert.equal(L.analysed, 10);
  assert.equal(L.omitted.incomplete, 1);
  assert.equal(L.omitted.excluded, 1);
  const by = Object.fromEntries(c.data.leftOut.map(x => [x.id, x]));
  assert.equal(by.M2.why, 'incomplete');
  assert.equal(by.M2.entirely, false);
  assert.equal(by.M3.why, 'excluded');
  assert.equal(by.M3.reason, 'failed QC');
  assert.equal(by.M3.entirely, true);
  assert.equal(c.data.leftOut.length, 2);
});

test('Nested cages: data.entered and data.ledgers agree with the report numbers (8 cages, 40 animals, 39 measured)', async () => {
  const sizes = [['C1', 'A', 3], ['C2', 'A', 5], ['C3', 'A', 6], ['C4', 'A', 5], ['C5', 'B', 4], ['C6', 'B', 5], ['C7', 'B', 7], ['C8', 'B', 5]];
  const aid = [], cages = [], arms = [], ys = [];
  let idx = 0;
  for (const [cg, arm, n] of sizes) for (let i = 0; i < n; i++) { idx++; aid.push('A' + idx); cages.push(cg); arms.push(arm); ys.push(idx === 2 ? '' : String(10 + (arm === 'B' ? 3 : 0) + (idx % 5) * 0.4)); }
  const c = await rep({ cols: [{ name: 'Animal', cells: aid }, { name: 'Cage', cells: cages }, { name: 'Group', cells: arms }, { name: 'Weight (g)', cells: ys }], roles: ['id', 'holder', 'given', 'measure'],
    sheet: { layout: 'long', together: true }, marks: [], test: 'welch', groups: ['A', 'B'], holds: [{ holds: 'ID' }, { holds: 'Holder', one: 'cage', many: 'cages' }, { holds: 'Group' }, { holds: 'Measurement', unit: 'g' }], extra: { holder: 'cage', share: 'yes' } });
  assert.equal(c.reason, undefined, String(c.reason));
  const L = c.data.ledgers[c.plan.measures[0].key];
  assert.equal(c.data.entered, 8);
  assert.equal(c.data.entered, L.entered);
  assert.equal(c.plan.nested.gaps.entered, L.entered);
  assert.equal(L.analysed, 8);
  assert.ok(L.subunits, 'the animals inside the cages are counted as sub-units');
  assert.equal(L.subunits.entered, 40);
  assert.equal(L.subunits.analysed, 39);
  assert.equal(c.plan.nested.gaps.planned, L.subunits.entered);
  assert.equal(c.plan.nested.gaps.analysed, L.subunits.analysed);
});
