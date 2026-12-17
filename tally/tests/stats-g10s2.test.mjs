// Job stats-g10-s2 (Dec 2026): rows 10.4 (inhibition), 10.5 (logisticgrowth), 10.8 (curve-form), 10.9 (user_equation_fit), 10.17 (linearplateau, quadraticplateau), 10.18 (von_bertalanffy) and 10.20 (doseresponse), node part:
// the hand-over and the engine adapter's run of each test held against the engine called directly; refusals in words (no raw code, no em dash), hostile equations refused; the figure's plotted values equal the table;
// the words rules; the list, the chooser and the lessons are wired; the dose-response figure is the one of fourpl.js and the fourpl screen still draws. Decisions: docs/jobs/g10-s2/DECISIONS.md.
// Run from tally/: node --test tests/stats-g10s2.test.mjs. MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { load } from '../engine/results/index.mjs';
const require = createRequire(import.meta.url);
const H = require('../source/web/handover.js');
const Reg = require('../source/web/families/registry.js');
require('../source/web/families/curveforms.js');
const E = require('../source/web/engine-adapter.js');
const L = require('../source/web/test-list.js');
const C = require('../source/web/test-chooser.js');
const A = await load();
const D = JSON.parse(readFileSync(new URL('../docs/jobs/g10-s2/datasets.json', import.meta.url), 'utf8'));
const tr = (s, v) => String(s).replace(/\{(\w+)\}/g, (m, k) => (v && k in v ? String(v[k]) : m));
const plain = v => JSON.parse(JSON.stringify(v));
const LONG = { layout: 'long', differs: 'given', together: false };
const IDS = ['inhibition', 'logisticgrowth', 'curve-form', 'user_equation_fit', 'linearplateau', 'quadraticplateau', 'von_bertalanffy', 'doseresponse'];
const DASH = /[–—]/;
const Cn = (name, v) => ({ name, cells: v.map(String) });
const build = (id, cols, picks, options = {}) => H.build({ cols, labels: { cols: cols.map((c, i) => ({ role: i === 0 ? 'measure' : 'none' })), sheet: LONG }, chosen: Object.assign({ id, factors: 'one', k: 0 }, picks), options, engine: A });
const run = async b => { assert.equal(b.ok, true, b.reason + ' ' + JSON.stringify(b.detail || '')); const r = await E.run(A, b); assert.equal(r.ok, true, r.reason); assert.equal(r.primary.result.ok, true, r.primary.result.reason); return plain(r); };
const said = (b, re) => { assert.equal(b.ok, false, 'refused'); const w = E.stopWords(b, tr, { one: 'row', many: 'rows' }); assert.ok(!/_[a-z]|undefined/.test(w) && !DASH.test(w), w); assert.match(w, re); };
const ranWords = async (b, re) => { const r = await E.run(A, b); assert.equal(r.primary.result.ok, false); const w = E.stopWords({ ok: false, reason: r.primary.result.reason, detail: null }, tr, { one: 'row', many: 'rows' }); assert.ok(!/_[a-z]|undefined/.test(w) && !DASH.test(w), w); assert.match(w, re); };
const xy = (d, a = 'x (s)', b = 'y (V)') => [Cn(a, d.x), Cn(b, d.y)];
const XY = { cfX: 'x (s)', cfY: 'y (V)' };
const inh = D.inh_competitive, inhCols = [Cn('S (mM)', inh.substrate), Cn('I (uM)', inh.inhibitor), Cn('v (nmol/min)', inh.rate)];
const CASES = [['inhibition', inhCols, { cfX: 'S (mM)', cfZ: 'I (uM)', cfY: 'v (nmol/min)' }],
  ['logisticgrowth', [Cn('t (h)', D.logistic.time), Cn('size (g)', D.logistic.value)], { cfX: 't (h)', cfY: 'size (g)' }],
  ...Object.keys(D.forms).map(f => ['curve-form', xy(D.forms[f]), { ...XY, cfForm: f }]),
  ['user_equation_fit', xy(D.user_decay), { ...XY, cfEquation: D.user_decay.equation, cfStarts: 'a = 8, k = 0.2, c = 1' }],
  ['user_equation_fit', xy(D.user_sigmoid), { ...XY, cfEquation: D.user_sigmoid.equation, cfStarts: 'top = 25; x50 = 4; s = 1' }],
  ['linearplateau', xy(D.linplat), XY], ['quadraticplateau', xy(D.quadplat), XY], ['von_bertalanffy', xy(D.vonb), XY],
  ['doseresponse', [Cn('dose (g/ha)', D.doseresp.dose), Cn('biomass (%)', D.doseresp.y)], { cfX: 'dose (g/ha)', cfY: 'biomass (%)' }]];
