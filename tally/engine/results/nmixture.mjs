// Tally engine, results: the binomial N-mixture model (catalogue row 18.18), Poisson abundance with constant lambda and
// constant detection p, by maximum likelihood.
// MIT, Copyright (c) 2026 Daniel Brady. Clean-room, from Royle (2004) Biometrics 60:108-115 (the likelihood); formulas only.
//   Site i with counts y_it on the visits made (null for a visit not made):
//     L_i = sum_{N = max_t y_it}^{K} Poisson(N; lambda) prod_t Binomial(y_it; N, p),
//   the sum truncated at K, by default the largest count + 200 (option K, a whole number at least the largest count, at
//   most 1e5). Sites with the same counts are grouped (the likelihood is the same). log lambda and logit p are fitted by BFGS
//   with the analytic gradient (d/d log lambda = sum_i (E[N | y_i] - lambda); d/d logit p = sum_i (Y_i - T_i p E[N | y_i]))
//   from several starts (./mlkit.mjs; convergence stated in the result); standard errors from the Hessian (central
//   differences of the gradient), by the delta method; intervals on the log and logit scales, back-transformed.
//   After the fit the Poisson mass above K at the estimated lambda must be below 1e-8, else the call is refused (K_too_small)
//   with a suggested K. The abundance is labelled relative (Barker et al. 2018: N-mixture abundance is not identifiable from
//   counts alone without strong assumptions); no fit check (randomised quantile residuals, c-hat) is made.
// createNMixture({ dist }).nMixture({ counts }, { K, level })
// Refusals { ok: false, analysis: 'n_mixture', reason }: counts_missing, row_not_a_list, rows_differ_in_length,
// counts_not_whole_numbers, values_too_large (a count above 1e5), too_large (sites over 1e5, or the sum over distinct sites of (K - lowest + 1) x (visits + 1) over 2e7, or the sum of (K - lowest + 1) over 5e5),
// no_counts, all_zero, bad_K, K_too_small, not_converged, bad_level.
import { refuse, isList, fin, plain, lgamma, lchoose } from './sbkit.mjs';
import { minimise, covariance, expit, CONVERGENCE } from './mlkit.mjs';

const ID = 'n_mixture', MAX_SITES = 1e5, MAX_COUNT = 1e5, MAX_WORK = 2e7, MAX_EVAL = 5e5, K_EXTRA = 200;
const missing = v => v === null || v === undefined || (typeof v === 'number' && Number.isNaN(v));

