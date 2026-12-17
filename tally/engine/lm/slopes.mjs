// Simple slopes (catalogue C8.28): the slope of a covariate at each level of the factors in
// `specs` (as R emmeans::emtrends), at given values of other covariates, and the
// Johnson-Neyman interval for a covariate by covariate interaction. Plain JavaScript.
//
// Written from formulas only. Aiken and West (1991) Multiple Regression: Testing and
// Interpreting Interactions, ch. 2 (simple slope b1 + b3 m, its variance); Johnson and Neyman
// (1936); Bauer and Curran (2005), Multivariate Behavioral Research 40(3) (the region where the
// slope differs from zero, roots of a quadratic). The emtrends definition (the derivative of the
// reference-grid prediction, averaged over the other factors as the marginal means are) is
// read from the emmeans documentation (Lenth) for the definition only; no code taken.
//
// How: every model column is c * x^m, where x is the covariate, m its power in the term (0, 1,
// 2 for 'x:x', ...) and c the product of the other variables. So d/dx = m c x^(m-1), exactly
// (emmeans uses a difference quotient with a small step; for terms linear in x the two agree to
// rounding, for 'x:x' emmeans is off by about step x coefficient). c is the column at x = 1, so
// the slope's coefficient vector is s (*) L1, with L1 the marginal-mean vector at x = 1 and
// s_j = m_j x0^(m_j - 1) the same for every grid row. Averaging (equal or proportional
// weights), estimability and the result shape are those of emm.emmeans, so emm.contrast
// compares slopes as it compares means.
//
// Usage:
//   const sl = createSlopes({ emm });            // emm from createEmm({ la, dist [, mvt] })
//   const s = sl.trends(fit, ['g'], 'x', { at: { x: 2, z: 1 }, weights: 'equal', level });
//   emm.contrast(s, 'pairwise', { adjust: 'tukey' });   // slopes compared between groups
//   sl.johnsonNeyman(fit, 'x', 'm', { level: 0.95 })    // needs dist.tInv

const bad = message => { throw new TypeError('slopes: ' + message); };

