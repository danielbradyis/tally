// Job stats-g3-s2 (10 Dec 2026): the screens of rows 3.11 (2^k effects, half-normal plot), 3.12 (fractional factorial, Plackett-Burman), 3.13
// (response surfaces) and 3.23 (Lenth's pseudo standard error), node part: the hand-over, the engine adapter's run and the family's own words for the
// Report (families/doe.js reportDoc), each held against the referenced values (tests/stats-g3s2-data.mjs names each reference); the run the unit and
// n counted in runs everywhere; every engine caution one plain sentence; every refusal a sentence. The result goes through JSON as the page stores it.
// The page part is tests/stats-g3s2-page.test.mjs. Run from tally/: node --test tests/stats-g3s2.test.mjs. MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { load } from '../engine/results/index.mjs';
import { REF, NAMES, sig, termName, rep23Sheet, lenth23Sheet, effects4Sheet, frac26Sheet, frac25Sheet, pbSheet, ccdSheet, saddleSheet, sheet, pb11Design, frac95Design, madeUpY } from './stats-g3s2-data.mjs';
const require = createRequire(import.meta.url);
const H = require('../source/web/handover.js');
const Reg = require('../source/web/families/registry.js');
const E = require('../source/web/engine-adapter.js');
const L = require('../source/web/test-list.js');
const C = require('../source/web/test-chooser.js');
const A = await load();
const tr = (s, v) => String(s).replace(/\{(\w+)\}/g, (m, k) => (v && k in v ? String(v[k]) : m));
const near = (got, want, tol, what) => assert.ok(Number.isFinite(got) && Math.abs(got - want) <= tol * Math.max(1, Math.abs(want)), `${what}: ${got} against ${want}`);
const flat = s => String(s).replace(/[  ]/g, ' ');
const IDS = ['factorial_effects', 'lenth', 'fractional_factorial', 'plackett_burman', 'response_surface'];
const build = (s, chosen = {}) => H.build({ cols: s.cols, labels: { cols: s.roles, sheet: s.sheet }, chosen: Object.assign({ id: s.id, factors: 'one', k: 0, designFactors: s.factors.slice() }, chosen), options: { order: [] }, engine: A });
/* the adapter's run, through JSON as result.js stores it (NaN becomes null) */
const run = async b => { assert.equal(b.ok, true, b.reason); const r = await E.run(A, b); assert.equal(r.ok, true, r.reason); assert.equal(r.primary.result.ok, true, r.primary.result.reason); return JSON.parse(JSON.stringify(r)); };
const said = (b, re) => { const w = E.stopWords(b, tr, { one: 'subject', many: 'subjects' }); assert.ok(/^No test was run: /.test(w) && !/_|undefined/.test(w), w); assert.match(w, re); };
/* the Report's own sentences of the family (families/registry.js reportDoc), with the writer's helpers as plain functions */
const runsText = x => (Array.isArray(x) ? x.map(q => (typeof q === 'string' ? q : q.text)).join('') : String(x));
function report(r) {
  const F = Reg.of(r.primary.test).reportDoc, m = { name: 'Yield', unit: 'g', key: 'y', decimals: 2 };
  const kit = { tr, rich: (t, v) => [tr(t, v)], row: (a, b) => ({ label: a, text: b }), R: () => r, fixed: (v, d) => v.toFixed(d), dp: () => 2, I: s => s, root: globalThis };
  const c = { test: r.primary.test, measures: [m], alpha: 0.05, plan: {}, data: {} }, res = F.results(c, kit);
  return { results: flat(runsText(res.paragraphs[0])), table: res.tables[0], methods: flat(runsText(F.methodsFirst(c, kit))), used: F.usedSentence(c, kit), unit: F.unitSentence(c, kit),
    caption: flat(F.figure(c, kit).caption), method: F.methodName(c, kit), test: F.testRow(c, kit), checks: F.checkRows(c, kit).map(x => x.label + ': ' + x.text).join('\n'), groupsUnit: F.groupsUnit(c, kit),
    words: F.unitWords(c, kit), effects: flat(F.effectRows(c, kit).map(x => x.label + ': ' + x.text).join('\n')) };
}
/* n is counted in runs, the same in every sentence, never in subjects */
const runsSaid = (o, n) => {
  assert.equal(o.used, `All ${n} runs had a value and were used.`);
  assert.ok(o.unit.startsWith(`Each run was one unit of analysis (${n} runs).`), o.unit);
  assert.ok(o.caption.includes(`(n = ${n} runs)`), o.caption);
  assert.equal(o.groupsUnit.split('; ')[1], `${n} runs, the run the unit.`);
  assert.deepEqual(o.words, { one: 'run', many: 'runs' });
  for (const t of Object.values(o).filter(v => typeof v === 'string')) assert.doesNotMatch(t, /subject|_|undefined|NaN/, t);
};

