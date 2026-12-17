// Job panel-reads-labels-gaps (28 Nov 2026), without a page: two gaps left by panel-reads-labels (PR 825).
// (1) The read-back counts what the hand-over counts at every unit level: each one, the cage, the room.
// (2) Groups in rows: whether each person measured one group only is found out (one question, or a "Measured by"
//     column on the sheet), and the hand-over warns when it is so.
// Part 0 tests the code that existed before the job. The highest risk (Checking work 4): on nested data (larvae in
// cages in rooms) the number said back must be the number analysed. All data are invented.
// Run from tally/: node --test tests/panel-reads-labels-gaps.test.mjs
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
const H = require(path.join(web, 'handover.js')), Adapter = require(path.join(web, 'engine-adapter.js'));
const { load } = await import('../engine/results/index.mjs'), { unitRows } = await import('../engine/results/units.mjs');
const A = await load(), ENG = { unitRows: A.unitRows || unitRows };

function pasted(o, rows = 45) {
  const t = { name: 't', rows, cols: Array.from({ length: Object.keys(o).length }, (_, i) => ({ name: `Column ${i + 1}`, cells: new Array(rows).fill('') })) };
  G._bind({ table: () => t, setTable: () => {}, changed: () => {}, columnsChanged: () => {}, say: () => {} }); G.reset();
  const names = Object.keys(o);
  G.paste([names.join('\t'), ...o[names[0]].map((_, r) => names.map(n => o[n][r]).join('\t'))].join('\n'));
  return t;
}
/* 40 larvae, 5 to a cage, 4 cages to a diet (invented). `room`: the room of cage c (0 to 3) of diet d; `who`: who
   measured larva i of cage c of diet d (left out: no such column) */
function data(room, who) {
  const o = { Larva: [], Diet: [], Room: [], Cage: [], 'Mass (mg)': [] }; if (who) o['Measured by'] = [];
  ['Leaf', 'Pellet'].forEach((diet, d) => { for (let c = 0; c < 4; c++) for (let i = 0; i < 5; i++) {
    o.Larva.push(`${diet[0]}${c + 1}-${i + 1}`); o.Diet.push(diet); o.Room.push('R' + room(d, c)); o.Cage.push(`${diet[0]}${c + 1}`); o['Mass (mg)'].push(String(100 + 12 * d + 3 * c - 2 * d * c + ((i * 7 + c * 3 + d) % 5) * 0.5));
    if (who) o['Measured by'].push(who(d, c, i));
  } });
  return o;
}
const TWO_ROOMS_A_DIET = (d, c) => 1 + d * 2 + (c % 2);   /* rooms 1 and 2 hold Leaf, rooms 3 and 4 hold Pellet */
/* the sheet as the screens label it: the mass, the ID, the diet; `cage`: the larvae shared the sheet's Cage column; `room`: the sheet's Room column */
function sheet(o, { cage = true, room = false } = {}) {
  const t = pasted(o);
  C.setRole(t, 4, 'measure', true); C.setRole(t, 0, 'id'); C.setRole(t, 1, 'given');
  if (cage) C.ownHolder(t, 3); else C.labelsOf(t).sheet.together = false;
  if (room) assert.equal(C.ownRoom(t, 2), true);
  return t;
}
const sheetOf = t => ({ cols: t.cols.map(c => ({ name: c.name, cells: c.cells.slice(0, t.rows) })), labels: H.forSheet(j(X.metaOf(t))) });
const build = (t, id = 'welch') => H.build(Object.assign(sheetOf(t), { chosen: { id, factors: 'one' }, options: {}, engine: ENG }));
const facts = reach => ({ answers: Object.assign({ o_differs: { id: 'yes' }, o_given: 'Diet' }, reach ? { o_reach: { id: reach } } : {}) });
const into = (t, ans, reach = 'shared') => { C.engineInto(t, Object.assign({ ans }, facts(reach))); return t; };
const LARVA = { subject: 'larva', subjects: 'larvae', Subject: 'Larva', holder: 'cage', holders: 'cages', Holder: 'Cage' };
const mice = () => ({ 'Mouse ID': Array.from({ length: 8 }, (_, i) => 'M' + (i + 1)), Diet: Array.from({ length: 8 }, (_, i) => (i % 2 ? 'Low fat' : 'High fat')), 'Weight day 0 (g)': Array.from({ length: 8 }, (_, i) => String(21 + i * 0.2)), 'Weight day 7 (g)': Array.from({ length: 8 }, (_, i) => String(22 + i * 0.3)) });

