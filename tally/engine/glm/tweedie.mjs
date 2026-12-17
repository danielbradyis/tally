// Tally Tweedie GLM (STATS-LIST 8.13): compound Poisson-gamma responses (exact zeros and positive amounts),
// variance phi mu^p with 1 < p < 2, log link. Plain JavaScript on the linear algebra module (pivoted QR
// least squares) and the linear model's design matrix. Written from Jorgensen (1987, 1997), Dunn and
// Smyth (2005) and McCullagh and Nelder (1989); no code from statsmodels or R's statmod/tweedie (statsmodels'
// numbers are used in the tests only: test/tweedie.test.mjs, test/tweedie-refs.json).
//
//   const tw = createTweedie({ la, dist });   // la = await loadLinalg(...), dist = await loadDist()
//   const fit = tw.fit(model, data);          // { ok: true, ... } or { ok: false, reason, ... }; bad input throws TypeError
//
// model: { response, terms, intercept, contrasts, factors } as the linear model, plus
//   power:   the variance power p, a number with 1 < p < 2 (required; p is not estimated here)
//   link:    'log' (the only link; left out means log)
//   offset:  column or array on the log scale · weights: column or array of prior weights (>= 0; statsmodels var_weights)
//   units:   optional column or array naming the experimental unit of each row (e.g. the cage of each larva). Every
//            row used must come from a different unit (names compared as text without surrounding spaces); several
//            rows in one unit are refused with reason 'units-repeated' (rows of one unit are not independent: summarise
//            them to one row per unit, or use a mixed model or GEE). With one row per unit, nUnits = the number of units.
//            Left out: nUnits is null and the fit carries the warning 'assumes_each_value_is_a_separate_unit' (as glm.mjs).
//   control: { maxit = 100, epsilon = 1e-12 }
//   level:   the confidence level of the intervals, a number with 0 < level < 1 (left out means 0.95; job stats-g8-s1, 10 Dec 2026)
//
// Estimation: Fisher scoring (IRLS) on the quasi-likelihood score sum w (y - mu) mu^(1-p) x = 0, which is the
// maximum-likelihood equation for the coefficients whatever the dispersion. Start mu = (y + mean y) / 2; a step is
// halved (up to 30 times) when the deviance is not finite or rises; converged when the relative deviance change is
// at most epsilon and no coefficient moved more than 1e-8 of its standard error. Dispersion phi = Pearson
// chi-squared / residual df (statsmodels scale 'X2', R summary.glm); standard errors from the expected
// information times phi; t tests on the residual df (as R summary.glm for an estimated dispersion; statsmodels
// with use_t=True). Unit deviance 2 [ y^(2-p) / ((1-p)(2-p)) - y mu^(1-p) / (1-p) + mu^(2-p) / (2-p) ]
// (2 mu^(2-p) / (2-p) at y = 0). No likelihood or AIC: the Tweedie density needs a series (Dunn and Smyth 2005)
// that is not built; logLik and aic are null.
// Intervals (job stats-g8-s1, 10 Dec 2026): Wald on the t distribution with the residual df, coefficient +- t quantile x SE,
// the same df as the t tests (McCullagh and Nelder 1989 ch. 9; Dunn and Smyth 2018 sec. 7.2); ci[j] = [lower, upper] on the
// log scale, ciLevel, ciMethod 'wald_t_residual_df'. Checked against statsmodels conf_int with scale='X2' and use_t=True
// (test/tweedie-ci.test.mjs, test/tweedie-ci-refs.json).
// Reasons (codes): 'units-repeated' (with units, rows, message), 'outcome-all-zero', 'aliased' (a column inside the span of the others; drop it), 'no-residual-df',
// 'estimate-at-boundary' (a coefficient runs to minus infinity: some fitted means go to 0, e.g. a group whose
// responses are all 0), 'not-converged', 'no-valid-step'.
import { designMatrix, RANK_TOL } from '../lm/lm.mjs';

const MAX_HALVINGS = 30, STEP_TOL = 1e-8, BOUNDARY = 1e-10;
const bad = (m) => { throw new TypeError('tweedie: ' + m); };

