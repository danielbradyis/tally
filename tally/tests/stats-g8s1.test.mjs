// Job stats-g8-s1 (10 Dec 2026): the screens of rows 8.1 (linear regression), 8.4 (partial and semi-partial correlation) and 8.13 (the Tweedie
// model), node part: the hand-over of the columns picked on the "You chose" page (handover.js modelFamily) and the engine adapter's run of each,
// held against the engine's stored reference values (tests/stats-g8s1-data.mjs: R lm and confint; statsmodels partial correlations; statsmodels
// Tweedie GLM), the model chosen before the run (the outcome, the predictors, the columns allowed for, the variance power), the unit said to the
// engine, every refusal in one sentence, the list's words (never "block") and the picks whitelist. The page part is tests/stats-g8s1-page.test.mjs.
// Run from tally/: node --test tests/stats-g8s1.test.mjs. MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { load } from '../engine/results/index.mjs';
import { REF, lineSheet, partialSheet, tweedieSheet, sig } from './stats-g8s1-data.mjs';
const require = createRequire(import.meta.url);
const H = require('../source/web/handover.js');
const Reg = require('../source/web/families/registry.js');
require('../source/web/families/models.js');
const E = require('../source/web/engine-adapter.js');
const L = require('../source/web/test-list.js');
const C = require('../source/web/test-chooser.js');
const A = await load();
const EM = String.fromCharCode(0x2014);   /* the long dash the project never uses */
const tr0 = (s, v) => String(s).replace(/\{(\w+)\}/g, (m, k) => (v && k in v ? String(v[k]) : m)), tr = tr0;
const IDS = ['regression', 'partial_correlation', 'tweedie'];
const close = (got, want, tol, what) => assert.ok(Number.isFinite(got) && Math.abs(got - want) <= tol, `${what}: got ${got}, want ${want}`);
const rel = (got, want, r, what) => close(got, want, 1e-12 + r * Math.abs(want), what);

/* the choice as the "You chose" page keeps it (result.js choiceFor: the picks on the test's choice) */
const build = (sh, picks) => H.build({ cols: sh.cols, labels: { cols: sh.roles, sheet: sh.sheet }, chosen: Object.assign({ id: sh.id, factors: 'one', k: 0 }, picks), options: {} });
const run = async b => { assert.equal(b.ok, true, b.reason); const r = await E.run(A, b); assert.equal(r.ok, true, r.reason); return r; };
const said = b => { const w = E.stopWords(b, tr, { one: 'plant', many: 'plants' }); assert.ok(/^No test was run: .*\.$/.test(w) && !/_|undefined/.test(w) && !w.includes(EM), w); return w; };

test('registry: the three tests are one listOnly family, each its engine id, on the list with three lines each, and the chooser knows them', () => {
  for (const id of IDS) {
    assert.equal(Reg.of(id).id, 'models', id);
    assert.equal(Reg.of(id).listOnly, true, id + ': never set against Tally\'s choice');
    assert.equal(typeof A[id], 'function', id + ' is an engine id');
    assert.ok(L.ORDER.includes(id), id + ' on the list');
    assert.equal(L.WORDS[id].length, 3, id + ' has its three lines');
    assert.ok(C.BUILT.has(id), id + ' in the chooser');
  }
  assert.deepEqual(L.GROUPS.find(g => g[0] === 'an outcome and the columns chosen with it')[1], IDS);
});

test('8.1 linear regression: the outcome on the predictor picked, slope, intercept, intervals, R², t and P as R lm and confint', async () => {
  for (const c of [REF.line, REF.line3]) {
    const sh = lineSheet(c), r = await run(build(sh, { modelPredictors: [sh.predictor] })), pr = r.primary.result;
    assert.equal(r.primary.test, 'regression'); assert.equal(pr.ok, true, pr.reason); assert.equal(pr.analysis, 'regression');
    rel(pr.intercept.estimate, c.lm.coef[0], 1e-8, 'intercept'); rel(pr.effect.estimate, c.lm.coef[1], 1e-8, 'slope');
    close(pr.intercept.ci[0], c.lm.ciIntercept[0], 1e-6, 'intercept lo'); close(pr.intercept.ci[1], c.lm.ciIntercept[1], 1e-6, 'intercept hi');
    close(pr.effect.ci[0], c.lm.ciSlope[0], 1e-6, 'slope lo'); close(pr.effect.ci[1], c.lm.ciSlope[1], 1e-6, 'slope hi');
    rel(pr.standardised.estimate, c.lm.r2, 1e-8, 'R²'); rel(pr.test.value, c.lm.t, 1e-8, 't'); close(pr.test.p, c.lm.p, Math.max(1e-14, 1e-8 * c.lm.p), 'P');
    assert.equal(r.unit.n, c.lm.n, 'n counts the units'); assert.equal(r.unit.rows, c.lm.n);
    assert.deepEqual(r.unit.design.predictors, ['Length (cm)']); assert.equal(r.unit.design.outcome, 'Weight (g)', 'the outcome is said');
  }
  /* the outcome picked on the page wins over the column marked as the measurement: the line the other way round */
  const sh = lineSheet(), r = await run(build(sh, { modelOutcome: 'Length (cm)', modelPredictors: ['Weight (g)'] }));
  assert.equal(r.unit.design.outcome, 'Length (cm)');
  assert.deepEqual(r.input.groups.map(g => g.name), ['Weight (g)', 'Length (cm)'], 'the predictor first, the outcome second, as the engine reads them');
});

