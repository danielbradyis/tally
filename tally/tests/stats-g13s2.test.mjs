// Job stats-g13-s2 (11 Dec 2026): result screens for rows 13.12 (roc, auc_difference), 13.14 (decision_curve) and 13.15 (prediction_performance) of
// docs/STATS-PROGRESS.md, node part: the hand-over and the engine adapter's run of each test held against the references the engine tests of those rows
// read, and against the engine called directly on the same input; the unit is what the engine counts (one row per unit; rows that share a unit are refused,
// never pooled); the outcome's levels, the condition and the direction are the user's; refusals in words; the list, the chooser, the picks whitelist and
// the refusal words wired. References:
//   roc                      engine/results/test/refs-roc.json (scikit-learn 1.9.1; DeLong SE from a direct implementation)
//   auc_difference           docs/jobs/partly-finish/b/refs-13.12-r.json (R 4.3.3 pROC 1.18.5)
//   decision_curve           engine/results/test/refs-sb2.json dca (NumPy)
//   prediction_performance   engine/results/test/refs-sb11.json predperf (scikit-learn, statsmodels)
// The page part is tests/stats-g13s2-page.test.mjs. Run from tally/: node --test tests/stats-g13s2.test.mjs. MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { load } from '../engine/results/index.mjs';
const require = createRequire(import.meta.url);
const H = require('../source/web/handover.js');
const Reg = require('../source/web/families/registry.js');
const E = require('../source/web/engine-adapter.js');
const L = require('../source/web/test-list.js');
const C = require('../source/web/test-chooser.js');
const A = await load();
const json = p => JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8'));
const ROC = json('../engine/results/test/refs-roc.json').cases;
const DELONG = json('../docs/jobs/partly-finish/b/refs-13.12-r.json').datasets;
const DCA = json('../engine/results/test/refs-sb2.json').dca;
const PP = json('../engine/results/test/refs-sb11.json').predperf;
const tr = (s, v) => String(s).replace(/\{(\w+)\}/g, (m, k) => (v && k in v ? String(v[k]) : m));
const near = (got, want, tol, what) => assert.ok(Number.isFinite(got) && Math.abs(got - want) <= tol * Math.max(1, Math.abs(want)), `${what}: ${got} against ${want}`);
const plain = v => JSON.parse(JSON.stringify(v));
const IDS = ['roc', 'auc_difference', 'decision_curve', 'prediction_performance'];
const LONG = { layout: 'long', differs: 'given', together: false };
const ids = (n, p = 'S') => Array.from({ length: n }, (_, i) => p + String(i + 1).padStart(3, '0'));
const build = (s, chosen = {}) => H.build({ cols: s.cols, labels: { cols: s.roles, sheet: s.sheet }, chosen: Object.assign({ id: s.id, factors: 'one', k: 0 }, s.picks || {}, chosen), options: { order: [] }, engine: A });
const run = async b => { assert.equal(b.ok, true, b.reason + ' ' + JSON.stringify(b.detail || '')); const r = await E.run(A, b); assert.equal(r.ok, true, r.reason); assert.equal(r.primary.result.ok, true, r.primary.result.reason); return plain(r); };
const said = (b, re) => { assert.equal(b.ok, false); const w = E.stopWords(b, tr, { one: 'subject', many: 'subjects' }); assert.ok(/^No test was run: /.test(w) && !/_|undefined/.test(w), w); assert.match(w, re); };

