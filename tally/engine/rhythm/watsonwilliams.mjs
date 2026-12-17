// Watson-Williams test, catalogue 18.14: do two or more groups of angles (or times on a cycle) share one mean
// direction? MIT, Copyright (c) 2026 Daniel Brady. Written from the published mathematics:
//   Watson and Williams 1956 (Biometrika 43:344) with the correction of Stephens 1972 (Biometrika 59:463), as in
//   Mardia and Jupp 2000, Directional Statistics, section 7.4, and Zar 2010, Biostatistical Analysis, section 27.4.
//   Angles theta = 2 pi t / period. For group j with n_j values: C_j = sum cos, S_j = sum sin, resultant
//   R_j = sqrt(C_j^2 + S_j^2); R is the resultant of all N values together; k groups.
//     F = K (N - k) (sum R_j - R) / ((k - 1) (N - sum R_j)),  referred to F with k - 1 and N - k df
//     K = 1 + 3 / (8 kappa),  kappa = the maximum-likelihood concentration for the pooled within-group mean
//     resultant length r_w = sum R_j / N, i.e. the solution of I1(kappa) / I0(kappa) = r_w (solved exactly here,
//     not by a table or an approximation formula).
//   Assumptions: each group follows a von Mises distribution, all with the same concentration. The F approximation
//   needs enough concentration, and more of it when groups are small, because r_w is biased upwards in small
//   groups. The line used is the rule of CircStat (Berens 2009, J Stat Softw 31(10)), circ_wwtest, which cites Zar;
//   checked on 26 Nov 2026 against circ_wwtest and by simulation (tally/docs/jobs/circular-check/REPORT.md and
//   refs-circular-thresholds.json; test/circular-thresholds.test.mjs). Zar and Batschelet 1981 were not opened:
//   r_w at least 0.45 when the mean group size N / k is 11 or more, 0.50 for 7 up to 11, 0.55 for 5 up to 7; below
//   a mean of 5 per group the test is not called reliable at all. In that simulation, data of no direction
//   (5 groups of 5) gave 21% of results significant and unwarned under a flat 0.45 line, under 5% (4.4%) under this one.
//   Even above the line the test is liberal at low concentration (kappa 1: 8.5 to 13.3% of unwarned results at nominal 5%).
//   Any single group below 5 values carries its own warning (Berens 2009 p. 13).
//   Note: R's circular::watson.williams.test takes kappa from all values pooled as one sample; the sources above
//   use the within-group resultants, which do not shrink when the group means differ. This follows the sources.
// createWatsonWilliams({ dist }): dist is engine/distributions/module/tally_dist.mjs (loaded).
// Unlike the older files of this folder, bad input gives { ok: false, analysis, reason }; nothing here throws on
// data or returns NaN.

const ANALYSIS = 'watson_williams';
const TAU = 2 * Math.PI;
const CONVENTIONS = Object.freeze({
  angle: 'theta = 2 pi value / period; the period must be given (24 for hours, 360 for degrees, 2 pi for radians)',
  kappa: 'maximum-likelihood concentration from the pooled within-group mean resultant length, solved exactly',
  correction: 'K = 1 + 3 / (8 kappa) (Stephens 1972)',
  assumptions: 'von Mises groups with a common concentration; called reliable when the pooled mean resultant length is at least 0.45 (mean group size 11 or more), 0.50 (7 up to 11) or 0.55 (5 up to 7); never below a mean of 5 per group',
  units: 'every value must come from a different experimental unit; several values per unit are refused; unit names are compared as text without surrounding spaces',
});
const refuse = (reason, extra = {}) => ({ ok: false, analysis: ANALYSIS, reason, ...extra });
const isNum = v => typeof v === 'number' && Number.isFinite(v);
const lost = v => v === null || v === undefined || (typeof v === 'string' && v.trim() === '') || (typeof v === 'number' && Number.isNaN(v));
const isName = u => typeof u === 'string' || typeof u === 'boolean' || isNum(u);

// A(kappa) = I1(kappa) / I0(kappa), the mean resultant length of a von Mises distribution
function besselRatio(kappa) {
  if (kappa > 1e4) { const x = 1 / kappa; return 1 - x / 2 - x * x / 8 - x * x * x / 8 - 25 * x * x * x * x / 128; } // asymptotic series, error below 1e-20 here
  // I(n+1) / I(n) = 1 / (2 (n + 1) / kappa + I(n+2) / I(n+1)), run downwards from an order far above kappa
  let r = 0;
  for (let n = 2 * Math.ceil(kappa) + 60; n >= 0; n--) r = 1 / (2 * (n + 1) / kappa + r);
  return r;
}
// The concentration whose mean resultant length is r: 0 for r = 0, null when r is not in [0, 1)
export function vonMisesKappa(r) {
  if (!isNum(r) || r < 0 || r >= 1) return null;
  if (r === 0) return 0;
  if (r < 1e-9) return 2 * r; // A(kappa) = kappa / 2 - kappa^3 / 16 + ...
  let lo = Math.log(1e-10), hi = Math.log(1e17);
  if (besselRatio(Math.exp(hi)) <= r) return Math.exp(hi);
  for (let i = 0; i < 200 && hi - lo > 1e-15; i++) {
    const mid = (lo + hi) / 2;
    if (besselRatio(Math.exp(mid)) < r) lo = mid; else hi = mid;
  }
  return Math.exp((lo + hi) / 2);
}

