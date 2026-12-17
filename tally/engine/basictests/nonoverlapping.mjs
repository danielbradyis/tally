// Tally engine, basictests: 8.34 two dependent correlations with no variable in common, r12 against r34 on the same
// n subjects (variables 1 = j, 2 = k, 3 = h, 4 = m in cocor's naming). Called by compareCorrelations (correlations.mjs).
// MIT, Copyright (c) 2026 Daniel Brady. Sources: tally/docs/jobs/partly-b11-basictests/REPORT.md.
//   psi: n times the asymptotic covariance of r12 and r34 (Pearson and Filon 1898; Steiger 1980, Psychol Bull 87:245, eq. 3)
//   steiger_1980_pooled (reported as statistic and p): Fisher z difference, covariance from psi at rbar = (r12 + r34) / 2
//   raghunathan_1996 (Raghunathan, Rosenthal and Rubin 1996, Psychol Methods 1:178; equal to Dunn and Clark 1969):
//     the same with the unpooled r12 and r34
//   pearson_filon_1898: the difference of the raw r over its asymptotic SE (too liberal in small samples; shown only)
//   interval: Zou (2007, Psychol Methods 12:399) from the two Fisher intervals and the correlation c of r12 and r34
export function psiOf(r12, r34, r13, r14, r23, r24) {
  return 0.5 * r12 * r34 * (r13 * r13 + r14 * r14 + r23 * r23 + r24 * r24) + r13 * r24 + r14 * r23
    - (r12 * r13 * r14 + r12 * r23 * r24 + r13 * r23 * r34 + r14 * r24 * r34);
}
// true when the 4 x 4 correlation matrix is positive definite (Cholesky; every pivot > 0)
export function positiveDefinite(R) {
  const L = R.map(() => [0, 0, 0, 0]);
  for (let i = 0; i < 4; i++) {
    for (let j = 0; j <= i; j++) {
      let s = R[i][j];
      for (let k = 0; k < j; k++) s -= L[i][k] * L[j][k];
      if (i === j) { if (!(s > 0)) return false; L[i][i] = Math.sqrt(s); } else L[i][j] = s / L[j][j];
    }
  }
  return true;
}
// r = { r12, r34, r13, r14, r23, r24 }, every |r| < 1 and the matrix positive definite (checked by the caller)
export function nonOverlapping(r, n, zc, pOfZ, fisherCI, bound) {
  const { r12, r34, r13, r14, r23, r24 } = r;
  const dz = Math.atanh(r12) - Math.atanh(r34), s = Math.sqrt(n - 3);
  const psi = psiOf(r12, r34, r13, r14, r23, r24);
  const c = psi / ((1 - r12 * r12) * (1 - r34 * r34));
  const rb = (r12 + r34) / 2, cbar = psiOf(rb, rb, r13, r14, r23, r24) / ((1 - rb * rb) * (1 - rb * rb));
  const zS = dz * s / Math.sqrt(2 - 2 * cbar), zR = dz * s / Math.sqrt(2 - 2 * c);
  const zPF = Math.sqrt(n) * (r12 - r34) / Math.sqrt((1 - r12 * r12) ** 2 + (1 - r34 * r34) ** 2 - 2 * psi);
  const [l1, u1] = fisherCI(r12, n, zc), [l2, u2] = fisherCI(r34, n, zc), d = r12 - r34;
  const sg = zc < 0 ? -1 : 1; // one-sided level below 0.5: the bound lies on the other side of the estimate
  const ci = bound(d - sg * Math.sqrt(Math.max(0, (r12 - l1) ** 2 + (u2 - r34) ** 2 - 2 * c * (r12 - l1) * (u2 - r34))),
    d + sg * Math.sqrt(Math.max(0, (u1 - r12) ** 2 + (r34 - l2) ** 2 - 2 * c * (u1 - r12) * (r34 - l2))));
  return {
    z: zS, difference: d, ci, covarianceZ: cbar, correlationR: c,
    tests: {
      steiger_1980_pooled: { statistic: zS, p: pOfZ(zS) },
      raghunathan_1996: { statistic: zR, p: pOfZ(zR) },
      pearson_filon_1898: { statistic: zPF, p: pOfZ(zPF) },
    },
  };
}
