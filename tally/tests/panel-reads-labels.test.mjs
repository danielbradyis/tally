// Job panel-reads-labels (28 Nov 2026), without a page: the right panel reads the title row's label answers (date
// started, where kept, measured by) and asks, in the words of docs/jobs/question-flow/FLOW.md version 6, only what
// the title row left open: start day, place (room or incubator, shelving unit, shelf, random design), measurer.
// Part 0 tests the code that existed before the job (the panel's order of questions, the label answers, the
// hand-over's unit for larvae in cages). The highest risk (Checking work 4): cages inside shelves inside rooms must
// give the cage as the unit, or a warning, in what the panel hands over. All data are invented.
// Run from tally/: node --test tests/panel-reads-labels.test.mjs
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

/* 40 larvae, 5 to a cage, 4 cages to a diet; the cages on shelves in rooms (invented) */
function larvae() {
  const o = { Larva: [], Diet: [], Cage: [], 'Mass (mg)': [] };
  ['Leaf', 'Pellet'].forEach((diet, d) => { for (let c = 0; c < 4; c++) for (let i = 0; i < 5; i++) {
    o.Larva.push(`${diet[0]}${c + 1}-${i + 1}`); o.Diet.push(diet); o.Cage.push(`${diet[0]}${c + 1}`); o['Mass (mg)'].push(String(100 + 12 * d + 3 * c - 2 * d * c + ((i * 7 + c * 3 + d) % 5) * 0.5));
  } });
  return o;
}
const mice = () => ({ 'Mouse ID': Array.from({ length: 8 }, (_, i) => 'M' + (i + 1)), Diet: Array.from({ length: 8 }, (_, i) => (i % 2 ? 'Low fat' : 'High fat')), 'Weight day 0 (g)': Array.from({ length: 8 }, (_, i) => String(21 + i * 0.2)), 'Weight day 7 (g)': Array.from({ length: 8 }, (_, i) => String(22 + i * 0.3)) });
function pasted(o, rows = 45) {
  const t = { name: 't', rows, cols: Array.from({ length: Object.keys(o).length }, (_, i) => ({ name: `Column ${i + 1}`, cells: new Array(rows).fill('') })) };
  G._bind({ table: () => t, setTable: () => {}, changed: () => {}, columnsChanged: () => {}, say: () => {} }); G.reset();
  const names = Object.keys(o);
  G.paste([names.join('\t'), ...o[names[0]].map((_, r) => names.map(n => o[n][r]).join('\t'))].join('\n'));
  return t;
}
/* the larvae sheet as the screens label it: the mass, the ID, the diet, the sheet's own Cage column */
function caged() {
  const t = pasted(larvae());
  C.setRole(t, 3, 'measure', true); C.setRole(t, 0, 'id'); C.setRole(t, 1, 'given'); C.ownHolder(t, 2);
  C.engineInto(t, { answers: { o_reach: { id: 'shared' } } });
  return t;
}
const sheetOf = t => ({ cols: t.cols.map(c => ({ name: c.name, cells: c.cells.slice(0, t.rows) })), labels: H.forSheet(j(X.metaOf(t))) });
const build = (t, id = 'welch') => H.build(Object.assign(sheetOf(t), { chosen: { id, factors: 'one' }, options: {}, engine: ENG }));
const FACTS = { answers: { o_differs: { id: 'yes' }, o_given: 'Diet' } };
const MOUSE = { subject: 'mouse', subjects: 'mice', Subject: 'Mouse', holder: 'cage', holders: 'cages', Holder: 'Cage' };

/* ---------------- Part 0: what existed before the job ---------------- */
test('0.1 the panel\'s questions about the columns, in order, for a sheet with groups: measurements, what differs, sharing, the ID, values not trusted, the read-back', () => {
  const t = pasted(mice());
  C.setRole(t, 2, 'measure', true); C.setRole(t, 3, 'measure', true);
  const s = j(C.steps(t, {}, FACTS));
  for (const id of ['C1', 'C2', 'C11', 'C4', 'C14', 'C17']) assert.ok(s.includes(id), id);
  const at = id => s.indexOf(id);
  assert.ok(at('C1') < at('C2') && at('C2') < at('C11') && at('C11') < at('C4') && at('C4') < at('C14') && at('C14') < at('C17'));
  /* changed 6 Dec 2026 on Daniel's words (design/raw/2026-12-06-daniel-build-v4-cell-bold-italic-underline-strike-session_01UZiJVCuHyTSv8Uu18GMX1r.txt: "build v4"): once the read-back is right, the panel asks whether the figure's labels are right (C18); where a test answered the read-back Yes, the labels are taken as they come ("Looks right") */
  assert.deepEqual(s.slice(-2), ['C17', 'C18'], 'the read-back, then the figure\'s labels, last');
  assert.equal(s.includes('C12'), false, 'who shared is asked only after "Yes"');
  assert.ok(j(C.steps(t, { C11: 'yes' }, FACTS)).includes('C12'));
});
test('0.2 the answers checked against the labels: the first question not settled is the open one', () => {
  const t = pasted(mice());
  assert.equal(C.check(t, {}, FACTS).open, 'C1');
  C.setRole(t, 2, 'measure', true);
  /* changed in step 2 of this job, and said in LOG-builder.md: with groups compared (FACTS) the open question is now
     the first of the job's own (2.x below); where nothing is compared the order is as it was */
  assert.equal(C.check(t, {}, {}).open, 'C11');
});
test('0.3 the label answers: date started, where kept and measured by are kept with their column, cleaned on loading, and a copied answer is marked', () => {
  const t = pasted(mice());
  X.setLabel(t, 0, 'started', ' 28 Oct  2026 '); X.setLabel(t, 0, 'kept', 'Room 2, rack 1'); X.setLabel(t, 2, 'by', 'Aoife');
  assert.deepEqual([X.labelValue(t, 0, 'started'), X.labelValue(t, 0, 'kept'), X.labelValue(t, 2, 'by'), X.labelValue(t, 1, 'started')], ['28 Oct 2026', 'Room 2, rack 1', 'Aoife', '']);
  const r = X.copyLabels(t, 0, ['started', 'kept'], X.usedCols(t));
  assert.equal(r.cols, 3);
  assert.deepEqual(j(X.label(t, 3, 'started')), { value: '28 Oct 2026', text: '28 Oct 2026', copied: true });
  assert.equal(X.label(t, 0, 'started').copied, false);
  const again = { name: 't', rows: t.rows, cols: t.cols.map(c => ({ name: c.name, cells: c.cells.slice() })) };
  X.applyMeta(again, j(X.metaOf(t)));
  assert.equal(X.labelValue(again, 3, 'kept'), 'Room 2, rack 1');
  X.applyMeta(again, { cols: [{ info: { started: 'x'.repeat(41), by: 7, kept: '<b>Room</b>' } }], marks: {} });
  assert.deepEqual(j(again.meta.cols[0].info), { kept: '<b>Room</b>' }, 'too long or not text: dropped; markup is kept as plain text');
});
test('0.4 the labels of the right panel are checked on loading: a field the hand-over does not know is dropped', () => {
  const L = X.cleanLabels({ sheet: { layout: 'long', together: true, madeUp: 'x', reached: 'holder' }, cols: [{ role: 'id' }, { role: 'nonsense' }] }, 2);
  assert.deepEqual(j(L), { sheet: { layout: 'long', reached: 'holder', together: true }, cols: [{ role: 'id' }, { role: 'none' }] });
});
test('0.5 larvae in cages (Checking work 4): 8 cages are the units of the hand-over, never 40 larvae', () => {
  const t = caged(), run = build(t);
  assert.equal(run.ok, true, JSON.stringify(run));
  assert.deepEqual([run.unit.level, run.unit.n], ['holder', 8]);
  assert.deepEqual(j(C.readback(t)).groups, [{ name: 'Leaf', count: 4 }, { name: 'Pellet', count: 4 }]);
});
test('0.6 the engine\'s questions the panel asks hold the three about place, start day and who measured', () => {
  for (const id of ['s_place_done', 's_start_done', 'o_who_done']) assert.ok(j(P.ASK).includes(id), id);
});

