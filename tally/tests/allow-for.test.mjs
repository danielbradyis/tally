// Job allow-for (6 Dec 2026, Daniel 5 Dec: no "cannot run it yet" dead ends): the sheet keeps "allow for" and a score's order,
// the decimals of 4e-3, and the left-out words use the sheet's own words. Run from tally/: node --test tests/allow-for.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const here = path.dirname(fileURLToPath(import.meta.url)), tally = path.join(here, '..');
const require = createRequire(import.meta.url);
const web = f => path.join(tally, 'source', 'web', f);
for (const f of ['stats.js', 'i18n.js', 'data.js', 'sheet.js']) require(web(f));
const X = globalThis.TallySheet;
const tr = (s, v) => String(s).replace(/\{(\w+)\}/g, (m, k) => (v && k in v ? v[k] : m));

test('1: a column marked "allow for" keeps it when saved and loaded; only on a given or kind column, any other value dropped', () => {
  const l = { sheet: { layout: 'long' }, cols: [{ role: 'id' }, { role: 'given' }, { role: 'given', compare: 'allow' }, { role: 'kind', compare: 'allow' }, { role: 'measure', compare: 'allow' }, { role: 'given', compare: 'maybe' }] };
  const c = X.cleanLabels(JSON.parse(JSON.stringify(l)), 6).cols;
  assert.equal(c[1].compare, undefined);
  assert.equal(c[2].compare, 'allow');
  assert.equal(c[3].compare, 'allow');
  assert.equal(c[4].compare, undefined, 'a measure is never allowed for');
  assert.equal(c[5].compare, undefined, 'any other value is dropped');
  assert.deepEqual(X.cleanLabels(JSON.parse(JSON.stringify({ sheet: {}, cols: c })), 6).cols, c, 'saved twice, the same');
});

test('2: a score typed as words keeps the order the user gave, low to high', () => {
  const l = { sheet: {}, cols: [{ role: 'measure', sort: 'score', order: ['none', 'mild', 'moderate', 'severe'] }, { role: 'measure', sort: 'number', order: ['a', 'b'] }, { role: 'measure', sort: 'score', order: 'none' }] };
  const c = X.cleanLabels(l, 3).cols;
  assert.deepEqual(c[0].order, ['none', 'mild', 'moderate', 'severe']);
  assert.equal(c[1].order, undefined, 'only a score keeps an order');
  assert.equal(c[2].order, undefined);
});

test('5c: 4e-3 is counted with 3 decimals, as the pages count it', () => {
  const t = { cols: [{ name: 'A', cells: ['4e-3', '0.5'] }, { name: 'B', cells: ['1.5e-2'] }, { name: 'C', cells: ['2e3', '1'] }, { name: 'D', cells: ['0.25', '2.5E-1'] }] };
  assert.equal(X.decimals(t, 0), 3);
  assert.equal(X.decimals(t, 1), 3);
  assert.equal(X.decimals(t, 2), 0);
  assert.equal(X.decimals(t, 3), 2);
});

test('5a: the left-out words use the sheet\'s own word for what each row is, never "animal" on a plant sheet', () => {
  const A = require(web('engine-adapter.js'));
  const left = idName => ({ ok: true, idName, left: [{ why: 'no_id', count: 1, rows: [2] }] });
  assert.match(A.leftWords(left('Plant'), tr), /^Rows with a value but no plant code: 3\. /);
  assert.match(A.leftWords(left('Animal code'), tr), /^Rows with a value but no animal code: 3\. /);
  assert.match(A.leftWords(left('Participant ID'), tr), /^Rows with a value but no participant ID: 3\. /);
  assert.match(A.leftWords(left(undefined), tr), /^Rows with a value but no code: 3\. /);
  assert.doesNotMatch(A.stopWords(left('Plant'), tr), /animal/);
  const s = A.reasonSentence('units_with_more_than_one_row_not_run_yet', tr, { one: 'plant', many: 'plants' });
  assert.match(s, /^No test was run: some plants appear on more than one row/);
  assert.match(A.reasonSentence('units_with_more_than_one_row_not_run_yet', tr), /^No test was run: some units appear on more than one row/);
});

test('5a: the hand-over gives the name of the column that names each row', () => {
  require(web('handover.js'));
  const H = globalThis.TallyHandover;
  const cols = [{ name: 'Plant', cells: ['P1', 'P2', '', 'P4', 'P5', 'P6'] }, { name: 'Feed', cells: ['A', 'A', 'A', 'B', 'B', 'B'] }, { name: 'Height', cells: ['1', '2', '3', '4', '5', '6'] }];
  const labels = { sheet: { layout: 'long', together: false }, cols: [{ role: 'id' }, { role: 'given' }, { role: 'measure' }] };
  const b = H.build({ cols, labels, chosen: { id: 'welch' }, options: {} });
  assert.equal(b.idName, 'Plant');
});

