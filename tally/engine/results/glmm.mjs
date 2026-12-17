// Tally engine, results: generalised linear mixed models (catalogue row 7.13) and MAIHDA (row 7.16), batch 20.
// MIT, Copyright (c) 2026 Daniel Brady. Clean-room, from the formulas of Breslow and Clayton (1993, JASA 88:9-25, the model),
// Pinheiro and Bates (1995, J Comput Graph Stat 4:12-35, Laplace and adaptive Gauss-Hermite quadrature), Bates et al. (2015,
// J Stat Softw 67(1), the spherical random effects u, b = Lambda u, as mathematics), Golub and Welsch (1969, Math Comp
// 23:221-230, the quadrature nodes), Bolker et al. (2009, Trends Ecol Evol 24:127-135, the Pearson overdispersion check),
// Evans et al. (2018, SSM Popul Health 4:64-73) and Merlo (2018, Soc Sci Med 203:74-80) for MAIHDA. No code of lme4,
// glmmTMB or any other GLMM program was read.
//
//   createGlmm({ dist, mixed })
//   .glmm({ y, trials, offset, x: { name: numbers }, factors: { name: labels }, groups: { name: labels }, slope, nested },
//         { family, nAGQ, level })
//   .maihda({ y, strata: { name: labels } }, { outcome, nAGQ, level })
//
// glmm. y counts (poisson, negative_binomial: NB2, Var = mu + mu^2 / theta, log link) or successes out of trials (binomial,
// logit link; trials default 1). Fixed part: intercept, the numeric columns x and treatment-coded factors (first sorted level
// the reference). Random part: an intercept for each of one or two grouping factors (crossed, or nested with nested: true,
// when the second is coded as a level within the first), and optionally a random slope of one x column on the first factor
// (correlated with its intercept). Marginal likelihood L = prod over clusters of the integral of prod_i f(y_i | u) phi(u) du:
//   Laplace (nAGQ 1): log L = sum_i log f(y_i | u^) - |u^|^2 / 2 - log det(H) / 2, u^ the mode found by Newton steps on each
//     connected block of random effects, H = I + Lambda' Z' W Z Lambda with W the observed information of each row (equal to
//     the Fisher weights for the canonical poisson and binomial links);
//   adaptive Gauss-Hermite quadrature (nAGQ 2 to 25; one grouping factor, no slope): for each cluster
//     L_j = s_j / sqrt(pi) sum_k w_k exp(x_k^2) exp(g_j(u^_j + sqrt(2) s_j x_k)), s_j = H_j^(-1/2), g_j the log integrand.
// The log-likelihood keeps every constant (log y!, log choose(m, y)). Estimates maximise log L over the fixed effects, the
// log SDs (and Cholesky factor of a slope term) and log theta, by BFGS on central-difference gradients, then Newton steps
// on the central-difference Hessian, whose inverse gives the Wald SEs (z, P two-sided, interval at level). A random-intercept
// SD that falls below 1e-4 is set to zero and the rest refitted (singular: true; the model is then the GLM for that term).
// Overdispersion (poisson): Pearson chi-square at the conditional modes over n minus the parameters, approximate (Bolker 2009).
//
// maihda. Strata = every combination of the strata columns present. Null model: outcome ~ 1 + (1 | stratum); main-effects
// model: outcome ~ the strata columns as factors + (1 | stratum). Continuous outcome: linear mixed model by REML
// (engine/mixed); binary (0/1 values): the binomial GLMM above. VPC = sigma_u^2 / (sigma_u^2 + sigma_e^2), sigma_e^2 =
// pi^2 / 3 for binary (latent scale, Merlo 2018); PCV = (sigma_u,null^2 - sigma_u,main^2) / sigma_u,null^2. Stratum
// predictions x_j' b + u_j with prediction-error variance from the mixed-model equations,
// [x_j; e_j]' C^-1 [x_j; e_j], C = [[X'WX, X'WZ], [Z'WX, Z'WZ + I / sigma_u^2]] (W = I / sigma_e^2 for a continuous outcome,
// the binomial weights at the modes for binary: approximate); intervals x' b + u_j +- z SE, as probabilities for binary
// (inverse logit of the limits). The stratum effect u_j of the main-effects model (the part not explained additively) is
// given with its interval. Binary: AUC of the predicted stratum probabilities of each model (Merlo 2018, discriminatory
// accuracy; Mann-Whitney with ties as one half).
//
// Rounding and bad input: x columns whose spread is zero by zerotest.mjs ssIsZero (as [0.1, 0.3 - 0.2]) are refused; number
// labels equal up to rounding are refused (sb20kit labels); a continuous outcome with no spread, or fitted exactly
// (rssIsZero), is refused. Binomial with a fitted probability within 1e-8 of 0 or 1 in the GLM start is refused as
// perfect_separation; a count factor level fitted at zero as level_all_zero.
// Work caps (refused before any fitting): n <= 1e5, at most 30 fixed columns, 5000 random-effect levels, 120 effects in one
// connected block (crossed factors), and an estimated work below WORK_MAX (about 1 to 2 s at the cap; each of the two MAIHDA
// binary fits: the null model half, the main-effects model 0.8, timed in fix round 1 of batch 20 at about 1e-9 s per unit
// for both fits together; a continuous MAIHDA n (p + 1)^2 40 <= 1e8).
// Refusals { ok: false, analysis, reason }: bad_family, bad_nagq, bad_level, values_missing, lengths_differ, missing_values,
// values_not_numbers, counts_not_whole, trials_not_whole, trials_need_binomial, too_few_rows, fit_failed (a fault caught), successes_above_trials, all_zero_counts, no_variation, constant_column, bad_name,
// groups_needed, too_many_groups, too_few_levels, group_with_one_row, agq_needs_one_random_intercept, bad_slope,
// fixed_columns_collinear, perfect_separation, level_all_zero, start_not_found, not_converged, hessian_not_positive_definite,
// slope_variance_singular, too_large, too_much_work; maihda also bad_outcome, strata_needed, too_few_strata, outcome_not_binary,
// no_spread, exact_fit, model_not_fitted, df_not_available, variance_not_identified (engine/mixed reasons in the module's codes).
import { refuse, plain, isList, fin, lgamma, lchoose } from './sbkit.mjs';
import { cholesky, cholSolve, cholLogDet, symEigen } from './sb10kit.mjs';
import { invert } from './regkit.mjs';
import { ssIsZero, rssIsZero, sumSquares, isConstant } from './zerotest.mjs';
import { labels, blank, engineRefusal } from './sb20kit.mjs';

export const WORK_MAX = 2e9;
const LOG_SD_ZERO = Math.log(1e-4);

