// Tally engine, results: how fast a yes/no or a count changes over time, compared between groups, for
// subjects measured repeatedly (CHOOSER-GAPS pattern 4), on the GEE engine (../gee). MIT, Copyright (c) 2026
// Daniel Brady. Clean-room. Keys, numbers and reason codes only; no visible words.
//
//   const S = await load();   S.geeslope(data, options)   (browser: load({ linalgBytes, distBytes }))
//   data    columns: { [response]: [...], [group]: [...], [time]: [...], [subject]: [...] }
//   options { outcome: 'binary' | 'count', response, group, time, subject (column names), control (a group
//             level; default the first level seen), levels (all group levels, control first; optional),
//             theta (count only: negative binomial with this fixed theta; without it Poisson), sesoi (a ratio) }
//
// Model: y ~ group + time + group:time, time numeric (as given, not centred: the reported quantities do not
// depend on centring); binomial logit (binary) or Poisson log (count) with the dispersion estimated;
// exchangeable working correlation within a subject; Mancl-DeRouen sandwich; t on G - p df, p = 2k
// (QUESTIONS 19 November 2026: "GEE defaults" and "few-cluster rule"). Main test: the group x time
// coefficient, reported as a ratio of odds ratios (or rate ratios) per unit of time, each group against
// control; more than two groups: Holm across groups, classes per pair, joint Wald F as information (as
// clustered). Also, as information: the odds ratio (rate ratio) per unit of time within each group.
// Refusals: fewer than 5 subjects (MIN_CLUSTERS_FOR_P), G - p < 1, a group with fewer than 2 subjects, a
// subject in two groups, a group whose times do not vary, an outcome that does not vary in a group, and
// the engine's separation and boundary codes. Sensitivity fixed in advance: independence working correlation.
import { pDisplay, resultClass, maxOf, minOf } from './results.mjs';
import { createGee, MIN_CLUSTERS_FOR_P, FEW_CLUSTERS_WARN } from '../gee/gee.mjs';
import { loadLinalg } from '../linalg/linalg.mjs';
import { loadDist } from '../lm/boost-dist.mjs';

const A = 'geeslope', ALPHA = 0.05, LEVEL = 0.95, DISPERSION_LIMIT = 2;
const sum = a => a.reduce((s, v) => s + v, 0);
const isNum = v => typeof v === 'number' && Number.isFinite(v);
const blank = v => v == null || (typeof v === 'number' && !Number.isFinite(v)) || String(v).trim() === '';
const refuse = (reason, extra = {}) => ({ ok: false, analysis: A, reason, ...extra });
const code = s => String(s).replace(/-/g, '_');
const broad = c => (/^C[123]$|C0_difference/.test(c) ? 'difference' : /^C[45]$|C0_inconclusive/.test(c) ? 'inconclusive' : c);
const pick = d => ({ shown: d.shown, belowFloor: d.belowFloor });

function holm(ps) {
  const m = ps.length, order = ps.map((p, i) => [p, i]).sort((a, b) => a[0] - b[0]), out = new Array(m);
  let run = 0;
  order.forEach(([p, i], r) => { run = Math.max(run, Math.min(1, (m - r) * p)); out[i] = run; });
  return out;
}

