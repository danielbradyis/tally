// Job right-panel-fix (27 Nov 2026), without a page: every finding of the three failed reviews of the right panel
// (docs/jobs/right-panel-fix/DISPROOF.md; docs/jobs/right-panel-build/REVIEW-spec-1.md, REVIEW-code-1.md), each as a
// test that failed before its fix, and Daniel's points of 27 Nov on the 11 question screens
// (docs/design/raw/2026-11-27-daniel-start-right-panel-fable-medium-feedback-on-screens-1-to-11-...txt; WORDS.md).
// The highest risk: a deleted cage column or an Undo must never count larvae as units (40 for 8 cages).
// Run from tally/: node --test tests/right-panel-fix.test.mjs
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

/* 40 larvae, 5 to a cage, 4 cages to a diet (tests/handover.test.mjs `larvae`; SPEC section 6, case 4) */
function larvae(withCage = false) {
  const o = { Larva: [], Diet: [], 'Mass (mg)': [] }; if (withCage) o.Cage = [];
  ['Leaf', 'Pellet'].forEach((diet, d) => { for (let c = 0; c < 4; c++) for (let i = 0; i < 5; i++) {
    o.Larva.push(`${diet[0]}${c + 1}-${i + 1}`); o.Diet.push(diet); if (withCage) o.Cage.push(`${diet[0]}${c + 1}`); o['Mass (mg)'].push(String(100 + 12 * d + 3 * c - 2 * d * c + ((i * 7 + c * 3 + d) % 5) * 0.5));
  } });
  return o;
}
const plants = n => ({ Plant: Array.from({ length: n }, (_, i) => 'P' + (i + 1)), Feed: Array.from({ length: n }, (_, i) => (i < n / 2 ? 'A' : 'B')), 'Height 3 Mar (cm)': Array.from({ length: n }, (_, i) => String(10 + i)), 'Height 17 Mar (cm)': Array.from({ length: n }, (_, i) => String(14 + i)) });
function pasted(o, rows = 20) {
  const t = { name: 't', rows, cols: Array.from({ length: Object.keys(o).length }, (_, i) => ({ name: `Column ${i + 1}`, cells: new Array(rows).fill('') })) };
  G._bind({ table: () => t, setTable: () => {}, changed: () => {}, columnsChanged: () => {}, say: () => {} }); G.reset();
  const names = Object.keys(o);
  G.paste([names.join('\t'), ...o[names[0]].map((_, r) => names.map(n => o[n][r]).join('\t'))].join('\n'));
  return t;
}
const CAGES = Array.from({ length: 8 }, (_, c) => [0, 1, 2, 3, 4].map(i => c * 5 + i));
/* the larvae sheet as the screens label it: the mass, the ID, the diet, and the eight cages selected */
function caged() {
  const t = pasted(larvae());
  C.setRole(t, 2, 'measure', true); C.setRole(t, 0, 'id'); C.setRole(t, 1, 'given');
  const at = C.makeHolders(t, CAGES, 'cage');
  C.engineInto(t, { answers: { o_reach: { id: 'shared' } } });
  return { t, at };
}
/* the hand-over as the result and report pages call it: the sheet's own labels and the plain choice of the screens */
const sheetOf = t => ({ cols: t.cols.map(c => ({ name: c.name, cells: c.cells.slice(0, t.rows) })), labels: H.forSheet(j(X.metaOf(t))) });
const build = (t, id = 'welch') => H.build(Object.assign(sheetOf(t), { chosen: { id, factors: 'one' }, options: {}, engine: ENG }));
const FACTS = { answers: { o_differs: { id: 'yes' }, o_given: 'Diet' } };
const LARVA = { subject: 'larva', subjects: 'larvae', Subject: 'Larva', holder: 'cage', holders: 'cages' };
const PLANT = { subject: 'plant', subjects: 'plants', Subject: 'Plant', holder: 'pot', holders: 'pots' };
/* added 28 Nov 2026 (job panel-reads-labels, Daniel's FLOW version 6): the answers to the questions on start day, place and who measured, asked before "Did any share" */
const RUN = { C20: 'no', C21: 'yes', C22: 'yes', C23: 'yes', C24: 'random', C28: 'no' };

/* ---------- the reviews (DISPROOF.md) ---------- */

test('spec 1 (worst first): the cage column deleted. The hand-over refuses or counts 8 cages, never 40 larvae; the read-back never says "each in its own"; question 3 is open again', async () => {
  const { t, at } = caged();
  const whole = build(t); assert.equal(whole.ok, true, JSON.stringify(whole)); assert.equal(whole.unit.n, 8);
  G.deleteCol(at);
  assert.equal(C.withRole(t, 'holder').length, 0);
  const b = build(t);
  assert.ok(!b.ok || b.unit.n === 8, 'never 40: ' + JSON.stringify(b.ok ? b.unit : b));
  assert.equal(b.ok, false); assert.equal(b.reason, 'label_missing'); assert.equal(b.detail, 'holder');
  const k = C.check(t, { C11: 'yes', C4: 'column', C13: 'leave', C14: 'no', C17: 'yes', ...RUN }, FACTS);
  assert.equal(k.open, 'C11', 'the question about sharing is asked again');
  assert.equal(k.ans.C17, undefined, 'the read-back is not taken as agreed');
  assert.doesNotMatch(C.readbackText(t, LARVA), /each in its own/);
});

