// Job stats-g1-s2 (9 Dec 2026): the checks family (families/checks.js) from the sheet to the Result page and the Report, for rows 1.19 (one SD against a
// claimed value), 1.20 (distribution fit with the bell curve fitted to the histogram) and 1.24 (Mardia, Box M, Bartlett-Box F). Each number on the
// page is compared with the engine's own answer for the same sheet; the engine itself is held against its references by engine/basictests/test/variances.test.mjs,
// engine/results/test/sb12.test.mjs, sb16.test.mjs, engine/multivariate/test/mardia.test.mjs, distance.test.mjs and engine/results/test/boxm-door.test.mjs.
// Node part: the hand-over and the family's engine run. Page part (needs the build: node build.mjs): the Result page, All the details and the Report.
// Run from tally/: node build.mjs && node --test tests/stats-checks.test.mjs. MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { CASES, WEIGHTS, MARDIA, BOXM, BARTLETT, DISTFIT_REF, distfitRefCase } from './stats-checks-data.mjs';
import { load } from '../engine/results/index.mjs';
import { chromium, openResult, num, says } from './wire-three-page.mjs';
import { dashFirst } from './start-dashboard.mjs';
const require = createRequire(import.meta.url);
const H = require('../source/web/handover.js');
const Reg = require('../source/web/families/registry.js');
const A = await load();
const labels = c => ({ cols: c.roles, sheet: { layout: 'long', differs: 'given', together: false } });
const build = (c, extra = {}, chosen = {}) => H.build({ cols: c.cols, labels: labels(c), chosen: Object.assign({ id: c.id, factors: 'one', k: c.order.length || 0 }, c.choice, chosen), options: Object.assign({ order: c.order }, extra), engine: A });
const nums = a => a.map(Number);
/* P as the Result page's main line writes it: two significant figures, "< 0.001" below that, "> 0.99" above 0.995 */
const pSay = p => (p < 0.001 ? 'P < 0.001' : p >= 0.995 ? 'P > 0.99' : 'P = ' + p.toPrecision(2));
const dfSay = v => (Number.isInteger(v) ? String(v) : v >= 100 ? String(Math.round(v)) : v.toFixed(1));
const say = s => s.replace(/ /g, ' ');

test('registry: the five tests are in the checks family, on the list of tests', () => {
  for (const id of ['one_variance', 'distribution_fit', 'mardia', 'box_m', 'bartlett_box']) {
    assert.equal(Reg.of(id).id, 'checks', id);
    assert.ok(require('../source/web/test-list.js').ORDER.includes(id), id + ' on the list');
    assert.ok(require('../source/web/test-list.js').WORDS[id].length === 3, id + ' has its three lines');
  }
});

test('hand-over: each sheet gives the engine its columns, and the family runs the engine on them', async () => {
  const one = build(CASES.one_variance()); assert.equal(one.ok, true, one.reason);
  assert.deepEqual(one.input.values, nums(WEIGHTS)); assert.equal(one.options.sd, 1);
  const r1 = await Reg.of('one_variance').runs(A, 'one_variance', one.input, one.options, one.unit, async (E, t, i, o) => ({ test: t, result: await E[t](i, o) }));
  assert.deepEqual(r1.primary.result, await A.one_variance(nums(WEIGHTS), { sd: 1 }));
  const mar = build(CASES.mardia()); assert.equal(mar.ok, true, mar.reason);
  assert.deepEqual(mar.input.matrix, MARDIA.rows.map(r => nums(r)));
  const r2 = await Reg.of('mardia').runs(A, 'mardia', mar.input, mar.options, mar.unit, async (E, t, i, o) => ({ test: t, result: await E[t](i, o) }));
  assert.deepEqual(r2.primary.result, await A.mardia({ matrix: MARDIA.rows.map(r => nums(r)) }));
  const bm = build(CASES.box_m()); assert.equal(bm.ok, true, bm.reason);
  assert.deepEqual(bm.input.labels, BOXM.groups);
  const r3 = await Reg.of('box_m').runs(A, 'box_m', bm.input, bm.options, bm.unit, async (E, t, i, o) => ({ test: t, result: await E[t](i, o) }));
  assert.deepEqual(r3.primary.result, await A.box_m({ matrix: BOXM.rows.map(r => nums(r)), groups: BOXM.groups }));
  const bb = build(CASES.bartlett_box()); assert.equal(bb.ok, true, bb.reason);
  assert.deepEqual(bb.input.groups.map(g => g.name), ['A', 'B', 'C']);
  const r4 = await Reg.of('bartlett_box').runs(A, 'bartlett_box', bb.input, bb.options, bb.unit, async (E, t, i, o) => ({ test: t, result: await E[t](i, o) }));
  assert.deepEqual(r4.primary.result, await A.bartlett_box({ groups: ['A', 'B', 'C'].map(n => ({ name: n, values: nums(BARTLETT.values.filter((_, i) => BARTLETT.groups[i] === n)) })) }));
  const df = build(CASES.distribution_fit()); assert.equal(df.ok, true, df.reason);
  const r5 = await Reg.of('distribution_fit').runs(A, 'distribution_fit', df.input, df.options, df.unit, async (E, t, i, o) => ({ test: t, result: await E[t](i, o) }));
  assert.deepEqual(r5.primary.result, await A.distribution_fit(nums(WEIGHTS)));
  assert.deepEqual(r5.robustness.map(x => x.test), ['histogram', 'histogram_gauss']);
  assert.equal(r5.robustness[1].result.ok, true);
});

