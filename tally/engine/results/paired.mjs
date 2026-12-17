// Tally engine, results (paired and crossover): the numbers behind one result screen each for the
// tester ids pairedt, wilcoxon, friedman, crossover3, xover, xoverrank, mainlandgart.
// MIT, Copyright (c) 2026 Daniel Brady. Clean-room, from the formulas cited beside each part.
// Same result-object contract as README.md (keys, numbers and reason codes only, no visible words).
//
//   const R = await load();
//   R.pairedt(groups, { log, sesoi, missing, planned })           TA-G1-2, paired t on the differences
//   R.wilcoxon(groups, { sesoi, missing, planned })               TA-G1-2, signed-rank, Hodges-Lehmann (one sample)
//   R.friedman(groups, { sesoi, control, planned })               TA-G2-2, catalogue 7.4: Friedman, pairwise signed-rank, Holm
//   R.crossover3(groups, { order, log, sesoi, planned })          k conditions, each unit has each once (catalogue 4.5); sphericity not assumed
//   R.xover(groups, { first, log, sesoi, level })                 2 x 2 crossover (TA-G1-7, catalogue 4.2)
//   R.xoverrank(groups, { first, sesoi })                         2 x 2 crossover by ranks of the period differences
//   R.mainlandgart(groups, { first })                             2 x 2 crossover, yes/no (1/0), changed answers only
//
// Input: groups = [{ name, values }], values ALIGNED BY UNIT (value i of every group is unit i). The effect
// is group 2 minus group 1 (ratio on the log scale), as in analyse.js. `first[i]` (crossover) is 0 or 1: which
// group's reading unit i had first; `order[i]` (crossover3) is the unit's sequence of group indices.
// Missing: {counts: [m], reason} = m units lost whole (a unit with one reading missing is a lost unit).
import { load as loadBase, resultClass, pDisplay } from './results.mjs';
import { tippingSearch, namesFor } from './tipping.mjs';
import { load as loadBoost } from '../distributions/module/tally_dist.mjs';
import * as ranks from '../ranks/index.mjs';
import { midranks } from '../ranks/core.mjs';
import { oneSampleRule, pooledRule, tableRule } from './normrule.mjs';
import { createRng, GENERATOR } from '../resampling/rng.mjs';
import { createNct } from './nct.mjs';

const ALPHA = 0.05;
const sum = a => a.reduce((s, v) => s + v, 0);
const mean = a => sum(a) / a.length;
const variance = a => { const m = mean(a); return sum(a.map(v => (v - m) * (v - m))) / (a.length - 1); };
const median = a => { const s = [...a].sort((x, y) => x - y), h = s.length >> 1; return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2; };
const refuse = (analysis, reason, extra = {}) => ({ ok: false, analysis, reason, ...extra });
const broad = c => (/^C[123]$|C0_difference/.test(c) ? 'difference' : /^C[45]$|C0_inconclusive/.test(c) ? 'inconclusive' : c);
const isNum = v => typeof v === 'number' && Number.isFinite(v);
const ratioCi = (kind, ci) => (kind === 'ratio' ? ci.map(Math.exp) : ci);