/* ---------------- Part 0: what existed before the job (step 1; all pass on main 11c50e41e) ---------------- */
test('G0.1 the read-back as it was, each larva alone: 40 are said back, 40 are analysed, at the level of each one', () => {
  const t = into(sheet(data(() => 1), { cage: false }), { C21: 'yes' }), b = build(t), rb = j(C.readback(t));
  assert.deepEqual([b.ok, b.unit.level, b.unit.n], [true, 'one', 40], JSON.stringify(b));
  assert.deepEqual([rb.n, rb.k, rb.shared, rb.groups], [40, 40, false, [{ name: 'Leaf', count: 20 }, { name: 'Pellet', count: 20 }]]);
  assert.deepEqual(j(C.readbackLines(t, LARVA)), ['40 larvae, each in its own cage.', '20 got Diet Leaf and 20 got Diet Pellet.', 'Is this correct?']);
});
test('G0.2 the read-back as it was, larvae in cages and the diet given to the whole cage: 8 cages said back, 8 analysed, at the level of the holder', () => {
  const t = into(sheet(data(() => 1)), { C21: 'yes' }), b = build(t), rb = j(C.readback(t));
  assert.deepEqual([b.ok, b.unit.level, b.unit.n], [true, 'holder', 8], JSON.stringify(b));
  assert.deepEqual([rb.n, rb.k, rb.shared, rb.groups], [40, 8, true, [{ name: 'Leaf', count: 4 }, { name: 'Pellet', count: 4 }]]);
  assert.deepEqual(j(C.readbackLines(t, LARVA)), ['40 larvae in 8 cages.', '4 cages got Diet Leaf and 4 cages got Diet Pellet.', 'Is this correct?']);
});
test('G0.3 who measured, as it was: asked where something is compared and the title row does not say; several people (the answer kept as \'yes\') in a sheet of rows is a note only; each compared column with its own person is a warning', () => {
  const t = sheet(data(() => 1));
  assert.ok(j(C.steps(t, {}, facts('shared'))).includes('C28'));
  X.setLabel(t, 4, 'by', 'Aoife');
  assert.equal(j(C.steps(t, {}, facts('shared'))).includes('C28'), false, 'the title row says: not asked');
  const t2 = into(sheet(data(() => 1)), { C21: 'yes', C22: 'yes', C23: 'yes', C24: 'random', C28: 'yes' });
  assert.equal(j(t2.meta.labels.sheet.conduct).measurers, 'several');
  const b = build(t2);
  assert.deepEqual([b.unit.n, j(b.warnings)], [8, []]);
  assert.ok(j(b.notes).some(x => x.code === 'several_people_measured'));
  /* columns compared (weight on day 0 and day 7), each with its own person in the title row */
  const w = pasted(mice()); C.setRole(w, 2, 'measure', true); C.setRole(w, 3, 'measure', true); C.setRole(w, 0, 'id'); C.setDiffers(w, ['when']);
  X.setLabel(w, 2, 'by', 'Aoife'); X.setLabel(w, 3, 'by', 'Ben');
  assert.deepEqual(j(C.conductOf(w, {}, facts())), { measurers: 'several', whoPerColumn: true });
  assert.equal(j(t2.meta.labels.sheet.conduct).whoPerColumn, undefined, 'a sheet of rows has no compared columns');
});
test('G0.4 the words of the warning for compared columns are as they were', () => {
  assert.equal(Adapter.warningWords.measurer_confounded_with_comparison, 'Each column compared was measured by a different person: a difference may come from who measured.');
});

