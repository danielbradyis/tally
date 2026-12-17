// Tally engine, results: three dose-response curves beside the Schild regression of curves4.mjs (catalogue row 10.7;
// statistics batch 24, 9 Dec 2026). MIT, Copyright (c) 2026 Daniel Brady. Clean-room, from the formulas only:
// Black and Leff (1983) Proc R Soc Lond B 220:141-162 (the operational model with a slope, E = Em t^n A^n / ((A + KA)^n +
// t^n A^n), and EC50 = KA / ((2 + t^n)^(1/n) - 1)); Black, Leff, Shankley and Wood (1985) Br J Pharmacol 84:561-571 (the
// model fitted jointly to curves after receptor inactivation, KA, Em and n shared, tau per curve); Kenakin, Watson, Muniz-
// Medina, Christopoulos and Novick (2012) ACS Chem Neurosci 3:193-203 (log(tau / KA), the transduction ratio); Motulsky and
// Christopoulos (2004) Fitting models to biological data, ch. 41 and 43 (a biphasic curve as the sum of two logistic terms
// sharing bottom and top; a bell-shaped curve as a rising and a falling logistic term). No code of any package was read.
//
// All three are least squares with normal errors of one variance, in log10 dose (a dose of 0 is the limit at -infinity), by the
// damped Gauss-Newton loop of ../nls/scoring.mjs on exact derivatives. Inputs are put on a standard scale first (log dose
// minus its mean; response minus its mean over its SD), so the answer does not depend on the units of either column.
// Multistart: a grid over the nonlinear parameters, the linear ones (bottom, top, plateaus, basal, Em) solved exactly at each
// grid point; the 8 best grid points are each fitted and the lowest residual sum of squares kept; startsAgreeing counts the
// fits that reached it (relative 1e-9). Covariance s^2 (J'J)^-1, s^2 = RSS / (n - p); Wald t intervals on n - p df.
//
//   dose_biphasic { x: doses >= 0, y }: Y = bottom + (top - bottom) [f / (1 + 10^((logEC50_1 - X) n1)) + (1 - f) /
//     (1 + 10^((logEC50_2 - X) n2))], X = log10 dose, 0 < f < 1, n1, n2 > 0, logEC50_1 < logEC50_2 (the labels are fixed by
//     order, so the two phases cannot swap). Option level.
//   dose_bell { x, y }: Y = base + (peak - base) / (1 + 10^((logEC50_1 - X) n1)) + (final - peak) / (1 + 10^((logEC50_2 - X)
//     n2)), n1, n2 > 0, logEC50_1 < logEC50_2: rises (or falls) from base to peak about logEC50_1 and goes on to final about
//     logEC50_2. Option level.
//   operational_model { curves: [{ name, x: concentrations >= 0, y }, ...] } (1 to 10 curves): E = basal + (Em - basal) g,
//     g = tau^n A^n / ((A + KA)^n + tau^n A^n); basal, Em, log10 KA and n shared, log10 tau per curve. Options em (a known
//     system maximum, then held fixed: needed with one curve, as KA and tau cannot both be found from one full-agonist
//     curve), level. Per curve: logTau, logTauOverKA (log10 tau - log10 KA), EC50 and Emax of the curve, with delta-method
//     SEs of the logs.
// Output: { ok, analysis, n, df, parameters: [{ name, estimate, se, interval }], rss, sigma, rSquared, startsAgreeing, level,
//   warnings } (+ curves for the operational model). Warnings: limit_at_bound (a fitted logEC50 at the edge of the grid range,
//   two log units beyond the doses: the curve was not seen to turn there), phases_not_separated (logEC50_2 - logEC50_1 below
//   0.1), weakly_identified (the fraction within 0.02 of 0 or 1 or with SE above 0.3, a log10 EC50 with SE above 1, or a Hill slope at its cap of 100 or with SE above its estimate; job g10-s1).
// Refusals { ok: false, analysis, reason }: data_missing, values reasons (field), lengths_differ, bad_dose (negative),
//   doses_differ_only_by_rounding, too_few_doses (fewer than 6 distinct doses for the 7-parameter curves; 3 per curve),
//   too_few_values (n <= p + 1), y_constant, exact_fit, bad_curve, bad_curve_name ('__proto__' and the like, or repeated),
//   too_many_curves (above 10), bad_em, bad_level, too_large (above 5000 rows; the operational model above 1000 rows in all), not_converged (no start reached a minimum),
//   not_identifiable also when no start finished and one logistic phase explains the data about as well (extra F test, 5%; job g10-s1),
//   budget_exhausted (every start ran out of its iteration or evaluation budget: not a failure of the fit itself),
//   not_identifiable.
// Work: grid points x rows at most about 3e7 model values, each fit at most 200 iterations and 1000 evaluations; the slowest
// allowed cases (5000 rows for the two-term curves, about 0.3 s; 10 curves and 1000 rows for the operational model, about
// 1 s) are timed in test/sb24.test.mjs.
import { refuse, plain, numbers, isList } from './sbkit.mjs';
import { nearConstant, nearTies, rssIsZero, sumSquares } from './zerotest.mjs';
import { scoringFit } from '../nls/scoring.mjs';
import { chol, cholSolve, badLabel } from './sb21kit.mjs';