/* ---------------- Part 1: the title row is read ---------------- */
const wide = () => { const t = pasted(mice()); C.setRole(t, 2, 'measure', true); C.setRole(t, 3, 'measure', true); C.setRole(t, 0, 'id'); C.setRole(t, 1, 'given'); return t; };
test('1.1 the panel reads the title row: each different answer of Date started, Where kept and Measured by, with its columns; people one by one', () => {
  const t = wide();
  assert.deepEqual(j(C.titleRow(t)), { started: [], kept: [], by: [], people: [] });
  X.setLabel(t, 0, 'started', '28 Oct 2026'); X.copyLabels(t, 0, ['started'], X.usedCols(t));
  X.setLabel(t, 2, 'by', 'Aoife'); X.setLabel(t, 3, 'by', 'Ben');
  const T = j(C.titleRow(t));
  assert.deepEqual(T.started, [{ value: '28 Oct 2026', cols: [0, 1, 2, 3] }], 'a copied answer counts as the same answer');
  assert.deepEqual(T.by, [{ value: 'Aoife', cols: [2] }, { value: 'Ben', cols: [3] }]);
  assert.deepEqual(T.people, ['Aoife', 'Ben']);
  X.setLabel(t, 3, 'by', 'aoife'); assert.deepEqual(j(C.titleRow(t)).people, ['Aoife'], 'the same name in other letters is one person');
  X.setLabel(t, 3, 'by', ''); X.setLabel(t, 2, 'by', 'Aoife and Ben'); assert.deepEqual(j(C.titleRow(t)).people, ['Aoife', 'Ben']);
  X.setLabel(t, 2, 'by', 'Aoife, Ben; Cara / Dev & Eve'); assert.equal(C.titleRow(t).people.length, 5);
  X.setLabel(t, 2, 'by', 'Anders Brand'); assert.deepEqual(j(C.titleRow(t)).people, ['Anders Brand'], '"and" inside a name is not a second person');
});
test('1.2 one date started and two measurers in the title row: start day and who measured are not asked; the place is', () => {
  const t = wide();
  const all = j(C.steps(t, {}, FACTS));
  assert.deepEqual(all.filter(x => /^C2\d$/.test(x)), ['C20', 'C21', 'C28'], 'an empty title row: all three are open');
  X.setLabel(t, 0, 'started', '28 Oct 2026'); X.setLabel(t, 2, 'by', 'Aoife'); X.setLabel(t, 3, 'by', 'Ben');
  assert.deepEqual(j(C.known(t, FACTS)), { start: 'one', measurers: 'several' });
  assert.deepEqual(j(C.steps(t, {}, FACTS)).filter(x => /^C2\d$/.test(x)), ['C21']);
  assert.deepEqual(j(C.conductOf(t, {}, FACTS)), { start: 'one', measurers: 'several' });
});
test('1.3 one "Where kept" over the sheet: the room is not asked, the shelving unit is; several: the room is asked, and which were where is not', () => {
  const t = wide();
  X.setLabel(t, 0, 'kept', 'Room 2'); X.copyLabels(t, 0, ['kept'], X.usedCols(t));
  assert.deepEqual(j(C.steps(t, {}, FACTS)).filter(x => /^C2\d$/.test(x)), ['C20', 'C22', 'C24', 'C28']);
  X.setLabel(t, 3, 'kept', 'Room 3');
  assert.deepEqual(j(C.steps(t, {}, FACTS)).filter(x => /^C2\d$/.test(x)), ['C20', 'C21', 'C28']);
  assert.deepEqual(j(C.steps(t, { C21: 'no' }, FACTS)).filter(x => /^C2\d$/.test(x)), ['C20', 'C21', 'C27', 'C28'], 'the title row says which column was kept where');
  assert.deepEqual(j(C.steps(t, { C21: 'yes' }, FACTS)).filter(x => /^C2\d$/.test(x)), ['C20', 'C21', 'C22', 'C24', 'C28']);
});
test('1.4 the place unfolds one question at a time, in the order of FLOW version 5: room, shelving unit, shelf, random design, kept together; more than one room: which, then the conditions', () => {
  const t = wide(), q = a => j(C.steps(t, a, FACTS)).filter(x => /^C2[1-7]$/.test(x));
  assert.deepEqual(q({}), ['C21']);
  assert.deepEqual(q({ C21: 'yes' }), ['C21', 'C22', 'C24']);
  assert.deepEqual(q({ C21: 'yes', C22: 'yes' }), ['C21', 'C22', 'C23', 'C24']);
  assert.deepEqual(q({ C21: 'yes', C22: 'no', C24: 'random' }), ['C21', 'C22', 'C24']);
  for (const a of ['none', 'order']) assert.deepEqual(q({ C21: 'yes', C22: 'no', C24: a }), ['C21', 'C22', 'C24', 'C25'], a);
  assert.deepEqual(q({ C21: 'yes', C22: 'no', C24: 'unknown' }), ['C21', 'C22', 'C24']);
  assert.deepEqual(q({ C21: 'no' }), ['C21', 'C26', 'C27']);
  const s = j(C.steps(t, {}, FACTS));
  assert.ok(s.indexOf('C20') < s.indexOf('C21') && s.indexOf('C21') < s.indexOf('C28') && s.indexOf('C28') < s.indexOf('C11'), 'start day, place, who measured, then who shared');
});
test('1.5 where nothing is compared between groups, start day and place are not asked; who measured is asked where columns are compared', () => {
  const t = pasted(mice()); C.setRole(t, 2, 'measure', true); C.setRole(t, 3, 'measure', true);
  assert.deepEqual(j(C.steps(t, {}, {})).filter(x => /^C2\d$/.test(x)), []);
  C.setDiffers(t, ['when']);
  assert.deepEqual(j(C.steps(t, {}, {})).filter(x => /^C2\d$/.test(x)), ['C28']);
  assert.equal(C.compares(t, {}), false); assert.equal(C.compares(t, FACTS), true);
});
test('1.6 a project begun before these questions: the engine\'s own earlier answers settle them ("All started on one day", "There was only one room", "Me")', () => {
  const t = wide(), F = { answers: Object.assign({}, FACTS.answers, { s_start_done: { id: 'one' }, s_place_done: { id: 'one' }, o_who_done: { id: 'me' } }) };
  assert.deepEqual(j(C.known(t, F)), { start: 'one', rooms: 'one', measurers: 'one' });
  assert.deepEqual(j(C.steps(t, {}, F)).filter(x => /^C2\d$/.test(x)), ['C22', 'C24']);
  const G2 = { answers: Object.assign({}, FACTS.answers, { s_start_done: { id: 'no' }, s_place_done: { id: 'yes' }, o_who_done: { id: 'part' } }) };
  assert.deepEqual(j(C.known(t, G2)), { start: 'several', rooms: 'several', measurers: 'several' });
  X.setLabel(t, 0, 'started', '1 Nov'); assert.equal(C.known(t, G2).start, 'one', 'the title row is read first');
});
test('1.7 the engine\'s three questions on place, start day and who measured are the ones his questions replace', () => {
  assert.deepEqual(j(P.REPLACED).sort(), ['o_who_done', 's_place_done', 's_start_done']);
});

