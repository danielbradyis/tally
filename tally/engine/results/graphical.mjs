// Tally engine, results: multiplicity for primary and key secondary endpoints (catalogue rows 5.11 and 5.17, batch 19).
// MIT, Copyright (c) 2026 Daniel Brady. Clean-room, from the formulas of the papers below (no program's code read).
//
//   graphical({ p, weights, transitions }, { alpha })        5.17: the graphical sequentially rejective Bonferroni procedure
//     of Bretz, Maurer, Brannath and Posch (2009, Stat Med 28:586-604): Algorithm 1 (the shortcut: reject any H_j with
//     p_j <= w_j alpha, then w_l <- w_l + w_j g_jl and g_lk <- (g_lk + g_lj g_jk) / (1 - g_lj g_jl), 0 when g_lj g_jl = 1)
//     and Algorithm 2 (adjusted P values: the H_j with the smallest p_j / w_j next, q_j = max(q before, min(1, p_j / w_j)),
//     1 for the rest when every weight left is 0). Holm (w_i = 1/m, g_ij = 1/(m - 1)), fixed sequence (w = e_1, g_i,i+1 = 1)
//     and the fallback procedure (Wiens 2003: w_i = alpha_i / alpha, g_i,i+1 = 1) are special cases.
//   gatekeeping({ families }, { alpha, kind, gamma })          5.17: multistage gatekeeping with the truncated Holm procedure
//     (Dmitrienko, Tamhane and Wiens 2008, Biometrical Journal 50:667-677; Dmitrienko and Tamhane 2011). Family i is tested
//     at alpha_i (alpha_1 = alpha) by step-down: the j-th smallest P value against (gamma_i / (n_i - j + 1) + (1 - gamma_i)
//     / n_i) alpha_i, stopping at the first not rejected; alpha_{i+1} = alpha_i - e_i(A_i), e_i(A) = (gamma_i + (1 -
//     gamma_i) |A| / n_i) alpha_i for a non-empty set A of hypotheses not rejected, 0 when all are rejected. The last family
//     is tested by Holm (gamma 1). kind 'serial' (default): gamma 1 in every family, so a family is tested only when every
//     hypothesis before it is rejected; 'parallel': gamma 0 (Bonferroni) in every family but the last, so the alpha of each
//     rejected hypothesis passes on; 'truncated_holm': gamma given per family but the last, each in [0, 1).
//   coPrimary({ p } | { effect, correlation, n | power }, { alpha })   5.11: co-primary endpoints, success only when every
//     endpoint succeeds: the intersection-union test, each endpoint at the full alpha (Berger 1982; Offen et al. 2007, Drug
//     Inf J 41:31-46; FDA 2022 III.C.1), P = the largest P value. Power (Sozu, Sugimoto and Hamasaki 2010, Stat Med
//     29:2169-2179): two groups of n each, standardised effects delta_i > 0, known variances, correlation rho between the
//     endpoints' statistics: power = P(Z_i <= delta_i sqrt(n / 2) - z_{1 - alpha / 2} for every i), Z multivariate
//     normal with that correlation (Genz and Bretz quasi-Monte Carlo, tally_mvt mvt_cdf, fixed seed); with power (a
//     target) instead of n, the smallest n per group reaching it.
// P values at a decision line: a P value within 1e-12 (relative, zerotest.mjs REL_TIE) of its line counts as on the line
// (rejected, as p <= line), so a line typed as 0.05 x (0.3 - 0.2) decides as 0.05 x 0.1. A weight or transition entry
// that is not 0 but within 1e-12 of it (0.3 - 0.2 - 0.1) is refused as rounding_noise, never used.
// Work caps: graphical at most 200 hypotheses (m^3 updates); gatekeeping at most 100 families and 2000 hypotheses; power
// at most 6 endpoints (one quasi-Monte Carlo integral), sample size at most 4 (about 40 coarse integrals) and n <= 1e7.
// Refusals { ok: false, analysis, reason }: bad_alpha, input_missing, p_values_missing, bad_p_value, too_large,
// weights_do_not_match, bad_weight, rounding_noise, weights_add_to_more_than_1, weights_all_zero, transitions_do_not_match, bad_transition,
// transition_to_itself, transitions_add_to_more_than_1; bad_kind, families_missing, gamma_needed_per_family_but_last,
// bad_gamma, gamma_only_with_truncated_holm; p_values_or_effects_needed, two_endpoints_needed,
// too_many_endpoints_for_power, too_many_endpoints_for_sample_size, bad_effect, effects_and_p_values_differ_in_length,
// bad_correlation, correlation_needed, give_n_or_power, bad_n, bad_power, power_not_found.
import { refuse, isList, plain, fin } from './sbkit.mjs';
import { REL_TIE } from './zerotest.mjs';