test('hand-over: data that do not fit are refused, with the reason', () => {
  /* the claimed SD is its own entry: a plan whose fixed value is 20 (a level of the measure) never runs the test on 20 */
  const noValue = build(CASES.one_variance(), {}, { claimedSd: undefined, fixed: 20 }); assert.equal(noValue.ok, false); assert.equal(noValue.reason, 'no_claimed_sd');
  const zero = build(CASES.one_variance(), {}, { claimedSd: 0 }); assert.equal(zero.ok, false);
  /* a group column with several groups would be pooled: these three take one group and refuse */
  for (const id of ['one_variance', 'distribution_fit', 'mardia']) { const two = build(CASES.box_m(), {}, { id, claimedSd: 1 }); assert.equal(two.ok, false, id); assert.equal(two.reason, 'needs_one_group', id); }
  const one = CASES.mardia(); one.cols.splice(2, 2); one.roles.splice(2, 2);
  assert.equal(build(one).ok, false);
  const nog = CASES.box_m(); nog.roles[1] = { role: 'none' };
  assert.equal(build(nog).ok, false);
  const shared = CASES.mardia(); shared.cols.push({ name: 'Cage', cells: shared.cols[0].cells.map((_, i) => 'C' + (i % 10)) }); shared.roles.push({ role: 'holder' });
  const sh = H.build({ cols: shared.cols, labels: { cols: shared.roles, sheet: { layout: 'long', differs: 'given', together: true } }, chosen: { id: 'mardia', factors: 'one', k: 0 }, options: {}, engine: A }); assert.equal(sh.ok, false); assert.equal(sh.reason, 'unit_summary_not_in_engine');
});

/* ---------------- the page (Chromium, the built Tally.html) ---------------- */
const SHOTS = process.env.S2_SHOTS || '';
const run = async (id, fn, opts = {}) => {
  const b = await chromium.launch();
  try { const r = await openResult(b, CASES[id](), { shot: SHOTS ? `${SHOTS}/${id}.png` : '', reportShot: opts.report === false ? '' : (SHOTS ? `${SHOTS}/${id}-report.png` : `${process.env.TMPDIR || '/tmp'}/s2-${id}-report.png`), ...opts }); assert.deepEqual(r.errors, []); assert.equal(r.alert, ''); fn(r); }
  finally { await b.close(); }
};
const page = (r, s, what) => says(assert, say(r.after), s, what);
const rep = (r, s, what) => says(assert, say(r.report), s, what);

test('page: one SD against a claimed value (row 1.19): the SD, its interval, P and the figure', { skip: !chromium && 'no browser' }, async () => {
  const e = await A.one_variance(nums(WEIGHTS), { sd: 1 });
  await run('one_variance', r => {
    page(r, `95% CI of the SD ${num(e.ciSD[0], 2)} to ${num(e.ciSD[1], 2)} g; χ²(${e.df}) = ${num(e.statistic, 2)}, ${pSay(e.p)}`, 'statistic, interval and P');
    assert.equal((say(r.after).match(/claimed/gi) || []).length, 1, 'the claimed value is said once on the page');
    page(r, `${e.n} ${num(nums(WEIGHTS).reduce((a, b) => a + b, 0) / e.n, 2)} ${num(e.sd, 2)}`, 'n, mean and SD in the table');
    says(assert, say(r.details), `${num(e.variance, 3)}, 95% CI ${num(e.ci[0], 3)} to ${num(e.ci[1], 3)}`, 'variance and its interval');
    assert.ok(r.figure && r.figure.svgs === 1 && !r.figure.error, 'a figure'); says(assert, r.figure.caption, `n = ${e.n} subjects`, 'n in the legend');
    rep(r, `The SD of weight did not differ significantly from the claimed value of 1 g (95% CI of the SD ${num(e.ciSD[0], 2)} to ${num(e.ciSD[1], 2)} g; χ²(${e.df}) = ${num(e.statistic, 2)}, ${pSay(e.p)})`, 'Report sentence');
    rep(r, 'a test of one SD against a claimed value', 'Methods name the test as the list does');
  });
});

