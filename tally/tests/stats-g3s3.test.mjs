// Job stats-g3-s3 (10 Dec 2026): the screens of rows 3.14 (mixture models, robust parameter design) and 3.21 (optimal designs), node part: the
// hand-over, the engine adapter's run and the family's own words for the Report (families/mixture.js reportDoc), each held against the referenced
// values (tests/stats-g3s3-data.mjs names each reference); the run the unit and n counted in runs everywhere; every engine caution one plain
// sentence; every refusal a sentence. The result goes through JSON as the page stores it. The page part is tests/stats-g3s3-page.test.mjs.
// Run from tally/: node --test tests/stats-g3s3.test.mjs. MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { load } from '../engine/results/index.mjs';
import { REF, COMPONENTS, RPD_FACTORS, RPD_RESULTS, OPT_FACTORS, sig, mixSheet, robustSheet, optSheet } from './stats-g3s3-data.mjs';
const require = createRequire(import.meta.url);
const H = require('../source/web/handover.js');
const Reg = require('../source/web/families/registry.js');
const E = require('../source/web/engine-adapter.js');
const L = require('../source/web/test-list.js');
const C = require('../source/web/test-chooser.js');
const A = await load();
const tr = (s, v) => String(s).replace(/\{(\w+)\}/g, (m, k) => (v && k in v ? String(v[k]) : m));
const near = (got, want, tol, what) => assert.ok(Number.isFinite(got) && Math.abs(got - want) <= tol * Math.max(1, Math.abs(want)), `${what}: ${got} against ${want}`);
const flat = s => String(s).replace(/[\u00a0\u202f\u2009]/g, ' ');
const IDS = ['mixture_fit', 'robust_parameter_design', 'd_optimal_design'];
const build = (s, chosen = {}) => H.build({ cols: s.cols, labels: { cols: s.roles, sheet: s.sheet }, chosen: Object.assign({ id: s.id, factors: 'one', k: 0, designFactors: s.factors.slice() },
  s.responses ? { designResponses: s.responses.slice() } : {}, chosen), options: { order: [] }, engine: A });
const run = async b => { assert.equal(b.ok, true, b.reason); const r = await E.run(A, b); assert.equal(r.ok, true, r.reason); assert.equal(r.primary.result.ok, true, r.primary.result.reason); return JSON.parse(JSON.stringify(r)); };
const said = (b, re) => { assert.equal(b.ok, false); const w = E.stopWords(b, tr, { one: 'subject', many: 'subjects' }); assert.ok(/^No (test was run|design was made): /.test(w) && !/_|undefined/.test(w), w); assert.match(w, re); };
const runsText = x => (Array.isArray(x) ? x.map(q => (typeof q === 'string' ? q : q.text)).join('') : String(x));
function report(r, m = { name: 'Elongation', unit: 'mm', key: 'y', decimals: 1 }) {
  const F = Reg.of(r.primary.test).reportDoc;
  const kit = { tr, rich: (t, v) => [tr(t, v)], row: (a, b) => ({ label: a, text: b }), R: () => r, fixed: (v, d) => v.toFixed(d), dp: () => 2, I: s => s, root: globalThis };
  const c = { test: r.primary.test, measures: [m], alpha: 0.05, plan: {}, data: {} }, res = F.results(c, kit);
  return { results: flat(runsText(res.paragraphs[0])), table: res.tables[0], tables: res.tables, methods: flat(runsText(F.methodsFirst(c, kit))), used: F.usedSentence(c, kit), unit: F.unitSentence(c, kit),
    caption: flat(F.figure(c, kit).caption), method: F.methodName(c, kit), test: F.testRow(c, kit), checks: F.checkRows(c, kit).map(x => x.label + ': ' + x.text).join('\n'), groupsUnit: F.groupsUnit(c, kit),
    words: F.unitWords(c, kit), effects: F.effectRows ? F.effectRows(c, kit).map(x => x.label + ': ' + x.text) : [] };
}
const noCode = o => { for (const t of Object.values(o).filter(v => typeof v === 'string')) assert.doesNotMatch(t, /subject|_|undefined|NaN|\{\w+\}/, t); };

