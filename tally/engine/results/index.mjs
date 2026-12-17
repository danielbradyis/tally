// tally/engine/results: one entry point. `const A = await load()` returns every built analysis keyed by its
// tester id (the ids of tools/session-tester/analyse.js and choice.js). Each is a function of the input the
// analysis takes (see META[id].input) and returns the result object described in README.md.
// The part files are each loaded once (their own loaders are cached); the WebAssembly is read in Node
// from disk and in a browser by fetch (see README, "In a browser").
import { unitRows, holdersOf } from './units.mjs';
import { load as loadResults } from './results.mjs';
import { load as loadPaired } from './paired.mjs';
import { load as loadTables } from './tables.mjs';
import { load as loadFactorial } from './factorial.mjs';
import { load as loadBasic } from './basic.mjs';
import { load as loadAssoc } from './assoc.mjs';
import { load as loadAncova } from './ancova.mjs';
import { load as loadGee } from './gee.mjs';
import { load as loadMixed } from './mixed.mjs';

/** The version of the statistics engine, printed in every report (tests/names-versions.test.mjs holds it equal to package.json). */
export const ENGINE_VERSION = '1.0.0-beta.1';

// id -> [part, function, fixed options, input kind]. 'groups' = [{name, values}], 'strata' = [{groups}], 'data' = columns or rows,
// 'counts' = {successes, trials} or {counts}. 'plan' = planned numbers ({ sd, halfWidth }), no data. 'request' = a probability
// calculator request ({ dist, params, ... }), no data.
const MAP = {
  welch: ['results', 'welch', {}, 'groups'], logwelch: ['results', 'welch', { log: true }, 'groups'],
  mannwhitney: ['results', 'mannWhitney', {}, 'groups'],
  welchanova: ['results', 'welchAnova', {}, 'groups'], logwelchanova: ['results', 'welchAnova', { log: true }, 'groups'],
  // engine ids (catalogue row 3.28, only on request; no tester id): Brown and Forsythe (1974) test of equal means, 2+ groups.
  brownforsythe: ['results', 'brownForsythe', {}, 'groups'], logbrownforsythe: ['results', 'brownForsythe', { log: true }, 'groups'],
  // engine id (catalogue row 2.11, only on request; no tester id): two-sample Kolmogorov-Smirnov test, two groups.
  kstwo: ['results', 'ksTwo', {}, 'groups'],
  twoway: ['results', 'twoWay', {}, 'data'], logtwoway: ['results', 'twoWay', { log: true }, 'data'],
  twowayvar: ['gls', 'twoWayVar', {}, 'data'],   // gls.mjs: engine id, two factors with a residual spread per level of `by` (nlme gls varIdent)
  logtwowayvar: ['gls', 'twoWayVar', { log: true }, 'data'],
  eachcontrol: ['results', 'eachControl', {}, 'groups'], doseresponse: ['results', 'doseResponse', {}, 'data'],
  several: ['results', 'family', {}, 'results'],
  pairedt: ['paired', 'pairedt', {}, 'groups'], logpairedt: ['paired', 'pairedt', { log: true }, 'groups'],
  wilcoxon: ['paired', 'wilcoxon', {}, 'groups'], friedman: ['paired', 'friedman', {}, 'groups'],
  crossover3: ['paired', 'crossover3', {}, 'groups'],
  xover: ['paired', 'xover', {}, 'groups'], logxover: ['paired', 'xover', { log: true }, 'groups'],
  xoverrank: ['paired', 'xoverrank', {}, 'groups'], mainlandgart: ['paired', 'mainlandgart', {}, 'groups'],
  fisher: ['tables', 'fisher', {}, 'groups'], chisq: ['tables', 'chisq', {}, 'groups'], mcnemar: ['tables', 'mcnemar', {}, 'groups'],
  cochranq: ['tables', 'cochranq', {}, 'groups'],
  cmh: ['tables', 'cmh', {}, 'strata'], gcmh: ['tables', 'gcmh', {}, 'strata'],
  vanelteren: ['tables', 'vanelteren3', {}, 'strata'], vanelteren3: ['tables', 'vanelteren3', {}, 'strata'],
  kruskal: ['groups', 'kruskal', {}, 'groups'], splitsex: ['groups', 'splitsex', {}, 'data'], nbreg: ['groups', 'nbreg', {}, 'data'],
  // factorial.mjs: threeway and logthreeway are engine ids (the tester refuses three things varied; no tester id yet).
  threeway: ['factorial', 'threeWay', {}, 'data'], logthreeway: ['factorial', 'threeWay', { log: true }, 'data'],
  rmanova: ['factorial', 'repeated', {}, 'groups'], logrmanova: ['factorial', 'repeated', { log: true }, 'groups'],
  // factorial.mjs: groups of different units, each unit measured on every occasion (between-within ANOVA; catalogue row 3.19).
  mixedanova: ['factorial', 'mixedAnova', {}, 'data'],
  kaplanmeier: ['survival', 'kaplanmeier', {}, 'data'], stratlogrank: ['survival', 'stratlogrank', {}, 'data'],
  coxinteraction: ['survival', 'coxinteraction', {}, 'data'],   // fly row 11; engine id (not a tester id)
  // survival2.mjs: tester id `competing` (competing risks, row 12.12; the wizard routes to it); engine ids (no tester id yet): shared vial frailty (12.14), daily checks (12.13).
  competing: ['survival2', 'competing', {}, 'data'], vialfrailty: ['survival2', 'vialfrailty', {}, 'data'], dailychecks: ['survival2', 'dailychecks', {}, 'data'],
  // survival3.mjs: engine id (CHOOSER-GAPS.md pattern 2, time outcome with conditions in turn; no tester id yet).
  crossovertime: ['survival3', 'crossovertime', {}, 'data'],
  // basic.mjs: onesample, logonesample, wilcoxon1 take {value}; binomial {successes, trials} with {p0}; chisqgof {counts} with {expected}.
  student: ['basic', 'student', {}, 'groups'], anova: ['basic', 'anova', {}, 'groups'],
  onesample: ['basic', 'onesample', {}, 'groups'], logonesample: ['basic', 'onesample', { log: true }, 'groups'],
  wilcoxon1: ['basic', 'wilcoxon1', {}, 'groups'], binomial: ['basic', 'binomial', {}, 'counts'], chisqgof: ['basic', 'chisqgof', {}, 'counts'],
  // engine id (catalogue row 1.13, flags only, never removal; no tester id): outlier flags per group; options.method hampel (default), grubbs, grubbs_iterative, dixon.
  outliers: ['basic', 'outliers', {}, 'groups'],
  // assoc.mjs: two columns aligned by position.
  pearson: ['assoc', 'pearson', {}, 'groups'], spearman: ['assoc', 'spearman', {}, 'groups'], blandaltman: ['assoc', 'blandAltman', {}, 'groups'],
  kappa: ['assoc', 'kappa', {}, 'groups'], wkappa: ['assoc', 'wkappa', {}, 'groups'],
  icc: ['assoc', 'icc', {}, 'groups'],
  regression: ['assoc', 'regression', {}, 'groups'], deming: ['assoc', 'deming', {}, 'groups'], wdeming: ['assoc', 'deming', { weighted: true }, 'groups'],   // deming, wdeming: engine ids (only on request; no tester id), errors in both measures, ../nls/deming.mjs
  // engine id (catalogue row 13.12, the core; no tester id): ROC curve and AUC of a score against a two-level outcome; groups = [score, outcome], options.positive required.
  roc: ['assoc', 'roc', {}, 'groups'],
  // ancova.mjs
  ancova: ['ancova', 'ancova', {}, 'data'], additive: ['ancova', 'additive', {}, 'data'], fourpl: ['ancova', 'fourpl', {}, 'data'],
  ancova2: ['ancova', 'ancova2', {}, 'data'], logancova2: ['ancova', 'ancova2', { log: true }, 'data'],   // engine ids: two factors with a start value (no tester id yet)
  // gee.mjs: engine id (the tester summarises shared holders to one value per holder; no tester id runs a GEE).
  clustered: ['gee', 'clustered', {}, 'data'],
  // geeslope.mjs: tester id `geeslope` (CHOOSER-GAPS.md pattern 4, change of a yes/no or count over time between groups).
  geeslope: ['geeslope', 'geeslope', {}, 'data'],
  // mixed.mjs: engine ids (choice.js offers no mixed model; choice-map.md rows 57 and 72 mark these routes SENSITIVITY).
  growth: ['mixed', 'growth', {}, 'data'], loggrowth: ['mixed', 'growth', { log: true }, 'data'],
  holders: ['mixed', 'holders', {}, 'data'], logholders: ['mixed', 'holders', { log: true }, 'data'],
  // ordinal.mjs: engine id (the tester's pattern "two questions on scores" has no tester id).
  ordinal2: ['ordinal', 'ordinal2', {}, 'data'],
  // repeated.mjs: engine ids (MMRM, residual covariance pattern; a SENSITIVITY everywhere: no choice-map REPLACES row names it).
  mmrm: ['repeated', 'mmrm', {}, 'data'], logmmrm: ['repeated', 'mmrm', { log: true }, 'data'],
  // clusteredcat.mjs: engine id (CHOOSER-GAPS.md pattern 5, a category from units sharing holders; no tester id yet).
  clusteredcat: ['clusteredcat', 'clusteredcat', {}, 'data'],
  // engine id (CHOOSER-GAPS.md section 4, how fast a category changes over time between groups; no tester id yet).
  catslope: ['clusteredcat', 'catslope', {}, 'data'],
  icluster: ['icluster', 'icluster', {}, 'data'],   // engine id (fly row 11 with daily checks and shared vials; stage-6-icluster.md)
  // counts.mjs: tester id `nbtwoway` (CHOOSER-GAPS.md pattern 3, two questions on counts).
  nbtwoway: ['counts', 'nbtwoway', {}, 'data'],
  // threefactor.mjs: engine ids (CHOOSER-GAPS.md section 1, three things varied for counts, scores, yes/no and times; no tester id yet).
  // logit2 is logit3 with one `by` (the two-factor logistic model).
  nbthreeway: ['threefactor', 'nbthreeway', {}, 'data'], ordinal3: ['threefactor', 'ordinal3', {}, 'data'],
  logit3: ['threefactor', 'logit3', {}, 'data'], logit2: ['threefactor', 'logit3', {}, 'data'], cox3: ['threefactor', 'cox3', {}, 'data'],
  // tost.mjs: engine ids (TA-G1-20; no tester id yet). Margins and alpha come from the sealed plan: A.tost(groups, { margins: [L, U], alpha }).
  tost: ['tost', 'tost', { design: 'two_groups' }, 'groups'], logtost: ['tost', 'tost', { design: 'two_groups', log: true }, 'groups'],
  pairedtost: ['tost', 'tost', { design: 'paired' }, 'groups'], logpairedtost: ['tost', 'tost', { design: 'paired', log: true }, 'groups'],
  onesampletost: ['tost', 'tost', { design: 'one_sample' }, 'groups'], logonesampletost: ['tost', 'tost', { design: 'one_sample', log: true }, 'groups'],
  // permpower.mjs: engine ids (trial robustness line and power page, 22 Nov 2026; no tester id). Wiring of resampling/permutation.mjs and power/power.mjs.
  permutation: ['permpower', 'permutation', {}, 'groups'], power: ['permpower', 'power', {}, 'groups'],
  // samplesize.mjs: the number needed for a planned study by design (job stats-jobs-1, 3 Dec 2026; the Sample size page, plan-seal.js).
  samplesize: ['samplesize', 'size', {}, 'plan'],
  // the spread or rate a paper prints, as a number the plan can use (plan-novice M1, 10 Dec 2026; engine/planning/papers.mjs)
  planpaper: ['samplesize', 'paper', {}, 'plan'],
  // the "Not sure" tables (plan-novice M3; engine/planning/novice.mjs): o.op is convention, sdTable, pairedRTable, iccTable, holderReturn or detectableAt
  plannovice: ['samplesize', 'novice', {}, 'plan'],
  // engine ids (batch 1, 23 Nov 2026; no tester id). Equal spread: Levene about the mean (options.center 'median' = the Brown-Forsythe spread test), Bartlett.
  levene: ['results', 'levene', {}, 'groups'], bartlett: ['results', 'bartlett', {}, 'groups'],
  // statistics batch 16 (9 Dec 2026; catalogue row 1.9): the Brown-Forsythe spread test by its own name (`brown_forsythe` is the
  // Brown-Forsythe ANOVA of means). Levene about the median; refs-sb16.json (scipy.stats.levene, center 'median').
  brown_forsythe_spread: ['sb16', 'brownForsytheSpread', {}, 'groups'],   // results.mjs levene, center always 'median'; its own analysis id
  // every pair with unequal variances, 3+ groups: Dunnett's T3 (studentised maximum modulus, fractional Welch df), Tamhane's T2 (Sidak).
  dunnettt3: ['results', 'unequalPairs', { method: 'dunnett_t3' }, 'groups'], tamhanet2: ['results', 'unequalPairs', { method: 'tamhane_t2' }, 'groups'],
  // Lin's concordance correlation (two columns aligned by position); NNT with the inverted Newcombe interval (group 1 control, group 2 treated).
  ccc: ['assoc', 'ccc', {}, 'groups'], nnt: ['tables', 'nnt', {}, 'groups'],
  // fits.mjs: engine ids (batch 2, 24 Nov 2026; no tester id). Enzyme inhibition (rate against substrate and inhibitor, four models ranked by AIC), logistic growth curve.
  inhibition: ['fits', 'inhibition', {}, 'data'], logisticgrowth: ['fits', 'logisticGrowth', {}, 'data'],
  // Hosmer-Lemeshow goodness of fit of a logistic regression (0/1 outcome, numeric predictors), groups by quantiles of fitted risk.
  hosmerlemeshow: ['fits', 'hosmerLemeshow', {}, 'data'],
  // engine ids (batch 3, 24 Nov 2026; no tester id). Exact Poisson: a count or a rate { events, time } (Garwood), the ratio of two rates { events: [x1, x2], time: [T1, T2] } (conditional exact, as R poisson.test).
  poissonrate: ['basic', 'poissonrate', {}, 'counts'],
  // job stats-g13-s1 (10 Dec 2026; catalogue row 13.5): do the units share one rate? Pearson X2 on the unit totals over k - 1 df { events: [..], time: [..] }
  poissondispersion: ['basic', 'poissondispersion', {}, 'counts'], rateratio: ['basic', 'rateratio', {}, 'counts'],
  // summary.mjs: tests from summary numbers, groups = [{ name, mean, sd (or sem), n }]; options.n 'independent_units' is required (the caller states what n counts).
  summarystudent: ['summary', 'summarystudent', {}, 'groups'], summarywelch: ['summary', 'summarywelch', {}, 'groups'], summaryonesample: ['summary', 'summaryonesample', {}, 'groups'],
  summaryanova: ['summary', 'summaryanova', {}, 'groups'], summarywelchanova: ['summary', 'summarywelchanova', {}, 'groups'],
  // auc.mjs: area under the curve per subject (trapezoid; plain and incremental), groups compared on one value per unit (subject, or holder when named).
  auc: ['auc', 'auc', {}, 'data'],
  // assoc.mjs: agreement of several raters, one group per rater aligned by unit: Fleiss' kappa, Krippendorff's alpha (options.level).
  fleiss: ['assoc', 'fleiss', {}, 'groups'], krippendorff: ['assoc', 'krippendorff', {}, 'groups'],
  // fits.mjs: parallel-line and slope-ratio assays, data { prep, dose, response }, options.standard required; relative potency with Fieller limits, validity tests.
  parallelline: ['fits', 'parallelLine', {}, 'data'], sloperatio: ['fits', 'slopeRatio', {}, 'data'],
  // describe.mjs: engine ids (batch 4, 24 Nov 2026; no tester id). Summaries of one column (a list, { values, holders } or [{ name, values }]); weightedmean takes { values, weights }.
  harmonicmean: ['describe', 'harmonicMean', {}, 'groups'], weightedmean: ['describe', 'weightedMean', {}, 'data'], trimmedmean: ['describe', 'trimmedMean', {}, 'groups'],
  winsorised: ['describe', 'winsorised', {}, 'groups'], mad: ['describe', 'mad', {}, 'groups'], skewness: ['describe', 'skewKurt', {}, 'groups'], mestimators: ['describe', 'mEstimators', {}, 'groups'],
  // linear-plateau and quadratic-plateau curves ({ x, y, holders }); values below a detection limit ({ values, below }): Kaplan-Meier and robust ROS.
  linearplateau: ['fits', 'plateau', { model: 'linear' }, 'data'], quadraticplateau: ['fits', 'plateau', { model: 'quadratic' }, 'data'],
  nondetects: ['nondetects', 'nondetects', {}, 'data'],
  // engine ids (batch 5, 25 Nov 2026; no tester id). diversity.mjs: species counts per site (a list, a list of lists or { counts, sites }): richness, Shannon, Simpson, evenness, Chao1; rarefied richness with its SE.
  diversity: ['diversity', 'diversity', {}, 'data'], rarefaction: ['diversity', 'rarefaction', {}, 'data'],
  // distances.mjs: distances between the rows of a table. jaccard and mahalanobis take { matrix, names }; gower takes { columns, types, levels } (mixed columns, missing values allowed).
  jaccard: ['distances', 'jaccard', {}, 'data'], gower: ['distances', 'gower', {}, 'data'], mahalanobis: ['distances', 'mahalanobis', {}, 'data'],
  // clusters.mjs: k-means grouping of rows ({ matrix }, options.k or options.centres; Lloyd's method, seeded starts) and silhouette widths ({ matrix or distances, groups }).
  kmeans: ['clusters', 'kmeans', {}, 'data'], silhouette: ['clusters', 'silhouette', {}, 'data'],
  // modelavg.mjs: Akaike weights of models ([{ name, logLik, k, n }]), model-averaged estimates from summary numbers, and from rows ({ data, response, models: [{ terms }] }, straight-line models).
  akaikeweights: ['modelavg', 'akaikeWeights', {}, 'results'], modelaverage: ['modelavg', 'modelAverage', {}, 'results'], averagelinear: ['modelavg', 'averageLinear', {}, 'data'],
  // ../power/precision.mjs: units needed for a confidence interval of a planned width: a mean { sd, halfWidth }, a proportion { p, halfWidth }, a difference of two means { sd, halfWidth, ratio }.
  widthmean: ['precision', 'widthMean', {}, 'plan'], widthproportion: ['precision', 'widthProportion', {}, 'plan'], widthdifference: ['precision', 'widthDifference', {}, 'plan'],
  // engine ids (batch 6, 25 Nov 2026; no tester id). The eight files keep their own call forms; BATCH6 below turns each into (input, options) and the usual result or refusal.
  // ../multivariate/nmds.mjs: non-metric scaling of a square table of dissimilarities (the table, or { distances }); the stress of a given picture ({ distances, points }).
  nmds: ['nmds', 'nmds', {}, 'data'], nmdsstress: ['nmds', 'nmdsStress', {}, 'data'],
  // ../multivariate/mardia.mjs: Mardia's skewness and kurtosis tests on rows of several columns (the table, or { matrix, unit }).
  mardia: ['mardia', 'mardia', {}, 'data'],
  // ../multivariate/ordination.mjs boxM (row 1.24; the front door of it made 9 Dec 2026, job stats-g1-s2): Box's M test that groups share one covariance matrix, on { matrix, groups } (one label per row); a group with no more rows than columns, or a singular covariance, is refused by the file itself ({ ok: false, status: 'not_computable', reason }).
  box_m: ['ordination', 'boxM', {}, 'data'],
  // popgen.mjs: { genotypes (copies of one allele, individuals by loci), population, individual, loci }; amova takes { haplotypes or distances, population, group, individual }.
  heterozygosity: ['popgen', 'heterozygosity', {}, 'data'], fst: ['popgen', 'fst', {}, 'data'], amova: ['popgen', 'amova', {}, 'data'],
  // crossval.mjs: k-fold cross-validation with given folds ({ y, x (rows), fold, unit }; options.model 'linear' or 'logistic'); calibration curve ({ probability, y }).
  crossvalidation: ['crossval', 'kfold', {}, 'data'], calibration: ['crossval', 'calibration', {}, 'data'],
  // ../qc/tolerance.mjs: tolerance intervals from values (a list, or { values, unit, coverage, confidence }); the factors alone ({ n, coverage, confidence }) and the smallest n ({ coverage, confidence }).
  tolerance: ['tolerance', 'normal', {}, 'data'], tolerancenonparametric: ['tolerance', 'nonparametric', {}, 'data'],
  tolerancefactors: ['tolerance', 'factors', {}, 'plan'], tolerancesamplesize: ['tolerance', 'smallestN', {}, 'plan'],
  // ../resampling/bayesfactors.mjs: default Bayes factors for several groups, a regression ({ y, x: columns, unit }), a correlation ({ x, y, unit }) and one share ({ successes, trials }).
  bfanova: ['bayesfactors', 'anova', {}, 'groups'], bfregression: ['bayesfactors', 'regression', {}, 'data'], bfcorrelation: ['bayesfactors', 'correlation', {}, 'data'],
  bfproportion: ['bayesfactors', 'proportion', {}, 'counts'],
  // ../mixed/heritability.mjs: heritability and adjusted genotype means; the input is the columns, the options { response, genotype, random, plot }.
  heritability: ['heritability', 'heritability', {}, 'data'],
  // ../survival/tobit.mjs: regression for an outcome recorded only inside limits ({ y, x: columns, unit }; options left, right, level).
  tobit: ['tobit', 'tobit', {}, 'data'],
  // engine ids (small circadian core, 25 Nov 2026; no tester id). The two rhythm files keep their own call forms; RHYTHM below turns each into (input, options).
  // ../rhythm/cosinor.mjs: single-component cosinor at a given period ({ times, values, unit, period, alpha }): mesor, amplitude, acrophase, zero-amplitude F test, limits from the joint ellipse.
  cosinor: ['cosinor', 'cosinor', {}, 'data'],
  // ../rhythm/circular.mjs: mean time on a cycle and mean resultant length (a list of times, or { times, weights, unit, period }); Rayleigh test of uniformity (a list, or { times, unit, period }):
  // its p is a number, or null with `pBelow` a bound the p is below, or null with no bound below n = 5; the bound is never made a number here.
  circularmean: ['circular', 'circularMean', {}, 'data'], rayleigh: ['circular', 'rayleigh', {}, 'data'],
  // engine ids (register 5, 25 Nov 2026; no tester id). Each id is the `analysis` name its file gives; REGISTER5 below.
  // ../survival/logrank-trend.mjs (12.6): log-rank test for trend ({ time, event, group, strata, cluster }; options order, scores, weights, rho, gamma).
  'logrank-trend': ['logranktrend', 'trend', {}, 'data'],
  // ../survival/weighted-logrank.mjs (12.7): Gehan-Breslow, Tarone-Ware, Peto-Prentice, modified Peto, Fleming-Harrington, log-rank (same input; options weights, rho, gamma, order).
  'weighted-logrank': ['weightedlogrank', 'test', {}, 'data'],
  // ../calibration/weighted.mjs (23.1): weighted calibration line ({ x, y, unit }); with `unknowns` also their concentrations (options weights, level).
  // Not the id `calibration` above (a probability calibration curve).
  'calibration.weighted': ['calweighted', 'calibrate', {}, 'data'],
  // ../calibration/lod.mjs (23.2): LOD and LOQ by ICH Q2(R2) ({ x, y, blank, intercepts, unit, blankUnit }; options sigma, weights) or Eurachem ({ results, unit }; options n, blankCorrected, nb, kQ).
  'calibration.limits': ['callimits', 'limits', {}, 'data'],
  // ../calibration/linearity.mjs (23.3): lack of fit, quadratic term, residuals and RSD ({ x, y, unit }; options weights, alpha).
  'calibration.linearity': ['callinearity', 'check', {}, 'data'],
  // engine ids (register, next five, 25 Nov 2026; no tester id). Each id is the `analysis` name its file gives; NEXT5 below.
  // ../calibration/stdadd.mjs (23.19): standard addition ({ x: amount added, y: response, unit }; options level, dilution).
  'calibration.standard_addition': ['calstdadd', 'estimate', {}, 'data'],
  // ../spatial/moran.mjs (20.1, global): Moran's I and Geary's C ({ values, weights: a square table or a spatial.weights result };
  // options style, permutations, seed (needed when permutations are run), alternative, exactLimit).
  'spatial.autocorrelation': ['spatial', 'autocorrelation', {}, 'data'],
  // the same file's weights helpers: { rows, cols, type } a grid; { coordinates, type, k, threshold } nearest or distance band;
  // { values, coordinates } one mean per place. Kept apart from the test because a table must be made and seen before it is used.
  'spatial.weights': ['spatial', 'weights', {}, 'data'],
  // ./qpcr.mjs (11.7): amplification efficiency ({ quantity | log10Quantity, cq }; options level) and normalisation to reference
  // genes ({ wells, target, references, efficiencies, control }; the four settings may come as options, the input wins).
  qpcr_efficiency: ['qpcr', 'efficiency', {}, 'data'], qpcr_normalise: ['qpcr', 'normalise', {}, 'data'],
  // ../qc/runchart.mjs (22.6): run chart and its run tests (a list, or { values, subgroups }; options centre, plot).
  run_chart: ['runchart', 'runChart', {}, 'data'],
  // ../resampling/generate.mjs (26.5): simulated data, one group ({ dist, parameters, n, seed, stream }) or several ([{ name, n, dist,
  // parameters }] or { groups, seed }); seed and stream may come as options, the input wins; no seed is refused.
  generate: ['generate', 'generate', {}, 'data'], generate_groups: ['generate', 'generateGroups', {}, 'data'],
  // engine ids (register, pass of ten, 25 Nov 2026; no tester id). Each id is the `analysis` name its file gives; PASS10 below.
  // ./normality.mjs (1.8): Anderson-Darling and Lilliefors (a list, or { values, ... } as the other one-column ids; options log).
  anderson_darling: ['normality', 'andersonDarling', {}, 'data'], lilliefors: ['normality', 'lilliefors', {}, 'data'],
  // ../lm/influence.mjs (1.10): Cook, DFFITS, COVRATIO, DFBETAS, PRESS of a linear model fitted here ({ model, data, holders }).
  influence: ['influence', 'influence', {}, 'data'],
  // ../lm/namedposthoc.mjs (5.22): REGWQ, SNK, Duncan, Hochberg GT2 (groups; options method, alpha). Many groups take seconds: off the interface thread.
  named_posthoc: ['namedposthoc', 'run', {}, 'groups'],
  // job stats-g5-s2 (10 Dec 2026), rows 5.3, 5.14, 5.12: wiring only; every number is ../lm/emm.mjs's (Dunnett by the exact quadrature of
  // the multivariate t with a shared control, Scheffe's F) on a one-way ../lm/lm.mjs fit, or ../ranks/blocks.mjs friedmanPosthoc (Nemenyi).
  // dunnett and scheffe: groups [{ name, values }] (3 to 50); dunnett options control (the position of the control, default 0).
  // nemenyi: conditions [{ name, values }] aligned by unit (value i of every condition is one unit), 3 to 50 conditions.
  // job stats-g5-s2: one id per named post hoc test, each named_posthoc with its method fixed (regwq was a spelling of named_posthoc until then)
  regwq: ['namedposthoc', 'run', { method: 'regwq' }, 'groups'], snk: ['namedposthoc', 'run', { method: 'snk' }, 'groups'],
  duncan: ['namedposthoc', 'run', { method: 'duncan' }, 'groups'], gt2: ['namedposthoc', 'run', { method: 'gt2' }, 'groups'],
  dunnett: ['posthocs', 'dunnett', {}, 'groups'], scheffe: ['posthocs', 'scheffe', {}, 'groups'], nemenyi: ['posthocs', 'nemenyi', {}, 'groups'],
  // ./pairedprop.mjs (13.13): paired difference of proportions ({ bothYes, yesOnlySecond, yesOnlyFirst, bothNo } or { first, second, units }; options level, method).
  paired_proportion_difference: ['pairedprop', 'difference', {}, 'data'],
  // ../rhythm/watsonwilliams.mjs (18.14): do groups of times on a cycle share a mean direction (groups; options period).
  watson_williams: ['watsonwilliams', 'test', {}, 'groups'],
  // ../resampling/bfcontingency.mjs (28.1): Bayes factor for a table (a table, { table } or { rowVar, colVar, units }; options sampling, which the file requires, fixedMargin, priorConcentration).
  bayes_factor_contingency: ['bfcontingency', 'bf', {}, 'data'],
  // ../psychometrics (15.1, 15.3, 15.9, 15.4): rows of item answers (rows, or { rows, unit }; options reverse, scaleMin, scaleMax and each one's own).
  scale_scores: ['scale', 'score', {}, 'data'], cronbach_alpha: ['scale', 'alpha', {}, 'data'],
  mcdonald_omega: ['reliability', 'omega', {}, 'data'], split_half: ['reliability', 'splitHalf', {}, 'data'],
  item_analysis: ['items', 'analyse', {}, 'data'],
  // parallel analysis draws random numbers: a seed is needed (options.seed; for factor_analysis without nFactors also options.parallel.seed). Seconds for many items: off the interface thread.
  factor_analysis: ['efa', 'analyse', {}, 'data'], parallel_analysis: ['efa', 'parallel', {}, 'data'], factor_adequacy: ['efa', 'adequacy', {}, 'data'],
  // engine ids (register, last nine, 25 Nov 2026; no tester id). Each id is the `analysis` name its file gives (generalised_esd
  // excepted: its result keeps the file's analysis 'outliers' with method 'generalised_esd'); LAST9 below.
  // ../plotdata/distribution.mjs (1.4): frequency table, histogram (options rule, bins, breaks), ECDF (level), kernel density
  // (bandwidth, at, points, cut): a list or { values, ... } as the other one-column ids; bandwidth from a list or { values, rule } (options rule).
  frequency_table: ['distribution', 'frequencyTable', {}, 'data'], histogram: ['distribution', 'histogram', {}, 'data'],
  ecdf: ['distribution', 'ecdf', {}, 'data'], density: ['distribution', 'density', {}, 'data'], bandwidth: ['distribution', 'bandwidth', {}, 'data'],
  // ./esd.mjs (1.13): generalised ESD (Rosner), an id of its own beside outliers (options maxOutliers, alpha).
  generalised_esd: ['esd', 'generalisedEsd', {}, 'data'],
  // ./roccompare.mjs (13.12): DeLong difference of two AUCs ({ score1, score2, outcome, units } paired, or { sampleA, sampleB }), partial AUC
  // and precision-recall ({ score, outcome, units }). A row with a missing value is refused here (roc drops and counts it).
  auc_difference: ['roccompare', 'aucDifference', {}, 'data'], partial_auc: ['roccompare', 'partialAuc', {}, 'data'],
  precision_recall: ['roccompare', 'precisionRecall', {}, 'data'],
  // ../survival/parametric.mjs (12.9): the data columns; options time, event, terms, family, level, unit, factors, intercept, scale.
  // The quantile (B10 life, the median) refits the model here (options p, at as well); plot positions from a list or { times, events }.
  'parametric-survival': ['parametric', 'fit', {}, 'data'], 'parametric-survival-quantile': ['parametric', 'quantile', {}, 'data'],
  'probability-plot-positions': ['parametric', 'plotPositions', {}, 'data'],
  // ../mixed/slopes-ladder.mjs (7.7): { model, data }, the ladder takes no options (any given are refused, not dropped).
  // ../mixed/fallback.mjs (7.10, 7.1): { model, data }; options cluster, simplify, weights (given with the data they win).
  'mixed-slopes-ladder': ['slopesladder', 'ladder', {}, 'data'], 'mixed-fallback-ladder': ['fallback', 'fallback', {}, 'data'],
  'cluster-summary': ['fallback', 'clusterSummary', {}, 'data'],
  // ../nls/forms.mjs (8.27): { form, x, y }; options go to the fit (level, weights, fixed, bounds, starts). forms.mjs adds its
  // ten forms to MODELS (models.mjs) when it is imported, which is only when load() runs.
  'curve-form': ['forms', 'fit', {}, 'data'],
  // ../nls/ic50.mjs (10.2): { model: 'LL3' | 'LL4' | 'LL5', x, y }, the curve fitted here (options.fit go to that fit; the rest,
  // response and level, to the rule); ic50-across-runs: a list or { values } (options unit, level). The bend-point rule (relative
  // IC50) rests on a constant not yet checked against its paper (Q89): every result that uses it says 'bend_point_rule_provisional'.
  'ic50-rules': ['ic50', 'rules', {}, 'data'], 'ic50-relative': ['ic50', 'relative', {}, 'data'], 'ic50-absolute': ['ic50', 'absolute', {}, 'data'],
  // job stats-a (28 Nov 2026), engine ids (no tester id yet). superiority.mjs (6.5): two groups [{ name, values }], group 2 against
  // group 1 as mannwhitney (the unit of each value read the same way): the rank-biserial correlation, which is Cliff's delta, with its
  // interval (options level, method); rankbiserialpaired: two lists paired by position (the Wilcoxon signed-rank form; options level,
  // method, holders, duplicates). ../nls/nls.mjs testParameter (10.25): { model, x, y, parameter, value }, the curve fitted here
  // (options.fit go to that fit; level to the test; holders, with the data or in the options, and duplicates: the unit of each row).
  rankbiserial: ['rankeffect', 'rankBiserial', {}, 'groups'], cliffdelta: ['rankeffect', 'cliffDelta', {}, 'groups'],
  rankbiserialpaired: ['rankeffect', 'rankBiserialPaired', {}, 'groups'], 'curve-parameter-test': ['paramtest', 'test', {}, 'data'],
  // job stats-g2-s2 (10 Dec 2026), row 2.15: the Brunner-Munzel test of two groups [{ name, values }], group 2 against group 1 (options level).
  brunnermunzel: ['rankeffect', 'brunnerMunzel', {}, 'groups'],
  'ic50-across-runs': ['ic50', 'acrossRuns', {}, 'data'],
  // ../glm/lrtest.mjs (23.10): two nested models as numbers ({ small, big }, each { logLik, npar, n }; options boundary), a sequence
  // (a list or { models }), significance in sigma ({ p } or { sigma }; options sides).
  'likelihood-ratio-test': ['lrtest', 'test', {}, 'data'], 'likelihood-ratio-sequence': ['lrtest', 'sequence', {}, 'data'],
  significance: ['lrtest', 'significance', {}, 'data'],
  // register, blocks of ten (26 Nov 2026; no tester id); BLOCKS10 below. Each result keeps its file's fields, with `analysis` set to the id.
  // Option names and record fields a file does not take are refused (option_not_taken, field_not_taken), never dropped.
  // ../basictests (1.18, 1.19, 2.13, 2.14, 8.34): { x, y } for two_variances and yuen (each a list or { values, holders }); a list or
  // { values, holders } for one_variance and z_one_sample; compare_correlations: { r1, n1, r2, n2 }, { x1, y1, x2, y2, holders1, holders2 },
  // { r12, r13, r23, n } or { j, k, h, holders }, and for two correlations that share no variable { r12, r34, r13, r14, r23, r24, n }
  // or { j, k, h, m, holders }. Options alternative, level, and ratio; variance or sd; trim, delta; sigma, mu.
  // The Bonett interval of two_variances: checked against two independent Python references written from Bonett (2006)
  // (tests/bonett.test.mjs, engine/results/test/sb16.test.mjs), so the 'not yet validated' label was removed (batch 16, 9 Dec 2026).
  two_variances: ['basictests', 'twoVariances', {}, 'data'], one_variance: ['basictests', 'oneVariance', {}, 'data'],
  yuen: ['basictests', 'yuen', {}, 'data'], z_one_sample: ['basictests', 'zTest', {}, 'data'],
  compare_correlations: ['basictests', 'compareCorrelations', {}, 'data'],
  // ../multiplicity/adjust.mjs (5.5 to 5.8): a list of P values or { p }; options family, alpha. The false-discovery-rate methods
  // (benjamini_hochberg, benjamini_yekutieli, benjamini_krieger_yekutieli, storey_q) are refused unless options.family is 'screening'.
  benjamini_hochberg: ['multiplicity', 'benjaminiHochberg', {}, 'data'], hochberg: ['multiplicity', 'hochberg', {}, 'data'],
  hommel: ['multiplicity', 'hommel', {}, 'data'], fixed_sequence: ['multiplicity', 'fixedSequence', {}, 'data'],
  benjamini_yekutieli: ['multiplicity', 'benjaminiYekutieli', {}, 'data'], benjamini_krieger_yekutieli: ['multiplicity', 'benjaminiKriegerYekutieli', {}, 'data'],
  storey_q: ['multiplicity', 'storeyQ', {}, 'data'],
  // job stats-g5-s1 (10 Dec 2026), row 5.1: holm, bonferroni, sidak (../multiplicity/adjust.mjs, adjustP's numbers); a list of P values or { p }; option alpha.
  holm: ['multiplicity', 'holm', {}, 'data'], bonferroni: ['multiplicity', 'bonferroni', {}, 'data'], sidak: ['multiplicity', 'sidak', {}, 'data'],
  // ../multiplicity/partial.mjs (8.4): { x, y, z, subject } (z a list of covariate columns; a repeated subject id is refused); option level.
  partial_correlation: ['multiplicity', 'partialCorrelation', {}, 'data'],
  // register 1.21 (26 Nov 2026; no tester id): ../distributions/calculator.mjs, the probability calculator; CALC21 below. No data and
  // no options: the input is the request { dist, params, ... } the file takes (x; p, tail; from, to; from, to, points); probability_families
  // takes nothing (every distribution) or { dist } (that one). A field or option the file does not take is refused, never dropped.
  probability_calculator: ['calculator', 'probability', {}, 'request'], probability_quantile: ['calculator', 'quantile', {}, 'request'],
  probability_between: ['calculator', 'between', {}, 'request'], probability_curve: ['calculator', 'curve', {}, 'request'],
  probability_families: ['calculator', 'families', {}, 'request'],
  // register 634P (26 Nov 2026; no tester id); R634P below. Each result keeps its file's fields, with `analysis` set to the id.
  // Option names and record fields a file does not take are refused (option_not_taken, field_not_taken), never dropped; so are
  // misspelt keys inside a model, an event or a row. A file's own throw on bad data comes back as reason 'input_refused' (with
  // `detail`, escape before showing it); the ranks files' coded throws as their code.
  // ../glm/tweedie.mjs (8.13): { model, data }, model as the linear model plus power (required), link, offset, weights, units, control.
  tweedie: ['tweedie', 'fit', {}, 'data'],
  // ../ranks/seasonal.mjs (21.2): a list in time order or { values }; options period (required), method, correct, dependence, budget.
  seasonal_kendall: ['ranks634', 'seasonalKendall', {}, 'data'], seasonal_sen: ['ranks634', 'seasonalSen', {}, 'data'],
  // ../ranks/pelt.mjs (21.11): a list or { values }; options penalty, minSize, sigma, maxWork.
  pelt: ['ranks634', 'pelt', {}, 'data'],
  // ../did/propensity.mjs (9.12): { treatment, x, unit }; options estimand, stabilise, trim, truncate, smdGuide.
  propensity_scores: ['propensity', 'fit', {}, 'data'],
  // ../did/abnormal-returns.mjs (9.16): { market, events } (each event { name, firm, returns, day0, market }); options estimation,
  // event, windows, model, missingEstimation, minSharedDays.
  abnormal_returns: ['abnormal', 'study', {}, 'data'],
  // ../did/event.mjs (9.4, information beside Callaway-Sant'Anna): { id, t, y, g, x, w }; options anticipation, alpha, and
  // controlGroup (Sun-Abraham), leads (pre-trends).
  event_sun_abraham: ['eventstudy', 'sunAbraham', {}, 'data'], event_imputation: ['eventstudy', 'imputation', {}, 'data'],
  event_pretrends: ['eventstudy', 'pretrends', {}, 'data'],
  // ../qc/oot.mjs (22.21): oos takes a list of results (numbers or { value, batch, time }) or { results }, options lower, upper,
  // decimals; the out-of-trend checks take rows [{ batch, time, value }] or { rows }, with their own options.
  oos: ['oot', 'oos', {}, 'data'], oot_within_batch: ['oot', 'withinBatch', {}, 'data'], oot_pooled: ['oot', 'pooled', {}, 'data'],
  oot_by_time_point: ['oot', 'byTimePoint', {}, 'data'],
  // ../mixed/hausman.mjs (9.2): { data } (columns) with unit, response, regressors, time, given with the data or as options (the data win).
  hausman: ['hausman', 'hausman', {}, 'data'],
  // ../mixed/delta-adjust.mjs (27.3, the delta part): { data } (one row per unit) with response, group, reference, covariates,
  // auxiliary, unit, m, seed (required), level, and delta, shift (delta_adjust) or range, steps, alpha, shift (delta_tipping_point),
  // given with the data or as options (the data win); rubin_pool: { estimates, variances }, options dfComplete, level.
  delta_adjust: ['deltaadjust', 'analyse', {}, 'data'], delta_tipping_point: ['deltaadjust', 'tippingPoint', {}, 'data'],
  rubin_pool: ['deltaadjust', 'pool', {}, 'data'],
  // ../survival/discrete.mjs (24.4): { time, event, x, cluster } (one row per subject) or { id, period, event, x, cluster } (one row
  // per subject and period); discrete_time options link, time, level, at; person_period (the expansion and life table) none.
  discrete_time: ['discrete', 'fit', {}, 'data'], person_period: ['discrete', 'expand', {}, 'data'],
  // ../multivariate/cancor.mjs (17.6): { X, Y, unit } (tables of rows); options unit, xNames, yNames.
  canonical_correlation: ['cancor', 'cancor', {}, 'data'],
  // ../multivariate/dbrda.mjs, varpart.mjs (18.7): { D, model, data } (model { terms, conditions, factors }); varpart { Y or D, sets,
  // data }. Options unit, correction, permutations, seed, strata, permutationMatrix, by (dbrda); scale, factors (varpart).
  dbrda: ['dbrda', 'dbrda', {}, 'data'], pcoa: ['dbrda', 'pcoa', {}, 'data'], variation_partitioning: ['dbrda', 'varpart', {}, 'data'],
  // ../lm/stripplot.mjs (3.8): { model, data }, model { response, block, horizontal, vertical, unit }; options duplicates, level.
  strip_plot: ['stripplot', 'analyse', {}, 'data'],
  // job stats-g3-s1 (10 Dec 2026), rows 3.6 to 3.9: ../lm/wrappers.mjs rcbd and latinSquare, ../lm/splitplot.mjs aov and means.
  // rcbd { y, block, trt } and latin_square { y, row, col, trt }: options random (blocks, or rows and columns, as random effects), level, and
  // unit (the data's own columns that name each plot) with duplicates; split_plot { y, block, whole, sub }: the whole-plot factor tested on the
  // block x whole-plot error, the subplot factor and the interaction on the within error; options level, duplicates ('average': the mean of each subplot).
  rcbd: ['blockdesigns', 'rcbd', {}, 'data'], latin_square: ['blockdesigns', 'latinSquare', {}, 'data'], split_plot: ['blockdesigns', 'splitPlot', {}, 'data'],
  // ../lm/doe.mjs (3.11, 3.12, 3.13, 3.23), job stats-g3-s2 (10 Dec 2026): { design (rows of coded levels), y, factors }; factorial_effects option maxOrder,
  // level (Lenth); lenth { effects } or a list of effects, option level; fractional_factorial field generators, option aliasOrder; response_surface option order (1, 2).
  factorial_effects: ['doe', 'factorialEffects', {}, 'data'], lenth: ['doe', 'lenth', {}, 'data'], fractional_factorial: ['doe', 'fractionalFactorial', {}, 'data'],
  plackett_burman: ['doe', 'plackettBurman', {}, 'data'], response_surface: ['doe', 'responseSurface', {}, 'data'],
  // ../psychometrics/omegah.mjs (15.1) and omegaci.mjs (15.3): rows of item answers (rows, or { rows, unit }; options reverse,
  // scaleMin, scaleMax, unit, and factors, or resamples, seed (required here), level, method); from a correlation matrix
  // (a matrix or { correlation }; option factors).
  omega_hierarchical: ['omegah', 'omegaHierarchical', {}, 'data'], omega_hierarchical_from_correlation: ['omegah', 'fromCorrelation', {}, 'data'],
  omega_interval: ['omegaci', 'omegaInterval', {}, 'data'],
  // register 634P-2 (26 Nov 2026; no tester id); R634P2 below, refusals as register 634P.
  // ./dixon.mjs (1.13): a list, { values, holders } or [{ name, values, holders }]; options ratio ('auto', r10, r11, r21, r22), alpha, holders.
  dixon_ratio: ['dixon', 'dixonRatio', {}, 'data'],
  // ./noec.mjs (18.17): [{ concentration, values, vessels }] or { groups }; options method, direction, alpha, trend { method, B, seed }.
  noec: ['noec', 'noec', {}, 'data'],
  // ./clusterg.mjs (6.9): Hedges' g of a cluster-randomised trial ({ treatment, control, icc } summaries or { values, arm, cluster, icc }
  // rows; option icc) and the Cox index ({ treatment, control } of { events | proportion, n }; options cluster { icc, sizes | clusters }, clustered).
  cluster_hedges_g: ['clusterg', 'clusterG', {}, 'data'], cox_index: ['clusterg', 'coxIndex', {}, 'data'],
  // ./allelicrich.mjs (19.2): { genotypes, population, individual, loci }; options ploidy, g, loci, individual, missingCodes (the data win).
  allelic_richness: ['allelicrich', 'allelicRichness', {}, 'data'],
  // ./genorm.mjs (11.7): geNorm M, { wells: [{ sample, gene, cq, group }], genes, efficiencies } or { quantities, samples }; no options.
  qpcr_genorm: ['genorm', 'stability', {}, 'data'],
  // ../resampling/generatenested.mjs, generatecorrelated.mjs, generatesurvival.mjs (26.5): simulated data, the seed required (with the
  // data or as an option): { groups: [{ name, mean }], levels: [{ name, count, sd }] }; { groups: [{ name, n, means }], times, sdBetween,
  // sdWithin, structure, rho }; { variables: [{ name, mean, sd }] or [{ name, p }], correlation, n }; { groups: [{ name, n, dist, parameters }], censoring }.
  generate_nested: ['generators26', 'generateNested', {}, 'data'], generate_repeated: ['generators26', 'generateRepeated', {}, 'data'],
  generate_correlated: ['generators26', 'generateCorrelated', {}, 'data'], generate_correlated_binary: ['generators26', 'generateCorrelatedBinary', {}, 'data'],
  generate_survival: ['generators26', 'generateSurvival', {}, 'data'],
  // statistics batch 1 (8 Dec 2026; no tester id). Each file states its input, options and refusals; refusals and option checks as register 634P-2.
  // ./ratiostats.mjs (1.26): { numerator, denominator }. ./moses.mjs (2.12): [{ name, values }] x 2; moses options control, trim.
  // ./audps.mjs (3.20): { times, values } or { times, units }; option max. ./lmdiag.mjs (8.29): { y, x }. ./evalue.mjs (9.18):
  // { measure, estimate, lower, upper, se }; options rare, trueValue. ./platequality.mjs (11.2): { wells }; options rows, columns.
  // ./symmetry.mjs (13.9): a k x k table or { table }.
  ratio_statistics: ['sb1', 'ratioStats', {}, 'data'], moses: ['sb1', 'moses', {}, 'groups'], wald_wolfowitz: ['sb1', 'waldWolfowitz', {}, 'groups'],
  audps: ['sb1', 'audps', {}, 'data'], residual_checks: ['sb1', 'residualChecks', {}, 'data'], e_value: ['sb1', 'eValue', {}, 'data'],
  plate_quality: ['sb1', 'plateQuality', {}, 'data'], symmetry: ['sb1', 'symmetry', {}, 'data'],
  // statistics batch 2 (8 Dec 2026; population genetics; no tester id). Each file states its input, options and refusals.
  // ./linkage.mjs (19.5, 19.15): { locus1, locus2 } or { haplotypes }; { genotypes } with options window, step, r2.
  // ./seqstats.mjs (19.13, 19.8): aligned sequences (strings) or { sequences }.
  // ./genoqc.mjs (19.14): { genotypes, status }; options snpCallRate, individualCallRate, maf, hweP, heterozygositySd.
  linkage_disequilibrium: ['sb2', 'linkageDisequilibrium', {}, 'data'], ld_pruning: ['sb2', 'ldPruning', {}, 'data'],
  sequence_diversity: ['sb2', 'sequenceDiversity', {}, 'data'], neutrality_tests: ['sb2', 'neutralityTests', {}, 'data'],
  genotype_qc: ['sb2', 'genotypeQc', {}, 'data'],
  // statistics batch 3 (8 Dec 2026; no tester id), as batch 1. ./typicalerror.mjs (6.8): { trial1, trial2, arms }; options level,
  // swcFactor. ./boxcox.mjs (8.20): { y, x }; option level. ./cellcounts.mjs (11.4): { squares, dilution, live, dead, passages,
  // counts, curve, seed }; option level. ./mpn.mjs (11.9): { levels } or a list; option level. ./decisioncurve.mjs (13.14):
  // { outcome, risk }; option thresholds. ./reri.mjs (13.16): { estimates, covariance } or { outcome, a, b, covariates }; option level.
  typical_error: ['sb3', 'typicalError', {}, 'data'], box_cox: ['sb3', 'boxCox', {}, 'data'], cell_counts: ['sb3', 'cellCounts', {}, 'data'],
  mpn: ['sb3', 'mpn', {}, 'data'], decision_curve: ['sb3', 'decisionCurve', {}, 'data'], reri: ['sb3', 'reri', {}, 'data'],
  // statistics batch 4 (8 Dec 2026; no tester id), as batch 1: ./curves4.mjs states each input. binding_saturation,
  // binding_competitive, binding_association, binding_dissociation (10.6), schild (10.7), von_bertalanffy (10.18),
  // curve_residual_tests (10.11); the new forms of 10.8 are reached through curve-form.
  binding_saturation: ['sb4', 'bindingSaturation', {}, 'data'], binding_competitive: ['sb4', 'bindingCompetitive', {}, 'data'],
  binding_association: ['sb4', 'bindingAssociation', {}, 'data'], binding_dissociation: ['sb4', 'bindingDissociation', {}, 'data'],
  schild: ['sb4', 'schild', {}, 'data'], von_bertalanffy: ['sb4', 'vonBertalanffy', {}, 'data'], curve_residual_tests: ['sb4', 'curveResidualTests', {}, 'data'],
  // statistics batch 5 (8 Dec 2026; no tester id), as batch 1. ./hsumcb.mjs (5.21): [{ name, values }]; options best, level.
  // ./lifetable.mjs (12.8): { time, event, breaks } or { breaks, entering, events, withdrawn }. ./transforms.mjs (1.6): { columns }
  // (linearise: { x, y }); options of, zero, hundred, baseline, fn, plot, ymax. ./table1.mjs (1.22): { group, variables }; option
  // categorical. ./datachecks.mjs (1.15): { values } or { columns }; option decimals.
  hsu_mcb: ['sb5', 'hsuMcb', {}, 'groups'], life_table: ['sb5', 'lifeTable', {}, 'data'], row_column_summaries: ['sb5', 'summaries', {}, 'data'],
  // statistics batch 8 (8 Dec 2026; lab and plate rows; no tester id), as batch 1. ./multit.mjs (5.9, 5.16, 3.29): { rows } with
  // options test, adjust, family, alpha; { groups, pairs } with options alpha, test, level; { table }.
  multiple_t_tests: ['sb8', 'multipleT', {}, 'data'], compact_letters: ['sb8', 'compactLetters', {}, 'data'], tukey_nonadditivity: ['sb8', 'tukeyNonadditivity', {}, 'data'],
  // ./plate8.mjs (11.1, 11.3): { wells } with option summary; { x, y, unknowns } with options model, level, lloq, uloq,
  // responseError; { wells } with options maxIterations, tolerance, scale.
  plate_normalise: ['sb8', 'plateNormalise', {}, 'data'], standard_curve_interpolation: ['sb8', 'standardCurve', {}, 'data'], b_score: ['sb8', 'bScore', {}, 'data'],
  // ./curvecalc.mjs (10.13): { x, y } or { x, replicates } or { x, y, sem } or { x, y, sd, n } with options baseline, minHeight,
  // level; { x, y } with option neighbours; { x, y } with option order.
  curve_area: ['sb8', 'curveArea', {}, 'data'], curve_smooth: ['sb8', 'curveSmooth', {}, 'data'], curve_derivative: ['sb8', 'curveDerivative', {}, 'data'],
  // ./synergy.mjs (10.19): { rows: [{ doseA, doseB, response }] } or the list; option responseIs.
  drug_synergy: ['sb8', 'drugSynergy', {}, 'data'],
  // statistics batch 11 (8 Dec 2026; regression and causal models; no tester id), as batch 1. Each file states its input,
  // options and refusals. ./condlogit.mjs (8.10): { outcome, strata, x }; options method, level.
  // ./zeroinfl.mjs (8.15): { y, x, xZero }; options model, level (zero_inflated), level (hurdle_poisson).
  // ./penalised.mjs (8.17): { y, x }; options alpha, lambda, nLambda, lambdaMinRatio, folds, foldIds, seed. ./pcr.mjs (8.19):
  // { y, x }; options components, folds, foldIds, seed, maxComponents.
  penalised_regression: ['sb11', 'penalised', {}, 'data'], pc_regression: ['sb11', 'pcr', {}, 'data'],
  // ./causal.mjs (9.7, 9.6): { y, endogenous, instruments, exogenous }, option level; { x, y }, options cutoff, bandwidth, level.
  // ./predperf.mjs (13.15): { outcome, risk }; options level, groups.
  iv_2sls: ['sb11', 'iv2sls', {}, 'data'], regression_discontinuity: ['sb11', 'regressionDiscontinuity', {}, 'data'],
  prediction_performance: ['sb11', 'predictionPerformance', {}, 'data'],
  conditional_logistic: ['sb11', 'condLogit', {}, 'data'], zero_inflated: ['sb11', 'zeroInflated', {}, 'data'], hurdle_poisson: ['sb11', 'hurdle', {}, 'data'],
  // statistics batch 7 (8 Dec 2026; ecology; no tester id), as batch 1. Each file states its input, options and refusals.
  // ./richness.mjs (18.3): { counts, sites } or { incidence }; options level, rareThreshold.
  // ./betadiv.mjs (18.4): { matrix, sites, species }. ./community.mjs (18.6): { matrix | distances, groups, sites, species };
  // options seed (required), permutations, permutationMatrix; anosim option distance. ./modelii.mjs (18.16): { x, y }; options
  // method, slope, elevation, level, log. ./compositional.mjs (18.20): { matrix, sites, species }; options zeros, delta.
  richness_estimators: ['sb7', 'richness', {}, 'data'], beta_diversity: ['sb7', 'betaDiversity', {}, 'data'],
  anosim: ['sb7', 'anosim', {}, 'data'], simper: ['sb7', 'simper', {}, 'data'], indicator_species: ['sb7', 'indicatorSpecies', {}, 'data'],
  model_ii_regression: ['sb7', 'modelII', {}, 'data'], clr_transform: ['sb7', 'clr', {}, 'data'], aitchison_distance: ['sb7', 'aitchison', {}, 'data'],
  // statistics batch 9 (8 Dec 2026; population ecology; no tester id), as batch 1. Each file states its input, options and refusals.
  // ./matrixpop.mjs (18.11): { matrix | individuals, stages }; options seed, B, level.
  matrix_population: ['sb9', 'matrixPopulation', {}, 'data'],
  // ./markrecap.mjs (18.8): cormack_jolly_seber { histories, frequencies }, options model, level; lincoln_petersen { n1, n2, m2 }, option level.
  cormack_jolly_seber: ['sb9', 'cjs', {}, 'data'], lincoln_petersen: ['sb9', 'lincolnPetersen', {}, 'data'],
  // ./closedcap.mjs (18.24): closed_capture { histories, frequencies }, options models, level; selection_gradients { fitness, traits, names }, options quadratic, standardise.
  closed_capture: ['sb9', 'closedCapture', {}, 'data'], selection_gradients: ['sb9', 'selectionGradients', {}, 'data'],
  // ./occupancy.mjs (18.10): { detections, siteCovariates, surveyCovariates }; options psi, p, level.
  occupancy: ['sb9', 'occupancy', {}, 'data'],
  // ./nmixture.mjs (18.18): { counts }; options K, level.
  n_mixture: ['sb9', 'nMixture', {}, 'data'],
  // ./distance.mjs (18.9): { distances, transect, transects, effort }; options design, key, w, level.
  distance_sampling: ['sb9', 'distanceSampling', {}, 'data'],
  // statistics batch 15 (8 Dec 2026; design of experiments; no tester id), as batch 1. Each file states its input, options and
  // refusals. ./mixture.mjs (3.14): mixture_design { q, design, degree, centroid, lower, names }; mixture_fit { x, y }, options
  // model, level; robust_parameter_design { factors, y }, options snr, level.
  mixture_design: ['sb15', 'mixtureDesign', {}, 'data'], mixture_fit: ['sb15', 'mixtureFit', {}, 'data'],
  robust_parameter_design: ['sb15', 'robustParameterDesign', {}, 'data'],
  // ./doptimal.mjs (3.21): d_optimal_design { factors | candidates, runs, model | terms, starts, seed }.
  d_optimal_design: ['sb15', 'dOptimal', {}, 'data'],
  // ./dsd.mjs (3.25): definitive_screening_design { m, fakeFactors, names }; definitive_screening_fit { factors, y }, options terms, level.
  definitive_screening_design: ['sb15', 'dsd', {}, 'data'], definitive_screening_fit: ['sb15', 'dsdFit', {}, 'data'],
  // ./alpha.mjs (3.15): alpha_design { v, k, r, seed, randomise, searches }; augmented_design { checks, entries, blocks, seed };
  // incomplete_block_analysis { y, treatment, block, replicate }, options blocks, level; augmented_analysis { y, treatment, block },
  // options checks, level.
  alpha_design: ['sb15', 'alphaDesign', {}, 'data'], augmented_design: ['sb15', 'augmentedDesign', {}, 'data'],
  incomplete_block_analysis: ['sb15', 'incompleteBlockAnalysis', {}, 'data'], augmented_analysis: ['sb15', 'augmentedAnalysis', {}, 'data'],
  // ./prep.mjs (3.24): p_rep_design { entries, fraction, replicated, checks, blocks, seed }.
  p_rep_design: ['sb15', 'pRep', {}, 'data'],
  fraction_of_total: ['sb5', 'fractionOfTotal', {}, 'data'], normalise_columns: ['sb5', 'normalise', {}, 'data'], remove_baseline: ['sb5', 'removeBaseline', {}, 'data'],
  transform_columns: ['sb5', 'transform', {}, 'data'], linearise: ['sb5', 'linearise', {}, 'data'], table_1: ['sb5', 'table1', {}, 'data'], data_checks: ['sb5', 'dataChecks', {}, 'data'],
  // statistics batch 6 (8 Dec 2026; no tester id), as batch 1. ./loglinear.mjs (8.26): { table, names } or { factors, counts };
  // options model, compare. ./smooth.mjs (8.22): { x, y }; lowess options frac, it; natural_spline options df, knots.
  // ./mediation.mjs (8.23): { x, m, y, covariates }; options seed, B, level. ./quantreg.mjs (8.16): { y, x }; options tau, level.
  // ./betareg.mjs (8.14): { y, x }; option level.
  log_linear: ['sb6', 'logLinear', {}, 'data'], lowess: ['sb6', 'lowess', {}, 'data'], natural_spline: ['sb6', 'naturalSpline', {}, 'data'],
  mediation: ['sb6', 'mediation', {}, 'data'], quantile_regression: ['sb6', 'quantReg', {}, 'data'], beta_regression: ['sb6', 'betaReg', {}, 'data'],
  // statistics batch 12 (8 Dec 2026; describing data and lab calibration; no tester id), as batch 1. Each file states its input,
  // options and refusals. ./distfit.mjs (1.20): { values } or a list; options families, points.
  distribution_fit: ['sb12', 'distributionFit', {}, 'data'],
  // ./stemleaf.mjs (1.23): { values } or a list; stem_and_leaf option lineWidth. ./spreadlevel.mjs (1.25): { groups } or the
  // list; options spread, quartiles.
  stem_and_leaf: ['sb12', 'stemAndLeaf', {}, 'data'], symmetry_plot: ['sb12', 'symmetryPlot', {}, 'data'],
  spread_versus_level: ['sb12', 'spreadVersusLevel', {}, 'groups'],
  // ./multresponse.mjs (1.17): { items } or { columns }, and group; options counted, emptyCases. ./valuerules.mjs (1.14):
  // { columns, rules }; options missing, listMax.
  multiple_response: ['sb12', 'multipleResponse', {}, 'data'], impossible_values: ['sb12', 'impossibleValues', {}, 'data'],
  // ./cfu.mjs (11.5): { plates } or the list, options range, volume, level; { x, y, unknowns }, options level, scale.
  cfu_count: ['sb12', 'cfuCount', {}, 'data'], od_calibration: ['sb12', 'odCalibration', {}, 'data'],
  // ./bmd.mjs (10.15): { groups: [{ dose, n, affected }] } (quantal), { groups: [{ dose, mean, sd, n }] } or { dose, response }
  // (continuous); options bmr, level.
  benchmark_dose: ['sb12', 'benchmarkDose', {}, 'data'],
  // statistics batch 14 (8 Dec 2026; designed experiments, surveys and smoothing; no tester id), as batch 1. Each file states
  // its input, options and refusals. ./gxestability.mjs (3.26): { genotype, environment, y }.
  stability_statistics: ['sb14', 'stabilityStatistics', {}, 'data'],
  // ./dispersion.mjs (3.27): { design, names, y }; options location, dispersion.
  dispersion_effects: ['sb14', 'dispersionEffects', {}, 'data'],
  // ./williams.mjs (5.15): { groups: [{ name, values }] } or the list, control first; options direction, level, B, seed.
  williams_trend: ['sb14', 'williamsTrend', {}, 'groups'], shirley_williams: ['sb14', 'shirleyWilliams', {}, 'groups'],
  // ./survey.mjs (9.9): { y, weights, strata, clusters, fpc }; options estimate, lonely, level.
  survey_estimate: ['sb14', 'surveyEstimate', {}, 'data'],
  // ./synthcontrol.mjs (9.5): { units, outcomes, treated, prePeriods, periods }; option placebo.
  synthetic_control: ['sb14', 'syntheticControl', {}, 'data'],
  // ./gam.mjs (8.21): { y, x, linear: [{ name, values }] }; options k, method, level.
  gam: ['sb14', 'gam', {}, 'data'],
  // statistics batch 16 (9 Dec 2026; finishing catalogue group 1; no tester id), as batch 1. Each file states its input,
  // options and refusals. ./rout.mjs (1.13): { values } or a list; option q.
  rout: ['sb16', 'rout', {}, 'data'],
  // ./histgauss.mjs (1.20): { centres, counts } or { values, edges }; no options.
  histogram_gauss: ['sb16', 'histogramGauss', {}, 'data'],
  // ./bartlettbox.mjs (1.24): { groups } or the list of groups; no options.
  bartlett_box: ['sb16', 'bartlettBox', {}, 'groups'],
  // ./assumptions.mjs (1.11): { normality: [{ name, result }], spread }; option alpha.
  assumption_report: ['sb16', 'assumptionReport', {}, 'data'],
  // ./valuerules.mjs (1.14, batch 16): impossible_values takes option outcome (columns hidden, never read); seal_value_rules:
  // { rules, outcome } -> a Promise of the canonical JSON and its SHA-256, recorded with the plan before the data are seen.
  seal_value_rules: ['sb16', 'sealValueRules', {}, 'data'],
  // statistics batch 17 (9 Dec 2026; genotype x environment; no tester id), as batch 1. ./gxe.mjs states input, options and
  // refusals: { genotype, environment, y, replicate }. ammi (3.15c) option axes; gge_biplot (3.15c) options scaling, partition;
  // finlay_wilkinson (3.15c) options log, level; waasb (3.26) options weightResponse, higherIsBetter, axes; fa_model (3.22) option factors.
  ammi: ['sb17', 'ammi', {}, 'data'], gge_biplot: ['sb17', 'ggeBiplot', {}, 'data'], finlay_wilkinson: ['sb17', 'finlayWilkinson', {}, 'data'],
  waasb: ['sb17', 'waasb', {}, 'data'], fa_model: ['sb17', 'faModel', {}, 'data'],
  // statistics batch 18 (9 Dec 2026; experimental designs; no tester id), as batch 1. Each file states input, options and
  // refusals. ./mixturex.mjs (3.14): extreme_vertices_design { lower, upper, names, faceCentroids, overallCentroid };
  // mixture_process_design { mixture, process }; mixture_process_fit { x, z, y }, options mixtureModel, processModel, level;
  // mixture_response_trace { x, y }, options model, direction, reference, points; dynamic_taguchi { factors, signal, y },
  // option model. ./optdesign.mjs (3.21): optimal_design { criterion, factors | candidates, runs, model | terms, starts, seed }.
  // ./conjoint.mjs (3.29): conjoint { ratings, attributes, respondent }, option level. definitive_screening_design (3.25)
  // takes method, seed and starts (./dsd.mjs).
  extreme_vertices_design: ['sb18', 'extremeVertices', {}, 'data'], mixture_process_design: ['sb18', 'mixtureProcessDesign', {}, 'data'],
  mixture_process_fit: ['sb18', 'mixtureProcessFit', {}, 'data'], mixture_response_trace: ['sb18', 'mixtureTrace', {}, 'data'],
  dynamic_taguchi: ['sb18', 'dynamicTaguchi', {}, 'data'], optimal_design: ['sb18', 'optimalDesign', {}, 'data'], conjoint: ['sb18', 'conjoint', {}, 'data'],
  // statistics batch 19 (9 Dec 2026; multiplicity and carry-over; no tester id), as batch 1. Each file states input, options and
  // refusals. ./washout.mjs (4.4): washout_check groups (two, aligned by unit), options first, log, level. ./graphical.mjs (5.11,
  // 5.17): co_primary { p } and/or { effect, correlation, n | power }, option alpha; graphical_procedure { p, weights, transitions },
  // option alpha; gatekeeping { families }, options alpha, kind, gamma. ./anom.mjs (5.19): anom groups [{ name, values }],
  // anom_proportions groups [{ name, n, events }], option alpha.
  washout_check: ['sb19', 'washout', {}, 'groups'], co_primary: ['sb19', 'coPrimary', {}, 'data'],
  graphical_procedure: ['sb19', 'graphical', {}, 'data'], gatekeeping: ['sb19', 'gatekeeping', {}, 'data'],
  anom: ['sb19', 'anom', {}, 'groups'], anom_proportions: ['sb19', 'anomProportions', {}, 'groups'],
  // statistics batch 20 (9 Dec 2026; mixed models for counts and binary data, design checks; no tester id), as batch 1. Each file
  // states input, options and refusals. ./glmm.mjs (7.13, 7.16): glmm { y, trials, offset, x, factors, groups, slope, nested },
  // options family, nAGQ, level, ddf ('between-within', job stats-g7-s2); maihda { y, strata }, options outcome, nAGQ, level. ./onfarm.mjs (7.20): on_farm_trial
  // { y, treatment, farm }, options control, better, level. ./designcheck.mjs (3.5, 7.17): one_way_factorial_check { groups,
  // columns }; unit_averaging_check { unit, group, within }, option plan.
  glmm: ['sb20', 'glmm', {}, 'data'], maihda: ['sb20', 'maihda', {}, 'data'], on_farm_trial: ['sb20', 'onFarm', {}, 'data'],
  one_way_factorial_check: ['sb20', 'oneWayFactorial', {}, 'data'], unit_averaging_check: ['sb20', 'unitAveraging', {}, 'data'],
  // statistics batch 21 (9 Dec 2026; no tester id), as batch 1. Each file states input, options and refusals. ./natresp.mjs (8.31):
  // natural_response { dose, n, responders }, options link, scale, natural, p, level, heterogeneity. ./ordscale.mjs (8.33):
  // ordinal_scale { y, x, factors, scale }, options link, levels, level. ./dcor.mjs (8.35): distance_correlation { x, y }, options
  // permutations, seed. ./gme.mjs (8.35): gme_regression { y, x }, options support, points, errorSigma, level. ./interact.mjs (9.13):
  // interaction_interval { y, x, group | moderator, covariates }, options outcome, level, at, reference, groupReference.
  // ./mediation.mjs (8.23): mediation_parallel { x, m, y, covariates }, moderated_mediation { x, w, m, y, covariates }; options seed,
  // B, level (and at).
  natural_response: ['sb21', 'naturalResponse', {}, 'data'], ordinal_scale: ['sb21', 'ordinalScale', {}, 'data'],
  distance_correlation: ['sb21', 'dcor', {}, 'data'], gme_regression: ['sb21', 'gme', {}, 'data'],
  interaction_interval: ['sb21', 'interaction', {}, 'data'], mediation_parallel: ['sb21', 'parallel', {}, 'data'],
  moderated_mediation: ['sb21', 'moderated', {}, 'data'],
  // statistics batch 22 (9 Dec 2026; no tester id), as batch 1. Each file states input, options and refusals. ./causal.mjs (9.15):
  // iv_gmm { y, endogenous, instruments, exogenous }, option level. ./dagadjust.mjs (9.17): adjustment_sets { arrows, exposure,
  // outcome, latent, adjust }, no options. ./userfit.mjs (10.9): user_equation_fit { equation, x, y }, options starts, level.
  // ./curvelik.mjs (10.24, 10.11): curve_poisson { form, x, y, exposure }, option level; curve_robust { form, x, y }, options q, level.
  iv_gmm: ['sb22', 'ivGmm', {}, 'data'], adjustment_sets: ['sb22', 'adjustmentSets', {}, 'data'], user_equation_fit: ['sb22', 'userEquationFit', {}, 'data'],
  curve_poisson: ['sb22', 'curvePoisson', {}, 'data'], curve_robust: ['sb22', 'curveRobust', {}, 'data'],
  // statistics batch 23 (9 Dec 2026; no tester id), as batch 1. Each file states input, options and refusals. ./survey.mjs (9.9):
  // survey_regression { y, x, weights, strata, clusters, fpc, replicates, replicateStrata }, options model, lonely, level,
  // replicateType, rho, df. ./diagaccuracy.mjs (13.12): diagnostic_accuracy { tp, fp, fn, tn }, options interval, level,
  // prevalence; inconclusive_range { score, outcome }, options positive, direction, validity. ./predperf.mjs (13.15):
  // prediction_validation { outcome, predictors }, options B, seed.
  survey_regression: ['sb23', 'surveyRegression', {}, 'data'], diagnostic_accuracy: ['sb23', 'diagnosticAccuracy', {}, 'data'],
  inconclusive_range: ['sb23', 'inconclusiveRange', {}, 'data'], prediction_validation: ['sb23', 'predictionValidation', {}, 'data'],
  // statistics batch 24 (9 Dec 2026; no tester id), as batch 1. Each file states input, options and refusals. ./dosecurves.mjs
  // (10.7): dose_biphasic { x, y }, dose_bell { x, y }, option level; operational_model { curves: [{ name, x, y }] }, options em, level.
  dose_biphasic: ['sb24', 'doseBiphasic', {}, 'data'], dose_bell: ['sb24', 'doseBell', {}, 'data'], operational_model: ['sb24', 'operationalModel', {}, 'data'],
  // statistics batch 24b (9 Dec 2026; no tester id), as batch 1. ./amce.mjs (9.14): conjoint_amce { outcome, attributes,
  // respondent }, options level, baselines, restricted. ./mediation.mjs (8.23): mediation_serial { x, m, y, covariates },
  // moderated_mediation_second { x, w, m, y, covariates }; options seed, B, level (and at for the second).
  conjoint_amce: ['sb24b', 'conjointAmce', {}, 'data'], mediation_serial: ['sb24b', 'serial', {}, 'data'],
  moderated_mediation_second: ['sb24b', 'secondStage', {}, 'data'],
  // job stats-g3-s5 (10 Dec 2026): ./trendcontrasts.mjs (3.18): trend_contrasts { groups } or the list; options scores, maxDegree, level.
  // The front door of lm/emm.mjs contrast 'poly' on the one-way model; the numbers are emm.mjs's own (lm/test/emm.test.mjs).
  trend_contrasts: ['g3s5', 'trendContrasts', {}, 'groups'],
  // job g8-e1 (14 Dec 2026): ./g8e1.mjs, the G8-S1 doors (rows 8.2, 8.3, 8.5, 8.7, 8.9, 8.12), no tester id. lm_robust and lm_weighted { y, x: { name: list } }
  // (lm_robust with optional cluster, lm_weighted with weights), options type, level; vif { x }; events_per_predictor { outcome, x }; firth_logistic { y, x }, option level;
  // multinomial_logistic { y, x }, options reference, level; glm_family { y, x, trials? }, options family (binomial, quasibinomial, gamma, inversegaussian), link, level.
  lm_robust: ['g8e1', 'lmRobust', {}, 'data'], lm_weighted: ['g8e1', 'lmWeighted', {}, 'data'], vif: ['g8e1', 'vif', {}, 'data'],
  events_per_predictor: ['g8e1', 'eventsPerPredictor', {}, 'data'], firth_logistic: ['g8e1', 'firthLogistic', {}, 'data'],
  multinomial_logistic: ['g8e1', 'multinomialLogistic', {}, 'data'], glm_family: ['g8e1', 'glmFamily', {}, 'data'],
  // statistics batch 10 (8 Dec 2026; population genetics and comparative methods; no tester id), as batch 1. Each file states
  // its input, options and refusals. ./ibd.mjs (19.7): { genotypes, population, populations, distances | coordinates }; options
  // dimension, B, level, seed (required), mantel, permutations, ploidy.
  // ./grm.mjs (19.12): { genotypes, individuals } and { genotypes, phenotype, individuals }; options frequencies, h2.
  isolation_by_distance: ['sb10', 'isolationByDistance', {}, 'data'],
  genomic_relationship: ['sb10', 'genomicRelationship', {}, 'data'], gblup: ['sb10', 'gblup', {}, 'data'],
  // ./popstructure.mjs (19.11): { genotypes, individuals }; options components, frequency.
  genotype_pca: ['sb10', 'genotypePca', {}, 'data'],
  // ./ne.mjs (19.6): { sample0, sampleT, generations, census } (options plan, level); { genotypes } (options pcrit, level).
  ne_temporal: ['sb10', 'neTemporal', {}, 'data'], ne_ld: ['sb10', 'neLd', {}, 'data'],
  // ./phylo.mjs (18.12): { tree (Newick), species, y } (options seed, permutations); { tree, species, y, x, xNames } (options lambda, level).
  phylogenetic_signal: ['sb10', 'phylogeneticSignal', {}, 'data'], pgls: ['sb10', 'pgls', {}, 'data'],
  // statistics batch 13 (8 Dec 2026; ecology and population genetics; no tester id), as batch 1. Each file states its input,
  // options and refusals. ./gwas.mjs (19.9): { genotypes, phenotype, covariates, chromosome, markers, individuals }; options loco, threshold, kinship.
  gwas_mixed_model: ['sb13', 'gwas', {}, 'data'],
  // ./qtl.mjs (19.10): { genotypes, phenotype, chromosome, positions, markers, cross }; options step, permutations, seed, alpha.
  qtl_mapping: ['sb13', 'qtlScan', {}, 'data'],
  // ./isotopemix.mjs (18.13): { isotopes, sources: [{ name, values, group, concentrations, tef }], mixtures, tef }; no options.
  isotope_mixing: ['sb13', 'isotopeMixing', {}, 'data'],
  // ./homerange.mjs (18.19): { x, y } (options method, percent, bandwidth, cells); { used, available, names, usedAnimal,
  // availableAnimal } (options availableWeight, B, seed, level).
  home_range: ['sb13', 'homeRange', {}, 'data'], resource_selection: ['sb13', 'resourceSelection', {}, 'data'],
  // ./modelii.mjs smaGroups (18.16): { x, y, group }; options log, alpha.
  sma_groups: ['sb13', 'smaGroups', {}, 'data'],
  // ./phylo.mjs independentContrasts (18.12): { tree, species, y, x }; option level.
  independent_contrasts: ['sb13', 'independentContrasts', {}, 'data'],
  // job stats-g4-s1 (10 Dec 2026), row 4.3: ./abe.mjs average_bioequivalence, a thin door over paired.mjs xover on natural logs: groups
  // (two, aligned by unit; group 1 the reference), options first, limits. Its 90% interval against 80 to 125% (FDA 2001, EMA 2010).
  average_bioequivalence: ['abe', 'averageBioequivalence', {}, 'groups'],
};
// Other spellings (the part files' ANALYSES lists use snake case): same function.
export const ALIASES = { paired_t: 'pairedt', welch_anova: 'welchanova', mann_whitney: 'mannwhitney', two_way: 'twoway', each_control: 'eachcontrol',
  dose_response: 'doseresponse', mainland_gart: 'mainlandgart', van_elteren: 'vanelteren', van_elteren3: 'vanelteren3', bland_altman: 'blandaltman', log_onesample: 'logonesample', log_welch: 'logwelch',
  log_pairedt: 'logpairedt', log_xover: 'logxover', log_twoway: 'logtwoway', log_welchanova: 'logwelchanova', deming_regression: 'deming', outlier: 'outliers', outlier_flags: 'outliers', roc_curve: 'roc', roc_auc: 'roc', weighted_deming: 'wdeming', brown_forsythe: 'brownforsythe', levene_median: 'brown_forsythe_spread', ks_two: 'kstwo', kolmogorov_smirnov: 'kstwo', log_brownforsythe: 'logbrownforsythe', three_way: 'threeway', log_threeway: 'logthreeway', repeated: 'rmanova', log_rmanova: 'logrmanova', cochran_q: 'cochranq', mcnemar_exact: 'mcnemar',
  dunnett_t3: 'dunnettt3', tamhane_t2: 'tamhanet2', lin_ccc: 'ccc', concordance: 'ccc', number_needed_to_treat: 'nnt',
  enzyme_inhibition: 'inhibition', logistic_growth: 'logisticgrowth', hosmer_lemeshow: 'hosmerlemeshow',
  poisson_rate: 'poissonrate', incidence_rate: 'poissonrate', poisson_count: 'poissonrate', rate_ratio: 'rateratio', summary_student: 'summarystudent', summary_welch: 'summarywelch',
  summary_onesample: 'summaryonesample', summary_anova: 'summaryanova', summary_welch_anova: 'summarywelchanova', auc_per_subject: 'auc', fleiss_kappa: 'fleiss',
  krippendorff_alpha: 'krippendorff', parallel_line: 'parallelline', slope_ratio: 'sloperatio',
  harmonic_mean: 'harmonicmean', weighted_mean: 'weightedmean', trimmed_mean: 'trimmedmean', winsorized: 'winsorised', winsorised_mean: 'winsorised', median_absolute_deviation: 'mad',
  skew_kurtosis: 'skewness', kurtosis: 'skewness', m_estimators: 'mestimators', huber: 'mestimators', linear_plateau: 'linearplateau', quadratic_plateau: 'quadraticplateau',
  below_detection_limit: 'nondetects', non_detects: 'nondetects',
  alpha_diversity: 'diversity', shannon: 'diversity', simpson: 'diversity', rarefied_richness: 'rarefaction', jaccard_distance: 'jaccard', gower_distance: 'gower', mahalanobis_distance: 'mahalanobis',
  k_means: 'kmeans', silhouette_width: 'silhouette', akaike_weights: 'akaikeweights', model_average: 'modelaverage', average_linear: 'averagelinear',
  width_mean: 'widthmean', width_proportion: 'widthproportion', width_difference: 'widthdifference',
  non_metric_mds: 'nmds', nmds_stress: 'nmdsstress', mardia_test: 'mardia', expected_heterozygosity: 'heterozygosity', f_st: 'fst', molecular_variance: 'amova',
  k_fold: 'crossvalidation', cross_validation: 'crossvalidation', calibration_curve: 'calibration', tolerance_interval: 'tolerance', tolerance_nonparametric: 'tolerancenonparametric',
  tolerance_factors: 'tolerancefactors', tolerance_sample_size: 'tolerancesamplesize', bf_anova: 'bfanova', bf_regression: 'bfregression', bf_correlation: 'bfcorrelation',
  bf_proportion: 'bfproportion', broad_sense_heritability: 'heritability', censored_regression: 'tobit',
  circular_mean: 'circularmean', rayleigh_test: 'rayleigh',
  logrank_trend: 'logrank-trend', weighted_logrank: 'weighted-logrank', weighted_calibration: 'calibration.weighted',
  detection_limits: 'calibration.limits', lod_loq: 'calibration.limits', linearity: 'calibration.linearity',
  standard_addition: 'calibration.standard_addition', morans_i: 'spatial.autocorrelation', spatial_weights: 'spatial.weights',
  qpcr_normalize: 'qpcr_normalise', runchart: 'run_chart', simulate: 'generate', simulate_groups: 'generate_groups',
  andersondarling: 'anderson_darling', influence_measures: 'influence', paired_proportions: 'paired_proportion_difference',
  watsonwilliams: 'watson_williams', bf_contingency: 'bayes_factor_contingency', cronbach: 'cronbach_alpha', omega: 'mcdonald_omega',
  splithalf: 'split_half', items: 'item_analysis', efa: 'factor_analysis', parallel: 'parallel_analysis', kmo: 'factor_adequacy',
  frequencies: 'frequency_table', kernel_density: 'density', esd: 'generalised_esd', rosner: 'generalised_esd', delong: 'auc_difference',
  parametric_survival: 'parametric-survival', b10_life: 'parametric-survival-quantile',
  likelihood_ratio_test: 'likelihood-ratio-test', lr_test: 'likelihood-ratio-test', sigma_from_p: 'significance',
  slopes_ladder: 'mixed-slopes-ladder', fallback_ladder: 'mixed-fallback-ladder', cluster_summary: 'cluster-summary',
  curve_form: 'curve-form', ic50: 'ic50-absolute', pic50: 'ic50-across-runs',
  rank_biserial: 'rankbiserial', cliff_delta: 'cliffdelta', rank_biserial_paired: 'rankbiserialpaired', brunner_munzel: 'brunnermunzel', 
  // job stats-g2-s2 (10 Dec 2026): the ids of three result screens (source/web/families/knownsd.js, nested.js, summary.js), each the door its family
  // calls; fromsummary's family picks summaryonesample, summarywelch or summarywelchanova by the number of groups, its alias names the two-group door
  zknown: 'z_one_sample', nestedt: 'holders', nestedanova: 'holders', fromsummary: 'summarywelch',
 curve_parameter_test: 'curve-parameter-test',
  ftest_variances: 'two_variances', ztest: 'z_one_sample', bh: 'benjamini_hochberg', bky: 'benjamini_krieger_yekutieli', storey: 'storey_q',
  semipartial_correlation: 'partial_correlation' };
