// Tally engine, results: benchmark dose (catalogue row 10.15) for a quantal response (extra risk, log-logistic model)
// and a continuous response (relative deviation, Hill model), with BMDL and BMDU by profile likelihood.
// MIT, Copyright (c) 2026 Daniel Brady. Clean-room, from EFSA Scientific Committee (2022) Guidance on the use of the
// benchmark dose approach in risk assessment, EFSA Journal 20(10):7584 (definitions of extra risk, relative deviation,
// the BMD and its 90% interval), Crump (1984) Fundam Appl Toxicol 4:854 and Slob (2002) Toxicol Sci 66:298 (the
// models), Nelder and Mead (1965) and Lagarias et al. (1998) (the simplex search). No code of BMDS or PROAST was read.
//
// benchmarkDose(input, { bmr, level })
//   Quantal: { groups: [{ dose, n, affected }] }. P(d) = g + (1 - g) / (1 + exp(-a - b ln d)), P(0) = g, b > 0,
//   0 <= g < 1; binomial log-likelihood sum [y ln P + (n - y) ln(1 - P)] (the binomial coefficients left out).
//   Extra risk (P(d) - g) / (1 - g) = bmr (default 0.10) at ln BMD = (logit(bmr) - a) / b.
//   Continuous: { dose, response } (one value per subject) or { groups: [{ dose, mean, sd, n }] }. Hill model
//   mu(d) = a + c d^h / (k^h + d^h), 0 < h < 18 (the bound of US EPA BMDS; without one the profile can run to a step), k > 0, normal errors with one variance (its estimate RSS / N profiled out:
//   ll = -N/2 (ln(2 pi RSS / N) + 1), RSS from the subjects, or sum (n_i - 1) sd_i^2 + n_i (mean_i - mu_i)^2).
//   Relative deviation: |mu(BMD) - a| = bmr |a| (default bmr 0.05), BMD = k (r / (1 - r))^(1/h), r = bmr |a| / |c|;
//   when r >= 1 the fitted curve never reaches the BMR (bmr_not_reached).
//   Fitting: the simplex search from several starts on scaled doses and responses, each restarted at its best point
//   until a restart gains under 1e-10; at least two starts must reach the best log-likelihood to within 1e-6, else
//   not_converged. Profile: for a fixed BMD the other parameters (rewritten in terms of the BMD) are maximised, from
//   the neighbouring profile point, from the fit and from the fit with the slope or exponent moved either way. BMDL and BMDU: where 2 (ll_max - ll_profile(BMD)) equals the
//   chi-square (1 df) quantile at level (default 0.90, so each limit is a one-sided 95% limit, EFSA's default),
//   searched out to 10^6 times the BMD either way and found by bisection to 1e-10 in ln BMD; a side not reached is null
//   with bmdlReason or bmduReason 'not_bounded'. Flags: bmd_above_highest_dose, bmd_below_lowest_positive_dose.
//   Model averaging (EFSA's recommended default) and other model families are not built here.
// Work: up to 1,000 groups, 200 distinct doses and 1,000,000 subjects (too_large); about 1.5 s at 200 doses.
// Reference: test/refs-sb12.json (SciPy minimize from several starts; the profile by SLSQP with the BMD as an equality
//   constraint on the natural parameters; brentq for the limits).
// Refusals { ok: false, analysis: 'benchmark_dose', reason }: data_missing, bad_group (index), mixed_input, too_large,
// too_few_doses, bad_bmr, bad_level, no_response_change, bmr_not_reached, not_converged, values_missing and the like.
import { refuse, numbers, plain, isList, fin } from './sbkit.mjs';

const ID = 'benchmark_dose';
const LN2PI = Math.log(2 * Math.PI);
// the Hill exponent is kept within (0, 18), as US EPA BMDS restricts it: h = 18 / (1 + exp(-t))
export const HILL_MAX = 18;
const MAX_DOSES = 200;   // distinct doses: about 1.5 s at the cap (measured 8 Dec 2026)
const H = t => HILL_MAX / (1 + Math.exp(-t)), Hinv = h => -Math.log(HILL_MAX / h - 1);

