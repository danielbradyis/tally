// Job right-panel-build, step 4 and the column questions (26 Nov 2026; rewritten the same day on the manager's words:
// "no column role is ever guessed from a title; every role comes from the user's answer or click", so the tests of
// the guessing are replaced by tests of the clicks): the panel's answers as the `labels` record of the hand-over
// (docs/jobs/handover-spec/SPEC.md sections 3 and 5; source/web/handover.js header). The highest risk of the job:
// a column labelled wrongly, so that cages are counted as animals. The nested case is SPEC section 6, case 4
// (2 diets x 4 cages x 5 larvae), with the data of tests/handover.test.mjs; the same labels are run through
// TallyHandover.build and the engine, and n must be 8 cages, never 40 larvae.
// Run from tally/: node --test tests/right-panel-labels.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const here = path.dirname(fileURLToPath(import.meta.url)), web = path.join(here, '..', 'source', 'web');
const ctx = vm.createContext({ console });
ctx.globalThis = ctx;
ctx.UI = { el: () => ({}) };
for (const f of ['stats.js', 'data.js', 'i18n.js', 'sheet.js', 'grid.js', 'panel.js']) vm.runInContext(fs.readFileSync(path.join(web, f), 'utf8'), ctx, { filename: f });
const { TallySheet: X, Grid: G, TallyPanel: P } = ctx;
const j = v => JSON.parse(JSON.stringify(v));

/* the hand-over's own nested data (tests/handover.test.mjs `larvae`): 40 larvae, 5 to a cage, 4 cages to a diet */
function larvae(cageName = (diet, c) => `${diet[0]}${c + 1}`) {
  const o = { Larva: [], Diet: [], Cage: [], 'Mass (mg)': [] };
  ['Leaf', 'Pellet'].forEach((diet, d) => { for (let c = 0; c < 4; c++) for (let i = 0; i < 5; i++) {
    o.Larva.push(`${diet[0]}${c + 1}-${i + 1}`); o.Diet.push(diet); o.Cage.push(cageName(diet, c)); o['Mass (mg)'].push(String(100 + 12 * d + 3 * c - 2 * d * c + ((i * 7 + c * 3 + d) % 5) * 0.5));
  } });
  return o;
}
/* the sheet as the page makes it: pasted into a new project's sheet, row 1 the titles */
function pasted(o) {
  const t = { name: 't', rows: 20, cols: Array.from({ length: Object.keys(o).length }, (_, i) => ({ name: `Column ${i + 1}`, cells: new Array(20).fill('') })) };
  G._bind({ table: () => t, setTable: () => {}, changed: () => {}, columnsChanged: () => {}, say: () => {} }); G.reset();
  const names = Object.keys(o);
  G.paste([names.join('\t'), ...o[names[0]].map((_, r) => names.map(n => o[n][r]).join('\t'))].join('\n'));
  return t;
}
const C = P.columns;
const PLANT = { subject: 'plant', subjects: 'plants', Subject: 'Plant', holder: 'pot', holders: 'pots', given: 'Feed', givens: 'feeds', Ctrl: 'Ctrl', tray: true };   /* tray: the plant field's own "tray or water" (27 Nov 2026) */
const LARVA = { subject: 'larva', subjects: 'larvae', Subject: 'Larva', holder: 'cage', holders: 'cages', given: 'Diet', givens: 'diets', Ctrl: 'Ctrl' };
const PJ = JSON.parse(fs.readFileSync(path.join(here, '..', 'docs', 'jobs', 'right-panel-pictures', 'panel.json'), 'utf8')), d = PJ.data;
/* the plant sheet of the words job: 12 plants, each in its own pot, Feed A and B, heights on three dates */
const plants12 = () => ({ Plant: d.plant.slice(0, 12), Feed: d.plant.slice(0, 12).map((_, i) => (i < 6 ? 'A' : 'B')), 'Height 3 Mar (cm)': d.h1.slice(0, 12).map(String), 'Height 17 Mar (cm)': d.h2.slice(0, 12).map(String), 'Height 31 Mar (cm)': d.h3.slice(0, 12).map(v => v ?? '') });
/* the pictures' sheet: 20 plants in 12 pots (panel.json data.pots), 4 empty cells */
const plants20 = () => ({ Plant: d.plant, Feed: d.feed, 'Height 3 Mar (cm)': d.h1.map(String), 'Height 17 Mar (cm)': d.h2.map(v => v ?? ''), 'Height 31 Mar (cm)': d.h3.map(v => v ?? '') });
const POTS = d.pots.filter(p => p.length > 1).map(p => p.map(n => n - 1));
const CAGES = Array.from({ length: 8 }, (_, c) => [0, 1, 2, 3, 4].map(i => c * 5 + i));
/* the user's clicks, as the page makes them: the measurement columns, the ID column, the group column */
function clicks(t, { measures, id, given, differs }) {
  measures.forEach(j => C.setRole(t, j, 'measure', true));
  if (differs) { C.labelsOf(t).sheet.differs = differs; C.setRole(t, measures[0], 'measure', true); }
  if (id !== undefined) C.setRole(t, id, 'id');
  if (given !== undefined) C.setRole(t, given, 'given');
  return t;
}
const H = createRequire(import.meta.url)(path.join(web, 'handover.js'));
const { load } = await import('../engine/results/index.mjs'), { unitRows } = await import('../engine/results/units.mjs');
const A = await load(), WELCH = { id: 'welch', factors: 'one', summary: 'mean' };
/* the chosen test as the plan gives it: with the holder's mean when they shared, plain when each was on its own */
const build = t => H.build({ cols: t.cols.map(c => ({ name: c.name, cells: [...c.cells] })), labels: j(t.meta.labels), chosen: t.meta.labels.sheet.together ? WELCH : { id: 'welch', factors: 'one' }, options: {}, engine: { unitRows: A.unitRows || unitRows } });
const roles = t => j(C.labelsOf(t).cols.map(c => c.role));

