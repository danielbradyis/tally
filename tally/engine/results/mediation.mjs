// Tally engine, results: simple mediation by the product of coefficients (catalogue row 8.23). The seeded percentile bootstrap
// interval of a x b is the primary test; the Sobel z is given beside it, never as the test (MacKinnon et al. 2007).
// MIT, Copyright (c) 2026 Daniel Brady. Clean-room, from Baron and Kenny (1986), Sobel (1982), MacKinnon, Fairchild and Fritz
// (2007) Annu Rev Psychol 58:593-614 and Efron and Tibshirani (1993) ch. 13; formulas only.
// Paths by ordinary least squares, covariates C optional:  M = i1 + a X + C g1 + e1;  Y = i2 + c' X + b M + C g2 + e2;
//   Y = i3 + c X + C g3 + e3 (total effect). Indirect effect a b; Sobel se = sqrt(b^2 se_a^2 + a^2 se_b^2), z = a b / se.
// Bootstrap: B resamples of whole rows (makeRng(seed).below(n), row by row), a b refitted in each from the cross-products;
//   the interval is the quantiles (1 -/+ level) / 2 of the B values by rule 7 (linear between order statistics, as NumPy's
//   default). A resample whose design is singular is left out and counted (bootstrapFailed); above 1% of B it is refused.
// The mediator was not randomised, so the indirect effect is causal only under the assumption of no unmeasured
// mediator-outcome confounding: warning mediator_not_randomised, always given.
// Reference: test/refs-sb6.json (statsmodels 0.15 OLS for a, b, c', c and their SEs; the bootstrap checked exactly with
// resample indices drawn in NumPy and passed to bootIndirect, and the seeded engine against a NumPy bootstrap distribution).
//   createMediation({ dist }).mediation({ x, m, y, covariates }, { seed, B, level })
//   bootIndirect(columns, indexLists) -> the a b of each list of row indexes (for checking; not at the front door)
// Refusals { ok: false, analysis: 'mediation', reason }: (numbers() reasons, with column), lengths_differ, covariates_not_columns,
// bad_covariate_name ('__proto__'), too_many_covariates (above 20), too_few_rows (below covariates + 5), no_spread (x or m constant
// or the design singular), seed_needed, bad_seed (whole number 0 to 2^32 - 1), bad_b (whole number 200 to 100000), bad_level,
// too_large (B x rows x columns^2 / 2 above 3e8, about 2 s), bootstrap_failed.
import { refuse, numbers, plain } from './sbkit.mjs';
import { makeRng } from '../ranks/core.mjs';
import { nearConstant, rssIsZero, sumSquares } from './zerotest.mjs';

const ID = 'mediation', MAX_WORK = 3e8;
// solve the symmetric positive definite system A z = r (Cholesky); null when not positive definite (relative to the diagonal)
function chol(A) {
  const p = A.length, L = Array.from({ length: p }, () => new Array(p).fill(0));
  for (let j = 0; j < p; j++) {
    let s = A[j][j]; for (let k = 0; k < j; k++) s -= L[j][k] * L[j][k];
    if (!(s > 1e-11 * A[j][j]) || !(A[j][j] > 0)) return null;
    L[j][j] = Math.sqrt(s);
    for (let i = j + 1; i < p; i++) { let t = A[i][j]; for (let k = 0; k < j; k++) t -= L[i][k] * L[j][k]; L[i][j] = t / L[j][j]; }
  }
  return L;
}
function cholSolve(L, r) {
  const p = L.length, z = new Array(p);
  for (let i = 0; i < p; i++) { let s = r[i]; for (let k = 0; k < i; k++) s -= L[i][k] * z[k]; z[i] = s / L[i][i]; }
  for (let i = p - 1; i >= 0; i--) { let s = z[i]; for (let k = i + 1; k < p; k++) s -= L[k][i] * z[k]; z[i] = s / L[i][i]; }
  return z;
}
function cholInverse(L) { const p = L.length; return Array.from({ length: p }, (_, j) => cholSolve(L, Array.from({ length: p }, (_, i) => +(i === j)))); }

