// Thin wrappers over the linear-model core (TA-E-3, TA-G1): one-way and factorial ANOVA,
// randomised complete block, Latin square, ANCOVA, equivalence by two one-sided tests (TOST),
// and the 2 x 2 crossover with subjects fixed. Each returns a plain object: numbers, arrays
// and keys only, no visible words (the labels are the keys; the screen supplies the words).
// Written from the formulas of Searle (1971), Welch (1947), Schuirmann (1987) and
// Grizzle (1965) for the carry-over test; no code taken from any package.
//
//   const w = createWrappers({ la, dist, mvt });   // dist = loadDist(), mvt = loadMvt() (boost-dist.mjs); mvt for tukey and dunnett
// Random blocks (rcbd and latinSquare with random: true): blocks (rows and columns) as random
// effects in a balanced design, by the error strata of splitplot.mjs (Nelder 1965); there the
// REML mixed model gives the same treatment F, df and P, and the same means and standard errors
// when no variance component is negative. Unbalanced data are refused (reason 'unbalanced'):
// the mixed engine (engine/mixed) is the analysis. With a stated unit (options.unit) and several rows a unit, the unit
// decides before the layout does: refused ('repeated_units'), or with duplicates 'average' the unit means are analysed.
// Rows of data are given as columns: { name: array }. Missing values are refused by the core.
import { createLm } from './lm.mjs';
import { createEmm } from './emm.mjs';
import { createSplitPlot } from './splitplot.mjs';

const bad = message => { throw new TypeError('wrappers: ' + message); };
const sum = a => a.reduce((s, v) => s + v, 0);
const mean = a => sum(a) / a.length;
const variance = a => { const m = mean(a); return sum(a.map(v => (v - m) * (v - m))) / (a.length - 1); };
const finiteArray = (a, name) => {
  if (!Array.isArray(a) && !ArrayBuffer.isView(a)) bad(name + ' must be a list of numbers');
  for (let i = 0; i < a.length; i++) if (typeof a[i] !== 'number' || !Number.isFinite(a[i])) bad(name + ' must be finite numbers (item ' + (i + 1) + ')');
};
const checkLevel = level => { if (!(level > 0 && level < 1)) bad('a confidence level must be between 0 and 1'); return level; };

// The level of the interval shown beside a TOST (catalogue row 4.1): two-sided 95% for
// clinical equivalence (the default), 90% for bioequivalence and non-clinical uses.
export const TOST_LEVELS = { clinical: 0.95, bioequivalence: 0.90, other: 0.90 };

