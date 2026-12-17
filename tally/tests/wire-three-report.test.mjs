// The wire-three job, report words (5 Dec 2026): the written report of ANCOVA, the additive model and the Cox model with
// three factors (report-writer.js through each family's report words, report-page.js, the Word file's blocks) says what
// the other tests' reports say: the units and the groups (Methods), the result sentence with the estimate, its 95% CI and
// P (Results), the test as fitted (How the test was chosen), the checks, the software, and n as experimental units.
// Every number expected here comes from the stored references, never from the engine: R 4.3.3 car and emmeans and
// statsmodels 0.15.0 for ANCOVA (refs-2.json G7.ancova.1, REF.g7hc3), statsmodels for the additive model (REF.additive),
// R survival::coxph and car::Anova for the Cox model (refs-threefactor.json times[0]).
// Run from tally/: node --test tests/wire-three-report.test.mjs. MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getWorld, csvText } from '../tools/one-pagers/lib.mjs';
import { CASES, G7, REF, COX, ancovaCagesCase, ancovaTwoCase } from './wire-three-data.mjs';
import { num, sig2, says, holm, ratio, sayP } from './wire-three-page.mjs';
// changed 6 Dec 2026 on Daniel's words (job figure-words; design/raw/2026-12-05-daniel-sheet-panel-figures-report-review-stop-chat-session_01UZiJVCuHyTSv8Uu18GMX1r.txt): "you can give the < 0.001 in the main and the actual number in brackets"; "don't start sentences with numbers"; "the methods written there is bad and not a coherent paragraph"

const W = await getWorld();
globalThis.TallyEngineA = W.A;   /* the engine's unit means for the hand-over, as the page has them (window.TallyEngineA) */