test('2: the rank tests read a score typed as words in the user\'s order (Mann-Whitney, Kruskal-Wallis, Wilcoxon), a word outside it refused in words', () => {
  require(web('handover.js'));
  const H = globalThis.TallyHandover, A = require(web('engine-adapter.js'));
  const order = ['none', 'mild', 'moderate', 'severe'];
  const sc = { role: 'measure', sort: 'score', order };
  const cols = [{ name: 'Mouse', cells: ['M1', 'M2', 'M3', 'M4', 'M5', 'M6'] }, { name: 'Diet', cells: ['A', 'A', 'A', 'B', 'B', 'B'] }, { name: 'Itch', cells: ['none', 'Mild', 'none', 'severe', 'moderate', 'mild'] }];
  const labels = X.cleanLabels({ sheet: { layout: 'long', together: false }, cols: [{ role: 'id' }, { role: 'given' }, sc] }, 3);
  const b = H.build({ cols, labels, chosen: { id: 'mannwhitney' }, options: {} });
  assert.equal(b.ok, true, JSON.stringify(b));
  assert.deepEqual(b.input.map(g => g.values), [[1, 2, 1], [4, 3, 2]]);
  const k = H.build({ cols: [cols[0], { name: 'Diet', cells: ['A', 'A', 'B', 'B', 'C', 'C'] }, cols[2]], labels, chosen: { id: 'kruskal' }, options: {} });
  assert.deepEqual(k.input.map(g => g.values), [[1, 2], [1, 4], [3, 2]]);
  const bad = H.build({ cols: [cols[0], cols[1], { name: 'Itch', cells: ['none', 'mild', 'awful', 'severe', 'moderate', 'mild'] }], labels, chosen: { id: 'mannwhitney' }, options: {} });
  assert.equal(bad.ok, false); assert.equal(bad.reason, 'value_not_a_level');
  assert.equal(A.stopWords(bad, tr), 'Row 3: "awful" is not one of the words of Itch in order.');
  const wide = H.build({ cols: [{ name: 'Mouse', cells: ['M1', 'M2', 'M3'] }, { name: 'Before', cells: ['none', 'mild', 'none'] }, { name: 'After', cells: ['severe', 'moderate', 'mild'] }],
    labels: { sheet: { layout: 'wide', paired: true, differs: 'given', together: false }, cols: [{ role: 'id' }, sc, sc] }, chosen: { id: 'wilcoxon' }, options: {} });
  assert.equal(wide.ok, true, JSON.stringify(wide));
  assert.deepEqual(wide.input.map(g => g.values), [[1, 2, 1], [4, 3, 2]]);
});

test('4: icluster has the column roles "last seen alive" and "found dead": kept through a save, found by the hand-over, each asked for by name until both are there; an empty found dead with no reason refused', () => {
  require(web('handover.js'));
  const H = globalThis.TallyHandover, A = require(web('engine-adapter.js'));
  const L = X.cleanLabels({ sheet: { layout: 'long', together: true }, cols: [{ role: 'id' }, { role: 'holder' }, { role: 'given' }, { role: 'seenalive', unit: 'days' }, { role: 'founddead', unit: 'days' }] }, 5);
  assert.deepEqual(L.cols.map(c => c.role), ['id', 'holder', 'given', 'seenalive', 'founddead']);
  const cols = [{ name: 'Fly', cells: ['F1', 'F2', 'F3', 'F4'] }, { name: 'Vial', cells: ['V1', 'V1', 'V2', 'V2'] }, { name: 'Line', cells: ['a', 'a', 'b', 'b'] }, { name: 'Last seen alive (days)', cells: ['3', '5', '4', '6'] }, { name: 'Found dead (days)', cells: ['4', '6', '5', ''] }];
  const w = H.find({ cols, labels: L, options: {} });
  assert.equal(w.seenAlive, 3); assert.equal(w.foundDead, 4);
  const no = (labels) => H.build({ cols, labels, chosen: { id: 'icluster', k: 2, factors: 'one' }, options: {} });
  const only = j => X.cleanLabels({ sheet: { layout: 'long', together: true }, cols: L.cols.map((c, k) => (k >= 3 && k !== j ? { role: 'none' } : c)) }, 5);
  assert.equal(no(only(-1)).detail, 'last_seen_alive');
  assert.equal(no(only(3)).detail, 'found_dead');
  const both = no(L);
  /* decided 6 Dec 2026 (QUESTIONS.md, A): F4's empty "found dead" has no reason, so it is refused (tests/wire-icluster.test.mjs has the rest) */
  assert.equal(both.ok, false); assert.equal(both.reason, 'labels_and_choice_disagree');   /* one factor only here: the line is missing */
  assert.doesNotMatch(A.stopWords(both, tr), /_/);
});
