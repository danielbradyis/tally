// Job allow-for (6 Dec 2026): the five tests that compare the groups inside each stratum, wired from the datasheet to the Result page.
// cmh, gcmh, vanelteren, vanelteren3 (families/strata.js) and stratlogrank (families/survival.js). The data of each are an engine test's
// own reference (tests/wire-strata-data.mjs); every number the hand-over and the adapter give, and the page shows, equals that reference.
// Run from tally/: node build.mjs && node --test tests/wire-strata.test.mjs. MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { CASES, REF, VE, SLR } from './wire-strata-data.mjs';
import { chromium, openResult, num, says, sayP, ratio } from './wire-three-page.mjs';
import { load } from '../engine/results/index.mjs';
const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const web = f => path.join(here, '..', 'source', 'web', f);
for (const f of ['stats.js', 'i18n.js', 'data.js', 'sheet.js']) require(web(f));
const H = require(web('handover.js')), Ad = require(web('engine-adapter.js')), Reg = require(web('families/registry.js'));
for (const f of ['strata.js', 'survival.js']) require(web('families/' + f));
const A = await load();
const near = (got, want, tol, what) => assert.ok(Number.isFinite(got) && Math.abs(got - want) <= tol, `${what}: got ${got}, expected ${want}`);
async function through(c) {
  const labels = globalThis.TallySheet.cleanLabels({ cols: c.roles, sheet: { layout: 'long', differs: 'given', together: false } }, c.cols.length);   /* saved and loaded */
  const b = H.build({ cols: c.cols, labels, chosen: Object.assign({ id: c.id, k: c.order.length, factors: 'one' }, c.choice), options: { order: c.order } });
  assert.equal(b.ok, true, JSON.stringify(b).slice(0, 300));
  const r = await Ad.run(A, b); assert.equal(r.ok, true, JSON.stringify(r).slice(0, 300));
  return r.primary.result;
}

test('the five are registered, and the chooser\'s names pass the plan\'s name check only with ", stratified by"', () => {
  for (const id of ['cmh', 'gcmh', 'vanelteren', 'vanelteren3', 'stratlogrank']) assert.ok(Reg.of(id), id);
  const ok = (id, n) => Reg.of(id).named(id).includes(n);
  assert.equal(ok('cmh', 'Cochran-Mantel-Haenszel test (no continuity correction), with the Mantel-Haenszel common odds ratio, stratified by sex'), true);
  assert.equal(ok('gcmh', 'Generalised Cochran-Mantel-Haenszel test for general association, stratified by the repeat of the experiment'), true);
  assert.equal(ok('vanelteren', "One value per cage, then van Elteren's stratified rank test, stratified by sex"), true);
  assert.equal(ok('vanelteren3', 'Stratified rank test for three or more sides (CMH mean scores, modified ridit scores), stratified by sex and the batch'), true);
  assert.equal(ok('stratlogrank', 'Stratified log-rank test, stratified by the repeat of the experiment'), true);
  assert.equal(ok('gcmh', 'Generalised Cochran-Mantel-Haenszel test for general association, each one a stratum'), false, 'the in-turn route is not this one');
  assert.equal(ok('cmh', 'Cochran-Mantel-Haenszel test'), false);
  const c = { id: 'cmh', k: 2, factors: 'one', blocks: [{ col: 'sex', label: 'sex', sex: true }] };
  assert.equal(Reg.of('cmh').plans(c, ['a', 'b']), true);
  assert.equal(Reg.of('cmh').plans(Object.assign({}, c, { blocks: [] }), ['a', 'b']), false, 'nothing taken into account: not this test');
  assert.equal(Reg.of('cmh').plans(Object.assign({}, c, { summary: 'mean' }), ['a', 'b']), false);
  assert.equal(Reg.of('stratlogrank').plans({ id: 'stratlogrank', k: 2, factors: 'one', blocks: 1 }, ['a', 'b']), true);
  assert.equal(Reg.of('kaplanmeier').plans({ id: 'kaplanmeier', k: 2, factors: 'one', blocks: 1 }, ['a', 'b']), false);
});

