// Tally engine, results (fits): enzyme inhibition, logistic growth and the Hosmer-Lemeshow check, wired into the
// front door (index.mjs). MIT, Copyright (c) 2026 Daniel Brady. Wiring only: no statistic is computed here. The
// numbers come from ../nls (fitInhibition, compareInhibition, fit 'LOGISTIC', profile, information) and ../glm
// (fit, hosmerLemeshow), each tested against R there (nls/test/batch2.test.mjs, glm/test/hosmer-lemeshow.test.mjs).
//
//   const F = await load();
//   F.inhibition(data, { level })        data: { substrate, inhibitor, rate }, three columns of equal length
//   F.logisticGrowth(data, { level })    data: { time, value }
//   F.hosmerLemeshow(data, { groups })   data: { outcome (0 or 1), predictors: { name: numbers, ... } }
//   F.parallelLine(data, { standard, level })  data: { prep, dose, response }; standard: the label of the standard preparation (required)
//   F.slopeRatio(data, { standard, level })    as above (batch 3; numbers in ../lm/assay.mjs, tested against R in ../lm/test/assay.test.mjs)
//   F.plateau(data, { model, level })    data: { x, y, holder }; model 'linear' or 'quadratic' (ids linearplateau, quadraticplateau)
//
// Refusals { ok: false, analysis, reason }: columns_missing, lengths_differ, missing_values (null, undefined or NaN: refused,
// never dropped), values_not_numbers, bad_level, then the engine's own reason in snake case (inhibition:
// non_positive_substrate, negative_inhibitor, no_inhibitor_levels, no_substrate_levels, too_few_points, no_model_fitted,
// model_not_fitted (any of the four failed to fit: `failed` names them, and no model is called best),
// exact_fit, and per model non_positive_vmax; logistic growth also exact_fit;
// logistic growth: no_residual_df, not_converged, not_identifiable, ...; Hosmer-Lemeshow: outcome_not_0_1,
// one_outcome_only, too_few_rows, fewer_than_3_groups, bad_groups, no_predictors, or the logistic fit's reason, for
// example separation).
// Assays also: needs_two_preparations, no_standard_named, standard_not_in_data, non_positive_dose,
// fewer_than_two_doses_in_a_preparation, no_replicates, no_residual_variance, slope_is_zero, model_not_fitted.
// parallelLine, slopeRatio: the fields of ../lm/assay.mjs (anova or tests, residual, slope, potency, limits, fieller,
//   direction, validity, valid, warnings) plus effect { kind 'ratio', estimate, ci (null when Fieller's g >= 1, with
//   ciReason) }. A failed validity check (valid false, warnings) never hides the numbers.
//
// inhibition: the four models (competitive, uncompetitive, noncompetitive, mixed) fitted to every row together and
//   ranked by AIC. models: one entry each, in rising AIC (models without an answer last): { model, status, reason,
//   parameters: [{ name, estimate, se, wald: [lo, hi] (t), profile: [lo, hi] (null = open or not computed),
//   profileState: [lo, hi] ('value' | 'open' | 'notComputed'), weak }], sigma, df, rss, aic, bic, deltaAic }.
//   best: the model with the lowest AIC. If any model fits the data exactly the whole analysis is refused (exact_fit).
//   weak: the constant is not pinned down by the data (its Wald interval reaches 0); warnings lists 'weak_parameters'
//   when the best model has one, and 'best_within_2_aic' when another model is within 2 AIC units of the best.
// logisticGrowth: y = A / (1 + exp(-k (t - m))): A the plateau (also written K), k the rate (r), m the time of half
//   the plateau (tm). parameters as above, sigma, df, rss, aic, bic.
// hosmerLemeshow: the logistic regression of the outcome on the predictors (maximum likelihood), then the test in
//   `groups` groups (default 10) of fitted risk: test { statistic 'chi2', value, df, p }, groups (formed), requested,
//   table [{ lower, upper, n, observed0, observed1, expected0, expected1 }], coefficients, warnings ('fewer_groups').
import { loadLinalg } from '../linalg/linalg.mjs';
import { loadDist as loadLmDist } from '../lm/boost-dist.mjs';
import { loadDist as loadNlsDist } from '../nls/boost-dist.mjs';
import { createNls } from '../nls/nls.mjs';
import { createGlm } from '../glm/glm.mjs';
import { createLm } from '../lm/lm.mjs';
import { createAssay } from '../lm/assay.mjs';
import { holdersOf, rowUnits, withUnits } from './units.mjs';

