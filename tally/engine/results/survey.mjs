// Tally engine, results: survey estimation by Taylor linearisation (catalogue row 9.9): weighted mean, total and
// proportions with strata, clusters (PSUs) and a finite population correction, and the design effect.
// MIT, Copyright (c) 2026 Daniel Brady. Clean-room, from Wolter (2007) Introduction to Variance Estimation, 2nd ed.,
// ch. 6 (Taylor series: the linearised variable of a ratio), Cochran (1977) Sampling Techniques ch. 5 and 11 (stratified
// with-replacement first-stage variance sum_h (1 - f_h) n_h / (n_h - 1) sum_i (z_hi - zbar_h)^2) and Kish (1965) Survey
// Sampling section 8.2 (design effect).
//
// surveyEstimate({ y, weights, strata, clusters, fpc }, { estimate, lonely, level })
//   y: one value per respondent (numbers; for estimate 'proportion' any labels, each category's share is estimated).
//   weights: sampling weights above 0 (default 1 each). strata, clusters: labels per row (default one stratum; each row
//   its own PSU); a PSU is the pair (stratum, cluster), so cluster labels may repeat across strata. fpc: the population
//   number of PSUs in the row's stratum (the same within a stratum, at least the PSUs sampled there), giving f_h = n_h / N_h;
//   left out, f_h = 0 (with replacement).
//   estimate 'mean' (default; the ratio sum w y / sum w), 'total' (sum w y) or 'proportion'. Mean and proportions are
//   linearised: u = w (y - estimate) / sum w. Variance: the first-stage with-replacement formula above on the PSU sums of
//   w y (total) or u (mean). Strata with one PSU (lonely): 'adjust' (default; centred on the mean of all PSU sums, factor
//   1 in place of n/(n - 1), as R survey's 'adjust'), 'remove' (contributes 0) or 'refuse' (lonely_psu).
//   df = PSUs - strata (at least 1; else too_few_psus); interval estimate +- t(df) SE at level (default 0.95).
//   deff = design variance / (s_w^2 / n), against simple random sampling with replacement of the same n, with
//   s_w^2 = n / (n - 1) sum w (y - mean)^2 / sum w (for the total, times (sum w)^2). Also the sum of weights (the
//   estimated population size), n, PSUs, strata and the lonely strata.
// Work: up to 1,000,000 rows, 10,000 categories and categories x rows 2e7 (too_large). deff is null when y does not vary (deffReason 'y_does_not_vary').
// Reference: test/refs-sb14.json (make_refs_sb14.py: NumPy from the formulas, and samplics 0.6 TaylorEstimator, MIT).
// Domains, replicate weights and survey regression (statistics batch 23, 9 Dec 2026; Lohr (2022) Sampling: Design and
// Analysis 3rd ed. sections 9.2 and 14.1; Wolter (2007) ch. 3 and 4; Binder (1983) Int Stat Rev 51:279; Lumley (2010)
// Complex Surveys ch. 2 and 5; formulas only; reference test/refs-sb23.json):
//   domain (field): a label per row. Each domain's estimate uses the whole design: a row outside the domain stays in its
//   PSU with 0 in the linearised variable (never subset the rows, which loses PSUs and strata and understates the
//   variance); df stays the whole design's. Returned as domains [{ domain, n, sumWeights, ...the same fields }]; deff is
//   not given for a domain (deffReason 'not_for_domains').
//   replicates (field): R lists of n replicate weights (each >= 0, a replicate's weights summing above 0) with option
//   replicateType 'brr', 'fay' (option rho, 0 < rho < 1), 'jk1' or 'jkn' (field replicateStrata: one label per
//   replicate, the stratum whose PSU it drops; c_r = (n_h - 1) / n_h with n_h that stratum's replicates). Each estimate
//   is recomputed with every replicate's weights; variance about the full-sample estimate: brr (1 / R) sum (t_r - t)^2,
//   fay that over (1 - rho)^2, jk1 (R - 1) / R sum, jkn sum c_r (t_r - t)^2. df: option df, else R - 1 (jkn: R - strata
//   of the replicates). With replicates, strata, clusters and fpc are not taken (replicates_with_design); lonely is moot.
//   Work: replicates x rows x (categories x domains) <= 5e7 (too_large).
// surveyRegression({ y, x: { name: list }, weights, strata, clusters, fpc, replicates, replicateStrata }, { model,
//   lonely, level, replicateType, rho, df }) -> analysis 'survey_regression'. model 'linear' (default) or 'logistic' (y 0
//   or 1). beta solves the weighted score equations sum w_i x_i (y_i - mu_i) = 0 (an intercept is added; Newton from 0
//   for logistic, at most 50 steps). Taylor: V = A^-1 Vd A^-1, A = sum w_i v_i x_i x_i' (v = 1 linear, mu (1 - mu)
//   logistic), Vd the design variance (the with-replacement formula above, PSU sums of the vectors w_i x_i (y_i - mu_i)).
//   Replicates: beta refitted with each replicate's weights, V = factor x sum (b_r - b)(b_r - b)'. t tests and intervals
//   on design df - k + 1 (as R svyglm). Columns are centred and scaled to SD 1 inside (the answer is in the user's
//   units and carries over exactly under a change of units). Refusals: as surveyEstimate, and x_missing, (column reasons
//   with column), constant_column (column; constant up to rounding), collinear, y_not_0_or_1, y_constant, perfect_fit
//   (linear residuals zero up to rounding), separation, not_converged (with replicate when a replicate fit fails),
//   bad_model, too_few_psus (df <= 0), too_large (rows x columns^2 x (replicates + 1) above 2e8, logistic counted 8 times; or rows x (columns + 1) above 6e6).
// Refusals { ok: false, analysis: 'survey_estimate', reason }: y_missing, lengths_differ (field), missing_values (row),
// values_not_numbers (row), values_too_large (row), bad_weights (row), bad_label (field, row), bad_fpc (row),
// fpc_differs (stratum), fpc_too_small (stratum), too_few_rows, too_few_psus, lonely_psu (stratum),
// too_large, bad_estimate, bad_lonely, bad_level; batch 23: bad_domain (row), bad_replicates (replicate), replicates_with_design,
// bad_replicate_type, bad_rho, bad_replicate_strata, bad_df.
import { refuse, isList, plain, fin, MAX_SIZE } from './sbkit.mjs';
import { isConstant, REL_ZERO, nearConstant, rssIsZero, sumSquares } from './zerotest.mjs';
import { namedColumns, invert } from './regkit.mjs';
import { readLabels } from './gxestability.mjs';

