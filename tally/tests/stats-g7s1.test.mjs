// Job stats-g7-s1 (10 Dec 2026): the screens of rows 7.1 (cluster summary), 7.2 (area under the curve per subject), 7.5 (linear mixed model of the change
// over time, Kenward-Roger, a singular fit named), 7.9 (the holder as a random effect: variance components and ICC), 7.10 (the fallback ladder to 7.1),
// 7.12 (GEE of the change over time, Mancl-DeRouen) and 7.17 (the refusal of averaging across a factor that varies inside a unit), node part: the hand-over
// of the sheet (handover.js g7Run) and the engine adapter's run of each, held against the engine tests' stored reference values (R lme4, lm, pbkrtest,
// t.test, gee and geesmv; files named at each test), the unit stated to the engine, the refusals in one sentence, the list's words (never "block") and
// the choices made before the run stated with the result. The page part is tests/stats-g7s1-page.test.mjs.
// Run from tally/: node --test tests/stats-g7s1.test.mjs. MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { load } from '../engine/results/index.mjs';
const require = createRequire(import.meta.url);
const H = require('../source/web/handover.js');
const Reg = require('../source/web/families/registry.js');
require('../source/web/families/perunit.js');
require('../source/web/families/mixedmodels.js');
const E = require('../source/web/engine-adapter.js');
const L = require('../source/web/test-list.js');
const C = require('../source/web/test-chooser.js');
const A = await load();
const json = p => JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8'));
const LADDER = json('../docs/jobs/partly-finish/c/refs/refs-ladder.json');            /* engine/mixed/test/fallback.test.mjs */
const MIXED = json('../engine/results/test/refs-mixed.json');                          /* engine/results/test/mixed.test.mjs */
const GEE = json('../engine/results/test/refs-geeslope.json');                         /* engine/results/test/geeslope.test.mjs */
const AUC = new Map(json('../engine/results/test/refs-batch3.json').cases.map(c => [c.id, c]));   /* engine/results/test/auc.test.mjs */
const EM = String.fromCharCode(0x2014);
const tr = (s, v) => String(s).replace(/\{(\w+)\}/g, (m, k) => (v && k in v ? String(v[k]) : m));
const near = (got, want, rel, what) => assert.ok(Number.isFinite(got) && Math.abs(got - want) <= 1e-12 + rel * Math.abs(want), `${what}: got ${got}, expected ${want}`);

const IDS = ['cluster-summary', 'mixed-fallback-ladder', 'holders', 'logholders', 'auc', 'growth', 'loggrowth', 'geeslope'];
/* a sheet from columns: [{ name, cells, role, sort }], one row per reading */
function sheet(cols, flags = {}) {
  return { cols: cols.map(c => ({ name: c.name, cells: c.cells.map(v => (v === null || v === undefined ? '' : String(v))) })),
    labels: { cols: cols.map(c => Object.assign(c.role ? { role: c.role } : {}, c.sort ? { sort: c.sort } : {})), sheet: Object.assign({ layout: 'long' }, flags) } };
}
const build = (id, sh, chosen = {}, options = {}) => H.build({ cols: sh.cols, labels: sh.labels, chosen: Object.assign({ id, factors: 'one', k: 0 }, chosen), options });
const run = async b => { assert.equal(b.ok, true, b.reason + ' ' + JSON.stringify(b.detail || '')); const r = await E.run(A, b); assert.equal(r.ok, true, r.reason); return r; };
const said = (b, s = { one: 'subject', many: 'subjects' }) => { const w = E.stopWords(b, tr, s); assert.ok(/^No test was run: /.test(w) && !/_|undefined/.test(w), w); assert.ok(!w.includes(EM), 'no long dash'); return w; };

/* the cage data of the ladder's references: larvae in cages, the cage the unit */
const cages = () => { const d = LADDER.cages.data; return sheet([{ name: 'Cage', cells: d.cage, role: 'holder' }, { name: 'Treatment', cells: d.trt, role: 'given' }, { name: 'Weight (mg)', cells: d.y, role: 'measure' }], { together: true, reached: 'holder' }); };

