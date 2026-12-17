// Fallback ladder for clustered data, catalogue 7.10, ending in the cluster summary, catalogue 7.1.
// MIT, Copyright (c) 2026 Daniel Brady. Built on the linear mixed model (mixed.mjs), the random-slopes ladder
// (slopes-ladder.mjs) and the linear model (../lm/lm.mjs); nothing here fits anything itself.
//
// The ladder is fixed with the plan, before the data (Tally research "Validation with no dead ends", 7 Nov 2026,
// steps 1 to 6):
//   step 1  the planned mixed model;
//   step 2  the same model with random slopes and correlations removed, the cluster intercept kept
//           (simplify: 'direct', the default), or the finer ladder of 7.7 (simplify: 'stepwise');
//   step 3  one value per cluster (its mean), analysed by least squares: a t test or ANOVA on the cluster means.
//           Closed form, so it always computes when the design allows it.
// A step is left only when its fit fails (see slopes-ladder.mjs). A boundary (singular) fit is valid: it is reported
// with the cluster variance estimated as zero and the ladder does not move. Whether the optimiser's starts agree is
// reported as a diagnostic and never decides anything. No step is ever chosen by a P value.
//
// Cluster summary (Hayes and Moulton 2017, Cluster Randomised Trials, 2nd ed., ch. 10, cluster-level analysis;
// Festing and Altman 2002, ILAR J 43:244, and Lazic 2010, BMC Neurosci 11:5, the experimental unit): the number of
// units is the number of clusters. It needs every predictor to be constant inside a cluster, and more clusters than
// coefficients. Weights: every cluster counts the same by default, whatever its size. Weighting by cluster size is
// right only when clusters do not differ beyond their members (intraclass correlation 0): with sizes 2 to 40 and six
// clusters per arm its 5% test rejects a true null 9% to 15% of the time at intraclass correlations 0.05 to 0.5, where
// equal weights stay at or under 5% (simulation stored in docs/jobs/partly-finish/c/refs/sim-cluster-weights.json;
// Kerry and Bland 2001, Stat Med 20:377, give the best weights n / (1 + (n - 1) ICC), which need the very variance the
// failed model could not give). Size weights are therefore an option that carries a warning, with the equal-weight
// table beside it. A response far from zero is shifted before the fit and the shift put back on the intercept.
//
//   const fb = createFallback({ mixed, lm, dist });   // dist: tTwoSided, from ../lm/boost-dist.mjs
//   fb.fallback(model, data, { cluster, simplify, weights })   { ok, analysis: 'mixed-fallback-ladder', step, ... }
//   fb.clusterSummary(model, data, { cluster, weights })        { ok, analysis: 'cluster-summary', n, ... }
// Bad input gives { ok: false, analysis, reason }; nothing here throws or returns NaN.

import { createSlopesLadder, checkInput, fitOrFail } from './slopes-ladder.mjs';

const LADDER = 'mixed-fallback-ladder', SUMMARY = 'cluster-summary';
const refuse = (analysis, reason, extra = {}) => ({ ok: false, analysis, reason, ...extra });
const groupsOf = t => [].concat(t.group);
const slopesOf = t => (Array.isArray(t.slopes) ? t.slopes : []);
const CONVENTIONS = Object.freeze({
  trigger: 'a step is left only when its fit fails; never on a boundary fit, a P value or an information criterion',
  boundary: 'a cluster variance estimated as zero is a valid result and stays in the model',
  secondStart: 'whether the optimiser reaches the same answer from its other starts is a diagnostic only',
  lastStep: 'one mean per cluster, analysed by least squares; the clusters are the units',
});
const SUMMARY_CONVENTIONS = Object.freeze({
  unit: 'one value per cluster (the mean of its values); the number of units is the number of clusters',
  weights: 'equal: every cluster counts the same; cluster-size weights only when asked for, with a warning and the equal-weight table beside it',
  tests: 't for each coefficient and the F of each term after the others that do not contain it, on clusters minus coefficients degrees of freedom',
});