/* ---------------- Part 1: the read-back counts what the hand-over counts (gap 1; each failed before its fix) ---------------- */
const levelOf = rb => rb.level || (rb.shared ? 'holder' : 'one');
test('G1.1 larvae in cages, two rooms a diet, the room\'s own condition was what was given (C29 Yes): the read-back counts and names the rooms, 4 rooms as the hand-over; the cages are said once', () => {
  const t = into(sheet(data(TWO_ROOMS_A_DIET), { room: true }), { C21: 'no', C27: 'yes', C29: 'yes' }), b = build(t), rb = j(C.readback(t));
  assert.equal(t.meta.labels.sheet.reached, 'above');
  assert.deepEqual([b.ok, b.unit.level, b.unit.n], [true, 'bigger', 4], JSON.stringify(b));
  assert.deepEqual([rb.n, rb.k, rb.level, rb.holders, rb.groups], [40, 4, 'bigger', 8, [{ name: 'Leaf', count: 2 }, { name: 'Pellet', count: 2 }]]);
  assert.deepEqual(j(C.readbackLines(t, LARVA)), ['40 larvae in 8 cages.', '2 rooms got Diet Leaf and 2 rooms got Diet Pellet.', 'Is this correct?']);
  assert.doesNotMatch(C.readbackText(t, LARVA), /cages got/, 'never "4 cages got" when rooms are counted');
});
test('G1.2 one room a diet: "1 room got ..." and the hand-over refuses for the same count (1 room in a group)', () => {
  const t = into(sheet(data(d => 1 + d), { room: true }), { C21: 'no', C27: 'yes', C29: 'yes' }), b = build(t), rb = j(C.readback(t));
  assert.deepEqual([b.ok, b.reason, j(b.detail)], [false, 'fewer_than_2_units_per_group', { group: 'Leaf', units: 1, level: 'bigger' }]);
  assert.deepEqual([rb.k, rb.level, rb.groups], [2, 'bigger', [{ name: 'Leaf', count: 1 }, { name: 'Pellet', count: 1 }]]);
  assert.deepEqual(j(C.readbackLines(t, LARVA)).slice(0, 2), ['40 larvae in 8 cages.', '1 room got Diet Leaf and 1 room got Diet Pellet.']);
});
test('G1.3 each larva alone and the room is what was given: the rooms are counted, and the first sentence is as it was', () => {
  const t = into(sheet(data(TWO_ROOMS_A_DIET), { cage: false, room: true }), { C21: 'no', C27: 'yes', C29: 'yes' }), b = build(t), rb = j(C.readback(t));
  assert.deepEqual([b.ok, b.unit.level, b.unit.n], [true, 'bigger', 4], JSON.stringify(b));
  assert.deepEqual([rb.n, rb.k, rb.level, rb.shared, rb.holders], [40, 4, 'bigger', false, undefined]);
  assert.deepEqual(j(C.readbackLines(t, LARVA)), ['40 larvae, each in its own cage.', '2 rooms got Diet Leaf and 2 rooms got Diet Pellet.', 'Is this correct?']);
});
test('G1.4 found in step 1: cages shared and each larva given its own portion: 40 are analysed, so 20 and 20 are said back, never "4 cages got"', () => {
  const t = into(sheet(data(() => 1)), { C21: 'yes' }, 'each'), b = build(t), rb = j(C.readback(t));
  assert.deepEqual([b.ok, b.unit.level, b.unit.n, j(b.warnings)], [true, 'one', 40, ['holders_shared_not_modelled']], JSON.stringify(b));
  assert.deepEqual([rb.n, rb.k, rb.level, rb.holders, rb.groups], [40, 40, 'one', 8, [{ name: 'Leaf', count: 20 }, { name: 'Pellet', count: 20 }]]);
  assert.deepEqual(j(C.readbackLines(t, LARVA)), ['40 larvae in 8 cages.', '20 got Diet Leaf and 20 got Diet Pellet.', 'Is this correct?']);
});
test('G1.5 the invariant (Checking work 4), on nested data: in every case the number said back and its level are the hand-over\'s, group by group', async () => {
  const rooms = { one: () => 1, 'one a diet': d => 1 + d, 'two a diet': TWO_ROOMS_A_DIET, 'three a diet, uneven': (d, c) => 1 + d * 3 + (c % 3), mixed: (d, c) => 1 + (c % 2) };
  let ran = 0, refused = 0; const levels = new Set();
  for (const [name, room] of Object.entries(rooms)) for (const cage of [true, false]) for (const reach of ['shared', 'each', undefined]) for (const c29 of ['yes', 'no', undefined]) for (const spoil of ['', 'left', 'blank room', 'blank cage', 'blank diet', 'sharing not said', 'each start a repeat']) {   /* the last three added on the science review, 28 Nov */
    const t = sheet(data(room), { cage, room: name !== 'one' }), ans = name === 'one' ? { C21: 'yes' } : Object.assign({ C21: 'no', C27: 'yes' }, c29 ? { C29: c29 } : {});
    if (spoil === 'left') C.flag(t, [0, 1, 2, 3, 4], 'Damage', true);          /* a whole cage left out */
    if (spoil === 'blank room') for (let r = 5; r < 10; r++) t.cols[2].cells[r] = '';
    if (spoil === 'blank cage') for (let r = 5; r < 10; r++) t.cols[3].cells[r] = '';
    if (spoil === 'blank diet') for (let r = 5; r < 10; r++) t.cols[1].cells[r] = '';                       /* the hand-over leaves them out as no_group */
    if (spoil === 'sharing not said') delete C.labelsOf(t).sheet.together;                                   /* a holder column and no answer: the hand-over counts the holder */
    if (spoil === 'each start a repeat') { const L = C.labelsOf(t); L.sheet.startRepeat = true; L.cols[2] = { role: 'start' }; }   /* labels of an older project: the start (the Room column here) is the unit */
    into(t, ans, reach);
    const b = build(t), rb = j(C.readback(t)), what = JSON.stringify({ name, cage, reach, c29, spoil });
    if (b.ok) {
      ran++; levels.add(b.unit.level);
      assert.equal(rb.k, b.unit.n, what + ': the number said back is the number analysed');
      assert.equal(levelOf(rb), b.unit.level, what + ': at the same level');
      const r = await A[b.id](b.input, b.options);
      assert.deepEqual(rb.groups.map(g => g.count), j(r.groups.map(g => g.n)), what + ': group by group, as the engine counts');
      assert.equal(rb.groups.reduce((s, g) => s + g.count, 0), rb.k, what);
    } else if (b.reason === 'fewer_than_2_units_per_group') {
      refused++;
      assert.equal(levelOf(rb), b.detail.level, what);
      assert.equal(rb.groups.find(g => g.name === b.detail.group).count, b.detail.units, what);
    } else if (b.reason === 'rooms_tied_to_groups') {
      /* changed 4 Dec 2026 (J6 point 6, manager's yes; external-check-2026-12-04/COMPARISON.md): every room one diet is refused, no test, where the room is not the unit */
      assert.ok(name === 'one a diet' && c29 !== 'yes', what);   /* each diet in one room of its own; two or more rooms a diet run, with the warning */
    } else if (b.reason === 'label_missing' && b.detail === 'together') {
      /* no holder column and sharing not answered: the hand-over runs nothing, and the panel holds that question open, so nothing is said back as analysed */
      assert.deepEqual([spoil, cage], ['sharing not said', false], what);
      assert.notEqual(C.check(t, { C11: undefined, C17: 'yes' }, facts(reach)).open, null, what);
    } else assert.fail(what + ': ' + JSON.stringify(b));
    /* the second sentence names what is counted */
    const second = C.readbackLines(t, LARVA)[1];
    assert.equal(/ rooms? got /.test(second), levelOf(rb) === 'bigger' && rb.unitRole !== 'start', what + ': ' + second);   /* a start that is the unit is never called a room */
    assert.equal(/ cages? got /.test(second), levelOf(rb) === 'holder', what + ': ' + second);
  }
  assert.deepEqual([...levels].sort(), ['bigger', 'holder', 'one'], 'every level is met');
  assert.ok(ran > 300 && refused > 0, `${ran} run, ${refused} refused`);
});