test('8.4 partial and semi-partial correlation: r, t, df, P and the intervals as the stored references; the unit of each row is the subject', async () => {
  for (const c of REF.partial) {
    const sh = partialSheet(c), r = await run(build(sh, { modelPredictors: ['X'], modelCovariates: sh.covariates })), pr = r.primary.result;
    assert.equal(pr.ok, true, c.id + ': ' + pr.reason); assert.equal(pr.analysis, 'partial_correlation');
    for (const part of ['partial', 'semipartial']) {
      const g = pr[part], w = c[part];
      close(g.r, w.r, 1e-9, c.id + ' ' + part + ' r'); close(g.t, w.t, 1e-8 * Math.abs(w.t) + 1e-9, c.id + ' ' + part + ' t'); assert.equal(g.df, w.df, c.id + ' df');
      close(g.p, w.p, 1e-9, c.id + ' ' + part + ' P');
      if (w.ci && (part === 'partial' || c.x.length >= 150)) { close(g.ci[0], w.ci[0], 1e-8, c.id + ' ' + part + ' lo'); close(g.ci[1], w.ci[1], 1e-8, c.id + ' ' + part + ' hi'); }
    }
    assert.equal(Array.isArray(pr.semipartial.ci), c.x.length >= 150, c.id + ': the semi-partial interval only from 150 rows');
    assert.ok(!(pr.notes || []).includes('rows_taken_as_independent_subjects'), c.id + ': the unit was said, so no caution is added');
    assert.deepEqual(r.unit.design.covariates, sh.covariates);
  }
});

test('8.13 the Tweedie model: coefficients, SEs, P, dispersion and deviance as statsmodels at the power typed; ratios and 95% CIs from the engine', async () => {
  for (const c of REF.tweedie.concat([REF.tweedieC])) {
    const sh = tweedieSheet(REF.twData[c.dataset]), r = await run(build(sh, { modelPredictors: sh.predictors, modelPower: c.power })), pr = r.primary.result, w = c.expect;
    assert.equal(pr.ok, true, c.id + ': ' + pr.reason); assert.equal(pr.power, c.power); assert.equal(pr.link, 'log');
    w.coefficients.forEach((v, j) => rel(pr.coefficients[j], v, 1e-7, c.id + ' b' + j));
    w.se.forEach((v, j) => rel(pr.se[j], v, 1e-7, c.id + ' se' + j));
    w.p.forEach((v, j) => rel(pr.pValues[j], v, 1e-6, c.id + ' P' + j));
    rel(pr.dispersion, w.dispersion, 1e-7, 'dispersion'); rel(pr.deviance, w.deviance, 1e-7, 'deviance'); assert.equal(pr.dfResidual, w.dfResidual);
    assert.equal(pr.nUnits, pr.nUsed, c.id + ': each row its own unit, said to the engine'); assert.deepEqual(pr.warnings, [], c.id + ': so no caution is added');
    const q = (await A.probability_quantile({ dist: 't', params: { df: pr.dfResidual }, p: 0.975 })).x;
    rel(pr.ciQuantile, q, 1e-9, 'the engine\'s t quantile on the residual df'); assert.equal(pr.ciLevel, 0.95); assert.equal(pr.ciMethod, 'wald_t_residual_df');
    pr.ci.forEach((ci, j) => { close(ci[0], pr.coefficients[j] - pr.ciQuantile * pr.se[j], 1e-12, 'lo'); close(ci[1], pr.coefficients[j] + pr.ciQuantile * pr.se[j], 1e-12, 'hi'); });
  }
  /* the categories of a column of text, against the first: Site b and c against a */
  const sh = tweedieSheet(), r = await run(build(sh, { modelPredictors: sh.predictors, modelPower: 1.5 }));
  assert.deepEqual(r.unit.design.kinds, ['number', 'text']); assert.deepEqual(r.primary.result.factors, { x2: ['a', 'b', 'c'] });
});

