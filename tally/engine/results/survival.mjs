// Tally engine, results: survival analyses (own file, one worker per file).
// MIT, Copyright (c) 2026 Daniel Brady. Clean-room, from the formulas cited beside each part.
// Same contract as results.mjs (README.md, "Every result object"): plain objects of numbers, arrays and keys; no visible words.
// Numbers come from the survival engine (tally/engine/survival, part C1); this file only chooses, combines and labels them.
//
//   const V = await load();
//   V.kaplanmeier(data, { order, at, horizon, sesoi, level, curve })    // TA-G6-1 to TA-G6-3: Kaplan-Meier, log-rank, Cox hazard ratio
//   V.stratlogrank(data, { order, at, horizon, sesoi, level })   // TA-G6-2, TA-G6-3: stratified log-rank and stratified Cox
//   V.coxinteraction(data, { treatmentLevels, withinLevels, sesoi, level })   // fly row 11: ratio of hazard ratios, simple effects
//
// data = { time: [numbers >= 0], event: [1/0 or true/false], group: [names], strata: [keys] (stratlogrank: required),
//          cluster: [keys] (optional: the unit the individuals share, e.g. vial) }; one row per individual, no missing values.
// options: order = [group names], the first is the reference (default: order of first appearance); at = a fixed time for
//   "survival at t" (null: not given); horizon = the restricted-mean horizon fixed in advance (default: the smallest of the
//   groups' last follow-up times, as survRM2); sesoi = smallest hazard ratio of interest (> 1); level = 0.95;
//   curve = true adds to each group its Kaplan-Meier curve, `curve: { time, survival, lower, upper, atRisk, events, censored }`, one
//   place per distinct time of the group (log-log limits at `level`, NaN where the curve is at 1 or 0); left out, nothing is added.
//
// Choices (two independent subagents, QUESTIONS.md 2026-11-19 "survival result objects"):
// - Effect: Cox hazard ratio (Efron ties) of each group against the reference; the interval is the profile-likelihood interval
//   (Venzon and Moolgavkar 1988; an open side is Infinity or 0, never a Wald limit). With 3+ groups the intervals are Bonferroni
//   at level 1 - alpha/(k-1) and the classes come from them; the k-1 df log-rank is the global test.
// - With a cluster column (5 clusters or more): the interval and P are the engine's `cluster.small` (QUESTIONS.md 19 November,
//   "Cox few clusters: score-space CR2"): CR2-type score SE, t on its Bell-McCaffrey df per coefficient, at the (Bonferroni)
//   level; method 'cox_efron_cluster_cr2_t'. Below 3 effective df (Cox df or design df) a comparison gets no interval or P
//   (`reason: 'too_few_effective_clusters'`, C7) and the main test is withheld (`test: null`, `testReason`); below 8 df the
//   warning 'few_effective_clusters' rides on the effect and the test. `cluster.scaled` (SE x sqrt(G/(G-1)), t on G-1; the
//   18 November rule, anti-conservative with few vials) is kept in `cox.cluster` as information. The main P is that Cox P
//   (3+ groups: the smallest P times k-1); the log-rank P (individuals independent) is information.
//   3+ groups with clusters (QUESTIONS.md 19 November, "clustered Cox results: max-t"): the intervals and adjusted P come
//   from the engine's clusterMaxT, each group against the reference (the control): max-t on the smallest contrast or design
//   df when that is 8 or more (`adjusted: 'max_t'`, the main P the smallest adjusted P), else Bonferroni on each own df
//   (as above); `ciUnadjusted` (stated level) kept; all pairs in `effect.pairs` (information); a refused family keeps
//   Bonferroni per comparison with `simultaneousReason`.
//   Fewer than 5 clusters: Kaplan-Meier curves and medians are given; the test and the hazard ratio are refused
//   (`test: null`; `effect` keeps the point estimate, `ci: null`, `reason: 'fewer_than_5_clusters'`; resultClass C7):
//   leaving the cluster column out does not make a P valid.
// - Sensitivity fixed in advance: the restricted mean survival time difference at the horizon (Royston and Parmar 2013;
//   Uno et al. 2014), which needs no proportional hazards; stratified: per-stratum differences weighted by stratum size.
//   Variance as survRM2: sum over event times of A(t)^2 d / (n (n - d)), A(t) = area under the curve from t to the horizon.
//   `sameClass` compares direction only (the RMST has no SESOI on the hazard-ratio scale).
//   With 3+ groups the RMST intervals use the same Bonferroni level as the hazard ratios.
// - Clusters are keyed as given, across strata (as R coxph): name vials uniquely across experiments.
// - Very unequal clusters (a few vials far larger than the rest; the engine's sizeRatio under 0.7): no interval, P or main
//   test (`reason`, `testReason`: 'cluster_sizes_very_unequal'), the estimate kept: the df assume independent rows and the
//   null rejection was 0.06 to 0.075 there (QUESTIONS.md 19 November, "CR2: very unequal holders").
// - Proportional hazards: the engine's score test on the rank of time (as R cox.zph(transform = "rank")), information only.
// - Cox fallback ladder (engine coxLadder; QUESTIONS.md 19 November "rung after Firth" and "results through the Cox ladder"):
//   a planned Efron fit with no finite maximum (monotone likelihood, no convergence) goes to Firth's penalised Cox with
//   Breslow ties (Heinze and Schemper 2001; as coxphf): estimate, penalised profile interval (Bonferroni level with 3+
//   groups) and penalised LR P, classes from that interval as usual; the PH check is not run on Firth fits. With strata
//   or clusters Firth is refused and the score test at 0 (planned Efron ties) is used: a P only (`effect.estimate` null,
//   `reason: 'no_finite_estimate'`, each effect C7; with 3+ groups the overall class follows the main test's P, as with
//   the log-rank); with clusters the main test is the robust score statistic (coxph's rscore, joint over the groups)
//   referred to its cluster permutation distribution (method 'cox_robust_score_permutation': vials permuted, or flies
//   within a vial holding several groups, within strata; exact up to 10,000 arrangements, else 9,999 seeded draws;
//   `permutation` gives unit, arrangements, smallestP and reachesAlpha: 2 against 3 vials cannot give P below 0.1),
//   with the chi-squared P beside it as `approximate` (information) and on `cox.scoreTest`; information otherwise
//   (the log-rank stays the test). Below 5 clusters the point estimate comes from the same ladder (Firth when it applies). The P from the
//   score test after a failed Firth profile (`pMethodDiffers`, `pSource: 'score_at_zero'`) has no test (no case found);
//   with 3+ groups a failed Firth profile P stays NaN with `pReason: 'p_not_computed'`. `cox.rung` ('planned', 'firth', 'score_test'),
//   `cox.steps` (each refused rung and why), `tiesChanged` (Efron planned, Breslow used, tied deaths) and
//   `pMethodDiffers` (a Firth P taken from the score test at 0) are on `cox` and on each effect. coxinteraction:
//   Firth on both parametrisations; the score-test rung tests all columns jointly, not the interaction, so no result.
import { loadDist } from '../lm/boost-dist.mjs';
import { loadLinalg } from '../linalg/linalg.mjs';
import { createSurvival as createEngine } from '../survival/survival.mjs';
import { loadMaxT } from '../survival/maxt.mjs';
import { createRng, GENERATOR } from '../resampling/rng.mjs';
import { pDisplay, resultClass } from './results.mjs';

