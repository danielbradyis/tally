// Event-study estimators shown beside Callaway-Sant'Anna as information (TA-G9-9; catalogue 9.4).
// Clean-room, from the formulas of: Sun and Abraham 2021 (J Econom 225:175-199: cohort by relative-period
// interactions in a two-way fixed-effects regression, interaction-weighted averages); Borusyak, Jaravel and
// Spiess 2024 (Rev Econ Stud 91:3253-3285: imputation estimator, Theorem 3 conservative variance; Test 1
// pre-trend regression on untreated observations), all from memory. No code of R `fixest` (GPL) was read or ported; R gave numbers only. didimputation (MIT) was read
// once (did-6) only to find why its weighted SE differs from ours (below); nothing was ported.
//
// Interface:
//   const ev = createEventStudy({ did, dist });           // did: createDid(...), dist: boost-dist.mjs
//   ev.sunAbraham({ id, t, y, g, x? }, { controlGroup, anticipation, alpha })  // controlGroup 'nevertreated' (default) | 'lasttreated'
//   ev.imputation({ id, t, y, g, x? }, { anticipation, alpha })
//   ev.pretrends({ id, t, y, g, x? }, { leads, anticipation, alpha })  // leads 'all' (default) | [relative periods below -anticipation]
// anticipation (default 0, in the unit of t, as did.attGt): effects may start this long before g. Every
// estimator then treats g - anticipation as the start for fitting and for the reference; e stays t - g.
// data.w (optional): sampling weights, one positive number per row, the same in every row of a unit (did-6).
// All return plain objects; every refusal is { ok: false, reason, message }.
//
// Conventions (each stated):
//  * Panel checks and cohort handling are those of did.attGt (balanced panel only; units treated in the first
//    period left out; no never-treated unit: the last cohort is the control group and periods from its start
//    on are dropped). With anticipation a: units with g - a at or before the first period are left out, and
//    the last cohort as control loses periods from its g - a on.
//  * Covariates (data.x = { name: [one number per row] }, time-varying, read at every unit and period):
//    Sun-Abraham adds them to the regression (y ~ cells + x | unit + period); imputation fits them in the
//    first stage on untreated observations (y ~ x | unit + period), and effects subtract x b as well; the
//    pre-trend regression adds them beside the leads. A covariate collinear with the fixed effects (constant
//    within units, or a pure function of the period), with the cells or leads, or with the covariates
//    before it is refused, not dropped.
//  * Sun-Abraham: y_ut = a_u + l_t + sum over cohorts g and periods t (except g's reference period, the last
//    period before g - a) of d_gt 1{G_u = g, period t}; controls are the never-treated (or, with 'lasttreated',
//    the last cohort as well, periods from its start dropped). Fitted by two-way demeaning (exact in a
//    balanced panel), in closed form from cohort-by-period sums. Relative period e = t - g. Event-study
//    estimate at e: cohort-size-weighted mean of
//    d_g,(g+e) over cohorts with that cell; overall: the same over all cells with e >= 0 (anticipation cells,
//    -a <= e < 0, are shown by period but left out of the overall, as the simple aggregate of attGt). Standard errors:
//    clustered by unit, small-sample factor G/(G-1) x (N-1)/(N-K), K = cells + periods (unit effects
//    nested in the cluster are not counted); aggregates by the delta method.
//  * Imputation: unit and period effects fitted on untreated observations (never treated, or before g - a);
//    each treated observation's effect is y minus its imputed untreated outcome. Overall: mean over the
//    observations with t >= g; by period: mean over those with t - g = e, for every e >= -a. Variance (BJS
//    Theorem 3): sum over units of (sum_t v_ut r_ut)^2, v the implied weights on every observation, r the
//    first-step residual (untreated) or the effect minus its cohort-by-period mean (treated).
//    The imputation estimator gives e >= -a; leads come from Sun-Abraham and the pre-trend test (pretrends).
//  * Sampling weights w_u (one per unit): Sun-Abraham and the pre-trend test by weighted least squares
//    (fixest weights =), cohort shares as sums of weights, scores w_u x_u'e_u in the clustered meat (counts,
//    not weight sums, in the small-sample factor). Imputation: weighted first stage, target weights w_u on
//    the treated observations (normalised), implied weights v = -w_u z'(Z0'W Z0)^-1 Z1'w~ on the untreated,
//    so that sum(v y) is the estimate. didimputation 0.5.1 (wname) gives the same estimates but its SE uses
//    Z0'W^2 Z0 and Z1'W w~ (its v does not reproduce its estimate); ours are checked against that formula
//    written out in R. Weights scaled by a constant change nothing.
//  * In a gapped panel the reference can be e = -2 (fixest would use e = -1). Cohort weights are taken as
//    fixed in the SEs (as fixest; Sun and Abraham also allow for estimating them). Relative periods are
//    rounded to 1e-9 before grouping (non-integer periods).
//  * Intervals: estimate +/- z(1 - alpha/2) x SE (fixest prints t with G - 1 df: with under 30 units ours
//    are narrower, and a note says so).
import { invert, clusterCheck, FEW_CLUSTERS_BELOW } from './did.mjs';

const refuse = (reason, message) => ({ ok: false, reason, message });
const rel = (t, g) => Math.round((t - g) * 1e9) / 1e9;
const LABEL = 'Information only, not the result: the policy estimate is Callaway-Sant\'Anna (attGt).';

