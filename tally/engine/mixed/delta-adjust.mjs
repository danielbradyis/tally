// Delta-adjusted multiple imputation and its tipping point: a sensitivity analysis for outcomes that are missing not at
// random (catalogue row 27.3, the delta part; reference-based imputation is not here).
// MIT, Copyright (c) 2026 Daniel Brady. Written from the published methods; no code of R mice (GPL) was read or ported.
//   Rubin 1987, Multiple Imputation for Nonresponse in Surveys: the normal linear imputation model with a proper
//     (Bayesian) draw of its parameters (section 5.3), the pooling rules (chapter 3) and the shift of imputed values by a
//     fixed amount as a not-at-random model (section 6.4, the pattern-mixture view).
//   Barnard and Rubin 1999 (Biometrika 86:948): degrees of freedom for small samples.
//   Carpenter and Kenward 2013, Multiple Imputation and its Application, chapter 10; National Research Council 2010,
//     The Prevention and Treatment of Missing Data in Clinical Trials, chapter 5; Yan, Lee and Li 2009 (J Biopharm Stat
//     19:1085): delta adjustment and the tipping point, the delta at which the conclusion changes.
//
// Tally had no multiple imputation before this file (STATS-LIST 27.5 "not done"), so the imputation under "missing at
// random" that the delta is added to is built here, for one case only: ONE outcome per unit, compared between TWO
// groups, with complete covariates. Repeated visits (sequential imputation) and missing covariates are not covered.
//
//   const da = createDeltaAdjust({ la, dist });
//   da.pool(estimates, variances, { dfComplete, level })                 Rubin's rules on any set of results
//   da.analyse(data, { response, group, reference, covariates, auxiliary, unit, delta, shift, m, seed, level })
//   da.tippingPoint(data, { ...the same without delta, range: [low, high], steps, alpha })
//   data: an object of equal-length columns, ONE ROW PER EXPERIMENTAL UNIT (`unit`, optional, names the unit: a unit
//   on two rows is refused). response: numbers, missing where not measured. group: two levels; `reference` names the
//   comparison group (default: the level met first). covariates: numeric columns in the analysis and the imputation
//   model; auxiliary: numeric columns in the imputation model only. No covariate or group may be missing.
//   delta: a number, added to the imputed outcomes of the group(s) named by shift ('treatment', the default: the
//   group that is not the reference; 'reference'; 'both'), or { level: number } for a delta per group.
//   m: imputations (default 100). seed: a whole number 0 to 4294967295 (resampling/rng.mjs, xoshiro128**).
//   Unit and group labels are compared as trimmed text (1, '1' and ' 1 ' are the same). Without `unit` the note
//   'unit-not-given' says the rows were taken as the units unchecked.
//   Bad input gives { ok: false, reason, detail }; nothing returns NaN or Infinity. No visible words: codes only.
//
// What is computed
//   Imputation model, on the units with an outcome: y = b0 + b1 [group is not the reference] + covariates +
//   auxiliary + e, e normal. For imputation k: g = sum of nu squared standard normals (nu = observed units - columns),
//   sigma*^2 = RSS / g; b* = b^ + sigma* L z with L the lower Cholesky factor of (X'X)^-1; each missing outcome =
//   x'b* + sigma* z + delta of its group. Normal deviates are the normal quantile of a uniform from the seeded
//   generator, taken in that order (g, then b*, then the missing rows from the top). Covariates are centred on their
//   means over all units first.
//   Analysis of each completed data set: least squares of y on the group and the covariates (ANCOVA); the estimate is
//   the difference treatment minus reference, its variance the usual one on n - columns df.
//   Pooling (Rubin): estimate = mean of the m; W = mean variance; B = variance of the m estimates; T = W + (1 + 1/m) B;
//   lambda = (1 + 1/m) B / T; df_old = (m - 1) / lambda^2; df_obs = (dfc + 1) / (dfc + 3) x dfc x (1 - lambda);
//   df = 1 / (1 / df_old + 1 / df_obs) (Barnard-Rubin; without dfComplete, df_old); riv = (1 + 1/m) B / W;
//   fmi = (riv + 2 / (df + 3)) / (1 + riv). t = estimate / sqrt(T) on df.
//   The same m sets of draws are used for every delta, so delta = 0 is exactly the "missing at random" result and the
//   estimate is a straight line in delta. Shifting is done in closed form: with s the 0/1 column of the shifted missing
//   rows, estimate_k(delta) = estimate_k + delta c and RSS_k(delta) = RSS_k + 2 delta r_k'r_s + delta^2 r_s'r_s (c and
//   r_s the coefficient and residuals of s on the analysis columns); the tests check this against refitting.
//   tippingPoint: P over a grid from range[0] to range[1] (which must contain 0) and every delta at which P crosses
//   alpha (found between grid points by bisection). `tipping` is the crossing nearest 0, or null when the conclusion
//   is the same over the whole range. A crossing pair closer together than one grid step can be missed.
import { createRng, checkSeed } from '../resampling/rng.mjs';