export function createWatsonWilliams({ dist } = {}) {
  if (!dist) throw new Error('createWatsonWilliams needs the distributions module: createWatsonWilliams({ dist })');

  // groups = [{ name, values, units }]: values are angles or times on a cycle of length options.period
  function test(groups, options) {
    if (options !== undefined && options !== null && (typeof options !== 'object' || Array.isArray(options))) return refuse('bad_options');
    const opt = options || {};
    if (opt.period === undefined || opt.period === null) return refuse('period_not_given');
    const period = opt.period;
    if (!isNum(period) || period <= 0) return refuse('bad_period');
    if (!Array.isArray(groups)) return refuse('groups_not_a_list');
    if (groups.length < 2) return refuse('too_few_groups', { groups: groups.length, needed: 2 });
    const names = new Set(), unitOwner = new Map(), stats = [];
    const given = new Set(groups.filter(g => g && typeof g === 'object' && isName(g.name)).map(g => String(g.name)));
    let allUnits = true, N = 0, sumR = 0, Call = 0, Sall = 0;
    for (let i = 0; i < groups.length; i++) {
      const g = groups[i];
      if (!g || typeof g !== 'object' || Array.isArray(g)) return refuse('groups_not_a_list');
      if (g.name !== undefined && g.name !== null && !isName(g.name)) return refuse('bad_group_name', { position: i + 1 });
      let name;
      if (g.name === undefined || g.name === null) { name = String(i + 1); while (given.has(name) || names.has(name)) name = '#' + name; } // a default name never collides with a given one
      else name = String(g.name);
      if (names.has(name)) return refuse('group_names_repeat', { group: name });
      names.add(name);
      if (!Array.isArray(g.values)) return refuse('values_not_numbers', { group: name });
      let missing = 0;
      for (let q = 0; q < g.values.length; q++) if (lost(g.values[q])) missing++;
      if (missing) return refuse('missing_values', { group: name, values: missing });
      for (let q = 0; q < g.values.length; q++) if (!isNum(g.values[q])) return refuse('values_not_numbers', { group: name });
      const n = g.values.length;
      if (n < 2) return refuse('too_few_values', { group: name, values: n, needed: 2 });
      if (g.units !== undefined && g.units !== null) {
        if (!Array.isArray(g.units) || g.units.length !== n) return refuse('unit_list_must_match_the_values', { group: name });
        if (g.units.some(lost)) return refuse('missing_values', { group: name, where: 'units' });
        if (!g.units.every(isName)) return refuse('bad_unit_list', { group: name });
        const own = new Set(g.units.map(u => String(u).trim()));
        if (own.size !== n) return refuse('several_values_per_unit_values_are_not_independent', { group: name, values: n, units: own.size });
        for (const u of own) {
          if (unitOwner.has(u)) return refuse('a_unit_is_in_more_than_one_group', { groups: [unitOwner.get(u), name] });
          unitOwner.set(u, name);
        }
      } else allUnits = false;
      let C = 0, S = 0;
      for (const v of g.values) {
        if (!Number.isFinite(v / period)) return refuse('bad_period', { group: name });
        const frac = (v / period) % 1, th = TAU * (frac < 0 ? frac + 1 : frac); // the place on the cycle first, so that whole turns cost no accuracy
        C += Math.cos(th); S += Math.sin(th);
      }
      const R = Math.sqrt(C * C + S * S), defined = R / n > 1e-12;
      let meanRadians = defined ? Math.atan2(S, C) : null;
      if (meanRadians !== null && meanRadians < 0) meanRadians += TAU;
      stats.push({ name, n, resultant: R, resultantLength: R / n, meanRadians, mean: meanRadians === null ? null : meanRadians * period / TAU,
        kappa: R / n < 1 - 1e-12 ? vonMisesKappa(R / n) : null }); // no spread in the group: no finite concentration
      N += n; sumR += R; Call += C; Sall += S;
    }
    const k = stats.length, Rall = Math.sqrt(Call * Call + Sall * Sall), rw = sumR / N;
    if (!(N - sumR > 1e-12 * N)) return refuse('no_spread_within_groups');
    if (!(rw > 1e-9)) return refuse('no_concentration');
    const kappa = vonMisesKappa(rw);
    if (kappa === null || !(kappa > 0)) return refuse('could_not_compute', { step: 'concentration' });
    const correction = 1 + 3 / (8 * kappa), df1 = k - 1, df2 = N - k;
    const F = correction * df2 * Math.max(0, sumR - Rall) / (df1 * (N - sumR));
    const p = F > 0 ? dist.f_sf(F, df1, df2) : 1;
    if (!isNum(F) || !isNum(p)) return refuse('could_not_compute', { step: 'F' });
    const warnings = [];
    if (!allUnits) warnings.push('assumes_each_value_is_a_separate_unit');
    const meanGroupSize = N / k;
    const line = meanGroupSize >= 11 ? 0.45 : meanGroupSize >= 7 ? 0.5 : meanGroupSize >= 5 ? 0.55 : null;
    const reliability = { meanGroupSize, needsMeanResultantLength: line, met: line !== null && rw >= line };
    if (line === null) warnings.push('mean_group_size_below_5_test_not_reliable');
    else if (rw < line) warnings.push('concentration_low_test_not_reliable');
    if (stats.some(s => s.n < 5)) warnings.push('fewer_than_5_values_in_a_group');
    let allMean = Rall / N > 1e-12 ? Math.atan2(Sall, Call) : null;
    if (allMean !== null && allMean < 0) allMean += TAU;
    return { ok: true, analysis: ANALYSIS, period, k, n: N, groups: stats,
      all: { resultant: Rall, resultantLength: Rall / N, meanRadians: allMean, mean: allMean === null ? null : allMean * period / TAU },
      pooledMeanResultantLength: rw, kappa, correction, F, df1, df2, p: Math.min(1, p), reliability, warnings, conventions: CONVENTIONS };
  }

  return Object.freeze({ test, conventions: CONVENTIONS });
}