test('registry: the eight screens are two listOnly families, each its engine id, on the list with three lines each, in the chooser, never "block"', () => {
  for (const id of IDS) {
    const F = Reg.of(id);
    assert.ok(F && ['perunit', 'mixedmodels'].includes(F.id), id);
    assert.equal(F.listOnly, true, id + ': never set against Tally\'s choice');
    assert.equal(typeof A[id], 'function', id + ' is an engine id');
    assert.ok(L.ORDER.includes(id), id + ' on the list');
    assert.equal(L.WORDS[id].length, 3, id + ' has its three lines');
    for (const w of L.WORDS[id]) { assert.doesNotMatch(w, /\bblock/i, id + ': list voice rule L34'); assert.ok(!w.includes(EM), id + ': no long dash'); }
    assert.ok(C.BUILT.has(id), id + ' in the chooser');
  }
  assert.equal(typeof A.unit_averaging_check, 'function', '7.17 is an engine id');
});

test('7.1 cluster summary: one mean per cage, every cage the same; t and P as R lm on the cage means (refs-ladder.json, 1e-10); 12 cages, never the larvae', async () => {
  const r = await run(build('cluster-summary', cages())), pr = r.primary.result, ref = LADDER.cages.unweighted;
  assert.equal(pr.ok, true, pr.reason); assert.equal(pr.analysis, 'cluster-summary'); assert.equal(pr.weights, 'equal');
  assert.equal(pr.n, 12); assert.equal(r.unit.n, 12); assert.equal(r.unit.rows, LADDER.cages.data.y.length);
  const j = pr.names.findIndex(n => n !== '(Intercept)');
  near(Math.abs(pr.t[j]), Math.abs(ref.t[1]), 1e-10, 't'); near(pr.p[j], ref.p[1], 1e-8, 'P'); near(Math.abs(pr.coefficients[j]), Math.abs(ref.coef[1]), 1e-10, 'difference');
  assert.equal(pr.dfResidual, ref.df);
  /* 7.17 ran first and allowed the averaging; its counts per cage go with the result */
  assert.equal(pr.averaging.summary.units, 12); assert.equal(pr.averaging.summary.min, 3); assert.equal(pr.averaging.summary.max, 6);
  assert.ok(pr.averaging.warnings.includes('averaging_unequal_counts'));
});

test('7.17 by-participant averaging: a participant measured in both groups is refused before any average, with the count of such participants', async () => {
  /* each participant read 3 times; p1 to p3 in A only, p4 to p6 in B only, and p7 and p8 in both: the group varies inside a unit */
  const ids = [], grp = [], y = [];
  const add = (id, g, v) => { ids.push(id); grp.push(g); y.push(v); };
  ['p1', 'p2', 'p3'].forEach((p, i) => [1, 2, 3].forEach(k => add(p, 'A', 10 + i + k / 10)));
  ['p4', 'p5', 'p6'].forEach((p, i) => [1, 2, 3].forEach(k => add(p, 'B', 12 + i + k / 10)));
  ['p7', 'p8'].forEach((p, i) => { add(p, 'A', 11 + i); add(p, 'B', 13 + i); add(p, 'A', 11.5 + i); });
  const sh = sheet([{ name: 'Participant', cells: ids, role: 'id' }, { name: 'Condition', cells: grp, role: 'given' }, { name: 'Score', cells: y, role: 'measure' }], { readings: 'several' });
  const b = build('cluster-summary', sh); assert.equal(b.ok, true, b.reason);
  const r = await E.run(A, b), pr = r.primary.result;
  assert.equal(pr.ok, false); assert.equal(pr.reason, 'g7_averaging_across_groups'); assert.equal(pr.engineReason, 'averaging_across_within_unit_factor');
  assert.equal(pr.unitsWithSeveralGroups, 2); assert.equal(pr.summary.units, 8);
  const w = E.noResultWords(b, r, { one: 'participant', many: 'participants' }, tr, (n, a, m, v) => tr(n === 1 ? a : m, Object.assign({ n }, v)));
  /* the id column is the cluster: the refusal names the participants, not holders, and points to a test within each one (G7-S1 rulings, STATS-DECISIONS.md) */
  assert.equal(w, 'No test was run: 2 of the 8 participants were measured in more than one group, so averaging each one\u2019s rows would mix the groups; use a paired or repeated-measures test, which compares the groups within each participant.');
  /* with a holder as the cluster the words name holders (rule 1a reads a holder's label within its group, so the hand-over itself never sends such a holder; the words are kept for any other caller) */
  assert.equal(E.noResultWords({ unit: { level: 'holder' } }, r, { one: 'mouse', many: 'mice' }, tr, (n, a, m, v) => tr(n === 1 ? a : m, Object.assign({ n }, v))),
    'No test was run: 2 of the 8 holders hold more than one group, so averaging their rows would mix the groups; a model with the holder as a random effect is needed.');
});