test('the Result page: the model and its form stated once, coefficients with CIs, units in the header row or the term', async () => {
  const sh = lineSheet(), c = REF.line, rl = await run(build(sh, { modelPredictors: [sh.predictor] })), x = view(rl, 'regression');
  assert.equal(x.words.length, 1); assert.match(x.words[0], /^Weight increased with length \(slope 0\.8924 g per cm, 95% CI 0\.6595 to 1\.125; t\(10\) = 8\.54, P < 0\.001; R² = 0\.879\)\.$/);
  assert.deepEqual(x.head, ['Term', 'Estimate', '95% CI', 'P']);
  assert.deepEqual(x.rows.map(q => q[0]), ['Intercept (g)', 'Slope (g per cm)']);
  assert.equal(x.rows[1][1], sig(c.lm.coef[1]));
  const ps = REF.partial[0], sp = partialSheet(ps), rp = await run(build(sp, { modelPredictors: ['X'], modelCovariates: sp.covariates })), xp = view(rp, 'partial_correlation');
  assert.match(xp.words[0], /^With Z1 allowed for, X and Y were not significantly correlated \(partial r = 0\.192, 95% CI −0\.187 to 0\.522; t\(27\) = 1\.02, P = 0\.32\)\.$/);
  assert.deepEqual(xp.rows.map(q => q[0]), ['Partial', 'Semi-partial']); assert.equal(xp.rows[1][2], 'not given');
  assert.ok(xp.checks.some(t => /no interval below 150 rows/.test(t)), xp.checks.join(' | '));
  const st = tweedieSheet(), rt = await run(build(st, { modelPredictors: st.predictors, modelPower: 1.5 })), xt = view(rt, 'tweedie');
  assert.deepEqual(xt.head, ['Term', 'Ratio of means', '95% CI', 't', 'P']);
  assert.deepEqual(xt.rows.map(q => q[0]), ['Temperature (per °C)', 'Site: b against a', 'Site: c against a']);
  const b = REF.tweedie.find(q => q.power === 1.5).expect.coefficients;
  assert.equal(xt.rows[0][1], sig(Math.exp(b[1]), 3), 'the ratio is exp of the engine\'s coefficient');
  assert.match(xt.words[0], /^In the Tweedie model of rain, (\d of 3 terms differed significantly from a ratio of 1 \(α.=.0\.05\)|no term differed significantly from a ratio of 1 \(α.=.0\.05\))/);
  assert.ok(xt.checks.some(t => /^6 of 60 values of rain were 0\.$/.test(t)), xt.checks.join(' | '));
  for (const w of [x.words, xp.words, xt.words].flat()) assert.ok(!w.includes(EM) && !/_|undefined|NaN/.test(w), w);
});

test('All the details: the model, its link and variance function, the dispersion and the interval method are said', async () => {
  const st = tweedieSheet(), rt = await run(build(st, { modelPredictors: st.predictors, modelPower: 1.5 }));
  const rows = details(rt, 'tweedie');
  assert.match(rows.find(q => q[0] === 'Test')[1], /^Tweedie model of rain on temperature \(a slope\) and site \(categories, each compared with a\): variance φμ\^1\.5, log link, dispersion φ from the Pearson chi-square; t tests on 56 residual df, two-sided$/);
  assert.ok(rows.some(q => q[0] === 'Interval' && /t quantile × SE on the residual df/.test(q[1])));
  const sh = lineSheet(), rl = await run(build(sh, { modelPredictors: [sh.predictor] }));
  assert.match(details(rl, 'regression').find(q => q[0] === 'Test')[1], /^Least-squares regression of weight on length, a straight line/);
});

