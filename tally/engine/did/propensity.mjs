// Stand-alone propensity scores (catalogue 9.12): the score, inverse-probability weights, covariate balance and overlap.
// Clean-room, from the formulas of: Rosenbaum and Rubin 1983 (Biometrika 70:41-55: the score); Austin 2011
// (Multivariate Behav Res 46:399-424: standardised differences, the 0.1 guide, no significance tests and no c statistic
// as a check); Austin and Stuart 2015 (Stat Med 34:3661-3679: weights for the two estimands, weighted variance);
// Stuart 2010 (Stat Sci 25:1-21: the same unweighted SD below the difference before and after); Cole and Hernan 2008
// (Am J Epidemiol 168:656-664: stabilised and truncated weights); Crump et al. 2009 (Biometrika 96:187-199: trimming by
// the score); Kish 1965 (effective sample size). No code of R cobalt, WeightIt, MatchIt or twang (GPL) was read.
//
// The logistic fit is the one the doubly robust cell of did.mjs uses (glm.fit, binomial logit, separation refused);
// quantile7 is imported from did.mjs. Nothing of did.mjs is copied.
//
// Interface:
//   const ps = createPropensity({ glm });                      // glm: createGlm({ la, dist })
//   ps.fit({ treatment, x, unit? }, opts)                      // treatment: 0/1 (or false/true) per row; x: { name: [number per row] }; unit: see below
// opts: estimand 'ATE' (default: everyone) | 'ATT' (the treated); stabilise (default false);
//   trim: [lower, upper] bounds on the score: rows outside are left out (weight 0; the score is not refitted);
//   truncate: [lower, upper] quantiles (type 7) of the weights: weights beyond them are set to them. With 'ATE' the
//     quantiles are taken over all rows kept, with 'ATT' over the comparison rows kept (treated weights are all 1);
//   smdGuide (default 0.1, Austin 2011).
// Order: fit, trim, weights, stabilise, truncate.
// Weights: 'ATE' 1/e for the treated and 1/(1 - e) for the comparison rows; stabilised by p and 1 - p, p the treated
//   share of the rows kept. 'ATT' 1 for the treated and e/(1 - e) for the comparison rows; stabilised by (1 - p)/p.
//   Stabilising multiplies each group by one number, so weighted means and balance are unchanged by it; it changes
//   the size of the weights and what truncation cuts.
// Balance, per covariate: standardised mean difference = (mean treated - mean comparison) / SD, before weighting on
//   the rows kept, and after with weighted means and the SAME SD (so a change is a change in means only). SD: 'ATE'
//   sqrt((var treated + var comparison) / 2); 'ATT' the treated SD. var: sample variance (n - 1), or p(1 - p) for a
//   0/1 covariate (Austin 2011). Variance ratio treated / comparison for other covariates; weighted variance
//   sum(w) / (sum(w)^2 - sum(w^2)) * sum(w (x - weighted mean)^2) (Austin and Stuart 2015).
// Overlap: five-number summary of the score in each group (type 7), the range both groups share, how many rows of
//   each group lie outside it, effective sample size (sum w)^2 / sum(w^2) of each group, the largest weight.
// Experimental units: one row is one unit. data.unit (optional: a name or number per row) lets this be checked: a
//   unit that appears twice is refused ('repeated-unit': repeated rows shrink every SE and inflate the effective sample
//   size). Names are compared as text without the spaces around them (1 and '1' are one unit, as lm/namedposthoc.mjs).
//   Without data.unit nothing can be checked: the result carries the warning 'units-not-checked' and says so in
//   conventions.units. The unit is passed to the logistic fit as well (glm.mjs, model.units): the result has nUnits (the
//   number of units, null when none was named) and the fit's warnings, 'assumes_each_value_is_a_separate_unit' without a unit.
// Trimming changes who the answer is about (Crump et al. 2009: the rows kept are the overlap subpopulation, not
//   everyone and not the treated): when a row is dropped the result carries the warning 'trimmed-estimand-changed',
//   trimmed { treated, comparison } (rows dropped) and targetPopulation in words; `estimand` stays the weights' formula.
//   Balance (before and after weighting) and overlap are then those of the rows kept. Truncated weights likewise no
//   longer weight to the target population exactly (Cole and Hernan 2008: less variance for some bias): warning
//   'truncated-estimand-changed' and a line in notes.
// Every refusal is { ok: false, reason, message }. Nothing here is a test of balance, and no outcome is read.
import { quantile7 } from './did.mjs';