test('cmh: the sheet to the engine gives R mantelhaen.test and statsmodels (chi-square, P, Mantel-Haenszel odds ratio and interval)', async () => {
  const pr = await through(CASES.cmh());
  near(pr.test.value, REF.cmh.chi2, 1e-9, 'chi2'); near(pr.test.p, REF.cmh.p, 1e-9, 'P'); near(pr.effect.estimate, REF.cmh.or, 1e-9, 'OR');
  near(pr.effect.ci[0], REF.cmh.ci[0], 1e-8, 'lower'); near(pr.effect.ci[1], REF.cmh.ci[1], 1e-8, 'upper'); assert.deepEqual(pr.effect.of, ['Treated', 'Control']);
});
test('gcmh: R mantelhaen.test for the 3 x 3 x 3 table; each group against the first has its own odds ratio with an interval for each category', async () => {
  const pr = await through(CASES.gcmh());
  near(pr.test.value, REF.gcmh.chi2, 1e-9, 'chi2'); assert.equal(pr.test.df, REF.gcmh.df); near(pr.test.p, REF.gcmh.p, 1e-9, 'P');
  assert.equal(pr.each.length, 2 * 3);
  for (const q of pr.each) { assert.ok(q.effect && Number.isFinite(q.effect.estimate) && q.effect.ci.every(Number.isFinite), JSON.stringify(q)); }
  /* the first: B against A for category a, the engine's own cmh on the dichotomised strata */
  const strata = REF.gcmh.tables.map(t => ({ groups: [0, 1].map(g => ({ name: 'AB'[g], values: [...Array(t[g][0]).fill('yes'), ...Array(t[g][1] + t[g][2]).fill('no')] })) }));
  near(pr.each[0].effect.estimate, (await A.cmh(strata)).effect.estimate, 1e-12, 'B against A, a');
});
test('vanelteren: the independent formula (Q, P) and the Python reference of the weighted probability of superiority and its interval', async () => {
  const pr = await through(CASES.vanelteren());
  near(pr.test.value, REF.vanelteren.Q2[0], 1e-9, 'Q'); near(pr.test.p, REF.vanelteren.Q2[2], 1e-9, 'P');
  near(pr.effect.estimate, VE.estimate, 1e-12, 'PS'); near(pr.effect.ci[0], VE.ci[0], 1e-8, 'lower'); near(pr.effect.ci[1], VE.ci[1], 1e-8, 'upper');
});
test('vanelteren3: Q and P of three groups; each group against the first has its own probability of superiority with an interval', async () => {
  const pr = await through(CASES.vanelteren3());
  near(pr.test.value, REF.vanelteren.Q3[0], 1e-9, 'Q'); assert.equal(pr.test.df, 2); near(pr.test.p, REF.vanelteren.Q3[2], 1e-9, 'P');
  assert.equal(pr.each.length, 2); for (const q of pr.each) assert.ok(q.effect && q.effect.ci.every(Number.isFinite));
  /* B against A is the two-group case: the reference's own */
  near(pr.each[0].effect.estimate, VE.estimate, 1e-12, 'B against A'); near(pr.each[0].effect.ci[0], VE.ci[0], 1e-8, 'lower');
});
test('stratlogrank: R survdiff with strata (chi-square) and coxph with strata (hazard ratio, profile interval)', async () => {
  const pr = await through(CASES.stratlogrank());
  assert.equal(pr.test.method, 'stratified_log_rank'); assert.equal(pr.counts.strata, 2);
  near(pr.test.value, SLR.chi2, 5e-5, 'chi2'); near(Math.log(pr.effect.estimate), SLR.logHR, 5e-6, 'log HR');
  near(pr.effect.ci[0], SLR.ci[0], 1e-6, 'lower'); near(pr.effect.ci[1], SLR.ci[1], 1e-6, 'upper');
});

/* plain words (job plain-words, 6 Dec 2026): the Result page gives each estimate with its CI and P; the test and its χ² are in All the details */
const PAGE = {
  cmh: r => [`odds ratio, Treated against Control: ${ratio(REF.cmh.or)}, 95% CI ${ratio(REF.cmh.ci[0])} to ${ratio(REF.cmh.ci[1])}; P = ${sayP(REF.cmh.p, true).replace(/^= /, '')})`],
  gcmh: () => [`in a stratified analysis with 3 strata (P = ${sayP(REF.gcmh.p, true).replace(/^= /, '')}`, 'Relative to A, the Mantel-Haenszel odds ratio of each category against the other categories was '],
  vanelteren: () => [`probability of a higher value in B: ${num(VE.estimate, 2)}, 95% CI ${num(VE.ci[0], 2)} to ${num(VE.ci[1], 2)}`],
  vanelteren3: () => [`Relative to A, the probability of a higher value was ${num(VE.estimate, 2)} (95% CI ${num(VE.ci[0], 2)} to ${num(VE.ci[1], 2)}) for B`],
  stratlogrank: () => [`(hazard ratio ${ratio(Math.exp(SLR.logHR))}, 95% CI ${ratio(SLR.ci[0])} to ${ratio(SLR.ci[1])})`],
};
const DET = {
  cmh: () => [`χ²(1) = ${num(REF.cmh.chi2, 2)}`], gcmh: () => [`χ²(4) = ${num(REF.gcmh.chi2, 2)}`, '95% CIs each for that comparison alone, not adjusted'], vanelteren: () => [`χ²(1) = ${num(REF.vanelteren.Q2[0], 2)}`],
  vanelteren3: () => [`χ²(2) = ${num(REF.vanelteren.Q3[0], 2)}`, '95% CIs each for that comparison alone, not adjusted'], stratlogrank: () => [`χ²(1) = ${num(SLR.chi2, 2)}`],
};
for (const id of Object.keys(PAGE)) {
  test(`page: ${id} runs from the sheet; the Result page shows the reference's numbers, a figure and no error`, { skip: !chromium && 'no browser' }, async () => {
    const b = await chromium.launch();
    try {
      const r = await openResult(b, CASES[id]());
      assert.deepEqual(r.errors, []); assert.equal(r.alert, '');
      assert.doesNotMatch(r.after, /cannot run (it|this test) yet/);
      for (const s of PAGE[id]()) says(assert, r.after.toLowerCase(), s.toLowerCase(), id);   /* a sentence's first word is capitalised by the page */
      for (const s of DET[id]()) says(assert, r.details.toLowerCase(), s.toLowerCase(), id + ' details');
      assert.ok(r.figure && r.figure.svgs === 1 && !r.figure.error, 'a figure');
    } finally { await b.close(); }
  });
}

test('gcmh: an outcome of two words gives one odds ratio for each group, never two reciprocal ones', async () => {
  const c = CASES.gcmh(); c.cols[3] = { name: 'Choice', cells: c.cols[3].cells.map(v => (v === 'a' ? 'left' : 'right')) };
  const pr = await through(c);
  assert.equal(pr.outcomes.length, 2); assert.equal(pr.each.length, 2, 'one for B, one for C');
  assert.ok(pr.each.every(q => q.outcome === 'right' && Number.isFinite(q.effect.estimate)));
});