test('no role is ever guessed: a pasted sheet with the titles Larva, Diet, Cage and numbers has no role until the user points', () => {
  const t = pasted(larvae());
  assert.deepEqual(roles(t), ['none', 'none', 'none', 'none']);
  C.engineInto(t, { answers: { o_differs: { id: 'yes' }, o_given: 'Diet', o_together: { id: 'together' }, o_reach: { id: 'shared' } }, always: true });
  assert.deepEqual(roles(t), ['none', 'none', 'none', 'none'], 'the engine\'s answers name no column either');
  assert.equal(C.labelsOf(t).sheet.together, undefined);
});

test('the plant sheet, each plant in its own pot: the labels from the clicks, 12 units through TallyHandover.build, and the read-back in his words', async () => {
  const t = clicks(pasted(plants12()), { measures: [2, 3, 4], differs: 'when', id: 0, given: 1 });
  C.labelsOf(t).sheet.together = false;   /* his question 3: No */
  C.engineInto(t, { answers: { o_kind: { id: 'number' } }, copy: true });
  assert.deepEqual(j(t.meta.labels), { sheet: { layout: 'wide', differs: 'when', together: false }, cols: [{ role: 'id' }, { role: 'given' }, { role: 'measure', unit: 'cm', sort: 'number' }, { role: 'measure', unit: 'cm', sort: 'number' }, { role: 'measure', unit: 'cm', sort: 'number' }] });
  assert.deepEqual(j(C.readback(t)), { n: 12, k: 12, shared: false, open: false, noHolder: 0, column: 'Feed', groups: [{ name: 'A', count: 6 }, { name: 'B', count: 6 }] });
  assert.equal(C.readbackText(t, PLANT), '12 plants, each in its own pot, none sharing a tray or water. 6 got Feed A and 6 got Feed B. Is this correct?'); /* changed 27 Nov 2026 on Daniel's words of that day (docs/design/raw/2026-11-27-daniel-start-right-panel-fable-medium-feedback-on-screens-1-to-11-...txt): "So, 12 plants. Okay, don't write things like now. So, don't do that." */
  const b = build(t);
  assert.equal(b.ok, true, JSON.stringify(b)); assert.equal(b.unit.level, 'one'); assert.equal(b.unit.n, 12);
  assert.equal((await A[b.id](b.input, b.options)).units.n, 12);
});