test('spec 2: Undo after the cages were selected takes the panel back with the sheet: the stored answers are checked against the labels', () => {
  const t = pasted(larvae());
  C.setRole(t, 2, 'measure', true); C.setRole(t, 0, 'id'); C.setRole(t, 1, 'given');
  G.record('Label'); C.makeHolders(t, CAGES, 'cage');
  assert.notEqual(C.check(t, { C11: 'yes', C4: 'column' }, FACTS).open, 'C12', 'with the cages made, question 5 is settled');
  G.undo();
  assert.equal(C.withRole(t, 'holder').length, 0, 'the undo took the cage column away');
  const k = C.check(t, { C11: 'yes', C4: 'column', C14: 'no', C17: 'yes', ...RUN }, FACTS);
  assert.equal(k.open, 'C12', 'the cages are asked for again, not skipped');
  assert.equal(k.ans.C17, undefined);
  const b = build(t);
  assert.ok(!b.ok || b.unit.n === 8, 'never 40 larvae: ' + JSON.stringify(b.ok ? b.unit : b));
});

test('spec 3 / code 1: a row left out moves with its row when rows are inserted or deleted, and goes when its row is deleted', () => {
  const t = pasted(plants(4));
  C.labelsOf(t).sheet.left = [{ row: 3, why: 'left_out', text: 'Disease' }];
  G.deleteRows(0, 0);
  assert.deepEqual(j(t.meta.labels.sheet.left), [{ row: 2, why: 'left_out', text: 'Disease' }], 'P4 is now row 3 of the sheet');
  assert.equal(t.cols[0].cells[2], 'P4');
  G.insertRows(0, 2);
  assert.deepEqual(j(t.meta.labels.sheet.left.map(x => x.row)), [4]);
  G.deleteRows(4, 4);
  assert.equal(t.meta.labels.sheet.left, undefined, 'the row is gone, and so is its entry');
});

test('spec 3 / code 1: a cell left out, a flag and a reason for an empty cell move with their column and their row', () => {
  const t = pasted(plants(4));
  const L = C.labelsOf(t); C.setRole(t, 2, 'measure', true); C.setRole(t, 3, 'measure', true);
  L.sheet.left = [{ row: 1, col: 3, why: 'left_out', text: 'x' }]; L.sheet.flagged = [{ row: 2, text: 'Damage' }]; L.cols[3].blanks = [{ row: 3, why: 'died' }];
  G.deleteCol(1);
  assert.deepEqual(j(t.meta.labels.sheet.left), [{ row: 1, col: 2, why: 'left_out', text: 'x' }]);
  G.insertRows(0, 1);
  assert.deepEqual(j(t.meta.labels.sheet.flagged), [{ row: 3, text: 'Damage' }]);
  assert.deepEqual(j(t.meta.labels.cols[2].blanks), [{ row: 4, why: 'died' }]);
  G.deleteCol(2);
  assert.equal(t.meta.labels.sheet.left, undefined, 'the column is gone, and so is the cell left out of it');
});

test('spec 5: after more rows are pasted under the cages, the read-back counts what the hand-over counts: rows without a cage are not one more cage', () => {
  const { t } = caged();
  t.rows = 60; for (const c of t.cols) while (c.cells.length < 60) c.cells.push('');
  for (let r = 40; r < 60; r++) { t.cols[0].cells[r] = 'N' + r; t.cols[1].cells[r] = r % 2 ? 'Leaf' : 'Pellet'; t.cols[2].cells[r] = String(100 + r); }
  const b = build(t), rb = j(C.readback(t));
  assert.equal(b.ok, true, JSON.stringify(b)); assert.equal(b.unit.n, 8);
  assert.equal(rb.k, 8, 'eight cages, not nine'); assert.equal(rb.n, 40, 'the 20 rows without a cage are not read as larvae in a cage');
  assert.equal(rb.noHolder, 20);
});

test('spec 9 / code 10: every test file the panel, its words file and its notes name exists; the notes no longer say roles are read from titles', () => {
  for (const f of [path.join(web, 'panel.js'), path.join(tally, 'docs', 'jobs', 'right-panel-build', 'column-questions.json'), path.join(tally, 'docs', 'jobs', 'right-panel-build', 'NOTES.md')]) {
    for (const m of fs.readFileSync(f, 'utf8').matchAll(/tests\/[\w.-]+\.(?:test\.)?m?js/g)) assert.ok(fs.existsSync(path.join(tally, m[0])), `${path.basename(f)} names ${m[0]}, which does not exist`);
  }
  const notes = fs.readFileSync(path.join(tally, 'docs', 'jobs', 'right-panel-build', 'NOTES.md'), 'utf8');
  assert.doesNotMatch(notes, /the cage column is the one titled|what a column holds is read from the sheet/);
});

test('code 10: every right-panel test is in `npm test`, and none that was there is gone', () => {
  const script = JSON.parse(fs.readFileSync(path.join(tally, 'package.json'), 'utf8')).scripts.test;
  for (const f of fs.readdirSync(here).filter(n => /^right-panel-.*\.test\.mjs$/.test(n))) assert.ok(script.includes('tests/' + f), f + ' is not in npm test');
  for (const f of ['tests/handover.test.mjs', 'tests/sheet.test.mjs', 'tests/grid.test.mjs', 'tests/security.test.mjs', 'tests/stats.test.mjs', 'seal/test/zenodo.test.mjs', 'tests/security-inputs.test.mjs', 'tools/open-items.test.mjs']) assert.ok(script.includes(f), f);
});

test('code 2: a column deleted in the middle takes its label with it and the others keep theirs', () => {
  const { t } = caged();
  assert.deepEqual(j(C.labelsOf(t).cols.map(c => c.role)), ['id', 'given', 'measure', 'holder']);
  G.deleteCol(1);
  assert.deepEqual(j(t.meta.labels.cols.map(c => c.role)), ['id', 'measure', 'holder']);
  G.insertCol(1);
  assert.deepEqual(j(t.meta.labels.cols.map(c => c.role)), ['id', 'none', 'measure', 'holder']);
});