test('7.10 fallback ladder: the planned model fits on the cages (rung 1), REML criterion and the group effect as lme4 (refs-ladder.json); 3 groups refused', async () => {
  const r = await run(build('mixed-fallback-ladder', cages())), pr = r.primary.result, ref = LADDER.cages.mixed;
  assert.equal(pr.ok, true, pr.reason); assert.equal(pr.analysis, 'mixed-fallback-ladder'); assert.equal(pr.step, 'planned'); assert.equal(pr.rung, 1);
  near(pr.fit.criterion, ref.remlCrit, 1e-8, 'REML criterion');
  const q = pr.fit.tests.find(t => t.ok && t.name !== '(Intercept)');
  near(Math.abs(q.estimate), Math.abs(ref.fixef[1]), 1e-6, 'group effect'); assert.equal(q.method, 'kenward-roger');
  assert.deepEqual(pr.steps.map(s => [s.step, s.outcome]), [['planned', 'fitted']]);
  const d = LADDER.cages.data, three = sheet([{ name: 'Cage', cells: d.cage, role: 'holder' }, { name: 'Treatment', cells: LADDER.cages.three.trt, role: 'given' }, { name: 'Weight (mg)', cells: d.y, role: 'measure' }], { together: true, reached: 'holder' });
  const b = build('mixed-fallback-ladder', three); assert.equal(b.ok, false); assert.equal(b.reason, 'g7_ladder_two_groups');
  assert.match(said(b), /this model compares 2 groups; with 3 or more, use the mixed model with the holder as a random effect/);
});

test('7.9 holders: variance between vials, residual, ICC and the Kenward-Roger P as lme4 and pbkrtest (refs-mixed.json case D)', async () => {
  const { data, ref } = MIXED.D;
  const sh = sheet([{ name: 'Vial', cells: data.h, role: 'holder' }, { name: 'Group', cells: data.g, role: 'given' }, { name: 'Activity', cells: data.y, role: 'measure' }], { together: true, reached: 'holder' });
  const r = await run(build('holders', sh)), pr = r.primary.result;
  assert.equal(pr.ok, true, pr.reason); assert.equal(pr.analysis, 'holders');
  near(pr.varianceComponents[0].variance, ref.varHolder, 1e-5, 'var holder'); near(pr.varianceComponents[1].variance, ref.sigma2, 1e-6, 'sigma2');
  near(pr.icc.estimate, ref.varHolder / (ref.varHolder + ref.sigma2), 1e-5, 'ICC');
  near(pr.test.p, ref.con.p, 1e-5, 'P'); near(pr.effect.estimate, ref.con.est, 1e-6, 'difference');
  assert.equal(r.unit.n, 12, 'n is the vials'); assert.equal(r.unit.column, 'Vial');
  assert.ok(!r.warnings.includes('holders_shared_not_modelled'), 'the holder is in the model, so no caution that it is not');
});

test('7.5 growth: the group × time interaction, Kenward-Roger, and the log-likelihood as lme4 and pbkrtest (refs-mixed.json case A, slope not fitted, chosen before the run)', async () => {
  const { data, refPlain } = MIXED.A;
  const sh = sheet([{ name: 'Mouse', cells: data.s, role: 'id' }, { name: 'Diet', cells: data.g, role: 'given' }, { name: 'Week', cells: data.t }, { name: 'Weight (g)', cells: data.y, role: 'measure' }], { readings: 'several' });
  const b = build('growth', sh, { designTime: 'Week', designSlope: 'no' });
  assert.equal(b.options.slope, false); assert.equal(b.unit.design.slope, 'no');
  const r = await run(b), pr = r.primary.result;
  assert.equal(pr.ok, true, pr.reason); assert.equal(pr.analysis, 'growth'); assert.equal(pr.test.method, 'kenward-roger');
  near(pr.test.value, refPlain.interaction.F, 1e-5, 'F'); near(pr.test.df[1], refPlain.interaction.ddf, 1e-5, 'ddf'); near(pr.test.p, refPlain.interaction.p, 1e-5, 'P');
  near(pr.fit.logLik, refPlain.logLik, 1e-8, 'logLik');
  assert.equal(r.unit.n, 16, 'n is the mice'); assert.equal(r.unit.rows, 59, 'the 5 blank readings are left out, the mice kept');
});

