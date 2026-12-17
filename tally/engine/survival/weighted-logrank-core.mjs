// The weighted log-rank score vector and its covariance, shared by the weighted log-rank tests (catalogue 12.7,
// weighted-logrank.mjs) and the log-rank test for trend (12.6, logrank-trend.mjs). Notes: docs/jobs/partly-finish/g/NOTES.md.
//
// At each distinct event time t_i of a stratum, with n_i rows at risk (n_ij in group j), d_i deaths (d_ij in group j)
// and weight w_i:
//   U_j  = sum_i w_i (d_ij - d_i n_ij / n_i)
//   V_jk = sum_i w_i^2 d_i (n_i - d_i) / (n_i - 1) (n_ij / n_i) (delta_jk - n_ik / n_i)     (nothing from a time with n_i = 1)
// summed over strata, the weights worked out inside each stratum (Tarone and Ware 1977; Harrington and Fleming 1982;
// Klein and Moeschberger 2003, section 7.3).
//
// Weights w_i:
//   'logrank'             1                                                   (Mantel 1966; Peto and Peto 1972)
//   'gehan-breslow'       n_i                                                 (Gehan 1965; Breslow 1970)
//   'tarone-ware'         sqrt(n_i)                                           (Tarone and Ware 1977)
//   'peto-prentice'       S~(t_i) = prod over t_j <= t_i of 1 - d_j/(n_j + 1) (Peto and Peto 1972; Prentice 1978)
//   'modified-peto'       S~(t_i) n_i / (n_i + 1)                             (Andersen et al. 1982)
//   'fleming-harrington'  S(t_i-)^rho (1 - S(t_i-))^gamma, S the pooled Kaplan-Meier just before t_i; rho 1, gamma 0
//                         unless given (Harrington and Fleming 1982)
//
// Times that differ only by floating-point fuzz are made one time first (adjustTimes).
// Nothing here throws on bad data: read() and weightOf() return { ok: false, analysis, reason }.

export const WEIGHTS = Object.freeze(['logrank', 'gehan-breslow', 'tarone-ware', 'peto-prentice', 'modified-peto', 'fleming-harrington']);
export const CONVENTIONS = Object.freeze({
  variance: 'hypergeometric, with the factor (n - d)/(n - 1) for tied event times; summed over strata',
  weights: "one weight per event time, worked out inside each stratum: logrank 1; gehan-breslow n; tarone-ware sqrt(n); peto-prentice S~(t) = product of 1 - d/(n + 1) up to and including t; modified-peto S~(t) n/(n + 1); fleming-harrington S(t-)^rho (1 - S(t-))^gamma with the pooled Kaplan-Meier just before t",
  ties: 'two neighbouring distinct times are one time when they differ by no more than 1.5e-8, or by no more than 1.5e-8 of the mean size of the distinct times (floating-point fuzz, such as 0.1 + 0.2 against 0.3): the rule of R survival, applied to the whole data set before strata are split; the result then warns near_equal_times_treated_as_tied and gives nearEqualTimes (distinct times removed) and largestGapTied (the widest gap tied: with very large or offset times, such as raw timestamps, clearly different times can be tied)',
  rows: 'every row is taken as an independent subject; a row with a missing value is refused, never dropped',
});

// Which times are the same time. Written from R's documentation of the behaviour (help page of survival::aeqSurv: "The
// rule for equality is identical to that used by the all.equal routine. Pairs of values that are within round off error
// of each other are replaced by the smaller value", tolerance sqrt(.Machine$double.eps); vignette "tiedtimes"; help page
// of all.equal) and matched value for value against aeqSurv's output on 400 probe data sets
// (docs/jobs/partly-finish/g/logrank-refs-3-ties.R): sort the distinct times; two neighbours are tied when their gap is
// at most TIE, or at most TIE times the mean absolute distinct time; a run of tied neighbours takes its smallest value.
// Returns the times, how many distinct times were removed and the widest gap that was tied.
const TIE = Math.sqrt(Number.EPSILON);
export function adjustTimes(time) {
  const y = [...new Set(time)].sort((a, b) => a - b);
  let mean = 0; for (const v of y) mean += Math.abs(v) / y.length;
  const to = new Map(); let anchor = y[0], nearEqualTimes = 0, largestGapTied = 0;
  for (let i = 0; i < y.length; i++) {
    if (i > 0) { const gap = y[i] - y[i - 1]; if (gap <= TIE || gap / mean <= TIE) { nearEqualTimes++; largestGapTied = Math.max(largestGapTied, gap); } else anchor = y[i]; }
    to.set(y[i], anchor);
  }
  return { time: nearEqualTimes ? time.map((t) => to.get(t)) : time, nearEqualTimes, largestGapTied };
}
const missing = (v) => v == null || v === '' || (typeof v === 'number' && Number.isNaN(v));

// The weight choice: { ok: true, weights, rho, gamma } or a refusal. rho and gamma are null unless Fleming-Harrington.
export function weightOf(analysis, { weights = 'logrank', rho: rho0, gamma: gamma0 } = {}) {
  const rho = rho0 === null ? undefined : rho0, gamma = gamma0 === null ? undefined : gamma0; // null is not given
  const no = (reason) => ({ ok: false, analysis, reason });
  if (!WEIGHTS.includes(weights)) return no('unknown_weights');
  if (weights !== 'fleming-harrington') return rho === undefined && gamma === undefined ? { ok: true, weights, rho: null, gamma: null } : no('rho_gamma_only_for_fleming_harrington');
  const r = rho === undefined ? 1 : rho, g = gamma === undefined ? 0 : gamma;
  const fine = (v) => typeof v === 'number' && Number.isFinite(v) && v >= 0;
  if (!fine(r) || !fine(g)) return no('rho_gamma_not_valid');
  return { ok: true, weights, rho: r, gamma: g };
}

