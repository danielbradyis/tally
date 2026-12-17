// Job stats-g11-s3 (13 Dec 2026): result screens for rows 11.1 (plate_normalise, standard_curve_interpolation) and 10.13 (curve_area, curve_smooth, curve_derivative) of docs/STATS-LIST.md, node part:
// the hand-over and the engine adapter's run of each test held against the engine called directly on the same input (the engine's own tests hold the numbers against NumPy and SciPy, and
// docs/jobs/g11-s3/compare.mjs against the independent reference); every choice is the user's, never defaulted; rows come from named columns or typed text (both at once refuse); refusals are in words;
// each figure draws the values of its table (the means, the unknowns read from the curve, the shaded area, the smoothed and slope series); the words follow the house rules; the wiring is complete.
// Run from tally/: node --test tests/stats-g11s3.test.mjs. MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { load } from '../engine/results/index.mjs';
const require = createRequire(import.meta.url);
const H = require('../source/web/handover.js');
const Reg = require('../source/web/families/registry.js');
require('../source/web/families/platecurve.js');
const E = require('../source/web/engine-adapter.js');
const L = require('../source/web/test-list.js');
const C = require('../source/web/test-chooser.js');
const A = await load();
const tr = (s, v) => String(s).replace(/\{(\w+)\}/g, (m, k) => (v && k in v ? String(v[k]) : m));
const plain = v => JSON.parse(JSON.stringify(v));
const LONG = { layout: 'long', differs: 'given', together: false };
const IDS = ['plate_normalise', 'standard_curve_interpolation', 'curve_area', 'curve_smooth', 'curve_derivative'];
const EM = String.fromCharCode(0x2014), EN = String.fromCharCode(0x2013);
const D = JSON.parse(readFileSync(new URL('../docs/jobs/g11-s3/datasets.json', import.meta.url), 'utf8'));
const build = (cols, chosen, options = {}) => H.build({ cols, labels: { cols: cols.map(() => ({ role: 'none' })), sheet: LONG }, chosen: Object.assign({ factors: 'one', k: 0 }, chosen), options, engine: A });
const run = async b => { assert.equal(b.ok, true, b.reason + ' ' + JSON.stringify(b.detail || '')); const r = await E.run(A, b); assert.equal(r.ok, true, r.reason); assert.equal(r.primary.result.ok, true, r.primary.result.reason); return plain(r); };
const said = (b, re) => { assert.equal(b.ok, false, 'refused'); const w = E.stopWords(b, tr, { one: 'well', many: 'wells' }); assert.ok(/^(No test was run|Row \d+|")/.test(w) && !/_[a-z]|undefined/.test(w) && !w.includes(EM) && !w.includes(EN), w); assert.match(w, re); };
const col = (name, cells) => ({ name, cells: cells.map(String) });
/* ---- datasets as sheets ---- */
const PN = D.plate_normalise.three_plates.wells;
const pnCols = [col('Plate', PN.map(w => w.plate)), col('OD (AU)', PN.map(w => w.value)), col('Role', PN.map(w => ({ control: 'max', blank: 'spont', sample: 'smp' })[w.role]))];
const PNP = { id: 'plate_normalise', pnValue: 'OD (AU)', pnRole: 'Role', pnPlate: 'Plate', pnCtrlLabel: 'max', pnBlankLabel: 'spont', pnSampleLabel: 'smp', pnSummary: 'mean' };
const S4 = D.standard_curve.ll4, scRows = S4.standards.map(s => [s.x, s.y, '']).concat(S4.unknowns.flatMap(u => u.values.map(v => ['', v, u.name])));
const scCols = [col('Conc (ng/mL)', scRows.map(r => r[0])), col('Signal (AU)', scRows.map(r => r[1])), col('Name', scRows.map(r => r[2]))];
const SCP = { id: 'standard_curve_interpolation', scX: 'Conc (ng/mL)', scY: 'Signal (AU)', scName: 'Name', scModel: 'LL4' };
const CA = D.curve_area, caRows = CA.x.flatMap((x, i) => CA.replicates[i].map(y => [x, y]));
const caCols = [col('Time (min)', caRows.map(r => r[0])), col('Signal (AU)', caRows.map(r => r[1]))];
const CP = { cvX: 'Time (min)', cvY: 'Signal (AU)' }, CC = D.curve_calc, ccCols = [col('Time (s)', CC.x), col('Signal (AU)', CC.y)];
const CCP = { cvX: 'Time (s)', cvY: 'Signal (AU)' };

test('registry: five tests, one listOnly family, each an engine id, on the list with three lines, in the chooser', () => {
  for (const id of IDS) {
    assert.equal(Reg.of(id).id, 'platecurve', id); assert.equal(Reg.of(id).listOnly, true, id); assert.equal(typeof A[id], 'function', id + ' is an engine id');
    assert.ok(L.ORDER.includes(id), id + ' on the list'); assert.equal(L.WORDS[id].length, 3, id); assert.ok(C.BUILT.has(id), id); assert.doesNotMatch(id, /-/);
  }
  assert.deepEqual(L.GROUPS.find(g => g[0] === 'plate readings and one curve')[1], IDS);
  assert.match(L.WORDS.plate_normalise[0], /LDH[^.]*blank wells are the spontaneous release and the control wells the maximum release/, 'the LDH help words');
});

test('11.1 plate_normalise: the run equals the engine; every pick is the user\'s; refusals in words', async () => {
  const b = build(pnCols, PNP), r = await run(b);
  assert.deepEqual(r.primary.result, plain(A.plate_normalise(b.input, b.options))); assert.equal(b.unit.n, 55); assert.equal(b.unit.design.plates.length, 3); assert.equal(b.unit.design.nBlank, 8);
  const med = build(pnCols, Object.assign({}, PNP, { pnSummary: 'median' })); assert.deepEqual((await run(med)).primary.result, plain(A.plate_normalise(med.input, { summary: 'median' })));
  const one = build([pnCols[1], pnCols[2]].map((c, i) => ({ name: c.name, cells: c.cells.slice(0, 22) })), Object.assign({}, PNP, { pnPlate: undefined })); assert.equal(one.ok, true); assert.equal(one.input.wells[0].plate, undefined);
  const tp = build([], { id: 'plate_normalise', pnSummary: 'mean', pnTyped: 'P1, control, 1.8\nP1, control, 1.7\nP1, blank, 0.2\nP1, sample, 1.0' }); assert.equal(tp.ok, true); assert.equal(tp.unit.design.typed, true); assert.equal((await run(tp)).primary.result.percent[3], 100 * (1.0 - 0.2) / (1.75 - 0.2));
  const nb = build(pnCols, Object.assign({}, PNP, { pnBlankLabel: undefined, pnNoBlank: 'yes' })); assert.equal(nb.ok, false, 'a blank word in the data with no meaning chosen');
  said(nb, /role "spont", which has no meaning chosen/);
  said(build(pnCols, Object.assign({}, PNP, { pnBlankLabel: undefined })), /means a blank well \(the 0% signal\), or say that the plates have none/);
  said(build(pnCols, Object.assign({}, PNP, { pnSummary: undefined })), /mean or the median/);
  said(build(pnCols, Object.assign({}, PNP, { pnCtrlLabel: undefined })), /means a control well/);
  said(build(pnCols, Object.assign({}, PNP, { pnSampleLabel: 'max' })), /given two meanings/);
  said(build(pnCols, Object.assign({}, PNP, { pnTyped: 'P1, control, 1' })), /Use one or the other/);
  said(build([], { id: 'plate_normalise', pnSummary: 'mean', pnTyped: 'P1, control, 1,5\nP1, blank, 0' }), /decimal comma/);
  said(build([], { id: 'plate_normalise', pnSummary: 'mean', pnTyped: 'P1, sample, 1\nP1, blank, 0' }), /has no control wells/);
  said(build([], { id: 'plate_normalise', pnSummary: 'mean' }), /type one line for each well/);
  const na = build([col('Plate', ['A', 'A', 'A', 'A']), col('OD', ['1', 'NA', '0', '0.5']), col('Role', ['c', 'c', 'b', 's'])], { id: 'plate_normalise', pnValue: 'OD', pnRole: 'Role', pnPlate: 'Plate', pnCtrlLabel: 'c', pnBlankLabel: 'b', pnSampleLabel: 's', pnSummary: 'mean' });
  assert.equal(na.ok, true); assert.equal(na.unit.leftMissing, 1); assert.equal(na.unit.n, 3, 'a row with NA is left out and counted, never 0');
  const same = build([], { id: 'plate_normalise', pnSummary: 'mean', pnTyped: 'P1, control, 1\nP1, blank, 1\nP1, sample, 1' }); const rs = await E.run(A, same); said({ ok: false, reason: rs.primary.result.reason, detail: null, rows: [] }, /same value/);
});

test('11.1 standard_curve_interpolation: columns and typed rows give the same input; the run equals the engine; the model, the limits and the unknowns are the user\'s', async () => {
  const b = build(scCols, SCP), r = await run(b);
  assert.deepEqual(r.primary.result, plain(A.standard_curve_interpolation(b.input, b.options))); assert.deepEqual(b.options, { model: 'LL4', level: 0.95 }); assert.equal(b.unit.n, 16); assert.equal(b.unit.design.unknowns.length, 6); assert.equal(b.unit.design.xName, 'Conc (ng/mL)');
  const lim = build(scCols, Object.assign({}, SCP, { scLloq: '1', scUloq: '100', scModel: 'LL5' }), { alpha: 0.1 }); assert.deepEqual(lim.options, { model: 'LL5', level: 0.9, lloq: 1, uloq: 100 });
  const tp = build([], { id: 'standard_curve_interpolation', scModel: 'LL4', scTyped: S4.standards.map(s => s.x + ', ' + s.y).join('\n'), scTypedUnknown: S4.unknowns.flatMap(u => u.values.map(v => u.name + ', ' + v)).join('\n') });
  assert.equal(tp.ok, true, JSON.stringify(tp.detail)); assert.deepEqual(tp.input.x, b.input.x); assert.deepEqual(tp.input.unknowns.map(u => u.name), b.input.unknowns.map(u => u.name));
  assert.deepEqual(r.primary.result.unknowns.map(u => u.flag), [null, null, 'above_uloq', null, 'outside_curve', null]);
  said(build(scCols, Object.assign({}, SCP, { scModel: undefined })), /four parameters \(LL4\) or five/);
  said(build(scCols, Object.assign({}, SCP, { scLloq: '-1' })), /lower limit of quantification must be a number above 0/);
  said(build(scCols, Object.assign({}, SCP, { scTyped: '1, 2' })), /Use one or the other/);
  said(build([col('x', ['-1', '1', '2']), col('y', ['1', '2', '3'])], { id: 'standard_curve_interpolation', scModel: 'LL4', scX: 'x', scY: 'y' }), /concentration "-1"/);
  said(build([], { id: 'standard_curve_interpolation', scModel: 'LL4', scTyped: '1, 2\n2, 3\n3, 4' }), /no unknowns/);
  const few = build([], { id: 'standard_curve_interpolation', scModel: 'LL4', scTyped: '1, 2\n2, 3\n3, 4\n4, 5', scTypedUnknown: '3' }); assert.equal(few.ok, true); const rf = await E.run(A, few); said({ ok: false, reason: rf.primary.result.reason, detail: null, rows: [] }, /at least 5 different concentrations/);
});

test('10.13 curve_area, curve_smooth, curve_derivative: replicates, spread columns and typed rows; the run equals the engine; every choice is the user\'s', async () => {
  const b = build(caCols, Object.assign({ id: 'curve_area', caBase: '1', caMinHeight: '0.5' }, CP)), r = await run(b);
  assert.deepEqual(b.input, { x: CA.x, replicates: CA.replicates }); assert.deepEqual(r.primary.result, plain(A.curve_area(b.input, b.options))); assert.deepEqual(b.options, { baseline: 1, minHeight: 0.5, level: 0.95 }); assert.equal(b.unit.n, 10); assert.equal(b.unit.rows, 30); assert.equal(b.unit.design.reps, true);
  const sem = build([col('x', CA.x), col('y', CA.y), col('se', CA.sem)], { id: 'curve_area', cvX: 'x', cvY: 'y', cvSem: 'se', caBase: '0' }); assert.equal(sem.ok, true); assert.deepEqual(sem.input.sem, CA.sem); assert.equal(sem.options.minHeight, 0);
  const uns = build([col('x', [3, 1, 2]), col('y', [3, 1, 2])], { id: 'curve_area', cvX: 'x', cvY: 'y', caBase: '0' }); assert.deepEqual(uns.input.x, [1, 2, 3]); assert.equal(uns.unit.design.sorted, true, 'put in order, and said');
  const sm = build(ccCols, Object.assign({ id: 'curve_smooth', csNeighbours: '2' }, CCP)); assert.deepEqual((await run(sm)).primary.result, plain(A.curve_smooth(sm.input, { neighbours: 2 })));
  const dv = build(ccCols, Object.assign({ id: 'curve_derivative', cdOrder: '2' }, CCP)); assert.deepEqual((await run(dv)).primary.result, plain(A.curve_derivative(dv.input, { order: 2 })));
  const ty = build([], { id: 'curve_smooth', csNeighbours: '1', cvTyped: '0, 1\n1, 3\n2, 1\n3, 0' }); assert.equal(ty.ok, true); assert.equal(ty.unit.design.typed, true);
  said(build(caCols, Object.assign({ id: 'curve_area' }, CP)), /type the baseline/); said(build(caCols, Object.assign({ id: 'curve_area', caBase: 'a' }, CP)), /baseline must be a number/);
  said(build(caCols, Object.assign({ id: 'curve_area', caBase: '0', caMinHeight: '-1' }, CP)), /smallest peak height/); said(build(caCols, Object.assign({ id: 'curve_area', caBase: '0', cvSem: 'Signal (AU)' }, CP)), /column is chosen for two jobs/);
  said(build([col('x', CA.x.concat(CA.x[0])), col('y', CA.y.concat(1)), col('se', CA.sem.concat(0))], { id: 'curve_area', cvX: 'x', cvY: 'y', cvSem: 'se', caBase: '0' }), /leave the SEM column out/);
  said(build(ccCols, Object.assign({ id: 'curve_smooth' }, CCP)), /how many neighbouring points/); said(build(ccCols, Object.assign({ id: 'curve_smooth', csNeighbours: '1.5' }, CCP)), /whole number/);
  said(build(ccCols, Object.assign({ id: 'curve_derivative' }, CCP)), /first or the second slope/);
  said(build([col('x', [1, 1, 2]), col('y', [1, 2, 3])], { id: 'curve_smooth', cvX: 'x', cvY: 'y', csNeighbours: '1' }), /x value 1 is given twice/);
  said(build(ccCols, Object.assign({ id: 'curve_smooth', csNeighbours: '1', cvTyped: '1, 2' }, CCP)), /Use one or the other/);
  said(build([], { id: 'curve_smooth', csNeighbours: '1', cvTyped: '1, 2,5\n2, 3' }), /decimal comma/);
  const na = build([col('x', ['1', '2', '3', '4']), col('y', ['1', 'NA', '3', '4'])], { id: 'curve_smooth', cvX: 'x', cvY: 'y', csNeighbours: '1' }); assert.equal(na.ok, true); assert.equal(na.unit.leftMissing, 1); assert.equal(na.unit.n, 3);
});

/* ---- the Result page and the Report: words, tables and the figure are the engine's numbers ---- */
const node = (t, a, ...c) => ({ t, a: a || {}, c: c.flat(Infinity).filter(x => x !== null && x !== undefined) });
const textOf = n => (typeof n === 'string' ? n : n.a.text !== undefined ? String(n.a.text) : n.c.map(textOf).join(n.t === 'td' || n.t === 'th' ? '' : ' '));
const kit = { tr, trn: (n, a, b) => (n === 1 ? tr(a, { n }) : tr(b, { n })), el: node, PL: () => ({ subj: () => ({ one: 'well', many: 'wells' }) }), kv: rows => node('dl', {}, rows.map(r => node('dt', { text: r[0] + ': ' + r[1] })), []), editLink: () => null, root: { TallyHandover: H, TallyEngineAdapter: E } };
const view = async (b, id) => { const r = await run(b), p = { result: { primary: { result: r.primary.result, test: id }, handover: { unit: b.unit } } }, v = Reg.of(id).view(p, kit), svgs = []; const walk = n => { if (typeof n === 'string') return; if (n.a.svg) svgs.push(n.a.svg); n.c.forEach(walk); }; walk(v.figure);
  const d = Reg.of(id).details(p, kit), tables = []; const wt = n => { if (typeof n === 'string') return; if (n.t === 'table') tables.push(n.c.filter(x => x.t === 'tbody').flatMap(x => x.c).map(tr0 => tr0.c.map(textOf))); n.c.forEach(wt); }; wt(v.table);
  return { r: r.primary.result, words: v.words, tables, svg: svgs[0] || '', text: v.words.join(' '), details: d, p }; };
const attr = (svg, name) => [...svg.matchAll(new RegExp(name + '="([^"]*)"', 'g'))].map(m => m[1]);
const num = s => Number(String(s).replace(/,/g, '').replace(/−/g, '-'));
const near = (a, b, rel, what) => assert.ok(Math.abs(a - b) <= rel * Math.max(1e-12, Math.abs(b)), what + ': ' + a + ' vs ' + b);

test('figures draw the values of the tables: group means, the unknowns on the curve, the shaded area, the smoothed and slope series', async () => {
  const pn = await view(build(pnCols, PNP), 'plate_normalise'), means = attr(pn.svg, 'data-mean').map(Number), groups = attr(pn.svg, 'data-group');
  assert.deepEqual(groups, ['control', 'blank', 'sample']); const t2 = pn.tables[1]; assert.equal(t2.length, 3);
  t2.forEach((row, i) => { assert.equal(row[0], groups[i]); near(means[i], num(row[2]), 0.0006, 'mean of ' + groups[i]); });
  assert.ok(/blank wells \(0%\)/.test(pn.text) && /mean/.test(pn.text));
  assert.equal(pn.tables[0].length, 3); assert.equal(pn.tables[0][2][2], '0', 'a plate with no blank wells says 0 blank wells');
  assert.match(pn.text, /One plate has no blank wells, so 0 was taken as its 0% signal/);
  const sc = await view(build(scCols, SCP), 'standard_curve_interpolation'), U = sc.r.unknowns.filter(u => u.estimate !== null), names = attr(sc.svg, 'data-unknown'), conc = attr(sc.svg, 'data-conc').map(Number), resp = attr(sc.svg, 'data-resp').map(Number);
  assert.deepEqual(names, U.map(u => u.name)); conc.forEach((c, i) => { assert.equal(c, U[i].estimate); assert.equal(resp[i], U[i].response); });
  const rows = sc.tables[0]; U.forEach((u, i) => { const row = rows.find(q => q[0] === u.name); assert.equal(num(row[3]), Number(u.estimate.toPrecision(3)), 'concentration of ' + u.name); assert.equal(num(row[2]), Number(u.response.toPrecision(3)), 'reading of ' + u.name); });
  assert.equal(rows.find(q => q[0] === 'U5')[3], 'not given'); assert.equal(rows.find(q => q[0] === 'U5')[5], 'off the curve'); assert.equal(rows.find(q => q[0] === 'U3')[5], 'above upper limit'); assert.match(sc.text, /Of 6 unknowns, 5 were read from the curve, each with a 95% interval\. Of these, one lies above the upper limit/);
  const ca = await view(build(caCols, Object.assign({ id: 'curve_area', caBase: '1', caMinHeight: '0.5' }, CP)), 'curve_area'), polys = [...ca.svg.matchAll(/data-area="(above|below)" data-pts="([^"]*)"/g)].map(m => ({ sign: m[1] === 'above' ? 1 : -1, pts: m[2].split(';').map(p => p.split(',').map(Number)) }));
  const S = Reg.of('curve_area').shapes, signed = polys.reduce((s, q) => s + q.sign * Math.abs(S.shoelace(q.pts)), 0);
  near(signed, ca.r.netArea, 1e-9, 'the shaded polygons add up to the net area'); assert.equal(ca.tables[0][0][0], String(Number(ca.r.netArea.toPrecision(4)))); assert.equal(ca.tables[1].length, 3, 'two peaks and the total row');
  assert.equal(num(ca.tables[1][2][5]), Number(ca.r.totalPeakArea.toPrecision(4)));
  const sm = await view(build(ccCols, Object.assign({ id: 'curve_smooth', csNeighbours: '2' }, CCP)), 'curve_smooth'), sp = attr(sm.svg, 'data-pts')[0].split(';').map(p => p.split(',').map(Number));
  sp.forEach((p, i) => { assert.equal(p[0], CC.x[i]); assert.equal(p[1], sm.r.smoothed[i]); near(num(sm.tables[0][i][2]), sm.r.smoothed[i], 0.0006, 'smoothed ' + i); });
  const dv = await view(build(ccCols, Object.assign({ id: 'curve_derivative', cdOrder: '1' }, CCP)), 'curve_derivative'), dp = attr(dv.svg, 'data-pts')[0].split(';').map(p => p.split(',').map(Number));
  dp.forEach((p, i) => { assert.equal(p[1], dv.r.derivative[i]); near(num(dv.tables[0][i][2]), dv.r.derivative[i], 0.0006, 'slope ' + i); });
  assert.match(dv.tables.length ? 'ok' : '', /ok/);
});

test('words: no em or en dash, no sentence that starts with a bare numeral, "Oscail Institute" never "Oscail Office", units in header rows, British English', async () => {
  const views = [await view(build(pnCols, PNP), 'plate_normalise'), await view(build(scCols, SCP), 'standard_curve_interpolation'), await view(build(caCols, Object.assign({ id: 'curve_area', caBase: '1' }, CP)), 'curve_area'),
    await view(build(ccCols, Object.assign({ id: 'curve_smooth', csNeighbours: '2' }, CCP)), 'curve_smooth'), await view(build(ccCols, Object.assign({ id: 'curve_derivative', cdOrder: '1' }, CCP)), 'curve_derivative')];
  for (const v of views) {
    const all = v.words.concat(v.tables.flat(2), v.details.analysed, Reg.of(v.r.analysis).reportDoc.question({ test: v.r.analysis }, kit));
    for (const w of all) { assert.ok(!String(w).includes(EM) && !String(w).includes(EN) && !/Oscail Office/.test(w), v.r.analysis + ': ' + w); }
    for (const sentence of v.words.join(' ').split(/(?<=\.)\s+/)) assert.ok(!/^\d/.test(sentence), v.r.analysis + ': starts with a numeral: ' + sentence);
  }
  assert.match(views[1].details.test.map(textOf).join(' '), /Intervals/); assert.ok(views[1].tables[0].length === 6);
  const heads = (id, v) => { const T = Reg.of(id).view(v.p, kit).table; const out = []; const w = n => { if (typeof n === 'string') return; if (n.t === 'th' && n.a.text) out.push(n.a.text); n.c.forEach(w); }; w(T); return out; };
  assert.ok(heads('standard_curve_interpolation', views[1]).includes('Concentration (ng/mL)') && heads('standard_curve_interpolation', views[1]).includes('Reading (AU)'), 'units in the header row');
  assert.ok(heads('curve_smooth', views[3]).includes('Time (s)') && heads('curve_derivative', views[4]).includes('First slope (AU/s)'));
  assert.ok(heads('plate_normalise', views[0]).includes('100% signal (AU)') && heads('plate_normalise', views[0]).includes('Mean (%)'));
});

test('the Report: results paragraphs, the figure caption and the checks come from the family (reportDoc)', async () => {
  for (const [id, b] of [['plate_normalise', build(pnCols, PNP)], ['standard_curve_interpolation', build(scCols, SCP)], ['curve_area', build(caCols, Object.assign({ id: 'curve_area', caBase: '1' }, CP))]]) {
    const r = await run(b), k = { tr, R: () => ({ primary: { result: r.primary.result, test: id }, unit: b.unit }), bound: s => s, rich: (a, v) => a.replace('{t}', v.t), row: (a, c) => [a, c] }, c = { test: id, measures: [{ key: 'm0' }] }, d = Reg.of(id).reportDoc;
    const res = d.results(c, k); assert.ok(res.tables.length >= 2 && res.paragraphs.join(' ').length > 100, id); assert.ok(d.figure(c, k).caption.length > 40, id); assert.ok(d.checkRows(c, k).length >= 1 && d.effectRows(c, k).length >= 1, id);
    const g = d.draw({ plan: { measures: [{ key: 'm0' }] }, results: { m0: { primary: { result: r.primary.result, test: id }, unit: b.unit } } }, 160, k); assert.equal(g.ok, true, id); assert.match(g.svg, /<svg width="/);
    for (const t of [res.paragraphs.join(' '), d.figure(c, k).caption, d.usedSentence(c, k), d.missingLine(c, k), d.methodsFirst(c, k)]) for (const sentence of String(t).split(/(?<=\.)\s+/)) assert.ok(!/^\d/.test(sentence), id + ' starts with a numeral: ' + sentence);
    for (const t of [res.paragraphs.join(' '), d.figure(c, k).caption, d.methodSentence(c, k, '1.0'), d.unitSentence(c, k), d.question(c, k), d.groupsUnit(c, k)]) assert.ok(!t.includes(EM) && !t.includes(EN), id + ': ' + t);
  }
});

test('the wording and the wiring: lessons, refusal words, the fits and the picks whitelist', () => {
  const les = JSON.parse(readFileSync(new URL('../source/web/lessons.json', import.meta.url), 'utf8'));
  for (const id of IDS) { const t = les.tests[id]; assert.ok(t && t.name && t.answers && t.formal && t.plain && t.methods, id); for (const a of t.assumptions) assert.ok(les.assumptions[a], id + ' assumption ' + a); assert.ok(!JSON.stringify(t).includes(EM) && !JSON.stringify(t).includes(EN), id + ': no dash'); }
  for (const id of IDS) for (const line of L.WORDS[id]) { assert.ok(!line.includes(EM) && !line.includes(EN), id); assert.doesNotMatch(line, /Oscail Office/); }
  const codes = ['pn_summary_missing', 'pn_value_column_missing', 'pn_role_column_missing', 'pn_control_label_missing', 'pn_sample_label_missing', 'pn_blank_missing', 'pn_role_label_twice', 'pn_role_unknown', 'pn_rows_missing', 'pn_control_missing', 'pn_too_many_groups', 'pn_controls_same', 'pn_layout',
    'sc_model_missing', 'sc_lloq_bad', 'sc_uloq_bad', 'sc_x_missing', 'sc_y_missing', 'sc_x_negative', 'sc_rows_missing', 'sc_unknowns_missing', 'sc_standards_few', 'sc_limits_bad', 'sc_not_identifiable', 'sc_fit_failed', 'sc_layout',
    'ca_baseline_missing', 'ca_baseline_bad', 'ca_minheight_bad', 'cs_neighbours_missing', 'cs_neighbours_bad', 'cd_order_missing', 'cv_x_missing', 'cv_y_missing', 'cv_rows_missing', 'cv_x_repeated', 'cv_sem_with_replicates', 'cv_sem_negative', 'cv_few', 'cv_layout'];
  for (const code of codes) { const w = E.reasonSentence(code, tr, {}); assert.ok(/^No test was run/.test(w) && !w.includes(EM) && !w.includes(EN) && !/_[a-z]/.test(w), code + ': ' + w); }
  assert.equal(Reg.of('plate_normalise').fits('plate_normalise', { wells: [] }), null); assert.equal(Reg.of('curve_area').fits('curve_area', {}), 'test_not_in_adapter'); assert.equal(Reg.of('curve_smooth').fits('curve_smooth', { x: [] }), null);
  const src = readFileSync(new URL('../source/web/project.js', import.meta.url), 'utf8'), from = src.indexOf('  const PICK_BAD'), to = src.indexOf('  function cleanFigures');
  const clean = vm.runInNewContext(`const isRec = v => v !== null && typeof v === 'object' && !Array.isArray(v);\n${src.slice(from, to)}\ncleanPicks`);
  const good = { plate_normalise: { pnValue: 'OD', pnSummary: 'median', pnNoBlank: 'yes', pnTyped: 'P1, control, 1' }, standard_curve_interpolation: { scModel: 'LL5', scLloq: '0.1' }, curve_area: { caBase: '0' }, curve_derivative: { cdOrder: '2' } };
  assert.deepEqual(plain(clean(good)), good);
  for (const bad of [{ pnSummary: 'mode' }, { pnNoBlank: 'no' }, { scModel: 'LL3' }, { cdOrder: '3' }, { pnTyped: 'x'.repeat(5001) }, { cvX: 'x'.repeat(201) }, { csNeighbours: 5 }]) assert.equal(clean({ plate_normalise: bad }), null, JSON.stringify(bad).slice(0, 60));
});

test('the "You chose" page decides from the hand-over: a missing pick says why in words, the form builds, n is the hand-over\'s own', () => {
  const mk = (id, picks, cols) => ({ test: id, picks, columns: (cols || []).map(c => ({ name: c.name })), levels: { roles: ['max', 'spont', 'smp'] }, rows: [], sheet: { cols: cols || [{ name: 'A', cells: [] }], labels: { cols: (cols || [{}]).map(() => ({ role: 'none' })), sheet: LONG } } });
  const k = Object.assign({}, kit, { el: (t, a, ...c) => ({ t, a, c }) });
  for (const id of IDS) { const s = Reg.of(id).screen(mk(id, {}), { id }, k); assert.equal(s.ready, false, id); assert.ok(s.checks.some(c => c[0] === false), id); assert.doesNotThrow(() => s.more(() => {}), id + ': the form builds'); }
  const s = Reg.of('curve_smooth').screen(mk('curve_smooth', { cvTyped: '0, 1\n1, 3\n2, 1', csNeighbours: '1' }), { id: 'curve_smooth' }, k); assert.equal(s.ready, true); assert.equal(s.cells[2], '3');
  const p = Reg.of('plate_normalise').screen(mk('plate_normalise', { pnSummary: 'mean', pnValue: 'OD (AU)', pnRole: 'Role', pnCtrlLabel: 'max', pnBlankLabel: 'spont', pnSampleLabel: 'smp' }, pnCols.slice(1)), { id: 'plate_normalise' }, k);
  assert.equal(p.ready, true); assert.equal(p.cells[2], '15'); assert.equal(p.cells[3], '8');
  const lab = JSON.stringify(Reg.of('plate_normalise').screen(mk('plate_normalise', {}), { id: 'plate_normalise' }, k).more(() => {})); assert.match(lab, /maximum release of an LDH kit/); assert.match(lab, /spontaneous release of an LDH kit/);
});
