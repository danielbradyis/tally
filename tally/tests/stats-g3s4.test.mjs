// Job stats-g3-s4 (14 Dec 2026), row 3.14, node part: the five tests that had no screen (mixture design, constrained mixture design, mixture-process design and
// model, dynamic parameter design). The family registration, the hand-over's refusals worded, the Report's own words from the stored result, the table behind each
// figure (the page test holds the plotted marks to it) and the words rules. Values are held to the reference in tests/stats-g3s4-ref.test.mjs and the page part is
// tests/stats-g3s4-page.test.mjs. Run from tally/: node --test tests/stats-g3s4.test.mjs. MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { load } from '../engine/results/index.mjs';
import { RF, BOUNDS, mpdSheet, mpfSheet, dynSheet, notesSheet } from './stats-g3s4-data.mjs';
const require = createRequire(import.meta.url);
const H = require('../source/web/handover.js');
const Reg = require('../source/web/families/registry.js');
const E = require('../source/web/engine-adapter.js');
const L = require('../source/web/test-list.js');
const C = require('../source/web/test-chooser.js');
const A = await load();
const tr = (s, v) => String(s).replace(/\{(\w+)\}/g, (m, k) => (v && k in v ? String(v[k]) : m));
const flat = s => String(s).replace(/[   ]/g, ' ');
const IDS = ['mixture_design', 'extreme_vertices_design', 'mixture_process_design', 'mixture_process_fit', 'dynamic_taguchi'];
const runsText = x => (Array.isArray(x) ? x.map(q => (typeof q === 'string' ? q : q.text)).join('') : String(x));
const build = (s, chosen = {}) => H.build({ cols: s.cols, labels: { cols: s.roles, sheet: s.sheet }, chosen: Object.assign({ id: s.id, factors: 'one', k: 0 }, chosen), options: { order: [] }, engine: A });
const run = async b => { assert.equal(b.ok, true, b.reason); const r = await E.run(A, b); assert.equal(r.ok, true, r.reason); assert.equal(r.primary.result.ok, true, r.primary.result.reason); return JSON.parse(JSON.stringify(r)); };
const said = (b, re) => { assert.equal(b.ok, false, 'a refusal'); const w = E.stopWords(b, tr, { one: 'run', many: 'runs' }); assert.ok(/^No (test was run|design was made): /.test(w) && !/_|undefined|NaN/.test(w), w); assert.match(w, re); return w; };
function report(r, m = { name: 'Yield', unit: 'g', key: 'y', decimals: 2 }) {
  const F = Reg.of(r.primary.test).reportDoc;
  const kit = { tr, rich: (t, v) => [tr(t, v)], row: (a, b) => ({ label: a, text: b }), R: () => r, fixed: (v, d) => v.toFixed(d), dp: () => 2, I: s => s, root: globalThis };
  const c = { test: r.primary.test, measures: [m], alpha: 0.05, plan: {}, data: {} }, res = F.results(c, kit);
  return { results: flat(runsText(res.paragraphs[0])), tables: res.tables, methods: flat(runsText(F.methodsFirst(c, kit))), used: F.usedSentence(c, kit), unit: F.unitSentence(c, kit), caption: flat(F.figure(c, kit).caption),
    method: F.methodName(c, kit), sentence: F.methodSentence(c, kit, '1.0'), test: F.testRow(c, kit), checks: F.checkRows(c, kit).map(x => x.label + ': ' + x.text).join('\n'), groupsUnit: F.groupsUnit(c, kit),
    question: F.question(c, kit), effects: F.effectRows(c, kit).map(x => x.label + ': ' + x.text) };
}
const noCode = o => { for (const t of Object.values(o).filter(v => typeof v === 'string')) assert.doesNotMatch(t, /subject|[a-z]_[a-z]|undefined|NaN|\{\w+\}|[–—]|Oscail Office/, t); };
const typed = { mixture_design: { designQ: '3', designType: 'lattice', designDegree: '2' }, extreme_vertices_design: { designBounds: BOUNDS, designFaces: '1' } };
const tsheet = id => Object.assign(notesSheet(), { id });

test('registry: the five in the mixture family, on the list with three lines each, in the chooser, each an engine door, list only', () => {
  for (const id of IDS) {
    assert.equal(Reg.of(id).id, 'mixture', id); assert.equal(Reg.of(id).listOnly, true, id);
    assert.equal(L.WORDS[id].length, 3, id + ' has its three lines'); for (const w of L.WORDS[id]) assert.doesNotMatch(w, /[–—]|Oscail Office|\bblock/i, w);
    assert.ok(C.BUILT.has(id), id + ' in the chooser'); assert.equal(typeof A[id], 'function', id + ' is an engine door');
    assert.ok(L.GROUPS.find(g => g[0] === 'mixtures, robust and optimal designs')[1].includes(id), id + ' in its group');
  }
});

test('the typed designs: the plain line, the table behind the figure and the Report words, with no code names', async () => {
  const d1 = await run(build(tsheet('mixture_design'), typed.mixture_design)), w1 = report(d1);
  assert.equal(d1.primary.result.runs, 6); noCode(w1);
  assert.match(w1.results, /^A simplex lattice design of degree 2 in A, B and C has 6 runs\./); assert.match(w1.sentence, /^The runs were those of the \{?2, 3\}? simplex lattice design|^The runs were those of the .*simplex lattice design/);
  assert.doesNotMatch(w1.sentence + w1.method, /Fedorov|optimal/); assert.equal(w1.tables[0].rows.length, 6);
  const d2 = await run(build(tsheet('extreme_vertices_design'), typed.extreme_vertices_design)), w2 = report(d2);
  assert.equal(d2.primary.result.runs, 11); noCode(w2); assert.match(w2.results, /5 vertices, and the design has 11 runs/); assert.match(w2.sentence, /^The runs were those of the extreme vertices design of a constrained mixture region/);
  assert.equal(w2.tables[0].rows.length, 11); assert.equal(w2.tables[0].columns.join('|'), 'Run|Point|A|B|C'.replace('A|B|C', 'Water|Oil|Salt'));
  const s = mpdSheet(), d3 = await run(build(s, { designFactors: s.comps, designProcess: s.process })), w3 = report(d3);
  assert.equal(d3.primary.result.runs, 36); noCode(w3); assert.match(w3.results, /^The design has 36 runs, made from 6 blends of Water, Oil and Salt and 6 combinations of the process settings\./);
  assert.equal(w3.tables[0].rows.length, 36); assert.match(w3.methods, /crossing 6 blends of 3 components/);
});