test('refusals in one sentence: nothing picked, two predictors, no covariate, no power, a power outside 1 to 2, a value below 0, rows sharing a unit, one column', async () => {
  const sh = lineSheet(), sp = partialSheet(REF.partial[0]), st = tweedieSheet();
  const cases = [
    [build(sh, {}), 'model_predictor_missing', true],
    [build(sh, { modelPredictors: ['Length (cm)', 'Unit'] }), 'model_one_predictor', true],
    [build(sh, { modelPredictors: ['Weight (g)'] }), 'model_roles_repeat', true],
    [build(sp, { modelPredictors: ['X'] }), 'model_covariates_missing', true],
    [build(st, { modelPredictors: st.predictors }), 'model_power_missing', true],
    [build(st, { modelPredictors: st.predictors, modelPower: 2.5 }), 'model_power_bad', true],
    [build(tweedieSheet(undefined, { negative: true }), { modelPredictors: st.predictors, modelPower: 1.5 }), 'model_negative', true],
    [build(lineSheet(undefined, { repeat: true }), { modelPredictors: ['Length (cm)'] }), 'model_rows_share_unit', false],
    [H.build({ cols: [sh.cols[2]], labels: { cols: [sh.roles[2]], sheet: sh.sheet }, chosen: { id: 'regression', factors: 'one', k: 0 }, options: {} }), 'model_no_columns', false],
  ];
  for (const [b, code, asked] of cases) {
    assert.equal(b.ok, false, code); assert.equal(b.reason, code);
    said(b);
    assert.equal(Reg.of('regression').asks(code), asked, code + (asked ? ': the page asks for it' : ': a reason, no form'));
  }
  assert.match(said(cases[6][0]), /^No test was run: row 3 of Rain \(mm\) holds -0\.5, and a Tweedie model needs an outcome of 0 or above\.$/);
  /* the engine's refusals, worded: no spread, the predictor explained by the covariates */
  const flat = { id: 'regression', cols: [{ name: 'Unit', cells: ['a', 'b', 'c', 'd'] }, { name: 'Dose', cells: ['1', '1', '1', '1'] }, { name: 'Yield', cells: ['2', '3', '4', '5'] }],
    roles: [{ role: 'id' }, { role: 'none' }, { role: 'measure' }], sheet: { layout: 'long', differs: 'given', together: false } };
  const rf = await run(build(flat, { modelPredictors: ['Dose'] }));
  assert.equal(rf.primary.result.reason, 'model_no_spread'); assert.equal(rf.primary.result.engineReason, 'a_group_has_no_spread');
  for (const code of ['model_no_spread', 'model_too_few_rows', 'model_collinear', 'model_x_explained', 'model_y_explained', 'model_all_zero', 'model_boundary', 'model_not_converged', 'model_layout']) {
    const w = E.reasonSentence(code, tr); assert.ok(/^No test was run: .*\.$/.test(w) && !/\.\s/.test(w) && !w.includes(EM), code + ': ' + w);
  }
});

test('the list: one plain line each, never the word block; the reasons are sentences', () => {
  for (const id of IDS) {
    for (const s of L.WORDS[id].map(t => tr(t, { many: 'plants', one: 'plant' }))) { assert.ok(/^[A-Z].*\.$/.test(s), id + ': ' + s); assert.doesNotMatch(s, /\bblock/i); assert.ok(!s.includes(EM) && !s.includes('_'), id + ': ' + s); }
    for (const code of ['', 'model_no_columns', 'model_rows_share_unit', 'model_negative']) {
      const s = L.reason(id, Reg.test(id), { many: 'plants', one: 'plant', code }, tr);
      assert.ok(/^Needs [^.]*\.$/.test(s) && !/\bblock/i.test(s) && !s.includes('{'), id + ' ' + code + ': ' + s);
    }
  }
});

test('picks read from storage keep the model fields only in their own shapes', async () => {
  const { default: vm } = await import('node:vm'), fs = await import('node:fs'), path = await import('node:path');
  const web = new URL('../source/web/', import.meta.url).pathname, mem = new Map();
  const ls = { getItem: k => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) };
  mem.set('tally.projects', '{"v":1,"folders":[],"projects":[{"id":"p-1","name":"Models","plan":{"answers":{}},"picks":{'
    + '"tweedie":{"modelOutcome":"Rain (mm)","modelPredictors":["Site","Slope"],"modelPower":1.5,"evil":1},"regression":{"modelPredictors":"Length","modelPower":"1.5"},'
    + '"partial_correlation":{"modelPredictors":["X"],"modelCovariates":["Z1",7]},"semi-partial":{"modelPredictors":["X"]}}}]}');
  const ctx = vm.createContext({ console, localStorage: ls, crypto: globalThis.crypto }); ctx.globalThis = ctx; ctx.UI = { el: () => ({}) }; ctx.TallyIcons = { svg: () => '' };
  for (const f of ['i18n.js', 'project.js']) vm.runInContext(fs.readFileSync(path.join(web, f), 'utf8'), ctx, { filename: f });
  assert.equal(JSON.stringify(ctx.TallyProjects.load().projects[0].picks),
    JSON.stringify({ tweedie: { modelOutcome: 'Rain (mm)', modelPredictors: ['Site', 'Slope'], modelPower: 1.5 }, partial_correlation: { modelPredictors: ['X'] } }));
});

