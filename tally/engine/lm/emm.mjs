// Estimated marginal means and contrasts on a fit from lm.mjs (MASTER_SPEC TA-E-3 follow-on).
// Plain JavaScript, no page, no dependency.
//
// Written from formulas only: Searle, Speed and Milliken (1980), "Population marginal means
// in the linear model", The American Statistician 34(4): a marginal mean is the average of
// the model's predictions over a grid of every combination of factor levels, covariates held
// at one value. Definitions of the weightings and contrast families follow the emmeans
// documentation (Lenth), read for definitions only; no code taken. Estimability: Searle
// (1971) Linear Models, section 5.4 (a function l'b is estimable when l lies in the row
// space of X). Orthogonal polynomials: Gram-Schmidt on the centred powers of the scores.
// Scheffe (1953). Holm (1979). Sidak (1967).
//
// Usage:
//   const emm = createEmm({ la, dist });   // dist: { tTwoSided, fSf, tInv } (boost-dist.mjs)
//   const means = emm.emmeans(fit, ['A'], { weights: 'equal' });
//   const pairs = emm.contrast(means, 'pairwise', { adjust: 'holm' });
//
// WEIGHTING (stated, TA-E-3): the default is 'equal': every combination of the levels of the
// factors averaged over counts the same, whatever the group sizes. 'proportional' weights
// each such combination by its share of the rows of the data (the same weights for every
// mean). The two agree in a balanced design and differ in an unbalanced one.
// 'cells' and 'outer' (emm-weights.mjs): each mean by the frequencies of its own cells; the
// product of the marginal frequencies of the factors averaged over.
// Covariates are held at their mean over the data unless `at` gives a value.

import { designMatrix } from './lm.mjs';
import { cellWeights } from './emm-weights.mjs';

const bad = message => { throw new TypeError('emm: ' + message); };
const EST_TOL = 1e-8; // estimability, relative to the largest coefficient of the function
const MAX_GRID = 200000;

// Adjustments. `tukey` and `dunnett` need `mvt` (the studentised range and the multivariate t,
// ../distributions/module/tally_mvt.mjs; loadMvt() in boost-dist.mjs): without it the adjusted
// p is NaN and `adjustAvailable` is false. `scheffe` needs `dist.fSf` and `dist.fInv`.
export const ADJUSTMENTS = {
  none: {}, bonferroni: {}, holm: {}, sidak: {}, scheffe: {},
  tukey: { needs: 'tukey_sf' },       // all pairwise differences; two-sided only
  dunnett: { needs: 'maxt_cdf' },     // many-to-one; general correlation; two-sided, greater, less
};

/** Adjusts a family of p-values; NaN entries are left out of the family (as R's p.adjust does). */
export function adjustP(p, method = 'none') {
  if (!['none', 'bonferroni', 'holm', 'sidak'].includes(method)) bad('adjustP computes none, bonferroni, holm and sidak only');
  const idx = p.map((v, i) => i).filter(i => Number.isFinite(p[i])), m = idx.length, out = p.map(() => NaN);
  if (method === 'none') idx.forEach(i => { out[i] = p[i]; });
  else if (method === 'bonferroni') idx.forEach(i => { out[i] = Math.min(1, m * p[i]); });
  else if (method === 'sidak') idx.forEach(i => { out[i] = -Math.expm1(m * Math.log1p(-p[i])); }); // 1 - (1 - p)^m
  else { // Holm: step down, smallest first, kept monotone
    let run = 0;
    idx.slice().sort((a, b) => p[a] - p[b]).forEach((i, r) => { run = Math.max(run, Math.min(1, (m - r) * p[i])); out[i] = run; });
  }
  return out;
}

/**
 * Orthogonal polynomial contrast coefficients for the given scores: one unit-length vector
 * per degree, each rising at the top score (the sign convention of the reference tools).
 */