const NOISE = 1e-12;
const onOrBelow = (p, line) => p <= line || (line > 0 && p - line <= REL_TIE * line);
const readAlpha = (o, def = 0.05) => { const a = o.alpha === undefined ? def : o.alpha; return typeof a === 'number' && a > 0 && a < 1 ? a : null; };
function readP(v, max) {
  if (!isList(v) || v.length < 1) return { reason: 'p_values_missing' };
  if (v.length > max) return { reason: 'too_large' };
  const a = Array.from(v);
  if (a.some(x => !fin(x) || x < 0 || x > 1)) return { reason: 'bad_p_value' };
  return { p: a };
}
// a weight or transition entry: a number in [0, 1], not rounding noise next to 0
const badEntry = x => (!fin(x) ? 'not_a_number' : x !== 0 && Math.abs(x) <= NOISE ? 'rounding_noise' : x < 0 || x > 1 ? 'out_of_range' : null);

export function createGraphical({ mvt, dist } = {}) {
  // ------------------------------------------------------------------ graphical procedure (5.17)
  const MAX_M = 200;   // the updates cost m^2 per rejection, m^3 = 8e6 per run at the cap
  function graphical(input, options = {}) {
    const ID = 'graphical_procedure', o = plain(options) ? options : {};
    const alpha = readAlpha(o); if (alpha === null) return refuse(ID, 'bad_alpha');
    if (!plain(input)) return refuse(ID, 'input_missing');
    const P = readP(input.p, MAX_M); if (P.reason) return refuse(ID, P.reason);
    const p = P.p, m = p.length;
    if (!isList(input.weights) || input.weights.length !== m) return refuse(ID, 'weights_do_not_match');
    const w0 = Array.from(input.weights);
    for (const x of w0) { const b = badEntry(x); if (b) return refuse(ID, b === 'rounding_noise' ? 'rounding_noise' : 'bad_weight'); }
    let ws = 0; for (const x of w0) ws += x;
    if (ws > 1 + NOISE) return refuse(ID, 'weights_add_to_more_than_1');
    if (w0.every(x => x === 0)) return refuse(ID, 'weights_all_zero');   // nothing could ever be rejected
    let G0;
    if (input.transitions === undefined && m === 1) G0 = [[0]];
    else {
      if (!isList(input.transitions) || input.transitions.length !== m) return refuse(ID, 'transitions_do_not_match');
      G0 = [];
      for (let i = 0; i < m; i++) {
        const r = input.transitions[i];
        if (!isList(r) || r.length !== m) return refuse(ID, 'transitions_do_not_match');
        const row = Array.from(r);
        for (const x of row) { const b = badEntry(x); if (b) return refuse(ID, b === 'rounding_noise' ? 'rounding_noise' : 'bad_transition'); }
        if (row[i] !== 0) return refuse(ID, 'transition_to_itself');
        let s = 0; for (const x of row) s += x;
        if (s > 1 + NOISE) return refuse(ID, 'transitions_add_to_more_than_1');
        G0.push(row);
      }
    }
    // one rejection: hypothesis j leaves the graph; weights and transitions of the rest updated (Bretz et al. 2009, Algorithm 1)
    const remove = (w, G, live, j) => {
      const L = live.filter(l => l !== j), nw = w.slice(), nG = G.map(r => r.slice());
      for (const l of L) nw[l] = w[l] + w[j] * G[j][l];
      for (const l of L) for (const k of L) {
        if (l === k) { nG[l][k] = 0; continue; }
        const back = G[l][j] * G[j][l];
        nG[l][k] = back > 1 - NOISE ? 0 : (G[l][k] + G[l][j] * G[j][k]) / (1 - back);
      }
      nw[j] = 0; for (let k = 0; k < m; k++) { nG[j][k] = 0; nG[k][j] = 0; }
      return { w: nw, G: nG, live: L };
    };
    const smallestRatio = (w, live, eligible) => { let best = -1, br = Infinity;
      for (const i of live) if (w[i] > 0 && (!eligible || eligible(i))) { const r = p[i] / w[i]; if (r < br) { br = r; best = i; } }
      return best; };
    // Algorithm 1: decisions at alpha
    let S = { w: w0.slice(), G: G0.map(r => r.slice()), live: [...Array(m).keys()] };
    const rejected = new Array(m).fill(false), sequence = [];
    for (;;) {
      const j = smallestRatio(S.w, S.live, i => onOrBelow(p[i], S.w[i] * alpha));
      if (j < 0) break;
      rejected[j] = true; sequence.push(j); S = remove(S.w, S.G, S.live, j);
    }
    const weightsLeft = S.w.map((x, i) => (rejected[i] ? 0 : x));
    // Algorithm 2: adjusted P values
    let T = { w: w0.slice(), G: G0.map(r => r.slice()), live: [...Array(m).keys()] };
    const adjusted = new Array(m).fill(1);
    let qmax = 0;
    while (T.live.length) {
      const j = smallestRatio(T.w, T.live);
      if (j < 0) break;   // every weight left is 0: adjusted P 1 for the rest
      qmax = Math.max(qmax, Math.min(1, p[j] / T.w[j])); adjusted[j] = qmax;
      T = remove(T.w, T.G, T.live, j);
    }
    return { ok: true, analysis: ID, method: 'bretz_2009_graphical_bonferroni', alpha, m, p, weights: w0, transitions: G0,
      rejected, adjusted, sequence, weightsLeft };
  }

  // ------------------------------------------------------------------ gatekeeping (5.17)
  const MAX_H = 2000;
  function gatekeeping(input, options = {}) {
    const ID = 'gatekeeping', o = plain(options) ? options : {};
    const alpha = readAlpha(o); if (alpha === null) return refuse(ID, 'bad_alpha');
    const kind = o.kind === undefined ? 'serial' : o.kind;
    if (!['serial', 'parallel', 'truncated_holm'].includes(kind)) return refuse(ID, 'bad_kind');
    const fam = plain(input) ? input.families : input;
    if (!isList(fam) || fam.length < 1) return refuse(ID, 'families_missing');
    if (fam.length > 100) return refuse(ID, 'too_large');
    const F = []; let total = 0;
    for (const f of fam) { const r = readP(f, MAX_H); if (r.reason) return refuse(ID, r.reason); total += r.p.length; if (total > MAX_H) return refuse(ID, 'too_large'); F.push(r.p); }
    const k = F.length;
    let gamma;
    if (kind === 'serial') gamma = F.map(() => 1);
    else if (kind === 'parallel') gamma = F.map((_, i) => (i === k - 1 ? 1 : 0));
    else {
      if (o.gamma === undefined || !isList(o.gamma) || o.gamma.length !== k - 1) return refuse(ID, 'gamma_needed_per_family_but_last');
      const g = Array.from(o.gamma);
      for (const x of g) { if (!fin(x)) return refuse(ID, 'bad_gamma'); if ((x !== 0 && Math.abs(x) <= NOISE) || (x !== 1 && Math.abs(1 - x) <= NOISE)) return refuse(ID, 'rounding_noise'); if (x < 0 || x >= 1) return refuse(ID, 'bad_gamma'); }
      gamma = g.concat([1]);
    }
    if (o.gamma !== undefined && kind !== 'truncated_holm') return refuse(ID, 'gamma_only_with_truncated_holm');
    let a = alpha;
    const out = [];
    for (let i = 0; i < k; i++) {
      const p = F[i], n = p.length, g = gamma[i];
      const order = [...Array(n).keys()].sort((x, y) => p[x] - p[y] || x - y);
      const rejected = new Array(n).fill(false), line = new Array(n).fill(null);
      if (a > 0) for (let j = 0; j < n; j++) {
        const h = order[j], c = (g / (n - j) + (1 - g) / n) * a;
        line[h] = c;
        if (onOrBelow(p[h], c)) rejected[h] = true; else break;
      }
      const notRejected = rejected.filter(r => !r).length;
      out.push({ alpha: a, tested: a > 0, gamma: g, p, rejected, line });
      a = notRejected === 0 ? a : a * (1 - g) * (1 - notRejected / n);
    }
    return { ok: true, analysis: ID, method: 'truncated_holm_multistage_gatekeeping', kind, alpha, families: out };
  }

  // ------------------------------------------------------------------ co-primary endpoints (5.11)
  const POWER_K = 6, SIZE_K = 4, MAX_N = 1e7;
  function coPrimary(input, options = {}) {
    const ID = 'co_primary', o = plain(options) ? options : {};
    const alpha = readAlpha(o); if (alpha === null) return refuse(ID, 'bad_alpha');
    if (!plain(input)) return refuse(ID, 'input_missing');
    const hasP = input.p !== undefined, hasPower = input.effect !== undefined;
    if (!hasP && !hasPower) return refuse(ID, 'p_values_or_effects_needed');
    const out = { ok: true, analysis: ID, method: 'intersection_union_each_at_full_alpha', alpha };
    if (hasP) {
      const P = readP(input.p, 1000); if (P.reason) return refuse(ID, P.reason);
      if (P.p.length < 2) return refuse(ID, 'two_endpoints_needed');
      const success = P.p.map(v => onOrBelow(v, alpha));
      let mx = 0; for (const v of P.p) mx = Math.max(mx, v);
      out.endpoints = P.p.map((v, i) => ({ p: v, success: success[i] }));
      out.allSucceed = success.every(Boolean); out.p = mx;
    }
    if (hasPower) {
      if (!mvt || !dist) return refuse(ID, 'internal_error');
      if (!isList(input.effect) || input.effect.length < 2) return refuse(ID, 'two_endpoints_needed');
      const d = Array.from(input.effect), k = d.length;
      if (k > POWER_K) return refuse(ID, 'too_many_endpoints_for_power');
      if (d.some(x => !fin(x) || x <= 0 || x > 100)) return refuse(ID, 'bad_effect');
      if (hasP && (out.endpoints.length !== k)) return refuse(ID, 'effects_and_p_values_differ_in_length');
      let R;
      const c = input.correlation;
      if (fin(c)) { if (!(c > -1 / (k - 1) && c < 1)) return refuse(ID, 'bad_correlation'); R = d.map((_, i) => d.map((__, j) => (i === j ? 1 : c))); }
      else if (isList(c) && c.length === k && Array.from(c).every(r => isList(r) && r.length === k)) {
        R = Array.from(c, r => Array.from(r));
        for (let i = 0; i < k; i++) for (let j = 0; j < k; j++) {
          const v = R[i][j];
          if (!fin(v) || (i === j ? v !== 1 : !(v > -1 && v < 1)) || R[j][i] !== v) return refuse(ID, 'bad_correlation');
        }
        if (!positiveDefinite(R)) return refuse(ID, 'bad_correlation');
      } else return refuse(ID, 'correlation_needed');
      const z = dist.normInv(1 - alpha / 2);
      const powerAt = (n, opt) => mvt.mvt_cdf(new Array(k).fill(-Infinity), d.map(x => x * Math.sqrt(n / 2) - z), R, Infinity, opt);
      const single = n => d.map(x => dist.normSf(z - x * Math.sqrt(n / 2)));   // P(Z_i <= delta_i sqrt(n/2) - z) alone
      const hasN = input.n !== undefined, hasTarget = input.power !== undefined;
      if (hasN === hasTarget) return refuse(ID, 'give_n_or_power');
      let n;
      if (hasN) {
        n = input.n;
        if (!Number.isInteger(n) || n < 2 || n > MAX_N) return refuse(ID, 'bad_n');
      } else {
        const target = input.power;
        if (!fin(target) || target <= 0.5 || target >= 1) return refuse(ID, 'bad_power');
        if (k > SIZE_K) return refuse(ID, 'too_many_endpoints_for_sample_size');
        // doubling then bisection on n with a capped integral (at most 1e5 points each, about 30 integrals); the n found and
        // the n below it are then checked once more with the same capped integral, so the work is bounded
        const coarse = { abseps: 1e-6, maxpts: 1e5 };
        if (!(powerAt(MAX_N, coarse).value >= target)) return refuse(ID, 'too_large');
        let lo = 1, hi = 2;
        while (!(powerAt(hi, coarse).value >= target)) { lo = hi; hi *= 2; if (hi > MAX_N) hi = MAX_N; }
        while (hi - lo > 1) { const mid = Math.floor((lo + hi) / 2); if (powerAt(mid, coarse).value >= target) hi = mid; else lo = mid; }
        n = Math.max(2, hi);
        if (n > 2 && powerAt(n - 1, coarse).value >= target) n--;
        out.targetPower = target;
      }
      const r = powerAt(n, {});
      if (!Number.isFinite(r.value)) return refuse(ID, 'power_not_found');
      const each = single(n);
      let indep = 1; for (const v of each) indep *= v;
      out.power = { n, perGroup: true, joint: r.value, error: r.error, each, ifIndependent: indep, correlation: R, effect: d,
        method: 'sozu_2010_known_variance_z', sided: 'two' };
    }
    return out;
  }
  return { graphical, gatekeeping, coPrimary };
}

function positiveDefinite(R) {
  const k = R.length, L = R.map(r => r.map(() => 0));
  for (let i = 0; i < k; i++) for (let j = 0; j <= i; j++) {
    let s = R[i][j]; for (let m = 0; m < j; m++) s -= L[i][m] * L[j][m];
    if (i === j) { if (!(s > 1e-10)) return false; L[i][i] = Math.sqrt(s); } else L[i][j] = s / L[j][j];
  }
  return true;
}
