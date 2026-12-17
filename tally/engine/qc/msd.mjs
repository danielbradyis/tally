// Multivariate statistical distance (MSD) comparison of dissolution profiles, catalogue 22.15 (the step after a
// refused plain f2). Tsong, Hammerstrom, Sathe and Shah 1996 (Drug Inf J 30:1105-1112); FDA 1997 SUPAC-MR guidance,
// Appendix B. Clean-room: written from the method, not from any implementation. Plain results; { error: code } for
// bad input; no screen words.
//   p time points, nR and nT units; xR, xT mean profiles; SR, ST unit covariances (divisor n - 1)
//   S  = ((nR - 1) SR + (nT - 1) ST) / (nR + nT - 2)                     pooled covariance
//   d  = xT - xR;  DM = sqrt(d' S^-1 d)                                    the MSD (Mahalanobis distance)
//   K  = nR nT / (nR + nT) * (nR + nT - p - 1) / ((nR + nT - 2) p)
//   Fc = F quantile (confidence; p, nR + nT - p - 1); default confidence 0.90 (Tsong: 90 % region)
//   region { y : K (y - d)' S^-1 (y - d) <= Fc } is a ball of radius r = sqrt(Fc / K) around d in the S^-1 metric, so
//   DM over the region runs from max(0, DM - r) to DM + r. Tsong's boundary points d (1 +/- r / DM) are returned too,
//   with lowerTsong = |DM - r|, the distance of d (1 - r / DM); it is not the minimum when the origin lies inside the
//   region (r > DM; then `lower` is 0). The decision uses only the upper bound, so the two never disagree on it.
//   limit: Dg = maxDiff at each point (default 10, percent dissolved; a number or one per point); DMlimit = sqrt(Dg' S^-1 Dg)
//   decision: similar when the upper bound DM + r is at most DMlimit
//   also: Hotelling T2 = nR nT / (nR + nT) DM^2, F = K DM^2 on (p, nR + nT - p - 1) df, p-value of "no difference"
// Refusals: 'too_few_units' when nR + nT - p - 1 < 1 or a product has fewer than 2 units; 'singular_covariance' when
// a Cholesky pivot of S, relative to its diagonal entry (1 - R^2 of that point on the earlier ones), is below
// singularTol (default 1e-10), or S has a zero diagonal. `needed` is the total units (p + 2), `neededEach` 2 per product.
// A maxDiff array longer than `points` is cut to the first `points` values (the hook passes points after truncation).

const err = code => ({ error: code });
const okMatrix = (m, nt) => Array.isArray(m) && m.every(r => Array.isArray(r) && r.length === nt && r.every(Number.isFinite));

function cholesky(S, tol) {
  const p = S.length, L = Array.from({ length: p }, () => new Float64Array(p));
  for (let j = 0; j < p; j++) {
    if (!(S[j][j] > 0)) return null;
    let s = S[j][j];
    for (let k = 0; k < j; k++) s -= L[j][k] ** 2;
    if (!(s / S[j][j] >= tol)) return null;
    L[j][j] = Math.sqrt(s);
    for (let i = j + 1; i < p; i++) {
      let t = S[i][j];
      for (let k = 0; k < j; k++) t -= L[i][k] * L[j][k];
      L[i][j] = t / L[j][j];
    }
  }
  return L;
}
// v' S^-1 v with S = L L': solve L z = v, return z'z
function quad(L, v) {
  const p = v.length, z = new Float64Array(p);
  let q = 0;
  for (let i = 0; i < p; i++) { let s = v[i]; for (let k = 0; k < i; k++) s -= L[i][k] * z[k]; z[i] = s / L[i][i]; q += z[i] * z[i]; }
  return q;
}

export function createMsd({ dist }) {
  return function msd(ref, test, options = {}) {
    if (!Array.isArray(ref) || !Array.isArray(test) || !Array.isArray(ref[0])) return err('units_invalid');
    const all = ref[0].length;
    if (!okMatrix(ref, all) || !okMatrix(test, all)) return err('units_invalid');
    const { maxDiff = 10, confidence = 0.9, singularTol = 1e-10, points = all } = options;
    if (!Number.isInteger(points) || points < 1 || points > all) return err('points_invalid');
    if (!(confidence > 0 && confidence < 1)) return err('confidence_invalid');
    const dg = Array.isArray(maxDiff) ? maxDiff.slice(0, points) : Array(points).fill(maxDiff);
    if (dg.length !== points || !dg.every(v => Number.isFinite(v) && v > 0)) return err('max_diff_invalid');
    const p = points, nR = ref.length, nT = test.length, N = nR + nT, df2 = N - p - 1;
    if (nR < 2 || nT < 2 || df2 < 1) return { status: 'refused', reason: 'too_few_units', units: [nR, nT], points: p, needed: p + 2, neededEach: 2 };
    const meanOf = m => Array.from({ length: p }, (_, j) => m.reduce((s, r) => s + r[j], 0) / m.length);
    const xR = meanOf(ref), xT = meanOf(test);
    const S = Array.from({ length: p }, () => new Array(p).fill(0));
    for (const [m, x] of [[ref, xR], [test, xT]]) for (const r of m) for (let i = 0; i < p; i++) for (let j = 0; j <= i; j++) S[i][j] += (r[i] - x[i]) * (r[j] - x[j]);
    for (let i = 0; i < p; i++) for (let j = 0; j <= i; j++) { S[i][j] /= N - 2; S[j][i] = S[i][j]; }
    const L = cholesky(S, singularTol);
    if (!L) return { status: 'refused', reason: 'singular_covariance', points: p, pooledCov: S };
    const d = xT.map((v, j) => v - xR[j]);
    const dm = Math.sqrt(quad(L, d)), dmLimit = Math.sqrt(quad(L, dg));
    const K = ((nR * nT) / N) * (df2 / ((N - 2) * p));
    const fCrit = dist.f_isf(1 - confidence, p, df2), r = Math.sqrt(fCrit / K);
    const lower = Math.max(0, dm - r), upper = dm + r;
    const t2 = ((nR * nT) / N) * dm * dm, F = K * dm * dm;
    const c = dm > 0 ? r / dm : null;
    return {
      status: 'done', points: p, units: [nR, nT], meanRef: xR, meanTest: xT, diff: d, pooledCov: S,
      msd: dm, msdLimit: dmLimit, maxDiff: dg, confidence, K, df: [p, df2], fCrit, radius: r,
      lower, lowerTsong: Math.abs(dm - r), upper, similar: upper <= dmLimit,
      boundaryPoints: c === null ? null : { lower: d.map(v => v * (1 - c)), upper: d.map(v => v * (1 + c)) },
      hotellingT2: t2, F, pValue: dist.f_sf(F, p, df2),
    };
  };
}
