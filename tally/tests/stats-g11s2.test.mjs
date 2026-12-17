// Job stats-g11-s2 (11 Dec 2026): result screens for rows 11.2 (plate_quality), 11.3 (b_score), 11.7 (qpcr_efficiency) and 11.8 (qpcr_normalise) of docs/STATS-LIST.md, node part: the hand-over and the
// engine adapter's run of each test held against the engine called directly on the same input (the engine's own tests, engine/results/test/sb1.test.mjs, sb8.test.mjs, qpcr.test.mjs and qpcr-634p.test.mjs,
// hold the numbers against NumPy, SciPy and R); every choice (plate size, which wells are controls, the scale, the form of the amount, the genes, the calibrator, the efficiencies) is the user's, never
// defaulted; rows come from named columns or typed text (both at once refuse); a typed decimal comma, a well outside the plate, a repeated well, fewer than 3 controls of a kind, too many empty wells, a
// sample with no Cq for a needed gene and an efficiency typed as a fraction are refused in words; rows with a missing value are left out and counted; the "You chose" page decides from the hand-over's own rows;
// the list, the chooser, the lessons, the refusal words and the picks whitelist are wired. Decisions: docs/jobs/g11-s2/DECISIONS.md.
// Run from tally/: node --test tests/stats-g11s2.test.mjs (written in phase 1 and not yet run). MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { load } from '../engine/results/index.mjs';
const require = createRequire(import.meta.url);
const H = require('../source/web/handover.js');
const Reg = require('../source/web/families/registry.js');
require('../source/web/families/assays.js');
const E = require('../source/web/engine-adapter.js');
const L = require('../source/web/test-list.js');
const C = require('../source/web/test-chooser.js');
const A = await load();
const tr = (s, v) => String(s).replace(/\{(\w+)\}/g, (m, k) => (v && k in v ? String(v[k]) : m));
const plain = v => JSON.parse(JSON.stringify(v));
const LONG = { layout: 'long', differs: 'given', together: false };
const IDS = ['plate_quality', 'b_score', 'qpcr_efficiency', 'qpcr_normalise'];
const EM = String.fromCharCode(0x2014);
const sheet = (id, cols, picks) => ({ id, cols, roles: cols.map(() => ({ role: 'none' })), sheet: Object.assign({}, LONG), picks });
const build = (s, chosen = {}) => H.build({ cols: s.cols, labels: { cols: s.roles, sheet: s.sheet }, chosen: Object.assign({ id: s.id, factors: 'one', k: 0 }, s.picks || {}, chosen), options: s.options || {}, engine: A });
const run = async b => { assert.equal(b.ok, true, b.reason + ' ' + JSON.stringify(b.detail || '')); const r = await E.run(A, b); assert.equal(r.ok, true, r.reason); assert.equal(r.primary.result.ok, true, r.primary.result.reason); return plain(r); };
const said = (b, re) => { assert.equal(b.ok, false, 'refused'); const w = E.stopWords(b, tr, { one: 'well', many: 'wells' }); assert.ok(/^(No test was run|Row \d+|")/.test(w) && !/_[a-z]|undefined/.test(w) && !w.includes(EM), w); assert.match(w, re); };
const typed = (id, picks) => sheet(id, [{ name: 'A', cells: [] }], picks);
const lcg = seed => { let s = seed >>> 0; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; };

/* ---- a 96-well plate: positive controls in column 1, negative controls in column 12, samples between ---- */
const letter = r => String.fromCharCode(64 + r);
function plate96(seed = 7) {
  const rnd = lcg(seed), well = [], value = [], role = [], grid = [];
  for (let r = 1; r <= 8; r++) { const line = []; for (let c = 1; c <= 12; c++) { const k = c === 1 ? 'pos' : c === 12 ? 'neg' : 'smp', v = Number(((k === 'pos' ? 100 : k === 'neg' ? 10 : 50) + (r - 4.5) * 0.8 + (c - 6) * 0.3 + (rnd() - 0.5) * 6).toFixed(2)); well.push(letter(r) + c); value.push(String(v)); role.push(k); line.push(String(v)); } grid.push(line.join('\t')); }
  return { well, value, role, grid: grid.join('\n') };
}
const PL = plate96();
const plCols = (o = {}) => [{ name: 'Well', cells: o.well || PL.well }, { name: 'Value (RFU)', cells: o.value || PL.value }, { name: 'Role', cells: o.role || PL.role }];
const PQ = { plWell: 'Well', plValue: 'Value (RFU)', plRole: 'Role', plPosLabel: 'pos', plNegLabel: 'neg', plSampleLabel: 'smp', plSize: '96' };
const BS = { plWell: 'Well', plValue: 'Value (RFU)', plRole: 'Role', plPosLabel: 'pos', plNegLabel: 'neg', plSampleLabel: 'smp', bsScale: 'mad' };
const GRID = { plGrid: PL.grid, plPosWells: 'A1:H1', plNegWells: 'A12:H12', plRest: 'sample' };

test('registry: the four tests are one listOnly family, each its engine id, on the list with three lines each, and the chooser knows them', () => {
  for (const id of IDS) {
    assert.equal(Reg.of(id).id, 'assays', id); assert.equal(Reg.of(id).listOnly, true, id + ': never set against Tally\'s choice');
    assert.equal(typeof A[id], 'function', id + ' is an engine id'); assert.ok(L.ORDER.includes(id), id + ' on the list'); assert.equal(L.WORDS[id].length, 3, id + ' has its three lines'); assert.ok(C.BUILT.has(id), id + ' in the chooser');
    assert.doesNotMatch(id, /-/, 'no hyphen, so the picks check needs no change');
  }
  assert.deepEqual(L.GROUPS.find(g => g[0] === 'plates and qPCR')[1], IDS);
});

test('11.2 plate_quality: a list and a typed grid give the same input; the run equals the engine; the size and the roles are the user\'s; the controls are never guessed from position', async () => {
  const b = build(sheet('plate_quality', plCols(), PQ)), r = await run(b);
  assert.deepEqual(r.primary.result, plain(A.plate_quality(b.input, b.options))); assert.deepEqual(b.options, { rows: 8, columns: 12 }); assert.equal(b.unit.n, 96); assert.equal(b.unit.design.positive, 8); assert.equal(b.unit.design.negative, 8); assert.equal(b.unit.design.sample, 80);
  assert.ok(r.primary.result.zPrime > 0.5 && r.primary.result.zPrime < 1, 'a clean plate');
  const t = build(typed('plate_quality', GRID)); assert.equal(t.ok, true, JSON.stringify(t.detail)); assert.deepEqual(t.input, b.input, 'a grid equals the list'); assert.equal(t.unit.design.typed, true);
  const blankMap = build(sheet('plate_quality', plCols({ role: PL.role.map((k, i) => (i === 5 ? 'blank' : k)) }), Object.assign({}, PQ, { plBlankLabel: 'blank' }))); assert.equal(blankMap.ok, true); assert.equal(blankMap.unit.design.blank, 1); assert.equal(blankMap.input.wells.length, 95, 'a blank well is not used');
  const na = build(sheet('plate_quality', plCols({ value: PL.value.map((v, i) => (i === 20 ? 'NA' : v)) }), PQ)); assert.equal(na.ok, true); assert.equal(na.unit.leftMissing, 1); assert.equal(na.unit.n, 95);
  said(build(sheet('plate_quality', plCols(), Object.assign({}, PQ, { plSize: undefined }))), /size of the plate/);
  said(build(sheet('plate_quality', plCols(), Object.assign({}, PQ, { plSampleLabel: undefined }))), /role "smp", which has no meaning chosen/);
  said(build(sheet('plate_quality', plCols(), Object.assign({}, PQ, { plRole: undefined }))), /which wells are positive controls/);
  said(build(sheet('plate_quality', plCols(), Object.assign({}, PQ, { plNegLabel: undefined }))), /word of the role column that means a positive control/);
  said(build(sheet('plate_quality', plCols(), Object.assign({}, PQ, GRID))), /Use one or the other/);
  said(build(sheet('plate_quality', plCols(), Object.assign({}, PQ, { plPlate: 'Role' }))), /one plate at a time/);
  said(build(sheet('plate_quality', plCols({ well: PL.well.map((w, i) => (i === 3 ? 'A13' : w)) }), PQ)), /row 4 holds the well "A13", which is outside the plate size chosen/);
  said(build(sheet('plate_quality', plCols({ well: PL.well.map((w, i) => (i === 3 ? 'A1' : w)) }), PQ)), /already given for this plate/);
  said(build(sheet('plate_quality', plCols({ well: PL.well.map((w, i) => (i === 3 ? 'Z99' : w)) }), PQ)), /not a well name/);
  said(build(sheet('plate_quality', plCols({ role: PL.role.map((k, i) => (i % 12 === 0 && i < 24 ? k : k === 'pos' ? 'smp' : k)) }), PQ)), /at least 3 positive and 3 negative control wells with a value, and there are 2 positive and 8/);
  said(build(typed('plate_quality', Object.assign({}, GRID, { plRest: undefined }))), /what the wells not listed are/);
  said(build(typed('plate_quality', Object.assign({}, GRID, { plGrid: PL.grid.split('\n').map((l, i) => (i === 1 ? l.split('\t').slice(1).join('\t') : l)).join('\n') }))), /typed line 2 of the plate does not have 12 items/);
  said(build(typed('plate_quality', Object.assign({}, GRID, { plGrid: '1,5 2\n3 4' }))), /decimal comma/);
  said(build(typed('plate_quality', Object.assign({}, GRID, { plNegWells: 'A1:H1' }))), /given two roles/);
  said(build(typed('plate_quality', Object.assign({}, GRID, { plPosWells: 'A1:H13' }))), /outside the plate typed/);
  said(build(typed('plate_quality', Object.assign({}, GRID, { plGrid: PL.grid.replace('\t', '\tx') }))), /not a number/);
  const bad = build(typed('plate_quality', Object.assign({}, GRID, { plGrid: 'x'.repeat(5001) }))); assert.equal(bad.ok, false); assert.equal(bad.reason, 'g11_typed_too_long');
  const flat = await E.run(A, build(typed('plate_quality', { plGrid: '5\t5\t5\t5\n5\t5\t5\t5\n5\t5\t5\t5', plPosWells: 'A1:C1', plNegWells: 'A4:C4', plRest: 'sample' }))); assert.equal(flat.primary.result.reason, 'pl_controls_same'); assert.match(E.reasonSentence('pl_controls_same', tr, {}), /same mean/);
});

test('11.3 b_score: the run equals the engine; controls and blanks are left out of the polish and counted; the scale is chosen; empty plates and tiny plates are refused; several plates are polished apart', async () => {
  const b = build(sheet('b_score', plCols(), BS)), r = await run(b);
  assert.deepEqual(r.primary.result, plain(A.b_score(b.input, b.options))); assert.equal(b.unit.n, 80); assert.equal(b.unit.design.excluded, 16); assert.equal(r.primary.result.bScore.length, 80); assert.deepEqual(b.options, { scale: 'mad', maxIterations: 10, tolerance: 0.01 });
  const nm = build(sheet('b_score', plCols(), Object.assign({}, BS, { bsScale: 'mad_normal' }))); assert.equal(nm.options.scale, 'mad_normal');
  const none = build(sheet('b_score', plCols(), { plWell: 'Well', plValue: 'Value (RFU)', plNoControls: 'yes', bsScale: 'mad' })); assert.equal(none.ok, true); assert.equal(none.unit.n, 96, 'every well is scored when the plates have no controls');
  said(build(sheet('b_score', plCols(), { plWell: 'Well', plValue: 'Value (RFU)', bsScale: 'mad' })), /say that the plates have none/);
  said(build(sheet('b_score', plCols(), Object.assign({}, BS, { bsScale: undefined }))), /scale of the B-score/);
  const g = build(typed('b_score', { plGrid: PL.grid, plPosWells: 'A1:H1', plNegWells: 'A12:H12', plRest: 'sample', bsScale: 'mad' })); assert.equal(g.ok, true); assert.deepEqual(g.input, b.input, 'a typed grid equals the list');
  said(build(typed('b_score', { plGrid: PL.grid, bsScale: 'mad' })), /say that the plates have none/);
  const sparse = PL.value.map((v, i) => (i % 12 >= 1 && i % 12 <= 11 && i % 3 === 0 ? '' : v)); said(build(sheet('b_score', plCols({ value: sparse }), BS)), /more than 1 in 5/);
  const rows = ['A', 'B'].flatMap(r => [1, 2, 3, 4, 5, 6].map(c => r + c)); said(build(sheet('b_score', [{ name: 'Well', cells: rows }, { name: 'Value (RFU)', cells: rows.map((_, i) => String(i)) }], { plWell: 'Well', plValue: 'Value (RFU)', plNoControls: 'yes', bsScale: 'mad' })), /at least 3 rows and 3 columns/);
  const two = build(sheet('b_score', [{ name: 'Plate', cells: PL.well.map(() => 'P1').concat(PL.well.map(() => 'P2')) }, { name: 'Well', cells: PL.well.concat(PL.well) }, { name: 'Value (RFU)', cells: PL.value.concat(PL.value.map(v => String(Number(v) + 5))) }, { name: 'Role', cells: PL.role.concat(PL.role) }], Object.assign({}, BS, { plPlate: 'Plate' })));
  const r2 = await run(two); assert.equal(r2.primary.result.plates.length, 2); assert.equal(two.unit.n, 160); assert.deepEqual(r2.primary.result, plain(A.b_score(two.input, two.options)));
  said(build(sheet('b_score', [{ name: 'Plate', cells: ['P1', 'p1'].concat(PL.well.slice(2).map(() => 'P1')) }, { name: 'Well', cells: PL.well }, { name: 'Value (RFU)', cells: PL.value }, { name: 'Role', cells: PL.role }], Object.assign({}, BS, { plPlate: 'Plate' }))), /differ only in capital letters/);
});

/* ---- qPCR efficiency: a five-point dilution series, three wells each ---- */
const AMT = [1, 0.1, 0.01, 0.001, 0.0001], rq = lcg(11);
const effRows = (nd) => { const a = [], c = []; for (const q of AMT) for (let k = 0; k < 3; k++) { a.push(String(q)); c.push(String(Number((17 - 3.35 * Math.log10(q) + (rq() - 0.5) * 0.3).toFixed(2)))); } if (nd) for (let k = 0; k < 3; k++) { a.push('0.00001'); c.push('Undetermined'); } return { a, c }; };
const EF = effRows(false), EFN = { a: EF.a.concat(['0.00001', '0.00001', '0.00001']), c: EF.c.concat(['Undetermined', 'Undetermined', 'Undetermined']) };
const effCols = (r) => [{ name: 'Amount (ng)', cells: r.a }, { name: 'Cq', cells: r.c }];
const QE = { qeScale: 'amount', qeQty: 'Amount (ng)', qeCq: 'Cq' };
test('11.7 qpcr_efficiency: each dilution is one point at the mean Cq of its wells; the run equals the engine; a well with no Cq is left out, counted and never 0; dilution factors, a Cq of 0 and fewer than 3 amounts are refused in words', async () => {
  const b = build(sheet('qpcr_efficiency', effCols(EF), QE)), r = await run(b), q = r.primary.result;
  assert.deepEqual(q, plain(A.qpcr_efficiency(b.input, b.options))); assert.equal(b.unit.n, 5, 'five dilutions'); assert.equal(b.unit.design.wells, 15); assert.equal(q.n, 5, 'the engine\'s n is the dilutions'); assert.ok(q.percent > 90 && q.percent < 110, 'about 99%');
  const lg = build(sheet('qpcr_efficiency', [{ name: 'Log10 amount', cells: EF.a.map(v => String(Math.log10(Number(v)))) }, { name: 'Cq', cells: EF.c }], { qeScale: 'log10', qeQty: 'Log10 amount', qeCq: 'Cq' })), rl = await run(lg); assert.ok(Math.abs(rl.primary.result.percent - q.percent) < 1e-6, 'the same line on the log scale');
  const t = build(typed('qpcr_efficiency', { qeScale: 'amount', qeTyped: EF.a.map((v, i) => v + ', ' + EF.c[i]).join('\n') })); assert.deepEqual(t.input, b.input);
  const nd = build(sheet('qpcr_efficiency', effCols(EFN), QE)); assert.equal(nd.ok, true); assert.equal(nd.unit.design.nd, 3); assert.equal(nd.unit.design.dropped, 1); assert.equal(nd.unit.design.ndLowest, 0.00001); assert.deepEqual(nd.input, b.input, 'a well with no Cq is not a point');
  const blank = build(sheet('qpcr_efficiency', effCols({ a: EF.a, c: EF.c.map((v, i) => (i === 4 ? '' : v)) }), QE)); assert.equal(blank.ok, true); assert.equal(blank.unit.leftMissing, 1);
  said(build(sheet('qpcr_efficiency', effCols(EF), Object.assign({}, QE, { qeScale: undefined }))), /amount of template or its log10/);
  said(build(sheet('qpcr_efficiency', effCols({ a: EF.a, c: EF.c.map((v, i) => (i === 0 ? '0' : v)) }), QE)), /row 1 holds the Cq "0"/);
  said(build(sheet('qpcr_efficiency', effCols({ a: EF.a.map((v, i) => (i === 0 ? '0' : v)), c: EF.c }), QE)), /amount must be above zero|An amount of template must be above zero/);
  said(build(sheet('qpcr_efficiency', effCols({ a: EF.a.slice(0, 6), c: EF.c.slice(0, 6) }), QE)), /3 different amounts at least, and there are 2/);
  said(build(typed('qpcr_efficiency', { qeScale: 'amount', qeTyped: '1, 17,1\n0.1, 20.4\n0.01, 23.8' })), /decimal comma/);
  said(build(sheet('qpcr_efficiency', effCols(EF), Object.assign({}, QE, { qeTyped: '1, 17' }))), /Use one or the other/);
  const up = await E.run(A, build(sheet('qpcr_efficiency', [{ name: 'Dilution', cells: ['10', '100', '1000'] }, { name: 'Cq', cells: ['17', '20', '24'] }], { qeScale: 'amount', qeQty: 'Dilution', qeCq: 'Cq' })));
  assert.equal(up.primary.result.reason, 'qe_slope_not_negative'); assert.match(E.reasonSentence('qe_slope_not_negative', tr, {}), /dilution factors/);
});

/* ---- qPCR normalisation: four control and four treated samples, two genes, two wells of each ---- */
const rn = lcg(23);
function normRows(o = {}) {
  const S = [], G = [], N = [], C2 = [];
  for (const [grp, ids, shift] of [['control', ['C1', 'C2', 'C3', 'C4'], 0], ['treated', ['T1', 'T2', 'T3', 'T4'], -1.5]].concat(o.three ? [['mid', ['M1', 'M2', 'M3', 'M4'], -0.7]] : [])) for (const s of ids) for (const [gene, base] of [['GENE', 24 + shift], ['REF', 18]]) for (let k = 0; k < 2; k++) { S.push(s); G.push(grp); N.push(gene); C2.push(String(Number((base + (rn() - 0.5) * 0.4).toFixed(2)))); }
  return { S, G, N, C: C2 };
}
const NR = normRows();
const nCols = (r = NR) => [{ name: 'Sample', cells: r.S }, { name: 'Group', cells: r.G }, { name: 'Gene', cells: r.N }, { name: 'Cq', cells: r.C }];
const QN = { qnSample: 'Sample', qnGroup: 'Group', qnGene: 'Gene', qnCq: 'Cq', qnTarget: 'GENE', qnRef1: 'REF', qnControl: 'control', qnEff: 'assumed' };
test('11.8 qpcr_normalise: the run equals the engine; biological samples are n and the wells are averaged first; the calibrator, genes and efficiencies are the user\'s; non-detects are counted and a sample with none for a needed gene is refused', async () => {
  const b = build(sheet('qpcr_normalise', nCols(), QN)), r = await run(b), q = r.primary.result;
  assert.deepEqual(q, plain(A.qpcr_normalise(b.input, b.options))); assert.equal(b.unit.n, 8, 'eight biological samples'); assert.equal(b.unit.rows, 32); assert.deepEqual(b.unit.design.groups, [{ name: 'control', n: 4 }, { name: 'treated', n: 4 }]);
  assert.equal(q.comparison.ok, true); assert.ok(q.comparison.foldChange > 2 && q.comparison.foldChange < 4, 'about 2.8 times'); assert.equal(q.comparison.level, 0.95); assert.equal(q.n.samples, 8);
  const t = build(typed('qpcr_normalise', { qnTyped: NR.S.map((s, i) => [s, NR.G[i], NR.N[i], NR.C[i]].join(', ')).join('\n').split('\n').slice(0, 200).join('\n'), qnTarget: 'GENE', qnRef1: 'REF', qnControl: 'control', qnEff: 'assumed' })); assert.equal(t.ok, true, JSON.stringify(t.detail)); assert.deepEqual(t.input, b.input);
  const ef = build(sheet('qpcr_normalise', nCols(), Object.assign({}, QN, { qnEff: 'typed', qnEffTyped: 'GENE, 98\nREF, 100' }))); assert.equal(ef.ok, true); assert.ok(Math.abs(ef.input.efficiencies.GENE - 1.98) < 1e-12 && ef.input.efficiencies.REF === 2); await run(ef);
  const nd = normRows(); nd.C[0] = 'Undetermined'; const ndb = build(sheet('qpcr_normalise', nCols(nd), QN)); assert.equal(ndb.ok, true); assert.equal(ndb.unit.design.nd, 1); assert.equal(ndb.input.wells[0].cq, null);
  const all = normRows(); all.C[0] = 'Undetermined'; all.C[1] = 'Undetermined'; said(build(sheet('qpcr_normalise', nCols(all), QN)), /sample "C1" has no Cq for the gene "GENE"/);
  const three = await run(build(sheet('qpcr_normalise', nCols(normRows({ three: true })), QN))); assert.ok(Array.isArray(three.primary.result.comparison.pairs) && three.primary.result.comparison.pairs.length === 2, 'each group against the calibrator');
  const one = await run(build(sheet('qpcr_normalise', nCols({ S: NR.S.slice(0, 16), G: NR.G.slice(0, 16), N: NR.N.slice(0, 16), C: NR.C.slice(0, 16) }), QN))); assert.equal(one.primary.result.comparison.ok, false);
  for (const [k, re] of [['qnTarget', /gene to be compared/], ['qnRef1', /at least one reference gene/], ['qnControl', /calibrator/], ['qnEff', /taken as 100% or typed/], ['qnCq', /choose the columns of the sample, the group, the gene and the Cq/]]) said(build(sheet('qpcr_normalise', nCols(), Object.assign({}, QN, { [k]: undefined }))), re);
  said(build(sheet('qpcr_normalise', nCols(), Object.assign({}, QN, { qnRef1: 'GENE' }))), /also a reference gene|chosen as the gene to be compared and as a reference/);
  said(build(sheet('qpcr_normalise', nCols(), Object.assign({}, QN, { qnControl: 'nothing' }))), /does not appear in the group column/);
  said(build(sheet('qpcr_normalise', nCols(), Object.assign({}, QN, { qnRef1: 'Other' }))), /does not appear in the gene column/);
  said(build(sheet('qpcr_normalise', nCols(), Object.assign({}, QN, { qnEff: 'typed', qnEffTyped: 'GENE, 0.98\nREF, 100' }))), /between 50 and 200/);
  said(build(sheet('qpcr_normalise', nCols(), Object.assign({}, QN, { qnEff: 'typed', qnEffTyped: 'GENE, 98' }))), /efficiency is needed for "REF"/);
  const cl = normRows(); cl.N[2] = 'Gene'; said(build(sheet('qpcr_normalise', nCols(cl), QN)), /differ only in capital letters/);
  const two = normRows(); two.G[0] = 'treated'; said(build(sheet('qpcr_normalise', nCols(two), QN)), /sample "C1" is in two groups/);
  said(build(sheet('qpcr_normalise', nCols(), Object.assign({}, QN, { qnTyped: 'S1, a, GENE, 24' }))), /Use one or the other/);
  said(build(typed('qpcr_normalise', { qnTarget: 'GENE', qnRef1: 'REF', qnControl: 'control', qnEff: 'assumed', qnTyped: 'S1, a, GENE, 24,1' })), /decimal comma/);
});

test('the screen decides from the hand-over: a missing pick says why in words, the run is allowed only with a ready verdict, and n is the hand-over\'s own', () => {
  const kit = { tr, trn: (n, a, b) => (n === 1 ? tr(a, { n }) : tr(b, { n })), el: (t, a, ...c) => ({ t, a, c }), PL: () => ({ subj: () => ({ one: 'well', many: 'wells' }) }), root: { TallyHandover: H, TallyEngineAdapter: E } };
  const F = Reg.of('qpcr_efficiency'), mk = (id, picks, cols) => ({ test: id, picks, columns: [], levels: { roles: [], genes: [], groups: [] }, rows: [], sheet: { cols: cols || [{ name: 'A', cells: [] }], labels: { cols: (cols || [{}]).map(() => ({ role: 'none' })), sheet: LONG } } });
  const p0 = { qeQty: '', qeCq: '', qeTyped: '', qeScale: '' }, s0 = F.screen(mk('qpcr_efficiency', p0), { id: 'qpcr_efficiency' }, kit);
  assert.equal(s0.ready, false); assert.ok(s0.checks.some(c => c[0] === false && /amount of template or its log10/.test(c[1])), 'says what to choose');
  const p1 = { qeQty: '', qeCq: '', qeScale: 'amount', qeTyped: '1, 17.1\n1, 17.2\n0.1, 20.4\n0.01, 23.8' }, s1 = F.screen(mk('qpcr_efficiency', p1), { id: 'qpcr_efficiency' }, kit);
  assert.equal(s1.ready, true); assert.equal(s1.cells[2], '3', 'n is the hand-over\'s: three dilutions'); assert.equal(s1.cells[3], '4', 'four wells'); assert.ok(s1.checks.every(c => c[0] === true && typeof c[2] === 'string'), 'each check row has an id for aria');
  assert.doesNotThrow(() => s1.more(() => {}), 'the form builds');
  for (const id of ['plate_quality', 'b_score', 'qpcr_normalise']) { const s = Reg.of(id).screen(mk(id, {}), { id }, kit); assert.equal(s.ready, false, id); assert.doesNotThrow(() => s.more(() => {}), id + ': the form builds'); }
});

test('the wording and the wiring: lessons, refusal words, the fits and the picks whitelist', () => {
  const les = JSON.parse(readFileSync(new URL('../source/web/lessons.json', import.meta.url), 'utf8'));
  for (const id of IDS) { const t = les.tests[id]; assert.ok(t && t.name && t.answers && t.formal && t.plain && t.methods, id); for (const a of t.assumptions) assert.ok(les.assumptions[a], id + ' assumption ' + a); assert.ok(!JSON.stringify(t).includes(EM), id + ': no em dash'); }
  for (const id of IDS) for (const line of L.WORDS[id]) { assert.doesNotMatch(line, /\bblock\b|mice|mouse|animal|subject/i, id); assert.ok(!line.includes(EM), id); }
  const codes = ['g11b_decimal_comma', 'pl_grid_empty', 'pl_grid_big', 'pl_grid_shape', 'pl_grid_item', 'pl_rows_missing', 'pl_well_column_missing', 'pl_value_column_missing', 'pl_one_plate', 'pl_role_column_missing', 'pl_size_missing', 'pl_role_label_twice', 'pl_control_labels_missing', 'pl_sample_label_missing', 'pl_well_form', 'pl_role_unknown', 'pl_well_outside', 'pl_well_repeated', 'pl_range_form', 'pl_range_outside', 'pl_role_twice', 'pl_rest_missing', 'pl_controls_few', 'pl_controls_same', 'pl_layout', 'bs_scale_missing', 'bs_controls_missing', 'bs_plate_small', 'bs_too_empty', 'bs_no_spread', 'bs_layout',
    'qe_scale_missing', 'qe_qty_column_missing', 'qe_cq_column_missing', 'qe_rows_missing', 'qe_amount_not_positive', 'qe_cq_range', 'qe_dilutions_few', 'qe_slope_not_negative', 'qe_quantity_constant', 'qe_layout',
    'qn_target_missing', 'qn_refs_missing', 'qn_control_missing', 'qn_eff_missing', 'qn_reference_twice', 'qn_target_is_reference', 'qn_columns_missing', 'qn_rows_missing', 'qn_eff_rows_missing', 'qn_eff_range', 'qn_eff_twice', 'qn_eff_missing_gene', 'qn_gene_not_present', 'qn_control_not_present', 'qn_too_many_groups', 'qn_sample_two_groups', 'qn_sample_gene_missing', 'qn_layout'];
  for (const code of codes) { const w = E.reasonSentence(code, tr, {}); assert.ok(/^No test was run/.test(w) && !w.includes(EM) && !/_[a-z]/.test(w), code + ': ' + w); }
  assert.equal(Reg.of('plate_quality').fits('plate_quality', { wells: [] }), null); assert.equal(Reg.of('b_score').fits('b_score', {}), 'test_not_in_adapter'); assert.equal(Reg.of('qpcr_efficiency').fits('qpcr_efficiency', { cq: [] }), null); assert.equal(Reg.of('qpcr_normalise').fits('qpcr_normalise', { wells: [] }), null);
  const src = readFileSync(new URL('../source/web/project.js', import.meta.url), 'utf8'), from = src.indexOf('  const PICK_BAD'), to = src.indexOf('  function cleanFigures');
  const clean = vm.runInNewContext(`const isRec = v => v !== null && typeof v === 'object' && !Array.isArray(v);\n${src.slice(from, to)}\ncleanPicks`);
  const good = { plate_quality: { plWell: 'Well', plSize: '96', plRest: 'sample', plGrid: '1\t2', plPosWells: 'A1:H1' }, qpcr_normalise: { qnTarget: 'GENE', qnRef1: 'REF', qnEff: 'typed', qnEffTyped: 'GENE, 98', qnControl: 'control' } };
  assert.deepEqual(plain(clean(good)), good);
  assert.deepEqual(plain(clean({ b_score: { bsScale: 'mad', extra: 1 } })), { b_score: { bsScale: 'mad' } });
  for (const bad of [{ plSize: '97' }, { plRest: 'all' }, { plNoControls: 'no' }, { bsScale: 'sd' }, { qeScale: 'ln' }, { qnEff: 'measured' }, { plGrid: 'x'.repeat(5001) }, { plGrid: '   ' }, { qnTarget: 'x'.repeat(201) }, { qnEffTyped: 5 }]) assert.equal(clean({ plate_quality: bad }), null, JSON.stringify(bad).slice(0, 60));
});

/* ---- phase 2 fixes (11 Dec 2026): the Result words through the Report writer's own hook ---- */
const doc = Reg.of('plate_quality').reportDoc;
const paras = async (id, b) => { const r = await run(b), kit = { tr, R: () => ({ primary: { result: r.primary.result, test: id }, unit: b.unit }), bound: s => s, rich: (a, v) => a.replace('{t}', v.t) }, c = { test: id, measures: [{ key: 'm0' }] }; const x = Reg.of(id).reportDoc.results(c, kit); return { paragraphs: x.paragraphs, tables: x.tables, text: x.paragraphs.join(' ') }; };
const gridOf = (pos, neg, rnd) => { const rows = []; for (let r = 1; r <= 8; r++) { const l = []; for (let c = 1; c <= 12; c++) l.push(String(Number(((c === 1 ? pos : c === 12 ? neg : (pos + neg) / 2) + (rnd() - 0.5) * 2).toFixed(2)))); rows.push(l.join('\t')); } return rows.join('\n'); };
const GR = { plPosWells: 'A1:H1', plNegWells: 'A12:H12', plRest: 'sample' };
test('11.2 signal to background is the higher control mean over the lower, for an activation and an inhibition assay; a lower mean of 0 or below gives no number, in words', async () => {
  for (const [pos, neg] of [[100, 10], [100, 1000]]) {
    const b = build(typed('plate_quality', Object.assign({ plGrid: gridOf(pos, neg, lcg(3)) }, GR))), p = await paras('plate_quality', b), r = await run(b), m = [r.primary.result.positive.mean, r.primary.result.negative.mean], want = Math.max(...m) / Math.min(...m);
    const got = /\(higher control mean over the lower\) is ([\d.,]+)/.exec(p.text); assert.ok(got, p.text); assert.ok(Math.abs(Number(got[1].replace(/,/g, '')) - want) <= 0.006 * want, pos + '/' + neg + ': ' + got[1] + ' vs ' + want);
  }
  const z = await paras('plate_quality', build(typed('plate_quality', Object.assign({ plGrid: gridOf(100, 0, lcg(5)).split('\n').map(l => l.split('\t').slice(0, 11).concat('0').join('\t')).join('\n') }, GR)))); assert.match(z.text, /signal to background ratio cannot be worked out because the lower control mean is 0 or below/);
});
test('11.2 the empty-well line counts a sample well with no value even when blank wells have values; the drift percentage is not given for a control mean near 0', async () => {
  const g = gridOf(100, 10, lcg(9)).split('\n').map(l => l.split('\t')); g[3][5] = 'NA'; for (const r of [0, 1, 2]) g[r][5] = '55';
  const b = build(typed('plate_quality', Object.assign({ plGrid: g.map(l => l.join('\t')).join('\n'), plBlankWells: 'A6:C6' }, GR)));
  assert.equal(b.ok, true, JSON.stringify(b.detail)); assert.equal(b.unit.design.blank, 3); assert.equal(b.unit.design.empty, 1); const p = await paras('plate_quality', b); assert.match(p.text, /1 well with no value was left out/); assert.match(p.text, /3 blank wells were left out/);
  const near = await paras('plate_quality', build(typed('plate_quality', Object.assign({ plGrid: gridOf(100, 0.1, lcg(4)).replace(/-/g, '') }, GR)))); assert.ok(near.tables[1].rows[1].includes('not given'), JSON.stringify(near.tables[1].rows));
});
test('11.7 11.8 labels and cautions: R2 of the dilution means; a typed efficiency above 110%; Holm and Bonferroni may disagree', async () => {
  const e = await paras('qpcr_efficiency', build(sheet('qpcr_efficiency', effCols(EF), QE))); assert.ok(e.tables[0].columns.some(h => /R² \(means\)/.test(h)), JSON.stringify(e.tables[0].columns)); assert.match(e.text, /R² of the dilution means/); assert.match(e.text, /every well, which is stricter/);
  const n = await paras('qpcr_normalise', build(sheet('qpcr_normalise', nCols(), Object.assign({}, QN, { qnEff: 'typed', qnEffTyped: 'GENE, 120\nREF, 100' })))); assert.match(n.text, /above 110%/);
  const three = await paras('qpcr_normalise', build(sheet('qpcr_normalise', nCols(normRows({ three: true })), QN))); assert.match(three.text, /Holm-adjusted P and the adjusted intervals can disagree/);
});
test('11.3 at most 50 plates, so the table shows every plate', () => {
  const w = [], v = [], pl = []; for (let p = 0; p < 51; p++) for (let i = 0; i < 9; i++) { w.push(letter(1 + Math.floor(i / 3)) + (1 + i % 3)); v.push(String(i + p)); pl.push('P' + p); }
  said(build(sheet('b_score', [{ name: 'Plate', cells: pl }, { name: 'Well', cells: w }, { name: 'V', cells: v }], { plWell: 'Well', plValue: 'V', plPlate: 'Plate', plNoControls: 'yes', bsScale: 'mad' })), /more than 50 rows/);
});

/* ---- round 2 (UI review): the plate map text meets 4.5:1 on every ramp step; the edge sentence; the Zhang band at 0.5 ---- */
test('11.2 11.3 every step of the plate map ramp has a text colour that reaches 4.5:1', () => {
  const F = Reg.of('plate_quality'); let min = 99;
  for (let i = 0; i <= 1000; i++) { const fill = F.ramp(i / 1000), ink = F.inkOn(fill), c = F.contrast(fill, ink === '#000' ? 'rgb(0,0,0)' : 'rgb(255,255,255)'); min = Math.min(min, c); assert.ok(c >= 4.5, fill + ' with ' + ink + ' is ' + c.toFixed(2)); }
  console.log('# smallest text contrast on the plate map ramp: ' + min.toFixed(2));
});
test('11.2 the edge sentence says "about the same" at a ratio of 1 and gives two decimals otherwise; Z\' of exactly 0.5 is excellent', async () => {
  const b = build(typed('plate_quality', Object.assign({ plGrid: gridOf(100, 10, lcg(3)) }, GR))), p = await paras('plate_quality', b);
  assert.doesNotMatch(p.text, /averaged 1 times/); assert.match(p.text, /averaged \d\.\d\d times those inside/);
  assert.match(p.text, /a Z′ of 0.5 or above marks an excellent assay/);
});