// Gauss-Hermite nodes and log weights for weight exp(-x^2): Golub-Welsch eigenvalues, polished by Newton steps on the
// orthonormal Hermite recurrence (p_j = sqrt(2/j) x p_{j-1} - sqrt((j-1)/j) p_{j-2}, p_0 = pi^(-1/4), p_n' = sqrt(2n) p_{n-1},
// w = 2 / p_n'^2).
export function gaussHermite(n) {
  if (n === 1) return { x: [0], logw: [0.5 * Math.log(Math.PI)] };
  const J = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => (Math.abs(i - j) === 1 ? Math.sqrt(Math.max(i, j) / 2) : 0)));
  const xs = Array.from(symEigen(J, false).values), logw = [];
  for (let k = 0; k < n; k++) {
    let x = xs[k], dp = 1;
    for (let it = 0; it < 10; it++) {
      let p0 = Math.PI ** -0.25, p1 = Math.SQRT2 * x * p0;
      for (let j = 2; j <= n; j++) { const p2 = Math.sqrt(2 / j) * x * p1 - Math.sqrt((j - 1) / j) * p0; p0 = p1; p1 = p2; }
      dp = Math.sqrt(2 * n) * p0;
      const step = p1 / dp; x -= step;
      if (Math.abs(step) < 1e-15 * Math.max(1, Math.abs(x))) break;
    }
    xs[k] = x; logw.push(Math.log(2) - 2 * Math.log(Math.abs(dp)));
  }
  return { x: xs, logw };
}

// sum_i log Gamma(y_i + theta) - log Gamma(theta), as sum_{k < y_i} log(theta + k) for y_i up to 1000 (no cancellation at large theta)
function lgRatio(y, theta) {
  let s = 0;
  for (const v of y) { if (v <= 1000) for (let k = 0; k < v; k++) s += Math.log(theta + k); else s += lgamma(v + theta) - lgamma(theta); }
  return s;
}
// a ratio that overflows or underflows is null, not Infinity or 0 (as regkit waldRows)
const fexp = v => { const e = Math.exp(v); return Number.isFinite(e) && e > 0 ? e : null; };
const log1pexp = e => (e > 0 ? e + Math.log1p(Math.exp(-e)) : Math.log1p(Math.exp(e)));

