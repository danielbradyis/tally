// Tally survival engine, part C1 (TA-G6-1 to TA-G6-3, TA-G6-6; catalogue rows 12.1 to 12.3, 12.11).
// Plain JavaScript on the linear algebra module (Cholesky) and the distributions adapter.
// Written from the formulas in Kalbfleisch and Prentice (2002, The Statistical Analysis of Failure
// Time Data, ch. 1, 4), Therneau and Grambsch (2000, Modeling Survival Data, ch. 3, 4, 6, 7),
// Efron (1977), Lin and Wei (1989), Grambsch and Therneau (1994), Brookmeyer and Crowley (1982),
// Venzon and Moolgavkar (1988) and Cameron and Miller (2015). No code from R survival (LGPL),
// lifelines or statsmodels: their numbers are used in the tests only.
//
//   const sv = createSurvival({ la, dist });   // la = await loadLinalg(...), dist = await loadDist()
//   sv.km(data, { level, at })                 // Kaplan-Meier per group: Greenwood, log(-log) limits, median
//   sv.logrank(data)                           // log-rank, stratified when data.strata is given
//   sv.cox(data, { ties, level })              // Cox model: { ok: true, ... } or { ok: false, reason }
//   sv.profile(fit, { which, level })          // profile-likelihood limits and likelihood-ratio tests
//   sv.zph(fit, { transform })                 // proportional-hazards check: the score test (as cox.zph)
//
// data: { time (or stop), event (1, 0, true, false), start (optional: rows are (start, stop]),
//         group, strata, cluster (arrays, as needed), x: { name: numbers, ... } (Cox columns) }.
// Rows with a missing value are refused (TypeError), as in the linear model: the caller drops them
// and says so. Reasons and warnings are codes, never words.
//
// Conventions (each tested):
// - Kaplan-Meier: S(t) = product of (1 - d/n); Greenwood variance S^2 sum d/(n(n-d)); limits on the
//   log(-log) scale. Median = smallest time with S(t) <= 0.5; its limits are the smallest times at
//   which the lower and the upper limit of S reach 0.5 (Brookmeyer and Crowley); a limit that is
//   never reached is null. When S(t) equals 0.5 exactly over a flat stretch that ends in a drop, the
//   median (and each limit, alike) is the midpoint of the stretch, as R; `medianFlatTo` holds its end.
// - Cox ties: Efron (default) or Breslow, named in the result. Newton-Raphson from zero with step
//   halving; converged when no coefficient moves more than 1e-9 on the scale of one standard
//   deviation of its column; at most 50 iterations.
// - Cluster-robust variance: Lin and Wei, D'D of the per-cluster sums of dfbeta = score residual
//   times the model covariance, with Efron's tie weights inside the score residuals (SETTLED.md
//   point 4). No small-sample factor in `cluster.se` (as R coxph): `cluster.se, z, p, lower, upper`
//   and `cluster.wald` are information. The decided few-cluster rule (QUESTIONS.md, 18 November
//   2026) was `cluster.scaled`: SE x sqrt(G/(G-1)), t on G-1 df; a seeded null simulation showed
//   it anti-conservative with few vials per treatment level (up to 0.63 at 0.05), so it is now
//   information. The rule (QUESTIONS.md, 19 November 2026, "Cox few clusters: score-space CR2") is
//   `cluster.small`: a CR2-type score adjustment (Bell and McCaffrey 2002) under the working model
//   Var(s_g) = Omega_g (the cluster's share of the information), Bell-McCaffrey df per coefficient
//   and the HTZ approximate Hotelling joint test (Pustejovsky and Tipton 2018); no P or limits
//   below 3 effective df (Cox df or the design df of designDf), warning 'few-effective-clusters' below 8. With Omega_g = X_g'X_g it is
//   linear-model CR2 exactly (checked against clubSandwich); for Cox it is an approximation, sized
//   by test/fewcluster-sim.*. The working model carries the risk-set centring term (clusterCentring;
//   QUESTIONS.md 19 November 2026, "CR2: risk-set centring"): the cluster scores are taken about
//   their stratum's risk-set means, so they vary less than Omega_g (by about a cluster's share of
//   its risk sets) and are correlated; without it the rule was liberal, most with strata or few
//   clusters (up to 0.08 at 0.05; test/stratcr2-sim.*, fewcluster-sim.*; R reference stratcr2-r.*,
//   fewcluster-r.*). `cluster.small.centring` says it was used (not past 1,000 clusters), `centringDf`
//   (of the Cox df) 'exact' or 'approximate' (past the work limit: about a second of sums, e.g. 100
//   clusters with 10,000 deaths and 3 columns). cox option centring: 'never' gives the rule before.
//   Below 5 clusters every robust value is null (no SE, z, P or limits;
//   the model-based fit is still returned); a joint test of more than G-1 coefficients is refused.
// - Proportional hazards: the score test for adding x g(t) at (beta-hat, 0) (SETTLED.md point 5),
//   per column and for all columns together; never the 1994 approximation.
// Reasons: 'no-events', 'rank-lost', 'monotone-likelihood', 'not-converged', 'variance-singular',
// 'too-few-clusters', 'more-coefficients-than-clusters', 'overflow' (weight x exp(offset) not finite at beta = 0);
// in cluster.small also 'too-few-effective-clusters' (df under 3), 'cluster-sizes-very-unequal' (sizeRatio under 0.7) and 'cluster-leverage-one'.
//
// Additions (part Cox-2, NOTES-COX-2.md; R survival 3.5.8 and coxphf 1.13.4 in test/cox2-r.*):
//   data.weights (case weights, positive; fit.weightsNonInteger flags non-integer ones: the model SE
//   assumes case weights, so for sampling weights give a cluster column), data.offset (a fixed term);
//   sv.cox(data, { firth: true })              // Firth's penalised likelihood (Breslow ties), profile limits and P
//   fit.cluster.score                          // robust score test, as coxph's (information)
//   sv.residuals(fit, { type })                // martingale, deviance, score, schoenfeld, dfbeta, dfbetas
//   sv.concordance(fit)                        // Harrell's C with its infinitesimal-jackknife SE
//   sv.survfit(fit, { x, offset, level })      // cumulative hazard and survival for one covariate profile
//
// Additions (part Cox-3, NOTES-COX-2.md "Part Cox-3"; R survival 3.5.8 and lifelines 0.30.3 in test/cox3-*):
//   sv.zph(fit, { transform, terms })          // terms: { name: [columns] } tested together; case weights allowed
//   sv.cox(data, { robust: true })             // robust variance with each row its own cluster (cluster.perRow)
//   sv.concordance(fit, { cluster })           // SE from cluster sums of the jackknife influence
//   sv.logrank(data, { weights, level })       // 'tarone-ware'; two groups: hazardRatio (Mantel-Haenszel, O/E)
//   sv.followUp(data, { level })               // median follow-up, reverse Kaplan-Meier
//   sv.medianRatio(data, { level })            // ratio of medians, exponential limits (information)
//   sv.fromTransfers({ vials })                // per-transfer counts to one row per animal (TA-G6-4)
//   sv.warnings(data)                          // 'censoring-reason-missing', 'experiments-pooled' (TA-G6-5)
//
// Addition (Firth fallback, NOTES-COX-2.md "Firth fallback"; R survival 3.5.8, coxphf 1.13.4 in test/ladder-r.*):
//   sv.coxLadder(data, { ties, level, robust }) // planned Cox, then Firth (Breslow), then the score test at 0
//   sv.scoreTest(data, { ties, robust })        // score test at beta = 0 (robust with a cluster role); no fit
//
// Additions (part Cox-4, NOTES-COX-2.md "Part Cox-4"; R survival 3.5.8 in test/cox4-r.*):
//   sv.cox({ ..., id }, { robust: true })      // robust variance by subject over several (start, stop] rows (cluster.byId)
//   sv.medianRatio(data, { bootstrap })        // percentile limits, resampled within groups (information)
//
// Additions (part Cox-5, NOTES-COX-2.md "Part Cox-5"; R survival 3.5.8 in test/cox5-r.*):
//   sv.survfit(fit, { interval, variance })   // 'log', 'log-log' or 'plain' limits; 'model' or 'robust' covariance
//   sv.basehaz(fit, { centered, x })           // baseline cumulative hazard per stratum, as R basehaz
//   sv.residuals(fit, { type, collapse })      // rows summed per label (subject), as residuals.coxph(collapse =)
//
// Addition (max-t, NOTES.md "Max-t"; R mvtnorm 1.2.4 and multcomp 1.4.25 in test/maxt-r.*):
//   sv.clusterMaxT(fit, { family, control, terms, level, maxt })  // with a cluster column and 3+ groups:
//     simultaneous HR limits and single-step adjusted P for each level against a control ('control')
//     or all pairs ('pairs'), on the cluster.small covariance; maxt = await loadMaxT() (maxt.mjs)

import { createRng, GENERATOR } from '../resampling/rng.mjs';
import { adjustTimes } from './weighted-logrank-core.mjs';

const bad = (m) => { throw new TypeError('survival: ' + m); };
const MAXIT = 50, STEP_TOL = 1e-9, MIN_CLUSTERS = 5, RANK_TOL = 1e-9, LEVERAGE_TOL = 1e-8, MIN_SMALL_DF = 3, WARN_SMALL_DF = 8, MAXT_MIN_DF = 8;
const zeros = (p) => new Array(p).fill(0);
const zeros2 = (p) => Array.from({ length: p }, () => new Array(p).fill(0));

// ---- reading and checking the rows
function readRows(data, what) {
  if (!data || typeof data !== 'object') bad(what + ': data must be an object of columns');
  let stop = data.time ?? data.stop;
  if (!Array.isArray(stop) || stop.length === 0) bad(what + ': time is missing or empty');
  const n = stop.length; let start = data.start ?? null;
  const col = (c, name) => { if (c != null && (!Array.isArray(c) || c.length !== n)) bad(what + ': ' + name + ' must have one value per row'); return c ?? null; };
  col(start, 'start'); col(data.event, 'event');
  if (!data.event) bad(what + ': event is missing');
  const event = data.event.map((e) => (e === 1 || e === true ? 1 : e === 0 || e === false ? 0 : bad(what + ': event must be 1 or 0')));
  for (let i = 0; i < n; i++) {
    if (!Number.isFinite(stop[i])) bad(what + ': time must be a finite number in every row');
    if (start && !(Number.isFinite(start[i]) && start[i] < stop[i])) bad(what + ': start must be a number below the end time in every row');
  }
  // Near-equal times are one time (R survival's aeqSurv, on by default in survfit, survdiff and coxph: floating-point
  // fuzz such as 0.1 + 0.2 against 0.3; the rule and its checks are in weighted-logrank-core.mjs adjustTimes). Start
  // and end times are adjusted together; the result carries nearEqualTimes (distinct times removed).
  const fixed = adjustTimes(start ? stop.concat(start) : stop), nearEqualTimes = fixed.nearEqualTimes;
  if (nearEqualTimes) {
    if (start) { start = fixed.time.slice(n); stop = fixed.time.slice(0, n); for (let i = 0; i < n; i++) if (!(start[i] < stop[i])) bad(what + ': a row starts and ends at times too close to tell apart'); }
    else stop = fixed.time;
  }
  const keyed = (c, name) => { col(c, name); if (c) for (const v of c) if (v == null || (typeof v === 'number' && Number.isNaN(v))) bad(what + ': ' + name + ' has a missing value'); return c ?? null; };
  return { n, stop, start, event, nearEqualTimes, largestGapTied: fixed.largestGapTied, group: keyed(data.group, 'group'), strata: keyed(data.strata, 'strata'), cluster: keyed(data.cluster, 'cluster') };
}
// Row indices by level, levels in order of first appearance.
function split(col, n) {
  const map = new Map();
  for (let i = 0; i < n; i++) { const k = col ? col[i] : 0; if (!map.has(k)) map.set(k, []); map.get(k).push(i); }
  return map;
}
// The sweep of one stratum over its distinct event times, latest first. At each time: the rows that
// come into the risk set (end >= t), the rows that are not yet in it (start >= t) and the deaths.
function sweepPlan(rows, R) {
  const { stop, start, event } = R;
  const byStop = rows.slice().sort((a, b) => stop[b] - stop[a]);
  const byStart = start ? rows.slice().sort((a, b) => start[b] - start[a]) : [];
  const steps = [], enter = new Map(), leave = new Map();
  let ia = 0, ir = 0;
  const times = [...new Set(rows.filter((i) => event[i]).map((i) => stop[i]))].sort((a, b) => b - a);
  times.forEach((t, at) => {
    const add = [], remove = [], deaths = [];
    while (ia < byStop.length && stop[byStop[ia]] >= t) { const i = byStop[ia++]; add.push(i); enter.set(i, at); if (stop[i] === t && event[i]) deaths.push(i); }
    while (ir < byStart.length && start[byStart[ir]] >= t) { const i = byStart[ir++]; remove.push(i); leave.set(i, at); }
    steps.push({ t, add, remove, deaths });
  });
  return { rows, steps, enter, leave };
}

