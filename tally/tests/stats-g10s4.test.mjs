// Job stats-g10-s4 (13 Dec 2026): result screens for rows 10.15 (benchmark_dose), 10.16 (parallelline, sloperatio) and 10.19 (drug_synergy) of docs/STATS-LIST.md, node part:
// the hand-over and the engine adapter's run of each test held against the engine called directly on the same input (the engine's own tests hold the numbers against NumPy and SciPy, and
// docs/jobs/g10-s4/compare.mjs against the independent reference); every choice is the user's, never defaulted; rows come from named columns or typed text (both at once refuse); refusals are in words;
// each figure draws the values of its table (the BMD and its limits, the assay lines, the synergy scores); the words follow the house rules; the wiring is complete.
// Run from tally/: node --test tests/stats-g10s4.test.mjs. MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { load } from '../engine/results/index.mjs';
const require = createRequire(import.meta.url);
const H = require('../source/web/handover.js');
const Reg = require('../source/web/families/registry.js');
require('../source/web/families/bioassay.js');
const E = require('../source/web/engine-adapter.js');
const L = require('../source/web/test-list.js');
const C = require('../source/web/test-chooser.js');
const A = await load();
const tr = (s, v) => String(s).replace(/\{(\w+)\}/g, (m, k) => (v && k in v ? String(v[k]) : m));
const plain = v => JSON.parse(JSON.stringify(v));
const LONG = { layout: 'long', differs: 'given', together: false };
const IDS = ['benchmark_dose', 'parallelline', 'sloperatio', 'drug_synergy'];
const EM = String.fromCharCode(0x2014), EN = String.fromCharCode(0x2013);
const D = JSON.parse(readFileSync(new URL('../docs/jobs/g10-s4/datasets.json', import.meta.url), 'utf8'));
const build = (cols, chosen, options = {}) => H.build({ cols, labels: { cols: cols.map(() => ({ role: 'none' })), sheet: LONG }, chosen: Object.assign({ factors: 'one', k: 0 }, chosen), options, engine: A });
const run = async b => { assert.equal(b.ok, true, b.reason + ' ' + JSON.stringify(b.detail || '')); const r = await E.run(A, b); assert.equal(r.ok, true, r.reason); assert.equal(r.primary.result.ok, true, r.primary.result.reason); return plain(r); };
const said = (b, re) => { assert.equal(b.ok, false, 'refused'); const w = E.stopWords(b, tr, { one: 'row', many: 'rows' }); assert.ok(/^(No test was run|Row \d+|")/.test(w) && !/_[a-z]|undefined/.test(w) && !w.includes(EM) && !w.includes(EN), w); assert.match(w, re); };
const col = (name, cells) => ({ name, cells: cells.map(String) });
/* ---- datasets as sheets ---- */
const QA = D.benchmark_dose.quantal_a.groups, bdQ = [col('Dose (mg/kg)', QA.map(g => g.dose)), col('Animals', QA.map(g => g.n)), col('Affected', QA.map(g => g.affected))];
const BDQ = { id: 'benchmark_dose', bdKind: 'quantal', bdBmr: '0.1', bdDose: 'Dose (mg/kg)', bdN: 'Animals', bdAffected: 'Affected' };
const CO = D.benchmark_dose.continuous, bdC = [col('Dose (mg/kg)', CO.dose), col('Weight (g)', CO.response)];
const BDC = { id: 'benchmark_dose', bdKind: 'continuous', bdBmr: '5%', bdDose: 'Dose (mg/kg)', bdResponse: 'Weight (g)' };
const asy = d => [col('Prep', d.prep), col('Dose (ng)', d.dose), col('Response (AU)', d.response)];
const AP = { id: 'parallelline', alPrep: 'Prep', alDose: 'Dose (ng)', alResponse: 'Response (AU)', alStandard: 'S' };
const SY = D.drug_synergy.grid_syn, synCols = r => [col('Drug A (uM)', r.map(x => x.doseA)), col('Drug B (nM)', r.map(x => x.doseB)), col('Inhibition (%)', r.map(x => x.response))];
const DP = { id: 'drug_synergy', dsA: 'Drug A (uM)', dsB: 'Drug B (nM)', dsResponse: 'Inhibition (%)', dsResponseIs: 'inhibition', dsNameA: 'Alpha', dsNameB: 'Beta' };

test('registry: four tests, one listOnly family, each an engine id, on the list with three lines, in the chooser', () => {
  for (const id of IDS) {
    assert.equal(Reg.of(id).id, 'bioassay', id); assert.equal(Reg.of(id).listOnly, true, id); assert.equal(typeof A[id], 'function', id + ' is an engine id');
    assert.ok(L.ORDER.includes(id), id + ' on the list'); assert.equal(L.WORDS[id].length, 3, id); assert.ok(C.BUILT.has(id), id); assert.doesNotMatch(id, /-/);
  }
  assert.match(L.WORDS.benchmark_dose[1], /not built yet/, 'the benchmark dose row says it is partly built');
});

test('10.15 benchmark_dose: the run equals the engine; the kind and the benchmark response are the user\'s; refusals in words', async () => {
  const b = build(bdQ, BDQ), r = await run(b);
  assert.deepEqual(r.primary.result, plain(A.benchmark_dose(b.input, b.options))); assert.deepEqual(b.options, { bmr: 0.1 }); assert.equal(b.unit.n, 5); assert.equal(b.unit.design.subjects, 250); assert.equal(b.unit.design.doseName, 'Dose (mg/kg)');
  const c = build(bdC, BDC), rc = await run(c); assert.deepEqual(rc.primary.result, plain(A.benchmark_dose(c.input, { bmr: 0.05 }))); assert.deepEqual(c.options, { bmr: 0.05 }, '5% is 0.05'); assert.equal(c.unit.design.subjects, 48);
  const tp = build([], { id: 'benchmark_dose', bdKind: 'quantal', bdBmr: '10%', bdTyped: QA.map(g => [g.dose, g.n, g.affected].join(', ')).join('\n') }); assert.equal(tp.ok, true); assert.deepEqual(tp.input, b.input); assert.equal(tp.unit.design.typed, true);
  said(build(bdQ, Object.assign({}, BDQ, { bdKind: undefined })), /count of subjects affected \(quantal\) or a measurement/);
  said(build(bdQ, Object.assign({}, BDQ, { bdBmr: undefined })), /type the benchmark response/); said(build(bdQ, Object.assign({}, BDQ, { bdBmr: '1.5' })), /above 0 and below 1/); said(build(bdQ, Object.assign({}, BDQ, { bdBmr: 'ten' })), /above 0 and below 1/);
  said(build(bdQ, Object.assign({}, BDQ, { bdN: undefined })), /number of subjects in each group/); said(build(bdQ, Object.assign({}, BDQ, { bdAffected: undefined })), /number of subjects affected/);
  said(build(bdQ, Object.assign({}, BDQ, { bdTyped: '1, 2, 3' })), /Use one or the other/); said(build([], { id: 'benchmark_dose', bdKind: 'quantal', bdBmr: '0.1' }), /type one line for each group/);
  said(build([col('d', [0, 1, 2]), col('n', [10, 10, 10]), col('a', [1, 11, 3])], { id: 'benchmark_dose', bdKind: 'quantal', bdBmr: '0.1', bdDose: 'd', bdN: 'n', bdAffected: 'a' }), /more subjects affected than subjects/);
  said(build([col('d', [0, -1, 2]), col('n', [10, 10, 10]), col('a', [1, 2, 3])], { id: 'benchmark_dose', bdKind: 'quantal', bdBmr: '0.1', bdDose: 'd', bdN: 'n', bdAffected: 'a' }), /dose cannot be below 0/);
  said(build([], { id: 'benchmark_dose', bdKind: 'quantal', bdBmr: '0.1', bdTyped: '0, 10, 1,5\n1, 10, 2' }), /decimal comma/);
  const na = build([col('d', [0, 1, 3, 10, 30]), col('n', [50, 50, 50, 50, 50]), col('a', [2, 'NA', 10, 25, 41])], { id: 'benchmark_dose', bdKind: 'quantal', bdBmr: '0.1', bdDose: 'd', bdN: 'n', bdAffected: 'a' }); assert.equal(na.ok, true); assert.equal(na.unit.leftMissing, 1); assert.equal(na.unit.n, 4, 'NA is left out and counted, never 0');
  const few = await E.run(A, build([], { id: 'benchmark_dose', bdKind: 'quantal', bdBmr: '0.1', bdTyped: '0, 10, 1\n5, 10, 5' })); said({ ok: false, reason: few.primary.result.reason, detail: null, rows: [] }, /at least 3 different doses/);
});

test('10.16 parallelline and sloperatio: the run equals the engine; the standard is the user\'s; refusals in words', async () => {
  const b = build(asy(D.assay.parallel_ok), AP), r = await run(b);
  assert.deepEqual(r.primary.result, plain(A.parallelline(b.input, b.options))); assert.deepEqual(b.options, { standard: 'S', level: 0.95 }); assert.equal(b.unit.n, 24); assert.deepEqual(b.unit.design.preps, ['S', 'T']);
  const t = build(asy(D.assay.parallel_ok), Object.assign({}, AP, { alStandard: 'T' }), { alpha: 0.1 }); assert.deepEqual(t.options, { standard: 'T', level: 0.9 });
  const sr = build(asy(D.assay.slope_ok), Object.assign({}, AP, { id: 'sloperatio' })), rs = await run(sr); assert.deepEqual(rs.primary.result, plain(A.sloperatio(sr.input, sr.options)));
  const tp = build([], { id: 'parallelline', alStandard: 'S', alTyped: D.assay.parallel_ok.prep.map((p, i) => [p, D.assay.parallel_ok.dose[i], D.assay.parallel_ok.response[i]].join(', ')).join('\n') }); assert.equal(tp.ok, true); assert.deepEqual(tp.input, b.input);
  said(build(asy(D.assay.parallel_ok), Object.assign({}, AP, { alStandard: undefined })), /which preparation is the standard/); said(build(asy(D.assay.parallel_ok), Object.assign({}, AP, { alPrep: undefined })), /names the preparation/);
  said(build(asy(D.assay.parallel_ok), Object.assign({}, AP, { alTyped: 'S, 1, 2' })), /Use one or the other/); said(build([], { id: 'parallelline', alStandard: 'S' }), /type one line for each reading/);
  const miss = await E.run(A, build(asy(D.assay.parallel_ok), Object.assign({}, AP, { alStandard: 'Z' }))); said({ ok: false, reason: miss.primary.result.reason, detail: null, rows: [] }, /not one of the preparations/);
  const zero = await E.run(A, build([col('p', ['S', 'S', 'S', 'S', 'T', 'T', 'T', 'T']), col('d', [0, 1, 2, 2, 0, 1, 2, 2]), col('y', [1, 2, 3.1, 3, 2, 3, 4.1, 4])], { id: 'parallelline', alPrep: 'p', alDose: 'd', alResponse: 'y', alStandard: 'S' })); said({ ok: false, reason: zero.primary.result.reason, detail: null, rows: [] }, /every dose must be above 0/);
  const bad = await run(build(asy(D.assay.parallel_bad), AP)); assert.equal(bad.primary.result.valid, false); assert.equal(bad.primary.result.validity.parallelism, 'failed');
});

test('10.19 drug_synergy: the run equals the engine; inhibition or viability is the user\'s; refusals in words', async () => {
  const b = build(synCols(SY), DP), r = await run(b);
  assert.deepEqual(r.primary.result, plain(A.drug_synergy(b.input, b.options))); assert.deepEqual(b.options, { responseIs: 'inhibition' }); assert.equal(b.unit.n, 36); assert.equal(b.unit.design.nameA, 'Alpha');
  const v = build(synCols(D.drug_synergy.grid_viab), Object.assign({}, DP, { dsResponseIs: 'viability' })); assert.deepEqual((await run(v)).primary.result, plain(A.drug_synergy(v.input, { responseIs: 'viability' })));
  const tp = build([], { id: 'drug_synergy', dsResponseIs: 'inhibition', dsTyped: SY.map(x => [x.doseA, x.doseB, x.response].join(', ')).join('\n') }); assert.equal(tp.ok, true, JSON.stringify(tp.detail)); assert.deepEqual(tp.input, b.input);
  said(build(synCols(SY), Object.assign({}, DP, { dsResponseIs: undefined })), /inhibition .* or the percent viability/); said(build(synCols(SY), Object.assign({}, DP, { dsB: undefined })), /second drug/); said(build(synCols(SY), Object.assign({}, DP, { dsA: undefined })), /first drug/);
  said(build(synCols(SY), Object.assign({}, DP, { dsTyped: '0, 0, 1' })), /Use one or the other/); said(build([], { id: 'drug_synergy', dsResponseIs: 'inhibition' }), /type one line for each well/);
  said(build([col('a', [0, -1]), col('b', [0, 1]), col('y', [1, 2])], { id: 'drug_synergy', dsResponseIs: 'inhibition', dsA: 'a', dsB: 'b', dsResponse: 'y' }), /dose cannot be below 0/);
  const un = await E.run(A, build([], { id: 'drug_synergy', dsResponseIs: 'inhibition', dsTyped: '1, 0, 5\n2, 0, 9\n0, 1, 5\n0, 2, 9\n1, 1, 20' })); said({ ok: false, reason: un.primary.result.reason, detail: null, rows: [] }, /untreated wells/);
});

/* ---- the Result page and the Report: words, tables and the figure are the engine's numbers ---- */
const node = (t, a, ...c) => ({ t, a: a || {}, c: c.flat(Infinity).filter(x => x !== null && x !== undefined) });
const textOf = n => (typeof n === 'string' ? n : n.a.text !== undefined ? String(n.a.text) : n.c.map(textOf).join(n.t === 'td' || n.t === 'th' ? '' : ' '));
const kit = { tr, trn: (n, a, b) => (n === 1 ? tr(a, { n }) : tr(b, { n })), el: node, PL: () => ({ subj: () => ({ one: 'row', many: 'rows' }) }), kv: rows => node('dl', {}, rows.map(r => node('dt', { text: r[0] + ': ' + r[1] })), []), editLink: () => null, root: { TallyHandover: H, TallyEngineAdapter: E } };
const view = async (b, id) => { const r = await run(b), p = { result: { primary: { result: r.primary.result, test: id }, handover: { unit: b.unit } } }, v = Reg.of(id).view(p, kit), svgs = []; const walk = n => { if (typeof n === 'string') return; if (n.a.svg) svgs.push(n.a.svg); n.c.forEach(walk); }; walk(v.figure);
  const d = Reg.of(id).details(p, kit), tables = []; const wt = n => { if (typeof n === 'string') return; if (n.t === 'table') tables.push(n.c.filter(x => x.t === 'tbody').flatMap(x => x.c).map(tr0 => tr0.c.map(textOf))); n.c.forEach(wt); }; wt(v.table);
  return { r: r.primary.result, words: v.words, tables, svg: svgs[0] || '', text: v.words.join(' '), details: d, p, b }; };
const attr = (svg, name) => [...svg.matchAll(new RegExp(name + '="([^"]*)"', 'g'))].map(m => m[1]);
const num = s => Number(String(s).replace(/,/g, '').replace(/−/g, '-'));
const near = (a, b, rel, what) => assert.ok(Math.abs(a - b) <= rel * Math.max(1e-12, Math.abs(b)), what + ': ' + a + ' vs ' + b);

test('figures draw the values of the tables: the BMD and its limits, the assay lines, the synergy scores', async () => {
  for (const [b, k] of [[build(bdQ, BDQ), 'quantal'], [build(bdC, BDC), 'continuous']]) {
    const v = await view(b, 'benchmark_dose'), t = v.tables[0];
    assert.equal(Number(attr(v.svg, 'data-bmd')[0]), v.r.bmd, k); assert.equal(Number(attr(v.svg, 'data-bmdl')[0]), v.r.bmdl); assert.equal(Number(attr(v.svg, 'data-bmdu')[0]), v.r.bmdu);
    assert.equal(num(t[0][1]), Number(v.r.bmdl.toPrecision(3))); assert.equal(num(t[1][1]), Number(v.r.bmd.toPrecision(3))); assert.equal(num(t[2][1]), Number(v.r.bmdu.toPrecision(3)));
    assert.match(v.text, /The benchmark dose for/); assert.ok(v.text.includes('mg/kg'), 'the unit is in the sentence'); assert.equal(v.tables[1].length, v.r.fitted.length);
    const ys = attr(v.svg, 'data-y').map(Number); if (k === 'quantal') v.r.fitted.forEach((f, i) => near(ys[i], 100 * f.affected / f.n, 1e-9, 'plotted share ' + i)); else { assert.equal(ys.length, 48); assert.deepEqual(ys, CO.response); }
    assert.equal(v.tables[0].length, 3); const lv = Number(attr(v.svg, 'data-level')[0]), cv = Reg.of('benchmark_dose').shapes.bdCurve({ pr: v.r, g: v.b.unit.design, T: 'benchmark_dose' }); near(lv, k === 'quantal' ? 100 * cv.level : cv.level, 1e-12, 'level');
    near(k === 'quantal' ? 100 * cv.f(v.r.bmd) : cv.f(v.r.bmd), lv, 1e-6, 'the curve at the BMD is at the benchmark response');
  }
  for (const [id, d, P] of [['parallelline', D.assay.parallel_ok, AP], ['parallelline', D.assay.parallel_bad, AP], ['sloperatio', D.assay.slope_ok, Object.assign({}, AP, { id: 'sloperatio' })]]) {
    const v = await view(build(asy(d), P), id), slopes = attr(v.svg, 'data-slope').map(Number);
    if (id === 'parallelline') { assert.deepEqual(slopes, [v.r.slope.common, v.r.slope.common]); assert.equal(attr(v.svg, 'data-y').length, 24); } else assert.deepEqual(slopes, [v.r.slope.standard, v.r.slope.test]);
    assert.equal(num(v.tables[0][0][1]), Number(v.r.potency.toPrecision(3))); assert.match(v.tables[0][0][2], new RegExp(String(Number(v.r.limits[0].toPrecision(3)))));
    const vt = v.tables[1], tests = v.r.anova || v.r.tests; vt.forEach(row => assert.ok(/^(Passed|Failed)$/.test(row[4]))); assert.equal(num(vt[0][1]), Number(tests.regression.F.toPrecision(3)));
    assert.equal(vt.filter(r => r[4] === 'Failed').length, Object.values(v.r.validity).filter(x => x === 'failed').length);
    if (!v.r.valid) assert.match(v.text, /failed .*so the potency should not be relied on/); else assert.match(v.text, /passed its validity checks/);
  }
  const v = await view(build(synCols(SY), DP), 'drug_synergy'), rects = [...v.svg.matchAll(/data-method="(\w+)" data-a="([^"]*)" data-b="([^"]*)"(?: data-score="([^"]*)")?/g)];
  assert.equal(rects.length, 4 * v.r.cells.length, 'a square for each combination in each model');
  for (const [, m, a, bb, sc] of rects) { const c = v.r.cells.find(x => x.doseA === Number(a) && x.doseB === Number(bb)), want = c[m] && Number.isFinite(c[m].score) ? c[m].score : null; assert.equal(sc === undefined ? null : Number(sc), want, m + ' ' + a + ',' + bb); }
  const S = v.r.summary; ['bliss', 'hsa', 'loewe', 'zip'].forEach((m, i) => { assert.equal(num(v.tables[0][i][1]), Number(S[m].mean.toFixed(2))); assert.equal(Number(v.tables[0][i][2]), S[m].cells); });
  assert.match(v.text, /Alpha and Beta/); assert.match(v.text, /above the Bliss expectation/);
  assert.ok(v.svg.includes('Alpha (uM)') && v.svg.includes('Beta (nM)'), 'the dose units are on the axes');
  const add = await view(build(synCols(D.drug_synergy.grid_add), DP), 'drug_synergy'); assert.ok(Math.abs(add.r.summary.bliss.mean) < 1, 'an additive grid scores near 0 under Bliss');
});

test('words: no em or en dash, no sentence that starts with a bare numeral, "Oscail Institute" never "Oscail Office", units in header rows, British English', async () => {
  const views = [await view(build(bdQ, BDQ), 'benchmark_dose'), await view(build(bdC, BDC), 'benchmark_dose'), await view(build(asy(D.assay.parallel_ok), AP), 'parallelline'), await view(build(asy(D.assay.parallel_bad), AP), 'parallelline'),
    await view(build(asy(D.assay.slope_bad), Object.assign({}, AP, { id: 'sloperatio' })), 'sloperatio'), await view(build(synCols(SY), DP), 'drug_synergy')];
  for (const v of views) {
    const all = v.words.concat(v.tables.flat(2), v.details.analysed, Reg.of(v.r.analysis).reportDoc.question({ test: v.r.analysis }, kit));
    for (const w of all) { assert.ok(!String(w).includes(EM) && !String(w).includes(EN) && !/Oscail Office/.test(w), v.r.analysis + ': ' + w); }
    for (const sentence of v.words.join(' ').split(/(?<=\.)\s+/)) assert.ok(!/^\d/.test(sentence), v.r.analysis + ': starts with a numeral: ' + sentence);
    assert.ok(!/\bcolor|\bbehavior|\banalyze/.test(v.text), 'British English');
  }
  const heads = (id, v) => { const T = Reg.of(id).view(v.p, kit).table; const out = []; const w = n => { if (typeof n === 'string') return; if (n.t === 'th' && n.a.text) out.push(n.a.text); n.c.forEach(w); }; w(T); return out; };
  assert.ok(heads('benchmark_dose', views[0]).includes('Dose (mg/kg)') && heads('benchmark_dose', views[1]).includes('Mean (g)') && heads('benchmark_dose', views[1]).includes('Fitted (g)'), 'units in the header row');
  assert.ok(heads('parallelline', views[2]).includes('F') && heads('parallelline', views[2]).includes('P'));
  assert.match(views[3].text, /failed parallelism/); assert.match(views[4].text, /failed common intercept and linearity/);
  assert.match(views[0].tables[0].flat().join(' '), /BMDL/); assert.ok(views[0].details.test.map(textOf).join(' ').includes('Log-likelihood'));
  assert.match(views[1].text, /Hill model was fitted to 48 subjects/);
  const ck = Reg.of('benchmark_dose').view(views[0].p, kit); assert.match(textOf(ck.table), /averaging several models.*not available yet/);
});

test('the Report: results paragraphs, the figure caption and the checks come from the family (reportDoc)', async () => {
  for (const [id, b] of [['benchmark_dose', build(bdQ, BDQ)], ['parallelline', build(asy(D.assay.parallel_ok), AP)], ['sloperatio', build(asy(D.assay.slope_ok), Object.assign({}, AP, { id: 'sloperatio' }))], ['drug_synergy', build(synCols(SY), DP)]]) {
    const r = await run(b), k = { tr, R: () => ({ primary: { result: r.primary.result, test: id }, unit: b.unit }), bound: s => s, rich: (a, v) => a.replace('{t}', v.t), row: (a, c) => [a, c] }, c = { test: id, measures: [{ key: 'm0' }] }, d = Reg.of(id).reportDoc;
    const res = d.results(c, k); assert.ok(res.tables.length >= 1 && res.paragraphs.join(' ').length > 100, id); assert.ok(d.figure(c, k).caption.length > 40, id); assert.ok(d.checkRows(c, k).length >= 1 && d.effectRows(c, k).length >= 1, id);
    const g = d.draw({ plan: { measures: [{ key: 'm0' }] }, results: { m0: { primary: { result: r.primary.result, test: id }, unit: b.unit } } }, 160, k); assert.equal(g.ok, true, id); assert.match(g.svg, /<svg width="/);
    for (const t of [res.paragraphs.join(' '), d.figure(c, k).caption, d.usedSentence(c, k), d.missingLine(c, k), d.methodsFirst(c, k)]) for (const sentence of String(t).split(/(?<=\.)\s+/)) assert.ok(!/^\d/.test(sentence), id + ' starts with a numeral: ' + sentence);
    for (const t of [res.paragraphs.join(' '), d.figure(c, k).caption, d.methodSentence(c, k, '1.0'), d.unitSentence(c, k), d.question(c, k), d.groupsUnit(c, k), d.testRow(c, k)]) assert.ok(!t.includes(EM) && !t.includes(EN), id + ': ' + t);
  }
});

test('the wording and the wiring: lessons, refusal words, the fits and the picks whitelist', () => {
  const les = JSON.parse(readFileSync(new URL('../source/web/lessons.json', import.meta.url), 'utf8'));
  for (const id of IDS) { const t = les.tests[id]; assert.ok(t && t.name && t.answers && t.formal && t.plain && t.methods, id); for (const a of t.assumptions) assert.ok(les.assumptions[a], id + ' assumption ' + a); assert.ok(!JSON.stringify(t).includes(EM) && !JSON.stringify(t).includes(EN), id + ': no dash'); }
  for (const id of IDS) for (const line of L.WORDS[id]) { assert.ok(!line.includes(EM) && !line.includes(EN), id); assert.doesNotMatch(line, /Oscail Office/); }
  const codes = ['g10d_dose_negative', 'bd_kind_missing', 'bd_bmr_missing', 'bd_bmr_bad', 'bd_dose_missing', 'bd_n_missing', 'bd_affected_missing', 'bd_response_missing', 'bd_rows_missing', 'bd_affected_above_n', 'bd_doses_few', 'bd_no_change', 'bd_bmr_not_reached', 'bd_not_converged', 'bd_layout',
    'al_standard_missing', 'al_prep_missing', 'al_dose_missing', 'al_response_missing', 'al_rows_missing', 'al_two_preps', 'al_standard_not_in_data', 'al_dose_not_positive', 'al_doses_few', 'al_no_replicates', 'al_no_variance', 'al_slope_zero', 'al_not_fitted', 'al_layout',
    'ds_response_is_missing', 'ds_a_missing', 'ds_b_missing', 'ds_response_missing', 'ds_rows_missing', 'ds_untreated_missing', 'ds_mono_missing', 'ds_no_combinations', 'ds_too_many_doses', 'ds_layout'];
  for (const code of codes) { const w = E.reasonSentence(code, tr, {}); assert.ok(/^No test was run/.test(w) && !w.includes(EM) && !w.includes(EN) && !/_[a-z]/.test(w), code + ': ' + w); }
  assert.equal(Reg.of('benchmark_dose').fits('benchmark_dose', { groups: [] }), null); assert.equal(Reg.of('drug_synergy').fits('drug_synergy', {}), 'test_not_in_adapter'); assert.equal(Reg.of('parallelline').fits('parallelline', { prep: [] }), null);
  const src = readFileSync(new URL('../source/web/project.js', import.meta.url), 'utf8'), from = src.indexOf('  const PICK_BAD'), to = src.indexOf('  function cleanFigures');
  const clean = vm.runInNewContext(`const isRec = v => v !== null && typeof v === 'object' && !Array.isArray(v);\n${src.slice(from, to)}\ncleanPicks`);
  const good = { benchmark_dose: { bdKind: 'continuous', bdBmr: '0.05', bdDose: 'Dose', bdTyped: '0, 1' }, parallelline: { alStandard: 'S', alPrep: 'P' }, drug_synergy: { dsResponseIs: 'viability', dsNameA: 'X', dsTyped: '0, 0, 1' } };
  assert.deepEqual(plain(clean(good)), good);
  for (const bad of [{ bdKind: 'mixed' }, { dsResponseIs: 'dead' }, { bdTyped: 'x'.repeat(5001) }, { alPrep: 'x'.repeat(201) }, { bdBmr: 0.1 }]) assert.equal(clean({ benchmark_dose: bad }), null, JSON.stringify(bad).slice(0, 60));
});

test('the "You chose" page decides from the hand-over: a missing pick says why in words, the form builds, n is the hand-over\'s own', () => {
  const mk = (id, picks, cols) => ({ test: id, picks, columns: (cols || []).map(c => ({ name: c.name })), levels: { preps: ['S', 'T'] }, rows: [], sheet: { cols: cols || [{ name: 'A', cells: [] }], labels: { cols: (cols || [{}]).map(() => ({ role: 'none' })), sheet: LONG } } });
  const k = Object.assign({}, kit, { el: (t, a, ...c) => ({ t, a, c }) });
  for (const id of IDS) { const s = Reg.of(id).screen(mk(id, {}), { id }, k); assert.equal(s.ready, false, id); assert.ok(s.checks.some(c => c[0] === false), id); assert.doesNotThrow(() => s.more(() => {}), id + ': the form builds'); }
  const s = Reg.of('benchmark_dose').screen(mk('benchmark_dose', { bdKind: 'quantal', bdBmr: '0.1', bdDose: 'Dose (mg/kg)', bdN: 'Animals', bdAffected: 'Affected' }, bdQ), { id: 'benchmark_dose' }, k); assert.equal(s.ready, true); assert.equal(s.cells[3], '5');
  const a = Reg.of('parallelline').screen(mk('parallelline', { alPrep: 'Prep', alDose: 'Dose (ng)', alResponse: 'Response (AU)', alStandard: 'S' }, asy(D.assay.parallel_ok)), { id: 'parallelline' }, k); assert.equal(a.ready, true); assert.equal(a.cells[3], '24');
  const y = Reg.of('drug_synergy').screen(mk('drug_synergy', { dsA: 'Drug A (uM)', dsB: 'Drug B (nM)', dsResponse: 'Inhibition (%)', dsResponseIs: 'inhibition' }, synCols(SY)), { id: 'drug_synergy' }, k); assert.equal(y.ready, true); assert.equal(y.cells[2], '36');
});