// columns: list of variables [x, c1..ck, m, y] (each a list of n numbers), already centred and scaled; S the cross-product
// matrix of [1, x, c.., m, y] over the chosen rows. Regressions: m on [1, x, c] and y on [1, x, c, m]; returns a b or null.
function abFrom(S, q) {   // q = 1 + 1 + k columns before m; index of m = q, of y = q + 1
  const sub = (rows, cols) => rows.map(i => cols.map(j => S[i][j]));
  const pa = [...Array(q).keys()], pb = [...Array(q + 1).keys()];
  const La = chol(sub(pa, pa)), Lb = chol(sub(pb, pb));
  if (!La || !Lb) return null;
  const a = cholSolve(La, pa.map(i => S[i][q]))[1], b = cholSolve(Lb, pb.map(i => S[i][q + 1]))[q];
  return { a, b };
}
function crossProducts(cols, rows) {
  const v = cols.length + 1, S = Array.from({ length: v }, () => new Array(v).fill(0)), r = new Array(v);
  r[0] = 1;
  for (const i of rows) {
    for (let j = 1; j < v; j++) r[j] = cols[j - 1][i];
    for (let j = 0; j < v; j++) { const rj = r[j], Sj = S[j]; for (let k = j; k < v; k++) Sj[k] += rj * r[k]; }
  }
  for (let j = 0; j < v; j++) for (let k = 0; k < j; k++) S[j][k] = S[k][j];
  return S;
}
// centre and scale each column by its full-data mean and SD; a and b are rescaled to the original units afterwards
function standardise(x, cov, m, y) {
  const st = c => { const n = c.length; let mu = 0; for (const v of c) mu += v; mu /= n; let s = 0; for (const v of c) s += (v - mu) ** 2; s = Math.sqrt(s / n) || 1; return { z: c.map(v => (v - mu) / s), s }; };
  const X = st(x), C = cov.map(st), M = st(m), Y = st(y);
  return { cols: [X.z, ...C.map(c => c.z), M.z, Y.z], sx: X.s, sm: M.s, sy: Y.s, q: 2 + cov.length };
}
export function bootIndirect({ x, m, y, covariates = [] }, indexLists) {
  const P = standardise(x, covariates, m, y);
  return indexLists.map(rows => { const r = abFrom(crossProducts(P.cols, rows), P.q); return r ? (r.a * P.sm / P.sx) * (r.b * P.sy / P.sm) : null; });
}
const q7 = (s, p) => { const h = (s.length - 1) * p, lo = Math.floor(h), hi = Math.min(lo + 1, s.length - 1); return s[lo] + (h - lo) * (s[hi] - s[lo]); };

export function createMediation({ dist }) {
  // OLS of y on the columns (with an intercept first): coefficients and their SEs
  function ols(y, cols) {
    const n = y.length, X = [new Array(n).fill(1), ...cols], p = X.length;
    const sc = X.map((c, j) => { if (j === 0) return 1; let mu = 0; for (const v of c) mu += v; return mu / n; });
    // centre the predictors for conditioning (the intercept is recovered from the means)
    const Z = X.map((c, j) => (j === 0 ? c : c.map(v => v - sc[j])));
    const A = Array.from({ length: p }, (_, i) => Array.from({ length: p }, (_, j) => { let s = 0; for (let r = 0; r < n; r++) s += Z[i][r] * Z[j][r]; return s; }));
    const L = chol(A);
    if (!L) return null;
    const rhs = Z.map(c => { let s = 0; for (let r = 0; r < n; r++) s += c[r] * y[r]; return s; }), beta = cholSolve(L, rhs);
    let rss = 0; for (let r = 0; r < n; r++) { let f = 0; for (let j = 0; j < p; j++) f += Z[j][r] * beta[j]; rss += (y[r] - f) ** 2; }
    const s2 = rss / (n - p), inv = cholInverse(L);
    return { coef: beta, se: beta.map((_, j) => Math.sqrt(s2 * inv[j][j])), df: n - p };
  }
  function mediation(input, options = {}) {
    const q = plain(input) ? input : {}, o = plain(options) ? options : {};
    if (o.seed === undefined || o.seed === null) return refuse(ID, 'seed_needed');
    if (!(Number.isInteger(o.seed) && o.seed >= 0 && o.seed < 2 ** 32)) return refuse(ID, 'bad_seed');
    const B = o.B === undefined ? 5000 : o.B, level = o.level === undefined ? 0.95 : o.level;
    if (!(Number.isInteger(B) && B >= 200 && B <= 100000)) return refuse(ID, 'bad_b');
    if (!(typeof level === 'number' && level > 0.5 && level < 1)) return refuse(ID, 'bad_level');
    const cols = {};
    for (const k of ['x', 'm', 'y']) { const v = numbers(q[k]); if (v.reason) return refuse(ID, v.reason, { column: k }); cols[k] = v.values; }
    const n = cols.x.length;
    if (cols.m.length !== n || cols.y.length !== n) return refuse(ID, 'lengths_differ');
    const cov = [], covNames = [];
    if (q.covariates !== undefined) {
      if (!plain(q.covariates)) return refuse(ID, 'covariates_not_columns');
      const keys = Object.keys(q.covariates);
      if (keys.length > 20) return refuse(ID, 'too_many_covariates');
      for (const k of keys) {
        if (k === '__proto__') return refuse(ID, 'bad_covariate_name');
        const v = numbers(q.covariates[k]); if (v.reason) return refuse(ID, v.reason, { column: k.slice(0, 80) });
        if (v.values.length !== n) return refuse(ID, 'lengths_differ', { column: k.slice(0, 80) });
        cov.push(v.values); covNames.push(k);
      }
    }
    for (const [k, v] of [['x', cols.x], ['m', cols.m], ['y', cols.y], ...covNames.map((nm, j) => [nm, cov[j]])]) if (nearConstant(v)) return refuse(ID, 'no_spread', { column: k.slice(0, 80) });
    if (n < cov.length + 5) return refuse(ID, 'too_few_rows');
    const v = cov.length + 4;
    if (B * n * v * v / 2 > MAX_WORK) return refuse(ID, 'too_large');
    const fa = ols(cols.m, [cols.x, ...cov]), fb = ols(cols.y, [cols.x, cols.m, ...cov]), fc = ols(cols.y, [cols.x, ...cov]);
    if (!fa || !fb || !fc) return refuse(ID, 'no_spread');
    const a = fa.coef[1], sa = fa.se[1], b = fb.coef[2], sb = fb.se[2], ab = a * b;
    const sobelSe = Math.sqrt(b * b * sa * sa + a * a * sb * sb), z = sobelSe > 0 ? ab / sobelSe : null;
    // the bootstrap
    const rng = makeRng(o.seed), P = standardise(cols.x, cov, cols.m, cols.y), est = [], rows = new Array(n);
    let failed = 0;
    for (let r = 0; r < B; r++) {
      for (let i = 0; i < n; i++) rows[i] = rng.below(n);
      const e = abFrom(crossProducts(P.cols, rows), P.q);
      if (e) est.push((e.a * P.sm / P.sx) * (e.b * P.sy / P.sm)); else failed++;
    }
    if (failed > 0.01 * B) return refuse(ID, 'bootstrap_failed', { failed });
    est.sort((u, w) => u - w);
    const lo = q7(est, (1 - level) / 2), hi = q7(est, (1 + level) / 2);
    const warnings = ['mediator_not_randomised'];
    if (failed) warnings.push('bootstrap_resamples_left_out');
    const path = (f, j) => ({ estimate: f.coef[j], se: f.se[j], p: dist.tTwoSided(f.coef[j] / f.se[j], f.df) });
    return { ok: true, analysis: ID, n, covariates: covNames, level, a: path(fa, 1), b: path(fb, 2), direct: path(fb, 1), total: path(fc, 1),
      indirect: { estimate: ab, interval: [lo, hi], excludesZero: lo > 0 || hi < 0, B, seed: o.seed, bootstrapFailed: failed, bootstrapSe: sdOf(est) },
      sobel: { se: sobelSe, z, p: z === null ? null : 2 * dist.normSf(Math.abs(z)) }, warnings };
  }
  const fault = (id, e) => refuse(id, 'internal_error', { detail: String((e && e.message) || e).slice(0, 200) });
  return { mediation, parallel: (input, options) => { try { return parallelMediation(dist, input, options); } catch (e) { return fault(PID, e); } },
    moderated: (input, options) => { try { return moderatedMediation(dist, input, options); } catch (e) { return fault(MID, e); } },
    serial: (input, options) => { try { return serialMediation(dist, input, options); } catch (e) { return fault(SID, e); } },
    secondStage: (input, options) => { try { return secondStageMediation(dist, input, options); } catch (e) { return fault(QID, e); } } };
}

