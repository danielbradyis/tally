// Job c30-people (28 Nov 2026), without a page: who measured, in Daniel's design of 28 Nov
// (docs/design/raw/2026-11-28-daniel-answers-q159-to-q162-...txt, item 1): one question, "Did one person take all the
// measurements ...?"; on "No", "Who took the measurements?" and a box of initials that starts from the title row's
// "Measured by". Whether the person goes with the group is still found out (a "Measured by" column, else one question),
// and the hand-over warns. Highest risk (Checking work 4): on nested data (larvae in cages) the 8 cages stay 8.
// All data are invented. Run from tally/: node --test tests/c30-people.test.mjs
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
/* 40 larvae, 5 to a cage, 4 cages to a diet (invented); `who`: who measured cage c of diet d (left out: no such column) */
function data(who) {
  const o = { Larva: [], Diet: [], Cage: [], 'Mass (mg)': [] }; if (who) o['Measured by'] = [];
  ['Leaf', 'Pellet'].forEach((diet, d) => { for (let c = 0; c < 4; c++) for (let i = 0; i < 5; i++) {
    o.Larva.push(`${diet[0]}${c + 1}-${i + 1}`); o.Diet.push(diet); o.Cage.push(`${diet[0]}${c + 1}`); o['Mass (mg)'].push(String(100 + 12 * d + 3 * c - 2 * d * c + ((i * 7 + c * 3 + d) % 5) * 0.5));
    if (who) o['Measured by'].push(who(d, c));
  } });
  return o;
}
const MASS = 3;
/* the sheet as the screens label it: the mass, the ID, the diet, and the larvae shared the sheet's Cage column */
function sheet(o) { const t = pasted(o); C.setRole(t, MASS, 'measure', true); C.setRole(t, 0, 'id'); C.setRole(t, 1, 'given'); C.ownHolder(t, 2); return t; }
const sheetOf = t => ({ cols: t.cols.map(c => ({ name: c.name, cells: c.cells.slice(0, t.rows) })), labels: H.forSheet(j(X.metaOf(t))) });
const build = t => H.build(Object.assign(sheetOf(t), { chosen: { id: 'welch', factors: 'one' }, options: {}, engine: ENG }));
const FACTS = { answers: { o_differs: { id: 'yes' }, o_given: 'Diet', o_reach: { id: 'shared' } } };
const into = (t, ans) => { C.engineInto(t, Object.assign({ ans }, FACTS)); return t; };
const stepsOf = (t, ans) => j(C.steps(t, ans, FACTS));
const ONE_ROOM = { C20: 'no', C21: 'yes', C22: 'yes', C23: 'yes', C24: 'random' };
const LARVA = { subject: 'larva', subjects: 'larvae', Subject: 'Larva', holder: 'cage', holders: 'cages', Holder: 'Cage' };
const by = (t, c) => X.labelValue(t, c, 'by');
/* the mice of two weighings side by side (invented): columns 2 and 3 are the measurements, over time */
function mice() {
  const t = pasted({ 'Mouse ID': Array.from({ length: 8 }, (_, i) => 'M' + (i + 1)), Diet: Array.from({ length: 8 }, (_, i) => (i % 2 ? 'Low fat' : 'High fat')), 'Weight day 0 (g)': Array.from({ length: 8 }, (_, i) => String(21 + i * 0.2)), 'Weight day 7 (g)': Array.from({ length: 8 }, (_, i) => String(22 + i * 0.3)) });
  C.setRole(t, 2, 'measure', true); C.setRole(t, 3, 'measure', true); C.setRole(t, 0, 'id'); C.setRole(t, 1, 'given'); C.setDiffers(t, ['when']);
  return t;
}
const WORDS = fs.readFileSync(path.join(tally, 'docs', 'design', 'raw', fs.readdirSync(path.join(tally, 'docs', 'design', 'raw')).find(f => f.startsWith('2026-11-28-daniel-answers-q159-to-q162'))), 'utf8');