/* ---- sheets ---- */
const CASE = 'case', CONTROL = 'control';
/* a score column and a two-word outcome, one row per unit: the reference's positives first, then its negatives */
function rocSheet(pos, neg, { direction = 'higher', repeat = false, status = null, blank = false } = {}) {
  const score = pos.concat(neg).map(String), out = pos.map(() => CASE).concat(neg.map(() => CONTROL)), id = ids(score.length); if (repeat) id[1] = id[0];
  if (status) status(out); if (blank) score[2] = '';
  return { id: 'roc', cols: [{ name: 'Subject', cells: id }, { name: 'Marker', cells: score }, { name: 'Status', cells: out }], roles: [{ role: 'id' }, { role: 'none' }, { role: 'measure', sort: 'category' }],
    sheet: Object.assign({}, LONG), picks: { scoreColumns: ['Marker'], scorePositive: CASE, scoreDirection: direction } };
}
/* two scores on the same rows and the outcome of a pROC reference (1 = the condition) */
function twoSheet(d, { repeat = false, blank2 = -1 } = {}) {
  const n = d.outcome.length, id = ids(n); if (repeat) id[1] = id[0];
  const s2 = d.score2.map(String); if (blank2 >= 0) s2[blank2] = '';
  return { id: 'auc_difference', cols: [{ name: 'Subject', cells: id }, { name: 'Old test', cells: d.score1.map(String) }, { name: 'New test', cells: s2 }, { name: 'Status', cells: d.outcome.map(v => (v === 1 ? CASE : CONTROL)) }],
    roles: [{ role: 'id' }, { role: 'none' }, { role: 'none' }, { role: 'measure', sort: 'category' }], sheet: Object.assign({}, LONG), picks: { scoreColumns: ['Old test', 'New test'], scorePositive: CASE, scoreDirection: 'higher' } };
}
/* a yes-or-no outcome and a risk, one row per unit */
function riskSheet(id, y, p, { repeat = false, noId = false } = {}) {
  const u = ids(y.length); if (repeat) u[1] = u[0];
  const cols = (noId ? [] : [{ name: 'Subject', cells: u }]).concat([{ name: 'Risk', cells: p.map(String) }, { name: 'Event', cells: y.map(v => (v ? 'yes' : 'no')) }]);
  return { id, cols, roles: (noId ? [] : [{ role: 'id' }]).concat([{ role: 'none' }, { role: 'measure', sort: 'yesno' }]), sheet: Object.assign({}, LONG), picks: { riskColumn: 'Risk' } };
}

