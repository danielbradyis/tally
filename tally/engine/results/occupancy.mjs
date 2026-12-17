// Tally engine, results: single-season occupancy (catalogue row 18.10), constant or with site covariates on occupancy (psi)
// and site or survey covariates on detection (p), logit links, by maximum likelihood.
// MIT, Copyright (c) 2026 Daniel Brady. Clean-room, from MacKenzie, Nichols, Lachman, Droege, Royle and Langtimm (2002)
// Ecology 83:2248-2255 (the likelihood); formulas only.
//   Site i, surveys j with a record (0 or 1; null for a survey not made): with psi_i = expit(x_i' b), p_ij = expit(w_ij' a),
//     detected at least once: L_i = psi_i prod_j p_ij^y_ij (1 - p_ij)^(1 - y_ij)
//     never detected:         L_i = psi_i prod_j (1 - p_ij) + (1 - psi_i).
//   Maximum likelihood by BFGS with the analytic gradient from several starts (./mlkit.mjs; convergence stated in the
//   result); covariates are centred and scaled inside the fit and the coefficients and their covariance mapped back exactly
//   to the scale given. Standard errors from the Hessian (central differences of the analytic gradient). With no covariates,
//   psi and p are also given on the probability scale (delta method; intervals back-transformed from the logit scale).
//   Warnings: low_detection when the mean estimated p is below 0.3 (the catalogue's rule); at_boundary when a coefficient on
//   the internal scale is beyond +/- 12 (its standard error is null).
// createOccupancy({ dist }).occupancy({ detections, siteCovariates, surveyCovariates }, { psi, p, level })
//   detections: rows of sites, columns of surveys. siteCovariates: { name: one value per site }. surveyCovariates:
//   { name: rows of sites, columns of surveys } (a value may be missing only where the survey was not made).
//   options psi: names of site covariates; p: names of site or survey covariates (default none: constant).
// Not built: the global-model goodness-of-fit test (MacKenzie and Bailey 2004), multi-season and false-positive models.
// Refusals { ok: false, analysis: 'occupancy', reason }: detections_missing, row_not_a_list, rows_differ_in_length,
// bad_detection (not 0, 1 or missing), too_large (more than 1e5 cells, more than 10 covariates on one part, cells x parameters over 4e5), no_detections,
// too_few_sites (fewer than covariates + 3), bad_covariates, unknown_covariate, bad_name, covariate_length_differs,
// covariate_missing, covariate_not_numbers, covariate_no_spread, not_converged, bad_level.
import { refuse, isList, fin, plain } from './sbkit.mjs';
import { minimise, covariance, expit, CONVERGENCE } from './mlkit.mjs';

const ID = 'occupancy', MAX_CELLS = 1e5, MAX_WORK = 4e5, MAX_COV = 10, EDGE = 12;
const missing = v => v === null || v === undefined || (typeof v === 'number' && Number.isNaN(v));
const logExpit = x => (x >= 0 ? -Math.log1p(Math.exp(-x)) : x - Math.log1p(Math.exp(x)));