test('plants that shared pots (his question 5): 20 plants in 12 pots; the pot is the unit, 12 through the hand-over and the engine, never 20', async () => {
  const t = clicks(pasted(plants20()), { measures: [2], id: 0, given: 1 });
  const at = C.makeHolders(t, POTS, 'pot');
  C.engineInto(t, { answers: {} });
  assert.equal(t.cols[at].name, 'Pot'); assert.equal(roles(t)[at], 'holder');
  assert.deepEqual(j(t.cols[at].cells.slice(0, 8)), ['1', '1', '2', '2', '3', '4', '4', '3'], 'rows 5 and 8 share a pot; rows 6 and 7 another');
  assert.equal(new Set(t.cols[at].cells.slice(0, 20)).size, 12);
  assert.deepEqual(j(t.meta.labels.sheet), { layout: 'long', together: true, reached: 'unknown' });
  assert.deepEqual(j(C.readback(t)), { n: 20, k: 12, shared: true, open: false, noHolder: 0, column: 'Feed', groups: [{ name: 'A', count: 6 }, { name: 'B', count: 6 }] });
  assert.equal(C.readbackText(t, PLANT), '20 plants in 12 pots. 6 pots got Feed A and 6 pots got Feed B. Is this correct?');
  const b = build(t);
  assert.equal(b.ok, true, JSON.stringify(b)); assert.equal(b.unit.level, 'holder'); assert.equal(b.unit.n, 12); assert.equal(b.unit.rows, 20);
  assert.equal((await A[b.id](b.input, b.options)).units.n, 12);
});

test('2 diets x 4 cages x 5 larvae (SPEC case 4): the eight selected sets give 8 cages through the hand-over and the engine, never 40', async () => {
  const t = clicks(pasted(larvae()), { measures: [3], id: 0, given: 1 });
  C.makeHolders(t, CAGES, 'cage');
  C.engineInto(t, { answers: { o_reach: { id: 'shared' } } });
  assert.deepEqual(roles(t), ['id', 'given', 'none', 'measure', 'holder'], 'the user\'s own Cage column is not read: it was not pointed at');
  assert.deepEqual(j(t.meta.labels.sheet), { layout: 'long', together: true, reached: 'holder' });
  const b = build(t);
  assert.equal(b.ok, true, JSON.stringify(b)); assert.deepEqual(b.unit, { level: 'holder', column: 'Cage 2', n: 8, rows: 40, averaged: true });
  assert.equal(t.cols[4].name, 'Cage 2', 'beside the user\'s own Cage column, which was not pointed at: no two columns of one name');
  const r = await A[b.id](b.input, b.options);
  assert.equal(r.units.n, 8); assert.deepEqual(r.counts.byGroup, [4, 4]);
  assert.equal(C.readbackText(t, LARVA), '40 larvae in 8 cages. 4 cages got Diet Leaf and 4 cages got Diet Pellet. Is this correct?');
  assert.equal(C.readback(t).k, b.unit.n, 'the number said back is the number analysed');
});