// The cluster: named by the caller, or the only grouping of the plan. Returns { names } or { reason }.
function clusterOf(model, data, option) {
  if (option != null) {
    const names = [].concat(option);
    if (!names.length || names.some(g => typeof g !== 'string')) return { reason: 'bad-option', option: 'cluster' };
    const n = data[model.response].length;
    const absent = names.find(g => !Array.isArray(data[g]) || data[g].length !== n);
    if (absent) return { reason: 'missing-column', column: absent };
    const row = names.map(g => data[g].findIndex(v => v === null || v === undefined || v === '' || (typeof v === 'number' && !Number.isFinite(v)))).find(i => i >= 0);
    if (row !== undefined) return { reason: 'missing-values', row };
    return { names };
  }
  const keys = [...new Set(model.random.map(t => groupsOf(t).join('\u0000')))];
  if (keys.length === 1 && groupsOf(model.random[0]).length !== new Set(groupsOf(model.random[0])).size) return { reason: 'bad-model' };
  return keys.length === 1 ? { names: keys[0].split('\u0000') } : { reason: 'cluster-not-named' };
}

const optionsOf = o => (o == null ? {} : typeof o === 'object' && !Array.isArray(o) ? o : null);

export function createFallback({ mixed, lm, dist, slopesLadder } = {}) {
  if (!mixed || typeof mixed.fit !== 'function') throw new Error('createFallback needs the mixed model: createFallback({ mixed, lm })');
  if (!lm || typeof lm.fit !== 'function') throw new Error('createFallback needs the linear model: createFallback({ mixed, lm })');
  if (!dist || typeof dist.tTwoSided !== 'function') throw new Error('createFallback needs the distributions: createFallback({ mixed, lm, dist })');
  const ladder = slopesLadder || createSlopesLadder({ mixed });

  // One row per cluster, or the reason it cannot be made.
  function rowsPerCluster(model, data, names) {
    const y = data[model.response], n = y.length, terms = model.terms || [];
    // the cluster itself as a fixed term leaves nothing to compare it with
    const whole = terms.find(t => names.every(g => t.split(':').includes(g)));
    if (whole) return { reason: 'cluster-is-a-fixed-term', term: whole };
    const vars = [...new Set(terms.flatMap(t => t.split(':')))], check = vars.filter(v => !names.includes(v));
    const index = new Map(), first = [], sum = [], count = [], varies = new Set();
    for (let i = 0; i < n; i++) {
      const key = names.map(g => String(data[g][i])).join('\u0000'); // levels as the fitter keys them
      let k = index.get(key);
      if (k === undefined) { k = first.length; index.set(key, k); first.push(i); sum.push(0); count.push(0); }
      sum[k] += y[i] - y[first[k]]; count[k]++; // differences from the first value: no digits lost on large values
      for (const v of check) if (data[v][i] !== data[v][first[k]]) varies.add(v);
    }
    if (varies.size) return { reason: 'predictor-varies-within-cluster', columns: check.filter(v => varies.has(v)) };
    const out = {};
    for (const g of names) out[g] = first.map(i => data[g][i]);
    for (const v of check) out[v] = first.map(i => data[v][i]);
    out[model.response] = first.map((i, k) => y[i] + sum[k] / count[k]);
    let min = Infinity, max = 0; for (const c of count) { if (c < min) min = c; if (c > max) max = c; }
    return { rows: out, sizes: count, min, max, sizeKey: 'n' in out ? '(n)' : 'n' };
  }

  function summarise(model, data, names, weightsOption) {
    const made = rowsPerCluster(model, data, names);
    if (made.reason) { const { reason, ...extra } = made; return refuse(SUMMARY, reason, extra); }
    const { rows, sizes, min, max } = made, k = sizes.length, equal = min === max, means = rows[model.response];
    if (k < 2) return refuse(SUMMARY, 'too-few-clusters', { clusters: k });
    if (means.every(v => v === means[0])) return refuse(SUMMARY, 'no-variation-between-clusters');
    const weights = equal || weightsOption === 'equal' ? 'equal' : 'size';
    const base = { response: model.response, terms: (model.terms || []).slice() };
    for (const key of ['intercept', 'contrasts', 'factors']) if (model[key] !== undefined) base[key] = model[key];
    // The fit is made on the means minus their first value (with an intercept in the model the shift only moves the
    // intercept), so a response far from zero loses no digits in the least squares.
    const shift = base.intercept === false ? 0 : means[0], shifted = { ...rows, [model.response]: means.map(v => v - shift) };
    const run = w => {
      let f, a;
      try { f = lm.fit(w ? { ...base, weights: sizes.slice() } : base, shifted); } catch (e) { return k < 3 ? { reason: 'too-few-clusters', clusters: k } : { reason: 'bad-input', detail: String(e && e.message || e) }; }
      if (!(f.dfResidual >= 1)) return { reason: 'too-few-clusters', clusters: k, coefficients: f.rank };
      if (f.aliased && f.aliased.length) return { reason: 'effects-not-estimable', aliased: f.aliased.map(x => x.name ?? x) };
      // total variation of the cluster means about their (weighted) mean, to tell a real fit from a perfect one
      let sw = 0, swy = 0, tss = 0; const ys = shifted[model.response], wOf = i => (w ? sizes[i] : 1);
      if (base.intercept !== false) for (let i = 0; i < k; i++) { sw += wOf(i); swy += wOf(i) * ys[i]; }
      const centre = sw > 0 ? swy / sw : 0;
      for (let i = 0; i < k; i++) tss += wOf(i) * (ys[i] - centre) * (ys[i] - centre);
      if (!(f.rss > 1e-20 * tss)) return { reason: 'no-residual-variation' };
      try { a = lm.anova(f, { type: 2 }); } catch (e) { return { reason: 'bad-input', detail: String(e && e.message || e) }; }
      const table = { names: f.names.slice(), coefficients: f.coefficients.slice(), se: f.se.slice(), t: f.t.slice(), p: f.pValues.slice(), dfResidual: f.dfResidual, sigma: f.sigma,
        anova: a.rows.map(r => ({ term: r.term, df: r.df, F: r.F, p: r.p })) };
      const j0 = table.names.indexOf('(Intercept)');
      if (shift !== 0 && j0 >= 0) { // the intercept in the caller's units, with its own t and P
        table.coefficients[j0] += shift; table.t[j0] = table.coefficients[j0] / table.se[j0]; table.p[j0] = dist.tTwoSided(table.t[j0], table.dfResidual);
      }
      const numbers = [...table.coefficients, ...table.se, ...table.t, ...table.p, table.sigma, ...table.anova.flatMap(r => [r.F, r.p])];
      return numbers.every(Number.isFinite) ? { table } : { reason: 'estimate-not-finite' };
    };
    const main = run(weights === 'size');
    if (main.reason) { const { reason, ...extra } = main; return refuse(SUMMARY, reason, extra); }
    const out = { ok: true, analysis: SUMMARY, n: k, nValues: data[model.response].length, cluster: names.slice(), sizes: { min, max, equal }, weights, ...main.table,
      data: { ...rows, [made.sizeKey]: sizes.slice() }, warnings: [], conventions: SUMMARY_CONVENTIONS };
    if (weights === 'size') {
      out.warnings.push('size_weights_valid_only_if_clusters_do_not_differ_beyond_their_members');
      const u = run(false);
      if (u.table) out.unweighted = u.table;
    }
    if (out.dfResidual < 5) out.warnings.push('few_clusters');
    return out;
  }

  function clusterSummary(model, data, opts) {
    const c = checkInput(model, data);
    if (c.reason) { const { reason, ...extra } = c; return refuse(SUMMARY, reason, extra); }
    const options = optionsOf(opts);
    if (!options) return refuse(SUMMARY, 'bad-option');
    const weights = options.weights == null ? 'equal' : options.weights;
    if (weights !== 'size' && weights !== 'equal') return refuse(SUMMARY, 'bad-option', { option: 'weights' });
    const cl = clusterOf(model, data, options.cluster);
    if (cl.reason) { const { reason, ...extra } = cl; return refuse(SUMMARY, reason, extra); }
    return summarise(model, data, cl.names, weights);
  }

  function fallback(model, data, opts) {
    const c = checkInput(model, data);
    if (c.reason) { const { reason, ...extra } = c; return refuse(LADDER, reason, extra); }
    const options = optionsOf(opts);
    if (!options) return refuse(LADDER, 'bad-option');
    const simplify = options.simplify == null ? 'direct' : options.simplify, weights = options.weights == null ? 'equal' : options.weights;
    if (simplify !== 'direct' && simplify !== 'stepwise') return refuse(LADDER, 'bad-option', { option: 'simplify' });
    if (weights !== 'size' && weights !== 'equal') return refuse(LADDER, 'bad-option', { option: 'weights' });
    const cl = clusterOf(model, data, options.cluster);
    if (cl.reason && cl.reason !== 'cluster-not-named') { const { reason, ...extra } = cl; return refuse(LADDER, reason, extra); }
    const steps = [];
    const note = (step, r, extra = {}) => steps.push(r.fit ? { rung: steps.length + 1, step, outcome: 'fitted', ...extra } : { rung: steps.length + 1, step, outcome: r.trigger ? 'failed' : 'refused', reason: r.failed, ...(r.detail ? { detail: r.detail } : {}), ...extra });
    const fitted = (step, f, fittedModel, extra = {}) => {
      const warnings = [];
      if (f.singular) warnings.push('boundary_fit_valid_variance_estimated_as_zero');
      if (f.convergence && f.convergence.startsAgree === false) warnings.push('optimiser_starts_disagree');
      if (steps.length > 1) warnings.push('planned_model_not_fitted_fallback_used');
      return { ok: true, analysis: LADDER, step, rung: steps.length, fit: f, model: fittedModel, steps, n: c.n, clusters: c.clusters, boundary: f.singular === true,
        secondStart: { agree: f.convergence && typeof f.convergence.startsAgree === 'boolean' ? f.convergence.startsAgree : null }, warnings, conventions: CONVENTIONS, ...extra };
    };
    const hasMore = model.random.some(t => slopesOf(t).length);

    if (simplify === 'stepwise' && hasMore) {
      const r = ladder.ladder(model, data);
      for (const s of r.steps || []) steps.push({ rung: steps.length + 1, step: s.rung === 1 ? 'planned' : s.structure === 'intercepts-only' ? 'intercepts-only' : 'simplified', ...(s.rung === 1 ? {} : { structure: s.structure }), outcome: s.outcome, ...(s.reason ? { reason: s.reason } : {}) });
      if (r.ok) return fitted(steps.at(-1).step, r.fit, r.model, { structure: r.structure, dropOrder: r.dropOrder });
      if (r.reason !== 'no-rung-fitted') return refuse(LADDER, r.reason, { steps });
    } else {
      let r = fitOrFail(mixed, model, data); note('planned', r);
      if (r.fit) return fitted('planned', r.fit, model);
      if (!r.trigger) return refuse(LADDER, r.failed, { steps, ...(r.detail ? { detail: r.detail } : {}) });
      const plain = model.random.filter(t => t.intercept !== false).map(t => ({ group: t.group }));
      if (hasMore && plain.length) {
        const m2 = { ...model, random: plain };
        r = fitOrFail(mixed, m2, data); note('intercepts-only', r);
        if (r.fit) return fitted('intercepts-only', r.fit, m2);
        if (!r.trigger) return refuse(LADDER, r.failed, { steps, ...(r.detail ? { detail: r.detail } : {}) });
      }
    }
    // the last step
    const s = cl.reason ? refuse(SUMMARY, cl.reason) : summarise(model, data, cl.names, weights);
    if (!s.ok) {
      const { ok, analysis, reason, ...extra } = s;
      steps.push({ rung: steps.length + 1, step: 'cluster-summary', outcome: 'not-possible', reason });
      return refuse(LADDER, reason, { ...extra, steps });
    }
    steps.push({ rung: steps.length + 1, step: 'cluster-summary', outcome: 'computed' });
    return { ok: true, analysis: LADDER, step: 'cluster-summary', rung: steps.length, summary: s, steps, n: c.n, clusters: c.clusters, boundary: false,
      warnings: ['planned_model_not_fitted_fallback_used'], conventions: CONVENTIONS };
  }

  return Object.freeze({ fallback, clusterSummary });
}
