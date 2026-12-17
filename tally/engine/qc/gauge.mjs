// Gauge R&R, catalogue 22.7: crossed design, ANOVA method. Clean-room from Montgomery, Introduction to Statistical
// Quality Control (gauge and measurement system capability, two-factor random-effects ANOVA) and AIAG MSA (4th ed.)
// definitions (%StudyVar, %Tolerance, ndc). Every part is measured by every operator the same number of times (r >= 2).
// Input: parallel arrays `parts`, `operators`, `values` (one entry per reading; labels are any strings or numbers).
//   Two-way random-effects ANOVA with interaction: SS part, operator, part x operator, repeatability (error).
//   F tests: part and operator against the interaction mean square, interaction against error.
//   The interaction is always kept (TA-G14-21: pooling after a pretest is not done). `poolInformation` gives, as
//   information only, the analysis Minitab or AIAG would report (interaction pooled into error when p > 0.05): the
//   reduced ANOVA and its components, labelled `as_minitab_aiag_would_pool`, with `wouldPool`.
//   Variance components (expected mean squares): repeatability = MSE; interaction = (MSPO - MSE)/r;
//   operator = (MSO - MSPO)/(p r); part = (MSP - MSPO)/(o r).
//   A negative estimate is set to 0 and its raw value kept in `negative` (AIAG and Minitab practice).
//   reproducibility = operator + interaction; GRR = repeatability + reproducibility; total = GRR + part.
//   %Contribution = 100 var/total var; study variation = multiplier x sd (default 6; 5.15 for the AIAG 3rd ed.);
//   %StudyVar = 100 sd/total sd; %Tolerance = 100 multiplier sd/tolerance when `tolerance` (USL - LSL) is given.
//   ndc = floor(1.41 sd_part/sd_GRR) (AIAG, strict truncation), `ndcRaw` unrounded; null when sd_GRR is 0.
//   Nested design (`design: 'nested'`, destructive tests: each operator has own parts, p per operator, r readings each;
//   part labels are read within operator): SS operator, part(operator), error; operator tested against part(operator);
//   components repeatability = MSE, part = (MSP(O) - MSE)/r, operator = reproducibility = (MSO - MSP(O))/(p r).
//   Unbalanced data (unequal replicates, missing cells; either design) give `unbalanced` unless `method: 'reml'`: REML by Fisher scoring on the variance
//   components with the constraint >= 0 (a component that would go negative is held at 0 and the rest refitted);
//   `method: 'reml'`, no ANOVA table, no intervals; at most 1000 readings (dense N x N matrices). Balanced data use the ANOVA method above (`method: 'anova'`).
//   Intervals (balanced, ANOVA method; `confidence`, default 0.95, two-sided): repeatability exact (chi-square);
//   every other component, as a linear combination of mean squares sum c_q MS_q, by the modified large-sample (MLS)
//   method of Ting, Burdick, Graybill, Jeyaratnam and Lu 1990, as given by Burdick and Graybill 1992 and Burdick,
//   Borror and Montgomery 2005 (G, H, G_qr, H_qr and G*_qt terms; all coefficients positive gives Graybill and Wang 1980).
//   The interval is built on the raw combination of mean squares, so when a component was set to 0 a point estimate that
//   includes it can lie outside its own interval. Each component carries `interval: { lower, upper }` for the variance (lower held at 0) and `sdInterval`.
//   Ratio intervals (crossed, balanced, ANOVA method), `ratioIntervals`: theta = part/GRR variance; delta(R) = part - R GRR
//   is a combination of mean squares (one positive, three negative terms), and its MLS bounds are inverted: lower end
//   where the MLS lower bound of delta is 0 (0 when it is already <= 0 at R = 0), upper end where the MLS upper bound is 0.
//   The estimate uses the components after negatives are set to 0; the interval uses the raw mean squares (as above).
//   %Contribution of GRR = 100/(1 + theta), %StudyVar of GRR = 100/sqrt(1 + theta), ndcRaw = 1.41 sqrt(theta) follow.
//   The MLS upper bound is minus the lower bound of -theta, so with two or more negative terms the G* term among them is used.
//   Accuracy (qc-9, test/sim-ratio-coverage.mjs, 72 seeded cells, 20000 reps each): upper tail 0.0236 to 0.0299, lower
//   tail 0.0021 to 0.0241 (nominal 0.025 each). The lower end is conservative because it rests on an upper bound for
//   GRR, which must allow for the operator mean square on o - 1 df (worst with 2 operators); GCI, a Satterthwaite F
//   interval and an extra H* cross-term were all worse. Fieller's theorem does not apply (chi-square combinations).
//   `method: 'averageRange'` (crossed, balanced): AIAG Average and Range method, see averageRange() below; no intervals.
// Bad input gives { error: code }; no visible words.
import { createConstants } from './constants.mjs';
export const GAUGE_DEFAULTS = Object.freeze({ multiplier: 6, design: 'crossed', confidence: 0.95, method: 'anova' });

