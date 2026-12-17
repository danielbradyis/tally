// Tally engine, results: the Box-Cox power (catalogue row 8.20), shown as information and never applied by itself: the
// maximum-likelihood lambda with its profile-likelihood interval, for one positive column or for the response of a
// straight-line model.
// MIT, Copyright (c) 2026 Daniel Brady. Clean-room, from Box and Cox (1964) JRSS B 26:211-252 (formulas only):
//   y(lambda) = (y^lambda - 1) / lambda, or ln y at lambda = 0
//   profile log-likelihood llf(lambda) = -(n/2) ln(RSS(lambda) / n) + (lambda - 1) sum ln y,
//   RSS the residual sum of squares of y(lambda) on the model (the mean alone for one column: SciPy boxcox_llf)
//   lambda-hat maximises llf on [-5, 5] (a grid of 0.05, then golden-section search to 1e-10)
//   interval: lambda with llf >= llf(lambda-hat) - chi2(level, 1) / 2 (as scipy.stats.boxcox(alpha=) and MASS::boxcox)
// The nearest of the usual powers (-1, -0.5, 0, 0.5, 1, 2) inside the interval is named (suggested; nothing is changed).
// Reference: test/refs-sb2.json (SciPy 1.18 boxcox; statsmodels OLS for the model form).
//   createBoxCox({ boost }).boxCox({ y, x }, { level })     x optional: one list or { name: list } of numbers
// Refusals { ok: false, analysis: 'box_cox', reason }: y_missing (or numbers() reasons), values_not_positive,
// lengths_differ, too_few_rows, no_spread, bad_level, lambda_at_search_edge (the maximum lies at -5 or 5), too_many_predictors
// (above 20), too_large (n (predictors + 1)^2 above 2e5 with predictors, n above 1e5 without; about 260 fits are made).
import { refuse, numbers, plain, isList, sum, leastSquares } from './sbkit.mjs';

const ID = 'box_cox', LO = -5, HI = 5;
const COMMON = [-1, -0.5, 0, 0.5, 1, 2];
export function createBoxCox({ boost }) {
  function boxCox(input, options = {}) {
    const q = plain(input) ? input : {}, o = plain(options) ? options : {};
    const level = o.level === undefined ? 0.95 : o.level;
    if (!(typeof level === 'number' && level > 0.5 && level < 1)) return refuse(ID, 'bad_level');
    const yv = numbers(q.y, { min: 3 });
    if (yv.reason) return refuse(ID, yv.reason === 'values_missing' ? 'y_missing' : yv.reason, { column: 'y' });
    const y = yv.values, n = y.length;
    if (y.some(v => v <= 0)) return refuse(ID, 'values_not_positive');
    const cols = [];
    if (q.x !== undefined) {
      const xs = isList(q.x) ? { x: q.x } : plain(q.x) ? q.x : null;
      if (!xs) return refuse(ID, 'x_not_columns');
      for (const k of Object.keys(xs)) { const v = numbers(xs[k]); if (v.reason) return refuse(ID, v.reason, { column: k }); if (v.values.length !== n) return refuse(ID, 'lengths_differ', { column: k }); cols.push(v.values); }
    }
    if (cols.length > 20) return refuse(ID, 'too_many_predictors');
    if (n * (cols.length + 1) ** 2 > (cols.length ? 2e5 : 1e5)) return refuse(ID, 'too_large');
    const X = y.map((_, i) => [1, ...cols.map(c => c[i])]);
    if (n <= X[0].length + 1) return refuse(ID, 'too_few_rows');
    const rssOf = z => { if (!cols.length) { let m = 0; for (const v of z) m += v; m /= z.length; let s = 0; for (const v of z) s += (v - m) * (v - m); return s; } return leastSquares(X, z).rss; };
    const ly = y.map(Math.log), sl = sum(ly), gm = Math.exp(sl / n);
    // the transform is scaled by the geometric mean before the fit (same RSS ratio, no overflow), and RSS restored
    const llf = lam => {
      const z = Math.abs(lam) < 1e-12 ? ly.map(v => v - Math.log(gm)) : y.map(v => (Math.pow(v / gm, lam) - 1) / lam);
      const rss = rssOf(z) * (Math.abs(lam) < 1e-12 ? 1 : Math.pow(gm, 2 * lam));
      return rss > 0 ? -(n / 2) * Math.log(rss / n) + (lam - 1) * sl : -Infinity;
    };
    if (!(rssOf(ly) > 1e-300)) return refuse(ID, 'no_spread');
    let best = LO, bv = -Infinity;
    for (let k = 0; k <= (HI - LO) * 20; k++) { const l = LO + k / 20, v = llf(l); if (v > bv) { bv = v; best = l; } }
    if (best <= LO || best >= HI) return refuse(ID, 'lambda_at_search_edge');
    let a = best - 0.05, b = best + 0.05;
    const g = (Math.sqrt(5) - 1) / 2;
    let c = b - g * (b - a), d = a + g * (b - a), fc = llf(c), fd = llf(d);
    while (b - a > 1e-10) { if (fc > fd) { b = d; d = c; fd = fc; c = b - g * (b - a); fc = llf(c); } else { a = c; c = d; fc = fd; d = a + g * (b - a); fd = llf(d); } }
    const lam = (a + b) / 2, top = llf(lam), cut = top - boost.chi2_quantile(level, 1) / 2;
    const root = (lo, hi) => { let flo = llf(lo) - cut; for (let i = 0; i < 200 && hi - lo > 1e-11; i++) { const m = (lo + hi) / 2, fm = llf(m) - cut; if ((fm > 0) === (flo > 0)) { lo = m; flo = fm; } else hi = m; } return (lo + hi) / 2; };
    const lower = llf(LO) - cut > 0 ? null : root(LO, lam), upper = llf(HI) - cut > 0 ? null : root(lam, HI);
    const inside = COMMON.filter(p => (lower === null || p >= lower) && (upper === null || p <= upper));
    const near = inside.length ? inside.reduce((p, v) => (Math.abs(v - lam) < Math.abs(p - lam) ? v : p)) : null;
    return { ok: true, analysis: ID, n, lambda: lam, logLikelihood: top, interval: [lower, upper], level, nearestCommonPower: near,
      model: cols.length ? 'linear_model' : 'mean_only', applied: false };
  }
  return { boxCox };
}