test('registry: the five in one family, on the list in a set of their own with three lines each, in the chooser, each an engine door', () => {
  for (const id of IDS) {
    assert.equal(Reg.of(id).id, 'doe', id);
    assert.equal(L.WORDS[id].length, 3, id + ' has its three lines');
    assert.ok(C.BUILT.has(id), id + ' in the chooser');
    assert.equal(typeof A[id], 'function', id + ' is an engine door');
  }
  assert.deepEqual(L.GROUPS.find(g => g[0] === 'designed experiments')[1], IDS);
  assert.equal(Reg.of('lenth').asks('doe_factors_missing'), true, 'the "You chose" page shows its form for the factors not yet picked');
  assert.equal(Reg.of('lenth').asks('doe_layout'), false);
});

test('3.11 replicated 2^3: each effect, SE, t and P as R lm on the 8 df of the replicates; the words name the effects shown, n = 16 runs', async () => {
  const x = REF.rep23, b = build(rep23Sheet());
  assert.deepEqual([b.unit.n, b.unit.rows, b.unit.design.factors], [16, 16, NAMES.slice(0, 3)]);
  assert.deepEqual(b.unit.design.coding.map(c => [c.letter, c.low, c.high]), [['A', '-1', '1'], ['B', '-1', '1'], ['C', '-1', '1']]);
  const r = await run(b), pr = r.primary.result;
  assert.equal(r.primary.test, 'factorial_effects'); assert.equal(pr.analysis, 'factorial_effects'); assert.equal(pr.dfResidual, x.df);
  near(pr.sigma, x.sigma, 1e-9, 'sigma');
  for (const e of pr.effects) { near(e.effect, x.effect[e.term], 1e-9, 'effect ' + e.term); near(e.se, x.se[e.term], 1e-9, 'se ' + e.term); near(e.t, x.t[e.term], 1e-9, 't ' + e.term); near(e.p, x.p[e.term], 1e-8, 'p ' + e.term); }
  const o = report(r), shown = pr.effects.filter(e => x.p[e.term] < 0.05).map(e => termName(e.term));
  /* fix round 1, item 12: the three largest effects in the sentence, the rest in the table */
  assert.equal(shown.length, 6);
  assert.ok(o.results.startsWith('Temperature, Time and Temperature × Time changed the mean of yield significantly (Temperature: effect '), o.results);
  assert.match(o.results, /3 smaller effects were also significant \(see the table\)\./); assert.doesNotMatch(o.results.split('). ')[0], /Pressure/, 'only three effects in the scientific line');
  assert.ok(o.results.includes(`Temperature: effect ${sig(x.effect.A)} g, t(8) = ${sig(x.t.A, 3)}, P < 0.001`), o.results);
  /* the table: every effect, to four significant figures, the unit in the header */
  assert.deepEqual(o.table.columns, ['Effect', 'Estimate (g)', 'SE (g)', 't', 'P']);
  assert.deepEqual(o.table.rows.map(q => q[1]), pr.effects.map(e => sig(x.effect[e.term])));
  assert.match(o.method, /^two-level factorial model of every effect and interaction, tested on the error of the replicate runs \(Montgomery 2017\)$/);
  runsSaid(o, 16);
});