// Nelder-Mead minimisation of f from x0 (simplex steps `step`), restarted at its best point until a restart gains < 1e-10
function simplex(f, x0, step, maxEval = 20000) {
  const n = x0.length;
  let best = x0.slice(), fb = f(best), evals = 1;
  for (let round = 0; round < 30; round++) {
    const P = [best.slice()], F = [fb];
    for (let i = 0; i < n; i++) { const p = best.slice(); p[i] += step[i] || 0.1; P.push(p); F.push(f(p)); evals++; }
    for (let it = 0; it < 5000 && evals < maxEval; it++) {
      const idx = [...F.keys()].sort((i, j) => F[i] - F[j]);
      const Ps = idx.map(i => P[i]), Fs = idx.map(i => F[i]);
      for (let i = 0; i <= n; i++) { P[i] = Ps[i]; F[i] = Fs[i]; }
      let size = 0; for (let i = 1; i <= n; i++) for (let j = 0; j < n; j++) size = Math.max(size, Math.abs(P[i][j] - P[0][j]));
      if (Math.abs(F[n] - F[0]) <= 1e-13 * (Math.abs(F[0]) + 1e-10) && size <= 1e-11) break;
      const c = new Array(n).fill(0);
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) c[j] += P[i][j] / n;
      const at = t => c.map((v, j) => v + t * (P[n][j] - v));
      const xr = at(-1), fr = f(xr); evals++;
      if (fr < F[0]) { const xe = at(-2), fe = f(xe); evals++; if (fe < fr) { P[n] = xe; F[n] = fe; } else { P[n] = xr; F[n] = fr; } }
      else if (fr < F[n - 1]) { P[n] = xr; F[n] = fr; }
      else {
        const xc = fr < F[n] ? at(-0.5) : at(0.5), fc = f(xc); evals++;
        if (fc < Math.min(fr, F[n])) { P[n] = xc; F[n] = fc; }
        else for (let i = 1; i <= n; i++) { P[i] = P[i].map((v, j) => P[0][j] + 0.5 * (v - P[0][j])); F[i] = f(P[i]); evals++; }
      }
    }
    let k = 0; for (let i = 1; i <= n; i++) if (F[i] < F[k]) k = i;
    const gain = fb - F[k];
    if (F[k] < fb) { best = P[k].slice(); fb = F[k]; }
    if (!(gain > 1e-10) || evals >= maxEval) break;
    step = step.map(s => s / 4);
  }
  return { x: best, f: fb };
}