/* ---- 13.12 roc ---- */
const rocCases = Object.entries(ROC).filter(([, c]) => Array.isArray(c.pos) && Array.isArray(c.neg) && c.pos.length >= 2 && c.neg.length >= 2 && Number.isFinite(c.se) && c.se > 0 && Array.isArray(c.ci));
test('13.12 roc: the area, DeLong standard error, interval and P of the reference (scikit-learn; ties one half); the page path equals the engine; n per outcome kept', async () => {
  assert.ok(rocCases.length >= 5, 'cases');
  for (const [name, c] of rocCases) {
    const b = build(rocSheet(c.pos, c.neg, { direction: c.direction })), r = await run(b), e = r.primary.result.effect;
    near(e.estimate, c.auc, 1e-9, name + ' auc'); near(e.se, c.se, 1e-9, name + ' se'); near(e.ci[0], c.ci[0], 1e-9, name + ' ci low'); near(e.ci[1], c.ci[1], 1e-9, name + ' ci high');
    /* refs-roc.json's rank_p is the normal approximation; the engine gives the exact P for no ties with both classes under 50 and keeps the normal one as pNormal (the exact P is checked against scipy below) */
    const rt = r.primary.result.rankTest; near(rt.pNormal !== undefined ? rt.pNormal : rt.p, c.rank_p, 1e-9, name + ' rank P (normal approximation)');
    assert.deepEqual(r.primary.result, plain(A.roc(b.input, b.options)), name + ': the page path equals the engine');
    assert.deepEqual(b.unit.design.counts, { positive: c.pos.length, negative: c.neg.length }, name + ' n per outcome'); assert.equal(b.unit.n, c.pos.length + c.neg.length);
  }
});
test('13.12 roc: ties between the two outcomes count one half (the reference with ties); a direction of lower reads the scores the other way and is never chosen from the data', async () => {
  const c = ROC.ties_five_point_25_35; assert.ok(c);
  const r = await run(build(rocSheet(c.pos, c.neg, { direction: c.direction })));
  near(r.primary.result.effect.estimate, c.auc, 1e-9, 'auc with ties');
  const lo = ROC.lower_points_to_positive_20_25, rl = await run(build(rocSheet(lo.pos, lo.neg, { direction: 'lower' })));
  near(rl.primary.result.effect.estimate, lo.auc, 1e-9, 'lower points to the condition');
  const wrong = await run(build(rocSheet(lo.pos, lo.neg, { direction: 'higher' })));
  near(wrong.primary.result.effect.estimate + rl.primary.result.effect.estimate, 1, 1e-9, 'the other direction gives 1 minus the area; Tally does not flip it to suit the data');
});
test('13.12 roc: the condition, the direction and the score are the user\'s: each missing one is refused in words, the level named; outcome of more than two values or one only is refused', () => {
  const c = ROC.no_ties_30_40, s = rocSheet(c.pos, c.neg);
  said(build(s, { scoreDirection: undefined }), /higher or a lower score/); assert.equal(build(s, { scoreDirection: 'up' }).reason, 'dx_direction_missing');
  said(build(s, { scorePositive: undefined }), /which outcome is the condition/);
  const b = build(s, { scorePositive: 'sick' }); assert.equal(b.reason, 'dx_positive_not_present'); said(b, /"sick", chosen as the condition, does not appear/);
  said(build(s, { scoreColumns: [] }), /choose the column of scores/);
  const three = rocSheet(c.pos, c.neg, { status: o => { o[0] = 'unsure'; } }); const t3 = build(three); assert.equal(t3.reason, 'dx_outcome_levels'); said(t3, /outcome has 3 different values/);
  const one = rocSheet(c.pos, c.neg, { status: o => o.fill(CASE) }); const o1 = build(one); assert.equal(o1.reason, 'dx_one_class'); said(o1, /every row has the outcome "case"/);
  const clash = rocSheet(c.pos, c.neg, { status: o => { o[0] = 'Case'; } }); assert.equal(build(clash).reason, 'names_differ_only_in_case');
  assert.equal(build(s, { scoreColumns: ['Status'] }).reason, 'design_roles_repeat');
});
test('13.12 roc: rows that share a unit are refused, never pooled; with no id column each row is a unit and the hand-over says it was assumed; a blank score leaves the row out and counts it', () => {
  const c = ROC.no_ties_30_40, n = c.pos.length + c.neg.length;
  const rep = build(rocSheet(c.pos, c.neg, { repeat: true })); assert.equal(rep.reason, 'dx_rows_share_units'); assert.equal(rep.detail.column, 'Subject'); said(rep, /some subjects have more than one row in Subject/);
  const s = rocSheet(c.pos, c.neg); s.cols.shift(); s.roles.shift(); const noId = build(s); assert.equal(noId.ok, true, noId.reason); assert.equal(noId.unit.column, null); assert.equal(noId.unit.design.assumed, true); assert.equal(noId.unit.n, n);
  const gap = build(rocSheet(c.pos, c.neg, { blank: true })); assert.equal(gap.ok, true); assert.equal(gap.unit.n, n - 1, 'the row with no score is left out'); assert.ok(gap.unit.rows === n - 1);
  assert.ok(gap.notes.some(x => x.code === 'left_out_not_passed_to_the_test'), JSON.stringify(gap.notes));
});
test('13.12 roc: every score the same, caught by the engine and mapped to words', async () => {
  const sp = rocSheet([3, 3, 3], [3, 3]); const b = build(sp); assert.equal(b.ok, true);
  const r = await E.run(A, b); assert.equal(r.primary.result.ok, false); assert.equal(r.primary.result.reason, 'dx_scores_no_spread');
  assert.match(E.reasonSentence(r.primary.result.reason, tr, { one: 'subject', many: 'subjects' }), /every value of a score is the same/);
});