// Unit deviance in a form without cancellation near p = 1 or p = 2 (the textbook form divides by (1-p)(2-p)):
// with r = y / mu, a = 2 - p, b = 1 - p, L = log r:
//   d / 2 = mu^a / b [ expm1(a L) / a - (r - 1) ]   (used for p >= 1.5)
//         = mu^a / a [ r expm1(b L) / b - (r - 1) ]  (used for p < 1.5)
export function tweedieUnitDeviance(y, mu, p) {
  const a = 2 - p, b = 1 - p, ma = Math.pow(mu, a);
  if (y === 0) return 2 * ma / a;
  const r = y / mu, L = Math.log(r);
  const d = p >= 1.5 ? ma / b * (Math.expm1(a * L) / a - (r - 1)) : ma / a * (r * Math.expm1(b * L) / b - (r - 1));
  return Math.max(0, 2 * d);
}

export function createTweedie({ la, dist } = {}) {
  if (!la || typeof la.lstsq !== 'function') bad('createTweedie needs the linear algebra module (loadLinalg)');
  const pT = (t, df) => (dist && df > 0 && Number.isFinite(t) ? dist.tTwoSided(t, df) : NaN);

  function column(spec, data, n, what) {
    if (spec == null) return null;
    const c = typeof spec === 'string' ? data[spec] : spec;
    if (!c || c.length !== n) bad('the ' + what + ' are missing or have the wrong length');
    for (let i = 0; i < n; i++) if (typeof c[i] !== 'number' || !Number.isFinite(c[i])) bad('the ' + what + ' must be finite numbers (row ' + (i + 1) + ')');
    return Array.from(c);
  }

  // Deviance, means and IRLS weights at the linear predictor eta (scaled design S.X).
  function evaluate(S, eta) {
    const { m, y, pw, power } = S, mu = new Array(m), W = new Array(m);
    let dev = 0;
    for (let i = 0; i < m; i++) {
      mu[i] = Math.exp(eta[i]);
      if (!(mu[i] > 0) || !Number.isFinite(mu[i])) return { valid: false };
      W[i] = pw[i] * Math.pow(mu[i], 2 - power);
      dev += pw[i] * tweedieUnitDeviance(y[i], mu[i], power);
    }
    return Number.isFinite(dev) ? { valid: true, eta, mu, W, dev } : { valid: false };
  }

  // IRLS over the columns `cols` of S.X. Returns { ok, converged, beta, cur, xtxInv, iterations, reason }.
  function irls(S, cols) {
    const { m, y, off } = S, q = cols.length;
    const etaOf = (b) => S.X.map((row, i) => off[i] + cols.reduce((s, j, a) => s + row[j] * b[a], 0));
    if (q === 0) { const cur = evaluate(S, off.slice()); return cur.valid ? { ok: true, converged: true, beta: [], cur, xtxInv: [], iterations: 0 } : { ok: false, reason: 'no-valid-step' }; }
    let ybar = 0; for (let i = 0; i < m; i++) ybar += y[i]; ybar /= m;
    let cur = evaluate(S, y.map(v => Math.log((v + ybar) / 2))), beta = null, xtxInv = null, it, converged = false, reason = 'not-converged';
    if (!cur.valid) return { ok: false, reason: 'no-valid-step' };
    for (it = 1; it <= S.maxit; it++) {
      const rows = [], z = [];
      for (let i = 0; i < m; i++) {
        const s = Math.sqrt(cur.W[i]);
        rows.push(cols.map(j => S.X[i][j] * s));
        z.push(s * (cur.eta[i] - off[i] + (y[i] - cur.mu[i]) / cur.mu[i]));
      }
      const r = la.lstsq(rows, z, { tol: RANK_TOL });
      if (r.rank < q) { reason = 'aliased'; break; }
      let cand = r.coefficients, next = evaluate(S, etaOf(cand)), h = 0;
      const worse = (n) => !n.valid || (beta && n.dev - cur.dev > S.epsilon * (Math.abs(cur.dev) + 0.1));
      while (worse(next) && h < MAX_HALVINGS) {
        h++;
        if (beta) { cand = cand.map((v, a) => 0.5 * (v + beta[a])); next = evaluate(S, etaOf(cand)); }
        else { const e = (next.eta || etaOf(cand)).map((v, i) => 0.5 * (v + cur.eta[i])); next = evaluate(S, e); next.eta = e; cand = null; }
      }
      if (!next.valid) { reason = 'no-valid-step'; break; }
      if (cand === null) { cur = next; continue; } // a halved first step on eta: restart the scoring from there
      const step = beta ? Math.max(...cand.map((v, a) => Math.abs(v - beta[a]) / Math.sqrt(Math.max(r.xtxInv[a][a], 1e-300)))) : Infinity;
      const devStill = Math.abs(next.dev - cur.dev) <= S.epsilon * (Math.abs(next.dev) + 0.1);
      beta = cand; cur = next; xtxInv = r.xtxInv;
      if (devStill && step <= STEP_TOL) { converged = true; break; }
      if (devStill && it > 20 && step <= 1e-6) { converged = true; break; } // rounding floor
    }
    if (beta) { // the information at the final means
      const rows = cur.W.map((w, i) => cols.map(j => S.X[i][j] * Math.sqrt(w)));
      const r = la.lstsq(rows, new Array(m).fill(0), { tol: RANK_TOL });
      if (r.rank < q) return { ok: false, reason: 'aliased', iterations: it };
      xtxInv = r.xtxInv;
    }
    return { ok: !!beta, converged, beta, cur, xtxInv, iterations: it, reason };
  }

  function fit(model, data) {
    if (model == null || data == null) bad('a model and data are needed');
    const power = model.power;
    if (typeof power !== 'number' || !Number.isFinite(power) || !(power > 1 && power < 2)) bad('the variance power must be a number between 1 and 2 (both excluded); 1 is Poisson and 2 is gamma, fitted by glm');
    const link = model.link ?? 'log';
    if (link !== 'log') bad('the Tweedie family has the log link only here');
    const level = model.level ?? 0.95;
    if (typeof level !== 'number' || !Number.isFinite(level) || !(level > 0 && level < 1)) bad('the level must be a number between 0 and 1 (both excluded)');
    const d = designMatrix({ response: model.response, terms: model.terms, intercept: model.intercept, contrasts: model.contrasts, factors: model.factors }, data);
    const { n, p, names, assign, terms } = d;
    const w = column(model.weights, data, n, 'weights'), offset = column(model.offset, data, n, 'offset');
    const rowsUsed = [], y = [], pw = [];
    for (let i = 0; i < n; i++) {
      const wi = w ? w[i] : 1, yi = d.y[i];
      if (wi < 0) bad('a weight must be 0 or more (row ' + (i + 1) + ')');
      if (yi < 0) bad('a Tweedie response must be 0 or more (row ' + (i + 1) + ')');
      if (!(wi > 0)) continue;
      rowsUsed.push(i); y.push(yi); pw.push(wi);
    }
    const m = rowsUsed.length;
    if (m === 0) bad('no row has a weight above 0');
    const base = { ok: false, family: 'tweedie', link, power, powerEstimated: false, names, n, nUsed: m };
    let nUnits = null;
    if (model.units != null) {
      const u = typeof model.units === 'string' ? data[model.units] : model.units;
      if (!u || u.length !== n) bad('the units are missing or have the wrong length');
      for (let i = 0; i < n; i++) {
        const v = u[i];
        if (!((typeof v === 'string' && v.trim() !== '') || typeof v === 'boolean' || (typeof v === 'number' && Number.isFinite(v)))) bad('every row needs a unit name (row ' + (i + 1) + ')');
      }
      nUnits = new Set(rowsUsed.map(i => String(u[i]).trim())).size;
      if (nUnits < m) return { ...base, reason: 'units-repeated', units: nUnits, rows: m,
        message: 'The ' + m + ' rows come from only ' + nUnits + ' units, so some rows share a unit and are not independent. Use one row per unit (for example its mean), or a model for repeated measures.' };
    }
    if (y.every(v => v === 0)) return { ...base, reason: 'outcome-all-zero' };
    const scale = new Array(p).fill(0);
    for (const i of rowsUsed) for (let j = 0; j < p; j++) scale[j] += d.X[i][j] * d.X[i][j];
    for (let j = 0; j < p; j++) scale[j] = scale[j] > 0 ? Math.sqrt(scale[j]) : 1;
    const X = rowsUsed.map(i => d.X[i].map((v, j) => v / scale[j]));
    if (la.qr(X, { tol: RANK_TOL }).rank < p) return { ...base, reason: 'aliased' };
    if (m - p <= 0) return { ...base, reason: 'no-residual-df' };
    const control = model.control || {};
    const S = { m, y, pw, power, X, off: rowsUsed.map(i => (offset ? offset[i] : 0)),
      maxit: control.maxit > 0 ? Math.floor(control.maxit) : 100, epsilon: control.epsilon > 0 ? control.epsilon : 1e-12 };
    const cols = Array.from({ length: p }, (_, j) => j);
    const f = irls(S, cols);
    const cur = f.cur;
    // a coefficient running to minus infinity: some means collapse towards 0 while others stay put
    // (a small mean beside a large one is not that by itself: responses from 0 to 4e10 on a steep line have a finite
    // estimate). The rows with y = 0 and a mean below 1e-10 of the largest are tried once more: at a boundary one
    // more scoring step still lowers their linear predictor by about 1 (the working response of a zero is eta - 1 and
    // nothing holds it back); at a finite estimate the step is 0.
    if (f.ok && cur) {
      let mx = -Infinity; for (const v of cur.mu) if (v > mx) mx = v;
      const low = []; cur.mu.forEach((v, i) => { if (v < BOUNDARY * mx && y[i] === 0) low.push(i); });
      if (low.length) {
        const rows = [], z = [];
        for (let i = 0; i < m; i++) { const sq = Math.sqrt(cur.W[i]); rows.push(cols.map(j => S.X[i][j] * sq)); z.push(sq * (cur.eta[i] - S.off[i] + (y[i] - cur.mu[i]) / cur.mu[i])); }
        const r = la.lstsq(rows, z, { tol: RANK_TOL });
        const still = r.rank === p && low.every(i => { const e = S.off[i] + cols.reduce((t, j, a) => t + S.X[i][j] * r.coefficients[a], 0); return Math.abs(e - cur.eta[i]) < 0.5; });
        if (!still) return { ...base, reason: 'estimate-at-boundary', iterations: f.iterations };
      }
    }
    if (!f.ok || !f.converged) return { ...base, reason: f.reason || 'not-converged', iterations: f.iterations };

    const dfResidual = m - p;
    let pearson = 0;
    for (let i = 0; i < m; i++) pearson += pw[i] * (y[i] - cur.mu[i]) ** 2 / Math.pow(cur.mu[i], power);
    const dispersion = pearson / dfResidual;
    const coefficients = f.beta.map((b, j) => b / scale[j]);
    const unscaledCov = f.xtxInv.map((row, a) => row.map((v, b) => v / (scale[a] * scale[b])));
    const cov = unscaledCov.map(row => row.map(v => dispersion * v));
    const se = cov.map((row, j) => Math.sqrt(row[j]));
    const statistic = coefficients.map((b, j) => b / se[j]);
    const pValues = statistic.map(t => pT(t, dfResidual));
    const crit = dist && dist.tInv && dfResidual > 0 ? dist.tInv((1 + level) / 2, dfResidual) : NaN;
    const ci = coefficients.map((b, j) => (Number.isFinite(crit) && Number.isFinite(se[j]) ? [b - crit * se[j], b + crit * se[j]] : null));
    // null deviance: the intercept alone with the offset (or the offset alone without an intercept)
    const i0 = assign.indexOf(-1);
    const nul = irls(S, i0 >= 0 ? [i0] : []);
    const nullDeviance = nul.ok && nul.converged ? nul.cur.dev : NaN;
    const etaAll = d.X.map((row, i) => (offset ? offset[i] : 0) + row.reduce((s, x, j) => s + x * coefficients[j], 0));
    const fitted = etaAll.map(Math.exp);
    const res = { deviance: new Array(n).fill(NaN), pearson: new Array(n).fill(NaN), response: new Array(n).fill(NaN) };
    rowsUsed.forEach((i, a) => {
      const r = y[a] - cur.mu[a];
      res.response[i] = r;
      res.pearson[i] = r * Math.sqrt(pw[a] / Math.pow(cur.mu[a], power));
      res.deviance[i] = Math.sign(r) * Math.sqrt(Math.max(0, pw[a] * tweedieUnitDeviance(y[a], cur.mu[a], power)));
    });
    return {
      ok: true, family: 'tweedie', link, power, powerEstimated: false, names, assign, terms: terms.map(t => ({ label: t.label, columns: t.columns })), factors: d.factors,
      n, nUsed: m, nUnits, p, rank: p, dfResidual, dfNull: m - (i0 >= 0 ? 1 : 0), coefficients, se, statistic, statisticType: 't', pValues,
      ci, ciLevel: level, ciQuantile: crit, ciMethod: 'wald_t_residual_df',
      cov, unscaledCov, dispersion, dispersionEstimated: true, deviance: cur.dev, nullDeviance, pearsonChi2: pearson,
      logLik: null, aic: null, validated: 'reference', iterations: f.iterations, converged: true,
      fitted, linearPredictor: etaAll, residuals: res, usedRows: rowsUsed, zeros: y.filter(v => v === 0).length, warnings: nUnits === null ? ['assumes_each_value_is_a_separate_unit'] : [],
      coef(name) { const j = names.indexOf(name); if (j < 0) bad('no coefficient named "' + name + '"'); return coefficients[j]; },
    };
  }

  return { fit };
}
