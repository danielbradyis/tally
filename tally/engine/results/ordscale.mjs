// Tally engine, results: cumulative link model for an ordered score with a scale (dispersion) component (catalogue row 8.33).
// MIT, Copyright (c) 2026 Daniel Brady. Clean-room, from McCullagh (1980) J R Stat Soc B 42:109-142 (location-scale cumulative
// link), Cox (1995) Stat Med 14:1191-1203 (scale terms in ordinal models); formulas only. A separate file from ordinal.mjs (the
// two-factor tester with engine/ordinal), since the scale part needs its own likelihood.
//   P(Y <= j | x, z) = F((theta_j - x'beta) / exp(z'gamma)),  j = 1..J-1, F logistic (logit) or normal (probit).
//   beta > 0: higher scores more likely (the sign of MASS::polr and ordinal::clm); gamma > 0: more spread on the latent scale.
//   Maximum likelihood by Newton-Raphson with the analytic gradient and Hessian (u = (theta - eta) e^-zeta:
//   du/dtheta = e^-zeta, du/dbeta = -x e^-zeta, du/dgamma = -u z; d2u/dtheta dgamma = -z e^-zeta, d2u/dbeta dgamma = x z e^-zeta,
//   d2u/dgamma dgamma' = u z z'), step halving, thresholds kept in order. SEs from the inverse of the observed information.
//   The scale part is tested by the likelihood ratio against the same model with gamma = 0 (chi-square, df = scale columns).
// Input { y, x: { name: numbers }, factors: { name: labels }, scale: [names] }: every column in x and factors enters the location
//   part (factors in treatment coding, the first level by sortLevels as reference); `scale` names the columns (from x or factors,
//   fixed in the plan) that also enter the scale part. y: numbers (ordered by value) or labels with option levels (their order).
// Options: link 'logit' (default) | 'probit'; levels (list, the order of y's labels); level (0.5, 1), default 0.95.
// Refusals { ok: false, analysis: 'ordinal_scale', reason }: values_missing, lengths_differ, missing_values, values_not_numbers,
//   values_too_large, bad_label, labels_tie_by_rounding (with column), levels_needed (text scores without levels), bad_levels,
//   label_not_in_levels, empty_category (a level with no rows), too_few_categories, bad_column_name ('__proto__' and the like),
//   scale_needed, scale_not_a_column, no_spread (a constant column or one-level factor, with column), too_few_rows (below
//   parameters + 5), too_large (rows x parameters^2 above 5e6, with at most 25 Newton steps per fit; at the cap one step takes about 60 ms), aliased_columns, separation (estimates run away),
//   not_converged, information_singular, bad_link, bad_level.
import { refuse, numbers, plain, isList } from './sbkit.mjs';
import { labels } from './sb20kit.mjs';
import { nearConstant, nearTies } from './zerotest.mjs';
import { spdInverse, chol, cholSolve, cdf, guard, badLabel } from './sb21kit.mjs';