// The core fitter. spec: { fam, y, m, off, X (rows), p, terms: [{ codes, nlev, q, z (slope values or null) }], nAGQ }.
// Every check of the input is done by the callers; this returns { reason } or the fit.
function fitCore(spec, dist, level) {
  const { fam, y, m, off, p, terms } = spec, n = y.length, T = terms.length, nAGQ = spec.nAGQ;
  // scaled columns (no centring): X* = X / s_j, b = b* / s_j
  const scl = Array.from({ length: p }, (_, j) => { let q = 0; for (let i = 0; i < n; i++) q += spec.X[i][j] ** 2; const s = Math.sqrt(q / n); return s > 0 ? s : 1; });
  const X = new Float64Array(n * p);
  for (let i = 0; i < n; i++) for (let j = 0; j < p; j++) X[i * p + j] = spec.X[i][j] / scl[j];
  const lgy = new Float64Array(n);
  for (let i = 0; i < n; i++) lgy[i] = fam === 'binomial' ? lchoose(m[i], y[i]) : -lgamma(y[i] + 1);
  // connected blocks of random effects (union-find over term levels)
  const nodeBase = [], nodeQ = []; let nn = 0;
  for (const t of terms) { nodeBase.push(nn); nn += t.nlev; }
  const parent = new Int32Array(nn); for (let i = 0; i < nn; i++) parent[i] = i;
  const find = a => { while (parent[a] !== a) { parent[a] = parent[parent[a]]; a = parent[a]; } return a; };
  for (let i = 0; i < n; i++) for (let k = 1; k < T; k++) { const a = find(nodeBase[0] + terms[0].codes[i]), b = find(nodeBase[k] + terms[k].codes[i]); if (a !== b) parent[a] = b; }
  for (let k = 0; k < T; k++) for (let l = 0; l < terms[k].nlev; l++) nodeQ.push(terms[k].q);
  const compOf = new Map(), compNodes = [];
  for (let v = 0; v < nn; v++) { const r = find(v); if (!compOf.has(r)) { compOf.set(r, compNodes.length); compNodes.push([]); } compNodes[compOf.get(r)].push(v); }
  const C = compNodes.length, nodeLoc = new Int32Array(nn), compSize = new Int32Array(C), compOff = new Int32Array(C);
  let Q = 0;
  compNodes.forEach((vs, c) => { let s = 0; for (const v of vs) { nodeLoc[v] = s; s += nodeQ[v]; } compSize[c] = s; compOff[c] = Q; Q += s; });
  const obsComp = new Int32Array(n), cnt = new Int32Array(C + 1);
  for (let i = 0; i < n; i++) { obsComp[i] = compOf.get(find(nodeBase[0] + terms[0].codes[i])); cnt[obsComp[i] + 1]++; }
  for (let c = 0; c < C; c++) cnt[c + 1] += cnt[c];
  const obs = new Int32Array(n), fill = cnt.slice(0, C);
  for (let i = 0; i < n; i++) obs[fill[obsComp[i]]++] = i;
  const loc = new Int32Array(n * T);   // local start of each row's level of term k in its block
  for (let i = 0; i < n; i++) for (let k = 0; k < T; k++) loc[i * T + k] = nodeLoc[nodeBase[k] + terms[k].codes[i]];
  let maxS = 0; for (let c = 0; c < C; c++) maxS = Math.max(maxS, compSize[c]);
  // work cap before any fitting
  const nre = terms.reduce((s, t) => s + (t.q === 1 ? 1 : 3), 0), d = p + nre + (fam === 'negative_binomial' ? 1 : 0);
  let cube = 0; for (let c = 0; c < C; c++) cube += compSize[c] ** 3;
  // A random slope (2 x 2 blocks) costs about twice as much per row and some 30 times as much per cluster as an intercept
  // (timed, fix round 1 of batch 20, slope variances real and heading to zero alike: the estimate below stays under the
  // intercept's seconds per unit at the cap); the negative binomial's extra cost per row is smaller with a slope.
  const slope = terms.some(t => t.q === 2), nb = fam === 'negative_binomial';
  const perRow = (12 + 4 * T + (slope ? 16 : 0)) * (nAGQ > 1 ? 1 + nAGQ / 4 : 1) * (nb ? (slope ? 1.5 : 4) : 1);
  // two or more grouping terms (crossed or nested): x1.5, round 2 code review timed crossed 10 x 20 levels, n 9014 at 3.16 s (manager fix)
  const perEval = 6 * (n * perRow + cube / 3 + (slope ? 600 * (nb ? 1.5 : 1) : 20) * C) * (T > 1 ? 1.5 : 1);
  const evals = 80 * (2 * d + 4) + 4 * d * d + 400;
  if (maxS > 120) return { reason: 'too_large', what: 'random_effects_in_one_block', max: 120 };
  if (perEval * evals > (spec.workMax || WORK_MAX)) return { reason: 'too_much_work' };

  const GH = nAGQ > 1 ? gaussHermite(nAGQ) : null;
  const U = new Float64Array(Q), fx = new Float64Array(n), eta = new Float64Array(n), d1 = new Float64Array(n), w = new Float64Array(n);
  let theta = 1, logTheta = 0, lgth = 0, nEval = 0;
  // log f, first derivative and observed information of one row at eta
  const rowLL = (i, e) => {
    if (fam === 'poisson') { const mu = Math.exp(e); return y[i] * e - mu + lgy[i]; }
    if (fam === 'binomial') return y[i] * e - m[i] * log1pexp(e) + lgy[i];
    const lt = logTheta, l1 = log1pexp(e - lt);   // log(1 + mu / theta)
    return -theta * l1 + y[i] * (e - lt - l1) + lgy[i];
  };
  const rowD = (i, e) => {
    if (fam === 'poisson') { const mu = Math.exp(e); d1[i] = y[i] - mu; w[i] = mu; }
    else if (fam === 'binomial') { const pr = 1 / (1 + Math.exp(-e)); d1[i] = y[i] - m[i] * pr; w[i] = m[i] * pr * (1 - pr); }
    else { const mu = Math.exp(e), den = theta + mu; d1[i] = theta * (y[i] - mu) / den; w[i] = (y[i] + theta) * theta * mu / (den * den); }
  };
  // Lambda of each term from psi: scalar [sd] or lower 2 x 2 [l00, l10, l11]
  let lam = [];
  const unpack = psi => {
    const beta = psi.slice(0, p); let at = p; lam = [];
    for (const t of terms) {
      if (t.q === 1) { lam.push([psi[at] === -Infinity ? 0 : Math.exp(Math.min(psi[at], 8))]); at++; }
      else { lam.push([Math.exp(Math.min(psi[at], 8)), psi[at + 1], Math.exp(Math.min(psi[at + 2], 8))]); at += 3; }
    }
    if (fam === 'negative_binomial') { const lt = Math.max(-10, Math.min(psi[at], 25)); if (lt !== logTheta || nEval === 1) { theta = Math.exp(lt); logTheta = lt; lgth = lgRatio(y, theta); } }
    return beta;
  };
  // the random part of eta for row i, block values u (local), and its coefficients on u
  const coefA = new Float64Array(2 * 2), posA = new Int32Array(2 * 2);
  function rowCoef(i) {   // fills coefA/posA, returns the count of entries
    let c = 0;
    for (let k = 0; k < T; k++) {
      const L = lam[k], at = loc[i * T + k];
      if (terms[k].q === 1) { coefA[c] = L[0]; posA[c++] = at; }
      else { const x = terms[k].z[i]; coefA[c] = L[0] + L[1] * x; posA[c++] = at; coefA[c] = L[2] * x; posA[c++] = at + 1; }
    }
    return c;
  }
  // mode and Laplace (or AGQ) log-likelihood of block c; null when not finite
  function block(c, final) {
    const s = compSize[c], o = compOff[c], a0 = cnt[c], a1 = cnt[c + 1];
    let H = null, ll = 0, uu = 0, logdet = 0;
    for (let it = 0; it < 60; it++) {
      ll = 0; uu = 0;
      for (let r = 0; r < s; r++) uu += U[o + r] ** 2;
      const g = new Float64Array(s), Hm = new Float64Array(s * s);
      for (let r = 0; r < s; r++) { g[r] = -U[o + r]; Hm[r * s + r] = 1; }
      for (let t = a0; t < a1; t++) {
        const i = obs[t], k = rowCoef(i); let e = fx[i];
        for (let a = 0; a < k; a++) e += coefA[a] * U[o + posA[a]];
        eta[i] = e; ll += rowLL(i, e); rowD(i, e);
        for (let a = 0; a < k; a++) { g[posA[a]] += d1[i] * coefA[a]; for (let b = 0; b < k; b++) Hm[posA[a] * s + posA[b]] += w[i] * coefA[a] * coefA[b]; }
      }
      if (!Number.isFinite(ll)) return null;
      let delta;
      if (s === 1) { logdet = Math.log(Hm[0]); delta = [g[0] / Hm[0]]; H = Hm; }
      else {
        const L = cholesky(Array.from({ length: s }, (_, r) => Hm.subarray(r * s, r * s + s)));
        if (!L) return null;
        logdet = cholLogDet(L); delta = cholSolve(L, g); H = Hm;
      }
      let big = 0; for (let r = 0; r < s; r++) big = Math.max(big, Math.abs(delta[r]));
      if (big < 1e-10) break;
      // step, halved until the log integrand does not fall
      const h0 = ll - uu / 2, old = U.slice(o, o + s);
      let st = 1, okStep = false;
      for (let hs = 0; hs < 40; hs++) {
        for (let r = 0; r < s; r++) U[o + r] = old[r] + st * delta[r];
        let l2 = 0, u2 = 0;
        for (let r = 0; r < s; r++) u2 += U[o + r] ** 2;
        for (let t = a0; t < a1; t++) { const i = obs[t], k = rowCoef(i); let e = fx[i]; for (let a = 0; a < k; a++) e += coefA[a] * U[o + posA[a]]; l2 += rowLL(i, e); }
        if (Number.isFinite(l2) && l2 - u2 / 2 >= h0 - 1e-12 * Math.abs(h0)) { okStep = true; break; }
        st /= 2;
      }
      if (!okStep) { for (let r = 0; r < s; r++) U[o + r] = old[r]; break; }
      if (it === 59) return null;
    }
    if (final) final(c, H, s);
    if (!GH) return ll - uu / 2 - logdet / 2;
    // adaptive Gauss-Hermite on a scalar block
    const sd = 1 / Math.sqrt(H[0]), u0 = U[o], terms0 = [];
    for (let k = 0; k < GH.x.length; k++) {
      const uk = u0 + Math.SQRT2 * sd * GH.x[k]; let l = 0;
      for (let t = a0; t < a1; t++) { const i = obs[t]; l += rowLL(i, fx[i] + lam[0][0] * uk); }
      terms0.push(GH.logw[k] + GH.x[k] ** 2 + l - uk * uk / 2);
    }
    let mx = -Infinity; for (const v of terms0) mx = Math.max(mx, v);
    if (!Number.isFinite(mx)) return null;
    let sm = 0; for (const v of terms0) sm += Math.exp(v - mx);
    return Math.log(sd) - 0.5 * Math.log(Math.PI) + mx + Math.log(sm);
  }
  // the objective: minus the log-likelihood
  function F(psi, final) {
    nEval++;
    const beta = unpack(psi);
    for (let i = 0; i < n; i++) { let e = off[i]; for (let j = 0; j < p; j++) e += X[i * p + j] * beta[j]; fx[i] = e; }
    let tot = fam === 'negative_binomial' ? lgth : 0;
    for (let c = 0; c < C; c++) { const v = block(c, final); if (v === null) return Infinity; tot += v; }
    return Number.isFinite(tot) ? -tot : Infinity;
  }

  // start: the GLM (no random effects) by IRLS; poisson for the negative binomial
  const start = glmStart(fam === 'binomial' ? 'binomial' : 'poisson', y, m, off, X, n, p);
  if (start.reason) return start;
  const psi0 = start.beta.slice();
  for (const t of terms) { if (t.q === 1) psi0.push(Math.log(0.5)); else psi0.push(Math.log(0.5), 0, Math.log(0.2)); }
  if (fam === 'negative_binomial') {
    let a = 0, b = 0; for (let i = 0; i < n; i++) { const mu = start.mu[i]; a += mu * mu; b += (y[i] - mu) ** 2 - mu; }
    psi0.push(Math.log(b > 0 ? Math.max(0.05, Math.min(1e4, a / b)) : 100));
  }
  const fixed = psi0.map(() => false);
  let res = optimise(F, psi0, fixed);
  // a random-intercept SD at zero: set exactly to zero and refit the rest
  let at = p; const zeroTerm = [];
  terms.forEach((t, k) => { if (t.q === 1 && res.x[at] < LOG_SD_ZERO) { zeroTerm.push(k); fixed[at] = true; } at += t.q === 1 ? 1 : 3; });
  if (zeroTerm.length) {
    const x1 = res.x.slice(); let a2 = p; terms.forEach((t, k) => { if (zeroTerm.includes(k)) x1[a2] = -Infinity; a2 += t.q === 1 ? 1 : 3; });
    U.fill(0);
    const r2 = optimise(F, x1, fixed);
    if (r2.f <= res.f + 1e-9) res = r2; else { zeroTerm.length = 0; fixed.fill(false); }
  }
  if (!Number.isFinite(res.f)) return { reason: 'not_converged' };
  // slope term at a boundary
  at = p;
  for (const t of terms) { if (t.q === 2 && (res.x[at] < LOG_SD_ZERO || res.x[at + 2] < LOG_SD_ZERO)) return { reason: 'slope_variance_singular' }; at += t.q === 1 ? 1 : 3; }
  // negative binomial theta drifting to infinity (no overdispersion beyond poisson): fixed at exp(25) when that is no worse
  let nbAtBound = false;
  const iT = res.x.length - 1;
  if (fam === 'negative_binomial' && res.x[iT] > 6) {
    const x1 = res.x.slice(); x1[iT] = 25; fixed[iT] = true;
    const r2 = optimise(F, x1, fixed);
    if (r2.f <= res.f + 1e-6) { res = r2; nbAtBound = true; } else fixed[iT] = false;
  }
  // Newton polish and the Hessian on the free parameters
  const free = fixed.map((f, i) => (f ? -1 : i)).filter(i => i >= 0);
  const pd = H => H && cholesky(H.map(r => r.slice())) ? invert(H, 1e-14) : null;
  let Hs = hessian(F, res.x, free, res.f), Hinv = pd(Hs), moved = false;
  if (!Hinv) return { reason: 'hessian_not_positive_definite' };
  let g = gradient(F, res.x, free, res.f);
  for (let it = 0; it < 4; it++) {
    const step = free.map((_, a) => -free.reduce((s, _b, b) => s + Hinv[a][b] * g[b], 0));
    let big = 0; for (const v of step) big = Math.max(big, Math.abs(v));
    if (big < 1e-9) break;
    const xn = res.x.slice(); free.forEach((i, a) => { xn[i] += step[a]; });
    const fn = F(xn);
    if (!(fn <= res.f + 1e-12 * Math.abs(res.f))) break;
    res = { ...res, x: xn, f: fn }; moved = true;
    g = gradient(F, res.x, free, res.f);
  }
  if (moved) { Hs = hessian(F, res.x, free, res.f); Hinv = pd(Hs); if (!Hinv) return { reason: 'hessian_not_positive_definite' }; }
  const gEnd = g;
  let gmax = 0; for (const v of gEnd) gmax = Math.max(gmax, Math.abs(v));
  if (gmax > 1e-3) return { reason: 'not_converged', gradient: gmax };
  // final pass: the modes, fitted values and weights
  const blocksH = [];
  F(res.x, (c, H, s) => { blocksH[c] = H; });
  const beta = unpack(res.x).map((b, j) => b / scl[j]);
  const pos = j => free.indexOf(j);
  const vcov = Array.from({ length: p }, (_, a) => Array.from({ length: p }, (_, b) => (pos(a) >= 0 && pos(b) >= 0 ? Hinv[pos(a)][pos(b)] / (scl[a] * scl[b]) : NaN)));
  const mu = Array.from(eta, e => (fam === 'binomial' ? 1 / (1 + Math.exp(-e)) : Math.exp(e)));
  // b = Lambda u per term and level
  const ranef = terms.map((t, k) => Array.from({ length: t.nlev }, (_, l) => {
    const v = nodeBase[k] + l, c = compOf.get(find(v)), o = compOff[c] + nodeLoc[v], L = lam[k];
    return t.q === 1 ? [L[0] * U[o]] : [L[0] * U[o], L[1] * U[o] + L[2] * U[o + 1]];
  }));
  return { beta, vcov, logLik: -res.f, lam: lam.map(l => l.slice()), theta: fam === 'negative_binomial' ? theta : null, nbAtBound, zeroTerm,
    eta: Array.from(eta), mu, w: Array.from(w), ranef, nParams: res.x.length, converged: res.converged, iterations: res.iterations,
    evaluations: nEval, gradientMax: gmax, blocks: C, maxBlock: maxS, Hfree: Hs };
}

