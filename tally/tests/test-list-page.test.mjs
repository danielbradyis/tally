// Job browse-all-tests, step 1 (1 Dec 2026), in the built page: the Result page's list of every test, picking any of them, the
// reason a test cannot run, the one report line for a test that is not the first on the list, and the way to the list from the
// right panel. Each case is a behaviour Daniel approved or rejected (his words, WORDS.md of the job):
//   24 Nov  the most appropriate test, then the alternatives, then the tests that cannot run, still selectable, with the plain reason
//   24 Nov  what each is good for, what it is not good for
//   24 Nov  \"this should be always available\" (the right panel's \"Choose test\")
//   28 Nov  no \"Change test\" on the Result page; the report says a changed test in one line
//   29 Nov  \"if you cant run the test, there is nothing to report only the choice and reason why\"
//   30 Nov  \"no red line in the figures or results ... it's the users choice\"
// Run from tally/: node build.mjs && node --test tests/test-list-page.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { chromium, SHEETS, openResult, text } from './browse-helpers.mjs';
import { load } from '../engine/results/index.mjs';

const A = await load();   /* the engine, called directly: what a test picked from the list shows must be what it gives */
const groupsOf = s => Object.entries(s.csv.trim().split('\n').slice(1).reduce((o, l) => { const [, g, v] = l.split(','); (o[g] ||= []).push(Number(v)); return o; }, {})).map(([name, values]) => ({ name, values }));

const require = createRequire(import.meta.url);
const L = require('../source/web/test-list.js'), Reg = require('../source/web/families/registry.js');
/* the name each row shows: the list's own first column where it has one (test-list.js LISTNAMES; job stats-g4-s1 review round 1) */
const names = ids => ids.map(id => (L.LISTNAMES && L.LISTNAMES[id]) || Reg.name(id));
const rows = p => p.evaluate(() => [...document.querySelectorAll('#result .trow')].map(x => ({ name: x.querySelector('.tn').textContent, na: x.classList.contains('na'), shown: x.offsetParent !== null,
  note: (x.querySelector('em') || {}).textContent || '', line: (x.querySelector('.tl') || {}).textContent || '', good: x.querySelector('.tg.good').textContent, not: x.querySelector('.tg.not').textContent, disabled: x.disabled })));
const openNa = async p => { if (await p.locator('#result .tgl[aria-expanded=false]').count()) await p.click('#result .tgl'); };
/* no text of the page is red: the colour the page uses for a stop is read from its own tokens */
const reds = p => p.evaluate(() => { const red = getComputedStyle(document.body).getPropertyValue('--nl-red').trim(), probe = document.createElement('i'); probe.style.color = red; document.body.append(probe); const want = getComputedStyle(probe).color; probe.remove();
  return [...document.querySelectorAll('#result *')].filter(e => e.children.length === 0 && e.textContent.trim() && getComputedStyle(e).color === want).map(e => e.textContent.trim().slice(0, 60)); });