/* ---------------- Part 2: groups in rows: did each person measure one group only? (gap 2; each failed before its fix) ---------------- */
const ONE_ROOM = { C20: 'no', C21: 'yes', C22: 'yes', C23: 'yes', C24: 'random' };
const BY_DIET = d => (d ? 'Ben' : 'Aoife'), BY_TURN = (d, c) => (c % 2 ? 'Ben' : 'Aoife');
const stepsOf = (t, ans, f = facts('shared')) => j(C.steps(t, ans, f));
test('G2.1 one more Yes / No, straight after "Did one person take all the measurements ...?" (Daniel, 28 Nov) and only after its No (kept as \'yes\': several people), only where the groups are in rows', () => {
  const t = sheet(data(() => 1));
  assert.equal(stepsOf(t, ONE_ROOM).includes('C30'), false, 'not before C28 is answered');
  assert.equal(stepsOf(t, Object.assign({ C28: 'no' }, ONE_ROOM)).includes('C30'), false, 'one person: not asked');
  const s = stepsOf(t, Object.assign({ C28: 'yes' }, ONE_ROOM));
  assert.equal(s[s.indexOf('C28') + 1], 'C30', s.join(' '));
  assert.equal(C.check(t, Object.assign({ C28: 'yes' }, ONE_ROOM), facts('shared')).open, 'C30', 'and it is the open question');
  /* the title row names two people in a sheet of rows: C28 is not asked, the new question is */
  const t2 = sheet(data(() => 1)); X.setLabel(t2, 4, 'by', 'Aoife and Ben');
  const s2 = stepsOf(t2, ONE_ROOM);
  assert.deepEqual([s2.includes('C28'), s2.includes('C30')], [false, true]);
  /* one person in the title row: neither */
  const t3 = sheet(data(() => 1)); X.setLabel(t3, 4, 'by', 'Aoife');
  assert.deepEqual([stepsOf(t3, ONE_ROOM).includes('C28'), stepsOf(t3, ONE_ROOM).includes('C30')], [false, false]);
  /* nothing compared between rows: not asked */
  const t4 = pasted(mice()); C.setRole(t4, 2, 'measure', true); C.setRole(t4, 3, 'measure', true); C.setRole(t4, 0, 'id'); C.setDiffers(t4, ['when']);
  assert.equal(j(C.steps(t4, { C28: 'yes' }, { answers: {} })).includes('C30'), false, 'columns over time and no groups: not asked');
  /* columns compared, each with its own person in the title row: the older warning covers it, nothing more is asked */
  X.setLabel(t4, 2, 'by', 'Aoife'); X.setLabel(t4, 3, 'by', 'Ben'); C.setRole(t4, 1, 'given');
  assert.equal(j(C.steps(t4, {}, facts())).includes('C30'), false);
  /* found by the older page walk: three columns over time, Diet in rows, the title row names one person for each column
     (Aoife, Ben, Ben): each measured whole columns, so both diets: nothing is open, nothing is asked, and no answer is read */
  const t5 = pasted(Object.assign(mice(), { 'Weight day 14 (g)': Array.from({ length: 8 }, (_, i) => String(23 + i * 0.4)) }));
  for (const c of [2, 3, 4]) C.setRole(t5, c, 'measure', true); C.setRole(t5, 0, 'id'); C.setRole(t5, 1, 'given'); C.setDiffers(t5, ['when']);
  X.setLabel(t5, 2, 'by', 'Aoife'); X.setLabel(t5, 3, 'by', 'Ben'); X.setLabel(t5, 4, 'by', 'Ben');
  assert.equal(j(C.steps(t5, {}, facts())).includes('C30'), false);
  assert.deepEqual(j(C.conductOf(t5, { C30: 'yes' }, facts())), { measurers: 'several' });
  /* the same sheet with no name on one column: who measured it is open, so it is asked */
  X.setLabel(t5, 4, 'by', '');
  assert.equal(j(C.steps(t5, {}, facts())).includes('C30'), true);
});
test('G2.2 the new question and the new warning line: the nearest approved words, no statistics word, nothing asks the user to name a group', () => {
  assert.equal(C.ask('C30', Object.assign({}, LARVA, { measure: 'mass' })), 'Did each person measure the mass of the larvae in one group only, or in several?');
  assert.deepEqual(j(P.RQ.C30.answers), [['yes', 'Each person measured one group only'], ['some', 'Some people measured one group only, others several'], ['no', 'Each person measured several groups']]);   /* the third answer added on the science review (S1) */
  const BANNED = /\b(what counts as one|experimental unit|which test|statistical test|independent variable|dependent variable|null hypothesis|block|batch|confound|replicate|nested|factor|variable)\b/i;   /* tools/questions-walk.mjs, and test 2.3 of panel-reads-labels */
  const q = P.RQ.C30, all = [q.why, q.text, ...q.answers.map(a => a[1])].join(' ');
  assert.equal(BANNED.test(all), false); assert.equal(/[—–]/.test(all), false);
  assert.equal(P.CQ.C17.roomGroup.join(' | '), '{k} room got {Column} {A} | {k} rooms got {Column} {A}');
  const line = Adapter.warningWords.measurer_confounded_with_groups;
  assert.equal(line, 'Each person measured one group only: a difference between the groups may come from who measured.');
  assert.match(line, /^[A-Z][^<>{}]*\.$/);
  assert.equal(/\b(confound|block|replicat|nested|factor|variable|significan|unit|bias)\w*/i.test(line), false);
  assert.equal(new Set(Object.values(Adapter.warningWords)).size, Object.values(Adapter.warningWords).length, 'each line different');
});
test('G2.3 "Yes" reaches the hand-over as a warning with the result, said once; "No" is the note as before; the 8 cages and every number are the same (nested data)', async () => {
  const base = build(into(sheet(data(() => 1)), Object.assign({ C28: 'no' }, ONE_ROOM)));
  const t = into(sheet(data(() => 1)), Object.assign({ C28: 'yes', C30: 'yes' }, ONE_ROOM));
  assert.deepEqual(j(t.meta.labels.sheet.conduct), { start: 'one', rooms: 'one', unit: 'one', shelf: 'one', placed: 'random', measurers: 'several', whoPerGroup: true });
  const b = build(t);
  /* changed 4 Dec 2026 (J6 point 6, manager's yes; external-check-2026-12-04/COMPARISON.md): each person one group only is refused, no test */
  assert.deepEqual([b.ok, b.reason, b.input], [false, 'measurer_tied_to_groups', undefined], JSON.stringify(b));
  assert.equal(base.ok, true, 'one person: the test as before');
  assert.deepEqual(j(X.cleanLabels(j(t.meta.labels), t.cols.length).sheet.conduct), j(t.meta.labels.sheet.conduct), 'kept on loading');
  assert.deepEqual(j(X.cleanLabels({ sheet: { layout: 'long', conduct: { whoPerGroup: 'yes' } }, cols: [] }, 0).sheet.conduct || null), null, 'only true is kept');
  const no = build(into(sheet(data(() => 1)), Object.assign({ C28: 'yes', C30: 'no' }, ONE_ROOM)));
  assert.deepEqual([no.unit.n, j(no.warnings), j(no.notes).some(x => x.code === 'several_people_measured')], [8, [], true]);
  /* an answer left over is not read: one person after all (the title row says so), or C28 "No" */
  const stale = into(sheet(data(() => 1)), Object.assign({ C28: 'no', C30: 'yes' }, ONE_ROOM));
  assert.equal(j(stale.meta.labels.sheet.conduct).whoPerGroup, undefined);
  const named = sheet(data(() => 1)); X.setLabel(named, 4, 'by', 'Aoife'); into(named, Object.assign({ C28: 'yes', C30: 'yes' }, ONE_ROOM));
  assert.deepEqual([j(named.meta.labels.sheet.conduct).measurers, j(named.meta.labels.sheet.conduct).whoPerGroup], ['one', undefined]);
  /* the room as the unit: the warning all the same, 4 rooms */
  const rooms = build(into(sheet(data(TWO_ROOMS_A_DIET), { room: true }), { C21: 'no', C27: 'yes', C29: 'yes', C28: 'yes', C30: 'yes' }));
  assert.deepEqual([rooms.ok, rooms.reason], [false, 'measurer_tied_to_groups']);   /* changed 4 Dec 2026 (J6 point 6, manager's yes; external-check-2026-12-04/COMPARISON.md): each person one group only is refused, no test */
  /* each larva alone */
  const alone = build(into(sheet(data(() => 1), { cage: false }), Object.assign({ C28: 'yes', C30: 'yes' }, ONE_ROOM)));
  assert.deepEqual([alone.ok, alone.reason], [false, 'measurer_tied_to_groups']);   /* changed 4 Dec 2026 (J6 point 6, manager's yes; external-check-2026-12-04/COMPARISON.md): each person one group only is refused, no test */
});
test('G2.4 a "Measured by" column on the sheet answers it: neither question is asked; each person on one diet only is the warning, people who shared the diets are the note, one person is nothing', () => {
  const made = who => sheet(data(() => 1, who));
  const t = made(BY_DIET);
  assert.deepEqual(j(C.known(t, facts('shared'))), { measurers: 'several', who: true });
  const s = stepsOf(t, ONE_ROOM);
  assert.deepEqual([s.includes('C28'), s.includes('C30')], [false, false]);
  const b = build(into(t, ONE_ROOM));
  assert.equal(j(t.meta.labels.sheet.conduct).whoPerGroup, true);
  assert.deepEqual([b.ok, b.reason], [false, 'measurer_tied_to_groups']);   /* changed 4 Dec 2026 (J6 point 6, manager's yes; external-check-2026-12-04/COMPARISON.md): each person one group only is refused, no test */
  /* Aoife and Ben each measured cages of both diets */
  const t2 = into(made(BY_TURN), ONE_ROOM), b2 = build(t2);
  assert.deepEqual(j(t2.meta.labels.sheet.conduct), { start: 'one', rooms: 'one', unit: 'one', shelf: 'one', placed: 'random', measurers: 'several' });
  assert.deepEqual([b2.unit.n, j(b2.warnings), j(b2.notes).some(x => x.code === 'several_people_measured')], [8, [], true]);
  /* the column wins over an answer given before it was there */
  assert.equal(j(into(made(BY_TURN), Object.assign({ C28: 'yes', C30: 'yes' }, ONE_ROOM)).meta.labels.sheet.conduct).whoPerGroup, undefined);
  /* three people, each on one diet only: still each person one group */
  assert.equal(j(into(made((d, c) => (d ? 'Ben' : c % 2 ? 'Cara' : 'Aoife')), ONE_ROOM).meta.labels.sheet.conduct).whoPerGroup, true);
  /* Aoife measured all Leaf and half of Pellet: changed on the science review (S1, 28 Nov): no longer the note only, the milder warning (test G2.6) */
  const t3 = into(made((d, c) => (d && c % 2 ? 'Ben' : 'Aoife')), ONE_ROOM);
  assert.deepEqual([j(t3.meta.labels.sheet.conduct).measurers, j(t3.meta.labels.sheet.conduct).whoPerGroup], ['several', 'some']);
  /* one person */
  const t4 = into(made(() => 'Aoife'), ONE_ROOM), b4 = build(t4);
  assert.equal(j(t4.meta.labels.sheet.conduct).measurers, 'one');
  assert.deepEqual([j(b4.warnings), j(b4.notes).some(x => x.code === 'several_people_measured')], [[], false]);
  /* rows left out are not read: Ben's only Leaf cage is left out, so each person is on one diet only */
  const t5 = made((d, c) => (d || c === 0 ? 'Ben' : 'Aoife')); C.flag(t5, [0, 1, 2, 3, 4], 'Damage', true); into(t5, ONE_ROOM);
  assert.equal(j(t5.meta.labels.sheet.conduct).whoPerGroup, true);
  /* the column of who measured is never taken for the groups */
  const o = data(() => 1, BY_TURN); delete o.Room; delete o.Cage;
  const p = pasted(o); C.setRole(p, 2, 'measure', true); C.setRole(p, 0, 'id');
  assert.equal(C.findGiven(p, { answers: {} }), 1, 'Diet, though "Measured by" also holds words that repeat');
});
test('G2.5 the hand-over reads the record: only where groups in rows are compared; each compared column with its own person keeps its own warning; every code of how the study was run has its line for the pages', () => {
  const run = c => { const t = sheet(data(() => 1)); C.engineInto(t, facts('shared')); t.meta.labels.sheet.conduct = c; return build(t); };
  /* changed 4 Dec 2026 (J6 point 6, manager's yes; external-check-2026-12-04/COMPARISON.md): each person one group, or each compared column its own person, is refused, no test */
  assert.deepEqual([run({ measurers: 'several', whoPerGroup: true }).reason], ['measurer_tied_to_groups']);
  assert.deepEqual([run({ measurers: 'several', whoPerColumn: true, whoPerGroup: true }).reason], ['measurer_tied_to_comparison']);
  assert.deepEqual(j(run({ measurers: 'one', whoPerGroup: true }).warnings), [], 'one person: nothing');
  const src = fs.readFileSync(path.join(web, 'handover.js'), 'utf8');
  const codes = [...new Set([...src.slice(src.indexOf('function conduct(')).matchAll(/warn\((?:every \? )?'([a-z_0-9]+)'(?: : '([a-z_0-9]+)')?\)/g)].flatMap(m => [m[1], m[2]].filter(Boolean)))];
  assert.ok(codes.includes('measurer_holds_one_group') && codes.length === 6, codes.join(' '));   /* 10 since the science review (S1); 6 since J6 point 6 (4 Dec 2026): four "every level one group" warnings are refusals (rooms only where each group has one room) */
  for (const code of ['rooms_tied_to_groups', 'groups_tied_to_place', 'start_day_tied_to_comparison', 'measurer_tied_to_comparison', 'measurer_tied_to_groups']) assert.equal(typeof Adapter.reasonWords(code, x => x), 'string', code);
  for (const code of codes) assert.equal(typeof Adapter.warningWords[code], 'string', code);
});