/* the Result page's words and table, through the family's own view with a bare kit (no figure code) */
const el = (tag, attrs, ...kids) => ({ tag, attrs: attrs || {}, kids: kids.flat().filter(k => k !== null && k !== undefined) });
const pOf = r => ({ result: { primary: r.primary, data: { groups: r.input.groups, entered: r.unit.n, measure: r.unit.design.outcome }, handover: { unit: r.unit } }, plan: { answers: {} } });
function view(r, id, tr = tr0) {
  const kit = { el, tr, trn: (n, one, many, v) => tr(n === 1 ? one : many, Object.assign({ n }, v)), kv: rows => el('dl', {}, rows), root: {}, editLink: () => null };
  const V = Reg.of(id).view(pOf(r), kit), text = n => (typeof n === 'string' ? n : n && n.attrs && n.attrs.text !== undefined ? String(n.attrs.text) : '');
  const find = (n, tag, out = []) => { if (n && typeof n === 'object') { if (n.tag === tag) out.push(n); (n.kids || []).forEach(k => find(k, tag, out)); } return out; };
  const table = find(V.table, 'table')[0], head = find(find(table, 'thead')[0], 'th').map(text), rows = find(find(table, 'tbody')[0], 'tr').map(tr0 => tr0.kids.map(text));
  return { words: V.words.map(w => w.replace(/ /g, ' ')), head, rows: rows.map(q => q.map(s => s.replace(/ /g, ' '))), checks: find(V.table, 'li').map(text).map(s => s.replace(/ /g, ' ')), design: V.table.attrs['data-design'],
    nowrap: find(find(table, 'tbody')[0], 'tr').map(q => q.kids.map(c => c.attrs.class === 'nw')) };
}
function details(r, id, all) {
  let got = null;
  const kit = { el, tr, trn: (n, one, many) => tr(n === 1 ? one : many, { n }), kv: rows => { got = rows; return el('dl', {}); } };
  const G = Reg.of(id).details(pOf(r), kit);
  return all ? { rows: got.filter(Boolean), G } : got.filter(Boolean);
}

/* ---- the ruling of 10 Dec 2026 (docs/STATS-DECISIONS.md, "G8-S1 model decisions") ---- */
/* a sheet without its id column: nothing names the unit */
const noUnit = sh => Object.assign({}, sh, { cols: sh.cols.slice(1), roles: sh.roles.slice(1) });
const kitOf = () => ({ tr, el });
function chosenPage(sh, id, picks) {
  /* the "You chose" page's data, as gather gives it: each row's chosen cells, each column numbers or not */
  const nm = n => sh.cols.findIndex(c => c.name === n), y = nm(sh.outcome), xs = (picks.modelPredictors || []).map(nm), used = [y].concat(xs), n = sh.cols[0].cells.length;
  const rows = Array.from({ length: n }, (_, r) => ({ row: r, mark: null, value: used.map(j => sh.cols[j].cells[r]).join('\t'), at: used.map(j => sh.cols[j].cells[r]) }));
  const columns = sh.cols.map(c => ({ name: c.name, levels: new Set(c.cells).size, numeric: c.cells.every(v => /^-?\d/.test(v)), negative: false }));
  return Reg.of(id).screen({ test: id, rows, columns, outcome: sh.outcome, predictors: picks.modelPredictors || [], covariates: picks.modelCovariates || [], power: picks.modelPower ?? null,
    unitCol: sh.roles[0].role === 'id' ? sh.cols[0].name : '', one: 'plot', many: 'plots' }, { id }, kitOf());
}

test('ruling (a): with no id or holder column no made-up units reach the engine; its caution is kept and shown; the check row says assumed', async () => {
  const sp = noUnit(partialSheet(REF.partial[0])), bp = build(sp, { modelPredictors: ['X'], modelCovariates: sp.covariates });
  assert.equal(bp.input.subject, undefined, 'no subject made up');
  const rp = await run(bp);
  assert.ok(rp.primary.result.notes.includes('rows_taken_as_independent_subjects'), 'the engine keeps its caution');
  close(rp.primary.result.partial.r, REF.partial[0].partial.r, 1e-9, 'the same r');
  const st = noUnit(tweedieSheet()), bt = build(st, { modelPredictors: st.predictors, modelPower: 1.5 });
  assert.equal(bt.input.model.units, undefined); assert.equal(bt.input.data.unit, undefined);
  const rt = await run(bt);
  assert.deepEqual(rt.primary.result.warnings, ['assumes_each_value_is_a_separate_unit']);
  const caution = /^Each row was assumed to be a separate (plant|unit): no column names the (plants|units)\.$/;
  for (const [r, id] of [[rp, 'partial_correlation'], [rt, 'tweedie']]) assert.ok(view(r, id).checks.some(t => caution.test(t)), id + ': the caution on the Result page');
  const sl = noUnit(lineSheet()), rl = await run(build(sl, { modelPredictors: [sl.predictor] }));
  assert.equal(rl.unit.column, null);
  for (const [sh, id, picks] of [[sl, 'regression', { modelPredictors: [sl.predictor] }], [st, 'tweedie', { modelPredictors: st.predictors, modelPower: 1.5 }]]) {
    const scr = chosenPage(sh, id, picks);
    assert.ok(scr.checks.some(c => c[0] === true && c[1] === 'Each row assumed to be a separate plot'), id + ': ' + JSON.stringify(scr.checks));
  }
  /* with an id column the unit is said and no caution is shown */
  const rw = await run(build(tweedieSheet(), { modelPredictors: tweedieSheet().predictors, modelPower: 1.5 }));
  assert.ok(!view(rw, 'tweedie').checks.some(t => caution.test(t)));
});