const ID = 'survey_estimate';

// the design: Taylor (strata, PSUs, fpc) or replicate weights; { refusal } or { kind, df, designVar(zrow) | reps }
function readDesign(id, q, o, n) {
  const lonely = o.lonely ?? 'adjust';
  if (!['adjust', 'remove', 'refuse'].includes(lonely)) return { refusal: refuse(id, 'bad_lonely') };
  if (o.df !== undefined && !(Number.isInteger(o.df) && o.df >= 1 && o.df <= 1e7)) return { refusal: refuse(id, 'bad_df') };
  if (q.replicates !== undefined && q.replicates !== null) {
    for (const f of ['strata', 'clusters', 'fpc']) if (q[f] !== undefined && q[f] !== null) return { refusal: refuse(id, 'replicates_with_design', { field: f }) };
    const Rw = q.replicates;
    if (!isList(Rw) || Rw.length < 2 || Rw.length > 1000) return { refusal: refuse(id, 'bad_replicates') };
    const R = Rw.length, type = o.replicateType;
    if (!['brr', 'fay', 'jk1', 'jkn'].includes(type)) return { refusal: refuse(id, 'bad_replicate_type') };
    let rho = 0;
    if (type === 'fay') { rho = o.rho; if (!(fin(rho) && rho > 0 && rho < 1)) return { refusal: refuse(id, 'bad_rho') }; }
    else if (o.rho !== undefined) return { refusal: refuse(id, 'bad_rho') };
    if (R * n > 5e7) return { refusal: refuse(id, 'too_large') };
    const reps = [];
    for (let r = 0; r < R; r++) {
      const c = Rw[r]; if (!isList(c) || c.length !== n) return { refusal: refuse(id, 'bad_replicates', { replicate: r }) };
      const a = new Float64Array(n); let t = 0;
      for (let i = 0; i < n; i++) { const v = c[i]; if (!fin(v) || v < 0 || v > 1e15) return { refusal: refuse(id, 'bad_replicates', { replicate: r, row: i }) }; a[i] = v; t += v; }
      if (!(t > 0)) return { refusal: refuse(id, 'bad_replicates', { replicate: r }) };
      reps.push(a);
    }
    let factor, df;
    if (type === 'jkn') {
      if (!isList(q.replicateStrata) || q.replicateStrata.length !== R) return { refusal: refuse(id, 'bad_replicate_strata') };
      const L = readLabels(id, q.replicateStrata, R); if (!L.codes) return { refusal: refuse(id, 'bad_replicate_strata') };
      const cnt = new Float64Array(L.names.length); for (const c of L.codes) cnt[c]++;
      if (cnt.some(v => v < 2)) return { refusal: refuse(id, 'bad_replicate_strata') };
      factor = Float64Array.from(L.codes, c => (cnt[c] - 1) / cnt[c]); df = R - L.names.length;
    } else {
      if (q.replicateStrata !== undefined && q.replicateStrata !== null) return { refusal: refuse(id, 'bad_replicate_strata') };
      const f = type === 'brr' ? 1 / R : type === 'fay' ? 1 / (R * (1 - rho) ** 2) : (R - 1) / R;
      factor = new Float64Array(R).fill(f); df = R - 1;
    }
    if (o.df !== undefined) df = o.df;
    if (df < 1) return { refusal: refuse(id, 'too_few_psus') };
    return { kind: 'replicate', type, rho, reps, factor, df, R, lonely };
  }
  if (o.replicateType !== undefined || o.rho !== undefined) return { refusal: refuse(id, 'bad_replicate_type') };
  const S = isList(q.strata) ? readLabels(id, q.strata, n) : { codes: new Int32Array(n), names: ['all'] };
  if (!S.codes) return { refusal: { ...S, field: 'strata' } };
  const H = S.names.length;
  let psu, P;
  if (isList(q.clusters)) {
    const C = readLabels(id, q.clusters, n); if (!C.codes) return { refusal: { ...C, field: 'clusters' } };
    const map = new Map(); psu = new Int32Array(n);
    for (let i = 0; i < n; i++) { const key = S.codes[i] * C.names.length + C.codes[i]; let c = map.get(key); if (c === undefined) { c = map.size; map.set(key, c); } psu[i] = c; }
    P = map.size;
  } else { psu = Int32Array.from({ length: n }, (_, i) => i); P = n; }
  const psuStratum = new Int32Array(P), nh = new Float64Array(H);
  for (let i = 0; i < n; i++) psuStratum[psu[i]] = S.codes[i];
  for (let c = 0; c < P; c++) nh[psuStratum[c]]++;
  const fh = new Float64Array(H);
  if (isList(q.fpc)) {
    const Nh = new Float64Array(H).fill(NaN);
    for (let i = 0; i < n; i++) {
      const v = q.fpc[i], h = S.codes[i];
      if (!fin(v) || v <= 0 || v > 1e15) return { refusal: refuse(id, 'bad_fpc', { row: i }) };
      if (Number.isNaN(Nh[h])) Nh[h] = v; else if (Nh[h] !== v) return { refusal: refuse(id, 'fpc_differs', { stratum: S.names[h] }) };
    }
    for (let h = 0; h < H; h++) { if (Nh[h] < nh[h]) return { refusal: refuse(id, 'fpc_too_small', { stratum: S.names[h] }) }; fh[h] = nh[h] / Nh[h]; }
  }
  const lonelyStrata = [];
  for (let h = 0; h < H; h++) if (nh[h] === 1) lonelyStrata.push(S.names[h]);
  if (lonelyStrata.length && lonely === 'refuse') return { refusal: refuse(id, 'lonely_psu', { stratum: lonelyStrata[0] }) };
  if (P - H < 1) return { refusal: refuse(id, 'too_few_psus') };
  const df = o.df !== undefined ? o.df : P - H;
  // the design covariance of the totals of k per-row variables: zrow(i, out) fills out (length k)
  const designCov = (zrow, k) => {
    const z = new Float64Array(P * k), zs = new Float64Array(H * k), all = new Float64Array(k), tmp = new Float64Array(k);
    for (let i = 0; i < n; i++) { zrow(i, tmp); const o2 = psu[i] * k; for (let a = 0; a < k; a++) z[o2 + a] += tmp[a]; }
    for (let c = 0; c < P; c++) { const h = psuStratum[c]; for (let a = 0; a < k; a++) { zs[h * k + a] += z[c * k + a]; all[a] += z[c * k + a]; } }
    const V = Array.from({ length: k }, () => new Float64Array(k)), d = new Float64Array(k);
    for (let c = 0; c < P; c++) {
      const h = psuStratum[c], f = (1 - fh[h]) * (nh[h] > 1 ? nh[h] / (nh[h] - 1) : 1);
      for (let a = 0; a < k; a++) d[a] = nh[h] > 1 ? z[c * k + a] - zs[h * k + a] / nh[h] : (lonely === 'adjust' ? z[c * k + a] - all[a] / P : 0);
      for (let a = 0; a < k; a++) for (let b = 0; b < k; b++) V[a][b] += f * d[a] * d[b];
    }
    return V;
  };
  return { kind: 'taylor', df, P, H, lonelyStrata, lonely, designCov,
    designVar: zrow => designCov((i, out) => { out[0] = zrow(i); }, 1)[0][0] };
}