test('page: distribution fit (row 1.20): the lowest AIC, the normal distribution\'s P and the bell curve fitted to the histogram', { skip: !chromium && 'no browser' }, async () => {
  const e = await A.distribution_fit(nums(WEIGHTS)), h = await A.histogram(nums(WEIGHTS)), g = await A.histogram_gauss({ values: nums(WEIGHTS), edges: h.edges });
  assert.equal(g.ok, true);
  const fam = e.families.filter(q => q.fitted).sort((a, b) => a.aic - b.aic), best = fam[0], nm = e.families.find(q => q.family === 'normal');
  await run('distribution_fit', r => {
    page(r, `(${num(best.aic, 1)}) of the ${fam.length} distributions fitted.`, 'lowest AIC'); page(r, `Normality was assessed with the Anderson-Darling test (${pSay(nm.pValue)})`, 'normal P');
    assert.ok(!/bell curve/.test(say(r.after)), 'the headline holds the AIC winner and the normal P only');
    says(assert, say(r.details), `height ${num(g.amplitude, 2)} (SE ${num(g.se.amplitude, 2)}), mean ${num(g.mean, 3)} (SE ${num(g.se.mean, 3)}), SD ${num(g.sd, 3)} (SE ${num(g.se.sd, 3)})`, 'the bell curve fitted to the histogram, in the details');
    says(assert, r.figure.caption, `Line: a normal curve fitted to the bar heights (mean ${num(g.mean, 2)} g, SD ${num(g.sd, 2)} g)`, 'legend names the curve');
    fam.forEach(q => page(r, `${num(q.aic, 1)} ${num(q.aic - best.aic, 1)}`, 'AIC row of ' + q.family));
    says(assert, say(r.details), `${num(nm.logLikelihood, 2)}`, 'log-likelihood in the details');
    assert.ok(r.figure && r.figure.svgs === 1, 'a figure'); says(assert, r.figure.caption, `in ${h.binCount} bins.`, 'legend');
    rep(r, `The ${best.family === 'weibull' ? 'Weibull' : best.family} distribution had the lowest AIC`, 'Report sentence');
  });
});

test('page: distribution fit, the reference sheet: the normal row shows A² from the statistic its P came from (SciPy anderson)', { skip: !chromium && 'no browser' }, async () => {
  const n = DISTFIT_REF.fams.normal, b = await chromium.launch();
  try {
    const r = await openResult(b, distfitRefCase(), { reportShot: `${process.env.TMPDIR || '/tmp'}/s2-ref-report.png` });
    assert.deepEqual(r.errors, []); assert.equal(r.alert, '');
    says(assert, say(r.details), `Normal mean ${num(n.parameters.mean, 3)}, sd ${num(n.parameters.sd, 3)} ${num(n.ll, 2)} ${num(n.aic, 2)} ${num(n.bic, 2)} ${num(n.ks, 3)} ${num(n.adCase3, 3)} ${n.p.toFixed(4)}`, 'normal row: A² is the case 3 value, P from it');
    assert.ok(!say(r.details).includes(`${num(n.ks, 3)} ${num(n.ad, 3)}`), 'not the unadjusted A²');
  } finally { await b.close(); }
});