test('ruling (b): the Tweedie interval is the engine\'s, at 1 - the plan\'s alpha, and the header names the level', async () => {
  const st = tweedieSheet(), b = H.build({ cols: st.cols, labels: { cols: st.roles, sheet: st.sheet }, chosen: { id: 'tweedie', factors: 'one', k: 0, modelPredictors: st.predictors, modelPower: 1.5 }, options: { alpha: 0.1 } });
  assert.equal(b.input.model.level, 0.9);
  const r = await run(b), pr = r.primary.result;
  assert.equal(pr.ciLevel, 0.9);
  assert.equal(Reg.of('tweedie').buildOptions({ plan: { answers: { alpha: 0.1 } } }).alpha, 0.1);
  assert.deepEqual(view(r, 'tweedie').head, ['Term', 'Ratio of means', '90% CI', 't', 'P']);
});

test('ruling (c): the "You chose" page says how each predictor will be read before the run; the details name it', async () => {
  const st = tweedieSheet(), scr = chosenPage(st, 'tweedie', { modelPredictors: st.predictors, modelPower: 1.5 });
  const lines = scr.checks.filter(c => c[0] === true).map(c => c[1]);
  assert.ok(lines.includes('Temperature: a slope (per °C)'), JSON.stringify(lines));
  assert.ok(lines.includes('Site: 3 categories, each compared with a'), JSON.stringify(lines));
  const sl = lineSheet(), lr = chosenPage(sl, 'regression', { modelPredictors: [sl.predictor] });
  assert.ok(lr.checks.some(c => c[1] === 'Length: a slope (per cm)'), JSON.stringify(lr.checks));
  /* the first level the page names is the engine's first level */
  const rt = await run(build(st, { modelPredictors: st.predictors, modelPower: 1.5 }));
  assert.equal(rt.primary.result.factors.x2[0], 'a');
});

/* ---- fix round 1 (10 Dec 2026) ---- */
/* the "You chose" page's data through the family's own gather, with a bare datasheet (no marks of its own) */
function gathered(sh, picks, id = sh.id, left = []) {
  const t = { rows: sh.cols[0].cells.length, cols: sh.cols.map(c => ({ name: c.name, cells: c.cells.slice() })) };
  const X = { mark: () => null, header: (tt, j) => [tt.cols[j].name, '', '', ''], decimals: () => 2 };
  const PL = () => ({ subj: () => ({ one: 'plot', many: 'plots' }), unitShort: s => s });
  return Reg.of(id).gather({ t, X, a: {}, labels: { cols: sh.roles, sheet: Object.assign({}, sh.sheet, { left }) }, picks, test: id }, { tr, PL, root: { TallyHandover: H } });
}
test('fix 1: slope or categories is read from the rows the test uses, on the page and in the hand-over alike', async () => {
  const sh = tweedieSheet(REF.twData.A), xi = sh.cols.findIndex(c => c.name.startsWith('Temperature'));
  sh.cols[xi].cells = sh.cols[xi].cells.map((_, i) => String([0, 1, 2, 5][i % 4]));
  sh.cols[xi].cells[4] = 'lost';
  const left = [{ row: 4, text: 'plot flooded' }], picks = { modelPredictors: sh.predictors, modelPower: 1.5 };
  const b = H.build({ cols: sh.cols, labels: { cols: sh.roles, sheet: Object.assign({}, sh.sheet, { left }) }, chosen: Object.assign({ id: 'tweedie', factors: 'one', k: 0 }, picks), options: {} });
  assert.equal(b.ok, true, b.reason);
  assert.deepEqual(b.unit.design.kinds, ['number', 'text'], 'the dose a slope, the site categories');
  assert.equal(b.unit.n, 59, 'the row left out is not counted');
  const d = gathered(sh, picks, 'tweedie', left), temp = d.columns.find(q => q.name === sh.predictors[0]);
  assert.equal(temp.numeric, true, 'the page reads the same rows');
  const lines = Reg.of('tweedie').screen(d, { id: 'tweedie' }, kitOf()).checks.filter(c => c[0] === true).map(c => c[1]);
  assert.ok(lines.includes('Temperature: a slope (per °C)'), JSON.stringify(lines));
  const r = await run(b);
  assert.deepEqual(r.primary.result.factors, { x2: ['a', 'b', 'c'] }, 'the fitted model reads the dose as a slope too');
  /* not left out, the text makes the dose categories on both */
  const b2 = H.build({ cols: sh.cols, labels: { cols: sh.roles, sheet: sh.sheet }, chosen: Object.assign({ id: 'tweedie', factors: 'one', k: 0 }, picks), options: {} });
  assert.deepEqual(b2.unit.design.kinds, ['text', 'text']);
  const d2 = gathered(sh, picks), t2 = d2.columns.find(q => q.name === sh.predictors[0]);
  assert.deepEqual([t2.numeric, t2.levels], [false, 5]);
});

