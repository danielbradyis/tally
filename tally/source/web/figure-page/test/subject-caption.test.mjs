// The figure page draws the open project's own datasheet (study.js): its labels, its groups, and the n the
// MIT License, Copyright (c) 2026 Daniel Brady.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { load, here, web } from './load.mjs';
import { unitRows } from '../../../../engine/results/units.mjs';

const { F, P, S, ctx } = load();
for (const f of [path.join(web, 'handover.js'), path.join(here, 'study.js'), path.join(here, 'figure-page.js')]) vm.runInContext(fs.readFileSync(f, 'utf8'), ctx, { filename: path.basename(f) });
const M = P.model, fromSheet = P.study.fromSheet, E = { unitRows };
const C = o => Object.entries(o).map(([name, cells]) => ({ name, cells }));
const L = (roles, sheet = {}) => ({ sheet: { layout: 'long', together: false, ...sheet }, cols: roles.map(r => (typeof r === 'string' ? { role: r } : r)) });
const plain = v => JSON.parse(JSON.stringify(v));
const words = c => c.map(x => x.text).join('');
const SILK = /silk|cocoon|larva|diet|leaf|blend|pellet|reared/i;

// Figure style job (2 Dec 2026): Daniel 2 Dec, "make sure the figures are all standard and consistent"; REMAINING row 5: the caption names the user's own subjects (plants, not "animals").
// The plan's word for the subject is used only where the title row gives none and a row is one unit.
const PLANTS = { Plant: ['P1', 'P2', 'P3', 'P4', 'P5', 'P6'], Treatment: ['Control', 'Control', 'Control', 'Fertiliser', 'Fertiliser', 'Fertiliser'], 'Height (cm)': ['10.1', '10.9', '9.8', '12.9', '13.8', '12.2'] };
test('caption: the dot is one of the plan subject (plants), not "one row of the datasheet"', () => {
  const s = fromSheet({ cols: C(PLANTS), labels: L(['id', 'given', 'measure']), engine: E, subject: { one: 'plant', many: 'plants' } });
  assert.equal(s.ok, true);
  const cap = words(M.draw(M.start(s).figures[0], s, F).caption);
  assert.match(cap, /Each dot is one plant \(n = 3 plants per group\)\./);
  assert.doesNotMatch(cap, /row of the datasheet|animal/);
});
test('caption: no subject known, the old wording stays (no invented word)', () => {
  const s = fromSheet({ cols: C(PLANTS), labels: L(['id', 'given', 'measure']), engine: E });
  assert.match(words(M.draw(M.start(s).figures[0], s, F).caption), /Each dot is one row of the datasheet/);
});
