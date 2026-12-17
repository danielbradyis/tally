// Tally engine, results: beta regression for proportions strictly between 0 and 1 (catalogue row 8.14).
// MIT, Copyright (c) 2026 Daniel Brady. Clean-room, from Ferrari and Cribari-Neto (2004) J Appl Stat 31:799-815; formulas only.
// y_i ~ Beta(mu_i phi, (1 - mu_i) phi), logit(mu_i) = x_i'beta, one precision phi. Maximum likelihood by Fisher scoring on
//   (beta, phi) with the paper's score and expected information (step halved while phi would leave (0, inf) or the
//   log-likelihood would fall; at most 200 steps; stops when every step is below 1e-10 of (1 + |value|)); start: beta from least
//   squares of logit(y) on X, phi from the paper's moment rule (1 if that is not positive).
// Standard errors from the inverse expected information (as the paper and R betareg); Wald z tests and intervals; the precision
//   also on the log scale (log phi, se by the delta method). Pseudo R2: squared correlation of logit(y) and the linear predictor.
// Reference: test/refs-sb6.json (statsmodels 0.15 BetaModel for the estimates and log-likelihood; the expected information written
// in NumPy from the paper at statsmodels' estimate).
//   createBetaReg({ dist }).betaReg({ y, x: list or { name: list } }, { level })
// Refusals { ok: false, analysis: 'beta_regression', reason }: (numbers() reasons, with column), values_outside_0_1 (y must lie
// strictly between 0 and 1; transform 0 and 1 first, Smithson and Verkuilen 2006), lengths_differ, x_not_columns, bad_column_name
// ('__proto__'), too_many_predictors (above 20), too_few_rows (below p + 3), no_spread (y constant), rank_deficient, bad_level,
// too_large (rows x columns^2 above 5e5), not_converged.
import { refuse, numbers, plain, isList, leastSquares } from './sbkit.mjs';
import { lgamma, digamma, trigamma } from '../glm/glm.mjs';

const ID = 'beta_regression', MAX_WORK = 5e5;
function invert(M) {
  const n = M.length, A = M.map((r, i) => [...r, ...Array.from({ length: n }, (_, j) => (i === j ? 1 : 0))]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
    if (!(Math.abs(A[p][c]) > 1e-300)) return null;
    [A[c], A[p]] = [A[p], A[c]];
    const d = A[c][c];
    for (let k = 0; k < 2 * n; k++) A[c][k] /= d;
    for (let r = 0; r < n; r++) if (r !== c) { const f = A[r][c]; if (f) for (let k = 0; k < 2 * n; k++) A[r][k] -= f * A[c][k]; }
  }
  return A.map(r => r.slice(n));
}
const expit = e => (e >= 0 ? 1 / (1 + Math.exp(-e)) : Math.exp(e) / (1 + Math.exp(e)));