// ---- Several mediators in parallel and first-stage moderated mediation (batch 21, 9 Dec 2026; catalogue row 8.23).
// Clean-room, from Preacher and Hayes (2008) Behav Res Methods 40:879-891 (parallel mediators, specific and total indirect
// effects, contrasts) and Hayes (2015) Multivar Behav Res 50:1-22 (the index of moderated mediation; first-stage moderation,
// PROCESS model 7 in Hayes 2013 terms); formulas only.
//   Parallel (id mediation_parallel): M_k = i_k + a_k X + C g_k + e_k (k = 1..K, K 2 to 10); Y = i + c' X + sum_k b_k M_k + C g + e;
//   Y = i + c X + C g + e (total). Specific indirect a_k b_k, total indirect sum_k a_k b_k, contrasts a_j b_j - a_k b_k (j < k).
//   First-stage moderated (id moderated_mediation): M_k = i_k + a1_k X + a2_k W + a3_k X W + C g_k + e_k; Y = i + c' X + sum_k b_k M_k
//   + C g + e (W moderates the X to M path only). Index of moderated mediation a3_k b_k; conditional indirect effect at W = w:
//   (a1_k + a3_k w) b_k, at `at` (default mean - SD, mean, mean + SD of W). X W is the product of the columns as given.
//   Inference: seeded percentile bootstrap of whole rows (as mediation above: makeRng(seed).below(n), quantiles by rule 7); a
//   resample with a singular design is left out and counted, refused above 1% of B. Paths with OLS SEs and t (n - p df).
// Input { x, m: { name: numbers }, y, covariates } (+ w for moderated; m may then be one list). Options seed (required), B (200 to
//   100000, default 5000), level, at (moderated: 1 to 10 numbers).
// Refusals as mediation, and mediators_collinear (fix 1: the outcome model's mediators, with x and covariates, singular),
//   mediators_needed (parallel: fewer than 2 or more than 10; moderated: none or more than 10; parallel m may also be a list of
//   columns, named m1, m2, ...),
//   bad_mediator_name, bad_at, too_large (B x rows x columns^2 / 2 above 3e8).
const PID = 'mediation_parallel', MID = 'moderated_mediation';
// regress column t on the columns I (index 0 the intercept) from a cross-product matrix S; null when singular
function regS(S, I, t) { const L = chol(I.map(i => I.map(j => S[i][j]))); return L ? cholSolve(L, I.map(i => S[i][t])) : null; }
function zcols(cols) {
  return cols.map(c => { const n = c.length; let mu = 0; for (const v of c) mu += v; mu /= n; let s = 0; for (const v of c) s += (v - mu) ** 2; s = Math.sqrt(s / n) || 1; return { z: c.map(v => (v - mu) / s), s }; });
}
// the indirect quantities from S; layout { xi, wi, xwi, ci: [..], mi: [..], yi } (column indexes in S, 0 the intercept), sc the scales
function indirectFrom(S, lay, sc, at) {
  const K = lay.mi.length, base = [0, lay.xi, ...lay.ci], out = [];
  const mPred = lay.wi === undefined ? base : [0, lay.xi, lay.wi, lay.xwi, ...lay.ci];
  const bCoef = regS(S, [...base, ...lay.mi], lay.yi); if (!bCoef) return null;
  const b = lay.mi.map((mi, k) => bCoef[base.length + k] * sc[lay.yi] / sc[mi]);
  for (let k = 0; k < K; k++) {
    const a = regS(S, mPred, lay.mi[k]); if (!a) return null;
    const a1 = a[1] * sc[lay.mi[k]] / sc[lay.xi];
    if (lay.wi === undefined) out.push(a1 * b[k]);
    else { const a3 = a[3] * sc[lay.mi[k]] / sc[lay.xwi]; out.push(a3 * b[k], ...at.map(w => (a1 + a3 * w) * b[k])); }
  }
  if (lay.wi === undefined) { let t = 0; for (const v of out) t += v; const con = []; for (let j = 0; j < K; j++) for (let k = j + 1; k < K; k++) con.push(out[j] - out[k]); return [...out, t, ...con]; }
  return out;
}
function readMed(q, id, n, moderated) {
  const mm = q.m;
  if (moderated && Array.isArray(mm)) { const v = numbers(mm); if (v.reason) return refuse(id, v.reason, { column: 'm' }); if (v.values.length !== n) return refuse(id, 'lengths_differ', { column: 'm' }); return { names: ['m'], cols: [v.values] }; }
  // parallel (fix 1): a list of mediator columns is accepted too, named m1, m2, ...
  const lists = Array.isArray(mm) && mm.length > 0 && mm.every(v => Array.isArray(v) || ArrayBuffer.isView(v));
  if (lists) { const o = {}; mm.forEach((v, k) => { o['m' + (k + 1)] = v; }); return readMed({ ...q, m: o }, id, n, moderated); }
  if (!plain(mm)) return refuse(id, 'mediators_needed');
  const keys = Object.keys(mm);
  if (keys.length < (moderated ? 1 : 2) || keys.length > 10) return refuse(id, 'mediators_needed');
  const cols = [];
  for (const k of keys) {
    if (k === '__proto__' || k === 'constructor' || k === 'prototype' || !k || k.length > 80) return refuse(id, 'bad_mediator_name');
    const v = numbers(mm[k]); if (v.reason) return refuse(id, v.reason, { column: k });
    if (v.values.length !== n) return refuse(id, 'lengths_differ', { column: k });
    cols.push(v.values);
  }
  return { names: keys, cols };
}
function readCov(q, id, n) {
  const cov = [], names = [];
  if (q.covariates === undefined) return { cov, names };
  if (!plain(q.covariates)) return refuse(id, 'covariates_not_columns');
  const keys = Object.keys(q.covariates);
  if (keys.length > 20) return refuse(id, 'too_many_covariates');
  for (const k of keys) {
    if (k === '__proto__') return refuse(id, 'bad_covariate_name');
    const v = numbers(q.covariates[k]); if (v.reason) return refuse(id, v.reason, { column: k.slice(0, 80) });
    if (v.values.length !== n) return refuse(id, 'lengths_differ', { column: k.slice(0, 80) });
    cov.push(v.values); names.push(k);
  }
  return { cov, names };
}
function olsPaths(dist, y, cols) {   // OLS with an intercept: coefficients, SEs, t and P of the columns (intercept dropped)
  const n = y.length, p = cols.length + 1, mus = cols.map(c => c.reduce((s, v) => s + v, 0) / n), Z = cols.map((c, j) => c.map(v => v - mus[j]));
  const my = y.reduce((s, v) => s + v, 0) / n, yc = y.map(v => v - my);
  const A = Z.map(a => Z.map(b => { let s = 0; for (let r = 0; r < n; r++) s += a[r] * b[r]; return s; }));
  const L = chol(A); if (!L) return null;
  const beta = cholSolve(L, Z.map(a => { let s = 0; for (let r = 0; r < n; r++) s += a[r] * yc[r]; return s; }));
  let rss = 0; for (let r = 0; r < n; r++) { let f = 0; for (let j = 0; j < beta.length; j++) f += Z[j][r] * beta[j]; rss += (yc[r] - f) ** 2; }
  let tss = 0; for (const v of yc) tss += v * v;
  if (rssIsZero(rss, tss, sumSquares(y))) return 'perfect_fit';
  const inv = cholInverse(L), df = n - p, s2 = rss / df;
  return beta.map((b, j) => { const se = Math.sqrt(s2 * inv[j][j]); return { estimate: b, se, t: b / se, p: dist.tTwoSided(b / se, df) }; });
}
function bootRun(cols, lay, at, o, n, id) {
  const P = zcols(cols), Zc = P.map(c => c.z), sc = [1, ...P.map(c => c.s)];
  const rng = makeRng(o.seed), rows = new Array(n), est = [];
  let failed = 0;
  for (let r = 0; r < o.B; r++) {
    for (let i = 0; i < n; i++) rows[i] = rng.below(n);
    const e = indirectFrom(crossProducts(Zc, rows), lay, sc, at);
    if (e) est.push(e); else failed++;
  }
  if (failed > 0.01 * o.B) return refuse(id, 'bootstrap_failed', { failed });
  return { est, failed };
}
// for checking: the bootstrap quantities for given lists of row indexes (layout as the front doors build it)
export function bootMediationPlus({ x, w, m, y, covariates = [] }, indexLists, at = []) {
  const { cols, lay } = layout(x, w, m, y, covariates);
  const P = zcols(cols), sc = [1, ...P.map(c => c.s)];
  return indexLists.map(rows => indirectFrom(crossProducts(P.map(c => c.z), rows), lay, sc, at));
}
function layout(x, w, ms, y, cov) {
  const cols = [x], lay = { xi: 1 };
  if (w !== undefined) { cols.push(w, x.map((v, i) => v * w[i])); lay.wi = 2; lay.xwi = 3; }
  lay.ci = cov.map((_, j) => cols.length + 1 + j); cols.push(...cov);
  lay.mi = ms.map((_, k) => cols.length + 1 + k); cols.push(...ms);
  lay.yi = cols.length + 1; cols.push(y);
  return { cols, lay };
}
function commonStart(id, input, options, moderated, vOf = null) {
  const q = plain(input) ? input : {}, o = plain(options) ? options : {};
  if (o.seed === undefined || o.seed === null) return refuse(id, 'seed_needed');
  if (!(Number.isInteger(o.seed) && o.seed >= 0 && o.seed < 2 ** 32)) return refuse(id, 'bad_seed');
  const B = o.B === undefined ? 5000 : o.B, level = o.level === undefined ? 0.95 : o.level;
  if (!(Number.isInteger(B) && B >= 200 && B <= 100000)) return refuse(id, 'bad_b');
  if (!(typeof level === 'number' && level > 0.5 && level < 1)) return refuse(id, 'bad_level');
  const col = {};
  for (const k of moderated ? ['x', 'w', 'y'] : ['x', 'y']) { const v = numbers(q[k]); if (v.reason) return refuse(id, v.reason, { column: k }); col[k] = v.values; }
  const n = col.x.length;
  if (col.y.length !== n || (moderated && col.w.length !== n)) return refuse(id, 'lengths_differ');
  const M = readMed(q, id, n, moderated); if (M.ok === false) return M;
  const C = readCov(q, id, n); if (C.ok === false) return C;
  for (const [k, v] of [['x', col.x], ...(moderated ? [['w', col.w]] : []), ...M.names.map((nm, j) => [nm, M.cols[j]]), ...C.names.map((nm, j) => [nm, C.cov[j]])]) if (nearConstant(v)) return refuse(id, 'no_spread', { column: k.slice(0, 80) });
  if (nearConstant(col.y)) return refuse(id, 'no_spread', { column: 'y' });
  const v = vOf ? vOf(C.cov.length, M.cols.length) : 2 + (moderated ? 3 : 1) + C.cov.length + M.cols.length;
  if (n < v + 3) return refuse(id, 'too_few_rows');
  if (B * n * v * v / 2 > MAX_WORK) return refuse(id, 'too_large');
  return { o: { seed: o.seed, B, level }, col, M, C, n };
}
const summ = (est, j, level, B, seed, failed, value) => {
  const s = est.map(e => e[j]).sort((a, b) => a - b), lo = q7(s, (1 - level) / 2), hi = q7(s, (1 + level) / 2);
  return { estimate: value, interval: [lo, hi], excludesZero: lo > 0 || hi < 0, bootstrapSe: sdOf(s) };
};
function parallelMediation(dist, input, options) {
  const st = commonStart(PID, input, options, false); if (st.ok === false) return st;
  const { col, M, C, n, o } = st, K = M.cols.length;
  const fa = M.cols.map(m => olsPaths(dist, m, [col.x, ...C.cov])), fb = olsPaths(dist, col.y, [col.x, ...M.cols, ...C.cov]), fc = olsPaths(dist, col.y, [col.x, ...C.cov]);
  for (const f of [...fa, fc]) { if (f === null) return refuse(PID, 'no_spread'); if (f === 'perfect_fit') return refuse(PID, 'perfect_fit'); }
  for (const f of [fb]) { if (f === null) return refuse(PID, 'mediators_collinear'); if (f === 'perfect_fit') return refuse(PID, 'perfect_fit'); }
  const { cols, lay } = layout(col.x, undefined, M.cols, col.y, C.cov);
  const P = zcols(cols), point = indirectFrom(crossProducts(P.map(c => c.z), [...Array(n).keys()]), lay, [1, ...P.map(c => c.s)], []);
  if (!point) return refuse(PID, 'no_spread');
  const bt = bootRun(cols, lay, [], o, n, PID); if (bt.ok === false) return bt;
  const S = j => summ(bt.est, j, o.level, o.B, o.seed, bt.failed, point[j]);
  const contrasts = []; let j = K + 1;
  for (let a = 0; a < K; a++) for (let b = a + 1; b < K; b++) contrasts.push({ mediators: [M.names[a], M.names[b]], ...S(j++) });
  return { ok: true, analysis: PID, n, level: o.level, mediators: M.names, covariates: C.names,
    a: M.names.map((nm, k) => ({ mediator: nm, ...fa[k][0] })), b: M.names.map((nm, k) => ({ mediator: nm, ...fb[1 + k] })), direct: fb[0], total: fc[0],
    indirect: M.names.map((nm, k) => ({ mediator: nm, ...S(k) })), totalIndirect: S(K), contrasts,
    bootstrap: { B: o.B, seed: o.seed, failed: bt.failed }, warnings: ['mediator_not_randomised', ...(bt.failed ? ['bootstrap_resamples_left_out'] : [])] };
}
function moderatedMediation(dist, input, options) {
  const st = commonStart(MID, input, options, true); if (st.ok === false) return st;
  const { col, M, C, n, o } = st, ob = plain(options) ? options : {};
  let at;
  if (ob.at !== undefined) {
    if (!Array.isArray(ob.at) || ob.at.length < 1 || ob.at.length > 10 || !ob.at.every(v => typeof v === 'number' && Number.isFinite(v))) return refuse(MID, 'bad_at');
    at = ob.at.slice();
  } else { let mu = 0; for (const v of col.w) mu += v; mu /= n; let s = 0; for (const v of col.w) s += (v - mu) ** 2; s = Math.sqrt(s / (n - 1)); at = [mu - s, mu, mu + s]; }
  const xw = col.x.map((v, i) => v * col.w[i]);
  const fa = M.cols.map(m => olsPaths(dist, m, [col.x, col.w, xw, ...C.cov])), fb = olsPaths(dist, col.y, [col.x, ...M.cols, ...C.cov]);
  for (const f of fa) { if (f === null) return refuse(MID, 'no_spread'); if (f === 'perfect_fit') return refuse(MID, 'perfect_fit'); }
  if (fb === null) return refuse(MID, 'mediators_collinear'); if (fb === 'perfect_fit') return refuse(MID, 'perfect_fit');
  const { cols, lay } = layout(col.x, col.w, M.cols, col.y, C.cov);
  const P = zcols(cols), point = indirectFrom(crossProducts(P.map(c => c.z), [...Array(n).keys()]), lay, [1, ...P.map(c => c.s)], at);
  if (!point) return refuse(MID, 'no_spread');
  const bt = bootRun(cols, lay, at, o, n, MID); if (bt.ok === false) return bt;
  const S = j => summ(bt.est, j, o.level, o.B, o.seed, bt.failed, point[j]), per = 1 + at.length;
  return { ok: true, analysis: MID, n, level: o.level, mediators: M.names, covariates: C.names, at,
    a: M.names.map((nm, k) => ({ mediator: nm, x: fa[k][0], w: fa[k][1], xw: fa[k][2] })), b: M.names.map((nm, k) => ({ mediator: nm, ...fb[1 + k] })), direct: fb[0],
    index: M.names.map((nm, k) => ({ mediator: nm, ...S(k * per) })),
    conditional: M.names.map((nm, k) => ({ mediator: nm, effects: at.map((w, j) => ({ w, ...S(k * per + 1 + j) })) })),
    bootstrap: { B: o.B, seed: o.seed, failed: bt.failed }, warnings: ['mediator_not_randomised', ...(bt.failed ? ['bootstrap_resamples_left_out'] : [])] };
}
const sdOf = a => { let m = 0; for (const v of a) m += v; m /= a.length; let s = 0; for (const v of a) s += (v - m) ** 2; return Math.sqrt(s / (a.length - 1)); };

