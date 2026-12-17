// Tally engine, results: survival analyses, part 2 (competing risks, shared frailty, interval-censored daily checks).
// MIT, Copyright (c) 2026 Daniel Brady. Clean-room, from the formulas cited beside each part.
// Same contract as results.mjs (README.md, "Every result object"): plain objects of numbers, arrays and keys; no visible words.
// Numbers come from the survival engines (tally/engine/survival: cif.mjs, frailty.mjs, interval.mjs, survival.mjs);
// this file only chooses, combines and labels them. Conventions as results/survival.mjs (reference = first of `order`;
// 3+ groups: one ratio per group against the reference at the Bonferroni level 1 - alpha/(k-1), classes from those).
//
//   const V = await load();
//   V.competing(data, { cause, censored, order, horizon, sesoi, level })   // TA-G6-7, row 12.12
//   V.vialfrailty(data, { order, sesoi, level })                           // row 12.14
//   V.dailychecks(data, { order, at, sesoi, level })                       // row 12.13
//
// competing: data = { time, status, group, strata (optional) } (one row per individual). status = the censoring code (`censored`, default 0)
//   or a cause code (number or string; compared as text). `cause` (the cause of interest) is required: the estimand depends
//   on it and a default would not be fixed in advance. A `cluster` column is refused (`clusters_not_supported`): the
//   Fine-Gray engine has no cluster-robust variance and Gray's test assumes independent individuals.
//   - Per group: cumulative incidence of the cause at the horizon (Aalen-Johansen; cuminc's variance; log(-log F) limits,
//     QUESTIONS.md 19 November). Horizon fixed in advance; default the smallest of the groups' last follow-up times (as
//     kaplanmeier's RMST). A horizon past a group's last follow-up gives no values (`horizon_beyond_follow_up`).
//   - Main P: Gray's test for the cause (rho = 0), K - 1 df; with `strata`, the stratified test (`gray_stratified`; strata
//     change nothing else: the curves are by group, Fine-Gray and the cause-specific Cox are unstratified). A singular
//     block is refused (`test` null, `testReason` `variance_singular`); `gray` keeps the scores and their covariance.
//   - Effect: Fine-Gray subdistribution hazard ratio per group against the reference, sandwich SE, Wald interval.
//   - Sensitivity fixed in advance: cause-specific Cox hazard ratio (other causes censored; Efron; profile interval as the
//     survival decision), information; `sameClass` compares direction only (a different estimand).
// vialfrailty: data = { time, event, group, cluster (required: e.g. vial), strata (optional) }.
//   - Effect: Cox with a shared gamma frailty by cluster (Efron), hazard ratio with the Wald interval conditional on the
//     frailty variance (as R coxph). Main P: its Wald P (3+ groups: the smallest Bonferroni P).
//   - `frailty`: the variance theta and the likelihood-ratio test of theta = 0 on the half chi-squared(0) + chi-squared(1)
//     mixture (Self and Liang 1987); no theta above the Cox fit: `boundary: true`, theta 0, statistic 0, P 1.
//   - Few holders (results-27, QUESTIONS.md 19 November): when a group has under 30 clusters the frailty Wald test and
//     interval are not the main result (null rejection 0.07 to 0.17 at 3 to 10 a group with a holder variance; R coxph
//     the same). Main effect and test: the holder-level score t test (`holder_score_t`, see holderScore; a marginal ratio,
//     holders weighted equally; `open` marks a limit the data cannot set), reason `frailty_wald_few_holders` on the test
//     and in `cautions`; 3+ groups: each against the reference on its own rows, Bonferroni. The Wald numbers stay in
//     `frailtyWald` (information). Holder test refused (`holderScoreReason`): no P, `testReason`
//     `few_holders_no_validated_test`, C7, the few-cluster estimate and limits marked `validated: false`.
//   - Fewer than 5 clusters in all (the decided rule): point estimate only, no test or interval (C7); `minPerGroup` in the
//     clusters check shows a group with few vials (information, no switch). Above 200 the frailty
//     engine refuses (`too_many_clusters`).
//   - Sensitivity fixed in advance (`id: 'cox_cluster_cr2'`): Cox under the few-cluster rule, the engine's `cluster.small`
//     (CR2-type score SE, t on its Bell-McCaffrey df; QUESTIONS.md 19 November; it replaced SE x sqrt(G/(G-1)) on G - 1 df,
//     anti-conservative with few vials); a comparison under 3 effective df has no interval or P (its reason, C7) and then
//     `sameClass` is null; warning 'few_effective_clusters' below 8 df. A population-averaged ratio: direction only.
//     With strata: estimate only, no limits or P, caution `stratified_cr2_withheld` (the rule is liberal with strata).
// dailychecks: data = { lastAlive, foundDead, group } (foundDead null: alive at the end, right-censored) or
//   { left, right, group } (rows (left, right]; right Infinity or null is right-censored; left = right is an exact time,
//   counted as an event, as the interval engine).
//   - Per group: Turnbull's estimate (innermost intervals and masses); `at` reads S(t), a range inside a support interval.
//   - Main P: the generalised log-rank score test (Finkelstein 1986; logrank2 scores), K - 1 df.
//   - Effect: grouped-continuous proportional hazards hazard ratio, SE from the observed information, Wald interval.
//   - Sensitivity fixed in advance: the Wilcoxon-type score test (proportional-odds scores, Peto and Peto 1972; Fay and
//     Shaw 2010 `wmw`), which needs no proportional hazards; `sameClass` compares significance at alpha and, for two
//     groups, the direction. With short tied intervals the two usually agree closely.
// Choices (one independent subagent, QUESTIONS.md 19 November "survival result objects, part 2"): the dailychecks
// sensitivity, refusing a cluster column in competing, and the required cause.

import { loadDist } from '../lm/boost-dist.mjs';
import { loadLinalg } from '../linalg/linalg.mjs';
import { createSurvival as createEngine } from '../survival/survival.mjs';
import { createCompetingRisks } from '../survival/cif.mjs';
import { createFrailty } from '../survival/frailty.mjs';
import { createInterval } from '../survival/interval.mjs';
import { loadMaxT } from '../survival/maxt.mjs';
import { pDisplay, resultClass, maxOf } from './results.mjs';
import { withheldMaxT } from './survival.mjs';

