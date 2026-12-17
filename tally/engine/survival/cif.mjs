// Tally survival engine: competing risks (TA-G6-7; catalogue row 12.12).
// Plain JavaScript on the linear algebra module (Cholesky) and the distributions adapter.
// Written from Kalbfleisch and Prentice (2002, ch. 8), Aalen (1978), Gray (1988, Ann. Statist. 16:1141),
// Fine and Gray (1999, JASA 94:496) and Pintilie (2006, Competing Risks, ch. 4, 5). No code from R
// cmprsk (GPL) or lifelines: their numbers are used in the tests only.
//
//   const cr = createCompetingRisks({ la, dist });   // la = await loadLinalg(...), dist = await loadDist()
//   cr.cuminc(data, { level, at, censored, rho })   // Aalen-Johansen per group and cause; Gray's test
//   cr.gray(data, { cause, censored, rho })         // Gray's K-sample test for one cause (strata allowed)
//   cr.crr(data, { cause, censored, level, tf, newdata }) // Fine-Gray regression; data.cengroup, data.x2 + tf,
//                                                    // newdata -> predicted cumulative incidence with limits
//
// data: { time, status, group (optional), strata (optional, Gray's test only), x: { name: numbers } (crr),
//   x2 (crr, time-varying with tf), cengroup (crr, censoring groups) }.
// status: the censoring code (`censored`, default 0; compared with ===, so the string '0' is a cause
// unless `censored: '0'`) or a cause code (number or string). Rows with a
// missing value are refused (TypeError): the caller drops them and says so.
//
// Conventions (each tested against R cmprsk 2.2.12; Gray's test also tested with strata):
// - Cumulative incidence F_k(t) = sum over event times u <= t of S(u-) d_k(u) / n(u), S the all-cause
//   Kaplan-Meier, n(u) the number with time >= u (censored at u counts as at risk at u).
// - Its variance is cuminc's: the delta method on the two counting processes (this cause, all other
//   causes), taken as uncorrelated, each increment with variance (d/n^2)(1 - (d-1)/(n-1)) (d/n^2 when
//   d <= 1). Limits: log(-log F) scale, F^exp(+-z se / (F log F)) (none where F is 0 or 1).
// - Gray's test: score z_k = sum W(t) [d_1k - R_k d_1. / R_.], R_k = n_k (1 - F_1k(t-)) / S_k(t-), weight
//   W(t) = (1 - F0(t-))^rho, F0 the pooled (null) cumulative incidence of the cause in the stratum (cmprsk's
//   rho, default 0; W = 0 once 1 - F0 <= 0); chi-squared on K - 1 df from the first K - 1 scores; strata add
//   scores and variances.
// - Fine-Gray: Breslow ties; subjects with a competing event stay in the risk set with weight
//   G(t-) / G(T_i-), G the Kaplan-Meier of censoring over all rows (or per cengroup level, 0 after the
//   level's last time, as crr); Newton-Raphson from zero with step halving (counted: `halvings`);
//   variance is Fine and Gray's sandwich with the term for estimating G.
// Reasons: 'no-events' (no event of the cause), 'one-group' (Gray), 'rank-lost' (crr information not
// positive definite: collinear columns, or a column that separates the events), 'not-converged',
// 'variance-singular' (Gray's K - 1 block singular, where cmprsk prints -1; crr weight with G = 0).

const bad = (m) => { throw new TypeError('competing risks: ' + m); };
// Gray's weight power: a finite number (cmprsk accepts any; negative powers up-weight late times).
const checkRho = (rho, what) => { if (typeof rho !== 'number' || !Number.isFinite(rho)) bad(what + ': rho must be a finite number'); };
const MAXIT = 50, STEP_TOL = 1e-9;
const zeros = (p) => new Array(p).fill(0);
const zeros2 = (p) => Array.from({ length: p }, () => new Array(p).fill(0));

function readRows(data, censored, what) {
  if (!data || typeof data !== 'object') bad(what + ': data must be an object of columns');
  const time = data.time, status = data.status;
  if (!Array.isArray(time) || time.length === 0) bad(what + ': time is missing or empty');
  const n = time.length;
  if (!Array.isArray(status) || status.length !== n) bad(what + ': status must have one value per row');
  const keyed = (c, name) => {
    if (c == null) return null;
    if (!Array.isArray(c) || c.length !== n) bad(what + ': ' + name + ' must have one value per row');
    for (const v of c) if (v == null || (typeof v === 'number' && Number.isNaN(v))) bad(what + ': ' + name + ' has a missing value');
    return c;
  };
  for (let i = 0; i < n; i++) {
    if (!(Number.isFinite(time[i]) && time[i] >= 0)) bad(what + ': time must be a finite number >= 0 in every row');
    const s = status[i];
    if (s == null || (typeof s === 'number' && !Number.isFinite(s)) || (typeof s !== 'number' && typeof s !== 'string')) bad(what + ': status has a missing value');
  }
  const codes = [...new Set(status.filter((s) => s !== censored))];
  const causes = codes.every((c) => typeof c === 'number') ? codes.sort((a, b) => a - b) : codes.map(String).sort();
  const st = status.map((s) => (s === censored ? null : (typeof causes[0] === 'number' ? s : String(s))));
  return { n, time, status: st, causes, group: keyed(data.group, 'group'), strata: keyed(data.strata, 'strata') };
}
// Row indices by level, levels in order of first appearance.
function split(col, n, rows = null) {
  const map = new Map();
  for (const i of rows ?? Array.from({ length: n }, (_, k) => k)) { const k = col ? col[i] : 'all'; if (!map.has(k)) map.set(k, []); map.get(k).push(i); }
  return map;
}
// Distinct times of a set of rows, ascending, with the number at risk and the counts per status.
function table(rows, R, cause) {
  const sorted = rows.slice().sort((a, b) => R.time[a] - R.time[b]);
  const out = [];
  let k = 0, left = sorted.length;
  while (k < sorted.length) {
    const t = R.time[sorted[k]];
    let d1 = 0, d2 = 0, c = 0;
    const atRisk = left;
    while (k < sorted.length && R.time[sorted[k]] === t) {
      const s = R.status[sorted[k]];
      if (s === null) c++; else if (s === cause) d1++; else d2++;
      k++; left--;
    }
    out.push({ t, n: atRisk, d1, d2, c });
  }
  return out;
}
// Variance of a counting-process increment of d events among n at risk (cuminc's tie rule).
const incVar = (d, n) => (d > 1 ? (d / (n * n)) * (1 - (d - 1) / (n - 1)) : d / (n * n));