export function createGauge({ dist, constants = null }) {
  const err = code => ({ error: code });
  const fin = v => typeof v === 'number' && Number.isFinite(v);
  const fsf = (F, d1, d2) => (Number.isFinite(F) ? dist.f_sf(Math.max(F, 0), d1, d2) : null);

  // MLS interval for theta = sum c_q MS_q (c_q of either sign), df n_q; alpha per tail
  const qcache = new Map(); // quantiles depend only on (alpha, df): cached, as the ratio intervals call mls many times
  const memo = (k, f) => { if (!qcache.has(k)) { if (qcache.size > 5000) qcache.clear(); qcache.set(k, f()); } return qcache.get(k); };
  const fq = (a, d1, d2) => memo(`f${a},${d1},${d2}`, () => dist.f_isf(a, d1, d2)), cq = (a, d) => memo(`c${a},${d}`, () => dist.chi2_isf(a, d));
  function mls(terms, confidence) {
    const a = (1 - confidence) / 2, est = terms.reduce((s, t) => s + t.c * t.ms, 0);
    const pos = terms.filter(t => t.c > 0 && t.ms > 0), neg = terms.filter(t => t.c < 0 && t.ms > 0);
    const G = t => 1 - t.df / cq(a, t.df), H = t => t.df / cq(1 - a, t.df) - 1;
    let vl = 0, vu = 0;
    for (const q of pos) { vl += (G(q) * q.c * q.ms) ** 2; vu += (H(q) * q.c * q.ms) ** 2; }
    for (const r of neg) { vl += (H(r) * r.c * r.ms) ** 2; vu += (G(r) * r.c * r.ms) ** 2; }
    for (const q of pos) for (const r of neg) {
      const F1 = fq(a, q.df, r.df), F2 = fq(1 - a, q.df, r.df), cc = q.c * -r.c * q.ms * r.ms;
      vl += ((F1 - 1) ** 2 - (G(q) * F1) ** 2 - H(r) ** 2) / F1 * cc;
      vu += ((1 - F2) ** 2 - (H(q) * F2) ** 2 - G(r) ** 2) / F2 * cc;
    }
    if (pos.length > 1 && neg.length > 0) for (let i = 0; i < pos.length; i++) for (let j = i + 1; j < pos.length; j++) {
      const q = pos[i], t = pos[j], nn = q.df + t.df;
      const gs = ((1 - nn / cq(a, nn)) ** 2 * nn * nn / (q.df * t.df) - G(q) ** 2 * q.df / t.df - G(t) ** 2 * t.df / q.df) / (pos.length - 1);
      vl += gs * q.c * t.c * q.ms * t.ms;
    }
    // the upper bound is minus the lower bound of -theta, so the same G* term appears among the negative terms
    if (neg.length > 1 && pos.length > 0) for (let i = 0; i < neg.length; i++) for (let j = i + 1; j < neg.length; j++) {
      const q = neg[i], t = neg[j], nn = q.df + t.df;
      const gs = ((1 - nn / cq(a, nn)) ** 2 * nn * nn / (q.df * t.df) - G(q) ** 2 * q.df / t.df - G(t) ** 2 * t.df / q.df) / (neg.length - 1);
      vu += gs * q.c * t.c * q.ms * t.ms;
    }
    return { estimate: est, lower: Math.max(0, est - Math.sqrt(Math.max(0, vl))), upper: est + Math.sqrt(Math.max(0, vu)), lowerRaw: est - Math.sqrt(Math.max(0, vl)) };
  }
  const chiInterval = (ms, df, confidence) => {
    const a = (1 - confidence) / 2;
    return { estimate: ms, lower: df * ms / cq(a, df), upper: df * ms / cq(1 - a, df), lowerRaw: df * ms / cq(a, df) };
  };

  // percentages, sd, ndc from variance components (shared by every method)
  function summarise(v, multiplier, tolerance, intervals) {
    v.reproducibility = v.operator + v.interaction;
    v.grr = v.repeatability + v.reproducibility;
    v.total = v.grr + v.part;
    const order = ['grr', 'repeatability', 'reproducibility', 'operator', 'interaction', 'part', 'total'];
    const sdT = Math.sqrt(v.total);
    const components = order.map(key => {
      const sd = Math.sqrt(v[key]), iv = intervals ? intervals[key] ?? null : null;
      return {
        source: key, variance: v[key], contribution: v.total > 0 ? 100 * v[key] / v.total : null, sd, studyVar: multiplier * sd,
        studyVarPercent: sdT > 0 ? 100 * sd / sdT : null, tolerancePercent: tolerance === null ? null : 100 * multiplier * sd / tolerance,
        interval: iv ? { lower: iv.lower, upper: iv.upper, lowerRaw: iv.lowerRaw } : null, sdInterval: iv ? { lower: Math.sqrt(iv.lower), upper: Math.sqrt(iv.upper) } : null,
      };
    });
    const sdG = Math.sqrt(v.grr), ndcRaw = sdG > 0 ? 1.41 * Math.sqrt(v.part) / sdG : null;
    return { components, ndc: ndcRaw === null ? null : Math.floor(ndcRaw), ndcRaw };
  }

  // REML for y = mu + sum_k u_k[g_k(i)] + e by Fisher scoring; groups: arrays of group index per reading
  function reml(y, groups) {
    const N = y.length, K = groups.length, G = groups.map(g => Math.max(...g) + 1);
    const vary = y.reduce((s, v) => s + v, 0) / N;
    let th = new Array(K + 1).fill(y.reduce((s, v) => s + (v - vary) ** 2, 0) / (N - 1) / (K + 1));
    const fixed = new Array(K + 1).fill(false);
    let ll = null;
    for (let iter = 0; iter < 500; iter++) {
      // V and its inverse (Cholesky)
      const V = Array.from({ length: N }, (_, i) => { const r = new Float64Array(N); r[i] = th[K]; return r; });
      for (let k = 0; k < K; k++) { const g = groups[k]; for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) if (g[i] === g[j]) V[i][j] += th[k]; }
      const Vi = invSpd(V);
      if (!Vi) return null;
      const v1 = Vi.map(r => r.reduce((s, v) => s + v, 0)), s11 = v1.reduce((s, v) => s + v, 0);
      const P = Vi.map((r, i) => r.map((v, j) => v - v1[i] * v1[j] / s11));
      const Py = P.map(r => r.reduce((s, v, j) => s + v * y[j], 0));
      // Z_k' P Z_l blocks and Z_k' P y
      const ZPZ = [], ZPy = [];
      const agg = (k, vec) => { if (k === K) return Array.from(vec); const o = new Array(G[k]).fill(0); groups[k].forEach((g, i) => { o[g] += vec[i]; }); return o; };
      const PZ = []; // P Z_k as columns (N x G_k)
      for (let k = 0; k <= K; k++) {
        const cols = k === K ? P.map(r => Array.from(r)) : P.map(r => agg(k, r));
        PZ.push(cols); ZPy.push(agg(k, Py));
      }
      for (let k = 0; k <= K; k++) { ZPZ.push([]); for (let l = 0; l <= K; l++) {
        // Z_k' (P Z_l): aggregate rows of PZ[l] by groups k
        const M = PZ[l], rows = k === K ? M : (() => { const o = Array.from({ length: G[k] }, () => new Array(M[0].length).fill(0)); groups[k].forEach((g, i) => { const r = o[g]; const m = M[i]; for (let j = 0; j < m.length; j++) r[j] += m[j]; }); return o; })();
        ZPZ[k].push(rows);
      } }
      const score = [], info = [];
      for (let k = 0; k <= K; k++) {
        const tr = ZPZ[k][k].reduce((s, r, i) => s + r[i], 0);
        score.push(-0.5 * tr + 0.5 * ZPy[k].reduce((s, v) => s + v * v, 0));
        info.push([]);
        for (let l = 0; l <= K; l++) info[k].push(0.5 * ZPZ[k][l].reduce((s, r) => s + r.reduce((t, v) => t + v * v, 0), 0));
      }
      const free = th.map((_, k) => !fixed[k]).map((f, k) => f ? k : -1).filter(k => k >= 0);
      const step = solveSmall(free.map(k => free.map(l => info[k][l])), free.map(k => score[k]));
      if (!step) return null;
      let maxRel = 0, changed = false;
      free.forEach((k, i) => {
        let nv = th[k] + step[i];
        if (nv <= 0 && k < K) { nv = 0; fixed[k] = true; changed = true; }
        maxRel = Math.max(maxRel, Math.abs(nv - th[k]) / Math.max(nv, 1e-300));
        th[k] = Math.max(nv, k === K ? 1e-12 * th[K] : 0);
      });
      // a held component is released when its score at 0 is positive (KKT)
      if (!changed) for (let k = 0; k < K; k++) if (fixed[k] && score[k] > 1e-10 * Math.abs(info[k][k] || 1)) { fixed[k] = false; th[k] = 1e-6 * th[K]; changed = true; }
      if (!changed && maxRel < 1e-12) return { theta: th, iterations: iter + 1, converged: true };
    }
    return { theta: th, iterations: 500, converged: false };
  }
  function invSpd(A) {
    const n = A.length, L = A.map(r => Float64Array.from(r));
    for (let j = 0; j < n; j++) {
      let d = L[j][j];
      for (let k = 0; k < j; k++) d -= L[j][k] * L[j][k];
      if (!(d > 0)) return null;
      d = Math.sqrt(d); L[j][j] = d;
      for (let i = j + 1; i < n; i++) { let s = L[i][j]; for (let k = 0; k < j; k++) s -= L[i][k] * L[j][k]; L[i][j] = s / d; }
    }
    const inv = Array.from({ length: n }, () => new Float64Array(n));
    for (let c = 0; c < n; c++) {
      const x = new Float64Array(n);
      for (let i = 0; i < n; i++) { let s = i === c ? 1 : 0; for (let k = 0; k < i; k++) s -= L[i][k] * x[k]; x[i] = s / L[i][i]; }
      for (let i = n - 1; i >= 0; i--) { let s = x[i]; for (let k = i + 1; k < n; k++) s -= L[k][i] * x[k]; x[i] = s / L[i][i]; }
      for (let i = 0; i < n; i++) inv[i][c] = x[i];
    }
    return inv;
  }
  function solveSmall(A, b) {
    const n = b.length, M = A.map((r, i) => [...r, b[i]]);
    for (let c = 0; c < n; c++) {
      let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
      [M[c], M[p]] = [M[p], M[c]];
      if (!(Math.abs(M[c][c]) > 0)) return null;
      for (let r = 0; r < n; r++) if (r !== c) { const f = M[r][c] / M[c][c]; for (let j = c; j <= n; j++) M[r][j] -= f * M[c][j]; }
    }
    return M.map((r, i) => r[n] / r[i]);
  }

  function gaugeRR({ parts, operators, values }, options = {}) {
    const { multiplier, tolerance = null, design, confidence, method } = { ...GAUGE_DEFAULTS, ...options };
    if ('pool' in options || 'alphaInteraction' in options || !['anova', 'reml', 'averageRange'].includes(method)) return err('parameter_invalid'); // pooling removed (TA-G14-21)
    if (!['crossed', 'nested'].includes(design) || !fin(confidence) || confidence <= 0 || confidence >= 1) return err('parameter_invalid');
    if (!Array.isArray(parts) || !Array.isArray(operators) || !Array.isArray(values)) return err('input_invalid');
    const N = values.length;
    if (parts.length !== N || operators.length !== N || !values.every(fin)) return err('input_invalid');
    if (!fin(multiplier) || multiplier <= 0) return err('parameter_invalid');
    if ((tolerance !== null && (!fin(tolerance) || tolerance <= 0))) return err('parameter_invalid');
    if (design === 'nested' && method === 'averageRange') return err('parameter_invalid'); // AIAG method is for crossed studies
    if (design === 'nested') return nested(parts, operators, values, { multiplier, tolerance, confidence, method });
    const P = [...new Set(parts)], O = [...new Set(operators)], p = P.length, o = O.length;
    if (p < 2 || o < 2) return err('too_few_levels');
    const pi = new Map(P.map((v, i) => [v, i])), oi = new Map(O.map((v, i) => [v, i]));
    const cell = Array.from({ length: p }, () => Array.from({ length: o }, () => []));
    values.forEach((v, i) => cell[pi.get(parts[i])][oi.get(operators[i])].push(v));
    const r = cell[0][0].length;
    if (!cell.every(row => row.every(c => c.length === r)) || r < 2) {
      if (method !== 'reml') return err(r < 2 && cell.every(row => row.every(c => c.length === r)) ? 'too_few_replicates' : 'unbalanced');
      const pIdx = parts.map(v => pi.get(v)), oIdx = operators.map(v => oi.get(v));
      const cIdx = pIdx.map((a, i) => a * o + oIdx[i]);
      if (N - new Set(cIdx).size < 1) return err('too_few_replicates');
      return remlResult('crossed', values, [pIdx, oIdx, cIdx], ['part', 'operator', 'interaction'], { parts: p, operators: o }, multiplier, tolerance);
    }

    const mean = a => a.reduce((s, v) => s + v, 0) / a.length;
    if (method === 'averageRange') return averageRange(cell, p, o, r, multiplier, tolerance);
    const grand = mean(values);
    const cm = cell.map(row => row.map(mean));
    const pm = cm.map(row => mean(row)), om = O.map((_, j) => mean(cm.map(row => row[j])));
    const ssP = o * r * pm.reduce((s, v) => s + (v - grand) ** 2, 0);
    const ssO = p * r * om.reduce((s, v) => s + (v - grand) ** 2, 0);
    let ssPO = 0, ssE = 0;
    for (let i = 0; i < p; i++) for (let j = 0; j < o; j++) {
      ssPO += r * (cm[i][j] - pm[i] - om[j] + grand) ** 2;
      for (const v of cell[i][j]) ssE += (v - cm[i][j]) ** 2;
    }
    const ssT = values.reduce((s, v) => s + (v - grand) ** 2, 0);
    const dfP = p - 1, dfO = o - 1, dfPO = dfP * dfO, dfE = p * o * (r - 1);
    const msP = ssP / dfP, msO = ssO / dfO, msPO = ssPO / dfPO, msE = ssE / dfE;
    const row = (source, df, ss, ms, den, dfDen) => {
      const F = den === null ? null : (den > 0 ? ms / den : null);
      return { source, df, ss, ms, F, p: F === null ? null : fsf(F, df, dfDen) };
    };
    const full = [
      row('part', dfP, ssP, msP, msPO, dfPO), row('operator', dfO, ssO, msO, msPO, dfPO),
      row('interaction', dfPO, ssPO, msPO, msE, dfE), row('repeatability', dfE, ssE, msE, null), { source: 'total', df: N - 1, ss: ssT },
    ];
    const pInt = full[2].p;
    // the interaction is always kept (TA-G14-21); the pooled analysis is information only, labelled as Minitab or AIAG would pool
    const dfE2 = dfE + dfPO, msE2 = (ssE + ssPO) / dfE2;
    const reduced = [row('part', dfP, ssP, msP, msE2, dfE2), row('operator', dfO, ssO, msO, msE2, dfE2), row('repeatability', dfE2, ssE + ssPO, msE2, null), { source: 'total', df: N - 1, ss: ssT }];
    const rawPooled = { repeatability: msE2, interaction: 0, operator: (msO - msE2) / (p * r), part: (msP - msE2) / (o * r) };
    const vp = {}; for (const [key, val] of Object.entries(rawPooled)) vp[key] = Math.max(0, val);
    const poolInformation = { label: 'as_minitab_aiag_would_pool', wouldPool: pInt !== null && pInt > 0.05, interactionP: pInt, anova: reduced, components: summarise(vp, multiplier, tolerance, null).components };
    const raw = { repeatability: msE, interaction: (msPO - msE) / r, operator: (msO - msPO) / (p * r), part: (msP - msPO) / (o * r) };
    const negative = {};
    const v = {};
    for (const [key, val] of Object.entries(raw)) { if (val < 0) negative[key] = val; v[key] = Math.max(0, val); }
    const T = (c, ms, df) => ({ c, ms, df });
    let iv;
    {
      iv = {
        repeatability: chiInterval(msE, dfE, confidence),
        part: mls([T(1 / (o * r), msP, dfP), T(-1 / (o * r), msPO, dfPO)], confidence),
        operator: mls([T(1 / (p * r), msO, dfO), T(-1 / (p * r), msPO, dfPO)], confidence),
        interaction: mls([T(1 / r, msPO, dfPO), T(-1 / r, msE, dfE)], confidence),
        reproducibility: mls([T(1 / (p * r), msO, dfO), T((p - 1) / (p * r), msPO, dfPO), T(-1 / r, msE, dfE)], confidence),
        grr: mls([T(1 / (p * r), msO, dfO), T((p - 1) / (p * r), msPO, dfPO), T((r - 1) / r, msE, dfE)], confidence),
        total: mls([T(1 / (o * r), msP, dfP), T(1 / (p * r), msO, dfO), T((p * o - p - o) / (p * o * r), msPO, dfPO), T((r - 1) / r, msE, dfE)], confidence),
      };
    }
    const sm = summarise(v, multiplier, tolerance, iv);
    // ratio theta = part / GRR: delta(R) = part - R GRR is a combination of mean squares; the MLS bounds on delta(R)
    // are inverted (lower end: MLS lower bound of delta = 0; upper end: MLS upper bound of delta = 0)
    const ratioIntervals = ratioCrossed({ msP, msO, msPO, msE, p, o, r }, v.grr > 0 ? v.part / v.grr : null, confidence);
    return {
      ratioIntervals,
      design: 'crossed', method: 'anova', balanced: true, parts: p, operators: o, replicates: r, anova: full, interactionP: pInt, pooled: false, poolInformation,
      components: sm.components, negative, multiplier, tolerance, confidence, ndc: sm.ndc, ndcRaw: sm.ndcRaw,
    };
  }

  // ratio intervals from the crossed mean squares (dfP = p - 1, dfO = o - 1, dfPO = dfP dfO, dfE = p o (r - 1));
  // exported for the coverage simulation (test/sim-ratio-coverage.mjs), which draws mean squares directly
  function ratioCrossed({ msP, msO, msPO, msE, p, o, r }, theta, confidence) {
    const T = (c, ms, df) => ({ c, ms, df }), dfP = p - 1, dfO = o - 1, dfPO = dfP * dfO, dfE = p * o * (r - 1);
    const deltaTerms = R => [T(1 / (o * r), msP, dfP), T(-1 / (o * r) - R * (p - 1) / (p * r), msPO, dfPO), T(-R / (p * r), msO, dfO), T(-R * (r - 1) / r, msE, dfE)];
    return ratioSummary(deltaTerms, theta, confidence);
  }
  // root of a function that is > 0 at lo and falls below 0 further on (bracket doubled, then bisection)
  function crossing(f, start) {
    let lo = 0, hi = Math.max(start, 1);
    while (f(hi) > 0) { lo = hi; hi *= 2; if (hi > 1e15) return Infinity; }
    for (let i = 0; i < 200 && hi - lo > 1e-13 * hi; i++) { const m = (lo + hi) / 2; if (f(m) > 0) lo = m; else hi = m; }
    return (lo + hi) / 2;
  }
  function ratioSummary(deltaTerms, theta, confidence) {
    const lowF = R => mls(deltaTerms(R), confidence).lowerRaw, upF = R => mls(deltaTerms(R), confidence).upper;
    const start = theta ?? 1;
    const L = lowF(0) <= 0 ? 0 : crossing(lowF, start), U = upF(0) <= 0 ? 0 : crossing(upF, start);
    const tr = (f, inc) => ({ estimate: theta === null ? null : f(theta), lower: f(inc ? L : U), upper: f(inc ? U : L) });
    return {
      method: 'mls_inverted', confidence,
      theta: { estimate: theta, lower: L, upper: U }, // part variance / GRR variance
      grrContribution: tr(t => (Number.isFinite(t) ? 100 / (1 + t) : 0), false),
      grrStudyVarPercent: tr(t => (Number.isFinite(t) ? 100 / Math.sqrt(1 + t) : 0), false),
      ndcRaw: tr(t => 1.41 * Math.sqrt(t), true),
    };
  }

  // AIAG Average and Range method (crossed, balanced). Rbar = mean of the p x o cell ranges; EV = Rbar/d2(r);
  // Xdiff = range of operator means; AV = sqrt(max(0, (Xdiff K2)^2 - EV^2/(p r))); Rp = range of part means; PV = Rp K3;
  // K2 = 1/d2*(o), K3 = 1/d2*(p) with d2*(m) = sqrt(d2(m)^2 + d3(m)^2) (one range: d2* is the root mean square range,
  // Duncan's d2* for g = 1; m = 2 gives sqrt 2), K1 = 1/d2(r) (many ranges: g large). GRR = sqrt(EV^2 + AV^2),
  // TV = sqrt(GRR^2 + PV^2); % of TV; %Tolerance = 100 multiplier x sd/tolerance; ndc = floor(1.41 PV/GRR).
  function averageRange(cell, p, o, r, multiplier, tolerance) {
    if (!constants) constants = createConstants(dist);
    if (Math.max(p, o, r) > 200) return err('too_many_levels');
    const mean = a => a.reduce((s, x) => s + x, 0) / a.length, rng = a => Math.max(...a) - Math.min(...a);
    const dStar = m => Math.hypot(constants.d2(m), constants.d3(m));
    const K1 = 1 / constants.d2(r), K2 = 1 / dStar(o), K3 = 1 / dStar(p);
    const opRbar = Array.from({ length: o }, (_, j) => mean(cell.map(row => rng(row[j]))));
    const rBar = mean(opRbar);
    const opMean = Array.from({ length: o }, (_, j) => mean(cell.flatMap(row => row[j])));
    const partMean = cell.map(row => mean(row.flat()));
    const xDiff = rng(opMean), rP = rng(partMean);
    const ev = rBar * K1, avSq = (xDiff * K2) ** 2 - ev * ev / (p * r), av = Math.sqrt(Math.max(0, avSq));
    const grr = Math.hypot(ev, av), pv = rP * K3, tv = Math.hypot(grr, pv);
    const row = (source, sd) => ({ source, sd, variance: sd * sd, studyVar: multiplier * sd, studyVarPercent: tv > 0 ? 100 * sd / tv : null,
      contribution: tv > 0 ? 100 * sd * sd / (tv * tv) : null, tolerancePercent: tolerance === null ? null : 100 * multiplier * sd / tolerance });
    const ndcRaw = grr > 0 ? 1.41 * pv / grr : null;
    return {
      design: 'crossed', method: 'averageRange', balanced: true, parts: p, operators: o, replicates: r, anova: null,
      rBar, operatorRBar: opRbar, operatorMeans: opMean, partMeans: partMean, xDiff, rP, K1, K2, K3, avNegative: avSq < 0 ? avSq : null,
      components: [row('grr', grr), row('repeatability', ev), row('reproducibility', av), row('part', pv), row('total', tv)],
      multiplier, tolerance, ndc: ndcRaw === null ? null : Math.floor(ndcRaw), ndcRaw,
    };
  }

  function remlResult(design, values, groups, names, counts, multiplier, tolerance) {
    if (values.length > 1000) return err('too_many_readings');
    const fit = reml(values, groups);
    if (!fit || !fit.converged) return err('not_converged');
    const v = { repeatability: fit.theta[groups.length], interaction: 0, operator: 0, part: 0 };
    names.forEach((nm, k) => { v[nm] = fit.theta[k]; });
    const sm = summarise(v, multiplier, tolerance, null);
    return { design, method: 'reml', balanced: false, ...counts, readings: values.length, iterations: fit.iterations, anova: null, pooled: null, components: sm.components, negative: {}, multiplier, tolerance, confidence: null, ndc: sm.ndc, ndcRaw: sm.ndcRaw };
  }

  function nested(parts, operators, values, { multiplier, tolerance, confidence, method }) {
    const O = [...new Set(operators)], o = O.length;
    if (o < 2) return err('too_few_levels');
    const oi = new Map(O.map((v, i) => [v, i])), key = new Map(), cells = [];
    values.forEach((v, i) => {
      const k = JSON.stringify([oi.get(operators[i]), parts[i]]);
      if (!key.has(k)) { key.set(k, cells.length); cells.push({ op: oi.get(operators[i]), vals: [] }); }
      cells[key.get(k)].vals.push(v);
    });
    const perOp = O.map((_, j) => cells.filter(c => c.op === j));
    if (perOp.some(c => c.length < 1) || cells.length < o + 1) return err('too_few_levels');
    const p = perOp[0].length, r = cells[0].vals.length;
    const balanced = perOp.every(c => c.length === p) && cells.every(c => c.vals.length === r) && r >= 2 && p >= 2;
    if (!balanced) {
      if (method !== 'reml') return err('unbalanced');
      const oIdx = operators.map(v => oi.get(v)), pIdx = values.map((_, i) => key.get(JSON.stringify([oi.get(operators[i]), parts[i]])));
      if (values.length - cells.length < 1) return err('too_few_replicates');
      return remlResult('nested', values, [oIdx, pIdx], ['operator', 'part'], { parts: cells.length, operators: o }, multiplier, tolerance);
    }
    const mean = a => a.reduce((s, x) => s + x, 0) / a.length;
    const grand = mean(values), cm = cells.map(c => mean(c.vals)), om = perOp.map(c => mean(c.map(x => mean(x.vals))));
    const ssO = p * r * om.reduce((s, m) => s + (m - grand) ** 2, 0);
    const ssP = r * cells.reduce((s, c, i) => s + (cm[i] - om[c.op]) ** 2, 0);
    const ssE = cells.reduce((s, c, i) => s + c.vals.reduce((t, x) => t + (x - cm[i]) ** 2, 0), 0);
    const ssT = values.reduce((s, x) => s + (x - grand) ** 2, 0);
    const dfO = o - 1, dfP = o * (p - 1), dfE = o * p * (r - 1), msO = ssO / dfO, msP = ssP / dfP, msE = ssE / dfE;
    const Fo = msP > 0 ? msO / msP : null, Fp = msE > 0 ? msP / msE : null;
    const anova = [
      { source: 'operator', df: dfO, ss: ssO, ms: msO, F: Fo, p: Fo === null ? null : fsf(Fo, dfO, dfP) },
      { source: 'part', df: dfP, ss: ssP, ms: msP, F: Fp, p: Fp === null ? null : fsf(Fp, dfP, dfE) },
      { source: 'repeatability', df: dfE, ss: ssE, ms: msE, F: null, p: null }, { source: 'total', df: values.length - 1, ss: ssT },
    ];
    const raw = { repeatability: msE, interaction: 0, operator: (msO - msP) / (p * r), part: (msP - msE) / r };
    const negative = {}, v = {};
    for (const [k, val] of Object.entries(raw)) { if (val < 0) negative[k] = val; v[k] = Math.max(0, val); }
    const T = (c, ms, df) => ({ c, ms, df });
    const iv = {
      repeatability: chiInterval(msE, dfE, confidence),
      part: mls([T(1 / r, msP, dfP), T(-1 / r, msE, dfE)], confidence),
      operator: mls([T(1 / (p * r), msO, dfO), T(-1 / (p * r), msP, dfP)], confidence),
      grr: mls([T(1 / (p * r), msO, dfO), T(-1 / (p * r), msP, dfP), T(1, msE, dfE)], confidence),
      total: mls([T(1 / (p * r), msO, dfO), T((p - 1) / (p * r), msP, dfP), T((r - 1) / r, msE, dfE)], confidence),
    };
    iv.reproducibility = iv.operator;
    const sm = summarise(v, multiplier, tolerance, iv);
    return { design: 'nested', method: 'anova', balanced: true, parts: p, operators: o, replicates: r, anova, pooled: false, components: sm.components, negative, multiplier, tolerance, confidence, ndc: sm.ndc, ndcRaw: sm.ndcRaw };
  }
  return { gaugeRR, mls, ratioCrossed }; // mls exported for the symmetry test, ratioCrossed for the coverage simulation
}
