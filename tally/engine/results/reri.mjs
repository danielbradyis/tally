// Tally engine, results: interaction on the additive scale (catalogue row 13.16): RERI, the attributable proportion (AP)
// and the synergy index (S), beside the multiplicative interaction, for two binary exposures in a logistic model.
// MIT, Copyright (c) 2026 Daniel Brady. Clean-room, from Rothman (1986), Hosmer and Lemeshow (1992) Epidemiology 3:452-456
// (delta-method intervals) and Knol and VanderWeele (2012) Int J Epidemiol 41:514-520 (reporting); formulas only.
// Model logit P = b0 + b1 A + b2 B + b3 A B (+ covariates). With RR11 = exp(b1 + b2 + b3), RR10 = exp(b1), RR01 = exp(b2):
//   RERI = RR11 - RR10 - RR01 + 1;  AP = RERI / RR11;  S = (RR11 - 1) / (RR10 + RR01 - 2)
//   intervals by the delta method from the covariance of (b1, b2, b3): RERI and AP on their own scale, S on the log
//   scale (Hosmer and Lemeshow); multiplicative interaction exp(b3) with its Wald interval
// G13-E1 (C): reriMover, the MOVER interval of RERI (Zou 2008), beside the delta interval; DECISIONS.md.
// Odds ratios approximate risk ratios only when the outcome is rare (warning odds_ratios_used, always given).
// Input either { estimates: { a, b, ab }, covariance: 3 x 3 (order a, b, ab) } from any fitted model, or
// { outcome, a, b, covariates: { name: list } } rows, fitted here by logistic regression (Newton-Raphson, at most 100
// steps, tolerance 1e-12 on the change in deviance).
// Reference: test/refs-sb2.json (statsmodels 0.15 Logit for the fit; the delta method written separately in NumPy).
//   createReri({ dist }).reri(input, { level })
// Refusals { ok: false, analysis: 'reri', reason }: input_missing, bad_estimates, bad_covariance, outcome_not_0_or_1,
// exposure_not_0_or_1, too_many_covariates (above 50), lengths_differ, (numbers() reasons), too_few_rows, cell_empty (a cell of A x B with no rows or no
// events), fit_not_converged, separation, bad_level, s_undefined (RR10 + RR01 = 2: S is null with this reason, not a refusal).
import { refuse, numbers, plain, isList, fin } from './sbkit.mjs';