const ALPHA = 0.05, LEVEL = 0.95, MIN_CLUSTERS = 5;
// the cluster permutation test of the robust score statistic (QUESTIONS.md 19 November, "robust score test: small samples")
const PERM_EXACT_MAX = 10000, PERM_DRAWS = 9999, PERM_SEED = 20261119, PERM_TOL = 1e-9;
const refuse = (analysis, reason, extra = {}) => ({ ok: false, analysis, reason, ...extra });
const snake = (code) => String(code).replace(/-/g, '_');

// Clustered Cox: the engine's cluster.small carries the risk-set centring term (every clustered fit, strata or not)
// (QUESTIONS.md 19 November, "stratified CR2: risk-set centring"; before it the single-contrast t was liberal with strata
// and was withheld for one commit, 8f4178a8). Single-contrast rejection 0.02 to 0.055 and Bonferroni family 0.01 to 0.04 at
// 0.05 (survival/test/stratcr2-sim.json). The max-t step was not simulated again with the corrected covariance, so:
// Stratified clustered Cox, 3+ groups (QUESTIONS.md 19 November, "stratified clustered max-t withheld"): the max-t step's
// null family-wise error was 0.05 to 0.08 at nominal 0.05 with strata (unstratified: 0.0535 or less), so with strata the
// family is Bonferroni on each contrast's own df whatever the df: the engine's below-8-df rule, the same numbers, taken
// from clusterMaxT's parts (intervals: false; its refusals under 3 df kept). `withheld` names why (result key).
export function withheldMaxT(sv, dist, fit, { family, level }) {
  const F = sv.clusterMaxT(fit, { family, control: 0, level, intervals: false });
  if (!F.ok) return F;
  const m = F.rows.length, lvl = F.level, small = F.smallestDf;
  const warnings = small < 8 ? ['few-effective-clusters'] : [];
  if (small < 4) warnings.push('very-few-effective-clusters');
  const rows = F.rows.map(r => {
    const c = dist.tInv(1 - (1 - lvl) / (2 * m), r.df), pr = dist.tTwoSided(r.t, r.df);
    return { ...r, p: pr, jointDf: r.df, pAdjusted: Math.min(1, m * pr), pAdjustedError: 0, critical: c, criticalError: 0,
      lower: Math.exp(r.estimate - c * r.se), upper: Math.exp(r.estimate + c * r.se) };
  });
  return { ...F, method: 'bonferroni', df: null, rows, warnings, seed: null, withheld: 'stratified_maxt_withheld' };
}

