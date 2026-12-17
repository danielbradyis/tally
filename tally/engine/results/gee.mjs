// Tally engine, results: animals in shared holders (vials, cages), a yes/no, count or measured outcome
// compared between groups, on the GEE engine (../gee). MIT, Copyright (c) 2026 Daniel Brady. Clean-room.
// Keys, numbers and reason codes only; no visible words.
//
//   const C = await load();   C.clustered(data, options)
//   data    { groups: [control, other, ...], rows: [{ group, holder, value }], blocks (optional): [{ name, values: one per row }] }
//   options { outcome: 'binary' | 'count' | 'measure', theta (count only: negative binomial with this fixed theta;
//             without it Poisson), correlation ('exchangeable'), variance ('MD' | 'KC' | 'LZ' | 'FG' | 'KCMD'),
//             fgBound (FG only: b in (0, 1), default the engine's 0.75), sesoi, pairs ('control' default | 'all': every pair, 3+ groups) }
//
// Effect: odds ratio (binary, logit), rate ratio (count, log), difference (measure, identity), each group
// against the first, with a 95% interval from the GEE fit: exchangeable working correlation, Mancl-DeRouen
// sandwich, t on G - p df (gee NOTES, "Choices"). More than two groups: each against control with Holm, and
// the joint Wald F as information; as welch_anova, classes are per pair (no top-level class) and a pair whose
// interval excludes the null but whose Holm P does not carries rangeNotAdjustedNote (policy 4.4). Choices of 19 November 2026 (two advisers, two rounds; QUESTIONS.md):
// fewer than 5 holders is refused with C7 (no estimate); a holder found in two groups is refused; count
// defaults to Poisson with the robust variance; the residual checks are information only and never switch.
// FG and KCMD (../gee NOTES, round 4): KCMD is t on G - p as MD. FG gives each coefficient its own df (Fay and
// Graubard's d-tilde, saws d5; engine dfEach): each pair's interval and P use that pair's df, a pair with no df has
// no interval or P (reason fg_df_undefined, class not_computable), and with 3+ groups no joint F (fg_joint_test).
// Holm keeps the planned family size; a pair without P gets no pHolm. model states G, variance, dfMethod, df, dfEach.
// Blocks (job dead-paths-e2, 6 Dec 2026; the additive model on a yes or no from shared holders): each block a factor of main effects
// after the group (no interaction), levels in order of first appearance; the effects stay each group against the first, adjusted for
// the blocks. A block with one level, or a blank block value, is refused (block_has_one_level, missing_block); model.blocks names them.
// pairs 'all' (3 or more groups, the user named no control; job dead-paths-e2): every pair from the one fit, the log odds ratio
// b_j - b_i with variance c'Vc (V the fit's covariance), t on the fit's df, Holm across the k(k-1)/2 pairs; not with FG (no one df).
import { pDisplay, resultClass, maxOf, minOf } from './results.mjs';
import { createGee, MIN_CLUSTERS_FOR_P, FEW_CLUSTERS_WARN } from '../gee/gee.mjs';
import { loadLinalg } from '../linalg/linalg.mjs';
import { pooledRule, GEE_DF_MIN } from './normrule.mjs';
import { loadDist } from '../lm/boost-dist.mjs';

const ALPHA = 0.05, LEVEL = 0.95, HOLDER_RESIDUAL_LIMIT = 3, DISPERSION_LIMIT = 2;
const FAMILY = { binary: 'binomial', count: 'poisson', measure: 'gaussian' };
const MEASURE = { binomial: 'odds_ratio', poisson: 'rate_ratio', negativeBinomial: 'rate_ratio', gaussian: 'difference' };
const sum = a => a.reduce((s, v) => s + v, 0);
const mean = a => sum(a) / a.length;
const variance = a => { const m = mean(a); return sum(a.map(v => (v - m) * (v - m))) / (a.length - 1); };
const median = a => { const s = [...a].sort((x, y) => x - y), h = s.length >> 1; return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2; };
const isNum = v => typeof v === 'number' && Number.isFinite(v);
const blank = v => v == null || (typeof v === 'number' && !Number.isFinite(v)) || String(v).trim() === '';
const refuse = (reason, extra = {}) => ({ ok: false, analysis: 'clustered', reason, ...extra });
const code = s => String(s).replace(/-/g, '_');
const broad = c => (/^C[123]$|C0_difference/.test(c) ? 'difference' : /^C[45]$|C0_inconclusive/.test(c) ? 'inconclusive' : c);

const DF_METHOD = { MD: 'g_minus_p', KC: 'g_minus_p', KCMD: 'g_minus_p', LZ: 'g_minus_1', FG: 'fay_graubard_d5_per_coefficient' };