export function createPaired({ B, Stats, base, lm }) {
  const tQ = (p, df) => B.t_quantile(p, df);
  const tP2 = (t, df) => Math.min(1, 2 * B.t_sf(Math.abs(t), df));

  // One-sample t on a list (the paired difference, or the period differences): mean, interval, t, p.
  function oneSample(d, level = 0.95) {
    const n = d.length, m = mean(d), se = Math.sqrt(variance(d) / n), df = n - 1, t = m / se, q = tQ(1 - (1 - level) / 2, df);
    return { n, mean: m, se, df, t, p: tP2(t, df), ci: [m - q * se, m + q * se] };
  }

  // Standardised paired effect d_z = mean / sd of the differences, with the exact small-sample factor J
  // (Hedges 1981) and an interval from inverting the noncentral t (Steiger and Fouladi 1997).
  function hedgesDz(d, level = 0.95) {
    if (d.length < 3) return { kind: 'hedges_dz', estimate: null, ci: null, reason: 'needs_3_units', level };
    const n = d.length, df = n - 1, k = 1 / Math.sqrt(n), dz = mean(d) / Math.sqrt(variance(d)), t = dz * Math.sqrt(n);
    const J = Math.exp(Stats.lnGamma(df / 2) - Math.log(Math.sqrt(df / 2)) - Stats.lnGamma((df - 1) / 2));
    // noncentral t inversion (nct.mjs): ci null with ciReason where the noncentral t cannot be computed, never a wrong interval
    const q = createNct({ B, Stats }).interval(t, df, level), ci = q.limits ? { ci: [q.limits[0] * k * J, q.limits[1] * k * J] } : { ci: null, ciReason: q.ciReason };
    return { kind: 'hedges_dz', estimate: dz * J, ...ci, level, sd: 'differences', method: 'nct_inversion', correction: 'exact_J' };
  }

  // TA-R-5: Shapiro-Wilk as information only; it never switches the test.
  function shapiroCheck(id, on, values) {
    const sw = Stats.shapiroWilk(values);
    if (!sw.ok) return { id, method: 'shapiro_wilk', on, outcome: 'not_computable', reason: sw.status || 'not_computable', n: values.length, switchesTest: false };
    return { id, method: 'shapiro_wilk', on, statistic: 'W', value: sw.W, p: sw.p, threshold: ALPHA, outcome: sw.state, n: values.length, switchesTest: false };
  }

  // ---- input checks ----
  const lists = groups => groups.map(g => g.values);
  function check(name, groups, { k = 2, log = false, minGroups, options = {} } = {}) {
    const bad = (minGroups ? !Array.isArray(groups) || groups.length < minGroups : !Array.isArray(groups) || groups.length !== k);
    if (bad) return refuse(name, 'wrong_number_of_groups');
    for (const g of groups) {
      if (!g || !Array.isArray(g.values) || g.values.some(v => !isNum(v))) return refuse(name, 'values_not_numbers');
      if (log && g.values.some(v => v <= 0)) return refuse(name, 'log_needs_positive_values');
    }
    if (groups.some(g => g.values.length !== groups[0].values.length)) return refuse(name, 'unequal_lengths');
    const m = options.missing;
    if (m && (!Array.isArray(m.counts) || m.counts.length !== 1 || !Number.isInteger(m.counts[0]) || m.counts[0] < 0 || !['unrelated', 'possibly_related', 'died'].includes(m.reason))) return refuse(name, 'bad_missing_counts');
    if (options.planned != null && (!Number.isInteger(options.planned) || options.planned < groups[0].values.length)) return refuse(name, 'bad_planned_counts');
    return null;
  }
  const counts = (groups, opt, extra = {}) => ({ byGroup: groups.map(g => g.values.length), total: groups[0] ? groups[0].values.length : 0, unit: 'unit_with_every_reading',
    ...(opt.planned != null ? { planned: opt.planned } : {}), ...(opt.missing ? { missing: opt.missing.counts[0], missingReason: opt.missing.reason } : {}), ...extra });
  const describe = (g, log) => ({ name: g.name, n: g.values.length, mean: mean(g.values), sd: g.values.length > 1 ? Math.sqrt(variance(g.values)) : null, median: median(g.values),
    ...(log ? { geometricMean: Math.exp(mean(g.values.map(Math.log))) } : {}) });
  const diffsOf = (a, b) => b.map((v, i) => v - a[i]);   // group 2 minus group 1
  const describeDiff = d => ({ n: d.length, mean: mean(d), sd: d.length > 1 ? Math.sqrt(variance(d)) : null, median: median(d) });

  // ---------------------------------------------------------------- paired t
  // Policy 5.3 tipping point for the differences: each lost pair is filled at the mean difference, shifted by delta
  // against the observed direction ('toward': fill mean(d) - s*delta, s = sign(mean d) or +1 at 0; 'apart': + s*delta,
  // searched too for C3, C4, C5, C0_inconclusive, policy 5.3); the class is resultClass of
  // the refitted one-sample interval, as in the main result. Target, `not_computable` and search: tippingSearch
  // (tipping.mjs). Reference: test/make_refs_tipping_paired.R (R, dense grid).
  function tippingPaired(d, m, kind, sesoi, level, primaryClass) {
    const md = mean(d), sign = Math.sign(md) || 1;
    const cls = (delta, dir) => resultClass(ratioCi(kind, oneSample(d.concat(Array(m).fill(md - (dir === 'apart' ? -sign : sign) * delta)), level).ci), kind, sesoi);
    const h = Math.max(1e-9, Math.abs(md) + Math.sqrt(variance(d)));
    return tippingSearch(cls, primaryClass, h, kind === 'ratio' ? 'natural_log' : 'measure', namesFor(0, 1, sign));
  }

  /** Paired t on the differences (TA-G1-2). options: { log, sesoi, missing, planned } */
  function pairedt(groups, options = {}) {
    const log = !!options.log, bad = check('paired_t', groups, { log, options }); if (bad) return bad;
    const n = groups[0].values.length;
    if (n < 2) return refuse('paired_t', 'fewer_than_2_units', { resultClass: 'C7', counts: counts(groups, options), groups: groups.map(g => describe(g, log)) });
    const [a, b] = lists(groups).map(v => (log ? v.map(Math.log) : v)), d = diffsOf(a, b);
    if (!(variance(d) > 0)) return refuse('paired_t', 'no_spread', { counts: counts(groups, options) });
    const o = oneSample(d), kind = log ? 'ratio' : 'difference';
    const effect = log ? { kind, estimate: Math.exp(o.mean), ci: o.ci.map(Math.exp), level: 0.95, of: [1, 0], method: 'paired_t_on_natural_logs' }
      : { kind, estimate: o.mean, ci: o.ci, level: 0.95, of: [1, 0], method: 'paired_t' };
    const out = { ok: true, analysis: 'paired_t', scale: log ? 'log' : 'raw', groups: groups.map(g => describe(g, log)), differences: describeDiff(d), effect,
      standardised: hedgesDz(d), test: { statistic: 't', value: o.t, df: o.df, se: o.se, sided: 'two', alpha: ALPHA, ...pDisplay(o.p) },
      resultClass: resultClass(effect.ci, kind, options.sesoi), checks: [oneSampleRule('differences', d.length, 'pairs') ? { ...oneSampleRule('differences', d.length, 'pairs'), id: 'difference_shape' } : shapiroCheck('difference_shape', 'differences', d)], counts: counts(groups, options) };
    const m = options.missing;
    if (m && m.reason === 'possibly_related' && m.counts[0] > 0) out.sensitivity = { id: 'tipping_point', basis: 'policy_5_3', result: tippingPaired(d, m.counts[0], kind, options.sesoi, 0.95, out.resultClass) };
    else if (m && m.reason === 'died') out.sensitivity = { id: null, reason: 'worst_rank_not_defined_for_pairs' };
    else if (log) {
      // The measured-scale run can be refused where the log one is not (1, 2, 3 against 2, 3, 4: every difference is 1; R t.test
      // on the raw pairs: "data are essentially constant"). The sensitivity then carries that reason and no result.
      const raw = pairedt(groups.map(g => ({ name: g.name, values: g.values })), { sesoi: null }), c = raw.ok ? resultClass(raw.effect.ci, 'difference', null) : null;
      out.sensitivity = raw.ok ? { id: 'raw_scale', basis: 'policy_9_2', result: { effect: raw.effect, test: raw.test, resultClass: c }, sameClass: broad(c) === broad(resultClass(effect.ci, 'ratio', null)) }
        : { id: 'raw_scale', basis: 'policy_9_2', result: null, reason: raw.reason };
    } else out.sensitivity = { id: null, reason: m && m.reason === 'unrelated' ? 'unrelated_missing_counts_only' : 'none_named_for_complete_data' };
    return out;
  }

  // ---------------------------------------------------------------- Wilcoxon signed-rank
  const guarded = (analysis, f) => { try { return f(); } catch (e) { return refuse(analysis, e && e.message ? String(e.message) : 'ranks_failed'); } };

  /** Signed-rank test of the differences (exact, with ties and zeros handled by engine/ranks; zero differences
   *  are dropped, Wilcoxon's rule), the Hodges-Lehmann one-sample estimate and interval (R wilcox.test
   *  convention, achieved level reported), and the mean difference with its t interval (TA-G1-2). */
  function wilcoxon(groups, options = {}) {
    const bad = check('wilcoxon', groups, { options }); if (bad) return bad;
    const n = groups[0].values.length, [a, b] = lists(groups), d = diffsOf(a, b), nz = d.filter(v => v !== 0);
    if (n < 1) return refuse('wilcoxon', 'empty_group', { resultClass: 'C7', counts: counts(groups, options) });
    if (!nz.length) return refuse('wilcoxon', 'all_differences_zero', { counts: counts(groups, options) });
    return guarded('wilcoxon', () => {
      const sr = ranks.signedRank(d), hl = ranks.hodgesLehmann(nz), smallest = 2 / 2 ** nz.length;
      const out = { ok: true, analysis: 'wilcoxon', scale: 'raw', groups: groups.map(g => describe(g, false)), differences: describeDiff(d),
        effect: { kind: 'shift', estimate: hl.estimate, ci: hl.achievedConf > 0 ? hl.ci : null, ...(hl.achievedConf > 0 ? {} : { reason: 'too_few_differences_for_an_interval' }), level: 0.95, achievedLevel: hl.achievedConf, of: [1, 0], method: 'hodges_lehmann_one_sample_' + hl.method, ties: hl.ties, zerosDropped: sr.zeros },
        test: { statistic: 'V', value: sr.statistic, n: sr.n, zeros: sr.zeros, method: sr.method, ties: sr.ties, sided: 'two', alpha: ALPHA, ...pDisplay(sr.p),
          ...(sr.normal ? { normal: { z: sr.normal.z, p: sr.normal.p } } : {}) },
        resultClass: hl.achievedConf > 0 ? resultClass(hl.ci, 'difference', options.sesoi) : 'C0_inconclusive',
        checks: [{ id: 'smallest_possible_p', statistic: 'p_min_two_sided', value: Math.min(1, smallest), threshold: ALPHA, outcome: smallest >= ALPHA ? 'cannot_reach_alpha' : 'can_reach_alpha', switchesTest: false },
          { id: 'ties_or_zeros', outcome: sr.ties || sr.zeros ? 'present' : 'none', note: sr.ties ? 'interval_confidence_approximate' : null, switchesTest: false }],
        sensitivity: { id: null, reason: 'counts_only' }, counts: counts(groups, options) };
      if (n >= 2 && variance(d) > 0) { const o = oneSample(d); out.meanDifference = { estimate: o.mean, ci: o.ci, level: 0.95, method: 'paired_t' }; }
      return out;
    });
  }

  // ---------------------------------------------------------------- Friedman
  // Below 10 subjects the chi-square P is not trusted: the reported P is a permutation P over the within-subject rank
  // orderings (ties kept as observed, mid-ranks): exact enumeration (engine/ranks friedmanExact, matches R friedman.test and the 1937 table),
  // where that refuses (table too large), 100,000 within-subject shuffles from the fixed seed, P = (b + 1) / (R + 1) (Phipson and Smyth 2010: never 0).
  // The chi-square P stays as `pChiSquare`. From 10 subjects on the chi-square P is the reported one, as before.
  const FRIEDMAN_SMALL = 10, FRIEDMAN_SHUFFLES = 100000, FRIEDMAN_SEED = 20261129;
  function friedmanP(M, kw) {
    const n = M.length, k = M[0].length;
    if (n >= FRIEDMAN_SMALL) return { method: 'chi_square_approximation_tie_corrected', ...pDisplay(kw.p) };
    try {   // friedmanExact refuses a table too large to list (code too_large_for_exact): then the shuffles below
      const ex = ranks.friedmanExact(M);
      return { method: 'exact_permutation', ...pDisplay(ex.p), pChiSquare: kw.p, subjects: n };
    } catch (e) { if (!e || e.code !== 'too_large_for_exact') throw e; }
    const rng = createRng(FRIEDMAN_SEED), R0 = M.map(r => Array.from(midranks(r).ranks));
    const stat = sums => { let t = 0; for (const x of sums) t += (x - n * (k + 1) / 2) ** 2; return t; };
    const rs = new Float64Array(k); for (const r of R0) for (let j = 0; j < k; j++) rs[j] += r[j];
    const obs = stat(rs) - 1e-9;   // the sums are whole or half numbers: the tolerance only guards the order of float additions
    let b = 0;
    const row = R0.map(r => r.slice());
    for (let it = 0; it < FRIEDMAN_SHUFFLES; it++) {
      const sums = new Float64Array(k);
      for (const r of row) { rng.shuffle(r); for (let j = 0; j < k; j++) sums[j] += r[j]; }
      if (stat(sums) >= obs) b++;
    }
    return { method: 'monte_carlo_permutation', ...pDisplay((b + 1) / (FRIEDMAN_SHUFFLES + 1)), pChiSquare: kw.p, subjects: n, shuffles: FRIEDMAN_SHUFFLES, seed: FRIEDMAN_SEED, generator: GENERATOR };
  }
  /** Friedman test (tie-corrected chi-square, as R and SciPy), Kendall's W as the effect size (point only), and
   *  pairwise signed-rank follow-ups (exact, Hodges-Lehmann shift) with Holm (catalogue 7.4), all pairs or each
   *  against `control`. Periods are not allowed for (the tester's wording says so). */
  function friedman(groups, options = {}) {
    const bad = check('friedman', groups, { minGroups: 3, options }); if (bad) return bad;
    const n = groups[0].values.length, k = groups.length;
    if (n < 2) return refuse('friedman', 'fewer_than_2_units', { resultClass: 'C7', counts: counts(groups, options) });
    return guarded('friedman', () => {
      const M = Array.from({ length: n }, (_, i) => groups.map(g => g.values[i])), kw = ranks.kendallW(M);
      if (!Number.isFinite(kw.p)) return refuse('friedman', 'no_variation_within_units', { counts: counts(groups, options) });
      const ctl = Number.isInteger(options.control) ? options.control : null, planned = [];
      // above 10 groups the all-pairs table (a signed-rank test and Hodges-Lehmann interval a pair) is left out with a reason (crash-fix-1)
      const omitted = ctl === null && k > 10;
      for (let i = 0; !omitted && i < k; i++) for (let j = i + 1; j < k; j++) { if (ctl === null) planned.push([i, j]); else if (i === ctl || j === ctl) planned.push(i === ctl ? [i, j] : [j, i]); }
      const pairs = planned.map(([i, j]) => {
        const d = diffsOf(groups[i].values, groups[j].values), nz = d.filter(v => v !== 0);
        if (!nz.length) return { of: [j, i], reason: 'all_differences_zero', p: NaN };
        const sr = ranks.signedRank(d), hl = ranks.hodgesLehmann(nz);
        return { of: [j, i], estimate: hl.estimate, ci: hl.ci, achievedLevel: hl.achievedConf, method: 'hodges_lehmann_one_sample_' + hl.method, V: sr.statistic, signedRankMethod: sr.method, ties: sr.ties, zeros: sr.zeros, p: sr.p };
      });
      const adj = base.holm(pairs.map(q => q.p), planned.length);
      pairs.forEach((q, i) => { if (q.reason) return; Object.assign(q, pDisplay(q.p), { pHolm: adj[i], pHolmShown: pDisplay(adj[i]).shown }); q.resultClass = resultClass(q.ci, 'difference', options.sesoi, adj[i] < ALPHA); });
      return { ok: true, analysis: 'friedman', scale: 'raw', groups: groups.map(g => describe(g, false)),
        effect: { kind: 'concordance', estimate: kw.W, ci: null, reason: 'interval_not_built', method: 'kendall_w_tie_corrected', meanRankCorrelation: kw.meanRankCorrelation, rankSums: kw.rankSums, level: 0.95,
          family: { adjustment: 'holm', size: omitted ? k * (k - 1) / 2 : planned.length, of: ctl === null ? 'all_pairs' : 'each_against_control', control: ctl, ...(omitted ? { listed: false, reason: 'pairs_not_listed_above_10_groups', groups: k, pairCount: k * (k - 1) / 2 } : {}) }, pairs },
        test: { statistic: 'chi2', value: kw.chi2, df: kw.df, sided: 'upper', alpha: ALPHA, ...friedmanP(M, kw) },
        checks: [{ id: 'units', statistic: 'n_units', value: n, threshold: 10, outcome: n < 10 ? 'caution_chi_square_approximation' : 'at_or_above_threshold', note: 'threshold_is_a_choice', switchesTest: false }],
        sensitivity: { id: null, reason: 'counts_only' }, counts: counts(groups, options) };
    });
  }

  // ---------------------------------------------------------------- crossover with k conditions
  /** Every unit had every condition once, in the order `order[i]` (indices of groups). Fixed effects for unit,
   *  period and condition (engine lm); F for condition; every pair of conditions with the unadjusted interval,
   *  a Bonferroni simultaneous interval and Holm. Carry-over is assumed away, never tested (catalogue 4.2).
   *
   *  Sphericity is not assumed (QUESTIONS.md 19 November 2026, crossover3-hfl; test/crossover3-sim.mjs). The pooled
   *  error rejected 6 to 9% at 0.05 with no effect when the conditions differ in spread, and its pair intervals
   *  missed up to 16%. So:
   *  - S = the covariance of the model residuals laid out by condition, one row a unit, on nu = n - 2 (the residual
   *    df over k - 1: the unit, period and condition effects are already out, so these are period-adjusted);
   *  - the F keeps its value and is referred to F(e (k - 1), e (k - 1) nu) with e the Greenhouse-Geisser (1959)
   *    epsilon of S. Huynh-Feldt-Lecoutre, the planned choice, stayed at 6 to 7% up to 12 units here;
   *  - a pair: the estimate is unchanged; its variance is sum over units of a_i' S a_i, where a_i are the weights
   *    the estimate gives unit i's readings (by condition), on nu df. With every condition equally often in every
   *    period this is the variance of that pair's own differences over n. The pooled figures stay in `pooled`.
   *  With three units in a 3 x 3 Latin square the residuals leave no room for a correction (epsilon is 1 and a pair's SE is the
   *  pooled one, on 1 df). Caution `orders_not_balanced_over_periods` when the conditions are not equally often in each period. */
  function crossover3(groups, options = {}) {
    const log = !!options.log, bad = check('crossover3', groups, { minGroups: 3, log, options }); if (bad) return bad;
    const n = groups[0].values.length, k = groups.length, ord = options.order;
    if (!Array.isArray(ord) || ord.length !== n || ord.some(o => !Array.isArray(o) || o.length !== k || [...o].sort((x, y) => x - y).some((v, i) => v !== i))) return refuse('crossover3', 'bad_order');
    if (n < 2) return refuse('crossover3', 'fewer_than_2_units', { resultClass: 'C7', counts: counts(groups, options) });
    if (options.control != null && !(Number.isInteger(options.control) && options.control >= 0 && options.control < k)) return refuse('crossover3', 'bad_control');
    const rows = [];
    ord.forEach((o, i) => o.forEach((c, p) => rows.push({ unit: 'u' + i, period: 'p' + p, cond: 'c' + c, y: log ? Math.log(groups[c].values[i]) : groups[c].values[i] })));
    const data = { unit: rows.map(r => r.unit), period: rows.map(r => r.period), cond: rows.map(r => r.cond), y: rows.map(r => r.y) };
    const fit = lm.fit({ response: 'y', terms: ['unit', 'period', 'cond'] }, data);
    if (fit.aliasedTerms && fit.aliasedTerms.includes('cond')) return refuse('crossover3', 'condition_confounded_with_period', { counts: counts(groups, options) });
    if (!(fit.dfResidual > 0)) return refuse('crossover3', 'no_residual_df', { resultClass: 'C7', counts: counts(groups, options) });
    // Readings that the unit, period and condition effects reproduce exactly (or that are all the same) leave only rounding noise as error.
    // The floor is what rounding alone leaves: 64 units in the last place of the largest reading, squared, a reading.
    { const top = Math.max(...data.y.map(Math.abs)), ssRes = sum(Array.from(fit.residuals, r => r * r));
      if (!(ssRes > data.y.length * (64 * 2.220446049250313e-16 * top) ** 2)) return refuse('crossover3', 'no_spread', { counts: counts(groups, options) }); }
    const row = lm.anova(fit, { type: 2 }).row('cond'), mse = fit.sigma * fit.sigma, kind = log ? 'ratio' : 'difference', tf = v => (log ? Math.exp(v) : v);
    const idx = Object.fromEntries(fit.names.map((nm, i) => [nm, i])), coefIdx = c => (c === 0 ? null : idx['cond[T.c' + c + ']'] ?? idx['condc' + c] ?? idx['cond:c' + c]);
    const ctl = Number.isInteger(options.control) ? options.control : null, planned = [];
    for (let i = 0; i < k; i++) for (let j = i + 1; j < k; j++) { if (ctl === null) planned.push([i, j]); else if (i === ctl || j === ctl) planned.push(i === ctl ? [i, j] : [j, i]); }
    const m = planned.length;
    // Residual covariance by condition (S) and its Greenhouse-Geisser epsilon.
    const p1 = k - 1, nu = fit.dfResidual / p1, S = Array.from({ length: k }, () => new Array(k).fill(0));
    ord.forEach((o, i) => o.forEach((a, pa) => o.forEach((b, pb) => { S[a][b] += fit.residuals[i * k + pa] * fit.residuals[i * k + pb] / nu; })));
    const H = []; for (let j = 1; j < k; j++) { const h = new Array(k).fill(0), sc = Math.sqrt(j * (j + 1)); for (let q = 0; q < j; q++) h[q] = 1 / sc; h[j] = -j / sc; H.push(h); }   // orthonormal (Helmert) contrasts
    const quad = (u, v) => sum(u.map((x, a) => x * sum(v.map((y, b) => y * S[a][b]))));
    const M = H.map(u => H.map(v => quad(u, v))), trM = sum(M.map((r, a) => r[a])), trM2 = sum(M.map((r, a) => sum(r.map((v, b) => v * M[b][a]))));
    const eps = trM2 > 0 ? Math.min(1, Math.max(1 / p1, trM * trM / (p1 * trM2))) : 1;
    const pMain = row.F >= 0 ? Math.min(1, B.f_sf(row.F, eps * row.df, eps * fit.dfResidual)) : NaN;
    // Weights of a contrast of the coefficients on the readings: X (X'X)^-1 c, laid out by unit and condition.
    const design = lm.designMatrix({ response: 'y', terms: ['unit', 'period', 'cond'] }, data), col = fit.names.map(nm => design.names.indexOf(nm));
    const weights = c => { const g = fit.cov.map(r => sum(r.map((v, q) => v * c[q])) / mse);
      return ord.map((o, i) => { const w = new Array(k); o.forEach((cnd, pd) => { w[cnd] = sum(g.map((v, q) => v * design.X[i * k + pd][col[q]])); }); return w; }); };
    const pairs = planned.map(([i, j]) => {
      const c = new Array(fit.names.length).fill(0), ci_ = coefIdx(i), cj = coefIdx(j);
      if (ci_ != null) c[ci_] -= 1; if (cj != null) c[cj] += 1;
      const est = sum(c.map((v, q) => v * fit.coefficients[q])), sePooled = Math.sqrt(sum(c.map((v, q) => sum(c.map((w, r) => v * w * fit.cov[q][r]))))), dfPooled = fit.dfResidual;
      const se = Math.sqrt(sum(weights(c).map(w => quad(w, w)))), df = nu;
      const t = est / se, q95 = tQ(0.975, df), qb = tQ(1 - ALPHA / (2 * m), df), tPooled = est / sePooled, qp = tQ(0.975, dfPooled);
      return { of: [j, i], estimate: tf(est), ci: [est - q95 * se, est + q95 * se].map(tf), simultaneousCi: [est - qb * se, est + qb * se].map(tf), simultaneous: 'bonferroni', t, df, se, p: tP2(t, df),
        pooled: { se: sePooled, df: dfPooled, t: tPooled, p: tP2(tPooled, dfPooled), ci: [est - qp * sePooled, est + qp * sePooled].map(tf) } };
    });
    if (pairs.some(q => !(q.se > 1e-10 * q.pooled.se) || !Number.isFinite(q.p))) return refuse('crossover3', 'a_pair_has_no_spread', { counts: counts(groups, options) });
    if (!Number.isFinite(pMain) || !Number.isFinite(trM2)) return refuse('crossover3', 'values_out_of_range', { counts: counts(groups, options) });
    const adj = base.holm(pairs.map(q => q.p), m);
    pairs.forEach((q, i) => { Object.assign(q, pDisplay(q.p), { pHolm: adj[i], pHolmShown: pDisplay(adj[i]).shown }); q.resultClass = resultClass(q.ci, kind, options.sesoi, adj[i] < ALPHA); });
    // Every condition equally often in every period? If not, and the readings are correlated by time rather than by condition, the one
    // covariance by condition used above is wrong for some units: pair coverage fell to 0.88 to 0.92 with lopsided orders (review, QUESTIONS.md).
    const balanced = Array.from({ length: k }, (_, c) => Array.from({ length: k }, (_, pd) => ord.filter(o => o[pd] === c).length)).every(r => r.every(v => v * k === n));
    const out = { ok: true, analysis: 'crossover3', scale: log ? 'log' : 'raw', groups: groups.map(g => describe(g, log)),
      ...(balanced ? {} : { cautions: [{ id: 'orders_not_balanced_over_periods', on: 'test' }, { id: 'orders_not_balanced_over_periods', on: 'effect' }] }),
      test: { statistic: 'F', value: row.F, df: [eps * row.df, eps * fit.dfResidual], dfUncorrected: [row.df, fit.dfResidual], correction: 'greenhouse_geisser', epsilon: eps,
        sided: 'upper', alpha: ALPHA, adjustedFor: ['unit', 'period'], ...pDisplay(pMain) },
      effect: { kind, level: 0.95, family: { adjustment: 'holm', size: m, of: ctl === null ? 'all_pairs' : 'each_against_control', control: ctl, error: 'separate_per_pair' }, pairs },
      withinUnit: { mse, sd: fit.sigma, df: fit.dfResidual, ...(log ? { cv: Math.sqrt(Math.exp(mse) - 1) } : {}) },
      checks: [tableRule('residuals_standardised', n, k, k - 1) || shapiroCheck('residual_shape', 'residuals_standardised', Array.from(fit.residuals, r => r / fit.sigma)),
        { id: 'uncorrected_f', statistic: 'F', value: row.F, df: [row.df, fit.dfResidual], p: row.p, switchesTest: false },
        { id: 'carry_over', outcome: 'assumed_not_tested', switchesTest: false }], counts: counts(groups, options) };
    if (log) {
      const raw = crossover3(groups.map(g => ({ name: g.name, values: g.values })), { order: ord, sesoi: null, control: ctl });
      out.sensitivity = raw.ok ? { id: 'raw_scale', basis: 'policy_9_2', result: { test: raw.test, pairs: raw.effect.pairs.map(q => ({ of: q.of, estimate: q.estimate, ci: q.ci, p: q.p, pHolm: q.pHolm, resultClass: q.resultClass })) },
        sameClass: raw.effect.pairs.every((q, i) => broad(q.resultClass) === broad(resultClass(pairs[i].ci, 'ratio', null, pairs[i].pHolm < ALPHA))) } : { id: null, reason: raw.reason };
    } else out.sensitivity = { id: null, reason: 'none_named_for_complete_data' };
    return out;
  }

  // ---------------------------------------------------------------- 2 x 2 crossover
  function xoverSetup(name, groups, options, { log = false, binary = false } = {}) {
    const bad = check(name, groups, { log, options }); if (bad) return bad;
    const n = groups[0].values.length, first = options.first;
    if (!Array.isArray(first) || first.length !== n || first.some(f => f !== 0 && f !== 1)) return refuse(name, 'bad_order');
    if (binary && groups.some(g => g.values.some(v => v !== 0 && v !== 1))) return refuse(name, 'values_not_binary');
    const seq = [[], []];   // seq[0]: group 2 first (index 1), seq[1]: group 1 first, as analyse.js (sides[1] first, sides[0] first)
    first.forEach((f, i) => seq[f === 1 ? 0 : 1].push(i));
    if (!seq[0].length || !seq[1].length) return refuse(name, 'needs_both_orders', { counts: counts(groups, options, { byOrder: [seq[0].length, seq[1].length] }) });
    return { n, first, seq };
  }
  const orderCounts = (groups, options, seq) => counts(groups, options, { byOrder: [seq[0].length, seq[1].length], orderMeaning: ['group_2_first', 'group_1_first'] });
  // each unit's first reading minus its second, on the analysis scale, by order
  const periodDiffs = (groups, seq, log) => { const v = lists(groups).map(l => (log ? l.map(Math.log) : l)); return [seq[0].map(i => v[1][i] - v[0][i]), seq[1].map(i => v[0][i] - v[1][i])]; };

  function xoverCore(pB, pA, level) {   // pooled t on the period differences; treatment = half the difference of order means
    const n1 = pB.length, n2 = pA.length, df = n1 + n2 - 2, m1 = mean(pB), m2 = mean(pA);
    const ss = sum(pB.map(v => (v - m1) ** 2)) + sum(pA.map(v => (v - m2) ** 2)), s2 = ss / df, se = Math.sqrt(s2 * (1 / n1 + 1 / n2));
    const q = tQ(1 - (1 - level) / 2, df), diff = m1 - m2, t = diff / se;
    return { n1, n2, df, m1, m2, s2, se: se / 2, estimate: diff / 2, ci: [(diff - q * se) / 2, (diff + q * se) / 2], t, p: tP2(t, df), period: -(m1 + m2) / 2, mse: s2 / 2 };
  }

  /** 2 x 2 crossover by the model with unit (fixed), period and treatment, written as the pooled t on the period
   *  differences of the two orders (the same estimate and df as the linear model, one unit allowed in an order).
   *  options: { first, log, sesoi, level = 0.95, missing, planned }. Log: the ratio, the within-unit CV, and the
   *  90% interval of the bioequivalence form (TA-G1-7). Carry-over: assumed, never tested. */
  function xover(groups, options = {}) {
    const log = !!options.log, level = options.level || 0.95, S = xoverSetup('xover', groups, options, { log }); if (S.ok === false) return S;
    const { seq } = S, [pB, pA] = periodDiffs(groups, seq, log), n = S.n;
    if (n < 3) return refuse('xover', 'fewer_than_3_units', { resultClass: 'C7', counts: orderCounts(groups, options, seq) });
    const c = xoverCore(pB, pA, level), c90 = xoverCore(pB, pA, 0.9), kind = log ? 'ratio' : 'difference';
    if (!(c.s2 > 0)) return refuse('xover', 'no_spread', { counts: orderCounts(groups, options, seq) });
    const effect = log ? { kind, estimate: Math.exp(c.estimate), ci: c.ci.map(Math.exp), level, of: [1, 0], method: 'crossover_t_on_natural_logs' }
      : { kind, estimate: c.estimate, ci: c.ci, level, of: [1, 0], method: 'crossover_t' };
    const out = { ok: true, analysis: 'xover', scale: log ? 'log' : 'raw', groups: groups.map(g => describe(g, log)), effect,
      test: { statistic: 't', value: c.t, df: c.df, se: c.se, sided: 'two', alpha: ALPHA, ...pDisplay(c.p) },
      resultClass: resultClass(effect.ci, kind, options.sesoi),
      period: { estimate: c.period, of: 'second_minus_first', tested: false },
      withinUnit: { mse: c.mse, sd: Math.sqrt(c.mse), df: c.df, ...(log ? { cv: Math.sqrt(Math.exp(c.mse) - 1) } : {}) },
      ...(log ? { bioequivalence: { level: 0.9, ratio: Math.exp(c90.estimate), ci: c90.ci.map(Math.exp) } } : {}),
      checks: [(g => (g ? { ...g, id: 'period_difference_shape' } : null))(pooledRule('period_differences_from_order_means', [pB.length, pA.length], n - 2)) || shapiroCheck('period_difference_shape', 'period_differences_from_order_means', [pB, pA].flatMap(l => { const m = mean(l); return l.map(v => v - m); })),
        { id: 'carry_over', outcome: 'assumed_not_tested', switchesTest: false },
        { id: 'units_per_order', statistic: 'smallest_n', value: Math.min(c.n1, c.n2), outcome: 'counted', switchesTest: false }],
      counts: orderCounts(groups, options, seq) };
    const m = options.missing;
    if (m && m.reason === 'possibly_related' && m.counts[0] > 0) out.sensitivity = { id: null, reason: 'tipping_point_not_built_for_crossover' };
    else if (m && m.reason === 'died') out.sensitivity = { id: null, reason: 'worst_rank_not_defined_for_crossover' };
    else if (log) {
      const raw = xover(groups.map(g => ({ name: g.name, values: g.values })), { first: options.first, sesoi: null, level }), cr = raw.ok ? resultClass(raw.effect.ci, 'difference', null) : null;
      out.sensitivity = raw.ok ? { id: 'raw_scale', basis: 'policy_9_2', result: { effect: raw.effect, test: raw.test, resultClass: cr }, sameClass: broad(cr) === broad(resultClass(effect.ci, 'ratio', null)) }
        : { id: 'raw_scale', basis: 'policy_9_2', result: null, reason: raw.reason };   // as pairedt: the measured-scale run refused
    } else out.sensitivity = { id: null, reason: m && m.reason === 'unrelated' ? 'unrelated_missing_counts_only' : 'none_named_for_complete_data' };
    return out;
  }

  /** 2 x 2 crossover by ranks: Mann-Whitney (exact, ties counted) on the period differences of the two orders, with
   *  the Hodges-Lehmann shift between orders halved to a treatment effect. options: { first, sesoi, missing, planned } */
  function xoverrank(groups, options = {}) {
    const S = xoverSetup('xoverrank', groups, options); if (S.ok === false) return S;
    const { seq } = S, [pB, pA] = periodDiffs(groups, seq, false);
    return guarded('xoverrank', () => {
      const mw = ranks.mannWhitney(pB, pA), hl = ranks.hodgesLehmann(pB, pA), smallest = 2 / Math.exp(Stats.lnChoose(pB.length + pA.length, pB.length)), half = hl.ci.map(v => v / 2);
      return { ok: true, analysis: 'xoverrank', scale: 'raw', groups: groups.map(g => describe(g, false)),
        effect: { kind: 'shift', estimate: hl.estimate / 2, ci: half, level: 0.95, achievedLevel: hl.achievedConf, of: [1, 0], method: 'hodges_lehmann_period_differences_halved_' + hl.method },
        test: { statistic: 'U', value: mw.statistic, method: mw.method, ties: mw.ties, of: 'group_2_first_larger', sided: 'two', alpha: ALPHA, ...pDisplay(mw.p) },
        resultClass: resultClass(half, 'difference', options.sesoi),
        checks: [{ id: 'smallest_possible_p', statistic: 'p_min_two_sided_no_ties', value: Math.min(1, smallest), threshold: ALPHA, outcome: smallest >= ALPHA ? 'cannot_reach_alpha' : 'can_reach_alpha', switchesTest: false },
          { id: 'carry_over', outcome: 'assumed_not_tested', switchesTest: false }],
        sensitivity: { id: null, reason: 'counts_only' }, counts: orderCounts(groups, options, seq) };
    });
  }

  /** 2 x 2 crossover, yes (1) or no (0): the Mainland-Gart test, Fisher's exact test on the table of changed answers
   *  (rows: group 2 first, group 1 first; columns: yes the first time only, yes the second time only). The table's
   *  conditional odds ratio estimates the squared treatment odds ratio, so the effect is its square root. */
  function mainlandgart(groups, options = {}) {
    const S = xoverSetup('mainland_gart', groups, options, { binary: true }); if (S.ok === false) return S;
    const { seq } = S, [g1, g2] = lists(groups);
    const cnt = (idx, x, y) => [idx.filter(i => x[i] === 1 && y[i] === 0).length, idx.filter(i => x[i] === 0 && y[i] === 1).length];
    const table = [cnt(seq[0], g2, g1), cnt(seq[1], g1, g2)], nn = sum(table.flat());
    const base0 = { ok: true, analysis: 'mainland_gart', scale: 'raw', groups: groups.map(g => describe(g, false)), table, counts: orderCounts(groups, options, seq), sensitivity: { id: null, reason: options.missing ? 'best_worst_case_not_built_for_crossover' : 'none_named_for_complete_data' } };
    const empty = !nn ? 'no_answer_changed' : (!(table[0][0] + table[0][1]) || !(table[1][0] + table[1][1]) || !(table[0][0] + table[1][0]) || !(table[0][1] + table[1][1])) ? 'changes_all_in_one_order_or_one_period' : null;
    if (empty) return { ...base0, effect: { kind: 'odds_ratio', estimate: null, ci: null, reason: empty, of: [1, 0] }, test: { statistic: 'fisher_exact', method: 'exact', sided: 'two', alpha: ALPHA, ...pDisplay(1) },
      resultClass: 'C0_inconclusive', checks: [{ id: 'changed_answers', value: nn, outcome: empty, switchesTest: false }] };
    const f = Stats.fisherExact(table); if (!f.ok) return refuse('mainland_gart', f.reason || 'fisher_failed', { counts: orderCounts(groups, options, seq) });
    const ci = f.ci.map(Math.sqrt);
    return { ...base0, effect: { kind: 'odds_ratio', estimate: Math.sqrt(f.oddsRatio), ci, level: 0.95, of: [1, 0], method: 'square_root_of_conditional_odds_ratio_of_the_changed_answers',
        table: { estimate: f.oddsRatio, ci: f.ci, method: 'conditional_mle_exact' } },
      test: { statistic: 'fisher_exact', method: 'exact', sided: 'two', alpha: ALPHA, ...pDisplay(f.p) },
      resultClass: resultClass(ci.map(v => Math.min(v, 1e300)), 'ratio', options.sesoi),   // an open end (zero cell) stays an end the class can use
      checks: [{ id: 'changed_answers', statistic: 'n_changed', value: nn, outcome: nn < 5 ? 'few_changed_answers' : 'counted', switchesTest: false }] };
  }

  return { pairedt, wilcoxon, friedman, crossover3, xover, xoverrank, mainlandgart, ANALYSES: ['paired_t', 'wilcoxon', 'friedman', 'crossover3', 'xover', 'xoverrank', 'mainland_gart'] };
}

// Loads everything once (Node or browser). The linear model needs the linalg WebAssembly bytes; in Node they are
// read from `../linalg/pkg`, in a browser pass them: load({ linalgBytes }).
let pending = null;
export function load(options = {}) {
  if (!pending) pending = (async () => {
    const base = await loadBase(options), B = await loadBoost(options.distBytes);
    const [{ loadLinalg }, { createLm }, { loadDist }] = await Promise.all([import('../linalg/linalg.mjs'), import('../lm/lm.mjs'), import('../lm/boost-dist.mjs')]);
    let bytes = options.linalgBytes;
    if (!bytes) { const { readFileSync } = await import('node:fs'); bytes = readFileSync(new URL('../linalg/pkg/tally_linalg.wasm', import.meta.url)); }
    const lm = createLm({ la: await loadLinalg(bytes), dist: await loadDist(options.distBytes) });
    return createPaired({ B, Stats: globalThis.Stats, base, lm });
  })().catch(e => { pending = null; throw e; });
  return pending;
}
