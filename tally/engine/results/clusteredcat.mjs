// Tally engine, results: a category from units that share holders (litters, cages, wells), groups that vary between holders.
// MIT, Copyright (c) 2026 Daniel Brady. Clean-room. Keys, numbers and reason codes only; no visible words.
//
//   clusteredcat(data, options)   baseline-category multinomial logit, group as the predictor, cluster-robust variance by holder
//
// Decided in tally/engine/CHOOSER-GAPS.md pattern 5 (QUESTIONS.md "clustered categorical result", 2026-11-19), and moved
// onto the project's few-cluster rule on 2026-11-19 (QUESTIONS.md "clusteredcat between holders on the CR2 rule"): the
// same inference as conditions in turn, below (`cr2Rule`): score-space CR2 by holder, each relative risk ratio (a group
// against `control`, a category against `reference`) with a t interval and P on its Bell-McCaffrey df, no P or interval
// when that df or the design df is below 3 (`too_few_effective_clusters`), Holm across the ratios, the main P the
// smallest Holm P. The first rule (HC0 x G/(G - 1), t(G - 1), joint Wald F(q, G - 1); R sandwich::vcovCL) was liberal
// with few holders (test/clusteredcat-between-sim.json: joint F up to 0.51 and single ratio up to 0.14 in the cells where the rule gives a P); its F is kept as
// information (`wald`), beside the HTZ joint test (`joint`). The model is marginal, so ratios are population-averaged.
// A P needs at least 3 holders in every group (two groups of 3 give design df 4; 3 against 2 gives 2.3), and more
// when holder sizes are unequal (6, 4 and 3 holders with 3 categories left one ratio at df 2.9: no main test).
// Refused with codes: `period_needed` (design 'crossover' without a period column), `holder_in_two_groups`,
// `fewer_than_5_holders` (C7), `more_coefficients_than_clusters` (a group with fewer holders than categories, q > G - 1, or a
// singular clustered block of the group coefficients), `separation` (a category no unit in some group had: no finite ratio).
// Ordered categories go to the score route instead (one value per holder); this function does not ask.
// Sensitivity: none fixed in advance (`id: null`); the design effect (clustered over model-based variance) is a check.
//
//   catslope(data, options)   how fast a category changes over time, compared between groups, repeated readings per
//   subject (or holder): CHOOSER-GAPS.md section 4 (QUESTIONS.md "catslope", 2026-11-19). The same marginal multinomial
//   logit with terms group + time + group x time (time a number, linear on each logit), clustered by subject or holder.
//   The effect is exp(group x time coefficient): the ratio, per unit of time, of the relative risk ratios (each category
//   against `reference`) of a group against `control`. Inference is `cr2Rule` on those columns (CR2, Bell-McCaffrey df,
//   Holm, the main P the smallest Holm P; no P when a df is below 3), and in addition no P or interval at all when some
//   category was seen in fewer than 3 subjects (holders) of some group (`testReason: 'sparse_category'`): there the
//   rule was liberal (test/catslope-sim.json). `slopes` gives the relative risk ratio per unit of time in each group.
//   Refused with codes: `bad_columns`, `columns_differ_in_length`, `missing_values`, `times_not_numbers`, `bad_sesoi`,
//   `wrong_number_of_groups`, `no_spread`, `bad_control`, `bad_reference`, `subject_in_two_holders`,
//   `subject_in_two_groups` / `holder_in_two_groups`, `time_has_no_variation` (in some group), `fewer_than_5_subjects` /
//   `fewer_than_5_holders`, `more_coefficients_than_clusters`, then the engine's `separation`, `aliased_terms`,
//   `model_not_fitted`, `cluster_leverage_one`, and `time_unit_unusable` (a ratio per unit of time that is 0 or infinite as a number). Cautions: `ratio_population_averaged`, `time_trend_assumed_linear`,
//   `main_p_depends_on_reference`. Warnings: `few_effective_clusters`, `sparse_category`, `readings_unequal`,
//   `time_varies_between_subjects_only` (`..._holders_only`: no subject was read at two times). Subject ids: 1 and '1' are two subjects.
import { load as loadResults, pDisplay, resultClass, maxOf, minOf, sortLevels } from './results.mjs';
import { loadLinalg } from '../linalg/linalg.mjs';
import { loadDist } from '../lm/boost-dist.mjs';
import { createOrdinal } from '../ordinal/ordinal.mjs';
import { createSurvival } from '../survival/survival.mjs';
//
// Conditions given in turn to each holder (`period` option; CHOOSER-GAPS.md pattern 5 "in turn", QUESTIONS.md 2026-11-19
// "clusteredcat in turn"): the marginal baseline-category multinomial logit with terms condition + period and no holder
// terms (the independence-working-correlation GEE: Liang and Zeger 1986; point estimates as R nnet::multinom), so each
// relative risk ratio is population-averaged. Holder fixed effects were not chosen (incidental-parameter bias, separation
// in any holder with one category); a conditional logit or a multinomial mixed model is not in the engine.
// Inference is the project's few-cluster rule as `crossovertime` and `icluster` have it: score-space CR2 (Bell and
// McCaffrey 2002; survival engine `cr2Parts`) under the working model Var(s_g) = Omega_g, the holder's share of the
// multinomial information (equal to clubSandwich CR2 of a linear model on the whitened rows W_i^(1/2) (I x x_i'),
// checked in test/make_refs_clusteredcat_turn.R), t on the Bell-McCaffrey df per ratio; no P or interval when that df or
// the design df (the same df from the columns alone) is below 3 (`too_few_effective_clusters`), warning
// `few_effective_clusters` below 8. Several ratios: Holm. Two conditions: the main P is the smallest Holm P (as crossovertime);
// 3 or more conditions: the main P is the HTZ joint Wald test (Tipton and Pustejovsky 2015; job last-routes, 6 Dec 2026). The
// plain HC0 Wald F(q, G - 1) (liberal with few holders) is information.
// Refused before the model: `fewer_than_5_holders`; `holder_mixed_conditions` (two conditions in one period);
// `holder_missing_period`; `holder_missing_condition` (each holder must be given every condition);
// `fewer_than_2_holders_in_an_order` (also fewer than 2 orders: condition and period would be aliased);
// `more_coefficients_than_clusters` (q > G - 1); then the engine's `separation` (a category not seen under some condition
// or in some period) and `aliased_terms` (condition and period confounded by the orders, e.g. ABC and ACB only).
// When one ratio has no P there is no main test and no Holm P; the other ratios keep their unadjusted P and interval.
// With two conditions the df rule needs 3 holders in each order, so 6 holders is the practical minimum.
// Cautions (ids): `carry_over_assumed_not_testable`, `ratio_population_averaged`, and with 3+ categories
// `main_p_depends_on_reference`. Warnings: `sparse_category` (a category seen in fewer than 3 holders under some
// condition), `holder_sizes_unequal` (largest holder 2 or more times the smallest: the ratio weights units, not holders).