const ALPHA = 0.05, LEVEL = 0.95, MIN_CLUSTERS = 5;
// vialfrailty: below this many holders in any group the frailty Wald test is not the main test (see the function)
const FRAILTY_WALD_MIN_HOLDERS = 30;
// the holder-level score t test: largest ratio of the groups' mean holder sizes it is given
const HOLDER_SIZE_RATIO = 1.25, MIN_DEATH_TIMES = 8;
const refuse = (analysis, reason, extra = {}) => ({ ok: false, analysis, reason, ...extra });
const snake = (code) => String(code).replace(/-/g, '_');
const side = (ci) => (!ci ? 'not_computable' : ci[0] > 1 ? 'higher_hazard' : ci[1] < 1 ? 'lower_hazard' : 'inconclusive');
const label = (v) => v == null || v === '' || (typeof v === 'number' && Number.isNaN(v));

export function createSurvival2({ sv, cr, fr, ic, dist, maxt = null }) {
  // ---------------------------------------------------------------- shared input checks
  function groupsAndLevel(A, group, n, options) {
    if (!Array.isArray(group) || group.length !== n) return { err: refuse(A, 'columns_differ_in_length') };
    if (group.some(label)) return { err: refuse(A, 'missing_label') };
    const g = group.map(String), seen = [...new Set(g)];
    let order = seen;
    if (options.order != null) {
      if (!Array.isArray(options.order)) return { err: refuse(A, 'order_not_the_groups') };
      order = options.order.map(String);
      if (new Set(order).size !== order.length || order.length !== seen.length || seen.some(v => !order.includes(v))) return { err: refuse(A, 'order_not_the_groups') };
    }
    if (order.length < 2) return { err: refuse(A, 'wrong_number_of_groups') };
    const level = options.level ?? LEVEL;
    if (!(level > 0 && level < 1)) return { err: refuse(A, 'bad_level') };
    const m = order.length - 1, adj = m > 1 ? 1 - (1 - level) / m : level;
    return { g, order, level, m, adj };
  }
  const indicators = (g, order) => { const x = {}; order.slice(1).forEach((nm, i) => { x['g' + (i + 1)] = g.map(v => (v === nm ? 1 : 0)); }); return x; };
  const phCheck = (fit, on) => {
    let z = null; try { z = sv.zph(fit, { transform: 'rank' }).global; } catch (e) { z = null; }
    return z && Number.isFinite(z.statistic)
      ? { id: 'proportional_hazards', method: 'score_test_rank_time', on, statistic: 'chi_squared', value: z.statistic, df: z.df, p: z.p, threshold: ALPHA, outcome: z.p < ALPHA ? 'departure' : 'no_departure', switchesTest: false }
      : { id: 'proportional_hazards', on, outcome: 'not_computed', switchesTest: false };
  };
  // the main P with 3+ groups: the smallest Bonferroni P (as results/survival.mjs with clusters)
  const mainP = (ps, m) => (m > 1 ? Math.min(1, m * Math.min(...ps)) : ps[0]);
  const overallClass = (test, effects, m) => (!test ? 'C7' : m === 1 ? effects[0].resultClass : (test.p < ALPHA ? 'C0_difference' : 'C0_inconclusive'));
  const pack = (effects, m, adj, measure) => (m === 1 ? effects[0] : { kind: 'ratio', measure, each: effects, reference: 0, adjusted: 'bonferroni', level: adj });
  // Cox profile-likelihood hazard ratios at the adjusted level (the survival decision for an interval without clusters)
  function profileEffects(fit, order, adj, m, sesoi, method) {
    const prof = sv.profile(fit, { level: adj });
    return order.slice(1).map((_, i) => {
      const q = prof[i], common = { kind: 'ratio', measure: 'hazard_ratio', estimate: fit.hr[i], level: adj, of: [i + 1, 0], adjusted: m > 1 ? 'bonferroni' : false, method };
      const e = q.lowerFailed || q.upperFailed
        ? { ...common, ci: null, failed: [q.lowerFailed, q.upperFailed], reason: 'profile_limit_not_computed' }
        : { ...common, ci: [q.hrLower, q.hrUpper], open: [q.lowerOpen, q.upperOpen], failed: [false, false], p: q.lr ? q.lr.p : null };
      e.resultClass = e.ci ? resultClass(e.ci, 'ratio', sesoi) : 'C7';
      return e;
    });
  }

  // ---------------------------------------------------------------- competing risks
  function competing(data, options = {}) {
    const A = 'competing';
    if (!data || typeof data !== 'object' || !Array.isArray(data.time) || !Array.isArray(data.status)) return refuse(A, 'values_not_numbers');
    const { time, status } = data, n = time.length;
    if (data.cluster != null) return refuse(A, 'clusters_not_supported');
    if (status.length !== n) return refuse(A, 'columns_differ_in_length');
    if (!n || time.some(t => typeof t !== 'number' || !Number.isFinite(t) || t < 0)) return refuse(A, 'values_not_numbers');
    if (status.some(s => label(s) || (typeof s !== 'number' && typeof s !== 'string') || (typeof s === 'number' && !Number.isFinite(s)))) return refuse(A, 'missing_status');
    const G = groupsAndLevel(A, data.group, n, options); if (G.err) return G.err;
    const { g, order, level, m, adj } = G, k = order.length;
    let strata = null;
    if (data.strata != null) {
      if (!Array.isArray(data.strata) || data.strata.length !== n) return refuse(A, 'columns_differ_in_length');
      if (data.strata.some(label)) return refuse(A, 'missing_label');
      strata = data.strata.map(String);
    }
    if (options.cause == null || options.cause === '') return refuse(A, 'cause_not_given');
    const cens = String(options.censored ?? 0), cause = String(options.cause), st = status.map(String);
    if (cause === cens) return refuse(A, 'cause_is_the_censoring_code');
    if (options.horizon != null && !(Number.isFinite(options.horizon) && options.horizon > 0)) return refuse(A, 'bad_horizon');
    const rowsOf = order.map(nm => g.map((v, i) => (v === nm ? i : -1)).filter(i => i >= 0));
    const lastFollow = rowsOf.map(r => maxOf(r.map(i => time[i])));
    const last = Math.min(...lastFollow), tau = options.horizon ?? last, beyond = tau > last;
    const sizes = rowsOf.map(r => r.length);
    const groupsBase = order.map((nm, j) => {
      const r = rowsOf[j];
      return { name: nm, n: r.length, events: r.filter(i => st[i] === cause).length, competing: r.filter(i => st[i] !== cause && st[i] !== cens).length, censored: r.filter(i => st[i] === cens).length, lastFollowUp: lastFollow[j] };
    });
    const counts = { byGroup: sizes, total: n, events: groupsBase.map(q => q.events), competing: groupsBase.map(q => q.competing) };
    const causes = [...new Set(st.filter(s => s !== cens))].sort();
    if (!causes.includes(cause)) return refuse(A, 'no_events', { resultClass: 'C7', groups: groupsBase, counts });
    const cdata = { time, status: st, group: g };
    const ci = cr.cuminc(strata ? { ...cdata, strata } : cdata, { level, censored: cens, at: [tau] });
    const groups = groupsBase.map(q => {
      const c = ci.curves.find(c2 => String(c2.group) === q.name && c2.cause === cause), a = c.at[0];
      // the step curve of the cause (one point per event time of any cause), for the cumulative incidence figure
      const curve = { time: c.time, estimate: c.estimate, se: c.se, lower: c.lower, upper: c.upper, scale: 'log_minus_log' };
      return { ...q, atHorizon: beyond ? null : { time: tau, estimate: a.estimate, se: a.se, ci: [a.lower, a.upper], scale: 'log_minus_log' }, curve };
    });
    const horizon = { time: tau, from: options.horizon == null ? 'smallest_last_follow_up' : 'fixed', ...(beyond ? { reason: 'horizon_beyond_follow_up', lastFollowUp: last } : {}) };
    const base = { analysis: A, scale: 'log', cause: options.cause, censored: options.censored ?? 0, causes, groups, counts, horizon, level, stratified: !!strata };
    // main test: Gray's test for the cause (stratified when strata are given; the strata change only this test)
    const gt = ci.tests.find(t => t.cause === cause);
    const method = strata ? 'gray_stratified' : 'gray';
    const test = gt.reason ? null : { statistic: 'chi_squared', value: gt.statistic, df: gt.df, sided: 'two', alpha: ALPHA, method, ...pDisplay(gt.p) };
    // the scores (observed minus expected, one per group in `order`) and their covariance, also when the test is refused
    const at = gt.groups ? order.map(nm => gt.groups.indexOf(nm)) : null;
    const gray = gt.z ? { method, groups: order, scores: at.map(i => gt.z[i]), variance: at.map(i => at.map(j => gt.V[i][j])), df: gt.df } : null;
    // effect: Fine-Gray subdistribution hazard ratios
    const x = indicators(g, order);
    const fg = cr.crr({ ...cdata, x }, { cause, censored: cens, level: adj });
    const effects = order.slice(1).map((_, i) => {
      const common = { kind: 'ratio', measure: 'subdistribution_hazard_ratio', level: adj, of: [i + 1, 0], adjusted: m > 1 ? 'bonferroni' : false, method: 'fine_gray_sandwich_wald' };
      if (!fg.ok) return { ...common, estimate: null, ci: null, reason: snake(fg.reason), resultClass: 'C7' };
      const e = { ...common, estimate: fg.shr[i], ci: [fg.lower[i], fg.upper[i]], coefficient: fg.coef[i], se: fg.se[i], z: fg.z[i], p: fg.p[i], pShown: pDisplay(fg.p[i]).shown };
      e.resultClass = resultClass(e.ci, 'ratio', options.sesoi);
      return e;
    });
    const effect = pack(effects, m, adj, 'subdistribution_hazard_ratio');
    // sensitivity: cause-specific Cox (other causes censored)
    const ev = st.map(s => (s === cause ? 1 : 0));
    const cs = sv.cox({ time, event: ev, x }, { ties: 'efron', level });
    let sensitivity, checks = [];
    if (!cs.ok) sensitivity = { id: 'cause_specific_cox', result: null, reason: snake(cs.reason) };
    else {
      const ce = profileEffects(cs, order, adj, m, options.sesoi, 'cox_efron_profile');
      sensitivity = { id: 'cause_specific_cox', basis: 'cause_specific_hazard', information: true,
        result: { effects: ce, coefficients: cs.coefficients, se: cs.se, lr: cs.tests.lr },
        sameClass: effects.every((e, i) => side(e.ci) === side(ce[i].ci)), compares: 'direction_only' };
      checks.push(phCheck(cs, 'cause_specific_cox'));
    }
    return { ok: true, ...base, effect, test, gray, ...(gt.reason ? { testReason: snake(gt.reason) } : {}),
      fineGray: fg.ok ? { coefficients: fg.coef, se: fg.se, vcov: fg.vcov, logPseudoLik: fg.logPseudoLik, logPseudoLikNull: fg.logPseudoLikNull, ties: fg.ties } : { reason: snake(fg.reason) },
      resultClass: overallClass(test, effects, m), checks, sensitivity };
  }

  // ---------------------------------------------------------------- holder-level score t test (two groups)
  // One number per holder: the mean martingale residual of its rows under a hazard ratio exp(beta) (Efron baseline,
  // within strata; Breslow shrank the estimate and limits towards 1 with heavily tied times). Across holders: residual mean on group (0/1) and stratum (fixed), t for group on holders - strata - 1
  // df. beta = 0 is the test of no difference (the clustered log-rank score, judged against the spread between holders);
  // the limits are the ends of the set of betas the test does not reject, the estimate a beta with t = 0: a marginal
  // (population-averaged) ratio with every holder weighted equally, not the frailty model's conditional ratio.
  // t need not fall steadily as beta rises, so the limits come from a grid scan (beta -8 to 8, steps of 0.125), then
  // bisection at the outermost crossings; a limit not reached on the grid is open (no limit at this level: with so few
  // holders the data cannot rule out an arbitrarily small or large ratio; stored as 0 or Infinity, `open`).
  // A stratum with fewer than 2 holders in a group (paired holders): the baseline is taken over all rows and the stratum
  // stays in the holder-level model only (a within-pair baseline was liberal, 0.065; this is 0.03 to 0.04).
  // Refused when the mean holder size differs more than 1.25-fold between the groups (the pooled variance is then
  // liberal, up to 0.13 at 3-fold with unequal holder counts; a Welch variance did not repair it).
  // { ok: false, reason }: `holder_in_two_groups`, `holder_in_two_strata` (holder labels must be unique across strata),
  // `too_few_holders` (under 2 df or under 2 holders in a group), `holder_sizes_differ_between_groups`, `no_estimate`
  // (t not finite at beta 0, or no beta accepted on the grid). A group without events: P and limits, estimate null.
  // Warning `heavily_tied_times` (caution on the effect): under 8 distinct death times, or one time with over a third
  // of the deaths; P is unaffected. Under 2 distinct death times: `no_estimate`.
  // Method: the cluster-level residual analysis of cluster-randomised trials (Gail et al. 1996; Hayes and Moulton,
  // Cluster Randomised Trials); the residual sums are the clustered log-rank scores (Jung and Jeong 2003).
  function holderScore({ time, event, x, cluster, strata }, level) {
    const n = time.length, st = strata || new Array(n).fill(''), cl = new Map();
    for (let i = 0; i < n; i++) {
      const q = cl.get(cluster[i]);
      if (!q) cl.set(cluster[i], { x: x[i], s: st[i], k: cl.size, n: 1 });
      else if (q.x !== x[i]) return { ok: false, reason: 'holder_in_two_groups' };
      else if (q.s !== st[i]) return { ok: false, reason: 'holder_in_two_strata' };
      else q.n++;
    }
    const G = cl.size, hx = new Array(G), hs = new Array(G), size = new Array(G);
    for (const q of cl.values()) { hx[q.k] = q.x; hs[q.k] = q.s; size[q.k] = q.n; }
    const cnt = new Map(), mx = new Map();
    hs.forEach((v, k) => { cnt.set(v, (cnt.get(v) || 0) + 1); mx.set(v, (mx.get(v) || 0) + hx[k]); });
    const df = G - cnt.size - 1, xt = hx.map((v, k) => v - mx.get(hs[k]) / cnt.get(hs[k])), sxx = xt.reduce((a, v) => a + v * v, 0);
    const n1 = hx.reduce((a, v) => a + v, 0);
    if (!(sxx > 0) || df < 2 || n1 < 2 || G - n1 < 2) return { ok: false, reason: 'too_few_holders' };
    const gs = [0, 1].map(v => { const z = size.filter((_, k) => hx[k] === v); return z.reduce((a, b) => a + b, 0) / z.length; });
    if (Math.max(gs[0], gs[1]) > HOLDER_SIZE_RATIO * Math.min(gs[0], gs[1])) return { ok: false, reason: 'holder_sizes_differ_between_groups' };
    const paired = cnt.size > 1 && [...cnt.keys()].some(v => mx.get(v) < 2 || cnt.get(v) - mx.get(v) < 2);
    const byS = new Map(), kOf = cluster.map(c => cl.get(c).k);
    for (let i = 0; i < n; i++) { const key = paired ? '' : st[i]; if (!byS.has(key)) byS.set(key, []); byS.get(key).push(i); }
    for (const a of byS.values()) a.sort((p, q) => time[p] - time[q]);
    const tAt = (beta) => {
      const r = Math.exp(beta), y = new Array(G).fill(0);
      for (const a of byS.values()) {
        let risk = 0, H = 0; for (const i of a) risk += x[i] ? r : 1;
        for (let k = 0; k < a.length;) {
          let j = k, d = 0, leave = 0, dead = 0;
          while (j < a.length && time[a[j]] === time[a[k]]) { const w = x[a[j]] ? r : 1; d += event[a[j]]; leave += w; if (event[a[j]]) dead += w; j++; }
          // Efron: the d deaths leave the risk set one after another; a row dying here is at risk for (1 - s/d) of step s
          let full = 0, part = 0;
          for (let q = 0; q < d; q++) { const den = risk - (q / d) * dead; full += 1 / den; part += (1 - q / d) / den; }
          for (let q = k; q < j; q++) { const i = a[q]; y[kOf[i]] += event[i] - (x[i] ? r : 1) * (H + (event[i] ? part : full)); }
          H += full; risk -= leave; k = j;
        }
      }
      const my = new Map(); for (let k = 0; k < G; k++) { y[k] /= size[k]; my.set(hs[k], (my.get(hs[k]) || 0) + y[k]); }
      let sxy = 0; const yt = y.map((v, k) => { const c = v - my.get(hs[k]) / cnt.get(hs[k]); sxy += xt[k] * c; return c; });
      const b = sxy / sxx, rss = yt.reduce((a, v, k) => a + (v - b * xt[k]) ** 2, 0);
      return rss > 0 ? b / Math.sqrt(rss / df / sxx) : b > 0 ? Infinity : b < 0 ? -Infinity : 0;
    };
    const t = tAt(0), crit = dist.tInv(1 - (1 - level) / 2, df);
    if (!Number.isFinite(t)) return { ok: false, reason: 'no_estimate' };
    // grid scan: accepted betas (|t| <= crit) and the sign changes of t
    const STEP = 0.125, LIM = 8, grid = [], tv = [];
    for (let b = -LIM; b <= LIM + 1e-9; b += STEP) { grid.push(b); tv.push(tAt(b)); }
    const bisect = (lo, hi, f) => { const up = f(lo) < f(hi); // f changes sign between lo and hi
      for (let k = 0; k < 70 && hi - lo > 1e-11; k++) { const mid = (lo + hi) / 2; if ((f(mid) < 0) === up) lo = mid; else hi = mid; }
      return (lo + hi) / 2; };
    // the estimate: the sign change of t nearest to beta = 0; none on the grid (a group without events): estimate null
    let coefficient = null;
    for (let i = 0; i < grid.length; i++) if (tv[i] === 0 || (i + 1 < grid.length && (tv[i] > 0) !== (tv[i + 1] > 0))) { const c = tv[i] === 0 ? grid[i] : bisect(grid[i], grid[i + 1], tAt); if (coefficient == null || Math.abs(c) < Math.abs(coefficient)) coefficient = c; }
    // the limits: the outermost accepted grid points, or the estimate itself when the accepted set lies between two grid points
    const inside = tv.map(v => Math.abs(v) <= crit), first = inside.indexOf(true), last = inside.lastIndexOf(true), acc = (b) => crit - Math.abs(tAt(b));
    if (coefficient == null && first < 0) return { ok: false, reason: 'no_estimate' };
    const c0 = coefficient == null ? grid[first] : coefficient;
    const lower = first === 0 ? null : first > 0 && grid[first] <= c0 ? bisect(grid[first - 1], grid[first], acc) : bisect(grid[Math.max(0, Math.ceil((c0 + LIM) / STEP) - 1)], c0, acc);
    const upper = last === grid.length - 1 ? null : last >= 0 && grid[last] >= c0 ? bisect(grid[last], grid[last + 1], acc) : bisect(c0, grid[Math.min(grid.length - 1, Math.floor((c0 + LIM) / STEP) + 1)], acc);
    const pieces = inside.reduce((a, v, i) => a + (v && !inside[i - 1] ? 1 : 0), 0);
    // under 8 distinct death times the limits were short of their level for large ratios (0.89 to 0.94 at about 5 times)
    // (and 0.76 to 0.79 when one tied time held over a third of the deaths, as survivors entered as dead at the last check)
    const dt = new Map(); let deaths = 0; for (let i = 0; i < n; i++) if (event[i]) { dt.set(time[i], (dt.get(time[i]) || 0) + 1); deaths++; }
    if (dt.size < 2) return { ok: false, reason: 'no_estimate' }; // one death time: t is 0 at beta 0 and infinite elsewhere
    const tied = dt.size < MIN_DEATH_TIMES || Math.max(...dt.values()) > deaths / 3;
    const warnings = [...(pieces > 1 ? ['accepted_set_not_one_interval'] : []), ...(tied ? ['heavily_tied_times'] : [])];
    return { ok: true, t, df, p: dist.tTwoSided(t, df), holders: G, strata: cnt.size, coefficient, lower, upper, critical: crit, baseline: paired ? 'unstratified' : 'stratified', ...(warnings.length ? { warnings } : {}) };
  }

  // ---------------------------------------------------------------- shared gamma frailty by vial
  function vialfrailty(data, options = {}) {
    const A = 'vialfrailty';
    if (!data || typeof data !== 'object' || !Array.isArray(data.time) || !Array.isArray(data.event)) return refuse(A, 'values_not_numbers');
    const { time, event } = data, n = time.length;
    if (!Array.isArray(data.cluster)) return refuse(A, 'no_cluster');
    for (const c of [event, data.cluster, data.strata]) if (c != null && (!Array.isArray(c) || c.length !== n)) return refuse(A, 'columns_differ_in_length');
    if (!n || time.some(t => typeof t !== 'number' || !Number.isFinite(t) || t < 0)) return refuse(A, 'values_not_numbers');
    if (event.some(e => !(e === 0 || e === 1 || e === true || e === false))) return refuse(A, 'event_not_0_or_1');
    if (data.cluster.some(label) || (data.strata && data.strata.some(label))) return refuse(A, 'missing_label');
    const Gr = groupsAndLevel(A, data.group, n, options); if (Gr.err) return Gr.err;
    const { g, order, level, m, adj } = Gr;
    const ev = event.map(e => (e === true || e === 1 ? 1 : 0)), cluster = data.cluster.map(String), strata = data.strata ? data.strata.map(String) : null;
    const sizes = order.map(nm => g.filter(v => v === nm).length), G = new Set(cluster).size;
    const groups = order.map((nm, j) => ({ name: nm, n: sizes[j], events: g.reduce((s, v, i) => s + (v === nm ? ev[i] : 0), 0), clusters: new Set(cluster.filter((_, i) => g[i] === nm)).size }));
    const counts = { byGroup: sizes, total: n, events: groups.map(q => q.events), clusters: G, strata: strata ? new Set(strata).size : null };
    const base = { analysis: A, scale: 'log', groups, counts, level };
    if (groups.every(q => q.events === 0)) return refuse(A, 'no_events', { resultClass: 'C7', groups, counts });
    const x = indicators(g, order), common = { time, event: ev, x, ...(strata ? { strata } : {}) };
    const clusterCheck = { id: 'clusters', value: G, minPerGroup: Math.min(...groups.map(q => q.clusters)), threshold: MIN_CLUSTERS, outcome: G < MIN_CLUSTERS ? 'too_few' : G < 10 ? 'few' : 'ok', switchesTest: false };
    const plain = sv.cox(common, { ties: 'efron', level });
    if (G < MIN_CLUSTERS) {
      const each = order.slice(1).map((_, i) => ({ kind: 'ratio', measure: 'hazard_ratio', estimate: plain.ok ? plain.hr[i] : null, ci: null, of: [i + 1, 0], reason: 'fewer_than_5_clusters', minimum: MIN_CLUSTERS, resultClass: 'C7' }));
      return { ok: true, ...base, test: null, effect: m === 1 ? each[0] : { kind: 'ratio', measure: 'hazard_ratio', each, reason: 'fewer_than_5_clusters' },
        frailty: null, resultClass: 'C7', checks: [clusterCheck], sensitivity: { id: null, reason: 'fewer_than_5_clusters' } };
    }
    const f = fr.fit({ ...common, cluster }, { ties: 'efron', level: adj });
    let effects, test = null, frailty;
    if (!f.ok) {
      effects = order.slice(1).map((_, i) => ({ kind: 'ratio', measure: 'hazard_ratio', estimate: null, ci: null, of: [i + 1, 0], reason: snake(f.reason), resultClass: 'C7' }));
      frailty = { reason: snake(f.reason) };
    } else {
      effects = order.slice(1).map((_, i) => {
        const e = { kind: 'ratio', measure: 'hazard_ratio', estimate: f.hr[i], ci: [f.lower[i], f.upper[i]], coefficient: f.coefficients[i], se: (f.se ?? f.seSparse)[i], seBasis: f.seUsed ?? 'full', z: f.z[i], p: f.p[i], pShown: pDisplay(f.p[i]).shown,
          level: adj, of: [i + 1, 0], adjusted: m > 1 ? 'bonferroni' : false, method: 'cox_efron_gamma_frailty_wald', conditionalOn: 'theta' };
        e.resultClass = resultClass(e.ci, 'ratio', options.sesoi);
        return e;
      });
      test = { statistic: 'z', value: m === 1 ? f.z[0] : null, sided: 'two', alpha: ALPHA, method: m > 1 ? 'frailty_wald_bonferroni_min' : 'frailty_wald', ...pDisplay(mainP(f.p, m)) };
      frailty = { distribution: 'gamma', theta: f.theta, boundary: f.boundary,
        test: { statistic: 'chi_squared_mixture', value: f.test.statistic, df: 1, mixture: 'half_chi2_0_half_chi2_1', alpha: ALPHA, ...pDisplay(f.test.p) },
        logLikIntegrated: f.logLikIntegrated, logLikCox: f.logLikCox, warnings: f.warnings.map(snake) };
    }
    // sensitivity: Cox under the few-cluster rule (engine cluster.small: CR2-type score SE, t on its Bell-McCaffrey df),
    // at the same adjusted level; no interval or P for a comparison under 3 effective df (its reason; sameClass then null)
    const rc = sv.cox({ ...common, cluster }, { ties: 'efron', level });
    let sensitivity;
    const sm = rc.ok && rc.cluster ? rc.cluster.small : null;
    if (!sm || !sm.ok) sensitivity = { id: 'cox_cluster_cr2', result: null, reason: snake(!rc.ok ? rc.reason : sm ? sm.reason : 'not_computed') };
    else {
      // 3+ groups: simultaneous intervals and adjusted P from the engine's clusterMaxT, each group against the reference
      // (max-t at 8+ df, else Bonferroni on each contrast's own df); refused or not settled: Bonferroni as before
      // (max-t withheld with strata: Bonferroni whatever the df, results/survival.mjs withheldMaxT)
      const F = m > 1 ? (strata ? withheldMaxT(sv, dist, rc, { family: 'control', level }) : maxt ? sv.clusterMaxT(rc, { family: 'control', control: 0, level, maxt }) : { ok: false, reason: 'maxt_not_loaded' }) : null, mx = F && F.ok && F.method === 'max-t';
      const wn = [...new Set([...sm.warnings, ...(F && F.ok ? F.warnings : [])].map(snake))];
      const lim = (b, se, df, lv) => { const qt = dist.tInv(1 - (1 - lv) / 2, df); return [Math.exp(b - qt * se), Math.exp(b + qt * se)]; };
      const se2 = order.slice(1).map((_, i) => {
        const e = { kind: 'ratio', measure: 'hazard_ratio', estimate: rc.hr[i], se: sm.se[i], df: sm.df[i], designDf: sm.designDf[i], level: mx ? level : adj, of: [i + 1, 0], method: 'cox_efron_cluster_cr2_t',
          ...(m > 1 ? { adjusted: F.ok ? (mx ? 'max_t' : 'bonferroni') : 'bonferroni' } : {}), ...(F && F.withheld ? { adjustedReason: F.withheld } : {}), ...(F && !F.ok ? { simultaneousReason: snake(F.reason) } : {}), ...(wn.length ? { warnings: wn } : {}) };
        if (sm.p[i] == null) return { ...e, ci: null, p: null, reason: snake(sm.reason[i]), resultClass: 'C7' };
        const b = rc.coefficients[i];
        Object.assign(e, { ci: lim(b, sm.se[i], sm.df[i], adj), p: sm.p[i], pShown: pDisplay(sm.p[i]).shown });
        if (m > 1) e.ciUnadjusted = lim(b, sm.se[i], sm.df[i], level);
        if (F && F.ok) {
          const r = F.rows[i];
          Object.assign(e, { ci: [r.lower, r.upper], pAdjusted: r.pAdjusted, pAdjustedShown: pDisplay(r.pAdjusted).shown, pAdjustedError: r.pAdjustedError, critical: r.critical, criticalError: r.criticalError, jointDf: r.jointDf });
        }
        e.resultClass = resultClass(e.ci, 'ratio', options.sesoi);
        return e;
      });
      sensitivity = { id: 'cox_cluster_cr2', basis: 'few_cluster_rule', information: true, result: { effects: se2 },
        sameClass: se2.some(e => !e.ci) ? null : effects.every((e, i) => side(e.ci) === side(se2[i].ci)), compares: 'direction_only',
        ...(F && F.withheld ? { cautions: [{ id: F.withheld, on: 'sensitivity' }] } : {}) };
    }
    // With strata the few-cluster rule itself is liberal (0.069 for one contrast at 4 x 8 vials, survival-maxt-r2): its
    // sensitivity shows the estimate only, no limits or P, caution `stratified_cr2_withheld` (until the rule is repaired)
    if (strata && sensitivity.result) {
      for (const e of sensitivity.result.effects) { for (const k of ['p', 'pShown', 'pAdjusted', 'pAdjustedShown', 'pAdjustedError', 'ciUnadjusted', 'critical', 'criticalError']) delete e[k];
        Object.assign(e, { ci: null, reason: e.reason || 'stratified_cr2_withheld', resultClass: 'C7' }); }
      sensitivity.sameClass = null; sensitivity.cautions = [...(sensitivity.cautions || []), { id: 'stratified_cr2_withheld', on: 'sensitivity' }];
    }
    const checks = [clusterCheck, plain.ok ? phCheck(plain, 'cox') : { id: 'proportional_hazards', on: 'cox', outcome: 'not_computed', switchesTest: false }];
    // Few holders in a group: the frailty Wald test and interval are withheld as the main result (null rejection 0.07 to
    // 0.17 at 3 to 10 holders a group with a holder variance of 0.2 to 0.5, R coxph the same; QUESTIONS.md 19 November,
    // results-27). The main effect and test are the holder-level score t test (0.04 to 0.055 at 3 to 30 a group); the
    // frailty Wald numbers are kept in `frailtyWald` as information and the few-cluster rule stays the sensitivity.
    // Holder test refused: no P (C7), the few-cluster estimate and limits marked not validated, Wald as the sensitivity.
    if (clusterCheck.minPerGroup < FRAILTY_WALD_MIN_HOLDERS) {
      const W = 'frailty_wald_few_holders', N = 'few_holders_no_validated_test', rob = sensitivity.result ? sensitivity.result.effects : null;
      const frailtyWald = { information: true, reason: W, effects, test };
      // Main: the holder-level score t test, each group against the reference on its own rows (Bonferroni over 3+ groups)
      const owner = new Map(), split = cluster.some((c, i) => (owner.has(c) ? owner.get(c) !== g[i] : (owner.set(c, g[i]), false)));
      const hs = order.slice(1).map((nm) => {
        if (split) return { ok: false, reason: 'holder_in_two_groups' };
        const keep = g.map((v, i) => (v === nm || v === order[0] ? i : -1)).filter(i => i >= 0), take = a => keep.map(i => a[i]);
        return holderScore({ time: take(time), event: take(ev), x: keep.map(i => (g[i] === nm ? 1 : 0)), cluster: take(cluster), strata: strata ? take(strata) : null }, adj);
      });
      if (hs.every(h => h.ok)) {
        const he = hs.map((h, i) => {
          const open = [h.lower == null, h.upper == null], ci = [open[0] ? 0 : Math.exp(h.lower), open[1] ? Infinity : Math.exp(h.upper)];
          const e = { kind: 'ratio', measure: 'hazard_ratio', estimate: h.coefficient == null ? null : Math.exp(h.coefficient), ci, open, coefficient: h.coefficient, t: h.t, df: h.df, p: h.p, pShown: pDisplay(h.p).shown,
            level: adj, of: [i + 1, 0], adjusted: m > 1 ? 'bonferroni' : false, method: 'holder_score_t', estimand: 'marginal_holders_weighted_equally', holders: h.holders, baseline: h.baseline, ...(h.warnings ? { warnings: h.warnings } : {}), ...(open[0] || open[1] ? { openReason: 'no_limit_at_this_level' } : {}), mainReason: W, minimum: FRAILTY_WALD_MIN_HOLDERS };
          e.resultClass = resultClass([open[0] ? Number.MIN_VALUE : ci[0], open[1] ? Number.MAX_VALUE : ci[1]], 'ratio', options.sesoi);
          return e;
        });
        const ht = { statistic: 't', value: m === 1 ? hs[0].t : null, ...(m === 1 ? { df: hs[0].df } : {}), sided: 'two', alpha: ALPHA, method: m > 1 ? 'holder_score_t_bonferroni_min' : 'holder_score_t', reason: W, ...pDisplay(mainP(hs.map(h => h.p), m)) };
        if (rob) sensitivity.sameClass = rob.some(e => !e.ci) ? null : he.every((e, i) => side(e.ci) === side(rob[i].ci));
        return { ok: true, ...base, effect: pack(he, m, adj, 'hazard_ratio'), test: ht, frailty, frailtyWald, resultClass: overallClass(ht, he, m), checks, cautions: [{ id: W, on: 'test' }, ...(hs.some(h => (h.warnings || []).includes('heavily_tied_times')) ? [{ id: 'heavily_tied_times', on: 'effect' }] : []), ...(sensitivity.cautions || [])], sensitivity };
      }
      const holderReason = hs.find(h => !h.ok).reason;
      const wald = { id: 'frailty_wald', basis: 'withheld_as_main', information: true, result: { effects, test }, compares: 'direction_only', cautions: [{ id: W, on: 'sensitivity' }] };
      const cautions = [{ id: W, on: 'test' }, ...(sensitivity.cautions || []).map(c => ({ ...c, on: 'effect' }))];
      let mainEffects, mainTest = null, testReason = null, eff;
      if (!rob) {
        mainEffects = effects.map(e => ({ kind: e.kind, measure: e.measure, estimate: e.estimate, ci: null, of: e.of, method: e.method, conditionalOn: 'theta', reason: e.reason || W, resultClass: 'C7' }));
        testReason = sensitivity.reason; eff = pack(mainEffects, m, adj, 'hazard_ratio');
      } else {
        // the holder test not available (its reason in `holderScoreReason`): the few-cluster rule is liberal too (0.053
        // to 0.081 at 3 to 30 holders a group), so no P; its estimate and limits stay, marked not validated; C7
        mainEffects = rob.map(e => ({ ...e, mainReason: W, minimum: FRAILTY_WALD_MIN_HOLDERS, validated: false, notValidatedReason: N, resultClass: 'C7' }));
        cautions.push({ id: N, on: 'effect' });
        for (const e of mainEffects) for (const k of ['p', 'pShown', 'pAdjusted', 'pAdjustedShown', 'pAdjustedError']) delete e[k];
        testReason = N; eff = pack(mainEffects, m, adj, 'hazard_ratio');
        wald.sameClass = rob.some(e => !e.ci) || effects.some(e => !e.ci) ? null : effects.every((e, i) => side(e.ci) === side(rob[i].ci));
      }
      return { ok: true, ...base, effect: eff, test: mainTest, ...(testReason ? { testReason } : {}), frailty, frailtyWald, holderScoreReason: holderReason, resultClass: overallClass(mainTest, mainEffects, m), checks, cautions, sensitivity: wald };
    }
    return { ok: true, ...base, effect: pack(effects, m, adj, 'hazard_ratio'), test, frailty, resultClass: overallClass(test, effects, m), checks, sensitivity };
  }

  // ---------------------------------------------------------------- interval-censored daily checks
  function dailychecks(data, options = {}) {
    const A = 'dailychecks';
    if (!data || typeof data !== 'object') return refuse(A, 'values_not_numbers');
    const fromChecks = Array.isArray(data.lastAlive);
    const L = fromChecks ? data.lastAlive : data.left, R0 = fromChecks ? data.foundDead : data.right;
    if (!Array.isArray(L) || !Array.isArray(R0)) return refuse(A, 'values_not_numbers');
    const n = L.length;
    if (R0.length !== n) return refuse(A, 'columns_differ_in_length');
    const R = R0.map(v => (v == null ? Infinity : v));
    if (!n || L.some(v => typeof v !== 'number' || !Number.isFinite(v) || v < 0) || R.some(v => typeof v !== 'number' || Number.isNaN(v))) return refuse(A, 'values_not_numbers');
    if (R.some((v, i) => v < L[i])) return refuse(A, 'found_dead_before_last_alive');
    if (options.at != null && !(Number.isFinite(options.at) && options.at >= 0)) return refuse(A, 'bad_time');
    const Gr = groupsAndLevel(A, data.group, n, options); if (Gr.err) return Gr.err;
    const { g, order, level, m, adj } = Gr;
    // groups recoded 0..k-1 in `order`, so the engine's sorted first level is the reference
    const code = g.map(v => order.indexOf(v)), idata = { left: L, right: R, group: code };
    const groupsBase = order.map((nm, j) => ({ name: nm, n: code.filter(c => c === j).length, events: R.filter((v, i) => code[i] === j && Number.isFinite(v)).length, censored: R.filter((v, i) => code[i] === j && !Number.isFinite(v)).length }));
    const counts = { byGroup: groupsBase.map(q => q.n), total: n, events: groupsBase.map(q => q.events) };
    if (groupsBase.every(q => q.events === 0)) return refuse(A, 'no_events', { resultClass: 'C7', groups: groupsBase, counts });
    const np = ic.npmle(idata);
    const groups = groupsBase.map((q, j) => {
      const f = np.groups[String(j)];
      const at = options.at != null && f.ok ? ic.survAt(f, options.at)[0] : null;
      return { ...q, curve: f.ok ? { intervals: f.intervals.filter(v => v.p > 0).map(v => ({ left: v.left, right: v.right, closedLeft: v.closedLeft, mass: v.p })), logLik: f.logLik } : { reason: snake(f.reason) },
        at: at ? { time: at.time, survival: at.S, range: [Math.min(at.lower, at.upper), Math.max(at.lower, at.upper)] } : null };
    });
    const base = { analysis: A, scale: 'log', groups, counts, level, input: fromChecks ? 'checks' : 'intervals' };
    const lt = ic.test(idata, { scores: 'logrank2', method: 'score' });
    const test = lt.ok ? { statistic: 'chi_squared', value: lt.statistic, df: lt.df, sided: 'two', alpha: ALPHA, method: 'finkelstein_score', ...(lt.z != null ? { z: lt.z } : {}), ...pDisplay(lt.p) } : null;
    const ph = ic.ph(idata, { level: adj });
    const effects = order.slice(1).map((_, i) => {
      const common = { kind: 'ratio', measure: 'hazard_ratio', level: adj, of: [i + 1, 0], adjusted: m > 1 ? 'bonferroni' : false, method: 'grouped_continuous_ph_wald' };
      if (!ph.ok) return { ...common, estimate: null, ci: null, reason: snake(ph.reason), resultClass: 'C7' };
      const c = ph.coefficients[i];
      const e = { ...common, estimate: c.hr, ci: [c.lower, c.upper], coefficient: c.coef, se: c.se, z: c.z, p: c.p, pShown: pDisplay(c.p).shown, se_from: 'observed_information', grid: ph.grid };
      e.resultClass = resultClass(e.ci, 'ratio', options.sesoi);
      return e;
    });
    const wt = ic.test(idata, { scores: 'wmw', method: 'score' });
    const sensitivity = !wt.ok ? { id: 'wmw_score_test', result: null, reason: snake(wt.reason) } : {
      id: 'wmw_score_test', basis: 'proportional_odds_scores', information: true,
      result: { statistic: 'chi_squared', value: wt.statistic, df: wt.df, ...(wt.z != null ? { z: wt.z } : {}), ...pDisplay(wt.p) },
      sameClass: test ? (test.p < ALPHA) === (wt.p < ALPHA) && (m > 1 || test.p >= ALPHA || Math.sign(test.z) === Math.sign(wt.z)) : null,
      compares: m > 1 ? 'significance' : 'significance_and_direction' };
    return { ok: true, ...base, effect: pack(effects, m, adj, 'hazard_ratio'), test, ...(lt.ok ? {} : { testReason: snake(lt.reason) }),
      ph: ph.ok ? { logLik: ph.logLik, logLik0: ph.logLik0, lr: ph.lr, grid: ph.grid } : { reason: snake(ph.reason) },
      resultClass: overallClass(test, effects, m), checks: [], sensitivity };
  }

  return { competing, vialfrailty, dailychecks, holderScore, ANALYSES: ['competing', 'vialfrailty', 'dailychecks'] };
}

// In Node the linear algebra bytes are read from `../linalg/pkg`; in a browser pass them: load({ linalgBytes }).
let pending = null;
export function load(options = {}) {
  if (!pending) pending = (async () => {
    const dist = await loadDist(options.distBytes);
    let bytes = options.linalgBytes;
    if (!bytes) { const { readFileSync } = await import('node:fs'); bytes = readFileSync(new URL('../linalg/pkg/tally_linalg.wasm', import.meta.url)); }
    const la = await loadLinalg(bytes);
    return createSurvival2({ sv: createEngine({ la, dist }), cr: createCompetingRisks({ la, dist }), fr: createFrailty({ la, dist }), ic: createInterval({ dist }), dist, maxt: await loadMaxT(options.distBytes) });
  })().catch(e => { pending = null; throw e; });
  return pending;
}
