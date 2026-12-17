// Job browse-all-tests, step 3 (1 Dec 2026), the real page from the questions to the report, no planted plan: the plants field pack, a datasheet of
// two groups (opened and labelled), the questions answered as a user answers them until the plan names Welch's t-test; then the Result page's
// list: Tally's choice picked and run, another test that can run picked and run (the report says so in one line), and a test that cannot run
// picked (the choice and the reason, nothing to run, nothing changed). Brief BRIEF.md, Method 3.
// Run from tally/: node build.mjs && node --test tests/test-list-walk-page.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
// The guided panel opens by default here (TALLY_GUIDE_DEFAULT, quick.js): since 8 Dec 2026 it opens from "Check which test to use".
import { dashFirst } from './start-dashboard.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium, PAGE, text } from './browse-helpers.mjs';
import { pickField } from './field-pick.mjs';

const ANSWERS = { o_measures: { opt: 'ht' }, o_given: { text: 'Fertiliser' }, q_allow: { opt: 'none' }, o_when: { opt: 'end' }, o_length: { num: 6 }, s_settle: { num: 1 } };
const CSV = ['Plant,Group,Height (cm)', ...[['Control', [10.1, 11.2, 9.8, 10.9, 10.4, 11.0]], ['Fertiliser', [12.5, 13.1, 12.2, 13.8, 12.9, 13.3]]].flatMap(([g, vs], i) => vs.map((v, j) => 'P' + (i * 6 + j + 1) + ',' + g + ',' + v))].join('\n');
const LABELS = { sheet: { layout: 'long', readings: 'one', together: false, differs: 'given' }, cols: [{ role: 'id' }, { role: 'given' }, { role: 'measure' }] };
const screen = p => p.evaluate(() => {
  const vis = e => !!(e && (e.offsetWidth || e.offsetHeight)), main = document.querySelector('#questions #main'), T = window.TrialPlayer;
  if (vis(document.querySelector('#questions #qf-pack'))) return { id: 'pack' };
  if (!main || !vis(main) || document.getElementById('questions').hidden) return { id: null };
  return { id: T.flow()[T.state().at], opts: [...main.querySelectorAll('.ans')].map(e => e.dataset.opt).filter(Boolean), num: !!main.querySelector('#n-in') };
});

