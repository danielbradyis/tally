// Q191 option A (tally/QUESTIONS.md, 5 Dec 2026, two independent science checks): larvae missing inside cages. The report is written on the
// cage means of the larvae present, n = cages; it says the larvae planned and analysed per cage and group with the reason for each one missing
// or left out; names any cage with 1 larva or fewer than half the largest cage's count; drops a cage with none and states the new n; is refused
// when fewer than 2 cages per group remain; warns when the share missing differs between groups by 20 points or more, or cage sizes differ more
// than 3 times; labels "cage means of larvae present". Job allow-for, 6 Dec 2026. Data: tests/nested-report.test.mjs (40 larvae, 8 cages).
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { load } from '../engine/results/index.mjs';
import fs from 'node:fs';
import vm from 'node:vm';
const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const web = f => path.join(here, '..', 'source', 'web', f);
for (const f of ['stats.js', 'i18n.js', 'data.js', 'sheet.js', 'arrive.js']) require(web(f));
const Adapter = require(web('engine-adapter.js')), Report = require(web('report-page.js')), W = require(web('report-writer.js')), X = globalThis.TallySheet;
const A = await load();
/* the sheet of tests/nested-report.test.mjs (copied: importing that file would run its tests here too): 40 larvae in 8 cages of 3 to 7 */
const SIZES = [3, 5, 6, 5, 4, 5, 7, 5];
function caged() {
  const o = { Larva: [], Diet: [], 'Mass (mg)': [] }, cages = []; let r = 0;
  SIZES.forEach((n, c) => { const diet = c < 4 ? 'Leaf' : 'Pellet', rows = [];
    for (let i = 0; i < n; i++) { o.Larva.push(`C${c + 1}-${i + 1}`); o.Diet.push(diet); o['Mass (mg)'].push(String(100 + (c < 4 ? 0 : 9) + 4 * (c % 4) + ((i * 7 + c * 3) % 5) * 0.5)); rows.push(r++); }
    cages.push(rows); });
  const store = new Map(), ctx = vm.createContext({ console, localStorage: { getItem: k => (store.has(k) ? store.get(k) : null), setItem: (k, v) => { store.set(k, String(v)); } } });
  ctx.globalThis = ctx; ctx.UI = { el: () => ({}) };
  for (const f of ['stats.js', 'data.js', 'i18n.js', 'sheet.js', 'grid.js', 'panel.js']) vm.runInContext(fs.readFileSync(web(f), 'utf8'), ctx, { filename: f });
  const { Grid: G, TallyPanel: P } = ctx, C = P.columns, n = o.Larva.length, names = Object.keys(o);
  const t = { name: 't', rows: n, cols: Array.from({ length: 3 }, (_, i) => ({ name: `Column ${i + 1}`, cells: new Array(n).fill('') })) };
  G._bind({ table: () => t, setTable: () => {}, changed: () => {}, columnsChanged: () => {}, say: () => {} }); G.reset();
  G.paste([names.join('\t'), ...o.Larva.map((_, i) => names.map(k => o[k][i]).join('\t'))].join('\n'));
  C.setRole(t, 2, 'measure', true); C.setRole(t, 0, 'id'); C.setRole(t, 1, 'given'); C.makeHolders(t, cages, 'cage');
  C.engineInto(t, { answers: { o_reach: { id: 'shared' } } });
  return { t, cages, o };
}
const project = id => ({ id: 'p', name: 'Larvae', title: 'Larvae', example: null, plan: { answers: {}, sealed: null }, result: { ok: true, at: '2026-12-02T10:00:00.000Z', planned: { id, control: '' }, primary: { test: id } } });
const mean = a => a.reduce((s, x) => s + x, 0) / a.length;
async function written(t, id = 'welch') {
  const c = await Report.compute(t, project(id), A, Adapter, X);
  assert.equal(c.reason, undefined, String(c.reason));
  return { c, R: W.text(W.report(c.plan, c.results, c.data)), S: W.text(W.si(c.plan, c.results, c.data)) };
}
/* rows of the 8 cages (sizes 3, 5, 6, 5 | 4, 5, 7, 5): C1 rows 0-2, C2 3-7, C3 8-13, C4 14-18, C5 19-22, C6 23-27, C7 28-34, C8 35-39 */

