// Two-way ANOVA keeps both factors in the figure; a long x title is never cut at the page edge.
// MIT License, Copyright (c) 2026 Daniel Brady.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { load, here, web } from './load.mjs';
import { unitRows } from '../../../../engine/results/units.mjs';

const { F, P, ctx } = load();
for (const f of [path.join(web, 'handover.js'), path.join(here, 'study.js'), path.join(here, 'figure-page.js')]) vm.runInContext(fs.readFileSync(f, 'utf8'), ctx, { filename: path.basename(f) });
const C = o => Object.entries(o).map(([name, cells]) => ({ name, cells }));
const supp = [], dose = [], len = [];
let k = 0;
for (const s of ['OJ', 'VC']) for (const d of ['0.5', '1', '2']) for (let i = 0; i < 4; i++) { supp.push(s); dose.push(d); len.push(String(10 + (k++ % 17) + (s === 'OJ' ? 3 : 0))); }
const labels = { sheet: { layout: 'long', together: false }, cols: [{ role: 'given' }, { role: 'given' }, { role: 'measure' }] };

test('two-way: one bar for every combination, both factor names in the x title', () => {
  const s = P.study.fromSheet({ cols: C({ Supp: supp, Dose: dose, Len: len }), labels, engine: { unitRows }, planned: 'twoway' });
  assert.equal(s.ok, true);
  assert.deepEqual(JSON.parse(JSON.stringify(s.measures[0].groups.map(g => [g.name, g.values.length]))), [['OJ 0.5', 4], ['OJ 1', 4], ['OJ 2', 4], ['VC 0.5', 4], ['VC 1', 4], ['VC 2', 4]]);
  assert.equal(s.xTitle, 'Supp and Dose');
  assert.deepEqual(JSON.parse(JSON.stringify(s.factors)), ['Supp', 'Dose']);
  const page = P.model.start(s), r = P.model.draw(page.figures[0], s, F);
  assert.equal(r.ok, true);
  assert.match(r.svg, /Supp and Dose/);
});

test('one-way study is unchanged by the two-way path', () => {
  const s = P.study.fromSheet({ cols: C({ Supp: supp, Len: len }), labels: { sheet: { layout: 'long', together: false }, cols: [{ role: 'given' }, { role: 'measure' }] }, engine: { unitRows }, planned: 'anova' });
  assert.equal(s.ok, true);
  assert.equal(s.measures[0].groups.length, 2);
  assert.equal(s.factors, undefined);
});

test('a long x title stays inside the figure (no end cut off)', () => {
  const long = 'Concentration of the compound given to every animal in each treatment arm of the study';
  const r = F.make({ graph: 'dots', titles: { x: long } }, { groups: [{ name: 'A', values: [1, 2, 3] }, { name: 'B', values: [2, 3, 4] }], yTitle: 'Weight (g)' });
  assert.equal(r.ok, true);
  const w = Number((r.svg.match(/viewBox="0 0 ([\d.]+)/) || [])[1]);
  const m = r.svg.match(/<text[^>]*x="([\d.-]+)"[^>]*text-anchor="middle"[^>]*>[^<]*Concentration/);
  assert.ok(m, 'x title drawn');
  assert.ok(Number(m[1]) > 0 && Number(m[1]) < w);
});

test('two-way: the second factor as the person labelled it (a column that holds a group) is kept too', () => {
  const lab = { sheet: { layout: 'long', together: false }, cols: [{ role: 'given' }, { role: 'none' }, { role: 'measure' }] };
  const s = P.study.fromSheet({ cols: C({ Supp: supp, Dose: dose, Len: len }), labels: lab, info: [{}, { holds: 'group' }, {}], engine: { unitRows }, planned: 'twoway' });
  assert.equal(s.ok, true);
  assert.equal(s.measures[0].groups.length, 6);
  assert.equal(s.xTitle, 'Supp and Dose');
});