test('code 2: the labels survive being saved and read again (metaOf, JSON, applyMeta), every field of them', () => {
  const { t } = caged(), L = C.labelsOf(t);
  L.sheet.left = [{ row: 3, why: 'left_out', text: 'Disease' }]; L.sheet.flagged = [{ row: 5, text: 'Damage' }]; L.cols[2].blanks = [{ row: 7, why: 'died', text: '' }];
  L.sheet.differsAll = ['when', 'given'];
  const saved = JSON.parse(JSON.stringify(X.metaOf(t)));
  const u = { name: 'u', rows: t.rows, cols: t.cols.map(c => ({ name: c.name, cells: [...c.cells] })) };
  X.applyMeta(u, saved);
  assert.deepEqual(j(u.meta.labels), j(t.meta.labels));
  assert.equal(u.meta.labels.sheet.together, true); assert.equal(u.meta.labels.cols[3].role, 'holder');
});

test('code 3: a column added by an answer never takes a title the sheet has: "Feed 2" beside the user\'s Feed', () => {
  const t = pasted(plants(4));
  const at = C.addColumn(t, 'Feed', [], 'given');
  assert.equal(t.cols[at].name, 'Feed 2');
  const b = H.build({ cols: t.cols.map(c => ({ name: c.name, cells: [...c.cells] })), labels: j(t.meta.labels), chosen: { id: 'welch', factors: 'one' }, options: {}, engine: ENG });
  assert.notEqual(b.reason, 'duplicate_column_names');
});

/* ---------- step 2: the labels reach the screens ---------- */

