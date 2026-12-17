// Random-slopes simplification ladder, catalogue 7.7. MIT, Copyright (c) 2026 Daniel Brady.
// Built on the linear mixed model (mixed.mjs); nothing here fits anything itself.
//
// The rule, fixed before the data are seen (Barr, Levy, Scheepers and Tily 2013, J Mem Lang 68:255: keep the random
// structure the design justifies, and simplify only when the model cannot be fitted; Matuschek, Kliegl, Vasishth,
// Baayen and Bates 2017, J Mem Lang 94:305 for the order of simplification):
//   rung 1  the planned ("maximal") random structure;
//   rung 2  the same effects with every correlation between them removed;
//   then    one slope removed at a time, the smallest first, down to random intercepts only.
// A rung is left ONLY when its fit fails: no convergence, a random term the data cannot identify, too many random
// columns, or an estimate that is not a finite number. A boundary (singular) fit is a valid fit and is kept: the
// ladder never moves on a variance estimated as zero, and never looks at a P value or an information criterion.
//
// Centring. A model without correlations is a different model when a covariate's zero point moves (the correlation
// that was removed is what absorbed the move), so below rung 1 every slope covariate is centred at its mean in the
// random part (Barr et al. 2013 remove correlations only under centred, deviation coding). The fixed effects keep the
// caller's columns, so their coefficients mean what they meant; result.centred names the means and the columns used.
// Centring is applied only in a term the plan has WITH correlations and its own intercept (see centredTerm).
// The planned model itself (rung 1) is fitted exactly as planned (a plan that already has no correlations therefore
// depends on the covariate's zero, and carries a warning). A slope in a term with no intercept of its own is NOT
// centred: there the centred model would not be nested in the plan. To use the model of a lower rung again, pass
// result.centred back: fixedLrt(result.model, data, drop, { centred: result.centred }).
//
// "Smallest slope": a failed fit gives no estimates, so each slope is fitted alone (the planned random intercepts plus
// that one slope, centred, no correlation) and its size is the SD of the slope times the SD of its covariate, which is
// in the units of the response and so can be compared between covariates. A slope whose single-slope fit fails goes
// first; slopes with no measure, and ties, go in the reverse of the planned order.
// Slopes are numeric columns: a factor as a random slope must be given as its 0/1 or contrast columns.
//
//   const lad = createSlopesLadder({ mixed });           // mixed = createMixed({ la, dist })
//   lad.ladder(model, data)        { ok, analysis: 'mixed-slopes-ladder', rung, structure, fit, model, steps, ... }
//   lad.fixedLrt(model, data, drop) likelihood-ratio test of fixed terms: both models refitted by ML
//   lad.sensitivity(model, data, { alpha })  Matuschek-style backward selection of the random structure by
//                                  likelihood-ratio tests (alpha 0.2, their value); a sensitivity analysis only,
//                                  never the primary result
// Bad input gives { ok: false, analysis, reason }; nothing here throws or returns NaN.

const LADDER = 'mixed-slopes-ladder', LRT = 'mixed-fixed-lrt', SELECT = 'mixed-random-selection';
// Fit failures: the refusals of mixed.mjs that depend on the random structure. Its other refusals (one-level,
// too-few-rows, fixed-columns-nearly-collinear, duplicate-random-term, response-constant, a result outside the number
// range) are about the data or the plan, and a simpler random structure would not cure them.
const TRIGGERS = new Set(['no-convergence', 'random-term-not-identified', 'too-many-random-columns', 'too-few-rows-per-level']);
const CONVENTIONS = Object.freeze({
  trigger: 'a rung is left only when its fit fails (no convergence, a random term the data cannot identify, too many random columns, an estimate that is not finite); never on a boundary fit, a P value or an information criterion',
  order: 'planned structure, then no correlations, then one slope removed at a time (smallest first), then random intercepts only',
  smallest: 'SD of the slope from the model with that slope alone, times the SD of its covariate (divisor n); ties and slopes with no measure leave in the reverse of the planned order',
  centring: 'below the planned model every slope covariate in a term planned with correlations and its own intercept is centred at its mean in the random part, so the result does not depend on where the covariate has its zero; the planned model is fitted as planned',
  boundary: 'a variance estimated as zero is a valid result and stays in the model',
});

