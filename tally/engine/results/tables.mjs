// Tally engine, results for yes/no and category tables: the numbers behind one result screen.
// MIT, Copyright (c) 2026 Daniel Brady. Clean-room, from the formulas cited beside each part.
// Same result-object contract as results.mjs (see README.md); no visible words, only keys and reason codes.
//
//   const T = await load();
//   T.fisher(groups, options)          // two groups, yes/no, exact (TA-G7-1)
//   T.chisq(groups, options)           // two or more groups, categories, Pearson chi-square (TA-G7-1)
//   T.mcnemar(groups, options)         // paired yes/no, exact (policy 5.2 paired)
//   T.cochranq(groups, options)        // one yes/no per individual per condition, three or more conditions
//   T.cmh(strata, options)             // 2 x 2 x K: Mantel-Haenszel odds ratio and CMH test
//   T.gcmh(strata, options)            // r x c x K: general association (Landis, Heyman and Koch 1978)
//   T.vanelteren3(strata, options)     // ordered values, K strata, two or more groups: row mean scores
//
// Unpaired and paired input: groups = [{ name, values }] with ONE value per experimental unit; group 1 is the
// comparison, the effect is group 2 against group 1 (as in results.mjs and the tester's analyse.js).
// A yes is 'yes', true or 1; a no is 'no', false or 0 (any other value is refused). Paired tests (mcnemar,
// cochranq) pair the groups by position; null, undefined or '' is a lost answer and the pair or set leaves.
// Stratified input: strata = [{ key, groups: [{ name, values }], missing?: [m1, m2, ...] }].
// options: { sesoi (odds ratio > 1, or share difference > 0 for mcnemar), missing: { counts, reason }, planned }.
// missing.counts: per group (for strata: per stratum in strata[i].missing); for mcnemar [pairsLost].
import { load as loadBoost } from '../distributions/module/tally_dist.mjs';
import * as ranks from '../ranks/index.mjs';
import { load as loadResults, pDisplay, resultClass } from './results.mjs';
import { placements } from './superiority.mjs';
import { cramersVInterval, cramersVCorrected } from './effectci.mjs';

const ALPHA = 0.05, LEVEL = 0.95;
const sum = a => a.reduce((s, v) => s + v, 0);
const refuse = (analysis, reason, extra = {}) => ({ ok: false, analysis, reason, ...extra });
const BIG = 1e300;

// 1 for a yes, 0 for a no, null for anything else (a lost or unreadable answer)
const bin = v => (v === 'yes' || v === true || v === 1 ? 1 : v === 'no' || v === false || v === 0 ? 0 : null);
const lost = v => v === null || v === undefined || v === '' || (typeof v === 'number' && Number.isNaN(v));
const isCount = v => Number.isInteger(v) && v >= 0;

// Policy 4.2 class from an interval that may have 0 or Infinity as an end (exact intervals): the ends are
// clamped so resultClass sees numbers. A NaN end is not computable.
function classOf(ci, kind, sesoi) {
  if (!ci) return 'not_computable';
  if (Number.isNaN(ci[0]) || Number.isNaN(ci[1])) return 'not_computable';
  const lo = Math.min(Math.max(ci[0], -BIG), BIG), hi = Math.min(Math.max(ci[1], -BIG), BIG);
  const fix = kind === 'ratio' ? [Math.max(lo, 1 / BIG), hi] : [lo, hi];
  return resultClass(fix, kind, sesoi);
}
const pClass = p => (p < ALPHA ? 'C0_difference' : 'C0_inconclusive'); // omnibus tests: no interval, no SESOI (policy 4.2)

// Interval for van Elteren's weighted probability of superiority (vanelteren3, two groups).
// theta_w = sum_k c_k theta_k, c_k = (m_k n_k / (N_k + 1)) / sum_j (m_j n_j / (N_j + 1)); theta_k = P(Y > X) + 0.5 P(tie) in
// stratum k (Y = group 2, X = group 1), strata independent, so Var(theta_w) = sum_k c_k^2 Var(theta_k).
// pairs = [{ y, x }] per stratum (strata with an empty group carry weight 0). Methods (README.md, "van Elteren interval"):
//   'strat_n5_bm' (default): the stratum-weighted form of superiority.mjs 'newcombe_5_bm'. Score interval solving
//     (t - theta_w)^2 = q^2 kappa V5(t), V5(t) = sum_k c_k^2 V_N5(t; m_k, n_k) (Newcombe 2006 method 5 variance at a common t),
//     kappa = max(1, V_BM / V5(theta_w)), V_BM = sum_k c_k^2 V_BM,k (Brunner and Munzel 2000 / DeLong placement variance per
//     stratum; a group of 1 takes its side's pooled placement variance, see below, or V_N5 at the stratum estimate when
//     there is nothing to pool), q the t quantile at the Satterthwaite df of V_BM
//     (at least 1). At estimate 0 or 1 or V_BM = 0: kappa = 1 and the normal quantile. Parts published; the combination is
//     Oscail's own, validated by the seeded simulation only.
//   'strat_n5_bm_z': the same with the normal quantile (simulation only).  'strat_n5': kappa = 1, normal quantile.  'strat_bm_t': theta_w +/- q sqrt(V_BM).  'strat_bm_logit': the same on the logit scale.
const vN5 = (t, m, n) => { const Ns = (m + n) / 2; return t * (1 - t) / (m * n) * (1 + (Ns - 1) * (1 - t) / (2 - t) + (Ns - 1) * t / (1 + t)); };
export const VE_METHODS = ['strat_n5_bm', 'strat_n5_bm_z', 'strat_n5', 'strat_bm_t', 'strat_bm_logit'];
export function vanElterenInterval(pairs, { level = 0.95, method = 'strat_n5_bm' } = {}, { tInv }) {
  const S = pairs.map(({ y, x }) => ({ m: y.length, n: x.length, w: y.length * x.length / (y.length + x.length + 1) })).filter(s => s.w > 0);
  const used = pairs.filter(({ y, x }) => y.length * x.length > 0), W = S.reduce((a, s) => a + s.w, 0);
  if (!(W > 0)) return { estimate: NaN, ci: null, level, method, reason: 'no_pairs' };
  const v1 = a => { const mu = a.reduce((s, v) => s + v, 0) / a.length; return a.reduce((s, v) => s + (v - mu) ** 2, 0) / (a.length - 1); };
  const parts = used.map(({ y, x }, i) => { const { py, px, estimate: th } = placements(y, x); return { c: S[i].w / W, m: y.length, n: x.length, th, py, px }; });
  // A group of 1 has no placement variance of its own. Its side's variance is pooled: within-stratum variances of that side's
  // placements from strata where it has 2 or more units, plus the spread of the single placements across the strata where it
  // has 1 (which also holds any difference between strata, so it errs wide). df of the pool: the sum of their df.
  const pool = side => {
    let ss = 0, df = 0; const ones = [];
    for (const p of parts) { const a = p[side]; if (a.length >= 2) { ss += (a.length - 1) * v1(a); df += a.length - 1; } else ones.push(a[0]); }
    if (ones.length >= 2) { ss += (ones.length - 1) * v1(ones); df += ones.length - 1; }
    return { s2: df > 0 ? ss / df : NaN, df };
  };
  const poolY = pool('py'), poolX = pool('px');
  let est = 0, vBM = 0, dfDen = 0, aPoolY = 0, aPoolX = 0;
  for (const p of parts) {
    const { c, m, n, th } = p;
    est += c * th;
    if (m < 2 && !(poolY.df > 0) || n < 2 && !(poolX.df > 0)) { vBM += c * c * vN5(th, m, n); continue; } // nothing to pool: N5 plug-in, no df part
    if (m >= 2) { const ay = c * c * v1(p.py) / m; vBM += ay; dfDen += ay * ay / (m - 1); } else { aPoolY += c * c * poolY.s2 / m; }
    if (n >= 2) { const ax = c * c * v1(p.px) / n; vBM += ax; dfDen += ax * ax / (n - 1); } else { aPoolX += c * c * poolX.s2 / n; }
  }
  vBM += aPoolY + aPoolX;
  if (aPoolY > 0) dfDen += aPoolY * aPoolY / poolY.df;
  if (aPoolX > 0) dfDen += aPoolX * aPoolX / poolX.df;
  // rounding in the weighted sum can step past 0 or 1 when every stratum is at that bound
  est = parts.every(p => p.th === 1) ? 1 : parts.every(p => p.th === 0) ? 0 : Math.min(1, Math.max(0, est));
  const out = { estimate: est, level, method }, a = (1 + level) / 2;
  if (!(est >= 0 && est <= 1)) return { ...out, ci: null, reason: 'not_computable' };
  const v5 = t => parts.reduce((s, p) => s + p.c * p.c * vN5(t, p.m, p.n), 0);
  const df = dfDen > 0 ? vBM * vBM / dfDen : Infinity, qT = vBM > 0 ? tInv(a, Math.max(df, 1)) : tInv(a, Infinity), qZ = tInv(a, Infinity);
  const score = (q, k) => {
    const f = t => (t - est) * (t - est) - q * q * k * v5(t);
    const root = (lo, hi) => { const flo = f(lo); for (let i = 0; i < 200 && Math.abs(hi - lo) > 1e-15; i++) { const mid = (lo + hi) / 2; if ((f(mid) > 0) === (flo > 0)) lo = mid; else hi = mid; } return (lo + hi) / 2; };
    return [est <= 0 ? 0 : root(0, est), est >= 1 ? 1 : root(1, est)];
  };
  const se = Math.sqrt(vBM), dfOut = vBM > 0 && Number.isFinite(df) ? { df } : {};
  if (method === 'strat_n5') return { ...out, ci: score(qZ, 1), se };
  if (method === 'strat_n5_bm' || method === 'strat_n5_bm_z') {
    const vh = v5(est), kappa = est > 0 && est < 1 && vh > 0 ? Math.max(1, vBM / vh) : 1;
    return { ...out, ci: score(method === 'strat_n5_bm' && est > 0 && est < 1 ? qT : qZ, kappa), se, kappa, ...dfOut };
  }
  if (!(vBM > 0)) return { ...out, ci: null, reason: 'no_placement_spread', se };
  if (method === 'strat_bm_t') return { ...out, ci: [est - qT * se, est + qT * se], se, ...dfOut };
  if (method === 'strat_bm_logit') {
    if (!(est > 0 && est < 1)) return { ...out, ci: null, reason: 'estimate_at_bound', se, ...dfOut };
    const L = Math.log(est / (1 - est)), sl = se / (est * (1 - est)), ex = l => 1 / (1 + Math.exp(-l));
    return { ...out, ci: [ex(L - qT * sl), ex(L + qT * sl)], se, ...dfOut };
  }
  throw new Error('unknown_method');
}