// ---- Serial mediation and second-stage moderated mediation (batch 24b, 9 Dec 2026; catalogue row 8.23).
// Clean-room, from Hayes (2013) Introduction to Mediation, Moderation, and Conditional Process Analysis, section 5.4 (two
// mediators in serial, PROCESS model 6: specific indirect effects a1 b1, a2 b2, a1 d21 b2, total indirect, pairwise contrasts)
// and ch. 12 (second-stage moderation, model 14), and Hayes (2015) Multivar Behav Res 50:1-22 (index of moderated mediation);
// formulas only.
//   Serial (id mediation_serial): M1 = i + a1 X + C g + e; M2 = i + a2 X + d21 M1 + C g + e; Y = i + c' X + b1 M1 + b2 M2 + C g + e;
//   Y = i + c X + C g + e (total). Indirect X->M1->Y a1 b1, X->M2->Y a2 b2, X->M1->M2->Y a1 d21 b2; total indirect their sum
//   (= c - c'); contrasts (1-2, 1-3, 2-3) as the differences. m: exactly two mediators in causal order (a list of two columns,
//   named m1, m2, or an object of two; a whole-number name is refused, mediator_order_unclear, as JavaScript reorders such keys).
//   Second-stage moderated (id moderated_mediation_second): M_k = i + a_k X + C g + e (k = 1..K, 1 to 10);
//   Y = i + c' X + sum_k b_k M_k + b_w W + sum_k b3_k (M_k - mean M_k)(W - mean W) + C g + e (W moderates the M to Y path). The
//   product is formed from mean-centred M and W (an exact reparametrisation: b3, the index and the conditional effects equal
//   those of the raw product, and stay stable when W or M have a large mean). Index of moderated mediation a_k b3_k; conditional
//   indirect effect at W = w: a_k (b_k + b3_k (w - mean W)), at `at` (default mean - SD, mean, mean + SD of W). Reported paths:
//   b_k at the mean of W (mAtMeanW), b3_k (mw), W at the means of the mediators (wAtMeanM), c' (direct; unconditional).
//   Inference: seeded percentile bootstrap of whole rows as above; centring means are the full-data means in every resample.
// Refusals as mediation_parallel and moderated_mediation; serial: mediators_needed (not exactly two), mediator_order_unclear.
// Work caps as above: B x rows x columns^2 / 2 at most 3e8 (columns 5 + covariates for serial, 4 + covariates + 2K second stage).
const SID = 'mediation_serial', QID = 'moderated_mediation_second';
// serial: layout { xi, ci, mi: [m1, m2], yi }
function serialFrom(S, lay, sc) {
  const base = [0, lay.xi, ...lay.ci], [m1, m2] = lay.mi, y = lay.yi, r = (c, t, p) => c * sc[t] / sc[p];
  const f1 = regS(S, base, m1), f2 = regS(S, [...base, m1], m2), fy = regS(S, [...base, m1, m2], y);
  if (!f1 || !f2 || !fy) return null;
  const a1 = r(f1[1], m1, lay.xi), a2 = r(f2[1], m2, lay.xi), d21 = r(f2[base.length], m2, m1), b1 = r(fy[base.length], y, m1), b2 = r(fy[base.length + 1], y, m2);
  const i1 = a1 * b1, i2 = a2 * b2, i3 = a1 * d21 * b2;
  return [i1, i2, i3, i1 + i2 + i3, i1 - i2, i1 - i3, i2 - i3];
}
// second stage: layout { xi, wi, ci, mi: [..], pi: [..], yi }; at in the units of W, wbar its full-data mean
function secondFrom(S, lay, sc, at, wbar) {
  const base = [0, lay.xi, ...lay.ci], K = lay.mi.length, out = [], r = (c, t, p) => c * sc[t] / sc[p];
  const fy = regS(S, [0, lay.xi, lay.wi, ...lay.ci, ...lay.mi, ...lay.pi], lay.yi); if (!fy) return null;
  const o0 = 3 + lay.ci.length;
  for (let k = 0; k < K; k++) {
    const fa = regS(S, base, lay.mi[k]); if (!fa) return null;
    const a = r(fa[1], lay.mi[k], lay.xi), b = r(fy[o0 + k], lay.yi, lay.mi[k]), b3 = r(fy[o0 + K + k], lay.yi, lay.pi[k]);
    out.push(a * b3, ...at.map(w => a * (b + b3 * (w - wbar))));
  }
  return out;
}
function layoutSerial(x, ms, y, cov) {
  const cols = [x, ...cov, ...ms, y], lay = { xi: 1, ci: cov.map((_, j) => 2 + j) };
  lay.mi = ms.map((_, k) => 2 + cov.length + k); lay.yi = cols.length;
  return { cols, lay };
}
function layoutSecond(x, w, ms, y, cov) {
  const mean = c => { let s = 0; for (const v of c) s += v; return s / c.length; }, wbar = mean(w);
  const pcs = ms.map(m => { const mb = mean(m); return m.map((v, i) => (v - mb) * (w[i] - wbar)); });
  const cols = [x, w, ...cov, ...ms, ...pcs, y], K = ms.length, lay = { xi: 1, wi: 2, ci: cov.map((_, j) => 3 + j) };
  lay.mi = ms.map((_, k) => 3 + cov.length + k); lay.pi = ms.map((_, k) => 3 + cov.length + K + k); lay.yi = cols.length;
  return { cols, lay, wbar, pcs };
}
function bootGeneric(cols, fn, o, n, id) {
  const P = zcols(cols), Zc = P.map(c => c.z), sc = [1, ...P.map(c => c.s)];
  const rng = makeRng(o.seed), rows = new Array(n), est = [];
  let failed = 0;
  for (let r = 0; r < o.B; r++) {
    for (let i = 0; i < n; i++) rows[i] = rng.below(n);
    const e = fn(crossProducts(Zc, rows), sc);
    if (e) est.push(e); else failed++;
  }
  if (failed > 0.01 * o.B) return refuse(id, 'bootstrap_failed', { failed });
  return { est, failed };
}
// for checking: the serial or second-stage bootstrap quantities for given lists of row indexes (not at the front door)
export function bootMediationMore(kind, { x, w, m, y, covariates = [] }, indexLists, at = []) {
  const L = kind === 'serial' ? layoutSerial(x, m, y, covariates) : layoutSecond(x, w, m, y, covariates);
  const P = zcols(L.cols), sc = [1, ...P.map(c => c.s)], Z = P.map(c => c.z);
  return indexLists.map(rows => (kind === 'serial' ? serialFrom(crossProducts(Z, rows), L.lay, sc) : secondFrom(crossProducts(Z, rows), L.lay, sc, at, L.wbar)));
}
const isIndexName = k => /^(0|[1-9][0-9]*)$/.test(k);
function serialMediation(dist, input, options) {
  const q = plain(input) ? input : {};
  if (plain(q.m) && Object.keys(q.m).some(isIndexName)) return refuse(SID, 'mediator_order_unclear');
  const st = commonStart(SID, input, options, false, (c, k) => 2 + 1 + c + k); if (st.ok === false) return st;
  const { col, M, C, n, o } = st;
  if (M.cols.length !== 2) return refuse(SID, 'mediators_needed');
  const [m1, m2] = M.cols;
  const f1 = olsPaths(dist, m1, [col.x, ...C.cov]), f2 = olsPaths(dist, m2, [col.x, m1, ...C.cov]);
  const fy = olsPaths(dist, col.y, [col.x, m1, m2, ...C.cov]), fc = olsPaths(dist, col.y, [col.x, ...C.cov]);
  for (const f of [f1, fc]) { if (f === null) return refuse(SID, 'no_spread'); if (f === 'perfect_fit') return refuse(SID, 'perfect_fit'); }
  // M2 on [X, M1, covariates] fitting exactly means the second mediator is a linear combination of the first, X and the covariates: the outcome model's design is singular, so the cause is collinear mediators (STATS-DECISIONS 10 Dec 2026, batch 24b), not a perfect fit of the outcome
  if (f2 === null || f2 === 'perfect_fit') return refuse(SID, 'mediators_collinear');
  if (fy === null) return refuse(SID, 'mediators_collinear'); if (fy === 'perfect_fit') return refuse(SID, 'perfect_fit');
  const { cols, lay } = layoutSerial(col.x, M.cols, col.y, C.cov);
  const P = zcols(cols), point = serialFrom(crossProducts(P.map(c => c.z), [...Array(n).keys()]), lay, [1, ...P.map(c => c.s)]);
  if (!point) return refuse(SID, 'no_spread');
  const bt = bootGeneric(cols, (S, sc) => serialFrom(S, lay, sc), o, n, SID); if (bt.ok === false) return bt;
  const S = j => summ(bt.est, j, o.level, o.B, o.seed, bt.failed, point[j]), [n1, n2] = M.names;
  return { ok: true, analysis: SID, n, level: o.level, mediators: M.names, covariates: C.names,
    paths: { a1: f1[0], a2: f2[0], d21: f2[1], b1: fy[1], b2: fy[2] }, direct: fy[0], total: fc[0],
    indirect: [{ path: [n1], ...S(0) }, { path: [n2], ...S(1) }, { path: [n1, n2], ...S(2) }], totalIndirect: S(3),
    contrasts: [{ paths: [[n1], [n2]], ...S(4) }, { paths: [[n1], [n1, n2]], ...S(5) }, { paths: [[n2], [n1, n2]], ...S(6) }],
    bootstrap: { B: o.B, seed: o.seed, failed: bt.failed }, warnings: ['mediator_not_randomised', ...(bt.failed ? ['bootstrap_resamples_left_out'] : [])] };
}
function secondStageMediation(dist, input, options) {
  const st = commonStart(QID, input, options, true, (c, k) => 2 + 2 + c + 2 * k); if (st.ok === false) return st;
  const { col, M, C, n, o } = st, ob = plain(options) ? options : {};
  const { cols, lay, wbar, pcs } = layoutSecond(col.x, col.w, M.cols, col.y, C.cov);
  let at;
  if (ob.at !== undefined) {
    if (!Array.isArray(ob.at) || ob.at.length < 1 || ob.at.length > 10 || !ob.at.every(v => typeof v === 'number' && Number.isFinite(v))) return refuse(QID, 'bad_at');
    at = ob.at.slice();
  } else { let s = 0; for (const v of col.w) s += (v - wbar) ** 2; s = Math.sqrt(s / (n - 1)); at = [wbar - s, wbar, wbar + s]; }
  const K = M.cols.length;
  const fa = M.cols.map(m => olsPaths(dist, m, [col.x, ...C.cov])), fy = olsPaths(dist, col.y, [col.x, col.w, ...M.cols, ...pcs, ...C.cov]);
  for (const f of fa) { if (f === null) return refuse(QID, 'no_spread'); if (f === 'perfect_fit') return refuse(QID, 'perfect_fit'); }
  if (fy === null) return refuse(QID, 'mediators_collinear'); if (fy === 'perfect_fit') return refuse(QID, 'perfect_fit');
  const P = zcols(cols), point = secondFrom(crossProducts(P.map(c => c.z), [...Array(n).keys()]), lay, [1, ...P.map(c => c.s)], at, wbar);
  if (!point) return refuse(QID, 'no_spread');
  const bt = bootGeneric(cols, (S, sc) => secondFrom(S, lay, sc, at, wbar), o, n, QID); if (bt.ok === false) return bt;
  const S = j => summ(bt.est, j, o.level, o.B, o.seed, bt.failed, point[j]), per = 1 + at.length;
  return { ok: true, analysis: QID, n, level: o.level, mediators: M.names, covariates: C.names, at, meanW: wbar,
    a: M.names.map((nm, k) => ({ mediator: nm, ...fa[k][0] })),
    b: M.names.map((nm, k) => ({ mediator: nm, mAtMeanW: fy[2 + k], mw: fy[2 + K + k] })), wAtMeanM: fy[1], direct: fy[0],
    index: M.names.map((nm, k) => ({ mediator: nm, ...S(k * per) })),
    conditional: M.names.map((nm, k) => ({ mediator: nm, effects: at.map((w, j) => ({ w, ...S(k * per + 1 + j) })) })),
    bootstrap: { B: o.B, seed: o.seed, failed: bt.failed }, warnings: ['mediator_not_randomised', ...(bt.failed ? ['bootstrap_resamples_left_out'] : [])] };
}
