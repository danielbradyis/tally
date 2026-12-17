// Tally engine, results: linear mixed models for two tester patterns (choice-map.md, "Mixed model" table).
// MIT, Copyright (c) 2026 Daniel Brady. Clean-room. Keys, numbers and reason codes only; no visible words.
//
//   growth(data, options)    a course over time: the same subjects measured at several times, group x time,
//                            random intercept and slope over time per subject (intercept only with two times,
//                            time labels that are not numbers, a slope model that cannot be fitted, or `slope: false`)
//   holders(data, options)   subjects that share holders (vial, cage): the group effect with the holder as
//                            a random intercept
//
// Both are fitted by REML on engine/mixed (mixed.mjs); every test of fixed effects is Kenward-Roger by
// default (TA-E-6), Satterthwaite only where Kenward-Roger fails, and the object then says so
// (`method`, `fallback`). Estimated marginal means are at the mean of each covariate over the rows used
// (as emmeans), with the Kenward-Roger adjusted covariance and df. A variance estimated at zero stays in
// the model and is named (`zeroVariance`, `singular`, check `variance_at_zero`). Variance limits are the
// profile limits of the REML criterion (mixed.profile). The residual check is Shapiro-Wilk on the
// conditional residuals (observed minus fixed part minus the BLUPs), information only (TA-R-5).
// With `log` the model is fitted on natural logs: means are geometric, effects are ratios.
// Conventions as welch and welchAnova in results.mjs (README.md, "Every result object").
import { load as loadResults, pDisplay, resultClass, sortLevels } from './results.mjs';
import { loadLinalg } from '../linalg/linalg.mjs';
import { loadDist } from '../lm/boost-dist.mjs';
import { designMatrix } from '../lm/lm.mjs';
import { createMixed } from '../mixed/mixed.mjs';

const ALPHA = 0.05, LEVEL = 0.95;
const sum = a => a.reduce((s, v) => s + v, 0);
const mean = a => sum(a) / a.length;
const variance = a => { const m = mean(a); return sum(a.map(v => (v - m) * (v - m))) / (a.length - 1); };
const median = a => { const s = [...a].sort((x, y) => x - y), h = s.length >> 1; return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2; };
const refuse = (analysis, reason, extra = {}) => ({ ok: false, analysis, reason, ...extra });
const broad = c => (/^C[123]$|C0_difference/.test(c) ? 'difference' : /^C[45]$|C0_inconclusive/.test(c) ? 'inconclusive' : c);
const isNum = v => typeof v === 'number' && Number.isFinite(v);
const blank = v => v === null || v === undefined || v === '' || (typeof v === 'number' && Number.isNaN(v));
const keyOf = v => String(v);
// Levels in the order given, or sorted (numerically when every label is a number).
function levelsOf(keys, given) {
  if (Array.isArray(given)) { const g = given.map(keyOf); return new Set(g).size === g.length ? g : null; } // a repeated label: refused by the caller
  const set = [...new Set(keys)];
  return sortLevels(set);   // number labels by value, the one rule of units.mjs
}

