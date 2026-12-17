// Tally engine, results: three analyses on groups and counts (own file, one worker per file).
// MIT, Copyright (c) 2026 Daniel Brady. Clean-room, from the formulas cited beside each part.
// Same contract as results.mjs (README.md): plain objects of numbers, arrays and keys; no visible words.
//
//   const G = await load();
//   G.kruskal(groups, { control, sesoi })          // TA-G1-3: Kruskal-Wallis, Dunn on joint ranks, Holm (monotone)
//   G.splitsex(data, { sesoi })                    // analyse.js `splitsex`: both sexes inside every holder
//   G.nbreg(data, { sesoi })                       // TA-G11-1, TA-E-4: negative binomial GLM with exposure offset
//
// kruskal: groups = [{ name, values }], one value per experimental unit, three or more groups; or the unit of every value
//   named (`holders` in each group or in the options; results.mjs, unitDoor): several values of one unit are refused, or
//   averaged with options.duplicates 'average'; the result has units { stated, n, rows } and `warnings`.
//   Effect: epsilon squared of the whole (Tomczak and Tomczak 2014, point only); per pair Hodges-Lehmann
//   shift (group j minus group i, j after i) with its interval, probability of superiority, Dunn z.
// splitsex: data = { sides: [name, name], rows: [{ side, holder, sex, value }] } (side is a name from `sides`).
// nbreg: data = { sides: [names], y: [counts], exposure: [>0], side: [index into sides], covariates: { name: [values] } }.
//   Rate ratio of each side to the first (exp of the coefficient), profile-likelihood interval (theta re-estimated
//   at every point), P for the sides together. Reference (NOTES.md, "nbreg: size at small samples, step 2"): every
//   likelihood-ratio statistic over scale = max(1, Pearson chi-squared of the full fit / reference df) on F with the
//   reference df (residual df, less 1 when a finite theta was estimated); the profile limits use the same cutoff, so
//   an interval excludes 1 exactly when its P is under 0.05. test: statistic 'F', value, df [df, reference df], lr,
//   lrDf, scale, referenceDf, thetaCounted, thetaBasis, thetaUsed. Sensitivity fixed in advance: quasi-Poisson (its
//   dispersion floored at 1 on the Poisson limit). cautions: overdispersion_not_estimable on the Poisson limit.
//   Small theta (NOTES.md, step 3): with a fitted theta under 1 the test and the limits are made with theta held at
//   its lower limit (thetaBasis 'lower_limit'; dispersion.thetaLower, seLogTheta); the estimates stay those of the
//   fitted theta. If the lower limit cannot be found or a fit at it fails: test null, testReason 'overdispersion_extreme', no P or interval
//   anywhere (ratios, sensitivity.result null), `lr` keeps the statistic at the fitted theta without a P.
//   family 'poisson' = the full model's theta has no finite maximum (the limit of the negative binomial; stated in
//   dispersion and checks). The smaller model and the profile points keep their own theta (test.smallerModel);
//   on the small-theta route all of them hold theta at the lower limit, and each ratio's seUsed is the standard error
//   behind its Wald limits (seConditional and seJoint stay those of the fitted theta).
//   Theta by side (NOTES.md, step 4): a second test fits a theta per side (each held at its one-sided profile lower
//   limit at the means above; LR / max(1, X2 / (n - p - K)) on F(., n - p - K)). Every P given (test.p, each ratio's p,
//   Holm) is the larger of the two, each ci the union of the two profile intervals (null, ciReason 'interval_not_connected',
//   when they do not touch); test.pParts / ratio.pParts and ratio.ciParts keep both, test.thetaBySide the second test;
//   value, lr, scale and waldCi stay those of the common-theta test. Withheld (testReason 'theta_by_side_not_fitted') when
//   the per-side model cannot be fitted or has no residual df (two units a side).
import { loadDist } from '../lm/boost-dist.mjs';
import { loadLinalg } from '../linalg/linalg.mjs';
import { createGlm } from '../glm/glm.mjs';
import { rowUnits, withUnits } from './units.mjs';
import { designMatrix } from '../lm/lm.mjs';
import { midranks } from '../ranks/core.mjs';
import * as ranksMod from '../ranks/index.mjs';
import { load as loadResults, pDisplay, resultClass, unitDoor } from './results.mjs';
import { superiorityInterval } from './superiority.mjs';

const ALPHA = 0.05, LEVEL = 0.95;
// nbreg with a fitted theta under NB_THETA_LOW: the P and the intervals are computed with theta held at its lower
// limit, the fitted theta times exp(-se of log theta), because a theta fitted too high makes them too narrow and at
// small theta that happens often (NOTES.md, "nbreg: small theta, step 3"). No P and no interval are given only when
// that limit cannot be found or a fit at it fails; a floor on theta is not used (it selects the liberal data sets).
export const NB_THETA_LOW = 1;
const sum = a => a.reduce((s, v) => s + v, 0);
const mean = a => sum(a) / a.length;
const refuse = (analysis, reason, extra = {}) => ({ ok: false, analysis, reason, ...extra });
const isNum = v => typeof v === 'number' && Number.isFinite(v);

// Holm (1979), step down, kept monotone (the adjusted P never falls below an earlier, smaller one).
function holm(p, size) {
  const idx = p.map((v, i) => i).sort((x, y) => p[x] - p[y]), out = p.map(() => NaN), m = Math.max(p.length, size || 0);
  let run = 0;
  idx.forEach((i, r) => { run = Math.max(run, Math.min(1, (m - r) * p[i])); out[i] = run; });
  return out;
}

// nbreg, theta by side (NOTES.md, "nbreg: theta by side, step 4"): a negative binomial log-link fit with a theta per
// observation held fixed (Infinity = Poisson), by Fisher scoring with step halving. Log-likelihood without the
// log(y!) terms; lgamma(y + theta) - lgamma(theta) is the exact sum of log(theta + j), j < y, for whole counts.
// Above BIG_Y the sums are replaced by lgamma and digamma differences (Stirling series after shifting the argument to
// 10 or more), so the cost does not grow with the counts.
const BIG_Y = 1e4, STIR = [1 / 12, -1 / 360, 1 / 1260, -1 / 1680, 1 / 1188, -691 / 360360];
const lgam = x => { let s = 0; for (; x < 10; x++) s -= Math.log(x); const z = 1 / (x * x);
  return s + (x - 0.5) * Math.log(x) - x + 0.5 * Math.log(2 * Math.PI) + STIR.reduce((t, c, k) => t + c * z ** k, 0) / x; };
