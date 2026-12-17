// Tally engine, linear models: influence diagnostics of a fitted linear model. Catalogue 1.10 (25 Nov 2026).
// Flags only: a flag marks a row for the researcher to look at; nothing is ever removed or changed (rule TA-R-7).
// MIT, Copyright (c) 2026 Daniel Brady. Clean-room, from the published formulas
// (Belsley, Kuh and Welsch 1980, Regression Diagnostics, ch. 2; Cook 1977, Technometrics 19:15; Cook and Weisberg 1982,
// Residuals and Influence in Regression; Allen 1974, Technometrics 16:125 for PRESS). With e_i the residual, w_i the
// weight (1 when unweighted), h_i the leverage, p the number of estimated coefficients, s the residual sd on n - p df:
//   leverage      h_i = w_i x_i' (X'WX)^-1 x_i
//                 (computed as the squared length of row i of Q in the QR factorisation of the weighted, column-scaled
//                 design: accurate when a predictor sits on a large offset, where the explicit inverse is not)
//   standardised  r_i = sqrt(w_i) e_i / (s sqrt(1 - h_i))                       (internally studentised)
//   s(i)^2        = ((n - p) s^2 - w_i e_i^2 / (1 - h_i)) / (n - p - 1)         (variance with row i left out)
//   studentised   t_i = sqrt(w_i) e_i / (s(i) sqrt(1 - h_i))                    (externally studentised, deleted)
//   Cook          D_i = r_i^2 h_i / (p (1 - h_i))
//   DFFITS_i      = t_i sqrt(h_i / (1 - h_i))
//   COVRATIO_i    = (s(i)^2 / s^2)^p / (1 - h_i)
//   DFBETAS_ij    = [(X'WX)^-1 x_i]_j sqrt(w_i) sqrt(w_i) e_i / (1 - h_i) / (s(i) sqrt([(X'WX)^-1]_jj))
//   PRESS         = sum w_i (e_i / (1 - h_i))^2;   predicted R2 = 1 - PRESS / total sum of squares
// Flag rules (those of R's influence.measures, after Belsley, Kuh and Welsch; thresholds are returned beside them):
//   leverage  h > 3 p / n;   cook  F cdf(D; p, n - p) > 0.5;   dffits  |DFFITS| > 3 sqrt(p / (n - p));
//   covratio  |1 - COVRATIO| > 3 p / (n - p);   dfbetas  any |DFBETAS| > 1.
// `row` is the row's number in the data given to the fit (with missing rows dropped, its number before dropping).
// When every other row lies exactly on the fit, a row has reason and flag 'no_spread_after_deletion'.
// Rows with weight 0 are not in the fit and not in the result. A row with leverage 1 (the model fits it exactly by
// itself) has no deletion diagnostics: nulls with reason 'leverage_one', the flag 'leverage_one' whatever the
// leverage threshold, and PRESS is null. With 1 residual df nothing
// is left after a deletion: the deleted quantities are null with reason 'no_df_after_deletion'.
// Units: the diagnostics are per row. With options.holders (one label per row of the data: the cage, tank, plate) and
// more than one row in a holder, the result carries the warning 'rows_are_not_units_diagnostics_are_per_row'.
// Refusals { ok: false, analysis: 'influence', reason }: not_a_linear_model_fit, absorbed_effects_not_supported,
// no_residual_df, no_residual_spread, holders_length_differs, holder_missing, not_computable (squares overflow or
// vanish at the data's magnitude). Holders are told apart by type and text, as in results/describe.mjs.
//   const { influence } = createInfluence({ dist });   // dist: loadDist() of boost-dist.mjs (fSf)
//   influence(fit, { holders })                         // fit: the result of createLm(...).fit(model, data)
import { designMatrix } from './lm.mjs';

export const LEVERAGE_ONE = 1e-10;   // 1 - h at or below this is leverage 1 (the same limit as robust.mjs)
const A = 'influence';
const refuse = (reason, extra = {}) => ({ ok: false, analysis: A, reason, ...extra });
const fin = v => typeof v === 'number' && Number.isFinite(v);
const isList = a => Array.isArray(a) || ArrayBuffer.isView(a);
const num = v => (fin(v) ? v : null);

