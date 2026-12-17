// Tally GLM core (TA-E-4; catalogue step 8). Plain JavaScript on the linear algebra module
// (pivoted QR, Cholesky), the linear model's design matrix and the distributions adapter.
// Written from the formulas in McCullagh and Nelder (1989), Agresti (2013), Firth (1993),
// Heinze and Schemper (2002), Albert and Anderson (1984) and Venzon and Moolgavkar (1988);
// no code from R, MASS, logistf or statsmodels (their numbers are used in the tests only).
//
//   const glm = createGlm({ la, dist });           // la = await loadLinalg(...), dist = await loadDist()
//   const fit = glm.fit(model, data);              // { ok: true, ... } or { ok: false, reason, ... }
//   glm.profile(fit, { level, which })             // profile-likelihood limits and likelihood-ratio tests
//   glm.compare(small, big)                        // likelihood-ratio (or F) test of nested fits
//   glm.wald(fit, rows)                            // joint Wald test of rows of weights on the coefficients
//   glm.predict(fit, newdata, { level, offset })   // predictions for new rows: link and response scale, SEs, intervals
//   glm.hosmerLemeshow(fit, { g })                 // Hosmer-Lemeshow goodness of fit of a binary logistic fit (deciles of risk)
//   glm.anova(fit, { type: 2 | 3, test: 'LR' | 'Wald' }) // type II or III table per term (car::Anova semantics)
//   glm.robust(fit, { type: 'HC0' | 'HC1' | 'HC2' | 'HC3' }) // sandwich covariance (as R sandwich::vcovHC)
//
// model: { response, terms, intercept, contrasts, factors } as the linear model, plus
//   family: 'binomial' | 'poisson' | 'gamma' | 'inverseGaussian' | 'negativeBinomial'
//   link:   binomial logit (default), probit, cloglog · poisson log · gamma log (default), inverse ·
//           inverseGaussian inverseSquared (default), log · negativeBinomial log
//   trials: column or array (binomial: the response then holds the number of successes)
//   offset: column or array, on the link scale · weights: column or array of prior weights (>= 0)
//   dispersion: 'estimate' for quasi-binomial and quasi-Poisson (Pearson chi-squared / residual df,
//           t and F reference); gamma and inverse Gaussian always estimate it
//   dispersionFloor: a number; with dispersion 'estimate' on a quasi family the dispersion used is the larger of
//           the Pearson estimate and this (1 = never narrower than the plain binomial or Poisson fit). The fit
//           then carries dispersionFloor, dispersionUnfloored and dispersionFloored (true when the floor acted)
//   theta:  a number fixes the negative binomial theta; otherwise it is found by maximum likelihood. With theta given the
//           dispersion is estimated and the tests are t (R summary.glm on MASS::negative.binomial(theta)); dispersion: 'fixed'
//           keeps dispersion 1 and z (MASS::glm.nb's convention)
//   firth:  true for Firth's penalised likelihood (binomial logit and Poisson log)
//   onSeparation: 'firth' or 'refuse' (the default when left out). The sealed plan's step for a
//           separated binomial fit (decision of 19 November 2026, pipeline/tally-v1/QUESTIONS.md):
//           every new logistic plan writes SEPARATION_PLAN_DEFAULT ('firth') and the user may remove
//           it before sealing. With 'firth', a binomial logit fit that the maximum-likelihood fit
//           finds separated is refitted with Firth's penalty and returned with
//           method 'firth' and fallback { from: 'ml', trigger: 'separation', kind, alone, terms,
//           planned: true }, plus the warning 'firth-fitted-toward-half' (fitted probabilities are
//           pulled towards 0.5: Puhr et al. 2017; report the odds ratios and profile limits, not
//           predictions). Otherwise the fit is refused with reason 'separation' and fallback
//           'none-planned', or 'not-available' for probit and cloglog (no Firth is built for them,
//           and switching the link would change what is estimated). Never a silent switch.
//   units:  optional column or array naming the experimental unit of each row (e.g. the cage of each larva). Every
//           row used must come from a different unit (names compared as text without surrounding spaces; a row
//           with weight 0 or 0 trials is not used and does not count). Several rows in one unit are refused with
//           reason 'units-repeated' (rows of one unit are not independent, so the standard errors of a GLM would be
//           too small: summarise them to one row per unit, or use GEE, engine/gee/gee.mjs, which takes the unit as
//           its cluster). With one row per unit the fit is the same as without units and nUnits = the number of
//           units. Left out: nUnits is null and the fit carries the warning 'assumes_each_value_is_a_separate_unit'
//           (the code of lm/namedposthoc.mjs). A row without a unit name (empty, null, NaN) throws, as other bad input.
//   control: { maxit = 100, epsilon = 1e-10 }
//
// Convergence (documented): iteratively reweighted least squares from mu-start values; a step is
// halved (up to 30 times) when it leaves the family's valid region or raises the (penalised)
// deviance; the fit has converged when the relative change of the deviance is at most epsilon
// (|dev - old| <= epsilon (|dev| + 0.1)) and no coefficient moved more than 1e-8 of its standard
// error (or the deviance has been still for twenty iterations with every step below 1e-6 of a
// standard error: the rounding floor); at most maxit iterations (five times that under Firth,
// whose refits with one coefficient held converge slowly; a fit whose deviance is already still
// may run on to ten times the limit). Where the link is not the canonical one, Fisher scoring can
// creep, so from the third iteration the step is a Newton step on the observed information
// (falling back to the Fisher step when that matrix is not positive definite or the step does not
// lower the deviance). Standard errors always come from the expected information.
// `warnings` (codes): 'non-integer-response' when a count or a number of successes is not whole;
// 'assumes_each_value_is_a_separate_unit' when no units are given.
// Reasons (codes, never words): 'units-repeated' (with units, rows, instead: 'gee', message), 'outcome-constant', 'separation', 'estimate-at-boundary',
// 'not-converged', 'no-valid-step', 'rank-lost', 'no-overdispersion', 'no-residual-df'.
import { designMatrix, RANK_TOL } from '../lm/lm.mjs';

const INTERCEPT = '(Intercept)';
const MAX_HALVINGS = 30, STEP_TOL = 1e-8, IRLS_RANK_TOL = 1e-13, CERT_TOL = 1e-6, ROW_TOL = 1e-9;
const bad = (m) => { throw new TypeError('glm: ' + m); };

// ---- special functions (Stirling series with upward recurrence; Abramowitz and Stegun 6.1.41, 6.3.18, 6.4.12)
export function lgamma(x) {
  if (!(x > 0)) return NaN;
  let shift = 0;
  while (x < 15) { shift += Math.log(x); x += 1; }
  const r = 1 / (x * x);
  const s = (1 / 12 - r * (1 / 360 - r * (1 / 1260 - r * (1 / 1680 - r * (1 / 1188 - r * (691 / 360360 - r / 156)))))) / x;
  return (x - 0.5) * Math.log(x) - x + 0.9189385332046727 + s - shift;
}
export function digamma(x) {
  if (!(x > 0)) return NaN;
  let shift = 0;
  while (x < 15) { shift += 1 / x; x += 1; }
  const r = 1 / (x * x);
  return Math.log(x) - 0.5 / x - r * (1 / 12 - r * (1 / 120 - r * (1 / 252 - r * (1 / 240 - r * (1 / 132 - r * (691 / 32760 - r / 12)))))) - shift;
}
export function trigamma(x) {
  if (!(x > 0)) return NaN;
  let shift = 0;
  while (x < 15) { shift += 1 / (x * x); x += 1; }
  const r = 1 / (x * x);
  return 1 / x + r / 2 + (r / x) * (1 / 6 - r * (1 / 30 - r * (1 / 42 - r * (1 / 30 - r * (5 / 66 - r * (691 / 2730 - r * 7 / 6)))))) + shift;
}
const isCount = (y) => Number.isInteger(y) && y >= 0 && y <= 400;
// Differences in y + theta against theta; exact sums for whole y, so a large theta loses nothing.
function dLgamma(y, th) { if (!isCount(y)) return lgamma(y + th) - lgamma(th); let s = 0; for (let k = 0; k < y; k++) s += Math.log(th + k); return s; }
function dDigamma(y, th) { if (!isCount(y)) return digamma(y + th) - digamma(th); let s = 0; for (let k = 0; k < y; k++) s += 1 / (th + k); return s; }
function dTrigamma(y, th) { if (!isCount(y)) return trigamma(y + th) - trigamma(th); let s = 0; for (let k = 0; k < y; k++) s -= 1 / ((th + k) * (th + k)); return s; }
const xlogy = (x, y) => (x === 0 ? 0 : x * Math.log(y));

// ---- links: mu(eta), dmu(eta) = d mu / d eta, link(mu); binomial links also om(eta) = 1 - mu, kept accurate
function makeLinks(dist) {
  const expit = (e) => (e >= 0 ? 1 / (1 + Math.exp(-e)) : Math.exp(e) / (1 + Math.exp(e)));
  return {
    logit: { mu: expit, om: (e) => expit(-e), dmu: (e) => expit(e) * expit(-e), link: (m) => Math.log(m / (1 - m)), canonical: 'binomial' },
    probit: {
      mu: (e) => dist.normSf(-e), om: (e) => dist.normSf(e),
      dmu: (e) => Math.exp(-0.5 * e * e) * 0.3989422804014327, link: (m) => dist.normInv(m),
      d2mu: (e) => -e * Math.exp(-0.5 * e * e) * 0.3989422804014327,
    },
    // As R's binomial("cloglog"): the mean is kept inside (eps, 1 - eps) and d mu / d eta at eps or above, so a row
    // whose mean rounds to 1 (exp(-exp(eta)) underflows) keeps a variance above 0 and a Pearson residual, not 0 / 0.
    cloglog: {
      mu: (e) => Math.max(Math.min(-Math.expm1(-Math.exp(e)), 1 - Number.EPSILON), Number.EPSILON), om: (e) => Math.max(Math.min(Math.exp(-Math.exp(e)), 1 - Number.EPSILON), Number.EPSILON),
      dmu: (e) => { const t = Math.exp(e); return Math.max(t === Infinity ? 0 : t * Math.exp(-t), Number.EPSILON); }, link: (m) => Math.log(-Math.log1p(-m)),
      d2mu: (e) => { const t = Math.exp(e); return t === Infinity ? 0 : t * Math.exp(-t) * (1 - t); },
    },
    log: { mu: Math.exp, dmu: Math.exp, d2mu: Math.exp, link: Math.log, canonical: 'poisson' },
    inverse: { mu: (e) => 1 / e, dmu: (e) => -1 / (e * e), d2mu: (e) => 2 / (e * e * e), link: (m) => 1 / m, positiveEta: true, canonical: 'gamma' },
    inverseSquared: { mu: (e) => 1 / Math.sqrt(e), dmu: (e) => -0.5 / (e * Math.sqrt(e)), link: (m) => 1 / (m * m), positiveEta: true, canonical: 'inverseGaussian' },
  };
}

