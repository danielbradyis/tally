// Plan-novice L3c (10 Dec 2026): the additive model (groups with blocks, no interaction) is sized as the comparison of the treatment factor,
// and the one convention a.sizing records is the table value or planning value, not the losses allowance (QUESTIONS.md, 2026-12-10 plan-novice).
// plan-routing.js loaded with stubs. Run: node --test tests/plan-routing-additive.test.mjs   MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
const code = fs.readFileSync(path.join(here, '..', 'source', 'web', 'plan-routing.js'), 'utf8');
function load() {
  const g = { UI: { el: () => ({}) }, TALLY_T: { tr: s => s }, TallyPlan: { unitIsHolder: () => false, groupsOf: a => a.groups || [] }, TallySizing: { numOf: Number } };
  g.globalThis = g; vm.createContext(g); vm.runInContext(code, g);
  return g.TallyRouting;
}
const plan = (k, extra = {}) => ({ groups: Array.from({ length: k }, (_, i) => 'G' + i), flow: { choice: { id: 'additive', k, blocks: 2, ...extra }, answers: {} } });

test('additive, two groups: sized as the one comparison of the treatment factor', () => {
  const r = load().routeOf(plan(2), { id: 'additive', k: 2 });
  assert.ok(r, 'a route');
  assert.equal(r.design, 'anova'); assert.equal(r.k, 2); assert.equal(r.mult, 'omnibus');
});

test('additive, three groups: every pair, as the several-group comparison', () => {
  const r = load().routeOf(plan(3), { id: 'additive', k: 3 });
  assert.equal(r.design, 'anova'); assert.equal(r.mult, 'holm'); assert.equal(r.pairs, 3);
});

test('additive, each against a control: the many-against-one route', () => {
  const r = load().routeOf(plan(4, { follow: 'control', controlNamed: true }), { id: 'additive', k: 4 });
  assert.equal(r.design, 'many_vs_control');
});

test('the recorded convention is the table or planning value, never the losses allowance when another applies', () => {
  const R = load();
  assert.equal(typeof R.primaryConv, 'function');
  const loss = { what: 'loss', value: 10 }, sd = { what: 'sd', value: 4 };
  assert.equal(R.primaryConv([loss, sd]).what, 'sd');
  assert.equal(R.primaryConv([sd, loss]).what, 'sd');
  assert.equal(R.primaryConv([loss]).what, 'loss');
  assert.equal(R.primaryConv([]), null);
});
