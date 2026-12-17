// Job stats-g10-s1 (Dec 2026): rows 10.6 (binding_saturation, binding_competitive, binding_association, binding_dissociation) and 10.7 (schild, operational_model, dose_biphasic, dose_bell), node part:
// the hand-over and the engine adapter's run of each test held against the engine called directly; refusals in words (no raw code, no em dash); the figure's plotted values equal the table;
// the words rules; the list, the chooser and the lessons are wired. The engine's labelling points are in engine/results/test/sb24-labels.test.mjs. Decisions: docs/jobs/g10-s1/DECISIONS.md.
// Run from tally/: node --test tests/stats-g10s1.test.mjs. MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { load } from '../engine/results/index.mjs';
const require = createRequire(import.meta.url);
const H = require('../source/web/handover.js');
const Reg = require('../source/web/families/registry.js');
require('../source/web/families/receptor.js');
const E = require('../source/web/engine-adapter.js');
const L = require('../source/web/test-list.js');
const C = require('../source/web/test-chooser.js');
const A = await load();
const D = JSON.parse(readFileSync(new URL('../docs/jobs/g10-s1/datasets.json', import.meta.url), 'utf8'));
const tr = (s, v) => String(s).replace(/\{(\w+)\}/g, (m, k) => (v && k in v ? String(v[k]) : m));
const plain = v => JSON.parse(JSON.stringify(v));
const LONG = { layout: 'long', differs: 'given', together: false };
const IDS = ['binding_saturation', 'binding_competitive', 'binding_association', 'binding_dissociation', 'schild', 'operational_model', 'dose_biphasic', 'dose_bell'];
const DASH = /[–—]/;
const Cn = (name, v) => ({ name, cells: v.map(String) });
const build = (id, cols, picks, options = {}) => H.build({ cols, labels: { cols: cols.map((c, i) => ({ role: i === 0 ? 'measure' : 'none' })), sheet: LONG }, chosen: Object.assign({ id, factors: 'one', k: 0 }, picks), options, engine: A });
const run = async b => { assert.equal(b.ok, true, b.reason + ' ' + JSON.stringify(b.detail || '')); const r = await E.run(A, b); assert.equal(r.ok, true, r.reason); assert.equal(r.primary.result.ok, true, r.primary.result.reason); return plain(r); };
const said = (b, re) => { assert.equal(b.ok, false, 'refused'); const w = E.stopWords(b, tr, { one: 'row', many: 'rows' }); assert.ok(!/_[a-z]|undefined/.test(w) && !DASH.test(w), w); assert.match(w, re); };
const ranWords = async (b, re) => { const r = await E.run(A, b); assert.equal(r.primary.result.ok, false); const w = E.stopWords({ ok: false, reason: r.primary.result.reason, detail: null }, tr, { one: 'row', many: 'rows' }); assert.ok(!/_[a-z]|undefined/.test(w) && !DASH.test(w), w); assert.match(w, re); };
const xy = d => [Cn('x (nM)', d.x), Cn('y (cpm)', d.y)];
const XY = { rcX: 'x (nM)', rcY: 'y (cpm)' };
const op = D.operational, opCols = [Cn('dose (M)', op.curves.flatMap(c => c.x)), Cn('response (%)', op.curves.flatMap(c => c.y)), Cn('agonist', op.curves.flatMap(c => c.x.map(() => c.name)))];
const sc = D.schild_ratio, scCols = [Cn('B (nM)', sc.antagonist), Cn('DR', sc.doseRatio)], sc2 = D.schild_ec50, scCols2 = [Cn('B (nM)', sc2.antagonist), Cn('EC50 (nM)', sc2.ec50)];
const CASES = [['binding_saturation', xy(D.sat_specific), { ...XY, rcModel: 'specific' }, { model: 'specific' }], ['binding_saturation', xy(D.sat_total), { ...XY, rcModel: 'total' }, { model: 'total' }],
  ['binding_competitive', xy(D.competitive), { ...XY, rcXKind: 'log', rcRadio: '2', rcKd: '0.8' }, {}], ['binding_association', xy(D.association), { ...XY, rcLigand: '5', rcKoff: '0.05' }, {}], ['binding_dissociation', xy(D.dissociation), XY, {}],
  ['schild', scCols, { rcAntagonist: 'B (nM)', rcUnit: 'nM', rcFrom: 'ratio', rcRatio: 'DR' }, {}], ['schild', scCols2, { rcAntagonist: 'B (nM)', rcUnit: 'nM', rcFrom: 'ec50', rcEc50: 'EC50 (nM)', rcControl: '8' }, {}],
  ['operational_model', opCols, { rcX: 'dose (M)', rcY: 'response (%)', rcCurve: 'agonist' }, {}], ['dose_biphasic', xy(D.biphasic), XY, {}], ['dose_bell', xy(D.bell), XY, {}]];

