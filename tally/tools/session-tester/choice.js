/* Tally session tester: the test choice. A copy of Tally's decide() and its tables, so the tester stays independent
   of Tally's source. Copied on 11 November 2026 from tally/source/web/wizard.js lines 628 to 706 (since 29 November 2026 the original
   is tally/source/web/test-chooser.js, the one source; last changed in commit 94d63314, 8 November 2026), unchanged between the two COPY markers. test/choice.test.mjs runs this copy and
   the original side by side over every combination of answers on every run, so any drift fails the tests.
   Added here, outside the copy: the map from the tester's answers to decide()'s inputs (choice-map.md), and three
   coverage rows the copy does not have, labelled C32 (allowing for sex or a block without testing it: the additive
   model, added 11 November 2026 after Daniel found that "Sex is taken into account" changed nothing), C35 (the end
   value allowing for the start value, ANCOVA) and C38 (one value per holder, then the usual test). "C" means a row of tally/docs/design/2026-11-05 Test coverage.md,
   never a row of decide(), whose rows 35 and 38 mean something else.
   MIT License, Copyright (c) 2026 Daniel Brady. */
(function () {
  'use strict';
  /* ---- COPY START (test-chooser.js, BUILT to recommendFor) ---- */
  const BUILT = new Set(['welch', 'student', 'logwelch', 'mannwhitney', 'pairedt', 'logpairedt', 'wilcoxon', 'welchanova', 'anova', 'logwelchanova', 'kruskal',
    'pearson', 'spearman', 'onesample', 'logonesample', 'wilcoxon1', 'rmanova', 'logrmanova', 'friedman', 'twoway', 'logtwoway', 'kaplanmeier', 'blandaltman', 'kappa', 'wkappa', 'fourpl', 'fisher', 'chisq', 'mcnemar', 'cochranq', 'binomial', 'chisqgof', 'mixedanova', 'ancova', 'additive', 'cox3', 'nbthreeway', 'ordinal3', 'logit3', 'nbtwoway', 'ordinal2', 'logit2',
    /* job survival extras, 5 Dec 2026 */ 'coxinteraction', 'vialfrailty', 'clusteredcat', 'catslope',
    /* job allow-for, 6 Dec 2026 */ 'cmh', 'gcmh', 'vanelteren', 'vanelteren3', 'stratlogrank', 'icluster',
    /* crossover set, job dead-ends crossover builder, 5 Dec 2026 */ 'xover', 'logxover', 'xoverrank', 'mainlandgart', 'crossover3', 'crossovertime', 'splitsex',
    /* the checks of the data, job stats-g1-s2, 9 Dec 2026 (families/checks.js) */ 'one_variance', 'distribution_fit', 'mardia', 'box_m', 'bartlett_box',
    /* two-sample tests, job stats-g2-s1, 10 Dec 2026 (families/twosample.js) */ 'yuen', 'kstwo', 'moses', 'wald_wolfowitz',
    /* job stats-g2-s2, 10 Dec 2026 (families/twosample.js); zknown, nestedt, nestedanova and fromsummary are no engine ids (engine/results/test/index.test.mjs) and the tester never names them */ 'brunnermunzel',
    /* the block designs, job stats-g3-s1, 10 Dec 2026 (families/blocks.js): each its own engine door */ 'rcbd', 'latin_square', 'split_plot', 'strip_plot',
    /* designed experiments, job stats-g3-s2, 10 Dec 2026 (families/doe.js): each its own engine door */ 'factorial_effects', 'lenth', 'fractional_factorial', 'plackett_burman', 'response_surface',
    /* mixtures, robust parameter design and optimal designs, job stats-g3-s3, 10 Dec 2026 (families/mixture.js): engine doors (A, I and G designs by optimal_design) */ 'mixture_fit', 'robust_parameter_design', 'd_optimal_design', /* job stats-g3-s4, 14 Dec 2026: each its own engine door */ 'mixture_design', 'extreme_vertices_design', 'mixture_process_design', 'mixture_process_fit', 'dynamic_taguchi',
    /* job stats-g3-s5, 10 Dec 2026 (families/groupmeans.js, families/pickedcols.js): each its own engine door */ 'brownforsythe', 'trend_contrasts', 'tukey_nonadditivity', 'audps', 'dispersion_effects', 'conjoint',
    /* trials of many entries, job stats-g3-s4, 10 Dec 2026 (families/trials.js): each its own engine door */ 'incomplete_block_analysis', 'augmented_analysis', 'heritability', 'finlay_wilkinson', 'stability_statistics', 'ammi', 'gge_biplot', 'waasb',
    /* layouts of trials, job stats-g3-s4 phase 2 (families/trialplan.js): engine doors */ 'alpha_design', 'augmented_design',
    /* more mixed models, job stats-g7-s2, 10 Dec 2026 (families/mixedmore.js): each its own engine door */ 'mixed-slopes-ladder', 'mmrm', 'logmmrm', 'glmm',
    /* equivalence, average bioequivalence and the washout check, job stats-g4-s1, 10 Dec 2026 (families/equivalence.js): engine doors */ 'tost', 'logtost', 'average_bioequivalence', 'washout_check',
    /* a family of P values, job stats-g5-s1, 10 Dec 2026 (families/padjust.js): each its own engine door */ 'holm', 'bonferroni', 'sidak', 'hochberg', 'hommel', 'fixed_sequence', 'benjamini_hochberg', 'benjamini_yekutieli', 'benjamini_krieger_yekutieli', 'storey_q',
    /* the tests of pairs, job stats-g5-s2, 10 Dec 2026 (families/posthoc.js): engine doors */ 'dunnett', 'scheffe', 'dunnettt3', 'tamhanet2', 'regwq', 'snk', 'duncan', 'gt2', 'nemenyi',
    /* comparing group means by design, multiple t tests and hypotheses set in the plan, job stats-g5-s3, 10 Dec 2026 (families/meanscompare.js, multit.js, pfamily.js) */ 'williams_trend', 'shirley_williams', 'anom', 'anom_proportions', 'hsu_mcb', 'compact_letters', 'multiple_t_tests', 'co_primary', 'graphical_procedure', 'gatekeeping',
    /* job stats-g6-s1, 10 Dec 2026 (families/typicalerror.js): its own engine door */ 'typical_error',
    /* counts and shares, job stats-g13-s1, 10 Dec 2026 (families/pairedshare.js, symmetry.js, countpicks.js): engine doors */ 'paired_proportion_difference', 'symmetry', 'poissonrate', 'reri',
    /* more tests of the time to an event, job stats-g12-s1, 11 Dec 2026 (families/survivaltests.js): engine doors */ 'logrank-trend', 'weighted-logrank', 'life_table', 'parametric-survival',
    /* competing events and checks, job stats-g12-s2, 11 Dec 2026 (families/survivalrisks.js): engine doors */ 'competing', 'dailychecks',
    /* panels, instruments and hidden confounding, job stats-g9-s1, 11 Dec 2026 (families/causalmodels.js): engine doors */ 'hausman', 'iv_2sls', 'propensity_scores', 'e_value',
    /* counts and readings of a laboratory sample, job stats-g11-s1, 11 Dec 2026 (families/labcounts.js): engine doors */ 'cfu_count', 'mpn', 'cell_counts', 'od_calibration',
    /* plates and qPCR, job stats-g11-s2, 11 Dec 2026 (families/assays.js): engine doors */ 'plate_quality', 'b_score', 'qpcr_efficiency', 'qpcr_normalise',
    /* effects that differ or are carried, job stats-g9-s2, 14 Dec 2026 (families/interactions.js): engine doors */ 'interaction_interval', 'conjoint_amce', 'mediation', 'mediation_parallel', 'mediation_serial', 'moderated_mediation', 'moderated_mediation_second',
    /* binding and receptor curves, job stats-g10-s1, 14 Dec 2026 (families/receptor.js): engine doors */ 'binding_saturation', 'binding_competitive', 'binding_association', 'binding_dissociation', 'schild', 'operational_model', 'dose_biphasic', 'dose_bell',
    /* curves of one response against one number, job stats-g10-s2, 14 Dec 2026 (families/curveforms.js): engine doors */ 'inhibition', 'logisticgrowth', 'curve-form', 'user_equation_fit', 'linearplateau', 'quadraticplateau', 'von_bertalanffy', 'doseresponse',
    /* IC50 rules, curve tests and Poisson curves, job stats-g10-s3, 14 Dec 2026 (families/curvetests.js): engine doors */ 'ic50-rules', 'ic50-relative', 'ic50-absolute', 'ic50-across-runs', 'curve-parameter-test', 'curve_residual_tests', 'curve_robust', 'curve_poisson',
    /* plate normalisation, a standard curve and the area, smoothing and slope of one curve, job stats-g11-s3, 13 Dec 2026 (families/platecurve.js): engine doors */ 'plate_normalise', 'standard_curve_interpolation', 'curve_area', 'curve_smooth', 'curve_derivative', /* a benchmark dose, two assays of potency and the synergy of two drugs, job stats-g10-s4, 13 Dec 2026 (families/bioassay.js): engine doors */ 'benchmark_dose', 'parallelline', 'sloperatio', 'drug_synergy',
    /* scores and predicted risks, job stats-g13-s2, 11 Dec 2026 (families/diagnostic.js): engine doors */ 'roc', 'auc_difference', 'decision_curve', 'prediction_performance',
    /* a model of an outcome on chosen columns, job stats-g8-s1, 10 Dec 2026 (families/models.js): each its own engine door */ 'regression', 'partial_correlation', 'tweedie',
    /* several values from each unit, job stats-g7-s1, 10 Dec 2026 (families/perunit.js, families/mixedmodels.js): each its own engine door */ 'cluster-summary', 'mixed-fallback-ladder', 'holders', 'logholders', 'auc', 'growth', 'loggrowth', 'geeslope']);
  const NAMES = {
    rmanova: 'Repeated-measures ANOVA', logrmanova: 'Repeated-measures ANOVA on log values', friedman: 'The Friedman test', twoway: 'Two-way ANOVA', logtwoway: 'Two-way ANOVA on log values', mixedanova: 'Mixed between-within ANOVA',
    fisher: 'Fisher\'s exact test', chisq: 'The chi-square test', mcnemar: 'McNemar\'s test', cochranq: 'Cochran\'s Q test', binomial: 'The exact binomial test', chisqgof: 'The chi-square goodness-of-fit test',
    blandaltman: 'A Bland-Altman analysis', kappa: 'Cohen\'s kappa', kaplanmeier: 'Kaplan-Meier curves with the log-rank test', fourpl: 'A four-parameter logistic fit', wkappa: 'Weighted kappa',
  };
  function decide(a, x) {
    const q = a.question, k = x.k || 0, pos = !!x.positive, cautions = [];
    const scores = a.kind === 'ordinal' || a.kind === 'counts', rank = scores || (a.kind === 'continuous' && a.focus === 'ranks');
    const wantLog = a.kind === 'continuous' && a.growth === 'yes' && !rank, log = wantLog && pos;
    const out = (row, id, why, alternatives = [], extra = {}) => Object.assign({ row, id, why, cautions, alternatives: alternatives.filter(t => !(t.startsWith('log') && !pos)) }, extra);
    const no = (row, unsupported) => ({ row, id: null, unsupported, cautions });
    if (q === 'predict') return no(37, 'Predicting from several measurements at once, or predicting a yes-or-no outcome, needs multiple or logistic regression. Tally does not offer it; R, jamovi or JASP do.');
    if (q === 'dose') return out(36, 'fourpl', 'You measured a response at several concentrations and want the concentration that gives half the maximum effect. The **four-parameter logistic** curve (bottom, top, EC50 and slope) is the standard model; Tally refuses to report an EC50 when the data cannot pin the curve down.');
    if (q === 'surv') return a.covariates ? no(35, 'Comparing survival while adjusting for other variables needs Cox regression. Tally does not offer it; R (the survival package) does.')
      : out(34, 'kaplanmeier', 'You followed individuals until an event happened, and some were still event-free when the study ended (**censored**). Kaplan-Meier curves use every individual for as long as they were followed, and the **log-rank test** compares the curves over the whole period.');
    if (q === 'agree') return a.kind === 'ordinal'
      ? out(39, 'wkappa', 'Two raters scored the same individuals on an **ordered** scale. Weighted kappa counts a near miss (2 against 3) as partial agreement and a far miss (0 against 5) as none, beyond what chance alone would give.')
      : a.kind === 'continuous' || a.kind === 'counts'
      ? out(32, 'blandaltman', 'Two methods measured the same individuals and you want to know whether they **agree**. A correlation only shows that they rise together; the Bland-Altman analysis gives the average difference (bias) and the **limits** within which 95% of differences fall.')
      : out(33, 'kappa', 'Two raters sorted the same individuals. **Cohen\'s kappa** measures how often they agree beyond the agreement chance alone would give.');
    if (q === 'relate') return rank
      ? out(31, 'spearman', 'Your values are scores or counts, or you asked about a tendency rather than a straight line. Spearman\'s correlation works on the ranks, so it needs only a steady rise or fall.', ['pearson'])
      : out(30, 'pearson', 'You want to know how strongly two measurements on the same individuals rise and fall together. Pearson\'s correlation measures how closely they follow a straight line, and the fitted line shows how much one changes with the other.', ['spearman']);
    if (q === 'expected') return (x.outcomes || 2) > 2
      ? out(29, 'chisqgof', 'You counted individuals in three or more categories and want to compare the counts with an **expected ratio** (for example 9 : 3 : 3 : 1). The chi-square goodness-of-fit test compares observed and expected counts.')
      : out(28, 'binomial', 'You counted individuals with and without an outcome and want to compare the split with an **expected ratio** (for example 3 : 1). The exact binomial test gives the exact probability, with no approximation.');
    if (a.kind === 'binary' || a.kind === 'categories' || q === 'prop') {
      if (a.design === 'paired') return k > 2
        ? out(27, 'cochranq', 'The same individuals were scored yes or no under **three or more** conditions. Cochran\'s Q test asks whether the proportion of yes differs between conditions, using each individual as its own control.')
        : out(26, 'mcnemar', 'The same individuals were scored yes or no **twice**. Only the individuals who changed carry information, and McNemar\'s exact test asks whether changes one way outnumber changes the other way.');
      return k === 2 && (x.outcomes || 2) === 2
        ? out(24, 'fisher', 'You want to compare the **proportion** of yes in two groups of different individuals. Fisher\'s exact test is exact at any size, so no rule about expected counts applies, and Tally shows each proportion with its interval and the odds ratio.')
        : out(25, 'chisq', 'You want to compare how individuals in **three or more** groups, or with three or more outcomes, are spread across the outcomes. The chi-square test of independence compares the counts with those expected if group made no difference.');
    }
    if (scores && a.kind === 'counts' && a.exposure === 'yes') return no(38, 'Counts collected over different times or areas need a model that allows for the exposure (Poisson or negative-binomial regression). Ranks would ignore it. Tally does not offer this; R does.');
    if (a.kind === 'counts') cautions.push('Counts are often best analysed with a model made for counts (Poisson or negative binomial). Tally does not have one yet, so it compares the ranks, which is valid but answers a simpler question.');
    if (wantLog && !pos) cautions.push('A log scale needs every value above zero, and some of yours are zero or less, so Tally compares the values as they are.');
    if (q === 'known') {
      if (rank) return out(23, 'wilcoxon1', 'You want to know whether values lie mostly above or mostly below a **known value**, taking their distances from it into account, and your values are scores or counts or your question is about a tendency. The Wilcoxon signed-rank test ranks the distances from that value.', ['onesample']);
      if (log) return out(22, 'logonesample', 'Your measurement grows or shrinks by **percentages**, so it is compared with the known value on a log scale. The one-sample t test on the logarithms asks whether the typical (geometric mean) value differs from it, and reads as a **ratio**.', ['onesample', 'wilcoxon1']);
      return out(21, 'onesample', 'You want to know whether the **average** of one group differs from a **known value** (for example 100% or a reference concentration). The one-sample t test gives the difference with a 95% confidence interval.', ['wilcoxon1', 'logonesample']);
    }
    const paired = a.design === 'paired';
    if (a.factors === 'two') {
      if (paired) {
        /* row 40: one factor separates groups of different individuals, the other is measured on every individual (a.within 'one'); measurements only */
        if (a.within === 'one' && !rank) {
          if (log) cautions.push('The mixed between-within ANOVA is run on the values as they are: Tally has no log version of it yet.');
          return out(40, 'mixedanova', 'One factor separates **groups of different individuals** (for example sex), and every individual was measured on **each occasion** (for example each day). The mixed between-within ANOVA tests, first, whether the groups change differently over the occasions (the **interaction**), then the groups and the occasions, with the Huynh-Feldt correction (Lecoutre’s version) always applied to the tests over the occasions; Greenhouse-Geisser is shown as a check. The groups are then compared at each occasion, corrected for the number of comparisons. An individual with a missing occasion is left out and counted.', [], { posthoc: 'groups' });
        }
        return no(20, 'Tally can analyse one factor that separates groups of different individuals together with one factor measured on every individual (for example sex, each larva weighed on several days), when the values are measurements. Two factors both measured repeatedly on the same individuals, more than one factor separating the groups (for example diet and sex, each larva weighed on several days), or scores and counts in such a design need a mixed model. Tally does not offer one; R (lme4) or jamovi do. In Tally, compare one factor at a time with filters, remembering that each extra comparison adds a chance of a false alarm.');
      }
      if (rank) return no(19, 'There is no standard rank test for two factors and their interaction. Tally does not offer one. If your values are measurements, answer "Measurements" to use two-way ANOVA.');
      return log ? out(18, 'logtwoway', 'Two factors were varied together (for example diet and sex), and the measurement changes by **percentages**. Two-way ANOVA on the logarithms tests each factor and whether the **fold change** caused by one depends on the other (the interaction).')
        : out(17, 'twoway', 'Two factors were varied together (for example diet and sex), with different individuals in every combination. **Two-way ANOVA** tests each factor and, first, whether the effect of one depends on the other (the **interaction**).');
    }
    if (paired) {
      if (k > 2) {
        if (rank) return out(16, 'friedman', 'The same individuals were measured under **three or more** conditions, and the values are scores or counts or you asked about a tendency. The Friedman test ranks each individual\'s values, then pairwise Wilcoxon tests with a correction show which conditions differ.');
        return log ? out(15, 'logrmanova', 'The same individuals were measured under **three or more** conditions, and the measurement changes by percentages. Repeated-measures ANOVA on the logarithms compares the conditions within each individual, as ratios.', [], { posthoc: 'pairs' })
          : out(14, 'rmanova', 'The same individuals were measured under **three or more** conditions. Repeated-measures ANOVA compares the conditions within each individual, with the Huynh-Feldt correction (Lecoutre’s version) always applied, which allows for the differences between conditions varying unevenly in spread; Greenhouse-Geisser is shown as a check.', [], { posthoc: 'pairs' });
      }
      if (rank) return out(7, 'wilcoxon', a.focus === 'ranks' && !scores ? 'The same individuals were measured twice and you asked about a **tendency** rather than averages. The Wilcoxon signed-rank test asks whether changes are mostly upward or mostly downward, taking their sizes into account, from the ranked sizes and directions of the changes.' : 'The same individuals were measured twice, and the values are **scores or counts**. The Wilcoxon signed-rank test uses the ranked sizes of each individual\'s change.', ['pairedt']);
      return log ? out(6, 'logpairedt', 'The same individuals were measured twice, and the measurement changes by **percentages**. The paired t test on the logarithms asks whether the typical **ratio** of after to before differs from 1.', ['pairedt', 'wilcoxon'])
        : out(5, 'pairedt', 'The same individuals were measured in both conditions, so each individual\'s own **change** is what matters. The paired t test asks whether the average change differs from zero, which removes the differences between individuals and is often much more sensitive, when individuals differ a lot from each other.', ['wilcoxon', 'logpairedt']);
    }
    if (k > 2) {
      const control = a.contrast === 'control', posthoc = control ? 'control' : 'pairs';
      if (rank) return out(10, 'kruskal', a.focus === 'ranks' && !scores ? 'You asked whether values in some groups **tend to be larger**. The Kruskal-Wallis test answers that from the order of the values, for three or more groups, followed by pairwise Mann-Whitney tests with a correction.' : 'Your values are **scores or counts**, so Tally compares their order rather than their averages: the Kruskal-Wallis test for three or more groups, then pairwise Mann-Whitney tests with a correction.', ['welchanova'], { posthoc });
      const after = control ? ' Each group is then compared with the **control** only, which needs fewer corrections than comparing every pair.' : ' The pairwise tests then show which groups differ, corrected for the number of comparisons.';
      return log ? out(control ? 12 : 9, 'logwelchanova', 'Your measurement grows or shrinks by **percentages**, so the groups are compared on a log scale, where such data are often close to bell-shaped. Welch\'s ANOVA on the logarithms asks whether any groups differ, and the results read as ratios.' + after, ['welchanova', 'kruskal'], { posthoc })
        : out(control ? 11 : 8, 'welchanova', 'You want to compare the **averages** of **three or more** groups of different individuals. Welch\'s ANOVA asks whether any of the averages differ without assuming equal spread.' + after, ['kruskal', 'logwelchanova', 'anova'], { posthoc });
    }
    if (rank) return out(3, 'mannwhitney', a.focus === 'ranks' && !scores ? 'You asked whether values in one group **tend to be larger** than in the other. The Mann-Whitney test answers that directly from the order of the values, without assuming any shape.' : 'Your values are **scores or counts**, where the steps between values may not be equal, so an average can mislead. The Mann-Whitney test uses only the order of the values.', ['welch', 'logwelch']);
    return log ? out(2, 'logwelch', 'Your measurement grows or shrinks by **percentages**, which makes values skewed, with a long tail of large ones. On a log scale such data are often close to bell-shaped, so Welch\'s t test on the logarithms is valid, and the answer reads as a **ratio**: how many times larger one group is than the other.', ['welch', 'mannwhitney'])
      : out(1, 'welch', 'You want to compare the **averages** of two groups of **different** individuals, on a scale where averages make sense. Welch\'s t test answers exactly that and gives the difference with a 95% confidence interval. Tally prefers it to Student\'s t test because it does not need the groups to be equally variable, and it loses almost nothing when they are.', ['mannwhitney', 'logwelch', 'student']);
  }
  /* The tree's answer, limited to what is built: an unbuilt test is named and refused, never run. */
  function recommendFor(a, x) {
    const d = decide(a, x);
    if (d.unsupported) return d;
    if (!BUILT.has(d.id)) return { row: d.row, id: null, planned: d.id, unsupported: `${NAMES[d.id] || d.id} is the right test for these answers, but that part of Tally is not built yet, so it gives no number rather than a wrong one. ${d.why.replace(/\*\*/g, '')}`, cautions: d.cautions };
    return Object.assign(d, { alternatives: d.alternatives.filter(t => BUILT.has(t)) });
  }
  /* ---- COPY END ---- */
  // B2 (chooser audit A, item 2): the caution doses_compared_as_groups; a refused route leaves it out (nothing is compared).
  const DOSE_TEXT = 'The amounts are compared as separate groups, not in their order: no trend test and no slope over the amounts is given. A steady rise or fall with the amount may be missed, and more {subjects} may be needed than a trend test would need. A result that is not significant does not mean the amount has no effect.';
  const DOSE_HEAD = DOSE_TEXT.slice(0, DOSE_TEXT.indexOf(':')), noDose = cs => cs.filter(c => !String(c).startsWith(DOSE_HEAD));

  /* ---- the tester's additions (11 November 2026) ---- */
  // Test names as Tally's lessons list them (tally/source/web/lessons.json, "tests", read 11 November 2026).
  const TEST_NAMES = {
    welch: "Welch's t test", student: "Student's t test", logwelch: "Welch's t test on log values", mannwhitney: 'Mann-Whitney U test',
    pairedt: 'Paired t test', logpairedt: 'Paired t test on log values', wilcoxon: 'Wilcoxon signed-rank test', welchanova: "Welch's one-way ANOVA",
    anova: 'One-way ANOVA', logwelchanova: "Welch's ANOVA on log values", kruskal: 'Kruskal-Wallis test', onesample: 'One-sample t test',
    logonesample: 'One-sample t test on log values', wilcoxon1: 'Wilcoxon signed-rank test against a value', fisher: "Fisher's exact test",
    chisq: 'Chi-square test of independence', mcnemar: "McNemar's exact test", cochranq: "Cochran's Q test", binomial: 'Exact binomial test',
    chisqgof: 'Chi-square goodness-of-fit test', rmanova: 'Repeated-measures ANOVA', logrmanova: 'Repeated-measures ANOVA on log values',
    friedman: 'Friedman test', twoway: 'Two-way ANOVA', logtwoway: 'Two-way ANOVA on log values', mixedanova: 'Mixed between-within ANOVA', kaplanmeier: 'Kaplan-Meier curves and the log-rank test',
    blandaltman: 'Bland-Altman limits of agreement', kappa: "Cohen's kappa", wkappa: 'Weighted kappa', fourpl: 'Four-parameter logistic curve',
    pearson: "Pearson's correlation", spearman: "Spearman's rank correlation",
    ancova: 'Analysis of covariance (ANCOVA): the end value allowing for the start value',
    additive: 'Additive model (a general linear model with no interaction)',
    splitsex: "Welch's t test; and the female-minus-male difference in each holder compared between the sides (Welch's t test)",
    xover: 'Crossover analysis with the period as a term (two-sample t test on the period differences, Hills and Armitage 1979)',
    logxover: 'Crossover analysis on log values, with the period as a term (two-sample t test on the period differences of the log values)',
    xoverrank: 'Crossover analysis on ranks, with the period as a term (Mann-Whitney test on the period differences, Koch 1972)',
    mainlandgart: 'Mainland-Gart test (Fisher\'s exact test on the subjects whose answer changed, by order)',
    cmh: 'Cochran-Mantel-Haenszel test (no continuity correction), with the Mantel-Haenszel common odds ratio',
    gcmh: 'Generalised Cochran-Mantel-Haenszel test for general association',
    vanelteren: "van Elteren's stratified rank test",
    vanelteren3: 'Stratified rank test for three or more sides (CMH mean scores, modified ridit scores)',
    stratlogrank: 'Stratified log-rank test',
    nbreg: 'Negative binomial regression with the exposure as an offset (likelihood-ratio test, rate ratio)',
    crossover3: 'Linear model with the individual, the period and the condition (F test for the condition)',
    // engine wiring 2 (19 November 2026): computed by the statistics engine only (results.js), never by analyse.js
    vialfrailty: 'Cox model with a shared frailty for each holder (hazard ratio)',
    crossovertime: 'Cox model stratified by each one, with the condition and the period (hazard ratio of each condition against the first)',
    coxinteraction: 'Cox model with the line, what is given and their interaction (ratio of hazard ratios)',
    icluster: 'Proportional-hazards model for deaths seen only at checks, with the holder as the cluster (ratio of hazard ratios)',
    clusteredcat: 'Multinomial model with a robust variance by holder (relative risk ratios)',
    catslope: 'Multinomial model with the time and its interaction with the sides, a robust variance by subject or holder (ratio of relative risk ratios per unit of time)',
    ordinal2: 'Proportional-odds model with both questions and their interaction (cumulative odds ratios)',
    nbtwoway: 'Negative binomial model with both questions and their interaction (rate ratios)',
    nbthreeway: 'Negative binomial model with all three questions and every interaction (rate ratios)', ordinal3: 'Proportional-odds model with all three questions and every interaction (cumulative odds ratios)',
    logit3: 'Logistic model with all three questions and every interaction (odds ratios)', logit2: 'Logistic model with both questions and their interaction (odds ratios)',
    cox3: 'Cox model with all three questions and every interaction (hazard ratios)',
  };
  // Ids that only the statistics engine computes: analyse.js refuses them and power.js gives no figure for them.
  const ENGINE_ONLY = ['vialfrailty', 'coxinteraction', 'icluster', 'clusteredcat', 'ordinal2', 'nbtwoway', 'crossovertime', 'catslope', 'mixedanova', 'fourpl'];
  /* Job dose-route (3 December 2026): the amounts typed on o_amounts ("Which amounts?") as numbers, each once, lowest
     first; null when the text is not a plain list of numbers at or above zero in one unit ("low, medium, high", a
     range, two units, a thousands comma), so anything unclear stays a comparison of groups. The list is split at
     commas, semicolons, new lines and "and" (or at spaces when every word is a number); a unit may follow a number.
     needUnit: the numbers count only with a unit (asked where the screen says "version", where bare numbers may be
     names). A temperature (a degree sign) is never an amount: it has no true zero, which the curve needs. */
  function amountLevels(text, needUnit) {
    if (typeof text !== 'string') return null;
    /* l4m: a decimal comma ("0,5") or commas mixed with semicolons cannot be told from a list: not read as amounts (not asked) */
    if (/,\d/.test(text) || (text.includes(',') && text.includes(';'))) return null;
    let parts = text.replace(/ /g, ' ').split(/[;,\n]|\band\b/i).map(s => s.trim()).filter(Boolean);
    const NUM = /^(\d+\.?\d*|\.\d+)(e[-+]?\d+)?/i, WHOLE = /^(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i;
    if (parts.length === 1 && parts[0].split(/\s+/).every(t => WHOLE.test(t))) parts = parts[0].split(/\s+/);
    const out = new Set(), units = new Set();
    for (const p of parts) {
      const m = NUM.exec(p);
      if (!m || /^0\d/.test(p)) return null;
      const v = Number(m[0]), unit = p.slice(m[0].length).trim().replace(/\s+/g, ' ');
      if (!Number.isFinite(v)) return null;
      if (unit) { if (!/^[\p{L}%][^\s]*( [\p{L}%/][^\s]*)*$/u.test(unit)) return null; units.add(unit); }
      out.add(v);
    }
    return out.size && units.size <= 1 && (!needUnit || units.size === 1) ? [...out].sort((p, q) => p - q) : null;
  }
  // Job J (11 November 2026): the crossover with the period as a term replaces the paired row that ignores the order
  // (audit item 12; both reviewers, pipeline/tally-v1/QUESTIONS.md).
  const XOVER = { pairedt: 'xover', logpairedt: 'logxover', wilcoxon: 'xoverrank', mcnemar: 'mainlandgart' };
  // B3: each one set against itself: in turn in a drawn order ('both'), before and after ('before'), matched pairs ('matched')
  const SET_AGAINST = ['both', 'before', 'matched'];
  const MATCHED_WHY = {
    pairedt: 'Each pair was matched before anything was given, one of each pair under each condition, so the difference within each pair is what matters. The paired t test asks whether the average difference differs from zero, which removes the differences between pairs.',
    logpairedt: 'Each pair was matched before anything was given, one of each pair under each condition, and the measurement changes by **percentages**. The paired t test on the logarithms asks whether the typical **ratio** within a pair differs from 1.',
    wilcoxon: 'Each pair was matched before anything was given, one of each pair under each condition, and the values are scores or counts (or the question is about a tendency). The Wilcoxon signed-rank test uses the ranked sizes and directions of the differences within pairs.',
    mcnemar: 'Each pair was matched before anything was given, one of each pair under each condition, and each was scored yes or no. Only the pairs whose two answers differ carry information, and McNemar\'s exact test asks whether those go one way more than the other.',
    rmanova: 'Each set of 3 was matched before anything was given, one of each set under each condition. Repeated-measures ANOVA compares the conditions within each set, with the Huynh-Feldt correction (Lecoutre’s version) always applied; Greenhouse-Geisser is shown as a check.',
    logrmanova: 'Each set of 3 was matched before anything was given, one of each set under each condition, and the measurement changes by percentages. Repeated-measures ANOVA on the logarithms compares the conditions within each set, as ratios.',
    friedman: 'Each set of 3 was matched before anything was given, one of each set under each condition, and the values are scores or counts. The Friedman test ranks the values within each set and asks whether some conditions rank higher across sets.',
    cochranq: 'Each set of 3 was matched before anything was given, one of each set under each condition, and each was scored yes or no. Cochran\'s Q test asks whether the share with a yes differs between the conditions, within sets.' };
  const andList = a => a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1];
  const KIND = { number: 'continuous', count: 'counts', score: 'ordinal', yesno: 'binary', category: 'categories' };
  const REPEATED = ['startend', 'daily', 'weekly', 'logged', 'set'];
  const plain = s => String(s || '').replace(/\*\*/g, '');

  // facts: what the tester's answers say (engine.js, outsideFacts()). Returns Tally's choice for the outside check:
  // { label, row, coverage, id, name, why, cautions, assumed, unsupported, a, x, k, factors, summary, start,
  //   blocks: [{ col, label }] (the terms of the additive model, C32), sexWithin (C32 inside C38: both sexes share a holder) }.
  // New facts for C32: sexQ 'allow' or 'ns' with both sexes in the study; sexApart (the pack keeps the sexes in
  // separate holders); blocks: [{ col, label }], what else the answers say varies with every side in each level
  // (deliveries, repeats, start days, places, people measuring, measuring days and places, litters); blocksCant:
  // [labels], recorded but tied to one side, so they cannot be allowed for.
  function chooseInner(f) {
    const W = f.words || {}, w = s => String(s).replace(/\{(\w+)\}/g, (m, k) => W[k] || k);
    const assumed = [], cautions = [], coverage = [];
    let follow = null;
    let logScale = false, slope = false, reps = null, period = false;
    const res = extra => Object.assign({ follow, label: 'none', row: null, coverage, id: null, name: '', why: '', cautions, assumed, unsupported: '', k: 0, factors: 'one', summary: null, start: false, blocks: [], sexWithin: false, planned2: false, log: logScale, slope, reps, period }, extra, extra && extra.unsupported ? { cautions: noDose(cautions) } : {});
    // plan-novice L4j (10 Dec 2026): Not sure on how often and for how long they are checked settles the part (unsure_ok). How often is taken
    // as every 2 or 3 days, the coarsest, so the ties it causes are allowed for; no stop time is assumed (nobody is counted as alive at an end not named).
    if (f.differs === 'yes' && f.kind === 'time' && f.checks === 'nd' && Array.isArray(f.unsureOk) && f.unsureOk.includes('o_when_event')) { f = Object.assign({}, f, { checks: 'days23' }); assumed.push('How often they are checked: not decided; taken as every 2 or 3 days, the coarsest, so the times counted as tied are allowed for.'); }
    if (f.differs === 'yes' && f.kind === 'time' && f.endLen === 'nd' && Array.isArray(f.unsureOk) && f.unsureOk.includes('o_length_event')) assumed.push('How long checking goes on: not decided; no stop time is assumed, so those still being checked when checking stops are counted as alive then. Name it before the data come in.');
    if (f.differs !== 'yes') return res({ unsupported: f.differs === 'nd' ? 'Whether anything is given or changed on purpose is not decided yet. Tally would ask one more question here.' : w('Nothing is given or changed on purpose, so there is no comparison between groups. Tally would ask one more question here (describe how the value varies, compare it with a known value, or relate two measures); the tester\'s questions do not reach a test.') });
    if (f.kind !== 'time' && !KIND[f.kind]) return res({ unsupported: 'Tally would ask one more question here: what kind of value the main result is.' });
    // job W, finding 7 (two statisticians agreed, 12 November 2026): "Not sure" on a finished study, or "Not decided
    // yet" on a plan, about whether every side was in each level: the usual test, the assumption stated, and a caution
    (f.unsure || []).forEach(u => {
      const l = String(u.label || 'it');
      if (u.how === 'plan') { assumed.push(`How ${l} will be shared out: not decided; Tally plans as if every side will be in each level of ${l}.`); cautions.push(`Plan to put every side in each level of ${l}; the analysis can then allow for ${l}. If one side ends up with ${l} of its own, no fair test is possible.`); }
      else { assumed.push(`Whether every side was in each level of ${l}: not sure; taken as yes.`); cautions.push(`Taken as: every side was in each level of ${l}. If each level of ${l} held one side only, ${l} and what was given cannot be told apart and this comparison is not fair. Check the records and answer again if you can.`); }
    });
    // job W, finding 3 (agreed): sex and a second thing both asked about is three things varied: no test
    // wiring 4b (threefactor.mjs; QUESTIONS.md, 19 November 2026): for counts, scores, times, and a yes or no read on
    // each one, with the second thing in every combination and no shared {holders}, the refusal waits until the checks
    // below have run (threeWait), and the engine's three-factor model is taken at the two-question route
    const threeOk = !SET_AGAINST.includes(f.cross) && !(f.holders && f.holders.shared) && !(f.rowUnit && f.rowUnit.mixedSex) && (['count', 'score', 'time'].includes(f.kind) || (f.kind === 'yesno' && !f.rowUnit));
    let threeWait = null;
    const THREE_SEX = 'Three things are varied at once: what is given, sex and the second thing. Tally cannot test all three together, so it describes the readings by group without a test. A statistician can analyse this design (a three-way analysis).';
    if (!SET_AGAINST.includes(f.cross) && f.sexQ === 'yes' && f.second === 'yes') {
      if (!threeOk || (f.secondInfo && f.secondInfo.crossed === 'no')) return res({ factors: 'three', unsupported: THREE_SEX });
      threeWait = { factors: 'three', unsupported: THREE_SEX };
    }
    // job W, finding 2 (agreed): asked about sex, with both sexes inside every shared holder, is a split-plot design
    // (what is given between holders, sex within them). One value per holder answers it for a number with two sides:
    // the main result on the holder values (each sex weighted equally), the interaction by the female-minus-male
    // difference in each holder compared between the sides (Matthews and others 1990; Mead, Gilmour and Mead 2012).
    // Otherwise sex is taken into account and the sex question is said to be unanswered.
    let splitSex = false;
    if (f.sexQ === 'yes' && !SET_AGAINST.includes(f.cross) && f.holders && f.holders.shared && f.holders.perSide >= 2 && !f.sexApart && (f.holders.per || 0) > 1 && f.kind !== 'time' && f.kind !== 'category') {
      const k0 = f.amounts === 'amounts' || f.amounts === 'others' ? 3 : 2;
      // not with job J's log scale or technical repeats: the split-plot here is on the plain values, one reading each
      splitSex = f.kind === 'number' && k0 === 2 && !(f.blocks || []).length && !REPEATED.includes(f.when) && f.scale !== 'log' && !(f.reps && f.reps.n > 1);
      if (!splitSex) cautions.push(w('Whether it acts differently in females and males is not tested: each {holder} holds both sexes, so sex varies inside the {holders} while what is given varies between them (a split-plot design). Tally answers that only for a number with two sides, nothing else allowed for, no readings over time, no log scale and one reading each, by comparing the female-minus-male difference in each {holder} between the sides. Sex is taken into account instead.'));
      f = Object.assign({}, f, { sexQ: 'allow' });
    }
    let cross = SET_AGAINST.includes(f.cross);
    // B3 (19 November 2026; chooser audit B, item 3; QUESTIONS.md "B3"): a plain before and after study ('before': the
    // same ones measured before and after, one fixed order) and matched pairs ('matched': two matched ones, one under
    // each condition) are set against themselves as a crossover is, but have no second order, so no period term, no
    // order and no carry-over: the paired tests of decide() (paired t, Wilcoxon signed-rank, McNemar; with three or
    // more conditions repeated-measures ANOVA, Friedman, Cochran's Q). The crossover analyses refuse one order only.
    const fixed = f.cross === 'before' || f.cross === 'matched';
    // job L, audit item 14 (two independent subagents, pipeline/tally-v1/QUESTIONS.md): the amount differs between
    // subjects. The randomised comparison is unchanged in every case: it estimates the effect of being given it, which
    // the random allocation protects (ICH E9(R1) 2019, the treatment-policy estimand). No dose is made up and no link
    // between the amount and the result is tested.
    const AMT = { self: w('The amount of what is given differs because the {subjects} take what they take. The result is the effect of being given it, averaged over the amounts actually taken, not the effect of a set amount: uneven intake usually makes it smaller than the effect of the full amount. {subjects} that take more may differ in other ways (appetite, health, how active they are), so a link between the amount taken and the result could come from the {subjects} themselves; no such link is tested, and any look at it is exploratory and assumes a straight line (Coronary Drug Project Research Group 1980, N Engl J Med 303:1038; Hernán and Robins 2017, N Engl J Med 377:1391).'),
      judge: w('The amount of what is given is decided for each one as the study goes. The result is the effect of being given it as it was given, averaged over the amounts used, not the effect of a set amount. The amount follows how each one was doing (how ill, how large, how it responded), so a link between the amount and the result is mixed up with that choice (confounding by indication); no such link is tested, and any look at it is exploratory and assumes a straight line.'),
      nd: w('Who decides how much each one gets is not decided. The comparison of the sides is the same whoever decides; if the {subjects} take what they take, or the amount is decided for each one as the study goes, the result is the effect of being given it, averaged over the amounts actually used.') };
    if (f.amountWho && AMT[f.amountWho] && f.differs === 'yes') cautions.push(AMT[f.amountWho]);
    if (f.amountWho === 'rule') assumed.push('The amount differs only by a rule (such as body weight): the same dose by that rule for every one given it, so it counts as one amount.');
    if (f.amountWho === 'purpose') assumed.push('Different amounts given on purpose: a comparison of amounts, as for "different amounts" (3 sides: none, a lower and a higher amount).');
    if (f.cross === 'nd') assumed.push('Whether each one could have both, one after the other: not sure; taken as no (different ones on each side).');
    let k = 2;
    // job L (12 November 2026; two independent subagents, pipeline/tally-v1/QUESTIONS.md): the second thing varied on
    // purpose, named, with its levels and whether every combination is used. Not every combination: one comparison
    // across the combinations that exist (3 taken: none, what is given, and what is given with the second thing).
    const sec = f.second === 'yes' && !cross ? Object.assign({ levels: 0, crossed: 'nd', name: '' }, f.secondInfo || {}) : null;
    const secOneWay = !!sec && sec.crossed === 'no';
    if (!cross) {
      if (secOneWay) { k = 3; assumed.push(`Which combinations of what is given and ${sec.name || 'the second thing'} are used: only some; 3 taken (neither, what is given alone, and both).`); }
      else if (f.amounts === 'amounts' || f.amounts === 'others') { k = 3; assumed.push(f.amounts === 'amounts' ? 'How many amounts: not asked; 3 sides used (none, a lower and a higher amount).' : 'How many other things: not asked; 3 sides used.'); }
      else if (f.amounts !== 'one') assumed.push('Whether there are other amounts or other things: not decided; 2 sides used.');
    }
    // Gap 8 (job N): three or more conditions given in turn, each one having all of them one after the other.
    const inTurn = cross && !fixed && (f.amounts === 'amounts' || f.amounts === 'others');
    if (fixed && (f.amounts === 'amounts' || f.amounts === 'others')) { k = 3; assumed.push((f.amounts === 'amounts' ? 'How many amounts' : 'How many other things') + (f.cross === 'before' ? ': not asked; 3 used, each one measured at each of 3 fixed times in the same order (before, and two later).' : ': not asked; 3 used, in matched sets of 3, one of each set under each condition.')); }
    // B3, plan check (one independent subagent): a time or a category under a fixed design is refused before any route
    // of the crossover can take it (crossovertime and the clustered multinomial carry a period term, which one order
    // cannot estimate). Candidates, not built here: a log-rank test stratified by pair; gcmh with each pair a stratum.
    if (fixed && f.kind === 'time') return res({ k, factors: 'one', unsupported: w(f.cross === 'before'
      ? (k > 2 ? 'A time until something happens, measured twice on the same {subject}, or more often (at each of 3 fixed times)' : 'A time until something happens, measured twice on the same {subject} (before and after)') + ', is not analysed yet: the times are not from different {subjects}, and an event that happens once, such as death, cannot be timed twice. No result is given.'
      : (k > 2 ? 'A time until something happens, measured twice on the same matched set, or more often (one of each set of 3 under each condition)' : 'A time until something happens, measured twice on the same matched pair (one of each pair under each condition)') + ', is not analysed yet: a test that keeps each ' + (k > 2 ? 'set' : 'pair') + ' together (a log-rank test stratified by ' + (k > 2 ? 'set' : 'pair') + ') is not built in this tester. No result is given.') });
    if (fixed && f.kind === 'category') return res({ k, factors: 'one', unsupported: w(f.cross === 'before'
      ? (k > 2 ? 'A category under two conditions in turn is not built, nor under 3 fixed times on the same {subject}' : 'A category under two conditions in turn, before and after on the same {subject}') + ': no method in this tester, so no result is given.'
      : 'A category under two conditions in turn is not built, and a category compared within matched ' + (k > 2 ? 'sets of 3' : 'pairs') + ' needs the same method: no result is given.') });
    if (inTurn) { k = 3; assumed.push((f.amounts === 'amounts' ? 'How many amounts' : 'How many other things') + ': not asked; 3 conditions in turn used. The order: not asked; taken as drawn by lot for each one from the six orders of a Williams square, so every condition comes equally often in each period and after each other condition.'); }
    // B2 (19 November 2026; chooser audit A, item 2; QUESTIONS.md "B2"): caution doses_compared_as_groups, pushed here,
    // where k is final, so every later route carries it (res() leaves it out of a refused route). Three or more amounts
    // are compared as unordered groups: the engine has no trend test for a few ordered amounts (doseresponse needs 5 or
    // more doses given as numbers, which the tester does not ask), so the order is never dropped silently. Not when the
    // 3 groups are combinations with a second thing (secOneWay), which are not amounts.
    if (k > 2 && f.amounts === 'amounts' && !secOneWay) cautions.push(w(DOSE_TEXT));
    if (f.second === 'nd') assumed.push('Whether anything else differs on purpose: not decided; taken as nothing else, so only what is given is compared. Adding a second thing later changes the test and the sample size.');
    if (f.when === 'nd') assumed.push('When it is measured: not decided; taken as once, at the end.');
    // the strain or line asked about (q_line "yes"), or sex, or the second thing (crossed): the second factor
    const lineQ = !cross && f.lines && f.lines.count >= 2 ? f.lines.q : null;
    const wants = [f.sexQ === 'yes' ? 'sex' : null, sec && !secOneWay ? 'second' : null, lineQ === 'yes' ? 'strain' : null].filter(Boolean);
    if (wants.length > 1 && !threeWait) {
      const three = { unsupported: `More than one further thing is to be compared besides what is given (${andList(wants.map(x => x === 'second' ? (sec.name || 'the second thing') : x === 'strain' ? 'the ' + (W.line_one || 'strain') : 'sex'))}): three things varied together are not in the copy of the test choice. Tally would ask which one the question is about.` };
      if (!threeOk || wants.length > 2) return res(three);
      threeWait = three;
    }
    if (threeWait && wants.length !== 2) return res(threeWait);
    // the third question (wiring 4b): f2 is never the strain, so fly row 11 stays a two-question route
    const f3 = threeWait ? (wants.includes('sex') && wants.includes('second') ? 'sex' : 'strain') : null;
    const f2 = threeWait ? wants.find(x => x !== f3) : wants[0] || null;
    const factors = !cross && f2 ? 'two' : 'one';
    const f2levels = f2 === 'strain' ? Math.min(6, f.lines.count) : f2 === 'second' ? (sec.levels >= 2 ? Math.min(6, Math.round(sec.levels)) : 2) : 2;
    if (f2 === 'second') {
      if (!(sec.levels >= 2)) assumed.push(`How many versions of ${sec.name || 'the second thing'}: not ${sec.levels === 0 ? 'given' : 'decided'}; 2 used.`);
      else if (sec.levels > 6) assumed.push(`How many versions of ${sec.name || 'the second thing'}: ${sec.levels}; the tester simulates data for 6.`);
      if (sec.crossed !== 'yes') assumed.push(`Whether every combination of what is given and ${sec.name || 'the second thing'} is used: not decided; taken as yes. If only some are used, the analysis is one comparison across the combinations that exist.`);
    }
    // fly row 9 (science review round 2, faults task 3): a line made by a cross counts only if it differs from each
    // control; the per-control test is not run, so the card says so beside the two-way ANOVA
    const f2word = f2 === 'sex' ? 'sex' : f2 === 'strain' ? 'the ' + (W.line_one || 'strain') : (sec && sec.name) || 'the other thing that differs';
    if (cross && (f.sexQ === 'yes' || f.second === 'yes')) cautions.push('Each one is set against itself, so the second thing (' + (f.sexQ === 'yes' ? 'sex' : 'the other thing that differs') + ') is not tested: ' + (fixed ? 'comparing the changes (or the differences within pairs) between the levels of it is not built in this tester.' : 'a crossover with two things needs a mixed model (row 20), which Tally does not offer.'));
    const shares = f.kind === 'yesno' && !!(f.holders && f.holders.shared);
    if (!cross && factors === 'two' && (f.kind === 'yesno' || f.kind === 'category') && !shares) cautions.push('The second thing (' + f2word + ') is not tested: for a yes or no or a category, Tally compares the sides only (a model for two things with this kind of value, logistic regression, is not offered).');
    // C32: what is to be allowed for without being tested. Sex when both sexes are in the study and its own question
    // is not asked ("take sex into account", or not sure: Karp and Reavey 2019 make that the default), and the blocks.
    let wantSex = f.sexQ === 'allow' || f.sexQ === 'ns';
    if (wantSex && f.rowUnit && !cross && f.rowUnit.mixedSex) { wantSex = false; cautions.push(w(`Sex is not allowed for: each reading is for a whole ${f.rowUnit.one} that holds both sexes, so it cannot be split by sex. With the same mix of females and males in every ${f.rowUnit.one}, the difference between the sexes cancels; with different mixes it can pass for an effect of what was given.`)); }
    // job L: the strains or lines allowed for (q_line "take into account" or "not sure"), with as many levels as
    // ticked; covariates recorded as a number for each one (a linear term), each counted as one term
    const lineBlock = (lineQ === 'allow' || lineQ === 'ns') ? [{ col: 'strain', label: 'the ' + (W.line_one || 'strain'), levels: f.lines.count, line: true }] : [];
    if (lineQ === 'ns') assumed.push(`Whether to ask if what is given acts differently in each ${W.line_one || 'strain'}: not sure; ${W.line_one || 'strain'} is taken into account without being tested (the same default as for sex).`);
    if (lineQ && lineQ !== 'yes') assumed.push(`How many ${W.subjects || 'subjects'} of each ${W.line_one || 'strain'}: not asked; equal shares on every side.`);
    const asked = (wantSex ? [{ col: 'sex', label: 'sex', sex: true }] : []).concat(lineBlock, (f.blocks || []).map(b => Object.assign({ col: String(b.col), label: String(b.label || b.col) }, b.levels >= 2 ? { levels: Math.round(b.levels) } : {})), (f.covariates || []).map(c => ({ col: String(c.col), label: String(c.label || c.col), covariate: true })));
    (f.covariatesNot || []).forEach(c => cautions.push(String(c)));
    const askedList = andList(asked.map(b => b.label));
    if (f.sexQ === 'ns' && !cross) assumed.push('Whether to ask about females and males: not sure; both sexes are in the study, so sex is taken into account without being tested (the default of Karp and Reavey 2019).');
    const kind = f.kind === 'time' ? 'continuous' : KIND[f.kind];
    // Gap 1, logs (job J, 11 November 2026): the scale from two questions about the kind of measure (q_zero, q_zero_what;
    // Statistics policy 9.2, register F52). Logs only for a number that is always above zero and is none of a share of
    // a whole, a reading already on a log scale, a temperature in degrees C or a score. Never from the unit alone.
    logScale = kind === 'continuous' && f.kind === 'number' && f.scale === 'log';
    if (kind === 'continuous' && f.kind !== 'time') {
      if (f.scale == null) assumed.push('Whether the value can be zero or below zero: not asked; compared as it is (no log scale).');
      else if (f.scale === 'ns') assumed.push(w('Whether {measure} can be zero or below zero: not sure; compared as it is (no log scale), the safer choice when a zero may turn up (Statistics policy 9.2).'));
      assumed.push('Whether averages or a tendency to be larger matter: not asked; averages.');
    }
    // Gap 9 (job N): counts over unequal time, area or volume (exposure 'varies'; not asked by the tester's questions).
    const exposure = kind === 'counts' && f.exposure === 'varies';
    if (kind === 'counts' && !exposure && f.exposure !== 'same') {
      if (f.exposure === 'ns') { assumed.push('Whether every count covers the same time or area: not sure; taken as yes (equal exposure), the plain comparison of counts.'); assumed.push("Record the time or amount of material behind each count; if they differ, answer 'No, it differs from one to the next' and the counts are compared as rates."); }
      else assumed.push('Whether every count covers the same time or area: not asked; taken as yes.');
    }
    // Fly row 11 (decided by agents 19 November 2026): a named line against its control, with something given, asks
    // whether the line reacts differently. For a number that is the two-way interaction below; for a time until an
    // event it needs a Cox model with a line-by-treatment interaction (survival block C, approved by Daniel on
    // 19 November 2026), available as the engine result `coxinteraction` (tally/engine/results/index.mjs, statistics manager, 19 November 2026; input time, event, treatment, within, cluster for vials). The tester page does not call the engine's results yet (faults task 6), so it names the test and gives no result.
    if (f2 === 'strain' && f.lines && f.lines.named && f.lines.each && f.kind !== 'time') cautions.push(`The line counts as different only if it differs from each of its ${f.lines.count - 1} controls, the same way. That test, one control at a time, is not run here: the two-way ANOVA compares the line with all its controls together, so a difference from one control alone can pass for a difference from them all.`);
    // Fly row 11 run by the engine (engine wiring 2, 19 November 2026): checked once a day or less with shared vials, the
    // death is known only to the interval between checks and the vial is the cluster: icluster (stage-6-icluster.md);
    // otherwise coxinteraction, with the vial as the cluster when vials are shared. Both take two levels of each: the
    // line and one control line, without and with what is given. A crossover keeps its stated refusal.
    // the caution when a time's interaction question falls back to taking the factor into account (fly row 11 and F8 below)
    const fewVials = w('there are fewer than 5 {holders} on each side, too few for the {holder} to be the unit of this comparison');
    const notTested = (c, col, why) => {
      const kept = !!c.id && (c.blocks || []).some(b => b.col === col);
      c.cautions.unshift(`Whether what is given acts differently by ${f2word} is not tested, for a time until an event: ${why}. ` + (kept ? `${cap(f2word)} is taken into account instead.` : c.id ? `${cap(f2word)} is not taken into account either.` : 'No result is given.'));
      return c;
    };
    if (f.kind === 'time' && f2 === 'strain' && f.lines && f.lines.named) {
      const sharedV = !!(f.holders && f.holders.shared), dailyC = ['daily', 'days23'].includes(f.checks), lineId = sharedV && dailyC ? 'icluster' : 'coxinteraction';
      if (cross) return res({ k, factors, plannedTest: lineId, unsupported: 'Whether the line reacts differently to what is given, for a time until an event, needs a Cox model with an interaction between the line and what is given (survival block C, approved 19 November 2026): ' + lineId + ' in Tally\'s statistics engine. It assumes each one has one thing only, so it is not run for one after the other, and no result is given here.' });
      // a line with two or more controls (the each-control rule) or three or more sides: the engine's test takes two levels
      // of each, and running it for the line against each control in turn (all must differ, the same way) is not built
      // engine wiring 3: a line with two or more controls is run against each control in turn (the engine's two-level test
      // on the line and that control only), each at 5% with no adjustment (intersection-union); three or more sides keep the refusal
      const nL = Math.min(6, f.lines.count || 2), nC = nL - 1;
      if (k !== 2 || (f.lines.count || 2) > 6) return res({ k, factors, plannedTest: lineId, unsupported: `Whether the line reacts differently to what is given, for a time until an event: ${lineId} in Tally's statistics engine compares the line with one control line, without and with one thing given. ${k !== 2 ? `Here ${k} sides are compared` : `Here the line has ${(f.lines.count || 2) - 1} controls, more than the 5 the tester runs`}; it is not run for this, so no result is given here.` });
      // the line and its controls by name, when the answers give them: the control is the reference level (item 5)
      const nm = Array.isArray(f.lines.names) ? f.lines.names.map(x => String(x || '').trim()) : [];
      const f2names = nm.length === nL && nm.every(Boolean) && new Set(nm).size === nL ? nm.slice(1).concat(nm[0]) : Array.from({ length: nL }, (_, i) => 'strain ' + (i + 1));
      const eachNote = nC > 1 ? w(` The line counts as different only if it differs from each of its ${nC} controls, the same way: the test is run for the line against each control in turn (the line and that control only), each at the 5% level with no adjustment, and the largest P is reported (the intersection-union rule, Berger 1982; catalogue row 9, "each of").`) : '';
      const eachName = nC > 1 ? `, against each of ${nC} controls in turn (every one must differ, the same way)` : '';
      if (lineId === 'icluster' && asked.length) return res({ k, factors, unsupported: w(`Whether the line reacts differently, for deaths seen only at checks once a day or less in shared {holders}: Tally's comparison for this cannot also take ${askedList} into account. Take ${askedList} out of the question, or check the {holders} more often than once a day.`) });
      // science review (wiring 2): icluster needs 5 vials or more and every line-and-side cell in 2 vials or more, so 4 vials
      // on each side at the least (2 for each line); fewer is refused here, in plain words, before the engine refuses it
      if (lineId === 'icluster' && !(f.holders.perSide >= 2 * nL)) return res({ k, factors, unsupported: w(`With fewer than ${2 * nL} {holders} on each side, the {holders} cannot hold the line and ${nC > 1 ? 'each of its controls' : 'its control'} twice over on each side, so the deaths seen at the checks cannot be compared between the lines. Tally needs at least ${2 * nL} {holders} on each side for this.`) });
      if (sharedV && !(f.holders.perSide >= 2)) return res({ k, factors, unsupported: w('With fewer than 2 {holders} on each side, a difference between {holders} and a difference from what was given look the same, so no test can separate them.') });
      // the clustered Cox gives no P or interval under 5 clusters, and 3 or 4 vials a side give too many false alarms at
      // G = 3 (cluster-audit-r.json): shared holders need 5 a side, as F8 below; fewer falls back the way F8 does (the line
      // asked to be taken into account; with shared holders that is today the stated refusal), with a caution
      if (lineId === 'coxinteraction' && sharedV && !(f.holders.perSide >= 5)) {
        const c = chooseInner(Object.assign({}, f, { lines: Object.assign({}, f.lines, { q: 'allow' }) }));
        return notTested(c, 'strain', fewVials);
      }
      if (asked.some(b => b.covariate)) return res({ k, factors, unsupported: w(`Whether the line reacts differently, for a time until an event: Tally's comparison for this cannot also allow for a measured value (${andList(asked.filter(b => b.covariate).map(b => b.label))}). Take the measured value out of the question to get a result.`) });
      const shareNote = sharedV ? w(' The {holder} is the unit for the test: the {subjects} in one {holder} share what was given, so their times are not counted as independent.') : '';
      if (lineId === 'icluster') return res({ label: 'fly row 11 (checks once a day or less, shared holders)', coverage: coverage.concat('C38'), id: 'icluster', name: TEST_NAMES.icluster + eachName, k, factors: 'two', cluster: true, checks: f.checks, f2: 'strain', f2levels: nL, f2name: f2word, f2names, controls: nC,
        why: w('Each death is known only to lie between the last check alive and the check it was found dead, and the {subjects} share {holders}. A proportional-hazards model on those intervals, with the {holder} as the cluster (robust variance, t on the number of {holders} less the coefficients), tests whether the hazard ratio for what is given differs between the line and its control: the ratio of hazard ratios with a 95% interval. A Weibull model with the same cluster is the sensitivity analysis fixed in advance.') + eachNote + shareNote,
        a: { question: 'compare', design: 'independent', factors: 'two', kind: 'time' }, x: { k } });
      return res({ label: 'fly row 11' + (sharedV ? ' (shared holders)' : ''), coverage: sharedV ? coverage.concat('C38') : coverage, id: 'coxinteraction', name: TEST_NAMES.coxinteraction + (asked.length ? `, stratified by ${askedList}` : '') + eachName, k, factors: 'two', cluster: sharedV, f2: 'strain', f2levels: nL, f2name: f2word, f2names, controls: nC, blocks: asked.filter(b => !b.covariate),
        why: w('A Cox model with the line, what is given and their interaction (Efron ties) tests whether the hazard ratio for what is given differs between the line and its control: the ratio of hazard ratios with a 95% interval, and the hazard ratio for what is given within each line.') + (sharedV ? w(' The {holder} is the cluster: robust variance by {holder}.') : '') + eachNote + shareNote,
        a: { question: 'compare', design: 'independent', factors: 'two', kind: 'time' }, x: { k } });
    }
    // Chooser audits A F8 and B1 (19 November 2026): a time with sex, the second thing or the line asked about (other
    // than fly row 11 above) went to the log-rank on the sides only, and the factor asked about vanished with no word.
    // Two sides and two levels of it: the engine's coxinteraction (what is given by a two-level factor, the ratio of
    // hazard ratios and each simple effect), as fly row 11, with the holder as the cluster when holders are shared.
    // Otherwise (three sides, more levels, checks once a day or less in shared holders, a measured value): the same
    // answers with the factor taken into account instead (a stratified log-rank, or that route's own refusal), and a
    // caution that says its question is not tested. Never the sides alone with the factor dropped.
    if (f.kind === 'time' && !cross && f2 && !threeWait) {
      const sharedT = !!(f.holders && f.holders.shared), dailyT = ['daily', 'days23'].includes(f.checks);
      // review round 1: the engine's clustered Cox gives no interval or P below 5 clusters (fewer_than_5_clusters); 3 vials
      // a side (6 clusters, 3.9 df) passes the engine's 3-df rule, but 3 or 4 a side give too many false alarms at G = 3
      // (cluster-audit-r.json), so 5 a side is a deliberate conservative choice for shared holders; a pooled reading of both
      // sexes has no sex of its own; a measured value is not a term of this model
      const pooledSex = f2 === 'sex' && !!(f.rowUnit && f.rowUnit.mixedSex), covT = !!f.covariate || asked.some(b => b.covariate);
      const reason = k !== 2 ? `${k} sides are compared` : f2levels !== 2 ? `${f2word} has ${f2levels} levels` : covT ? 'a measured value is also to be allowed for'
        : pooledSex ? w('each reading is for a pool that holds both sexes') : sharedT && dailyT ? w('the {subjects} share {holders} and are checked once a day or less')
        : sharedT && !(f.holders.perSide >= 5) ? fewVials : null;
      if (!reason) {
        const bl = asked.filter(b => !b.covariate);
        return res({ label: 'F8, by the engine' + (sharedT ? ' (shared holders)' : ''), coverage: sharedT ? coverage.concat('C38') : coverage, id: 'coxinteraction', name: `Cox model with what is given, ${f2word} and their interaction (ratio of hazard ratios)` + (bl.length ? `, stratified by ${andList(bl.map(b => b.label))}` : ''),
          k, factors: 'two', cluster: sharedT, f2, f2levels, f2name: f2word, blocks: bl,
          why: `A Cox model with what is given, ${f2word} and their interaction (Efron ties) tests whether the hazard ratio for what is given differs between the two levels of ${f2word}: the ratio of hazard ratios with a 95% interval, and the hazard ratio for what is given within each level.` + (bl.length ? ` ${andList(bl.map(b => b.label))}: taken into account as strata, not tested.` : '') + (sharedT ? w(' The {holder} is the cluster: robust variance by {holder}; the {subjects} in one {holder} share what was given, so their times are not counted as independent.') : ''),
          a: { question: 'compare', design: 'independent', factors: 'two', kind: 'time' }, x: { k } });
      }
      const used = new Set((f.blocks || []).map(b => String(b.col))), col2 = used.has('second') ? 'second thing' : 'second';
      const g = Object.assign({}, f, f2 === 'sex' ? { sexQ: 'allow' } : f2 === 'strain' ? { lines: Object.assign({}, f.lines, { q: 'allow' }) }
        : { second: 'no', secondInfo: null, blocks: (f.blocks || []).concat([{ col: col2, label: f2word, levels: f2levels }]) });
      const c = chooseInner(g), col = f2 === 'sex' ? 'sex' : f2 === 'strain' ? 'strain' : col2;
      // the notes on the second thing made above (its number of versions, every combination) are kept
      if (f2 === 'second') assumed.filter(x => x.includes(sec.name || 'the second thing') && !c.assumed.includes(x)).forEach(x => c.assumed.push(x));
      return notTested(c, col, `Tally's comparison for that takes two sides and two levels of ${f2word} only, and here ${reason}`);
    }
    if (f.kind === 'time' && f.covariate) return res({ k, factors, unsupported: 'Comparing a time until something happens while allowing for a measured value needs Cox regression (coverage row 68). Agreed by two independent subagents (12 November 2026): once a question asks for that value, Tally would use Cox proportional hazards with Efron ties, a likelihood-ratio test and the hazard ratio with a 95% interval; the tester asks no such question, so it is not built and no result is given here.' });
    if (exposure) {
      if (cross || factors === 'two' || (f.holders && f.holders.shared) || REPEATED.includes(f.when)) return res({ k, factors, unsupported: w('Counts over unequal time or area are compared by a negative binomial model with the exposure as an offset; that model is built here only for different ones on each side, one thing varied, one count each and no shared {holders}. This design is not built, so no result is given.') });
      coverage.push('C55'); const bl = asked;
      // science review (12 November 2026): 1,000 null studies each, alpha 0.5, mean 5, exposure 0.5 to 1.5, sex a term
      cautions.push('With fewer than about 20 on each side, the likelihood-ratio test of this model gives too many false alarms: 9.1% at 6 a side, 8.6% at 10 and 6.8% at 20 in place of 5% (science review simulation, 12 November 2026; with counts that vary no more than chance, 4.9% at 10). A small-sample remedy (a parametric bootstrap of the test) is not built.');
      bl.filter(b => !b.sex).forEach(b => assumed.push(`How many levels of ${b.label}: not asked; 2 used, with every side in each.`));
      return res({ label: 'C55' + (bl.length ? ' with C32' : ''), coverage, id: 'nbreg', name: TEST_NAMES.nbreg + (bl.length ? `, allowing for ${askedList}` : ''), k, factors, blocks: bl, exposure: true,
        why: 'Each count was taken over a different time, area or volume, so ranks would mix the rate with the exposure. A negative binomial model compares the rates, with the log of each exposure as an offset, and allows for counts that vary more than chance alone would make them (Hilbe 2011; Ver Hoef and Boveng 2007). The likelihood-ratio test compares the model with and without the sides; the rate ratio of each side against the first has a 95% interval.' + (bl.length ? ` ${cap(askedList)} ${bl.length > 1 ? 'are terms' : 'is a term'} of the model, allowed for but not tested.` : ''),
        a: { question: 'compare', design: 'independent', factors, kind, exposure: 'yes' }, x: { k } });
    }
    const repeated = REPEATED.includes(f.when);
    let start = false;
    if (repeated && cross && f.cross === 'before' && f.when === 'startend' && f.amounts !== 'amounts' && f.amounts !== 'others') assumed.push('The reading at the start and the reading at the end are the before and the after.');
    else if (repeated && cross) cautions.push(f.cross === 'matched' ? 'The readings over time are not used: each matched ' + ((f.amounts === 'amounts' || f.amounts === 'others') ? 'set' : 'pair') + ' is compared within itself, one value under each condition.' : 'The readings over time are not used: each one is set against itself, one value under each condition.');
    // a time until an event (19 November 2026): readings over time are the checks for the event, not values to
    // compare, so which reading to take is never asked of it (three fly walks ended with no test here)
    if (repeated && !cross && f.kind === 'time') assumed.push('The checks over time are how the time until the event is found; the times are compared, so no reading is picked out.');
    // job mixed-route (29 Nov 2026): the whole course, every reading of each one compared between the sides (row 40,
    // the mixed between-within ANOVA). Each one set against itself as well (one after the other, or matched) would be two
    // things within the same ones: refused in plain words, as decide() row 20 does
    if (repeated && cross && f.kind !== 'time' && f.course === 'course') return res({ k, factors, unsupported: w('The whole course over time, with each one also having every condition: the readings over time and the conditions both fall within the same {subjects}, and Tally has no comparison for both together. Take the difference at the last reading, or give each {subject} one condition only.') });
    if (repeated && !cross && f.kind !== 'time' && f.course === 'course' && f.when !== 'startend') {
      const not = why => res({ k, factors, unsupported: w('The whole course over time, compared between the sides, ' + why + ' Take the difference at the last reading instead.') });
      if (factors !== 'one') return not('is built for one thing that differs between the sides; a second thing asked about as well (' + f2word + ') is not.');
      if (f.kind !== 'number') return not('is built for numbers read off; for a count or a score it is not.');
      if (asked.length) return not('cannot also take ' + askedList + ' into account.');
      if (f.holders && f.holders.shared) return not('is built for {subjects} kept alone; with shared {holders} it is not.');
      if (f.rowUnit) return not('is built for a reading of each {subject}; for a reading of a pool or a whole {holder} it is not.');
      if (f.reps && f.reps.n > 1) return not('is built for one reading of each {subject} at each time; for readings repeated at one go it is not.');
      const a = { question: 'compare', design: 'paired', factors: 'two', within: 'one', kind: 'continuous', growth: logScale ? 'yes' : 'no' }, x = { k, positive: f.positive !== false };
      const r = recommendFor(a, x);
      if (!r.id) return res({ k, factors, unsupported: plain(r.unsupported), a, x });
      cautions.push(...(r.cautions || []).filter(c => !cautions.includes(c)));
      if (k > 2) follow = 'pairs';
      return res({ label: 'row 40', row: 40, coverage, id: r.id, name: TEST_NAMES[r.id], why: r.why, k, factors: 'one', a, x });
    }
    if (repeated && !cross && f.kind !== 'time') {
      let c = f.course === 'course' ? 'last' : f.course || (f.when === 'startend' ? 'last' : 'ns');
      if (f.course === 'course') cautions.push('The whole course, with a reading at the start and one at the end only, is the change from start to end, so the difference at the last reading is used.');
      // Gap 4 (job J): how fast it changes. With a start and an end only, the rate is the change; the end allowing for
      // the start answers the same question with more sensitivity (Vickers and Altman 2001), so it is used instead.
      if (c === 'speed' && f.when === 'startend') { c = 'last'; cautions.push('How fast it changes, with a reading at the start and one at the end only, is the change from start to end. Tally compares the end values allowing for the start values, which answers the same question and is more sensitive than comparing the changes (Vickers and Altman 2001, BMJ 323:1123).'); }
      if (c === 'speed') {
        // tester wiring 4b part 2 (19 November 2026): a category read over time, compared between groups, goes to the
        // engine's catslope (a marginal multinomial model with a group x time term, CR2 by subject or holder), when
        // nothing else is varied or allowed for and each row is one subject (pipeline/tally-v1/QUESTIONS.md)
        if (f.kind === 'category') {
          const shared = !!(f.holders && f.holders.shared);
          if (factors !== 'one' || asked.length || f.rowUnit || k < 2) return res({ k, factors, unsupported: 'How fast it changes: for a category Tally works out the change over time when the groups are all that is compared, each row is one ' + (W.subject || 'subject') + ' and nothing else is allowed for; ' + (factors !== 'one' ? 'a second thing varied' : asked.length ? 'something allowed for (' + askedList + ')' : f.rowUnit ? 'a reading for a pool or a whole ' + (W.holder || 'holder') : 'a single group') + ' is not built, so the tester gives no test.' });
          // the same size gate as clusteredcat (science review, wiring 2): 3 holders a side, 5 in all; the engine also refuses
          // fewer than 5 subjects, or more coefficients than clusters, with its own code
          if (shared && !(f.holders.perSide >= 3 && k * f.holders.perSide >= 5 && 2 * (k - 1) <= k * f.holders.perSide - 1)) return res({ k, factors, unsupported: w('How fast it changes: with so few {holders} on each side, the change in each kind over time cannot be compared between {holders}. Tally needs at least 3 {holders} on each side, and 5 in all, for this.') });
          cautions.push(w('A reading that is missing is taken to be missing for reasons unrelated to the category it would have had; if {subjects} drop out because of it, the change over time is biased.'));
          coverage.push('C40');
          return res({ label: 'C40 for a category (category over time)', coverage, id: 'catslope', name: TEST_NAMES.catslope + (shared ? w(', the {holder} as the cluster') : ''), k, factors, slope: true, cluster: shared,
            why: shared
              ? w('The answer wanted is how fast the category changes over time, compared between the sides. The {subjects} in a {holder} share what was given, so the {holder} is the unit. A multinomial model of the category on the side, the time and the side x time term gives, for each category against the reference category (named in the result), the relative risk ratio per unit of time on each side; their ratio between the sides is the effect, with a robust variance by {holder} and a small-sample correction (CR2, t on its own degrees of freedom), Holm across the ratios. The smallest Holm P is the P for the sides, so it depends on the reference category. The trend is taken as a straight line on the log-ratio scale, and the ratios are averages over the {subjects}, not the change for one {subject}. About 12 {subjects} on each side are needed for the test to keep its size.')
              : w('The answer wanted is how fast the category changes over time, compared between the sides. A multinomial model of the category on the side, the time and the side x time term gives, for each category against the reference category (named in the result), the relative risk ratio per unit of time on each side; their ratio between the sides is the effect, with a robust variance by {subject} (the readings of one {subject} are linked) and a small-sample correction (CR2, t on its own degrees of freedom), Holm across the ratios. The smallest Holm P is the P for the sides, so it depends on the reference category. The trend is taken as a straight line on the log-ratio scale, and the ratios are averages over the {subjects}, not the change for one {subject}. About 12 {subjects} on each side are needed for the test to keep its size.'),
            a: { question: 'compare', design: 'independent', factors, kind: 'categories' }, x: { k, outcomes: 3 } });
        }
        if (f.kind !== 'number') return res({ k, factors, unsupported: 'How fast it changes: one rate for each one is worked out for numbers read off; for a count, a score, a yes or no, a category or a time Tally has no rate, so the tester gives no test.' });
        slope = true; coverage.push('C40');
      } else {
        // not sure which answer (statistics manager, 19 November 2026): the last reading allowing for the start value
        if (c === 'ns') { c = 'last'; assumed.push('Which answer to take from the readings over time: not sure; the difference at the last reading is used, allowing for the start value where Tally can (written into the plan as the chosen reading).'); }
        // gap 7 (job L): two things varied with a start value: the two-way model with the start value as a term (two-way ANCOVA)
        if (kind === 'continuous' && f.kind !== 'time') start = true;
      else if (f.kind !== 'time') cautions.push('Only the last reading is compared; the start value is not allowed for, as Tally has no method that allows for it with this kind of value.');
      }
    }
    // Gap 3 (job J): repeat readings at one go are averaged within each subject before anything else, never counted as
    // more subjects (Statistics policy 5.2; Vaux, Fidler and Cumming 2012). Built for numbers read off.
    if (f.reps && f.reps.n > 1) {
      if (f.kind === 'number') {
        reps = { n: f.reps.n, min: Math.min(f.reps.n, Math.max(1, f.reps.min || 1)) };
        if (f.reps.nAssumed) assumed.push(f.reps.nAssumed);
        if (f.reps.minAssumed) assumed.push(f.reps.minAssumed);
      } else cautions.push(w('Readings taken more than once at one go are one {subject} read again, not more {subjects}; Tally would average them within each {subject} first. The tester makes them up for numbers read off only, so here each {subject} has one reading.'));
    }
    // Audit items 2 and 3 (12 November 2026): what counts as one, from the engine: f.unitAssumed and f.unitCautions
    // (lines), f.unitNote (said first in the reason), f.rowUnit when each row of the dataset is already one unit
    // (a pooled reading, a reading for a whole holder, one reading for each litter): { kind, one, many, perSide, label }.
    (f.unitAssumed || []).forEach(t => assumed.push(String(t)));
    (f.unitCautions || []).forEach(t => cautions.push(String(t)));
    // Guard (19 November 2026, chooser audit A, F3): a pooled yes or no given in turn went to Mainland-Gart or Cochran's
    // Q on the pooled value, past both pool rules (the refusal below and poolAsHolder skip a crossover). The pool share
    // per pool and period, analysed as a crossover, is not built: refused.
    if (fixed && f.kind === 'yesno' && f.rowUnit && f.rowUnit.pooled) return res({ k, factors, unsupported: w(f.cross === 'before' ? 'A yes or no read on a pool of {subjects}, with each pool measured ' + (k > 2 ? 'at each of 3 fixed times' : 'before and after') + ', one after the other: the share with a yes in each pool at each time would be needed. Not built in this tester for a pooled reading, so no result is given.' : 'A yes or no read on a pool of {subjects}, in matched pools rather than one after the other: the share with a yes in each pool would be needed. Not built in this tester for a pooled reading, so no result is given.') });
    if (cross && f.kind === 'yesno' && f.rowUnit && f.rowUnit.pooled) return res({ k, factors, unsupported: w('A yes or no read on a pool of {subjects}, with each pool given every condition one after the other: the share with a yes in each pool and period would be needed. Not built in this tester, so no result is given.') });
    // Guard 4 (19 November 2026, Fable review of the wiring 4a merge; QUESTIONS.md "guard 4", two independent subagents
    // agreed): a pooled category with 3 or more conditions in turn reached gcmh, and a pooled time that can happen again
    // reached crossovertime, each on the pool's one value as if it were one subject. One category for a pool has no fixed
    // meaning for its subjects, and a pool's time is the first event among a number of subjects that can change (deaths);
    // no built test has the right unit, so both are refused, as the pooled yes or no above is.
    if (cross && f.rowUnit && f.rowUnit.pooled && f.kind === 'category' && inTurn) return res({ k, factors, unsupported: w('A category read on a pool of {subjects}, with each pool given every condition one after the other: the kind of each {subject} (or how many in each kind) in each pool and period would be needed; recorded that way, the pools are {holders} shared by {subjects}. Not built in this tester for a pooled reading, so no result is given.') });
    if (cross && f.rowUnit && f.rowUnit.pooled && f.kind === 'time' && f.again === 'yes') return res({ k, factors, unsupported: w('A time read on a pool of {subjects} (the first event among them), with each pool given every condition one after the other: a time for each {subject} would be needed. Not built in this tester for a pooled reading, so no result is given.') });
    const ru = f.rowUnit && !cross ? f.rowUnit : null;
    if (ru) {
      if (f.kind === 'yesno' && ru.pooled) return res({ k, factors, unsupported: w('A pooled yes or no says whether any of the {subjects} in the pool had it: that is a different measure from the share with a yes, and Tally has no method for it (group testing). Tally would ask whether each {subject} can be read on its own.') });
      if (ru.perSide < 2) return res({ k, factors, unsupported: `With fewer than 2 ${ru.many} on each side, a difference between ${ru.many} and a difference from what was given look the same, so no test can separate them.` });
      if (ru.perSide < 4) cautions.push(`Only ${ru.perSide} ${ru.many} on each side: the test is weak, and a test on ranks cannot reach p below 0.05 with fewer than 4 on each side.`);
    }
    // Tester wiring 4a (20 November 2026; CHOOSER-GAPS.md pattern 2 and section 6, QUESTIONS.md "cross_time"): a time
    // given in turn, two or more conditions, the event able to happen again (o_again yes; each period timed on its own
    // clock from its own start). Cox regression stratified by each one (or by {holder}, when the {subjects} in a shared
    // {holder} cannot be told apart from one period to the next), condition and period as terms, Efron ties; with shared
    // {holders}, the {holder}-robust variance and the few-cluster rule (results/survival3.mjs crossovertime).
    const timeTurn = shared => {
      const K = k, orders = K === 2 ? 2 : 6, H = shared ? f.holders.H || 0 : 0;
      const rec = !shared || f.recognisable === 'yes';
      if (shared && f.recognisable !== 'yes' && f.recognisable !== 'no') assumed.push(w('Whether each {subject} can be told apart in every period: not answered; taken as no, so each {holder} is compared with itself.'));
      if (shared && !(H >= 5 && Math.floor(H / orders) >= 2)) return res({ k, factors, unsupported: w(`With ${H} {holders}, each having every condition in turn, there are too few {holders}: at least 5 are needed, and at least 2 in each of the ${orders} orders (${Math.max(5, 2 * orders)} in all; the tester's rule, with ${K === 2 ? 'both orders' : 'the six orders of a Williams square'}).`) });
      if (K === 2) { if (f.order === 'me') cautions.push(w('Which {subjects} have it first is chosen by the trialist, not drawn at random, so the order may follow something about the {subjects}; the period term keeps the comparison fair only when the order is unrelated to how they would respond.')); else if (f.order === 'ns') cautions.push(w('Which {subjects} had it first is not known, so the result cannot rest on a random order: the order may follow something about the {subjects}, and the period term keeps the comparison fair only when the order is unrelated to how they would respond.')); else if (f.order !== 'tally') assumed.push(w('Which {subjects} have it first: not answered; taken as drawn at random by Tally, half in each order.')); }
      const unitW = shared ? (rec ? w('each {subject}, with the {holders} as clusters') : w('each {holder}')) : w('each {subject}');
      const why = w(`Each one had every condition, one after the other, and the result is a time until something happens that can happen again, timed from the start of each period. A Cox model with a baseline of its own for ${unitW} (stratified; Holt and Prentice 1974, Biometrika 61:17) compares the conditions within the same one, with the period as a term, so a drift over the periods is not taken for an effect (Efron ties). The hazard ratio of each condition against the first is given with its 95% interval. `)
        + (shared ? w(`The {subjects} share {holders}, so the test is the {holder}-robust one for few {holders} (a small-sample correction with its own degrees of freedom; no P with fewer than 3 effective degrees of freedom)${K > 2 ? ': each condition against the first, Holm-adjusted, and the smallest Holm P is the P for the conditions' : ''}; the likelihood-ratio test is information. `) : 'The likelihood-ratio test for the condition is the test. ')
        + (K > 2 && !shared ? 'Each condition against the first, Holm-adjusted. ' : '') + 'Checked against R survival coxph.';
      const cs = ['No carry-over is assumed: what one condition does is gone before the next begins (a washout long enough). It is not tested (Senn 2002: design it out).',
        w('Each one counts only in the periods it lives through: one that dies during a period stops being timed there, so the conditions are compared among those alive in each period; deaths, when recorded, are counted by condition and by order, with a warning when they differ between the orders. If dying depends on how one responds to a condition, the hazard ratio describes the survivors only.'),
        w(`The hazard ratio is for ${rec ? 'one {subject}' : 'one {holder}'} under one condition against the same one under another, not an average over all of them; it is usually further from 1 than an average would be.`)];
      if (['daily', 'days23'].includes(f.checks)) cs.push(w('The times are known only to the day of the check, so many are tied within one {subject}; this pulls the hazard ratio towards 1 (the test is cautious, the effect understated).'));
      return res({ label: 'C16 for a time (stratified Cox)', coverage: coverage.concat('C16'), id: 'crossovertime', name: (shared ? w('One stratum per ' + (rec ? '{subject}' : '{holder}') + ', clusters by {holder}: ') : '') + TEST_NAMES.crossovertime, k, factors, why,
        cautions: cautions.concat(cs), cluster: !!shared, recognisable: rec, period: true, a: { question: 'surv', design: 'paired', factors, kind: 'time' }, x: { k } });
    };
    let summary = null;
    if (f.holders && f.holders.shared) {
      if (f.kind === 'time' && cross && f.again === 'yes') return timeTurn(true);
      if (f.kind === 'time' && cross) return res({ k, factors, unsupported: w('A time until something happens is not compared under both conditions, one after the other, in shared {holders}: an event that happens once, such as death, cannot be measured again under the next condition. ' + (f.again === 'no' ? 'No result is given.' : 'Whether it can happen again to the same {subject} is not answered; if it can, answer yes and the conditions are compared. No result is given.')) });
      // engine wiring 2 (19 November 2026; CHOOSER-GAPS.md pattern 5): different ones on each side, one thing varied,
      // nothing else allowed for: a time goes to vialfrailty (exact times) and a category to clusteredcat, each with the
      // {holder} as the unit; times checked once a day or less with shared {holders} keep the refusal (icluster needs the line).
      const dailyH = f.kind === 'time' && ['daily', 'days23'].includes(f.checks);
      if (!cross && factors === 'one' && !asked.length && !dailyH && k >= 2 && (f.kind === 'time' || kind === 'categories')) {
        if (!(f.holders.perSide >= 2)) return res({ k, factors, unsupported: w('With fewer than 2 {holders} on each side, a difference between {holders} and a difference from what was given look the same, so no test can separate them.') });
        // clusteredcat needs 5 holders or more and more holders than categories in each group (science review, wiring 2)
        if (kind === 'categories' && !(f.holders.perSide >= 3 && k * f.holders.perSide >= 5)) return res({ k, factors, unsupported: w('With so few {holders} on each side, the shares in each kind cannot be compared between {holders}. Tally needs at least 3 {holders} on each side, and 5 in all, for this.') });
        if (f.kind === 'time') return res({ label: 'C38 (times, shared holders)', coverage: coverage.concat('C38'), id: 'vialfrailty', name: TEST_NAMES.vialfrailty, k, factors, cluster: true,
          why: w('The {subjects} in a {holder} share what was given, so the {holder} is the unit. A Cox model with a shared frailty for each {holder} (gamma, Efron ties) compares the times: the hazard ratio of each side against the first with a 95% interval, and how much the {holders} differ (the frailty variance, with its test). Cox with a robust variance by {holder} is the sensitivity analysis fixed in advance.') + (k > 2 ? ' With three or more sides, each side is compared with the first at the Bonferroni level.' : ''),
          a: { question: 'compare', design: 'independent', factors, kind: 'time' }, x: { k } });
        return res({ label: 'C38 (categories, shared holders)', coverage: coverage.concat('C38'), id: 'clusteredcat', name: TEST_NAMES.clusteredcat, k, factors, cluster: true,
          why: w('The {subjects} in a {holder} share what was given, so the {holder} is the unit. A multinomial model compares the shares in each category between the sides, with a robust variance by {holder} (Liang-Zeger, with the factor G/(G - 1)): one joint test of the sides (F on the number of {holders} less one), and each relative risk ratio with a 95% interval, Holm across them.'),
          a: { question: 'compare', design: 'independent', factors, kind: 'categories' }, x: { k, outcomes: 3 } });
      }
      // tester wiring 4a (statistics, 049b9165): a category in shared {holders} given in turn: clusteredcat in turn, the
      // marginal multinomial model with condition and period, {holder}-robust (CR2) variance; one row per one and period
      if (cross && kind === 'categories') {
        const orders = inTurn ? 6 : 2, per = inTurn ? 2 : 3, H = f.holders.H || 0;
        if (!(H >= 5 && Math.floor(H / orders) >= per)) return res({ k, factors, unsupported: w(`With ${H} {holders}, each having every condition in turn, there are too few {holders}: at least 5 are needed, and at least ${per} in each of the ${orders} orders (${Math.max(5, per * orders)} in all; the tester's rule, so that the robust test has enough degrees of freedom to give a P).`) });
        return res({ label: 'C38 for a category in turn (clustered multinomial)', coverage: coverage.concat('C38'), id: 'clusteredcat', name: TEST_NAMES.clusteredcat + ', with the period, each {holder} having every condition in turn'.replace(/\{holder\}/g, W.holder || 'holder'), k, factors, cluster: true, inTurn: true, period: true,
          why: w('The {subjects} in a {holder} share what was given in each period, so the {holder} is the unit, and each {holder} had every condition, one after the other. A multinomial model compares the share in each category between the conditions, with the period as a term so a drift over the periods is not taken for an effect, and a robust variance by {holder} with a small-sample correction (CR2, t on its own degrees of freedom); each condition against the first, for each category against the first, Holm-adjusted; ' + (k >= 3 ? 'the P for the conditions is the joint test of them all (the robust Wald test with its own small-sample correction, Tipton and Pustejovsky 2015)' : 'the smallest Holm P is the P for the conditions, so it depends on which category is the first') + '; no P below 3 degrees of freedom. The ratios are averages over the {subjects}, not the effect for one {subject}.'),
          cautions: cautions.concat('No carry-over is assumed: what one condition does is gone before the next begins (a washout long enough). It is not tested (Senn 2002: design it out).'),
          assumed: assumed.concat('The categories: not named; 3 used.', w('Each {holder} has every condition, one after the other, the order drawn by lot for each {holder} (not asked).')),
          a: { question: 'compare', design: 'paired', factors, kind: 'categories' }, x: { k, outcomes: 3 } });
      }
      if (f.kind === 'time' || kind === 'categories') return res({ k, factors, plannedTest: f.kind === 'time' && !['daily', 'days23'].includes(f.checks) ? 'vialfrailty' : undefined, unsupported: w('Refused, with the reason (Statistics policy, 8a; coverage rows 59 and 64): the {subjects} in a {holder} share what was given, so the {holder} is the unit, and one value per {holder} is defined for numbers, counts, scores and yes-or-no shares only. ' + (f.kind === 'time' ? 'A time until something happens' : 'A category') + ' with shared {holders} needs a frailty model or a robust variance (Lin and Wei 1989).' + (f.kind === 'time' ? ` Tally's statistics engine has it: ${['daily', 'days23'].includes(f.checks) ? 'no method yet for both at once: dailychecks handles deaths checked once a day or less often (each time known only to the check) but treats each {subject} as independent, and vialfrailty handles the shared {holder} but not times known only to the check' : 'vialfrailty (Cox with a shared frailty for each {holder})'}${f.lines && f.lines.named && f.lines.q === 'yes' ? '; whether the line reacts differently is coxinteraction with the {holder} as the cluster' : ''}. The session tester does not run the engine\'s results yet, so no result is given here.` : ' Tally does not have it yet.')) });
      // tester wiring 4a (CHOOSER-GAPS.md pattern 2, holders in turn): one value per {holder} and period, then the route
      // of individuals (crossover3 on holder means; Friedman on holder values), below
      if (cross && inTurn && !(f.holders.H >= 3)) return res({ k, factors, unsupported: w('With fewer than 3 {holders}, each having every condition in turn, there are too few {holders} to compare the conditions. At least 3 are needed, and 6 or more are advised.') });
      if (!cross && f.holders.nUnknown) cautions.push(w('Number of {holders} not set yet: plan for at least 2 {holders} per group so the analysis can separate treatment effects from {holder}-to-{holder} variation.'));
      if (!cross && !f.holders.nUnknown && f.holders.perSide < 2) return res({ k, factors, unsupported: w('With fewer than 2 {holders} on each side, a difference between {holders} and a difference from what was given look the same, so no test can separate them.') });
      // scores and counts: the mean of the holder too, then the rank test (job D, 12 November 2026: two independent
      // subagents agreed; a median of 2 to 10 integers is coarse and tied: the tester's own simulation gave 33% against
      // 50% power at 4 holders of 3 a side, the false-alarm rate kept by both; pipeline/tally-v1/QUESTIONS.md)
      summary = kind === 'binary' ? 'share' : 'mean';
      coverage.push('C38');
      // job W, finding 1 (agreed): with holders the second thing is a term for the holders, so two-way ANOVA on the
      // shares tests it (Hayes and Moulton 2017, chapter 9); the analysis falls back to the sides only when a
      // combination has fewer than 2 holders
      if (summary === 'share' && factors === 'two') cautions.push(w('Each {holder} counts once, as the share of its {subjects} with a yes, whatever its size. With only a few {subjects} in a {holder} these shares are coarse, so treat a borderline result with care. If a combination of side and ' + (f.sexQ === 'yes' ? 'sex' : 'the second thing') + ' has fewer than 2 {holders}, whether it changes the effect is not tested, and it is allowed for instead.'));
      if (cross && !fixed) assumed.push(w('Each {holder} has both conditions, one after the other, with every {subject} in it measured under each; the order drawn by lot for each {holder}, half one way and half the other (not asked).'));
      if (fixed) assumed.push(w(f.cross === 'before' ? (k > 2 ? 'Each {holder} is measured at each of the 3 fixed times, with every {subject} in it measured each time (not asked).' : 'Each {holder} is measured before and after, with every {subject} in it measured each time (not asked).') : (k > 2 ? 'The {holders} come in matched sets of 3, one of each set under each condition (not asked).' : 'The {holders} come in matched pairs, one of each pair under each condition (not asked).')));
      if (f.holders.assumed) assumed.push(w('How many {holders}: not given; about ' + (f.holders.per || 4) + ' {subjects} to a {holder} used.'));
    }
    // C32 applies to a number (or one mean or share per holder) with one thing varied and different ones on each side.
    let blocks = [], sexWithin = false, strat = null, twoBlocks = [];
    if (asked.length) {
      const not = why => cautions.push(`To be allowed for: ${askedList}. ${why} The test below ignores ${asked.length > 1 ? 'them' : 'it'}.`);
      if (cross) cautions.push(f.cross === 'matched' ? (k > 2 ? `To be allowed for: ${askedList}. Each matched set is compared within itself, so anything its members share (a litter, a cage, a day) cancels out and needs no term; anything that differs between the members of a set (sex, unless the sets are matched on it) is not allowed for.` : `To be allowed for: ${askedList}. Each pair is compared within itself, so anything both members share (a litter, a cage, a day) cancels out and needs no term; anything that differs between the two members of a pair (sex, unless the pairs are matched on it) is not allowed for.`) : `To be allowed for: ${askedList}. Each one is set against itself, so anything that stays the same for one ${W.subject || 'subject'} (its sex, where it came from) cancels out and needs no term; anything that changes between its readings (the day, the person measuring) is not allowed for.`);
      else if (factors === 'two' && (kind === 'continuous' || summary === 'share') && f.kind !== 'time') {
        // coverage row 33 (19 November 2026, Daniel's fly study): two things varied on purpose within blocks. Each block
        // (sex kept apart, a repeat of the experiment, a strain not asked about) is a further term of the two-way model,
        // with no interaction, as a randomised block factorial is analysed (catalogue 3.4 and 3.7, blocks fixed). Not a
        // covariate (a number), and not sex inside a shared holder (it is not one value per holder): those stay out.
        const inHolder = b => b.sex && summary && !f.sexApart;
        twoBlocks = asked.filter(b => !b.covariate && !inHolder(b));
        const out = asked.filter(b => b.covariate || inHolder(b));
        if (out.length) cautions.push(`To be allowed for: ${andList(out.map(b => b.label))}. ${out.some(b => b.covariate) ? 'A number recorded for each one is not a term of the two-way model in this tester.' : 'Each holder holds both sexes, so sex is not one value per holder.'} The test below ignores ${out.length > 1 ? 'them' : 'it'}.`);
        twoBlocks.filter(b => !b.sex && !b.line && !(b.levels >= 2)).forEach(b => assumed.push(`How many levels of ${b.label}: not asked; 2 used, with every combination in each.`));
        if (twoBlocks.length) coverage.push('C33');
      }
      else if (factors === 'two') not('Two things are varied on purpose, and two things within blocks is coverage row 33, which the tester builds only for a number or a share for each holder.');
      else if (f.kind === 'time') { blocks = asked; strat = 'stratlogrank'; }
      else if (kind === 'categories') { blocks = asked; strat = 'gcmh'; }
      else if (kind === 'binary' && !summary) { blocks = asked; strat = k === 2 ? 'cmh' : 'gcmh'; }
      else if (kind === 'counts' || kind === 'ordinal') {
        blocks = asked;
        if (summary && wantSex && !f.sexApart && (f.holders.per || 0) > 1) { sexWithin = true; blocks = asked.filter(b => !b.sex); }
        if (blocks.length) strat = k === 2 ? 'vanelteren' : 'vanelteren3';
      }
      else {
        blocks = asked;
        // Both sexes inside one holder: sex is then allowed for inside the one value per holder, and needs no term.
        if (summary && wantSex && !f.sexApart && (f.holders.per || 0) > 1) { sexWithin = true; blocks = asked.filter(b => !b.sex); }
        coverage.push('C32');
        asked.filter(b => !b.sex && !b.line && !b.covariate && !(b.levels >= 2)).forEach(b => assumed.push(`How many levels of ${b.label}: not asked; 2 used, with every side in each.`));
        if (asked.some(b => b.covariate)) assumed.push(`${andList(asked.filter(b => b.covariate).map(b => b.label))}: a straight-line term, fixed before the data, recorded before ${W.subjects || 'subjects'} are allocated; it is left out, and the file says so, when fewer than 5 degrees of freedom would be left for the spread.`);
      }
    }
    // job L with job N: a covariate recorded as a number cannot be a stratum; with these kinds of result Tally has no
    // method that allows for a number (that needs a regression model), so it is left out and said
    if (strat && blocks.some(b => b.covariate)) { cautions.push(`${andList(blocks.filter(b => b.covariate).map(b => b.label))}: recorded as a number for each one, which cannot be a stratum, and Tally has no method that allows for a number with this kind of result (that needs a regression model), so it is not allowed for.`); blocks = blocks.filter(b => !b.covariate); if (!blocks.length) strat = null; }
    if (strat) { coverage.push(STRAT[strat].row); blocks.filter(b => !b.sex && !b.line && !(b.levels >= 2)).forEach(b => assumed.push(`How many levels of ${b.label}: not asked; 2 used, with every side in each.`)); }
    if (start) coverage.push('C35');
    // Guard (19 November 2026, statistics manager 7): decide() ignores design 'paired' for 'surv', so two conditions in
    // turn with a time result ran kaplanmeier, an unpaired log-rank on paired data. Tester wiring 4a (CHOOSER-GAPS.md
    // section 6): an event that can happen again goes to 'crossovertime'; once only, or not answered, keeps the block
    // (a death cannot be timed twice on the same one), for two conditions and for three or more.
    if (f.kind === 'time' && cross && f.again === 'yes') return timeTurn(false);
    if (f.kind === 'time' && cross) return res({ k, factors, unsupported: w('A time until something happens, measured twice on the same {subject} (each one has both, one after the other), is not analysed yet: comparing the times as if they came from different {subjects} would give p values that ignore that each {subject} is set against itself. An event that happens once, such as death, cannot be measured again. ' + (f.again === 'no' ? 'No result is given.' : 'Whether it can happen again to the same {subject} is not answered; if it can, answer yes and the conditions are compared. No result is given.')) });
    // Guard (19 November 2026, chooser audits A F2 and B5): a category under two conditions in turn went to Mainland-Gart,
    // which is for a yes or no only (the adapter read every kind but "yes" as "no"). Refused, as three in turn is, until
    // a model for categories with the subject and the period is built (the engine's clusteredcat-2).
    if (cross && !inTurn && kind === 'categories') return res({ k, factors, unsupported: w('A category under two conditions in turn (each {subject} has both, one after the other): no method in this tester, so no result is given.') });
    const a = { question: f.kind === 'time' ? 'surv' : 'compare', design: cross ? 'paired' : 'independent', factors, kind: summary === 'share' ? 'continuous' : kind, growth: logScale && !slope ? 'yes' : 'no', focus: undefined, exposure: 'no', covariates: false, contrast: undefined };
    /* Job dose-route (3 December 2026): the route to the dose-response curve (row 36 of decide(), question 'dose'),
       from an answer already given: the amounts typed on o_amounts ("Which amounts?"), read as numbers by
       amountLevels(). The rule, from best statistical practice (TALLY-RULES, Checking work 13; sources cited from the
       literature, not re-read for this job): an amount that is a number at 5 or more levels is modelled as a number,
       by one curve over the amounts, not cut into unordered groups, which throws away the order and the spacing and
       costs power (Ruberg 1995, J Biopharm Stat 5:1 and 5:15; Bretz, Pinheiro and Branson 2005, Biometrics 61:738;
       Lazic 2008, BMC Physiol 8:16; ICH E4 1994). The four-parameter curve has four numbers to estimate, so fewer
       than 5 amounts leave nothing to check it against (Sebaugh 2011, Pharm Stat 10:128); the engine refuses
       fewer_than_5_doses and counts an amount of zero as one (drc LL.4, engine/results/ancova.mjs). Fewer amounts, or
       amounts not given as numbers: groups, each against the side without it, with the caution of B2, as before.
       Only for the plain design the page's curve family runs (families/fourpl.js plans): a number, measured once, on
       different ones at each amount, nothing else varied, asked about or allowed for, one main result. */
    const levels = Array.isArray(f.amountLevels) && f.amountLevels.every(v => typeof v === 'number' && Number.isFinite(v) && v >= 0) ? [...new Set(f.amountLevels)].sort((p, q) => p - q) : [];
    const oneResult = !(f.several && Array.isArray(f.several.items) && f.several.items.length > 1);
    const plainAmounts = f.kind === 'number' && kind === 'continuous' && !cross && factors === 'one' && !secOneWay && !threeWait && !summary && !ru && !start && !slope && !reps && !logScale && !period
      && !blocks.length && !strat && !sexWithin && !splitSex && oneResult && !(f.tied || []).length;
    /* Plan-novice l4l (10 Dec 2026; QUESTIONS.md, "a straight line over amounts given as numbers"): amounts given as numbers, three or
       more values with the side given none (0), and the person's question is whether the result rises or falls steadily as the amount
       goes up (q_trend 'line'): one straight line of the result on the amount, which uses the order and the spacing of the amounts and
       has one slope to test (Lazic 2008, BMC Physiol 8:16; Festing and Altman 2002, ILAR J 43:244; Bretz, Pinheiro and Branson 2005,
       Biometrics 61:738: the question asked decides between a trend and each amount against none). Pearson's test of the
       correlation is the test of that slope. "Not sure" keeps the earlier routes (groups, or the curve at 5 or more amounts); "each
       against none" keeps groups at any number of amounts. Only for the plain design, as the curve. */
    /* l4m: the side without it is put at 0 only when it really gets none of what is given (f.noneSide, from o_usual; engine.js noneSide);
       a caller that does not say (older facts) keeps the earlier rule */
    const noneSide = f.noneSide !== false;
    const lineAsked = noneSide && f.amounts === 'amounts' && f.trend === 'line' && levels.length > 0 && new Set([0, ...levels]).size >= 3;
    if (lineAsked && plainAmounts) {
      follow = null; a.question = 'relate';
      const keep = assumed.filter(t => !/^How many amounts/.test(t)), cs = noDose(cautions);
      assumed.length = 0; keep.forEach(t => assumed.push(t)); cautions.length = 0; cs.forEach(t => cautions.push(t));
      cautions.push(w('In the datasheet, enter the amount each {subject} got as a number, all in one unit, with 0 for those given none. A {subject} given something else instead has no place on the line.'));
      cautions.push('The line says how much the result changes for each step up in the amount; it does not test each amount against the side without it. If the points clearly bend away from a straight line, the slope understates the change.');
      return res({ label: 'row 30 (amounts)', row: 30, coverage, id: 'pearson', name: 'The straight line (least squares) over the amounts, with Pearson\'s correlation', k, factors, a, x: { k, positive: f.positive !== false, outcomes: 2 }, doseLevels: levels,
        why: w(`You gave the amounts as numbers (${levels.join(', ')}) and asked whether {measure} rises or falls steadily as the amount goes up. An amount that is a number is best analysed as a number: one straight line over the amounts uses their order and their spacing, which comparing them as separate groups throws away, and it has one slope to test (Lazic 2008, BMC Physiol 8:16; Festing and Altman 2002, ILAR J 43:244). The slope is tested by Pearson's correlation of {measure} with the amount.`) });
    }
    if (lineAsked) assumed.push('A straight line over the amounts: asked for, but built only for a number measured once on different ones at each amount, with nothing else varied or allowed for; the amounts are compared as below.');
    /* Ruling (STATS-DECISIONS 11 Dec 2026): the curve needs 5 amounts that are positive, or 5 or more with the side given none at 0 */
    const curveLevels = noneSide ? levels : levels.filter(v => v > 0);
    if (f.amounts === 'amounts' && f.trend !== 'each' && plainAmounts && (levels.filter(v => v > 0).length >= 5 || (noneSide && levels.length >= 5))) {
      follow = null; a.question = 'dose';
      const keep = assumed.filter(t => !/^How many amounts/.test(t)), cs = noDose(cautions);
      assumed.length = 0; keep.forEach(t => assumed.push(t)); cautions.length = 0; cs.forEach(t => cautions.push(t));
      assumed.push(`How the amounts are analysed: not asked; ${curveLevels.length} amounts given as numbers (${curveLevels.join(', ')}), so one curve over the amounts, not each amount against the side without it.`);
      cautions.push(noneSide ? w('In the datasheet, enter the amount each {subject} got as a number, all in one unit, with 0 for those given none. A {subject} given something else instead has no place on the curve.')
        : w('In the datasheet, enter the amount each {subject} got as a number, all in one unit. The {subjects} given something else instead are left off the curve and must not be entered as 0.'));
      cautions.push('The curve says at what amount half the effect is reached; it does not test each amount against the side without it. If the result does not level off at both ends over the amounts used, no half-effect amount is reported.');
      return res({ label: 'row 36', row: 36, coverage, id: 'fourpl', name: TEST_NAMES.fourpl, k, factors, a, x: { k, positive: f.positive !== false, outcomes: 2 }, doseLevels: curveLevels,
        why: w(`You gave ${curveLevels.length} amounts as numbers and measure a number once, on different {subjects} at each amount. An amount that is a number, at 5 or more levels, is best analysed as a number: one curve over the amounts uses their order and their spacing, which comparing them as separate groups throws away (Ruberg 1995, J Biopharm Stat 5:1; Bretz, Pinheiro and Branson 2005, Biometrics 61:738; Lazic 2008, BMC Physiol 8:16). The four-parameter logistic curve (bottom, top, the amount that gives half the effect, called the EC50 or IC50, and the slope) is the standard model for a result that levels off at both ends. It has four numbers to estimate, so it needs at least 5 amounts (Sebaugh 2011, Pharm Stat 10:128). Tally refuses to report the half-effect amount when the data cannot pin the curve down.`) });
    }
    /* Three or more sides (audit item 5; choice-map.md, "Three or more sides"): the follow-up comparisons, from what the
       trialist said (two independent reviewers, 11 November 2026, recorded in QUESTIONS.md): different amounts of
       what is given, each against the side without it (Holm); other things as well, every pair. The overall test is
       still given, never as a gate. Not for two things varied on purpose (the two-way table has no follow-up here). */
    if (k > 2 && factors === 'one' && !cross) { follow = f.amounts === 'others' || secOneWay ? 'pairs' : 'control'; a.contrast = follow === 'control' ? 'control' : 'pairs'; }
    const x = { k, positive: f.positive !== false, outcomes: kind === 'categories' ? 3 : 2 };
    if (kind === 'categories') assumed.push('The categories: not named; 3 used.');
    if (k > 2 && cross) assumed.push(fixed ? 'Follow-up comparisons between the conditions: not built in this tester (job N); the overall test only.' : 'Follow-up comparisons between the conditions given in turn: not built in this tester (job N); the overall test only.');
    else if (k > 2) assumed.push(follow === 'control' ? 'Compare each amount with the side without it, or every pair: not asked; each against the side without it, as dose studies usually ask (the overall test is given as well, and is not a gate). A trend over the amounts waits until the amounts are asked as numbers.'
      : follow === 'pairs' ? 'Compare each with the side without it, or every pair: not asked; every pair, which includes the comparisons with the side without it and the comparison between the two things given (the overall test is given as well, and is not a gate).'
      : 'Compare each with one control, or every pair: no follow-up for two things varied on purpose; the two-way table is given.');
    const summaryWhy = { mean: w('The {subjects} in a {holder} share what was given, so each {holder}, not each {subject}, is one independent unit. Tally takes one value per {holder} (the mean of its {subjects}) and compares those. '), median: w('The {subjects} in a {holder} share what was given, so each {holder} is one independent unit. Tally takes one value per {holder} (the median of its {subjects}) and compares those. '), share: w('The {subjects} in a {holder} share what was given, so each {holder} is one independent unit. Tally takes one value per {holder} (the share of its {subjects} with a yes) and compares those shares as numbers. ') };
    // job N, science review: a count or a score takes the median of each sex, so the words follow the summary
    const sexWhy = sexWithin ? w('Sex is taken into account inside that one value: each {holder} holds both sexes, so its value is the ' + summary + ' of its females and the ' + summary + ' of its males, averaged, so both sexes count equally in every {holder} however many of each it holds, and the difference between the sexes cannot pass for an effect of what was given. ' + (summary === 'median' ? '' : 'With equal numbers of each sex in every {holder} this is the plain {holder} ' + summary + ', and the whole-plot test of a split-plot analysis. ')) : '';
    // Job J: what happens to the readings before the test (repeats averaged, one rate per subject, the log scale).
    const repsWhy = reps ? w(`Each {subject} is read ${reps.n} times at one go; those readings are one {subject} read again, not more {subjects}, so they are averaged within each {subject} first${logScale ? ' (the geometric mean, as the comparison is on the log scale)' : ''}, and a {subject} counts if at least ${reps.min} of its ${reps.n} readings worked (Statistics policy 5.2; Vaux, Fidler and Cumming 2012, EMBO Rep 13:291). `) : '';
    const slopeWhy = slope ? w(`The answer wanted is how fast {measure} changes, so each {subject} gets one number chosen before the data: the slope of a straight line through its readings over time${logScale ? ', on the log scale, so the rate is a percentage change per unit of time' : ''}. Those rates are then compared like any other single value per {subject} (Matthews, Altman, Campbell and Royston 1990, BMJ 300:230). `) : '';
    const logWhy = logScale && (start || slope || blocks.length) ? w('{Measure} is always above zero and is not a share, a log reading, a temperature or a score, so it is compared on the log scale and the answer is a ratio (Statistics policy 9.2; Keene 1995, Stat Med 14:811). ') : '';
    /* a rate on the log scale: the answer is a difference of log slopes, read as a relative percentage change per unit of time, not a ratio (science review, 6 Dec 2026) */
    const logWhyRate = logScale && slope ? w('{Measure} is always above zero and is not a share, a log reading, a temperature or a score, so each rate is the slope of its log values and the answer is the difference between the rates, read as a relative percentage change per unit of time (Statistics policy 9.2; Keene 1995, Stat Med 14:811). ') : '';
    const pre0 = repsWhy + slopeWhy + (logWhyRate || logWhy);
    const pre = (slope ? 'C40, ' : '') + (summary ? 'C38' + (sexWithin ? ' with C32' : '') + ', then ' : ru ? ru.label + ', then ' : (slope ? 'then ' : ''));
    // with a row unit (job B: a pool, a whole holder), the rate is one for each such unit (science review, round 8)
    const unitName = (slope ? (ru ? `One rate per ${ru.one}` : w('One rate per {subject}')) + ' (the slope of its' + (logScale ? ' log' : '') + ' readings over time), then ' : '') + (summary ? w((slope ? 'one' : 'One') + ' value per {holder}' + (cross ? ' under each condition' : '') + (sexWithin ? ' (the sexes averaged)' : '') + ', then ') : ru && !slope ? `One reading per ${ru.one}, then ` : '');
    if (ru && ru.coverage) coverage.push(ru.coverage);
    const note = f.unitNote ? String(f.unitNote) + ' ' : '';
    if (strat) {
      const list = andList(blocks.map(b => b.label)), holderLevel = summary ? w(' What is allowed for is the same for a whole {holder}, so the strata are made of {holders}.') : '';
      if (kind === 'counts') cautions.push('Counts are compared by their ranks inside each stratum, which is valid but answers a simpler question than a model made for counts; with unequal time or area for each count, a count model would be needed.');
      const why = note + (summary ? summaryWhy[summary] : '') + sexWhy + `To be allowed for, but not asked about: ${list}. ${STRAT[strat].why}` + holderLevel + ' What is allowed for is not tested, and the effect of what was given is taken to be the same in every stratum (agreed by two independent subagents, 12 November 2026).';
      return res({ label: pre + STRAT[strat].label, coverage, id: strat, name: unitName + TEST_NAMES[strat] + `, stratified by ${list}`, why, k, factors, summary, start, blocks, sexWithin, a, x });
    }
    if (blocks.length) {
      const list = andList(blocks.map(b => b.label)), holderLevel = summary ? w(' What is allowed for is the same for a whole {holder}, so it is a term for the {holders}, never for the {subjects} inside them.') : '';
      const why = note + (summary ? summaryWhy[summary] : '') + sexWhy + `To be allowed for, but not asked about: ${list}. The additive model compares the sides with ${list} as ${blocks.length > 1 ? 'further terms' : 'a further term'} and no interaction: the differences between the levels of ${list} are taken out of the comparison, which makes it more sensitive and keeps its false-alarm rate right (Kahan and Morris 2012, Stat Med 31:328), and it gives one effect of what was given across ${blocks.some(b => b.sex) ? 'both sexes' : 'every level'} (Karp and Reavey 2019, Br J Pharmacol 176:4107; Festing and Altman 2002, ILAR J 43:244). It does not test whether the effect differs between the levels: that is the interaction, and its own question.` + holderLevel
        + (start ? ' Each was measured at the start and at the end, so the start value is one more term (the analysis of covariance; Vickers and Altman 2001, BMJ 323:1123).' : '');
      return res({ label: pre + 'C32' + (start ? ' with C35' : ''), coverage, id: 'additive', name: unitName + (logScale && !slope ? 'on log values, ' : '') + `the additive model: the sides compared, allowing for ${andList(blocks.map(b => b.label).concat(start ? ['the start value'] : []))} (no interaction)`, why: pre0 + why, k, factors, summary, start, blocks, sexWithin, a, x });
    }
    if (start && factors === 'one') {
      const why = note + (summary ? summaryWhy[summary] : '') + sexWhy + 'Each was measured at the start and at the end. The analysis of covariance compares the end values between the sides, allowing for each start value; it removes much of the variation that was there before anything was given, and is more sensitive than comparing the end values or the changes (Vickers and Altman 2001, BMJ 323:1123).';
      return res({ label: pre + 'C35', coverage, id: 'ancova', name: unitName + TEST_NAMES.ancova + (logScale ? ', on log values' : ''), why: pre0 + why, k, factors, summary, start, sexWithin, a, x });
    }
    if (splitSex && summary === 'mean' && sexWithin && k === 2) {
      coverage.push('C34');
      const why = summaryWhy.mean + sexWhy + w('You asked whether it acts differently in females and males. Each {holder} holds both sexes, so the female-minus-male difference inside each {holder} is one more value per {holder}, and those differences are compared between the sides by Welch\'s t test: with two sexes this is a form of the split-plot test of the interaction (with a spread of its own on each side), reduced to one value per {holder} (Matthews and others 1990, BMJ 300:230; Mead, Gilmour and Mead 2012). {Holders} with one sex only are left out of both tests and counted. The main result is the comparison of the {holder} values; the difference between the sexes is reported beside it, fixed before any data are seen, never as a gate.');
      return res({ label: pre + 'row 1, with C34 (the sex difference in each holder)', row: 1, coverage, id: 'splitsex', name: unitName + w("Welch's t test; and the female-minus-male difference in each {holder} compared between the sides (Welch's t test)"), why, k, factors: 'two', summary, sexWithin, a, x, planned2: true });
    }
    if (inTurn) {
      // tester wiring 4a: with shared {holders}, one value per {holder} and period (the {holder}'s mean, or its share
      // with a yes), then the same routes as for individuals (CHOOSER-GAPS.md pattern 2)
      const hw = summary ? summaryWhy[summary] : '';
      if (kind === 'continuous') return res({ label: (summary ? 'C38, then ' : '') + 'C16 (' + (summary ? 'holder' : 'individual') + ', period and condition)', row: null, coverage: coverage.concat('C16'), id: 'crossover3', name: unitName + (summary ? TEST_NAMES.crossover3.replace('the individual', 'the ' + (W.holder || 'holder')) : TEST_NAMES.crossover3), k, factors, summary, a, x,
        why: hw + (s0 => (summary ? s0.replace(/the individual/g, w('the {holder}')).replace(/([Ee])ach one/g, (m, e) => e + w('ach {holder}')) : s0))('Each one had every condition, one after the other. The model with the individual, the period and the condition compares the conditions within each one, and allows for the period, so a drift over the periods is not taken for an effect (Jones and Kenward 2014, Design and Analysis of Cross-Over Trials; Senn 2002, Cross-over Trials in Clinical Research). The F test for the condition is adjusted for the individual and the period. Checked against statsmodels OLS, which fits the same least squares as R lm (the fact register, A1, named R; agreed by two independent subagents, 12 November 2026).'),
        cautions: cautions.concat('No carry-over is assumed: what one condition does is gone before the next begins (a washout long enough). It is not tested (Senn 2002: design it out).') });
      cautions.push('The order of the periods is not allowed for; this is valid because the order was drawn by lot and balanced (a Williams square), so the periods cost power but cannot make an effect appear. Agreed by two independent subagents, 12 November 2026.');
      if (kind === 'categories') return res({ label: 'C62 (generalised), each one a stratum', row: 'C62', coverage: coverage.concat('C62'), id: 'gcmh', name: TEST_NAMES.gcmh + ', each one a stratum', k, factors, inTurn: true, a, x,
        why: 'Each one had every condition, one after the other, and the result is a category. Each one is a stratum of its own, with the conditions as rows and the categories as columns; the generalised Cochran-Mantel-Haenszel test for general association adds the strata up, so every one is set against itself (Landis, Heyman and Koch 1978, Int Stat Rev 46:237; the version for categories of Cochran\'s Q). One seen under fewer than 2 conditions carries no information and is left out. Checked against R mantelhaen.test.' });
      if (summary && (f.holders.H || 0) % k) cautions.splice(cautions.findIndex(c => /^The order of the periods is not allowed for/.test(c)), 1);
      if (summary && (f.holders.H || 0) % k) cautions.push(w(`With ${f.holders.H} {holders}, the conditions do not come equally often in each period (that needs a multiple of 3 {holders}, each following one order of a Williams square), so a drift over the periods could look like an effect; use a multiple of 3 {holders}, or a number, which is compared with the period in the model.`));
      if (summary) return res({ label: 'C38, then row 16 (Friedman on one value per holder)', row: 16, coverage, id: 'friedman', name: unitName + TEST_NAMES.friedman, k, factors, summary, a, x,
        why: hw + w('Each {holder} had every condition, one after the other. The Friedman test ranks each {holder}\'s values under the conditions and asks whether some conditions rank higher across {holders} (Friedman 1937, J Am Stat Assoc 32:675).') });
    }
    // wiring 4b (threefactor.mjs, CHOOSER-GAPS.md section 1): three questions (what is given and two more), the same
    // gate as the two-question route below (nothing else allowed for, no start value, rate, repeats or exposure): the
    // engine's model with all three and every interaction, by kind; otherwise the refusal held back above. A yes or no
    // with two questions, read on each one: the two-factor logistic model (logit2), in place of the sides only.
    const gate4b = !cross && !summary && !start && !slope && !reps && !exposure && !asked.length && k >= 2;
    if (threeWait) {
      const id3 = gate4b ? { counts: 'nbthreeway', ordinal: 'ordinal3', binary: 'logit3' }[kind] || (f.kind === 'time' ? 'cox3' : null) : null;
      if (!id3) return res(threeWait);
      const w3 = f3 === 'sex' ? 'sex' : 'the ' + (W.line_one || 'strain'), f3levels = f3 === 'strain' ? Math.min(6, f.lines.count) : 2;
      const blk3 = f3 === 'sex' ? { col: 'sex', label: 'sex', sex: true, factor: true } : { col: 'strain', label: w3, levels: f3levels, line: true, factor: true };
      const MEAS = { nbthreeway: ['A negative binomial model compares the rates', 'rate ratio'], ordinal3: ['A proportional-odds model compares the odds of a higher score', 'cumulative odds ratio'], logit3: ['A logistic model compares the odds of a yes', 'odds ratio'], cox3: ['A Cox model compares the hazards (Efron ties)', 'hazard ratio'] }[id3];
      return res({ label: 'three questions, by the engine', row: null, coverage, id: id3, name: TEST_NAMES[id3], k, factors: 'three', a, x, planned2: true, f2, f2levels, f2name: f2word, f3, f3levels, f3name: w3, blocks: [blk3],
        why: `${MEAS[0]}, with what is given, ${f2word} and ${w3} and every interaction between them; whether the effect of what is given depends on both together is tested first (likelihood ratio), then on each, and the effect is given where it differs (or averaged over them), each as a ${MEAS[1]} with a 95% interval, Holm across them.`,
        cautions: cautions.concat('The test of whether the effect depends on both questions together has little power at these sizes; read it as a pointer, not as proof either way.') });
    }
    if (gate4b && f2 && kind === 'binary' && !f.rowUnit && !shares) {
      const i48 = cautions.findIndex(c => /^The second thing \(.*\) is not tested: for a yes or no/.test(c)); if (i48 >= 0) cautions.splice(i48, 1);
      return res({ label: 'two questions on a yes or no, by the engine', row: null, coverage, id: 'logit2', name: TEST_NAMES.logit2, k, factors, a, x, planned2: true, f2, f2levels, f2name: f2word,
        why: `A logistic model compares the odds of a yes, with what is given, ${f2word} and their interaction; whether the effect of what is given depends on ${f2word} is tested first (likelihood ratio). If it does, the effect is given at each level of ${f2word}; if not, averaged over them, each as an odds ratio with a 95% interval, Holm across them. If one combination has all yes or all no, the model is refitted by Firth's penalised likelihood, and the result says so.` });
    }
    // job dead-paths-3b (two science checks, 6 Dec 2026; tally/QUESTIONS.md): a yes or no with two questions and something allowed for:
    // the logistic model with both questions, their interaction and each thing allowed for as a main effect only (likelihood-ratio test of
    // the interaction); a combination with only yes or only no is refused, never refitted (before: the chi-square test on the sides only)
    if (!cross && !summary && !start && !slope && !reps && !exposure && !threeWait && f2 && kind === 'binary' && k >= 2 && asked.length && !asked.some(b => b.covariate) && !f.rowUnit && !shares) {
      const i48 = cautions.findIndex(c => /^The second thing \(.*\) is not tested: for a yes or no/.test(c)); if (i48 >= 0) cautions.splice(i48, 1);
      const i33 = cautions.findIndex(c => /^To be allowed for: .* The test below ignores (it|them)\.$/.test(c)); if (i33 >= 0) cautions.splice(i33, 1);
      return res({ label: 'two questions on a yes or no, allowing for something, by the engine', row: null, coverage, id: 'logit2', name: TEST_NAMES.logit2 + `, allowing for ${askedList} (no interaction with ${asked.length > 1 ? 'them' : 'it'})`, k, factors, a, x, planned2: true, f2, f2levels, f2name: f2word, blocks: asked,
        why: `A logistic model compares the odds of a yes, with what is given, ${f2word} and their interaction, allowing for ${askedList} with no interaction assumed; whether the effect of what is given depends on ${f2word} is tested first (likelihood ratio). If it does, the effect is given at each level of ${f2word}; if not, averaged over them, each as an odds ratio with a 95% interval, Holm across them. If one combination has all yes or all no, no test is run.` });
    }
    // job dead-paths (two science checks, 6 Dec 2026; tally/QUESTIONS.md): a category with two questions, different ones in every
    // combination: the generalised CMH test of what is given, stratified by the second question (and by anything allowed for), labelled as
    // adjusted for it; the second question is never dropped quietly (before: the chi-square test on the sides only, which ignored it)
    if (!cross && !summary && !start && !slope && !reps && !exposure && !threeWait && f2 && kind === 'categories' && k >= 2) {
      const i48 = cautions.findIndex(c => /^The second thing \(.*\) is not tested: for a yes or no/.test(c)); if (i48 >= 0) cautions.splice(i48, 1);
      const i33 = cautions.findIndex(c => /^To be allowed for: .* The test below ignores it\.$/.test(c)); if (i33 >= 0) cautions.splice(i33, 1);
      const by = andList([f2word].concat(asked.map(b => b.label)));
      return res({ label: 'two questions on a category: generalised CMH stratified by the second', row: null, coverage, id: 'gcmh', name: TEST_NAMES.gcmh + ', stratified by ' + by, k, factors, a, x, planned2: true, f2, f2levels, f2name: f2word, blocks: asked,
        why: `What is given is compared inside each level of ${by}, and the levels are added up: the generalised Cochran-Mantel-Haenszel test for general association (Landis, Heyman and Koch 1978, Int Stat Rev 46:237). So the answer is adjusted for ${by}. Whether the effect of what is given differs between the levels of ${f2word} is not tested: Tally has no model for an unordered category with two questions and their interaction.` });
    }
    // engine wiring 2 (CHOOSER-GAPS.md pattern 3): scores or counts with two questions, different ones in every
    // combination, nothing else allowed for and no shared holders: the engine's proportional-odds model (scores) or
    // negative binomial model (counts) with both questions and their interaction, in place of row 19's refusal
    if (factors === 'two' && !cross && !summary && !start && !slope && !reps && !exposure && !asked.length && k >= 2 && f2 && (kind === 'ordinal' || kind === 'counts')) {
      const id2 = kind === 'ordinal' ? 'ordinal2' : 'nbtwoway';
      return res({ label: 'row 19, by the engine', row: 19, coverage, id: id2, name: TEST_NAMES[id2], k, factors, a, x, planned2: true, f2, f2levels, f2name: f2word,
        why: (kind === 'ordinal'
          ? 'The values are scores, so averages would treat the steps between scores as equal. A proportional-odds model compares the odds of a higher score, with both questions and their interaction; '
          : 'The values are counts, which often vary more than chance alone would make them. A negative binomial model compares the rates, with both questions and their interaction; ')
          + `whether the effect of what is given depends on ${f2word} is tested first (likelihood ratio). If it does, the effect is given at each level of ${f2word}; if not, averaged over them, each as a ${kind === 'ordinal' ? 'cumulative odds ratio' : 'rate ratio'} with a 95% interval, Holm across them.`
          + (kind === 'counts' ? ' With few on each side the likelihood-ratio test of this model gives too many false alarms.' : '') });
    }
    let r = recommendFor(a, x);
    // B3 review: for matched pairs the two values come from two matched ones, not from one measured twice
    if (f.cross === 'matched' && MATCHED_WHY[r.id]) r = Object.assign({}, r, { why: MATCHED_WHY[r.id] });
    if (summary && cross) {
      const H0 = f.holders.H || 2 * f.holders.perSide, nH = f.cross === 'matched' ? Math.floor(H0 / k) : H0;
      // B3 review: matched {holders} come in pairs (or sets of 3), so the units are the pairs; three conditions need 3
      if (fixed && (f.cross === 'matched' || k > 2) && nH < (r.id === 'wilcoxon' ? 6 : 3)) return res({ k, factors, summary, unsupported: w(`With ${nH} ${f.cross === 'matched' ? (k > 2 ? 'matched sets' : 'matched pairs') + ' of {holders}' : '{holders}'}, there are too few to compare the conditions. At least ${r.id === 'wilcoxon' ? 6 : 3} are needed${r.id === 'wilcoxon' ? '' : ', and 6 or more are advised'}.`) });
      if (fixed && f.cross === 'matched' && nH < 6) cautions.push(w(`Only ${nH} matched ${k > 2 ? 'sets' : 'pairs'} of {holders}: the test is valid, but weak; 6 or more are advised.`));
      if (!fixed || f.cross === 'before') { if (r.id === 'wilcoxon' && nH < 6) return res({ k, factors, summary, unsupported: w(`With ${nH} {holders}, the Wilcoxon signed-rank test on one value per {holder} cannot reach p below 0.05 (the smallest two-sided p is 0.0625 with 5). At least 6 {holders} are needed.`) });
      if (r.id === 'pairedt' && nH < 3) return res({ k, factors, summary, unsupported: w(`With ${nH} {holders}, a paired t test on one value per {holder} has too few pairs. At least 3 are needed, and 6 or more are advised.`) });
      if (r.id === 'pairedt' && nH < 6) cautions.push(w(`Only ${nH} {holders}: the paired t test is valid, but weak and reliant on every {holder}; 6 or more are advised.`)); }
      // (job N's caution on the period is replaced by job J's below, which is right for the crossover for individuals too)
    }
    cautions.push(...(r.cautions || []).filter(c => !cautions.includes(c)));
    // Audit 12 (job J): a crossover is analysed with the period as a term; carry-over is never tested, only stated.
    // job N's crossover with shared holders keeps its analysis on one value per holder under each condition; the order
    // alternates between holders, and the period is not a term there (job J, merge with job N; listed as not done)
    // B3: the cautions of a design with one fixed order or matched pairs, in place of the crossover's
    if (fixed) cautions.push(f.cross === 'before'
      ? w((k > 2 ? 'Measured at fixed times on the same {subjects}, in one order:' : 'Before and after on the same {subjects}, in one order:') + ' anything that changes with time alone (ageing, the season, learning, repeated handling, the measuring itself) cannot be told apart from the effect of what was given, and no test in this design can check it; a group measured at the same times without it is needed to rule that out. Values that drift back towards the average (regression to the mean) look like an effect too, worst when the {subjects} were picked for a high or low first reading.')
      : w((k > 2 ? 'Matched sets of 3: the sets' : 'Matched pairs: the pairs') + ' must be formed before anything is given, from things fixed by then (litter, age, sex, place). ' + (k > 2 ? 'A set' : 'A pair') + ' with one member lost drops out whole. Anything not matched on is not allowed for.'));
    if (f.cross === 'matched') assumed.push(k > 2 ? 'Which one in each set gets which: not asked; taken as drawn at random within each set.' : 'Which one in each pair gets it: not asked; taken as drawn at random within each pair.');
    if (cross && !fixed && XOVER[r.id] && k === 2 && summary) cautions.push(w('Carry-over: this assumes the effect of what came first is gone before the second reading, which no test can check reliably (Freeman 1989, Stat Med 8:1421); the plan must state the gap between the two. The period is not a term in this analysis of one value per {holder} (the analysis of Hills and Armitage 1979 on the {holder} values would add it; not built here): the order alternates between {holders}, so a period effect adds to the spread but does not bias the comparison when each order holds as many {holders}.'));
    if (cross && !fixed && XOVER[r.id] && k === 2 && !summary) {
      period = true; coverage.push('period');
      const xid = XOVER[r.id];
      cautions.push(w('Carry-over: this assumes the effect of what came first is gone before the second reading. A test for carry-over has little power in a design with two periods, and choosing the analysis by its result raises the false-alarm rate of the main comparison (Freeman 1989, Stat Med 8:1421; Senn 2002, Cross-over Trials in Clinical Research), so Tally does not test it, and the plan must state the gap between the two and why it is long enough. If the effect may last, different {subjects} on each side are the safer set-up.'));
      if (f.order === 'me') cautions.push(w('Which {subjects} have it first is chosen by the trialist, not drawn at random, so the order may follow something about the {subjects}; the period term keeps the comparison fair only when the order is unrelated to how they would respond. The report says the order was not randomised.'));
      // r_order "Not sure" (offered only to a finished study): not taken as random (S5, 26 Nov 2026)
      else if (f.order === 'ns') cautions.push(w('Which {subjects} had it first is not known, so the result cannot rest on a random order: the order may follow something about the {subjects}, and the period term keeps the comparison fair only when the order is unrelated to how they would respond. The report says the order is not known.'));
      else if (f.order !== 'tally') assumed.push(w('Which {subjects} have it first: not answered; taken as drawn at random by Tally, half in each order.'));
      const xWhy = { xover: 'Each one had both, one after the other, in an order drawn at random. A difference between the first and the second time (learning, tiredness, the season) would sit inside every pair, so the period is a term of the analysis: each one\'s first reading minus its second is compared between the two orders by a two-sample t test, and half the difference is the effect of what was given (Hills and Armitage 1979, Br J Clin Pharmacol 8:7; the same as a linear model with the subject, the period and the treatment). It costs one degree of freedom when the period has no effect, and keeps the answer fair when the orders are of unequal size.',
        logxover: 'Each one had both, one after the other, and the measurement is compared as a ratio. On the log scale, each one\'s first reading minus its second is compared between the two orders by a two-sample t test, so the period is a term (Hills and Armitage 1979, Br J Clin Pharmacol 8:7); half the difference, turned back, is the ratio of what was given to what was not.',
        xoverrank: 'Each one had both, one after the other, and the values are scores or counts. Each one\'s first reading minus its second is compared between the two orders by the Mann-Whitney test, so the period is allowed for and only the order of the differences is used (Koch 1972, Biometrics 28:577).',
        mainlandgart: 'Each one had both, one after the other, with a yes or no each time. Only the ones whose answer changed carry information; the Mainland-Gart test compares, between the two orders, how many said yes the first time only and how many the second time only, by Fisher\'s exact test, so the period is allowed for (Mainland 1963; Gart 1969, Biometrika 56:75).' }[xid];
      return res({ label: 'row ' + r.row + ' with the period as a term', row: r.row, id: xid, name: TEST_NAMES[xid], why: pre0 + note + w(xWhy), k, factors, summary, sexWithin, a, x, period: true });
    }
    if (r.unsupported) return res({ row: r.row, label: pre + 'row ' + r.row, unsupported: plain(r.unsupported), k, factors, summary, sexWithin, a, x });
    // Rows 17 and 18: the copy's words say the interaction is tested "first", the gatekeeper way, which the rule agreed
    // on 11 November 2026 replaces (Appendix B point 5 of the sex and gender report; pipeline/tally-v1/QUESTIONS.md).
    // The copy stays as test-chooser.js has it; the tester's words are set here, and test-chooser.js is for the session that owns it.
    const two = r.row === 17 || r.row === 18;
    const rowWhy = two ? interactionWhy(f2 === 'sex' ? 'sex' : f2 === 'strain' ? f2word : 'the second thing', r.row === 18, f2levels) + (f2 === 'second' && f2levels > 2 ? ` For ${f2word} itself, varied on purpose: one F test over its ${f2levels} versions, their means averaged over the sides with equal weight, and each pair of versions compared with a 95% interval and a p value adjusted by Holm's method for the ${f2levels * (f2levels - 1) / 2} pairs (Statistics policy, section 8 point 10).` : '') : plain(r.why);
    const startWhy = two && start ? ' Each was measured at the start and at the end, so the start value is one more term, with one slope for every combination (the two-way analysis of covariance; Vickers and Altman 2001, BMJ 323:1123); every effect above is read at the average start value.' : '';
    if (two && start && r.row !== 17) return res({ k, factors, unsupported: 'Two things varied on purpose with a start value, on a log scale: not built in the tester.' });
    const tb = two ? twoBlocks : [];
    if (!two && twoBlocks.length) cautions.push(`To be allowed for: ${andList(twoBlocks.map(b => b.label))}. The test below ignores ${twoBlocks.length > 1 ? 'them' : 'it'}.`);
    const blockWhy = tb.length ? ` ${cap(andList(tb.map(b => b.label)))} ${tb.length > 1 ? 'are' : 'is'} allowed for as further terms of the same model, with no interaction and not tested, so differences between ${tb.length > 1 ? 'their levels' : 'its levels'} are taken out of the spread before the effects are judged (a randomised block factorial; Mead, Gilmour and Mead 2012).` : '';
    const blockName = tb.length ? `, allowing for ${andList(tb.map(b => b.label))} (no interaction with ${tb.length > 1 ? 'them' : 'it'})` : '';
    return res({ label: pre + 'row ' + r.row + (two && start ? ' with C35' : '') + (tb.length ? ' with C33' : ''), row: r.row, id: r.id, name: unitName + (two && start ? 'Two-way ANOVA with the start value as a further term (two-way analysis of covariance)' : TEST_NAMES[r.id] || r.id) + blockName, why: pre0 + note + (summary ? summaryWhy[summary] : '') + sexWhy + rowWhy + startWhy + blockWhy, k, factors, summary, sexWithin, a, x, planned2: two, start: two && start, f2: f2 || null, f2levels: two ? f2levels : 0, f2name: two ? f2word : '', blocks: tb, twoBlocks: tb });
  }
  function interactionWhy(f2, log, L) {
    if (L > 2) return `Two things were varied together, with different individuals in every combination${log ? ', and the measurement changes by percentages, so the values are compared on a log scale (as ratios)' : ''}. Two-way ANOVA reports, fixed before any data are seen: the effect of what was given averaged over the ${L} levels of ${f2}, each weighted equally (the result), with its 95% interval; the effect within each level, with its 95% interval; one F test of whether the effect differs among the levels (the interaction); and the difference between the effects of each pair of levels, with a 95% interval and no p value, labelled exploratory. No interaction p value decides what is reported (ICH E9, section 5.7; Gelman and Stern 2006, Am Stat 60:328). The words "differs by ${f2}" are used only because ${f2} was asked about before the data, only when that F test gives p below 0.05, and then as exploratory: a study sized for the effect is not sized for differences between its levels. If two of the effects point opposite ways, a warning says so.`;
    const by = f2 === 'sex' ? 'the sexes' : f2 === 'the second thing' ? 'the two levels of the second thing' : `the two levels of ${f2}`;
    return `Two things were varied together, with different individuals in every combination${log ? ', and the measurement changes by percentages, so the values are compared on a log scale (as ratios)' : ''}. Two-way ANOVA reports, fixed before any data are seen: the effect of what was given averaged over ${by}, each weighted equally (the result); the effect within each; and the difference between those two effects (the interaction), each with a 95% interval. No interaction p value decides what is reported (ICH E9, section 5.7; Gelman and Stern 2006, Am Stat 60:328). The words "differs by ${f2}" are used only because ${f2} was asked about before the data, only when the interval of the difference excludes zero, and then as exploratory: a study sized for the effect is not sized for that difference (a difference as large as the effect needs about four times the numbers). If the two effects point opposite ways, a warning says so.`;
  }

  /* ---- tied to one side: no test (12 November 2026; Daniel's decision on audit item 1, option a) ----
     f.tied: [{ label, col, levels, shared }], what the answers say belongs to one side only and cannot be split
     (a place, a repeat, a delivery, a start day, the person measuring, the measuring day, time or place, the lot).
     levels: how many levels each side has, [first side, second side, ...]; left out, the tester's questions did not
     ask, and one on each side is taken. shared: how many levels hold every side (0 when left out).
     f.blocksCant (labels only) is the older form of the same fact.
     The rule (choice-map.md, "Tied to one side"; Hurlbert 1984; Murray, Varnell and Blitstein 2004; Varnell and others 2001):
       one level on any side, and no level with every side   no test: the readings are described by side
       2 or more levels on every side, none shared           the level is the unit: one value for each (C38)
       some levels hold every side                           those levels carry the comparison: a block (C32)
     Returns the usual choice, or one with id null, describe true, tied, would (the choice without the tie) and
     better (the choice of the better set-up: every side inside each level). */
  const MIN_UNITS = 2;
  function tiedOf(f) {
    const list = (f.tied || []).concat((f.blocksCant || []).map(l => ({ label: l })));
    return list.map(t => {
      const lv = Array.isArray(t.levels) && t.levels.length ? t.levels.map(Number) : null, shared = Number(t.shared) || 0;
      // a lot for each holder, where the holder is already the unit (2 or more a side): the lot is part of what differs
      // between holders, which the test on one value per holder already uses, so the test stands (both reviewers, Q4)
      // job W (lot rule, agreed): a lot for each holder where each subject has a holder of its own is a lot for each subject,
      // nested in the unit, so the test stands as well
      // alone: the answers say each subject is kept on its own (engine.js sets it); subjects together in a holder, each
      // with its own portion, are not alone: a lot for each holder is then shared by several on one side (science review)
      const alone = !!(f.holders && f.holders.alone && !f.holders.shared);
      // J6 point 6 (4 Dec 2026, external check C096): one lot for each side (levels 1 and 1) is the side itself, tied, never nested
      const oneEach = !!lv && lv.every(n => n === 1);
      const nested = !!t.nested && !oneEach && (alone || !!(f.holders && f.holders.shared && f.holders.perSide >= MIN_UNITS)) && !SET_AGAINST.includes(f.cross);
      const how = nested ? 'nested' : shared > 0 ? 'block' : lv && lv.every(n => n >= MIN_UNITS) ? 'unit' : 'none';
      return { label: String(t.label || t.col), col: t.col ? String(t.col) : '', levels: lv, shared, how, kept: !!t.kept };
    });
  }
  /* A pooled yes or no (19 November 2026, Daniel's fly study: climbing read on 10 flies at a time gave no test at all).
     A yes or no is scored for each subject even when several are read together (a climbing vial: how many of the 10
     pass the line), so the pool's value is the share with a yes and the pool is the unit, as for a shared holder
     (C38: one value per holder, Hayes and Moulton 2017). The other results of the same study are then taken per pool
     too (the mean of its subjects), so every result counts the same units. One test on the pooled material (group
     testing) would be a different measure; the assumption is stated. */
  function poolAsHolder(f) {
    const ru = f.rowUnit, items = (f.several && f.several.items) || [];
    if (!ru || ru.kind !== 'pool' || !ru.pooled || SET_AGAINST.includes(f.cross) || !(ru.m >= 2) || !(f.kind === 'yesno' || items.some(it => it.kind === 'yesno'))) return null;
    const W = Object.assign({}, f.words || {}, { holder: 'pool', holders: 'pools' }), s = (f.words || {}).subjects || 'subjects';
    return Object.assign({}, f, { rowUnit: null, words: W, poolShare: true, holders: { shared: true, H: ru.U || 2 * ru.perSide, perSide: ru.perSide, per: ru.m, unit: 'pool', unitCol: 'pool' },
      unitAssumed: (f.unitAssumed || []).concat(`The shares of the pools are compared as plain numbers; a model for counts out of each pool (binomial, with room for more spread than chance) is not yet in Tally, so a pool share near none or all makes the comparison less exact.`, `A yes or no read on ${ru.m} ${s} together is taken as scored for each one (how many of the ${ru.m} had a yes, as in a climbing test), so each pool's value is its share with a yes. If one test is run on the pooled material instead (any yes in the pool), that is a different measure (group testing) with no method here.`) });
  }
  /* A time until an event with shared holders (statistics manager, 19 November 2026): the holder is the unit, and its
     value is the share of its subjects that had the event by the planned end; those shares are compared as for a yes
     or no per holder. Later: Cox regression with errors by holder. */
  function timeAsShare(f) {
    // not for an event every subject reaches (Lifespan: every fly dies, so each holder's share is 1 and the test is
    // degenerate; science review round 2, faults task 3): that goes to vialfrailty in chooseInner
    if (f.kind !== 'time' || !(f.holders && f.holders.shared) || SET_AGAINST.includes(f.cross) || f.timeShare || f.allReach) return null;
    const W = f.words || {};
    return Object.assign({}, f, { kind: 'yesno', timeShare: true, unitAssumed: (f.unitAssumed || []).concat(`The ${W.subjects || 'subjects'} share ${W.holders || 'holders'}, so each ${W.holder || 'holder'} counts as one; its value is the share of its ${W.subjects || 'subjects'} that had the event by the planned end, and when it happened before then is not used. ${cap(W.subjects || 'subjects')} lost before the end count as not having had it, which is right only if few are lost. A model for the times themselves, with each ${W.holder || 'holder'} as a group, is not yet in Tally.`) });
  }
  function chooseOne(f) {
    const tf = timeAsShare(f);
    if (tf && f.endLen === 'nd') return notAnswered(f, [{ key: 'endLen', screen: 'o_length_event', what: 'how long they are checked (the end is needed because subjects sharing a holder are compared by the share that had the event by then)' }]);
    if (tf) { const c = chooseOne(tf); if (c.id) { c.valueCol = 'event'; c.timeShare = true; } return c; }
    const pf = poolAsHolder(f);
    if (pf) { const c = chooseOne(pf); if (c.summary || c.cluster) c.unitCol = 'pool'; c.poolShare = true; return c; }
    const tied = f.differs === 'yes' ? tiedOf(f) : [];
    if (!tied.length) return chooseInner(f);
    let none = tied.filter(t => t.how === 'none'), unit = tied.filter(t => t.how === 'unit'), block = tied.filter(t => t.how === 'block');
    const W = f.words || {};
    // the level can be the unit only for different ones on each side, and for one tied thing: a second one-sided
    // thing, or a crossover, has no analysis here, so it gets no test
    if (SET_AGAINST.includes(f.cross) || unit.length > 1) { none = none.concat(SET_AGAINST.includes(f.cross) ? unit : unit.slice(1)); unit = SET_AGAINST.includes(f.cross) ? [] : unit.slice(0, 1); }
    // a shared level keeps a test only when it becomes a term of the model (the additive model, C32). A test that
    // ignores it (ranks, tables, times, a crossover, or no column to hold it) would take in the one-sided levels and
    // is biased by them (science review, 12 November 2026: 13% to 52% false alarms in place of 5%), so: no test.
    // the unit first (job W, finding 4): a shared level is judged on the design it will be analysed in
    const u0 = unit[0], withUnit = u0 ? { holders: { shared: true, perSide: Math.min(...u0.levels), per: 2, unit: u0.label, unitCol: u0.col }, words: Object.assign({}, W, { holder: u0.label.replace(/^the /, ''), holders: u0.label.replace(/^the /, '') + 's' }) } : {};
    if (block.length) {
      const t0 = chooseInner(Object.assign({}, f, withUnit, { tied: [], blocksCant: [], blocks: (f.blocks || []).concat(block.filter(t => t.col).map(t => ({ col: t.col, label: t.label }))) }));
      const bad = block.filter(t => !t.col || t0.id !== 'additive' || !(t0.blocks || []).some(b => b.col === t.col));
      none = none.concat(bad); block = block.filter(t => !bad.includes(t));
    }
    let g = Object.assign({}, f, { tied: [], blocksCant: [] });
    // some levels hold every side: a block; the levels with one side only add nothing to the comparison
    if (block.length) g.blocks = (g.blocks || []).concat(block.filter(t => t.col).map(t => ({ col: t.col, label: t.label })));
    // every side has 2 or more levels of its own: that level is the unit, whatever else is shared inside it
    const u = u0;
    if (u) g = Object.assign({}, g, withUnit);
    const ch = chooseInner(g);
    if (u && (ch.summary || ch.cluster)) { ch.unitCol = u.col; ch.cautions.push(`${cap(u.label)} is the unit: each one holds one side only, with ${u.levels.join(' and ')} on the sides. ` + (Math.min(...u.levels) < 8 ? 'With so few, the test is weak and leans on every one of them being alike apart from what was given; a test on ranks cannot reach p below 0.05 with fewer than 4 on each side, and 4 or more on each side is the usual advice (Hayes and Moulton 2017, cited from memory), with fewer than about 8 seldom enough to find a real effect (Murray, Varnell and Blitstein 2004, Am J Public Health 94:423).' : ch.cluster ? `Each ${u.label.replace(/^the /, '')} is a cluster of the model, so the spread is measured between them.` : 'One value for each is taken, and those values are compared.')); }
    tied.filter(t => t.how === 'nested').forEach(t => ch.cautions.push(f.holders && f.holders.alone && !f.holders.shared ? `${cap(t.label)}: each ${W.subject || 'subject'} on what was given has a lot of its own, so the lot goes with the ${W.subject || 'subject'}, which the test already counts as one; lots do not split the ${W.subjects || 'subjects'} into hidden groups. Differences between lots are mixed into the effect, so the result applies to these lots only.` : `${cap(t.label)}: each holder on what was given has a lot of its own. The holder is the unit, so differences between lots are part of the differences between holders that the test already uses, and the test stands (the side with the lots may vary more, which Welch's test allows). The screen told the trialist the same: Tally compares holder with holder and needs at least two on each side.`));
    block.forEach(t => ch.cautions.push(`${cap(t.label)}: ${t.shared} of its levels hold${t.shared === 1 ? 's' : ''} every side, and only ${t.shared === 1 ? 'that one carries' : 'those carry'} the comparison; the model has it as a term, so the levels with one side only add nothing to the estimate, only to the measure of spread. The result rests on ${t.shared === 1 ? 'that one level' : 'those levels'}.`));
    if (!none.length) return ch;
    const names = andList(none.map(t => t.label));
    none.filter(t => t.shared > 0).forEach(t => ch.cautions.push(`${cap(t.label)}: some of its levels hold every side, but the test Tally has for this kind of result or design cannot keep the one-sided levels out of the comparison, so no test is given. A comparison inside the shared levels alone would be fair.`));
    none.filter(t => !t.levels && !t.shared).forEach(t => ch.assumed.push(`How many levels of ${t.label}: not asked; one on each side taken, as the answer says each had one side only. With ${MIN_UNITS} or more on every side it would be the unit, and a test could be given on one value for each.`));
    // the better set-up: every side inside each level, drawn at random within it (the screen's "way round it")
    const better = chooseInner(Object.assign({}, g, { blocks: (g.blocks || []).concat(none.filter(t => t.col).map(t => ({ col: t.col, label: t.label }))) }));
    const why = `No test and no p value: ${names} ${none.length > 1 ? 'belong' : 'belongs'} to one side only and cannot be split, so what was given and ${names} are one and the same thing in these data. Any difference between the sides could come from ${names} alone, and no analysis${none.some(t => t.shared > 0) ? ' that Tally has for this kind of result or design' : ''} can separate the two${none.every(t => t.shared > 0) ? '' : ': there is one of each on a side, so nothing measures how much two of them differ when the same thing is given'} (Hurlbert 1984, Ecol Monogr 54:187, simple pseudoreplication; Murray, Varnell and Blitstein 2004, Am J Public Health 94:423, and Varnell, Murray and Baker 2001, Stat Med 20:3729, one group per condition; Lazic, Clarke-Williams and Munafo 2018, PLoS Biol 16:e2005282). The readings are described by side instead. The trialist was told on the screen that Tally cannot give a fair comparison.`;
    return Object.assign(ch, { label: 'no test (tied to one side)', row: null, id: null, name: '', why: '', cautions: noDose(ch.cautions), unsupported: why, describe: true, tied: none.map(t => ({ label: t.label, col: t.col, kept: t.kept })),
      would: ch.id ? { label: ch.label, name: ch.name } : null, better: better.id ? better : null });
  }
  /* ---- several results (audit item 4; 11 November 2026; two independent reviewers, QUESTIONS.md) ----
     f.several: { rule: 'one' | 'all' | 'ns', items: [{ label, kind, role: 'main' | 'secondary' }] }, items[0] the main
     result whose numbers were typed. Each result gets the test choice.js makes for its kind with the same answers.
     One change is enough, or not sure: Holm across the main results. All must change: each at 5%, all needed (the
     intersection-union test). The results shown as well: tested, Holm among themselves, labelled secondary. Several
     main results with three or more sides: not built (which comparison must change for each result is not asked). */
  /* What blocks a test (19 November 2026: Daniel's fly study ended with "No test was chosen" and nothing to say why).
     When no test can be chosen, each answer below is set, on its own, to its plainest alternative; an answer whose
     change alone would give a test is named as blocking it. The reason is the chooser's own sentence. The trial shows
     this list on the check screen, before the plan is sealed: { reason, answers: [{ screen, what, instead, test }] }.
     screen is the question's id in questions.json; what and instead are plain words. An empty answers list means no
     single answer unblocks it (the reason still says why). */
  const BLOCKERS = [
    { key: 'kind', screen: 'o_measures', what: 'what kind of value the main result is', alts: [['number', 'a number read off']] },
    { key: 'pool', screen: 's_pool_which', what: 'which readings are pooled', alts: [[null, 'each reading from one']], when: f => !!f.rowUnit, set: f => Object.assign({}, f, { rowUnit: null }) },
    { key: 'holders', screen: 'o_together', what: 'whether they share a holder', alts: [[null, 'kept alone']], when: f => !!(f.holders && f.holders.shared), set: f => Object.assign({}, f, { holders: { shared: false } }) },
    { key: 'sexQ', screen: 'q_sex', what: 'whether to ask if it acts differently in females and males', alts: [['allow', 'take sex into account']] },
    { key: 'second', screen: 'q_second', what: 'whether something else is varied on purpose', alts: [['no', 'no']] },
    { key: 'lineQ', screen: 'q_line', what: 'whether to ask if it acts differently in each strain or line', alts: [['allow', 'take it into account']], when: f => !!(f.lines && f.lines.q === 'yes'), set: f => Object.assign({}, f, { lines: Object.assign({}, f.lines, { q: 'allow' }) }) },
    { key: 'course', screen: 'q_course', what: 'which answer to take from the readings over time', alts: [['last', 'the difference at the last reading']] },
    { key: 'when', screen: 'o_when', what: 'when it is measured', alts: [['end', 'once, at the end']] },
    { key: 'amounts', screen: 'o_amounts', what: 'how many amounts or other things are given', alts: [['one', 'one amount only']] },
    { key: 'cross', screen: 'o_cross', what: 'whether each one has both, one after the other', alts: [['no', 'no, different ones on each side']] },
    { key: 'several', screen: 'q_main', what: 'how many main results there are', alts: [[null, 'one main result']], when: f => !!(f.several && f.several.items && f.several.items.length > 1), set: f => Object.assign({}, f, { several: null }) },
    { key: 'differs', screen: 'o_differs', what: 'whether some get something the others do not', alts: [['yes', 'yes']], when: f => f.differs === 'nd' },   // not for 'no': a study that compares nothing is described, which is not a fault (Stefan trial, run 2)
    { key: 'tied', screen: 'r_check', what: 'what belongs to one side only', alts: [[null, 'every side in each level']], when: f => (f.tied || []).length > 0 || (f.blocksCant || []).length > 0, set: f => Object.assign({}, f, { tied: [], blocksCant: [] }) },
  ];
  // the words (blockers-words.json, inlined by build.mjs as TrialBlockerWords; load.mjs does the same for the tests)
  function blockerWords(f, detail) {
    const BW = globalThis.TrialBlockerWords || (typeof window !== 'undefined' && window.TrialBlockerWords) || { patterns: [], answers: {} };
    const W = f.words || {}, fillW = s => String(s || '').replace(/\{(subjects|subject|holders|holder)\}/g, (m, k) => W[k] || { subjects: 'subjects', subject: 'subject', holders: 'holders', holder: 'holder' }[k]);
    const m = /^One of the main results \((.*?)\) has no test: ([\s\S]*)$/.exec(detail), inner = m ? m[2] : detail;
    const p = (BW.patterns || []).find(x => new RegExp(x.match, 'i').test(inner)) || { code: 'not_built', reason: '', todo: '' };
    return { code: p.code, reason: (m ? `For one of your main results (${m[1]}): ` : '') + fillW(p.reason), todo: fillW(p.todo), words: BW.answers || {} };
  }
  function blockersOf(f, ch) {
    const detail = plain(ch.unsupported) || (ch.describe ? 'The readings are described without a test.' : 'No test fits these answers.'), answers = [];
    const bw = blockerWords(f, detail), aw = b => Object.assign({ key: b.key, screen: b.screen, what: b.what, instead: b.alts[0][1] }, (bw.words[b.key] || {}));
    for (const b of BLOCKERS) {
      const on = b.when ? b.when(f) : f[b.key] != null && f[b.key] !== b.alts[0][0];
      if (!on) continue;
      let g; try { g = b.set ? b.set(f) : Object.assign({}, f, { [b.key]: b.alts[0][0] }); } catch (e) { continue; }
      let c; try { c = chooseCore(g); } catch (e) { c = null; }
      if (c && c.id && !c.describe) answers.push(Object.assign(aw(b), { test: String(c.name || c.id) }));
    }
    // no single answer unblocks it: two answers changed together (three things asked about at once needs two of them
    // taken into account instead); each pair is listed as two entries with the same group number
    if (!answers.length) {
      const on = BLOCKERS.filter(b => (b.when ? b.when(f) : f[b.key] != null && f[b.key] !== b.alts[0][0]));
      const put = (b, g) => (b.set ? b.set(g) : Object.assign({}, g, { [b.key]: b.alts[0][0] }));
      let group = 0;
      for (let i = 0; i < on.length; i++) for (let j = i + 1; j < on.length; j++) {
        let c; try { c = chooseCore(put(on[j], put(on[i], f))); } catch (e) { c = null; }
        if (c && c.id && !c.describe) { group++; [on[i], on[j]].forEach(b => answers.push(Object.assign(aw(b), { test: String(c.name || c.id), together: group }))); }
      }
    }
    // no single answer or pair unblocks it (spec review, 19 November 2026): name every answer that has a part in it,
    // as one group to change together, so the trial can always point back to the questions
    if (!answers.length) {
      const on = BLOCKERS.filter(b => (b.when ? b.when(f) : f[b.key] != null && f[b.key] !== b.alts[0][0]));
      on.forEach(b => answers.push(Object.assign(aw(b), { test: '', together: 'all' })));
    }
    return { code: bw.code, reason: bw.reason, todo: bw.todo, detail, answers };
  }
  /* No guessing (job no-guessing, 4 Dec 2026; Daniel: Tally must never guess a fact that can change the result). A fact
     that changes the test or the result and is "not decided" or "not sure" is open: no test is chosen until it is
     answered, and nothing is filled in for it. The question flow holds each part until its open facts are answered
     (engine.js openRequired) and passes any still open as f.open; this check is the same rule for every other caller.
     Each entry: { key, screen (the question's id in questions.json), what (plain words) }. */
  /* The one rule for "answered", shared with the question flow (engine.js openRequired calls it): no answer, or "Not sure" /
     "Not decided yet" / "I don't know", is open, unless the question accepts Not sure (unsure_ok in questions.json), in which
     case that answer counts as answered and the chooser takes the default it stands for (and says so in "assumed"). */
  const UNSURE_IDS = ['nd', 'ns', 'dk', 'unsure'];
  const isOpenAnswer = (a, unsureOk) => !a || typeof a !== 'object' || (!unsureOk && (a.nd === true || UNSURE_IDS.includes(a.id)));
  function openOf(f) {
    // Not sure on how long subjects are checked stays open when subjects share a holder and some result is a time that not every subject reaches (L4k, 10 Dec 2026): the share test needs a named end
    const endNeeded = !!(f.holders && f.holders.shared) && ((f.kind === 'time' && !f.allReach) || (f.several && Array.isArray(f.several.items) && f.several.items.some(x => x.kind === 'time' && !x.allReach)));
    const out = [], add = (key, screen, what) => { if (!(Array.isArray(f.unsureOk) && f.unsureOk.includes(screen) && !(screen === 'o_length_event' && endNeeded))) out.push({ key, screen, what }); };   // f.unsureOk: the screens the flow accepts Not sure on
    const nd = v => v === 'nd', ns = v => v === 'ns' || v === 'nd';
    if (f.differs !== 'yes') return out;   // nothing given on purpose, or not decided: chooseInner already gives no test and says why
    if (nd(f.cross)) add('cross', 'o_cross', 'whether each one could have both, one after the other');
    if (nd(f.amounts)) add('amounts', 'o_amounts', 'whether more than one amount, or something else, is given');
    if (nd(f.amountWho)) add('amountWho', 's_amount_who', 'who decides how much each one gets');
    if (nd(f.second)) add('second', 'q_second', 'whether anything else differs on purpose');
    if (f.second === 'yes' && f.secondInfo && nd(f.secondInfo.crossed)) add('secondMix', 'q_second_mix', 'whether every combination is used');
    if (nd(f.when)) add('when', 'o_when', 'when it is measured');
    // each only where its question is asked (questions.json "when"): a caller may fill a question not shown with 'nd'
    const time = f.kind === 'time', both = f.cross === 'both';
    if (time && nd(f.checks)) add('checks', 'o_when_event', 'how often they are checked');
    if (time && nd(f.endLen)) add('endLen', 'o_length_event', endNeeded ? 'how long they are checked (the end is needed because subjects sharing a holder are compared by the share that had the event by then)' : 'how long they are checked');
    if (time && both && nd(f.again)) add('again', 'o_again', 'whether it can happen again to the same one');
    if (time && both && f.again === 'yes' && f.holders && f.holders.shared && nd(f.recognisable)) add('recognisable', 'o_recognise', 'whether each one can be told apart in both periods');
    if (f.when !== 'end' && ns(f.course)) add('course', 'q_course', 'which answer to take from the readings over time');
    if (ns(f.sexQ)) add('sexQ', 'q_sex', 'whether to ask if it acts differently in females and males');
    if (f.lines && ns(f.lines.q)) add('lineQ', 'q_line', 'whether to ask if it acts differently in each strain or line');
    if (ns(f.scale)) add('scale', 'q_zero', 'whether the value can be zero or below zero');
    const sv = f.several, mains = sv && Array.isArray(sv.items) ? sv.items.filter(x => x.role === 'main').length : 0;
    if (mains > 1 && ns(sv.rule)) add('several', 'q_both', 'whether one change is enough or all must change');
    (f.unsure || []).forEach(u => add('unsure', String(u.screen || ''), `whether every side was in each level of ${u.label}`));
    for (const o of Array.isArray(f.open) ? f.open : []) if (o && !out.some(x => x.screen === o.screen)) add('open', String(o.screen || ''), String(o.what || ''));
    return out;
  }
  function notAnswered(f, open) {
    const say = 'Not answered yet: ' + open.map(o => o.what).filter(Boolean).join('; ') + '. Tally needs these answers to choose the test.';
    const todo = 'Answer the questions listed; Tally then chooses the test.';
    return { follow: null, label: 'not answered', row: null, coverage: [], id: null, name: '', why: '', cautions: [], assumed: [], unsupported: say, k: 0, factors: 'one', summary: null, start: false, blocks: [],
      open: open.map(o => o.screen), blockers: { code: 'not_answered', reason: say, todo, detail: say, answers: open.map(o => ({ key: o.key, screen: o.screen, what: o.what, instead: 'an answer', test: '' })) } };
  }
  function choose(f) {
    const open = openOf(f || {});
    if (open.length) return notAnswered(f, open);
    const ch = chooseCore(f);
    if (!ch.id || ch.describe) ch.blockers = blockersOf(f, ch);
    return ch;
  }
  /* Plan-novice l4l (10 Dec 2026; QUESTIONS.md, "one thing to allow for between two measures"): two measures on the same ones and one
     more thing written down as a number for each (n_allow, f.obs.allow): the correlation of the two allowing for it, Pearson's partial
     correlation (Fisher 1924; the Plan sizes it as partial_cor, Fisher z with n - 3 - 1). Ranks have no partial correlation here: the
     rank correlation is kept and the thing named is said not to be allowed for. */
  function allowFor(f, ch) {
    const o = f.obs || {}, label = String(o.allow == null ? '' : o.allow).replace(/\s+/g, ' ').trim().slice(0, 60).trim();
    if (!label || o.route !== 'relate' || !ch || ch.describe) return ch;
    if (ch.id === 'spearman') { ch.cautions.push(`${label}: not allowed for. With ranks Tally has no correlation that allows for something else, so the rank correlation is given as it is.`); return ch; }
    if (ch.id !== 'pearson') return ch;
    ch.blocks = [{ col: 'other', label, covariate: true }];
    ch.name = `Pearson's partial correlation, allowing for ${label}`;
    ch.why += ` ${label} is written down as a number for each one and could move both, so the correlation is worked out after the straight-line part of each measure that goes with ${label} is taken out (the partial correlation).`;
    ch.cautions.push(`In the datasheet, enter ${label} as a number for each one, in its own column (a thing of two kinds as 0 and 1).`);
    return ch;
  }
  function chooseCore(f) {
    // nothing given on purpose (job K, 12 November 2026): observed.js
    if (f.differs === 'no' && f.obs && globalThis.TrialObserved) return allowFor(f, globalThis.TrialObserved.choose(f, api));
    const ch = chooseOne(f), sv = f.several;
    if (!sv || !Array.isArray(sv.items) || sv.items.length < 2 || ch.describe || !ch.id) return ch;
    const mains = sv.items.filter(x => x.role === 'main');
    // several main results with three or more sides (statistics manager, 19 November 2026): each result by its own
    // test, decided by its follow-up comparisons (Holm within the result), then Holm across the main results
    if (mains.length > 1 && ch.k > 2) ch.assumed.push('Several main results with three or more sides: each result is compared by its own test and its comparisons with the side without it (or every pair), Holm within the result, then Holm across the main results; which comparison must change for each result is not asked.');
    const rule = mains.length > 1 && sv.rule === 'all' ? 'all' : 'holm';
    if (mains.length > 1 && sv.rule === 'ns') ch.assumed.push('Whether one change is enough or all must change: not sure; one is enough is used (Holm across the main results), the safer rule for false alarms.');
    const items = sv.items.map((it, j) => {
      const c = j === 0 ? Object.assign({}, ch, { cautions: ch.cautions.slice(), assumed: ch.assumed.slice() }) : chooseOne(Object.assign({}, f, { kind: it.kind, allReach: !!it.allReach, scale: undefined, reps: null }));   // job J: the scale and the repeats are asked for the main result only
      if (j && !c.id) ch.cautions.push(`${it.label}: no test for it (${plain(c.unsupported).replace(/\.$/, '')}); described only.`);
      return { j, role: j === 0 ? 'main' : it.role === 'main' ? 'main' : 'secondary', label: String(it.label), name: String(it.name || ''), kind: it.kind, choice: c.id ? c : null };
    }); // job W: a main result with no test is kept, so the refusal below fires (it was filtered out before, and the family shrank silently)
    const noTest = items.find(it => it.role === 'main' && !it.choice);
    if (noTest) { const c = chooseOne(Object.assign({}, f, { kind: noTest.kind, allReach: !!(sv.items.find(x => x.label === noTest.label) || {}).allReach })); return Object.assign(ch, { id: null, name: '', cautions: noDose(ch.cautions), label: c.describe ? c.label : 'not built', unsupported: `One of the main results (${noTest.label}) has no test: ${plain(c.unsupported) || 'Tally has no test for its kind.'} So the main question cannot be answered as a family.` }); }
    const m = items.filter(it => it.role === 'main').length, sec = items.filter(it => it.role === 'secondary').length;
    ch.family = { rule, items: items.map(it => ({ j: it.j, role: it.role, label: it.label, name: it.name, choice: it.choice })) };   // name: the result's measure, as the flow typed it (job dead-paths)
    if (m > 1) ch.why += rule === 'all' ? ` There are ${m} main results and all must change: each is tested at the 5% level and the answer is yes only when every one is below it (the intersection-union test, Berger 1982), so no adjustment is needed.` : ` There are ${m} main results and one change is enough: Holm's method across the ${m} keeps the chance of a false alarm in any of them at 5% (Holm 1979; Statistics policy, rule 10).`;
    if (sec) ch.why += ` The ${sec} result${sec > 1 ? 's' : ''} shown as well ${sec > 1 ? 'are' : 'is'} tested too, Holm among themselves, and labelled secondary: supporting only, never a finding on ${sec > 1 ? 'their' : 'its'} own.`;
    return ch;
  }
  const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
  // Degrees of freedom the model spends beyond the sides (audit item 16, job L): one for each level beyond the first of
  // every block, one for each covariate, one for the start value. Used by "What your study can show".
  function extraTerms(ch) {
    if (!ch) return 0;
    // two-way (science review): every combination has its own mean, so 2 L means in place of 2, plus the start value
    if (ch.id === 'twoway') return (ch.k || 2) * Math.max(2, ch.f2levels || 2) - (ch.k || 2) + (ch.start ? 1 : 0) + (ch.twoBlocks || []).reduce((a, b) => a + Math.max(1, (Number(b.levels) || 2) - 1), 0);
    if (ch.id !== 'additive' && ch.id !== 'ancova') return 0;
    return (ch.blocks || []).reduce((a, b) => a + Math.max(1, (Number(b.levels) || 2) - 1), 0) + (ch.start ? 1 : 0);
  }
  /* Job N (12 November 2026; coverage rows 62 and 63, audit item 6): sex or a block allowed for with a count, a score,
     a yes or no, a category or a time until. The methods agreed by two independent subagents (pipeline/tally-v1/QUESTIONS.md). */
  const STRAT = {
    cmh: { label: 'C62', row: 'C62', why: 'For a yes or no the sides are compared inside each stratum (each combination of the levels of what is allowed for) and the strata added up: the Cochran-Mantel-Haenszel test, without the continuity correction (R uses one by default, so its p is a little larger), with the Mantel-Haenszel common odds ratio and the Robins-Breslow-Greenland interval (Mantel and Haenszel 1959; Robins, Breslow and Greenland 1986). It stays valid when the strata are small, where logistic regression with a term for each stratum is biased. A stratum with one side or one outcome only adds nothing.' },
    gcmh: { label: 'C62 (generalised)', row: 'C62', why: 'The sides are compared inside each stratum (each combination of the levels of what is allowed for) and the strata added up: the generalised Cochran-Mantel-Haenszel test for general association (Landis, Heyman and Koch 1978, Int Stat Rev 46:237), which extends the stratified 2 x 2 test to more sides or outcomes and stays valid when the strata are small.' },
    vanelteren: { label: 'C63', row: 'C63', why: "Tally compares counts and scores by their ranks; with a block it ranks inside each stratum (each combination of the levels of what is allowed for) and adds the strata up, each weighted as van Elteren proposed: van Elteren's stratified rank test (van Elteren 1960), computed as the Cochran-Mantel-Haenszel mean-score statistic with modified ridit scores (Landis, Heyman and Koch 1978), from a chi-square with 1 df." },
    vanelteren3: { label: 'C63', row: 'C63', why: "Tally compares counts and scores by their ranks; with a block it ranks inside each stratum and adds the strata up: the Cochran-Mantel-Haenszel mean-score statistic with modified ridit scores (Landis, Heyman and Koch 1978), the extension of van Elteren's test (1960) to three or more sides, from a chi-square with one df fewer than the sides." },
    stratlogrank: { label: 'C64 (stratified)', row: 'C64', why: 'The log-rank test is worked out inside each stratum (each combination of the levels of what is allowed for) and the strata added up, so each stratum keeps its own pattern of events over time (Peto and Peto 1972; as R survdiff with strata()). Tally gives no hazard ratio here.' },
  };
  const api = { ENGINE_ONLY, amountLevels, decide, recommendFor, choose, openOf, isOpenAnswer, chooseCore, blockersOf, BLOCKERS, chooseOne, chooseInner, tiedOf, extraTerms, TEST_NAMES, NAMES, BUILT };
  if (typeof window !== 'undefined') window.TrialChoice = api;
  if (typeof globalThis !== 'undefined') globalThis.TrialChoice = api;
})();