const refuse = (analysis, reason, extra = {}) => ({ ok: false, analysis, reason, ...extra });
const groupsOf = t => [].concat(t.group);
const slopesOf = t => (Array.isArray(t.slopes) ? t.slopes : []);
const isMissing = v => v === null || v === undefined || v === '' || (typeof v === 'number' && !Number.isFinite(v));

// Checks the model and the data before any fit. Returns null when sound, else a refusal reason.
export function checkInput(model, data) {
  if (!model || typeof model !== 'object' || typeof model.response !== 'string' || (model.terms != null && !Array.isArray(model.terms))) return { reason: 'bad-model' };
  if (!Array.isArray(model.random) || !model.random.length) return { reason: 'no-random-term' };
  for (const t of model.random) {
    if (!t || typeof t !== 'object' || t.group == null || groupsOf(t).some(g => typeof g !== 'string') || (t.slopes != null && !Array.isArray(t.slopes))) return { reason: 'bad-model' };
    if (t.intercept === false && !slopesOf(t).length) return { reason: 'bad-model' };
  }
  if (!data || typeof data !== 'object') return { reason: 'bad-data' };
  const fixedVars = [...new Set((model.terms || []).flatMap(t => (typeof t === 'string' ? t.split(':') : [null])))];
  if (fixedVars.includes(null)) return { reason: 'bad-model' };
  const slopeVars = [...new Set(model.random.flatMap(slopesOf))], groupVars = [...new Set(model.random.flatMap(groupsOf))];
  const used = [...new Set([model.response, ...fixedVars, ...slopeVars, ...groupVars])];
  const n = Array.isArray(data[model.response]) ? data[model.response].length : -1;
  for (const name of used) if (!Array.isArray(data[name]) || data[name].length !== n) return { reason: 'missing-column', column: name };
  for (const name of used) { const row = data[name].findIndex(isMissing); if (row >= 0) return { reason: 'missing-values', column: name, row }; }
  for (const name of used) if (data[name].some(v => !['string', 'number', 'boolean'].includes(typeof v))) return { reason: 'bad-data', column: name };
  if (data[model.response].some(v => typeof v !== 'number')) return { reason: 'response-not-numeric' };
  for (const name of slopeVars) if (data[name].some(v => typeof v !== 'number')) return { reason: 'slope-not-numeric', column: name };
  if (n < (model.terms || []).length + 3) return { reason: 'too-few-values', n };
  if (data[model.response].every(v => v === data[model.response][0])) return { reason: 'response-constant' };
  const clusters = model.random.map(t => {
    const gs = groupsOf(t), seen = new Set();
    for (let i = 0; i < n; i++) seen.add(gs.map(g => String(data[g][i])).join('\u0000')); // levels as the fitter keys them: 1 and '1' are one level
    return { group: gs.join(':'), levels: seen.size };
  });
  const few = clusters.find(c => c.levels < 2);
  if (few) return { reason: 'too-few-clusters', group: few.group, levels: few.levels };
  return { reason: null, n, clusters: clusters.filter((c, i) => clusters.findIndex(d => d.group === c.group) === i) };
}

const popSd = x => { const m = x.reduce((a, v) => a + v, 0) / x.length; return Math.sqrt(x.reduce((a, v) => a + (v - m) * (v - m), 0) / x.length); };
const finiteFit = f => [f.coefficients, f.se].every(a => a.every(v => v === null || Number.isFinite(v))) && Number.isFinite(f.criterion) && Number.isFinite(f.sigma2);