// A P that is NaN (FG pair without df) is left out of the ordering and gets NaN; m stays the planned size.
function holm(ps) {
  const m = ps.length, order = ps.map((p, i) => [p, i]).filter(([p]) => Number.isFinite(p)).sort((a, b) => a[0] - b[0]), out = new Array(m).fill(NaN);
  let run = 0;
  order.forEach(([p, i], r) => { run = Math.max(run, Math.min(1, (m - r) * p)); out[i] = run; });
  return out;
}

export function createClustered({ gee, Stats, dist }) {
  // Holders: key, group index, row indices; refuses a holder seen in two groups.
  function holdersOf(rows, gi) {
    const map = new Map();
    rows.forEach((r, i) => { const k = typeof r.holder + ':' + r.holder; if (!map.has(k)) map.set(k, { holder: r.holder, groups: new Set(), rows: [] }); const h = map.get(k); h.groups.add(gi[i]); h.rows.push(i); });
    return [...map.values()];
  }

  function swCheck(res) {
    const on = 'holder_mean_residuals_from_group_means';
    const sw = res.length >= 3 ? Stats.shapiroWilk(res) : { ok: false, status: 'too_few_holders' };
    if (!sw.ok) return { id: 'residual_shape', method: 'shapiro_wilk', on, outcome: 'not_computable', reason: sw.status || 'not_computable', n: res.length, switchesTest: false };
    return { id: 'residual_shape', method: 'shapiro_wilk', on, statistic: 'W', value: sw.W, p: sw.p, threshold: ALPHA, outcome: sw.state, n: res.length, switchesTest: false };
  }

  // Information only (TA-R-5 spirit): never changes the test.
  function checks(f, family, y, holders, gi, k, vtype) {
    const out = [], e = f.pearson, phi = f.dispersion, a = f.correlation === 'exchangeable' ? f.alpha : 0;
    if (family === 'gaussian') {
      const by = Array.from({ length: k }, () => []);
      for (const h of holders) by[h.group].push(mean(h.rows.map(i => y[i] - f.fitted[i])));
      const res = [];
      // each holder's mean residual minus its group's mean of them, on the measured scale (one dispersion is fitted, so one
      // scale). Dividing by each group's own SD gave W 0.682677 for any 3 groups of 2 holders, whatever the data.
      const fed = [];
      for (const g of by) { if (g.length < 2) continue; fed.push(g.length); const m = mean(g); for (const v of g) res.push(v - m); }
      out.push(pooledRule('holder_mean_residuals_from_group_means', fed, res.length - fed.length, false, GEE_DF_MIN) || swCheck(res));   // not run below the sizes of normrule.mjs
    } else out.push({ id: 'residual_shape', outcome: 'not_applicable', reason: 'not_a_measured_outcome', switchesTest: false });
    if (family === 'poisson') out.push({ id: 'overdispersion', method: 'pearson_chi2_over_df', statistic: 'phi', value: phi, threshold: DISPERSION_LIMIT,
      outcome: phi > DISPERSION_LIMIT ? 'above' : 'not_above', switchesTest: false });
    if (family === 'binomial') {
      const same = holders.filter(h => h.rows.every(i => y[i] === y[h.rows[0]]));
      out.push({ id: 'holders_all_one_outcome', value: same.length, of: holders.length, allZero: same.filter(h => y[h.rows[0]] === 0).length,
        allOne: same.filter(h => y[h.rows[0]] === 1).length, switchesTest: false });
    }
    // Largest standardised holder residual under the working model: sum e / sqrt(n phi (1 + (n - 1) alpha)).
    let worst = null;
    for (const h of holders) {
      const n = h.rows.length, v = sum(h.rows.map(i => e[i])) / Math.sqrt(n * phi * (1 + (n - 1) * a));
      if (!worst || Math.abs(v) > Math.abs(worst.value)) worst = { holder: h.holder, group: h.group, value: v };
    }
    out.push({ id: 'largest_holder_residual', method: 'standardised_holder_sum_of_pearson_residuals', ...worst, threshold: HOLDER_RESIDUAL_LIMIT,
      outcome: Math.abs(worst.value) > HOLDER_RESIDUAL_LIMIT ? 'large' : 'not_large', switchesTest: false });
    out.push({ id: 'cluster_leverage', method: 'max_trace_of_holder_hat_matrix', value: f.maxLeverage, switchesTest: false });
    if (f.clusters < FEW_CLUSTERS_WARN) out.push({ id: 'few_holders', value: f.clusters, threshold: FEW_CLUSTERS_WARN, outcome: 'below', ...(vtype === 'MD' ? { note: 'md_can_be_conservative' } : {}), switchesTest: false });
    return out;
  }

  function fitWith(cols, family, theta, correlation, vtype, fgBound) {
    const bk = cols.blockKeys || [];
    try {
      return gee.fit({ response: 'y', terms: ['group', ...bk], factors: Object.assign({ group: cols.levels }, ...bk.map(b => ({ [b]: cols.blockLevels[b] }))), family, ...(theta != null ? { theta } : {}),
        cluster: 'holder', correlation, variance: vtype, ...(fgBound != null ? { fgBound } : {}), level: LEVEL }, cols);
    } catch (err) { return { ok: false, reason: 'fit_failed', detail: String(err && err.message) }; }
  }

  // Effect and class of each group against control from one fit.
  function effects(f, family, k, sesoi, all) {
    const ratio = family !== 'gaussian', kind = ratio ? 'ratio' : 'difference', tf = ratio ? Math.exp : v => v;
    const rows = [];
    if (all && k > 2) for (let i = 0; i < k; i++) for (let j = i + 1; j < k; j++) {
      const at = c => (c === 0 ? 0 : f.coefficients[c]), est = at(j) - at(i), V = f.cov;
      const vr = V[j][j] + (i ? V[i][i] - 2 * V[i][j] : 0), se = Math.sqrt(vr), t = est / se, q = dist.tInv(1 - (1 - LEVEL) / 2, f.df), p = dist.tTwoSided(t, f.df);
      rows.push({ of: [j, i], estimate: tf(est), ci: [tf(est - q * se), tf(est + q * se)], se, seScale: ratio ? 'log' : 'raw', t, df: f.df, p, ...pick(pDisplay(p)) });
    }
    else for (let j = 1; j < k; j++) {
      const ci = [tf(f.lower[j]), tf(f.upper[j])], df = f.dfEach[j], has = Number.isFinite(f.pValues[j]);
      rows.push({ of: [j, 0], estimate: tf(f.coefficients[j]), ci, se: f.se[j], seScale: ratio ? 'log' : 'raw', t: f.statistic[j], df, p: f.pValues[j],
        ...(has ? pick(pDisplay(f.pValues[j])) : { shown: null, belowFloor: false, reason: 'fg_df_undefined' }) });
    }
    const nul = ratio ? 1 : 0;
    if (k > 2) holm(rows.map(r => r.p)).forEach((p, i) => { const r = rows[i];
      const has = Number.isFinite(p);
      Object.assign(r, { pHolm: p, pHolmShown: has ? pDisplay(p).shown : null, resultClass: has ? resultClass(r.ci, kind, sesoi, p < ALPHA) : 'not_computable',
        rangeNotAdjustedNote: has && (r.ci[0] > nul || r.ci[1] < nul) && !(p < ALPHA) }); });
    else rows[0].resultClass = resultClass(rows[0].ci, kind, sesoi);
    return { kind, rows };
  }
  const pick = d => ({ shown: d.shown, belowFloor: d.belowFloor });
  // The model's estimated mean of each group (for a yes or no, the estimated share; job share-figure-build, 6 Dec 2026): every row's linear
  // predictor with its group changed to j, through the inverse link, averaged over the rows (standardisation over the rows' blocks; with no
  // block it is the inverse link of the intercept plus the group's coefficient). Checked against statsmodels GEE predict (tests/dead-paths-e2-refs.py).
  const LINKS = { logit: [m => Math.log(m / (1 - m)), e => 1 / (1 + Math.exp(-e))], log: [Math.log, Math.exp], identity: [v => v, v => v] };
  function marginals(f, gi, k) {
    const L = LINKS[f.link];
    if (!L || !Array.isArray(f.fitted) || f.fitted.length !== gi.length) return null;
    const b = j => (j ? f.coefficients[j] : 0), eta = f.fitted.map(L[0]);
    if (!eta.every(Number.isFinite)) return null;
    return Array.from({ length: k }, (_, j) => eta.reduce((s, e, i) => s + L[1](e - b(gi[i]) + b(j)), 0) / eta.length);
  }
  // The engine's R-check status of this configuration ('reference' or 'selfOnly' with codes), passed on unchanged.
  const validity = f => ({ validated: f.validated, ...(f.unvalidatedBecause ? { unvalidatedBecause: f.unvalidatedBecause.map(code) } : {}) });

  function clustered(data, options = {}) {
    if (!data || !Array.isArray(data.groups) || !Array.isArray(data.rows)) return refuse('wrong_number_of_groups');
    const names = data.groups, rows = data.rows;
    if (names.length < 2 || new Set(names.map(String)).size !== names.length) return refuse('wrong_number_of_groups');
    const outcome = options.outcome;
    if (!FAMILY[outcome]) return refuse('bad_outcome');
    const theta = options.theta;
    if (theta != null && (outcome !== 'count' || !(isNum(theta) && theta > 0))) return refuse('bad_theta');
    const family = outcome === 'count' && theta != null ? 'negativeBinomial' : FAMILY[outcome];
    const correlation = options.correlation ?? 'exchangeable', vtype = options.variance ?? 'MD';
    if (!['independence', 'exchangeable'].includes(correlation)) return refuse('bad_correlation');
    if (!['MD', 'KC', 'LZ', 'FG', 'KCMD'].includes(vtype)) return refuse('bad_variance');
    const fgBound = options.fgBound;
    if (fgBound != null && (vtype !== 'FG' || !(isNum(fgBound) && fgBound > 0 && fgBound < 1))) return refuse('bad_fg_bound');
    if (rows.some(r => !r || !isNum(r.value))) return refuse('values_not_numbers');
    if (rows.some(r => blank(r.holder))) return refuse('missing_holder');
    const key = new Map(names.map((n, i) => [String(n), i])), gi = rows.map(r => key.get(String(r.group)));
    if (gi.some(i => i === undefined)) return refuse('group_not_valid');
    if (outcome === 'binary' && rows.some(r => r.value !== 0 && r.value !== 1)) return refuse('binary_needs_0_or_1');
    if (outcome === 'count' && rows.some(r => !Number.isInteger(r.value) || r.value < 0)) return refuse('count_needs_whole_numbers');
    const k = names.length, hs = holdersOf(rows, gi);
    const mixed = hs.filter(h => h.groups.size > 1);
    if (mixed.length) return refuse('holder_in_two_groups', { holders: mixed.map(h => h.holder) });
    hs.forEach(h => { h.group = gi[h.rows[0]]; });
    const nBy = names.map((_, j) => gi.filter(i => i === j).length), hBy = names.map((_, j) => hs.filter(h => h.group === j).length);
    const counts = { byGroup: nBy, total: rows.length, holders: { byGroup: hBy, total: hs.length },
      holderSizes: hs.map(h => ({ holder: h.holder, group: h.group, n: h.rows.length })) };
    if (nBy.some(n => !n)) return refuse('empty_group', { resultClass: 'C7', counts });
    if (hs.length < MIN_CLUSTERS_FOR_P) return refuse('fewer_than_5_holders', { resultClass: 'C7', counts });
    if (hBy.some(n => n < 2)) return refuse('a_group_has_fewer_than_2_holders', { resultClass: 'C7', counts });

    const cols = { y: rows.map(r => r.value), group: rows.map(r => String(r.group)), holder: rows.map(r => typeof r.holder + ':' + r.holder), levels: names.map(String) };
    const blocks = data.blocks === undefined ? [] : data.blocks;
    if (!Array.isArray(blocks) || blocks.some(b => !b || typeof b.name !== 'string' || !Array.isArray(b.values) || b.values.length !== rows.length)) return refuse('bad_blocks');
    if (blocks.some(b => b.values.some(blank))) return refuse('missing_block', { counts });
    cols.blockKeys = blocks.map((b, i) => 'block' + (i + 1)); cols.blockLevels = {};
    for (const [i, b] of blocks.entries()) { const key = cols.blockKeys[i], v = b.values.map(String), lv = [...new Set(v)];
      if (lv.length < 2) return refuse('block_has_one_level', { block: b.name, counts }); cols[key] = v; cols.blockLevels[key] = lv; }
    const f = fitWith(cols, family, theta, correlation, vtype, fgBound);
    if (!f.ok) return refuse(code(f.reason), { resultClass: 'C7', counts, ...(f.detail ? { detail: f.detail } : {}) });
    if (!f.inference) return refuse('too_few_holders_for_groups', { resultClass: 'C7', counts, df: f.clusters - f.p });

    const all = options.pairs === 'all';
    if (options.pairs !== undefined && !['all', 'control'].includes(options.pairs)) return refuse('bad_pairs');
    if (all && vtype === 'FG') return refuse('bad_pairs');
    const y = cols.y, sesoi = options.sesoi, eff = effects(f, family, k, sesoi, all), measure = MEASURE[family];
    const method = `gee_${correlation}_${vtype.toLowerCase()}`;
    const mg = marginals(f, gi, k);
    const groups = names.map((nm, j) => {
      const v = y.filter((_, i) => gi[i] === j), sizes = hs.filter(h => h.group === j).map(h => h.rows.length);
      return { name: nm, n: v.length, holders: sizes.length, mean: mean(v), sd: v.length > 1 ? Math.sqrt(variance(v)) : NaN, median: median(v),
        holderSize: { min: minOf(sizes), max: maxOf(sizes), median: median(sizes) }, ...(mg ? { marginal: mg[j] } : {}) };
    });
    let effect, test, cls;
    if (k === 2) {
      const r = eff.rows[0];
      effect = { kind: eff.kind, measure, estimate: r.estimate, ci: r.ci, level: LEVEL, of: [1, 0], method, se: r.se, seScale: r.seScale };
      test = { statistic: 't', value: r.t, df: r.df, sided: 'two', alpha: ALPHA, p: r.p, shown: r.shown, belowFloor: r.belowFloor, ...(r.reason ? { reason: r.reason } : {}) };
      cls = r.resultClass;
    } else {
      const q = k - 1, w = gee.wald(f, Array.from({ length: q }, (_, i) => Array.from({ length: f.p }, (_, c) => (c === i + 1 ? 1 : 0))));
      effect = { kind: eff.kind, measure, level: LEVEL, method, family: all && k > 2 ? { adjustment: 'holm', size: eff.rows.length, of: 'all_pairs' } : { adjustment: 'holm', size: q, of: 'each_against_control', control: 0 }, pairs: eff.rows };
      const pd = w.ok ? pDisplay(w.pValue) : { shown: null, belowFloor: false };
      test = w.ok ? { statistic: 'F', value: w.statistic, df: [w.df1, w.df2], sided: 'two', alpha: ALPHA, p: w.pValue, shown: pd.shown, belowFloor: pd.belowFloor, role: 'information' }
        : { statistic: 'F', value: NaN, df: [q, vtype === 'FG' ? null : f.df], p: NaN, shown: null, belowFloor: false, role: 'information', reason: code(w.reason) };
    }
    // Sensitivity fixed in advance: the same model with the independence working correlation.
    let sensitivity = { id: null, reason: 'primary_is_independence' };
    if (correlation !== 'independence') {
      const g = fitWith(cols, family, theta, 'independence', vtype, fgBound);
      if (g.ok && g.inference) {
        const se = effects(g, family, k, sesoi, all);
        const same = se.rows.every((r, i) => broad(r.resultClass) === broad(eff.rows[i].resultClass));
        sensitivity = { id: 'independence_working_correlation', basis: 'working_correlation',
          result: { pairs: se.rows.map(r => ({ of: r.of, estimate: r.estimate, ci: r.ci, p: r.p, shown: r.shown, resultClass: r.resultClass,
          ...(r.pHolm != null ? { pHolm: r.pHolm, pHolmShown: r.pHolmShown, rangeNotAdjustedNote: r.rangeNotAdjustedNote } : {}) })), ...validity(g) }, sameClass: same };
      } else sensitivity = { id: 'independence_working_correlation', result: null, reason: code(g.reason || 'no_inference') };
    }
    return { ok: true, analysis: 'clustered', scale: family === 'gaussian' ? 'raw' : 'log', outcome, family, link: f.link, groups, effect, test, ...(k === 2 ? { resultClass: cls } : {}),
      model: { correlation, alpha: f.alpha, variance: vtype, G: f.clusters, dfMethod: DF_METHOD[vtype], df: vtype === 'FG' ? null : f.df, dfEach: f.dfEach.slice(),
        ...(vtype === 'FG' ? { fgBound: f.fgBound } : {}), clusterSizeCV: f.clusterSizeCV, ...(blocks.length ? { blocks: blocks.map(b => b.name) } : {}), dispersion: f.dispersion, theta: f.theta, iterations: f.iterations, holders: f.clusters, n: f.n },
      ...validity(f), checks: checks(f, family, y, hs, gi, k, vtype), sensitivity, counts, warnings: f.warnings.map(code) };
  }
  return { clustered };
}

let pending = null;
export function load(options = {}) {
  if (!pending) pending = (async () => {
    const wasm = new URL('../linalg/pkg/tally_linalg.wasm', import.meta.url);
    const inNode = typeof process !== 'undefined' && !!(process.versions && process.versions.node);
    const wasmSource = options.linalgBytes || (inNode ? import('node:fs').then(fs => fs.readFileSync(wasm)) : wasm);
    const [la, dist] = await Promise.all([loadLinalg(wasmSource), loadDist(options.distBytes)]);
    if (!globalThis.Stats) await import('../../source/web/stats.js');
    return createClustered({ gee: createGee({ la, dist }), Stats: globalThis.Stats, dist });
  })().catch(e => { pending = null; throw e; });
  return pending;
}
