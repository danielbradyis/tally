// The figure page draws the open project's own datasheet (study.js): its labels, its groups, and the n the
// hand-over counts. Nested data (plants in pots, larvae in cages) give one dot per unit or no figure, never rows.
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

/* 12 mice in two groups, one row each, two measures */
const MICE = {
  Mouse: ['M1', 'M2', 'M3', 'M4', 'M5', 'M6', 'M7', 'M8', 'M9', 'M10', 'M11', 'M12'],
  Treatment: ['Vehicle', 'Vehicle', 'Vehicle', 'Vehicle', 'Vehicle', 'Vehicle', 'Drug', 'Drug', 'Drug', 'Drug', 'Drug', 'Drug'],
  'Body weight (g)': ['24.1', '25.3', '23.8', '26.0', '24.7', '25.1', '21.9', '22.4', '20.8', '23.0', '21.5', '22.2'],
  ALT: ['41', '38', '45', '40', '43', '39', '62', '58', '66', '60', '63', '59'],
};
const MICE_ROLES = ['id', 'given', 'measure', 'measure'];

test('own data: the measures, units, groups and values are the sheet’s own, in the sheet’s order', () => {
  const s = fromSheet({ cols: C(MICE), labels: L(MICE_ROLES), title: 'Liver study', engine: E });
  assert.equal(s.ok, true);
  assert.equal(s.own, true);
  assert.deepEqual(plain(s.measures.map(m => [m.name, m.unit])), [['Body weight', 'g'], ['ALT', '']]);
  assert.deepEqual(plain(s.measures[0].groups), [{ name: 'Vehicle', values: [24.1, 25.3, 23.8, 26.0, 24.7, 25.1] }, { name: 'Drug', values: [21.9, 22.4, 20.8, 23.0, 21.5, 22.2] }]);
  assert.equal(s.given, 'Treatment');
  assert.equal(s.title, 'Liver study');
  assert.equal(s.measures[0].counted.n, 12);
  assert.equal(s.measures[0].counted.averaged, false);
});

