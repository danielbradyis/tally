// Bootstrap f2 for dissolution profiles (catalogue 22.15, the step after a refused plain f2).
// Written from: Shah, Tsong, Sathe and Liu (1998) Pharm Res 15:889 (resample the units of each product
// separately, f2 of the mean profiles per resample, the 5th percentile as the lower limit of a 90%
// interval; expected and bias-corrected f2); EMA 2010 bioequivalence guideline Appendix I and the
// EMA Q&A on dissolution similarity (bootstrap f2 when the CV preconditions fail; BCa advised);
// Efron (1987) and Davison and Hinkley (1997) ch. 5 (BCa). R bootf2 was not run (no R in the build
// container); the reference is an independent NumPy / SciPy recomputation (test/f2boot.py).
//   createF2Bootstrap({ dist }).run(ref, test, { R = 10000, seed = 1, level = 0.90, truncateAt85,
//     jackknife = 'pooled' | 'stratified', qc }) -> {
//     qc (the plain f2 result of ../qc/dissolution.mjs, preconditions and points used),
//     f2, f2Expected, f2BiasCorrected (null when the variance term exceeds the squared differences),
//     percentile { lower, upper }, bca { lower, upper, z0, acceleration, levels }, se, bias,
//     similar: { percentile, bca } (lower limit >= 50), R, seed, level, pointsUsed }
//   Units are rows (one value per time point). Time points are those plain f2 used (truncation at 85%
//   when the plan asks for it, done once on the original data, as Shah et al.). Resampling: each
//   product's units with replacement, separately (strata), R resamples.
//   Expected f2 (Shah et al. eq. 5): sum of squared differences plus sum_t (s2_Rt / n_R + s2_Tt / n_T);
//   bias-corrected: minus that sum (null if the result is not positive, as Shah et al.).
//   Acceleration: 'pooled' (default) deletes each of the n_R + n_T units in turn and uses the
//   ordinary one-sample jackknife formula on the n_R + n_T values (bootf2's default "nt+nr");
//   'stratified' is Davison and Hinkley's stratified formula (bootstrap.mjs; SciPy's multi-sample BCa
//   jackknifes per sample too, so the SciPy limits in the tests are an approximate cross-check only).
// Refusals as bootstrap.mjs (all-on-one-side, acceleration-too-large, ...); qc input errors pass through.
import { dissolution } from '../qc/dissolution.mjs';
import { createBootstrap } from './bootstrap.mjs';

const bad = m => { throw new Error('f2 bootstrap: ' + m); };

/** f2 of the mean profiles of the rows idx (reference rows < nR), first P points. */
export function f2Rows(rows, nR, P, idx) {
  const mr = new Float64Array(P), mt = new Float64Array(P);
  let cr = 0, ct = 0;
  for (const i of idx) {
    const u = rows[i];
    if (i < nR) { cr++; for (let j = 0; j < P; j++) mr[j] += u[j]; } else { ct++; for (let j = 0; j < P; j++) mt[j] += u[j]; }
  }
  let sq = 0;
  for (let j = 0; j < P; j++) { const d = mr[j] / cr - mt[j] / ct; sq += d * d; }
  return 50 * Math.log10(100 / Math.sqrt(1 + sq / P));
}

export function createF2Bootstrap({ dist } = {}) {
  const boot = createBootstrap({ dist });
  function run(ref, test, o = {}) {
    const { R = 10000, seed = 1, level = 0.90, truncateAt85 = false, jackknife = 'pooled' } = o;
    if (jackknife !== 'pooled' && jackknife !== 'stratified') bad('jackknife must be "pooled" or "stratified"');
    const qc = dissolution(ref, test, { ...(o.qc || {}), truncateAt85 });
    if (qc.error) return { error: qc.error, qc };
    const P = qc.pointsUsed, nR = ref.length, nT = test.length, n = nR + nT;
    const rows = ref.concat(test), strata = rows.map((_, i) => (i < nR ? 'R' : 'T'));
    const statistic = idx => f2Rows(rows, nR, P, idx);
    const b = boot.run({ n, statistic, R, seed, strata });
    let acceleration;
    if (jackknife === 'pooled') {
      const all = [...Array(n).keys()], tj = all.map(k => statistic(all.filter(i => i !== k)));
      const m = tj.reduce((s, v) => s + v, 0) / n;
      let s2 = 0, s3 = 0;
      for (const v of tj) { const d = m - v; s2 += d * d; s3 += d * d * d; }
      acceleration = s3 / (6 * s2 * Math.sqrt(s2));
    }
    const iv = boot.intervals(b, { level, types: ['percentile', 'bca'], acceleration })[0];
    // expected and bias-corrected f2 (Shah et al. 1998)
    let sq = 0, vt = 0;
    for (let j = 0; j < P; j++) {
      const cr = ref.map(r => r[j]), ct = test.map(r => r[j]);
      const m1 = cr.reduce((s, v) => s + v, 0) / nR, m2 = ct.reduce((s, v) => s + v, 0) / nT;
      const v1 = cr.reduce((s, v) => s + (v - m1) ** 2, 0) / (nR - 1), v2 = ct.reduce((s, v) => s + (v - m2) ** 2, 0) / (nT - 1);
      sq += (m1 - m2) ** 2; vt += v1 / nR + v2 / nT;
    }
    const f2Of = s => 50 * Math.log10(100 / Math.sqrt(1 + s / P));
    const f2 = b.t0[0];
    if (Math.abs(f2 - qc.f2Unchecked) > 1e-9 * Math.abs(f2)) bad('internal f2 differs from the plain f2'); // never expected
    const sim = x => (x && Number.isFinite(x.lower) ? x.lower >= 50 : null);
    return {
      qc, pointsUsed: P, f2, f2Expected: f2Of(sq + vt), f2BiasCorrected: sq > vt ? f2Of(sq - vt) : null,
      percentile: iv.percentile, bca: iv.bca, se: iv.se, bias: iv.bias, replicates: b.t[0],
      similar: { percentile: sim(iv.percentile), bca: sim(iv.bca) }, R, seed: b.seed, level, jackknife, generator: b.generator,
    };
  }
  return { run };
}