test('two groups of plants: Tally\'s choice first with its reason, then the other tests that can run, then those that cannot, each with what it is good for and not good for', async () => {
  const b = await chromium.launch();
  try {
    const p = await openResult(b, SHEETS.plants, { id: 'welch' });
    await p.waitForSelector('#result .tests');
    await openNa(p);
    const R = await rows(p);
    assert.equal(R.length, 221, 'every test Tally can run is on the list, once'); /* +8 IC50 rules and curve tests, job stats-g10-s3, 14 Dec 2026 */ /* +8 curves fitted to one response, job stats-g10-s2, 14 Dec 2026 */ /* +7 interactions, conjoint and mediation, job stats-g9-s2, 14 Dec 2026 */ /* +4 plates and qPCR, job stats-g11-s2, 11 Dec 2026: plate_quality, b_score, qpcr_efficiency, qpcr_normalise */ /* +4 counts and readings of a laboratory sample, job stats-g11-s1, 11 Dec 2026 */ /* +4 panels, instruments and hidden confounding, job stats-g9-s1, 11 Dec 2026: hausman, iv_2sls, propensity_scores, e_value */ /* +2 competing events and checks, job stats-g12-s2, 11 Dec 2026: competing, dailychecks */ /* +4 time to an event, job stats-g12-s1, 11 Dec 2026 */ /* +4 counts and shares, job stats-g13-s1, 10 Dec 2026: paired_proportion_difference, symmetry, poissonrate, reri (recounted at merge with G7-S2) */ /* +4 more mixed models, job stats-g7-s2, 10 Dec 2026: mixed-slopes-ladder, mmrm, logmmrm, glmm (counted from test-list.js ORDER; recounted at merge with G7-S1 and G8-S1) */ /* +3 a model on chosen columns (+9 lines of words), job stats-g8-s1, 10 Dec 2026: regression, partial_correlation, tweedie (recounted from test-list.js ORDER after merging origin/main with G7-S1) */ /* +1 of job stats-g6-s1: typical_error (merged into G7-S1 branch) */ /* +8 several values from each unit, job stats-g7-s1, 10 Dec 2026: cluster-summary, mixed-fallback-ladder, holders, logholders, auc, growth, loggrowth, geeslope (counted from test-list.js ORDER; recounted at merge with G5-S2 and G5-S3) */ /* +10 comparing group means by design, multiple t tests and hypotheses set in the plan, job stats-g5-s3, 10 Dec 2026: williams_trend, shirley_williams, anom, anom_proportions, hsu_mcb, compact_letters, multiple_t_tests, co_primary, graphical_procedure, gatekeeping (counts on origin/main; redone at merge) */ /* +9 tests of pairs, job stats-g5-s2, 10 Dec 2026: dunnett, scheffe, dunnettt3, tamhanet2, regwq, snk, duncan, gt2, nemenyi */ /* +10 a family of P values, job stats-g5-s1, 10 Dec 2026: holm, bonferroni, sidak, hochberg, hommel, fixed_sequence, benjamini_hochberg, benjamini_yekutieli, benjamini_krieger_yekutieli, storey_q */ /* +6 of job stats-g3-s5, 10 Dec 2026: brownforsythe, trend_contrasts, tukey_nonadditivity, audps, dispersion_effects, conjoint */ /* +4 equivalence and crossover checks of job stats-g4-s1, 10 Dec 2026: tost, logtost, average_bioequivalence, washout_check */ /* +2 layouts of trials, job stats-g3-s4 phase 2, 10 Dec 2026: alpha_design, augmented_design */ /* +8 trials of many entries, job stats-g3-s4, 10 Dec 2026: incomplete_block_analysis, augmented_analysis, heritability, finlay_wilkinson, stability_statistics, ammi, gge_biplot, waasb */ /* +3 mixtures, robust and optimal designs of job stats-g3-s3, 10 Dec 2026: mixture_fit, robust_parameter_design, d_optimal_design */ /* +5 designed experiments of job stats-g3-s2, 10 Dec 2026: factorial_effects, lenth, fractional_factorial, plackett_burman, response_surface */ /* +4 block designs of job stats-g3-s1, 10 Dec 2026: rcbd, latin_square, split_plot, strip_plot */ /* +5 tests of job stats-g2-s2, 10 Dec 2026: brunnermunzel, zknown, nestedt, nestedanova, fromsummary */ /* +4 two-sample tests, job stats-g2-s1, 10 Dec 2026 */ /* six crossover tests and splitsex wired by job dead-ends (Daniel, 5 Dec 2026: "cannot run it yet - do this") */   /* six engine models wired by job dead-ends (Daniel, 5 Dec 2026: "do this") */ /* +4 survival extras: coxinteraction, vialfrailty, clusteredcat, catslope (Daniel, 5 Dec 2026: "do this") */ /* + lane B: g10-s4, g11-s3, g3-s4 */
    assert.deepEqual(R.map(r => r.name).sort(), names(Reg.ids()).sort());
    /* the order of the three parts */
    assert.deepEqual(R.slice(0, 10).map(r => [r.name, r.na]), [["Welch's t-test", false], ["Student's t-test", false], ["Welch's t-test on log values", false], ['Mann-Whitney test', false], ["Yuen's test of trimmed means", false], ['Kolmogorov-Smirnov test', false], ["Moses' test of extreme reactions", false], ['Wald-Wolfowitz runs test', false], ['Brunner-Munzel test', false], ['Bartlett-Box F test of equal variances', false]]);   /* +4 two-sample tests, job stats-g2-s1, 10 Dec 2026 */ /* +5 tests of job stats-g2-s2, 10 Dec 2026: brunnermunzel, zknown, nestedt, nestedanova, fromsummary */ 
    assert.ok(R.slice(10).every(r => r.na), 'the rest cannot run on two groups of plants');
    assert.equal(R[0].note, "Tally's choice");
    assert.equal(R[0].line, 'Two groups of different plants, measured as numbers.', 'the first has the plain reason it fits, in the user\'s own word for what is counted');
    assert.deepEqual(R.slice(1, 4).map(r => r.line), ['', '', ''], 'no reason line for the second part');
    /* the parts have their headings, the third is below and opens to the list */
    assert.equal(await p.locator('#result h3.tier').textContent(), 'Other tests that can run');
    assert.match(await p.locator('#result .tgl').innerText(), /^Tests that do not apply\s*211$/); /* +8 IC50 rules and curve tests, job stats-g10-s3, 14 Dec 2026 */ /* +8 curves fitted to one response, job stats-g10-s2, 14 Dec 2026 */ /* +7 interactions, conjoint and mediation, job stats-g9-s2, 14 Dec 2026 */ /* +4 plates and qPCR, job stats-g11-s2, 11 Dec 2026: plate_quality, b_score, qpcr_efficiency, qpcr_normalise */ /* +4 counts and readings of a laboratory sample, job stats-g11-s1, 11 Dec 2026 */ /* +4 panels, instruments and hidden confounding, job stats-g9-s1, 11 Dec 2026: hausman, iv_2sls, propensity_scores, e_value */ /* +2 competing events and checks, job stats-g12-s2, 11 Dec 2026: competing, dailychecks */ /* +4 time to an event, job stats-g12-s1, 11 Dec 2026 */ /* +4 counts and shares, job stats-g13-s1, 10 Dec 2026: paired_proportion_difference, symmetry, poissonrate, reri (recounted at merge with G7-S2) */ /* +4 more mixed models, job stats-g7-s2, 10 Dec 2026: mixed-slopes-ladder, mmrm, logmmrm, glmm (counted from test-list.js ORDER; recounted at merge with G7-S1 and G8-S1) */ /* +3 a model on chosen columns (+9 lines of words), job stats-g8-s1, 10 Dec 2026: regression, partial_correlation, tweedie (recounted from test-list.js ORDER after merging origin/main with G7-S1) */ /* +1 of job stats-g6-s1: typical_error (merged into G7-S1 branch) */ /* +8 several values from each unit, job stats-g7-s1, 10 Dec 2026: cluster-summary, mixed-fallback-ladder, holders, logholders, auc, growth, loggrowth, geeslope (counted from test-list.js ORDER; recounted at merge with G5-S2 and G5-S3) */ /* +10 comparing group means by design, multiple t tests and hypotheses set in the plan, job stats-g5-s3, 10 Dec 2026: williams_trend, shirley_williams, anom, anom_proportions, hsu_mcb, compact_letters, multiple_t_tests, co_primary, graphical_procedure, gatekeeping (counts on origin/main; redone at merge) */ /* +9 tests of pairs, job stats-g5-s2, 10 Dec 2026: dunnett, scheffe, dunnettt3, tamhanet2, regwq, snk, duncan, gt2, nemenyi */ /* +10 a family of P values, job stats-g5-s1, 10 Dec 2026: holm, bonferroni, sidak, hochberg, hommel, fixed_sequence, benjamini_hochberg, benjamini_yekutieli, benjamini_krieger_yekutieli, storey_q */ /* +6 of job stats-g3-s5, 10 Dec 2026: brownforsythe, trend_contrasts, tukey_nonadditivity, audps, dispersion_effects, conjoint */ /* +4 equivalence and crossover checks of job stats-g4-s1, 10 Dec 2026: tost, logtost, average_bioequivalence, washout_check */ /* +2 layouts of trials, job stats-g3-s4 phase 2, 10 Dec 2026: alpha_design, augmented_design */ /* +8 trials of many entries, job stats-g3-s4, 10 Dec 2026: incomplete_block_analysis, augmented_analysis, heritability, finlay_wilkinson, stability_statistics, ammi, gge_biplot, waasb */ /* +3 mixtures, robust and optimal designs of job stats-g3-s3, 10 Dec 2026: mixture_fit, robust_parameter_design, d_optimal_design */ /* +5 designed experiments of job stats-g3-s2, 10 Dec 2026: factorial_effects, lenth, fractional_factorial, plackett_burman, response_surface */ /* +4 block designs of job stats-g3-s1, 10 Dec 2026: rcbd, latin_square, split_plot, strip_plot */ /* +5 tests of job stats-g2-s2, 10 Dec 2026, of which Brunner-Munzel can run here */ /* six crossover tests and splitsex wired by job dead-ends (Daniel, 5 Dec 2026: "cannot run it yet - do this") */ /* +4 survival extras: coxinteraction, vialfrailty, clusteredcat, catslope (Daniel, 5 Dec 2026: "do this") */ /* + lane B: g10-s4, g11-s3, g3-s4 */
    /* the reason for a test that cannot run: what it needs, what the user has */
    const by = Object.fromEntries(R.map(r => [r.name, r]));
    assert.equal(by["Welch's ANOVA"].line, 'Needs 3 or more groups, you have 2.');
    assert.equal(by['Paired t-test'].line, 'Needs each plant measured under 2 conditions, and your groups hold different plants.');
    assert.equal(by["Pearson's correlation"].line, 'Needs 2 measurements on each plant, you have 1.');
    assert.equal(by['Two-way ANOVA'].line, 'Needs two factors, such as diet and sex, and the datasheet labels only one.');
    assert.equal(by['Exact binomial test'].line, 'Needs yes or no answers and an expected ratio, such as 3 : 1.');
    for (const r of R.filter(x => x.na)) assert.match(r.line, /^(Needs|Tally cannot run)[^{}_]*\.$/, r.name);
    /* every test has its one line of good for and one of not good for, and every row can be picked */
    for (const r of R) { assert.ok(r.good.length > 20 && r.not.length > 15, r.name); assert.equal(r.disabled, false, r.name); assert.doesNotMatch(r.good + r.not, /[{}]|undefined/, r.name); }
    assert.equal(by["Mann-Whitney test"].good, 'Good for Whether values in one group tend to be larger than in the other.');
    assert.deepEqual(await p.locator('#result .thead span').allTextContents(), ['Test', 'Good for', 'Not good for']);
    /* what each row says is the words of the file, with the user's own words in place of {many} */
    for (const r of R) { const id = Reg.ids().find(i => names([i])[0] === r.name); assert.equal(r.good, 'Good for ' + L.WORDS[id][0].replace(/{many}/g, 'plants').replace(/{one}/g, 'plant'), r.name); }
    assert.deepEqual(await reds(p), [], 'no red anywhere on the list');
    assert.doesNotMatch(await text(p), /not planned|Not pre-specified|Extra checks|Change test|Not analysed|Only .* is analysed/i);
    assert.deepEqual(p.errors, []);
  } finally { await b.close(); }
});