// One fit, never a throw: { fit } on success, { failed: reason, trigger } otherwise. `trigger` says whether the
// failure is one that moves a ladder down (a fit failure), as opposed to a refusal of the data.
export function fitOrFail(mixed, model, data) {
  let f;
  try { f = mixed.fit(model, data); } catch (e) { return { failed: 'bad-input', trigger: false, detail: String(e && e.message || e) }; }
  if (!f || f.ok !== true) return { failed: (f && f.reason) || 'no-convergence', trigger: TRIGGERS.has((f && f.reason) || 'no-convergence') };
  if (!finiteFit(f)) return { failed: 'estimate-not-finite', trigger: true };
  return { fit: f };
}

export function createSlopesLadder({ mixed } = {}) {
  if (!mixed || typeof mixed.fit !== 'function') throw new Error('createSlopesLadder needs the mixed model: createSlopesLadder({ mixed })');
  const tryFit = (model, data) => fitOrFail(mixed, model, data);
  // every planned slope, in planned order
  const slopeList = random => random.flatMap((t, k) => slopesOf(t).map(s => ({ term: k, slope: s, group: groupsOf(t).join(':') })));
  const slopeKey = s => s.term + '\u0000' + s.slope;
  const labelOf = (s, all) => (all.filter(o => o.slope === s.slope).length > 1 ? `${s.slope}@${s.group}` : s.slope);
  const hasCorrelation = random => random.some(t => (t.covariance == null || t.covariance === 'unstructured') && slopesOf(t).length + (t.intercept === false ? 0 : 1) > 1);
  // A slope is centred only in a term the plan has with correlations and with its own intercept: there, and only
  // there, removing the correlations on centred columns gives a model nested in the plan. A term with no intercept
  // of its own, and a term the plan already has without correlations, keep the caller's columns at every rung.
  const centredTerm = t => t.intercept !== false && t.covariance !== 'diagonal';
  // Does a fitted random structure depend on where a covariate has its zero? It does when a slope sits on the
  // caller's own column anywhere but in a correlated term with its own intercept (`centredCols`: the centred columns).
  const dependsOnZero = (random, centredCols) => random.some(t => slopesOf(t).some(col => !centredCols.has(col) && !(t.intercept !== false && t.covariance !== 'diagonal')));
  // Centred copies of the slope covariates, under column names the data do not use.
  function centre(model, data) {
    const out = { ...data }, map = {}, info = {};
    for (const v of new Set(model.random.filter(centredTerm).flatMap(slopesOf))) {
      let name = v + ' (centred)'; while (name in data) name += ' ';
      // the mean by differences from the first value, so a covariate far from zero keeps its digits
      const x0 = data[v][0], mean = x0 + data[v].reduce((a, x) => a + (x - x0), 0) / data[v].length;
      out[name] = data[v].map(x => x - mean); map[v] = name; info[v] = { mean, column: name };
    }
    return { data: out, map, info };
  }
  // the column a slope is fitted on below rung 1: centred only where the term has its own intercept
  const colOf = (t, s, cm) => (centredTerm(t) ? cm[s] : s);
  // every term without correlations, slopes on their centred columns (cm: name -> centred name)
  const diagonal = (random, cm) => random.map(t => ({ ...t, covariance: 'diagonal', ...(t.slopes ? { slopes: slopesOf(t).map(s => colOf(t, s, cm)) } : {}) }));
  // the planned terms without the slopes in `gone` (a set of slopeKey); a term left with nothing is removed
  const without = (random, gone, cm) => random.map((t, k) => ({ ...t, covariance: 'diagonal', slopes: slopesOf(t).filter(s => !gone.has(slopeKey({ term: k, slope: s }))).map(s => colOf(t, s, cm)) }))
    .filter(t => t.intercept !== false || t.slopes.length).map(t => { if (t.slopes.length) return t; const { slopes, ...rest } = t; return rest; });
  const nameOf = (random, droppedLabels, first) => (!slopeList(random).length ? 'intercepts-only' : droppedLabels.length ? 'dropped:' + droppedLabels.join(',') : first);

  // The size of one slope in a fit whose terms are diagonal: SD of the slope times SD of its covariate.
  function slopeSize(fit, s, data, col) {
    const v = fit.varcomp.find(c => c.group.join(':') === s.group && c.effects.length === 1 && c.effects[0] === col)
      || fit.varcomp.find(c => c.group.join(':') === s.group && c.effects.includes(col));
    if (!v) return null;
    const j = v.effects.indexOf(col), size = Math.sqrt(Math.max(0, v.cov[j][j])) * popSd(data[s.slope]);
    return Number.isFinite(size) ? size : null;
  }
  // Order in which slopes leave when no fit is at hand: each slope fitted alone.
  function orderByAlone(model, cen, all) {
    const out = all.map((s, i) => {
      const alone = without(model.random, new Set(all.filter(o => o !== s).map(slopeKey)), cen.map);
      const r = tryFit({ ...model, random: alone }, cen.data);
      const measure = r.fit ? slopeSize(r.fit, s, cen.data, colOf(model.random[s.term], s.slope, cen.map)) : null;
      return { ...s, label: labelOf(s, all), measure, source: measure === null ? 'planned-order' : 'single-slope-fit', planned: i };
    });
    // no measure first (reverse planned order), then by size, smallest first
    return out.sort((a, b) => (a.measure === null) !== (b.measure === null) ? (a.measure === null ? -1 : 1) : a.measure === null ? b.planned - a.planned : a.measure - b.measure || b.planned - a.planned);
  }
  const publicOrder = order => order.map(o => ({ term: o.term, group: o.group, slope: o.label, measure: o.measure, source: o.source }));

  function ladder(model, data) {
    const c = checkInput(model, data);
    if (c.reason) { const { reason, ...extra } = c; return refuse(LADDER, reason, extra); }
    const all = slopeList(model.random), steps = [], cen = centre(model, data);
    let order = null;
    const attempt = (structure, random, d = cen.data) => {
      const fitted = { ...model, random }, r = tryFit(fitted, d);
      steps.push(r.fit ? { rung: steps.length + 1, structure, outcome: 'fitted' } : { rung: steps.length + 1, structure, outcome: r.trigger ? 'failed' : 'refused', reason: r.failed, ...(r.detail ? { detail: r.detail } : {}) });
      return { ...r, fitted, structure };
    };
    const done = r => {
      const f = r.fit, warnings = [];
      if (f.singular) warnings.push('boundary_fit_valid_variance_estimated_as_zero');
      if (f.convergence && f.convergence.startsAgree === false) warnings.push('optimiser_starts_disagree');
      if (steps.length > 1) warnings.push('planned_random_structure_not_fitted_simpler_one_used');
      if (dependsOnZero(r.fitted.random, new Set(Object.values(cen.map)))) warnings.push('planned_model_without_correlations_depends_on_covariate_zero');
      return {
        ok: true, analysis: LADDER, rung: steps.length, structure: r.structure, fit: f, model: r.fitted, steps, n: c.n, clusters: c.clusters,
        boundary: f.singular === true, secondStart: { agree: f.convergence && typeof f.convergence.startsAgree === 'boolean' ? f.convergence.startsAgree : null },
        dropOrder: order ? publicOrder(order) : [], centred: steps.length > 1 ? cen.info : {}, warnings, conventions: CONVENTIONS,
      };
    };
    const stop = r => refuse(LADDER, r.failed, { steps, ...(r.detail ? { detail: r.detail } : {}) });

    let r = attempt(nameOf(model.random, [], 'maximal'), model.random, data);
    if (r.fit) return done(r);
    if (!r.trigger) return stop(r);
    if (hasCorrelation(model.random)) {
      r = attempt('no-correlations', diagonal(model.random, cen.map));
      if (r.fit) return done(r);
      if (!r.trigger) return stop(r);
    }
    if (all.length) {
      order = orderByAlone(model, cen, all);
      const gone = new Set(), labels = [];
      for (const s of order) {
        gone.add(slopeKey(s)); labels.push(s.label);
        const random = without(model.random, gone, cen.map);
        if (!random.length) break; // a plan with no random intercept has no rung below its last slope
        r = attempt(nameOf(random, labels, 'maximal'), random);
        if (r.fit) return done(r);
        if (!r.trigger) return stop(r);
      }
    }
    return refuse(LADDER, 'no-rung-fitted', { steps, dropOrder: order ? publicOrder(order) : [] });
  }

  // The centred columns of an earlier result, rebuilt: { name: { mean, column } } -> data with those columns.
  function withCentred(data, centred) {
    if (centred == null) return data;
    if (typeof centred !== 'object' || Array.isArray(centred) || !data || typeof data !== 'object') return null;
    const out = { ...data };
    for (const [v, c] of Object.entries(centred)) {
      if (!c || typeof c.column !== 'string' || typeof c.mean !== 'number' || !Number.isFinite(c.mean) || !Array.isArray(data[v]) || data[v].some(x => typeof x !== 'number')) return null;
      out[c.column] = data[v].map(x => x - c.mean);
    }
    return out;
  }

  function fixedLrt(model, data0, drop, options) {
    if (options != null && (typeof options !== 'object' || Array.isArray(options))) return refuse(LRT, 'bad-option');
    const data = withCentred(data0, options == null ? null : options.centred);
    if (data === null) return refuse(LRT, 'bad-option', { option: 'centred' });
    const c = checkInput(model, data);
    if (c.reason) { const { reason, ...extra } = c; return refuse(LRT, reason, extra); }
    if (!Array.isArray(drop) || !drop.length) return refuse(LRT, 'no-term-to-test');
    const terms = model.terms || [];
    if (drop.some(t => !terms.includes(t))) return refuse(LRT, 'term-not-in-model');
    const kept = terms.filter(t => !drop.includes(t));
    // marginality: a term cannot be tested while an interaction that contains it stays in the model
    const inside = drop.find(t => kept.some(k => k !== t && t.split(':').every(v => k.split(':').includes(v))));
    if (inside) return refuse(LRT, 'term-in-interaction', { term: inside });
    const big = tryFit({ ...model, method: 'ML' }, data), small = tryFit({ ...model, terms: kept, method: 'ML' }, data);
    if (!big.fit || !small.fit) return refuse(LRT, 'fit-failed', { model: !big.fit ? 'with the terms' : 'without the terms', detail: (!big.fit ? big : small).failed });
    let t;
    try { t = mixed.compare(small.fit, big.fit); } catch (e) { return refuse(LRT, 'fit-failed', { detail: String(e && e.message || e) }); }
    if (!t.ok) return refuse(LRT, t.reason);
    if (![t.chi2, t.p].every(Number.isFinite)) return refuse(LRT, 'estimate-not-finite');
    return { ok: true, analysis: LRT, method: 'ML', dropped: drop.slice(), chi2: t.chi2, df: t.df, p: t.p, logLik: { without: small.fit.logLik, with: big.fit.logLik }, n: c.n, clusters: c.clusters,
      conventions: { fits: 'both models refitted by maximum likelihood (a restricted likelihood cannot compare fixed effects)', reference: 'chi-square with df = the number of coefficients removed' } };
  }

  function sensitivity(model, data, options) {
    const c = checkInput(model, data);
    if (c.reason) { const { reason, ...extra } = c; return refuse(SELECT, reason, extra); }
    if (options != null && (typeof options !== 'object' || Array.isArray(options))) return refuse(SELECT, 'bad-option');
    const alpha = options == null || options.alpha == null ? 0.2 : options.alpha;
    if (!(typeof alpha === 'number' && alpha > 0 && alpha < 1)) return refuse(SELECT, 'bad-alpha');
    const all = slopeList(model.random), steps = [], cen = centre(model, data), ml = (random, d = cen.data) => tryFit({ ...model, random, method: 'ML' }, d);
    // The start is the planned structure, exactly as planned; every later model is nested in it (see centredTerm).
    const planCorr = hasCorrelation(model.random);
    let curRandom = model.random, curName = nameOf(model.random, [], planCorr ? 'maximal' : 'no-correlations');
    let cur = ml(curRandom, data);
    if (!cur.fit) return refuse(SELECT, 'fit-failed', { structure: curName, planned: true, detail: cur.failed });
    // one step: is the simpler structure as good as the current one? yes when P > alpha
    const step = (name, random) => {
      const cand = ml(random);
      if (!cand.fit) return { failed: cand.failed };
      // the simpler model cannot fit better than the one it is nested in: if it does, the two are not nested
      if (cand.fit.criterion < cur.fit.criterion - 1e-6 * (1 + Math.abs(cur.fit.criterion))) return { failed: 'not-nested', notNested: true };
      let t; try { t = mixed.compare(cand.fit, cur.fit); } catch (e) { return { failed: String(e && e.message || e) }; }
      if (!t.ok || ![t.chi2, t.p].every(Number.isFinite)) return { failed: t.reason || 'estimate-not-finite' };
      const simplified = t.p > alpha;
      steps.push({ from: curName, to: name, chi2: t.chi2, df: t.df, p: t.p, simplified });
      if (simplified) { cur = cand; curRandom = random; curName = name; }
      return { simplified };
    };
    let go = true;
    if (planCorr) {
      const s = step('no-correlations', diagonal(model.random, cen.map));
      if (s.failed) return refuse(SELECT, s.notNested ? 'not-nested' : 'fit-failed', { structure: 'no-correlations', detail: s.failed, steps });
      go = s.simplified;
    }
    const gone = new Set(), labels = [];
    while (go) {
      const left = all.filter(s => !gone.has(slopeKey(s)));
      if (!left.length) break;
      const sized = left.map(s => ({ s, size: slopeSize(cur.fit, s, cen.data, colOf(model.random[s.term], s.slope, cen.map)), planned: all.indexOf(s) })).sort((a, b) => (a.size ?? -1) - (b.size ?? -1) || b.planned - a.planned);
      const next = sized[0].s, trial = new Set(gone); trial.add(slopeKey(next));
      const random = without(model.random, trial, cen.map);
      if (!random.length) break;
      const name = nameOf(random, [...labels, labelOf(next, all)], 'maximal');
      const s = step(name, random);
      if (s.failed) return refuse(SELECT, s.notNested ? 'not-nested' : 'fit-failed', { structure: name, detail: s.failed, steps });
      if (!s.simplified) break;
      gone.add(slopeKey(next)); labels.push(labelOf(next, all));
    }
    return { ok: true, analysis: SELECT, role: 'sensitivity-only', alpha, selected: curName, model: { ...model, random: curRandom }, centred: cen.info, steps,
      warnings: dependsOnZero(model.random, new Set()) || dependsOnZero(curRandom, new Set(Object.values(cen.map))) ? ['planned_model_without_correlations_depends_on_covariate_zero'] : [], n: c.n, clusters: c.clusters,
      conventions: { method: 'backward selection by likelihood-ratio tests of maximum-likelihood fits, stopping at the first step that is significant at alpha (Matuschek et al. 2017)', role: 'a sensitivity analysis fixed in advance; the primary result is the planned model or the rung of the ladder', pValues: 'tests of variances lie on a boundary, so each P value is conservative' } };
  }

  return Object.freeze({ ladder, fixedLrt, sensitivity });
}
