// Tally engine, results: quantal dose-response with a natural (background, control) response rate (catalogue row 8.31).
// MIT, Copyright (c) 2026 Daniel Brady. Clean-room, from Finney (1971) Probit Analysis, 3rd ed., ch. 7 (natural mortality,
// Abbott's formula in the likelihood) and ch. 4 (fiducial limits by Fieller's theorem); Abbott (1925) J Econ Entomol 18:265.
// Formulas only.
//   P(response at x) = C + (1 - C) F(a + b x),  F the normal (probit) or logistic (logit) distribution function, x = the dose on
//   the chosen scale (log10 dose by default; a dose of 0 on a log scale is a control row, P = C). C is estimated jointly with a and
//   b by maximum likelihood (Fisher scoring with step halving), or fixed at a stated value (natural: number in [0, 0.95]).
//   logLik is the full binomial log-likelihood (with log C(n, r), as R and statsmodels report it).
//   Covariance: the inverse of the expected information sum n_i g_i g_i' / (P_i (1 - P_i)), g = dP/d(a, b, C) (Finney's weights).
//   Heterogeneity (option heterogeneity: true): covariance x chi2 / df (Pearson chi-square over the rows) and t(df) for z, as
//   Finney 4.6; by default not applied and the goodness-of-fit chi-square is reported beside.
//   EDp (p percent of the response above the natural rate, F(a + b x) = p / 100): x_p = (q(p) - a) / b.
//   Delta-method SE: sqrt(v_aa + 2 x_p v_ab + x_p^2 v_bb) / |b|, Wald limits x_p -/+ c se.
//   Fiducial limits (Fieller): the theta with (a + b theta - q)^2 <= c^2 (v_aa + 2 theta v_ab + theta^2 v_bb); bounded only when
//   b^2 > c^2 v_bb (g = c^2 v_bb / b^2 < 1), otherwise open (lower and upper null). On a log scale every limit is also given as dose.
//   C estimated at the boundary 0: the model is refitted with C fixed at 0 and natural.atBoundary is true (its SE is null).
// Input { dose, n, responders } (one row per group of n subjects; rows with the same dose allowed).
// Options: link 'probit' (default) | 'logit'; scale 'log10' (default) | 'ln' | 'linear'; natural 'estimate' (default) | number;
//   p: list of percentages in (0, 100), default [50], at most 20; level (0.5, 1), default 0.95; heterogeneity boolean.
// Refusals { ok: false, analysis: 'natural_response', reason }: numbers() reasons with column, lengths_differ, bad_n (not a whole
//   number >= 1), bad_responders (not a whole number 0..n), negative_dose, too_large (above 10000 rows), too_few_doses (fewer
//   than 3 distinct doses above the control, 2 with C fixed), doses_tie_by_rounding, no_spread (no response or all responding),
//   bad_link, bad_scale, bad_natural, bad_p, bad_level, bad_heterogeneity, not_converged, information_singular, no_slope,
//   control_responses_with_zero_natural (C fixed at 0 while a control row responded), separation (fix 1: the fit fails with
//   every dose row's F within 1e-12 of 0 or 1). The Wald interval of C is cut at 0 and 1.
// Warnings (fix 1, Finney 4.4): slope_not_significant when Finney's g = c^2 v_bb / b^2 >= 1 (the slope's interval holds 0; the
//   fiducial limits are open and each EDp's delta limits are flagged, deltaFlagged true); g_large when 0.1 < g < 1 (the delta
//   limits then differ noticeably from the fiducial ones, which are to be preferred).
import { refuse, numbers, plain, lchoose } from './sbkit.mjs';
import { nearTies } from './zerotest.mjs';
import { spdInverse, cdf, guard } from './sb21kit.mjs';