test('P1 the words: Daniel\'s question of 28 Nov with the field\'s own word, never "animals"; Yes / No; his second question and a box; no statistics word; the saved answers keep their meaning', () => {
  assert.ok(WORDS.includes('did one person take all the measurements from all animals?') && WORDS.includes('Who took measurements, list all'), 'his words file');
  assert.equal(C.ask('C28', LARVA), 'Did one person take all the measurements from all the larvae?');
  assert.equal(C.ask('C28', { subject: 'plant', subjects: 'plants' }), 'Did one person take all the measurements from all the plants?');
  assert.equal(C.ask('C28', C.fieldWords(null, {}, '')), 'Did one person take all the measurements?', 'no field chosen: no borrowed word');
  const q = P.RQ.C28;
  assert.deepEqual(j(q.answers), [['no', 'Yes'], ['yes', 'No']], 'the ids are those of the question it replaces: yes is several people');
  assert.deepEqual([q.who, q.whoEg, q.fill], ['Who took the measurements?', 'List all their initials, for example AB, CD.', undefined]);
  const all = [q.text, q.neutral, q.who, q.whoEg, q.next, ...q.answers.map(a => a[1])].join(' ');
  const BANNED = /\b(what counts as one|experimental unit|which test|statistical test|independent variable|dependent variable|null hypothesis|block|batch|confound|replicate|nested|factor|variable|animals?)\b/i;   /* tools/questions-walk.mjs, and "animals" */
  assert.equal(BANNED.test(all), false, all); assert.equal(/[—–]/.test(all), false);
});
test('P2 "Yes", one person: nothing more is asked, nothing is written, the result carries no line about who measured; 8 cages (nested data)', () => {
  const t = sheet(data()), s = stepsOf(t, Object.assign({ C28: 'no' }, ONE_ROOM));
  assert.equal(stepsOf(t, ONE_ROOM)[stepsOf(t, ONE_ROOM).indexOf('C24') + 1], 'C28', 'asked after the place');
  assert.deepEqual([s.includes('C28'), s.includes('C30')], [true, false]);
  assert.notEqual(C.check(t, Object.assign({ C28: 'no' }, ONE_ROOM), FACTS).open, 'C28', 'answered');
  const b = build(into(t, Object.assign({ C28: 'no' }, ONE_ROOM)));
  assert.equal(j(t.meta.labels.sheet.conduct).measurers, 'one');
  assert.deepEqual([b.ok, b.unit.level, b.unit.n, j(b.warnings), j(b.notes).some(x => x.code === 'several_people_measured')], [true, 'holder', 8, [], false], JSON.stringify(b));
  assert.equal(by(t, MASS), '');
});
test('P3 the box: initials with commas between, full stops taken away, each person once; text stays text', () => {
  assert.deepEqual(j(C.peopleOf('A.B., cd ,ab; EF')), ['AB', 'cd', 'EF']);
  assert.deepEqual(j(C.peopleOf('AB and CD / EF & GH + IJ')), ['AB', 'CD', 'EF', 'GH', 'IJ'], 'as the title row is read');
  assert.deepEqual(j(C.peopleOf('  ,, . ,')), []);
  assert.deepEqual(j(C.peopleOf(null)), []);
  assert.deepEqual(j(C.peopleOf('<img src=x onerror=alert(1)>, AB')), ['<img src=x onerror=alert(1)>', 'AB'], 'kept as text, never run');
  assert.ok(C.peopleOf('A,'.repeat(4000)).length <= 150, 'a long paste is cut');
});
test('P4 "No" and two sets of initials typed: they are kept in the title row\'s "Measured by" of the measurement column, the question stays answered, and the follow-up is the next question', () => {
  const t = sheet(data()), ans = Object.assign({ C28: 'yes' }, ONE_ROOM);
  assert.equal(C.check(t, ans, FACTS).open, 'C30', 'before the names: who measured each group is open');
  assert.deepEqual(j(C.setPeople(t, C.peopleOf('A.B., CD'))), [MASS]);
  assert.equal(by(t, MASS), 'AB, CD');
  assert.deepEqual([0, 1, 2].map(c => by(t, c)), ['', '', ''], 'no other column is written');
  assert.deepEqual(j(C.titleRow(t).people), ['AB', 'CD']);
  assert.deepEqual(j(C.known(t, FACTS)), { measurers: 'several' });
  const s = stepsOf(t, ans);
  assert.equal(s[s.indexOf('C28') + 1], 'C30', 'Back still comes to the question: ' + s.join(' '));
  assert.deepEqual(j(C.setPeople(t, ['AB', 'CD'])), [], 'the same list again: nothing is written');
  /* one name only is not "No": nothing is written, so the title row never says one person after the user said No */
  const t2 = sheet(data()); assert.deepEqual(j(C.setPeople(t2, ['AB'])), []); assert.equal(by(t2, MASS), '');
  assert.equal(j(into(t2, ans).meta.labels.sheet.conduct).measurers, 'several');
});
test('P5 initials already in the title row: one name over one of two measurement columns leaves the question open and is what the box starts from; over every measurement column it settles it', () => {
  const t = mice(); X.setLabel(t, 2, 'by', 'A.B.');
  assert.equal(j(C.known(t, FACTS)).measurers, undefined, 'the other column is open');
  assert.ok(stepsOf(t, {}).includes('C28'));
  assert.deepEqual(j(C.peopleOf(C.titleRow(t).people.join(', '))), ['AB'], 'the box starts from it, without its full stops');
  /* "Yes": that one person measured everything */
  assert.equal(j(C.conductOf(t, { C28: 'no' }, FACTS)).measurers, 'one');
  /* "No", and CD is added: the first column keeps its own name, the second takes the list */
  assert.deepEqual(j(C.setPeople(t, C.peopleOf('AB, CD'))), [3]);
  assert.deepEqual([by(t, 2), by(t, 3)], ['A.B.', 'AB, CD']);
  assert.equal(j(C.known(t, FACTS)).measurers, 'several');
  /* settled by the title row alone */
  const one = mice(); X.setLabel(one, 2, 'by', 'AB'); X.setLabel(one, 3, 'by', 'AB');
  assert.equal(j(C.known(one, FACTS)).measurers, 'one'); assert.equal(stepsOf(one, {}).includes('C28'), false);
  const two = mice(); X.setLabel(two, 2, 'by', 'AB, CD');
  assert.equal(j(C.known(two, FACTS)).measurers, 'several'); assert.equal(stepsOf(two, {}).includes('C28'), false, 'two people named: not asked');
});
test('P6 initials edited in the box: a name taken out leaves the title row, a name added goes in; the title row wins over an answer it no longer bears out', () => {
  const t = mice(); X.setLabel(t, 2, 'by', 'AB'); X.setLabel(t, 3, 'by', 'XY');
  assert.deepEqual(j(C.setPeople(t, C.peopleOf('AB, CD'))), [3], 'XY was taken out');
  assert.deepEqual([by(t, 2), by(t, 3), j(C.titleRow(t).people)], ['AB', 'AB, CD', ['AB', 'CD']]);
  const s = sheet(data()); C.setPeople(s, ['AB', 'CD']); C.setPeople(s, C.peopleOf('AB, EF'));
  assert.equal(by(s, MASS), 'AB, EF');
  /* the user then types one name over the column: one person, whatever was answered */
  X.setLabel(s, MASS, 'by', 'AB');
  const ans = Object.assign({ C28: 'yes', C30: 'yes' }, ONE_ROOM);
  assert.deepEqual([stepsOf(s, ans).includes('C28'), stepsOf(s, ans).includes('C30')], [false, false]);
  assert.deepEqual([j(into(s, ans).meta.labels.sheet.conduct).measurers, j(s.meta.labels.sheet.conduct).whoPerGroup], ['one', undefined]);
  assert.deepEqual(j(build(s).warnings), []);
});
test('P7 two people, each measuring one group: typed in the box, the follow-up is asked and its "Yes" is the warning; in a "Measured by" column it is found from the data and nothing is asked; 8 cages and the same numbers either way (nested data)', () => {
  const base = build(into(sheet(data()), Object.assign({ C28: 'no' }, ONE_ROOM)));
  /* typed: no column says who measured which larva */
  const t = sheet(data()); C.setPeople(t, ['AB', 'CD']);
  const s = stepsOf(t, ONE_ROOM);
  assert.deepEqual([s.includes('C28'), s.includes('C30')], [false, true], 'a sheet whose title row already names the two: only the follow-up');
  assert.equal(C.check(t, ONE_ROOM, FACTS).open, 'C30');
  const b = build(into(t, Object.assign({ C30: 'yes' }, ONE_ROOM)));
  assert.deepEqual(j(t.meta.labels.sheet.conduct), { start: 'one', rooms: 'one', unit: 'one', shelf: 'one', placed: 'random', measurers: 'several', whoPerGroup: true });
  /* changed 4 Dec 2026 (J6 point 6, manager's yes; docs/jobs/external-check-2026-12-04/COMPARISON.md and Daniel's raw/2026-12-04-daniel-blind-check-regression-suite-and-website-summary-*): each person one group only is refused, no test */ 
  assert.deepEqual([b.ok, b.reason, b.input], [false, 'measurer_tied_to_groups', undefined], JSON.stringify(b));
  assert.equal(base.ok, true, 'one person: the test as before');
  const no = build(into(sheet(data()), Object.assign({ C28: 'yes', C30: 'no' }, ONE_ROOM)));
  assert.deepEqual([no.unit.n, j(no.warnings), j(no.notes).some(x => x.code === 'several_people_measured')], [8, [], true], 'they shared the groups: a note');
  /* in the data: AB measured every Leaf cage, CD every Pellet cage */
  const d = sheet(data(k => (k ? 'CD' : 'AB'))), sd = stepsOf(d, ONE_ROOM);
  assert.deepEqual([sd.includes('C28'), sd.includes('C30')], [false, false]);
  const bd = build(into(d, ONE_ROOM));
  assert.deepEqual([bd.ok, bd.reason], [false, 'measurer_tied_to_groups']);   /* changed 4 Dec 2026 (J6 point 6, manager's yes; docs/jobs/external-check-2026-12-04/COMPARISON.md and Daniel's raw/2026-12-04-daniel-blind-check-regression-suite-and-website-summary-*): each person one group only is refused, no test */
  /* in the data, by turns: each measured cages of both diets: no warning */
  const turn = build(into(sheet(data((k, c) => (c % 2 ? 'CD' : 'AB'))), ONE_ROOM));
  assert.deepEqual([turn.unit.n, j(turn.warnings)], [8, []]);
});
