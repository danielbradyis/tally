// Tally engine, results: repeated measures with a residual covariance pattern (MMRM; catalogue rows 7.8, 7.18).
// MIT, Copyright (c) 2026 Daniel Brady. Clean-room. Keys, numbers and reason codes only; no visible words.
//
//   mmrm(data, options)   the same subjects measured at several visits, group x visit (+ covariates such as
//                         the start value), no random effects: one covariance matrix over the visits from a
//                         pattern fixed in the plan (unstructured by default), missed visits allowed
//
// Fitted by REML on engine/mixed/repeated.mjs. Every test of fixed effects is Kenward-Roger, linear form by default
// (no second-derivative term, free of the parametrisation; SAS DDFM=KR for TYPE=UN, mmrm "Kenward-Roger-Linear";
// QUESTIONS.md 19 November, mixed-2), Satterthwaite only where Kenward-Roger fails, and the object says so
// (`method`, `fallback`, `dfFallback`). Estimated marginal means at the mean of each covariate over the rows used
// (as emmeans). With `log` the model is fitted on natural logs: means are geometric, effects are ratios.
// Result shape as growth in mixed.mjs (README.md, "Every result object"); the random-effect parts are replaced by
// the fitted covariance over the visits (`covariance`).
//
// Few subjects (cluster audit, 19 November 2026): with the unstructured pattern and subjects - groups - covariates <= visits, the
// result keeps its estimates and means but `test` is null (`testReason` and caution 'mmrm_few_subjects_withheld'), and every pair
// has no P or interval (`reason`, class C7). Not simulated: other patterns (never withheld), subjects with missed visits (a subject
// with one reading counts as a subject), and a Satterthwaite df asked for by option (withheld all the same).
//
// Role (QUESTIONS.md "Spec merge 4" item 4; TA-G2-3 proposal bullet; choice-map.md): a mixed model is the main result
// only in a REPLACES row of the choice map. No REPLACES row names a residual covariance pattern (row 72 names
// "a covariance over time without structure (MMRM)" as later, not v1), so this result is a SENSITIVITY everywhere:
// `role.main` false. The fallback ladder of 7.18 is not sourced: a fit that fails is refused with the engine's reason,
// never refitted with another pattern.
import { load as loadResults, pDisplay, resultClass, sortLevels } from './results.mjs';
import { loadLinalg } from '../linalg/linalg.mjs';
import { loadDist } from '../lm/boost-dist.mjs';
import { designMatrix } from '../lm/lm.mjs';
import { createRepeated, STRUCTURES } from '../mixed/repeated.mjs';

const ALPHA = 0.05, LEVEL = 0.95;
// Few subjects for an unstructured covariance (QUESTIONS.md 19 November, "cluster audit: mmrm withheld"): when subjects - groups -
// covariates <= visits the Kenward-Roger F rejected 7.5% of the time at 0.05 with no effect (test/cluster-audit.json, 3 subjects a
// group, 4 visits; 0.040 to 0.051 one subject a group higher and above). Estimates are kept; every P and interval is withheld.
export const FEW_SUBJECTS = 'mmrm_few_subjects_withheld';
const sum = a => a.reduce((s, v) => s + v, 0);
const mean = a => sum(a) / a.length;
const variance = a => { const m = mean(a); return sum(a.map(v => (v - m) * (v - m))) / (a.length - 1); };
const median = a => { const s = [...a].sort((x, y) => x - y), h = s.length >> 1; return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2; };
const refuse = (analysis, reason, extra = {}) => ({ ok: false, analysis, reason, ...extra });
const broad = c => (/^C[123]$|C0_difference/.test(c) ? 'difference' : /^C[45]$|C0_inconclusive/.test(c) ? 'inconclusive' : c);
const isNum = v => typeof v === 'number' && Number.isFinite(v);
const blank = v => v === null || v === undefined || v === '' || (typeof v === 'number' && Number.isNaN(v));
const keyOf = v => String(v);
function levelsOf(keys, given) {
  if (Array.isArray(given)) { const g = given.map(keyOf); return new Set(g).size === g.length ? g : null; }
  const set = [...new Set(keys)];
  return sortLevels(set);   // number labels by value, the one rule of units.mjs
}
export const ROLE = { main: false, as: 'sensitivity', basis: 'choice_map_replaces_rows_only', decision: 'spec_merge_4_item_4', replacesRows: [] };