// Tester ids with no function here: the reason (none at present; the test checks every tester id is in MAP or here).
export const NOT_BUILT = {};
export const META = Object.fromEntries(Object.entries(MAP).map(([id, [part, fn, opt, input]]) => [id, { part, fn, options: opt, input }]));

let pending = null;
// TA-E-9: the page never sees a throw. A throw from an engine or a part (data the engine refuses by throwing, a bug) becomes this
// refusal; `detail` keeps the error's name and message as data (escape before showing it).
const MAX_DETAIL = 200;
// a seed the front door passes on: a whole number from 0 to 2^32 - 1. Anything else is refused (bad_seed): ranks/core.mjs makeRng
// would run it silently as seed 1 (review a9a6b886d18250e77, finding 1).
const seedOk = s => Number.isInteger(s) && s >= 0 && s < 2 ** 32;
const describe = e => { try { return (String((e && e.name) || 'Error') + ': ' + String(e && e.message !== undefined ? e.message : e)).slice(0, MAX_DETAIL); } catch (_) { return 'Error: not_describable'; } };
export const internalError = (id, e) => ({ ok: false, analysis: id, reason: 'internal_error', detail: describe(e) });
const guard = (id, f) => (input, o) => {
  let r;
  try { r = f(input, o); } catch (e) { return internalError(id, e); }
  return r && typeof r.then === 'function' ? r.then(v => v, e => internalError(id, e)) : r;
};
// Crash sweep, trial tests (job crash-fix-1, 29 Nov 2026): three refusals made once, before any part runs, for the ids the trial can reach.
//  values_too_large: a number beyond 1e152 (its square passes 1e304, so a spread, an interval or an F comes back Infinity or NaN). 1e152, not 1e150:
//    engine-fix-3a holds pearson and ccc true up to 1e150 scales.
//  too_many_groups: more than TRIAL_MAX_GROUPS[id] groups or conditions (1,000: a memory limit only). The tests themselves run to that cap; the
//    table of all pairs is listed up to 10 groups and left out above (reason pairs_not_listed_above_10_groups, in basic, results, groups, paired).
//  too_many_rows: fourpl above TRIAL_MAX_ROWS rows (the fit costs about 0.6 ms a row, so 5,000 is a few seconds).
const TRIAL_MAX_GROUPS = { anova: 1000, welchanova: 1000, logwelchanova: 1000, kruskal: 1000, friedman: 1000, rmanova: 1000, logrmanova: 1000, cochranq: 1000 }, TRIAL_MAX_ROWS = 5000, TRIAL_BIG = 1e152;
const TRIAL_VALUES = new Set(['welch', 'student', 'logwelch', 'mannwhitney', 'pairedt', 'logpairedt', 'wilcoxon', 'welchanova', 'anova', 'logwelchanova', 'kruskal',
  'pearson', 'spearman', 'onesample', 'logonesample', 'wilcoxon1', 'rmanova', 'logrmanova', 'friedman', 'twoway', 'logtwoway', 'kaplanmeier', 'blandaltman', 'kappa', 'wkappa', 'fourpl', 'mixedanova']);
