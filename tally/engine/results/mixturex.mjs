// Tally engine, results: the rest of catalogue row 3.14 (statistics batch 18, 9 Dec 2026): extreme vertices designs for
// constrained mixtures, mixture-process variable designs and their crossed models, the response trace of a fitted mixture
// model, and dynamic Taguchi designs (signal-to-noise ratios of a dynamic characteristic).
// MIT, Copyright (c) 2026 Daniel Brady. Clean-room, from the formulas only: McLean and Anderson (1966) Technometrics 8:447
// (extreme vertices: two-level combinations of q - 1 bounds, the last component by difference; centroids of the faces);
// Piepel (1983) J Qual Technol 15:163 (implied bounds; the response trace direction of equal steps); Cox (1971) Biometrika
// 58:155 (the Cox direction); Cornell (2002) Experiments with Mixtures, 3rd ed., ch. 4 (constrained regions, the flare
// example), ch. 5 (response traces) and ch. 7 (mixture components crossed with process variables); Taguchi, Chowdhury and
// Wu (2005) Taguchi's Quality Engineering Handbook, ch. 5 (dynamic characteristics: zero-point proportional and reference-
// point equations, S_beta, V_e and the SN ratio 10 log10[(S_beta - V_e) / r] / V_e); Wu and Hamada (2009) Experiments, 2nd
// ed., the chapter on signal-response systems (the plain ratio beta^2 / sigma^2). No code from mixexp, qualityTools or any package.
//
// extreme_vertices_design(input): { lower, upper (one bound per component, 0 <= lower < upper <= 1; 2 to 12 components),
//   names, faceCentroids (0 to q - 2: add the centroid of every face up to this dimension; default 0, none),
//   overallCentroid (default true) }. Bounds are first tightened to the implied bounds (Piepel 1983):
//   L'_i = max(L_i, 1 - sum_{j != i} U_j), U'_i = min(U_i, 1 - sum_{j != i} L_j). Vertices: every component in turn left free,
//   the others at L' or U', the free one 1 - their sum, kept when within its own bounds (to 1e-9); duplicates dropped.
//   A face of dimension d is the set of vertices sharing q - 1 - d tight bounds of different components whose span has
//   dimension d; its centroid is the mean of its vertices; the overall centroid is the mean of all vertices. A point or bound
//   within 1e-15 of a 12-decimal value is returned as that value (1 - 0.945 as 0.055, not 0.05499999999999999).
//   Refused: a bound range that is zero up to rounding (zerotest.mjs REL_TIE), lower bounds summing to 1 or more, upper
//   bounds summing to 1 or less (to 1e-9).
//   -> points ({ type: 'vertex' | 'face_centroid' | 'overall_centroid', dimension, proportions }), proportions (rows), runs,
//      vertices, faces (count per dimension), impliedLower, impliedUpper.
// mixture_process_design(input): { mixture: { name: proportions } (the blends, each row summing to 1), process: { name:
//   levels } (1 to 6 process variables, 2 to 10 levels each) } -> every blend crossed with every process combination
//   (the process settings vary fastest): { mixture, process } columns, runs.
// mixture_process_fit(input, options): { x: { name: proportions }, z: { name: process settings }, y }; options mixtureModel
//   'linear' | 'quadratic' (default) | 'special_cubic', processModel 'main' (default) | 'interaction', level. Every Scheffe
//   term times every process term (1, z_k and, for 'interaction', z_k z_l) with no intercept (Cornell 2002, sec. 7.2);
//   OLS; ANOVA about the mean (model df p - 1), lack of fit against pure error when runs repeat.
// mixture_response_trace(input, options): { x, y } as mixture_fit; options model (as mixture_fit, default quadratic),
//   direction 'cox' (default) | 'piepel', reference (one proportion per component, summing to 1; default the mean of the
//   distinct blends), points (3 to 201, default 21). Along the Cox direction x_i = s_i + D, x_j = s_j - D s_j / (1 - s_i);
//   along Piepel's x_j = s_j - D / (q - 1). D runs over the values that keep every component within the smallest and
//   largest proportion it has in the data. -> traces: one per component, { component, deviation[], blends[], predicted[] }
//   (null with a reason when the range is empty), reference and referenceSource ('given' | 'mean_of_distinct_blends'),
//   and the fitted coefficients.
// dynamic_taguchi(input, options): { factors: { name: setting of each run } (numbers or strings; categories), signal:
//   [signal level of each response column], y: one list of responses per run (one per signal column) }; options model
//   'zero_point' (default; y = beta M) | 'linear_equation' (Taguchi's linear equation, y - y_bar = beta (M - M_bar)).
//   The reference-point proportional equation (centred on a reference signal M_s and its mean response y_s) is not built.
//   Per run (r responses): zero point: r_M = sum M^2, S_beta = (sum M y)^2 / r_M, S_e = sum y^2 - S_beta, df r - 1;
//   linear equation: r_M = sum (M - M_bar)^2, S_beta = (sum (M - M_bar)(y - y_bar))^2 / r_M, S_e = sum (y - y_bar)^2 - S_beta,
//   df r - 2. beta = sqrt(S_beta / r_M) with the sign of the cross product, V_e = S_e / df, SN = 10 log10[((S_beta - V_e) /
//   r_M) / V_e] (Taguchi), sensitivity S = 10 log10[(S_beta - V_e) / r_M], snPlain = 10 log10(beta^2 / V_e). An error that is
//   only rounding (rssIsZero) gives SN null (reason no_error_variation); S_beta <= V_e gives SN and S null.
//   Response tables: for each factor, the mean SN, beta and S at each level, the range (delta) and its rank.
//   Signal levels that differ only by rounding (nearTies) are refused. At most 50 levels per factor (too_many_levels).
// Work caps (code review, fix round 1): the fits refuse more than 150 terms (too_many_terms) or n p^2 above 3e8
// (too_much_work) before the model matrix is built; the crossing counts its runs before building them.
import { refuse, plain, isList, fin, sum } from './sbkit.mjs';
import { isConstant, ssIsZero, rssIsZero, nearTies, REL_TIE } from './zerotest.mjs';
import { ols, fRow, pureError, intIn, namesOk, numericColumns } from './doekit.mjs';