export function createSurvival({ sv, dist, maxt = null }) {
  // ---------------------------------------------------------------- input
  function read(A, data, options, needStrata) {
    if (!data || typeof data !== 'object') return { err: refuse(A, 'values_not_numbers') };
    const { time, event, group } = data;
    if (!Array.isArray(time) || !Array.isArray(event) || !Array.isArray(group)) return { err: refuse(A, 'values_not_numbers') };
    const n = time.length;
    for (const c of [event, group, data.strata, data.cluster]) if (c != null && (!Array.isArray(c) || c.length !== n)) return { err: refuse(A, 'columns_differ_in_length') };
    if (!n || time.some(t => typeof t !== 'number' || !Number.isFinite(t) || t < 0)) return { err: refuse(A, 'values_not_numbers') };
    if (event.some(e => !(e === 0 || e === 1 || e === true || e === false))) return { err: refuse(A, 'event_not_0_or_1') };
    if (group.some(g => g == null || g === '') || (data.strata && data.strata.some(s => s == null || s === '')) || (data.cluster && data.cluster.some(s => s == null || s === ''))) return { err: refuse(A, 'missing_label') };
    if (needStrata && !data.strata) return { err: refuse(A, 'no_strata') };
    const seen = [...new Set(group.map(String))];
    let order = seen;
    if (options.order != null) {
      order = options.order.map(String);
      if (new Set(order).size !== order.length || order.length !== seen.length || seen.some(g => !order.includes(g))) return { err: refuse(A, 'order_not_the_groups') };
    }
    if (order.length < 2) return { err: refuse(A, 'wrong_number_of_groups') };
    const level = options.level ?? LEVEL;
    if (!(level > 0 && level < 1)) return { err: refuse(A, 'bad_level') };
    if (options.at != null && !(Number.isFinite(options.at) && options.at >= 0)) return { err: refuse(A, 'bad_time') };
    if (options.horizon != null && !(Number.isFinite(options.horizon) && options.horizon > 0)) return { err: refuse(A, 'bad_horizon') };
    const ev = event.map(e => (e === true || e === 1 ? 1 : 0)), g = group.map(String);
    const strata = data.strata ? data.strata.map(String) : null, cluster = data.cluster ? data.cluster.map(String) : null;
    return { n, time, ev, g, order, strata, cluster, level };
  }

  // ---------------------------------------------------------------- cluster permutation of the robust score test
  // The robust score statistic T (coxph's rscore at beta = 0) recomputed over rearrangements of the group labels that
  // keep the clusters: vials holding one group (and one stratum) are the units, their labels permuted among the vials of
  // the same stratum; in a vial holding several groups (or strata) the flies' labels are permuted within each vial and
  // stratum. Group sizes per block stay fixed. Every distinct arrangement when there are at most PERM_EXACT_MAX
  // (P = share with T* >= T, the observed one included), else PERM_DRAWS seeded draws (P = (1 + b) / (B + 1),
  // Phipson and Smyth 2010). Exact under exchangeability of the permuted units (Gail et al. 1996, Stat Med 15:1069);
  // T is studentised (Chung and Romano 2013). smallestP: the smallest P this design can give (exact: the share of
  // arrangements reaching the largest T; drawn: the P an observed T equal to the largest drawn T would get). An arrangement whose T cannot be computed counts as
  // reaching T (conservative; `failed`).
  function scorePermutation({ time, ev, g, order, strata, cluster }, observed, { exactMax = PERM_EXACT_MAX, draws = PERM_DRAWS } = {}) {
    const sOf = i => (strata ? strata[i] : ''), byVial = new Map(), vialUnits = new Map(), cells = [];
    cluster.forEach((c, i) => { if (!byVial.has(c)) byVial.set(c, []); byVial.get(c).push(i); });
    for (const rows of byVial.values()) {
      const r0 = rows[0];
      if (rows.every(i => g[i] === g[r0] && sOf(i) === sOf(r0))) {
        if (!vialUnits.has(sOf(r0))) vialUnits.set(sOf(r0), []);
        vialUnits.get(sOf(r0)).push({ rows, label: g[r0] });
      } else {
        const byCell = new Map();
        for (const i of rows) { if (!byCell.has(sOf(i))) byCell.set(sOf(i), []); byCell.get(sOf(i)).push({ rows: [i], label: g[i] }); }
        cells.push(...byCell.values());
      }
    }
    const vialBlocks = [...vialUnits.values()].filter(b => new Set(b.map(u => u.label)).size > 1);
    const flyBlocks = cells.filter(b => new Set(b.map(u => u.label)).size > 1), blocks = [...vialBlocks, ...flyBlocks];
    const unit = !flyBlocks.length ? 'vial' : !vialBlocks.length ? 'fly_within_vial' : 'vial_and_fly_within_vial';
    // distinct arrangements: the product of each block's multinomial coefficient
    let N = 1;
    for (const b of blocks) {
      const cnt = new Map(); b.forEach(u => cnt.set(u.label, (cnt.get(u.label) || 0) + 1));
      let m = 0; for (const c of cnt.values()) for (let j = 1; j <= c; j++) { m++; N = N * m / j; }
    }
    N = Math.round(N);
    const lab = g.slice(), xCols = {};
    const T = () => {
      order.slice(1).forEach((nm, q) => { xCols['g' + (q + 1)] = lab.map(v => (v === nm ? 1 : 0)); });
      const r = sv.scoreTest({ time, event: ev, x: xCols, cluster, ...(strata ? { strata } : {}) }, { ties: 'efron' });
      return r.ok ? r.statistic : null;
    };
    const assign = (b, labels) => b.forEach((u, j) => { for (const i of u.rows) lab[i] = labels[j]; });
    const tol = PERM_TOL * Math.max(1, observed), stats = [];
    let failed = 0;
    const record = () => { const t = T(); if (t === null) failed++; stats.push(t === null ? Infinity : t); };
    const exact = N <= exactMax;
    if (exact) {
      // every distinct multiset permutation of each block, the blocks crossed
      const perms = labels => {
        const out = [], cnt = new Map(); labels.forEach(l => cnt.set(l, (cnt.get(l) || 0) + 1));
        const keys = [...cnt.keys()], cur = [];
        const rec = () => {
          if (cur.length === labels.length) { out.push(cur.slice()); return; }
          for (const k of keys) if (cnt.get(k) > 0) { cnt.set(k, cnt.get(k) - 1); cur.push(k); rec(); cur.pop(); cnt.set(k, cnt.get(k) + 1); }
        };
        rec(); return out;
      };
      const lists = blocks.map(b => perms(b.map(u => u.label)));
      const cross = k => { if (k === blocks.length) { record(); return; } for (const l of lists[k]) { assign(blocks[k], l); cross(k + 1); } };
      cross(0);
    } else {
      const rng = createRng(PERM_SEED);
      for (let d = 0; d < draws; d++) { for (const b of blocks) assign(b, rng.shuffle(b.map(u => u.label))); record(); }
    }
    const b = stats.filter(t => t >= observed - tol).length;
    const p = exact ? b / stats.length : (1 + b) / (draws + 1);
    const top = stats.reduce((a, t) => (Number.isFinite(t) && t > a ? t : a), -Infinity), atTop = stats.filter(t => t >= top - PERM_TOL * Math.max(1, top)).length;
    const smallestP = exact ? atTop / stats.length : (1 + atTop) / (draws + 1);
    return { p, permutation: { unit, arrangements: N, exact, draws: exact ? null : draws, seed: exact ? null : PERM_SEED, generator: exact ? null : GENERATOR,
      atLeastObserved: b, smallestP, reachesAlpha: smallestP <= ALPHA, mcSe: exact ? null : Math.sqrt(p * (1 - p) / draws), failed } };
  }

  // ---------------------------------------------------------------- restricted mean survival time (one curve)
  function rmst(c, tau) {
    // area under the step function S from 0 to tau; variance as survRM2 (Klein and Moeschberger 2003, 4.5)
    const pts = []; let prevT = 0, prevS = 1, area = 0;
    for (let j = 0; j < c.time.length && c.time[j] <= tau; j++) {
      area += prevS * (c.time[j] - prevT); prevT = c.time[j]; prevS = c.survival[j];
      if (c.nEvents[j] > 0) pts.push({ j, cum: area });
    }
    area += prevS * (tau - prevT);
    let v = 0;
    for (const { j, cum } of pts) { const A = area - cum, n = c.atRisk[j], d = c.nEvents[j]; if (n > d) v += A * A * d / (n * (n - d)); }
    return { estimate: area, se: Math.sqrt(v), variance: v };
  }
  function rmstSensitivity(blocks, order, tauOpt, level, mainSide) {
    // blocks: [{ weight, curves: Map(name -> curve) }]; the horizon is common to all blocks and groups
    if (blocks.some(b => order.some(nm => !b.curves.has(nm)))) return { id: null, reason: 'a_group_missing_in_a_stratum' };
    // The largest horizon, as survRM2::rmst2: a curve whose last observation is a death has reached 0 and stays there,
    // so it sets no limit; a curve ending in a censored observation cannot be read past it. Never past the largest
    // last time of all. The default horizon is that largest allowed value (survRM2's default tau).
    const ends = blocks.flatMap(b => order.map(nm => { const c = b.curves.get(nm), j = c.time.length - 1; return { t: c.time[j], dead: c.survival[j] === 0 }; }));
    const shortest = Math.min(...ends.map(e => e.t)), longest = Math.max(...ends.map(e => e.t));
    const last = Math.min(longest, ...ends.filter(e => !e.dead).map(e => e.t));
    const tau = tauOpt ?? last, z = dist.normInv(1 - (1 - level) / 2);
    if (!(tau > 0)) return { id: null, reason: 'no_follow_up' };
    // a horizon past that would extrapolate a curve (survRM2 refuses it too)
    if (tau > last) return { id: null, reason: 'horizon_beyond_follow_up', horizon: tau, lastFollowUp: last };
    const W = blocks.reduce((s, b) => s + b.weight, 0);
    const per = order.map(nm => { let est = 0, v = 0; for (const b of blocks) { const r = rmst(b.curves.get(nm), tau), w = b.weight / W; est += w * r.estimate; v += w * w * r.variance; } return { name: nm, estimate: est, se: Math.sqrt(v), variance: v }; });
    const diffs = per.slice(1).map((p, i) => {
      const est = p.estimate - per[0].estimate, se = Math.sqrt(p.variance + per[0].variance), pv = 2 * dist.normSf(Math.abs(est / se));
      if (!(se > 0) || !Number.isFinite(pv)) return { of: [i + 1, 0], estimate: est, se, ci: null, level, p: null, reason: 'no_variance_in_restricted_mean' };
      return { of: [i + 1, 0], estimate: est, se, ci: [est - z * se, est + z * se], level, ...pDisplay(pv) };
    });
    const side = (ci) => (ci[1] < 0 ? 'higher_hazard' : ci[0] > 0 ? 'lower_hazard' : 'inconclusive');
    const sameClass = diffs.every((d, i) => d.ci && side(d.ci) === mainSide[i]);
    return { id: 'rmst_difference', basis: 'royston_parmar_2013', information: true, assumesIndependence: true,
      result: { horizon: tau, horizonFrom: tauOpt != null ? 'fixed' : last === shortest ? 'smallest_last_follow_up' : 'largest_horizon_allowed_survrm2', weights: blocks.length > 1 ? 'stratum_size' : null,
        groups: per.map(({ name, estimate, se }) => ({ name, estimate, se })), differences: diffs, method: 'normal_interval' },
      sameClass, compares: 'direction_only' };
  }

  // ---------------------------------------------------------------- the analysis (both tester ids)
  function analyse(A, data, options, stratified) {
    const r = read(A, data, options, stratified); if (r.err) return r.err;
    const { n, time, ev, g, order, strata, cluster, level } = r, k = order.length;
    const sizes = order.map(nm => g.filter(x => x === nm).length);
    if (sizes.some(s => s === 0)) return refuse(A, 'empty_group');
    // Kaplan-Meier per group (pooled over strata: the curves shown)
    // with a cluster column the limits of the curve and of the median use the cluster-robust variance (R survfit cluster =)
    const km = sv.km({ time, event: ev, group: g, ...(cluster ? { cluster } : {}) }, { level, at: options.at != null ? [options.at] : null });
    const curveOf = new Map(km.groups.map(c => [String(c.group), c]));
    const groups = order.map((nm, i) => {
      const c = curveOf.get(nm), at = c.at ? c.at[0] : null;
      return { name: nm, n: sizes[i], events: c.events, censored: sizes[i] - c.events,
        median: c.median, medianCi: [c.medianLower, c.medianUpper], medianFlatTo: c.medianFlatTo, medianReached: c.median !== null,
        at: at ? { time: at.time, survival: at.survival, ci: [at.lower, at.upper], atRisk: at.atRisk } : null,
        // options.curve === true: the whole curve, for a figure (every distinct time of the group, with the limits the median's interval is read from)
        ...(options.curve === true ? { curve: { time: c.time.slice(), survival: c.survival.slice(), lower: c.lower.slice(), upper: c.upper.slice(), atRisk: c.atRisk.slice(), events: c.nEvents.slice(), censored: c.nCensored.slice() } } : {}) };
    });
    const totalEvents = groups.reduce((s, q) => s + q.events, 0);
    const G = cluster ? new Set(cluster).size : null;
    const counts = { byGroup: sizes, total: n, events: groups.map(q => q.events), strata: strata ? new Set(strata).size : null, clusters: G };
    const base = { analysis: A, scale: 'log', groups, counts, level, curveVariance: cluster ? 'cluster_robust' : 'greenwood' };
    if (totalEvents === 0) return refuse(A, 'no_events', { resultClass: 'C7', groups, counts });
    if (cluster && G < MIN_CLUSTERS) {
      // the hazard ratio stays consistent under clustering: its point estimate is given, with no interval and no P
      const x = {}; order.slice(1).forEach((nm, i) => { x['g' + (i + 1)] = g.map(v => (v === nm ? 1 : 0)); });
      const Lf = sv.coxLadder({ time, event: ev, x, ...(strata ? { strata } : {}) }, { ties: 'efron', level }); // as coxinteraction: Firth when it applies
      const f = Lf.fit && Lf.fit.ok && (Lf.rung === 'planned' || Lf.rung === 'firth') ? Lf.fit : null, rung = Lf.rung ? snake(Lf.rung) : null;
      const each = order.slice(1).map((_, i) => ({ kind: 'ratio', measure: 'hazard_ratio', estimate: f ? f.hr[i] : null, ci: null, of: [i + 1, 0], reason: 'fewer_than_5_clusters', minimum: MIN_CLUSTERS, rung }));
      return { ok: true, ...base, test: null, effect: each.length === 1 ? each[0] : { kind: 'ratio', measure: 'hazard_ratio', each, reason: 'fewer_than_5_clusters' },
        resultClass: 'C7', checks: [{ id: 'clusters', value: G, threshold: MIN_CLUSTERS, outcome: 'too_few', switchesTest: false }],
        sensitivity: { id: null, reason: 'fewer_than_5_clusters' } };
    }
    // log-rank (stratified when strata are given)
    const lr = sv.logrank({ time, event: ev, group: g, ...(strata ? { strata } : {}) });
    const logrank = lr.ok ? { statistic: 'chi_squared', value: lr.statistic, df: lr.df, sided: 'two', alpha: ALPHA, method: strata ? 'stratified_log_rank' : 'log_rank',
      observed: order.map(nm => lr.groups.find(q => String(q.group) === nm).observed), expected: order.map(nm => lr.groups.find(q => String(q.group) === nm).expected), ...pDisplay(lr.p) }
      : { reason: snake(lr.reason) };
    // Cox: one indicator per non-reference group
    const x = {}; order.slice(1).forEach((nm, i) => { x['g' + (i + 1)] = g.map(v => (v === nm ? 1 : 0)); });
    // the Cox fallback ladder (engine coxLadder): planned Efron fit; after monotone likelihood or no convergence, Firth
    // (Breslow ties; refused with strata or clusters); then the score test at 0 (robust with clusters), a P only
    const L = sv.coxLadder({ time, event: ev, x, ...(strata ? { strata } : {}), ...(cluster ? { cluster } : {}) }, { ties: 'efron', level });
    const fit = L.fit && L.fit.ok ? L.fit : null, firth = L.rung === 'firth';
    const ladder = { rung: L.rung ? snake(L.rung) : null, steps: L.steps.map(s => ({ rung: snake(s.rung), reason: snake(s.reason) })),
      tiesChanged: firth ? L.tiesChanged : false, pMethodDiffers: firth ? !!L.pMethodDiffers : false };
    const m = k - 1, adj = m > 1 ? 1 - (1 - level) / m : level;
    let effects, cox = null, zph = null, scoreMain = null, fam = null;
    if (L.rung === 'score-test') {
      const t = L.test, st = { statistic: 'chi_squared', value: t.statistic, df: t.df, joint: t.joint, sided: 'two', alpha: ALPHA,
        method: cluster ? 'cox_robust_score_at_zero' : 'cox_score_at_zero', ...(cluster ? { basis: 'unscaled_chi_squared', clusters: t.G } : {}), ties: 'efron', direction: t.direction, ...pDisplay(t.p) };
      effects = order.slice(1).map((_, i) => ({ kind: 'ratio', measure: 'hazard_ratio', estimate: null, ci: null, of: [i + 1, 0], reason: 'no_finite_estimate', rung: ladder.rung }));
      cox = { ok: false, reason: ladder.steps[0].reason, ...ladder, scoreTest: st };
      // with clusters the main test is the cluster permutation of the robust score statistic (the chi-squared P of the
      // unscaled robust score test was too small with 6 to 20 vials and far too large with 3 groups: test/sim-survival-score.json)
      if (cluster) {
        const pm = scorePermutation(r, t.statistic);
        scoreMain = { statistic: 'robust_score', value: t.statistic, df: t.df, joint: t.joint, sided: 'two', alpha: ALPHA,
          method: 'cox_robust_score_permutation', clusters: t.G, ties: 'efron', direction: t.direction, ...pDisplay(pm.p), permutation: pm.permutation,
          approximate: { reference: 'chi_squared', p: t.p, information: true } };
      }
    } else if (!fit) {
      const reason = snake(L.reason);
      effects = order.slice(1).map((_, i) => ({ kind: 'ratio', measure: 'hazard_ratio', of: [i + 1, 0], reason }));
      cox = { ok: false, reason, diverging: L.fit ? L.fit.diverging ?? null : null, ...ladder };
    } else if (firth) {
      // Firth's penalised Cox (Breslow): estimate, penalised profile interval at the (Bonferroni) level, penalised LR P
      const prof = adj === fit.level ? fit.profile : sv.profile(fit, { level: adj });
      const ps = L.p ?? fit.p, src = L.pSource ?? fit.p.map(() => 'firth_profile');
      cox = { ok: true, ties: 'breslow', ...ladder, coefficients: fit.coefficients, se: fit.se, p: ps, pSource: src.map(snake), lr: fit.tests.lr,
        inference: fit.inference, nEvents: fit.nEvents, penalty: fit.penalty, profile: prof.map(q => ({ ci: [q.hrLower, q.hrUpper], open: [q.lowerOpen, q.upperOpen], failed: [q.lowerFailed, q.upperFailed], lr: q.lr })), cluster: null };
      effects = order.slice(1).map((_, i) => {
        const q = prof[i], common = { kind: 'ratio', measure: 'hazard_ratio', estimate: fit.hr[i], level: adj, of: [i + 1, 0], adjusted: m > 1 ? 'bonferroni' : false,
          method: 'cox_firth_breslow_profile', rung: ladder.rung, tiesChanged: ladder.tiesChanged, pMethodDiffers: ladder.pMethodDiffers, p: ps[i], pShown: pDisplay(ps[i]).shown, pSource: snake(src[i]) };
        if (!Number.isFinite(ps[i])) common.pReason = 'p_not_computed'; // several columns: a failed profile P is not replaced
        if (q.lowerFailed || q.upperFailed) return { ...common, ci: null, failed: [q.lowerFailed, q.upperFailed], reason: 'profile_limit_not_computed' };
        return { ...common, ci: [q.hrLower, q.hrUpper], open: [q.lowerOpen, q.upperOpen], failed: [false, false] };
      });
      zph = { reason: 'not_checked_with_firth' };
    } else {
      const prof = sv.profile(fit, { level: adj });
      cox = { ok: true, ties: 'efron', ...ladder, coefficients: fit.coefficients, se: fit.se, z: fit.z, p: fit.p, lr: fit.tests.lr, score: fit.tests.score, wald: fit.tests.wald,
        inference: fit.inference, nEvents: fit.nEvents, profile: prof.map(q => ({ ci: [q.hrLower, q.hrUpper], open: [q.lowerOpen, q.upperOpen], failed: [q.lowerFailed, q.upperFailed], lr: q.lr })),
        cluster: clusterBlock(fit.cluster) };
      if (fit.cluster) cox.inference = fit.cluster.small.ok ? 'cluster-small' : 'cluster-refused';
      // 3+ groups with clusters: simultaneous intervals and adjusted P from the engine's clusterMaxT (max-t at 8+ df, else
      // Bonferroni on each contrast's own df), each group against the reference (the control); all pairs beside them
      // with strata max-t is withheld (Bonferroni whatever the df; QUESTIONS.md 19 November, "stratified clustered max-t withheld")
      if (fit.cluster && m > 1) fam = { control: familyOf(fit, 'control', level, !!strata), pairs: familyOf(fit, 'pairs', level, !!strata) };
      effects = order.slice(1).map((_, i) => {
        const q = prof[i], common = { kind: 'ratio', measure: 'hazard_ratio', estimate: fit.hr[i], level: adj, of: [i + 1, 0], adjusted: m > 1 ? 'bonferroni' : false };
        if (fam) return simultaneousEffect(fit, i, fam.control, common, level, adj);
        if (fit.cluster) return { ...common, ...smallInfer(fit, i, adj) }; // the rule: cluster.small (one comparison)
        if (q.lowerFailed || q.upperFailed) return { ...common, ci: null, failed: [q.lowerFailed, q.upperFailed], method: 'cox_efron_profile', reason: 'profile_limit_not_computed' };
        return { ...common, ci: [q.hrLower, q.hrUpper], open: [q.lowerOpen, q.upperOpen], failed: [false, false], method: 'cox_efron_profile' };
      });
      try { const z = sv.zph(fit, { transform: 'rank' }); zph = z.global; } catch (e) { zph = { reason: 'not_computed' }; }
    }
    // main test: the log-rank; with clusters the cluster.small Cox P (one comparison: its t; 3+ groups: the smallest P times
    // k-1); withheld when any comparison has no P (a Bonferroni minimum over some comparisons only is not the planned test)
    let test = logrank, logrankInformation = null, testReason = null;
    if (cluster && !fit) { test = scoreMain; logrankInformation = { ...logrank, information: true, assumes: 'independent_individuals' }; }
    if (cluster && fit) {
      const ps = effects.map(e => e.p), wn = effects[0].warnings, mx = fam && fam.control.ok && fam.control.method === 'max-t';
      if (ps.every(Number.isFinite)) {
        // 3+ groups: the smallest adjusted P (max-t: the single-step max-|t| test; Bonferroni: the smallest P times k-1)
        const pMain = m > 1 ? Math.min(...effects.map(e => (e.pAdjusted != null ? e.pAdjusted : Math.min(1, m * e.p)))) : ps[0];
        test = { statistic: 't', value: m === 1 ? fit.coefficients[0] / effects[0].se : null, df: m === 1 ? effects[0].df : effects.map(e => e.df), sided: 'two', alpha: ALPHA,
          method: m === 1 ? 'cox_cluster_cr2_t' : mx ? 'cox_cluster_cr2_maxt_min' : 'cox_cluster_cr2_t_bonferroni_min',
          ...(mx ? { jointDf: fam.control.df, pError: Math.max(...effects.map(e => e.pAdjustedError)) } : {}), ...(fam && fam.control.withheld ? { adjustedReason: fam.control.withheld } : {}),
          ...(wn ? { warnings: wn } : {}), ...pDisplay(pMain) };
      } else { test = null; testReason = effects.find(e => !Number.isFinite(e.p)).reason; }
      logrankInformation = { ...logrank, information: true, assumes: 'independent_individuals' };
    }
    effects.forEach(e => { e.resultClass = e.ci ? resultClass(e.ci, 'ratio', options.sesoi) : 'C7'; });
    const effect = m === 1 ? effects[0] : { kind: 'ratio', measure: 'hazard_ratio', each: effects, reference: 0, adjusted: 'bonferroni', level: adj };
    if (fam) Object.assign(effect, familyBlock(fam.control, level, adj), { pairs: pairsBlock(fam.pairs, level, options.sesoi) });
    const cautions = fam && fam.control.withheld ? [{ id: fam.control.withheld, on: 'effect' }] : null;
    const resultCls = !test ? 'C7' : m === 1 ? effects[0].resultClass : (test.p < ALPHA ? 'C0_difference' : 'C0_inconclusive');
    // sensitivity fixed in advance: RMST difference (stratified: per-stratum, weighted by stratum size)
    const blocks = [];
    if (strata) {
      for (const s of new Set(strata)) {
        const rows = strata.map((v, i) => (v === s ? i : -1)).filter(i => i >= 0);
        const c = sv.km({ time: rows.map(i => time[i]), event: rows.map(i => ev[i]), group: rows.map(i => g[i]) }, { level });
        blocks.push({ weight: rows.length, curves: new Map(c.groups.map(q => [String(q.group), q])) });
      }
    } else blocks.push({ weight: n, curves: curveOf });
    const mainSide = effects.map(e => (!e.ci ? 'not_computable' : e.ci[0] > 1 ? 'higher_hazard' : e.ci[1] < 1 ? 'lower_hazard' : 'inconclusive'));
    const sensitivity = rmstSensitivity(blocks, order, options.horizon ?? null, adj, mainSide); // same (adjusted) level as the effect
    const checks = [
      zph && Number.isFinite(zph.statistic)
        ? { id: 'proportional_hazards', method: 'score_test_rank_time', on: 'cox', statistic: 'chi_squared', value: zph.statistic, df: zph.df, p: zph.p, threshold: ALPHA, outcome: zph.p < ALPHA ? 'departure' : 'no_departure', switchesTest: false }
        : { id: 'proportional_hazards', outcome: 'not_computed', switchesTest: false },
    ];
    if (cluster) checks.push({ id: 'clusters', value: G, threshold: MIN_CLUSTERS, outcome: 'ok', switchesTest: false });
    return { ok: true, ...base, effect, test, ...(testReason ? { testReason } : {}), logrank: logrankInformation, cox, resultClass: resultCls, checks, ...(cautions ? { cautions } : {}), sensitivity };
  }

  // ---------------------------------------------------------------- few-cluster rule (engine cluster.small)
  // One coefficient a of a clustered Cox fit at level lv: CR2-type score SE, t on its Bell-McCaffrey df; no interval or P
  // where the engine withholds them (df or design df under 3, a cluster with leverage 1). Estimates are not touched.
  const CR2 = 'cox_efron_cluster_cr2_t';
  function smallInfer(fit, a, lv) {
    const s = fit.cluster.small;
    if (!s.ok) return { ci: null, p: null, method: CR2, reason: snake(s.reason) };
    const base = { se: s.se[a], df: s.df[a], designDf: s.designDf[a], method: CR2, ...(s.warnings.length ? { warnings: s.warnings.map(snake) } : {}) };
    if (s.p[a] == null) return { ...base, ci: null, p: null, reason: snake(s.reason[a]) };
    const b = fit.coefficients[a], qt = dist.tInv(1 - (1 - lv) / 2, s.df[a]);
    return { ...base, ci: [Math.exp(b - qt * s.se[a]), Math.exp(b + qt * s.se[a])], p: s.p[a], pShown: pDisplay(s.p[a]).shown };
  }
  // 3+ groups with clusters (QUESTIONS.md 19 November, "clustered Cox results: max-t"): the engine's clusterMaxT on the
  // cluster.small CR2 covariance. A refusal (a contrast under 3 df) or an integral that does not settle is returned as is;
  // the caller then keeps Bonferroni on each comparison's own df.
  // With strata the family is Bonferroni whatever the df (withheldMaxT).
  function familyOf(fit, family, level, stratified) {
    if (!fit.cluster.small.ok) return { ok: false, reason: fit.cluster.small.reason };
    if (stratified) return withheldMaxT(sv, dist, fit, { family, level });
    if (!maxt) return { ok: false, reason: 'maxt_not_loaded' };
    return sv.clusterMaxT(fit, { family, control: 0, level, maxt });
  }
  const ADJ = { 'max-t': 'max_t', bonferroni: 'bonferroni' };
  const unadjusted = (b, se, df, lv) => { const qt = dist.tInv(1 - (1 - lv) / 2, df); return [Math.exp(b - qt * se), Math.exp(b + qt * se)]; };
  const mergeWarnings = (...lists) => { const w = [...new Set(lists.flat().filter(Boolean))]; return w.length ? { warnings: w } : {}; };
  // one comparison against the reference: the simultaneous interval and adjusted P when the family is computed, else the
  // Bonferroni interval on its own df (as before); the unadjusted interval at the stated level beside it
  function simultaneousEffect(fit, a, F, common, level, adj) {
    const one = smallInfer(fit, a, level), ciUnadjusted = one.ci;
    if (!F.ok) {
      const b = smallInfer(fit, a, adj);
      return { ...common, ...b, ciUnadjusted, simultaneousReason: snake(F.reason) };
    }
    const r = F.rows[a], mx = F.method === 'max-t';
    return { ...common, ...one, level: mx ? level : adj, adjusted: ADJ[F.method], ...(F.withheld ? { adjustedReason: F.withheld } : {}), ci: [r.lower, r.upper], ciUnadjusted, pAdjusted: r.pAdjusted, pAdjustedShown: pDisplay(r.pAdjusted).shown,
      pAdjustedError: r.pAdjustedError, critical: r.critical, criticalError: r.criticalError, jointDf: r.jointDf, ...mergeWarnings(one.warnings, F.warnings.map(snake)) };
  }
  // the family's own description on the effect: method, level, joint df, warnings; or why the family was not computed
  function familyBlock(F, level, adj) {
    if (!F.ok) return { adjusted: 'bonferroni', level: adj, simultaneousReason: snake(F.reason) };
    return { family: 'each_against_reference', adjusted: ADJ[F.method], ...(F.withheld ? { adjustedReason: F.withheld } : {}), level: F.method === 'max-t' ? level : adj, familyLevel: level, jointDf: F.df,
      seed: F.seed, ...mergeWarnings(F.warnings.map(snake)) };
  }
  // all pairs (Tukey-type family), information beside the comparisons against the reference
  function pairsBlock(F, level, sesoi) {
    if (!F.ok) return { family: 'all_pairs', information: true, each: null, reason: snake(F.reason) };
    const mx = F.method === 'max-t';
    const each = F.rows.map(r => {
      const e = { kind: 'ratio', measure: 'hazard_ratio', of: r.levels, estimate: r.hr, se: r.se, df: r.df, designDf: r.designDf, ci: [r.lower, r.upper],
        ciUnadjusted: unadjusted(r.estimate, r.se, r.df, level), p: r.p, pShown: pDisplay(r.p).shown, pAdjusted: r.pAdjusted, pAdjustedShown: pDisplay(r.pAdjusted).shown,
        pAdjustedError: r.pAdjustedError, critical: r.critical, criticalError: r.criticalError, jointDf: r.jointDf };
      e.resultClass = resultClass(e.ci, 'ratio', sesoi);
      return e;
    });
    return { family: 'all_pairs', information: true, adjusted: ADJ[F.method], ...(F.withheld ? { adjustedReason: F.withheld } : {}), level: mx ? level : 1 - (1 - level) / F.rows.length, familyLevel: level, jointDf: F.df,
      seed: F.seed, method: 'cox_efron_cluster_cr2_t', ...mergeWarnings(F.warnings.map(snake)), each };
  }
  // the engine's cluster block, reasons and warnings as result keys (snake case); scaled is information
  function clusterBlock(c) {
    if (!c) return null;
    const sm = c.small, small = !sm.ok ? { ok: false, reason: snake(sm.reason) }
      : { ok: true, method: 'cr2_score', se: sm.se, df: sm.df, designDf: sm.designDf, designEta: sm.designEta, p: sm.p, lower: sm.lower, upper: sm.upper,
        reason: sm.reason.map(v => (v ? snake(v) : null)), warnings: sm.warnings.map(snake),
        joint: sm.wald.ok ? { basis: 'htz', statistic: sm.wald.statistic, eta: sm.wald.eta, F: sm.wald.F, df1: sm.wald.df1, df2: sm.wald.df2, p: sm.wald.p } : { reason: snake(sm.wald.reason) } };
    return { G: c.G, se: c.se, small, scaled: { ...c.scaled, information: true } };
  }

  // ---------------------------------------------------------------- treatment x background interaction (fly row 11)
  // data = { time, event, treatment: [labels, 2 levels], within: [labels, 2 levels, e.g. genotype], strata?, cluster? };
  // options = { treatmentLevels: [ref, other], withinLevels: [ref, other], sesoi, level }.
  // Model 1: within + treatment + within x treatment (Efron); effect = exp(interaction) = HR of treatment in the second
  // background over HR of treatment in the first, profile interval and likelihood-ratio test. Model 2 (the same model,
  // reparametrised): within + treatment in background 1 + treatment in background 2, giving each simple effect with its
  // own profile interval; Holm across the two P values (the intervals are unadjusted: Holm has no matching intervals).
  // With a cluster column the rule (engine cluster.small: CR2-type SE, t on its Bell-McCaffrey df; no interval or P below 3
  // effective df, `reason: 'too_few_effective_clusters'`, `test: null`, C7) replaces profile and LR; below 5 clusters
  // the point estimates only, no test or interval (C7). Sensitivity: none fixed in advance yet (`id: null`).
  function coxinteraction(data, options = {}) {
    const A = 'coxinteraction';
    if (!data || typeof data !== 'object' || !Array.isArray(data.treatment) || !Array.isArray(data.within)) return refuse(A, 'values_not_numbers');
    const levelsOf = (col, given) => { if (given != null && !Array.isArray(given)) return null; const seen = [...new Set(col.map(String))]; const o = given ? given.map(String) : seen; return o.length === 2 && seen.length === 2 && seen.every(v => o.includes(v)) ? o : null; };
    const r = read(A, { ...data, group: data.treatment }, { level: options.level, at: null, horizon: null }, false); if (r.err) return r.err;
    if (data.within.length !== r.n) return refuse(A, 'columns_differ_in_length');
    if (data.within.some(v => v == null || v === '')) return refuse(A, 'missing_label');
    const tl = levelsOf(data.treatment, options.treatmentLevels), wl = levelsOf(data.within, options.withinLevels);
    if (!tl || !wl) return refuse(A, 'wrong_number_of_levels');
    const { n, time, ev, strata, cluster, level } = r;
    const t = data.treatment.map(v => (String(v) === tl[1] ? 1 : 0)), w = data.within.map(v => (String(v) === wl[1] ? 1 : 0));
    const cells = [];
    for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) {
      const rows = t.map((_, i) => i).filter(i => w[i] === a && t[i] === b);
      cells.push({ within: wl[a], treatment: tl[b], n: rows.length, events: rows.reduce((s2, i) => s2 + ev[i], 0) });
    }
    const G = cluster ? new Set(cluster).size : null;
    const counts = { cells: cells.map(c => c.n), total: n, events: cells.map(c => c.events), strata: strata ? new Set(strata).size : null, clusters: G };
    if (cells.some(c => c.n === 0)) return refuse(A, 'empty_cell', { resultClass: 'C7', groups: cells, counts });
    const common = { time, event: ev, ...(strata ? { strata } : {}) }, few = cluster && G < MIN_CLUSTERS;
    const cl = cluster && !few ? { cluster } : {};
    // the Cox fallback ladder on both parametrisations (the same likelihood, so the same rung): Firth (Breslow) when the
    // planned fit has no finite maximum and there are no strata or clusters; the score-test rung tests all three
    // columns jointly, not the interaction, so it gives no result here (reported in `cox`)
    const L1 = sv.coxLadder({ ...common, ...cl, x: { within: w, treatment: t, interaction: w.map((v, i) => v * t[i]) } }, { ties: 'efron', level });
    const L2 = sv.coxLadder({ ...common, ...cl, x: { within: w, treatmentIn1: t.map((v, i) => v * (1 - w[i])), treatmentIn2: t.map((v, i) => v * w[i]) } }, { ties: 'efron', level });
    const firth = L1.rung === 'firth' && L2.rung === 'firth', f1 = L1.fit, f2 = L2.fit;
    const ladder = { rung: L1.rung ? snake(L1.rung) : null, steps: L1.steps.map(q => ({ rung: snake(q.rung), reason: snake(q.reason) })),
      tiesChanged: firth ? L1.tiesChanged : false, pMethodDiffers: false };
    const base = { analysis: A, scale: 'log', groups: cells, counts, level };
    const fitted = (L, f) => L.ok && f && f.ok && (L.rung === 'planned' || L.rung === 'firth');
    if (!fitted(L1, f1) || !fitted(L2, f2) || L1.rung !== L2.rung) {
      const reason = L1.rung === 'score-test' ? 'no_finite_estimate' : snake(L1.reason ?? L2.reason ?? 'model_not_fitted');
      return { ok: true, ...base, test: null, effect: { kind: 'ratio', measure: 'ratio_of_hazard_ratios', estimate: null, ci: null, of: [[wl[1], wl[0]], [tl[1], tl[0]]], reason, rung: ladder.rung },
        follow: null, cox: { ok: false, reason: ladder.steps.length ? ladder.steps[0].reason : reason, ...ladder }, resultClass: 'C7', checks: [], sensitivity: { id: null, reason: 'model_not_fitted' } };
    }
    const method = firth ? 'cox_firth_breslow_profile' : 'cox_efron_profile';
    const est = (fit, a) => ({ estimate: fit.hr[a], coefficient: fit.coefficients[a], modelSe: fit.se[a] });
    // one coefficient's interval and P under the rule in force
    const infer = (fit, a, name) => {
      if (few) return { ci: null, p: null, method: null, reason: 'fewer_than_5_clusters' };
      if (cluster) return smallInfer(fit, a, level);
      const q = firth ? fit.profile[a] : sv.profile(fit, { which: [name], level })[0]; // Firth: its own penalised profile, at this level
      if (q.lowerFailed || q.upperFailed) return { ci: null, open: [q.lowerOpen, q.upperOpen], failed: [q.lowerFailed, q.upperFailed], p: q.lr ? q.lr.p : null, method, reason: 'profile_limit_not_computed', lr: q.lr };
      return { ci: [q.hrLower, q.hrUpper], open: [q.lowerOpen, q.upperOpen], p: q.lr ? q.lr.p : null, lr: q.lr, method };
    };
    const ix = infer(f1, 2, 'interaction');
    const effect = { kind: 'ratio', measure: 'ratio_of_hazard_ratios', ...est(f1, 2), ...ix, level, of: [[wl[1], wl[0]], [tl[1], tl[0]]], rung: ladder.rung, tiesChanged: ladder.tiesChanged, pMethodDiffers: false };
    const test = few || !Number.isFinite(ix.p) ? null : cluster
      ? { statistic: 't', value: f1.coefficients[2] / ix.se, df: ix.df, sided: 'two', alpha: ALPHA, method: 'cox_cluster_cr2_t', ...(ix.warnings ? { warnings: ix.warnings } : {}), ...pDisplay(ix.p) }
      : { statistic: 'chi_squared', value: ix.lr.statistic, df: 1, sided: 'two', alpha: ALPHA, method: firth ? 'penalised_likelihood_ratio' : 'likelihood_ratio', ...pDisplay(ix.p) };
    const simple = [1, 2].map((a, j) => ({ within: wl[j], kind: 'ratio', measure: 'hazard_ratio', of: [tl[1], tl[0]], ...est(f2, a), ...infer(f2, a, a === 1 ? 'treatmentIn1' : 'treatmentIn2'), level, adjusted: false }));
    if (!few && simple.every(q => Number.isFinite(q.p))) {
      const lo = Math.min(simple[0].p, simple[1].p), hi = Math.max(simple[0].p, simple[1].p), adj = [Math.min(1, 2 * lo), Math.max(Math.min(1, 2 * lo), hi)];
      simple.forEach(q => { q.pHolm = q.p === lo ? adj[0] : adj[1]; q.pHolmShown = pDisplay(q.pHolm).shown; q.pShown = pDisplay(q.p).shown;
        q.resultClass = q.ci ? resultClass(q.ci, 'ratio', options.sesoi, q.pHolm < ALPHA) : 'C7'; });
    } else simple.forEach(q => {
      // one simple effect withheld (cluster.small under 3 df): the other is adjusted as if its partner were smaller
      // (2p, Holm's first step and an upper bound on its Holm P), so no unadjusted P stands alone
      if (!few && Number.isFinite(q.p)) { q.pHolm = Math.min(1, 2 * q.p); q.pHolmShown = pDisplay(q.pHolm).shown; q.pShown = pDisplay(q.p).shown; q.holmPartner = 'withheld';
        q.resultClass = q.ci ? resultClass(q.ci, 'ratio', options.sesoi, q.pHolm < ALPHA) : 'C7'; }
      else q.resultClass = 'C7';
    });
    let zph = null; if (!firth) try { zph = sv.zph(f1, { transform: 'rank' }).global; } catch (e) { zph = null; }
    const checks = [zph && Number.isFinite(zph.statistic)
      ? { id: 'proportional_hazards', method: 'score_test_rank_time', on: 'cox', statistic: 'chi_squared', value: zph.statistic, df: zph.df, p: zph.p, threshold: ALPHA, outcome: zph.p < ALPHA ? 'departure' : 'no_departure', switchesTest: false }
      : { id: 'proportional_hazards', outcome: 'not_computed', switchesTest: false }];
    if (cluster) checks.push({ id: 'clusters', value: G, threshold: MIN_CLUSTERS, outcome: few ? 'too_few' : 'ok', switchesTest: false });
    return { ok: true, ...base, effect, test, follow: { method: 'simple_effects', adjustment: 'holm', size: 2, effects: simple },
      cox: { ok: true, ties: firth ? 'breslow' : 'efron', ...ladder, coefficients: f1.coefficients, names: f1.names, se: f1.se, lr: f1.tests.lr, inference: f1.cluster ? (f1.cluster.small.ok ? 'cluster-small' : 'cluster-refused') : f1.inference, cluster: clusterBlock(f1.cluster) },
      resultClass: few ? 'C7' : effect.ci ? resultClass(effect.ci, 'ratio', options.sesoi) : 'C7', checks,
      sensitivity: { id: null, reason: 'none_fixed_in_advance' } };
  }

  const kaplanmeier = (data, options = {}) => analyse('kaplanmeier', data, options, false);
  const stratlogrank = (data, options = {}) => analyse('stratlogrank', data, options, true);
  // scorePermutation is exposed for the size simulation (test/sim_survival_score.mjs) and its tests only
  return { kaplanmeier, stratlogrank, coxinteraction, rmst, scorePermutation, ANALYSES: ['kaplanmeier', 'stratlogrank', 'coxinteraction'] };
}

// In Node the linear algebra bytes are read from `../linalg/pkg`; in a browser pass them: load({ linalgBytes }).
let pending = null;
export function load(options = {}) {
  if (!pending) pending = (async () => {
    const dist = await loadDist(options.distBytes);
    let bytes = options.linalgBytes;
    if (!bytes) { const { readFileSync } = await import('node:fs'); bytes = readFileSync(new URL('../linalg/pkg/tally_linalg.wasm', import.meta.url)); }
    const la = await loadLinalg(bytes);
    return createSurvival({ sv: createEngine({ la, dist }), dist, maxt: await loadMaxT(options.distBytes) });
  })().catch(e => { pending = null; throw e; });
  return pending;
}