test('7.5 a singular fit is kept and named: the subject variance at zero (refs-mixed.json case C, R singular)', async () => {
  const { data, ref } = MIXED.C;
  assert.equal(ref.singular, true);
  const sh = sheet([{ name: 'Subject', cells: data.s, role: 'id' }, { name: 'Group', cells: data.g, role: 'given' }, { name: 'Visit', cells: data.t }, { name: 'Score', cells: data.y, role: 'measure' }]);
  const r = await run(build('growth', sh, { designTime: 'Visit', designSlope: 'no' })), pr = r.primary.result;
  assert.deepEqual(pr.zeroVariance, ['subject']); near(pr.test.value, ref.interaction.F, 1e-5, 'F');
  const lines = Reg.of('growth').noteLines({ pr, T: 'growth', h: 'subject', unit: r.unit, g: r.unit.design }, tr);
  assert.ok(lines.includes('The fit is singular: the variance between subjects was estimated as zero. The model was kept as planned.'), lines.join(' | '));
});

test('7.2 area under the curve: Welch\'s t on one area per subject as R t.test (refs-batch3.json 7.2.auc.1); the incremental area when chosen', async () => {
  const c = AUC.get('7.2.auc.1'), d = c.args;
  const sh = sheet([{ name: 'Subject', cells: d.subject, role: 'id' }, { name: 'Group', cells: d.group, role: 'given' }, { name: 'Time (h)', cells: d.time }, { name: 'Glucose (mmol/L)', cells: d.value, role: 'measure' }], { readings: 'several' });
  for (const [summary, x] of [['auc', c.expect.welchAuc], ['incremental', c.expect.welchIncremental]]) {
    const b = build('auc', sh, { designTime: 'Time (h)', designSummary: summary });
    assert.equal(b.options.measure, summary); assert.equal(b.unit.design.summary, summary, 'the choice is stated with the result');
    const r = await run(b), pr = r.primary.result;
    assert.equal(pr.ok, true, pr.reason); assert.equal(pr.unit, 'subject'); assert.equal(pr.measure, summary);
    near(pr.test.value, -x.t, 1e-9, summary + ' t'); near(pr.test.df, x.df, 1e-9, summary + ' df'); near(pr.test.p, x.p, 1e-9, summary + ' P');
    near(pr.effect.estimate, -x.diff, 1e-9, summary + ' difference');
    assert.equal(r.unit.n, 12, 'n is the subjects');
  }
});

test('7.12 GEE of the change over time: the group × time ratio and its Mancl-DeRouen P as gee and geesmv (refs-geeslope.json, two-group cases)', async () => {
  for (const c of GEE.cases.filter(q => q.levels.length === 2)) {
    const d = c.data, yes = c.family === 'binomial';
    const sh = sheet([{ name: 'Subject', cells: d.subject, role: 'id' }, { name: 'Group', cells: d.group, role: 'given' }, { name: 'Day', cells: d.time },
      { name: yes ? 'Responded' : 'Lesions', cells: d.y, role: 'measure', sort: yes ? 'yesno' : undefined }]);
    const b = build('geeslope', sh, { designTime: 'Day' }, { order: c.levels });
    assert.equal(b.options.outcome, yes ? 'binary' : 'count', c.id); assert.equal(b.options.control, 'control');
    const r = await run(b), pr = r.primary.result, it = c.names.indexOf('grouptreated:time');
    assert.equal(pr.ok, true, c.id + ': ' + pr.reason);
    c.gee.coefficients.forEach((v, i) => near(pr.model.coefficients[i], v, 1e-8, c.id + ' coefficient ' + i));
    near(Math.log(pr.effect.estimate), c.gee.coefficients[it], 1e-8, c.id + ' log ratio'); near(pr.test.p, c.geesmv.interaction.p, 1e-6, c.id + ' P');
    assert.equal(r.unit.n, new Set(d.subject).size, c.id + ': n is the subjects');
  }
});

