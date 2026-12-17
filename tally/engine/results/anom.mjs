// Tally engine, results: analysis of means (ANOM, catalogue row 5.19, batch 19).
// MIT, Copyright (c) 2026 Daniel Brady. Clean-room, from Ott (1967, Industrial Quality Control 24:101-109), Nelson (1982,
// J Qual Technol 14:40-44; 1983, J Qual Technol 15:40-44, exact critical values) and Nelson, Wludyka and Copeland (2005, The
// Analysis of Means, chapters 2 to 4).
//
//   createAnom({ dist, mvt }).anom(groups, { alpha })                   groups: [{ name, values }], 2 to 10, 1+ values each, N - k >= 1
//   createAnom({ dist, mvt }).anomProportions(groups, { alpha })        groups: [{ name, n, events }], 2 to 10
// Means: grand mean m = sum(n_i ybar_i) / N, s = pooled SD with df = N - k. Each group's distance from m is
// (ybar_i - m) / (s sqrt((N - n_i) / (N n_i))); these k statistics are multivariate t with df N - k and correlation
// rho_ij = -sqrt(n_i n_j / ((N - n_i)(N - n_j))) (-1 / (k - 1) when sizes are equal). The exact h solves
// P(max_i |T_i| <= h) = 1 - alpha (Nelson 1982, 1983), here by the Genz and Bretz quasi-Monte Carlo integral (tally_mvt
// maxt_quantile, fixed seed, so the same data give the same h; hError is its error estimate); k = 2: h = t_{1 - alpha/2, df}
// exactly. Decision lines m +- h s sqrt((N - n_i) / (N n_i)); a mean outside is 'above' or 'below'. pOverall = P(max |T|
// >= the largest observed |T_i|), the one test of all groups at once.
// Proportions: pbar = sum(events) / sum(n), the same lines with s sqrt(.) replaced by sqrt(pbar (1 - pbar) (N - n_i) / (N
// n_i)) and df infinite (normal approximation); check normal_approximation is 'doubtful' when any n_i pbar or n_i (1 - pbar)
// is below 5 (Nelson et al. 2005, section 4.2).
// Rounding: the pooled sum of squares counts as zero by zerotest.mjs ssIsZero (groups of 0.1, 0.1 and 0.3 - 0.2 refused as
// no_spread, never lines). Work cap: at most 10 groups (one quasi-Monte Carlo root, about 2 s at 10 groups), 1e6 values, alpha >= 1e-4 (below); groups[].nearLine marks |T| within hError of h, where the call above or below is not certain.
// Refusals { ok: false, analysis, reason }: two_groups_needed, too_many_groups, (sbkit numbers() reasons with group),
// too_few_values, too_large, bad_alpha, no_residual_df, no_spread, bad_count, all_or_none, critical_value_not_found, too_much_work.
import { refuse, numbers, plain, isList, sum, mean } from './sbkit.mjs';
import { ssIsZero } from './zerotest.mjs';

