// Tally GEE (generalised estimating equations), clean-room from the papers:
//   Liang and Zeger 1986 (Biometrika 73:13-22): the estimating equation, the moment estimators,
//   the sandwich variance; Zeger and Liang 1986 (Biometrics 42:121-130);
//   Mancl and DeRouen 2001 (Biometrics 57:126-134): residuals times (I - H_ii)^-1;
//   Kauermann and Carroll 2001 (JASA 96:1387-1396): residuals times (I - H_ii)^-1/2.
// No code from R gee or geepack (GPL). Numbers are checked against statsmodels (BSD), see NOTES.md.
//
//   const gee = createGee({ la, dist });   // la: loadLinalg, dist: loadDist (../lm/boost-dist.mjs)
//   gee.fit(model, data) -> { ok: true, ... } or { ok: false, reason }   (reasons are codes, never words)
//   gee.wald(fit, rows, rhs) -> joint Wald test as F on (q, df)
//
// Method, in whitened form. For cluster i: mu = g^-1(X b + offset), A = diag(sqrt(v(mu))),
// D = diag(dmu/deta) X, working covariance V = phi A R A with R = L L'. Put Xw = L^-1 A^-1 D and
// rw = L^-1 A^-1 (y - mu). Then  H = sum Xw'Xw,  score = sum Xw'rw,  step = H^-1 score,
// model-based covariance = phi H^-1, and with S = Xw H^-1 Xw' (the symmetric form of H_ii):
//   LZ meat = sum Xw' rw rw' Xw;  MD: rw -> (I - S)^-1 rw;  KC: rw -> (I - S)^-1/2 rw;
//   robust covariance = H^-1 meat H^-1 (phi cancels).
//   KCMD (Ford and Westgate 2017): the average (KC + MD) / 2, elementwise.
//   FG (Fay and Graubard 2001, Biometrics 57:1198-1206): Omega_i = Xw_i' Xw_i, U_i = Xw_i' rw_i, V_m = H^-1 (phi cancels);
//     H_i = diag{(1 - min(b, [Omega_i V_m]_jj))^-1/2}, b = model.fgBound (default 0.75, below 1);
//     covariance = V_m (sum H_i U_i U_i' H_i) V_m, no extra factor. df for a contrast c, their d-tilde with the
//     corrected pieces (saws method d5): d = tr(Psi B)^2 / tr(Psi B Psi B), B = G' M G, G_ki = delta_ki I - Omega_k V_m,
//     M = blockdiag(m_k m_k'), m_k = H_k V_m c, Psi_i = w_i / (sum_l w_l) sum_j H_j U_j U_j' H_j,
//     w_i = c' ((sum_{j != i} Omega_j)^-1 - V_m) c. With a_ki = delta_ki m_k - V_m Omega_k m_k and
//     S_kl = sum_i a_ki' Psi_i a_li: tr(Psi B) = sum_k S_kk, tr(Psi B Psi B) = sum_kl S_kl S_lk.
// Moment estimators, with Pearson residuals e = (y - mu)/sqrt(v(mu)), N rows, p coefficients:
//   phi = sum e^2 / (N - p)   (or 1 when model.dispersion is 'fixed');
//   exchangeable: alpha = sum_i sum_{j<k} e_ij e_ik / ((pairs - p) phi);
//   ar1: alpha = sum over pairs one position apart of e_ij e_ik / ((such pairs - p) phi), R_jk = alpha^|t_j - t_k|;
//   unstructured: c_jk = sum_i e_ij e_ik / (G_jk - p) over clusters holding both positions (j = k included),
//                 R_jk = c_jk / sqrt(c_jj c_kk).
// Inference (two-agent choice, 19 November 2026, and the few-cluster rule of 18 November):
//   MD (default), KC and KCMD: t on G - p df, no extra factor; LZ: SE times sqrt(G/(G-1)), t on G - 1 df;
//   FG: t on each coefficient's own d (dfEach; df is NaN); no P or interval for a coefficient whose d is below 1 or
//   not defined (dropping one cluster loses rank), warning 'fg-df-undefined'; a joint test of more than one row is refused ('fg-joint-test').
//   Warning 'unequal-cluster-sizes' when the coefficient of variation of cluster sizes (sample SD over mean) is above
//   UNEQUAL_SIZES_CV and there are fewer than UNEQUAL_SIZES_MAX_G clusters; clusterSizeCV is returned on every fit.
//   fewer than 5 clusters or df < 1: no P value or interval; a joint test of more rows than df is refused.
import { designMatrix } from '../lm/lm.mjs';

export const CORRELATIONS = ['independence', 'exchangeable', 'ar1', 'unstructured'];
export const VARIANCES = ['MD', 'KC', 'LZ', 'FG', 'KCMD'];
export const FG_BOUND = 0.75;      // Fay and Graubard's default b
export const UNEQUAL_SIZES_CV = 0.23; // Eldridge, Ashby and Kerry 2006 (Int J Epidemiol 35:1292-1300): above this the variation in cluster size matters
export const UNEQUAL_SIZES_MAX_G = 50; // ... warned only below this many clusters, where the small-sample corrections matter and differ (adviser, round 4)
export const DEFAULT_VARIANCE = 'MD';
export const MIN_CLUSTERS_FOR_P = 5;
export const FEW_CLUSTERS_WARN = 10;
export const MAX_ITERATIONS = 200;
export const STEP_TOL = 1e-9;      // converged when no coefficient moves more than this share of its model-based SE (dispersion included)
export const ALPHA_TOL = 1e-10;     // ... and the working correlation has stopped moving by more than this
export const LEVERAGE_ONE_TOL = 1e-10;
export const MAX_HALVINGS = 30;     // step-halving: at most this many halvings of one step
export const RISE_TOL = 1e-10;      // under independence a step is halved when the quasi-deviance rises by more than this share of sum w |2q|