const LN10 = Math.LN10, MAX_ROWS = 5000, MAX_OP_ROWS = 1000, MAX_CURVES = 10, KEEP = 8;
const sig = u => (u >= 0 ? Math.exp(-u) / (1 + Math.exp(-u)) : 1 / (1 + Math.exp(u)));   // 1 / (1 + e^u)

// least squares of y on the columns B (rows of basis values); null when singular
function linSolve(B, y) {
  const p = B[0].length, A = Array.from({ length: p }, () => new Array(p).fill(0)), r = new Array(p).fill(0);
  for (let i = 0; i < y.length; i++) { const b = B[i]; for (let a = 0; a < p; a++) { r[a] += b[a] * y[i]; for (let c = a; c < p; c++) A[a][c] += b[a] * b[c]; } }
  for (let a = 0; a < p; a++) for (let c = 0; c < a; c++) A[a][c] = A[c][a];
  const L = chol(A); return L ? cholSolve(L, r) : null;
}

export function createDoseCurves({ dist }) {
  // the common fitting core. M: { p, names, value(theta, i, grad) (grad filled when given), valid(theta), starts: [theta] }
  function fitCore(id, M, y, n) {
    let budget = 0, failed = 0, unident = 0;
    const at = th => {
      if (!M.valid(th)) return null;
      const J = new Array(n), r = new Array(n), w = new Array(n).fill(1), s = new Array(n);
      let Q = 0;
      for (let i = 0; i < n; i++) {
        const g = new Array(M.p), f = M.value(th, i, g);
        if (!Number.isFinite(f) || !g.every(Number.isFinite)) return null;
        J[i] = g; r[i] = y[i] - f; s[i] = Math.abs(y[i]) + Math.abs(f); Q += r[i] * r[i];
      }
      return { Q, J, w, r, s };
    };
    const tss = sumSquares(y), zero = Q => rssIsZero(Q, tss, tss);
    const fits = [];
    for (const s of M.starts) {
      const f = scoringFit({ p: M.p, at, theta0: s, maxIter: 200, maxEvals: 1000, zero });
      if (f.ok) fits.push(f);
      else if (f.reason === 'not_converged' && (f.iterations >= 200 || f.evals > 1000)) budget++;
      else if (f.reason === 'not_identifiable') unident++;
      else failed++;
    }
    if (!fits.length) return { no: refuse(id, budget ? 'budget_exhausted' : unident && !failed ? 'not_identifiable' : 'not_converged') };
    fits.sort((a, b) => a.Q - b.Q);
    const best = fits[0], agree = fits.filter(f => f.Q - best.Q <= 1e-9 * Math.max(best.Q, 1e-300)).length;
    return { best, agree };
  }
  // the grid: for each nonlinear point, the linear parameters by least squares; the KEEP best full parameter vectors
  function gridStarts(points, build, y) {
    const scored = [];
    for (const nl of points) {
      const B = build.basis(nl); if (!B) continue;
      const c = linSolve(B, y); if (!c) continue;
      let q = 0; for (let i = 0; i < y.length; i++) { let f = 0; for (let j = 0; j < c.length; j++) f += B[i][j] * c[j]; q += (y[i] - f) ** 2; }
      if (Number.isFinite(q)) scored.push({ q, th: build.full(nl, c) });
    }
    scored.sort((a, b) => a.q - b.q);
    const keep = scored.slice(0, KEEP).map(s => s.th); keep.bestQ = scored.length ? scored[0].q : Infinity;
    return keep;
  }
  // 10.7 label (job g10-s1): when no start of a two-term fit finished within its budget, ask whether one logistic phase (bottom, top,
  // log EC50, slope; the nested simpler curve) explains the data about as well as the best two-term start did (extra F test of the 3
  // extra parameters at the 5% level on the standard scale). If so, the two-term curve is not identifiable from these data.
  function onePhaseEnough(X, y, n, lo, hi, q2) {
    if (!Number.isFinite(q2)) return false;
    let q1 = Infinity;
    for (let k = 0; k <= 60; k++) for (const nn of [0.5, 0.7, 1, 1.4, 2, 3, 5]) {
      const L = lo - 1 + (hi - lo + 2) * k / 60;
      const B = X.map(Xi => { const s = Xi === -Infinity ? 0 : sig((L - Xi) * nn * LN10); return [1 - s, s]; });
      const c = linSolve(B, y); if (!c) continue;
      let q = 0; for (let i = 0; i < n; i++) q += (y[i] - B[i][0] * c[0] - B[i][1] * c[1]) ** 2;
      if (q < q1) q1 = q;
    }
    const df2 = n - 7, crit = dist.fInv(0.95, 3, df2);
    return df2 > 0 && Number.isFinite(crit) && ((q1 - q2) / 3) / Math.max(q2 / df2, 1e-300) <= crit;
  }
  const tq = (level, df) => dist.tInv(1 - (1 - level) / 2, df);
  function readXY(id, q) {
    if (!plain(q)) return { no: refuse(id, 'data_missing') };
    const X = numbers(q.x), Y = numbers(q.y);
    if (X.reason) return { no: refuse(id, X.reason, { field: 'x' }) };
    if (Y.reason) return { no: refuse(id, Y.reason, { field: 'y' }) };
    if (X.values.length !== Y.values.length) return { no: refuse(id, 'lengths_differ') };
    if (X.values.some(v => v < 0)) return { no: refuse(id, 'bad_dose') };
    if (nearTies(X.values)) return { no: refuse(id, 'doses_differ_only_by_rounding') };
    return { x: X.values, y: Y.values };
  }
  function scaleY(y) {
    const n = y.length; let m = 0; for (const v of y) m += v; m /= n;
    let s = 0; for (const v of y) s += (v - m) ** 2; s = Math.sqrt(s / n);
    return { m, s, z: y.map(v => (v - m) / s) };
  }
  // log10 doses (0 -> -Infinity), centred on the mean log of the positive doses; the grid range lo..hi of the positive doses
  function logDoses(x) {
    const pos = x.filter(v => v > 0).map(Math.log10);
    let c = 0; for (const v of pos) c += v; c /= pos.length;
    return { c, X: x.map(v => (v > 0 ? Math.log10(v) - c : -Infinity)), lo: Math.min(...pos) - c, hi: Math.max(...pos) - c };
  }
  function common(id, q, o, p) {
    const level = o.level === undefined ? 0.95 : o.level;
    if (!(typeof level === 'number' && level > 0.5 && level < 1)) return { no: refuse(id, 'bad_level') };
    const d = readXY(id, q); if (d.no) return d;
    const n = d.x.length;
    if (n > MAX_ROWS) return { no: refuse(id, 'too_large', { max: MAX_ROWS }) };
    const distinct = new Set(d.x.filter(v => v > 0)).size;
    if (distinct < 6) return { no: refuse(id, 'too_few_doses', { min: 6 }) };
    if (n <= p + 1) return { no: refuse(id, 'too_few_values', { min: p + 2 }) };
    if (nearConstant(d.y)) return { no: refuse(id, 'y_constant') };
    return { ...d, n, level };
  }
  // the report from the fit on the standard scale: natural parameters by back(theta) -> values, and their Jacobian by
  // central differences of back (exact for the linear maps used here)
  function report(id, M, F, y, n, level, names, back, extra = {}) {
    const p = M.p, th = F.best.theta, df = n - p;
    const tss0 = sumSquares(y.z);   // y.z is centred: its sum of squares is the total sum of squares on the standard scale
    if (rssIsZero(F.best.Q, tss0, tss0)) return refuse(id, 'exact_fit');
    const s2 = F.best.Q / df, est = back(th), k = est.length;
    // linear maps from the standard scale: the derivative of back by differences of size 1 is exact
    const G = Array.from({ length: k }, () => new Array(p).fill(0));
    for (let j = 0; j < p; j++) { const t = th.slice(); t[j] += 1; const e1 = back(t); t[j] -= 2; const e0 = back(t); for (let a = 0; a < k; a++) G[a][j] = (e1[a] - e0[a]) / 2; }
    const V = (a, b) => { let v = 0; for (let i = 0; i < p; i++) for (let j = 0; j < p; j++) v += G[a][i] * F.best.Hinv[i][j] * G[b][j]; return v * s2; };
    const t = tq(level, df);
    const parameters = names.map((nm, a) => { const se = Math.sqrt(Math.max(V(a, a), 0)); return { name: nm, estimate: est[a], se, interval: [est[a] - t * se, est[a] + t * se] }; });
    const rss = F.best.Q * y.s * y.s;
    return { ok: true, analysis: id, n, df, parameters, rss, sigma: Math.sqrt(rss / df), rSquared: 1 - F.best.Q / tss0, startsAgreeing: F.agree, level, ...extra, cov: V };
  }
  function strip(r) { if (r.ok) delete r.cov; return r; }

  // ---- biphasic and bell: theta = [lin1, lin2, (lin3), (f), L1, n1, L2, n2] on the standard scale
  function twoTerm(id, input, options, bell) {
    const o = plain(options) ? options : {};
    const p = 7, C = common(id, input, o, p); if (C.no) return C.no;
    const { x, n, level } = C, y = scaleY(C.y), D = logDoses(x), X = D.X;
    // theta: biphasic [bottom, top, f, L1, n1, L2, n2]; bell [base, peak, final, L1, n1, L2, n2]
    const value = (th, i, g) => {
      const L1 = th[3], n1 = th[4], L2 = th[5], n2 = th[6], Xi = X[i];
      const u1 = Xi === -Infinity ? Infinity : (L1 - Xi) * n1 * LN10, u2 = Xi === -Infinity ? Infinity : (L2 - Xi) * n2 * LN10;
      const s1 = sig(u1), s2 = sig(u2), d1 = -s1 * (1 - s1), d2 = -s2 * (1 - s2);
      const w1 = Xi === -Infinity ? 0 : (L1 - Xi) * LN10, w2 = Xi === -Infinity ? 0 : (L2 - Xi) * LN10;
      let f, c1, c2;
      if (!bell) {
        const [b, t, fr] = th, S = fr * s1 + (1 - fr) * s2;
        f = b + (t - b) * S; c1 = (t - b) * fr; c2 = (t - b) * (1 - fr);
        if (g) { g[0] = 1 - S; g[1] = S; g[2] = (t - b) * (s1 - s2); }
      } else {
        const [b, pk, fi] = th;
        f = b + (pk - b) * s1 + (fi - pk) * s2; c1 = pk - b; c2 = fi - pk;
        if (g) { g[0] = 1 - s1; g[1] = s1 - s2; g[2] = s2; }
      }
      if (g) { g[3] = c1 * d1 * n1 * LN10; g[4] = c1 * d1 * w1; g[5] = c2 * d2 * n2 * LN10; g[6] = c2 * d2 * w2; }
      return f;
    };
    const lo = D.lo - 2, hi = D.hi + 2;
    const valid = th => th[4] > 0 && th[6] > 0 && th[5] > th[3] && th[4] < 100 && th[6] < 100 && (bell || (th[2] > 0 && th[2] < 1))
      && th[3] > lo - 1e-12 && th[5] < hi + 1e-12;
    // grid: L1 < L2 over 8 points of the dose range, slopes 0.7 and 2, f 0.25, 0.5, 0.75 (biphasic)
    const Lg = Array.from({ length: 8 }, (_, k) => D.lo + (D.hi - D.lo) * (k + 0.5) / 8), pts = [];
    for (let a = 0; a < 8; a++) for (let b = a + 1; b < 8; b++) for (const n1 of [0.7, 2]) for (const n2 of [0.7, 2])
      for (const fr of bell ? [null] : [0.25, 0.5, 0.75]) pts.push({ L1: Lg[a], L2: Lg[b], n1, n2, fr });
    const build = {
      basis: nl => X.map(Xi => {
        const s1 = Xi === -Infinity ? 0 : sig((nl.L1 - Xi) * nl.n1 * LN10), s2 = Xi === -Infinity ? 0 : sig((nl.L2 - Xi) * nl.n2 * LN10);
        if (bell) return [1 - s1, s1 - s2, s2];
        const S = nl.fr * s1 + (1 - nl.fr) * s2; return [1 - S, S];
      }),
      full: (nl, c) => (bell ? [c[0], c[1], c[2], nl.L1, nl.n1, nl.L2, nl.n2] : [c[0], c[1], nl.fr, nl.L1, nl.n1, nl.L2, nl.n2]),
    };
    const M = { p, value, valid, starts: gridStarts(pts, build, y.z) };
    const F = fitCore(id, M, y.z, n);
    if (F.no) return F.no.reason === 'budget_exhausted' && onePhaseEnough(X, y.z, n, D.lo, D.hi, M.starts.bestQ) ? refuse(id, 'not_identifiable', { detail: 'one_phase_explains_the_data' }) : F.no;
    const names = bell ? ['base', 'peak', 'final', 'logEC50_1', 'hill1', 'logEC50_2', 'hill2'] : ['bottom', 'top', 'fraction1', 'logEC50_1', 'hill1', 'logEC50_2', 'hill2'];
    const back = th => [th[0] * y.s + y.m, th[1] * y.s + y.m, bell ? th[2] * y.s + y.m : th[2], th[3] + D.c, th[4], th[5] + D.c, th[6]];
    const th = F.best.theta, warnings = [];
    if (th[3] - lo < 1e-6 || hi - th[5] < 1e-6) warnings.push('limit_at_bound');
    if (th[5] - th[3] < 0.1) warnings.push('phases_not_separated');
    const r = report(id, M, F, y, n, level, names, back, { warnings });
    if (!r.ok) return r;
    // weakly identified (10.7 label, job g10-s1): the fraction within 0.02 of 0 or 1, a log10 EC50 with SE above 1 log unit, or a Hill slope at its cap (100)
    { const P = r.parameters, byName = nm => P.find(q => q.name === nm), fr = bell ? null : byName('fraction1').estimate;
      if ((fr !== null && (fr < 0.02 || fr > 0.98)) || ['logEC50_1', 'logEC50_2'].some(nm => byName(nm).se > 1) || ['hill1', 'hill2'].some(nm => byName(nm).estimate >= 99 || byName(nm).se > byName(nm).estimate) || (fr !== null && byName('fraction1').se > 0.3)) warnings.push('weakly_identified'); }
    r.fitted = x.map((_, i) => value(th, i, null) * y.s + y.m);
    return strip(r);
  }

  // ---- the operational model: theta = [basal, Em (unless fixed), k = log10 KA, n, t_1..t_J] on the standard scale
  function operational(input, options) {
    const id = 'operational_model', q = plain(input) ? input : {}, o = plain(options) ? options : {};
    const level = o.level === undefined ? 0.95 : o.level;
    if (!(typeof level === 'number' && level > 0.5 && level < 1)) return refuse(id, 'bad_level');
    if (o.em !== undefined && !(typeof o.em === 'number' && Number.isFinite(o.em) && Math.abs(o.em) < 1e75)) return refuse(id, 'bad_em');
    if (!isList(q.curves) || !q.curves.length) return refuse(id, 'data_missing');
    if (q.curves.length > MAX_CURVES) return refuse(id, 'too_many_curves', { max: MAX_CURVES });
    const seen = new Map(), cx = [], cy = [], cj = [], names = [];
    for (const [j, c] of Array.from(q.curves).entries()) {
      if (!plain(c)) return refuse(id, 'bad_curve', { index: j });
      const nm = c.name === undefined ? 'curve ' + (j + 1) : c.name;
      if (badLabel(nm) || seen.has(nm)) return refuse(id, 'bad_curve_name', { index: j });
      seen.set(nm, j); names.push(nm);
      const d = readXY(id, c); if (d.no) return { ...d.no, index: j };
      if (new Set(d.x.filter(v => v > 0)).size < 3) return refuse(id, 'too_few_doses', { index: j, min: 3 });
      d.x.forEach((v, i) => { cx.push(v); cy.push(d.y[i]); cj.push(j); });
    }
    const J = names.length, fixedEm = o.em !== undefined, n = cx.length;
    if (J === 1 && !fixedEm) return refuse(id, 'em_needed_for_one_curve');
    if (n > MAX_OP_ROWS) return refuse(id, 'too_large', { max: MAX_OP_ROWS });
    if (nearTies(cx)) return refuse(id, 'doses_differ_only_by_rounding');
    const p = (fixedEm ? 3 : 4) + J;
    if (n <= p + 1) return refuse(id, 'too_few_values', { min: p + 2 });
    if (nearConstant(cy)) return refuse(id, 'y_constant');
    const y = scaleY(cy), D = logDoses(cx), X = D.X, emZ = fixedEm ? (o.em - y.m) / y.s : null;
    const iK = fixedEm ? 1 : 2, iN = iK + 1, iT = iN + 1;
    // v = n ln10 (t + a - log10(A + KA)), log10(A + KA) = max(a, k) + log10(1 + 10^-|a - k|); g = 1 / (1 + e^-v)
    const gOf = (th, i, out) => {
      const a = X[i]; if (a === -Infinity) { out.g = 0; out.dv = null; return; }
      const k = th[iK], nn = th[iN], t = th[iT + cj[i]];
      const lsum = Math.max(a, k) + Math.log10(1 + 10 ** -Math.abs(a - k)), z = t + a - lsum, v = nn * LN10 * z;
      out.g = sig(-v); out.dk = -nn * LN10 / (1 + 10 ** (a - k)); out.dn = LN10 * z; out.dt = nn * LN10;
    };
    const tmp = {};
    const value = (th, i, g) => {
      gOf(th, i, tmp);
      const b = th[0], em = fixedEm ? emZ : th[1], G = tmp.g, f = b + (em - b) * G;
      if (g) {
        g.fill(0); g[0] = 1 - G; if (!fixedEm) g[1] = G;
        if (X[i] !== -Infinity) { const dv = (em - b) * G * (1 - G); g[iK] = dv * tmp.dk; g[iN] = dv * tmp.dn; g[iT + cj[i]] = dv * tmp.dt; }
      }
      return f;
    };
    const valid = th => th[iN] > 0 && th[iN] < 100 && Math.abs(th[iK]) < 40 && th.slice(iT).every(t => Math.abs(t) < 40);
    // grid: log KA over the dose range +- 1, n 0.7, 1, 1.5; each curve's log tau by two sweeps over -1.5 .. 2.5
    const Kg = Array.from({ length: 9 }, (_, k) => D.lo - 1 + (D.hi - D.lo + 2) * k / 8), Tg = [-1.5, -1, -0.5, 0, 0.5, 1, 1.5, 2, 2.5];
    const basisAt = th => { const o2 = {}; return X.map((_, i) => { gOf(th, i, o2); return fixedEm ? [1 - o2.g] : [1 - o2.g, o2.g]; }); };
        const lin = th => {
      const B = basisAt(th), yy = fixedEm ? y.z.map((v, i) => v - emZ * (1 - B[i][0])) : y.z;   // E - Em g = basal (1 - g)
      const c = linSolve(B, yy); if (!c) return null;
      let q2 = 0; for (let i = 0; i < n; i++) { let f = 0; for (let j = 0; j < c.length; j++) f += B[i][j] * c[j]; q2 += (yy[i] - f) ** 2; }
      return { c, q: q2 };
    };
    const scored = [];
    for (const k of Kg) for (const nn of [0.7, 1, 1.5]) {
      const th = new Array(p).fill(0); th[iK] = k; th[iN] = nn; for (let j = 0; j < J; j++) th[iT + j] = 0.5;
      let cur = lin(th);
      for (let sweep = 0; sweep < 2; sweep++) for (let j = 0; j < J; j++) {
        let bestT = th[iT + j], bestQ = cur ? cur.q : Infinity;
        for (const t of Tg) { th[iT + j] = t; const r = lin(th); if (r && r.q < bestQ) { bestQ = r.q; bestT = t; } }
        th[iT + j] = bestT; cur = lin(th);
      }
      if (!cur) continue;
      const full = th.slice(); full[0] = cur.c[0]; if (!fixedEm) full[1] = cur.c[1];
      scored.push({ q: cur.q, th: full });
    }
    scored.sort((a, b) => a.q - b.q);
    const M = { p, value, valid, starts: scored.slice(0, KEEP).map(s => s.th) };
    const F = fitCore(id, M, y.z, n); if (F.no) return F.no;
    // reported: basal, Em (if fitted), logKA, n, logTau_j, then derived per curve (log tau - log KA)
    const pn = ['basal', ...(fixedEm ? [] : ['Em']), 'logKA', 'n', ...names.map(nm => 'logTau: ' + nm)];
    const back = th => [th[0] * y.s + y.m, ...(fixedEm ? [] : [th[1] * y.s + y.m]), th[iK] + D.c, th[iN], ...th.slice(iT)];
    const r = report(id, M, F, y, n, level, pn, back, { emFixed: fixedEm ? o.em : null, warnings: [] });
    if (!r.ok) return r;
    const th = F.best.theta, tqv = tq(level, r.df), Hs = F.best.Hinv, s2 = F.best.Q / r.df;
    // delta method on the standard-scale parameters for the derived quantities of each curve
    const dm = (fn) => {
      const v0 = fn(th), g = new Array(p);
      for (let j = 0; j < p; j++) { const h = 1e-6 * Math.max(1, Math.abs(th[j])), a = th.slice(), b = th.slice(); a[j] += h; b[j] -= h; g[j] = (fn(a) - fn(b)) / (2 * h); }
      let v = 0; for (let i = 0; i < p; i++) for (let j = 0; j < p; j++) v += g[i] * Hs[i][j] * g[j];
      const se = Math.sqrt(Math.max(v * s2, 0)); return { estimate: v0, se, interval: [v0 - tqv * se, v0 + tqv * se] };
    };
    r.curves = names.map((nm, j) => {
      const logEc = t => { const nn = t[iN], tn = 10 ** (nn * t[iT + j]); return t[iK] + D.c - Math.log10((2 + tn) ** (1 / nn) - 1); };
      const emax = t => { const tn = 10 ** (t[iN] * t[iT + j]), em = fixedEm ? emZ : t[1]; return (t[0] + (em - t[0]) * tn / (1 + tn)) * y.s + y.m; };
      return { name: nm, logTau: r.parameters[iT + j], logTauOverKA: dm(t => t[iT + j] - (t[iK] + D.c)), logEC50: dm(logEc), emax: dm(emax) };
    });
    r.fitted = cx.map((_, i) => value(th, i, null) * y.s + y.m);
    return strip(r);
  }
  const wrap = (id, f) => (input, options = {}) => { try { return f(input, options); } catch (e) { return refuse(id, 'internal_error', { detail: String((e && e.message) || e).slice(0, 200) }); } };
  return { biphasic: wrap('dose_biphasic', (i, o) => twoTerm('dose_biphasic', i, o, false)), bell: wrap('dose_bell', (i, o) => twoTerm('dose_bell', i, o, true)),
    operational: wrap('operational_model', operational) };
}
