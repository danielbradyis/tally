// Tally engine, results: instrumental variables by two-stage least squares (catalogue row 9.7) and the sharp regression
// discontinuity by local linear regression (row 9.6).
// MIT, Copyright (c) 2026 Daniel Brady. Clean-room, from Wooldridge (2010) Econometric Analysis of Cross Section and Panel
// Data, chapters 5 and 6 (2SLS, its covariance, Sargan's test), Staiger and Stock (1997) (first-stage F), Hahn, Todd and van
// der Klaauw (2001) and Imbens and Lemieux (2008) J Econometrics 142:615-635 (local linear RD); formulas only.
//
// iv2sls({ y, endogenous: { name: list }, instruments: { name: list }, exogenous: { name: list } }, { level })
//   X = [1, exogenous, endogenous] (k columns), Z = [1, exogenous, instruments]; Xhat = Z (Z'Z)^-1 Z'X (least squares by
//   pivoted QR); beta = (Xhat'Xhat)^-1 Xhat'y; residuals e = y - X beta (with the endogenous columns themselves).
//   Classical covariance s^2 (Xhat'Xhat)^-1 with s^2 = e'e / (n - k); robust HC1 n / (n - k) (Xhat'Xhat)^-1 Xhat' diag(e^2)
//   Xhat (Xhat'Xhat)^-1; t tests and intervals on n - k degrees of freedom (linearmodels IV2SLS with debiased = True).
//   First stage, per endogenous column: R^2 and the partial F of the excluded instruments (classical, (RSS_r - RSS_f) / q
//   over RSS_f / (n - kz)), shown as information (weak below about 10, Staiger and Stock). With two or more endogenous
//   columns the per-column F can reassure falsely (instruments that move every column the same way): craggDonald gives the
//   Cragg-Donald minimum-eigenvalue statistic and the Stock and Yogo (2005, Table 5.2) critical value for a 10% maximal
//   size of a nominal 5% 2SLS test (two endogenous columns, 2 to 10 instruments); weak_instruments when it is below it (or
//   any partial F below 10); weak_instrument_test_not_tabulated when no value is tabulated (craggDonald null with one
//   column, where it equals the partial F). Sargan's over-identification test
//   (more instruments than endogenous columns): n R^2 of e on Z, chi-square on (instruments - endogenous) df.
//   Refusals { ok: false, analysis: 'iv_2sls', reason }: input_missing, (column reasons with column), under_identified (fewer
//   instruments than endogenous columns), collinear (Z or X not of full rank: an instrument or column repeats another),
//   not_identified (Xhat not of full rank: the instruments do not move an endogenous column), too_few_rows (n <= kz + 1),
//   too_large (more than 200000 rows, more than 50 columns, or n kz^2 above 5e6), bad_level, name_repeated (a name in two roles).
//
// ivGmm({ y, endogenous, instruments, exogenous }, { level })   (catalogue row 9.15; statistics batch 22, 9 Dec 2026)
//   Linear instrumental-variable GMM (Hansen 1982 Econometrica 50:1029-1054; Hayashi 2000 Econometrics ch. 3; formulas only).
//   X = [1, exogenous, endogenous] (k columns), Z = [1, exogenous, instruments] (L columns), moments g_i = z_i (y_i - x_i'b).
//   One step: W1 = (Z'Z / n)^-1, which is two-stage least squares. Two step (efficient under heteroscedasticity): S = (1 / n)
//   sum u1_i^2 z_i z_i' from the one-step residuals u1, W2 = S^-1, b2 = (Sxz W2 Szx)^-1 Sxz W2 Szy (Sxz = X'Z / n, Szy = Z'y / n).
//   Robust covariance of each step (as linearmodels IVGMM, cov_type robust, not debiased): with W that step's weight and S_u the
//   moment covariance at that step's own residuals, V = (Sxz W Szx)^-1 (Sxz W S_u W Szx) (Sxz W Szx)^-1 / n; z tests and
//   normal intervals (large-sample). Hansen's J (over-identified only): n gbar' W2 gbar at b2, gbar = Z'u2 / n, chi-square on
//   L - k df (the minimised two-step objective). First stage as iv2sls (R^2 and the partial F of the excluded instruments;
//   warning weak_instruments below 10, Staiger and Stock 1997; with two or more endogenous columns also the Cragg-Donald
//   test against Stock and Yogo, as iv2sls). Exactly identified: both steps equal IV and J is null.
//   Units: every column but the intercept is centred and scaled to SD 1 before the moments are formed (GMM estimates and J
//   are unchanged by such a change of Z; b and V are carried back to the user's units), so badly scaled or large-mean
//   columns do not make S or Sxz W Szx look singular.
//   Refusals { ok: false, analysis: 'iv_gmm', reason }: as iv2sls (input_missing, column reasons, under_identified,
//   collinear, not_identified, too_few_rows, too_large: more than 200000 rows, more than 50 columns, or n L^2 above 5e6,
//   bad_level, name_repeated), y_constant, constant_column (with column; constant up to rounding), perfect_fit (the
//   one-step residuals are zero up to rounding: S is not defined), moment_covariance_singular.
//
// regressionDiscontinuity({ x, y }, { cutoff, bandwidth, level })
//   Rows with |x - cutoff| < bandwidth get the triangular weight 1 - |x - cutoff| / bandwidth (others are left out); on each
//   side (left x < cutoff, right x >= cutoff) a weighted least-squares line in (x - cutoff). Estimate = right intercept - left
//   intercept. Robust SE: the HC1 sandwich of each side's weighted fit (m / (m - 2), m rows with weight above 0), summed
//   across the sides (statsmodels WLS with cov_type HC1); the conventional SE beside it. Normal intervals. The bandwidth is
//   the user's: no data-driven choice and no bias correction are made here (not built).
//   Refusals { ok: false, analysis: 'regression_discontinuity', reason }: input_missing, (column reasons), bad_cutoff,
//   bandwidth_needed, bandwidth_choice_not_built (a word given as the bandwidth, such as a named automatic rule),
//   bad_bandwidth, too_few_rows (fewer than 3 weighted rows, or one x value, on a side, with side),
//   too_large (more than 1e6 rows), bad_level.
import { refuse, isList, leastSquares } from './sbkit.mjs';
import { namedColumns, column, invert, waldRows, levelOf, goodLevel } from './regkit.mjs';
import { spdInverse, chol, cholSolve } from './sb21kit.mjs';
import { symEigen } from './sb10kit.mjs';
import { nearConstant, rssIsZero, sumSquares } from './zerotest.mjs';

