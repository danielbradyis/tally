// Part B must-haves 4 and 7 (5 Dec 2026), without a page. Daniel, 4 Dec 2026 (header-figure-ux-review row 8, adaptive
// SPEC section 7): "Everything from the study words": axis title (measure and unit, formatting kept), group names and
// order, what one dot is, n, holder ("each pot"), the test name from the analysis; never typed twice; a user edit wins.
// MIT License, Copyright (c) 2026 Daniel Brady.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { load, here, web } from './load.mjs';
import { unitRows } from '../../../../engine/results/units.mjs';

const { F, P, ctx } = load();
for (const f of [path.join(web, 'handover.js'), path.join(here, 'study.js')]) vm.runInContext(fs.readFileSync(f, 'utf8'), ctx, { filename: path.basename(f) });
const M = P.model, E = { unitRows }, plain = v => JSON.parse(JSON.stringify(v)), words = c => c.map(x => x.text).join('');
const C = o => Object.entries(o).map(([name, cells]) => ({ name, cells }));
const L = (roles, sheet = {}) => ({ sheet: { layout: 'long', together: false, ...sheet }, cols: roles.map(r => ({ role: r })) });
const RATE = { Well: ['W1', 'W2', 'W3', 'W4', 'W5', 'W6'], Dose: ['High', 'High', 'High', 'Low', 'Low', 'Low'], 'Uptake rate (s⁻¹)': ['2.1', '2.4', '2.2', '1.1', '1.3', '1.2'] };

test('words from the study: the y title is the measure with its unit, real characters kept (s⁻¹); the groups keep the sheet\'s names and order', () => {
  const s = P.study.fromSheet({ cols: C(RATE), labels: L(['id', 'given', 'measure']), engine: E });
  assert.equal(s.ok, true);
  const f = M.start(s).figures[0], r = M.draw(f, s, F);
  assert.match(/<g data-el="y-title">([\s\S]*?)<\/g>/.exec(r.svg)[1], /Uptake rate \(s⁻¹\)/);
  assert.deepEqual([...(/<g data-el="x-labels">([\s\S]*?)<\/g>/.exec(r.svg)[1]).matchAll(/>([^<]+)<\/text>/g)].map(m => m[1]), ['High', 'Low']);
  assert.match(words(r.caption), /Dose/, 'the group column\'s own title names what was given');
});

test('words from the study: a formatted y title is kept while the words are the same, and dropped when the sheet changes them', () => {
  const s = P.study.fromSheet({ cols: C(RATE), labels: L(['id', 'given', 'measure']), engine: E });
  const f = M.start(s).figures[0], t = M.titleOf(s.measures[0]);
  f.panels[0].d.rich = { 'y-title': [{ text: t.slice(0, 6), italic: true }, { text: t.slice(6) }] };
  assert.match(M.draw(f, s, F).svg, /<tspan font-style="italic">Uptake<\/tspan>/);
  const s2 = P.study.fromSheet({ cols: C(Object.assign({}, RATE, { 'Uptake rate (s⁻¹)': undefined, 'Intake rate (s⁻¹)': RATE['Uptake rate (s⁻¹)'] })).filter(c => c.cells), labels: L(['id', 'given', 'measure']), engine: E });
  assert.doesNotMatch(/<g data-el="y-title">([\s\S]*?)<\/g>/.exec(M.draw(f, s2, F).svg)[1], /<tspan/, 'other words: no stale formatting');
});

test('words from the study: what one dot is, the holder ("each pot"), n and the test name come from the study and the analysis', () => {
  const o = { Plant: [], Feed: [], Pot: [], 'Height (cm)': [] };
  ['None', 'Nitrate'].forEach((feed, d) => { for (let c = 0; c < 3; c++) for (let i = 0; i < 4; i++) { o.Plant.push(`${feed[0]}${c + 1}-${i + 1}`); o.Feed.push(feed); o.Pot.push(`${feed[0]}${c + 1}`); o['Height (cm)'].push(String(30 + 6 * d + 2 * c + i * 0.5)); } });
  const s = P.study.fromSheet({ cols: C(o), labels: L(['id', 'given', 'holder', 'measure'], { together: true, reached: 'holder' }), engine: E });
  const w = words(M.draw(M.start(s).figures[0], s, F).caption);
  assert.match(w, /Each dot is one pot, the mean of its rows \(n = 3 per group\)\./);
  assert.match(w, /Welch's t-test/);
});

test('a user edit wins: a y title typed for the figure is kept over the sheet\'s words (no host: the example)', () => {
  const s = P.study.fromSheet({ cols: C(RATE), labels: L(['id', 'given', 'measure']), engine: E });
  const f = M.start(s).figures[0];
  f.panels[0].d.titles = { y: 'Rate (per s)' };
  assert.match(M.draw(f, s, F).svg, /Rate \(per s\)/);
  assert.doesNotMatch(M.draw(f, s, F).svg, /Uptake rate/);
});

test('words from the study: the species and strain the title row gives stand in the legend beside what one is', () => {
  const MICE = { Mouse: ['M1', 'M2', 'M3', 'M4', 'M5', 'M6'], Diet: ['Chow', 'Chow', 'Chow', 'Fat', 'Fat', 'Fat'], 'Weight (g)': ['21', '22', '23', '27', '28', '26'] };
  const info = [{ one: 'mouse', many: 'mice' }, null, { species: 'Mus musculus', strain: 'C57BL/6J' }];
  const s = P.study.fromSheet({ cols: C(MICE), labels: L(['id', 'given', 'measure']), info, engine: E });
  assert.deepEqual([s.species, s.strain], ['Mus musculus', 'C57BL/6J']);
  assert.match(words(M.draw(M.start(s).figures[0], s, F).caption), /^Figure 1\. Weight of mice \(Mus musculus, C57BL\/6J\) by Diet\./);
  const bare = P.study.fromSheet({ cols: C(MICE), labels: L(['id', 'given', 'measure']), info: [{ one: 'mouse', many: 'mice' }], engine: E });
  assert.match(words(M.draw(M.start(bare).figures[0], bare, F).caption), /^Figure 1\. Weight of mice by Diet\./, 'none given: nothing added');
});