// IRLS for a GLM without random effects -> { beta (on the scaled columns), mu } or { reason }
function glmStart(fam, y, m, off, X, n, p) {
  let beta = new Array(p).fill(0), dev0 = Infinity;
  // intercept start at the mean
  const mean = y.reduce((s, v) => s + v, 0) / (fam === 'binomial' ? m.reduce((s, v) => s + v, 0) : n);
  const e0 = fam === 'binomial' ? Math.log(mean / (1 - mean)) : Math.log(mean);
  const eta = new Float64Array(n).fill(e0);
  for (let it = 0; it < 100; it++) {
    const A = Array.from({ length: p }, () => new Float64Array(p)), bv = new Float64Array(p);
    let dev = 0;
    for (let i = 0; i < n; i++) {
      let mu, wt, dmu;
      if (fam === 'binomial') { const pr = 1 / (1 + Math.exp(-eta[i])); mu = m[i] * pr; wt = m[i] * pr * (1 - pr); dmu = wt; dev -= y[i] * eta[i] - m[i] * log1pexp(eta[i]); }
      else { mu = Math.exp(eta[i]); wt = mu; dmu = mu; dev -= y[i] * eta[i] - mu; }
      if (!(wt > 1e-300)) wt = 1e-300;
      const z = eta[i] - off[i] + (y[i] - mu) / dmu;
      for (let a = 0; a < p; a++) { const xa = X[i * p + a]; bv[a] += wt * xa * z; for (let b = 0; b <= a; b++) A[a][b] += wt * xa * X[i * p + b]; }
    }
    for (let a = 0; a < p; a++) for (let b = a + 1; b < p; b++) A[a][b] = A[b][a];
    const L = cholesky(A.map(r => Array.from(r)));
    if (!L) return { reason: fam === 'binomial' ? 'perfect_separation' : 'level_all_zero' };
    beta = Array.from(cholSolve(L, bv));
    for (let i = 0; i < n; i++) { let e = off[i]; for (let j = 0; j < p; j++) e += X[i * p + j] * beta[j]; eta[i] = e; }
    if (Math.abs(dev - dev0) < 1e-12 * (1 + Math.abs(dev))) break;
    dev0 = dev;
  }
  const mu = Array.from(eta, e => (fam === 'binomial' ? 1 / (1 + Math.exp(-e)) : Math.exp(e)));
  if (fam === 'binomial' && mu.some(v => !(v > 1e-8 && v < 1 - 1e-8))) return { reason: 'perfect_separation' };
  if (fam !== 'binomial' && mu.some(v => !(v > 1e-8) || !Number.isFinite(v))) return { reason: 'level_all_zero' };
  return { beta, mu: fam === 'binomial' ? mu.map((v, i) => v * m[i]) : mu };
}