test('the unit follows the design: subjects in holders that are the unit are refused by the models of each subject, and the area goes by holder', async () => {
  const subj = [], hold = [], grp = [], time = [], y = [];
  for (let h = 0; h < 6; h++) for (let s = 0; s < 2; s++) for (const t of [0, 1, 2]) { subj.push('s' + h + s); hold.push('h' + h); grp.push(h < 3 ? 'A' : 'B'); time.push(t); y.push(10 + h + s / 2 + t * (h < 3 ? 1 : 1.5) + (t === 1 ? 0.2 : 0)); }
  const sh = sheet([{ name: 'Subject', cells: subj, role: 'id' }, { name: 'Cage', cells: hold, role: 'holder' }, { name: 'Group', cells: grp, role: 'given' }, { name: 'Day', cells: time }, { name: 'Size (mm)', cells: y, role: 'measure' }],
    { together: true, reached: 'holder', readings: 'several' });
  for (const id of ['growth', 'loggrowth', 'geeslope']) { const b = build(id, sh, { designTime: 'Day' }); assert.equal(b.reason, 'g7_unit_is_holder', id); said(b); }
  const r = await run(build('auc', sh, { designTime: 'Day' })), pr = r.primary.result;
  assert.equal(pr.unit, 'holder'); assert.equal(r.unit.n, 6, 'n is the cages'); assert.equal(pr.counts.subjects, 12);
});

test('the holder models refuse when the unit of the design stands above the holder or is the start, naming the unit (G7-S1 rulings, STATS-DECISIONS.md)', () => {
  const hold = [], room = [], start = [], grp = [], y = [];
  for (let h = 0; h < 8; h++) for (let k = 0; k < 3; k++) { hold.push('c' + h); room.push('r' + Math.floor(h / 2)); start.push('d' + Math.floor(h / 2)); grp.push(h % 4 < 2 ? 'A' : 'B'); y.push(10 + h + k / 3); }
  const above = sheet([{ name: 'Cage', cells: hold, role: 'holder' }, { name: 'Room', cells: room, role: 'above' }, { name: 'Group', cells: grp, role: 'given' }, { name: 'Weight (g)', cells: y, role: 'measure' }],
    { together: true, reached: 'above' });
  const starts = sheet([{ name: 'Cage', cells: hold, role: 'holder' }, { name: 'Start day', cells: start, role: 'start' }, { name: 'Group', cells: grp, role: 'given' }, { name: 'Weight (g)', cells: y, role: 'measure' }],
    { together: true, reached: 'holder', startRepeat: true });
  for (const [sh, unit] of [[above, 'room'], [starts, 'start day']]) for (const id of ['holders', 'logholders']) {
    const b = build(id, sh); assert.equal(b.ok, false, id); assert.equal(b.reason, 'g7_unit_above_holder', id);
    assert.equal(said(b), `No test was run: in your design each ${unit} is the unit, and this model would count each holder as a unit; use the cluster summary, which takes one mean for each ${unit}.`);
  }
  /* the cluster summary takes the unit of the design */
  const c = build('cluster-summary', above); assert.equal(c.ok, true, c.reason); assert.equal(c.unit.n, 4);
  /* the list line names the unit */
  const T = { input: { kind: 'variables' } };
  assert.equal(L.reason('holders', T, { k: 2, many: 'mice', one: 'mouse', code: 'g7_unit_above_holder', ucol: 'Room' }, tr), 'Needs the holder to be the unit, and in your design each room is the unit.');
});