test('registry: the three in one family, on the list with three lines each, in the chooser, each an engine door, list only', () => {
  for (const id of IDS) {
    assert.equal(Reg.of(id).id, 'mixture', id);
    assert.equal(Reg.of(id).listOnly, true, id + ' is only picked from the list');
    assert.equal(L.WORDS[id].length, 3, id + ' has its three lines');
    for (const w of L.WORDS[id]) assert.doesNotMatch(w, /\bblock/i, 'no "block" in a list line (L34)');
    assert.ok(C.BUILT.has(id), id + ' in the chooser');
    assert.equal(typeof A[id], 'function', id + ' is an engine door');
  }
  assert.equal(typeof A.optimal_design, 'function', 'A, I and G designs by their own door');
  // 14 Dec 2026 (g3-s4): the five designs and tests of row 3.14 join this group after these three, so it starts with them
  assert.deepEqual(L.GROUPS.find(g => g[0] === 'mixtures, robust and optimal designs')[1].slice(0, IDS.length), IDS);
  assert.equal(Reg.of('mixture_fit').asks('mix_components_missing'), true, 'the "You chose" page shows its form for the columns not yet picked');
  assert.equal(Reg.of('mixture_fit').asks('mix_layout'), false);
});

test('3.14 Scheffe quadratic model on Cornell Table 2.3: coefficients, SE, P and the model F as statsmodels; the trace as NumPy; n = 15 runs', async () => {
  const x = REF.cornell.quadratic, b = build(mixSheet());
  assert.deepEqual([b.unit.n, b.unit.rows, b.unit.design.factors, b.unit.design.percent], [15, 15, COMPONENTS, false]);
  const r = await run(b), pr = r.primary.result;
  assert.equal(r.primary.test, 'mixture_fit'); assert.equal(pr.model, 'quadratic');
  pr.coefficients.forEach((c, i) => { near(c.estimate, x.coef[i], 1e-9, 'coef ' + c.name); near(c.se, x.se[i], 1e-9, 'se ' + c.name); near(c.p, x.p[i], 1e-8, 'p ' + c.name); });
  const mod = pr.anova.find(a => a.source === 'model'); near(mod.F, x.F, 1e-9, 'model F'); assert.equal(pr.anova.find(a => a.source === 'residual').df, x.df);
  const tc = r.primary.result.trace; assert.deepEqual(r.robustness, [], 'the trace is part of the fit, not an extra check');
  assert.equal(tc.ok, true); tc.traces.forEach((t, i) => t.predicted.forEach((v, k) => near(v, REF.trace.traces[i].predicted[k], 1e-9, `trace ${i} ${k}`)));
  const o = report(r);
  assert.ok(o.results.startsWith('The blend of the components changed elongation significantly (quadratic Scheffé model, F(5, 9) = '), o.results);
  assert.ok(o.results.includes(`Polyethylene × Polystyrene gave a higher elongation than the components alone predict (coefficient ${sig(x.coef[3])} mm, P < 0.001).`), o.results);
  assert.ok(o.results.includes(`Polystyrene × Polypropylene gave a lower elongation than the components alone predict (coefficient ${sig(x.coef[5])} mm, P = `), o.results);
  /* the table: units in the header, the components alone not tested against zero (their t and P blank), the note says why, once */
  assert.deepEqual(o.table.columns, ['Term', 'Coefficient (mm)', 'SE (mm)', 't', 'P']);
  // fix round 1 (UI 4): coefficient and SE to the same decimals, enough for the smallest SE to 3 significant figures
  const dp = Math.min(8, Math.max(0, 2 - Math.floor(Math.log10(Math.min(...x.se))))), fx = v => v.toFixed(dp).replace('-', '−');
  assert.deepEqual(o.table.rows[0], ['Polyethylene', fx(x.coef[0]), fx(x.se[0]), '', '']);
  const decs = new Set(o.table.rows.flatMap(r => [r[1], r[2]]).map(c => (c.split('.')[1] || '').length)); assert.deepEqual([...decs], [dp], 'one number of decimals');
  assert.equal(o.results.split('so it is not tested against zero').length, 2, 'said once');
  assert.match(o.method, /^quadratic Scheffé canonical polynomial for mixtures, .*\(Scheffé 1958; Cornell 2002\)$/);
  assert.ok(o.caption.startsWith('Contours of the fitted elongation (mm) over the blends of Polyethylene, Polystyrene and Polypropylene;') && o.caption.endsWith('(n = 15 runs).'), o.caption);
  assert.equal(o.used, 'All 15 runs had a value and were used.'); assert.ok(o.unit.startsWith('Each run was one unit of analysis (15 runs).'), o.unit);
  assert.deepEqual(o.words, { one: 'run', many: 'runs' });
  noCode(o);
});

