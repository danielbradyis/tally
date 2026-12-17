/* Tally's test chooser: the decision tree (tally/docs/decision-tree.md), one row per branch, the tests Tally has
   built (BUILT) and the tree's answer limited to them (recommendFor). decide() is pure: the answers (question,
   design, factors, within, contrast, kind, growth, focus) and the facts about the data (k groups or conditions, positive:
   every value above zero, outcomes: number of outcome categories) give the row, the test and why. A normality or
   variance test never enters it. Moved out of wizard.js on 29 November 2026 with no change to the text between
   the two lines of the form "const BUILT" and "recommendFor"; tools/session-tester/choice.js keeps a copy that
   test/choice.test.mjs checks against this file. Global: TestChooser.
   MIT License, Copyright (c) 2026 Daniel Brady. */
(function (root) {
  'use strict';
  const BUILT = new Set(['welch', 'student', 'logwelch', 'mannwhitney', 'pairedt', 'logpairedt', 'wilcoxon', 'welchanova', 'anova', 'logwelchanova', 'kruskal',
    'pearson', 'spearman', 'onesample', 'logonesample', 'wilcoxon1', 'rmanova', 'logrmanova', 'friedman', 'twoway', 'logtwoway', 'kaplanmeier', 'blandaltman', 'kappa', 'wkappa', 'fourpl', 'fisher', 'chisq', 'mcnemar', 'cochranq', 'binomial', 'chisqgof', 'mixedanova', 'ancova', 'additive', 'cox3', 'nbthreeway', 'ordinal3', 'logit3', 'nbtwoway', 'ordinal2', 'logit2',
    /* job survival extras, 5 Dec 2026 */ 'coxinteraction', 'vialfrailty', 'clusteredcat', 'catslope',
    /* job allow-for, 6 Dec 2026 */ 'cmh', 'gcmh', 'vanelteren', 'vanelteren3', 'stratlogrank', 'icluster',
    /* crossover set, job dead-ends crossover builder, 5 Dec 2026 */ 'xover', 'logxover', 'xoverrank', 'mainlandgart', 'crossover3', 'crossovertime', 'splitsex',
    /* the checks of the data, job stats-g1-s2, 9 Dec 2026 (families/checks.js) */ 'one_variance', 'distribution_fit', 'mardia', 'box_m', 'bartlett_box',
    /* two-sample tests, job stats-g2-s1, 10 Dec 2026 (families/twosample.js) */ 'yuen', 'kstwo', 'moses', 'wald_wolfowitz',
    /* job stats-g2-s2, 10 Dec 2026 (families/twosample.js, knownsd.js, nested.js, summary.js) */ 'brunnermunzel', 'zknown', 'nestedt', 'nestedanova', 'fromsummary',
    /* the block designs, job stats-g3-s1, 10 Dec 2026 (families/blocks.js) */ 'rcbd', 'latin_square', 'split_plot', 'strip_plot',
    /* designed experiments, job stats-g3-s2, 10 Dec 2026 (families/doe.js) */ 'factorial_effects', 'lenth', 'fractional_factorial', 'plackett_burman', 'response_surface',
    /* mixtures, robust parameter design and optimal designs, job stats-g3-s3, 10 Dec 2026 (families/mixture.js) */ 'mixture_fit', 'robust_parameter_design', 'd_optimal_design', /* job stats-g3-s4 */ 'mixture_design', 'extreme_vertices_design', 'mixture_process_design', 'mixture_process_fit', 'dynamic_taguchi',
    /* job stats-g3-s5, 10 Dec 2026 (families/groupmeans.js, families/pickedcols.js): each its own engine door */ 'brownforsythe', 'trend_contrasts', 'tukey_nonadditivity', 'audps', 'dispersion_effects', 'conjoint',
    /* trials of many entries, job stats-g3-s4, 10 Dec 2026 (families/trials.js): each its own engine door */ 'incomplete_block_analysis', 'augmented_analysis', 'heritability', 'finlay_wilkinson', 'stability_statistics', 'ammi', 'gge_biplot', 'waasb',
    /* layouts of trials, job stats-g3-s4 phase 2 (families/trialplan.js): engine doors */ 'alpha_design', 'augmented_design',
    /* more mixed models, job stats-g7-s2, 10 Dec 2026 (families/mixedmore.js): each its own engine door */ 'mixed-slopes-ladder', 'mmrm', 'logmmrm', 'glmm',
    /* equivalence, average bioequivalence and the washout check, job stats-g4-s1, 10 Dec 2026 (families/equivalence.js) */ 'tost', 'logtost', 'average_bioequivalence', 'washout_check',
    /* a family of P values, job stats-g5-s1, 10 Dec 2026 (families/padjust.js) */ 'holm', 'bonferroni', 'sidak', 'hochberg', 'hommel', 'fixed_sequence', 'benjamini_hochberg', 'benjamini_yekutieli', 'benjamini_krieger_yekutieli', 'storey_q',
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
  const api = { decide, recommendFor, BUILT, NAMES };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.TestChooser = api;
})(typeof window !== 'undefined' ? window : globalThis);