test('page: Mardia\'s test (row 1.24): the skewness and kurtosis statistics and P', { skip: !chromium && 'no browser' }, async () => {
  const e = await A.mardia({ matrix: MARDIA.rows.map(r => nums(r)) }), sk = e.skewness[e.recommended.skewness], ku = e.kurtosis[e.recommended.kurtosis];
  await run('mardia', r => {
    page(r, `Skewness χ²(${e.skewness.df}) = ${num(sk.statistic, 2)}, ${pSay(sk.p)}; kurtosis z = ${num(ku.z, 2)}, ${pSay(ku.p)}`, 'statistics and P');
    page(r, `${e.n} ${num(e.b1p, 2)} ${num(e.b2p, 2)}`, 'n, skewness and kurtosis in the table');
    says(assert, say(r.details), `b₁ = ${num(e.covarianceDivisorNMinus1.b1p, 3)}, b₂ = ${num(e.covarianceDivisorNMinus1.b2p, 3)}`, 'the n − 1 form'); assert.equal(r.figure && r.figure.svgs, null, 'no figure');
    rep(r, `Skewness χ²(${e.skewness.df}) = ${num(sk.statistic, 2)}, ${pSay(sk.p)}; kurtosis z = ${num(ku.z, 2)}, ${pSay(ku.p)})`, 'Report sentence'); assert.ok(!/Could not draw the figure/.test(r.report), 'no figure error in the report');
  });
});

test('page: Box\'s M test (row 1.24): M, F and P, and the log determinant of each group', { skip: !chromium && 'no browser' }, async () => {
  const e = await A.box_m({ matrix: BOXM.rows.map(r => nums(r)), groups: BOXM.groups });
  assert.equal(e.ok, true);
  await run('box_m', r => {
    page(r, `Box's M = ${num(e.M, 2)}, F(${e.F.df1}, ${dfSay(e.F.df2)}) = ${num(e.F.statistic, 2)}, ${pSay(e.F.p)}`, 'M, F and P');
    e.groups.forEach((gname, i) => page(r, `${gname} (n = ${e.counts[i]}) ${num(e.logDet[i], 2)}`, 'group ' + gname));
    assert.ok(!/\bn\b\s+Log/.test(say(r.after)), 'no separate n column');
    says(assert, say(r.details), `χ²(${e.chi2.df}) = ${num(e.chi2.statistic, 3)}`, 'chi-squared form');
    rep(r, `Box's M = ${num(e.M, 2)}, F(${e.F.df1}, ${dfSay(e.F.df2)}) = ${num(e.F.statistic, 2)}, ${pSay(e.F.p)})`, 'Report sentence');
  });
});

test('page: Bartlett-Box F test (row 1.24): F, P, each group\'s SD and the dots', { skip: !chromium && 'no browser' }, async () => {
  const e = await A.bartlett_box({ groups: ['A', 'B', 'C'].map(n => ({ name: n, values: nums(BARTLETT.values.filter((_, i) => BARTLETT.groups[i] === n)) })) });
  assert.equal(e.ok, true);
  await run('bartlett_box', r => {
    page(r, `Bartlett-Box F(${e.f.df1}, ${dfSay(e.f.df2)}) = ${num(e.f.statistic, 2)}, ${pSay(e.f.p)}`, 'F and P');
    ['A', 'B', 'C'].forEach((n, i) => page(r, `${n} ${num(Math.sqrt(e.variances[i]), 2)}`, 'group ' + n));
    says(assert, say(r.details), `χ²(${e.chiSquare.df}) = ${num(e.chiSquare.statistic, 3)}`, 'chi-squared form');
    assert.ok(r.figure && r.figure.svgs === 1, 'a figure'); says(assert, r.figure.caption, 'n = 9 subjects per group', 'n in the legend');
    rep(r, `Bartlett-Box F(${e.f.df1}, ${dfSay(e.f.df2)}) = ${num(e.f.statistic, 2)}, ${pSay(e.f.p)})`, 'Report sentence');
  });
});

test('page: the probability calculator (row 1.21) opens from the Help menu on the home page', { skip: !chromium && 'no browser' }, async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1366, height: 768 } }), errs = [];
  p.on('pageerror', e => errs.push(String(e)));
  try {
    const { PAGE } = await import('./wire-three-page.mjs');
    await (await dashFirst(p)).goto(PAGE); await p.evaluate(() => TallyEngine.ready);
    await p.evaluate(() => TallyApp.show('home')).catch(() => {});
    const help = await p.$('.helpb');
    if (help) { await help.click(); await p.getByText('Probability calculator', { exact: true }).first().click(); }
    else await p.evaluate(() => TallyHelpExtra.items().find(x => x[0] === 'Probability calculator')[1]());
    assert.equal(await p.evaluate(() => !!document.querySelector('.tc-panel')), true, 'the panel opened');
    assert.deepEqual(errs, []);
  } finally { await b.close(); }
});