test('3.14 percentages are divided by 100 and give the same model, said once; a row that is not a whole is refused with its row named', async () => {
  const b = build(mixSheet({ pct: true }));
  assert.equal(b.unit.design.percent, true);
  const r = await run(b), x = REF.cornell.quadratic;
  r.primary.result.coefficients.forEach((c, i) => near(c.estimate, x.coef[i], 1e-9, 'coef ' + c.name));
  assert.ok(report(r).results.includes('The components were given as percentages and analysed as proportions of 1.'));
  said(build(mixSheet({ badRow: 0 })), /^No test was run: the components of row 1 add up to 0\.9, not to 1\.$/);
  // fix round 1: the scale most rows use is the target, so a percentage sheet names its bad row against 100
  said(build(mixSheet({ pct: true, badRow: 0 })), /^No test was run: the components of row 1 add up to 90, not to 100\.$/);
  const mixed = mixSheet({ pct: true }); for (let j = 1; j <= 3; j++) mixed.cols[j].cells[2] = String(Number(mixed.cols[j].cells[2]) / 100);
  said(build(mixed), /^No test was run: some rows are percentages and others proportions \(row 3 adds up to 1\); use one scale\.$/);
  // the same on the form, beside the count
  const F = Reg.of('mixture_fit'), d0 = { rows: mixed.cols[1].cells.map((_, i) => ({ row: i, value: '1' })), chosen: COMPONENTS.slice(), model: 'quadratic',
    factors: COMPONENTS.map((n, j) => { const v = mixed.cols[j + 1].cells; return { name: n, levels: [...new Set(v)], numeric: true, values: v }; }) };
  const chk = F.screen(d0, { id: 'mixture_fit' }, { tr, el: () => null }).checks.map(c => c[1]).join(' | ');
  assert.match(chk, /Some rows are percentages and others proportions \(row 3 adds up to 1\); use one scale\./, chk);
  const bad = mixSheet({ pct: true, badRow: 0 }), d1 = Object.assign({}, d0, { factors: COMPONENTS.map((n, j) => { const v = bad.cols[j + 1].cells; return { name: n, levels: [...new Set(v)], numeric: true, values: v }; }) });
  assert.match(F.screen(d1, { id: 'mixture_fit' }, { tr, el: () => null }).checks.map(c => c[1]).join(' | '), /Row 1: the components add up to 90, not to 100\./);
  said(build(mixSheet(), { designFactors: [COMPONENTS[0]] }), /at least 2 component columns/);
  said(build(mixSheet(), { designFactors: COMPONENTS.slice(0, 2), designModel: 'cubic' }), /a cubic model needs at least 3 components/);
});

test('3.14 blends that cannot fit every term of the model: the refusal names the model and asks for a smaller one (fix round 1)', async () => {
  const bl = [[1, 0, 0], [1, 0, 0], [0, 1, 0], [0, 1, 0], [0, 0, 1], [0, 0, 1], [0.5, 0.5, 0], [0.5, 0.5, 0]];
  const s = mixSheet(); s.cols = [{ name: 'Run', cells: bl.map((_, i) => 'R' + (i + 1)) }].concat(COMPONENTS.map((name, j) => ({ name, cells: bl.map(r => String(r[j])) })), [{ name: 'Elongation (mm)', cells: bl.map((_, i) => String(10 + i)) }]);
  const b = build(s); assert.equal(b.ok, true, b.reason);
  const r = await E.run(A, b), q = r.primary.result;
  assert.equal(q.ok, false); assert.equal(q.reason, 'mix_cannot_fit_quadratic');
  assert.equal(E.reasonSentence(q.reason, tr), 'No test was run: these blends cannot fit every term of the quadratic model; choose a smaller model.');
});

