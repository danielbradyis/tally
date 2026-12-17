// Tally engine, results: conjoint average marginal component effects (AMCE) with respondent-clustered standard errors, and
// marginal means (catalogue row 9.14). Rating-based part-worths stay in conjoint.mjs (row 3.29).
// MIT, Copyright (c) 2026 Daniel Brady. Clean-room, from the definitions only: Hainmueller, Hopkins and Yamamoto (2014)
// Political Analysis 22:1-30 (the AMCE; estimation by least squares on dummy-coded attribute levels; restricted level
// combinations: the AMCE of a level is averaged only over the levels of the restricting attribute allowed with both it and
// the baseline, estimated with the interaction of the two attributes, their eq. 6 and section 4.2); Leeper, Hobolt and Tilley
// (2020) Political Analysis 28:207-221 (marginal means); Cameron and Miller (2015) J Human Resources 50:317-372 (cluster-robust
// variance, its small-sample factor and G - 1 degrees of freedom). No code from any package.
//
// amce(input, options): input { outcome (one number per profile: 0/1 chosen, or a rating), attributes: { name: level of each
//   profile } (levels strings or numbers; 2 to 30 levels, at most 30 attributes), respondent (who rated each profile; required,
//   the clusters) }. Options level (default 0.95); baselines { attribute: level } (default the first level: numbers in
//   ascending order, otherwise order of first appearance); restricted: [[attribute, attribute], ...] (pairs whose level
//   combinations were restricted in the design; an attribute in at most one pair).
//   Model: outcome = intercept + dummies of each unrestricted attribute's non-baseline levels + for each restricted pair one
//   dummy per observed combination of its two levels (a cell-means coding; the reference cell, the baseline pair when
//   observed, otherwise the first observed, goes into the intercept); OLS. A combination with no profile counts as not allowed.
//   AMCE of level a against the baseline a0: unrestricted, the coefficient; restricted by B, sum over the levels b seen with
//   both a and a0 of w_b (mu_ab - mu_a0b), w_b the share of all profiles with B = b, renormalised over those b (the design's
//   distribution of B as observed); null with reason no_shared_levels when there is no such b.
//   Variance: V = c (X'X)^-1 (sum_g u_g u_g') (X'X)^-1, u_g = sum over respondent g's profiles of x_i e_i, c = G/(G - 1) x
//   (n - 1)/(n - p) (as statsmodels cov_type 'cluster'); a linear combination L'b has SE sqrt(L' V L); t on G - 1 df.
//   Marginal means: the mean outcome of the profiles showing each level, SE as the coefficient of a no-intercept regression on
//   that attribute's level dummies with the same cluster-robust variance (c with p = the number of levels), t on G - 1 df.
// Refusals { ok: false, analysis: 'conjoint_amce', reason }: bad_level, outcome_missing (numbers() reasons with column),
//   too_many_rows (above 1e6), attributes_missing, too_many_attributes, bad_name (empty or above 100 characters), values_missing,
//   lengths_differ, bad_levels, levels_differ_only_by_rounding, attribute_has_one_level, too_many_levels, respondent_needed,
//   bad_respondent, too_few_respondents (below 2), bad_baseline, bad_restricted, outcome_constant (zerotest nearConstant),
//   too_few_rows (n <= parameters), too_much_work (n k^2 + min(G p^2, n k p) + p^3 above 2e8; k the dummies per row),
//   attributes_confounded (X'X singular). A residual that is only rounding (rssIsZero) gives SEs, t, P null (seReason).
//   Warning few_respondents below 30 respondents (cluster-robust SEs are then too small; Cameron and Miller 2015).
import { refuse, plain, isList, fin, numbers } from './sbkit.mjs';
import { invert } from './regkit.mjs';
import { nearConstant, nearTies, rssIsZero, sumSquares } from './zerotest.mjs';

const ID = 'conjoint_amce', MAX_N = 1e6, MAX_ATTR = 30, MAX_LEVELS = 30, MAX_WORK = 2e8, FEW = 30;