/* ---------------- Part 2: the words (docs/jobs/question-flow/FLOW.md, versions 5 and 6) ---------------- */
const flow = fs.readFileSync(path.join(tally, 'docs', 'jobs', 'question-flow', 'FLOW.md'), 'utf8');
test('2.1 every question is in the words Daniel agreed in FLOW versions 5 and 6, with the field\'s own words', () => {
  const said = (id, W = MOUSE) => C.ask(id, W), Q = P.RQ, opts = id => j(Q[id].answers).map(a => a[1]);
  assert.equal(said('C20'), 'Did the experiment start on more than one day?');
  assert.equal(ctx.TALLY_T.tr(Q.C20.eg, MOUSE), '(for example, not all the mice started on the same day)');
  assert.equal(Q.C20.fill, 'Fill "date started" in the title row.');
  assert.equal(said('C21'), 'Were all the mice kept in one room or incubator?');
  assert.equal(Q.C21.eg, '(for example, all in one climate chamber)');
  assert.equal(said('C22'), 'Were they all on one shelving unit?');
  assert.equal(said('C23'), 'Were they all on the same shelf?');
  assert.equal(said('C24'), 'Were the cages placed using a random design, planned before they went on the shelf?');
  assert.deepEqual(opts('C24'), ['Yes, a random design', 'No, no particular order', 'In a set order', 'Not known']);
  assert.equal(said('C25'), 'Were the cages of each group kept together?');
  assert.equal(said('C26'), 'Which mice were in each room?');
  assert.equal(said('C27'), 'Were the conditions in the rooms the same (temperature, light, humidity)?');
  assert.deepEqual(opts('C27'), ['Yes', 'No', 'Not known']);
  /* who measured: Daniel's words of 28 Nov, docs/design/raw/2026-11-28-daniel-answers-q159-to-q162-...txt item 1; tests/c30-people.test.mjs P1 */
  assert.equal(said('C28'), 'Did one person take all the measurements from all the mice?');
  assert.deepEqual([Q.C28.who, Q.C28.whoEg], ['Who took the measurements?', 'List all their initials, for example AB, CD.']);
  for (const id of ['C20', 'C21', 'C22', 'C23', 'C25', 'C28']) assert.deepEqual(opts(id), ['Yes', 'No'], id);
  /* any field: plants in pots, wells on plates; and no field's words at all */
  assert.equal(said('C24', { subject: 'plant', subjects: 'plants', holder: 'pot', holders: 'pots' }), 'Were the pots placed using a random design, planned before they went on the shelf?');
  assert.equal(said('C21', { subject: 'well', subjects: 'wells', holder: 'plate', holders: 'plates' }), 'Were all the wells kept in one room or incubator?');
  const N = C.fieldWords(null, {}, '');
  assert.equal(said('C21', N), 'Were all the ones you measured kept in one room or incubator?');
  assert.equal(said('C25', N), 'Were the containers of each group kept together?');
});
test('2.2 the same words are in FLOW.md, letter for letter (the braces are FLOW\'s own)', () => {
  const Q = P.RQ;
  for (const x of [Q.C20.text + ' ' + Q.C20.eg, 'fill "date started" in the title row', Q.C21.text + ' ' + Q.C21.eg, Q.C22.text, Q.C23.text,
    Q.C24.text + ' (Yes, a random design / No, no particular order / In a set order / Not known)', Q.C25.text + ' (Yes / No)', Q.C26.text, Q.C27.text + ' Yes / No / Not known'])
    assert.ok(flow.includes(x), x);
  /* who measured (C28) is no longer FLOW's words: Daniel's words of 28 Nov, docs/design/raw/2026-11-28-daniel-answers-q159-to-q162-...txt item 1; tests/c30-people.test.mjs P1 holds them against his words file */
});
test('2.3 no question asks the user to name a group, a unit or a test, and none uses a statistics word (tools/questions-walk.mjs, its banned words)', () => {
  const BANNED = /\b(what counts as one|experimental unit|which test|statistical test|independent variable|dependent variable|null hypothesis|block|batch|confound|replicate|nested|factor|variable)\b/i;
  for (const id of ['C20', 'C21', 'C22', 'C23', 'C24', 'C25', 'C26', 'C27', 'C28']) {
    const q = P.RQ[id], all = [q.text, q.eg, q.fill, q.next, q.done, q.set, q.column, q.columnText, ...(q.answers || []).map(a => a[1])].filter(Boolean).join(' ');
    assert.equal(BANNED.test(all), false, id + ': ' + all);
    assert.equal(/[—–]/.test(all), false, id + ': no dash');
  }
});