const TOL = 1e-9, MAX_POINTS = 5000, MAX_SUBSETS = 2e6, MAX_TERMS = 150, MAX_WORK = 3e8, MAX_LEVELS = 50;
// a proportion within 1e-15 of a 12-decimal value is set to it (the nearest double), so a point made by subtraction is the
// decimal it stands for; other values (1/3 in a centroid) are kept, so every point still sums to 1
const snap = v => { const r = Math.round(v * 1e12) / 1e12 + 0; return Math.abs(v - r) <= 1e-15 ? r : v; };

function scheffe(q, names, model) {
  const t = names.map((n, i) => ({ name: n, f: r => r[i] }));
  if (model === 'linear') return t;
  for (let i = 0; i < q; i++) for (let j = i + 1; j < q; j++) t.push({ name: names[i] + ':' + names[j], f: r => r[i] * r[j] });
  if (model === 'cubic') for (let i = 0; i < q; i++) for (let j = i + 1; j < q; j++) t.push({ name: names[i] + ':' + names[j] + ':(' + names[i] + '-' + names[j] + ')', f: r => r[i] * r[j] * (r[i] - r[j]) });
  if (model === 'special_cubic' || model === 'cubic') for (let i = 0; i < q; i++) for (let j = i + 1; j < q; j++) for (let k = j + 1; k < q; k++)
    t.push({ name: names[i] + ':' + names[j] + ':' + names[k], f: r => r[i] * r[j] * r[k] });
  return t;
}
// rank of a set of vectors (rows) by Gaussian elimination with tolerance
function rank(rows) {
  const A = rows.map(r => r.slice()); let rk = 0;
  const m = A.length ? A[0].length : 0;
  for (let c = 0; c < m && rk < A.length; c++) {
    let p = rk; for (let r = rk + 1; r < A.length; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
    if (!(Math.abs(A[p][c]) > 1e-9)) continue;
    [A[rk], A[p]] = [A[p], A[rk]];
    for (let r = rk + 1; r < A.length; r++) { const f = A[r][c] / A[rk][c]; for (let k = c; k < m; k++) A[r][k] -= f * A[rk][k]; }
    rk++;
  }
  return rk;
}
const lexCmp = (a, b) => { for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] - b[i]; return 0; };
// proportions { name: list } -> { names, rows } or a refusal reason
function blends(rec, field) {
  const C = numericColumns(rec, field, 12);
  if (C.reason) return C;
  if (C.names.length < 2) return { reason: 'too_few_components', column: field };
  if (C.n < 1) return { reason: 'values_missing', column: field };
  const rows = Array.from({ length: C.n }, (_, i) => C.cols.map(c => c[i]));
  if (rows.some(r => r.some(v => v < -1e-9) || Math.abs(sum(r) - 1) > 1e-6)) return { reason: 'rows_not_proportions', column: field };
  return { names: C.names, rows };
}

