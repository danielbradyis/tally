// Job browse-all-tests, step 1 (1 Dec 2026): the list of every test (source/web/test-list.js), without a browser. Its words
// (one line of what each test is good for, one of what it is not good for, one on why it fits), the reason a test cannot
// run ("needs 3 groups, you have 2"), the three parts of the list and their order, and the voice check
// (tools/lessons-check.mjs) on every string. Daniel's words (WORDS.md of the job): 24 Nov \"look through the statistics to see
// what's on offer, to see what they're good for, what they're not good for\"; \"the most appropriate test, then alternative
// tests ..., and then not possible tests, but they should still be able to select them\"; \"this test needs X number of
// groups, you have X number of groups\"; 28 to 30 Nov: no red about the user's own choice; 28 Nov: no \"Change test\".
// Run from tally/: node --test tests/test-list.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { CHECKS } from '../tools/lessons-check.mjs';
/* the voice checks of a question set, but not L23 ("never ask the same twice"): one line of words may be said of more than one test */
const checkAll = (Q, packs) => Object.entries(CHECKS).filter(([k]) => k !== 'L23').flatMap(([, f]) => f(Q, packs));

const require = createRequire(import.meta.url);
const L = require('../source/web/test-list.js'), Reg = require('../source/web/families/registry.js');
const tr = (s, v) => String(s).replace(/\{(\w+)\}/g, (m, k) => (v && k in v ? String(v[k]) : m));
const words = Object.entries(L.WORDS).flatMap(([id, ws]) => ws.map((t, i) => ({ id: id + '.' + ['good', 'not', 'why'][i], t })));