export function createRepeatedResults({ rep, dist, holm }) {
  const q975 = df => dist.tInv(1 - (1 - LEVEL) / 2, df);

  /** data: columns, one row per reading (a blank reading is a missing reading, left out and counted).
   *  options: { response, group, time, subject, covariates: [names], structure (one of STRUCTURES; default
   *  'unstructured'), times (visit labels in time order; else numeric or sorted order), order (group labels),
   *  control (label of `group`, default the first), log, sesoi, df ('kenward-roger' default, or 'satterthwaite'),
   *  kenwardRoger ('linear' default, or 'second-order') }.
   *  Model: y ~ covariates + group * visit, visit as categories, Var(e_i) from the pattern over the visits.
   *  Reports the group x visit interaction (one joint F), each group against the control at every visit (Holm across
   *  all of them; the last visit marked), the estimated marginal mean of every group at every visit, and the fitted
   *  covariance and correlation over the visits. */
  function mmrm(data, o) {
    o = o && typeof o === 'object' ? o : {};
    const A = 'mmrm', { group, time, subject } = o, log = !!o.log;
    const cov = Array.isArray(o.covariates) ? o.covariates : o.covariates == null ? [] : null;
    if (!data || typeof data !== 'object' || cov === null || typeof o.response !== 'string') return refuse(A, 'bad_columns');
    const names = [o.response, group, time, subject, ...cov];
    if (!names.every(k => typeof k === 'string' && Array.isArray(data[k])) || new Set(names).size !== names.length) return refuse(A, 'bad_columns');
    const n = data[o.response].length;
    if (!names.every(k => data[k].length === n)) return refuse(A, 'columns_differ_in_length');
    const structure = o.structure != null ? o.structure : 'unstructured';
    if (!STRUCTURES.includes(structure)) return refuse(A, 'bad_structure');
    if (o.df != null && o.df !== 'kenward-roger' && o.df !== 'satterthwaite') return refuse(A, 'bad_df_method');
    const krKind = o.kenwardRoger != null ? o.kenwardRoger : 'linear';
    if (krKind !== 'linear' && krKind !== 'second-order') return refuse(A, 'bad_kenward_roger');
    const yAll = data[o.response];
    if (yAll.some(v => !blank(v) && !isNum(v))) return refuse(A, 'values_not_numbers');
    const rows = yAll.map((_, i) => i).filter(i => !blank(yAll[i]));
    if (rows.some(i => [group, time, subject].some(c => blank(data[c][i])))) return refuse(A, 'missing_values');
    if (rows.some(i => cov.some(c => !isNum(data[c][i])))) return refuse(A, 'missing_values');
    if (log && rows.some(i => yAll[i] <= 0)) return refuse(A, 'log_needs_positive_values');
    const gk = rows.map(i => keyOf(data[group][i])), tk = rows.map(i => keyOf(data[time][i])), sk = rows.map(i => keyOf(data[subject][i]));
    const gl = levelsOf(gk, o.order), tl = levelsOf(tk, o.times);
    if (!gl || !tl) return refuse(A, 'bad_levels');
    if (gk.some(k => !gl.includes(k)) || tk.some(k => !tl.includes(k))) return refuse(A, 'bad_levels');
    if (gl.length < 2 || tl.length < 2) return refuse(A, 'a_factor_has_one_level');
    if (structure === 'exponential' && !tl.every(t => t.trim() !== '' && Number.isFinite(Number(t)))) return refuse(A, 'exponential_needs_numeric_times');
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
    const yRaw = rows.map(i => yAll[i]), y = log ? yRaw.map(Math.log) : yRaw;
    const cells = [];
    for (const g of gl) for (const t of tl) {
      const v = yRaw.filter((_, r) => gk[r] === g && tk[r] === t);
      cells.push({ group: g, time: t, n: v.length, mean: v.length ? mean(v) : NaN, sd: v.length > 1 ? Math.sqrt(variance(v)) : NaN,
        ...(log && v.length ? { geometricMean: Math.exp(mean(v.map(Math.log))) } : {}) });
    }
    const perSubject = new Map(); sk.forEach(s => perSubject.set(s, (perSubject.get(s) || 0) + 1));
    const counts = { subjectsByGroup: subjectsBy, subjects: subjGroup.size, readings: rows.length, readingsByCell: cells.map(x => x.n),
      missingReadings: n - rows.length, incompleteSubjects: [...perSubject.values()].filter(k => k < tl.length).length };
    if (subjectsBy.some(k => k < 2)) return refuse(A, 'fewer_than_2_subjects', { resultClass: 'C7', counts, cells });
    if (cells.some(x => x.n === 0)) return refuse(A, 'empty_cell', { counts, cells });

    const few = structure === 'unstructured' && subjGroup.size - gl.length - cov.length <= tl.length;
    const levels = [ctl, ...gl.filter(g => g !== ctl)];
    const cols = { y, g: gk, t: tk, s: sk };
    cov.forEach((nm, j) => { cols['c' + j] = rows.map(i => data[nm][i]); });
    const covTerms = cov.map((_, j) => 'c' + j), covMeans = covTerms.map(k => mean(cols[k]));
    const terms = [...covTerms, 'g', 't', 'g:t'], factors = { g: levels, t: tl };
    let fit;
    try { fit = rep.fit({ response: 'y', terms, factors, repeated: { subject: 's', time: 't', structure, levels: tl }, kenwardRoger: krKind }, cols); }
    catch (e) { return refuse(A, 'model_not_fitted', { engineReason: 'bad_input', counts }); }
    if (!fit.ok) return refuse(A, 'model_not_fitted', { engineReason: fit.reason, counts });
    const spec = [];
    for (const g of gl) for (const t of tl) { const row = { g, t }; covTerms.forEach((k, j) => { row[k] = covMeans[j]; }); spec.push(row); }
    const grid = { y: spec.map(() => 0) };
    for (const k of Object.keys(spec[0])) grid[k] = spec.map(q => q[k]);
    const gd = designMatrix({ response: 'y', terms, factors }, grid);
    if (gd.names.join('|') !== fit.names.join('|')) return refuse(A, 'model_not_fitted', { engineReason: 'grid_mismatch', counts });
    const X = gd.X, b = fit.coefficients, opts = o.df ? { df: o.df } : {};
    const est = w => { let s = 0; w.forEach((v, j) => { if (v !== 0) s += v * b[j]; }); return s; };
    const quad = (w, V) => { let s = 0; w.forEach((a, i) => { if (a !== 0) w.forEach((c, j) => { if (c !== 0) s += a * V[i][j] * c; }); }); return s; };
    function one(w) {
      if (few) return { estimate: est(w), reason: FEW_SUBJECTS, p: NaN };
      const r = rep.test(fit, [w], opts), e = est(w);
      if (!r.ok) return { estimate: e, reason: r.reason, kenwardRoger: r.kenwardRoger, satterthwaite: r.satterthwaite, p: NaN };
      const se = Math.sqrt(quad(w, r.method === 'kenward-roger' ? fit.vcovAdj : fit.vcov)), half = q975(r.ddf) * se;
      return { estimate: e, se, df: r.ddf, t: Math.sign(e) * Math.sqrt(r.F), p: r.p, ci: [e - half, e + half], method: r.method, fallback: r.fallback };
    }
    function joint(W) {
      const r = rep.test(fit, W, opts);
      if (!r.ok) return { statistic: 'F', reason: r.reason, kenwardRoger: r.kenwardRoger, satterthwaite: r.satterthwaite, p: NaN };
      return { statistic: 'F', value: r.F, df: [r.ndf, r.ddf], scale: r.scale, method: r.method, fallback: r.fallback, sided: 'two', alpha: ALPHA, ...pDisplay(r.p) };
    }
    const cell = (gi, ti) => X[gi * tl.length + ti], minus = (a, c) => a.map((v, j) => v - c[j]), ci = gl.indexOf(ctl);
    const W = [];
    gl.forEach((g, gi) => { if (gi !== ci) for (let ti = 1; ti < tl.length; ti++) W.push(minus(minus(cell(gi, ti), cell(gi, 0)), minus(cell(ci, ti), cell(ci, 0)))); });
    const interaction = few ? null : joint(W);
    const kind = log ? 'ratio' : 'difference', tf = v => (log ? Math.exp(v) : v), nul = log ? 1 : 0;
    const raw = [];
    gl.forEach((g, gi) => { if (gi !== ci) tl.forEach((t, ti) => raw.push({ of: [gi, ci], groups: [g, ctl], time: t, ...one(minus(cell(gi, ti), cell(ci, ti))) })); });
    const adj = holm(raw.map(q => q.p), raw.length);
    const pairs = raw.map((q, k) => {
      if (q.reason) return { ...q, ...(few ? { estimate: tf(q.estimate), resultClass: 'C7' } : {}), pHolm: NaN };
      const cI = q.ci.map(tf), out = { ...q, estimate: tf(q.estimate), ci: cI, ...(log ? { seLog: q.se } : {}), ...pDisplay(q.p), pHolm: adj[k], pHolmShown: pDisplay(adj[k]).shown };
      if (log) delete out.se;
      out.resultClass = resultClass(cI, kind, o.sesoi, adj[k] < ALPHA);
      out.rangeNotAdjustedNote = (cI[0] > nul || cI[1] < nul) && !(adj[k] < ALPHA);
      return out;
    });
    const emm = [];
    gl.forEach((g, gi) => tl.forEach((t, ti) => {
      const r = one(cell(gi, ti));
      emm.push({ group: g, time: t, ...(r.reason ? (few ? (log ? { geometricMean: Math.exp(r.estimate), logEstimate: r.estimate, reason: r.reason } : { estimate: r.estimate, reason: r.reason }) : r) : log ? { geometricMean: Math.exp(r.estimate), ci: r.ci.map(Math.exp), logEstimate: r.estimate, seLog: r.se, df: r.df, method: r.method }
        : { estimate: r.estimate, se: r.se, df: r.df, ci: r.ci, method: r.method }) });
    }));
    const last = tl[tl.length - 1], lastPairs = pairs.filter(q => q.time === last);
    /* job stats-g7-s2 (10 Dec 2026): the planned primary contrast is the group difference at the last visit (Mallinckrodt et al. 2008;
       EMA CPMP/EWP/1776/99 Rev.1); the group x visit interaction above stays as a secondary result. Two groups: the Kenward-Roger t of
       that one difference. Three or more: the joint Kenward-Roger F of the groups at the last visit, then every pair of groups there,
       Holm-adjusted within those pairs. Same fit and same rep.test as every other contrast here. */
    const lt = tl.length - 1, lastW = [];
    gl.forEach((g, gi) => { if (gi !== ci) lastW.push(minus(cell(gi, lt), cell(ci, lt))); });
    const lastRaw = [];
    for (let a = 0; a < gl.length; a++) for (let c = a + 1; c < gl.length; c++) {
      const [i, j] = gl.length === 2 ? (a === ci ? [c, a] : [a, c]) : [c, a];
      lastRaw.push({ of: [i, j], groups: [gl[i], gl[j]], time: last, ...one(minus(cell(i, lt), cell(j, lt))) });
    }
    const lastAdj = gl.length > 2 ? holm(lastRaw.map(q => q.p), lastRaw.length) : lastRaw.map(q => q.p);
    const lastVisitPairs = lastRaw.map((q, k) => {
      if (q.reason) return { ...q, estimate: tf(q.estimate), pHolm: NaN };
      const cI = q.ci.map(tf), o2 = { ...q, estimate: tf(q.estimate), ci: cI, ...(log ? { seLog: q.se } : {}), ...pDisplay(q.p) };
      if (log) delete o2.se;
      if (gl.length > 2) { o2.pHolm = lastAdj[k]; o2.pHolmShown = pDisplay(lastAdj[k]).shown; }
      return o2;
    });
    const lastJoint = few ? null : gl.length > 2 ? joint(lastW) : null;
    const lastVisit = { time: last, role: 'primary', groups: gl.length, kind,
      ...(few ? { test: null, testReason: FEW_SUBJECTS } : gl.length > 2 ? { test: { ...lastJoint, of: 'groups_at_last_visit' } } : { test: null }),
      pairs: lastVisitPairs, adjustment: gl.length > 2 ? 'holm' : null };
    const fb = [interaction, ...raw].find(x => x && x.fallback);
    const out = { ok: true, analysis: A, scale: log ? 'log' : 'raw', role: { ...ROLE },
      model: { fixed: [...cov, 'group', 'time', 'group:time'], timeAs: 'categories', random: null, residualCovariance: structure, method: 'REML',
        df: o.df || 'kenward-roger', kenwardRoger: krKind, covariatesAt: 'mean_of_rows_used', fallbackLadder: 'not_sourced' },
      groups: gl.map((g, gi) => { const v = yRaw.filter((_, r) => gk[r] === g); return { name: g, subjects: subjectsBy[gi], readings: v.length, mean: mean(v), sd: v.length > 1 ? Math.sqrt(variance(v)) : NaN, median: median(v),
        ...(log ? { geometricMean: Math.exp(mean(v.map(Math.log))) } : {}) }; }),
      times: tl, control: ctl, cells,
      ...(few ? { test: null, testReason: FEW_SUBJECTS, cautions: [{ id: FEW_SUBJECTS, on: 'test' }] } : { test: { ...interaction, of: 'group_by_time_interaction' } }),
      effect: { kind, level: LEVEL, family: { adjustment: 'holm', size: pairs.length, of: 'each_group_against_control_at_each_time', control: ci }, pairs,
        atLastTime: { time: last, pairs: lastPairs.map(q => pairs.indexOf(q)) } },
      lastVisit, secondary: 'group_by_time_interaction',
      emmeans: emm,
      covariance: { structure, times: tl, matrix: fit.covariance, sd: fit.sd, corr: fit.corr, theta: fit.theta, thetaNames: fit.thetaNames, scale: log ? 'log' : 'raw' },
      checks: [
        { id: 'convergence', on: 'reml_fit', gradient: fit.convergence.gradient, decrement: fit.convergence.decrement, outcome: 'converged', switchesTest: false },
        { id: 'kenward_roger', on: 'reml_fit', kind: krKind, outcome: fit.kenwardRogerFailed ? 'failed_satterthwaite_used' : 'computed', switchesTest: false }],
      counts, dfFallback: fb ? fb.fallback : null,
      fit: { n: fit.n, subjects: fit.subjects, patterns: fit.patterns, criterion: fit.criterion, logLik: fit.logLik, coefficients: fit.coefficients, names: fit.names, aliased: fit.aliased } };
    if (gl.length === 2) out.resultClass = few ? 'C7' : lastPairs[0].reason ? 'not_computable' : lastPairs[0].resultClass;
    out.sensitivity = sensitivityLog(data, o, out);
    return out;
  }

  // The one sensitivity fixed in advance for a log result: the same model on the raw values (policy 9.2).
  function sensitivityLog(data, o, primary) {
    if (!o.log) return { id: null, reason: 'none_named_for_complete_data' };
    const raw = mmrm(data, { ...o, log: false, sesoi: null });
    if (!raw.ok) return { id: 'raw_scale', basis: 'policy_9_2', result: { ok: false, reason: raw.reason } };
    const a = primary.effect.pairs, b = raw.effect.pairs;
    if (raw.testReason) return { id: 'raw_scale', basis: 'policy_9_2', result: { test: null, testReason: raw.testReason, effect: raw.effect }, sameClass: null, reason: raw.testReason };
    if (a.some(x => x.reason) || b.some(x => x.reason)) return { id: 'raw_scale', basis: 'policy_9_2', result: { test: raw.test, effect: raw.effect }, sameClass: null, reason: 'a_contrast_not_computed' };
    const pc = a.map(x => broad(resultClass(x.ci, 'ratio', null, x.pHolm < ALPHA)));
    return { id: 'raw_scale', basis: 'policy_9_2', result: { test: raw.test, effect: raw.effect }, sameClass: b.every((x, i) => broad(x.resultClass) === pc[i]) };
  }

  return { mmrm };
}

// Loads every part once (Node or browser). In a browser pass the bytes: load({ linalgBytes, distBytes }).
let pending = null;
export function load(options = {}) {
  if (!pending) pending = (async () => {
    const base = await loadResults(options);
    let bytes = options.linalgBytes;
    if (!bytes) { const { readFileSync } = await import('node:fs'); bytes = readFileSync(new URL('../linalg/pkg/tally_linalg.wasm', import.meta.url)); }
    const [la, dist] = await Promise.all([loadLinalg(bytes), loadDist(options.distBytes)]);
    return createRepeatedResults({ rep: createRepeated({ la, dist }), dist, holm: base.holm });
  })().catch(e => { pending = null; throw e; });
  return pending;
}