const digam = x => { let s = 0; for (; x < 10; x++) s -= 1 / x; const z = 1 / (x * x);
  return s + Math.log(x) - 0.5 / x - z * (1 / 12 - z * (1 / 120 - z * (1 / 252 - z * (1 / 240 - z / 132)))); };
const lgDiff = (y, th) => { if (y > BIG_Y) return lgam(y + th) - lgam(th); let s = 0; for (let j = 0; j < y; j++) s += Math.log(th + j); return s; };
const dgDiff = (y, th) => { if (y > BIG_Y) return digam(y + th) - digam(th); let s = 0; for (let j = 0; j < y; j++) s += 1 / (th + j); return s; };
const nbLl = (y, mu, th) => {
  if (th === Infinity) return y * Math.log(mu) - mu;
  return lgDiff(y, th) - th * Math.log1p(mu / th) + (y > 0 ? y * (Math.log(mu) - Math.log(th + mu)) : 0);
};
function invSym(M) { // Gauss-Jordan with partial pivoting; null when singular (relative pivot under 1e-12)
  const n = M.length, A = M.map((r, i) => [...r, ...r.map((_, j) => (i === j ? 1 : 0))]), big = Math.max(...M.map((r, i) => Math.abs(r[i])), 1e-300);
  for (let c = 0; c < n; c++) {
    let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
    [A[c], A[p]] = [A[p], A[c]]; const d = A[c][c]; if (!(Math.abs(d) > 1e-12 * big)) return null;
    for (let j = 0; j < 2 * n; j++) A[c][j] /= d;
    for (let r = 0; r < n; r++) if (r !== c && A[r][c]) { const f = A[r][c]; for (let j = 0; j < 2 * n; j++) A[r][j] -= f * A[c][j]; }
  }
  return A.map(r => r.slice(n));
}
function nbFitObs(y, X, off, th) {
  const n = y.length, p = X[0].length, mu = new Array(n);
  const ll = m => { let s = 0; for (let i = 0; i < n; i++) s += nbLl(y[i], m[i], th[i]); return s; };
  const muOf = b => off.map((o, i) => Math.exp(o + X[i].reduce((s, v, a) => s + v * b[a], 0)));
  let beta = new Array(p).fill(0), cov = null; // X[.][0] is the intercept: start at the pooled log rate
  beta[0] = Math.log((y.reduce((s, v) => s + v, 0) + 0.5) / off.reduce((s, o) => s + Math.exp(o), 0));
  let m = muOf(beta), L = ll(m);
  for (let it = 0; it < 200; it++) {
    const w = m.map((v, i) => (th[i] === Infinity ? v : v / (1 + v / th[i])));
    const I = Array.from({ length: p }, (_, a) => Array.from({ length: p }, (_, b) => X.reduce((s, r, i) => s + w[i] * r[a] * r[b], 0)));
    cov = invSym(I); if (!cov) return { ok: false };
    const g = Array.from({ length: p }, (_, a) => X.reduce((s, r, i) => s + w[i] * r[a] * (y[i] - m[i]) / m[i], 0));
    const step = cov.map(r => r.reduce((s, v, b) => s + v * g[b], 0));
    let t = 1, nb, nm, nL;
    for (let h = 0; h < 40; h++) { nb = beta.map((v, a) => v + t * step[a]); nm = muOf(nb); nL = ll(nm); if (nL >= L - 1e-12 * (1 + Math.abs(L)) && Number.isFinite(nL)) break; t /= 2; }
    if (!Number.isFinite(nL)) return { ok: false };
    const done = Math.abs(nL - L) <= 1e-11 * (1 + Math.abs(L)); beta = nb; L = nL; m.splice(0, n, ...nm);
    if (done && it > 0) { for (let i = 0; i < n; i++) mu[i] = m[i];
      const X2 = y.reduce((s, v, i) => s + (v - m[i]) ** 2 / (th[i] === Infinity ? m[i] : m[i] + m[i] * m[i] / th[i]), 0);
      return { ok: true, beta, se: cov.map((r, a) => Math.sqrt(r[a])), logLik: L, X2, mu }; }
  }
  return { ok: false };
}
// One-sided profile-likelihood lower limit of theta for one side at fixed means: the theta under the maximum where
// 2 x (l(max) - l(theta)) = 1, searched on log theta in [1e-6, max] (the maximum taken at 1e8 when it has none).
function thetaLowerLimit(y, mu) {
  const l = th => y.reduce((s, v, i) => s + nbLl(v, mu[i], th), 0);
  // d l / d theta, written so that nothing of size 1 cancels: log(th / (th + mu)) + 1 - (y + th) / (th + mu) is
  // -log1p(mu / th) + (mu - y) / (th + mu).
  const score = th => y.reduce((s, v, i) => s + dgDiff(v, th) - Math.log1p(mu[i] / th) + (mu[i] - v) / (th + mu[i]), 0);
  // At theta = 1e8 the score is -sum((y - mu)^2 - y) / (2 theta^2) to first order, about 1e-16, which the three terms of
  // about 1e-8 each could not carry in the old form: its sign was wrong for about a third of overdispersed small-mean
  // samples, the maximum was then taken at 1e8 and the limit came out too low (0.628 where R's profile gives 0.904).
  // The sign is read from that leading term.
  const over = y.reduce((s, v, i) => s + (v - mu[i]) ** 2 - v, 0);
  let a = Math.log(1e-6), b = Math.log(1e8);
  if (over > 0) { // a finite maximum: bisection on the score
    for (let k = 0; k < 200 && b - a > 1e-12; k++) { const c = 0.5 * (a + b); if (score(Math.exp(c)) > 0) a = c; else b = c; }
  }
  const top = l(Math.exp(b)); let lo = Math.log(1e-6), hi = b;
  if (2 * (top - l(Math.exp(lo))) < 1) return 1e-6;
  for (let k = 0; k < 200 && hi - lo > 1e-10; k++) { const c = 0.5 * (lo + hi); if (2 * (top - l(Math.exp(c))) > 1) lo = c; else hi = c; }
  return Math.exp(0.5 * (lo + hi));
}