export function createInfluence({ dist } = {}) {
  if (!dist || typeof dist.fSf !== 'function') throw new Error('createInfluence needs the distributions: createInfluence({ dist })');

  // Thin QR of the rows (modified Gram-Schmidt, each column orthogonalised twice) after scaling every column to
  // length 1. Leverage and (X'WX)^-1 x come from Q and R, so their error grows with the condition number of X and not
  // with its square, as it would through the explicit inverse (a predictor on a large offset: Julian days, years).
  function qr(rows, p) {
    const n = rows.length, Q = rows.map(r => r.slice()), R = Array.from({ length: p }, () => new Array(p).fill(0));
    for (let j = 0; j < p; j++) {
      let c = 0; for (let i = 0; i < n; i++) c = Math.max(c, Math.abs(Q[i][j]));
      if (!(c > 0) || !Number.isFinite(c)) return null;
      let norm = 0; for (let i = 0; i < n; i++) { Q[i][j] /= c; norm += Q[i][j] ** 2; }
      norm = Math.sqrt(norm); for (let i = 0; i < n; i++) Q[i][j] /= norm;
    }
    for (let j = 0; j < p; j++) {
      for (let pass = 0; pass < 2; pass++) for (let k = 0; k < j; k++) {
        let r = 0; for (let i = 0; i < n; i++) r += Q[i][k] * Q[i][j];
        for (let i = 0; i < n; i++) Q[i][j] -= r * Q[i][k];
        R[k][j] += r;
      }
      let norm = 0; for (let i = 0; i < n; i++) norm += Q[i][j] ** 2;
      norm = Math.sqrt(norm);
      if (!(norm > 1e-13)) return null;                 // the column is a combination of the earlier ones to rounding
      for (let i = 0; i < n; i++) Q[i][j] /= norm;
      R[j][j] = norm;
    }
    // R^-1 (upper triangular), by back-substitution; its rows give (X'WX)^-1 up to the column scaling, which cancels in DFBETAS
    const Ri = Array.from({ length: p }, () => new Array(p).fill(0));
    for (let j = 0; j < p; j++) for (let i = j; i >= 0; i--) {
      let v = i === j ? 1 : 0; for (let k = i + 1; k <= j; k++) v -= R[i][k] * Ri[k][j];
      Ri[i][j] = v / R[i][i];
    }
    return { Q, Ri };
  }

  function influence(fit, options = {}) {
    try { return run(fit, options || {}); } catch { return refuse('not_a_linear_model_fit'); }   // only a hand-built or damaged fit object can get here
  }
  function run(fit, o) {
    if (!fit || typeof fit !== 'object' || !isList(fit.residuals) || !isList(fit.usedRows) || !isList(fit.coefficients) || !isList(fit.names)
      || !fit.model || !fit.data || !Number.isInteger(fit.rank) || !Number.isInteger(fit.dfResidual) || !Number.isInteger(fit.p)) return refuse('not_a_linear_model_fit');
    if (fit.within) return refuse('absorbed_effects_not_supported');
    const n = fit.usedRows.length, p = fit.rank, df = fit.dfResidual, total = fit.residuals.length;
    if (p < 1 || n - p !== df || fit.coefficients.length !== fit.p || fit.names.length !== fit.p) return refuse('not_a_linear_model_fit');
    if (fit.weights !== undefined && fit.weights !== null && (!isList(fit.weights) || fit.weights.length !== total)) return refuse('not_a_linear_model_fit');
    const wOf = i => (fit.weights ? fit.weights[i] : 1);
    for (const i of fit.usedRows) if (!Number.isInteger(i) || i < 0 || i >= total || !fin(fit.residuals[i]) || !(fin(wOf(i)) && wOf(i) > 0)) return refuse('not_a_linear_model_fit');
    if (!(df >= 1)) return refuse('no_residual_df', { n, p });
    const d = designMatrix(fit.model, fit.data);
    if (d.X.length !== total || d.y.length !== total) return refuse('not_a_linear_model_fit');
    const kept = []; for (let j = 0; j < fit.p; j++) if (fin(fit.coefficients[j])) kept.push(j);
    if (kept.length !== p) return refuse('not_a_linear_model_fit');
    // rows keep their numbers in the data the user gave: with missing rows dropped, fit.missing.rows maps them back
    const mapped = fit.missing && isList(fit.missing.rows) && fit.missing.rows.length === total;
    const rowOf = i => (mapped ? fit.missing.rows[i] : i);
    // holders: one label per row of the data (the original data, or the rows kept after dropping missing ones)
    let counts = { rows: n }, warnings;
    if (o.holders !== undefined && o.holders !== null) {
      const original = mapped && fin(fit.missing.nOriginal) ? fit.missing.nOriginal : total;
      if (!isList(o.holders) || (o.holders.length !== original && o.holders.length !== total)) return refuse('holders_length_differs');
      const pick = o.holders.length === total && !(mapped && original === total) ? i => o.holders[i] : i => o.holders[rowOf(i)];
      const seen = new Set();
      for (const i of fit.usedRows) { const h = pick(i); if (h === null || h === undefined || h === '' || (typeof h === 'number' && Number.isNaN(h))) return refuse('holder_missing'); seen.add(typeof h + ':' + String(h)); }
      counts = { rows: n, holders: seen.size };
      if (seen.size < n) warnings = ['rows_are_not_units_diagnostics_are_per_row'];
    }
    let rss = 0, size = 0, anyResidual = false, sw1 = 0, swy = 0;
    for (const i of fit.usedRows) { const w = wOf(i); rss += w * fit.residuals[i] ** 2; size = Math.max(size, Math.abs(d.y[i])); if (fit.residuals[i] !== 0) anyResidual = true; sw1 += w; swy += w * d.y[i]; }
    if (!Number.isFinite(rss) || (rss === 0 && anyResidual)) return refuse('not_computable', { n, p });   // squares overflow or vanish at this magnitude
    const s2 = rss / df;
    // a perfect fit: the residuals are rounding error, and every ratio of them would be noise
    if (!(rss > n * (1e-12 * size) ** 2)) return refuse('no_residual_spread', { n, p });
    const s = Math.sqrt(s2);
    const f = qr(fit.usedRows.map(i => { const sw = Math.sqrt(wOf(i)); return kept.map(j => d.X[i][j] * sw); }), p);
    if (!f) return refuse('not_computable', { n, p });
    const rowNorm = f.Ri.map(r => Math.sqrt(r.reduce((a, v) => a + v * v, 0)));     // sqrt of the diagonal of (X'WX)^-1, column scaling apart
    const thresholds = { leverage: 3 * p / n, cookFCdf: 0.5, dffits: 3 * Math.sqrt(p / (n - p)), covratio: 3 * p / (n - p), dfbetas: 1 };
    const rows = [], leverageOne = [], flagged = [];
    let press = 0;
    fit.usedRows.forEach((i, a) => {
      const q = f.Q[a], e = fit.residuals[i], we = Math.sqrt(wOf(i)) * e, id = rowOf(i);
      let h = q.reduce((t, v) => t + v * v, 0);
      h = Math.min(1, Math.max(0, h));
      const row = { row: id, leverage: h, residual: e, standardised: null, studentised: null, cook: null, dffits: null, covratio: null, dfbetas: kept.map(() => null), flags: [] };
      if (h > thresholds.leverage) row.flags.push('leverage');
      if (1 - h <= LEVERAGE_ONE) { row.reason = 'leverage_one'; row.flags.push('leverage_one'); leverageOne.push(id); press = NaN; rows.push(row); flagged.push(id); return; }
      const r = we / (s * Math.sqrt(1 - h));
      row.standardised = num(r); row.cook = num(r * r * h / (p * (1 - h)));
      press += (we / (1 - h)) ** 2;
      const s2i = df > 1 ? (rss - we * we / (1 - h)) / (df - 1) : NaN;
      if (df > 1 && s2i > 1e-12 * s2 && Number.isFinite(s2i)) {   // below this the deleted variance is rounding error of an exact fit (a studentised residual beyond a million)
        const si = Math.sqrt(s2i), t = we / (si * Math.sqrt(1 - h));
        row.studentised = num(t); row.dffits = num(t * Math.sqrt(h / (1 - h))); row.covratio = num((s2i / s2) ** p / (1 - h));
        row.dfbetas = f.Ri.map((ri, j) => num(ri.reduce((u, v, k) => u + v * q[k], 0) * we / ((1 - h) * si * rowNorm[j])));
      } else if (df > 1) { row.reason = 'no_spread_after_deletion'; row.flags.push('no_spread_after_deletion'); }   // every other row lies exactly on the fit: this row is the whole misfit
      else row.reason = 'no_df_after_deletion';
      if (row.cook !== null && dist.fSf(row.cook, p, n - p) < 0.5) row.flags.push('cook');
      if (row.dffits !== null && Math.abs(row.dffits) > thresholds.dffits) row.flags.push('dffits');
      if (row.covratio !== null && Math.abs(1 - row.covratio) > thresholds.covratio) row.flags.push('covratio');
      if (row.dfbetas.some(v => v !== null && Math.abs(v) > 1)) row.flags.push('dfbetas');
      if (row.flags.length) flagged.push(id);
      rows.push(row);
    });
    // total sum of squares about the weighted mean (about 0 without an intercept), from the data
    const centre = d.intercept ? swy / sw1 : 0;
    let tss = 0; for (const i of fit.usedRows) tss += wOf(i) * (d.y[i] - centre) ** 2;
    const pressOk = Number.isFinite(press), r2Ok = pressOk && tss > 0 && Number.isFinite(tss);
    return { ok: true, analysis: A, action: 'flag_only', removed: 0, n, p, dfResidual: df, sigma: s, counts,
      coefficients: kept.map(j => fit.names[j]), thresholds, rows, flagged,
      press: pressOk ? press : null, ...(pressOk ? {} : { pressReason: 'a_row_has_leverage_one' }),
      predictedR2: r2Ok ? 1 - press / tss : null, ...(r2Ok ? {} : { predictedR2Reason: pressOk ? 'no_total_spread' : 'a_row_has_leverage_one' }),
      ...(leverageOne.length ? { leverageOne } : {}), ...(df === 1 ? { notes: ['one_residual_df_no_deletion_diagnostics'] } : {}), ...(warnings ? { warnings } : {}) };
  }
  return { influence };
}