const tooBig = x => { const go = (o, d) => { if (typeof o === 'number') return Math.abs(o) > TRIAL_BIG; if (d > 6 || !o || typeof o !== 'object') return false;
  if (Array.isArray(o)) { for (let i = 0; i < o.length; i++) if (go(o[i], d + 1)) return true; return false; }
  for (const k of Object.keys(o)) if (go(o[k], d + 1)) return true; return false; }; return go(x, 0); };
const trialGuard = (id, f) => (input, o) => {
  if (id in TRIAL_MAX_GROUPS && Array.isArray(input) && input.length > TRIAL_MAX_GROUPS[id]) return { ok: false, analysis: id, reason: 'too_many_groups', limit: TRIAL_MAX_GROUPS[id] };
  if (id === 'fourpl' && input && typeof input === 'object') { const n = Math.max(0, ...Object.values(input).map(v => (Array.isArray(v) ? v.length : 0))); if (n > TRIAL_MAX_ROWS) return { ok: false, analysis: id, reason: 'too_many_rows', limit: TRIAL_MAX_ROWS }; }
  if (TRIAL_VALUES.has(id) && tooBig(input)) return { ok: false, analysis: id, reason: 'values_too_large', limit: TRIAL_BIG };
  return f(input, o);
};
// Batch 6 (25 Nov 2026). The eight files were built outside this folder's call form: several arguments, and a refusal either
// thrown with a plain message ('nmds: ...') or returned as { error: code }. Here each becomes (input, options) -> the usual
// { ok: true, analysis, ... } or { ok: false, analysis, reason, ... }. A thrown refusal has reason 'input_refused' and the
// message as `detail` (it can quote a cell of the data: escape before showing it); any other throw goes on to guard().
const B6_SAID = /^(nmds|mardia|ordination|popgen|crossval|multivariate|mat|resampling rng): /;
const b6 = (id, f) => (input, o) => {
  let r;
  try { r = f(input, o); } catch (e) {
    if (!(e instanceof Error) || !B6_SAID.test(e.message)) throw e;
    return { ok: false, analysis: id, reason: 'input_refused', detail: e.message.replace(B6_SAID, '').slice(0, MAX_DETAIL) };
  }
  if (typeof r.error === 'string') { const { error, ...rest } = r; return { ok: false, analysis: id, reason: error, ...rest }; }
  return { ok: true, analysis: id, ...r };
};
const b6rec = v => (v !== null && typeof v === 'object' && !Array.isArray(v) ? v : {});
// options with the named fields of the input added (a unit list may come with the data or in the options)
const b6with = (o, q, keys) => { const out = { ...o }; for (const k of keys) if (q[k] !== undefined) out[k] = q[k]; return out; };
const b6table = (input, key) => (Array.isArray(input) ? input : b6rec(input)[key]);
// The unit of each row of a curve (fix round of job stats-a, science review a3f671f54e35a5f6e, 29 Nov 2026): `holders` (or
// `holder`), one label per row (the well, the animal), with the data or in the options, read through units.mjs as the paired
// door reads it. Several rows of one unit are refused (units_repeated), or with options.duplicates 'average' the unit's
// responses are averaged; a unit holds one x (holder_spans_several_levels otherwise). Per-row fit weights cannot follow averaged
// rows (weights_with_averaged_units). -> { bad } (the refusal) or { x, y, units, warnings, stated }; x and y that are not two
// lists of one length go on untouched (the fit refuses them itself).
function curveUnits(id, q, opt, fitOptions) {
  const no = (reason, more = {}) => ({ bad: { ok: false, analysis: id, reason, ...more } });
  const o = b6rec(opt), H = holdersOf(o, q);
  if (H.reason) return no(H.reason);
  if (o.duplicates !== undefined && o.duplicates !== null && o.duplicates !== 'refuse' && o.duplicates !== 'average') return no('bad_duplicates');
  if (!B10_ISLIST(q.x) || !B10_ISLIST(q.y) || q.x.length !== q.y.length || !q.x.length) return { x: q.x, y: q.y, units: undefined, warnings: [], stated: false };
  if (H.holders !== undefined && (!B10_ISLIST(H.holders) || H.holders.length !== q.x.length)) return no('holders_length_differs');
  const U = unitRows(H.holders === undefined ? undefined : Array.from(H.holders), o.duplicates, [{ values: Array.from(q.x), how: 'same' }, { values: Array.from(q.y), how: 'mean' }]);
  if (U.reason) { const { reason, column, ...more } = U; return no(reason, { ...more, ...(column === undefined ? {} : { column: column === 0 ? 'x' : 'y' }) }); }
  if (U.units.averaged && b6rec(fitOptions).weights !== undefined) return no('weights_with_averaged_units');
  return { x: U.cols[0], y: U.cols[1], units: U.units, warnings: U.warnings, stated: H.holders !== undefined };
}
// the linear algebra and the two forms of the distributions module, read once for the batch 6 parts of one load()
const b6kit = new WeakMap();
function b6load(options) {
  if (!b6kit.has(options)) b6kit.set(options, (async () => {
    const [{ loadLinalg }, { loadDist }, { load: loadBoost }] = await Promise.all([import('../linalg/linalg.mjs'), import('../lm/boost-dist.mjs'), import('../distributions/module/tally_dist.mjs')]);
    const wasm = new URL('../linalg/pkg/tally_linalg.wasm', import.meta.url);
    const inNode = typeof process !== 'undefined' && !!(process.versions && process.versions.node);
    const wasmSource = options.linalgBytes || (inNode ? import('node:fs').then(fs => fs.readFileSync(wasm)) : wasm);
    const [la, dist, boost] = await Promise.all([loadLinalg(wasmSource), loadDist(options.distBytes), loadBoost(options.distBytes)]);
    return { la, dist, boost };
  })());
  return b6kit.get(options);
}
// part name -> loader. Every part waits for the same bytes, so unusable bytes fail all of them alike (TA-E-9).
const BATCH6 = {
  nmds: async o => { const [{ la }, m] = await Promise.all([b6load(o), import('../multivariate/nmds.mjs')]), N = m.createNmds({ la });
    return { nmds: b6('nmds', (input, opt) => N.nmds(b6table(input, 'distances'), opt)),
      nmdsStress: b6('nmdsstress', (input, opt) => { const q = b6rec(input); return N.nmdsStress(q.distances, q.points, opt); }) }; },
  ordination: async o => { const [{ la, dist }, m] = await Promise.all([b6load(o), import('../multivariate/ordination.mjs')]), O = m.createOrdination({ la, dist });
    return { boxM: b6('box_m', input => { const q = b6rec(input); return O.boxM(q.matrix, q.groups); }) }; },
  mardia: async o => { const [{ la, dist }, m] = await Promise.all([b6load(o), import('../multivariate/mardia.mjs')]), M = m.createMardia({ la, dist });
    return { mardia: b6('mardia', (input, opt) => M.mardia(b6table(input, 'matrix'), b6with(opt, b6rec(input), ['unit']))) }; },
  popgen: async o => { const [, m] = await Promise.all([b6load(o), import('./popgen.mjs')]);
    return { heterozygosity: b6('heterozygosity', (input, opt) => { const q = b6rec(input); return m.heterozygosity(q.genotypes, q.population, b6with(opt, q, ['individual', 'loci'])); }),
      fst: b6('fst', (input, opt) => { const q = b6rec(input); return m.fst(q.genotypes, q.population, b6with(opt, q, ['individual', 'loci'])); }),
      amova: b6('amova', (input, opt) => { const q = b6rec(input), byDistance = q.distances !== undefined;
        return m.amova(byDistance ? q.distances : q.haplotypes, q.population, { ...b6with(opt, q, ['group', 'individual']), ...(byDistance ? { input: 'distances' } : {}) }); }) }; },
  crossval: async o => { const [{ la }, m] = await Promise.all([b6load(o), import('./crossval.mjs')]), C = m.createCrossval({ la });
    return { kfold: b6('crossvalidation', (input, opt) => { const q = b6rec(input); return C.kfold(q.y, q.x, q.fold, b6with(opt, q, ['unit'])); }),
      calibration: b6('calibration', (input, opt) => { const q = b6rec(input); return m.calibrationCurve(q.probability, q.y, opt); }) }; },
  tolerance: async o => { const [{ boost }, m] = await Promise.all([b6load(o), import('../qc/tolerance.mjs')]), T = m.createTolerance({ dist: boost });
    const plan = (input, opt, k) => (b6rec(input)[k] !== undefined ? b6rec(input)[k] : opt[k] !== undefined ? opt[k] : 0.95);
    return { normal: b6('tolerance', (input, opt) => T.normal(b6table(input, 'values'), b6with(opt, b6rec(input), ['unit', 'coverage', 'confidence']))),
      nonparametric: b6('tolerancenonparametric', (input, opt) => T.nonparametric(b6table(input, 'values'), b6with(opt, b6rec(input), ['unit', 'coverage', 'confidence']))),
      factors: b6('tolerancefactors', (input, opt) => T.factors(b6rec(input).n, plan(input, opt, 'coverage'), plan(input, opt, 'confidence'))),
      smallestN: b6('tolerancesamplesize', (input, opt) => T.smallestN(plan(input, opt, 'coverage'), plan(input, opt, 'confidence'))) }; },
  bayesfactors: async o => { const [, m] = await Promise.all([b6load(o), import('../resampling/bayesfactors.mjs')]);
    // groups as [{ name, values, units }] (this folder's form), as lists, or as an object of named lists
    const listed = g => Array.isArray(g) && g.length > 0 && g.every(e => e !== null && typeof e === 'object' && !Array.isArray(e));
    // Always called with plain lists, which the file names by position ('1', '2', ...; an empty group is dropped and keeps
    // its number); the names given then replace those, by position. So a name that is a whole number (a dose), repeated,
    // empty or '__proto__' comes back as given (review of the registration, row 2). No name: the position stays.
    const given = n => typeof n === 'string' || (typeof n === 'number' && Number.isFinite(n));
    const fromList = (g, opt) => {
      const r = m.anova(g.map(e => e.values), g.some(e => e.units !== undefined) ? { ...opt, units: g.map(e => e.units) } : opt);
      if (!Array.isArray(r.groupNames)) return r;
      return { ...r, groupNames: r.groupNames.map(at => { const e = g[Number(at) - 1]; return e && given(e.name) ? e.name : at; }) };
    };
    return { anova: b6('bfanova', (input, opt) => (listed(input) ? fromList(input, opt) : m.anova(input, opt))),
      regression: b6('bfregression', (input, opt) => { const q = b6rec(input); return m.regression(q.y, q.x, b6with(opt, q, ['unit'])); }),
      correlation: b6('bfcorrelation', (input, opt) => { const q = b6rec(input); return m.correlation(q.x, q.y, b6with(opt, q, ['unit'])); }),
      proportion: b6('bfproportion', (input, opt) => { const q = b6rec(input); return m.proportion(q.successes, q.trials, opt); }) }; },
  heritability: async o => { const [{ la, dist }, m] = await Promise.all([b6load(o), import('../mixed/heritability.mjs')]), H = m.createHeritability({ la, dist });
    return { heritability: b6('heritability', (input, opt) => H.heritability(input, opt)) }; },
  tobit: async o => { const [{ dist }, m] = await Promise.all([b6load(o), import('../survival/tobit.mjs')]), T = m.createTobit({ dist });
    return { tobit: b6('tobit', (input, opt) => { const q = b6rec(input); return T.tobit(q.y, q.x, b6with(opt, q, ['unit'])); }) }; },
};
// The small circadian core (25 Nov 2026). The two rhythm files take several arguments and refuse by throwing an Error with
// `refusal` true and a `code` (../rhythm/input.mjs). Here each becomes (input, options) -> { ok: true, analysis, ... } with the
// file's result unchanged (a Rayleigh p that is null with `pBelow` a bound stays so), or { ok: false, analysis, reason: the
// file's code, detail: its message } (the message can quote a cell of the data: escape before showing it). Any other throw
// goes on to guard(). A field given with the data (unit, period, alpha, weights) wins over the same option.
const RHYTHM_SAID = /^rhythm: /;
// `whole`: every number of the result is made from the others (circular.mjs: R, the mean, z, p and pBelow all come from C and
// S), so one number that is NaN or infinite refuses the whole result (review of the registration, row 3: nulling C and S
// left R 0 and the bound "p is below 0.001" for times spread evenly round the cycle).
const rhythm = (id, f, whole = false) => (input, o) => {
  let r;
  try { r = f(input, o); } catch (e) {
    if (!(e instanceof Error) || e.refusal !== true || typeof e.code !== 'string') throw e;
    return { ok: false, analysis: id, reason: e.code, detail: String(e.message).replace(RHYTHM_SAID, '').slice(0, MAX_DETAIL) };
  }
  if (whole) {
    const names = [];
    const look = (v, k) => {
      if (typeof v === 'number') { if (!Number.isFinite(v)) names.push(k); }
      else if (v !== null && typeof v === 'object') for (const n of Object.keys(v)) look(v[n], Array.isArray(v) ? k : n);
    };
    look(r, 'result');
    if (names.length) return { ok: false, analysis: id, reason: 'value_outside_the_number_range', detail: ('not a number the computer can hold: ' + [...new Set(names)].join(', ')).slice(0, MAX_DETAIL) };
  }
  return { ok: true, analysis: id, ...rhythmFinite(r) };
};
// Cosinor only (its limits are leaves: nothing is made from them). A number the file could not hold (found 25 Nov 2026: the mesor's limits of values near 1e308 come back as -Infinity and
// Infinity) is null here with the warning 'value_outside_the_number_range_not_given', as the file itself does for rss and
// mss: the page never gets Infinity or NaN. Every finite number, every null and `pBelow` are left exactly as they are.
function rhythmFinite(r) {
  let found = false;
  const walk = v => {
    if (typeof v === 'number') { if (Number.isFinite(v)) return v; found = true; return null; }
    if (v === null || typeof v !== 'object' || Array.isArray(v)) return v;
    const out = {}; for (const k of Object.keys(v)) out[k] = walk(v[k]); return out;
  };
  const out = walk(r);
  return found ? { ...out, warnings: [...(Array.isArray(r.warnings) ? r.warnings : []), 'value_outside_the_number_range_not_given'] } : r;
}
const RHYTHM = {
  cosinor: async o => { const [{ la, dist }, m] = await Promise.all([b6load(o), import('../rhythm/cosinor.mjs')]), cosinor = m.createCosinor({ la, dist });
    return { cosinor: rhythm('cosinor', (input, opt) => { const q = b6rec(input); return cosinor(q.times, q.values, b6with(opt, q, ['unit', 'period', 'alpha'])); }) }; },
  // needs no bytes, and waits for them all the same (see BATCH6)
  circular: async o => { const [, m] = await Promise.all([b6load(o), import('../rhythm/circular.mjs')]);
    // weights go to the Rayleigh test too, so that the file refuses them (it never drops them without a word)
    return { circularMean: rhythm('circularmean', (input, opt) => m.circularMean(b6table(input, 'times'), b6with(opt, b6rec(input), ['unit', 'period', 'weights'])), true),
      rayleigh: rhythm('rayleigh', (input, opt) => m.rayleigh(b6table(input, 'times'), b6with(opt, b6rec(input), ['unit', 'period', 'weights'])), true) }; },
};
// Register 5 (25 Nov 2026). The five files already return { ok: true, analysis, ... } or { ok: false, analysis, reason } with
// `analysis` the id, never throw on bad data and never give NaN or Infinity; here each is only given the (input, options) form
// (a field given with the data wins over the same option). Any throw goes on to guard(). Every part waits for the same bytes.
const REGISTER5 = {
  logranktrend: async o => { const [{ dist }, m] = await Promise.all([b6load(o), import('../survival/logrank-trend.mjs')]), T = m.createLogrankTrend({ dist });
    return { trend: (input, opt) => T.trend(input, opt) }; },
  weightedlogrank: async o => { const [{ dist }, m] = await Promise.all([b6load(o), import('../survival/weighted-logrank.mjs')]), W = m.createWeightedLogrank({ dist });
    return { test: (input, opt) => W.test(input, opt) }; },
  calweighted: async o => { const [{ boost }, m] = await Promise.all([b6load(o), import('../calibration/weighted.mjs')]), C = m.createCalibration({ dist: boost });
    return { calibrate: (input, opt) => { const q = b6rec(input), w = b6with(opt, q, ['unit']);
      return q.unknowns !== undefined ? C.inverse(q.x, q.y, q.unknowns, w) : C.fit(q.x, q.y, w); } }; },
  callimits: async o => { const [{ boost }, m] = await Promise.all([b6load(o), import('../calibration/lod.mjs')]), L = m.createLimits({ dist: boost });
    return { limits: (input, opt) => { const q = b6rec(input), byResults = q.results !== undefined;
      if (byResults && (q.x !== undefined || q.y !== undefined)) return { ok: false, analysis: 'calibration.limits', reason: 'give_x_and_y_or_results_not_both' };
      return byResults ? L.eurachem(q.results, b6with(opt, q, ['unit'])) : L.ich(q.x, q.y, b6with(opt, q, ['blank', 'intercepts', 'unit', 'blankUnit'])); } }; },
  callinearity: async o => { const [{ boost }, m] = await Promise.all([b6load(o), import('../calibration/linearity.mjs')]), L = m.createLinearity({ dist: boost });
    return { check: (input, opt) => { const q = b6rec(input); return L.check(q.x, q.y, b6with(opt, q, ['unit'])); } }; },
};
// Register, next five (25 Nov 2026). As REGISTER5: the files already return the usual { ok, analysis, ... } and never throw on bad
// data; here each is only given the (input, options) form (a field given with the data wins over the same option).
const NEXT5 = {
  calstdadd: async o => { const [{ boost }, m] = await Promise.all([b6load(o), import('../calibration/stdadd.mjs')]), S = m.createStandardAddition({ dist: boost });
    return { estimate: (input, opt) => { const q = b6rec(input); return S.estimate(q.x, q.y, b6with(opt, q, ['unit'])); } }; },
  spatial: async o => { const [{ boost }, m] = await Promise.all([b6load(o), import('../spatial/moran.mjs')]), S = m.createSpatial({ dist: boost });
    // a spatial.weights result may be passed as the weights: its table is used
    const table = w => (w !== null && typeof w === 'object' && !Array.isArray(w) && w.ok === true && w.analysis === 'spatial.weights' && Array.isArray(w.matrix) ? w.matrix : w);
    return { autocorrelation: (input, opt) => { const q = b6rec(input); return S.autocorrelation(q.values, table(q.weights), opt); },
      weights: (input, opt) => { const q = b6rec(input), o2 = b6with(opt, q, ['type', 'k', 'threshold']), grid = q.rows !== undefined || q.cols !== undefined;
        if (grid && q.coordinates !== undefined) return { ok: false, analysis: 'spatial.weights', reason: 'give_a_grid_or_coordinates_not_both' };
        if (grid) return S.gridNeighbours(q.rows, q.cols, o2.type === undefined ? 'rook' : o2.type);
        return q.values !== undefined ? S.aggregateByLocation(q.values, q.coordinates) : S.neighboursFromCoordinates(q.coordinates, o2); } }; },
  // qpcr.mjs imports this file for its Welch tests: imported here only when load() runs (no circular import at start), and given
  // the Welch functions of results.mjs directly, so it never waits for this load()
  // (the groups go through whole: qpcr.mjs names the sample of each value in `holders`, so the test counts samples and says so)
  qpcr: async o => { const [{ boost }, R, m] = await Promise.all([b6load(o), loadResults(o), import('./qpcr.mjs')]);
    const Q = m.createQpcr({ dist: boost, analyses: { welch: (g, x) => R.welch(g, x), welchanova: (g, x) => R.welchAnova(g, x) } });
    return { efficiency: (input, opt) => Q.efficiency(input, opt),
      normalise: (input, opt) => Q.normalise(input !== null && typeof input === 'object' && !Array.isArray(input) ? { ...b6with({}, b6rec(opt), ['target', 'references', 'efficiencies', 'control']), ...input } : input) }; },
  runchart: async o => { const [{ boost }, m] = await Promise.all([b6load(o), import('../qc/runchart.mjs')]), R = m.createRunChart({ dist: boost });
    return { runChart: (input, opt) => R.runChart(input, opt) }; },
  generate: async o => { const [{ boost }, m] = await Promise.all([b6load(o), import('../resampling/generate.mjs')]), G = m.createGenerate({ dist: boost });
    return { generate: (input, opt) => G.generate({ ...b6with({}, b6rec(opt), ['seed', 'stream']), ...b6rec(input) }),
      generateGroups: (input, opt) => { const q = b6rec(input); return G.generateGroups(Array.isArray(input) ? input : q.groups, b6with(b6with({}, b6rec(opt), ['seed']), q, ['seed'])); } }; },
};
// Register, pass of ten (25 Nov 2026). As REGISTER5: the files return the usual { ok, analysis, ... } and do not throw on bad
// data; here each is only given the (input, options) form (a field given with the data wins over the same option).
const rowsOf = input => b6table(input, 'rows');
const unitWith = (opt, input) => b6with(b6rec(opt), b6rec(input), ['unit']);
const PASS10 = {
  normality: async o => { const [{ boost }, m] = await Promise.all([b6load(o), import('./normality.mjs')]), N = m.createNormality({ B: boost });
    return { andersonDarling: (input, opt) => N.andersonDarling(input, opt), lilliefors: (input, opt) => N.lilliefors(input, opt) }; },
  // the line is fitted here from { model, data } (a fit object from the page is never trusted); lm.mjs refuses a model by
  // throwing 'lm: ...', which comes back as reason 'input_refused' with the message as `detail` (escape before showing it)
  influence: async o => { const [{ la, dist }, lmM, m] = await Promise.all([b6load(o), import('../lm/lm.mjs'), import('../lm/influence.mjs')]);
    const lm = lmM.createLm({ la, dist }), I = m.createInfluence({ dist });
    return { influence: (input, opt) => { const q = b6rec(input);
      if (q.model === undefined || q.data === undefined) return { ok: false, analysis: 'influence', reason: 'model_and_data_needed' };
      let fit;
      try { fit = lm.fit(q.model, q.data); } catch (e) {
        if (!(e instanceof Error) || !/^lm: /.test(e.message)) throw e;
        return { ok: false, analysis: 'influence', reason: 'input_refused', detail: e.message.replace(/^lm: /, '').slice(0, MAX_DETAIL) };
      }
      return I.influence(fit, b6with(b6rec(opt), q, ['holders'])); } }; },
  namedposthoc: async o => { const [{ boost }, mv, m] = await Promise.all([b6load(o), import('../distributions/module/tally_mvt.mjs'), import('../lm/namedposthoc.mjs')]);
    const P = m.createNamedPosthoc({ dist: boost, mvt: mv.create(boost) });
    return { run: (input, opt) => P.run(input, opt) }; },
  pairedprop: async o => { const [{ boost }, m] = await Promise.all([b6load(o), import('./pairedprop.mjs')]), P = m.createPairedProportions({ dist: boost });
    return { difference: (input, opt) => { const q = b6rec(input);
      return q.first !== undefined || q.second !== undefined ? P.fromPairs(q.first, q.second, b6with(b6rec(opt), q, ['units'])) : P.difference(input, opt); } }; },
  watsonwilliams: async o => { const [{ boost }, m] = await Promise.all([b6load(o), import('../rhythm/watsonwilliams.mjs')]), W = m.createWatsonWilliams({ dist: boost });
    return { test: (input, opt) => W.test(input, opt) }; },
  // needs no bytes, and waits for them all the same (see BATCH6)
  bfcontingency: async o => { const [, m] = await Promise.all([b6load(o), import('../resampling/bfcontingency.mjs')]);
    return { bf: (input, opt) => { const q = b6rec(input);
      if (q.rowVar !== undefined || q.colVar !== undefined) return m.contingencyBayesFactorFromColumns(q.rowVar, q.colVar, b6with(b6rec(opt), q, ['units']));
      return m.contingencyBayesFactor(b6table(input, 'table'), opt); } }; },
  scale: async o => { const [{ boost }, m] = await Promise.all([b6load(o), import('../psychometrics/scale.mjs')]), S = m.createScale({ dist: boost });
    return { score: (input, opt) => S.score(rowsOf(input), unitWith(opt, input)), alpha: (input, opt) => S.alpha(rowsOf(input), unitWith(opt, input)) }; },
  reliability: async o => { const [{ boost }, m] = await Promise.all([b6load(o), import('../psychometrics/reliability.mjs')]), R = m.createReliability({ dist: boost });
    return { omega: (input, opt) => R.omega(rowsOf(input), unitWith(opt, input)), splitHalf: (input, opt) => R.splitHalf(rowsOf(input), unitWith(opt, input)) }; },
  items: async o => { const [, m] = await Promise.all([b6load(o), import('../psychometrics/items.mjs')]), I = m.createItems();
    return { analyse: (input, opt) => I.analyse(rowsOf(input), unitWith(opt, input)) }; },
  // efa.mjs alone would draw with seed 1 when none is given; here a draw without a stated seed is refused (reason seed_needed)
  efa: async o => { const [{ boost }, rng, m] = await Promise.all([b6load(o), import('../resampling/rng.mjs'), import('../psychometrics/efa.mjs')]);
    const F = m.createFactorAnalysis({ dist: boost, createRng: rng.createRng });
    const given = v => v !== undefined && v !== null;
    return { adequacy: (input, opt) => F.adequacy(rowsOf(input), unitWith(opt, input)),
      parallel: (input, opt) => { const w = unitWith(opt, input);
        if (!given(w.seed)) return { ok: false, analysis: 'parallel_analysis', reason: 'seed_needed' };
        return seedOk(w.seed) ? F.parallel(rowsOf(input), w) : { ok: false, analysis: 'parallel_analysis', reason: 'bad_seed' }; },
      analyse: (input, opt) => { const { seed, ...w } = unitWith(opt, input);
        if (given(w.nFactors)) return F.analyse(rowsOf(input), w);
        const par = b6rec(w.parallel), s = given(par.seed) ? par.seed : seed;
        if (!given(s)) return { ok: false, analysis: 'factor_analysis', reason: 'seed_needed' };
        if (!seedOk(s)) return { ok: false, analysis: 'factor_analysis', reason: 'bad_seed' };
        return F.analyse(rowsOf(input), { ...w, parallel: { ...par, seed: s } }); } }; },
};
// Register, last nine (25 Nov 2026). As REGISTER5: the files return the usual { ok, analysis, ... } and do not throw on bad data;
// here each is only given the (input, options) form (a field given with the data wins over the same option). Where a file
// takes a fitted object, the model is fitted here from the data: a fit object from the page is never trusted.
const LAST9 = {
  distribution: async o => { const [, m] = await Promise.all([b6load(o), import('../plotdata/distribution.mjs')]);
    return { frequencyTable: (input, opt) => m.frequencyTable(input, opt), histogram: (input, opt) => m.histogram(input, opt),
      ecdf: (input, opt) => m.ecdf(input, opt), density: (input, opt) => m.density(input, opt),
      bandwidth: (input, opt) => { const q = b6rec(input), r = q.rule !== undefined ? q.rule : b6rec(opt).rule;
        return m.bandwidth(b6table(input, 'values'), r === undefined ? 'silverman' : r); } }; },
  esd: async o => { const [{ boost }, m] = await Promise.all([b6load(o), import('./esd.mjs')]), E = m.createEsd({ B: boost });
    return { generalisedEsd: (input, opt) => E.generalisedEsd(input, opt) }; },
  roccompare: async o => { const [{ boost }, m] = await Promise.all([b6load(o), import('./roccompare.mjs')]), C = m.createRocCompare({ dist: boost });
    return { aucDifference: (input, opt) => { const q = b6rec(input);
      const ind = q.sampleA !== undefined || q.sampleB !== undefined;
      if (ind && (q.score1 !== undefined || q.score2 !== undefined)) return { ok: false, analysis: 'auc_difference', reason: 'give_paired_or_independent_not_both' };
      if (ind) return C.aucDifferenceIndependent(q.sampleA, q.sampleB, opt);
      return C.aucDifferencePaired(q.score1, q.score2, q.outcome, b6with(b6rec(opt), q, ['units'])); },
      partialAuc: (input, opt) => { const q = b6rec(input); return C.partialAuc(q.score, q.outcome, b6with(b6rec(opt), q, ['units'])); },
      precisionRecall: (input, opt) => { const q = b6rec(input); return C.precisionRecall(q.score, q.outcome, b6with(b6rec(opt), q, ['units'])); } }; },
  // the mixed models are fitted here from { model, data }; a fit object from the page is never trusted
  slopesladder: async o => { const [{ la, dist }, mm, m] = await Promise.all([b6load(o), import('../mixed/mixed.mjs'), import('../mixed/slopes-ladder.mjs')]);
    const L = m.createSlopesLadder({ mixed: mm.createMixed({ la, dist }) }), id = 'mixed-slopes-ladder';
    return { ladder: (input, opt) => { const q = b6rec(input), extra = Object.keys(b6rec(opt));
      if (q.model === undefined || q.data === undefined) return { ok: false, analysis: id, reason: 'model_and_data_needed' };
      if (extra.length) return { ok: false, analysis: id, reason: 'option_not_taken', option: String(extra[0]).slice(0, MAX_DETAIL) };
      return L.ladder(q.model, q.data); } }; },
  fallback: async o => { const [{ la, dist }, mm, lmM, m] = await Promise.all([b6load(o), import('../mixed/mixed.mjs'), import('../lm/lm.mjs'), import('../mixed/fallback.mjs')]);
    const F = m.createFallback({ mixed: mm.createMixed({ la, dist }), lm: lmM.createLm({ la, dist }), dist });
    const call = (id, f) => (input, opt) => { const q = b6rec(input);
      if (q.model === undefined || q.data === undefined) return { ok: false, analysis: id, reason: 'model_and_data_needed' };
      return f(q.model, q.data, b6with(b6rec(opt), q, ['cluster', 'simplify', 'weights'])); };
    return { fallback: call('mixed-fallback-ladder', F.fallback), clusterSummary: call('cluster-summary', F.clusterSummary) }; },
  forms: async o => { const [{ la }, nd, nM, m] = await Promise.all([b6load(o), import('../nls/boost-dist.mjs').then(d => d.loadDist(o.distBytes)), import('../nls/nls.mjs'), import('../nls/forms.mjs')]);
    const F = m.createForms({ nls: nM.createNls({ la, ...nd }), dist: nd });
    return { fit: (input, opt) => { const q = b6rec(input); return F.fit(q.form, q.x, q.y, opt); } }; },
  ic50: async o => { const [{ la }, nd, nM, m] = await Promise.all([b6load(o), import('../nls/boost-dist.mjs').then(d => d.loadDist(o.distBytes)), import('../nls/nls.mjs'), import('../nls/ic50.mjs')]);
    const nls = nM.createNls({ la, ...nd }), I = m.createIc50({ nls, dist: nd });
    // the curve is fitted here from { model, x, y }; a fit object from the page is never trusted
    // The unit of each row (curveUnits above): a unit column that is given is applied (refused or averaged), and the result then
    // carries `units` and the unit warnings. With no unit column the result is as it was (no warning yet: the registered check
    // test/register-last9-ids.test.mjs compares these results whole, and a check is not changed by the job it checks).
    const curve = (id, f) => (input, opt) => { const q = b6rec(input), { fit: fo, holder: _h, holders: _hs, duplicates: _d, ...rest } = b6rec(opt);
      if (q.model === undefined) return { ok: false, analysis: id, reason: 'model_needed' };
      if (fo !== undefined && (fo === null || typeof fo !== 'object' || Array.isArray(fo))) return { ok: false, analysis: id, reason: 'bad-option', option: 'fit' };
      const U = curveUnits(id, q, opt, fo); if (U.bad) return U.bad;
      let r;
      try { r = nls.fit(q.model, U.x, U.y, fo === undefined ? {} : fo); } catch (e) { return { ok: false, analysis: id, reason: 'fit_failed', detail: String(e && e.message || e).slice(0, MAX_DETAIL) }; }
      if (!r || r.status !== 'ok') return { ok: false, analysis: id, reason: 'fit_failed', detail: String((r && r.reason) || 'failed').slice(0, MAX_DETAIL) };
      const out = f(r, rest);
      return U.stated && out && out.ok === true ? { ...out, units: U.units, warnings: [...(Array.isArray(out.warnings) ? out.warnings : []), ...U.warnings] } : out; };
    return { rules: curve('ic50-rules', I.rules), relative: curve('ic50-relative', I.relative), absolute: curve('ic50-absolute', I.absolute),
      acrossRuns: (input, opt) => I.acrossRuns(b6table(input, 'values'), opt) }; },
  parametric: async o => { const [{ dist }, m] = await Promise.all([b6load(o), import('../survival/parametric.mjs')]), P = m.createParametric({ dist });
    return { fit: (input, opt) => P.fit(input, opt),
      // p and at are the quantile's; the rest goes to the fit. A refused fit comes back under this id with its reason.
      quantile: (input, opt) => { const { p, at, ...rest } = b6rec(opt), f = P.fit(input, rest);
        return f.ok ? P.quantile(f, p, at) : { ...f, analysis: 'parametric-survival-quantile' }; },
      plotPositions: (input, opt) => { const q = b6rec(input); return P.plotPositions(b6table(input, 'times'), q.events !== undefined ? q.events : b6rec(opt).events); } }; },
  lrtest: async o => { const [{ dist }, m] = await Promise.all([b6load(o), import('../glm/lrtest.mjs')]), L = m.createLrTest({ dist });
    return { test: (input, opt) => { const q = b6rec(input); return L.test(q.small, q.big, opt); },
      sequence: (input, opt) => L.sequence(b6table(input, 'models'), opt),
      significance: (input, opt) => { const q = b6rec(input), hasP = q.p !== undefined, hasS = q.sigma !== undefined;
        if (hasP && hasS) return { ok: false, analysis: 'significance', reason: 'give_p_or_sigma_not_both' };
        return hasS ? L.pFromSigma(q.sigma, opt) : L.sigmaFromP(q.p, opt); } }; },
};
// Register, blocks of ten (26 Nov 2026). The files return { ok, ... } and do not throw on bad input; here each is given the
// (input, options) form, `analysis` set to the id (basictests name its result `test`, kept), and any option or record field the
// file does not take is refused, so a misspelt `holders` or `family` is never silently dropped.
const B10_ISLIST = v => Array.isArray(v) || ArrayBuffer.isView(v);
const B10_ONE = ['values', 'holders'];
const B10_CORR_FORMS = [['r1', 'n1', 'r2', 'n2'], ['x1', 'y1', 'x2', 'y2', 'holders1', 'holders2'], ['r12', 'r13', 'r23', 'n'], ['j', 'k', 'h', 'holders']];
// two correlations that share no variable (r12 against r34): any of these fields marks that case, whatever else is given
const B10_CORR_NON = ['r34', 'r14', 'r24', 'm'], B10_CORR_NON_R = ['r12', 'r34', 'r13', 'r14', 'r23', 'r24', 'n'], B10_CORR_NON_RAW = ['j', 'k', 'h', 'm', 'holders'];
const B10_CORR = ['r1', 'n1', 'r2', 'n2', 'x1', 'y1', 'x2', 'y2', 'holders1', 'holders2', 'r12', 'r13', 'r23', 'n', 'j', 'k', 'h', 'holders', ...B10_CORR_NON];
const B10_TAKES = {   // id -> [option names, record fields]
  two_variances: [['alternative', 'level', 'ratio'], ['x', 'y']], one_variance: [['alternative', 'level', 'variance', 'sd'], B10_ONE],
  yuen: [['alternative', 'level', 'trim', 'delta'], ['x', 'y']], z_one_sample: [['alternative', 'level', 'sigma', 'mu'], B10_ONE],
  compare_correlations: [['alternative', 'level'], B10_CORR],
  ...Object.fromEntries(['benjamini_hochberg', 'hochberg', 'hommel', 'fixed_sequence', 'benjamini_yekutieli', 'benjamini_krieger_yekutieli', 'storey_q']
    .map(id => [id, [['family', 'alpha'], ['p']]])),
  // job stats-g5-s1 (10 Dec 2026), row 5.1: family-wise only, so no family option
  ...Object.fromEntries(['holm', 'bonferroni', 'sidak'].map(id => [id, [['alpha'], ['p']]])),
  partial_correlation: [['level'], ['x', 'y', 'z', 'subject', 'level']],
  // register 1.21: the calculator takes no options; each request its own fields (unknown parameter names: the file's unknown_parameter)
  probability_calculator: [[], ['dist', 'params', 'x']], probability_quantile: [[], ['dist', 'params', 'p', 'tail']],
  probability_between: [[], ['dist', 'params', 'from', 'to']], probability_curve: [[], ['dist', 'params', 'from', 'to', 'points']],
  probability_families: [[], ['dist']],
};
const b10 = (id, f) => (input, opt) => {
  const [opts, fields] = B10_TAKES[id], o = b6rec(opt);
  for (const k of Object.keys(o)) if (!opts.includes(k)) return { ok: false, analysis: id, reason: 'option_not_taken', option: String(k).slice(0, MAX_DETAIL) };
  if (input !== null && typeof input === 'object' && !B10_ISLIST(input))
    for (const k of Object.keys(input)) if (!fields.includes(k)) return { ok: false, analysis: id, reason: 'field_not_taken', field: String(k).slice(0, MAX_DETAIL) };
  // two samples (two_variances, yuen): each may be { values, holders }; a misspelt key there would drop the holders
  if (fields[0] === 'x' && fields[1] === 'y' && fields.length === 2)
    for (const side of ['x', 'y']) { const v = input !== null && typeof input === 'object' ? input[side] : undefined;
      if (v !== null && typeof v === 'object' && !B10_ISLIST(v)) for (const k of Object.keys(v))
        if (k !== 'values' && k !== 'holders') return { ok: false, analysis: id, reason: 'field_not_taken', field: (side + '.' + String(k)).slice(0, MAX_DETAIL) }; }
  const r = f(input, o);
  // a refusal that echoes a name from the input (the calculator's unknown_parameter) is cut as field names are
  if (r && r.ok === false && typeof r.parameter === 'string') return { ...r, parameter: r.parameter.slice(0, MAX_DETAIL), analysis: id };
  return { ...r, analysis: id };
};
// Register 1.21 (26 Nov 2026): the probability calculator, made here from the distributions module of this load() (its own load()
// keeps one copy for the whole page, which would hide bytes that fail). Its results are kept, with `analysis` set to the id.
const CALC21 = {
  calculator: async o => { const [{ createCalculator }, { load: loadBoost }] = await Promise.all([import('../distributions/calculator.mjs'), import('../distributions/module/tally_dist.mjs')]);
    const C = createCalculator({ B: await loadBoost(o.distBytes) });
    const ask = (id, f) => b10(id, input => f(input));
    return { probability: ask('probability_calculator', C.probability), quantile: ask('probability_quantile', C.quantile),
      between: ask('probability_between', C.between), curve: ask('probability_curve', C.curve),
      // nothing (undefined or null): every distribution; { dist }: that one, or the file's unknown_distribution refusal
      families: ask('probability_families', input => {
        if (input === undefined || input === null) return { ok: true, families: C.families() };
        if (typeof input !== 'object' || B10_ISLIST(input)) return { ok: false, reason: 'request_missing' };
        const dist = input.dist, one = C.families().filter(f => f.dist === dist);
        if (dist === undefined) return { ok: true, families: C.families() };
        return one.length ? { ok: true, families: one } : { ok: false, reason: 'unknown_distribution' }; }) }; },
};
const BLOCKS10 = {
  basictests: async o => { const T = await import('../basictests/index.mjs').then(m => m.load(o.distBytes));
    return { twoVariances: b10('two_variances', (input, opt) => { const q = b6rec(input); return T.twoVariances(q.x, q.y, opt); }),
      oneVariance: b10('one_variance', (input, opt) => T.oneVariance(input, opt)),
      yuen: b10('yuen', (input, opt) => { const q = b6rec(input); return T.yuen(q.x, q.y, opt); }),
      zTest: b10('z_one_sample', (input, opt) => T.zTest(input, opt)),
      // one input form only: a field of another form (holders1 with j, k, h; holders with r1, n1) would be dropped by the file
      // The no-shared-variable case is known by r34, r14, r24 or m (as the file knows it), not by the first field: its
      // fields r12, r13, r23, n and j, k, h also belong to the overlapping forms. An incomplete input is the file's to refuse.
      // The file reads a field as given by its value, this check by its key: a marker present with the value undefined
      // (m: undefined) would pass here and run in the file as the overlapping test, so it is refused by name first.
      compareCorrelations: b10('compare_correlations', (input, opt) => { const rec = b6rec(input), keys = Object.keys(rec);
        const empty = keys.find(k => B10_CORR_NON.includes(k) && rec[k] === undefined);
        if (empty !== undefined) return { ok: false, analysis: 'compare_correlations', reason: 'field_not_taken', field: empty };
        const form = keys.some(k => B10_CORR_NON.includes(k)) ? (keys.some(k => k !== 'm' && B10_CORR_NON.includes(k)) ? B10_CORR_NON_R : B10_CORR_NON_RAW) : B10_CORR_FORMS.find(f => f.includes(keys[0]));
        const other = form ? keys.find(k => !form.includes(k)) : undefined;
        if (other !== undefined) return { ok: false, analysis: 'compare_correlations', reason: 'field_not_taken', field: String(other).slice(0, MAX_DETAIL) };
        return T.compareCorrelations(input, opt); }) }; },
  multiplicity: async o => { const M = await import('../multiplicity/index.mjs'); await M.loadDist(o.distBytes);
    const adj = (id, f) => b10(id, (input, opt) => f(B10_ISLIST(input) ? input : b6rec(input).p, opt));
    return { benjaminiHochberg: adj('benjamini_hochberg', M.benjaminiHochberg), hochberg: adj('hochberg', M.hochberg), hommel: adj('hommel', M.hommel),
      fixedSequence: adj('fixed_sequence', M.fixedSequence), benjaminiYekutieli: adj('benjamini_yekutieli', M.benjaminiYekutieli),
      benjaminiKriegerYekutieli: adj('benjamini_krieger_yekutieli', M.benjaminiKriegerYekutieli), storeyQ: adj('storey_q', M.storeyQ),
      // job stats-g5-s1 (10 Dec 2026), row 5.1
      holm: adj('holm', M.holm), bonferroni: adj('bonferroni', M.bonferroni), sidak: adj('sidak', M.sidak),
      // a level given with the data wins over options.level
      partialCorrelation: b10('partial_correlation', (input, opt) => { const q = b6rec(input);
        return M.partialCorrelation({ x: q.x, y: q.y, z: q.z, subject: q.subject, level: q.level !== undefined ? q.level : opt.level }); }) }; },
};
// Register 634P (26 Nov 2026). As blocks of ten: each file is given the (input, options) form, `analysis` set to the id, and any
// option or record field the file does not take is refused, never dropped (a misspelt `units`, `firm` or `unit` would otherwise
// lose the experimental-unit check). R634P_TAKES: id -> { options, fields (the input record), list (the field a bare list stands
// for), nested: { field: keys of that record, or of each record in that list } }. Function fields (tweedie's coef) are left out.
const R_MODEL = ['response', 'terms', 'intercept', 'contrasts', 'factors'];
const R_ROW = ['batch', 'time', 'value'];
const R_EVENT = ['id', 't', 'y', 'g', 'x', 'w'];
const R_HAUS = ['unit', 'response', 'regressors', 'time'];
const R_DELTA = ['response', 'group', 'reference', 'covariates', 'auxiliary', 'unit', 'm', 'seed', 'level'];
const R_DISCRETE = ['time', 'event', 'x', 'cluster', 'id', 'period'];
const R_PERM = ['permutations', 'seed', 'strata', 'permutationMatrix', 'by'];
const R_ITEMS = ['reverse', 'scaleMin', 'scaleMax', 'unit'];
const R634P_TAKES = {
  tweedie: { options: [], fields: ['model', 'data'], nested: { model: [...R_MODEL, 'power', 'link', 'offset', 'weights', 'units', 'control', 'level'], 'model.control': ['maxit', 'epsilon'] } },
  seasonal_kendall: { options: ['period', 'method', 'correct', 'dependence', 'budget'], fields: ['values'], list: 'values' },
  seasonal_sen: { options: ['period'], fields: ['values'], list: 'values' },
  pelt: { options: ['penalty', 'minSize', 'sigma', 'maxWork'], fields: ['values'], list: 'values' },
  propensity_scores: { options: ['estimand', 'stabilise', 'trim', 'truncate', 'smdGuide'], fields: ['treatment', 'x', 'unit'] },
  abnormal_returns: { options: ['estimation', 'event', 'windows', 'model', 'missingEstimation', 'minSharedDays'], fields: ['market', 'events'],
    nested: { events: ['name', 'firm', 'returns', 'day0', 'market'] } },
  event_sun_abraham: { options: ['anticipation', 'alpha', 'controlGroup'], fields: R_EVENT },
  event_imputation: { options: ['anticipation', 'alpha'], fields: R_EVENT },
  event_pretrends: { options: ['anticipation', 'alpha', 'leads'], fields: R_EVENT },
  oos: { options: ['lower', 'upper', 'decimals'], fields: ['results'], list: 'results', nested: { results: ['value', 'batch', 'time'] } },
  oot_within_batch: { options: ['level', 'replicates', 'minEarlier'], fields: ['rows'], list: 'rows', nested: { rows: R_ROW } },
  oot_pooled: { options: ['newBatch', 'level', 'replicates', 'model'], fields: ['rows'], list: 'rows', nested: { rows: R_ROW } },
  oot_by_time_point: { options: ['newBatch', 'level', 'replicates', 'fromInitial', 'interval', 'coverage', 'confidence'], fields: ['rows'], list: 'rows', nested: { rows: R_ROW } },
  hausman: { options: R_HAUS, fields: ['data', ...R_HAUS] },
  delta_adjust: { options: [...R_DELTA, 'delta', 'shift'], fields: ['data', ...R_DELTA, 'delta', 'shift'] },
  delta_tipping_point: { options: [...R_DELTA, 'range', 'steps', 'alpha', 'shift'], fields: ['data', ...R_DELTA, 'range', 'steps', 'alpha', 'shift'] },
  rubin_pool: { options: ['dfComplete', 'level'], fields: ['estimates', 'variances'] },
  discrete_time: { options: ['link', 'time', 'level', 'at'], fields: R_DISCRETE },
  person_period: { options: [], fields: R_DISCRETE },
  canonical_correlation: { options: ['unit', 'xNames', 'yNames'], fields: ['X', 'Y', 'unit'] },
  dbrda: { options: ['unit', 'correction', ...R_PERM], fields: ['D', 'model', 'data'], nested: { model: ['terms', 'conditions', 'factors'] } },
  pcoa: { options: ['correction'], fields: ['D'], list: 'D' },
  variation_partitioning: { options: ['unit', 'correction', 'scale', 'factors', 'permutations', 'seed', 'strata', 'permutationMatrix'], fields: ['Y', 'D', 'sets', 'data'] },
  strip_plot: { options: ['duplicates', 'level'], fields: ['model', 'data'], nested: { model: ['response', 'block', 'horizontal', 'vertical', 'unit'] } },
  rcbd: { options: ['random', 'level', 'unit', 'duplicates'], fields: ['y', 'block', 'trt'] },
  latin_square: { options: ['random', 'level', 'unit', 'duplicates'], fields: ['y', 'row', 'col', 'trt'] },
  split_plot: { options: ['level', 'duplicates'], fields: ['y', 'block', 'whole', 'sub'] },
  factorial_effects: { options: ['maxOrder', 'level'], fields: ['design', 'y', 'factors'] },
  lenth: { options: ['level'], fields: ['effects'], list: 'effects' },
  fractional_factorial: { options: ['aliasOrder'], fields: ['design', 'y', 'factors', 'generators'] },
  plackett_burman: { options: [], fields: ['design', 'y', 'factors'] },
  response_surface: { options: ['order'], fields: ['design', 'y', 'factors'] },
  omega_hierarchical: { options: [...R_ITEMS, 'factors'], fields: ['rows', 'unit'], list: 'rows' },
  omega_hierarchical_from_correlation: { options: ['factors'], fields: ['correlation'], list: 'correlation' },
  omega_interval: { options: [...R_ITEMS, 'resamples', 'seed', 'level', 'method'], fields: ['rows', 'unit'], list: 'rows' },
};
const rPlain = v => v !== null && typeof v === 'object' && !B10_ISLIST(v);
const rNo = (id, reason, key, name) => ({ ok: false, analysis: id, reason, [key]: String(name).slice(0, MAX_DETAIL) });
// the refusal for the first option or field not taken, or null
function r634pCheck(id, input, opt) {
  const t = R634P_TAKES[id], o = b6rec(opt);
  for (const k of Object.keys(o)) if (!t.options.includes(k)) return rNo(id, 'option_not_taken', 'option', k);
  const q = t.list && B10_ISLIST(input) ? { [t.list]: input } : input;
  if (!rPlain(q)) return null;
  for (const k of Object.keys(q)) if (!t.fields.includes(k)) return rNo(id, 'field_not_taken', 'field', k);
  for (const [path, keys] of Object.entries(t.nested || {})) {
    const v = path.split('.').reduce((a, k) => (rPlain(a) ? a[k] : undefined), q);
    for (const rec of Array.isArray(v) ? v : [v]) if (rPlain(rec))
      for (const k of Object.keys(rec)) if (!keys.includes(k)) return rNo(id, 'field_not_taken', 'field', path + '.' + k);
  }
  return null;
}
// said: a file's own throw on bad data -> the refusal it stands for (or undefined: a fault, left to guard())
const rSaid = prefix => e => (e instanceof Error && e.message.startsWith(prefix) ? { reason: 'input_refused', detail: e.message.slice(prefix.length).slice(0, MAX_DETAIL) } : undefined);
const rRanks = e => (e instanceof RangeError && typeof e.code === 'string' ? { reason: e.code } : undefined);
const r634p = (id, f, said) => (input, opt) => {
  const no = r634pCheck(id, input, opt);
  if (no) return no;
  let r;
  try { r = f(input, b6rec(opt)); } catch (e) { const s = said && said(e); if (!s) throw e; return { ok: false, analysis: id, ...s }; }
  const out = { ok: true };
  for (const [k, v] of Object.entries(r)) if (typeof v !== 'function') out[k] = v;
  return { ...out, analysis: id };
};
const rList = (input, key) => (B10_ISLIST(input) ? input : b6rec(input)[key]);
const R634P = {
  tweedie: async o => { const [{ la, dist }, m] = await Promise.all([b6load(o), import('../glm/tweedie.mjs')]), T = m.createTweedie({ la, dist });
    const said = e => rSaid('tweedie: ')(e) || rSaid('lm: ')(e);
    return { fit: r634p('tweedie', input => { const q = b6rec(input);
      if (q.model === undefined || q.data === undefined) return { ok: false, reason: 'model_and_data_needed' };
      return T.fit(q.model, q.data); }, said) }; },
  // the ranks files keep one distributions module for the page; the part waits for this load's bytes as every part does
  ranks634: async o => { const [, , S, P] = await Promise.all([b6load(o), import('../ranks/index.mjs').then(m => m.load(o.distBytes)), import('../ranks/seasonal.mjs'), import('../ranks/pelt.mjs')]);
    return { seasonalKendall: r634p('seasonal_kendall', (input, opt) => S.seasonalKendall(rList(input, 'values'), opt), rRanks),
      seasonalSen: r634p('seasonal_sen', (input, opt) => S.seasonalSen(rList(input, 'values'), opt), rRanks),
      pelt: r634p('pelt', (input, opt) => P.pelt(rList(input, 'values'), opt), rRanks) }; },
  propensity: async o => { const [{ la, dist }, g, m] = await Promise.all([b6load(o), import('../glm/glm.mjs'), import('../did/propensity.mjs')]);
    const P = m.createPropensity({ glm: g.createGlm({ la, dist }) });
    return { fit: r634p('propensity_scores', (input, opt) => P.fit(input, opt)) }; },
  abnormal: async o => { const [{ dist }, m] = await Promise.all([b6load(o), import('../did/abnormal-returns.mjs')]), A = m.createAbnormalReturns({ dist });
    return { study: r634p('abnormal_returns', (input, opt) => A.study(input, opt)) }; },
  eventstudy: async o => { const [{ la, dist }, lmM, g, d, m] = await Promise.all([b6load(o), import('../lm/lm.mjs'), import('../glm/glm.mjs'), import('../did/did.mjs'), import('../did/event.mjs')]);
    const E = m.createEventStudy({ did: d.createDid({ dist, lm: lmM.createLm({ la, dist }), glm: g.createGlm({ la, dist }) }), dist });
    return { sunAbraham: r634p('event_sun_abraham', (input, opt) => E.sunAbraham(input, opt)),
      imputation: r634p('event_imputation', (input, opt) => E.imputation(input, opt)),
      pretrends: r634p('event_pretrends', (input, opt) => E.pretrends(input, opt)) }; },
  oot: async o => { const [{ boost }, m] = await Promise.all([b6load(o), import('../qc/oot.mjs')]), Q = m.createOot({ dist: boost });
    return { oos: r634p('oos', (input, opt) => Q.oos(rList(input, 'results'), opt)),
      withinBatch: r634p('oot_within_batch', (input, opt) => Q.withinBatch(rList(input, 'rows'), opt)),
      pooled: r634p('oot_pooled', (input, opt) => Q.pooled(rList(input, 'rows'), opt)),
      byTimePoint: r634p('oot_by_time_point', (input, opt) => Q.byTimePoint(rList(input, 'rows'), opt)) }; },
  hausman: async o => { const [{ la, dist }, m] = await Promise.all([b6load(o), import('../mixed/hausman.mjs')]), H = m.createPanel({ la, dist });
    return { hausman: r634p('hausman', (input, opt) => { const q = b6rec(input);
      if (q.data === undefined) return { ok: false, reason: 'data_needed' };
      return H.hausman(q.data, b6with(opt, q, R_HAUS)); }) }; },
  deltaadjust: async o => { const [{ la, dist }, m] = await Promise.all([b6load(o), import('../mixed/delta-adjust.mjs')]), D = m.createDeltaAdjust({ la, dist });
    const roles = (id, keys, f) => r634p(id, (input, opt) => { const q = b6rec(input);
      if (q.data === undefined) return { ok: false, reason: 'data_needed' };
      return f(q.data, b6with(opt, q, keys)); });
    return { analyse: roles('delta_adjust', [...R_DELTA, 'delta', 'shift'], D.analyse),
      tippingPoint: roles('delta_tipping_point', [...R_DELTA, 'range', 'steps', 'alpha', 'shift'], D.tippingPoint),
      pool: r634p('rubin_pool', (input, opt) => { const q = b6rec(input); return D.pool(q.estimates, q.variances, opt); }) }; },
  // discrete.mjs throws a plain TypeError on bad data (no file prefix): only its own messages are read as a refusal
  discrete: async o => { const [{ dist }, m] = await Promise.all([b6load(o), import('../survival/discrete.mjs')]), T = m.createDiscrete({ dist });
    const said = e => (e instanceof TypeError && R_DISCRETE_SAID.test(e.message) ? { reason: 'input_refused', detail: e.message.slice(0, MAX_DETAIL) } : undefined);
    return { fit: r634p('discrete_time', (input, opt) => T.fit(input, opt), said), expand: r634p('person_period', input => T.expand(input), said) }; },
  cancor: async o => { const [{ la, dist }, m] = await Promise.all([b6load(o), import('../multivariate/cancor.mjs')]), C = m.createCancor({ la, dist });
    return { cancor: r634p('canonical_correlation', (input, opt) => { const q = b6rec(input); return C.cancor(q.X, q.Y, b6with(opt, q, ['unit'])); }, rSaid('cancor: ')) }; },
  // the files' throws carry their prefix and, from a part they call, sometimes a second one ('dbrda: distance: permutations ...'): every prefix is cut here
  dbrda: async o => { const [{ la, dist }, m, v] = await Promise.all([b6load(o), import('../multivariate/dbrda.mjs'), import('../multivariate/varpart.mjs')]);
    const B = m.createDbrda({ la, dist }), V = v.createVarpart({ la, dist });
    const said = e => (e instanceof TypeError && R_MV_SAID.test(e.message) ? { reason: 'input_refused', detail: e.message.replace(R_MV_SAID, '').slice(0, MAX_DETAIL) } : undefined);
    return { dbrda: r634p('dbrda', (input, opt) => { const q = b6rec(input); return B.dbrda(q.D, q.model, q.data, opt); }, said),
      pcoa: r634p('pcoa', (input, opt) => B.pcoa(rList(input, 'D'), opt), said),
      varpart: r634p('variation_partitioning', (input, opt) => { const q = b6rec(input), resp = {};
        if (q.Y !== undefined) resp.Y = q.Y;
        if (q.D !== undefined) resp.D = q.D;
        return V.varpart(resp, q.sets, q.data, opt); }, said) }; },
  stripplot: async o => { const [{ la, dist }, m] = await Promise.all([b6load(o), import('../lm/stripplot.mjs')]), S = m.createStripPlot({ la, dist });
    const said = e => { const s = rSaid('splitplot: ')(e) || rSaid('lm: ')(e); return s && e.reason ? { ...s, reason: String(e.reason) } : s; };
    return { analyse: r634p('strip_plot', (input, opt) => { const q = b6rec(input);
      if (q.model === undefined || q.data === undefined) return { ok: false, reason: 'model_and_data_needed' };
      return S.analyse(q.model, q.data, opt); }, said) }; },
  // job stats-g3-s1 (10 Dec 2026): wiring only; every number is the wrappers' or the strata analysis' own (lm4, wrappers and splitplot tests)
  blockdesigns: async o => { const [{ la, dist }, W, P] = await Promise.all([b6load(o), import('../lm/wrappers.mjs'), import('../lm/splitplot.mjs')]);
    const w = W.createWrappers({ la, dist }), sp = P.createSplitPlot({ la, dist });
    const said = e => { const s = rSaid('wrappers: ')(e) || rSaid('splitplot: ')(e) || rSaid('lm: ')(e); return s && e.reason ? { ...s, reason: String(e.reason) } : s; };
    const cols = (q, keys) => { const n = Array.isArray(q.y) ? q.y.length : -1;
      return n > 0 && keys.every(k => Array.isArray(q[k]) && q[k].length === n) ? null : { ok: false, reason: 'bad_input' }; };
    const unitOpt = opt => (opt.unit !== undefined ? { unit: opt.unit, duplicates: opt.duplicates ?? 'refuse' } : {});
    const named = (q, opt, keys) => { const extra = opt.unit === undefined ? [] : [].concat(opt.unit).map(String);
      for (const k of extra) if (!keys.includes(k)) return { ok: false, reason: 'bad_input' };
      return null; };
    const splitPlot = (input, opt) => { const q = b6rec(input), no = cols(q, ['block', 'whole', 'sub']); if (no) return no;
      const level = opt.level ?? 0.95, data = { y: q.y, R: q.block, A: q.whole, B: q.sub };
      // the subplot (block x whole x sub) is the unit of the within stratum; several rows of one subplot are averaged only when asked
      const model = { response: 'y', terms: ['A', 'B', 'A:B'], error: 'R/A', factors: { A: true, B: true }, unit: ['R', 'A', 'B'], duplicates: opt.duplicates ?? 'refuse' };
      const t = sp.aov(model, data);
      if (!t.balanced) return { ok: false, reason: 'unbalanced' };
      const sR = t.stratum('R'), sA = t.stratum('R:A'), sW = t.stratum('Within'), row = (s, k) => s && s.rows.find(x => x.term === k);
      if (!sR || !sA || !sW || !row(sA, 'A') || !row(sW, 'B') || !row(sW, 'A:B')) return { ok: false, reason: 'unbalanced' };
      const test = (s, k, e) => { const x = row(s, k); return { source: k, df: x.df, ss: x.ss, ms: x.ms, F: x.F, p: x.p, error: e }; };
      const err = (k, s) => ({ source: k, df: s.residual.df, ss: s.residual.ss, ms: s.residual.ms, F: null, p: null, error: null });
      const mA = sp.means(model, data, ['A'], { level }), mB = sp.means(model, data, ['B'], { level });
      const rows = (m, k) => m.rows.map(r => ({ level: r.levels[k], estimate: r.estimate, se: r.se, df: r.df, lower: r.lower, upper: r.upper }));
      const lv = a => [...new Set(a.map(String))];
      return { level, table: [err('block', sR), test(sA, 'A', 'Error(a)'), err('Error(a)', sA), test(sW, 'B', 'Error(b)'), test(sW, 'A:B', 'Error(b)'), err('Error(b)', sW)],
        means: { whole: rows(mA, 'A'), sub: rows(mB, 'B') }, components: mA.components.map(c => ({ term: c.term, variance: c.variance })), negativeComponent: mA.negativeComponent,
        r: lv(q.block).length, a: lv(q.whole).length, b: lv(q.sub).length, n: t.n, nRows: t.nRows, duplicates: t.duplicates, warnings: [...t.warnings] }; };
    return {
      rcbd: r634p('rcbd', (input, opt) => { const q = b6rec(input); return cols(q, ['block', 'trt']) || named(q, opt, ['block', 'trt'])
        || w.rcbd({ y: q.y, block: q.block, trt: q.trt }, { block: 'block', trt: 'trt', response: 'y', random: opt.random === true, level: opt.level ?? 0.95, ...unitOpt(opt) }); }, said),
      latinSquare: r634p('latin_square', (input, opt) => { const q = b6rec(input); return cols(q, ['row', 'col', 'trt']) || named(q, opt, ['row', 'col', 'trt'])
        || w.latinSquare({ y: q.y, row: q.row, col: q.col, trt: q.trt }, { row: 'row', col: 'col', trt: 'trt', response: 'y', random: opt.random === true, level: opt.level ?? 0.95, ...unitOpt(opt) }); }, said),
      splitPlot: r634p('split_plot', splitPlot, said) }; },
  // job stats-g3-s2 (10 Dec 2026), rows 3.11, 3.12, 3.13 and 3.23: wiring only; every number is ../lm/doe.mjs's own (../lm/test/doe.test.mjs, R references)
  doe: async o => { const [{ la, dist }, m] = await Promise.all([b6load(o), import('../lm/doe.mjs')]), D = m.createDoe({ la, dist });
    const said = e => rSaid('doe: ')(e) || rSaid('lm: ')(e);
    const rec = input => { const q = b6rec(input); return { design: q.design, y: q.y, ...(q.factors === undefined ? {} : { factors: q.factors }) }; };
    return {
      factorialEffects: r634p('factorial_effects', (input, opt) => D.factorialEffects({ ...rec(input), ...(opt.maxOrder === undefined ? {} : { maxOrder: opt.maxOrder }), level: opt.level ?? 0.95 }), said),
      // Lenth (1989) on effects already estimated: a list of numbers or of { term, effect }; the half-normal scores of the same effects beside it
      lenth: r634p('lenth', (input, opt) => { const e = rList(input, 'effects');
        if (!B10_ISLIST(e)) return { ok: false, reason: 'bad_input' };
        const L = D.lenth(Array.from(e), { level: opt.level ?? 0.95 }), { reason, ...rest } = L;
        return { ...rest, ...(reason === undefined ? {} : { warnings: [reason] }), halfNormal: D.halfNormal(Array.from(e)) }; }, said),
      fractionalFactorial: r634p('fractional_factorial', (input, opt) => { const q = b6rec(input);
        return D.fractionalFactorial({ ...rec(input), ...(q.generators === undefined ? {} : { generators: q.generators }), ...(opt.aliasOrder === undefined ? {} : { aliasOrder: opt.aliasOrder }) }); }, said),
      plackettBurman: r634p('plackett_burman', input => D.plackettBurman(rec(input)), said),
      responseSurface: r634p('response_surface', (input, opt) => D.responseSurface({ ...rec(input), order: opt.order ?? 2 }), said) }; },
  omegah: async o => { const [, m] = await Promise.all([b6load(o), import('../psychometrics/omegah.mjs')]), H = m.createOmegaHierarchical();
    return { omegaHierarchical: r634p('omega_hierarchical', (input, opt) => H.omegaHierarchical(rowsOf(input), unitWith(opt, input))),
      fromCorrelation: r634p('omega_hierarchical_from_correlation', (input, opt) => H.fromCorrelation(rList(input, 'correlation'), opt)) }; },
  // omegaci.mjs alone would draw with seed 1 when none is given; here a draw without a stated seed is refused (as factor_analysis)
  omegaci: async o => { const [{ dist }, bs, rng, m] = await Promise.all([b6load(o), import('../resampling/bootstrap.mjs'), import('../resampling/rng.mjs'), import('../psychometrics/omegaci.mjs')]);
    const I = m.createOmegaInterval({ boot: bs.createBootstrap({ dist }), createRng: rng.createRng });
    return { omegaInterval: r634p('omega_interval', (input, opt) => { const w = unitWith(opt, input);
      if (w.seed === undefined || w.seed === null) return { ok: false, reason: 'seed_needed' };
      if (!seedOk(w.seed)) return { ok: false, reason: 'bad_seed' };
      return I.omegaInterval(rowsOf(input), w); }) }; },
};
const R_DISCRETE_SAID = /^(cluster (labels|must)|data must be|event must be|id must|id, period and event|level must|period must|time and event|time must|x must|x\.\S+ must hold|link must|at\.\S+ (must|is not a column))/;
const R_MV_SAID = /^((dbrda|varpart|constrained|distance|rda|pcoa|cca): )+/;
// Register 634P-2 (26 Nov 2026): the methods merged on 26 Nov after register 634P. As R634P: (input, options), `analysis` set
// to the id, every option, record field or nested key the file does not take refused (option_not_taken, field_not_taken),
// never dropped. R634P2_TAKES as R634P_TAKES, plus optionsNested: { option: keys of that option's record }. None of these files
// throws on bad data (each says so), so a throw is a fault and comes back as internal_error from guard().
const R2_ARM = ['mean', 'sd', 'n', 'clusterSizes', 'clusters'];
const R2_BIN = ['events', 'proportion', 'n'];
const R634P2_TAKES = {
  dixon_ratio: { options: ['ratio', 'alpha', 'holders', 'holder'], fields: ['values', 'holders', 'holder', 'name'], list: 'values',
    nested: { values: ['name', 'values', 'holders', 'holder'] } },
  noec: { options: ['method', 'direction', 'alpha', 'trend'], optionsNested: { trend: ['method', 'B', 'seed'] }, fields: ['groups'], list: 'groups',
    nested: { groups: ['concentration', 'values', 'vessels', 'holders'] } },
  cluster_hedges_g: { options: ['icc'], fields: ['treatment', 'control', 'difference', 'sd', 'clusters', 'icc', 'values', 'arm', 'cluster', 'order'],
    nested: { treatment: R2_ARM, control: R2_ARM } },
  cox_index: { options: ['cluster', 'clustered'], optionsNested: { cluster: ['icc', 'sizes', 'clusters'] }, fields: ['treatment', 'control'],
    nested: { treatment: R2_BIN, control: R2_BIN } },
  allelic_richness: { options: ['ploidy', 'g', 'loci', 'individual', 'missingCodes'], fields: ['genotypes', 'population', 'individual', 'loci'] },
  qpcr_genorm: { options: [], fields: ['wells', 'genes', 'efficiencies', 'quantities', 'samples'], nested: { wells: ['sample', 'gene', 'cq', 'group'] } },
  generate_nested: { options: ['seed'], fields: ['groups', 'levels', 'seed'], nested: { groups: ['name', 'mean'], levels: ['name', 'count', 'sd'] } },
  generate_repeated: { options: ['seed'], fields: ['groups', 'times', 'sdBetween', 'sdWithin', 'structure', 'rho', 'seed'], nested: { groups: ['name', 'n', 'means'] } },
  generate_correlated: { options: ['seed'], fields: ['variables', 'correlation', 'n', 'seed'], nested: { variables: ['name', 'mean', 'sd'] } },
  generate_correlated_binary: { options: ['seed'], fields: ['variables', 'correlation', 'n', 'seed'], nested: { variables: ['name', 'p'] } },
  generate_survival: { options: ['seed'], fields: ['groups', 'censoring', 'seed'], nested: { groups: ['name', 'n', 'dist', 'parameters'] } },
  ratio_statistics: { options: [], fields: ['numerator', 'denominator'] },
  moses: { options: ['control', 'trim'], fields: ['groups'], list: 'groups', nested: { groups: ['name', 'values'] } },
  wald_wolfowitz: { options: [], fields: ['groups'], list: 'groups', nested: { groups: ['name', 'values'] } },
  audps: { options: ['max'], fields: ['times', 'values', 'units'], nested: { units: ['name', 'values'] } },
  residual_checks: { options: [], fields: ['y', 'x'] },
  e_value: { options: ['rare', 'trueValue'], fields: ['measure', 'estimate', 'lower', 'upper', 'se'] },
  plate_quality: { options: ['rows', 'columns'], fields: ['wells'], nested: { wells: ['row', 'column', 'value', 'role'] } },
  symmetry: { options: [], fields: ['table'] },
  linkage_disequilibrium: { options: [], fields: ['locus1', 'locus2', 'haplotypes'] },
  ld_pruning: { options: ['window', 'step', 'r2'], fields: ['genotypes'] },
  sequence_diversity: { options: [], fields: ['sequences'] },
  neutrality_tests: { options: [], fields: ['sequences'] },
  genotype_qc: { options: ['snpCallRate', 'individualCallRate', 'maf', 'hweP', 'heterozygositySd'], fields: ['genotypes', 'status'] },
  typical_error: { options: ['level', 'swcFactor', 'arms'], optionsNested: { arms: ['treatment', 'control'] }, fields: ['trial1', 'trial2', 'arms'], nested: { arms: ['treatment', 'control'] } },
  box_cox: { options: ['level'], fields: ['y', 'x'] },
  cell_counts: { options: ['level'], fields: ['squares', 'dilution', 'live', 'dead', 'passages', 'counts', 'curve', 'seed'],
    nested: { passages: ['seeded', 'harvested'], counts: ['t1', 'n1', 't2', 'n2'], curve: ['times', 'counts'], seed: ['cellsWanted', 'cellsPerMl'] } },
  mpn: { options: ['level'], fields: ['levels'], list: 'levels', nested: { levels: ['tubes', 'positive', 'volume'] } },
  decision_curve: { options: ['thresholds'], fields: ['outcome', 'risk'] },
  hsu_mcb: { options: ['best', 'level'], fields: ['groups'], list: 'groups', nested: { groups: ['name', 'values'] } },
  life_table: { options: [], fields: ['time', 'event', 'breaks', 'entering', 'events', 'withdrawn'] },
  row_column_summaries: { options: [], fields: ['columns'] },
  fraction_of_total: { options: ['of'], fields: ['columns'] },
  normalise_columns: { options: ['zero', 'hundred'], fields: ['columns'] },
  remove_baseline: { options: ['baseline'], fields: ['columns'] },
  transform_columns: { options: ['fn'], fields: ['columns'] },
  linearise: { options: ['plot', 'ymax'], fields: ['x', 'y'] },
  table_1: { options: ['categorical'], fields: ['group', 'variables'] },
  data_checks: { options: ['decimals'], fields: ['values', 'columns'], list: 'values' },
  reri: { options: ['level'], fields: ['estimates', 'covariance', 'outcome', 'a', 'b', 'covariates'], nested: { estimates: ['a', 'b', 'ab'] } },
  richness_estimators: { options: ['level', 'rareThreshold'], fields: ['counts', 'sites', 'incidence'], list: 'counts' },
  beta_diversity: { options: [], fields: ['matrix', 'sites', 'species'], list: 'matrix' },
  anosim: { options: ['distance', 'seed', 'permutations', 'permutationMatrix'], fields: ['matrix', 'distances', 'groups', 'sites', 'species'] },
  simper: { options: [], fields: ['matrix', 'groups', 'sites', 'species'] },
  indicator_species: { options: ['seed', 'permutations', 'permutationMatrix'], fields: ['matrix', 'groups', 'sites', 'species'] },
  model_ii_regression: { options: ['method', 'slope', 'elevation', 'level', 'log'], fields: ['x', 'y'] },
  clr_transform: { options: ['zeros', 'delta'], fields: ['matrix', 'sites', 'species'], list: 'matrix' },
  aitchison_distance: { options: ['zeros', 'delta'], fields: ['matrix', 'sites', 'species'], list: 'matrix' },
  matrix_population: { options: ['seed', 'B', 'level'], fields: ['matrix', 'individuals', 'stages'], list: 'matrix',
    nested: { individuals: ['stage', 'fate', 'offspring'] } },
  cormack_jolly_seber: { options: ['model', 'level'], fields: ['histories', 'frequencies'], list: 'histories' },
  lincoln_petersen: { options: ['level'], fields: ['n1', 'n2', 'm2'] },
  closed_capture: { options: ['models', 'level'], fields: ['histories', 'frequencies'], list: 'histories' },
  selection_gradients: { options: ['quadratic', 'standardise'], fields: ['fitness', 'traits', 'names'] },
  occupancy: { options: ['psi', 'p', 'level'], fields: ['detections', 'siteCovariates', 'surveyCovariates'], list: 'detections' },
  n_mixture: { options: ['K', 'level'], fields: ['counts'], list: 'counts' },
  distance_sampling: { options: ['design', 'key', 'w', 'level'], fields: ['distances', 'transect', 'transects', 'effort'], list: 'distances',
    nested: { transects: ['name', 'effort'] } },
  log_linear: { options: ['model', 'compare'], fields: ['table', 'names', 'factors', 'counts'] },
  lowess: { options: ['frac', 'it'], fields: ['x', 'y'] },
  natural_spline: { options: ['df', 'knots'], fields: ['x', 'y'] },
  mediation: { options: ['seed', 'B', 'level'], fields: ['x', 'm', 'y', 'covariates'] },
  quantile_regression: { options: ['tau', 'level'], fields: ['y', 'x'] },
  beta_regression: { options: ['level'], fields: ['y', 'x'] },
  binding_saturation: { options: ['model', 'level'], fields: ['x', 'y'] },
  binding_competitive: { options: ['level'], fields: ['x', 'y', 'radioligand', 'kd'] },
  binding_association: { options: ['level'], fields: ['x', 'y', 'ligand', 'koff'] },
  binding_dissociation: { options: ['level'], fields: ['x', 'y'] },
  schild: { options: ['level'], fields: ['antagonist', 'doseRatio', 'ec50', 'control'] },
  von_bertalanffy: { options: ['level'], fields: ['x', 'y'] },
  curve_residual_tests: { options: ['level'], fields: ['form', 'x', 'y'] },
  isolation_by_distance: { options: ['dimension', 'B', 'level', 'seed', 'mantel', 'permutations', 'ploidy'], fields: ['genotypes', 'population', 'populations', 'distances', 'coordinates'] },
  genomic_relationship: { options: ['frequencies'], fields: ['genotypes', 'individuals'] },
  gblup: { options: ['h2', 'frequencies'], fields: ['genotypes', 'phenotype', 'individuals'] },
  genotype_pca: { options: ['components', 'frequency'], fields: ['genotypes', 'individuals'] },
  ne_temporal: { options: ['plan', 'level'], fields: ['sample0', 'sampleT', 'generations', 'census'] },
  ne_ld: { options: ['pcrit', 'level'], fields: ['genotypes'], list: 'genotypes' },
  phylogenetic_signal: { options: ['seed', 'permutations'], fields: ['tree', 'species', 'y'] },
  pgls: { options: ['lambda', 'level'], fields: ['tree', 'species', 'y', 'x', 'xNames'] },
  gwas_mixed_model: { options: ['loco', 'threshold', 'kinship'], fields: ['genotypes', 'phenotype', 'covariates', 'chromosome', 'markers', 'individuals'] },
  qtl_mapping: { options: ['step', 'permutations', 'seed', 'alpha'], fields: ['genotypes', 'phenotype', 'chromosome', 'positions', 'markers', 'cross'] },
  home_range: { options: ['method', 'percent', 'bandwidth', 'cells'], fields: ['x', 'y'] },
  sma_groups: { options: ['log', 'alpha'], fields: ['x', 'y', 'group'] },
  independent_contrasts: { options: ['level'], fields: ['tree', 'species', 'y', 'x'] },
  resource_selection: { options: ['availableWeight', 'B', 'seed', 'level'], fields: ['used', 'available', 'names', 'usedAnimal', 'availableAnimal'] },
  isotope_mixing: { options: [], fields: ['isotopes', 'sources', 'mixtures', 'tef'], nested: { sources: ['name', 'values', 'group', 'concentrations', 'tef'] } },
  multiple_t_tests: { options: ['test', 'adjust', 'family', 'alpha'], fields: ['rows'], list: 'rows', nested: { rows: ['name', 'group1', 'group2'] } },
  compact_letters: { options: ['alpha', 'test', 'level'], fields: ['groups', 'pairs'], nested: { pairs: ['a', 'b', 'different', 'p'] } },
  tukey_nonadditivity: { options: [], fields: ['table'] },
  plate_normalise: { options: ['summary'], fields: ['wells'], nested: { wells: ['plate', 'value', 'role'] } },
  standard_curve_interpolation: { options: ['model', 'level', 'lloq', 'uloq', 'responseError'], fields: ['x', 'y', 'unknowns'], nested: { unknowns: ['name', 'values'] } },
  b_score: { options: ['maxIterations', 'tolerance', 'scale'], fields: ['wells'], nested: { wells: ['plate', 'row', 'column', 'value'] } },
  curve_area: { options: ['baseline', 'minHeight', 'level'], fields: ['x', 'y', 'replicates', 'sem', 'sd', 'n'] },
  curve_smooth: { options: ['neighbours'], fields: ['x', 'y'] },
  curve_derivative: { options: ['order'], fields: ['x', 'y'] },
  drug_synergy: { options: ['responseIs'], fields: ['rows'], list: 'rows', nested: { rows: ['doseA', 'doseB', 'response'] } },
  distribution_fit: { options: ['families', 'points'], fields: ['values'], list: 'values' },
  stem_and_leaf: { options: ['lineWidth'], fields: ['values'], list: 'values' },
  symmetry_plot: { options: [], fields: ['values'], list: 'values' },
  spread_versus_level: { options: ['spread', 'quartiles'], fields: ['groups'], list: 'groups', nested: { groups: ['name', 'values'] } },
  multiple_response: { options: ['counted', 'emptyCases'], fields: ['items', 'columns', 'group'], nested: { items: ['name', 'values'], columns: ['name', 'values'] } },
  impossible_values: { options: ['missing', 'listMax', 'outcome'], fields: ['columns', 'rules'],
    nested: { columns: ['name', 'values'], rules: ['column', 'name', 'min', 'max', 'allowed', 'integer', 'characters'] } },
  cfu_count: { options: ['range', 'volume', 'level'], fields: ['plates'], list: 'plates', nested: { plates: ['dilution', 'count', 'volume'] } },
  od_calibration: { options: ['level', 'scale'], fields: ['x', 'y', 'unknowns'], nested: { unknowns: ['name', 'values'] } },
  benchmark_dose: { options: ['bmr', 'level'], fields: ['groups', 'dose', 'response'], nested: { groups: ['dose', 'n', 'affected', 'mean', 'sd'] } },
  rout: { options: ['q'], fields: ['values'], list: 'values' },
  histogram_gauss: { options: [], fields: ['centres', 'counts', 'values', 'edges'] },
  bartlett_box: { options: [], fields: ['groups'], list: 'groups', nested: { groups: ['name', 'values'] } },
  assumption_report: { options: ['alpha'], fields: ['normality', 'spread'], nested: { normality: ['name', 'result'] } },
  brown_forsythe_spread: { options: ['log'], fields: ['groups'], list: 'groups', nested: { groups: ['name', 'values'] } },
  seal_value_rules: { options: [], fields: ['rules', 'outcome'], nested: { rules: ['column', 'name', 'min', 'max', 'allowed', 'integer', 'characters'] } },
  conditional_logistic: { options: ['method', 'level'], fields: ['outcome', 'strata', 'x'] },
  zero_inflated: { options: ['model', 'level'], fields: ['y', 'x', 'xZero'] },
  hurdle_poisson: { options: ['level'], fields: ['y', 'x', 'xZero'] },
  penalised_regression: { options: ['alpha', 'lambda', 'nLambda', 'lambdaMinRatio', 'folds', 'foldIds', 'seed'], fields: ['y', 'x'] },
  pc_regression: { options: ['components', 'folds', 'foldIds', 'seed', 'maxComponents'], fields: ['y', 'x'] },
  iv_2sls: { options: ['level'], fields: ['y', 'endogenous', 'instruments', 'exogenous'] },
  regression_discontinuity: { options: ['cutoff', 'bandwidth', 'level'], fields: ['x', 'y'] },
  prediction_performance: { options: ['level', 'groups', 'knots'], fields: ['outcome', 'risk'] },
  stability_statistics: { options: [], fields: ['genotype', 'environment', 'y'] },
  dispersion_effects: { options: ['location', 'dispersion'], fields: ['design', 'names', 'y'] },
  williams_trend: { options: ['direction', 'level', 'B', 'seed'], fields: ['groups'], list: 'groups', nested: { groups: ['name', 'values'] } },
  shirley_williams: { options: ['direction', 'level', 'B', 'seed'], fields: ['groups'], list: 'groups', nested: { groups: ['name', 'values'] } },
  survey_estimate: { options: ['estimate', 'lonely', 'level', 'replicateType', 'rho', 'df'], fields: ['y', 'weights', 'strata', 'clusters', 'fpc', 'domain', 'replicates', 'replicateStrata'] },
  synthetic_control: { options: ['placebo', 'outcomePredictors'], fields: ['units', 'outcomes', 'treated', 'prePeriods', 'periods', 'covariates'] },
  gam: { options: ['k', 'method', 'level'], fields: ['y', 'x', 'linear'], nested: { linear: ['name', 'values'] } },
  mixture_design: { options: [], fields: ['q', 'design', 'degree', 'centroid', 'lower', 'names'] },
  mixture_fit: { options: ['model', 'level'], fields: ['x', 'y'] },
  robust_parameter_design: { options: ['snr', 'level'], fields: ['factors', 'y'] },
  d_optimal_design: { options: [], fields: ['factors', 'candidates', 'runs', 'model', 'terms', 'starts', 'seed'] },
  definitive_screening_design: { options: [], fields: ['m', 'fakeFactors', 'names', 'method', 'seed', 'starts'] },
  definitive_screening_fit: { options: ['terms', 'level'], fields: ['factors', 'y'] },
  alpha_design: { options: [], fields: ['v', 'k', 'r', 'seed', 'randomise', 'searches'] },
  augmented_design: { options: [], fields: ['checks', 'entries', 'blocks', 'seed'] },
  incomplete_block_analysis: { options: ['blocks', 'level'], fields: ['y', 'treatment', 'block', 'replicate'] },
  augmented_analysis: { options: ['checks', 'level'], fields: ['y', 'treatment', 'block'] },
  p_rep_design: { options: [], fields: ['entries', 'fraction', 'replicated', 'checks', 'blocks', 'seed'] },
  ammi: { options: ['axes'], fields: ['genotype', 'environment', 'y', 'replicate'] },
  gge_biplot: { options: ['scaling', 'partition'], fields: ['genotype', 'environment', 'y', 'replicate'] },
  finlay_wilkinson: { options: ['log', 'level'], fields: ['genotype', 'environment', 'y', 'replicate'] },
  waasb: { options: ['weightResponse', 'higherIsBetter', 'axes'], fields: ['genotype', 'environment', 'y', 'replicate'] },
  fa_model: { options: ['factors'], fields: ['genotype', 'environment', 'y', 'replicate'] },
  extreme_vertices_design: { options: [], fields: ['lower', 'upper', 'names', 'faceCentroids', 'overallCentroid'] },
  mixture_process_design: { options: [], fields: ['mixture', 'process'] },
  mixture_process_fit: { options: ['mixtureModel', 'processModel', 'level'], fields: ['x', 'z', 'y'] },
  mixture_response_trace: { options: ['model', 'direction', 'reference', 'points'], fields: ['x', 'y'] },
  dynamic_taguchi: { options: ['model'], fields: ['factors', 'signal', 'y'] },
  optimal_design: { options: [], fields: ['criterion', 'factors', 'candidates', 'runs', 'model', 'terms', 'starts', 'seed'] },
  conjoint: { options: ['level'], fields: ['ratings', 'attributes', 'respondent'] },
  washout_check: { options: ['first', 'log', 'level'], fields: ['groups'], list: 'groups', nested: { groups: ['name', 'values'] } },
  co_primary: { options: ['alpha'], fields: ['p', 'effect', 'correlation', 'n', 'power'] },
  graphical_procedure: { options: ['alpha'], fields: ['p', 'weights', 'transitions'] },
  gatekeeping: { options: ['alpha', 'kind', 'gamma'], fields: ['families'], list: 'families' },
  anom: { options: ['alpha'], fields: ['groups'], list: 'groups', nested: { groups: ['name', 'values'] } },
  anom_proportions: { options: ['alpha'], fields: ['groups'], list: 'groups', nested: { groups: ['name', 'n', 'events'] } },
  glmm: { options: ['family', 'nAGQ', 'level', 'ddf'], fields: ['y', 'trials', 'offset', 'x', 'factors', 'groups', 'slope', 'nested'] },
  maihda: { options: ['outcome', 'nAGQ', 'level'], fields: ['y', 'strata'] },
  on_farm_trial: { options: ['control', 'better', 'level'], fields: ['y', 'treatment', 'farm'] },
  one_way_factorial_check: { options: [], fields: ['groups', 'columns'], list: 'groups' },
  unit_averaging_check: { options: ['plan'], fields: ['unit', 'group', 'within'] },
  natural_response: { options: ['link', 'scale', 'natural', 'p', 'level', 'heterogeneity'], fields: ['dose', 'n', 'responders'] },
  ordinal_scale: { options: ['link', 'levels', 'level'], fields: ['y', 'x', 'factors', 'scale'] },
  distance_correlation: { options: ['permutations', 'seed'], fields: ['x', 'y'] },
  gme_regression: { options: ['support', 'points', 'errorSigma', 'level'], fields: ['y', 'x'] },
  interaction_interval: { options: ['outcome', 'level', 'at', 'reference', 'groupReference'], fields: ['y', 'x', 'group', 'moderator', 'covariates'] },
  mediation_parallel: { options: ['seed', 'B', 'level'], fields: ['x', 'm', 'y', 'covariates'] },
  moderated_mediation: { options: ['seed', 'B', 'level', 'at'], fields: ['x', 'w', 'm', 'y', 'covariates'] },
  iv_gmm: { options: ['level'], fields: ['y', 'endogenous', 'instruments', 'exogenous'] },
  adjustment_sets: { options: [], fields: ['arrows', 'exposure', 'outcome', 'latent', 'adjust'] },
  user_equation_fit: { options: ['starts', 'level'], fields: ['equation', 'x', 'y'] },
  curve_poisson: { options: ['level'], fields: ['form', 'x', 'y', 'exposure'] },
  curve_robust: { options: ['q', 'level'], fields: ['form', 'x', 'y'] },
  survey_regression: { options: ['model', 'lonely', 'level', 'replicateType', 'rho', 'df'], fields: ['y', 'x', 'weights', 'strata', 'clusters', 'fpc', 'replicates', 'replicateStrata'] },
  diagnostic_accuracy: { options: ['interval', 'level', 'prevalence'], fields: ['tp', 'fp', 'fn', 'tn'] },
  inconclusive_range: { options: ['positive', 'direction', 'validity'], fields: ['score', 'outcome'] },
  prediction_validation: { options: ['B', 'seed'], fields: ['outcome', 'predictors'] },
  dose_biphasic: { options: ['level'], fields: ['x', 'y'] },
  dose_bell: { options: ['level'], fields: ['x', 'y'] },
  operational_model: { options: ['em', 'level'], fields: ['curves'], nested: { curves: ['name', 'x', 'y'] } },
  conjoint_amce: { options: ['level', 'baselines', 'restricted'], fields: ['outcome', 'attributes', 'respondent'] },
  mediation_serial: { options: ['seed', 'B', 'level'], fields: ['x', 'm', 'y', 'covariates'] },
  moderated_mediation_second: { options: ['seed', 'B', 'level', 'at'], fields: ['x', 'w', 'm', 'y', 'covariates'] },
  trend_contrasts: { options: ['scores', 'maxDegree', 'level'], fields: ['groups'], list: 'groups', nested: { groups: ['name', 'values'] } },
  lm_robust: { options: ['type', 'level'], fields: ['y', 'x', 'cluster'] },
  lm_weighted: { options: ['level'], fields: ['y', 'x', 'weights'] },
  vif: { options: [], fields: ['x'] },
  events_per_predictor: { options: [], fields: ['outcome', 'x'] },
  firth_logistic: { options: ['level'], fields: ['y', 'x'] },
  multinomial_logistic: { options: ['reference', 'level'], fields: ['y', 'x'] },
  glm_family: { options: ['family', 'link', 'level'], fields: ['y', 'x', 'trials'] },
};
// the refusal for the first option, field or nested key not taken, or null
function r634p2Check(id, input, opt) {
  const t = R634P2_TAKES[id], o = b6rec(opt);
  for (const k of Object.keys(o)) if (!t.options.includes(k)) return rNo(id, 'option_not_taken', 'option', k);
  for (const [name, keys] of Object.entries(t.optionsNested || {})) if (rPlain(o[name]))
    for (const k of Object.keys(o[name])) if (!keys.includes(k)) return rNo(id, 'option_not_taken', 'option', name + '.' + k);
  const q = t.list && B10_ISLIST(input) ? { [t.list]: input } : input;
  if (!rPlain(q)) return null;
  for (const k of Object.keys(q)) if (!t.fields.includes(k)) return rNo(id, 'field_not_taken', 'field', k);
  for (const [path, keys] of Object.entries(t.nested || {})) {
    const v = q[path];
    for (const rec of B10_ISLIST(v) ? v : [v]) if (rPlain(rec))
      for (const k of Object.keys(rec)) if (!keys.includes(k)) return rNo(id, 'field_not_taken', 'field', path + '.' + k);
  }
  return null;
}
const r634p2 = (id, f) => (input, opt) => {
  const no = r634p2Check(id, input, opt);
  if (no) return no;
  const r = f(input, b6rec(opt)), out = { ok: true };
  for (const [k, v] of Object.entries(r)) if (typeof v !== 'function') out[k] = v;
  return { ...out, analysis: id };
};
// the generators: the seed given with the data or as an option (the data win); without one the file refuses (bad_seed), as generate.
// Only the fields the file takes are passed on (each read here, so an input whose reads throw is a fault, as for every other part).
const r2seed = (id, input, opt) => b6with(b6with({}, opt, ['seed']), b6rec(input), R634P2_TAKES[id].fields);
const R634P2 = {
  dixon: async o => { const [, m] = await Promise.all([b6load(o), import('./dixon.mjs')]);
    return { dixonRatio: r634p2('dixon_ratio', (input, opt) => m.dixonRatio(input, opt)) }; },
  // the step-down trend test draws a Monte Carlo P value when values are tied; noec.mjs alone would then use seed 1: here such a
  // result without a stated seed (options.trend.seed) is refused (seed_needed), as omega_interval and factor_analysis
  noec: async o => { const [, N] = await Promise.all([b6load(o), import('./noec.mjs').then(m => m.load(o))]);
    // a stated seed must be a whole number 0 to 2^32 - 1 (bad_seed) whether or not a step draws; a result that drew carries its seed
    return { noec: r634p2('noec', (input, opt) => { const tr = b6rec(opt.trend), stated = tr.seed !== undefined && tr.seed !== null;
      if (stated && !seedOk(tr.seed)) return { ok: false, reason: 'bad_seed' };
      const r = N.noec(rList(input, 'groups'), opt);
      if (!(r.ok && Array.isArray(r.steps) && r.steps.some(s => s.pMethod === 'montecarlo'))) return r;
      return stated ? { ...r, seed: tr.seed } : { ok: false, reason: 'seed_needed' }; }) }; },
  clusterg: async o => { const [, m] = await Promise.all([b6load(o), import('./clusterg.mjs')]);
    return { clusterG: r634p2('cluster_hedges_g', (input, opt) => m.clusterG(input, opt)), coxIndex: r634p2('cox_index', (input, opt) => m.coxIndex(input, opt)) }; },
  allelicrich: async o => { const [, m] = await Promise.all([b6load(o), import('./allelicrich.mjs')]);
    return { allelicRichness: r634p2('allelic_richness', (input, opt) => { const q = b6rec(input);
      return m.allelicRichness(q.genotypes, q.population, b6with(opt, q, ['individual', 'loci'])); }) }; },
  genorm: async o => { const [, m] = await Promise.all([b6load(o), import('./genorm.mjs')]), G = m.createGenorm();
    return { stability: r634p2('qpcr_genorm', input => G.stability(input)) }; },
  generators26: async o => { const [{ boost }, n, c, s] = await Promise.all([b6load(o), import('../resampling/generatenested.mjs'), import('../resampling/generatecorrelated.mjs'), import('../resampling/generatesurvival.mjs')]);
    const N = n.createGenerateNested({ dist: boost }), C = c.createGenerateCorrelated({ dist: boost }), S = s.createGenerateSurvival();
    const gen = (id, f) => r634p2(id, (input, opt) => f(r2seed(id, input, opt)));
    return { generateNested: gen('generate_nested', N.generateNested), generateRepeated: gen('generate_repeated', N.generateRepeated),
      generateCorrelated: gen('generate_correlated', C.generateCorrelated), generateCorrelatedBinary: gen('generate_correlated_binary', C.generateCorrelatedBinary),
      generateSurvival: gen('generate_survival', S.generateSurvival) }; },
};
// Each part's loader; one that fails lists its ids in `unavailable` and they return internal_error (detail `load_failed: ...`).
// Job stats-a (28 Nov 2026): rows 6.5 (rank-biserial correlation, Cliff's delta) and 10.25 (a fitted curve parameter against a
// stated value). Each door refuses what it cannot read with a reason; nothing is thrown.
// Options that are not an object are refused in load() (as the blocks of ten); an option none of these doors reads is refused
// here by name (a misspelt option is never dropped).
const STATSA_IDS = ['rankbiserial', 'cliffdelta', 'rankbiserialpaired', 'curve-parameter-test', 'brunnermunzel'];
const STATSA = {
  rankeffect: async o => { const [{ dist }, S, R, Un] = await Promise.all([b6load(o), import('./superiority.mjs'), import('./results.mjs'), import('./units.mjs')]);
    const num = v => typeof v === 'number' && Number.isFinite(v), no = (id, reason, more = {}) => ({ ok: false, analysis: id, reason, ...more });
    const lists = (id, groups) => (!Array.isArray(groups) || groups.length !== 2 ? no(id, 'wrong_number_of_groups')
      : groups.some(g => !g || !Array.isArray(g.values) || g.values.some(v => !num(v))) ? no(id, 'values_not_numbers') : null);
    const asked = (id, o2, methods) => { const q = b6rec(o2);
      const extra = Object.keys(q).find(k => !['level', 'method', 'duplicates', 'holder', 'holders'].includes(k) && !['holder', 'holders'].includes(k.toLowerCase()));
      if (extra !== undefined) return { bad: no(id, 'bad-option', { option: extra.slice(0, MAX_DETAIL) }) };
      if (q.level !== undefined && !(num(q.level) && q.level > 0 && q.level < 1)) return { bad: no(id, 'bad-option', { option: 'level' }) };
      if (q.method !== undefined && !methods.includes(q.method)) return { bad: no(id, 'bad-option', { option: 'method', allowed: methods }) };
      return { level: q.level === undefined ? 0.95 : q.level, ...(q.method === undefined ? {} : { method: q.method }) }; };
    // two independent groups: the effect is group 2 against group 1 (of: [1, 0]), as mannwhitney; ties count half
    const two = (id, kind, other) => R.unitDoor(id, (groups, o2) => {
      const bad = lists(id, groups); if (bad) return bad;
      const q = asked(id, o2, S.RANK_METHODS); if (q.bad) return q.bad;
      const [a, b] = groups.map(g => g.values);
      if (!a.length || !b.length) return no(id, 'empty_group');
      const r = S.rankBiserial(b, a, q, dist), ps = S.superiorityInterval(b, a, { level: q.level }, dist);
      return { ok: true, analysis: id, groups: groups.map(g => ({ name: g.name, n: g.values.length })),
        effect: { kind, alsoKnownAs: other, ...r, of: [1, 0], ties: 'count_half' },
        superiority: { estimate: ps.estimate, ci: ps.ci, level: ps.level, method: ps.method, of: [1, 0], ties: 'count_half', ...(ps.validation ? { validation: ps.validation } : {}), ...(ps.reason ? { reason: ps.reason } : {}) },
        counts: { byGroup: groups.map(g => g.values.length), total: a.length + b.length, unit: 'unit' } };
    });
    // matched pairs: the differences are group 2 minus group 1, pair by pair; `holders` (one label per pair, with the data or in the
    // options) says which unit each pair belongs to: several pairs of one unit are refused, or averaged on request (units.mjs)
    const paired = (groups, o2) => { const id = 'rank_biserial_paired';
      const bad = lists(id, groups); if (bad) return bad;
      const q = asked(id, o2, S.PAIRED_METHODS); if (q.bad) return q.bad;
      const n = groups[0].values.length;
      if (groups[1].values.length !== n) return no(id, 'unequal_lengths');
      if (!n) return no(id, 'empty_group');
      const H = Un.holdersOf(b6rec(o2), ...groups); if (H.reason) return no(id, H.reason);
      if (H.holders !== undefined && (!B10_ISLIST(H.holders) || H.holders.length !== n)) return no(id, 'holders_length_differs');
      const U = Un.unitRows(H.holders === undefined ? undefined : Array.from(H.holders), b6rec(o2).duplicates, groups.map(g => ({ values: g.values, how: 'mean' })));
      if (U.reason) return no(id, U.reason, Object.fromEntries(Object.entries(U).filter(([k]) => k !== 'reason')));
      const d = U.cols[1].map((v, i) => v - U.cols[0][i]), r = S.rankBiserialPaired(d, q, dist);
      if (r.n === 0) return no(id, 'all_differences_zero', { counts: { pairs: d.length, used: 0 } });
      const { n: used, zeros, tPlus, tMinus, ...effect } = r;
      return { ok: true, analysis: id, groups: groups.map((g, i) => ({ name: g.name, n: U.cols[i].length })),   // n: units (after averaging), never rows
        effect: { kind: 'rank_biserial_matched_pairs', ...effect, of: [1, 0], ties: 'midrank', zerosDropped: zeros },
        signedRanks: { positive: tPlus, negative: tMinus },
        counts: { pairs: d.length, used, unit: 'pair' }, units: U.units, warnings: [...(r.caution ? [r.caution] : []), ...U.warnings] };
    };
    // the Brunner-Munzel test (row 2.15): theta = P(group 2 > group 1) + P(tie) / 2 against 1/2, its t interval and df (superiority.mjs)
    const brunnerMunzel = R.unitDoor('brunner_munzel', (groups, o2) => { const id = 'brunner_munzel';
      const bad = lists(id, groups); if (bad) return bad;
      const q = asked(id, o2, ['brunner_munzel_t']); if (q.bad) return q.bad;
      const [a, b] = groups.map(g => g.values), counts = { byGroup: [a.length, b.length], total: a.length + b.length, unit: 'unit' };
      if (a.length < 2 || b.length < 2) return no(id, 'fewer_than_2_units', { resultClass: 'C7', counts });
      const r = S.brunnerMunzelTest(b, a, { level: q.level }, dist);
      if (!r.ci) return no(id, r.reason, { estimate: r.estimate, counts });
      return { ok: true, analysis: id, groups: groups.map(g => ({ name: g.name, n: g.values.length })),
        effect: { kind: 'probability_of_superiority', estimate: r.estimate, ci: r.ci, level: r.level, se: r.se, df: r.df, method: 'brunner_munzel_t', of: [1, 0], ties: 'count_half' },
        test: { statistic: 't', value: r.statistic, df: r.df, sided: 'two', alpha: 0.05, ...R.pDisplay(r.p) }, counts, warnings: [] };
    });
    return { rankBiserial: two('rank_biserial', 'rank_biserial', 'cliff_delta'), cliffDelta: two('cliff_delta', 'cliff_delta', 'rank_biserial'), rankBiserialPaired: paired, brunnerMunzel }; },
  paramtest: async o => { const [{ la }, nd, nM] = await Promise.all([b6load(o), import('../nls/boost-dist.mjs').then(d => d.loadDist(o.distBytes)), import('../nls/nls.mjs')]);
    const nls = nM.createNls({ la, ...nd }), id = 'curve-parameter-test', snake = t => String(t).replace(/[A-Z]/g, c => '_' + c.toLowerCase());
    // the curve is fitted here from { model, x, y }; a fit object from the page is never trusted
    return { test: (input, opt) => { const q = b6rec(input), { fit: fo, ...rest } = b6rec(opt);
      if (q.model === undefined) return { ok: false, analysis: id, reason: 'model_needed' };
      if (typeof q.parameter !== 'string') return { ok: false, analysis: id, reason: 'parameter_needed' };
      if (q.value === undefined || q.value === null) return { ok: false, analysis: id, reason: 'value_needed' };
      const extra = Object.keys(rest).find(k => !['level', 'duplicates', 'holder', 'holders'].includes(k) && !['holder', 'holders'].includes(k.toLowerCase()));
      if (extra !== undefined) return { ok: false, analysis: id, reason: 'bad-option', option: extra.slice(0, MAX_DETAIL) };
      if (fo !== undefined && (fo === null || typeof fo !== 'object' || Array.isArray(fo))) return { ok: false, analysis: id, reason: 'bad-option', option: 'fit' };
      const U = curveUnits(id, q, opt, fo); if (U.bad) return U.bad;
      let f;
      try { f = nls.fit(q.model, U.x, U.y, fo === undefined ? {} : fo); } catch (e) { return { ok: false, analysis: id, reason: 'fit_failed', detail: String(e && e.message || e).slice(0, MAX_DETAIL) }; }
      if (!f || f.status !== 'ok') return { ok: false, analysis: id, reason: 'fit_failed', detail: String((f && f.reason) || 'failed').slice(0, MAX_DETAIL) };
      const r = nls.testParameter(f, q.parameter, q.value, rest.level === undefined ? {} : { level: rest.level });
      if (r.status !== 'ok') { const { status, reason, ...more } = r; return { ok: false, analysis: id, reason: reason === 'badOptions' ? 'bad-option' : snake(reason), ...(reason === 'badOptions' ? { option: 'level' } : {}), ...(reason === 'unknownParameter' ? { parameters: Object.keys(f.se) } : {}), ...more }; }
      const { status, ...out } = r;
      return { ok: true, analysis: id, model: typeof q.model === 'string' ? q.model : null, ...out, n: f.n, rss: f.rss, ...(U.units ? { units: U.units } : {}), warnings: U.warnings }; } }; },
};