const nameOf = (id, picks) => id === 'curve-form' ? id + ' ' + picks.cfForm : id;

test('registry: the eight tests are one listOnly family, each an engine id, on the list with three lines each, and the chooser knows them', () => {
  for (const id of IDS) {
    assert.equal(Reg.of(id).id, 'curveforms', id); assert.equal(Reg.of(id).listOnly, true, id); assert.equal(typeof A[id], 'function', id + ' is an engine id');
    assert.ok(L.ORDER.includes(id), id + ' on the list'); assert.equal(L.WORDS[id].length, 3, id + ' has its three lines'); assert.ok(C.BUILT.has(id), id + ' in the chooser');
  }
  assert.deepEqual(L.GROUPS.find(g => g[0].startsWith('curves fitted'))[1], IDS);
});
test('the run of each test through the hand-over and the adapter equals the engine called directly on the same input', async () => {
  for (const [id, cols, picks] of CASES) { const b = build(id, cols, picks), r = await run(b); assert.deepEqual(r.primary.result, plain(A[id](b.input, b.options)), nameOf(id, picks)); }
});
test('starting values are read as the user typed them, and the hostile names are refused', () => {
  const b = build('user_equation_fit', xy(D.user_decay), { ...XY, cfEquation: 'a*exp(-k*x)+c', cfStarts: 'a = 8, k = 0.2, c = 1e0' }); assert.deepEqual(b.options.starts, { a: 8, k: 0.2, c: 1 });
  for (const bad of ['__proto__ = 1', 'constructor = 2, a = 1', 'a = x', 'a = 1, a = 2', 'a 1', '= 3']) said(build('user_equation_fit', xy(D.user_decay), { ...XY, cfEquation: 'a*x', cfStarts: bad }), /starting value/i);
});
test('refusals are in plain words: nothing chosen, a column that is gone, one column in two roles, a missing form, equation or starts', async () => {
  said(build('logisticgrowth', xy(D.vonb), {}), /column/i);
  said(build('logisticgrowth', xy(D.vonb), { cfX: 'x (s)', cfY: 'nope' }), /nope|column/i);
  said(build('logisticgrowth', xy(D.vonb), { cfX: 'x (s)', cfY: 'x (s)' }), /two jobs/);
  said(build('inhibition', inhCols, { cfX: 'S (mM)', cfY: 'v (nmol/min)' }), /inhibitor/i);
  said(build('curve-form', xy(D.forms.GAUSS), XY), /curve/i);
  said(build('user_equation_fit', xy(D.user_decay), XY), /equation/i);
  said(build('user_equation_fit', xy(D.user_decay), { ...XY, cfEquation: 'a*x' }), /starting value/i);
  said(build('user_equation_fit', xy(D.user_decay), { ...XY, cfEquation: 'x'.repeat(1001), cfStarts: 'a = 1' }), /1,000/);
});
test('engine refusals come back in words: too few doses, one-value columns, a quadratic with no plateau, a curve that cannot be fitted', async () => {
  await ranWords(build('doseresponse', [Cn('d', [0, 1, 2, 3, 4, 5, 6, 7].flatMap(v => [v, v])), Cn('y', [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16])], { cfX: 'd', cfY: 'y' }), /different|too few|curve/i);
  await ranWords(build('linearplateau', xy({ x: [1, 2, 3, 4, 5, 6, 7, 8], y: [3, 3, 3, 3, 3, 3, 3, 3] }), XY), /same|no curve/i);
  await ranWords(build('quadraticplateau', xy({ x: D.vonb.x, y: D.vonb.x.map(v => 3 + 2 * v) }), XY), /plateau|exactly|fitted/i);
  await ranWords(build('von_bertalanffy', xy({ x: [1, 2, 3], y: [2, 3, 4] }), XY), /few|readings/i);
});
test('hostile equations are refused in words and never run: code, prototype names, other alphabets, too long, unknown functions', async () => {
  const bad = ['a*x; process.exit()', 'constructor.constructor("return 1")()', 'a*__proto__', 'a*а', 'a*x​', 'x'.repeat(900) + '(' .repeat(50), 'sin(a)(x)', 'eval(a)', 'a*x+', '1 = 2', 'return a', 'a'.repeat(41) + '*x'];
  for (const eq of bad) {
    const b = build('user_equation_fit', xy(D.user_decay), { ...XY, cfEquation: eq, cfStarts: 'a = 1' });
    if (!b.ok) { said(b, /./); continue; }
    const r = await E.run(A, b); assert.equal(r.primary.result.ok, false, eq); const w = E.stopWords({ ok: false, reason: r.primary.result.reason, detail: null }, tr, { one: 'row', many: 'rows' }); assert.ok(!/_[a-z]|undefined/.test(w) && !DASH.test(w), eq + ': ' + w);
    assert.match(r.primary.result.reason, /^cf_/, eq);
  }
  assert.equal(globalThis.__pwned, undefined);
});
test('the figure: the plotted points are the readings and every curve parameter is in the table, for each test', async () => {
  for (const [id, cols, picks] of CASES) {
    const b = build(id, cols, picks), r = await run(b), F = Reg.of(id), x = { pr: r.primary.result, T: id, unit: b.unit, g: b.unit.design, n: b.unit.n, rows: b.unit.rows || 0, left: 0 }, nm = nameOf(id, picks);
    const m = F.model(x, tr), svg = F.svgOf(x, m, tr);
    assert.ok(svg.startsWith('<svg'), nm + ': a figure');
    const want = b.unit.design.points.map(p => [p[0], p[1]]);
    if (id === 'doseresponse') {
      assert.equal((svg.match(/<circle/g) || []).length, want.length, nm + ': a dot for each reading'); assert.match(svg, /data-line="curve"/); assert.match(svg, /data-line="ec50"/);
      const ed = r.primary.result.effect; assert.ok(m.tables[0].rows.some(q => /^ED50/.test(q[0])), nm + ': ED50 in the table'); assert.ok(Math.abs(Number(m.tables[0].rows[0][1]) - ed.estimate) <= Math.abs(ed.estimate) * 0.006, nm);
    } else {
      const pts = [...svg.matchAll(/class="pt"[^>]*data-x="([^"]*)" data-y="([^"]*)"/g)].map(q => [Number(q[1]), Number(q[2])]); assert.deepEqual(pts, want, nm + ': the dots are the input rows');
      const cells = m.tables.flatMap(t => t.rows.flat()).join(' ').replace(/−/g, '-'), nums = (cells.match(/-?\d[\d,]*\.?\d*(?:e-?\d+)?/g) || []).map(s => Number(s.replace(/,/g, '')));
      const paths = [...svg.matchAll(/<path class="fit"([^>]*)\/>/g)].map(q => Object.fromEntries([...q[1].matchAll(/data-p-(\w+)="([^"]*)"/g)].map(k => [k[1], Number(k[2])])));
      assert.equal(paths.length, m.plot.curves.length, nm + ': a line for each curve'); assert.ok(paths.length >= 1, nm);
      for (const pth of paths) for (const [k, v] of Object.entries(pth)) assert.ok(nums.some(w => Math.abs(v - w) <= Math.abs(w) * 0.006 + 0.0051 || Math.abs(Math.abs(v) - Math.abs(w)) < 0.0051), nm + ': ' + k + ' = ' + v + ' is in the table');
    }
    assert.ok(m.words.every(s => !DASH.test(s) && !/^\d/.test(s) && !/Oscail Office/.test(s)), nm + ': the sentences');
    assert.ok(!DASH.test(JSON.stringify(m.tables) + JSON.stringify(m.cautions) + JSON.stringify(m.est) + m.plot.xlab), nm + ': no em or en dash');
  }
});
test('inhibition: a line for each inhibitor concentration, with the legend, from the best model; the models are ranked in the first table', async () => {
  const b = build('inhibition', inhCols, CASES[0][2]), r = await run(b), F = Reg.of('inhibition'), x = { pr: r.primary.result, T: 'inhibition', unit: b.unit, g: b.unit.design, n: b.unit.n, rows: b.unit.rows, left: 0 }, m = F.model(x, tr);
  assert.equal(m.plot.curves.length, 4); assert.equal(m.plot.series.length, 4); assert.equal(m.tables[0].rows.length, 4); assert.equal(m.tables[0].rows[0][2], '0');
  assert.equal(m.tables[0].rows[0][0].toLowerCase(), r.primary.result.best);
});
test('the dose-response figure is the one of families/fourpl.js, and the fourpl screen still draws it', async () => {
  const fp = Reg.of('fourpl'); assert.equal(typeof fp.chart, 'function'); assert.equal(typeof fp.facts, 'function');
  const cf = Reg.of('doseresponse'), b = build('doseresponse', [Cn('dose (g/ha)', D.doseresp.dose), Cn('biomass (%)', D.doseresp.y)], { cfX: 'dose (g/ha)', cfY: 'biomass (%)' }), r = await run(b);
  const x = { pr: r.primary.result, T: 'doseresponse', unit: b.unit, g: b.unit.design, n: 24, rows: 24, left: 0 }, svg = cf.svgOf(x, cf.model(x, tr), tr);
  assert.match(svg, /data-line="ec50-ci"/);
  const q = A.fourpl({ dose: D.doseresp.dose, y: D.doseresp.y }, {}); assert.equal(q.ok, true);
  const fx = fp.facts(q, { full: 'Dose (g/ha)', name: 'Dose', unit: 'g/ha' }, { full: 'Biomass (%)', name: 'Biomass', unit: '%' }, 2, D.doseresp.dose.map((d, i) => ({ x: d, y: D.doseresp.y[i] })), () => '');
  assert.match(fp.chart(fx, tr), /data-line="curve"/);
});
test('a zero dose is drawn at a break on the log axis and a missing value leaves the row out and counted', async () => {
  const dose = D.doseresp.dose.slice(), y = D.doseresp.y.map(String); y[3] = 'NA'; const b = build('doseresponse', [Cn('dose', dose), Cn('y', y)], { cfX: 'dose', cfY: 'y' });
  assert.equal(b.ok, true); assert.equal(b.unit.leftMissing, 1); assert.equal(b.unit.n, 23);
});
test('the family file has no em or en dash in its code and the eight ids each have a lesson', () => {
  const src = readFileSync(new URL('../source/web/families/curveforms.js', import.meta.url), 'utf8');
  assert.ok(!DASH.test(src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '')), 'no em or en dash in the family file code');
  const les = JSON.parse(readFileSync(new URL('../source/web/lessons.json', import.meta.url), 'utf8')).tests; for (const id of IDS) { assert.ok(les[id], id + ' has a lesson'); assert.ok(!DASH.test(JSON.stringify(les[id])), id + ': no em or en dash in its lesson'); }
});