const expit = (e) => (e >= 0 ? 1 / (1 + Math.exp(-e)) : Math.exp(e) / (1 + Math.exp(e)));
// Links: mu(eta), dmu = d mu / d eta, link(mu). probit needs dist (normSf, normInv). The inverse link needs eta > 0
// (a fitted mean at or below 0 stops the fit as 'no-valid-step').
const makeLinks = (dist) => ({
  identity: { mu: (e) => e, dmu: () => 1, link: (m) => m },
  logit: { mu: expit, dmu: (e) => expit(e) * expit(-e), link: (m) => Math.log(m / (1 - m)) },
  probit: { mu: (e) => dist.normSf(-e), dmu: (e) => Math.exp(-0.5 * e * e) * 0.3989422804014327, link: (m) => dist.normInv(m) },
  cloglog: { mu: (e) => -Math.expm1(-Math.exp(e)), dmu: (e) => { const t = Math.exp(e); return t === Infinity ? 0 : t * Math.exp(-t); }, link: (m) => Math.log(-Math.log1p(-m)) },
  log: { mu: Math.exp, dmu: Math.exp, link: Math.log },
  inverse: { mu: (e) => (e > 0 ? 1 / e : NaN), dmu: (e) => -1 / (e * e), link: (m) => 1 / m },
});
// Families: allowed links (the first is the default), variance function, start mean (w: trials), valid response,
// quasi-likelihood q(y, mu) per unit of prior weight (Wedderburn 1974; the integral of (y - t)/v(t) from y to mu,
// up to a term in y alone), used by QIC and by the step-halving rule under independence.
const xlogy = (x, m) => (x === 0 ? 0 : x * Math.log(m));
// binomial: the response is 0/1, or successes out of model.trials (then the proportion is fitted with weight = trials).
const RANK_TOL = 1e-7;   // lm's rank rule (../linalg NOTES "Rank rule"): the design columns and the wald rows (scaled)
const FAMILIES = {
  gaussian: { links: ['identity'], variance: () => 1, start: (y) => y, valid: () => true, q: (y, m) => -0.5 * (y - m) * (y - m) },
  binomial: { links: ['logit', 'probit', 'cloglog'], variance: (m) => m * (1 - m), start: (y, w) => (w * y + 0.5) / (w + 1), valid: (y) => y >= 0 && y <= 1, q: (y, m) => xlogy(y, m) + xlogy(1 - y, 1 - m) },
  poisson: { links: ['log'], variance: (m) => m, start: (y) => y + 0.5, valid: (y) => y >= 0, q: (y, m) => xlogy(y, m) - m },
  negativeBinomial: { links: ['log'], variance: (m, th) => m + m * m / th, start: (y) => y + 0.5, valid: (y) => y >= 0, q: (y, m, th) => xlogy(y, m / (m + th)) + th * Math.log(th / (m + th)) },
  gamma: { links: ['log', 'inverse'], variance: (m) => m * m, start: (y) => y, valid: (y) => y > 0, q: (y, m) => -y / m - Math.log(m) },
};

function bad(msg) { throw new TypeError('gee: ' + msg); }
const no = (reason, extra) => ({ ok: false, reason, ...extra });
const minOf = (a) => a.reduce((m, v) => (v < m ? v : m), Infinity), maxOf = (a) => a.reduce((m, v) => (v > m ? v : m), -Infinity); // no spread: safe for long columns