export function createOccupancy({ dist }) {
  function occupancy(input, options = {}) {
    const q = plain(input) ? input : isList(input) ? { detections: input } : {}, o = plain(options) ? options : {};
    const level = o.level === undefined || o.level === null ? 0.95 : o.level;
    if (!fin(level) || level <= 0 || level >= 1) return refuse(ID, 'bad_level');
    const Y = q.detections;
    if (!isList(Y) || !Y.length) return refuse(ID, 'detections_missing');
    if (!Array.from(Y).every(isList)) return refuse(ID, 'row_not_a_list');
    const S = Y.length, J = Y[0].length;
    if (!J) return refuse(ID, 'detections_missing');
    if (S * J > MAX_CELLS) return refuse(ID, 'too_large', { cells: S * J, max: MAX_CELLS });
    const y = new Int8Array(S * J);   // -1 not surveyed
    let detSites = 0, surveyed = 0;
    for (let i = 0; i < S; i++) {
      const r = Y[i]; if (r.length !== J) return refuse(ID, 'rows_differ_in_length', { row: i + 1 });
      let d = 0;
      for (let j = 0; j < J; j++) {
        const v = r[j];
        if (missing(v)) { y[i * J + j] = -1; continue; }
        if (v !== 0 && v !== 1) return refuse(ID, 'bad_detection', { row: i + 1 });
        y[i * J + j] = v; d |= v; surveyed++;
      }
      detSites += d;
    }
    if (!detSites) return refuse(ID, 'no_detections');
    const sc = q.siteCovariates, vc = q.surveyCovariates;
    for (const c of [sc, vc]) if (c !== undefined && c !== null && !plain(c)) return refuse(ID, 'bad_covariates');
    const names = (v, what) => {
      if (v === undefined || v === null) return [];
      if (!isList(v) || v.length > MAX_COV) return refuse(ID, v && v.length > MAX_COV ? 'too_large' : 'bad_covariates', { what });
      const a = Array.from(v, String);
      if (a.some(s => s === '__proto__')) return refuse(ID, 'bad_name', { what });
      if (new Set(a).size !== a.length) return refuse(ID, 'bad_covariates', { what });
      return a;
    };
    const psiN = names(o.psi, 'psi'); if (psiN.ok === false) return psiN;
    const pN = names(o.p, 'p'); if (pN.ok === false) return pN;
    // a covariate as a Float64Array over cells (site covariates repeated over surveys) for p, or over sites for psi
    const col = (name, forP) => {
      if (sc && Object.hasOwn(sc, name)) {
        const v = sc[name];
        if (!isList(v) || v.length !== S) return refuse(ID, 'covariate_length_differs', { covariate: name });
        const out = new Float64Array(forP ? S * J : S);
        for (let i = 0; i < S; i++) {
          const x = v[i];
          if (missing(x)) return refuse(ID, 'covariate_missing', { covariate: name, row: i + 1 });
          if (!fin(x) || Math.abs(x) > 1e12) return refuse(ID, 'covariate_not_numbers', { covariate: name });
          if (forP) for (let j = 0; j < J; j++) out[i * J + j] = x; else out[i] = x;
        }
        return out;
      }
      if (forP && vc && Object.hasOwn(vc, name)) {
        const v = vc[name];
        if (!isList(v) || v.length !== S) return refuse(ID, 'covariate_length_differs', { covariate: name });
        const out = new Float64Array(S * J);
        for (let i = 0; i < S; i++) {
          const r = v[i]; if (!isList(r) || r.length !== J) return refuse(ID, 'covariate_length_differs', { covariate: name });
          for (let j = 0; j < J; j++) {
            const x = r[j];
            if (missing(x)) { if (y[i * J + j] >= 0) return refuse(ID, 'covariate_missing', { covariate: name, row: i + 1 }); continue; }
            if (!fin(x) || Math.abs(x) > 1e12) return refuse(ID, 'covariate_not_numbers', { covariate: name });
            out[i * J + j] = x;
          }
        }
        return out;
      }
      return refuse(ID, 'unknown_covariate', { covariate: name, part: forP ? 'p' : 'psi' });
    };
    // centre and scale over the cells used: psi over all sites, p over surveyed cells
    const scale = (arr, use) => {
      let m = 0, c = 0; for (let k = 0; k < arr.length; k++) if (use(k)) { m += arr[k]; c++; } m /= c;
      let s = 0; for (let k = 0; k < arr.length; k++) if (use(k)) s += (arr[k] - m) ** 2; s = Math.sqrt(s / c);
      return { m, s };
    };
    const Xpsi = [], Spsi = [], Xp = [], Sp = [];
    for (const nm of psiN) { const a = col(nm, false); if (a.ok === false) return a; const t = scale(a, () => true);
      if (!(t.s > 0)) return refuse(ID, 'covariate_no_spread', { covariate: nm }); for (let k = 0; k < a.length; k++) a[k] = (a[k] - t.m) / t.s; Xpsi.push(a); Spsi.push(t); }
    for (const nm of pN) { const a = col(nm, true); if (a.ok === false) return a; const t = scale(a, k => y[k] >= 0);
      if (!(t.s > 0)) return refuse(ID, 'covariate_no_spread', { covariate: nm }); for (let k = 0; k < a.length; k++) a[k] = (a[k] - t.m) / t.s; Xp.push(a); Sp.push(t); }
    const kb = 1 + Xpsi.length, ka = 1 + Xp.length, np = kb + ka;
    if (S * J * np > MAX_WORK) return refuse(ID, 'too_large', { work: S * J * np, max: MAX_WORK });
    if (S < np + 1) return refuse(ID, 'too_few_sites', { min: np + 1 });
    const eta = new Float64Array(S * J);
    const nllGrad = (x, wantGrad) => {
      const g = wantGrad ? new Array(np).fill(0) : null;
      let ll = 0;
      for (let k = 0; k < S * J; k++) if (y[k] >= 0) { let e = x[kb]; for (let c = 0; c < Xp.length; c++) e += x[kb + 1 + c] * Xp[c][k]; eta[k] = e; }
      for (let i = 0; i < S; i++) {
        let eb = x[0]; for (let c = 0; c < Xpsi.length; c++) eb += x[1 + c] * Xpsi[c][i];
        const psi = expit(eb), lpsi = logExpit(eb), l1psi = logExpit(-eb);
        let det = 0, any = 0, lq = 0;
        for (let j = 0; j < J; j++) { const k = i * J + j; if (y[k] < 0) continue; any = 1; det |= y[k]; lq += logExpit(-eta[k]); }
        if (!any) continue;
        if (det) {
          ll += lpsi;
          for (let j = 0; j < J; j++) { const k = i * J + j; if (y[k] < 0) continue; ll += y[k] ? logExpit(eta[k]) : logExpit(-eta[k]);
            if (g) { const r = y[k] - expit(eta[k]); g[kb] -= r; for (let c = 0; c < Xp.length; c++) g[kb + 1 + c] -= r * Xp[c][k]; } }
          if (g) { const r = 1 - psi; g[0] -= r; for (let c = 0; c < Xpsi.length; c++) g[1 + c] -= r * Xpsi[c][i]; }
        } else {
          // log(psi Q + 1 - psi), Q = prod (1 - p), in logs
          const a1 = lpsi + lq, a2 = l1psi, mx = Math.max(a1, a2), lL = mx + Math.log(Math.exp(a1 - mx) + Math.exp(a2 - mx));
          ll += lL;
          if (g) {
            const wQ = Math.exp(a1 - lL);   // psi Q / L
            const dpsi = wQ * (1 - psi) - Math.exp(a2 - lL) * psi;   // d log L / d eta_psi = psi (1 - psi)(Q - 1) / L
            g[0] -= dpsi; for (let c = 0; c < Xpsi.length; c++) g[1 + c] -= dpsi * Xpsi[c][i];
            for (let j = 0; j < J; j++) { const k = i * J + j; if (y[k] < 0) continue; const r = -wQ * expit(eta[k]);
              g[kb] -= r; for (let c = 0; c < Xp.length; c++) g[kb + 1 + c] -= r * Xp[c][k]; }
          }
        }
      }
      return wantGrad ? g : -ll;
    };
    const f = x => (x.every(v => Math.abs(v) < 40) ? nllGrad(x, false) : Infinity), gr = x => nllGrad(x, true);
    const starts = [[0, 0], [1.4, -0.85], [-0.85, 0.85], [2, 1.4]].map(([b, a]) => { const s = new Array(np).fill(0); s[0] = b; s[kb] = a; return s; });
    const M = minimise(f, starts, { grad: gr });
    if (!M.converged) return refuse(ID, 'not_converged', { starts: M.starts });
    const V = covariance(f, M.x, gr);
    // back to the scale given: intercept b0 - sum b_c m_c / s_c, slope b_c / s_c (a linear map T; covariance T V T')
    const T = Array.from({ length: np }, () => new Array(np).fill(0));
    const mapPart = (off, St) => { T[off][off] = 1; St.forEach((t, c) => { T[off + 1 + c][off + 1 + c] = 1 / t.s; T[off][off + 1 + c] = -t.m / t.s; }); };
    mapPart(0, Spsi); mapPart(kb, Sp);
    const est = T.map(r => r.reduce((s, v, j) => s + v * M.x[j], 0));
    const Vo = V ? T.map(r => T.map(c => r.reduce((s, v, a) => s + v * c.reduce((t, w, b) => t + w * V[a][b], 0), 0))) : null;
    const z = -dist.normInv((1 - level) / 2), edge = M.x.map(v => Math.abs(v) > EDGE);
    const coef = (i, name) => { const se = Vo && !edge[i] && Vo[i][i] > 0 ? Math.sqrt(Vo[i][i]) : null;
      return { term: name, estimate: est[i], se, interval: se === null ? null : [est[i] - z * se, est[i] + z * se] }; };
    const psiCoef = [coef(0, '(intercept)'), ...psiN.map((n, c) => coef(1 + c, n))], pCoef = [coef(kb, '(intercept)'), ...pN.map((n, c) => coef(kb + 1 + c, n))];
    nllGrad(M.x, false);   // eta at the estimate
    let sumP = 0; for (let k = 0; k < S * J; k++) if (y[k] >= 0) sumP += expit(eta[k]);
    const meanP = sumP / surveyed, warnings = [];
    if (meanP < 0.3) warnings.push('low_detection');
    if (edge.some(Boolean)) warnings.push('at_boundary');
    if (!V) warnings.push('standard_errors_unavailable');
    const real = (c) => { const b = c.estimate, p = expit(b); return { estimate: p, se: c.se === null ? null : c.se * p * (1 - p), interval: c.interval && c.interval.map(expit) }; };
    const logLik = -M.value;
    return { ok: true, sites: S, surveys: J, surveyed, sitesDetected: detSites, naiveOccupancy: detSites / S, level,
      psi: psiCoef, p: pCoef, ...(psiN.length || pN.length ? {} : { psiProbability: real(psiCoef[0]), pProbability: real(pCoef[0]) }),
      meanDetection: meanP, logLik, parametersCount: np, aic: -2 * logLik + 2 * np, link: 'logit',
      convergence: { ...M.starts, rule: CONVERGENCE }, warnings };
  }
  return { occupancy };
}