export function createSurvey({ dist }) {
  function surveyEstimate(input, options = {}) {
    const q = plain(input) ? input : {}, o = plain(options) ? options : {};
    const estimate = o.estimate ?? 'mean';
    if (!['mean', 'total', 'proportion'].includes(estimate)) return refuse(ID, 'bad_estimate');
    const lonely = o.lonely ?? 'adjust';
    if (!['adjust', 'remove', 'refuse'].includes(lonely)) return refuse(ID, 'bad_lonely');
    const level = o.level ?? 0.95;
    if (!fin(level) || level <= 0.5 || level >= 1) return refuse(ID, 'bad_level');
    const Y = q.y;
    if (!isList(Y)) return refuse(ID, 'y_missing');
    const n = Y.length;
    if (n > 1e6) return refuse(ID, 'too_large');
    if (n < 2) return refuse(ID, 'too_few_rows');
    for (const f of ['weights', 'strata', 'clusters', 'fpc', 'domain']) if (q[f] !== undefined && q[f] !== null && (!isList(q[f]) || q[f].length !== n)) return refuse(ID, 'lengths_differ', { field: f });
    // y: numbers, or labels for proportions
    let cats = null, codes = null;
    if (estimate === 'proportion') {
      const L = readLabels(ID, Y, n); if (!L.codes) return { ...L, field: 'y' };
      if (L.names.length > 1e4) return refuse(ID, 'too_large');
      cats = L.names; codes = L.codes;
    } else {
      for (let i = 0; i < n; i++) {
        const v = Y[i];
        if (v === null || v === undefined || (typeof v === 'number' && Number.isNaN(v))) return refuse(ID, 'missing_values', { row: i });
        if (!fin(v)) return refuse(ID, 'values_not_numbers', { row: i });
        if (Math.abs(v) > MAX_SIZE) return refuse(ID, 'values_too_large', { row: i });
      }
    }
    const w = new Float64Array(n).fill(1);
    if (isList(q.weights)) for (let i = 0; i < n; i++) { const v = q.weights[i]; if (!fin(v) || !(v > 0) || v > 1e15) return refuse(ID, 'bad_weights', { row: i }); w[i] = v; }
    let dom = null;
    if (isList(q.domain)) { const L = readLabels(ID, q.domain, n); if (!L.codes) return refuse(ID, 'bad_domain', { row: L.row }); if (L.names.length > 1e4) return refuse(ID, 'too_large'); dom = L; }
    const cd = (cats ? cats.length : 1) * (dom ? dom.names.length : 1);
    if (cats && cd * n > 2e7) return refuse(ID, 'too_large');
    if (q.replicates !== undefined && q.replicates !== null && isList(q.replicates) && q.replicates.length * n * cd > 5e7) return refuse(ID, 'too_large');
    const D = readDesign(ID, q, o, n);
    if (D.refusal) return D.refusal;
    const df = D.df;
    const t = dist.tInv(1 - (1 - level) / 2, df);
    // one estimate: yv(i) the value, inD(i) the domain indicator (all rows when null)
    const one = (yv, kind, inD) => {
      const I = inD || (() => true);
      let swy = 0, W = 0; for (let i = 0; i < n; i++) if (I(i)) { swy += w[i] * yv(i); W += w[i]; }
      const mean = swy / W;
      const est = kind === 'total' ? swy : mean;
      let v;
      if (D.kind === 'taylor') v = kind === 'total' ? D.designVar(i => (I(i) ? w[i] * yv(i) : 0)) : D.designVar(i => (I(i) ? w[i] * (yv(i) - mean) / W : 0));
      else {
        v = 0;
        for (let r = 0; r < D.R; r++) {
          const wr = D.reps[r]; let a = 0, b = 0; for (let i = 0; i < n; i++) if (I(i)) { a += wr[i] * yv(i); b += wr[i]; }
          if (kind !== 'total' && !(b > 0)) return null;
          v += D.factor[r] * ((kind === 'total' ? a : a / b) - est) ** 2;
        }
      }
      const se = Math.sqrt(v), out = { estimate: est, se, lower: est - t * se, upper: est + t * se };
      if (inD) return { ...out, deff: null, deffReason: 'not_for_domains' };
      let sw2 = 0, swq = 0; for (let i = 0; i < n; i++) { sw2 += w[i] * (yv(i) - mean) ** 2; swq += w[i] * yv(i) ** 2; }
      // relative test: decimal rounding of a constant y is not spread
      const flat = isConstant(Array.from({ length: n }, (_, i) => yv(i))) || !(sw2 > REL_ZERO * swq);
      const s2 = n / (n - 1) * sw2 / W, srs = kind === 'total' ? W * W * s2 / n : s2 / n;
      return { ...out, deff: flat ? null : v / srs, ...(flat ? { deffReason: 'y_does_not_vary' } : {}) };
    };
    const block = inD => {
      if (estimate === 'proportion') {
        const rows = cats.map((name, c) => { const r = one(i => (codes[i] === c ? 1 : 0), 'mean', inD); return r && { category: name, ...r }; });
        return rows.some(r => !r) ? null : { categories: rows };
      }
      return one(i => Y[i], estimate, inD);
    };
    let result;
    if (dom) {
      const domains = [];
      for (let d = 0; d < dom.names.length; d++) {
        const inD = i => dom.codes[i] === d;
        let nd = 0, Wd = 0; for (let i = 0; i < n; i++) if (dom.codes[i] === d) { nd++; Wd += w[i]; }
        const r = block(inD);
        if (!r) return refuse(ID, 'bad_replicates', { domain: dom.names[d] });   // a replicate gives the domain no weight
        domains.push({ domain: dom.names[d], n: nd, sumWeights: Wd, ...r });
      }
      result = { domains };
    } else {
      result = block(null);
      if (!result) return refuse(ID, 'bad_replicates');
    }
    let W = 0; for (const v of w) W += v;
    const common = { estimate, ...result, level, df, n, sumWeights: W };
    if (D.kind === 'replicate') return { ...common, variance: 'replicate', replicateType: D.type, ...(D.type === 'fay' ? { rho: D.rho } : {}), replicates: D.R,
      method: 'replicate weights (' + D.type + '); variance about the full-sample estimate; t on ' + df + ' df' + (dom ? '; domains estimated within the whole design' : '') };
    return { ...common, variance: 'taylor', psus: D.P, strata: D.H, lonelyStrata: D.lonelyStrata, lonely,
      method: 'Taylor linearisation; first-stage with-replacement variance; PSU = stratum and cluster; t on PSUs - strata df' + (dom ? '; domains estimated within the whole design' : '') };
  }

  // survey-weighted linear or logistic regression (batch 23)
  function surveyRegression(input, options = {}) {
    const q = plain(input) ? input : {}, o = plain(options) ? options : {};
    const model = o.model ?? 'linear';
    if (!['linear', 'logistic'].includes(model)) return refuse(RID, 'bad_model');
    const level = o.level ?? 0.95;
    if (!fin(level) || level <= 0.5 || level >= 1) return refuse(RID, 'bad_level');
    if (!isList(q.y)) return refuse(RID, 'y_missing');
    const n = q.y.length;
    if (n > 1e6) return refuse(RID, 'too_large');
    if (n < 3) return refuse(RID, 'too_few_rows');
    for (let i = 0; i < n; i++) {
      const v = q.y[i];
      if (v === null || v === undefined || (typeof v === 'number' && Number.isNaN(v))) return refuse(RID, 'missing_values', { row: i, column: 'y' });
      if (!fin(v)) return refuse(RID, 'values_not_numbers', { row: i, column: 'y' });
      if (Math.abs(v) > MAX_SIZE) return refuse(RID, 'values_too_large', { row: i, column: 'y' });
    }
    const y = Float64Array.from(q.y);
    if (model === 'logistic' && y.some(v => v !== 0 && v !== 1)) return refuse(RID, 'y_not_0_or_1');
    if (q.x === undefined || q.x === null) return refuse(RID, 'x_missing');
    const X = namedColumns(q.x, { n, maxCols: 30 });
    if (X.reason) return refuse(RID, X.reason, { column: X.column });
    for (const f of ['weights', 'strata', 'clusters', 'fpc']) if (q[f] !== undefined && q[f] !== null && (!isList(q[f]) || q[f].length !== n)) return refuse(RID, 'lengths_differ', { field: f });
    const w = new Float64Array(n).fill(1);
    if (isList(q.weights)) for (let i = 0; i < n; i++) { const v = q.weights[i]; if (!fin(v) || !(v > 0) || v > 1e15) return refuse(RID, 'bad_weights', { row: i }); w[i] = v; }
    const k = X.names.length + 1, Rn = isList(q.replicates) ? q.replicates.length : 0;
    // work: rows x columns^2 per fit (Newton steps for logistic counted as 8), times the replicate refits
    if (n * k * k * (Rn + 1) * (model === 'logistic' ? 8 : 1) > 2e8) return refuse(RID, 'too_large');
    // and the once-only work linear in the columns (reading, standardising, residuals, design scores): rows x (columns + 1)
    // <= 6e6 (1e6 rows with 5 columns or 428,571 with 13 take about 1.5 to 2.1 s here; 1e6 with 13 took 4.4 s)
    if (n * (k + 1) > 6e6) return refuse(RID, 'too_large');
    const D = readDesign(RID, q, o, n);
    if (D.refusal) return D.refusal;
    if (n <= k) return refuse(RID, 'too_few_rows');
    if (nearConstant(y)) return refuse(RID, 'y_constant');
    // standardised columns z_j = (x_j - m_j) / s_j
    const ms = [], ss = [], Z = [];
    for (let j = 0; j < X.names.length; j++) {
      const c = X.cols[j]; if (nearConstant(c)) return refuse(RID, 'constant_column', { column: X.names[j] });
      let m = 0; for (const v of c) m += v / n; let v2 = 0; for (const v of c) v2 += (v - m) ** 2; const sd = Math.sqrt(v2 / (n - 1));
      ms.push(m); ss.push(sd); Z.push(Float64Array.from(c, v => (v - m) / sd));
    }
    const xi = new Float64Array(k);
    const row = (i, out) => { out[0] = 1; for (let j = 1; j < k; j++) out[j] = Z[j - 1][i]; };
    const gram = (wv, b) => {   // sum wv v x x' (v = 1 or mu (1 - mu)) and the score sum wv x (y - mu)
      const M = Array.from({ length: k }, () => new Array(k).fill(0)), g = new Array(k).fill(0);
      for (let i = 0; i < n; i++) {
        if (!(wv[i] > 0)) continue; row(i, xi);
        let eta = 0; for (let a = 0; a < k; a++) eta += b[a] * xi[a];
        const mu = model === 'logistic' ? 1 / (1 + Math.exp(-eta)) : eta, vv = wv[i] * (model === 'logistic' ? mu * (1 - mu) : 1);
        for (let a = 0; a < k; a++) { g[a] += wv[i] * xi[a] * (y[i] - mu); for (let c = a; c < k; c++) M[a][c] += vv * xi[a] * xi[c]; }
      }
      for (let a = 0; a < k; a++) for (let c = 0; c < a; c++) M[a][c] = M[c][a];
      return { M, g };
    };
    // weighted fit with weights wv -> { b (standardised scale), Ainv } or { reason }; Newton from 0 (one step for linear)
    const fit = wv => {
      const b = new Float64Array(k);
      for (let it = 0; it < 50; it++) {
        const { M, g } = gram(wv, b), Ai = invert(M, 1e-10);
        if (!Ai) return { reason: it ? 'separation' : 'collinear' };
        let dec = 0; for (let a = 0; a < k; a++) { let st = 0; for (let c = 0; c < k; c++) st += Ai[a][c] * g[c]; dec += st * g[a]; b[a] += st; }
        if (!b.every(v => Number.isFinite(v) && Math.abs(v) <= (model === 'logistic' ? 30 : Infinity))) return { reason: 'separation' };
        if (model === 'linear') return { b, Ainv: Ai };
        if (dec < 1e-20 * n) { const A2 = invert(gram(wv, b).M, 1e-10); return A2 ? { b, Ainv: A2 } : { reason: 'separation' }; }
      }
      return { reason: 'not_converged' };
    };
    const F = fit(w);
    if (F.reason) return refuse(RID, F.reason);
    const res = Float64Array.from({ length: n }, (_, i) => { row(i, xi); let eta = 0; for (let a = 0; a < k; a++) eta += F.b[a] * xi[a]; return y[i] - (model === 'logistic' ? 1 / (1 + Math.exp(-eta)) : eta); });
    if (model === 'linear') {
      let rss = 0, my = 0, tss = 0; for (let i = 0; i < n; i++) my += y[i] / n;
      for (let i = 0; i < n; i++) { rss += res[i] ** 2; tss += (y[i] - my) ** 2; }
      if (rssIsZero(rss, tss, sumSquares(y))) return refuse(RID, 'perfect_fit');
    }
    let Vz;   // covariance of the coefficients on the standardised scale
    if (D.kind === 'taylor') {
      const Vd = D.designCov((i, out) => { row(i, out); for (let a = 0; a < k; a++) out[a] *= w[i] * res[i]; }, k);
      Vz = mulm(mulm(F.Ainv, Vd), F.Ainv);
    } else {
      Vz = Array.from({ length: k }, () => new Array(k).fill(0));
      for (let r = 0; r < D.R; r++) {
        const Fr = fit(D.reps[r]); if (Fr.reason) return refuse(RID, Fr.reason === 'collinear' ? 'collinear' : 'not_converged', { replicate: r });
        for (let a = 0; a < k; a++) for (let c = 0; c < k; c++) Vz[a][c] += D.factor[r] * (Fr.b[a] - F.b[a]) * (Fr.b[c] - F.b[c]);
      }
    }
    // back to the user's units: beta_j = b_j / s_j, intercept b_0 - sum_j b_j m_j / s_j (beta = T b)
    const T = Array.from({ length: k }, () => new Array(k).fill(0));
    T[0][0] = 1; for (let j = 1; j < k; j++) { T[j][j] = 1 / ss[j - 1]; T[0][j] = -ms[j - 1] / ss[j - 1]; }
    const beta = T.map(r => r.reduce((t, v, j) => t + v * F.b[j], 0)), V = mulm(mulm(T, Vz), T.map((_, a) => T.map(r => r[a])));
    const df = D.df - k + 1;
    if (df < 1) return refuse(RID, 'too_few_psus');
    const tq = dist.tInv(1 - (1 - level) / 2, df);
    const names = ['(intercept)', ...X.names];
    const coefficients = names.map((term, j) => {
      const se = Math.sqrt(V[j][j]), tv = beta[j] / se, ci = [beta[j] - tq * se, beta[j] + tq * se];
      return { term, estimate: beta[j], se, t: tv, p: dist.tTwoSided(tv, df), interval: ci,
        ...(model === 'logistic' && j ? (Math.abs(beta[j]) + tq * se < 700 ? { oddsRatio: Math.exp(beta[j]), oddsRatioInterval: ci.map(Math.exp) }
          : { oddsRatio: null, oddsRatioInterval: null, oddsRatioReason: 'too_large_per_unit' }) : {}) };
    });
    return { ok: true, analysis: RID, model, n, level, df, coefficients, covariance: V, variance: D.kind,
      ...(D.kind === 'replicate' ? { replicateType: D.type, replicates: D.R } : { psus: D.P, strata: D.H, lonelyStrata: D.lonelyStrata, lonely: D.lonely }),
      method: model === 'linear' ? 'survey-weighted least squares; ' + (D.kind === 'taylor' ? 'linearisation' : 'replicate') + ' variance'
        : 'survey-weighted logistic regression (pseudo-likelihood); ' + (D.kind === 'taylor' ? 'linearisation' : 'replicate') + ' variance',
      warnings: [] };
  }
  return { surveyEstimate, surveyRegression };
}
const RID = 'survey_regression';
const mulm = (A, B) => A.map(r => B[0].map((_, l) => r.reduce((s, v, k) => s + v * B[k][l], 0)));
