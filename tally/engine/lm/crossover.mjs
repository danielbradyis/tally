// General crossover (any number of treatments, periods and sequences), missing periods allowed
// (TA-G1, the unbalanced crossover). Subjects fixed, period and treatment fixed, first-order
// carry-over optional. Plain result object, labels are keys.
// Model (Jones and Kenward 2014, Design and Analysis of Cross-Over Trials, 3rd ed., chapter 5,
// read for the model only): y = subject + period + treatment [+ carry-over], on the log scale
// by default. Carry-over: one 0/1 column per treatment other than the reference, set when the
// subject had that treatment in the period before (the first period and a reference before
// count 0), so each carry estimate is the carry-over of that treatment minus the reference's.
// Sequence is nested in subject (absorbed by the subject effects) and is used only to know
// which treatment came before a missing period. A subject with one value adds nothing to the
// within-subject comparison but stays in the fit (its own subject effect), as in R lm.
//
//   const cx = createCrossover({ la, dist, mvt });
//   cx.fit({ subject, period, treatment, y, sequence? }, { reference, carryover, log, level, adjust,
//     periods, missingPeriod })   missingPeriod: 'not-measured' | 'not-given' | { subject: rule }
// Defaults log = true and level = 0.90 are the bioequivalence form; callers state both.
import { createLm } from './lm.mjs';
import { createEmm } from './emm.mjs';

const bad = message => { throw new TypeError('crossover: ' + message); };
const sortLevels = a => Array.from(new Set(a)).sort((u, v) => (typeof u === 'number' && typeof v === 'number' ? u - v : String(u) < String(v) ? -1 : String(u) > String(v) ? 1 : 0));