export function createTables({ B, R }) {
  const Z = B.norm_isf((1 - LEVEL) / 2);
  const tInvB = (p, df) => (df === Infinity || df > 1e7 ? B.norm_isf(1 - p) : B.t_isf(1 - p, df)); // upper quantile, p > 0.5

  // ---------- small numerical helpers ----------
  const wilson = (x, n, z = Z) => { // Wilson (1927) score interval
    const p = x / n, d = 1 + z * z / n, c = p + z * z / (2 * n), h = z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n));
    return [(c - h) / d, (c + h) / d];
  };
  // Newcombe (1998) method 10 for the difference of two independent shares p1 - p2 (hybrid score interval)
  function newcombe(x1, n1, x2, n2) {
    const p1 = x1 / n1, p2 = x2 / n2, [l1, u1] = wilson(x1, n1), [l2, u2] = wilson(x2, n2), d = p1 - p2;
    // kept inside -1..1: with shares of 0 and 1 the Wilson ends round to 1e-16 past the limit (4/4 against 0/1 gave 1.0000000000000002)
    return [Math.max(-1, d - Math.sqrt((p1 - l1) ** 2 + (u2 - p2) ** 2)), Math.min(1, d + Math.sqrt((u1 - p1) ** 2 + (p2 - l2) ** 2))];
  }
  // Newcombe (1998) method 10 for the difference of paired shares: table a (both yes), b (yes only in group 2),
  // c (yes only in group 1), d (both no); difference = (b - c) / n = share(group 2) - share(group 1).
  function newcombePaired(a, b, c, d) {
    const n = a + b + c + d, p1 = (a + b) / n, p2 = (a + c) / n, [l1, u1] = wilson(a + b, n), [l2, u2] = wilson(a + c, n), delta = p1 - p2;
    const A = (a + b) * (c + d) * (a + c) * (b + d), Cc = a * d - b * c;
    const C = Cc > n / 2 ? Cc - n / 2 : Cc >= 0 ? 0 : Cc; // continuity-corrected cross-product
    const phi = A > 0 ? C / Math.sqrt(A) : 0;
    return [delta - Math.sqrt((p1 - l1) ** 2 - 2 * phi * (p1 - l1) * (u2 - p2) + (u2 - p2) ** 2),
      delta + Math.sqrt((u1 - p1) ** 2 - 2 * phi * (u1 - p1) * (p2 - l2) + (p2 - l2) ** 2)];
  }
  // 2 x 2 table [[y2, n2], [y1, n1]]: odds ratio (Woolf logit interval; 0.5 to every cell if a cell is 0 - Haldane-Anscombe)
  function woolf([[a, b], [c, d]]) {
    const corrected = a === 0 || b === 0 || c === 0 || d === 0, k = corrected ? 0.5 : 0, A = a + k, Bv = b + k, C = c + k, D = d + k;
    if (A + Bv + C + D === 0 || (a + c === 0) || (b + d === 0) || (a + b === 0) || (c + d === 0)) return { estimate: NaN, ci: [NaN, NaN], corrected };
    const lor = Math.log(A * D / (Bv * C)), se = Math.sqrt(1 / A + 1 / Bv + 1 / C + 1 / D);
    return { estimate: Math.exp(lor), ci: [Math.exp(lor - Z * se), Math.exp(lor + Z * se)], corrected };
  }
  // Katz (1978) log interval for the risk ratio share(group 2) / share(group 1); null when a group has no yes
  function katz([[a, b], [c, d]]) {
    if (a === 0 || c === 0) return null;
    const n2 = a + b, n1 = c + d, lrr = Math.log((a / n2) / (c / n1)), se = Math.sqrt(1 / a - 1 / n2 + 1 / c - 1 / n1);
    return { kind: 'ratio', measure: 'risk_ratio', estimate: Math.exp(lrr), ci: [Math.exp(lrr - Z * se), Math.exp(lrr + Z * se)], level: LEVEL, method: 'katz_log' };
  }
  const riskDiff = ([[a, b], [c, d]]) => ({ kind: 'difference', measure: 'risk_difference', estimate: a / (a + b) - c / (c + d), ci: newcombe(a, a + b, c, c + d), level: LEVEL, method: 'newcombe_hybrid_score' });

  function solve(M, v) { // Gauss-Jordan with partial pivoting; null when singular
    const n = v.length, A = M.map((r, i) => [...r, v[i]]);
    for (let i = 0; i < n; i++) {
      let p = i; for (let k = i + 1; k < n; k++) if (Math.abs(A[k][i]) > Math.abs(A[p][i])) p = k;
      if (Math.abs(A[p][i]) < 1e-12 * (1 + Math.abs(A[i][i]))) return null;
      [A[i], A[p]] = [A[p], A[i]];
      for (let k = 0; k < n; k++) if (k !== i) { const f = A[k][i] / A[i][i]; for (let j = i; j <= n; j++) A[k][j] -= f * A[i][j]; }
    }
    return A.map((r, i) => r[n] / r[i]);
  }
  const quad = (u, V) => { const x = solve(V, u); return x ? u.reduce((s, ui, i) => s + ui * x[i], 0) : NaN; };

  // ---------- input checks ----------
  const badMissing = (m, k) => m && (!Array.isArray(m.counts) || m.counts.length !== k || m.counts.some(c => !isCount(c)));
  function checkGroups(name, groups, { min = 2, max = Infinity } = {}) {
    if (!Array.isArray(groups) || groups.length < min || groups.length > max) return refuse(name, 'wrong_number_of_groups');
    if (groups.some(g => !g || !Array.isArray(g.values))) return refuse(name, 'values_not_numbers');
    return null;
  }
  function countsOf(groups, used, opt, extra = {}) {
    return { byGroup: used, total: sum(used), ...(opt.planned ? { planned: opt.planned.slice() } : {}),
      ...(opt.missing ? { missing: opt.missing.counts.slice(), missingReason: opt.missing.reason } : {}), ...extra };
  }
  // yes/no counts of one group; { bad: true } when a value is neither
  function tally(values) {
    let yes = 0, no = 0, gone = 0;
    for (const v of values) { const b = bin(v); if (b === 1) yes++; else if (b === 0) no++; else if (lost(v)) gone++; else return { bad: true }; }
    return { yes, no, gone };
  }
  const shareOf = (name, yes, no) => ({ name, n: yes + no, yes, share: yes + no ? yes / (yes + no) : NaN, ci: yes + no ? wilson(yes, yes + no) : [NaN, NaN], ciMethod: 'wilson' });

  // ---------- evaluators: one function per test, used for the primary result and for every scenario ----------
  // Each takes tables = [ [[y2, n2], [y1, n1]], ... ] (row 1 is group 2) and returns { estimate, ci, p, cls, ... }.
  const none = { estimate: NaN, ci: [NaN, NaN], p: 1, cls: 'not_computable' };
  const empty = ([[a, b], [c, d]]) => !(a + b) || !(c + d) || !(a + c) || !(b + d);
  const evalFisher = (tables, sesoi) => {
    const t = tables[0];
    if (empty(t) || sum(t.flat()) < 2) return none;
    let m; try { m = ranks.mantelHaenszel([t], { correct: false, exact: true }); } catch { return none; }
    if (!m.exact) return none;
    return { estimate: m.exact.oddsRatio, ci: m.exact.ci, p: m.exact.p, cls: classOf(m.exact.ci, 'ratio', sesoi) };
  };
  const evalChi = (tables, sesoi) => {
    const t = tables[0];
    if (empty(t)) return none;
    const w = woolf(t), n = sum(t.flat()), r1 = t[0][0] + t[0][1], r2 = t[1][0] + t[1][1], c1 = t[0][0] + t[1][0], c2 = t[0][1] + t[1][1];
    const chi2 = n * (t[0][0] * t[1][1] - t[0][1] * t[1][0]) ** 2 / (r1 * r2 * c1 * c2);
    return { estimate: w.estimate, ci: w.ci, p: B.chi2_sf(chi2, 1), cls: classOf(w.ci, 'ratio', sesoi), chi2, corrected: w.corrected };
  };
  const evalCmh = (tables, sesoi) => {
    let m; try { m = ranks.mantelHaenszel(tables, { correct: false, exact: false }); } catch { return none; }
    if (!(m.chi2 >= 0)) return none;
    return { estimate: m.oddsRatio, ci: m.ci, p: m.p, cls: classOf(m.ci, 'ratio', sesoi), chi2: m.chi2, strata: m.strata };
  };

  // Policy 5.2, proportions and tables: best and worst case, and the number of missing units that would have to
  // go one way to change the class. missing: [[m2, m1] per stratum] (group 2 first, as in the tables).
  // Scenario "for_group_2": every missing unit of group 2 a yes, of group 1 a no; "for_group_1": the reverse.
  function bestWorst(tables, missing, evaluate, primary) {
    const fill = (g2yes, g1yes) => tables.map((t, s) => { const [m2, m1] = missing[s]; return [[t[0][0] + (g2yes ? m2 : 0), t[0][1] + (g2yes ? 0 : m2)], [t[1][0] + (g1yes ? m1 : 0), t[1][1] + (g1yes ? 0 : m1)]]; });
    const view = e => ({ estimate: e.estimate, ci: e.ci, p: e.p, resultClass: e.cls, sameClass: e.cls === primary.cls });
    const forG2 = evaluate(fill(true, false)), forG1 = evaluate(fill(false, true));
    const dir = Math.sign(Math.log(primary.estimate)) || 0, total = sum(missing.flat());
    let tipping = null, reason = null, method = null;
    if (!dir) reason = 'no_direction';
    else if (primary.cls === 'not_computable') reason = 'primary_not_computable';
    else {
      // One table: try every split (x of group 2's lost units become a no, y of group 1's a yes), smallest x + y that
      // changes the class. Several strata: greedy (each step moves the unit that raises P most), an upper bound only.
      if (tables.length === 1) {
        const [m2, m1] = missing[0], t0 = tables[0];
        for (let k = 1; k <= total && tipping === null; k++) for (let x = 0; x <= Math.min(k, m2); x++) {
          const y = k - x; if (y > m1) continue;
          const toNo2 = dir > 0, t = [[t0[0][0] + (toNo2 ? 0 : x), t0[0][1] + (toNo2 ? x : 0)], [t0[1][0] + (toNo2 ? y : 0), t0[1][1] + (toNo2 ? 0 : y)]];
          const e = evaluate([t]); if (e.cls !== primary.cls) { tipping = { count: k, resultClass: e.cls }; break; }
        }
        method = 'exhaustive';
      } else {
        method = 'greedy_upper_bound';
        const avail = missing.map(m => m.slice()), cur = tables.map(t => [t[0].slice(), t[1].slice()]);
        for (let k = 1; k <= total && tipping === null; k++) {
          let best = null;
          avail.forEach((m, s) => [0, 1].forEach(g => {
            if (!m[g]) return;
            const t = cur.map(x => [x[0].slice(), x[1].slice()]);
            const toYes = (g === 0) === (dir < 0); // g 0 = group 2, g 1 = group 1; adverse for dir > 0: group 2's unit a no, group 1's a yes
            t[s][g][toYes ? 0 : 1]++;
            const e = evaluate(t), pv = Number.isNaN(e.p) ? 0 : e.p;
            if (!best || pv > best.p) best = { s, g, t, e, p: pv };
          }));
          if (!best) break;
          avail[best.s][best.g]--; for (let s = 0; s < cur.length; s++) cur[s] = best.t[s];
          if (best.e.cls !== primary.cls) tipping = { count: k, resultClass: best.e.cls };
        }
      }
      if (!tipping) reason = 'never_changes';
    }
    return { id: 'best_worst_case', basis: 'policy_5_2', result: { forGroup2: view(forG2), forGroup1: view(forG1), missingTotal: total,
      tippingCount: tipping ? tipping.count : null, tippingClass: tipping ? tipping.resultClass : null, tippingMethod: method, ...(reason ? { tippingReason: reason } : {}) } };
  }
  const noSens = (opt, reason) => ({ id: null, reason: opt.missing && sum(opt.missing.counts) > 0 ? reason : 'none_named_for_complete_data' });

  // Cochran's rule for expected counts (TA-G7-5; the source is daggered in the specification, so provisional)
  function expectedCheck(tbl) {
    const rs = tbl.map(sum), cs = tbl[0].map((_, j) => sum(tbl.map(r => r[j]))), n = sum(rs), E = tbl.flatMap((r, i) => r.map((_, j) => rs[i] * cs[j] / n));
    const minE = Math.min(...E), share5 = E.filter(e => e < 5).length / E.length;
    return { id: 'expected_counts', method: 'cochran_rule', on: 'pearson_chi_square', value: minE, shareBelow5: share5, threshold: { anyBelow: 1, shareBelow5: 0.2 }, provisional: true,
      outcome: minE < 1 || share5 > 0.2 ? 'small_expected' : 'ok', switchesTest: false };
  }

  // ---------- two groups, yes/no: shared start ----------
  function twoBinary(name, groups, options) {
    const bad = checkGroups(name, groups, { min: 2, max: 2 }); if (bad) return bad;
    if (badMissing(options.missing, 2)) return refuse(name, 'bad_missing_counts');
    const tl = groups.map(g => tally(g.values));
    if (tl.some(t => t.bad)) return refuse(name, 'values_not_yes_no');
    const used = tl.map(t => t.yes + t.no), gone = tl.map(t => t.gone);
    const base = { counts: countsOf(groups, used, options, { leftOut: sum(gone) }) };
    if (used.some(u => u === 0)) return refuse(name, 'empty_group', { resultClass: 'C7', ...base });
    if (tl[0].yes + tl[1].yes === 0 || tl[0].no + tl[1].no === 0) return refuse(name, 'one_outcome', { resultClass: 'C7', ...base, groups: groups.map((g, i) => shareOf(g.name, tl[i].yes, tl[i].no)) });
    const table = [[tl[1].yes, tl[1].no], [tl[0].yes, tl[0].no]]; // row 1 = group 2
    return { tl, table, base };
  }
  const sensFor = (options, table, evaluate, primary) => {
    const m = options.missing;
    if (!m || sum(m.counts) === 0) return { id: null, reason: 'none_named_for_complete_data' };
    return bestWorst([table], [[m.counts[1], m.counts[0]]], evaluate, primary);
  };

  /** Two groups, yes/no, Fisher's exact test (TA-G7-1). Effect: odds ratio group 2 to group 1, conditional maximum
   *  likelihood with the exact interval (equal tails, as R's fisher.test); P: Fisher's "as or less likely" rule.
   *  other: risk difference (Newcombe hybrid score) and risk ratio (Katz). options: { sesoi (odds ratio > 1), missing, planned } */
  function fisher(groups, options = {}) {
    const s = twoBinary('fisher', groups, options); if (s.ok === false) return s;
    const e = evalFisher([s.table], options.sesoi);
    if (e.cls === 'not_computable' && Number.isNaN(e.estimate)) return refuse('fisher', 'no_information', { resultClass: 'C7', ...s.base });
    return { ok: true, analysis: 'fisher', scale: 'raw', groups: groups.map((g, i) => shareOf(g.name, s.tl[i].yes, s.tl[i].no)),
      effect: { kind: 'ratio', measure: 'odds_ratio', estimate: e.estimate, ci: e.ci, level: LEVEL, of: [groups[1].name, groups[0].name], method: 'conditional_mle_exact',
        ...(!Number.isFinite(e.estimate) || e.estimate === 0 || (Array.isArray(e.ci) && e.ci.some(v => v === 0 || !Number.isFinite(v))) ? { reason: 'zero_cell_infinite' } : {}) },
      other: { riskDifference: riskDiff(s.table), riskRatio: katz(s.table) },
      test: { statistic: null, value: null, df: null, sided: 'two', rule: 'as_or_less_likely', alpha: ALPHA, ...pDisplay(e.p) },
      resultClass: e.cls, checks: [expectedCheck(s.table)], sensitivity: sensFor(options, s.table, t => evalFisher(t, options.sesoi), e), counts: s.base.counts };
  }

  /** Number needed to treat, two groups, yes/no: group 1 is the comparison (control), group 2 the treated group, and a
   *  yes is the event. options.event 'unwanted' (default: the benefit is fewer events, difference = share(control) -
   *  share(treated), the absolute risk reduction) or 'wanted' (the benefit is more events, treated - control).
   *  riskDifference: that difference with Newcombe's (1998) hybrid score interval, method 10, no continuity correction
   *  (as DescTools::BinomDiffCI(method = "score")). effect: NNT = 1 / |difference|, always positive, with `direction`
   *  'benefit' (NNTB), 'harm' (NNTH) or 'none' (difference 0: estimate Infinity). Its interval inverts the ends of the
   *  difference interval (Altman 1998, BMJ 317: 1309-1312): when that interval excludes 0, { crossesZero: false, direction,
   *  from, to } (to is Infinity when an end is exactly 0); when it holds 0, the NNT interval runs through infinity and is
   *  given as two rays, { crossesZero: true, benefitFrom, harmFrom }: NNTB from benefitFrom up to infinity, and NNTH from
   *  harmFrom up to infinity. No end is ever negative. Refusals are fisher's (an empty group, one outcome only, ...). */
  function nnt(groups, options = {}) {
    const event = options.event === undefined || options.event === null ? 'unwanted' : options.event;
    if (event !== 'unwanted' && event !== 'wanted') return refuse('nnt', 'bad_event');
    const s = twoBinary('nnt', groups, options); if (s.ok === false) return s;
    const [c, t] = s.tl, nc = c.yes + c.no, nt = t.yes + t.no;
    const d = event === 'unwanted' ? c.yes / nc - t.yes / nt : t.yes / nt - c.yes / nc;
    const [lo, hi] = event === 'unwanted' ? newcombe(c.yes, nc, t.yes, nt) : newcombe(t.yes, nt, c.yes, nc);
    if (![d, lo, hi].every(Number.isFinite) || !(lo <= d && d <= hi)) return refuse('nnt', 'not_computable', { ...s.base });
    const crossesZero = lo < 0 && hi > 0;
    const interval = crossesZero ? { crossesZero, benefitFrom: 1 / hi, harmFrom: 1 / -lo }
      : lo >= 0 ? { crossesZero, direction: 'benefit', from: 1 / hi, to: lo > 0 ? 1 / lo : Infinity }
        : { crossesZero, direction: 'harm', from: 1 / -lo, to: hi < 0 ? 1 / -hi : Infinity };
    return { ok: true, analysis: 'nnt', scale: 'raw', event, groups: groups.map((g, i) => shareOf(g.name, s.tl[i].yes, s.tl[i].no)),
      riskDifference: { kind: 'difference', measure: 'absolute_risk_reduction', estimate: d, ci: [lo, hi], level: LEVEL, of: event === 'unwanted' ? [0, 1] : [1, 0], method: 'newcombe_hybrid_score' },
      effect: { kind: 'nnt', estimate: d === 0 ? Infinity : 1 / Math.abs(d), direction: d > 0 ? 'benefit' : d < 0 ? 'harm' : 'none', level: LEVEL, method: 'altman_1998_inverted_newcombe', interval },
      counts: s.base.counts };
  }

  /** Two or more groups, categories, Pearson chi-square without continuity correction (the tester's choice, TA-G7-1).
   *  Two groups with yes/no only: effect odds ratio (Woolf; 0.5 added to every cell if a cell is 0), other: risk difference and risk ratio.
   *  Otherwise the effect is Cramer's V (bias-corrected point, 95% noncentral chi-square interval when Cochran's rule passes). Check: Cochran's rule on expected counts, with the
   *  exact Freeman-Halton P shown beside it when a rule is broken (never switches the test). */
  function chisq(groups, options = {}) {
    const bad = checkGroups('chisq', groups, { min: 2 }); if (bad) return bad;
    if (badMissing(options.missing, groups.length)) return refuse('chisq', 'bad_missing_counts');
    const lab = v => (bin(v) !== null ? (bin(v) ? 'yes' : 'no') : lost(v) ? null : String(v));
    const labelled = groups.map(g => g.values.map(lab)), gone = labelled.map(v => v.filter(x => x === null).length);
    const used = labelled.map((v, i) => v.length - gone[i]);
    const base = { counts: countsOf(groups, used, options, { leftOut: sum(gone) }) };
    const outs = [...new Set(labelled.flat().filter(x => x !== null))].sort();
    const binary = groups.length === 2 && outs.every(o => o === 'yes' || o === 'no');
    if (binary) outs.sort((x, y) => (x === 'yes' ? -1 : 1) - (y === 'yes' ? -1 : 1) || 0);
    if (used.some(u => u === 0)) return refuse('chisq', 'empty_group', { resultClass: 'C7', ...base });
    if (outs.length < 2) return refuse('chisq', 'one_outcome', { resultClass: 'C7', ...base });
    const tbl = labelled.map(v => { const k = new Map(); for (const x of v) k.set(x, (k.get(x) ?? 0) + 1); return outs.map(o => k.get(o) ?? 0); }); // one pass a group
    const N = sum(tbl.map(sum)), rs = tbl.map(sum), cs = outs.map((_, j) => sum(tbl.map(r => r[j])));
    const chi2 = sum(tbl.flatMap((r, i) => r.map((x, j) => (x - rs[i] * cs[j] / N) ** 2 / (rs[i] * cs[j] / N)))), df = (groups.length - 1) * (outs.length - 1);
    const p = B.chi2_sf(chi2, df), V = Math.sqrt(chi2 / (N * Math.min(groups.length - 1, outs.length - 1)));
    const chk = expectedCheck(tbl);
    if (chk.outcome === 'small_expected') {
      try { const f = ranks.fisherFreemanHalton(tbl); chk.exactP = { p: f.p, method: f.method }; } catch { /* exact P not available: the check stands without it */ }
    }
    const out = { ok: true, analysis: 'chisq', scale: 'raw', outcomes: outs,
      groups: groups.map((g, i) => ({ name: g.name, n: used[i], byOutcome: tbl[i], shares: tbl[i].map(x => x / used[i]) })),
      // Bias-corrected V as the point (Bergsma 2013) beside plain V; the 95% interval by noncentral chi-square inversion
      // (lambda convention, see effectci.mjs) only when Cochran's rule passes; refused beyond the Boost domain (lambda 1e4).
      standardised: { kind: 'cramers_v', estimate: cramersVCorrected(chi2, N, groups.length, outs.length), uncorrected: V, correction: 'bergsma_2013', of: 'population_cramers_v',
        ...(chk.outcome === 'small_expected' ? { ci: null, reason: 'expected_counts' } : cramersVInterval(B, chi2, df, N, Math.min(groups.length, outs.length), LEVEL)) },
      test: { statistic: 'chi2', value: chi2, df, sided: null, alpha: ALPHA, correction: 'none', ...pDisplay(p) },
      checks: [chk], counts: base.counts };
    if (binary) {
      const table = [[tbl[1][0], tbl[1][1]], [tbl[0][0], tbl[0][1]]], e = evalChi([table], options.sesoi);
      out.groups = groups.map((g, i) => shareOf(g.name, tbl[i][0], tbl[i][1]));
      out.effect = { kind: 'ratio', measure: 'odds_ratio', estimate: e.estimate, ci: e.ci, level: LEVEL, of: [groups[1].name, groups[0].name], method: 'woolf_logit', ...(e.corrected ? { correction: 'haldane_anscombe' } : {}) };
      out.other = { riskDifference: riskDiff(table), riskRatio: katz(table) };
      out.resultClass = e.cls;
      out.sensitivity = sensFor(options, table, t => evalChi(t, options.sesoi), e);
    } else {
      out.effect = null; out.resultClass = pClass(p); out.resultClassBasis = 'p';
      out.sensitivity = noSens(options, 'not_defined_for_more_than_two_outcomes_or_groups');
    }
    return out;
  }

  // ---------- paired yes/no ----------
  // pairs the groups by position; a pair or set with a lost answer leaves
  function pairedMatrix(name, groups, min) {
    const bad = checkGroups(name, groups, { min }); if (bad) return { err: bad };
    const n = groups[0].values.length;
    if (groups.some(g => g.values.length !== n)) return { err: refuse(name, 'groups_differ_in_length') };
    const rows = [];
    let gone = 0;
    for (let i = 0; i < n; i++) {
      const vs = groups.map(g => g.values[i]), bs = vs.map(bin);
      if (bs.every(b => b !== null)) rows.push(bs);
      else if (vs.every(v => bin(v) !== null || lost(v))) gone++;
      else return { err: refuse(name, 'values_not_yes_no') };
    }
    return { rows, gone, n };
  }
  const binom2 = (k, n) => Math.min(1, 2 * B.binom_cdf(Math.min(k, n - k), n, 0.5)); // exact two-sided, p = 1/2

  /** Paired yes/no, McNemar's exact test (the binomial test of the changed answers). Effect: the difference in
   *  shares group 2 minus group 1 (Newcombe paired hybrid score interval); other: the matched odds ratio b / c
   *  with its exact (Clopper-Pearson) interval. missing.counts = [pairs lost]; sensitivity: best/worst case counts
   *  every lost pair as changed one way, then the other. options: { sesoi (share difference > 0), missing, planned } */
  function mcnemar(groups, options = {}) {
    const pm = pairedMatrix('mcnemar', groups, 2); if (pm.err) return pm.err;
    if (groups.length !== 2) return refuse('mcnemar', 'wrong_number_of_groups');
    if (options.missing && (!Array.isArray(options.missing.counts) || options.missing.counts.length !== 1 || !isCount(options.missing.counts[0]))) return refuse('mcnemar', 'bad_missing_counts');
    const base = { counts: { byGroup: [pm.rows.length, pm.rows.length], total: pm.rows.length, pairs: pm.rows.length, leftOut: pm.gone,
      ...(options.planned ? { planned: options.planned.slice() } : {}), ...(options.missing ? { missing: options.missing.counts.slice(), missingReason: options.missing.reason } : {}) } };
    if (pm.rows.length === 0) return refuse('mcnemar', 'no_complete_pairs', { resultClass: 'C7', ...base });
    let a = 0, b = 0, c = 0, d = 0; // a both yes, b yes only in group 2, c yes only in group 1, d both no
    for (const [x1, x2] of pm.rows) { if (x2 && x1) a++; else if (x2) b++; else if (x1) c++; else d++; }
    const n = a + b + c + d, nd = b + c;
    const evalPair = (A, Bb, C, D, sesoi) => {
      const N = A + Bb + C + D, ci = newcombePaired(A, Bb, C, D), p = Bb + C === 0 ? 1 : binom2(Bb, Bb + C);
      return { estimate: (Bb - C) / N, ci, p, cls: classOf(ci, 'difference', sesoi) };
    };
    const e = evalPair(a, b, c, d, options.sesoi);
    const level = (1 - LEVEL) / 2;
    const or = nd === 0 ? null : (() => {
      const lo = b === 0 ? 0 : B.beta_quantile(level, b, c + 1), hi = c === 0 ? 1 : B.beta_quantile(1 - level, b + 1, c);
      const odds = q => (q >= 1 ? Infinity : q / (1 - q));
      return { kind: 'ratio', measure: 'matched_odds_ratio', estimate: c === 0 ? (b === 0 ? NaN : Infinity) : b / c, ci: [odds(lo), odds(hi)], level: LEVEL, method: 'conditional_exact' };
    })();
    let sens = { id: null, reason: 'none_named_for_complete_data' };
    const m = options.missing && options.missing.counts[0];
    if (m > 0) {
      const view = x => ({ estimate: x.estimate, ci: x.ci, p: x.p, resultClass: x.cls, sameClass: x.cls === e.cls });
      const forG2 = evalPair(a, b + m, c, d, options.sesoi), forG1 = evalPair(a, b, c + m, d, options.sesoi);
      const dir = Math.sign(b - c);
      let tipping = null, reason = null;
      if (!dir) reason = 'no_direction'; else if (e.cls === 'not_computable') reason = 'primary_not_computable';
      else {
        for (let k = 1; k <= m && tipping === null; k++) { // every lost pair that moves, moves against the observed direction
          const x = dir > 0 ? evalPair(a, b, c + k, d, options.sesoi) : evalPair(a, b + k, c, d, options.sesoi);
          if (x.cls !== e.cls) tipping = { count: k, resultClass: x.cls };
        }
        if (!tipping) reason = 'never_changes';
      }
      sens = { id: 'best_worst_case', basis: 'policy_5_2', result: { forGroup2: view(forG2), forGroup1: view(forG1), missingTotal: m,
        tippingCount: tipping ? tipping.count : null, tippingClass: tipping ? tipping.resultClass : null, tippingMethod: 'lost_pairs_all_changed', ...(reason ? { tippingReason: reason } : {}) } };
    }
    return { ok: true, analysis: 'mcnemar', scale: 'raw',
      groups: [shareOf(groups[0].name, a + c, b + d), shareOf(groups[1].name, a + b, c + d)].map((g, i) => ({ ...g, ci: wilson(g.yes, n), ciMethod: 'wilson_unpaired_descriptive' })),
      pairsTable: { bothYes: a, yesOnlyGroup2: b, yesOnlyGroup1: c, bothNo: d },
      effect: { kind: 'difference', measure: 'share_difference', estimate: e.estimate, ci: e.ci, level: LEVEL, of: [groups[1].name, groups[0].name], method: 'newcombe_paired_hybrid_score' },
      other: { matchedOddsRatio: or },
      test: { statistic: 'changed_pairs', value: nd, df: null, sided: 'two', method: 'exact_binomial', alpha: ALPHA, ...pDisplay(e.p) },
      resultClass: e.cls,
      checks: [{ id: 'changed_pairs', method: 'count', on: 'pairs', value: nd, outcome: nd === 0 ? 'none_changed' : 'ok', switchesTest: false }],
      sensitivity: sens, counts: base.counts };
  }

  /** Cochran's Q: one yes/no per individual under each of three or more conditions (two is allowed and gives the
   *  large-sample form of McNemar). Complete individuals only. Effect: no single effect: the share with a yes per
   *  condition (Wilson, descriptive); follow-up: every pair of conditions by McNemar's exact test with Holm over
   *  all pairs, and the paired share difference with its Newcombe interval. Class from P (no SESOI for the omnibus). */
  function cochranq(groups, options = {}) {
    const pm = pairedMatrix('cochranq', groups, 2); if (pm.err) return pm.err;
    const k = groups.length, rows = pm.rows, N = rows.length;
    const base = { counts: { byGroup: groups.map(() => N), total: N, sets: N, leftOut: pm.gone,
      ...(options.planned ? { planned: options.planned.slice() } : {}), ...(options.missing ? { missing: options.missing.counts.slice(), missingReason: options.missing.reason } : {}) } };
    if (badMissing(options.missing, 1) && badMissing(options.missing, k)) return refuse('cochranq', 'bad_missing_counts');
    if (N === 0) return refuse('cochranq', 'no_complete_sets', { resultClass: 'C7', ...base });
    const Rw = rows.map(sum), C = groups.map((_, j) => sum(rows.map(r => r[j]))), tot = sum(Rw), den = k * tot - sum(Rw.map(r => r * r));
    if (!(den > 0)) return refuse('cochranq', 'no_variation', { resultClass: 'C7', ...base });
    const Q = (k - 1) * (k * sum(C.map(c => c * c)) - tot * tot) / den, df = k - 1, p = B.chi2_sf(Q, df);
    const pairs = [];
    for (let i = 0; i < k; i++) for (let j = i + 1; j < k; j++) {
      let a = 0, b = 0, c = 0, d = 0; // condition j is the later one (group 2 of the pair), i the earlier
      for (const r of rows) { if (r[i] && r[j]) a++; else if (r[j]) b++; else if (r[i]) c++; else d++; }
      pairs.push({ of: [j, i], names: [groups[j].name, groups[i].name], pairsTable: { bothYes: a, yesOnlyLater: b, yesOnlyEarlier: c, bothNo: d },
        estimate: (b - c) / N, ci: newcombePaired(a, b, c, d), level: LEVEL, p: b + c === 0 ? 1 : binom2(b, b + c) });
    }
    const adj = R.holm(pairs.map(q => q.p), pairs.length);
    pairs.forEach((q, i) => { q.pHolm = adj[i]; q.pHolmShown = pDisplay(adj[i]).shown; });
    const informative = rows.filter(r => { const s = sum(r); return s > 0 && s < k; }).length;
    return { ok: true, analysis: 'cochranq', scale: 'raw', groups: groups.map((g, j) => shareOf(g.name, C[j], N - C[j])),
      effect: null, follow: { adjustment: 'holm', size: pairs.length, of: 'all_pairs', method: 'mcnemar_exact', pairs },
      test: { statistic: 'Q', value: Q, df, sided: null, alpha: ALPHA, ...pDisplay(p) },
      resultClass: pClass(p), resultClassBasis: 'p',
      checks: [{ id: 'informative_sets', method: 'count', on: 'sets_with_both_answers', value: informative, outcome: 'reported', provisional: true, switchesTest: false }],
      sensitivity: noSens(options, 'no_direction_for_lost_sets'), counts: base.counts };
  }

  // ---------- stratified ----------
  function checkStrata(name, strata, { min = 2, max = Infinity } = {}) {
    if (!Array.isArray(strata) || strata.length === 0 || strata.some(s => !s || !Array.isArray(s.groups))) return refuse(name, 'bad_strata');
    const k = strata[0].groups.length;
    if (k < min || k > max || strata.some(s => s.groups.length !== k || s.groups.some(g => !g || !Array.isArray(g.values)))) return refuse(name, 'wrong_number_of_groups');
    return null;
  }
  const names = strata => strata[0].groups.map(g => g.name);

  /** 2 x 2 x K (TA-G7-1 with strata; coverage row 62): Cochran-Mantel-Haenszel chi-square (no continuity correction, the tester's
   *  choice) for P; effect: the Mantel-Haenszel common odds ratio, group 2 to group 1, Robins-Breslow-Greenland interval.
   *  other.exact: the conditional exact test and estimate. Check: Mantel-Fleiss criterion for the large-sample test.
   *  Homogeneity of the odds ratio is not tested (the tester says so; Breslow-Day is not built).
   *  sensitivity: best/worst case on strata[i].missing = [m1, m2]. options: { sesoi, missing: { reason }, planned } */
  function cmh(strata, options = {}) {
    const bad = checkStrata('cmh', strata, { min: 2, max: 2 }); if (bad) return bad;
    const tls = strata.map(s => s.groups.map(g => tally(g.values)));
    if (tls.some(t => t.some(x => x.bad))) return refuse('cmh', 'values_not_yes_no');
    const miss = strata.map(s => (s.missing ? s.missing : [0, 0]));
    if (miss.some(m => !Array.isArray(m) || m.length !== 2 || m.some(x => !isCount(x)))) return refuse('cmh', 'bad_missing_counts');
    const tables = tls.map(t => [[t[1].yes, t[1].no], [t[0].yes, t[0].no]]);
    const used = [0, 1].map(g => sum(tls.map(t => t[g].yes + t[g].no)));
    const missTot = [sum(miss.map(m => m[0])), sum(miss.map(m => m[1]))];
    const base = { counts: { byGroup: used, total: sum(used), strata: strata.length, leftOut: sum(tls.map(t => t[0].gone + t[1].gone)),
      ...(options.planned ? { planned: options.planned.slice() } : {}), ...(sum(missTot) ? { missing: missTot, missingReason: options.missing && options.missing.reason } : {}) } };
    const usable = tables.filter(t => sum(t.flat()) > 1);
    if (!usable.length) return refuse('cmh', 'no_information', { resultClass: 'C7', ...base });
    let m; try { m = ranks.mantelHaenszel(tables, { correct: false, exact: true }); } catch { return refuse('cmh', 'no_information', { resultClass: 'C7', ...base }); }
    if (!(m.chi2 >= 0)) return refuse('cmh', 'no_information', { resultClass: 'C7', ...base });
    // Mantel and Fleiss (1980): the large-sample test is adequate when both margins of the expected sum are above 5
    let E = 0, lo = 0, hi = 0;
    for (const [[a, b], [c, d]] of usable) { const n = a + b + c + d; E += (a + b) * (a + c) / n; lo += Math.max(0, a + b + a + c - n); hi += Math.min(a + b, a + c); }
    const mf = Math.min(E - lo, hi - E), e = { estimate: m.oddsRatio, ci: m.ci, p: m.p, cls: classOf(m.ci, 'ratio', options.sesoi) };
    let sens = { id: null, reason: 'none_named_for_complete_data' };
    if (sum(missTot) > 0) sens = bestWorst(tables, miss.map(x => [x[1], x[0]]), t => evalCmh(t, options.sesoi), e);
    return { ok: true, analysis: 'cmh', scale: 'raw', groups: names(strata).map((nm, g) => shareOf(nm, sum(tls.map(t => t[g].yes)), sum(tls.map(t => t[g].no)))),
      strata: strata.map((s, i) => ({ key: s.key, table: tables[i], n: sum(tables[i].flat()), used: sum(tables[i].flat()) > 1 })),
      effect: { kind: 'ratio', measure: 'odds_ratio', estimate: m.oddsRatio, ci: m.ci, level: LEVEL, of: [names(strata)[1], names(strata)[0]], method: 'mantel_haenszel_rbg' },
      other: { exact: m.exact ? { p: m.exact.p, pDoubled: m.exact.pDoubled, oddsRatio: m.exact.oddsRatio, ci: m.exact.ci, method: 'conditional_exact' } : null, homogeneity: 'not_tested' },
      test: { statistic: 'chi2', value: m.chi2, df: 1, sided: null, alpha: ALPHA, correction: 'none', ...pDisplay(m.p) },
      resultClass: e.cls,
      checks: [{ id: 'mantel_fleiss', method: 'mantel_fleiss_1980', on: 'cmh_chi_square', value: mf, threshold: 5, provisional: true, outcome: mf >= 5 ? 'ok' : 'small', switchesTest: false },
        { id: 'strata_used', method: 'count', on: 'strata', value: m.strata, of: strata.length, outcome: m.strata === strata.length ? 'ok' : 'some_add_nothing', switchesTest: false }],
      sensitivity: sens, counts: base.counts };
  }

  // r x c x K tables from strata: rows = groups, columns = the outcomes (sorted) found in that stratum
  function stratumTable(s, cols) {
    const key = v => (typeof v === 'number' ? v : String(v));
    return s.groups.map(g => cols.map(c => g.values.filter(v => !lost(v) && key(v) === c).length));
  }
  function categoricalStrata(name, strata, { numeric }) {
    const all = strata.flatMap(s => s.groups.flatMap(g => g.values.filter(v => !lost(v))));
    if (numeric && all.some(v => typeof v !== 'number' || !Number.isFinite(v))) return { err: refuse(name, 'values_not_numbers') };
    const key = v => (numeric ? v : String(v)), sorted = [...new Set(all.map(key))].sort((x, y) => (numeric ? x - y : x < y ? -1 : x > y ? 1 : 0));
    return { all, sorted, key };
  }

  /** r x c x K, generalised CMH "general association" (Landis, Heyman and Koch 1978), the same statistic as
   *  R's mantelhaen.test for I x J x K. P from chi-square with (r - 1)(c - 1) df. There is no single effect: the shares
   *  by outcome in each group are given; class from P. Strata with fewer than 2 units add nothing. */
  function gcmh(strata, options = {}) {
    const bad = checkStrata('gcmh', strata, { min: 2 }); if (bad) return bad;
    const cs = categoricalStrata('gcmh', strata, { numeric: false }); if (cs.err) return cs.err;
    const outs = cs.sorted, r = strata[0].groups.length;
    const tables = strata.map(s => stratumTable({ groups: s.groups.map(g => ({ values: g.values.filter(v => !lost(v)).map(cs.key) })) }, outs));
    const used = tables.filter(t => sum(t.flat()) >= 2), unitsBy = strata[0].groups.map((_, g) => sum(tables.map(t => sum(t[g]))));
    const base = { counts: { byGroup: unitsBy, total: sum(unitsBy), strata: strata.length, ...(options.planned ? { planned: options.planned.slice() } : {}),
      ...(options.missing ? { missing: options.missing.counts.slice(), missingReason: options.missing.reason } : {}) } };
    if (options.missing && badMissing(options.missing, r)) return refuse('gcmh', 'bad_missing_counts');
    // an outcome that no used stratum shows is dropped (it would add a column of zeros and a df that is not there)
    const seen = outs.map((_, j) => used.some(t => t.some(row => row[j] > 0))), cols = outs.filter((_, j) => seen[j]);
    if (!used.length || cols.length < 2) return refuse('gcmh', 'no_information', { resultClass: 'C7', ...base });
    const c = cols.length, dim = (r - 1) * (c - 1), u = new Array(dim).fill(0), V = Array.from({ length: dim }, () => new Array(dim).fill(0));
    for (const t0 of used) {
      const t = t0.map(row => row.filter((_, j) => seen[j])), N = sum(t.flat()), pr = t.map(x => sum(x) / N), pc = t[0].map((_, j) => sum(t.map(x => x[j])) / N), k = N * N / (N - 1);
      for (let i = 0; i < r - 1; i++) for (let j = 0; j < c - 1; j++) {
        u[i * (c - 1) + j] += t[i][j] - N * pr[i] * pc[j];
        for (let i2 = 0; i2 < r - 1; i2++) for (let j2 = 0; j2 < c - 1; j2++)
          V[i * (c - 1) + j][i2 * (c - 1) + j2] += k * ((i === i2 ? pr[i] : 0) - pr[i] * pr[i2]) * ((j === j2 ? pc[j] : 0) - pc[j] * pc[j2]);
      }
    }
    const Q = quad(u, V);
    if (!(Q >= 0)) return refuse('gcmh', 'no_information', { resultClass: 'C7', ...base });
    const p = B.chi2_sf(Q, dim);
    return { ok: true, analysis: 'gcmh', scale: 'raw', outcomes: cols,
      groups: strata[0].groups.map((g, i) => { const by = cols.map(o => sum(tables.map(t => t[i][outs.indexOf(o)]))); return { name: g.name, n: sum(by), byOutcome: by, shares: by.map(x => x / sum(by)) }; }),
      strata: strata.map((s, i) => ({ key: s.key, n: sum(tables[i].flat()), used: sum(tables[i].flat()) >= 2 })),
      effect: null, test: { statistic: 'chi2', value: Q, df: dim, sided: null, alpha: ALPHA, ...pDisplay(p) },
      resultClass: pClass(p), resultClassBasis: 'p',
      checks: [{ id: 'strata_used', method: 'count', on: 'strata', value: used.length, of: strata.length, outcome: used.length === strata.length ? 'ok' : 'some_add_nothing', switchesTest: false }],
      sensitivity: noSens(options, 'not_defined_for_more_than_two_outcomes'), counts: base.counts };
  }

  /** Ordered values, K strata, two or more groups: the CMH row mean scores statistic with modified ridit scores (mid-rank / (N + 1)
   *  inside each stratum), which is van Elteren's test (1960) for two groups and its extension to more (Landis, Heyman and
   *  Koch 1978). df = groups - 1. Two groups: the effect is the probability of superiority of group 2 over group 1, weighted by
   *  van Elteren's 1 / (N + 1) per stratum, with the interval from vanElterenInterval ('strat_n5_bm'). Three or more: no single effect. */
  function vanelteren3(strata, options = {}) {
    const bad = checkStrata('vanelteren3', strata, { min: 2 }); if (bad) return bad;
    const cs = categoricalStrata('vanelteren3', strata, { numeric: true }); if (cs.err) return cs.err;
    const r = strata[0].groups.length;
    if (options.missing && badMissing(options.missing, r)) return refuse('vanelteren3', 'bad_missing_counts');
    const vals = strata.map(s => s.groups.map(g => g.values.filter(v => !lost(v)))), unitsBy = strata[0].groups.map((_, g) => sum(vals.map(v => v[g].length)));
    const base = { counts: { byGroup: unitsBy, total: sum(unitsBy), strata: strata.length, ...(options.planned ? { planned: options.planned.slice() } : {}),
      ...(options.missing ? { missing: options.missing.counts.slice(), missingReason: options.missing.reason } : {}) } };
    const dim = r - 1, u = new Array(dim).fill(0), V = Array.from({ length: dim }, () => new Array(dim).fill(0));
    let used = 0, U = 0, W = 0;
    for (const sv of vals) {
      const N = sum(sv.map(g => g.length));
      if (N < 2) continue;
      const levels = [...new Set(sv.flat())].sort((x, y) => x - y), nc = levels.map(l => sum(sv.map(g => g.filter(v => v === l).length)));
      let below = 0; const a = nc.map(n => { const s = (below + (n + 1) / 2) / (N + 1); below += n; return s; });
      const mu = sum(a.map((x, j) => x * nc[j] / N)), v = sum(a.map((x, j) => (x - mu) ** 2 * nc[j] / N)), k = N * N / (N - 1) * v;
      const t = sv.map(g => levels.map(l => g.filter(x => x === l).length)), pr = t.map(x => sum(x) / N);
      for (let i = 0; i < dim; i++) {
        u[i] += sum(t[i].map((n, j) => a[j] * n)) - N * pr[i] * mu;
        for (let i2 = 0; i2 < dim; i2++) V[i][i2] += k * ((i === i2 ? pr[i] : 0) - pr[i] * pr[i2]);
      }
      used++;
      if (r === 2) { // van Elteren weights: w = 1 / (N + 1); U counts the pairs in which group 2 is larger, ties a half
        let us = 0; for (const x of sv[1]) for (const y of sv[0]) us += x > y ? 1 : x === y ? 0.5 : 0;
        U += us / (N + 1); W += sv[0].length * sv[1].length / (N + 1);
      }
    }
    const Q = used ? quad(u, V) : NaN;
    if (!(Q >= 0)) return refuse('vanelteren3', 'no_information', { resultClass: 'C7', ...base });
    const p = B.chi2_sf(Q, dim);
    const iv = r === 2 && W > 0 ? vanElterenInterval(vals.map(sv => ({ y: sv[1], x: sv[0] })), { level: LEVEL }, { tInv: tInvB }) : null;
    return { ok: true, analysis: 'vanelteren3', scale: 'raw',
      groups: strata[0].groups.map((g, i) => { const all = vals.flatMap(v => v[i]).sort((x, y) => x - y), h = all.length >> 1; return { name: g.name, n: all.length, median: all.length ? (all.length % 2 ? all[h] : (all[h - 1] + all[h]) / 2) : NaN }; }),
      strata: strata.map((s, i) => ({ key: s.key, n: sum(vals[i].map(g => g.length)), used: sum(vals[i].map(g => g.length)) >= 2 })),
      effect: r === 2 && W > 0 ? { kind: 'probability_of_superiority', measure: 'van_elteren_weighted', estimate: U / W, ci: iv.ci, level: LEVEL, of: [strata[0].groups[1].name, strata[0].groups[0].name], method: 'weights_1_over_n_plus_1',
          interval: { method: iv.method, se: iv.se, kappa: iv.kappa, ...(iv.df !== undefined ? { df: iv.df } : {}) } } : null,
      test: { statistic: 'chi2', value: Q, df: dim, sided: null, alpha: ALPHA, ...pDisplay(p) },
      resultClass: pClass(p), resultClassBasis: 'p',
      checks: [{ id: 'strata_used', method: 'count', on: 'strata', value: used, of: strata.length, outcome: used === strata.length ? 'ok' : 'some_add_nothing', switchesTest: false }],
      sensitivity: noSens(options, 'counts_only_policy_5_2_others'), counts: base.counts };
  }

  return { fisher, nnt, chisq, mcnemar, cochranq, cmh, gcmh, vanelteren3, ANALYSES: ['fisher', 'chisq', 'mcnemar', 'cochranq', 'cmh', 'gcmh', 'vanelteren3'] };
}

let pending = null;
export function load(options = {}) {
  if (!pending) pending = (async () => {
    const R = await loadResults(options), B = await loadBoost(options.distBytes);
    await ranks.load(options.distBytes);
    return createTables({ B, R });
  })().catch(e => { pending = null; throw e; });
  return pending;
}
