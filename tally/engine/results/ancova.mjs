// Tally engine, results: three analyses on the linear-model and curve engines. MIT, Copyright (c) 2026 Daniel Brady.
// Clean-room, from the formulas of engine/lm and engine/nls. Keys, numbers and reason codes only; no visible words.
//
//   const M = await load();
//   M.ancova(data, options)     the group effect allowing for a covariate (the start value; catalogue 3.10, tester C35)
//   M.ancova2(data, options)    two factors (group x by, e.g. sex) with the start value, Type III, interaction first
//   M.additive(data, options)   groups with blocks (sex, batch) and covariates as further terms, no interaction (tester C32)
//   M.fourpl(data, options)     four-parameter logistic curve, EC50 with its profile interval (tester `fourpl`)
//
// ancova and additive share one model: y ~ group + blocks + covariates, no interaction, fitted by engine/lm.
// The test for the groups is the Type II F (the same as Type III here: no term contains the group); with two
// groups the t of the adjusted difference (t squared equals F). Adjusted means are emmeans marginal means:
// covariates at their mean, every level of each block weighted equally (R emmeans, Lenth 2016). The difference
// between two groups is the contrast of their adjusted means, t on the residual df; with three or more groups
// each group against the control (or every pair), Holm across the planned family (policy 4.4).
//
// data: columns { [response]: numbers, [group]: labels, [covariate]: numbers, [block]: labels }, one row per unit.
// The effect is group 2 minus group 1 in the level order (sorted labels, number labels by value as R's factor(), or options.levels), or the ratio on logs.
import { loadLinalg } from '../linalg/linalg.mjs';
import { createLm } from '../lm/lm.mjs';
import { createEmm } from '../lm/emm.mjs';
import { createRobust } from '../lm/robust.mjs';
import { loadDist as loadLmDist } from '../lm/boost-dist.mjs';
import { load as loadMvt } from '../distributions/module/tally_mvt.mjs';
import { createNls } from '../nls/nls.mjs';
import { loadDist as loadNlsDist } from '../nls/boost-dist.mjs';
import { pDisplay, resultClass, sortLevels } from './results.mjs';
import { pooledRule, curveRule } from './normrule.mjs';

const ALPHA = 0.05, LEVEL = 0.95;
const COV_MIN_DF = 5; // the tester's rule for further covariates (pipeline/tally-v1/QUESTIONS.md): kept only while 5 residual df remain
const sum = a => a.reduce((s, v) => s + v, 0);
const mean = a => sum(a) / a.length;
const variance = a => { const m = mean(a); return sum(a.map(v => (v - m) * (v - m))) / (a.length - 1); };
const median = a => { const s = [...a].sort((x, y) => x - y), h = s.length >> 1; return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2; };
const isNum = v => typeof v === 'number' && Number.isFinite(v);
const blank = v => v === null || v === undefined || v === '';
const keyOf = v => String(v);
const refuse = (analysis, reason, extra = {}) => ({ ok: false, analysis, reason, ...extra });
const broad = c => (/^C[123]$|C0_difference/.test(c) ? 'difference' : /^C[45]$|C0_inconclusive/.test(c) ? 'inconclusive' : c);
// Holm (1979) with the planned family size (policy 4.4), as results.mjs.
function holm(p, size) {
  const idx = p.map((v, i) => i).filter(i => Number.isFinite(p[i])), out = p.map(() => NaN);
  const m = Math.max(idx.length, Number.isInteger(size) ? size : idx.length);
  let run = 0;
  idx.sort((x, y) => p[x] - p[y]).forEach((i, r) => { run = Math.max(run, Math.min(1, (m - r) * p[i])); out[i] = run; });
  return out;
}

// The column of a factor level's treatment coefficient: the name `<factor><level>` (as R) among the columns of that factor's
// own term, -1 for the reference level. Looking the name up among all columns took a covariate called "group1" for level 1
// of "group" (the reference, which has no column), so the HC3 contrast was the group coefficient minus the covariate slope.
const colOf = (fit, factor, level) => { const t = (fit.terms || []).find(q => q.label === factor), j = t ? t.columns.find(c => fit.names[c] === factor + level) : undefined; return j === undefined ? -1 : j; };
const coefOf = (fit, factor, level) => { const j = colOf(fit, factor, level); return j >= 0 ? fit.coefficients[j] : null; };