test('the part that cannot run is closed until opened, and its rows can be picked: the page then names the choice and the reason, with nothing to run', async () => {
  const b = await chromium.launch();
  try {
    const p = await openResult(b, SHEETS.plants, { id: 'welch' });
    await p.waitForSelector('#result .tests');
    assert.equal(await p.locator('#result .tgl').getAttribute('aria-expanded'), 'false');
    assert.equal(await p.locator('#result .trow.na').first().isVisible(), false);
    await p.click('#result .tgl');
    assert.equal(await p.locator('#result .tgl').getAttribute('aria-expanded'), 'true');
    await p.locator('#result .trow', { hasText: 'Paired t-test on log values' }).click();
    assert.equal(await p.locator('#result .chosen h2').textContent(), 'You chose: Paired t-test on log values');
    assert.equal(await p.locator('#result [data-cannot]').textContent(), 'Needs each plant measured under 2 conditions, and your groups hold different plants.');
    assert.equal(await p.locator('#result .btn.primary').count(), 0, 'nothing to run');
    assert.equal(await p.locator('#result .conds').count(), 0);
    assert.equal(await p.evaluate(() => TallyProjects.project().result), null, 'nothing is kept');
    assert.deepEqual(await reds(p), [], 'the choice and its reason are plain text, not red');
    /* back to the list; the part that cannot run is still open */
    await p.click('#result .lnk');
    assert.equal(await p.locator('#result .tgl').getAttribute('aria-expanded'), 'true');
    /* a test that does not fit the groups: the same page, the count said */
    await p.locator('#result .trow', { hasText: "Welch's ANOVA on log values" }).click();
    assert.equal(await p.locator('#result [data-cannot]').textContent(), 'Needs 3 or more groups, you have 2.');
    assert.deepEqual(p.errors, []);
  } finally { await b.close(); }
});