// ---- families: variance, unit deviance, start value, log-likelihood of one row (prior weight w, dispersion phi)
const FAMILIES = {
  binomial: {
    links: ['logit', 'probit', 'cloglog'], fixed: true, firthAdj: (mu) => 0.5 - mu,
    variance: (mu, om) => mu * om, dvar: (mu, om) => om - mu,
    dev: (y, mu, om) => 2 * (xlogy(y, y / mu) + xlogy(1 - y, (1 - y) / om)),
    start: (y, w) => (w * y + 0.5) / (w + 1),
    // sign of an allowed move of eta that never lowers the likelihood: +1 up, -1 down, 0 neither
    recession: (y) => (y === 0 ? -1 : y === 1 ? 1 : 0),
  },
  poisson: {
    links: ['log'], fixed: true, firthAdj: () => 0.5,
    variance: (mu) => mu, dvar: () => 1,
    dev: (y, mu) => 2 * (xlogy(y, y / mu) - (y - mu)),
    start: (y) => y + 0.1,
    recession: (y) => (y === 0 ? -1 : 0),
    loglik: (y, mu, w) => w * (xlogy(y, mu) - mu - lgamma(y + 1)),
  },
  gamma: {
    links: ['log', 'inverse'], fixed: false,
    variance: (mu) => mu * mu, dvar: (mu) => 2 * mu,
    dev: (y, mu) => 2 * ((y - mu) / mu - Math.log(y / mu)),
    start: (y) => y,
    loglik: (y, mu, w, phi) => { const a = w / phi; return a * Math.log(a * y / mu) - a * y / mu - Math.log(y) - lgamma(a); },
  },
  inverseGaussian: {
    links: ['inverseSquared', 'log'], fixed: false,
    variance: (mu) => mu * mu * mu, dvar: (mu) => 3 * mu * mu,
    dev: (y, mu) => (y - mu) * (y - mu) / (y * mu * mu),
    start: (y) => y,
    loglik: (y, mu, w, phi) => 0.5 * Math.log(w / (2 * Math.PI * phi * y * y * y)) - w * (y - mu) * (y - mu) / (2 * phi * y * mu * mu),
  },
  negativeBinomial: {
    links: ['log'], fixed: true,
    variance: (mu, om, th) => mu + mu * mu / th, dvar: (mu, om, th) => 1 + 2 * mu / th,
    dev: (y, mu, om, th) => 2 * (xlogy(y, y / mu) - (y + th) * Math.log((y + th) / (mu + th))),
    start: (y) => y + 0.1,
    recession: (y) => (y === 0 ? -1 : 0),
  },
};
// th log(th / (th + mu)) is written as -th log1p(mu / th): the two logs apart cancel to about 1e-6 at a theta near 1e8.
const nbLoglik = (y, mu, w, th) => w * (dLgamma(y, th) - lgamma(y + 1) - th * Math.log1p(mu / th) + xlogy(y, mu) - y * Math.log(th + mu));

// Brent's root finder on a bracket [a, b] with f(a) f(b) <= 0 (Brent 1973, section 4).
function brent(f, a, b, fa, fb, tol) {
  let c = a, fc = fa, d = b - a, e = d;
  for (let it = 0; it < 200; it++) {
    if ((fb > 0) === (fc > 0)) { c = a; fc = fa; d = b - a; e = d; }
    if (Math.abs(fc) < Math.abs(fb)) { a = b; b = c; c = a; fa = fb; fb = fc; fc = fa; }
    const tol1 = 2 * Number.EPSILON * Math.abs(b) + 0.5 * tol, xm = 0.5 * (c - b);
    if (Math.abs(xm) <= tol1 || fb === 0) return b;
    if (Math.abs(e) >= tol1 && Math.abs(fa) > Math.abs(fb)) {
      const s = fb / fa;
      let p, q;
      if (a === c) { p = 2 * xm * s; q = 1 - s; } else {
        const qq = fa / fc, r = fb / fc;
        p = s * (2 * xm * qq * (qq - r) - (b - a) * (r - 1)); q = (qq - 1) * (r - 1) * (s - 1);
      }
      if (p > 0) q = -q; else p = -p;
      if (2 * p < Math.min(3 * xm * q - Math.abs(tol1 * q), Math.abs(e * q))) { e = d; d = p / q; } else { d = xm; e = d; }
    } else { d = xm; e = d; }
    a = b; fa = fb;
    b += Math.abs(d) > tol1 ? d : (xm > 0 ? tol1 : -tol1);
    fb = f(b);
  }
  return b;
}

// What every new logistic plan seals unless the user removes it (decision of 19 November 2026).
// Hosmer-Lemeshow goodness of fit (Hosmer and Lemeshow 1980; Applied Logistic Regression, 3rd ed.,
// section 5.2.2) of fitted risks p against 0/1 outcomes y, in g groups by quantiles of risk.
// Grouping as R's ResourceSelection::hoslem.test and generalhoslem::logitgof: the breaks are the
// distinct values of the quantiles (R's type 7) of p at 0, 1/g, ..., 1; a row belongs to the interval
// (lower, upper] that holds its risk, the first interval also holding its lower end. Equal risks
// therefore always share a group, so groups can be unequal, and repeated breaks leave fewer groups.
//   C = sum over groups and both outcomes of (observed - expected)^2 / expected, expected from the
//   unrounded risks; referred to chi-squared on (groups - 2) degrees of freedom.
// df uses the number of groups actually formed, each with at least one row (REFS-NOTES.md, batch 2).
// Returns { statistic, df, p, groups, requested, breaks, table: [{ lower, upper, n, observed0,
// observed1, expected0, expected1 }], warnings } ('fewer-groups' when ties left fewer than g).
// chi2Sf(x, df): the upper tail of chi-squared. Throws a TypeError on input that cannot be tested; its
// `code` (hl_...) says why, for a caller that turns it into a refusal.
const hlBad = (code, m) => { const e = new TypeError('glm: ' + m); e.code = code; throw e; };
export function hosmerLemeshowTest(y, p, g = 10, chi2Sf = null) {
  if (!Array.isArray(y) || !Array.isArray(p) || y.length !== p.length) hlBad('hl_bad_input', 'Hosmer-Lemeshow needs an outcome and a fitted risk for every row');
  if (!(Number.isInteger(g) && g >= 3 && g <= 1000)) hlBad('hl_bad_groups', 'Hosmer-Lemeshow: the number of groups must be a whole number from 3 to 1000');
  const n = y.length;
  let ones = 0;
  for (let i = 0; i < n; i++) {
    if (y[i] !== 0 && y[i] !== 1) hlBad('hl_outcome_not_0_1', 'Hosmer-Lemeshow needs outcomes of 0 or 1, one row per subject (row ' + (i + 1) + ')');
    if (!(typeof p[i] === 'number' && p[i] >= 0 && p[i] <= 1)) hlBad('hl_bad_risk', 'Hosmer-Lemeshow: a fitted risk must lie between 0 and 1 (row ' + (i + 1) + ')');
    ones += y[i];
  }
  if (n < g) hlBad('hl_too_few_rows', 'Hosmer-Lemeshow: too few rows (' + n + ') for ' + g + ' groups');
  if (ones === 0 || ones === n) hlBad('hl_one_outcome_only', 'Hosmer-Lemeshow: every outcome is the same, so there is nothing to test');
  const x = p.slice().sort((a, b) => a - b), breaks = [];
  for (let k = 0; k <= g; k++) {
    // R: probs = seq(0, 1, 1/g) = k (1/g); index = 1 + (n - 1) probs; interpolated only between two different values
    const index = k === g ? n : 1 + (n - 1) * (k * (1 / g)), lo = Math.floor(index), hi = Math.ceil(index);
    let q = x[lo - 1];
    if (index > lo && x[hi - 1] !== q) { const h = index - lo; q = (1 - h) * q + h * x[hi - 1]; }
    if (!breaks.length || q !== breaks[breaks.length - 1]) breaks.push(q);
  }
  if (breaks.length < 2) hlBad('hl_fewer_than_3_groups', 'Hosmer-Lemeshow: the fitted risks form fewer than 3 groups (1), so the test has no degrees of freedom');   // every risk the same
  const all = [];
  for (let j = 0; j + 1 < breaks.length; j++) all.push({ lower: breaks[j], upper: breaks[j + 1], n: 0, observed0: 0, observed1: 0, expected0: 0, expected1: 0 });
  for (let i = 0; i < n; i++) {
    // the interval (lower, upper] holding p[i]: the first break at or above it (binary search), the lowest value in group 1
    let a = 1, b = all.length;
    while (a < b) { const m = (a + b) >> 1; if (breaks[m] >= p[i]) b = m; else a = m + 1; }
    const t = all[a - 1];
    t.n += 1; t.observed1 += y[i]; t.observed0 += 1 - y[i]; t.expected1 += p[i]; t.expected0 += 1 - p[i];
  }
  // A break interpolated between two blocks of tied risks can leave an interval with no row (the R
  // packages then give NaN, 0/0). An interval with no row is not a group: it is left out.
  const table = all.filter(t => t.n > 0), G = table.length;
  if (G < 3) hlBad('hl_fewer_than_3_groups', 'Hosmer-Lemeshow: the fitted risks form fewer than 3 groups (' + G + '), so the test has no degrees of freedom');
  let statistic = 0;
  for (const t of table) {
    if (!(t.expected0 > 0) || !(t.expected1 > 0)) hlBad('hl_expected_zero', 'Hosmer-Lemeshow: a group has an expected count of 0 (fitted risks of exactly 0 or 1)');
    statistic += (t.observed0 - t.expected0) ** 2 / t.expected0 + (t.observed1 - t.expected1) ** 2 / t.expected1;
  }
  const df = G - 2;
  return { statistic, df, p: typeof chi2Sf === 'function' ? chi2Sf(statistic, df) : NaN, groups: G, requested: g, breaks, table, warnings: G < g ? ['fewer-groups'] : [] };
}

export const SEPARATION_PLAN_DEFAULT = 'firth';