test('refusals in one sentence: no time, one reading each, one row per holder, not positive, not counts', () => {
  const d = AUC.get('7.2.auc.1').args;
  const sh = sheet([{ name: 'Subject', cells: d.subject, role: 'id' }, { name: 'Group', cells: d.group, role: 'given' }, { name: 'Time (h)', cells: d.time }, { name: 'Value', cells: d.value, role: 'measure' }]);
  let b = build('auc', sh); assert.equal(b.reason, 'g7_time_missing'); assert.match(said(b), /choose the column of the times first/);
  const once = sheet([{ name: 'Subject', cells: ['a', 'b', 'c', 'd'], role: 'id' }, { name: 'Group', cells: ['A', 'A', 'B', 'B'], role: 'given' }, { name: 'Time', cells: [0, 1, 0, 1] }, { name: 'Value', cells: [1, 2, 3, 4], role: 'measure' }]);
  b = build('growth', once, { designTime: 'Time' }); assert.equal(b.reason, 'g7_one_reading_each'); said(b);
  const flat = sheet([{ name: 'Cage', cells: ['c1', 'c2', 'c3', 'c4'], role: 'holder' }, { name: 'Group', cells: ['A', 'A', 'B', 'B'], role: 'given' }, { name: 'Value', cells: [1, 2, 3, 4], role: 'measure' }], { together: true, reached: 'holder' });
  b = build('cluster-summary', flat); assert.equal(b.reason, 'g7_no_clusters'); said(b);
  const neg = sheet([{ name: 'Subject', cells: ['a', 'a', 'b', 'b', 'c', 'c', 'd', 'd'], role: 'id' }, { name: 'Group', cells: ['A', 'A', 'A', 'A', 'B', 'B', 'B', 'B'], role: 'given' }, { name: 'Time', cells: [0, 1, 0, 1, 0, 1, 0, 1] }, { name: 'Value', cells: [1, 0, 2, 3, 4, 5, 6, 7], role: 'measure' }]);
  b = build('loggrowth', neg, { designTime: 'Time' }); assert.equal(b.reason, 'not_positive');
  const frac = sheet([{ name: 'Subject', cells: ['a', 'a', 'b', 'b', 'c', 'c', 'd', 'd'], role: 'id' }, { name: 'Group', cells: ['A', 'A', 'A', 'A', 'B', 'B', 'B', 'B'], role: 'given' }, { name: 'Time', cells: [0, 1, 0, 1, 0, 1, 0, 1] }, { name: 'Count', cells: [1, 2.5, 2, 3, 4, 5, 6, 7], role: 'measure' }]);
  b = build('geeslope', frac, { designTime: 'Time' }); assert.equal(b.reason, 'g7_not_counts'); said(b);
});

test('the list: a line for each reason, in the user\'s own words', () => {
  const T = { input: { kind: 'variables' } }, f = { k: 2, many: 'mice', one: 'mouse', code: '' };
  assert.equal(L.reason('auc', T, f, tr), 'Needs a group column, a column that names each mouse and a column of times; you choose the times when you choose this test.');
  assert.equal(L.reason('mixed-fallback-ladder', T, Object.assign({}, f, { k: 3 }), tr), 'Needs 2 groups, you have 3.');
  assert.equal(L.reason('growth', T, Object.assign({}, f, { code: 'g7_unit_is_holder' }), tr), 'Needs each mouse to be its own unit, and in your design the holders are the units.');
  assert.equal(L.reason('holders', T, f, tr), 'Needs a group column and a column for the cage, pot or other holder each mouse was in.');
});

/* ---- fix round 1 (10 Dec 2026): three reviews ---- */
/* the science reviewer's finding-1 sheet: 6 cages, one mouse of each group in each cage (the treatment given to each mouse), each mouse weighed 4 times */
function eachMouse(flags = {}, start = false, byCage = false) {
  const id = [], cage = [], g = [], y = [], day = []; let seed = 7; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 - 0.5; };
  for (let c = 0; c < 6; c++) { const ce = rnd() * 2; for (let m = 0; m < 2; m++) { const me = rnd() * 3; for (let k = 0; k < 4; k++) { id.push('m' + c + m); cage.push('c' + c); g.push((byCage ? c >= 3 : m) ? 'B' : 'A'); day.push('d' + Math.floor(c / 2)); y.push((10 + ce + me + (m ? 0.8 : 0) + rnd() * 0.3).toFixed(3)); } } }
  return sheet([{ name: 'Mouse', cells: id, role: 'id' }, { name: 'Cage', cells: cage, role: 'holder' }].concat(start ? [{ name: 'Start day', cells: day, role: 'start' }] : [],
    [{ name: 'Group', cells: g, role: 'given' }, { name: 'Weight (g)', cells: y, role: 'measure' }]), Object.assign({ together: true, reached: 'each', readings: 'several' }, flags));
}