test('every test a family registers is in the list, once, in a reading order, with three lines of words', () => {
  assert.deepEqual(L.ORDER.slice().sort(), Reg.ids().slice().sort());
  assert.equal(new Set(L.ORDER).size, L.ORDER.length);
  assert.deepEqual(Object.keys(L.WORDS).sort(), L.ORDER.slice().sort());
  for (const [id, ws] of Object.entries(L.WORDS)) { assert.equal(ws.length, 3, id); for (const t of ws) assert.ok(t.length > 10 && /[.]$/.test(t), id + ': ' + t); }
  assert.equal(words.length, 663); /* +8 IC50 rules and curve tests, job stats-g10-s3, 14 Dec 2026 */ /* +8 curves fitted to one response, job stats-g10-s2, 14 Dec 2026 */ /* +8 binding and receptor curves, job stats-g10-s1, 14 Dec 2026 */ /* +7 interactions, conjoint and mediation, job stats-g9-s2, 14 Dec 2026 */ /* +12: three lines each of plate_quality, b_score, qpcr_efficiency, qpcr_normalise, job stats-g11-s2, 11 Dec 2026 */ /* +12: three lines each of cfu_count, mpn, cell_counts, od_calibration, job stats-g11-s1, 11 Dec 2026 */ /* +12: three lines each of hausman, iv_2sls, propensity_scores, e_value, job stats-g9-s1, 11 Dec 2026 */ /* +6: three lines each of competing, dailychecks, job stats-g12-s2, 11 Dec 2026 */ /* +12: three lines each of logrank-trend, weighted-logrank, life_table, parametric-survival, job stats-g12-s1, 11 Dec 2026 */ /* +12: three lines each of roc, auc_difference, decision_curve, prediction_performance, job stats-g13-s2, 11 Dec 2026 */ /* +4 counts and shares, job stats-g13-s1, 10 Dec 2026: paired_proportion_difference, symmetry, poissonrate, reri (recounted at merge with G7-S2) */ /* +12: three lines each of 4 more mixed models, job stats-g7-s2, 10 Dec 2026 (recounted at merge with G7-S1 and G8-S1) */ /* +3 a model on chosen columns (+9 lines of words), job stats-g8-s1, 10 Dec 2026: regression, partial_correlation, tweedie (recounted from test-list.js ORDER after merging origin/main with G7-S1) */ /* +3 of job stats-g6-s1: typical_error (merged into G7-S1 branch) */ /* +24: three lines each of 8 several values from each unit, job stats-g7-s1, 10 Dec 2026: cluster-summary, mixed-fallback-ladder, holders, logholders, auc, growth, loggrowth, geeslope (counted from test-list.js ORDER; recounted at merge with G5-S2 and G5-S3) */ /* +30 comparing group means by design, multiple t tests and hypotheses set in the plan, job stats-g5-s3, 10 Dec 2026: williams_trend, shirley_williams, anom, anom_proportions, hsu_mcb, compact_letters, multiple_t_tests, co_primary, graphical_procedure, gatekeeping (counts on origin/main; redone at merge) */ /* +9 tests of pairs, job stats-g5-s2, 10 Dec 2026: dunnett, scheffe, dunnettt3, tamhanet2, regwq, snk, duncan, gt2, nemenyi */ /* +30: ten tests of a family of P values, job stats-g5-s1, 10 Dec 2026 */ /* +18 of job stats-g3-s5, 10 Dec 2026: brownforsythe, trend_contrasts, tukey_nonadditivity, audps, dispersion_effects, conjoint */ /* +12: four tests of job stats-g4-s1, 10 Dec 2026: tost, logtost, average_bioequivalence, washout_check */   /* +6: two layouts of trials, job stats-g3-s4 phase 2, 10 Dec 2026 */ /* +24: eight trials of many entries, job stats-g3-s4, 10 Dec 2026 */ /* +9: three tests of job stats-g3-s3, 10 Dec 2026: mixture_fit, robust_parameter_design, d_optimal_design */ /* +15: five designed experiments of job stats-g3-s2, 10 Dec 2026: factorial_effects, lenth, fractional_factorial, plackett_burman, response_surface */ /* +12: four block designs of job stats-g3-s1, 10 Dec 2026: rcbd, latin_square, split_plot, strip_plot */ /* +15: five tests of job stats-g2-s2, 10 Dec 2026 */ /* +12: four two-sample tests, job stats-g2-s1, 10 Dec 2026 */ /* +15: five checks of the data, job stats-g1-s2, 9 Dec 2026 */   /* +5 strata tests, job allow-for (Daniel 5 Dec 2026: no dead ends) */ /* six crossover tests and splitsex wired by job dead-ends (Daniel, 5 Dec 2026: "cannot run it yet - do this") */   /* 42 tests: nbthreeway, ordinal3, logit3, nbtwoway, ordinal2 and logit2 added by job dead-ends (Daniel, 5 Dec 2026: "do this") */ /* +4 survival extras: coxinteraction, vialfrailty, clusteredcat, catslope (Daniel, 5 Dec 2026: "do this") */ /* + lane B: g10-s4, g11-s3, g3-s4 */
});

test('no line says what the user chose was wrong or not planned; no em dash, no tool names, only the user\'s own words filled in', () => {
  for (const { id, t } of words) {
    assert.doesNotMatch(t, /\u2014|\u2013/, id);
    assert.doesNotMatch(t, /not planned|unplanned|not pre-?specified|Not analysed|wrong|mistake|should not|must not|\bR\b|SciPy|jamovi|JASP|SPSS|Prism/i, id + ': ' + t);
    assert.deepEqual([...t.matchAll(/\{(\w+)\}/g)].map(m => m[1]).filter(k => !['many', 'one', 'k'].includes(k)), [], id);
  }
});

test('every line passes the voice check of tools/lessons-check.mjs (loaded words, derived questions, question length)', () => {
  const Q = { screens: words.map(w => ({ id: w.id, type: 'info', text: w.t })) };
  assert.deepEqual(checkAll(Q, {}), []);
});