export function createEventStudy({ did, dist } = {}) {
  if (!did || typeof did.preparePanel !== 'function') throw new Error('createEventStudy needs a did engine (createDid)');
  if (!dist || typeof dist.normInv !== 'function') throw new Error('createEventStudy needs the distributions adapter (loadDist)');

  function panel(data, controlGroup, alpha, anticipation = 0) {
    if (!(typeof anticipation === 'number' && Number.isFinite(anticipation) && anticipation >= 0)) return refuse('bad-option', 'anticipation must be 0 or more.');
    const a = anticipation;
    if (!['nevertreated', 'lasttreated'].includes(controlGroup)) return refuse('bad-option', 'controlGroup must be nevertreated or lasttreated.');
    if (!(typeof alpha === 'number' && alpha > 0 && alpha < 1)) return refuse('bad-option', 'alpha must be between 0 and 1.');
    const P = did.preparePanel(data, a);
    if (P.ok === false) return P;
    const notes = P.notes.slice();
    let periods = P.periods, groups = P.groups;
    const G = P.G.slice();
    const autoLast = notes.some((s) => s.startsWith('No never-treated'));
    if (controlGroup === 'lasttreated' && !autoLast) {
      if (groups.length < 2) return refuse('no-comparison-units', 'Last-treated controls need at least two cohorts.');
      const gmax = groups[groups.length - 1];
      for (const u of P.keep) if (G[u] === gmax) G[u] = 0;
      periods = periods.filter((p) => p < gmax - a);
      groups = groups.slice(0, -1);
      notes.push('Cohort ' + gmax + ' joins the control group (last-treated), and periods from ' + (gmax - a) + ' on are dropped.');
    }
    const units = P.keep, Tn = periods.length;
    if (Tn < 2) return refuse('too-few-periods', 'At least two periods are left after dropping those with no untreated comparison.');
    // Guard only: prepare already drops cohorts with no period before g - a.
    if (groups.some((c) => !periods.some((p) => p < c - a))) return refuse('too-few-periods', 'Every cohort needs a period before its first treated period less the anticipation (' + a + ').');
    const y = units.map((u) => P.y[u].slice(0, Tn));
    const g = units.map((u) => G[u]);
    // Time-varying covariates: data.x = { name: [one number per row] }, read at every unit and period kept.
    const xnames = data.x ? Object.keys(data.x) : [];
    let X = [];
    const xf = xnames.map(() => [1, 1]);
    if (xnames.length) {
      const uIdx = new Map(P.ids.map((s, u) => [s, u])), pos = new Map(units.map((u, i) => [u, i]));
      X = xnames.map(() => Array.from({ length: units.length }, () => new Array(Tn).fill(0)));
      for (let j = 0; j < xnames.length; j++) {
        const arr = data.x[xnames[j]];
        if (!Array.isArray(arr) || arr.length !== data.id.length) return refuse('bad-covariate', 'Covariate ' + xnames[j] + ' needs one value per row.');
        for (let i = 0; i < arr.length; i++) {
          const ui = pos.get(uIdx.get(String(data.id[i]))), k = P.pIdx.get(data.t[i]);
          if (ui === undefined || !(k < Tn)) continue;   // row outside the analysis (unit or period left out)
          if (!(typeof arr[i] === 'number' && Number.isFinite(arr[i]))) return refuse('bad-covariate', 'Covariate ' + xnames[j] + ', row ' + (i + 1) + ': not a finite number.');
          X[j][ui][k] = arr[i];
        }
        // Units: the covariate is worked with after multiplying by a power of two that brings its largest value into
        // (0.25, 0.5] (exact), so its sums of squares neither overflow (values above about 1e154) nor vanish; its
        // coefficient and SE are given back in the units of the data (xf).
        let big = 0; for (const row of X[j]) for (const v of row) if (Math.abs(v) > big) big = Math.abs(v);
        if (big > 0) { const e = Math.ceil(Math.log2(big)) + 1, h = Math.floor(e / 2), f1 = Math.pow(2, -h), f2 = Math.pow(2, -(e - h)); for (const row of X[j]) for (let k = 0; k < Tn; k++) row[k] = row[k] * f1 * f2; xf[j] = [f1, f2]; }
      }
    }
    const inUnits = (j, o) => { const [f1, f2] = xf[j]; const m = (v) => (typeof v === 'number' ? v * f1 * f2 : v); return { ...o, ...('coefficient' in o ? { coefficient: m(o.coefficient) } : {}), estimate: m(o.estimate), se: m(o.se), lower: m(o.lower), upper: m(o.upper) }; };
    const z = dist.normInv(1 - alpha / 2);
    if (units.length < 30 && units.length >= 5) notes.push('Fewer than 30 units: intervals use the normal quantile and are narrower than with t on ' + (units.length - 1) + ' degrees of freedom.');
    if (a > 0) notes.push('The fit and the reference use periods before g - ' + a + ' (anticipation).');
    if (xnames.length) notes.push('Covariates (' + xnames.join(', ') + ') are adjusted for in every period, treated ones included: a covariate that the treatment itself changes biases the estimates; use ones fixed before treatment or unaffected by it.');
    // Sampling weights (data.w; did.preparePanel checks one positive value per unit): 1 each without weights.
    const om = units.map((u) => (P.wt ? P.wt[u] : 1));
    if (P.wt) notes.push('Sampling weights are used throughout: in the fit, the cohort shares and the standard errors (one weight per unit, clustered by unit).');
    return { ok: true, a, control: autoLast ? 'lasttreated (automatic)' : controlGroup, units, ids: units.map((u) => P.ids[u]), periods, groups, y, g, X, xnames, inUnits, Tn, notes, dropped: P.dropped, z, om, weighted: !!P.wt };
  }

  // Anticipation window as observed: relative periods e with -a <= e < 0 among the estimates (none for an a
  // smaller than the period spacing, which then acts as 0).
  const antNote = (P, es) => {
    const w = es.filter((e) => e < 0 && e >= -P.a);
    return w.length ? [...P.notes, 'Relative period' + (w.length > 1 ? 's ' : ' ') + w.join(', ') + (w.length > 1 ? ' are' : ' is') + ' in the anticipation window: effects, not placebo checks; shown by period, left out of the overall effect (t >= g only).'] : P.notes;
  };
  // Covariate collinearity. A: cross-products of the covariates after the fixed effects are partialled out;
  // raw: each covariate's sum of squares about its mean. Refused when a covariate keeps less than 1e-10 of
  // its variation (collinear with the unit and period effects, e.g. constant within units) or adds less
  // than 1e-10 of its own partialled variation beyond the earlier covariates (pivoted in the order given).
  const TOL = 1e-10;
  const firstPivotFail = (A, ref) => {
    const n = A.length, L = Array.from({ length: n }, () => new Array(n).fill(0));
    for (let j = 0; j < n; j++) {
      let d = A[j][j];
      for (let l = 0; l < j; l++) d -= L[j][l] * L[j][l];
      if (!(d > TOL * ref[j])) return j;
      L[j][j] = Math.sqrt(d);
      for (let i = j + 1; i < n; i++) { let v = A[i][j]; for (let l = 0; l < j; l++) v -= L[i][l] * L[j][l]; L[i][j] = v / L[j][j]; }
    }
    return -1;
  };
  // where: '' (all observations) or ' on the untreated observations' (imputation and pre-trend first stage).
  const covCheck = (A, raw, names, where = '') => {
    for (let j = 0; j < names.length; j++) {
      if (!(raw[j] > 0)) return refuse('collinear-covariates', 'Covariate ' + names[j] + ' is collinear with the unit and period effects: it takes a single value' + where + '; leave it out.');
      if (!(A[j][j] > TOL * raw[j])) return refuse('collinear-covariates', 'Covariate ' + names[j] + ' is collinear with the unit and period effects' + where + ' (it does not change over time within units beyond a pattern shared by all units); leave it out.');
    }
    const j = firstPivotFail(A, A.map((r, i) => r[i]));
    if (j >= 0) return refuse('collinear-covariates', 'Covariate ' + names[j] + ' is collinear with the covariates before it; leave it out.');
    return null;
  };
  const centredSS = (M, om, use) => {
    // two passes: the weighted mean, then the squared deviations (the one-pass form s2 - s^2 / n loses every digit
    // for a covariate on a large offset and called it constant)
    let n = 0, s = 0, s2 = 0;
    M.forEach((r, u) => r.forEach((v, k) => { if (!use || use(u, k)) { n += om[u]; s += om[u] * v; } }));
    const mu = s / n;
    M.forEach((r, u) => r.forEach((v, k) => { if (!use || use(u, k)) s2 += om[u] * (v - mu) * (v - mu); }));
    return s2;
  };

  const ci = (est, se, z) => ({ estimate: est, se, lower: z === null ? null : est - z * se, upper: z === null ? null : est + z * se });   // z null: withheld (fewer than 5 clusters)
  const withCC = (notes, CC) => (CC.note ? [...notes, CC.note] : notes);

  // ------------------------------------------------------------------ Sun and Abraham
  function sunAbraham(data, opts = {}) {
    const o = { controlGroup: 'nevertreated', alpha: 0.05, ...opts };
    const P = panel(data, o.controlGroup, o.alpha, o.anticipation);
    if (P.ok === false) return P;
    const { periods, groups, y, g, Tn, z, a: ant, om } = P;
    const nU = y.length, nObs = nU * Tn, Wt = om.reduce((s, v) => s + v, 0);
    // Cohort sizes as sums of the sampling weights (unit counts without weights).
    const size = new Map(groups.map((c) => [c, g.reduce((s, v, u) => s + (v === c ? om[u] : 0), 0)]));
    const cells = [];
    for (const c of groups) {
      let ref = -1;
      for (let k = 0; k < Tn; k++) if (periods[k] < c - ant) ref = k;
      for (let k = 0; k < Tn; k++) if (k !== ref) cells.push({ g: c, k, t: periods[k], e: rel(periods[k], c) });
    }
    const p = cells.length;
    // Closed form (balanced panel). The two-way demeaned indicator of cell (c, k) factorises:
    // x_a(u, s) = (1{G_u = c} - n_c/N) (1{s = k} - 1/T). Hence X'X, X'y and the clustered meat come from
    // cohort-by-period sums: X'X[a][b] = (n_c 1{c = c'} - n_c n_c'/N)(1{k = k'} - 1/T); X'y[a] = sum over
    // units of cohort c of the demeaned y at k; unit u's score on cell a is (1{G_u = c} - n_c/N) e_u(k),
    // so the meat is a sum over cohorts of the T x T cross-products of residual rows. O(units x periods^2).
    // Sampling weights w_u (one per unit) keep this exact: unit means stay plain means over periods, period
    // and grand means become w-weighted, n_c/N becomes the weighted share, and every sum over units carries w_u
    // (w_u^2 in the meat, the score being w_u x_u'e_u).
    const nC = groups.length, cix = g.map((gu) => groups.indexOf(gu)), pi = groups.map((c) => size.get(c) / Wt);
    const wdm = (M) => {   // two-way demeaning, weighted across units
      const r = M.map((row) => row.reduce((s, v) => s + v, 0) / Tn);
      const c = Array.from({ length: Tn }, (_, k) => M.reduce((s, row, u) => s + om[u] * row[k], 0) / Wt);
      const m = r.reduce((s, v, u) => s + om[u] * v, 0) / Wt;
      return M.map((row, u) => row.map((v, k) => v - r[u] - c[k] + m));
    };
    const yt = wdm(y);
    const S = Array.from({ length: nC }, () => new Array(Tn).fill(0));
    yt.forEach((r, u) => { if (cix[u] >= 0) for (let k = 0; k < Tn; k++) S[cix[u]][k] += om[u] * r[k]; });
    const ca = cells.map((c) => groups.indexOf(c.g));
    const XtX = cells.map((c, a) => cells.map((d, b) => (Wt * pi[ca[a]] * ((ca[a] === ca[b] ? 1 : 0) - pi[ca[b]])) * ((c.k === d.k ? 1 : 0) - 1 / Tn)));
    const Xty = cells.map((c, a) => S[ca[a]][c.k]);
    let B = invert(XtX);
    if (!B) return refuse('collinear', 'The cohort-by-period effects cannot be separated (no comparison units in some period).');
    // Covariates (y ~ cells + x | unit + period): two-way demeaned x beside the cells; the cell-by-covariate
    // cross-products are cohort-by-period sums of demeaned x (as X'y), so the system stays small.
    const { X, xnames } = P, q = X.length;
    let Xt = [], gam = [], beta, Sx = [];
    if (q) {
      Xt = X.map(wdm);
      const dotM = (A1, A2) => A1.reduce((s, row, u) => s + om[u] * row.reduce((t, v, k) => t + v * A2[u][k], 0), 0);
      const XX = Xt.map((A1) => Xt.map((A2) => dotM(A1, A2)));
      const bad = covCheck(XX, X.map((M) => centredSS(M, om)), xnames);
      if (bad) return bad;
      Sx = Xt.map((M) => { const T0 = Array.from({ length: nC }, () => new Array(Tn).fill(0)); M.forEach((r, u) => { if (cix[u] >= 0) for (let k = 0; k < Tn; k++) T0[cix[u]][k] += om[u] * r[k]; }); return T0; });
      const CX = cells.map((c, a) => Sx.map((T0) => T0[ca[a]][c.k]));
      // Schur complement: what each covariate keeps beyond the cells.
      const BCX = B.map((r) => xnames.map((_, j) => r.reduce((s, v, l) => s + v * CX[l][j], 0)));
      const Sc = XX.map((r, i) => r.map((v, j) => v - CX.reduce((s, row, l) => s + row[i] * BCX[l][j], 0)));
      const jb = firstPivotFail(Sc, XX.map((r, i) => r[i]));
      if (jb >= 0) return refuse('collinear-covariates', 'Covariate ' + xnames[jb] + ' is collinear with the cohort-by-period effects' + (jb ? ' and the covariates before it' : '') + '; leave it out.');
      const A = [...XtX.map((r, a) => [...r, ...CX[a]]), ...XX.map((r, i) => [...CX.map((row) => row[i]), ...r])];
      B = invert(A);
      if (!B) return refuse('collinear-covariates', 'The covariates cannot be separated from the cohort-by-period effects.');
      const rhs = [...Xty, ...Xt.map((M) => dotM(M, yt))];
      const coef = B.map((r) => r.reduce((s, v, j) => s + v * rhs[j], 0));
      beta = coef.slice(0, p); gam = coef.slice(p);
    } else beta = B.map((r) => r.reduce((s, v, j) => s + v * Xty[j], 0));
    const K = p + q + Tn;   // cells, covariates and one per period (fixest default count; unit effects nested in the cluster)
    if (nU < 2 || nObs <= K) return refuse('too-few-units', 'Too few units for the clustered standard errors.');
    const CC = clusterCheck(nU), zc = CC.withheld ? null : z;
    const F = Array.from({ length: nC }, () => new Array(Tn).fill(0));
    cells.forEach((c, a) => { F[ca[a]][c.k] = beta[a]; });
    for (const row of F) { const m = row.reduce((s, v) => s + v, 0) / Tn; for (let k = 0; k < Tn; k++) row[k] -= m; }
    const Fbar = Array.from({ length: Tn }, (_, k) => F.reduce((s, row, c) => s + pi[c] * row[k], 0));
    const Q = Array.from({ length: nC + 1 }, () => Array.from({ length: Tn }, () => new Array(Tn).fill(0)));   // last: controls
    const e = new Array(Tn);
    // With covariates: R[c0][k][j] sums e_u(k) s_uj over the units of cohort c0 (last: controls), s_uj the
    // unit's score on covariate j; Mxx sums s_u s_u'.
    const R = Array.from({ length: nC + 1 }, () => Array.from({ length: Tn }, () => new Array(q).fill(0)));
    const Mxx = Array.from({ length: q }, () => new Array(q).fill(0)), su = new Array(q);
    for (let u = 0; u < nU; u++) {
      const c = cix[u], c0 = c >= 0 ? c : nC, qq = Q[c0], w2 = om[u] * om[u];
      for (let k = 0; k < Tn; k++) { let v = yt[u][k] + Fbar[k] - (c >= 0 ? F[c][k] : 0); for (let j = 0; j < q; j++) v -= gam[j] * Xt[j][u][k]; e[k] = v; }
      for (let k = 0; k < Tn; k++) { const ek = w2 * e[k], qk = qq[k]; for (let l = 0; l < Tn; l++) qk[l] += ek * e[l]; }
      if (q) {
        for (let j = 0; j < q; j++) { let s = 0; for (let k = 0; k < Tn; k++) s += Xt[j][u][k] * e[k]; su[j] = s; }
        for (let k = 0; k < Tn; k++) for (let j = 0; j < q; j++) R[c0][k][j] += w2 * e[k] * su[j];
        for (let i = 0; i < q; i++) for (let j = 0; j < q; j++) Mxx[i][j] += w2 * su[i] * su[j];
      }
    }
    let Mt = cells.map((c, a) => cells.map((d, b) => {
      let s = 0;
      for (let c0 = 0; c0 <= nC; c0++) s += ((ca[a] === c0 ? 1 : 0) - pi[ca[a]]) * ((ca[b] === c0 ? 1 : 0) - pi[ca[b]]) * Q[c0][c.k][d.k];
      return s;
    }));
    if (q) {
      const Mcx = cells.map((c, a) => xnames.map((_, j) => { let s = 0; for (let c0 = 0; c0 <= nC; c0++) s += ((ca[a] === c0 ? 1 : 0) - pi[ca[a]]) * R[c0][c.k][j]; return s; }));
      Mt = [...Mt.map((r, a) => [...r, ...Mcx[a]]), ...Mxx.map((r, i) => [...Mcx.map((row) => row[i]), ...r])];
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
      return ci(est, Math.sqrt(v), zc);
    };
    const es = [...new Set(cells.map((c) => c.e))].sort((a, b) => a - b);
    const byPeriod = es.map((e) => {
      const idx = cells.map((c, a) => (c.e === e ? a : -1)).filter((a) => a >= 0);
      return { e, cohorts: idx.map((a) => cells[a].g), ...agg(idx) };
    });
    const post = cells.map((c, a) => (c.e >= 0 ? a : -1)).filter((a) => a >= 0);
    return {
      ok: true, method: 'sun-abraham', controlGroup: P.control, label: LABEL,
      cells: cells.map((c, a) => ({ g: c.g, t: c.t, e: c.e, ...ci(beta[a], Math.sqrt(V[a][a]), zc) })),
      byPeriod, overall: post.length ? agg(post) : null, anticipation: ant,
      covariates: xnames.map((nm, j) => P.inUnits(j, { name: nm, ...ci(gam[j], Math.sqrt(V[p + j][p + j]), zc) })),
      nUnits: nU, periods, notes: withCC(antNote(P, es), CC), dropped: P.dropped, inference: CC.inference, warning: CC.warning,
    };
  }

  // First step shared by imputation and the pre-trend test: unit and period effects on the untreated
  // observations (never treated, or before g). Normal equations with the unit effects eliminated; the
  // period effect of the first period is fixed at 0. solve(pu, qk) gives the effects of the least-squares
  // fit to any vector on the untreated observations from its unit sums pu and period sums qk.
  function untreatedFit(P) {
    // Sampling weights w_u (one per unit) weight every observation of the unit: the unit equation gives
    // a_u = (pu / w_u - sum of l over its untreated periods) / n_u (pu, qk are w-weighted sums).
    const { periods, y, g, Tn, a, om } = P;
    const nU = y.length;
    const D = g.map((gu) => periods.map((t) => gu > 0 && t >= gu - a));
    const nu = D.map((r) => r.filter((d) => !d).length);
    if (periods.some((_, k) => D.every((r) => r[k]))) return refuse('no-comparison-units', 'Some period has no untreated observation.');
    const mk = periods.map((_, k) => D.reduce((s, r, u) => s + (r[k] ? 0 : om[u]), 0));
    const S = Array.from({ length: Tn }, (_, k) => Array.from({ length: Tn }, (_, s) => (k === s ? mk[k] : 0)));
    for (let u = 0; u < nU; u++) for (let k = 0; k < Tn; k++) if (!D[u][k]) for (let s = 0; s < Tn; s++) if (!D[u][s]) S[k][s] -= om[u] / nu[u];
    const Sinv = invert(S.slice(1).map((r) => r.slice(1)));
    if (!Sinv) return refuse('collinear', 'The unit and period effects cannot be fitted on the untreated observations.');
    const solve = (pu, qk) => {
      const rhs = qk.map((q, k) => q - pu.reduce((s, pv, u) => s + (D[u][k] ? 0 : pv / nu[u]), 0));
      const l = [0, ...Sinv.map((r) => r.reduce((s, v, j) => s + v * rhs[j + 1], 0))];
      const a = pu.map((pv, u) => (pv / om[u] - l.reduce((s, lv, k) => s + (D[u][k] ? 0 : lv), 0)) / nu[u]);
      return { a, l };
    };
    const sums = (M) => [M.map((r, u) => om[u] * r.reduce((s, v, k) => s + (D[u][k] ? 0 : v), 0)), periods.map((_, k) => M.reduce((s, r, u) => s + (D[u][k] ? 0 : om[u] * r[k]), 0))];
    const fe0 = solve(...sums(y));
    // Covariates (first stage y ~ x | unit + period on the untreated observations). Xr: x with the unit and
    // period effects partialled out; A = Xr'Xr. solveFull gives the effects and covariate coefficients of the
    // least-squares fit from the cross-products of any vector with the regressors (unit sums pu, period
    // sums qk, covariate cross-products rx), by blocks: b = A^-1 (rx - x'(fixed-effect fit)), then the
    // effects of what is left.
    const { X, xnames } = P, q = X.length;
    const untr = (u, k) => !D[u][k];
    const Xr = X.map((M) => { const h = solve(...sums(M)); return M.map((r, u) => r.map((v, k) => (D[u][k] ? 0 : v - h.a[u] - h.l[k]))); });
    const dotU = (A1, A2) => A1.reduce((s, r, u) => s + om[u] * r.reduce((t, v, k) => t + (D[u][k] ? 0 : v * A2[u][k]), 0), 0);
    let Ainv = null;
    if (q) {
      const A = Xr.map((A1) => Xr.map((A2) => dotU(A1, A2)));
      const bad = covCheck(A, X.map((M) => centredSS(M, om, untr)), xnames, ' on the untreated observations');
      if (bad) return bad;
      Ainv = invert(A);
      if (!Ainv) return refuse('collinear-covariates', 'The covariates are collinear on the untreated observations.');
    }
    const solveFull = (pu, qk, rx) => {
      const h0 = solve(pu, qk);
      if (!q) return { ...h0, b: [] };
      const t0 = X.map((M, j) => rx[j] - M.reduce((s, r, u) => s + om[u] * r.reduce((t, v, k) => t + (D[u][k] ? 0 : v * (h0.a[u] + h0.l[k])), 0), 0));
      const b = Ainv.map((r) => r.reduce((s, v, j) => s + v * t0[j], 0));
      const Xb = y.map((r, u) => r.map((_, k) => X.reduce((s, M, j) => s + b[j] * M[u][k], 0)));
      const h1 = solve(...sums(Xb));
      return { a: h0.a.map((v, u) => v - h1.a[u]), l: h0.l.map((v, k) => v - h1.l[k]), b };
    };
    const fit = (h, u, k) => h.a[u] + h.l[k] + X.reduce((s, M, j) => s + h.b[j] * M[u][k], 0);
    const fe = solveFull(...sums(y), X.map((M) => dotU(M, y)));
    // First-stage covariate SEs (did-7), as fixest feols(y ~ x | unit + period, untreated observations,
    // cluster = unit): sandwich A^-1 (sum over units of s_u s_u') A^-1, s_u = w_u sum_k Xr_uk e_uk (Frisch-Waugh:
    // the covariate block of the full regression), times G/(G-1) x (n-1)/(n-K), n untreated observations,
    // K = covariates + periods (fixest default count with unit effects nested in the cluster, found by matching),
    // all three counted after singletons are removed.
    // Counts for the small-sample factor as fixest: singletons (a unit or period with one observation left)
    // are removed, repeatedly, before clusters, observations and period levels are counted (did-7 review).
    // Their residuals and partialled regressors are 0, so only the counts change.
    const alive = D.map((r) => r.map((d) => !d));
    for (let changed = true; changed;) {
      changed = false;
      const cu = alive.map((r) => r.filter(Boolean).length), ck = periods.map((_, k) => alive.reduce((s, r) => s + (r[k] ? 1 : 0), 0));
      for (let u = 0; u < nU; u++) for (let k = 0; k < Tn; k++) if (alive[u][k] && (cu[u] === 1 || ck[k] === 1)) { alive[u][k] = false; changed = true; }
    }
    const cnt = { G: alive.filter((r) => r.some(Boolean)).length, n: alive.flat().filter(Boolean).length, T: periods.filter((_, k) => alive.some((r) => r[k])).length };
    let bSe = [];
    if (q) {
      const nObs = cnt.n, Kfs = q + cnt.T, nG = cnt.G;
      const M = Array.from({ length: q }, () => new Array(q).fill(0));
      for (let u = 0; u < nU; u++) {
        const su = Xr.map((Mx) => { let t = 0; for (let k = 0; k < Tn; k++) if (!D[u][k]) t += Mx[u][k] * (y[u][k] - fit(fe, u, k)); return om[u] * t; });
        for (let i = 0; i < q; i++) for (let j = 0; j < q; j++) M[i][j] += su[i] * su[j];
      }
      const c = nG / (nG - 1) * (nObs - 1) / (nObs - Kfs);
      bSe = Ainv.map((r, i) => Math.sqrt(c * r.reduce((s, ai, k) => s + ai * M[k].reduce((t, mkj, j) => t + mkj * Ainv[j][i], 0), 0)));
    }
    return { ok: true, D, nu, solve, solveFull, fit, sums, fe0, fe, Xr, q, bSe, cnt };
  }

  // ------------------------------------------------------------------ Borusyak, Jaravel and Spiess
  // Uneven sampling weights (did-7, test/uneven-weights.test.mjs): with fewer than MIN_EFF Kish effective
  // units the BJS SE ran 7-22% below the sampling SD (coverage 85-91%); from about 50 on within about 8%.
  const MIN_EFF = 50;
  const UNEVEN = (n, ne) => 'The sampling weights are uneven: the ' + n + ' units count as about ' + Math.round(ne) + ' (Kish effective number). With fewer than ' + MIN_EFF + ' effective units, imputation standard errors were 7 to 22% too small in our simulations (95% intervals covered 85 to 91%), so these intervals may be too narrow.';
  function imputation(data, opts = {}) {
    const o = { alpha: 0.05, ...opts };
    const P = panel(data, 'nevertreated', o.alpha, o.anticipation);
    if (P.ok === false) return P;
    const { periods, y, g, Tn } = P;
    const nU = y.length, CC = clusterCheck(nU), z = CC.withheld ? null : P.z;
    const F1 = untreatedFit(P);
    if (F1.ok === false) return F1;
    const { D, solveFull, fit, fe } = F1;
    const r = y.map((row, u) => row.map((v, k) => v - fit(fe, u, k)));   // residual or treated effect
    const ant = P.a;
    const om = P.om;
    const estimand = (inSet) => {
      // Target weights: the sampling weight on each treated observation in the set, normalised to sum 1.
      const w = D.map((row, u) => row.map((d, k) => (d && inSet(u, k) ? om[u] : 0)));
      const n1 = D.reduce((s, row, u) => s + row.filter((d, k) => d && inSet(u, k)).length, 0);
      const wsum = w.flat().reduce((s, v) => s + v, 0);
      for (const row of w) for (let k = 0; k < Tn; k++) row[k] /= wsum;
      const est = w.reduce((s, row, u) => s + row.reduce((t, v, k) => t + v * r[u][k], 0), 0);
      const imp = solveFull(w.map((row) => row.reduce((s, v) => s + v, 0)), periods.map((_, k) => w.reduce((s, row) => s + row[k], 0)),
        P.X.map((M) => M.reduce((s, row, u) => s + row.reduce((t, x, k) => t + x * w[u][k], 0), 0)));
      const v = w.map((row, u) => row.map((wv, k) => (D[u][k] ? wv : -om[u] * fit(imp, u, k))));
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
    // Covariate SEs are clustered over the units with two or more untreated rows (fixest's G, singletons removed).
    const CCx = P.xnames.length ? clusterCheck(F1.cnt.G) : CC;
    // Kish effective number of units (sum w)^2 / sum w^2; below MIN_EFF the SEs ran small in simulation (did-7).
    const nEff = om.reduce((s, v) => s + v, 0) ** 2 / om.reduce((s, v) => s + v * v, 0);
    return {
      ok: true, method: 'imputation', controlGroup: P.control, label: LABEL,
      overall: estimand((u, k) => periods[k] >= g[u]), anticipation: ant,
      covariates: P.xnames.map((nm, j) => P.inUnits(j, { name: nm, coefficient: fe.b[j], ...ci(fe.b[j], F1.bSe[j], CCx.withheld ? null : z) })),
      byPeriod: es.map((e) => ({ e, ...estimand((u, k) => rel(periods[k], g[u]) === e) })),
      nUnits: nU, periods, dropped: P.dropped, inference: CC.inference, warning: CC.warning,
      ...(P.xnames.length ? { covariateInference: CCx.inference, covariateWarning: CCx.warning } : {}),
      ...(P.weighted ? { effectiveUnits: nEff } : {}),
      notes: withCC(P.weighted ? [...antNote(P, es), 'With sampling weights the standard errors follow the Borusyak-Jaravel-Spiess formula for the weighted estimate; R didimputation 0.5.1 gives the same estimates but different standard errors (its weights enter its variance squared).',
        ...(nEff < MIN_EFF ? [UNEVEN(nU, nEff)] : [])] : antNote(P, es), CC).concat(CCx.withheld && !CC.withheld ? ['Covariate intervals are withheld: only ' + F1.cnt.G + ' units have two or more untreated periods (the clusters for the covariate standard errors).'] : [])
        .concat(CCx.warning && !CC.warning && !CC.withheld ? ['Only ' + F1.cnt.G + ' units have two or more untreated periods (the clusters for the covariate standard errors): with fewer than ' + FEW_CLUSTERS_BELOW + ', covariate P values and intervals tend to be too small and too narrow.'] : []),
    };
  }

  // ------------------------------------------------------------------ BJS pre-trend test (Test 1)
  // Untreated observations only: y = unit + period effects + sum over chosen leads e < 0 of b_e 1{t - g = e};
  // observations of never-treated units and of leads not chosen form the reference. leads: 'all' (every
  // observed lead except the one nearest 0, which is collinear with the unit effects when all are in) or
  // a list of negative relative periods. Fitted by partialling the effects out of y and the lead indicators
  // (exact, any pattern of untreated cells). SEs clustered by unit with G/(G-1) x (n-1)/(n-K), K = leads +
  // periods; joint test: Wald F = b'V^-1 b / leads on (leads, G - 1) df, and the chi-square form beside it.
  function pretrends(data, opts = {}) {
    const o = { alpha: 0.05, leads: 'all', ...opts };
    if (o.controlGroup !== undefined && o.controlGroup !== 'nevertreated') return refuse('bad-option', 'The pre-trend test uses never-treated units (or, if there are none, the last cohort) as the reference; controlGroup cannot be changed.');
    const P = panel(data, 'nevertreated', o.alpha, o.anticipation);
    if (P.ok === false) return P;
    const { periods, y, g, Tn, z } = P;
    const nU = y.length;
    const F1 = untreatedFit(P);
    if (F1.ok === false) return F1;
    const { D, solve, sums, fe0: fe, Xr, q } = F1;
    const E = g.map((gu, u) => periods.map((t, k) => (gu > 0 && !D[u][k] ? rel(t, gu) : null)));
    const seen = [...new Set(E.flat().filter((e) => e !== null))].sort((a, b) => a - b);
    let leads;
    if (o.leads === 'all') leads = seen.slice(0, -1);
    else if (Array.isArray(o.leads) && o.leads.length && o.leads.every((e) => typeof e === 'number' && e < 0)) {
      leads = [...new Set(o.leads.map((e) => rel(e, 0)))].sort((a, b) => a - b);
      const inWin = leads.filter((e) => e >= -P.a);
      if (inWin.length) return refuse('bad-option', 'Relative period ' + inWin.join(', ') + ' lies in the anticipation window (from -' + P.a + '): it may hold an effect and cannot be tested as a lead.');
      const miss = leads.filter((e) => !seen.includes(e));
      if (miss.length) return refuse('bad-option', 'No untreated observation at relative period ' + miss.join(', ') + '.');
    } else return refuse('bad-option', "leads must be 'all' or a list of negative relative periods.");
    if (!leads.length) return refuse('too-few-periods', 'No lead can be tested: every treated cohort has a single pre-treatment period.');
    const nObs = D.flat().filter((d) => !d).length, K = leads.length + q + Tn, m = leads.length, mq = m + q;
    if (nU < 2 || nObs <= K) return refuse('too-few-units', 'Too few untreated observations for the clustered standard errors.');
    // Untreated observations as flat vectors (unit by unit), effects partialled out.
    const flat = (M, h) => { const v = new Float64Array(nObs); let i = 0; for (let u = 0; u < nU; u++) for (let k = 0; k < Tn; k++) if (!D[u][k]) v[i++] = M[u][k] - h.a[u] - h.l[k]; return v; };
    const yt = flat(y, fe);
    // Regressors: the lead indicators, then any covariates (y ~ leads + x | unit + period); the test is on the leads.
    const zero = { a: new Array(nU).fill(0), l: new Array(Tn).fill(0) };
    const L = [...leads.map((e) => { const M = E.map((r) => r.map((v) => (v === e ? 1 : 0))); return flat(M, solve(...sums(M))); }), ...Xr.map((M) => flat(M, zero))];
    // Sampling weights: each observation carries its unit's weight (weighted least squares; score w_u x'e).
    const wf = new Float64Array(nObs);
    for (let u = 0, i = 0; u < nU; u++) for (let k = 0; k < Tn; k++) if (!D[u][k]) wf[i++] = P.om[u];
    const dot = (A, Bv) => { let s = 0; for (let i = 0; i < nObs; i++) s += wf[i] * A[i] * Bv[i]; return s; };
    const LtL = L.map((A) => L.map((Bv) => dot(A, Bv)));
    if (q) {
      const jb = firstPivotFail(LtL, LtL.map((r, i) => r[i]));
      if (jb >= m) return refuse('collinear-covariates', 'Covariate ' + P.xnames[jb - m] + ' is collinear with the leads tested (or the covariates before it); leave it out.');
    }
    const Bf = invert(LtL);
    if (!Bf) return refuse('collinear', 'The chosen leads cannot be separated from the unit and period effects: leave out at least one lead (give a shorter list) or use leads \'all\'.');
    const Lty = L.map((A) => dot(A, yt));
    const bf = Bf.map((r) => r.reduce((s, v, j) => s + v * Lty[j], 0));
    const res = Float64Array.from(yt);
    for (let a = 0; a < mq; a++) for (let i = 0; i < nObs; i++) res[i] -= L[a][i] * bf[a];
    const Mt = Array.from({ length: mq }, () => new Array(mq).fill(0)), sc = new Float64Array(mq);
    for (let u = 0, i = 0; u < nU; u++) {
      const i1 = i + D[u].filter((d) => !d).length;
      for (let a = 0; a < mq; a++) { let s = 0; for (let j = i; j < i1; j++) s += L[a][j] * res[j]; sc[a] = P.om[u] * s; }
      for (let a = 0; a < mq; a++) for (let c = 0; c < mq; c++) Mt[a][c] += sc[a] * sc[c];
      i = i1;
    }
    const { G: nG, n: nF } = F1.cnt, KF = K - Tn + F1.cnt.T;   // fixest counts: singletons removed (did-7)
    const fac = (nG / (nG - 1)) * ((nF - 1) / (nF - KF));
    const CC = clusterCheck(nG), zc = CC.withheld ? null : z;
    const BM = Bf.map((r) => Mt[0].map((_, j) => r.reduce((s, v, l) => s + v * Mt[l][j], 0)));
    const Vf = BM.map((r) => Bf[0].map((_, j) => fac * r.reduce((s, v, l) => s + v * Bf[l][j], 0)));
    const b = bf.slice(0, m), V = Vf.slice(0, m).map((r) => r.slice(0, m));
    // A cluster covariance has rank G - 1 at most, and a variance that is rounding error beside its estimate (a
    // saturated fit) is no variance: both are singular, whatever the units of y (the scaled invert would not see them).
    const bMax = b.reduce((t, v) => Math.max(t, Math.abs(v)), 0);
    const degenerate = m > nG - 1 || V.some((r, i) => !(r[i] > 1e-24 * bMax * bMax));
    const Vi = degenerate ? null : invert(V);
    if (!Vi) return refuse('collinear', 'The lead estimates have a singular covariance: the joint test cannot be formed.');
    const chi2 = b.reduce((s, bi, i) => s + bi * Vi[i].reduce((t, v, j) => t + v * b[j], 0), 0);
    const notes = P.notes.slice();
    if (P.a > 0) notes.push('Only leads below -' + P.a + ' are tested: later pre-treatment periods may hold anticipation effects.');
    if (o.leads === 'all') notes.push('Relative period ' + seen[seen.length - 1] + ' is the reference lead (collinear with the unit effects when every lead is in): each lead estimate is a contrast with it.');
    else if (leads.length < seen.length) notes.push('Leads not chosen (' + seen.filter((e) => !leads.includes(e)).join(', ') + ') are pooled with the never-treated units in the reference, so they are assumed to be zero.');
    if (CC.withheld) notes.push(CC.note);
    else { notes.push('The F test (on ' + (nG - 1) + ' degrees of freedom) is the headline; the chi-square p beside it is too small with few units.'); if (CC.note) notes.push(CC.note); }
    return {
      ok: true, method: 'bjs-pretrend', controlGroup: P.control,
      label: 'Information only: a joint test of whether untreated outcomes differ from the reference period before treatment. Failing to reject does not prove parallel trends (the test has limited power); rejecting does not by itself show that the main result is biased.',
      leads: leads.map((e, i) => ({ e, ...ci(b[i], Math.sqrt(V[i][i]), zc) })),
      covariates: P.xnames.map((nm, j) => P.inUnits(j, { name: nm, ...ci(bf[m + j], Math.sqrt(Vf[m + j][m + j]), zc) })),
      wald: { stat: chi2 / m, df1: m, df2: nG - 1, p: CC.withheld ? null : dist.fSf(chi2 / m, m, nG - 1), chi2, pChi2: CC.withheld ? null : dist.chi2Sf(chi2, m) },
      nUnits: nU, nObs, periods, notes, dropped: P.dropped, inference: CC.inference, warning: CC.warning,
    };
  }

  return Object.freeze({ sunAbraham, imputation, pretrends });
}