const IV = 'iv_2sls', RD = 'regression_discontinuity', GMM = 'iv_gmm';
const crossprod = (A, B, w = null) => {   // A' diag(w) B for row-major n x a and n x b
  const a = A[0].length, b = B[0].length, M = Array.from({ length: a }, () => new Array(b).fill(0));
  for (let i = 0; i < A.length; i++) { const ra = A[i], rb = B[i], wi = w ? w[i] : 1; for (let j = 0; j < a; j++) { const v = ra[j] * wi; if (v) for (let l = 0; l < b; l++) M[j][l] += v * rb[l]; } }
  return M;
};
// Stock and Yogo (2005) Table 5.2: critical values of the Cragg-Donald statistic for a test that the 2SLS Wald test of
// nominal size 5% has maximal size above 10%, two endogenous columns, K2 = 2 to 10 excluded instruments (index K2 - 2).
// Other counts are not tabulated here: warning weak_instrument_test_not_tabulated rather than reassurance.
const SY_SIZE10_KE2 = [7.03, 13.43, 16.87, 19.45, 21.68, 23.72, 25.64, 27.51, 29.32];
// Cragg-Donald (1993) minimum-eigenvalue statistic (Stock and Yogo 2005 eq. 3.6 with exogenous columns partialled out):
// min eig of Sigma^-1/2' X' P X Sigma^-1/2 / ki, with X'PX = Rr - Rf (residual cross-products of the endogenous columns on
// [1, exogenous] and on all of Z) and Sigma = Rf / (n - kz). Rr and Rf in any common scale. With one endogenous column it
// is the partial F. -> { statistic, critical10, warning } (warning null, weak_instruments or weak_instrument_test_not_tabulated)
function craggDonald(Rr, Rf, n, kz, ki) {
  const ke = Rf.length, Lc = chol(Rf);
  if (!Lc) return { statistic: NaN, critical10: null, warning: 'weak_instruments' };
  // C = Lc^-1 (Rr - Rf) Lc^-T by forward substitution, column by column then row by row
  const fwd = b => { const z = new Array(ke); for (let i = 0; i < ke; i++) { let t = b[i]; for (let j = 0; j < i; j++) t -= Lc[i][j] * z[j]; z[i] = t / Lc[i][i]; } return z; };
  const M = Rr.map((r, a) => r.map((v, b) => v - Rf[a][b]));
  const T = M[0].map((_, c) => fwd(M.map(r => r[c])));          // T[c][i] = (Lc^-1 M)[i][c]
  const C = T[0].map((_, j) => fwd(T.map(r => r[j])));          // C = (Lc^-1 M) Lc^-T, symmetric
  const S = C.map((r, a) => r.map((v, b) => (v + C[b][a]) / 2));
  const E = symEigen(S, false);
  const g = E ? Math.min(...E.values) * (n - kz) / ki : NaN;
  const crit = ke === 2 && ki >= 2 && ki <= 10 ? SY_SIZE10_KE2[ki - 2] : null;
  const warning = !(g >= 0) || (crit !== null && g < crit) ? 'weak_instruments' : crit === null ? 'weak_instrument_test_not_tabulated' : null;
  return { statistic: g, critical10: crit, warning };
}
// first-stage strength: one endogenous column, its partial F below 10 (Staiger and Stock 1997); two or more, any partial F
// below 10 or the Cragg-Donald statistic below the Stock-Yogo critical value (or that value not tabulated)
function weakCheck(out, firstStage, ke, cd) {
  let weak = firstStage.some(f => !(f.partialF >= 10));
  if (ke > 1) {
    const c = cd();
    out.craggDonald = { statistic: c.statistic, stockYogoSize10: c.critical10 };
    if (c.warning === 'weak_instruments') weak = true;
    else if (c.warning && !weak) out.warnings.push(c.warning);
  } else out.craggDonald = null;
  if (weak) out.warnings.unshift('weak_instruments');
}
const mul = (A, B) => A.map(r => B[0].map((_, l) => r.reduce((s, v, k) => s + v * B[k][l], 0)));