test('fix 10 and 13: an empty named spare column is never offered; an outcome stored under a name now gone falls back to the measurement', () => {
  const sh = lineSheet(), spare = Object.assign({}, sh, { cols: sh.cols.concat([{ name: 'Spare', cells: sh.cols[0].cells.map(() => '') }]), roles: sh.roles.concat([{ role: 'none' }]) });
  const d = gathered(spare, { modelPredictors: [sh.predictor] });
  assert.ok(!d.columns.some(q => q.name === 'Spare'), 'not in the Outcome select nor the Predictor boxes');
  const offered = [];
  const elx = (tag, attrs, ...kids) => { if (attrs && (attrs.value !== undefined || attrs['data-col'] !== undefined) && (tag === 'option' || tag === 'input')) offered.push(attrs['data-col'] || attrs.value); return { tag, attrs, kids }; };
  Reg.of('tweedie').screen(gathered(Object.assign({}, spare, { id: 'tweedie' }), { modelPredictors: [sh.predictor], modelPower: 1.5 }, 'tweedie'), { id: 'tweedie' }, { tr, el: elx }).more(() => {});
  assert.ok(offered.length > 0 && !offered.includes('Spare'), JSON.stringify(offered));
  for (const gone of ['Height (mm)', 'Spare']) {
    const g = gathered(spare, { modelOutcome: gone, modelPredictors: [sh.predictor] });
    assert.equal(g.reason, undefined, gone + ': ' + g.reason); assert.equal(g.outcome, 'Weight (g)', gone);
    const bg = build(spare, { modelOutcome: gone, modelPredictors: [sh.predictor] });
    assert.equal(bg.ok, true, bg.reason); assert.equal(bg.unit.design.outcome, 'Weight (g)', gone + ': the run reads the same outcome');
  }
});

/* the Report's own parts through the family's reportDoc, with a bare kit */
const docKit = r => ({ tr, row: (a, b) => [a, b], rich: (s, v) => tr(s, v), R: () => r });
const docC = (r, id) => ({ measures: [{ key: 'm', name: r.unit.design.outcome, unit: '', decimals: 2 }], test: id, alpha: 0.05, one: 'plot', many: 'plots' });
test('fix 3: with no id column the assumed unit is said once on the Result page for all three tests, and not again in the Report notes', async () => {
  const sl = noUnit(lineSheet()), sp = noUnit(partialSheet(REF.partial[0])), st = noUnit(tweedieSheet());
  const caution = /^Each row was assumed to be a separate unit: no column names the units\.$/;
  for (const [sh, id, picks] of [[sl, 'regression', { modelPredictors: [sl.predictor] }], [sp, 'partial_correlation', { modelPredictors: ['X'], modelCovariates: sp.covariates }],
    [st, 'tweedie', { modelPredictors: st.predictors, modelPower: 1.5 }]]) {
    const r = await run(build(sh, picks));
    assert.equal(view(r, id).checks.filter(t => caution.test(t)).length, 1, id + ': once on the Result page');
    const rows = Reg.of(id).reportDoc.checkRows(docC(r, id), docKit(r)), notes = rows.find(q => q[0] === 'Notes');
    assert.ok(/assumed to be a separate unit/.test(rows.find(q => q[0] === 'Independence')[1]), id);
    assert.ok(!notes || !/assumed to be a separate/.test(notes[1]), id + ': not repeated in the notes: ' + (notes && notes[1]));
  }
  /* with an id column, no caution */
  const r = await run(build(lineSheet(), { modelPredictors: ['Length (cm)'] }));
  assert.ok(!view(r, 'regression').checks.some(t => /assumed/.test(t)));
});

test('fix 4: one noun for the unit, from the plan, in every Report sentence that counts the rows', async () => {
  const st = tweedieSheet(), r = await run(build(st, { modelPredictors: st.predictors, modelPower: 1.5 })), D = Reg.of('tweedie').reportDoc, c = docC(r, 'tweedie'), k = docKit(r);
  assert.equal(D.unitSentence(c, k), 'Each row was one unit of analysis, named in Plot (60 plots).');
  assert.equal(D.groupsUnit(c, k), '2 predictors; 60 plots, one row each.');
  assert.match(D.figure(c, k).caption.replace(/\s/g, ' '), /\(n = 60 plots\)\.$/);
  assert.match(D.methodsFirst(c, k), / in 60 plots /);
  assert.equal(Reg.of('tweedie').unitOfPlan, true, 'the Report takes the plan\'s noun, as the Result page (report-page.js freeUnit)');
});