export function createCrossover({ la, dist, mvt } = {}) {
  const lm = createLm({ la, dist }), emm = createEmm({ la, dist, mvt });

  function fit(data, options = {}) {
    for (const n of ['subject', 'period', 'treatment', 'y']) if (!data || !data[n]) bad('the column "' + n + '" is missing');
    const n = data.y.length;
    for (const n2 of ['subject', 'period', 'treatment']) if (data[n2].length !== n) bad('the columns differ in length');
    if (data.sequence && data.sequence.length !== n) bad('the columns differ in length');
    const { log = true, carryover = false, adjust = 'none', missingPeriod = 'not-measured' } = options, level = options.level ?? 0.90;
    if (!(level > 0 && level < 1)) bad('a confidence level must be between 0 and 1');
    // a missing value: 'not-measured' (the treatment was given, only the value was lost: carry-over
    // from the sequence) or 'not-given' (the subject had no treatment that period: no carry-over)
    // or per subject: { subjectLabel: rule } (subjects not named: 'not-measured')
    const RULES = ['not-measured', 'not-given'];
    const perSubject = missingPeriod !== null && typeof missingPeriod === 'object' && !Array.isArray(missingPeriod);
    if (perSubject) { for (const [k, v] of Object.entries(missingPeriod)) if (!RULES.includes(v)) bad('missingPeriod for subject ' + k + ' must be "not-measured" or "not-given"'); }
    else if (!RULES.includes(missingPeriod)) bad('missingPeriod must be "not-measured", "not-given" or an object of them by subject');
    for (let i = 0; i < n; i++) if (typeof data.y[i] !== 'number' || !Number.isFinite(data.y[i])) bad('y must be finite numbers (item ' + (i + 1) + ')');
    if (log && data.y.some(v => !(v > 0))) bad('values must be above 0 for the log scale');
    // Period order: options.periods, else numbers (or labels that are all numbers) in numeric
    // order; other labels have no order, so carry-over needs options.periods.
    const plabels = Array.from(new Set(Array.from(data.period, String)));
    const numericLabels = plabels.every(l => /^\s*-?\d+(\.\d+)?\s*$/.test(l));
    let periods;
    if (options.periods) {
      periods = Array.from(options.periods, String);
      if (new Set(periods).size !== periods.length || plabels.some(l => !periods.includes(l))) bad('options.periods must list every period once');
      periods = periods.filter(l => plabels.includes(l));
    } else if (numericLabels && new Set(plabels.map(Number)).size !== plabels.length) bad('two period labels give the same number (as "1" and "01")');
    else if (numericLabels) periods = plabels.slice().sort((u, v) => Number(u) - Number(v));
    else if (carryover) bad('the order of the periods is not known (give options.periods)');
    else periods = sortLevels(plabels);
    const trts = sortLevels(data.treatment).map(String);
    if (periods.length < 2 || trts.length < 2) bad('a crossover needs at least two periods and two treatments');
    const reference = String(options.reference ?? trts[0]);
    if (!trts.includes(reference)) bad('the reference must be one of the treatments');
    const subj = Array.from(data.subject, String), per = Array.from(data.period, String), trt = Array.from(data.treatment, String);
    const seqOf = data.sequence ? Array.from(data.sequence, String) : null;
    if (perSubject) { const known = new Set(subj); for (const k of Object.keys(missingPeriod)) if (!known.has(k)) bad('missingPeriod names subject ' + k + ', which is not in the data'); }
    const ruleOf = sId => (perSubject ? (Object.prototype.hasOwnProperty.call(missingPeriod, sId) ? missingPeriod[sId] : 'not-measured') : missingPeriod);
    // each subject: at most one value per period, one sequence
    const cell = new Map(), seq = new Map(), counts = new Map();
    for (let i = 0; i < n; i++) {
      const k = subj[i] + '\u0001' + per[i];
      if (cell.has(k)) bad('a subject has two values in one period (subject ' + subj[i] + ')');
      cell.set(k, trt[i]);
      counts.set(subj[i], (counts.get(subj[i]) || 0) + 1);
      if (seqOf) { if (seq.has(subj[i]) && seq.get(subj[i]) !== seqOf[i]) bad('a subject is in two sequences (subject ' + subj[i] + ')'); seq.set(subj[i], seqOf[i]); }
    }
    // the treatment each sequence gets in each period (from any subject of it), for missing periods
    const plan = new Map();
    if (seqOf) for (let i = 0; i < n; i++) {
      const k = seqOf[i] + '\u0001' + per[i];
      if (plan.has(k) && plan.get(k) !== trt[i]) bad('sequence ' + seqOf[i] + ' has two treatments in period ' + per[i]);
      plan.set(k, trt[i]);
    }
    const others = trts.filter(t => t !== reference);
    const carryNames = others.map(t => 'carry\u0001' + t);
    const d = { y: log ? data.y.map(Math.log) : Array.from(data.y), subject: subj, period: per, treatment: trt };
    if (carryover) {
      const before = new Array(n);
      for (let i = 0; i < n; i++) {
        const p = periods.indexOf(per[i]);
        if (p === 0) { before[i] = null; continue; }
        const k = subj[i] + '\u0001' + periods[p - 1];
        if (cell.has(k)) before[i] = cell.get(k);
        else if (ruleOf(subj[i]) === 'not-given') before[i] = null;
        else if (seqOf && plan.has(seqOf[i] + '\u0001' + periods[p - 1])) before[i] = plan.get(seqOf[i] + '\u0001' + periods[p - 1]);
        else bad('the treatment before period ' + per[i] + ' of subject ' + subj[i] + ' is not known (give the sequence column)');
      }
      others.forEach((t, j) => { d[carryNames[j]] = before.map(b => (b === t ? 1 : 0)); });
    }
    const model = { response: 'y', terms: ['subject', 'period', 'treatment'].concat(carryover ? carryNames : []),
      factors: { subject: true, period: periods, treatment: [reference].concat(others) } };
    const f = lm.fit(model, d);
    const tCols = others.map(t => f.names.indexOf('treatment' + t));
    const isAliased = name => f.aliased.some(a => a.column === name);
    if (tCols.some(j => j < 0 || !Number.isFinite(f.coefficients[j])) || others.some(t => isAliased('treatment' + t))) bad('a treatment effect cannot be estimated from these data');
    if (carryover && carryNames.some(isAliased)) bad('the carry-over cannot be told apart from the treatment and subject effects in this design (as in a 2 x 2 crossover); fit without carry-over');
    const means = emm.emmeans(f, ['treatment'], { level });
    const vsRef = emm.contrast(means, 'trt.vs.ctrl', { ref: reference, adjust, level });
    const pairwiseAdjust = adjust === 'dunnett' ? 'tukey' : adjust; // Dunnett is for comparisons with the reference only
    const pairs = emm.contrast(means, 'pairwise', { adjust: pairwiseAdjust, level });
    if (vsRef.rows.some(r => !r.estimable)) bad('a treatment effect cannot be estimated from these data');
    const back = r => (log ? { ratio: Math.exp(r.estimate), ratioLower: Math.exp(r.lower), ratioUpper: Math.exp(r.upper),
      ratioLowerAdjusted: Math.exp(r.lowerAdjusted), ratioUpperAdjusted: Math.exp(r.upperAdjusted) } : {});
    const shape = r => ({ contrast: r.contrast, estimate: r.estimate, se: r.se, df: r.df, t: r.t, p: r.p, pAdjusted: r.pAdjusted, lower: r.lower, upper: r.upper,
      lowerAdjusted: r.lowerAdjusted, upperAdjusted: r.upperAdjusted, ...back(r) });
    const mse = f.rss / f.dfResidual;
    let carry = null;
    if (carryover) {
      const rows = others.map((t, j) => { const c = f.coef(carryNames[j]); return { treatment: t, estimate: c.estimate, se: c.se, t: c.t, p: c.p }; });
      const small = lm.fit({ ...model, terms: ['subject', 'period', 'treatment'] }, d);
      const c = lm.compare(small, f);
      carry = { rows, test: { F: c.F, df: c.df, p: c.p } };
    }
    const a3 = lm.anova(f, { type: 3, interceptRow: true });
    const subjects = counts.size, single = [...counts.values()].filter(k => k === 1).length;
    return {
      scale: log ? 'log' : 'raw', reference, treatments: [reference].concat(others), periods, n, subjects,
      incompleteSubjects: [...counts.values()].filter(k => k < periods.length).length, singleValueSubjects: single,
      df: f.dfResidual, mse, sigma: f.sigma, cvWithin: log ? Math.sqrt(Math.exp(mse) - 1) : NaN, level, adjust, pairwiseAdjust,
      missingPeriod: carryover ? (perSubject ? { ...missingPeriod } : missingPeriod) : null,
      vsReference: vsRef.rows.map(shape), pairwise: pairs.rows.map(shape),
      anova: { terms: Object.fromEntries(a3.rows.map(r => [r.term.startsWith('carry\u0001') ? 'carry:' + r.term.slice(6) : r.term, { df: r.df, ss: r.ss, ms: r.ms, F: r.F, p: r.p }])),
        residual: a3.residual },
      carryover: carry, fit: f,
    };
  }
  return { fit };
}
