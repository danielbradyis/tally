// Tally engine, results: time outcome with two or more conditions given in turn to each subject (own file, one worker per file).
// MIT, Copyright (c) 2026 Daniel Brady. Clean-room, from the formulas cited beside each part.
// Same contract as results.mjs (README.md, "Every result object"): plain objects of numbers, arrays and keys; no visible words.
// Numbers come from the survival engine (tally/engine/survival, sv.cox and sv.profile); this file only chooses, combines and labels them.
//
//   const V = await load();
//   V.crossovertime(data, { order, periods, sesoi, level, subjectsRecognisable })   // CHOOSER-GAPS.md pattern 2 and section 6
//
// data = { time: [numbers >= 0], event: [1/0 or true/false], subject: [keys], condition: [names], period: [keys],
//          holder: [keys] (optional: the shared holder, e.g. vial), died: [1/0] (optional: died during this period) };
//   one row per subject and period, no missing values. With subjectsRecognisable: false (holder required) the subject
//   column may be left out: each row is one individual in one period, and the holder is the stratum.
// options: order = [condition names], the first is the reference (default: order of first appearance); periods = [period keys]
//   in the order given (default: numbers ascending, other keys in order of first appearance); the first period is the period
//   reference; sesoi = smallest hazard ratio of interest (> 1); level = 0.95.
//
// Choices (behaviour tier, QUESTIONS.md 2026-11-19 "analyses for the five patterns" and "crossovertime"):
// - Model: Cox regression stratified by subject (each subject its own baseline hazard), terms condition + period as
//   indicator columns, Efron ties (Therneau and Grambsch 2000, ch. 3.3; Kalbfleisch and Prentice 2002, 4.2, 5.2).
//   Reference: R coxph(Surv(time, event) ~ condition + period + strata(subject), ties = "efron").
// - Main test: likelihood-ratio test for the condition with K-1 df, comparing the full model with condition + period against
//   period alone (both stratified by subject). The Wald test of the K-1 condition coefficients is information.
// - Pairs: hazard ratio of each condition against the reference; profile-likelihood interval at the stated level (unadjusted:
//   Holm has no matching interval), P from the profile likelihood-ratio test of that coefficient being 0, Holm across the K-1
//   pairs; the Holm P decides "excludes 1" for each pair's class (policy 4.4, as coxinteraction).
// - Subjects that cannot inform the model (one period only, or no event) are kept (their contribution to the stratified
//   partial likelihood is exactly zero, so the numbers equal R's) and counted in `counts.uninformative`. Refused when no
//   subject has 2 or more periods (`fewer_than_2_periods`), when there is no event at all (`no_events`), when no subject
//   with 2 or more periods has an event (`no_informative_subjects`), or when the model cannot be fitted (engine reason,
//   e.g. `rank_lost` when condition and period are confounded, `monotone_likelihood`).
// - A subject with two rows in one period is refused (`duplicate_period`): it cannot be a crossover row.
// - Proportional hazards: the engine's score test on the rank of time, information only.
// - Sensitivity: none fixed in advance (`id: null`).
// Shared holders (CHOOSER-GAPS.md section 6, QUESTIONS.md 2026-11-19 "cross_time" and "crossovertime holders"):
// - `holder` column: the same Cox model with the Lin-Wei cluster-robust variance by holder (R: + cluster(holder)). Strata
//   by subject when subjects are recognisable in every period (default), by holder when not (`subjectsRecognisable:
//   false`); the hazard ratio is conditional on the stratum. Main test: the engine's few-cluster rule `cluster.small`
//   (CR2-type score SE, t on Bell-McCaffrey df, nothing below 3 effective df); 3+ conditions: CR2 P per pair, Holm, the
//   main P is the smallest Holm P. The LR test, the profile intervals and the plain `cluster.wald` are information.
// - Refused: fewer than 5 holders (`fewer_than_5_holders`); a holder with two conditions in one period
//   (`holder_mixed_conditions`); a subject in two holders (`subject_in_two_holders`); fewer than 2 orders, or fewer than
//   2 holders in any order (`fewer_than_2_holders_in_an_order`); these come before the model, so a confounded design
//   is named here rather than as `rank_lost`. A holder or subject seen in fewer periods (deaths) takes the one complete
//   order that begins the same way; none or several: `order_ambiguous`.
// - Deaths (`died` column, any design): counted by condition and by order; warning `deaths_differ_by_order` when
//   Fisher's exact test (two-sided, individuals who started each order, died or not) gives P < 0.05, Bonferroni over the
//   pairs of orders with 3+ orders. Exact, so it never warns more often than 5% by chance at any size; holder clustering
//   is ignored, which makes it warn more readily (the safe side for a warning).
// - Cautions (ids, worded by the tester): carry-over assumed absent and not testable (aliased with condition x period);
//   the hazard ratio is cause-specific, among subjects alive in each period; conditional on the stratum.
import { loadDist } from '../lm/boost-dist.mjs';
import { loadLinalg } from '../linalg/linalg.mjs';
import { createSurvival as createEngine } from '../survival/survival.mjs';
import { pDisplay, resultClass } from './results.mjs';

