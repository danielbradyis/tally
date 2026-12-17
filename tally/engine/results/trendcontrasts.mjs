// Tally engine, results: orthogonal polynomial trend contrasts across ordered groups (catalogue row 3.18), the front door of
// lm/emm.mjs contrast(means, 'poly') on the one-way model y ~ group (job stats-g3-s5, 10 Dec 2026). No new arithmetic for the
// contrasts: estimate, se, t, P, interval and sum of squares are emm.mjs's own, checked in lm/test/emm.test.mjs against R
// (catalogue cases C3.18.trend.1 and 2) and emmeans; this file only reads the groups, fits the model and passes the rows on.
// MIT, Copyright (c) 2026 Daniel Brady.
//
// trendContrasts({ groups: [{ name, values }] } or the list, { scores, maxDegree, level })
//   groups: 3 to 50 groups in their own order, each with 1 or more values, at least 1 residual df in all. scores: one finite
//   number per group, all different (default 1, 2, ..., k: equal spacing in the order given). maxDegree: 1 to k - 1 (default
//   the smaller of k - 1 and 3: linear, quadratic and cubic). level: the interval's level (default 0.95).
//   Returns { scores, spacing ('equal' when the sorted scores are equally spaced, else 'unequal'), scoresGiven, groups [{ name,
//   n, mean, sd }], dfResidual, sigma, level, overall { ss, df [k - 1, dfResidual], F, p } (the one-way ANOVA F),
//   contrasts [{ degree, name, coefficients, estimate, se, df, t, p, lower, upper, ss }] (unit-length coefficients, P
//   two-sided and unadjusted: the contrasts are orthogonal and planned), departure { ss, df, F, p } (the lack of fit of
//   the polynomial in the score up to maxDegree: the residual SS of y on that polynomial less the within-group SS, df k - 1 -
//   maxDegree, F against the within-group mean square; valid at any n, where SS between minus the contrast SS is right only at
//   equal n; null when every degree is shown) }.
// Refusals { ok: false, analysis: 'trend_contrasts', reason }: groups_missing, too_few_groups (fewer than 3), too_many_groups,
// bad_group (index), values_not_numbers (group), group_empty (group), bad_scores, scores_repeat, bad_max_degree, bad_level,
// no_residual_df, no_spread (every value equal to its group's mean), input_refused (lm or emm refused; detail).
import { refuse, isList, plain, fin } from './sbkit.mjs';

const ID = 'trend_contrasts', MAX_GROUPS = 50, MAX_VALUES = 1e6;

// The departure: residual SS of the least-squares fit of every value on the polynomial in the score up to maxDegree, less the
// within-group SS; that is sum n_i (mean_i - fit_i)^2 of the n-weighted fit to the group means. The residual is found by removing,
// one degree at a time, its n-weighted projection on powers of the centred and scaled score made orthogonal by modified
// Gram-Schmidt, so no normal equations are solved. Valid at any n (SS between minus the contrast SS holds only at equal n).
function lackOfFit(means, n, scores, maxDegree) {
  const k = means.length, W = n.reduce((s, x) => s + x, 0), dot = (a, b) => a.reduce((s, x, i) => s + n[i] * x * b[i], 0);
  const c = scores.reduce((s, x, i) => s + n[i] * x, 0) / W, h = Math.max(...scores.map(x => Math.abs(x - c))) || 1, z = scores.map(x => (x - c) / h);
  const basis = [new Array(k).fill(1)];
  let r = means.slice();
  for (let d = 0; d <= maxDegree; d++) {
    if (d > 0) { const p = basis[d - 1].map((x, i) => x * z[i]); for (const b of basis) { const a = dot(p, b) / dot(b, b); for (let i = 0; i < k; i++) p[i] -= a * b[i]; } basis.push(p); }
    const b = basis[d], a = dot(r, b) / dot(b, b); r = r.map((x, i) => x - a * b[i]);
  }
  return dot(r, r);
}