// work: one Newton step costs about rows x parameters^2; at most MAX_IT steps per fit, two fits (with and without the scale part)
const ID = 'ordinal_scale', MAX_WORK = 5e6, MAX_IT = 25;
// separation (fix 1, 9 Dec 2026): judged on fitted probabilities, not on the size of the estimates (which depends on the
// units of the columns): a probability beyond a row's own category below 1e-13 at the maximum (a logit of about 30, as
// interact.mjs), below 1e-22 on the way (about 50), or below 1e-6 when the steps run out still climbing.
const SEP_MAX = 1e-13, SEP_RUN = 1e-22, SEP_NC = 1e-6;
export function createOrdinalScale({ dist }) {
  // y codes 0..J-1, X (n x p location), Z (n x s scale); returns the fit at the maximum or { reason }
  // tail(pv): the smallest fitted probability beyond an observation's own category bounds, min over rows of P(Y > k) and
  // P(Y <= k - 1); it goes to 0 under separation whatever the units of the columns. evalAt: only the log-likelihood and
  // gradient at that point (used to report the gradient in the units given).
  function fit(yc, J, X, Z, L, withScale, evalAt) {
    const n = yc.length, p = X[0] ? X[0].length : 0, s = withScale ? Z[0].length : 0, K = J - 1, P = K + p + s;
    const counts = new Array(J).fill(0); for (const c of yc) counts[c]++;
    let cum = 0; const th = [];
    for (let j = 0; j < K; j++) { cum += counts[j]; th.push(L.q(Math.min(Math.max(cum / n, 1e-4), 1 - 1e-4))); }
    let par = evalAt ? evalAt.slice() : [...th, ...new Array(p + s).fill(0)];
    const work = (pv, needH) => {
      const g = new Float64Array(P), H = needH ? Array.from({ length: P }, () => new Float64Array(P)) : null;
      let ll = 0;
      const du1 = new Float64Array(P), du0 = new Float64Array(P);
      for (let i = 0; i < n; i++) {
        const xi = X[i], zi = withScale ? Z[i] : null, k = yc[i];
        let eta = 0; for (let l = 0; l < p; l++) eta += xi[l] * pv[K + l];
        let zeta = 0; for (let m = 0; m < s; m++) zeta += zi[m] * pv[K + p + m];
        const es = Math.exp(-zeta);
        const hasU = k < K, hasL = k > 0;
        const u1 = hasU ? (pv[k] - eta) * es : Infinity, u0 = hasL ? (pv[k - 1] - eta) * es : -Infinity;
        const D = u0 > 0 ? L.Fc(u0) - (hasU ? L.Fc(u1) : 0) : (hasU ? L.F(u1) : 1) - (hasL ? L.F(u0) : 0);
        if (!(D > 0)) return { ll: -Infinity };
        ll += Math.log(D);
        const f1 = hasU ? L.f(u1) : 0, f0 = hasL ? L.f(u0) : 0;
        const fill = (du, u, t) => { du.fill(0); du[t] = es; for (let l = 0; l < p; l++) du[K + l] = -xi[l] * es; for (let m = 0; m < s; m++) du[K + p + m] = -u * zi[m]; };
        if (hasU) fill(du1, u1, k); else du1.fill(0);
        if (hasL) fill(du0, u0, k - 1); else du0.fill(0);
        const gi = new Float64Array(P);
        for (let a = 0; a < P; a++) gi[a] = (f1 * du1[a] - f0 * du0[a]) / D;
        for (let a = 0; a < P; a++) g[a] += gi[a];
        if (!needH) continue;
        const d1 = hasU ? L.df(u1) : 0, d0 = hasL ? L.df(u0) : 0;
        for (let a = 0; a < P; a++) for (let b = 0; b <= a; b++) H[a][b] += (d1 * du1[a] * du1[b] - d0 * du0[a] * du0[b]) / D - gi[a] * gi[b];
        // second derivatives of u (only pairs with a gamma)
        for (const [w, u, t] of [[f1 / D, u1, k], [-f0 / D, u0, k - 1]]) {
          if (w === 0) continue;
          for (let m = 0; m < s; m++) {
            const gm = K + p + m, zm = zi[m];
            H[gm][t] += w * (-zm * es);
            for (let l = 0; l < p; l++) H[gm][K + l] += w * xi[l] * zm * es;
            for (let m2 = 0; m2 <= m; m2++) H[gm][K + p + m2] += w * u * zm * zi[m2];
          }
        }
      }
      if (needH) for (let a = 0; a < P; a++) for (let b = 0; b < a; b++) H[b][a] = H[a][b];
      return { ll, g, H };
    };
    const tail = pv => {
      let m = 1;
      for (let i = 0; i < n; i++) {
        const xi = X[i], zi = withScale ? Z[i] : null, k = yc[i];
        let eta = 0; for (let l = 0; l < p; l++) eta += xi[l] * pv[K + l];
        let zeta = 0; for (let mm = 0; mm < s; mm++) zeta += zi[mm] * pv[K + p + mm];
        const es = Math.exp(-zeta);
        if (k < K) m = Math.min(m, L.Fc((pv[k] - eta) * es));
        if (k > 0) m = Math.min(m, L.F((pv[k - 1] - eta) * es));
      }
      return m;
    };
    const ordered = pv => { for (let j = 1; j < K; j++) if (!(pv[j] > pv[j - 1])) return false; return true; };
    let cur = work(par, true), it = 0, conv = false;
    if (!Number.isFinite(cur.ll)) return { reason: 'not_converged' };
    if (evalAt) return { ll: cur.ll, g: cur.g };
    for (; it < MAX_IT; it++) {
      // Newton on the scaled observed information; away from the maximum it may not be positive definite: a ridge (Levenberg) is
      // added to the scaled matrix until it is (the step is then between Newton and steepest ascent)
      const negH = cur.H.map(r => Array.from(r, v => -v)), d = new Array(P);
      for (let i = 0; i < P; i++) d[i] = 1 / Math.sqrt(Math.abs(negH[i][i]) > 1e-300 ? Math.abs(negH[i][i]) : 1);
      const Sm = negH.map((r, i) => r.map((v, j) => v * d[i] * d[j]));
      let Lc = chol(Sm);
      for (let ridge = 1e-8; !Lc && ridge < 1e8; ridge *= 10) Lc = chol(Sm.map((r, i) => r.map((v, j) => (i === j ? v + ridge : v))));
      if (!Lc) return { reason: 'information_singular' };
      const step = cholSolve(Lc, Array.from(cur.g, (v, i) => v * d[i])).map((v, i) => v * d[i]);
      const dec = step.reduce((t, v, i) => t + v * cur.g[i], 0);
      if (dec < 1e-20 * Math.max(1, Math.abs(cur.ll)) || dec < 1e-18) { conv = true; break; }
      let t = 1, next = null;
      for (let h = 0; h < 50; h++, t /= 2) {
        const cand = par.map((v, i) => v + t * step[i]);
        if (!ordered(cand)) continue;
        const e = work(cand, false);
        if (Number.isFinite(e.ll) && e.ll >= cur.ll - 1e-12 * Math.abs(cur.ll)) { next = cand; break; }
      }
      if (!next) { conv = dec < 1e-12; break; }
      par = next; cur = work(par, true);
      if (tail(par) < SEP_RUN) return { reason: 'separation' };
    }
    if (conv && tail(par) < SEP_MAX) return { reason: 'separation' };
    if (!conv) return { reason: tail(par) < SEP_NC ? 'separation' : 'not_converged' };
    const V = spdInverse(cur.H.map(r => Array.from(r, v => -v)));
    if (!V) return { reason: 'information_singular' };
    return { par, ll: cur.ll, V, iterations: it, gradient: Math.max(...Array.from(cur.g, Math.abs)), K, p, s };
  }

  function ordinalScale(input, options = {}) {
    const q = plain(input) ? input : {}, o = plain(options) ? options : {};
    const link = o.link === undefined ? 'logit' : o.link, level = o.level === undefined ? 0.95 : o.level;
    if (link !== 'logit' && link !== 'probit') return refuse(ID, 'bad_link');
    if (!(typeof level === 'number' && level > 0.5 && level < 1)) return refuse(ID, 'bad_level');
    if (!isList(q.y)) return refuse(ID, 'values_missing', { column: 'y' });
    const yRaw = Array.from(q.y), n = yRaw.length;
    // the scores
    let lv, yc;
    if (o.levels !== undefined) {
      if (!Array.isArray(o.levels) || o.levels.length < 2 || o.levels.length > 50 || !o.levels.every(v => typeof v === 'string' || (typeof v === 'number' && Number.isFinite(v)))) return refuse(ID, 'bad_levels');
      lv = o.levels.map(String);
      if (new Set(lv).size !== lv.length) return refuse(ID, 'bad_levels');
      const at = new Map(lv.map((l, i) => [l, i]));
      const yl = labels(yRaw); if (yl.reason) return refuse(ID, yl.reason, { column: 'y' });
      yc = []; for (const v of yRaw) { const c = at.get(String(v)); if (c === undefined) return refuse(ID, 'label_not_in_levels', { column: 'y' }); yc.push(c); }
    } else {
      if (yRaw.some(v => typeof v === 'string')) return refuse(ID, 'levels_needed');
      const v = numbers(yRaw); if (v.reason) return refuse(ID, v.reason, { column: 'y' });
      const u = [...new Set(v.values)].sort((a, b) => a - b);
      if (u.length > 1 && nearTies(u)) return refuse(ID, 'labels_tie_by_rounding', { column: 'y' });
      if (u.length > 50) return refuse(ID, 'bad_levels');
      const at = new Map(u.map((l, i) => [l, i])); lv = u.map(String); yc = v.values.map(w => at.get(w));
    }
    const J = lv.length;
    if (J < 2) return refuse(ID, 'too_few_categories');
    const counts = new Array(J).fill(0); for (const c of yc) counts[c]++;
    if (counts.some(c => c === 0)) return refuse(ID, 'empty_category', { level: lv[counts.indexOf(0)].slice(0, 80) });
    // columns
    const cols = [];   // { name, variable, level, values }
    const xs = q.x === undefined ? {} : q.x, fs = q.factors === undefined ? {} : q.factors;
    if (!plain(xs) || !plain(fs)) return refuse(ID, 'values_missing', { column: 'x' });
    const names = new Set();
    for (const k of Object.keys(xs)) {
      if (badLabel(k) || names.has(k)) return refuse(ID, 'bad_column_name'); names.add(k);
      const v = numbers(xs[k]); if (v.reason) return refuse(ID, v.reason, { column: k });
      if (v.values.length !== n) return refuse(ID, 'lengths_differ', { column: k });
      if (nearConstant(v.values)) return refuse(ID, 'no_spread', { column: k });
      cols.push({ name: k, variable: k, level: null, values: v.values });
    }
    for (const k of Object.keys(fs)) {
      if (badLabel(k) || names.has(k)) return refuse(ID, 'bad_column_name'); names.add(k);
      const v = labels(fs[k], n); if (v.reason) return refuse(ID, v.reason, { column: k });
      if (v.levels.length < 2) return refuse(ID, 'no_spread', { column: k });
      for (let l = 1; l < v.levels.length; l++) cols.push({ name: k + '[' + v.levels[l] + ']', variable: k, level: v.levels[l], values: Array.from(v.codes, c => +(c === l)) });
    }
    if (!Array.isArray(q.scale) || q.scale.length < 1) return refuse(ID, 'scale_needed');
    if (q.scale.some(k => typeof k !== 'string' || !names.has(k)) || new Set(q.scale).size !== q.scale.length) return refuse(ID, 'scale_not_a_column');
    const sc = cols.filter(c => q.scale.includes(c.variable));
    const p = cols.length, s = sc.length, P = J - 1 + p + s;
    if (n < P + 5) return refuse(ID, 'too_few_rows');
    if (n * P * P > MAX_WORK) return refuse(ID, 'too_large');
    // estimates are reported on the given columns (fitted on standardised ones, below); aliased columns refused by a QR-free check
    const X = Array.from({ length: n }, (_, i) => cols.map(c => c.values[i])), Z = Array.from({ length: n }, (_, i) => sc.map(c => c.values[i]));
    if (p > 0) {   // [1, X] of full column rank (the intercept is absorbed in the thresholds)
      const G = Array.from({ length: p + 1 }, () => new Array(p + 1).fill(0));
      for (const r of X) { const v = [1, ...r]; for (let a = 0; a <= p; a++) for (let b = 0; b <= p; b++) G[a][b] += v[a] * v[b]; }
      if (!spdInverse(G)) return refuse(ID, 'aliased_columns');
    }
    const L = cdf(link, dist);
    // fit on centred and scaled numeric columns (dummies as they are), so neither the fit nor the separation test depends on the
    // units; the estimates are mapped back to the columns as given and V by the Jacobian of that map (exact at the maximum,
    // where the gradient is zero). With x = mu + sd z: theta = (theta* + sum b*_l mu_l / sd_l) e^c, beta_l = b*_l e^c / sd_l,
    // gamma_m = g*_m / sd_m, c = sum g*_m mu_m / sd_m.
    const mu = cols.map(c => { if (c.level !== null) return 0; let t = 0; for (const v of c.values) t += v; return t / n; });
    const sd = cols.map((c, l) => { if (c.level !== null) return 1; let t = 0; for (const v of c.values) t += (v - mu[l]) ** 2; return Math.sqrt(t / n) || 1; });
    const si = sc.map(c => cols.indexOf(c));
    const Xs = X.map(r => r.map((v, l) => (v - mu[l]) / sd[l])), Zs = X.map(r => si.map(l => (r[l] - mu[l]) / sd[l]));
    const back = (f, withScale) => {
      const K = J - 1, ss = withScale ? s : 0, Q = K + p + ss, ps = f.par;
      let c = 0; for (let m = 0; m < ss; m++) c += ps[K + p + m] * mu[si[m]] / sd[si[m]];
      let B = 0; for (let l = 0; l < p; l++) B += ps[K + l] * mu[l] / sd[l];
      const ec = Math.exp(c), par = new Array(Q), Jm = Array.from({ length: Q }, () => new Array(Q).fill(0));
      for (let j = 0; j < K; j++) {
        par[j] = (ps[j] + B) * ec; Jm[j][j] = ec;
        for (let l = 0; l < p; l++) Jm[j][K + l] = mu[l] / sd[l] * ec;
        for (let m = 0; m < ss; m++) Jm[j][K + p + m] = par[j] * mu[si[m]] / sd[si[m]];
      }
      for (let l = 0; l < p; l++) {
        par[K + l] = ps[K + l] * ec / sd[l]; Jm[K + l][K + l] = ec / sd[l];
        for (let m = 0; m < ss; m++) Jm[K + l][K + p + m] = par[K + l] * mu[si[m]] / sd[si[m]];
      }
      for (let m = 0; m < ss; m++) { par[K + p + m] = ps[K + p + m] / sd[si[m]]; Jm[K + p + m][K + p + m] = 1 / sd[si[m]]; }
      const JV = Jm.map(r => f.V[0].map((_, b) => { let t = 0; for (let a = 0; a < Q; a++) t += r[a] * f.V[a][b]; return t; }));
      const V = JV.map(r => Jm.map(r2 => { let t = 0; for (let a = 0; a < Q; a++) t += r[a] * r2[a]; return t; }));
      const ev = fit(yc, J, X, Z, L, withScale, par);
      return { ...f, par, V, ll: Number.isFinite(ev.ll) ? ev.ll : f.ll, gradient: ev.g ? Math.max(0, ...Array.from(ev.g, Math.abs)) : f.gradient };
    };
    let full = fit(yc, J, Xs, Zs, L, true);
    if (full.reason) return refuse(ID, full.reason);
    full = back(full, true);
    let loc = fit(yc, J, Xs, Zs, L, false);
    if (loc.reason) return refuse(ID, loc.reason, { model: 'location_only' });
    loc = back(loc, false);
    const z = dist.normInv(1 - (1 - level) / 2);
    const row = (j, extra) => { const e = full.par[j], se = Math.sqrt(full.V[j][j]), zz = e / se;
      return { ...extra, estimate: e, se, z: zz, p: 2 * dist.normSf(Math.abs(zz)), ci: [e - z * se, e + z * se] }; };
    const K = J - 1, lr = Math.max(0, 2 * (full.ll - loc.ll));
    return { ok: true, analysis: ID, link, level, n, levels: lv, counts,
      thresholds: Array.from({ length: K }, (_, j) => row(j, { between: [lv[j], lv[j + 1]] })),
      location: cols.map((c, l) => row(K + l, { term: c.name, variable: c.variable, level: c.level })),
      scale: sc.map((c, m) => { const r = row(K + p + m, { term: c.name, variable: c.variable, level: c.level }); return { ...r, ratio: Math.exp(r.estimate), ratioCi: r.ci.map(Math.exp) }; }),
      logLik: full.ll, parameters: P, aic: -2 * full.ll + 2 * P,
      scaleTest: { statistic: lr, df: s, p: dist.chi2Sf(lr, s), logLikLocationOnly: loc.ll },
      locationOnly: { location: cols.map((c, l) => ({ term: c.name, estimate: loc.par[K + l], se: Math.sqrt(loc.V[K + l][K + l]) })), thresholds: loc.par.slice(0, K) },
      iterations: full.iterations, gradient: full.gradient, warnings: [] };
  }
  return { ordinalScale: guard(ID, ordinalScale) };
}