export const DEFAULT_M = 100;
export const M_MAX = 10000;
const isNum = v => typeof v === 'number' && Number.isFinite(v);
const isMissing = v => v == null || (typeof v === 'string' && v.trim() === '') || (typeof v === 'number' && !Number.isFinite(v));
const fail = (reason, detail) => (detail === undefined ? { ok: false, reason } : { ok: false, reason, detail });
const dot = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; };

export function createDeltaAdjust({ la, dist } = {}) {
  if (!la || typeof la.lstsq !== 'function' || typeof la.cholesky !== 'function') throw new TypeError('delta-adjust: needs the linear algebra module (la)');
  if (!dist || typeof dist.tTwoSided !== 'function' || typeof dist.tInv !== 'function' || typeof dist.normInv !== 'function') throw new TypeError('delta-adjust: needs the distributions adapter (dist)');

  /** Rubin's rules. estimates, variances: m numbers each (m >= 2). */
  function pool(estimates, variances, options = {}) {
    const { dfComplete, level = 0.95 } = options ?? {};
    if (!Array.isArray(estimates) || !Array.isArray(variances) || estimates.length !== variances.length) return fail('bad-estimates');
    const m = estimates.length;
    if (m < 2) return fail('fewer-than-2-imputations');
    if (!estimates.every(isNum) || !variances.every(v => isNum(v) && v >= 0)) return fail('bad-estimates');
    if (dfComplete !== undefined && !(isNum(dfComplete) && dfComplete > 0)) return fail('bad-df');
    if (!(isNum(level) && level > 0 && level < 1)) return fail('bad-level');
    const q = estimates.reduce((s, v) => s + v, 0) / m, W = variances.reduce((s, v) => s + v, 0) / m;
    const B = estimates.reduce((s, v) => s + (v - q) * (v - q), 0) / (m - 1), T = W + (1 + 1 / m) * B;
    if (!(T > 0)) return fail('no-variance');
    const lambda = (1 + 1 / m) * B / T;
    const dfOld = lambda > 0 ? (m - 1) / (lambda * lambda) : Infinity;
    let df = dfOld;
    if (dfComplete !== undefined) {
      const dfObs = (dfComplete + 1) / (dfComplete + 3) * dfComplete * (1 - lambda);
      df = dfOld === Infinity ? dfObs : dfOld * dfObs / (dfOld + dfObs);
    }
    if (!(df > 0)) return fail('no-degrees-of-freedom');           // every bit of the variance is between imputations
    const se = Math.sqrt(T), t = q / se, crit = dist.tInv(1 - (1 - level) / 2, df);
    const riv = W > 0 ? (1 + 1 / m) * B / W : null;
    const out = { ok: true, m, estimate: q, se, df: df === Infinity ? null : df, dfIsInfinite: df === Infinity, t, p: dist.tTwoSided(t, df), level, ci: [q - crit * se, q + crit * se],
      within: W, between: B, total: T, lambda, riv, fmi: riv === null ? null : df === Infinity ? riv / (1 + riv) : (riv + 2 / (df + 3)) / (1 + riv) };
    for (const v of [out.t, out.p, out.ci[0], out.ci[1]]) if (!Number.isFinite(v)) return fail('not-computable');
    return out;
  }

  // Checks the data, fits the imputation model, draws the m imputations and analyses each completed data set once
  // (delta 0). Returns everything a delta needs, or a refusal.
  function prepare(data, options) {
    if (!data || typeof data !== 'object' || Array.isArray(data)) return fail('bad-data');
    if (!options || typeof options !== 'object') return fail('bad-options');
    const { response, group, reference, covariates = [], auxiliary = [], unit, m = DEFAULT_M, seed, rng, level = 0.95 } = options;
    const strings = a => Array.isArray(a) && a.every(v => typeof v === 'string');
    if (typeof response !== 'string' || typeof group !== 'string' || !strings(covariates) || !strings(auxiliary) || (unit !== undefined && typeof unit !== 'string')) return fail('bad-options');
    const cols = [response, group, ...covariates, ...auxiliary];
    if (new Set(cols).size !== cols.length) return fail('column-named-twice');
    for (const c of [...cols, ...(unit === undefined ? [] : [unit])]) if (!Array.isArray(data[c]) && !ArrayBuffer.isView(data[c])) return fail('column-not-found', c);
    const n = data[response].length;
    for (const c of [...cols, ...(unit === undefined ? [] : [unit])]) if (data[c].length !== n) return fail('columns-differ-in-length', c);
    if (!Number.isInteger(m) || m < 2 || m > M_MAX) return fail('bad-m');
    if (!(isNum(level) && level > 0 && level < 1)) return fail('bad-level');
    let uniform;
    if (rng !== undefined) { if (!rng || typeof rng.uniform !== 'function') return fail('bad-rng'); uniform = rng.uniform; }
    else { try { checkSeed(seed); } catch { return fail('bad-seed'); } uniform = createRng(seed).uniform; }

    const key = v => String(v).trim();
    if (unit !== undefined) {
      const seen = new Set();
      for (let i = 0; i < n; i++) {
        if (isMissing(data[unit][i])) return fail('missing-unit', { row: i });
        const k = key(data[unit][i]);
        if (seen.has(k)) return fail('more-than-one-row-per-unit', { row: i, unit: data[unit][i] });
        seen.add(k);
      }
    }
    const levels = [], arm = new Array(n);
    for (let i = 0; i < n; i++) {
      const v = data[group][i];
      if (isMissing(v)) return fail('missing-group', { row: i });
      let j = levels.findIndex(l => key(l) === key(v));
      if (j < 0) { levels.push(v); j = levels.length - 1; }
      if (levels.length > 2) return fail('more-than-two-groups');
      arm[i] = j;
    }
    if (levels.length < 2) return fail('fewer-than-two-groups');
    let ref = 0;
    if (reference !== undefined) { ref = levels.findIndex(l => key(l) === key(reference)); if (ref < 0) return fail('reference-not-a-group', reference); }
    const trt = arm.map(a => (a === ref ? 0 : 1));                     // 0 reference, 1 treatment
    const names = [levels[ref], levels[1 - ref]];
    const y = new Array(n), miss = [], obs = [];
    for (let i = 0; i < n; i++) {
      const v = data[response][i];
      if (v === Infinity || v === -Infinity) return fail('not-finite', { column: response, row: i }); // an infinite value is not a missing one (R: "NA/NaN/Inf in 'y'")
      if (isMissing(v)) { y[i] = null; miss.push(i); } else if (typeof v !== 'number') return fail('not-a-number', { column: response, row: i }); else { y[i] = v; obs.push(i); }
    }
    const centred = name => {
      const c = data[name]; let s = 0;
      for (let i = 0; i < n; i++) { if (isMissing(c[i])) return { error: fail('missing-covariate', { column: name, row: i }) }; if (typeof c[i] !== 'number') return { error: fail('not-a-number', { column: name, row: i }) }; s += c[i]; }
      const mean = s / n; return { values: Array.from(c, v => v - mean) };
    };
    const cov = [], aux = [];
    for (const [list, into] of [[covariates, cov], [auxiliary, aux]]) for (const name of list) { const c = centred(name); if (c.error) return c.error; into.push(c.values); }
    const q = 2 + cov.length, p = q + aux.length;
    const rowA = i => [1, trt[i], ...cov.map(c => c[i])], rowI = i => [...rowA(i), ...aux.map(c => c[i])];
    const count = rows => { const c = [0, 0]; for (const i of rows) c[trt[i]]++; return c; };
    const nObs = count(obs), nMis = count(miss);
    if (nObs[0] < 1 || nObs[1] < 1) return fail('group-without-outcome', { group: names[nObs[0] < 1 ? 0 : 1] });
    const dfComplete = n - q, nu = obs.length - p;
    if (nu < 1) return fail('too-few-observed', { observed: obs.length, needed: p + 1 });

    const XA = y.map((_, i) => rowA(i));
    const probe = la.lstsq(XA, trt);                                    // rank of the analysis columns on all units
    if (probe.rank < q) return fail('analysis-model-collinear');
    const Aaa = probe.xtxInv[1][1];
    const yo = obs.map(i => y[i]);
    const fo = la.lstsq(obs.map(rowI), yo);
    if (fo.rank < p) return fail('imputation-model-collinear');
    const mo = yo.reduce((s, v) => s + v, 0) / yo.length, tss = yo.reduce((s, v) => s + (v - mo) * (v - mo), 0);
    if (!(tss > 0) || !(fo.rss > 1e-24 * tss)) return fail('no-residual-variation');
    const bhat = Array.from(fo.coefficients);
    const ch = la.cholesky(fo.xtxInv.map((r, i) => Array.from(r, (v, j) => (v + fo.xtxInv[j][i]) / 2)));
    if (!ch.ok) return fail('imputation-model-collinear');
    const normal = () => { let u; do { u = uniform(); } while (!(u > 0 && u < 1)); return dist.normInv(u); };

    // One 0/1 column per group for its missing rows: coefficient on the group and residuals on the analysis columns.
    const direction = [0, 1].map(a => {
      if (nMis[a] === 0) return null;
      const s = y.map((v, i) => (v === null && trt[i] === a ? 1 : 0)), f = la.lstsq(XA, s);
      return { c: f.coefficients[1], r: Array.from(f.residuals) };
    });
    const sets = [], Xmis = miss.map(rowI);
    const draws = miss.length === 0 ? 1 : m;
    for (let k = 0; k < draws; k++) {
      const yk = y.slice();
      if (miss.length > 0) {
        let g = 0;
        for (let j = 0; j < nu; j++) { const z = normal(); g += z * z; }
        const sigma = Math.sqrt(fo.rss / g), z = bhat.map(() => normal());
        const b = bhat.map((v, i) => { let s = 0; for (let j = 0; j <= i; j++) s += ch.L[i][j] * z[j]; return v + sigma * s; });
        miss.forEach((i, r) => { yk[i] = dot(Xmis[r], b) + sigma * normal(); });
      }
      if (!yk.every(Number.isFinite)) return fail('not-computable');
      const f = la.lstsq(XA, yk), r = Array.from(f.residuals);
      sets.push({ estimate: f.coefficients[1], rss: f.rss, cross: direction.map(d => (d ? dot(r, d.r) : 0)) });
    }
    const dd = [0, 1].map(a => [0, 1].map(b => (direction[a] && direction[b] ? dot(direction[a].r, direction[b].r) : 0)));
    return { ok: true, n, names, nObs, nMis, m, level, unitGiven: unit !== undefined, dfComplete, Aaa, sets, direction, dd, anyMissing: miss.length > 0,
      generator: rng !== undefined ? 'supplied' : 'xoshiro128** 1.1, SplitMix32 seeding; normal quantile of a uniform', seed: rng !== undefined ? null : seed };
  }

  // The pooled result at deltas d = [reference, treatment], from the stored completed-data fits.
  function at(P, d, level) {
    const est = [], vars = [];
    const shiftQ = d[0] * (P.direction[0]?.c ?? 0) + d[1] * (P.direction[1]?.c ?? 0);
    const quad = d[0] * d[0] * P.dd[0][0] + 2 * d[0] * d[1] * P.dd[0][1] + d[1] * d[1] * P.dd[1][1];
    for (const s of P.sets) {
      est.push(s.estimate + shiftQ);
      vars.push(Math.max(0, s.rss + 2 * (d[0] * s.cross[0] + d[1] * s.cross[1]) + quad) / P.dfComplete * P.Aaa);
    }
    if (!P.anyMissing) {                                               // nothing imputed: the complete-data analysis itself
      const se = Math.sqrt(vars[0]), t = est[0] / se, crit = dist.tInv(1 - (1 - level) / 2, P.dfComplete);
      if (!(se > 0)) return fail('no-variance');
      return { ok: true, m: 0, estimate: est[0], se, df: P.dfComplete, dfIsInfinite: false, t, p: dist.tTwoSided(t, P.dfComplete), level, ci: [est[0] - crit * se, est[0] + crit * se],
        within: vars[0], between: 0, total: vars[0], lambda: 0, riv: 0, fmi: 0, estimates: est, variances: vars };
    }
    const r = pool(est, vars, { dfComplete: P.dfComplete, level });
    return r.ok ? { ...r, estimates: est, variances: vars } : r;
  }

  function deltas(P, delta, shift) {
    if (!['treatment', 'reference', 'both'].includes(shift)) return fail('bad-shift');
    if (delta === undefined) return [0, 0];
    if (typeof delta === 'number') return Number.isFinite(delta) ? [shift === 'treatment' ? 0 : delta, shift === 'reference' ? 0 : delta] : fail('bad-delta');
    if (!delta || typeof delta !== 'object' || Array.isArray(delta)) return fail('bad-delta');
    const d = [0, 0];
    for (const [k, v] of Object.entries(delta)) {
      const j = P.names.findIndex(l => String(l).trim() === k.trim());
      if (j < 0) return fail('delta-names-unknown-group', k);
      if (!isNum(v)) return fail('bad-delta');
      d[j] = v;
    }
    return d;
  }
  const describe = (P, d) => ({
    n: P.n, comparison: { treatment: P.names[1], reference: P.names[0] },
    observed: { reference: P.nObs[0], treatment: P.nObs[1] }, missing: { reference: P.nMis[0], treatment: P.nMis[1] },
    delta: { reference: d[0], treatment: d[1] }, dfComplete: P.dfComplete, generator: P.generator, seed: P.seed,
  });

  function analyse(data, options = {}) {
    const P = prepare(data, options);
    if (!P.ok) return P;
    const d = deltas(P, options.delta, options.shift ?? 'treatment');
    if (!Array.isArray(d)) return d;
    const r = at(P, d, P.level);
    if (!r.ok) return r;
    const notes = P.unitGiven ? [] : ['unit-not-given'];
    if (!P.anyMissing) notes.push('no-missing-outcome');
    else if ((d[0] !== 0 && P.nMis[0] === 0) || (d[1] !== 0 && P.nMis[1] === 0)) notes.push('delta-on-a-group-with-nothing-missing');
    return { ...r, ...describe(P, d), notes };
  }

  function tippingPoint(data, options = {}) {
    const { range, steps = 40, alpha = 0.05, shift = 'treatment' } = options ?? {};
    if (options && options.delta !== undefined) return fail('bad-options', 'delta');
    if (!(isNum(alpha) && alpha > 0 && alpha < 1)) return fail('bad-alpha');
    if (!Array.isArray(range) || range.length !== 2 || !range.every(isNum) || !(range[0] < range[1])) return fail('bad-range');
    if (!(range[0] <= 0 && range[1] >= 0)) return fail('range-must-include-zero');
    if (!Number.isInteger(steps) || steps < 2 || steps > 10000) return fail('bad-steps');
    const P = prepare(data, { ...options, level: 1 - alpha });
    if (!P.ok) return P;
    const unitD = deltas(P, 1, shift);
    if (!Array.isArray(unitD)) return unitD;
    if ((unitD[0] === 0 || P.nMis[0] === 0) && (unitD[1] === 0 || P.nMis[1] === 0)) return fail('nothing-missing-to-shift');
    const run = x => at(P, [unitD[0] * x, unitD[1] * x], 1 - alpha);
    const grid = [];
    for (let i = 0; i <= steps; i++) grid.push(i === steps ? range[1] : range[0] + (range[1] - range[0]) * i / steps);
    if (!grid.includes(0)) grid.push(0);
    grid.sort((a, b) => a - b);
    const curve = [];
    for (const x of grid) {
      const r = run(x);
      if (!r.ok) return r;
      curve.push({ delta: x, estimate: r.estimate, se: r.se, df: r.df, p: r.p, ci: r.ci, significant: r.p < alpha });
    }
    const crossings = [];
    for (let i = 1; i < curve.length; i++) {
      if (curve[i - 1].significant === curve[i].significant) continue;
      let lo = curve[i - 1].delta, hi = curve[i].delta; const side = curve[i - 1].significant;
      for (let it = 0; it < 200 && hi - lo > 1e-12 * Math.max(1, Math.abs(lo), Math.abs(hi)); it++) {
        const mid = (lo + hi) / 2, r = run(mid);
        if (!r.ok) return r;
        if ((r.p < alpha) === side) lo = mid; else hi = mid;
      }
      crossings.push({ delta: (lo + hi) / 2, between: [curve[i - 1].delta, curve[i].delta], significantBelow: side });
    }
    const mar = curve.find(c => c.delta === 0);
    const tipping = crossings.length === 0 ? null : crossings.reduce((a, b) => (Math.abs(b.delta) < Math.abs(a.delta) ? b : a));
    const d0 = describe(P, [0, 0]); delete d0.delta;
    return { ok: true, ...d0, m: P.m, alpha, shift, range: range.slice(), atZero: mar, tipping, crossings, curve,
      slope: unitD[0] * (P.direction[0]?.c ?? 0) + unitD[1] * (P.direction[1]?.c ?? 0),
      notes: [...(P.unitGiven ? [] : ['unit-not-given']), ...(tipping === null ? ['conclusion-unchanged-over-the-range'] : [])] };
  }

  return { pool, analyse, tippingPoint };
}