export function createWrappers({ la, dist, mvt } = {}) {
  const lm = createLm({ la, dist }), emm = createEmm({ la, dist, mvt }), sp = createSplitPlot({ la, dist });
  const qT = (p, df) => (dist && dist.tInv && df > 0 ? dist.tInv(p, df) : NaN);
  const pT2 = (t, df) => (dist && df > 0 && Number.isFinite(t) ? dist.tTwoSided(t, df) : NaN);
  const pTUpper = (t, df) => { const q = pT2(t, df); return t >= 0 ? q / 2 : 1 - q / 2; }; // P(T > t)
  const row = r => ({ df: r.df, ss: r.ss, ms: r.ms, F: r.F, p: r.p });
  const table = a => ({
    terms: Object.fromEntries(a.rows.map(r => [r.term, row(r)])),
    residual: { df: a.residual.df, ss: a.residual.ss, ms: a.residual.ms },
  });
  const need = (data, names) => { for (const n of names) if (!data || !data[n]) bad('the column "' + n + '" is missing'); };

  /** One-way ANOVA. `groups`: { response, group } columns of `data`, or a list of arrays (one per group). */
  function oneWay(input, options = {}) {
    let y, g, labels;
    if (Array.isArray(input)) {
      if (input.length < 2) bad('a one-way ANOVA needs at least two groups');
      input.forEach((a, i) => finiteArray(a, 'group ' + (i + 1)));
      labels = input.map((_, i) => 'g' + String(i + 1).padStart(3, '0'));
      y = [].concat(...input); g = [].concat(...input.map((a, i) => a.map(() => labels[i])));
    } else {
      const { response = 'y', group = 'g' } = options;
      need(input, [response, group]);
      y = input[response]; g = input[group];
    }
    const fit = lm.fit({ response: 'y', terms: ['g'], factors: { g: true } }, { y, g }); // group codes given as numbers are still groups
    const a = lm.anova(fit, { type: 1 }), r = a.rows[0];
    const lev = fit.factors.g, groups = lev.map(l => { const v = y.filter((_, i) => String(g[i]) === String(l)); return { level: l, n: v.length, mean: mean(v), sd: v.length > 1 ? Math.sqrt(variance(v)) : NaN }; });
    const total = r.ss + a.residual.ss;
    return { ...table(a), groups, between: row(r), within: { df: a.residual.df, ss: a.residual.ss, ms: a.residual.ms }, F: r.F, p: r.p, etaSquared: total > 0 ? r.ss / total : NaN, n: y.length };
  }

  /** Factorial ANOVA: every interaction of `factors` up to `order` (default all), Type 2 by default. */
  function factorial(data, options = {}) {
    const { response = 'y', factors, type = 2, terms, order, contrasts, weights } = options;
    if (!Array.isArray(factors) || factors.length < 1) bad('factors must name at least one column');
    need(data, [response, ...factors]);
    let list = terms;
    if (!list) { // main effects first, then interactions by order, as R's formula does
      const subsets = [];
      for (let m = 1; m < (1 << factors.length); m++) subsets.push(factors.filter((_, i) => m & (1 << i)));
      list = subsets.filter(s => s.length <= (order ?? factors.length)).sort((a, b) => a.length - b.length).map(s => s.join(':'));
    }
    const declared = {};
    for (const f of factors) declared[f] = true; // a numeric code is still a group
    const fit = lm.fit({ response, terms: list, factors: declared, contrasts, weights }, data);
    const a = lm.anova(fit, { type });
    return { type, ...table(a), r2: fit.r2, n: fit.n, aliasedTerms: fit.aliasedTerms, rows: a.rows.map(r => ({ term: r.term, ...row(r) })) };
  }

  /** Randomised complete block, block fixed. data: { block, trt, y } (names in options). */
  function rcbd(data, options = {}) {
    const { block = 'block', trt = 'trt', response = 'y', random = false } = options;
    need(data, [block, trt, response]);
    const layout = d => { const cells = new Map();
      d[block].forEach((b, i) => { const k = b + '\u0001' + d[trt][i]; cells.set(k, (cells.get(k) || 0) + 1); });
      const reps = [...cells.values()]; return { full: cells.size === new Set(d[block]).size * new Set(d[trt]).size, reps, even: reps.every(c => c === reps[0]) }; };
    // Blocks random, a unit stated, and rows that are not a balanced layout (unequal numbers of rows a unit): the stated unit
    // settles it as with the blocks fixed (refused by default, the unit means with "average"), before the layout is judged.
    const given = data, byUnit = random && options.unit != null && !(layout(data).full && layout(data).even);
    const stated = statedUnit(data, options, { block, treatment: trt }, response, !random || byUnit);
    if (stated) data = stated.data;
    const { full, reps, even } = layout(data);
    if (random) {
      // blocks random: each treatment the same number of times (one or more) in every block
      if (!full || !even) unbalanced('with random blocks, each treatment must occur equally often in every block' + rowsNotUnits(given, options));
      return { random: true, ...unitMeansSaid(mixedBlocks({ y: data[response], b: data[block], t: data[trt], ...unitColumns(data, options) }, ['b'], { b: 'block' }, options, { b: block, t: trt, y: response }), stated, data !== given) };
    }
    if (!full || reps.some(c => c !== 1)) bad('a randomised complete block has each treatment once in each block' + rowsNotUnits(given, options));
    const fit = lm.fit({ response: 'y', terms: ['b', 't'], factors: { b: true, t: true } }, { y: data[response], b: data[block], t: data[trt] });
    const a = lm.anova(fit, { type: 1 }), B = a.row('b'), T = a.row('t');
    return { trt: row(T), block: row(B), mse: a.residual.ms, dfResidual: a.residual.df, n: fit.n, ...(stated ? stated.result : {}) };
  }

  /** Latin square, rows and columns fixed. data: { row, col, trt, y } (names in options). */
  function latinSquare(data, options = {}) {
    const { row: rn = 'row', col: cn = 'col', trt = 'trt', response = 'y', random = false } = options;
    need(data, [rn, cn, trt, response]);
    // Rows and columns random, a unit stated, and more rows than cells: the stated unit settles it as with them fixed
    // (refused by default, the unit means with "average"), before the square is judged.
    const given = data, byUnit = random && options.unit != null && data[response].length !== new Set(data[trt]).size ** 2;
    const stated = statedUnit(data, options, { row: rn, column: cn, treatment: trt }, response, !random || byUnit);
    if (stated) data = stated.data;
    const k = new Set(data[trt]).size, n = data[response].length;
    if (n !== k * k || new Set(data[rn]).size !== k || new Set(data[cn]).size !== k) bad('a Latin square has as many rows, columns and treatments as it has treatments, and one value in each cell' + rowsNotUnits(given, options));
    const seen = (a, b) => { const s = new Set(); data[a].forEach((v, i) => s.add(v + '\u0001' + data[b][i])); return s.size === n; };
    if (!seen(rn, cn) || !seen(rn, trt) || !seen(cn, trt)) bad('each treatment must occur once in each row and once in each column');
    if (random) return { random: true, ...unitMeansSaid(mixedBlocks({ y: data[response], r: data[rn], c: data[cn], t: data[trt], ...unitColumns(data, options) }, ['r', 'c'], { r: 'row', c: 'col' }, options, { r: rn, c: cn, t: trt, y: response }), stated, data !== given) };
    const fit = lm.fit({ response: 'y', terms: ['r', 'c', 't'], factors: { r: true, c: true, t: true } }, { y: data[response], r: data[rn], c: data[cn], t: data[trt] });
    const a = lm.anova(fit, { type: 1 });
    return { trt: row(a.row('t')), row: row(a.row('r')), col: row(a.row('c')), mse: a.residual.ms, dfResidual: a.residual.df, n, ...(stated ? stated.result : {}) };
  }

  /**
   * ANCOVA: one factor and one covariate. Group and covariate effects each after the other
   * (Type III, sum-to-zero coding); homogeneity of slopes is the group x covariate term after
   * both; adjusted means at the overall covariate mean (or options.at).
   */
  function ancova(data, options = {}) {
    const { group = 'g', covariate = 'x', response = 'y', level = 0.95, at } = options;
    need(data, [group, covariate, response]);
    const m = { response, terms: [group, covariate], factors: { [group]: true } };
    const fit = lm.fit(m, data), full = lm.fit({ ...m, terms: [group, covariate, group + ':' + covariate] }, data);
    const a = lm.anova(fit, { type: 3 }), s = lm.anova(full, { type: 1 }).row(group + ':' + covariate);
    const means = emm.emmeans(fit, [group], { at: at === undefined ? undefined : { [covariate]: at }, level });
    return {
      group: row(a.row(group)), covariate: row(a.row(covariate)), residual: { df: a.residual.df, ss: a.residual.ss, ms: a.residual.ms },
      slope: fit.coef(covariate).estimate, slopeSe: fit.coef(covariate).se,
      slopes: { df: s.df, F: s.F, p: s.p }, // equal slopes in every group
      adjustedMeans: means.rows.map(r => ({ level: r.levels[group], estimate: r.estimate, se: r.se, df: r.df, lower: r.lower, upper: r.upper })),
      covariateMean: means.covariates[covariate], r2: fit.r2, n: fit.n,
    };
  }

  /**
   * Equivalence by two one-sided tests (Schuirmann 1987) on the difference x - y of two means.
   * options: margin [lower, upper] (required; on the scale of the data), welch (default true),
   * alpha (0.05), purpose 'clinical' (default; the interval shown is 95%) | 'bioequivalence' | 'other' (90%),
   * level (overrides purpose). The test is `equivalent` when both one-sided P are below alpha,
   * which is when the 1 - 2 alpha interval (90% at alpha 0.05) lies inside the margin.
   */
  function tost(x, y, options = {}) {
    finiteArray(x, 'x'); finiteArray(y, 'y');
    if (x.length < 2 || y.length < 2) bad('each group needs at least two values');
    const { margin, welch = true, alpha = 0.05, purpose = 'clinical' } = options;
    if (!Array.isArray(margin) || margin.length !== 2 || !(margin[0] < margin[1]) || !margin.every(Number.isFinite)) bad('margin must be [lower, upper] with lower below upper');
    if (!(alpha > 0 && alpha < 0.5)) bad('alpha must be between 0 and 0.5');
    if (!(purpose in TOST_LEVELS)) bad('purpose must be clinical, bioequivalence or other');
    const level = checkLevel(options.level ?? TOST_LEVELS[purpose]);
    const n1 = x.length, n2 = y.length, v1 = variance(x), v2 = variance(y), diff = mean(x) - mean(y);
    let se, df;
    if (welch) { const a = v1 / n1, b = v2 / n2; se = Math.sqrt(a + b); df = (a + b) * (a + b) / (a * a / (n1 - 1) + b * b / (n2 - 1)); }
    else { df = n1 + n2 - 2; se = Math.sqrt(((n1 - 1) * v1 + (n2 - 1) * v2) / df * (1 / n1 + 1 / n2)); }
    if (!(se > 0)) bad('both groups have no spread, so the test cannot be done');
    const tLower = (diff - margin[0]) / se, tUpper = (diff - margin[1]) / se;
    const pLower = pTUpper(tLower, df), pUpper = pTUpper(-tUpper, df); // H0: diff <= lower; H0: diff >= upper
    const pTost = Math.max(pLower, pUpper);
    const ci = lv => { const q = qT(1 - (1 - lv) / 2, df); return [diff - q * se, diff + q * se]; };
    const c = ci(level), c90 = ci(0.90), c95 = ci(0.95), cA = ci(1 - 2 * alpha);
    return {
      diff, se, df, welch, margin: margin.slice(), n: [n1, n2], means: [mean(x), mean(y)],
      tLower, tUpper, pLower, pUpper, pTost, alpha, equivalent: pTost < alpha,
      ci: { level, lower: c[0], upper: c[1] }, ci90: { lower: c90[0], upper: c90[1] }, ci95: { lower: c95[0], upper: c95[1] },
      ciAlpha: { level: 1 - 2 * alpha, lower: cA[0], upper: cA[1], inside: cA[0] > margin[0] && cA[1] < margin[1] },
    };
  }

  /**
   * 2 x 2 crossover (two sequences, two periods), subjects, period and treatment fixed, on the
   * log scale by default: ratio test / reference with its interval (90% by default, the
   * bioequivalence form), the period effect, the within-subject CV = sqrt(exp(MSE) - 1), and
   * the carry-over test (Grizzle 1965): Student t on each subject's sum of the two periods,
   * the first sequence in the data against the second. data: { subject, sequence, period,
   * treatment, y }; options: test, reference (labels; default the second and first level in
   * order), log (default true), level (0.90).
   */
  function crossover2x2(data, options = {}) {
    need(data, ['subject', 'sequence', 'period', 'treatment', 'y']);
    const { log = true } = options, level = checkLevel(options.level ?? 0.90);
    finiteArray(data.y, 'y');
    if (log && data.y.some(v => !(v > 0))) bad('values must be above 0 for the log scale');
    const n = data.y.length, lev = a => Array.from(new Set(a));
    const trts = lev(data.treatment).map(String).sort();
    if (trts.length !== 2 || lev(data.period).length !== 2 || lev(data.sequence).length !== 2) bad('a 2 x 2 crossover has two treatments, two periods and two sequences');
    // only one of the two given: the other is the treatment left
    const reference = String(options.reference ?? (options.test != null ? trts.find(t => t !== String(options.test)) ?? trts[0] : trts[0])), test = String(options.test ?? trts.find(t => t !== reference));
    if (!trts.includes(reference) || !trts.includes(test) || reference === test) bad('test and reference must be the two treatments');
    const periods = lev(data.period).sort((a, b) => (typeof a === 'number' && typeof b === 'number' ? a - b : String(a) < String(b) ? -1 : 1)).map(String);
    const y = log ? data.y.map(Math.log) : Array.from(data.y);
    const subj = data.subject.map(String);
    // each subject: one value in each period, and in one sequence
    const per = new Map(), seq = new Map();
    subj.forEach((s, i) => {
      const k = s + '\u0001' + data.period[i]; if (per.has(k)) bad('a subject has two values in one period (subject ' + s + ')'); per.set(k, true);
      if (seq.has(s) && seq.get(s) !== String(data.sequence[i])) bad('a subject is in two sequences (subject ' + s + ')'); seq.set(s, String(data.sequence[i]));
    });
    const perSubject = new Map();
    subj.forEach(s => perSubject.set(s, (perSubject.get(s) || 0) + 1));
    for (const [s, k] of perSubject) if (k !== 2) bad('each subject needs one value in each of the two periods (subject ' + s + ')');
    const d = { y, subject: subj, period: data.period.map(String), treatment: data.treatment.map(String) };
    // levels in order: reference first so that its coefficient is the baseline
    const fit2 = lm.fit({ response: 'y', terms: ['subject', 'period', 'treatment'], factors: { subject: true, period: periods, treatment: [reference, test] } }, d);
    const tc = fit2.coef('treatment' + test), pc = fit2.coef('period' + periods[1]);
    if (!tc || !pc) bad('the treatment or period effect cannot be estimated (the design is not a 2 x 2 crossover)');
    const df = fit2.dfResidual, q = qT(1 - (1 - level) / 2, df), mse = fit2.rss / df;
    // carry-over: subject totals, the two sequences compared by the pooled two-sample t
    const totals = new Map();
    subj.forEach((s, i) => totals.set(s, (totals.get(s) || 0) + y[i]));
    const seqs = lev(data.sequence).map(String), groups = seqs.map(sq => [...totals].filter(([s]) => seq.get(s) === sq).map(([, v]) => v));
    // Never a silent NaN. A sequence with one subject shows no spread of its own: the pooled variance then comes
    // from the other sequence alone (as R's t.test(var.equal = TRUE), and as the treatment test of this result
    // pools), and the result carries caution 'sequence_with_one_subject'. One subject in each sequence leaves no
    // variance at all (refused, that reason); subject totals all equal within the sequences leave 0 / 0 ('no_spread').
    const sizes = groups.map(g => g.length), refused = reason => ({ t: NaN, df: NaN, p: NaN, ok: false, status: 'not_computable', reason, sequenceSizes: sizes });
    let carry = refused('sequence_with_one_subject');
    if (groups.every(g => g.length >= 1) && groups.some(g => g.length >= 2)) {
      const [a, b] = groups, dfc = a.length + b.length - 2, ssq = g => (g.length > 1 ? (g.length - 1) * variance(g) : 0), sp = (ssq(a) + ssq(b)) / dfc;
      const t = (mean(a) - mean(b)) / Math.sqrt(sp * (1 / a.length + 1 / b.length));
      carry = Number.isFinite(t) ? { t, df: dfc, p: pT2(t, dfc), ok: true, ...(sizes.some(v => v === 1) ? { caution: 'sequence_with_one_subject', sequenceSizes: sizes } : {}) } : refused('no_spread');
    }
    return {
      scale: log ? 'log' : 'raw', test, reference, n, subjects: totals.size, sequenceSizes: groups.map(g => g.length),
      diff: tc.estimate, se: tc.se, df, t: tc.t, pTreatment: tc.p,
      ratio: log ? Math.exp(tc.estimate) : NaN, ci: { level, lower: tc.estimate - q * tc.se, upper: tc.estimate + q * tc.se },
      ratioCi: log ? { level, lower: Math.exp(tc.estimate - q * tc.se), upper: Math.exp(tc.estimate + q * tc.se) } : null,
      period: { estimate: pc.estimate, se: pc.se, p: pc.p }, mse, cvWithin: log ? Math.sqrt(Math.exp(mse) - 1) : NaN,
      carryover: carry,
    };
  }

  function unbalanced(message) { const e = new TypeError('wrappers: ' + message + '; fit a mixed model instead (engine/mixed)'); e.reason = 'unbalanced'; throw e; }

  // Treatment test, variance components, means and pairwise differences with the blocking
  // factors random (error strata). names maps the internal block columns to result keys.
  // options.unit: the column (or columns) of the data that name each experimental unit (splitplot.mjs, model.unit)
  function unitColumns(data, options) {
    if (options.unit == null) return {};
    const cols = [].concat(options.unit).map(String);
    need(data, cols);
    return Object.fromEntries(cols.map((c, i) => ['unit' + i, data[c]]));
  }
  // The stated unit in a block design (fix round 5), checked here in the caller's own column names. One unit gets one
  // treatment and lies in one block (row, column): a unit with rows in two of them is refused ('unit_contradicts_error').
  // With the blocks fixed (apply true) the analysis needs one value per cell, so rows that share a unit are refused
  // ('repeated_units', the default) or, with duplicates 'average', replaced by the mean of each unit before the analysis.
  // duplicates 'units' says each row is its own unit: the stated unit is then only checked to exist.
  function statedUnit(data, options, design, response, apply) {
    if (options.unit == null) return null;
    const cols = [].concat(options.unit).map(String), rule = options.duplicates ?? 'refuse', n = data[response].length;
    if (!['warn', 'refuse', 'average', 'units'].includes(rule)) bad('duplicates must be "warn", "refuse", "average" or "units"');
    if (!cols.length) bad('unit: give the column (or columns) that name each experimental unit');
    need(data, cols);
    for (const c of cols) {
      if (typeof data[c] === 'string' || data[c].length !== n) bad('the unit column "' + c + '" has the wrong length');
      for (let i = 0; i < n; i++) { const v = data[c][i]; if (v == null || v === '' || (typeof v === 'number' && Number.isNaN(v))) bad('the unit column "' + c + '" has a missing value (row ' + (i + 1) + ')'); }
    }
    const result = { nRows: n, duplicates: rule, unit: { by: cols, stated: true }, warnings: [] };
    if (rule === 'units') return { data, result };
    const named = cols.map(c => '"' + c + '"').join(', '), show = rows => rows.slice(0, 10).join(', ') + (rows.length > 10 ? ', ...' : '');
    const groups = new Map();
    for (let i = 0; i < n; i++) { const k = cols.map(c => String(data[c][i])).join('\u0001'); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(i); }
    const units = [...groups.values()];
    for (const [what, col] of Object.entries(design)) {
      const split = units.filter(g => g.some(i => String(data[col][i]) !== String(data[col][g[0]])));
      if (!split.length) continue;
      const rows = split.flat().map(i => i + 1).sort((a, b) => a - b);
      const e = new TypeError('wrappers: the unit (' + named + ') does not fit the design: ' + split.length + ' unit(s) have rows with more than one ' + what + ' ("' + col + '") (rows ' + show(rows)
        + '). One experimental unit gets one treatment and lies in one ' + Object.keys(design).filter(k => k !== 'treatment').join(' and one ') + '. Give every column needed to name one unit');
      e.reason = 'unit_contradicts_error'; e.rows = rows; e.units = split.length;
      throw e;
    }
    const repeated = units.filter(g => g.length > 1);
    if (!apply || !repeated.length) return { data, result };
    const rows = repeated.flat().map(i => i + 1).sort((a, b) => a - b);
    if (rule === 'refuse') {
      const e = new TypeError('wrappers: ' + repeated.length + ' unit(s) (' + named + ') have more than one row (rows ' + show(rows) + '): rows of one unit are not independent values for the test of "' + design.treatment
        + '". Give one value per unit, or set duplicates to "average" (the mean of each unit) or "units" (each row is its own experimental unit)');
      e.reason = 'repeated_units'; e.rows = rows; e.units = repeated.length;
      throw e;
    }
    if (rule === 'warn') {
      result.warnings.push({ code: 'repeated_rows_counted_as_units', units: repeated.length, rows, terms: [design.treatment],
        message: repeated.length + ' unit(s) (' + named + ') have more than one row (rows ' + show(rows) + '); every row is counted as its own experimental unit, so the df are too large. Average the rows of each unit (duplicates "average")' });
      return { data, result };
    }
    const reduced = {};
    for (const [k, c] of Object.entries(data)) reduced[k] = c != null && typeof c !== 'string' && c.length === n ? units.map(g => c[g[0]]) : c;
    finiteArray(Array.from(data[response] ?? []), 'the response'); // a missing value is refused, never read as 0
    reduced[response] = units.map(g => g.reduce((a, i) => a + data[response][i], 0) / g.length);
    result.warnings.push({ code: 'averaged_repeated_units', units: repeated.length, rows, equalSizes: units.every(g => g.length === units[0].length),
      message: repeated.length + ' unit(s) had several rows; each was averaged to one value per unit (n is the number of units, ' + units.length + ', not the ' + n + ' rows)' });
    return { data: reduced, result };
  }
  // Added to a layout refusal when a unit is stated and some of its units have several rows that were left as rows
  // (duplicates "warn" or "units"; a missing value in the unit column): the rows are then the units, and they are not the design.
  function rowsNotUnits(data, options) {
    if (options.unit == null) return '';
    const cols = [].concat(options.unit).map(String), n = data[cols[0]].length, keys = new Set();
    for (let i = 0; i < n; i++) keys.add(cols.map(c => String(data[c][i])).join('\u0001'));
    return keys.size < n ? '. The ' + n + ' rows come from ' + keys.size + ' units (' + cols.map(c => '"' + c + '"').join(', ') + ') and each row is counted as its own unit here: for the mean of each unit set duplicates "average"' : '';
  }
  // The random-block result on unit means made by statedUnit: the rows given and the averaging are said, as on the fixed path.
  const unitMeansSaid = (r, stated, averaged) => (averaged ? { ...r, nRows: stated.result.nRows, duplicates: stated.result.duplicates, warnings: [...stated.result.warnings, ...r.warnings] } : r);
  function mixedBlocks(d, errors, names, options, shown = {}) {
    const level = checkLevel(options.level ?? 0.95);
    const unitNames = options.unit == null ? null : [].concat(options.unit).map(String);
    // messages of splitplot.mjs name this wrapper's internal columns (t, b, r, c, unit0): say the caller's column names
    const nameOf = v => (/^unit\d+$/.test(v) && unitNames ? unitNames[+v.slice(4)] : shown[v]) ?? v, termOf = t => String(t).split(':').map(nameOf).join(':');
    const plain = text => String(text).replace(/"(unit\d+)"/g, (_, v) => '"' + nameOf(v) + '"')
      .replace(/(the test of )([A-Za-z0-9_:]+(?:, [A-Za-z0-9_:]+)*)/g, (_, a, list) => a + list.split(', ').map(termOf).join(', '));
    let m;
    try { m = sp.means({ response: 'y', terms: ['t'], factors: { t: true }, error: errors, duplicates: options.duplicates, ...(unitNames ? { unit: unitNames.map((_, i) => 'unit' + i) } : {}) }, d, ['t'], { level }); }
    catch (e) {
      if (e.reason === 'unbalanced') unbalanced('the blocks are not balanced');
      if (e.reason === 'repeated_units' || e.reason === 'unit_contradicts_error') e.message = plain(e.message).replace(/^splitplot: /, 'wrappers: ').replace(', name the unit in the error term,', ', name the unit (unit: the column or columns that name each experimental unit),');
      throw e;
    }
    m.warnings = m.warnings.map(x => ({ ...x, message: plain(x.message), ...(x.terms ? { terms: x.terms.map(termOf) } : {}) }));
    const within = m.strata[m.strata.length - 1], T = within.rows.find(r => r.term === 't');
    if (!T || within.name !== 'Within' || m.strata.some(s => s !== within && s.rows.length)) unbalanced('the treatments are not orthogonal to the blocks');
    const pairs = sp.contrast(m, 'pairwise', { level });
    const variance = {};
    m.components.forEach(c => { variance[c.term === 'Residual' ? 'residual' : names[c.term]] = c.variance; });
    return {
      trt: { df: T.df, ss: T.ss, ms: T.ms, F: T.F, ddf: within.residual.df, p: T.p }, mse: within.residual.ms, dfResidual: within.residual.df,
      variance, negativeComponent: m.negativeComponent, level,
      means: m.rows.map(r => ({ level: r.levels.t, estimate: r.estimate, se: r.se, df: r.df, lower: r.lower, upper: r.upper })),
      pairs: pairs.rows.map(r => ({ contrast: r.contrast, estimate: r.estimate, se: r.se, df: r.df, t: r.t, p: r.p, lower: r.lower, upper: r.upper })),
      n: m.n, nRows: m.nRows, duplicates: m.duplicates, unit: unitNames ? { ...m.unit, by: unitNames } : m.unit, warnings: m.warnings, // several rows per block x treatment: splitplot.mjs, model.duplicates
    };
  }

  // The data for tukey and dunnett: one-way (a list of arrays, or columns { response, group })
  // or the cells of a full factorial (options.factors) with the means of options.specs, compared
  // within each level of options.by.
  function groupMeans(input, options) {
    let fit, specs, by = [];
    if (Array.isArray(input)) {
      if (input.length < 2) bad('a comparison needs at least two groups');
      input.forEach((a, i) => finiteArray(a, 'group ' + (i + 1)));
      const labels = input.map((_, i) => 'g' + String(i + 1).padStart(3, '0'));
      fit = lm.fit({ response: 'y', terms: ['g'] }, { y: [].concat(...input), g: [].concat(...input.map((a, i) => a.map(() => labels[i]))) });
      specs = ['g'];
    } else if (options.factors) {
      const { response = 'y', factors } = options;
      need(input, [response, ...factors]);
      const terms = [];
      for (let mask = 1; mask < 1 << factors.length; mask++) terms.push(factors.filter((_, i) => mask & (1 << i)));
      terms.sort((a, b) => a.length - b.length);
      fit = lm.fit({ response, terms: terms.map(t => t.join(':')), factors: Object.fromEntries(factors.map(f => [f, true])) }, input);
      specs = [].concat(options.specs ?? factors[0]);
      by = options.by ? [].concat(options.by) : [];
      for (const f of specs.concat(by)) if (!factors.includes(f)) bad('"' + f + '" is not one of the factors');
    } else {
      const { response = 'y', group = 'g' } = options;
      need(input, [response, group]);
      fit = lm.fit({ response: 'y', terms: ['g'], factors: { g: true } }, { y: input[response], g: input[group] });
      specs = ['g'];
    }
    return { fit, specs, by };
  }
  const shapeAdjusted = r => ({ contrast: r.contrast, by: r.by, estimate: r.estimate, se: r.se, df: r.df, t: r.t, p: r.pAdjusted, pUnadjusted: r.p,
    lower: r.lowerAdjusted, upper: r.upperAdjusted, critical: r.critical, pError: r.pAdjustedError, method: r.adjustMethod });
  const needMvt = () => { if (!mvt) bad('Tukey and Dunnett need the multivariate t module: createWrappers({ la, dist, mvt: await loadMvt() })'); };

  /**
   * Tukey (Tukey-Kramer with unequal n) all pairwise differences, family-wise level `level`
   * (0.95), by emm.contrast. Each row: later level minus earlier, as R TukeyHSD; p and the
   * simultaneous interval from the studentised range.
   */
  function tukey(input, options = {}) {
    needMvt();
    const level = checkLevel(options.level ?? 0.95), { fit, specs, by } = groupMeans(input, options);
    const means = emm.emmeans(fit, specs.concat(by), { level });
    const c = emm.contrast(means, 'pairwise', { by, adjust: 'tukey', level });
    const rows = c.rows.map(r => { const s = shapeAdjusted(r), [a, b] = r.contrast.split(' - ');
      return { ...s, contrast: b + ' - ' + a, estimate: -s.estimate, t: -s.t, lower: -s.upper, upper: -s.lower }; });
    return { method: 'tukey', level, by, mse: fit.rss / fit.dfResidual, dfResidual: fit.dfResidual,
      means: means.rows.map(r => ({ levels: r.levels, estimate: r.estimate, se: r.se })), comparisons: rows };
  }

  /**
   * Dunnett: each level against a control (options.control, a level label; default the first),
   * single-step, family-wise level `level`; alternative 'two-sided' (default), 'greater', 'less'.
   */
  function dunnett(input, options = {}) {
    needMvt();
    const level = checkLevel(options.level ?? 0.95), { fit, specs, by } = groupMeans(input, options);
    const means = emm.emmeans(fit, specs.concat(by), { level });
    const c = emm.contrast(means, 'trt.vs.ctrl', { by, adjust: 'dunnett', level, alternative: options.alternative ?? 'two-sided',
      ...(options.control !== undefined ? { ref: options.control } : {}), mvt: options.mvt });
    return { method: 'dunnett', level, by, alternative: options.alternative ?? 'two-sided', mse: fit.rss / fit.dfResidual, dfResidual: fit.dfResidual,
      means: means.rows.map(r => ({ levels: r.levels, estimate: r.estimate, se: r.se })), comparisons: c.rows.map(shapeAdjusted) };
  }

  return { oneWay, factorial, rcbd, latinSquare, ancova, tost, crossover2x2, tukey, dunnett };
}