const ID = 'natural_response', MAX_ROWS = 10000;
export function createNaturalResponse({ dist }) {
  function fitModel(x, n, r, ctrl, L, fixedC, start) {
    // parameters (a, b) or (a, b, C); P per row; log-likelihood, score and expected information
    const k = fixedC === null ? 3 : 2, m = x.length;
    const eval_ = th => {
      const C = fixedC === null ? th[2] : fixedC;
      let ll = 0; const P = new Float64Array(m), G = [];
      for (let i = 0; i < m; i++) {
        let Fi, fi;
        if (ctrl[i]) { Fi = 0; fi = 0; } else { const e = th[0] + th[1] * x[i]; Fi = L.F(e); fi = L.f(e); }
        const p = C + (1 - C) * Fi; P[i] = p;
        if (r[i] > 0) ll += r[i] * Math.log(p);
        if (r[i] < n[i]) ll += (n[i] - r[i]) * Math.log(ctrl[i] ? 1 - C : (1 - C) * L.Fc(th[0] + th[1] * x[i]));
        G.push(k === 3 ? [(1 - C) * fi, (1 - C) * fi * (ctrl[i] ? 0 : x[i]), 1 - Fi] : [(1 - C) * fi, (1 - C) * fi * (ctrl[i] ? 0 : x[i])]);
      }
      return { ll, P, G };
    };
    const infoOf = (P, G) => {
      const I = Array.from({ length: k }, () => new Array(k).fill(0)), U = new Array(k).fill(0);
      for (let i = 0; i < m; i++) {
        const v = P[i] * (1 - P[i]); if (!(v > 0)) continue;
        const w = n[i] / v, s = (r[i] - n[i] * P[i]) / v;
        for (let a = 0; a < k; a++) { U[a] += s * G[i][a]; for (let b = 0; b < k; b++) I[a][b] += w * G[i][a] * G[i][b]; }
      }
      return { I, U };
    };
    let th = start.slice(0, k), cur = eval_(th), it = 0, done = false;
    if (!Number.isFinite(cur.ll)) return { reason: 'not_converged' };
    for (; it < 200 && !done; it++) {   // at most 200 scoring steps of rows x 9 work (10000 rows: about 1 s)
      const { I, U } = infoOf(cur.P, cur.G), V = spdInverse(I);
      if (!V) return { reason: 'information_singular', th };
      let step = V.map(row => row.reduce((s, v, j) => s + v * U[j], 0));
      if (k === 3 && th[2] <= 0 && step[2] < 0) {   // C held at its bound 0 this step: the scoring step of (a, b) alone
        const V2 = spdInverse([[I[0][0], I[0][1]], [I[1][0], I[1][1]]]);
        if (!V2) return { reason: 'information_singular', th };
        step = [V2[0][0] * U[0] + V2[0][1] * U[1], V2[1][0] * U[0] + V2[1][1] * U[1], 0];
      }
      let t = 1, next = null;
      for (let h = 0; h < 60; h++, t /= 2) {
        const cand = th.map((v, j) => v + t * step[j]);
        if (k === 3) cand[2] = Math.min(Math.max(cand[2], 0), 0.999);
        const e = eval_(cand);
        if (Number.isFinite(e.ll) && e.ll >= cur.ll - 1e-12 * Math.abs(cur.ll)) { next = { cand, e }; break; }
      }
      if (!next) break;
      const moved = Math.max(...next.cand.map((v, j) => Math.abs(v - th[j]) / Math.max(1, Math.abs(v))));
      done = moved < 1e-11 || (Math.abs(next.e.ll - cur.ll) < 1e-13 * Math.max(1, Math.abs(cur.ll)) && moved < 1e-7);
      th = next.cand; cur = next.e;
    }
    if (!done) return { reason: 'not_converged', th };
    const { I, U } = infoOf(cur.P, cur.G);
    return { th, ll: cur.ll, P: cur.P, I, U, iterations: it };
  }

  function naturalResponse(input, options = {}) {
    const q = plain(input) ? input : {}, o = plain(options) ? options : {};
    const link = o.link === undefined ? 'probit' : o.link, scale = o.scale === undefined ? 'log10' : o.scale;
    const level = o.level === undefined ? 0.95 : o.level, natural = o.natural === undefined ? 'estimate' : o.natural;
    const ps = o.p === undefined ? [50] : o.p, het = o.heterogeneity === undefined ? false : o.heterogeneity;
    if (link !== 'probit' && link !== 'logit') return refuse(ID, 'bad_link');
    if (!['log10', 'ln', 'linear'].includes(scale)) return refuse(ID, 'bad_scale');
    if (!(typeof level === 'number' && level > 0.5 && level < 1)) return refuse(ID, 'bad_level');
    if (!(natural === 'estimate' || (typeof natural === 'number' && natural >= 0 && natural <= 0.95))) return refuse(ID, 'bad_natural');
    if (!Array.isArray(ps) || ps.length < 1 || ps.length > 20 || !ps.every(p => typeof p === 'number' && p > 0 && p < 100)) return refuse(ID, 'bad_p');
    if (typeof het !== 'boolean') return refuse(ID, 'bad_heterogeneity');
    const col = {};
    for (const k of ['dose', 'n', 'responders']) { const v = numbers(q[k]); if (v.reason) return refuse(ID, v.reason, { column: k }); col[k] = v.values; }
    const m = col.dose.length;
    if (col.n.length !== m || col.responders.length !== m) return refuse(ID, 'lengths_differ');
    if (m > MAX_ROWS) return refuse(ID, 'too_large');
    if (col.n.some(v => !(Number.isInteger(v) && v >= 1 && v <= 1e9))) return refuse(ID, 'bad_n');
    if (col.responders.some((v, i) => !(Number.isInteger(v) && v >= 0 && v <= col.n[i]))) return refuse(ID, 'bad_responders');
    if (col.dose.some(v => v < 0)) return refuse(ID, 'negative_dose');
    const logs = scale !== 'linear', ctrl = col.dose.map(d => logs && d === 0);
    const x = col.dose.map((d, i) => (ctrl[i] ? 0 : scale === 'log10' ? Math.log10(d) : scale === 'ln' ? Math.log(d) : d));
    const raw = [...new Set(col.dose.filter((_, i) => !ctrl[i]))], doses = [...new Set(x.filter((_, i) => !ctrl[i]))];
    if ((raw.length > 1 && nearTies(raw)) || (doses.length > 1 && nearTies(doses))) return refuse(ID, 'doses_tie_by_rounding');
    const fixedC = natural === 'estimate' ? null : natural;
    if (doses.length < (fixedC === null ? 3 : 2)) return refuse(ID, 'too_few_doses');
    const R = col.responders.reduce((s, v) => s + v, 0), N = col.n.reduce((s, v) => s + v, 0);
    if (R === 0 || R === N) return refuse(ID, 'no_spread');
    if (fixedC === 0 && col.responders.some((v, i) => ctrl[i] && v > 0)) return refuse(ID, 'control_responses_with_zero_natural');
    const L = cdf(link, dist);
    // start: C from the control rows (else half the smallest dose-group rate), a and b by weighted least squares on q(Abbott p)
    let C0 = 0.01;
    if (fixedC === null) {
      const cn = col.n.reduce((s, v, i) => s + (ctrl[i] ? v : 0), 0), cr = col.responders.reduce((s, v, i) => s + (ctrl[i] ? v : 0), 0);
      const rates = x.map((_, i) => col.responders[i] / col.n[i]).filter((_, i) => !ctrl[i]);
      C0 = Math.min(Math.max(cn > 0 ? cr / cn : 0.5 * Math.min(...rates), 0.01), 0.5);
    } else C0 = fixedC;
    let sw = 0, sx = 0, sy = 0, sxx = 0, sxy = 0;
    x.forEach((xi, i) => {
      if (ctrl[i]) return;
      const adj = (col.responders[i] / col.n[i] - C0) / (1 - C0), pc = Math.min(Math.max(adj, 0.25 / col.n[i]), 1 - 0.25 / col.n[i]);
      const yy = L.q(pc), w = col.n[i];
      sw += w; sx += w * xi; sy += w * yy; sxx += w * xi * xi; sxy += w * xi * yy;
    });
    const sdx = sxx - sx * sx / sw;
    let b0 = sdx > 0 ? (sxy - sx * sy / sw) / sdx : 1; if (!(Math.abs(b0) > 1e-6)) b0 = 1e-3;
    const a0 = (sy - b0 * sx) / sw;
    // a failed fit whose dose rows sit at fitted F within 1e-12 of 0 or 1 is separation (the slope runs away), not singularity
    const failed = f => {
      if (!f.th) return refuse(ID, f.reason);
      let tail = 1;
      for (let i = 0; i < m; i++) if (!ctrl[i]) { const e = f.th[0] + f.th[1] * x[i]; tail = Math.min(tail, L.F(e), L.Fc(e)); }
      return refuse(ID, tail < 1e-12 ? 'separation' : f.reason);
    };
    let fit = fitModel(x, col.n, col.responders, ctrl, L, fixedC, [a0, b0, C0]), atBoundary = false;
    if (fit.reason) return failed(fit);
    if (fixedC === null && fit.th[2] <= 0 && fit.U[2] <= 0) {   // the maximum lies at C = 0: refit with C fixed there
      atBoundary = true;
      fit = fitModel(x, col.n, col.responders, ctrl, L, 0, fit.th);
      if (fit.reason) return failed(fit);
    }
    const k = fit.th.length;
    let V = spdInverse(fit.I);
    if (!V) return refuse(ID, 'information_singular');
    let chi2 = 0;
    for (let i = 0; i < m; i++) { const e = col.n[i] * fit.P[i], v = e * (1 - fit.P[i]); if (v > 0) chi2 += (col.responders[i] - e) ** 2 / v; }
    const df = m - k, gofP = df > 0 ? dist.chi2Sf(chi2, df) : null;
    let factor = 1, crit = dist.normInv(1 - (1 - level) / 2);
    if (het) {
      if (!(df > 0)) return refuse(ID, 'too_few_doses');
      factor = Math.max(chi2 / df, 1); crit = dist.tInv(1 - (1 - level) / 2, df);
      V = V.map(r => r.map(v => v * factor));
    }
    const [a, b] = fit.th, se = j => Math.sqrt(V[j][j]);
    if (!(Number.isFinite(b) && b !== 0)) return refuse(ID, 'no_slope');
    const back = scale === 'log10' ? v => 10 ** v : scale === 'ln' ? v => Math.exp(v) : null;
    const toDose = v => (back === null || v === null ? null : back(v));
    const c2 = crit * crit, vaa = V[0][0], vab = V[0][1], vbb = V[1][1], gF = c2 * vbb / (b * b);
    const ed = ps.map(p => {
      const qp = L.q(p / 100), xp = (qp - a) / b, sep = Math.sqrt(vaa + 2 * xp * vab + xp * xp * vbb) / Math.abs(b);
      const A = b * b - c2 * vbb, B = 2 * (b * (a - qp) - c2 * vab), Cc = (a - qp) ** 2 - c2 * vaa, disc = B * B - 4 * A * Cc;
      let fid = { lower: null, upper: null, open: true };
      if (A > 0 && disc > 0) {
        const s = -0.5 * (B + Math.sign(B || 1) * Math.sqrt(disc)), r1 = s / A, r2 = Cc / s;
        fid = { lower: Math.min(r1, r2), upper: Math.max(r1, r2), open: false };
      }
      const delta = [xp - crit * sep, xp + crit * sep];
      return { p, x: xp, se: sep, delta, deltaFlagged: gF >= 1, fiducial: fid, g: gF,
        dose: toDose(xp), deltaDose: back ? delta.map(back) : null, fiducialDose: back && !fid.open ? [back(fid.lower), back(fid.upper)] : null };
    });
    const tz = crit;
    const par = j => ({ estimate: fit.th[j], se: se(j), ci: [fit.th[j] - tz * se(j), fit.th[j] + tz * se(j)] });
    return { ok: true, analysis: ID, link, scale, level, rows: m, n: N,
      natural: fixedC === null && !atBoundary ? { ...par(2), ci: [Math.max(0, par(2).ci[0]), Math.min(1, par(2).ci[1])], fixed: false, atBoundary: false } : { estimate: atBoundary ? 0 : fixedC, se: null, ci: null, fixed: !atBoundary, atBoundary },
      intercept: par(0), slope: par(1), covariance: V, logLik: fit.ll + col.n.reduce((s, v, i) => s + lchoose(v, col.responders[i]), 0), parameters: k,
      goodness: { chi2, df, p: gofP }, heterogeneity: { applied: het, factor, critical: crit }, ed, iterations: fit.iterations,
      warnings: [...(atBoundary ? ['natural_response_at_boundary'] : []), ...(gF >= 1 ? ['slope_not_significant'] : gF > 0.1 ? ['g_large'] : []), ...(!het && gofP !== null && gofP < 0.15 ? ['heterogeneity_possible'] : [])] };
  }
  return { naturalResponse: guard(ID, naturalResponse) };
}