const ALPHA = 0.05, LEVEL = 0.95, MIN_HOLDERS = 5, MIN_DF = 3, WARN_DF = 8, MIN_WITH = 3, SEP = '\u0000', CR2 = 'multinomial_cluster_cr2_t';
const A = 'clustered_categorical', A_TURN = 'clustered_categorical_in_turn', A_SLOPE = 'category_slope';
const code = s => String(s).replace(/-/g, '_');
const keyOf = v => String(v);
const blank = v => v === null || v === undefined || v === '' || (typeof v === 'number' && !Number.isFinite(v));
const ENGINE = { 'not-converged': 'model_not_fitted', 'rank-lost': 'aliased_terms', 'outcome-constant': 'no_spread', 'too-few-clusters': 'fewer_than_5_holders' };

// Inverse of a symmetric positive definite matrix (Gauss-Jordan with pivoting); null when singular.
function inverse(A) {
  const n = A.length, M = A.map((r, i) => [...r, ...r.map((_, j) => +(i === j))]);
  for (let i = 0; i < n; i++) {
    let pv = i; for (let k = i + 1; k < n; k++) if (Math.abs(M[k][i]) > Math.abs(M[pv][i])) pv = k;
    if (!(Math.abs(M[pv][i]) > 1e-12)) return null;
    [M[i], M[pv]] = [M[pv], M[i]]; const d = M[i][i];
    for (let j = 0; j < 2 * n; j++) M[i][j] /= d;
    for (let k = 0; k < n; k++) if (k !== i) { const f = M[k][i]; if (f) for (let j = 0; j < 2 * n; j++) M[k][j] -= f * M[i][j]; }
  }
  return M.map(r => r.slice(n));
}
const zeros2 = n => Array.from({ length: n }, () => new Array(n).fill(0));

