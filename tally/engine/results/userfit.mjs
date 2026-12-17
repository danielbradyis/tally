// Tally engine, results: curve fitting to a user-defined equation (catalogue row 10.9; statistics batch 22, 9 Dec 2026).
// MIT, Copyright (c) 2026 Daniel Brady. The equation is read by ../nls/expr.mjs (own parser to a syntax tree, a fixed list of
// functions; never eval or new Function) and fitted by least squares with ../nls/scoring.mjs (Levenberg-Marquardt with exact
// derivatives by forward-mode differentiation). Covariance s^2 (J'J)^-1 with s^2 = RSS / (n - p) (Bates and Watts 1988);
// t intervals on n - p df (Wald, as Prism and R's confint.default on nls); the profile-likelihood limits of the named
// curves (nls.profile) are not built for user equations.
//
// userEquationFit({ equation, x, y }, { starts, level })
//   equation: text such as 'y = top / (1 + exp((x50 - x) / s))'; starts: { parameter: number } for every parameter (the
//   user's starting values are required: a user equation has no self-start); level default 0.95.
//   Output: { ok, analysis, equation, parameters, estimates, se, intervals, correlation, n, df, rss, sigma, rSquared,
//   iterations, fitted, residuals, level, warnings }. Warning equation_has_no_x (the curve is a constant).
//   Refusals { ok: false, analysis: 'user_equation_fit', reason }: data_missing, (equation reasons of expr.mjs, with at),
//   values reasons with field, lengths_differ, starts_missing, start_missing (with parameter), start_not_used (with name),
//   bad_start, bad_level, too_few_values (n <= p), y_constant (up to rounding), too_large (more than 5000 rows, or rows x
//   (nodes) x (parameters + 1) above 1e6), not_defined_at_start (with row: the equation is not a finite number there),
//   not_converged, not_identifiable (the parameters cannot all be told apart), exact_fit (residuals zero up to rounding).
import { refuse, plain, numbers } from './sbkit.mjs';
import { nearConstant, rssIsZero, sumSquares } from './zerotest.mjs';
import { parseEquation, compileEquation } from '../nls/expr.mjs';
import { scoringFit } from '../nls/scoring.mjs';

const ID = 'user_equation_fit';

export function createUserFit({ dist }) {
  function userEquationFit(input, options = {}) {
    try { return run(input, options); } catch (e) { return refuse(ID, 'internal_error', { detail: String((e && e.message) || e).slice(0, 200) }); }
  }
  function run(input, options) {
    if (!plain(input)) return refuse(ID, 'data_missing');
    const o = plain(options) ? options : {};
    const level = o.level === undefined ? 0.95 : o.level;
    if (!(typeof level === 'number' && level > 0.5 && level < 1)) return refuse(ID, 'bad_level');
    const P = parseEquation(input.equation);
    if (!P.ok) return refuse(ID, P.reason, P.at !== undefined ? { at: P.at } : {});
    const X = numbers(input.x), Y = numbers(input.y);
    if (X.reason) return refuse(ID, X.reason, { field: 'x' });
    if (Y.reason) return refuse(ID, Y.reason, { field: 'y' });
    const x = X.values, y = Y.values, n = x.length, p = P.params.length;
    if (y.length !== n) return refuse(ID, 'lengths_differ');
    if (n > 5000 || n * P.nodes * (p + 1) > 1e6) return refuse(ID, 'too_large');
    if (!plain(o.starts)) return refuse(ID, 'starts_missing');
    const startMap = new Map(Object.entries(o.starts));
    for (const k of startMap.keys()) if (!P.params.includes(k)) return refuse(ID, 'start_not_used', { name: String(k).slice(0, 40) });
    const th0 = [];
    for (const nm of P.params) {
      if (!startMap.has(nm)) return refuse(ID, 'start_missing', { parameter: nm });
      const v = startMap.get(nm);
      if (!(typeof v === 'number' && Number.isFinite(v) && Math.abs(v) < 1e150)) return refuse(ID, 'bad_start', { parameter: nm });
      th0.push(v);
    }
    if (n <= p) return refuse(ID, 'too_few_values', { n, parameters: p });
    if (nearConstant(y)) return refuse(ID, 'y_constant');
    const f = compileEquation(P), grad = new Float64Array(p);
    let badRow = -1;
    const at = th => {
      const J = new Array(n), r = new Float64Array(n), w = new Float64Array(n).fill(1), sv = new Float64Array(n);
      let Q = 0;
      for (let i = 0; i < n; i++) {
        const v = f(x[i], th, grad);
        if (!Number.isFinite(v)) { badRow = i; return null; }
        for (let j = 0; j < p; j++) if (!Number.isFinite(grad[j])) { badRow = i; return null; }
        J[i] = Float64Array.from(grad); r[i] = y[i] - v; sv[i] = Math.abs(y[i]) + Math.abs(v); Q += r[i] * r[i];
      }
      return Number.isFinite(Q) ? { Q, J, w, r, s: sv } : null;
    };
    let ym = 0; for (const v of y) ym += v; ym /= n;
    let tss = 0; for (const v of y) tss += (v - ym) * (v - ym);
    const ssq = sumSquares(y), zero = Q => rssIsZero(Q, tss, ssq);
    const s = scoringFit({ p, at, theta0: th0, maxIter: 200, maxEvals: 400, zero });
    if (!s.ok) return refuse(ID, s.reason, s.reason === 'not_defined_at_start' ? { row: badRow + 1 } : {});
    const rss = s.Q;
    if (zero(rss)) return refuse(ID, 'exact_fit');
    const df = n - p, s2 = rss / df, tq = dist.tInv(1 - (1 - level) / 2, df);
    const estimates = Object.create(null), se = Object.create(null), intervals = Object.create(null);
    P.params.forEach((nm, j) => {
      const sj = Math.sqrt(s2 * s.Hinv[j][j]);
      estimates[nm] = s.theta[j]; se[nm] = sj; intervals[nm] = [s.theta[j] - tq * sj, s.theta[j] + tq * sj];
    });
    const correlation = s.Hinv.map((r, a) => r.map((v, b) => v / Math.sqrt(s.Hinv[a][a] * s.Hinv[b][b])));
    const residuals = Array.from(s.last.r), fitted = y.map((v, i) => v - residuals[i]);
    return { ok: true, analysis: ID, equation: input.equation.trim(), parameters: P.params.slice(), estimates: { ...estimates }, se: { ...se },
      intervals: { ...intervals }, intervalMethod: 'wald_t', correlation, n, df, rss, sigma: Math.sqrt(s2), rSquared: 1 - rss / tss,
      iterations: s.iterations, fitted, residuals, level, warnings: P.usesX ? [] : ['equation_has_no_x'] };
  }
  return { userEquationFit };
}
