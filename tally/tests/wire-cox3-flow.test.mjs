// Job wiring-followups (5 Dec 2026): the cox3 plan the question flow makes runs as chosen. The walk (tools/walk33/walk-tests.mjs, case
// cox3) found it refused twice: the family's plans() and the hand-over (labels_and_choice_disagree, column_to_allow_for) both counted the
// third factor, which the chooser passes as a block (factor: true; in the saved plan, the blockRoles entry whose col f3 names), as
// something to allow for. Real blocking (something allowed for) is still refused. Numbers: the engine on the hand-over's input equals the
// engine on the reference's own columns (engine/results/test/threefactor.test.mjs, R survival::coxph).
// Run from tally/: node --test tests/wire-cox3-flow.test.mjs. MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { CASES, COX } from './wire-three-data.mjs';
import { load } from '../engine/results/index.mjs';
const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const web = f => path.join(here, '..', 'source', 'web', f);
for (const f of ['stats.js', 'i18n.js', 'data.js', 'sheet.js', 'arrive.js']) require(web(f));
for (const f of ['font-metrics.js', 'core.js', 'presets.js', 'model.js', 'points.js', 'draw.js', 'graphs.js', 'graphs-more.js', 'graphs-extra.js', 'figure.js', 'compact-grid.js', 'panel.js']) require(web('figures/' + f));
require(web('engine-adapter.js'));
const Reg = require(web('families/registry.js'));
for (const f of ['coxfactors.js']) require(web('families/' + f));

/* the cox3 choice of the three-question route (choice.js line 736): the third factor as blocks: [blk3] */
const COX3 = { id: 'cox3', name: 'Cox model with all three questions and every interaction (hazard ratios)', k: 2, factors: 'three', f2: 'second', f3: 'sex', blocks: [{ col: 'sex', label: 'sex', sex: true, factor: true }] };
test('cox3: the third factor is not a block; something allowed for still refuses', () => {
  const F = Reg.of('cox3');
  assert.equal(F.plans(COX3, ['ctl', 'trt']), true);
  assert.equal(F.plans(Object.assign({}, COX3, { blocks: [] }), ['ctl', 'trt']), true);
  assert.equal(F.plans(Object.assign({}, COX3, { blocks: COX3.blocks.concat({ col: 'batch', label: 'the batch' }) }), ['ctl', 'trt']), false);
  assert.equal(F.plans(Object.assign({}, COX3, { blocks: [{ col: 'batch', label: 'the batch' }] }), ['ctl', 'trt']), false);
  assert.equal(F.plans(Object.assign({}, COX3, { blocks: true }), ['ctl', 'trt']), false);
  /* the same choice as the plan keeps it (qflow.js chosen): blocks as a count, blockRoles without the factor flag */
  const kept = Object.assign({}, COX3, { blocks: 1, blockRoles: [{ col: 'sex', role: 'sex' }] });
  assert.equal(F.plans(kept, ['ctl', 'trt']), true);
  assert.equal(F.plans(Object.assign({}, kept, { blocks: 2, blockRoles: kept.blockRoles.concat({ col: 'repeat', role: 'block' }) }), ['ctl', 'trt']), false);
  assert.equal(F.plans(Object.assign({}, kept, { factors: 'two', f3: null }), ['ctl', 'trt']), false);
});

/* the saved choice, as the walk's plan holds it (qflow.js chosen) */
const SAVED = { id: 'cox3', name: COX3.name, k: 2, follow: null, factors: 'three', summary: null, start: false, blocks: 1, f2: 'second', f3: 'sex', blockRoles: [{ col: 'sex', role: 'sex' }], cluster: false, controlNamed: true };
test('cox3 hand-over: the third factor is a column to compare, not one to allow for; the numbers are the reference\'s', async () => {
  const H = require(web('handover.js')), A = await load(), c = CASES.cox3();
  const labels = { cols: c.roles, sheet: { layout: 'long', differs: 'given', together: false } };
  const b = H.build({ cols: c.cols, labels, chosen: SAVED, options: { order: c.order, control: c.order[0] }, engine: A });
  assert.equal(b.ok, true, b.reason);
  const d = COX.data, ref = await A.cox3({ A: d.A, B: d.B, C: d.C, y: d.t, e: d.e }, { response: 'y', factor: 'A', by: ['B', 'C'], control: COX.control, eachLevel: !!COX.eachLevel, event: 'e' });
  const got = await A.cox3(b.input, b.options);
  assert.equal(got.ok, true);
  got.test.rows.forEach((r, i) => { assert.ok(Math.abs(r.value - ref.test.rows[i].value) < 1e-9, 'LR of row ' + i); assert.ok(Math.abs(r.p - ref.test.rows[i].p) < 1e-12, 'P of row ' + i); });
  /* something allowed for besides the three factors: still refused */
  const more = Object.assign({}, SAVED, { blocks: 2, blockRoles: SAVED.blockRoles.concat({ col: 'repeat', role: 'block' }) });
  const r2 = H.build({ cols: c.cols, labels, chosen: more, options: { order: c.order, control: c.order[0] }, engine: A });
  assert.equal(r2.ok, false); assert.equal(r2.reason, 'labels_and_choice_disagree'); assert.equal(r2.detail.missing, 'column_to_allow_for');
  /* only two columns to compare: refused, as for the two-factor form */
  const two = { cols: c.cols, labels: { cols: c.roles.map((x, j) => (j === 3 ? { role: 'none' } : x)), sheet: labels.sheet } };
  const r3 = H.build(Object.assign(two, { chosen: SAVED, options: { order: c.order, control: c.order[0] }, engine: A }));
  assert.equal(r3.ok, false); assert.equal(r3.detail && r3.detail.missing, 'column_to_compare');
});