// Reads and checks the columns: { ok: true, n, time (near-equal times made equal), nearEqualTimes, event, group, strata,
// cluster, levels } or a refusal.
// levels are the group labels in order of first appearance.
export function read(analysis, data) {
  const no = (reason) => ({ ok: false, analysis, reason });
  if (!data || typeof data !== 'object' || Array.isArray(data)) return no('data_missing');
  const { time, event, group } = data;
  const strata = data.strata ?? null, cluster = data.cluster ?? null, start = data.start ?? null;
  if (!Array.isArray(time)) return no('time_missing');
  if (!Array.isArray(event)) return no('event_missing');
  if (!Array.isArray(group)) return no('group_missing');
  const n = time.length;
  for (const c of [event, group, strata, cluster, start]) if (c !== null && (!Array.isArray(c) || c.length !== n)) return no('columns_differ_in_length');
  if (n < 2) return no('too_few_rows');
  if (start !== null) return no('delayed_entry_not_supported');
  for (const c of [time, event, group, strata, cluster]) if (c !== null) for (let i = 0; i < n; i++) if (missing(c[i])) return no('missing_value');
  // labels: text, numbers or true/false, one kind per column (1 and '1' would otherwise be two groups)
  for (const c of [group, strata, cluster]) if (c !== null) {
    const kind = typeof c[0];
    for (let i = 0; i < n; i++) { const k = typeof c[i]; if ((k !== 'string' && k !== 'number' && k !== 'boolean') || (k === 'number' && !Number.isFinite(c[i]))) return no('label_not_text_or_number'); if (k !== kind) return no('mixed_label_types'); }
  }
  for (let i = 0; i < n; i++) if (typeof time[i] !== 'number' || !Number.isFinite(time[i])) return no('time_not_a_number');
  const ev = new Array(n);
  for (let i = 0; i < n; i++) { const e = event[i]; if (e === 1 || e === true) ev[i] = 1; else if (e === 0 || e === false) ev[i] = 0; else return no('event_not_0_or_1'); }
  const levels = [...new Set(group)];
  if (levels.length < 2) return no('one_group');
  if (!ev.includes(1)) return no('no_events');
  const adjusted = adjustTimes(time);
  return { ok: true, n, time: adjusted.time, nearEqualTimes: adjusted.nearEqualTimes, largestGapTied: adjusted.largestGapTied, event: ev, group, strata, cluster, levels };
}

// The warnings of a result: rows that share a cluster (with the cluster count), and near-equal times taken as tied.
export function warningsOf(R, S) {
  const warnings = [], nClusters = R.cluster ? new Set(R.cluster).size : undefined;
  if (nClusters !== undefined && nClusters < R.n) warnings.push('rows_within_clusters_treated_as_independent');
  if (S.nearEqualTimes > 0) warnings.push('near_equal_times_treated_as_tied');
  return { nClusters, warnings };
}

// U (length K) and V (K by K) for the groups in the order `levels`, with per-group counts.
export function scoreVector(R, levels, W) {
  const K = levels.length, index = new Map(levels.map((g, j) => [g, j])), gi = R.group.map((g) => index.get(g));
  const N = new Array(K).fill(0), O = new Array(K).fill(0), E = new Array(K).fill(0), U = new Array(K).fill(0);
  const V = Array.from({ length: K }, () => new Array(K).fill(0));
  for (let i = 0; i < R.n; i++) N[gi[i]]++;
  const strata = new Map();
  for (let i = 0; i < R.n; i++) { const s = R.strata ? R.strata[i] : 0; if (!strata.has(s)) strata.set(s, []); strata.get(s).push(i); }
  for (const rows of strata.values()) {
    rows.sort((a, b) => R.time[a] - R.time[b]);
    const nj = new Array(K).fill(0); for (const i of rows) nj[gi[i]]++;
    let n = rows.length, at = 0, km = 1, peto = 1;
    while (at < rows.length) {
      const t = R.time[rows[at]], dj = new Array(K).fill(0), leave = new Array(K).fill(0);
      let d = 0, gone = 0;
      for (; at < rows.length && R.time[rows[at]] === t; at++) { const i = rows[at]; leave[gi[i]]++; gone++; if (R.event[i]) { dj[gi[i]]++; d++; } }
      if (d > 0) {
        peto *= 1 - d / (n + 1);
        const w = W.weights === 'logrank' ? 1 : W.weights === 'gehan-breslow' ? n : W.weights === 'tarone-ware' ? Math.sqrt(n)
          : W.weights === 'peto-prentice' ? peto : W.weights === 'modified-peto' ? peto * n / (n + 1)
          : Math.pow(km, W.rho) * Math.pow(1 - km, W.gamma);
        for (let j = 0; j < K; j++) { const e = d * nj[j] / n; O[j] += dj[j]; E[j] += e; U[j] += w * (dj[j] - e); }
        if (n > 1) { const c = w * w * d * (n - d) / (n - 1); for (let j = 0; j < K; j++) for (let k = 0; k < K; k++) V[j][k] += c * (nj[j] / n) * ((j === k ? 1 : 0) - nj[k] / n); }
        km *= 1 - d / n;
      }
      for (let j = 0; j < K; j++) nj[j] -= leave[j];
      n -= gone;
    }
  }
  return { K, N, O, E, U, V, nStrata: strata.size, nearEqualTimes: R.nearEqualTimes, nEvents: O.reduce((s, v) => s + v, 0) };
}