export function createBetaReg({ dist }) {
  function betaReg(input, options = {}) {
    const q = plain(input) ? input : {}, o = plain(options) ? options : {};
    const level = o.level === undefined ? 0.95 : o.level;
    if (!(typeof level === 'number' && level > 0.5 && level < 1)) return refuse(ID, 'bad_level');
    const yv = numbers(q.y);
    if (yv.reason) return refuse(ID, yv.reason, { column: 'y' });
    const y = yv.values, n = y.length;
    if (y.some(v => !(v > 0 && v < 1))) return refuse(ID, 'values_outside_0_1');
    let names, cols;
    if (isList(q.x)) { names = ['x']; cols = [q.x]; }
    else if (plain(q.x)) { names = Object.keys(q.x); cols = names.map(k => q.x[k]); }
    else if (q.x === undefined) { names = []; cols = []; }
    else return refuse(ID, 'x_not_columns');
    if (names.includes('__proto__')) return refuse(ID, 'bad_column_name');
    if (names.length > 20) return refuse(ID, 'too_many_predictors');
    const xs = [];
    for (let k = 0; k < cols.length; k++) {
      const v = numbers(cols[k]); if (v.reason) return refuse(ID, v.reason, { column: names[k].slice(0, 80) });
      if (v.values.length !== n) return refuse(ID, 'lengths_differ'); xs.push(v.values);
    }
    const p = xs.length + 1;
    if (n < p + 3) return refuse(ID, 'too_few_rows');
    if (n * (p + 1) * (p + 1) > MAX_WORK) return refuse(ID, 'too_large');
    if (y.every(v => v === y[0])) return refuse(ID, 'no_spread');
    const X = y.map((_, i) => [1, ...xs.map(c => c[i])]), ys = y.map(v => Math.log(v / (1 - v))), l1y = y.map(v => Math.log1p(-v));
    const ls = leastSquares(X, ys);
    if (ls.rank < p) return refuse(ID, 'rank_deficient');
    let beta = ls.coef.slice();
    // starting phi (Ferrari and Cribari-Neto, section 2): mean of mu(1 - mu) / sigma2_i - 1, sigma2_i = s2 (mu(1 - mu))^2
    const s2 = ls.rss / (n - p);
    let phi = 0;
    for (let i = 0; i < n; i++) { const m = expit(ls.fitted[i]), v = s2 * (m * (1 - m)) ** 2; phi += m * (1 - m) / v; }
    phi = phi / n - 1;
    if (!(phi > 0) || !Number.isFinite(phi)) phi = 1;
    const eta = b => X.map(r => r.reduce((s, v, j) => s + v * b[j], 0));
    const loglik = (b, f) => { const e = eta(b); let s = 0; for (let i = 0; i < n; i++) { const m = expit(e[i]); s += lgamma(f) - lgamma(m * f) - lgamma((1 - m) * f) + (m * f - 1) * Math.log(y[i]) + ((1 - m) * f - 1) * l1y[i]; } return s; };
    // score and expected information at (b, f)
    const scoreInfo = (b, f) => {
      const e = eta(b), U = new Array(p + 1).fill(0), K = Array.from({ length: p + 1 }, () => new Array(p + 1).fill(0));
      const tf = trigamma(f);
      for (let i = 0; i < n; i++) {
        const m = expit(e[i]), t = m * (1 - m), a = m * f, c = (1 - m) * f, ta = trigamma(a), tc = trigamma(c);
        const ms = digamma(a) - digamma(c), r = ys[i] - ms, xi = X[i];
        for (let j = 0; j < p; j++) U[j] += f * t * r * xi[j];
        U[p] += m * r + l1y[i] - digamma(c) + digamma(f);
        const w = f * (ta + tc) * t * t, ci = f * (ta * m - tc * (1 - m)) * t, di = ta * m * m + tc * (1 - m) * (1 - m) - tf;
        for (let j = 0; j < p; j++) { for (let k = 0; k <= j; k++) K[j][k] += f * w * xi[j] * xi[k]; K[p][j] += ci * xi[j]; }
        K[p][p] += di;
      }
      for (let j = 0; j <= p; j++) for (let k = j + 1; k <= p; k++) K[j][k] = K[k][j];
      return { U, K };
    };
    let ll = loglik(beta, phi), converged = false, it = 0;
    for (; it < 200; it++) {
      const { U, K } = scoreInfo(beta, phi), Ki = invert(K);
      if (!Ki) return refuse(ID, 'rank_deficient');
      const step = Ki.map(row => row.reduce((s, v, k) => s + v * U[k], 0));
      let t = 1, nb, nf, nll;
      for (let h = 0; h < 40; h++, t /= 2) {
        nb = beta.map((v, j) => v + t * step[j]); nf = phi + t * step[p];
        if (nf > 0 && Number.isFinite(nf)) { nll = loglik(nb, nf); if (Number.isFinite(nll) && nll >= ll - 1e-12 * Math.abs(ll)) break; }
        nll = NaN;
      }
      if (!Number.isFinite(nll)) break;
      const small = step.every((s, j) => Math.abs(t * s) <= 1e-10 * (1 + Math.abs(j < p ? beta[j] : phi)));
      beta = nb; phi = nf; ll = nll;
      if (small) { converged = true; break; }
    }
    if (!converged) return refuse(ID, 'not_converged');
    const { K } = scoreInfo(beta, phi), V = invert(K);
    if (!V || V.some((r, j) => !(r[j] > 0))) return refuse(ID, 'rank_deficient');
    const z = dist.normInv((1 + level) / 2);
    const coefficients = ['(intercept)', ...names].map((name, j) => {
      const se = Math.sqrt(V[j][j]), st = beta[j] / se;
      return { name, estimate: beta[j], se, z: st, p: 2 * dist.normSf(Math.abs(st)), interval: [beta[j] - z * se, beta[j] + z * se] };
    });
    const sePhi = Math.sqrt(V[p][p]), e = eta(beta);
    const my = ys.reduce((s, v) => s + v, 0) / n, me = e.reduce((s, v) => s + v, 0) / n;
    let sxy = 0, sxx = 0, syy = 0; for (let i = 0; i < n; i++) { sxy += (ys[i] - my) * (e[i] - me); sxx += (e[i] - me) ** 2; syy += (ys[i] - my) ** 2; }
    return { ok: true, analysis: ID, n, level, coefficients,
      precision: { phi, se: sePhi, interval: [phi * Math.exp(-z * sePhi / phi), phi * Math.exp(z * sePhi / phi)], logPhi: Math.log(phi), seLogPhi: sePhi / phi },
      logLik: ll, aic: -2 * ll + 2 * (p + 1), pseudoR2: sxx > 0 && syy > 0 ? sxy * sxy / (sxx * syy) : 0, iterations: it + 1, covariance: V,
      fitted: e.map(expit), warnings: [] };
  }
  return { betaReg };
}