export function createSlopes({ emm, dist } = {}) {
  if (!emm || typeof emm.emmeans !== 'function') bad('createSlopes needs emm (createEmm)');

  // Power of `variable` in each model column (0 when the column does not involve it).
  function powers(fit, variable) {
    const m = new Array(fit.p).fill(0);
    for (const t of fit.terms) {
      const k = t.label.split(':').filter(v => v === variable).length;
      for (const j of t.columns) m[j] = k;
    }
    return m;
  }

  /**
   * Slope of the covariate `variable` for each combination of the levels of `specs`
   * (a name or a list; [] gives one slope averaged over every factor).
   * options: at { covariate: value } (the slope is taken at at[variable], default its mean;
   *   other covariates at their mean or at[]), weights 'equal' | 'proportional', level.
   * Returns the shape of emm.emmeans ({ fit, specs, rows, L, ... }) plus { variable, at0 };
   * row.estimate is the slope.
   */
  function trends(fit, specs = [], variable, options = {}) {
    if (!fit || !fit.factors || !fit.unscaledCov) bad('trends needs a fit from lm.fit');
    if (typeof variable !== 'string' || !variable) bad('name the covariate whose slope is wanted');
    if (Object.prototype.hasOwnProperty.call(fit.factors, variable)) bad('"' + variable + '" is a factor; a slope needs a numeric covariate');
    const m = powers(fit, variable);
    if (!m.some(k => k > 0)) bad('"' + variable + '" is not in the model');
    const at = { ...(options.at || {}) };
    const x0 = at[variable] !== undefined ? at[variable]
      : Array.prototype.reduce.call(fit.data[variable], (s, u) => s + u, 0) / fit.n; // mean of every row, as emmeans
    if (typeof x0 !== 'number' || !Number.isFinite(x0)) bad('the value of "' + variable + '" must be a finite number');
    at[variable] = 1;
    const ones = emm.emmeans(fit, specs, { ...options, at });
    const s = m.map(k => (k === 0 ? 0 : k * Math.pow(x0, k - 1)));
    const L = ones.L.map(l => l.map((v, j) => v * s[j]));
    const level = ones.level;
    const rows = ones.rows.map((row, i) => {
      const e = emm.linear(fit, L[i]); // each row its own df and critical value (an inestimable row does not spread NaN)
      const tq = dist && dist.tInv && e.df > 0 ? dist.tInv(1 - (1 - level) / 2, e.df) : NaN;
      const half = tq * e.se;
      return { ...row, estimate: e.estimate, se: e.se, df: e.df, t: e.estimate / e.se,
        p: dist && dist.tTwoSided && e.df > 0 && Number.isFinite(e.estimate / e.se) ? dist.tTwoSided(e.estimate / e.se, e.df) : NaN,
        lower: e.estimate - half, upper: e.estimate + half, estimable: e.estimable };
    });
    return { ...ones, covariates: { ...ones.covariates, [variable]: x0 }, variable, at0: x0, rows, L };
  }

  /**
   * Johnson-Neyman values for the model y ~ ... + x + m + x:m (two numeric covariates): the
   * moderator values where the slope of x has |t| = t(1 - alpha/2, df). Roots of
   * (b3^2 - c^2 V33) m^2 + 2 (b1 b3 - c^2 V13) m + (b1^2 - c^2 V11) = 0.
   * Returns { lower, upper, roots, significantOutside (true: significant outside [lower, upper];
   *   false: inside; null: no real roots), always (significant everywhere) | never, critical, df }.
   *   When x or x:m is aliased, or there is no residual df: { ..., estimable: false, reason: 'not-estimable' }, always and never false.
   * Only for terms x, m and x:m with no other term involving x (otherwise the slope is not b1 + b3 m).
   */
  function johnsonNeyman(fit, x, mod, options = {}) {
    const level = options.level ?? 0.95;
    if (!dist || typeof dist.tInv !== 'function') bad('johnsonNeyman needs dist with tInv');
    const labels = fit.terms.map(t => t.label), key = t => t.split(':').sort().join(':');
    const xm = fit.terms.find(t => key(t.label) === key(x + ':' + mod));
    const involve = fit.terms.filter(t => t.label.split(':').includes(x));
    if (!labels.includes(x) || !xm || involve.length !== 2) bad('johnsonNeyman needs the terms ' + x + ', ' + mod + ' and ' + x + ':' + mod + ' and no other term with ' + x);
    const j1 = fit.terms.find(t => t.label === x).columns[0], j3 = xm.columns[0];
    if (xm.columns.length !== 1 || Object.prototype.hasOwnProperty.call(fit.factors, mod) || Object.prototype.hasOwnProperty.call(fit.factors, x)) bad(x + ' and ' + mod + ' must be numeric covariates');
    const b1 = fit.coefficients[j1], b3 = fit.coefficients[j3], V = fit.cov;
    const df = fit.dfResidual, c = dist.tInv(1 - (1 - level) / 2, df), c2 = c * c;
    const A = b3 * b3 - c2 * V[j3][j3], B = 2 * (b1 * b3 - c2 * V[j1][j3]), C = b1 * b1 - c2 * V[j1][j1];
    const disc = B * B - 4 * A * C;
    const out = { critical: c, df, roots: [], lower: NaN, upper: NaN, significantOutside: null, always: false, never: false };
    // an aliased coefficient (null), no residual df or a variance that is not finite: there is no region to report,
    // which is not the same as "significant nowhere" (R: x:m NA; emmeans nonEst)
    if (!(df > 0) || ![b1, b3, c, V[j1][j1], V[j3][j3], V[j1][j3]].every(v => typeof v === 'number' && Number.isFinite(v))) {
      return { ...out, estimable: false, reason: 'not-estimable' };
    }
    if (!(disc > 0) || A === 0) { // the quadratic in m never crosses 0: the sign of A says which side
      if (A > 0 || (A === 0 && C > 0)) out.always = true; else out.never = true;
      return out;
    }
    const q = -0.5 * (B + Math.sign(B || 1) * Math.sqrt(disc)); // stable roots
    const r = [q / A, C / q].sort((a, b) => a - b);
    out.roots = r; out.lower = r[0]; out.upper = r[1];
    out.significantOutside = A > 0; // t^2 - c^2 > 0 outside the roots when A > 0
    return out;
  }

  return { trends, johnsonNeyman };
}