test('3.14 robust parameter design: the mean and ln variance models as statsmodels, the S/N ratio as NumPy; n = 8 runs of 4 results', async () => {
  const x = REF.robust, b = build(robustSheet(), { designSnr: 'nominal' });
  assert.deepEqual([b.unit.n, b.unit.design.factors, b.unit.design.responses, b.options.snr], [8, RPD_FACTORS, RPD_RESULTS, 'nominal']);
  const r = await run(b), pr = r.primary.result;
  pr.meanModel.coefficients.forEach((c, i) => { near(c.estimate, x.meanCoef[i], 1e-9, 'mean ' + c.name); near(c.se, x.meanSe[i], 1e-9, 'mean se ' + c.name); });
  pr.lnVarianceModel.coefficients.forEach((c, i) => { near(c.estimate, x.lnVarCoef[i], 1e-9, 'lnvar ' + c.name); near(c.p, x.lnVarP[i], 1e-8, 'lnvar p ' + c.name); });
  pr.perRun.forEach((q, i) => near(q.snr, x.snrNominal[i], 1e-10, 'snr ' + i));
  const o = report(r, { name: 'Strength', unit: 'N', key: 'y', decimals: 2 });
  // fix round 1 (UI 3): log variance, each effect per unit of the setting, the S/N table's P named
  assert.deepEqual(o.table.columns, ['Factor', 'Effect on the mean per unit of the setting (N)', 'P, mean', 'Effect on log variance per unit of the setting', 'P, log variance']);
  assert.deepEqual(o.tables[1].columns, ['Factor', 'Effect on S/N per unit of the setting (dB)', 'P, S/N'], 'the S/N effects in a table of their own');
  for (const t of Object.values(o).filter(v => typeof v === 'string')) assert.doesNotMatch(t, /\bln\b/, 'log, not ln: ' + t);
  assert.deepEqual(o.table.rows.map(q => q[0]), RPD_FACTORS);
  assert.equal(o.table.rows[0][1], sig(x.meanCoef[1]));
  assert.ok(o.results.includes('Speed significantly changed its spread'), 'the factor with P < 0.05 on ln variance named: ' + o.results);
  assert.ok(o.results.includes(`Speed on log variance: ${sig(x.lnVarCoef[3])} per unit`), o.results);
  assert.match(o.method, /^main-effect models of the mean and the log variance of each run, and of Taguchi's signal-to-noise ratio \(nominal is best\) \(Montgomery 2017, chapter 12\)$/);
  assert.ok(o.caption.includes('(n = 8 runs, 4 results each)'), o.caption);
  assert.equal(o.used, 'All 8 runs had a value and were used.'); assert.deepEqual(o.words, { one: 'run', many: 'runs' });
  noCode(o);
  said(build(robustSheet({ only: 1 })), /1 result columns are chosen, and each run needs at least 2/);
  said(build(robustSheet(), { designResponses: ['Temperature', 'Strength 1'] }), /each column can be chosen once only/);
});

test('3.21 D-optimal, two factors at 3 settings, quadratic, 8 runs: the exhaustive optimum of log det, decoded to the sheet\'s settings', async () => {
  const b = build(optSheet(), { designRuns: 8 });
  assert.deepEqual([b.input.runs, b.input.model, b.input.criterion], [8, 'quadratic', 'D']);
  assert.deepEqual(b.input.factors, { A: [-1, 0, 1], B: [-1, 0, 1] }, 'coded -1 to +1 over the range');
  const r = await run(b), pr = r.primary.result;
  assert.equal(r.primary.test, 'd_optimal_design'); near(pr.logDetXtX, REF.dopt.best, 1e-9, 'log det');
  const o = report(r, { name: 'Design', unit: '', key: 'm0', decimals: 0 });
  assert.deepEqual(o.table.columns, ['Run', ...OPT_FACTORS]);
  for (const row of o.table.rows) { assert.ok(['20', '30', '40'].includes(row[1]), row[1]); assert.ok(['1', '2', '3'].includes(row[2]), row[2]); }
  assert.ok(o.results.startsWith('8 runs were chosen from 9 candidate runs for a quadratic model in Temperature and Time. D-efficiency '), o.results);
  // fix round 1: plain names, which way is better, and the I value's basis (the factors' ranges for a grid)
  assert.ok(o.results.includes(`D-efficiency ${sig(pr.dEfficiency)}%, G-efficiency ${sig(pr.gEfficiency)}% (closer to 100% is better); average variance of the coefficients ${sig(pr.aTrace)}, average prediction variance over the factors' ranges ${sig(pr.iValue)} (lower is better)`), o.results);
  assert.doesNotMatch(o.results, /A value|I value/);
  assert.match(o.method, /^D-optimal design by the modified Fedorov exchange \(Cook and Nachtsheim 1980; Atkinson, Donev and Tobias 2007\)$/);
  // fix round 1 (UI 5): the run count said once in Methods; the search's starts and seed in the supplementary information
  assert.equal(o.used, ''); assert.doesNotMatch(o.methods, /seed|random starts/); assert.equal(o.methods.split('8 runs').length, 2, o.methods);
  assert.ok(o.checks.includes('Search: 10 random starts, seed 1'), o.checks);
  assert.ok(o.caption.includes('(n = 8 runs in the design)'), o.caption);
  const eff = o.effects.join('\n');
  for (const w of ['D-efficiency: ' + sig(pr.dEfficiency) + '%', 'closer to 100% is better', 'Average variance of the coefficients: ' + sig(pr.aTrace), 'Average prediction variance: ' + sig(pr.iValue), 'lower is better']) assert.ok(eff.includes(w), w + ' in ' + eff);
  noCode(o);
  // a candidate list: the I value is the average over the candidate runs, and says so
  const cs = { id: 'd_optimal_design', cols: [{ name: 'Dose', cells: ['1', '2', '3', '1', '3', '2'] }, { name: 'Light', cells: ['1', '1', '2', '3', '3', '2.5'] }], sheet: { layout: 'long', differs: 'given', together: false }, factors: ['Dose', 'Light'] };
  cs.roles = cs.cols.map(() => ({ role: 'none' }));
  const rc = await run(build(cs, { designCandidates: 'rows', designModel: 'linear', designRuns: 4, designCriterion: 'I' }));
  assert.equal(rc.primary.result.iBasis, 'candidates');
  const oc = report(rc, { name: 'Design', unit: '', key: 'm0', decimals: 0 });
  assert.ok(oc.results.includes('prediction variance averaged over the candidate runs ' + sig(rc.primary.result.iValue)), oc.results);
  assert.ok(oc.method.includes('averaged over the candidate runs'), oc.method);
  said(build(optSheet(), { designRuns: 4 }), /4 runs were asked for, and this model needs at least 6/);
});

test('3.21 A-, I- and G-optimal on the same candidates: each criterion as NumPy, and the I value said', async () => {
  for (const crit of ['A', 'I', 'G']) {
    const x = REF.opt[crit], r = await run(build(optSheet(), { designRuns: 8, designCriterion: crit })), pr = r.primary.result;
    assert.equal(r.primary.test, 'd_optimal_design'); assert.equal(pr.analysis, 'optimal_design'); assert.equal(pr.criterion, crit);
    near(pr.iValue, x.I, 1e-9, crit + ' I'); assert.equal(pr.iBasis, 'region');
    if (crit !== 'I') { near(pr.aValue, x.A, 1e-9, crit + ' A'); near(pr.gMax, x.G, 1e-9, crit + ' G'); near(pr.dEfficiency, x.dEff, 1e-9, crit + ' D eff'); }
    const o = report(r, { name: 'Design', unit: '', key: 'm0', decimals: 0 });
    assert.ok(o.results.includes(`average prediction variance over the factors' ranges ${sig(x.I)}`), o.results);
    assert.ok(o.method.startsWith(crit + '-optimal design'), o.method);
    if (crit === 'I') assert.ok(o.method.includes("the average prediction variance over the factors' ranges"), o.method);
    assert.equal(Reg.of('d_optimal_design').plannedAs({ id: 'd_optimal_design' }, pr), true, 'an A, I or G design runs as planned');
  }
});

test('hardening (round 2): Copy runs keeps text from becoming a formula and turns every minus sign ASCII; mixScale of no rows is refused, not read', () => {
  const F = Reg.of('d_optimal_design');
  const txt = F.runsText({ head: ['Run', '=SUM(A1)', '+x', '@y', '-z', '-5 kept', 'Plain'], rows: [['1', '−1', '−2.5e−3', '20', '30', '1', '2']] });
  const [h, r] = txt.split('\n').map(l => l.split('\t'));
  assert.deepEqual(h, ['Run', "'=SUM(A1)", "'+x", "'@y", "'-z", '-5 kept', 'Plain'], 'text cells that a spreadsheet would read as a formula get an apostrophe');
  assert.deepEqual(r, ['1', '-1', '-2.5e-3', '20', '30', '1', '2'], 'numeric cells: every minus ASCII, never an apostrophe');
  const e = H.mixScale([]);
  assert.equal(e.scale, 0); assert.equal(e.bad, -1); assert.equal(e.empty, true);
});