test('spec 4: the result and report pages read the panel\'s labels (TallyHandover.forSheet): 8 cages from 40 larvae; a sheet without them is read as before', () => {
  const { t } = caged();
  const b = build(t);
  assert.equal(b.ok, true, JSON.stringify(b)); assert.deepEqual([b.unit.level, b.unit.n, b.unit.rows], ['holder', 8, 40]);
  const old = { cols: [{ holds: 'Animal code' }, { holds: 'Group' }, { holds: 'Measurement', unit: 'g' }], marks: { '2,2': { kind: 'out', text: 'spilt' } } };
  assert.deepEqual(j(H.forSheet(old)), j(H.fromSheet(old)));
  /* a sheet with both: the marks of the sheet are still left out */
  const both = j(X.metaOf(t)); both.marks = { '4,2': { kind: 'out', text: 'spilt' } };
  assert.deepEqual(j(H.forSheet(both).sheet.left), [{ row: 4, col: 2, why: 'left_out', text: 'spilt' }]);
  for (const f of ['result.js', 'report-page.js']) {
    const src = fs.readFileSync(path.join(web, f), 'utf8');
    assert.match(src, /forSheet\(t\.meta\)/, f + ' builds its labels with forSheet'); assert.doesNotMatch(src, /labels: [\w.]*fromSheet\(/, f);
  }
});

/* changed 2 Dec 2026 (job nested-report): the report on nested data is written on the cage means. Daniel, 25 Nov 2026
   (raw/2026-11-25-daniel-q69-suggestion-cannot-check-everything-best-statistics-practice-how-many-stats-done-*):
   "we're not making choices for people, we're following the stats"; JOB-LOG 2026-12-02 decision line (scope Q191 (1)). */
test('spec 4: the report page on nested data never counts larvae: its hand-over run has n 8, and the report is written with the cages as the unit; with the cage column deleted, a refusal in words', () => {
  globalThis.TallyEngineA = ENG;
  for (const f of ['stats.js', 'i18n.js', 'data.js', 'sheet.js', 'arrive.js']) require(path.join(web, f));
  const Report = require(path.join(web, 'report-page.js'));
  const { t, at } = caged();
  const p = { id: 'p', name: 'Larvae', title: 'Larvae', example: null, plan: { answers: {}, sealed: null } };
  const inp = Report.inputs(t, p, globalThis.TallySheet);
  assert.equal(inp.reason, undefined, String(inp.reason));
  assert.equal(inp.nested, true); assert.equal(inp.runs[0].run.unit.n, 8); assert.equal(inp.data.entered, 8);
  assert.deepEqual(j(inp.plan.unit), { one: 'cage', many: 'cages' }); assert.equal(inp.plan.nested.rows, 40);
  G.deleteCol(at);
  const gone = Report.inputs(t, p, globalThis.TallySheet);
  assert.equal(typeof gone.reason, 'string'); assert.match(gone.reason, /shared/);
  /* each larva in a cage of its own (no sharing): the report's run is the 40 rows, as before */
  const alone = pasted(larvae()); C.setRole(alone, 2, 'measure', true); C.setRole(alone, 0, 'id'); C.setRole(alone, 1, 'given'); C.labelsOf(alone).sheet.together = false;
  const solo = Report.inputs(alone, p, globalThis.TallySheet);
  assert.equal(solo.reason, undefined, String(solo.reason)); assert.equal(solo.runs[0].run.unit.n, 40); assert.equal(solo.runs[0].run.unit.level, 'one');
});

test('"Choose test" opens the test chooser fed from the labels (Daniel, 24 Nov: tests are offered after the data are annotated): the unit, the groups and repeated dates are not asked again; where the chooser cannot count the holders, no test is offered', () => {
  /* larvae in cages: the cage column is what is counted, each cage's rows averaged */
  const { t } = caged();
  assert.deepEqual(j(C.chooserFor(t, LARVA)), { question: 'compare', design: 'independent', layout: 'long', value: 2, group: 1, subject: 3, average: true, wide: [] });
  /* the same height on two dates AND two feeds: matched columns would pool the feeds and compare the dates (growth, not feed), so no test
     is offered and the reason is said (review 2, spec 1); `open`: rows are plants, so the chooser itself may still be opened, with nothing preset */
  let u = pasted(plants(6)); C.setRole(u, 2, 'measure', true); C.setRole(u, 3, 'measure', true); C.setDiffers(u, ['when']); C.setRole(u, 0, 'id'); C.setRole(u, 1, 'given'); C.labelsOf(u).sheet.together = false;
  let c = C.chooserFor(u, PW);
  assert.match(c.refuse, /No test is offered/); assert.match(c.refuse, /Feed/); assert.equal(c.design, undefined); assert.equal(c.open, true);
  /* three dates and feeds: the same */
  u = pasted({ Plant: ['a', 'b', 'c', 'd'], Feed: ['A', 'A', 'B', 'B'], 'Height 3 Mar (cm)': ['1', '2', '3', '4'], 'Height 17 Mar (cm)': ['2', '3', '4', '6'], 'Height 31 Mar (cm)': ['3', '5', '6', '9'] });
  [2, 3, 4].forEach(k => C.setRole(u, k, 'measure', true)); C.setDiffers(u, ['when']); C.setRole(u, 0, 'id'); C.setRole(u, 1, 'given'); C.labelsOf(u).sheet.together = false;
  assert.match(C.chooserFor(u, PW).refuse, /No test is offered/);
  /* treatments side by side with a group column beside them: the same */
  C.setDiffers(u, ['given']);
  assert.match(C.chooserFor(u, PW).refuse, /No test is offered/);
  /* three dates and no group column: the dates are matched within each plant */
  u = pasted({ Plant: ['a', 'b', 'c', 'd'], 'Height 3 Mar (cm)': ['1', '2', '3', '4'], 'Height 17 Mar (cm)': ['2', '3', '4', '6'], 'Height 31 Mar (cm)': ['3', '5', '6', '9'] });
  [1, 2, 3].forEach(k => C.setRole(u, k, 'measure', true)); C.setDiffers(u, ['when']); C.setRole(u, 0, 'id'); C.labelsOf(u).sheet.together = false;
  assert.deepEqual(j(C.chooserFor(u, PW)), { question: 'compare', design: 'paired', layout: 'wide', value: null, group: null, subject: null, average: true, wide: [1, 2, 3] });
  /* one measurement, no sharing: the ID column names each one */
  u = pasted(plants(6)); C.setRole(u, 2, 'measure', true); C.setRole(u, 0, 'id'); C.setRole(u, 1, 'given'); C.labelsOf(u).sheet.together = false;
  assert.deepEqual(j(C.chooserFor(u, PW)), { question: 'compare', design: 'independent', layout: 'long', value: 2, group: 1, subject: 0, average: true, wide: [] });
  /* shared pots and measurements side by side: the chooser reads a row as one plant there, so no test is offered */
  u = pasted(plants(6)); C.setRole(u, 2, 'measure', true); C.setRole(u, 3, 'measure', true); C.setDiffers(u, ['when']); C.setRole(u, 0, 'id'); C.setRole(u, 1, 'given'); C.makeHolders(u, [[0, 1]], 'pot');
  assert.match(C.chooserFor(u, PW).refuse, /No test is offered/); assert.match(C.chooserFor(u, PW).refuse, /pots/);
  /* who shared is not answered, or the cage column is gone: no test is offered */
  u = pasted(plants(6)); C.setRole(u, 2, 'measure', true);
  assert.match(C.chooserFor(u, PW).refuse, /No test is offered/);
  const gone = caged(); G.deleteCol(gone.at);
  assert.match(C.chooserFor(gone.t, LARVA).refuse, /No test is offered/);
});

test('the same measurement on several dates: the report, which runs without a chosen test, is not written for each date apart; it says why', () => {
  const Report = require(path.join(web, 'report-page.js'));
  const u = pasted(plants(6)); C.setRole(u, 2, 'measure', true); C.setRole(u, 3, 'measure', true); C.setDiffers(u, ['when']); C.setRole(u, 0, 'id'); C.setRole(u, 1, 'given'); C.labelsOf(u).sheet.together = false;
  const inp = Report.inputs(u, { id: 'p', name: 'Plants', title: 'Plants', example: null, plan: { answers: {}, sealed: null } }, globalThis.TallySheet);
  assert.equal(inp.runs, undefined); assert.match(inp.reason, /2 dates/);
});

test('without a field\'s words the questions are still sentences: "Did any of the ones you measured share a container?"', () => {
  const N0 = j(C.fieldWords(null, {}, ''));
  assert.equal(C.ask('C11', N0), 'Did any of the ones you measured share a container?');
  /* changed 5 Dec 2026 on Daniel's words (design/raw/2026-12-05-daniel-preview-2-good-to-go-session_01UZiJVCuHyTSv8Uu18GMX1r.txt: "Preview 2 is good to go"; the design: docs/jobs/blank-cells-2026-12-05/preview-v2.html): the ID question on one line; the blank-cell heading names the count, no Leave sentence */
  assert.equal(C.ask('C4', N0), 'Click the column of IDs.');
  assert.equal(C.ask('C15', N0), 'Which of the ones you measured has a value you do not trust?');
  assert.equal(C.ask('C11', PW), 'Did any plant share a pot or water tray with other plants?');
  assert.equal(C.ask('C11', MW), 'Did any mouse share a cage with other mice?');
  assert.equal(C.ask('C4', PW), 'Click the column of plant IDs.');
  /* once the user's own ID column names them, their word is used */
  assert.equal(C.ask('C11', j(C.fieldWords(null, {}, 'Fish'))), 'Did any fish share a container with other fishs?'.replace('fishs', j(C.fieldWords(null, {}, 'Fish')).subjects));
});

/* ---------- Daniel's points of 27 Nov 2026 on the question screens (WORDS.md, file F27) ---------- */
const fill = (s, v) => s.replace(/\{(\w+)\}/g, (m, k) => (k in v ? v[k] : m));
const packs = fs.readdirSync(path.join(tally, 'tools', 'session-tester', 'packs')).map(f => JSON.parse(fs.readFileSync(path.join(tally, 'tools', 'session-tester', 'packs', f), 'utf8')));
const PW = j(C.fieldWords(packs.find(p => p.id === 'plants').words, { o_given: 'Feed' }, 'Plant'));
const MW = j(C.fieldWords(packs.find(p => p.id === 'mice').words, {}, ''));
const Q = j(P.CQ);

test('his words, question by question: the wording he picked or corrected, with the plant field\'s words; what he rejected is gone', () => {
  assert.equal(Q.C1.text, 'Highlight the columns that hold the measurements you want to analyse.'); assert.equal(Q.C1.all, 'All of them');
  assert.equal(fill(Q.C11.tray, PW), 'Did any plant share a pot or water tray with other plants?', 'F27: singular "plant", no comma');
  /* changed 5 Dec 2026 on Daniel's words (design/raw/2026-12-05-daniel-preview-2-good-to-go-session_01UZiJVCuHyTSv8Uu18GMX1r.txt: "Preview 2 is good to go"; the design: docs/jobs/blank-cells-2026-12-05/preview-v2.html): the ID question on one line; the blank-cell heading names the count, no Leave sentence */
  assert.equal(fill(Q.C4.text, PW), 'Click the column of plant IDs.');
  assert.equal(fill(Q.C12.text, PW), 'Select all the plants that shared a pot.');
  /* changed 5 Dec 2026 on Daniel's words (design/raw/2026-12-05-daniel-polish-screenshots-review-tables-panel-figures-species-list-session_01UZiJVCuHyTSv8Uu18GMX1r.txt): "So 2 cells have no value. Next sentence. Next row. Leave them. Or select a reason." and "So it's A1. That's the box.": two sentences on two lines, no list of reasons, each cell named by its sheet address (tests/blank-cells-page.test.mjs) */
  assert.equal(fill(Q.C13.text, Object.assign({ k: 4 }, PW)), 'Why are these 4 cells blank?');
  assert.equal(fill(Q.C13.textOne, PW), 'Why is this cell blank?');
  assert.equal(fill(Q.C14.text, PW), 'Is there any value you do not trust? Did any plant have any clear disease or damage?');
  /* rejected on 27 Nov */
  assert.equal(Q.C7, undefined, '"Select the column that shows the different feeds": "that\'s not a question I wrote"');
  assert.equal(JSON.stringify(P.WORDS).includes('Now let'), false); assert.equal(P.WORDS.now, undefined); assert.equal(P.WORDS.column, undefined);
  const all = JSON.stringify(Q) + JSON.stringify(P.WORDS);
  for (const bad of ['Now let', 'So:', 'Identify the', 'analyze', ', or water tray', 'any plants', 'Type it']) assert.equal(all.includes(bad), false, bad);
  assert.deepEqual(Q.C14.answers.map(a => a[1]), ['Yes', 'No'], '"Identify the plant and give reason. That\'s not a question."');
  assert.match(fill(Q.C15.text, PW), /\?$/); assert.match(Q.C15.why, /\?$/); assert.match(Q.C15.remove, /\?$/);
  assert.equal(P.card({ rows: 1, cols: [{ name: 'Height', cells: ['3'] }] }).lines.length, 0, 'nothing above the first question: no "Now let\'s label the data", no "5 columns, 12 rows"');
});

test('plurals and commas in every question, with every field\'s words: one subject after "any", no comma before "or", every question ends as a sentence', () => {
  for (const pack of packs) {
    const W = j(C.fieldWords(pack.words, { o_given: 'Diet' }, ''));
    const lines = [Q.C1.text, Q.C11.text, Q.C11.tray, Q.C4.text, Q.C12.text, Q.C12.columnText, Q.C13.text, Q.C13.textOne, Q.C14.text, Q.C15.text, Q.C15.why, Q.C15.remove, Q.C2.text].map(x => fill(x, Object.assign({ k: 3, ids: 'A1', Column1: 'A', Column2: 'B' }, W)));
    for (const line of lines) {
      if (!/^\d+ cells? ha/.test(line)) assert.doesNotMatch(line, /, or /, pack.id + ': ' + line);   /* "Leave them, or pick a reason" is his own picked sentence (26 Nov) */
      assert.doesNotMatch(line, /\{\w+\}/, pack.id + ': a word left unfilled in ' + line);
      assert.match(line, /[.?]$/, pack.id + ': ' + line);
      assert.equal(line.includes('  '), false, line);
    }
    assert.equal(fill(Q.C11.text, W), `Did any ${W.subject} share a ${W.holder} with other ${W.subjects}?`);
    assert.equal(W.tray, pack.id === 'plants', pack.id + ': "water tray" is the plant field\'s alone ("mice don\'t drink out of water trays")');
  }
  assert.equal(fill(Q.C11.text, MW), 'Did any mouse share a cage with other mice?');
  /* changed 5 Dec 2026 on Daniel's words (design/raw/2026-12-05-daniel-preview-2-good-to-go-session_01UZiJVCuHyTSv8Uu18GMX1r.txt: "Preview 2 is good to go"; the design: docs/jobs/blank-cells-2026-12-05/preview-v2.html): the ID question on one line; the blank-cell heading names the count, no Leave sentence */
  assert.equal(fill(Q.C4.text, MW), 'Click the column of mouse IDs.');
});

test('no question uses a word the question rules ban (tools/questions-walk.mjs: design and statistics words)', () => {
  const src = fs.readFileSync(path.join(tally, 'tools', 'questions-walk.mjs'), 'utf8');
  const ANY = new RegExp(/BANNED_ANYWHERE = \/(.+)\/i;/.exec(src)[1], 'i');
  const texts = Object.values(Q).flatMap(q => Object.values(q).flatMap(x => (typeof x === 'string' ? [x] : Array.isArray(x) ? x.flat() : [])));
  for (const x of texts) { assert.doesNotMatch(x, ANY, x); assert.doesNotMatch(x, /\b(experimental unit|sample size|variable|factor|hypothesis|statistic|significan|outlier|replicate|pseudo)/i, x); }
});

test('the title row: the measurement, then its unit, and the date on the next line; never "Height 3 Mar (cm)"; the unit shows only while the viewer has it shown', () => {
  const t = pasted(plants(4));
  assert.deepEqual(j(X.title(t, 2)), ['Height (cm)', '3 Mar']); assert.deepEqual(j(X.title(t, 3)), ['Height (cm)', '17 Mar']);
  assert.deepEqual(j(X.title(t, 0)), ['Plant', '']);
  for (let c = 0; c < 4; c++) assert.equal(X.title(t, c).join(' ').includes('Height 3 Mar (cm)'), false);
  assert.equal(t.cols[2].name, 'Height 3 Mar (cm)', 'the title as typed is kept as the column\'s name');
  assert.deepEqual([t.meta.cols[2].unit, t.meta.cols[2].date, t.meta.cols[0].date], ['cm', '3 Mar', undefined], 'the unit and the date are fields of the title row');
  X.setShow('unit', false);
  assert.deepEqual(j(X.title(t, 2)), ['Height', '3 Mar']);
  X.setShow('unit', true); X.setShow('date', false);
  assert.deepEqual(j(X.title(t, 2)), ['Height (cm)', '']);
  X.setShow('date', true);
  assert.equal(store.get('tally.titlerow'), '{"unit":true,"date":true}', 'kept for the viewer');
  /* other ways a title names its date or time */
  for (const [name, base, date] of [['Height 3 March 2026 (cm)', 'Height', '3 March 2026'], ['Mass Mar 3 (g)', 'Mass', 'Mar 3'], ['Weight 2026-03-17 (g)', 'Weight', '2026-03-17'], ['Day 14 weight (g)', 'weight', 'Day 14'], ['Score week 2', 'Score', 'week 2'], ['Mass (mg)', 'Mass', ''], ['Mayfly count', 'Mayfly count', ''], ['3 Mar', '3 Mar', '']]) {
    const u = pasted({ [name]: ['1', '2'] }), p = X.parts(u, 0);
    assert.deepEqual([p.base, p.date], [base, date], name);
  }
  assert.equal(X.spoken(t, 3), 'Height on 17 Mar');
});

test('"what differs": the title row says first. The same measurement on two dates is not asked, only clarified ("Column D was collected 2 weeks after column C"); otherwise it is asked, and several answers hold at once', () => {
  const t = pasted(plants(4));
  C.setRole(t, 2, 'measure', true); C.setRole(t, 3, 'measure', true);
  assert.deepEqual(j(C.nodLines(t)), ['Column D was collected 2 weeks after column C.', 'Is this correct?']);
  assert.equal(C.labelsOf(t).sheet.differs, undefined, 'nothing is taken as so before the user agrees');
  C.setDiffers(t, ['when']);
  assert.deepEqual(j(t.meta.labels.sheet), { layout: 'wide', differs: 'when', differsAll: ['when'] });
  /* three dates, and a gap that is not whole weeks */
  const u = pasted({ Plant: ['a', 'b'], 'Height 3 Mar (cm)': ['1', '2'], 'Height 13 Mar (cm)': ['2', '3'], 'Height 27 Mar (cm)': ['3', '4'] });
  [1, 2, 3].forEach(c => C.setRole(u, c, 'measure', true));
  assert.equal(C.nodLines(u)[0], 'Column C was collected 10 days after column B, and column D 2 weeks after column C.');
  /* December to January without a year is the next year; day and week counts */
  const v = pasted({ 'Mass 20 Dec (g)': ['1'], 'Mass 3 Jan (g)': ['2'] }); C.setRole(v, 0, 'measure', true); C.setRole(v, 1, 'measure', true);
  assert.equal(C.nodLines(v)[0], 'Column B was collected 2 weeks after column A.');
  const w = pasted({ 'Mass day 1 (g)': ['1'], 'Mass day 8 (g)': ['2'] }); C.setRole(w, 0, 'measure', true); C.setRole(w, 1, 'measure', true);
  assert.equal(C.nodLines(w)[0], 'Column B was collected 7 days after column A.');
  /* not the same measurement, not the same unit, or no dates: asked */
  for (const o of [{ 'Height 3 Mar (cm)': ['1'], 'Width 17 Mar (cm)': ['2'] }, { 'Height 3 Mar (cm)': ['1'], 'Height 17 Mar (mm)': ['2'] }, { 'Height (cm)': ['1'], 'Width (cm)': ['2'] }, { 'Height 3 Mar (cm)': ['1'], 'Height 3 Mar (cm) again': ['2'] }]) {
    const x = pasted(o); C.setRole(x, 0, 'measure', true); C.setRole(x, 1, 'measure', true);
    assert.equal(C.nodLines(x), null, Object.keys(o).join(' | '));
  }
  /* several answers at once: all are kept; the hand-over reads one, what was measured first, so different measurements are never compared */
  C.setDiffers(u, ['when', 'given']);
  assert.deepEqual([u.meta.labels.sheet.differs, j(u.meta.labels.sheet.differsAll)], ['given', ['when', 'given']]);
  C.setDiffers(u, ['when', 'measurements', 'kind']);
  assert.equal(u.meta.labels.sheet.differs, 'measurements');
  C.setDiffers(u, []);
  assert.deepEqual(j(u.meta.labels.sheet), { layout: 'long' });
});

test('the groups are not asked for ("that\'s not a question I wrote"): the title row\'s own field, the column titled with the user\'s answer, or the only column of repeating words; never a guess between two', () => {
  const FACT = given => ({ answers: { o_given: given }, groups: true });
  /* the plant sheet: Feed is the only column left with repeating words */
  let t = pasted(plants(6)); C.setRole(t, 2, 'measure', true); C.setRole(t, 0, 'id');
  assert.equal(C.findGiven(t, FACT('')), 1);
  C.engineInto(t, { answers: {}, groups: false }); assert.equal(C.withRole(t, 'given').length, 0, 'not before the pointing questions are answered');
  C.engineInto(t, FACT('')); assert.deepEqual(j(C.withRole(t, 'given')), [1]);
  /* larvae with Diet and Cage: two columns of repeating words. The user\'s answer "Diet" names one; without it none is taken */
  t = pasted(larvae(true)); C.setRole(t, 2, 'measure', true); C.setRole(t, 0, 'id');
  assert.equal(C.findGiven(t, FACT('')), -1, 'two candidates: none is guessed');
  assert.equal(C.findGiven(t, FACT('diet')), 1, 'the answer to "What is it called?" names the column');
  t.meta.cols[3].holds = 'Group';
  assert.equal(C.findGiven(t, FACT('diet')), 3, 'the title row\'s own field comes first');
  /* a column of numbers left over is never taken for the groups */
  t = pasted({ Plant: ['a', 'b', 'c', 'd'], 'Height (cm)': ['1', '2', '3', '4'], 'Leaves': ['3', '3', '4', '4'] }); C.setRole(t, 1, 'measure', true); C.setRole(t, 0, 'id');
  assert.equal(C.findGiven(t, FACT('')), -1);
  /* the measurement columns are themselves the groups: no column is looked for */
  t = pasted({ Plant: ['a', 'b', 'c', 'd'], Block: ['x', 'x', 'y', 'y'], 'Feed A': ['1', '2', '3', '4'], 'Feed B': ['3', '3', '4', '4'] }); C.setRole(t, 2, 'measure', true); C.setRole(t, 3, 'measure', true); C.setDiffers(t, ['given']);
  C.engineInto(t, FACT('')); assert.equal(C.withRole(t, 'given').length, 0);
});

test('empty cells: a reason belongs to the cells chosen for it, and reaches the hand-over ("plant died" is counted as died); cells left are left', async () => {
  const o = plants(12); o['Height 17 Mar (cm)'][6] = ''; o['Height 17 Mar (cm)'][9] = '';
  const t = pasted(o); C.setRole(t, 3, 'measure', true); C.setRole(t, 0, 'id'); C.setRole(t, 1, 'given'); C.labelsOf(t).sheet.together = false;
  assert.deepEqual(j(C.blankCells(t)), [[6, 3], [9, 3]]);
  assert.deepEqual([C.whyOf('Plant died', PW), C.whyOf(' plant  DIED ', PW), C.whyOf('died', PW), C.whyOf('Not measured', PW), C.whyOf('Other', PW), C.whyOf('knocked over by the cat', PW)], ['died', 'died', 'died', 'not_measured', 'other', 'other']);
  C.setBlankWhy(t, [[6, 3]], 'Plant died', PW);
  assert.deepEqual(j(t.meta.labels.cols[3].blanks), [{ row: 6, why: 'died', text: 'Plant died' }]);
  assert.deepEqual(j(C.blankCells(t, true)), [[9, 3]], 'one cell is still without a reason');
  C.setBlankWhy(t, [[2, 3]], 'x', PW); assert.equal(t.meta.labels.cols[3].blanks.length, 1, 'a cell that holds a value takes no reason');
  const b = build(t);
  assert.equal(b.ok, true, JSON.stringify(b)); assert.equal(b.unit.n, 10);
  assert.deepEqual(j(b.left.map(x => [x.why, x.count])).sort(), [['blank', 1], ['died', 1]]);
  assert.equal(C.check(t, { C11: 'no', C4: 'column', ...RUN }, {}).open, 'C13', 'the question is open while a cell has no reason and they were not left');
  assert.equal(C.check(t, { C11: 'no', C4: 'column', C13: 'leave', ...RUN }, {}).open, 'C14', '"Leave them" just moves on');
});

test('a value that is not trusted is flagged and kept; it leaves the analysis only on the user\'s "remove", and stays in the record either way', async () => {
  const t = pasted(plants(12)); C.setRole(t, 2, 'measure', true); C.setRole(t, 0, 'id'); C.setRole(t, 1, 'given'); C.labelsOf(t).sheet.together = false;
  C.flag(t, [3], 'Disease', false);
  assert.deepEqual(j(t.meta.labels.sheet.flagged), [{ row: 3, text: 'Disease' }]); assert.equal(t.meta.labels.sheet.left, undefined);
  let b = build(t);
  assert.equal(b.unit.n, 12, 'flagged: still analysed'); assert.deepEqual(j(b.left), []);
  assert.equal((await A[b.id](b.input, b.options)).units.n, 12);
  for (const maybe of [undefined, null, 'yes', 1, 'remove']) { C.flag(t, [3], 'Disease', maybe); assert.equal(t.meta.labels.sheet.left, undefined, 'only the answer itself (true) removes: ' + String(maybe)); }
  C.flag(t, [3], 'Disease', true);
  assert.deepEqual(j(t.meta.labels.sheet.left), [{ row: 3, why: 'left_out', text: 'Disease' }]); assert.equal(t.meta.labels.sheet.flagged, undefined);
  b = build(t);
  assert.equal(b.unit.n, 11); assert.deepEqual(j(b.left.map(x => [x.why, x.count, x.rows])), [['left_out', 1, [3]]], 'left out, and reported with its reason');
  assert.equal(t.cols[2].cells[3], '13', 'the value is never deleted from the sheet');
  assert.equal(JSON.parse(JSON.stringify(X.metaOf(t))).labels.sheet.left[0].text, 'Disease', 'kept in the saved record');
  C.unflag(t, [3]);
  assert.equal(build(t).unit.n, 12);
});

test('the read-back: no "So" or "Now"; its sentences one to a line; his words for the plant sheet, alone and shared; one of each is singular', () => {
  let t = pasted(plants(12)); C.setRole(t, 2, 'measure', true); C.setRole(t, 0, 'id'); C.setRole(t, 1, 'given'); C.labelsOf(t).sheet.together = false;
  assert.deepEqual(j(C.readbackLines(t, PW)), ['12 plants, each in its own pot, none sharing a tray or water.', '6 got Feed A and 6 got Feed B.', 'Is this correct?']);
  assert.deepEqual(j(C.readbackLines(t, MW)), ['12 mice, each in its own cage.', '6 got Feed A and 6 got Feed B.', 'Is this correct?'], 'no tray for mice');
  C.makeHolders(t, [[0, 1], [2, 3], [4, 5], [6, 7], [8, 9], [10, 11]], 'pot');
  assert.deepEqual(j(C.readbackLines(t, PW)), ['12 plants in 6 pots.', '3 pots got Feed A and 3 pots got Feed B.', 'Is this correct?']);
  for (const line of C.readbackLines(t, PW)) assert.doesNotMatch(line, /^(So|Now)\b/);
  t = pasted({ Plant: ['a', 'b', 'c'], Feed: ['A', 'B', 'B'], 'Height (cm)': ['1', '2', '3'] }); C.setRole(t, 2, 'measure', true); C.setRole(t, 0, 'id'); C.setRole(t, 1, 'given'); C.makeHolders(t, [[1, 2]], 'pot');
  assert.deepEqual(j(C.readbackLines(t, PW)), ['3 plants in 2 pots.', '1 pot got Feed A and 1 pot got Feed B.', 'Is this correct?']);
});

test('who shared, from the sheet\'s own column (larvae with a Cage column): the column is the unit, 8 cages; it is never taken away by the panel; the question order is his: share, ID, select', async () => {
  const t = pasted(larvae(true)); C.setRole(t, 2, 'measure', true); C.setRole(t, 0, 'id'); C.setRole(t, 1, 'given');
  assert.equal(C.ownHolder(t, 3), true);
  assert.deepEqual(j(t.meta.labels.cols[3]), { role: 'holder', own: true }); assert.equal(t.meta.labels.sheet.together, true);
  const b = build(t); assert.equal(b.ok, true, JSON.stringify(b)); assert.deepEqual([b.unit.level, b.unit.n, b.unit.rows], ['holder', 8, 40]);
  assert.equal((await A[b.id](b.input, b.options)).units.n, 8);
  C.dropHolders(t);
  assert.equal(t.cols.length >= 4 && t.cols[3].name, 'Cage', 'the user\'s column stays in the sheet'); assert.equal(t.meta.labels.cols[3].role, 'none');
  assert.deepEqual(j(C.steps(t, { C11: 'yes' }, {})).filter(x => ['C11', 'C4', 'C12'].includes(x)), ['C11', 'C4', 'C12']);
  assert.deepEqual(j(C.steps(t, {}, { always: true })).filter(x => ['C11', 'C4', 'C12'].includes(x)), ['C4', 'C12']);
});

test('a sheet that grows after a column was deleted never gets two columns of one name (the hand-over refuses two columns of one name)', () => {
  const t = { name: 't', rows: 2, cols: Array.from({ length: 6 }, (_, i) => ({ name: `Column ${i + 1}`, cells: ['', ''] })) };
  G._bind({ table: () => t, setTable: () => {}, changed: () => {}, columnsChanged: () => {}, say: () => {} }); G.reset();
  G.deleteCol(2);
  G.paste('1\t2\t3\t4\t5\t6\t7');
  const names = t.cols.map(c => c.name);
  assert.equal(new Set(names).size, names.length, names.join(', '));
});

test('review 2, code 4: the sheet\'s own Cage column numbered from 1 within each diet: a cage is read within its diet, 8 cages, never 4 pooled across diets; the read-back and the hand-over agree', async () => {
  const o = larvae(true); o.Cage = o.Cage.map(v => v.slice(1));   /* Cage 1 to 4 for Leaf, 1 to 4 again for Pellet */
  const t = pasted(o); C.setRole(t, 2, 'measure', true); C.setRole(t, 0, 'id'); C.setRole(t, 1, 'given'); C.ownHolder(t, 3);
  assert.equal(new Set(t.cols[3].cells.slice(0, 40)).size, 4);
  const b = build(t);
  assert.equal(b.ok, true, JSON.stringify(b)); assert.deepEqual([b.unit.level, b.unit.n, b.unit.rows], ['holder', 8, 40]);
  assert.ok(b.notes.some(n => n.code === 'holder_labels_read_within_groups'), 'and the run says the cage numbers were read within each diet');
  const r = await A[b.id](b.input, b.options);
  assert.equal(r.units.n, 8); assert.deepEqual(j(r.groups.map(g => g.n)), [4, 4]);
  const rb = j(C.readback(t));
  assert.deepEqual([rb.k, rb.n, rb.groups], [8, 40, [{ name: 'Leaf', count: 4 }, { name: 'Pellet', count: 4 }]]);
  assert.equal(C.readbackLines(t, LARVA)[0], '40 larvae in 8 cages.');
});

test('review 2, spec 2: result.js refuses one date alone by the Report\'s condition (more than one measurement column with dates), whatever the plan names', () => {
  const src = fs.readFileSync(path.join(web, 'result.js'), 'utf8');
  assert.match(src, /\(w\.measures \|\| \[\]\)\.length > 1 && sheet\.labels\.sheet\.differs === 'when'/);
});