function gradient(F, x, free, f0) {
  return free.map(i => {
    const h = 1e-5 * Math.max(1, Math.abs(x[i])), a = x.slice(), b = x.slice();
    a[i] += h; b[i] -= h;
    return (F(a) - F(b)) / (2 * h);
  });
}
function hessian(F, x, free, f0) {
  const k = free.length, H = Array.from({ length: k }, () => new Array(k).fill(0));
  const h = free.map(i => 1e-4 * Math.max(1, Math.abs(x[i])));
  const at = (da, db, ia, ib) => { const z = x.slice(); z[free[ia]] += da; if (ib !== undefined) z[free[ib]] += db; return F(z); };
  for (let a = 0; a < k; a++) {
    H[a][a] = (at(h[a], 0, a) - 2 * f0 + at(-h[a], 0, a)) / (h[a] * h[a]);
    for (let b = 0; b < a; b++) {
      const v = (at(h[a], h[b], a, b) - at(h[a], -h[b], a, b) - at(-h[a], h[b], a, b) + at(-h[a], -h[b], a, b)) / (4 * h[a] * h[b]);
      H[a][b] = H[b][a] = v;
    }
  }
  return H.every(r => r.every(Number.isFinite)) ? H : null;
}
// BFGS on the free parameters with backtracking line search -> { x, f, converged, iterations }
function optimise(F, x0, fixed) {
  const free = fixed.map((f, i) => (f ? -1 : i)).filter(i => i >= 0), k = free.length;
  let x = x0.slice(), f = F(x);
  if (!Number.isFinite(f)) return { x, f, converged: false, iterations: 0 };
  let g = gradient(F, x, free, f), Hi = Array.from({ length: k }, (_, a) => Array.from({ length: k }, (_, b) => (a === b ? 1 : 0)));
  let it = 0, converged = false, first = true, small = 0;
  for (; it < 400; it++) {
    let gmax = 0; for (const v of g) gmax = Math.max(gmax, Math.abs(v));
    if (gmax < 1e-6) { converged = true; break; }
    let dvec = Hi.map(r => -r.reduce((s, v, b) => s + v * g[b], 0));
    let gd = dvec.reduce((s, v, a) => s + v * g[a], 0);
    if (!(gd < 0)) { Hi = Hi.map((r, a) => r.map((_, b) => (a === b ? 1 : 0))); dvec = g.map(v => -v); gd = -g.reduce((s, v) => s + v * v, 0); }
    let mx = 0; for (const v of dvec) mx = Math.max(mx, Math.abs(v));
    let st = mx > 3 ? 3 / mx : 1, xn = null, fn = Infinity;
    for (let ls = 0; ls < 50; ls++) {
      xn = x.slice(); free.forEach((i, a) => { xn[i] += st * dvec[a]; });
      fn = F(xn);
      if (fn <= f + 1e-4 * st * gd) break;
      st /= 2;
    }
    if (!(fn <= f)) break;
    const gn = gradient(F, xn, free, fn);
    const s = dvec.map(v => st * v), yv = gn.map((v, a) => v - g[a]), sy = s.reduce((t, v, a) => t + v * yv[a], 0);
    if (sy > 1e-14) {
      if (first) { const yy = yv.reduce((t, v) => t + v * v, 0); Hi = Hi.map(r => r.map(v => v * sy / yy)); first = false; }
      const Hy = Hi.map(r => r.reduce((t, v, b) => t + v * yv[b], 0)), yHy = yv.reduce((t, v, a) => t + v * Hy[a], 0);
      for (let a = 0; a < k; a++) for (let b = 0; b < k; b++) Hi[a][b] += ((sy + yHy) * s[a] * s[b]) / (sy * sy) - (Hy[a] * s[b] + s[a] * Hy[b]) / sy;
    }
    small = Math.abs(f - fn) < 1e-13 * (1 + Math.abs(f)) ? small + 1 : 0;
    x = xn; f = fn; g = gn;
    if (small >= 3) { converged = true; break; }
  }
  return { x, f, converged, iterations: it };
}

// fixed-effect design: intercept, numeric columns, treatment-coded factors -> { X rows, names } or { reason }
function fixedDesign(q, n) {
  const names = ['(Intercept)'], cols = [];
  if (q.x !== undefined) {
    if (!plain(q.x)) return { reason: 'bad_name', field: 'x' };
    const keys = Object.keys(q.x);
    if (keys.length > 20) return { reason: 'too_large', what: 'columns', max: 20 };
    for (const k of keys) {
      if (k === '__proto__' || !k || k.length > 200) return { reason: 'bad_name', field: 'x' };
      const v = q.x[k];
      if (!isList(v) || v.length !== n) return { reason: v === undefined || !isList(v) ? 'values_missing' : 'lengths_differ', column: k };
      const a = Array.from(v);
      if (a.some(blank)) return { reason: 'missing_values', column: k };
      if (a.some(t => !fin(t) || Math.abs(t) > 1e75)) return { reason: 'values_not_numbers', column: k };
      let mu = 0; for (const t of a) mu += t; mu /= n; let ss = 0; for (const t of a) ss += (t - mu) ** 2;
      if (isConstant(a) || ssIsZero(ss, a)) return { reason: 'constant_column', column: k };
      names.push(k); cols.push(a);
    }
  }
  const factorInfo = {};
  if (q.factors !== undefined) {
    if (!plain(q.factors)) return { reason: 'bad_name', field: 'factors' };
    const keys = Object.keys(q.factors);
    if (keys.length > 5) return { reason: 'too_large', what: 'factors', max: 5 };
    for (const k of keys) {
      if (k === '__proto__' || !k || k.length > 200) return { reason: 'bad_name', field: 'factors' };
      const L = labels(q.factors[k], n);
      if (L.reason) return { reason: L.reason, column: k };
      if (L.levels.length < 2) return { reason: 'constant_column', column: k };
      if (L.levels.length > 50) return { reason: 'too_large', what: 'factor_levels', max: 50 };
      factorInfo[k] = L.levels;
      for (let l = 1; l < L.levels.length; l++) { names.push(k + ':' + L.levels[l]); cols.push(Array.from(L.codes, c => (c === l ? 1 : 0))); }
    }
  }
  if (names.length > 30) return { reason: 'too_large', what: 'fixed_columns', max: 30 };
  const X = Array.from({ length: n }, (_, i) => [1, ...cols.map(c => c[i])]);
  // collinearity: Cholesky of the scaled cross-product
  const p = names.length, A = Array.from({ length: p }, () => new Array(p).fill(0));
  const s = Array.from({ length: p }, (_, j) => Math.sqrt(X.reduce((t, r) => t + r[j] * r[j], 0)) || 1);
  for (const r of X) for (let a = 0; a < p; a++) for (let b = 0; b < p; b++) A[a][b] += r[a] * r[b] / (s[a] * s[b]);
  const ev = symEigen(A, false).values;
  if (!(ev[ev.length - 1] > 1e-10 * ev[0])) return { reason: 'fixed_columns_collinear' };
  return { X, names, factorInfo };
}