/* ---------------- Part 3: what the answers hand over ---------------- */
test('3.1 the answers and the title row as the hand-over\'s record of how the study was run: only what is known, and it is kept on loading', () => {
  const t = wide();
  assert.equal(C.conductOf(t, {}, FACTS), null);
  assert.deepEqual(j(C.conductOf(t, { C20: 'no', C21: 'yes', C22: 'yes', C23: 'no', C24: 'order', C25: 'yes', C28: 'no' }, FACTS)), { start: 'one', rooms: 'one', unit: 'one', shelf: 'several', placed: 'order', together: true, measurers: 'one' });
  assert.deepEqual(j(C.conductOf(t, { C20: 'yes', C21: 'no', C27: 'unknown', C22: 'yes', C24: 'random', C28: 'yes' }, FACTS)), { start: 'several', rooms: 'several', conditions: 'unknown', measurers: 'several' }, 'the shelves of an earlier "Yes" are not carried under "No"');
  assert.deepEqual(j(C.conductOf(t, { C21: 'yes', C22: 'no', C23: 'yes', C24: 'random', C25: 'yes' }, FACTS)), { rooms: 'one', unit: 'several', placed: 'random' }, 'the shelf only under one shelving unit; kept together only when not random');
  X.setLabel(t, 0, 'started', '1 Nov'); X.setLabel(t, 2, 'by', 'Aoife'); X.setLabel(t, 3, 'by', 'Ben');
  assert.deepEqual(j(C.conductOf(t, { C20: 'yes', C28: 'no' }, FACTS)), { start: 'one', measurers: 'several' }, 'the title row is read first');
  C.engineInto(t, Object.assign({ ans: { C21: 'yes', C22: 'no', C24: 'none', C25: 'yes' } }, FACTS));
  const kept = X.cleanLabels(j(t.meta.labels), t.cols.length).sheet.conduct;
  assert.deepEqual(j(kept), { start: 'one', rooms: 'one', unit: 'several', placed: 'none', together: true, measurers: 'several' });
  assert.deepEqual(j(X.cleanLabels({ sheet: { layout: 'long', conduct: { start: 'several', rooms: '<b>', placed: 7, together: 'yes', __proto__: { unit: 'one' }, more: 'x' } }, cols: [] }, 0).sheet), { layout: 'long', conduct: { start: 'several' } }, 'only the values the hand-over knows');
});
test('3.2 rooms marked on the sheet, room by room: a column "Room" the user can see, the rows left over are the last room; one room only is refused; "Yes, one room" takes the column away again', () => {
  const t = caged(), before = t.cols.filter((c, i) => !X.defaultName(c.name, i)).length;
  assert.equal(C.makeRooms(t, [Array.from({ length: 40 }, (_, r) => r)]), -1, 'all in one room is not more than one room');
  const at = C.makeRooms(t, [Array.from({ length: 20 }, (_, r) => r)]);
  assert.equal(t.cols[at].name, 'Room');
  assert.deepEqual([...new Set(t.cols[at].cells.slice(0, 40))], ['1', '2']);
  assert.equal(t.cols[at].cells[40], '', 'an empty row is in no room');
  assert.deepEqual(j(C.withRole(t, 'above')), [at]);
  assert.deepEqual(j(C.withRole(t, 'holder')), [2], 'the cages are still the cages');
  C.dropRooms(t);
  assert.equal(t.cols.filter((c, i) => !X.defaultName(c.name, i)).length, before);
  /* the user's own column: labelled, never taken away; a column that is the groups or the ID is never taken for the rooms */
  assert.equal(C.ownRoom(t, 1), false); assert.equal(C.ownRoom(t, 0), false);
  assert.deepEqual(j(C.withRole(t, 'given')), [1]);
});
/* larvae in cages, the cages on shelves in rooms (Checking work 4): the unit is the cage whatever is said of the place */
const withConduct = (t, ans) => { C.engineInto(t, Object.assign({ ans }, { answers: Object.assign({ o_reach: { id: 'shared' } }, FACTS.answers) })); return build(t); };
test('3.3 cages inside shelves inside one room: 8 cages are the units, never 40 larvae; cages of a diet kept together on their own shelf give a warning, a random design gives none', () => {
  const base = build(caged());
  assert.deepEqual([base.unit.level, base.unit.n, j(base.warnings)], ['holder', 8, []]);
  const random = withConduct(caged(), { C20: 'no', C21: 'yes', C22: 'yes', C23: 'no', C24: 'random', C28: 'no' });
  assert.deepEqual([random.ok, random.unit.level, random.unit.n, j(random.warnings), j(random.notes)], [true, 'holder', 8, [], j(base.notes)]);
  assert.deepEqual(j(random.input), j(base.input), 'the numbers handed to the engine are the same');
  const apart = withConduct(caged(), { C20: 'no', C21: 'yes', C22: 'yes', C23: 'no', C24: 'order', C25: 'yes', C28: 'no' });
  assert.deepEqual([apart.ok, apart.reason], [false, 'groups_tied_to_place']);   /* changed 4 Dec 2026 (J6 point 6, manager's yes; external-check-2026-12-04/COMPARISON.md): every level one group is refused, no test */
  const mixed = withConduct(caged(), { C21: 'yes', C22: 'no', C24: 'none', C25: 'no' });
  assert.deepEqual([mixed.unit.n, j(mixed.warnings), j(mixed.notes).map(x => x.code).includes('holders_not_placed_at_random')], [8, [], true]);
  const unknown = withConduct(caged(), { C21: 'yes', C22: 'no', C24: 'unknown' });
  assert.deepEqual([unknown.unit.n, j(unknown.warnings), j(unknown.notes).map(x => x.code).includes('placing_not_known')], [8, [], true]);
});
test('3.4 cages in two rooms: each room held one diet only: 8 cages are still counted and the hand-over warns that the room cannot be told from the diet; both diets in each room: a warning that the rooms are not allowed for', () => {
  const t = caged();
  C.makeRooms(t, [Array.from({ length: 20 }, (_, r) => r)]);   /* the 20 Leaf larvae in room 1, the Pellet ones in room 2 */
  const run = withConduct(t, { C21: 'no', C27: 'no' });
  /* changed 4 Dec 2026 (J6 point 6, manager's yes; external-check-2026-12-04/COMPARISON.md): every level one group is refused, no test */
  assert.deepEqual([run.ok, run.reason, j(run.detail)], [false, 'rooms_tied_to_groups', { column: 'Room' }], JSON.stringify(run));
  const t2 = caged();
  C.makeRooms(t2, [[...Array.from({ length: 10 }, (_, r) => r), ...Array.from({ length: 10 }, (_, r) => 20 + r)]]);   /* two cages of each diet in each room */
  const run2 = withConduct(t2, { C21: 'no', C27: 'yes' });
  assert.deepEqual([run2.unit.level, run2.unit.n, j(run2.warnings)], ['holder', 8, ['rooms_not_allowed_for']]);
  /* more than one room and nothing on the sheet says which: the warning, never silence */
  const run3 = withConduct(caged(), { C21: 'no', C27: 'unknown' });
  assert.deepEqual([run3.unit.n, j(run3.warnings), j(run3.notes).some(x => x.code === 'room_conditions_not_known')], [8, ['rooms_not_allowed_for'], true]);
});
test('3.5 several start days with no column that says which: a warning; several people measured: a note; a refusal stays a refusal', () => {
  const run = withConduct(caged(), { C20: 'yes', C21: 'yes', C22: 'yes', C23: 'yes', C24: 'random', C28: 'yes' });
  assert.deepEqual([run.unit.n, j(run.warnings)], [8, ['start_days_not_allowed_for']]);
  assert.ok(j(run.notes).some(x => x.code === 'several_people_measured'));
  /* the cage column deleted: refused as before, whatever is said of the place */
  const t = caged(); C.engineInto(t, Object.assign({ ans: { C20: 'yes', C21: 'no' } }, FACTS));
  t.cols.splice(2, 1); t.meta.cols.splice(2, 1); t.meta.labels.cols.splice(2, 1);
  const no = build(t);
  assert.equal(no.ok, false); assert.equal(no.warnings, undefined);
});
test('3.6 the title row alone reaches the hand-over: two dates started in the title row and nothing asked: the warning', () => {
  const t = caged();
  X.setLabel(t, 0, 'started', '1 Nov 2026'); X.setLabel(t, 3, 'started', '8 Nov 2026');
  const run = withConduct(t, {});
  assert.deepEqual([run.unit.n, j(run.warnings)], [8, ['start_days_not_allowed_for']]);
});

