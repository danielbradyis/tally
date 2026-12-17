// Test oracle: the direct Sun-Abraham path (dense regressors, O(cells^2 x units x periods)) as it stood at did-2,
// kept only to check the closed-form path in event.mjs at 1e-10. Not used by the engine.
// Event-study estimators shown beside Callaway-Sant'Anna as information (TA-G9-9; catalogue 9.4).
// Clean-room, from the formulas of: Sun and Abraham 2021 (J Econom 225:175-199: cohort by relative-period
// interactions in a two-way fixed-effects regression, interaction-weighted averages); Borusyak, Jaravel and
// Spiess 2024 (Rev Econ Stud 91:3253-3285: imputation estimator, Theorem 3 conservative variance), both
// from memory. No code of R `fixest` (GPL) or `didimputation` was read or ported; R gave numbers only.
//
// Interface:
//   const ev = createEventStudy({ did, dist });           // did: createDid(...), dist: boost-dist.mjs
//   ev.sunAbraham({ id, t, y, g }, { controlGroup, alpha })  // controlGroup 'nevertreated' (default) | 'lasttreated'
//   ev.imputation({ id, t, y, g }, { alpha })
// Both return plain objects; every refusal is { ok: false, reason, message }.
//
// Conventions (each stated):
//  * Panel checks and cohort handling are those of did.attGt (balanced panel only; units treated in the first
//    period left out; no never-treated unit: the last cohort is the control group and periods from its start
//    on are dropped). No anticipation, no covariates.
//  * Sun-Abraham: y_ut = a_u + l_t + sum over cohorts g and periods t (except g's reference period, the last
//    period before g) of d_gt 1{G_u = g, period t}; controls are the never-treated (or, with 'lasttreated',
//    the last cohort as well, periods from its start dropped). Fitted by two-way demeaning (exact in a
//    balanced panel). Relative period e = t - g. Event-study estimate at e: cohort-size-weighted mean of
//    d_g,(g+e) over cohorts with that cell; overall: the same over all cells with e >= 0. Standard errors:
//    clustered by unit, small-sample factor G/(G-1) x (N-1)/(N-K), K = cells + periods (unit effects
//    nested in the cluster are not counted); aggregates by the delta method.
//  * Imputation: unit and period effects fitted on untreated observations (never treated, or before g);
//    each treated observation's effect is y minus its imputed untreated outcome. Overall: mean over all
//    treated observations; at e >= 0: mean over treated observations with t - g = e. Variance (BJS
//    Theorem 3): sum over units of (sum_t v_ut r_ut)^2, v the implied weights on every observation, r the
//    first-step residual (untreated) or the effect minus its cohort-by-period mean (treated).
//    Leads (e < 0) come from Sun-Abraham only; the imputation estimator gives e >= 0 and no pre-trend test.
//  * In a gapped panel the reference can be e = -2 (fixest would use e = -1). Cohort weights are taken as
//    fixed in the SEs (as fixest; Sun and Abraham also allow for estimating them). Relative periods are
//    rounded to 1e-9 before grouping (non-integer periods).
//  * Intervals: estimate +/- z(1 - alpha/2) x SE (fixest prints t with G - 1 df: with under 30 units ours
//    are narrower, and a note says so). An anticipation option is refused (not supported here).
import { invert } from '../did.mjs';

const refuse = (reason, message) => ({ ok: false, reason, message });
const rel = (t, g) => Math.round((t - g) * 1e9) / 1e9;
const LABEL = 'Information only, not the result: the policy estimate is Callaway-Sant\'Anna (attGt).';