test('registry: the eight tests are one listOnly family, each an engine id, on the list with three lines each, and the chooser knows them', () => {
  for (const id of IDS) {
    assert.equal(Reg.of(id).id, 'receptor', id); assert.equal(Reg.of(id).listOnly, true, id); assert.equal(typeof A[id], 'function', id + ' is an engine id');
    assert.ok(L.ORDER.includes(id), id + ' on the list'); assert.equal(L.WORDS[id].length, 3, id + ' has its three lines'); assert.ok(C.BUILT.has(id), id + ' in the chooser');
  }
  assert.deepEqual(L.GROUPS.find(g => g[0].startsWith('binding and receptor'))[1], IDS);
});
test('the run of each test through the hand-over and the adapter equals the engine called directly on the same input', async () => {
  for (const [id, cols, picks] of CASES) { const b = build(id, cols, picks), r = await run(b); assert.deepEqual(r.primary.result, plain(A[id](b.input, b.options)), id); assert.equal(r.primary.result.analysis, id); }
});
test('a competitive column of concentrations is turned into log10 by the hand-over, and the model fitted to concentrations equals the one fitted to the log10 values', async () => {
  const d = D.competitive, conc = d.x.map(v => 10 ** v), b = build('binding_competitive', [Cn('c (nM)', conc), Cn('y (cpm)', d.y)], { rcX: 'c (nM)', rcY: 'y (cpm)', rcXKind: 'conc' });
  const r = await run(b), ref = A.binding_competitive({ x: conc.map(Math.log10), y: d.y }, {}); assert.deepEqual(r.primary.result, plain(ref));
});
test('Schild: the antagonist is turned into mol/L by the unit chosen, so pA2 is of mol/L (the nM answer plus 9) and the same data in M give the same answer', async () => {
  const nM = await run(build('schild', scCols, { rcAntagonist: 'B (nM)', rcUnit: 'nM', rcFrom: 'ratio', rcRatio: 'DR' })), raw = A.schild(sc, {});
  assert.ok(Math.abs(nM.primary.result.pA2 - (raw.pA2 + 9)) < 1e-9, 'pA2 of mol/L = pA2 of nM + 9');
  const M = await run(build('schild', [Cn('B (M)', sc.antagonist.map(v => v * 1e-9)), scCols[1]], { rcAntagonist: 'B (M)', rcUnit: 'M', rcFrom: 'ratio', rcRatio: 'DR' }));
  assert.ok(Math.abs(M.primary.result.pA2 - nM.primary.result.pA2) < 1e-9);
});
test('refusals are in plain words: nothing chosen, a column that is gone, one column in two roles, numbers not typed, an operational model of one curve with no maximum, one-phase data', async () => {
  said(build('binding_saturation', xy(D.sat_specific), {}), /column/i);
  said(build('binding_saturation', xy(D.sat_specific), { ...XY }), /specific|non-specific/i);
  said(build('binding_saturation', xy(D.sat_specific), { rcX: 'x (nM)', rcY: 'nope', rcModel: 'specific' }), /nope|column/i);
  said(build('binding_saturation', xy(D.sat_specific), { rcX: 'x (nM)', rcY: 'x (nM)', rcModel: 'specific' }), /two jobs/);
  said(build('binding_competitive', xy(D.competitive), { ...XY, rcXKind: 'log', rcRadio: '2' }), /both|neither/i);
  said(build('binding_competitive', xy(D.competitive), { ...XY, rcXKind: 'log', rcRadio: 'x', rcKd: '1' }), /number/i);
  said(build('binding_association', xy(D.association), { ...XY, rcLigand: '5' }), /both|neither/i);
  said(build('schild', scCols2, { rcAntagonist: 'B (nM)', rcUnit: 'nM', rcFrom: 'ec50', rcEc50: 'EC50 (nM)' }), /EC50/i);
  said(build('schild', scCols, { rcAntagonist: 'B (nM)', rcFrom: 'ratio', rcRatio: 'DR' }), /unit/i);
  said(build('operational_model', opCols, { rcX: 'dose (M)', rcY: 'response (%)' }), /curve/i);
  await ranWords(build('operational_model', opCols.map(c => Cn(c.name, c.cells.slice(0, 18))), { rcX: 'dose (M)', rcY: 'response (%)', rcCurve: 'agonist' }), /maximum/i);
  await ranWords(build('dose_biphasic', xy(D.onephase), XY), /two parts|one simple curve|not identif|cannot be told/i);
  await ranWords(build('dose_bell', xy(D.onephase), XY), /two parts|one simple curve|not identif|cannot be told/i);
});
test('the figure: the plotted points are the readings and the curve parameters are the table estimates, for each test', async () => {
  const F = Reg.of('binding_saturation');
  for (const [id, cols, picks] of CASES) {
    const b = build(id, cols, picks), r = await run(b), x = { pr: r.primary.result, T: id, unit: b.unit, g: b.unit.design, n: b.unit.n, rows: b.unit.rows || 0, left: 0 };
    const m = F.model(x, tr), svg = F.plotSvg(m, tr);
    const pts = [...svg.matchAll(/class="pt"[^>]*data-x="([^"]*)" data-y="([^"]*)"/g)].map(q => [Number(q[1]), Number(q[2])]);
    assert.equal(pts.length, m.plot.pts.length, id + ': a dot for each reading');
    pts.forEach((q, i) => { assert.equal(q[0], m.plot.pts[i].x, id); assert.equal(q[1], m.plot.pts[i].y, id); });
    if (id !== 'schild') { const want = (id === 'operational_model' ? b.unit.design.points.map(p => [p[0], p[1]]) : b.input.x.map((v, i) => [v, b.input.y[i]])); assert.deepEqual(pts, want, id + ': the dots are the input rows'); }
    else assert.deepEqual(pts, r.primary.result.points.map(p => [p.logAntagonist, p.logDoseRatioMinus1]), id + ': the Schild points');
    // the parameters of each curve are the estimates the table shows (to the digits it shows)
    const cells = m.tables.flatMap(t => t.rows.flat()).join(' ').replace(/−/g, '-'), nums = (cells.match(/-?\d[\d,]*\.?\d*(?:e-?\d+)?/g) || []).map(s => Number(s.replace(/,/g, '')));
    const paths = [...svg.matchAll(/<path class="fit"([^>]*)\/>/g)].map(q => Object.fromEntries([...q[1].matchAll(/data-p-(\w+)="([^"]*)"/g)].map(k => [k[1], Number(k[2])])));
    assert.equal(paths.length, m.plot.curves.length, id + ': a line for each curve'); assert.ok(paths.length >= 1, id);
    for (const pth of paths) for (const [k, v] of Object.entries(pth)) assert.ok(nums.some(w => Math.abs(v - w) <= Math.abs(w) * 0.006 + 0.0051), id + ': ' + k + ' = ' + v + ' is in the table');
    assert.ok(m.words.every(s => !DASH.test(s) && !/^\d/.test(s) && !/Oscail Office/.test(s)), id + ': the sentences');
    assert.ok(m.tables.every(t => t.head.every(h => !DASH.test(h))) && !DASH.test(JSON.stringify(m.tables) + JSON.stringify(m.cautions) + m.plot.xlab), id + ': no em or en dash');
  }
});
test('a zero dose is drawn at a break on the log axis, still as a dot with its own value', async () => {
  const d = D.biphasic, x = d.x.slice(), y = d.y.slice(); x[0] = 0; const cols = [Cn('x (nM)', x), Cn('y (cpm)', y)], b = build('dose_biphasic', cols, XY), r = await run(b);
  const F = Reg.of('dose_bell'), svg = F.plotSvg(F.model({ pr: r.primary.result, T: 'dose_biphasic', unit: b.unit, g: b.unit.design, n: b.unit.n, rows: b.unit.rows, left: 0 }, tr), tr);
  assert.match(svg, /data-x="0"/); assert.ok(svg.includes('>0</text>'));
});
test('the weakly identified warning is worded and the family file has no em or en dash in its code', () => {
  const src = readFileSync(new URL('../source/web/families/receptor.js', import.meta.url), 'utf8');
  assert.match(src, /weakly_identified/); assert.ok(!DASH.test(src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '')), 'no em or en dash in the family file code');
  const pr = { ok: true, analysis: 'dose_biphasic', level: 0.95, n: 20, df: 13, rss: 1, sigma: 1, rSquared: 0.9, startsAgreeing: 3, warnings: ['weakly_identified'],
    parameters: ['bottom', 'top', 'fraction1', 'logEC50_1', 'hill1', 'logEC50_2', 'hill2'].map((name, i) => ({ name, estimate: i + 0.5, se: 0.1, interval: [i, i + 1] })) };
  const m = Reg.of('dose_biphasic').model({ pr, T: 'dose_biphasic', unit: {}, g: { x: 'dose', y: 'resp', points: [[1e-8, 1], [1e-7, 2]] }, n: 20, rows: 20, left: 0 }, tr);
  assert.ok(m.cautions.some(s => /weakly fixed/.test(s)), 'the caution is shown');
});
test('lessons: the eight ids each have a lesson entry', () => {
  const les = JSON.parse(readFileSync(new URL('../source/web/lessons.json', import.meta.url), 'utf8')), txt = JSON.stringify(les);
  for (const id of IDS) assert.ok(txt.includes('"' + id + '"'), id + ' has a lesson');
});