export function createAmce({ dist }) {
  function amce(input, options = {}) {
    const q = plain(input) ? input : {}, o = plain(options) ? options : {};
    const level = o.level === undefined ? 0.95 : o.level;
    if (!(typeof level === 'number' && level > 0.5 && level < 1)) return refuse(ID, 'bad_level');
    const yv = numbers(q.outcome); if (yv.reason) return refuse(ID, yv.reason === 'values_missing' ? 'outcome_missing' : yv.reason, { column: 'outcome' });
    const y = yv.values, n = y.length;
    if (n > MAX_N) return refuse(ID, 'too_many_rows', { max: MAX_N });
    if (!plain(q.attributes)) return refuse(ID, 'attributes_missing');
    const anames = Object.keys(q.attributes);
    if (!anames.length) return refuse(ID, 'attributes_missing');
    if (anames.length > MAX_ATTR) return refuse(ID, 'too_many_attributes', { max: MAX_ATTR });
    const bl = o.baselines === undefined ? null : o.baselines;
    if (bl !== null && !plain(bl)) return refuse(ID, 'bad_baseline');
    const attrs = [], byName = new Map();
    for (const a of anames) {
      if (a === '' || a.length > 100) return refuse(ID, 'bad_name', { column: 'attributes' });
      const v = q.attributes[a];
      if (!isList(v)) return refuse(ID, 'values_missing', { column: a });
      const col = Array.from(v);
      if (col.length !== n) return refuse(ID, 'lengths_differ', { column: a });
      const nums = col.every(x => fin(x)), strs = col.every(x => typeof x === 'string' && x.length <= 200);
      if (!nums && !strs) return refuse(ID, 'bad_levels', { column: a });
      if (nums && nearTies(col)) return refuse(ID, 'levels_differ_only_by_rounding', { column: a });
      let levels = nums ? [...new Set(col)].sort((s, t) => s - t) : [...new Set(col)];
      if (levels.length < 2) return refuse(ID, 'attribute_has_one_level', { column: a });
      if (levels.length > MAX_LEVELS) return refuse(ID, 'too_many_levels', { column: a, max: MAX_LEVELS });
      if (bl !== null && Object.prototype.hasOwnProperty.call(bl, a)) {
        const b = bl[a], j = levels.indexOf(b);
        if (j < 0) return refuse(ID, 'bad_baseline', { column: a });
        levels = [b, ...levels.filter((_, i) => i !== j)];
      }
      const at = new Map(levels.map((l, i) => [l, i]));
      const rec = { name: a, levels, idx: Int32Array.from(col, x => at.get(x)), pair: null };
      attrs.push(rec); byName.set(a, rec);
    }
    if (bl !== null) for (const k of Object.keys(bl)) if (!byName.has(k)) return refuse(ID, 'bad_baseline', { column: k.slice(0, 100) });
    if (q.respondent === undefined) return refuse(ID, 'respondent_needed');
    if (!isList(q.respondent) || q.respondent.length !== n) return refuse(ID, 'bad_respondent');
    const rmap = new Map(), resp = new Int32Array(n);
    for (let i = 0; i < n; i++) {
      const x = q.respondent[i];
      if (!(typeof x === 'string' && x.length <= 200) && !Number.isInteger(x)) return refuse(ID, 'bad_respondent');
      let g = rmap.get(x); if (g === undefined) { g = rmap.size; rmap.set(x, g); } resp[i] = g;
    }
    const G = rmap.size;
    if (G < 2) return refuse(ID, 'too_few_respondents');
    const pairs = [];
    if (o.restricted !== undefined) {
      if (!Array.isArray(o.restricted)) return refuse(ID, 'bad_restricted');
      for (const pr of o.restricted) {
        if (!Array.isArray(pr) || pr.length !== 2 || pr[0] === pr[1] || !byName.has(pr[0]) || !byName.has(pr[1])) return refuse(ID, 'bad_restricted');
        const A = byName.get(pr[0]), B = byName.get(pr[1]);
        if (A.pair || B.pair) return refuse(ID, 'bad_restricted', { column: (A.pair ? A : B).name });
        const P = { A, B }; A.pair = P; B.pair = P; pairs.push(P);
      }
    }
    if (nearConstant(y)) return refuse(ID, 'outcome_constant');
    // columns: 0 the intercept; then per attribute (unrestricted) or per pair (cell means)
    let p = 1;
    for (const a of attrs) if (!a.pair) { a.col0 = p; p += a.levels.length - 1; }
    for (const P of pairs) {
      const LB = P.B.levels.length, cnt = new Map();
      for (let i = 0; i < n; i++) { const c = P.A.idx[i] * LB + P.B.idx[i]; cnt.set(c, (cnt.get(c) || 0) + 1); }
      const cells = [...cnt.keys()].sort((s, t) => s - t), ref = cnt.has(0) ? 0 : cells[0];
      P.LB = LB; P.colOf = new Map();
      for (const c of cells) if (c !== ref) P.colOf.set(c, p++);
      P.observed = new Set(cells);
    }
    const k = 1 + attrs.filter(a => !a.pair).length + pairs.length;
    if (n <= p) return refuse(ID, 'too_few_rows');
    const work = n * k * k + Math.min(G * p * p, n * k * p) + p * p * p;
    if (work > MAX_WORK) return refuse(ID, 'too_much_work', { rows: n, parameters: p });
    // sparse rows: the column of each 1 in the row
    const rowCols = i => {
      const r = [0];
      for (const a of attrs) if (!a.pair && a.idx[i] > 0) r.push(a.col0 + a.idx[i] - 1);
      for (const P of pairs) { const c = P.colOf.get(P.A.idx[i] * P.LB + P.B.idx[i]); if (c !== undefined) r.push(c); }
      return r;
    };
    const R = new Array(n), XtX = Array.from({ length: p }, () => new Float64Array(p)), Xty = new Float64Array(p);
    for (let i = 0; i < n; i++) {
      const r = R[i] = rowCols(i);
      for (const s of r) { Xty[s] += y[i]; const row = XtX[s]; for (const t of r) row[t] += 1; }
    }
    const inv = invert(XtX.map(r => Array.from(r)), 1e-11);
    if (!inv) return refuse(ID, 'attributes_confounded');
    const b = mv(inv, Xty);
    // one refinement step
    const r0 = Array.from(Xty, (v, s) => { let t = v; for (let j = 0; j < p; j++) t -= XtX[s][j] * b[j]; return t; }), db = mv(inv, r0);
    for (let j = 0; j < p; j++) b[j] += db[j];
    const e = new Float64Array(n); let rss = 0, ym = 0;
    for (let i = 0; i < n; i++) { let f = 0; for (const s of R[i]) f += b[s]; e[i] = y[i] - f; rss += e[i] * e[i]; ym += y[i]; }
    ym /= n; let tss = 0; for (const v of y) tss += (v - ym) ** 2;
    const seReason = rssIsZero(rss, tss, sumSquares(y)) ? 'no_residual_variation' : null;
    const df = G - 1, tq = dist.tInv(1 - (1 - level) / 2, df);
    let V = null;
    if (!seReason) {
      const meat = Array.from({ length: p }, () => new Float64Array(p)), u = new Float64Array(p), touched = [], mark = new Uint8Array(p);
      const byG = Array.from({ length: G }, () => []);
      for (let i = 0; i < n; i++) byG[resp[i]].push(i);
      for (const rows of byG) {
        for (const i of rows) for (const s of R[i]) { if (!mark[s]) { mark[s] = 1; touched.push(s); } u[s] += e[i]; }
        for (const s of touched) { const row = meat[s], us = u[s]; for (const t of touched) row[t] += us * u[t]; }
        for (const s of touched) { u[s] = 0; mark[s] = 0; } touched.length = 0;
      }
      const c = G / (G - 1) * (n - 1) / (n - p);
      const BM = inv.map(r => mv(meat, r));   // inv * meat (meat symmetric)
      V = BM.map(r => inv.map(col => c * dot(r, col)));
    }
    const combo = (L, est) => {
      if (!V) return { estimate: est, se: null, t: null, p: null, interval: null };
      let v = 0; for (const [i, wi] of L) for (const [j, wj] of L) v += wi * wj * V[i][j];
      const se = Math.sqrt(Math.max(0, v)), t = se > 0 ? est / se : null;
      return { estimate: est, se, t, p: t === null ? null : dist.tTwoSided(t, df), interval: [est - tq * se, est + tq * se] };
    };
    const out = [];
    for (const a of attrs) {
      for (let l = 1; l < a.levels.length; l++) {
        const base = { attribute: a.name, level: a.levels[l], baseline: a.levels[0] };
        if (!a.pair) { const j = a.col0 + l - 1; out.push({ ...base, restrictedBy: null, ...combo([[j, 1]], b[j]) }); continue; }
        const P = a.pair, other = P.A === a ? P.B : P.A, isA = P.A === a, cell = (x, z) => (isA ? x * P.LB + z : z * P.LB + x);
        const cnt = new Float64Array(other.levels.length); for (let i = 0; i < n; i++) cnt[other.idx[i]]++;
        const shared = []; let wsum = 0;
        for (let z = 0; z < other.levels.length; z++) if (P.observed.has(cell(l, z)) && P.observed.has(cell(0, z))) { shared.push(z); wsum += cnt[z]; }
        if (!shared.length) { out.push({ ...base, restrictedBy: other.name, sharedLevels: [], estimate: null, se: null, t: null, p: null, interval: null, reason: 'no_shared_levels' }); continue; }
        const L = new Map(), add = (c, w) => { const j = P.colOf.get(c); if (j !== undefined) L.set(j, (L.get(j) || 0) + w); };
        for (const z of shared) { const w = cnt[z] / wsum; add(cell(l, z), w); add(cell(0, z), -w); }
        const Ls = [...L.entries()]; let est = 0; for (const [j, w] of Ls) est += w * b[j];
        out.push({ ...base, restrictedBy: other.name, sharedLevels: shared.map(z => other.levels[z]), ...combo(Ls, est) });
      }
    }
    // marginal means (Leeper, Hobolt and Tilley 2020)
    const mm = [];
    for (const a of attrs) {
      const La = a.levels.length, s = new Float64Array(La), m = new Float64Array(La);
      for (let i = 0; i < n; i++) { s[a.idx[i]] += y[i]; m[a.idx[i]]++; }
      const mean = Array.from(s, (v, l) => v / m[l]), U = Array.from({ length: G }, () => new Float64Array(La));
      let r2 = 0;
      for (let i = 0; i < n; i++) { const d = y[i] - mean[a.idx[i]]; U[resp[i]][a.idx[i]] += d; r2 += d * d; }
      const c = G / (G - 1) * (n - 1) / (n - La), zero = rssIsZero(r2, tss, sumSquares(y));
      for (let l = 0; l < La; l++) {
        let v = 0; for (let g = 0; g < G; g++) v += U[g][l] ** 2;
        const se = zero ? null : Math.sqrt(c * v) / m[l];
        mm.push({ attribute: a.name, level: a.levels[l], n: m[l], estimate: mean[l], se, interval: se === null ? null : [mean[l] - tq * se, mean[l] + tq * se] });
      }
    }
    const restricted = pairs.map(P => {
      const missing = [];
      for (let x = 0; x < P.A.levels.length; x++) for (let z = 0; z < P.LB; z++) if (!P.observed.has(x * P.LB + z)) missing.push([P.A.levels[x], P.B.levels[z]]);
      return { attributes: [P.A.name, P.B.name], missingCombinations: missing };
    });
    return { ok: true, analysis: ID, n, respondents: G, parameters: p, df, level, amce: out, marginalMeans: mm, restricted,
      intercept: b[0], rSquared: 1 - rss / tss, seReason, warnings: G < FEW ? ['few_respondents'] : [] };
  }
  return { amce };
}
const dot = (a, b) => { let s = 0; for (let j = 0; j < a.length; j++) s += a[j] * b[j]; return s; };
const mv = (M, v) => M.map(r => dot(r, v));