const refuse = (analysis, reason, extra = {}) => ({ ok: false, analysis, reason, ...extra });
const snake = s => String(s).replace(/[A-Z]/g, c => '_' + c.toLowerCase()).replace(/-/g, '_');
const isMissing = v => v === null || v === undefined || (typeof v === 'number' && Number.isNaN(v));
const isTable = d => d !== null && typeof d === 'object' && !Array.isArray(d);
const isList = a => Array.isArray(a) || ArrayBuffer.isView(a);

// -> { cols: number[][] } or { reason }
function readColumns(lists) {
  if (lists.some(a => !isList(a))) return { reason: 'columns_missing' };
  const cols = lists.map(a => Array.from(a));
  if (cols.some(c => c.length !== cols[0].length)) return { reason: 'lengths_differ' };
  if (cols.some(c => c.some(isMissing))) return { reason: 'missing_values' };
  if (cols.some(c => c.some(v => typeof v !== 'number' || !Number.isFinite(v)))) return { reason: 'values_not_numbers' };
  return { cols };
}
const levelOf = o => { const l = o && o.level !== undefined && o.level !== null ? o.level : 0.95; return typeof l === 'number' && l > 0 && l < 1 ? l : null; };

export function createFits({ nls, glm: engineGlm, assay, nd }) {
  function parameters(f, weak = []) {
    return f.covNames.map(name => {
      const pr = f.status === 'ok' ? nls.profile(f, name) : null, side = s => (pr && pr[s].state === 'value' ? pr[s].value : null);
      return { name, estimate: f.estimates[name], se: f.se[name], wald: [f.wald[name].lo, f.wald[name].hi], profile: [side('lo'), side('hi')],
        profileState: pr ? [pr.lo.state, pr.hi.state] : ['notComputed', 'notComputed'], weak: weak.includes(name) };
    });
  }

  function inhibition(data, options = {}) {
    const an = 'inhibition';
    if (!isTable(data)) return refuse(an, 'columns_missing');
    const q = readColumns([data.substrate, data.inhibitor, data.rate]);
    if (q.reason) return refuse(an, q.reason);
    const level = levelOf(options); if (level === null) return refuse(an, 'bad_level');
    const [S, I, v] = q.cols, cmp = nls.compareInhibition(S, I, v, { level });
    if (!cmp.fits) return refuse(an, snake(cmp.reason));
    const models = cmp.table.map(r => {
      const f = cmp.fits[r.kind], has = !!(f.se && f.covNames);
      return { model: r.kind, status: cmp.status === 'ok' ? f.status : f.status === 'ok' ? 'notRanked' : f.status, reason: f.reason ? snake(f.reason) : null, parameters: has && cmp.status === 'ok' ? parameters(f, f.weak) : [],
        sigma: has ? f.sigma : null, df: has ? f.df : null, rss: has ? f.rss : null, aic: r.aic, bic: r.bic, deltaAic: r.deltaAic };
    });
    if (cmp.status !== 'ok') return refuse(an, snake(cmp.reason), { n: S.length, models, ...(cmp.failed ? { failed: cmp.failed.map(x => ({ model: x.kind, reason: snake(x.reason) })) } : {}) });
    const best = cmp.best, warnings = [];
    if (best && cmp.fits[best].weak.length) warnings.push('weak_parameters');
    if (best && models.some(m => m.model !== best && m.deltaAic !== null && m.deltaAic < 2)) warnings.push('best_within_2_aic');
    return { ok: true, analysis: an, n: S.length, level, best, caution: cmp.caution ? snake(cmp.caution) : null, models, warnings,
      method: { fit: 'global_least_squares', comparison: 'aic', aic: 'gaussian_likelihood_sigma_counted' } };
  }

  function logisticGrowth(data, options = {}) {
    const an = 'logisticgrowth';
    if (!isTable(data)) return refuse(an, 'columns_missing');
    const q = readColumns([data.time, data.value]);
    if (q.reason) return refuse(an, q.reason);
    const level = levelOf(options); if (level === null) return refuse(an, 'bad_level');
    const [t, y] = q.cols, f = nls.fit('LOGISTIC', t, y, { level });
    if (f.status !== 'ok') return refuse(an, snake(f.reason || 'fit_failed'), { n: t.length });
    const info = nls.information(f);
    // an exact fit: no residual to measure uncertainty from (an exact step fits for every large k), so no SE or interval
    if (info.exact) return refuse(an, 'exact_fit', { n: t.length });
    return { ok: true, analysis: an, n: f.n, level, model: 'A / (1 + exp(-k (x - m)))', parameters: parameters(f), sigma: f.sigma, df: f.df, rss: f.rss,
      aic: info.aic, bic: info.bic, caution: f.caution ? snake(f.caution) : null, validated: f.validated, warnings: [] };
  }

  function hosmerLemeshow(data, options = {}) {
    const an = 'hosmerlemeshow';
    if (!isTable(data)) return refuse(an, 'columns_missing');
    const preds = data.predictors;
    if (preds === null || typeof preds !== 'object' || Array.isArray(preds)) return refuse(an, 'columns_missing');
    const names = Object.keys(preds);
    if (!names.length) return refuse(an, 'no_predictors');
    const q = readColumns([data.outcome, ...names.map(k => preds[k])]);
    if (q.reason) return refuse(an, q.reason);
    const [y, ...xs] = q.cols, g = options.groups ?? 10;
    // the experimental unit of each row (holder or holders, units.mjs) goes to the fit: rows that share a unit are refused
    const u = rowUnits(y.length, null, data, options);
    if (u.reason) return refuse(an, u.reason);
    const U = withUnits(engineGlm, u.units), glm = U.glm, done = r => U.finish(r, an);
    if (y.some(v => v !== 0 && v !== 1)) return refuse(an, 'outcome_not_0_1');
    if (y.length && y.every(v => v === y[0])) return refuse(an, 'one_outcome_only', { n: y.length });
    const cols = { y }, terms = names.map((_, j) => 'x' + (j + 1));   // own column names: a predictor may be called anything
    terms.forEach((k, j) => { cols[k] = xs[j]; });
    let f, h;
    try { f = glm.fit({ family: 'binomial', response: 'y', terms }, cols); if (f.ok) h = glm.hosmerLemeshow(f, { g }); }
    catch (e) { if (e && typeof e.code === 'string' && e.code.startsWith('hl_')) return refuse(an, e.code.slice(3), { n: y.length }); throw e; }
    if (!f.ok) return done(refuse(an, snake(f.reason || 'fit_failed'), { n: y.length }));
    return done({ ok: true, analysis: an, n: f.nUsed, test: { statistic: 'chi2', method: 'hosmer_lemeshow_1980', value: h.statistic, df: h.df, p: h.p },
      groups: h.groups, requested: h.requested, table: h.table, grouping: 'quantiles_type7_unique_right_closed',
      coefficients: f.coefficients.map((b, j) => ({ name: j === 0 ? '(Intercept)' : names[j - 1], estimate: b, se: f.se[j] })), warnings: h.warnings.map(snake) });
  }

  // Parallel-line and slope-ratio assays (../lm/assay.mjs): the same result with the front door's fields added.
  const assayOf = (an, fn, method) => (data, options = {}) => {
    if (!isTable(data)) return refuse(an, 'columns_missing');
    const o = options === null || typeof options !== 'object' ? {} : options;
    const r = assay[fn](data.prep, data.dose, data.response, { standard: o.standard, level: o.level });
    if (r.status !== 'ok') { const { status, reason, ...extra } = r; return refuse(an, snake(reason), extra); }
    const { status, ...rest } = r;
    return { ok: true, analysis: an, ...rest,
      effect: { kind: 'ratio', estimate: r.potency, ci: r.limits, level: r.level, of: ['test', 'standard'], method, ...(r.limits ? {} : { ciReason: r.limitsReason }) },
      design: 'completely_randomised_each_row_one_independent_unit', counts: { total: r.n, unit: 'row_as_given' } };
  };
  const parallelLine = assayOf('parallelline', 'parallelLine', 'fieller_on_log_potency'), slopeRatio = assayOf('sloperatio', 'slopeRatio', 'fieller_on_ratio_of_slopes');

  // Linear-plateau and quadratic-plateau fits (batch 4, catalogue row 10.17; ../nls/models.mjs PLATEAU, tested against R
  // nls there). data: { x, y } and optionally holder or holders, in the data or the options (units.mjs; one label per row:
  // the plot, pot, cage): then each holder must have
  // one x, its y values are averaged and n is the number of holders (unit 'holder_means'); a holder with several x is
  // refused (holder_spans_several_x). options.model 'linear' | 'quadratic' (fixed by the id), level.
  // Result: parameters [{ name, estimate, se, wald }] (a, b, c or a, b, q), derived.joinPoint and derived.plateau
  // { estimate, se, wald, method } (the linear plateau's join point is its parameter c; the others by the delta method
  // from the fit's covariance; Wald limits with t on n - 3 df), sigma, df, rss, aic, bic, levels, levelsOnPlateau.
  // Refusals: no_plateau (the best join point is at or beyond the largest x, or the points lie on a line: joinPoint beside
  // it when the plain quadratic turns beyond the data), too_few_levels, join_not_determined (the data leave the join point free, as with a step between the first two x), exact_fit, no_residual_df, not_converged, not_identifiable. Warnings:
  // join_interval_approximate_often_too_narrow (every fit that states a range for the join point), slope_interval_approximate_often_too_narrow (linear model),
  // plateau_rests_on_one_x_level, join_interval_reaches_beyond_largest_x, other_plateau_model_finds_no_plateau
  // (the other of the two models refuses the same data as no_plateau: the plateau may be an artefact of the model).
  // The function plateau follows its helper plateauCorner.
  //
  // plateauCorner: the linear plateau whose best join point c sits exactly on a measured x (the fitter names it: joinAtMeasuredX). The
  // sum of squares has a corner in c there, so c has no standard error and no interval (reason not_computable, why
  // join_at_measured_x); the fit itself is plain least squares of y on min(x, c) and is returned. a, b and the plateau
  // carry the larger of the two one-sided standard errors: sigma^2 (J'J)^-1 with the points at x = c counted on the
  // plateau (the join just below c) or on the line (just above), which are the two values a fitter started on either
  // side would print; each is found as sigma over the root of what is left of one column after least squares on the
  // other two. sigma on n - 3 df (c is still estimated). A side on which the three columns are not independent is left out.
  function plateauCorner(an, x, y, c, level, unit, counts) {
    const n = x.length, df = n - 3, u = x.map(v => Math.min(v, c)), dot = (p, q) => { let s = 0; for (let i = 0; i < n; i++) s += p[i] * q[i]; return s; };
    if (df < 1) return refuse(an, 'no_residual_df', { n, unit });
    let mu = 0, my = 0; for (let i = 0; i < n; i++) { mu += u[i] / n; my += y[i] / n; }
    let suu = 0, suy = 0, syy = 0; for (let i = 0; i < n; i++) { suu += (u[i] - mu) ** 2; suy += (u[i] - mu) * (y[i] - my); syy += (y[i] - my) ** 2; }
    if (!(suu > 0) || !(syy > 0)) return refuse(an, 'no_plateau', { n, unit });
    const b = suy / suu, a = my - b * mu, plat = a + b * c; let rss = 0; for (let i = 0; i < n; i++) rss += (y[i] - a - b * u[i]) ** 2;
    if (![a, b, plat, rss].every(Number.isFinite) || b === 0) return refuse(an, 'not_computable', { n, unit });
    if (rss <= 1e-18 * syy) return refuse(an, 'exact_fit', { n, unit });
    const sigma = Math.sqrt(rss / df), tc = nd.tInv(1 - (1 - level) / 2, df), one = x.map(() => 1), uc = u.map(v => v - c);
    // what is left of column t (as a share of its length squared) after least squares on p and q; null when p and q, or all three, are not independent
    const left = (t, p, q) => {
      const tt = dot(t, t), pp = dot(p, p), qq = dot(q, q); if (!(tt > 0 && pp > 0 && qq > 0)) return null;
      const r = dot(p, q) / Math.sqrt(pp * qq), tp = dot(t, p) / Math.sqrt(tt * pp), tq = dot(t, q) / Math.sqrt(tt * qq), d = 1 - r * r;
      if (!(d > 1e-10)) return null;
      const share = 1 - (tp * tp - 2 * r * tp * tq + tq * tq) / d;
      return share > 1e-10 ? share * tt : null;
    };
    // rows 0 and 1 of the inverse of the cross-product matrix of three columns (each first divided by its length); null when not independent
    const inverse3 = (p, q, t) => {
      const np = Math.sqrt(dot(p, p)), nq = Math.sqrt(dot(q, q)), nt = Math.sqrt(dot(t, t)); if (!(np > 0 && nq > 0 && nt > 0)) return null;
      const r01 = dot(p, q) / (np * nq), r02 = dot(p, t) / (np * nt), r12 = dot(q, t) / (nq * nt), det = 1 + 2 * r01 * r02 * r12 - r01 * r01 - r02 * r02 - r12 * r12;
      if (!(det > 1e-10)) return null;
      return [[(1 - r12 * r12) / det / (np * np), (r02 * r12 - r01) / det / (np * nq)], [(r02 * r12 - r01) / det / (np * nq), (1 - r02 * r02) / det / (nq * nq)]];
    };
    const sides = [v => v >= c, v => v > c].map(on => {
      // The columns are 1, x - c (below the join) and the side's indicator: with u itself, x on a large offset (1e5 and up) made
      // u and 1 nearly the same column and the standard errors wrong or lost. a = A - b c, A the value at the join in that
      // centred form, so var(a) = var(A) - 2 c cov(A, b) + c^2 var(b), from the inverse of the three columns' cross-products.
      const P = x.map(v => (on(v) ? 1 : 0)), L = P.map(v => 1 - v), lb = left(uc, one, P), lp = left(one, uc, L), inv = inverse3(one, uc, P);
      if (!(lb && lp && inv)) return null;
      const va = inv[0][0] - 2 * c * inv[0][1] + c * c * inv[1][1];
      return va > 0 ? { a: sigma * Math.sqrt(va), b: sigma / Math.sqrt(lb), plateau: sigma / Math.sqrt(lp) } : null;
    }).filter(Boolean);
    const METHOD = 'larger_of_the_two_one_sided_standard_errors';
    const withSe = (estimate, key) => {
      const se = sides.length ? Math.max(...sides.map(s => s[key])) : NaN, lo = estimate - tc * se, hi = estimate + tc * se, ok = Number.isFinite(se) && se > 0 && lo < estimate && estimate < hi;
      return { estimate, se: ok ? se : null, wald: ok ? [lo, hi] : null, method: METHOD, ...(ok ? {} : { reason: 'not_computable' }) };
    };
    const noSe = { se: null, wald: null, reason: 'not_computable', why: 'join_at_measured_x' };
    const lv = [...new Set(x)].sort((p, r) => p - r), xmax = lv[lv.length - 1], onPlateau = lv.filter(v => v >= c).length, warnings = ['join_on_a_measured_x_no_standard_error_for_the_join'];
    if (!(c < xmax)) return refuse(an, 'no_plateau', { n, unit, joinPoint: c });
    if (onPlateau === 1) warnings.push('plateau_rests_on_one_x_level');
    const other = nls.fit('QUADPLAT', x, y, { level });
    if (other.status !== 'ok' && other.reason === 'noPlateau') warnings.push('other_plateau_model_finds_no_plateau');
    const ll = n * (Math.log(2 * Math.PI) + Math.log(rss / n) + 1);   // -2 log likelihood at the fit; 4 parameters with sigma
    return { ok: true, analysis: an, n, unit, counts, level, model: 'a + b x below c, a + b c from c on',
      parameters: [{ name: 'a', ...withSe(a, 'a') }, { name: 'b', ...withSe(b, 'b') }, { name: 'c', estimate: c, ...noSe }],
      derived: { joinPoint: { estimate: c, ...noSe, method: 'parameter_c' }, plateau: withSe(plat, 'plateau') },
      sigma, df, rss, aic: ll + 8, bic: ll + 4 * Math.log(n), levels: lv.length, levelsOnPlateau: onPlateau, largestX: xmax, joinAtMeasuredX: true,
      start: 'best_join_point_over_the_whole_range_then_least_squares', interval: 'wald_t', caution: null, warnings };
  }

  function plateau(data, options = {}) {
    const kind = options.model === 'quadratic' ? 'quadratic' : options.model === 'linear' || options.model === undefined ? 'linear' : null;
    const an = kind === 'quadratic' ? 'quadraticplateau' : 'linearplateau';
    if (kind === null) return refuse('linearplateau', 'bad_model');
    if (!isTable(data)) return refuse(an, 'columns_missing');
    const q = readColumns([data.x, data.y]);
    if (q.reason) return refuse(an, q.reason);
    const level = levelOf(options); if (level === null) return refuse(an, 'bad_level');
    let [x, y] = q.cols, unit = 'values';
    if (!x.length) return refuse(an, 'no_values');
    const counts = { values: x.length };
    if (x.some(v => Math.abs(v) > 1e75) || y.some(v => Math.abs(v) > 1e75)) return refuse(an, 'values_too_large');
    const hq = holdersOf(data, options);
    if (hq.reason) return refuse(an, hq.reason);
    const holder = hq.holders;
    if (holder !== undefined) {
      if (!isList(holder) || holder.length !== x.length) return refuse(an, 'holders_length_differs');
      const by = new Map();
      for (let i = 0; i < x.length; i++) {
        const h = holder[i];
        if (isMissing(h) || h === '') return refuse(an, 'holder_missing');
        const key = typeof h + ':' + String(h), g = by.get(key);
        if (!g) by.set(key, { x: x[i], sum: y[i], n: 1 }); else { if (g.x !== x[i]) return refuse(an, 'holder_spans_several_x', { n: by.size }); g.sum += y[i]; g.n++; }
      }
      x = [...by.values()].map(g => g.x); y = [...by.values()].map(g => g.sum / g.n); unit = 'holder_means'; counts.holders = by.size;
    }
    const n = x.length, name = kind === 'quadratic' ? 'QUADPLAT' : 'LINPLAT';
    const f = nls.fit(name, x, y, { level });
    if (f.status !== 'ok' && f.reason === 'joinAtMeasuredX' && kind === 'linear' && f.detail && Number.isFinite(f.detail.joinPoint)) return plateauCorner(an, x, y, f.detail.joinPoint, level, unit, counts);
    // the fitter's rank_deficient here means the data leave the join point free (for example a step between the first two x)
    if (f.status !== 'ok') return refuse(an, f.reason === 'rankDeficient' ? 'join_not_determined' : snake(f.reason || 'fit_failed'), { n, unit, ...(f.detail && Number.isFinite(f.detail.joinPoint) ? { joinPoint: f.detail.joinPoint } : {}) });
    const info = nls.information(f);
    if (info.exact) return refuse(an, 'exact_fit', { n, unit });
    const tc = nd.tInv(1 - (1 - level) / 2, f.df), est = f.estimates, warnings = [];
    const band = (e, se) => { const lo = e - tc * se, hi = e + tc * se; return Number.isFinite(se) && se > 0 && lo < e && e < hi ? [lo, hi] : null; };
    const delta = (value, grad, method) => {
      let v = 0; for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) v += grad[i] * f.cov[i][j] * grad[j];
      const se = Math.sqrt(v), ok = Number.isFinite(value) && Number.isFinite(se) && se > 0, wald = ok ? band(value, se) : null;
      return { estimate: value, se: ok ? se : null, wald, method, ...(ok && wald ? {} : { reason: 'not_computable' }) };
    };
    let derived;
    if (kind === 'linear') {
      const { a, b, c } = est;
      derived = { joinPoint: delta(c, [0, 0, 1], 'parameter_c'), plateau: delta(a + b * c, [1, c, b], 'delta_method') };
    } else {
      const { a, b, q: qq } = est, c = -b / (2 * qq);
      derived = { joinPoint: delta(c, [0, -1 / (2 * qq), b / (2 * qq * qq)], 'delta_method'), plateau: delta(a - b * b / (4 * qq), [1, c, b * b / (4 * qq * qq)], 'delta_method') };
    }
    if (!Number.isFinite(derived.joinPoint.estimate) || !Number.isFinite(derived.plateau.estimate)) return refuse(an, 'not_computable', { n, unit });
    const lv = [...new Set(x)].sort((p, r) => p - r), xmax = lv[lv.length - 1], join = derived.joinPoint.estimate, onPlateau = lv.filter(v => v >= join).length;
    if (!(join < xmax)) return refuse(an, 'no_plateau', { n, unit, joinPoint: join });
    if (onPlateau === 1) warnings.push('plateau_rests_on_one_x_level');
    if (derived.joinPoint.wald && derived.joinPoint.wald[1] > xmax) warnings.push('join_interval_reaches_beyond_largest_x');
    // Review 1 of batch 5 (row 2): the Wald range of the join point is approximate and often too narrow (a seeded
    // simulation, test/plateau-coverage.test.mjs: a 95% range held the true join in 0.87 to 0.94 of the fits; the linear
    // model's slope b in 0.90 to 0.95). Said on every ordinary fit; never on plateauCorner, which states no range for the join.
    if (derived.joinPoint.wald) warnings.push('join_interval_approximate_often_too_narrow');
    if (kind === 'linear' && f.covNames.includes('b')) warnings.push('slope_interval_approximate_often_too_narrow');
    const other = nls.fit(kind === 'quadratic' ? 'LINPLAT' : 'QUADPLAT', x, y, { level });
    if (other.status !== 'ok' && other.reason === 'noPlateau') warnings.push('other_plateau_model_finds_no_plateau');
    return { ok: true, analysis: an, n: f.n, unit, counts, level,
      model: kind === 'linear' ? 'a + b x below c, a + b c from c on' : 'a + b x + q x^2 below c = -b / (2 q), a - b^2 / (4 q) from c on',
      parameters: f.covNames.map(nm => { const w = band(est[nm], f.se[nm]); return { name: nm, estimate: est[nm], se: w ? f.se[nm] : null, wald: w, ...(w ? {} : { reason: 'not_computable' }) }; }),
      derived, sigma: f.sigma, df: f.df, rss: f.rss, aic: info.aic, bic: info.bic, levels: lv.length, levelsOnPlateau: onPlateau, largestX: xmax,
      start: 'best_join_point_over_the_whole_range_then_least_squares', interval: 'wald_t', caution: f.caution ? snake(f.caution) : null, warnings };
  }

  return { inhibition, logisticGrowth, hosmerLemeshow, parallelLine, slopeRatio, plateau, ANALYSES: ['inhibition', 'logisticgrowth', 'hosmerlemeshow', 'parallelline', 'sloperatio', 'linearplateau', 'quadraticplateau'] };
}

let pending = null;
// load({ linalgBytes, distBytes }): in a browser pass the bytes, as the other parts take them.
export function load(options = {}) {
  if (!pending) pending = (async () => {
    const wasm = new URL('../linalg/pkg/tally_linalg.wasm', import.meta.url);
    const inNode = typeof process !== 'undefined' && !!(process.versions && process.versions.node);
    const wasmSource = options.linalgBytes || (inNode ? import('node:fs').then(fs => fs.readFileSync(wasm)) : wasm);
    const [la, dist, nd] = await Promise.all([loadLinalg(wasmSource), loadLmDist(options.distBytes), loadNlsDist(options.distBytes)]);
    return createFits({ nls: createNls({ la, tInv: nd.tInv, fInv: nd.fInv }), glm: createGlm({ la, dist }), assay: createAssay({ lm: createLm({ la, dist }), dist }), nd });
  })().catch(e => { pending = null; throw e; });
  return pending;
}