test('no answer path lets the shared cage go uncounted', async () => {
  const fresh = () => clicks(pasted(larvae()), { measures: [3], id: 0, given: 1 });
  /* a field that always keeps them together is not asked "did any share": the selecting is asked at once */
  assert.deepEqual(j(C.steps(fresh(), {}, { answers: {}, always: true })).filter(x => x === 'C11' || x === 'C12'), ['C12']);
  assert.deepEqual(j(C.steps(fresh(), { C11: 'yes' }, { answers: {} })).filter(x => x === 'C11' || x === 'C12'), ['C11', 'C12']);
  assert.deepEqual(j(C.steps(fresh(), { C11: 'no' }, { answers: {} })).filter(x => x === 'C11' || x === 'C12'), ['C11']);
  /* "Yes" and nothing selected, or sets of one: no holder is made and nothing says "together", so the page cannot go on (Done is off: page test) */
  let t = fresh();
  assert.equal(C.makeHolders(t, [], 'cage'), -1); assert.equal(C.makeHolders(t, [[3], [7]], 'cage'), -1);
  assert.equal(t.meta.labels.sheet.together, undefined); assert.equal(roles(t).includes('holder'), false);
  /* only three of the eight cages selected: the rest are each in a cage of their own, as his question says: 28 units, not 40 */
  t = fresh(); C.makeHolders(t, CAGES.slice(0, 3), 'cage'); C.engineInto(t, { answers: {} });
  assert.equal(build(t).unit.n, 28); assert.equal(C.readback(t).k, 28);
  /* where the diet reached not answered, or "Not decided yet": unknown, and the cage is the unit */
  for (const a of [{}, { o_reach: { id: 'nd' } }]) { t = fresh(); C.makeHolders(t, CAGES, 'cage'); C.engineInto(t, { answers: a }); const b = build(t); assert.equal(b.unit.n, 8); assert.deepEqual(b.notes.map(n => n.code), ['taken_as']); }
  /* each larva its own portion: each counts, and the run warns that the cages are not modelled */
  t = fresh(); C.makeHolders(t, CAGES, 'cage'); C.engineInto(t, { answers: { o_reach: { id: 'each' } } });
  let b = build(t); assert.equal(b.unit.n, 40); assert.ok(b.warnings.includes('holders_shared_not_modelled') || b.notes.some(n => n.code === 'holders_shared_not_modelled'));
  /* the cage column deleted from the sheet afterwards: still "together", so the hand-over refuses */
  t = fresh(); C.makeHolders(t, CAGES, 'cage'); C.engineInto(t, { answers: {} });
  G._bind({ table: () => t, setTable: () => {}, changed: () => {}, columnsChanged: () => {}, say: () => {} }); G.deleteCol(4);
  b = build(t); assert.equal(b.ok, false); assert.equal(b.detail.missing, 'holder');
  /* asked again and answered "No": the column the panel made is taken away, and each larva counts because the user said so */
  t = fresh(); C.makeHolders(t, CAGES, 'cage'); C.dropHolders(t); C.labelsOf(t).sheet.together = false; C.engineInto(t, { answers: { o_reach: { id: 'shared' } } });
  assert.deepEqual(roles(t), ['id', 'given', 'none', 'measure']); assert.equal(t.cols.length, 4); assert.equal(t.meta.labels.sheet.reached, undefined);
  assert.equal(build(t).unit.n, 40);
});

test('pointing: a column has one role; a column pointed at for something else leaves the measurements; the last ID or group click wins', () => {
  const t = pasted(plants12());
  [0, 1, 2, 3, 4].forEach(c => C.setRole(t, c, 'measure', true));   /* "All of them" */
  assert.deepEqual(roles(t), ['measure', 'measure', 'measure', 'measure', 'measure']);
  C.setRole(t, 0, 'id'); C.setRole(t, 1, 'given');
  assert.deepEqual(roles(t), ['id', 'given', 'measure', 'measure', 'measure']);
  C.setRole(t, 1, 'id');
  assert.deepEqual(roles(t), ['none', 'id', 'measure', 'measure', 'measure']);
  assert.equal(t.meta.labels.cols[2].unit, 'cm');
  assert.equal(t.meta.labels.sheet.layout, 'long', 'several columns and no answer yet on what differs');
});