export function createMixedResults({ mixed, dist, Stats, holm }) {
  const tInv = p => df => dist.tInv(p, df);
  const q975 = tInv(1 - (1 - LEVEL) / 2);

  // Shared checks of the columns. cols: the label columns that must be complete; covariates: numbers.
  function columns(A, data, o, labelCols) {
    const cov = Array.isArray(o.covariates) ? o.covariates : o.covariates == null ? [] : null;
    if (!data || typeof data !== 'object' || cov === null || typeof o.response !== 'string') return { bad: refuse(A, 'bad_columns') };
    const names = [o.response, ...labelCols, ...cov];
    if (!names.every(k => typeof k === 'string' && Array.isArray(data[k])) || new Set(names).size !== names.length) return { bad: refuse(A, 'bad_columns') };
    const n = data[o.response].length;
    if (!names.every(k => data[k].length === n)) return { bad: refuse(A, 'columns_differ_in_length') };
    // A blank reading is a missing reading: its row is left out and counted. Anything else must be a number.
    const y = data[o.response];
    if (y.some(v => !blank(v) && !isNum(v))) return { bad: refuse(A, 'values_not_numbers') };
    const rows = y.map((_, i) => i).filter(i => !blank(y[i]));
    if (rows.some(i => labelCols.some(c => blank(data[c][i])))) return { bad: refuse(A, 'missing_values') };
    if (rows.some(i => cov.some(c => !isNum(data[c][i])))) return { bad: refuse(A, 'missing_values') };
    if (o.log && rows.some(i => y[i] <= 0)) return { bad: refuse(A, 'log_needs_positive_values') };
    if (o.df != null && o.df !== 'kenward-roger' && o.df !== 'satterthwaite') return { bad: refuse(A, 'bad_df_method') };
    return { rows, cov, missingReadings: n - rows.length };
  }

  // Fit, the reference grid and contrasts on one fitted model.
  function fitModel(A, model, cols, gridSpec, dfMethod) {
    let fit;
    try { fit = mixed.fit(model, cols); } catch (e) { return { bad: refuse(A, 'model_not_fitted', { engineReason: 'bad_input' }) }; }
    if (!fit.ok) return { bad: refuse(A, 'model_not_fitted', { engineReason: fit.reason }) };
    // Design rows of the grid, from the same design-matrix code with the same declared levels.
    const grid = { y: gridSpec.map(() => 0) };
    for (const k of Object.keys(gridSpec[0])) grid[k] = gridSpec.map(g => g[k]);
    const gd = designMatrix({ response: 'y', terms: model.terms, factors: model.factors }, grid);
    if (gd.names.join('|') !== fit.names.join('|')) return { bad: refuse(A, 'model_not_fitted', { engineReason: 'grid_mismatch' }) };
    const b = fit.coefficients;
    const est = w => { let s = 0; w.forEach((v, j) => { if (v !== 0) s += v * b[j]; }); return s; };
    const quad = (w, V) => { let s = 0; w.forEach((a, i) => { if (a !== 0) w.forEach((c, j) => { if (c !== 0) s += a * V[i][j] * c; }); }); return s; };
    const opts = dfMethod ? { df: dfMethod } : {};
    // One linear function: estimate, SE (adjusted with Kenward-Roger), df, interval and P.
    function one(w) {
      const r = mixed.test(fit, [w], opts);
      const e = est(w);
      if (!r.ok) return { estimate: e, reason: r.reason, kenwardRoger: r.kenwardRoger, satterthwaite: r.satterthwaite, p: NaN };
      const se = Math.sqrt(quad(w, r.method === 'kenward-roger' ? fit.vcovAdj : fit.vcov)), half = q975(r.ddf) * se;
      return { estimate: e, se, df: r.ddf, t: Math.sign(e) * Math.sqrt(r.F), p: r.p, ci: [e - half, e + half], method: r.method, fallback: r.fallback };
    }
    function joint(W) {
      const r = mixed.test(fit, W, opts);
      if (!r.ok) return { statistic: 'F', reason: r.reason, kenwardRoger: r.kenwardRoger, satterthwaite: r.satterthwaite, p: NaN };
      return { statistic: 'F', value: r.F, df: [r.ndf, r.ddf], scale: r.scale, method: r.method, fallback: r.fallback, sided: 'two', alpha: ALPHA, ...pDisplay(r.p) };
    }
    return { fit, X: gd.X, one, joint };
  }

  // Variance components with profile limits; a variance at zero is named. A limit the engine marks as not to be trusted (`caution`,
  // `limitsCaution`: the intercept of a term whose slope covariate was centred, up to 12% off lme4; review of mixed-offset, second
  // look row 9) is not given: limits null, reason 'limits_unsteady' on that component. The estimate stays.
  function components(fit, names) {
    let prof = null;
    try { prof = mixed.profile(fit, { level: LEVEL }); } catch { prof = null; }
    const out = [];
    const limitsOf = p => {
      if (!p) return { limits: null, reason: 'profile_failed' };
      if (p.caution || p.limitsCaution) return { limits: null, reason: 'limits_unsteady' };
      // A limit the engine could not find (`lowerNotFound`, `upperNotFound`: no inner fit of the profile settled) or
      // could not hold as a number is NaN there and is never passed on as a limit (second look F2): limits null and a
      // reason, for every row. An upper limit of Infinity with `upperUnbounded` is a result and stays.
      if (p.outsideNumberRange) return { limits: null, reason: 'limit_outside_number_range' };
      if (p.lowerNotFound || p.upperNotFound || [p.lower, p.upper, p.sdLower, p.sdUpper].some(v => typeof v !== 'number' || Number.isNaN(v))) return { limits: null, reason: 'limit_not_found' };
      return { lower: p.lower, upper: p.upper, sdLower: p.sdLower, sdUpper: p.sdUpper, lowerAtZero: p.lowerAtZero, upperUnbounded: p.upperUnbounded, limits: 'profile_reml' };
    };
    fit.varcomp.forEach((vc, k) => vc.effects.forEach((eff, a) => {
      const p = prof && prof.find(r => r.term === k && r.effect === eff);
      out.push({ term: names[k], effect: eff === '(Intercept)' ? 'intercept' : 'slope', variance: vc.cov[a][a], sd: vc.sd[a], zeroVariance: vc.zeroVariance[a],
        ...limitsOf(p) });
    }));
    const pr = prof && prof.find(r => r.term === null);
    out.push({ term: 'residual', effect: null, variance: fit.sigma2, sd: fit.sigma, zeroVariance: false,
      ...limitsOf(pr) });
    const correlations = fit.varcomp.filter(vc => vc.effects.length === 2).map(vc => ({ term: names[vc.term], between: ['intercept', 'slope'], estimate: vc.corr[0][1], ci: null, reason: 'interval_not_built' }));
    return { varianceComponents: out, correlations, zeroVariance: out.filter(c => c.zeroVariance).map(c => c.term + (c.effect === 'slope' ? ':slope' : '')) };
  }

  function checksOf(fit, comps, extra = []) {
    const res = fit.residuals.map(r => r / fit.sigma), sw = Stats.shapiroWilk(res);
    const shape = sw.ok
      ? { id: 'residual_shape', method: 'shapiro_wilk', ruleNote: 'not_yet_validated', on: 'conditional_residuals', statistic: 'W', value: sw.W, p: sw.p, threshold: ALPHA, outcome: sw.state, n: res.length, switchesTest: false }
      : { id: 'residual_shape', method: 'shapiro_wilk', ruleNote: 'not_yet_validated', on: 'conditional_residuals', outcome: 'not_computable', reason: sw.status || 'not_computable', n: res.length, switchesTest: false };
    return [shape,
      { id: 'variance_at_zero', on: 'random_effects', terms: comps.zeroVariance, singular: fit.singular, outcome: comps.zeroVariance.length ? 'zero_variance_kept_in_model' : fit.singular ? 'near_zero_variance' : 'none', switchesTest: false },
      { id: 'convergence', on: 'reml_fit', startsAgree: fit.convergence.startsAgree, gradient: fit.convergence.gradient, outcome: fit.convergence.startsAgree ? 'starts_agree' : 'starts_differ', switchesTest: false },
      ...extra];
  }
  const dfFallback = list => { const f = list.find(x => x && x.fallback); return f ? f.fallback : null; };

  // Holm on a planned family of contrasts; the adjusted P decides "excludes the null" (policy 4.4).
  function family(pairs, kind, sesoi, log) {
    const adj = holm(pairs.map(q => q.p), pairs.length), tf = v => (log ? Math.exp(v) : v), nul = log ? 1 : 0;
    return pairs.map((q, n) => {
      if (q.reason) return { ...q, pHolm: NaN };
      const ci = q.ci.map(tf), out = { ...q, estimate: tf(q.estimate), ci, ...(log ? { seLog: q.se } : {}), ...pDisplay(q.p), pHolm: adj[n], pHolmShown: pDisplay(adj[n]).shown };
      if (log) delete out.se;
      out.resultClass = resultClass(ci, kind, sesoi, adj[n] < ALPHA);
      out.rangeNotAdjustedNote = (ci[0] > nul || ci[1] < nul) && !(adj[n] < ALPHA);
      return out;
    });
  }
  const emmOut = (r, log) => (r.reason ? r : log
    ? { geometricMean: Math.exp(r.estimate), ci: r.ci.map(Math.exp), logEstimate: r.estimate, seLog: r.se, df: r.df, method: r.method }
    : { estimate: r.estimate, se: r.se, df: r.df, ci: r.ci, method: r.method });

  /** A course over time. data: columns, one row per reading (a blank reading is a missing reading, left out).
   *  options: { response, group, time, subject, covariates: [names] (for example the start value), slope (a random
   *  slope over time, unstructured with the intercept: by default fitted wherever it can be, that is with three or
   *  more times whose labels are numbers, and left out, with model.slopeLeftOut and a caution, where it cannot;
   *  true: required, refused where it cannot be had; false: left out), log, sesoi, control (label of
   *  `group`, default the first), order (group labels), times (time labels), df ('kenward-roger' default) }.
   *  Model: y ~ group * time [+ covariates] + (1 + time | subject), or (1 | subject) without the slope, time as
   *  categories in the fixed part. Reports the group x time interaction (one joint Kenward-Roger F), each group against the
   *  control at every time (Holm across all of them), and the estimated marginal mean of every group at every time. */
  function growth(data, o) {
    o = o && typeof o === 'object' ? o : {};
    const A = 'growth', { group, time, subject } = o, log = !!o.log;
    const c = columns(A, data, o, [group, time, subject]); if (c.bad) return c.bad;
    const { rows, cov } = c;
    const gk = rows.map(i => keyOf(data[group][i])), tk = rows.map(i => keyOf(data[time][i])), sk = rows.map(i => keyOf(data[subject][i]));
    const gl = levelsOf(gk, o.order), tl = levelsOf(tk, o.times);
    if (!gl || !tl) return refuse(A, 'bad_levels');
    if (gk.some(k => !gl.includes(k)) || tk.some(k => !tl.includes(k))) return refuse(A, 'bad_levels');
    if (gl.length < 2 || tl.length < 2) return refuse(A, 'a_factor_has_one_level');
    const ctl = o.control != null ? keyOf(o.control) : gl[0];
    if (!gl.includes(ctl)) return refuse(A, 'bad_control');
    const subjGroup = new Map();
    for (let r = 0; r < rows.length; r++) {
      if (subjGroup.has(sk[r]) && subjGroup.get(sk[r]) !== gk[r]) return refuse(A, 'group_varies_within_subject');
      subjGroup.set(sk[r], gk[r]);
    }
    const seen = new Set();
    for (let r = 0; r < rows.length; r++) { const key = sk[r] + '\u0000' + tk[r]; if (seen.has(key)) return refuse(A, 'two_readings_at_one_time'); seen.add(key); }
    const subjectsBy = gl.map(g => [...subjGroup].filter(([, v]) => v === g).length);
    const yRaw = rows.map(i => data[o.response][i]), y = log ? yRaw.map(Math.log) : yRaw;
    const cells = [];
    for (const g of gl) for (const t of tl) {
      const idx = rows.map((_, r) => r).filter(r => gk[r] === g && tk[r] === t), v = idx.map(r => yRaw[r]);
      cells.push({ group: g, time: t, n: v.length, mean: v.length ? mean(v) : NaN, sd: v.length > 1 ? Math.sqrt(variance(v)) : NaN,
        ...(log && v.length ? { geometricMean: Math.exp(mean(v.map(Math.log))) } : {}) });
    }
    const counts = { subjectsByGroup: subjectsBy, subjects: subjGroup.size, readings: rows.length, readingsByCell: cells.map(x => x.n),
      missingReadings: c.missingReadings, incompleteSubjects: [...subjGroup.keys()].filter(s => sk.filter(k => k === s).length < tl.length).length };
    if (subjectsBy.some(n => n < 2)) return refuse(A, 'fewer_than_2_subjects', { resultClass: 'C7', counts, cells });
    if (cells.some(x => x.n === 0)) return refuse(A, 'empty_cell', { counts, cells });
    // The slope per subject (QUESTIONS.md 19 November 2026, "growth: subject slopes by default"). `slope: true` asks for it and
    // refuses where it cannot be had; `slope: false` leaves it out; with neither it is fitted wherever it can be.
    if (o.slope != null && typeof o.slope !== 'boolean') return refuse(A, 'bad_slope_option');
    const numericTimes = tl.every(t => /^[+-]?(\d+\.?\d*|\.\d+)$/.test(t.trim()));   // plain decimals only: '0x10' and '1e3' are labels
    if (o.slope === true) {
      if (!numericTimes) return refuse(A, 'slope_needs_numeric_times');
      if (tl.length < 3) return refuse(A, 'slope_needs_3_times');
    }
    // why the default leaves the slope out before any fit: two times (the intercept model is then the whole model), or labels that are not numbers
    const noSlope = o.slope === false ? 'off_by_option' : o.slope === true ? null : tl.length < 3 ? 'fewer_than_3_times' : !numericTimes ? 'times_not_numbers' : null;
    const slopeX = noSlope ? null : tk.map(Number);
    const levels = [ctl, ...gl.filter(g => g !== ctl)];
    const cols = { y, g: gk, t: tk, s: sk };
    cov.forEach((name, j) => { cols['c' + j] = rows.map(i => data[name][i]); });
    if (slopeX) cols.tn = slopeX;
    const covTerms = cov.map((_, j) => 'c' + j);
    const modelOf = withSlope => ({ response: 'y', terms: ['g', 't', 'g:t', ...covTerms], factors: { g: levels, t: tl },
      random: [withSlope ? { group: 's', slopes: ['tn'] } : { group: 's' }] });
    const covMeans = covTerms.map(k => mean(cols[k]));
    const spec = [];
    for (const g of gl) for (const t of tl) { const row = { g, t }; covTerms.forEach((k, j) => { row[k] = covMeans[j]; }); spec.push(row); }
    const minus = (a, b) => a.map((v, j) => v - b[j]);
    const ci = gl.indexOf(ctl);
    // The interaction: (g at t minus g at the first time) minus (control at t minus control at the first time).
    const attempt = withSlope => {
      const m = fitModel(A, modelOf(withSlope), cols, spec, o.df); if (m.bad) return m;
      const cell = (gi, ti) => m.X[gi * tl.length + ti], W = [];
      gl.forEach((g, gi) => { if (gi !== ci) for (let ti = 1; ti < tl.length; ti++) W.push(minus(minus(cell(gi, ti), cell(gi, 0)), minus(cell(ci, ti), cell(ci, 0)))); });
      return { ...m, cell, interaction: m.joint(W) };
    };
    // By default the slope model is kept even when a variance is estimated at zero or a correlation at +-1 (it held the false-alarm
    // rate there; falling back on such fits did not: test/growth-slopes-sim.json). It gives way to the intercept model only when it
    // cannot be fitted, its interaction test cannot be computed, or (Kenward-Roger not turned off by `df`) that test would be a
    // Satterthwaite fallback: with two subjects a group and three times every slope test was one and rejected 6.0% with no effect,
    // the intercept model 4.8 to 5.4%. The object then says so (model.slopeLeftOut, a caution). With `df: 'satterthwaite'` asked for
    // the slope model is kept there: the simulation covers Kenward-Roger only.
    let m = attempt(!noSlope), leftOut = noSlope ? { reason: noSlope } : null;
    if (!noSlope && o.slope !== true) {
      const t = m.bad ? null : m.interaction;
      if (m.bad) leftOut = { reason: 'slope_model_not_fitted', engineReason: m.bad.engineReason };
      else if (t.reason) leftOut = { reason: 'slope_test_not_computed', engineReason: t.reason };
      else if (t.fallback) leftOut = { reason: 'slope_test_not_kenward_roger', engineReason: t.fallback.reason };
      if (leftOut) m = attempt(false);
    }
    if (m.bad) return m.bad;
    const { fit, one, cell, interaction } = m, hasSlope = !leftOut;
    const kind = log ? 'ratio' : 'difference';
    const raw = [];
    gl.forEach((g, gi) => { if (gi !== ci) tl.forEach((t, ti) => raw.push({ of: [gi, ci], groups: [g, ctl], time: t, ...one(minus(cell(gi, ti), cell(ci, ti))) })); });
    const pairs = family(raw, kind, o.sesoi, log);
    const emm = [];
    gl.forEach((g, gi) => tl.forEach((t, ti) => emm.push({ group: g, time: t, ...emmOut(one(cell(gi, ti)), log) })));
    const comps = components(fit, ['subject']);
    const last = tl[tl.length - 1], lastPairs = pairs.filter(q => q.time === last);
    const out = { ok: true, analysis: 'growth', scale: log ? 'log' : 'raw',
      model: { fixed: ['group', 'time', 'group:time', ...cov], timeAs: 'categories', random: hasSlope ? 'intercept_and_slope_per_subject' : 'intercept_per_subject',
        covariance: hasSlope ? 'unstructured' : null, slopeTime: hasSlope ? 'as_given' : null, slope: o.slope === true ? 'asked' : hasSlope ? 'default' : 'left_out', slopeLeftOut: leftOut,
        method: 'REML', df: o.df || 'kenward-roger', covariatesAt: 'mean_of_rows_used' },
      groups: gl.map((g, gi) => { const v = yRaw.filter((_, r) => gk[r] === g); return { name: g, subjects: subjectsBy[gi], readings: v.length, mean: mean(v), sd: v.length > 1 ? Math.sqrt(variance(v)) : NaN, median: median(v),
        ...(log ? { geometricMean: Math.exp(mean(v.map(Math.log))) } : {}) }; }),
      times: tl, control: ctl, cells,
      test: { ...interaction, of: 'group_by_time_interaction' },
      effect: { kind, level: LEVEL, family: { adjustment: 'holm', size: pairs.length, of: 'each_group_against_control_at_each_time', control: ci }, pairs,
        atLastTime: { time: last, pairs: lastPairs.map(q => pairs.indexOf(q)) } },
      emmeans: emm, ...comps,
      checks: checksOf(fit, comps),
      counts, dfFallback: dfFallback([interaction, ...raw]),
      fit: { n: fit.n, criterion: fit.criterion, logLik: fit.logLik, sigma: fit.sigma, coefficients: fit.coefficients, names: fit.names, singular: fit.singular } };
    if (gl.length === 2) out.resultClass = lastPairs[0].reason ? 'not_computable' : lastPairs[0].resultClass;
    // With three or more times and no slope per subject the test assumes every subject changes at the same rate apart from noise; when
    // subjects have their own rates it rejected 6 to 13% at 0.05 with no effect (test/growth-slopes-sim.json). Caution, P kept.
    if (!hasSlope && tl.length >= 3) out.cautions = [{ id: 'subject_slopes_not_modelled', on: 'test' }, { id: 'subject_slopes_not_modelled', on: 'effect' }];
    out.sensitivity = sensitivityLog(A, growth, data, o, out, x => x.effect.pairs);
    return out;
  }

  /** Subjects sharing holders (vials, cages). data: columns, one row per subject (a blank value is left out).
   *  options: { response, group, holder, covariates: [names], log, sesoi, control (label; with 3+ groups the pairs
   *  are each against it, else all pairs), order (group labels), df ('kenward-roger' default) }.
   *  Model: y ~ group [+ covariates] + (1 | holder). Two groups: the difference (ratio on logs) with its
   *  Kenward-Roger interval and t; three or more: the joint F and pairs with Holm.
   *  Two groups between holders, no covariates, holder counts that differ: Welch's t on the holder means is computed
   *  too (`unequalVariance`, `holderMeans`; the model's result in `equalVariance`) and the main `effect` and `test`
   *  are those of the larger P (`model.route` 'welch_on_holder_means' or 'model', `model.routeReason`
   *  'holder_counts_differ_larger_p'), with `effect.ci` the span of the two intervals (`effect.ciMethod`) and
   *  `resultClass` from that span; `holderVariance: 'equal'` keeps the model result as the main one. */
  function holders(data, o) {
    o = o && typeof o === 'object' ? o : {};
    const A = 'holders', { group, holder } = o, log = !!o.log;
    const c = columns(A, data, o, [group, holder]); if (c.bad) return c.bad;
    const { rows, cov } = c;
    const gk = rows.map(i => keyOf(data[group][i])), hk = rows.map(i => keyOf(data[holder][i]));
    const gl = levelsOf(gk, o.order);
    if (!gl) return refuse(A, 'bad_levels');
    if (gk.some(k => !gl.includes(k))) return refuse(A, 'bad_levels');
    if (gl.length < 2) return refuse(A, 'a_factor_has_one_level');
    const ctl = o.control != null ? keyOf(o.control) : null;
    if (ctl !== null && !gl.includes(ctl)) return refuse(A, 'bad_control');
    if (o.holderVariance != null && o.holderVariance !== 'equal') return refuse(A, 'bad_holder_variance');
    const hg = new Map();
    hk.forEach((h, r) => { if (!hg.has(h)) hg.set(h, new Set()); hg.get(h).add(gk[r]); });
    const within = [...hg.values()].some(s => s.size > 1);
    const holdersBy = gl.map(g => [...hg].filter(([, s]) => s.has(g)).length), unitsBy = gl.map(g => gk.filter(k => k === g).length);
    const counts = { holdersByGroup: holdersBy, holders: hg.size, byGroup: unitsBy, total: rows.length, missing: c.missingReadings };
    if (holdersBy.some(n => n < 2)) return refuse(A, 'fewer_than_2_holders', { resultClass: 'C7', counts });
    const yRaw = rows.map(i => data[o.response][i]), y = log ? yRaw.map(Math.log) : yRaw;
    const base = ctl !== null ? ctl : gl[0], levels = [base, ...gl.filter(g => g !== base)];
    const cols = { y, g: gk, h: hk };
    cov.forEach((name, j) => { cols['c' + j] = rows.map(i => data[name][i]); });
    const covTerms = cov.map((_, j) => 'c' + j), covMeans = covTerms.map(k => mean(cols[k]));
    const model = { response: 'y', terms: ['g', ...covTerms], factors: { g: levels }, random: [{ group: 'h' }] };
    const spec = gl.map(g => { const row = { g }; covTerms.forEach((k, j) => { row[k] = covMeans[j]; }); return row; });
    const m = fitModel(A, model, cols, spec, o.df); if (m.bad) return m.bad;
    const { fit, X, one, joint } = m;
    const minus = (a, b) => a.map((v, j) => v - b[j]);
    const kind = log ? 'ratio' : 'difference', tf = v => (log ? Math.exp(v) : v);
    const comps = components(fit, ['holder']);
    const vh = fit.varcomp[0].cov[0][0];
    const out = { ok: true, analysis: 'holders', scale: log ? 'log' : 'raw',
      model: { fixed: ['group', ...cov], random: 'intercept_per_holder', design: within ? 'group_within_holders' : 'group_between_holders', method: 'REML', df: o.df || 'kenward-roger', covariatesAt: 'mean_of_rows_used', route: 'model', routeReason: null },
      groups: gl.map((g, gi) => { const v = yRaw.filter((_, r) => gk[r] === g); return { name: g, holders: holdersBy[gi], n: v.length, mean: mean(v), sd: v.length > 1 ? Math.sqrt(variance(v)) : NaN, median: median(v),
        ...(log ? { geometricMean: Math.exp(mean(v.map(Math.log))) } : {}) }; }),
      emmeans: gl.map((g, gi) => ({ group: g, ...emmOut(one(X[gi]), log) })),
      ...comps, icc: { estimate: vh / (vh + fit.sigma2), of: 'holder', ci: null, reason: 'interval_not_built' },
      counts,
      fit: { n: fit.n, criterion: fit.criterion, logLik: fit.logLik, sigma: fit.sigma, coefficients: fit.coefficients, names: fit.names, singular: fit.singular } };
    let used;
    if (gl.length === 2) {
      const r = one(minus(X[1], X[0]));
      used = [r];
      if (r.reason) return refuse(A, 'contrasts_not_computed', { engineReason: r.reason, counts });
      const ciT = r.ci.map(tf);
      out.effect = { kind, estimate: tf(r.estimate), ci: ciT, level: LEVEL, of: [1, 0], method: 'lmm_' + r.method.replace('-', '_') + (log ? '_on_natural_logs' : ''), ...(log ? { seLog: r.se } : { se: r.se }) };
      out.test = { statistic: 't', value: r.t, df: r.df, method: r.method, fallback: r.fallback, sided: 'two', alpha: ALPHA, ...pDisplay(r.p) };
      out.resultClass = resultClass(ciT, kind, o.sesoi);
      // Holder counts differ between the groups: the model's one holder variance makes the Kenward-Roger t liberal when
      // the group with fewer holders varies more, and Welch's t on the holder means (each holder one value, its plain mean
      // whatever its number of units; each group its own variance) is liberal when the smaller group has under 5 holders
      // (test/holders-hetero-sim.json). Both are computed (`equalVariance`: the model, with `model.df` and `dfFallback`;
      // `unequalVariance`: Welch) and the main result is the one with the larger P, so P < 0.05 needs both; its interval
      // is the span of the two intervals. The rule is entered on the design only (counts), never on the variances seen.
      if (!within && !cov.length && holdersBy[0] !== holdersBy[1] && o.holderVariance !== 'equal') {
        const hm = gl.map(() => new Map());
        hk.forEach((h, i) => { const mp = hm[gk[i] === gl[0] ? 0 : 1]; if (!mp.has(h)) mp.set(h, []); mp.get(h).push(y[i]); });
        const [a, b] = hm.map(mp => [...mp.values()].map(mean));
        const va = variance(a) / a.length, vb = variance(b) / b.length, se = Math.sqrt(va + vb);
        // no spread between the holder means beyond rounding (1e-10 of the difference or the residual SD, 1e-14 of the
        // size of the means): the model result stays
        if (se > Math.max(1e-10 * Math.max(Math.abs(mean(b) - mean(a)), fit.sigma), 1e-14 * Math.max(Math.abs(mean(a)), Math.abs(mean(b))))) {
          const df = (va + vb) ** 2 / (va * va / (a.length - 1) + vb * vb / (b.length - 1));
          const diff = mean(b) - mean(a), t = diff / se, half = q975(df) * se, ciW = [tf(diff - half), tf(diff + half)];
          const pW = dist.tTwoSided(t, df);
          out.equalVariance = { effect: out.effect, test: out.test, resultClass: out.resultClass };
          out.unequalVariance = { effect: { kind, estimate: tf(diff), ci: ciW, level: LEVEL, of: [1, 0], method: 'welch_t_on_holder_means' + (log ? '_of_natural_logs' : ''), ...(log ? { seLog: se } : { se }) },
            test: { statistic: 't', value: t, df, method: 'welch', fallback: null, sided: 'two', alpha: ALPHA, ...pDisplay(pW) }, resultClass: resultClass(ciW, kind, o.sesoi) };
          out.holderMeans = gl.map((g, gi) => { const v = gi ? b : a; return { group: g, holders: v.length, mean: tf(mean(v)), ...(log ? { sdLog: Math.sqrt(variance(v)) } : { sd: Math.sqrt(variance(v)) }) }; });
          out.model.routeReason = 'holder_counts_differ_larger_p';
          if (!(r.p > pW)) { out.model.route = 'welch_on_holder_means'; out.effect = out.unequalVariance.effect; out.test = out.unequalVariance.test; }
          // the main interval spans both intervals: it leaves out the null exactly when both P are below alpha, and holds
          // the true difference at least as often as the better of the two (chosen by P alone, coverage fell to 0.93)
          const hull = [Math.min(ciT[0], ciW[0]), Math.max(ciT[1], ciW[1])];
          out.effect = { ...out.effect, ci: hull, ciMethod: 'span_of_model_and_welch_intervals' };
          out.resultClass = resultClass(hull, kind, o.sesoi);
        }
      }
    } else {
      const ci = ctl !== null ? gl.indexOf(ctl) : null, planned = [];
      for (let i = 0; i < gl.length; i++) for (let j = i + 1; j < gl.length; j++) {
        if (ci === null) planned.push([i, j]); else if (i === ci || j === ci) planned.push(i === ci ? [i, j] : [j, i]);
      }
      const raw = planned.map(([i, j]) => ({ of: [j, i], ...one(minus(X[j], X[i])) }));
      used = raw;
      const W = gl.slice(1).map((_, k) => minus(X[k + 1], X[0]));
      out.test = { ...joint(W), of: 'group' };
      used = [out.test, ...raw];
      out.effect = { kind, level: LEVEL, family: { adjustment: 'holm', size: planned.length, of: ci === null ? 'all_pairs' : 'each_against_control', control: ci }, pairs: family(raw, kind, o.sesoi, log) };
    }
    // Cluster audit (QUESTIONS.md 19 November 2026): one holder variance is assumed for all groups. With unequal numbers of holders and
    // the larger holder variance in the group with fewer, the Kenward-Roger test rejected 6.7 to 7.3% at 0.05 with no effect (5 against
    // 10 to 20 against 40 holders; test/cluster-audit.json), as R lme4 + pbkrtest does; with equal numbers it held. Caution, P kept.
    // holders-hetero: where the two-group route runs (unequalVariance present) the fault is handled, so the caution is dropped there.
    if (!within && new Set(holdersBy).size > 1 && !out.unequalVariance) out.cautions = [{ id: 'holder_variance_assumed_equal', on: 'test' }, { id: 'holder_variance_assumed_equal', on: 'effect' }];   // the intervals and pair P share the assumption
    // Design check that picks the route (two groups between holders, no covariates): counts only, so it cannot chase the data.
    const routeCheck = gl.length === 2 && !within && !cov.length
      ? [{ id: 'holder_counts', on: 'design', value: holdersBy, outcome: out.unequalVariance ? 'differ' : holdersBy[0] === holdersBy[1] ? 'equal' : o.holderVariance === 'equal' ? 'differ_model_kept_by_option' : 'differ_no_spread_between_holder_means', switchesTest: true }] : [];
    out.checks = checksOf(fit, comps, routeCheck);
    out.dfFallback = dfFallback(used);
    out.sensitivity = sensitivityLog(A, holders, data, o, out, x => (x.effect.pairs ? x.effect.pairs : [x]));
    return out;
  }

  // The one sensitivity fixed in advance: with logs, the same model on the raw values (policy 9.2).
  function sensitivityLog(A, fn, data, o, primary, classes) {
    if (!o.log) return { id: null, reason: 'none_named_for_complete_data' };
    const raw = fn(data, { ...o, log: false, sesoi: null });
    if (!raw.ok) return { id: 'raw_scale', basis: 'policy_9_2', result: { ok: false, reason: raw.reason } };
    // growth applies its slope rule afresh on the raw scale: which model that fit used travels with it
    const slopeOf = x => (x.model && x.model.slope ? { slope: x.model.slope, slopeLeftOut: x.model.slopeLeftOut } : {});
    const a = classes(primary), b = classes(raw), cls = x => broad(x.resultClass || resultClass(x.effect.ci, x.effect.kind, null));
    // A contrast with no interval (both df methods failed) has no class: sameClass is then null, not a guess.
    const ciOf = x => (x.effect ? x.effect.ci : x.ci);
    if (a.some(x => x.reason || !ciOf(x)) || b.some(x => x.reason || !ciOf(x))) return { id: 'raw_scale', basis: 'policy_9_2', result: { test: raw.test, effect: raw.effect, ...slopeOf(raw) }, sameClass: null, reason: 'a_contrast_not_computed' };
    const pc = a.map(x => broad(resultClass(ciOf(x), 'ratio', null, x.pHolm != null ? x.pHolm < ALPHA : undefined)));
    return { id: 'raw_scale', basis: 'policy_9_2', result: { test: raw.test, effect: raw.effect, ...slopeOf(raw) },
      sameClass: b.every((x, i) => cls(x) === pc[i]) };
  }

  return { growth, holders };
}

// Loads every part once (Node or browser). In a browser pass the linalg bytes: load({ linalgBytes }).
let pending = null;
export function load(options = {}) {
  if (!pending) pending = (async () => {
    const base = await loadResults(options);
    let bytes = options.linalgBytes;
    if (!bytes) { const { readFileSync } = await import('node:fs'); bytes = readFileSync(new URL('../linalg/pkg/tally_linalg.wasm', import.meta.url)); }
    const [la, dist] = await Promise.all([loadLinalg(bytes), loadDist(options.distBytes)]);
    return createMixedResults({ mixed: createMixed({ la, dist }), dist, Stats: globalThis.Stats, holm: base.holm });
  })().catch(e => { pending = null; throw e; });
  return pending;
}