const refuse = (reason, message, extra = {}) => ({ ok: false, reason, message, ...extra });
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const isName = (u) => (typeof u === 'string' && u.trim() !== '') || typeof u === 'boolean' || isNum(u);
const sum = (a) => { let s = 0; for (const v of a) s += v; return s; };
const five = (a) => { const s = [...a].sort((x, y) => x - y); return { min: s[0], q1: quantile7(s, 0.25), median: quantile7(s, 0.5), q3: quantile7(s, 0.75), max: s[s.length - 1] }; };
const pair = (v, lo, hi, name) => (Array.isArray(v) && v.length === 2 && isNum(v[0]) && isNum(v[1]) && v[0] >= lo && v[1] <= hi && v[0] < v[1] ? null
  : refuse('bad-option', name + ' must be two numbers [lower, upper] with ' + lo + ' <= lower < upper <= ' + hi + '.'));

export function createPropensity({ glm } = {}) {
  if (!glm || typeof glm.fit !== 'function') throw new Error('createPropensity needs the GLM engine (createGlm)');

  function fit(data, opts = {}) {
    const estimand = opts.estimand ?? 'ATE', stabilise = opts.stabilise ?? false, guide = opts.smdGuide ?? 0.1;
    if (estimand !== 'ATE' && estimand !== 'ATT') return refuse('bad-option', 'The estimand must be "ATE" (everyone) or "ATT" (the treated).');
    if (typeof stabilise !== 'boolean') return refuse('bad-option', 'stabilise must be true or false.');
    if (!(isNum(guide) && guide > 0)) return refuse('bad-option', 'smdGuide must be a positive number.');
    if (opts.trim != null) { const b = pair(opts.trim, 0, 1, 'trim'); if (b) return b; }
    if (opts.truncate != null) { const b = pair(opts.truncate, 0, 1, 'truncate'); if (b) return b; }
    if (!data || !Array.isArray(data.treatment) || !data.x || typeof data.x !== 'object' || Array.isArray(data.x)) return refuse('bad-input', 'Data need a treatment column and covariates x = { name: column }.');
    const names = Object.keys(data.x), n = data.treatment.length;
    if (!names.length) return refuse('no-covariates', 'At least one covariate is needed.');
    if (names.includes('__treatment')) return refuse('bad-input', 'A covariate cannot be named "__treatment".');
    if (n === 0) return refuse('bad-input', 'There are no rows.');
    const T = new Array(n);
    for (let i = 0; i < n; i++) {
      const v = data.treatment[i];
      if (v === 1 || v === true) T[i] = 1; else if (v === 0 || v === false) T[i] = 0;
      else return refuse('bad-treatment', 'Row ' + (i + 1) + ': the treatment must be 0 or 1 (missing values are not allowed).');
    }
    for (const nm of names) {
      const c = data.x[nm];
      if (!Array.isArray(c) || c.length !== n) return refuse('bad-input', 'Covariate "' + nm + '" must have one value per row (' + n + ').');
      for (let i = 0; i < n; i++) if (!isNum(c[i])) return refuse('missing-covariate', 'Row ' + (i + 1) + ': covariate "' + nm + '" is missing or not a number. Rows with a missing covariate must be dealt with before a propensity score is fitted.');
    }
    const hasUnits = data.unit != null;
    if (hasUnits) {
      if (!Array.isArray(data.unit) || data.unit.length !== n) return refuse('bad-input', 'The unit column must have one value per row (' + n + ').');
      const seen = new Map();
      for (let i = 0; i < n; i++) {
        const u = data.unit[i];
        if (!isName(u)) return refuse('bad-input', 'Row ' + (i + 1) + ': the unit is missing. Every row needs the name of its unit.');
        const key = String(u).trim();
        if (seen.has(key)) return refuse('repeated-unit', 'Unit "' + key + '" appears more than once (rows ' + (seen.get(key) + 1) + ' and ' + (i + 1) + '). A propensity score needs one row per unit: repeated rows of a unit are not independent and would make every standard error too small. Reduce the data to one row per unit first.');
        seen.set(key, i);
      }
    }
    const allT = [], allC = [];
    for (let i = 0; i < n; i++) (T[i] ? allT : allC).push(i);
    let it = allT, ic = allC;
    if (it.length < 2 || ic.length < 2) return refuse('too-few-units', 'Each group needs at least two rows (treated ' + it.length + ', comparison ' + ic.length + ').');
    for (const nm of names) { const c = data.x[nm]; if (c.every((v) => v === c[0])) return refuse('constant-covariate', 'Covariate "' + nm + '" has the same value in every row.'); }

    // The score: logistic regression of treatment on the covariates, as the doubly robust cell of did.mjs fits it.
    let pf;
    // the unit goes to the fit too (glm.mjs, model.units), so the fit never has to assume it: its nUnits and its warnings are passed on
    try { pf = glm.fit({ response: '__treatment', terms: names, intercept: true, family: 'binomial', link: 'logit', onSeparation: 'refuse', ...(hasUnits ? { units: data.unit } : {}) }, { ...data.x, __treatment: T }); }
    catch (e) { return refuse('propensity-failed', 'The propensity score could not be fitted (' + (e?.message ?? 'unknown') + ').'); }
    if (!pf || pf.ok === false) {
      const why = pf?.reason ?? 'unknown';
      if (why === 'separation' || why === 'estimate-at-boundary') {
        const terms = pf.separation?.terms?.length ? pf.separation.terms : null;
        return refuse('separation', 'The covariates' + (terms ? ' (' + terms.join(', ') + ')' : '') + ' separate the treated rows from the comparison rows'
          + (pf.separation?.kind === 'quasi' || why === 'estimate-at-boundary' ? ' for part of the data' : ' perfectly')
          + ': some rows could only ever be in one group, so they have no propensity score between 0 and 1 and no weight. The groups do not overlap there.', { separation: pf.separation ?? null });
      }
      return refuse('propensity-failed', 'The propensity score could not be fitted (' + why + ').');
    }
    if (pf.aliased?.length) return refuse('collinear-covariates', 'The covariates are collinear (' + pf.aliased.map((a) => a.column).join(', ') + ').');
    const e = Array.from(pf.fitted);
    if (e.length !== n || e.some((v) => !(v > 0 && v < 1))) return refuse('propensity-failed', 'A fitted propensity score is not strictly between 0 and 1.');

    // Trim, weights, stabilise, truncate.
    const keep = e.map((v) => (opts.trim ? v >= opts.trim[0] && v <= opts.trim[1] : true));
    // From here on `it` and `ic` are the rows kept: balance and overlap describe the sample the weights are used on.
    it = allT.filter((i) => keep[i]); ic = allC.filter((i) => keep[i]);
    const kt = it.length, kc = ic.length;
    if (kt < 2 || kc < 2) return refuse('trimmed-away', 'After trimming fewer than two rows are left in a group (treated ' + kt + ', comparison ' + kc + ').');
    const p = kt / (kt + kc);
    const w = e.map((v, i) => {
      if (!keep[i]) return 0;
      if (estimand === 'ATE') return (T[i] ? 1 / v : 1 / (1 - v)) * (stabilise ? (T[i] ? p : 1 - p) : 1);
      return T[i] ? 1 : v / (1 - v) * (stabilise ? (1 - p) / p : 1);
    });
    let truncatedLow = 0, truncatedHigh = 0, truncatedAt = null;
    if (opts.truncate) {
      const pool = []; for (let i = 0; i < n; i++) if (keep[i] && (estimand === 'ATE' || !T[i])) pool.push(i);
      const s = pool.map((i) => w[i]).sort((a, b) => a - b), lo = quantile7(s, opts.truncate[0]), hi = quantile7(s, opts.truncate[1]);
      for (const i of pool) { if (w[i] < lo) { w[i] = lo; truncatedLow++; } else if (w[i] > hi) { w[i] = hi; truncatedHigh++; } }
      truncatedAt = [lo, hi];
    }

    // Balance.
    const wsum = (idx) => sum(idx.map((i) => w[i]));
    const wT = wsum(it), wC = wsum(ic);
    const stats = (c, idx) => {
      const m = sum(idx.map((i) => c[i])) / idx.length;
      return { m, v: sum(idx.map((i) => (c[i] - m) ** 2)) / (idx.length - 1) };
    };
    const wstats = (c, idx, W) => {
      const m = sum(idx.map((i) => w[i] * c[i])) / W, W2 = sum(idx.map((i) => w[i] * w[i]));
      const den = W * W - W2;
      return { m, v: den > 0 ? W / den * sum(idx.map((i) => w[i] * (c[i] - m) ** 2)) : NaN };
    };
    const balance = names.map((nm) => {
      const c = data.x[nm], binary = c.every((v) => v === 0 || v === 1);
      const a = stats(c, it), b = stats(c, ic);
      const vt = binary ? a.m * (1 - a.m) : a.v, vc = binary ? b.m * (1 - b.m) : b.v;
      const sd = estimand === 'ATE' ? Math.sqrt((vt + vc) / 2) : Math.sqrt(vt);
      const aw = wstats(c, it, wT), bw = wstats(c, ic, wC);
      const ok = sd > 0;   // no spread in the group(s) that set the scale: a standardised difference does not exist
      const vr = !binary && vc > 0 ? vt / vc : null, vrw = !binary && bw.v > 0 && isNum(aw.v) ? aw.v / bw.v : null;
      return {
        name: nm, binary, meanTreated: a.m, meanComparison: b.m, sdTreated: Math.sqrt(vt), sdComparison: Math.sqrt(vc),
        smd: ok ? (a.m - b.m) / sd : null, weightedMeanTreated: aw.m, weightedMeanComparison: bw.m, weightedSmd: ok ? (aw.m - bw.m) / sd : null,
        varianceRatio: vr, weightedVarianceRatio: vrw,
      };
    });
    const maxAbs = (k) => { let m = null; for (const b of balance) if (b[k] !== null) m = Math.max(m ?? 0, Math.abs(b[k])); return m; };
    const above = (k) => balance.filter((b) => b[k] !== null && Math.abs(b[k]) > guide).map((b) => b.name);

    // Overlap.
    const eT = it.map((i) => e[i]), eC = ic.map((i) => e[i]);
    const fT = five(eT), fC = five(eC), lo = Math.max(fT.min, fC.min), hi = Math.min(fT.max, fC.max);
    const outside = (a) => a.filter((v) => v < lo || v > hi).length;
    const ess = (idx) => { const s = wsum(idx), s2 = sum(idx.map((i) => w[i] * w[i])); return s2 > 0 ? s * s / s2 : 0; };
    const group = (all, idx, f, es) => ({ n: all.length, kept: idx.length, score: f, outsideCommonSupport: outside(es), sumOfWeights: wsum(idx), effectiveSampleSize: ess(idx), maxWeight: Math.max(...idx.map((i) => w[i])) });
    const warnings = [], notes = [];
    const trimmed = { treated: allT.length - kt, comparison: allC.length - kc }, anyTrimmed = trimmed.treated + trimmed.comparison > 0;
    let targetPopulation = estimand === 'ATE' ? 'everyone' : 'the treated';
    if (anyTrimmed) {
      targetPopulation = (estimand === 'ATE' ? 'rows' : 'treated rows') + ' with a score from ' + opts.trim[0] + ' to ' + opts.trim[1] + ' (the overlap subpopulation, not ' + (estimand === 'ATE' ? 'everyone' : 'all the treated') + ')';
      warnings.push('trimmed-estimand-changed');
      notes.push('Trimming dropped ' + trimmed.treated + ' treated and ' + trimmed.comparison + ' comparison rows: the result describes ' + targetPopulation + '. Balance and overlap are those of the rows kept.');
    }
    if (truncatedLow + truncatedHigh > 0) {
      warnings.push('truncated-estimand-changed');
      notes.push(truncatedLow + truncatedHigh + ' weights beyond the limits were set to the limits: the weighted groups no longer represent ' + targetPopulation + ' exactly (less variance for some bias).');
    }
    if (!hasUnits) warnings.push('units-not-checked');
    for (const c of Array.isArray(pf.warnings) ? pf.warnings : []) if (!warnings.includes(c)) warnings.push(c);   // the logistic fit's own (no unit: 'assumes_each_value_is_a_separate_unit')
    const conventions = { units: hasUnits ? 'one row per unit, checked: no unit appears twice' : 'one row is taken as one unit; no unit column was given, so repeated rows of a unit could not be checked' };
    if (above('weightedSmd').length) warnings.push('imbalance-after-weighting');
    if (outside(eT) + outside(eC) > 0) warnings.push('rows-outside-common-support');   // among the rows kept

    return {
      ok: true, estimand, targetPopulation, trimmed, stabilised: stabilise, trim: opts.trim ? [...opts.trim] : null, truncate: opts.truncate ? [...opts.truncate] : null, truncatedAt, truncatedLow, truncatedHigh,
      n, nUnits: pf.nUnits ?? null, names: pf.names, coefficients: Array.from(pf.coefficients), se: Array.from(pf.se), score: e, weights: w, kept: keep,
      balance, smdGuide: guide, maxAbsSmd: maxAbs('smd'), maxAbsWeightedSmd: maxAbs('weightedSmd'), aboveGuide: above('smd'), aboveGuideWeighted: above('weightedSmd'),
      overlap: { commonSupport: [lo, hi], treated: group(allT, it, fT, eT), comparison: group(allC, ic, fC, eC) },
      conventions, notes, warnings,
    };
  }
  return { fit };
}