/* ---------------- Part 4: fix round 3 (both reviews of 28 Nov 2026; each finding failed here before its fix) ---------------- */
const roleOf = (t, name) => { const c = t.cols.findIndex(x => x.name === name); return c < 0 ? null : j(C.labelsOf(t).cols[c]); };
const addCol = (t, title, value, role) => C.addColumn(t, title, Array.from({ length: 40 }, (_, r) => value(r)), role);
test('4.1 code 1: the user\'s own room column is kept by the column itself: a Room column the panel made, left of it, is taken away and the label never lands on the next column (a measurement is never the room)', () => {
  const t = caged();
  C.makeRooms(t, [Array.from({ length: 20 }, (_, r) => r)]);
  addCol(t, 'Bench', r => (r < 20 ? 'north' : 'south'), 'none'); addCol(t, 'Length (mm)', r => String(20 + r), 'measure');
  assert.deepEqual(t.cols.slice(0, 7).map(c => c.name), ['Larva', 'Diet', 'Cage', 'Mass (mg)', 'Room', 'Bench', 'Length (mm)']);
  assert.equal(C.ownRoom(t, 5), true);
  assert.deepEqual(t.cols.slice(0, 6).map(c => c.name), ['Larva', 'Diet', 'Cage', 'Mass (mg)', 'Bench', 'Length (mm)'], 'the made Room column is gone');
  assert.deepEqual([roleOf(t, 'Bench'), roleOf(t, 'Length (mm)').role, roleOf(t, 'Mass (mg)').role], [{ role: 'above', own: true }, 'measure', 'measure']);
  assert.deepEqual(j(C.withRole(t, 'above')), [4]);
});
test('4.2 code 1, the older code: the user\'s own holder column is kept by the column itself when a made holder column sits left of it', () => {
  const o = larvae(); delete o.Cage;
  const t = pasted(o);
  C.setRole(t, 2, 'measure', true); C.setRole(t, 0, 'id'); C.setRole(t, 1, 'given');
  C.makeHolders(t, Array.from({ length: 8 }, (_, c) => [0, 1, 2, 3, 4].map(i => c * 5 + i)), 'cage');
  addCol(t, 'Tank', r => 'T' + (1 + Math.floor(r / 5)), 'none'); addCol(t, 'Length (mm)', r => String(20 + r), 'measure');
  assert.deepEqual(t.cols.slice(0, 6).map(c => c.name), ['Larva', 'Diet', 'Mass (mg)', 'Cage', 'Tank', 'Length (mm)']);
  assert.equal(C.ownHolder(t, 4), true);
  assert.deepEqual(t.cols.slice(0, 5).map(c => c.name), ['Larva', 'Diet', 'Mass (mg)', 'Tank', 'Length (mm)']);
  assert.deepEqual([roleOf(t, 'Tank'), roleOf(t, 'Length (mm)').role], [{ role: 'holder', own: true }, 'measure']);
  const run = build(t);
  assert.deepEqual([run.ok, run.unit.level, run.unit.n], [true, 'holder', 8], JSON.stringify(run));
});
/* three levels on the sheet: larvae in cages, cages on shelves, shelves in rooms (invented). `room`: the room of cage c (0 to 3) of diet d */
function nested(room) {
  const o = { Larva: [], Diet: [], Room: [], Shelf: [], Cage: [], 'Mass (mg)': [] };
  ['Leaf', 'Pellet'].forEach((diet, d) => { for (let c = 0; c < 4; c++) for (let i = 0; i < 5; i++) {
    const rm = room(d, c);
    o.Larva.push(`${diet[0]}${c + 1}-${i + 1}`); o.Diet.push(diet); o.Room.push('R' + rm); o.Shelf.push(`R${rm}-S${1 + (c % 2)}`); o.Cage.push(`${diet[0]}${c + 1}`); o['Mass (mg)'].push(String(100 + 12 * d + 3 * c - 2 * d * c + ((i * 7 + c * 3 + d) % 5) * 0.5));
  } });
  const t = pasted(o);
  C.setRole(t, 5, 'measure', true); C.setRole(t, 0, 'id'); C.setRole(t, 1, 'given'); C.ownHolder(t, 4);
  assert.equal(C.ownRoom(t, 2), true);
  return t;
}
const F3 = { answers: Object.assign({ o_reach: { id: 'shared' } }, FACTS.answers) };
const handOver = (t, ans) => { C.engineInto(t, Object.assign({ ans }, F3)); return build(t); };
test('4.3 science 3: Room, Shelf and Cage columns, both diets in each room, the user\'s own Room column through the hand-over: 8 cages are the units and the rooms are not allowed for', () => {
  const t = nested((d, c) => 1 + Math.floor(c / 2));
  assert.deepEqual([roleOf(t, 'Room'), roleOf(t, 'Shelf'), roleOf(t, 'Cage')], [{ role: 'above', own: true }, { role: 'none' }, { role: 'holder', own: true }]);
  const run = handOver(t, { C21: 'no', C27: 'yes' });
  assert.deepEqual([run.ok, run.unit.level, run.unit.n, j(run.warnings)], [true, 'holder', 8, ['rooms_not_allowed_for']], JSON.stringify(run));
  assert.equal(j(C.steps(t, { C21: 'no', C27: 'yes' }, F3)).includes('C29'), false, 'each room held both diets: the room was not the thing given');
});
test('4.4 science 1: every room held one diet only (all Leaf in room 1, all Pellet in room 2): its own code, never the milder one; 8 cages; and the question whether the room itself was what was given is asked', () => {
  const t = nested(d => 1 + d), ans = { C21: 'no', C27: 'yes' };
  const run = handOver(t, ans);
  /* changed 4 Dec 2026 (J6 point 6, manager's yes; external-check-2026-12-04/COMPARISON.md): every level one group is refused, no test */
  assert.deepEqual([run.ok, run.reason, j(run.detail)], [false, 'rooms_tied_to_groups', { column: 'Room' }], JSON.stringify(run));
  const s = j(C.steps(t, ans, F3));
  assert.ok(s.includes('C29') && s.indexOf('C29') > s.indexOf('C4') && s.indexOf('C29') < s.indexOf('C14'), s.join(' '));
  assert.equal(C.check(t, Object.assign({ C20: 'no', C28: 'no', C4: 'column', C14: 'no', C17: 'yes' }, ans), Object.assign({ always: true }, F3)).open, 'C29');
  /* "No": the diet was not the room's own condition: the cages stay the units, with the warning */
  const no = handOver(t, Object.assign({ C29: 'no' }, ans));
  assert.deepEqual([no.ok, no.reason], [false, 'rooms_tied_to_groups']);   /* changed 4 Dec 2026 (J6 point 6, manager's yes; external-check-2026-12-04/COMPARISON.md): every level one group is refused, no test */
});
test('4.5 science 1: "Yes", what was given was the room\'s own condition: the room is the unit (n = rooms), in the labels, the hand-over and the test chooser', () => {
  const t = nested(d => 1 + d), ans = { C21: 'no', C27: 'yes', C29: 'yes' };
  const run = handOver(t, ans);
  assert.equal(t.meta.labels.sheet.reached, 'above');
  assert.deepEqual(j(t.meta.labels.sheet.conduct), { rooms: 'several', conditions: 'same', given: 'room' });
  /* changed in fix round 4 on the science review: the room is the unit, and with one room a diet nothing is run (test 5.1) */
  assert.deepEqual([run.ok, run.reason, j(run.detail)], [false, 'fewer_than_2_units_per_group', { group: 'Leaf', units: 1, level: 'bigger' }], JSON.stringify(run));
  assert.equal(C.chooserFor(t, {}).subject, 2, 'the chooser counts the rooms too');
  assert.deepEqual(j(X.cleanLabels(j(t.meta.labels), t.cols.length).sheet.conduct), { rooms: 'several', conditions: 'same', given: 'room' }, 'kept on loading');
  /* four rooms, two a diet: n = 4 */
  const t4 = nested((d, c) => 1 + d * 2 + (c % 2));
  const run4 = handOver(t4, ans);
  assert.deepEqual([run4.unit.level, run4.unit.n, j(run4.warnings).filter(w => /room/.test(w))], ['bigger', 4, []]);
  /* each alone in its own holder: the room is still the unit */
  const o = larvae(); const t1 = pasted(o);
  C.setRole(t1, 3, 'measure', true); C.setRole(t1, 0, 'id'); C.setRole(t1, 1, 'given');
  C.labelsOf(t1).sheet.together = false; C.makeRooms(t1, [Array.from({ length: 20 }, (_, r) => r)]);
  C.engineInto(t1, Object.assign({ ans }, FACTS));
  const run1 = build(t1);
  assert.deepEqual([run1.ok, run1.reason, j(run1.detail)], [false, 'fewer_than_2_units_per_group', { group: 'Leaf', units: 1, level: 'bigger' }], JSON.stringify(run1));   /* fix round 4: as above; the room is the unit here too */
});
test('4.6 science 1: three rooms, one of them mixed: the milder code, 8 cages, and the room question is not asked', () => {
  const t = nested((d, c) => (c < 2 ? 1 + d : 3)), ans = { C21: 'no', C27: 'yes' };
  const run = handOver(t, ans);
  assert.deepEqual([run.unit.level, run.unit.n, j(run.warnings)], ['holder', 8, ['room_holds_one_group']]);
  assert.equal(j(C.steps(t, ans, F3)).includes('C29'), false);
});
test('4.7 science 2: who measured, or the date started, differs column by column over the compared columns: a warning, not a note; the same person for two of three columns: the note', () => {
  const t = wide();   /* weight on day 0 and day 7, compared over time */
  C.setDiffers(t, ['when']);
  X.setLabel(t, 2, 'by', 'Aoife'); X.setLabel(t, 3, 'by', 'Ben');
  assert.deepEqual(j(C.conductOf(t, {}, FACTS)), { measurers: 'several', whoPerColumn: true });
  X.setLabel(t, 2, 'started', '1 Nov 2026'); X.setLabel(t, 3, 'started', '8 Nov 2026');
  assert.deepEqual(j(C.conductOf(t, {}, FACTS)), { start: 'several', measurers: 'several', whoPerColumn: true, startPerColumn: true });
  X.setLabel(t, 3, 'by', 'aoife'); X.setLabel(t, 3, 'started', '');
  assert.deepEqual(j(C.conductOf(t, {}, FACTS)), { start: 'one', measurers: 'one' }, 'one person, one date: nothing differs');
  /* columns of different measurements are not compared with each other */
  X.setLabel(t, 3, 'by', 'Ben'); C.setDiffers(t, ['measurements']);
  assert.deepEqual(j(C.conductOf(t, {}, FACTS)), { start: 'one', measurers: 'several' });
  /* in the hand-over: the record's flags become warnings */
  const run = b => { const c = caged(); c.meta.labels.sheet.conduct = b; return build(c); };
  const both = run({ start: 'several', measurers: 'several', whoPerColumn: true, startPerColumn: true });
  /* changed 4 Dec 2026 (J6 point 6, manager's yes; external-check-2026-12-04/COMPARISON.md): every level one group is refused, no test */
  assert.deepEqual([both.ok, both.reason], [false, 'start_day_tied_to_comparison']);
  assert.deepEqual([run({ measurers: 'several', whoPerColumn: true }).reason], ['measurer_tied_to_comparison']);
  const some = run({ measurers: 'several' });
  assert.deepEqual([j(some.warnings), j(some.notes).some(x => x.code === 'several_people_measured')], [[], true]);
  assert.deepEqual(j(X.cleanLabels({ sheet: { layout: 'long', conduct: { whoPerColumn: true, startPerColumn: 'yes', given: 'cage' } }, cols: [] }, 0).sheet.conduct), { whoPerColumn: true });
});
test('4.8 the room question is in the nearest approved words (the engine\'s own "{Given} needs a {place} of its own, for example a temperature or light setting")', () => {
  assert.equal(C.ask('C29', Object.assign({ given: 'Diet' }, MOUSE)), 'Did Diet need a room of its own, for example a temperature or light setting?');
  assert.deepEqual(j(P.RQ.C29.answers).map(a => a[1]), ['Yes', 'No']);
});

