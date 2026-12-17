// Tally engine, results: residual checks of a straight-line regression, shown as information only (catalogue row 8.29):
// Durbin-Watson (rows in the order given), Breusch-Pagan (Koenker's studentised form and the original), and White's test.
// MIT, Copyright (c) 2026 Daniel Brady. Clean-room, from the formulas only: Durbin and Watson (1950) Biometrika 37:409-428;
// Breusch and Pagan (1979) Econometrica 47:1287-1294; Koenker (1981) J Econometrics 17:107-112; White (1980) Econometrica
// 48:817-838. Model y = b0 + b1 x1 + ... by least squares (pivoted QR, sbkit.mjs), residuals e:
//   DW = sum_{t>1} (e_t - e_{t-1})^2 / sum e_t^2             (no P value: information only, as SPSS)
//   Koenker BP = n R^2 of e^2 on the predictors; df = predictors kept (R lmtest bptest, statsmodels robust=True)
//   original BP = ESS / 2 of e^2 / (RSS / n) on the predictors (lmtest studentize = FALSE)
//   White = n R^2 of e^2 on the predictors, their squares and cross products; df = columns kept less the intercept
//     (statsmodels het_white)
// Reference: test/refs-sb1.json (statsmodels 0.15).
//   createLmDiag({ dist }).residualChecks({ y, x })     x: one list or { name: list, ... } (numbers only)
// Refusals { ok: false, analysis: 'residual_checks', reason }: y_missing, x_missing, (list reasons of sbkit numbers()),
// lengths_differ, too_few_rows (n must exceed the columns of White's regression by 1), no_residual_spread.
import { refuse, numbers, plain, isList, sum, mean, leastSquares } from './sbkit.mjs';

const ID = 'residual_checks';
const r2 = (y, fit) => { const m = mean(y), tss = sum(y.map(v => (v - m) ** 2)); return tss > 0 ? 1 - fit.rss / tss : 0; };
export function createLmDiag({ dist }) {
  function residualChecks(input) {
    const q = plain(input) ? input : {};
    const yv = numbers(q.y, { min: 3 });
    if (yv.reason) return refuse(ID, yv.reason === 'values_missing' ? 'y_missing' : yv.reason, { column: 'y' });
    const y = yv.values, n = y.length;
    const xs = isList(q.x) ? { x: q.x } : plain(q.x) ? q.x : null;
    if (!xs || !Object.keys(xs).length) return refuse(ID, 'x_missing');
    const names = Object.keys(xs), cols = [];
    for (const k of names) {
      const v = numbers(xs[k]);
      if (v.reason) return refuse(ID, v.reason, { column: k });
      if (v.values.length !== n) return refuse(ID, 'lengths_differ', { column: k });
      cols.push(v.values);
    }
    const p = cols.length, whiteCols = 1 + p + p * (p + 1) / 2;
    if (n <= whiteCols) return refuse(ID, 'too_few_rows', { needed: whiteCols + 1 });
    const X = y.map((_, i) => [1, ...cols.map(c => c[i])]);
    const fit = leastSquares(X, y);
    const e = fit.residuals, rss = fit.rss;
    if (!(rss > 1e-300)) return refuse(ID, 'no_residual_spread');
    let num = 0;
    for (let t = 1; t < n; t++) num += (e[t] - e[t - 1]) ** 2;
    const e2 = e.map(v => v * v);
    const aux = leastSquares(X, e2), dfBP = aux.rank - 1;
    const koenker = n * r2(e2, aux);
    const g = e2.map(v => v / (rss / n)), auxg = leastSquares(X, g), mg = mean(g);
    const original = sum(auxg.fitted.map(v => (v - mg) ** 2)) / 2;
    const W = X.map(r => { const out = r.slice(); for (let a = 1; a <= p; a++) for (let b = a; b <= p; b++) out.push(r[a] * r[b]); return out; });
    const wfit = leastSquares(W, e2), dfW = wfit.rank - 1, white = n * r2(e2, wfit);
    const test = (s, df) => ({ statistic: s, df, p: df > 0 ? dist.chi2Sf(s, df) : null });
    return { ok: true, analysis: ID, n, predictors: names, coefficients: fit.coef, rank: fit.rank, durbinWatson: num / rss,
      breuschPagan: test(koenker, dfBP), breuschPaganOriginal: test(original, dfBP), white: test(white, dfW), informationOnly: true };
  }
  return { residualChecks };
}