export function createNMixture({ dist }) {
  function nMixture(input, options = {}) {
    const q = plain(input) ? input : isList(input) ? { counts: input } : {}, o = plain(options) ? options : {};
    const level = o.level === undefined || o.level === null ? 0.95 : o.level;
    if (!fin(level) || level <= 0 || level >= 1) return refuse(ID, 'bad_level');
    if (o.K !== undefined && o.K !== null && (!Number.isInteger(o.K) || o.K < 1 || o.K > MAX_COUNT)) return refuse(ID, 'bad_K');
    const Y = q.counts;
    if (!isList(Y) || !Y.length) return refuse(ID, 'counts_missing');
    if (Y.length > MAX_SITES) return refuse(ID, 'too_large', { sites: Y.length, max: MAX_SITES });
    if (!Array.from(Y).every(isList)) return refuse(ID, 'row_not_a_list');
    const S = Y.length, J = Y[0].length;
    if (!J) return refuse(ID, 'counts_missing');
    const groups = new Map();
    let ymaxAll = 0, total = 0, visits = 0, sitesUsed = 0;
    for (let i = 0; i < S; i++) {
      const r = Y[i]; if (r.length !== J) return refuse(ID, 'rows_differ_in_length', { row: i + 1 });
      const ys = [];
      for (let j = 0; j < J; j++) {
        const v = r[j];
        if (missing(v)) continue;
        if (!Number.isInteger(v) || v < 0) return refuse(ID, 'counts_not_whole_numbers', { row: i + 1 });
        if (v > MAX_COUNT) return refuse(ID, 'values_too_large', { row: i + 1 });
        ys.push(v);
      }
      if (!ys.length) continue;
      ys.sort((a, b) => a - b);
      const key = ys.join(','), g = groups.get(key);
      if (g) g.w++; else groups.set(key, { ys, w: 1 });
      sitesUsed++; visits += ys.length; for (const v of ys) total += v;
      if (ys[ys.length - 1] > ymaxAll) ymaxAll = ys[ys.length - 1];
    }
    if (!sitesUsed) return refuse(ID, 'no_counts');
    if (!total) return refuse(ID, 'all_zero');
    const K = o.K === undefined || o.K === null ? ymaxAll + K_EXTRA : o.K;
    if (K < ymaxAll) return refuse(ID, 'bad_K', { min: ymaxAll });
    // work: each group's table costs (K - lowest + 1) x (visits + 1) log-choose terms (code review of batch 9)
    let work = 0, perEval = 0;
    for (const g of groups.values()) { const span = K - g.ys[g.ys.length - 1] + 1; work += span * (g.ys.length + 1); perEval += span; }
    if (work > MAX_WORK) return refuse(ID, 'too_large', { work, max: MAX_WORK });
    // every likelihood evaluation sums over N for each group, and the fit makes many: a second cap (code review of batch 9, round 2)
    if (perEval > MAX_EVAL) return refuse(ID, 'too_large', { work: perEval, max: MAX_EVAL });
    // per group: weight, visits T, sum Y, lowest N, and C[N] = sum_t log choose(N, y_t) + -log N! for N = lowest..K
    const G = [];
    for (const g of groups.values()) {
      const lo = g.ys[g.ys.length - 1], C = new Float64Array(K - lo + 1);
      for (let N = lo; N <= K; N++) { let s = -lgamma(N + 1); for (const y of g.ys) s += lchoose(N, y); C[N - lo] = s; }
      G.push({ w: g.w, T: g.ys.length, Ys: g.ys.reduce((a, b) => a + b, 0), lo, C });
    }
    const run = (x, wantGrad) => {
      const lam = Math.exp(x[0]), p = expit(x[1]), llam = x[0], lp = Math.log(p), l1p = Math.log1p(-p);
      let ll = 0, g0 = 0, g1 = 0;
      for (const g of G) {
        let mx = -Infinity;
        const n = g.C.length, a = new Float64Array(n);
        for (let k = 0; k < n; k++) { const N = g.lo + k; a[k] = N * llam + g.C[k] + (g.T * N - g.Ys) * l1p; if (a[k] > mx) mx = a[k]; }
        let s = 0, sN = 0;
        for (let k = 0; k < n; k++) { const e = Math.exp(a[k] - mx); s += e; sN += e * (g.lo + k); }
        ll += g.w * (mx + Math.log(s) - lam + g.Ys * lp);
        if (wantGrad) { const EN = sN / s; g0 += g.w * (EN - lam); g1 += g.w * (g.Ys - g.T * p * EN); }
      }
      return wantGrad ? [-g0, -g1] : -ll;
    };
    const f = x => (Math.abs(x[0]) < 30 && Math.abs(x[1]) < 30 ? run(x, false) : Infinity), gr = x => run(x, true);
    const ybar = total / visits;
    const starts = [[Math.log(ybar / 0.5 + 0.1), 0], [Math.log(ybar / 0.2 + 0.1), -1.4], [Math.log(ybar / 0.8 + 0.1), 1.4], [Math.log(ybar + 0.1), 2.5]]
      .map(([a, b]) => [Math.min(a, Math.log(K)), b]);
    const M = minimise(f, starts, { grad: gr });
    if (!M.converged) return refuse(ID, 'not_converged', { starts: M.starts });
    const lam = Math.exp(M.x[0]), p = expit(M.x[1]);
    // Poisson mass above K at lambda (terms fall once N > lambda)
    if (lam >= K) return refuse(ID, 'K_too_small', { suggestedK: Math.ceil(lam + 10 * Math.sqrt(lam) + 50) });
    let tail = 0;
    for (let N = K + 1, t = 1; N < K + 1e6 && t > 1e-30; N++) { t = Math.exp(-lam + N * Math.log(lam) - lgamma(N + 1)); tail += t; }
    if (tail > 1e-8) return refuse(ID, 'K_too_small', { tail, suggestedK: Math.ceil(lam + 10 * Math.sqrt(lam) + 50) });
    const V = covariance(f, M.x, gr), z = -dist.normInv((1 - level) / 2);
    const seL = V && V[0][0] > 0 ? Math.sqrt(V[0][0]) : null, seP = V && V[1][1] > 0 ? Math.sqrt(V[1][1]) : null;
    const logLik = -M.value;
    return { ok: true, sites: sitesUsed, visits, K, level,
      lambda: { estimate: lam, se: seL === null ? null : seL * lam, interval: seL === null ? null : [Math.exp(M.x[0] - z * seL), Math.exp(M.x[0] + z * seL)] },
      p: { estimate: p, se: seP === null ? null : seP * p * (1 - p), interval: seP === null ? null : [expit(M.x[1] - z * seP), expit(M.x[1] + z * seP)] },
      totalAbundance: { estimate: lam * sitesUsed, se: seL === null ? null : seL * lam * sitesUsed },
      label: 'relative_abundance', caution: 'N-mixture estimates depend on the Poisson and binomial assumptions; no fit check was made',
      logLik, parametersCount: 2, aic: -2 * logLik + 4, tailAboveK: tail,
      convergence: { ...M.starts, rule: CONVERGENCE }, warnings: [...(V ? [] : ['standard_errors_unavailable']), ...(p < 0.3 ? ['low_detection'] : [])] };
  }
  return { nMixture };
}
