// Job trial-panel (28 Nov 2026), job 5 of docs/jobs/full-picture/PAGE.md section 5, without a page: a question the
// title row already answers is never asked, and is still asked when the title row does not answer it
// (docs/jobs/trial-panel/CUTS.md). Nested data (Checking work 4): larvae in cages with the ID read from the title
// row still give 8 cages, and with no column saying the cage, a refusal, never 40 larvae. All data are invented.
// Run from tally/: node --test tests/trial-panel.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const here = path.dirname(fileURLToPath(import.meta.url)), tally = path.join(here, '..'), web = path.join(tally, 'source', 'web');
const store = new Map();
const ctx = vm.createContext({ console, localStorage: { getItem: k => (store.has(k) ? store.get(k) : null), setItem: (k, v) => { store.set(k, String(v)); } } });
ctx.globalThis = ctx;
ctx.UI = { el: () => ({}) };
for (const f of ['stats.js', 'data.js', 'i18n.js', 'sheet.js', 'grid.js', 'panel.js']) vm.runInContext(fs.readFileSync(path.join(web, f), 'utf8'), ctx, { filename: f });
const { TallySheet: X, Grid: G, TallyPanel: P } = ctx;
const C = P.columns, j = v => JSON.parse(JSON.stringify(v));
const require = createRequire(import.meta.url);
const H = require(path.join(web, 'handover.js'));
const { load } = await import('../engine/results/index.mjs'), { unitRows } = await import('../engine/results/units.mjs');
const A = await load(), ENG = { unitRows: A.unitRows || unitRows };

function pasted(o, rows = 45) {
  const t = { name: 't', rows, cols: Array.from({ length: Object.keys(o).length }, (_, i) => ({ name: `Column ${i + 1}`, cells: new Array(rows).fill('') })) };
  G._bind({ table: () => t, setTable: () => {}, changed: () => {}, columnsChanged: () => {}, say: () => {} }); G.reset();
  const names = Object.keys(o);
  G.paste([names.join('\t'), ...o[names[0]].map((_, r) => names.map(n => o[n][r]).join('\t'))].join('\n'));
  return t;
}
const mice = () => ({ Mouse: Array.from({ length: 12 }, (_, i) => 'M' + (i + 1)), Group: Array.from({ length: 12 }, (_, i) => (i < 6 ? 'Control' : 'Treated')), 'Weight (g)': Array.from({ length: 12 }, (_, i) => String(20 + (i % 6) * 0.7 + (i < 6 ? 0 : 3))) });
function larvae() {
  const o = { Larva: [], Diet: [], Cage: [], 'Mass (mg)': [] };
  ['Leaf', 'Pellet'].forEach((diet, d) => { for (let c = 0; c < 4; c++) for (let i = 0; i < 5; i++) {
    o.Larva.push(`${diet[0]}${c + 1}-${i + 1}`); o.Diet.push(diet); o.Cage.push(`${diet[0]}${c + 1}`); o['Mass (mg)'].push(String(100 + 12 * d + 3 * c - 2 * d * c + ((i * 7 + c * 3 + d) % 5) * 0.5));
  } });
  return o;
}
const FACTS = { answers: { o_differs: { id: 'yes' }, o_given: 'Group' } };
const roles = t => j(C.labelsOf(t).cols.slice(0, t.cols.length).map(c => c.role));
const sheetOf = t => ({ cols: t.cols.map(c => ({ name: c.name, cells: c.cells.slice(0, t.rows) })), labels: H.forSheet(j(X.metaOf(t))) });
const build = t => H.build(Object.assign(sheetOf(t), { chosen: { id: 'welch', factors: 'one' }, options: {}, engine: ENG }));

