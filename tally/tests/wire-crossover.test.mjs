// Job dead-ends, crossover builder (5 Dec 2026): the crossover tests from the sheet to the Result page (families/crossover.js).
// The numbers on the page equal the independent references of engine/results/test/paired.test.mjs (its REF: statsmodels OLS
// with unit, period and treatment for xover, logxover and crossover3; SciPy for xoverrank and mainlandgart), to the digits shown.
// Run from tally/: node build.mjs && node --test tests/wire-crossover.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium, openResult, num, sig2, says, sayP, sayPP } from './wire-three-page.mjs';
// changed 6 Dec 2026 on Daniel's words (job figure-words; design/raw/2026-12-05-daniel-sheet-panel-figures-report-review-stop-chat-session_01UZiJVCuHyTSv8Uu18GMX1r.txt): "you can give the < 0.001 in the main and the actual number in brackets"
import { REF, xoverCase, rankCase, mgCase, c3Case } from './crossover-cases.mjs';

for (const [id, ref, name] of [['xover', REF.xover.raw, 'mean difference, T minus R:'], ['logxover', null, 'ratio T over R:']]) {
  test(`page: ${id} (statsmodels OLS with unit, period and treatment): the estimate, its 95% CI and P are the reference's`, { skip: !chromium && 'no browser' }, async () => {
    const b = await chromium.launch();
    try {
      const r = await openResult(b, xoverCase(id));
      assert.deepEqual(r.errors, []); assert.equal(r.alert, ''); assert.equal(r.result.primary.test, id);
      const X = REF.xover, est = id === 'xover' ? num(ref.diff, 2) : num(Math.exp(X.diff), 2), lo = id === 'xover' ? num(ref.ci[0], 2) : num(Math.exp(X.ci95[0]), 2), hi = id === 'xover' ? num(ref.ci[1], 2) : num(Math.exp(X.ci95[1]), 2);
      says(assert, r.after, `${name} ${est}`, 'estimate'); says(assert, r.after, `95% CI ${lo} to ${hi}`, '95% CI');
      says(assert, r.after, `P ${sayP(id === 'xover' ? ref.p : X.p, false)}`, 'P');
      says(assert, r.details, `t(${X.df})`, 'df');   // in All the details since plain words
      if (id === 'logxover') says(assert, r.details, `${num(Math.exp(X.ci90[0]), 2)} to ${num(Math.exp(X.ci90[1]), 2)}`, '90% CI');
      assert.ok(r.figure && r.figure.svgs >= 1 && !r.figure.error, 'the figure');
    } finally { await b.close(); }
  });
}

test('page: xoverrank (SciPy): U, the exact P and half the Hodges-Lehmann shift are the reference\'s', { skip: !chromium && 'no browser' }, async () => {
  const X = REF.xoverrank, b = await chromium.launch();
  try {
    const r = await openResult(b, rankCase());
    assert.deepEqual(r.errors, []); assert.equal(r.alert, ''); assert.equal(r.result.primary.test, 'xoverrank');
    says(assert, r.details, `U = ${X.U}`, 'U'); says(assert, r.after, `P ${sayP(X.pPerm, false)}`, 'exact P');
    says(assert, r.after, `Hodges-Lehmann estimate, T minus R: ${num(X.hlHalf, 1)}`, 'half the shift');
    says(assert, r.details, 'Interval method', 'the interval method named in the details'); says(assert, r.details, 'Hodges-Lehmann, normal approximation', 'which method');
    assert.ok(r.figure && r.figure.svgs >= 1 && !r.figure.error, 'the figure');
  } finally { await b.close(); }
});

test('page: mainlandgart (SciPy Fisher): the P and the square root of the conditional odds ratio and of its interval', { skip: !chromium && 'no browser' }, async () => {
  const M = REF.mainland, b = await chromium.launch();
  try {
    const r = await openResult(b, mgCase());
    assert.deepEqual(r.errors, []); assert.equal(r.alert, ''); assert.equal(r.result.primary.test, 'mainlandgart');
    says(assert, r.after, `odds ratio, T against R: ${num(Math.sqrt(M.orCond), 2)}, 95% CI ${num(Math.sqrt(M.ci[0]), 2)} to ${num(Math.sqrt(M.ci[1]), 2)}`, 'odds ratio and CI');
    says(assert, r.after, `P ${sayP(M.p, false)}`, 'P');
    assert.ok(r.figure && r.figure.svgs === 1 && !r.figure.error, 'the figure');
  } finally { await b.close(); }
});