// ---- Gray's test (Gray 1988), weight power rho. Within each stratum, at each distinct time t (t- just before):
// per group r: Y_r at risk, d1_r (this cause), d2_r (other causes), S_r all-cause Kaplan-Meier, F_r
// Aalen-Johansen; R_r = Y_r (1 - F_r(t-)) / S_r(t-), h_r = Y_r / S_r(t-). Score z_k = sum [d1_k - R_k N1 / R.].
// Pooled: dF0 = N1 / h., G = G(t-) - dF0 (from 1), dLambda = dF0 / G(t-). d_kr = h_k [I(k=r) - h_r / h.],
// D_kr(t) = sum over u > t of d_kr dLambda; a_kr = d_kr + (1 - G(t)/S_r(t)) D_kr, b_kr = -(G(t)/S_r(t)) D_kr.
// V_kk' = sum_t sum_r a_kr a_k'r (dF0 / h_r) f_r + b_kr b_k'r S_r(t-)^2 v(d2_r, Y_r), with the tie factor
// f_r = 1 - (N1 - 1)/(h. S_r(t-) - 1) when N1 > 1 and v as for cuminc's variance. Strata add z and V.
// Weight W = G(t-)^rho (1 at rho = 0) multiplies each score increment and d_kr (so also D_kr): checked
// against cuminc(rho) for rho -1 to 3 (test/gray2-r.test.mjs).
// Statistic: the first K - 1 scores (groups in sorted order) with the inverse of their block, K - 1 df.
// The discretisation (pooled dF0 in the cause term, the group's own d2 in the other, the tie factor)
// was pinned by comparing with cmprsk's output on designed cases; its source was not read.
function grayCore({ time, status, group, strata }, cause, rho = 0) {
  const n = time.length;
  const groups = [...new Set(group)].sort((a, b) => (typeof a === 'number' && typeof b === 'number' ? a - b : String(a) < String(b) ? -1 : String(a) > String(b) ? 1 : 0));
  const K = groups.length;
  const gi = new Map(groups.map((g, i) => [g, i]));
  const st = strata || null;
  const z = new Array(K).fill(0);
  const V = Array.from({ length: K }, () => new Array(K).fill(0));
  const tieV = (k, Y) => (k > 1 ? (k / (Y * Y)) * (1 - (k - 1) / (Y - 1)) : k / (Y * Y));

  const strataKeys = st ? [...new Set(st)] : [null];
  for (const sk of strataKeys) {
    const idx = [];
    for (let i = 0; i < n; i++) if (!st || st[i] === sk) idx.push(i);
    idx.sort((a, b) => time[a] - time[b]);
    // distinct times and per-group counts at each time
    const times = [];
    const cnt = []; // cnt[l][r] = [removed (all), d1, d2]
    for (const i of idx) {
      if (!times.length || time[i] !== times[times.length - 1]) {
        times.push(time[i]);
        cnt.push(Array.from({ length: K }, () => [0, 0, 0]));
      }
      const c = cnt[cnt.length - 1][gi.get(group[i])];
      c[0]++;
      if (status[i] !== null) { if (status[i] === cause) c[1]++; else c[2]++; }
    }
    const L = times.length;
    // per-group at-risk, KM (all causes) and Aalen-Johansen CIF for the cause
    const Y = [], d1 = [], d2 = [], Sm = [], S = [], h = [], Rk = [];
    const left = new Array(K).fill(0);
    for (const i of idx) left[gi.get(group[i])]++;
    const Scur = new Array(K).fill(1), Fcur = new Array(K).fill(0);
    for (let l = 0; l < L; l++) {
      Y.push([]); d1.push([]); d2.push([]); Sm.push([]); S.push([]); h.push([]); Rk.push([]);
      for (let r = 0; r < K; r++) {
        const y = left[r], e1 = cnt[l][r][1], e2 = cnt[l][r][2];
        Y[l][r] = y; d1[l][r] = e1; d2[l][r] = e2; Sm[l][r] = Scur[r];
        h[l][r] = y > 0 ? y / Scur[r] : 0;
        Rk[l][r] = y > 0 ? (y * (1 - Fcur[r])) / Scur[r] : 0;
        if (y > 0) { Fcur[r] += (Scur[r] * e1) / y; Scur[r] *= 1 - (e1 + e2) / y; }
        S[l][r] = Scur[r];
        left[r] -= cnt[l][r][0];
      }
    }
    // pooled quantities
    const W = new Array(L), N1 = new Array(L), hd = new Array(L), dF0 = new Array(L), Gm = new Array(L), Gp = new Array(L), dLam = new Array(L);
    let G = 1;
    for (let l = 0; l < L; l++) {
      let s1 = 0, sh = 0, sR = 0;
      for (let r = 0; r < K; r++) { s1 += d1[l][r]; sh += h[l][r]; sR += Rk[l][r]; }
      N1[l] = s1; hd[l] = sh;
      Gm[l] = G; W[l] = rho === 0 ? 1 : G > 0 ? G ** rho : 0;
      if (s1 > 0) for (let k = 0; k < K; k++) z[k] += W[l] * (d1[l][k] - (Rk[l][k] * s1) / sR);
      dF0[l] = sh > 0 ? s1 / sh : 0;
      G -= dF0[l]; Gp[l] = G;
      dLam[l] = Gm[l] !== 0 ? dF0[l] / Gm[l] : 0;
    }
    // variance: contributions of each group's cause-1 and other-cause increments
    for (let r = 0; r < K; r++) {
      const D = new Array(K).fill(0);
      const dk = new Array(K);
      for (let l = L - 1; l >= 0; l--) {
        const y = Y[l][r];
        for (let k = 0; k < K; k++) dk[k] = hd[l] > 0 ? W[l] * h[l][k] * ((k === r ? 1 : 0) - h[l][r] / hd[l]) : 0;
        if (y > 0 && (N1[l] > 0 || d2[l][r] > 0)) {
          const ratio = S[l][r] > 0 ? Gp[l] / S[l][r] : 0;
          let w1 = 0;
          if (N1[l] > 0) {
            const f = N1[l] > 1 ? 1 - (N1[l] - 1) / (hd[l] * Sm[l][r] - 1) : 1;
            w1 = (dF0[l] / h[l][r]) * f;
          }
          const w2 = d2[l][r] > 0 ? Sm[l][r] * Sm[l][r] * tieV(d2[l][r], y) : 0;
          const a = new Array(K), b = new Array(K);
          for (let k = 0; k < K; k++) {
            const tail = D[k];
            a[k] = dk[k] + (tail === 0 ? 0 : (1 - ratio) * tail);
            b[k] = tail === 0 ? 0 : -ratio * tail;
          }
          for (let k = 0; k < K; k++) for (let j = 0; j < K; j++) V[k][j] += a[k] * a[j] * w1 + b[k] * b[j] * w2;
        }
        for (let k = 0; k < K; k++) D[k] += dk[k] * dLam[l];
      }
    }
  }
  // chi-square statistic from the first K-1 components
  const m = K - 1;
  const M = V.slice(0, m).map((row, i) => [...row.slice(0, m), z[i]]);
  let scale = 0;
  for (let i = 0; i < m; i++) scale = Math.max(scale, Math.abs(V[i][i]));
  let singular = !(scale > 0);
  for (let i = 0; i < m && !singular; i++) {
    let p = i;
    for (let j = i + 1; j < m; j++) if (Math.abs(M[j][i]) > Math.abs(M[p][i])) p = j;
    [M[i], M[p]] = [M[p], M[i]];
    if (Math.abs(M[i][i]) <= 1e-10 * scale) { singular = true; break; }
    for (let j = i + 1; j < m; j++) { const f = M[j][i] / M[i][i]; for (let c = i; c <= m; c++) M[j][c] -= f * M[i][c]; }
  }
  // R's cuminc reports stat = -1 (pv = 1) when this block is singular, e.g. when a
  // group has no information for the cause; mirror that and flag it.
  if (singular) return { z, V, stat: -1, df: m, groups, singular: true };
  const x = new Array(m);
  for (let i = m - 1; i >= 0; i--) { let t = M[i][m]; for (let c = i + 1; c < m; c++) t -= M[i][c] * x[c]; x[i] = t / M[i][i]; }
  let stat = 0;
  for (let i = 0; i < m; i++) stat += z[i] * x[i];
  return { z, V, stat, df: m, groups };
}