test('own data: the figure draws, and neither it nor its caption carries a word of the example study', () => {
  const s = fromSheet({ cols: C(MICE), labels: L(MICE_ROLES), engine: E }), page = M.start(s);
  const r = M.draw(page.figures[0], s, F);
  assert.equal(r.ok, true);
  assert.equal(r.items.length, 2);
  assert.match(r.svg, /Body weight \(g\)/);
  assert.match(r.svg, />Vehicle</); assert.match(r.svg, />Drug</);
  assert.doesNotMatch(r.svg, /ALT \(/, 'a measure without a unit has no empty brackets');
  const cap = words(r.caption);
  assert.match(cap, /^Figure 1\. Body weight \(A\) and ALT \(B\) by Treatment\. Each dot is one row of the datasheet \(n = 6 per group\)\./);
  assert.doesNotMatch(cap, SILK); assert.doesNotMatch(r.svg, SILK);
  assert.match(cap, /Bracket: mean and 95% CI\. The P value above is from Welch's t-test\.$/, 'two groups: one test, nothing adjusted');
});

test('own data: the title row’s own words for what one row is are used when the user gave them', () => {
  const s = fromSheet({ cols: C(MICE), labels: L(MICE_ROLES), info: [{ one: 'mouse', many: 'mice' }], engine: E });
  const cap = words(M.draw(M.start(s).figures[0], s, F).caption);
  assert.match(cap, /^Figure 1\. Body weight \(A\) and ALT \(B\) of mice by Treatment\. Each dot is one mouse \(n = 6 mice per group\)\./);
});

test('own data: a row the sheet marks as left out is not drawn or counted', () => {
  const labels = L(MICE_ROLES, { left: [{ row: 0, why: 'left_out', text: 'escaped' }] });
  const s = fromSheet({ cols: C(MICE), labels, engine: E });
  assert.deepEqual(plain(s.measures[0].groups.map(g => g.values.length)), [5, 6]);
  assert.match(words(M.draw(M.start(s).figures[0], s, F).caption), /\(Vehicle n = 5, Drug n = 6\)/);
});

test('own data: three groups: the caption says the P values are adjusted for the three pairs', () => {
  const o = { Dish: [], Dose: [], 'Cells (per mm2)': [] };
  ['0', '10', '100'].forEach((dose, k) => [0, 1, 2, 3, 4].forEach(i => { o.Dish.push('D' + (k * 5 + i + 1)); o.Dose.push(dose); o['Cells (per mm2)'].push(String(200 + 40 * k + ((i * 7 + k) % 5) * 6)); }));
  const s = fromSheet({ cols: C(o), labels: L(['id', 'given', 'measure']), engine: E }), r = M.draw(M.start(s).figures[0], s, F);
  assert.equal(r.ok, true);
  assert.match(words(r.caption), /^Figure 1\. Cells by Dose\. Each dot is one row of the datasheet \(n = 5 per group\)\. Bracket: mean and 95% CI\. P values above are from Welch's t-test for each pair, Holm-adjusted\.$/);
});

test('own data: one measure and no group column still draws', () => {
  const s = fromSheet({ cols: C({ Sample: ['a', 'b', 'c', 'd'], 'Length (mm)': ['3.1', '3.4', '2.9', '3.3'] }), labels: L(['id', 'measure']), engine: E });
  assert.equal(s.ok, true);
  const r = M.draw(M.start(s).figures[0], s, F);
  assert.equal(r.ok, true);
  assert.match(words(r.caption), /^Figure 1\. Length\. Each dot is one row of the datasheet \(n = 4\)\./);
});

test('own data: groups set side by side (one column per group) are one measure', () => {
  const s = fromSheet({ cols: C({ 'Control (mm)': ['3.1', '3.4', '2.9'], 'Treated (mm)': ['4.1', '4.4', '3.9'] }), labels: { sheet: { layout: 'wide', differs: 'given', paired: false, together: false }, cols: [{ role: 'measure', unit: 'mm' }, { role: 'measure', unit: 'mm' }] }, measure: 'Root length', engine: E });
  assert.equal(s.ok, true);
  assert.deepEqual(plain(s.measures.map(m => [m.name, m.unit, m.groups.map(g => g.values.length)])), [['Root length', 'mm', [3, 3]]]);
  const r = M.draw(M.start(s).figures[0], s, F);
  assert.equal(r.ok, true);
  assert.match(words(r.caption), /^Figure 1\. Root length\. Each dot is one value \(n = 3 per group\)\./);
});

/* nested: 2 feeds x 3 pots x 4 plants; the feed went to the whole pot, so the pot is the unit (n = 6, never 24) */
function plants() {
  const o = { Plant: [], Feed: [], Pot: [], 'Height (cm)': [] }, means = {};
  ['None', 'Nitrate'].forEach((feed, d) => { for (let c = 0; c < 3; c++) { const vals = [];
    for (let i = 0; i < 4; i++) { const v = 30 + 6 * d + 2 * c + ((i * 5 + c * 3 + d) % 4) * 0.5; vals.push(v); o.Plant.push(`${feed[0]}${c + 1}-${i + 1}`); o.Feed.push(feed); o.Pot.push(`${feed[0]}${c + 1}`); o['Height (cm)'].push(String(v)); }
    (means[feed] = means[feed] || []).push(vals.reduce((a, v) => a + v, 0) / 4); } });
  return { cols: C(o), means };
}
const NEST = plants(), NEST_ROLES = ['id', 'given', 'holder', 'measure'];

test('nested data: plants in pots, the feed given to the whole pot: one dot per pot (n = 3 per group from 24 rows), and the caption says so', () => {
  const s = fromSheet({ cols: NEST.cols, labels: L(NEST_ROLES, { together: true, reached: 'holder' }), engine: E });
  assert.equal(s.ok, true);
  assert.deepEqual(plain(s.measures[0].groups.map(g => g.values.length)), [3, 3]);
  s.measures[0].groups.forEach(g => g.values.forEach((v, i) => assert.ok(Math.abs(v - NEST.means[g.name][i]) < 1e-12, 'a dot is the pot’s mean')));
  assert.deepEqual(plain({ level: s.counted.level, n: s.counted.n, rows: s.counted.rows, averaged: s.counted.averaged }), { level: 'holder', n: 6, rows: 24, averaged: true });
  const r = M.draw(M.start(s).figures[0], s, F);
  assert.equal(r.ok, true);
  assert.equal(r.items[0].numbers.length, 2);
  assert.deepEqual(plain(r.items[0].numbers.map(x => x.n)), [3, 3], 'the figure’s own n is the pots');
  assert.equal((r.svg.match(/data-el="point"/g) || r.svg.match(/<circle/g) || []).length >= 6, true);
  assert.match(words(r.caption), /^Figure 1\. Height by Feed\. Each dot is one pot, the mean of its rows \(n = 3 per group\)\./);
});

test('nested data: where the feed reached each plant on its own, the plants are counted (n = 12 per group) and the caption says rows', () => {
  const s = fromSheet({ cols: NEST.cols, labels: L(NEST_ROLES, { together: true, reached: 'each' }), engine: E });
  assert.equal(s.ok, true);
  assert.deepEqual(plain(s.measures[0].groups.map(g => g.values.length)), [12, 12]);
  assert.match(words(M.draw(M.start(s).figures[0], s, F).caption), /Each dot is one row of the datasheet \(n = 12 per group\)\./);
});

test('nested data: without the engine’s unit means nothing is drawn (never the 24 rows)', () => {
  const s = fromSheet({ cols: NEST.cols, labels: L(NEST_ROLES, { together: true, reached: 'holder' }) });
  assert.deepEqual(plain([s.ok, s.reason, s.detail, s.measures === undefined]), [false, 'engine_needed', 'unitRows', true]);
  assert.deepEqual(plain(P.words.whyLines(s)), ['Tally cannot draw a figure from this datasheet yet.'], 'one plain line, never a blank page');
});

test('nested data: labels that do not say whether any shared a container, or no longer say which, give no figure', () => {
  const asked = fromSheet({ cols: NEST.cols, labels: L(['id', 'given', 'none', 'measure'], { together: 'unanswered' }), engine: E });
  assert.deepEqual(plain([asked.ok, asked.reason, asked.detail]), [false, 'label_missing', 'together']);
  assert.deepEqual(plain(P.words.whyLines(asked)), ['The datasheet does not say yet whether any shared a container. Open the datasheet and answer the questions beside it. No figure is drawn until then.']);
  const gone = fromSheet({ cols: NEST.cols, labels: L(['id', 'given', 'none', 'measure'], { together: true, reached: 'holder' }), engine: E });
  assert.deepEqual(plain([gone.ok, gone.reason, gone.detail]), [false, 'label_missing', 'holder']);
});

test('nested data: a group with one pot only gives no figure and the reason names the group', () => {
  const cols = NEST.cols.map(c => ({ name: c.name, cells: c.cells.slice(0, 16) }));   // None: 3 pots; Nitrate: 1 pot
  const s = fromSheet({ cols, labels: L(NEST_ROLES, { together: true, reached: 'holder' }), engine: E });
  assert.equal(s.ok, false);
  assert.equal(s.reason, 'fewer_than_2_units_per_group');
  assert.equal(s.detail.group, 'Nitrate'); assert.equal(s.detail.units, 1);
});

test('a group with one unit: never a blank: the page\u2019s line names the column, the group and the count', () => {
  const cols = NEST.cols.map(c => ({ name: c.name, cells: c.cells.slice(0, 16) }));
  const s = fromSheet({ cols, labels: L(NEST_ROLES, { together: true, reached: 'holder' }), engine: E });
  assert.deepEqual(plain(P.words.whyLines(s)), ['"Height (cm)" is not drawn: "Nitrate" has only 1 to count, and a comparison needs at least 2 in each group.']);
});

test('a group with one unit in one measure only: the other measure is drawn, and the one left out is named with its reason', () => {
  /* Leaves was counted in one Nitrate pot only (the other rows carry no value) */
  const cols = NEST.cols.concat([{ name: 'Leaves', cells: NEST.cols[0].cells.map((_, r) => (r < 16 ? String(8 + (r % 3)) : '')) }]);
  const s = fromSheet({ cols, labels: L(NEST_ROLES.concat('measure'), { together: true, reached: 'holder' }), engine: E });
  assert.equal(s.ok, true);
  assert.deepEqual(plain(s.measures.map(m => m.name)), ['Height']);
  assert.equal(M.draw(M.start(s).figures[0], s, F).ok, true, 'what can be drawn is drawn');
  assert.deepEqual(plain(s.skipped.map(k => [k.column, k.reason])), [['Leaves', 'fewer_than_2_units_per_group']]);
  assert.deepEqual(plain(s.skipped.map(P.words.whyNot)), ['"Leaves" is not drawn: "Nitrate" has only 1 to count, and a comparison needs at least 2 in each group.']);
});

test('a measure column that cannot be read is never left out silently: it is named with the cell that is not a number', () => {
  const o = Object.assign({}, MICE, { ALT: MICE.ALT.map((v, i) => (i === 4 ? 'n/a' : v)) });
  const s = fromSheet({ cols: C(o), labels: L(MICE_ROLES), engine: E });
  assert.equal(s.ok, true);
  /* "n/a" now reads as a missing value (handover.js): ALT is drawn without that mouse, and the page says so, with the text read as missing */
  assert.deepEqual(plain(s.measures.map(m => m.name)), ['Body weight', 'ALT'], 'both columns are drawn');
  assert.deepEqual(plain(s.skipped), []);
  assert.deepEqual(plain(s.lefts.map(P.words.leftLine)), ['"ALT": 1 row left out: a value is missing (1 \'n/a\').']);
  /* text that is not a number and not a missing mark is still named, never dropped */
  const bad = Object.assign({}, MICE, { ALT: MICE.ALT.map((v, i) => (i === 4 ? 'abc' : v)) });
  const s2 = fromSheet({ cols: C(bad), labels: L(MICE_ROLES), engine: E });
  assert.deepEqual(plain(s2.measures.map(m => m.name)), ['Body weight']);
  assert.deepEqual(plain(s2.skipped.map(P.words.whyNot)), ['"ALT" is not drawn: its cell "abc" is not a number.']);
  /* and when it is the only measure column, the page shows that line instead of a figure */
  const only = fromSheet({ cols: C({ Mouse: bad.Mouse, Treatment: bad.Treatment, ALT: bad.ALT }), labels: L(['id', 'given', 'measure']), engine: E });
  assert.equal(only.ok, false);
  assert.deepEqual(plain(P.words.whyLines(only)), ['"ALT" is not drawn: its cell "abc" is not a number.']);
});

test('a measure column with nothing in it yet is named too; a sheet where all is read has nothing left out', () => {
  const s = fromSheet({ cols: C(Object.assign({}, MICE, { ALT: MICE.ALT.map(() => '') })), labels: L(MICE_ROLES), engine: E });
  assert.deepEqual(plain(s.skipped.map(P.words.whyNot)), ['"ALT" is not drawn: it has no values yet.']);
  assert.deepEqual(plain(fromSheet({ cols: C(MICE), labels: L(MICE_ROLES), engine: E }).skipped), []);
});

test('an empty sheet, and a sheet with no labels, give a reason and no study', () => {
  assert.deepEqual(plain(fromSheet({ cols: C({ 'Column 1': ['', ''], 'Column 2': ['', ''] }), labels: { sheet: { layout: 'long', left: [] }, cols: [{ role: 'none' }, { role: 'none' }] }, engine: E })), { ok: false, reason: 'empty', detail: null });
  assert.deepEqual(plain(fromSheet({ cols: C(MICE), labels: { sheet: { layout: 'long', left: [] }, cols: [] }, engine: E })), { ok: false, reason: 'label_missing', detail: 'measure' });
  assert.equal(fromSheet({ cols: C({ Mouse: ['', ''], Treatment: ['', ''], 'Weight (g)': ['', ''] }), labels: L(['id', 'given', 'measure']), engine: E }).reason, 'empty');
});

test('the example study is as it was: its own words in its caption', () => {
  const r = M.draw(M.start(S).figures[0], S, F);
  assert.match(words(r.caption), /^Figure 1\. Silk productivity \(A\) and cocoon weight \(B\) of silkworm larvae on three diets\. Silk productivity is silk shell weight as a percentage of cocoon weight\. Each dot is one larva, reared alone \(n = 6 larvae per diet\)\./);
});