test('page: crossover3 (statsmodels OLS): the pairs, their 95% CIs; the uncorrected F in the details', { skip: !chromium && 'no browser' }, async () => {
  const C = REF.crossover3, N = ['A', 'B', 'C'], b = await chromium.launch();
  try {
    const r = await openResult(b, c3Case());
    assert.deepEqual(r.errors, []); assert.equal(r.alert, ''); assert.equal(r.result.primary.test, 'crossover3');
    for (const q of C.pairs) { says(assert, r.after, `${num(Math.abs(q.est), 2)}`, 'pair ' + q.of); assert.match(r.after, new RegExp(`${q.est >= 0 ? 'higher' : 'lower'} under ${N[q.of[0]]} than under ${N[q.of[1]]}`)); }
    says(assert, r.details, `F(2, 20) = ${num(C.F, 2)}`, 'uncorrected F');
    assert.ok(r.figure && r.figure.svgs >= 1 && !r.figure.error, 'the figure');
  } finally { await b.close(); }
});

test('page: crossovertime (R survival coxph, stratified by each one): the hazard ratio, its profile 95% CI and the LR test are R\'s', { skip: !chromium && 'no browser' }, async () => {
  const { timeCase, SURV3 } = await import('./crossover-cases.mjs');
  const e = SURV3.two.ref, b = await chromium.launch();
  try {
    const r = await openResult(b, timeCase());
    assert.deepEqual(r.errors, []); assert.equal(r.alert, ''); assert.equal(r.result.primary.test, 'crossovertime');
    says(assert, r.after, `hazard ratio, B against A: ${num(Math.exp(e.coef[0]), 2)}, 95% CI ${num(e.profLower, 2)} to ${num(e.profUpper, 2)}`, 'hazard ratio and CI');
    says(assert, r.after, `P ${sayPP(e.lrP)}`, 'LR P'); says(assert, r.details, `LR χ²(1) = ${num(e.lr, 2)}`, 'LR χ² in All the details');   // plain words (6 Dec 2026)
    assert.ok(r.figure && r.figure.svgs >= 1 && !r.figure.error, 'the figure');
  } finally { await b.close(); }
});

test('page: splitsex (independent Welch reference on the class values): the main difference, its CI and P, and the sex difference beside it', { skip: !chromium && 'no browser' }, async () => {
  const { splitCase, GROUPS } = await import('./crossover-cases.mjs');
  const S = GROUPS.splitsex, b = await chromium.launch();
  try {
    const r = await openResult(b, splitCase());
    assert.deepEqual(r.errors, []); assert.equal(r.alert, ''); assert.equal(r.result.primary.test, 'splitsex');
    says(assert, r.after, `mean difference, treated minus control: ${num(S.main.diff, 2)} points, 95% CI ${num(S.main.ci[0], 2)} to ${num(S.main.ci[1], 2)} points`, 'main difference and CI');
    says(assert, r.after, `P ${sayP(S.main.p, false)}`, 'main P');
    says(assert, r.details, 'fixed in advance and reported beside the main result', 'the caveat in All the details'); says(assert, r.after, `difference, treated minus control: ${num(S.interaction.diff, 2)} points, 95% CI ${num(S.interaction.ci[0], 2)} to ${num(S.interaction.ci[1], 2)} points`, 'sex difference');
    says(assert, r.after, `${num(S.diffMeans[0], 2)} points under control and ${num(S.diffMeans[1], 2)} points under treated`, 'sex difference in each side');
    assert.ok(r.figure && r.figure.svgs >= 1 && !r.figure.error, 'the figure');
  } finally { await b.close(); }
});