export function polyContrasts(scores, maxDegree = scores.length - 1) {
  const k = scores.length;
  if (k < 2 || scores.some(s => typeof s !== 'number' || !Number.isFinite(s))) bad('polynomial contrasts need two or more numeric scores');
  if (new Set(scores).size !== k) bad('polynomial scores must all differ');
  if (!(maxDegree >= 1 && maxDegree <= k - 1)) bad('the polynomial degree must be between 1 and ' + (k - 1));
  const mean = scores.reduce((s, v) => s + v, 0) / k, spread = Math.max(...scores) - Math.min(...scores);
  const z = scores.map(s => (s - mean) / spread); // centred and scaled, for conditioning
  const basis = [new Array(k).fill(1 / Math.sqrt(k))], out = [];
  for (let d = 1; d <= maxDegree; d++) {
    const v = z.map(u => u ** d);
    for (let pass = 0; pass < 2; pass++) for (const b of basis) {
      const dot = b.reduce((s, u, i) => s + u * v[i], 0);
      for (let i = 0; i < k; i++) v[i] -= dot * b[i];
    }
    const norm = Math.sqrt(v.reduce((s, u) => s + u * u, 0));
    const unit = v.map(u => u / norm);
    basis.push(unit);
    out.push(unit);
  }
  return out;
}

const DEGREE_NAMES = ['linear', 'quadratic', 'cubic', 'quartic'];
const keyOf = v => (typeof v === 'number' ? 'n' + v : 's' + v);