const T = id => Reg.test(id), f = (o = {}) => Object.assign({ many: 'plants', one: 'plant', k: 2, measures: 1 }, o);
test('the reason a test cannot run says what it needs and what the user has, in the user\'s own words', () => {
  assert.equal(L.reason('welchanova', T('welchanova'), f(), tr), 'Needs 3 or more groups, you have 2.');
  assert.equal(L.reason('welch', T('welch'), f({ k: 3 }), tr), 'Needs 2 groups, you have 3.');
  assert.equal(L.reason('welch', T('welch'), f({ k: 1 }), tr), 'Needs 2 groups, you have 1.');
  assert.equal(L.reason('pairedt', T('pairedt'), f(), tr), 'Needs each plant measured under 2 conditions, and your groups hold different plants.');
  assert.equal(L.reason('pairedt', T('pairedt'), f({ wide: true, k: 3 }), tr), 'Needs 2 conditions, you have 3.');
  assert.equal(L.reason('rmanova', T('rmanova'), f({ wide: true }), tr), 'Needs 3 or more conditions, you have 2.');
  assert.equal(L.reason('rmanova', T('rmanova'), f({ many: 'mice', one: 'mouse' }), tr), 'Needs each mouse measured under 3 or more conditions, and your groups hold different mice.');
  assert.equal(L.reason('pearson', T('pearson'), f(), tr), 'Needs 2 measurements on each plant, you have 1.');
  assert.equal(L.reason('twoway', T('twoway'), f(), tr), 'Needs two factors, such as diet and sex, and the datasheet labels only one.');
  assert.equal(L.reason('fisher', T('fisher'), f({ k: 3 }), tr), 'Needs 2 groups, you have 3.');
  assert.equal(L.reason('fisher', T('fisher'), f({ code: 'values_not_yes_or_no' }), tr), 'Needs answers that are yes or no, and some of yours are not.');
  assert.equal(L.reason('logwelch', T('logwelch'), f({ code: 'not_positive' }), tr), 'Needs every value above zero, and some of yours are zero or less.');
  assert.equal(L.reason('welch', T('welch'), f({ code: 'fewer_than_2_units_per_group', group: 'Leaf', units: 1 }), tr), 'Needs at least 2 plants in each group, Leaf has 1.');
  assert.equal(L.reason('welch', T('welch'), f({ code: 'labels_and_choice_disagree' }), tr), 'Needs groups of different plants, and each of your plants was measured under every condition.');
  /* a code this list has no words for: a plain line, never the code */
  const odd = L.reason('kappa', T('kappa'), f({ code: 'something_new' }), tr);
  assert.doesNotMatch(odd, /something_new|_/);
  for (const id of L.ORDER) for (const o of [f(), f({ k: 3 }), f({ wide: true, k: 3 }), f({ code: 'values_not_yes_or_no' }), f({ code: 'more_than_8_categories' }), f({ code: 'not_positive' })]) {
    const s = L.reason(id, T(id), o, tr);
    assert.ok(/^[A-Z].*[.]$/.test(s) && !/[{}_]|undefined|NaN/.test(s), id + ': ' + s);
    assert.doesNotMatch(s, /\u2014/);
  }
  const Q = { screens: L.ORDER.flatMap(id => [f(), f({ k: 3 }), f({ wide: true, k: 3 }), f({ code: 'values_not_yes_or_no' })].map((o, i) => ({ id: id + i, type: 'info', text: L.reason(id, T(id), o, tr) }))) };
  assert.deepEqual(checkAll(Q, {}), []);
});