test('empty cells (his question 8) and values not trusted (his question 9) reach the hand-over: left out and counted with their reason', async () => {
  const t = clicks(pasted(plants20()), { measures: [4], id: 0, given: 1 });
  C.labelsOf(t).sheet.together = false;
  assert.deepEqual(j(C.blankCells(t)), [[6, 4], [11, 4], [13, 4]]);
  t.meta.labels.cols[4].blankWhy = 'died';
  t.meta.labels.sheet.left = [{ row: 0, why: 'left_out', text: 'Disease' }];
  const kept = j(X.cleanLabels(j(t.meta.labels), 5));
  assert.deepEqual(kept.sheet.left, [{ row: 0, why: 'left_out', text: 'Disease' }]); assert.equal(kept.cols[4].blankWhy, 'died');
  const b = build(t);
  assert.equal(b.ok, true, JSON.stringify(b));
  assert.deepEqual(j(b.left.map(x => [x.why, x.count])).sort(), [['died', 3], ['left_out', 1]]);
  assert.equal(b.unit.n, 16);
  assert.equal(C.readback(t).n, 19, 'the plant left out is not in the read-back');
  assert.deepEqual(j(X.cleanLabels({ sheet: { left: [{ row: -1 }, { row: 2, why: 'DROP TABLE', text: 5 }, 'x'] }, cols: [{ role: 'measure', blankWhy: '<b>' }] }, 1)), { sheet: { left: [{ row: 2, why: 'left_out', text: '' }] }, cols: [{ role: 'measure' }] });
});

test('no study borrows another field\'s words: without a field pack, or with "Something else", the words are neutral or the user\'s own column title', () => {
  const packs = fs.readdirSync(path.join(here, '..', 'tools', 'session-tester', 'packs')).map(f => JSON.parse(fs.readFileSync(path.join(here, '..', 'tools', 'session-tester', 'packs', f), 'utf8')));
  const foreign = [...new Set(packs.flatMap(p => [p.words.subject, p.words.subjects, p.words.holder, p.words.holders]))];
  assert.ok(foreign.includes('mouse') && foreign.includes('cage') && foreign.includes('larva'));
  const fill = (s, v) => s.replace(/\{(\w+)\}/g, (m, k) => (k in v ? v[k] : m)), Q = j(P.CQ);
  const all = W => Object.values(Q).flatMap(q => Object.values(q).flatMap(x => (typeof x === 'string' ? [x] : Array.isArray(x) ? x.map(a => (Array.isArray(a) ? a[1] : a)) : []))).map(x => fill(x, W));
  const clean = (W, what) => { for (const line of all(W)) for (const w of foreign) assert.equal(new RegExp('\\b' + w + '\\b', 'i').test(line), false, `${what}: "${w}" in "${line}"`); };
  for (const [what, W] of [['no pack', j(C.fieldWords(null, {}, ''))], ['"Something else"', j(C.fieldWords(packs.find(p => p.id === 'mice').words, { o_org: { id: 'other', text: 'fish' } }, ''))], ['a pack without words', j(C.fieldWords({}, {}, ''))]]) {
    assert.deepEqual([W.subject, W.subjects, W.holder, W.holders, W.Subject], ['one you measured', 'ones you measured', 'container', 'containers', 'One you measured'], what);
    clean(W, what);
  }
  assert.equal(fill(Q.C11.text, j(C.fieldWords(null, {}, ''))), 'Did any one you measured share a container with other ones you measured?'); /* changed 27 Nov 2026 on Daniel's words of that day (docs/design/raw/2026-11-27-daniel-start-right-panel-fable-medium-feedback-on-screens-1-to-11-...txt): "Did any plant share a pot or water tray? No comma. Why is there a comma?"; the water tray is the plant field's alone, his words of the same day on mice) */
  /* once the user has pointed at the ID column, its own title names the subject */
  const own = j(C.fieldWords(packs.find(p => p.id === 'mice').words, { o_org: { id: 'other' }, o_given: 'Feed' }, 'Fish (tag)'));
  assert.deepEqual([own.subject, own.subjects, own.Subject, own.holder, own.givens], ['fish', 'fishs', 'Fish', 'container', 'feeds']);
  clean(own, 'own title');
  /* a field with a pack keeps its own words, and only its own */
  const mice = j(C.fieldWords(packs.find(p => p.id === 'mice').words, { o_org: { id: 'pack' } }, 'Animal'));
  assert.deepEqual([mice.subject, mice.subjects, mice.holder, mice.holders], ['mouse', 'mice', 'cage', 'cages']);
  /* the plants field has its own pack: plant, plants, pot, pots, and his sentences come out as he wrote them */
  const plants = packs.find(p => p.id === 'plants');
  assert.ok(plants, 'tools/session-tester/packs/plants.json');
  const PW = j(C.fieldWords(plants.words, { o_given: 'Feed' }, 'Plant'));
  assert.deepEqual([PW.subject, PW.subjects, PW.holder, PW.holders], ['plant', 'plants', 'pot', 'pots']);
  assert.equal(PW.tray, true); assert.equal(fill(Q.C11.tray, PW), 'Did any plant share a pot or water tray with other plants?');
  assert.equal(Q.C7, undefined); /* changed 27 Nov 2026 on Daniel's words of that day (docs/design/raw/2026-11-27-daniel-start-right-panel-fable-medium-feedback-on-screens-1-to-11-...txt): "select the column that shows the different feeds. No, that's not a question I wrote." */
  for (const line of all(PW)) for (const w of foreign.filter(x => !['plant', 'plants', 'pot', 'pots'].includes(x))) assert.equal(new RegExp('\\b' + w + '\\b', 'i').test(line), false, `plants: "${w}" in "${line}"`);
});