const MAX_K = 10;
// Time caps (fix round 1, 9 Dec 2026). A finite df costs a chi-square quantile per quasi-Monte Carlo point, dearer as df
// grows: 10 groups took about 2 s at df 2000 but 6.5 s at df 1e6. So with 3+ groups:
//   df above DF_EXACT_MAX: the normal limit (df = Infinity). The t critical value lies in [h_z, h_z + B],
//   B = 1.25 (z^3 + z) / (4 df), z = z_{1 - alpha / (2k)} (the first Cornish-Fisher term at the Bonferroni bound, at or
//   above h; sb19.test.mjs checks B against exact quadrature, worst ratio 1.005 before the factor 1.25). h = h_z + B / 2,
//   hError = QMC error + B / 2, normalLimitBound = B, hMethod 'multivariate_normal_qmc_large_df'; pOverall likewise, from
//   the shift at the observed largest |T| times a bound on the density of max |Z| (2k phi). At DF_EXACT_MAX, B / 2 is
//   below the QMC's own h error for 10 groups (tested); with fewer groups and alpha near 0.5 the QMC error can be smaller
//   (2e-6 at 3 groups), so B / 2 (at most 1.5e-4 there) is what hError then reports.
//   alpha below ALPHA_MIN: refused too_much_work before the integral (the QMC resolves a probability of about 1e-5 at
//   best, tally_mvt.mjs header; 10 groups at alpha 1e-9 ran 4 s and then failed).
const DF_EXACT_MAX = 1e4;
const ALPHA_MIN = 1e-4;   // manager fix 2026-12-09: at 1e-5 some df <= 1e4 cases ran 3.5-4 s or refused late (round 2 code review)
export function createAnom({ dist, mvt }) {
  const bound = (z, k, df) => 1.25 * (z ** 3 + z) / (4 * df);
  // h and the overall P for the sizes n and df (Infinity for proportions)
  function critical(n, df, alpha, tmax) {
    const k = n.length, N = sum(n);
    if (k === 2) {
      const h = Math.abs(dist.tInv(alpha / 2, df));
      return { h, hError: 0, hMethod: 't_quantile', pOverall: dist.tTwoSided(tmax, df), pError: 0 };
    }
    const normal = Number.isFinite(df) && df > DF_EXACT_MAX, dfUse = normal ? Infinity : df;
    const a = n.map(v => Math.sqrt(v / (N - v)));
    const R = n.map((_, i) => n.map((__, j) => (i === j ? 1 : -a[i] * a[j])));
    const opt = k <= 5 ? { abseps: 1e-5, maxpts: 4e5 } : k <= 7 ? { abseps: 1e-5, maxpts: 2e5 } : { abseps: 1e-5, maxpts: 1.2e5 };   // k 8-10: 1.2e5 keeps the slowest case under 3 s (manager fix 2026-12-09); hError reports the cost
    const q = mvt.maxt_quantile(1 - alpha, R, dfUse, 2, opt);
    const c = mvt.maxt_cdf(tmax, R, dfUse, 2, opt);
    const p = Math.min(1, Math.max(0, 1 - c.value));
    if (!normal) return { h: q.value, hError: q.error, hMethod: 'multivariate_t_qmc', pOverall: p, pError: c.error, correlation: R };
    const B = bound(-dist.normInv(alpha / (2 * k)), k, df), Bp = bound(tmax, k, df);
    const x = Math.max(0, tmax - Bp), dP = Math.min(1, Bp * 2 * k * Math.exp(-x * x / 2) / Math.sqrt(2 * Math.PI));
    return { h: q.value + B / 2, hError: q.error + B / 2, hMethod: 'multivariate_normal_qmc_large_df', normalLimitBound: B,
      pOverall: Math.min(1, p + dP / 2), pError: c.error + dP / 2, correlation: R };
  }
  const readAlpha = o => { const a = o.alpha === undefined ? 0.05 : o.alpha; return typeof a === 'number' && a > 0 && a < 0.5 ? a : null; };
  function chart(ID, names, n, centre, sig, df, alpha, means) {
    const N = sum(n), sc = n.map(v => sig * Math.sqrt((N - v) / (N * v)));
    const T = means.map((m, i) => (m - centre) / sc[i]);
    let tmax = 0; for (const t of T) tmax = Math.max(tmax, Math.abs(t));
    if (n.length > 2 && alpha < ALPHA_MIN) return refuse(ID, 'too_much_work', { alphaMin: ALPHA_MIN });
    const C = critical(n, df, alpha, tmax);
    if (!Number.isFinite(C.h)) return refuse(ID, 'critical_value_not_found');
    const groups = names.map((name, i) => {
      const lo = centre - C.h * sc[i], up = centre + C.h * sc[i];
      return { name, n: n[i], mean: means[i], statistic: T[i], lower: lo, upper: up, signal: means[i] > up ? 'above' : means[i] < lo ? 'below' : 'within', nearLine: Math.abs(Math.abs(T[i]) - C.h) <= C.hError };
    });
    return { h: C.h, hError: C.hError, hMethod: C.hMethod, ...(C.normalLimitBound !== undefined ? { normalLimitBound: C.normalLimitBound } : {}), pOverall: C.pOverall, pError: C.pError, groups };
  }
  function readGroups(ID, input) {
    const g = plain(input) && isList(input.groups) ? input.groups : input;
    if (!isList(g) || g.length < 2) return refuse(ID, 'two_groups_needed');
    if (g.length > MAX_K) return refuse(ID, 'too_many_groups');
    return Array.from(g);
  }
  function anom(input, options = {}) {
    const ID = 'anom', o = plain(options) ? options : {};
    const alpha = readAlpha(o); if (alpha === null) return refuse(ID, 'bad_alpha');
    const g = readGroups(ID, input); if (g.ok === false) return g;
    const G = []; let total = 0;
    for (const [k, x] of g.entries()) {
      const r = numbers(plain(x) ? x.values : x, { min: 1 });
      if (r.reason) return refuse(ID, r.reason, { group: k });
      total += r.values.length; if (total > 1e6) return refuse(ID, 'too_large');
      G.push({ name: plain(x) && x.name !== undefined ? String(x.name) : String(k + 1), values: r.values });
    }
    const k = G.length, n = G.map(x => x.values.length), N = sum(n), df = N - k;
    if (df < 1) return refuse(ID, 'no_residual_df');
    const means = G.map(x => mean(x.values));
    let ss = 0; G.forEach((x, i) => { for (const v of x.values) ss += (v - means[i]) ** 2; });
    if (ssIsZero(ss, G.flatMap(x => x.values))) return refuse(ID, 'no_spread');
    const s = Math.sqrt(ss / df), centre = sum(means.map((m, i) => m * n[i])) / N;
    const c = chart(ID, G.map(x => x.name), n, centre, s, df, alpha, means);
    if (c.ok === false) return c;
    return { ok: true, analysis: ID, method: 'nelson_exact_anom', alpha, centre, sdPooled: s, df, equalSizes: n.every(v => v === n[0]), ...c };
  }
  function anomProportions(input, options = {}) {
    const ID = 'anom_proportions', o = plain(options) ? options : {};
    const alpha = readAlpha(o); if (alpha === null) return refuse(ID, 'bad_alpha');
    const g = readGroups(ID, input); if (g.ok === false) return g;
    const names = [], n = [], x = [];
    for (const [k, r] of g.entries()) {
      if (!plain(r)) return refuse(ID, 'bad_count', { group: k });
      const ni = r.n, ei = r.events;
      if (!Number.isInteger(ni) || !Number.isInteger(ei) || ni < 1 || ei < 0 || ei > ni || ni > 1e9) return refuse(ID, 'bad_count', { group: k });
      names.push(r.name !== undefined ? String(r.name) : String(k + 1)); n.push(ni); x.push(ei);
    }
    const N = sum(n), pbar = sum(x) / N;
    if (pbar === 0 || pbar === 1) return refuse(ID, 'all_or_none');
    const p = x.map((e, i) => e / n[i]);
    const c = chart(ID, names, n, pbar, Math.sqrt(pbar * (1 - pbar)), Infinity, alpha, p);
    if (c.ok === false) return c;
    const doubtful = n.some(v => v * pbar < 5 || v * (1 - pbar) < 5);
    return { ok: true, analysis: ID, method: 'nelson_exact_anom_normal_approximation', alpha, centre: pbar, df: null,
      equalSizes: n.every(v => v === n[0]), ...c, groups: c.groups.map(r => ({ ...r, lower: Math.max(0, r.lower), upper: Math.min(1, r.upper), linesCut: r.lower < 0 || r.upper > 1 })),
      checks: [{ id: 'normal_approximation', outcome: doubtful ? 'doubtful' : 'met', rule: 'n_pbar_and_n_1_minus_pbar_at_least_5', switchesTest: false }] };
  }
  return { anom, anomProportions };
}