test('the list has three parts: Tally\'s choice, the other tests that can run (the same kind as Tally\'s choice first), then those that cannot', () => {
  const can = new Set(['welch', 'student', 'mannwhitney', 'logwelch', 'pearson', 'spearman', 'pairedt']);
  const rows = L.ORDER.map(id => ({ id, can: can.has(id), reason: can.has(id) ? '' : 'x' }));
  const p = L.parts(rows, 'welch');
  assert.deepEqual(p.others.map(r => r.id), ['student', 'logwelch', 'mannwhitney', 'pairedt', 'pearson', 'spearman']);
  assert.ok(p.others.every(r => r.can) && p.cannot.every(r => !r.can));
  assert.equal(p.others.length + p.cannot.length, 220, /* +8 IC50 rules and curve tests, job stats-g10-s3, 14 Dec 2026 */ /* +8 curves fitted to one response, job stats-g10-s2, 14 Dec 2026 */ 'Tally\'s choice is in neither part'); /* +4 panels, instruments and hidden confounding, job stats-g9-s1, 11 Dec 2026: hausman, iv_2sls, propensity_scores, e_value */ /* +2 competing events and checks, job stats-g12-s2, 11 Dec 2026: competing, dailychecks */ /* +4 counts and shares, job stats-g13-s1, 10 Dec 2026: paired_proportion_difference, symmetry, poissonrate, reri (recounted at merge with G7-S2) */ /* +3 a model on chosen columns (+9 lines of words), job stats-g8-s1, 10 Dec 2026: regression, partial_correlation, tweedie (recounted from test-list.js ORDER after merging origin/main with G7-S1) */ /* +1 of job stats-g6-s1: typical_error (merged into G7-S1 branch) */ /* +8 several values from each unit, job stats-g7-s1, 10 Dec 2026: cluster-summary, mixed-fallback-ladder, holders, logholders, auc, growth, loggrowth, geeslope (counted from test-list.js ORDER; recounted at merge with G5-S2 and G5-S3) */ /* +10 comparing group means by design, multiple t tests and hypotheses set in the plan, job stats-g5-s3, 10 Dec 2026: williams_trend, shirley_williams, anom, anom_proportions, hsu_mcb, compact_letters, multiple_t_tests, co_primary, graphical_procedure, gatekeeping (counts on origin/main; redone at merge) */ /* +9 tests of pairs, job stats-g5-s2, 10 Dec 2026: dunnett, scheffe, dunnettt3, tamhanet2, regwq, snk, duncan, gt2, nemenyi */ /* +10 a family of P values, job stats-g5-s1, 10 Dec 2026: holm, bonferroni, sidak, hochberg, hommel, fixed_sequence, benjamini_hochberg, benjamini_yekutieli, benjamini_krieger_yekutieli, storey_q */ /* +6 of job stats-g3-s5, 10 Dec 2026: brownforsythe, trend_contrasts, tukey_nonadditivity, audps, dispersion_effects, conjoint */ /* +4 equivalence and crossover checks of job stats-g4-s1, 10 Dec 2026: tost, logtost, average_bioequivalence, washout_check */   /* +2 layouts of trials, job stats-g3-s4 phase 2, 10 Dec 2026: alpha_design, augmented_design */ /* +8 trials of many entries, job stats-g3-s4, 10 Dec 2026: incomplete_block_analysis, augmented_analysis, heritability, finlay_wilkinson, stability_statistics, ammi, gge_biplot, waasb */ /* +3 mixtures, robust and optimal designs of job stats-g3-s3, 10 Dec 2026 */ /* +5 designed experiments of job stats-g3-s2, 10 Dec 2026: factorial_effects, lenth, fractional_factorial, plackett_burman, response_surface */ /* +4 block designs of job stats-g3-s1, 10 Dec 2026: rcbd, latin_square, split_plot, strip_plot */ /* +5 tests of job stats-g2-s2, 10 Dec 2026: brunnermunzel, zknown, nestedt, nestedanova, fromsummary */ /* +4 two-sample tests, job stats-g2-s1, 10 Dec 2026 */ /* six more tests, then six crossover tests and splitsex: job dead-ends, Daniel 5 Dec 2026 "do this" */ /* +4 survival extras: coxinteraction, vialfrailty, clusteredcat, catslope (Daniel, 5 Dec 2026: "do this") */ /* + lane B: g10-s4, g11-s3, g3-s4 */
  assert.ok(!p.cannot.some(r => r.id === 'welch') && !p.others.some(r => r.id === 'welch'));
  /* with no choice every test that can run is in the second part, in reading order, and the rest in the third */
  const q = L.parts(rows, '');
  assert.deepEqual(q.others.map(r => r.id), ['welch', 'student', 'logwelch', 'mannwhitney', 'pairedt', 'pearson', 'spearman']);
  assert.equal(q.cannot.length, 214); /* +8 IC50 rules and curve tests, job stats-g10-s3, 14 Dec 2026 */ /* +8 curves fitted to one response, job stats-g10-s2, 14 Dec 2026 */ /* +7 interactions, conjoint and mediation, job stats-g9-s2, 14 Dec 2026 */ /* +4 plates and qPCR, job stats-g11-s2, 11 Dec 2026: plate_quality, b_score, qpcr_efficiency, qpcr_normalise */ /* +4 counts and readings of a laboratory sample, job stats-g11-s1, 11 Dec 2026 */ /* +4 panels, instruments and hidden confounding, job stats-g9-s1, 11 Dec 2026: hausman, iv_2sls, propensity_scores, e_value */ /* +2 competing events and checks, job stats-g12-s2, 11 Dec 2026: competing, dailychecks */ /* +4 time to an event, job stats-g12-s1, 11 Dec 2026 */ /* +4 scores and predicted risks, job stats-g13-s2, 11 Dec 2026 */ /* +4 counts and shares, job stats-g13-s1, 10 Dec 2026: paired_proportion_difference, symmetry, poissonrate, reri (recounted at merge with G7-S2) */ /* +4 more mixed models, job stats-g7-s2, 10 Dec 2026: mixed-slopes-ladder, mmrm, logmmrm, glmm (counted from test-list.js ORDER; recounted at merge with G7-S1 and G8-S1) */ /* +3 a model on chosen columns (+9 lines of words), job stats-g8-s1, 10 Dec 2026: regression, partial_correlation, tweedie (recounted from test-list.js ORDER after merging origin/main with G7-S1) */ /* +1 of job stats-g6-s1: typical_error (merged into G7-S1 branch) */ /* +8 several values from each unit, job stats-g7-s1, 10 Dec 2026: cluster-summary, mixed-fallback-ladder, holders, logholders, auc, growth, loggrowth, geeslope (counted from test-list.js ORDER; recounted at merge with G5-S2 and G5-S3) */ /* +10 comparing group means by design, multiple t tests and hypotheses set in the plan, job stats-g5-s3, 10 Dec 2026: williams_trend, shirley_williams, anom, anom_proportions, hsu_mcb, compact_letters, multiple_t_tests, co_primary, graphical_procedure, gatekeeping (counts on origin/main; redone at merge) */ /* +9 tests of pairs, job stats-g5-s2, 10 Dec 2026: dunnett, scheffe, dunnettt3, tamhanet2, regwq, snk, duncan, gt2, nemenyi */ /* +10 a family of P values, job stats-g5-s1, 10 Dec 2026: holm, bonferroni, sidak, hochberg, hommel, fixed_sequence, benjamini_hochberg, benjamini_yekutieli, benjamini_krieger_yekutieli, storey_q */ /* +6 of job stats-g3-s5, 10 Dec 2026: brownforsythe, trend_contrasts, tukey_nonadditivity, audps, dispersion_effects, conjoint */ /* +4 equivalence and crossover checks of job stats-g4-s1, 10 Dec 2026: tost, logtost, average_bioequivalence, washout_check */   /* +2 layouts of trials, job stats-g3-s4 phase 2, 10 Dec 2026: alpha_design, augmented_design */ /* +8 trials of many entries, job stats-g3-s4, 10 Dec 2026: incomplete_block_analysis, augmented_analysis, heritability, finlay_wilkinson, stability_statistics, ammi, gge_biplot, waasb */ /* +3 mixtures, robust and optimal designs of job stats-g3-s3, 10 Dec 2026: mixture_fit, robust_parameter_design, d_optimal_design */ /* +5 designed experiments of job stats-g3-s2, 10 Dec 2026: factorial_effects, lenth, fractional_factorial, plackett_burman, response_surface */ /* +4 block designs of job stats-g3-s1, 10 Dec 2026: rcbd, latin_square, split_plot, strip_plot */ /* +5 tests of job stats-g2-s2, 10 Dec 2026: brunnermunzel, zknown, nestedt, nestedanova, fromsummary */ /* +4 two-sample tests, job stats-g2-s1, 10 Dec 2026 */ /* +5 strata tests, job allow-for */ /* six crossover tests and splitsex wired by job dead-ends (Daniel, 5 Dec 2026: "cannot run it yet - do this") */ /* +4 survival extras: coxinteraction, vialfrailty, clusteredcat, catslope (Daniel, 5 Dec 2026: "do this") */ /* + lane B: g10-s4, g11-s3, g3-s4 */
});