export function createClusteredCat({ ord, dist, holm, cr2 }) {
  /** The project's few-cluster rule on a fitted multinomial (both designs): score-space CR2 by holder, t on the
   *  Bell-McCaffrey df per ratio, Holm, the main P the smallest Holm P, the HTZ joint test and the HC0 F as information.
   *  f: the fit; y, hi: category and holder index per row; xrow(i): the design row as fitted (length m, group columns 1..K-1).
   *  at(a): the tested column of group a + 1 (catslope: its group x time column); term: the engine term of the HC0 F;
   *  unit: the tested columns were fitted on time / unit, so the log ratio and its SEs are divided by it (t, df and P do not change);
   *  withhold: a reason code for which no ratio gets a P or an interval (catslope: `sparse_category`). */
  function cr2Rule({ f, y, hi, G, xrow, m, groups, control, reference, sesoi, no, at = a => a + 1, term = 'g', unit = 1, withhold = null }) {
    const K = groups.length, J = f.outcomes.length + 1;
    const P = (J - 1) * m, n = y.length;
    if (f.aliased.length || f.names.length !== m) return { refusal: no('aliased_terms') }; // e.g. orders ABC and ACB only: condition and period confounded
    // Natural-scale design row, the holder score sums, the information and each holder's share of it.
    const cols = f.outcomes.map(c => f.levels.map(keyOf).indexOf(keyOf(c)));
    const A = zeros2(P), Om = Array.from({ length: G }, () => zeros2(P)), sums = Array.from({ length: G }, () => new Array(P).fill(0));
    const XX = zeros2(m), Xg = Array.from({ length: G }, () => zeros2(m));
    for (let i = 0; i < n; i++) {
      const x = xrow(i), pr = cols.map(k => f.fitted[i][k]), gi = hi[i], yi = cols.map(k => +(y[i] === keyOf(f.levels[k])));
      for (let a = 0; a < m; a++) for (let b = 0; b < m; b++) { XX[a][b] += x[a] * x[b]; Xg[gi][a][b] += x[a] * x[b]; }
      for (let k = 0; k < J - 1; k++) for (let a = 0; a < m; a++) {
        if (!x[a]) continue;
        sums[gi][k * m + a] += (yi[k] - pr[k]) * x[a];
        for (let l = 0; l < J - 1; l++) { const w = (k === l ? pr[k] : 0) - pr[k] * pr[l]; for (let b = 0; b < m; b++) if (x[b]) { const v = w * x[a] * x[b]; A[k * m + a][l * m + b] += v; Om[gi][k * m + a][l * m + b] += v; } }
      }
    }
    const cov = inverse(A), covX = inverse(XX), beta = f.coefficients.flat();
    if (!cov || !covX) return { refusal: no('aliased_terms') };
    const C = []; for (let k = 0; k < J - 1; k++) for (let a = 1; a < K; a++) { const r = new Array(P).fill(0); r[k * m + at(a - 1)] = 1; C.push(r); }
    let small, design;
    try {
      // the design df uses the columns only; its score sums are placeholders (any values that keep the covariance regular)
      small = cr2({ shares: Om, cov, sums, beta, C });
      design = cr2({ shares: Xg, cov: covX, sums: Xg.map((_, k) => Array.from({ length: m }, (__, c) => Math.sin(1 + k * m + c))), beta: new Array(m).fill(0), C: groups.slice(1).map((_, a) => { const r = new Array(m).fill(0); r[at(a)] = 1; return r; }) });
    } catch (e) { return { refusal: no('model_not_fitted') }; }
    if (!small.ok || !design.ok) return { refusal: no(code((small.ok ? design : small).reason)) };
    const cl = f.cluster, rows = [];
    f.outcomes.forEach((cat, k) => groups.slice(1).forEach((name, a) => {
      const j = at(a), i = k * m + j, b = beta[i] / unit, se = Math.sqrt(small.cov[i][i]) / unit, df = small.df[i], dDf = design.df[j], t = b / se;
      const row = { of: [name, control], outcome: [keyOf(cat), reference], estimate: Math.exp(b), logEstimate: b, se, seScale: 'log', df, designDf: dDf, t,
        interval: 'wald_t', method: CR2, seModel: f.se[k][j] / unit, seHc0: cl.se[k][j] / unit };
      if (withhold || !(Number.isFinite(se) && df >= MIN_DF && dDf >= MIN_DF)) Object.assign(row, { ci: null, p: null, reason: withhold || 'too_few_effective_clusters' });
      else {
        const tq = dist.tInv(1 - (1 - LEVEL) / 2, df);
        Object.assign(row, { ci: [Math.exp(b - tq * se), Math.exp(b + tq * se)], ...pDisplay(dist.tTwoSided(t, df)) });
        if (Math.min(df, dDf) < WARN_DF) row.warnings = ['few_effective_clusters'];
      }
      rows.push(row);
    }));
    const many = rows.length > 1, allP = rows.every(r => Number.isFinite(r.p)), adj = allP ? (many ? holm(rows.map(r => r.p), rows.length) : [rows[0].p]) : null;
    rows.forEach((r, i) => {
      if (!r.ci || !adj) { r.resultClass = 'C7'; return; }
      if (many) {
        r.pHolm = adj[i]; r.pHolmShown = pDisplay(adj[i]).shown;
        r.resultClass = resultClass(r.ci, 'ratio', sesoi, adj[i] < ALPHA);
        r.rangeNotAdjustedNote = (r.ci[0] > 1 || r.ci[1] < 1) && !(adj[i] < ALPHA);
      } else r.resultClass = resultClass(r.ci, 'ratio', sesoi);
    });
    const mainP = adj ? Math.min(...adj) : NaN;
    const test = adj ? { statistic: 't', value: many ? null : rows[0].t, df: many ? rows.map(r => r.df) : rows[0].df, sided: 'two', alpha: ALPHA,
      method: many ? CR2 + '_holm_min' : CR2, ...pDisplay(mainP) } : null;
    const tt = cl.terms.find(t => t.term === term), d2 = small.df2;
    const joint = !withhold && Number.isFinite(small.eta) && small.eta >= MIN_DF && design.eta >= MIN_DF && d2 >= 1 && Number.isFinite(small.p)
      ? { ok: true, basis: 'HTZ', statistic: 'F', value: small.F, df: [small.df1, d2], eta: small.eta, information: true, ...pDisplay(small.p) }
      : { ok: false, reason: withhold || 'too_few_effective_clusters', information: true };
    const wald = tt && tt.ok ? { ok: true, statistic: 'F', value: tt.statistic, df: [tt.df1, tt.df2], variance: 'cluster_robust_hc0', information: true, ...pDisplay(tt.p) }
      : { ok: false, reason: code(tt ? tt.reason : 'not-tested'), information: true };
    return { rows, many, adj, mainP, test, joint, wald };
  }

  /** Conditions in turn: data as clusteredcat plus a period column; options add { period, periods (their order) }. */
  function inTurn(data, o, refuse) {
    const { group, holder, outcome, period } = o;
    if (!data || typeof data !== 'object' || ![group, holder, outcome, period].every(k => typeof k === 'string' && Array.isArray(data[k]))) return refuse('bad_columns');
    if (new Set([group, holder, outcome, period]).size !== 4) return refuse('bad_columns');
    const n = data[outcome].length;
    if ([group, holder, period].some(k => data[k].length !== n)) return refuse('columns_differ_in_length');
    if ([group, holder, outcome, period].some(k => data[k].some(blank))) return refuse('missing_values');
    if (o.sesoi != null && !(typeof o.sesoi === 'number' && o.sesoi > 1)) return refuse('bad_sesoi');
    const g = data[group].map(keyOf), y = data[outcome].map(keyOf), per = data[period].map(keyOf), h = data[holder].map(keyOf); // holders by their label, as crossovertime (3 and '3' are one holder)
    const groups0 = sortLevels([...new Set(g)]), levels0 = sortLevels([...new Set(y)]), seenP = [...new Set(per)];
    if (groups0.length < 2) return refuse('wrong_number_of_groups');
    if (levels0.length < 2) return refuse('no_spread');
    const control = o.control != null ? keyOf(o.control) : groups0[0];
    if (!groups0.includes(control)) return refuse('bad_control');
    const reference = o.reference != null ? keyOf(o.reference) : levels0[0];
    if (!levels0.includes(reference)) return refuse('bad_reference');
    let periods = seenP.every(v => v.trim() !== '' && Number.isFinite(Number(v))) ? [...seenP].sort((a, b) => Number(a) - Number(b)) : seenP;
    if (o.periods != null) {
      if (!Array.isArray(o.periods)) return refuse('bad_periods');
      periods = o.periods.map(keyOf);
      if (new Set(periods).size !== periods.length || periods.length !== seenP.length || seenP.some(v => !periods.includes(v))) return refuse('bad_periods');
    }
    if (periods.length < 2) return refuse('fewer_than_2_periods');
    const groups = [control, ...groups0.filter(v => v !== control)], levels = [reference, ...levels0.filter(v => v !== reference)];
    const K = groups.length, J = levels.length, Pn = periods.length;
    // Holders: one condition in each period, every period, every condition; the order is the conditions by period.
    const hid = new Map(), hi = h.map(k => { if (!hid.has(k)) hid.set(k, hid.size); return hid.get(k); }), G = hid.size;
    const plan = Array.from({ length: G }, () => new Map()), sizes = new Array(G).fill(0);
    for (let i = 0; i < n; i++) {
      const m = plan[hi[i]]; sizes[hi[i]]++;
      if (m.has(per[i]) && m.get(per[i]) !== g[i]) return refuse('holder_mixed_conditions', { holders: [data[holder][i]] });
      m.set(per[i], g[i]);
    }
    const first = k => data[holder][hi.indexOf(k)];
    const shortP = plan.map((m, k) => (m.size < Pn ? k : -1)).filter(k => k >= 0);
    if (shortP.length) return refuse('holder_missing_period', { holders: shortP.map(first) });
    const shortC = plan.map((m, k) => (new Set(m.values()).size < K ? k : -1)).filter(k => k >= 0);
    if (shortC.length) return refuse('holder_missing_condition', { holders: shortC.map(first) });
    const orderOf = plan.map(m => periods.map(q => m.get(q)).join(SEP)), orderNames = [...new Set(orderOf)];
    const summary = groups.map(name => {
      const idx = g.map((v, i) => (v === name ? i : -1)).filter(i => i >= 0);
      return { name, n: idx.length, holders: new Set(idx.map(i => hi[i])).size, counts: levels.map(l => idx.filter(i => y[i] === l).length),
        holdersWith: levels.map(l => new Set(idx.filter(i => y[i] === l).map(i => hi[i])).size) };
    });
    const counts = { total: n, holders: G, byGroup: summary.map(s => s.n), holdersByGroup: summary.map(s => s.holders),
      holdersByOrder: orderNames.map(nm => ({ order: nm.split(SEP), holders: orderOf.filter(v => v === nm).length })) };
    const no = (reason, extra = {}) => refuse(reason, { resultClass: 'C7', counts, groups: summary, ...extra });
    if (G < MIN_HOLDERS) return no('fewer_than_5_holders', { minimum: MIN_HOLDERS });
    if (orderNames.length < 2 || counts.holdersByOrder.some(v => v.holders < 2)) return no('fewer_than_2_holders_in_an_order', { minimum: 2 });
    const q = (K - 1) * (J - 1);
    if (q > G - 1) return no('more_coefficients_than_clusters', { df: [q, G - 1] });
    let f;
    try { f = ord.multinomial({ response: 'y', terms: ['g', 'p'], factors: { g: groups, p: periods }, levels, reference, cluster: 'h' }, { y, g, p: per, h }); }
    catch (e) { return refuse('model_not_fitted', { counts, groups: summary }); }
    if (!f.ok) return no(ENGINE[f.reason] || code(f.reason), f.separation ? { separation: f.separation } : {});
    const m = 1 + (K - 1) + (Pn - 1);
    const xrow = i => { const v = new Array(m).fill(0); v[0] = 1; const a = groups.indexOf(g[i]), t = periods.indexOf(per[i]); if (a) v[a] = 1; if (t) v[K - 1 + t] = 1; return v; };
    const R = cr2Rule({ f, y, hi, G, xrow, m, groups, control, reference, sesoi: o.sesoi, no });
    if (R.refusal) return R.refusal;
    let { rows, many, mainP, test, joint, wald } = R;
    // 3 or more conditions (job last-routes, 6 Dec 2026; decided by two independent science checks, tally/QUESTIONS.md): the
    // overall P is the HTZ joint Wald test of the conditions (Tipton and Pustejovsky 2015), not the smallest Holm P; the
    // ratios keep their own Holm P. No joint test (too few effective holders): no overall P.
    if (K >= 3) {
      if (joint && joint.ok) { joint = { ...joint, information: false }; mainP = joint.p; test = { statistic: 'F', value: joint.value, df: joint.df.slice(), sided: 'two', alpha: ALPHA, method: 'cr2_htz_joint', ...pDisplay(joint.p) }; }
      else test = null;
    }
    const deff = rows.map(r => (r.se / r.seModel) ** 2), warnings = [...new Set(rows.flatMap(r => r.warnings || []))];
    if (summary.some(s => s.holdersWith.some(v => v < 3))) warnings.push('sparse_category');
    const smin = minOf(sizes), smax = maxOf(sizes);
    if (smax >= 2 * smin) warnings.push('holder_sizes_unequal');
    return {
      ok: true, analysis: A_TURN, design: 'crossover', scale: 'log', groups: summary, levels, control, reference, periods,
      model: { kind: 'multinomial_baseline_logit', terms: ['condition', 'period'], estimand: 'population_averaged', variance: 'cluster_robust_cr2', holders: G, n, logLik: f.logLik },
      test, ...(test ? {} : { testReason: 'too_few_effective_clusters' }),
      effect: { kind: 'ratio', measure: 'relative_risk_ratio', level: LEVEL, interval: 'wald_t', intervalsAdjusted: false,
        ...(many ? { family: { adjustment: 'holm', size: rows.length, of: 'each_group_against_control_each_category_against_reference', control, reference } } : {}),
        contrasts: rows },
      resultClass: !test ? 'C7' : many ? (mainP < ALPHA ? 'C0_difference' : 'C0_inconclusive') : rows[0].resultClass,
      joint, wald,
      checks: [
        { id: 'design_effect', statistic: 'largest_variance_ratio', value: Math.max(...deff), values: deff, switchesTest: false },
        { id: 'holders_per_order', statistic: 'smallest', value: Math.min(...counts.holdersByOrder.map(v => v.holders)), switchesTest: false },
        { id: 'holder_size', min: smin, max: smax, switchesTest: false },
      ],
      cautions: ['carry_over_assumed_not_testable', 'ratio_population_averaged', ...(J > 2 && K < 3 ? ['main_p_depends_on_reference'] : [])],
      warnings, sensitivity: { id: null, reason: 'none_fixed_in_advance' }, counts,
    };
  }

  /** data: columns { [group]: labels, [holder]: ids, [outcome]: category labels }, one row per unit.
   *  options: { group, holder, outcome, control (a group; default the first sorted), reference (a category; default the
   *  first sorted), sesoi (a ratio above 1), period (a column: conditions given in turn, see inTurn), periods }. */
  function clusteredcat(data, o) {
    o = o && typeof o === 'object' ? o : {};
    const refuse = (reason, extra = {}) => ({ ok: false, analysis: A, reason, ...extra });
    if (o.period != null) return inTurn(data, o, (reason, extra = {}) => ({ ok: false, analysis: A_TURN, reason, ...extra }));
    if (o.design === 'crossover' || o.crossover === true) return refuse('period_needed');
    const { group, holder, outcome } = o;
    if (!data || typeof data !== 'object' || ![group, holder, outcome].every(k => typeof k === 'string' && Array.isArray(data[k]))) return refuse('bad_columns');
    if (new Set([group, holder, outcome]).size !== 3) return refuse('bad_columns');
    const n = data[outcome].length;
    if (data[group].length !== n || data[holder].length !== n) return refuse('columns_differ_in_length');
    if ([data[group], data[holder], data[outcome]].some(c => c.some(blank))) return refuse('missing_values');
    if (o.sesoi != null && !(typeof o.sesoi === 'number' && o.sesoi > 1)) return refuse('bad_sesoi');
    const g = data[group].map(keyOf), y = data[outcome].map(keyOf), h = data[holder].map(keyOf);   // holders by their label: 1 and '1' are one holder (as R's factor() after as.character, and as icluster)
    const groups0 = sortLevels([...new Set(g)]), levels0 = sortLevels([...new Set(y)]);
    if (groups0.length < 2) return refuse('wrong_number_of_groups');
    if (levels0.length < 2) return refuse('no_spread');
    const control = o.control != null ? keyOf(o.control) : groups0[0];
    if (!groups0.includes(control)) return refuse('bad_control');
    const reference = o.reference != null ? keyOf(o.reference) : levels0[0];
    if (!levels0.includes(reference)) return refuse('bad_reference');
    const groups = [control, ...groups0.filter(v => v !== control)], levels = [reference, ...levels0.filter(v => v !== reference)];
    // Holders: each in one group only (a holder in two groups is a crossover or a coding error).
    const hg = new Map();
    h.forEach((k, i) => { if (!hg.has(k)) hg.set(k, new Set()); hg.get(k).add(g[i]); });
    const mixed = [...hg].filter(([, s]) => s.size > 1).map(([k]) => data[holder][h.indexOf(k)]);
    if (mixed.length) return refuse('holder_in_two_groups', { holders: mixed });
    const G = hg.size, K = groups.length, J = levels.length;
    const summary = groups.map(name => {
      const idx = g.map((v, i) => (v === name ? i : -1)).filter(i => i >= 0), hs = new Set(idx.map(i => h[i]));
      return { name, n: idx.length, holders: hs.size, counts: levels.map(l => idx.filter(i => y[i] === l).length),
        holdersWith: levels.map(l => new Set(idx.filter(i => y[i] === l).map(i => h[i])).size) };
    });
    const counts = { total: n, holders: G, byGroup: summary.map(s => s.n), holdersByGroup: summary.map(s => s.holders) };
    if (G < MIN_HOLDERS) return refuse('fewer_than_5_holders', { resultClass: 'C7', counts, groups: summary });
    // A group's own contribution to the clustered meat has rank at most its holders - 1 (its score sums add to zero), so a group
    // with fewer holders than categories is refused by rule, even where the contrast with the control is full rank.
    const q = (K - 1) * (J - 1);
    if (q > G - 1 || summary.some(s => s.holders < J)) return refuse('more_coefficients_than_clusters', { resultClass: 'C7', counts, groups: summary, df: [q, G - 1] });
    let f;
    try { f = ord.multinomial({ response: 'y', terms: ['g'], factors: { g: groups }, levels, reference, cluster: 'h' }, { y, g, h }); }
    catch (e) { return refuse('model_not_fitted', { counts, groups: summary }); }
    if (!f.ok) return refuse(ENGINE[f.reason] || code(f.reason), { resultClass: 'C7', counts, groups: summary, ...(f.separation ? { separation: f.separation } : {}) });
    if (f.aliased.length) return refuse('aliased_terms', { counts, groups: summary });
    const cl = f.cluster, tt = cl.terms.find(t => t.term === 'g');
    if (!tt || !tt.ok) return refuse(code(tt ? tt.reason : 'not-tested'), { resultClass: 'C7', counts, groups: summary, df: [q, G - 1] });
    // The same rule as conditions in turn: CR2 by holder, Bell-McCaffrey df, Holm, the main P the smallest Holm P.
    const hid = new Map(), hi = h.map(k => { if (!hid.has(k)) hid.set(k, hid.size); return hid.get(k); }), gi = g.map(v => groups.indexOf(v));
    const xrow = i => { const v = new Array(K).fill(0); v[0] = 1; if (gi[i]) v[gi[i]] = 1; return v; };
    const R = cr2Rule({ f, y, hi, G, xrow, m: K, groups, control, reference, sesoi: o.sesoi, no: (reason, extra = {}) => refuse(reason, { resultClass: 'C7', counts, groups: summary, ...extra }) });
    if (R.refusal) return R.refusal;
    const { rows, many, mainP, test, joint, wald } = R;
    const deff = rows.map(r => (r.se / r.seModel) ** 2), sizes = new Array(G).fill(0), warnings = [...new Set(rows.flatMap(r => r.warnings || []))];
    hi.forEach(k => { sizes[k]++; });
    if (summary.some(s => s.holdersWith.some(v => v < 3))) warnings.push('sparse_category');
    const smin = minOf(sizes), smax = maxOf(sizes);
    if (smax >= 2 * smin) warnings.push('holder_sizes_unequal');
    return {
      ok: true, analysis: A, design: 'between_holders', scale: 'log', groups: summary, levels, control, reference,
      model: { kind: 'multinomial_baseline_logit', terms: ['group'], estimand: 'population_averaged', variance: 'cluster_robust_cr2', holders: G, n, logLik: f.logLik },
      test, ...(test ? {} : { testReason: 'too_few_effective_clusters' }),
      effect: { kind: 'ratio', measure: 'relative_risk_ratio', level: LEVEL, interval: 'wald_t', intervalsAdjusted: false,
        ...(many ? { family: { adjustment: 'holm', size: rows.length, of: 'each_group_against_control_each_category_against_reference', control, reference } } : {}),
        contrasts: rows },
      resultClass: !test ? 'C7' : many ? (mainP < ALPHA ? 'C0_difference' : 'C0_inconclusive') : rows[0].resultClass,
      joint, wald,
      checks: [
        { id: 'design_effect', statistic: 'largest_variance_ratio', value: Math.max(...deff), values: deff, switchesTest: false },
        { id: 'holders_per_group', statistic: 'smallest', value: Math.min(...summary.map(s => s.holders)), switchesTest: false },
        { id: 'holder_size', min: smin, max: smax, switchesTest: false },
      ],
      cautions: ['ratio_population_averaged', ...(J > 2 ? ['main_p_depends_on_reference'] : [])],
      warnings, sensitivity: { id: null, reason: 'none_fixed_in_advance' }, counts,
    };
  }
  /** How fast a category outcome changes over time, compared between groups, with repeated readings per subject (or holder).
   *  data: columns { [group], [time] (numbers), [subject] and/or [holder], [outcome] (category labels) }, one row per reading.
   *  options: { group, time, subject, holder (one of the two, or both: the holder is then the cluster), outcome,
   *  control (a group; default the first sorted), reference (a category; default the first sorted), sesoi (a ratio above 1) }. */
  function catslope(data, o) {
    o = o && typeof o === 'object' ? o : {};
    const refuse = (reason, extra = {}) => ({ ok: false, analysis: A_SLOPE, reason, ...extra });
    const { group, time, outcome } = o, unitName = o.holder != null ? 'holder' : 'subject', clus = o.holder != null ? o.holder : o.subject;
    const names = [group, time, outcome, clus, ...(o.holder != null && o.subject != null ? [o.subject] : [])];
    if (!data || typeof data !== 'object' || !names.every(k => typeof k === 'string' && Array.isArray(data[k]))) return refuse('bad_columns');
    if (new Set(names).size !== names.length) return refuse('bad_columns');
    const n = data[outcome].length;
    if (names.some(k => data[k].length !== n)) return refuse('columns_differ_in_length');
    // by index, so a hole in an array counts as missing (`some` skips holes)
    for (let i = 0; i < n; i++) if (names.some(k => k !== time && blank(data[k][i]))) return refuse('missing_values');
    for (let i = 0; i < n; i++) if (!(typeof data[time][i] === 'number' && Number.isFinite(data[time][i]))) return refuse('times_not_numbers');
    if (o.sesoi != null && !(typeof o.sesoi === 'number' && Number.isFinite(o.sesoi) && o.sesoi > 1)) return refuse('bad_sesoi');
    const tagged = v => String(v);   // clusters by their label, as clusteredcat between holders and icluster: the number 1 and the text '1' are one subject
    const lo = a => a.reduce((m, v) => (v < m ? v : m), Infinity), hi2 = a => a.reduce((m, v) => (v > m ? v : m), -Infinity);   // no spread of a long array into Math.min
    const g = data[group].map(keyOf), y = data[outcome].map(keyOf), h = data[clus].map(tagged), tm = data[time];
    const groups0 = sortLevels([...new Set(g)]), levels0 = sortLevels([...new Set(y)]);
    if (groups0.length < 2) return refuse('wrong_number_of_groups');
    if (levels0.length < 2) return refuse('no_spread');
    const control = o.control != null ? keyOf(o.control) : groups0[0];
    if (!groups0.includes(control)) return refuse('bad_control');
    const reference = o.reference != null ? keyOf(o.reference) : levels0[0];
    if (!levels0.includes(reference)) return refuse('bad_reference');
    const groups = [control, ...groups0.filter(v => v !== control)], levels = [reference, ...levels0.filter(v => v !== reference)];
    const twoOf = (keys, vals) => { const m = new Map(); keys.forEach((k, i) => { if (!m.has(k)) m.set(k, new Set()); m.get(k).add(vals[i]); }); return [...m].filter(([, s]) => s.size > 1).map(([k]) => k); };
    if (names.length === 5) { // subjects inside holders: a subject belongs to one holder
      const sk = data[o.subject].map(tagged), bad = twoOf(sk, h);
      if (bad.length) return refuse('subject_in_two_holders', { subjects: bad.map(k => data[o.subject][sk.indexOf(k)]) });
    }
    const mixed = twoOf(h, g);
    if (mixed.length) return refuse(unitName + '_in_two_groups', { [unitName + 's']: mixed.map(k => data[clus][h.indexOf(k)]) });
    const hid = new Map(), hi = h.map(k => { if (!hid.has(k)) hid.set(k, hid.size); return hid.get(k); }), G = hid.size, K = groups.length, J = levels.length;
    const gi = g.map(v => groups.indexOf(v));
    const summary = groups.map((name, a) => {
      const idx = gi.map((v, i) => (v === a ? i : -1)).filter(i => i >= 0), ts = idx.map(i => tm[i]);
      return { name, n: idx.length, [unitName + 's']: new Set(idx.map(i => hi[i])).size, counts: levels.map(l => idx.filter(i => y[i] === l).length),
        [unitName + 'sWith']: levels.map(l => new Set(idx.filter(i => y[i] === l).map(i => hi[i])).size), times: new Set(ts).size, timeRange: [lo(ts), hi2(ts)] };
    });
    const per = s => s[unitName + 's'];
    const counts = { total: n, [unitName + 's']: G, byGroup: summary.map(s => s.n), [unitName + 'sByGroup']: summary.map(per) };
    const no = (reason, extra = {}) => refuse(reason, { resultClass: 'C7', counts, groups: summary, ...extra });
    if (summary.some(s => s.times < 2)) return no('time_has_no_variation', { groups: summary, in: summary.filter(s => s.times < 2).map(s => s.name) });
    if (G < MIN_HOLDERS) return no('fewer_than_5_' + unitName + 's', { minimum: MIN_HOLDERS });
    // As between holders: the tested block has (K - 1)(J - 1) coefficients, and a group needs as many clusters as categories.
    const q = (K - 1) * (J - 1);
    if (q > G - 1 || summary.some(s => per(s) < J)) return no('more_coefficients_than_clusters', { df: [q, G - 1] });
    // Time is fitted centred and on a unit scale (calendar years would lose the information matrix its rank in floating
    // point); the group x time coefficients do not depend on the centre and are divided by the scale afterwards.
    const mean = tm.reduce((a, b) => a + b, 0) / n, sc = hi2(tm.map(v => Math.abs(v - mean))), tc = tm.map(v => (v - mean) / sc);
    if (!(sc > 0 && Number.isFinite(sc))) return no('time_unit_unusable');
    let f;
    try { f = ord.multinomial({ response: 'y', terms: ['g', 't', 'g:t'], factors: { g: groups }, levels, reference, cluster: 'h' }, { y, g, t: tc, h }); }
    catch (e) { return no('model_not_fitted'); }
    if (!f.ok) return no(f.reason === 'too-few-clusters' ? 'fewer_than_5_' + unitName + 's' : ENGINE[f.reason] || code(f.reason), f.separation ? { separation: f.separation } : {});
    // Columns as the engine names them: intercept, groups 2..K, time, group x time 2..K.
    const m = 2 * K, want = ['(Intercept)', ...groups.slice(1).map(v => 'g' + v), 't', ...groups.slice(1).map(v => 'g' + v + ':t')];
    if (f.aliased.length || f.names.length !== m || f.names.some((v, i) => v !== want[i])) return no('aliased_terms');
    const xrow = i => { const v = new Array(m).fill(0), a = gi[i]; v[0] = 1; v[K] = tc[i]; if (a) { v[a] = 1; v[K + a] = tc[i]; } return v; };
    // Size (test/catslope-sim.json): with a category seen in fewer than 3 subjects of some group the CR2 t test rejected a true
    // null in 0.06 to 0.10 of data sets at 5 to 8 subjects a group, so there the ratios are shown without a P or an interval.
    const sparse = summary.some(s => s[unitName + 'sWith'].some(v => v < MIN_WITH));
    const R = cr2Rule({ f, y, hi, G, xrow, m, groups, control, reference, sesoi: o.sesoi, no, at: a => K + 1 + a, term: 'g:t', unit: sc, withhold: sparse ? 'sparse_category' : null });
    if (R.refusal) return R.refusal;
    const { rows, many, mainP, test, joint, wald } = R;
    // Information: the relative risk ratio per unit of time within each group (no interval).
    const slopes = groups.flatMap((name, a) => f.outcomes.map((cat, k) => { const b = (f.coefficients[k][K] + (a ? f.coefficients[k][K + a] : 0)) / sc; return { group: name, outcome: [keyOf(cat), reference], estimate: Math.exp(b), logEstimate: b, information: true }; }));
    // A ratio per unit of time that cannot be held as a number (a study of seconds timed in years, or the reverse): exp of the
    // log ratio or of a limit is 0 or infinite, or the interval has no width. The log ratio, t and P would be right, the ratio not shown.
    const unshown = v => !(Number.isFinite(v) && v > 0);
    if (rows.some(r => !Number.isFinite(r.logEstimate) || unshown(r.estimate) || !(Math.exp(r.se) > 1) || !Number.isFinite(Math.exp(r.se)) || (r.ci && (unshown(r.ci[0]) || unshown(r.ci[1]) || !(r.ci[1] > r.ci[0]))))
      || slopes.some(v => unshown(v.estimate))) return no('time_unit_unusable');
    const deff = rows.map(r => (r.se / r.seModel) ** 2), sizes = new Array(G).fill(0), warnings = [...new Set(rows.flatMap(r => r.warnings || []))];
    hi.forEach(k => { sizes[k]++; });
    // Every subject read at one time only: the slope then rests on differences between subjects (still a valid marginal test).
    const t0 = new Array(G).fill(null); let within = false;
    for (let i = 0; i < n && !within; i++) { if (t0[hi[i]] === null) t0[hi[i]] = tm[i]; else if (t0[hi[i]] !== tm[i]) within = true; }
    if (!within) warnings.push('time_varies_between_' + unitName + 's_only');
    if (sparse) warnings.push('sparse_category');
    const smin = lo(sizes), smax = hi2(sizes);
    if (smax >= 2 * smin) warnings.push('readings_unequal');
    return {
      ok: true, analysis: A_SLOPE, design: 'repeated_over_time', scale: 'log', groups: summary, levels, control, reference, cluster: unitName,
      model: { kind: 'multinomial_baseline_logit', terms: ['group', 'time', 'group:time'], time: 'linear_as_given', estimand: 'population_averaged', variance: 'cluster_robust_cr2', clusters: G, n, logLik: f.logLik },
      test, ...(test ? {} : { testReason: sparse ? 'sparse_category' : 'too_few_effective_clusters' }),
      effect: { kind: 'ratio', measure: 'ratio_of_relative_risk_ratios_per_unit_time', level: LEVEL, interval: 'wald_t', intervalsAdjusted: false,
        ...(many ? { family: { adjustment: 'holm', size: rows.length, of: 'each_group_against_control_each_category_against_reference', control, reference } } : {}),
        contrasts: rows },
      resultClass: !test ? 'C7' : many ? (mainP < ALPHA ? 'C0_difference' : 'C0_inconclusive') : rows[0].resultClass,
      joint, wald, slopes,
      checks: [
        { id: 'design_effect', statistic: 'largest_variance_ratio', value: Math.max(...deff), values: deff, switchesTest: false },
        { id: 'clusters_per_group', statistic: 'smallest', value: Math.min(...summary.map(per)), switchesTest: false },
        { id: 'readings_per_cluster', min: smin, max: smax, switchesTest: false },
      ],
      cautions: ['ratio_population_averaged', 'time_trend_assumed_linear', ...(J > 2 ? ['main_p_depends_on_reference'] : [])],
      warnings, sensitivity: { id: null, reason: 'none_fixed_in_advance' }, counts,
    };
  }
  return { clusteredcat, catslope };
}

let pending = null;
/** load(options) -> { clusteredcat, catslope }. In a browser pass the linear algebra bytes: load({ linalgBytes }). */
export function load(options = {}) {
  if (!pending) pending = (async () => {
    const base = await loadResults(options);
    let bytes = options.linalgBytes;
    if (!bytes) { const { readFileSync } = await import('node:fs'); bytes = readFileSync(new URL('../linalg/pkg/tally_linalg.wasm', import.meta.url)); }
    const [la, dist] = await Promise.all([loadLinalg(bytes), loadDist(options.distBytes)]);
    return createClusteredCat({ ord: createOrdinal({ la, dist }), dist, holm: base.holm, cr2: createSurvival({ la, dist }).cr2Parts });
  })().catch(e => { pending = null; throw e; });
  return pending;
}