/* the report of one case, as the Report page computes it: { c, d, report, si, figure } or { reason } */
async function reportOf(c) {
  const { A, Adapter, W: Wr, Report, X, D } = W, n = c.cols[0].cells.length;
  const t = D.tableFromText(csvText(c.cols.map(x => x.name), Array.from({ length: n }, (_, i) => c.cols.map(x => x.cells[i]))), 'Example');
  X.applyMeta(t, { cols: c.cols.map(() => ({})), marks: {} });
  t.meta.labels = { cols: c.roles, sheet: c.sheet || { layout: 'long', differs: 'given', together: false } };
  const answers = { org: 'mouse', groups: c.order, measure: c.cols.find((_, j) => c.roles[j].role === 'measure').name.replace(/\s*\(.*$/, ''), flow: { rows: {}, choice: Object.assign({ id: c.id, k: c.order.length, factors: 'one' }, c.choice) } };
  const p = { id: 'p-1', name: 'Example', title: 'Example', plan: { answers, sealed: null },
    result: { ok: true, at: '2026-12-05T10:00:00.000Z', planned: { id: c.id, test: c.id, alpha: 0.05, pairs: 1, control: c.order[0] }, primary: { test: c.id, result: { ok: true } } }, runs: [] };
  const cc = await Report.compute(t, p, A, Adapter, X);
  if (cc.reason) return { reason: cc.reason };
  const d = { inputs: cc, report: Wr.report(cc.plan, cc.results, cc.data), si: Wr.si(cc.plan, cc.results, cc.data) };
  return { c: cc, d, p, report: Report.copyText(d, 'report'), si: Report.copyText(d, 'si'), figure: Report.figure1(d, 170) };
}
const T20 = 2.085963447265837;   /* qt(0.975, 20) in R 4.3.3: the adjusted means' 95% CI from emmeans' SE */
function g7Report(r) {
  const e = G7.checks.find(q => /^R /.test(q.source)).values, x = G7.expect, hp = holm([REF.g7hc3.B.pOls, REF.g7hc3.C.pOls]);
  says(assert, r.report, `F(2, 20) = ${num(e['g.F'], 2)}, P ${sayP(e['g.p'], false)}`, 'test (R car)');
  says(assert, r.report, `B minus A: ${num(REF.g7hc3.B.est, 2)} g`, 'B minus A (statsmodels)'); says(assert, r.report, `P ${sayP(hp[0], true)})`, 'Holm P of B minus A');
  says(assert, r.report, `C minus A: ${num(REF.g7hc3.C.est, 2)} g`, 'C minus A (statsmodels)'); says(assert, r.report, `P ${sayP(hp[1], true)}).`, 'Holm P of C minus A');
  [0, 1, 2].forEach(i => says(assert, r.report, `${num(x['adjMean.' + i], 2)} (${num(x['adjMean.' + i] - T20 * x['adjMean.se.' + i], 2)} to ${num(x['adjMean.' + i] + T20 * x['adjMean.se.' + i], 2)})`, 'adjusted mean ' + i + ' (R emmeans)'));
  says(assert, r.report, `Start weight 1 ${num(e['x.F'], 2)}`, 'covariate F in the model table (R)');
  says(assert, r.si, `(F(2, 18) = ${num(e['slopes.F'], 2)}, P = ${num(e['slopes.p'], 2)})`, 'homogeneity of slopes (R)');
  says(assert, r.si, 'Test: Analysis of covariance (ANCOVA) of end weight allowing for the start weight (Type II sums of squares; adjusted means at the mean start weight)', 'the method');
  says(assert, r.si, "Holm's adjustment of P (the 95% CIs are not adjusted)", 'what is adjusted');
  says(assert, r.si, 'Software\nTally', 'the software');
  assert.equal(r.figure.ok, true, String(r.figure.reason));
}

test('report: ANCOVA, three groups (G7.ancova.1): the report and the supplementary information give R\'s and statsmodels\' numbers', async () => {
  const r = await reportOf(CASES.ancova());
  assert.equal(r.reason, undefined, String(r.reason));
  g7Report(r);
  says(assert, r.report, 'Twenty-four mice (Mus musculus; M001 to M024) were studied, 7 to 9 in each of 3 groups: A, B and C.', 'units and groups (Methods)');
  says(assert, r.report, 'Allowing for the start weight, end weight did not differ significantly between the groups (F(2, 20)', 'the plain sentence');
  says(assert, r.report, 'Figure 1. End weight (g) by group (n = 7 to 9 mice per group).', 'n in the legend');
  assert.doesNotMatch(r.report + r.si, /no wording yet/);
});

test('report: ANCOVA on mice in cages: the report is written on the 24 cages (the 48 mice said once), the numbers still G7\'s', async () => {
  const r = await reportOf(ancovaCagesCase());
  assert.equal(r.reason, undefined, String(r.reason));
  g7Report(r);
  says(assert, r.report, '24 cages', 'n = cages in Methods');
  says(assert, r.report, '48', 'the mice said once');
  says(assert, r.report, 'n = 7 to 9 cages per group', 'cages in the legend');
  says(assert, r.si, 'each cage was averaged and counted once: the cage is the unit', 'independence: the cage is the unit');
  assert.doesNotMatch(r.report, /48 cages|24 mice/);
});

test('report: ANCOVA, two groups (REF.ancovaLog.raw): one adjusted difference with its t test, no adjustment', async () => {
  const R = REF.ancovaLog.raw, r = await reportOf(ancovaTwoCase());
  assert.equal(r.reason, undefined, String(r.reason));
  says(assert, r.report, `adjusted mean difference, trt minus ctl: ${num(R.est, 2)} g, 95% CI ${num(R.lo, 2)} to ${num(R.hi, 2)} g;`, 'the difference (statsmodels)');
  says(assert, r.si, 'Several comparisons: Only one comparison is made, so no adjustment was needed', 'one comparison');
});

test('report: additive model (REF.additive): statsmodels\' numbers, and the blocks named in the method', async () => {
  const R = REF.additive, hp = holm([R.B.p, R.C.p]), r = await reportOf(CASES.additive());
  assert.equal(r.reason, undefined, String(r.reason));
  says(assert, r.report, `F(2, ${R.dfRes}) = ${num(R.F, 2)}, P ${sayP(R.p, false).replace(/ \(.*$/, '')})`, 'test');
  says(assert, r.report, `B minus A: ${num(R.B.est, 2)} g, 95% CI ${num(R.B.lo, 2)} to ${num(R.B.hi, 2)} g;`, 'B minus A'); says(assert, r.report, `P ${sayP(hp[0], true).replace(/ \[.*$/, '')})`, 'Holm P B');
  says(assert, r.report, `C minus A: ${num(R.C.est, 2)} g, 95% CI ${num(R.C.lo, 2)} to ${num(R.C.hi, 2)} g;`, 'C minus A'); says(assert, r.report, `P ${sayP(hp[1], true).replace(/ \[.*$/, '')})`, 'Holm P C');
  for (const g of ['A', 'B', 'C']) says(assert, r.report, num(R.adjMeans[g], 2) + ' (', 'adjusted mean ' + g);
  says(assert, r.si, 'Test: General linear model of end weight with no interaction, allowing for sex, batch and the start weight', 'the method');
  says(assert, r.si, 'with every level of sex and batch weighted equally, at the mean start weight', 'how the adjusted means are made');
  says(assert, r.report, 'averaged over sex and batch', 'the legend');
});

test('report: Cox model with three factors (R coxph): the interaction that decided, each hazard ratio with its interval and Holm P', async () => {
  const r = await reportOf(CASES.cox3());
  assert.equal(r.reason, undefined, String(r.reason));
  const top = COX.t3.find(q => q.term === 'A:B:C'), NAME = { A: 'Treatment', B: 'Sex', C: 'Diet' }, term = t => t.split(':').map(k => NAME[k]).join(' × ');
  says(assert, r.report, `Cox model, Treatment × Sex × Diet interaction: LR χ²(1) = ${num(top.value, 2)}, P ${sayP(top.p, false)}`, 'three-way interaction');
  for (const q of COX.contrasts) { says(assert, r.report, `In the ${q.atB} and ${q.atC} subgroup, the hazard `, 'subgroup ' + q.atB + q.atC); says(assert, r.report, `(hazard ratio ${ratio(Math.exp(q.logEstimate))}, 95% CI ${ratio(Math.exp(q.lower))} to ${ratio(Math.exp(q.upper))}; Holm-adjusted P ${sayP(q.pHolm, true)})`, 'hazard ratio ' + q.atB + q.atC); }
  for (const q of COX.t3) says(assert, r.report, `${term(q.term)}\t${q.df}\t${num(q.value, 2)}`, 'Type III row ' + q.term);
  says(assert, r.report, 'In total, 160 mice (Mus musculus; F001 to F160) were studied, 20 in each of 8 combinations of treatment (ctl, trt), sex (f, m) and diet (x, z).', 'units and factors (Methods)');
  says(assert, r.report, 'The 95% CIs are not adjusted for multiple comparisons.', 'what is adjusted');
  says(assert, r.si, 'Type III likelihood-ratio test', 'the method'); says(assert, r.si, 'Censoring:', 'censoring checked');
  says(assert, r.report, 'n = 20 mice per group', 'n in the legend');
  assert.equal(r.figure.ok, true, String(r.figure.reason));
  assert.equal((r.figure.svg.match(/<svg\b/g) || []).length, 5, 'one figure of four panels, one for each sex and diet');
});

test('report: the Word file of each of the three has the result sentence, the tables and Figure 1', async () => {
  for (const c of [CASES.ancova(), CASES.additive(), CASES.cox3()]) {
    const r = await reportOf(c), raster = globalThis.TallyReport.raster;
    assert.equal(r.reason, undefined, c.id + ': ' + r.reason);
    globalThis.TallyReport.raster = async () => new Uint8Array([137, 80, 78, 71]);
    try {
      const blocks = await W.Report.wordBlocks(r.d, 'report', r.p), text = JSON.stringify(blocks);
      assert.ok(blocks.find(b => b.kind === 'figure'), c.id + ': the figure');
      assert.equal(blocks.filter(b => b.kind === 'table').length, 2, c.id + ': the table of groups and the table of the model');
      assert.match(text, c.id === 'cox3' ? /Cox model/ : /Allowing for/, c.id + ': the result sentence');
      const si = await W.Report.wordBlocks(r.d, 'si', r.p);
      assert.match(JSON.stringify(si), /How the test was chosen/, c.id + ': the supplementary information');
    } finally { globalThis.TallyReport.raster = raster; }
  }
});

/* a bug found on 5 Dec 2026 while making the one-page sheet: the engine names the treatment's interactions 'factor:B' and 'factor:C',
   but the words looked for 'A:B' and 'A:C' (the made-up result of the review-fix test), so with both two-way interactions clear and the
   three-way not, the line cited the three-way term only. Real data (the cox3 sheet's flies): the line cites the two that decided. */
test('words: the Cox model on real data cites the two-way interactions that decided, not the three-way term alone', async () => {
  const { SPECS } = await import('../tools/one-pagers/specs.mjs'), { runSpec } = await import('../tools/one-pagers/lib.mjs');
  const r = await runSpec(SPECS.cox3.spec);
  assert.equal(r.ok, true, String(r.reason));
  assert.equal(r.primary.effect.reason, 'both_two_way_interactions_present');
  says(assert, r.text, 'The effect of own diet on age at death depended on sex and grandmother\'s diet (Cox model;', 'the plain sentence');
  assert.match(r.text.replace(/\s+/g, ' '), /Own diet × Sex × Grandmother's diet interaction not significant: LR χ²\(1\) = [\d.]+, P = [\d.]+; Own diet × Sex interaction: LR χ²\(1\) = [\d.]+, P [<=] [^;]+; Own diet × Grandmother's diet interaction: LR χ²\(1\) = [\d.]+, P = [\d.]+/);
});

/* review round 1 (4 Dec 2026): the Several comparisons row said every P in the report was adjusted, but the F test of the
   model (ANCOVA, additive) is a single test and its P is not adjusted. The row scopes the claim to the comparisons. */
test('words: the Several comparisons row of ANCOVA and the additive model says only the comparisons\' P are adjusted, not the F test', async () => {
  for (const c of [CASES.ancova(), CASES.additive()]) {
    const r = await reportOf(c);
    assert.equal(r.reason, undefined, c.id + ': ' + r.reason);
    assert.doesNotMatch(r.si, /every P in the report is already adjusted/, c.id + ': the old, unscoped claim');
    says(assert, r.si, "Holm's adjustment was applied; every P of a comparison in the report is already adjusted; the F test of the model is a single test, so its P is not adjusted", c.id + ': the scoped claim');
  }
});