export function createGroups({ dist, ranks, glm: engineGlm, R }) {
  // Probability-of-superiority interval (superiority.mjs; default chosen in NOTES.md): ci, level, method only.
  const psInterval = (y, x) => { const r = superiorityInterval(y, x, { level: LEVEL }, { tInv: dist.tInv });
    return { ci: r.ci, level: r.level, method: r.method, ...(r.fallbackFrom ? { fallbackFrom: r.fallbackFrom } : {}), ...(r.ci ? {} : { reason: r.reason }) }; };
  // ---------------------------------------------------------------- Kruskal-Wallis with Dunn
  function kruskal(groups, options = {}) {
    const A = 'kruskal';
    if (!Array.isArray(groups) || groups.length < 3) return refuse(A, 'wrong_number_of_groups');
    for (const g of groups) if (!g || !Array.isArray(g.values) || g.values.some(v => !isNum(v))) return refuse(A, 'values_not_numbers');
    if (groups.some(g => !g.values.length)) return refuse(A, 'empty_group', { resultClass: 'C7' });
    const k = groups.length, n = groups.map(g => g.values.length), N = sum(n);
    let control = null;
    if (typeof options.control === 'string' && new Set(groups.map(g => g.name)).size !== k) return refuse(A, 'duplicate_group_names');
    if (options.control != null) {
      control = Number.isInteger(options.control) ? options.control : groups.findIndex(g => g.name === options.control);
      if (!(control >= 0 && control < k)) return refuse(A, 'control_not_a_group');
    }
    const { ranks: rk, ties } = midranks(groups.flatMap(g => g.values));
    const tieSum = sum(ties.map(t => t * t * t - t));
    if (tieSum >= N * N * N - N) return refuse(A, 'no_spread', { resultClass: 'C7' }); // every value equal: H undefined
    const R_ = [], Rbar = [];
    { let o = 0; for (let i = 0; i < k; i++) { const s = sum(rk.slice(o, o + n[i])); R_.push(s); Rbar.push(s / n[i]); o += n[i]; } }
    // Kruskal and Wallis (1952) with the tie correction.
    const Hraw = 12 / (N * (N + 1)) * sum(R_.map((r, i) => r * r / n[i])) - 3 * (N + 1);
    const H = Hraw / (1 - tieSum / (N * N * N - N)), df = k - 1, p = dist.chi2Sf(H, df);
    // Dunn (1964) on the joint ranks, tie-corrected variance (as scikit-posthocs, dunn.test).
    const varBase = N * (N + 1) / 12 - tieSum / (12 * (N - 1));
    const pairsIdx = [];
    if (control != null) { for (let j = 0; j < k; j++) if (j !== control) pairsIdx.push([control, j]); }
    // above 10 groups the all-pairs tables (a Hodges-Lehmann interval and a Mann-Whitney test a pair) are left out with a reason; H and its P are not (crash-fix-1)
    const omitted = control == null && k > 10;
    if (!omitted && control == null) { for (let i = 0; i < k; i++) for (let j = i + 1; j < k; j++) pairsIdx.push([i, j]); }
    const pairs = pairsIdx.map(([i, j]) => {
      const se = Math.sqrt(varBase * (1 / n[i] + 1 / n[j])), z = (Rbar[j] - Rbar[i]) / se;
      return { a: i, b: j, of: [j, i], meanRankDifference: Rbar[j] - Rbar[i], se, z, p: Math.min(1, 2 * dist.normSf(Math.abs(z))) };
    });
    const ph = holm(pairs.map(q => q.p), pairs.length);
    const small = n.filter(x => x < 5).length;
    pairs.forEach((q, i) => {
      const x = groups[q.b].values, y = groups[q.a].values, mn = x.length * y.length;
      q.pHolm = ph[i]; q.pShown = pDisplay(q.p).shown; q.pHolmShown = pDisplay(ph[i]).shown;
      try {
        const hl = ranks.hodgesLehmann(x, y), mw = ranks.mannWhitney(x, y);
        q.effect = { kind: 'shift', estimate: hl.estimate, ci: hl.ci, level: LEVEL, achievedLevel: hl.achievedConf, of: [q.b, q.a], method: 'hodges_lehmann_' + hl.method, adjusted: false };
        q.superiority = { estimate: mw.statistic / mn, of: [q.b, q.a], ties: 'count_half', ...psInterval(x, y) };
        q.resultClass = resultClass(hl.ci, 'difference', options.sesoi, ph[i] < ALPHA);
      } catch (e) { q.effect = { kind: 'shift', reason: e.message }; q.resultClass = ph[i] < ALPHA ? 'C0_difference' : 'C0_inconclusive'; }
    });
    // Sensitivity fixed in advance (TA-G1-3): pairwise Mann-Whitney with Holm, information only.
    let mwP, mwErr = null;
    try { mwP = omitted ? null : pairs.map(q => ranks.mannWhitney(groups[q.b].values, groups[q.a].values).p); } catch (e) { mwP = null; mwErr = String(e && e.message); }
    const mwH = mwP ? holm(mwP, pairs.length) : null;
    const sig = (arr) => arr.map(v => v < ALPHA);
    const sensitivity = omitted ? { id: null, reason: 'pairs_not_listed_above_10_groups' } : !mwP ? { id: null, reason: 'mann_whitney_failed', detail: mwErr } : { id: 'pairwise_mann_whitney_holm', basis: 'ta_g1_3', information: true,
      result: { pairs: pairs.map((q, i) => ({ a: q.a, b: q.b, p: mwP[i], pHolm: mwH[i], pHolmShown: pDisplay(mwH[i]).shown })) },
      sameClass: sig(mwH).every((s, i) => s === sig(ph)[i]) };
    return { ok: true, analysis: A, scale: 'raw',
      groups: groups.map((g, i) => ({ name: g.name, n: n[i], median: R.medianOf(g.values), meanRank: Rbar[i] })),
      effect: { kind: 'epsilon_squared', estimate: H / (N - 1), ci: null, reason: 'interval_not_built', method: 'tomczak_tomczak_2014' },
      test: { statistic: 'H', value: H, rawH: Hraw, df, sided: 'two', alpha: ALPHA, ties: tieSum > 0, method: 'chi_squared_approximation', ...pDisplay(p) },
      follow: { method: 'dunn_joint_ranks', adjustment: 'holm_monotone', family: control != null ? 'against_control' : 'all_pairs', control, size: omitted ? k * (k - 1) / 2 : pairs.length, pairs, ...(omitted ? { listed: false, reason: 'pairs_not_listed_above_10_groups', groups: k, pairCount: k * (k - 1) / 2 } : {}) },
      resultClass: p < ALPHA ? 'C0_difference' : 'C0_inconclusive',
      checks: [{ id: 'units_per_group', value: Math.min(...n), threshold: 5, outcome: small ? 'chi_squared_rough' : 'ok', switchesTest: false }],
      sensitivity, counts: { byGroup: n, total: N } };
  }

  // ---------------------------------------------------------------- both sexes inside every holder
  // One value per holder and sex side: the mean of that sex in the holder. Main: the plain mean of the two
  // sex means, Welch between the sides. Interaction: female minus male in each holder, Welch between the sides.
  function splitsex(data, options = {}) {
    const A = 'splitsex';
    if (!data || !Array.isArray(data.sides) || data.sides.length !== 2 || !Array.isArray(data.rows)) return refuse(A, 'wrong_number_of_groups');
    const { sides, rows } = data;
    if (rows.some(q => !q || !isNum(q.value))) return refuse(A, 'values_not_numbers');
    if (rows.some(q => q.holder == null || String(q.holder).trim() === '' || q.sex == null || String(q.sex).trim() === '')) return refuse(A, 'missing_holder_or_sex');
    if (rows.some(q => !sides.includes(q.side))) return refuse(A, 'side_not_valid');
    const lv = [...new Set(rows.map(q => q.sex))].sort((a, b) => (/^f/i.test(b) - /^f/i.test(a)) || String(a).localeCompare(String(b)));
    if (lv.length !== 2) return refuse(A, 'sex_not_two_levels', { levels: lv.length });
    let left = 0; const leftBySide = [0, 0];
    const H = sides.map((sd, si) => {
      const mine = rows.filter(q => q.side === sd), out = [];
      for (const h of new Set(mine.map(q => q.holder))) {
        const m = lv.map(l => mine.filter(q => q.holder === h && q.sex === l).map(q => q.value));
        if (m.some(g => !g.length)) { left++; leftBySide[si]++; continue; }
        const mm = m.map(mean); out.push({ avg: (mm[0] + mm[1]) / 2, diff: mm[0] - mm[1] });
      }
      return out;
    });
    if (H.some(g => g.length < 2)) return refuse(A, 'fewer_than_2_holders_with_both_sexes', { resultClass: 'C7', holdersLeftOut: left });
    // each value is one holder (the unit of this analysis): said to welch, so its result counts holders and gives no unit warning
    const mk = key => sides.map((nm, i) => ({ name: nm, values: H[i].map(o => o[key]), holders: H[i].map((_, j) => i + ':' + j) }));
    const main = R.welch(mk('avg'), { sesoi: options.sesoi }), inter = R.welch(mk('diff'), {});
    return { ok: true, analysis: A, scale: 'raw', sexLevels: lv, main, interaction: inter,
      // the rule for the interaction interval is still owed (SETTLED.md, "Still owed"): shown as provisional
      interactionNote: { interval: 'welch_on_holder_differences', provisional: true, of: [1, 0], difference_of: [lv[0], lv[1]] },
      resultClass: main.ok ? main.resultClass : 'C7',
      counts: { holdersByGroup: H.map(g => g.length), holdersLeftOut: left, holdersLeftOutByGroup: leftBySide, rows: rows.length } };
  }

  // ---------------------------------------------------------------- negative binomial regression
  const poissonOf = f => f.pearsonChi2 / f.dfResidual;
  // The experimental unit of each row: `holders` (or `holder`) with the data or in the options, a label per row (units.mjs).
  // It goes to every fit (glm.mjs, model.units): rows that share a unit are refused ('units_repeated', with units, rows,
  // instead 'gee'); the result has units { stated, n, rows } and, when no unit is named, the warning
  // 'assumes_each_value_is_a_separate_unit'.
  function nbreg(data, options = {}) {
    const o = options !== null && typeof options === 'object' ? options : {};
    const u = data && Array.isArray(data.y) ? rowUnits(data.y.length, null, data, o) : { units: undefined };
    if (u.reason) return refuse('nbreg', u.reason);
    const U = withUnits(engineGlm, u.units);
    let r;
    try { r = nbregCore(data, o, U.glm); } catch (e) { r = refuse('nbreg', 'fit_failed', { detail: String(e && e.message) }); }
    return U.finish(r, 'nbreg');
  }
  function nbregCore(data, options, glm) {
    const A = 'nbreg';
    if (!data || !Array.isArray(data.sides) || data.sides.length < 2 || !Array.isArray(data.y)) return refuse(A, 'wrong_number_of_sides');
    const { sides, y, exposure, side } = data, cov = data.covariates || {}, n = y.length, K = sides.length;
    if (!Array.isArray(exposure) || !Array.isArray(side) || exposure.length !== n || side.length !== n) return refuse(A, 'columns_differ_in_length');
    if (y.some(v => !Number.isInteger(v) || v < 0)) return refuse(A, 'values_not_counts');
    if (exposure.some(v => !isNum(v) || v <= 0)) return refuse(A, 'exposure_not_positive');
    if (side.some(s => !Number.isInteger(s) || s < 0 || s >= K)) return refuse(A, 'side_not_valid');
    const covNames = Object.keys(cov);
    for (const c of covNames) if (!Array.isArray(cov[c]) || cov[c].length !== n || cov[c].some(v => v == null || (typeof v === 'number' && !Number.isFinite(v)))) return refuse(A, 'covariate_bad');
    const nBy = sides.map((_, i) => side.filter(s => s === i).length);
    if (nBy.some(x => !x)) return refuse(A, 'empty_group', { resultClass: 'C7' });
    const pad = i => 'L' + String(i).padStart(2, '0'), cn = covNames.map((_, j) => 'c' + (j + 1));
    const d = { y, off: exposure.map(Math.log), side: side.map(pad) };
    covNames.forEach((c, j) => { d[cn[j]] = cov[c]; });
    const sideCols = sides.slice(1).map((_, i) => 'side' + pad(i + 1));
    const model = (family, terms, extra = {}) => ({ response: 'y', terms, family, offset: 'off', ...extra });
    const counts = { byGroup: nBy, total: n, totalCount: sides.map((_, i) => sum(y.filter((_, r) => side[r] === i))), totalExposure: sides.map((_, i) => sum(exposure.filter((_, r) => side[r] === i))) };

    // Poisson is the negative binomial with theta at infinity (alpha 0). A fit whose theta has no finite maximum is
    // therefore the Poisson fit; but each fit finds its own theta. When the full model lands on Poisson, the smaller
    // model and every point of a profile are still fitted as negative binomial, and take the Poisson limit only if
    // their own theta has no finite maximum either (as anova on two MASS::glm.nb fits; a Poisson smaller model
    // would understate its likelihood and overstate the evidence). Both log-likelihoods are complete, so they compare.
    // If the search for theta stalls instead (a very large but finite theta, where the likelihood is flat), theta is
    // found by a bounded search on log theta with theta held in each fit: a grid, then golden section round the best
    // point; the Poisson fit is taken when it is at least as likely. Used for the smaller model and profile points.
    let stalls = 0; // refits settled by the bounded search
    const fitLim = (terms, dd = d, bounded = true) => {
      let f = glm.fit(model('negativeBinomial', terms), dd), limit = false;
      if (!f.ok && f.reason === 'no-overdispersion') { f = glm.fit(model('poisson', terms), dd); limit = true; }
      else if (!f.ok && f.reason === 'not-converged' && bounded) { stalls++;
        const at = t => { const g = glm.fit(model('negativeBinomial', terms, { theta: Math.exp(t), dispersion: 'fixed' }), dd); return g.ok ? g : null; };
        const ll = g => (g ? g.logLik : -Infinity), LO = Math.log(1e-3), HI = Math.log(1e8), N = 44, h = (HI - LO) / N;
        let best = null, bt = LO;
        for (let k = 0; k <= N; k++) { const g = at(LO + k * h); if (ll(g) > ll(best)) { best = g; bt = LO + k * h; } }
        if (best) {
          const gr = (Math.sqrt(5) - 1) / 2; let a = Math.max(LO, bt - h), b = Math.min(HI, bt + h), c = b - gr * (b - a), e = a + gr * (b - a), fc = at(c), fe = at(e);
          for (let k = 0; k < 60 && b - a > 1e-9; k++) {
            if (ll(fc) >= ll(fe)) { b = e; e = c; fe = fc; c = b - gr * (b - a); fc = at(c); } else { a = c; c = e; fc = fe; e = a + gr * (b - a); fe = at(e); }
          }
          for (const g of [fc, fe]) if (ll(g) > ll(best)) best = g;
        }
        const po = glm.fit(model('poisson', terms), dd);
        if (po.ok && po.logLik >= ll(best)) { f = po; limit = true; } else if (best) f = best;
      }
      return { f, limit };
    };
    const full = fitLim(['side', ...cn], d, false), big = full.f, family = full.limit ? 'poisson' : 'negative_binomial';
    if (!big.ok) return refuse(A, big.reason, { counts, ...(big.separation ? { separation: big.separation } : {}) });
    if (!(big.dfResidual > 0)) return refuse(A, 'no_residual_df', { counts });
    // Small theta (NOTES.md, step 3): theta held at its lower limit in the full model, the smaller model and every
    // profile point; `ref` is the fit the statistics are taken from. The estimates stay those of the fitted theta.
    const seLog = !full.limit && big.theta < NB_THETA_LOW && big.seTheta > 0 ? big.seTheta / big.theta : null;
    const thetaLow = seLog == null ? null : big.theta * Math.exp(-seLog);
    const fixed = terms => glm.fit(model('negativeBinomial', terms, { theta: thetaLow, dispersion: 'fixed' }), d);
    const lowFits = thetaLow > 0 ? [fixed(['side', ...cn]), fixed(cn)] : null;
    // withheld: the lower limit is not known (no standard error of theta), or a fit at the lower limit failed
    const low = !!lowFits && lowFits.every(f => f.ok);
    let hold = !full.limit && big.theta < NB_THETA_LOW && !low ? 'overdispersion_extreme' : null;
    const fitT = low ? (terms, dd = d) => ({ f: glm.fit(model('negativeBinomial', terms, { theta: thetaLow, dispersion: 'fixed' }), dd), limit: false }) : fitLim;
    const ref = low ? lowFits[0] : big;
    const less = low ? { f: lowFits[1], limit: false } : fitLim(cn), small = less.f;
    if (!small.ok) return refuse(A, small.reason, { counts });
    const lrOf = f => Math.max(0, 2 * (ref.logLik - f.logLik));
    const cmp = { statistic: lrOf(small), df: small.dfResidual - big.dfResidual }; // the rank difference: a covariate may already span a side
    if (!(cmp.df > 0)) return refuse(A, 'sides_not_separable_from_covariates', { counts });
    // Reference (NOTES.md, "nbreg: size at small samples, step 2"): on chi-squared the LR rejects a true null too
    // often at small samples, because theta by maximum likelihood understates the overdispersion. Every LR statistic
    // is therefore divided by `scale`, the larger of 1 and the Pearson chi-squared of the full fit (at the theta the test uses: its fitted
    // theta) over the reference df, and referred to F on that df: the model test to F(df, reference df), each side
    // and the profile limits to F(1, reference df). Reference df: the residual df, less 1 when a finite theta was
    // estimated (theta is a fitted parameter); on the Poisson limit no theta was estimated and nothing is taken off.
    const dfRes = big.dfResidual - (full.limit ? 0 : 1);
    if (!(dfRes > 0)) return refuse(A, 'no_residual_df', { counts });
    const pearsonRatio = ref.pearsonChi2 / dfRes, scale = Number.isFinite(pearsonRatio) ? Math.max(1, pearsonRatio) : 1;
    cmp.f = cmp.statistic / cmp.df / scale; cmp.p = dist.fSf(cmp.f, cmp.df, dfRes);
    const idx = nm => big.names.indexOf(nm), crit = dist.tInv(1 - (1 - LEVEL) / 2, dfRes);
    // Profile of one side's coefficient with theta re-estimated (or at its limit; held at thetaLow on the small-theta route) at every point: the side held by
    // the offset, the other sides as 0/1 columns. Used when the full model is the Poisson limit, and for any limit
    // the engine's profile could not finish because theta ran to infinity on the way.
    const limitOf = (root, est, se, sign, cut = crit) => { // a profile limit: bracket outwards from the estimate, then bisect
      const tol = 1e-10 * (Math.abs(est) + se), bound = 1000 * Math.max(Math.abs(est), se);
      let lo = est, step = cut * se, hi = null;
      for (let k = 0; k < 60 && hi == null; k++) {
        let b = est + sign * Math.min(step, bound), r = root(b);
        for (let t = 0; t < 8 && Number.isNaN(r); t++) { b = 0.5 * (b + lo); r = root(b); } // a failed refit: come back towards the last good point
        if (Number.isNaN(r)) return { limit: NaN, reason: 'refit-failed' };
        if (sign * r >= cut) hi = b;
        else if (step >= bound) return { limit: sign * Infinity, open: true };
        else { lo = b; step *= 2; }
      }
      if (hi == null) return { limit: sign * Infinity, open: true };
      for (let k = 0; k < 200 && Math.abs(hi - lo) > tol; k++) { // bisection: the profile is continuous where a refit changes family
        const mid = 0.5 * (lo + hi), r = root(mid);
        if (Number.isNaN(r)) return { limit: NaN, reason: 'refit-failed' };
        if (sign * r >= cut) hi = mid; else lo = mid;
      }
      return { limit: 0.5 * (lo + hi) };
    };
    const dummy = i => side.map(s => (s === i ? 1 : 0));
    const profileLim = (i) => {
      const others = [], dd = { ...d }, x = dummy(i), est = ref.coefficients[idx(sideCols[i - 1])], se = ref.se[idx(sideCols[i - 1])];
      for (let k = 1; k < K; k++) if (k !== i) { dd['s' + k] = dummy(k); others.push('s' + k); }
      const root = (b) => { // signed root of the likelihood-ratio statistic at the value b; NaN when the refit fails
        const g = fitT([...others, ...cn], { ...dd, off: d.off.map((o, r) => o + b * x[r]) }).f;
        return g.ok ? Math.sign(b - est) * Math.sqrt(lrOf(g) / scale) : NaN;
      };
      const limit = sign => limitOf(root, est, se, sign);
      const lower = limit(-1), upper = limit(1), r0 = root(0);
      return { name: sideCols[i - 1], lower: lower.limit, upper: upper.limit, lowerOpen: !!lower.open, upperOpen: !!upper.open, thetaReestimated: !low,
        lr: Number.isNaN(r0) ? { statistic: NaN, p: NaN } : { statistic: r0 * r0, p: dist.fSf(r0 * r0, 1, dfRes) } };
    };
    const unfinished = q => Number.isNaN(q.lower) || Number.isNaN(q.upper) || Number.isNaN(q.lr.p);
    const prof = (full.limit ? sideCols.map((_, i) => profileLim(i + 1)) : glm.profile(ref, { which: sideCols, reference: { scale, df: dfRes } }))
      .map((q, i) => (!full.limit && unfinished(q) ? profileLim(i + 1) : q));
    // A P that cannot be found is a refusal. A limit that cannot be found (with 1 or 2 reference df the cutoff is so far
    // out that the refits fail first) leaves that ratio without an interval, stated; its estimate and P stay.
    if (!hold && prof.some(q => Number.isNaN(q.lr.p))) return refuse(A, 'profile_failed', { counts });
    // Theta by side (NOTES.md, "nbreg: theta by side, step 4"): one theta for all sides understates the variance of a
    // side whose counts are more overdispersed, and the test above is then liberal (up to 18% at 6 + 20 units). A second
    // test fits a theta per side, each held at its one-sided profile-likelihood lower limit (2 x drop in log-likelihood
    // = 1) at the means of `ref`; its LR / max(1, X2 / (n - p - K)) is referred to F(., n - p - K) and its profile
    // limits use the same cutoff with theta and scale held. Every P is the larger of the two, each interval the union of
    // the two (none when they do not touch), so an interval still excludes 1 exactly when its P is under 0.05. Withheld
    // (testReason 'theta_by_side_not_fitted') when the per-side model cannot be fitted or has no residual df.
    const bySide = hold ? null : (() => {
      const D = designMatrix({ response: 'y', terms: ['side', ...cn] }, d), gone = new Set(big.aliased.map(a => a.column)); // the full fit's aliased columns are left out
      const live = D.names.map((nm, a) => (gone.has(nm) ? -1 : a)).filter(a => a >= 0), names2 = live.map(a => D.names[a]);
      const X = D.X.map(r => live.map(a => r[a])), p = live.length, dfK = n - p - K, cols = sideCols.map(nm => names2.indexOf(nm));
      if (!(dfK > 0) || cols.some(c => c < 0)) return null;
      const thetas = sides.map((_, k) => { const ii = side.map((s, i) => (s === k ? i : -1)).filter(i => i >= 0); return thetaLowerLimit(ii.map(i => y[i]), ii.map(i => ref.fitted[i])); });
      const th = side.map(k => thetas[k]), full2 = nbFitObs(y, X, d.off, th);
      if (!full2.ok) return null;
      const without = (drop, shift) => nbFitObs(y, X.map(r => r.filter((_, a) => !drop.includes(a))), shift ? d.off.map((o, i) => o + shift[i]) : d.off, th);
      // the smaller model: the covariates alone, its own aliased columns left out (the df is the rank difference, as above)
      const D0 = designMatrix({ response: 'y', terms: cn }, d), gone0 = new Set(small.aliased.map(a => a.column));
      const live0 = D0.names.map((nm, a) => (gone0.has(nm) ? -1 : a)).filter(a => a >= 0);
      if (p - live0.length !== cmp.df) return null;
      const none = nbFitObs(y, D0.X.map(r => live0.map(a => r[a])), d.off, th); if (!none.ok) return null;
      const sc = Math.max(1, full2.X2 / dfK), cut = dist.tInv(1 - (1 - LEVEL) / 2, dfK), lr = Math.max(0, 2 * (full2.logLik - none.logLik));
      const per = cols.map((c) => {
        const est = full2.beta[c], se = full2.se[c];
        const root = b => { const g = without([c], X.map(r => b * r[c])); return g.ok ? Math.sign(b - est) * Math.sqrt(Math.max(0, 2 * (full2.logLik - g.logLik)) / sc) : NaN; };
        const r0 = root(0); if (Number.isNaN(r0)) return null;
        const lo = limitOf(root, est, se, -1, cut), hi = limitOf(root, est, se, 1, cut);
        return { estimate: est, value: r0 * r0, p: dist.fSf(r0 * r0, 1, dfK), lower: lo.limit, upper: hi.limit };
      });
      if (per.some(q => !q)) return null;
      const f = lr / cmp.df / sc;
      return { thetas, scale: sc, referenceDf: dfK, lr, lrDf: cmp.df, value: f, df: [cmp.df, dfK], p: dist.fSf(f, cmp.df, dfK), per };
    })();
    if (!hold && !bySide) hold = 'theta_by_side_not_fitted';
    const noLimit = q => Number.isNaN(q.lower) || Number.isNaN(q.upper);
    const pois = glm.fit(model('poisson', ['side', ...cn]), d);
    const ratios = sideCols.map((nm, i) => {
      const pr = prof.find(q => q.name === nm), j = idx(nm), b = big.coefficients[j], se = big.se[j];
      const seJ = big.seJoint ? big.seJoint[j] : se, z = crit * Math.sqrt(scale);
      return { side: i + 1, of: [i + 1, 0], estimate: Math.exp(b), logEstimate: b, ci: [Math.exp(pr.lower), Math.exp(pr.upper)], open: [pr.lowerOpen, pr.upperOpen], level: LEVEL, method: 'profile_likelihood',
        waldCi: [Math.exp(b - z * ref.se[j]), Math.exp(b + z * ref.se[j])], seConditional: se, seJoint: seJ, seUsed: ref.se[j], seDiffer: Math.abs(se - seJ) > 1e-3 * se,
        statistic: 'F', value: pr.lr.statistic, df: [1, dfRes], p: pr.lr.p, pShown: pDisplay(pr.lr.p).shown };
    });
    // the larger P of the two tests; the union of the two intervals (NOTES.md, step 4)
    const union = [];
    if (!hold) ratios.forEach((r, i) => {
      const q = bySide.per[i], a = r.ci, b = [Math.exp(q.lower), Math.exp(q.upper)];
      r.pParts = { commonTheta: r.p, thetaBySide: q.p }; r.p = Math.max(r.p, q.p); r.pShown = pDisplay(r.p).shown;
      r.ciParts = { commonTheta: a.slice(), thetaBySide: b }; r.thetaBySideEstimate = Math.exp(q.estimate);
      const bad = [...a, ...b].some(Number.isNaN), apart = !bad && Math.max(a[0], b[0]) > Math.min(a[1], b[1]);
      union[i] = bad ? 'interval_not_computed' : apart ? 'interval_not_connected' : null;
      if (!bad && !apart) { r.ci = [Math.min(a[0], b[0]), Math.max(a[1], b[1])]; r.open = [!(r.ci[0] > 0), !Number.isFinite(r.ci[1])]; }
    });
    if (K > 2) { const h = holm(ratios.map(r => r.p), ratios.length); ratios.forEach((r, i) => { r.pHolm = h[i]; r.pHolmShown = pDisplay(h[i]).shown; }); }
    const cls = (r, ex) => resultClass(r.ci, 'ratio', options.sesoi, ex);
    ratios.forEach(r => { r.resultClass = cls(r, K > 2 ? r.pHolm < ALPHA : undefined); });
    if (hold) ratios.forEach(r => { for (const k of ['ci', 'open', 'waldCi', 'statistic', 'value', 'df', 'p', 'pShown', 'pHolm', 'pHolmShown']) if (k in r) r[k] = null; r.reason = hold; r.resultClass = 'C7'; });
    else ratios.forEach((r, i) => { const why = noLimit(prof.find(q => q.name === sideCols[i])) ? 'interval_not_computed' : union[i];
      if (why) Object.assign(r, { ci: null, open: null, ciReason: why, resultClass: 'not_computable' }); });

    // Sensitivity fixed in advance: quasi-Poisson (dispersion estimated, t reference), same terms.
    let sensitivity;
    // On the Poisson-limit path its dispersion is not allowed below 1: a sample that shows no overdispersion is no
    // evidence of underdispersion, and a dispersion under 1 would make the sensitivity narrower than Poisson.
    const quasi = { dispersion: 'estimate', ...(full.limit ? { dispersionFloor: 1 } : {}) };
    const qp = glm.fit(model('poisson', ['side', ...cn], quasi), d);
    // Withheld: the quasi-Poisson P and intervals are not shown either (they would stand in for the withheld result).
    if (hold) sensitivity = { id: 'quasi_poisson', basis: 'ta_g11_1', result: null, reason: hold, sameClass: null };
    else if (!qp.ok) sensitivity = { id: null, reason: qp.reason };
    else {
      const qprof = glm.profile(qp, { which: sideCols }), qsmall = glm.fit(model('poisson', cn, quasi), d), qc = qsmall.ok ? glm.compare(qsmall, qp) : null;
      const rr = sideCols.map((nm, i) => { const pr = qprof.find(q => q.name === nm); const ok = !Number.isNaN(pr.lower) && !Number.isNaN(pr.upper); // a limit that cannot be found: no interval, stated
        return { side: i + 1, estimate: Math.exp(qp.coefficients[idx(nm)]), ci: ok ? [Math.exp(pr.lower), Math.exp(pr.upper)] : null, ...(ok ? {} : { ciReason: 'interval_not_computed' }), p: pr.lr.p }; });
      const qh = holm(rr.map(r => r.p), rr.length);
      sensitivity = { id: 'quasi_poisson', basis: 'ta_g11_1', result: { ratios: rr, dispersion: qp.dispersion, dispersionFloor: full.limit ? 1 : null, dispersionUnfloored: full.limit ? qp.dispersionUnfloored : qp.dispersion, df: qp.dfResidual, p: qc ? qc.p : null, pShown: qc ? pDisplay(qc.p).shown : null },
        sameClass: hold || ratios.some(r => !r.ci) || rr.some(r => !r.ci) ? null : rr.every((r, i) => resultClass(r.ci, 'ratio', options.sesoi, K > 2 ? qh[i] < ALPHA : undefined) === ratios[i].resultClass) };
    }
    const theta = family === 'poisson' ? null : big.theta;
    const lrTest = { statistic: 'F', value: cmp.f, df: [cmp.df, dfRes], type: 'F', sided: 'two', alpha: ALPHA, method: 'likelihood_ratio_f_pearson_scaled', lr: cmp.statistic, lrDf: cmp.df, scale, referenceDf: dfRes, thetaCounted: !full.limit, ...pDisplay(bySide ? Math.max(cmp.p, bySide.p) : cmp.p),
      combination: 'larger_p_common_and_by_side', pParts: { commonTheta: cmp.p, thetaBySide: bySide ? bySide.p : null },
      thetaBySide: bySide ? { statistic: 'F', value: bySide.value, df: bySide.df, lr: bySide.lr, lrDf: bySide.lrDf, scale: bySide.scale, referenceDf: bySide.referenceDf, thetas: bySide.thetas, thetaBasis: 'profile_lower_limit', p: bySide.p } : null,
      thetaBasis: full.limit ? null : low ? 'lower_limit' : 'estimate', thetaUsed: full.limit ? null : low ? thetaLow : big.theta,
      smallerModel: less.limit ? 'poisson' : 'negative_binomial', smallerTheta: less.limit ? null : low ? thetaLow : small.theta };
    return { ok: true, analysis: A, scale: 'log', family, link: 'log', offset: 'log_exposure',
      groups: sides.map((nm, i) => ({ name: nm, n: nBy[i], totalCount: counts.totalCount[i], totalExposure: counts.totalExposure[i], rate: counts.totalCount[i] / counts.totalExposure[i] })),
      terms: covNames,
      effect: { kind: 'ratio', what: 'rate_ratio', ratios, level: LEVEL, method: 'profile_likelihood', estimate: ratios[0].estimate, ci: ratios[0].ci, of: [1, 0] },
      test: hold ? null : lrTest, ...(hold ? { testReason: hold, cautions: [{ id: hold, on: 'test' }], lr: { statistic: 'LR', value: cmp.statistic, df: cmp.df, basis: 'information' } } : {}),
      // On the Poisson limit the sample showed no overdispersion; that is not evidence that there is none, and among
      // such samples a true null is rejected more often than 5% when the counts are in truth overdispersed (NOTES.md).
      ...(family === 'poisson' ? { cautions: [{ id: 'overdispersion_not_estimable', on: 'test' }] } : {}),
      resultClass: hold ? 'C7' : ratios[0].resultClass,
       dispersion: { alpha: family === 'poisson' ? 0 : 1 / theta, theta, thetaInfinite: family === 'poisson', thetaLower: thetaLow, seLogTheta: seLog, thetaBySide: bySide ? bySide.thetas : null, poissonPathCiChecked: true, thetaSearchBounded: stalls, seTheta: big.seTheta == null ? null : big.seTheta, pearsonRatio: Number.isFinite(poissonOf(big)) ? poissonOf(big) : null, model: family },
      checks: [
        { id: 'overdispersion', method: 'pearson_chi_squared_over_df', on: 'poisson_fit', statistic: 'ratio', value: pois.ok ? poissonOf(pois) : null, outcome: 'shown', switchesTest: false },
        ...(family === 'poisson' ? [{ id: 'alpha_at_zero', method: 'negative_binomial_profile', outcome: 'poisson_fitted', smallerModel: less.limit ? 'poisson' : 'negative_binomial',
          caution: 'overdispersion_not_estimable', anticonservative: true, switchesTest: false }] : []),
        { id: 'se_convention', conditional: ratios.map(r => r.seConditional), joint: ratios.map(r => r.seJoint), outcome: ratios.some(r => r.seDiffer) ? 'differ' : 'agree', switchesTest: false }],
      sensitivity, counts };
  }

  return { kruskal: unitDoor('kruskal', kruskal), splitsex, nbreg, holm, ANALYSES: ['kruskal', 'splitsex', 'nbreg'] };
}

// In Node the linear algebra bytes are read from `../linalg/pkg`; in a browser pass them: load({ linalgBytes }).
let pending = null;
export function load(options = {}) {
  if (!pending) pending = (async () => {
    const [dist, R] = await Promise.all([loadDist(options.distBytes), loadResults(options)]);
    let bytes = options.linalgBytes;
    if (!bytes) { const { readFileSync } = await import('node:fs'); bytes = readFileSync(new URL('../linalg/pkg/tally_linalg.wasm', import.meta.url)); }
    const la = await loadLinalg(bytes);
    const median = a => { const s = [...a].sort((x, y) => x - y), h = s.length >> 1; return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2; };
    return createGroups({ dist, ranks: await ranksMod.load(options.distBytes), glm: createGlm({ la, dist }), R: { welch: R.welch, medianOf: median } });
  })().catch(e => { pending = null; throw e; });
  return pending;
}