export function createTrendContrasts({ lm, emm, dist }) {
  function trendContrasts(input, options = {}) {
    const G = isList(input) ? input : plain(input) ? input.groups : undefined, o = plain(options) ? options : {};
    if (!isList(G)) return refuse(ID, 'groups_missing');
    const k = G.length;
    if (k < 3) return refuse(ID, 'too_few_groups');
    if (k > MAX_GROUPS) return refuse(ID, 'too_many_groups', { max: MAX_GROUPS });
    const vals = [];
    let total = 0;
    for (let i = 0; i < k; i++) {
      const g = G[i];
      if (!plain(g) || !isList(g.values)) return refuse(ID, 'bad_group', { group: i });
      const v = Array.from(g.values);
      if (!v.length) return refuse(ID, 'group_empty', { group: i });
      if (v.some(x => !fin(x) || Math.abs(x) > 1e150)) return refuse(ID, 'values_not_numbers', { group: i });
      total += v.length;
      if (total > MAX_VALUES) return refuse(ID, 'too_many_values', { max: MAX_VALUES });
      vals.push(v);
    }
    const scoresGiven = o.scores !== undefined && o.scores !== null;
    const scores = scoresGiven ? o.scores : Array.from({ length: k }, (_, i) => i + 1);
    if (!isList(scores) || scores.length !== k || scores.some(s => !fin(s) || Math.abs(s) > 1e12)) return refuse(ID, 'bad_scores');
    if (new Set(scores).size !== k) return refuse(ID, 'scores_repeat');
    const maxDegree = o.maxDegree === undefined ? Math.min(k - 1, 3) : o.maxDegree;
    if (!(Number.isInteger(maxDegree) && maxDegree >= 1 && maxDegree <= k - 1)) return refuse(ID, 'bad_max_degree');
    const level = o.level === undefined ? 0.95 : o.level;
    if (!(typeof level === 'number' && level > 0.5 && level < 1)) return refuse(ID, 'bad_level');
    const dfResidual = total - k;
    if (dfResidual < 1) return refuse(ID, 'no_residual_df');
    // the groups as levels g0, g1, ... in the order given, so no name from a file reaches the model
    const labels = vals.map((_, i) => 'g' + i), data = { y: [], g: [] };
    vals.forEach((v, i) => { for (const x of v) { data.y.push(x); data.g.push(labels[i]); } });
    const mean = v => v.reduce((s, x) => s + x, 0) / v.length, grand = mean(data.y);
    let ssTot = 0; for (const x of data.y) ssTot += (x - grand) ** 2;
    let ssRes = 0; vals.forEach(v => { const m = mean(v); for (const x of v) ssRes += (x - m) ** 2; });
    if (!(ssRes > 1e-24 * Math.max(ssTot, 1e-300)) || !(ssRes > 0)) return refuse(ID, 'no_spread');
    let rows;
    try {
      const fit = lm.fit({ response: 'y', terms: ['g'], factors: { g: labels } }, data);
      rows = emm.contrast(emm.emmeans(fit, 'g', { level }), 'poly', { scores: Array.from(scores), maxDegree, level }).rows;
    } catch (e) {
      if (!(e instanceof Error) || !/^(lm|emm): /.test(e.message)) throw e;
      return refuse(ID, 'input_refused', { detail: e.message.replace(/^(lm|emm): /, '').slice(0, 300) });
    }
    const ms = ssRes / dfResidual, ssB = Math.max(0, ssTot - ssRes), F = (ssB / (k - 1)) / ms;
    const contrasts = rows.map((r, d) => ({ degree: d + 1, name: r.contrast, coefficients: r.coefficients.slice(), estimate: r.estimate, se: r.se, df: r.df, t: r.t, p: r.p,
      lower: r.lower, upper: r.upper, ss: r.ss }));
    const dfLeft = k - 1 - maxDegree;
    const departure = dfLeft > 0 ? (() => { const ss = lackOfFit(vals.map(mean), vals.map(v => v.length), Array.from(scores), maxDegree), Fd = (ss / dfLeft) / ms;
      return { ss, df: [dfLeft, dfResidual], F: Fd, p: dist.fSf(Fd, dfLeft, dfResidual) }; })() : null;
    const sorted = Array.from(scores).sort((a, b) => a - b), gaps = sorted.slice(1).map((s, i) => s - sorted[i]);
    const span = sorted[k - 1] - sorted[0], equal = gaps.every(g => Math.abs(g - gaps[0]) <= 1e-9 * Math.max(1, Math.abs(span)));
    const groups = G.map((g, i) => { const v = vals[i], m = mean(v), n = v.length;
      return { name: g.name === undefined ? null : g.name, n, mean: m, sd: n > 1 ? Math.sqrt(v.reduce((s, x) => s + (x - m) ** 2, 0) / (n - 1)) : null }; });
    return { scores: Array.from(scores), scoresGiven, spacing: equal ? 'equal' : 'unequal', groups, dfResidual, sigma: Math.sqrt(ms), level,
      overall: { ss: ssB, df: [k - 1, dfResidual], F, p: dist.fSf(F, k - 1, dfResidual) }, contrasts, departure };
  }
  return { trendContrasts };
}
