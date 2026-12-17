// Tally engine, results: Bartlett-Box F for equal variances in k groups (catalogue row 1.24), the F approximation of
// Bartlett's statistic that SPSS MANOVA prints beside Cochran's C.
// MIT, Copyright (c) 2026 Daniel Brady. Clean-room, from Box GEP (1949) A general distribution theory for a class of
// likelihood criteria, Biometrika 36:317-346, in the form of Rencher AC and Christensen WF (2012) Methods of Multivariate
// Analysis, 3rd ed., section 7.3.2 (Box's M), with p = 1 variable.
//
// createBartlettBox({ dist }).bartlettBox(groups: [{ name, values }] or a list of lists)
//   v_i = n_i - 1, V = sum v_i, s_i^2 the group variances, s_p^2 = sum v_i s_i^2 / V.
//   M = V ln s_p^2 - sum v_i ln s_i^2.
//   c1 = (sum 1/v_i - 1/V) (2p^2 + 3p - 1) / (6 (p + 1) (k - 1)) = (sum 1/v_i - 1/V) / (3 (k - 1)) at p = 1;
//   c2 = (sum 1/v_i^2 - 1/V^2) (p - 1)(p + 2) / (6 (k - 1)) = 0 at p = 1.
//   f1 = k - 1, f2 = (f1 + 2) / |c2 - c1^2|.
//   c2 > c1^2: b = f1 / (1 - c1 - f1 / f2), F = M / b; otherwise (always at p = 1): b = f2 / (1 - c1 + 2 / f2),
//   F = f2 M / (f1 (b - M)). P = upper tail of F on f1, f2.
//   Also the chi-square form: Bartlett's statistic M / (1 + c1) on k - 1 df, and its P (as scipy.stats.bartlett).
//   Output: k, n (per group), variances, pooledVariance, M, c1, c2, f: { statistic, df1, df2, p }, chiSquare: { statistic,
//   df, p }.
// Work: up to 1,000 groups and 1,000,000 values. Refusals { ok: false, analysis: 'bartlett_box', reason }: groups_missing,
//   too_few_groups, too_many_groups, too_few_values (a group with fewer than 2), missing_values, values_not_numbers,
//   values_too_large, no_spread (a group variance of 0, or only rounding: zerotest.mjs; with the group's index), too_large, value_out_of_range (b - M not positive).
// Reference: test/refs-sb16.json (own Python from Box 1949 and Rencher; chi-square form against scipy.stats.bartlett). No
// SPSS output has been compared.
import { refuse, numbers, plain, isList, variance } from './sbkit.mjs';
import { isConstant, ssIsZero } from './zerotest.mjs';

const ID = 'bartlett_box';

export function createBartlettBox({ dist }) {
  function bartlettBox(input) {
    const raw = plain(input) ? input.groups : input;
    if (!isList(raw)) return refuse(ID, 'groups_missing');
    if (raw.length < 2) return refuse(ID, 'too_few_groups');
    if (raw.length > 1000) return refuse(ID, 'too_many_groups');
    const G = [];
    let total = 0;
    for (const [i, g] of Array.from(raw).entries()) {
      const vals = plain(g) ? g.values : g;
      if (isList(vals)) total += vals.length;
      if (total > 1e6) return refuse(ID, 'too_large');
      const v = numbers(vals, { min: 2 }); if (v.reason) return refuse(ID, v.reason, { group: i });
      G.push(v.values);
    }
    const k = G.length, n = G.map(g => g.length), s2 = G.map(variance);
    // a group with no spread, or with spread that is only rounding (0.3 - 0.2 beside 0.1): zerotest.mjs (batch 14 review)
    for (let i = 0; i < k; i++) if (isConstant(G[i]) || !Number.isFinite(s2[i]) || ssIsZero(s2[i] * (n[i] - 1), G[i])) return refuse(ID, 'no_spread', { group: i });
    const vi = n.map(m => m - 1), V = vi.reduce((a, b) => a + b, 0);
    const sp2 = vi.reduce((a, v, i) => a + v * s2[i], 0) / V;
    let M = V * Math.log(sp2);
    for (let i = 0; i < k; i++) M -= vi[i] * Math.log(s2[i]);
    if (M < 0) M = 0;   // M >= 0 always (pooled variance is a weighted arithmetic mean); only rounding can go below
    const p = 1, sInv = vi.reduce((a, v) => a + 1 / v, 0), sInv2 = vi.reduce((a, v) => a + 1 / (v * v), 0);
    const c1 = (sInv - 1 / V) * (2 * p * p + 3 * p - 1) / (6 * (p + 1) * (k - 1));
    const c2 = (sInv2 - 1 / (V * V)) * (p - 1) * (p + 2) / (6 * (k - 1));
    const f1 = k - 1, f2 = (f1 + 2) / Math.abs(c2 - c1 * c1);
    let F;
    if (c2 > c1 * c1) { const b = f1 / (1 - c1 - f1 / f2); F = M / b; }
    else { const b = f2 / (1 - c1 + 2 / f2); if (!(b - M > 0)) return refuse(ID, 'value_out_of_range'); F = f2 * M / (f1 * (b - M)); }
    const chi = M / (1 + c1);
    return { ok: true, analysis: ID, k, n, variances: s2, pooledVariance: sp2, M, c1, c2,
      f: { statistic: F, df1: f1, df2: f2, p: dist.fSf(F, f1, f2) }, chiSquare: { statistic: chi, df: k - 1, p: dist.chi2Sf(chi, k - 1) }, warnings: [] };
  }
  return { bartlettBox };
}
