/* Tally projects (Oscail Office): the folders and projects shown on Home, the open project's record (plan,
   datasheet, result) and the left project list of every project page (design sheet M1, plan P2, analyse A2).
   Stored on this computer (internal name, never changes): localStorage "tally.projects", checked field by field
   on every read; anything damaged is never shown or trusted, and a save writes it back as it was read (job old-experiments,
   3 Dec 2026: before, a save dropped it). The datasheet itself is kept as CSV text.
   A project holds experiments (Daniel, 28 Nov 2026; experiments-design DESIGN.md): the stored form 2 is
     { v: 2, folders, projects: [{ id, folder, name, at, experiments: [{ id, title, example, plan, sheet, result, runs }] }] }
   and form 1, used until 29 Nov 2026, had the experiment's fields on the project itself. The pages still work on
   one record per project (the project with its first experiment, as before); MOVE below says when form 1 is moved.
   Also here: the list of runs to and from the lines of runs.jsonl (file-formats SPEC.md 1.6.13), and opening and
   saving the project file through the desktop program (openFile, saveFile).
   MIT License, Copyright (c) 2026 Daniel Brady. */
(function (root) {
  'use strict';
  const { el } = root.UI, { tr } = root.TALLY_T, I = root.TallyIcons;
  const KEY = 'tally.projects';
  const BACKUP = 'tally.projects.v1-backup';
  const ic = (n, cls) => el('span', { class: 'i' + (cls ? ' ' + cls : ''), svg: I.svg(n) });
  const str = (v, max = 400) => typeof v === 'string' && v.length <= max ? v : null;
  const uid = p => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

  /* the first time: no projects (Daniel, 2 Dec 2026: nothing sits in a trialer's projects; practice data are under "Trial data", trial-data.js) */
  function seed() { return { v: 1, folders: [], projects: [] }; }
  /* every run of the test, oldest first (job run-again-b, 28 Nov 2026; written by result.js, never overwritten there):
     small records checked field by field, a damaged one dropped; a project saved without the list opens with none */
  const num = v => (typeof v === 'number' && Number.isFinite(v) ? v : null);
  /* the limits are the file's (SPEC 1.6.13 and runLine below: test 1 to 64 characters, reason 500, the other texts
     100,000), counted in characters as the file counts them, so a run read from a valid runs.jsonl is never dropped
     or emptied here (fix round 1, 29 Nov 2026: the limits were 40, 300, 120 and 40). What the page itself writes is
     shorter (result.js). */
  /* the facts of the spreadsheet a table was opened from (app.js noteSource): kept as plain text and numbers, anything else dropped */
  const withSource = sh => {
    const o = sh.source, ok = o && typeof o === 'object' && str(o.name, 260) && Number.isInteger(o.size) && o.size >= 0 && (o.modified === null || str(o.modified, 40)) && (o.sha256 === null || /^[0-9a-f]{64}$/.test(o.sha256));
    const { source, ...rest } = sh; void source;
    return ok ? { ...rest, source: { name: o.name, size: o.size, modified: o.modified, sha256: o.sha256 } } : rest;
  };
  const txt = (v, max) => (typeof v === 'string' && v.length <= 2 * max && chars(v) <= max ? v : null);
  const RUNS_MOST = 1000, TEXT_MOST = 1e5;   /* the most runs a project keeps here, and the longest name, control or shown text */
  const runs = v => (Array.isArray(v) ? v : []).filter(r => r && typeof r === 'object' && str(r.at, 40) && txt(r.test, 64)).slice(-RUNS_MOST).map(r => ({
    at: r.at, test: r.test, name: txt(r.name, TEXT_MOST) || '', alpha: num(r.alpha), control: txt(r.control, TEXT_MOST) || '', pairs: num(r.pairs), p: num(r.p), shown: txt(r.shown, TEXT_MOST) || '',
    dataSha: str(r.dataSha, 128), planSha: str(r.planSha, 128), reason: txt(r.reason, 500) || '' }));
  /* the figure settings kept with a project (job figure-layouts-build, 1 Dec 2026): the Result figure's layout and the Figures page's
     record (what the person changed, plain JSON, read again by the Figures page and the report); anything else is dropped */
  const LAYOUTS = ['group', 'second', 'groupSecond', 'secondGroup'], FIGURES_MOST = 5e5;
  /* the parts of a design picked on the "You chose" page, by test (result.js picksOf; job stats-g3-s2): kept only in their own shape. Hardened in fix
     round 1 (file format): test ids of letters, digits and _ (never __proto__, constructor or prototype), at most 20 tests; only the design
     fields the "You chose" pages write (families/doe.js, families/blocks.js, families/trials.js), each checked for its own type; a name at most 200 characters, a list
     of factors at most 26 names; every object built afresh by plain assignment of checked keys, so nothing else rides along */
  const PICK_BAD = new Set(['__proto__', 'constructor', 'prototype']), PICK_NAME = x => typeof x === 'string' && x.length > 0 && x.length <= 200;
  const PICK_TEXT = x => typeof x === 'string' && x.trim().length > 0 && x.length <= 5000, PICK_NUM = x => typeof x === 'number' && Number.isFinite(x) && Math.abs(x) <= 1e15;   /* job stats-g11-s1 */
  const PICK_HYPHEN = new Set(['logrank-trend', 'weighted-logrank', 'parametric-survival']);   /* the only ids with a hyphen that keep picks (rule 8: the id is never renamed) */
  const PICK_FIELDS = {
    designFactors: x => Array.isArray(x) && x.length <= 26 && x.every(PICK_NAME),
    designOrder: x => x === 1 || x === 2,
    /* job stats-g5-s3 (families/meanscompare.js, families/pfamily.js): what is set before the data; one of two words, or the typed graph (numbers,
       spaces, commas, slashes, semicolons and new lines only, at most 20000 characters) */
    trendDirection: x => x === 'increase' || x === 'decrease', bestIs: x => x === 'largest' || x === 'smallest', gateKind: x => x === 'serial' || x === 'parallel',
    graphWeights: x => typeof x === 'string' && x.length <= 20000 && /^[0-9.,;\/\s]*$/.test(x), graphTransitions: x => typeof x === 'string' && x.length <= 20000 && /^[0-9.,;\/\s]*$/.test(x),
    designBlock: PICK_NAME, designRow: PICK_NAME, designCol: PICK_NAME, designFactor2: PICK_NAME,
    designRandom: x => typeof x === 'boolean',
    /* job stats-g3-s4 decision (c): the test whose "Treat blocks as" box set designRandom, so no other test takes it over */
    designRandomOf: x => ['rcbd', 'latin_square', 'incomplete_block_analysis'].includes(x),
    /* job stats-g3-s4 phase 2 (families/trialplan.js): the columns of the entries and the checks; plots in each block, replicates, blocks */
    designEntries: PICK_NAME, designChecks: PICK_NAME,
    /* heritability with no block or replicate column, chosen on purpose (families/trials.js; decision b) */
    designOneWay: x => x === true,
    designBlockSize: x => Number.isInteger(x) && x >= 2 && x <= 100, designReplicates: x => Number.isInteger(x) && x >= 2 && x <= 10, designBlockCount: x => Number.isInteger(x) && x >= 2 && x <= 200,
    /* job stats-g3-s3 (families/mixture.js): the result columns of a robust design, the model, the signal-to-noise ratio, the candidates, criterion and runs of an optimal design */
    designResponses: x => Array.isArray(x) && x.length <= 26 && x.every(PICK_NAME),
    designModel: x => ['linear', 'interaction', 'quadratic', 'special_cubic', 'cubic'].includes(x),
    designSnr: x => ['none', 'larger', 'smaller', 'nominal'].includes(x),
    designCandidates: x => x === 'grid' || x === 'rows',
    designCriterion: x => ['D', 'A', 'I', 'G'].includes(x),
    designRuns: x => x === null || (Number.isInteger(x) && x >= 1 && x <= 500),
    /* job stats-g3-s4 (families/mixture.js): the rest of row 3.14. Process columns by name; the typed numbers as text (the hand-over judges them); the words from fixed lists */
    designProcess: x => Array.isArray(x) && x.length <= 26 && x.every(PICK_NAME),
    designQ: PICK_TEXT, designDegree: PICK_TEXT, designFaces: PICK_TEXT, designBounds: PICK_TEXT, designSignals: PICK_TEXT,
    designType: x => x === 'lattice' || x === 'centroid', designCentroid: x => x === 'yes' || x === 'no', designProcessModel: x => x === 'main' || x === 'interaction',
    designDynModel: x => x === 'zero_point' || x === 'linear_equation',
    /* job stats-g3-s5 (families/pickedcols.js): the time column of a progress curve, and the largest possible reading (a number above 0, at most 1e12, or none) */
    designTime: PICK_NAME,
    designMax: x => x === null || (typeof x === 'number' && Number.isFinite(x) && x > 0 && x <= 1e12),
    /* job stats-g3-s4 (families/trials.js): the replicate and the site of a trial, a name each; which way is better for WAASBY, one of two words */
    designRep: PICK_NAME, designEnv: PICK_NAME, designBetter: x => x === 'higher' || x === 'lower',
    /* job stats-g4-s1 (families/equivalence.js): the equivalence margins typed on the "You chose" page, in the data's units (finite, at most 1e12
       either way) or as ratios (above 0, at most 1e6); whether they lie either side of no difference is the page's check. The reference condition of
       average bioequivalence, a name */
    equivLower: x => typeof x === 'number' && Number.isFinite(x) && Math.abs(x) <= 1e12,
    equivUpper: x => typeof x === 'number' && Number.isFinite(x) && Math.abs(x) <= 1e12,
    equivRatioLower: x => typeof x === 'number' && Number.isFinite(x) && x > 0 && x <= 1e6,
    equivRatioUpper: x => typeof x === 'number' && Number.isFinite(x) && x > 0 && x <= 1e6,
    equivReference: PICK_NAME,
    /* job stats-g7-s2 (families/mixedmore.js): the covariance pattern of the MMRM over the visits, one of the engine's ten words (engine/mixed/repeated.mjs
       STRUCTURES); the distribution of the GLMM, one of three words; the column of its number of trials, a name. Each chosen on the "You chose" page before the run */
    designCovariance: x => ['unstructured', 'toeplitz', 'toeplitz-heterogeneous', 'ar1', 'ar1-heterogeneous', 'compound-symmetry', 'compound-symmetry-heterogeneous', 'exponential', 'antedependence', 'antedependence-heterogeneous'].includes(x),
    designFamily: x => x === 'poisson' || x === 'negative_binomial' || x === 'binomial',
    designTrials: PICK_NAME,
    /* job stats-g5-s1 (families/padjust.js): whether a family of P values is confirmatory or screening; one of two words, nothing else */
    pFamily: x => x === 'confirmatory' || x === 'screening',
    /* job stats-g7-s1 (families/perunit.js, families/mixedmodels.js): the value taken from each subject's curve, and whether each subject's own slope is
       fitted; each chosen on the "You chose" page before the run, one of two words, nothing else */
    designSummary: x => x === 'auc' || x === 'incremental',
    designSlope: x => x === 'yes' || x === 'no',
    /* job stats-g5-s2 (families/posthoc.js): Dunnett's control, a group's name chosen on the "You chose" page before the result */
    dunnettControl: PICK_NAME,
    /* job stats-g13-s1 (families/countpicks.js): the covariates of RERI, a list of column names (at most 20, the hand-over's own cap); its two
       exposures are designFactors and the amount observed of a rate designTime, both above */
    reriCovariates: x => Array.isArray(x) && x.length <= 20 && x.every(PICK_NAME),
    /* job stats-g13-s2 (families/diagnostic.js): the score column or the two score columns of a ROC curve, the outcome level that is the condition (as typed,
       at most 200 characters), which way a higher score points (one of two words), and the risk column of a decision curve or a prediction model's performance */
    scoreColumns: x => Array.isArray(x) && x.length <= 2 && x.every(v => v === '' || PICK_NAME(v)),   /* a blank slot stays blank, so the second score picked first stays second */
    scorePositive: x => typeof x === 'string' && x.trim().length > 0 && x.length <= 200,
    scoreDirection: x => x === 'higher' || x === 'lower',
    riskColumn: PICK_NAME,
    /* job stats-g12-s1 (families/survivaltests.js): the order of the groups of the trend test (at most 30 names of at most 200 characters; a blank slot stays blank so a
       group picked first stays first), the weighting, the width of a life-table interval (above zero), the distribution and the share whose time is asked for */
    trendOrder: x => Array.isArray(x) && x.length <= 30 && x.every(v => v === '' || (typeof v === 'string' && v.length <= 200)),
    survWeight: x => x === 'gehan-breslow' || x === 'tarone-ware' || x === 'peto-prentice',
    lifeWidth: x => typeof x === 'number' && Number.isFinite(x) && x > 0 && x <= 1e9,
    survFamily: x => x === 'weibull' || x === 'exponential' || x === 'lognormal' || x === 'loglogistic',
    survShare: x => x === '0.01' || x === '0.05' || x === '0.1' || x === '0.25' || x === '0.5',
    /* job stats-g12-s2 (families/survivalrisks.js): the event of interest and the censored status as written in the sheet (the censored one may be the sentinel for none),
       the time the incidence is read at (above zero), what the two time columns give, and the time survival is read at (zero or above) */
    crCause: x => typeof x === 'string' && x.length > 0 && x.length <= 200,
    crCensored: x => typeof x === 'string' && x.length > 0 && x.length <= 200,
    crHorizon: x => typeof x === 'number' && Number.isFinite(x) && Math.abs(x) <= 1e9,   /* zero or below is kept so the page can say it is refused */
    ivLayout: x => x === 'checks' || x === 'intervals',
    ivAt: x => typeof x === 'number' && Number.isFinite(x) && x >= 0 && x <= 1e9,
    /* job stats-g8-s1 (families/models.js): the outcome, the predictors and the columns to allow for, by name (at most 20 each); the variance
       power of a Tweedie model as typed (a finite number up to 1e6 either way, or none), so the page can say when it is outside 1 to 2 */
    modelOutcome: PICK_NAME,
    modelPredictors: x => Array.isArray(x) && x.length <= 20 && x.every(PICK_NAME),
    modelCovariates: x => Array.isArray(x) && x.length <= 20 && x.every(PICK_NAME),
    modelPower: x => x === null || (typeof x === 'number' && Number.isFinite(x) && Math.abs(x) <= 1e6),
    /* job stats-g9-s1 (families/causalmodels.js): the columns of a panel (outcome, unit, time, regressors), of instrumental variables (outcome, endogenous, instruments, controls) and of
       propensity scores (treatment, which value is treated, covariates, who the weights stand for), by name (lists of at most 20 names); the numbers typed for an E-value: its scale (one of four
       words), the estimate and the limits as typed (finite, at most 1e9 in size so the page can say what is wrong), the standard error, and whether the outcome is rare (yes or no) */
    pnOutcome: PICK_NAME, pnUnit: PICK_NAME, pnTime: PICK_NAME,
    pnRegressors: x => Array.isArray(x) && x.length <= 20 && x.every(PICK_NAME),
    tslsOutcome: PICK_NAME,
    tslsEndogenous: x => Array.isArray(x) && x.length <= 20 && x.every(PICK_NAME),
    tslsInstruments: x => Array.isArray(x) && x.length <= 20 && x.every(PICK_NAME),
    tslsControls: x => Array.isArray(x) && x.length <= 20 && x.every(PICK_NAME),
    psTreatment: PICK_NAME, psTreated: PICK_NAME,
    psCovariates: x => Array.isArray(x) && x.length <= 20 && x.every(PICK_NAME),
    psEstimand: x => x === 'ATE' || x === 'ATT',
    evMeasure: x => x === 'rr' || x === 'or' || x === 'hr' || x === 'smd',
    evEstimate: x => typeof x === 'number' && Number.isFinite(x) && Math.abs(x) <= 1e9,
    evLower: x => typeof x === 'number' && Number.isFinite(x) && Math.abs(x) <= 1e9,
    evUpper: x => typeof x === 'number' && Number.isFinite(x) && Math.abs(x) <= 1e9,
    evSe: x => typeof x === 'number' && Number.isFinite(x) && Math.abs(x) <= 1e9,
    evRare: x => x === 'yes' || x === 'no',
    /* job stats-g11-s1 (families/labcounts.js): colony counts, most probable number, cell counts and the calibration line. Columns by name (at most 200 characters); typed rows as text (at most 5000
       characters); the numbers typed (finite, at most 1e15 in size, so the page can say what is wrong); the words from a fixed list */
    cfDilution: PICK_NAME, cfCounts: PICK_NAME, cfVolume: PICK_NAME, mpTubes: PICK_NAME, mpPositive: PICK_NAME, mpVolume: PICK_NAME, ccSquares: PICK_NAME, odX: PICK_NAME, odY: PICK_NAME, odName: PICK_NAME,
    cfTyped: PICK_TEXT, mpTyped: PICK_TEXT, ccSquaresTyped: PICK_TEXT, odTyped: PICK_TEXT, odTypedUnknown: PICK_TEXT,
    cfPlated: PICK_NUM, ccDilution: PICK_NUM, ccLive: PICK_NUM, ccDead: PICK_NUM, ccT1: PICK_NUM, ccN1: PICK_NUM, ccT2: PICK_NUM, ccN2: PICK_NUM,
    cfUnit: x => x === 'ml' || x === 'g', cfRange: x => x === '25-250' || x === '30-300', mpUnit: x => x === 'ml' || x === 'g', ccTimeUnit: x => x === 'minutes' || x === 'hours' || x === 'days', odScale: x => x === 'linear' || x === 'log',
    /* job stats-g11-s2 (families/assays.js): plate quality, B-score, qPCR efficiency and qPCR normalisation. Columns, role words and gene or group names by name (at most 200 characters); typed grids and
       rows as text (at most 5000 characters); the words from a fixed list */
    plWell: PICK_NAME, plValue: PICK_NAME, plRole: PICK_NAME, plPlate: PICK_NAME, plPosLabel: PICK_NAME, plNegLabel: PICK_NAME, plSampleLabel: PICK_NAME, plBlankLabel: PICK_NAME,
    qeQty: PICK_NAME, qeCq: PICK_NAME, qnSample: PICK_NAME, qnGroup: PICK_NAME, qnGene: PICK_NAME, qnCq: PICK_NAME, qnTarget: PICK_NAME, qnRef1: PICK_NAME, qnRef2: PICK_NAME, qnRef3: PICK_NAME, qnControl: PICK_NAME,
    plGrid: PICK_TEXT, plPosWells: PICK_TEXT, plNegWells: PICK_TEXT, plBlankWells: PICK_TEXT, qeTyped: PICK_TEXT, qnTyped: PICK_TEXT, qnEffTyped: PICK_TEXT,
    plSize: x => ['6', '12', '24', '48', '96', '384', '1536'].includes(x), plRest: x => x === 'sample' || x === 'none', plNoControls: x => x === 'yes', bsScale: x => x === 'mad' || x === 'mad_normal',
    qeScale: x => x === 'amount' || x === 'log10', qnEff: x => x === 'assumed' || x === 'typed',
    /* job stats-g10-s1 (families/receptor.js): binding and receptor curves. Columns by name (at most 200 characters), typed numbers as text, the words from a fixed list */
    rcX: PICK_NAME, rcY: PICK_NAME, rcCurve: PICK_NAME, rcAntagonist: PICK_NAME, rcRatio: PICK_NAME, rcEc50: PICK_NAME,
    rcRadio: PICK_TEXT, rcKd: PICK_TEXT, rcLigand: PICK_TEXT, rcKoff: PICK_TEXT, rcEm: PICK_TEXT, rcControl: PICK_TEXT,
    rcModel: x => x === 'specific' || x === 'total', rcXKind: x => x === 'conc' || x === 'log', rcFrom: x => x === 'ratio' || x === 'ec50', rcUnit: x => x === 'M' || x === 'mM' || x === 'uM' || x === 'nM' || x === 'pM',
    /* job stats-g10-s2 (families/curveforms.js): curves of one response against one number. Columns by name (at most 200 characters), the equation and the starting values as typed text (at most 1000 and 200 characters), the form from a fixed list */
    cfX: PICK_NAME, cfY: PICK_NAME, cfZ: PICK_NAME, cfEquation: x => typeof x === 'string' && x.trim().length > 0 && x.length <= 1000, cfStarts: x => typeof x === 'string' && x.trim().length > 0 && x.length <= 200,
    cfForm: x => ['EXP2', 'GAUSS', 'LORENTZ', 'BOLTZMANN', 'SEGLINE', 'SINE'].includes(x),
    /* job stats-g10-s3 (families/curvetests.js): IC50 rules, curve tests. Columns by name (at most 200 characters), the response level and the stated value as typed text, the rest from fixed lists */
    ctX: PICK_NAME, ctY: PICK_NAME, ctW: PICK_NAME, ctResp: PICK_TEXT, ctValue: PICK_TEXT,
    ctForm: x => ['LL3', 'LL4', 'LL5', 'MM', 'HILL', 'EXP', 'EXP3', 'RISE', 'GOMPERTZ', 'LOGISTIC', 'LINE', 'LOGX', 'POWER', 'GAUSS', 'LORENTZ'].includes(x), ctParam: x => typeof x === 'string' && /^[A-Za-z][A-Za-z0-9]{0,4}$/.test(x),
    ctUnit: x => ['M', 'mM', 'uM', 'nM', 'pM', 'fM'].includes(x), ctQ: x => x === '1' || x === '5',
    /* job stats-g9-s2 (families/interactions.js): the interaction with its interval, conjoint AMCE and mediation. Columns and levels by name (at most 200 characters), lists of columns, pairs of
       [column, level] or [column, column] (at most 30), typed values as text (at most 5000 characters), the words from a fixed list */
    ixOutcome: PICK_NAME, ixX: PICK_NAME, ixMod: PICK_NAME, ixEvent: PICK_NAME, ixXRef: PICK_NAME, ixGroupRef: PICK_NAME, cjOutcome: PICK_NAME, cjRespondent: PICK_NAME, mdX: PICK_NAME, mdOutcome: PICK_NAME, mdFirst: PICK_NAME, mdSecond: PICK_NAME, mdModerator: PICK_NAME,
    ixCovariates: x => Array.isArray(x) && x.length <= 30 && x.every(PICK_NAME), cjAttributes: x => Array.isArray(x) && x.length <= 30 && x.every(PICK_NAME), mdMediators: x => Array.isArray(x) && x.length <= 30 && x.every(PICK_NAME), mdCovariates: x => Array.isArray(x) && x.length <= 30 && x.every(PICK_NAME),
    cjBaselines: x => Array.isArray(x) && x.length <= 30 && x.every(p => Array.isArray(p) && p.length === 2 && p.every(PICK_NAME)), cjRestricted: x => Array.isArray(x) && x.length <= 3 && x.every(p => Array.isArray(p) && p.length === 2 && p.every(PICK_NAME)),
    ixAt: PICK_TEXT, mdAt: PICK_TEXT, ixOutcomeKind: x => x === 'continuous' || x === 'binary', ixXKind: x => x === 'numbers' || x === 'two', ixModKind: x => x === 'groups' || x === 'number',
    /* job stats-g11-s3 (families/platecurve.js): plate normalisation, a standard curve and one curve. Columns and role words by name (at most 200 characters); typed rows and numbers as text; the words from a fixed list */
    pnValue: PICK_NAME, pnRole: PICK_NAME, pnPlate: PICK_NAME, pnGroup: PICK_NAME, pnCtrlLabel: PICK_NAME, pnBlankLabel: PICK_NAME, pnSampleLabel: PICK_NAME, scX: PICK_NAME, scY: PICK_NAME, scName: PICK_NAME, cvX: PICK_NAME, cvY: PICK_NAME, cvSem: PICK_NAME,
    pnTyped: PICK_TEXT, scTyped: PICK_TEXT, scTypedUnknown: PICK_TEXT, cvTyped: PICK_TEXT, scLloq: PICK_TEXT, scUloq: PICK_TEXT, caBase: PICK_TEXT, caMinHeight: PICK_TEXT, csNeighbours: PICK_TEXT,
    /* job stats-g10-s4 (families/bioassay.js): a benchmark dose, two assays of potency and the synergy of two drugs. Columns and names (at most 200 characters); typed rows and numbers as text; the words from a fixed list */
    bdDose: PICK_NAME, bdN: PICK_NAME, bdAffected: PICK_NAME, bdResponse: PICK_NAME, alPrep: PICK_NAME, alDose: PICK_NAME, alResponse: PICK_NAME, alStandard: PICK_NAME, dsA: PICK_NAME, dsB: PICK_NAME, dsResponse: PICK_NAME, dsNameA: PICK_NAME, dsNameB: PICK_NAME,
    bdBmr: PICK_TEXT, bdTyped: PICK_TEXT, alTyped: PICK_TEXT, dsTyped: PICK_TEXT, bdKind: x => x === 'quantal' || x === 'continuous', dsResponseIs: x => x === 'inhibition' || x === 'viability',
    pnSummary: x => x === 'mean' || x === 'median', pnNoBlank: x => x === 'yes', scModel: x => x === 'LL4' || x === 'LL5', cdOrder: x => x === '1' || x === '2',
  };
  function cleanPicks(v) {
    if (!isRec(v)) return null;
    const out = {};
    let n = 0;
    for (const id of Object.keys(v)) {
      if (n >= 20) break;
      /* a test id with a hyphen (cluster-summary, mixed-fallback-ladder of job stats-g7-s1) keeps no picks: neither has a field on its "You chose" page;
         a hyphenated test that gains one must be added to PICK_HYPHEN, never renamed (rule 8): job stats-g12-s1 added logrank-trend, weighted-logrank and parametric-survival */
      if (PICK_BAD.has(id) || !(/^[A-Za-z0-9_]{1,40}$/.test(id) || PICK_HYPHEN.has(id)) || !isRec(v[id])) continue;
      const f = v[id], o = {};
      for (const k of Object.keys(PICK_FIELDS)) if (Object.prototype.hasOwnProperty.call(f, k) && PICK_FIELDS[k](f[k])) o[k] = Array.isArray(f[k]) ? f[k].slice() : f[k];
      if (Object.keys(o).length) { out[id] = o; n++; }
    }
    return n ? out : null;
  }
  function cleanFigures(f) {
    if (!f || typeof f !== 'object' || Array.isArray(f)) return null;
    const out = {};
    if (LAYOUTS.includes(f.layout)) out.layout = f.layout;
    /* two factors: how the Result figure draws them (families/factors.js looks; job figure-words, 6 Dec 2026) */
    if (f.twoLayout === 'side' || f.twoLayout === 'panels' || f.twoLayout === 'lines') out.twoLayout = f.twoLayout;
    if (f.edited === true) out.edited = true;
    if (f.page && typeof f.page === 'object' && Array.isArray(f.page.figures) && f.page.figures.length && Number.isInteger(f.page.current)) {
      let text = ''; try { text = JSON.stringify(f.page); } catch { text = ''; }
      if (text && text.length <= FIGURES_MOST) out.page = JSON.parse(text);
    }
    return Object.keys(out).length ? out : null;
  }
  /* What the page is given is only what it reads; everything else the stored value held is kept aside here and put
     back by save() (job old-experiments, 3 Dec 2026: an old-form project carrying `experiments`, and any field or entry
     no page reads, was dropped by the next save). RAW links each page record to the stored record it came from (for
     form 2: the project and its first experiment); `aside` holds the stored value's other top-level fields and the
     entries no page can show (damaged, or past the limits below), written back after the page's own. Nothing aside is
     ever shown or trusted: it goes back to the storage exactly as it was read. */
  const ANALYSES_MOST = 30;
  function cleanAnalyses(v) {
    if (!Array.isArray(v) || !v.length) return null;
    const out = [];
    for (const a of v.slice(-ANALYSES_MOST)) {
      if (!isRec(a) || !str(a.id, 64) || !str(a.test, 64)) continue;
      let rec = null;
      try { rec = JSON.parse(JSON.stringify(a)); } catch { rec = null; }
      if (!rec) continue;
      out.push({
        id: str(rec.id, 64),
        label: str(rec.label, 120) || str(rec.test, 64),
        test: str(rec.test, 64),
        cfg: isRec(rec.cfg) ? rec.cfg : null,
        labels: isRec(rec.labels) ? rec.labels : null,
        picks: cleanPicks(rec.picks),
        result: isRec(rec.result) ? rec.result : null,
        figures: cleanFigures(rec.figures),
        at: Number.isFinite(rec.at) ? rec.at : Date.now(),
      });
    }
    return out.length ? out : null;
  }
  let RAW = new WeakMap(), aside = { top: {}, folders: [], projects: [] };
  const TOP = ['v', 'folders', 'projects'], FOLDER = ['id', 'name', 'open', 'parent'];
  /* the fields clean() gives a project record; a stored field of one of these names is the page's, and the page's value (or its absence) is saved */
  const PAGE = ['id', 'folder', 'name', 'title', 'mode', 'example', 'plan', 'sheet', 'result', 'runs', 'figures', 'picks', 'analyses', 'activeAnalysisId', 'dataNotIncluded', 'exportData', 'at', 'experiment', 'others'];
  const EXP = ['id', 'title', 'example', 'plan', 'sheet', 'result', 'runs', 'figures', 'picks', 'analyses', 'activeAnalysisId', 'dataNotIncluded', 'exportData'];   /* the same for a stored experiment (flat() puts the project's own fields over it) */
  const unknown = (r, known) => { const o = {}; if (isRec(r)) for (const k of Object.keys(r)) if (!known.includes(k)) o[k] = r[k]; return o; };
  /* a page record with the stored record's unknown fields under it */
  const keep = (rec, known) => Object.assign(unknown(RAW.get(rec), known), rec);
  /* the impossible-value rules set on the datasheet (sheet-checks.js, job stats-g1-s4): kept only in their own shape (a record with a list of
     rules, each naming its column; minimum and maximum numbers, allowed values numbers or text), copied so nothing else rides along */
  function valueRules(v) {
    if (!isRec(v) || !Array.isArray(v.rules) || !v.rules.length || v.rules.length > 1000) return null;
    const num = x => x === undefined || (typeof x === 'number' && Number.isFinite(x));
    const ok = r => isRec(r) && typeof r.column === 'string' && r.column.length <= 200 && num(r.min) && num(r.max) && (r.integer === undefined || typeof r.integer === 'boolean')
      && (r.allowed === undefined || (Array.isArray(r.allowed) && r.allowed.length <= 1000 && r.allowed.every(a => (typeof a === 'string' && a.length <= 200) || (typeof a === 'number' && Number.isFinite(a)))));
    if (!v.rules.every(ok)) return null;
    const rules = v.rules.map(r => ({ column: r.column, ...(r.min !== undefined ? { min: r.min } : {}), ...(r.max !== undefined ? { max: r.max } : {}), ...(r.integer ? { integer: true } : {}), ...(r.allowed ? { allowed: r.allowed.slice() } : {}) }));
    return { rules, ...(typeof v.sha256 === 'string' && /^[0-9a-f]{64}$/.test(v.sha256) ? { sha256: v.sha256 } : {}), version: 1 };
  }
  /* s is form 1 as the pages read it; src is the stored value it was made from (s itself, or form 2 before flat()) */
  function clean(s, src = s) {
    if (!s || typeof s !== 'object' || s.v !== 1 || !Array.isArray(s.folders) || !Array.isArray(s.projects)) return null;
    RAW = new WeakMap(); aside = { top: unknown(src, TOP), folders: [], projects: [] };
    const pick = (list, from, ok, most, side, make) => {
      const out = [];
      list.forEach((x, i) => { if (out.length < most && ok(x)) { const o = make(x); RAW.set(o, from[i]); out.push(o); } else side.push(from[i]); });
      return out;
    };
    const folders = pick(s.folders, src.folders, f => f && str(f.id, 64) && str(f.name, 120), 200, aside.folders, f => ({ id: f.id, name: f.name, open: !!f.open, ...(str(f.parent, 64) ? { parent: str(f.parent, 64) } : {}) }));
    const projects = pick(s.projects, src.projects, p => p && str(p.id, 64) && str(p.name, 120), 500, aside.projects, p => ({
      id: p.id, folder: str(p.folder, 64), name: p.name, title: str(p.title, 200) || p.name, ...(p.mode === 'quick' || p.mode === 'plan' ? { mode: p.mode } : {}), example: str(p.example, 32),
      plan: p.plan && typeof p.plan === 'object' && p.plan.answers && typeof p.plan.answers === 'object' ? { answers: p.plan.answers, sealed: p.plan.sealed && typeof p.plan.sealed === 'object' ? p.plan.sealed : null, ...(valueRules(p.plan.valueRules) ? { valueRules: valueRules(p.plan.valueRules) } : {}) } : { answers: {}, sealed: null },
      /* a stored datasheet is kept whatever its length (job sheet-size, 29 Nov 2026: one over 4 million characters was
         read as none and the next save wrote the project back without it). It was stored, so it fits the storage; the
         table limits (data.js LIMITS) are checked when it is opened, where shell.js says why and keeps it unchanged. */
      sheet: p.sheet && typeof p.sheet === 'object' && typeof p.sheet.csv === 'string' ? withSource(p.sheet) : null,
      result: p.result && typeof p.result === 'object' ? p.result : null,
      runs: runs(p.runs),
      ...(cleanFigures(p.figures) ? { figures: cleanFigures(p.figures) } : {}),
      ...(cleanPicks(p.picks) ? { picks: cleanPicks(p.picks) } : {}),
      ...(cleanAnalyses(p.analyses) ? { analyses: cleanAnalyses(p.analyses) } : {}),
      ...(str(p.activeAnalysisId, 64) ? { activeAnalysisId: str(p.activeAnalysisId, 64) } : {}),
      ...(p.dataNotIncluded === true ? { dataNotIncluded: true } : {}),
      ...(isRec(p.exportData) && Object.values(p.exportData).every(v => typeof v === 'boolean') ? { exportData: Object.assign({}, p.exportData) } : {}),
      at: Number.isFinite(p.at) ? p.at : Date.now(),
      /* form 2 only: the id of the experiment these fields belong to, and the project's further experiments */
      ...(isUuid(p.experiment) ? { experiment: p.experiment } : {}), ...(Array.isArray(p.others) && p.others.length ? { others: p.others.filter(isRec).slice(0, 500) } : {}),
    }));
    return { v: 1, folders, projects };
  }

  /* ---- the one-time move: each stored project becomes a project with one experiment (DESIGN.md, "Migration (rule 8):
     the storage key keeps its name; each stored project becomes a project with one experiment"). The move takes the
     stored value as it is, before any cleaning, so nothing in it is dropped: id, folder, name and at stay on the
     project, every other field (also one this Tally does not know) goes to the experiment unchanged, and an entry
     that is not a record stays where it was. back() undoes it exactly; the move is written only after back() has
     given the old value again, and the old value stays in the storage until the new one has replaced it in one write. */
  const isRec = v => !!v && typeof v === 'object' && !Array.isArray(v);
  const OWN = ['id', 'folder', 'name', 'at'];
  const isUuid = v => typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(v);
  /* a random id (UUID version 4, lower case: DESIGN.md H2), made once for an experiment; null where the browser gives no random numbers */
  function uuid() {
    const c = root.crypto; if (!c || typeof c.getRandomValues !== 'function') return null;
    const b = c.getRandomValues(new Uint8Array(16)); b[6] = (b[6] & 0x0f) | 0x40; b[8] = (b[8] & 0x3f) | 0x80;
    const h = Array.from(b, x => x.toString(16).padStart(2, '0')).join('');
    return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
  }
  const isForm1 = s => isRec(s) && s.v === 1 && Array.isArray(s.folders) && Array.isArray(s.projects);
  const isForm2 = s => isRec(s) && s.v === 2 && Array.isArray(s.folders) && Array.isArray(s.projects);
  /* form 1 to form 2; newId() gives each experiment its id. null when the value is not form 1 or an id cannot be made. */
  function toExperiments(old, newId = uuid) {
    if (!isForm1(old)) return null;
    /* a project that already has a field of that name is not moved (job old-experiments): the whole value stays form 1,
       shown as it is, and a save keeps the field unchanged (before, one experiment there made the undo fail, and more
       than one was moved with the project's own fields hidden from the pages) */
    if (old.projects.some(p => isRec(p) && 'experiments' in p)) return null;
    let ok = true;
    const projects = old.projects.map(p => {
      if (!isRec(p)) return p;
      const pr = {}, ex = { id: newId() };
      if (!isUuid(ex.id)) ok = false;
      for (const k of Object.keys(p)) (OWN.includes(k) ? pr : ex)[k] = p[k];
      pr.experiments = [ex];
      return pr;
    });
    return ok ? Object.assign({}, old, { v: 2, projects }) : null;
  }
  /* form 2 back to form 1, exactly: the experiment's id is the only thing left out */
  function back(now) {
    if (!isForm2(now)) return null;
    return Object.assign({}, now, { v: 1, projects: now.projects.map(p => {
      if (!isRec(p) || !Array.isArray(p.experiments) || p.experiments.length !== 1 || !isRec(p.experiments[0])) return p;
      const o = Object.assign({}, p.experiments[0]); delete o.id;
      for (const k of OWN) if (k in p) o[k] = p[k];
      return o;
    }) });
  }
  /* the same value, whatever the order of the fields */
  const same = (a, b) => {
    if (a === b) return true;
    if (Array.isArray(a) || Array.isArray(b)) return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((v, i) => same(v, b[i]));
    if (!isRec(a) || !isRec(b)) return false;
    const ka = Object.keys(a), kb = Object.keys(b);
    return ka.length === kb.length && ka.every(k => Object.prototype.hasOwnProperty.call(b, k) && same(a[k], b[k]));
  };
  /* form 2 as the pages work on it: one record per project, the project with its first experiment. `experiment` is
     that experiment's id; `others` holds any further experiments untouched (no page shows them yet), so a save keeps them. */
  function flat(now) {
    return { v: 1, folders: now.folders, projects: now.projects.map(p => {
      if (!isRec(p)) return p;
      const all = Array.isArray(p.experiments) ? p.experiments.filter(isRec) : [], e = all[0] || {};
      const o = Object.assign({}, e, { experiment: e.id, others: all.slice(1) }); delete o.id;
      for (const k of OWN) o[k] = p[k];
      return o;
    }) };
  }
  /* the pages' records as form 2; an experiment made on this visit gets its id here, once. null when an id cannot be made. */
  function nested(st) {
    /* an experiment without an id gets one first; where none can be made (no random numbers) there is no form 2 to write */
    for (const p of st.projects) if (!isUuid(p.experiment)) { const id = uuid(); if (!isUuid(id)) return null; p.experiment = id; }
    /* every field of the page's record goes to the experiment (before, dataNotIncluded and any field not named here were dropped);
       the stored project's and experiment's fields no page reads come back under the page's */
    return Object.assign({}, aside.top, { v: 2, folders: st.folders.map(f => keep(f, FOLDER)).concat(aside.folders), projects: st.projects.map(p => {
      const was = RAW.get(p), first = isRec(was) && Array.isArray(was.experiments) ? was.experiments.find(isRec) : null, ex = { id: p.experiment };
      Object.assign(ex, unknown(first, EXP));
      for (const k of Object.keys(p)) if (!OWN.includes(k) && k !== 'experiment' && k !== 'others') ex[k] = p[k];
      return Object.assign(unknown(was, [...OWN, 'experiments']), { id: p.id, folder: p.folder, name: p.name, at: p.at,
        experiments: [ex, ...(Array.isArray(p.others) ? p.others : [])] });
    }).concat(aside.projects) });
  }
  /* MOVE: whether a stored form 1 is moved to form 2 when it is read. On since 29 Nov 2026 (Daniel's yes, raw file
     2026-11-29-daniel-move-on-project-opens-in-dashboard): the move runs once, keeps the old value until the new one is
     written and read back, and leaves the old value readable if that fails. The old text is first copied, once, to
     'tally.projects.v1-backup' (read back; no copy, no move; a stale copy is replaced while form 1 stands; never written once moved) for an older Tally on the same machine. Tally reads both forms, keeps a stored
     form 2 as form 2, and a new store begins as form 2. Tests: tests/project-store.test.mjs, tests/storage-names.test.mjs. */
  let MOVE = true;
  let store = null, form = 1, newer = false, unreadable = false;
  /* the empty project Tally opens on (shell.js, clean launch): kept in this visit only, never stored, until the person
     does something (a key or a click) and something is then saved; Projects drops it when nothing was (job ux-clean-launch) */
  let draftId = null, draftArmed = false;
  /* reads the stored value; moves it first when it is form 1 and MOVE is on. Never throws; a value it cannot
     read, or one written by a newer Tally, is left exactly as it is. */
  /* the old text is copied once to its own name before the move, so an older Tally still has it; written first and read
     back, never written or removed again. false (no move) when it cannot be kept. */
  function backedUp(text) {
    try {
      const had = localStorage.getItem(BACKUP);
      if (had === text) return true;   /* a copy that differs is stale (a failed move, then form 1 saved again): replaced */
      localStorage.setItem(BACKUP, text);
      return localStorage.getItem(BACKUP) === text;
    } catch { return false; }
  }
  function moveStored() {
    let text = null, s = null;
    try { text = localStorage.getItem(KEY); } catch { return null; }
    /* stored text that is not JSON, or not a form this Tally knows, is never written over (fix round 1 of job
       sheet-size, 29 Nov 2026: the example project replaced it on the next save); an empty value is nothing stored */
    try { s = JSON.parse(text || 'null'); } catch { unreadable = true; return null; }
    if (!text && MOVE && uuid()) form = 2;   /* nothing stored: nothing to move, a new store starts in form 2 */
    if (isForm2(s)) { form = 2; return clean(flat(s), s); }
    if (isRec(s) && typeof s.v === 'number' && s.v > 2) { newer = true; return null; }
    if (!isForm1(s)) { if (text) unreadable = true; return null; }
    if (MOVE) {
      const now = toExperiments(s);
      if (now && same(back(now), s) && backedUp(text)) {
        let kept = false;
        try { const out = JSON.stringify(now); localStorage.setItem(KEY, out); kept = localStorage.getItem(KEY) === out; } catch { kept = false; }
        if (kept) { form = 2; return clean(flat(now), now); }
        /* the write did not hold (full or private storage): put back what was there if anything else is */
        try { if (localStorage.getItem(KEY) !== text) localStorage.setItem(KEY, text); } catch { /* nothing more can be done */ }
      }
    }
    return clean(s);
  }
  function load() {
    if (store) return store;
    store = moveStored();
    if (!store) store = seed();
    let text = null; try { text = localStorage.getItem(KEY); } catch { /* no storage */ }
    remember(text);
    return store;
  }
  /* Two tabs or windows of the page share one storage (job two-tabs, 10 Dec 2026: tab B's save wrote its own old copy
     and tab A's change to another project was lost). `lastStored` is the stored text this tab last read or wrote and
     `snap` each folder's and project's record as it was then; a record that differs from its snap was changed here.
     sync() takes in what another tab stored since:
     - a record changed here stays as this tab has it (the later write wins for that record);
     - every other record, the open project's too, becomes the stored one, in place, so a page holding it sees it;
     - a record removed in either tab stays removed unless this tab changed it; a new one in either tab is kept;
     - the open project removed in another tab stays open here but is not stored again unless this tab changes it
       (`gone`); it leaves memory when another project or Home is opened, so the pages never lose their project.
     The desktop program has one window and no other writer, so it keeps no copies of the records (null: changed here). */
  const DESKTOP = !!(root.__TAURI_INTERNALS__ && root.__TAURI_INTERNALS__.invoke);
  let lastStored = null, snap = { folders: new Map(), projects: new Map() }, drawWanted = false, openWanted = false, lastConflict = null;
  const gone = new Set(), savedHere = new Set();
  const snapOf = list => new Map(list.filter(isRec).map(x => [x.id, DESKTOP ? null : JSON.stringify(x)]));
  function remember(text) { lastStored = text; snap = { folders: snapOf(store.folders), projects: snapOf(store.projects) }; }
  const changedHere = (o, was) => !was.has(o.id) || was.get(o.id) === null || was.get(o.id) !== JSON.stringify(o);
  function sync(fromSave = false) {
    if (!store || unreadable || newer) return false;
    let text = null; try { text = localStorage.getItem(KEY); } catch { return false; }
    if (text === lastStored) return false;
    const oldRaw = RAW, fresh = moveStored() || (unreadable || newer ? null : seed());
    if (!fresh) return false;   /* another tab stored what this one cannot read, or a newer form: save() says so and writes nothing */
    const next = { folders: new Map(), projects: new Map() };
    const conflicts = [];
    const merge = (ours, theirs, was, now, projects) => {
      const mine = new Map(ours.filter(isRec).map(x => [x.id, x])), out = [];
      for (const t of theirs) {
        const o = mine.get(t.id);
        if (!o) { if (!was.has(t.id)) { out.push(t); now.set(t.id, JSON.stringify(t)); } continue; }   /* new elsewhere: kept; removed here: stays removed */
        mine.delete(t.id); if (projects) gone.delete(o.id);
        if (changedHere(o, was)) {
          const before = was.has(o.id) ? was.get(o.id) : null;
          const theirStr = JSON.stringify(t), ourStr = JSON.stringify(o);
          if (projects && before !== null && theirStr !== before && theirStr !== ourStr) {
            conflicts.push({ kind: fromSave ? 'overwrote_other' : 'unsaved_clash', id: o.id, name: o.name || o.title || o.id, replaced: t });
          }
          now.set(o.id, before);
        } else {
          const before = was.get(o.id);
          const prevCopy = projects && before !== null ? JSON.parse(before) : null;
          for (const k of Object.keys(o)) delete o[k];
          Object.assign(o, t); now.set(o.id, JSON.stringify(o));
          if (projects && now.get(o.id) !== before) {
            if (o.id === current.id) openWanted = true;
            if (savedHere.has(o.id) || o.id === current.id) {
              conflicts.push({ kind: 'replaced_here', id: o.id, name: o.name || o.title || o.id, replaced: prevCopy });
            }
          }
        }
        RAW.set(o, RAW.get(t)); out.push(o);
      }
      /* not stored any more: new here, changed here after another tab removed it, or the open project (kept, not stored) */
      for (const o of mine.values()) {
        const here = changedHere(o, was), open = projects && o.id === current.id;
        if (!here && !open) continue;
        if (!here) gone.add(o.id);
        if (oldRaw.has(o)) RAW.set(o, oldRaw.get(o));
        if (was.has(o.id)) now.set(o.id, was.get(o.id));
        out.push(o);
      }
      return out;
    };
    const folders = merge(store.folders, fresh.folders, snap.folders, next.folders, false);
    const projects = merge(store.projects, fresh.projects, snap.projects, next.projects, true);
    store.folders.splice(0, store.folders.length, ...folders);
    store.projects.splice(0, store.projects.length, ...projects);
    lastStored = text; snap = next; drawWanted = true;
    if (conflicts.length) {
      const c = conflicts[0];
      lastConflict = c;
      if (c.kind === 'overwrote_other') tell(tr('Another tab changed "{name}" too; this tab\'s version was saved and replaced the other tab\'s edit.', { name: c.name }), 'error');
      else if (c.kind === 'unsaved_clash') tell(tr('Another tab changed "{name}" while you had unsaved edits here; saving will replace the other tab\'s version.', { name: c.name }), 'error');
      else tell(tr('Another tab changed "{name}"; this tab now shows the other tab\'s version and your earlier edit was replaced.', { name: c.name }), 'error');
    }
    return true;
  }
  /* the open project removed in another tab and not changed here leaves memory once it is no longer open */
  function dropGone() {
    if (!store || !gone.size) return;
    for (const id of [...gone]) if (id !== current.id) {
      gone.delete(id);
      const i = store.projects.findIndex(p => p.id === id);
      if (i >= 0 && !changedHere(store.projects[i], snap.projects)) store.projects.splice(i, 1);
    }
  }
  /* Home, the left project list, or the open project's page drawn again from what another tab stored. Never while the
     person is typing in a field (a name being typed, a cell being edited): then once the field loses focus. */
  let waiting = false;
  function redraw() {
    const S = root.TallyShell, d = root.document;
    if (!drawWanted || !S || !d) return;
    const f = d.activeElement;
    if (f && (/^(INPUT|TEXTAREA|SELECT)$/.test(f.tagName) || f.isContentEditable)) {
      if (!waiting) { waiting = true; f.addEventListener('blur', () => { waiting = false; setTimeout(redraw); }, { once: true }); }
      return;
    }
    drawWanted = false;
    const home = d.getElementById('home');
    if (home && !home.hidden) S.shown('home');
    else if (openWanted && S.reopen) S.reopen();
    else if (d.body && d.body.classList.contains('inproj')) S.renderRail();
    openWanted = false;
  }
  /* another tab stored the projects: a datasheet change typed here and not yet saved goes in first (so it is kept),
     then the stored projects are taken in and the page drawn again */
  if (root.addEventListener) root.addEventListener('storage', e => {
    if (e.key !== KEY && e.key !== null) return;
    const S = root.TallyShell;
    if (S && S.pending && S.pending()) S.flush();
    sync();
    redraw();
  });
  /* A save the storage refuses (full, or a private window) leaves the stored copy exactly as it was: setItem either
     writes the whole value or throws, and nothing smaller is ever written in its place. The user is told once, when
     saving stops holding, and again once it holds (job sheet-size, 29 Nov 2026; until then it passed without a word).
     Every later change tries again. The storage is about 5 million characters for all of Tally's names together
     (Chromium 10 MiB counted as 2 bytes a character; WebKit 5 MiB: LOG of job sheet-size), so no limit is set here:
     the write itself is the only exact test. Gives true when written.
     The words name the one save the page has (the Help menu's "Save the datasheet as CSV…"; the project file has no
     button yet), and the error is said again whenever the message area no longer shows it (fix round 1). */
  let failing = false, unreadTold = false;
  const tell = (text, kind) => { const A = root.TallyApp; if (A && typeof A.say === 'function') A.say(text, kind); };
  const showing = text => { const m = root.document && typeof root.document.getElementById === 'function' ? root.document.getElementById('msg') : null; return !m || (!m.hidden && m.textContent === text); };   /* no message area (no page): nothing to check, said once */
  const KEEP = () => tr('Use Save the datasheet as CSV in the Help menu to keep the table as a file; other changes last until Tally is closed.');
  function told(ok) {
    if (ok) { if (failing) { failing = false; tell(tr('Your changes are stored on this computer again.'), 'info'); } return; }
    const text = tr('Your latest changes are not stored on this computer: its storage for Tally is full or switched off.') + ' ' + KEEP();
    if (!failing || !showing(text)) tell(text, 'error');
    failing = true;
  }
  function save() {
    if (unreadable) {   /* the stored text stays byte for byte; the projects last this visit */
      const text = tr('Tally could not read the projects stored on this computer, so it leaves them as they are and stores nothing there.') + ' ' + KEEP();
      if (!unreadTold || !showing(text)) tell(text, 'error');
      unreadTold = true;
      return false;
    }
    if (newer) return false;   /* work stored by a newer Tally is never written over by this one; the projects last this visit */
    const editedIds = store ? store.projects.filter(p => isRec(p) && changedHere(p, snap.projects)).map(p => p.id) : [];
    sync(true);   /* what another tab stored since is taken in first, so no other project is written back as it was */
    if (unreadable || newer) return save();
    /* form 2 only when the stored value is form 2: read as such, moved with success, or begun as such. After a move
       that did not succeed the old form is written as before, and the next visit moves the stored value itself. */
    if (draftId && draftArmed) draftId = null;
    /* the open project another tab removed is stored again only once it is changed here */
    for (const id of [...gone]) { const p = store.projects.find(x => x.id === id); if (!p || changedHere(p, snap.projects)) gone.delete(id); }
    const all = store.projects;
    let shown = all;
    if (draftId) { shown = shown.filter(p => p.id !== draftId); if (shown.length === all.length) draftId = null; }
    if (gone.size) shown = shown.filter(p => !gone.has(p.id));
    store.projects = shown;
    let out;
    try { out = form === 2 ? nested(store) : Object.assign({}, aside.top, { v: 1, folders: store.folders.map(f => keep(f, FOLDER)).concat(aside.folders), projects: store.projects.map(p => keep(p, PAGE)).concat(aside.projects) }); }
    finally { store.projects = all; }
    if (!out) return false;   /* no id for a new experiment: nothing is written, the stored value stays, the projects last this visit */
    let ok = true;
    const text = JSON.stringify(out);
    try { localStorage.setItem(KEY, text); } catch { ok = false; }
    if (ok) { remember(text); for (const id of editedIds) savedHere.add(id); }
    told(ok);
    return ok;
  }

  /* ---- the list of runs as the lines of runs.jsonl (file-formats SPEC.md 1.6.13; read by shared/oscail-format
     tally.rs, RUN_FIELDS and fn runs). Pure: nothing is written here; the project file's writer adds the lines.
     Every line carries all eleven fields in this order; a value that was not recorded is null, never invented.
     at:   the page keeps the moment with thousandths of a second ("2026-11-28T09:15:02.345Z"); the file's moment has
           none (tally.rs is_moment: exactly YYYY-MM-DDThh:mm:ssZ), so they are cut off, never rounded up.
     alpha, p: numbers on the page, text in the file (SPEC 1.5 rule 5): the shortest text that reads back as the same number.
     pairs: a count, a whole number from 0. dataSha, planSha: 64 lower-case hexadecimal characters.
     A run whose time or test cannot be written is left out and named in `left`; any other value that does not fit
     the file's form becomes null and is named in `emptied`. The file is append only: a line once written is never
     made again from the page's record (the file's own text of alpha and p is the record). */
  const RUN_FIELDS = ['at', 'test', 'name', 'alpha', 'control', 'pairs', 'p', 'shown', 'dataSha', 'planSha', 'reason'];
  /* text the strict JSON reader takes: no half of a surrogate pair */
  const whole = t => { for (let i = 0; i < t.length; i++) { const c = t.charCodeAt(i); if (c >= 0xd800 && c <= 0xdbff) { const d = t.charCodeAt(i + 1); if (!(d >= 0xdc00 && d <= 0xdfff)) return false; i++; } else if (c >= 0xdc00 && c <= 0xdfff) return false; } return true; };
  const chars = t => { let n = 0; for (const _ of t) n++; return n; };   /* characters as tally.rs counts them */
  /* a real moment in the file's form, as tally.rs is_moment and is_day decide it */
  function isMoment(t) {
    const m = typeof t === 'string' ? /^(\d{4})-(\d\d)-(\d\d)T(\d\d):(\d\d):(\d\d)Z$/.exec(t) : null; if (!m) return false;
    const [y, mo, d, h, mi, sec] = m.slice(1).map(Number), leap = y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0);
    const last = [31, 28 + (leap ? 1 : 0), 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][mo - 1];
    return !!last && d >= 1 && d <= last && h < 24 && mi < 60 && sec < 60;
  }
  const fileMoment = t => { const m = typeof t === 'string' ? /^(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d)(?:\.\d+)?Z$/.exec(t) : null; return m && isMoment(m[1] + 'Z') ? m[1] + 'Z' : null; };
  const isSha = t => typeof t === 'string' && /^[0-9a-f]{64}$/.test(t);
  const isNumText = t => /^-?(?:\d+(?:\.\d+)?)(?:[eE][+-]?\d+)?$/.test(t);
  /* one run of the page as one line's object: { line, emptied: [field] }, or { line: null, why: 'at' | 'test' } */
  function runLine(r) {
    r = r && typeof r === 'object' ? r : {};
    const at = fileMoment(r.at); if (!at) return { line: null, why: 'at' };
    if (typeof r.test !== 'string' || !whole(r.test) || chars(r.test) < 1 || chars(r.test) > 64) return { line: null, why: 'test' };
    const emptied = [], no = k => { emptied.push(k); return null; };
    const text = (k, max) => { const v = r[k]; return v === '' || v === null || v === undefined ? null : typeof v === 'string' && whole(v) && chars(v) <= max ? v : no(k); };
    const numText = k => { const v = r[k]; return v === null || v === undefined ? null : typeof v === 'number' && Number.isFinite(v) ? String(v) : no(k); };
    const sha = k => { const v = r[k]; return v === null || v === undefined || v === '' ? null : isSha(v) ? v : no(k); };
    const pairs = r.pairs === null || r.pairs === undefined ? null : Number.isSafeInteger(r.pairs) && r.pairs >= 0 ? r.pairs : no('pairs');
    const line = { at, test: r.test, name: text('name', TEXT_MOST), alpha: numText('alpha'), control: text('control', TEXT_MOST), pairs, p: numText('p'), shown: text('shown', TEXT_MOST),
      dataSha: sha('dataSha'), planSha: sha('planSha'), reason: text('reason', 500) };
    emptied.sort((a, b) => RUN_FIELDS.indexOf(a) - RUN_FIELDS.indexOf(b));
    return { line, emptied };
  }
  /* the page's runs, oldest first, as the bytes of runs.jsonl: one object and one line feed per run, nothing else */
  function runsToJsonl(list) {
    const out = { text: '', lines: 0, left: [], emptied: [] };
    (Array.isArray(list) ? list : []).forEach((r, index) => {
      const x = runLine(r);
      if (!x.line) { out.left.push({ index, why: x.why }); return; }
      out.text += JSON.stringify(x.line) + '\n'; out.lines++;
      for (const field of x.emptied) out.emptied.push({ index, field });
    });
    return out;
  }
  /* the reverse, for reading: the text of runs.jsonl to the page's runs, each line checked as tally.rs checks it
     (the eleven fields, their types, a real moment, the lengths). { ok: true, runs } or { ok: false, line, why },
     line counted from 1; never throws, and a refused file gives no runs at all. A field the specification does
     not name is passed over (SPEC 1.5 rule 6). Where the page has no word for "not recorded" it keeps '' (name,
     control, shown, reason); alpha and p are numbers on the page, null when the file's text is not a number.
     A valid file that the store above cannot keep whole is refused too, never read in part (fix round 2, 29 Nov
     2026): more than RUNS_MOST runs (why 'too-many-runs', line the first run too many), or a name, control or shown
     text over TEXT_MOST characters (why 'name-too-long' and so on). The file's own rules set no such limits; read in
     part and saved, the file would no longer begin with its earlier lines, which the append-only rule refuses.
     Holding more belongs to the project file (part B). */
  function runsFromJsonl(text) {
    if (typeof text !== 'string') return { ok: false, line: 0, why: 'text' };
    if (text === '') return { ok: true, runs: [] };
    if (!text.endsWith('\n')) return { ok: false, line: text.split('\n').length, why: 'line-feed' };
    const lines = text.slice(0, -1).split('\n'), out = [];
    if (lines.length > RUNS_MOST) return { ok: false, line: RUNS_MOST + 1, why: 'too-many-runs' };
    for (let i = 0; i < lines.length; i++) {
      const bad = why => ({ ok: false, line: i + 1, why }), t = lines[i];
      if (t[0] !== '{' || t[t.length - 1] !== '}') return bad('object');
      let o; try { o = JSON.parse(t); } catch { return bad('json'); }
      if (!isRec(o)) return bad('object');
      for (const k of RUN_FIELDS) if (!Object.prototype.hasOwnProperty.call(o, k)) return bad(k);
      if (!isMoment(o.at)) return bad('at');
      if (typeof o.test !== 'string' || chars(o.test) < 1 || chars(o.test) > 64) return bad('test');
      for (const k of ['name', 'alpha', 'control', 'p', 'shown', 'reason']) if (o[k] !== null && typeof o[k] !== 'string') return bad(k);
      if (o.pairs !== null && !(Number.isSafeInteger(o.pairs) && o.pairs >= 0)) return bad('pairs');
      for (const k of ['dataSha', 'planSha']) if (o[k] !== null && !isSha(o[k])) return bad(k);
      if (o.reason !== null && chars(o.reason) > 500) return bad('reason');
      for (const k of ['name', 'control', 'shown']) if (o[k] !== null && (o[k].length > 2 * TEXT_MOST || chars(o[k]) > TEXT_MOST)) return bad(k + '-too-long');
      const n = k => (o[k] !== null && isNumText(o[k]) && Number.isFinite(Number(o[k])) ? Number(o[k]) : null);
      out.push({ at: o.at, test: o.test, name: o.name || '', alpha: n('alpha'), control: o.control || '', pairs: o.pairs, p: n('p'), shown: o.shown || '', dataSha: o.dataSha, planSha: o.planSha, reason: o.reason || '' });
    }
    return { ok: true, runs: out };
  }

  const current = { id: null };
  const project = id => load().projects.find(p => p.id === (id || current.id)) || null;

  /* ---- the project file on the desktop (file-formats SPEC.md Part 1; src-tauri/src/project_file.rs). Only inside
     Tally's desktop program: in a plain browser both give { ok: false, why: 'desktop' } and call nothing. The desktop
     shows the system's own Open and Save dialogs and gives back the path chosen; the page only hands that path back.
     What is sent: the project's name and, for each experiment, its id, its name and its runs as the lines of
     runs.jsonl. The file is append only (SPEC 1.6.13): the lines read from it, or last saved to it, go back byte for
     byte and only runs added since are made from the page's record. Paths and those lines last this visit only.
     Each gives { ok: true, ... } or { ok: false, why } ('cancel', 'project', 'refused' with the desktop's message,
     and for opening 'experiments', 'runs', 'name'). Nothing on the page calls these yet (no released design). */
  const desk = () => (root.__TAURI_INTERNALS__ && typeof root.__TAURI_INTERNALS__.invoke === 'function' ? root.__TAURI_INTERNALS__ : null);
  const files = new Map();   /* page project id -> its file's path */
  const inFile = new Map();  /* experiment id -> { text, count }: runs.jsonl as in the file, and how many runs that is */
  const expsOf = p => [{ id: p.experiment, title: p.title || p.name, runs: p.runs }, ...(Array.isArray(p.others) ? p.others.filter(isRec) : [])];
  function runsText(e) {
    const list = Array.isArray(e.runs) ? e.runs : [], had = inFile.get(e.id);
    return had ? had.text + runsToJsonl(list.slice(had.count)).text : runsToJsonl(list).text;
  }
  /* why the desktop refused to open a project, or held back an experiment's runs (codes from project_file.rs,
     OPEN_REFUSED and HELD), in words; a code it does not know gets the general words, never the raw text */
  const OPEN_WORDS = {
    'not-a-project': () => tr('This is not a Tally project file. Choose a file ending in .tally.'),
    'cannot-read': () => tr('Tally could not read this file. Check that it is still there and try again.'),
    'newer-tally': () => tr('This project was made by a newer Tally. Update Tally to open it.'),
    'damaged': () => tr('This project file is damaged, so Tally does not open it. Open its last good save instead.'),
    'checks-fail': () => tr('This project file does not pass its checks, so Tally does not open it yet. Open its last good save instead.'),
    'cannot-check-yet': () => tr('This project holds seals, a signature or a trail that this Tally cannot check yet. Update Tally to open it.'),
  };
  const openWords = code => (Object.prototype.hasOwnProperty.call(OPEN_WORDS, code) ? OPEN_WORDS[code]() : tr('Tally could not open this project. Try again, or choose another file.'));
  const HELD_WORDS = {
    'too-many-runs': () => tr('This experiment has more runs than Tally shows. They stay in the project file, and new runs are saved after them.'),
    'too-large': () => tr('The runs of this experiment are too large to show here. They stay in the project file, and new runs are saved after them.'),
    'not-text': () => tr('The runs of this experiment could not be read here. They stay in the project file as they are.'),
  };
  async function saveFile(id, asNew = false) {
    const d = desk(); if (!d) return { ok: false, why: 'desktop' };
    const p = project(id); if (!p) return { ok: false, why: 'project' };
    if (!isUuid(p.experiment)) { const u = uuid(); if (!isUuid(u)) return { ok: false, why: 'project' }; p.experiment = u; save(); }
    const exps = expsOf(p);
    if (exps.some(e => !isUuid(e.id))) return { ok: false, why: 'project' };
    try {
      let path = files.get(p.id) || null;
      if (!path || asNew) {
        path = await d.invoke('project_save_as', { name: p.name, from: path });
        if (!path) return { ok: false, why: 'cancel' };
      }
      const sent = exps.map(e => { const had = inFile.get(e.id); return { id: e.id, name: str(e.title, 200) || p.name, runs: runsText(e), count: Array.isArray(e.runs) ? e.runs.length : 0, held: had && had.held ? had.held : null }; });
      /* an experiment whose runs were held back at open sends only its new runs, with the reason it came with */
      const r = await d.invoke('project_save', { path, project: { name: p.name, experiments: sent.map(({ id: i, name, runs: t, held }) => (held ? { id: i, name, runs: t, held } : { id: i, name, runs: t })) } });
      files.set(p.id, r && typeof r.path === 'string' ? r.path : path);
      for (const e of sent) inFile.set(e.id, e.held ? { text: '', count: e.count, held: e.held } : { text: e.runs, count: e.count });
      return { ok: true, path: files.get(p.id), lastGood: !!(r && r.last_good_replaced) };
    } catch (e) { return { ok: false, why: 'refused', message: String(e) }; }
  }
  /* ---- "Include the data" on an export (job include-data, 1 Dec 2026; SPEC 1.11). One constant gives the default:
     ticked (Daniel, 28 Nov 2026, "When exporting, an experiment should include the data. Yes, it should automatically be ticked").
     The trial's Copy all says "Your raw data have not been included, unless you choose to include them." (Daniel, 1 Dec); that
     text sends no data values at all (qflow.js rows()), so the two do not meet. The last choice for a project's export is kept
     on the project (exportData.project), so it is the same next time. What data leave the computer is the desktop's to cut:
     project_export takes the tick as a plain true or false and the library leaves the files out (shared/oscail-format). ---- */
  const DEFAULT_INCLUDE_DATA = true;
  const includeOf = p => (p && isRec(p.exportData) && typeof p.exportData.project === 'boolean' ? p.exportData.project : DEFAULT_INCLUDE_DATA);
  function setInclude(p, value) { if (!p) return; p.exportData = Object.assign({}, isRec(p.exportData) ? p.exportData : {}, { project: !!value }); save(); }
  /* a copy of the project file, with the data or without them; the project is saved first, so the copy is the project as it is */
  async function exportFile(id, includeData) {
    const d = desk(); if (!d) return { ok: false, why: 'desktop' };
    const p = project(id); if (!p) return { ok: false, why: 'project' };
    const yes = typeof includeData === 'boolean' ? includeData : includeOf(p);
    const saved = await saveFile(id);
    if (!saved.ok) return saved;
    try {
      const path = await d.invoke('project_export', { name: p.name, from: files.get(p.id), experiment: p.experiment, includeData: yes });
      if (!path) return { ok: false, why: 'cancel' };
      setInclude(p, yes);
      return { ok: true, path, includeData: yes };
    } catch (e) { return { ok: false, why: 'refused', message: String(e) }; }
  }
  /* what the exported file holds with the tick on: this experiment's runs (project_file.rs saves the project, the experiments
     and runs.jsonl; the sheets are not in the file yet, so none is named); with it off, nothing is added to name */
  const exportSent = (p, yes) => (yes ? tr('Sent with it: the runs of {name}', { name: str(p && p.title, 200) || (p && p.name) || '' }) : '');
  /* the window: one tick, the sheets named, and what happens if it is left unticked; every text from a file goes in as text, never as markup */
  function exportWindow(id) {
    const p = project(id); if (!p) return null;
    const doc = root.document, U = root.UI;
    let yes = includeOf(p);
    const msg = el('p', { class: 'ex-msg', 'aria-live': 'polite' });
    const box = U.check({ label: tr('Include the data'), checked: yes, onChange: v => { yes = v; list.hidden = !yes; } });
    const list = el('p', { class: 'ex-sheets', hidden: !yes, text: exportSent(p, yes) });
    const go = U.button(tr('Export'), async () => {
      go.disabled = true; msg.textContent = '';
      const r = await exportFile(id, yes);
      go.disabled = false;
      if (r.ok) { msg.textContent = r.includeData ? tr('Exported with the data.') : tr('Exported. Data not included.'); return; }
      if (r.why !== 'cancel') msg.textContent = tr('Nothing was exported.');
    }, 'primary');
    const dlg = el('dialog', { class: 'dlg', 'aria-label': tr('Export experiment') }, el('h2', { text: tr('Export experiment') }), box, list, msg,
      el('div', { class: 'btns end' }, U.button(tr('Close'), () => dlg.close()), go));
    dlg.addEventListener('close', () => dlg.remove());
    doc.body.append(dlg); dlg.showModal();
    return dlg;
  }
  async function openFile() {
    const d = desk(); if (!d) return { ok: false, why: 'desktop' };
    let r;
    try { r = await d.invoke('project_open', {}); } catch (e) { return { ok: false, why: 'refused', code: typeof e === 'string' ? e : null, message: openWords(e) }; }
    if (!r) return { ok: false, why: 'cancel' };
    if (!str(r.name, 120)) return { ok: false, why: 'name' };
    const list = Array.isArray(r.experiments) ? r.experiments : [];
    if (!list.length || list.some(e => !isRec(e) || !isUuid(e.id) || typeof e.runs !== 'string' || (e.held !== undefined && !Object.prototype.hasOwnProperty.call(HELD_WORDS, e.held)))) return { ok: false, why: 'experiments' };
    /* runs held back by the desktop: none shown, the file keeps them; the project opens all the same */
    const read = list.map(e => ({ e, got: e.held ? { ok: true, runs: [] } : runsFromJsonl(e.runs) }));
    if (read.some(x => !x.got.ok)) return { ok: false, why: 'runs' };
    const [first, ...rest] = read;
    const p = { id: uid('p-'), folder: null, name: r.name, title: str(first.e.name, 200) || r.name, example: null, plan: { answers: {}, sealed: null }, sheet: null, result: null,
      runs: first.got.runs, at: Date.now(), experiment: first.e.id, others: rest.map(x => ({ id: x.e.id, title: str(x.e.name, 200) || r.name, runs: x.got.runs })) };
    if (!p.others.length) delete p.others;
    if (r.data_not_included === true) p.dataNotIncluded = true;   /* an export made without the data (SPEC 1.11): said on open and on the report */
    load().projects.push(p); save();
    files.set(p.id, String(r.path));
    for (const x of read) inFile.set(x.e.id, x.e.held ? { text: '', count: 0, held: x.e.held } : { text: x.e.runs, count: x.got.runs.length });
    const held = read.filter(x => x.e.held).map(x => ({ experiment: x.e.id, why: x.e.held, message: HELD_WORDS[x.e.held]() }));
    return { ok: true, id: p.id, path: String(r.path), held, dataNotIncluded: !!r.data_not_included };
  }

  /* "Save a copy": the copy is written, and Save goes on writing to the project's own file */
  async function saveCopy(id) {
    const was = files.get(id) || null, r = await saveFile(id, true);
    if (r.ok && was) files.set(id, was);
    return r;
  }

  /* frees what the desktop holds for a project's file (job project-file-2); its next save asks where, as a new one */
  async function closeFile(id) {
    const d = desk(), p = project(id), path = p ? files.get(p.id) : null;
    if (!path) return;
    files.delete(p.id);
    for (const e of expsOf(p)) inFile.delete(e.id);
    if (d) { try { await d.invoke('project_close', { path }); } catch { /* nothing held: nothing to free */ } }
  }

  /* status words of the left list */
  function status(p) {
    const plan = p.plan.sealed ? (p.plan.sealed.record && p.plan.sealed.record.dataEntered ? tr('Plan written') : tr('Sealed')) : Object.keys(p.plan.answers).length ? tr('Draft') : tr('Not yet');
    const sheet = !p.sheet && !p.example ? tr('Not yet') : p.sheet && p.sheet.complete ? tr('Complete') : tr('Collecting');
    const result = p.result ? tr('Ready') : tr('Not yet');
    return { plan, data: sheet, result, figures: tr('Not yet'), report: p.sheet && p.sheet.complete ? tr('Draft') : tr('Not yet') };
  }
  /* what needs attention: cells marked for attention in the datasheet (sheet M1). Round 22: with nothing, the
     button stays, grey, without a count, and opens to one line. */
  function attention(p) {
    const out = [];
    const marks = p && p.sheet && p.sheet.meta && p.sheet.meta.marks && typeof p.sheet.meta.marks === 'object' ? p.sheet.meta.marks : {};
    for (const m of Object.values(marks)) if (m && m.kind === 'attn' && str(m.text, 300)) out.push(m.text);
    return out;
  }

  /* the left project list; go(view) opens a page of the project, home() goes back to all projects */
  /* User-controlled Interface Scale (75% compact to 160% extra-large for low vision), saved in localStorage ("tally.uiscale"). */
  const SCALE_MIN = 75, SCALE_MAX = 160, SCALE_STEP = 5;
  const LEGACY_SIZES = [90, 100, 110, 120];
  let scalePct = 100;
  try {
    const saved = localStorage.getItem('tally.uiscale');
    const n = Number(saved);
    if (saved !== null && saved !== '' && Number.isFinite(n) && n >= SCALE_MIN && n <= SCALE_MAX) {
      scalePct = Math.round(n / SCALE_STEP) * SCALE_STEP;
    } else {
      const v = localStorage.getItem('tally.textsize'), k = Number(v);
      if (v !== null && v !== '' && Number.isInteger(k) && k >= 0 && k < LEGACY_SIZES.length) scalePct = LEGACY_SIZES[k];
    }
  } catch { /* no storage: 100% */ }
  function setScale(pct, silent) {
    scalePct = Math.max(SCALE_MIN, Math.min(SCALE_MAX, Math.round(pct / SCALE_STEP) * SCALE_STEP));
    if (!root.document) return scalePct;
    document.documentElement.style.setProperty('--ts', String(scalePct / 100));
    try { localStorage.setItem('tally.uiscale', String(scalePct)); } catch { /* lasts this visit */ }
    const pop = document.querySelector && document.querySelector('.zoom-pop');
    if (pop) { const v = pop.querySelector('.zp-val'), r = pop.querySelector('.zp-rng'); if (v) v.textContent = scalePct + '%'; if (r) r.value = String(scalePct); }
    if (!silent) {
      root.dispatchEvent(new Event('resize'));
      if (root.TallyShell && root.TallyShell.renderRail) root.TallyShell.renderRail();
    }
    return scalePct;
  }
  function textSize(d) { return setScale(scalePct + d * 10, !d); }
  setScale(scalePct, true);
  if (root.document && root.addEventListener) {
    root.addEventListener('keydown', e => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      if (e.key === '=' || e.key === '+') { e.preventDefault(); setScale(scalePct + 10); }
      else if (e.key === '-') { e.preventDefault(); setScale(scalePct - 10); }
      else if (e.key === '0') { e.preventDefault(); setScale(100); }
    });
  }
  /* Item 7, preview v3 (Daniel, 5 Dec 2026: "there must be a static save and file menu or option so the user can save copies or other
     essential functions. i dont want a menu bar per se."): Save and one short list, under the project name on every page. The desktop
     saves the project file; a browser keeps the project on this computer, as it does after every change. */
  let savedAt = null;
  const hhmm = () => { const d = new Date(); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); };
  function fileRow(p, home) {
    const A = root.TallyApp, S = root.TallyShell, say = (t, k) => A && A.say(t, k);
    const state = el('span', { class: 'state', 'aria-live': 'polite', text: savedAt && savedAt.id === p.id ? tr('Saved {t}', { t: savedAt.t }) : '' });
    const done = () => { savedAt = { id: p.id, t: hhmm() }; state.textContent = tr('Saved {t}', { t: savedAt.t }); };
    const refused = r => { if (r.why !== 'cancel') say(tr('Tally could not save the project. Try again, or choose another place.'), 'error'); };
    const saveNow = async () => {
      if (S && S.flush) S.flush();
      if (!desk()) { if (save()) done(); return; }
      const r = await saveFile(p.id); if (r.ok) done(); else refused(r);
    };
    const items = () => {
      const D = !!desk(), out = [];
      if (D) out.push([tr('Save a copy\u2026'), async () => { if (S && S.flush) S.flush(); const r = await saveCopy(p.id); if (r.ok) say(tr('Saved a copy.')); else refused(r); }],
        [tr('Open\u2026'), async () => { const r = await openFile(); if (r.ok) { if (S) S.openProject(r.id); } else if (r.why !== 'cancel') say(r.message || tr('Tally could not open this project. Try again, or choose another file.'), 'error'); }]);
      /* "Open a table…" here as well as under Help, so a first-time user finds CSV, TSV and Excel import (Daniel's four-persona test, 9 Dec 2026, item 2) */
      out.push([tr('Open a table\u2026'), () => A && A.openFile()],
        [tr('New project'), () => { if (root.TallyHome && root.TallyHome.startNew) root.TallyHome.startNew(); home(); }], null,
        [tr('Export the sheet (CSV)'), () => A && A.save(true)],
        [tr('Export the report (Word)'), () => root.TallyReport && root.TallyReport.word(p)],
        [tr('Print or save as PDF'), () => root.print()]);
      return out;
    };
    const more = el('button', { type: 'button', class: 'more', 'aria-haspopup': 'menu', 'aria-label': tr('More file actions'), title: tr('More file actions'), text: '\u22ef',
      onclick: e => { const b = e.currentTarget.getBoundingClientRect(); if (A) A.menu(b.left, b.bottom + 2, items()); } });
    return el('div', { class: 'file' }, el('button', { type: 'button', class: 'save', onclick: saveNow, text: tr('Save') }), more, state);
  }
  /* the top bar of a project (v1 UI rescue, 13 Dec 2026): Tally mark, Navigator toggle, File / Edit / Help menus,
     the project's name, the tabs Datasheet | Result | Figures | Report | Plan (no Projects dashboard in v1), then
     Save, Attention, Suggestion, Export and text size. */
  const cleanName = s => String(s ?? '').replace(/[\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '').trim().slice(0, 120);
  function askName(title, label, initial, onOk) {
    const A = root.TallyApp, U = root.UI; if (!A || !U || !document.body) return;
    let d = null;
    const inp = el('input', { type: 'text', class: 'sb-input', value: initial || '', maxlength: 120, 'aria-label': label });
    const go = () => { const v = cleanName(inp.value); if (!v) return; if (d) d.close(); onOk(v); };
    inp.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); go(); } });
    d = A.dialog(title, el('label', { class: 'sb-fld' }, el('span', { text: label }), inp),
      el('div', { class: 'btns end' }, U.button(tr('Cancel'), () => d && d.close(), 'btn'), U.button(tr('Save'), go, 'btn primary')));
    setTimeout(() => { inp.focus(); inp.select(); }, 0);
  }
  function createProject(folderId, mode) {
    const S = root.TallyShell;
    const isPlan = mode === 'plan';
    const p = root.TallyProjects.addProject(isPlan ? tr('New experiment') : tr('Quick analysis'), folderId || null);
    p.mode = isPlan ? 'plan' : 'quick';
    save();
    if (S && S.openProject) S.openProject(p.id, isPlan ? 'plan' : 'data');
    if (!isPlan && root.Grid && root.Grid.focus) root.Grid.focus();
    return p;
  }
  function isQuickProject(p) {
    if (!p) return true;
    if (p.mode === 'plan') return false;
    if (p.mode === 'quick') return true;
    const hasPlan = !!(p.plan && (p.plan.sealed || (p.plan.answers && Object.keys(p.plan.answers).length > 0)));
    return !hasPlan;
  }
  function hasResultFor(p) {
    if (!p) return false;
    if (p.result && p.result.ok) return true;
    if (Array.isArray(p.analyses) && p.analyses.length > 0) return true;
    if (Array.isArray(p.runs) && p.runs.length > 0) return true;
    if (p.figures && p.figures.edited) return true;
    const cur = project();
    if (cur && cur.id === p.id && root.TallyQuick && root.TallyQuick.state) {
      const qs = root.TallyQuick.state();
      if (qs && qs.test) return true;
    }
    return false;
  }
  function pagesFor(p, activeView) {
    const out = [];
    const quick = isQuickProject(p);
    const hasRes = hasResultFor(p);
    /* Plan always comes FIRST on planned experiments; show Sealed label once sealed */
    const isSealed = !!(p && p.plan && p.plan.sealed);
    if (!quick || activeView === 'plan' || activeView === 'questions') out.push(['plan', 'doc', isSealed ? tr('Plan (Sealed)') : tr('Plan')]);
    out.push(['data', 'grid', tr('Datasheet')]);
    /* Only show Result, Figures, and Report once an analysis actually exists (or if currently viewing one) */
    if (hasRes || activeView === 'result') out.push(['result', 'result', tr('Result')]);
    if (hasRes || activeView === 'figures') out.push(['figures', 'fig', tr('Figures')]);
    if (hasRes || activeView === 'report') out.push(['report', 'page', tr('Report')]);
    return out;
  }
  function fileMenuItems(p, saveNow, refused) {
    const A = root.TallyApp, S = root.TallyShell, say = (t, k) => A && A.say(t, k);
    const svg = n => (root.TallyIcons && root.TallyIcons.svg ? root.TallyIcons.svg(n) : null);
    const D = !!desk(), out = [];
    out.push(
      [tr('New planned experiment'), () => createProject(p && p.folder || null, 'plan'), svg('doc')],
      [tr('New quick analysis'), () => createProject(p && p.folder || null, 'quick'), svg('grid')],
      [tr('New folder\u2026'), () => askName(tr('New folder'), tr('Folder name'), '', name => { root.TallyProjects.addFolder(name, null); if (S && S.renderRail) S.renderRail(); }), svg('folder')],
      null,
      [tr('Open spreadsheet (Excel, CSV, TSV)\u2026'), () => A && A.openFile(), svg('folder'), 'Ctrl+O'],
    );
    if (D) out.push([tr('Open Tally project (.tally)\u2026'), async () => { const r = await openFile(); if (r.ok) { if (S) S.openProject(r.id); } else if (r.why !== 'cancel') say(r.message || tr('Tally could not open this project. Try again, or choose another file.'), 'error'); }, svg('doc')]);
    if (root.TallyQuestions && typeof root.TallyQuestions.pickAndImportAdvisorReview === 'function') {
      out.push([tr('Open advisor review (.tally-review.json)\u2026'), () => root.TallyQuestions.pickAndImportAdvisorReview(), svg('doc')]);
    }
    if (root.TallyTrialData) out.push([tr('Sample datasets\u2026'), () => root.TallyTrialData.open(), svg('graph')]);
    if (root.TallyPatches) out.push([tr('Tally Patches\u2026'), () => root.TallyPatches.open(), svg('doc')]);
    out.push(null, [tr('Save Tally project (.tally)'), saveNow, svg('save'), 'Ctrl+S']);
    if (D) out.push([tr('Save Tally project copy (.tally)\u2026'), async () => { if (S && S.flush) S.flush(); const r = await saveCopy(p.id); if (r.ok) say(tr('Saved a copy.')); else refused(r); }, svg('save')]);
    out.push(
      [tr('Export datasheet (CSV)'), () => A && A.save(true), svg('export')],
      [tr('Export report (Word)'), () => root.TallyReport && root.TallyReport.word(p), svg('page')],
      [tr('Print or save as PDF'), () => root.print(), svg('doc'), 'Ctrl+P'],
    );
    return out;
  }
  function editMenuItems() {
    const G = root.Grid, A = root.TallyApp, X = root.TallySheet;
    const svg = n => (root.TallyIcons && root.TallyIcons.svg ? root.TallyIcons.svg(n) : null);
    const t = A && A.table ? A.table() : null;
    const exec = cmd => { try { document.execCommand(cmd); } catch { /* clipboard shortcut fallback */ } };
    const doPaste = async () => {
      try {
        if (navigator.clipboard && navigator.clipboard.readText) {
          const txt = await navigator.clipboard.readText();
          if (txt && G && G.paste) { G.paste(txt); return; }
        }
      } catch { /* fall through */ }
      if (A && A.say) A.say(tr('Press Ctrl+V to paste into the selected cell.'));
    };
    const out = [
      [tr('Undo'), () => G && G.undo && G.undo(), svg('undo'), 'Ctrl+Z'],
      [tr('Redo'), () => G && G.redo && G.redo(), svg('undo'), 'Ctrl+Y'],
      null,
      [tr('Cut'), () => exec('cut'), null, 'Ctrl+X'],
      [tr('Copy'), () => exec('copy'), svg('copy'), 'Ctrl+C'],
      [tr('Paste'), doPaste, svg('page'), 'Ctrl+V'],
      [tr('Select all'), () => { if (G && G.select && t) { G.select(0, 0, Math.max(0, t.rows - 1), Math.max(0, t.cols.length - 1)); G.render(); } else exec('selectAll'); }, svg('grid'), 'Ctrl+A'],
      null,
      [tr('Insert 10 rows'), () => G && G.addRows && G.addRows(10), svg('plus')],
      [tr('Insert column'), () => G && G.addCol && G.addCol(), svg('plus')],
    ];
    if (G && G.useRow1 && X && t && X.titled && X.titled(t) && X.row1Titles && X.row1Titles(t)) {
      out.push(null, [tr('Use Row 1 as column titles'), () => G.useRow1(), svg('rows')]);
    }
    return out;
  }
  function planMenuItems(p, go) {
    return [
      [tr('New planned experiment'), () => createProject(p && p.folder || null, 'plan')],
      [tr('Open current experiment plan'), () => {
        if (p) {
          p.mode = 'plan';
          if (p.name === tr('Quick analysis') || p.name === tr('New project')) { p.name = tr('New experiment'); p.title = p.name; }
          save();
        }
        go('plan');
      }],
      null,
      [tr('New quick analysis'), () => createProject(p && p.folder || null, 'quick')],
    ];
  }
  function viewMenuItems() {
    const A = root.TallyApp, S = root.TallyShell, X = root.TallySheet;
    const svg = n => (root.TallyIcons && root.TallyIcons.svg ? root.TallyIcons.svg(n) : null);
    const sbHidden = !!(document.body && document.body.classList.contains('sb-collapsed'));
    const wrapped = !(document.body && document.body.classList.contains('nowrap-heads'));
    const mk = pct => [tr('{p}%', { p: pct }) + (pct === 85 ? ' (' + tr('Compact') + ')' : pct === 100 ? ' (' + tr('Default') + ')' : pct === 120 ? ' (' + tr('Large') + ')' : pct === 140 ? ' (' + tr('Extra large') + ')' : pct === 160 ? ' (' + tr('Maximum') + ')' : ''), () => setScale(pct), scalePct === pct ? svg('tick') : null];
    const items = [
      [tr('Zoom in'), () => setScale(scalePct + 10), svg('plus'), 'Ctrl++'],
      [tr('Zoom out'), () => setScale(scalePct - 10), null, 'Ctrl+\u2212'],
      [tr('Reset size (100%)'), () => setScale(100), null, 'Ctrl+0'],
      null,
      mk(85), mk(100), mk(120), mk(140), mk(160),
      null,
      [tr(sbHidden ? 'Show projects sidebar' : 'Hide projects sidebar'), () => S && S.toggleSidebar && S.toggleSidebar(), svg('dock')],
      [tr('Wrap column headers'), () => { if (document.body) document.body.classList.toggle('nowrap-heads'); }, wrapped ? svg('tick') : null],
    ];
    if (X && X.shows && X.setShow) {
      items.push(
        [tr('Show units in column headers'), () => { X.setShow('unit', !X.shows('unit')); if (root.Grid) root.Grid.render(true); }, X.shows('unit') ? svg('tick') : null],
        [tr('Show dates in column headers'), () => { X.setShow('date', !X.shows('date')); if (root.Grid) root.Grid.render(true); }, X.shows('date') ? svg('tick') : null],
      );
    }
    if (A && A.toggleTheme) {
      items.push(null, [tr(A.theme && A.theme() === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'), () => A.toggleTheme(), svg('eye')]);
    }
    return items;
  }
  function openZoomPopover(anchor) {
    if (!document.body || !anchor) return;
    const old = document.querySelector('.zoom-pop');
    if (old) { old.remove(); return; }
    const b = anchor.getBoundingClientRect();
    const valLbl = el('b', { class: 'zp-val', text: scalePct + '%' });
    const rng = el('input', { type: 'range', class: 'zp-rng', min: String(SCALE_MIN), max: String(SCALE_MAX), step: String(SCALE_STEP), value: String(scalePct), 'aria-label': tr('Interface size') });
    rng.addEventListener('input', () => {
      const v = Number(rng.value);
      valLbl.textContent = v + '%';
      setScale(v, true);
      anchor.textContent = v + '%';
    });
    rng.addEventListener('change', () => setScale(Number(rng.value)));
    const preset = (pct, lbl) => el('button', { type: 'button', class: 'zp-pre' + (scalePct === pct ? ' on' : ''), text: lbl,
      onclick: () => { setScale(pct); pop.remove(); } });
    const pop = el('div', { class: 'zoom-pop', role: 'dialog', 'aria-label': tr('Interface size') },
      el('div', { class: 'zp-hd' }, el('span', { text: tr('Interface size') }), valLbl),
      el('div', { class: 'zp-sl' }, el('span', { text: '75%' }), rng, el('span', { text: '160%' })),
      el('div', { class: 'zp-pres' }, preset(85, tr('Compact')), preset(100, tr('Normal')), preset(120, tr('Large')), preset(145, tr('Extra large'))));
    document.body.append(pop);
    const pw = pop.offsetWidth || 260;
    pop.style.left = Math.max(8, Math.min(b.right - pw, window.innerWidth - pw - 8)) + 'px';
    pop.style.top = (b.bottom + 6) + 'px';
    const close = e => {
      if (e.type === 'keydown' && e.key !== 'Escape') return;
      if (e.type === 'pointerdown' && (pop.contains(e.target) || anchor.contains(e.target))) return;
      pop.remove(); document.removeEventListener('pointerdown', close, true); document.removeEventListener('keydown', close);
    };
    document.addEventListener('pointerdown', close, true);
    document.addEventListener('keydown', close);
  }
  /* Multi-tone coloured SVG icons for the single static context-aware ribbon (Daniel, 13 Dec 2026) */
  const RIB_IC = {
    newDoc: '<svg viewBox="0 0 24 24"><path d="M6 3.5h8l4 4V20.5H6z" fill="#e8f1fc" stroke="#1b56a8" stroke-width="1.6" stroke-linejoin="round"/><path d="M14 3.5v4h4" fill="#c7dcf7" stroke="#1b56a8" stroke-width="1.5"/><path d="M12 11v6M9 14h6" stroke="#009E73" stroke-width="2" stroke-linecap="round"/></svg>',
    open: '<svg viewBox="0 0 24 24"><path d="M3.5 7h6l2 2h9v10.5h-17z" fill="#fef3c7" stroke="#b7791f" stroke-width="1.6" stroke-linejoin="round"/><path d="M3.5 10.5h17" stroke="#d69e2e" stroke-width="1.4"/></svg>',
    save: '<svg viewBox="0 0 24 24"><path d="M5 4h11l3 3v13H5z" fill="#e8f1fc" stroke="#1b56a8" stroke-width="1.6" stroke-linejoin="round"/><rect x="8" y="4" width="7" height="5.5" fill="#ffffff" stroke="#1b56a8" stroke-width="1.3"/><rect x="8" y="13" width="8" height="7" rx="1" fill="#ffffff" stroke="#009E73" stroke-width="1.4"/></svg>',
    patch: '<svg viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" rx="4.5" fill="#eff6ff" stroke="#1b56a8" stroke-width="1.7"/><rect x="5.4" y="5.4" width="13.2" height="13.2" rx="2.6" fill="none" stroke="#93b4dc" stroke-width="1" stroke-dasharray="2.2 1.6"/><path d="M8 8.8h8M12 8.8v7.6" fill="none" stroke="#1b56a8" stroke-width="2.3" stroke-linecap="round"/><circle cx="18.2" cy="18.2" r="4.2" fill="#009E73" stroke="#ffffff" stroke-width="1.4"/><path d="M16.5 18.2l1.2 1.2 2.2-2.4" fill="none" stroke="#ffffff" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    designFlow: '<svg viewBox="0 0 24 24"><rect x="3.5" y="3.5" width="7.5" height="5.2" rx="1.4" fill="#dbeafe" stroke="#1b56a8" stroke-width="1.5"/><rect x="13" y="9.4" width="7.5" height="5.2" rx="1.4" fill="#dcfce7" stroke="#009E73" stroke-width="1.5"/><rect x="3.5" y="15.3" width="7.5" height="5.2" rx="1.4" fill="#fef3c7" stroke="#b7791f" stroke-width="1.5"/><path d="M11 6.1h5.8v3.3M13 12H7.2v3.3" fill="none" stroke="#475569" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    datasheet: '<svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="2" fill="#ffffff" stroke="#1b56a8" stroke-width="1.6"/><path d="M3 8.5h18" fill="none" stroke="#1b56a8" stroke-width="1.5"/><rect x="3.8" y="4.8" width="16.4" height="3.2" fill="#dbeafe"/><rect x="3.8" y="8.6" width="3.7" height="10.6" fill="#f1f5f9"/><path d="M7.8 8.5v11.5M14.2 8.5v11.5M3 12.4h18M3 16.2h18" stroke="#94a3b8" stroke-width="1.1"/><path d="M9.4 10.6h3.2M15.8 10.6h3.2M9.4 14.3h3.2M15.8 14.3h2.6" stroke="#009E73" stroke-width="1.4" stroke-linecap="round"/></svg>',
    fieldPatch: '<svg viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" rx="4.5" fill="#eff6ff" stroke="#1b56a8" stroke-width="1.7"/><path d="M8 8.8h8M12 8.8v7.6" fill="none" stroke="#1b56a8" stroke-width="2.3" stroke-linecap="round"/><circle cx="18.2" cy="18.2" r="4.2" fill="#009E73" stroke="#ffffff" stroke-width="1.4"/><path d="M16.5 18.2l1.2 1.2 2.2-2.4" fill="none" stroke="#ffffff" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    undo: '<svg viewBox="0 0 24 24"><path d="M9 8L4.5 12L9 16" fill="none" stroke="#1b56a8" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M5 12h9a5 5 0 0 1 0 10h-2" fill="none" stroke="#1b56a8" stroke-width="2" stroke-linecap="round"/></svg>',
    redo: '<svg viewBox="0 0 24 24"><path d="M15 8L19.5 12L15 16" fill="none" stroke="#475569" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M19 12h-9a5 5 0 0 0 0 10h2" fill="none" stroke="#475569" stroke-width="2" stroke-linecap="round"/></svg>',
    paste: '<svg viewBox="0 0 24 24"><rect x="5.5" y="5" width="13" height="15.5" rx="2" fill="#f1f5f9" stroke="#475569" stroke-width="1.6"/><path d="M9 3.5h6v3H9z" fill="#cbd5e1" stroke="#475569" stroke-width="1.4"/><path d="M9 11h6M9 14.5h6M9 18h4" stroke="#1b56a8" stroke-width="1.5" stroke-linecap="round"/></svg>',
    cut: '<svg viewBox="0 0 24 24"><circle cx="6.5" cy="17.5" r="2.4" fill="#fee2e2" stroke="#c0392b" stroke-width="1.6"/><circle cx="17.5" cy="17.5" r="2.4" fill="#fee2e2" stroke="#c0392b" stroke-width="1.6"/><path d="M8.5 15.5L17.5 5M15.5 15.5L6.5 5" stroke="#475569" stroke-width="1.7" stroke-linecap="round"/></svg>',
    copy: '<svg viewBox="0 0 24 24"><rect x="4" y="4" width="10.5" height="11.5" rx="1.8" fill="#e2e8f0" stroke="#64748b" stroke-width="1.5"/><rect x="9" y="8.5" width="11" height="11.5" rx="1.8" fill="#e8f1fc" stroke="#1b56a8" stroke-width="1.6"/></svg>',
    /* Large single compound thumbnails for Rows, Columns, and Sort (Daniel, 13 Dec 2026) */
    rowThumb: '<svg viewBox="0 0 28 28"><rect x="2.5" y="4" width="23" height="20" rx="2" fill="#ffffff" stroke="#64748b" stroke-width="1.5"/><rect x="2.5" y="11" width="23" height="6" fill="#dcfce7" stroke="#16a34a" stroke-width="1.5"/><path d="M9.5 4v20M18 4v20" stroke="#cbd5e1" stroke-width="1.2"/><path d="M2.5 11h23M2.5 17h23" stroke="#16a34a" stroke-width="1.4"/></svg>',
    colThumb: '<svg viewBox="0 0 28 28"><rect x="2.5" y="4" width="23" height="20" rx="2" fill="#ffffff" stroke="#64748b" stroke-width="1.5"/><rect x="10.5" y="4" width="7" height="20" fill="#e0f2fe" stroke="#0072B2" stroke-width="1.5"/><path d="M2.5 10.5h23M2.5 17h23" stroke="#cbd5e1" stroke-width="1.2"/><path d="M10.5 4v20M17.5 4v20" stroke="#0072B2" stroke-width="1.4"/></svg>',
    sortThumb: '<svg viewBox="0 0 28 28"><path d="M7.5 6v16M4.5 18.5L7.5 22l3-3.5" fill="none" stroke="#1b56a8" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M15.5 22V6M12.5 9.5L15.5 6l3 3.5" fill="none" stroke="#D55E00" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M21 8h4M21 14h3M21 20h2" stroke="#475569" stroke-width="1.8" stroke-linecap="round"/></svg>',
    alignLeft: '<svg viewBox="0 0 18 18"><path d="M2.5 4.5h13M2.5 9h8.5M2.5 13.5h11" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>',
    alignCenter: '<svg viewBox="0 0 18 18"><path d="M2.5 4.5h13M4.8 9h8.4M3.5 13.5h11" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>',
    alignRight: '<svg viewBox="0 0 18 18"><path d="M2.5 4.5h13M7 9h8.5M4.5 13.5h11" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>',
    fillColor: '<svg viewBox="0 0 24 24"><path d="M5 13l6.5-6.5L18 13l-5.5 5.5a1.5 1.5 0 0 1-2.1 0L5 13z" fill="#fef08a" stroke="#475569" stroke-width="1.5" stroke-linejoin="round"/><path d="M18.8 14.5c1.2 1.6 1.7 2.6 1.7 3.5a1.7 1.7 0 0 1-3.4 0c0-.9.5-1.9 1.7-3.5z" fill="#eab308"/></svg>',
    textColor: '<svg viewBox="0 0 24 24"><path d="M7 17L12 5l5 12M8.8 13h6.4" fill="none" stroke="#1e293b" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    labels: '<svg viewBox="0 0 24 24"><path d="M4 12V5.5A1.5 1.5 0 0 1 5.5 4H12l8 8-6.5 6.5L5.5 10.5" fill="#fef3c7" stroke="#b7791f" stroke-width="1.6" stroke-linejoin="round"/><circle cx="8.5" cy="8.5" r="1.4" fill="#b7791f"/></svg>',
    identify: '<svg viewBox="0 0 24 24"><rect x="3" y="4.5" width="12.5" height="14" rx="1.8" fill="#dcfce7" stroke="#15803d" stroke-width="1.5"/><rect x="5" y="7" width="3.5" height="9" rx=".6" fill="#009E73" opacity=".6"/><rect x="10" y="7" width="3.5" height="9" rx=".6" fill="#0072B2" opacity=".55"/><circle cx="15.5" cy="14.5" r="4.5" fill="#ffffff" stroke="#15803d" stroke-width="1.9"/><path d="M18.8 17.8L21.5 20.5" stroke="#15803d" stroke-width="2" stroke-linecap="round"/></svg>',
    guide: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" fill="#e8f1fc" stroke="#1b56a8" stroke-width="1.7"/><path d="M9.4 9.5a2.6 2.6 0 1 1 3.7 2.4c-.7.3-1.1.8-1.1 1.5v.6" fill="none" stroke="#1b56a8" stroke-width="2" stroke-linecap="round"/><circle cx="12" cy="17.2" r="1.2" fill="#D55E00"/></svg>',
    chooseTest: '<svg viewBox="0 0 28 24"><path d="M2 19.5h11M2 19.5V5" stroke="#64748b" stroke-width="1.4" stroke-linecap="round"/><rect x="4" y="12" width="3" height="7.5" rx=".5" fill="#0072B2"/><rect x="8.5" y="7.5" width="3" height="12" rx=".5" fill="#009E73"/><path d="M15.5 19.5h10.5M15.5 19.5V5" stroke="#64748b" stroke-width="1.4" stroke-linecap="round"/><path d="M17 17L24.5 7.5" stroke="#D55E00" stroke-width="1.4" stroke-dasharray="2 1.5"/><circle cx="18" cy="16" r="1.4" fill="#D55E00"/><circle cx="20.5" cy="12.5" r="1.4" fill="#0072B2"/><circle cx="23.5" cy="9" r="1.4" fill="#E69F00"/><circle cx="22.5" cy="14" r="1.4" fill="#009E73"/></svg>',
    addAnalysis: '<svg viewBox="0 0 24 24"><rect x="3.5" y="4.5" width="13" height="14" rx="2" fill="#e8f1fc" stroke="#1b56a8" stroke-width="1.5"/><path d="M6.5 15l3-4 2.5 2 3-4.5" fill="none" stroke="#1b56a8" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><circle cx="17.5" cy="17" r="4.5" fill="#16a34a"/><path d="M17.5 14.8v4.4M15.3 17h4.4" stroke="#ffffff" stroke-width="1.8" stroke-linecap="round"/></svg>',
    summary: '<svg viewBox="0 0 24 24"><rect x="3.5" y="4.5" width="17" height="15" rx="2" fill="#f0fdf4" stroke="#009E73" stroke-width="1.6"/><path d="M3.5 9.5h17M10 9.5v10" stroke="#009E73" stroke-width="1.4"/><path d="M13 13h5M13 16.5h4" stroke="#1b56a8" stroke-width="1.6" stroke-linecap="round"/></svg>',
    clear: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5" fill="#fef2f2" stroke="#c0392b" stroke-width="1.5"/><path d="M9 9l6 6M15 9l-6 6" stroke="#c0392b" stroke-width="1.8" stroke-linecap="round"/></svg>',
    exportCsv: '<svg viewBox="0 0 24 24"><path d="M12 4v10.5M7.5 10.5L12 15l4.5-4.5" fill="none" stroke="#009E73" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M4.5 18.5h15" stroke="#1b56a8" stroke-width="2" stroke-linecap="round"/></svg>',
    seal: '<svg viewBox="0 0 24 24"><rect x="5" y="10.5" width="14" height="10" rx="2" fill="#fef3c7" stroke="#b7791f" stroke-width="1.7"/><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3" fill="none" stroke="#b7791f" stroke-width="1.7"/><circle cx="12" cy="15.5" r="1.5" fill="#b7791f"/></svg>',
    layout: '<svg viewBox="0 0 24 24"><rect x="3.5" y="4.5" width="17" height="15" rx="2" fill="#f8fafc" stroke="#475569" stroke-width="1.5"/><rect x="6" y="7" width="4.5" height="4" rx=".8" fill="#0072B2"/><rect x="13" y="7" width="4.5" height="4" rx=".8" fill="#D55E00"/><rect x="6" y="13" width="4.5" height="4" rx=".8" fill="#D55E00"/><rect x="13" y="13" width="4.5" height="4" rx=".8" fill="#009E73"/></svg>',
    sampleSize: '<svg viewBox="0 0 24 24"><circle cx="8" cy="9" r="3" fill="#e8f1fc" stroke="#1b56a8" stroke-width="1.5"/><circle cx="16" cy="9" r="3" fill="#fef3c7" stroke="#b7791f" stroke-width="1.5"/><path d="M3.5 18.5c.8-3 2.5-4.5 4.5-4.5s3.7 1.5 4.5 4.5M11.5 18.5c.8-3 2.5-4.5 4.5-4.5s3.7 1.5 4.5 4.5" fill="none" stroke="#475569" stroke-width="1.6" stroke-linecap="round"/></svg>',
    swapXY: '<svg viewBox="0 0 24 24"><path d="M4 18h16M4 18V5" stroke="#64748b" stroke-width="1.5" stroke-linecap="round"/><path d="M8 8h9M14.5 5.5L17 8l-2.5 2.5" fill="none" stroke="#1b56a8" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/><path d="M17 14H8M10.5 11.5L8 14l2.5 2.5" fill="none" stroke="#D55E00" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    book: '<svg viewBox="0 0 24 24"><path d="M4 5.5c2.5-1 5.5-1 8 1 2.5-2 5.5-2 8-1v13c-2.5-1-5.5-1-8 1-2.5-2-5.5-2-8-1z" fill="#e8f1fc" stroke="#1b56a8" stroke-width="1.5" stroke-linejoin="round"/><path d="M12 6.5v13" stroke="#1b56a8" stroke-width="1.4"/></svg>',
    details: '<svg viewBox="0 0 24 24"><rect x="4" y="4" width="16" height="16" rx="2" fill="#f8fafc" stroke="#475569" stroke-width="1.5"/><path d="M7.5 9h9M7.5 12.5h9M7.5 16h6" stroke="#1b56a8" stroke-width="1.6" stroke-linecap="round"/></svg>',
    word: '<svg viewBox="0 0 24 24"><path d="M6 3.5h12v17H6z" fill="#e8f1fc" stroke="#1b56a8" stroke-width="1.6" stroke-linejoin="round"/><path d="M8.5 9.5l1.5 6 2-4.5 2 4.5 1.5-6" fill="none" stroke="#1b56a8" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    print: '<svg viewBox="0 0 24 24"><path d="M6 9V4h12v5" fill="#f1f5f9" stroke="#475569" stroke-width="1.5"/><path d="M6 16H4v-5a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v5h-2" fill="#e2e8f0" stroke="#475569" stroke-width="1.5"/><rect x="7" y="13.5" width="10" height="6.5" fill="#ffffff" stroke="#1b56a8" stroke-width="1.5"/></svg>',
    fig: '<svg viewBox="0 0 24 24"><path d="M4 19.5h16M4 19.5V4.5" stroke="#475569" stroke-width="1.5" stroke-linecap="round"/><rect x="7" y="10" width="3.5" height="6.5" rx=".5" fill="#e8f1fc" stroke="#0072B2" stroke-width="1.4"/><line x1="8.75" y1="7" x2="8.75" y2="10" stroke="#0072B2" stroke-width="1.4"/><rect x="14" y="7.5" width="3.5" height="6.5" rx=".5" fill="#fff1e6" stroke="#D55E00" stroke-width="1.4"/><line x1="15.75" y1="5" x2="15.75" y2="7.5" stroke="#D55E00" stroke-width="1.4"/></svg>',
    checklist: '<svg viewBox="0 0 24 24"><rect x="4" y="3.5" width="16" height="17" rx="2" fill="#f8fafc" stroke="#1b56a8" stroke-width="1.6"/><path d="M7.5 9l1.5 1.5L12 7.5" fill="none" stroke="#009E73" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/><path d="M13.5 9h4M7.5 13.5h1.5M12 13.5h5.5M7.5 17h1.5M12 17h4" stroke="#475569" stroke-width="1.6" stroke-linecap="round"/></svg>',
    report: '<svg viewBox="0 0 24 24"><path d="M6 3.5h12v17H6z" fill="#ffffff" stroke="#009E73" stroke-width="1.6" stroke-linejoin="round"/><path d="M9 8.5h6M9 12h6M9 15.5h4" stroke="#1b56a8" stroke-width="1.6" stroke-linecap="round"/></svg>',
    png: '<svg viewBox="0 0 24 24"><rect x="3.5" y="4.5" width="17" height="15" rx="2" fill="#e8f1fc" stroke="#1b56a8" stroke-width="1.5"/><circle cx="8.5" cy="9.5" r="1.8" fill="#E69F00"/><path d="M4.5 17.5l4.5-4.5 3 2.5 3.5-4 4 6" fill="none" stroke="#009E73" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    svgFile: '<svg viewBox="0 0 24 24"><rect x="3.5" y="4.5" width="17" height="15" rx="2" fill="#fef3c7" stroke="#b7791f" stroke-width="1.5"/><path d="M7 15.5C9 9 15 15 17 8.5" fill="none" stroke="#1b56a8" stroke-width="1.8" stroke-linecap="round"/><circle cx="7" cy="15.5" r="1.4" fill="#D55E00"/><circle cx="17" cy="8.5" r="1.4" fill="#D55E00"/></svg>',
    reset: '<svg viewBox="0 0 24 24"><path d="M6 10a6.5 6.5 0 1 1 1.2 6.8" fill="none" stroke="#c0392b" stroke-width="1.8" stroke-linecap="round"/><path d="M5.5 6v4.5H10" fill="none" stroke="#c0392b" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  };

  /* Clean styled hover tooltip for ribbon controls (non-obstructive, hides on click/leave) */
  let ribTipEl = null, ribTipTimer = 0;
  function hideRibTip() {
    clearTimeout(ribTipTimer);
    if (ribTipEl) { ribTipEl.remove(); ribTipEl = null; }
  }
  function bindRibTip(btn, heading, desc) {
    if (!btn || !desc || !root.document) return;
    btn.addEventListener('mouseenter', () => {
      clearTimeout(ribTipTimer);
      ribTipTimer = setTimeout(() => {
        hideRibTip();
        if (!btn.isConnected) return;
        const r = btn.getBoundingClientRect();
        ribTipEl = el('div', { class: 'rb-tip', role: 'tooltip' },
          el('b', { text: heading }),
          el('span', { text: desc }));
        document.body.append(ribTipEl);
        const tw = ribTipEl.offsetWidth || 220;
        ribTipEl.style.left = Math.max(8, Math.min(r.left, (root.innerWidth || 1280) - tw - 10)) + 'px';
        ribTipEl.style.top = (r.bottom + 6) + 'px';
      }, 180);
    });
    btn.addEventListener('mouseleave', hideRibTip);
    btn.addEventListener('pointerdown', hideRibTip);
  }

  /* Full shared colour palette popover (40 curated colours + native picker + hex input, stays open until Done / outside click; Daniel, 13 Dec 2026) */
  const PALETTE_GROUPS = [
    {
      label: 'Colourblind-safe',
      swatches: [
        ['#0072b2', 'Blue'], ['#d55e00', 'Vermilion'], ['#009e73', 'Teal green'], ['#cc79a7', 'Pink'],
        ['#e69f00', 'Orange'], ['#56b4e9', 'Sky blue'], ['#f0e442', 'Yellow'], ['#000000', 'Black'],
      ],
    },
    {
      label: 'Scientific',
      swatches: [
        ['#1d3a8a', 'Deep navy'], ['#2563eb', 'Royal blue'], ['#0891b2', 'Cyan'], ['#059669', 'Emerald'],
        ['#65a30d', 'Olive'], ['#d97706', 'Amber'], ['#dc2626', 'Crimson'], ['#7c3aed', 'Violet'],
      ],
    },
    {
      label: 'Pastel & highlight',
      swatches: [
        ['#dbeafe', 'Pale blue'], ['#bae6fd', 'Sky tint'], ['#ccfbf1', 'Mint tint'], ['#dcfce7', 'Pale sage'],
        ['#fef08a', 'Soft yellow'], ['#fed7aa', 'Warm peach'], ['#fecdd3', 'Soft rose'], ['#e9d5ff', 'Lavender'],
      ],
    },
    {
      label: 'Deep & muted',
      swatches: [
        ['#1e3a5f', 'Slate navy'], ['#0f766e', 'Dark teal'], ['#166534', 'Forest'], ['#854d0e', 'Ochre'],
        ['#9a3412', 'Rust'], ['#991b1b', 'Burgundy'], ['#6b21a8', 'Plum'], ['#475569', 'Slate'],
      ],
    },
    {
      label: 'Greyscale',
      swatches: [
        ['#ffffff', 'White'], ['#f1f5f9', 'Ice grey'], ['#e2e8f0', 'Light grey'], ['#cbd5e1', 'Silver'],
        ['#94a3b8', 'Mid grey'], ['#64748b', 'Steel'], ['#334155', 'Charcoal'], ['#111827', 'Near black'],
      ],
    },
  ];
  let lastFill = '#fef08a', lastText = '#b91c1c';
  function openPalette(anchor, opts) {
    hideRibTip();
    if (!root.document || !document.body) return null;
    const o = opts || {};
    const key = o.key || 'palette';
    const old = document.querySelector('.rb-cpop');
    if (old) {
      const same = old.dataset.key === key && old._anchor === anchor;
      if (old._cleanup) old._cleanup();
      old.remove();
      if (same) return null;
    }
    const normHex = v => {
      let s = String(v || '').trim();
      if (s && s[0] !== '#') s = '#' + s;
      if (/^#[0-9a-f]{3}$/i.test(s)) s = '#' + s[1] + s[1] + s[2] + s[2] + s[3] + s[3];
      return /^#[0-9a-f]{6}$/i.test(s) ? s.toLowerCase() : null;
    };
    let cur = normHex(o.value) || '#0072b2';
    const hexIn = el('input', { type: 'text', class: 'rb-hex', value: cur, maxlength: '7', placeholder: '#1d3a8a', 'aria-label': tr('Hex colour code') });
    const nativePick = el('input', { type: 'color', class: 'rb-nat', value: cur, 'aria-label': tr('Custom colour picker') });
    const previewDot = el('span', { class: 'rb-pdot', style: { backgroundColor: cur } });
    let pop = null;
    const closePop = () => {
      if (pop) {
        if (pop._cleanup) pop._cleanup();
        pop.remove();
        pop = null;
      }
    };
    const syncSelected = hex => {
      cur = hex || '';
      if (cur) {
        hexIn.value = cur;
        nativePick.value = cur;
        previewDot.style.backgroundColor = cur;
      }
      if (pop) pop.querySelectorAll('.rb-sw').forEach(b => b.classList.toggle('on', cur && b.dataset.hex === cur));
    };
    const pick = (hex, closeAfter) => {
      syncSelected(hex);
      if (typeof o.onPick === 'function') o.onPick(hex);
      if (closeAfter) closePop();
    };
    nativePick.addEventListener('input', () => {
      const h = normHex(nativePick.value);
      if (h) pick(h, false);
    });
    hexIn.addEventListener('input', () => {
      const h = normHex(hexIn.value);
      if (h) { cur = h; nativePick.value = h; previewDot.style.backgroundColor = h; }
    });
    hexIn.addEventListener('keydown', e => {
      if (e.key === 'Enter') {
        e.preventDefault();
        const h = normHex(hexIn.value);
        if (h) pick(h, false);
      } else if (e.key === 'Escape') closePop();
    });
    const applyHexBtn = el('button', { type: 'button', class: 'rb-hex-go', text: tr('Apply'), onclick: () => { const h = normHex(hexIn.value); if (h) pick(h, false); } });
    const rows = PALETTE_GROUPS.map(g => el('div', { class: 'rb-pg' },
      el('div', { class: 'rb-pgl', text: tr(g.label) }),
      el('div', { class: 'rb-cpgrid' }, g.swatches.map(([hex, name]) =>
        el('button', { type: 'button', class: 'rb-sw' + (hex.toLowerCase() === cur ? ' on' : ''), 'data-hex': hex.toLowerCase(), title: `${tr(name)} (${hex})`, 'aria-label': tr(name), style: { backgroundColor: hex }, onclick: () => pick(hex.toLowerCase(), false) })))));
    pop = el('div', { class: 'rb-cpop rb-pal', 'data-key': key, role: 'dialog', 'aria-label': o.title || tr('Colour palette') },
      el('div', { class: 'rb-cph' },
        el('span', { text: o.title || tr('Colour palette') }),
        el('button', { type: 'button', class: 'rb-cpdone', onclick: closePop, text: tr('Done') })),
      ...rows,
      el('div', { class: 'rb-custom' },
        el('label', { class: 'rb-nat-wrap', title: tr('Open full colour wheel') }, previewDot, nativePick),
        hexIn,
        applyHexBtn),
      o.allowClear ? el('button', { type: 'button', class: 'rb-cpclr', text: o.clearLabel || tr('No fill'), onclick: () => pick(null, true) }) : null);
    pop._anchor = anchor;
    document.body.append(pop);
    const r = anchor.getBoundingClientRect();
    const pw = pop.offsetWidth || 252, ph = pop.offsetHeight || 310;
    const left = Math.max(8, Math.min(r.left, (root.innerWidth || 1280) - pw - 10));
    const top = r.bottom + ph + 10 > (root.innerHeight || 768) ? Math.max(8, r.top - ph - 6) : r.bottom + 4;
    pop.style.left = left + 'px';
    pop.style.top = top + 'px';
    const away = e => {
      if (!pop || pop.contains(e.target) || (anchor && anchor.contains && anchor.contains(e.target))) return;
      closePop();
    };
    const onEsc = e => { if (e.key === 'Escape') closePop(); };
    pop._cleanup = () => {
      document.removeEventListener('pointerdown', away, true);
      document.removeEventListener('keydown', onEsc, true);
    };
    setTimeout(() => {
      document.addEventListener('pointerdown', away, true);
      document.addEventListener('keydown', onEsc, true);
    }, 0);
    return { close: closePop };
  }
  root.TallyPalette = { open: openPalette, GROUPS: PALETTE_GROUPS };
  function openColorPopover(anchor, prop) {
    openPalette(anchor, {
      key: 'sheet-' + prop,
      title: prop === 'bg' ? tr('Cell fill colour') : tr('Text colour'),
      value: prop === 'bg' ? lastFill : lastText,
      allowClear: true,
      clearLabel: prop === 'bg' ? tr('No fill') : tr('Default text colour'),
      onPick: hex => {
        if (prop === 'bg') lastFill = hex || '#fef08a'; else lastText = hex || '#1d2b3a';
        if (root.Grid && root.Grid.setCellColor) root.Grid.setCellColor(prop, hex);
        if (root.TallyShell && root.TallyShell.renderRail) root.TallyShell.renderRail();
      },
    });
  }

  function ribSvg(name) {
    const sp = el('span', { class: 'rb-ic', 'aria-hidden': 'true' });
    sp.innerHTML = RIB_IC[name] || '';
    return sp;
  }
  function ribBig(iconName, label, onclick, opts) {
    const o = opts || {};
    const btn = el('button', {
      type: 'button',
      class: 'rb-big' + (o.primary ? ' primary' : '') + (o.cls ? ' ' + o.cls : ''),
      'aria-haspopup': o.menu ? 'menu' : null,
      onclick: e => { hideRibTip(); onclick(e); },
    }, ribSvg(iconName), el('span', { class: 'rb-lbl' }, label, o.chev ? el('span', { class: 'rb-chev', text: '\u25be', 'aria-hidden': 'true' }) : null));
    if (o.title) bindRibTip(btn, label, o.title);
    return btn;
  }
  function ribSm(iconName, label, onclick, opts) {
    const o = opts || {};
    const btn = el('button', {
      type: 'button',
      class: 'rb-sm' + (o.on ? ' on' : '') + (o.danger ? ' danger' : '') + (o.cls ? ' ' + o.cls : ''),
      disabled: o.disabled ? true : null,
      onclick: e => { hideRibTip(); onclick(e); },
    }, ribSvg(iconName), el('span', { text: label }));
    if (o.title) bindRibTip(btn, label, o.title);
    return btn;
  }
  function ribChk(label, checked, onchange, tip) {
    const cb = el('input', { type: 'checkbox' });
    cb.checked = !!checked;
    cb.addEventListener('change', () => { hideRibTip(); onchange(cb.checked); });
    const row = el('label', { class: 'rb-chk' }, cb, el('span', { text: label }));
    if (tip) bindRibTip(row, label, tip);
    return row;
  }
  function ribGroup(label, ...items) {
    return el('div', { class: 'rb-grp' },
      el('div', { class: 'rb-items' }, ...items),
      el('div', { class: 'rb-glbl', text: label }));
  }

  /* Compound large thumbnail + stacked pair of mini action buttons (Rows +/-, Columns +/-, Sort A-Z/Z-A) */
  function ribCompound(iconName, label, topBtn, botBtn) {
    const mkMini = cfg => {
      const b = el('button', {
        type: 'button',
        class: 'rb-cm' + (cfg.danger ? ' danger' : ''),
        onclick: e => { hideRibTip(); cfg.onclick(e); },
        text: cfg.text,
      });
      if (cfg.title) bindRibTip(b, cfg.tipHead || label, cfg.title);
      return b;
    };
    return el('div', { class: 'rb-comp' },
      el('div', { class: 'rb-comp-top' },
        el('span', { class: 'rb-comp-ic', 'aria-hidden': 'true' }, ribSvg(iconName)),
        el('div', { class: 'rb-comp-btns' }, mkMini(topBtn), mkMini(botBtn))),
      el('span', { class: 'rb-comp-lbl', text: label }));
  }

  function buildRibbon(p, view, go, saveNow, refused) {
    const A = root.TallyApp, S = root.TallyShell, G = root.Grid, X = root.TallySheet, Q = root.TallyQuick;
    const svg = n => (root.TallyIcons && root.TallyIcons.svg ? root.TallyIcons.svg(n) : null);
    const openNewMenu = e => {
      const b = e.currentTarget.getBoundingClientRect();
      if (!A) return;
      A.menu(b.left, b.bottom + 3, [
        [tr('New planned experiment'), () => createProject(p && p.folder || null, 'plan'), svg('doc')],
        [tr('New quick analysis'), () => createProject(p && p.folder || null, 'quick'), svg('grid')],
        [tr('New folder\u2026'), () => askName(tr('New folder'), tr('Folder name'), '', name => { root.TallyProjects.addFolder(name, null); if (S && S.renderRail) S.renderRail(); }), svg('folder')],
        null,
        root.TallyTrialData ? [tr('Sample datasets\u2026'), () => root.TallyTrialData.open(), svg('graph')] : null,
      ].filter(x => x !== null || true).filter((x, i, a) => !(x === null && (i === 0 || i === a.length - 1))));
    };
    const openProjectFile = async () => {
      const r = await openFile();
      if (r.ok) { if (S) S.openProject(r.id); }
      else if (r.why !== 'cancel' && A && A.say) A.say(r.message || tr('Tally could not open this project. Try again, or choose another file.'), 'error');
    };
    const openOpenMenu = e => {
      if (!desk()) { if (A) A.openFile(); return; }
      const b = e.currentTarget.getBoundingClientRect();
      if (!A) return;
      A.menu(b.left, b.bottom + 3, [
        [tr('Open Tally project (.tally)\u2026'), openProjectFile, svg('doc')],
        [tr('Open spreadsheet (Excel, CSV, TSV)\u2026'), () => A && A.openFile(), svg('folder'), 'Ctrl+O'],
      ]);
    };
    const openSaveMenu = e => {
      const b = e.currentTarget.getBoundingClientRect();
      if (!A) return;
      const items = [
        [tr('Save Tally project (.tally)'), saveNow, svg('save'), 'Ctrl+S'],
      ];
      if (desk()) items.push([tr('Save Tally project copy (.tally)\u2026'), async () => { if (S && S.flush) S.flush(); const r = await saveCopy(p.id); if (r.ok && A.say) A.say(tr('Saved a copy.')); else refused(r); }, svg('save')]);
      items.push(
        null,
        [tr('Export datasheet (CSV)'), () => A && A.save(true), svg('export')],
        [tr('Export report (Word)'), () => root.TallyReport && root.TallyReport.word(p), svg('page')],
        [tr('Print or save as PDF'), () => root.print(), svg('doc'), 'Ctrl+P']);
      A.menu(b.left, b.bottom + 3, items);
    };
    /* Project section: New, Open, Save (Tally Patches and Field Patches get their own dedicated ribbon bubbles) */
    const projectGrp = ribGroup(tr('Project'),
      ribBig('newDoc', tr('New'), openNewMenu, { chev: true, menu: true, title: tr('Start a planned experiment, quick analysis, folder, or sample dataset.') }),
      ribBig('open', tr('Open'), openOpenMenu, { chev: !!desk(), menu: !!desk(), title: tr('Open a Tally project (.tally) or spreadsheet (Excel, CSV, TSV).') }),
      ribBig('save', tr('Save'), openSaveMenu, { chev: true, menu: true, title: tr('Save your Tally project (.tally), save a copy, or export CSV / Word / PDF (Ctrl+S).') }));

    const openTallyPatches = () => {
      if (!root.TallyPatches || typeof root.TallyPatches.open !== 'function') return;
      root.TallyPatches.open();
      const dlg = document.querySelector('dialog.patches-dlg');
      if (dlg) dlg.addEventListener('close', () => { if (S && S.renderRail) S.renderRail(); }, { once: true });
    };
    const tpLoaded = root.TallyPatches && typeof root.TallyPatches.list === 'function'
      ? root.TallyPatches.list().filter(x => x && x.kind !== 'field')
      : [];
    const tpCount = tpLoaded.length;
    const isDesignView = view === 'plan' || view === 'questions';
    const tallyPatchGrp = root.TallyPatches
      ? ribGroup(tr('Tally Patches'),
          ribBig('patch', tr('Tally Patch'), openTallyPatches, { cls: 'rb-patch', primary: tpCount > 0, title: tr('Import or manage verified, data-only Tally Patches (field word lists, question packs, or analysis patches). Kept separate from Open for security.') }))
      : null;

    const groups = [projectGrp];
    if (!isDesignView && tallyPatchGrp) groups.push(tallyPatchGrp);
    const exec = cmd => { try { document.execCommand(cmd); } catch { /* clipboard fallback */ } };
    const doPaste = async () => {
      try {
        if (navigator.clipboard && navigator.clipboard.readText) {
          const txt = await navigator.clipboard.readText();
          if (txt && G && G.paste) { G.paste(txt); return; }
        }
      } catch { /* fall through */ }
      if (A && A.say) A.say(tr('Press Ctrl+V to paste into the selected cell.'));
    };

    if (view === 'data') {
      const wrapped = !(document.body && document.body.classList.contains('nowrap-heads'));
      const unitsOn = !!(X && X.shows && X.shows('unit'));
      const qs = Q && Q.state ? Q.state() : {};
      const hasTest = !!(qs && qs.test);
      const chkOpen = !!(root.TallyChecklist && root.TallyChecklist.isOpen && root.TallyChecklist.isOpen());
      const curT = A && A.table ? A.table() : null;
      const labelsOpen = !!(root.TallyLabels && curT && root.TallyLabels.rowsOn && root.TallyLabels.rowsOn(curT));
      const curAl = G && G.currentAlign ? G.currentAlign() : 'center';
      const openSummary = () => {
        if (root.TallyIdentify && root.TallyIdentify.openSummary) root.TallyIdentify.openSummary();
        else if (Q && Q.pick) Q.pick('desc:summary');
      };
      const curRange = () => (G && G.selectedRange ? G.selectedRange() : { r0: 0, r1: 0, c0: 0, c1: 0 });
      const mkFillBtn = () => {
        const b = el('button', { type: 'button', class: 'rb-sm rb-cbtn', onclick: e => openColorPopover(e.currentTarget, 'bg') },
          ribSvg('fillColor'), el('span', { class: 'rb-cbar', style: { backgroundColor: lastFill } }), el('span', { text: tr('Fill') }), el('span', { class: 'rb-chev', text: '\u25be' }));
        bindRibTip(b, tr('Cell fill colour'), tr('Highlight selected cells with a background colour to mark notes, groups, or outliers.'));
        return b;
      };
      const mkTextBtn = () => {
        const b = el('button', { type: 'button', class: 'rb-sm rb-cbtn', onclick: e => openColorPopover(e.currentTarget, 'fg') },
          ribSvg('textColor'), el('span', { class: 'rb-cbar', style: { backgroundColor: lastText } }), el('span', { text: tr('Text') }), el('span', { class: 'rb-chev', text: '\u25be' }));
        bindRibTip(b, tr('Text colour'), tr('Change the text colour of the selected cells.'));
        return b;
      };
      const mkFmt = (k, lbl, cls, tip) => {
        const b = el('button', { type: 'button', class: 'rb-fmt ' + cls, onclick: () => G && G.fmtRange && G.fmtRange(k), text: lbl });
        bindRibTip(b, tip, tr('Apply {f} formatting to the selected cells.', { f: tip.toLowerCase() }));
        return b;
      };
      const mkAlign = (dir, icName, tip) => {
        const b = el('button', {
          type: 'button',
          class: 'rb-fmt rb-al' + (curAl === dir ? ' on' : ''),
          'aria-pressed': String(curAl === dir),
          'aria-label': tip,
          onclick: () => { if (G && G.alignRange) G.alignRange(dir); if (S && S.renderRail) S.renderRail(); },
        }, ribSvg(icName));
        bindRibTip(b, tip, tr('Align selected column cells and headers to the {d}.', { d: dir === 'center' ? 'centre' : dir }));
        return b;
      };
      groups.push(
        ribGroup(tr('Clipboard'),
          ribBig('paste', tr('Paste'), doPaste, { title: tr('Paste rows and headers from Excel or your clipboard (Ctrl+V).') }),
          el('div', { class: 'rb-stack' },
            ribSm('cut', tr('Cut'), () => exec('cut'), { title: tr('Cut selected cells to the clipboard (Ctrl+X).') }),
            ribSm('copy', tr('Copy'), () => exec('copy'), { title: tr('Copy selected cells to the clipboard (Ctrl+C).') }))),
        /* Statistics / Analyse right after Clipboard */
        ribGroup(tr('Analyse'),
          (p && p.plan && p.plan.sealed && root.TallyPlanSeal && root.TallyPlanSeal.runSealedPlan)
            ? ribBig('seal', tr('Run sealed plan'), () => root.TallyPlanSeal.runSealedPlan(p, go), { primary: true, cls: 'rb-runsealed', title: tr('Run the planned analysis locked in your sealed plan on this datasheet.') })
            : null,
          ribBig('identify', tr('Identify my data'), () => root.TallyIdentify && root.TallyIdentify.toggle(), { cls: 'rb-identify', title: tr('Start here after pasting: check columns, roles, visual previews, and pick an analysis or figure.') }),
          ribBig('fig', tr('Make figure'), () => root.TallyIdentify && root.TallyIdentify.makeFigureFromSelection && root.TallyIdentify.makeFigureFromSelection(), { cls: 'rb-makefig', title: tr('Plot the selected columns straight into Figures without running a statistical test. Hold Ctrl to click non-adjacent column headers.') }),
          ribBig('guide', tr('Help choose'), () => { if (root.TallyIdentify && root.TallyIdentify.close) root.TallyIdentify.close(); if (root.TallyChecklist && root.TallyChecklist.close) root.TallyChecklist.close(); if (Q && Q.guide) Q.guide(!(qs && qs.guide)); }, { primary: !!(qs && qs.guide), cls: 'rb-guide', title: tr('Step-by-step guided questions that choose the right statistical test for your study design.') }),
          ribBig('chooseTest', tr('Choose test'), e => { if (Q && Q.openAnalyseMenu) Q.openAnalyseMenu(e.currentTarget); }, { chev: true, menu: true, cls: 'tb-analyse rb-choose', title: tr('Browse all statistical tests by category or search directly.') }),
          el('div', { class: 'rb-stack' },
            ribSm('summary', tr('Summary'), openSummary, { title: tr('Open a pop-up summary table with means, medians, SD, IQR, and a visual heatmap.') }),
            ribSm('checklist', tr('Checklist'), () => root.TallyChecklist && root.TallyChecklist.toggle(), { on: chkOpen, cls: 'rb-checklist', title: tr('Open the Study checklist and watch your Methods and Results fill in live.') })),
          hasTest ? el('div', { class: 'rb-stack' },
            ribSm('addAnalysis', tr('+ New'), () => Q && Q.newAnalysis && Q.newAnalysis('identify'), { title: tr('Keep this analysis and add another test on the same dataset.') }),
            ribSm('clear', tr('Clear'), () => Q && Q.confirmClear && Q.confirmClear(), { danger: true, title: tr('Clear the active statistical test (keeps your data).') })) : null),
        /* History (Undo / Redo) in its own stacked column right after Analyse (Daniel, 13 Dec 2026) */
        ribGroup(tr('History'),
          el('div', { class: 'rb-stack' },
            ribSm('undo', tr('Undo'), () => G && G.undo && G.undo(), { title: tr('Undo the last datasheet edit (Ctrl+Z).') }),
            ribSm('redo', tr('Redo'), () => G && G.redo && G.redo(), { title: tr('Redo the last undone edit (Ctrl+Y).') }))),
        /* Compound large thumbnails for Rows (+/-), Columns (+/-), and Sort (A->Z / Z->A) */
        ribGroup(tr('Table'),
          ribCompound('rowThumb', tr('Rows'),
            { text: '+', tipHead: tr('Add row'), title: tr('Insert a new row below the current selection.'), onclick: () => { const r = curRange(); if (G && G.insertRows) G.insertRows(r.r1 + 1, 1); else if (G && G.addRows) G.addRows(1); } },
            { text: '\u2212', danger: true, tipHead: tr('Remove row'), title: tr('Delete the selected row or rows (Ctrl+Z to undo).'), onclick: () => { const r = curRange(); if (G && G.deleteRows) G.deleteRows(r.r0, r.r1); } }),
          ribCompound('colThumb', tr('Columns'),
            { text: '+', tipHead: tr('Add column'), title: tr('Add a new column to the datasheet.'), onclick: () => G && G.addCol && G.addCol() },
            { text: '\u2212', danger: true, tipHead: tr('Remove column'), title: tr('Delete the selected column (Ctrl+Z to undo).'), onclick: () => { const r = curRange(); if (G && G.deleteCol) G.deleteCol(r.c0); } }),
          ribCompound('sortThumb', tr('Sort'),
            { text: 'A\u2192Z', tipHead: tr('Sort ascending'), title: tr('Sort rows ascending by the selected column (smallest first or A to Z).'), onclick: () => { const r = curRange(); if (G && G.sortByCol) G.sortByCol(r.c0, 1); } },
            { text: 'Z\u2192A', tipHead: tr('Sort descending'), title: tr('Sort rows descending by the selected column (largest first or Z to A).'), onclick: () => { const r = curRange(); if (G && G.sortByCol) G.sortByCol(r.c0, -1); } })),
        /* Cell styling, colours, alignment & toggling Label headers */
        ribGroup(tr('Cells & headers'),
          el('div', { class: 'rb-stack' },
            el('div', { class: 'rb-crow' },
              mkFillBtn(),
              mkTextBtn(),
              el('div', { class: 'rb-fbar rb-albar', role: 'group', 'aria-label': tr('Alignment') },
                mkAlign('left', 'alignLeft', tr('Align left')),
                mkAlign('center', 'alignCenter', tr('Align centre')),
                mkAlign('right', 'alignRight', tr('Align right')))),
            el('div', { class: 'rb-crow' },
              el('div', { class: 'rb-fbar', role: 'group', 'aria-label': tr('Text style') },
                mkFmt('bold', 'B', 'fb', tr('Bold')),
                mkFmt('italic', 'I', 'fi', tr('Italic')),
                mkFmt('underline', 'U', 'fu', tr('Underline')),
                mkFmt('strike', 'S', 'fs', tr('Strikethrough'))),
              root.TallyLabels ? ribSm('labels', tr('Label headers'), () => {
                const t = A && A.table && A.table();
                if (!t) return;
                if (root.TallyLabels.toggle) root.TallyLabels.toggle(curRange().c0 || 0, t);
                else if (root.TallyLabels.rowsOn && root.TallyLabels.rowsOn(t)) root.TallyLabels.done();
                else if (root.TallyLabels.start) root.TallyLabels.start(curRange().c0 || 0);
                if (G) G.render(true);
                if (S && S.renderRail) S.renderRail();
              }, { on: labelsOpen, cls: 'rb-labels', title: tr('Open or close column header annotation rows (units, ratios, species, dates).') }) : null,
              el('div', { class: 'rb-chks' },
                ribChk(tr('Wrap'), wrapped, v => { if (document.body) document.body.classList.toggle('nowrap-heads', !v); }, tr('Wrap long column titles and place units on row 2.')),
                ribChk(tr('Units'), unitsOn, v => { if (X && X.setShow) { X.setShow('unit', v); if (G) G.render(true); } }, tr('Show or hide measurement units in column headers.')))))));
    } else if (view === 'plan' || view === 'questions') {
      const isSealed = !!(p && p.plan && p.plan.sealed);
      const clickPlan = (sel, openDetails) => {
        if (view !== 'plan') { go('plan'); setTimeout(() => clickPlan(sel, openDetails), 60); return; }
        const n = document.querySelector('#plan ' + sel);
        if (n) {
          if (openDetails && n.tagName === 'DETAILS') n.open = true;
          if (n.scrollIntoView) n.scrollIntoView({ behavior: 'smooth', block: 'center' });
          if (!openDetails && typeof n.click === 'function') n.click();
        }
      };
      const QF = root.TallyQuestions;
      const fpSum = QF && typeof QF.activeFieldSummary === 'function' ? QF.activeFieldSummary() : { primary: null, fields: [] };
      const fpName = fpSum.primary ? (fpSum.primary.label.length > 14 ? fpSum.primary.label.slice(0, 13) + '\u2026' : fpSum.primary.label) : tr('Tally Patch');
      const unifiedPatchGrp = QF && typeof QF.openFieldPatchesMenu === 'function'
        ? ribGroup(tr('Patches'),
            ribBig('patch', fpSum.primary ? tr('{name} (locked)', { name: fpName }) : tr('Tally Patch'), e => QF.openFieldPatchesMenu(e.currentTarget), { chev: true, menu: true, primary: !!(fpSum.primary || tpCount > 0), cls: 'rb-patch rb-fieldpatch', title: tr('Manage Field Patches (species, wording, units) and Tally Patches (specialist tests & explanations) in one place. Tally Patches take priority for statistical rules; your primary Field Patch sets wording.') }),
            el('div', { class: 'rb-stack' },
              ribSm('newDoc', tr('+ Build field'), () => QF.openFieldPatchBuilder && QF.openFieldPatchBuilder(), { title: tr('Build a reusable Field Patch for your species or field.') }),
              ribSm('exportCsv', tpCount > 0 ? tr('Tally Patch ({n})', { n: tpCount }) : tr('Load patch'), openTallyPatches, { on: tpCount > 0, title: tr('Import or manage verified Tally Patches (.json).') })))
        : tallyPatchGrp;
      if (isSealed) {
        groups.push(
          ribGroup(tr('Sealed plan'),
            ribBig('seal', tr('Run sealed plan'), () => root.TallyPlanSeal && root.TallyPlanSeal.runSealedPlan && root.TallyPlanSeal.runSealedPlan(p, go), { primary: true, title: tr('Analyse your datasheet using the locked test and rules in this sealed plan.') }),
            ribBig('datasheet', tr('Blank datasheet'), () => root.TallyPlanSeal && root.TallyPlanSeal.downloadBlankDatasheet && root.TallyPlanSeal.downloadBlankDatasheet(p, A), { title: tr('Download a ready-to-fill CSV datasheet matching this sealed plan.') }),
            ribBig('print', tr('Print / PDF'), () => root.print(), { title: tr('Print your sealed plan or save it as PDF (Ctrl+P).') })),
          ribGroup(tr('Go to'),
            ribBig('datasheet', tr('Datasheet'), () => go('data'), { title: tr('Switch to the datasheet to enter or paste observations.') })));
        if (unifiedPatchGrp) groups.push(unifiedPatchGrp);
      } else {
        groups.push(
          ribGroup(tr('Experiment design'),
            ribBig('designFlow', tr('Design questions'), () => go('questions'), { primary: view === 'questions', title: tr('Answer or edit the study design questions.') }),
            ribBig('sampleSize', tr('Sample size'), () => clickPlan('[data-row="size"] .pen', false), { title: tr('Open the sample size and power calculator for this plan.') }),
            ribBig('layout', tr('Layout grid'), () => clickPlan('details.laybox', true), { title: tr('Draw your shelf, cage, plot, or multi-well plate experimental layout.') })),
          ribGroup(tr('Seal'),
            ribBig('seal', tr('Review & seal'), () => clickPlan('[data-act="seal"]', false), { primary: view === 'plan', title: tr('Review your plan and create a timestamped seal.') }),
            ribBig('print', tr('Print / PDF'), () => root.print(), { title: tr('Print your plan or save it as PDF (Ctrl+P).') })),
          ribGroup(tr('Go to'),
            ribBig('datasheet', tr('Datasheet'), () => go('data'), { title: tr('Switch to the datasheet to enter or paste observations.') })));
        if (unifiedPatchGrp) groups.push(unifiedPatchGrp);
      }
    } else if (view === 'result') {
      const activeTid = (p && p.result && p.result.primary && p.result.primary.test) || (Q && Q.state && Q.state().test) || '';
      const copyResultTxt = () => {
        const pg = document.querySelector('#result .pg.res');
        const txt = pg ? pg.innerText.trim() : '';
        if (!txt) return;
        if (A && A.copy) A.copy(txt);
        else if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(txt).catch(() => {});
        if (A && A.say) A.say(tr('Copied result summary.'));
      };
      const toggleDetails = () => {
        const btn = [...document.querySelectorAll('#result button')].find(b => /details/i.test(b.textContent || ''));
        if (btn) btn.click();
      };
      groups.push(
        ribGroup(tr('Analysis'),
          ribBig('chooseTest', tr('Choose test'), e => { if (Q && Q.openAnalyseMenu) Q.openAnalyseMenu(e.currentTarget); }, { chev: true, menu: true, cls: 'tb-analyse', title: tr('Switch the current analysis to another statistical test.') }),
          ribBig('addAnalysis', tr('Add analysis'), () => Q && Q.newAnalysis && Q.newAnalysis('identify'), { primary: true, title: tr('Keep this analysis and run another test on the same dataset.') }),
          el('div', { class: 'rb-stack' },
            ribSm('identify', tr('Identify data'), () => { go('data'); if (root.TallyIdentify) root.TallyIdentify.show(); }, { title: tr('Inspect table structure and mini-graphs.') }),
            ribSm('checklist', tr('Checklist'), () => root.TallyChecklist && root.TallyChecklist.toggle(), { title: tr('Fill in study details and preview Methods and Results.') }))),
        ribGroup(tr('Inspect'),
          ribBig('book', tr('Plain guide'), () => { if (activeTid && root.TallyOnePager && root.TallyOnePager.open) root.TallyOnePager.open(activeTid); else if (A && A.say) A.say(tr('Run a test first to open its plain-language guide.')); }, { title: tr('Read the plain-language explanation and assumptions for this test.') }),
          el('div', { class: 'rb-stack' },
            ribSm('details', tr('All details'), toggleDetails, { title: tr('Show or hide full test details, checks, and robustness numbers.') }),
            ribSm('copy', tr('Copy result'), copyResultTxt, { title: tr('Copy the result text and numbers to the clipboard.') }))),
        ribGroup(tr('Next steps'),
          ribBig('fig', tr('Edit figure'), () => go('figures'), { primary: true, title: tr('Customise the publication figure for this analysis.') }),
          ribBig('report', tr('View report'), () => go('report'), { title: tr('Open full Methods, Results, Tables, and Figures report.') }),
          ribBig('datasheet', tr('Datasheet'), () => go('data'), { title: tr('Return to the datasheet.') })));
    } else if (view === 'figures') {
      const getFa = () => root.TallyFigurePage && root.TallyFigurePage.active && root.TallyFigurePage.active.actions;
      const fa = getFa();
      const clickFigView = (id, label) => {
        const curFa = getFa();
        if (curFa && curFa.setView) { curFa.setView(id); if (S && S.renderRail) S.renderRail(); return; }
        const b = [...document.querySelectorAll('#figures .fl .sg button')].find(x => x.textContent.trim().toLowerCase() === label.toLowerCase());
        if (b) b.click();
      };
      const curFigView = fa && fa.viewNow ? fa.viewNow() : 'screen';
      const tblOn = !!(fa && fa.tableOn && fa.tableOn());
      const isScat = !!(fa && fa.isScatter && fa.isScatter());
      const isFigOnly = !!(fa && fa.isFigureOnly && fa.isFigureOnly());
      groups.push(
        ribGroup(tr('History'),
          el('div', { class: 'rb-stack' },
            ribSm('undo', tr('Undo'), () => { const f = getFa(); if (f && f.undo) { f.undo(); if (S && S.renderRail) S.renderRail(); } }, { disabled: !(fa && fa.canUndo && fa.canUndo()), title: tr('Undo the last figure change (Ctrl+Z).') }),
            ribSm('redo', tr('Redo'), () => { const f = getFa(); if (f && f.redo) { f.redo(); if (S && S.renderRail) S.renderRail(); } }, { disabled: !(fa && fa.canRedo && fa.canRedo()), title: tr('Redo the last undone figure change (Ctrl+Y).') }))),
        ribGroup(tr('Figure'),
          ribBig('addAnalysis', tr('New figure'), () => { const f = getFa(); if (f && f.newFigure) { f.newFigure(); if (S && S.renderRail) S.renderRail(); } }, { title: tr('Add another figure to this analysis.') }),
          isScat ? ribBig('swapXY', tr('Swap X / Y'), () => { const f = getFa(); if (f && f.swapXY) f.swapXY(); }, { title: tr('Exchange the horizontal (X) and vertical (Y) axes.') }) : null,
          el('div', { class: 'rb-stack' },
            ribSm('copy', tr('Duplicate'), () => { const f = getFa(); if (f && f.duplicate) f.duplicate(); }, { title: tr('Make a copy of the current figure to try another style.') }),
            ribSm('reset', tr('Reset'), () => { const f = getFa(); if (f && f.resetFigure) f.resetFigure(); }, { danger: true, title: tr('Reset this figure back to its default style.') }))),
        isFigOnly ? ribGroup(tr('Explore'),
          ribBig('identify', tr('Explore tests'), () => { const f = getFa(); if (f && f.focusExplore) f.focusExplore(); }, { cls: 'rb-identify', title: tr('See statistical tests that fit this figure for data exploration.') }),
          ribBig('summary', tr('Pick columns'), () => { go('data'); if (root.TallyIdentify) root.TallyIdentify.show({ figureHint: true }); }, { title: tr('Choose different datasheet columns for this figure.') })) : null,
        ribGroup(tr('Page view'),
          el('div', { class: 'rb-stack' },
            ribSm('fig', tr('Screen'), () => clickFigView('screen', 'Screen'), { on: curFigView === 'screen' && !tblOn, title: tr('Interactive screen view.') }),
            ribSm('report', tr('A4 page'), () => clickFigView('a4', 'A4 page'), { on: curFigView === 'a4' && !tblOn, title: tr('Preview the figure at real size on an A4 page.') })),
          el('div', { class: 'rb-stack' },
            ribSm('word', tr('Publication'), () => clickFigView('publication', 'Publication'), { on: curFigView === 'publication' && !tblOn, title: tr('Preview at journal column width.') }),
            ribSm('summary', tr('Data table'), () => { const f = getFa(); if (f && f.toggleTable) { f.toggleTable(); if (S && S.renderRail) S.renderRail(); } }, { on: tblOn, title: tr('Inspect the exact numbers drawn in this figure.') }))),
        ribGroup(tr('Export'),
          ribBig('png', tr('PNG 300 dpi'), () => { const f = getFa(); if (f && f.downloadAs) f.downloadAs('png', 300); }, { title: tr('Download a 300-DPI PNG image ready for slides or manuscripts.') }),
          el('div', { class: 'rb-stack' },
            ribSm('svgFile', tr('SVG vector'), () => { const f = getFa(); if (f && f.downloadAs) f.downloadAs('svg', null); }, { title: tr('Download a lossless vector SVG file.') }),
            ribSm('print', tr('PDF vector'), () => { const f = getFa(); if (f && f.downloadAs) f.downloadAs('pdf', null); }, { title: tr('Download a publication vector PDF.') })),
          ribBig('report', tr('Open report'), () => go('report'), { primary: true, title: tr('Open the full report with this figure included.') })));
    } else if (view === 'report') {
      const clickRepBtn = pat => {
        const b = [...document.querySelectorAll('#report button')].find(x => pat.test(x.textContent || ''));
        if (b) b.click();
      };
      groups.push(
        ribGroup(tr('Export report'),
          /* Renamed from "Copy with figures" to "Copy all" (Daniel, 13 Dec 2026) */
          ribBig('copy', tr('Copy all'), () => clickRepBtn(/copy/i), { primary: true, title: tr('Copy all report text, tables, and 200-DPI figures for Word or LibreOffice Writer.') }),
          ribBig('word', tr('Word (.docx)'), () => root.TallyReport && root.TallyReport.word(p), { title: tr('Download a formatted Microsoft Word / LibreOffice Writer (.docx) report.') }),
          ribBig('print', tr('Print / PDF'), () => root.print(), { title: tr('Print or save as PDF (Ctrl+P).') }),
          ribBig('report', tr('A4 preview'), () => clickRepBtn(/^export$/i), { title: tr('Open paginated A4 print preview.') })),
        ribGroup(tr('Sections'),
          el('div', { class: 'rb-stack' },
            ribSm('report', tr('Main report'), () => clickRepBtn(/^report$/i), { title: tr('View the main Methods, Results, Tables, and Figures report.') }),
            ribSm('details', tr('Supplementary'), () => clickRepBtn(/supplementary/i), { title: tr('View the supplementary details, checks, and reproducibility notes.') }))),
        ribGroup(tr('Edit'),
          ribBig('fig', tr('Edit figure'), () => go('figures'), { title: tr('Go back to customise the figure.') }),
          ribBig('details', tr('View result'), () => go('result'), { title: tr('Return to the Result screen.') }),
          ribBig('datasheet', tr('Datasheet'), () => go('data'), { title: tr('Return to the datasheet.') })));
    } else if (view === 'learn') {
      groups.push(
        ribGroup(tr('Back to your work'),
          ribBig('datasheet', tr('Datasheet'), () => go('data'), { primary: true, title: tr('Return to your datasheet.') }),
          ribBig('plan', tr('Plan'), () => go('plan'), { title: tr('Return to your study plan.') }),
          ribBig('fig', tr('Figures'), () => go('figures'), { title: tr('Return to your figures.') })),
        ribGroup(tr('Learn statistics'),
          ribBig('learn', tr('10 lessons'), () => { if (root.Learn && root.Learn.open) root.Learn.open('generate'); }, { title: tr('Interactive visual lessons in plain English.') }),
          ribBig('details', tr('Test explainers'), () => { if (root.Learn && root.Learn.openTests) root.Learn.openTests(); }, { title: tr('Plain-language guides to every statistical test in Tally.') })));
    }

    const collapsed = !!(document.body && document.body.classList.contains('ribbon-collapsed'));
    const foldBtn = el('button', {
      type: 'button',
      class: 'rb-fold',
      title: tr(collapsed ? 'Show ribbon' : 'Collapse ribbon'),
      'aria-label': tr(collapsed ? 'Show ribbon' : 'Collapse ribbon'),
      onclick: () => { if (document.body) document.body.classList.toggle('ribbon-collapsed'); if (S && S.renderRail) S.renderRail(); },
    }, ic(collapsed ? 'chevd' : 'chevu'));
    return el('div', { class: 'tb-ribbon', role: 'toolbar', 'aria-label': tr('Ribbon') }, ...groups.filter(Boolean), foldBtn);
  }

  function rail(host, view, go, home, help) {
    const p = project(); if (!p) return;
    const A = root.TallyApp, S = root.TallyShell, say = (t, k) => A && A.say(t, k);
    const a = attention(p);
    const state = el('span', { class: 'state', 'aria-live': 'polite', text: savedAt && savedAt.id === p.id ? tr('Saved {t}', { t: savedAt.t }) : '' });
    const done = () => { savedAt = { id: p.id, t: hhmm() }; state.textContent = tr('Saved {t}', { t: savedAt.t }); };
    const refused = r => { if (r.why !== 'cancel') say(tr('Tally could not save the project. Try again, or choose another place.'), 'error'); };
    const saveNow = async () => {
      if (S && S.flush) S.flush();
      if (!desk()) { if (save()) done(); return; }
      const r = await saveFile(p.id); if (r.ok) done(); else refused(r);
    };
    const open = el('div', { class: 'attlist', hidden: true }, a.length ? a.map(t => el('div', { text: t })) : el('div', { class: 'none', text: tr('Nothing needs your attention') }));
    const att = el('button', { type: 'button', class: 'drop' + (a.length ? ' red' : ''), 'aria-expanded': 'false', title: tr('Attention'), onclick: () => { open.hidden = !open.hidden; att.setAttribute('aria-expanded', String(!open.hidden)); } },
      ic('attn'), el('span', { text: tr('Attention') }), a.length ? el('b', { class: 'count', text: String(a.length) }) : null, ic('chevd', 'chev'));
    const logo = root.document && root.document.querySelector('#brand .logo');
    const menuBtn = (label, getItems, cls) => el('button', { type: 'button', class: 'tb-menu' + (cls ? ' ' + cls : ''), 'aria-haspopup': 'menu',
      onclick: e => { const b = e.currentTarget.getBoundingClientRect(); if (A) A.menu(b.left, b.bottom + 2, getItems(e)); } }, label, ic('chevd', 'chev'));
    const fileBtn = menuBtn(tr('File'), () => fileMenuItems(p, saveNow, refused), 'tb-file');
    const editBtn = menuBtn(tr('Edit'), () => editMenuItems(), 'tb-edit');
    const viewBtn = menuBtn(tr('View'), () => viewMenuItems(), 'tb-view');
    const helpBtn = el('button', { type: 'button', class: 'tb-menu help', 'aria-haspopup': 'menu', onclick: help }, tr('Help'), ic('chevd', 'chev'));
    const ribCollapsed = !!(document.body && document.body.classList.contains('ribbon-collapsed'));
    const ribExpandBtn = ribCollapsed ? el('button', { type: 'button', class: 'tb-menu', title: tr('Show ribbon'), onclick: () => { document.body.classList.remove('ribbon-collapsed'); if (S && S.renderRail) S.renderRail(); } }, tr('Show ribbon'), ic('chevd', 'chev')) : null;
    const noteCount = root.TallySendBack && root.TallySendBack.countFor ? root.TallySendBack.countFor(p.id) : 0;
    const trialRecOn = !!(root.TallySendBack && root.TallySendBack.isRecording && root.TallySendBack.isRecording());
    const notesBtn = root.TallySendBack
      ? el('button', {
          type: 'button',
          class: 'drop sugg' + (trialRecOn ? ' trial-active' : '') + (noteCount ? ' has-notes' : ''),
          title: trialRecOn
            ? tr('Trial recording is active (clicks, screens and time tracked). Click to add a note or export.')
            : tr('Start trial recording and record comments without shifting your workspace'),
          onclick: e => root.TallySendBack.open(null, e.currentTarget),
        }, trialRecOn ? el('span', { class: 'trial-dot', 'aria-hidden': 'true' }) : null, el('span', { text: trialRecOn ? tr('Trial active') : tr('Trial notes') }), noteCount ? el('b', { class: 'count', text: String(noteCount) }) : null)
      : null;
    const viewLabels = { data: tr('Datasheet'), plan: tr('Plan'), questions: tr('Plan'), result: tr('Result'), figures: tr('Figures'), report: tr('Report') };
    const crumb = el('span', { class: 'tb-crumb', title: p.name },
      el('b', { text: p.name }),
      el('span', { class: 'tb-csep', text: '/' }),
      el('span', { text: viewLabels[view] || '' }));
    /* Slim light menu bar (Save, Undo, Redo moved to Ribbon; Sidebar toggle moved to Sidebar; page navigation in Projects sidebar) */
    const strip = el('div', { class: 'tb-strip' },
      (() => { const m = el('span', { class: 'tbmark', 'aria-hidden': 'true' }); if (logo) m.append(...[...logo.childNodes].map(n => n.cloneNode(true))); return m; })(),
      el('div', { class: 'tb-menus', role: 'menubar', 'aria-label': tr('Main menu') }, fileBtn, editBtn, viewBtn, helpBtn, ribExpandBtn),
      el('span', { class: 'tb-sep', 'aria-hidden': 'true' }),
      crumb,
      el('div', { class: 'file' }, state),
      el('div', { class: 'railfoot' }, a.length ? open : null, a.length ? att : null, notesBtn, desk() ? el('button', { type: 'button', class: 'drop', onclick: () => exportWindow(p.id) }, el('span', { text: tr('Export experiment') })) : null,
        el('div', { class: 'tsz', role: 'group', 'aria-label': tr('Interface size') },
          el('button', { type: 'button', class: 'tsz-step', 'aria-label': tr('Smaller text'), title: tr('Smaller (Ctrl -)'), disabled: scalePct <= SCALE_MIN, text: '\u2212', onclick: () => setScale(scalePct - 10) }),
          el('button', { type: 'button', class: 'tsz-pct', 'aria-label': tr('Interface size') + ': ' + scalePct + '%', title: tr('Click to adjust text and interface size (75% to 160%)'), text: scalePct + '%', onclick: e => openZoomPopover(e.currentTarget) }),
          el('button', { type: 'button', class: 'tsz-step', 'aria-label': tr('Larger text'), title: tr('Larger (Ctrl +)'), disabled: scalePct >= SCALE_MAX, text: '+', onclick: () => setScale(scalePct + 10) }))));
    host.replaceChildren(strip, buildRibbon(p, view, go, saveNow, refused));
  }

  /* Prism-style collapsible left sidebar: true nested tree, multi-select (Ctrl/Cmd+click, Shift+click, Ctrl/Shift+arrows), batch actions & multi-drag */
  const expandedProjs = new Set();
  const sbSelected = new Set();
  let sbAnchor = null, sbFocus = null;
  let lastAutoCur = null;
  function sidebar(host, view, go, openProject) {
    if (!host) return;
    const prevTree = host.querySelector('.sb-tree');
    const prevScroll = prevTree ? prevTree.scrollTop : 0;
    const hadTreeFocus = !!(prevTree && document.activeElement && prevTree.contains(document.activeElement));
    const A = root.TallyApp, S = root.TallyShell, st = load(), cur = project();
    if (cur && cur.id !== lastAutoCur) {
      expandedProjs.clear();
      expandedProjs.add(cur.id);
      lastAutoCur = cur.id;
    }
    const validIds = new Set([...st.projects.map(p => 'proj:' + p.id), ...st.folders.map(f => 'folder:' + f.id)]);
    for (const k of [...sbSelected]) if (!validIds.has(k)) sbSelected.delete(k);
    if (sbAnchor && !validIds.has(sbAnchor)) sbAnchor = null;
    if (sbFocus && !validIds.has(sbFocus)) sbFocus = null;
    const refresh = () => { if (S && S.renderRail) S.renderRail(); else sidebar(host, view, go, openProject); };
    const folderById = new Map(st.folders.map(f => [f.id, f]));
    const validParent = f => (f.parent && f.parent !== f.id && folderById.has(f.parent) ? f.parent : null);
    const visibleKeys = [];
    const selProjIds = () => [...sbSelected].filter(k => k.startsWith('proj:')).map(k => k.slice(5));
    const selFolderIds = () => [...sbSelected].filter(k => k.startsWith('folder:')).map(k => k.slice(7));
    const moveManyDialog = projIds => {
      if (!A || !root.UI || !projIds.length) return;
      let d = null;
      const firstP = st.projects.find(p => p.id === projIds[0]);
      const opts = [['', tr('Top level (no folder)')], ...st.folders.map(f => [f.id, f.name])];
      const sel = el('select', { class: 'sb-input', 'aria-label': tr('Folder') }, opts.map(([id, name]) => el('option', { value: id, selected: firstP && (firstP.folder || '') === id ? true : null, text: name })));
      const msg = projIds.length === 1 && firstP
        ? tr('Move "{name}" to:', { name: firstP.name })
        : tr('Move {n} selected projects to:', { n: projIds.length });
      d = A.dialog(tr('Move projects'), el('label', { class: 'sb-fld' }, el('span', { text: msg }), sel),
        el('div', { class: 'btns end' }, root.UI.button(tr('Cancel'), () => d && d.close(), 'btn'), root.UI.button(tr('Move'), () => {
          for (const pid of projIds) root.TallyProjects.moveProject(pid, sel.value || null);
          sbSelected.clear();
          if (d) d.close();
          refresh();
        }, 'btn primary')));
    };
    const confirmDelete = (title, msg, onYes) => {
      if (!A || !root.UI) return;
      let d = null;
      d = A.dialog(title, el('p', { text: msg }),
        el('div', { class: 'btns end' }, root.UI.button(tr('Cancel'), () => d && d.close(), 'btn'), root.UI.button(tr('Delete'), () => { if (d) d.close(); onYes(); }, 'btn primary')));
    };
    const batchDelete = () => {
      const pids = selProjIds(), fids = selFolderIds(), total = pids.length + fids.length;
      if (!total) return;
      confirmDelete(tr('Delete selected items'), tr('Delete {n} selected items? Projects inside deleted folders will move to the top level. Deleted projects cannot be undone.', { n: total }), () => {
        const wasCur = cur && pids.includes(cur.id);
        for (const fid of fids) root.TallyProjects.removeFolder(fid);
        for (const pid of pids) root.TallyProjects.removeProject(pid);
        sbSelected.clear(); sbAnchor = null; sbFocus = null;
        const rem = load().projects;
        if (wasCur) {
          if (rem.length) openProject(rem[0].id, 'data');
          else createProject(null, 'quick');
        } else refresh();
      });
    };
    const selectClick = (key, e) => {
      if (e.shiftKey && sbAnchor && visibleKeys.includes(sbAnchor) && visibleKeys.includes(key)) {
        const a = visibleKeys.indexOf(sbAnchor), b = visibleKeys.indexOf(key);
        const lo = Math.min(a, b), hi = Math.max(a, b);
        if (!(e.ctrlKey || e.metaKey)) sbSelected.clear();
        for (let i = lo; i <= hi; i++) sbSelected.add(visibleKeys[i]);
        sbFocus = key;
        refresh();
        return true;
      }
      if (e.ctrlKey || e.metaKey) {
        if (!sbSelected.size && cur) sbSelected.add('proj:' + cur.id);
        if (sbSelected.has(key)) sbSelected.delete(key); else sbSelected.add(key);
        sbAnchor = key; sbFocus = key;
        refresh();
        return true;
      }
      sbSelected.clear();
      sbSelected.add(key);
      sbAnchor = key; sbFocus = key;
      return false;
    };
    const batchMenu = (x, y) => {
      if (!A) return;
      const pids = selProjIds(), total = sbSelected.size;
      const items = [];
      if (pids.length) {
        items.push([tr('Move {n} projects to folder\u2026', { n: pids.length }), () => moveManyDialog(pids)]);
        items.push([tr('Duplicate {n} projects', { n: pids.length }), () => {
          for (const pid of pids) root.TallyProjects.duplicateProject(pid);
          sbSelected.clear();
          refresh();
        }]);
        items.push(null);
      }
      items.push([tr('Delete {n} selected items\u2026', { n: total }), batchDelete]);
      items.push([tr('Clear selection'), () => { sbSelected.clear(); refresh(); }]);
      A.menu(x, y, items);
    };
    function projectNode(proj, depth) {
      const key = 'proj:' + proj.id;
      visibleKeys.push(key);
      const isCur = cur && cur.id === proj.id;
      const isMultiSel = sbSelected.has(key);
      const isFoc = sbFocus === key;
      const pages = pagesFor(proj, isCur ? view : null);
      const canExpand = pages.length > 1;
      const isOpen = canExpand && expandedProjs.has(proj.id);
      const firstView = pages[0] ? pages[0][0] : 'data';
      const actMenu = e => {
        e.preventDefault();
        e.stopPropagation();
        const b = e.currentTarget && e.currentTarget.getBoundingClientRect ? e.currentTarget.getBoundingClientRect() : null;
        const x = typeof e.clientX === 'number' && e.type === 'contextmenu' ? e.clientX : (b ? b.left : 80);
        const y = typeof e.clientY === 'number' && e.type === 'contextmenu' ? e.clientY : (b ? b.bottom + 2 : 80);
        if (!A) return;
        if (sbSelected.size > 1 && sbSelected.has(key)) { batchMenu(x, y); return; }
        A.menu(x, y, [
          [tr('Rename\u2026'), () => askName(tr('Rename project'), tr('Project name'), proj.name, name => { root.TallyProjects.renameProject(proj.id, name); refresh(); })],
          [tr('Duplicate project'), () => { const copy = root.TallyProjects.duplicateProject(proj.id); if (copy) openProject(copy.id, 'data'); }],
          [tr('Move to folder\u2026'), () => moveManyDialog([proj.id])],
          null,
          [tr('Delete project\u2026'), () => confirmDelete(tr('Delete project'), tr('Delete "{name}"? This cannot be undone.', { name: proj.name }), () => {
            const wasCur = cur && cur.id === proj.id;
            root.TallyProjects.removeProject(proj.id);
            const rem = load().projects;
            if (wasCur) {
              if (rem.length) openProject(rem[0].id, 'data');
              else createProject(null, 'quick');
            } else refresh();
          })],
        ]);
      };
      const row = el('div', {
        class: 'sb-row sb-proj' + (isCur ? ' active' : '') + (isMultiSel && sbSelected.size > 1 ? ' sb-sel' : '') + (isFoc ? ' sb-foc' : ''),
        'data-sbkey': key,
        'aria-selected': String(isMultiSel || isCur),
        draggable: 'true',
        ondragstart: e => {
          const dragIds = sbSelected.size > 1 && sbSelected.has(key) ? selProjIds() : [proj.id];
          if (e.dataTransfer) { e.dataTransfer.setData('text/plain', 'projs:' + JSON.stringify(dragIds)); e.dataTransfer.effectAllowed = 'move'; }
          row.classList.add('dragging');
        },
        ondragend: () => row.classList.remove('dragging'),
        oncontextmenu: actMenu,
      },
        canExpand
          ? el('button', { type: 'button', class: 'sb-caret', 'aria-expanded': String(isOpen), 'aria-label': tr(isOpen ? 'Collapse project' : 'Expand project'),
              onclick: e => { e.stopPropagation(); if (isOpen) expandedProjs.delete(proj.id); else expandedProjs.add(proj.id); refresh(); } }, ic(isOpen ? 'chevd' : 'chevr'))
          : el('span', { class: 'sb-caret sb-leaf', 'aria-hidden': 'true' }),
        el('button', { type: 'button', class: 'sb-name', title: proj.name,
          onclick: e => { if (selectClick(key, e)) return; if (isCur) go(firstView); else openProject(proj.id, firstView); } },
          ic(isQuickProject(proj) ? 'grid' : 'doc', 'sb-ic'), el('span', { text: proj.name })),
        el('button', { type: 'button', class: 'sb-more', 'aria-label': tr('Project options'), title: tr('Project options'), onclick: actMenu }, ic('dots')));
      const savedList = Array.isArray(proj.analyses) ? proj.analyses : [];
      const pageNodes = [];
      for (const [v, iconName, label] of pages) {
        pageNodes.push(el('li', {}, el('button', { type: 'button', class: 'sb-page' + (isCur && view === v ? ' on' : ''),
          onclick: () => { if (isCur) go(v); else openProject(proj.id, v); } }, ic(iconName, 'sb-ic'), el('span', { text: label }))));
        if (v === 'result' && savedList.length > 0) {
          savedList.forEach((an, idx) => {
            const isActiveAn = isCur && proj.activeAnalysisId === an.id;
            pageNodes.push(el('li', { class: 'sb-an-li' },
              el('button', {
                type: 'button',
                class: 'sb-an' + (isActiveAn ? ' active' : ''),
                title: an.label,
                onclick: () => {
                  const openNow = () => { if (root.TallyQuick && root.TallyQuick.openAnalysis) root.TallyQuick.openAnalysis(an.id, 'result'); else go('result'); };
                  if (isCur) openNow();
                  else { openProject(proj.id, 'result'); setTimeout(openNow, 30); }
                },
              }, el('span', { class: 'sb-an-n', text: String(idx + 1) + '.' }), el('span', { class: 'sb-an-t', text: an.label })),
              isCur && savedList.length > 1 ? el('button', {
                type: 'button', class: 'sb-an-x', title: tr('Remove saved analysis'), 'aria-label': tr('Remove saved analysis'),
                onclick: e => { e.stopPropagation(); if (root.TallyQuick && root.TallyQuick.removeAnalysis) root.TallyQuick.removeAnalysis(an.id); },
                text: '\u00d7',
              }) : null));
          });
          if (isCur) {
            pageNodes.push(el('li', { class: 'sb-an-li' },
              el('button', {
                type: 'button', class: 'sb-an-add',
                title: tr('Keep current analysis and add another test on the same dataset'),
                onclick: () => root.TallyQuick && root.TallyQuick.newAnalysis && root.TallyQuick.newAnalysis('identify'),
                text: '+ ' + tr('Add analysis'),
              })));
          }
        }
      }
      const children = isOpen ? el('ul', { class: 'sb-pages' }, pageNodes) : null;
      return el('div', { class: 'sb-item' }, row, children);
    }
    function folderNode(folder, depth, seen) {
      if (depth > 6 || seen.has(folder.id)) return null;
      const key = 'folder:' + folder.id;
      visibleKeys.push(key);
      const nextSeen = new Set(seen); nextSeen.add(folder.id);
      const isOpen = folder.open !== false;
      const isMultiSel = sbSelected.has(key);
      const isFoc = sbFocus === key;
      const subFolders = st.folders.filter(f => validParent(f) === folder.id);
      const projs = st.projects.filter(p => p.folder === folder.id);
      const actMenu = e => {
        e.preventDefault();
        e.stopPropagation();
        const b = e.currentTarget && e.currentTarget.getBoundingClientRect ? e.currentTarget.getBoundingClientRect() : null;
        const x = typeof e.clientX === 'number' && e.type === 'contextmenu' ? e.clientX : (b ? b.left : 80);
        const y = typeof e.clientY === 'number' && e.type === 'contextmenu' ? e.clientY : (b ? b.bottom + 2 : 80);
        if (!A) return;
        if (sbSelected.size > 1 && sbSelected.has(key)) { batchMenu(x, y); return; }
        A.menu(x, y, [
          [tr('New planned experiment here'), () => { folder.open = true; save(); createProject(folder.id, 'plan'); }],
          [tr('New quick analysis here'), () => { folder.open = true; save(); createProject(folder.id, 'quick'); }],
          [tr('New subfolder\u2026'), () => askName(tr('New subfolder'), tr('Folder name'), '', name => { folder.open = true; root.TallyProjects.addFolder(name, folder.id); refresh(); })],
          [tr('Rename folder\u2026'), () => askName(tr('Rename folder'), tr('Folder name'), folder.name, name => { root.TallyProjects.renameFolder(folder.id, name); refresh(); })],
          null,
          [tr('Delete folder\u2026'), () => confirmDelete(tr('Delete folder'), tr('Delete folder "{name}"? Projects inside it will move to the top level.', { name: folder.name }), () => { root.TallyProjects.removeFolder(folder.id); refresh(); })],
        ]);
      };
      const count = projs.length + subFolders.length;
      const row = el('div', {
        class: 'sb-row sb-folder' + (isOpen ? ' open' : '') + (isMultiSel && sbSelected.size > 1 ? ' sb-sel' : '') + (isFoc ? ' sb-foc' : ''),
        'data-sbkey': key,
        'aria-selected': String(isMultiSel),
        oncontextmenu: actMenu,
        ondragover: e => { e.preventDefault(); row.classList.add('drop-over'); },
        ondragleave: () => row.classList.remove('drop-over'),
        ondrop: e => {
          e.preventDefault();
          row.classList.remove('drop-over');
          const payload = e.dataTransfer ? e.dataTransfer.getData('text/plain') : '';
          if (payload.startsWith('projs:')) {
            try {
              const ids = JSON.parse(payload.slice(6));
              if (Array.isArray(ids) && ids.length) {
                folder.open = true;
                for (const pid of ids) root.TallyProjects.moveProject(pid, folder.id);
                sbSelected.clear();
                refresh();
              }
            } catch { /* ignore */ }
          } else if (payload.startsWith('proj:')) {
            folder.open = true;
            root.TallyProjects.moveProject(payload.slice(5), folder.id);
            refresh();
          }
        },
      },
        el('button', { type: 'button', class: 'sb-caret', 'aria-expanded': String(isOpen), 'aria-label': tr(isOpen ? 'Collapse folder' : 'Expand folder'),
          onclick: e => { e.stopPropagation(); folder.open = !isOpen; save(); refresh(); } }, ic(isOpen ? 'chevd' : 'chevr')),
        el('button', { type: 'button', class: 'sb-name', title: folder.name,
          onclick: e => { if (selectClick(key, e)) return; folder.open = !isOpen; save(); refresh(); } },
          ic('folder', 'sb-ic'), el('span', { text: folder.name }), count ? el('span', { class: 'sb-cnt', text: String(count) }) : null),
        el('button', { type: 'button', class: 'sb-more', 'aria-label': tr('Folder options'), title: tr('Folder options'), onclick: actMenu }, ic('dots')));
      const body = isOpen ? el('div', { class: 'sb-children' },
        ...subFolders.map(sf => folderNode(sf, depth + 1, nextSeen)),
        ...projs.map(pr => projectNode(pr, depth + 1)),
        !subFolders.length && !projs.length ? el('div', { class: 'sb-empty', text: tr('Empty folder') }) : null) : null;
      return el('div', { class: 'sb-item' }, row, body);
    }
    const rootFolders = st.folders.filter(f => !validParent(f));
    const rootProjects = st.projects.filter(p => !p.folder || !folderById.has(p.folder));
    const head = el('div', { class: 'sb-head' },
      el('span', { class: 'sb-title', text: tr('Projects') }),
      sbSelected.size > 1 ? el('span', { class: 'sb-selcnt', text: tr('{n} selected', { n: sbSelected.size }) }) : null,
      el('div', { class: 'sb-acts' },
        el('button', { type: 'button', class: 'sb-act', title: tr('New folder'), 'aria-label': tr('New folder'),
          onclick: () => askName(tr('New folder'), tr('Folder name'), '', name => { root.TallyProjects.addFolder(name, null); refresh(); }) }, ic('folder'), el('span', { text: '+' })),
        el('button', { type: 'button', class: 'sb-act', title: tr('New planned experiment'), 'aria-label': tr('New planned experiment'),
          onclick: () => createProject(null, 'plan') }, ic('plus')),
        el('button', { type: 'button', class: 'sb-act sb-hide', title: tr('Hide projects sidebar'), 'aria-label': tr('Hide projects sidebar'),
          onclick: () => { if (S && S.toggleSidebar) S.toggleSidebar(); } }, '\u00ab')));
    const tree = el('div', {
      class: 'sb-tree', role: 'tree', tabindex: '0', 'aria-multiselectable': 'true', 'aria-label': tr('Projects and folders'),
      onkeydown: e => {
        if (!visibleKeys.length) return;
        const curKey = sbFocus && visibleKeys.includes(sbFocus) ? sbFocus : (cur && visibleKeys.includes('proj:' + cur.id) ? 'proj:' + cur.id : visibleKeys[0]);
        const idx = visibleKeys.indexOf(curKey);
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
          e.preventDefault();
          const nextIdx = Math.max(0, Math.min(visibleKeys.length - 1, idx + (e.key === 'ArrowDown' ? 1 : -1)));
          const nextKey = visibleKeys[nextIdx];
          if (e.shiftKey) {
            if (!sbAnchor || !visibleKeys.includes(sbAnchor)) sbAnchor = curKey;
            const a = visibleKeys.indexOf(sbAnchor);
            const lo = Math.min(a, nextIdx), hi = Math.max(a, nextIdx);
            if (!(e.ctrlKey || e.metaKey)) sbSelected.clear();
            for (let i = lo; i <= hi; i++) sbSelected.add(visibleKeys[i]);
          } else if (e.ctrlKey || e.metaKey) {
            /* Ctrl+Arrow moves focus cursor without clearing selection; press Space to toggle */
          } else {
            sbSelected.clear();
            sbSelected.add(nextKey);
            sbAnchor = nextKey;
          }
          sbFocus = nextKey;
          refresh();
          return;
        }
        if (e.key === ' ' && curKey) {
          e.preventDefault();
          if (sbSelected.has(curKey)) sbSelected.delete(curKey); else sbSelected.add(curKey);
          sbAnchor = curKey; sbFocus = curKey;
          refresh();
          return;
        }
        if (e.key === 'Enter' && curKey) {
          e.preventDefault();
          if (curKey.startsWith('proj:')) openProject(curKey.slice(5), 'data');
          else if (curKey.startsWith('folder:')) { const f = folderById.get(curKey.slice(7)); if (f) { f.open = f.open === false; save(); refresh(); } }
          return;
        }
        if (e.key === 'Delete' || e.key === 'Backspace') {
          if (sbSelected.size) { e.preventDefault(); batchDelete(); }
          return;
        }
        if (e.key === 'Escape' && sbSelected.size) {
          e.preventDefault();
          sbSelected.clear(); sbFocus = null;
          refresh();
        }
      },
    },
      ...rootFolders.map(f => folderNode(f, 0, new Set())),
      ...rootProjects.map(pr => projectNode(pr, 0)));
    const foot = el('div', { class: 'sb-foot' },
      desk() ? el('button', { type: 'button', class: 'sb-link', onclick: async () => {
        const r = await openFile();
        if (r.ok) { if (S) S.openProject(r.id); }
        else if (r.why !== 'cancel' && A && A.say) A.say(r.message || tr('Tally could not open this project. Try again, or choose another file.'), 'error');
      } }, tr('Open Tally project (.tally)\u2026')) : null,
      el('button', { type: 'button', class: 'sb-link', onclick: () => A && A.openFile() }, tr('Open spreadsheet\u2026')),
      root.TallyTrialData ? el('button', { type: 'button', class: 'sb-link', onclick: () => root.TallyTrialData.open() }, tr('Sample datasets\u2026')) : null);
    host.replaceChildren(head, tree, foot);
    if (prevScroll > 0) tree.scrollTop = prevScroll;
    if (hadTreeFocus) tree.focus({ preventScroll: true });
    /* Non-shifting floating left-edge reopen pill when the Projects sidebar is collapsed */
    if (root.document && document.body) {
      let tab = document.getElementById('sb-reopen');
      const collapsed = document.body.classList.contains('sb-collapsed');
      if (collapsed) {
        if (!tab) {
          tab = el('button', {
            type: 'button', id: 'sb-reopen', class: 'sb-reopen',
            title: tr('Show projects sidebar'), 'aria-label': tr('Show projects sidebar'),
            onclick: () => { if (S && S.toggleSidebar) S.toggleSidebar(); },
          }, '\u00bb ', el('span', { text: tr('Projects') }));
          document.body.append(tab);
        }
        tab.hidden = false;
      } else if (tab) {
        tab.hidden = true;
      }
    }
  }

  function isBlankProject(p) {
    if (!p || p.example || p.folder || p.result) return false;
    if (draftId && p.id === draftId) return true;
    const defNames = [tr('New project'), tr('Quick analysis'), tr('New experiment'), 'New project', 'Quick analysis', 'New experiment'];
    if (!defNames.includes(String(p.name || '').trim())) return false;
    if (p.plan && p.plan.sealed) return false;
    const ans = p.plan && p.plan.answers;
    if (ans && typeof ans === 'object' && Object.keys(ans).some(k => ans[k] !== undefined && ans[k] !== null && ans[k] !== '')) return false;
    const csv = p.sheet && typeof p.sheet.csv === 'string' ? p.sheet.csv : '';
    if (csv.replace(/[\s,;"'\r\n]+/g, '').length > 0) return false;
    return true;
  }
  function pruneEmpty() {
    const s = load(), before = s.projects.length;
    if (before <= 1) return 0;
    const real = s.projects.filter(p => !isBlankProject(p));
    s.projects = real.length ? real : [s.projects[s.projects.length - 1]];
    if (s.projects.length !== before) {
      if (current.id && !s.projects.some(p => p.id === current.id)) current.id = null;
      save();
    }
    return before - s.projects.length;
  }

  root.TallyProjects = {
    load, save, project, status, attention, rail, sidebar, uid, setScale, scale: () => scalePct, isBlankProject, pruneEmpty,
    RUN_FIELDS, RUNS_MOST, runLine, runsToJsonl, runsFromJsonl, openFile, saveFile, saveCopy, closeFile, exportFile, exportWindow, exportSent, DEFAULT_INCLUDE_DATA, includeOf, setInclude,
    /* for tests: the move's parts, and the switch that turns the move on before the first read */
    _test: { toExperiments, back, flat, nested, same, uuid, isUuid, isMoment, move: on => { MOVE = !!on; } },
    valueRules,   /* the rules' shape check, also for a sealed record's rules (sheet-checks.js) */
    open: id => { current.id = id; dropGone(); return project(); },
    currentId: () => current.id,
    addFolder: (name, parent = null) => { const f = { id: uid('f-'), name: cleanName(name) || tr('Folder'), open: true, ...(parent ? { parent } : {}) }; load().folders.push(f); save(); return f; },
    renameFolder: (id, name) => { const f = load().folders.find(x => x.id === id); const v = cleanName(name); if (f && v) { f.name = v; save(); } },
    renameProject: (id, name) => { const p = load().projects.find(x => x.id === id); const v = cleanName(name); if (p && v) { p.name = v; p.title = v; save(); } },
    duplicateProject: id => {
      const s = load(), orig = s.projects.find(x => x.id === id);
      if (!orig) return null;
      const copy = JSON.parse(JSON.stringify(orig));
      copy.id = uid('p-');
      copy.name = cleanName((orig.name || tr('Project')) + ' (' + tr('copy') + ')');
      copy.title = copy.name;
      copy.at = Date.now();
      if (copy.plan && copy.plan.sealed) copy.plan.sealed = null;
      s.projects.push(copy);
      save();
      return copy;
    },
    moveProject: (id, folderId) => { const p = load().projects.find(x => x.id === id); if (p) { p.folder = folderId || null; save(); } },
    removeProject: id => { const s = load(); s.projects = s.projects.filter(x => x.id !== id); if (current.id === id) current.id = null; save(); },
    draft: {
      held: id => !!draftId && draftId === id,
      arm: () => { draftArmed = true; },   /* the person did something: the next save stores the project */
      keep: () => { draftId = null; },
      /* a record of the project's own (questions, panel, labels) may be written: true unless it is the untouched launch
         project and the person has done nothing yet; once they have, the project is stored first */
      may: id => { if (!draftId || id !== draftId) return true; if (!draftArmed) return false; draftId = null; save(); return true; },
      drop: () => { if (draftId && store) store.projects = store.projects.filter(p => p.id !== draftId); draftId = null; },
    },
    addProject: (name, folder, draft) => { name = String(name ?? '').replace(/[\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, ''); const p = { id: uid('p-'), folder: folder || null, name, title: name, example: null, plan: { answers: {}, sealed: null }, sheet: null, result: null, at: Date.now() }; load().projects.push(p); if (draft) { draftId = p.id; draftArmed = false; } save(); return p; },
    removeFolder: id => { const s = load(); const gone = s.folders.find(f => f.id === id); const parent = gone && gone.parent ? gone.parent : null; s.folders = s.folders.filter(f => f.id !== id); for (const f of s.folders) if (f.parent === id) f.parent = parent; for (const p of s.projects) if (p.folder === id) p.folder = parent; save(); },
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