test('fix 1: the holder models refuse several readings of each subject when the subject is the unit (finding-1 sheet), on the page words, the list line and the start-repeat route', () => {
  for (const id of ['holders', 'logholders']) {
    const b = build(id, eachMouse()); assert.equal(b.ok, false, id); assert.equal(b.reason, 'g7_readings_repeat', id);
    assert.equal(said(b), 'No test was run: each mouse has several rows here, and this model would count every reading as independent; use the cluster summary, which takes one mean for each mouse, or a model of the change over time.');
    /* the ids repeat even when the sheet does not say several readings */
    assert.equal(build(id, eachMouse({ readings: undefined })).reason, 'g7_readings_repeat', id + ': ids repeat');
    /* each start a full repeat of the experiment: the start is the unit, refused as above the holder */
    assert.equal(build(id, eachMouse({ startRepeat: true }, true)).reason, 'g7_unit_above_holder', id + ': start the unit');
    /* marked as repeats with no start column: the subject is the unit, and the readings repeat */
    assert.equal(build(id, eachMouse({ startRepeat: true })).reason, 'g7_readings_repeat', id + ': start-repeat with no start column');
  }
  const T = { input: { kind: 'variables' } };
  assert.equal(L.reason('holders', T, { k: 2, many: 'mice', one: 'mouse', code: 'g7_readings_repeat', ucol: 'Mouse' }, tr), 'Needs one row for each mouse, and yours have several; the cluster summary takes one mean for each.');
  /* the code has its own general words, used by no other code */
  const src = readFileSync(new URL('../source/web/engine-adapter.js', import.meta.url), 'utf8'), body = src.slice(src.indexOf('const REASON_WORDS'), src.indexOf('});', src.indexOf('const REASON_WORDS')));
  assert.equal((body.match(/^\s*g7_readings_repeat:/gm) || []).length, 1, 'one entry');
  const w = (body.match(/^\s*g7_readings_repeat: '([^']*)'/m) || [])[1]; assert.ok(w && body.split(`'${w}'`).length === 2, 'its words are its own');
  assert.equal(E.reasonWords('g7_readings_repeat', tr), w);
  /* the holder the unit (each cage one group), the mice read several times inside it: runs, and says so in the details */
  const ok = build('holders', eachMouse({ reached: 'holder' }, false, true)); assert.equal(ok.ok, true, ok.reason);
  assert.equal(ok.unit.design.subjectRepeats, true); assert.equal(ok.unit.design.subject, 'Mouse'); assert.equal(ok.unit.n, 6);
});

test('fix 1: with the holder the unit and several readings of each subject, the details say so (the holder still the unit)', async () => {
  const b = build('holders', eachMouse({ reached: 'holder' }, false, true)), r = await run(b);
  const p = { result: { data: { measure: 'Weight', unitShort: 'g' }, primary: r.primary, handover: { unit: r.unit }, planned: { alpha: 0.05 } } };
  const el = (t, a, ...k) => ({ t, a, k }), kv = rows => rows;
  const det = Reg.of('holders').details(p, { el, tr, trn: (k, a, m, v) => tr(k === 1 ? a : m, Object.assign({ n: k }, v)), kv });
  const row = det.test[1].find(q => q[0] === 'Readings of each mouse');
  assert.ok(row, JSON.stringify(det.test[1]));
  assert.equal(row[1], 'Several, each a row inside its cage; the cage is the unit');
});