// statistics batches (8 Dec 2026): as r634p2, and a success result holding Infinity or NaN anywhere (depth 8) is refused
// as value_out_of_range (review of batch 3: overflow at extreme inputs must not reach the page as a number).
const sbFinite = v => { const go = (x, d) => { if (typeof x === 'number') return Number.isFinite(x); if (d > 8 || x === null || typeof x !== 'object') return true;
  if (Array.isArray(x)) { for (let i = 0; i < x.length; i++) if (!go(x[i], d + 1)) return false; return true; }
  for (const k of Object.keys(x)) if (!go(x[k], d + 1)) return false; return true; }; return go(v, 0); };
const sb = (id, f) => { const g = r634p2(id, f); return (input, opt) => { const r = g(input, opt); return r && r.ok && !sbFinite(r) ? { ok: false, analysis: id, reason: 'value_out_of_range' } : r; }; };
// statistics batch 1 (8 Dec 2026): seven files, one part; refusals and option checks as register 634P-2.
const SB1 = {
  sb1: async o => { const [{ dist }, rs, mo, au, ld, ev, pq, sy] = await Promise.all([b6load(o), import('./ratiostats.mjs'), import('./moses.mjs'), import('./audps.mjs'),
    import('./lmdiag.mjs'), import('./evalue.mjs'), import('./platequality.mjs'), import('./symmetry.mjs')]);
    const M = mo.createMoses({ dist }), L = ld.createLmDiag({ dist }), P = pq.createPlateQuality({ dist }), Y = sy.createSymmetry({ dist });
    return { ratioStats: sb('ratio_statistics', input => rs.ratioStats(input)), moses: sb('moses', (input, opt) => M.moses(input, opt)),
      waldWolfowitz: sb('wald_wolfowitz', input => M.waldWolfowitz(input)), audps: sb('audps', (input, opt) => au.audps(input, opt)),
      residualChecks: sb('residual_checks', input => L.residualChecks(input)), eValue: sb('e_value', (input, opt) => ev.eValue(input, opt)),
      plateQuality: sb('plate_quality', (input, opt) => P.plateQuality(input, opt)), symmetry: sb('symmetry', input => Y.symmetry(input)) }; },
};
// statistics batch 3 (8 Dec 2026): six files, one part; as batch 1.
const SB3 = {
  sb3: async o => { const [{ dist, boost }, te, bc, cc, mp, dc, re] = await Promise.all([b6load(o), import('./typicalerror.mjs'), import('./boxcox.mjs'),
    import('./cellcounts.mjs'), import('./mpn.mjs'), import('./decisioncurve.mjs'), import('./reri.mjs')]);
    const T = te.createTypicalError({ dist, boost }), B = bc.createBoxCox({ boost }), C = cc.createCellCounts({ dist }), M = mp.createMpn({ dist }), R = re.createReri({ dist });
    return { typicalError: sb('typical_error', (input, opt) => T.typicalError(input, opt)), boxCox: sb('box_cox', (input, opt) => B.boxCox(input, opt)),
      cellCounts: sb('cell_counts', (input, opt) => C.cellCounts(input, opt)), mpn: sb('mpn', (input, opt) => M.mpn(input, opt)),
      decisionCurve: sb('decision_curve', (input, opt) => dc.decisionCurve(input, opt)), reri: sb('reri', (input, opt) => R.reri(input, opt)) }; },
};
// statistics batch 5 (8 Dec 2026): five files, one part; as batch 1.
const SB5 = {
  sb5: async o => { const [{ boost }, mv, hm, lt, tr, t1, dc] = await Promise.all([b6load(o), import('../distributions/module/tally_mvt.mjs'), import('./hsumcb.mjs'),
    import('./lifetable.mjs'), import('./transforms.mjs'), import('./table1.mjs'), import('./datachecks.mjs')]);
    const dist = (await b6load(o)).dist, H = hm.createHsuMcb({ dist, mvt: mv.create(boost) }), D = dc.createDataChecks({ dist });
    return { hsuMcb: sb('hsu_mcb', (input, opt) => H.hsuMcb(input, opt)), lifeTable: sb('life_table', input => lt.lifeTable(input)),
      summaries: sb('row_column_summaries', input => tr.summaries(input)), fractionOfTotal: sb('fraction_of_total', (input, opt) => tr.fractionOfTotal(input, opt)),
      normalise: sb('normalise_columns', (input, opt) => tr.normalise(input, opt)), removeBaseline: sb('remove_baseline', (input, opt) => tr.removeBaseline(input, opt)),
      transform: sb('transform_columns', (input, opt) => tr.transform(input, opt)), linearise: sb('linearise', (input, opt) => tr.linearise(input, opt)),
      table1: sb('table_1', (input, opt) => t1.table1(input, opt)), dataChecks: sb('data_checks', (input, opt) => D.dataChecks(input, opt)) }; },
};
// statistics batch 6 (8 Dec 2026): regression extras, five files, one part; as batch 1.
const SB6 = {
  sb6: async o => { const [{ la, dist }, gl, ll, sm, md, qr, br] = await Promise.all([b6load(o), import('../glm/glm.mjs'), import('./loglinear.mjs'),
    import('./smooth.mjs'), import('./mediation.mjs'), import('./quantreg.mjs'), import('./betareg.mjs')]);
    const L = ll.createLogLinear({ glm: gl.createGlm({ la, dist }), dist }), S = sm.createSmooth(), M = md.createMediation({ dist }), Q = qr.createQuantReg({ dist }), Bt = br.createBetaReg({ dist });
    return { logLinear: sb('log_linear', (input, opt) => L.logLinear(input, opt)), lowess: sb('lowess', (input, opt) => S.lowess(input, opt)),
      naturalSpline: sb('natural_spline', (input, opt) => S.naturalSpline(input, opt)), mediation: sb('mediation', (input, opt) => M.mediation(input, opt)),
      quantReg: sb('quantile_regression', (input, opt) => Q.quantReg(input, opt)), betaReg: sb('beta_regression', (input, opt) => Bt.betaReg(input, opt)) }; },
};
// statistics batch 2 (8 Dec 2026): population genetics; refusals and option checks as register 634P-2.
const SB2 = {
  sb2: async o => { const [{ dist }, lk, sq, gq] = await Promise.all([b6load(o), import('./linkage.mjs'), import('./seqstats.mjs'), import('./genoqc.mjs')]);
    const K = lk.createLinkage({ dist }), Q = sq.createSeqStats();
    return { linkageDisequilibrium: sb('linkage_disequilibrium', input => K.linkageDisequilibrium(input)),
      ldPruning: sb('ld_pruning', (input, opt) => K.ldPruning(input, opt)),
      sequenceDiversity: sb('sequence_diversity', input => Q.sequenceDiversity(input)), neutralityTests: sb('neutrality_tests', input => Q.neutralityTests(input)),
      genotypeQc: sb('genotype_qc', (input, opt) => gq.genotypeQc(input, opt)) }; },
};
// statistics batch 7 (8 Dec 2026): ecology; as batch 1.
const SB7 = {
  sb7: async o => { const [{ dist }, ri, bd, cm, m2, co] = await Promise.all([b6load(o), import('./richness.mjs'), import('./betadiv.mjs'), import('./community.mjs'), import('./modelii.mjs'), import('./compositional.mjs')]);
    const Ri = ri.createRichness({ dist }), Bd = bd.createBetaDiversity(), Cm = cm.createCommunity(), M2 = m2.createModelII({ dist }), Co = co.createCompositional();
    return { richness: sb('richness_estimators', (input, opt) => Ri.richness(input, opt)),
      betaDiversity: sb('beta_diversity', input => Bd.betaDiversity(input)), anosim: sb('anosim', (input, opt) => Cm.anosim(input, opt)),
      simper: sb('simper', input => Cm.simper(input)), indicatorSpecies: sb('indicator_species', (input, opt) => Cm.indicatorSpecies(input, opt)),
      modelII: sb('model_ii_regression', (input, opt) => M2.modelII(input, opt)), clr: sb('clr_transform', (input, opt) => Co.clr(input, opt)),
      aitchison: sb('aitchison_distance', (input, opt) => Co.aitchison(input, opt)) }; },
};
// statistics batch 4 (8 Dec 2026): curves, one part; as batch 1. The fits are the nonlinear least squares through ../nls/forms.mjs.
const SB4 = {
  sb4: async o => { const [{ la }, nd, nM, fm, cv] = await Promise.all([b6load(o), import('../nls/boost-dist.mjs').then(d => d.loadDist(o.distBytes)), import('../nls/nls.mjs'),
    import('../nls/forms.mjs'), import('./curves4.mjs')]);
    const C = cv.createCurves4({ forms: fm.createForms({ nls: nM.createNls({ la, ...nd }), dist: nd }), dist: nd });
    const w = (id, f) => sb(id, (input, opt) => f(input, opt));
    return { bindingSaturation: w('binding_saturation', C.bindingSaturation), bindingCompetitive: w('binding_competitive', C.bindingCompetitive),
      bindingAssociation: w('binding_association', C.bindingAssociation), bindingDissociation: w('binding_dissociation', C.bindingDissociation),
      schild: w('schild', C.schild), vonBertalanffy: w('von_bertalanffy', C.vonBertalanffy), curveResidualTests: w('curve_residual_tests', C.curveResidualTests) }; },
};
// statistics batch 10 (8 Dec 2026): population genetics and comparative methods; as batch 1.
const SB10 = {
  sb10: async o => { const [{ boost, dist }, ib, gr, ps, ne, ph] = await Promise.all([b6load(o), import('./ibd.mjs'), import('./grm.mjs'), import('./popstructure.mjs'), import('./ne.mjs'), import('./phylo.mjs')]);
    const Ne = ne.createNe({ boost }), Ph = ph.createPhylo({ dist });
    return { isolationByDistance: sb('isolation_by_distance', (input, opt) => ib.isolationByDistance(input, opt)),
      genomicRelationship: sb('genomic_relationship', (input, opt) => gr.genomicRelationship(input, opt)), gblup: sb('gblup', (input, opt) => gr.gblup(input, opt)),
      genotypePca: sb('genotype_pca', (input, opt) => ps.genotypePca(input, opt)),
      neTemporal: sb('ne_temporal', (input, opt) => Ne.neTemporal(input, opt)), neLd: sb('ne_ld', (input, opt) => Ne.neLd(input, opt)),
      phylogeneticSignal: sb('phylogenetic_signal', (input, opt) => Ph.phylogeneticSignal(input, opt)), pgls: sb('pgls', (input, opt) => Ph.pgls(input, opt)) }; },
};
// statistics batch 9 (8 Dec 2026): population ecology; as batch 1. The likelihood fits use ./mlkit.mjs.
const SB9 = {
  sb9: async o => { const [{ dist }, mp, mr, cc, oc, nm, ds] = await Promise.all([b6load(o), import('./matrixpop.mjs'), import('./markrecap.mjs'), import('./closedcap.mjs'),
      import('./occupancy.mjs'), import('./nmixture.mjs'), import('./distance.mjs')]);
    const Mp = mp.createMatrixPop(), Mr = mr.createMarkRecap({ dist }), Cc = cc.createClosedCapture({ dist }), Oc = oc.createOccupancy({ dist }), Nm = nm.createNMixture({ dist }), Ds = ds.createDistance({ dist });
    return { matrixPopulation: sb('matrix_population', (input, opt) => Mp.matrixPopulation(input, opt)),
      cjs: sb('cormack_jolly_seber', (input, opt) => Mr.cjs(input, opt)), lincolnPetersen: sb('lincoln_petersen', (input, opt) => Mr.lincolnPetersen(input, opt)),
      closedCapture: sb('closed_capture', (input, opt) => Cc.closedCapture(input, opt)), selectionGradients: sb('selection_gradients', (input, opt) => Cc.selectionGradients(input, opt)),
      occupancy: sb('occupancy', (input, opt) => Oc.occupancy(input, opt)), nMixture: sb('n_mixture', (input, opt) => Nm.nMixture(input, opt)),
      distanceSampling: sb('distance_sampling', (input, opt) => Ds.distanceSampling(input, opt)) }; },
};
// statistics batch 8 (8 Dec 2026): lab and plate rows, one part; as batch 1.
const SB8 = {
  sb8: async o => { const [{ dist, la }, nd, nM, mt, p8, cc, sy] = await Promise.all([b6load(o), import('../nls/boost-dist.mjs').then(d => d.loadDist(o.distBytes)),
    import('../nls/nls.mjs'), import('./multit.mjs'), import('./plate8.mjs'), import('./curvecalc.mjs'), import('./synergy.mjs')]);
    const T = mt.createMultiT({ dist }), nls = nM.createNls({ la, ...nd }), P = p8.createPlate8({ nls, dist: nd }), C = cc.createCurveCalc({ dist }), Y = sy.createSynergy({ nls });
    const w = (id, f) => sb(id, (input, opt) => f(input, opt));
    return { multipleT: sb('multiple_t_tests', (input, opt) => T.multipleT(input, opt)), compactLetters: sb('compact_letters', (input, opt) => T.compactLetters(input, opt)),
      tukeyNonadditivity: sb('tukey_nonadditivity', input => T.tukeyNonadditivity(input)),
      plateNormalise: w('plate_normalise', P.plateNormalise), standardCurve: w('standard_curve_interpolation', P.standardCurve), bScore: w('b_score', P.bScore),
      curveArea: w('curve_area', C.curveArea), curveSmooth: w('curve_smooth', C.curveSmooth), curveDerivative: w('curve_derivative', C.curveDerivative),
      drugSynergy: w('drug_synergy', Y.drugSynergy) }; },
};
// statistics batch 13 (8 Dec 2026): ecology and population genetics; as batch 1.
const SB13 = {
  sb13: async o => { const [{ dist, la }, gw, ql, im, gl, hr, m2, ph] = await Promise.all([b6load(o), import('./gwas.mjs'), import('./qtl.mjs'), import('./isotopemix.mjs'),
      import('../glm/glm.mjs'), import('./homerange.mjs'), import('./modelii.mjs'), import('./phylo.mjs')]);
    const Gw = gw.createGwas({ dist }), Ql = ql.createQtl({ dist }), Hr = hr.createHomeRange({ glm: gl.createGlm({ la, dist }), dist }), M2 = m2.createModelII({ dist }), Ph = ph.createPhylo({ dist });
    return { gwas: sb('gwas_mixed_model', (input, opt) => Gw.gwas(input, opt)), qtlScan: sb('qtl_mapping', (input, opt) => Ql.qtlScan(input, opt)),
      isotopeMixing: sb('isotope_mixing', (input, opt) => im.isotopeMixing(input, opt)),
      homeRange: sb('home_range', (input, opt) => Hr.homeRange(input, opt)), resourceSelection: sb('resource_selection', (input, opt) => Hr.resourceSelection(input, opt)),
      smaGroups: sb('sma_groups', (input, opt) => M2.smaGroups(input, opt)),
      independentContrasts: sb('independent_contrasts', (input, opt) => Ph.independentContrasts(input, opt)) }; },
};
// statistics batch 12 (8 Dec 2026): describing data and lab calibration, one part; as batch 1.
const SB12 = {
  sb12: async o => { const [{ boost, dist }, df, sl, sv, mr, vr, cf, bm] = await Promise.all([b6load(o), import('./distfit.mjs'), import('./stemleaf.mjs'), import('./spreadlevel.mjs'),
    import('./multresponse.mjs'), import('./valuerules.mjs'), import('./cfu.mjs'), import('./bmd.mjs')]);
    const D = df.createDistFit({ boost }), F = cf.createCfu({ boost, dist }), BM = bm.createBmd({ boost });
    return { distributionFit: sb('distribution_fit', (input, opt) => D.distributionFit(input, opt)),
      stemAndLeaf: sb('stem_and_leaf', (input, opt) => sl.stemAndLeaf(input, opt)), symmetryPlot: sb('symmetry_plot', input => sl.symmetryPlot(input)),
      spreadVersusLevel: sb('spread_versus_level', (input, opt) => sv.spreadVersusLevel(input, opt)),
      multipleResponse: sb('multiple_response', (input, opt) => mr.multipleResponse(input, opt)),
      impossibleValues: sb('impossible_values', (input, opt) => vr.impossibleValues(input, opt)),
      cfuCount: sb('cfu_count', (input, opt) => F.cfuCount(input, opt)), odCalibration: sb('od_calibration', (input, opt) => F.odCalibration(input, opt)),
      benchmarkDose: sb('benchmark_dose', (input, opt) => BM.benchmarkDose(input, opt)) }; },
};
// statistics batch 16 (9 Dec 2026): finishing catalogue group 1, one part; as batch 1.
const SB16 = {
  sb16: async o => { const [{ dist }, ro, hg, bb, asr, vr, Rs] = await Promise.all([b6load(o), import('./rout.mjs'), import('./histgauss.mjs'), import('./bartlettbox.mjs'), import('./assumptions.mjs'), import('./valuerules.mjs'), loadResults(o)]);
    const RO = ro.createRout({ dist }), BB = bb.createBartlettBox({ dist });
    return { rout: sb('rout', (input, opt) => RO.rout(input, opt)),
      brownForsytheSpread: sb('brown_forsythe_spread', (input, opt) => { const r = Rs.levene(input, { ...opt, center: 'median' }); return r.ok ? r : { ...r, analysis: 'brown_forsythe_spread' }; }),
      histogramGauss: sb('histogram_gauss', input => hg.histogramGauss(input)),
      bartlettBox: sb('bartlett_box', input => BB.bartlettBox(input)),
      assumptionReport: sb('assumption_report', (input, opt) => asr.assumptionReport(input, opt)),
      // the one id here that returns a Promise (WebCrypto's digest is asynchronous); refusals of the field check come back at once
      sealValueRules: (input, opt) => { const no = r634p2Check('seal_value_rules', input, opt); if (no) return no;
        return vr.sealValueRules(input).then(r => (r.ok ? { ...r, analysis: 'seal_value_rules' } : r)); } }; },
};
// statistics batch 11 (8 Dec 2026): regression and causal models, one part; as batch 1.
const SB11 = {
  sb11: async o => { const [{ dist, la }, gl, cl, zi, pe, pc, rk, ca, pp] = await Promise.all([b6load(o), import('../glm/glm.mjs'), import('./condlogit.mjs'), import('./zeroinfl.mjs'),
      import('./penalised.mjs'), import('./pcr.mjs'), import('../ranks/core.mjs'), import('./causal.mjs'), import('./predperf.mjs')]);
    const glm = gl.createGlm({ la, dist }), CL = cl.createCondLogit({ dist }), ZI = zi.createZeroInfl({ dist, glm }), PE = pe.createPenalised({ makeRng: rk.makeRng }), PC = pc.createPcr({ makeRng: rk.makeRng }),
      CA = ca.createCausal({ dist }), PP = pp.createPredPerf({ dist });
    return { condLogit: sb('conditional_logistic', (input, opt) => CL.condLogit(input, opt)),
      zeroInflated: sb('zero_inflated', (input, opt) => ZI.zeroInflated(input, opt)), hurdle: sb('hurdle_poisson', (input, opt) => ZI.hurdle(input, opt)),
      penalised: sb('penalised_regression', (input, opt) => PE.penalised(input, opt)), pcr: sb('pc_regression', (input, opt) => PC.pcr(input, opt)),
      iv2sls: sb('iv_2sls', (input, opt) => CA.iv2sls(input, opt)), regressionDiscontinuity: sb('regression_discontinuity', (input, opt) => CA.regressionDiscontinuity(input, opt)),
      predictionPerformance: sb('prediction_performance', (input, opt) => PP.predictionPerformance(input, opt)) }; },
};
// statistics batch 14 (8 Dec 2026): designed experiments, surveys and smoothing, one part; as batch 1.
const SB14 = {
  sb14: async o => { const [{ dist }, gx, dp, wi, sv, sc, gm] = await Promise.all([b6load(o), import('./gxestability.mjs'), import('./dispersion.mjs'), import('./williams.mjs'), import('./survey.mjs'), import('./synthcontrol.mjs'), import('./gam.mjs')]);
    const GX = gx.createGxeStability({ dist }), SV = sv.createSurvey({ dist }), GM = gm.createGam({ dist });
    return { stabilityStatistics: sb('stability_statistics', input => GX.stabilityStatistics(input)),
      dispersionEffects: sb('dispersion_effects', (input, opt) => dp.dispersionEffects(input, opt)),
      williamsTrend: sb('williams_trend', (input, opt) => wi.williamsTrend(input, opt)), shirleyWilliams: sb('shirley_williams', (input, opt) => wi.shirleyWilliams(input, opt)),
      surveyEstimate: sb('survey_estimate', (input, opt) => SV.surveyEstimate(input, opt)),
      syntheticControl: sb('synthetic_control', (input, opt) => sc.syntheticControl(input, opt)), gam: sb('gam', (input, opt) => GM.gam(input, opt)) }; },
};
// statistics batch 15 (8 Dec 2026): design of experiments, one part; as batch 1.
const SB15 = {
  sb15: async o => { const [{ dist, la }, rk, mx, dop, ds, al, mm, pr] = await Promise.all([b6load(o), import('../ranks/core.mjs'), import('./mixture.mjs'), import('./doptimal.mjs'), import('./dsd.mjs'), import('./alpha.mjs'), import('../mixed/mixed.mjs'), import('./prep.mjs')]);
    const MX = mx.createMixture({ dist }), DO = dop.createDOptimal({ makeRng: rk.makeRng }), DS = ds.createDsd({ dist, makeRng: rk.makeRng }),
      AL = al.createAlpha({ la, dist, mixed: mm.createMixed({ la, dist }), makeRng: rk.makeRng }), PR = pr.createPRep({ makeRng: rk.makeRng });
    return { mixtureDesign: sb('mixture_design', input => MX.mixtureDesign(input)), mixtureFit: sb('mixture_fit', (input, opt) => MX.mixtureFit(input, opt)),
      robustParameterDesign: sb('robust_parameter_design', (input, opt) => MX.robustParameterDesign(input, opt)),
      dOptimal: sb('d_optimal_design', input => DO.dOptimal(input)),
      dsd: sb('definitive_screening_design', input => DS.dsd(input)), dsdFit: sb('definitive_screening_fit', (input, opt) => DS.dsdFit(input, opt)),
      alphaDesign: sb('alpha_design', input => AL.alphaDesign(input)), augmentedDesign: sb('augmented_design', input => AL.augmentedDesign(input)),
      incompleteBlockAnalysis: sb('incomplete_block_analysis', (input, opt) => AL.incompleteBlockAnalysis(input, opt)),
      augmentedAnalysis: sb('augmented_analysis', (input, opt) => AL.augmentedAnalysis(input, opt)), pRep: sb('p_rep_design', input => PR.pRep(input)) }; },
};
// statistics batch 17 (9 Dec 2026): genotype x environment tools; as batch 1.
const SB17 = {
  sb17: async o => { const [{ dist, la }, gx, mm] = await Promise.all([b6load(o), import('./gxe.mjs'), import('../mixed/mixed.mjs')]);
    const GX = gx.createGxe({ la, dist, mixed: mm.createMixed({ la, dist }) });
    return { ammi: sb('ammi', (input, opt) => GX.ammi(input, opt)), ggeBiplot: sb('gge_biplot', (input, opt) => GX.ggeBiplot(input, opt)),
      finlayWilkinson: sb('finlay_wilkinson', (input, opt) => GX.finlayWilkinson(input, opt)), waasb: sb('waasb', (input, opt) => GX.waasb(input, opt)),
      faModel: sb('fa_model', (input, opt) => GX.faModel(input, opt)) }; },
};
// statistics batch 18 (9 Dec 2026): experimental designs; as batch 1.
const SB18 = {
  sb18: async o => { const [{ dist }, rk, mx, od, cj] = await Promise.all([b6load(o), import('../ranks/core.mjs'), import('./mixturex.mjs'), import('./optdesign.mjs'), import('./conjoint.mjs')]);
    const MX = mx.createMixtureX({ dist }), OD = od.createOptDesign({ makeRng: rk.makeRng }), CJ = cj.createConjoint({ dist });
    return { extremeVertices: sb('extreme_vertices_design', input => MX.extremeVertices(input)),
      mixtureProcessDesign: sb('mixture_process_design', input => MX.mixtureProcessDesign(input)),
      mixtureProcessFit: sb('mixture_process_fit', (input, opt) => MX.mixtureProcessFit(input, opt)),
      mixtureTrace: sb('mixture_response_trace', (input, opt) => MX.mixtureTrace(input, opt)),
      dynamicTaguchi: sb('dynamic_taguchi', (input, opt) => MX.dynamicTaguchi(input, opt)),
      optimalDesign: sb('optimal_design', input => OD.optimalDesign(input)), conjoint: sb('conjoint', (input, opt) => CJ.conjoint(input, opt)) }; },
};
// statistics batch 19 (9 Dec 2026): multiplicity and carry-over; as batch 1.
const SB19 = {
  sb19: async o => { const [{ dist, boost }, mv, wo, gr, an] = await Promise.all([b6load(o), import('../distributions/module/tally_mvt.mjs'), import('./washout.mjs'), import('./graphical.mjs'), import('./anom.mjs')]);
    const mvt = mv.create(boost), WO = wo.createWashout({ dist }), GR = gr.createGraphical({ mvt, dist }), AN = an.createAnom({ dist, mvt });
    return { washout: sb('washout_check', (input, opt) => WO.washout(input, opt)), coPrimary: sb('co_primary', (input, opt) => GR.coPrimary(input, opt)),
      graphical: sb('graphical_procedure', (input, opt) => GR.graphical(input, opt)), gatekeeping: sb('gatekeeping', (input, opt) => GR.gatekeeping(input, opt)),
      anom: sb('anom', (input, opt) => AN.anom(input, opt)), anomProportions: sb('anom_proportions', (input, opt) => AN.anomProportions(input, opt)) }; },
};
// statistics batch 20 (9 Dec 2026): mixed models for counts and binary data, on-farm trials, design checks; as batch 1.
// statistics batch 21 (9 Dec 2026): natural response rate, ordinal scale component, distance correlation, GME regression, the
// interaction with its interval, parallel and moderated mediation; as batch 1.
const SB21 = {
  sb21: async o => { const [{ dist }, nr, os, dc, gm, ia, md] = await Promise.all([b6load(o), import('./natresp.mjs'), import('./ordscale.mjs'), import('./dcor.mjs'),
    import('./gme.mjs'), import('./interact.mjs'), import('./mediation.mjs')]);
    const N = nr.createNaturalResponse({ dist }), O = os.createOrdinalScale({ dist }), D = dc.createDcor({ dist }), G = gm.createGme({ dist }),
      I = ia.createInteraction({ dist }), M = md.createMediation({ dist });
    return { naturalResponse: sb('natural_response', (input, opt) => N.naturalResponse(input, opt)), ordinalScale: sb('ordinal_scale', (input, opt) => O.ordinalScale(input, opt)),
      dcor: sb('distance_correlation', (input, opt) => D.dcor(input, opt)), gme: sb('gme_regression', (input, opt) => G.gme(input, opt)),
      interaction: sb('interaction_interval', (input, opt) => I.interaction(input, opt)), parallel: sb('mediation_parallel', (input, opt) => M.parallel(input, opt)),
      moderated: sb('moderated_mediation', (input, opt) => M.moderated(input, opt)) }; },
};
// statistics batch 22 (9 Dec 2026): linear IV GMM, adjustment sets from causal statements, user-defined equations, curves by
// Poisson likelihood and by robust regression; as batch 1.
// statistics batch 23 (9 Dec 2026): survey regression, diagnostic accuracy from a table, the inconclusive range of a score,
// bootstrap validation of a prediction model; as batch 1.
const SB23 = {
  sb23: async o => { const [{ dist, boost }, sv, dg, pp] = await Promise.all([b6load(o), import('./survey.mjs'), import('./diagaccuracy.mjs'), import('./predperf.mjs')]);
    const SV = sv.createSurvey({ dist }), DG = dg.createDiagAccuracy({ dist, boost }), PV = pp.createPredValidation();
    return { surveyRegression: sb('survey_regression', (input, opt) => SV.surveyRegression(input, opt)),
      diagnosticAccuracy: sb('diagnostic_accuracy', (input, opt) => DG.diagnosticAccuracy(input, opt)),
      inconclusiveRange: sb('inconclusive_range', (input, opt) => DG.inconclusiveRange(input, opt)),
      predictionValidation: sb('prediction_validation', (input, opt) => PV.predictionValidation(input, opt)) }; },
};
// statistics batch 24 (9 Dec 2026): operational, biphasic and bell-shaped dose-response; as batch 1.
const SB24 = {
  sb24: async o => { const [{ dist }, dc] = await Promise.all([b6load(o), import('./dosecurves.mjs')]);
    const DC = dc.createDoseCurves({ dist });
    return { doseBiphasic: sb('dose_biphasic', (input, opt) => DC.biphasic(input, opt)), doseBell: sb('dose_bell', (input, opt) => DC.bell(input, opt)),
      operationalModel: sb('operational_model', (input, opt) => DC.operational(input, opt)) }; },
};
// statistics batch 24b (9 Dec 2026): conjoint AMCE, serial and second-stage moderated mediation; as batch 1.
const SB24B = {
  sb24b: async o => { const [{ dist }, am, md] = await Promise.all([b6load(o), import('./amce.mjs'), import('./mediation.mjs')]);
    const AM = am.createAmce({ dist }), M = md.createMediation({ dist });
    return { conjointAmce: sb('conjoint_amce', (input, opt) => AM.amce(input, opt)), serial: sb('mediation_serial', (input, opt) => M.serial(input, opt)),
      secondStage: sb('moderated_mediation_second', (input, opt) => M.secondStage(input, opt)) }; },
};
// job stats-g3-s5 (10 Dec 2026): polynomial trend contrasts (3.18), the one-way model of lm.mjs and the contrasts of emm.mjs; as batch 1.
const G3S5 = {
  g3s5: async o => { const [{ la, dist }, lmM, emM, tc] = await Promise.all([b6load(o), import('../lm/lm.mjs'), import('../lm/emm.mjs'), import('./trendcontrasts.mjs')]);
    const T = tc.createTrendContrasts({ lm: lmM.createLm({ la, dist }), emm: emM.createEmm({ la, dist }), dist });
    return { trendContrasts: sb('trend_contrasts', (input, opt) => T.trendContrasts(input, opt)) }; },
};
// job g8-e1 (14 Dec 2026): the G8-S1 doors over engine/lm and engine/glm, one part.
const G8E1 = {
  g8e1: async o => { const [{ la, dist }, m] = await Promise.all([b6load(o), import('./g8e1.mjs')]), G = m.createG8e1({ la, dist });
    return { lmRobust: sb('lm_robust', (i, opt) => G.lmRobust(i, opt)), lmWeighted: sb('lm_weighted', (i, opt) => G.lmWeighted(i, opt)), vif: sb('vif', (i, opt) => G.vif(i, opt)),
      eventsPerPredictor: sb('events_per_predictor', (i, opt) => G.eventsPerPredictor(i, opt)), firthLogistic: sb('firth_logistic', (i, opt) => G.firthLogistic(i, opt)),
      multinomialLogistic: sb('multinomial_logistic', (i, opt) => G.multinomialLogistic(i, opt)), glmFamily: sb('glm_family', (i, opt) => G.glmFamily(i, opt)) }; },
};
const SB22 = {
  sb22: async o => { const [{ dist, la }, ca, da, uf, nd, nM, fm, cl] = await Promise.all([b6load(o), import('./causal.mjs'), import('./dagadjust.mjs'), import('./userfit.mjs'),
      import('../nls/boost-dist.mjs').then(d => d.loadDist(o.distBytes)), import('../nls/nls.mjs'), import('../nls/forms.mjs'), import('./curvelik.mjs')]);
    const CA = ca.createCausal({ dist }), UF = uf.createUserFit({ dist });
    const CL = cl.createCurveLik({ forms: fm.createForms({ nls: nM.createNls({ la, ...nd }), dist: nd }), dist });
    return { ivGmm: sb('iv_gmm', (input, opt) => CA.ivGmm(input, opt)), adjustmentSets: sb('adjustment_sets', input => da.adjustmentSets(input)),
      userEquationFit: sb('user_equation_fit', (input, opt) => UF.userEquationFit(input, opt)),
      curvePoisson: sb('curve_poisson', (input, opt) => CL.curvePoisson(input, opt)), curveRobust: sb('curve_robust', (input, opt) => CL.curveRobust(input, opt)) }; },
};
// job stats-g5-s2 (10 Dec 2026): Dunnett's test against one control and Scheffe's test of every pair after a one-way layout (../lm/emm.mjs on a
// ../lm/lm.mjs fit of the groups as one factor, their order kept), and Nemenyi's test of every pair after Friedman's (../ranks/blocks.mjs).
// Each value is one unit (the screen averages a unit's rows first); a refusal names its reason and nothing throws on data.
const G5S2 = {
  posthocs: async o => {
    const [{ la, dist }, mvt, lmM, em, rk] = await Promise.all([b6load(o), import('../lm/boost-dist.mjs').then(m => m.loadMvt(o.distBytes)), import('../lm/lm.mjs'),
      import('../lm/emm.mjs'), import('../ranks/index.mjs').then(m => m.load(o.distBytes).then(() => m))]);
    const lm = lmM.createLm({ la, dist }), emm = em.createEmm({ la, dist, mvt }), MOST = 50, fin = v => typeof v === 'number' && Number.isFinite(v);
    const no = (analysis, reason, extra) => ({ ok: false, analysis, reason, ...(extra || {}) });
    // [{ name, values }] -> { groups } or a refusal; names are text, each once
    function read(analysis, input, aligned) {
      if (!Array.isArray(input)) return no(analysis, 'groups_not_a_list');
      if (input.length < 3) return no(analysis, 'fewer_than_3_groups', { groups: input.length });
      if (input.length > MOST) return no(analysis, 'too_many_groups', { groups: input.length, most: MOST });
      const seen = new Set(), groups = [];
      for (const g of input) {
        if (!g || typeof g !== 'object' || !Array.isArray(g.values)) return no(analysis, 'groups_not_a_list');
        const name = String(g.name ?? groups.length + 1);
        if (seen.has(name)) return no(analysis, 'group_names_repeat', { group: name });
        seen.add(name);
        if (!g.values.length) return no(analysis, 'a_group_is_empty', { group: name });
        for (let i = 0; i < g.values.length; i++) if (!fin(g.values[i])) return no(analysis, 'values_not_numbers', { group: name });
        groups.push({ name, values: g.values.slice() });
      }
      if (aligned && groups.some(g => g.values.length !== groups[0].values.length)) return no(analysis, 'conditions_differ_in_length');
      return { ok: true, groups };
    }
    const sd = v => { const m = v.reduce((a, x) => a + x, 0) / v.length; return v.length > 1 ? Math.sqrt(v.reduce((a, x) => a + (x - m) ** 2, 0) / (v.length - 1)) : NaN; };
    const describe = groups => groups.map(g => ({ name: g.name, n: g.values.length, mean: g.values.reduce((a, x) => a + x, 0) / g.values.length, sd: g.values.length > 1 ? sd(g.values) : null }));
    // the one-way fit and its marginal means, or a refusal
    function oneWay(analysis, groups) {
      const N = groups.reduce((a, g) => a + g.values.length, 0), k = groups.length;
      if (N - k < 1) return no(analysis, 'too_few_values', { values: N, groups: k, needed: k + 1 });
      if (groups.every(g => g.values.every(v => v === g.values[0]))) return no(analysis, 'no_spread_within_groups');
      const data = { g: groups.flatMap(g => g.values.map(() => g.name)), y: groups.flatMap(g => g.values) };
      let fit, means;
      try {
        fit = lm.fit({ response: 'y', terms: ['g'], factors: { g: groups.map(g => g.name) } }, data);
        means = emm.emmeans(fit, 'g');
      } catch (e) {
        if (!(e instanceof Error) || !/^(lm|emm): /.test(e.message)) throw e;
        return no(analysis, 'input_refused', { detail: e.message.replace(/^(lm|emm): /, '').slice(0, MAX_DETAIL) });
      }
      const mse = fit.dfResidual > 0 ? fit.sigma ** 2 : NaN;
      return { ok: true, fit, means, k, N, df: fit.dfResidual, mse };
    }
    const row = (r, names) => ({ of: names, difference: r.estimate, se: r.se, statistic: r.t, df: r.df, pAdjusted: r.pAdjusted,
      ci: [r.lowerAdjusted, r.upperAdjusted], pUnadjusted: r.p });
    function dunnett(input, opt) {
      const A = 'dunnett', q = read(A, input); if (!q.ok) return q;
      const at = opt.control === undefined || opt.control === null ? 0 : opt.control;
      if (!Number.isInteger(at) || at < 0 || at >= q.groups.length) return no(A, 'control_not_a_group');
      const f = oneWay(A, q.groups); if (!f.ok) return f;
      const c = emm.contrast(f.means, 'trt.vs.ctrl', { adjust: 'dunnett', refIndex: at });
      if (!c.adjustAvailable || c.rows.some(r => !fin(r.pAdjusted))) return no(A, 'could_not_compute');
      const others = q.groups.map((g, i) => i).filter(i => i !== at);
      return { ok: true, analysis: A, method: 'dunnett', exact: c.rows.every(r => r.adjustMethod === 'quadrature'), level: c.level, k: f.k, df: f.df, mse: f.mse,
        control: q.groups[at].name, groups: describe(q.groups), comparisons: c.rows.map((r, i) => row(r, [q.groups[others[i]].name, q.groups[at].name])),
        controlsFamilywiseError: true, conventions: { difference: 'each group minus the control', errorTerm: 'pooled within-group mean square, df = values - groups', ci: 'simultaneous, Dunnett' } };
    }
    function scheffe(input) {
      const A = 'scheffe', q = read(A, input); if (!q.ok) return q;
      const f = oneWay(A, q.groups); if (!f.ok) return f;
      const c = emm.contrast(f.means, 'pairwise', { adjust: 'scheffe' }), pairs = [];
      for (let i = 0; i < q.groups.length; i++) for (let j = i + 1; j < q.groups.length; j++) pairs.push([q.groups[j].name, q.groups[i].name]);
      if (c.rows.some(r => !fin(r.pAdjusted))) return no(A, 'could_not_compute');
      // emm gives earlier minus later; the page reads later minus earlier, as one-way ANOVA's pairs
      const flip = r => ({ ...r, estimate: -r.estimate, t: -r.t, lowerAdjusted: -r.upperAdjusted, upperAdjusted: -r.lowerAdjusted });
      return { ok: true, analysis: A, method: 'scheffe', scheffeRank: f.k - 1, level: c.level, k: f.k, df: f.df, mse: f.mse, groups: describe(q.groups),
        comparisons: c.rows.map((r, i) => row(flip(r), pairs[i])), controlsFamilywiseError: true,
        conventions: { difference: 'later group minus earlier group', errorTerm: 'pooled within-group mean square, df = values - groups', ci: 'simultaneous over every contrast among the means (Scheffe 1953)' } };
    }
    function nemenyi(input) {
      const A = 'nemenyi', q = read(A, input, true); if (!q.ok) return q;
      const b = q.groups[0].values.length;
      if (b < 2) return no(A, 'fewer_than_2_units_measured', { units: b, needed: 2 });
      const data = Array.from({ length: b }, (_, i) => q.groups.map(g => g.values[i]));
      let r;
      try { r = rk.friedmanPosthoc(data, { method: 'nemenyi' }); } catch (e) {
        if (e instanceof rk.RanksError) return no(A, 'input_refused', { detail: String(e.message).slice(0, MAX_DETAIL) });
        throw e;
      }
      const ties = data.some(rowv => new Set(rowv).size < rowv.length);
      return { ok: true, analysis: A, method: 'nemenyi', units: b, k: q.groups.length, df: null, groups: q.groups.map((g, i) => ({ name: g.name, n: b, rankSum: r.rankSums[i], meanRank: r.rankSums[i] / b })),
        comparisons: r.pairs.map(x => ({ of: [q.groups[x.j].name, q.groups[x.i].name], rankSumDifference: -x.diff, meanRankDifference: -x.diff / b, statistic: x.statistic, pAdjusted: x.p })),
        controlsFamilywiseError: true, warnings: ties ? ['ties_within_units_no_correction'] : [],
        conventions: { difference: 'later condition minus earlier condition, in rank sums', ranks: 'within each unit; tied values share the average rank', p: 'studentised range, k conditions, infinite df (no tie correction, as PMCMRplus frdAllPairsNemenyiTest)' } };
    }
    return { dunnett: (input, opt) => dunnett(input, b6rec(opt)), scheffe: input => scheffe(input), nemenyi: input => nemenyi(input) };
  },
};
const SB20 = {
  sb20: async o => { const [{ la, dist }, mx, gl, of, dc] = await Promise.all([b6load(o), import('../mixed/mixed.mjs'), import('./glmm.mjs'), import('./onfarm.mjs'), import('./designcheck.mjs')]);
    const mixed = mx.createMixed({ la, dist }), GL = gl.createGlmm({ dist, mixed }), OF = of.createOnFarm({ mixed, dist }), DC = dc.createDesignCheck();
    return { glmm: sb('glmm', (input, opt) => GL.glmm(input, opt)), maihda: sb('maihda', (input, opt) => GL.maihda(input, opt)),
      onFarm: sb('on_farm_trial', (input, opt) => OF.onFarm(input, opt)), oneWayFactorial: sb('one_way_factorial_check', input => DC.oneWayFactorial(input)),
      unitAveraging: sb('unit_averaging_check', (input, opt) => DC.unitAveraging(input, opt)) }; },
};
const LOADERS = [
  [['results', loadResults]],
  [['paired', loadPaired], ['tables', loadTables]],
  [['factorial', loadFactorial]],
  [['basic', loadBasic], ['assoc', loadAssoc], ['ancova', loadAncova], ['gee', loadGee], ['mixed', loadMixed]],
  // by dynamic import, so a module that fails to import fails only its own ids
  ...['groups', 'survival', 'survival2', 'survival3', 'geeslope', 'counts', 'ordinal', 'tost', 'repeated', 'clusteredcat', 'icluster', 'gls', 'threefactor', 'permpower', 'fits', 'summary', 'auc', 'describe', 'nondetects', 'diversity', 'distances', 'clusters', 'modelavg'].map(n => [[n, o => import('./' + n + '.mjs').then(m => m.load(o))]]),
  [['precision', o => import('../power/precision.mjs').then(m => m.load(o))]],
  [['samplesize', o => import('./samplesize.mjs').then(m => m.load(o))]],   // beside power.mjs; needs the distribution bytes only
  Object.entries(BATCH6),   // batch 6: the eight files outside this folder's call form, each its own part
  Object.entries(RHYTHM),   // the circadian core: the two rhythm files, each its own part
  Object.entries(REGISTER5),   // register 5: two survival and three calibration files, each its own part
  Object.entries(NEXT5),   // register, next five: standard addition, spatial, qPCR, run chart, generators
  Object.entries(LAST9),   // register, last nine
  Object.entries(BLOCKS10),   // register, blocks of ten: basictests and multiplicity
  Object.entries(CALC21),   // register 1.21: the probability calculator
  Object.entries(R634P),   // register 634P: the finished methods of 26 Nov not yet in the list
  Object.entries(R634P2),   // register 634P-2: the methods merged on 26 Nov after register 634P
  Object.entries(PASS10),   // register, pass of ten: normality, influence, named post hoc, paired proportions, Watson-Williams, contingency Bayes factor, psychometrics
  Object.entries(SB1),   // statistics batch 1 (8 Dec 2026)
  Object.entries(SB2),   // statistics batch 2 (8 Dec 2026): population genetics
  Object.entries(SB3),   // statistics batch 3 (8 Dec 2026)
  Object.entries(SB4),   // statistics batch 4 (8 Dec 2026)
  Object.entries(SB5),   // statistics batch 5 (8 Dec 2026)
  Object.entries(SB8),   // statistics batch 8 (8 Dec 2026): lab and plate rows
  Object.entries(SB7),   // statistics batch 7 (8 Dec 2026): ecology
  Object.entries(SB6),   // statistics batch 6 (8 Dec 2026)
  Object.entries(SB12),   // statistics batch 12 (8 Dec 2026): describing data and lab calibration
  Object.entries(SB16),   // statistics batch 16 (9 Dec 2026): finishing catalogue group 1
  Object.entries(SB11),   // statistics batch 11 (8 Dec 2026): regression and causal models
  Object.entries(SB10),   // statistics batch 10 (8 Dec 2026): population genetics and comparative methods
  Object.entries(SB9),   // statistics batch 9 (8 Dec 2026): population ecology
  Object.entries(SB13),   // statistics batch 13 (8 Dec 2026): ecology and population genetics
  Object.entries(SB14),   // statistics batch 14 (8 Dec 2026): designed experiments, surveys and smoothing
  Object.entries(SB15),   // statistics batch 15 (8 Dec 2026): design of experiments
  Object.entries(SB17),   // statistics batch 17 (9 Dec 2026): genotype x environment tools
  Object.entries(SB18),   // statistics batch 18 (9 Dec 2026): experimental designs
  Object.entries(SB19),   // statistics batch 19 (9 Dec 2026): multiplicity and carry-over
  Object.entries(G5S2),   // job stats-g5-s2 (10 Dec 2026): Dunnett, Scheffe and Nemenyi after the omnibus test
  Object.entries(SB20),   // statistics batch 20 (9 Dec 2026): GLMM, MAIHDA, on-farm trials, design checks
  Object.entries(SB21),   // statistics batch 21 (9 Dec 2026): natural response, ordinal scale, dCor, GME, interaction, mediation
  Object.entries(SB24),   // statistics batch 24 (9 Dec 2026): dose-response curves, benchmark dose, conjoint AMCE, mediation
  Object.entries(SB24B),   // statistics batch 24b (9 Dec 2026): conjoint AMCE, serial and second-stage moderated mediation
  Object.entries(G3S5),   // job stats-g3-s5 (10 Dec 2026): polynomial trend contrasts
  Object.entries(SB23),   // statistics batch 23 (9 Dec 2026): survey regression, diagnostic accuracy, inconclusive range, bootstrap validation
  Object.entries(G8E1),   // job g8-e1 (14 Dec 2026): G8-S1 doors, rows 8.2, 8.3, 8.5, 8.7, 8.9, 8.12
  Object.entries(SB22),   // statistics batch 22 (9 Dec 2026): GMM, adjustment sets, user equations, Poisson and robust curve fits
  Object.entries(STATSA),   // job stats-a: rank-biserial and Cliff's delta (6.5), a curve parameter against a stated value (10.25)
  /* job stats-g4-s1 (10 Dec 2026): average bioequivalence (4.3), its own part over paired.mjs (cached, so loaded once) */
  [['abe', o => import('./abe.mjs').then(m => m.load(o))]],
];

