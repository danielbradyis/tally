// Homogeneity of the odds ratio across 2 x 2 x K strata: Breslow-Day test with Tarone's correction.
// Formulas: Breslow and Day (1980) "Statistical methods in cancer research, vol. 1", 4.4 (eq. 4.30);
// Tarone (1985) Biometrika 72, 91-95. Clean-room from the formulas; same input as mantelHaenszel.
// Expected a in each stratum: the root, inside the stratum's range, of a (N - m1 - n1 + a) = psi (m1 - a)(n1 - a),
// with psi the Mantel-Haenszel common odds ratio. A stratum whose cell a is fixed by its margins carries no
// information and is left out (as are strata of fewer than 2), so df = (strata used) - 1.
import { fail, isCount, hasDist, dist } from './core.mjs';

export function breslowDay(strata) {
  if (!Array.isArray(strata) || strata.length === 0) fail('bad_table');
  const used = [];
  for (const s of strata) {
    if (!Array.isArray(s) || s.length !== 2 || !Array.isArray(s[0]) || !Array.isArray(s[1]) || s[0].length !== 2 || s[1].length !== 2) fail('bad_table');
    const [[a, b], [c, d]] = s;
    if (![a, b, c, d].every(isCount)) fail('counts_not_whole');
    const N = a + b + c + d, m1 = a + b, n1 = a + c;
    if (Math.min(m1, n1) > Math.max(0, m1 + n1 - N)) used.push({ a, b, c, d, N, m1, n1 });
  }
  if (used.length < 2) fail('too_few_strata');
  let R = 0, S = 0;
  for (const { a, b, c, d, N } of used) { R += a * d / N; S += b * c / N; }
  const psi = R / S;
  if (!(psi > 0 && Number.isFinite(psi))) fail('odds_ratio_not_finite');
  let chi2 = 0, sumDiff = 0, sumVar = 0;
  const rows = [];
  for (const { a, N, m1, n1 } of used) {
    const lo = Math.max(0, m1 + n1 - N), hi = Math.min(m1, n1);
    let e;
    if (Math.abs(psi - 1) < 1e-15) e = m1 * n1 / N;
    else {
      const qa = 1 - psi, qb = N - m1 - n1 + psi * (m1 + n1), qc = -psi * m1 * n1;
      const disc = Math.sqrt(qb * qb - 4 * qa * qc), q = -0.5 * (qb + (qb >= 0 ? disc : -disc));
      const r1 = q / qa, r2 = qc / q; // the stable pair of roots (no cancellation when psi is near 1)
      e = r1 >= lo - 1e-9 && r1 <= hi + 1e-9 ? r1 : r2;
    }
    const v = 1 / (1 / e + 1 / (m1 - e) + 1 / (n1 - e) + 1 / (N - m1 - n1 + e));
    chi2 += (a - e) ** 2 / v; sumDiff += a - e; sumVar += v;
    rows.push({ observed: a, expected: e, variance: v });
  }
  const tarone = chi2 - sumDiff * sumDiff / sumVar, df = used.length - 1;
  const sf = (x) => (hasDist() ? dist().chi2_sf(x, df) : NaN);
  return { chi2, p: sf(chi2), chi2Tarone: tarone, pTarone: sf(tarone), df, oddsRatioMH: psi, strata: used.length, rows };
}