export function createBmd({ boost }) {
  function benchmarkDose(input, options = {}) {
    const q = plain(input) ? input : {}, o = plain(options) ? options : {};
    const level = o.level === undefined ? 0.9 : o.level;
    if (!(typeof level === 'number' && level >= 0.5 && level < 1)) return refuse(ID, 'bad_level');
    const G = q.groups;
    const quantal = isList(G) && G.length > 0 && plain(G[0]) && G[0].affected !== undefined;
    const bmr = o.bmr === undefined ? (quantal ? 0.1 : 0.05) : o.bmr;
    if (!(fin(bmr) && bmr > 0 && bmr < 1)) return refuse(ID, 'bad_bmr');
    const crit = boost.chi2_quantile(level, 1);
    let model;
    if (G !== undefined) {
      if (q.dose !== undefined || q.response !== undefined) return refuse(ID, 'mixed_input');
      if (!isList(G) || !G.length) return refuse(ID, 'data_missing');
      if (G.length > 1000) return refuse(ID, 'too_large');
      model = quantal ? quantalModel(G, bmr) : summaryModel(G, bmr);
    } else model = subjectModel(q, bmr);
    if (model.no) return model.no;
    return profileFit(model, crit, level, bmr);
  }

  // --- the two models. Each gives: nll(theta) on the natural (scaled) parameters, toBmd(theta) -> ln BMD (scaled) or NaN,
  // nllAt(lnBmd, phi): the profile objective in the other parameters, phiOf(theta), starts, names, report(theta).
  function quantalModel(G, bmr) {
    const rows = [];
    for (const [i, g] of Array.from(G).entries()) {
      if (!plain(g) || !(fin(g.dose) && g.dose >= 0 && g.dose <= 1e300) || !Number.isInteger(g.n) || g.n < 1 || g.n > 1e9
        || !Number.isInteger(g.affected) || g.affected < 0 || g.affected > g.n || g.mean !== undefined) return { no: refuse(ID, 'bad_group', { index: i }) };
      rows.push({ d: g.dose, n: g.n, y: g.affected });
    }
    const doses = mergeDoses(rows, (a, b) => ({ d: a.d, n: a.n + b.n, y: a.y + b.y }));
    if (doses.length < 3) return { no: refuse(ID, 'too_few_doses', { min: 3 }) };
    if (doses.length > MAX_DOSES) return { no: refuse(ID, 'too_large', { max: MAX_DOSES }) };
    const ds = maxDose(doses), D = doses.map(r => ({ ...r, ld: r.d > 0 ? Math.log(r.d / ds) : -Infinity }));
    const p0 = D[0].y / D[0].n, pTop = D[D.length - 1].y / D[D.length - 1].n;
    if (D.every(r => r.y * D[0].n === D[0].y * r.n)) return { no: refuse(ID, 'no_response_change') };
    const lgt = p => Math.log(p / (1 - p)), sig = t => 1 / (1 + Math.exp(-t));
    // theta = [logit g, a, ln b]
    const nll = th => {
      const g = sig(th[0]), a = th[1], b = Math.exp(th[2]);
      if (!(g < 1 && b < 1e4)) return Infinity;
      let L = 0;
      for (const r of D) {
        const P = r.d > 0 ? g + (1 - g) * sig(a + b * r.ld) : g;
        if (r.y) L += r.y * Math.log(P);
        if (r.n - r.y) L += (r.n - r.y) * Math.log1p(-P);
        if (!Number.isFinite(L)) return Infinity;
      }
      return -L;
    };
    const toBmd = th => (lgt(bmr) - th[1]) / Math.exp(th[2]);
    // profile: phi = [logit g, ln b], a from the BMD
    const nllAt = (lb, phi) => nll([phi[0], lgt(bmr) - Math.exp(phi[1]) * lb, phi[1]]);
    const phiOf = th => [th[0], th[2]];
    const profileStarts = th => [-1, 1].map(dt => [th[0], th[2] + dt]);
    const g0 = Math.min(Math.max(p0, 0.01), 0.9), starts = [];
    for (const b of [0.5, 1, 2, 4]) for (const ld of [-2, -0.5, 0]) starts.push([lgt(g0), -b * ld + lgt(Math.min(Math.max((pTop - g0) / (1 - g0), 0.05), 0.95)) * 0.5, Math.log(b)]);
    const nObs = D.reduce((s, r) => s + r.n, 0);
    return { type: 'quantal', D, ds, nll, toBmd, nllAt, phiOf, profileStarts, starts, step: [1, 1, 0.5], llShift: 0, nObs, k: 3,
      report: th => ({ background: sig(th[0]), intercept: th[1] - Math.exp(th[2]) * Math.log(ds), slope: Math.exp(th[2]) }),
      fitted: th => D.map(r => ({ dose: r.d, n: r.n, affected: r.y, expected: r.n * (r.d > 0 ? sig(th[0]) + (1 - sig(th[0])) * sig(th[1] + Math.exp(th[2]) * r.ld) : sig(th[0])) })) };
  }
  function summaryModel(G, bmr) {
    const rows = [];
    for (const [i, g] of Array.from(G).entries()) {
      if (!plain(g) || !(fin(g.dose) && g.dose >= 0 && g.dose <= 1e300) || !fin(g.mean) || Math.abs(g.mean) > 1e100 || !(fin(g.sd) && g.sd >= 0 && g.sd <= 1e100)
        || !Number.isInteger(g.n) || g.n < 1 || g.n > 1e9 || (g.n === 1 && g.sd !== 0) || g.affected !== undefined) return { no: refuse(ID, 'bad_group', { index: i }) };
      rows.push({ d: g.dose, n: g.n, s1: g.n * g.mean, ss: (g.n - 1) * g.sd * g.sd + g.n * g.mean * g.mean });
    }
    return hill(rows, bmr);
  }
  function subjectModel(q, bmr) {
    const Dn = numbers(q.dose, { min: 1 }), Y = numbers(q.response, { min: 1 });
    if (q.dose === undefined && q.response === undefined) return { no: refuse(ID, 'data_missing') };
    if (Dn.reason) return { no: refuse(ID, Dn.reason, { field: 'dose' }) };
    if (Y.reason) return { no: refuse(ID, Y.reason, { field: 'response' }) };
    if (Dn.values.length !== Y.values.length) return { no: refuse(ID, 'lengths_differ') };
    if (Dn.values.length > 1e6) return { no: refuse(ID, 'too_large') };
    if (Dn.values.some(v => v < 0)) return { no: refuse(ID, 'bad_dose') };
    const rows = Dn.values.map((d, i) => ({ d, n: 1, s1: Y.values[i], ss: Y.values[i] * Y.values[i] }));
    return hill(rows, bmr);
  }
  function hill(rows, bmr) {
    // per dose: n, sum and sum of squares (about the dose's own mean, kept separately for accuracy)
    const by = new Map();
    for (const r of rows) { if (!by.has(r.d)) by.set(r.d, []); by.get(r.d).push(r); }
    if (by.size > MAX_DOSES) return { no: refuse(ID, 'too_large', { max: MAX_DOSES }) };
    const D0 = [...by.entries()].sort((a, b) => a[0] - b[0]).map(([d, rs]) => {
      let n = 0, s = 0; for (const r of rs) { n += r.n; s += r.s1; }
      const m = s / n; let w = 0;
      for (const r of rs) { const mi = r.s1 / r.n; w += (r.ss - r.n * mi * mi) + r.n * (mi - m) * (mi - m); }
      return { d, n, m, w: Math.max(w, 0) };
    });
    if (D0.length < 4) return { no: refuse(ID, 'too_few_doses', { min: 4 }) };
    const ds = maxDose(D0), ys = Math.max(...[Math.abs(D0[0].m), Math.abs(D0[D0.length - 1].m)].filter(v => v > 0), 1e-300);
    const D = D0.map(r => ({ x: r.d / ds, n: r.n, m: r.m / ys, w: r.w / (ys * ys) }));
    const N = D.reduce((s, r) => s + r.n, 0), W = D.reduce((s, r) => s + r.w, 0);
    if (N - 0 <= 0) return { no: refuse(ID, 'data_missing') };
    if (D.every(r => r.m === D[0].m)) return { no: refuse(ID, 'no_response_change') };
    const mu = (th, x) => { if (x === 0) return th[0]; const h = H(th[2]), t = Math.exp(h * (Math.log(x) - th[3])); return th[0] + th[1] * t / (1 + t); };
    // theta = [a, c, ln h, ln k]; the RSS profiles out the variance
    const nll = th => {
      let R = W; for (const r of D) { const e = r.m - mu(th, r.x); R += r.n * e * e; }
      if (!(R > 0)) return Infinity;
      return N / 2 * (LN2PI + Math.log(R / N) + 1);
    };
    const rOf = th => bmr * Math.abs(th[0]) / Math.abs(th[1]);
    const toBmd = th => { const r = rOf(th); return r < 1 && th[0] !== 0 ? th[3] + Math.log(r / (1 - r)) / H(th[2]) : NaN; };
    // profile: phi = [a, c, ln h], ln k from the BMD
    const nllAt = (lb, phi) => { const r = rOf(phi); if (!(r < 1) || phi[0] === 0) return Infinity; return nll([phi[0], phi[1], phi[2], lb - Math.log(r / (1 - r)) / H(phi[2])]); };
    const phiOf = th => [th[0], th[1], th[2]];
    const profileStarts = th => [-2, 2].map(dt => [th[0], th[1], th[2] + dt]);
    const a0 = D[0].m, c0 = D[D.length - 1].m - a0, starts = [];
    const xpos = D.filter(r => r.x > 0).map(r => r.x), xm = xpos[Math.floor(xpos.length / 2)];
    for (const h of [0.7, 1.5, 3]) for (const cf of [1, 1.5]) for (const k of [xm, xm / 3]) starts.push([a0, c0 * cf, Hinv(h), Math.log(k)]);
    return { type: 'continuous', D, ds, nll, toBmd, nllAt, phiOf, profileStarts, starts, step: [Math.abs(a0) * 0.1 + 0.1, Math.abs(c0) * 0.2 + 0.1, 0.5, 0.5],
      llShift: -N * Math.log(ys), nObs: N, k: 5,
      report: th => ({ background: th[0] * ys, maximumChange: th[1] * ys, hill: H(th[2]), ed50: Math.exp(th[3]) * ds }),
      sigma: th => { let R = W; for (const r of D) { const e = r.m - mu(th, r.x); R += r.n * e * e; } return Math.sqrt(R / N) * ys; },
      fitted: th => D.map((r, i) => ({ dose: D0[i].d, n: r.n, mean: D0[i].m, expected: mu(th, r.x) * ys })) };
  }
  function maxDose(D) { let m = 0; for (const r of D) if (r.d > m) m = r.d; return m > 0 ? m : 1; }
  function mergeDoses(rows, add) {
    const by = new Map();
    for (const r of rows) by.set(r.d, by.has(r.d) ? add(by.get(r.d), r) : { ...r });
    return [...by.values()].sort((a, b) => a.d - b.d);
  }

  function profileFit(M, crit, level, bmr) {
    // the fit: every start; at least two must agree with the best
    const runs = M.starts.map(s => simplex(M.nll, s, M.step)).filter(r => Number.isFinite(r.f));
    if (!runs.length) return refuse(ID, 'not_converged');
    runs.sort((a, b) => a.f - b.f);
    const best = runs[0];
    if (runs.filter(r => r.f - best.f <= 1e-6 * Math.max(1, Math.abs(best.f))).length < 2) return refuse(ID, 'not_converged');
    const th = best.x, lbHat = M.toBmd(th);
    if (!Number.isFinite(lbHat)) return refuse(ID, 'bmr_not_reached');
    const llMax = -best.f;
    // profile at ln BMD (scaled), warm-started from the previous point and from the fit
    let warm = M.phiOf(th);
    const stepP = M.step.slice(0, warm.length);
    const prof = lb => {
      const f = phi => M.nllAt(lb, phi);
      let r = simplex(f, warm, stepP);
      for (const p of [M.phiOf(th), ...M.profileStarts(th)]) { const r2 = simplex(f, p, stepP); if (r2.f < r.f) r = r2; }
      if (Number.isFinite(r.f)) warm = r.x;
      return -r.f;
    };
    const dev = lb => 2 * (llMax - prof(lb)) - crit;   // < 0 inside the interval
    const limit = dir => {
      warm = M.phiOf(th);
      let inner = lbHat, outer = null;
      for (let s = 0.05; s <= Math.log(1e6) + 1e-9; s *= 1.5) {
        const lb = lbHat + dir * s, v = dev(lb);
        if (!Number.isFinite(v) || v > 0) { if (Number.isFinite(v)) outer = lb; break; }
        inner = lb;
      }
      if (outer === null) return null;
      warm = M.phiOf(th);
      for (let it = 0; it < 80 && Math.abs(outer - inner) > 1e-10; it++) { const m = (inner + outer) / 2; if (dev(m) > 0) outer = m; else inner = m; }
      return (inner + outer) / 2;
    };
    // a profile point above the maximum means the fit was not the maximum
    const check = prof(lbHat);
    if (check > llMax + 1e-6 * Math.max(1, Math.abs(llMax))) return refuse(ID, 'not_converged');
    const lo = limit(-1), hi = limit(1);
    const sc = Math.log(M.ds), bmd = Math.exp(lbHat + sc);
    const pos = M.D.map(r => (M.type === 'quantal' ? r.d : r.x * M.ds)).filter(v => v > 0);
    const flags = [];
    if (pos.length && bmd > pos[pos.length - 1]) flags.push('bmd_above_highest_dose');
    if (pos.length && bmd < pos[0]) flags.push('bmd_below_lowest_positive_dose');
    const ll = llMax + M.llShift;
    const rep = M.report(th);
    if (M.type === 'continuous') rep.sd = M.sigma(th);
    return { ok: true, analysis: ID, response: M.type, model: M.type === 'quantal' ? 'log_logistic' : 'hill', bmrType: M.type === 'quantal' ? 'extra_risk' : 'relative_deviation',
      bmr, level, bmd, bmdl: lo === null ? null : Math.exp(lo + sc), bmdu: hi === null ? null : Math.exp(hi + sc),
      ...(lo === null ? { bmdlReason: 'not_bounded' } : {}), ...(hi === null ? { bmduReason: 'not_bounded' } : {}),
      parameters: rep, logLikelihood: ll, aic: 2 * M.k - 2 * ll, fitted: M.fitted(th), warnings: flags };
  }
  return { benchmarkDose };
}