test('the list is drawn as one row for each test: name, then the note, the reason, what it is good for and not good for; a part that cannot run is a toggle', () => {
  const node = (tag, a = {}, ...kids) => ({ tag, a, kids: kids.flat(Infinity).filter(x => x !== null && x !== undefined) });
  const el = (tag, a = {}, ...kids) => node(tag, a, kids);
  const flat = n => (typeof n === 'string' ? n : n.a && n.a.text ? n.a.text : (n.kids || []).map(flat).join(' ')).replace(/ +/g, ' ');
  const rows = [{ id: 'student', can: true }, { id: 'welchanova', can: false, reason: 'Needs 3 or more groups, you have 2.' }, { id: 'paired t', can: false, reason: 'x' }];
  const m = { best: { id: 'welch' }, note: "Tally's choice", also: ['Mann-Whitney test'], others: [rows[0]], cannot: [rows[1]], open: false, many: 'plants', one: 'plant', k: 2 };
  const out = L.draw({ el, tr, ic: n => el('i', { n }), name: id => id }, m, () => {}, () => {});
  const buttons = n => (n.tag === 'button' ? [n] : []).concat((n.kids || []).flatMap(x => (typeof x === 'string' ? [] : buttons(x))));
  const rowsOut = out.flatMap(buttons).filter(b => /\btrow\b/.test(b.a.class));
  assert.deepEqual(rowsOut.map(b => b.a.class), ['trow', 'trow', 'trow na']);
  const first = flat(rowsOut[0]);
  assert.match(first, /^welch Tally's choice Two groups of different plants, measured as numbers\. Good for Comparing the averages of two groups of different plants\. Not good for Scores, yes-or-no answers, or the same plants measured twice\.$/);
  assert.match(flat(rowsOut[2]), /^welchanova Needs 3 or more groups, you have 2\. Good for Comparing the averages of three or more groups of different plants\./);
  assert.equal(rowsOut[0].kids[0].a.class, 'tn', 'the first span of a row is the name');
  assert.equal(rowsOut[0].kids[1].tag, 'em');
  const toggle = out.flatMap(buttons).find(b => /tgl/.test(b.a.class));
  assert.equal(toggle.a['aria-expanded'], 'false');
  assert.match(flat(out.find(n => n.a && n.a.id === 'tl-na')) && '', /^$/);
  assert.equal(out.find(n => n.a && n.a.id === 'tl-na').a.hidden, true);
  assert.match(flat(out.find(n => n.a && n.a.class === 'also')), /^Shown with the result: Mann-Whitney test\.$/);
  assert.match(flat(out[0]), /^Test Good for Not good for$/);
  /* no part, no heading: with only Tally's choice there is no "other tests" heading and no toggle */
  const lone = L.draw({ el, tr, ic: n => el('i', { n }), name: id => id }, { best: { id: 'welch' }, note: 'n', also: [], others: [], cannot: [], open: false, many: 'plants', one: 'plant', k: 2 }, () => {}, () => {});
  assert.equal(lone.some(n => n.tag === 'h3') || lone.some(n => /tgl/.test(n.a.class || '')), false);
});