test('the words are Daniel\'s own for questions 3 to 10, as he corrected them on 27 Nov 2026; the words file of 26 Nov is the record of what he picked then', () => {
  /* changed 27 Nov 2026 on Daniel's words of that day (docs/jobs/right-panel-fix/WORDS.md, "Disagreements" 4, 6, 7 and 9; file F27): question 3 without its comma
     and with "plant"; question 7 is not his; "Yes - identify the plant and give reason" is not a question; no "So:". Every wording is tested word for word in
     tests/right-panel-fix.test.mjs. Here: what he picked on 26 Nov and did not correct is still as the words file has it. */
  const J = JSON.parse(fs.readFileSync(path.join(here, '..', 'docs', 'jobs', 'right-panel-build', 'column-questions.json'), 'utf8')), by = id => J.questions.find(q => q.id === id), Q = j(P.CQ);
  /* changed 6 Dec 2026 on Daniel's words (design/raw/2026-12-06-daniel-build-v4-cell-bold-italic-underline-strike-session_01UZiJVCuHyTSv8Uu18GMX1r.txt: "build v4"): once the read-back is right, the panel asks whether the figure's labels are right (C18); where a test answered the read-back Yes, the labels are taken as they come ("Looks right") */
  assert.deepEqual(Object.keys(Q), ['C1', 'C2', 'C11', 'C4', 'C12', 'C18', 'C13', 'C14', 'C15', 'C17']);
  for (const id of ['C1', 'C2', 'C14']) assert.equal(Q[id].text, by(id).text, id);
  /* changed 5 Dec 2026 on Daniel's words (design/raw/2026-12-05-daniel-polish-screenshots-review-tables-panel-figures-species-list-session_01UZiJVCuHyTSv8Uu18GMX1r.txt): "So 2 cells have no value. Next sentence. Next row. Leave them. Or select a reason." and "So it's A1. That's the box.": two sentences on two lines, no list of reasons, each cell named by its sheet address (tests/blank-cells-page.test.mjs) */
  /* changed 5 Dec 2026 on Daniel's words (design/raw/2026-12-05-daniel-preview-2-good-to-go-session_01UZiJVCuHyTSv8Uu18GMX1r.txt: "Preview 2 is good to go"; the design: docs/jobs/blank-cells-2026-12-05/preview-v2.html): the ID question on one line; the blank-cell heading names the count, no Leave sentence */
  assert.deepEqual([Q.C13.text, Q.C13.textOne, Q.C13.ask], ['Why are these {k} cells blank?', 'Why is this cell blank?', undefined]);
  assert.deepEqual(Q.C2.answers.map(a => a[1]), by('C2').answers.map(a => a.label));
  /* changed 5 Dec 2026 on Daniel's words (design/raw/2026-12-05-daniel-preview-2-good-to-go-session_01UZiJVCuHyTSv8Uu18GMX1r.txt: "Preview 2 is good to go"; the design: docs/jobs/blank-cells-2026-12-05/preview-v2.html): the ID question on one line; the blank-cell heading names the count, no Leave sentence */
  assert.deepEqual([Q.C1.all, Q.C1.done, Q.C12.next, Q.C12.done, Q.C4.rows], [by('C1').answers[0].label, by('C1').answers[1].label, by('C12').answers[0].label, by('C12').answers[1].label, undefined]);
  assert.deepEqual(Q.C15.reasons, by('C15').reasons);
  const fill = (s, v) => s.replace(/\{(\w+)\}/g, (m, k) => (k in v ? v[k] : m)), his = id => by(id).his.replace(/\s+/g, ' ').replace("id's", 'IDs').replace(' reasin [reason]', ' reason');
  assert.equal('No ' + fill(Q.C12.text, PLANT).replace(/^S/, 's').replace(/\.$/, ''), his('C12'));
  assert.equal(fill(Q.C4.text, PLANT), 'Click the column of plant IDs.', 'his 27 Nov reading ("the individual plant ID") made one line on 5 Dec');
  assert.ok(his('C14').startsWith(fill(Q.C14.text, PLANT)));
  assert.equal(/\bTally\b/.test(JSON.stringify(Q)), false);
});