export function createCompetingRisks({ la, dist } = {}) {
  if (!la || typeof la.cholesky !== 'function') bad('createCompetingRisks needs the linear algebra module (loadLinalg)');
  if (!dist || typeof dist.chi2Sf !== 'function') bad('createCompetingRisks needs the distributions adapter (loadDist)');
  const zOf = (level) => { if (!(level > 0 && level < 1)) bad('level must be between 0 and 1'); return dist.normInv(1 - (1 - level) / 2); };

  function spdInverse(A) {
    const p = A.length;
    for (const row of A) for (const v of row) if (!Number.isFinite(v)) return null;
    const sym = A.map((row, i) => row.map((v, j) => (v + A[j][i]) / 2));
    let c; try { c = la.cholesky(sym); } catch { return null; }
    if (!c.ok) return null;
    const L = c.L, inv = zeros2(p);
    for (let col = 0; col < p; col++) {
      const y = zeros(p);
      for (let i = 0; i < p; i++) { let s = i === col ? 1 : 0; for (let k = 0; k < i; k++) s -= L[i][k] * y[k]; y[i] = s / L[i][i]; }
      for (let i = p - 1; i >= 0; i--) { let s = y[i]; for (let k = i + 1; k < p; k++) s -= L[k][i] * inv[k][col]; inv[i][col] = s / L[i][i]; }
    }
    return inv.map((row, i) => row.map((v, j) => (v + inv[j][i]) / 2));
  }
  const mulVec = (M, u) => M.map((row) => row.reduce((s, v, b) => s + v * u[b], 0));
  const dot = (a, b) => a.reduce((s, v, k) => s + v * b[k], 0);

  // ------------------------------------------------------------------ cumulative incidence
  // One group, one cause: estimate and variance at every distinct event time (any cause).
  function curve(rows, R, cause, z) {
    const tab = table(rows, R, cause).filter((s) => s.d1 + s.d2 > 0);
    let S = 1, F = 0;
    const steps = tab.map((s) => { const Sm = S; F += (S * s.d1) / s.n; S *= 1 - (s.d1 + s.d2) / s.n; return { ...s, Sm, F, q: 1 - (s.d1 + s.d2) / s.n }; });
    // var F(t_m) = sum_{j<=m} (S_{j-1} - D_j/q_j)^2 v1_j + (D_j/q_j)^2 v2_j, D_j = F(t_m) - F(t_j).
    // Expanded in powers of F(t_m) so that the whole curve takes one pass.
    const time = [], estimate = [], variance = [], se = [], lower = [], upper = [];
    let a0 = 0, a1 = 0, a2 = 0; // sum of coefficients of 1, F(t_m), F(t_m)^2
    for (const s of steps) {
      const v1 = incVar(s.d1, s.n), v2 = incVar(s.d2, s.n);
      if (s.q > 0) {
        const r = 1 / s.q; // (S - (Fm - Fj) r)^2 v1 + ((Fm - Fj) r)^2 v2 with u = Fj r - ... expanded
        const c0 = s.Sm + s.F * r; // S_{j-1} - D r = c0 - Fm r
        a0 += c0 * c0 * v1 + (s.F * r) ** 2 * v2;
        a1 += -2 * c0 * r * v1 - 2 * s.F * r * r * v2;
        a2 += r * r * (v1 + v2);
      } else {
        a0 += s.Sm * s.Sm * v1; // nobody left: D_j is 0 for this last step
      }
      const v = Math.max(0, a0 + a1 * s.F + a2 * s.F * s.F);
      const e = Math.sqrt(v);
      let lo = NaN, hi = NaN;
      if (s.F > 0 && s.F < 1) { const m = (z * e) / (s.F * Math.log(s.F)); lo = s.F ** Math.exp(-m); hi = s.F ** Math.exp(m); }
      time.push(s.t); estimate.push(s.F); variance.push(v); se.push(e); lower.push(lo); upper.push(hi);
    }
    return { time, estimate, variance, se, lower, upper };
  }
  // Past the last follow-up time of the group nothing is known: NaN with beyondFollowUp (cmprsk timepoints gives NA).
  function readCurve(c, t, lastTime = Infinity) {
    if (t > lastTime) return { time: t, estimate: NaN, se: NaN, lower: NaN, upper: NaN, beyondFollowUp: true };
    let k = -1;
    for (let j = 0; j < c.time.length && c.time[j] <= t; j++) k = j;
    if (k < 0) return { time: t, estimate: 0, se: 0, lower: NaN, upper: NaN };
    return { time: t, estimate: c.estimate[k], se: c.se[k], lower: c.lower[k], upper: c.upper[k] };
  }

  function cuminc(data, { level = 0.95, at = null, censored = 0, rho = 0 } = {}) {
    checkRho(rho, 'cuminc');
    const R = readRows(data, censored, 'cuminc'), z = zOf(level);
    if (at != null && !(Array.isArray(at) && at.every(Number.isFinite))) bad('cuminc: at must be an array of numbers');
    if (R.causes.length === 0) return { ok: false, reason: 'no-events' };
    const groups = split(R.group, R.n), curves = [];
    for (const [g, rows] of groups) for (const cause of R.causes) {
      const c = curve(rows, R, cause, z);
      let lastTime = -Infinity; for (const i of rows) if (R.time[i] > lastTime) lastTime = R.time[i];
      curves.push({ group: R.group ? g : null, cause, n: rows.length, events: rows.filter((i) => R.status[i] === cause).length, ...c, at: at ? at.map((t) => readCurve(c, t, lastTime)) : null });
    }
    const tests = R.group && groups.size > 1 ? R.causes.map((cause) => ({ cause, ...grayTest(R, cause, rho) })) : null;
    return { ok: true, level, censored, rho, causes: R.causes, groups: R.group ? [...groups.keys()] : null, curves, tests };
  }

  // ------------------------------------------------------------------ Gray's test
  // cmprsk reports -1 when the K - 1 block is singular (a group without information for the cause);
  // here that is the refusal 'variance-singular', with the scores and variance still returned.
  function grayTest(R, cause, rho) {
    const g = grayCore({ time: R.time, status: R.status, group: R.group, strata: R.strata }, cause, rho);
    if (g.groups.length < 2) return { reason: 'one-group' };
    if (g.singular) return { reason: 'variance-singular', z: g.z, V: g.V, groups: g.groups, df: g.df };
    return { statistic: g.stat, df: g.df, p: dist.chi2Sf(g.stat, g.df), z: g.z, V: g.V, groups: g.groups, stratified: !!R.strata };
  }
  function gray(data, { cause, censored = 0, rho = 0 } = {}) {
    checkRho(rho, 'gray');
    const R = readRows(data, censored, 'gray');
    if (!R.group) bad('gray: group is missing');
    if (cause == null) cause = R.causes[0];
    if (!R.causes.includes(typeof R.causes[0] === 'number' ? cause : String(cause))) return { ok: false, reason: 'no-events' };
    const t = grayTest(R, typeof R.causes[0] === 'number' ? cause : String(cause), rho);
    return t.reason ? { ok: false, reason: t.reason } : { ok: true, cause, rho, ...t };
  }

  // ------------------------------------------------------------------ Fine-Gray regression
  // Options beyond the plain fit (each checked against cmprsk crr / predict.crr, see NOTES-GRAY.md):
  // - data.cengroup: censoring Kaplan-Meier estimated per level (crr `cengroup`); a competing row's
  //   weight uses its own level's G, and the term for estimating G is summed within each level.
  // - data.x2 with tf(t) -> numbers (one per x2 column): time-varying covariates x2_j * tf_j(t), as
  //   crr's cov2 and tf; tf is called once at each distinct event time of the cause.
  // - newdata: [{ name: value }] -> predicted cumulative incidence 1 - exp(-sum exp(z'b) dL0) at each
  //   event time of the cause (predict.crr), with se from the influence of each row (counting process,
  //   coefficient and G terms) and limits on the log cumulative subdistribution hazard scale.
  function crr(data, { cause, censored = 0, level = 0.95, tf = null, newdata = null } = {}) {
    const R = readRows(data, censored, 'crr'), zq = zOf(level), n = R.n;
    const x = data.x ?? {}, x2 = data.x2 ?? null;
    if (typeof x !== 'object' || (x2 != null && typeof x2 !== 'object')) bad('crr: x and x2 must be objects of numeric columns');
    const names1 = Object.keys(x), names2 = x2 ? Object.keys(x2) : [];
    if (names1.length + names2.length === 0) bad('crr: x must be an object of numeric columns');
    for (const nm of [...names1, ...names2]) { const c = (names1.includes(nm) ? x : x2)[nm]; if (!Array.isArray(c) || c.length !== n || !c.every(Number.isFinite)) bad('crr: column ' + nm + ' must have a finite number in every row'); }
    if (names1.some((nm) => names2.includes(nm))) bad('crr: a name is in both x and x2');
    if (names2.length && typeof tf !== 'function') bad('crr: x2 needs tf, a function of time giving one number per x2 column');
    if (!names2.length && tf != null) bad('crr: tf given without x2');
    const cg = data.cengroup ?? null;
    if (cg != null) { if (!Array.isArray(cg) || cg.length !== n) bad('crr: cengroup must have one value per row'); for (const v of cg) if (v == null || (typeof v === 'number' && Number.isNaN(v))) bad('crr: cengroup has a missing value'); }
    if (newdata != null && !(Array.isArray(newdata) && newdata.every((r) => r && typeof r === 'object' && [...names1, ...names2].every((nm) => Number.isFinite(r[nm]))))) bad('crr: newdata must be an array of objects with a number for every covariate');
    if (cause == null) cause = R.causes[0];
    cause = typeof R.causes[0] === 'number' ? cause : String(cause);
    if (!R.causes.includes(cause)) return { ok: false, reason: 'no-events' };
    const p1 = names1.length, p2 = names2.length, p = p1 + p2;
    const names = [...names1, ...names2.map((nm, j) => nm + '*tf' + (j + 1))];
    // Centre the columns (the fit is unchanged; the arithmetic is steadier). Centring an x2 column
    // shifts every row's linear predictor at t by the same amount, which cancels.
    const means1 = names1.map((nm) => x[nm].reduce((s, v) => s + v, 0) / n), means2 = names2.map((nm) => x2[nm].reduce((s, v) => s + v, 0) / n);
    const X = Array.from({ length: n }, (_, i) => names1.map((nm, a) => x[nm][i] - means1[a]));
    const X2 = Array.from({ length: n }, (_, i) => names2.map((nm, a) => x2[nm][i] - means2[a]));
    // Distinct times ascending; for each row the index of its time.
    const times = [...new Set(R.time)].sort((a, b) => a - b), m = times.length;
    const at = new Map(times.map((t, k) => [t, k])), idx = R.time.map((t) => at.get(t));
    const nRisk = zeros(m), nCens = zeros(m), nEv = zeros(m);
    for (let i = 0; i < n; i++) { nRisk[idx[i]]++; if (R.status[i] === null) nCens[idx[i]]++; else if (R.status[i] === cause) nEv[idx[i]]++; }
    for (let k = m - 2; k >= 0; k--) nRisk[k] += nRisk[k + 1];
    const comp = (i) => R.status[i] !== null && R.status[i] !== cause;
    const isEv = (i) => R.status[i] === cause, isCens = (i) => R.status[i] === null;
    // Censoring groups: per level, the number at risk, censored and the censoring Kaplan-Meier just before
    // each time; gr[i] the row's level, Gw[i] its G just before its own time.
    const levels = cg ? [...new Set(cg)] : [null], gr = cg ? cg.map((v) => levels.indexOf(v)) : new Array(n).fill(0);
    const nRg = levels.map(() => zeros(m)), nCg = levels.map(() => zeros(m)), Gmg = levels.map(() => zeros(m));
    for (let i = 0; i < n; i++) { nRg[gr[i]][idx[i]]++; if (isCens(i)) nCg[gr[i]][idx[i]]++; }
    levels.forEach((_, g) => { for (let k = m - 2; k >= 0; k--) nRg[g][k] += nRg[g][k + 1]; let G = 1; for (let k = 0; k < m; k++) { Gmg[g][k] = nRg[g][k] > 0 ? G : 0; if (nRg[g][k] > 0) G *= 1 - nCg[g][k] / nRg[g][k]; } });
    const Gw = idx.map((k, i) => Gmg[gr[i]][k]);
    for (let i = 0; i < n; i++) if (comp(i) && !(Gw[i] > 0)) return { ok: false, reason: 'variance-singular' }; // guard: a competing row is at risk, so G > 0
    // Event times of the cause; tf at each.
    const ev = []; for (let k = 0; k < m; k++) if (nEv[k]) ev.push(k);
    const E = ev.length;
    const tfv = ev.map((k) => {
      if (!p2) return [];
      const v = tf(times[k]), a = Array.isArray(v) ? v : [v];
      if (a.length !== p2 || !a.every(Number.isFinite)) bad('crr: tf must give ' + p2 + ' finite number(s) at time ' + times[k]);
      return a;
    });
    const zRow = (i, e, out) => { for (let a = 0; a < p1; a++) out[a] = X[i][a]; for (let j = 0; j < p2; j++) out[p1 + j] = X2[i][j] * tfv[e][j]; return out; };
    const wt = (i, k) => (idx[i] >= k ? 1 : comp(i) ? Gmg[gr[i]][k] / Gw[i] : 0);
    const sd = names.map((_, a) => { let s = 0; const z = zeros(p); for (let e = 0; e < (a < p1 ? 1 : E); e++) for (let i = 0; i < n; i++) { zRow(i, e, z); s += z[a] * z[a]; } return Math.sqrt(s / (n * (a < p1 ? 1 : E))) || 1; }); // scale for the stopping rule (x2 columns over all event times)

    const fit = (p2 || cg) ? fitGeneral() : fitFast();
    if (fit.reason) return { ok: false, reason: fit.reason };
    const { beta, cur, it, halvings, ll0, res, S0e, xbe } = fit;
    const Ii = spdInverse(cur.I);
    if (!Ii) return { ok: false, reason: 'variance-singular' };
    const B = zeros2(p);
    for (const r of res) for (let a = 0; a < p; a++) for (let b = 0; b < p; b++) B[a][b] += r[a] * r[b];
    const V = Ii.map((_, a) => Ii.map((__, b) => { let s = 0; for (let u = 0; u < p; u++) for (let w = 0; w < p; w++) s += Ii[a][u] * B[u][w] * Ii[w][b]; return s; }));
    const se = V.map((r, a) => Math.sqrt(r[a]));
    const zs = beta.map((b, a) => b / se[a]);
    const out = {
      ok: true, cause, censored, names, level, n, events: nEv.reduce((s, v) => s + v, 0), iterations: it, halvings, ties: 'breslow',
      coef: beta, se, z: zs, p: zs.map((v) => 2 * dist.normSf(Math.abs(v))),
      shr: beta.map(Math.exp), lower: beta.map((b, a) => Math.exp(b - zq * se[a])), upper: beta.map((b, a) => Math.exp(b + zq * se[a])),
      vcov: V, vcovModel: Ii, logPseudoLik: cur.ll, logPseudoLikNull: ll0,
      cengroups: cg ? levels : null,
    };
    if (newdata) out.predicted = newdata.map((row) => predict(row, Ii, res, beta, S0e, xbe));
    return out;

    // Newton-Raphson from zero; a step that lowers the log pseudo-likelihood is halved (counted in halvings).
    function newton(evaluate) {
      let beta = zeros(p), cur = evaluate(beta), halvings = 0;
      const ll0 = cur.ll;
      for (let it = 0; it < MAXIT; it++) {
        const Ii = spdInverse(cur.I);
        if (!Ii) return { reason: 'rank-lost' };
        const step = mulVec(Ii, cur.U);
        let h = 1, next, trial, accepted = false;
        for (let half = 0; half < 30; half++) {
          trial = beta.map((b, a) => b + h * step[a]);
          next = evaluate(trial);
          if (Number.isFinite(next.ll) && next.ll >= cur.ll - 1e-12 * Math.abs(cur.ll)) { accepted = true; break; }
          h /= 2; halvings++;
        }
        if (!accepted) return { reason: 'not-converged' }; // no step along Newton's direction holds the likelihood
        const moved = Math.max(...step.map((v, a) => Math.abs(h * v) * sd[a]));
        beta = trial; cur = next;
        if (moved < STEP_TOL) return { beta, cur, it: it + 1, halvings, ll0 };
      }
      return { reason: 'not-converged' };
    }

    // Fixed covariates, one censoring group: risk-set sums by prefix sums, O(n p^2) per iteration.
    function fitFast() {
      const Gm = Gmg[0];
      // Risk-set sums at every time: rows with time >= t (weight 1) plus competing rows before t
      // (weight Gm[t] / Gm[T_i]).
      function sums(beta) {
        const e = X.map((xi) => Math.exp(dot(xi, beta)));
        const A0 = zeros(m), A1 = Array.from({ length: m }, () => zeros(p)), A2 = Array.from({ length: m }, () => zeros2(p));
        const C0 = zeros(m), C1 = Array.from({ length: m }, () => zeros(p)), C2 = Array.from({ length: m }, () => zeros2(p));
        for (let i = 0; i < n; i++) {
          const k = idx[i], xi = X[i];
          A0[k] += e[i]; for (let a = 0; a < p; a++) { A1[k][a] += e[i] * xi[a]; for (let b = 0; b <= a; b++) A2[k][a][b] += e[i] * xi[a] * xi[b]; }
          if (comp(i) && k + 1 < m) { const w = e[i] / Gm[k]; C0[k + 1] += w; for (let a = 0; a < p; a++) { C1[k + 1][a] += w * xi[a]; for (let b = 0; b <= a; b++) C2[k + 1][a][b] += w * xi[a] * xi[b]; } }
        }
        for (let k = m - 2; k >= 0; k--) { A0[k] += A0[k + 1]; for (let a = 0; a < p; a++) { A1[k][a] += A1[k + 1][a]; for (let b = 0; b <= a; b++) A2[k][a][b] += A2[k + 1][a][b]; } }
        for (let k = 1; k < m; k++) { C0[k] += C0[k - 1]; for (let a = 0; a < p; a++) { C1[k][a] += C1[k - 1][a]; for (let b = 0; b <= a; b++) C2[k][a][b] += C2[k - 1][a][b]; } }
        const S0 = zeros(m), S1 = [], S2 = [];
        for (let k = 0; k < m; k++) {
          S0[k] = A0[k] + Gm[k] * C0[k];
          S1.push(A1[k].map((v, a) => v + Gm[k] * C1[k][a]));
          const M = zeros2(p); for (let a = 0; a < p; a++) for (let b = 0; b <= a; b++) M[a][b] = M[b][a] = A2[k][a][b] + Gm[k] * C2[k][a][b];
          S2.push(M);
        }
        return { e, S0, S1, S2 };
      }
      function evaluate(beta) {
        const s = sums(beta);
        let ll = 0; const U = zeros(p), I = zeros2(p);
        const sumX = Array.from({ length: m }, () => zeros(p));
        for (let i = 0; i < n; i++) if (isEv(i)) { const k = idx[i]; for (let a = 0; a < p; a++) sumX[k][a] += X[i][a]; ll += dot(X[i], beta); }
        for (let k = 0; k < m; k++) {
          if (!nEv[k]) continue;
          const d = nEv[k], s0 = s.S0[k], xb = s.S1[k].map((v) => v / s0);
          ll -= d * Math.log(s0);
          for (let a = 0; a < p; a++) { U[a] += sumX[k][a] - d * xb[a]; for (let b = 0; b < p; b++) I[a][b] += d * (s.S2[k][a][b] / s0 - xb[a] * xb[b]); }
        }
        return { ll, U, I, s };
      }
      const f = newton(evaluate);
      if (f.reason) return f;
      // Influence of each row: eta_i + psi_i (Fine and Gray's sandwich with the term for estimating G).
      const { e, S0, S1 } = f.cur.s;
      const dL = zeros(m), xb = Array.from({ length: m }, () => zeros(p));
      for (let k = 0; k < m; k++) if (nEv[k]) { dL[k] = nEv[k] / S0[k]; xb[k] = S1[k].map((v) => v / S0[k]); }
      // Prefix sums of dL and xb dL (rows still at risk) and suffix sums of Gm dL, Gm xb dL (rows
      // kept after a competing event).
      const Lam = zeros(m), Xi = Array.from({ length: m }, () => zeros(p));
      for (let k = 0; k < m; k++) { Lam[k] = (k ? Lam[k - 1] : 0) + dL[k]; for (let a = 0; a < p; a++) Xi[k][a] = (k ? Xi[k - 1][a] : 0) + xb[k][a] * dL[k]; }
      const LG = zeros(m + 1), XG = Array.from({ length: m + 1 }, () => zeros(p)); // sums over times >= k
      for (let k = m - 1; k >= 0; k--) { LG[k] = LG[k + 1] + Gm[k] * dL[k]; for (let a = 0; a < p; a++) XG[k][a] = XG[k + 1][a] + Gm[k] * xb[k][a] * dL[k]; }
      const res = Array.from({ length: n }, () => zeros(p));
      for (let i = 0; i < n; i++) {
        const k = idx[i];
        for (let a = 0; a < p; a++) {
          let v = (isEv(i) ? X[i][a] - xb[k][a] : 0) - e[i] * (X[i][a] * Lam[k] - Xi[k][a]);
          if (comp(i)) v -= (e[i] / Gm[k]) * (X[i][a] * LG[k + 1] - XG[k + 1][a]);
          res[i][a] = v;
        }
      }
      // psi_i = Q(T_i)/pi(T_i) [censored] - sum_{u <= T_i} Q(u) c(u) / pi(u)^2, with
      // Q(u) = sum over competing rows before u of e_j / Gm(T_j) (X_j LG(u) - XG(u)).
      const P0 = zeros(m), P1 = Array.from({ length: m }, () => zeros(p));
      for (let i = 0; i < n; i++) if (comp(i) && idx[i] + 1 < m) { const k = idx[i] + 1, w = e[i] / Gm[idx[i]]; P0[k] += w; for (let a = 0; a < p; a++) P1[k][a] += w * X[i][a]; }
      for (let k = 1; k < m; k++) { P0[k] += P0[k - 1]; for (let a = 0; a < p; a++) P1[k][a] += P1[k - 1][a]; }
      const Q = Array.from({ length: m }, (_, k) => P1[k].map((v, a) => v * LG[k] - P0[k] * XG[k][a]));
      const cum = Array.from({ length: m }, () => zeros(p));
      for (let k = 0; k < m; k++) for (let a = 0; a < p; a++) cum[k][a] = (k ? cum[k - 1][a] : 0) + (Q[k][a] * nCens[k]) / (nRisk[k] * nRisk[k]);
      for (let i = 0; i < n; i++) {
        const k = idx[i];
        for (let a = 0; a < p; a++) res[i][a] += (isCens(i) ? Q[k][a] / nRisk[k] : 0) - cum[k][a];
      }
      return { ...f, res, S0e: ev.map((k) => S0[k]), xbe: ev.map((k) => xb[k]) };
    }

    // Time-varying covariates or censoring groups: risk sets summed directly at each event time,
    // O(n E p^2) per iteration (E event times). Same estimator; with fixed covariates and one group it
    // gives the fast path's numbers (tested).
    function fitGeneral() {
      const z = zeros(p);
      function evaluate(beta) {
        let ll = 0; const U = zeros(p), I = zeros2(p), S0e = zeros(E), xbe = [];
        for (let e = 0; e < E; e++) {
          const k = ev[e], s1 = zeros(p), s2 = zeros2(p), sz = zeros(p);
          let s0 = 0;
          for (let i = 0; i < n; i++) {
            const w = wt(i, k);
            if (!w) continue;
            zRow(i, e, z);
            const lp = dot(z, beta), r = w * Math.exp(lp);
            s0 += r;
            for (let a = 0; a < p; a++) { s1[a] += r * z[a]; for (let b = 0; b <= a; b++) s2[a][b] += r * z[a] * z[b]; }
            if (idx[i] === k && isEv(i)) { for (let a = 0; a < p; a++) sz[a] += z[a]; ll += lp; }
          }
          const d = nEv[k], xb = s1.map((v) => v / s0);
          ll -= d * Math.log(s0); S0e[e] = s0; xbe.push(xb);
          for (let a = 0; a < p; a++) { U[a] += sz[a] - d * xb[a]; for (let b = 0; b <= a; b++) I[a][b] = I[b][a] = I[a][b] + d * (s2[a][b] / s0 - xb[a] * xb[b]); }
        }
        return { ll, U, I, S0e, xbe };
      }
      const f = newton(evaluate);
      if (f.reason) return f;
      const { beta } = f, { S0e, xbe } = f.cur;
      const dl = ev.map((k, e) => nEv[k] / S0e[e]);
      // eta_i = [event] (Z_i(T_i) - xbar(T_i)) - sum over event times of w_i e_i (Z_i - xbar) dL.
      const res = Array.from({ length: n }, () => zeros(p));
      for (let e = 0; e < E; e++) {
        const k = ev[e], xb = xbe[e];
        for (let i = 0; i < n; i++) {
          const w = wt(i, k);
          if (!w) continue;
          zRow(i, e, z);
          const r = w * Math.exp(dot(z, beta)) * dl[e], ev1 = idx[i] === k && isEv(i);
          for (let a = 0; a < p; a++) res[i][a] += (ev1 ? z[a] - xb[a] : 0) - r * (z[a] - xb[a]);
        }
      }
      // psi_i within the row's censoring group g (dL from all events: with several groups cmprsk's variance
      // differs by about 0.1%; this one agrees with the numerical jackknife, NOTES-GRAY.md): Q_g(T_i)/pi_g(T_i) [censored] - sum_{u <= T_i} Q_g(u) c_g(u) / pi_g(u)^2,
      // Q_g(u) = sum over competing rows j of g before u of (1/G_g(T_j-)) sum over event times t >= u of
      // G_g(t-) e_j(t) (Z_j(t) - xbar(t)) dL(t). Needed only where group g has a censored row.
      levels.forEach((_, g) => {
        const cu = []; for (let k = 0; k < m; k++) if (nCg[g][k]) cu.push(k);
        if (!cu.length) return;
        const Q = cu.map(() => zeros(p)), suf = zeros(p);
        for (let j = 0; j < n; j++) {
          if (gr[j] !== g || !comp(j)) continue;
          // walk the event times downwards; before adding time e, every censoring time u above it (and above
          // T_j) takes the suffix sum over event times >= u
          suf.fill(0);
          let c = cu.length - 1;
          for (let e = E - 1; e >= -1; e--) {
            const tk = e >= 0 ? ev[e] : -1;
            while (c >= 0 && cu[c] > tk) { if (cu[c] > idx[j]) for (let a = 0; a < p; a++) Q[c][a] += suf[a] / Gw[j]; c--; }
            if (e < 0 || ev[e] <= idx[j]) break;
            zRow(j, e, z);
            const r = Gmg[g][tk] * Math.exp(dot(z, beta)) * dl[e];
            for (let a = 0; a < p; a++) suf[a] += r * (z[a] - xbe[e][a]);
          }
        }
        const cum = zeros(p); let c = 0;
        const order = []; for (let i = 0; i < n; i++) if (gr[i] === g) order.push(i);
        order.sort((a, b) => idx[a] - idx[b]);
        for (const i of order) {
          while (c < cu.length && cu[c] <= idx[i]) { const k = cu[c]; for (let a = 0; a < p; a++) cum[a] += (Q[c][a] * nCg[g][k]) / (nRg[g][k] * nRg[g][k]); c++; }
          const own = isCens(i) ? cu.indexOf(idx[i]) : -1;
          for (let a = 0; a < p; a++) res[i][a] += (own >= 0 ? Q[own][a] / nRg[g][idx[i]] : 0) - cum[a];
        }
      });
      return { ...f, res, S0e, xbe };
    }

    // Predicted cumulative incidence for one covariate row, with its influence-based se:
    // W_i(t) = sum_{u <= t} e0(u)/S0(u) [dN_i(u) - w_i(u) e_i(u) dL(u)]          (counting process)
    //        + h(t)' I^-1 (eta_i + psi_i), h(t) = sum_{u <= t} e0(u) (z0(u) - xbar(u)) dL(u)   (coefficients)
    //        + sum_{u <= t} e0(u) dL(u)/S0(u) G_g(u-) sum_{v <= u} r_g(v, u) dM^c_i(v)/pi_g(v)   (estimating G)
    // with e0 = exp(z0'b), r_g(v, u) = sum over competing rows j of group g before v of e_j(u)/G_g(T_j-).
    // var Lambda(t) = sum_i W_i(t)^2; F = 1 - exp(-Lambda), se(F) = exp(-Lambda) se(Lambda); limits
    // Lambda exp(+-z se/Lambda) mapped to F (log cumulative subdistribution hazard, the model's scale).
    function predict(row, Ii, res, beta, S0e, xbe) {
      const z = zeros(p), z0 = zeros(p);
      const gi = res.map((r) => mulVec(Ii, r));
      const W = zeros(n), h = zeros(p);
      let Lam = 0;
      const compOf = levels.map((_, g) => { const js = []; for (let j = 0; j < n; j++) if (gr[j] === g && comp(j)) js.push(j); return js.sort((a, b) => idx[a] - idx[b]); });
      const time = [], estimate = [], seF = [], lower = [], upper = [], cumhaz = [];
      for (let e = 0; e < E; e++) {
        const k = ev[e], dl = nEv[k] / S0e[e];
        for (let a = 0; a < p1; a++) z0[a] = row[names1[a]] - means1[a];
        for (let j = 0; j < p2; j++) z0[p1 + j] = (row[names2[j]] - means2[j]) * tfv[e][j];
        const e0 = Math.exp(dot(z0, beta));
        Lam += e0 * dl;
        for (let a = 0; a < p; a++) h[a] += e0 * (z0[a] - xbe[e][a]) * dl;
        // per group, over time indices v <= u: r_g(v, u) at its censoring times and the running sum of c r / pi^2
        const rAt = levels.map(() => zeros(m)), Pcum = levels.map(() => zeros(m));
        levels.forEach((_, g) => {
          const js = compOf[g];
          let q = 0, r = 0, P = 0;
          for (let v = 0; v <= k; v++) {
            if (nCg[g][v]) {
              while (q < js.length && idx[js[q]] < v) { zRow(js[q], e, z); r += Math.exp(dot(z, beta)) / Gw[js[q]]; q++; }
              rAt[g][v] = r; P += (r * nCg[g][v]) / (nRg[g][v] * nRg[g][v]);
            }
            Pcum[g][v] = P;
          }
        });
        const cA = e0 / S0e[e], cC = (e0 * dl) / S0e[e];
        for (let i = 0; i < n; i++) {
          const w = wt(i, k), g = gr[i];
          let inc = 0;
          if (idx[i] === k && isEv(i)) inc += cA;
          if (w) { zRow(i, e, z); inc -= cA * w * Math.exp(dot(z, beta)) * dl; }
          const C = (isCens(i) && idx[i] <= k ? rAt[g][idx[i]] / nRg[g][idx[i]] : 0) - Pcum[g][Math.min(k, idx[i])];
          W[i] += inc + cC * Gmg[g][k] * C;
        }
        let v = 0;
        for (let i = 0; i < n; i++) { const wi = W[i] + dot(h, gi[i]); v += wi * wi; }
        const sL = Math.sqrt(v), F = -Math.expm1(-Lam), mm = (zq * sL) / Lam;
        time.push(times[k]); cumhaz.push(Lam); estimate.push(F); seF.push(Math.exp(-Lam) * sL);
        lower.push(-Math.expm1(-Math.exp(Math.log(Lam) - mm))); upper.push(-Math.expm1(-Math.exp(Math.log(Lam) + mm))); // within [0, 1]
      }
      return { covariates: { ...row }, time, estimate, se: seF, lower, upper, cumhaz };
    }
  }

  return { cuminc, gray, crr };
}
