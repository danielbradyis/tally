// Tally nonlinear least squares, further tools on top of fit(): shared parameters across curves with
// the test of sharing, the residual bootstrap, and the fit diagnostics of catalogue row 10.23.
// Clean-room from the formulas: extra-sum-of-squares F test (Bates and Watts 1988, 3.10); residual
// bootstrap (Davison and Hinkley 1997, 6.2, algorithm 6.1 with residuals centred and scaled by
// sqrt(n / (n - p))); dependency (1 - 1/VIF of the gradient columns); Hougaard skewness (Hougaard
// 1985, as in Ratkowsky 1990, eq. 2.4). No eval, no new Function, no new dependency.
// Used by createNls (nls.mjs): addMore({ fit, la, tInv, fSf }) -> { fitShared, fitInhibition, compareInhibition, information, bootstrap, diagnostics, rng }.
import { MODELS, INHIBITION, sharedModel, inhibitionModel } from './models.mjs';

const fin = v => typeof v === 'number' && Number.isFinite(v);
const plain = o => o !== null && typeof o === 'object' && !Array.isArray(o);

// Seeded uniform generator in [0, 1): a Weyl sequence through the 32-bit MurmurHash3 finaliser.
// The seed is any finite number (its 32-bit integer part); the same seed gives the same stream on
// every platform (only integer arithmetic and one division by 2^32).
export function rng(seed) {
  let s = (Math.trunc(seed) | 0) >>> 0;
  return () => {
    s = (s + 0x9e3779b9) >>> 0;
    let z = s;
    z = Math.imul(z ^ (z >>> 16), 0x85ebca6b);
    z = Math.imul(z ^ (z >>> 13), 0xc2b2ae35);
    z ^= z >>> 16;
    return (z >>> 0) / 4294967296;
  };
}

// R's quantile type 7 of a sorted array.
function q7(sorted, p) {
  const h = (sorted.length - 1) * p, lo = Math.floor(h), hi = Math.min(lo + 1, sorted.length - 1);
  return sorted[lo] + (h - lo) * (sorted[hi] - sorted[lo]);
}