export function createGlmm({ dist, mixed }) {
  const zq = level => -dist.normInv((1 - level) / 2);
  function readResponse(id, q, fam) {
    if (!isList(q.y)) return { bad: refuse(id, 'values_missing', { field: 'y' }) };
    const y = Array.from(q.y), n = y.length;
    if (!n) return { bad: refuse(id, 'values_missing', { field: 'y' }) };
    if (n > 1e5) return { bad: refuse(id, 'too_large', { what: 'rows', max: 1e5 }) };
    if (y.some(blank)) return { bad: refuse(id, 'missing_values', { field: 'y' }) };
    if (y.some(v => !fin(v))) return { bad: refuse(id, 'values_not_numbers', { field: 'y' }) };
    if (y.some(v => !Number.isInteger(v) || v < 0 || v > 1e9)) return { bad: refuse(id, 'counts_not_whole', { field: 'y' }) };
    let m = new Array(n).fill(1);
    if (fam === 'binomial' && q.trials !== undefined) {
      if (!isList(q.trials) || q.trials.length !== n) return { bad: refuse(id, 'lengths_differ', { field: 'trials' }) };
      m = Array.from(q.trials);
      if (m.some(v => !Number.isInteger(v) || v < 1 || v > 1e9)) return { bad: refuse(id, 'trials_not_whole') };
    } else if (q.trials !== undefined) return { bad: refuse(id, 'trials_need_binomial') };
    if (fam === 'binomial' && y.some((v, i) => v > m[i])) return { bad: refuse(id, 'successes_above_trials') };
    if (fam !== 'binomial' && y.every(v => v === 0)) return { bad: refuse(id, 'all_zero_counts') };
    if (fam === 'binomial' && (y.every(v => v === 0) || y.every((v, i) => v === m[i]))) return { bad: refuse(id, 'no_variation') };
    let off = new Array(n).fill(0);
    if (q.offset !== undefined) {
      if (!isList(q.offset) || q.offset.length !== n) return { bad: refuse(id, 'lengths_differ', { field: 'offset' }) };
      off = Array.from(q.offset);
      if (off.some(v => !fin(v) || Math.abs(v) > 700)) return { bad: refuse(id, 'values_not_numbers', { field: 'offset' }) };
    }
    return { y, m, off, n };
  }
  function glmm(input, options = {}) {
    const ID = 'glmm';
    try {
      const q = plain(input) ? input : {}, o = plain(options) ? options : {};
      const fam = o.family === undefined ? 'poisson' : o.family;
      if (!['poisson', 'negative_binomial', 'binomial'].includes(fam)) return refuse(ID, 'bad_family');
      const nAGQ = o.nAGQ === undefined ? 1 : o.nAGQ;
      if (!Number.isInteger(nAGQ) || nAGQ < 1 || nAGQ > 25) return refuse(ID, 'bad_nagq');
      const level = o.level === undefined ? 0.95 : o.level;
      if (!(typeof level === 'number' && level > 0.5 && level < 1)) return refuse(ID, 'bad_level');
      const R = readResponse(ID, q, fam); if (R.bad) return R.bad;
      const { y, m, off, n } = R;
      if (!plain(q.groups) || !Object.keys(q.groups).length) return refuse(ID, 'groups_needed');
      const gk = Object.keys(q.groups);
      if (gk.length > 2) return refuse(ID, 'too_many_groups', { max: 2 });
      const terms = [], groupInfo = [];
      for (const [k, name] of gk.entries()) {
        if (name === '__proto__' || !name || name.length > 200) return refuse(ID, 'bad_name', { field: 'groups' });
        const L = labels(q.groups[name], n);
        if (L.reason) return refuse(ID, L.reason, { column: name });
        let codes = L.codes, levels = L.levels;
        if (k === 1 && q.nested === true) {   // level within the first factor: one level per combination
          const first = terms[0], keyOf = i => first.levels[first.codes[i]] + '\u0000' + levels[codes[i]], mp = new Map(), lv = [];
          codes = Int32Array.from({ length: n }, (_, i) => { const kk = keyOf(i); if (!mp.has(kk)) { mp.set(kk, lv.length); lv.push(kk.replace('\u0000', '/')); } return mp.get(kk); });
          levels = lv;
        }
        const counts = new Int32Array(levels.length); for (const c of codes) counts[c]++;
        if (levels.length < 3) return refuse(ID, 'too_few_levels', { column: name, min: 3 });
        if (counts.some(c => c < 2)) return refuse(ID, 'group_with_one_row', { column: name });
        if (levels.length > 5000) return refuse(ID, 'too_large', { what: 'levels', max: 5000 });
        terms.push({ name, codes, nlev: levels.length, levels, q: 1, z: null });
        groupInfo.push({ name, levels: levels.length });
      }
      const D = fixedDesign(q, n); if (D.reason) { const { reason, ...rest } = D; return refuse(ID, reason, rest); }
      if (q.slope !== undefined) {
        if (typeof q.slope !== 'string' || !D.names.includes(q.slope) || !(plain(q.x) && q.slope in q.x)) return refuse(ID, 'bad_slope');
        terms[0].q = 2; terms[0].z = Float64Array.from(q.x[q.slope]);
      }
      if (nAGQ > 1 && (terms.length > 1 || terms[0].q !== 1)) return refuse(ID, 'agq_needs_one_random_intercept');
      const p = D.names.length;
      if (n <= p + terms.length) return refuse(ID, 'too_few_rows');
      const f = fitCore({ fam, y, m, off, X: D.X, p, terms, nAGQ }, dist, level);
      if (f.reason) return refuse(ID, f.reason, f.what ? { what: f.what, max: f.max } : {});
      const z = zq(level);
      const fixed = D.names.map((name, j) => {
        const se = Math.sqrt(f.vcov[j][j]), est = f.beta[j];
        return { name, estimate: est, se, z: est / se, p: 2 * dist.normSf(Math.abs(est / se)), ci: [est - z * se, est + z * se],
          ratio: fexp(est), ratioCi: [fexp(est - z * se), fexp(est + z * se)] };
      });
      /* job stats-g7-s2 (10 Dec 2026), opt-in o.ddf === 'between-within': with few units a Wald z is too liberal, so each fixed effect also
         gets a t test on between-within degrees of freedom (Li and Redden 2015; SAS DDFM=BETWITHIN): a column constant within every unit
         (the intercept, a group that each unit belongs to) is tested on units minus the number of such columns; any other column on rows
         minus units minus the number of other columns. One random intercept only; the z fields stay as they were. */
      let ddf = null;
      if (o.ddf !== undefined) {
        if (o.ddf !== 'between-within') return refuse(ID, 'bad_ddf');
        if (terms.length !== 1 || terms[0].q !== 1) return refuse(ID, 'ddf_needs_one_random_intercept');
        const cd = terms[0].codes, first = new Map(), between = new Array(p).fill(true);
        for (let i = 0; i < n; i++) {
          if (!first.has(cd[i])) { first.set(cd[i], i); continue; }
          const r0 = D.X[first.get(cd[i])], r = D.X[i];
          for (let j = 0; j < p; j++) if (between[j] && r[j] !== r0[j]) between[j] = false;
        }
        const pB = between.filter(Boolean).length, dfB = terms[0].nlev - pB, dfW = n - terms[0].nlev - (p - pB);
        fixed.forEach((row, j) => {
          const df = between[j] ? dfB : dfW;
          if (!(df >= 1)) { Object.assign(row, { df, level: between[j] ? 'between' : 'within', pT: NaN, ciT: null, tReason: 'too_few_units' }); return; }
          const q = dist.tInv(1 - (1 - level) / 2, df), lo = row.estimate - q * row.se, hi = row.estimate + q * row.se;
          Object.assign(row, { df, level: between[j] ? 'between' : 'within', t: row.z, pT: dist.tTwoSided(row.z, df), ciT: [lo, hi], ratioCiT: [fexp(lo), fexp(hi)] });
        });
        ddf = { method: 'between_within', between: dfB, within: dfW, units: terms[0].nlev, source: 'Li and Redden 2015' };
      }
      const varcomp = terms.map((t, k) => {
        const L = f.lam[k];
        if (t.q === 1) return { group: t.name, effect: 'intercept', variance: L[0] * L[0], sd: L[0], zero: f.zeroTerm.includes(k), levels: t.nlev };
        const v0 = L[0] * L[0], v1 = L[1] * L[1] + L[2] * L[2], c01 = L[0] * L[1];
        return { group: t.name, effect: ['intercept', q.slope], variance: [v0, v1], sd: [Math.sqrt(v0), Math.sqrt(v1)], correlation: c01 / Math.sqrt(v0 * v1), zero: false, levels: t.nlev };
      });
      const k = f.nParams;
      const out = { ok: true, analysis: ID, family: fam, link: fam === 'binomial' ? 'logit' : 'log', method: nAGQ > 1 ? 'adaptive_gauss_hermite' : 'laplace', nAGQ,
        n, level, fixed, ratioName: fam === 'binomial' ? 'odds_ratio' : 'rate_ratio', varcomp, groups: groupInfo, nested: q.nested === true,
        theta: f.theta, logLik: f.logLik, aic: -2 * f.logLik + 2 * k, bic: -2 * f.logLik + Math.log(n) * k, parameters: k,
        convergence: { converged: f.converged, gradientMax: f.gradientMax, iterations: f.iterations, evaluations: f.evaluations, hessianPositive: true,
          singular: f.zeroTerm.length > 0, thetaAtBound: f.nbAtBound },
        blocks: { count: f.blocks, largest: f.maxBlock }, seMethod: 'observed_information_numerical_hessian', ...(ddf ? { ddf } : {}) };
      if (fam === 'poisson') {
        let chi = 0; for (let i = 0; i < n; i++) chi += (y[i] - f.mu[i]) ** 2 / f.mu[i];
        const df = n - k;
        out.overdispersion = df > 0 ? { pearsonChi2: chi, df, ratio: chi / df, p: dist.chi2Sf(chi, df), method: 'pearson_at_conditional_modes_approximate' } : null;
      }
      return out;
    } catch (e) { return refuse(ID, 'fit_failed'); }
  }

  // MAIHDA
  function maihda(input, options = {}) {
    const ID = 'maihda';
    try {
      const q = plain(input) ? input : {}, o = plain(options) ? options : {};
      const level = o.level === undefined ? 0.95 : o.level;
      if (!(typeof level === 'number' && level > 0.5 && level < 1)) return refuse(ID, 'bad_level');
      const nAGQ = o.nAGQ === undefined ? 1 : o.nAGQ;
      if (!Number.isInteger(nAGQ) || nAGQ < 1 || nAGQ > 25) return refuse(ID, 'bad_nagq');
      if (!isList(q.y)) return refuse(ID, 'values_missing', { field: 'y' });
      const y = Array.from(q.y), n = y.length;
      if (!n) return refuse(ID, 'values_missing', { field: 'y' });
      if (n > 1e5) return refuse(ID, 'too_large', { what: 'rows', max: 1e5 });
      if (y.some(blank)) return refuse(ID, 'missing_values', { field: 'y' });
      if (y.some(v => !fin(v) || Math.abs(v) > 1e75)) return refuse(ID, 'values_not_numbers', { field: 'y' });
      const isBin = y.every(v => v === 0 || v === 1);
      const outcome = o.outcome === undefined ? (isBin ? 'binary' : 'continuous') : o.outcome;
      if (outcome !== 'binary' && outcome !== 'continuous') return refuse(ID, 'bad_outcome');
      if (outcome === 'binary' && !isBin) return refuse(ID, 'outcome_not_binary');
      if (!plain(q.strata) || !Object.keys(q.strata).length) return refuse(ID, 'strata_needed');
      const sk = Object.keys(q.strata);
      if (sk.length > 6) return refuse(ID, 'too_large', { what: 'strata_columns', max: 6 });
      const S = [];
      for (const k of sk) {
        if (k === '__proto__' || !k || k.length > 200) return refuse(ID, 'bad_name', { field: 'strata' });
        const L = labels(q.strata[k], n); if (L.reason) return refuse(ID, L.reason, { column: k });
        if (L.levels.length < 2) return refuse(ID, 'constant_column', { column: k });
        S.push({ name: k, ...L });
      }
      const key = i => S.map(s => s.levels[s.codes[i]]).join('\u0000');
      const mp = new Map(), skeys = [];
      const codes = Int32Array.from({ length: n }, (_, i) => { const kk = key(i); if (!mp.has(kk)) { mp.set(kk, skeys.length); skeys.push(kk); } return mp.get(kk); });
      const J = skeys.length;
      if (J < 3) return refuse(ID, 'too_few_strata', { min: 3 });
      if (J > 2000) return refuse(ID, 'too_large', { what: 'strata', max: 2000 });
      const nj = new Int32Array(J); for (const c of codes) nj[c]++;
      if (outcome === 'continuous') {
        if (isConstant(y)) return refuse(ID, 'no_spread');
        let mu = 0; for (const v of y) mu += v; mu /= n; let tss = 0; for (const v of y) tss += (v - mu) ** 2;
        if (ssIsZero(tss, y)) return refuse(ID, 'no_spread');
        if (J >= n) return refuse(ID, 'too_few_rows');
      }
      const factors = Object.fromEntries(S.map(s => [s.name, Array.from(s.codes, c => s.levels[c])]));
      const Dn = fixedDesign({}, n), Dm = fixedDesign({ factors }, n);
      if (Dm.reason) return refuse(ID, Dm.reason, { column: Dm.column });
      const z = zq(level);
      const models = {};
      for (const [nm, D] of [['null', Dn], ['main', Dm]]) {
        const p = D.names.length;
        let beta, vcov, s2u, s2e, wts, b, ll, extra = {};
        if (outcome === 'continuous') {
          if (n * (p + 1) * (p + 1) * 40 > 1e8) return refuse(ID, 'too_much_work');
          const cols = { y, s: Array.from(codes, c => 's' + c) }, terms = [];
          D.names.slice(1).forEach((nmc, j) => { const key2 = 'c' + j; cols[key2] = D.X.map(r => r[j + 1]); terms.push(key2); });
          const fit = mixed.fit({ response: 'y', terms, random: [{ group: 's' }] }, cols);
          if (!fit.ok) { const e = engineRefusal(fit.reason); return refuse(ID, e.reason, { model: nm, engineReason: e.engineReason }); }
          beta = fit.coefficients; vcov = fit.vcov; s2e = fit.sigma2; s2u = fit.varcomp[0].cov[0][0]; ll = fit.logLik;
          let rss = 0; for (const r of fit.residuals) rss += r * r;
          let mu = 0; for (const v of y) mu += v; mu /= n; let tss = 0; for (const v of y) tss += (v - mu) ** 2;
          if (rssIsZero(rss, tss, sumSquares(y))) return refuse(ID, 'exact_fit');
          wts = new Array(n).fill(1 / s2e);
          // BLUPs: b_j = (sum_{i in j} (y_i - x_i'beta) / s2e) / (n_j / s2e + 1 / s2u)
          const num = new Float64Array(J);
          for (let i = 0; i < n; i++) { let e = 0; for (let a = 0; a < p; a++) e += D.X[i][a] * beta[a]; num[codes[i]] += (y[i] - e) / s2e; }
          b = Array.from(num, (v, j) => (s2u > 0 ? v / (nj[j] / s2e + 1 / s2u) : 0));
          extra = { method: 'reml', residualVariance: s2e, singular: !!fit.singular };
        } else {
          const terms = [{ name: 'stratum', codes, nlev: J, levels: skeys, q: 1, z: null }];
          const f = fitCore({ fam: 'binomial', y, m: new Array(n).fill(1), off: new Array(n).fill(0), X: D.X, p, terms, nAGQ, workMax: nm === 'null' ? WORK_MAX / 2 : 0.8 * WORK_MAX }, dist, level);
          if (f.reason) { const e = engineRefusal(f.reason); return refuse(ID, f.reason === 'too_much_work' || f.reason === 'too_large' ? f.reason : e.reason, { model: nm, engineReason: e.engineReason }); }
          beta = f.beta; vcov = f.vcov; s2u = f.lam[0][0] ** 2; s2e = Math.PI ** 2 / 3; ll = f.logLik;
          wts = f.w; b = f.ranef[0].map(v => v[0]);
          extra = { method: nAGQ > 1 ? 'adaptive_gauss_hermite' : 'laplace', nAGQ, singular: f.zeroTerm.length > 0, latentResidualVariance: s2e };
        }
        // PEV of x_j'b + u_j and of u_j from the mixed-model equations (Schur complement on the diagonal Z'WZ block)
        const C11 = Array.from({ length: p }, () => new Array(p).fill(0)), C12 = Array.from({ length: J }, () => new Array(p).fill(0)), Dj = new Float64Array(J);
        for (let i = 0; i < n; i++) { const r = D.X[i], wi = wts[i], c = codes[i]; Dj[c] += wi; for (let a = 0; a < p; a++) { C12[c][a] += wi * r[a]; for (let bb = 0; bb < p; bb++) C11[a][bb] += wi * r[a] * r[bb]; } }
        const zeroU = !(s2u > 0);
        if (!zeroU) for (let j = 0; j < J; j++) Dj[j] += 1 / s2u;
        const Sm = C11.map((r, a) => r.map((v, bb) => { if (zeroU) return v; let t = v; for (let j = 0; j < J; j++) t -= C12[j][a] * C12[j][bb] / Dj[j]; return t; }));
        const Si = invert(Sm, 1e-14);
        if (!Si) return refuse(ID, 'model_not_fitted', { model: nm, engineReason: 'singular_equations' });
        const quad = g => { let t = 0; for (let a = 0; a < p; a++) for (let bb = 0; bb < p; bb++) t += g[a] * Si[a][bb] * g[bb]; return t; };
        const firstRow = new Int32Array(J).fill(-1); for (let i = 0; i < n; i++) if (firstRow[codes[i]] < 0) firstRow[codes[i]] = i;
        const obsMean = new Float64Array(J); for (let i = 0; i < n; i++) obsMean[codes[i]] += y[i] / nj[codes[i]];
        const strata = skeys.map((kk, j) => {
          const xr = D.X[firstRow[j]]; let fxv = 0; for (let a = 0; a < p; a++) fxv += xr[a] * beta[a];
          const g = zeroU ? xr : xr.map((v, a) => v - C12[j][a] / Dj[j]);
          const pevTot = quad(g) + (zeroU ? 0 : 1 / Dj[j]);
          const ge = zeroU ? null : C12[j].map(v => -v / Dj[j]), pevU = zeroU ? 0 : quad(ge) + 1 / Dj[j];
          const pred = fxv + b[j], se = Math.sqrt(pevTot), seU = Math.sqrt(pevU);
          const row = { stratum: Object.fromEntries(S.map((s, a) => [s.name, kk.split('\u0000')[a]])), n: nj[j], observedMean: obsMean[j],
            predicted: pred, se, ci: [pred - z * se, pred + z * se], fixedPart: fxv, stratumEffect: b[j], stratumEffectSe: seU,
            stratumEffectCi: [b[j] - z * seU, b[j] + z * seU] };
          if (outcome === 'binary') { const il = t => 1 / (1 + Math.exp(-t)); row.probability = il(pred); row.probabilityCi = row.ci.map(il); }
          return row;
        });
        const fixedRows = D.names.map((name, j) => { const se = Math.sqrt(vcov[j][j]), est = beta[j]; return { name, estimate: est, se, z: est / se, p: 2 * dist.normSf(Math.abs(est / se)), ci: [est - z * se, est + z * se] }; });
        const res = { fixed: fixedRows, stratumVariance: s2u, vpc: s2u / (s2u + s2e), logLik: ll, ...extra, strata };
        if (outcome === 'binary') res.auc = aucOf(Array.from(codes, c => strata[c].predicted), y);
        models[nm] = res;
      }
      const s0 = models.null.stratumVariance, s1 = models.main.stratumVariance;
      return { ok: true, analysis: ID, outcome, n, strata: J, strataColumns: sk, level, models,
        pcv: s0 > 0 ? (s0 - s1) / s0 : null, pcvReason: s0 > 0 ? null : 'null_model_variance_zero',
        oneRowStrata: Array.from(nj).filter(v => v === 1).length,
        vpcScale: outcome === 'binary' ? 'latent_pi2_over_3' : 'observed', predictionMethod: outcome === 'binary' ? 'conditional_modes_approximate_pev' : 'blup_pev_mixed_model_equations' };
    } catch (e) { return refuse(ID, 'fit_failed'); }
  }
  return { glmm, maihda };
}

// AUC by Mann-Whitney: P(score of a 1 > score of a 0) + half the ties
function aucOf(score, y) {
  const idx = score.map((_, i) => i).sort((a, b) => score[a] - score[b]);
  let rankSum = 0, n1 = 0;
  for (let i = 0; i < idx.length;) {
    let j = i; while (j + 1 < idx.length && score[idx[j + 1]] === score[idx[i]]) j++;
    const r = (i + j) / 2 + 1;
    for (let k = i; k <= j; k++) if (y[idx[k]] === 1) { rankSum += r; n1++; }
    i = j + 1;
  }
  const n0 = y.length - n1;
  return n1 && n0 ? (rankSum - n1 * (n1 + 1) / 2) / (n1 * n0) : null;
}