test('fix 2: the "You chose" unit and n are the hand-over\'s own, the same as the engine result, for the cluster summary, ladder and area', async () => {
  const room = (() => { const hold = [], rm = [], grp = [], y = []; for (let h = 0; h < 8; h++) for (let k = 0; k < 3; k++) { hold.push('c' + h); rm.push('r' + Math.floor(h / 2)); grp.push(h % 4 < 2 ? 'A' : 'B'); y.push(10 + h + k / 3 + (h % 3) / 7); }
    return sheet([{ name: 'Cage', cells: hold, role: 'holder' }, { name: 'Room', cells: rm, role: 'above' }, { name: 'Group', cells: grp, role: 'given' }, { name: 'Weight (g)', cells: y, role: 'measure' }], { together: true, reached: 'above' }); })();
  const aucHeld = (() => { const subj = [], hold = [], grp = [], time = [], y = []; for (let h = 0; h < 6; h++) for (let s = 0; s < 2; s++) for (const t of [0, 1, 2]) { subj.push('s' + h + s); hold.push('h' + h); grp.push(h < 3 ? 'A' : 'B'); time.push(t); y.push(10 + h + s / 2 + t * (h < 3 ? 1 : 1.5) + (t === 1 ? 0.2 : 0)); }
    return sheet([{ name: 'Subject', cells: subj, role: 'id' }, { name: 'Cage', cells: hold, role: 'holder' }, { name: 'Group', cells: grp, role: 'given' }, { name: 'Day', cells: time }, { name: 'Size (mm)', cells: y, role: 'measure' }], { together: true, reached: 'holder', readings: 'several' }); })();
  const cases = [['cluster-summary', room, {}, 'Room', 4, 'rooms'], ['mixed-fallback-ladder', room, {}, 'Room', 4, 'rooms'], ['cluster-summary', eachMouse(), {}, 'Mouse', 12, 'mice'], ['auc', aucHeld, { designTime: 'Day' }, 'Cage', 6, 'cages']];
  /* the page's plural is the datasheet's (sheet.js plural); a stand-in here, sheet.js needs the page */
  const had = globalThis.TallySheet; globalThis.TallySheet = { plural: w => (w === 'mouse' ? 'mice' : w + 's') };
  for (const [id, sh, ch, name, n, many] of cases) {
    const arg = { cols: sh.cols, labels: sh.labels, chosen: Object.assign({ id, factors: 'one', k: 0 }, ch), options: {} };
    const u = H.g7Units(arg), r = await E.run(A, H.build(arg));
    assert.equal(u.column, name, id); assert.equal(u.n, n, id); assert.equal(r.unit.n, u.n, id + ': engine n'); assert.equal(r.unit.column, u.column, id + ': engine unit');
    assert.equal(u.per.reduce((a, q) => a + q.n, 0), n, id + ': per group adds up');
    /* the screen says the same unit and n */
    const fam = Reg.of(id), el = (t, a, ...k) => ({ t, a, k }), list = xs => xs.join(', ');
    const d = { rows: [], order: ['A', 'B'], groupCol: 'Group', measureCol: 'M', holder: 'Cage', idCol: 'Subject', times: [{ name: 'Day', numeric: true }], time: ch.designTime || '', summary: 'auc', units: u };
    const scr = fam.screen(d, { id }, { tr, trn: (k, a, b, v) => tr(k === 1 ? a : b, Object.assign({ n: k }, v)), el, list });
    const line = scr.checks.map(c => c[1]).join(' | ');
    assert.match(line, new RegExp(`${n} ${many}, `), id + ': ' + line);
    assert.match(scr.heads[2], new RegExp('^' + name + ':'), id);
  }
  globalThis.TallySheet = had;
});

test('fix 8: cleanPicks (project.js) drops a bad designSummary or designSlope and any pick under the cluster summary', async () => {
  /* project.js keeps cleanPicks inside the page module: its own lines are read and run here, as the file has them (pattern: stats-g3s5.test.mjs) */
  const vm = await import('node:vm'), src = readFileSync(new URL('../source/web/project.js', import.meta.url), 'utf8'), from = src.indexOf('  const PICK_BAD'), to = src.indexOf('  function cleanFigures');
  const clean = vm.runInNewContext(`const isRec = v => v !== null && typeof v === 'object' && !Array.isArray(v);\n${src.slice(from, to)}\ncleanPicks`);
  const plain = v => JSON.parse(JSON.stringify(v));
  assert.deepEqual(plain(clean({ auc: { designTime: 'Day', designSummary: 'maybe' }, growth: { designTime: 'Week', designSlope: 'x' }, 'cluster-summary': { designTime: 'Day' } })),
    { auc: { designTime: 'Day' }, growth: { designTime: 'Week' } });
  assert.equal(clean({ auc: { designSummary: 'maybe' }, growth: { designSlope: 'x' }, 'cluster-summary': { designSummary: 'auc' } }), null);
  assert.deepEqual(plain(clean({ auc: { designSummary: 'incremental' }, growth: { designSlope: 'no' } })), { auc: { designSummary: 'incremental' }, growth: { designSlope: 'no' } });
});

test('fix 9: the GEE notes read the engine\'s validated flag (negative binomial: checked against Tally alone) and say the line the other GEE screens say', () => {
  const lines = v => Reg.of('geeslope').noteLines({ T: 'geeslope', pr: { validated: v, checks: [] }, h: 'subject', unit: {}, g: {} }, tr);
  assert.ok(lines('selfOnly').includes('This form of the model is not checked against a reference tool.'));
  assert.ok(!lines('reference').some(l => /reference tool/.test(l)));
});