test('plants, two groups: from the questions to Welch\'s t-test, then the list: Tally\'s choice, another test, a test that cannot run, and the report', { timeout: 300000 }, async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1366, height: 900 } }), errors = [];
  p.on('pageerror', e => errors.push(String(e)));
  try {
    await p.addInitScript(() => { window.TALLY_GUIDE_DEFAULT = true; }); await p.addInitScript(() => { window.TALLY_FIELD_QUESTION = true; window.TALLY_LABELS_MORE = true; }); await (await dashFirst(p)).goto(PAGE);
    await p.evaluate(([csv, labels]) => { const P = window.TallyProjects, x = P.addProject('Fertiliser and plant height (simulated data)', null); x.title = 'Plant height with and without fertiliser (simulated data)';
      x.sheet = { csv, meta: { cols: [], marks: {}, labels } }; P.save(); window.TallyShell.openProject(x.id, 'data'); }, [CSV, LABELS]);
    await p.evaluate(() => window.TallyApp.show('questions'));
    const seen = [];
    for (let i = 0; i < 90; i++) {
      const s = await screen(p); if (!s.id) break;
      seen.push(s.id);
      if (s.id === 'pack') { /* Changed 1 Dec 2026 on Daniel's words: the field question no longer lists word lists as answers (raw/2026-11-30-daniel-different-ways-to-sort-opus-look-show-me-the-12-packs-issue-session_01UZiJV8yRecQrCntw4tzGwP.txt); his yes to this edit: raw/2026-12-01-daniel-figures-old-question-flow-tested-yes-fix-tests-ready-to-build-plan-i-want-to-trial-session_01UZiJVAWXh6DnUneksw5sM6.txt */ await pickField(p, 'plants', '#questions #qf-pack'); await p.click('#questions #qf-pack .btn.primary'); continue; }
      const a = ANSWERS[s.id];
      if (a && a.text) await p.locator('#questions #main input[type=text], #questions #main input:not([type])').first().fill(a.text);
      else if (s.num) { await p.fill('#questions #main #n-in', String((a && a.num) || 6)); const pill = await p.$('#questions #main .pill'); if (pill) await pill.click(); }
      else if (a && a.opt) await p.click('#questions #main .ans[data-opt="' + a.opt + '"]');
      else if (s.opts.length) await p.click('#questions #main .ans[data-opt="' + s.opts[0] + '"]');
      await p.click('#questions #main [data-act=next]', { timeout: 10000 }); await p.waitForTimeout(40);
    }
    assert.ok(seen.includes('q_summary') && seen.includes('r_check'), 'the questions were answered to the end: ' + seen.slice(-4).join(' '));
    const ch = await p.evaluate(() => window.TallyProjects.project().plan.answers.flow.choice);
    assert.equal(ch.id, 'welch'); assert.equal(await p.evaluate(() => window.TallyPlan.analysis(window.TallyProjects.project().plan.answers).canRun), true);

    /* "Choose test" in the right panel: the list, Tally's choice first with the plan's own words (plants) */
    await p.evaluate(() => window.TallyApp.show('data'));
    await p.click('#rpanel .rp-swb[data-mode="test"]');
    await p.waitForSelector('#result .tests');
    assert.equal(await p.locator('#result .tests > .trow .tn').first().textContent(), "Welch's t-test");
    assert.equal(await p.locator('#result .tests > .trow em').first().textContent(), "Tally's choice");
    assert.equal(await p.locator('#result .tests > .trow .tl').first().textContent(), 'Two groups of different plants, measured as numbers.');
    assert.equal(await p.locator('#result .trow').count(), 221); /* +8 IC50 rules and curve tests, job stats-g10-s3, 14 Dec 2026 */ /* +8 curves fitted to one response, job stats-g10-s2, 14 Dec 2026 */ /* +7 interactions, conjoint and mediation, job stats-g9-s2, 14 Dec 2026 */ /* +4 plates and qPCR, job stats-g11-s2, 11 Dec 2026: plate_quality, b_score, qpcr_efficiency, qpcr_normalise */ /* +4 counts and readings of a laboratory sample, job stats-g11-s1, 11 Dec 2026 */ /* +4 panels, instruments and hidden confounding, job stats-g9-s1, 11 Dec 2026: hausman, iv_2sls, propensity_scores, e_value */ /* +2 competing events and checks, job stats-g12-s2, 11 Dec 2026: competing, dailychecks */ /* +4 time to an event, job stats-g12-s1, 11 Dec 2026 */ /* +4 counts and shares, job stats-g13-s1, 10 Dec 2026: paired_proportion_difference, symmetry, poissonrate, reri (recounted at merge with G7-S2) */ /* +4 more mixed models, job stats-g7-s2, 10 Dec 2026: mixed-slopes-ladder, mmrm, logmmrm, glmm (counted from test-list.js ORDER; recounted at merge with G7-S1 and G8-S1) */ /* +3 a model on chosen columns (+9 lines of words), job stats-g8-s1, 10 Dec 2026: regression, partial_correlation, tweedie (recounted from test-list.js ORDER after merging origin/main with G7-S1) */ /* +1 of job stats-g6-s1: typical_error (merged into G7-S1 branch) */ /* +8 several values from each unit, job stats-g7-s1, 10 Dec 2026: cluster-summary, mixed-fallback-ladder, holders, logholders, auc, growth, loggrowth, geeslope (counted from test-list.js ORDER; recounted at merge with G5-S2 and G5-S3) */ /* +10 comparing group means by design, multiple t tests and hypotheses set in the plan, job stats-g5-s3, 10 Dec 2026: williams_trend, shirley_williams, anom, anom_proportions, hsu_mcb, compact_letters, multiple_t_tests, co_primary, graphical_procedure, gatekeeping (counts on origin/main; redone at merge) */ /* +9 tests of pairs, job stats-g5-s2, 10 Dec 2026: dunnett, scheffe, dunnettt3, tamhanet2, regwq, snk, duncan, gt2, nemenyi */ /* +10 a family of P values, job stats-g5-s1, 10 Dec 2026: holm, bonferroni, sidak, hochberg, hommel, fixed_sequence, benjamini_hochberg, benjamini_yekutieli, benjamini_krieger_yekutieli, storey_q */ /* +6 of job stats-g3-s5, 10 Dec 2026: brownforsythe, trend_contrasts, tukey_nonadditivity, audps, dispersion_effects, conjoint */ /* +4 equivalence and crossover checks of job stats-g4-s1, 10 Dec 2026: tost, logtost, average_bioequivalence, washout_check */ /* +2 layouts of trials, job stats-g3-s4 phase 2, 10 Dec 2026: alpha_design, augmented_design */ /* +8 trials of many entries, job stats-g3-s4, 10 Dec 2026: incomplete_block_analysis, augmented_analysis, heritability, finlay_wilkinson, stability_statistics, ammi, gge_biplot, waasb */ /* +3 mixtures, robust and optimal designs of job stats-g3-s3, 10 Dec 2026: mixture_fit, robust_parameter_design, d_optimal_design */ /* +5 designed experiments of job stats-g3-s2, 10 Dec 2026: factorial_effects, lenth, fractional_factorial, plackett_burman, response_surface */ /* +4 block designs of job stats-g3-s1, 10 Dec 2026: rcbd, latin_square, split_plot, strip_plot */ /* +5 tests of job stats-g2-s2, 10 Dec 2026: brunnermunzel, zknown, nestedt, nestedanova, fromsummary */ /* +4 two-sample tests, job stats-g2-s1, 10 Dec 2026 */ /* six crossover tests and splitsex wired by job dead-ends (Daniel, 5 Dec 2026: "cannot run it yet - do this") */   /* six engine models wired by job dead-ends (Daniel, 5 Dec 2026: "do this") */ /* +4 survival extras: coxinteraction, vialfrailty, clusteredcat, catslope (Daniel, 5 Dec 2026: "do this") */ /* + lane B: g10-s4, g11-s3, g3-s4 */

    /* Tally's choice, run: the result as before, nothing about a choice in the record or the report */
    await p.locator('#result .tests > .trow').first().click();
    await p.click('#result .btn.primary'); await p.waitForSelector('#result .rcols');
    const first = await text(p, '#result .rtext');
    assert.match(first, /was higher on Fertiliser than on Control \(mean difference, Fertiliser minus Control: /);
    assert.equal(await p.evaluate(() => window.TallyProjects.project().result.tallysChoice), undefined);

    /* the list again: Run again, then another test that can run (Mann-Whitney), run */
    await p.click('#result .lnk >> text="Run again"');
    await p.locator('#result .trow', { hasText: 'Mann-Whitney test' }).click();
    assert.equal(await p.locator('#result .chosen h2').textContent(), 'You chose: Mann-Whitney test');
    await p.fill('#result label.why input', 'The groups are small, so I wanted a test that uses only the order of the values');
    await p.click('#result .btn.primary'); await p.waitForSelector('#result .rcols');
    const second = await text(p, '#result .rtext');
    assert.match(second, /was higher on Fertiliser than on Control \(medians, Fertiliser [\d.]+, Control [\d.]+; Hodges-Lehmann estimate of the difference, Fertiliser minus Control: /);
    const rec = await p.evaluate(() => { const P = window.TallyProjects.project(); return { tc: P.result.tallysChoice, runs: P.runs.map(r => [r.test, r.reason]) }; });
    assert.deepEqual(rec.tc, { id: 'welch', name: "Welch's t-test" });
    assert.deepEqual(rec.runs, [['welch', ''], ['mannwhitney', 'The groups are small, so I wanted a test that uses only the order of the values']]);

    /* a test that cannot run: the choice and the reason, nothing to run; the result that is there stays */
    await p.evaluate(() => window.TallyApp.show('data')); await p.click('#rpanel .rp-swb[data-mode="test"]');
    await p.click('#result .tgl');
    await p.locator('#result .trow', { hasText: "Welch's ANOVA" }).first().click();
    assert.equal(await p.locator('#result .chosen h2').textContent(), "You chose: Welch's ANOVA");
    assert.equal(await p.locator('#result [data-cannot]').textContent(), 'Needs 3 or more groups, you have 2.');
    assert.equal(await p.locator('#result .btn.primary').count(), 0);
    assert.equal(await p.evaluate(() => window.TallyProjects.project().result.primary.test), 'mannwhitney');

    /* the report: the test run, the one plain line, the runs line for the test changed after a result was seen */
    await p.evaluate(() => window.TallyApp.show('report'));
    await p.waitForFunction(() => /Methods/.test(document.querySelector('#report').innerText), null, { timeout: 30000 });
    const rep = await text(p, '#report');
    assert.match(rep, /Mann-Whitney U was \d/);
    assert.equal((rep.match(/The test was picked from the list of all tests\. The list put Welch's t-test first for these answers\./g) || []).length, 1);
    assert.match(rep, /The test was changed after a result had been seen: first Welch's t-test \(.*\), then Mann-Whitney test \(.*\)\. .*I wanted a test that uses only the order of the values/);
    assert.doesNotMatch(rep, /not planned|Tally's choice/i);
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});