test('A: a larva left out in C2: written on the cage means of the larvae present, n = 8 cages; planned and analysed per cage and group, with the reason', async () => {
  const { t, o } = caged();
  X.setMark(t, 3, 2, 'out', 'spilt');
  const w = await written(t), pr = w.c.results.m2.primary.result;
  assert.deepEqual(pr.counts.byGroup, [4, 4], 'n = cages');
  const c2 = mean([4, 5, 6, 7].map(r => +o['Mass (mg)'][r]));
  assert.ok(w.c.results.m2.input.groups[0].values.some(v => Math.abs(v - c2) < 1e-9), 'C2 is the mean of its 4 larvae present');
  const all = w.R + ' ' + w.S;
  assert.match(all, /cage means of larvae present/);
  assert.match(all, /Leaf: 18 of 19 larvae analysed, in 4 cages; Pellet: 21 of 21 larvae analysed, in 4 cages/);
  assert.match(all, /Cage 2 \(Leaf\): 4 of 5; C2-1: spilt/);
  assert.doesNotMatch(all, /9 cages|39 cages/);
});

test('A: a cage with no larva left is dropped and the new n said; a cage with 1 larva, or fewer than half the largest, is named', async () => {
  const { t } = caged();
  for (const r of [0, 1, 2]) t.cols[2].cells[r] = '';   /* C1: all three empty */
  for (const r of [9, 10, 11, 12, 13]) t.cols[2].cells[r] = '';   /* C3: 1 of 6 left */
  const w = await written(t), all = w.R + ' ' + w.S;
  assert.deepEqual(w.c.results.m2.primary.result.counts.byGroup, [3, 4]);
  assert.match(all, /Cage 1 \(Leaf\) had no larva with a value and was left out, so n is 7 cages/);
  assert.match(all, /Cage 3 \(Leaf\) rests on 1 larva\./);
});

test('A: fewer than 2 cages left in a group: refused in plain words; the Result page shows the analysis', async () => {
  const { t } = caged();
  for (let r = 0; r <= 13; r++) t.cols[2].cells[r] = '';   /* C1 to C3 empty: Leaf keeps C4 only */
  const c = await Report.compute(t, project('welch'), A, Adapter, X);
  assert.equal(c.results, undefined);
  assert.match(String(c.reason), /"Leaf" has only 1 to count, and a comparison needs at least 2 in each group/);   /* the hand-over's own refusal comes first */
});

test('A: the share missing differs by 20 points or more between groups, or cage sizes more than 3 times: a warning that a mixed model could be preferable', async () => {
  const { t } = caged();
  for (const r of [28, 29, 30, 31, 32, 35, 36]) X.setMark(t, r, 2, 'out', 'escaped');   /* Pellet: 7 of 21 missing (33%), Leaf none */
  const w = await written(t), all = w.R + ' ' + w.S;
  assert.match(all, /the share of larvae missing differs between the groups \(Leaf 0%, Pellet 33%\)/i);
  assert.match(all, /may be biased, and a mixed model could be preferable/);
  const u = caged().t;
  for (const r of [24, 25, 26, 27]) X.setMark(u, r, 2, 'out', 'escaped');   /* C6 keeps 1 larva, C7 has 7: more than 3 times */
  const v = await written(u), all2 = v.R + ' ' + v.S;
  assert.match(all2, /the cages differ more than 3 times in how many larvae were analysed \(1 to 7\)/i);
});

test('A: a cage flagged only for fewer than half the largest cage (3 beside 7), none missing in it', async () => {
  const { t } = caged();
  X.setMark(t, 3, 2, 'out', 'spilt');   /* a gap elsewhere (cage 2), so the report says the counts; cage 1 has all its 3, the largest (cage 7) has 7 */
  const w = await written(t), all = w.R + ' ' + w.S;
  assert.match(all, /Cage 1 \(Leaf\) rests on 3 larvae, fewer than half the largest cage\./);
  assert.doesNotMatch(all, /Cage 1 \(Leaf\): \d+ of/, 'not listed among the cages with a larva missing');
});

test('A: two measures, a larva missing in one only: the gaps are counted for each measure', async () => {
  const { t } = caged();
  const n = t.rows; t.cols.push({ name: 'Length (mm)', cells: Array.from({ length: n }, (_, i) => String(20 + (i % 7) * 0.3)) });
  t.meta.cols.push({ what: '', holds: '', unit: 'mm', calc: null }); globalThis.TallySheet.metaOf(t).labels.cols.push({ role: 'measure', unit: 'mm' });
  t.cols[t.cols.length - 1].cells[9] = '';   /* cage 3, length only */
  const c = await Report.compute(t, Object.assign(project('welch'), { plan: { answers: {}, sealed: null } }), A, Adapter, X);
  assert.equal(c.reason, undefined, String(c.reason));
  const all = W.text(W.si(c.plan, c.results, c.data));
  assert.match(all, /Length: .*Cage 3 \(Leaf\): 5 of 6/);
});