export function createGlm({ la, dist } = {}) {
  if (!la || typeof la.lstsq !== 'function') bad('createGlm needs the linear algebra module (loadLinalg)');
  const LINKS = makeLinks(dist);
  const state = new WeakMap(); // fit -> the prepared problem and the fitted pieces
  const pNorm = (z) => (dist && Number.isFinite(z) ? 2 * dist.normSf(Math.abs(z)) : NaN);
  const pT = (t, df) => (dist && df > 0 && Number.isFinite(t) ? dist.tTwoSided(t, df) : NaN);
  const dot = (row, cols, b) => { let s = 0; for (let a = 0; a < cols.length; a++) s += row[cols[a]] * b[a]; return s; };

  // Columns to keep, left to right: a column inside the span of the kept ones before it is aliased.
  function keepLeftmost(Xs, p) {
    const q = la.qr(Xs, { tol: RANK_TOL });
    if (q.rank === p) return Array.from({ length: p }, (_, j) => j);
    const k = q.R.length, pos = new Array(p);
    q.pivot.forEach((orig, at) => { pos[orig] = at; });
    const basis = [], kept = [];
    for (let j = 0; j < p; j++) {
      const v = Array.from({ length: k }, (_, i) => q.R[i][pos[j]]);
      for (let pass = 0; pass < 2; pass++) for (const b of basis) { let s = 0; for (let i = 0; i < k; i++) s += v[i] * b[i]; for (let i = 0; i < k; i++) v[i] -= s * b[i]; }
      const len = Math.sqrt(v.reduce((s, x) => s + x * x, 0));
      if (len > RANK_TOL) { basis.push(v.map(x => x / len)); kept.push(j); }
    }
    return kept;
  }

  // mu, deviance and working weights at a linear predictor; for Firth also the hat values and the
  // penalty. `valid` is false when a mean leaves the family's region or the deviance is not finite.
  function evaluate(S, eta, theta) {
    const { fam, lk, y, pw, m } = S;
    const mu = new Array(m), om = new Array(m), W = new Array(m), dmu = new Array(m);
    let dev = 0, valid = true;
    for (let i = 0; i < m; i++) {
      const e = eta[i];
      if (!Number.isFinite(e) || (lk.positiveEta && !(e > 0))) { valid = false; break; }
      mu[i] = lk.mu(e); om[i] = lk.om ? lk.om(e) : NaN; dmu[i] = lk.dmu(e);
      if (!Number.isFinite(mu[i]) || (S.family !== 'binomial' && !(mu[i] > 0))) { valid = false; break; }
      const v = fam.variance(mu[i], om[i], theta);
      W[i] = v > 0 && Number.isFinite(v) ? pw[i] * dmu[i] * dmu[i] / v : 0;
      if (!Number.isFinite(W[i])) W[i] = 0;
      // a mean that has reached 0 or 1 in floating point adds its limit: 0 when it equals the outcome
      const di = S.family === 'binomial' && ((y[i] === 0 && mu[i] === 0) || (y[i] === 1 && om[i] === 0)) ? 0 : fam.dev(y[i], mu[i], om[i], theta);
      dev += pw[i] * di;
    }
    if (!valid || !Number.isFinite(dev)) return { valid: false };
    const out = { valid: true, eta, mu, om, W, dmu, dev, objective: dev };
    if (S.firth) {
      const rows = [], at = [];
      for (let i = 0; i < m; i++) if (W[i] > 0) { const s = Math.sqrt(W[i]); rows.push(S.X[i].map(x => x * s)); at.push(i); }
      if (rows.length < S.pk) return { valid: false };
      const r = la.lstsq(rows, new Array(rows.length).fill(0), { tol: IRLS_RANK_TOL });
      if (r.rank < S.pk) return { valid: false };
      let logDet = 0;
      for (let j = 0; j < S.pk; j++) logDet += 2 * Math.log(Math.abs(r.R[j][j]));
      const h = new Array(m).fill(0);
      rows.forEach((row, a) => { let s = 0; for (let j = 0; j < S.pk; j++) { let t = 0; for (let k = 0; k < S.pk; k++) t += r.xtxInv[j][k] * row[k]; s += row[j] * t; } h[at[a]] = s; });
      out.h = h; out.logDet = logDet; out.objective = dev - logDet;
    }
    return out;
  }

  // A Newton step on the observed information (McCullagh and Nelder 1989, section 2.5: the second
  // derivative of a row's log-likelihood in eta is -w [mu'^2 / V - (y - mu)(mu'' V - mu'^2 V') / V^2]).
  // Returns the new coefficients, or null when the matrix is not positive definite or not finite.
  function newtonStep(S, cols, cur, theta, beta) {
    const q = cols.length, G = Array.from({ length: q }, () => new Array(q).fill(0)), g = new Array(q).fill(0);
    for (let i = 0; i < S.m; i++) {
      const mu = cur.mu[i], om = cur.om[i], d1 = cur.dmu[i], v = S.fam.variance(mu, om, theta);
      if (!(v > 0) || !Number.isFinite(v)) continue;
      // ratios to V first, so a variance near the smallest double does not overflow its square; a row
      // saturated past that point adds nothing and is left out
      const r = S.y[i] - mu, a1 = d1 / v, a2 = S.lk.d2mu(cur.eta[i]) / v;
      const w = S.pw[i] * (d1 * a1 - r * (a2 - a1 * a1 * S.fam.dvar(mu, om, theta))), s = S.pw[i] * r * a1;
      if (!Number.isFinite(w) || !Number.isFinite(s)) continue;
      const x = S.X[i];
      for (let a = 0; a < q; a++) { const xa = x[cols[a]]; g[a] += s * xa; for (let b = 0; b <= a; b++) G[a][b] += w * xa * x[cols[b]]; }
    }
    for (let a = 0; a < q; a++) for (let b = 0; b < a; b++) G[b][a] = G[a][b];
    let ch;
    try { ch = la.cholesky(G); } catch (e) { return null; }
    if (!ch.ok) return null;
    const u = new Array(q).fill(0), d = new Array(q).fill(0);
    for (let k = 0; k < q; k++) { let t = g[k]; for (let j = 0; j < k; j++) t -= ch.L[k][j] * u[j]; u[k] = t / ch.L[k][k]; }
    for (let k = q - 1; k >= 0; k--) { let t = u[k]; for (let j = k + 1; j < q; j++) t -= ch.L[j][k] * d[j]; d[k] = t / ch.L[k][k]; }
    const out = beta.map((b, a) => b + d[a]);
    return out.every(Number.isFinite) ? out : null;
  }

  // Iteratively reweighted least squares over the columns `cols` of S.X (unit-length columns),
  // with `extra` added to the offset. Returns the coefficients on the scaled columns and the state.
  function irls(S, cols, { extra = null, start = null, theta = S.theta } = {}) {
    const { m, y, pw, fam, lk } = S, q = cols.length;
    const off = extra ? S.off.map((o, i) => o + extra[i]) : S.off;
    const etaOf = (b) => S.X.map((row, i) => off[i] + dot(row, cols, b));
    let beta = null, cur, prevBeta = null, lastStep = null;
    if (start) { beta = start.slice(); cur = evaluate(S, etaOf(beta), theta); if (!cur.valid) beta = null; }
    if (!beta) {
      const eta0 = y.map((v, i) => lk.link(fam.start(v, pw[i])));
      cur = evaluate(S, eta0, theta);
      if (!cur.valid) return { ok: false, reason: 'no-valid-step', iterations: 0 };
    }
    if (q === 0) { cur = evaluate(S, off, theta); return cur.valid ? { ok: true, converged: true, beta: [], cur, iterations: 0, xtxInv: [] } : { ok: false, reason: 'no-valid-step', iterations: 0 }; }
    let still = 0, converged = false, reason = 'not-converged', it = 0, xtxInv = null;
    const maxit = S.firth ? 5 * S.maxit : S.maxit;
    for (it = 1; it <= maxit || (still > 0 && it <= 10 * maxit); it++) {
      const rows = [], z = [];
      for (let i = 0; i < m; i++) {
        if (!(cur.W[i] > 0)) continue;
        const s = Math.sqrt(cur.W[i]);
        let num = pw[i] * (y[i] - cur.mu[i]) * cur.dmu[i] / fam.variance(cur.mu[i], cur.om[i], theta); // score part of the row
        if (S.firth) num += cur.h[i] * fam.firthAdj(cur.mu[i]);
        rows.push(cols.map(j => S.X[i][j] * s));
        z.push(s * (cur.eta[i] - off[i] + num / cur.W[i]));
      }
      if (rows.length < q) { reason = 'rank-lost'; break; }
      let r;
      try { r = la.lstsq(rows, z, { tol: IRLS_RANK_TOL }); } catch (e) { reason = 'rank-lost'; break; }
      if (r.rank < q) { reason = 'rank-lost'; break; }
      let cand = r.coefficients, next = null, halvings = 0, etaStep = false, etaTry = null;
      const worse = (n) => !n.valid || (beta && n.objective - cur.objective > S.epsilon * (Math.abs(cur.objective) + 0.1));
      if (S.newton && beta && it > 2) { // observed-information step; kept only if it does not raise the deviance
        let c2 = newtonStep(S, cols, cur, theta, beta), n2 = c2 && evaluate(S, etaOf(c2), theta);
        for (let h = 0; c2 && worse(n2) && h < 8; h++) { c2 = c2.map((v, a) => 0.5 * (v + beta[a])); n2 = evaluate(S, etaOf(c2), theta); }
        if (c2 && !worse(n2)) { cand = c2; next = n2; }
      }
      if (!next) next = evaluate(S, etaOf(cand), theta);
      while (worse(next) && halvings < MAX_HALVINGS) {
        halvings++;
        if (beta) { cand = cand.map((v, a) => 0.5 * (v + beta[a])); next = evaluate(S, etaOf(cand), theta); } else {
          // no coefficients yet (first step from the start values): halve on the linear predictor
          // `next` can be { valid: false } with no eta (overflow, a mean of 0): keep the last tried linear predictor ourselves
          etaTry = (etaTry || etaOf(cand)).map((v, i) => 0.5 * (v + cur.eta[i]));
          etaStep = true; next = evaluate(S, etaTry, theta);
        }
      }
      if (!next.valid) { reason = 'no-valid-step'; break; }
      if (worse(next)) { // thirty halvings could not lower the deviance: the step is zero to working accuracy
        if (beta) { converged = true; xtxInv = r.xtxInv; }
        break;
      }
      const devOld = cur.objective;
      if (etaStep) { cur = next; continue; } // the linear predictor is not X b yet: no convergence test
      lastStep = beta ? cand.map((v, a) => v - beta[a]) : null;
      prevBeta = beta; beta = cand; cur = next; xtxInv = r.xtxInv;
      if (!prevBeta) continue;
      const devStill = Math.abs(cur.objective - devOld) <= S.epsilon * (Math.abs(cur.objective) + 0.1);
      still = devStill ? still + 1 : 0;
      let maxStep = 0;
      for (let a = 0; a < q; a++) maxStep = Math.max(maxStep, Math.abs(lastStep[a]) / Math.sqrt(r.xtxInv[a][a]));
      if (devStill && (maxStep <= STEP_TOL || (still >= 20 && maxStep <= 100 * STEP_TOL))) { converged = true; break; }
    }
    if (!beta) return { ok: false, reason, iterations: it };
    return { ok: true, converged, reason: converged ? null : reason, beta, cur, iterations: converged ? it : it - 1, lastStep, xtxInv, still };
  }

  // (X'WX)^-1 on the scaled columns at the final means (the last step's matrix is one iterate old).
  function information(S, cols, cur) {
    const rows = [];
    for (let i = 0; i < S.m; i++) if (cur.W[i] > 0) { const s = Math.sqrt(cur.W[i]); rows.push(cols.map(j => S.X[i][j] * s)); }
    if (rows.length < cols.length) return null;
    const r = la.lstsq(rows, new Array(rows.length).fill(0), { tol: IRLS_RANK_TOL });
    return r.rank < cols.length ? null : r.xtxInv;
  }

  // The exact condition for an estimate at infinity (Albert and Anderson 1984; Silvapulle 1981):
  // a direction d, not zero on the data, along which no row's likelihood falls (x'd >= 0 where
  // every trial succeeded, <= 0 where none did, = 0 otherwise). A diverging fit supplies the
  // candidates (its coefficients and its last step); a candidate is accepted only when it meets
  // the condition, so a finite fit is never refused. Rows a candidate nearly leaves alone may lie
  // exactly on the boundary: the candidate is then projected onto the directions that leave them
  // alone and tested again. A fit still moving with no certificate is reported as not converged.
  function recessionCheck(S, cols, f) {
    if (!S.fam.recession || S.firth) return null;
    const q = cols.length, sgn = S.y.map(S.fam.recession);
    const along = (d) => { const v = S.X.map(row => dot(row, cols, d)); let big = 0; for (const x of v) big = Math.max(big, Math.abs(x)); return { v, big }; };
    // Each row is judged on its own scale, |x_i| |d| (the most x_i'd could be), never on the largest move
    // among the rows: one far row must not hide a real overlap between two near ones.
    const rowLen = S.X.map(row => { let t = 0; for (const j of cols) t += row[j] * row[j]; return Math.sqrt(t); });
    const holds = (d) => {
      const { v, big } = along(d), dLen = Math.sqrt(d.reduce((t, x) => t + x * x, 0));
      if (!(big > 0)) return false;
      let moved = false;
      for (let i = 0; i < S.m; i++) {
        const slack = ROW_TOL * rowLen[i] * dLen;
        if (sgn[i] === 0 ? Math.abs(v[i]) > slack : sgn[i] * v[i] < -slack) return false;
        if (sgn[i] !== 0 && sgn[i] * v[i] > slack) moved = true;
      }
      return moved;
    };
    // `tau` > 0: rows the direction moves by at most tau of its largest move; `tau` < 0: rows that still
    // carry working weight above -tau of the largest (the rest are predicted perfectly to rounding, which
    // is where a probit or complementary log-log fit stalls with finite coefficients).
    let wBig = 0; for (let i = 0; i < S.m; i++) wBig = Math.max(wBig, f.cur.W[i] / S.pw[i]);
    const project = (d, tau) => {
      const { v, big } = along(d), Z = [];
      for (let i = 0; i < S.m; i++) if (sgn[i] === 0 || (tau > 0 ? Math.abs(v[i]) <= tau * big : f.cur.W[i] / S.pw[i] > -tau * wBig)) Z.push(cols.map(j => S.X[i][j]));
      if (Z.length === 0) return null;
      const sv = la.svd(Z), out = d.slice();
      for (let c = 0; c < sv.s.length; c++) {
        if (!(sv.s[c] > 1e-9 * sv.s[0])) break;
        let t = 0; for (let a = 0; a < q; a++) t += sv.V[a][c] * d[a];
        for (let a = 0; a < q; a++) out[a] -= t * sv.V[a][c];
      }
      const len = (u) => Math.sqrt(u.reduce((t, x) => t + x * x, 0));
      return len(out) > 1e-9 * len(d) ? out : null;
    };
    let moving = false;
    const tries = [f.beta];
    if (f.lastStep) {
      const { big } = along(f.lastStep);
      let etaBig = 0; for (let i = 0; i < S.m; i++) etaBig = Math.max(etaBig, Math.abs(f.cur.eta[i]));
      moving = big > 1e-4 * (1 + etaBig);
      if (moving) tries.push(f.lastStep);
    }
    let found = null;
    for (const d of tries) {
      if (holds(d)) { found = d; break; }
      for (const tau of [1e-4, 1e-3, 1e-2, 0.05, -1e-12, -1e-8, -1e-5, -1e-3]) { const d2 = project(d, tau); if (d2 && holds(d2)) { found = d2; break; } }
      if (found) break;
    }
    if (!found) return moving ? { unsettled: true } : null;
    // Complete separation: every row is predicted perfectly in the limit, so the deviance has gone to 0;
    // under quasi-complete separation the rows on the boundary keep it above 0.
    let total = 0; for (let i = 0; i < S.m; i++) total += S.pw[i];
    // A row with some but not all trials successful has to stay where it is, so it rules complete out.
    const complete = S.family === 'binomial' && sgn.every(s => s !== 0) && f.cur.dev <= 1e-7 * total;
    const dBig = Math.max(...found.map(Math.abs));
    const columns = cols.filter((j, a) => Math.abs(found[a]) > CERT_TOL * dBig);
    const named = columns.filter(j => S.assign[j] >= 0);
    const use = named.length ? named : columns;
    return {
      kind: complete ? 'complete' : 'quasi',
      columns: use.map(j => S.names[j]),
      terms: [...new Set(use.map(j => (S.assign[j] < 0 ? INTERCEPT : S.terms[S.assign[j]].label)))],
    };
  }
  // Which terms carry the infinite estimate. A term that does so on its own (the model of the
  // intercept and that term alone has the certificate) is named first: `alone` is then true and
  // `terms` lists every such term. Otherwise the terms of the joint direction are named.
  function separation(S, cols, f) {
    const P = S.nbFree || S.family === 'negativeBinomial' ? { ...S, fam: FAMILIES.poisson, family: 'poisson', nbFree: false, theta: null } : S;
    const joint = recessionCheck(P, cols, f);
    if (!joint || joint.unsettled) return joint;
    const i0 = S.assign.indexOf(-1), alone = [];
    const termIds = [...new Set(S.assign.filter(t => t >= 0))];
    if (termIds.length > 1) for (const t of termIds) {
      const sub = cols.filter(j => S.assign[j] === t || j === i0);
      const g = irls(P, sub);
      const c = g.beta ? recessionCheck(P, sub, g) : null;
      if (c && !c.unsettled) alone.push({ term: S.terms[t].label, kind: c.kind });
    }
    if (alone.length) return { kind: joint.kind, alone: true, terms: alone.map(a => a.term), columns: joint.columns };
    return { ...joint, alone: termIds.length <= 1 };
  }

  // Maximum likelihood for theta at fixed means: Newton on the score, kept positive (the score and
  // information follow from the negative binomial log-likelihood; Lawless 1987).
  function thetaMl(S, mu, th) {
    const { y, pw, m } = S;
    for (let it = 0; it < 200; it++) {
      let score = 0, info = 0;
      for (let i = 0; i < m; i++) {
        const a = mu[i] + th;
        // the same score and information with the parts that cancel at a large theta taken together
        score += pw[i] * (dDigamma(y[i], th) - Math.log1p(mu[i] / th) + (mu[i] - y[i]) / a);
        info += pw[i] * (-dTrigamma(y[i], th) - mu[i] / (th * a) + (mu[i] - y[i]) / (a * a));
      }
      let next = info > 0 ? th + score / info : (score > 0 ? th * 2 : th / 2);
      if (!(next > 0)) next = th / 2;
      if (next > th * 10) next = th * 10;
      if (next > 1e8) return { theta: Infinity };
      if (Math.abs(next - th) <= 1e-12 * th) return { theta: next, info };
      th = next;
    }
    return { theta: th, info: NaN };
  }
  function nbLogLik(S, mu, th) { let s = 0; for (let i = 0; i < S.m; i++) s += nbLoglik(S.y[i], mu[i], S.pw[i], th); return s; }

  // The fit of the columns `cols` (with `extra` on the offset): the plain IRLS fit, or for a
  // negative binomial with free theta the joint maximum by alternating the two. Returns
  // { ok, beta, cur, theta, objective } where objective is -2 log-likelihood up to a constant
  // shared by nested fits (the deviance; the penalised deviance under Firth).
  function solve(S, cols, { extra = null, start = null, theta0 = null } = {}) {
    if (!S.nbFree) {
      const f = irls(S, cols, { extra, start });
      if (f.ok) f.objective = f.cur.objective;
      return f;
    }
    let f, th = theta0;
    if (!(th > 0)) {
      f = irls({ ...S, fam: FAMILIES.poisson, family: 'poisson' }, cols, { extra, start });
      if (!f.ok || !f.converged || (f.lastStep && recessionCheck({ ...S, fam: FAMILIES.poisson, family: 'poisson' }, cols, f))) return { ...f, converged: false };
      let s = 0;
      for (let i = 0; i < S.m; i++) { const r = S.y[i] / f.cur.mu[i] - 1; s += S.pw[i] * r * r; }
      th = s > 0 ? S.m / s : 10;
      start = f.beta;
    }
    let ll = -Infinity, thInfo = NaN;
    for (let round = 0; round < 100; round++) {
      f = irls(S, cols, { extra, start, theta: th });
      if (!f.ok || !f.converged) return f;
      const t = thetaMl(S, f.cur.mu, th);
      if (t.theta === Infinity) return { ...f, ok: false, reason: 'no-overdispersion' };
      const llNew = nbLogLik(S, f.cur.mu, t.theta);
      const done = Math.abs(t.theta - th) <= 1e-9 * th && Math.abs(llNew - ll) <= 1e-12 * (Math.abs(llNew) + 0.1);
      th = t.theta; thInfo = t.info; ll = llNew; start = f.beta;
      if (done) {
        f = irls(S, cols, { extra, start, theta: th });
        if (!f.ok || !f.converged) return f;
        return { ...f, theta: th, thetaInfo: thInfo, logLik: nbLogLik(S, f.cur.mu, th), objective: -2 * nbLogLik(S, f.cur.mu, th) };
      }
    }
    return { ...f, ok: false, converged: false, reason: 'not-converged' };
  }

  function column(spec, data, n, what) {
    if (spec == null) return null;
    const c = typeof spec === 'string' ? data[spec] : spec;
    if (!c || c.length !== n) bad('the ' + what + ' are missing or have the wrong length');
    for (let i = 0; i < n; i++) if (typeof c[i] !== 'number' || !Number.isFinite(c[i])) bad('the ' + what + ' must be finite numbers (row ' + (i + 1) + ')');
    return Array.from(c);
  }

  function fit(model, data) {
    if (model == null || data == null) bad('a model and data are needed');
    const family = model.family, fam = FAMILIES[family];
    if (!fam) bad('unknown family "' + family + '"');
    const link = model.link || fam.links[0];
    if (!fam.links.includes(link)) bad('the ' + family + ' family has no "' + link + '" link here');
    if (link === 'probit' && !dist) bad('the probit link needs the distributions module');
    const firth = model.firth === true;
    const onSeparation = model.onSeparation ?? 'refuse';
    if (onSeparation !== 'firth' && onSeparation !== 'refuse') bad('onSeparation must be "firth" or "refuse"');
    if (firth && !((family === 'binomial' && link === 'logit') || (family === 'poisson' && link === 'log'))) bad('Firth\'s penalty is built for binomial logit and Poisson log only');
    if (model.dispersion != null && model.dispersion !== 'estimate' && model.dispersion !== 'fixed') bad('dispersion must be "estimate", "fixed" or left out');
    if (model.dispersion === 'fixed' && !(family === 'negativeBinomial' && model.theta != null)) bad('dispersion "fixed" is for a negative binomial with theta given');
    // a negative binomial with theta given: the dispersion is estimated, as R summary.glm does for
    // MASS::negative.binomial(theta); dispersion: 'fixed' keeps 1 (MASS::glm.nb's convention, for a theta held at its estimate)
    const nbGiven = family === 'negativeBinomial' && model.theta != null;
    const estimate = !fam.fixed || model.dispersion === 'estimate' || (nbGiven && model.dispersion !== 'fixed');
    const floor = model.dispersionFloor ?? 0;
    if (!(typeof floor === 'number' && floor >= 0 && Number.isFinite(floor))) bad('dispersionFloor must be a number of 0 or more');
    if (floor > 0 && !(model.dispersion === 'estimate' && fam.fixed)) bad('dispersionFloor is for a quasi family (dispersion: "estimate") only');
    if (estimate && (firth || (family === 'negativeBinomial' && !nbGiven))) bad('an estimated dispersion cannot be combined with Firth or a negative binomial whose theta is estimated');
    if (model.theta != null && !(family === 'negativeBinomial' && model.theta > 0 && Number.isFinite(model.theta))) bad('theta must be a positive number, for the negative binomial only');
    const d = designMatrix({ response: model.response, terms: model.terms, intercept: model.intercept, contrasts: model.contrasts, factors: model.factors }, data);
    const { n, p, names, assign, terms } = d;
    const w = column(model.weights, data, n, 'weights'), trials = column(model.trials, data, n, 'trials'), offset = column(model.offset, data, n, 'offset');
    if (trials && family !== 'binomial') bad('trials are for the binomial family only');
    const rowsUsed = [], y = [], pw = [], succ = [], tri = [];
    for (let i = 0; i < n; i++) {
      const wi = w ? w[i] : 1, mi = trials ? trials[i] : 1, yi = d.y[i];
      if (wi < 0) bad('a weight must be 0 or more (row ' + (i + 1) + ')');
      if (mi < 0) bad('trials must be 0 or more (row ' + (i + 1) + ')');
      if (family === 'binomial') { if (yi < 0 || yi > mi) bad('a binomial response must lie between 0 and ' + (trials ? 'its trials' : '1') + ' (row ' + (i + 1) + ')'); }
      else if (family === 'poisson' || family === 'negativeBinomial') { if (yi < 0) bad('a count must be 0 or more (row ' + (i + 1) + ')'); }
      else if (!(yi > 0)) bad('the response must be above 0 for this family (row ' + (i + 1) + ')');
      if (!(wi > 0) || !(mi > 0)) continue;
      rowsUsed.push(i); y.push(family === 'binomial' ? yi / mi : yi); pw.push(wi * mi); succ.push(yi); tri.push(mi);
    }
    const m = rowsUsed.length;
    if (m === 0) bad('no row has a weight above 0');
    const scale = new Array(p).fill(0);
    for (const i of rowsUsed) for (let j = 0; j < p; j++) scale[j] += d.X[i][j] * d.X[i][j];
    for (let j = 0; j < p; j++) scale[j] = scale[j] > 0 ? Math.sqrt(scale[j]) : 1;
    const X = rowsUsed.map(i => d.X[i].map((v, j) => v / scale[j]));
    const kept = keepLeftmost(X, p);
    if (kept.length === 0) bad('no column of the model can be estimated');
    const control = model.control || {};
    const S = {
      family, fam, link, lk: LINKS[link], firth, estimate, m, n, p, X, y, pw, succ, tri, caseW: rowsUsed.map(i => (w ? w[i] : 1)),
      off: rowsUsed.map(i => (offset ? offset[i] : 0)), scale, kept, pk: p, names, assign, terms, rowsUsed,
      theta: family === 'negativeBinomial' ? (model.theta ?? null) : null, nbFree: family === 'negativeBinomial' && model.theta == null,
      maxit: control.maxit > 0 ? Math.floor(control.maxit) : 100, epsilon: control.epsilon > 0 ? control.epsilon : 1e-10,
      response: model.response, design: d, offsetAll: offset,
      newton: !firth && LINKS[link].canonical !== family, // Fisher scoring is Newton's method on a canonical link
    };
    if (kept.length < p) { // Firth's penalty and the hat values use the estimable columns only
      S.X = X.map(row => kept.map(j => row[j])); S.fullX = X; S.pk = kept.length;
      S.colOf = kept; S.scaleK = kept.map(j => scale[j]); S.names = kept.map(j => names[j]); S.assign = kept.map(j => assign[j]);
    } else { S.fullX = X; S.colOf = kept; S.scaleK = scale; }
    const cols = Array.from({ length: S.pk }, (_, a) => a);
    const base = { ok: false, family, link, names, n, nUsed: m };
    // experimental units: rows that share a unit are not independent (see `units` in the header)
    let nUnits = null;
    if (model.units != null) {
      const u = typeof model.units === 'string' ? data[model.units] : model.units;
      if (!u || typeof u === 'string' || u.length !== n) bad('the units are missing or have the wrong length');
      for (let i = 0; i < n; i++) {
        const v = u[i];
        if (!((typeof v === 'string' && v.trim() !== '') || typeof v === 'boolean' || (typeof v === 'number' && Number.isFinite(v)))) bad('every row needs a unit name (row ' + (i + 1) + ')');
      }
      nUnits = new Set(rowsUsed.map(i => String(u[i]).trim())).size;
      if (nUnits < m) return { ...base, reason: 'units-repeated', units: nUnits, rows: m, instead: 'gee',
        message: 'The ' + m + ' rows come from only ' + nUnits + ' units, so some rows share a unit and are not independent. Use one row per unit (for example its mean or total), or a model for repeated measures (GEE, generalised estimating equations, with the unit as the cluster).' };
    }
    // With an intercept a constant 0/1 outcome has no finite estimate. Without one it can (R fits y ~ x - 1 on all-0
    // outcomes when x takes both signs), so the fit is tried and separation, if any, is found below.
    if (!firth && d.intercept && family === 'binomial' && (y.every(v => v === 0) || y.every(v => v === 1))) return { ...base, reason: 'outcome-constant' };
    const warnings = [];
    if ((family === 'poisson' || family === 'negativeBinomial' || (family === 'binomial' && trials)) && succ.some(v => !Number.isInteger(v))) warnings.push('non-integer-response');
    if (family === 'binomial' && trials && tri.some(v => !Number.isInteger(v)) && !warnings.length) warnings.push('non-integer-response');
    // binomial logLik with prior weights and no trials: R binomial()$aic (see the logLik loop below)
    const roundEven = (v) => { const r = Math.round(v); return Math.abs(v - Math.trunc(v)) === 0.5 && r % 2 !== 0 ? r - 1 : r; }; // R's round(): halves go to the even number
    // (round 1) no trials above 1 (R: no n > 1): the weight is the number of trials for a 0 or 1 response too, with R's warning
    const propW = family === 'binomial' && !tri.some(t => t > 1);
    if (propW && !warnings.length && y.some((v, i) => Math.abs(pw[i] * v - Math.round(pw[i] * v)) > 1e-3)) warnings.push('non-integer-response');
    if (nUnits === null) warnings.push('assumes_each_value_is_a_separate_unit');
    if (m - S.pk <= 0 && estimate) return { ...base, reason: 'no-residual-df' };

    const f = solve(S, cols);
    const sep = f.beta ? separation(S, cols, f) : null;
    if (sep && sep.unsettled) return { ...base, reason: 'not-converged', iterations: f.iterations };
    if (sep && family === 'binomial') {
      const firthBuilt = link === 'logit';
      // the planned Firth step does not exist with an estimated dispersion: a refusal (the data decide whether it is reached)
      if (onSeparation === 'firth' && firthBuilt && estimate) return { ...base, reason: 'separation', separation: sep, fallback: 'not-available-with-estimated-dispersion', iterations: f.iterations };
      if (onSeparation === 'firth' && firthBuilt) {
        const fallback = { from: 'ml', trigger: 'separation', kind: sep.kind, alone: sep.alone, terms: sep.terms, planned: true };
        const ff = fit({ ...model, firth: true, onSeparation: 'refuse' }, data);
        if (!ff.ok) return { ...ff, separation: sep, fallback }; // the planned Firth refit itself failed: refused with its own reason
        const out = { ...ff, method: 'firth', fallback, separation: sep, warnings: [...(ff.warnings || []), 'firth-fitted-toward-half'] };
        state.set(out, state.get(ff)); // profile() and compare() work on the Firth fit
        return out;
      }
      return { ...base, reason: 'separation', separation: sep, fallback: firthBuilt ? 'none-planned' : 'not-available', iterations: f.iterations };
    }
    if (sep) return { ...base, reason: 'estimate-at-boundary', separation: sep, iterations: f.iterations };
    if (!f.ok || !f.converged) return { ...base, reason: f.reason || 'not-converged', iterations: f.iterations };
    const theta = S.nbFree ? f.theta : S.theta, cur = f.cur;
    const inv = information(S, cols, cur);
    if (!inv) return { ...base, reason: 'rank-lost', iterations: f.iterations };

    // statistics
    const dfResidual = m - S.pk;
    let pearson = 0, deviance = cur.dev;
    for (let i = 0; i < m; i++) { const v = fam.variance(cur.mu[i], cur.om[i], theta); pearson += pw[i] * (y[i] - cur.mu[i]) * (y[i] - cur.mu[i]) / v; }
    const dispersionRaw = estimate ? pearson / dfResidual : 1, dispersion = Math.max(dispersionRaw, floor); // the floor: see dispersionFloor above
    const coefficients = new Array(p).fill(NaN), se = new Array(p).fill(NaN);
    const cov = Array.from({ length: p }, () => new Array(p).fill(NaN)), unscaledCov = Array.from({ length: p }, () => new Array(p).fill(NaN));
    cols.forEach((a) => {
      const j = S.colOf[a];
      coefficients[j] = f.beta[a] / S.scaleK[a];
      cols.forEach((b) => { const k = S.colOf[b]; unscaledCov[j][k] = inv[a][b] / (S.scaleK[a] * S.scaleK[b]); cov[j][k] = dispersion * unscaledCov[j][k]; });
      se[j] = Math.sqrt(cov[j][j]);
    });
    const statistic = coefficients.map((b, j) => b / se[j]);
    const pValues = statistic.map(v => (estimate ? pT(v, dfResidual) : pNorm(v)));
    let logLik = null;
    if (family === 'negativeBinomial') logLik = nbLogLik(S, cur.mu, theta);
    else if (!(estimate && fam.fixed)) { // a quasi family has no likelihood
      logLik = 0;
      for (let i = 0; i < m; i++) {
        if (family === 'binomial') {
          // R binomial()$aic: with trials the count is s of t, each row weighted by its prior weight; a proportion
          // with prior weights and no trials is round(w y) successes of round(w), counted once
          const s = propW ? roundEven(pw[i] * y[i]) : S.succ[i], t = propW ? roundEven(pw[i]) : S.tri[i], cw = propW ? 1 : S.caseW[i];
          logLik += cw * (lgamma(t + 1) - lgamma(s + 1) - lgamma(t - s + 1) + xlogy(s, cur.mu[i]) + xlogy(t - s, cur.om[i]));
        } else logLik += fam.loglik(y[i], cur.mu[i], pw[i], dispersion);
      }
    }
    // null deviance: the intercept alone (with the offset), or the offset alone without an intercept
    const i0 = S.assign.indexOf(-1);
    const S0 = S.firth ? { ...S, firth: false } : S;
    const nul = irls(S0, i0 >= 0 ? [i0] : [], { theta });
    const nullDeviance = nul.ok && nul.converged ? nul.cur.dev : NaN;
    // fitted values and residuals for every row (rows outside the fit get NaN residuals)
    const etaAll = d.X.map((row, i) => (offset ? offset[i] : 0) + S.colOf.reduce((s, j) => s + row[j] * coefficients[j], 0));
    const fitted = etaAll.map(e => S.lk.mu(e));
    const res = { deviance: new Array(n).fill(NaN), pearson: new Array(n).fill(NaN), response: new Array(n).fill(NaN), working: new Array(n).fill(NaN) };
    const leverage = new Array(n).fill(NaN);
    rowsUsed.forEach((i, a) => {
      const r = y[a] - cur.mu[a], v = fam.variance(cur.mu[a], cur.om[a], theta);
      const di = Math.max(0, pw[a] * fam.dev(y[a], cur.mu[a], cur.om[a], theta));
      res.deviance[i] = Math.sign(r) * Math.sqrt(Number.isFinite(di) ? di : 0); res.pearson[i] = r * Math.sqrt(pw[a] / v); res.response[i] = r; res.working[i] = r / cur.dmu[a];
      let h = 0;
      for (const b of cols) { let t = 0; for (const c of cols) t += inv[b][c] * S.X[a][c]; h += S.X[a][b] * t; }
      leverage[i] = cur.W[a] * h;
    });
    const keptSet = new Set(kept), aliased = [];
    for (let j = 0; j < p; j++) if (!keptSet.has(j)) aliased.push({ column: names[j], term: assign[j] < 0 ? INTERCEPT : terms[assign[j]].label });
    // AIC parameters: the coefficients, plus theta when it is estimated (as MASS::glm.nb and statsmodels'
    // NegativeBinomial). The gamma and inverse Gaussian dispersion is NOT counted, and logLik is at the Pearson
    // dispersion: statsmodels' GLM convention, checked against its aic. R counts the dispersion (+1) at deviance / n.
    const nPar = S.pk + (S.nbFree ? 1 : 0);
    const aicConvention = logLik == null || firth ? null : (family === 'gamma' || family === 'inverseGaussian') ? 'statsmodels' : 'R=statsmodels';
    const check = validation(family, link, firth, estimate, S.nbFree);
    const out = {
      ok: true, family, link, firth, names, assign, terms: terms.map(t => ({ label: t.label, columns: t.columns })), factors: d.factors,
      n, nUsed: m, nUnits, p, rank: S.pk, dfResidual, dfNull: m - (i0 >= 0 ? 1 : 0), coefficients, se, statistic, statisticType: estimate ? 't' : 'z', pValues,
      cov, unscaledCov, dispersion, dispersionEstimated: estimate, ...(floor > 0 ? { dispersionFloor: floor, dispersionUnfloored: dispersionRaw, dispersionFloored: dispersionRaw < floor } : {}), deviance, nullDeviance, pearsonChi2: pearson,
      logLik, aic: logLik == null ? null : -2 * logLik + 2 * nPar, aicConvention, validated: check.validated, iterations: f.iterations, converged: true,
      fitted, linearPredictor: etaAll, residuals: res, leverage, aliased, usedRows: rowsUsed, warnings,
      coef(name) { const j = names.indexOf(name); if (j < 0) bad('no coefficient named "' + name + '"'); return coefficients[j]; },
    };
    if (family === 'negativeBinomial') {
      out.theta = theta;
      if (S.nbFree) {
        out.seTheta = 1 / Math.sqrt(f.thetaInfo);
        out.seJoint = nbJointSe(S, cols, f.beta, cur.mu, theta, p); // from the joint observed information (the second convention)
      }
    }
    if (firth) {
      let logDet = cur.logDet;
      for (const a of cols) logDet += 2 * Math.log(S.scaleK[a]);
      out.penalizedLogLik = logLik + 0.5 * logDet;
    }
    if (check.unvalidated.length) out.unvalidated = check.unvalidated;
    state.set(out, { S, cols, beta: f.beta, theta, objective: f.objective, dispersion, model });
    return out;
  }

  // Which outputs a reference case covers (test/refs.json, statsmodels 0.15.0; test/refs-r.json, R 4.3.3; Firth by an
  // independent complex-step route). validated: 'reference' when a case covers this family, link, method and dispersion;
  // 'selfOnly' otherwise. unvalidated: the output keys no case checks for this configuration (the screen labels
  // them, as results/README.md says). Keep in step with test/make-refs.py and test/make_refs_glm.R; the test
  // 'validation()' in test/glm-r.test.mjs fails if an R-checked key is listed here.
  function validation(family, link, firth, estimate, nbFree) {
    const covered = firth ? (family === 'binomial' && link === 'logit') || (family === 'poisson' && link === 'log')
      : estimate && family === 'binomial' ? link === 'logit'
        : true; // every other family and link has a case (binomial x3, Poisson, quasi-Poisson, gamma x2, inverse Gaussian x2, NB free and fixed)
    const u = [];
    const quasi = estimate && FAMILIES[family].fixed, ml = !firth && !quasi;
    const continuous = family === 'gamma' || family === 'inverseGaussian';
    // fitted, residuals, leverage: R (binomial logit, Poisson, gamma, inverse Gaussian; fitted also probit, cloglog)
    const residualsChecked = ml && ((family === 'binomial' && link === 'logit') || family === 'poisson' || continuous);
    if (!residualsChecked) u.push('residuals', 'leverage');
    if (!(ml && (family === 'binomial' || family === 'poisson' || continuous))) u.push('fitted');
    if (firth) u.push('deviance', 'nullDeviance', 'pearsonChi2', 'pValues', 'logLik', 'aic');
    else if (quasi && family === 'binomial') u.push('deviance', 'nullDeviance', 'pearsonChi2'); // quasi-Poisson: R-checked
    if (quasi && family === 'binomial') u.push('aic'); // null there; listed as before
    if (family === 'negativeBinomial' && !nbFree) u.push('aic', 'pValues', 'nullDeviance');
    return { validated: covered ? 'reference' : 'selfOnly', unvalidated: u };
  }

  // Standard errors of the coefficients from the joint observed information of (beta, theta).
  function nbJointSe(S, cols, beta, mu, th, p) {
    const q = cols.length, H = Array.from({ length: q + 1 }, () => new Array(q + 1).fill(0));
    for (let i = 0; i < S.m; i++) {
      const a = th + mu[i], yi = S.y[i], wi = S.pw[i], x = S.X[i];
      const hbb = wi * th * mu[i] * (th + yi) / (a * a), hbt = -wi * mu[i] * (yi - mu[i]) / (a * a);
      for (let r = 0; r < q; r++) { for (let c = 0; c < q; c++) H[r][c] += hbb * x[cols[r]] * x[cols[c]]; H[r][q] += hbt * x[cols[r]]; H[q][r] += hbt * x[cols[r]]; }
      H[q][q] += wi * (-dTrigamma(yi, th) - 1 / th + 2 / a - (th + yi) / (a * a));
    }
    const ch = la.cholesky(H), out = new Array(p).fill(NaN);
    if (!ch.ok) return out;
    for (let r = 0; r < q; r++) { // diagonal of H^-1 by solving L u = e_r, then sum of squares of L^-T e_r = column r of L^-1
      const u = new Array(q + 1).fill(0);
      // column r of L^-1 has entries below r; the (r, r) entry of H^-1 is the sum over k >= r of (L^-1)[k][r]^2
      for (let k = r; k <= q; k++) { let s = k === r ? 1 : 0; for (let j = r; j < k; j++) s -= ch.L[k][j] * u[j]; u[k] = s / ch.L[k][k]; }
      let s = 0; for (let k = r; k <= q; k++) s += u[k] * u[k];
      out[S.colOf[r]] = Math.sqrt(s) / S.scaleK[r];
    }
    return out;
  }

  const need = (f) => { const st = state.get(f); if (!st) bad('this needs a fit returned by glm.fit with ok: true'); return st; };
  // The test statistic for an objective difference: chi-squared, or F with the larger fit's dispersion.
  function lrP(diff, df, st, dfResidual) {
    if (!(df > 0)) return { statistic: NaN, p: NaN };
    if (st.S.estimate) { const F = diff / df / st.dispersion; return { statistic: F, type: 'F', df1: df, df2: dfResidual, p: dist ? dist.fSf(Math.max(F, 0), df, dfResidual) : NaN }; }
    return { statistic: diff, type: 'chi2', df, p: dist ? dist.chi2Sf(Math.max(diff, 0), df) : NaN };
  }

  // Profile-likelihood limits (Venzon and Moolgavkar 1988 for the idea; here each limit is a
  // bracketed Brent root of the signed root of the deviance difference, with warm-started refits
  // of the other coefficients) and the likelihood-ratio test of each coefficient against 0.
  // Cutoff: chi-squared(1), or t squared on the residual df when the dispersion is estimated.
  // reference: { scale, df } sets the likelihood-ratio statistic of a fixed-dispersion fit against F(1, df) after
  // division by `scale` (cutoff t on df, squared, times scale), in place of chi-squared(1). For a caller that has
  // shown the chi-squared reference to be too narrow (results/groups.mjs nbreg: scale = the larger of 1 and the
  // Pearson ratio of the fit). Not for a fit whose dispersion is already estimated.
  function profile(fitted, { level = 0.95, which = null, maxFactor = 1000, reference = null } = {}) {
    const st = need(fitted), { S, cols } = st;
    if (!dist) bad('profile needs the distributions module');
    if (!(level > 0 && level < 1)) bad('level must lie between 0 and 1');
    if (reference != null && (S.estimate || S.firth || !(reference.scale >= 1 && Number.isFinite(reference.scale)) || !(reference.df > 0))) bad('profile: reference needs scale >= 1 and df > 0, on a fit with a fixed dispersion and no Firth penalty');
    const scale = reference ? reference.scale : st.dispersion, refDf = reference ? reference.df : fitted.dfResidual;
    const crit = S.estimate || reference ? dist.tInv((1 + level) / 2, refDf) : dist.normInv((1 + level) / 2);
    const wanted = which == null ? cols.map(a => S.names[a]) : [].concat(which);
    return wanted.map((name) => {
      const a = S.names.indexOf(name);
      if (a < 0) bad('no estimable coefficient named "' + name + '"');
      const rest = cols.filter(c => c !== a), est = st.beta[a], seS = fitted.se[S.colOf[a]] * S.scaleK[a];
      let warm = rest.map(c => st.beta[c]), warmTheta = st.theta;
      // signed root at the scaled coefficient value b; NaN when the refit fails
      const root = (b) => {
        const extra = S.X.map(row => row[a] * b);
        // a refit whose deviance has stopped moving has the profile value even if a coefficient still creeps
        const usable = (g) => g.ok && (g.converged || (g.still >= 3 && g.reason === 'not-converged' && g.objective !== undefined));
        let f = solve(S, rest, { extra, start: warm, theta0: warmTheta });
        if (!usable(f)) f = solve(S, rest, { extra });
        else if (S.firth) { // the penalised likelihood can have a second local maximum: a cold start too, the better kept
          const g = solve(S, rest, { extra });
          if (usable(g) && g.objective < f.objective) f = g;
        }
        if (!usable(f)) return NaN;
        warm = f.beta; if (S.nbFree) warmTheta = f.theta;
        const stat = Math.max(0, (f.objective - st.objective) / scale);
        return Math.sign(b - est) * Math.sqrt(stat);
      };
      const side = (sign) => {
        warm = rest.map(c => st.beta[c]); warmTheta = st.theta;
        const bound = maxFactor * Math.max(Math.abs(est), seS);
        let lo = est, flo = -crit, dist1 = crit * seS;
        for (let k = 0; k < 60; k++) {
          const b = est + sign * Math.min(dist1, bound), r = root(b);
          if (Number.isNaN(r)) { // the refit failed: come back half way to the last good point, a few times
            let ok = false, far = b;
            for (let t = 0; t < 8 && !ok; t++) { far = 0.5 * (far + lo); const r2 = root(far); if (!Number.isNaN(r2)) { ok = true; if (sign * r2 - crit >= 0) return { limit: brent((x) => sign * root(x) - crit, lo, far, flo, sign * r2 - crit, 1e-10 * (Math.abs(est) + seS)) }; } }
            return { limit: NaN, reason: 'refit-failed' };
          }
          const g = sign * r - crit;
          if (g >= 0) return { limit: brent((x) => sign * root(x) - crit, lo, b, flo, g, 1e-10 * (Math.abs(est) + seS)) };
          if (dist1 >= bound) return { limit: sign * Infinity, open: true };
          lo = b; flo = g; dist1 *= 2;
        }
        return { limit: sign * Infinity, open: true };
      };
      const lower = side(-1), upper = side(1);
      warm = rest.map(c => st.beta[c]); warmTheta = st.theta;
      const r0 = root(0), test = lrP(r0 * r0, 1, { ...st, S: reference ? { estimate: true } : st.S, dispersion: 1 }, refDf); // the root is already divided by the dispersion (or the scale)
      return {
        name, estimate: est / S.scaleK[a], level,
        lower: lower.limit / S.scaleK[a], upper: upper.limit / S.scaleK[a], lowerOpen: !!lower.open, upperOpen: !!upper.open,
        lowerReason: lower.reason || null, upperReason: upper.reason || null,
        lr: Number.isNaN(r0) ? { statistic: NaN, p: NaN } : test,
      };
    });
  }

  // Likelihood-ratio test of two nested fits of the same rows, family, link, offset and weights.
  function compare(small, big) {
    const a = need(small), b = need(big);
    if (a.S.pk > b.S.pk) return compare(big, small);
    const same = (u, v) => u.length === v.length && u.every((x, i) => x === v[i]);
    if (a.S.family !== b.S.family || a.S.link !== b.S.link || a.S.firth !== b.S.firth || a.S.estimate !== b.S.estimate) bad('compare: the two fits differ in family, link or method');
    if (!same(a.S.y, b.S.y) || !same(a.S.pw, b.S.pw) || !same(a.S.off, b.S.off) || !same(a.S.rowsUsed, b.S.rowsUsed)) bad('compare: the two fits use different rows, responses, weights or offsets');
    if (a.S.theta !== b.S.theta) bad('compare: the two fits fix different values of theta');
    const df = b.S.pk - a.S.pk;
    if (df === 0) bad('compare: the two fits have the same number of coefficients');
    // nested: every column of the small design lies in the span of the large one
    for (let c = 0; c < a.S.pk; c++) {
      const r = la.lstsq(b.S.X, a.S.X.map(row => row[c]), { tol: RANK_TOL });
      if (r.rss > 1e-10) bad('compare: the smaller model is not nested in the larger one');
    }
    let diff = a.objective - b.objective;
    if (b.S.firth) {
      // Penalised likelihood-ratio test (Heinze and Schemper 2002): the larger model is refitted with the
      // extra coefficients held at 0 and its own penalty kept, so the two values share one penalty.
      const keep = b.cols.filter(c => a.S.names.includes(b.S.names[c]));
      if (keep.length !== a.S.pk) bad('compare: under Firth the smaller model must use columns of the larger one');
      let f = solve(b.S, keep, { start: keep.map(c => b.beta[c]) });
      const cold = solve(b.S, keep);
      if (cold.ok && cold.converged && (!f.ok || !f.converged || cold.objective < f.objective)) f = cold;
      if (!f.ok || !f.converged) return { ok: false, reason: f.reason || 'not-converged' };
      diff = f.objective - b.objective;
    }
    const out = { df, difference: diff, ...lrP(diff, df, b, big.dfResidual) };
    // compare has reference cases for binomial logit (ML and Firth), quasi-Poisson, gamma and inverse Gaussian only
    const fx = b.S.family, quasi = b.S.estimate && FAMILIES[fx].fixed;
    const checked = (fx === 'binomial' && b.S.link === 'logit' && !quasi) || (fx === 'poisson' && quasi) || fx === 'gamma' || fx === 'inverseGaussian';
    if (!checked) out.unvalidated = true;
    return out;
  }

  // Joint Wald test that each row of weights times the coefficients is 0.
  function wald(fitted, rows) {
    need(fitted);
    const L = Array.isArray(rows[0]) ? rows : [rows], q = L.length, p = fitted.p;
    const live = fitted.coefficients.map(Number.isFinite);
    for (const r of L) { if (r.length !== p) bad('wald: each row needs one weight per coefficient'); r.forEach((v, j) => { if (v !== 0 && !live[j]) bad('wald: a weight is on an aliased coefficient'); }); }
    const est = L.map(r => r.reduce((s, v, j) => s + (live[j] ? v * fitted.coefficients[j] : 0), 0));
    const V = L.map(r1 => L.map(r2 => { let s = 0; for (let j = 0; j < p; j++) if (live[j] && r1[j] !== 0) for (let k = 0; k < p; k++) if (live[k] && r2[k] !== 0) s += r1[j] * fitted.cov[j][k] * r2[k]; return s; }));
    const ch = la.cholesky(V);
    if (!ch.ok) return { ok: false, reason: 'hypotheses-dependent' };
    const u = new Array(q).fill(0);
    for (let k = 0; k < q; k++) { let s = est[k]; for (let j = 0; j < k; j++) s -= ch.L[k][j] * u[j]; u[k] = s / ch.L[k][k]; }
    const W = u.reduce((s, v) => s + v * v, 0);
    if (fitted.dispersionEstimated) return { ok: true, W, statistic: W / q, type: 'F', df1: q, df2: fitted.dfResidual, p: dist ? dist.fSf(W / q, q, fitted.dfResidual) : NaN };
    return { ok: true, W, statistic: W, type: 'chi2', df: q, p: dist ? dist.chi2Sf(W, q) : NaN };
  }

  // ---- predictions for new rows (TA-G7-2 item: predictions with intervals) ----
  // eta = x'b + offset with se = sqrt(x' cov x) (cov carries the dispersion, as R predict.glm(se.fit = TRUE));
  // the response-scale mean mu = g^-1(eta) and its delta-method se |dmu/deta| se(eta) (information only); the
  // interval is built on the link scale, eta -/+ crit se (crit: normal, or t on the residual df when the dispersion
  // is estimated, SETTLED point 3) and carried through g^-1, so it stays inside the range of the mean. For the
  // decreasing links (inverse, inverseSquared) the ends swap; an eta limit at or below 0 there gives an open upper end.
  // Aliased coefficients count as 0 (as R); a row is `estimable` only when it lies in the row space of the design.
  function predict(fitted, newdata, { level = 0.95, offset = null } = {}) {
    const st = need(fitted), { S, model } = st;
    if (!dist) bad('predict needs the distributions module');
    if (!(level > 0 && level < 1)) bad('level must lie between 0 and 1');
    if (newdata == null || typeof newdata !== 'object') bad('predict: newdata must be an object of columns');
    const lens = Object.values(newdata).filter(v => Array.isArray(v) || ArrayBuffer.isView(v)).map(v => v.length);
    if (!lens.length) bad('predict: newdata has no columns');
    const nn = lens[0], RESP = '\u0000response';
    const d = designMatrix({ response: RESP, terms: model.terms, intercept: model.intercept, contrasts: model.contrasts, factors: fitted.factors },
      { ...newdata, [RESP]: new Array(nn).fill(0) });
    if (d.names.length !== fitted.names.length || d.names.some((v, j) => v !== fitted.names[j])) bad('predict: newdata do not give the columns of the fitted model');
    let off = null;
    const offSpec = offset ?? (typeof model.offset === 'string' ? model.offset : null);
    if (offSpec != null) off = typeof offSpec === 'number' ? new Array(nn).fill(offSpec) : column(offSpec, newdata, nn, 'offset');
    else if (model.offset != null) bad('predict: the model has an offset, so newdata need one (option offset)');
    // aliased columns as combinations of the kept ones (scaled units), for the estimability check
    const keptSet = new Set(S.colOf), combos = [];
    for (let j = 0; j < fitted.p; j++) if (!keptSet.has(j)) combos.push({ j, c: la.lstsq(S.X, S.fullX.map(row => row[j]), { tol: RANK_TOL }).coefficients });
    const crit = S.estimate ? dist.tInv((1 + level) / 2, fitted.dfResidual) : dist.normInv((1 + level) / 2);
    const lk = S.lk, decreasing = !!lk.positiveEta;
    const out = { level, critical: crit, criticalType: S.estimate ? 't' : 'z', eta: [], seEta: [], lowerEta: [], upperEta: [], mu: [], seMu: [], lower: [], upper: [], upperOpen: [], estimable: [] };
    for (let i = 0; i < nn; i++) {
      const x = d.X[i];
      let eta = off ? off[i] : 0, v = 0;
      for (const j of S.colOf) { eta += x[j] * fitted.coefficients[j]; for (const k of S.colOf) v += x[j] * fitted.cov[j][k] * x[k]; }
      let estimable = true;
      for (const { j, c } of combos) {
        let s = 0, size = Math.abs(x[j] / S.scale[j]);
        S.colOf.forEach((k, a) => { s += c[a] * x[k] / S.scale[k]; size += Math.abs(c[a] * x[k] / S.scale[k]); });
        if (Math.abs(x[j] / S.scale[j] - s) > 1e-7 * Math.max(size, 1e-300)) estimable = false;
      }
      const se = Math.sqrt(Math.max(v, 0)), lo = eta - crit * se, hi = eta + crit * se;
      const muOf = (e) => (lk.positiveEta && !(e > 0) ? NaN : lk.mu(e));
      const mu = muOf(eta), seMu = Number.isFinite(mu) ? Math.abs(lk.dmu(eta)) * se : NaN;
      let lower, upper, open = false;
      if (!decreasing) { lower = lk.mu(lo); upper = lk.mu(hi); }
      else if (!Number.isFinite(mu)) { lower = NaN; upper = NaN; }
      else { lower = muOf(hi); if (lo > 0) upper = muOf(lo); else { upper = Infinity; open = true; } }
      out.eta.push(eta); out.seEta.push(se); out.lowerEta.push(lo); out.upperEta.push(hi);
      out.mu.push(mu); out.seMu.push(seMu); out.lower.push(lower); out.upper.push(upper); out.upperOpen.push(open); out.estimable.push(estimable);
    }
    if (fitted.warnings?.includes('firth-fitted-toward-half')) out.warnings = ['firth-fitted-toward-half'];
    const u = predictionValidation(S);
    if (u.length) out.unvalidated = u;
    return out;
  }
  // Prediction outputs no R case checks for this configuration (test/make-refs-extra.R covers ML binomial logit and
  // probit, Poisson, quasi-Poisson, gamma log, inverse Gaussian 1/mu^2 and the negative binomial with theta estimated).
  function predictionValidation(S) {
    const checked = !S.firth && ((S.family === 'binomial' && !S.estimate && (S.link === 'logit' || S.link === 'probit'))
      || (S.family === 'poisson') || (S.family === 'gamma' && S.link === 'log') || (S.family === 'inverseGaussian' && S.link === 'inverseSquared')
      || (S.family === 'negativeBinomial' && S.nbFree));
    return checked ? [] : ['eta', 'seEta', 'lowerEta', 'upperEta', 'mu', 'seMu', 'lower', 'upper'];
  }

  // ---- type II and type III tables (car::Anova semantics) ----
  // Terms are those of the model; a term's relatives are the terms that contain all its variables.
  // LR: deviance (penalised under Firth) of refits on column subsets of the fitted design, as car does:
  //   type II  of T: dev(without T and its relatives) - dev(without its relatives);
  //   type III of T: dev(without T's columns) - dev(full).
  //   statistic = difference / dispersion of the full model on chi-squared(df); with an estimated dispersion
  //   also F = difference / df / dispersion on (df, residual df) (car's test.statistic "F"; the primary test
  //   here, SETTLED point 3). The negative binomial theta is held at the full model's estimate.
  // Wald: type III of T is b_T' cov_TT^-1 b_T; type II is W(T and its relatives) - W(its relatives),
  //   i.e. the Wald test of T once its relatives are constrained to 0 (car's hypothesis matrices).
  // Type III depends on the coding: with an interaction that contains a factor it needs sum-to-zero
  // contrasts (car's documented requirement; enforced: reason 'type3-needs-sum-contrasts'). A covariate in an
  // interaction is tested at covariate = 0 (warning 'type3-covariate-at-zero': centre it first).
  function anova(fitted, { type = 2, test = 'LR' } = {}) {
    const st = need(fitted), { S, cols, model } = st;
    if (!dist) bad('anova needs the distributions module');
    if (type !== 2 && type !== 3) bad('anova: type must be 2 or 3');
    if (test !== 'LR' && test !== 'Wald') bad('anova: test must be "LR" or "Wald"');
    const T = S.terms, contains = (a, b) => { // term b contains every variable of term a, and is larger
      if (b.vars.length <= a.vars.length) return false;
      const left = b.vars.slice();
      for (const v of a.vars) { const i = left.indexOf(v); if (i < 0) return false; left.splice(i, 1); }
      return true;
    };
    const isFactor = (v) => Object.prototype.hasOwnProperty.call(fitted.factors, v);
    const warnings = [];
    if (type === 3) {
      const inter = T.filter(t => t.vars.length > 1);
      if ((model.contrasts || 'treatment') !== 'sum' && inter.some(t => t.vars.some(isFactor))) return { ok: false, reason: 'type3-needs-sum-contrasts' };
      if (inter.some(t => t.vars.some(v => !isFactor(v)))) warnings.push('type3-covariate-at-zero');
    }
    const colsOf = (ti) => cols.filter(a => S.assign[a] === ti);
    const disp = st.dispersion, dfRes = fitted.dfResidual;
    const Sh = S.nbFree ? { ...S, nbFree: false, theta: st.theta } : S;
    const objOf = (subset) => {
      if (subset.length === cols.length) return Sh === S ? st.objective : irlsObjective(Sh, cols, st.beta);
      const keepB = subset.map(a => st.beta[a]);
      let f = solve(Sh, subset, { start: keepB });
      if (!f.ok || !f.converged) f = solve(Sh, subset);
      return f.ok && f.converged ? f.objective : NaN;
    };
    const covK = cols.map(a => cols.map(b => fitted.cov[S.colOf[a]][S.colOf[b]])), bK = cols.map(a => fitted.coefficients[S.colOf[a]]);
    const waldOf = (set) => { // b_S' V_SS^-1 b_S over kept-column positions
      if (!set.length) return 0;
      const ch = la.cholesky(set.map(r => set.map(c => covK[r][c])));
      if (!ch.ok) return NaN;
      const u = new Array(set.length).fill(0);
      for (let k = 0; k < set.length; k++) { let s = bK[set[k]]; for (let j = 0; j < k; j++) s -= ch.L[k][j] * u[j]; u[k] = s / ch.L[k][k]; }
      return u.reduce((s, x) => s + x * x, 0);
    };
    const full = objOf(cols);
    const rows = [];
    T.forEach((t, ti) => {
      const own = colsOf(ti), df = own.length;
      const row = { term: t.label, df };
      if (df === 0) { rows.push({ ...row, statistic: NaN, p: NaN, aliased: true }); return; }
      const rel = type === 2 ? T.map((u, k) => (contains(t, u) ? k : -1)).filter(k => k >= 0).flatMap(colsOf) : [];
      let stat;
      if (test === 'LR') {
        const without = (drop) => cols.filter(a => !drop.includes(a));
        const diff = type === 2 ? objOf(without([...rel, ...own])) - objOf(without(rel)) : objOf(without(own)) - full;
        row.difference = diff;
        stat = diff / disp;
      } else {
        stat = type === 2 ? waldOf([...rel, ...own].map(a => cols.indexOf(a))) - waldOf(rel.map(a => cols.indexOf(a))) : waldOf(own.map(a => cols.indexOf(a)));
      }
      row.statistic = stat; row.type = 'chi2'; row.p = dist.chi2Sf(Math.max(stat, 0), df);
      if (!Number.isFinite(stat)) row.reason = 'refit-failed';
      if (S.estimate && test === 'LR') { const F = stat / df; row.F = { statistic: F, df1: df, df2: dfRes, p: dist.fSf(Math.max(F, 0), df, dfRes) }; }
      rows.push(row);
    });
    const out = { ok: true, type, test, rows, primary: S.estimate && test === 'LR' ? 'F' : 'chi2', warnings }; // car gives no Wald F for a glm
    if (!extraChecked(S) || (type === 3 && S.estimate && FAMILIES[S.family].fixed)) out.unvalidated = true; // quasi: R checks type II only
    return out;
  }
  // anova() and robust() have R cases (test/make-refs-extra.R) for ML binomial logit, Poisson and quasi-Poisson,
  // gamma log and the negative binomial with theta estimated; every other configuration is labelled unvalidated.
  const extraChecked = (S) => !S.firth && ((S.family === 'binomial' && S.link === 'logit' && !S.estimate) || S.family === 'poisson'
    || (S.family === 'gamma' && S.link === 'log') || (S.family === 'negativeBinomial' && S.nbFree));
  // deviance of the given coefficients with theta held (the negative binomial full model under a fixed theta)
  function irlsObjective(S, cols, beta) { const f = irls(S, cols, { start: beta }); return f.ok && f.converged ? f.cur.objective : NaN; }

  // ---- sandwich covariance (as R sandwich::vcovHC on a glm) ----
  // (X'WX)^-1 [sum_i omega_i u_i u_i'] (X'WX)^-1, with u_i = w_i mu'_i (y_i - mu_i) / V(mu_i) x_i the score of row i
  // (the dispersion cancels). HC0: omega 1; HC1: n / (n - k); HC2: 1 / (1 - h); HC3: 1 / (1 - h)^2, h the leverage.
  // The negative binomial theta is held at its estimate (as sandwich on glm.nb). Not for Firth fits.
  const HC_GLM = ['HC0', 'HC1', 'HC2', 'HC3'];
  function robust(fitted, { type = 'HC3' } = {}) {
    const st = need(fitted), { S } = st;
    if (!HC_GLM.includes(type)) bad('robust: type must be one of ' + HC_GLM.join(', '));
    if (S.firth) return { ok: false, reason: 'not-for-firth' };
    const K = S.colOf, k = K.length, m = S.m, th = st.theta;
    const meat = Array.from({ length: k }, () => new Array(k).fill(0));
    for (let a = 0; a < m; a++) {
      const i = S.rowsUsed[a], e = fitted.linearPredictor[i], mu = S.lk.mu(e), om = S.lk.om ? S.lk.om(e) : NaN;
      const h = fitted.leverage[i];
      if ((type === 'HC2' || type === 'HC3') && !(1 - h > 1e-10)) return { ok: false, reason: 'leverage-one' };
      const omega = type === 'HC2' ? 1 / (1 - h) : type === 'HC3' ? 1 / ((1 - h) * (1 - h)) : 1;
      const r = S.pw[a] * S.lk.dmu(e) * (S.y[a] - mu) / S.fam.variance(mu, om, th);
      const u = K.map(j => r * S.design.X[i][j]);
      for (let b = 0; b < k; b++) for (let c = 0; c < k; c++) meat[b][c] += omega * u[b] * u[c];
    }
    if (type === 'HC1' && !(m > k)) return { ok: false, reason: 'no-residual-df' };
    const adj = type === 'HC1' ? m / (m - k) : 1; // n counts rows with weight above 0 (R's vcovHC counts every row: differs when some weights are 0)
    const B = K.map(j => K.map(l => fitted.unscaledCov[j][l]));
    const BM = B.map(row => meat[0].map((_, c) => row.reduce((s, v, b) => s + v * meat[b][c], 0)));
    const V = BM.map(row => B[0].map((_, c) => adj * row.reduce((s, v, b) => s + v * B[b][c], 0)));
    const p = fitted.p, cov = Array.from({ length: p }, () => new Array(p).fill(NaN)), se = new Array(p).fill(NaN);
    K.forEach((j, b) => { K.forEach((l, c) => { cov[j][l] = V[b][c]; }); se[j] = Math.sqrt(V[b][b]); });
    const statistic = fitted.coefficients.map((v, j) => v / se[j]);
    // normal reference throughout, as lmtest::coeftest on a glm: the dispersion cancels from the sandwich
    const pValues = statistic.map(pNorm);
    const out = { ok: true, type, cov, se, statistic, statisticType: 'z', pValues };
    if (!extraChecked(S)) out.unvalidated = true;
    return out;
  }

  // Hosmer-Lemeshow goodness of fit of a fitted binary logistic regression (hosmerLemeshowTest above), on
  // the rows used by the fit. Only for what the test is defined and checked for: binomial family, logit
  // link, maximum likelihood (no Firth penalty, no estimated dispersion), one 0/1 outcome per row
  // (no trials above 1, no weights other than 1, where rows are not subjects and the groups would be wrong).
  function hosmerLemeshow(fitted, { g = 10 } = {}) {
    const { S } = need(fitted);
    if (S.family !== 'binomial' || S.link !== 'logit') hlBad('hl_not_logistic', 'Hosmer-Lemeshow is for binomial logistic regression (logit link) only');
    if (S.firth || S.estimate) hlBad('hl_not_maximum_likelihood', 'Hosmer-Lemeshow is for a maximum-likelihood fit (no Firth penalty, no estimated dispersion)');
    if (S.tri.some(t => t !== 1) || S.caseW.some(w => w !== 1)) hlBad('hl_not_one_row_per_subject', 'Hosmer-Lemeshow needs one row per subject with a 0 or 1 outcome (no trials, no weights)');
    return hosmerLemeshowTest(S.succ.slice(), fitted.usedRows.map(i => fitted.fitted[i]), g, dist ? dist.chi2Sf : null);
  }

  return { fit, profile, compare, wald, predict, anova, robust, hosmerLemeshow };

}