export function createGee({ la, dist } = {}) {
  if (!la || !dist) bad('createGee needs { la, dist }');
  const LINKS = makeLinks(dist);

  // Forward substitution: solves L x = b for a lower-triangular L.
  function forward(L, b) {
    const n = b.length, x = new Array(n);
    for (let i = 0; i < n; i++) { let s = b[i]; for (let k = 0; k < i; k++) s -= L[i][k] * x[k]; x[i] = s / L[i][i]; }
    return x;
  }
  function inverseSpd(A) {
    const p = A.length, sym = A.map((r, i) => r.map((v, j) => 0.5 * (v + A[j][i])));
    const c = la.cholesky(sym);
    if (!c.ok) return null;
    // A^-1 = L^-T L^-1: column j of L^-1 by forward substitution.
    const Li = Array.from({ length: p }, (_, j) => forward(c.L, Array.from({ length: p }, (_, i) => (i === j ? 1 : 0))));
    return Array.from({ length: p }, (_, a) => Array.from({ length: p }, (_, b) => { let s = 0; for (let k = 0; k < p; k++) s += Li[a][k] * Li[b][k]; return s; }));
  }
  const matVec = (M, v) => M.map((r) => r.reduce((s, x, j) => s + x * v[j], 0));

  function corrMatrix(type, alpha, times) {
    const n = times.length;
    return Array.from({ length: n }, (_, j) => Array.from({ length: n }, (_, k) => {
      if (j === k) return 1;
      if (type === 'independence') return 0;
      if (type === 'exchangeable') return alpha;
      if (type === 'ar1') return Math.pow(alpha, Math.abs(times[j] - times[k]));
      return alpha[times[j]][times[k]];
    }));
  }

  function fit(model, data) {
    if (model == null || data == null) bad('a model and data are needed');
    const famDef = FAMILIES[model.family];
    if (!famDef) bad('unknown family "' + model.family + '"');
    const linkName = model.link ?? famDef.links[0];
    if (!famDef.links.includes(linkName)) bad('the ' + model.family + ' family takes the link ' + famDef.links.map((l) => '"' + l + '"').join(' or ') + ' here');
    const fam = { ...famDef, ...LINKS[linkName], linkFn: LINKS[linkName].link, link: linkName };
    const type = model.correlation ?? 'independence';
    if (!CORRELATIONS.includes(type)) bad('unknown working correlation "' + type + '"');
    const variance = model.variance ?? DEFAULT_VARIANCE;
    if (!VARIANCES.includes(variance)) bad('unknown variance "' + variance + '"');
    const fgBound = model.fgBound ?? FG_BOUND;
    if (!(fgBound > 0 && fgBound < 1)) bad('fgBound must lie between 0 and 1');
    const level = model.level ?? 0.95;
    if (!(level > 0 && level < 1)) bad('level must lie between 0 and 1');
    const theta = model.theta;
    if (model.family === 'negativeBinomial' ? !(theta > 0 && Number.isFinite(theta)) : theta != null) bad('theta must be a positive number, for the negative binomial only (it is fixed, not estimated)');
    if (model.dispersion != null && model.dispersion !== 'estimate' && model.dispersion !== 'fixed') bad('dispersion must be "estimate" or "fixed"');
    const estimatePhi = model.dispersion !== 'fixed';
    const d = designMatrix({ response: model.response, terms: model.terms, intercept: model.intercept, contrasts: model.contrasts, factors: model.factors }, data);
    const { n: N, p, names } = d, X0 = d.X;
    // Columns scaled to unit length (as ../lm), so the rank test (tol 1e-7, ../linalg NOTES "Rank rule") and every solve
    // do not depend on units. The fit is equivariant: coefficients come back divided by the scale and covariances by
    // scale_j scale_l; statistics, P, df, leverages, alpha, dispersion, fitted values and QIC are unchanged.
    const scale = new Array(p).fill(0);
    for (let i = 0; i < N; i++) for (let j = 0; j < p; j++) scale[j] += X0[i][j] * X0[i][j];
    for (let j = 0; j < p; j++) scale[j] = scale[j] > 0 ? Math.sqrt(scale[j]) : 1;
    const X = X0.map((r) => r.map((v, j) => v / scale[j]));
    const unV = (v) => v.map((b, j) => b / scale[j]);
    const unM = (M) => (M ? M.map((r, j) => r.map((v, l) => v / (scale[j] * scale[l]))) : M);
    let y = d.y;
    const col = (name, what) => {
      if (name == null) return null;
      const c = data[name];
      if (!c || c.length !== N) bad('the ' + what + ' column "' + name + '" is missing or has the wrong length');
      return c;
    };
    const cl = col(model.cluster, 'cluster'), off = col(model.offset, 'offset'), tm = col(model.time, 'time'), tri = col(model.trials, 'trials'), cw = col(model.weights, 'weights');
    if (!cl) bad('a cluster column is needed');
    if (tri && model.family !== 'binomial') bad('trials are for the binomial family only');
    // With trials the response is the number of successes; the proportion is fitted, each row weighted by its trials
    // (variance of the proportion phi v(mu) / trials). Without trials the binomial response must be 0 or 1.
    // Case (prior) weights w: the variance of row i is phi v(mu) / w_i (times 1 / trials with trials), as R's prior weights.
    if (cw) for (let i = 0; i < N; i++) if (!(Number.isFinite(cw[i]) && cw[i] > 0)) bad('weights must be finite numbers above 0 (row ' + (i + 1) + '); leave out a row of weight 0');
    const wt = tri || cw ? Array.from({ length: N }, (_, i) => (tri ? tri[i] : 1) * (cw ? cw[i] : 1)) : null;
    if (tri) {
      for (let i = 0; i < N; i++) {
        if (!(Number.isFinite(tri[i]) && tri[i] > 0)) bad('trials must be finite numbers above 0 (row ' + (i + 1) + ')');
        if (!(y[i] >= 0 && y[i] <= tri[i])) bad('the successes must lie between 0 and the trials (row ' + (i + 1) + ')');
      }
      y = y.map((v, i) => v / tri[i]);
    } else if (model.family === 'binomial') for (let i = 0; i < N; i++) if (y[i] !== 0 && y[i] !== 1) bad('the response does not fit the binomial family (row ' + (i + 1) + '): 0 or 1, or give trials');
    for (let i = 0; i < N; i++) {
      if (!fam.valid(y[i])) bad('the response does not fit the ' + model.family + ' family (row ' + (i + 1) + ')');
      if (off && !Number.isFinite(off[i])) bad('the offset must be finite numbers (row ' + (i + 1) + ')');
      if (cl[i] == null || (typeof cl[i] === 'number' && Number.isNaN(cl[i]))) bad('a cluster value is missing (row ' + (i + 1) + ')');
    }
    const needsTime = type === 'ar1' || type === 'unstructured';
    if (type === 'unstructured' && !tm) return no('time-needed');
    if (needsTime && tm) for (let i = 0; i < N; i++) if (type === 'unstructured' ? !Number.isFinite(tm[i]) : !Number.isInteger(tm[i])) return no('time-not-integer', { row: i + 1 }); // unstructured takes any finite time (positions are ranks)

    // Clusters in order of first appearance; rows inside a cluster in time order (row order without a time column).
    const byKey = new Map();
    for (let i = 0; i < N; i++) { const k = typeof cl[i] + ':' + cl[i]; if (!byKey.has(k)) byKey.set(k, []); byKey.get(k).push(i); }
    const tMin = needsTime && tm ? minOf(tm) : 0;
    // Unstructured: a position is the rank of the time value among the distinct values (months 0, 6, 12 are positions
    // 0, 1, 2), so the matrix has one row per occasion whatever the spacing or units. AR(1) keeps the values (a gap of
    // 1 is a neighbour).
    const timeValues = type === 'unstructured' && needsTime && tm ? [...new Set(tm)].sort((a, b) => a - b) : null;
    const rankOf = timeValues ? new Map(timeValues.map((v, k) => [v, k])) : null;
    const clusters = [...byKey.values()].map((rows) => {
      if (needsTime && tm) rows = rows.slice().sort((a, b) => tm[a] - tm[b]);
      return { rows, times: rows.map((r, j) => (rankOf ? rankOf.get(tm[r]) : needsTime && tm ? tm[r] - tMin : j)) };
    });
    if (needsTime && tm) for (const c of clusters) for (let j = 1; j < c.times.length; j++) if (c.times[j] === c.times[j - 1]) return no('time-duplicated', { row: c.rows[j] + 1 });
    const G = clusters.length, T = type === 'unstructured' ? maxOf(clusters.map((c) => c.times[c.times.length - 1])) + 1 : 0;
    const nMax = maxOf(clusters.map((c) => c.rows.length));
    if (G <= p) return no('too-few-clusters', { clusters: G });
    if (la.qr(X.map((r) => r.slice()), { tol: RANK_TOL }).rank < p) return no('rank-lost');
    if (N - p < 1) return no('no-residual-df');
    if (model.family !== 'gaussian' && model.family !== 'gamma' && y.every((v) => v === y[0]) && (y[0] === 0 || (model.family === 'binomial' && y[0] === 1))) return no('outcome-constant');
    const fixedAlpha = model.alpha != null;
    if (fixedAlpha && type === 'independence') bad('alpha has no meaning with independence');
    if (type === 'unstructured' && !fixedAlpha && T * (T - 1) / 2 >= G) return no('too-many-correlations', { positions: T, clusters: G });

    // Pair counts for the moment estimators (design facts, the same at every iteration).
    let pairs = 0;
    const count = type === 'unstructured' ? Array.from({ length: T }, () => new Array(T).fill(0)) : null;
    for (const c of clusters) {
      const m = c.rows.length;
      if (type === 'exchangeable') pairs += m * (m - 1) / 2;
      if (type === 'ar1') for (let j = 1; j < m; j++) if (c.times[j] - c.times[j - 1] === 1) pairs++;
      if (count) for (const a of c.times) for (const b of c.times) count[a][b]++;
    }
    if (!fixedAlpha) {
      if ((type === 'exchangeable' || type === 'ar1') && pairs - p < 1) return no('too-few-pairs', { pairs });
      if (count) for (let a = 0; a < T; a++) for (let b = 0; b <= a; b++) if (count[a][b] - p < 1) return no('too-few-pairs', { positions: timeValues ? [timeValues[a], timeValues[b]] : [a + tMin, b + tMin], pairs: count[a][b] });
    }

    const eta = new Array(N), mu = new Array(N), sd = new Array(N), e = new Array(N);
    function means(beta) {
      for (let i = 0; i < N; i++) {
        let s = off ? off[i] : 0;
        for (let j = 0; j < p; j++) s += X[i][j] * beta[j];
        eta[i] = s; mu[i] = fam.mu(s);
        const v = fam.variance(mu[i], theta) / (wt ? wt[i] : 1);
        if (!(v > 0) || !Number.isFinite(v)) return false;
        sd[i] = Math.sqrt(v); e[i] = (y[i] - mu[i]) / sd[i];
      }
      return true;
    }
    // A fitted mean at the edge of its range means the estimate does not exist (the codes of ../glm). Binomial: a
    // probability within 10 eps of 0 or 1 (R glm.fit's "fitted probabilities numerically 0 or 1"); a row far out on
    // a predictor has a probability like 1e-12 at a finite estimate, which glm and geeglm fit.
    const BOUNDARY = 1e-10, BOUNDARY_P = 10 * Number.EPSILON;
    const atBoundary = () => {
      if (model.family === 'gaussian' || model.family === 'gamma') return null;
      for (let i = 0; i < N; i++) {
        if (model.family === 'binomial') { if (mu[i] < BOUNDARY_P || mu[i] > 1 - BOUNDARY_P) return 'separation'; }
        else if (mu[i] < BOUNDARY) return 'estimate-at-boundary';
      }
      return null;
    };
    const quasiLik = () => { let s = 0; for (let i = 0; i < N; i++) s += (wt ? wt[i] : 1) * fam.q(y[i], mu[i], theta); return s; };
    // The size of -2Q's terms, sum w |q|: the scale for the rise tolerance. -2Q itself can sit near 0 (Q drops the terms
    // in y alone), so a tolerance relative to it would make the rule depend on the units of the response.
    const quasiSize = () => { let s = 0; for (let i = 0; i < N; i++) s += (wt ? wt[i] : 1) * Math.abs(fam.q(y[i], mu[i], theta)); return 2 * s; };
    const pearsonPhi = () => e.reduce((s, v) => s + v * v, 0) / (N - p);
    function moments() {
      const phi = pearsonPhi();
      if (type === 'independence') return 0;
      if (!(phi > 0)) return null;
      if (type === 'unstructured') {
        const c = Array.from({ length: T }, () => new Array(T).fill(0));
        for (const k of clusters) k.rows.forEach((ra, a) => k.rows.forEach((rb, b) => { c[k.times[a]][k.times[b]] += e[ra] * e[rb]; }));
        for (let a = 0; a < T; a++) for (let b = 0; b < T; b++) c[a][b] /= count[a][b] - p;
        for (let a = 0; a < T; a++) if (!(c[a][a] > 0)) return null;
        return c.map((r, a) => r.map((v, b) => (a === b ? 1 : v / Math.sqrt(c[a][a] * c[b][b]))));
      }
      let s = 0;
      for (const k of clusters) {
        const m = k.rows.length;
        if (type === 'exchangeable') for (let a = 0; a < m; a++) for (let b = a + 1; b < m; b++) s += e[k.rows[a]] * e[k.rows[b]];
        else for (let a = 1; a < m; a++) if (k.times[a] - k.times[a - 1] === 1) s += e[k.rows[a]] * e[k.rows[a - 1]];
      }
      return s / ((pairs - p) * phi);
    }
    const inRange = (alpha) => {
      if (type === 'exchangeable') return alpha < 1 && (nMax < 2 || alpha > -1 / (nMax - 1));
      if (type === 'ar1') return Math.abs(alpha) < 1;
      return true;
    };
    // Whitened design and residual of every cluster, H and the score, at the current means.
    function whiten(alpha) {
      const cache = new Map(), H = Array.from({ length: p }, () => new Array(p).fill(0)), score = new Array(p).fill(0), parts = [];
      for (const k of clusters) {
        const m = k.rows.length, key = type === 'independence' ? '' : type === 'exchangeable' ? String(m) : k.times.join(',');
        let L = null;
        if (type !== 'independence') {
          L = cache.get(key);
          if (L === undefined) { const c = la.cholesky(corrMatrix(type, alpha, k.times)); L = c.ok ? c.L : null; cache.set(key, L); }
          if (!L) return null;
        }
        const cols = [];
        for (let j = 0; j <= p; j++) {
          const v = k.rows.map((r) => (j < p ? fam.dmu(eta[r]) * X[r][j] : y[r] - mu[r]) / sd[r]);
          cols.push(L ? forward(L, v) : v);
        }
        const Xw = Array.from({ length: m }, (_, a) => Array.from({ length: p }, (_, j) => cols[j][a])), rw = cols[p];
        for (let a = 0; a < m; a++) for (let j = 0; j < p; j++) { score[j] += Xw[a][j] * rw[a]; for (let l = 0; l <= j; l++) H[j][l] += Xw[a][j] * Xw[a][l]; }
        parts.push({ Xw, rw });
      }
      for (let j = 0; j < p; j++) for (let l = 0; l < j; l++) H[l][j] = H[j][l];
      return { H, score, parts };
    }

    // Start: least squares on the link scale; then the estimating-equation iteration.
    const s0 = la.lstsq(X.map((r) => r.slice()), y.map((v, i) => fam.linkFn(fam.start(v, wt ? wt[i] : 1)) - (off ? off[i] : 0)), { tol: 1e-7 });
    let beta = s0.coefficients.slice();
    // The start must give valid means (e.g. eta > 0 for the inverse link). If least squares does not, start from the
    // intercept alone at the (weighted) mean response, which is valid for every family and link; without an intercept
    // column or with an offset there is no such start and the fit stops as 'no-valid-step'.
    if (!means(beta)) {
      const one = names.findIndex((_, j) => X0.every((r) => r[j] === 1)), ws = wt ? wt.reduce((a, b) => a + b, 0) : N;
      if (one < 0 || off) return no('no-valid-step');
      beta = new Array(p).fill(0); beta[one] = fam.linkFn(y.reduce((a, v, i) => a + (wt ? wt[i] : 1) * v, 0) / ws) * scale[one];
      if (!means(beta)) return no('no-valid-step');
    }
    let totalHalvings = 0, alpha = fixedAlpha ? model.alpha : type === 'independence' ? 0 : null, iterations = 0, done = false, W = null, Hinv = null;
    if (fixedAlpha && type !== 'unstructured' && !inRange(alpha)) return no('correlation-out-of-range', { alpha });
    if (fixedAlpha && type === 'unstructured' && !(Array.isArray(alpha) && alpha.length >= T)) bad('a fixed unstructured alpha must be a matrix over every position');
    const yMean = y.reduce((s, v) => s + v, 0) / N, yVar = y.reduce((s, v) => s + (v - yMean) * (v - yMean), 0) / N;
    const yScale = yVar > 0 ? yVar : yMean * yMean; // the spread of the response, so a large level does not hide small noise
    while (iterations < MAX_ITERATIONS) {
      if (!means(beta)) return no(atBoundary() ?? 'no-valid-step'); // a mean rounded to 0 or 1 is separation, not a bad step
      const edge = atBoundary();
      if (edge) return no(edge);
      const phiNow = pearsonPhi();
      if (model.family === 'gaussian' && !(phiNow > 1e-22 * yScale)) return no('no-residual-variation'); // an exact fit: no variance to estimate
      if (model.family === 'gamma' && !(phiNow > 1e-22)) return no('no-residual-variation');               // Pearson residuals of the gamma are relative already
      const before = alpha;
      if (!fixedAlpha && type !== 'independence') {
        alpha = moments();
        if (alpha == null) return no('no-residual-variation');
        if (!inRange(alpha)) return no('correlation-out-of-range', { alpha });
      }
      W = whiten(alpha);
      if (!W) return no('working-correlation-not-positive-definite', { alpha });
      Hinv = inverseSpd(W.H);
      if (!Hinv) return no('rank-lost');
      if (done) break;
      const step = matVec(Hinv, W.score);
      if (step.some((v) => !Number.isFinite(v))) return no('no-valid-step');
      iterations++;
      // Step-halving: halve while a mean leaves its range (a variance not above 0 or not finite, e.g. eta <= 0 with the
      // inverse link) or, under independence only (where the equation is the gradient of the quasi-likelihood), while
      // the quasi-deviance -2 Q rises. A correlated GEE solves no objective, so there only the range is checked.
      const devBefore = type === 'independence' ? -2 * quasiLik() : null, devTol = devBefore == null ? 0 : RISE_TOL * quasiSize();
      let next = beta.map((b, j) => b + step[j]), halvings = 0;
      while (!(means(next) && (devBefore == null || -2 * quasiLik() <= devBefore + devTol))) {
        if (++halvings > MAX_HALVINGS) return no('no-valid-step');
        next = beta.map((b, j) => b + step[j] / 2 ** halvings);
      }
      totalHalvings += halvings;
      beta = next;
      // One more pass after convergence so that alpha, H and the residuals are those at the final coefficients.
      // The SE here carries the Pearson dispersion, so the rule does not depend on the units of the response.
      const still = fixedAlpha || type === 'independence' || (before != null && [alpha].flat(2).every((a, k) => Math.abs(a - [before].flat(2)[k]) <= ALPHA_TOL));
      if (halvings === 0 && still && step.every((v, j) => Math.abs(v) <= STEP_TOL * Math.sqrt(phiNow * Hinv[j][j]))) done = true;
    }
    if (!done) return no('not-converged', { iterations });

    // Variances.
    const phi = estimatePhi ? pearsonPhi() : 1;
    const meat = { LZ: null, MD: null, KC: null, FG: null }, zero = () => Array.from({ length: p }, () => new Array(p).fill(0));
    const add = (M, u) => { for (let j = 0; j < p; j++) for (let l = 0; l < p; l++) M[j][l] += u[j] * u[l]; };
    const tX = (Xw, v) => Array.from({ length: p }, (_, j) => Xw.reduce((s, r, a) => s + r[j] * v[a], 0));
    meat.LZ = zero(); meat.MD = zero(); meat.KC = zero(); meat.FG = zero();
    let leverageOne = false, maxLeverage = 0;
    const fg = [];   // per cluster: Omega_i and H_i U_i, for the FG covariance and df
    for (const { Xw, rw } of W.parts) {
      add(meat.LZ, tX(Xw, rw));
      const Om = Array.from({ length: p }, (_, j) => Array.from({ length: p }, (_, l) => Xw.reduce((s, r) => s + r[j] * r[l], 0)));
      const h = Om.map((r, j) => 1 / Math.sqrt(1 - Math.min(fgBound, r.reduce((s, v, l) => s + v * Hinv[l][j], 0))));
      const hu = tX(Xw, rw).map((v, j) => v * h[j]);
      add(meat.FG, hu); fg.push({ Om, h, hu });
      if (leverageOne) continue;
      const m = rw.length, XH = Xw.map((r) => matVec(Hinv, r));
      const IS = Array.from({ length: m }, (_, a) => Array.from({ length: m }, (_, b) => (a === b ? 1 : 0) - 0.5 * (XH[a].reduce((s, v, j) => s + v * Xw[b][j], 0) + XH[b].reduce((s, v, j) => s + v * Xw[a][j], 0))));
      const eg = la.eigSym(IS);           // I - S = Q diag(lambda) Q', lambda in (0, 1]
      maxLeverage = Math.max(maxLeverage, 1 - eg.values[0]);
      if (!(eg.values[0] > LEVERAGE_ONE_TOL)) { leverageOne = true; continue; }
      const q = eg.vectors[0].map((_, c) => eg.vectors.reduce((s, r, a) => s + r[c] * rw[a], 0)); // Q' rw
      const back = (pow) => eg.vectors.map((r) => r.reduce((s, v, c) => s + v * q[c] * Math.pow(eg.values[c], pow), 0));
      add(meat.MD, tX(Xw, back(-1)));
      add(meat.KC, tX(Xw, back(-0.5)));
    }
    const sandwich = (M) => { const B = Hinv.map((r) => matVec(M, r)); return Hinv.map((r) => B.map((b) => r.reduce((s, v, j) => s + v * b[j], 0))); };
    const covNaive = Hinv.map((r) => r.map((v) => v * phi));
    const covLZ = sandwich(meat.LZ);
    const covs = { LZ: covLZ.map((r) => r.map((v) => v * G / (G - 1))), MD: leverageOne ? null : sandwich(meat.MD), KC: leverageOne ? null : sandwich(meat.KC), FG: sandwich(meat.FG) };
    covs.KCMD = leverageOne ? null : covs.KC.map((r, j) => r.map((v, l) => (v + covs.MD[j][l]) / 2));
    // Fay-Graubard df for a contrast c (formulas at the top); NaN when a leave-one-out information is singular.
    const OmSum = Hinv.map((_, j) => Hinv.map((_, l) => fg.reduce((s, q) => s + q.Om[j][l], 0)));
    const fgDf = (c) => {
      const dot = (a, b) => a.reduce((s, v, j) => s + v * b[j], 0);
      const Vc = matVec(Hinv, c), cVc = dot(c, Vc);
      const w = [];
      for (const q of fg) {
        const Inv = inverseSpd(OmSum.map((r, j) => r.map((v, l) => v - q.Om[j][l])));
        if (!Inv) return NaN;
        w.push(dot(c, matVec(Inv, c)) - cVc);
      }
      const wSum = w.reduce((s, v) => s + v, 0), P = zero();
      for (const q of fg) add(P, q.hu);
      const m = fg.map((q) => Vc.map((v, j) => v * q.h[j]));
      const g = fg.map((q, k) => matVec(Hinv, matVec(q.Om, m[k])));
      // S_kl = sum_i a_ki' Psi_i a_li with a_ki = delta_ki m_k - g_k, Psi_i = (w_i / wSum) P, so
      // wSum S = wSum Gg - C - C' + D with Gg_kl = g_k' P g_l, C_kl = w_k m_k' P g_l, D = diag(w_k m_k' P m_k).
      // S is symmetric; tr(Psi B) = sum_k S_kk and tr(Psi B Psi B) = sum_kl S_kl^2 = ||S||_F^2, expanded in p x p terms
      // (GG = sum g_k g_k', Y = sum w_k g_k m_k') so the cost is O(K p^2) rather than O(K^2).
      const Pg = g.map((v) => matVec(P, v)), Pm = m.map((v) => matVec(P, v));
      const GG = zero(), Y = zero();
      g.forEach((v, k) => { for (let j = 0; j < p; j++) for (let l = 0; l < p; l++) { GG[j][l] += v[j] * v[l]; Y[j][l] += w[k] * v[j] * m[k][l]; } });
      const PGG = P.map((r) => GG.map((_, l) => r.reduce((s, v, a) => s + v * GG[a][l], 0)));
      const PY = P.map((r) => Y.map((_, l) => r.reduce((s, v, a) => s + v * Y[a][l], 0)));
      const trSq = (A) => { let t = 0; for (let j = 0; j < p; j++) for (let l = 0; l < p; l++) t += A[j][l] * A[l][j]; return t; };
      let trG = 0; for (let j = 0; j < p; j++) trG += PGG[j][j];
      let GgC = 0, CC = 0, GgD = 0, CD = 0, DD = 0, sumMg = 0, sumMm = 0;
      for (let k = 0; k < g.length; k++) {
        const PGGPm = matVec(PGG, Pm[k]);                         // P GG P m_k
        const gk = dot(g[k], Pg[k]), mgk = dot(m[k], Pg[k]), mmk = dot(m[k], Pm[k]);
        GgC += w[k] * dot(g[k], PGGPm); CC += w[k] * w[k] * dot(m[k], PGGPm);
        GgD += gk * w[k] * mmk; CD += w[k] * mgk * w[k] * mmk; DD += (w[k] * mmk) ** 2;
        sumMg += w[k] * mgk; sumMm += w[k] * mmk;
      }
      const t1 = (wSum * trG - 2 * sumMg + sumMm) / wSum;
      const t2 = (wSum * wSum * trSq(PGG) + 2 * CC + 2 * trSq(PY) + DD - 4 * wSum * GgC + 2 * wSum * GgD - 4 * CD) / (wSum * wSum);
      return t1 * t1 / t2;
    };
    if (!covs[variance]) return no('cluster-leverage-one', { coefficients: unV(beta), alpha });
    // QIC (Pan 2001, Biometrics 57:120-125) at the fitted coefficients: Q = sum w q(y, mu) / phi, the quasi-likelihood
    // under independence; Omega_I = sum D' A^-1 D / phi (independence model-based information, here at these coefficients);
    // CIC = trace(Omega_I V_R) with V_R the Liang-Zeger sandwich (no small-sample factor);
    // QIC = -2 Q + 2 CIC, QICu = -2 Q + 2 p. phi is the fit's dispersion (1 when fixed).
    const quasiLikelihood = quasiLik() / phi;
    let cic = 0;
    for (let a = 0; a < p; a++) for (let b = 0; b < p; b++) {
      let om = 0;
      for (let i = 0; i < N; i++) { const dm = fam.dmu(eta[i]) / sd[i]; om += X[i][a] * X[i][b] * dm * dm; }
      cic += om / phi * covLZ[b][a];
    }
    const qic = { qic: -2 * quasiLikelihood + 2 * cic, qicu: -2 * quasiLikelihood + 2 * p, quasiLikelihood, cic };
    const cov = covs[variance], df = variance === 'FG' ? NaN : variance === 'LZ' ? G - 1 : G - p;
    const se = cov.map((r, j) => Math.sqrt(r[j])), statistic = beta.map((b, j) => b / se[j]);
    const inference = G >= MIN_CLUSTERS_FOR_P && (variance === 'FG' || df >= 1);
    const dfEach = variance === 'FG' && inference ? beta.map((_, j) => fgDf(beta.map((_, l) => (l === j ? 1 : 0)))) : beta.map(() => df);
    const ok1 = dfEach.map((v) => inference && v >= 1);   // NaN fails too
    const tq = dfEach.map((v, j) => (ok1[j] ? dist.tInv(1 - (1 - level) / 2, v) : NaN));
    const sizes = clusters.map((c) => c.rows.length), sizeMean = N / G;
    const clusterSizeCV = G > 1 ? Math.sqrt(sizes.reduce((s, v) => s + (v - sizeMean) ** 2, 0) / (G - 1)) / sizeMean : 0;
    const warnings = [];
    if (!inference) warnings.push('too-few-clusters');
    else if (G < FEW_CLUSTERS_WARN) warnings.push('few-clusters');
    if (variance === 'FG' && inference && !ok1.every(Boolean)) warnings.push('fg-df-undefined');   // a coefficient's d below 1 or undefined: no P or interval for it
    if (clusterSizeCV > UNEQUAL_SIZES_CV && G < UNEQUAL_SIZES_MAX_G) warnings.push('unequal-cluster-sizes');
    const singles = clusters.filter((c) => c.rows.length === 1).length;
    if (type !== 'independence' && singles * 2 > G) warnings.push('mostly-single-row-clusters');
    if (tri && d.y.some((v, i) => !Number.isInteger(v) || !Number.isInteger(tri[i]))) warnings.push('non-integer-response'); // as ../glm: allowed (quasi-binomial use), but said
    const out = {
      ok: true, names, coefficients: unV(beta), se: unV(se), statistic, statisticType: 't', df: inference ? df : NaN, dfEach: dfEach.map((v, j) => (ok1[j] ? v : NaN)),
      pValues: statistic.map((t, j) => (ok1[j] ? dist.tTwoSided(t, dfEach[j]) : NaN)),
      lower: unV(beta.map((b, j) => b - tq[j] * se[j])), upper: unV(beta.map((b, j) => b + tq[j] * se[j])), level,
      variance, fgBound, cov: unM(cov), covNaive: unM(covNaive), covLZ: unM(covLZ), covMD: unM(covs.MD), covKC: unM(covs.KC), covKCMD: unM(covs.KCMD), covFG: unM(covs.FG), clusterSizeCV,
      seNaive: unV(covNaive.map((r, j) => Math.sqrt(r[j]))), seLZ: unV(covLZ.map((r, j) => Math.sqrt(r[j]))),
      zLZ: beta.map((b, j) => b / Math.sqrt(covLZ[j][j])), pLZ: beta.map((b, j) => 2 * dist.normSf(Math.abs(b / Math.sqrt(covLZ[j][j])))), // information only
      correlation: type, alpha, alphaFixed: fixedAlpha, timeOrigin: tMin, ...(timeValues ? { timeValues } : {}), dispersion: phi, dispersionEstimated: estimatePhi,
      clusters: G, clusterSizeMin: minOf(clusters.map((c) => c.rows.length)), clusterSizeMax: nMax, n: N, p,
      maxLeverage, inference, warnings, iterations, halvings: totalHalvings, ...qic, fitted: mu.slice(), pearson: e.slice(), family: model.family, link: fam.link, theta: theta ?? null, trials: !!tri, weights: !!cw,
      ...validation(model.family, type, !!off, variance, fixedAlpha, estimatePhi, fam.link, !!tri, !!cw),
    };
    Object.defineProperty(out, 'fgDf', { value: (c) => fgDf(unV(c)), enumerable: false });   // c' b = (c / scale)' b_scaled   // for wald with variance 'FG'
    return out;
  }

  // What an independent tool covers: results/test/make_refs_gee.R (R geepack and gee: Gaussian, binomial and
  // Poisson, exchangeable with alpha and dispersion estimated, Mancl-DeRouen) and test/refs.json (statsmodels:
  // independence for Gaussian with the dispersion estimated and binomial with it fixed). validated: 'reference'
  // only there; otherwise 'selfOnly' with the reasons. Kauermann-Carroll is checked only by base R written from
  // the paper (round 4 scope below), so outside that scope covKC (and, when KC is chosen, every output built from it)
  // is listed in `unvalidated`, with the per-row outputs no case checks.
  function validation(family, type, hasOffset, variance, fixedAlpha, estimatePhi, link, trials, weights) {
    const why = [];
    // Binomial with trials, the probit and cloglog links, and the gamma family (log or inverse link) are checked by
    // test/make_refs_families.R (gee::gee, geepack::geeglm and a base-R solution) for exchangeable and independence
    // with alpha and the dispersion estimated, Mancl-DeRouen, no offset; any other correlation gives a reason.
    // Case weights: test/make_refs_gee3.R (geepack::geeglm with prior weights, and base R) for Gaussian, binomial
    // (0/1 and with trials), Poisson and gamma (log), exchangeable and independence, under the same conditions.
    // The weighted R cases use the identity, logit and log links only.
    if (weights && !['identity', 'logit', 'log'].includes(link)) why.push('weights-' + link);
    const added = [weights && 'weights', trials && 'trials', (link === 'probit' || link === 'cloglog' || link === 'inverse') && link, family === 'gamma' && 'gamma'].filter(Boolean);
    if (added.length) {
      if (type !== 'exchangeable' && type !== 'independence') for (const a of added) why.push(a + '-' + type);
      if (fixedAlpha) why.push('alpha-fixed');
      if (!estimatePhi) why.push('dispersion-fixed');
    }
    if (family === 'negativeBinomial') why.push('negative-binomial');
    if (hasOffset) why.push('offset');
    // 'ar1' and 'unstructured' are no longer reasons (cross-check round 3, gee/test/xcheck.test.mjs, "GEE <id>: coefficients,
    // dispersion, covariances and Wald F against base R, geepack and gee at the engine's correlation": gauss.ar1.fixed,
    // pois.ar1.fixed, gauss.ar1, binom.ar1, pois.ar1.unequal, gauss.unstr, pois.unstr.gaps). That check holds the
    // correlation at the engine's value, so it covers everything given alpha: an estimated AR(1) alpha (the engine's own
    // moment rule; statsmodels checks AR(1) only with alpha fixed) stays listed in `unvalidated` as 'alpha'. Unstructured alpha
    // is checked by statsmodels (test/refs.json); no case runs a binomial unstructured fit, so that stays a reason.
    if (!added.length) {
      if (type === 'unstructured' && family === 'binomial') why.push('unstructured-binomial');
      if (type === 'exchangeable' && fixedAlpha) why.push('alpha-fixed');
      if (type === 'exchangeable' && !estimatePhi) why.push('dispersion-fixed');
      // Independence with the dispersion estimated: Gaussian (statsmodels), binomial and Poisson (gee, geepack and base R in
      // test/make_refs_gee3.R); binomial with it fixed (statsmodels).
      if (type === 'independence' && !(estimatePhi ? family !== 'negativeBinomial' : family === 'binomial')) why.push('independence-' + family + (estimatePhi ? '' : '-dispersion-fixed'));
    }
    // FG and KCMD (round 4, test/make_refs_gee4.R: base R from the papers, saws d5 for FG and its df, geesmv): Gaussian,
    // binomial 0/1 (logit) and Poisson (log), exchangeable and independence, alpha and dispersion estimated, no offset,
    // no weights or trials. Outside that scope they give the reason 'variance-FG' or 'variance-KCMD'. The same base R
    // matches KC (principal root) there at 1e-8, so KC is 'reference' in that scope too (reason 'kauermann-carroll' outside).
    const fgScope = !added.length && !hasOffset && ['gaussian', 'binomial', 'poisson'].includes(family) &&
      (type === 'exchangeable' || type === 'independence') && !fixedAlpha && estimatePhi;
    if (variance === 'KC') { if (!fgScope) why.push('kauermann-carroll'); }
    else if (variance === 'FG' || variance === 'KCMD') { if (!fgScope) why.push('variance-' + variance); }
    else if (variance !== 'MD') why.push('variance-' + variance);
    const unvalidated = (fgScope ? [] : variance === 'KC' ? ['covKC', 'cov', 'se', 'statistic', 'pValues', 'lower', 'upper'] : ['covKC']).concat('fitted', 'pearson', 'maxLeverage',
      fgScope ? [] : ['covFG', 'covKCMD'],
      type === 'ar1' && !fixedAlpha ? ['alpha'] : [],
      // QIC, QICu, Q and CIC: base R from Pan 2001 (test/make_refs_gee3.R) for these families and links, exchangeable
      // and independence, alpha and dispersion estimated, no offset (and geepack::QIC, up to its scaling, on independence).
      ['gaussian', 'binomial', 'poisson', 'gamma'].includes(family) && ['identity', 'logit', 'log', 'inverse'].includes(link) &&
        (type === 'exchangeable' || type === 'independence') && !hasOffset && !fixedAlpha && estimatePhi ? [] : ['qic', 'qicu', 'quasiLikelihood', 'cic']);
    return why.length ? { validated: 'selfOnly', unvalidatedBecause: why, unvalidated } : { validated: 'reference', unvalidated };
  }

  // Joint Wald test of rows L b = rhs: F = W/q on (q, df), with the fit's own covariance and df. W depends only on the
  // hypothesis (the row space of L with its rhs), so it is computed on the scaled coefficients (gee-6): b and V are
  // divided by the SEs (V becomes the correlation matrix Rho) and the rows multiplied by them, Ls = L diag(se). That form
  // is the same whatever the units of the data columns (rescaling column j by k turns L_j into k L_j and se_j into
  // se_j / k). The scaled rows are then made orthonormal, Ls = T^-1 Q (two passes of Gram-Schmidt, T lower triangular,
  // t = T rhs); a row whose residual falls below 1e-7 of its length is dependent on the rows before it (lm's rank rule,
  // ../linalg NOTES) and refused as 'rank-lost'. W = z' (Q Rho Q')^-1 z with z = Q bs - t, solved by Cholesky on that
  // q x q matrix (diagonal equilibrated). Before, L V L' was inverted in original units, so a row mixing coefficients of
  // very different size beside another row (e.g. [0, 1, 1] with SEs near 1e-11 and 1e5, beside [0, 0, 1]) gave a wrong
  // W with no warning (31.3 for 38.8); such rows are now refused as dependent, and rows that are not dependent on the
  // scaled coefficients ([0, 1e10, 1], [0, 0, 1] there) are solved to full precision.
  function wald(f, rows, rhs) {
    if (!f || !f.ok) bad('wald needs a fit');
    if (!Array.isArray(rows) || rows.length === 0 || rows.some((r) => !Array.isArray(r) || r.length !== f.p)) bad('rows must be a matrix with one column per coefficient');
    if (rows.some((r) => !r.every(Number.isFinite))) bad('rows must hold finite numbers');
    if (rhs != null && !(Array.isArray(rhs) && rhs.length === rows.length && rhs.every(Number.isFinite))) bad('rhs must hold one finite number per row');
    const q = rows.length;
    if (f.variance === 'FG' && q > 1) return no('fg-joint-test', { rows: q });   // Fay and Graubard's df is for one contrast
    if (f.variance === 'FG' && !f.fgDf) return no('fg-df-unavailable');   // a copied fit loses the non-enumerable fgDf
    const df = f.variance === 'FG' ? f.fgDf(rows[0]) : f.variance === 'LZ' ? f.clusters - 1 : f.clusters - f.p;
    if (!f.inference || !(df >= 1) || q > df) return no('too-few-clusters', { clusters: f.clusters, rows: q });
    // Only the coefficients some row uses take part (a coefficient no row touches cannot change W, even with SE 0).
    const use = f.coefficients.map((_, j) => j).filter((j) => rows.some((r) => r[j] !== 0));
    if (!use.length) return no('rank-lost');   // every row is zero
    const se = use.map((j) => Math.sqrt(f.cov[j][j]));
    if (!se.every((s) => s > 0 && Number.isFinite(s))) return no('rank-lost');
    const rho = use.map((j, a) => use.map((l, b) => f.cov[j][l] / (se[a] * se[b])));
    const bs = use.map((j, a) => f.coefficients[j] / se[a]);
    // Orthonormal scaled rows Q = T Ls and t = T rhs: each row (and its rhs) minus its projections on the rows before it.
    const Q = [], t = [];
    for (let a = 0; a < q; a++) {
      const row = use.map((j) => rows[a][j]);
      const big = Math.max(...row.map(Math.abs));   // divided out first, so row times SE cannot overflow
      if (!(big > 0)) return no('rank-lost');
      let v = row.map((x, j) => (x / big) * se[j]);
      const len = Math.hypot(...v);
      if (!(len > 0 && Number.isFinite(len))) return no('rank-lost');
      v = v.map((x) => x / len);
      let r = (rhs ? rhs[a] : 0) / big / len;
      for (let pass = 0; pass < 2; pass++) {
        for (let k = 0; k < Q.length; k++) {
          const c = v.reduce((s, x, j) => s + x * Q[k][j], 0);
          v = v.map((x, j) => x - c * Q[k][j]); r -= c * t[k];
        }
      }
      const n = Math.hypot(...v);
      if (!(n > RANK_TOL)) return no('rank-lost');
      Q.push(v.map((x) => x / n)); t.push(r / n);
    }
    const z = Q.map((r, a) => r.reduce((s, v, j) => s + v * bs[j], 0) - t[a]);
    const C = Q.map((r) => { const m = matVec(rho, r); return Q.map((l) => l.reduce((s, v, j) => s + v * m[j], 0)); });
    const dC = C.map((r, a) => Math.sqrt(r[a]));
    if (!dC.every((v) => v > 0 && Number.isFinite(v))) return no('rank-lost');
    const ch = la.cholesky(C.map((r, a) => r.map((v, b) => 0.5 * (v + C[b][a]) / (dC[a] * dC[b]))));
    if (!ch.ok) return no('rank-lost');
    const u = forward(ch.L, z.map((v, a) => v / dC[a]));
    const Wd = u.reduce((s, v) => s + v * v, 0), F = Wd / q;
    if (!Number.isFinite(Wd)) return no('overflow');   // e.g. a subnormal row with a non-zero rhs
    return { ok: true, wald: Wd, statistic: F, statisticType: 'F', df1: q, df2: df, pValue: dist.fSf(F, q, df) };
  }

  return { fit, wald };
}