test('3.11 unreplicated 2^3: no error df, so the effects are judged by Lenth\'s margins, as BsMD and unrepx', async () => {
  const x = REF.lenth23, pr = (await run(build(lenth23Sheet('factorial_effects')))).primary.result;
  assert.equal(pr.dfResidual, 0);
  for (const e of pr.effects) { near(e.effect, x.effect[e.term], 1e-9, 'effect ' + e.term); assert.equal(e.p, null, 'no P without an error term'); }
  near(pr.lenth.pse, x.pse, 1e-9, 'PSE'); near(pr.lenth.me, x.me, 1e-9, 'ME'); near(pr.lenth.sme, x.sme, 1e-9, 'SME');
});

test('3.23 Lenth on an unreplicated 2^4: s0, PSE, ME, SME and the half-normal scores as R; the effects beyond the simultaneous margin named', async () => {
  const c = REF.effects4, x = c.expect, r = await run(build(effects4Sheet())), pr = r.primary.result;
  assert.equal(r.primary.test, 'lenth'); assert.equal(pr.analysis, 'lenth');
  for (const k of ['s0', 'pse', 'df', 'me', 'sme']) near(pr[k], x['lenth.' + k], 1e-8, k);
  for (const h of pr.halfNormal) { near(h.q, x['halfNormal.q.' + h.term], 1e-8, 'q ' + h.term); assert.equal(h.rank, x['halfNormal.rank.' + h.term], 'rank ' + h.term); }
  const fe = r.robustness.find(q => q.test === 'factorial_effects').result;
  for (const e of fe.effects) near(e.effect, x['effect.' + e.term], 1e-8, 'effect ' + e.term);
  const big = fe.effects.filter(e => Math.abs(e.effect) > x['lenth.sme']).map(e => termName(e.term)), o = report(r);
  assert.deepEqual(big, ['Temperature', 'Time', 'Pressure', 'Temperature × Time']);
  assert.ok(o.results.startsWith('Temperature, Time, Pressure and Temperature × Time stood out from the other effects on yield (Lenth'), o.results);
  assert.ok(o.results.includes(`Lenth's pseudo standard error ${sig(x['lenth.pse'])} g; margin of error ${sig(x['lenth.me'])} g, simultaneous margin of error ${sig(x['lenth.sme'])} g, 95%)`), o.results);
  assert.deepEqual(o.table.columns, ['Effect', 'Estimate (g)', 'Stands out']);
  assert.equal(o.table.rows.find(q => q[0] === 'Temperature')[2], 'Beyond SME');
  assert.ok(o.table.rows.every(q => ['Beyond SME', 'Beyond ME', 'No'].includes(q[2])), 'no empty cell');
  /* fix round 1, item 10: the letters on the plot decoded in the legend, so the figure and the table name the same effects */
  assert.ok(o.caption.startsWith('Half-normal plot of the 15 effects on yield (n = 16 runs). Each dot is one effect; A: Temperature; B: Time; C: Pressure; AB: Temperature × Time.'), o.caption);
  assert.ok(o.caption.includes("Dashed lines: Lenth's margin of error (ME) and simultaneous margin of error (SME), 95%."), 'the margins named once, in the legend');
  assert.match(o.method, /^Lenth's method for two-level designs with no repeated runs \(Lenth 1989\)/);
  runsSaid(o, 16);
});

test('3.12 fractional factorial 2^(6-2): main effects and P as R on 9 df, resolution IV and the alias matrix counted on the runs, said in a sentence', async () => {
  const x = REF.frac26, r = await run(build(frac26Sheet())), pr = r.primary.result;
  assert.equal(pr.dfResidual, x.df); assert.equal(pr.resolution, 4); assert.deepEqual(pr.wordsOfLength, x.wordsOfLength);
  for (const e of pr.effects) { near(e.effect, x.effect[e.term], 1e-9, 'effect ' + e.term); near(e.p, x.p[e.term], 1e-8, 'p ' + e.term); }
  for (const [k, v] of Object.entries(x.alias)) assert.ok(Math.abs(pr.aliasMatrix[k] - v) <= 1e-9, 'alias ' + k);
  const o = report(r);
  assert.ok(o.results.includes('The design is of resolution IV: the main effects are not mixed with two-factor interactions, which are mixed with each other.'), o.results);
  assert.ok(o.methods.startsWith('A two-level fractional factorial design of resolution IV in 6 factors (Temperature, Time, Pressure, Speed, Load and Flow) was run in 16 runs.'), o.methods);
  runsSaid(o, 16);
});

test('3.12 fractional factorial 2^(5-2): resolution III said; effects and P as R on 2 df', async () => {
  const x = REF.frac25.expect, r = await run(build(frac25Sheet())), pr = r.primary.result;
  assert.equal(pr.dfResidual, 2); assert.equal(pr.resolution, 3);
  for (const e of pr.effects) { near(e.effect, x['effect.' + e.term], 1e-8, 'effect ' + e.term); near(e.p, x['p.' + e.term], 1e-8, 'p ' + e.term); }
  assert.ok(report(r).results.includes('The design is of resolution III: each main effect is mixed with two-factor interactions, so an effect may come from either.'));
});

test('3.12 Plackett-Burman, 6 factors in 12 runs: effects, SE and P as R on 5 df; the partial aliasing in one plain sentence', async () => {
  const x = REF.pb.expect, r = await run(build(pbSheet())), pr = r.primary.result;
  assert.equal(pr.dfResidual, x.dfResidual); assert.equal(pr.partialAliasing, true);
  for (const e of pr.effects) { near(e.effect, x['effect.' + e.term], 1e-8, 'effect ' + e.term); near(e.se, x['seEffect.' + e.term], 1e-8, 'se ' + e.term); near(e.p, x['p.' + e.term], 1e-8, 'p ' + e.term); }
  const o = report(r);
  assert.ok(o.results.includes('Some main effects are partly mixed with two-factor interactions, so a large interaction can shift them.'), o.results);
  assert.ok(o.checks.includes('Notes: Some main effects are partly mixed'), 'the caution is in the Report\'s checks too');
  assert.match(o.method, /Plackett and Burman 1946/);
  runsSaid(o, 12);
});

test('3.13 response surface, rotatable CCD in 3 factors: coefficients, lack of fit, the stationary point and eigenvalues as R; a maximum, said', async () => {
  const x = REF.ccd.expect, b = build(ccdSheet());
  assert.deepEqual(b.options, { order: 2 }); assert.equal(b.unit.design.points.length, 18);
  const r = await run(b), pr = r.primary.result;
  for (const c of pr.coefficients) { near(c.estimate, x['coef.' + c.label], 1e-8, c.label); near(c.se, x['se.' + c.label], 1e-8, 'se ' + c.label); }
  near(pr.r2, x.r2, 1e-8, 'R2'); near(pr.lackOfFit.F, x['lof.F'], 1e-8, 'lack of fit F'); near(pr.lackOfFit.p, x['lof.p'], 1e-8, 'lack of fit P');
  pr.canonical.stationary.forEach((v, i) => near(v, x['stationary.x' + (i + 1)], 1e-8, 'xs' + i)); near(pr.canonical.stationaryValue, x['stationary.yhat'], 1e-8, 'yhat');
  pr.canonical.eigenvalues.forEach((v, i) => near(v, x['eigen.' + i], 1e-8, 'eigen ' + i));
  assert.equal(pr.canonical.nature, 'maximum');
  const o = report(r), at = pr.canonical.stationary.map((v, i) => NAMES[i] + ' ' + sig(v)).join(', ');
  assert.ok(o.results.startsWith(flat(`The fitted surface of yield has a maximum at ${at}, where yield is predicted to be ${sig(x['stationary.yhat'])} g (second-order model, R²`)), o.results);
  assert.ok(o.results.includes(`lack of fit F(${REF.ccd.expect['lof.df']}, ${REF.ccd.expect['pureError.df']}) = ${sig(x['lof.F'], 3)}, P = ${x['lof.p'].toPrecision(2)}`), o.results);
  assert.deepEqual(o.table.columns, ['Term', 'Coefficient', 'SE', 't', 'P']);
  assert.deepEqual(o.table.rows.map(q => q[0]).slice(0, 5), ['Intercept', 'Temperature', 'Time', 'Pressure', 'Temperature × Time']);
  assert.match(o.method, /^second-order response surface model by least squares, with its canonical analysis \(Box and Wilson 1951; Box and Draper 2007\)$/);
  assert.ok(o.caption.startsWith('Contours of the fitted yield (g) over Temperature and Time, the other factors at the middle of their settings. Each dot is one run (n = 18 runs).'), o.caption);
  runsSaid(o, 18);
});

test('3.13 response surface, 2 factors: a saddle point as rsm, said plainly; a first-order model gives the direction of steepest ascent', async () => {
  const x = REF.saddle, r = await run(build(saddleSheet())), pr = r.primary.result;
  assert.equal(pr.canonical.nature, 'saddle');
  pr.canonical.stationary.forEach((v, i) => near(v, x.xs[i], 1e-9, 'xs' + i)); near(pr.lackOfFit.F, x.lofF, 1e-9, 'lack of fit F');
  assert.match(report(r).results, /^The fitted surface of yield has a saddle point at Temperature [−\d.]+, Time [−\d.]+ \([\d.]+ g\): it rises one way and falls another/);
  const q = (await run(build(saddleSheet(), { designOrder: 1 }))).primary.result;
  assert.equal(q.canonical, undefined); assert.equal(q.steepestAscent.length, 2);
  assert.match(report({ ...r, primary: { test: 'response_surface', result: q } }).results, /^Yield rose fastest along the direction Temperature [−\d.]+, Time [−\d.]+, per unit of each factor \(first-order model/);
});

test('settings as words: a known pair (low, high) in that order; any other pair by first appearance, said in one sentence', async () => {
  const s = lenth23Sheet('factorial_effects');
  s.cols[1].cells = s.cols[1].cells.map(v => (v === '-1' ? 'low' : 'high'));
  s.cols[2].cells = s.cols[2].cells.map(v => (v === '-1' ? 'Brand X' : 'Brand Y'));
  const b = build(s);
  assert.deepEqual(b.unit.design.coding.slice(0, 2).map(c => [c.low, c.high, c.by]), [['low', 'high', 'words'], ['Brand X', 'Brand Y', 'order']]);
  const r = await run(b);
  near(r.primary.result.effects[0].effect, REF.lenth23.effect.A, 1e-9, 'the same effects as with -1 and +1');
  const lines = Reg.of('lenth').noteLines(Object.assign({}, { T: 'factorial_effects', coding: b.unit.design.coding, eff: r.primary.result, len: r.primary.result.lenth, pr: r.primary.result }), tr);
  assert.deepEqual(lines, ['Time: "Brand X" was taken as the low setting and "Brand Y" as the high one, so a positive effect means a higher mean at "Brand Y".']);
});

test('every engine caution is one plain sentence: Lenth with most effects zero; a lack of fit with no repeated settings', async () => {
  const z = JSON.parse(JSON.stringify(await A.lenth([0, 0, 0, 0, 0, 2, 5])));
  assert.ok(z.ok && z.warnings.includes('zero-median'));
  const F = Reg.of('lenth'), one = (x, re) => { const l = F.noteLines(x, tr); assert.equal(l.length, 1, l.join(' | ')); assert.match(l[0], re); assert.doesNotMatch(l[0], /_|zero-median|reason/); };
  one({ T: 'lenth', coding: [], eff: { effects: [] }, len: z, pr: z }, /^More than half the effects are exactly zero, so Lenth's margins are zero/);
  const s = saddleSheet(); s.cols.forEach(c => c.cells.splice(-4));   /* one centre run of five left: no setting repeated */
  const q = (await run(build(s))).primary.result;
  assert.equal(q.lackOfFit.reason, 'no-replicates');
  const l = F.noteLines({ T: 'response_surface', coding: [], pr: q, alpha: 0.05 }, tr);
  assert.ok(l.includes('No setting was run more than once, so the lack of fit could not be tested.'), l.join(' | '));
  for (const t of l) assert.doesNotMatch(t, /_|no-replicates|reason/);
});

test('refusals: no factors, a factor with 3 settings, a surface factor that is not a number or has too few settings, each in a sentence', async () => {
  const s = rep23Sheet(), none = build(s, { designFactors: [] });
  assert.equal(none.reason, 'doe_factors_missing'); said(none, /choose the columns of the factors/);
  const t = sheet('factorial_effects', REF.lenth23.design, REF.lenth23.y, { extra: { name: 'Operator', cells: ['Ann', 'Bo', 'Cy', 'Ann', 'Bo', 'Cy', 'Ann', 'Bo'] } });
  const three = build(t, { designFactors: ['Temperature', 'Operator'] });
  assert.equal(three.reason, 'doe_not_two_levels'); said(three, /^No test was run: Operator has 3 settings, and each factor of a two-level design needs exactly 2\.$/);
  const u = ccdSheet(); u.cols[1].cells[0] = 'cold';
  const word = build(u); assert.equal(word.reason, 'doe_levels_not_numbers'); said(word, /"cold" in Temperature is not a number/);
  const two = build(lenth23Sheet('response_surface'));
  assert.equal(two.reason, 'doe_surface_levels'); said(two, /Temperature has 2 settings, and this model needs at least 3/);
  assert.equal(build(lenth23Sheet('response_surface'), { designOrder: 1 }).ok, true, 'a first-order model takes 2 settings');
  for (const id of IDS) { const w = L.reason(id, Reg.test(id), { k: 2, many: 'plants', one: 'plant', code: 'doe_factors_missing' }, tr); assert.match(w, /you choose the factors when you choose this test\.$/, id); assert.doesNotMatch(w, /block|pair/i); }
});

test('a test picked from the list: the five are list-only (result.js and report-writer.js listOnly), so no "Tally would have chosen" is shown for them', () => {
  for (const id of IDS) assert.equal(Reg.of(id).listOnly, true, id);
  assert.match(L.weakerNote('welch', "Welch's t-test", { many: 'plants', one: 'plant', k: 2 }, tr), /^Tally would have chosen Welch's t-test\./);
});

test('fix 2: the residual SD of a fraction and of Plackett-Burman is given (sigma from the main-effects fit), in the Report and its df', async () => {
  const pb = REF.pb.expect, r = await run(build(pbSheet())), pr = r.primary.result;
  /* orthogonal +-1 columns: SE of an effect = 2 sigma / sqrt(n), so sigma = SE sqrt(n) / 2 (R's SE) */
  near(pr.sigma, pb['seEffect.A'] * Math.sqrt(12) / 2, 1e-8, 'Plackett-Burman sigma');
  assert.ok(report(r).effects.includes(`Residual SD: ${sig(pb['seEffect.A'] * Math.sqrt(12) / 2)} g (5 df)`), report(r).effects);
  const f = await run(build(frac26Sheet())), q = f.primary.result;
  near(q.sigma, q.effects[0].se * 4 / 2, 1e-9, 'fraction sigma');
  assert.match(report(f).effects, /^Residual SD: [\d.]+ g \(9 df\)$/);
});

test('fix 3: fractions and Plackett-Burman take up to runs - 1 factors: 11 factors in 12 runs, 2^(9-5); factorial and Lenth keep 8', async () => {
  const effect = (d, y, j) => { const m = s => { const v = y.filter((_, i) => d[i][j] === s); return v.reduce((a, b) => a + b, 0) / v.length; }; return m(1) - m(-1); };
  for (const [id, d] of [['plackett_burman', pb11Design()], ['fractional_factorial', frac95Design()]]) {
    const y = madeUpY(d), s = sheet(id, d, y), b = build(s);
    assert.equal(b.ok, true, id + ': ' + b.reason);
    const r = await run(b), pr = r.primary.result;
    assert.equal(pr.effects.length, d[0].length, id);
    pr.effects.forEach((e, j) => near(e.effect, effect(d, y, j), 1e-9, id + ' effect ' + e.term));
    assert.equal(pr.dfResidual, d.length - 1 - d[0].length, id);
    const over = sheet(id, d.slice(0, d[0].length), y.slice(0, d[0].length));   /* as many runs as factors: one too few */
    const no = build(over); assert.equal(no.reason, 'doe_too_many_factors', id);
    said(no, new RegExp(`${d[0].length} factors were chosen, and this analysis takes at most ${d[0].length - 1}\\.`));
  }
  const nine = sheet('factorial_effects', frac95Design(), madeUpY(frac95Design()));
  assert.equal(build(nine).reason, 'doe_too_many_factors', 'the full factorial keeps its cap of 8');
  assert.equal(build(Object.assign(nine, { id: 'lenth' })).reason, 'doe_too_many_factors', "Lenth's test keeps its cap of 8");
});

test('fix 4: Lenth\'s test on replicated runs: the t tests on the repeated runs instead, said plainly; never "no repeat runs" or "unreplicated"', async () => {
  const x = REF.rep23, r = await run(build(rep23Sheet(), { id: 'lenth' })), o = report(r);
  assert.equal(r.primary.test, 'lenth');
  const note = "Some runs were repeated, so each effect was tested by a t test on the error of the repeated runs, in place of Lenth's method, which is for designs with no repeated runs.";
  assert.ok(o.results.includes(note), o.results);
  assert.ok(o.checks.includes(note), 'in the Report checks too');
  assert.ok(o.results.includes(`Temperature: effect ${sig(x.effect.A)} g, t(8) = ${sig(x.t.A, 3)}, P < 0.001`), o.results);
  assert.deepEqual(o.table.columns, ['Effect', 'Estimate (g)', 'SE (g)', 't', 'P']);
  for (const t of [o.test, o.method, o.methods, o.results, o.checks]) assert.doesNotMatch(t, /no repeat runs|unreplicated|as no run/i, t);
  assert.match(o.test, /t test on the error of the repeated runs \(8 df\)/);
  /* the same path from the fraction and Plackett-Burman with runs left over: t tests, never Lenth's wording */
  for (const s of [frac26Sheet(), pbSheet()]) { const q = report(await run(build(s))); assert.doesNotMatch(q.test + q.method, /Lenth|no runs were left/, q.test); }
});

test('fix 5: a fraction analysed by factorial effects or Lenth: each effect labelled with its alias chain (to two-factor interactions) and the resolution said', async () => {
  for (const id of ['factorial_effects', 'lenth']) {
    const s = frac25Sheet(); s.id = id;   /* 2^(5-2), D = AB and E = AC */
    const r = await run(build(s)), o = report(r), rows = o.table.rows.map(q => q[0]);
    assert.ok(rows.includes('Speed = Temperature × Time'), id + ': ' + rows.join(' | '));
    assert.ok(rows.includes('Load = Temperature × Pressure'), id + ': ' + rows.join(' | '));
    assert.ok(rows.includes('Temperature = Time × Speed = Pressure × Load'), id + ': ' + rows.join(' | '));
    assert.equal(rows.length, 7, id + ': seven effects estimated from eight runs');
    assert.ok(o.results.includes('The design is of resolution III: each main effect is mixed with two-factor interactions, so an effect may come from either.'), id + ': ' + o.results);
    assert.ok(o.results.includes('The runs are a fraction of the full design: each effect shown is mixed with the effects named beside it, and with interactions of three or more factors.'), o.results);
    assert.doesNotMatch(o.results, /could not be estimated/, 'no long list of the effects left out');
  }
  /* a full factorial: no alias chains, no resolution sentence */
  const f = report(await run(build(rep23Sheet())));
  assert.ok(f.table.rows.every(q => !q[0].includes('=')), 'no chains on a full factorial');
  assert.doesNotMatch(f.results, /resolution|fraction/);
});

test('fix 6: picks read from storage keep only the design fields, in their own shape; hostile keys and oversize lists are dropped', async () => {
  const { default: vm } = await import('node:vm'), fs = await import('node:fs'), path = await import('node:path');
  const web = new URL('../source/web/', import.meta.url).pathname, mem = new Map();
  const ls = { getItem: k => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) };
  const many = Array.from({ length: 30 }, (_, i) => 'F' + i);
  mem.set('tally.projects', '{"v":1,"folders":[],"projects":[{"id":"p-1","name":"Runs","plan":{"answers":{}},"picks":{'
    + '"__proto__":{"designBlock":"x"},"constructor":{"designBlock":"x"},"prototype":{"designBlock":"x"},'
    + '"rcbd":{"__proto__":{"polluted":true},"designBlock":"Block","id":"welch","name":"x","family":"x","several":"x","unsupported":"x","evil":"y","designRandom":"yes"},'
    + '"latin_square":{"designRow":"Day","designCol":"' + 'P'.repeat(300) + '","designRandom":true},'
    + '"factorial_effects":{"designFactors":["Temperature","Time"],"designOrder":2},'
    + '"lenth":{"designFactors":' + JSON.stringify(many) + '},"response_surface":{"designFactors":["A",3],"designOrder":3},'
    + '"bad id!":{"designBlock":"Block"}}}]}');
  const ctx = vm.createContext({ console, localStorage: ls, crypto: globalThis.crypto }); ctx.globalThis = ctx; ctx.UI = { el: () => ({}) }; ctx.TallyIcons = { svg: () => '' };
  for (const f of ['i18n.js', 'project.js']) vm.runInContext(fs.readFileSync(path.join(web, f), 'utf8'), ctx, { filename: f });
  const p = ctx.TallyProjects.load().projects[0], picks = p.picks;
  assert.equal(JSON.stringify(picks), JSON.stringify({ rcbd: { designBlock: 'Block' }, latin_square: { designRow: 'Day', designRandom: true }, factorial_effects: { designFactors: ['Temperature', 'Time'], designOrder: 2 } }));
  assert.equal(Object.getPrototypeOf(picks), vm.runInContext('Object.prototype', ctx), 'no prototype set from the file');
  assert.equal(Object.getPrototypeOf(picks.rcbd), vm.runInContext('Object.prototype', ctx));
  assert.equal(({}).polluted, undefined); assert.equal(vm.runInContext('({}).polluted', ctx), undefined);
});

test('polish: the Report says what an effect is (two-level designs only)', async () => {
  const line = 'Each effect is the mean at +1 minus the mean at −1 (twice the regression coefficient).';
  for (const sh of [rep23Sheet(), effects4Sheet(), frac26Sheet(), pbSheet()]) { const o = report(await run(build(sh))); assert.ok(o.unit.includes(line), o.unit); }
  assert.ok(!report(await run(build(ccdSheet()))).unit.includes(line), 'not for a response surface');
});