export function addMore({ fit, tInv, fSf }) {
  /**
   * fitShared(model, groups, { shared, level, control }) -> the joint fit of several curves of one
   * model (LL4, MM, ...) in which the parameters named in `shared` are common to every curve and the
   * rest are fitted per curve (named b.1, b.2, ...). groups: [{ x, y, weights }] (two or more; all
   * weighted or none). Also fits each curve on its own and gives the test of sharing:
   * test = { F, df1, df2, p, rssShared, dfShared, rssSeparate, dfSeparate }, the extra-sum-of-squares
   * F test (R anova on two nested nls fits; drc anova for a continuous response), with the pooled
   * separate fits as the larger model. Starts: every curve's own estimates in its canonical form
   * (for LL4 c <= d), shared parameters from their mean and from each curve in turn; the lowest RSS wins.
   * The result is a fit() result (profile() works on it) plus separate (the per-curve fits) and test.
   * The dose runaway rule is not applied to the joint fit (it is to each separate fit).
   */
  function fitShared(modelName, groups, options) {
    if (options == null) options = {};
    if (!plain(options)) return { status: 'failed', reason: 'badOptions' };
    const base = typeof modelName === 'string' && Object.hasOwn(MODELS, modelName) ? MODELS[modelName] : null;
    if (!base) return { status: 'failed', reason: 'unknownModel' };
    if (!Array.isArray(groups) || groups.length < 2) return { status: 'failed', reason: 'badGroups' };
    for (let i = 0; i < groups.length; i++) if (!plain(groups[i])) return { status: 'failed', reason: 'badGroups' };
    const shared = options.shared;
    if (!Array.isArray(shared) || !shared.length || shared.some(n => typeof n !== 'string' || !base.names.includes(n)) || new Set(shared).size !== shared.length) return { status: 'failed', reason: 'badShared' };
    const weighted = groups.map(g => g.weights != null);
    if (weighted.some(v => v !== weighted[0])) return { status: 'failed', reason: 'mixedWeights' };
    const level = options.level ?? 0.95;
    const separate = groups.map(g => fit(modelName, g.x, g.y, { weights: g.weights, level, control: options.control }));
    const bad = separate.findIndex(f => f.status !== 'ok');
    if (bad >= 0) return { status: 'failed', reason: 'groupFitFailed', group: bad + 1, groupReason: separate[bad].reason, separate };
    const model = sharedModel(base, groups.map(g => g.x), shared);
    const own = separate.map(f => (base.canonical ? base.canonical(f.theta) : f.theta));
    const startFrom = pick => {
      const s = {};
      base.names.forEach((n, j) => {
        if (shared.includes(n)) s[n] = pick == null ? own.reduce((a, th) => a + th[j], 0) / own.length : own[pick][j];
        else own.forEach((th, gi) => { s[`${n}.${gi + 1}`] = th[j]; });
      });
      return s;
    };
    const starts = [startFrom(null), ...own.map((_, gi) => startFrom(gi))];
    const y = [].concat(...groups.map(g => g.y)), x = y.map((_, i) => i);
    const w = weighted[0] ? [].concat(...groups.map(g => g.weights)) : undefined;
    const out = fit(model, x, y, { weights: w, starts, level, control: options.control, constraints: options.constraints });   // constraints (constrain.mjs) on the joint names, e.g. d.1 <= d.2
    out.separate = separate;
    if (out.status !== 'ok') return out;
    const rssSeparate = separate.reduce((a, f) => a + f.rss, 0), dfSeparate = separate.reduce((a, f) => a + f.df, 0);
    const df1 = out.df - dfSeparate, F = ((out.rss - rssSeparate) / df1) / (rssSeparate / dfSeparate);
    out.test = { F, df1, df2: dfSeparate, p: typeof fSf === 'function' ? fSf(Math.max(F, 0), df1, dfSeparate) : null, rssShared: out.rss, dfShared: out.df, rssSeparate, dfSeparate };
    return out;
  }

  // Akaike's and Schwarz's criteria of a least-squares fit as R's AIC and BIC give them for nls: the
  // Gaussian likelihood at sigma^2 = RSS/n, with sigma counted as a parameter (k = p + 1). Only
  // differences between models fitted to the same rows (and weights) mean anything.
  // information(fit) -> { logLik, aic, bic } of any fit() result: null for a failed or exact fit (exact: true for the last).
  function information(f) {
    if (!f || !f.pb || !fin(f.rss) || !fin(f.n) || !fin(f.p)) return { aic: null, bic: null, logLik: null };
    // an exact fit (RSS at rounding level, the fitter's own 1e-24 sum y^2 rule with a margin): the likelihood is unbounded
    // (weighted fits too: rss and yy are then the weighted sums)
    if (!(f.rss > 1e-20 * f.pb.yy)) return { aic: null, bic: null, logLik: null, exact: true };
    // Weighted: R's logLik.nls, -N/2 (log 2 pi + 1 - log N - sum(log w) / N + log(sum w r^2)) over the rows with a
    // weight above 0 (weights as inverse variances up to one factor, sigma^2 estimated).
    let n = f.n, sumLogW = 0;
    if (f.pb.w) { n = 0; for (const wi of f.pb.w) if (wi > 0) { n++; sumLogW += Math.log(wi); } if (!(n > 0)) return { aic: null, bic: null, logLik: null }; }
    const k = f.p + 1, logLik = -0.5 * n * (Math.log(2 * Math.PI) + Math.log(f.rss / n) + 1) + 0.5 * sumLogW;
    return { logLik, aic: -2 * logLik + 2 * k, bic: -2 * logLik + Math.log(n) * k };
  }
  const INHIBITION_KINDS = Object.keys(INHIBITION);
  function inhibitionData(S, I, v, options) {
    if (!plain(options)) return 'badOptions';
    const num = a => Array.isArray(a) && a.every(fin);
    if (!num(S) || !num(I) || !num(v) || S.length !== I.length || S.length !== v.length || S.length === 0) return 'badData';
    if (S.some(x => !(x > 0))) return 'nonPositiveSubstrate';
    if (I.some(x => x < 0)) return 'negativeInhibitor';
    if (new Set(I).size < 2) return 'noInhibitorLevels';
    if (new Set(S).size < 2) return 'noSubstrateLevels';
    return null;
  }
  /**
   * fitInhibition(kind, S, I, v, { weights, starts, fixed, bounds, level, control }) -> one enzyme
   * inhibition model fitted to the rate v against substrate S and inhibitor I together (a global
   * least-squares fit of every row; never a Lineweaver-Burk line). kind: 'competitive',
   * 'uncompetitive', 'noncompetitive' (pure) or 'mixed'; parameters Vmax, Km, Ki and, for mixed, alpha
   * (models.mjs, INHIBITION). The result is a fit() result (estimates, se, sigma, df, rss, wald;
   * profile() works on it) plus kind, logLik, aic and bic (R's AIC and BIC for nls), and
   * weak: the parameters whose Wald interval at the level reaches 0. Km, Ki and alpha cannot be 0, so
   * such a parameter is not pinned down by the data: its estimate and SE are shown, never to be read as
   * a measured constant (for mixed on data from a pure mechanism, alpha and often Ki).
   * A constant that has run off the scale of the data is refused as an answer, by the fitter's own
   * rule for dose parameters (three decades): Km beyond 1,000 times the substrate range, Ki above
   * 1,000 times the largest inhibitor level (no inhibition seen) or below a thousandth of the
   * smallest one above 0, alpha outside 0.001 to 1,000 (the mixed model has become competitive or
   * uncompetitive). Then status 'boundary', reason 'notIdentifiable', identifiability { kind:
   * 'runaway', parameters }; estimates are kept for display, profile() refuses, no aic.
   * Refused too: exactFit (RSS at rounding level: no residual to measure uncertainty from, so no SE or
   * interval can be given) and nonPositiveVmax (the fitted Vmax is 0 or less, as with negative rates).
   * Refusals: unknownModel, badData (not numbers, unequal lengths), nonPositiveSubstrate (S <= 0),
   * negativeInhibitor, noInhibitorLevels (fewer than two different I), noSubstrateLevels (fewer than
   * two different S), tooFewPoints (n <= number of parameters), then fit()'s own (notConverged, ...).
   */
  function fitInhibition(kind, S, I, v, options) {
    if (options == null) options = {};
    if (typeof kind !== 'string' || !Object.hasOwn(INHIBITION, kind)) return { status: 'failed', reason: 'unknownModel' };
    const bad = inhibitionData(S, I, v, options);
    if (bad) return { status: 'failed', reason: bad };
    const model = inhibitionModel(kind, S, I);
    const nFree = model.names.length - (plain(options.fixed) ? Object.keys(options.fixed).filter(k => model.names.includes(k)).length : 0);
    if (S.length <= nFree) return { status: 'failed', reason: 'tooFewPoints', n: S.length, p: nFree };
    const out = fit(model, v.map((_, i) => i), v, { weights: options.weights, starts: options.starts, fixed: options.fixed, bounds: options.bounds, level: options.level, control: options.control });
    out.kind = kind;
    if (!out.se || !out.pb) return out;
    const info = information(out);
    // An exact fit (RSS at rounding level) leaves no residual to measure uncertainty from: its SEs are rounding
    // noise and a constant can be free while the fit stays exact. A Vmax of 0 or less is not a rate law
    // (negative rates). Both are refused: no estimate, SE or interval.
    if (info.exact) return { status: 'failed', reason: 'exactFit', kind, n: out.n, p: out.p, rss: out.rss, runs: out.runs };
    if (!(out.estimates.Vmax > 0)) return { status: 'failed', reason: 'nonPositiveVmax', kind, n: out.n, p: out.p, runs: out.runs };
    Object.assign(out, info);
    const lo = a => a.reduce((m, x) => (x > 0 && x < m ? x : m), Infinity), hi = a => a.reduce((m, x) => (x > m ? x : m), 0);
    const range = { Km: [lo(S) / 1000, hi(S) * 1000], Ki: [lo(I) / 1000, hi(I) * 1000], alpha: [1e-3, 1e3] };
    const run = out.covNames.filter(nm => range[nm] && !(out.estimates[nm] >= range[nm][0] && out.estimates[nm] <= range[nm][1]));
    if (run.length && out.status === 'ok') { out.status = 'boundary'; out.reason = 'notIdentifiable'; out.identifiability = { kind: 'runaway', parameters: run }; out.validated = 'selfOnly'; }
    if (out.status !== 'ok') { out.aic = null; out.bic = null; out.logLik = null; }
    out.weak = out.covNames.filter(nm => !(Math.abs(out.wald[nm].t) > Math.abs(out.wald[nm].hi - out.estimates[nm]) / out.se[nm]));
    return out;
  }
  /**
   * compareInhibition(S, I, v, { level, control, weights }) -> the four inhibition models fitted to the
   * same rows and ranked by AIC: { status, fits: { competitive, ... }, table: [{ kind, status, p, rss,
   * aic, bic, deltaAic, weak }] in rising AIC, best }. If any model fails to fit, nothing is ranked:
   * status 'failed', reason 'modelNotFitted', failed: [{ kind, reason }]. A model that is fitted but not
   * identifiable (status 'boundary') is left out of the ranking; with none 'ok', reason 'noModelFitted'. deltaAic is the difference from the best. A model with weak parameters can still
   * have the lowest AIC by a small margin: the table carries weak so that is never hidden.
   * If any model fits exactly (RSS at rounding level) nothing can be ranked: status 'failed', reason 'exactFit'.
   */
  function compareInhibition(S, I, v, options) {
    if (options == null) options = {};
    const bad = inhibitionData(S, I, v, options);
    if (bad) return { status: 'failed', reason: bad };
    const fits = {};
    for (const kind of INHIBITION_KINDS) fits[kind] = fitInhibition(kind, S, I, v, { weights: options.weights, level: options.level, control: options.control });
    const row = kind => { const f = fits[kind]; return { kind, status: f.status, reason: f.reason ?? null, p: f.p ?? null, rss: f.rss ?? null, aic: f.status === 'ok' ? f.aic : null, bic: f.status === 'ok' ? f.bic : null, weak: f.weak ?? [] }; };
    const ranked = INHIBITION_KINDS.map(row).filter(r => fin(r.aic)).sort((a, b) => a.aic - b.aic);
    const rest = INHIBITION_KINDS.map(row).filter(r => !fin(r.aic));
    for (const r of ranked) r.deltaAic = r.aic - ranked[0].aic;
    for (const r of rest) r.deltaAic = null;
    if (INHIBITION_KINDS.some(k => fits[k].reason === 'exactFit')) {
      const table = INHIBITION_KINDS.map(row);
      for (const r of table) { r.aic = null; r.bic = null; r.deltaAic = null; }
      return { status: 'failed', reason: 'exactFit', fits, table, best: null };
    }
    // Any model that failed to fit (noProgress, notConverged, ...) may be the right one: nothing is ranked without it.
    const failed = INHIBITION_KINDS.filter(k => fits[k].status === 'failed').map(k => ({ kind: k, reason: fits[k].reason }));
    if (failed.length) {
      const table = INHIBITION_KINDS.map(row);
      for (const r of table) { r.aic = null; r.bic = null; r.deltaAic = null; }
      return { status: 'failed', reason: 'modelNotFitted', failed, fits, table, best: null };
    }
    if (!ranked.length) return { status: 'failed', reason: 'noModelFitted', fits, table: rest, best: null };
    return { status: 'ok', fits, table: [...ranked, ...rest], best: ranked[0].kind };
  }

  /**
   * bootstrap(fit, { B, seed, indices, level, control }) -> residual bootstrap of a fit() result.
   * Residuals e_i = sqrt(w_i)(y_i - fitted_i), centred and scaled by sqrt(n / df); each replicate is
   * y* = fitted + e*_i / sqrt(w_i) with e* drawn with replacement (seeded, rng above), refitted from
   * the original estimates with the same model, weights, fixed parameters and bounds. Replicates
   * whose refit is not 'ok' are counted (failed, by reason) and left out; caution 'manyFailed' when
   * more than 1% fail. Gives se (sd of the replicates, divisor B - 1), mean, bias (mean - estimate),
   * percentile limits (R quantile type 7) and the draws. B default 999 (at least 20), seed default 1.
   * indices: optional B arrays of n row numbers (0-based) used instead of the generator (checks).
   * Information beside the Gauss-Newton SEs; the reported interval stays profile().
   */
  function bootstrap(f, options) {
    if (options == null) options = {};
    if (!plain(options) || !f || f.status !== 'ok' || !f.pb || !f.se) return { status: 'failed', reason: !f || f.status !== 'ok' ? 'noFit' : 'badOptions' };
    const pb = f.pb, n = pb.n, model = pb.model, th = f.theta;
    let B = options.B ?? 999;
    const idx = options.indices;
    if (idx != null) {
      if (!Array.isArray(idx) || !idx.length || idx.some(r => !Array.isArray(r) || r.length !== n || r.some(v => !Number.isInteger(v) || v < 0 || v >= n))) return { status: 'failed', reason: 'badIndices' };
      B = idx.length;
    }
    if (!Number.isInteger(B) || B < 20 || B > 1e6) return { status: 'failed', reason: 'badB' };
    const seed = options.seed ?? 1, level = options.level ?? f.level;
    if (!fin(seed) || !(fin(level) && level > 0 && level < 1)) return { status: 'failed', reason: 'badOptions' };
    const g = new Array(model.names.length), fitted = pb.x.map(xi => model.f(xi, th, g));
    const sw = pb.w ? pb.w.map(Math.sqrt) : null;
    const e = pb.y.map((yi, i) => (sw ? sw[i] : 1) * (yi - fitted[i]));
    const mean = e.reduce((a, v) => a + v, 0) / n, sc = Math.sqrt(n / f.df), e2 = e.map(v => (v - mean) * sc);
    const names = f.covNames, start = {};
    model.names.forEach((nm, j) => { start[nm] = th[j]; });
    const opts = { weights: pb.w || undefined, fixed: Object.keys(pb.fixed).length ? pb.fixed : undefined, bounds: pb.bounds || undefined, starts: [start], level, control: options.control };
    const u = rng(seed), draws = Object.fromEntries(names.map(nm => [nm, []])), failed = {};
    let nFailed = 0;
    const ys = new Array(n);
    for (let r = 0; r < B; r++) {
      for (let i = 0; i < n; i++) {
        const k = idx ? idx[r][i] : Math.floor(u() * n);
        ys[i] = fitted[i] + e2[k] / (sw ? sw[i] : 1);
      }
      const fr = fit(model, pb.x, ys.slice(), opts);
      if (fr.status !== 'ok') { nFailed++; const why = fr.reason || fr.status; failed[why] = (failed[why] || 0) + 1; continue; }
      for (const nm of names) draws[nm].push(fr.estimates[nm]);
    }
    const used = B - nFailed;
    if (used < 20) return { status: 'failed', reason: 'tooManyFailed', B, failed };
    const out = { status: 'ok', B, used, failedCount: nFailed, failed, seed: idx ? null : seed, level, se: {}, mean: {}, bias: {}, percentile: {}, draws, caution: nFailed > 0.01 * B ? 'manyFailed' : null };
    const a = (1 - level) / 2;
    for (const nm of names) {
      const d = draws[nm], m = d.reduce((s, v) => s + v, 0) / used;
      out.mean[nm] = m; out.bias[nm] = m - f.estimates[nm];
      out.se[nm] = Math.sqrt(d.reduce((s, v) => s + (v - m) ** 2, 0) / (used - 1));
      const sorted = d.slice().sort((p, q) => p - q);
      out.percentile[nm] = { lo: q7(sorted, a), hi: q7(sorted, 1 - a) };
    }
    return out;
  }

  /**
   * diagnostics(fit) -> information only (catalogue row 10.23); nothing here changes the fit.
   *  cov, covNames, correlation: the Gauss-Newton covariance of the free parameters and its correlations.
   *  dependency[name] = 1 - 1/(C_ii (C^-1)_ii): the share of the parameter's gradient column explained
   *    by the others (uncentred R^2); ambiguous: true when any dependency > 0.9999.
   *  hougaard[name] = { skewness, class }: Hougaard's skewness of the estimate,
   *    g1_i = -s^4 sum_jkl L_ij L_ik L_il (W_jkl + W_kjl + W_ljk), W_jkl = sum_u F_uj H_u,kl,
   *    L = (F'F)^-1, F the weighted gradient and H the weighted second derivatives of the model,
   *    standardised by (s^2 L_ii)^(3/2). H by central differences of the analytic gradient.
   *    class (Ratkowsky 1990): |g| < 0.1 'closeToLinear', < 0.25 'reasonable', < 1 'apparent', else 'considerable'.
   *  weighting: OLS of log|weighted residual| on log|fitted| (rows with a zero residual or fitted
   *    value left out): slope, se, t, p (F(1, df) on t^2), df, n. A slope away from 0 says the spread
   *    of the weighted residuals still changes with the fitted value: the weighting may not suit the data.
   *    The weighting is never changed by this test.
   *  observed: the observed-information covariance s^2 A^-1, A = F'F - sum_u r_u H_u (half the Hessian of
   *    the weighted RSS; r the weighted residuals, H as above), with se; the screen's one labelled line
   *    "SE from observed information (as drc reports): information only". status 'notPositiveDefinite'
   *    when A has a non-positive pivot (no SE then). Never the reported SE (Gauss-Newton stays).
   * A fit with status 'boundary' and reason 'notIdentifiable' is accepted (its SEs are shown, labelled).
   */
  function diagnostics(f) {
    if (!f || !f.pb || !Array.isArray(f.cov) || !f.cov.length || !(f.status === 'ok' || (f.status === 'boundary' && f.reason === 'notIdentifiable'))) return { status: 'failed', reason: 'noFit' };
    const q = f.pb;   // a fit() result carries these; anything else is refused, never a throw
    if (!q.model || typeof q.model.f !== 'function' || !Array.isArray(q.free) || !Array.isArray(q.x) || !Array.isArray(q.y) || q.x.length !== q.n || !Array.isArray(f.theta) || !Array.isArray(f.covNames) || q.free.length !== f.cov.length || !fin(f.sigma) || !fin(f.level)) return { status: 'failed', reason: 'noFit' };
    const pb = f.pb, model = pb.model, free = pb.free, m = free.length, n = pb.n, th = f.theta.slice();
    const C = f.cov, s2 = f.sigma * f.sigma, names = f.covNames;
    const sw = pb.w ? pb.w.map(Math.sqrt) : pb.x.map(() => 1);
    const P = model.names.length, g = new Array(P), gp = new Array(P), gm = new Array(P);
    const F = [], fitted = [], H = [];
    for (let i = 0; i < n; i++) {
      fitted.push(model.f(pb.x[i], th, g));
      F.push(free.map(j => sw[i] * g[j]));
    }
    // second derivatives: column k by central differences of the analytic gradient, then symmetrised
    for (let i = 0; i < n; i++) H.push(Array.from({ length: m }, () => new Array(m).fill(0)));
    free.forEach((j, k) => {
      const h = 1e-4 * Math.max(Math.abs(th[j]), Math.sqrt(C[k][k]), 1e-8), t0 = th[j];
      for (let i = 0; i < n; i++) {
        th[j] = t0 + h; model.f(pb.x[i], th, gp);
        th[j] = t0 - h; model.f(pb.x[i], th, gm);
        th[j] = t0;
        for (let a = 0; a < m; a++) H[i][a][k] = sw[i] * (gp[free[a]] - gm[free[a]]) / (2 * h);
      }
    });
    for (let i = 0; i < n; i++) for (let a = 0; a < m; a++) for (let b = a + 1; b < m; b++) { const v = (H[i][a][b] + H[i][b][a]) / 2; H[i][a][b] = v; H[i][b][a] = v; }
    const L = C.map(row => row.map(v => v / s2));
    const correlation = C.map((row, a) => row.map((v, b) => v / Math.sqrt(C[a][a] * C[b][b])));
    const dependency = {}, hougaard = {};
    const W = Array.from({ length: m }, () => Array.from({ length: m }, () => new Array(m).fill(0)));
    for (let a = 0; a < m; a++) for (let b = 0; b < m; b++) for (let c = 0; c < m; c++) {
      let s = 0;
      for (let i = 0; i < n; i++) s += F[i][a] * H[i][b][c];
      W[a][b][c] = s;
    }
    names.forEach((nm, a) => {
      let jj = 0;
      for (let i = 0; i < n; i++) jj += F[i][a] * F[i][a];
      dependency[nm] = 1 - 1 / (L[a][a] * jj);   // C_ii (C^-1)_ii = L_ii (F'F)_ii
      let g1 = 0;
      for (let j = 0; j < m; j++) for (let k = 0; k < m; k++) for (let l = 0; l < m; l++) g1 += L[a][j] * L[a][k] * L[a][l] * (W[j][k][l] + W[k][j][l] + W[l][j][k]);
      const sk = -s2 * s2 * g1 / (s2 * L[a][a]) ** 1.5, ab = Math.abs(sk);
      hougaard[nm] = { skewness: sk, class: ab < 0.1 ? 'closeToLinear' : ab < 0.25 ? 'reasonable' : ab < 1 ? 'apparent' : 'considerable' };
    });
    // test of the weighting
    const X = [], Y = [];
    for (let i = 0; i < n; i++) {
      const r = sw[i] * (pb.y[i] - fitted[i]);
      if (r !== 0 && fitted[i] !== 0) { X.push(Math.log(Math.abs(fitted[i]))); Y.push(Math.log(Math.abs(r))); }
    }
    let weighting = { status: 'notComputed', n: X.length };
    const k = X.length;
    if (k >= 3) {
      const mx = X.reduce((a, v) => a + v, 0) / k, my = Y.reduce((a, v) => a + v, 0) / k;
      let sxx = 0, sxy = 0;
      for (let i = 0; i < k; i++) { sxx += (X[i] - mx) ** 2; sxy += (X[i] - mx) * (Y[i] - my); }
      if (sxx > 0) {
        const slope = sxy / sxx, icpt = my - slope * mx;
        let rss = 0;
        for (let i = 0; i < k; i++) rss += (Y[i] - icpt - slope * X[i]) ** 2;
        const df = k - 2, se = Math.sqrt(rss / df / sxx), t = slope / se, tc = tInv(1 - (1 - f.level) / 2, df);
        weighting = { status: 'ok', slope, se, t, p: typeof fSf === 'function' ? fSf(t * t, 1, df) : null, lo: slope - tc * se, hi: slope + tc * se, df, n: k };
      }
    }
    // observed information: A = F'F - sum r_u H_u, inverted by Cholesky
    const A = Array.from({ length: m }, () => new Array(m).fill(0));
    for (let i = 0; i < n; i++) {
      const r = sw[i] * (pb.y[i] - fitted[i]);
      for (let a = 0; a < m; a++) for (let b = 0; b < m; b++) A[a][b] += F[i][a] * F[i][b] - r * H[i][a][b];
    }
    const Ainv = spdInverse(A);
    const observed = Ainv ? { status: 'ok', cov: Ainv.map(row => row.map(v => s2 * v)), covNames: names.slice(), se: Object.fromEntries(names.map((nm, a) => [nm, Math.sqrt(s2 * Ainv[a][a])])) } : { status: 'notPositiveDefinite' };
    return { status: 'ok', cov: C.map(r => r.slice()), covNames: names.slice(), correlation, dependency, ambiguous: Object.values(dependency).some(v => v > 0.9999), hougaard, weighting, observed };
  }

  // inverse of a symmetric positive definite matrix by Cholesky; null when a pivot is not positive
  function spdInverse(A) {
    const m = A.length, L = Array.from({ length: m }, () => new Array(m).fill(0));
    for (let j = 0; j < m; j++) {
      let d = A[j][j];
      for (let k = 0; k < j; k++) d -= L[j][k] * L[j][k];
      if (!(d > 1e-14 * Math.abs(A[j][j]) && d > 0)) return null;
      L[j][j] = Math.sqrt(d);
      for (let i = j + 1; i < m; i++) { let v = A[i][j]; for (let k = 0; k < j; k++) v -= L[i][k] * L[j][k]; L[i][j] = v / L[j][j]; }
    }
    const inv = Array.from({ length: m }, () => new Array(m).fill(0));
    for (let c = 0; c < m; c++) {
      const z = new Array(m);
      for (let i = 0; i < m; i++) { let v = i === c ? 1 : 0; for (let k = 0; k < i; k++) v -= L[i][k] * z[k]; z[i] = v / L[i][i]; }
      for (let i = m - 1; i >= 0; i--) { let v = z[i]; for (let k = i + 1; k < m; k++) v -= L[k][i] * inv[k][c]; inv[i][c] = v / L[i][i]; }
    }
    return inv;
  }

  return { fitShared, fitInhibition, compareInhibition, information, bootstrap, diagnostics, rng };
}
