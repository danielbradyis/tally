// Plan-novice L3f (10 Dec 2026): which design routeOf names for two measures, so the regression and partial correlation routes stay reachable
// only where the question set asks for them (QUESTIONS.md, 2026-12-10 plan-novice L3f). plan-routing.js loaded with stubs.
// Run: node --test tests/plan-routing-fixes.test.mjs   MIT License, Copyright (c) 2026 Daniel Brady.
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
const plan = (choice, answers = {}) => ({ groups: ['A', 'B'], flow: { choice: { id: 'pearson', k: 1, blocks: 0, ...choice }, answers } });
const an = { id: 'pearson', k: 1 };

test('two measures with something given at more than one amount: regression', () => {
  const r = load().routeOf(plan({}, { o_differs: { id: 'yes' }, o_amounts: { id: 'amounts' } }), an);
  assert.equal(r.design, 'regression'); assert.equal(r.p, 1);
});

test('two measures with a covariate allowed for: partial correlation', () => {
  const r = load().routeOf(plan({ blocks: 2 }), an);
  assert.equal(r.design, 'partial_cor'); assert.equal(r.q, 2);
});

test('two measures with nothing given and nothing allowed for: left to the plain correlation of plan-seal.js (no route here)', () => {
  assert.equal(load().routeOf(plan({}, { o_differs: { id: 'no' } }), an), null);
});