test('the two tests: the model and the dynamic response tables, one sentence of words each, n in runs', async () => {
  const s = mpfSheet(), b = build(s, { designFactors: s.comps, designProcess: s.process, designModel: s.model, designProcessModel: s.pmodel }), r = await run(b), w = report(r, { name: 'Yield (g)', unit: 'g', key: 'y', decimals: 2 });
  noCode(w); assert.equal(b.unit.n, 28); assert.equal(w.tables[0].rows.length, 12, 'one row for every term'); assert.match(w.results, /R² = 0\.99/); assert.match(w.groupsUnit, /runs/);
  assert.ok(w.effects.some(e => /^R²/.test(e)) && w.effects.some(e => /^Residual SD/.test(e)));
  const t = dynSheet(), bd = build(t, { designFactors: t.factors, designResponses: t.responses, designSignals: t.signals, designDynModel: t.model }), rd = await run(bd), wd = report(rd, { name: 'Result', unit: '', key: 'y', decimals: 2 });
  noCode(wd); assert.equal(bd.unit.n, 9); assert.equal(wd.tables[0].rows.length, 12); assert.match(wd.results, /changed the signal-to-noise ratio most, by [\d.]+ dB between its settings\./);
  assert.match(wd.checks, /no test is made on it/); assert.ok(wd.effects[0].startsWith('Range of the signal-to-noise ratio (dB): '), wd.effects[0]);
});

test('refusals: each one sentence that starts with what was not made and names the line, column or number', async () => {
  const mk = (id, c) => build(tsheet(id), Object.assign({}, c));
  said(mk('mixture_design', {}), /number of components must be a whole number from 2 to 12/);
  said(mk('mixture_design', { designQ: '13' }), /number of components must be a whole number from 2 to 12/);
  said(mk('mixture_design', { designQ: '3', designDegree: '9' }), /degree/i);
  said(mk('extreme_vertices_design', { designBounds: 'Water, 0.1, 1.5\nOil, 0.1, 0.5' }), /proportions of line 1 must be from 0 to 1/);
  said(mk('extreme_vertices_design', { designBounds: 'Water, 0.1\nOil, 0.1, 0.5' }), /line 1/);
  const w = said(await engineRefusal('extreme_vertices_design', { designBounds: 'Water, 0.6, 0.7\nOil, 0.5, 0.6\nSalt, 0.1, 0.4' }), /add up to 1 or more/); assert.ok(w.length > 30);
  const s = mpdSheet(); said(build(s, { designFactors: s.comps, designProcess: [s.comps[0]] }), /each column can be chosen once only/);
  said(build(s, { designFactors: s.comps, designProcess: [] }), /process variable/i);
  const f = mpfSheet(); f.cols.push({ name: 'Operator', cells: f.cols[0].cells.map((_, i) => ['Ann', 'Bo', 'Cy'][i % 3]) }); f.roles.push({ role: 'none' });
  said(build(f, { designFactors: f.comps, designProcess: ['Operator'], designModel: 'quadratic' }), /"Ann" in Operator is not a number/);
  const t = dynSheet(); said(build(t, { designFactors: t.factors, designResponses: t.responses, designSignals: '1, 2, 3' }), /3 signal levels were given, and there are 4 result columns/);
  said(build(t, { designFactors: t.factors, designResponses: t.responses, designSignals: '1, two, 3, 4' }), /signal levels must be numbers/);
  said(build(t, { designFactors: t.factors, designResponses: t.responses, designSignals: '' }), /type the signal level of each result column/);
});
async function engineRefusal(id, c) { const b = build(tsheet(id), c); if (!b.ok) return b; const r = await E.run(A, b); assert.equal(r.ok === false || r.primary.result.ok === false, true, 'the engine refuses'); return r.ok === false ? r : { ok: false, reason: r.primary.result.reason, detail: r.primary.result.detail, build: b, primary: r.primary, stage: 'run' }; }

test('the stored result for the Report: one reference value found again, the figure data and the table are the same numbers', async () => {
  const s = mpfSheet(), r = await run(build(s, { designFactors: s.comps, designProcess: s.process, designModel: s.model, designProcessModel: s.pmodel })), ref = RF['mixture_process_fit_quad_main_one'], pr = r.primary.result;
  assert.equal(pr.coefficients.length, ref.coef.length); pr.coefficients.forEach((c, i) => assert.ok(Math.abs((c.estimate !== undefined ? c.estimate : c.coef) - ref.coef[i]) <= 1e-8 * Math.max(1, Math.abs(ref.coef[i])), 'coefficient ' + i));
  const w = report(r), first = w.tables[0].rows.map(x => Number(String(x[1]).replace('−', '-')));
  first.forEach((v, i) => assert.ok(Math.abs(v - ref.coef[i]) <= 6e-3 * Math.max(1, Math.abs(ref.coef[i])), 'tabled ' + i));
});