const ALPHA = 0.05, LEVEL = 0.95, MIN_HOLDERS = 5, SEP = '\u0000', CR2 = 'cox_efron_cluster_cr2_t';
const refuse = (analysis, reason, extra = {}) => ({ ok: false, analysis, reason, ...extra });
const snake = (code) => String(code).replace(/-/g, '_');
const blank = (v) => v == null || v === '' || (typeof v === 'number' && Number.isNaN(v));

// Inverse of a small symmetric positive-definite matrix by Gauss-Jordan with partial pivoting; null if singular.
function invert(M) {
  const n = M.length, A = M.map((r, i) => [...r, ...M.map((_, j) => (i === j ? 1 : 0))]);
  for (let c = 0; c < n; c++) {
    let piv = c; for (let r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[piv][c])) piv = r;
    if (!(Math.abs(A[piv][c]) > 1e-300)) return null;
    [A[c], A[piv]] = [A[piv], A[c]];
    const d = A[c][c]; for (let j = 0; j < 2 * n; j++) A[c][j] /= d;
    for (let r = 0; r < n; r++) if (r !== c) { const f = A[r][c]; if (f) for (let j = 0; j < 2 * n; j++) A[r][j] -= f * A[c][j]; }
  }
  return A.map(r => r.slice(n));
}

// Fisher's exact test of a 2 x 2 table [[a, b], [c, d]], two-sided: the probability of every table with the same margins
// no more likely than the one seen (relative tolerance 1e-7, as R's fisher.test).
function fisher2x2(a, b, c, d) {
  const r1 = a + b, c1 = a + c, n = a + b + c + d, lf = (k) => { let s = 0; for (let i = 2; i <= k; i++) s += Math.log(i); return s; };
  const base = lf(r1) + lf(n - r1) + lf(c1) + lf(n - c1) - lf(n), pr = (x) => Math.exp(base - lf(x) - lf(r1 - x) - lf(c1 - x) - lf(n - r1 - c1 + x));
  const p0 = pr(a); let p = 0;
  for (let x = Math.max(0, r1 + c1 - n); x <= Math.min(r1, c1); x++) { const q = pr(x); if (q <= p0 * (1 + 1e-7)) p += q; }
  return Math.min(1, p);
}

// Holm step-down adjusted P values, monotone, capped at 1.
function holm(ps) {
  const m = ps.length, idx = ps.map((_, i) => i).sort((a, b) => ps[a] - ps[b]), out = new Array(m);
  let run = 0;
  idx.forEach((i, r) => { run = Math.max(run, Math.min(1, (m - r) * ps[i])); out[i] = run; });
  return out;
}