test('fix 5, 6, 9: the variance in plain words before the run, real column names in the headline, the unit column named after its role', async () => {
  const st = tweedieSheet(), scr = chosenPage(st, 'tweedie', { modelPredictors: st.predictors, modelPower: 1.5 }), lines = scr.checks.map(c => c[1]);
  assert.ok(lines.includes('Variance rises with the mean (power 1.5), log link'), JSON.stringify(lines));
  assert.ok(!lines.some(t => /φ/.test(t)), 'φ only in the details');
  assert.ok(lines.includes('Plot: one row for each plot'), JSON.stringify(lines));
  const sl = lineSheet(), lr = chosenPage(sl, 'regression', { modelPredictors: [sl.predictor] });
  assert.ok(lr.checks.some(c => c[1] === 'Unit: one row for each plot'), 'a column named Unit reads plainly: ' + JSON.stringify(lr.checks));
  const sp = partialSheet(REF.partial[0]), rp = await run(build(sp, { modelPredictors: ['X'], modelCovariates: sp.covariates }));
  assert.match(view(rp, 'partial_correlation').words[0], /^With Z1 allowed for, X and Y were not significantly correlated/);
});

test('fix 7 and 8: All the details keep only facts the Result page does not show; the term and interval cells stay on one line', async () => {
  const sl = lineSheet(), rl = await run(build(sl, { modelPredictors: [sl.predictor] })), sp = partialSheet(REF.partial[0]), rp = await run(build(sp, { modelPredictors: ['X'], modelCovariates: sp.covariates }));
  const st = tweedieSheet(), rt = await run(build(st, { modelPredictors: st.predictors, modelPower: 1.5 }));
  for (const [r, id] of [[rl, 'regression'], [rp, 'partial_correlation'], [rt, 'tweedie']]) {
    const { rows, G } = details(r, id, true), keys = rows.map(q => q[0]);
    for (const k of ['Statistic', 'P value', 'R²', 'Zeros']) assert.ok(!keys.includes(k), id + ': ' + k + ' is on the Result page already');
    assert.ok(keys.includes(id === 'partial_correlation' ? 'Partial r interval' : 'Interval'), id + ': the interval method');
    assert.equal(G.data.length, id === 'tweedie' ? 1 : 0, id + ': the Result table is not repeated');
    const v = view(r, id);
    assert.equal(v.design, 'model', id + ': the table is scoped for nowrap');
    const ci = v.head.findIndex(h => / CI$/.test(h));
    assert.ok(v.nowrap.every(q => q[0] === true && q[ci] === true), id + ': the term and the interval do not wrap');
  }
  assert.ok(details(rl, 'regression').some(q => q[0] === 'Residual SD'));
  const tw = details(rt, 'tweedie', true).G.data[0], find = (n, tag, out = []) => { if (n && typeof n === 'object') { if (n.tag === tag) out.push(n); (n.kids || []).forEach(k => find(k, tag, out)); } return out; };
  assert.deepEqual(find(find(tw, 'thead')[0], 'th').map(n => n.attrs.text), ['Term', 'Coefficient (log scale)', 'SE'], 'the log-scale coefficients and SEs, not the t and P again');
});

test('fix 11: the interval\'s "to", the Shapiro-Wilk note and the Report\'s interval go through tr()', async () => {
  const marked = (s, v) => tr0(s === '{a} to {b}' ? '{a} bis {b}' : /Shapiro-Wilk/.test(s) ? s.replace('Shapiro-Wilk', 'SW') : s === '{r} (95% CI {ci})' ? '{r} [KI {ci}]' : s, v);
  /* 20 rows, so the Shapiro-Wilk check runs (it needs 16) */
  const xs = Array.from({ length: 20 }, (_, i) => i + 1), sl = lineSheet({ data: [xs, xs.map(x => 2 * x + ((x * 7) % 5) - 2)] });
  const rl = await run(build(sl, { modelPredictors: [sl.predictor] })), v = view(rl, 'regression', marked);
  assert.match(v.words[0], /95% CI [^;)]* bis [^;)]*;/, v.words[0]);
  assert.ok(v.checks.some(t => /\(SW W = /.test(t)), JSON.stringify(v.checks));
  const sp = partialSheet(REF.partial[0]), rp = await run(build(sp, { modelPredictors: ['X'], modelCovariates: sp.covariates }));
  const er = Reg.of('partial_correlation').reportDoc.effectRows(docC(rp, 'partial_correlation'), Object.assign(docKit(rp), { tr: marked }));
  assert.match(er[0][1], /^\S+ \[KI \S+ bis \S+\]$/, er[0][1]);
});