const ID = 'reri';
function invert(M) {   // Gauss-Jordan with partial pivoting; null when singular
  const n = M.length, A = M.map((r, i) => [...r, ...Array.from({ length: n }, (_, j) => (i === j ? 1 : 0))]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
    if (!(Math.abs(A[p][c]) > 1e-13)) return null;
    [A[c], A[p]] = [A[p], A[c]];
    const d = A[c][c];
    for (let k = 0; k < 2 * n; k++) A[c][k] /= d;
    for (let r = 0; r < n; r++) if (r !== c) { const f = A[r][c]; if (f) for (let k = 0; k < 2 * n; k++) A[r][k] -= f * A[c][k]; }
  }
  return A.map(r => r.slice(n));
}
function logistic(X, y) {
  const n = X.length, p = X[0].length;
  let b = new Array(p).fill(0), dev = Infinity;
  for (let it = 0; it < 100; it++) {
    const H = Array.from({ length: p }, () => new Array(p).fill(0)), g = new Array(p).fill(0);
    let d = 0;
    for (let i = 0; i < n; i++) {
      let eta = 0; for (let j = 0; j < p; j++) eta += X[i][j] * b[j];
      const mu = 1 / (1 + Math.exp(-eta)), w = mu * (1 - mu);
      d += -2 * (y[i] ? Math.log(Math.max(mu, 1e-300)) : Math.log(Math.max(1 - mu, 1e-300)));
      for (let j = 0; j < p; j++) { g[j] += X[i][j] * (y[i] - mu); for (let k = 0; k < p; k++) H[j][k] += w * X[i][j] * X[i][k]; }
    }
    const Hi = invert(H);
    if (!Hi) return { reason: 'separation' };
    if (Math.abs(dev - d) < 1e-12 * (1 + Math.abs(d))) return { coef: b, cov: Hi, deviance: d };
    dev = d;
    b = b.map((v, j) => v + Hi[j].reduce((s, h, k) => s + h * g[k], 0));
    if (b.some(v => !Number.isFinite(v) || Math.abs(v) > 50)) return { reason: 'separation' };
  }
  return { reason: 'fit_not_converged' };
}
export function createReri({ dist }) {
  function reri(input, options = {}) {
    const q = plain(input) ? input : {}, o = plain(options) ? options : {};
    const level = o.level === undefined ? 0.95 : o.level;
    if (!(typeof level === 'number' && level > 0.5 && level < 1)) return refuse(ID, 'bad_level');
    let b, V, source, n = null;
    if (q.estimates !== undefined) {
      const e = plain(q.estimates) ? q.estimates : {};
      if (![e.a, e.b, e.ab].every(v => fin(v) && Math.abs(v) < 50)) return refuse(ID, 'bad_estimates');
      const C = q.covariance;
      if (!isList(C) || C.length !== 3 || !Array.from(C).every(r => isList(r) && r.length === 3 && Array.from(r).every(v => fin(v) && Math.abs(v) < 1e10))) return refuse(ID, 'bad_covariance');
      V = Array.from(C, r => Array.from(r));
      if (V.some((r, i) => r[i] < 0 || r.some((v, j) => Math.abs(v - V[j][i]) > 1e-9 * (1 + Math.abs(v))))) return refuse(ID, 'bad_covariance');
      b = [e.a, e.b, e.ab]; source = 'estimates';
    } else if (q.outcome !== undefined) {
      const y = numbers(q.outcome), A = numbers(q.a), B = numbers(q.b);
      for (const [k, v] of [['outcome', y], ['a', A], ['b', B]]) if (v.reason) return refuse(ID, v.reason, { column: k });
      n = y.values.length;
      if (A.values.length !== n || B.values.length !== n) return refuse(ID, 'lengths_differ');
      if (y.values.some(v => v !== 0 && v !== 1)) return refuse(ID, 'outcome_not_0_or_1');
      if ([...A.values, ...B.values].some(v => v !== 0 && v !== 1)) return refuse(ID, 'exposure_not_0_or_1');
      const cov = [];
      if (q.covariates !== undefined) {
        if (!plain(q.covariates)) return refuse(ID, 'covariates_not_columns');
        for (const k of Object.keys(q.covariates)) { const v = numbers(q.covariates[k]); if (v.reason) return refuse(ID, v.reason, { column: k }); if (v.values.length !== n) return refuse(ID, 'lengths_differ', { column: k }); cov.push(v.values); }
      }
      if (cov.length > 50) return refuse(ID, 'too_many_covariates');
      if (n < 4 + cov.length + 2) return refuse(ID, 'too_few_rows');
      // covariates centred and scaled for the fit (b1..b3 and their covariance are unchanged); their coefficients scaled back
      const cm = cov.map(c => c.reduce((s, v) => s + v, 0) / n), cs = cov.map((c, k) => Math.sqrt(c.reduce((s, v) => s + (v - cm[k]) ** 2, 0) / n) || 1);
      const covZ = cov.map((c, k) => c.map(v => (v - cm[k]) / cs[k]));
      for (const ca of [0, 1]) for (const cb of [0, 1]) {
        const idx = y.values.map((_, i) => i).filter(i => A.values[i] === ca && B.values[i] === cb);
        if (!idx.length || !idx.some(i => y.values[i] === 1)) return refuse(ID, 'cell_empty', { a: ca, b: cb });
      }
      const X = y.values.map((_, i) => [1, A.values[i], B.values[i], A.values[i] * B.values[i], ...covZ.map(c => c[i])]);
      const f = logistic(X, y.values);
      if (f.reason) return refuse(ID, f.reason);
      b = f.coef.slice(1, 4); V = [1, 2, 3].map(i => [1, 2, 3].map(j => f.cov[i][j])); source = 'logistic_fit';
      var coefficients = f.coef.slice(0, 4).concat(f.coef.slice(4).map((v, k) => v / cs[k]));
      coefficients[0] -= f.coef.slice(4).reduce((s, v, k) => s + v * cm[k] / cs[k], 0);
    } else return refuse(ID, 'input_missing');
    const [b1, b2, b3] = b, r11 = Math.exp(b1 + b2 + b3), r10 = Math.exp(b1), r01 = Math.exp(b2), z = -dist.normInv((1 - level) / 2);
    const quad = g => { let s = 0; for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) s += g[i] * V[i][j] * g[j]; return Math.max(0, s); };
    const R = r11 - r10 - r01 + 1, gR = [r11 - r10, r11 - r01, r11], seR = Math.sqrt(quad(gR));
    const AP = R / r11, gA = [(r11 - r10) / r11 - AP, (r11 - r01) / r11 - AP, 1 - AP], seA = Math.sqrt(quad(gA));
    let S = null, sReason;
    const den = r10 + r01 - 2;
    if (Math.abs(den) > 1e-12 && (r11 - 1) / den > 0) {
      S = (r11 - 1) / den;
      const gS = [r11 / (r11 - 1) - r10 / den, r11 / (r11 - 1) - r01 / den, r11 / (r11 - 1)], seL = Math.sqrt(quad(gS));
      S = { estimate: S, interval: [S * Math.exp(-z * seL), S * Math.exp(z * seL)], seLog: seL };
    } else sReason = 's_undefined';
    // MOVER (Zou 2008; DECISIONS.md, C): Wald limits of RR11, RR10, RR01 on the log scale, correlations of the log-scale combinations
    const cmb = [[1, 1, 1], [1, 0, 0], [0, 1, 0]], cv = (u, w) => { let s = 0; for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) s += u[i] * V[i][j] * w[j]; return s; };
    const sv = cmb.map(u => Math.sqrt(Math.max(0, cv(u, u)))), th = [r11, r10, r01], lo = th.map((v, i) => v * Math.exp(-z * sv[i])), up = th.map((v, i) => v * Math.exp(z * sv[i]));
    let reriMover = null, moverReason;
    if (sv.some(v => !(v > 0))) moverReason = 'correlation_undefined';
    else {
      const rc = [[0, 1], [0, 2], [1, 2]].map(([i, j]) => cv(cmb[i], cmb[j]) / (sv[i] * sv[j])), [c12, c13, c23] = rc;
      const root = (d1, d2, d3) => Math.sqrt(Math.max(0, d1 * d1 + d2 * d2 + d3 * d3 - 2 * c12 * d1 * d2 - 2 * c13 * d1 * d3 + 2 * c23 * d2 * d3));
      reriMover = { estimate: R, interval: [R - root(r11 - lo[0], up[1] - r10, up[2] - r01), R + root(up[0] - r11, r10 - lo[1], r01 - lo[2])], level, method: 'mover_zou_2008', correlations: rc };
    }
    const seM = Math.sqrt(Math.max(0, V[2][2]));
    return { ok: true, analysis: ID, source, n, level, ...(coefficients ? { coefficients } : {}), rr11: r11, rr10: r10, rr01: r01,
      reri: { estimate: R, se: seR, interval: [R - z * seR, R + z * seR] }, ap: { estimate: AP, se: seA, interval: [AP - z * seA, AP + z * seA] },
      reriMover, ...(moverReason ? { reriMoverReason: moverReason } : {}),
      synergy: S, ...(sReason ? { synergyReason: sReason } : {}),
      multiplicative: { estimate: Math.exp(b3), interval: [Math.exp(b3 - z * seM), Math.exp(b3 + z * seM)] }, warnings: ['odds_ratios_used'] };
  }
  return { reri };
}