test('Tally\'s choice is picked as before; any other test that can run is picked and run, and the result, the stored record and the report all say what was run', async () => {
  const b = await chromium.launch();
  try {
    const p = await openResult(b, SHEETS.plants, { id: 'welch' });
    await p.waitForSelector('#result .tests');
    await p.locator('#result .trow', { hasText: 'Mann-Whitney test' }).click();
    assert.equal(await p.locator('#result .chosen h2').textContent(), 'You chose: Mann-Whitney test');
    assert.deepEqual(await p.locator('#result .conds li').allTextContents(), ['One value per plant', 'Two groups', 'Numeric values']);
    await p.click('#result .btn.primary');
    await p.waitForSelector('#result .rcols');
    const rec = await p.evaluate(() => { const r = TallyProjects.project().result; return { test: r.primary.test, planned: r.planned.id, tc: r.tallysChoice, runs: TallyProjects.project().runs.map(x => x.test), p: r.primary.result.test.p }; });
    assert.deepEqual([rec.test, rec.planned, rec.tc, rec.runs], ['mannwhitney', 'mannwhitney', { id: 'welch', name: "Welch's t-test" }, ['mannwhitney']]);
    assert.match(await p.locator('#result .rtext p').first().textContent(), /Mann-Whitney|typical difference/);
    assert.doesNotMatch(await text(p), /Change test|not planned/i);
    /* the numbers are the engine's own: the same P, to the last digit, as the test run from the engine directly */
    assert.equal(rec.p, (await A.mannwhitney(groupsOf(SHEETS.plants))).test.p);
    assert.ok(Math.abs(rec.p - 0.0079) < 0.0005);
    /* the page shows the result again when it is left and come back to */
    await p.evaluate(() => TallyApp.show('data')); await p.evaluate(() => TallyApp.show('result'));
    assert.ok(await p.locator('#result .rcols').count());
    /* the report: the test as run and one plain line that it was picked from the list */
    await p.evaluate(() => TallyApp.show('report'));
    await p.waitForFunction(() => /Methods/.test(document.querySelector('#report').innerText), null, { timeout: 20000 });
    const rep = await text(p, '#report');
    assert.match(rep, /Mann-Whitney U was 25\.0/); assert.match(rep, /P = 0\.0079/);
    assert.equal((rep.match(/The test was picked from the list of all tests\. The list put Welch's t-test first for these answers\./g) || []).length, 1, 'one plain line, once');
    assert.doesNotMatch(rep, /Tally's choice|planned test has not been run/);
    /* running Tally's own choice afterwards: the line is gone, and the test changed after a result was seen is the existing line of the runs */
    await p.evaluate(() => { TallyApp.show('result'); });
    await p.click('#result .lnk >> text="Run again"');
    await p.locator('#result .trow', { hasText: "Welch's t-test" }).first().click();
    await p.click('#result .btn.primary');
    await p.waitForSelector('#result .rcols');
    assert.equal(await p.evaluate(() => TallyProjects.project().result.tallysChoice), undefined);
    await p.evaluate(() => TallyApp.show('report'));
    await p.waitForFunction(() => /Methods/.test(document.querySelector('#report').innerText), null, { timeout: 20000 });
    const rep2 = await text(p, '#report');
    assert.doesNotMatch(rep2, /picked from the list/);
    assert.match(rep2, /The test was changed after a result had been seen: first Mann-Whitney test/);
    assert.deepEqual(p.errors, []);
  } finally { await b.close(); }
});

test('before and after: the paired test first, the tests that fit next, and a test of independent groups cannot run, with the reason', async () => {
  const b = await chromium.launch();
  try {
    const p = await openResult(b, SHEETS.paired, { id: 'pairedt' });
    await p.waitForSelector('#result .tests');
    await openNa(p);
    const R = await rows(p), by = Object.fromEntries(R.map(r => [r.name, r]));
    assert.deepEqual(R.slice(0, 3).map(r => [r.name, r.na, r.note]), [['Paired t-test', false, "Tally's choice"], ['Paired t-test on log values', false, ''], ['Wilcoxon signed-rank test', false, '']]);
    assert.equal(R[0].line, 'The same plants measured twice, as numbers.');
    assert.equal(by["Welch's t-test"].line, 'Needs groups of different plants, and each of your plants was measured under every condition.');
    assert.equal(by['Repeated-measures ANOVA'].line, 'Needs 3 or more conditions, you have 2.');
    assert.equal(by["Fisher's exact test"].line, 'Needs a group column, and your datasheet has one column for each condition.');
    assert.equal(R.length, 221); /* +8 IC50 rules and curve tests, job stats-g10-s3, 14 Dec 2026 */ /* +8 curves fitted to one response, job stats-g10-s2, 14 Dec 2026 */ /* +7 interactions, conjoint and mediation, job stats-g9-s2, 14 Dec 2026 */ /* +4 plates and qPCR, job stats-g11-s2, 11 Dec 2026: plate_quality, b_score, qpcr_efficiency, qpcr_normalise */ /* +4 counts and readings of a laboratory sample, job stats-g11-s1, 11 Dec 2026 */ /* +4 panels, instruments and hidden confounding, job stats-g9-s1, 11 Dec 2026: hausman, iv_2sls, propensity_scores, e_value */ /* +2 competing events and checks, job stats-g12-s2, 11 Dec 2026: competing, dailychecks */ /* +4 time to an event, job stats-g12-s1, 11 Dec 2026 */ /* +4 scores and predicted risks, job stats-g13-s2, 11 Dec 2026: roc, auc_difference, decision_curve, prediction_performance */ /* +4 counts and shares, job stats-g13-s1, 10 Dec 2026: paired_proportion_difference, symmetry, poissonrate, reri (recounted at merge with G7-S2) */ /* +4 more mixed models, job stats-g7-s2, 10 Dec 2026: mixed-slopes-ladder, mmrm, logmmrm, glmm (counted from test-list.js ORDER; recounted at merge with G7-S1 and G8-S1) */ /* +3 a model on chosen columns (+9 lines of words), job stats-g8-s1, 10 Dec 2026: regression, partial_correlation, tweedie (recounted from test-list.js ORDER after merging origin/main with G7-S1) */ /* +1 of job stats-g6-s1: typical_error (merged into G7-S1 branch) */ /* +8 several values from each unit, job stats-g7-s1, 10 Dec 2026: cluster-summary, mixed-fallback-ladder, holders, logholders, auc, growth, loggrowth, geeslope (counted from test-list.js ORDER; recounted at merge with G5-S2 and G5-S3) */ /* +10 comparing group means by design, multiple t tests and hypotheses set in the plan, job stats-g5-s3, 10 Dec 2026: williams_trend, shirley_williams, anom, anom_proportions, hsu_mcb, compact_letters, multiple_t_tests, co_primary, graphical_procedure, gatekeeping (counts on origin/main; redone at merge) */ /* +9 tests of pairs, job stats-g5-s2, 10 Dec 2026: dunnett, scheffe, dunnettt3, tamhanet2, regwq, snk, duncan, gt2, nemenyi */ /* +10 a family of P values, job stats-g5-s1, 10 Dec 2026: holm, bonferroni, sidak, hochberg, hommel, fixed_sequence, benjamini_hochberg, benjamini_yekutieli, benjamini_krieger_yekutieli, storey_q */ /* +6 of job stats-g3-s5, 10 Dec 2026: brownforsythe, trend_contrasts, tukey_nonadditivity, audps, dispersion_effects, conjoint */ /* +4 equivalence and crossover checks of job stats-g4-s1, 10 Dec 2026: tost, logtost, average_bioequivalence, washout_check */ /* +2 layouts of trials, job stats-g3-s4 phase 2, 10 Dec 2026: alpha_design, augmented_design */ /* +8 trials of many entries, job stats-g3-s4, 10 Dec 2026: incomplete_block_analysis, augmented_analysis, heritability, finlay_wilkinson, stability_statistics, ammi, gge_biplot, waasb */ /* +3 mixtures, robust and optimal designs of job stats-g3-s3, 10 Dec 2026: mixture_fit, robust_parameter_design, d_optimal_design */ /* +5 designed experiments of job stats-g3-s2, 10 Dec 2026: factorial_effects, lenth, fractional_factorial, plackett_burman, response_surface */ /* +4 block designs of job stats-g3-s1, 10 Dec 2026: rcbd, latin_square, split_plot, strip_plot */ /* +5 tests of job stats-g2-s2, 10 Dec 2026: brunnermunzel, zknown, nestedt, nestedanova, fromsummary */ /* +4 two-sample tests, job stats-g2-s1, 10 Dec 2026 */ /* six crossover tests and splitsex wired by job dead-ends (Daniel, 5 Dec 2026: "cannot run it yet - do this") */   /* six engine models wired by job dead-ends (Daniel, 5 Dec 2026: "do this") */ /* +4 survival extras: coxinteraction, vialfrailty, clusteredcat, catslope (Daniel, 5 Dec 2026: "do this") */ /* + lane B: g10-s4, g11-s3, g3-s4 */
    /* another test that can run: the signed-rank test, picked and run */
    await p.locator('#result .trow', { hasText: 'Wilcoxon signed-rank test' }).first().click();
    await p.click('#result .btn.primary');
    await p.waitForSelector('#result .rcols');
    assert.deepEqual(await p.evaluate(() => { const r = TallyProjects.project().result; return [r.primary.test, r.tallysChoice]; }), ['wilcoxon', { id: 'pairedt', name: 'Paired t-test' }]);
    await p.evaluate(() => TallyApp.show('report'));
    await p.waitForFunction(() => /Methods/.test(document.querySelector('#report').innerText), null, { timeout: 20000 });
    assert.match(await text(p, '#report'), /The test was picked from the list of all tests\. The list put Paired t-test first for these answers\./);
    assert.deepEqual(p.errors, []);
  } finally { await b.close(); }
});

test('\"Choose test\" in the right panel always opens the list, also where a result is; the result is kept until another test is run', async () => {
  const b = await chromium.launch();
  try {
    const p = await openResult(b, SHEETS.plants, { id: 'welch' });
    await p.click('#result .trow'); await p.click('#result .btn.primary'); await p.waitForSelector('#result .rcols');
    const before = await p.evaluate(() => TallyProjects.project().result.at);
    await p.evaluate(() => TallyApp.show('data'));
    await p.evaluate(() => window.TallyQuick.guide(true));   /* the guided panel opens from "Check which test to use" since 8 Dec 2026 */
    await p.click('#rpanel .rp-swb[data-mode="test"]');
    assert.equal(await p.locator('#result h1').textContent(), 'What would you like to do?');
    assert.equal(await p.locator('#result .trow').count() >= 33, true);
    assert.equal(await p.evaluate(() => TallyProjects.project().result.at), before, 'looking at the list changes nothing');
    /* opening the part that cannot run does not take the user back to the result */
    await p.click('#result .tgl');
    assert.equal(await p.locator('#result .tgl').getAttribute('aria-expanded'), 'true');
    assert.equal(await p.locator('#result .rcols').count(), 0);
    /* leaving and coming back by the project list shows the result again */
    await p.evaluate(() => TallyApp.show('data')); await p.evaluate(() => TallyApp.show('result'));
    assert.equal(await p.locator('#result .rcols').count(), 1);
    /* pick another test from the list, then leave it alone: the result that is there is shown again */
    await p.evaluate(() => TallyApp.show('data')); await p.click('#rpanel .rp-swb[data-mode="test"]');
    await p.locator('#result .trow', { hasText: 'Mann-Whitney test' }).click();
    assert.equal(await p.locator('#result .chosen h2').textContent(), 'You chose: Mann-Whitney test');
    await p.evaluate(() => TallyApp.show('data')); await p.evaluate(() => TallyApp.show('result'));
    assert.equal(await p.locator('#result .rcols').count(), 1);
    assert.equal(await p.evaluate(() => TallyProjects.project().result.primary.test), 'welch');
    assert.deepEqual(p.errors, []);
  } finally { await b.close(); }
});

test('where the planned test cannot run the page still stops with its one line, now with a way to the list; any test that can run is then picked and run', async () => {
  const b = await chromium.launch();
  try {
    const p = await openResult(b, SHEETS.plants, { id: 'welchanova', k: 3 }, { groups: ['Control', 'Fertiliser', 'Both'] });
    assert.equal(await p.locator('#result [data-stop]').textContent(), 'Your plan compares 3 groups and the datasheet has 2. Tally runs only the planned test, so it runs none.');
    assert.equal(await p.locator('#result .lnk').textContent(), 'See all tests');
    await p.click('#result .lnk');
    const R = await rows(p);
    assert.equal(R.filter(r => r.note).length, 0, 'no first choice: there is none that can run');
    assert.equal(await p.locator('#result h3.tier').textContent(), 'Tests that can run');
    assert.deepEqual(R.slice(0, 4).map(r => r.name), ["Welch's t-test", "Student's t-test", "Welch's t-test on log values", 'Mann-Whitney test'], 'the tests that can run');
    await p.locator('#result .trow', { hasText: "Welch's t-test" }).first().click();
    await p.click('#result .btn.primary');
    await p.waitForSelector('#result .rcols');
    assert.deepEqual(await p.evaluate(() => { const r = TallyProjects.project().result; return [r.primary.test, r.tallysChoice]; }), ['welch', { id: 'welchanova', name: "Welch's ANOVA" }]);
    await p.evaluate(() => TallyApp.show('report'));
    await p.waitForFunction(() => /Methods/.test(document.querySelector('#report').innerText), null, { timeout: 20000 });
    assert.match(await text(p, '#report'), /The test was picked from the list of all tests\. The list put Welch's ANOVA first for these answers\./);
    assert.deepEqual(p.errors, []);
  } finally { await b.close(); }
});

test('three groups: the same list for three groups (an ANOVA first, the tests of two groups cannot run); 390 px wide the rows stack, the labels show and nothing runs off the screen', async () => {
  const b = await chromium.launch();
  try {
    const p = await openResult(b, SHEETS.three, { id: 'welchanova', k: 3 }, { width: 390, height: 844 });
    await p.waitForSelector('#result .tests');
    await openNa(p);
    const R = await rows(p), by = Object.fromEntries(R.map(r => [r.name, r]));
    assert.deepEqual(R.slice(0, 4).map(r => r.name), ["Welch's ANOVA", 'One-way ANOVA', "Welch's ANOVA on log values", 'Kruskal-Wallis test']);
    assert.equal(by["Welch's t-test"].line, 'Needs 2 groups, you have 3.');
    assert.equal(R[0].line, '3 groups of different plants, measured as numbers.');
    assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, 'no sideways scroll');
    assert.equal(await p.locator('#result .thead').isVisible(), false);
    assert.equal(await p.locator('#result .trow .tg.good .lab').first().isVisible(), true);
    assert.equal(await p.locator('#result .trow .tg.good .lab').first().textContent(), 'Good for');
    assert.deepEqual(await reds(p), []);
    assert.deepEqual(p.errors, []);
  } finally { await b.close(); }
});

test('larvae in cages: a test picked from the list counts the cages, as Tally\'s choice does (the cage is the unit), and the list says so', async () => {
  const b = await chromium.launch();
  try {
    const p = await openResult(b, SHEETS.nested, { id: 'welch' });
    await p.waitForSelector('#result .tests');
    assert.deepEqual(await p.locator('#result .ydata th').allTextContents(), ['Columns', 'Groups', 'Cage: how many per group', 'Values', 'Left out or died']);
    assert.equal(await p.locator('#result .ydata td').nth(2).textContent(), '4 and 4');
    const R = await rows(p);
    assert.deepEqual(R.slice(0, 4).map(r => r.name), ["Welch's t-test", "Student's t-test", "Welch's t-test on log values", 'Mann-Whitney test']);
    assert.equal(R[0].line, 'Two groups of different larvae, measured as numbers.', 'the user\'s own word for what is counted');
    await p.locator('#result .trow', { hasText: 'Mann-Whitney test' }).click();
    assert.deepEqual(await p.locator('#result .conds li').allTextContents(), ['One value per cage: the mean of its rows', 'Two groups', 'Numeric values']);
    await p.click('#result .btn.primary');
    await p.waitForSelector('#result .rcols');
    const rec = await p.evaluate(() => { const r = TallyProjects.project().result; return { n: r.primary.result.groups.map(g => g.n), unit: r.handover.unit, test: r.primary.test }; });
    assert.deepEqual(rec.n, [4, 4], 'four cages in each diet, not twelve larvae');
    assert.equal(rec.unit.n, 8); assert.equal(rec.unit.rows, 24); assert.equal(rec.unit.level, 'holder');
    assert.match(await p.locator('#result .rfig figcaption').textContent(), /Each dot is one cage, the mean of its larvae.*\(n = 4 per (?!group)[a-z]+\)/);   // "per" the user's own column, never the fixed word "group" (job figure-words: "it must be built from the answers")
    assert.deepEqual(p.errors, []);
  } finally { await b.close(); }
});