export function createSurvival3({ sv, dist }) {
  function crossovertime(data, options = {}) {
    const A = 'crossovertime';
    if (!data || typeof data !== 'object') return refuse(A, 'values_not_numbers');
    const { time, event, condition, period, holder = null, died = null } = data;
    const recognisable = options.subjectsRecognisable ?? true;
    if (typeof recognisable !== 'boolean') return refuse(A, 'bad_subjects_recognisable');
    if (!recognisable && holder == null) return refuse(A, 'holder_needed');
    const subject = data.subject ?? (recognisable || !Array.isArray(time) ? undefined : time.map((_, i) => i));
    if (![time, event, subject, condition, period].every(Array.isArray) || (holder != null && !Array.isArray(holder)) || (died != null && !Array.isArray(died))) return refuse(A, 'values_not_numbers');
    const n = time.length;
    if ([event, subject, condition, period, ...(holder ? [holder] : []), ...(died ? [died] : [])].some(c => c.length !== n)) return refuse(A, 'columns_differ_in_length');
    if (!n || time.some(t => typeof t !== 'number' || !Number.isFinite(t) || t < 0)) return refuse(A, 'values_not_numbers');
    if (event.some(e => !(e === 0 || e === 1 || e === true || e === false))) return refuse(A, 'event_not_0_or_1');
    if (died && died.some(e => !(e === 0 || e === 1 || e === true || e === false))) return refuse(A, 'died_not_0_or_1');
    if (died && died.some((d, i) => (d === 1 || d === true) && (event[i] === 1 || event[i] === true))) return refuse(A, 'died_with_event');
    if ([subject, condition, period, ...(holder ? [holder] : [])].some(c => c.some(blank))) return refuse(A, 'missing_label');
    const level = options.level ?? LEVEL;
    if (!(level > 0 && level < 1)) return refuse(A, 'bad_level');
    if (options.sesoi != null && !(Number.isFinite(options.sesoi) && options.sesoi > 1)) return refuse(A, 'bad_sesoi');
    const ev = event.map(e => (e === true || e === 1 ? 1 : 0));
    const subj = subject.map(String), cond = condition.map(String), per = period.map(String), hold = holder ? holder.map(String) : null;
    const unit = recognisable ? subj : hold; // the stratum
    // condition order
    const seen = [...new Set(cond)];
    let order = seen;
    if (options.order != null) {
      if (!Array.isArray(options.order)) return refuse(A, 'order_not_the_groups');
      order = options.order.map(String);
      if (new Set(order).size !== order.length || order.length !== seen.length || seen.some(g => !order.includes(g))) return refuse(A, 'order_not_the_groups');
    }
    if (order.length < 2) return refuse(A, 'wrong_number_of_groups');
    // period order
    const pSeen = [...new Set(per)];
    let periods;
    if (options.periods != null) {
      if (!Array.isArray(options.periods)) return refuse(A, 'bad_periods');
      periods = options.periods.map(String);
      if (new Set(periods).size !== periods.length || periods.length !== pSeen.length || pSeen.some(q => !periods.includes(q))) return refuse(A, 'bad_periods');
    } else {
      const nums = period.every(v => typeof v === 'number' && Number.isFinite(v));
      periods = nums ? [...new Set(period)].sort((a, b) => a - b).map(String) : pSeen;
    }
    // subjects: rows, periods, events
    const bySubj = new Map();
    for (let i = 0; i < n; i++) { if (!bySubj.has(unit[i])) bySubj.set(unit[i], []); bySubj.get(unit[i]).push(i); }
    let onePeriod = 0, noEvent = 0, informative = 0;
    for (const rows of bySubj.values()) {
      const np = new Set(rows.map(i => per[i])).size;
      if (recognisable && np !== rows.length) return refuse(A, 'duplicate_period');
      const e = rows.reduce((s, i) => s + ev[i], 0);
      if (np < 2) onePeriod++; else if (e === 0) noEvent++; else informative++;
    }
    // the order (sequence of conditions by period) of each subject, or of each holder when there are holders
    const seqOf = (rows) => { const m = new Map(); for (const i of rows) m.set(per[i], cond[i]); return periods.filter(q => m.has(q)).map(q => m.get(q)).join(SEP); };
    const orderUnit = hold ?? subj, byOrderUnit = new Map();
    for (let i = 0; i < n; i++) { if (!byOrderUnit.has(orderUnit[i])) byOrderUnit.set(orderUnit[i], []); byOrderUnit.get(orderUnit[i]).push(i); }
    if (hold) {
      for (const rows of byOrderUnit.values()) {
        const m = new Map();
        for (const i of rows) { if (m.has(per[i]) && m.get(per[i]) !== cond[i]) return refuse(A, 'holder_mixed_conditions'); m.set(per[i], cond[i]); }
      }
      if (recognisable) { const h = new Map(); for (let i = 0; i < n; i++) { if (h.has(subj[i]) && h.get(subj[i]) !== hold[i]) return refuse(A, 'subject_in_two_holders'); h.set(subj[i], hold[i]); } }
    }
    // a unit seen in fewer periods (death, loss) takes the one complete order that begins the same way; none or several:
    // `order_ambiguous` when the orders are needed (holders, or deaths to count)
    const unitOrder = new Map([...byOrderUnit].map(([k, rows]) => [k, seqOf(rows)]));
    const complete = [...new Set([...unitOrder.values()].filter(o => o.split(SEP).length === periods.length))];
    let ambiguous = false;
    for (const [k, o] of unitOrder) {
      if (o.split(SEP).length === periods.length) continue;
      const seen = new Set(byOrderUnit.get(k).map(i => per[i])); // only the first periods, without a gap, can be a prefix
      const lead = periods.slice(0, seen.size).every(q => seen.has(q));
      const c = lead ? complete.filter(q => q.startsWith(o + SEP)) : [];
      if (c.length === 1) unitOrder.set(k, c[0]); else ambiguous = true;
    }
    if (ambiguous && (hold || died)) return refuse(A, 'order_ambiguous');
    const orderNames = [...new Set(unitOrder.values())];
    const orderCounts = orderNames.map(o => [...unitOrder.values()].filter(v => v === o).length);
    const sizes = order.map(nm => cond.filter(x => x === nm).length);
    const groups = order.map((nm, i) => ({ name: nm, n: sizes[i], events: cond.reduce((s, x, j) => s + (x === nm ? ev[j] : 0), 0) }));
    groups.forEach(q => { q.censored = q.n - q.events; });
    const totalEvents = ev.reduce((s, v) => s + v, 0);
    const counts = { byGroup: sizes, total: n, events: groups.map(q => q.events), subjects: bySubj.size, periods: periods.length,
      uninformative: { onePeriod, noEvent }, informativeSubjects: informative };
    counts.unit = recognisable ? 'subject' : 'holder';
    if (hold) { counts.holders = byOrderUnit.size; counts.holdersByOrder = orderNames.map((o, j) => ({ order: o.split(SEP), holders: orderCounts[j] })); }
    const deaths = died ? deathCounts() : null;
    function deathCounts() {
      const dd = died.map(d => (d === true || d === 1 ? 1 : 0)), first = periods[0];
      const byCondition = order.map(nm => cond.reduce((s, x, j) => s + (x === nm ? dd[j] : 0), 0));
      const rowsOrder = (o) => { const out = []; for (const [k, rows] of byOrderUnit) if (unitOrder.get(k) === o) out.push(...rows); return out; };
      const byOrder = orderNames.map(o => {
        const rows = rowsOrder(o);
        const started = recognisable ? new Set(rows.map(i => subj[i])).size : rows.filter(i => per[i] === first).length;
        const dead = recognisable ? new Set(rows.filter(i => dd[i]).map(i => subj[i])).size : rows.reduce((s, i) => s + dd[i], 0);
        return { order: o.split(SEP), started, died: dead };
      });
      const total = dd.reduce((s, v) => s + v, 0);
      let p = null;
      if (total > 0 && byOrder.length >= 2) {
        const pairs = []; for (let a = 0; a < byOrder.length; a++) for (let b = a + 1; b < byOrder.length; b++) pairs.push(fisher2x2(byOrder[a].died, Math.max(0, byOrder[a].started - byOrder[a].died), byOrder[b].died, Math.max(0, byOrder[b].started - byOrder[b].died)));
        p = Math.min(1, pairs.length * Math.min(...pairs));
      }
      return { total, byCondition, byOrder, test: p == null ? null : { method: 'fisher_exact', adjusted: byOrder.length > 2 ? 'bonferroni' : false, p, threshold: ALPHA }, differByOrder: p != null && p < ALPHA };
    }
    const base = { analysis: A, scale: 'log', groups, counts, level, ...(deaths ? { deaths } : {}) };
    if (onePeriod === bySubj.size) return refuse(A, 'fewer_than_2_periods', { resultClass: 'C7', groups, counts });
    if (totalEvents === 0) return refuse(A, 'no_events', { resultClass: 'C7', groups, counts });
    if (informative === 0) return refuse(A, 'no_informative_subjects', { resultClass: 'C7', groups, counts });
    if (hold) {
      if (byOrderUnit.size < MIN_HOLDERS) return refuse(A, 'fewer_than_5_holders', { resultClass: 'C7', groups, counts, minimum: MIN_HOLDERS });
      if (orderNames.length < 2 || orderCounts.some(c => c < 2)) return refuse(A, 'fewer_than_2_holders_in_an_order', { resultClass: 'C7', groups, counts, minimum: 2 });
    }
    // design: condition indicators (reference = order[0]) then period indicators (reference = periods[0])
    const condNames = order.slice(1).map((_, i) => 'c' + (i + 1)), perNames = periods.slice(1).map((_, i) => 'p' + (i + 1));
    const xc = {}, xp = {};
    order.slice(1).forEach((nm, i) => { xc[condNames[i]] = cond.map(v => (v === nm ? 1 : 0)); });
    periods.slice(1).forEach((q, i) => { xp[perNames[i]] = per.map(v => (v === q ? 1 : 0)); });
    const common = { time, event: ev, strata: unit };
    const full = sv.cox({ ...common, ...(hold ? { cluster: hold } : {}), x: { ...xc, ...xp } }, { ties: 'efron', level });
    if (!full.ok) return refuse(A, snake(full.reason), { resultClass: 'C7', groups, counts, columns: full.columns ?? full.diverging ?? null });
    const K1 = condNames.length;
    let llReduced;
    if (perNames.length) {
      const red = sv.cox({ ...common, x: xp }, { ties: 'efron', level });
      if (!red.ok) return refuse(A, snake(red.reason), { resultClass: 'C7', groups, counts, model: 'period_only' });
      llReduced = red.logLik;
    } else llReduced = full.logLikNull; // only one period level: the reduced model has no terms
    const lrStat = Math.max(0, 2 * (full.logLik - llReduced));
    const lrP = dist.chi2Sf(lrStat, K1);
    const test = { statistic: 'chi_squared', value: lrStat, df: K1, sided: 'two', alpha: ALPHA, method: 'likelihood_ratio', ...pDisplay(lrP) };
    // Wald test of the K-1 condition coefficients (information)
    const b = full.coefficients.slice(0, K1), Vc = full.cov.slice(0, K1).map(r => r.slice(0, K1)), Vi = invert(Vc);
    const waldStat = Vi ? b.reduce((s, bi, i) => s + bi * b.reduce((t, bj, j) => t + Vi[i][j] * bj, 0), 0) : null;
    const wald = Vi ? { statistic: 'chi_squared', value: waldStat, df: K1, information: true, ...pDisplay(dist.chi2Sf(waldStat, K1)) } : { reason: 'variance_singular' };
    // pairs against the reference: profile interval and profile LR P, Holm across the K-1 pairs
    const prof = sv.profile(full, { which: condNames, level });
    const effects = condNames.map((nm, i) => {
      const q = prof[i];
      const e = { kind: 'ratio', measure: 'hazard_ratio', of: [i + 1, 0], estimate: full.hr[i], coefficient: full.coefficients[i], modelSe: full.se[i],
        level, method: 'cox_efron_profile', adjusted: false, p: q.lr ? q.lr.p : null, lr: q.lr ?? null };
      if (q.lowerFailed || q.upperFailed) return { ...e, ci: null, open: [q.lowerOpen, q.upperOpen], failed: [q.lowerFailed, q.upperFailed], reason: 'profile_limit_not_computed' };
      return { ...e, ci: [q.hrLower, q.hrUpper], open: [q.lowerOpen, q.upperOpen], failed: [false, false] };
    });
    if (hold) effects.forEach((e, i) => { // the few-cluster rule replaces the profile interval and P; those stay as information
      const s = smallInfer(full, i, level);
      e.profile = { ci: e.ci, p: e.p, lr: e.lr, method: 'cox_efron_profile', information: true };
      delete e.lr; delete e.open; delete e.failed; delete e.reason;
      Object.assign(e, s, { method: CR2 });
    });
    const ps = effects.map(e => e.p), allP = ps.every(Number.isFinite);
    const adj = allP ? (K1 > 1 ? holm(ps) : ps) : null;
    effects.forEach((e, i) => {
      e.pShown = Number.isFinite(e.p) ? pDisplay(e.p).shown : null;
      if (adj) { e.pHolm = adj[i]; e.pHolmShown = pDisplay(adj[i]).shown; }
      e.resultClass = e.ci && adj ? resultClass(e.ci, 'ratio', options.sesoi, K1 > 1 ? adj[i] < ALPHA : undefined) : 'C7';
    });
    let mainTest = test, lrInformation = null, testReason = null;
    if (hold) {
      lrInformation = { ...test, information: true };
      const warn = [...new Set(effects.flatMap(e => e.warnings || []))];
      mainTest = !adj ? null : { statistic: 't', value: K1 === 1 ? effects[0].t : null, df: K1 === 1 ? effects[0].df : effects.map(e => e.df), sided: 'two', alpha: ALPHA,
        method: K1 === 1 ? CR2 : 'cox_efron_cluster_cr2_t_holm_min', ...(warn.length ? { warnings: warn } : {}), ...pDisplay(Math.min(...adj)) };
      if (!adj) testReason = effects.find(e => !Number.isFinite(e.p)).reason ?? 'not_computed';
    }
    const effect = K1 === 1 ? effects[0] : { kind: 'ratio', measure: 'hazard_ratio', each: effects, reference: 0, adjusted: 'holm', level, intervalsAdjusted: false };
    const mainP = mainTest ? mainTest.p : NaN;
    const resultCls = !Number.isFinite(mainP) ? 'C7' : K1 === 1 ? effects[0].resultClass : (mainP < ALPHA ? 'C0_difference' : 'C0_inconclusive');
    const periodEffects = perNames.map((_, j) => ({ of: [j + 1, 0], estimate: full.hr[K1 + j], coefficient: full.coefficients[K1 + j], modelSe: full.se[K1 + j], p: full.p[K1 + j] }));
    let zph; try { zph = sv.zph(full, { transform: 'rank' }).global; } catch (e) { zph = null; }
    const checks = [zph && Number.isFinite(zph.statistic)
      ? { id: 'proportional_hazards', method: 'score_test_rank_time', on: 'cox', statistic: 'chi_squared', value: zph.statistic, df: zph.df, p: zph.p, threshold: ALPHA, outcome: zph.p < ALPHA ? 'departure' : 'no_departure', switchesTest: false }
      : { id: 'proportional_hazards', outcome: 'not_computed', switchesTest: false }];
    if (hold) checks.push({ id: 'clusters', on: 'holder', value: byOrderUnit.size, threshold: MIN_HOLDERS, outcome: 'ok', switchesTest: false });
    const warnings = deaths && deaths.differByOrder ? ['deaths_differ_by_order'] : [];
    const cautions = [{ id: 'carry_over_assumed_not_testable' }, { id: 'hazard_ratio_cause_specific_survivors' }, { id: 'hazard_ratio_conditional', on: counts.unit }];
    const cl = hold ? full.cluster : null;
    return { ok: true, ...base, order, periods, effect, test: mainTest, ...(testReason ? { testReason } : {}), wald, ...(hold ? { lr: lrInformation } : {}),
      follow: K1 > 1 ? { method: 'against_reference', adjustment: 'holm', size: K1, effects } : null,
      cluster: cl ? { on: 'holder', G: cl.G, se: cl.se, wald: cl.wald && cl.wald.ok ? { ...cl.wald, information: true } : { ok: false, reason: snake(cl.wald.reason) },
        small: cl.small.ok ? { method: CR2, se: cl.small.se, df: cl.small.df, designDf: cl.small.designDf, p: cl.small.p } : { ok: false, reason: snake(cl.small.reason) } } : null,
      warnings, cautions,
      cox: { ties: 'efron', strata: counts.unit, nStrata: full.nStrata, names: [...order.slice(1).map(v => 'condition:' + v), ...periods.slice(1).map(v => 'period:' + v)],
        coefficients: full.coefficients, se: full.se, logLik: full.logLik, logLikReduced: llReduced, logLikNull: full.logLikNull, nEvents: full.nEvents,
        lrAll: full.tests.lr, periodEffects },
      resultClass: resultCls, checks, sensitivity: { id: null, reason: 'none_fixed_in_advance' } };
  }
  // One coefficient a of a clustered Cox fit at level lv: the engine's cluster.small (as survival.mjs smallInfer).
  // The fit is stratified by unit and every stratum lies in one holder, so the engine's risk-set centring term is 0
  // and the rule is as before; its null rejection in this design is 0.02 to 0.05 at 0.05 (survival/test/stratcr2-sim.json,
  // 'crossover' cells; QUESTIONS.md 19 November, "stratified CR2: risk-set centring").
  function smallInfer(fit, a, lv) {
    const s = fit.cluster.small;
    if (!s.ok) return { ci: null, p: null, reason: snake(s.reason) };
    const base = { se: s.se[a], df: s.df[a], designDf: s.designDf[a], t: s.t[a], ...(s.warnings.length ? { warnings: s.warnings.map(snake) } : {}) };
    if (s.p[a] == null) return { ...base, ci: null, p: null, reason: snake(s.reason[a]) };
    const b = fit.coefficients[a], qt = dist.tInv(1 - (1 - lv) / 2, s.df[a]);
    return { ...base, ci: [Math.exp(b - qt * s.se[a]), Math.exp(b + qt * s.se[a])], p: s.p[a] };
  }
  return { crossovertime, ANALYSES: ['crossovertime'] };
}

// In Node the linear algebra bytes are read from `../linalg/pkg`; in a browser pass them: load({ linalgBytes }).
let pending = null;
export function load(options = {}) {
  if (!pending) pending = (async () => {
    const dist = await loadDist();
    let bytes = options.linalgBytes;
    if (!bytes) { const { readFileSync } = await import('node:fs'); bytes = readFileSync(new URL('../linalg/pkg/tally_linalg.wasm', import.meta.url)); }
    const la = await loadLinalg(bytes);
    return createSurvival3({ sv: createEngine({ la, dist }), dist });
  })().catch(e => { pending = null; throw e; });
  return pending;
}
