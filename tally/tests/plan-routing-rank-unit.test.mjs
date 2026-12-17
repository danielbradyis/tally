// Plan-novice L6c (10 Dec 2026): a two-group rank plan is sized per holder only when the holder is the unit. The novice walk found a
// rank plan whose subjects were "not sure" about sharing a container sized as 41 holders per group (the Plan's subjects-per-holder
// alone was sent as m). plan-routing.js planFor, loaded with stubs. Run: node --test tests/plan-routing-rank-unit.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
const code = fs.readFileSync(path.join(here, '..', 'source', 'web', 'plan-routing.js'), 'utf8');

function load(holder) {
  const g = { UI: { el: () => ({}) }, TALLY_T: { tr: s => s }, TallyPlan: { unitIsHolder: () => holder }, TallySizing: { numOf: Number } };
  g.globalThis = g; vm.createContext(g); vm.runInContext(code, g);
  return g.TallyRouting;
}
const state = { difference: { v: '', ns: true }, sd: { v: '', ns: true }, loss: { v: '', ns: true } };

test('rank2, subjects the unit, a.per set: no m sent, so the size counts subjects', () => {
  const o = load(false).planFor({ design: 'rank2', k: 2 }, { per: '4' }, ['difference', 'sd', 'loss'], state);
  assert.equal(o.m, undefined); assert.equal(o.unit, undefined);
});

test('rank2, the holder the unit: m is the Plan\'s subjects per holder', () => {
  const o = load(true).planFor({ design: 'rank2', k: 2 }, { per: '4' }, ['difference', 'sd', 'loss'], state);
  assert.equal(o.m, 4); assert.equal(o.unit, 'holders');
});

test('nested keeps m from the Plan whatever the stub says', () => {
  const o = load(false).planFor({ design: 'nested', k: 2 }, { per: '4' }, ['difference', 'sd', 'icc', 'loss'], { ...state, icc: { v: '', ns: true } });
  assert.equal(o.m, 4);
});