test('the unit in a title: taken only when the brackets hold a unit; "Feed (A or B)" has none', () => {
  for (const [name, unit] of [['Feed (A or B)', ''], ['Weight (before)', ''], ['Group (control)', ''], ['Score (1 to 5)', ''], ['Height 3 Mar (cm)', 'cm'], ['Mass (mg)', 'mg'], ['Silk (%)', '%'], ['Dose (mg/kg)', 'mg/kg'], ['Dose (mg / kg)', 'mg / kg'],
    ['Rate (µmol m-2 s-1)', 'µmol m-2 s-1'], ['Area (cm2)', 'cm2'], ['Area (mm²)', 'mm²'], ['Temp (°C)', '°C'], ['Time (days)', 'days'], ['Volume (millilitres)', 'millilitres'], ['Intake (g per day)', 'g per day'], ['Conc (mM)', 'mM'], ['Speed (m/s)', 'm/s'], ['Weight', ''], ['Empty ()', '']])
    assert.equal(X.unitOf(name), unit, name);
});

test('the panel asks the engine\'s questions for what it must find out, and neither unit question', () => {
  const Q = JSON.parse(fs.readFileSync(path.join(here, '..', 'tools', 'session-tester', 'questions.json'), 'utf8')), ids = new Set(Q.screens.map(s => s.id)), ASK = j(P.ASK);
  assert.deepEqual(ASK.filter(id => !ids.has(id)), [], 'every question is one of the engine\'s');
  assert.equal(ASK.includes('o_unit') || ASK.includes('o_unitask'), false);
  const doc = fs.readFileSync(path.join(here, '..', 'docs', 'jobs', 'right-panel-questions', 'EXISTING-QUESTIONS.md'), 'utf8');
  const listed = [...doc.matchAll(/^\| \d+ \|.*\| ([a-z0-9_]+) \| [^|]+\|$/gm)].map(m => m[1]);
  assert.equal(listed.length, 26);
  assert.deepEqual(listed.filter(id => !ASK.includes(id)).sort(), ['o_per_holder', 'o_together', 'o_unit', 'o_unitask'], 'the units are in the titles; his question 3 and the sheet say who shared');
  assert.deepEqual(ASK.filter(id => !listed.includes(id)), ['g_data']);
});
