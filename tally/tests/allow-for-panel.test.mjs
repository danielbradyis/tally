// Job allow-for (6 Dec 2026), the right panel without a page: C31 asks of each column beside the one compared whether it is only taken into
// account, only when the question flow said to take something into account; C32 asks the order of a score typed as words. The labels the
// panel writes survive a save (sheet.js cleanLabels) and reach the hand-over. All data are invented.
// Run from tally/: node --test tests/allow-for-panel.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url)), web = path.join(here, '..', 'source', 'web');
const store = new Map();
const ctx = vm.createContext({ console, localStorage: { getItem: k => (store.has(k) ? store.get(k) : null), setItem: (k, v) => { store.set(k, String(v)); } } });
ctx.globalThis = ctx;
ctx.UI = { el: () => ({}) };
for (const f of ['stats.js', 'data.js', 'i18n.js', 'sheet.js', 'grid.js', 'panel.js']) vm.runInContext(fs.readFileSync(path.join(web, f), 'utf8'), ctx, { filename: f });
const { TallySheet: X, Grid: G, TallyPanel: P } = ctx, C = P.columns, j = v => JSON.parse(JSON.stringify(v));
function pasted(o) {
  const rows = o[Object.keys(o)[0]].length + 5, t = { name: 't', rows, cols: Array.from({ length: Object.keys(o).length }, (_, i) => ({ name: `Column ${i + 1}`, cells: new Array(rows).fill('') })) };
  G._bind({ table: () => t, setTable: () => {}, changed: () => {}, columnsChanged: () => {}, say: () => {} }); G.reset();
  const names = Object.keys(o);
  G.paste([names.join('\t'), ...o[names[0]].map((_, r) => names.map(n => o[n][r]).join('\t'))].join('\n'));
  return t;
}
const n = 12, mice = () => ({ Mouse: Array.from({ length: n }, (_, i) => 'M' + (i + 1)), Diet: Array.from({ length: n }, (_, i) => (i % 2 ? 'Low' : 'High')),
  Sex: Array.from({ length: n }, (_, i) => (i % 4 < 2 ? 'F' : 'M')), Batch: Array.from({ length: n }, (_, i) => String(1 + (i % 3))), 'Weight (g)': Array.from({ length: n }, (_, i) => String(20 + i * 0.7)) });
const ALLOW = { answers: { o_differs: { id: 'yes' }, o_given: 'Diet', o_sex: { id: 'both' }, q_sex: { id: 'allow' }, s_runs_done: { id: 'both' } } };
const NONE = { answers: { o_differs: { id: 'yes' }, o_given: 'Diet' } };
const DONE = { C20: 'no', C21: 'yes', C22: 'yes', C23: 'yes', C24: 'random', C28: 'no', C4: 'column', C11: 'no', C14: 'no' };   /* the questions before C31 and C32, answered */
const labelled = () => { const t = pasted(mice()); C.setRole(t, 4, 'measure', true); C.setRole(t, 0, 'id'); C.setRole(t, 1, 'given'); C.labelsOf(t).sheet.together = false; return t; };

test('C31: asked only when the flow said to take something into account; Sex and Batch are the columns offered', () => {
  const t = labelled();
  assert.ok(!j(C.steps(t, { C4: 'column' }, NONE)).includes('C31'), 'nothing to take into account: not asked');
  assert.deepEqual(j(C.allowCols(t, ALLOW)), [2, 3]);
  assert.ok(j(C.steps(t, { C4: 'column' }, ALLOW)).includes('C31'));
  assert.equal(C.check(t, DONE, ALLOW).open, 'C31');
});

test('C31: "Only take it into account" for Sex and Batch is kept in the labels, through a save, and the hand-over allows for both', () => {
  const t = labelled(), L = C.labelsOf(t);
  for (const k of [2, 3]) L.cols[k] = { role: 'kind', compare: 'allow' };   /* what the card's answer writes (panel.js C31) */
  assert.equal(C.check(t, { ...DONE, 'C31:2': 'allow', 'C31:3': 'allow' }, ALLOW).open === 'C31', false);
  C.setRole(t, 2, 'kind', true);
  assert.equal(C.labelsOf(t).cols[2].compare, 'allow', 'the same role again keeps the answer');
  const saved = X.cleanLabels(j(C.labelsOf(t)), t.cols.length);
  assert.deepEqual([saved.cols[2].compare, saved.cols[3].compare], ['allow', 'allow']);
});

test('C32: a score typed as words is asked its order, lowest first; settled once every word is in the order, kept through a save', () => {
  const t = pasted({ Mouse: ['M1', 'M2', 'M3', 'M4', 'M5', 'M6'], Diet: ['A', 'A', 'A', 'B', 'B', 'B'], Itch: ['mild', 'none', 'severe', 'none', 'moderate', 'mild'] });
  C.setRole(t, 2, 'measure', true); C.setRole(t, 0, 'id'); C.setRole(t, 1, 'given'); C.labelsOf(t).sheet.together = false;
  C.labelsOf(t).cols[2].sort = 'score';
  assert.deepEqual(j(C.scoreWords(t)), [{ j: 2, words: ['mild', 'none', 'severe', 'moderate'] }]);
  assert.ok(j(C.steps(t, { C4: 'column' }, NONE)).includes('C32'));
  assert.equal(C.check(t, DONE, NONE).open, 'C32');
  C.labelsOf(t).cols[2].order = ['none', 'mild', 'moderate', 'severe'];
  assert.notEqual(C.check(t, DONE, NONE).open, 'C32');
  assert.deepEqual(X.cleanLabels(j(C.labelsOf(t)), 3).cols[2].order, ['none', 'mild', 'moderate', 'severe']);
  const nums = pasted({ Mouse: ['M1', 'M2', 'M3', 'M4'], Diet: ['A', 'A', 'B', 'B'], Score: ['1', '2', '3', '2'] });
  C.setRole(nums, 2, 'measure', true); C.labelsOf(nums).cols[2].sort = 'score';
  assert.deepEqual(j(C.scoreWords(nums)), [], 'a score of numbers is never asked');
});

test('the words of C31 and C32 use no design or statistics word (tools/questions-walk.mjs BANNED_ANYWHERE and the opening list)', () => {
  const words = Object.values(P.AQ).flatMap(q => [q.text, q.eg, q.missing, ...(q.answers || []).map(a => a[1])]).filter(Boolean).join(' ');
  assert.doesNotMatch(words, /\b(group|groups|control|unit|compare|comparing|comparison|variable|factor|covariate|stratum|strata|test|statistic|outcome)\b/i);
});

test('icluster: an empty "Found dead" cell is asked its reason in the blank-cell card, "Still alive at the end" and "Lost" first (QUESTIONS.md, 6 Dec 2026)', () => {
  const t = pasted({ Fly: ['F1', 'F2', 'F3', 'F4'], Vial: ['V1', 'V1', 'V2', 'V2'], Food: ['a', 'a', 'b', 'b'], 'Last seen alive': ['3', '5', '4', '6'], 'Found dead': ['4', '', '5', '7'] });
  const L = C.labelsOf(t); L.cols[3] = { role: 'seenalive' }; L.cols[4] = { role: 'founddead' };
  assert.deepEqual(j(C.blankCells(t)), [[1, 4]]);
  assert.deepEqual(j(C.whysFor({ pack: 'flies' }, t, 4)).slice(0, 2).map(x => x[0]), ['alive_at_end', 'lost_to_follow']);
  assert.ok(!j(C.whysFor({ pack: 'flies' }, t, 4)).some(x => x[0] === 'died'), 'a dead fly has a day, never a reason');
});