export function createEmm({ la, dist, mvt } = {}) {
  if (!la || typeof la.lstsq !== 'function') bad('createEmm needs the linear algebra module (loadLinalg)');
  const pT = (t, df) => (dist && dist.tTwoSided && df > 0 && Number.isFinite(t) ? dist.tTwoSided(t, df) : NaN);
  const pF = (f, d1, d2) => (dist && dist.fSf && d1 > 0 && d2 > 0 && Number.isFinite(f) ? dist.fSf(f, d1, d2) : NaN);
  const qT = (level, df) => (dist && dist.tInv && df > 0 ? dist.tInv(1 - (1 - level) / 2, df) : NaN);
  const qF = (level, d1, d2) => (dist && dist.fInv && d1 > 0 && d2 > 0 ? dist.fInv(level, d1, d2) : NaN);
  // Covariance of two estimable linear functions l'b and m'b.
  function cov(fit, l, m) {
    const { kept } = aliasMap(fit);
    let q = 0;
    for (const j of kept) if (l[j] !== 0) for (const k of kept) if (m[k] !== 0) q += l[j] * m[k] * fit.unscaledCov[j][k];
    return q * fit.sigma * fit.sigma;
  }
  const checkLevel = level => { if (!(level > 0 && level < 1)) bad('the confidence level must be between 0 and 1'); return level; };

  // For a rank-deficient fit: each aliased column written as a combination of the kept ones
  // (X_a = X_k c). l'b is estimable exactly when l_a = c' l_k for every aliased column.
  const aliasCache = new WeakMap();
  function aliasMap(fit) {
    if (aliasCache.has(fit)) return aliasCache.get(fit);
    const kept = [], gone = [];
    fit.coefficients.forEach((b, j) => (Number.isNaN(b) ? gone : kept).push(j));
    let combos = [];
    if (gone.length) {
      const d = designMatrix(fit.model, fit.data);
      // Only the rows that enter the fit (weight above 0) decide which columns depend on which.
      const X = fit.usedRows.map(i => d.X[i]);
      const scale = kept.map(j => Math.sqrt(X.reduce((s, r) => s + r[j] * r[j], 0)) || 1);
      const Xk = X.map(r => kept.map((j, a) => r[j] / scale[a]));
      combos = gone.map(j => la.lstsq(Xk, X.map(r => r[j]), { tol: 1e-7 }).coefficients.map((c, a) => (Number.isFinite(c) ? c / scale[a] : 0)));
    }
    const out = { kept, gone, combos };
    aliasCache.set(fit, out);
    return out;
  }

  /** Estimate, standard error and sum of squares of the linear function l'b of the coefficients. */
  function linear(fit, l) {
    if (l.length !== fit.p) bad('a linear function needs one coefficient per model column');
    const { kept, gone, combos } = aliasMap(fit);
    const size = Math.max(1, ...l.map(Math.abs));
    let estimable = true;
    gone.forEach((j, g) => {
      const implied = kept.reduce((s, k, a) => s + l[k] * combos[g][a], 0);
      if (Math.abs(l[j] - implied) > EST_TOL * size) estimable = false;
    });
    if (!estimable) return { estimate: NaN, se: NaN, df: NaN, ss: NaN, estimable };
    let estimate = 0, q = 0; // q = l'(X'X)^- l
    for (const j of kept) {
      if (l[j] === 0) continue;
      estimate += l[j] * fit.coefficients[j];
      for (const k of kept) if (l[k] !== 0) q += l[j] * l[k] * fit.unscaledCov[j][k];
    }
    const se = Math.sqrt(q) * fit.sigma;
    return { estimate, se, df: fit.dfResidual, ss: q > 0 ? estimate * estimate / q : NaN, estimable };
  }

  /**
   * The reference grid: one row of the model matrix for every combination of the levels of
   * the model's factors (the first factor varying fastest), covariates at their mean or `at`.
   */
  function referenceGrid(fit, at = {}) {
    const names = Object.keys(fit.factors), levels = names.map(f => fit.factors[f]);
    const size = levels.reduce((s, l) => s * l.length, 1);
    if (size > MAX_GRID) bad('the grid of factor levels is too large (' + size + ' combinations)');
    const vars = new Set();
    for (const t of fit.terms) for (const v of t.label.split(':')) vars.add(v);
    const covariates = {};
    for (const v of vars) {
      if (names.includes(v)) continue;
      const given = at[v];
      if (given !== undefined && (typeof given !== 'number' || !Number.isFinite(given))) bad('the value given for "' + v + '" must be a finite number');
      covariates[v] = given !== undefined ? given : Array.prototype.reduce.call(fit.data[v], (s, u) => s + u, 0) / fit.n; // plain mean of every row, weights not used (as R emmeans)
    }
    for (const v of Object.keys(at)) if (!(v in covariates)) bad('"' + v + '" is not a covariate of the model');
    const index = []; // index[row][f] = level index
    for (let r = 0; r < size; r++) {
      const row = [];
      let rest = r;
      for (const l of levels) { row.push(rest % l.length); rest = Math.floor(rest / l.length); }
      index.push(row);
    }
    const data = { [fit.model.response]: new Array(size).fill(0) };
    names.forEach((f, a) => { data[f] = index.map(row => levels[a][row[a]]); });
    for (const [v, value] of Object.entries(covariates)) data[v] = new Array(size).fill(value);
    const factors = { ...(fit.model.factors || {}) };
    names.forEach((f, a) => { factors[f] = levels[a]; });
    const d = designMatrix({ ...fit.model, factors, weights: null }, data); // the grid has no weights
    if (d.names.length !== fit.names.length || d.names.some((n, j) => n !== fit.names[j])) bad('the grid does not reproduce the model columns');
    return { factors: names, levels, index, X: d.X, covariates };
  }

  /**
   * Estimated marginal means for the factors in `specs` (a name or a list; [] gives the
   * overall mean), averaging over every other factor.
   * options: weights 'equal' (default) | 'proportional' | 'cells' | 'outer' (emm-weights.mjs); at { covariate: value }; level 0.95;
   *   levels { factor: [levels] } (only those levels: fewer means, or an average over a subset).
   * Returns { specs, weights, level, covariates, averagedOver, rows, L } with rows
   * { levels, label, estimate, se, df, lower, upper, estimable } in grid order (the first
   * factor of `specs` varying fastest) and L the coefficient vector of each mean.
   */
  function emmeans(fit, specs = [], options = {}) {
    if (!fit || !fit.factors || !fit.unscaledCov) bad('emmeans needs a fit from lm.fit');
    specs = typeof specs === 'string' ? [specs] : Array.from(specs);
    const weights = options.weights ?? 'equal', level = checkLevel(options.level ?? 0.95);
    if (!['equal', 'proportional', 'cells', 'outer'].includes(weights)) bad('weights must be "equal", "proportional", "cells" or "outer"');
    const grid = referenceGrid(fit, options.at);
    if (new Set(specs).size !== specs.length) bad('a factor is named twice');
    const sIdx = specs.map(f => { const a = grid.factors.indexOf(f); if (a < 0) bad('"' + f + '" is not a factor of the model'); return a; });
    const oIdx = grid.factors.map((f, a) => a).filter(a => !sIdx.includes(a));
    // options.levels { factor: [levels] }: only those levels enter (for a factor of specs, only
    // those means; for one averaged over, the average is over those levels; as emmeans `at`).
    const keep = grid.factors.map((f, a) => {
      const want = options.levels && options.levels[f];
      if (want == null) return null;
      const list = Array.isArray(want) ? want : [want], where = new Map(grid.levels[a].map((l, i) => [String(l), i]));
      if (list.length === 0) bad('no level of "' + f + '" is kept');
      return new Set(list.map(l => { if (!where.has(String(l))) bad('"' + l + '" is not a level of "' + f + '"'); return where.get(String(l)); }));
    });
    for (const f of Object.keys(options.levels || {})) if (!grid.factors.includes(f)) bad('"' + f + '" is not a factor of the model');
    const kept = row => keep.every((k, a) => !k || k.has(row[a]));
    // Weight of each combination of the averaged-over factors.
    const share = new Map();
    if (weights === 'proportional' && oIdx.length) {
      const where = oIdx.map(a => new Map(grid.levels[a].map((l, i) => [keyOf(l), i])));
      const all = grid.factors.map(f => new Map(fit.factors[f].map((l, i) => [keyOf(l), i])));
      const levelOf = (a, i) => { const v = fit.data[grid.factors[a]][i]; return all[a].get(keyOf(typeof grid.levels[a][0] === 'number' ? v : String(v))); };
      const counted = fit.usedRows.filter(i => kept(grid.factors.map((f, a) => (keep[a] ? levelOf(a, i) : 0)))); // rows in the kept levels only
      const total = counted.reduce((s, i) => s + (fit.weights ? fit.weights[i] : 1), 0);
      for (const i of counted) { // each combination counts by the sum of the case weights of its rows (as R emmeans)
        const key = oIdx.map((a, b) => where[b].get(keyOf(grid.levels[a][levelOf(a, i)]))).join(',');
        share.set(key, (share.get(key) || 0) + (fit.weights ? fit.weights[i] : 1) / total);
      }
    }
    const wf = (weights === 'cells' || weights === 'outer') && oIdx.length ? cellWeights(weights, fit, grid, sIdx, oIdx, keep) : null; // emm-weights.mjs
    const nOther = oIdx.reduce((s, a) => s * (keep[a] ? keep[a].size : grid.levels[a].length), 1);
    const groups = new Map(); // spec-level key -> { idx, l }
    grid.index.forEach((row, r) => {
      if (!kept(row)) return;
      const key = sIdx.map(a => row[a]).join(',');
      if (!groups.has(key)) groups.set(key, { idx: sIdx.map(a => row[a]), l: new Array(fit.p).fill(0) });
      const w = wf ? wf(row, r) : weights === 'equal' || !oIdx.length ? 1 / nOther : share.get(oIdx.map(a => row[a]).join(',')) || 0;
      if (w === 'empty') { groups.get(key).empty = true; return; } // cells: no data in any cell of this mean
      if (w === 0) return;
      const l = groups.get(key).l;
      for (let j = 0; j < fit.p; j++) l[j] += w * grid.X[r][j];
    });
    const tq = qT(level, fit.dfResidual), rows = [], L = [];
    const ordered = Array.from(groups.values()).sort((a, b) => { // the first factor of specs varies fastest
      for (let i = a.idx.length - 1; i >= 0; i--) if (a.idx[i] !== b.idx[i]) return a.idx[i] - b.idx[i];
      return 0;
    });
    for (const g of ordered) {
      const levels = {};
      specs.forEach((f, b) => { levels[f] = grid.levels[sIdx[b]][g.idx[b]]; });
      const e = g.empty ? { estimate: NaN, se: NaN, df: NaN, estimable: false } : linear(fit, g.l);
      rows.push({ levels, label: specs.map(f => String(levels[f])).join(' ') || 'overall', estimate: e.estimate, se: e.se, df: e.df,
        lower: e.estimate - tq * e.se, upper: e.estimate + tq * e.se, estimable: e.estimable });
      L.push(g.l);
    }
    return { fit, specs, weights, level, covariates: grid.covariates, averagedOver: oIdx.map(a => grid.factors[a]), rows, L };
  }

  /**
   * Contrasts among marginal means.
   * method: 'pairwise' (each earlier mean minus each later one) | 'trt.vs.ctrl' (each mean
   *   minus the control; options.ref = the control's level label, or options.refIndex = its
   *   position from 0; default the first) |
   *   'poly' (orthogonal polynomial trends for an ordered factor; options.scores default
   *   1..k, options.maxDegree default k - 1; unit-length coefficients) |
   *   { name: [one coefficient per mean] } (custom).
   * options: by [factors of the means]: contrasts are made within each combination of these;
   *   adjust 'none' | 'bonferroni' | 'holm' | 'sidak' | 'scheffe' | 'tukey' | 'dunnett' (the
   *   family is the set of contrasts within one `by` group); scheffeRank (default k - 1, the
   *   dimension of all contrasts among the k means of a group: Scheffe's 1953 method, which covers contrasts
   *   chosen after seeing the data. Deliberately not R emmeans' default, the rank of the contrasts given, which
   *   for one contrast is no adjustment at all; emmeans' `scheffe.rank = k - 1` gives these numbers, and
   *   scheffeRank gives emmeans'. The result says which in `scheffeRankFrom` and each row's `scheffeRank`); level (interval, unadjusted).
   *   alternative 'two-sided' (default) | 'greater' | 'less' (Dunnett only; one-sided limits);
   *   mvt { seed, abseps, maxpts } for the quasi-Monte Carlo path (general correlation).
   * Returns { method, adjust, adjustAvailable, by, rows } with rows { contrast, by,
   *   coefficients, estimate, se, df, t, p, pAdjusted, lower, upper, ss, estimable, l,
   *   pAdjustedError (0 when exact), adjustMethod, critical, lowerAdjusted, upperAdjusted }.
   *   lower and upper are the unadjusted interval; lowerAdjusted and upperAdjusted the
   *   simultaneous one for scheffe, tukey and dunnett (NaN for the other adjustments).
   */
  function contrast(means, method = 'pairwise', options = {}) {
    if (!means || !means.rows || !means.L) bad('contrast needs the result of emmeans');
    const fit = means.fit, adjust = options.adjust ?? 'none', level = checkLevel(options.level ?? means.level);
    if (!Object.prototype.hasOwnProperty.call(ADJUSTMENTS, adjust)) bad('unknown adjustment "' + adjust + '"');
    const by = options.by ? (typeof options.by === 'string' ? [options.by] : Array.from(options.by)) : [];
    for (const f of by) if (!means.specs.includes(f)) bad('"' + f + '" is not one of the factors of these means');
    const within = means.specs.filter(f => !by.includes(f));
    const groups = new Map();
    means.rows.forEach((row, i) => {
      const key = by.map(f => keyOf(row.levels[f])).join('\u0001');
      if (!groups.has(key)) groups.set(key, { by: Object.fromEntries(by.map(f => [f, row.levels[f]])), at: [] });
      groups.get(key).at.push(i);
    });
    const need = ADJUSTMENTS[adjust].needs, special = need && mvt && typeof mvt[need] === 'function' && typeof mvt.tukey_quantile === 'function';
    const alt = options.alternative ?? 'two-sided';
    if (!['two-sided', 'greater', 'less'].includes(alt)) bad('alternative is two-sided, greater or less');
    if (alt !== 'two-sided' && adjust !== 'dunnett' && adjust !== 'tukey') bad('a one-sided alternative is available with the Dunnett adjustment only');
    const tq = qT(level, fit.dfResidual), rows = [];
    for (const g of groups.values()) {
      const k = g.at.length;
      const label = i => within.map(f => String(means.rows[g.at[i]].levels[f])).join(' ') || means.rows[g.at[i]].label;
      const unit = (i, j) => { const c = new Array(k).fill(0); c[i] = 1; c[j] = -1; return c; };
      let set = [];
      if (method === 'pairwise') {
        for (let i = 0; i < k; i++) for (let j = i + 1; j < k; j++) set.push({ name: label(i) + ' - ' + label(j), c: unit(i, j) });
      } else if (method === 'trt.vs.ctrl') {
        // A label and a position are separate options: a level named 2 is never read as position 2.
        if (options.ref !== undefined && options.refIndex !== undefined) bad('give the control by ref or by refIndex, not both');
        let ref = options.refIndex ?? 0;
        if (options.ref !== undefined) {
          const found = Array.from({ length: k }, (_, i) => i).filter(i => label(i) === String(options.ref));
          if (found.length !== 1) bad('the control "' + options.ref + '" is not one of the means');
          ref = found[0];
        } else if (!Number.isInteger(ref) || ref < 0 || ref >= k) {
          bad('the control position must be a whole number from 0 to ' + (k - 1));
        }
        for (let i = 0; i < k; i++) if (i !== ref) set.push({ name: label(i) + ' - ' + label(ref), c: unit(i, ref) });
      } else if (method === 'poly') {
        const scores = options.scores ?? Array.from({ length: k }, (_, i) => i + 1);
        if (scores.length !== k) bad('one score per mean is needed (' + k + ')');
        set = polyContrasts(scores, options.maxDegree ?? k - 1).map((c, d) => ({ name: DEGREE_NAMES[d] || 'degree ' + (d + 1), c }));
      } else if (method && typeof method === 'object') {
        for (const [name, c] of Object.entries(method)) {
          if (!Array.isArray(c) || c.length !== k || c.some(u => typeof u !== 'number' || !Number.isFinite(u))) bad('the contrast "' + name + '" needs ' + k + ' numbers');
          set.push({ name, c: c.slice() });
        }
      } else bad('unknown contrast method');
      if (set.length === 0) continue; // a group with one mean has nothing to compare
      const part = set.map(({ name, c }) => {
        const l = new Array(fit.p).fill(0);
        c.forEach((u, i) => { if (u !== 0) for (let j = 0; j < fit.p; j++) l[j] += u * means.L[g.at[i]][j]; });
        const e = linear(fit, l), t = e.estimate / e.se;
        return { contrast: name, by: g.by, coefficients: c, estimate: e.estimate, se: e.se, df: e.df, t, p: pT(t, e.df),
          pAdjusted: NaN, lower: e.estimate - tq * e.se, upper: e.estimate + tq * e.se, ss: e.ss, estimable: e.estimable, l };
      });
      // a one-sided alternative: the unadjusted P and limits are one-sided too (as emmeans side = ">": right-tailed P,
      // lower limit at the one-sided level, upper limit Infinity)
      if (alt !== 'two-sided') {
        const q1 = dist && dist.tInv && fit.dfResidual > 0 ? dist.tInv(level, fit.dfResidual) : NaN;
        part.forEach(q => {
          const up = alt === 'greater' ? q.t : -q.t, two = pT(q.t, q.df);
          q.p = up >= 0 ? two / 2 : 1 - two / 2;
          q.lower = alt === 'greater' ? q.estimate - q1 * q.se : -Infinity; q.upper = alt === 'less' ? q.estimate + q1 * q.se : Infinity;
        });
      }
      part.forEach(q => { q.pAdjusted = NaN; q.pAdjustedError = NaN; q.critical = NaN; q.lowerAdjusted = NaN; q.upperAdjusted = NaN; });
      const finish = (q, crit, lo = true, hi = true) => { // simultaneous interval from the adjusted critical value
        q.critical = crit;
        q.lowerAdjusted = lo ? q.estimate - crit * q.se : -Infinity;
        q.upperAdjusted = hi ? q.estimate + crit * q.se : Infinity;
      };
      const live = part.filter(q => q.estimable && Number.isFinite(q.t));
      if (adjust === 'scheffe') {
        const r = options.scheffeRank ?? k - 1; // Scheffe (1953): every contrast among k means
        const crit = Math.sqrt(r * qF(level, r, fit.dfResidual)); // interval half-width in standard errors
        part.forEach(q => { q.pAdjusted = pF(q.t * q.t / r, r, q.df); q.scheffeRank = r; if (q.estimable) finish(q, crit); });
      } else if (adjust === 'tukey') {
        if (alt !== 'two-sided') bad('Tukey comparisons are two-sided only');
        const pairwise = c => c.filter(u => u !== 0).length === 2 && c.reduce((a, u) => a + u, 0) === 0 && c.every(u => u === 0 || Math.abs(u) === 1);
        if (!part.every(q => pairwise(q.coefficients))) bad('Tukey needs differences between two means (method "pairwise")');
        const kEst = g.at.filter(i => means.rows[i].estimable).length; // an empty cell is not one of the means compared
        if (special && kEst >= 2) {
          const crit = mvt.tukey_quantile(level, kEst, fit.dfResidual) / Math.SQRT2; // range quantile in standard errors of a difference
          live.forEach(q => { q.pAdjusted = mvt.tukey_sf(Math.SQRT2 * Math.abs(q.t), kEst, q.df); q.pAdjustedError = 0; finish(q, crit); q.adjustMethod = 'tukey'; });
        }
      } else if (adjust === 'dunnett') {
        if (special && live.length > 0) {
          const m = live.length, corr = live.map(a => live.map(b => (a === b ? 1 : cov(fit, a.l, b.l) / (a.se * b.se))));
          const sides = alt === 'two-sided' ? 2 : 1, df = fit.dfResidual;
          const lam = m > 1 ? mvt.one_factor(corr) : [0]; // a shared control gives the exact quadrature
          let crit, lowerOnly = alt === 'greater', upperOnly = alt === 'less';
          if (lam) {
            const adj = mvt.dunnett_adjust(live.map(q => q.t), lam, df, alt);
            live.forEach((q, i) => { q.pAdjusted = adj[i]; q.pAdjustedError = 0; q.adjustMethod = 'quadrature'; });
            crit = mvt.dunnett_quantile(level, lam, df, sides);
          } else { // any other correlation: seeded quasi-Monte Carlo, with its stated error
            live.forEach(q => {
              const c = alt === 'less' ? -q.t : alt === 'greater' ? q.t : Math.abs(q.t);
              const r = mvt.maxt_cdf(c, corr, df, sides, options.mvt);
              q.pAdjusted = Math.min(1, Math.max(0, 1 - r.value)); q.pAdjustedError = r.error; q.adjustMethod = 'qmc';
            });
            crit = mvt.maxt_quantile(level, corr, df, sides, options.mvt).value;
            if (!Number.isFinite(crit) || live.some(q => Number.isNaN(q.pAdjusted))) // e.g. contrasts that depend on each other (all pairwise differences)
              bad('Dunnett: the correlation of these contrasts cannot be integrated; use contrasts that do not depend on each other (for example each mean against one control)');
          }
          live.forEach(q => finish(q, crit, !upperOnly, !lowerOnly));
        }
      } else {
        adjustP(part.map(q => q.p), adjust).forEach((v, i) => { part[i].pAdjusted = v; });
      }
      rows.push(...part);
    }
    if (rows.length === 0) bad('there is nothing to compare');
    return { method: typeof method === 'string' ? method : 'custom', adjust, adjustAvailable: adjust === 'scheffe' ? true : !need || !!special, by, level, rows,
      ...(adjust === 'scheffe' ? { scheffeRankFrom: options.scheffeRank != null ? 'given' : 'all_contrasts_among_the_means' } : {}) };
  }

  return { emmeans, contrast, linear, referenceGrid, adjustP, polyContrasts };
}