test('the ID column (C4): not labelled in the title row, it is asked; labelled "holds the ID" on one column, it is never asked and that column is the ID column; labelled on two columns, it is asked', () => {
  let t = pasted(mice()); C.setRole(t, 2, 'measure', true);
  assert.ok(C.steps(t, {}, FACTS).includes('C4'), 'no label: asked');
  assert.equal(C.titled(t, 'id', 'id'), -1);
  X.setLabel(t, 0, 'holds', 'id');
  const o = C.steps(t, {}, FACTS);
  assert.ok(!o.includes('C4'), 'the title row says it: not asked');
  assert.deepEqual(roles(t).slice(0, 3), ['id', 'none', 'measure'], 'the labelled column is the ID column');
  assert.equal(C.check(t, { C11: 'no' }, FACTS).open !== 'C4', true, 'and it is never the open question');
  X.setLabel(t, 1, 'holds', 'id');
  assert.ok(C.steps(t, {}, FACTS).includes('C4'), 'two columns labelled as the ID: asked');
  /* a label on a column that holds nothing settles nothing */
  t = pasted(Object.assign(mice(), { Empty: new Array(12).fill('') })); C.setRole(t, 2, 'measure', true);
  X.setLabel(t, 3, 'holds', 'id');
  assert.ok(C.steps(t, {}, FACTS).includes('C4'), 'an empty column labelled as the ID: asked');
  /* a column already used as the measurement is never taken as the ID */
  t = pasted(mice()); C.setRole(t, 2, 'measure', true); X.setLabel(t, 2, 'holds', 'id');
  assert.ok(C.steps(t, {}, FACTS).includes('C4'));
  assert.deepEqual(roles(t).slice(0, 3), ['none', 'none', 'measure']);
});

test('"What is it called?" (o_given): answered by the title of the one column the title row says holds the group, units in brackets left off; no such label, or two: nothing is answered for the user; whether anything was given (o_differs) is never read from a label', () => {
  const t = pasted(mice()); C.setRole(t, 2, 'measure', true);
  assert.deepEqual(j(C.titleAnswers(t)), {}, 'no label: the question is asked');
  X.setLabel(t, 1, 'holds', 'group');
  assert.deepEqual(j(C.titleAnswers(t)), { o_given: 'Group' });
  assert.equal('o_differs' in C.titleAnswers(t), false);
  X.setLabel(t, 0, 'holds', 'group');
  assert.deepEqual(j(C.titleAnswers(t)), {}, 'two group columns: the question is asked');
  /* the group column is the labelled one, whatever name was typed earlier */
  const u = pasted(Object.assign(mice(), { Sex: Array.from({ length: 12 }, (_, i) => (i % 2 ? 'F' : 'M')) })); C.setRole(u, 2, 'measure', true); C.setRole(u, 0, 'id');
  assert.equal(C.findGiven(u, { answers: { o_differs: { id: 'yes' }, o_given: 'Sex' } }), 3, 'before: the typed name finds the column');
  X.setLabel(u, 1, 'holds', 'group');
  assert.equal(C.findGiven(u, { answers: { o_differs: { id: 'yes' }, o_given: 'Sex' } }), 1, 'the title row says first');
});

test('the sort of number (o_kind): answered by the title row\'s label on the first measurement column; without it nothing is answered', () => {
  const t = pasted(mice()); C.setRole(t, 2, 'measure', true);
  assert.equal('o_kind' in C.titleAnswers(t), false);
  X.setLabel(t, 2, 'sort', 'count');
  assert.deepEqual(j(C.titleAnswers(t).o_kind), { id: 'count' });
  X.setLabel(t, 2, 'sort', 'not a sort');
  assert.notDeepEqual(j(C.titleAnswers(t).o_kind), { id: 'not a sort' }, 'only the six sorts the label offers');
});

test('nested data (Checking work 4): larvae in cages with the ID read from the title row: 8 cages are the units, never 40 larvae; with no column saying the cage, nothing is run', () => {
  const t = pasted(larvae()); C.setRole(t, 3, 'measure', true);
  X.setLabel(t, 0, 'holds', 'id'); X.setLabel(t, 1, 'holds', 'group');
  const F = { answers: { o_differs: { id: 'yes' }, o_given: 'Diet', o_reach: { id: 'shared' } }, always: true, groups: true, ans: {} };
  const o = C.steps(t, {}, F);
  assert.ok(!o.includes('C4') && o.includes('C12'), 'the ID is not asked; who shared still is: ' + o.join(' '));
  /* they shared and no column says which cage yet: refused, never 40 */
  C.labelsOf(t).sheet.together = true; C.engineInto(t, F);
  let r = build(t);
  assert.deepEqual([r.ok, r.reason, r.detail], [false, 'label_missing', 'holder']);
  C.ownHolder(t, 2); C.engineInto(t, F);
  assert.deepEqual(roles(t).slice(0, 4), ['id', 'given', 'holder', 'measure']);
  r = build(t);
  assert.deepEqual([r.ok, r.unit.level, r.unit.n, r.unit.rows], [true, 'holder', 8, 40]);
  const rb = C.readback(t);
  assert.deepEqual([rb.n, rb.k, j(rb.groups.map(g => g.count))], [40, 8, [4, 4]], 'the read-back counts the cages');
});