export function createGeeSlope({ gee, dist }) {
  function fitWith(cols, levels, family, theta, correlation) {
    try {
      return gee.fit({ response: 'y', terms: ['group', 'time', 'group:time'], factors: { group: levels }, family, ...(theta != null ? { theta } : {}),
        cluster: 'subject', correlation, variance: 'MD', level: LEVEL }, cols);
    } catch (err) { return { ok: false, reason: 'fit_failed', detail: String(err && err.message) }; }
  }

  // Column positions of time and of each group:time (levels 2..k), read from the engine's names.
  const ix = (f, k) => ({ time: f.names.indexOf('time'), inter: Array.from({ length: k - 1 }, (_, j) => f.names.indexOf('group' + f.levels[j + 1] + ':time')) });

  // Linear combination L'b with its MD standard error, t on the fit's df.
  function combo(f, L) {
    const est = sum(L.map((l, i) => l * f.coefficients[i]));
    let v = 0; for (let a = 0; a < L.length; a++) for (let b = 0; b < L.length; b++) v += L[a] * L[b] * f.cov[a][b];
    const se = Math.sqrt(v), t = est / se, q = dist.tInv(1 - (1 - LEVEL) / 2, f.df);
    return { est, se, t, p: dist.tTwoSided(t, f.df), lower: est - q * se, upper: est + q * se };
  }

  // Ratio per unit time of each group against control (the interaction), with classes.
  function effects(f, k, sesoi) {
    const { inter } = ix(f, k), rows = inter.map((c, j) => ({
      of: [j + 1, 0], estimate: Math.exp(f.coefficients[c]), ci: [Math.exp(f.lower[c]), Math.exp(f.upper[c])], se: f.se[c], seScale: 'log',
      t: f.statistic[c], df: f.df, p: f.pValues[c], ...pick(pDisplay(f.pValues[c])) }));
    if (k > 2) holm(rows.map(r => r.p)).forEach((p, i) => { const r = rows[i];
      Object.assign(r, { pHolm: p, pHolmShown: pDisplay(p).shown, resultClass: resultClass(r.ci, 'ratio', sesoi, p < ALPHA),
        rangeNotAdjustedNote: (r.ci[0] > 1 || r.ci[1] < 1) && !(p < ALPHA) }); });
    else rows[0].resultClass = resultClass(rows[0].ci, 'ratio', sesoi);
    return rows;
  }

  function geeslope(data, options = {}) {
    const o = options && typeof options === 'object' ? options : {};
    const { outcome, response, group, time, subject } = o;
    if (outcome !== 'binary' && outcome !== 'count') return refuse('bad_outcome');
    const names = [response, group, time, subject];
    if (!data || typeof data !== 'object' || !names.every(k => typeof k === 'string' && Array.isArray(data[k]))) return refuse('bad_columns');
    if (new Set(names).size !== 4) return refuse('bad_columns');
    const n = data[response].length;
    if (names.some(k => data[k].length !== n)) return refuse('columns_differ_in_length');
    if (!n) return refuse('no_rows');
    const theta = o.theta;
    if (theta != null && (outcome !== 'count' || !(isNum(theta) && theta > 0))) return refuse('bad_theta');
    const family = outcome === 'binary' ? 'binomial' : theta != null ? 'negativeBinomial' : 'poisson';
    const y = data[response], tm = data[time], gr = data[group], sb = data[subject];
    if (y.some(v => !isNum(v))) return refuse('values_not_numbers');
    if (tm.some(v => !isNum(v))) return refuse('times_not_numbers');
    if (gr.some(blank)) return refuse('missing_group');
    if (sb.some(blank)) return refuse('missing_subject');
    if (outcome === 'binary' && y.some(v => v !== 0 && v !== 1)) return refuse('binary_needs_0_or_1');
    if (outcome === 'count' && y.some(v => !Number.isInteger(v) || v < 0)) return refuse('count_needs_whole_numbers');

    // Group levels: given (control first), or in order of first appearance with control moved first.
    let levels;
    if (o.levels != null) {
      if (!Array.isArray(o.levels) || new Set(o.levels.map(String)).size !== o.levels.length) return refuse('bad_levels');
      levels = o.levels.map(String);
      if (gr.some(g => !levels.includes(String(g)))) return refuse('group_not_valid');
      if (o.control != null && String(o.control) !== levels[0]) return refuse('control_not_first_level');
    } else {
      levels = [...new Set(gr.map(String))];
      if (o.control != null) { const c = String(o.control); if (!levels.includes(c)) return refuse('control_not_found'); levels = [c, ...levels.filter(l => l !== c)]; }
    }
    const k = levels.length;
    if (k < 2) return refuse('wrong_number_of_groups');
    const gi = gr.map(g => levels.indexOf(String(g)));

    // Subjects: one group each.
    const subs = new Map();
    sb.forEach((s, i) => { const key = typeof s + ':' + s; if (!subs.has(key)) subs.set(key, { subject: s, groups: new Set(), rows: [] }); const h = subs.get(key); h.groups.add(gi[i]); h.rows.push(i); });
    const hs = [...subs.values()], mixed = hs.filter(h => h.groups.size > 1);
    if (mixed.length) return refuse('subject_in_two_groups', { subjects: mixed.map(h => h.subject) });
    hs.forEach(h => { h.group = gi[h.rows[0]]; });
    const rowsBy = levels.map((_, j) => gi.reduce((a, g, i) => (g === j ? (a.push(i), a) : a), []));
    const sBy = levels.map((_, j) => hs.filter(h => h.group === j).length);
    const counts = { byGroup: rowsBy.map(r => r.length), total: n, subjects: { byGroup: sBy, total: hs.length },
      subjectSizes: hs.map(h => ({ subject: h.subject, group: h.group, n: h.rows.length })) };
    if (rowsBy.some(r => !r.length)) return refuse('empty_group', { resultClass: 'C7', counts });
    if (hs.length < MIN_CLUSTERS_FOR_P) return refuse('fewer_than_5_subjects', { resultClass: 'C7', counts });
    if (sBy.some(s => s < 2)) return refuse('a_group_has_fewer_than_2_subjects', { resultClass: 'C7', counts });
    const p = 2 * k;
    if (hs.length - p < 1) return refuse('too_few_subjects_for_groups', { resultClass: 'C7', counts, df: hs.length - p });
    // A slope needs times that vary within each group; a yes/no or count that never varies in a group has no rate.
    const flat = rowsBy.map((r, j) => (new Set(r.map(i => tm[i])).size < 2 ? j : -1)).filter(j => j >= 0);
    if (flat.length) return refuse('time_has_no_variation', { resultClass: 'C7', counts, groups: flat });
    const still = rowsBy.map((r, j) => (r.every(i => y[i] === y[r[0]]) ? j : -1)).filter(j => j >= 0);
    if (still.length) return refuse(family === 'binomial' ? 'separation' : 'outcome_constant_in_a_group', { resultClass: 'C7', counts, groups: still });

    const cols = { y: y.slice(), group: gi.map(j => levels[j]), time: tm.slice(), subject: sb.map(s => typeof s + ':' + s) };
    const f = fitWith(cols, levels, family, theta, 'exchangeable');
    if (f.ok) f.levels = levels;
    if (!f.ok) return refuse(code(f.reason), { resultClass: 'C7', counts, ...(f.detail ? { detail: f.detail } : {}) });
    if (!f.inference) return refuse('too_few_subjects_for_groups', { resultClass: 'C7', counts, df: f.clusters - f.p });

    const sesoi = o.sesoi, rows = effects(f, k, sesoi), measure = family === 'binomial' ? 'odds_ratio_per_unit_time_ratio' : 'rate_ratio_per_unit_time_ratio';
    const method = 'gee_exchangeable_md', { time: ct, inter } = ix(f, k);
    const groups = levels.map((nm, j) => {
      const L = new Array(f.p).fill(0); L[ct] = 1; if (j > 0) L[inter[j - 1]] = 1;
      const c = combo(f, L), v = rowsBy[j].map(i => y[i]), ts = rowsBy[j].map(i => tm[i]);
      return { name: nm, n: v.length, subjects: sBy[j], mean: sum(v) / v.length, times: { min: minOf(ts), max: maxOf(ts), distinct: new Set(ts).size },
        perUnitTime: { measure: family === 'binomial' ? 'odds_ratio' : 'rate_ratio', estimate: Math.exp(c.est), ci: [Math.exp(c.lower), Math.exp(c.upper)],
          se: c.se, seScale: 'log', t: c.t, df: f.df, p: c.p, ...pick(pDisplay(c.p)), role: 'information' } };
    });
    let effect, test, cls;
    if (k === 2) {
      const r = rows[0];
      effect = { kind: 'ratio', measure, estimate: r.estimate, ci: r.ci, level: LEVEL, of: [1, 0], method, se: r.se, seScale: r.seScale, term: 'group_x_time' };
      test = { statistic: 't', value: r.t, df: r.df, sided: 'two', alpha: ALPHA, p: r.p, shown: r.shown, belowFloor: r.belowFloor };
      cls = r.resultClass;
    } else {
      const w = gee.wald(f, inter.map(c => Array.from({ length: f.p }, (_, i) => (i === c ? 1 : 0))));
      effect = { kind: 'ratio', measure, level: LEVEL, method, term: 'group_x_time', family: { adjustment: 'holm', size: k - 1, of: 'each_against_control', control: 0 }, pairs: rows };
      const pd = w.ok ? pDisplay(w.pValue) : { shown: null, belowFloor: false };
      test = w.ok ? { statistic: 'F', value: w.statistic, df: [w.df1, w.df2], sided: 'two', alpha: ALPHA, p: w.pValue, shown: pd.shown, belowFloor: pd.belowFloor, role: 'information' }
        : { statistic: 'F', value: NaN, df: [k - 1, f.df], p: NaN, shown: null, belowFloor: false, role: 'information', reason: code(w.reason) };
    }
    let sensitivity;
    const g = fitWith(cols, levels, family, theta, 'independence');
    if (g.ok) g.levels = levels;
    if (g.ok && g.inference) {
      const sr = effects(g, k, sesoi);
      sensitivity = { id: 'independence_working_correlation', basis: 'working_correlation', sameClass: sr.every((r, i) => broad(r.resultClass) === broad(rows[i].resultClass)),
        result: { pairs: sr.map(r => ({ of: r.of, estimate: r.estimate, ci: r.ci, p: r.p, shown: r.shown, resultClass: r.resultClass,
          ...(r.pHolm != null ? { pHolm: r.pHolm, pHolmShown: r.pHolmShown, rangeNotAdjustedNote: r.rangeNotAdjustedNote } : {}) })) } };
    } else sensitivity = { id: 'independence_working_correlation', result: null, reason: code(g.reason || 'no_inference') };

    const checks = [];
    if (family === 'poisson') checks.push({ id: 'overdispersion', method: 'pearson_chi2_over_df', statistic: 'phi', value: f.dispersion, threshold: DISPERSION_LIMIT,
      outcome: f.dispersion > DISPERSION_LIMIT ? 'above' : 'not_above', note: 'robust_variance_holds', switchesTest: false });
    checks.push({ id: 'cluster_leverage', method: 'max_trace_of_subject_hat_matrix', value: f.maxLeverage, switchesTest: false });
    if (f.df < 5) checks.push({ id: 'few_df', value: f.df, threshold: 5, outcome: 'below', switchesTest: false });
    if (f.clusters < FEW_CLUSTERS_WARN) checks.push({ id: 'few_subjects', value: f.clusters, threshold: FEW_CLUSTERS_WARN, outcome: 'below', note: 'md_can_be_conservative', switchesTest: false });

    return { ok: true, analysis: A, scale: 'log', outcome, family, link: f.link, groups, effect, test, ...(k === 2 ? { resultClass: cls } : {}),
      model: { terms: ['group', 'time', 'group:time'], names: f.names, coefficients: f.coefficients, correlation: 'exchangeable', alpha: f.alpha, variance: 'MD',
        df: f.df, dispersion: f.dispersion, theta: f.theta, iterations: f.iterations, subjects: f.clusters, n: f.n },
      checks, sensitivity, counts, warnings: f.warnings.map(code),
      validated: family === 'negativeBinomial' ? 'selfOnly' : 'reference', ...(family === 'negativeBinomial' ? { unvalidatedBecause: ['negative-binomial'] } : {}) };
  }
  return { geeslope };
}

let pending = null;
// load({ linalgBytes, distBytes }): in a browser pass the bytes (as gee.mjs); in Node without them both files are read from disk.
export function load(options = {}) {
  if (!pending) pending = (async () => {
    const wasm = new URL('../linalg/pkg/tally_linalg.wasm', import.meta.url);
    const inNode = typeof process !== 'undefined' && !!(process.versions && process.versions.node);
    const wasmSource = options.linalgBytes || (inNode ? import('node:fs').then(fs => fs.readFileSync(wasm)) : wasm);
    const [la, dist] = await Promise.all([loadLinalg(wasmSource), loadDist(options.distBytes)]);
    return createGeeSlope({ gee: createGee({ la, dist }), dist });
  })().catch(e => { pending = null; throw e; });
  return pending;
}