export function createAncova({ lm, emm, robust, nls, Stats, dist }) {
  function swCheck(res, on) {
    const sw = Stats.shapiroWilk(res);
    if (!sw.ok) return { id: 'residual_shape', method: 'shapiro_wilk', on, outcome: 'not_computable', reason: sw.status || 'not_computable', n: res.length, switchesTest: false };
    return { id: 'residual_shape', method: 'shapiro_wilk', on, statistic: 'W', value: sw.W, p: sw.p, threshold: ALPHA, outcome: sw.state, n: res.length, switchesTest: false };
  }
  const anovaRows = tab => tab.rows.map(r => ({ term: r.term, df: r.df, ss: r.ss, F: r.F, p: r.p, shown: pDisplay(r.p).shown }));
  const names = v => Array.isArray(v) ? v : v == null ? [] : [v];

  // Reads and checks the columns; returns { err } or the prepared model input.
  function prepare(A, data, o, { covariates, blocks }) {
    const response = o.response ?? 'y', group = o.group ?? 'group';
    const all = [response, group, ...covariates, ...blocks];
    if (!data || typeof data !== 'object' || !all.every(k => typeof k === 'string' && Array.isArray(data[k]))) return { err: refuse(A, 'bad_columns') };
    if (new Set(all).size !== all.length) return { err: refuse(A, 'bad_columns') };
    const n = data[response].length;
    if (!all.every(k => data[k].length === n)) return { err: refuse(A, 'columns_differ_in_length') };
    if ([group, ...blocks].some(k => data[k].some(blank))) return { err: refuse(A, 'missing_values') };
    if (![response, ...covariates].every(k => data[k].every(isNum))) return { err: refuse(A, 'values_not_numbers') };
    if (all.slice(1).includes('y') && response !== 'y') return { err: refuse(A, 'bad_columns') }; // 'y' is the model's own key
    const lc = o.logCovariates;
    if (lc != null && lc !== true && lc !== false && !Array.isArray(lc)) return { err: refuse(A, 'bad_log_covariates') };
    // Default (null or true): the start value is logged with the response, as the tester; false: none; an array: those named.
    const log = !!o.log, logCov = new Set(log && lc !== false ? covariates.filter(c => (Array.isArray(lc) ? lc.includes(c) : c === o.logDefault)) : []);
    if (log && data[response].some(v => v <= 0)) return { err: refuse(A, 'log_needs_positive_values') };
    if ([...logCov].some(c => data[c].some(v => v <= 0))) return { err: refuse(A, 'log_needs_positive_values', { column: [...logCov].find(c => data[c].some(v => v <= 0)) }) };
    const g = data[group].map(keyOf), seen = sortLevels([...new Set(g)]);
    let lv = seen;
    if (o.levels != null) {
      lv = Array.isArray(o.levels) ? o.levels.map(keyOf) : null;
      if (!lv || new Set(lv).size !== lv.length || lv.length !== seen.length || !seen.every(l => lv.includes(l))) return { err: refuse(A, 'bad_levels') };
    }
    if (lv.length < 2) return { err: refuse(A, 'wrong_number_of_groups') };
    let ctl = lv[0];
    if (o.control != null) { ctl = keyOf(o.control); if (!lv.includes(ctl)) return { err: refuse(A, 'bad_control') }; lv = [ctl, ...lv.filter(l => l !== ctl)]; }
    const byGroup = lv.map(l => g.filter(v => v === l).length);
    if (byGroup.some(c => c < 2)) return { err: refuse(A, 'fewer_than_2_units', { resultClass: 'C7', byGroup }) };
    const y = log ? data[response].map(Math.log) : data[response].slice();
    const cols = { y, [group]: g }, factors = { [group]: lv }, used = [], unused = [];
    for (const b of blocks) {
      const v = data[b].map(keyOf), bl = sortLevels([...new Set(v)]);
      if (bl.length < 2) { unused.push(b); continue; }
      cols[b] = v; factors[b] = bl; used.push({ col: b, levels: bl });
    }
    for (const c of covariates) {
      cols[c] = logCov.has(c) ? data[c].map(Math.log) : data[c].slice();
      if (!(variance(cols[c]) > 0)) return { err: refuse(A, 'covariate_has_no_spread', { column: c }) };
    }
    return { n, response, group, lv, g, y, cols, factors, used, unused, log, logCov: [...logCov], byGroup, raw: data[response] };
  }

  // Fits y ~ group + blocks + covariates and builds the shared part of the result.
  function core(A, P, covs, o) {
    const { group, lv, cols, factors, used, log } = P, k = lv.length;
    const terms = [group, ...used.map(u => u.col), ...covs];
    let fit;
    try { fit = lm.fit({ response: 'y', terms, factors }, cols); } catch (e) { return { err: refuse(A, 'model_not_fitted') }; }
    if (!(fit.dfResidual > 0)) return { err: refuse(A, 'no_residual_df') };
    if (fit.aliasedTerms && fit.aliasedTerms.length) return { err: refuse(A, 'aliased_terms', { aliased: fit.aliasedTerms.slice() }) };
    if (!(fit.sigma > 0)) return { err: refuse(A, 'no_spread') };
    const t2 = lm.anova(fit, { type: 2 }), gr = t2.row(group);
    let means, con;
    const pairs = [];
    const set = {};
    const every = k > 2 && o.follow === 'pairs';
    for (let i = 0; i < k; i++) for (let j = i + 1; j < k; j++) if (every || i === 0) {
      const coef = new Array(k).fill(0); coef[j] = 1; coef[i] = -1; const name = lv[j] + '\u0001' + lv[i]; set[name] = coef; pairs.push({ name, of: [lv[j], lv[i]] });
    }
    try { means = emm.emmeans(fit, [group]); con = emm.contrast(means, set, { adjust: 'none' }); } catch (e) { return { err: refuse(A, 'contrasts_not_computed') }; }
    // emmeans rows follow the factor's level order (lv); checked, not assumed.
    if (!means.rows.every((r, i) => keyOf(r.levels[group]) === lv[i])) return { err: refuse(A, 'contrasts_not_computed') };
    const kind = log ? 'ratio' : 'difference', tf = v => (log ? Math.exp(v) : v), nul = log ? 1 : 0;
    // Hedges' g of each adjusted difference (effect-gaps, 5 Dec 2026, Q190; docs/jobs/effect-gaps-2026-12-05/NOTES.md): the adjusted
    // difference over the pooled within-group SD of the measured values (on logs for a log analysis), not the residual SD, so the
    // covariate and blocks do not enlarge it (WWC handbook 5.0; Olejnik and Algina 2000), times J(N - k) (Hedges 1981). Interval by the
    // delta method (Borenstein et al. 2009; emmeans eff_size): SE^2 = (SE of the difference / SD)^2 + d^2 / (2 (N - k)), t on the
    // residual df; approximate, for that comparison alone (not adjusted).
    const dfW = P.n - k, sw = Math.sqrt(lv.reduce((a, l) => { const v = cols.y.filter((_, i) => P.g[i] === l), m = mean(v); return a + v.reduce((b, x) => b + (x - m) ** 2, 0); }, 0) / dfW);
    const jw = Stats.lnGamma ? Math.exp(Stats.lnGamma(dfW / 2) - Math.log(Math.sqrt(dfW / 2)) - Stats.lnGamma((dfW - 1) / 2)) : NaN;
    const gOf = r => { const d = r.estimate / sw, se = Math.sqrt((r.se / sw) ** 2 + d * d / (2 * dfW)), tq = dist.tInv(1 - (1 - LEVEL) / 2, r.df);
      return sw > 0 && Number.isFinite(jw) ? { kind: 'hedges_g_adjusted', estimate: d * jw, ci: [(d - tq * se) * jw, (d + tq * se) * jw], level: LEVEL, sd: 'pooled_within_groups_unadjusted', sdValue: sw, sdDf: dfW,
        scale: log ? 'log' : 'raw', method: 'delta_method', approximate: true, correction: 'exact_J', adjusted: false } : { kind: 'hedges_g_adjusted', estimate: null, ci: null, reason: 'no_spread' }; };
    const rows = con.rows.map(r => { const pr = pairs.find(q => q.name === r.contrast);
      return { of: pr.of, estimate: tf(r.estimate), ci: [tf(r.lower), tf(r.upper)], se: r.se, ...(log ? { seScale: 'log' } : {}), t: r.t, df: r.df, ...pDisplay(r.p), ...(log ? { logEstimate: r.estimate } : {}), standardised: gOf(r) }; });
    const adjusted = means.rows.map(r => ({ name: keyOf(r.levels[group]), estimate: tf(r.estimate), ci: [tf(r.lower), tf(r.upper)], se: r.se, ...(log ? { seScale: 'log', logEstimate: r.estimate, backTransformed: 'geometric_mean' } : {}) }));
    let effect, test;
    if (k === 2) {
      const r = rows[0];
      effect = { kind, estimate: r.estimate, ci: r.ci, level: LEVEL, of: r.of, method: 'adjusted_means_contrast', se: r.se, ...(log ? { seScale: 'log' } : {}), df: r.df, standardised: r.standardised };
      test = { statistic: 't', value: r.t, df: r.df, sided: 'two', alpha: ALPHA, ...pDisplay(r.p), F: gr.F };
    } else {
      const adj = holm(rows.map(r => r.p), rows.length);
      rows.forEach((r, i) => { r.pHolm = adj[i]; r.pHolmShown = pDisplay(adj[i]).shown; r.resultClass = resultClass(r.ci, kind, o.sesoi, adj[i] < ALPHA);
        r.rangeNotAdjustedNote = (r.ci[0] > nul || r.ci[1] < nul) && !(adj[i] < ALPHA); });
      effect = { kind, level: LEVEL, method: 'adjusted_means_contrast', family: { adjustment: 'holm', size: rows.length, rule: every ? 'pairs' : 'each_against_control', control: lv[0] }, contrasts: rows };
      test = { statistic: 'F', value: gr.F, df: [gr.df, fit.dfResidual], sided: null, alpha: ALPHA, ...pDisplay(gr.p) };
    }
    const groups = lv.map(l => { const v = P.raw.filter((_, i) => P.g[i] === l);
      return { name: l, n: v.length, mean: mean(v), sd: Math.sqrt(variance(v)), median: median(v), ...(log ? { geometricMean: Math.exp(mean(v.map(Math.log))) } : {}) }; });
    const out = { ok: true, analysis: A, scale: log ? 'log' : 'raw', levels: lv.slice(), groups, adjustedMeans: { at: 'covariates_at_mean', weights: 'equal', rows: adjusted },
      test, effect, ...(k === 2 ? { resultClass: resultClass(effect.ci, kind, o.sesoi) } : {}),
      model: { terms, coding: 'treatment', type: 2, rows: anovaRows(t2), residualDf: fit.dfResidual, sigma: fit.sigma,
        slopes: covs.map(c => ({ term: c, estimate: fit.coef(c).estimate, se: fit.coef(c).se, scale: P.logCov.includes(c) ? 'log' : 'raw' })) },
      checks: [pooledRule('model_residuals', P.byGroup, fit.dfResidual) || swCheck(fit.residuals, 'model_residuals'),
        { id: 'units_per_group', statistic: 'smallest_n', value: Math.min(...P.byGroup), outcome: new Set(P.byGroup).size > 1 ? 'unequal_groups' : 'equal_groups', switchesTest: false }],
      counts: { byGroup: P.byGroup.slice(), total: P.n } };
    return { out, fit, kind, rows };
  }

  // Raw scale for a log analysis (policy 9.2): compared without the SESOI, by the broad classes.
  function rawScale(run, data, o, out) {
    const raw = run(data, { ...o, log: false, sesoi: null });
    if (!raw.ok) return { id: 'raw_scale', basis: 'policy_9_2', result: null, reason: raw.reason };
    const cls = (res, kind) => res.effect.contrasts ? res.effect.contrasts.map(r => broad(r.resultClass === undefined ? resultClass(r.ci, kind, null) : resultClass(r.ci, kind, null, r.pHolm < ALPHA))).join()
      : broad(resultClass(res.effect.ci, kind, null));
    return { id: 'raw_scale', basis: 'policy_9_2', result: { effect: raw.effect, test: raw.test }, sameClass: cls(raw, 'difference') === cls(out, 'ratio') };
  }

  /** ANCOVA (catalogue 3.10; tester C35). options: { response ('y'), group ('group'), covariate ('x'), blocks ([]),
   *  levels, control, follow ('control' | 'pairs'), log (the response and the covariate on natural logs, as the tester;
   *  logCovariates: false keeps the covariate raw), sesoi }. Check: homogeneity of slopes (group x covariate F), information. */
  function ancova(data, o) {
    o = o && typeof o === 'object' ? o : {};
    const A = 'ancova', covariate = o.covariate ?? 'x';
    const P = prepare(A, data, { ...o, logDefault: covariate }, { covariates: [covariate], blocks: names(o.blocks) });
    if (P.err) return P.err;
    const C = core(A, P, [covariate], o);
    if (C.err) return C.err;
    const { out, fit } = C;
    out.covariate = { name: covariate, scale: P.logCov.includes(covariate) ? 'log' : 'raw', meanByGroup: P.lv.map(l => mean(P.cols[covariate].filter((_, i) => P.g[i] === l))), overallMean: mean(P.cols[covariate]) };
    out.blocks = { used: P.used.map(u => u.col), unused: P.unused };
    // Homogeneity of slopes: the group x covariate term added last (sequential F against the main model).
    let hs;
    try {
      const big = lm.fit({ response: 'y', terms: [...fit.model.terms, P.group + ':' + covariate], factors: P.factors }, P.cols);
      if (big.aliasedTerms && big.aliasedTerms.length) throw new Error('aliased');
      const c = lm.compare(fit, big);
      if (!Number.isFinite(c.p)) throw new Error('no p');
      hs = { id: 'homogeneity_of_slopes', term: P.group + ':' + covariate, statistic: 'F', value: c.F, df: [c.df, c.dfResidual], ...pDisplay(c.p), threshold: ALPHA,
        outcome: c.p < ALPHA ? 'slopes_differ' : 'no_clear_difference', switchesTest: false };
    } catch (e) { hs = { id: 'homogeneity_of_slopes', outcome: 'not_computable', reason: 'interaction_not_fitted', switchesTest: false }; }
    out.checks.unshift(hs);
    out.sensitivity = sensitivity(A, ancova, data, o, C);
    return out;
  }

  /** The additive model (tester C32): groups with blocks as further terms and no interaction, the differences between
   *  block levels taken out of the comparison and never tested. options: { response, group, blocks (column names, at
   *  least one), start (a covariate column: the start value), covariates (further numeric columns, centred by the model's
   *  emmeans; all or none: kept only if at least 5 residual df remain with all of them, else all listed in covariatesDropped, as the tester), levels, control, follow, log
   *  (response and start on logs, as the tester; logCovariates to choose), sesoi }. */
  function additive(data, o) {
    o = o && typeof o === 'object' ? o : {};
    const A = 'additive', blocks = names(o.blocks), extra = names(o.covariates);
    if (!blocks.length && o.start == null && !extra.length) return refuse(A, 'nothing_to_allow_for');
    let covs = [...(o.start != null ? [o.start] : []), ...extra];
    const P = prepare(A, data, { ...o, logDefault: o.start }, { covariates: covs, blocks });
    if (P.err) return P.err;
    // The tester's rule: further covariates only while at least 5 df are left for the spread.
    const pBase = 1 + P.used.reduce((s, u) => s + u.levels.length - 1, 0) + (o.start != null ? 1 : 0) + (P.lv.length - 1);
    const dropped = extra.length && P.n - pBase - extra.length < COV_MIN_DF ? extra.slice() : [];
    if (dropped.length) covs = covs.filter(c => !dropped.includes(c));
    const C = core(A, P, covs, o);
    if (C.err) return C.err;
    const { out, fit } = C;
    // The size of what is allowed for (estimated, never tested): a two-level block's difference, level 2 minus level 1.
    out.blocks = { used: P.used.map(u => ({ col: u.col, levels: u.levels, difference: u.levels.length === 2 ? coefOf(fit, u.col, u.levels[1]) : null, tested: false })), unused: P.unused };
    out.covariatesDropped = dropped;
    if (o.start != null) out.start = { name: o.start, scale: P.logCov.includes(o.start) ? 'log' : 'raw' };
    out.sensitivity = sensitivity(A, additive, data, o, C);
    return out;
  }

  // The sealed second analysis: raw scale on logs (policy 9.2); otherwise HC3 sandwich errors on the same model.
  function sensitivity(A, run, data, o, C) {
    if (o.log) return rawScale(run, data, o, C.out);
    let rb;
    try { rb = robust.vcov(C.fit, { type: 'HC3' }); } catch (e) { rb = null; }
    if (!rb || !rb.defined || !rb.cov) return { id: 'hc3', basis: 'catalogue_3_10', result: null, reason: (rb && rb.reason) || 'robust_not_computed' };
    const V = rb.cov;
    const nm = C.fit.names, k = C.out.levels.length, gname = o.group ?? 'group';
    // Contrast of two groups in the coefficients (treatment coding: group j's column, minus group i's).
    const col = l => colOf(C.fit, gname, l);
    const df = C.fit.dfResidual, tc = dist.tInv(1 - (1 - LEVEL) / 2, df), tf = v => (o.log ? Math.exp(v) : v);
    const rows = C.rows.map(r => {
      const [j, i] = r.of.map(col), d = (j >= 0 ? C.fit.coefficients[j] : 0) - (i >= 0 ? C.fit.coefficients[i] : 0);
      const v = (j >= 0 ? V[j][j] : 0) + (i >= 0 ? V[i][i] : 0) - (i >= 0 && j >= 0 ? 2 * V[i][j] : 0), se = Math.sqrt(v), t = d / se;
      return { of: r.of, estimate: tf(d), ci: [tf(d - tc * se), tf(d + tc * se)], se, t, df, ...pDisplay(dist.tTwoSided(t, df)) };
    });
    let same;
    if (k === 2) same = broad(resultClass(rows[0].ci, C.kind, o.sesoi)) === broad(C.out.resultClass);
    else { const adj = holm(rows.map(r => r.p), rows.length); rows.forEach((r, i) => { r.pHolm = adj[i]; r.resultClass = resultClass(r.ci, C.kind, o.sesoi, adj[i] < ALPHA); });
      same = rows.every((r, i) => broad(r.resultClass) === broad(C.rows[i].resultClass)); }
    return { id: 'hc3', basis: 'catalogue_3_10', result: { covariance: 'HC3', contrasts: rows }, sameClass: same };
  }

  /** Four-parameter logistic curve (tester `fourpl`): drc LL.4, y = c + (d - c) / (1 + exp(b (log x - log e))), e the EC50.
   *  data: { dose: numbers (0 allowed), y: numbers }, one row per unit; options: { sesoi } (none used yet).
   *  The EC50 is reported only when both profile limits are found (`ec50_not_pinned` otherwise) and the estimate lies within
   *  the tested non-zero doses (`ec50_outside_doses`): two independent subagents, pipeline/tally-v1/QUESTIONS.md. */
  function fourpl(data, o) {
    o = o && typeof o === 'object' ? o : {};
    const A = 'fourpl';
    if (!data || !Array.isArray(data.dose) || !Array.isArray(data.y)) return refuse(A, 'bad_columns');
    const n = data.y.length;
    if (data.dose.length !== n) return refuse(A, 'columns_differ_in_length');
    if (!data.y.every(isNum) || !data.dose.every(isNum)) return refuse(A, 'values_not_numbers');
    if (data.dose.some(d => d < 0)) return refuse(A, 'negative_dose');
    const doses = [...new Set(data.dose)].sort((a, b) => a - b);
    if (doses.length < 5) return refuse(A, 'fewer_than_5_doses');
    const x = data.dose, y = data.y;
    const curve = name => {
      const f = nls.fit(name, x, y);
      const res = () => x.map((xi, i) => y[i] - f.model.f(xi, f.theta, new Array(f.theta.length)));
      // nls status 'boundary' (not identifiable): the estimates shown as information only, no EC50 and no interval.
      if (f.status === 'boundary') return { ok: true, model: name, status: 'boundary', reportable: false, reason: 'curve_not_identifiable', identifiability: f.identifiability,
        validated: f.validated, df: f.df, rss: f.rss, caution: f.caution || null, information: { estimates: { ...f.estimates }, se: { ...f.se }, sigma: f.sigma },
        ec50: { estimate: null, reason: 'curve_not_identifiable' }, residuals: res() };
      if (f.status !== 'ok') return { ok: false, model: name, reason: f.reason };
      const d = nls.ed(f, 50), lim = s => (s && s.state === 'value' ? s.value : null);
      const ec = d.status === 'ok' ? { estimate: d.estimate, ci: [lim(d.profile.lo), lim(d.profile.hi)], ciState: [d.profile.lo.state, d.profile.hi.state], level: LEVEL, method: 'profile_likelihood_f',
        countedFrom: d.countedFrom, wald: { se: d.se, natural: [d.wald.lo, d.wald.hi], log: [d.wald.logLo, d.wald.logHi], covariance: 'gauss_newton', role: 'information' } } : { estimate: null, reason: d.reason };
      return { ok: true, model: name, status: 'ok', reportable: true, validated: f.validated, estimates: { ...f.estimates }, se: { ...f.se }, sigma: f.sigma, df: f.df, rss: f.rss, caution: f.caution || null, ec50: ec, residuals: res() };
    };
    const main = curve('LL4');
    if (!main.ok) return refuse(A, 'curve_not_fitted', { model: 'LL4', fitReason: main.reason });
    const pos = doses.filter(d => d > 0), ec = main.ec50, ev = ec.estimate;
    const inside = ev != null && pos.length > 0 && ev >= pos[0] && ev <= pos[pos.length - 1];
    const pinned = ev != null && ec.ci.every(v => v != null), reported = pinned && inside;
    // Lack of fit (information): against dose as categories (pure error), as doseResponse.
    let cat = null;
    try { cat = lm.fit({ response: 'y', terms: ['dose'], factors: { dose: doses } }, { y, dose: x }); } catch (e) { cat = null; }
    const lof = c => {
      if (!cat || !(cat.dfResidual > 0) || !(c.df - cat.dfResidual > 0) || !(cat.rss > 0)) return { id: 'lack_of_fit', outcome: 'not_computable', reason: 'no_pure_error', switchesTest: false };
      const df1 = c.df - cat.dfResidual, F = Math.max(0, ((c.rss - cat.rss) / df1) / (cat.rss / cat.dfResidual)), pv = dist.fSf(F, df1, cat.dfResidual);
      if (!Number.isFinite(pv)) return { id: 'lack_of_fit', outcome: 'not_computable', reason: 'no_p', switchesTest: false };
      return { id: 'lack_of_fit', statistic: 'F', value: F, df: [df1, cat.dfResidual], ...pDisplay(pv), threshold: ALPHA, outcome: pv < ALPHA ? 'lack_of_fit' : 'no_clear_lack_of_fit', switchesTest: false };
    };
    const strip = c => { const { residuals, ...rest } = c; return rest; };
    const sens = curve('LL3');
    const effect = reported ? { kind: 'ec50', reported: true, ...ec } : { kind: 'ec50', reported: false, estimate: null,
      reason: ev == null ? (ec.reason || 'not_computable') : !pinned ? 'ec50_not_pinned' : 'ec50_outside_doses', unreported: ev == null ? null : ec };
    const sensReported = c => c.ec50.estimate != null && c.ec50.ci.every(v => v != null) && c.ec50.estimate >= pos[0] && c.ec50.estimate <= pos[pos.length - 1];
    return { ok: true, analysis: A, scale: 'raw',
      doses: doses.map(d => { const v = y.filter((_, i) => x[i] === d); return { dose: d, n: v.length, mean: mean(v), sd: v.length > 1 ? Math.sqrt(variance(v)) : null, ...(v.length > 1 ? {} : { sdReason: 'one_reading' }) }; }),
      curve: strip(main), effect,
      checks: [curveRule('curve_residuals', main.residuals.length, main.residuals.length - main.df) || swCheck(main.residuals, 'curve_residuals'), lof(main),
        { id: 'ec50_within_doses', value: ev, range: pos.length ? [pos[0], pos[pos.length - 1]] : null, outcome: ev == null ? 'not_computable' : inside ? 'inside' : 'outside', switchesTest: false },
        { id: 'fit_minima', outcome: main.caution || 'single_minimum', switchesTest: false }],
      sensitivity: sens.ok ? { id: 'll3_floor_zero', basis: 'fly_example_1_sealed', result: { ...strip(sens), checks: [lof(sens)] },
        sameClass: sensReported(sens) === reported } : { id: 'll3_floor_zero', result: null, reason: sens.reason },
      counts: { total: n, byDose: doses.map(d => x.filter(v => v === d).length) } };
  }

  /** Two factors with a start value (two-way ANCOVA): y ~ group * by + covariate. options: { response ('y'), group ('group'),
   *  by (required: the second factor, e.g. sex), covariate ('x'), levels, control, log (response and covariate on natural logs;
   *  logCovariates: false keeps the covariate raw), eachLevel (a result in each level of `by`), sesoi }.
   *  Type III table in the sum-to-zero coding (car::Anova type 3, contr.sum), the interaction read first: when it is
   *  present (P < 0.05) or eachLevel is asked, each line minus the control within each level of `by`; otherwise averaged
   *  over `by` with equal weights (as twoWay). Adjusted means are emmeans means at the covariate mean. Dunnett gives the
   *  simultaneous intervals within each level of `by`; Holm across every contrast decides the class (policy 4.4, as twoWay).
   *  Checks: homogeneity of slopes, group x covariate and by x covariate, each added last to the main model (information). */
  // blocks (job dead-paths-3b, 6 Dec 2026, two science checks): things allowed for, each a main effect only (no interaction with
  // anything), in the same Type III table; the adjusted means average over their levels with equal weights (emmeans). A block
  // that goes with a factor (or with another block) cannot be told from it: refused (aliased_terms). One with a single level: unused.
  function ancova2(data, o) {
    o = o && typeof o === 'object' ? o : {};
    const A = 'ancova2', covariate = o.covariate ?? 'x', by = o.by, blockNames = names(o.blocks);
    if (typeof by !== 'string') return refuse(A, 'bad_columns');
    const P = prepare(A, data, { ...o, logDefault: covariate }, { covariates: [covariate], blocks: [by, ...blockNames] });
    if (P.err) return P.err;
    if (!P.used.length || P.used[0].col !== by) return refuse(A, 'a_factor_has_one_level');
    const usedBlocks = P.used.slice(1).map(u => u.col);
    const { group, lv, cols, factors, log } = P, lvB = factors[by], kind = log ? 'ratio' : 'difference', tf = v => (log ? Math.exp(v) : v), nul = log ? 1 : 0;
    const cells = [];
    for (const b of lvB) for (const a of lv) {
      const v = P.raw.filter((_, i) => P.g[i] === a && cols[by][i] === b);
      cells.push({ levels: { [group]: a, [by]: b }, n: v.length, mean: v.length ? mean(v) : NaN, sd: v.length > 1 ? Math.sqrt(variance(v)) : NaN,
        ...(log && v.length ? { geometricMean: Math.exp(mean(v.map(Math.log))) } : {}) });
    }
    if (cells.some(c => c.n === 0)) return refuse(A, 'empty_cell', { cells });
    const inter = group + ':' + by, terms = [group, by, inter, covariate, ...usedBlocks];
    let fit;
    try { fit = lm.fit({ response: 'y', terms, factors }, cols); } catch (e) { return refuse(A, 'model_not_fitted'); }
    if (!(fit.dfResidual > 0)) return refuse(A, 'no_residual_df', { cells });
    if (fit.aliasedTerms && fit.aliasedTerms.length) return refuse(A, 'aliased_terms', { aliased: fit.aliasedTerms.slice() });
    if (!(fit.sigma > 0)) return refuse(A, 'no_spread');
    let t3, means, con;
    try { t3 = lm.anova(fit, { type: 3 }); } catch (e) { return refuse(A, 'model_not_fitted'); }
    const ir = t3.row(inter), present = ir.p < ALPHA, simple = o.reportAs ? o.reportAs === 'simple_effects' : !!o.eachLevel || present;   // reportAs: the raw-scale run takes the log run's layout
    const k = lv.length, set = {}, pairs = [];
    for (let j = 1; j < k; j++) { const coef = new Array(k).fill(0); coef[j] = 1; coef[0] = -1; const name = lv[j] + '\u0001' + lv[0]; set[name] = coef; pairs.push({ name, of: [lv[j], lv[0]] }); }
    try {
      means = emm.emmeans(fit, simple ? [group, by] : [group]);
      // emmeans rows: group varies fastest, in the factor's level order (lv); checked, not assumed.
      if (!means.rows.every((r, i) => keyOf(r.levels[group]) === lv[i % k] && (!simple || keyOf(r.levels[by]) === lvB[Math.floor(i / k)]))) throw new Error('order');
      con = emm.contrast(means, set, { by: simple ? by : undefined, adjust: 'dunnett' });
    } catch (e) { return refuse(A, 'contrasts_not_computed'); }
    const rows = con.rows.map(r => { const pr = pairs.find(q => q.name === r.contrast);
      return { of: pr.of, ...(simple ? { at: { [by]: keyOf(r.by[by]) } } : {}), estimate: tf(r.estimate), ci: [tf(r.lower), tf(r.upper)],
        simultaneousCi: [tf(r.lowerAdjusted), tf(r.upperAdjusted)], simultaneous: 'dunnett', critical: r.critical, se: r.se, ...(log ? { seScale: 'log', logEstimate: r.estimate } : {}),
        t: r.t, df: r.df, ...pDisplay(r.p), pDunnett: r.pAdjusted }; });
    const adj = holm(rows.map(r => r.p), rows.length);
    rows.forEach((r, i) => { r.pHolm = adj[i]; r.pHolmShown = pDisplay(adj[i]).shown; r.resultClass = resultClass(r.ci, kind, o.sesoi, adj[i] < ALPHA);
      r.rangeNotAdjustedNote = (r.ci[0] > nul || r.ci[1] < nul) && !(adj[i] < ALPHA); });
    const adjusted = means.rows.map(r => ({ [group]: keyOf(r.levels[group]), ...(simple ? { [by]: keyOf(r.levels[by]) } : {}), estimate: tf(r.estimate), ci: [tf(r.lower), tf(r.upper)], se: r.se,
      ...(log ? { seScale: 'log', logEstimate: r.estimate, backTransformed: 'geometric_mean' } : {}) }));
    // Homogeneity of slopes: each factor x covariate term added last to the main model (sequential F).
    const slopesCheck = f => {
      const term = f + ':' + covariate;
      try {
        const big = lm.fit({ response: 'y', terms: [...terms, term], factors }, cols);
        if (big.aliasedTerms && big.aliasedTerms.length) throw new Error('aliased');
        const c = lm.compare(fit, big);
        if (!Number.isFinite(c.p)) throw new Error('no p');
        return { id: 'homogeneity_of_slopes', term, statistic: 'F', value: c.F, df: [c.df, c.dfResidual], ...pDisplay(c.p), threshold: ALPHA,
          outcome: c.p < ALPHA ? 'slopes_differ' : 'no_clear_difference', switchesTest: false };
      } catch (e) { return { id: 'homogeneity_of_slopes', term, outcome: 'not_computable', reason: 'interaction_not_fitted', switchesTest: false }; }
    };
    const sizes = cells.map(c => c.n);
    const out = { ok: true, analysis: A, scale: log ? 'log' : 'raw', factors: { group, by }, levels: { [group]: lv.slice(), [by]: lvB.slice() }, cells,
      covariate: { name: covariate, scale: P.logCov.includes(covariate) ? 'log' : 'raw', overallMean: mean(cols[covariate]) },
      test: { type: 3, coding: 'sum_to_zero', rows: anovaRows(t3), residualDf: fit.dfResidual, sigma: fit.sigma, alpha: ALPHA },
      interaction: { term: inter, F: ir.F, df: [ir.df, fit.dfResidual], ...pDisplay(ir.p), present },
      adjustedMeans: { at: P.logCov.includes(covariate) ? 'covariate_at_geometric_mean' : 'covariate_at_mean', weights: 'equal', by: simple ? by : null, rows: adjusted },
      effect: { kind, level: LEVEL, method: 'adjusted_means_contrast', report: simple ? 'simple_effects' : 'main_effect',
        reason: o.reportAs ? 'layout_of_the_log_analysis' : o.eachLevel ? 'asked_each_level' : present ? 'interaction_present' : 'no_interaction',
        family: { adjustment: 'holm', size: rows.length, rule: 'each_against_control', control: lv[0], simultaneous: 'dunnett' }, contrasts: rows },
      ...(blockNames.length ? { blocks: { used: usedBlocks.map(b => ({ col: b, levels: P.factors[b].slice(), tested: false })), unused: P.unused.filter(b => b !== by), interaction: 'none_assumed' } } : {}),
      model: { terms, slope: { term: covariate, estimate: fit.coef(covariate).estimate, se: fit.coef(covariate).se, scale: P.logCov.includes(covariate) ? 'log' : 'raw' } },
      checks: [slopesCheck(group), slopesCheck(by), pooledRule('model_residuals', sizes, fit.dfResidual, true) || swCheck(fit.residuals, 'model_residuals'),
        { id: 'units_per_cell', statistic: 'smallest_n', value: Math.min(...sizes), outcome: new Set(sizes).size > 1 ? 'unequal_cells' : 'equal_cells', switchesTest: false }],
      counts: { total: P.n, byCell: sizes } };
    // The sealed second analysis: raw scale on logs (policy 9.2), else HC3 sandwich errors for the same contrasts.
    if (log) {
      // The same contrasts as the log analysis, also when the raw scale finds an interaction the logs do not (a main effect on
      // logs is multiplicative, so it is an interaction on the measured scale): the two are compared contrast by contrast.
      const raw = ancova2(data, { ...o, log: false, sesoi: null, eachLevel: simple, reportAs: simple ? 'simple_effects' : 'main_effect' });
      const cls = res => res.effect.contrasts.map(r => broad(resultClass(r.ci, res.effect.kind, null, r.pHolm < ALPHA))).join();
      out.sensitivity = raw.ok ? { id: 'raw_scale', basis: 'policy_9_2', result: { effect: raw.effect, interaction: raw.interaction }, sameClass: cls(raw) === cls(out) }
        : { id: 'raw_scale', basis: 'policy_9_2', result: null, reason: raw.reason };
    } else {
      let rb;
      try { rb = robust.vcov(fit, { type: 'HC3' }); } catch (e) { rb = null; }
      if (!rb || !rb.defined || !rb.cov) out.sensitivity = { id: 'hc3', basis: 'catalogue_3_10', result: null, reason: (rb && rb.reason) || 'robust_not_computed' };
      else {
        const V = rb.cov, df = fit.dfResidual, tc = dist.tInv(1 - (1 - LEVEL) / 2, df), p = fit.coefficients.length;
        const at = b => means.rows.map((r, i) => i).filter(i => !simple || keyOf(means.rows[i].levels[by]) === b);
        const hr = rows.map(r => {
          const idx = at(simple ? r.at[by] : null), Lj = means.L[idx[lv.indexOf(r.of[0])]], L0 = means.L[idx[lv.indexOf(r.of[1])]];
          const L = Lj.map((v, j) => v - L0[j]);
          let d = 0, v = 0;
          for (let a = 0; a < p; a++) { d += L[a] * fit.coefficients[a]; for (let b = 0; b < p; b++) v += L[a] * V[a][b] * L[b]; }
          const se = Math.sqrt(v), t = d / se;
          return { of: r.of, ...(r.at ? { at: r.at } : {}), estimate: d, ci: [d - tc * se, d + tc * se], se, t, df, ...pDisplay(dist.tTwoSided(t, df)) };
        });
        const ha = holm(hr.map(r => r.p), hr.length);
        hr.forEach((r, i) => { r.pHolm = ha[i]; r.resultClass = resultClass(r.ci, kind, o.sesoi, ha[i] < ALPHA); });
        out.sensitivity = { id: 'hc3', basis: 'catalogue_3_10', result: { covariance: 'HC3', contrasts: hr }, sameClass: hr.every((r, i) => broad(r.resultClass) === broad(rows[i].resultClass)) };
      }
    }
    return out;
  }

  return { ancova, ancova2, additive, fourpl, ANALYSES: ['ancova', 'ancova2', 'additive', 'fourpl'] };
}

let pending = null;
export function load(options = {}) {
  if (!pending) pending = (async () => {
    const wasm = new URL('../linalg/pkg/tally_linalg.wasm', import.meta.url);
    const inNode = typeof process !== 'undefined' && !!(process.versions && process.versions.node);
    const wasmSource = options.linalgBytes || (inNode ? import('node:fs').then(fs => fs.readFileSync(wasm)) : wasm);
    const [la, dist, nd, mvt] = await Promise.all([loadLinalg(wasmSource), loadLmDist(options.distBytes), loadNlsDist(options.distBytes), loadMvt(options.distBytes)]);
    if (!globalThis.Stats) await import('../../source/web/stats.js');
    return createAncova({ lm: createLm({ la, dist }), emm: createEmm({ la, dist, mvt }), robust: createRobust({ la, dist }),
      nls: createNls({ la, tInv: nd.tInv, fInv: nd.fInv }), Stats: globalThis.Stats, dist });
  })().catch(e => { pending = null; throw e; });
  return pending;
}