/* ---------------- Part 3: the science review of 28 Nov (S1 and polish a, c; each failed before its fix) ---------------- */
/* 18 animals each alone, three groups A, B, C (invented); `who`: who measured animal i of group g */
function three(who) {
  const o = { Animal: [], Group: [], 'Mass (mg)': [], 'Measured by': [] };
  ['A', 'B', 'C'].forEach((g, k) => { for (let i = 0; i < 6; i++) { o.Animal.push(g + (i + 1)); o.Group.push(g); o['Mass (mg)'].push(String(50 + 4 * k + ((i * 5 + k) % 4) * 0.5)); o['Measured by'].push(who(k, i)); } });
  if (!who(0, 0) && !who(1, 0) && !who(2, 0)) delete o['Measured by'];
  const t = pasted(o); C.setRole(t, 2, 'measure', true); C.setRole(t, 0, 'id'); C.setRole(t, 1, 'given'); C.labelsOf(t).sheet.together = false;
  return t;
}
const F0 = { answers: { o_differs: { id: 'yes' } } };
const run3 = (t, ans) => { C.engineInto(t, Object.assign({ ans }, F0)); return build(t, 'welchanova'); };
test('G2.6 S1: some people measured one group only (Aoife: A; Ben: B and C): the milder warning, the twin of the rooms\' one, never the note alone; with two groups too; said once; the numbers are the same', () => {
  const t = three(k => (k ? 'Ben' : 'Aoife'));
  assert.equal(C.whoByGroup(t, F0), 'some');
  const b = run3(t, ONE_ROOM), plain = run3(three(() => ''), Object.assign({ C28: 'no' }, ONE_ROOM));
  assert.equal(j(t.meta.labels.sheet.conduct).whoPerGroup, 'some');
  assert.deepEqual([b.ok, b.unit.n, j(b.warnings)], [true, 18, ['measurer_holds_one_group']], JSON.stringify(b));
  assert.equal(j(b.notes).some(x => x.code === 'several_people_measured'), false, 'said once, as the warning');
  assert.deepEqual(j(b.input), j(plain.input), 'the numbers handed to the engine are the same');
  /* each person on one group only (Aoife: A; Ben: B; Cara: C): the full warning, as before */
  assert.deepEqual([run3(three(k => ['Aoife', 'Ben', 'Cara'][k]), ONE_ROOM).reason], ['measurer_tied_to_groups']);   /* changed 4 Dec 2026 (J6 point 6, manager's yes; external-check-2026-12-04/COMPARISON.md): each person one group only is refused, no test */
  /* everyone measured some of every group: the note, no warning */
  const mixed = run3(three((k, i) => (i % 2 ? 'Ben' : 'Aoife')), ONE_ROOM);
  assert.deepEqual([j(mixed.warnings), j(mixed.notes).some(x => x.code === 'several_people_measured')], [[], true]);
  /* two groups, Aoife all of Leaf and half of Pellet, Ben the rest of Pellet: Ben is on one diet only: the milder warning (NOTES.md says why) */
  const two = build(into(sheet(data(() => 1, (d, c) => (d && c % 2 ? 'Ben' : 'Aoife'))), ONE_ROOM));
  assert.deepEqual([two.unit.n, j(two.warnings)], [8, ['measurer_holds_one_group']]);
  /* the record alone, and kept on loading */
  const rec = c => { const x = sheet(data(() => 1)); C.engineInto(x, facts('shared')); x.meta.labels.sheet.conduct = c; return build(x); };
  assert.deepEqual(j(rec({ measurers: 'several', whoPerGroup: 'some' }).warnings), ['measurer_holds_one_group']);
  assert.deepEqual(j(rec({ measurers: 'one', whoPerGroup: 'some' }).warnings), []);
  assert.deepEqual(j(X.cleanLabels({ sheet: { layout: 'long', conduct: { whoPerGroup: 'some' } }, cols: [] }, 0).sheet.conduct), { whoPerGroup: 'some' });
  assert.deepEqual(j(X.cleanLabels({ sheet: { layout: 'long', conduct: { whoPerGroup: 'most' } }, cols: [] }, 0).sheet.conduct || null), null);
});
test('G2.7 S1: the question takes it too: a third answer "Some of them" gives the milder warning; its line for the pages is the twin of the rooms\' line', () => {
  const t = into(sheet(data(() => 1)), Object.assign({ C28: 'yes', C30: 'some' }, ONE_ROOM)), b = build(t);
  assert.equal(j(t.meta.labels.sheet.conduct).whoPerGroup, 'some');
  assert.deepEqual([b.unit.level, b.unit.n, j(b.warnings), j(b.notes).some(x => x.code === 'several_people_measured')], ['holder', 8, ['measurer_holds_one_group'], false]);
  assert.equal(C.check(sheet(data(() => 1)), Object.assign({ C28: 'yes', C30: 'some' }, ONE_ROOM), facts('shared')).open !== 'C30', true, 'answered');
  const line = Adapter.warningWords.measurer_holds_one_group;
  assert.equal(line, 'Some people measured one group only: a difference between the groups may come partly from who measured.');
  assert.equal(Adapter.warningWords.room_holds_one_group, 'Some rooms held one treatment group only: a difference between the treatment groups may come partly from the rooms.', 'its twin');
  assert.match(line, /^[A-Z][^<>{}]*\.$/);
  assert.equal(/\b(confound|block|replicat|nested|factor|variable|significan|unit|bias)\w*/i.test(line), false);
  const BANNED = /\b(what counts as one|experimental unit|which test|statistical test|independent variable|dependent variable|null hypothesis|block|batch|confound|replicate|nested|factor|variable)\b/i;
  assert.equal(BANNED.test(P.RQ.C30.answers.map(a => a[1]).join(' ')), false);
});
test('G2.8 polish a: people whose groups do not differ are not "each on one group": two people both on Leaf only and nobody named for Pellet is no warning; blank names are never a person', () => {
  const t = sheet(data(() => 1, (d, c) => (d ? '' : c % 2 ? 'Ben' : 'Aoife')));
  assert.equal(C.whoByGroup(t, facts('shared')), 'none');
  const b = build(into(t, ONE_ROOM));
  assert.equal(j(t.meta.labels.sheet.conduct).whoPerGroup, undefined);
  assert.deepEqual([b.unit.n, j(b.warnings), j(b.notes).some(x => x.code === 'several_people_measured')], [8, [], true]);
  /* three groups, Aoife and Ben both on A only, Cara on B and C: one group is all some people saw, and the groups differ: the milder warning */
  assert.equal(C.whoByGroup(three((k, i) => (k ? 'Cara' : i % 2 ? 'Ben' : 'Aoife')), F0), 'some');
});
test('G2.9 polish c: the question is asked only where the hand-over compares groups in rows: its own reading of a wide sheet (find().wide), sheet by sheet; and never because the columns themselves are the groups', () => {
  for (const layout of ['long', 'wide']) for (const differs of [undefined, 'given', 'kind', 'when', 'measurements']) {
    const t = pasted(mice()); C.setRole(t, 2, 'measure', true); C.setRole(t, 3, 'measure', true); C.setRole(t, 0, 'id'); C.setRole(t, 1, 'given');
    const S = C.labelsOf(t).sheet; S.layout = layout; if (differs) { S.differs = differs; S.differsAll = [differs]; } else { delete S.differs; delete S.differsAll; }
    const w = H.find(sheetOf(t)), asked = j(C.steps(t, { C28: 'yes' }, facts())).includes('C30');
    assert.equal(w.ok, true);
    assert.equal(asked, !w.wide, `${layout} ${differs}: asked ${asked}, the hand-over reads the columns as the groups ${w.wide}`);
    assert.equal(C.rowGroups(t, facts()), !w.wide);
  }
  /* two columns that differ in what was measured and in what was given, no column of groups, and nothing said of groups in rows */
  const t = pasted(mice()); C.setRole(t, 2, 'measure', true); C.setRole(t, 3, 'measure', true); C.setRole(t, 0, 'id'); C.setDiffers(t, ['measurements', 'given']);
  assert.equal(j(C.steps(t, { C28: 'yes' }, { answers: {} })).includes('C30'), false);
  assert.equal(j(C.conductOf(t, { C28: 'yes', C30: 'yes' }, { answers: {} })).whoPerGroup, undefined);
});
