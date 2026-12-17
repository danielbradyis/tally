// Job browse-all-tests, step 0 ("test what exists first", 1 Dec 2026): what the test chooser, the Result page's pick
// page, its refusal (blocked) and the confirm page did on main (e2a561e40) before the list of tests was built. These
// pin the behaviour the build keeps (the first row is Tally's choice; Run test; the stop lines) and the places it changes
// (the pick page listed only Tally's choice, with the two extra checks of the test beside it, none to pick; `blocked` stopped the page for any test but the planned one).
// Run from tally/: node build.mjs && node --test tests/browse-existing.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { PAGE, chromium, SHEETS, openResult, text } from './browse-helpers.mjs';

const require = createRequire(import.meta.url);
const C = require('../source/web/test-chooser.js'), Reg = require('../source/web/families/registry.js');
const base = { question: 'compare', kind: 'continuous', design: 'independent', factors: 'one', growth: 'no', focus: 'means', contrast: 'pairs' };

test('the test chooser: the answers give the row, the test and its alternatives (decide, recommendFor)', () => {
  const at = (over, x) => C.recommendFor(Object.assign({}, base, over), Object.assign({ k: 2, positive: true }, x));
  assert.deepEqual([at({}).id, at({}).alternatives], ['welch', ['mannwhitney', 'logwelch', 'student']]);
  assert.equal(at({}, { k: 3 }).id, 'welchanova');
  assert.equal(at({ growth: 'yes' }).id, 'logwelch');
  assert.equal(at({ growth: 'yes' }, { positive: false }).id, 'welch', 'a log scale needs every value above zero');
  assert.equal(at({ kind: 'ordinal' }).id, 'mannwhitney');
  assert.equal(at({ kind: 'ordinal' }, { k: 3 }).id, 'kruskal');
  assert.equal(at({ design: 'paired' }).id, 'pairedt');
  assert.deepEqual(at({ design: 'paired' }).alternatives, ['wilcoxon', 'logpairedt']);
  assert.equal(at({ design: 'paired' }, { k: 3 }).id, 'rmanova');
  assert.equal(at({ factors: 'two' }).id, 'twoway');
  assert.equal(at({ question: 'relate' }).id, 'pearson');
  assert.equal(at({ kind: 'binary' }).id, 'fisher');
  assert.equal(at({ kind: 'binary', design: 'paired' }).id, 'mcnemar');
  /* a question the program does not answer says so and names no test */
  const no = at({ question: 'predict' }); assert.equal(no.id, null); assert.match(no.unsupported, /multiple or logistic regression/);
});
test('the test chooser: every test it can name is one a family file registers, and the other way round (59 tests)', () => {
  assert.equal(C.BUILT.size, 221); /* +8 IC50 rules and curve tests, job stats-g10-s3, 14 Dec 2026 */ /* +8 curves fitted to one response, job stats-g10-s2, 14 Dec 2026 */ /* +7 interactions, conjoint and mediation, job stats-g9-s2, 14 Dec 2026 */ /* +4 plates and qPCR, job stats-g11-s2, 11 Dec 2026: plate_quality, b_score, qpcr_efficiency, qpcr_normalise */ /* +4 counts and readings of a laboratory sample, job stats-g11-s1, 11 Dec 2026: cfu_count, mpn, cell_counts, od_calibration */ /* +4 panels, instruments and hidden confounding, job stats-g9-s1, 11 Dec 2026: hausman, iv_2sls, propensity_scores, e_value */ /* +2 competing events and checks, job stats-g12-s2, 11 Dec 2026: competing, dailychecks */ /* +4 more tests of the time to an event, job stats-g12-s1, 11 Dec 2026: logrank-trend, weighted-logrank, life_table, parametric-survival */ /* +4 scores and predicted risks, job stats-g13-s2, 11 Dec 2026: roc, auc_difference, decision_curve, prediction_performance */ /* +4 counts and shares, job stats-g13-s1, 10 Dec 2026: paired_proportion_difference, symmetry, poissonrate, reri (recounted at merge with G7-S2) */ /* +4 more mixed models, job stats-g7-s2, 10 Dec 2026: mixed-slopes-ladder, mmrm, logmmrm, glmm (counted from test-list.js ORDER; recounted at merge with G7-S1 and G8-S1) */ /* +3 a model on chosen columns (+9 lines of words), job stats-g8-s1, 10 Dec 2026: regression, partial_correlation, tweedie (recounted from test-list.js ORDER after merging origin/main with G7-S1) */ /* +1 of job stats-g6-s1: typical_error (merged into G7-S1 branch) */ /* +8 several values from each unit, job stats-g7-s1, 10 Dec 2026: cluster-summary, mixed-fallback-ladder, holders, logholders, auc, growth, loggrowth, geeslope (counted from test-list.js ORDER; recounted at merge with G5-S2 and G5-S3) */ /* +10 comparing group means by design, multiple t tests and hypotheses set in the plan, job stats-g5-s3, 10 Dec 2026: williams_trend, shirley_williams, anom, anom_proportions, hsu_mcb, compact_letters, multiple_t_tests, co_primary, graphical_procedure, gatekeeping (counts on origin/main; redone at merge) */ /* +9 tests of pairs, job stats-g5-s2, 10 Dec 2026: dunnett, scheffe, dunnettt3, tamhanet2, regwq, snk, duncan, gt2, nemenyi */ /* +10 a family of P values, job stats-g5-s1, 10 Dec 2026: holm, bonferroni, sidak, hochberg, hommel, fixed_sequence, benjamini_hochberg, benjamini_yekutieli, benjamini_krieger_yekutieli, storey_q */ /* +6 of job stats-g3-s5, 10 Dec 2026: brownforsythe, trend_contrasts, tukey_nonadditivity, audps, dispersion_effects, conjoint */ /* +4 equivalence and crossover checks of job stats-g4-s1, 10 Dec 2026: tost, logtost, average_bioequivalence, washout_check */   /* +2 layouts of trials, job stats-g3-s4 phase 2, 10 Dec 2026: alpha_design, augmented_design */ /* +8 trials of many entries, job stats-g3-s4, 10 Dec 2026: incomplete_block_analysis, augmented_analysis, heritability, finlay_wilkinson, stability_statistics, ammi, gge_biplot, waasb */ /* +3 mixtures, robust and optimal designs of job stats-g3-s3, 10 Dec 2026: mixture_fit, robust_parameter_design, d_optimal_design */ /* +5 designed experiments of job stats-g3-s2, 10 Dec 2026: factorial_effects, lenth, fractional_factorial, plackett_burman, response_surface */ /* +4 block designs of job stats-g3-s1, 10 Dec 2026: rcbd, latin_square, split_plot, strip_plot */ /* +5 tests of job stats-g2-s2, 10 Dec 2026: brunnermunzel, zknown, nestedt, nestedanova, fromsummary */ /* +4 two-sample tests, job stats-g2-s1, 10 Dec 2026 */ /* +5 checks of the data, job stats-g1-s2, 9 Dec 2026 */ /* +5 strata tests, job allow-for */ /* six crossover tests and splitsex wired by job dead-ends (Daniel, 5 Dec 2026: "cannot run it yet - do this") */   /* six engine models wired by job dead-ends (Daniel, 5 Dec 2026: "do this") */ /* +4 survival extras: coxinteraction, vialfrailty, clusteredcat, catslope (Daniel, 5 Dec 2026: "do this") */ /* + lane B: g10-s4, g11-s3, g3-s4 */
  assert.deepEqual([...C.BUILT].sort(), Reg.ids().slice().sort());
});