/* ---------------- Part 5: fix round 4 (science review, round 2; each finding failed here before its fix) ---------------- */
const NO2 = 'fewer_than_2_units_per_group';
const direct = (groups, id, labels) => H.build({ cols: [{ name: 'Group', cells: groups.flatMap(([g, vs]) => vs.map(() => g)) }, { name: 'Y', cells: groups.flatMap(([, vs]) => vs.map(String)) }],
  labels: labels || { sheet: { layout: 'long', together: false }, cols: [{ role: 'given' }, { role: 'measure' }] }, chosen: { id, factors: 'one' }, options: {}, engine: ENG });
test('5.1 science 4: one unit in a group is no replication: the hand-over refuses before any test, at every unit level and for every test of groups; two units a group still run', () => {
  /* the room is the unit, one room a diet */
  for (const id of ['welch', 'mannwhitney', 'logwelch', 'student']) {
    const t = nested(d => 1 + d), r = (C.engineInto(t, Object.assign({ ans: { C21: 'no', C27: 'yes', C29: 'yes' } }, F3)), build(t, id));
    assert.deepEqual([r.ok, r.reason, j(r.detail)], [false, NO2, { group: 'Leaf', units: 1, level: 'bigger' }], id + ': ' + JSON.stringify(r).slice(0, 200));
  }
  /* two rooms a diet: it runs, n = 4 */
  const t4 = nested((d, c) => 1 + d * 2 + (c % 2)); C.engineInto(t4, Object.assign({ ans: { C21: 'no', C27: 'yes', C29: 'yes' } }, F3));
  for (const id of ['welch', 'mannwhitney']) { const r = build(t4, id); assert.deepEqual([r.ok, r.unit.level, r.unit.n], [true, 'bigger', 4], id); }
  /* the cage is the unit, one cage a diet (all 20 larvae of a diet in one cage) */
  const o = larvae(); o.Cage = o.Diet.map(d => d[0] + '1');
  const tc = pasted(o); C.setRole(tc, 3, 'measure', true); C.setRole(tc, 0, 'id'); C.setRole(tc, 1, 'given'); C.ownHolder(tc, 2); C.engineInto(tc, { answers: { o_reach: { id: 'shared' } } });
  for (const id of ['welch', 'mannwhitney']) { const r = build(tc, id); assert.deepEqual([r.ok, r.reason, j(r.detail)], [false, NO2, { group: 'Leaf', units: 1, level: 'holder' }], id); }
  /* each one is the unit */
  for (const id of ['welch', 'mannwhitney', 'student']) assert.deepEqual([direct([['a', [1]], ['b', [2]]], id).reason, j(direct([['a', [1, 2, 3]], ['b', [4]]], id).detail)], [NO2, { group: 'b', units: 1, level: 'one' }], id);
  for (const id of ['welchanova', 'kruskal', 'anova', 'logwelchanova']) assert.equal(direct([['a', [1, 2]], ['b', [3]], ['c', [4, 5]]], id).reason, NO2, id);
  for (const id of ['welch', 'mannwhitney']) assert.equal(direct([['a', [1, 2]], ['b', [3, 4]]], id).ok, true, id);
  /* one group alone (a test of one sample) is not a comparison of groups */
  assert.notEqual(direct([['a', [1, 2, 3]]], 'onesample').reason, NO2);
});
test('5.2 science 4: nothing downstream runs on a refusal: the engine adapter hands it back as it is, with no result and no robustness run', async () => {
  vm.runInContext(fs.readFileSync(path.join(web, 'engine-adapter.js'), 'utf8'), ctx, { filename: 'engine-adapter.js' });
  for (const id of ['welch', 'mannwhitney']) {
    const t = nested(d => 1 + d); C.engineInto(t, Object.assign({ ans: { C21: 'no', C27: 'yes', C29: 'yes' } }, F3));
    const b = H.build(Object.assign(sheetOf(t), { chosen: { id, factors: 'one' }, options: { order: ['Leaf', 'Pellet'], measure: 'Mass (mg)' }, engine: ENG }));
    const r = await ctx.TallyEngineAdapter.run(A, b);
    assert.deepEqual([r.ok, r.reason, r.primary, r.robustness], [false, NO2, undefined, undefined], id + ': ' + JSON.stringify(r).slice(0, 300));
  }
});
/* 5.3 (the words of the warnings) is in tests/panel-reads-labels-report.test.mjs, beside the page that holds them */