export function createMixtureX({ dist }) {
  function extremeVertices(input) {
    const ID = 'extreme_vertices_design', q0 = plain(input) ? input : {};
    if (!isList(q0.lower) || !isList(q0.upper)) return refuse(ID, 'bounds_needed');
    const L0 = Array.from(q0.lower), U0 = Array.from(q0.upper), q = L0.length;
    if (q < 2 || q > 12 || U0.length !== q) return refuse(ID, 'bad_bounds');
    if (L0.some(v => !fin(v) || v < 0 || v > 1) || U0.some(v => !fin(v) || v < 0 || v > 1)) return refuse(ID, 'bad_bounds');
    for (let i = 0; i < q; i++) {
      if (!(U0[i] > L0[i])) return refuse(ID, 'upper_not_above_lower', { component: i });
      if (nearTies([L0[i], U0[i]]) || !(U0[i] - L0[i] > REL_TIE)) return refuse(ID, 'bound_range_zero', { component: i });
    }
    if (!(1 - sum(L0) > TOL)) return refuse(ID, 'lower_bounds_sum_to_one_or_more');
    if (!(sum(U0) - 1 > TOL)) return refuse(ID, 'upper_bounds_sum_to_one_or_less');
    const names = namesOk(q0.names, q, 'x');
    if (!names) return refuse(ID, 'bad_names');
    const fc = intIn(q0.faceCentroids, 0, q - 2, 0);
    if (fc === null) return refuse(ID, 'bad_face_centroids');
    if (q0.overallCentroid !== undefined && typeof q0.overallCentroid !== 'boolean') return refuse(ID, 'bad_overall_centroid');
    const overall = q0.overallCentroid !== false;
    const sL = sum(L0), sU = sum(U0);
    const L = L0.map((l, i) => Math.max(l, 1 - (sU - U0[i]))), U = U0.map((u, i) => Math.min(u, 1 - (sL - L0[i])));
    // vertices
    const seen = new Map();
    for (let free = 0; free < q; free++) {
      const others = [...Array(q).keys()].filter(i => i !== free);
      for (let mask = 0; mask < 2 ** (q - 1); mask++) {
        const v = new Array(q);
        others.forEach((i, b) => { v[i] = (mask >> b) & 1 ? U[i] : L[i]; });
        let s = 0; for (const i of others) s += v[i];
        let x = 1 - s;
        if (x < L[free] - TOL || x > U[free] + TOL) continue;
        if (Math.abs(x - L[free]) <= TOL) x = L[free]; else if (Math.abs(x - U[free]) <= TOL) x = U[free];
        v[free] = x;
        const key = v.map(t => Math.round(t / TOL)).join(',');
        if (!seen.has(key)) seen.set(key, v);
      }
    }
    const V = [...seen.values()].sort(lexCmp);
    if (V.length > MAX_POINTS) return refuse(ID, 'too_many_points', { max: MAX_POINTS });
    // tight bounds of each vertex: code 2i (lower) or 2i + 1 (upper)
    const tight = V.map(v => { const t = []; for (let i = 0; i < q; i++) { if (Math.abs(v[i] - L[i]) <= TOL) t.push(2 * i); else if (Math.abs(v[i] - U[i]) <= TOL) t.push(2 * i + 1); } return t; });
    const faces = { 0: V.length }, centroids = [];
    for (let d = 1; d <= q - 2; d++) {
      const size = q - 1 - d, groups = new Map();
      let work = 0;
      for (let vi = 0; vi < V.length; vi++) {
        const t = tight[vi];
        if (t.length < size) continue;
        const rec = (start, cur) => {
          if (++work > MAX_SUBSETS) return;
          if (cur.length === size) { const key = cur.join(','); if (!groups.has(key)) groups.set(key, []); groups.get(key).push(vi); return; }
          for (let a = start; a < t.length; a++) rec(a + 1, [...cur, t[a]]);
        };
        rec(0, []);
        if (work > MAX_SUBSETS) return refuse(ID, 'too_many_faces');
      }
      const found = new Map();
      for (const vs of groups.values()) {
        if (vs.length < d + 1) continue;
        const key = vs.join(',');
        if (found.has(key)) continue;
        if (rank(vs.slice(1).map(j => V[j].map((x, i) => x - V[vs[0]][i]))) !== d) continue;
        found.set(key, vs);
      }
      faces[d] = found.size;
      if (d <= fc) {
        const cs = [...found.values()].map(vs => V[0].map((_, i) => sum(vs.map(j => V[j][i])) / vs.length)).sort(lexCmp);
        for (const c of cs) centroids.push({ type: 'face_centroid', dimension: d, proportions: c });
      }
    }
    const points = [...V.map(v => ({ type: 'vertex', dimension: 0, proportions: v })), ...centroids];
    if (overall) points.push({ type: 'overall_centroid', dimension: q - 1, proportions: V[0].map((_, i) => sum(V.map(v => v[i])) / V.length) });
    // snapped (fix round 1): 1 - 0.945 gives 0.05499999999999999; the point is 0.055
    for (const pt of points) pt.proportions = pt.proportions.map(snap);
    if (points.length > MAX_POINTS) return refuse(ID, 'too_many_points', { max: MAX_POINTS });
    return { ok: true, analysis: ID, q, names, impliedLower: L.map(snap), impliedUpper: U.map(snap), vertices: V.length, faces, runs: points.length,
      points, proportions: points.map(p => p.proportions) };
  }

  function mixtureProcessDesign(input) {
    const ID = 'mixture_process_design', q0 = plain(input) ? input : {};
    const B = blends(q0.mixture, 'mixture');
    if (B.reason) return refuse(ID, B.reason, { column: B.column });
    if (!plain(q0.process)) return refuse(ID, 'process_missing');
    const pn = Object.keys(q0.process);
    if (pn.length < 1 || pn.length > 6) return refuse(ID, 'bad_process');
    const lv = [];
    for (const k of pn) {
      if (k === '__proto__' || k === '' || k.length > 100 || B.names.includes(k)) return refuse(ID, 'bad_name', { column: k });
      const v = q0.process[k];
      if (!isList(v)) return refuse(ID, 'values_missing', { column: k });
      const a = [...new Set(Array.from(v))];
      if (a.some(x => !fin(x) || Math.abs(x) > 1e6)) return refuse(ID, 'values_not_numbers', { column: k });
      if (a.length < 2 || a.length > 10) return refuse(ID, 'bad_levels', { column: k });
      if (nearTies(a)) return refuse(ID, 'levels_differ_only_by_rounding', { column: k });
      lv.push(a);
    }
    // counted before anything is built (code review, fix round 1)
    if (B.rows.length * lv.reduce((s, l) => s * l.length, 1) > 100000) return refuse(ID, 'too_many_runs', { max: 100000 });
    let combos = [[]]; for (const l of lv) combos = combos.flatMap(r => l.map(v => [...r, v]));
    const mix = Object.fromEntries(B.names.map(n => [n, []])), proc = Object.fromEntries(pn.map(n => [n, []]));
    for (const r of B.rows) for (const c of combos) { B.names.forEach((n, i) => mix[n].push(r[i])); pn.forEach((n, i) => proc[n].push(c[i])); }
    return { ok: true, analysis: ID, blends: B.rows.length, processCombinations: combos.length, runs: B.rows.length * combos.length, mixture: mix, process: proc };
  }

  function mixtureProcessFit(input, options = {}) {
    const ID = 'mixture_process_fit', q0 = plain(input) ? input : {}, o = plain(options) ? options : {};
    const mm = o.mixtureModel === undefined ? 'quadratic' : o.mixtureModel, pm = o.processModel === undefined ? 'main' : o.processModel;
    const level = o.level === undefined ? 0.95 : o.level;
    if (!['linear', 'quadratic', 'special_cubic'].includes(mm)) return refuse(ID, 'bad_mixture_model');
    if (!['main', 'interaction'].includes(pm)) return refuse(ID, 'bad_process_model');
    if (!(typeof level === 'number' && level > 0.5 && level < 1)) return refuse(ID, 'bad_level');
    const B = blends(q0.x, 'x');
    if (B.reason) return refuse(ID, B.reason, { column: B.column });
    const Z = numericColumns(q0.z, 'z', 6);
    if (Z.reason) return refuse(ID, Z.reason, { column: Z.column });
    if (Z.names.some(n => B.names.includes(n))) return refuse(ID, 'bad_name', { column: 'z' });
    if (Z.n !== B.rows.length) return refuse(ID, 'lengths_differ');
    for (let k = 0; k < Z.cols.length; k++) {
      const c = Z.cols[k], m = sum(c) / c.length; let s = 0; for (const v of c) s += (v - m) ** 2;
      // a process column is data, not a level list: near ties are kept (pure error groups rows to 1e-9)
      if (isConstant(c) || ssIsZero(s, c)) return refuse(ID, 'process_variable_constant', { column: Z.names[k] });
    }
    if (!isList(q0.y)) return refuse(ID, 'y_missing');
    const y = Array.from(q0.y);
    if (y.some(v => !fin(v) || Math.abs(v) > 1e75)) return refuse(ID, 'values_not_numbers', { column: 'y' });
    if (y.length !== B.rows.length) return refuse(ID, 'lengths_differ');
    if (y.length > 100000) return refuse(ID, 'too_many_rows', { max: 100000 });
    const q = B.names.length, mt = scheffe(q, B.names, mm);
    const zt = [{ name: '', f: () => 1 }, ...Z.names.map((n, k) => ({ name: n, f: i => Z.cols[k][i] }))];
    if (pm === 'interaction') for (let a = 0; a < Z.names.length; a++) for (let b = a + 1; b < Z.names.length; b++) zt.push({ name: Z.names[a] + ':' + Z.names[b], f: i => Z.cols[a][i] * Z.cols[b][i] });
    // work caps before X is built (code review, fix round 1): at most 150 terms, n p^2 at most 3e8
    if (mt.length * zt.length > MAX_TERMS) return refuse(ID, 'too_many_terms', { max: MAX_TERMS });
    if (y.length * (mt.length * zt.length) ** 2 > MAX_WORK) return refuse(ID, 'too_much_work');
    const terms = []; for (const t of zt) for (const m of mt) terms.push({ name: t.name ? m.name + '*' + t.name : m.name, f: i => m.f(B.rows[i]) * t.f(i) });
    const n = y.length, p = terms.length;
    if (n <= p) return refuse(ID, 'too_few_runs', { needed: p + 1 });
    const X = y.map((_, i) => terms.map(t => t.f(i)));
    const f = ols(X, y, terms.map(t => t.name), dist, level);
    if (!f) return refuse(ID, 'design_does_not_support_model');
    const ym = sum(y) / n; let sst = 0; for (const v of y) sst += (v - ym) ** 2;
    if (isConstant(y) || ssIsZero(sst, y)) return refuse(ID, 'y_constant');
    if (rssIsZero(f.rss, sst)) return refuse(ID, 'no_residual_variation');
    const anova = [fRow('model', sst - f.rss, p - 1, f.sigma2, f.df, dist), { source: 'residual', df: f.df, ss: f.rss, ms: f.sigma2 }];
    const pe = pureError(X, y);
    if (pe.df > 0 && f.df - pe.df > 0) {
      const mpe = pe.ss / pe.df;
      anova.push(fRow('lack_of_fit', f.rss - pe.ss, f.df - pe.df, mpe, pe.df, dist), { source: 'pure_error', df: pe.df, ss: pe.ss, ms: mpe });
    }
    anova.push({ source: 'total', df: n - 1, ss: sst });
    return { ok: true, analysis: ID, mixtureModel: mm, processModel: pm, n, p, components: B.names, processVariables: Z.names, coefficients: f.table,
      anova, rSquared: 1 - f.rss / sst, adjRSquared: 1 - (f.rss / f.df) / (sst / (n - 1)), sigma: Math.sqrt(f.sigma2) };
  }

  function mixtureTrace(input, options = {}) {
    const ID = 'mixture_response_trace', q0 = plain(input) ? input : {}, o = plain(options) ? options : {};
    const model = o.model === undefined ? 'quadratic' : o.model, dir = o.direction === undefined ? 'cox' : o.direction;
    if (!['linear', 'quadratic', 'special_cubic', 'cubic'].includes(model)) return refuse(ID, 'bad_model');
    if (dir !== 'cox' && dir !== 'piepel') return refuse(ID, 'bad_direction');
    const npts = intIn(o.points, 3, 201, 21);
    if (npts === null) return refuse(ID, 'bad_points');
    const B = blends(q0.x, 'x');
    if (B.reason) return refuse(ID, B.reason, { column: B.column });
    if (!isList(q0.y)) return refuse(ID, 'y_missing');
    const y = Array.from(q0.y);
    if (y.some(v => !fin(v) || Math.abs(v) > 1e75)) return refuse(ID, 'values_not_numbers', { column: 'y' });
    if (y.length !== B.rows.length) return refuse(ID, 'lengths_differ');
    if (y.length > 100000) return refuse(ID, 'too_many_rows', { max: 100000 });
    const q = B.names.length, terms = scheffe(q, B.names, model), n = y.length, p = terms.length;
    if (p > MAX_TERMS) return refuse(ID, 'too_many_terms', { max: MAX_TERMS });
    if (n * p * p > MAX_WORK) return refuse(ID, 'too_much_work');
    if (n <= p) return refuse(ID, 'too_few_runs', { needed: p + 1 });
    const ym = sum(y) / n; let sst = 0; for (const v of y) sst += (v - ym) ** 2;
    if (isConstant(y) || ssIsZero(sst, y)) return refuse(ID, 'y_constant');
    const f = ols(B.rows.map(r => terms.map(t => t.f(r))), y, terms.map(t => t.name), dist);
    if (!f) return refuse(ID, 'design_does_not_support_model');
    const lo = new Array(q).fill(Infinity), hi = new Array(q).fill(-Infinity);
    for (const r of B.rows) for (let i = 0; i < q; i++) { if (r[i] < lo[i]) lo[i] = r[i]; if (r[i] > hi[i]) hi[i] = r[i]; }
    let s;
    const referenceSource = o.reference !== undefined ? 'given' : 'mean_of_distinct_blends';
    if (o.reference !== undefined) {
      if (!isList(o.reference) || o.reference.length !== q) return refuse(ID, 'bad_reference');
      s = Array.from(o.reference);
      if (s.some(v => !fin(v) || v < 0) || Math.abs(sum(s) - 1) > 1e-6) return refuse(ID, 'bad_reference');
      if (s.some((v, i) => v < lo[i] - TOL || v > hi[i] + TOL)) return refuse(ID, 'reference_outside_region');
    } else {
      const d = new Map(); for (const r of B.rows) d.set(r.map(v => Math.round(v * 1e9)).join(','), r);
      const D = [...d.values()]; s = B.names.map((_, i) => sum(D.map(r => r[i])) / D.length);
    }
    const predict = x => terms.reduce((a, t, j) => a + t.f(x) * f.coef[j], 0);
    const traces = B.names.map((nm, i) => {
      if (dir === 'cox' && !(1 - s[i] > TOL)) return { component: nm, deviation: null, blends: null, predicted: null, reason: 'reference_is_this_component' };
      // x_j(D) = s_j + D a_j: a_i = 1; Cox a_j = -s_j / (1 - s_i), Piepel a_j = -1 / (q - 1)
      const a = s.map((sj, j) => (j === i ? 1 : dir === 'cox' ? -sj / (1 - s[i]) : -1 / (q - 1)));
      let dmin = -Infinity, dmax = Infinity;
      for (let j = 0; j < q; j++) {
        if (a[j] === 0) continue;
        const b1 = (lo[j] - s[j]) / a[j], b2 = (hi[j] - s[j]) / a[j];
        dmin = Math.max(dmin, Math.min(b1, b2)); dmax = Math.min(dmax, Math.max(b1, b2));
      }
      if (!(dmax - dmin > TOL)) return { component: nm, deviation: null, blends: null, predicted: null, reason: 'no_range' };
      const dev = Array.from({ length: npts }, (_, k) => dmin + (dmax - dmin) * k / (npts - 1));
      const bl = dev.map(D => s.map((sj, j) => sj + D * a[j]));
      return { component: nm, deviation: dev, blends: bl, predicted: bl.map(predict) };
    });
    return { ok: true, analysis: ID, model, direction: dir, reference: s, referenceSource, components: B.names, coefficients: f.table, traces };
  }

  function dynamicTaguchi(input, options = {}) {
    const ID = 'dynamic_taguchi', q0 = plain(input) ? input : {}, o = plain(options) ? options : {};
    const model = o.model === undefined ? 'zero_point' : o.model;
    if (model !== 'zero_point' && model !== 'linear_equation') return refuse(ID, 'bad_model');
    if (!isList(q0.signal)) return refuse(ID, 'signal_missing');
    const M = Array.from(q0.signal), r = M.length;
    if (M.some(v => !fin(v) || Math.abs(v) > 1e15)) return refuse(ID, 'values_not_numbers', { column: 'signal' });
    if (new Set(M).size < 2) return refuse(ID, 'signal_needs_two_levels');
    if (nearTies(M)) return refuse(ID, 'levels_differ_only_by_rounding', { column: 'signal' });
    const df = model === 'zero_point' ? r - 1 : r - 2;
    if (df < 1) return refuse(ID, 'too_few_responses_per_run', { min: model === 'zero_point' ? 2 : 3 });
    if (!plain(q0.factors)) return refuse(ID, 'factors_missing');
    const fn = Object.keys(q0.factors);
    if (!fn.length || fn.length > 50) return refuse(ID, 'bad_factors');
    if (!isList(q0.y) || !q0.y.length) return refuse(ID, 'y_needs_one_list_per_run');
    const Y = Array.from(q0.y, a => (isList(a) ? Array.from(a) : null)), n = Y.length;
    if (Y.some(a => a === null || a.length !== r)) return refuse(ID, 'y_needs_one_list_per_run');
    if (Y.some(a => a.some(v => !fin(v) || Math.abs(v) > 1e75))) return refuse(ID, 'values_not_numbers', { column: 'y' });
    if (n * r > 200000) return refuse(ID, 'too_many_values', { max: 200000 });
    const facs = [];
    for (const k of fn) {
      if (k === '__proto__' || k === '' || k.length > 100) return refuse(ID, 'bad_name', { column: 'factors' });
      const v = q0.factors[k];
      if (!isList(v) || v.length !== n) return refuse(ID, 'lengths_differ', { column: k });
      const col = Array.from(v), nums = col.every(x => fin(x)), strs = col.every(x => typeof x === 'string' && x.length <= 200);
      if (!nums && !strs) return refuse(ID, 'bad_levels', { column: k });
      if (nums && nearTies(col)) return refuse(ID, 'levels_differ_only_by_rounding', { column: k });
      const levels = nums ? [...new Set(col)].sort((a, b) => a - b) : [...new Set(col)];
      if (levels.length < 2) return refuse(ID, 'factor_has_one_level', { column: k });
      if (levels.length > MAX_LEVELS) return refuse(ID, 'too_many_levels', { column: k, max: MAX_LEVELS });
      const at = new Map(levels.map((l, i) => [l, i]));
      facs.push({ name: k, levels, idx: col.map(x => at.get(x)) });
    }
    const Mb = sum(M) / r, mc = model === 'zero_point' ? M : M.map(v => v - Mb), rM = sum(mc.map(v => v * v));
    const runs = Y.map(a => {
      const yb = sum(a) / r, yc = model === 'zero_point' ? a : a.map(v => v - yb);
      const L = sum(mc.map((m, j) => m * yc[j])), ST = sum(yc.map(v => v * v)), Sb = L * L / rM;
      const Se = Math.max(0, ST - Sb), beta = L / rM;
      const run = { beta, sBeta: Sb, sE: Se, vE: Se / df, sn: null, sensitivity: null, snPlain: null };
      // relative test (zerotest.mjs): an error that is only rounding (exactly proportional data) has none
      if (isConstant(yc) && yc[0] === 0) { run.reason = 'responses_all_zero'; return run; }
      if (rssIsZero(Se, ST)) { run.vE = 0; run.reason = 'no_error_variation'; return run; }
      if (beta !== 0) run.snPlain = 10 * Math.log10(beta * beta / run.vE);
      if (Sb > run.vE) { run.sensitivity = 10 * Math.log10((Sb - run.vE) / rM); run.sn = 10 * Math.log10((Sb - run.vE) / rM / run.vE); }
      else run.reason = 'beta_not_above_noise';
      return run;
    });
    const table = key => {
      if (runs.some(u => u[key] === null)) return null;
      const rows = facs.map(fa => {
        const tot = new Array(fa.levels.length).fill(0), cnt = new Array(fa.levels.length).fill(0);   // one pass over the runs
        runs.forEach((u, i) => { tot[fa.idx[i]] += u[key]; cnt[fa.idx[i]]++; });
        const means = tot.map((t, l) => t / cnt[l]);
        return { factor: fa.name, levels: fa.levels, means, delta: Math.max(...means) - Math.min(...means) };
      });
      const order = [...rows.keys()].sort((a, b) => rows[b].delta - rows[a].delta);
      order.forEach((ix, k) => { rows[ix].rank = k + 1; });
      return rows;
    };
    return { ok: true, analysis: ID, model, runs: n, responsesPerRun: r, errorDf: df, factors: fn, perRun: runs,
      responseTables: { sn: table('sn'), beta: table('beta'), sensitivity: table('sensitivity') } };
  }

  return { extremeVertices, mixtureProcessDesign, mixtureProcessFit, mixtureTrace, dynamicTaguchi };
}
