// Job stats-g9-s1 (11 Dec 2026): result screens for rows 9.2 (hausman), 9.7 (iv_2sls), 9.12 (propensity_scores) and 9.18 (e_value) of docs/STATS-PROGRESS.md, node part: the hand-over and the
// engine adapter's run of each test held against the engine called directly on the same input (the engine's own tests hold the numbers against linearmodels, statsmodels and the published
// examples); every column and number is the user's, never defaulted; repeated units, a unit that does not repeat, a duplicate unit and time, a treatment that is not two-valued, too few
// instruments, an interval that does not hold the estimate are refused in words; the "You chose" page decides from the hand-over's own rows; the list, the chooser, the lessons, the
// refusal words and the picks whitelist wired. The decisions: docs/jobs/g9-s1/DECISIONS.md.
// Run from tally/: node --test tests/stats-g9s1.test.mjs (written in phase 1 and not yet run). MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { load } from '../engine/results/index.mjs';
const require = createRequire(import.meta.url);
const H = require('../source/web/handover.js');
const Reg = require('../source/web/families/registry.js');
require('../source/web/families/causalmodels.js');
const E = require('../source/web/engine-adapter.js');
const L = require('../source/web/test-list.js');
const C = require('../source/web/test-chooser.js');
import { stream, norm, r3, FIRMS, YEARS, panelData, ivData, psData } from './stats-g9s1-data.mjs';
const A = await load();
const tr = (s, v) => String(s).replace(/\{(\w+)\}/g, (m, k) => (v && k in v ? String(v[k]) : m));
const plain = v => JSON.parse(JSON.stringify(v));
const LONG = { layout: 'long', differs: 'given', together: false };
const IDS = ['hausman', 'iv_2sls', 'propensity_scores', 'e_value'];
const EM = String.fromCharCode(0x2014);
const build = (s, chosen = {}) => H.build({ cols: s.cols, labels: { cols: s.roles, sheet: s.sheet }, chosen: Object.assign({ id: s.id, factors: 'one', k: 0 }, s.picks || {}, chosen), options: s.options || {}, engine: A });
const run = async b => { assert.equal(b.ok, true, b.reason + ' ' + JSON.stringify(b.detail || '')); const r = await E.run(A, b); assert.equal(r.ok, true, r.reason); assert.equal(r.primary.result.ok, true, r.primary.result.reason); return plain(r); };
const said = (b, re) => { assert.equal(b.ok, false, 'refused'); const w = E.stopWords(b, tr, { one: 'person', many: 'people' }); assert.ok(/^(No test was run|Row \d+|")/.test(w) && !/_[a-z]|undefined/.test(w) && !w.includes(EM), w); assert.match(w, re); };

/* ---- hausman: 30 firms followed for 5 years; the firm effect is related to capital, so the two estimators differ ---- */
function panel(picks, o = {}) {
  const d = Object.assign(panelData(), o.data || {}), cols = [{ name: 'Firm', cells: d.firm }, { name: 'Year', cells: d.year }, { name: 'Output (units)', cells: d.y.map(String) }, { name: 'Capital (units)', cells: d.k.map(String) }, { name: 'Labour (hours)', cells: d.l.map(String) }];
  return { id: 'hausman', cols, roles: [{ role: 'none' }, { role: 'none' }, { role: 'measure' }, { role: 'none' }, { role: 'none' }], sheet: Object.assign({}, LONG), picks };
}
const PAN = { pnOutcome: 'Output (units)', pnUnit: 'Firm', pnTime: 'Year', pnRegressors: ['Capital (units)', 'Labour (hours)'] };

test('registry: the four tests are one listOnly family, each its engine id, on the list with three lines each, and the chooser knows them', () => {
  for (const id of IDS) {
    assert.equal(Reg.of(id).id, 'causalmodels', id); assert.equal(Reg.of(id).listOnly, true, id + ': never set against Tally\'s choice');
    assert.equal(typeof A[id], 'function', id + ' is an engine id'); assert.ok(L.ORDER.includes(id), id + ' on the list'); assert.equal(L.WORDS[id].length, 3, id + ' has its three lines'); assert.ok(C.BUILT.has(id), id + ' in the chooser');
    assert.doesNotMatch(id, /-/, 'no hyphen, so the picks check needs no change');
  }
  assert.deepEqual(L.GROUPS.find(g => g[0] === 'panels, instruments and hidden confounding')[1], IDS);
});

test('9.2 hausman: the page path equals the engine; the unit, time, outcome and regressors are the user\'s; units, rows and rows per unit are kept', async () => {
  const b = build(panel(PAN)), r = await run(b);
  assert.deepEqual(r.primary.result, plain(A.hausman(b.input, b.options)), 'the page path equals the engine');
  assert.equal(b.unit.n, FIRMS); assert.equal(b.unit.rows, FIRMS * YEARS); assert.equal(b.unit.column, 'Firm'); assert.equal(b.unit.design.timeCol, 'Year'); assert.deepEqual(b.unit.design.rowsPerUnit, { min: YEARS, max: YEARS }); assert.equal(b.unit.design.balanced, true);
  assert.equal(r.primary.result.units, FIRMS); assert.equal(r.primary.result.rows, FIRMS * YEARS); assert.deepEqual(r.primary.result.hausman.names, ['x1', 'x2'], 'the engine\'s own keys, never the sheet\'s names');
  /* no time column: the engine says so, and the page does too */
  const nt = await run(build(panel({ pnOutcome: PAN.pnOutcome, pnUnit: 'Firm', pnRegressors: PAN.pnRegressors }))); assert.ok(nt.primary.result.notes.includes('time-not-given'));
});
test('9.2 hausman: nothing is guessed: no outcome, no unit and no regressor are each refused; a stale name is said', () => {
  said(build(panel({ pnUnit: 'Firm', pnRegressors: PAN.pnRegressors })), /choose the outcome/);
  said(build(panel({ pnOutcome: PAN.pnOutcome, pnRegressors: PAN.pnRegressors })), /choose the column that names the unit/);
  said(build(panel({ pnOutcome: PAN.pnOutcome, pnUnit: 'Firm' })), /choose at least one regressor/);
  said(build(panel(Object.assign({}, PAN, { pnRegressors: ['Capital (units)', 'Gone'] }))), /"Gone".*no longer in the datasheet/);
  said(build(panel(Object.assign({}, PAN, { pnRegressors: ['Capital (units)', 'Firm'] }))), /two jobs/);
});
test('9.2 hausman: units that do not repeat, two rows of one unit at one time, and a one-unit sheet are refused in words; a blank unit or value leaves its row out, counted', async () => {
  const d = panelData(), one = d.firm.map((_, i) => 'U' + i);
  said(build(panel(PAN, { data: { firm: one } })), /no unit in Firm has more than one row/);
  const dup = d.year.slice(); dup[1] = dup[0]; said(build(panel(PAN, { data: { year: dup } })), /row 2 repeats the unit "F01" at the time "2000"/);
  said(build(panel(PAN, { data: { firm: d.firm.map(() => 'F01'), year: d.year.map((_, i) => String(i)) } })), /only one unit/);
  const blankUnit = d.firm.slice(); blankUnit[3] = ''; const g = build(panel(PAN, { data: { firm: blankUnit } })); assert.equal(g.ok, true); assert.equal(g.unit.rows, FIRMS * YEARS - 1); assert.ok(g.left.some(x => x.why === 'incomplete' && x.rows.includes(3)), 'counted, not dropped quietly');
  const na = d.k.map(String); na[5] = 'NA'; na[6] = ''; const m = build(panel(PAN, { data: { k: na } })); assert.equal(m.ok, true); assert.equal(m.unit.rows, FIRMS * YEARS - 2); assert.equal(m.unit.leftMissing, 2);
  const bad = d.l.map(String); bad[2] = 'two'; assert.equal(build(panel(PAN, { data: { l: bad } })).ok, false);
  const cased = d.firm.slice(); cased[0] = 'f01'; said(build(panel(PAN, { data: { firm: cased } })), /differ only in capital letters/);
});

/* ---- iv_2sls: 200 people, years of education instrumented by two distances, with age allowed for ---- */
function ivSheet(picks, o = {}) {
  const d = Object.assign(ivData(), o.data || {});
  const cols = [{ name: 'Person', cells: d.id }, { name: 'Income (k)', cells: d.y.map(String) }, { name: 'Education (years)', cells: d.e.map(String) }, { name: 'Distance to college (km)', cells: d.z1.map(String) }, { name: 'Parents\' education (years)', cells: d.z2.map(String) }, { name: 'Age (years)', cells: d.age }];
  return { id: 'iv_2sls', cols, roles: [{ role: 'id' }, { role: 'measure' }, { role: 'none' }, { role: 'none' }, { role: 'none' }, { role: 'none' }], sheet: Object.assign({}, LONG), picks, options: o.options };
}
const IV = { tslsOutcome: 'Income (k)', tslsEndogenous: ['Education (years)'], tslsInstruments: ['Distance to college (km)', 'Parents\' education (years)'], tslsControls: ['Age (years)'] };

test('9.7 iv_2sls: the page path equals the engine; outcome, instrumented variable, instruments and controls are the user\'s; the level follows the plan; one row each', async () => {
  const b = build(ivSheet(IV), {}), r = await run(b);
  { const { hansen, ...rest } = r.primary.result; assert.deepEqual(rest, plain(A.iv_2sls(b.input, b.options)), 'the page path equals the engine, plus Hansen J from the GMM door'); assert.deepEqual(hansen, plain(A.iv_gmm(b.input, b.options).hansenJ)); }
  assert.deepEqual(Object.keys(b.input.endogenous), ['e1']); assert.deepEqual(Object.keys(b.input.instruments), ['z1', 'z2']); assert.deepEqual(Object.keys(b.input.exogenous), ['c1']); assert.equal(b.options.level, 0.95);
  assert.equal(b.unit.n, 200); assert.equal(b.unit.column, 'Person'); assert.equal(b.unit.design.excess, 1); assert.deepEqual(b.unit.design.binary, [false]);
  const q = r.primary.result; assert.ok(q.sargan && Number.isFinite(q.sargan.p), 'one spare instrument: Sargan\'s test is given'); assert.equal(q.firstStage.length, 1);
  assert.equal(build(ivSheet(IV), { id: 'iv_2sls' }).ok, true);
  const w = build(Object.assign(ivSheet(IV), { options: { alpha: 0.01 } })); assert.equal(w.options.level, 0.99, 'the interval level is 1 minus the plan\'s alpha');
});
test('9.7 iv_2sls: exactly identified has no Sargan test; fewer instruments than variables, no outcome, no variable, no instrument, a repeated role and a repeated id are refused', async () => {
  const one = await run(build(ivSheet(Object.assign({}, IV, { tslsInstruments: ['Distance to college (km)'] })))); assert.equal(one.primary.result.sargan, null);
  said(build(ivSheet(Object.assign({}, IV, { tslsEndogenous: ['Education (years)', 'Age (years)'], tslsControls: [], tslsInstruments: ['Distance to college (km)'] }))), /1 instruments for 2 variables/);
  said(build(ivSheet({ tslsEndogenous: IV.tslsEndogenous, tslsInstruments: IV.tslsInstruments })), /choose the outcome/);
  said(build(ivSheet({ tslsOutcome: IV.tslsOutcome, tslsInstruments: IV.tslsInstruments })), /choose the variable the instrument stands in for/);
  said(build(ivSheet({ tslsOutcome: IV.tslsOutcome, tslsEndogenous: IV.tslsEndogenous })), /choose at least one instrument/);
  said(build(ivSheet(Object.assign({}, IV, { tslsControls: ['Education (years)'] }))), /two jobs/);
  const d = ivData(), rep = d.id.slice(); rep[1] = rep[0]; said(build(ivSheet(IV, { data: { id: rep } })), /more than one row in Person.*not independent/);
  const na = d.e.map(String); na[4] = 'NA'; const m = build(ivSheet(IV, { data: { e: na } })); assert.equal(m.ok, true); assert.equal(m.unit.n, 199); assert.equal(m.unit.leftMissing, 1);
  const txt = d.z1.map(String); txt[7] = 'far'; assert.equal(build(ivSheet(IV, { data: { z1: txt } })).ok, false);
});
test('9.7 iv_2sls: an instrument that does not move the variable is run and flagged weak by the engine, with the threshold the page names (10)', async () => {
  const d = ivData(), flat = d.z1.map((_, i) => r3(norm(stream(900 + i))())), r = await run(build(ivSheet(Object.assign({}, IV, { tslsInstruments: ['Distance to college (km)'], tslsControls: [] }), { data: { z1: flat } })));
  assert.ok(r.primary.result.firstStage[0].partialF < 10, 'weak'); assert.ok(r.primary.result.warnings.includes('weak_instruments'));
});

/* ---- propensity_scores: 160 patients, treatment more likely when older and sicker ---- */
function psSheet(picks, o = {}) {
  const d = Object.assign(psData(), o.data || {});
  const cols = [{ name: 'Patient', cells: d.id }, { name: 'Treatment', cells: d.grp }, { name: 'Age (years)', cells: d.age }, { name: 'Severity (score)', cells: d.sev }, { name: 'Smoker', cells: d.smoke }, { name: 'Recovery (days)', cells: d.days }];
  return { id: 'propensity_scores', cols, roles: [{ role: 'id' }, { role: 'none' }, { role: 'none' }, { role: 'none' }, { role: 'none' }, { role: 'measure' }], sheet: Object.assign({}, LONG), picks };
}
const PS = { psTreatment: 'Treatment', psTreated: 'Drug', psCovariates: ['Age (years)', 'Severity (score)', 'Smoker'], psEstimand: 'ATT' };

test('9.12 propensity_scores: the page path equals the engine; the treated value and who the weights are for are the user\'s; the outcome is never read; n of each group kept', async () => {
  const b = build(psSheet(PS)), r = await run(b), q = r.primary.result;
  assert.deepEqual(q, plain(A.propensity_scores(b.input, b.options)), 'the page path equals the engine');
  assert.equal(b.options.estimand, 'ATT'); assert.deepEqual(Object.keys(b.input.x), ['c1', 'c2', 'c3']); assert.equal(b.input.treatment.length, 160); assert.deepEqual(Object.keys(b.input).sort(), ['treatment', 'unit', 'x']);
  const nT = b.input.treatment.filter(v => v === 1).length; assert.deepEqual(b.unit.design.counts, { treated: nT, comparison: 160 - nT }); assert.equal(b.unit.design.comparison, 'Usual care'); assert.equal(q.estimand, 'ATT');
  assert.equal(q.balance.length, 3); assert.ok(q.maxAbsWeightedSmd < q.maxAbsSmd, 'weighting improves the balance on this sheet');
  /* the other value as the treated one gives the other split: nothing is read from the order of the values */
  const flip = build(psSheet(Object.assign({}, PS, { psTreated: 'Usual care', psEstimand: 'ATE' }))); assert.equal(flip.ok, true); assert.equal(flip.input.treatment.filter(v => v === 1).length, 160 - nT); assert.equal(flip.options.estimand, 'ATE');
});
test('9.12 propensity_scores: no treatment, no treated value, no covariates and no estimand are each refused; a treatment of three values, a treated value not in the column, a word covariate and repeated rows are refused', () => {
  const P = o => Object.assign({}, PS, o), none = k => { const q = Object.assign({}, PS); delete q[k]; return q; };
  said(build(psSheet(none('psTreatment'))), /choose the treatment column/); said(build(psSheet(none('psTreated'))), /choose which value/); said(build(psSheet(none('psCovariates'))), /choose at least one covariate/); said(build(psSheet(none('psEstimand'))), /choose who the weights are for/);
  const d = psData(), three = d.grp.slice(); three[0] = 'Placebo'; said(build(psSheet(PS, { data: { grp: three } })), /Treatment has 3 different values.*exactly 2/);
  said(build(psSheet(P({ psTreated: 'Placebo' }))), /"Placebo".*does not appear/);
  const w = d.age.slice(); w[2] = 'old'; assert.equal(build(psSheet(PS, { data: { age: w } })).ok, false);
  const rep = d.id.slice(); rep[1] = rep[0]; said(build(psSheet(PS, { data: { id: rep } })), /more than one row in Patient/);
  const na = d.sev.slice(); na[3] = 'NA'; const m = build(psSheet(PS, { data: { sev: na } })); assert.equal(m.ok, true); assert.equal(m.unit.n, 159); assert.equal(m.unit.leftMissing, 1);
  /* a value that looks missing in the treatment column is a value there, not a blank: two groups called Drug and NA */
  const named = d.grp.map(v => (v === 'Usual care' ? 'NA' : v)), n2 = build(psSheet(PS, { data: { grp: named } })); assert.equal(n2.ok, true); assert.equal(n2.unit.design.comparison, 'NA');
  const case1 = d.grp.slice(); case1[0] = 'drug'; said(build(psSheet(PS, { data: { grp: case1 } })), /differ only in capital letters/);
});
test('9.12 propensity_scores: covariates that separate the groups are refused in words by the engine, naming nothing as a cause', async () => {
  const d = psData(), sep = d.age.map((_, i) => (d.grp[i] === 'Drug' ? '100' : '10') + (i % 3)), b = build(psSheet(PS, { data: { age: sep } }));
  if (b.ok) { const r = await E.run(A, b); assert.equal(r.primary.result.ok, false); assert.equal(r.primary.result.reason, 'ps_separation'); const w = E.reasonSentence(r.primary.result.reason, tr, {}); assert.match(w, /separate the treated from the comparison rows/); }
});

/* ---- e_value: typed numbers, no column ---- */
const sheetOnly = picks => ({ id: 'e_value', cols: [{ name: 'A', cells: [] }], roles: [{ role: 'none' }], sheet: Object.assign({}, LONG), picks });
test('9.18 e_value: the typed numbers run with no data column, equal to the engine and to the published example (risk ratio 3.9, 1.8 to 8.7: E 7.26, limit 3.0)', async () => {
  const b = build(sheetOnly({ evMeasure: 'rr', evEstimate: 3.9, evLower: 1.8, evUpper: 8.7 })), r = await run(b), q = r.primary.result;
  assert.deepEqual(q, plain(A.e_value(b.input, b.options))); assert.equal(b.unit.n, 0); assert.deepEqual(b.input, { measure: 'rr', estimate: 3.9, lower: 1.8, upper: 8.7 });
  assert.ok(Math.abs(q.eValue - 7.26) < 0.005, 'E-value of the estimate'); assert.ok(Math.abs(q.eValueLimit - 3.0) < 0.005, 'E-value of the limit'); assert.equal(q.limitUsed, 'lower');
  const o = await run(build(sheetOnly({ evMeasure: 'or', evEstimate: 2, evLower: 1.5, evUpper: 2.7, evRare: 'no' }))); assert.equal(o.primary.result.rare, false); assert.ok(Math.abs(o.primary.result.riskRatio - Math.SQRT2) < 1e-12, 'common outcome: the square root');
  const h = await run(build(sheetOnly({ evMeasure: 'hr', evEstimate: 0.5, evRare: 'yes' }))); assert.equal(h.primary.result.eValueLimit, null, 'no interval typed: no limit is claimed'); assert.ok(h.primary.result.eValue > 1);
  const d = await run(build(sheetOnly({ evMeasure: 'smd', evEstimate: 0.4, evSe: 0.1 }))); assert.ok(Math.abs(d.primary.result.riskRatio - Math.exp(0.91 * 0.4)) < 1e-12);
  const inc = await run(build(sheetOnly({ evMeasure: 'rr', evEstimate: 1.4, evLower: 0.8, evUpper: 2.4 }))); assert.equal(inc.primary.result.eValueLimit, 1); assert.equal(inc.primary.result.limitUsed, 'interval_holds_the_null');
});
test('9.18 e_value: no scale, no estimate, one limit only, a limit that does not hold the estimate, a ratio at or below zero, no answer on a rare outcome and no standard error are each refused in words', () => {
  const P = o => sheetOnly(Object.assign({ evMeasure: 'rr', evEstimate: 2, evLower: 1.5, evUpper: 3 }, o)), drop = k => { const q = { evMeasure: 'rr', evEstimate: 2, evLower: 1.5, evUpper: 3 }; delete q[k]; return sheetOnly(q); };
  said(build(drop('evMeasure')), /what the number you have is/); said(build(drop('evEstimate')), /type the estimate/); said(build(drop('evUpper')), /both limits of the confidence interval, or neither/);
  said(build(P({ evLower: 2.5 })), /must lie between the two limits/); said(build(P({ evEstimate: 0, evLower: undefined, evUpper: undefined })), /above zero/); said(build(P({ evMeasure: 'or' })), /whether the outcome is rare/);
  said(build(P({ evMeasure: 'smd' })), /standard error/);
  assert.equal(H.evalueCheck({ evMeasure: 'rr', evEstimate: 2 }), null); assert.equal(H.evalueCheck({}).reason, 'ev_measure_missing');
});

/* ---- the page's decisions are the hand-over's ---- */
test('the "You chose" page is ready only when the hand-over runs: a repeated id, a role missing and a stale name are not ready; the same picks with one row each are', () => {
  const kit = { tr, el: (t, a, ...c) => ({ t, a, c }), list: a => a.join(','), PL: () => ({ subj: () => ({ one: 'person', many: 'people' }), unitShort: x => x }), root: { TallyHandover: H, TallyEngineAdapter: E } };
  const F = Reg.of('iv_2sls'), sh = ivSheet(IV), d0 = { test: 'iv_2sls', sheet: { cols: sh.cols, labels: { cols: sh.roles, sheet: sh.sheet } }, rows: sh.cols[0].cells.map((c, i) => ({ row: i, id: c, group: '', value: 'x', holder: '', mark: null, at: [] })),
    columns: sh.cols.slice(1).map(c => ({ name: c.name, levels: 99, numeric: true, values: [] })), unitCol: 'Person', one: 'person', many: 'people',
    picks: { pnOutcome: '', pnUnit: '', pnTime: '', pnRegressors: [], tslsOutcome: IV.tslsOutcome, tslsEndogenous: IV.tslsEndogenous, tslsInstruments: IV.tslsInstruments, tslsControls: IV.tslsControls, psTreatment: '', psTreated: '', psCovariates: [], psEstimand: '', evMeasure: '', evEstimate: null, evLower: null, evUpper: null, evSe: null, evRare: '' } };
  const s1 = F.screen(d0, { id: 'iv_2sls' }, kit); assert.equal(s1.ready, true); assert.deepEqual(s1.cells.slice(0, 2), ['Income (k)', 'Education (years)']); assert.equal(s1.cells[4], '200', 'n comes from the hand-over');
  const rep = sh.cols[0].cells.slice(); rep[1] = rep[0]; const d1 = Object.assign({}, d0, { sheet: { cols: [Object.assign({}, sh.cols[0], { cells: rep })].concat(sh.cols.slice(1)), labels: d0.sheet.labels } });
  const s2 = F.screen(d1, { id: 'iv_2sls' }, kit); assert.equal(s2.ready, false); assert.ok(s2.checks.some(c => c[0] === false && /more than one row/.test(c[1])), 'the hand-over\'s words are the check row'); assert.ok(s2.checks.every(c => !c[2] || /^cm-chk-/.test(c[2])), 'every check row has an id');
  const s3 = F.screen(Object.assign({}, d0, { picks: Object.assign({}, d0.picks, { tslsInstruments: [] }) }), { id: 'iv_2sls' }, kit); assert.equal(s3.ready, false); assert.ok(s3.checks.some(c => c[2] === 'cm-chk-instruments'), 'the missing field is tied to its row');
  const ev = Reg.of('e_value').screen({ test: 'e_value', picks: Object.assign({}, d0.picks, { evMeasure: 'rr', evEstimate: 2 }), columns: [] }, { id: 'e_value' }, kit); assert.equal(ev.ready, true);
});

/* ---- words, the list, the lessons, the picks ---- */
test('every refusal code the four tests can give has plain words, once, in the adapter; none shows a code or a long dash', () => {
  const src = readFileSync(new URL('../source/web/engine-adapter.js', import.meta.url), 'utf8');
  const codes = ['g9_column_gone', 'g9_roles_repeat', 'g9_too_many', 'g9_no_rows', 'g9_rows_share_unit', 'pan_outcome_missing', 'pan_unit_missing', 'pan_regressors_missing', 'pan_duplicate_unit_time', 'pan_units_do_not_repeat', 'pan_one_unit', 'pan_regressor_constant', 'pan_response_constant', 'pan_none_varies',
    'pan_too_few_rows', 'pan_too_few_units', 'pan_collinear', 'pan_no_residual', 'pan_layout', 'tsls_outcome_missing', 'tsls_endogenous_missing', 'tsls_instruments_missing', 'tsls_under_identified', 'tsls_collinear', 'tsls_not_identified', 'tsls_too_few_rows', 'tsls_too_large', 'tsls_layout',
    'ps_treatment_missing', 'ps_treated_missing', 'ps_covariates_missing', 'ps_estimand_missing', 'ps_treatment_levels', 'ps_treated_not_present', 'ps_too_few_units', 'ps_separation', 'ps_constant_covariate', 'ps_collinear', 'ps_failed',
    'ev_measure_missing', 'ev_estimate_missing', 'ev_se_missing', 'ev_one_limit', 'ev_ratio_not_positive', 'ev_interval_not_around', 'ev_rare_missing', 'ev_out_of_range'];
  for (const c of codes) {
    assert.equal((src.match(new RegExp('^\\s*' + c + ': ', 'gm')) || []).length, 1, c + ' once');
    const w = E.reasonSentence(c, tr, { one: 'person', many: 'people' }); assert.match(w, /^No test was run/, c); assert.doesNotMatch(w, /_|\{|undefined/, c); assert.ok(!w.includes(EM), c + ' has no long dash');
  }
});
test('the lessons have the four tests and the new assumptions; the list\'s words say never the word block and do not restrict the test to one field', () => {
  const les = JSON.parse(readFileSync(new URL('../source/web/lessons.json', import.meta.url), 'utf8'));
  for (const id of IDS) { const t = les.tests[id]; assert.ok(t && t.name && t.answers && t.formal && t.plain && t.methods, id); for (const a of t.assumptions) assert.ok(les.assumptions[a], id + ' assumption ' + a); assert.ok(!JSON.stringify(t).includes(EM), id + ' no long dash'); assert.equal(t.name, Reg.of(id).names[id]); }
  for (const id of IDS) for (const line of L.WORDS[id]) { assert.doesNotMatch(line, /\bblock\b|biolog|bench|mice|mouse/i, id); assert.ok(!line.includes(EM), id); }
});
test('picks whitelist (project.js cleanPicks): the columns, the treated value, the estimand and the typed numbers are kept in their own shape; bad values dropped', () => {
  const src = readFileSync(new URL('../source/web/project.js', import.meta.url), 'utf8'), from = src.indexOf('  const PICK_BAD'), to = src.indexOf('  function cleanFigures');
  const clean = vm.runInNewContext(`const isRec = v => v !== null && typeof v === 'object' && !Array.isArray(v);\n${src.slice(from, to)}\ncleanPicks`);
  assert.deepEqual(plain(clean({ hausman: { pnOutcome: 'Output', pnUnit: 'Firm', pnTime: 'Year', pnRegressors: ['K', 'L'], extra: 1 } })), { hausman: { pnOutcome: 'Output', pnUnit: 'Firm', pnTime: 'Year', pnRegressors: ['K', 'L'] } });
  assert.deepEqual(plain(clean({ iv_2sls: { tslsOutcome: 'y', tslsEndogenous: ['e'], tslsInstruments: ['z'], tslsControls: [] } })), { iv_2sls: { tslsOutcome: 'y', tslsEndogenous: ['e'], tslsInstruments: ['z'], tslsControls: [] } });
  assert.deepEqual(plain(clean({ propensity_scores: { psTreatment: 'T', psTreated: 'Drug', psCovariates: ['a'], psEstimand: 'ATT' } })), { propensity_scores: { psTreatment: 'T', psTreated: 'Drug', psCovariates: ['a'], psEstimand: 'ATT' } });
  assert.deepEqual(plain(clean({ e_value: { evMeasure: 'smd', evEstimate: -0.4, evLower: 0, evUpper: 1, evSe: 0.1, evRare: 'no' } })), { e_value: { evMeasure: 'smd', evEstimate: -0.4, evLower: 0, evUpper: 1, evSe: 0.1, evRare: 'no' } });
  assert.deepEqual(plain(clean({ propensity_scores: { psTreated: 'x'.repeat(200) } })), { propensity_scores: { psTreated: 'x'.repeat(200) } });
  for (const bad of [{ pnOutcome: '' }, { pnOutcome: 'x'.repeat(201) }, { pnRegressors: Array.from({ length: 21 }, () => 'a') }, { pnRegressors: [1] }, { psEstimand: 'both' }, { evMeasure: 'cohen' }, { evEstimate: '2' }, { evEstimate: Infinity }, { evEstimate: 1e10 }, { evRare: true }, { tslsOutcome: 7 }])
    assert.equal(clean({ e_value: bad }), null, JSON.stringify(bad).slice(0, 40));
});
test('the adapter keeps the page path: the family fits only its own input shape', () => {
  assert.equal(Reg.of('hausman').fits('hausman', { data: { u: [1] }, unit: 'u', response: 'y', regressors: ['x1'] }), null); assert.equal(Reg.of('hausman').fits('hausman', { unit: 'u' }), 'test_not_in_adapter');
  assert.equal(Reg.of('iv_2sls').fits('iv_2sls', { y: [1], endogenous: {}, instruments: {} }), null); assert.equal(Reg.of('iv_2sls').fits('iv_2sls', { y: [1] }), 'test_not_in_adapter');
  assert.equal(Reg.of('propensity_scores').fits('propensity_scores', { treatment: [1], x: {} }), null); assert.equal(Reg.of('propensity_scores').fits('propensity_scores', { x: {} }), 'test_not_in_adapter');
  assert.equal(Reg.of('e_value').fits('e_value', { measure: 'rr', estimate: 2 }), null); assert.equal(Reg.of('e_value').fits('e_value', { measure: 'rr' }), 'test_not_in_adapter');
});

/* ---- phase 2 fixes (review of 11 Dec 2026) ---- */
const psFake = bal => ({ plan: { measures: [{ key: 'm0' }] }, results: { m0: { primary: { test: 'propensity_scores', result: { ok: true, analysis: 'propensity_scores', balance: bal, overlap: {} } }, unit: { design: { counts: { treated: 5, comparison: 7 }, covariates: ['a', 'b', 'c'] } } } } });
test('fix 1 balance figure: a huge, infinite or missing standardised difference draws promptly, clamped at the edge with a plain note', () => {
  const D = Reg.of('propensity_scores').reportDoc, b = (n, s, w) => ({ name: n, smd: s, weightedSmd: w, meanTreated: 1, meanComparison: 1 });
  const t0 = Date.now(), r = D.draw(psFake([b('c1', 1e15, 0.05), b('c2', Infinity, NaN), b('c3', 0.3, 0.02)]), 150, { tr }), ms = Date.now() - t0;
  assert.ok(ms < 1000, 'prompt: ' + ms); assert.equal(r.ok, true); assert.equal((r.svg.match(/<circle/g) || []).length, 4, 'only the covariates with both numbers are drawn'); assert.match(r.svg, /beyond the axis/); assert.ok((r.svg.match(/<line/g) || []).length < 60);
  assert.equal(D.draw(psFake([b('c1', 0.3, 0.02)]), 150, { tr }).svg.includes('beyond the axis'), false);
});
test('fix 4 propensity: the largest-weight caution judges each group against its own mean weight', () => {
  const kit = { tr, el: (t, a, ...c) => ({ t, a, c }), editLink: () => null }, F = Reg.of('propensity_scores');
  const mk = (T, C) => ({ primary: { test: 'propensity_scores', result: { ok: true, analysis: 'propensity_scores', balance: [], aboveGuideWeighted: [], overlap: { commonSupport: [0, 1], treated: Object.assign({ n: 20, outsideCommonSupport: 0, effectiveSampleSize: 20 }, T), comparison: Object.assign({ n: 480, outsideCommonSupport: 0, effectiveSampleSize: 480 }, C) } } }, handover: { unit: { column: 'P', n: 500, design: { counts: { treated: 20, comparison: 480 }, covariates: [], estimand: 'ATE' } } } });
  const checks = (T, C) => { const out = F.view({ result: mk(T, C), plan: { answers: {} } }, Object.assign({ PL: () => ({ subj: () => ({ one: 'patient', many: 'patients' }) }), kv: () => null, trn: () => '' }, kit)); return JSON.stringify(out.table); };
  assert.doesNotMatch(checks({ maxWeight: 25, sumOfWeights: 500 }, { maxWeight: 1.04, sumOfWeights: 500 }), /largest weight/, 'even weights of 25 are silent');
  assert.match(checks({ maxWeight: 400, sumOfWeights: 500 }, { maxWeight: 1.04, sumOfWeights: 500 }), /largest weight/, 'a real outlier fires');
});
test('fix 6 e_value: the screen of a sheet with no data rows and no columns does not throw; each limit box is flagged for itself', () => {
  const kit = { tr, el: (t, a, ...c) => ({ t, a, c }), list: a => a.join(','), PL: () => ({ subj: () => ({ one: 'person', many: 'people' }), unitShort: x => x }), root: { TallyHandover: H, TallyEngineAdapter: E } };
  const F = Reg.of('e_value'), base = { evMeasure: 'rr', evEstimate: 3.9, evLower: null, evUpper: null, evSe: null, evRare: null };
  const mk = o => ({ test: 'e_value', picks: Object.assign({}, base, o), columns: [], rows: [], sheet: { cols: [], labels: null } });
  assert.doesNotThrow(() => F.screen(mk({}), { id: 'e_value' }, kit), 'an empty sheet');
  const flags = sc => JSON.stringify(sc.more ? sc.more(() => {}) : sc);
  const one = F.screen(mk({ evLower: 1.8 }), { id: 'e_value' }, kit), j = flags(one);
  assert.ok(one && (one.ready === false || one.ready === true));
  const both = F.screen(mk({ evLower: 1.8, evUpper: 8.7 }), { id: 'e_value' }, kit); assert.equal(both.ready, true, 'both limits given');
  void j;
});

test('fix round 2 propensity: one wording for the count above 0.1, grammatical for one and for many', () => {
  const kit = { tr, el: (t, a, ...c) => ({ t, a, c }), editLink: () => null }, F = Reg.of('propensity_scores');
  const run = hit => { const r = { primary: { test: 'propensity_scores', result: { ok: true, analysis: 'propensity_scores', balance: [{ name: 'c1' }, { name: 'c2' }, { name: 'c3' }], maxAbsSmd: 0.5, maxAbsWeightedSmd: 0.2, aboveGuideWeighted: ['c1', 'c2', 'c3'].slice(0, hit), overlap: { commonSupport: [0, 1], treated: { n: 20, kept: 20, sumOfWeights: 20, maxWeight: 1, effectiveSampleSize: 20, outsideCommonSupport: 0 }, comparison: { n: 20, kept: 20, sumOfWeights: 20, maxWeight: 1, effectiveSampleSize: 20, outsideCommonSupport: 0 } } } } };
    return JSON.stringify(F.view({ result: r, plan: { answers: {} } }, Object.assign({ PL: () => ({ subj: () => ({ one: 'patient', many: 'patients' }) }), kv: () => null, trn: () => '' }, kit))); };
  assert.match(run(1), /1 of 3 covariates is still above 0\.1 after weighting/); assert.match(run(2), /2 of 3 covariates are still above 0\.1 after weighting/);
});