/* ---------------- job polish-1 (28 Nov 2026), fault 3 (docs/jobs/polish-1/DISPROOF.md) ---------------- */
test('polish-1 fault 3: the title row names an ID column after the user picked another: the user\'s ID column is kept and the ID question (C4) is asked, never moved silently', () => {
  const o = mice(); o.Tag = o['Mouse ID'].map((_, i) => 'T' + (i + 1));
  const t = pasted(o);
  C.setRole(t, 2, 'measure', true); C.setRole(t, 3, 'measure', true); C.setRole(t, 0, 'id');   /* the user's pick at C4 */
  X.setLabel(t, 4, 'holds', 'id');   /* the title row then calls the Tag column the ID */
  const s = j(C.steps(t, { C4: 'column' }, FACTS));
  assert.deepEqual(j(C.check(t, { C4: 'column' }, FACTS).ans).C4, 'column');
  assert.ok(s.includes('C4'), 'the ID question stays a step');
  assert.deepEqual(j(X.metaOf(t).labels.cols.map(c => c.role)), ['id', 'none', 'measure', 'measure', 'none'], 'the ID the user picked is kept');
  /* no column labelled ID yet: the title row's column is the ID column and C4 is not asked (as before) */
  const t2 = pasted(o); C.setRole(t2, 2, 'measure', true); C.setRole(t2, 3, 'measure', true); X.setLabel(t2, 4, 'holds', 'id');
  assert.equal(j(C.steps(t2, {}, FACTS)).includes('C4'), false);
  assert.equal(j(X.metaOf(t2).labels.cols.map(c => c.role))[4], 'id');
});