export function createEventStudy({ did, dist } = {}) {
  if (!did || typeof did.preparePanel !== 'function') throw new Error('createEventStudy needs a did engine (createDid)');
  if (!dist || typeof dist.normInv !== 'function') throw new Error('createEventStudy needs the distributions adapter (loadDist)');

  function panel(data, controlGroup, alpha, anticipation) {
    if (anticipation !== undefined && anticipation !== 0) return refuse('bad-option', 'Anticipation is not supported by the Sun-Abraham and imputation estimators: they would disagree with the policy estimate.');
    if (!['nevertreated', 'lasttreated'].includes(controlGroup)) return refuse('bad-option', 'controlGroup must be nevertreated or lasttreated.');
    if (!(typeof alpha === 'number' && alpha > 0 && alpha < 1)) return refuse('bad-option', 'alpha must be between 0 and 1.');
    const P = did.preparePanel(data);
    if (P.ok === false) return P;
    const notes = P.notes.slice();
    let periods = P.periods, groups = P.groups;
    const G = P.G.slice();
    const autoLast = notes.some((s) => s.startsWith('No never-treated'));
    if (controlGroup === 'lasttreated' && !autoLast) {
      if (groups.length < 2) return refuse('no-comparison-units', 'Last-treated controls need at least two cohorts.');
      const gmax = groups[groups.length - 1];
      for (const u of P.keep) if (G[u] === gmax) G[u] = 0;
      periods = periods.filter((p) => p < gmax);
      groups = groups.slice(0, -1);
      notes.push('Cohort ' + gmax + ' joins the control group (last-treated), and periods from ' + gmax + ' on are dropped.');
    }
    const units = P.keep, Tn = periods.length;
    if (Tn < 2) return refuse('too-few-periods', 'At least two periods are left after dropping those with no untreated comparison.');
    const y = units.map((u) => P.y[u].slice(0, Tn));
    const g = units.map((u) => G[u]);
    const z = dist.normInv(1 - alpha / 2);
    if (units.length < 30) notes.push('Fewer than 30 units: intervals use the normal quantile and are narrower than with t on ' + (units.length - 1) + ' degrees of freedom.');
    return { ok: true, control: autoLast ? 'lasttreated (automatic)' : controlGroup, units, ids: units.map((u) => P.ids[u]), periods, groups, y, g, Tn, notes, dropped: P.dropped, z };
  }

  const ci = (est, se, z) => ({ estimate: est, se, lower: est - z * se, upper: est + z * se });

  // ------------------------------------------------------------------ Sun and Abraham
  function sunAbraham(data, opts = {}) {
    const o = { controlGroup: 'nevertreated', alpha: 0.05, ...opts };
    const P = panel(data, o.controlGroup, o.alpha, o.anticipation);
    if (P.ok === false) return P;
    const { periods, groups, y, g, Tn, z } = P;
    const nU = y.length, nObs = nU * Tn;
    const size = new Map(groups.map((c) => [c, g.filter((v) => v === c).length]));
    const cells = [];
    for (const c of groups) {
      let ref = -1;
      for (let k = 0; k < Tn; k++) if (periods[k] < c) ref = k;
      for (let k = 0; k < Tn; k++) if (k !== ref) cells.push({ g: c, k, t: periods[k], e: rel(periods[k], c) });
    }
    const p = cells.length;
    const demean = (M) => {
      const rm = M.map((r) => r.reduce((s, v) => s + v, 0) / Tn);
      const cm = Array.from({ length: Tn }, (_, k) => M.reduce((s, r) => s + r[k], 0) / nU);
      const gm = rm.reduce((s, v) => s + v, 0) / nU;
      return M.map((r, u) => r.map((v, k) => v - rm[u] - cm[k] + gm));
    };
    const yt = demean(y);
    const X = cells.map((c) => demean(g.map((gu) => Array.from({ length: Tn }, (_, k) => (gu === c.g && k === c.k ? 1 : 0)))));
    const XtX = Array.from({ length: p }, () => new Array(p).fill(0)), Xty = new Array(p).fill(0);
    for (let a = 0; a < p; a++) {
      for (let u = 0; u < nU; u++) for (let k = 0; k < Tn; k++) Xty[a] += X[a][u][k] * yt[u][k];
      for (let b = a; b < p; b++) {
        let s = 0;
        for (let u = 0; u < nU; u++) for (let k = 0; k < Tn; k++) s += X[a][u][k] * X[b][u][k];
        XtX[a][b] = XtX[b][a] = s;
      }
    }
    const B = invert(XtX);
    if (!B) return refuse('collinear', 'The cohort-by-period effects cannot be separated (no comparison units in some period).');
    const beta = B.map((r) => r.reduce((s, v, j) => s + v * Xty[j], 0));
    const K = p + Tn;   // cells plus one per period (fixest default count; unit effects nested in the cluster)
    if (nU < 2 || nObs <= K) return refuse('too-few-units', 'Too few units for the clustered standard errors.');
    const Mt = Array.from({ length: p }, () => new Array(p).fill(0));
    for (let u = 0; u < nU; u++) {
      const s = new Array(p).fill(0);
      for (let k = 0; k < Tn; k++) {
        let e = yt[u][k];
        for (let a = 0; a < p; a++) e -= X[a][u][k] * beta[a];
        for (let a = 0; a < p; a++) s[a] += X[a][u][k] * e;
      }
      for (let a = 0; a < p; a++) for (let b = 0; b < p; b++) Mt[a][b] += s[a] * s[b];
    }
    const fac = (nU / (nU - 1)) * ((nObs - 1) / (nObs - K));
    const BM = B.map((r) => Mt[0].map((_, j) => r.reduce((s, v, l) => s + v * Mt[l][j], 0)));
    const V = BM.map((r) => B[0].map((_, j) => fac * r.reduce((s, v, l) => s + v * B[l][j], 0)));
    const agg = (idx) => {
      const tot = idx.reduce((s, a) => s + size.get(cells[a].g), 0);
      const w = idx.map((a) => size.get(cells[a].g) / tot);
      const est = idx.reduce((s, a, i) => s + w[i] * beta[a], 0);
      let v = 0;
      idx.forEach((a, i) => idx.forEach((b, j) => { v += w[i] * w[j] * V[a][b]; }));
      return ci(est, Math.sqrt(v), z);
    };
    const es = [...new Set(cells.map((c) => c.e))].sort((a, b) => a - b);
    const byPeriod = es.map((e) => {
      const idx = cells.map((c, a) => (c.e === e ? a : -1)).filter((a) => a >= 0);
      return { e, cohorts: idx.map((a) => cells[a].g), ...agg(idx) };
    });
    const post = cells.map((c, a) => (c.e >= 0 ? a : -1)).filter((a) => a >= 0);
    return {
      ok: true, method: 'sun-abraham', controlGroup: P.control, label: LABEL,
      cells: cells.map((c, a) => ({ g: c.g, t: c.t, e: c.e, ...ci(beta[a], Math.sqrt(V[a][a]), z) })),
      byPeriod, overall: post.length ? agg(post) : null,
      nUnits: nU, periods, notes: P.notes, dropped: P.dropped,
    };
  }

  // ------------------------------------------------------------------ Borusyak, Jaravel and Spiess
  function imputation(data, opts = {}) {
    const o = { alpha: 0.05, ...opts };
    const P = panel(data, 'nevertreated', o.alpha, o.anticipation);
    if (P.ok === false) return P;
    const { periods, y, g, Tn, z } = P;
    const nU = y.length;
    const D = g.map((gu) => periods.map((t) => gu > 0 && t >= gu));
    const nu = D.map((r) => r.filter((d) => !d).length);
    const mk = periods.map((_, k) => D.filter((r) => !r[k]).length);
    if (mk.some((m) => m === 0)) return refuse('no-comparison-units', 'Some period has no untreated observation.');
    // Normal equations of the unit and period effects on the untreated observations, unit effects
    // eliminated; the period effect of the first period is fixed at 0.
    const S = Array.from({ length: Tn }, (_, k) => Array.from({ length: Tn }, (_, s) => (k === s ? mk[k] : 0)));
    for (let u = 0; u < nU; u++) for (let k = 0; k < Tn; k++) if (!D[u][k]) for (let s = 0; s < Tn; s++) if (!D[u][s]) S[k][s] -= 1 / nu[u];
    const Sinv = invert(S.slice(1).map((r) => r.slice(1)));
    if (!Sinv) return refuse('collinear', 'The unit and period effects cannot be fitted on the untreated observations.');
    const solve = (pu, qk) => {
      const rhs = qk.map((q, k) => q - y.reduce((s, _, u) => s + (D[u][k] ? 0 : pu[u] / nu[u]), 0));
      const l = [0, ...Sinv.map((r) => r.reduce((s, v, j) => s + v * rhs[j + 1], 0))];
      const a = pu.map((pv, u) => (pv - l.reduce((s, lv, k) => s + (D[u][k] ? 0 : lv), 0)) / nu[u]);
      return { a, l };
    };
    const fe = solve(y.map((r, u) => r.reduce((s, v, k) => s + (D[u][k] ? 0 : v), 0)),
      periods.map((_, k) => y.reduce((s, r, u) => s + (D[u][k] ? 0 : r[k]), 0)));
    const r = y.map((row, u) => row.map((v, k) => v - fe.a[u] - fe.l[k]));   // residual or treated effect
    const estimand = (inSet) => {
      const w = D.map((row, u) => row.map((d, k) => (d && inSet(u, k) ? 1 : 0)));
      const n1 = w.flat().reduce((s, v) => s + v, 0);
      for (const row of w) for (let k = 0; k < Tn; k++) row[k] /= n1;
      const est = w.reduce((s, row, u) => s + row.reduce((t, v, k) => t + v * r[u][k], 0), 0);
      const imp = solve(w.map((row) => row.reduce((s, v) => s + v, 0)), periods.map((_, k) => w.reduce((s, row) => s + row[k], 0)));
      const v = w.map((row, u) => row.map((wv, k) => (D[u][k] ? wv : -(imp.a[u] + imp.l[k]))));
      const num = new Map(), den = new Map();
      for (let u = 0; u < nU; u++) for (let k = 0; k < Tn; k++) if (D[u][k]) {
        const key = g[u] + ':' + k, v2 = v[u][k] * v[u][k];
        num.set(key, (num.get(key) || 0) + v2 * r[u][k]); den.set(key, (den.get(key) || 0) + v2);
      }
      let s2 = 0;
      for (let u = 0; u < nU; u++) {
        let s = 0;
        for (let k = 0; k < Tn; k++) {
          const key = g[u] + ':' + k;
          const res = D[u][k] ? (den.get(key) > 0 ? r[u][k] - num.get(key) / den.get(key) : 0) : r[u][k];
          s += v[u][k] * res;
        }
        s2 += s * s;
      }
      return { n: n1, ...ci(est, Math.sqrt(s2), z) };
    };
    const es = [...new Set(D.flatMap((row, u) => row.map((d, k) => (d ? rel(periods[k], g[u]) : null)).filter((e) => e !== null)))].sort((a, b) => a - b);
    if (!es.length) return refuse('no-treated', 'No treated observation is left.');
    return {
      ok: true, method: 'imputation', controlGroup: P.control, label: LABEL,
      overall: estimand(() => true),
      byPeriod: es.map((e) => ({ e, ...estimand((u, k) => rel(periods[k], g[u]) === e) })),
      nUnits: nU, periods, notes: P.notes, dropped: P.dropped,
    };
  }

  return Object.freeze({ sunAbraham, imputation });
}