test('the pick page offered Tally\'s choice first, as one row that one click chose; the conditions page then named it and offered Run test', async () => {
  const b = await chromium.launch();
  try {
    const p = await openResult(b, SHEETS.plants, { id: 'welch' });
    assert.equal(await p.locator('#result h1').textContent(), 'What would you like to do?');
    assert.deepEqual(await p.locator('#result .ydata th').allTextContents(), ['Columns', 'Groups', 'Plants per group', 'Values', 'Left out or died']);
    assert.equal(await p.locator('#result .tests > .trow span').first().textContent(), "Welch's t-test");
    assert.equal(await p.locator('#result .tests > .trow em').first().textContent(), "Tally's choice");
    assert.equal(await p.locator('#result .acard b').textContent(), 'Compare groups');
    await p.click('#result .trow');
    assert.equal(await p.locator('#result .chosen h2').textContent(), "You chose: Welch's t-test");
    assert.deepEqual(await p.locator('#result .conds li').allTextContents(), ['One value per plant', 'Two groups', 'Numeric values']);
    assert.equal(await p.locator('#result .conds li.bad').count(), 0);
    assert.equal(await p.locator('#result .btn.primary').textContent(), 'Run test');
    /* "Choose another test" went back to the same page: the one test, nothing else to pick */
    await p.click('#result .lnk');
    assert.equal(await p.locator('#result .tests .trow').count() >= 1, true);
    assert.deepEqual(p.errors, []);
  } finally { await b.close(); }
});

test('a test that cannot be run here stopped the whole page with one line: the planned test only, no other in its place', async () => {
  const b = await chromium.launch();
  try {
    /* the plan says one-way ANOVA for three groups and the datasheet holds two */
    let p = await openResult(b, SHEETS.plants, { id: 'welchanova', k: 3 }, { groups: ['Control', 'Fertiliser', 'Both'] });
    assert.equal(await p.locator('#result [data-stop]').textContent(), 'Your plan compares 3 groups and the datasheet has 2. Tally runs only the planned test, so it runs none.');
    assert.equal(await p.locator('#result .tests').count(), 0, 'nothing to pick on that page');
    await p.close();
    /* no test planned for the answers */
    p = await openResult(b, SHEETS.plants, null);
    assert.equal(await p.locator('#result [data-stop]').textContent(), 'No test was planned for your answers, so Tally runs none.');
    await p.close();
    /* a test this version cannot run exactly as chosen (the choice says log values and the test is the plain one) */
    p = await openResult(b, SHEETS.plants, { id: 'welch', log: true });
    assert.match(await p.locator('#result [data-stop]').textContent(), /^Your planned test is: .*This (?:trial )?version of Tally cannot run it yet, and it runs no other test in its place\.$/);
    await p.close();
  } finally { await b.close(); }
});
