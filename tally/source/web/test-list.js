/* Tally's list of tests (Oscail Office), the pick step of the Result page (design analyse A2, picture A-1; spec 2.4,
   TS-P-1 to TS-P-4, TS-W-2; Daniel, 24 Nov 2026: "look through the statistics to see what's on offer, to see what they're
   good for, what they're not good for ... the most appropriate test, then alternative tests that are less robust for the
   data set, and then not possible tests, but they should still be able to select them ... this test needs X number of
   groups, you have X number of groups"). Every test a family file registers (families/registry.js) is listed, in three
   parts: Tally's choice with the plain reason it fits; the others that can run on these data; and the ones that cannot,
   each with the plain reason, still selectable. Each test has one line of what it is good for and one of what it is not
   good for (WORDS below; each line comes from lessons.json: the test's \"answers\" and the assumptions it names, and the
   chooser's own texts in test-chooser.js: docs/jobs/browse-all-tests/LIST-WORDS.md gives the source of every line).
   No statistics here: whether a test can run is decided by result.js from the hand-over and the family's fits(); this
   file words it, orders the list and draws it. Text reaches the page only through el's text, every word through tr.
   Global: TallyTestList (and module.exports, for the tests). MIT License, Copyright (c) 2026 Daniel Brady. */
(function (root) {
  'use strict';
  /* id: [good for, not good for, why it fits these data]. {many} and {one} are the user's own words for what is counted
     (plants, mice), {k} the number of groups or conditions. One plain line each. */
  const WORDS = {
    /* job stats-g5-s3, 10 Dec 2026 (families/meanscompare.js, families/multit.js, families/pfamily.js): what is set by design comes first in each line */
    williams_trend: ['Whether values rise, or fall, steadily with dose against a control, and from which dose on.', 'Doses with no natural order, or a response that rises and then falls.', 'A control and 2 or more doses in order, each of different {many}, measured as numbers.'],
    shirley_williams: ['Whether values rise, or fall, steadily with dose against a control, using ranks.', 'Doses with no natural order, or a response that rises and then falls.', 'A control and 2 or more doses in order, each of different {many}, with scores or counts.'],
    anom: ['Which of three or more group means stand out from the grand mean, in one chart.', 'Comparing pairs of groups, or groups that differ in spread.', '{k} groups of different {many} with equal spread, measured as numbers.'],
    anom_proportions: ['Which of three or more groups have a share of yes that stands out from the overall share.', 'Groups with very few yes or very few no answers.', '{k} groups of different {many}, each answered 1 for yes or 0 for no.'],
    hsu_mcb: ['Which of three or more groups could have the largest, or smallest, mean.', 'Comparing every pair, or groups that differ in spread.', '{k} groups of different {many} with equal spread, measured as numbers.'],
    compact_letters: ['Showing which of three or more groups differ as letters over a plot: groups sharing a letter were not shown to differ.', 'More than 10 groups, or groups that differ in spread.', '{k} groups of different {many} with equal spread, measured as numbers.'],
    multiple_t_tests: ['Comparing two groups on many measurements at once, each with a t test adjusted for all of them, with a volcano plot.', 'One measurement, or the same {many} measured twice.', 'Two groups of different {many} and 2 or more measurement columns.'],
    co_primary: ['Several primary endpoints that must all succeed, each tested at the full level.', 'Endpoints where any one success is enough, which need an adjustment.', 'One P value per endpoint, one row each.'],
    graphical_procedure: ['Testing primary and key secondary hypotheses along a graph of weights set in the plan before the data.', 'A graph chosen after seeing the P values.', 'One P value per hypothesis, and a graph sealed in the plan.'],
    gatekeeping: ['Testing families of hypotheses in a fixed order, the primary family first, as set in the plan before the data.', 'An order chosen after seeing the P values.', 'One P value per hypothesis, a column naming its family, and a kind sealed in the plan.'],
    welch: ['Comparing the averages of two groups of different {many}.', 'Scores, yes-or-no answers, or the same {many} measured twice.', 'Two groups of different {many}, measured as numbers.'],
    student: ['Comparing the averages of two groups that are equally variable.', 'Groups that differ in spread, or the same {many} measured twice.', 'Two groups of different {many} with equal spread.'],
    logwelch: ['How many times larger one group is than the other.', 'Values of zero or below, or the same {many} measured twice.', 'Two groups of different {many}, and the values change by percentages.'],
    mannwhitney: ['Whether values in one group tend to be larger than in the other.', 'Very small groups, or a difference in medians when the group shapes differ.', 'Two groups of different {many}, with scores or counts.'],
    pairedt: ['Whether the average change within the same {many} differs from zero.', 'Different {many} in each condition.', 'The same {many} measured twice, as numbers.'],
    logpairedt: ['By what factor values change within the same {many}.', 'Values of zero or below, or different {many} in each condition.', 'The same {many} measured twice, and the values change by percentages.'],
    wilcoxon: ['Whether changes within the same {many} are mostly up or mostly down.', 'Very few pairs, or different {many} in each condition.', 'The same {many} measured twice, with scores or counts.'],
    welchanova: ['Comparing the averages of three or more groups of different {many}.', 'Scores, yes-or-no answers, or the same {many} measured repeatedly.', '{k} groups of different {many}, measured as numbers.'],
    anova: ['Comparing the averages of three or more groups that are equally variable.', 'Groups that differ in spread, or the same {many} measured repeatedly.', '{k} groups of different {many} with equal spread.'],
    logwelchanova: ['Whether three or more groups differ by a factor.', 'Values of zero or below, or the same {many} measured repeatedly.', '{k} groups of different {many}, and the values change by percentages.'],
    kruskal: ['Whether values in some of three or more groups tend to be larger.', 'A difference in medians when the group shapes differ.', '{k} groups of different {many}, with scores or counts.'],
    onesample: ['Whether the average of one group differs from a known value.', 'Comparing groups with each other.', 'One group and a known value, measured as numbers.'],
    logonesample: ['Whether the typical value of one group differs from a known value, as a ratio.', 'Values of zero or below, or comparing groups with each other.', 'One group and a known value, and the values change by percentages.'],
    wilcoxon1: ['Whether values lie mostly above or mostly below a known value.', 'Very few values, or comparing groups with each other.', 'One group and a known value, with scores or counts.'],
    fisher: ['Whether the share with an outcome differs between two groups.', 'Measurements, or more than two groups.', 'Two groups of different {many}, each answered yes or no.'],
    chisq: ['Whether outcomes differ between three or more groups, or across three or more categories.', 'Measurements, or boxes expected to hold very few {many}.', 'Groups of different {many}, each sorted into categories.'],
    mcnemar: ['Whether the share with an outcome changed between two conditions in the same {many}.', 'Different {many} in each condition, or more than two conditions.', 'The same {many} answered yes or no twice.'],
    cochranq: ['Whether the share with an outcome differs between three or more conditions in the same {many}.', 'Different {many} in each condition.', 'The same {many} answered yes or no under {k} conditions.'],
    binomial: ['Whether the split between two outcomes differs from an expected ratio, such as 3 : 1.', 'Comparing groups with each other, or three or more outcomes.', 'Yes or no answers and an expected ratio.'],
    chisqgof: ['Whether counts in three or more categories differ from an expected ratio, such as 9 : 3 : 3 : 1.', 'Only two outcomes, or categories expected to hold very few {many}.', 'Counts in categories and an expected ratio.'],
    rmanova: ['Whether averages differ between three or more conditions measured on the same {many}.', 'Different {many} in each condition, or scores and counts.', 'The same {many} measured under {k} conditions, as numbers.'],
    logrmanova: ['Whether three or more conditions in the same {many} differ by a factor.', 'Values of zero or below, or different {many} in each condition.', 'The same {many} measured under {k} conditions, and the values change by percentages.'],
    mixedanova: ['Whether groups of different {many}, each measured on every occasion, change differently over the occasions.', 'Scores or counts, or {many} that miss an occasion.', 'Groups of different {many}, each measured on several occasions.'],
    friedman: ['Whether values tend to be larger in some of three or more conditions in the same {many}.', 'Different {many} in each condition.', 'The same {many} measured under {k} conditions, with scores or counts.'],
    twoway: ['Whether two factors, such as diet and sex, each change the average, and whether one changes the effect of the other.', 'Scores or counts, or the same {many} measured repeatedly.', 'Two factors, with different {many} in every combination.'],
    logtwoway: ['Whether two factors each change the typical value by a factor.', 'Values of zero or below, or the same {many} measured repeatedly.', 'Two factors, and the values change by percentages.'],
    kaplanmeier: ['The time until an event, when some {many} had not had the event by the end.', 'Curves that cross, or {many} removed for reasons linked to the event.', 'Time until an event, with some {many} not yet having had it.'],
    blandaltman: ['How closely two methods agree on the same {many}.', 'A difference between the methods that grows as the values get larger.', 'Two methods measured on the same {many}.'],
    kappa: ['How well two raters agree when sorting the same {many} into categories.', 'Ordered scores, or raters who saw each other\'s answers.', 'Two raters sorted the same {many} into categories.'],
    wkappa: ['How well two raters agree on an ordered scale, counting near misses as partial agreement.', 'Raters who saw each other\'s answers.', 'Two raters scored the same {many} on an ordered scale.'],
    fourpl: ['The concentration that gives half the effect (EC50), and how steep the curve is.', 'Data that do not reach both ends of the curve.', 'A response measured at several concentrations.'],
    /* job wire-three, 5 Dec 2026 (the words are listed for Daniel in docs/jobs/wire-three-2026-12-05/NOTES.md) */
    ancova: ['Comparing the end values of groups, allowing for where each {one} started.', 'A start value that the treatment itself changed, or groups whose slopes differ.', 'Groups of different {many}, each with a start value and an end value.'],
    additive: ['Comparing groups while allowing for sex, batch or start day.', 'An effect of the groups that differs from one batch or day to the next.', 'Groups of different {many}, with something to allow for, such as batch.'],
    /* job dead-ends, 5 Dec 2026 */
    nbthreeway: ['Counts, comparing a treatment across two other factors and their interactions, as rate ratios.', 'Counts collected over different times or areas, or a combination where every count is zero.', 'Counts, with three factors.'],
    ordinal3: ['Scores, comparing a treatment across two other factors and their interactions, as cumulative odds ratios.', 'A factor that shifts some score cut-offs and not others.', 'Scores, with three factors.'],
    logit3: ['Yes or no answers, comparing a treatment across two other factors and their interactions, as odds ratios.', 'Very few yes or no answers for the number of combinations.', 'Yes or no answers, with three factors.'],
    nbtwoway: ['Counts, comparing a treatment across another factor and their interaction, as rate ratios.', 'Counts collected over different times or areas, or a combination where every count is zero.', 'Counts, with two factors.'],
    ordinal2: ['Scores, comparing a treatment across another factor and their interaction, as cumulative odds ratios.', 'A factor that shifts some score cut-offs and not others.', 'Scores, with two factors.'],
    logit2: ['Yes or no answers, comparing a treatment across another factor and their interaction, as odds ratios.', 'Very few yes or no answers for the number of combinations.', 'Yes or no answers, with two factors.'],
    cox3: ['The time until an event, comparing a treatment across two other factors and their interactions.', 'Hazards whose ratio changes over time, or combinations with very few events.', 'Time until an event, with three factors.'],
    /* job survival extras, 5 Dec 2026 */
    coxinteraction: ['The time until an event, asking whether the effect of a treatment differs between two lines or the two sexes.', 'Hazards whose ratio changes over time, or a combination with no events.', 'Time until an event, with two factors of two levels each.'],
    clusteredcat: ['Categories, comparing the share in each between groups when several {many} share each vial or cage.', 'Very few vials or cages, or a category seen in only one or two of them.', 'A category for each {one}, with a column saying which holder it was in.'],
    catslope: ['Categories read on several dates, comparing how fast the share in each changes between groups.', 'A change that is not steady over time, or {many} that drop out because of their category.', 'A category for each {one} on each date, with a date column.'],
    vialfrailty: ['The time until an event, comparing groups when several {many} share each vial or cage.', 'Holders of very different sizes in the groups, or hazards whose ratio changes over time.', 'Time until an event, with a column saying which holder each {one} was in.'],
    /* job dead-ends, crossover builder, 5 Dec 2026 (families/crossover.js) */
    xover: ['Each {one} given both conditions in turn, in an order drawn by lot, compared with the period allowed for.', 'An effect that lasts into the next period (carry-over).', 'Each {one} given both conditions in turn, as numbers.'],
    logxover: ['Each {one} given both conditions in turn, compared as a ratio with the period allowed for.', 'An effect that lasts into the next period, or values of zero or below.', 'Each {one} given both conditions in turn, as numbers above zero.'],
    xoverrank: ['Each {one} given both conditions in turn, scores or counts compared by ranks with the period allowed for.', 'An effect that lasts into the next period, or very few {many}.', 'Each {one} given both conditions in turn, as scores or counts.'],
    mainlandgart: ['Each {one} given both conditions in turn, with a yes or no answer each time.', 'Very few {many} whose answer changed.', 'Each {one} given both conditions in turn, answered yes or no.'],
    crossover3: ['Each {one} given three or more conditions in turn, compared with the period allowed for.', 'An effect that lasts into the next period (carry-over).', 'Each {one} given every condition in turn, as numbers.'],
    splitsex: ['Groups of holders, such as cages or classes, each holding both sexes, with what was given reaching whole holders.', 'Holders that hold one sex only, or values on a log scale.', 'Several in each holder, both sexes, one number each.'],
    crossovertime: ['Time to an event that can recur, each {one} given every condition in turn.', 'Events that happen once, such as death, or carry-over.', 'Each {one} timed in every period.'],
    /* job allow-for, 6 Dec 2026 (families/strata.js, families/survival.js) */
    cmh: ['Whether the share with an outcome differs between two groups, compared inside each batch, sex or day taken into account.', 'An effect that goes opposite ways in different batches.', 'Two groups answered yes or no, with something taken into account.'],
    gcmh: ['Whether outcomes differ between groups, compared inside each batch, sex or day taken into account.', 'Ordered scores, or batches with very few {many}.', 'Groups sorted into categories, with something taken into account.'],
    vanelteren: ['Whether values in one group tend to be larger, compared inside each batch, sex or day taken into account.', 'An effect that goes opposite ways in different batches.', 'Two groups with scores or counts, with something taken into account.'],
    vanelteren3: ['Whether values in some of three or more groups tend to be larger, compared inside each batch, sex or day taken into account.', 'Batches with very few {many}.', '{k} groups with scores or counts, with something taken into account.'],
    icluster: ['Deaths seen only at checks: whether a treatment acts differently in two lines, {many} sharing vials.', 'Checks far apart, or very few vials.', 'Day last seen alive and day found dead, two lines, shared vials.'],
    stratlogrank: ['The time until an event, compared inside each batch, sex or day taken into account.', 'Curves that cross, or batches with very few events.', 'Time until an event, with something taken into account.'],
    pearson: ['How strongly two measurements rise or fall together in a straight line.', 'Curves, or a few extreme points.', 'Two measurements on each {one}, as numbers.'],
    spearman: ['Whether two measurements tend to rise or fall together, in a line or a curve.', 'Relationships that rise and then fall.', 'Two measurements on each {one}, as scores or following a curve.'],
    /* job stats-g1-s2, 9 Dec 2026 (families/checks.js) */
    one_variance: ['Whether the spread of one group differs from a claimed spread, with a 95% interval for the spread.', 'Values that are not roughly bell-shaped, or comparing groups with each other.', 'One group and a claimed standard deviation, measured as numbers.'],
    distribution_fit: ['Which common shape (bell, skewed, exponential) fits the values best, and whether a bell shape is plausible.', 'Very few values, or comparing groups with each other.', 'One group of measurements.'],
    mardia: ['Whether several measurements taken together follow a multivariate bell shape.', 'Very few {many}, or a check of one measurement alone.', 'Two or more measurements on each {one}, as numbers.'],
    box_m: ['Whether groups share the same pattern of spread and relations among several measurements.', 'Measurements that are far from bell-shaped, or groups with very few {many}.', 'Groups of different {many}, each with two or more measurements.'],
    bartlett_box: ['Whether groups share the same spread of one measurement.', 'Measurements that are far from bell-shaped, where it flags unequal spread too easily.', 'Groups of different {many}, measured as numbers.'],
    /* job stats-g2-s1, 10 Dec 2026 (families/twosample.js) */
    yuen: ['Comparing the typical values of two groups of different {many} when a few values are unusually high or low.', 'Very small groups, or the same {many} measured twice.', 'Two groups of different {many}, measured as numbers.'],
    kstwo: ['Whether two groups of different {many} differ in any way: higher, lower, more spread out or a different shape.', 'Saying how the groups differ, very small groups, or many repeated values.', 'Two groups of different {many}, measured as numbers.'],
    moses: ['Whether a treatment pushed some {many} up and others down, compared with a control group.', 'A treatment that moves the whole group up or down, or the same {many} measured twice.', 'A control group and one other group of different {many}.'],
    wald_wolfowitz: ['Whether the values of two groups of different {many} sit apart when all are put in order from smallest to largest.', 'Saying how the groups differ, or many repeated values.', 'Two groups of different {many}, measured as numbers.'],
    /* job stats-g2-s2, 10 Dec 2026 (families/twosample.js, knownsd.js, nested.js, summary.js) */
    brunnermunzel: ['Whether values in one of two groups of different {many} tend to be higher, when the groups may differ in spread or shape.', 'Very small groups, or the same {many} measured twice.', 'Two groups of different {many}, with scores, counts or skewed values.'],
    zknown: ['Whether the average of one group differs from a known value, when the true SD is known in advance.', 'An SD worked out from these same values, or comparing groups with each other.', 'One group, a known value and a known SD, measured as numbers.'],
    nestedt: ['Comparing the averages of two groups when several {many} share each cage, pot or other holder.', 'Each of the {many} kept alone, or fewer than 2 holders in a group.', 'Two groups of {many} kept in shared holders, measured as numbers.'],
    nestedanova: ['Comparing the averages of three or more groups when several {many} share each cage, pot or other holder.', 'Each of the {many} kept alone, or fewer than 2 holders in a group.', '{k} groups of {many} kept in shared holders, measured as numbers.'],
    fromsummary: ['Comparing groups when only the mean, SD and n of each are known, such as from a published table.', 'Data you have in full, or an n that counts repeated readings rather than independent {many}.', 'The mean, SD and n of each group, typed in.'],
    /* job stats-g3-s1, 10 Dec 2026 (families/blocks.js) */
    rcbd: ['Comparing treatments given once in every batch, day or area, when these differ from each other.', 'A batch, day or area that misses a treatment, or a treatment effect that changes from one batch to the next.', 'Each treatment given once in every batch, day or area.'],
    latin_square: ['Comparing treatments when two sources of difference, such as day and position, are balanced by giving each treatment once in every row and every column.', 'A treatment given twice in one row or column, or a treatment effect that changes from one row to the next.', 'Each treatment once in every row and every column.'],
    split_plot: ['Two factors when one was given to larger units and the other to smaller units inside them, such as a temperature for each batch and a recipe for each tray in it.', 'Both factors given to the same units, or a design with a missing value.', 'Two factors, one given to whole plots and one to subplots inside them.'],
    strip_plot: ['Two factors each laid out in strips, one in rows and the other in columns, repeated in several areas.', 'Either factor given to single plots, or a design with a missing value.', 'Two factors in strips that cross, repeated in several areas.'],
    /* job stats-g3-s2, 10 Dec 2026 (families/doe.js): designed experiments, one run the unit */
    factorial_effects: ['Finding which factors, and which combinations of them, change a result when each factor was set low or high in every combination.', 'Factors with more than two settings, or a design that misses some combinations.', 'Two-level factors set in every combination, one result per run.'],
    lenth: ['Picking out the effects that stand out in a two-level design run once, with no repeat runs to measure the error.', 'A design with repeat runs, which give a direct test, or one where most effects are real.', 'A two-level design with no repeat runs.'],
    fractional_factorial: ['Screening many two-level factors in a fraction of the runs that every combination would need.', 'Telling an effect apart from the interactions mixed with it, or a design that is not a regular fraction.', 'Two-level factors set in a regular fraction of every combination.'],
    plackett_burman: ['Screening many two-level factors for their main effects in few runs, such as 11 factors in 12 runs.', 'Measuring interactions, which are spread in part over the main effects.', 'Two-level factors in a Plackett-Burman layout of runs.'],
    response_surface: ['Finding the settings of two or more numeric factors that give the highest or lowest result, from a central composite or Box-Behnken design.', 'Factors that are categories, or settings far outside the range of the runs.', 'Two or more numeric factors, each at three or more settings.'],
    /* job stats-g3-s3, 10 Dec 2026 (families/mixture.js): mixtures, robust parameter design and optimal designs, one run the unit */
    mixture_fit: ['Finding how the shares of the components of a blend, such as the ingredients of a recipe or a formulation, change a result.', 'Components set freely rather than as shares of a whole, or blends far outside those that were run.', 'Two or more components given as shares that add up to 1, or to 100 as percentages, one result per blend.'],
    robust_parameter_design: ['Finding settings that keep a result on target and steady when conditions that cannot be controlled change, as in Taguchi designs.', 'Runs measured only once, or noise settings that differ from one run to the next.', 'Control factors set in each run, with two or more results of each run under noise settings or repeats.'],
    d_optimal_design: ['Planning the fewest runs that still estimate a chosen model well, when every combination is too many or some cannot be run.', 'Analysing results already measured: this makes a plan of runs to do.', 'A column of the settings of each factor, as numbers, or the possible runs as rows.'],
    /* job stats-g3-s4, 14 Dec 2026 (families/mixture.js): the rest of row 3.14 */
    mixture_design: ['Planning which blends of 2 to 12 components to run to fit a mixture model, as a simplex lattice or a simplex centroid design.', 'Components that each have a lowest or highest allowed share, or blends already run: use the constrained mixture design for limits.', 'The number of components, typed in when you choose this test; no data are needed.'],
    extreme_vertices_design: ['Planning which blends to run when each component of a mixture has a lowest and a highest allowed share, as the vertices and centres of the allowed region.', 'Components with no limits, or analysing blends already measured: this makes a plan of runs to do.', 'The lowest and highest share of each of 2 to 12 components, typed in when you choose this test.'],
    mixture_process_design: ['Planning runs when a mixture is also run at several settings of process variables, such as a temperature or a time, by crossing every blend with every combination of the settings.', 'Analysing results already measured: this makes a plan of runs to do.', 'Columns of the blends, one row each, as shares that add up to 1 or 100, and a column listing the settings of each process variable.'],
    mixture_process_fit: ['Finding how the blend of the components and the settings of process variables together change a result, such as a temperature or a time.', 'Components set freely rather than as shares of a whole, or settings far outside those that were run.', 'A measurement, 2 or more columns of shares that add up to 1 or 100 in each row, and a numeric column for each process variable, one row each run.'],
    dynamic_taguchi: ['Finding settings that keep a result proportional to a signal, such as a dose or a load, and steady, by ranking factors on the signal-to-noise ratio of each run.', 'Runs measured at one signal level only, or when a significance test of each factor is wanted.', 'A column for each factor, and one result column for each level of the signal, with the signal levels typed in.'],
    /* job stats-g3-s5, 10 Dec 2026 (families/groupmeans.js, families/pickedcols.js) */
    brownforsythe: ['Comparing the averages of three or more groups of different {many} when the groups differ in spread.', 'Scores or counts, or the same {many} measured repeatedly.', '{k} groups of different {many}, measured as numbers.'],
    trend_contrasts: ['Whether the average rises, falls or curves across three or more groups in a set order, such as doses, ages or years.', 'Groups with no natural order, or the same {many} measured repeatedly.', '{k} groups in a set order, measured as numbers.'],
    tukey_nonadditivity: ['Whether the effects of two factors add up or combine in another way, when each combination was measured once.', 'Combinations measured more than once, where a two-way ANOVA with the interaction tests this directly.', 'Two factors, with one value in each combination.'],
    audps: ['Summing up how much a reading, such as damage, infection or growth, built up over time in each {one}, as one number.', 'Comparing groups by itself, or {many} read at different times.', 'A reading at several times for each {one}, with a column of the times.'],
    dispersion_effects: ['Finding which two-level factors make a result more or less variable, from a designed experiment.', 'Factors with more than two settings, or a question that needs a P value.', 'Two-level factors set in each run, with one result or several repeats per run.'],
    conjoint: ['Finding how much each feature of a product or option, such as price or size, counts towards the ratings people give it.', 'Choices between options rather than ratings, or features that always change together.', 'A rating of each profile, with a column for each of its features.'],
    /* job stats-g3-s4, 10 Dec 2026 (families/trials.js): trials of many entries, the plot the unit (list voice rule L34: no "block" in these lines) */
    incomplete_block_analysis: ['Comparing many entries, such as varieties, lines or treatments, when each replicate is split into small groups of plots that cannot hold every entry.', 'Small trials where every group of plots holds every entry, or entries that were not randomised.', 'Many entries in small groups of plots within each replicate, each entry once per replicate.'],
    augmented_analysis: ['Screening many new entries grown once each, with a few checks repeated in every group of plots to adjust for differences across the field, bench or room.', 'New entries that were repeated, or no check repeated in every group of plots.', 'A few checks in every group of plots and new entries grown once each.'],
    /* job stats-g3-s4 phase 2 (families/trialplan.js): layouts of trials, no measurement read (no "block", L34) */
    alpha_design: ['Planning a trial of many entries, such as varieties, lines or treatments, when each replicate must be split into small groups of plots that cannot hold every entry.', 'Analysing results already measured: this only makes a layout.', 'A column of the names of the entries, at least 4.'],
    augmented_design: ['Planning a screen of many new entries, each tested once, with a few checks repeated in every group of plots.', 'Analysing results already measured: this only makes a layout.', 'A column of the new entries and a column of 2 or more checks.'],
    heritability: ['How much of the variation between entries, such as varieties, lines or families, is inherited, with the adjusted mean (BLUE) and prediction (BLUP) of each entry.', 'Entries that are not a sample of a wider population, or one plot of each entry only.', 'Entries in 2 or more replicates, at one site or several.'],
    finlay_wilkinson: ['How each entry responds to better or poorer sites or environments, as the slope of its mean on the site mean.', 'Fewer than 3 sites, or sites that do not span a range of conditions.', 'Every entry measured at 3 or more sites or environments.'],
    stability_statistics: ['Ranking entries by how stable they are across sites or environments, with the usual stability measures side by side.', 'Fewer than 3 entries or 3 sites, or an entry missing from a site.', 'Every entry measured at every one of 3 or more sites.'],
    ammi: ['Splitting the way entries rank differently from site to site into a few main patterns, to see which entries suit which sites.', 'Unequal numbers of plots of an entry at a site, or an entry missing from a site.', 'Every entry at every one of 3 or more sites, with the same number of plots each.'],
    gge_biplot: ['Picturing which entries do best where, and which sites rank the entries alike, in one picture.', 'A formal test of how entries rank differently from site to site, or an entry missing from a site.', 'Every entry measured at every one of 3 or more sites.'],
    waasb: ['Ranking entries by stability and by their mean together, from a mixed model of how they rank differently from site to site.', 'One plot of each entry at every site, or fewer than 3 sites.', 'Entries at 3 or more sites, with more than one plot of some entries at a site.'],
    /* job stats-g4-s1, 10 Dec 2026 (families/equivalence.js): equivalence by two one-sided tests, average bioequivalence, the washout check */
    tost: ['Showing that two groups differ by less than an amount you set in advance, such as two methods, suppliers or batches agreeing within a tolerance.', 'Showing a difference. A test that could not show a difference does not show that two groups are equivalent.', 'Two groups of different {many}, measured as numbers, and the largest difference that would not matter.'],
    logtost: ['Showing that two groups differ by less than a ratio you set in advance, such as 0.8 to 1.25, for values that are always positive.', 'Values that can be zero or below, or a tolerance that is a fixed amount rather than a ratio.', 'Two groups of different {many}, measured as positive numbers, and the ratio margins.'],
    average_bioequivalence: ['Applying the fixed 80% to 125% rule to two products or methods, each {one} having both in turn: it tests the ratio of geometric means on the log scale and gives the decision, which the plain crossover analysis does not.', 'Limits other than 80% to 125%. For groups of different {many}, use the equivalence test on log values, with your own margins.', 'Each {one} given both conditions in turn, in an order drawn by lot, measured as positive numbers.'],
    washout_check: ['Checking a crossover of two conditions for an effect that lasts into the next period (carry-over), beside the main analysis.', 'Choosing the analysis: the check has little power, and choosing by it gives more false positives.', 'Each {one} given both conditions in turn, in an order drawn by lot, as numbers.'],
    /* job stats-g7-s2, 10 Dec 2026 (families/mixedmore.js): more mixed models; the unit follows the design (no "block", L34) */
    'mixed-slopes-ladder': ['Comparing 2 groups when each {one} is read several times, giving each {one} its own slope for the group or a covariate, simplified only if the fit fails.', 'Three or more groups, scores or counts, or {many} grouped inside larger units, such as cages or classes.', 'Two groups, several readings of each {one}, measured as numbers.'],
    mmrm: ['Whether groups of {many} differ over a fixed set of visits, using every reading, with missed visits allowed and the pattern over the visits chosen before the data.', 'Readings at irregular times, scores or counts, or {many} grouped inside larger units, such as cages or classes.', 'Groups of {many}, each measured as numbers at the same visits.'],
    logmmrm: ['Whether groups of {many} differ by a factor over a fixed set of visits, using every reading, with missed visits allowed.', 'Values of zero or below, readings at irregular times, or {many} grouped inside larger units, such as cages or classes.', 'Groups of {many}, each measured at the same visits, and the values change by percentages.'],
    glmm: ['Comparing 2 groups on counts or yes-or-no answers when each {one}, or each cage, plot or class, gives several rows, with it as a random effect.', 'Three or more groups, or measurements that are numbers on a scale.', 'Two groups of {many}, or of cages, plots or classes, each giving several counts or answers.'],
    /* end of job stats-g7-s2 */
    /* job stats-g5-s1, 10 Dec 2026 (families/padjust.js): a family of P values, one row for each test. Each line names what the method controls:
       the family-wise error rate (the chance of even one false positive) or the false discovery rate (the share of false positives among the hits) */
    holm: ['Adjusting several P values so the chance of even one false positive stays at your level, however the tests are related.', 'Hundreds of tests screened for leads, where a few false positives among many hits are acceptable.', 'A column of P values, one row for each test.'],
    bonferroni: ['The simplest adjustment of several P values, keeping the chance of even one false positive at your level.', 'Many tests, where Holm finds every result Bonferroni finds and often more, with the same guarantee.', 'A column of P values, one row for each test.'],
    sidak: ['Adjusting P values from independent tests, keeping the chance of even one false positive at your level.', 'Tests that may be related, such as several measures of the same {many}.', 'A column of P values from independent tests, one row for each test.'],
    hochberg: ['Adjusting P values from independent or positively related tests, keeping the chance of even one false positive at your level and finding more than Holm.', 'Tests that may pull in opposite directions, where only Holm or Bonferroni hold.', 'A column of P values from independent or positively related tests.'],
    hommel: ['Adjusting P values from independent or positively related tests, keeping the chance of even one false positive at your level and finding at least as much as Hochberg.', 'Tests that may pull in opposite directions, where only Holm or Bonferroni hold.', 'A column of P values from independent or positively related tests.'],
    fixed_sequence: ['Tests ranked by importance before the data are seen, each at your full level, keeping the chance of even one false positive at that level, until the first one that is not significant.', 'An order chosen after seeing the data, or tests of equal importance.', 'A column of P values in an order fixed before the data were seen.'],
    benjamini_hochberg: ['Screening many tests for leads, keeping the expected share of false positives among the hits at your level.', 'Confirming a few planned results, where even one false positive matters.', 'A column of P values from a family marked as screening in the sealed plan.'],
    benjamini_yekutieli: ['Screening many tests for leads when they may be related in any way, keeping the expected share of false positives among the hits at your level.', 'Confirming planned results, or independent tests, where Benjamini-Hochberg finds more.', 'A column of P values from a family marked as screening in the sealed plan.'],
    benjamini_krieger_yekutieli: ['Screening many independent tests for leads, finding more hits than Benjamini-Hochberg when many tests have a real effect, with the expected share of false positives among them at your level.', 'Confirming planned results, or tests that may be related in any way.', 'A column of P values from a family marked as screening in the sealed plan.'],
    storey_q: ['Screening hundreds or thousands of tests, giving each a q-value: the expected share of false positives among the hits up to that test.', 'A few dozen P values or fewer, where the share of tests with no effect is only roughly known, or confirming planned results.', 'A column of P values from a family marked as screening in the sealed plan.'],
    /* end of job stats-g5-s1 */
    /* job stats-g6-s1, 10 Dec 2026 (families/typicalerror.js): test-retest reliability, chosen from the list only */
    typical_error: ['How much a measurement varies when the same test is done twice on the same {many}, and the smallest change worth noticing.', 'Two different methods, where a Bland-Altman analysis fits, or {many} that changed between the two trials.', 'The same {many} measured twice with the same test, as numbers.'],
    /* job stats-g13-s1, 10 Dec 2026 (families/pairedshare.js, symmetry.js, countpicks.js): counts and shares, each chosen from the list only */
    paired_proportion_difference: ['How much the share answering yes changed between two conditions in the same {many}, with its 95% CI.', 'Different {many} in each condition, or a P value alone, where McNemar\'s test fits.', 'The same {many} answered yes or no twice.'],
    symmetry: ['Whether the share in each of several categories changed between two ratings of the same {many}, and whether changes ran more one way than the other.', 'Two categories only, where McNemar\'s test fits, or how closely two raters agree, where kappa fits.', 'Two columns of categories, the same {many} rated twice.'],
    poissonrate: ['A rate of events, such as counts per day, per mL or per square metre, with its exact 95% CI.', 'Comparing rates between groups, or events that cluster together.', 'A column of counts and a column of the amount observed for each.'],
    reri: ['Whether two exposures together change a yes-or-no outcome by more than each alone adds up to, on the additive scale.', 'A common outcome, where odds ratios overstate risk ratios, or exposures that are not yes or no.', 'A yes-or-no outcome and two yes-or-no exposures for each of the {many}.'],
    /* job stats-g13-s2, 11 Dec 2026 (families/diagnostic.js): how well a score or a predicted risk tells two outcomes apart, each chosen from the list only */
    roc: ['How well a score tells two outcomes apart: the ROC curve and the area under it (AUC), with its 95% CI.', 'Choosing a cut-off, or comparing two scores, or several readings of one {one}.', 'A score and a two-valued outcome for each {one}, as numbers and words.'],
    auc_difference: ['Whether one score tells two outcomes apart better than another, measured on the same {many}: the difference of the two areas under the ROC curve (DeLong).', 'Scores measured on different {many}, or one score alone.', 'Two scores and a two-valued outcome for each of the same {many}.'],
    decision_curve: ['Whether acting on a model\'s predicted risks does more good than treating everyone or no one, at each threshold risk (net benefit).', 'Judging how well the risks are calibrated, or a risk that is a percentage.', 'A yes-or-no outcome and a predicted risk from 0 to 1 for each {one}.'],
    prediction_performance: ['How well a model\'s predicted risks tell the outcomes apart and match what happened: the C statistic, Brier score and calibration.', 'A model fitted to these same rows and judged on them, which flatters it, or risks of exactly 0 or 1.', 'A yes-or-no outcome and a predicted risk strictly between 0 and 1 for each {one}.'],
    /* job stats-g12-s1, 11 Dec 2026 (families/survivaltests.js): more tests of the time to an event, each chosen from the list only */
    'logrank-trend': ['Whether the risk of the event rises or falls steadily across two or more groups in an order you give, such as doses from low to high.', 'Groups with no natural order, or a rise then a fall, or groups that are only different kinds.', 'Time until an event, whether it happened, and a group column, for each {one}.'],
    'weighted-logrank': ['Whether the time to an event differs between groups when you want early or late differences to count more, by a weighting you choose.', 'Choosing the weighting after seeing which one gives a small P value, or curves that cross where the plain log-rank test fits.', 'Time until an event, whether it happened, and a group column, for each {one}.'],
    life_table: ['How many {many} remained event-free over each stretch of time, in intervals of a width you choose, with the median time.', 'Comparing groups, or exact times where the Kaplan-Meier curve fits better.', 'Time until an event and whether it happened for each {one}, with no group column.'],
    'parametric-survival': ['The time by which a share of {many} have had the event, from a Weibull, exponential, log-normal or log-logistic curve you choose, with its 95% CI.', 'Times far beyond the longest one observed, or choosing the distribution only because its fit number is best.', 'Time until an event and whether it happened for each {one}, with no group column.'],
    /* job stats-g12-s2, 11 Dec 2026 (families/survivalrisks.js): competing events and deaths known only to fall between checks, each chosen from the list only */
    competing: ['How likely one kind of event is by a time you choose when other events can stop it first, compared between groups with Gray\'s test, with the Fine-Gray ratio.', 'Only one kind of event, where the Kaplan-Meier test fits, or units that share a holder such as a cage.', 'Time until the first event, a status column of what happened, and a group column, for each {one}.'],
    dailychecks: ['How survival differs between groups when each death is known only to fall between two checks, such as daily checks of vials, with the Turnbull curve and a hazard ratio.', 'Exact times of death, where the Kaplan-Meier test fits, or calendar dates, which are not read.', 'For each {one}, the time last seen alive, the time found dead (or empty if still alive at the end) and a group column.'],
    /* job stats-g9-s1, 11 Dec 2026 (families/causalmodels.js): panels, instruments, propensity scores and the E-value, each chosen from the list only */
    hausman: ['Whether the estimates from following the same units over time (firms, patients, regions) differ between fixed effects and random effects, which decides which one to trust.', 'Units seen once, or units that sit inside larger groups such as firms inside countries.', 'An outcome, the regressors, and a column that names each {one} followed over time, with several rows for each.'],
    iv_2sls: ['The effect of one variable on an outcome when the variable is itself affected by hidden factors, using an instrument that moves it, with the strength of the instrument checked.', 'A variable with no instrument, or an instrument that may affect the outcome by another route.', 'An outcome, the variable to instrument, one or more instruments and, if you like, other columns to allow for, for each {one}.'],
    propensity_scores: ['Weights that make a treated and a comparison group alike on the covariates you choose, with the balance before and after and how well the groups overlap.', 'Estimating an effect, matching, or covariates that are not numbers.', 'A column of two treatments and numeric covariates for each {one}; the outcome is not used.'],
    e_value: ['How strong a hidden factor would have to be to explain away an estimate you already have, from a risk ratio, odds ratio, hazard ratio or standardised mean difference.', 'Data in a datasheet: you type the numbers, and it says nothing about bias other than hidden factors.', 'The estimate and, if you have it, its confidence interval.'],
    /* job stats-g11-s1, 11 Dec 2026 (families/labcounts.js): counts and readings of a laboratory sample, each chosen from the list only */
    cfu_count: ['How many colony-forming units a sample holds per mL or g, from the plate counts of a dilution series, with an exact interval.', 'Plates of several samples at once, or counts of things that are not colonies.', 'The dilution and the colony count of each plate, and the amount plated.'],
    mpn: ['How many organisms a sample holds per mL or g, from which tubes at several dilutions were positive, with an interval.', 'Tubes that are all positive, or tubes of several samples at once.', 'For each dilution, the tubes inoculated, the tubes positive and the sample in each tube.'],
    cell_counts: ['Cells per mL from the large squares of a counting chamber, the share of cells alive from live and dead counts, and the doubling time from two counts.', 'Growth curves, and counts in wells or on slides that are not a counting chamber.', 'The counts of the large squares and a dilution factor, the live and dead cells, or two counts with their times.'],
    od_calibration: ['The concentration of unknown samples, read from a straight line through standards of known concentration.', 'Samples outside the standards, or standards that do not lie on a straight line.', 'The concentration and the reading of each standard, and the readings of the samples.'],
    /* job stats-g11-s2, 11 Dec 2026 (families/assays.js): plates and qPCR, each chosen from the list only */
    plate_quality: ['How well the positive and negative controls of one assay plate are separated (Z\u2032, robust Z\u2032, signal to background and window), whether they drift across the plate, and whether the outer wells differ from the inner ones.', 'Plates of several assays at once, or a plate with fewer than 3 control wells of either kind.', 'The value of each well, which wells are positive controls, negative controls, samples or blanks, and the size of the plate.'],
    b_score: ['The value of each well of a screening plate with its row and column effects removed (the B-score), so that wells of different rows and columns can be compared.', 'Effects that are not whole rows or columns (a corner, a cluster, a drift in time), or plates where most wells respond.', 'The value and the position of each well of each plate, and which wells are controls or blanks to leave out.'],
    qpcr_efficiency: ['How efficiently a qPCR assay copies its target, from the Cq of a dilution series, with an interval and the usual 90 to 110% guide.', 'Fewer than 3 dilutions, or a series where the Cq does not fall as the amount rises.', 'The amount of template and the Cq of each well of the dilution series.'],
    qpcr_normalise: ['How many times higher or lower a gene is in each group than in a calibrator group, from Cq values normalised to one or more reference genes, with an interval.', 'Groups with fewer than 2 biological samples, or the same samples measured in two conditions (that design is not on this screen).', 'The sample, group, gene and Cq of each well, the gene to compare, the reference genes and the calibrator group.'],
    /* job stats-g10-s1, 14 Dec 2026 (families/receptor.js): binding and receptor curves, each chosen from the list only */
    binding_saturation: ['How much of a ligand binds as its concentration rises: the maximum binding (Bmax) and the concentration that gives half of it (Kd), with intervals, for one site with or without a non-specific part.', 'Binding at more than one site, or ligand so depleted by binding that its free concentration is much lower than the amount added.', 'The concentration and the binding of each reading.'],
    binding_competitive: ['How well an unlabelled competitor displaces a labelled ligand from one site: its IC50 and, from the labelled ligand concentration and its Kd, its inhibition constant Ki (Cheng and Prusoff), with intervals.', 'Competition at more than one site, or a competitor that changes the labelled ligand in some other way.', 'The competitor concentration (or its log10) and the binding of each reading; the labelled ligand concentration and its Kd if Ki is wanted.'],
    binding_association: ['How fast binding reaches its plateau after a ligand is added: the observed rate kob and the half-time, and, with the ligand concentration and the dissociation rate, the on-rate kon and Kd.', 'Binding that has not started to level off, or ligand that is used up as it binds.', 'The time and the binding of each reading; the ligand concentration and koff if kon is wanted.'],
    binding_dissociation: ['How fast bound ligand comes off after binding is stopped: the dissociation rate koff, its half-life, the starting binding and the part that does not come off.', 'Binding that falls in more than one phase.', 'The time and the binding of each reading.'],
    schild: ['How strongly an antagonist shifts an agonist, from the dose ratios at several antagonist concentrations: the Schild slope, pA2 and the test of whether the slope is 1.', 'Dose ratios from curves that differ in shape or in their top, or an antagonist that is not competitive.', 'The antagonist concentration of each reading, with its dose ratio, or its agonist EC50 and the EC50 with no antagonist.'],
    operational_model: ['The affinity (KA) and the efficacy (tau) of agonists, from several dose-response curves fitted together with the system maximum, slope and affinity shared by every curve (Black and Leff).', 'A single full agonist curve with no known system maximum, or curves from different systems.', 'The concentration, the response and the curve of each reading; the system maximum if there is one curve.'],
    dose_biphasic: ['A dose-response curve with two parts, such as two sites or two mechanisms, giving the potency of each part, the share of the first and the slope of each.', 'A curve with one part (then a simple curve describes it) or fewer than 6 different doses.', 'The dose and the response of each reading.'],
    dose_bell: ['A dose-response curve that rises and then falls, giving the potency of the rise and of the fall, the peak and the final level.', 'A curve that only rises or only falls, or fewer than 6 different doses.', 'The dose and the response of each reading.'],
    /* job stats-g10-s3, 14 Dec 2026 (families/curvetests.js): IC50 rules, curve tests and curves of counts, each chosen from the list only */
    'ic50-rules': ['Which IC50 a dose-response curve lets you report: the relative IC50 needs both plateaus seen in the data; the absolute IC50 needs concentrations on both sides of it. The rule is provisional: its bend points rest on a constant not yet checked against its paper.', 'A curve with only a few concentrations, or one with a zero dose counted as a concentration (a zero dose is a control and is not counted).', 'The concentration and the response of each reading, and the curve (LL3, LL4 or LL5).'],
    'ic50-relative': ['The relative IC50: the concentration half way between the two plateaus of a fitted dose-response curve, with its standard error and a profile-likelihood interval. It is reported only when at least two concentrations lie beyond each bend point of the curve; that rule is provisional.', 'A curve whose plateaus are not both seen, or an IC50 outside the concentrations tested, which is never reported.', 'The concentration and the response of each reading, and the curve (LL3, LL4 or LL5).'],
    'ic50-absolute': ['The absolute IC50: the concentration at which a fitted dose-response curve crosses a response you state (50 per cent of control, for example), with its standard error and an interval. The response column must be on the scale the controls define.', 'A curve that never reaches the response asked for, or fewer than two concentrations on each side of it.', 'The concentration and the response of each reading, the curve (LL3, LL4 or LL5), and the response at which the IC50 is read.'],
    'ic50-across-runs': ['The IC50 of several runs of one assay put together: the geometric mean with its interval, and the mean, SD and SEM of pIC50 (minus log10 of the IC50 in mol/L) over the runs.', 'Several values from one run (average them first), or IC50 values not in a molar unit.', 'One IC50 for each run, and its unit.'],
    'curve-parameter-test': ['Whether one parameter of a fitted curve differs from a value you state (a Hill slope of 1, for example): the estimate, its interval and a P value from the profile likelihood, with the Wald test beside it.', 'A parameter you chose after seeing which value looked interesting, or a curve that does not follow the readings.', 'The number and the reading of each row, the curve, the parameter, and the stated value.'],
    curve_residual_tests: ['Whether a fitted curve follows the readings: the runs test (residuals in streaks of one sign) and, where there are repeated readings, the test of lack of fit against the scatter between replicates.', 'A curve fitted to a few readings: the runs test needs both signs of residual, and the lack-of-fit test needs repeated readings at some values and more values than parameters.', 'The number and the reading of each row, and the curve.'],
    curve_robust: ['A curve fitted so that a few wild readings do not pull it, with the readings flagged as outliers by the ROUT method (at a Q of 1% or 5%) and the ordinary least-squares fit to the readings kept, with standard errors.', 'Data in which the curve, not a stray reading, is the problem, or where every outlier is a real effect.', 'The number and the reading of each row, the curve, and the strictness (Q) of the outlier threshold.'],
    curve_poisson: ['A curve fitted to counts by Poisson likelihood, which respects that a count is a whole number whose spread grows with its mean, with the standard errors, the deviance and the check for overdispersion; the exposure (time or volume counted) can be given.', 'Counts with much more scatter than a Poisson count has, unless you read the quasi-Poisson errors given when overdispersion is found; values that are not whole counts.', 'The number and the count of each row, the curve, and (optionally) the exposure of each count.'],
    /* job stats-g10-s2, 14 Dec 2026 (families/curveforms.js): curves of one response against one number, each chosen from the list only */
    inhibition: ['How an inhibitor changes the rate of an enzyme at different substrate concentrations: four kinds of inhibition fitted to all the readings together and ranked by AIC, with the Vmax, Km and Ki of each and intervals.', 'Readings at one substrate or one inhibitor concentration only, or a rate that is not steady over the time measured.', 'The substrate concentration, the inhibitor concentration and the rate of each reading, with 3 inhibitor concentrations at least, one of them zero.'],
    logisticgrowth: ['How a count or size grows to a ceiling over time: the ceiling (A), the growth rate (k) and the time of fastest growth (m) of a logistic curve, with intervals.', 'Growth that has not started to level off, growth that falls after a peak, or the same subjects measured again and again (use the growth model for those).', 'The time and the size of each reading.'],
    'curve-form': ['A named curve fitted to readings: two-phase decay, Gaussian peak, Lorentzian peak, Boltzmann step, a line with one bend (segmental) or a sine wave, with the estimate of each part, its standard error and its interval.', 'A curve with no reason to take that shape: the fit will draw a line through any data and the numbers then mean nothing.', 'The number and the reading of each row, and which curve to fit.'],
    user_equation_fit: ['Your own equation fitted to readings by least squares, with an estimate, standard error and interval for each parameter. The equation is read as text and never run as code.', 'An equation with more parameters than the readings can tell apart, or starting values far from the answer.', 'The number and the reading of each row, the equation in x with its parameters, and a starting value for every parameter.'],
    linearplateau: ['Where a response stops rising: a straight line that bends into a flat plateau, with the join point, the slope, the plateau and intervals.', 'A response that keeps rising or curves smoothly before it levels off (try the quadratic plateau), or a plateau seen at only one or two values.', 'The amount (such as a dose or a rate of a nutrient) and the response of each reading.'],
    quadraticplateau: ['Where a response stops rising: a curve that rises and bends into a flat plateau, with the join point, the plateau and intervals.', 'A response that rises in a straight line (try the linear plateau), or a plateau seen at only one or two values.', 'The amount (such as a dose or a rate of a nutrient) and the response of each reading.'],
    von_bertalanffy: ['How length or size grows with age towards a final size: the final size (Linf), the growth coefficient (K) and the age at which the size would be zero (t0), with intervals.', 'Growth that is seasonal, or sizes of animals that were measured on the same individuals again and again.', 'The age and the size of each reading.'],
    doseresponse: ['How a response changes with the dose in a field or plot trial: a four-parameter dose-response curve with the dose that gives half of the change (ED50) and its interval, and each dose against the zero dose with the Dunnett adjustment.', 'Fewer than 5 different doses, or no zero dose when the comparison with it is wanted.', 'The dose and the response of each plot.'],
    /* job stats-g9-s2, 14 Dec 2026 (families/interactions.js): effects that differ between groups or depend on another variable, conjoint profiles and mediation, each chosen from the list only */
    interaction_interval: ['The effect of one variable on an outcome in each group, or at chosen values of a number, and whether the effect differs, with an interval for the difference.', 'Saying an effect worked in one group and not in another from their separate P values, or a moderator with very few values.', 'An outcome (a number, or two outcomes), the variable whose effect is studied, and the groups or the number it may depend on.'],
    conjoint_amce: ['The average effect of each level of each attribute on the choice or rating of a profile, from respondents who each judged several profiles, with standard errors clustered by respondent.', 'Ratings of a few fixed products, or fewer than about 30 respondents, where the intervals are too narrow.', 'One row for each profile shown: the answer (1 or 0 for chosen, or a rating), the respondent and the level of each attribute.'],
    mediation: ['How much of the effect of one variable on an outcome runs through one mediator, with a bootstrap interval for the indirect effect.', 'A mediator that was not measured after the cause and before the outcome, or one that is affected by something that also affects the outcome.', 'One row for each unit: the cause, the mediator, the outcome, and any variables to allow for.'],
    mediation_parallel: ['How much of the effect of one variable on an outcome runs through each of two to ten mediators side by side, with bootstrap intervals for each indirect effect, their total and their differences.', 'Mediators where one causes another (use mediators in a chain), or mediators that nearly duplicate each other.', 'One row for each unit: the cause, the mediators, the outcome, and any variables to allow for.'],
    mediation_serial: ['How much of the effect of one variable on an outcome runs through two mediators in a chain (the first causes the second), with bootstrap intervals for the three indirect paths, their total and their differences.', 'Two mediators with no known order, or that nearly duplicate each other.', 'One row for each unit: the cause, the two mediators in causal order, the outcome, and any variables to allow for.'],
    moderated_mediation: ['Whether the indirect effect of one variable on an outcome through a mediator depends on a moderator that changes the path from the cause to the mediator, with bootstrap intervals.', 'A moderator that changes the path from the mediator to the outcome (choose the second-stage test).', 'One row for each unit: the cause, the mediators, the moderator, the outcome, and any variables to allow for.'],
    moderated_mediation_second: ['Whether the indirect effect of one variable on an outcome through a mediator depends on a moderator that changes the path from the mediator to the outcome, with bootstrap intervals.', 'A moderator that changes the path from the cause to the mediator (choose the first-stage test).', 'One row for each unit: the cause, the mediators, the moderator, the outcome, and any variables to allow for.'],
    /* job stats-g11-s3, 13 Dec 2026 (families/platecurve.js): plate normalisation, a standard curve and one curve, each chosen from the list only */
    /* job stats-g10-s4, 13 Dec 2026 (families/bioassay.js): a benchmark dose, two assays of potency and the synergy of two drugs, each chosen from the list only */
    benchmark_dose: ['The dose at which a fitted dose-response curve reaches a chosen small effect (the benchmark dose), with its lower and upper limits (BMDL and BMDU), from counts of subjects affected or a measurement on each subject.', 'Averaging several models and a hybrid benchmark response (not built yet; one model is fitted), or data with no change in response across the doses.', 'The dose of each group or subject and the count affected or the value measured, and the benchmark response (for example 10% extra risk).'],
    parallelline: ['The potency of a test preparation relative to a standard, from parallel straight lines of response on the logarithm of the dose, with Fieller limits and the checks that the assay is valid (regression, parallelism, linearity).', 'More than two preparations, or an assay whose lines are not parallel or not straight (the checks say so and the potency is then not reliable).', 'The preparation, dose and response of each reading, and which preparation is the standard.'],
    sloperatio: ['The potency of a test preparation relative to a standard, from straight lines of response on the dose that meet at a common intercept, with Fieller limits and the checks that the assay is valid (regression, common intercept, linearity).', 'More than two preparations, or an assay whose lines do not meet at dose 0 or are not straight (the checks say so and the potency is then not reliable).', 'The preparation, dose and response of each reading, and which preparation is the standard.'],
    drug_synergy: ['How far the response to two drugs given together lies above or below what four models of no interaction expect (Bliss, highest single agent, Loewe and ZIP), for each pair of doses and on average.', 'A test of whether the synergy is real (a score is a difference from a model, with no P value or interval), or a grid without wells of each drug alone and untreated wells.', 'The dose of each drug and the response of each well, with untreated wells and each drug alone at 2 or more doses, and whether the response is inhibition or viability.'],
    plate_normalise: ['Each well of a plate as a percentage between the 0% signal (the blank wells) and the 100% signal (the control wells) of its own plate. For a cytotoxicity kit that measures LDH, the blank wells are the spontaneous release and the control wells the maximum release.', 'Wells with no control on their plate, or plates whose controls do not differ from their blanks.', 'The reading of each well, which wells are controls, blanks and samples, and the plate of each well.'],
    standard_curve_interpolation: ['The concentration of unknown samples read from a four or five parameter curve fitted to standards, with an interval for each and a flag for readings below the lowest or above the highest standard.', 'Readings outside the two ends of the curve (no value is given), or standards that do not show a curve.', 'The concentration and the reading of each standard, the readings of the unknowns, and the curve (four or five parameters).'],
    curve_area: ['The area under one curve above a baseline, with its standard error when the spread of each point is known, and the area, height and position of each peak.', 'Areas of many subjects compared between groups (use the area test for that), or points with no order along x.', 'The x and y of each point (repeated x values are replicates), and the baseline.'],
    curve_smooth: ['One curve smoothed by a moving average of the points around each point, shown beside the readings.', 'A fitted model with a formula, or points that are not in order along x.', 'The x and y of each point and how many neighbours on each side are averaged.'],
    curve_derivative: ['The slope of one curve at each point, from the points either side of it, or the change of that slope.', 'A smooth derivative of noisy readings (smooth them first), or points that are not in order along x.', 'The x and y of each point, and whether the first or the second slope is wanted.'],
    /* job stats-g5-s2, 10 Dec 2026 (families/posthoc.js): the tests of pairs, chosen with the test of all the groups, by design */
    dunnett: ['Comparing each of three or more groups with one control group you choose, when the groups are equally variable.', 'Comparing the other groups with each other, or groups that differ in spread.', '{k} groups of different {many}, the first a control, with equal spread.'],
    scheffe: ['Comparing every pair of three or more groups, and any other comparison of their averages, even one chosen after seeing the data.', 'Pairs alone, where one-way ANOVA with Tukey\'s test gives narrower intervals.', '{k} groups of different {many} with equal spread.'],
    dunnettt3: ['Comparing every pair of three or more groups that differ in spread, including small groups.', 'Groups with equal spread, where one-way ANOVA with Tukey\'s test has more power.', '{k} groups of different {many} that may differ in spread.'],
    tamhanet2: ['Comparing every pair of three or more groups that differ in spread, with a simple, cautious correction.', 'Many groups, where it is more cautious than Dunnett\'s T3 test.', '{k} groups of different {many} that may differ in spread.'],
    regwq: ['Finding which of three or more equally sized groups differ, step by step from the most different, with more power than Tukey\'s test.', 'Groups of different sizes, or an interval for each difference.', '{k} groups of different {many} with equal spread and equal sizes.'],
    snk: ['Finding which of three groups differ, step by step from the most different.', 'More than three groups: the chance of any false difference rises above 5%.', '{k} groups of different {many} with equal spread.'],
    duncan: ['Sorting groups into sets with similar averages, when missing a real difference matters more than a false one.', 'Any claim that needs the chance of a false difference kept at 5%: this test does not keep it.', '{k} groups of different {many} with equal spread.'],
    gt2: ['Comparing every pair of three or more groups of very different sizes, with an interval for each difference.', 'Groups of equal size, where Tukey\'s test gives narrower intervals.', '{k} groups of different {many} with equal spread.'],
    nemenyi: ['Comparing every pair of three or more conditions measured on the same {many}, after the Friedman test.', 'Different {many} in each condition, or two conditions only.', 'The same {many} measured under {k} conditions, with scores or counts.'],
    /* job stats-g8-s1, 10 Dec 2026 (families/models.js): an outcome related to columns chosen with the test */
    regression: ['How much one measurement changes, on average, for each unit of another, as a straight line with its slope.', 'Two methods that both measure with error, or a relation that curves.', 'An outcome and one other measurement on each {one}, as numbers.'],
    partial_correlation: ['How closely two measurements go together once other measurements that affect both are allowed for.', 'Measurements repeated on the same {many}, or relations that curve.', 'Two measurements and at least one to allow for, on each {one}, as numbers.'],
    tweedie: ['Amounts that are often exactly 0 and otherwise vary widely, such as rainfall, spending or yield, and how they change with one or more predictors.', 'Counts of events, values below 0, or amounts that are never 0.', 'An outcome of amounts, 0 or above, and its predictors on each {one}.'],
    /* job stats-g7-s1, 10 Dec 2026 (families/perunit.js, families/mixedmodels.js): several values from each unit; the unit follows the design (no "block", L34) */
    'cluster-summary': ['Comparing groups when each holder or {one} gives several values, on the mean of each holder, every holder counting the same.', 'Holders that hold more than one group, or only 2 or 3 holders in a group.', 'Groups of holders, each giving several values.'],
    'mixed-fallback-ladder': ['Comparing 2 groups with a mixed model of every value, and the mean of each holder if the model cannot be fitted, both fixed before the data.', 'Three or more groups, or holders that hold more than one group.', 'Two groups of holders, each giving several values.'],
    holders: ['Comparing groups when {many} share holders, with the holder as a random effect, and how much of the spread lies between holders (the ICC).', 'Only 2 or 3 holders in a group, or values that are scores or counts.', 'Groups of {many} in shared holders, measured as numbers.'],
    logholders: ['Comparing groups by a factor when {many} share holders, with the holder as a random effect.', 'Values of zero or below, or only 2 or 3 holders in a group.', 'Groups of {many} in shared holders, and the values change by percentages.'],
    auc: ['Comparing groups on one area under the curve for each {one} read over time, chosen before the data are seen.', '{many} read over different spans of time, or a question about the peak rather than the total.', 'Groups of {many}, each read at several times.'],
    growth: ['Whether groups of {many} change differently over time, using every reading, with missing readings allowed.', 'Scores, counts or yes-or-no answers, or {many} that share holders.', 'Groups of {many}, each measured as numbers at several times.'],
    loggrowth: ['Whether groups of {many} change over time by different factors, using every reading.', 'Values of zero or below, or {many} that share holders.', 'Groups of {many}, each measured at several times, and the values change by percentages.'],
    geeslope: ['Whether a yes-or-no answer or a count changes over time at a different rate between groups, using every reading.', 'Fewer than 10 {many}, or measurements that are numbers on a scale.', 'Groups of {many}, each answered yes or no, or counted, at several times.'],
    /* end of job stats-g7-s1 */
  };
  /* the order of the list inside each part: tests of one kind together, the plainest first; the tests of the same kind as
     Tally's choice come first among the others */
  const GROUPS = [
    ['two groups', ['welch', 'student', 'logwelch', 'mannwhitney', 'yuen', 'kstwo', 'moses', 'wald_wolfowitz', 'brunnermunzel']],
    ['three or more groups', ['welchanova', 'anova', 'logwelchanova', 'kruskal', /* job stats-g3-s5 */ 'brownforsythe', 'trend_contrasts']],
    /* job stats-g5-s2, 10 Dec 2026 (families/posthoc.js): the plainest first, the step-down tests last */
    ['pairs of three or more groups', ['dunnett', 'scheffe', 'dunnettt3', 'tamhanet2', 'gt2', 'regwq', 'snk', 'duncan']],
    ['groups in shared holders', ['nestedt', 'nestedanova']],
    ['the same ones twice', ['pairedt', 'logpairedt', 'wilcoxon']],
    ['the same ones on several occasions', ['rmanova', 'logrmanova', 'friedman', 'nemenyi', 'mixedanova']],
    ['each one given every condition in turn', ['xover', 'logxover', 'xoverrank', 'mainlandgart', 'crossover3', 'crossovertime', /* job stats-g4-s1 */ 'average_bioequivalence', 'washout_check']],
    ['one group and a known value', ['onesample', 'logonesample', 'wilcoxon1', 'zknown']],
    ['from summary statistics', ['fromsummary']],
    ['two factors', ['twoway', 'logtwoway', 'nbtwoway', 'ordinal2', 'logit2']],
    ['allowing for something', ['ancova', 'additive', 'cmh', 'gcmh', 'vanelteren', 'vanelteren3', 'stratlogrank']],
    ['batches and plots', ['rcbd', 'latin_square', 'split_plot', 'strip_plot']],
    ['both sexes in each holder', ['splitsex']],
    ['two measurements', ['pearson', 'spearman']],
    ['checks of the data', ['one_variance', 'distribution_fit', 'bartlett_box', 'mardia', 'box_m']],
    ['agreement', ['blandaltman', 'kappa', 'wkappa', /* job stats-g6-s1 */ 'typical_error']],
    ['counts', ['fisher', 'chisq', 'mcnemar', 'cochranq', 'binomial', 'chisqgof', 'clusteredcat', 'catslope']],
    ['three factors', ['nbthreeway', 'ordinal3', 'logit3']],
    ['time to an event', ['kaplanmeier', 'cox3', 'coxinteraction', 'vialfrailty', 'icluster', 'logrank-trend', 'weighted-logrank', 'life_table', 'parametric-survival', 'competing', 'dailychecks']],
    /* job stats-g9-s1, 11 Dec 2026 (families/causalmodels.js) */
    ['panels, instruments and hidden confounding', ['hausman', 'iv_2sls', 'propensity_scores', 'e_value']],
    /* job stats-g11-s1, 11 Dec 2026 (families/labcounts.js) */
    ['counts and readings of a sample', ['cfu_count', 'mpn', 'cell_counts', 'od_calibration']],
    /* job stats-g11-s2, 11 Dec 2026 (families/assays.js) */
    ['plates and qPCR', ['plate_quality', 'b_score', 'qpcr_efficiency', 'qpcr_normalise']],
    /* job stats-g10-s1, 14 Dec 2026 (families/receptor.js) */
    ['binding and receptor curves', ['binding_saturation', 'binding_competitive', 'binding_association', 'binding_dissociation', 'schild', 'operational_model', 'dose_biphasic', 'dose_bell']],
    /* job stats-g10-s2, 14 Dec 2026 (families/curveforms.js) */
    ['curves fitted to one response', ['inhibition', 'logisticgrowth', 'curve-form', 'user_equation_fit', 'linearplateau', 'quadraticplateau', 'von_bertalanffy', 'doseresponse']],
    /* job stats-g10-s3, 14 Dec 2026 (families/curvetests.js) */
    ['IC50, curve tests and curves of counts', ['ic50-rules', 'ic50-relative', 'ic50-absolute', 'ic50-across-runs', 'curve-parameter-test', 'curve_residual_tests', 'curve_robust', 'curve_poisson']],
    /* job stats-g9-s2, 14 Dec 2026 (families/interactions.js) */
    ['effects that differ, and effects carried through a mediator', ['interaction_interval', 'conjoint_amce', 'mediation', 'mediation_parallel', 'mediation_serial', 'moderated_mediation', 'moderated_mediation_second']],
    /* job stats-g11-s3, 13 Dec 2026 (families/platecurve.js) */
    ['plate readings and one curve', ['plate_normalise', 'standard_curve_interpolation', 'curve_area', 'curve_smooth', 'curve_derivative']],
    ['dose and response', ['fourpl', 'benchmark_dose', 'parallelline', 'sloperatio', 'drug_synergy']],   /* the last four: job stats-g10-s4, 13 Dec 2026 (families/bioassay.js) */
    ['designed experiments', ['factorial_effects', 'lenth', 'fractional_factorial', 'plackett_burman', 'response_surface']],
    ['mixtures, robust and optimal designs', ['mixture_fit', 'robust_parameter_design', 'd_optimal_design', 'mixture_design', 'extreme_vertices_design', 'mixture_process_design', 'mixture_process_fit', 'dynamic_taguchi']],
    /* job stats-g3-s4, 10 Dec 2026 (families/trials.js); headings without the word block (list voice rule L34) */
    ['trials of many entries', ['incomplete_block_analysis', 'augmented_analysis', 'heritability', 'alpha_design', 'augmented_design']],
    ['entries across sites', ['finlay_wilkinson', 'stability_statistics', 'ammi', 'gge_biplot', 'waasb']],
    /* job stats-g3-s5, 10 Dec 2026 */
    ['two factors, one value in each combination', ['tukey_nonadditivity']],
    ['readings over time, spread and ratings', ['audps', 'dispersion_effects', 'conjoint']],
    /* job stats-g7-s2, 10 Dec 2026 (families/mixedmore.js): more mixed models */
    ['mixed models of every reading', ['mmrm', 'logmmrm', 'mixed-slopes-ladder', 'glmm']],
    /* job stats-g4-s1, 10 Dec 2026 (families/equivalence.js) */
    ['equivalence', ['tost', 'logtost']],
    /* job stats-g5-s1, 10 Dec 2026 (families/padjust.js): the family-wise methods first, then the false discovery rate */
    ['a family of P values', ['holm', 'bonferroni', 'sidak', 'hochberg', 'hommel', 'fixed_sequence', 'benjamini_hochberg', 'benjamini_yekutieli', 'benjamini_krieger_yekutieli', 'storey_q']],
    /* job stats-g5-s3, 10 Dec 2026 (families/meanscompare.js, families/multit.js, families/pfamily.js) */
    ['doses against a control', ['williams_trend', 'shirley_williams']],
    ['group means by design', ['anom', 'anom_proportions', 'hsu_mcb', 'compact_letters']],
    ['many measurements, two groups', ['multiple_t_tests']],
    ['primary and secondary hypotheses', ['co_primary', 'graphical_procedure', 'gatekeeping']],
    /* job stats-g13-s1, 10 Dec 2026 (families/pairedshare.js, symmetry.js, countpicks.js) */
    ['shares, categories and rates', ['paired_proportion_difference', 'symmetry', 'poissonrate', 'reri']],
    /* job stats-g13-s2, 11 Dec 2026 (families/diagnostic.js) */
    ['scores and predicted risks', ['roc', 'auc_difference', 'decision_curve', 'prediction_performance']],
    /* job stats-g8-s1, 10 Dec 2026 (families/models.js) */
    ['an outcome and the columns chosen with it', ['regression', 'partial_correlation', 'tweedie']],
    /* job stats-g7-s1, 10 Dec 2026 (families/perunit.js, families/mixedmodels.js): several values from each unit */
    ['several values from each holder', ['cluster-summary', 'holders', 'logholders', 'mixed-fallback-ladder']],
    ['the same ones read over time', ['growth', 'loggrowth', 'auc', 'geeslope']],
  ];
  const ORDER = GROUPS.flatMap(g => g[1]);
  const TRIAL = ['incomplete_block_analysis', 'augmented_analysis', 'heritability', 'finlay_wilkinson', 'stability_statistics', 'ammi', 'gge_biplot', 'waasb'];
  const kindOf = id => { const i = GROUPS.findIndex(g => g[1].includes(id)); return i; };
  const LOG = id => /^log(?!rank|isticgrowth)/.test(id);

  /* the line for one test: its words with the user's own words in place of {many}, {one}, {k} */
  const fill = (s, v, tr) => tr(s, v);
  /* why a test cannot run for these data, in one plain line (Daniel, 24 Nov 2026: "this test needs X number of groups, you
     have X number of groups"). f: what is known of the data { k (groups or conditions), wide (one column for each condition),
     measures (columns of measurements labelled), positive (every value above zero), many, one } and what the hand-over said
     { code, detail }. T: the test's registry entry ({ input }). */
  function reason(id, T, f, tr) {
    const k = f.k, v = { k, many: f.many, one: f.one, m: f.measures, g: f.group, n: f.units };
    const kind = T ? T.input.kind : '';
    /* one column for each group (f.apart): the columns hold different ones, so a test of the same ones measured again is answered as for groups in rows */
    const wide = f.wide && !f.apart;
    if (f.code === 'not_positive') return tr('Needs every value above zero, and some of yours are zero or less.');
    /* job stats-g2-s2, 10 Dec 2026: the numbers typed in when the test is chosen; the holder of each one for the nested tests */
    if (id === 'fromsummary') return tr('Needs the mean, SD and n of each group, which you enter when you choose this test.');
    if (id === 'zknown') return Number.isInteger(k) && k > 1 ? tr('Needs 1 group, you have {k}.', v) : tr('Needs a known SD and a value to compare with, which you enter when you choose this test.');
    if ((id === 'nestedt' || id === 'nestedanova') && (f.code === 'label_missing' || f.code === 'fewer_than_2_holders' || f.code === '')) {
      if (Number.isInteger(k) && (id === 'nestedt' ? k !== 2 : k < 3)) return id === 'nestedt' ? tr('Needs 2 groups, you have {k}.', v) : tr('Needs 3 or more groups, you have {k}.', v);
      return f.code === 'fewer_than_2_holders' ? tr('Needs at least 2 holders in each group.') : tr('Needs a column that says which cage, pot or other holder each {one} was in.', v);
    }
    /* job stats-g7-s2, 10 Dec 2026 (families/mixedmore.js; handover.js g7s2Run): more mixed models */
    if (['mixed-slopes-ladder', 'mmrm', 'logmmrm', 'glmm'].includes(id)) {
      if (Number.isInteger(k) && k < 2) return tr('Needs 2 or more groups, you have {k}.', v);
      if (id !== 'mmrm' && id !== 'logmmrm' && Number.isInteger(k) && k > 2) return tr('Needs 2 groups, you have {k}.', v);
      /* the sheet's own column nouns, never "holder" (fix round 1 of job stats-g7-s2): f.ucol names the unit's column */
      const u = f.ucol ? String(f.ucol).replace(/\s*\([^)]*\)\s*$/, '').trim().toLowerCase() : '';
      if (f.code === 'g7s2_unit_is_holder') return u ? tr('Needs each {one} to be its own unit, and in your design each {u} is the unit.', Object.assign({ u }, v)) : tr('Needs each {one} to be its own unit, and in your design a larger group of {many} is the unit.', v);
      if (f.code === 'g7s2_one_reading_each') return tr('Needs several readings of each {one}, and yours have one each.', v);
      if (f.code === 'g7s2_covariate_varies') return f.ucol ? tr('Needs covariates measured once for each {one}, before the first visit, and {c} changes from visit to visit.', Object.assign({ c: String(f.ucol).slice(0, 40) }, v))
        : tr('Needs covariates measured once for each {one}, before the first visit, and one of yours changes from visit to visit.', v);
      if (f.code === 'g7s2_rows_within_subject') return u ? tr('Needs one row for each {one}, and in your design several {many} share a {u}. This model takes one level of grouping.', Object.assign({ u }, v)) : tr('Needs one row for each {one}, and yours have several. This model takes one level of grouping.', v);
      if (f.code === 'g7s2_no_slope') return tr('Needs the group or a covariate to change within each {one}, and yours do not.', v);
      if (f.code === 'g7s2_no_clusters') return u ? tr('Needs several rows for at least one {u}, and yours have one row for each.', Object.assign({ u }, v)) : tr('Needs several rows for at least one {one}, and yours have one row for each.', v);
      if (f.code === 'g7s2_not_counts' || f.code === 'g7s2_not_trials') return tr('Needs counts or yes-or-no answers, and some of your values are neither.');
      if (id === 'glmm') return tr('Needs a group column and counts or yes-or-no answers; you choose the distribution when you choose this test.');
      if (id === 'mixed-slopes-ladder') return tr('Needs a group column and a column that names each {one}, with several readings of each.', v);
      return tr('Needs a group column, a column that names each {one} and a column of visits; you choose the visits when you choose this test.', v);
    }
    /* end of job stats-g7-s2 */
    /* job stats-g5-s1, 10 Dec 2026 (families/padjust.js; handover.js padjRun): a family of P values */
    if (['holm', 'bonferroni', 'sidak', 'hochberg', 'hommel', 'fixed_sequence', 'benjamini_hochberg', 'benjamini_yekutieli', 'benjamini_krieger_yekutieli', 'storey_q'].includes(id)) {
      if (f.code === 'padj_sealed_not_screening') return tr('Needs a family marked as screening in the sealed plan, and yours was sealed without that mark.');
      if (f.code === 'padj_seal_mismatch') return tr('Needs a sealed plan that matches its fingerprint, and yours does not.');
      if (f.code === 'padj_sealed_after_data') return tr('Needs a plan sealed before the data were entered; use a familywise method such as Holm.');
      if (f.code === 'padj_seal_unchecked') return tr('Needs the sealed plan checked against its fingerprint, which is under way.');
      if (f.code === 'padj_sequence_no_start') return tr('Needs a P value in the first row of the sequence.');
      if (f.code === 'padj_not_screening') return tr('Needs the family marked as screening before the plan is sealed, which you do when you choose this test.');
      if (f.code === 'padj_too_few') return tr('Needs at least 2 P values.');
      if (f.code === 'padj_not_number' || f.code === 'padj_outside_0_1') return tr('Needs P values from 0 to 1, and some of yours are not.');
      if (f.code === 'padj_too_many') return tr('Needs fewer P values than your column holds.');
      return tr('Needs a column of P values, one row for each test, and no group column.');
    }
    /* end of job stats-g5-s1 */
    /* job stats-g8-s1, 10 Dec 2026 (families/models.js; handover.js modelFamily): the outcome and the other columns are chosen when the test is chosen */
    if (['regression', 'partial_correlation', 'tweedie'].includes(id)) {
      if (f.code === 'model_no_columns') return tr('Needs an outcome and another column to relate it to.');
      if (f.code === 'model_rows_share_unit') return tr('Needs one row for each {one}, and some of your rows share one.', v);
      if (f.code === 'model_negative') return tr('Needs an outcome of 0 or above, and some of your values are below 0.');
      if (id === 'regression') return tr('Needs an outcome and a predictor, both numbers; you choose them when you choose this test.');
      if (id === 'partial_correlation') return tr('Needs an outcome, a predictor and at least one column to allow for, all numbers; you choose them when you choose this test.');
      return tr('Needs an outcome of amounts, 0 or above, its predictors and the variance power; you choose them when you choose this test.');
    }
    /* job stats-g7-s1, 10 Dec 2026 (families/perunit.js, families/mixedmodels.js; handover.js g7Run): several values from each unit */
    if (['cluster-summary', 'mixed-fallback-ladder', 'holders', 'logholders', 'auc', 'growth', 'loggrowth', 'geeslope'].includes(id)) {
      if (Number.isInteger(k) && k < 2) return tr('Needs 2 or more groups, you have {k}.', v);
      if (id === 'mixed-fallback-ladder' && Number.isInteger(k) && k > 2) return tr('Needs 2 groups, you have {k}.', v);
      if (f.code === 'not_positive') return tr('Needs every value above zero, and some of yours are zero or less.');
      if (f.code === 'label_missing' && f.detail === 'together') return tr('Needs an answer beside the datasheet: whether any {many} shared a container.', v);
      if (f.code === 'g7_unit_above_holder') return f.ucol ? tr('Needs the holder to be the unit, and in your design each {u} is the unit.', { u: String(f.ucol).replace(/\s*\([^)]*\)\s*$/, '').toLowerCase() }) : tr('Needs the holder to be the unit, and in your design the unit stands above it.');
      if (f.code === 'g7_readings_repeat') return f.ucol ? tr('Needs one row for each {u}, and yours have several; the cluster summary takes one mean for each.', { u: String(f.ucol).replace(/\s*\([^)]*\)\s*$/, '').toLowerCase() }) : tr('Needs one row for each {one}, and yours have several; the cluster summary takes one mean for each.', v);
      if (f.code === 'g7_unit_is_holder') return tr('Needs each {one} to be its own unit, and in your design the holders are the units.', v);
      if (f.code === 'g7_no_clusters') return tr('Needs several values from some holders or {many}, and yours have one each.', v);
      if (f.code === 'g7_one_reading_each') return tr('Needs several readings of each {one}, and yours have one each.', v);
      if (f.code === 'g7_not_counts') return tr('Needs yes-or-no answers or counts, and some of your values are neither.');
      if (id === 'cluster-summary' || id === 'mixed-fallback-ladder') return tr('Needs a group column and a column that says which holder each value came from.');
      if (id === 'holders' || id === 'logholders') return tr('Needs a group column and a column for the cage, pot or other holder each {one} was in.', v);
      return tr('Needs a group column, a column that names each {one} and a column of times; you choose the times when you choose this test.', v);
    }
    /* end of job stats-g7-s1 */
    /* the block designs (job stats-g3-s1, 10 Dec 2026; families/blocks.js): the parts of the design are chosen when the test is chosen */
    if (['rcbd', 'latin_square', 'split_plot', 'strip_plot'].includes(id)) {
      if (Number.isInteger(k) && k < (id === 'latin_square' ? 3 : 2)) return id === 'latin_square' ? tr('Needs 3 or more treatments, you have {k}.', v) : tr('Needs 2 or more treatments, you have {k}.', v);
      if (id === 'rcbd') return tr('Needs a treatment column, a measurement and a column for the batch, day or area, which you choose when you choose this test.');
      if (id === 'latin_square') return tr('Needs a treatment column, a measurement, and a row and a column for each value, which you choose when you choose this test.');
      return id === 'split_plot' ? tr('Needs a whole-plot factor, a subplot factor, a column for the batch or area and a measurement, which you choose when you choose this test.')
        : tr('Needs two factors laid out in strips, a column for the area and a measurement, which you choose when you choose this test.');
    }
    /* Tukey's test of non-additivity (job stats-g3-s5, 10 Dec 2026; families/groupmeans.js): the second factor is chosen when the test is chosen */
    if (id === 'tukey_nonadditivity') return Number.isInteger(k) && k < 2 ? tr('Needs 2 or more groups, you have {k}.', v)
      : tr('Needs a group column, a measurement and a second factor with one value in each combination; you choose the second factor when you choose this test.');
    /* trials of many entries (job stats-g3-s4, 10 Dec 2026; families/trials.js): the other parts are chosen when the test is chosen; no "block" (L34) */
    if (TRIAL.includes(id)) {
      const across = TRIAL.indexOf(id) > 2, min = across ? 3 : 2;
      if (Number.isInteger(k) && k < min) return tr('Needs {min} or more entries, you have {k}.', Object.assign({ min }, v));
      if (across) return tr('Needs a column of entries, a measurement and a column for the site or environment, which you choose when you choose this test.');
      if (id === 'heritability') return tr('Needs a column of entries and a measurement, with more than one plot of some entries; any replicates and sites you choose when you choose this test.');
      return tr('Needs a column of entries, a measurement and a column for the group of plots each value is in, which you choose when you choose this test.');
    }
    /* equivalence (job stats-g4-s1, 10 Dec 2026; families/equivalence.js): the margins are typed when the test is chosen; before the groups lines, so the margins are named */
    if ((id === 'tost' || id === 'logtost') && Number.isInteger(k) && k !== 2) return tr('Needs 2 groups, you have {k}.', v);
    if ((id === 'tost' || id === 'logtost') && (f.code === 'no_margins' || !f.code)) return tr('Needs 2 groups and the equivalence margins, which you enter when you choose this test.');
    /* job stats-g5-s3, 10 Dec 2026: comparing group means by design, multiple t tests and hypotheses set in the plan */
    if (['williams_trend', 'shirley_williams', 'hsu_mcb'].includes(id) && f.code === 'g5s3_seal_unchecked') return tr('Needs the sealed plan checked against its fingerprint, which is under way.');
    if (['williams_trend', 'shirley_williams', 'hsu_mcb'].includes(id) && (f.code === 'trend_direction_missing' || f.code === 'best_missing')) return id === 'hsu_mcb'
      ? tr('Needs whether the largest or smallest mean is best, which you choose when you choose this test.') : tr('Needs whether values rise or fall with dose, which you choose when you choose this test.');
    if (['williams_trend', 'shirley_williams'].includes(id) && f.code === 'trend_level_outside') return tr('Needs a one-sided level from 0.001 to 0.2, and the level of your plan falls outside it.');
    if (['anom', 'anom_proportions'].includes(id) && f.code === 'anom_level_too_small') return tr('Needs a significance level of 0.0001 or more.');
    if (['compact_letters', 'anom', 'anom_proportions'].includes(id) && (f.code === 'letters_too_many_groups' || f.code === 'anom_too_many_groups')) return tr('Needs at most 10 groups, you have {k}.', v);
    if (id === 'anom_proportions' && f.code === 'values_not_0_or_1') return tr('Needs each value 1 for yes or 0 for no, and some of yours are not.');
    if (id === 'multiple_t_tests') return f.code === 'multit_one_column' ? tr('Needs 2 or more measurement columns, you have {m}.', v) : tr('Needs a group column with exactly 2 groups and 2 or more measurement columns.');
    if (['co_primary', 'graphical_procedure', 'gatekeeping'].includes(id)) {
      if (f.code === 'g5s3_sealed_after_data') return tr('Needs a plan sealed before the data were entered.');
      if (f.code === 'g5s3_seal_mismatch') return tr('Needs a sealed plan that matches its fingerprint, and yours does not.');
      if (f.code === 'g5s3_seal_unchecked') return tr('Needs the sealed plan checked against its fingerprint, which is under way.');
      if (f.code === 'g5s3_not_sealed' || f.code === 'graph_sealed_without' || f.code === 'gate_sealed_without') return id === 'gatekeeping' ? tr('Needs the kind of gatekeeping set before the plan is sealed, which you do when you choose this test.')
        : tr('Needs the graph typed before the plan is sealed, which you do when you choose this test.');
      if (f.code === 'pv_missing') return tr('Needs a P value for every hypothesis, and a row has none.');
      if (f.code === 'pv_not_number' || f.code === 'pv_outside_0_1') return tr('Needs P values from 0 to 1, and some of yours are not.');
      if (id === 'gatekeeping') return tr('Needs a column of P values, one row for each hypothesis, and a group column naming its family.');
      return tr('Needs a column of P values, one row for each hypothesis, and no group column.');
    }
    if (kind === 'groups') {
      const two = T.input.groups === 2;
      if (Number.isInteger(k) && (two ? k !== 2 : k < 3)) return two ? tr('Needs 2 groups, you have {k}.', v) : tr('Needs 3 or more groups, you have {k}.', v);
      if (f.code === 'fewer_than_2_units_per_group' && f.group) return tr('Needs at least 2 {many} in each group, {g} has {n}.', v);
      return tr('Needs groups of different {many}, and each of your {many} was measured under every condition.', v);
    }
    /* the checks of the data (job stats-g1-s2, 9 Dec 2026; families/checks.js) */
    if (['one_variance', 'distribution_fit', 'mardia', 'box_m', 'bartlett_box'].includes(id)) {
      if (f.code === 'columns_hold_different_units') return tr('Needs 2 or more measurements on each {one}, and your columns hold different {many}.', v);
      if (f.code === 'needs_one_group') return tr('Needs one group, and your datasheet has {k} groups.', v);
      if (f.code === 'no_claimed_sd') return tr('Needs a claimed SD, which you enter when you choose this test.');
      if (f.code === 'unit_summary_not_in_engine') return tr('Needs one row for each {one}, and some of yours share a container.', v);
      if (id === 'one_variance') return tr('Needs a claimed SD, which you enter when you choose this test, and a column of measurements.');
      if (id === 'distribution_fit') return tr('Needs a column of measurements.');
      if (f.code === 'paired_unknown') return tr('Tell Tally whether the columns hold different {many} or the same {many} measured more than once.', v);
      if (id === 'bartlett_box') return tr('Needs a group column and a column of measurements, with at least 2 groups.');
      if (id === 'mardia') return tr('Needs 2 or more measurement columns, you have {m}.', v);
      return tr('Needs a group column and 2 or more measurement columns, you have {m}.', v);
    }
    /* designed experiments (job stats-g3-s2, 10 Dec 2026; families/doe.js): the factors are chosen when the test is chosen */
    if (['factorial_effects', 'lenth', 'fractional_factorial', 'plackett_burman', 'response_surface'].includes(id)) {
      if (f.code === 'columns_hold_different_units') return tr('Needs one row for each run, and your columns hold different {many}.', v);
      if (f.code === 'doe_runs_repeat' || f.code === 'unit_summary_not_in_engine') return tr('Needs one row for each run, and some of your rows share a run.');
      return id === 'response_surface' ? tr('Needs a measurement and 2 or more numeric factors, each at 3 or more settings; you choose the factors when you choose this test.')
        : tr('Needs a measurement and 2 or more factors, each set low or high in every run; you choose the factors when you choose this test.');
    }
    /* mixtures, robust parameter design and optimal designs (job stats-g3-s3, 10 Dec 2026; families/mixture.js): the columns are chosen when the test is chosen */
    if (id === 'mixture_fit') return f.code === 'doe_runs_repeat' || f.code === 'unit_summary_not_in_engine' ? tr('Needs one row for each blend, and some of your rows share a run.')
      : tr('Needs a measurement and 2 or more columns of shares that add up to 1 or 100 in each row; you choose them when you choose this test.');
    if (id === 'robust_parameter_design') return tr('Needs a numeric column for each factor and 2 or more result columns for each run; you choose them when you choose this test.');
    if (id === 'd_optimal_design') return tr('Needs a column of settings, as numbers, for each factor; you choose them when you choose this test.');
    /* job stats-g3-s4 (families/mixture.js): the rest of row 3.14 */
    if (id === 'mixture_design') return tr('Needs only the number of components, which you type in when you choose this test.');
    if (id === 'extreme_vertices_design') return tr('Needs the lowest and highest share of each component, which you type in when you choose this test.');
    if (id === 'mixture_process_design') return tr('Needs columns of blends, each row adding up to 1 or 100, and a column of settings for each process variable; you choose them when you choose this test.');
    if (id === 'mixture_process_fit') return f.code === 'doe_runs_repeat' || f.code === 'unit_summary_not_in_engine' ? tr('Needs one row for each run, and some of your rows share a run.')
      : tr('Needs a measurement, 2 or more columns of shares that add up to 1 or 100 in each row, and a column for each process variable; you choose them when you choose this test.');
    if (id === 'dynamic_taguchi') return tr('Needs a column for each factor and a result column for each signal level, with the signal levels typed in; you choose them when you choose this test.');
    /* job stats-g3-s5, 10 Dec 2026 (families/pickedcols.js): the columns are chosen when the test is chosen */
    if (id === 'audps') return tr('Needs a measurement read at several times and a column of the times; you choose the times when you choose this test.');
    if (id === 'dispersion_effects') return tr('Needs a measurement and 2 or more factors, each set low or high in every run; you choose the factors when you choose this test.');
    if (id === 'conjoint') return tr('Needs a rating and a column for each feature of the profiles rated; you choose them when you choose this test.');
    /* job stats-g13-s1, 10 Dec 2026 (families/symmetry.js, countpicks.js): the columns are chosen when the test is chosen */
    if (id === 'symmetry') return f.code === 'unit_summary_not_in_engine' ? tr('Needs one pair of ratings for each {one}, and some of your {many} have several rows.', v)
      : f.code === 'more_than_12_categories' ? tr('Needs no more than 12 categories, and your ratings have more.') : tr('Needs two columns of categories, the same {many} rated twice.', v);
    if (id === 'poissonrate') return f.code === 'rate_count_not_whole' ? tr('Needs counts that are whole numbers of 0 or more, and some of yours are not.')
      : tr('Needs a column of counts and a column of the amount observed for each; you choose the amount when you choose this test.');
    if (id === 'reri') return f.code === 'reri_rows_share_units' ? tr('Needs one row for each {one}, and some of your {many} have several rows.', v)
      : f.code === 'values_not_yes_or_no' ? tr('Needs an outcome and exposures that are yes or no, and some of yours are not.') : tr('Needs a yes-or-no outcome and two yes-or-no exposures for each {one}; you choose the exposures when you choose this test.', v);
    /* job stats-g13-s2, 11 Dec 2026 (families/diagnostic.js): the columns are chosen when the test is chosen */
    if (['roc', 'auc_difference', 'decision_curve', 'prediction_performance'].includes(id)) {
      if (f.code === 'dx_rows_share_units' || f.code === 'unit_summary_not_in_engine') return tr('Needs one row for each {one}, and some of your {many} have several rows.', v);
      if (f.code === 'values_not_yes_or_no') return tr('Needs an outcome that is yes or no, and some of yours are not.');
      if (id === 'auc_difference') return tr('Needs two scores and a two-valued outcome for each {one}; you choose the scores when you choose this test.', v);
      if (id === 'roc') return tr('Needs a score and a two-valued outcome for each {one}; you choose the score when you choose this test.', v);
      return tr('Needs a yes-or-no outcome and a predicted risk for each {one}; you choose the risk when you choose this test.', v);
    }
    /* job stats-g12-s1, 11 Dec 2026 (families/survivaltests.js): the order, weighting, width or distribution is chosen when the test is chosen */
    /* job stats-g12-s2, 11 Dec 2026 (families/survivalrisks.js): the event of interest, the censored status and the layout of the checks are chosen when the test is chosen */
    /* job stats-g9-s1, 11 Dec 2026 (families/causalmodels.js): the columns, or the numbers, are chosen when the test is chosen */
    if (['hausman', 'iv_2sls', 'propensity_scores'].includes(id)) {
      if (f.code === 'g9_rows_share_unit' || f.code === 'g9_rows_share_units') return tr('Needs one row for each {one}, and some of your {many} have several rows.', v);
      if (f.code === 'pan_units_do_not_repeat') return tr('Needs each unit to appear in several rows, and none of yours does.');
      if (id === 'hausman') return tr('Needs an outcome, regressors and a column that names each unit followed over time; you choose them when you choose this test.');
      if (id === 'iv_2sls') return tr('Needs an outcome, a variable to instrument and at least as many instruments as variables; you choose them when you choose this test.');
      return tr('Needs a treatment column with two values and numeric covariates; you choose them when you choose this test.');
    }
    /* job stats-g11-s1, 11 Dec 2026 (families/labcounts.js): the rows, the unit and the numbers are chosen or typed when the test is chosen */
    if (id === 'cfu_count') return tr('Needs the dilution and the colony count of each plate, and the amount plated; you give them when you choose this test.');
    if (id === 'mpn') return tr('Needs the tubes, the positive tubes and the sample in each tube for each dilution; you give them when you choose this test.');
    if (id === 'cell_counts') return tr('Needs the counts of the large squares and a dilution factor, the live and dead cells, or two counts with their times; you give them when you choose this test.');
    if (id === 'od_calibration') return tr('Needs the concentration and the reading of at least 3 standards; you give them when you choose this test.');
    /* job stats-g11-s2, 11 Dec 2026 (families/assays.js): the wells, the roles and the choices are given when the test is chosen */
    if (id === 'plate_quality') return tr('Needs the value of each well and which wells are positive and negative controls (at least 3 of each); you give them when you choose this test.');
    if (id === 'b_score') return tr('Needs the value and the position of each well, and which wells are controls to leave out; you give them when you choose this test.');
    if (id === 'qpcr_efficiency') return tr('Needs the amount of template and the Cq of each well of a dilution series, at 3 amounts at least; you give them when you choose this test.');
    if (id === 'qpcr_normalise') return tr('Needs the sample, group, gene and Cq of each well, the gene to compare, the reference genes and the calibrator group; you give them when you choose this test.');
    /* job stats-g10-s1, 14 Dec 2026 (families/receptor.js): the columns and numbers are given when the test is chosen */
    if (id === 'binding_saturation' || id === 'binding_competitive' || id === 'binding_association' || id === 'binding_dissociation') return tr('Needs the concentration (or time) and the binding of each reading; you choose the columns when you choose this test.');
    if (id === 'schild') return tr('Needs the antagonist concentration of each reading and its dose ratio (or its EC50 and the EC50 with no antagonist), at 3 concentrations at least; you choose them when you choose this test.');
    if (id === 'operational_model') return tr('Needs the concentration, the response and the curve of each reading, at 3 doses a curve at least; you choose the columns when you choose this test.');
    if (id === 'dose_biphasic' || id === 'dose_bell') return tr('Needs the dose and the response of each reading, at 6 different doses at least; you choose the columns when you choose this test.');
    /* job stats-g10-s3, 14 Dec 2026 (families/curvetests.js): the columns and numbers are given when the test is chosen */
    if (id === 'ic50-rules' || id === 'ic50-relative') return tr('Needs the concentration and the response of each reading and the curve to fit; you choose them when you choose this test.');
    if (id === 'ic50-absolute') return tr('Needs the concentration and the response of each reading, the curve to fit and the response at which the IC50 is read; you give them when you choose this test.');
    if (id === 'ic50-across-runs') return tr('Needs one IC50 for each run and the unit of the IC50 values; you choose them when you choose this test.');
    if (id === 'curve-parameter-test') return tr('Needs the number and the reading of each row, the curve, the parameter to test and the value to test it against; you give them when you choose this test.');
    if (id === 'curve_residual_tests' || id === 'curve_robust') return tr('Needs the number and the reading of each row and the curve to fit; you choose them when you choose this test.');
    if (id === 'curve_poisson') return tr('Needs the number and the count of each row and the curve to fit, and optionally the exposure of each count; you choose them when you choose this test.');
    /* job stats-g10-s2, 14 Dec 2026 (families/curveforms.js): the columns and texts are given when the test is chosen */
    if (id === 'inhibition') return tr('Needs the substrate concentration, the inhibitor concentration and the rate of each reading, with 3 inhibitor concentrations at least; you choose the columns when you choose this test.');
    if (id === 'curve-form') return tr('Needs the number and the reading of each row and the curve to fit; you choose them when you choose this test.');
    if (id === 'user_equation_fit') return tr('Needs the number and the reading of each row, your equation and a starting value for every parameter; you give them when you choose this test.');
    if (id === 'logisticgrowth' || id === 'linearplateau' || id === 'quadraticplateau' || id === 'von_bertalanffy') return tr('Needs the number (time, age or amount) and the reading of each row; you choose the columns when you choose this test.');
    if (id === 'doseresponse') return tr('Needs the dose and the response of each plot, at 5 different doses at least; you choose the columns when you choose this test.');
    /* job stats-g9-s2, 14 Dec 2026 (families/interactions.js): the columns and choices are given when the test is chosen */
    if (id === 'interaction_interval') return tr('Needs an outcome, the variable whose effect is studied, and the groups or the number it may depend on; you choose them when you choose this test.');
    if (id === 'conjoint_amce') return tr('Needs one row for each profile shown: the answer, the respondent and the level of each attribute; you choose the columns when you choose this test.');
    if (id === 'mediation' || id === 'mediation_parallel' || id === 'mediation_serial' || id === 'moderated_mediation' || id === 'moderated_mediation_second') return tr('Needs the cause, the mediators, the outcome (and for the moderated tests the moderator), one row for each unit; you choose the columns when you choose this test.');
    /* job stats-g11-s3, 13 Dec 2026 (families/platecurve.js): the wells, the standards and the points are given when the test is chosen */
    if (id === 'plate_normalise') return tr('Needs the reading of each well and which wells are controls, blanks and samples; you give them when you choose this test.');
    if (id === 'standard_curve_interpolation') return tr('Needs the concentration and the reading of at least 5 standards and the readings of the unknowns; you give them when you choose this test.');
    if (id === 'curve_area' || id === 'curve_smooth' || id === 'curve_derivative') return tr('Needs the x and y of each point of one curve, at least 2 points; you give them when you choose this test.');
    /* job stats-g10-s4, 13 Dec 2026 (families/bioassay.js): the columns and the choices are given when the test is chosen */
    if (id === 'benchmark_dose') return tr('Needs the dose of each group and the number affected, or the dose and the value measured on each subject, and the benchmark response; you give them when you choose this test.');
    if (id === 'parallelline' || id === 'sloperatio') return tr('Needs the preparation, dose and response of each reading and which preparation is the standard; you give them when you choose this test.');
    if (id === 'drug_synergy') return tr('Needs the dose of each drug and the response of each well, with untreated wells and each drug alone; you give them when you choose this test.');
    if (id === 'e_value') return tr('Needs an estimate typed in, such as a risk ratio with its confidence interval; you enter it when you choose this test.');
    if (id === 'competing' || id === 'dailychecks') {
      if (f.code === 'sv_rows_share_units') return tr('Needs one row for each {one}, and some of your {many} have several rows.', v);
      if (f.code === 'cr_clusters') return tr('Needs rows that do not share a holder, and some of yours do.');
      if (id === 'competing') return tr('Needs the time until the first event, a status column of what happened and a group column; you choose the event of interest when you choose this test.', v);
      return tr('Needs the time last seen alive and the time found dead for each {one}, and a group column; you say how the two columns are given when you choose this test.', v);
    }
    if (['logrank-trend', 'weighted-logrank', 'life_table', 'parametric-survival'].includes(id)) {
      if (f.code === 'sv_rows_share_units') return tr('Needs one row for each {one}, and some of your {many} have several rows.', v);
      if (f.code === 'sv_groups_marked') return tr('Needs one sample with no group column, and the sheet has a group column.');
      if (f.code === 'sv_time_negative') return tr('Needs every time zero or above, and some of yours are negative.');
      if (f.code === 'sv_time_not_positive') return tr('Needs every time above zero, and some of yours are zero or less.');
      if (id === 'logrank-trend') return tr('Needs the time until the event, whether it happened and two or more groups; you choose their order when you choose this test.', v);
      if (id === 'weighted-logrank') return tr('Needs the time until the event, whether it happened and two or more groups; you choose the weighting when you choose this test.', v);
      if (id === 'life_table') return tr('Needs the time until the event and whether it happened for each {one}, and no group column; you choose the width of the intervals when you choose this test.', v);
      return tr('Needs the time until the event and whether it happened for each {one}, and no group column; you choose the distribution when you choose this test.', v);
    }
    /* layouts of trials (job stats-g3-s4 phase 2; families/trialplan.js) */
    if (id === 'alpha_design') return tr('Needs a column of the names of the entries, at least 4; you choose it when you choose this test.');
    if (id === 'augmented_design') return tr('Needs a column of new entries and a column of 2 or more checks; you choose them when you choose this test.');
    /* the strata tests (job allow-for, 6 Dec 2026): a column to take into account (the panel's C31) */
    if (id === 'cmh') return tr('Needs 2 groups answered yes or no, and a column to take into account, such as sex or batch.');
    if (id === 'gcmh') return tr('Needs groups sorted into categories, and a column to take into account, such as sex or batch.');
    if (id === 'vanelteren') return tr('Needs 2 groups with scores or counts, and a column to take into account, such as sex or batch.');
    if (id === 'vanelteren3') return tr('Needs 3 or more groups with scores or counts, and a column to take into account, such as sex or batch.');
    if (id === 'icluster') return tr('Needs the days last seen alive and found dead, the line and the holder.', v);
    if (id === 'stratlogrank') return tr('Needs the time until the event, whether it happened, and a column to take into account, such as sex or batch, for each {one}.', v);
    if (id === 'mixedanova') return tr('Needs groups of different {many}, each measured on several dates, and the datasheet has no date column.', v);
    /* the crossover tests (job dead-ends, crossover builder, 5 Dec 2026) */
    if (id === 'splitsex') return tr('Needs the holder of each {one}, its sex, and both sexes in each holder.', v);
    if (id === 'crossovertime') return tr('Needs each {one} timed under every condition, with the event and the period.', v);
    /* the crossover checks (job stats-g4-s1, 10 Dec 2026; families/equivalence.js) */
    if (id === 'average_bioequivalence' || id === 'washout_check') return tr('Needs each {one} given 2 conditions in turn, with the date or period of each reading.', v);
    if (['xover', 'logxover', 'xoverrank', 'mainlandgart', 'crossover3'].includes(id)) return id === 'crossover3' ? tr('Needs each {one} given 3 or more conditions in turn, with the date or period of each reading.', v) : tr('Needs each {one} given 2 conditions in turn, with the date or period of each reading.', v);
    /* job stats-g13-s1 phase 2: a holder on a wide sheet of paired shares is refused (handover.js PAIRED: a holder's answers are never summarised); said plainly */
    if (id === 'paired_proportion_difference' && f.code === 'unit_summary_not_in_engine') return tr('Needs one pair of answers for each {one}, and some of yours share a container.', v);
    if (kind === 'paired') return f.code === 'values_not_yes_or_no' ? tr('Needs answers that are yes or no, and some of yours are not.') : wide && Number.isInteger(k) && k !== 2 ? tr('Needs 2 conditions, you have {k}.', v) : wide ? tr('The way your data are labelled does not fit this test.') : id === 'mcnemar' ? tr('Needs each {one} scored yes or no twice, and your groups hold different {many}.', v) : tr('Needs each {one} measured under 2 conditions, and your groups hold different {many}.', v);
    if (kind === 'repeated') {
      if (id === 'cochranq') return f.code === 'values_not_yes_or_no' ? tr('Needs answers that are yes or no, and some of yours are not.') : wide ? tr('Needs 3 or more conditions, you have {k}.', v) : tr('Needs each {one} scored yes or no under 3 or more conditions, and your groups hold different {many}.', v);
      return wide ? tr('Needs 3 or more conditions, you have {k}.', v) : tr('Needs each {one} measured under 3 or more conditions, and your groups hold different {many}.', v);
    }
    if (id === 'binomial') return tr('Needs yes or no answers and an expected ratio, such as 3 : 1.');
    if (id === 'chisqgof') return tr('Needs counts in 3 or more categories and an expected ratio, such as 9 : 3 : 3 : 1.');
    if (kind === 'one') return Number.isInteger(k) && k > 1 ? tr('Needs 1 group, you have {k}.', v) : tr('Needs a known value to compare with, and your answers give none.');
    if (kind === 'factors') return tr('Needs two factors, such as diet and sex, and the datasheet labels only one.');
    if (kind === 'variables') {
      if (id === 'kaplanmeier') return tr('Needs the time until the event and whether it happened, for each {one}.', v);
      if (id === 'fourpl') return tr('Needs a dose column and a response column.');
      if (id === 'ancova') return tr('Needs a group column, a start value and an end value for each {one}.', v);
      if (id === 'additive') return tr('Needs a group column, a measurement, and a column to allow for, such as sex or batch.');
      if (id === 'cox3') return tr('Needs the time until the event, whether it happened, and three factors, for each {one}.', v);
      if (id === 'coxinteraction') return tr('Needs the time until the event, whether it happened, and two factors of two levels each, for each {one}.', v);
      if (id === 'vialfrailty') return tr('Needs the time until the event, whether it happened, the group and the holder of each {one}.', v);
      if (id === 'clusteredcat') return tr('Needs a group column, a category and the holder of each {one}.', v);
      if (id === 'catslope') return tr('Needs a group, a category and a date for each reading.', v);
      if (id === 'nbthreeway') return tr('Needs a count and three factors, such as treatment, sex and diet, for each {one}.', v);
      if (id === 'ordinal3') return tr('Needs a score and three factors, such as treatment, sex and diet, for each {one}.', v);
      if (id === 'logit3') return tr('Needs a yes or no answer and three factors, such as treatment, sex and diet, for each {one}.', v);
      if (id === 'nbtwoway') return tr('Needs a count and two factors, such as treatment and sex, for each {one}.', v);
      if (id === 'ordinal2') return tr('Needs a score and two factors, such as treatment and sex, for each {one}.', v);
      if (id === 'logit2') return tr('Needs a yes or no answer and two factors, such as treatment and sex, for each {one}.', v);
      if (f.apart) return tr('Needs 2 measurements on each {one}, and your columns hold different {many}.', v);
      if (id === 'kappa' || id === 'wkappa') return tr('Needs 2 columns of ratings, one for each rater, you have {m}.', v);
      return tr('Needs 2 measurements on each {one}, you have {m}.', v);
    }
    if (kind === 'table') {
      if (id === 'fisher' && Number.isInteger(k) && k !== 2) return tr('Needs 2 groups, you have {k}.', v);
      if (f.code === 'values_not_yes_or_no') return tr('Needs answers that are yes or no, and some of yours are not.');
      if (f.code === 'more_than_8_categories') return tr('Needs answers in 8 categories or fewer, you have more.');
      if (f.wide && f.detail === 'given') return tr('Needs a group column, and your datasheet has one column for each condition.');
      if (f.code === 'fewer_than_2_units_per_group' && f.group) return tr('Needs at least 2 {many} in each group, {g} has {n}.', v);
      return tr('The way your data are labelled does not fit this test.');
    }
    return tr('The way your data are labelled does not fit this test.');
  }

  /* the three parts of the list. rows: [{ id, can, reason }] for every test but Tally's choice; best: Tally's choice (its id) or ''. */
  function parts(rows, best) {
    const near = best ? kindOf(best) : -1, rank = r => (kindOf(r.id) === near ? 0 : 1) * 1000 + ORDER.indexOf(r.id);
    const rest = rows.filter(r => r.id !== best).sort((a, b) => rank(a) - rank(b));
    return { others: rest.filter(r => r.can), cannot: rest.filter(r => !r.can) };
  }

  /* the nodes of the list: kit { el, tr, ic, name, info (optional: id to the (i) button) }; m { best: row | null, note, also: [names], others, cannot, open, many, one, k };
     on(id) is called when a test is picked; toggle() when the part that cannot run is opened or closed */
  function draw(kit, m, on, toggle) {
    const { el, tr } = kit, v = { many: m.many, one: m.one, k: m.k };
    const line = (ws, i) => tr(ws[i], v);
    /* a hyphenated word kept on one line ("one-sided", "carry-over"; review round 1 of job stats-g4-s1: the name broke at "one-") */
    const nameNodes = t => String(t).split(/(\S+-\S+)/).filter(Boolean).map(w => (/^\S+-\S+$/.test(w) ? el('span', { class: 'nw', text: w }) : w));
    /* compact schematic graph icon so users can recognise each test's data pattern before clicking */
    const miniSvg = id => {
      const k = kindOf(id);
      if (['rmanova', 'logrmanova', 'friedman', 'mixedanova', 'mmrm', 'logmmrm', 'audps', 'catslope'].includes(id)) {
        return '<svg viewBox="0 0 34 22" width="34" height="22" aria-hidden="true"><path d="M3 19H31M3 3V19" stroke="#64748b" stroke-width="1.1" fill="none"/><path d="M6 15L14 11L22 7L30 5" stroke="#0072B2" stroke-width="1.6" fill="none"/><path d="M6 16L14 14L22 12L30 10" stroke="#D55E00" stroke-width="1.6" fill="none"/><circle cx="6" cy="15" r="1.7" fill="#0072B2"/><circle cx="14" cy="11" r="1.7" fill="#0072B2"/><circle cx="22" cy="7" r="1.7" fill="#0072B2"/><circle cx="30" cy="5" r="1.7" fill="#0072B2"/></svg>';
      }
      if (['pairedt', 'logpairedt', 'wilcoxon', 'mcnemar', 'xover', 'logxover', 'xoverrank', 'blandaltman', 'paired_proportion_difference', 'typical_error'].includes(id)) {
        return '<svg viewBox="0 0 34 22" width="34" height="22" aria-hidden="true"><path d="M3 19H31M3 3V19" stroke="#64748b" stroke-width="1.1" fill="none"/><path d="M10 15L24 9M10 12L24 7M10 17L24 12" stroke="#64748b" stroke-width="1.1" fill="none"/><circle cx="10" cy="15" r="1.9" fill="#0072B2"/><circle cx="10" cy="12" r="1.9" fill="#0072B2"/><circle cx="10" cy="17" r="1.9" fill="#0072B2"/><circle cx="24" cy="9" r="1.9" fill="#D55E00"/><circle cx="24" cy="7" r="1.9" fill="#D55E00"/><circle cx="24" cy="12" r="1.9" fill="#D55E00"/></svg>';
      }
      if (['pearson', 'spearman', 'regression', 'fourpl', 'ancova', 'od_calibration', 'qpcr_efficiency', 'finlay_wilkinson'].includes(id)) {
        return '<svg viewBox="0 0 34 22" width="34" height="22" aria-hidden="true"><path d="M3 19H31M3 3V19" stroke="#64748b" stroke-width="1.1" fill="none"/><line x1="6" y1="16" x2="29" y2="5" stroke="#D55E00" stroke-width="1.5"/><circle cx="8" cy="15" r="1.7" fill="#0072B2"/><circle cx="13" cy="12" r="1.7" fill="#0072B2"/><circle cx="18" cy="11" r="1.7" fill="#0072B2"/><circle cx="23" cy="8" r="1.7" fill="#0072B2"/><circle cx="28" cy="6" r="1.7" fill="#0072B2"/></svg>';
      }
      if (['kaplanmeier', 'cox3', 'coxinteraction', 'vialfrailty', 'stratlogrank', 'logrank-trend', 'weighted-logrank', 'life_table', 'parametric-survival', 'competing', 'dailychecks'].includes(id)) {
        return '<svg viewBox="0 0 34 22" width="34" height="22" aria-hidden="true"><path d="M3 19H31M3 3V19" stroke="#64748b" stroke-width="1.1" fill="none"/><path d="M4 5H13V9H21V13H29" stroke="#0072B2" stroke-width="1.6" fill="none"/><path d="M4 5H10V11H16V16H27" stroke="#D55E00" stroke-width="1.5" fill="none"/></svg>';
      }
      if (['fisher', 'chisq', 'binomial', 'chisqgof', 'cmh', 'gcmh', 'anom_proportions', 'cochranq'].includes(id)) {
        return '<svg viewBox="0 0 34 22" width="34" height="22" aria-hidden="true"><path d="M3 19H31M3 3V19" stroke="#64748b" stroke-width="1.1" fill="none"/><rect x="7" y="9" width="7" height="10" fill="#0072B2" opacity="0.78"/><rect x="19" y="5" width="7" height="14" fill="#D55E00" opacity="0.78"/></svg>';
      }
      if (k === 1 || ['welchanova', 'anova', 'logwelchanova', 'kruskal', 'twoway', 'logtwoway', 'nestedanova', 'brownforsythe', 'trend_contrasts'].includes(id)) {
        return '<svg viewBox="0 0 34 22" width="34" height="22" aria-hidden="true"><path d="M3 19H31M3 3V19" stroke="#64748b" stroke-width="1.1" fill="none"/><circle cx="9" cy="14" r="1.8" fill="#0072B2"/><circle cx="9" cy="11" r="1.8" fill="#0072B2"/><circle cx="17" cy="9" r="1.8" fill="#D55E00"/><circle cx="17" cy="12" r="1.8" fill="#D55E00"/><circle cx="25" cy="7" r="1.8" fill="#009E73"/><circle cx="25" cy="10" r="1.8" fill="#009E73"/></svg>';
      }
      return '<svg viewBox="0 0 34 22" width="34" height="22" aria-hidden="true"><path d="M3 19H31M3 3V19" stroke="#64748b" stroke-width="1.1" fill="none"/><circle cx="11" cy="14" r="1.9" fill="#0072B2"/><circle cx="11" cy="11" r="1.9" fill="#0072B2"/><circle cx="11" cy="16" r="1.9" fill="#0072B2"/><circle cx="23" cy="8" r="1.9" fill="#D55E00"/><circle cx="23" cy="6" r="1.9" fill="#D55E00"/><circle cx="23" cy="10" r="1.9" fill="#D55E00"/></svg>';
    };
    const row = (r, cls, note, why) => el('button', { type: 'button', class: 'trow' + (cls ? ' ' + cls : ''), onclick: () => on(r.id) },
      el('span', { class: 'tn' }, root.document ? el('span', { class: 'tl-ic', 'aria-hidden': 'true', svg: miniSvg(r.id) }) : null, ...nameNodes(tr(LISTNAMES[r.id] || kit.name(r.id) || r.id))), note ? el('em', { text: note }) : null, why ? el('span', { class: 'tl', text: why }) : null,
      el('span', { class: 'tg good' }, el('span', { class: 'lab', text: tr('Good for') }), ' ', line(WORDS[r.id], 0)),
      el('span', { class: 'tg not' }, el('span', { class: 'lab', text: tr('Not good for') }), ' ', line(WORDS[r.id], 1)));
    /* the small (i) after each row, a button of its own, opens the test's one-page sheet (one-pager.js; Daniel, 2 Dec 2026) */
    const info = r => (kit.info ? kit.info(r.id) : null);
    const na = m.cannot.length;
    return [
      el('div', { class: 'thead', 'aria-hidden': 'true' }, el('span', { text: tr('Test') }), el('span', { text: tr('Good for') }), el('span', { text: tr('Not good for') })),
      m.best ? row(m.best, '', m.note, line(WORDS[m.best.id], 2)) : null, m.best ? info(m.best) : null,
      m.also && m.also.length ? el('p', { class: 'also', text: tr('Shown with the result: {t}.', { t: m.also.join(', ') }) }) : null,
      m.others.length ? el('h3', { class: 'tier', text: m.best ? tr('Other tests that can run') : tr('Tests that can run') }) : null,
      ...m.others.flatMap(r => [row(r), info(r)]),
      /* tests whose next page asks the user to type something in (the page with no group column; result.js listNodes) */
      m.later && m.later.length ? el('h3', { class: 'tier', text: tr('Tests that ask for more on the next page') }) : null,
      ...(m.later || []).flatMap(r => [row(r), info(r)]),
      na ? el('button', { type: 'button', class: 'tier tgl', 'aria-expanded': m.open ? 'true' : 'false', 'aria-controls': 'tl-na', onclick: toggle }, kit.ic(m.open ? 'chevd' : 'chevr'), el('span', { text: tr('Tests that do not apply') }), el('span', { class: 'cnt', text: String(na) })) : null,
      na ? el('div', { id: 'tl-na', class: 'na', hidden: m.open ? null : true }, m.cannot.flatMap(r => [row(r, 'na', null, r.reason), info(r)]).filter(Boolean)) : null,
    ].filter(Boolean);
  }

  /* the note for a test picked from the list that is not Tally's choice (trial road row 16): what Tally would have chosen and why, in one
     line, the why being the existing line of what the test fits (WORDS, third line). id: Tally's choice; '' when there was none. */
  function weakerNote(id, name, v, tr) {
    const w = id && WORDS[id];
    if (!w || !w[2]) return '';
    return tr('Tally would have chosen {t}. Why: {why}', { t: tr(name || id), why: tr(w[2], v || {}) });
  }

  /* the list's own first column where the test's name alone does not say what it does (review round 1 of job stats-g4-s1); the name stays on every
     other page */
  const LISTNAMES = { average_bioequivalence: 'Average bioequivalence: ratio of geometric means within 80% to 125%' };
  const api = { WORDS, LISTNAMES, ORDER, GROUPS, reason, parts, draw, weakerNote };
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.TallyTestList = api;
})(typeof window !== 'undefined' ? window : globalThis);