/* ---- 13.12 auc_difference ---- */
test('13.12 auc_difference: DeLong\'s paired difference of the reference (pROC): both areas, difference, z, P and interval; each score\'s own curve and area from the engine; the page path equals the engine', async () => {
  for (const [name, d] of Object.entries(DELONG)) {
    const b = build(twoSheet(d.data)), r = await run(b), q = r.primary.result;
    near(q.auc[0], d.auc1, 1e-10, name + ' auc1'); near(q.auc[1], d.auc2, 1e-10, name + ' auc2'); near(q.difference, d.paired.difference, 1e-10, name + ' difference');
    near(q.z, d.paired.z, 1e-9, name + ' z'); near(q.p, d.paired.p, 1e-9, name + ' P'); near(q.ci[0], d.paired.ci[0], 1e-9, name + ' ci low'); near(q.ci[1], d.paired.ci[1], 1e-9, name + ' ci high');
    assert.deepEqual(q.rocs.map(x => x.effect.estimate), q.auc, name + ': each curve\'s area is the difference\'s area');
    const direct = plain(A.auc_difference(b.input, b.options)); assert.deepEqual(Object.assign({}, q, { rocs: undefined }), Object.assign({}, direct, { rocs: undefined }), name + ': equals the engine');
    assert.equal(b.unit.n, d.data.outcome.length); assert.deepEqual(b.input.units, ids(d.data.outcome.length), 'unit names given to the engine, which checks them');
  }
});
test('13.12 auc_difference: two scores need two different columns, each on the same rows; a row missing either score is left out of both; rows sharing a unit refused; engine refusals in words', async () => {
  const d = DELONG.ties40.data, n = d.outcome.length;
  said(build(twoSheet(d), { scoreColumns: ['Old test'] }), /choose the column of scores \(two columns/);
  assert.equal(build(twoSheet(d), { scoreColumns: ['Old test', 'Old test'] }).reason, 'design_roles_repeat');
  const gap = build(twoSheet(d, { blank2: 3 })); assert.equal(gap.ok, true); assert.equal(gap.unit.n, n - 1); assert.equal(gap.input.score1.length, n - 1, 'the first score loses the row too'); assert.equal(gap.input.score2.length, n - 1);
  assert.equal(build(twoSheet(d, { repeat: true })).reason, 'dx_rows_share_units');
  const same = twoSheet(d); same.cols[2].cells = same.cols[1].cells.slice(); const r = await E.run(A, build(same));
  assert.equal(r.primary.result.ok, false); assert.equal(r.primary.result.reason, 'dx_difference_no_spread');
  const f = Reg.of('auc_difference'); assert.equal(f.fits('auc_difference', { score1: [1], score2: [1], outcome: [1] }), null); assert.equal(f.fits('auc_difference', [1]), 'test_not_in_adapter');
});

/* ---- 13.14 decision_curve ---- */
test('13.14 decision_curve: net benefit of the model and of treating everyone at the reference thresholds (NumPy); treating no one 0; prevalence the sample\'s; the page path equals the engine', async () => {
  const b = build(riskSheet('decision_curve', DCA.outcome, DCA.risk)), r = await run(b), q = r.primary.result;
  for (let i = 0; i < DCA.thresholds.length; i++) {
    const row = q.curve.find(x => Math.abs(x.threshold - DCA.thresholds[i]) < 1e-12); assert.ok(row, 'threshold ' + DCA.thresholds[i]);
    near(row.netBenefit, DCA.rows[i].nb, 1e-12, 'nb at ' + DCA.thresholds[i]); near(row.treatAll, DCA.rows[i].all, 1e-12, 'treat all at ' + DCA.thresholds[i]); assert.equal(row.treatNone, 0);
  }
  assert.equal(q.curve.length, 99, 'thresholds 1% to 99% by 1%'); near(q.prevalence, DCA.outcome.filter(Boolean).length / DCA.outcome.length, 1e-15, 'prevalence');
  assert.deepEqual(q, plain(A.decision_curve(b.input, b.options)), 'the page path equals the engine'); assert.deepEqual(b.unit.design.counts, { positive: DCA.outcome.filter(Boolean).length, negative: DCA.outcome.filter(v => !v).length });
});
test('13.14 decision_curve: a risk that is a percentage is refused (never rescaled); one outcome only, rows sharing a unit and a risk column not chosen refused in words', async () => {
  const pc = riskSheet('decision_curve', DCA.outcome, DCA.risk.map(v => v * 100)), r = await E.run(A, build(pc));
  assert.equal(r.primary.result.ok, false); assert.equal(r.primary.result.reason, 'dx_risk_range'); assert.match(E.reasonSentence('dx_risk_range', tr, {}), /not a percentage/);
  const one = build(riskSheet('decision_curve', DCA.outcome.map(() => 1), DCA.risk)); assert.equal(one.reason, 'dx_one_class');
  assert.equal(build(riskSheet('decision_curve', DCA.outcome, DCA.risk, { repeat: true })).reason, 'dx_rows_share_units');
  said(build(riskSheet('decision_curve', DCA.outcome, DCA.risk), { riskColumn: undefined }), /choose the column of predicted risks/);
  const bad = riskSheet('decision_curve', DCA.outcome, DCA.risk); bad.cols[2].cells[0] = 'maybe'; assert.equal(build(bad).reason, 'values_not_yes_or_no');
});

/* ---- 13.15 prediction_performance ---- */
test('13.15 prediction_performance: C statistic and its standard error, Brier score, calibration in the large, slope and observed / expected of the reference; the page path equals the engine; groups and the smoothed curve kept', async () => {
  const b = build(riskSheet('prediction_performance', PP.y, PP.p)), r = await run(b), q = r.primary.result;
  near(q.cStatistic.estimate, PP.auc, 1e-8, 'c'); near(q.cStatistic.se, PP.aucSe, 1e-8, 'c se'); near(q.brier.score, PP.brier, 1e-8, 'brier');
  near(q.calibrationInTheLarge.estimate, PP.citl, 1e-8, 'citl'); near(q.calibrationInTheLarge.se, PP.citlSe, 1e-8, 'citl se'); near(q.calibrationSlope.estimate, PP.slope, 1e-8, 'slope'); near(q.calibrationSlope.se, PP.slopeSe, 1e-8, 'slope se');
  near(q.calibrationInTheLarge.observedExpected, PP.oe, 1e-8, 'o/e');
  assert.equal(q.groups.reduce((s, g) => s + g.n, 0), PP.y.length, 'each row in one calibration group'); assert.ok(q.smoothCalibration && (q.smoothCalibration.curve || q.smoothCalibration.reason));
  assert.deepEqual(q, plain(A.prediction_performance(b.input, b.options)), 'the page path equals the engine'); assert.equal(b.options.level, 0.95);
});
test('13.15 prediction_performance: a risk of exactly 0 or 1 is refused in words; every risk equal gives no slope; one outcome only refused; no id column says each row was taken as a unit', async () => {
  const edge = riskSheet('prediction_performance', PP.y, PP.p.map((v, i) => (i === 0 ? 1 : v))), r = await E.run(A, build(edge));
  assert.equal(r.primary.result.ok, false); assert.equal(r.primary.result.reason, 'dx_risk_open'); assert.match(E.reasonSentence('dx_risk_open', tr, {}), /strictly between 0 and 1/);
  const flat = await run(build(riskSheet('prediction_performance', PP.y, PP.p.map(() => 0.4)))); assert.equal(flat.primary.result.calibrationSlope.estimate, null);
  assert.equal(build(riskSheet('prediction_performance', PP.y.map(() => 0), PP.p)).reason, 'dx_one_class');
  const b = build(riskSheet('prediction_performance', PP.y, PP.p, { noId: true })); assert.equal(b.ok, true); assert.equal(b.unit.design.assumed, true); assert.equal(b.unit.column, null);
  const rr = await run(b); assert.ok(rr.primary.result.ok);
});

/* ---- wiring ---- */
test('the four tests: registered, chosen from the list only, in the chooser and the tester ids, with list words and no line with the word block', () => {
  require('../tools/session-tester/choice.js'); const T = globalThis.TrialChoice;
  for (const id of IDS) {
    assert.ok(Reg.of(id), id); assert.equal(Reg.of(id).listOnly, true, id + ' listOnly');
    assert.ok(C.BUILT.has(id), id + ' chooser'); assert.ok(T.BUILT.has(id), id + ' tester');
    assert.ok(L.ORDER.includes(id), id + ' order'); assert.equal(L.WORDS[id].length, 3);
    for (const w of L.WORDS[id]) assert.doesNotMatch(w, /\bblock|plant|patient|mouse|mice\b/i, w);
  }
});
test('every new refusal code has its own words, once in REASON_WORDS', () => {
  const src = readFileSync(new URL('../source/web/engine-adapter.js', import.meta.url), 'utf8');
  const codes = ['dx_scores_missing', 'dx_risk_missing', 'dx_direction_missing', 'dx_positive_missing', 'dx_positive_not_present', 'dx_outcome_levels', 'dx_one_class', 'dx_rows_share_units', 'dx_no_rows', 'dx_scores_no_spread',
    'dx_scores_not_numbers', 'dx_missing_values', 'dx_too_few_per_class', 'dx_difference_no_spread', 'dx_risk_range', 'dx_risk_open', 'dx_not_yes_no', 'dx_separation', 'dx_not_converged', 'dx_too_large'];
  for (const c of codes) {
    assert.equal((src.match(new RegExp('^\\s*' + c + ': ', 'gm')) || []).length, 1, c + ' once');
    const w = E.reasonSentence(c, tr, { one: 'subject', many: 'subjects' }); assert.match(w, /^No test was run: /, c); assert.doesNotMatch(w, /_|\{|undefined/, c);
  }
});
test('picks whitelist (project.js cleanPicks): the score columns (at most 2 names), the condition (text), the direction (two words) and the risk column kept; anything else dropped', () => {
  const src = readFileSync(new URL('../source/web/project.js', import.meta.url), 'utf8'), from = src.indexOf('  const PICK_BAD'), to = src.indexOf('  function cleanFigures');
  const clean = vm.runInNewContext(`const isRec = v => v !== null && typeof v === 'object' && !Array.isArray(v);\n${src.slice(from, to)}\ncleanPicks`);
  assert.deepEqual(plain(clean({ roc: { scoreColumns: ['Marker'], scorePositive: 'case', scoreDirection: 'lower', extra: 1 } })), { roc: { scoreColumns: ['Marker'], scorePositive: 'case', scoreDirection: 'lower' } });
  assert.deepEqual(plain(clean({ decision_curve: { riskColumn: 'Risk' } })), { decision_curve: { riskColumn: 'Risk' } });
  assert.equal(clean({ roc: { scoreColumns: ['a', 'b', 'c'] } }), null); assert.equal(clean({ roc: { scoreColumns: 'Marker' } }), null); assert.equal(clean({ roc: { scoreColumns: [1] } }), null);
  assert.equal(clean({ roc: { scoreDirection: 'up' } }), null); assert.equal(clean({ roc: { scorePositive: '   ' } }), null); assert.equal(clean({ roc: { scorePositive: 'x'.repeat(201) } }), null);
  assert.equal(clean({ roc: { riskColumn: '' } }), null); assert.equal(clean({ 'roc-x': { riskColumn: 'Risk' } }), null);
});
test('the engine adapter keeps the page path for every id: the family fits only its own input shape', () => {
  assert.equal(Reg.of('roc').fits('roc', [{ name: 'a', values: [1] }, { name: 'b', values: ['x'] }]), null); assert.equal(Reg.of('roc').fits('roc', { outcome: [] }), 'test_not_in_adapter');
  for (const id of ['decision_curve', 'prediction_performance']) { assert.equal(Reg.of(id).fits(id, { outcome: [1], risk: [0.5] }), null); assert.equal(Reg.of(id).fits(id, { outcome: [1] }), 'test_not_in_adapter'); }
});

/* ---- phase 2 fixes of the science and code reviews (11 Dec 2026) ---- */
const kitOf = (r, b) => ({ tr, R: () => ({ primary: r.primary, unit: b.unit, input: r.input }), row: (k, v) => [k, v], bound: s => s, fmtP: v => 'P = ' + Number(v).toPrecision(3), rich: s => s });
const ctx = { measures: [{ name: 'Status', key: 'm' }], one: 'subject', many: 'subjects' };
const textOf = (id, r, b) => { const d = Reg.of(id).reportDoc, k = kitOf(r, b), res = d.results(ctx, k); return res.paragraphs[0] + ' ' + d.effectRows(ctx, k).map(x => x.join(' ')).join(' '); };
test('fix 1: "scores run the other way" only when the whole 95% CI is below 0.5; otherwise "below 0.5; the 95% CI includes 0.5"', async () => {
  const c = ROC.no_ties_30_40, b = build(rocSheet(c.pos, c.neg)), r = await run(b), q = plain(r);
  q.primary.result.effect.estimate = 0.45; q.primary.result.effect.ci = [0.3, 0.6];
  const t = textOf('roc', q, b); assert.match(t, /below 0\.5; the 95% CI includes 0\.5/); assert.doesNotMatch(t, /other way/);
  q.primary.result.effect.ci = [0.2, 0.4]; const u = textOf('roc', q, b); assert.match(u, /scores run the other way from the one chosen/); assert.doesNotMatch(u, /includes 0\.5/);
});
test('fix 2: "counting ties as half" only when the data have ties between the outcomes', async () => {
  const t = ROC.ties_five_point_25_35, n = ROC.no_ties_30_40;
  const bt = build(rocSheet(t.pos, t.neg)), rt = await run(bt), bn = build(rocSheet(n.pos, n.neg)), rn = await run(bn);
  assert.match(textOf('roc', rt, bt), /counting ties as half/); assert.doesNotMatch(textOf('roc', rn, bn), /counting ties as half/);
  const d = Reg.of('roc').reportDoc, tl = d.testRow(ctx, kitOf(rt, bt)); assert.match(tl, /ties one half/);
});
test('fix 3: the headline P is the rank test of no difference between the outcomes, two-sided; a P and a DeLong CI that disagree about 0.5 are named together', async () => {
  const c = ROC.no_ties_30_40, b = build(rocSheet(c.pos, c.neg)), r = await run(b), q = plain(r);
  assert.equal(q.primary.result.rankTest.sided, 'two');
  const t = textOf('roc', q, b); assert.match(t, /Rank test of no difference between the outcomes/); assert.match(t, /two-sided/); assert.doesNotMatch(t, /Test of an area of 0\.5|Rank test of an area/);
  q.primary.result.rankTest.p = 0.01; q.primary.result.effect.ci = [0.45, 0.7];
  assert.match(textOf('roc', q, b), /P value says the outcomes differ, but the 95% CI includes 0\.5/);
  q.primary.result.rankTest.p = 0.4; q.primary.result.effect.ci = [0.55, 0.9];
  assert.match(textOf('roc', q, b), /P value does not show a difference, but the 95% CI excludes 0\.5/);
});
test('fix 4: more than 3 threshold ranges say how many more; the percent signs go through tr()', async () => {
  const b = build(riskSheet('decision_curve', DCA.outcome, DCA.risk)), r = plain(await run(b));
  r.primary.result.curve = r.primary.result.curve.map((x, i) => Object.assign({}, x, { netBenefit: i % 4 < 2 ? 1 : -1, treatAll: 0 }));
  const t = textOf('decision_curve', r, b); assert.match(t, /and \d+ more ranges/);
  const src = readFileSync(new URL('../source/web/families/diagnostic.js', import.meta.url), 'utf8'); assert.doesNotMatch(src, /'% to '/);
});
test('fix 5: the refusal of a risk of 0 or 1 names the cause; the calibration caution asks 100 at least, about 200 for a curve', async () => {
  assert.match(E.reasonSentence('dx_risk_open', tr, {}), /exactly 0 or 1, for example one rounded to 0 or 1/);
  const b = build(riskSheet('prediction_performance', PP.y, PP.p)), r = plain(await run(b));
  r.primary.result.events = 50; assert.match(textOf('prediction_performance', r, b), /at least 100; about 200 for a calibration curve/);
});
test('fix 6: the condition may be up to 200 characters; two score slots are kept by position (a blank first slot stays blank); the condition select points at the outcome-levels problem', () => {
  const src = readFileSync(new URL('../source/web/project.js', import.meta.url), 'utf8'), from = src.indexOf('  const PICK_BAD'), to = src.indexOf('  function cleanFigures');
  const clean = vm.runInNewContext(`const isRec = v => v !== null && typeof v === 'object' && !Array.isArray(v);\n${src.slice(from, to)}\ncleanPicks`);
  assert.ok(clean({ roc: { scorePositive: 'x'.repeat(200) } })); assert.equal(clean({ roc: { scorePositive: 'x'.repeat(201) } }), null);
  assert.deepEqual(plain(clean({ auc_difference: { scoreColumns: ['', 'New test'] } })), { auc_difference: { scoreColumns: ['', 'New test'] } });
  const el = (tag, attrs, ...kids) => ({ tag, attrs: attrs || {}, kids: kids.flat(Infinity) }), find = (n, f, out = []) => { if (n && typeof n === 'object') { if (f(n)) out.push(n); (n.kids || []).forEach(k => find(k, f, out)); } return out; };
  const d = { rows: [{ row: 0, id: '1', value: 'a', mark: null }, { row: 1, id: '2', value: 'b', mark: null }, { row: 2, id: '3', value: 'c', mark: null }], measureCol: 'Status', unitCol: '', chosen: ['New test'], slots: ['', 'New test'], positive: '', direction: '', levels: ['a', 'b', 'c'],
    factors: [{ name: 'Old test', levels: ['1', '2'], numeric: true, spread: true }, { name: 'New test', levels: ['1', '2'], numeric: true, spread: true }] };
  const sc = Reg.of('auc_difference').screen(d, { id: 'auc_difference' }, { tr, el, PL: () => ({ subj: () => ({ one: 'subject', many: 'subjects' }) }) });
  let saved = null; const tree = sc.more(x => { saved = x; });
  const sels = find(tree, n => n.tag === 'select' && n.attrs['data-field'] === 'scoreColumns'); assert.equal(sels.length, 2);
  const stub = v => ({ value: v }), pair = [stub(''), stub('New test')];
  sels[1].attrs.onchange({ currentTarget: Object.assign(pair[1], { closest: () => ({ querySelectorAll: () => pair }) }) });
  assert.deepEqual(saved, { scoreColumns: ['', 'New test'] }, 'second slot picked first stays second');
  const pos = find(tree, n => n.tag === 'select' && n.attrs['data-field'] === 'scorePositive')[0]; assert.ok(pos.attrs['aria-describedby'], 'the general problem (three outcomes) is named at the condition');
});

/* ---- phase 2: the independent references of this job (docs/jobs/g13-s2/make_refs_g13s2.py: numpy, scipy, scikit-learn, statsmodels; engine answers saved first) ---- */
const G = json('../docs/jobs/g13-s2/refs-g13s2.json'), GI = json('../docs/jobs/g13-s2/inputs-g13s2.json');
test('phase 2 references: roc, the paired difference, the decision curve and the performance pack through the page path equal the independent Python values', async () => {
  for (const [k, c] of Object.entries(GI.roc)) {
    const r = (await run(build(rocSheet(c.pos, c.neg, { direction: c.direction })))).primary.result, g = G.roc[k];
    near(r.effect.estimate, g.auc, 1e-9, k + ' auc'); near(r.effect.se, g.se, 1e-9, k + ' se'); near(r.effect.ci[0], g.ci[0], 1e-9, k + ' ci0'); near(r.effect.ci[1], g.ci[1], 1e-9, k + ' ci1'); near(r.rankTest.p, g.rank_p, 1e-9, k + ' rank P (scipy)');
    assert.equal(r.checks[0].outcome === 'ties_present', g.ties, k + ' ties');
  }
  for (const [k, d] of Object.entries(GI.auc_difference)) {
    const r = (await run(build(twoSheet(d)))).primary.result, g = G.auc_difference[k];
    near(r.difference, g.difference, 1e-9, k + ' d'); near(r.z, g.z, 1e-9, k + ' z'); near(r.p, g.p, 1e-9, k + ' p'); near(r.ci[0], g.ci[0], 1e-9, k + ' ci0'); near(r.ci[1], g.ci[1], 1e-9, k + ' ci1'); near(r.covariance, g.covariance, 1e-9, k + ' cov');
  }
  const dq = (await run(build(riskSheet('decision_curve', GI.decision_curve.outcome, GI.decision_curve.risk)))).primary.result;
  dq.curve.forEach((x, i) => { near(x.netBenefit, G.decision_curve.rows[i].nb, 1e-12, 'nb ' + i); near(x.treatAll, G.decision_curve.rows[i].all, 1e-12, 'all ' + i); });
  const pq = (await run(build(riskSheet('prediction_performance', GI.prediction_performance.outcome, GI.prediction_performance.risk)))).primary.result, g = G.prediction_performance;
  near(pq.cStatistic.estimate, g.auc, 1e-9, 'c'); near(pq.cStatistic.se, g.auc_se, 1e-9, 'c se'); near(pq.brier.score, g.brier, 1e-9, 'brier'); near(pq.calibrationInTheLarge.estimate, g.citl, 1e-7, 'citl'); near(pq.calibrationInTheLarge.se, g.citl_se, 1e-7, 'citl se');
  near(pq.calibrationSlope.estimate, g.slope, 1e-7, 'slope'); near(pq.calibrationSlope.se, g.slope_se, 1e-7, 'slope se'); near(pq.calibrationInTheLarge.observedExpected, g.oe, 1e-9, 'oe');
});