export function createCausal({ dist }) {
  function iv2sls(input, options = {}) {
    const q = input && typeof input === 'object' && !isList(input) ? input : null, o = options && typeof options === 'object' ? options : {};
    if (!q || q.y === undefined) return refuse(IV, 'input_missing');
    const level = levelOf(o);
    if (!goodLevel(level)) return refuse(IV, 'bad_level');
    const Y = column(q.y, 'y');
    if (Y.reason) return refuse(IV, Y.reason, { column: Y.column });
    const n = Y.values.length;
    if (n > 2e5) return refuse(IV, 'too_large');
    const En = namedColumns(q.endogenous, { n, field: 'endogenous' });
    if (En.reason) return refuse(IV, En.reason === 'too_many_columns' ? 'too_large' : En.reason, { column: En.column });
    const In = namedColumns(q.instruments, { n, field: 'instruments' });
    if (In.reason) return refuse(IV, In.reason === 'too_many_columns' ? 'too_large' : In.reason, { column: In.column });
    const Ex = namedColumns(q.exogenous, { n, field: 'exogenous', allowEmpty: true });
    if (Ex.reason) return refuse(IV, Ex.reason === 'too_many_columns' ? 'too_large' : Ex.reason, { column: Ex.column });
    const seen = new Set();
    for (const nm of [...Ex.names, ...En.names, ...In.names]) { if (seen.has(nm)) return refuse(IV, 'name_repeated', { column: nm }); seen.add(nm); }
    const ke = En.names.length, ki = In.names.length, kx = Ex.names.length, k = 1 + kx + ke, kz = 1 + kx + ki;
    if (ki < ke) return refuse(IV, 'under_identified');
    if (kz > 50) return refuse(IV, 'too_large');
    if (n <= kz + 1) return refuse(IV, 'too_few_rows');
    if (n * kz * kz > 5e6) return refuse(IV, 'too_large');
    const X = Array.from({ length: n }, (_, i) => [1, ...Ex.cols.map(c => c[i]), ...En.cols.map(c => c[i])]);
    const Z = Array.from({ length: n }, (_, i) => [1, ...Ex.cols.map(c => c[i]), ...In.cols.map(c => c[i])]);
    const R = Array.from({ length: n }, (_, i) => [1, ...Ex.cols.map(c => c[i])]);   // restricted first stage
    if (leastSquares(Z, Y.values).rank < kz || leastSquares(X, Y.values).rank < k) return refuse(IV, 'collinear');
    // first stage: each endogenous column on Z, fitted values and the partial F
    const Xhat = X.map(r => r.slice()), firstStage = [], resZ = [], resR = [];
    for (let e = 0; e < ke; e++) {
      const col = En.cols[e], f = leastSquares(Z, col), r = leastSquares(R, col);
      for (let i = 0; i < n; i++) Xhat[i][1 + kx + e] = f.fitted[i];
      resZ.push(col.map((v, i) => v - f.fitted[i])); resR.push(col.map((v, i) => v - r.fitted[i]));
      let m = 0; for (const v of col) m += v; m /= n; let tss = 0; for (const v of col) tss += (v - m) ** 2;
      const F = ((r.rss - f.rss) / ki) / (f.rss / (n - kz));
      firstStage.push({ name: En.names[e], rSquared: 1 - f.rss / tss, partialF: F, df1: ki, df2: n - kz, p: dist.fSf(F, ki, n - kz) });
    }
    const s2 = leastSquares(Xhat, Y.values);
    if (s2.rank < k) return refuse(IV, 'not_identified');
    const beta = s2.coef, e = Y.values.map((v, i) => v - X[i].reduce((s, x, j) => s + x * beta[j], 0));
    let rss = 0; for (const v of e) rss += v * v;
    const B = invert(crossprod(Xhat, Xhat));
    if (!B) return refuse(IV, 'not_identified');
    const s2hat = rss / (n - k), Vc = B.map(r => r.map(v => v * s2hat));
    const meat = crossprod(Xhat, Xhat, e.map(v => v * v)), Vr = mul(mul(B, meat), B).map(r => r.map(v => v * n / (n - k)));
    const names = ['(intercept)', ...Ex.names, ...En.names];
    const out = { ok: true, analysis: IV, n, level, df: n - k, coefficients: waldRows(names, beta, Vc, dist, level, { df: n - k }),
      robust: { type: 'HC1', coefficients: waldRows(names, beta, Vr, dist, level, { df: n - k }) }, sigma: Math.sqrt(s2hat), firstStage, warnings: [] };
    weakCheck(out, firstStage, ke, () => {
      const dot = (a, b) => { let t = 0; for (let i = 0; i < n; i++) t += a[i] * b[i]; return t; };
      return craggDonald(resR.map(a => resR.map(b => dot(a, b))), resZ.map(a => resZ.map(b => dot(a, b))), n, kz, ki);
    });
    if (ki > ke) {
      const a = leastSquares(Z, e); let me = 0; for (const v of e) me += v; me /= n; let tss = 0; for (const v of e) tss += (v - me) ** 2;
      const S = n * (1 - a.rss / tss), df = ki - ke;
      out.sargan = { statistic: S, df, p: dist.chi2Sf(Math.max(0, S), df) };
    } else out.sargan = null;
    return out;
  }

  // statistics batch 22 (9 Dec 2026): linear IV GMM, one step (2SLS) and two step, Hansen's J; see the header
  function ivGmm(input, options = {}) {
    const q = input && typeof input === 'object' && !isList(input) ? input : null, o = options && typeof options === 'object' ? options : {};
    if (!q || q.y === undefined) return refuse(GMM, 'input_missing');
    const level = levelOf(o);
    if (!goodLevel(level)) return refuse(GMM, 'bad_level');
    const Y = column(q.y, 'y');
    if (Y.reason) return refuse(GMM, Y.reason, { column: Y.column });
    const n = Y.values.length;
    if (n > 2e5) return refuse(GMM, 'too_large');
    const cols = Object.create(null);
    for (const [key, field, allowEmpty] of [['En', 'endogenous', false], ['In', 'instruments', false], ['Ex', 'exogenous', true]]) {
      const c = namedColumns(q[field], { n, field, allowEmpty });
      if (c.reason) return refuse(GMM, c.reason === 'too_many_columns' ? 'too_large' : c.reason, { column: c.column });
      cols[key] = c;
    }
    const { En, In, Ex } = cols, seen = new Set();
    for (const nm of [...Ex.names, ...En.names, ...In.names]) { if (seen.has(nm)) return refuse(GMM, 'name_repeated', { column: nm }); seen.add(nm); }
    const ke = En.names.length, ki = In.names.length, kx = Ex.names.length, k = 1 + kx + ke, L = 1 + kx + ki;
    if (ki < ke) return refuse(GMM, 'under_identified');
    if (L > 50) return refuse(GMM, 'too_large');
    if (n <= L + 1) return refuse(GMM, 'too_few_rows');
    if (n * L * L > 5e6) return refuse(GMM, 'too_large');
    if (nearConstant(Y.values)) return refuse(GMM, 'y_constant');
    const named = [...Ex.names.map((nm, j) => [nm, Ex.cols[j]]), ...En.names.map((nm, j) => [nm, En.cols[j]]), ...In.names.map((nm, j) => [nm, In.cols[j]])];
    for (const [nm, c] of named) if (nearConstant(c)) return refuse(GMM, 'constant_column', { column: nm });
    // centre and scale every column but the intercept (and centre y); see the header
    const std = c => { let m = 0; for (const v of c) m += v; m /= n; let s = 0; for (const v of c) s += (v - m) * (v - m); s = Math.sqrt(s / n); return { m, s, v: c.map(v => (v - m) / s) }; };
    const sEx = Ex.cols.map(std), sEn = En.cols.map(std), sIn = In.cols.map(std);
    let ym = 0; for (const v of Y.values) ym += v; ym /= n;
    const y = Y.values.map(v => v - ym);
    // columns: the intercept, exogenous, instruments, endogenous, y; one cross-product matrix G = C'C / n of them all
    const C = [new Float64Array(n).fill(1), ...[...sEx, ...sIn, ...sEn].map(c => Float64Array.from(c.v)), Float64Array.from(y)];
    const m = C.length, G = Array.from({ length: m }, () => new Array(m).fill(0));
    for (let a = 0; a < m; a++) for (let b = a; b < m; b++) { const ca = C[a], cb = C[b]; let s = 0; for (let i = 0; i < n; i++) s += ca[i] * cb[i]; G[a][b] = G[b][a] = s / n; }
    const ex = Array.from({ length: kx }, (_, j) => 1 + j), zi = [0, ...ex, ...Array.from({ length: ki }, (_, j) => 1 + kx + j)];
    const xi = [0, ...ex, ...Array.from({ length: ke }, (_, j) => 1 + kx + ki + j)], yi = m - 1;
    const sub = (r, c) => r.map(a => c.map(b => G[a][b]));
    if (!chol(sub(zi, zi)) || !chol(sub(xi, xi))) return refuse(GMM, 'collinear');
    const rssOn = (rows, c) => { const Lc = chol(sub(rows, rows)), g = rows.map(a => G[a][c]), b = cholSolve(Lc, g); return G[c][c] - b.reduce((s, v, a) => s + v * g[a], 0); };
    const firstStage = [];
    for (let e = 0; e < ke; e++) {
      const c = 1 + kx + ki + e, rf = rssOn(zi, c), rr = rssOn([0, ...ex], c);
      const F = ((rr - rf) / ki) / (rf / (n - L));
      firstStage.push({ name: En.names[e], rSquared: 1 - rf / G[c][c], partialF: F, df1: ki, df2: n - L, p: dist.fSf(F, ki, n - L) });
    }
    const tr = M => M[0].map((_, a) => M.map(r => r[a]));
    const Sxz = sub(xi, zi), Szx = tr(Sxz), Szy = zi.map(a => G[a][yi]);
    const W1 = spdInverse(sub(zi, zi));
    if (!W1) return refuse(GMM, 'collinear');
    const solve = W => {   // b = (Sxz W Szx)^-1 Sxz W Szy
      const SW = mul(Sxz, W), A = spdInverse(mul(SW, Szx));
      if (!A) return null;
      const r = SW.map(row => row.reduce((s, v, a) => s + v * Szy[a], 0));
      return { b: A.map(row => row.reduce((s, v, a) => s + v * r[a], 0)), A, SW };
    };
    const resid = b => { const u = Float64Array.from(y); xi.forEach((a, j) => { const c = C[a], bj = b[j]; for (let i = 0; i < n; i++) u[i] -= bj * c[i]; }); return u; };
    const momentCov = u => { const u2 = u.map(v => v * v), S = Array.from({ length: L }, () => new Array(L).fill(0));
      for (let a = 0; a < L; a++) for (let b = a; b < L; b++) { const ca = C[zi[a]], cb = C[zi[b]]; let s = 0; for (let i = 0; i < n; i++) s += u2[i] * ca[i] * cb[i]; S[a][b] = S[b][a] = s / n; }
      return S; };
    const sandwich = (st, u) => {
      const V = mul(mul(st.A, mul(mul(st.SW, momentCov(u)), tr(st.SW))), st.A).map(r => r.map(v => v / n));
      return V.map((r, a) => r.map((v, c) => (v + V[c][a]) / 2));
    };
    const st1 = solve(W1);
    if (!st1) return refuse(GMM, 'not_identified');
    const u1 = resid(st1.b), rss1 = u1.reduce((s, v) => s + v * v, 0);
    let tssY = 0; for (const v of y) tssY += v * v;
    if (rssIsZero(rss1, tssY, sumSquares(Y.values))) return refuse(GMM, 'perfect_fit');
    const W2 = spdInverse(momentCov(u1));
    if (!W2) return refuse(GMM, 'moment_covariance_singular');
    const st2 = solve(W2);
    if (!st2) return refuse(GMM, 'not_identified');
    const u2 = resid(st2.b), g2 = zi.map(a => { const c = C[a]; let t = 0; for (let i = 0; i < n; i++) t += c[i] * u2[i]; return t / n; });
    // back to the user's units: b = T bs, V = T Vs T' (the intercept also takes back the mean of y)
    const sc = [...sEx, ...sEn], T = Array.from({ length: k }, () => new Array(k).fill(0));
    T[0][0] = 1; sc.forEach((c, j) => { T[0][j + 1] = -c.m / c.s; T[j + 1][j + 1] = 1 / c.s; });
    const back = (st, u) => {
      const b = T.map(r => r.reduce((s, v, a) => s + v * st.b[a], 0));
      b[0] += ym;
      return { b, V: mul(mul(T, sandwich(st, u)), tr(T)) };
    };
    const one = back(st1, u1), two = back(st2, u2);
    const names = ['(intercept)', ...Ex.names, ...En.names];
    const out = { ok: true, analysis: GMM, n, level, instruments: L, parameters: k, weight: 'heteroscedasticity_robust',
      oneStep: { method: '2sls', coefficients: waldRows(names, one.b, one.V, dist, level) },
      twoStep: { method: 'efficient_two_step', coefficients: waldRows(names, two.b, two.V, dist, level) },
      covariance: 'robust_sandwich_not_debiased', firstStage, warnings: [] };
    weakCheck(out, firstStage, ke, () => {
      const en = Array.from({ length: ke }, (_, e) => 1 + kx + ki + e), rows0 = [0, ...ex];
      const resid = rows => { const Lc = chol(sub(rows, rows)), B = en.map(c => cholSolve(Lc, rows.map(a => G[a][c])));
        return en.map((a, i) => en.map((b, j) => G[a][b] - rows.reduce((s, r, t) => s + G[r][b] * B[i][t], 0))); };
      return craggDonald(resid(rows0), resid(zi), n, L, ki);
    });
    if (L > k) {
      const J = n * g2.reduce((s, v, a) => s + v * W2[a].reduce((t, w, c) => t + w * g2[c], 0), 0), df = L - k;
      out.hansenJ = { statistic: J, df, p: dist.chi2Sf(Math.max(0, J), df) };
    } else { out.hansenJ = null; out.warnings.push('exactly_identified_no_j_test'); }
    return out;
  }

  function regressionDiscontinuity(input, options = {}) {
    const q = input && typeof input === 'object' && !isList(input) ? input : null, o = options && typeof options === 'object' ? options : {};
    if (!q || q.x === undefined || q.y === undefined) return refuse(RD, 'input_missing');
    const level = levelOf(o);
    if (!goodLevel(level)) return refuse(RD, 'bad_level');
    const xs = column(q.x, 'x');
    if (xs.reason) return refuse(RD, xs.reason, { column: 'x' });
    const n = xs.values.length;
    if (n > 1e6) return refuse(RD, 'too_large');
    const ys = column(q.y, 'y', n);
    if (ys.reason) return refuse(RD, ys.reason, { column: 'y' });
    const c = o.cutoff === undefined ? 0 : o.cutoff;
    if (!(typeof c === 'number' && Number.isFinite(c) && Math.abs(c) < 1e75)) return refuse(RD, 'bad_cutoff');
    if (o.bandwidth === undefined) return refuse(RD, 'bandwidth_needed');
    if (typeof o.bandwidth === 'string') return refuse(RD, 'bandwidth_choice_not_built', { bandwidth: o.bandwidth });
    const h = o.bandwidth;
    if (!(typeof h === 'number' && Number.isFinite(h) && h > 0 && h < 1e75)) return refuse(RD, 'bad_bandwidth');
    const side = right => {
      const rows = [];
      for (let i = 0; i < n; i++) { const d = xs.values[i] - c; if ((right ? d >= 0 : d < 0) && Math.abs(d) < h) rows.push(i); }
      const m = rows.length, w = rows.map(i => 1 - Math.abs(xs.values[i] - c) / h);
      if (m < 3 || !rows.some(i => xs.values[i] !== xs.values[rows[0]])) return null;
      const Xs = rows.map(i => [1, (xs.values[i] - c) / h]);   // slope per bandwidth unit for conditioning; rescaled below
      const A = invert(crossprod(Xs, Xs, w));
      if (!A) return null;
      const xty = [0, 0]; rows.forEach((i, a) => { xty[0] += w[a] * ys.values[i]; xty[1] += w[a] * Xs[a][1] * ys.values[i]; });
      const b = [A[0][0] * xty[0] + A[0][1] * xty[1], A[1][0] * xty[0] + A[1][1] * xty[1]];
      const e = rows.map((i, a) => ys.values[i] - b[0] - b[1] * Xs[a][1]);
      let s2 = 0; e.forEach((v, a) => { s2 += w[a] * v * v; }); s2 /= m - 2;
      const meat = crossprod(Xs, Xs, w.map((v, a) => v * v * e[a] * e[a])), V = mul(mul(A, meat), A).map(r => r.map(v => v * m / (m - 2)));
      return { n: m, intercept: b[0], slope: b[1] / h, varRobust: V[0][0], varConventional: s2 * A[0][0] };
    };
    const L = side(false), Rt = side(true);
    if (!L) return refuse(RD, 'too_few_rows', { side: 'left' });
    if (!Rt) return refuse(RD, 'too_few_rows', { side: 'right' });
    const est = Rt.intercept - L.intercept, se = Math.sqrt(L.varRobust + Rt.varRobust), seC = Math.sqrt(L.varConventional + Rt.varConventional);
    const z = -dist.normInv((1 - level) / 2), zs = est / se;
    return { ok: true, analysis: RD, cutoff: c, bandwidth: h, kernel: 'triangular', level, estimate: est,
      se, z: zs, p: 2 * dist.normSf(Math.abs(zs)), interval: [est - z * se, est + z * se], seConventional: seC,
      left: { n: L.n, intercept: L.intercept, slope: L.slope }, right: { n: Rt.n, intercept: Rt.intercept, slope: Rt.slope },
      bandwidthChosenBy: 'user', warnings: [] };
  }
  return { iv2sls, ivGmm, regressionDiscontinuity };
}