// centring term of cluster.small: the most cross-cluster work (sum over event steps of (clusters at risk)^2 p^2) and
// stored numbers (G^2 p^2) for its exact df; past either the df is approximate (centringCross). Past CENTRING_CLUSTERS_MAX
// clusters (per-row robust on large data) the term is left out: it is of order 1 / clusters and costs events x clusters
const CENTRING_WORK_MAX = 1e9, CENTRING_CELLS_MAX = 2e6, CENTRING_CLUSTERS_MAX = 1000;
// cluster.small: no P or limits when the clusters' sizes are this unequal (sizeRatio below it; see smallSample)
const MIN_SIZE_RATIO = 0.7;
export function createSurvival({ la, dist, centringWorkMax = CENTRING_WORK_MAX } = {}) {
  if (!la || typeof la.cholesky !== 'function') bad('createSurvival needs the linear algebra module (loadLinalg)');
  if (!dist || typeof dist.chi2Sf !== 'function') bad('createSurvival needs the distributions adapter (loadDist)');
  const state = new WeakMap(); // fit -> the prepared problem
  const chi2 = (x, df) => ({ statistic: x, df, p: dist.chi2Sf(x, df) });
  const zOf = (level) => { if (!(level > 0 && level < 1)) bad('level must be between 0 and 1'); return dist.normInv(1 - (1 - level) / 2); };

  // Inverse of a symmetric positive definite matrix through its Cholesky factor; null when it has none.
  function spdInverse(A) {
    const p = A.length;
    if (p === 0) return [];
    for (const row of A) for (const v of row) if (!Number.isFinite(v)) return null;
    const sym = A.map((row, i) => row.map((v, j) => (v + A[j][i]) / 2));
    let c; try { c = la.cholesky(sym); } catch { return null; }
    if (!c.ok) return null;
    const L = c.L, inv = zeros2(p);
    for (let col = 0; col < p; col++) {
      const y = zeros(p);
      for (let i = 0; i < p; i++) { let s = i === col ? 1 : 0; for (let k = 0; k < i; k++) s -= L[i][k] * y[k]; y[i] = s / L[i][i]; }
      for (let i = p - 1; i >= 0; i--) { let s = y[i]; for (let k = i + 1; k < p; k++) s -= L[k][i] * inv[k][col]; inv[i][col] = s / L[i][i]; }
    }
    return inv.map((row, i) => row.map((v, j) => (v + inv[j][i]) / 2));
  }
  const quad = (u, M) => { let s = 0; for (let a = 0; a < u.length; a++) for (let b = 0; b < u.length; b++) s += u[a] * M[a][b] * u[b]; return s; };
  const mulVec = (M, u) => M.map((row) => row.reduce((s, v, b) => s + v * u[b], 0));

  // ------------------------------------------------------------------ Kaplan-Meier
  // cluster (R.cluster given): the variance of log S is the robust one of R survfit(cluster =), the sum over clusters
  // of the squared cluster totals of each row's influence on log S(t),
  // U_i(t) = - sum over event times s <= t of (dN_i(s) - Y_i(s) d(s) / Y(s)) / (Y(s) - d(s)); else Greenwood.
  function kmCurve(rows, R, z) {
    const { stop, start, event } = R;
  // Running totals: with A = the sum so far of (d / Y) / (Y - d), a cluster holding Yc rows at risk has total
  // Uc = ec + Yc A, so the sum of Uc^2 is P + 2 A Q + A^2 W with P = sum ec^2, Q = sum Yc ec, W = sum Yc^2, each kept
  // up to date as a row enters or leaves the risk set or dies (rows x log rows in all, not rows x event times).
    const clusterIndex = R.cluster ? new Map() : null, Yc = [], ec = [];
    if (clusterIndex) for (const i of rows) if (!clusterIndex.has(R.cluster[i])) { clusterIndex.set(R.cluster[i], Yc.length); Yc.push(0); ec.push(0); }
    let robustOk = true, A = 0, P = 0, Q = 0, W = 0, js = 0, jt = 0;
    const move = (i, dY, dU) => { // row i's cluster: dY rows more at risk, its total changed by dU
      const c = clusterIndex.get(R.cluster[i]);
      P -= ec[c] * ec[c]; Q -= Yc[c] * ec[c]; W -= Yc[c] * Yc[c];
      Yc[c] += dY; ec[c] += dU - dY * A;
      P += ec[c] * ec[c]; Q += Yc[c] * ec[c]; W += Yc[c] * Yc[c];
    };
    const byStop = clusterIndex ? rows.slice().sort((a, b) => stop[a] - stop[b]) : null;
    const byStart = clusterIndex && start ? rows.slice().sort((a, b) => start[a] - start[b]) : null;
    if (clusterIndex && !start) for (const i of rows) move(i, 1, 0);
    const stops = rows.map((i) => stop[i]).sort((a, b) => a - b);
    const starts = start ? rows.map((i) => start[i]).sort((a, b) => a - b) : [];
    const deathsAt = new Map(), censAt = new Map();
    for (const i of rows) { const m = event[i] ? deathsAt : censAt; m.set(stop[i], (m.get(stop[i]) || 0) + 1); }
    const time = [...new Set(stops)], n = rows.length;
    const out = { n, events: 0, time, atRisk: [], nEvents: [], nCensored: [], survival: [], se: [], lower: [], upper: [] };
    let S = 1, sum = 0, is = 0, it = 0;
    for (const t of time) {
      while (is < stops.length && stops[is] < t) is++;      // ended before t
      while (it < starts.length && starts[it] < t) it++;    // started before t
      const risk = (start ? it : n) - is, d = deathsAt.get(t) || 0;
      if (clusterIndex) { // the risk set at t: rows started before t come in, rows ended before t go out
        if (byStart) for (; jt < byStart.length && start[byStart[jt]] < t; jt++) move(byStart[jt], 1, 0);
        for (; js < byStop.length && stop[byStop[js]] < t; js++) move(byStop[js], -1, 0);
      }
      if (d > 0) {
        S *= 1 - d / risk; sum += d / (risk * (risk - d)); out.events += d;
        if (clusterIndex) {
          if (risk > d) {
            A += (d / risk) / (risk - d);
            for (let j = js; j < byStop.length && stop[byStop[j]] === t; j++) if (event[byStop[j]]) move(byStop[j], 0, -1 / (risk - d));
          } else robustOk = false;
        }
      }
      if (clusterIndex) sum = robustOk ? Math.max(0, P + 2 * A * Q + A * A * W) : Infinity;
      const se = S > 0 ? S * Math.sqrt(sum) : NaN;
      let lo = NaN, hi = NaN;
      if (S > 0 && S < 1) { const w = z * Math.sqrt(sum) / Math.abs(Math.log(S)); lo = Math.pow(S, Math.exp(w)); hi = Math.pow(S, Math.exp(-w)); }
      out.atRisk.push(risk); out.nEvents.push(d); out.nCensored.push(censAt.get(t) || 0);
      out.survival.push(S); out.se.push(se); out.lower.push(lo); out.upper.push(hi);
    }
    // R's rule (survival 3.7-0 R/print.survfit.R 123-134, same code in 3.5.8 checked by test/kmhalf-r.R; survmean `minmin`; quantile() differs for a stretch
    // running to the end): the first time the curve is below 0.5 + tol, tol = sqrt(.Machine$double.eps) as in
    // all.equal(); when that value is within tol of 0.5 and the curve drops below it later, the midpoint of that
    // time and the time of the drop (medianFlatTo). Applied alike to the curve and to its lower and upper limits
    // (NaN limits skipped, as R's NA). Same rule as plotdata's halfStretch.
    const TOL = Math.sqrt(Number.EPSILON), stretch = (arr) => {
      const k = arr.findIndex((v) => v < 0.5 + TOL); if (k < 0) return { t: null, flatTo: null };
      if (Math.abs(arr[k] - 0.5) >= TOL) return { t: time[k], flatTo: null };
      const j = arr.findIndex((v, i) => i > k && v < arr[k]);
      return j < 0 ? { t: time[k], flatTo: null } : { t: (time[k] + time[j]) / 2, flatTo: time[j] };
    };
    const med = stretch(out.survival);
    out.median = med.t; out.medianLower = stretch(out.lower).t; out.medianUpper = stretch(out.upper).t;
    out.medianFlatTo = med.flatTo;
    return out;
  }
  // The curve read at given times: the step value at t, and the number still at risk at t.
  function readAt(curve, rows, R, times) {
    return times.map((t) => {
      let k = -1; for (let j = 0; j < curve.time.length && curve.time[j] <= t; j++) k = j;
      const atRisk = rows.reduce((s, i) => s + (R.stop[i] >= t && (!R.start || R.start[i] < t) ? 1 : 0), 0);
      return k < 0 ? { time: t, survival: 1, se: 0, lower: 1, upper: 1, atRisk } // before the first time: 1 with limits 1, 1 (as summary.survfit)
        : { time: t, survival: curve.survival[k], se: curve.se[k], lower: curve.lower[k], upper: curve.upper[k], atRisk };
    });
  }
  function km(data, { level = 0.95, at = null } = {}) {
    const R = readRows(data, 'km'), z = zOf(level);
    if (at && !(Array.isArray(at) && at.every(Number.isFinite))) bad('km: at must be a list of times');
    const groups = [];
    for (const [group, rows] of split(R.group, R.n)) {
      const curve = kmCurve(rows, R, z);
      groups.push({ group: R.group ? group : null, ...curve, at: at ? readAt(curve, rows, R, at) : null });
    }
    return { level, interval: 'log-log', variance: R.cluster ? 'cluster-robust' : 'greenwood', nearEqualTimes: R.nearEqualTimes, groups };
  }

  // ------------------------------------------------------------------ log-rank
  // weights: 'logrank' (default) or 'tarone-ware' (each event time weighted by sqrt(number at risk),
  // in the score and, squared, in its variance; Tarone and Ware 1977). Two groups, log-rank weights:
  // `hazardRatio` of the first group (order of first appearance) to the second, Mantel-Haenszel
  // exp((O1 - E1)/V) with limits exp((O1 - E1)/V -+ z/sqrt(V)), and the O/E ratio (O1/E1)/(O2/E2)
  // with limits on the log scale, SE sqrt(1/E1 + 1/E2) (information).
  function logrank(data, { weights = 'logrank', level = 0.95 } = {}) {
    const R = readRows(data, 'logrank');
    if (!R.group) bad('logrank: group is missing');
    if (weights !== 'logrank' && weights !== 'tarone-ware') bad("logrank: weights must be 'logrank' or 'tarone-ware'");
    const zq = zOf(level), tw = weights === 'tarone-ware', Uw = [];
    const levels = [...split(R.group, R.n).keys()], K = levels.length, index = new Map(levels.map((g, j) => [g, j]));
    if (K < 2) return { ok: false, reason: 'one-group' };
    const gi = R.group.map((g) => index.get(g));
    const O = zeros(K), E = zeros(K), V = zeros2(K), N = zeros(K);
    for (let i = 0; i < R.n; i++) N[gi[i]]++;
    const strata = split(R.strata, R.n);
    for (const rows of strata.values()) {
      const nj = zeros(K);
      for (const step of sweepPlan(rows, R).steps) {
        for (const i of step.add) nj[gi[i]]++;
        for (const i of step.remove) nj[gi[i]]--;
        const dj = zeros(K); for (const i of step.deaths) dj[gi[i]]++;
        const n = nj.reduce((s, v) => s + v, 0), d = step.deaths.length, w = tw ? Math.sqrt(n) : 1;
        if (!Uw.length) for (let j = 0; j < K; j++) Uw.push(0);
        for (let j = 0; j < K; j++) { O[j] += dj[j]; E[j] += d * nj[j] / n; Uw[j] += w * (dj[j] - d * nj[j] / n); }
        if (n > 1) { const c = w * w * d * (n - d) / (n - 1); for (let j = 0; j < K; j++) for (let k = 0; k < K; k++) V[j][k] += c * (nj[j] / n) * ((j === k ? 1 : 0) - nj[k] / n); }
      }
    }
    const groups = levels.map((g, j) => ({ group: g, n: N[j], observed: O[j], expected: E[j] }));
    if (O.reduce((s, v) => s + v, 0) === 0) return { ok: false, reason: 'no-events', groups };
    // A group that was never at risk at an event time (expected 0) carries no information and is left out of the
    // statistic and its df, as R's survdiff does (df = groups with expected > 0, less one).
    const kept = []; for (let j = 0; j < K; j++) if (E[j] > 0) kept.push(j);
    if (kept.length < 2) return { ok: false, reason: 'variance-singular', groups };
    const use = kept.slice(0, -1), u = use.map((j) => Uw[j]);
    const Vi = spdInverse(use.map((j) => use.map((k) => V[j][k])));
    if (!Vi) return { ok: false, reason: 'variance-singular', groups };
    let hazardRatio = null;
    if (K === 2 && !tw) {
      const v = V[0][0], b = (O[0] - E[0]) / v, lr = Math.log((O[0] / E[0]) / (O[1] / E[1])), s = Math.sqrt(1 / E[0] + 1 / E[1]);
      hazardRatio = { groups: levels, level,
        mantelHaenszel: { hr: Math.exp(b), lower: Math.exp(b - zq / Math.sqrt(v)), upper: Math.exp(b + zq / Math.sqrt(v)) },
        observedExpected: O[0] > 0 && O[1] > 0 ? { hr: Math.exp(lr), lower: Math.exp(lr - zq * s), upper: Math.exp(lr + zq * s), information: true }
          : { ok: false, reason: 'zero-events-in-group', information: true } };
    }
    return { ok: true, ...chi2(quad(u, Vi), kept.length - 1), groupsNeverAtRisk: K - kept.length, nearEqualTimes: R.nearEqualTimes, weights, stratified: !!R.strata, nStrata: strata.size, groups, variance: V, hazardRatio };
  }

  // ------------------------------------------------------------------ Cox: the partial likelihood
  // Log partial likelihood, score and information at beta. `onTime(plan, step, u, I)` receives each
  // event time's own score and information (the proportional-hazards test needs them).
  // Linear predictor (centred columns plus offset), risk r = exp(eta) and weighted risk w r.
  function linear(S, beta) {
    const { n, p, X, offset, weights } = S, eta = new Float64Array(n), r = new Float64Array(n), rw = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      let e = offset ? offset[i] : 0; for (let a = 0; a < p; a++) e += X[i][a] * beta[a];
      eta[i] = e; r[i] = Math.exp(e); rw[i] = weights ? weights[i] * r[i] : r[i];
      if (!Number.isFinite(rw[i])) return null;
    }
    return { eta, r, rw };
  }
  // With case weights w, deaths tied at a time share their mean weight: each Efron step k carries
  // weight mean(w of the deaths) (Therneau and Grambsch, 7.2). Firth (Heinze and Schemper 2002):
  // the log partial likelihood plus half the log determinant of the information; the score gains
  // 0.5 tr(I^-1 dI/dbeta_r), dI/dbeta_r being the third central moment of the columns over each
  // risk set. With Firth, `ll` and `U` are the penalised values (`llRaw`, `URaw` the plain ones).
  function evaluate(S, beta, onTime) {
    const { p, X, plans, efron, weights, firth } = S, lin = linear(S, beta);
    if (!lin) return { valid: false };
    const { eta, rw } = lin, wt = (i) => (weights ? weights[i] : 1);
    let ll = 0; const U = zeros(p), I = zeros2(p), dI = firth ? Array.from({ length: p }, () => zeros2(p)) : null;
    const cube = () => Array.from({ length: p }, () => zeros2(p));
    for (const plan of plans) {
      let S0 = 0; const S1 = zeros(p), S2 = zeros2(p), S3 = firth ? cube() : null;
      const acc = (sign, i) => {
        const w = sign * rw[i], x = X[i]; S0 += w;
        for (let a = 0; a < p; a++) { S1[a] += w * x[a]; for (let b = 0; b < p; b++) { S2[a][b] += w * x[a] * x[b]; if (S3) for (let c = 0; c < p; c++) S3[a][b][c] += w * x[a] * x[b] * x[c]; } }
      };
      for (const step of plan.steps) {
        for (const i of step.add) acc(1, i);
        for (const i of step.remove) acc(-1, i);
        const d = step.deaths.length, D1 = zeros(p), D2 = zeros2(p), D3 = firth ? cube() : null, u = zeros(p), It = zeros2(p);
        let D0 = 0, wd = 0;
        for (const i of step.deaths) {
          const x = X[i], w = wt(i), q = rw[i]; D0 += q; wd += w; ll += w * eta[i];
          for (let a = 0; a < p; a++) { u[a] += w * x[a]; D1[a] += q * x[a]; for (let b = 0; b < p; b++) { D2[a][b] += q * x[a] * x[b]; if (D3) for (let c = 0; c < p; c++) D3[a][b][c] += q * x[a] * x[b] * x[c]; } }
        }
        const mw = wd / d;
        for (let k = 0; k < d; k++) {
          const f = efron ? k / d : 0, phi = S0 - f * D0;
          if (!(phi > 0) || !Number.isFinite(phi)) return { valid: false };
          ll -= mw * Math.log(phi);
          const m = zeros(p); for (let a = 0; a < p; a++) { m[a] = (S1[a] - f * D1[a]) / phi; u[a] -= mw * m[a]; }
          for (let a = 0; a < p; a++) for (let b = 0; b < p; b++) It[a][b] += mw * ((S2[a][b] - f * D2[a][b]) / phi - m[a] * m[b]);
          if (firth) for (let a = 0; a < p; a++) for (let b = 0; b < p; b++) for (let c = 0; c < p; c++) {
            const s2 = (j, l) => (S2[j][l] - f * D2[j][l]) / phi;
            dI[c][a][b] += mw * ((S3[a][b][c] - f * D3[a][b][c]) / phi - m[a] * s2(b, c) - m[b] * s2(a, c) - m[c] * s2(a, b) + 2 * m[a] * m[b] * m[c]);
          }
        }
        for (let a = 0; a < p; a++) { U[a] += u[a]; for (let b = 0; b < p; b++) I[a][b] += It[a][b]; }
        if (onTime) onTime(plan, step, u, It);
      }
    }
    if (!Number.isFinite(ll)) return { valid: false };
    if (!firth) return { valid: true, ll, U, I };
    const V = spdInverse(I); if (!V) return { valid: false };
    let logdet; try { const c = la.cholesky(I.map((row, a) => row.map((v, b) => (v + I[b][a]) / 2))); if (!c.ok) return { valid: false }; logdet = 2 * c.L.reduce((s, row, a) => s + Math.log(row[a]), 0); } catch { return { valid: false }; }
    const Ustar = U.map((v, r) => { let t = 0; for (let a = 0; a < p; a++) for (let b = 0; b < p; b++) t += V[a][b] * dI[r][b][a]; return v + 0.5 * t; });
    // the determinant on columns divided by their SD (as coxphf): a constant - sum log sd_j, so estimates, tests and limits are unchanged
    const penalty = 0.5 * logdet - S.sd.reduce((t, v) => t + Math.log(v), 0);
    return { valid: Number.isFinite(logdet), ll: ll + penalty, U: Ustar, I, llRaw: ll, URaw: U, penalty };
  }
  // Newton-Raphson over the coefficients in `free` (the others stay at their values in `beta`).
  function maximise(S, beta, free) {
    let b = beta.slice(), ev = evaluate(S, b);
    if (!ev.valid) return { ok: false, reason: 'not-converged' };
    if (free.length === 0) return { ok: true, beta: b, ev, iterations: 0 };
    let stalled = 0;
    for (let iter = 1; iter <= MAXIT; iter++) {
      const Vf = spdInverse(free.map((a) => free.map((c) => ev.I[a][c])));
      if (!Vf) return { ok: false, reason: iter === 1 ? 'rank-lost' : 'monotone-likelihood', beta: b };
      const step = mulVec(Vf, free.map((a) => ev.U[a]));
      let next = null, ev2 = null;
      for (let h = 0; h <= 30; h++) {
        next = b.slice(); free.forEach((a, k) => { next[a] += step[k]; });
        ev2 = evaluate(S, next);
        if (ev2.valid && ev2.ll >= ev.ll - 1e-11 * (Math.abs(ev.ll) + 1)) break;
        for (let k = 0; k < step.length; k++) step[k] /= 2;
        ev2 = null;
      }
      if (!ev2) return { ok: false, reason: 'not-converged', beta: b };
      const moved = Math.max(...free.map((a, k) => Math.abs(step[k]) * S.sd[a]));
      stalled = Math.abs(ev2.ll - ev.ll) <= 1e-11 * (Math.abs(ev2.ll) + 0.1) ? stalled + 1 : 0;
      b = next; ev = ev2;
      if (moved <= STEP_TOL) return { ok: true, beta: b, ev, iterations: iter };
      if (stalled >= 8 || iter === MAXIT) {
        // the likelihood has stopped rising but a coefficient is still moving: it has no finite maximum
        const diverging = free.filter((a, k) => Math.abs(step[k]) * S.sd[a] > 1e-6).map((a) => S.names[a]);
        return { ok: false, reason: stalled >= 8 ? 'monotone-likelihood' : 'not-converged', diverging, beta: b };
      }
    }
    return { ok: false, reason: 'not-converged', beta: b };
  }
  // Score residuals (one row of p per data row), with Efron's weights for tied deaths: at a tied
  // time with d deaths, step k = 0..d-1 has risk total phi_k and mean m_k, in which a death counts
  // (1 - k/d). Each death is credited the average of the d means. Therneau and Grambsch, 4.6, 7.2.
  // Martingale residuals come from the same sweep: M = event - r x (the hazard the row was exposed
  // to), with the Efron share (1 - k/d) at the row's own tied death time. With case weights the
  // risk sums are weighted and each step carries the deaths' mean weight; the residuals themselves
  // are per row and unweighted (as R residuals.coxph; dfbeta is weighted, below). Schoenfeld rows
  // (x - the average of the d step means) are collected for the deaths.
  function residualCore(S, beta) {
    const { n, p, X, plans, efron, weights, event } = S, lin = linear(S, beta), { r, rw } = lin;
    const L = Array.from({ length: n }, () => zeros(p)), haz = new Float64Array(n), sch = { time: [], row: [], stratum: [], residuals: [] };
    plans.forEach((plan, si) => {
      const T = plan.steps.length, cumA = new Float64Array(T + 1), cumB = Array.from({ length: T + 1 }, () => zeros(p));
      let S0 = 0; const S1 = zeros(p);
      const acc = (sign, i) => { const w = sign * rw[i]; S0 += w; for (let a = 0; a < p; a++) S1[a] += w * X[i][a]; };
      plan.steps.forEach((step, at) => {
        for (const i of step.add) acc(1, i);
        for (const i of step.remove) acc(-1, i);
        const d = step.deaths.length, D1 = zeros(p), mbar = zeros(p), bSum = zeros(p), bTie = zeros(p);
        let D0 = 0, aSum = 0, aTie = 0, wd = 0;
        for (const i of step.deaths) { D0 += rw[i]; wd += weights ? weights[i] : 1; for (let a = 0; a < p; a++) D1[a] += rw[i] * X[i][a]; }
        const mw = wd / d;
        for (let k = 0; k < d; k++) {
          const f = efron ? k / d : 0, phi = S0 - f * D0;
          aSum += mw / phi; aTie += mw * f / phi;
          for (let a = 0; a < p; a++) { const m = (S1[a] - f * D1[a]) / phi; mbar[a] += m / d; bSum[a] += mw * m / phi; bTie[a] += mw * f * m / phi; }
        }
        cumA[at + 1] = cumA[at] + aSum;
        for (let a = 0; a < p; a++) cumB[at + 1][a] = cumB[at][a] + bSum[a];
        for (const i of step.deaths) {
          haz[i] -= aTie;
          for (let a = 0; a < p; a++) L[i][a] += X[i][a] - mbar[a] + r[i] * (X[i][a] * aTie - bTie[a]);
          sch.time.push(step.t); sch.row.push(i); sch.stratum.push(si); sch.residuals.push(X[i].map((x, a) => x - mbar[a]));
        }
      });
      for (const i of plan.rows) {
        if (!plan.enter.has(i)) continue; // never in a risk set
        const from = plan.enter.get(i), to = plan.leave.has(i) ? plan.leave.get(i) : T;
        if (to <= from) continue;
        const A = cumA[to] - cumA[from]; haz[i] += A;
        for (let a = 0; a < p; a++) L[i][a] -= r[i] * (X[i][a] * A - (cumB[to][a] - cumB[from][a]));
      }
    });
    const M = Array.from({ length: n }, (_, i) => event[i] - r[i] * haz[i]);
    return { L, M, sch };
  }
  const scoreResiduals = (S, beta) => residualCore(S, beta).L;
  // Per-cluster sums of the weighted score residuals (rows when there is no cluster column).
  function clusterSums(S, L) {
    const sums = [];
    for (const rows of split(S.cluster, S.n).values()) { const s = zeros(S.p); for (const i of rows) for (let a = 0; a < S.p; a++) s[a] += (S.weights ? S.weights[i] : 1) * L[i][a]; sums.push(s); }
    return sums;
  }
  // ------------------------------------------------------------------ few-cluster small-sample rule
  // Per-cluster shares of the information at beta (the predictable variation of the cluster score):
  // Omega_g = sum over event steps and Efron sub-steps k of mw sum_{i in g, at risk} rw'_i (x_i - m_k)(x_i - m_k)' / phi_k,
  // rw'_i = rw_i (1 - k/d) for a death at that step (Efron), else rw_i. sum_g Omega_g = the
  // information exactly (Efron or Breslow, weights, strata, start/stop). Per row, through running
  // sums over steps (as residualCore): rw_i [x x' A - x B' - B x' + C] over the steps it is at risk.
  function clusterShares(S, beta, groups) {
    const { n, p, X, plans, efron, weights } = S, { rw } = linear(S, beta);
    const om = Array.from({ length: n }, () => null);
    for (const plan of plans) {
      const T = plan.steps.length, cA = new Float64Array(T + 1), cB = Array.from({ length: T + 1 }, () => zeros(p)), cC = Array.from({ length: T + 1 }, () => zeros2(p));
      const tieA = new Map(), tieB = new Map(), tieC = new Map(); // a death's own-step correction (the f = k/d share it does not carry)
      let S0 = 0; const S1 = zeros(p);
      const acc = (sign, i) => { const w = sign * rw[i]; S0 += w; for (let a = 0; a < p; a++) S1[a] += w * X[i][a]; };
      plan.steps.forEach((step, at) => {
        for (const i of step.add) acc(1, i);
        for (const i of step.remove) acc(-1, i);
        const d = step.deaths.length, D1 = zeros(p); let D0 = 0, wd = 0;
        for (const i of step.deaths) { D0 += rw[i]; wd += weights ? weights[i] : 1; for (let a = 0; a < p; a++) D1[a] += rw[i] * X[i][a]; }
        const mw = wd / d; let a0 = 0, t0 = 0; const b0 = zeros(p), tb = zeros(p), c0 = zeros2(p), tc = zeros2(p);
        for (let k = 0; k < d; k++) {
          const f = efron ? k / d : 0, phi = S0 - f * D0, m = S1.map((v, a) => (v - f * D1[a]) / phi), w = mw / phi;
          a0 += w; t0 += w * f;
          for (let a = 0; a < p; a++) { b0[a] += w * m[a]; tb[a] += w * f * m[a]; for (let b = 0; b < p; b++) { c0[a][b] += w * m[a] * m[b]; tc[a][b] += w * f * m[a] * m[b]; } }
        }
        cA[at + 1] = cA[at] + a0;
        for (let a = 0; a < p; a++) { cB[at + 1][a] = cB[at][a] + b0[a]; for (let b = 0; b < p; b++) cC[at + 1][a][b] = cC[at][a][b] + c0[a][b]; }
        for (const i of step.deaths) { tieA.set(i, t0); tieB.set(i, tb); tieC.set(i, tc); }
      });
      for (const i of plan.rows) {
        if (!plan.enter.has(i)) continue;
        const from = plan.enter.get(i), to = plan.leave.has(i) ? plan.leave.get(i) : T;
        if (to <= from) continue;
        let A = cA[to] - cA[from]; const B = cB[to].map((v, a) => v - cB[from][a]), C = cC[to].map((row, a) => row.map((v, b) => v - cC[from][a][b]));
        if (tieA.has(i)) { A -= tieA.get(i); const tb = tieB.get(i), tc = tieC.get(i); for (let a = 0; a < p; a++) { B[a] -= tb[a]; for (let b = 0; b < p; b++) C[a][b] -= tc[a][b]; } }
        const x = X[i], o = zeros2(p);
        for (let a = 0; a < p; a++) for (let b = 0; b < p; b++) o[a][b] = rw[i] * (x[a] * x[b] * A - x[a] * B[b] - B[a] * x[b] + C[a][b]);
        om[i] = o;
      }
    }
    return groups.map((rows) => { const O = zeros2(p); for (const i of rows) if (om[i]) for (let a = 0; a < p; a++) for (let b = 0; b < p; b++) O[a][b] += om[i][a][b]; return O; });
  }
  // Risk-set centring of the cluster scores (QUESTIONS.md 19 November 2026, "CR2: risk-set centring").
  // The score residual of a row is taken about the risk-set mean of its stratum, so under the working model
  // (individuals independent) the cluster sums are not independent and vary less than Omega_g: at each event
  // step k (Efron sub-step), with a_gk = sum_{i in g, at risk} pi_i (x_i - m_k) (pi_i = the row's share of the
  // risk set), Cov(s_g, s_h) = delta_gh Omega_g - sum_k mw_k a_gk a_hk' (the multinomial covariance of which
  // row dies). sum_g a_gk = 0, so the total stays the information. A cluster's share of a risk set is larger
  // with few clusters and when strata split the risk sets; leaving the term out made the CR2 SE too small.
  // Returns A_g = sum_k mw_k a_gk a_gk' per cluster and, for the df, T = all sum_k mw_k a_gk a_hk' (G x G blocks
  // of p x p; centringCross). T costs sum_k (clusters at risk)^2 p^2 and G^2 p^2 numbers: past centringWorkMax
  // or CENTRING_CELLS_MAX it is dropped (T null) and the df keeps only the own-cluster part of the term
  // (`centringDf: 'approximate'`: a slightly larger df; many clusters with very many deaths).
  function centringCross(G, p) {
    const T = G * G * p * p <= CENTRING_CELLS_MAX ? new Float64Array(G * G * p * p) : null; let work = 0;
    return {
      T: () => (work <= centringWorkMax ? T : null),
      add(w, gs, as, m) { // m clusters gs[0..m), their a in as[i p .. i p + p)
        work += m * m * p * p; if (!T || work > centringWorkMax) return;
        for (let i = 0; i < m; i++) for (let j = 0; j < m; j++) { const o = (gs[i] * G + gs[j]) * p * p; for (let b = 0; b < p; b++) { const v = w * as[i * p + b]; for (let c = 0; c < p; c++) T[o + b * p + c] += v * as[j * p + c]; } }
      },
    };
  }
  function clusterCentring(S, beta, groups) {
    const { n, p, X, plans, efron, weights } = S, { rw } = linear(S, beta), G = groups.length;
    const gOf = new Int32Array(n); groups.forEach((rows, g) => { for (const i of rows) gOf[i] = g; });
    const A = groups.map(() => zeros2(p)), cross = centringCross(G, p), gs = new Int32Array(G), as = new Float64Array(G * p), m = new Float64Array(p);
    for (const plan of plans) {
      const c0 = new Float64Array(G), c1 = Array.from({ length: G }, () => null), count = new Int32Array(G), active = new Set();
      let S0 = 0; const S1 = zeros(p);
      const acc = (sign, i) => {
        const w = sign * rw[i], g = gOf[i]; S0 += w; for (let a = 0; a < p; a++) S1[a] += w * X[i][a];
        if (!c1[g]) c1[g] = zeros(p);
        c0[g] += w; for (let a = 0; a < p; a++) c1[g][a] += w * X[i][a];
        count[g] += sign; if (count[g] > 0) active.add(g); else { active.delete(g); c0[g] = 0; c1[g].fill(0); }
      };
      for (const step of plan.steps) {
        for (const i of step.add) acc(1, i);
        for (const i of step.remove) acc(-1, i);
        const d = step.deaths.length, D1 = zeros(p), dg = new Map(); let D0 = 0, wd = 0;
        for (const i of step.deaths) {
          D0 += rw[i]; wd += weights ? weights[i] : 1; for (let a = 0; a < p; a++) D1[a] += rw[i] * X[i][a];
          const g = gOf[i]; if (!dg.has(g)) dg.set(g, { d0: 0, d1: zeros(p) });
          const q = dg.get(g); q.d0 += rw[i]; for (let a = 0; a < p; a++) q.d1[a] += rw[i] * X[i][a];
        }
        if (active.size < 2) continue; // the whole risk set in one cluster: a_gk = 0
        const mw = wd / d;
        for (let k = 0; k < d; k++) {
          const f = efron ? k / d : 0, phi = S0 - f * D0; let cnt = 0;
          for (let b = 0; b < p; b++) m[b] = (S1[b] - f * D1[b]) / phi;
          for (const g of active) {
            const q = dg.get(g), s0 = c0[g] - (q ? f * q.d0 : 0), o = cnt * p, Ag = A[g]; let big = 0;
            for (let b = 0; b < p; b++) { const v = (c1[g][b] - (q ? f * q.d1[b] : 0) - m[b] * s0) / phi; as[o + b] = v; big = Math.max(big, Math.abs(v)); }
            if (!(big > 0)) continue;
            gs[cnt++] = g;
            for (let b = 0; b < p; b++) for (let c = 0; c < p; c++) Ag[b][c] += mw * as[o + b] * as[o + c];
          }
          if (cnt) cross.add(mw, gs, as, cnt);
        }
      }
    }
    return { A, T: cross.T() };
  }
  // A symmetric matrix to the power f of its eigenvalues; eigenvalues at or below tol x the largest
  // are set to 0 (the generalised inverse square root, as clubSandwich's).
  function symPow(A, f, tol = 1e-12) {
    const p = A.length, { values, vectors } = la.eigSym(A.map((row, i) => row.map((v, j) => (v + A[j][i]) / 2)));
    const mx = Math.max(0, ...values.map(Math.abs)), out = zeros2(p);
    for (let k = 0; k < p; k++) { if (!(values[k] > tol * mx)) continue; const g = f(values[k]); for (let i = 0; i < p; i++) for (let j = 0; j < p; j++) out[i][j] += g * vectors[i][k] * vectors[j][k]; }
    return out;
  }
  const mm = (A, B) => A.map((row) => B[0].map((_, j) => row.reduce((s, v, k) => s + v * B[k][j], 0)));
  const tp = (A) => A[0].map((_, j) => A.map((row) => row[j]));
  // Score-space CR2 (Bell and McCaffrey 2002; Pustejovsky and Tipton 2018) under the working model
  // Var(s_g) = Omega_g, s(beta-hat) = (I - H) s, H_gh = Omega_g cov: B_g = Omega_g^{1/2} (I -
  // Omega_g^{1/2} cov Omega_g^{1/2})^{-1/2} Omega_g^{+1/2}. With Omega_g = X_g'X_g (a linear
  // model) this is CR2 exactly. Null when a cluster's leverage reaches 1 (it alone fixes a contrast).
  // With the centring term (clusterCentring; A = its A_g): the fitted cluster score varies by Omega_g - A_g -
  // Omega_g cov Omega_g, so B_g = Omega_g^{1/2} (I - Omega_g^{1/2} cov Omega_g^{1/2} - Omega_g^{+1/2} A_g Omega_g^{+1/2})^{-1/2} Omega_g^{+1/2}.
  function cr2Adjust(Om, cov, A = null) {
    const p = cov.length, Bs = [];
    for (let g = 0; g < Om.length; g++) {
      const O = Om[g], h = symPow(O, Math.sqrt), hi = symPow(O, (l) => 1 / Math.sqrt(l)), m = mm(mm(h, cov), h);
      if (A) { const c = mm(mm(hi, A[g]), hi); for (let i = 0; i < p; i++) for (let j = 0; j < p; j++) m[i][j] += c[i][j]; }
      const I = m.map((row, i) => row.map((v, j) => (i === j ? 1 : 0) - v));
      const { values } = la.eigSym(I.map((row, i) => row.map((v, j) => (v + I[j][i]) / 2)));
      if (!(values[0] > LEVERAGE_TOL)) return null;
      Bs.push(mm(mm(h, symPow(I, (l) => 1 / Math.sqrt(l), 0)), hi));
    }
    return Bs;
  }
  // HTZ degrees of freedom (Pustejovsky and Tipton 2018, the Wishart match of the total variance of
  // the standardised Omega-hat) for the q x p contrast C; q = 1 gives the Bell-McCaffrey
  // (Satterthwaite) df. Psi_gh = Cov(z_g, z_h), z_g = C cov B_g s_g: delta_gh P_g - M_g K M_h' with
  // M_g = C cov B_g Omega_g, P_g = M_g (C cov B_g)', K = 2 cov - cov Omega cov (Omega = sum_g Omega_g;
  // K = cov when Omega is the information). eta = q(q+1) / sum_gh [tr(Psi_gh)^2 + tr(Psi_gh^2)],
  // after standardising by the Cholesky factor of sum_g Psi_gg. Linear in G: the double sums go
  // through sums over g of outer products of vec(M_g) and vec(M_g K).
  // With the centring term (cent = clusterCentring's result) Psi_gh also loses L_g T_gh L_h', T_gh = sum_k mw_k
  // a_gk a_hk', L_g = C cov B_g: htzDfCentred, the same formula on the G x G blocks written out.
  function htzDfCentred(Om, Bs, cov, C0, cent) {
    const p = cov.length, q = C0.length, G = Om.length;
    const Otot = zeros2(p); for (const O of Om) for (let a = 0; a < p; a++) for (let b = 0; b < p; b++) Otot[a][b] += O[a][b];
    const cOc = mm(mm(cov, Otot), cov), K = cov.map((row, a) => row.map((v, b) => 2 * v - cOc[a][b]));
    const psi = (C) => {
      const Cc = mm(C, cov), L = [], M = [], MK = [];
      for (let g = 0; g < G; g++) { const Lg = mm(Cc, Bs[g]), Mg = mm(Lg, Om[g]); L.push(Lg); M.push(Mg); MK.push(mm(Mg, K)); }
      const Psi = new Float64Array(G * G * q * q), at = (g, h, s, t) => ((g * G + h) * q + s) * q + t;
      for (let g = 0; g < G; g++) {
        const Pg = mm(M[g], tp(L[g]));
        for (let s = 0; s < q; s++) for (let t = 0; t < q; t++) Psi[at(g, g, s, t)] += Pg[s][t];
        for (let h = 0; h < G; h++) for (let s = 0; s < q; s++) for (let t = 0; t < q; t++) { let v = 0; for (let a = 0; a < p; a++) v += MK[g][s][a] * M[h][t][a]; Psi[at(g, h, s, t)] -= v; }
      }
      const T = cent.T, LT = new Float64Array(q * p);
      for (let g = 0; g < G; g++) for (let h = 0; h < G; h++) { // - L_g T_gh L_h'
        const o = (g * G + h) * p * p; let any = false;
        for (let s = 0; s < q; s++) for (let c = 0; c < p; c++) { let v = 0; for (let b = 0; b < p; b++) v += L[g][s][b] * T[o + b * p + c]; LT[s * p + c] = v; if (v !== 0) any = true; }
        if (!any) continue;
        for (let s = 0; s < q; s++) for (let t = 0; t < q; t++) { let v = 0; for (let c = 0; c < p; c++) v += LT[s * p + c] * L[h][t][c]; Psi[at(g, h, s, t)] -= v; }
      }
      return { Psi, at };
    };
    let { Psi, at } = psi(C0); const Ob = zeros2(q);
    for (let g = 0; g < G; g++) for (let s = 0; s < q; s++) for (let t = 0; t < q; t++) Ob[s][t] += Psi[at(g, g, s, t)];
    const Li = cholInv(Ob); if (!Li) return NaN;
    ({ Psi, at } = psi(mm(Li, C0)));
    let sum = 0;
    for (let g = 0; g < G; g++) for (let h = 0; h < G; h++) {
      let tr = 0, tr2 = 0;
      for (let s = 0; s < q; s++) { tr += Psi[at(g, h, s, s)]; for (let t = 0; t < q; t++) tr2 += Psi[at(g, h, s, t)] * Psi[at(g, h, t, s)]; }
      sum += tr * tr + tr2;
    }
    return q * (q + 1) / sum;
  }
  function htzDf(Om, Bs, cov, C0, cent = null) {
    if (cent && cent.T) return htzDfCentred(Om, Bs, cov, C0, cent);
    const p = cov.length, q = C0.length, G = Om.length, A = cent ? cent.A : null; // T dropped: the term's own-cluster part only (P_g - L_g A_g L_g')
    const Otot = zeros2(p); for (const O of Om) for (let a = 0; a < p; a++) for (let b = 0; b < p; b++) Otot[a][b] += O[a][b];
    const cOc = mm(mm(cov, Otot), cov), K = cov.map((row, a) => row.map((v, b) => 2 * v - cOc[a][b]));
    const parts = (C) => {
      const Cc = mm(C, cov), M = [], MK = [], P = [];
      for (let g = 0; g < G; g++) {
        const CB = mm(Cc, Bs[g]), Mg = mm(CB, Om[g]), Pg = mm(Mg, tp(CB)); M.push(Mg); MK.push(mm(Mg, K));
        if (A) { const LA = mm(mm(CB, A[g]), tp(CB)); for (let s = 0; s < q; s++) for (let t = 0; t < q; t++) Pg[s][t] -= LA[s][t]; }
        P.push(Pg);
      }
      return { M, MK, P };
    };
    // standardise: Omega-bar = sum_g Psi_gg = sum_g (P_g - M_g K M_g')
    let { M, MK, P } = parts(C0); const Ob = zeros2(q);
    for (let g = 0; g < G; g++) { const N = mm(MK[g], tp(M[g])); for (let s = 0; s < q; s++) for (let t = 0; t < q; t++) Ob[s][t] += P[g][s][t] - N[s][t]; }
    const Li = cholInv(Ob); if (!Li) return NaN;
    ({ M, MK, P } = parts(mm(Li, C0)));
    const r = q * p, vec = (A) => A.flat(), TM = zeros2(r), TA = zeros2(r);
    let s1 = 0, s2 = 0;
    for (let g = 0; g < G; g++) {
      const m = vec(M[g]), a = vec(MK[g]);
      for (let i = 0; i < r; i++) for (let j = 0; j < r; j++) { TM[i][j] += m[i] * m[j]; TA[i][j] += a[i] * a[j]; }
      let trP = 0, am = 0; for (let s = 0; s < q; s++) trP += P[g][s][s]; for (let i = 0; i < r; i++) am += a[i] * m[i];
      const N = mm(MK[g], tp(M[g])); let trPP = 0, trPN = 0;
      for (let s = 0; s < q; s++) for (let t = 0; t < q; t++) { trPP += P[g][s][t] * P[g][t][s]; trPN += P[g][s][t] * N[t][s]; }
      s1 += trP * trP - 2 * trP * am; s2 += trPP - 2 * trPN;
    }
    // sum_gh <M_g K, M_h>^2 = sum_g a_g' TM a_g; sum_gh tr(N_gh N_gh) = sum TA[(s,a),(t,b)] TM[(t,a),(s,b)]
    for (let g = 0; g < G; g++) { const a = vec(MK[g]); for (let i = 0; i < r; i++) { let v = 0; for (let j = 0; j < r; j++) v += TM[i][j] * a[j]; s1 += a[i] * v; } }
    for (let s = 0; s < q; s++) for (let a = 0; a < p; a++) for (let t = 0; t < q; t++) for (let b = 0; b < p; b++) s2 += TA[s * p + a][t * p + b] * TM[t * p + a][s * p + b];
    return q * (q + 1) / (s1 + s2);
  }
  // Inverse of the lower Cholesky factor of a symmetric positive definite matrix; null when none.
  function cholInv(A) {
    const q = A.length; let c; try { c = la.cholesky(A.map((row, i) => row.map((v, j) => (v + A[j][i]) / 2))); } catch { return null; }
    if (!c.ok) return null;
    const L = c.L, Li = zeros2(q);
    for (let col = 0; col < q; col++) for (let i = col; i < q; i++) { let s = i === col ? 1 : 0; for (let k = col; k < i; k++) s -= L[i][k] * Li[k][col]; Li[i][col] = s / L[i][i]; }
    return Li;
  }

  function prepareCox(data, ties, firth = false) {
    const R = readRows(data, 'cox');
    if (ties !== 'efron' && ties !== 'breslow') bad("cox: ties must be 'efron' or 'breslow'");
    const num = (c, name, ok) => { if (c == null) return null; if (!Array.isArray(c) || c.length !== R.n || !c.every((v) => Number.isFinite(v) && ok(v))) bad('cox: ' + name); return c; };
    const weights = num(data.weights, 'weights must hold one positive finite number per row', (v) => v > 0);
    const offset = num(data.offset, 'offset must hold one finite number per row', () => true);
    if (firth) {
      // coxphf (the reference) has Breslow ties only and no weights, offset, strata or clusters: not checked, so refused
      if (ties !== 'breslow') bad("cox: firth needs ties 'breslow'");
      if (weights || offset || R.strata || R.cluster) bad('cox: firth is not available with weights, offset, strata, cluster or robust (id)');
    }
    if (!data.x || typeof data.x !== 'object') bad('cox: x must be an object of named columns');
    const names = Object.keys(data.x), p = names.length;
    if (p === 0) bad('cox: x has no columns');
    for (const name of names) { const c = data.x[name]; if (!Array.isArray(c) || c.length !== R.n || !c.every(Number.isFinite)) bad('cox: column ' + name + ' must hold one finite number per row'); }
    const mean = names.map((name) => data.x[name].reduce((s, v) => s + v, 0) / R.n);
    const X = Array.from({ length: R.n }, (_, i) => names.map((name, a) => data.x[name][i] - mean[a])); // centred: the likelihood does not change
    const binary = names.map((name) => data.x[name].every((v) => v === 0 || v === 1 || v === -1)); // not centred in basehaz: R coxph nocenter = c(-1, 0, 1)
    const sd = names.map((_, a) => Math.sqrt(X.reduce((s, row) => s + row[a] * row[a], 0) / Math.max(1, R.n - 1)));
    const strata = split(R.strata, R.n), plans = [...strata.values()].map((rows) => sweepPlan(rows, R));
    return { ...R, names, p, X, mean, sd, binary, plans, weights, offset, firth, efron: ties === 'efron', ties, nStrata: strata.size, nEvents: R.event.reduce((s, e) => s + e, 0) };
  }
  // A column that does not vary inside any stratum's risk sets, or repeats other columns, has no
  // estimate: the information at zero is then singular. Checked on unit-length columns.
  function rankLost(S, I0) {
    const s = I0.map((row, a) => Math.sqrt(Math.max(row[a], 0)));
    const lost = S.names.filter((_, a) => !(s[a] > RANK_TOL * (S.sd[a] || 1) * Math.sqrt(S.nEvents)));
    if (lost.length) return lost;
    const C = I0.map((row, a) => row.map((v, b) => v / (s[a] * s[b])));
    let c; try { c = la.cholesky(C); } catch { return S.names; }
    if (!c.ok) return S.names;
    const weak = S.names.filter((_, a) => !(c.L[a][a] > Math.sqrt(RANK_TOL)));
    return weak.length ? weak : null;
  }

  // `robust: true` without a cluster column: the robust (sandwich) variance with each subject its own
  // cluster, as coxph(robust = TRUE, id =). The subject is `data.id` (one value per row; several
  // (start, stop] rows of one subject share it), else each row (`cluster.perRow` true). Rows with a
  // start time and no id are refused (`cox: robust with start times needs id`), as coxph refuses
  // them: the rows of one subject are not independent. A cluster column wins over id (as coxph);
  // without robust, id is not used.
  function cox(data, { firth = false, ties = firth ? 'breslow' : 'efron', level = 0.95, robust = false, centring = 'always' } = {}) {
    const { data: d2, perRow, byId } = withRole(data, robust);
    const S = prepareCox(d2, ties, !!firth), z = zOf(level), { p, names } = S;
    if (centring !== 'always' && centring !== 'never') bad("cox: centring is 'always' (the rule) or 'never' (the rule before; simulation and stored references only)");
    S.centring = centring === 'always' && (!S.cluster || new Set(S.cluster).size <= CENTRING_CLUSTERS_MAX); // the risk-set centring term of cluster.small (clusterCentring)
    return coxFit(S, { firth, ties, level, z, p, names, perRow, byId });
  }
  // The cluster role of `robust` (see above): a cluster column, else id, else each row.
  function withRole(data, robust) {
    if (robust !== true && robust !== false) bad('cox: robust must be true or false');
    const rowsOf = data && (data.time ?? data.stop);
    const byId = robust && data && data.cluster == null && data.id != null && Array.isArray(rowsOf);
    if (byId) {
      if (!Array.isArray(data.id) || data.id.length !== rowsOf.length) bad('cox: id must have one value per row');
      if (data.id.some((v) => v == null || (typeof v === 'number' && Number.isNaN(v)))) bad('cox: id has a missing value');
    }
    const perRow = robust && data && data.cluster == null && !byId && Array.isArray(rowsOf);
    if (perRow && data.start != null) bad('cox: robust with start times needs id (the subject of each row), or a cluster column');
    if (byId) data = { ...data, cluster: data.id };
    if (perRow) data = { ...data, cluster: rowsOf.map((_, i) => i) };
    return { data, perRow, byId };
  }
  function coxFit(S, { firth, ties, level, z, p, names, perRow, byId }) {
    const base = { ties, n: S.n, nEvents: S.nEvents, nStrata: S.nStrata, names, weighted: !!S.weights, weightsNonInteger: !!S.weights && !S.weights.every(Number.isInteger), offset: !!S.offset, firth: !!firth };
    if (S.nEvents === 0) return { ok: false, reason: 'no-events', ...base };
    const plain0 = S.firth ? evaluate({ ...S, firth: false }, zeros(p)) : null, start0 = plain0 ?? evaluate(S, zeros(p));
    if (!start0.valid) return { ok: false, reason: 'overflow', ...base }; // weight x exp(offset) is not a finite number in some row
    const lost = rankLost(S, start0.I);
    if (lost) return { ok: false, reason: 'rank-lost', columns: lost, ...base };
    const start = plain0 ? evaluate(S, zeros(p)) : start0;
    if (!start.valid) return { ok: false, reason: 'rank-lost', columns: names, ...base };
    const V0 = spdInverse(start.I);
    if (!V0) return { ok: false, reason: 'rank-lost', columns: names, ...base };
    const fitted = maximise(S, zeros(p), names.map((_, a) => a));
    if (!fitted.ok) return { ok: false, reason: fitted.reason, diverging: fitted.diverging ?? null, ...(fitted.reason === 'monotone-likelihood' && !firth ? { alternative: firthRefused(S) ? 'score-test' : 'firth' } : {}), ...base };
    const beta = fitted.beta, ev = fitted.ev, cov = spdInverse(ev.I);
    if (!cov) return { ok: false, reason: 'rank-lost', columns: names, ...base };
    const se = cov.map((row, a) => Math.sqrt(row[a]));
    const fit = {
      ok: true, ...base, level, iterations: fitted.iterations,
      coefficients: beta, hr: beta.map(Math.exp), se, cov,
      z: beta.map((b, a) => b / se[a]), p: beta.map((b, a) => 2 * dist.normSf(Math.abs(b / se[a]))),
      lower: beta.map((b, a) => Math.exp(b - z * se[a])), upper: beta.map((b, a) => Math.exp(b + z * se[a])),
      logLik: ev.ll, logLikNull: start.ll,
      tests: { lr: chi2(2 * (ev.ll - start.ll), p), score: firth ? null : chi2(quad(start.U, V0), p), wald: firth ? null : chi2(quad(beta, ev.I), p) },
      cluster: null, inference: 'model',
    };
    if (firth) {
      // Firth: logLik is the penalised log partial likelihood; P values and limits are from its
      // profile (penalised likelihood-ratio tests and limits, as coxphf); Wald values are information.
      state.set(fit, S);
      Object.assign(fit, { logLikUnpenalised: ev.llRaw, penalty: ev.penalty, inference: 'firth-profile',
        wald: { z: fit.z, p: fit.p, lower: fit.lower, upper: fit.upper, information: true } });
      const prof = profile(fit);
      fit.p = prof.map((q) => (q.lr ? q.lr.p : NaN)); fit.lr = prof.map((q) => q.lr);
      fit.pReason = prof.map((q) => (q.lr ? null : 'profile-refit-failed'));
      fit.lower = prof.map((q) => q.hrLower); fit.upper = prof.map((q) => q.hrUpper); fit.profile = prof;
      return fit;
    }
    if (S.cluster) {
      const sums = clusterSums(S, scoreResiduals(S, beta)), G = sums.length, rcov = zeros2(p);
      const scoreSum = zeros(p);
      for (const sum of sums) {
        const dfb = mulVec(cov, sum);
        for (let a = 0; a < p; a++) { scoreSum[a] += sum[a]; for (let b = 0; b < p; b++) rcov[a][b] += dfb[a] * dfb[b]; }
      }
      const rse = rcov.map((row, a) => Math.sqrt(row[a]));
      const rinv = G > p ? spdInverse(rcov) : null;
      const few = G < MIN_CLUSTERS; // below the floor nothing robust is given: no SE, z, P or limits
      const cl = few ? { G, scoreSum, cov: null, se: null, z: null, p: null, lower: null, upper: null, wald: { ok: false, reason: 'too-few-clusters' } } : {
        G, cov: rcov, se: rse, scoreSum,
        z: beta.map((b, a) => b / rse[a]), p: beta.map((b, a) => 2 * dist.normSf(Math.abs(b / rse[a]))),
        lower: beta.map((b, a) => Math.exp(b - z * rse[a])), upper: beta.map((b, a) => Math.exp(b + z * rse[a])),
        // the joint test as coxph prints it: chi-squared, no small-sample factor. Information only:
        // the reported joint test is cluster.small.wald (HTZ).
        wald: p > G - 1 || !rinv ? { ok: false, reason: 'more-coefficients-than-clusters' }
          : { ok: true, information: true, basis: 'unscaled-chi-squared', ...chi2(quad(beta, rinv), p) },
      };
      // Robust score test (as coxph's): the score at beta = 0 against the cluster sums of the
      // weighted score residuals at beta = 0. Information, like cluster.wald.
      if (few) cl.score = { ok: false, reason: 'too-few-clusters' };
      else if (p > G - 1) cl.score = { ok: false, reason: 'more-coefficients-than-clusters' };
      else {
        const s0 = clusterSums(S, scoreResiduals(S, zeros(p))), D = zeros2(p), u0 = zeros(p);
        for (const s of s0) for (let a = 0; a < p; a++) { u0[a] += s[a]; for (let b = 0; b < p; b++) D[a][b] += s[a] * s[b]; }
        const Di = spdInverse(D);
        cl.score = Di ? { ok: true, information: true, basis: 'unscaled-chi-squared', ...chi2(quad(u0, Di), p) } : { ok: false, reason: 'variance-singular' };
      }
      if (few) cl.scaled = { ok: false, reason: 'too-few-clusters', minimum: MIN_CLUSTERS };
      else {
        const factor = Math.sqrt(G / (G - 1)), df = G - 1, q = dist.tInv(1 - (1 - level) / 2, df), sse = rse.map((s) => s * factor);
        cl.scaled = {
          ok: true, factor, df, se: sse, t: beta.map((b, a) => b / sse[a]), p: beta.map((b, a) => dist.tTwoSided(b / sse[a], df)),
          lower: beta.map((b, a) => Math.exp(b - q * sse[a])), upper: beta.map((b, a) => Math.exp(b + q * sse[a])),
        };
      }
      cl.small = few ? { ok: false, reason: 'too-few-clusters', minimum: MIN_CLUSTERS } : smallSample(S, beta, cov, sums, level);
      if (cl.scaled.ok && cl.small.ok) cl.scaled.information = true; // superseded by cl.small (QUESTIONS.md 19 November, few-cluster CR2)
      cl.perRow = perRow; cl.byId = byId;
      fit.cluster = cl; fit.inference = cl.scaled.ok ? 'cluster-scaled' : 'cluster-refused';
    }
    state.set(fit, S);
    return fit;
  }

  // The design gate: Bell-McCaffrey df (and HTZ eta) of the linear working model on the columns
  // alone (centred within strata, case-weighted; no outcome, no estimate), Omega_g = sum_{i in g}
  // w_i (x_i - xbar)(x_i - xbar)'. It measures how many clusters carry each contrast; a cluster
  // that alone carries one gives leverage 1 (df 0).
  function designDf(S, groups, p, partsOnly = false) {
    const { X, weights, n } = S, w = (i) => (weights ? weights[i] : 1), mean = new Map();
    for (const rows of split(S.strata, n).values()) { const m = zeros(p); let t = 0; for (const i of rows) { t += w(i); for (let a = 0; a < p; a++) m[a] += w(i) * X[i][a]; } for (const i of rows) mean.set(i, m.map((v) => v / t)); }
    const Om = groups.map((rows) => { const O = zeros2(p); for (const i of rows) { const m = mean.get(i); for (let a = 0; a < p; a++) for (let b = 0; b < p; b++) O[a][b] += w(i) * (X[i][a] - m[a]) * (X[i][b] - m[b]); } return O; });
    const tot = zeros2(p); for (const O of Om) for (let a = 0; a < p; a++) for (let b = 0; b < p; b++) tot[a][b] += O[a][b];
    const cov = spdInverse(tot); if (!cov) return { df: zeros(p), eta: 0, parts: null };
    // S.centring: centring within strata (the intercept, or one per stratum) takes sum_s w_s a_gs a_hs' off
    // Cov(s_g, s_h), a_gs = the cluster's weighted sum of centred rows in stratum s over the stratum's weight w_s
    let cent = null;
    if (S.centring) {
      const gOf = new Int32Array(n); groups.forEach((rows, g) => { for (const i of rows) gOf[i] = g; });
      const cross = centringCross(groups.length, p); cent = { A: groups.map(() => zeros2(p)), T: null };
      for (const rows of split(S.strata, n).values()) {
        const by = new Map(); let t = 0;
        for (const i of rows) { t += w(i); const m = mean.get(i), g = gOf[i]; if (!by.has(g)) by.set(g, zeros(p)); const v = by.get(g); for (let a = 0; a < p; a++) v[a] += w(i) * (X[i][a] - m[a]); }
        if (by.size < 2) continue;
        const gs = [...by.keys()], as = gs.map((g) => by.get(g).map((v) => v / t));
        gs.forEach((g, j) => { for (let a = 0; a < p; a++) for (let b = 0; b < p; b++) cent.A[g][a][b] += t * as[j][a] * as[j][b]; });
        cross.add(t, gs, as.flat(), gs.length);
      }
      cent.T = cross.T();
    }
    const Bs = cr2Adjust(Om, cov, cent && cent.A); if (!Bs) return { df: zeros(p), eta: 0, parts: null };
    if (partsOnly) return { parts: { Om, Bs, cov, cent } };
    const unit = (a) => beta1(p, a);
    return { df: Array.from({ length: p }, (_, a) => htzDf(Om, Bs, cov, [unit(a)], cent)), eta: htzDf(Om, Bs, cov, Array.from({ length: p }, (_, a) => unit(a)), cent) };
  }
  const beta1 = (p, a) => Array.from({ length: p }, (_, b) => (a === b ? 1 : 0));
  // The few-cluster rule (QUESTIONS.md, 19 November 2026, "Cox few clusters: score-space CR2"):
  // CR2-type SE (cr2Adjust) with Bell-McCaffrey df per coefficient, the HTZ approximate Hotelling
  // test for all coefficients together (F on (q, eta - q + 1) of (eta - q + 1)/(eta q) x Wald).
  // A coefficient (or the joint test) whose df, or whose design df (designDf), is below
  // MIN_SMALL_DF gets no P or limits ('too-few-effective-clusters'): the Cox df depends on the
  // estimate, and gating on it alone let through the rare data sets of a 2-vials-per-level design
  // whose tests were badly liberal (review, 19 November). df below WARN_SMALL_DF: 'few-effective-clusters'.
  // Very unequal clusters (QUESTIONS.md 19 November 2026, "CR2: very unequal holders"): the df assume independent
  // rows; with a few clusters far larger than the rest and a real cluster effect they are too large (null rejection
  // 0.06 to 0.075 at 0.05, e.g. 6 vials of 6 flies and 2 of 25 a group). sizeRatio = the effective number of
  // clusters weighted by size squared over that weighted by size, n_g = rows (sum of case weights) of cluster g: [(sum n^2)^2 / sum n^4]
  // / [(sum n)^2 / sum n^2]; 1 when all are equal. Below MIN_SIZE_RATIO (0.7): no P or limits, reason
  // 'cluster-sizes-very-unequal' (a 2 x 2 interaction at 0.63 still gave 0.063; designs from 0.72 held 0.055:
  // test/stratcr2-sim.json 'big13' cells and NOTES). Not applied to start/stop rows
  // (a cluster's row count is then not its size).
  function sizeRatio(S, groups) {
    if (S.start) return null;
    const size = groups.map((rows) => (S.weights ? rows.reduce((t, i) => t + S.weights[i], 0) : rows.length)); // case weights count as rows
    const pw = (e) => size.reduce((t, v) => t + v ** e, 0);
    return Math.min(1, (pw(2) ** 2 / pw(4)) / (pw(1) ** 2 / pw(2)));
  }
  function smallSample(S, beta, cov, sums, level) {
    const p = beta.length, groups = [...split(S.cluster, S.n).values()];
    const Om = clusterShares(S, beta, groups), cent = S.centring ? clusterCentring(S, beta, groups) : null, Bs = cr2Adjust(Om, cov, cent && cent.A);
    if (!Bs) return { ok: false, reason: 'cluster-leverage-one', method: 'CR2-score' };
    const V = zeros2(p);
    sums.forEach((sg, g) => { const d = mulVec(cov, mulVec(Bs[g], sg)); for (let a = 0; a < p; a++) for (let b = 0; b < p; b++) V[a][b] += d[a] * d[b]; });
    const se = V.map((row, a) => Math.sqrt(row[a])), unit = (a) => [beta.map((_, b) => (a === b ? 1 : 0))];
    const df = beta.map((_, a) => htzDf(Om, Bs, cov, unit(a), cent));
    const des = designDf(S, groups, p), dDf = des.df;
    const ratio = sizeRatio(S, groups), unequal = ratio != null && ratio < MIN_SIZE_RATIO;
    const ok = df.map((v, a) => !unequal && v >= MIN_SMALL_DF && dDf[a] >= MIN_SMALL_DF), t = beta.map((b, a) => b / se[a]);
    const qt = df.map((v, a) => (ok[a] ? dist.tInv(1 - (1 - level) / 2, v) : NaN));
    const out = {
      ok: true, method: 'CR2-score', centring: !!cent, ...(cent ? { centringDf: cent.T ? 'exact' : 'approximate' } : {}), cov: V, se, df, t: t.map((v, a) => (ok[a] ? v : null)),
      p: t.map((v, a) => (ok[a] ? dist.tTwoSided(v, df[a]) : null)),
      lower: beta.map((b, a) => (ok[a] ? Math.exp(b - qt[a] * se[a]) : null)), upper: beta.map((b, a) => (ok[a] ? Math.exp(b + qt[a] * se[a]) : null)),
      designDf: dDf, designEta: des.eta, sizeRatio: ratio, reason: ok.map((v) => (v ? null : unequal ? 'cluster-sizes-very-unequal' : 'too-few-effective-clusters')), warnings: [],
    };
    if (df.some((v, a) => ok[a] && Math.min(v, dDf[a]) < WARN_SMALL_DF)) out.warnings.push('few-effective-clusters');
    const Vi = spdInverse(V), eta = htzDf(Om, Bs, cov, beta.map((_, a) => unit(a)[0]), cent), d2 = eta - p + 1;
    if (!Vi) out.wald = { ok: false, reason: 'variance-singular' };
    else if (unequal) out.wald = { ok: false, reason: 'cluster-sizes-very-unequal', eta };
    else if (!(eta >= MIN_SMALL_DF) || !(d2 >= 1) || !(des.eta >= MIN_SMALL_DF)) out.wald = { ok: false, reason: 'too-few-effective-clusters', eta };
    else { const Q = quad(beta, Vi), F = (d2 / (eta * p)) * Q; out.wald = { ok: true, basis: 'HTZ', statistic: Q, eta, F, df1: p, df2: d2, p: dist.fSf(F, p, d2) }; }
    return out;
  }
  // The rule's algebra on given parts, for checks against clubSandwich in the linear case
  // (shares = X_g'X_g, cov = (X'X)^-1, sums = X_g'e_g): CR2 covariance, Bell-McCaffrey df per
  // coefficient, and HTZ eta, F and P for the contrast rows C (default all coefficients).
  function cr2Parts({ shares, cov, sums, beta, C = null }) {
    const p = cov.length, Bs = cr2Adjust(shares, cov);
    if (!Bs) return { ok: false, reason: 'cluster-leverage-one' };
    const V = zeros2(p);
    sums.forEach((sg, g) => { const d = mulVec(cov, mulVec(Bs[g], sg)); for (let a = 0; a < p; a++) for (let b = 0; b < p; b++) V[a][b] += d[a] * d[b]; });
    const rows = C || cov.map((_, a) => cov.map((__, b) => (a === b ? 1 : 0))), q = rows.length;
    const df = cov.map((_, a) => htzDf(shares, Bs, cov, [cov.map((__, b) => (a === b ? 1 : 0))])), eta = htzDf(shares, Bs, cov, rows);
    const cb = rows.map((r) => r.reduce((t, v, b) => t + v * beta[b], 0)), CV = mm(mm(rows, V), tp(rows)), Q = quad(cb, spdInverse(CV));
    const d2 = eta - q + 1, F = (d2 / (eta * q)) * Q;
    return { ok: true, cov: V, df, eta, Q, F, df1: q, df2: d2, p: dist.fSf(F, q, d2) };
  }
  // ------------------------------------------------------------------ simultaneous (max-t) contrasts
  // Few clusters, 3+ groups: simultaneous intervals and single-step adjusted P for the contrasts
  // of the group levels (Hothorn, Bretz and Westfall 2008; Dunnett 1955 for each against a
  // control, Tukey-type for all pairs), on the cluster.small CR2-type covariance. Level 0 is the
  // reference (log HR 0); level t is the coefficient terms[t - 1]. A contrast i vs j is
  // beta_i - beta_j, its SE sqrt(c'Vc), its own Bell-McCaffrey df (htzDf) and design df (designDf
  // parts) gated as the single contrasts (below MIN_SMALL_DF: the family is refused,
  // 'too-few-effective-clusters'). The family's t vector is taken as multivariate t with the
  // correlation of C V C' on one df. The rule (QUESTIONS.md 19 November, "Cox few clusters: max-t
  // df rule", two advisers from test/maxt-sim.*): 'hybrid': when the smallest per-contrast df or
  // design df is MAXT_MIN_DF (8) or more, max-t on that smallest df (method 'max-t'); below it,
  // Bonferroni over the contrasts, each on its own df (method 'bonferroni'): max-t on the smallest
  // df reached 0.085 family-wise at 4 groups on 12 vials, Bonferroni at most 0.054. Warnings:
  // 'few-effective-clusters' below 8 df, 'very-few-effective-clusters' below 4 (single contrasts
  // there run at about 0.06). dfRule 'min', 'eta' and 'own' (each without the switch) are kept
  // for the simulation only. maxt = createMaxT (maxt.mjs); the integral is seeded quasi-Monte
  // Carlo (Genz and Bretz), its error reported (pAdjustedError, criticalError).
  function clusterMaxT(fit, { family = 'control', control = 0, terms = null, level = null, dfRule = 'hybrid', maxt = null, abseps = 1e-5, seed = 20261119, intervals = true } = {}) {
    if (intervals && (!maxt || typeof maxt.maxtQuantile !== 'function')) bad('clusterMaxT needs the max-t functions (loadMaxT in maxt.mjs)');
    if (!fit || !fit.ok || !state.has(fit)) bad('clusterMaxT needs a fitted Cox model');
    if (!fit.cluster) return { ok: false, reason: 'no-cluster' };
    const sm = fit.cluster.small;
    if (!sm.ok) return { ok: false, reason: sm.reason };
    if (sm.sizeRatio != null && sm.sizeRatio < MIN_SIZE_RATIO) return { ok: false, reason: 'cluster-sizes-very-unequal' };
    const S = state.get(fit), beta = fit.coefficients, p = beta.length, lvl = level == null ? fit.level : level;
    const idx = terms == null ? beta.map((_, a) => a) : terms;
    if (!Array.isArray(idx) || idx.length < 1 || idx.some((a) => !Number.isInteger(a) || a < 0 || a >= p) || new Set(idx).size !== idx.length) bad('clusterMaxT: terms are distinct coefficient indices');
    if (family !== 'control' && family !== 'pairs') bad("clusterMaxT: family is 'control' or 'pairs'");
    if (!['hybrid', 'min', 'eta', 'own'].includes(dfRule)) bad("clusterMaxT: dfRule is 'hybrid' (the rule), or 'min', 'eta' or 'own' (simulation only)");
    const k = idx.length + 1;
    if (!Number.isInteger(control) || control < 0 || control >= k) bad('clusterMaxT: control is a level index (0 = reference)');
    if (!(lvl > 0.5 && lvl < 1)) bad('clusterMaxT: level is between 0.5 and 1');
    const pairs = [];
    if (family === 'control') { for (let i = 0; i < k; i++) if (i !== control) pairs.push([i, control]); }
    else for (let j = 0; j < k; j++) for (let i = j + 1; i < k; i++) pairs.push([i, j]);
    const row = ([i, j]) => { const c = zeros(p); if (i > 0) c[idx[i - 1]] += 1; if (j > 0) c[idx[j - 1]] -= 1; return c; };
    const C = pairs.map(row), V = sm.cov, groups = [...split(S.cluster, S.n).values()];
    const Om = clusterShares(S, beta, groups), cent = S.centring ? clusterCentring(S, beta, groups) : null, Bs = cr2Adjust(Om, fit.cov, cent && cent.A);
    if (!Bs) return { ok: false, reason: 'cluster-leverage-one' };
    const des = designDf(S, groups, p, true).parts;
    const est = C.map((c) => c.reduce((t, v, a) => t + v * beta[a], 0)), se = C.map((c) => Math.sqrt(quad(c, V)));
    const df = C.map((c) => htzDf(Om, Bs, fit.cov, [c], cent)), dDf = C.map((c) => (des ? htzDf(des.Om, des.Bs, des.cov, [c], des.cent) : 0));
    const t = est.map((e, r) => e / se[r]);
    const smallest = Math.min(...df, ...dDf), bonf = dfRule === 'hybrid' && smallest < MAXT_MIN_DF;
    const base = { family, control, levels: pairs, method: bonf ? 'bonferroni' : 'max-t', covariance: 'CR2-score', dfRule, level: lvl, smallestDf: smallest };
    const rowsOut = (extra) => pairs.map((pr, r) => ({ levels: pr, estimate: est[r], hr: Math.exp(est[r]), se: se[r], df: df[r], designDf: dDf[r], ...extra(r) }));
    if (df.some((v, r) => !(v >= MIN_SMALL_DF && dDf[r] >= MIN_SMALL_DF)))
      return { ok: false, reason: 'too-few-effective-clusters', ...base, rows: rowsOut(() => ({})) };
    const basis = idx.map((a) => beta1(p, a));
    const eta = htzDf(Om, Bs, fit.cov, basis, cent), dEta = des ? htzDf(des.Om, des.Bs, des.cov, basis, des.cent) : 0;
    if (dfRule === 'eta' && !(eta >= MIN_SMALL_DF && dEta >= MIN_SMALL_DF)) return { ok: false, reason: 'too-few-effective-clusters', ...base, eta, designEta: dEta, rows: rowsOut(() => ({})) };
    const joint = bonf ? null : dfRule === 'min' || dfRule === 'hybrid' ? smallest : dfRule === 'eta' ? Math.min(eta, dEta) : null;
    const CV = mm(mm(C, V), tp(C)), corr = CV.map((r, a) => r.map((v, b) => (a === b ? 1 : v / (se[a] * se[b]))));
    // intervals: false gives the family's parts only (t, df, correlation; no integral), as the simulation uses
    if (!intervals) return { ok: true, ...base, df: joint, eta, designEta: dEta, corr, rows: rowsOut((r) => ({ t: t[r], jointDf: joint ?? df[r] })) };
    const warnings = smallest < WARN_SMALL_DF ? ['few-effective-clusters'] : [];
    if (smallest < 4) warnings.push('very-few-effective-clusters');
    if (bonf) { // Bonferroni: each contrast on its own df at 1 - (1 - level) / (2 m); exact, no integral
      const m = pairs.length;
      const rows = rowsOut((r) => {
        const c = dist.tInv(1 - (1 - lvl) / (2 * m), df[r]), pr = dist.tTwoSided(t[r], df[r]);
        return { t: t[r], p: pr, jointDf: df[r], pAdjusted: Math.min(1, m * pr), pAdjustedError: 0, critical: c, criticalError: 0,
          lower: Math.exp(est[r] - c * se[r]), upper: Math.exp(est[r] + c * se[r]) };
      });
      return { ok: true, ...base, df: null, eta, designEta: dEta, corr, rows, warnings, seed: null };
    }
    const opt = { abseps, seed }, crit = new Map();
    const q = (d) => { if (!crit.has(d)) crit.set(d, maxt.maxtQuantile(lvl, corr, d, 2, opt)); return crit.get(d); };
    const rows = rowsOut((r) => {
      const d = joint ?? df[r], c = q(d), a = maxt.maxtCdf(Math.abs(t[r]), corr, d, 2, opt);
      const ok = Number.isFinite(c.value) && c.converged && Number.isFinite(a.value) && a.error <= 1e-4; // limits to 1e-3 in t units, P to 1e-4
      return {
        t: t[r], p: dist.tTwoSided(t[r], df[r]), jointDf: d,
        pAdjusted: ok ? Math.min(1, Math.max(0, 1 - a.value)) : null, pAdjustedError: ok ? a.error : null,
        critical: ok ? c.value : null, criticalError: ok ? c.error : null,
        lower: ok ? Math.exp(est[r] - c.value * se[r]) : null, upper: ok ? Math.exp(est[r] + c.value * se[r]) : null,
      };
    });
    if (rows.some((r) => r.pAdjusted == null)) return { ok: false, reason: 'integration-failed', ...base, rows };
    return { ok: true, ...base, df: joint, eta, designEta: dEta, corr, rows, warnings, seed };
  }
  // ------------------------------------------------------------------ fallback ladder
  // The 16 November ladder (pipeline/tally-v1/QUESTIONS.md) for Cox, with the rung after Firth
  // (QUESTIONS.md 19 November "rung after Firth"; spec-staging/stage-6.md TA-G6-3z):
  // (1) the planned model; (2) after 'monotone-likelihood' or 'not-converged', Firth with Breslow ties
  // (Heinze and Schemper 2001 as published, and as coxphf; `tiesChanged` when Efron was planned and
  // death times are tied); (3) when Firth is refused (weights, offset, strata, cluster or robust) or
  // fails, the score test at beta = 0 with the planned ties, weights, offset and strata (as coxph's
  // score with init = 0), or, with a cluster role, the robust score test (as coxph's rscore; refused
  // below 5 clusters or with more columns than clusters - 1). Rung 3 needs no fit and gives a P only:
  // the joint test of all columns, with the sign of the score per column as information. Data
  // refusals ('no-events', 'rank-lost', 'overflow') end the ladder: no rung can help.
  const LADDER_ENTRY = new Set(['monotone-likelihood', 'not-converged']);
  const firthRefused = (S) => !!(S.weights || S.offset || S.strata || S.cluster);
  function scoreTest(data, { ties = 'efron', robust = false } = {}) {
    const { data: d2 } = withRole(data, robust);
    const S = prepareCox(d2, ties, false), { p } = S, b0 = zeros(p);
    const method = S.cluster ? 'robust-score-at-zero' : 'score-at-zero', base = { method, ties, df: p, joint: p > 1 };
    if (S.nEvents === 0) return { ok: false, reason: 'no-events', ...base };
    const ev = evaluate(S, b0);
    if (!ev.valid) return { ok: false, reason: 'overflow', ...base };
    const lost = rankLost(S, ev.I);
    if (lost) return { ok: false, reason: 'rank-lost', columns: lost, ...base };
    const direction = ev.U.map((u) => Math.sign(u)), info = { direction, directionInformation: true };
    if (!S.cluster) {
      const V0 = spdInverse(ev.I);
      if (!V0) return { ok: false, reason: 'rank-lost', columns: S.names, ...base };
      return { ok: true, ...base, ...chi2(quad(ev.U, V0), p), U: ev.U, ...info };
    }
    const s0 = clusterSums(S, scoreResiduals(S, b0)), G = s0.length;
    if (G < MIN_CLUSTERS) return { ok: false, reason: 'too-few-clusters', G, minimum: MIN_CLUSTERS, ...base };
    if (p > G - 1) return { ok: false, reason: 'more-coefficients-than-clusters', G, ...base };
    const D = zeros2(p), u0 = zeros(p);
    for (const s of s0) for (let a = 0; a < p; a++) { u0[a] += s[a]; for (let b = 0; b < p; b++) D[a][b] += s[a] * s[b]; }
    const Di = spdInverse(D);
    if (!Di) return { ok: false, reason: 'variance-singular', G, ...base };
    return { ok: true, ...base, G, ...chi2(quad(u0, Di), p), U: u0, ...info };
  }
  function coxLadder(data, { ties = 'efron', level = 0.95, robust = false } = {}) {
    const steps = [], planned = cox(data, { ties, level, robust });
    if (planned.ok) return { ok: true, rung: 'planned', fit: planned, test: null, steps };
    if (!LADDER_ENTRY.has(planned.reason)) return { ok: false, rung: null, reason: planned.reason, fit: planned, steps };
    steps.push({ rung: 'planned', reason: planned.reason, diverging: planned.diverging ?? null });
    const roles = data.weights != null || data.offset != null || data.strata != null || data.cluster != null || robust;
    let firth = null;
    if (roles) steps.push({ rung: 'firth', reason: 'firth-not-available' });
    else {
      firth = cox(data, { firth: true, ties: 'breslow', level });
      if (!firth.ok) { steps.push({ rung: 'firth', reason: firth.reason }); firth = null; }
    }
    if (firth) {
      const S = state.get(firth), times = S.stop.filter((_, i) => S.event[i]);
      const out = { ok: true, rung: 'firth', fit: firth, test: null, steps, tiesPlanned: ties, tiesChanged: ties === 'efron' && new Set(times).size < times.length };
      if (firth.p.some(Number.isNaN)) {
        // a profile refit failed: the estimate and limits stay; one column takes its P from rung 3
        // (the same null hypothesis, another method: P and interval may disagree); several keep NaN
        const sc = scoreTest(data, { ties: 'breslow' });
        out.scoreTest = sc;
        if (firth.p.length === 1 && sc.ok) Object.assign(out, { p: [sc.p], pSource: ['score-at-zero'], pMethodDiffers: true });
      }
      return out;
    }
    const sc = scoreTest(data, { ties, robust });
    if (!sc.ok) return { ok: false, rung: null, reason: sc.reason, steps: [...steps, { rung: 'score-test', reason: sc.reason }] };
    return { ok: true, rung: 'score-test', fit: null, test: sc, effect: null, effectReason: 'no-finite-estimate', steps };
  }

  // ------------------------------------------------------------------ profile likelihood
  // Limits where twice the drop of the profile log partial likelihood equals the chi-squared(1)
  // cutoff (Venzon and Moolgavkar 1988), found by a bracketed search outwards from the Wald limit.
  // A side that does not close within 64 Wald half-widths (the search bound) is open (Infinity on
  // the coefficient scale), never a Wald limit; a side whose refit fails is NaN with `lowerFailed`
  // or `upperFailed` ("not computed"), never called open. The likelihood assumes independent rows: with a cluster role the
  // reported interval is `cluster.scaled`, and these limits are information.
  function profile(fit, { which = null, level = fit.level } = {}) {
    const S = state.get(fit); if (!S) bad('profile: not a fit from this module');
    const z = zOf(level), cut = z * z, idx = which ? which.map((name) => { const a = S.names.indexOf(name); if (a < 0) bad('profile: no column named ' + name); return a; }) : S.names.map((_, a) => a);
    return idx.map((a) => {
      const free = S.names.map((_, c) => c).filter((c) => c !== a);
      let warm = fit.coefficients.slice();
      const drop = (v) => { const b = warm.slice(); b[a] = v; const m = maximise(S, b, free); if (!m.ok) return NaN; warm = m.beta; return 2 * (fit.logLik - m.ev.ll) - cut; };
      const side = (sign) => {
        const half = z * fit.se[a]; let lo = fit.coefficients[a], flo = -cut, hi = NaN, fhi = NaN;
        warm = fit.coefficients.slice();
        for (let mult = 1; mult <= 64; mult *= 2) { const v = fit.coefficients[a] + sign * half * mult, f = drop(v); if (f > 0) { hi = v; fhi = f; break; } if (Number.isNaN(f)) return { value: NaN, open: false, failed: true }; lo = v; flo = f; }
        if (!(fhi > 0)) return { value: sign * Infinity, open: true, failed: false };
        for (let i = 0; i < 200 && Math.abs(hi - lo) > 1e-11 * (1 + Math.abs(lo)); i++) { // Illinois false position
          const v = (lo * fhi - hi * flo) / (fhi - flo), f = drop(v);
          if (Number.isNaN(f)) return { value: NaN, open: false, failed: true };
          if (f > 0) { hi = v; fhi = f; flo /= 2; } else { lo = v; flo = f; fhi /= 2; }
          if (Math.abs(f) < 1e-12) { lo = hi = v; break; }
        }
        return { value: (lo + hi) / 2, open: false, failed: false };
      };
      const lower = side(-1), upper = side(1);
      warm = fit.coefficients.slice();
      const b0 = warm.slice(); b0[a] = 0; const null1 = maximise(S, b0, free);
      return {
        name: S.names[a], level, lower: lower.value, upper: upper.value, hrLower: Math.exp(lower.value), hrUpper: Math.exp(upper.value),
        lowerOpen: lower.open, upperOpen: upper.open, lowerFailed: lower.failed, upperFailed: upper.failed, lr: null1.ok ? chi2(Math.max(0, 2 * (fit.logLik - null1.ev.ll)), 1) : null,
        // The profile likelihood treats rows as independent: with a cluster column its limits and LR test ignore the clustering.
        information: Boolean(fit.cluster), ...(fit.cluster ? { basis: 'ignores-clustering' } : {}),
      };
    });
  }

  // ------------------------------------------------------------------ proportional hazards
  // g(t) at the event times. 'identity': t. 'log': log t. 'rank': mid-rank of t among the end times
  // of all rows, all strata together. 'km': 1 - S(t-), the Kaplan-Meier estimate of all rows
  // together just before t. The test does not change when g is shifted or rescaled.
  function timeTransform(S, transform) {
    if (typeof transform === 'function') return transform;
    if (transform === 'identity') return (t) => t;
    if (transform === 'log') return (t) => Math.log(t);
    const all = Array.from({ length: S.n }, (_, i) => i), map = new Map();
    if (transform === 'rank') {
      const sorted = all.map((i) => S.stop[i]).sort((a, b) => a - b);
      for (let i = 0; i < sorted.length;) { let j = i; while (j < sorted.length && sorted[j] === sorted[i]) j++; map.set(sorted[i], (i + 1 + j) / 2); i = j; }
    } else if (transform === 'km') {
      const c = kmCurve(all, S, 1.96); let before = 1;
      c.time.forEach((t, k) => { map.set(t, 1 - before); before = c.survival[k]; });
    } else bad("zph: transform must be 'km', 'rank', 'identity', 'log' or a function");
    return (t) => map.get(t);
  }
  // `terms` ({ name: [column, ...] }) tests the columns of one term together (as cox.zph terms = TRUE,
  // for example the dummy columns of one factor); columns in no term are terms of their own.
  // Case weights enter the score and information as in the fit; the km transform is unweighted (as R).
  function zphTerms(S, terms) {
    if (terms == null) return null;
    if (typeof terms !== 'object' || Array.isArray(terms)) bad('zph: terms must be an object of column-name lists');
    const owner = new Map();
    for (const [name, list] of Object.entries(terms)) {
      if (!Array.isArray(list) || list.length === 0) bad('zph: term ' + name + ' must list its columns');
      for (const c of list) {
        const a = S.names.indexOf(c);
        if (a < 0) bad('zph: term ' + name + ' names an unknown column ' + c);
        if (owner.has(a)) bad('zph: column ' + c + ' is in two terms');
        owner.set(a, name);
      }
    }
    const out = [], seen = new Set();
    S.names.forEach((c, a) => {
      const name = owner.get(a);
      if (name == null) out.push({ name: c, columns: [a] });
      else if (!seen.has(name)) { seen.add(name); out.push({ name, columns: terms[name].map((x) => S.names.indexOf(x)) }); }
    });
    return out;
  }
  function zph(fit, { transform = 'km', terms = null } = {}) {
    const S = state.get(fit); if (!S) bad('zph: not a fit from this module');
    if (S.firth) bad('zph: not checked with Firth fits');
    const g0 = timeTransform(S, transform), { p } = S, termList = zphTerms(S, terms);
    // g(t) is centred at its mean over the event times before the sums: the test does not change with a constant added
    // to g (the score is 0 at the estimate), but Igg - Igb V Ibg loses its digits when g is large beside its spread.
    let gSum = 0, gN = 0; for (const plan of S.plans) for (const step of plan.steps) { const v = g0(step.t); if (Number.isFinite(v)) { gSum += v; gN++; } }
    const gMean = gN ? gSum / gN : 0, g = (t) => g0(t) - gMean;
    const Ug = zeros(p), Ibg = zeros2(p), Igg = zeros2(p), sch = { time: [], row: [], residuals: [] };
    evaluate(S, fit.coefficients, (plan, step, u, It) => {
      const gt = g(step.t); if (!Number.isFinite(gt)) bad('zph: the time transform is not a number at time ' + step.t);
      for (let a = 0; a < p; a++) { Ug[a] += gt * u[a]; for (let b = 0; b < p; b++) { Ibg[a][b] += gt * It[a][b]; Igg[a][b] += gt * gt * It[a][b]; } }
      const wt = (i) => (S.weights ? S.weights[i] : 1), wd = step.deaths.reduce((s, i) => s + wt(i), 0), mbar = zeros(p); // the mean each tied death is compared with
      for (let a = 0; a < p; a++) mbar[a] = (step.deaths.reduce((s, i) => s + wt(i) * S.X[i][a], 0) - u[a]) / wd;
      for (const i of step.deaths) { sch.time.push(step.t); sch.row.push(i); sch.residuals.push(S.X[i].map((x, a) => x - mbar[a])); }
    });
    // Score test of the columns in J of gamma, the others left out: U' (Igg - Igb V Ibg)^-1 U.
    const test = (J) => {
      const M = J.map((a) => J.map((b) => { let s = Igg[a][b]; for (let c = 0; c < p; c++) for (let e = 0; e < p; e++) s -= Ibg[c][a] * fit.cov[c][e] * Ibg[e][b]; return s; }));
      const Mi = spdInverse(M);
      return Mi ? chi2(quad(J.map((a) => Ug[a]), Mi), J.length) : { statistic: NaN, df: J.length, p: NaN, reason: 'variance-singular' };
    };
    const scaled = sch.residuals.map((r) => mulVec(fit.cov, r).map((v, a) => fit.coefficients[a] + S.nEvents * v)); // Grambsch and Therneau 1994: for the plot
    return {
      transform: typeof transform === 'function' ? 'function' : transform, method: 'score',
      table: S.names.map((name, a) => ({ name, ...test([a]) })), global: test(S.names.map((_, a) => a)),
      terms: termList ? termList.map((t) => ({ name: t.name, columns: t.columns.map((a) => S.names[a]), ...test(t.columns) })) : null,
      weighted: !!S.weights,
      schoenfeld: { ...sch, g: sch.time.map(g0), scaled },
    };
  }


  // ------------------------------------------------------------------ residuals
  // type: 'martingale', 'deviance', 'score', 'schoenfeld', 'dfbeta', 'dfbetas'. One value (or row
  // of p) per data row, except Schoenfeld: one row per death with its time, row and stratum.
  // dfbeta = score residual x model covariance, times the case weight (as R's default);
  // dfbetas divides by the model SE. Deviance: sign(M) sqrt(-2 (M + event log(event - M))).
  // `collapse` (one label per row, e.g. the subject id): rows summed per label, as residuals.coxph
  // (collapse =); result { labels, values } with labels sorted (numbers numerically, else as
  // strings). Deviance is then formed from the summed martingale and summed events. Not for Schoenfeld.
  function residuals(fit, { type = 'martingale', collapse = null } = {}) {
    const S = state.get(fit); if (!S) bad('residuals: not a fit from this module');
    if (S.firth) bad('residuals: not checked for Firth fits');
    if (collapse != null) {
      if (!Array.isArray(collapse) || collapse.length !== S.n || collapse.some((v) => v == null || (typeof v === 'number' && Number.isNaN(v)))) bad('residuals: collapse must have one label per row');
      if (type === 'schoenfeld') bad('residuals: collapse is not used with Schoenfeld residuals');
      const groups = split(collapse, S.n), labels = [...groups.keys()];
      if (labels.every((v) => typeof v === 'number')) labels.sort((a, b) => a - b); else if (labels.some((v) => typeof v === 'number')) bad('residuals: collapse labels must be all numbers or all strings'); else labels.sort();
      const base = residuals(fit, { type: type === 'deviance' ? 'martingale' : type });
      const values = labels.map((g) => {
        const rows = groups.get(g);
        if (Array.isArray(base[0])) return base[0].map((_, a) => rows.reduce((s, i) => s + base[i][a], 0));
        const m = rows.reduce((s, i) => s + base[i], 0);
        if (type !== 'deviance') return m;
        const d = rows.reduce((s, i) => s + S.event[i], 0);
        return Math.sign(m) * Math.sqrt(-2 * (m + (d > 0 ? d * Math.log((d - m) / d) : 0)));
      });
      return type === 'deviance' ? { labels, values, deviance: 'from_summed_martingale_and_events' } : { labels, values };
    }
    const core = residualCore(S, fit.coefficients), w = (i) => (S.weights ? S.weights[i] : 1);
    if (type === 'martingale') return core.M;
    if (type === 'deviance') return core.M.map((m, i) => Math.sign(m) * Math.sqrt(-2 * (m + (S.event[i] ? Math.log(1 - m) : 0))));
    if (type === 'score') return core.L;
    if (type === 'schoenfeld') return core.sch;
    if (type === 'dfbeta' || type === 'dfbetas') return core.L.map((row, i) => mulVec(fit.cov, row).map((v, a) => (w(i) * v) / (type === 'dfbetas' ? fit.se[a] : 1)));
    bad("residuals: type must be 'martingale', 'deviance', 'score', 'schoenfeld', 'dfbeta' or 'dfbetas'");
  }

  // ------------------------------------------------------------------ concordance
  // Harrell's C for the fitted linear predictor, as survival::concordance on a coxph fit: a pair is
  // comparable when one row dies at t while the other is in the risk set at t and does not die at
  // t (tied death times are not compared), within a stratum. Concordant when the row that died has
  // the higher predictor; a tie in the predictor counts one half. Pair weight w_i w_j.
  // SE: infinitesimal jackknife, var = sum_k (w_k dC/dw_k)^2 (unchanged when all weights are scaled, as R).
  // `cluster` (one label per row; default none, as R): the SE from the cluster sums of w_k dC/dw_k
  // (as concordance(fit, cluster = )); C itself does not change. Left out, the fit's own cluster
  // column (or id with robust) is used, as R; `cluster: false` gives the unclustered SE.
  function concordance(fit, { cluster } = {}) {
    const S = state.get(fit); if (!S) bad('concordance: not a fit from this module');
    if (cluster === undefined) cluster = S.cluster || null; // as R concordance(fit): the model's cluster (or id) by default
    else if (cluster === false) cluster = null;
    if (cluster != null && (!Array.isArray(cluster) || cluster.length !== S.n || cluster.some((v) => v == null || (typeof v === 'number' && Number.isNaN(v))))) bad('concordance: cluster must have one label per row');
    const { eta } = linear(S, fit.coefficients), w = (i) => (S.weights ? S.weights[i] : 1);
    const A = new Float64Array(S.n), N = new Float64Array(S.n);
    let conc = 0, disc = 0, tied = 0;
    for (const plan of S.plans) {
      const risk = new Set();
      for (const step of plan.steps) {
        for (const i of step.add) risk.add(i);
        for (const i of step.remove) risk.delete(i);
        const dead = new Set(step.deaths);
        for (const i of step.deaths) for (const j of risk) {
          if (dead.has(j)) continue;
          const ww = w(i) * w(j), d = eta[i] - eta[j], sc = d > 0 ? 1 : d < 0 ? 0 : 0.5;
          if (d > 0) conc += ww; else if (d < 0) disc += ww; else tied += ww;
          A[i] += w(j) * sc; A[j] += w(i) * sc; N[i] += w(j); N[j] += w(i);
        }
      }
    }
    const total = conc + disc + tied;
    if (!(total > 0)) return { ok: false, reason: 'no-comparable-pairs' };
    const C = (conc + tied / 2) / total;
    const infl = Array.from({ length: S.n }, (_, k) => w(k) * (A[k] - C * N[k]) / total);
    let v = 0;
    if (cluster) for (const rows of split(cluster, S.n).values()) { const g = rows.reduce((s, k) => s + infl[k], 0); v += g * g; }
    else for (const g of infl) v += g * g;
    return { ok: true, concordance: C, se: Math.sqrt(v), concordant: conc, discordant: disc, tiedPredictor: tied, comparable: total, variance: cluster ? 'infinitesimal-jackknife-cluster' : 'infinitesimal-jackknife', clusters: cluster ? split(cluster, S.n).size : null };
  }

  // ------------------------------------------------------------------ predicted curves
  // Cumulative hazard and survival for one covariate profile, per stratum, as survfit.coxph:
  // Efron fits use the Efron hazard increment sum_k mean(w)/phi_k, Breslow fits sum(w)/S0;
  // S = exp(-H). SE of H (Tsiatis): r_z sqrt(sum_k mean(w)/phi_k^2 + q' V q), with
  // q(t) = sum (z - mean_k) dH0. Limits on the log scale: S exp(-+ z SE), the upper capped at 1.
  // `x` gives every column (required: R's default reference sets 0/1 columns to 0, not to their
  // mean, so no default is offered); `offset` is required when the model has one. `baseline` is H0
  // at all columns 0 and offset 0. Rows of the curve: every distinct end time in the stratum; at-risk
  // and event counts are weighted. The SE uses the model covariance (R uses the robust one when the
  // fit is robust, which it makes by default for non-integer weights).
  // `interval`: 'log' (default, as R), 'log-log' (log(-log S) +- z SE/H; NaN where S is 0 or 1) or
  // 'plain' (S +- z S SE, clipped to [0, 1]). `variance`: 'model' (default) or 'robust' (the fit's
  // cluster covariance, as R survfit.coxph on a robust fit; refused when the fit has none).
  function survfit(fit, { x = null, offset = null, level = fit.level, interval = 'log', variance = 'model' } = {}) {
    const S = state.get(fit); if (!S) bad('survfit: not a fit from this module');
    if (S.firth) bad('survfit: not checked for Firth fits');
    if (interval !== 'log' && interval !== 'log-log' && interval !== 'plain') bad("survfit: interval must be 'log', 'log-log' or 'plain'");
    if (variance !== 'model' && variance !== 'robust') bad("survfit: variance must be 'model' or 'robust'");
    const V = variance === 'model' ? fit.cov : fit.cluster && fit.cluster.cov;
    if (!V) bad('survfit: robust variance needs a fit with a cluster column, id or robust: true (and at least 5 clusters)');
    const zq = zOf(level), { p } = S;
    if (!x || typeof x !== 'object') bad('survfit: x must give the covariate profile, one number per column');
    const zc = S.names.map((name, a) => {
      if (!Number.isFinite(x[name])) bad('survfit: x must give a number for column ' + name);
      return x[name] - S.mean[a];
    });
    if (S.offset && !Number.isFinite(offset)) bad('survfit: the model has an offset; give offset');
    if (!S.offset && offset != null) bad('survfit: the model has no offset; leave offset out');
    const lpZ = zc.reduce((s, v, a) => s + v * fit.coefficients[a], 0) + (S.offset ? offset : 0);
    const lpBase = -S.mean.reduce((s, v, a) => s + v * fit.coefficients[a], 0);
    const rz = Math.exp(lpZ), { rw } = linear(S, fit.coefficients), wt = (i) => (S.weights ? S.weights[i] : 1);
    const strataKeys = [...split(S.strata, S.n).keys()];
    const curves = S.plans.map((plan, si) => {
      let S0 = 0; const S1 = zeros(p), inc = new Map();
      for (const step of plan.steps) {
        for (const i of step.add) { S0 += rw[i]; for (let a = 0; a < p; a++) S1[a] += rw[i] * S.X[i][a]; }
        for (const i of step.remove) { S0 -= rw[i]; for (let a = 0; a < p; a++) S1[a] -= rw[i] * S.X[i][a]; }
        const d = step.deaths.length; let D0 = 0, wd = 0; const D1 = zeros(p);
        for (const i of step.deaths) { D0 += rw[i]; wd += wt(i); for (let a = 0; a < p; a++) D1[a] += rw[i] * S.X[i][a]; }
        const mw = wd / d; let dH = 0, dV = 0; const dq = zeros(p);
        for (let k = 0; k < d; k++) {
          const f = S.efron ? k / d : 0, phi = S0 - f * D0;
          dH += mw / phi; dV += mw / (phi * phi);
          for (let a = 0; a < p; a++) dq[a] += (zc[a] - (S1[a] - f * D1[a]) / phi) * mw / phi;
        }
        inc.set(step.t, { dH, dV, dq, d: wd });
      }
      // weighted number at risk at t: rows with end >= t, less rows with start >= t
      const rows = plan.rows, byStop = rows.slice().sort((a, b) => S.stop[a] - S.stop[b]);
      const byStart = S.start ? rows.slice().sort((a, b) => S.start[a] - S.start[b]) : [];
            const weightFrom = (sorted, key, t) => { let lo = 0, hi = sorted.length; while (lo < hi) { const m = (lo + hi) >> 1; if (key[sorted[m]] < t) lo = m + 1; else hi = m; } let s = 0; for (let k = lo; k < sorted.length; k++) s += wt(sorted[k]); return s; };
      const times = [...new Set(byStop.map((i) => S.stop[i]))];
      let H = 0, Vh = 0; const q = zeros(p);
      const out = { stratum: S.strata ? strataKeys[si] : null, time: [], atRisk: [], nEvents: [], cumhaz: [], survival: [], se: [], lower: [], upper: [], baseline: [] };
      for (const t of times) {
        const e = inc.get(t);
        if (e) { H += e.dH; Vh += e.dV; for (let a = 0; a < p; a++) q[a] += e.dq[a]; }
        const atRisk = weightFrom(byStop, S.stop, t) - (S.start ? weightFrom(byStart, S.start, t) : 0);
        const ch = rz * H, se = rz * Math.sqrt(Vh + quad(q, V)), surv = Math.exp(-ch);
        out.time.push(t); out.atRisk.push(atRisk); out.nEvents.push(e ? e.d : 0);
        out.cumhaz.push(ch); out.survival.push(surv); out.se.push(se); out.baseline.push(H * Math.exp(lpBase));
        if (interval === 'log') { out.lower.push(surv * Math.exp(-zq * se)); out.upper.push(Math.min(1, surv * Math.exp(zq * se))); }
        else if (interval === 'plain') { out.lower.push(Math.max(0, surv - zq * se * surv)); out.upper.push(Math.min(1, surv + zq * se * surv)); }
        else if (!(ch > 0) || !Number.isFinite(ch)) { out.lower.push(NaN); out.upper.push(NaN); }
        else { const l = Math.log(ch), h = zq * se / ch; out.lower.push(Math.exp(-Math.exp(l + h))); out.upper.push(Math.exp(-Math.exp(l - h))); }
      }
      return out;
    });
    if (S.strata) { // R orders strata by sorted level
      const num = curves.every((c) => typeof c.stratum === 'number');
      curves.sort((u, v) => (num ? u.stratum - v.stratum : String(u.stratum) < String(v.stratum) ? -1 : String(u.stratum) > String(v.stratum) ? 1 : 0));
    }
    return { level, interval, hazard: S.efron ? 'efron' : 'breslow', variance, curves };
  }

  // Baseline cumulative hazard, as R basehaz: per stratum, at every distinct end time, the
  // Breslow (Aalen) or Efron estimate at all columns 0 (`centered: false`, the default here; R's
  // default is TRUE), or (`centered: true`) at R's reference point fit$means: the weighted column
  // mean, except that a column holding only 0 and 1 is set to 0 (survival 3.x), so a binary column
  // is not centred at its sample mean. `x` with `centered: true` gives another point. With an
  // offset, both use the weighted mean offset, as R basehaz. Returns { time, hazard, stratum } rows
  // flattened in stratum order (sorted labels, as R), `at` and `offset`, the point used.
  function basehaz(fit, { centered = false, x = null } = {}) {
    const S = state.get(fit); if (!S) bad('basehaz: not a fit from this module');
    let at = x;
    if (at == null) {
      at = {};
      const w = (i) => (S.weights ? S.weights[i] : 1), W = S.X.reduce((t, _, i) => t + w(i), 0);
      S.names.forEach((name, a) => { at[name] = centered && !S.binary[a] ? S.mean[a] + S.X.reduce((t, row, i) => t + w(i) * row[a], 0) / W : 0; });
    }
    else if (!centered) bad('basehaz: x is only used with centered: true');
    if (S.firth) bad('basehaz: not checked for Firth fits');
    const off = S.offset ? S.offset.reduce((t, v, i) => t + (S.weights ? S.weights[i] : 1) * v, 0) / (S.weights ? S.weights.reduce((t, v) => t + v, 0) : S.n) : null;
    const sf = survfit(fit, { x: at, offset: off });
    const out = { time: [], hazard: [], stratum: [] };
    for (const c of sf.curves) c.time.forEach((t, k) => { out.time.push(t); out.hazard.push(c.cumhaz[k]); out.stratum.push(c.stratum); });
    return { centered, at, offset: off, hazard: sf.hazard, ...out };
  }

  // ------------------------------------------------------------------ row 12.1 reporting set
  // Median follow-up by the reverse Kaplan-Meier (Schemper and Smith 1996): censorings are the
  // events and deaths the censorings; median and log(-log) limits per group, as km.
  function followUp(data, { level = 0.95 } = {}) {
    const R = readRows(data, 'followUp'), z = zOf(level), Rr = { ...R, event: R.event.map((e) => 1 - e) };
    const groups = [];
    for (const [group, rows] of split(R.group, R.n)) {
      const c = kmCurve(rows, Rr, z);
      groups.push({ group: R.group ? group : null, n: c.n, median: c.median, lower: c.medianLower, upper: c.medianUpper });
    }
    return { level, method: 'reverse-kaplan-meier', groups };
  }
  // Ratio of median survival times, first group (order of first appearance) over the second, with
  // limits that assume exponential survival in each group: log ratio SE sqrt(1/d1 + 1/d2), d the
  // deaths (as Prism's ratio of medians; Machin and Gardner). Information beside the hazard ratio.
  // `bootstrap: { B = 2000, seed = 1 }` adds `bootstrap`: percentile limits from B resamples drawn
  // within each group (the group sizes kept), Tally's seeded generator (resampling/rng.mjs, stream
  // 0, below(n) per draw, group 1 then group 2), the (B + 1)p-th ordered ratio interpolated on the
  // normal quantile scale (Davison and Hinkley 1997, eq. 5.8; the bootstrap module's rule). A
  // resample whose median is not reached counts as beyond follow-up: ratio Infinity (first group)
  // or 0 (second); a limit that lands there is open. When both are not reached the ratio has no
  // value and the limits are refused (`median-not-reached-in-resamples`, with the count).
  // `bootstrap: { resamples }` uses given resamples (lists of row indices from 0) instead of drawing,
  // to reproduce another program's draws. Information, like the exponential limits.
  function medianRatio(data, { level = 0.95, bootstrap = null } = {}) {
    const k = km(data, { level }), z = zOf(level);
    if (k.groups.length !== 2) return { ok: false, reason: k.groups.length < 2 ? 'one-group' : 'more-than-two-groups' };
    const [a, b] = k.groups;
    if (a.median == null || b.median == null) return { ok: false, reason: 'median-not-reached', groups: [a.group, b.group] };
    const r = a.median / b.median, s = Math.sqrt(1 / a.events + 1 / b.events);
    const out = { ok: true, groups: [a.group, b.group], medians: [a.median, b.median], events: [a.events, b.events], level,
      ratio: r, lower: r * Math.exp(-z * s), upper: r * Math.exp(z * s), method: 'exponential', information: true };
    if (bootstrap != null) out.bootstrap = bootRatio(readRows(data, 'medianRatio'), bootstrap, level);
    return out;
  }
  function bootRatio(R, opt, level) {
    if (typeof opt !== 'object' || Array.isArray(opt)) bad('medianRatio: bootstrap must be an object');
    for (const key of Object.keys(opt)) if (!['B', 'seed', 'resamples'].includes(key)) bad('medianRatio: unknown bootstrap option ' + key);
    if (opt.resamples != null && (opt.B != null || opt.seed != null)) bad('medianRatio: give resamples or B and seed, not both');
    if (R.stop.some((t) => !(t > 0))) bad('medianRatio: bootstrap needs every time above 0');
    const groups = [...split(R.group, R.n).values()], z = 0;
    let draws, seed = null, B;
    if (opt.resamples != null) {
      if (!Array.isArray(opt.resamples) || opt.resamples.length < 2) bad('medianRatio: resamples must be a list of at least 2 resamples');
      draws = opt.resamples.map((ix) => {
        if (!Array.isArray(ix) || !ix.length || !ix.every((i) => Number.isInteger(i) && i >= 0 && i < R.n)) bad('medianRatio: each resample must list row indices from 0');
        return ix;
      });
      B = draws.length;
    } else {
      B = opt.B ?? 2000; seed = opt.seed ?? 1;
      if (!Number.isInteger(B) || B < 2 || B > 1e6) bad('medianRatio: B must be a whole number from 2 to 1000000');
      const rng = createRng(seed);
      draws = Array.from({ length: B }, () => groups.flatMap((rows) => rows.map(() => rows[rng.below(rows.length)])));
    }
    const ratios = draws.map((ix) => {
      const m = groups.map((rows) => { const set = new Set(rows); return kmCurve(ix.filter((i) => set.has(i)), R, z).median; });
      return m[0] == null && m[1] == null ? NaN : m[0] == null ? Infinity : m[1] == null ? 0 : m[0] / m[1];
    });
    const base = { method: 'percentile', B, seed, generator: seed == null ? 'given' : GENERATOR, level, information: true, ratios,
      infinite: ratios.filter((v) => v === Infinity).length, zero: ratios.filter((v) => v === 0).length };
    const undef = ratios.filter(Number.isNaN).length;
    if (undef) return { ok: false, reason: 'median-not-reached-in-resamples', undefined: undef, ...base };
    const t = ratios.slice().sort((x, y) => x - y), alpha = (1 - level) / 2;
    const q = (p) => {
      const rk = (B + 1) * p, j = Math.floor(rk); // j-th ordered value, from 1
      if (j < 1) return { value: t[0], extreme: true };
      if (j >= B) return { value: t[B - 1], extreme: true };
      if (j === rk || t[j - 1] === t[j]) return { value: t[j - 1], extreme: false };
      const q0 = dist.normInv(j / (B + 1)), q1 = dist.normInv((j + 1) / (B + 1));
      return { value: t[j - 1] + (dist.normInv(p) - q0) / (q1 - q0) * (t[j] - t[j - 1]), extreme: false };
    };
    const lo = q(alpha), hi = q(1 - alpha);
    return { ok: true, ...base, lower: lo.value, upper: hi.value, extreme: lo.extreme || hi.extreme,
      open: { lower: lo.value === 0, upper: hi.value === Infinity } };
  }

  // ------------------------------------------------------------------ per-transfer entry (TA-G6-4, row 12.5)
  // { vials: [{ vial, group, n, transfers: [{ time, dead, censored, carried, reason }] }] } becomes one
  // row per animal: deaths at the transfer time (event 1), censorings at that time with the entry's
  // reason, and animals alive after the last transfer censored then with reason 'end-of-study'.
  // `carried` (optional) must equal the animals moved on alive. `table` shows the conversion.
  function fromTransfers({ vials } = {}) {
    if (!Array.isArray(vials) || vials.length === 0) bad('fromTransfers: vials must be a non-empty list');
    const count = (v, what) => { if (!Number.isInteger(v) || v < 0) bad('fromTransfers: ' + what + ' must be a whole number, 0 or more'); return v; };
    const rows = { time: [], event: [], group: [], cluster: [], reason: [] }, table = [];
    const push = (t, e, v, why, k) => { for (let j = 0; j < k; j++) { rows.time.push(t); rows.event.push(e); rows.group.push(v.group ?? null); rows.cluster.push(v.vial); rows.reason.push(why); } };
    const ids = new Set();
    for (const v of vials) {
      if (v == null || v.vial == null) bad('fromTransfers: each vial needs a label');
      if (ids.has(v.vial)) bad('fromTransfers: vial ' + v.vial + ' is entered twice');
      ids.add(v.vial);
      let alive = count(v.n, 'n of vial ' + v.vial), last = -Infinity;
      if (!Array.isArray(v.transfers) || v.transfers.length === 0) bad('fromTransfers: vial ' + v.vial + ' has no transfers');
      for (const t of v.transfers) {
        if (!Number.isFinite(t.time) || t.time <= last || t.time <= 0) bad('fromTransfers: transfer times of vial ' + v.vial + ' must be positive and increasing');
        last = t.time;
        const dead = count(t.dead ?? 0, 'dead'), cens = count(t.censored ?? 0, 'censored');
        if (dead + cens > alive) bad('fromTransfers: vial ' + v.vial + ' at time ' + t.time + ': more dead and censored than alive');
        const carried = alive - dead - cens;
        if (t.carried != null && t.carried !== carried) bad('fromTransfers: vial ' + v.vial + ' at time ' + t.time + ': carried ' + t.carried + ' but ' + carried + ' are left');
        table.push({ vial: v.vial, group: v.group ?? null, time: t.time, aliveBefore: alive, dead, censored: cens, carried });
        push(t.time, 1, v, null, dead); push(t.time, 0, v, t.reason ?? null, cens);
        alive = carried;
      }
      push(last, 0, v, 'end-of-study', alive);
      if (alive > 0) table[table.length - 1].endCensored = alive;
    }
    const deaths = rows.event.reduce((s, e) => s + e, 0);
    return { rows, table, totals: { animals: rows.time.length, deaths, censored: rows.time.length - deaths } };
  }

  // ------------------------------------------------------------------ G6 warnings (TA-G6-5)
  // Codes: 'censoring-reason-missing' (censored rows with no reason; `rows` lists them),
  // 'experiments-pooled' (data.experiment has more than one level and some stratum, or the whole
  // data set when there are no strata, holds rows of two experiments).
  function warnings(data) {
    const R = readRows(data, 'warnings'), out = [];
    const reason = data.reason ?? null;
    if (reason != null && (!Array.isArray(reason) || reason.length !== R.n)) bad('warnings: reason must have one value per row');
    const missing = [];
    for (let i = 0; i < R.n; i++) if (!R.event[i] && (reason == null || reason[i] == null || reason[i] === '')) missing.push(i);
    if (missing.length) out.push({ code: 'censoring-reason-missing', rows: missing });
    const ex = data.experiment ?? null;
    if (ex != null) {
      if (!Array.isArray(ex) || ex.length !== R.n) bad('warnings: experiment must have one value per row');
      const levels = [...new Set(ex)];
      // stratified by experiment only when no stratum holds rows of two experiments
      const seen = new Map();
      const pooled = levels.length > 1 && (!R.strata || ex.some((e, i) => { const k = R.strata[i]; if (!seen.has(k)) seen.set(k, e); return seen.get(k) !== e; }));
      if (pooled) out.push({ code: 'experiments-pooled', levels });
    }
    return out;
  }

  return Object.freeze({ km, logrank, cox, coxLadder, scoreTest, profile, zph, residuals, concordance, survfit, basehaz, followUp, medianRatio, fromTransfers, warnings, cr2Parts, clusterMaxT });
}