// load() -> { <tester id>: function, ... }. Each function takes the input of META[id].input and an options object; the fixed
// options (log: true for the log ids) are applied first. In a browser pass the bytes: load({ linalgBytes, distBytes }), linalgBytes from
// ../linalg/pkg/tally_linalg.wasm and distBytes from ../distributions/module/tally_dist.wasm (where fetch is allowed, distBytes may be left out);
// options go to every part loader (in Node each part reads both files from disk). load() never rejects and no function throws (TA-E-9):
// a part that cannot load lists its ids in `load().unavailable` and they return { ok: false, reason: 'internal_error' }; a throw while
// running returns the same. A load with any part unavailable is not cached, so the next load() tries again.
export function load(options = {}) {
  if (!pending) pending = (async () => {
    const parts = {}, failed = {};
    for (const stage of LOADERS) await Promise.all(stage.map(async ([name, loader]) => {
      try { parts[name] = await loader(options); } catch (e) { parts[name] = null; failed[name] = e; }
    }));
    const A = {}, unavailable = [];
    for (const [id, { part, fn, options: fixed }] of Object.entries(META)) {
      const f = parts[part] && parts[part][fn];
      if (typeof f !== 'function') {
        unavailable.push(id);
        const why = part in failed ? { name: 'load_failed', message: describe(failed[part]) } : { name: 'not_exported', message: part + '.' + fn };
        A[id] = () => internalError(id, why);
        continue;
      }
      // register, blocks of ten: options that are not an object are refused, not read as none (null and undefined are none)
      A[id] = id in B10_TAKES || id in R634P_TAKES || id in R634P2_TAKES || STATSA_IDS.includes(id)
        ? guard(id, (input, o) => (o !== undefined && o !== null && (typeof o !== 'object' || B10_ISLIST(o)) ? { ok: false, analysis: id, reason: 'bad-option', option: 'options' } : f(input, { ...fixed, ...(o || {}) })))
        : guard(id, trialGuard(id, (input, o) => f(input, { ...fixed, ...(o || {}) })));
    }
    for (const [alias, id] of Object.entries(ALIASES)) A[alias] = A[id];
    // unitRows (units.mjs): the engine's own unit means, for the hand-over (source/web/handover.js) to give a door that reads no
    // unit one row per unit. Not an analysis, so it is not among the ids.
    // lean: Welch's and Student's test numbers alone ({ t, df, se, p } of two lists of finite numbers, null where the full call refuses), from the
    // same lines as welch and student, for a page that runs thousands (Learn's simulations); null when its part did not load.
    const lean = Object.freeze({ welch: parts.results && parts.results.welchLean || null, student: parts.basic && parts.basic.studentLean || null });
    Object.defineProperties(A, { lean: { value: lean }, unavailable: { value: unavailable }, parts: { value: parts }, ids: { value: Object.keys(META) }, unitRows: { value: unitRows } });
    if (unavailable.length) pending = null;
    return A;
  })();
  return pending;
}
