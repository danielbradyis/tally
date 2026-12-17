// Tally engine, results: genotype x environment tools (catalogue rows 3.15 part c, 3.22 and 3.26 WAASB), statistics batch 17.
// MIT, Copyright (c) 2026 Daniel Brady. Clean-room, from the published definitions only; no code from agricolae, metan,
// GGEBiplotGUI or ASReml (their published numbers may be used in tests only):
//   AMMI: Gauch (1988) Biometrics 44:705 and Zobel, Wright and Gauch (1988) Agron J 80:388 (two-way ANOVA, then the singular
//     value decomposition of the interaction; axis k carries r s_k^2 of the interaction sum of squares, s_k a singular value
//     of the cell-mean interaction matrix); Gollob (1968) Psychometrika 33:73 (axis k df g + e - 1 - 2k, F against error).
//   GGE biplot: Yan, Hunt, Ma and Szlavnics (2000) Crop Sci 40:597; Yan (2002) Agron J 94:990 (singular value partitioning).
//   Finlay and Wilkinson (1963) Aust J Agric Res 14:742 (regression of each genotype on the environment mean).
//   WAASB: Olivoto, Lucio, da Silva, Marchioro, de Souza and Jost (2019) Agron J 111:2949 (singular value decomposition of
//     the BLUPs of the interaction from a mixed model; WAASB_i = sum_k |IPCA_ik EP_k| / sum_k EP_k; WAASBY).
//   FA(k): Smith, Cullis and Thompson (2001) Biometrics 57:1138 (genotype effects in environments with variance
//     Lambda Lambda' + Psi, heterogeneous residual variances), fitted by REML (Patterson and Thompson 1971).
//
// Input of every function: { genotype, environment, y, replicate (optional: block or replicate within environment) },
// one row per plot (labels strings or finite numbers). Shared refusals { ok: false, analysis, reason }: data_missing,
// lengths_differ, too_large, missing_values (row), values_not_numbers (row), values_too_large (row), bad_label (row),
// too_few_genotypes, too_few_environments, missing_cells (genotype, environment; not FA), no_variation (every value equal,
// or differing only by rounding: zerotest.mjs).
//
// ammi(input, { axes }): balanced data (every cell the same number of plots r; with `replicate`, every genotype once in
//   every replicate of every environment, else `unbalanced`). ANOVA: environments, replicates within environments (when
//   given), genotypes, interaction, error (needs r >= 2), total. Environments are tested against replicates within
//   environments when these are given, else against error; genotypes, interaction and each axis against error. Axes:
//   singular value, sum of squares r s_k^2, share of the interaction, Gollob df, MS, F, P; `axes` (default every axis
//   with df > 0) are kept and the rest of the interaction is the residual row. Scores u_k sqrt(s_k) (genotypes) and
//   v_k sqrt(s_k) (environments); the sign of an axis is arbitrary (set so the largest genotype score is positive).
//   An interaction that is only rounding has no axes (ipcaReason no_interaction); error that is only rounding is
//   refused (no_residual_variation). With r = 1 the F tests are withheld (fReason no_replicates).
// gge_biplot(input, { scaling, partition }): cell means centred on each environment mean (G + GE); scaling 'none'
//   (default) or 'sd' (each environment divided by its SD over genotypes, n - 1); partition 'symmetric' (default:
//   genotypes U S^0.5, environments V S^0.5), 'genotype' (U S, V; genotype-focused) or 'environment' (U, V S). Components
//   min(g - 1, e), each with singular value and share of the sum of squares; the sign of a component is arbitrary (set so
//   the environment coordinates sum to a positive number). Refusals: no_genotype_variation, environment_without_spread.
// finlay_wilkinson(input, { log, level }): cell means (natural logs of the cell means when log: true; needs every cell
//   mean > 0, else log_needs_positive). Per genotype: slope b on the environment mean, intercept, SE, level interval and
//   t for b = 1 on e - 2 df, R^2, residual MS. The mean slope is 1. Deviations that are only rounding: t, P and the
//   interval null (tReason no_deviation_from_line).
// waasb(input, { weightResponse, higherIsBetter, axes }): needs 2 or more plots in some cell (else no_replicates). Mixed
//   model by REML (../mixed/mixed.mjs): y = environment (or replicate within environment, when given) fixed + genotype
//   random + genotype x environment random + error. The g x e matrix of interaction BLUPs is decomposed; IPCA_ik =
//   u_ik sqrt(s_k), EP_k = s_k^2 / sum s^2 (all axes, or the first `axes`); WAASB as Olivoto et al. (2019) eq. 3 (smaller is
//   more stable). WAASBY = (rY wY + rW (100 - wY)) / 100 with rY the genotype means rescaled to 0 to 100 (lowest 0, or
//   highest 0 when higherIsBetter is false) and rW the WAASB rescaled to 100 (most stable) to 0; weightResponse wY
//   (0 to 100, default 50). An interaction variance at zero gives WAASB 0 for all and rW, WAASBY null (waasbyReason
//   no_interaction_variance). Refusal fit_failed (detail) when the mixed model cannot be fitted.
// fa_model(input, { factors }): factors 1 (default) or 2; needs e >= 3 (FA1) or e >= 5 (FA2) and, in every environment,
//   some genotype with 2 or more plots (else no_replicates_in_environment, environment). Missing cells allowed (every
//   genotype in at least one environment). Fixed: environment (or replicate within environment). Random: genotype effects
//   u_i (one per environment) with Var(u_i) = Lambda Lambda' + Psi; residual variance per environment. REML criterion
//   -2 log L_R = (n - p) log 2 pi + log |V| + log |X' V^-1 X| + r' V^-1 r, minimised by BFGS with the exact gradient
//   (mlkit.mjs) from 4 + e starts (moment estimates, rescaled, and one Heywood start per environment: the REML surface has
//   local minima), every start run; unless two or more converged starts reach the best value the fit is refused
//   (did_not_converge). Loadings rotated to orthogonal columns
//   (Lambda = U S V', reported U S; each column's sign set so its sum is positive) with the factor-score BLUPs rotated
//   the same way. Returned: loadings, specific and genetic variances, residual variances, % of genetic variance explained
//   per environment and in all, genetic correlations, genotype BLUPs and predicted means (environment mean + BLUP; the
//   environment mean averages its replicate effects with equal weights), REML criterion, parameters and AIC; environments
//   whose specific variance is at zero (Psi_j <= 1e-6 G_jj, a Heywood case) are listed.
// Work caps: 1,000,000 rows, 100,000 cells, 2,000 genotypes or environments on the smaller side; WAASB and FA 50
//   environments, FA sum over genotypes of (plots of the genotype)^3 up to 2e8 (too_large).
import { refuse, isList, plain, fin, MAX_SIZE } from './sbkit.mjs';
import { rssIsZero, ssIsZero } from './zerotest.mjs';
import { readLabels } from './gxestability.mjs';
import { cholesky, cholSolve, cholLogDet } from './sb10kit.mjs';
import { minimise } from './mlkit.mjs';

const LOG2PI = Math.log(2 * Math.PI);

// shared reader: plots -> labels, cell counts and means
function readPlots(ID, input, { cells = true } = {}) {
  const q = plain(input) ? input : {};
  const { genotype: G, environment: E, y: Y, replicate: R } = q;
  if (!isList(G) || !isList(E) || !isList(Y)) return { bad: refuse(ID, 'data_missing') };
  const n = Y.length;
  if (G.length !== n || E.length !== n || (R !== undefined && R !== null && (!isList(R) || R.length !== n))) return { bad: refuse(ID, 'lengths_differ') };
  if (n > 1e6) return { bad: refuse(ID, 'too_large') };
  for (let i = 0; i < n; i++) {
    const v = Y[i];
    if (v === null || v === undefined || (typeof v === 'number' && Number.isNaN(v))) return { bad: refuse(ID, 'missing_values', { row: i }) };
    if (!fin(v)) return { bad: refuse(ID, 'values_not_numbers', { row: i }) };
    if (Math.abs(v) > MAX_SIZE) return { bad: refuse(ID, 'values_too_large', { row: i }) };
  }
  const gl = readLabels(ID, G, n); if (!gl.codes) return { bad: gl };
  const el = readLabels(ID, E, n); if (!el.codes) return { bad: el };
  let rl = null;
  if (R !== undefined && R !== null) { rl = readLabels(ID, R, n); if (!rl.codes) return { bad: rl }; }
  const g = gl.names.length, e = el.names.length;
  if (g < 3) return { bad: refuse(ID, 'too_few_genotypes', { min: 3 }) };
  if (e < 3) return { bad: refuse(ID, 'too_few_environments', { min: 3 }) };
  if (g * e > 1e5 || Math.min(g, e) > 2000) return { bad: refuse(ID, 'too_large') };
  const y = Float64Array.from(Y);
  let tss = 0, m = 0; for (const v of y) m += v / n; for (const v of y) tss += (v - m) ** 2;
  if (ssIsZero(tss, y)) return { bad: refuse(ID, 'no_variation') };
  const cnt = new Float64Array(g * e), tot = new Float64Array(g * e);
  for (let i = 0; i < n; i++) { const c = gl.codes[i] * e + el.codes[i]; cnt[c]++; tot[c] += y[i]; }
  if (cells) for (let c = 0; c < g * e; c++) if (!cnt[c]) return { bad: refuse(ID, 'missing_cells', { genotype: gl.names[Math.floor(c / e)], environment: el.names[c % e] }) };
  const M = Array.from({ length: g }, (_, i) => Array.from({ length: e }, (_, j) => (cnt[i * e + j] ? tot[i * e + j] / cnt[i * e + j] : NaN)));
  return { n, y, gl, el, rl, g, e, cnt, tot, M, tss };
}

const colMeans = (M, g, e) => Array.from({ length: e }, (_, j) => { let s = 0; for (let i = 0; i < g; i++) s += M[i][j]; return s / g; });
const rowMeans = (M, e) => M.map(r => { let s = 0; for (let j = 0; j < e; j++) s += r[j]; return s / e; });
const mean = a => { let s = 0; for (const v of a) s += v; return s / a.length; };

export function createGxe({ la, dist, mixed }) {
  // ---------------------------------------------------------------- AMMI
  function ammi(input, options = {}) {
    const ID = 'ammi', o = plain(options) ? options : {};
    const P = readPlots(ID, input); if (P.bad) return P.bad;
    const { n, y, gl, el, rl, g, e, cnt, M, tss } = P;
    const r = cnt[0];
    for (let c = 1; c < g * e; c++) if (cnt[c] !== r) return refuse(ID, 'unbalanced');
    let repOf = null, nr = 0;
    if (rl) {
      // every genotype once in every replicate of every environment: replicate labels are read within environments
      const seen = new Map(); repOf = new Int32Array(n);
      for (let i = 0; i < n; i++) {
        const key = el.codes[i] + '\u0000' + rl.codes[i];
        let k = seen.get(key); if (k === undefined) { k = seen.size; seen.set(key, k); }
        repOf[i] = k;
      }
      nr = seen.size;
      if (nr !== e * r) return refuse(ID, 'unbalanced');
      const hit = new Uint8Array(nr * g);
      for (let i = 0; i < n; i++) { const h = repOf[i] * g + gl.codes[i]; if (hit[h]) return refuse(ID, 'unbalanced'); hit[h] = 1; }
    }
    const kMax = Math.min(g - 1, e - 1);
    let axes = o.axes === undefined ? null : o.axes;
    if (axes !== null && !(Number.isInteger(axes) && axes >= 1 && axes <= kMax)) return refuse(ID, 'bad_axes', { max: kMax });
    const em = colMeans(M, g, e), gm = rowMeans(M, e), grand = mean(em);
    const Z = M.map((row, i) => row.map((v, j) => v - gm[i] - em[j] + grand));
    let ssE = 0, ssG = 0, ssGE = 0;
    for (const v of em) ssE += (v - grand) ** 2; ssE *= g * r;
    for (const v of gm) ssG += (v - grand) ** 2; ssG *= e * r;
    for (const row of Z) for (const v of row) ssGE += v * v; ssGE *= r;
    let ssR = null, dfR = null, sse = 0;
    if (rl) {
      const rs = new Float64Array(nr), renv = new Int32Array(nr);
      for (let i = 0; i < n; i++) { rs[repOf[i]] += y[i] / g; renv[repOf[i]] = el.codes[i]; }
      ssR = 0; for (let k = 0; k < nr; k++) ssR += g * (rs[k] - em[renv[k]]) ** 2;
      dfR = e * (r - 1);
      for (let i = 0; i < n; i++) { const d = y[i] - M[gl.codes[i]][el.codes[i]] - rs[repOf[i]] + em[el.codes[i]]; sse += d * d; }
    } else for (let i = 0; i < n; i++) { const d = y[i] - M[gl.codes[i]][el.codes[i]]; sse += d * d; }
    const dfe = rl ? e * (g - 1) * (r - 1) : g * e * (r - 1);
    const hasErr = dfe > 0;
    if (hasErr && rssIsZero(sse, tss)) return refuse(ID, 'no_residual_variation');
    const mse = hasErr ? sse / dfe : null;
    const row = (source, ss, df, against) => {
      const ms = df > 0 ? ss / df : null, out = { source, df, ss, ms, F: null, p: null };
      if (against && ms !== null && against.ms > 0) { out.F = ms / against.ms; out.p = dist.fSf(out.F, df, against.df); }
      else if (!hasErr && !against) out.fReason = 'no_replicates';
      return out;
    };
    const errRow = hasErr ? { ms: mse, df: dfe } : null;
    const repRow = rl && dfR > 0 && ssR > 0 ? { ms: ssR / dfR, df: dfR } : null;
    const anova = [row('environments', ssE, e - 1, rl ? repRow : errRow)];
    if (rl) anova.push(row('replicates_within_environments', ssR, dfR, errRow));
    anova.push(row('genotypes', ssG, g - 1, errRow), row('interaction', ssGE, (g - 1) * (e - 1), errRow));
    if (hasErr) anova.push({ source: 'error', df: dfe, ss: sse, ms: mse });
    anova.push({ source: 'total', df: n - 1, ss: tss });
    for (const a of anova) if (a.fReason === undefined) delete a.fReason;
    const additive = rssIsZero(ssGE, tss);
    const base = { ok: true, analysis: ID, genotypes: g, environments: e, replicates: r, grandMean: grand, anova,
      genotypeMeans: gl.names.map((name, i) => ({ genotype: name, mean: gm[i] })), environmentMeans: el.names.map((name, j) => ({ environment: name, mean: em[j] })),
      method: 'two-way ANOVA; SVD of the cell-mean interaction matrix; axis k: sum of squares r s_k^2, Gollob df g + e - 1 - 2k, F against error' };
    if (additive) return { ...base, ipca: [], genotypeScores: [], environmentScores: [], ipcaReason: 'no_interaction' };
    const sv = la.svd(Z), K = kMax;
    if (axes === null) axes = K;
    const ipca = [], gs = gl.names.map(name => ({ genotype: name, scores: [] })), es = el.names.map(name => ({ environment: name, scores: [] }));
    let kept = 0, keptDf = 0;
    for (let k = 0; k < K; k++) {
      const s = sv.s[k], ss = r * s * s, df = g + e - 1 - 2 * (k + 1);
      let u = sv.U.map(rw => rw[k]), v = sv.V.map(rw => rw[k]);
      let big = 0; for (const x of u) if (Math.abs(x) > Math.abs(big)) big = x;
      if (big < 0) { u = u.map(x => -x); v = v.map(x => -x); }
      const rt = Math.sqrt(s);
      u.forEach((x, i) => gs[i].scores.push(x * rt)); v.forEach((x, j) => es[j].scores.push(x * rt));
      const a = { axis: k + 1, singularValue: s, ss, share: ss / ssGE, df, ms: df > 0 ? ss / df : null, F: null, p: null };
      if (hasErr && df > 0) { a.F = a.ms / mse; a.p = dist.fSf(a.F, df, dfe); } else if (!hasErr) a.fReason = 'no_replicates';
      ipca.push(a);
      if (k < axes) { kept += ss; keptDf += df; }
    }
    const resDf = (g - 1) * (e - 1) - keptDf, resSs = Math.max(0, ssGE - kept);
    const residual = { source: 'interaction_residual', axesKept: axes, df: resDf, ss: resSs, ms: resDf > 0 ? resSs / resDf : null, F: null, p: null };
    if (hasErr && resDf > 0 && !rssIsZero(resSs, tss)) { residual.F = residual.ms / mse; residual.p = dist.fSf(residual.F, resDf, dfe); }
    return { ...base, ipca, interactionResidual: residual, genotypeScores: gs, environmentScores: es };
  }

  // ---------------------------------------------------------------- GGE biplot
  function ggeBiplot(input, options = {}) {
    const ID = 'gge_biplot', o = plain(options) ? options : {};
    const scaling = o.scaling === undefined ? 'none' : o.scaling, partition = o.partition === undefined ? 'symmetric' : o.partition;
    if (!['none', 'sd'].includes(scaling)) return refuse(ID, 'bad_scaling');
    const f = { symmetric: 0.5, genotype: 1, environment: 0 }[partition];
    if (!['symmetric', 'genotype', 'environment'].includes(partition)) return refuse(ID, 'bad_partition');
    const P = readPlots(ID, input); if (P.bad) return P.bad;
    const { gl, el, g, e, M } = P;
    const em = colMeans(M, g, e);
    const D = M.map(row => row.map((v, j) => v - em[j]));
    let sD = 0; for (const row of D) for (const v of row) sD += v * v;
    if (ssIsZero(sD, M.flat())) return refuse(ID, 'no_genotype_variation');
    const sdj = new Array(e).fill(1);
    if (scaling === 'sd') for (let j = 0; j < e; j++) {
      let s = 0; for (let i = 0; i < g; i++) s += D[i][j] ** 2;
      if (ssIsZero(s, M.map(rw => rw[j]))) return refuse(ID, 'environment_without_spread', { environment: el.names[j] });
      sdj[j] = Math.sqrt(s / (g - 1));
      for (let i = 0; i < g; i++) D[i][j] /= sdj[j];
    }
    const sv = la.svd(D), K = Math.min(g - 1, e);
    let tot = 0; for (const s of sv.s) tot += s * s;
    const comps = [], gc = gl.names.map(name => ({ genotype: name, coordinates: [] })), ec = el.names.map(name => ({ environment: name, coordinates: [] }));
    for (let k = 0; k < K; k++) {
      const s = sv.s[k];
      let u = sv.U.map(rw => rw[k]), v = sv.V.map(rw => rw[k]);
      if (v.reduce((a, b) => a + b, 0) < 0) { u = u.map(x => -x); v = v.map(x => -x); }
      const sg = s ** f, se = s ** (1 - f);
      u.forEach((x, i) => gc[i].coordinates.push(x * sg)); v.forEach((x, j) => ec[j].coordinates.push(x * se));
      comps.push({ component: k + 1, singularValue: s, share: s * s / tot });
    }
    return { ok: true, analysis: ID, genotypes: g, environments: e, scaling, partition, components: comps, genotypeCoordinates: gc, environmentCoordinates: ec,
      environmentMeans: el.names.map((name, j) => ({ environment: name, mean: em[j], ...(scaling === 'sd' ? { sd: sdj[j] } : {}) })),
      method: 'cell means centred on each environment mean; SVD; singular value partitioning ' + partition };
  }

  // ---------------------------------------------------------------- Finlay-Wilkinson
  function finlayWilkinson(input, options = {}) {
    const ID = 'finlay_wilkinson', o = plain(options) ? options : {};
    const level = o.level === undefined ? 0.95 : o.level, log = o.log === undefined ? false : o.log;
    if (!(typeof level === 'number' && level > 0.5 && level < 1)) return refuse(ID, 'bad_level');
    if (typeof log !== 'boolean') return refuse(ID, 'bad_log');
    const P = readPlots(ID, input); if (P.bad) return P.bad;
    const { gl, el, g, e } = P;
    let M = P.M;
    if (log) { if (M.some(rw => rw.some(v => !(v > 0)))) return refuse(ID, 'log_needs_positive'); M = M.map(rw => rw.map(Math.log)); }
    const em = colMeans(M, g, e), grand = mean(em);
    let sxx = 0; for (const v of em) sxx += (v - grand) ** 2;
    if (ssIsZero(sxx, em)) return refuse(ID, 'no_environment_spread');
    const df = e - 2, tq = dist.tInv(1 - (1 - level) / 2, df);
    const genotypes = gl.names.map((name, i) => {
      const gmi = mean(M[i]);
      let sxy = 0, syy = 0;
      for (let j = 0; j < e; j++) { sxy += (em[j] - grand) * (M[i][j] - gmi); syy += (M[i][j] - gmi) ** 2; }
      const b = sxy / sxx, a = gmi - b * grand;
      let rss = 0; for (let j = 0; j < e; j++) rss += (M[i][j] - a - b * em[j]) ** 2;
      const noDev = rssIsZero(rss, syy + sxx * b * b);
      const resMs = noDev ? 0 : rss / df, se = Math.sqrt(resMs / sxx), t = noDev ? null : (b - 1) / se;
      const out = { genotype: name, mean: gmi, intercept: a, slope: b, seSlope: se, ci: noDev ? null : [b - tq * se, b + tq * se],
        tSlopeIs1: t, pSlopeIs1: t === null ? null : dist.tTwoSided(t, df), r2: syy > 0 ? Math.min(1, b * b * sxx / syy) : null, residualMs: resMs };
      if (noDev) out.tReason = 'no_deviation_from_line';
      return out;
    });
    return { ok: true, analysis: ID, genotypes, environments: el.names.map((name, j) => ({ environment: name, mean: em[j] })), grandMean: grand, df, level, log,
      method: 'regression of each genotype cell mean on the environment mean' + (log ? ' (natural logs of the cell means)' : '') };
  }

  // ---------------------------------------------------------------- WAASB
  function waasb(input, options = {}) {
    const ID = 'waasb', o = plain(options) ? options : {};
    const wY = o.weightResponse === undefined ? 50 : o.weightResponse, hib = o.higherIsBetter === undefined ? true : o.higherIsBetter;
    if (!(fin(wY) && wY >= 0 && wY <= 100)) return refuse(ID, 'bad_weight_response');
    if (typeof hib !== 'boolean') return refuse(ID, 'bad_higher_is_better');
    const P = readPlots(ID, input); if (P.bad) return P.bad;
    const { n, y, gl, el, rl, g, e, cnt, M } = P;
    if (e > 50) return refuse(ID, 'too_large');
    if (!cnt.some(c => c >= 2)) return refuse(ID, 'no_replicates');
    const K = Math.min(g, e);
    const axesOpt = o.axes === undefined ? null : o.axes;
    if (axesOpt !== null && !(Number.isInteger(axesOpt) && axesOpt >= 1 && axesOpt <= K)) return refuse(ID, 'bad_axes', { max: K });
    const data = { y: Array.from(y), gen: [], ge: [], fx: [] };
    for (let i = 0; i < n; i++) {
      const gi = gl.codes[i], ej = el.codes[i];
      data.gen.push('g' + gi); data.ge.push('g' + gi + 'e' + ej);
      data.fx.push(rl ? 'e' + ej + 'r' + rl.codes[i] : 'e' + ej);
    }
    let fit;
    try { fit = mixed.fit({ response: 'y', terms: ['fx'], intercept: true, random: [{ group: 'gen' }, { group: 'ge' }] }, data); }
    catch (err) { return refuse(ID, 'fit_failed', { detail: String(err && err.message || err).slice(0, 200) }); }
    if (!fit.ok) return refuse(ID, 'fit_failed', { detail: String(fit.reason).slice(0, 200) });
    const re = mixed.ranef(fit);
    const B = Array.from({ length: g }, () => new Array(e).fill(0)), gBlup = new Array(g).fill(0);
    const geAt = new Map(); for (let i = 0; i < g; i++) for (let j = 0; j < e; j++) geAt.set('g' + i + 'e' + j, [i, j]);
    re[1].levels.forEach((lv, l) => { const at = geAt.get(String(lv)); if (at) B[at[0]][at[1]] = re[1].values[l][0]; });
    re[0].levels.forEach((lv, l) => { const i = Number(String(lv).slice(1)); gBlup[i] = re[0].values[l][0]; });
    const vG = fit.varcomp[0].cov[0][0], vGE = fit.varcomp[1].cov[0][0], vE = fit.sigma2;
    const gm = rowMeans(M, e);
    let sB = 0; for (const rw of B) for (const v of rw) sB += v * v;
    const noGE = !(vGE > 0) || !(sB > 0) || rssIsZero(sB, P.tss);
    const scores = gl.names.map(() => []), ep = [];
    let W;
    if (noGE) W = new Array(g).fill(0);
    else {
      const sv = la.svd(B);
      let tot = 0; for (const s of sv.s) tot += s * s;
      const p = axesOpt === null ? K : axesOpt;
      for (let k = 0; k < p; k++) {
        const s = sv.s[k]; ep.push({ axis: k + 1, singularValue: s, share: s * s / tot });
        for (let i = 0; i < g; i++) scores[i].push(sv.U[i][k] * Math.sqrt(s));
      }
      const sEP = ep.reduce((a, x) => a + x.share, 0);
      W = scores.map(sc => sc.reduce((a, x, k) => a + Math.abs(x * ep[k].share), 0) / sEP);
    }
    const lo = Math.min(...gm), hi = Math.max(...gm), wl = Math.min(...W), wh = Math.max(...W);
    const rY = gm.map(v => (hib ? (v - lo) : (hi - v)) / (hi - lo) * 100);
    const flat = !(wh - wl > 1e-12 * (1 + Math.abs(wh)));
    const rW = flat ? null : W.map(v => (wh - v) / (wh - wl) * 100);
    const rank = arr => { const idx = arr.map((v, i) => i).sort((a, b) => arr[a] - arr[b]); const out = new Array(arr.length); idx.forEach((i, k) => { out[i] = k + 1; }); return out; };
    const wr = rank(W), wyv = rW === null ? null : rY.map((v, i) => (v * wY + rW[i] * (100 - wY)) / 100);
    const wyr = wyv === null ? null : rank(wyv.map(v => -v));
    const genotypes = gl.names.map((name, i) => ({ genotype: name, mean: gm[i], blup: gBlup[i], ipca: scores[i], waasb: W[i], waasbRank: wr[i],
      rY: rY[i], rW: rW === null ? null : rW[i], waasby: wyv === null ? null : wyv[i], waasbyRank: wyr === null ? null : wyr[i] }));
    const out = { ok: true, analysis: ID, genotypes, ipca: ep, interactionBlups: B, weightResponse: wY, higherIsBetter: hib,
      variance: { genotype: vG, interaction: vGE, residual: vE }, singular: fit.singular, criterion: fit.criterion,
      method: 'REML: environment' + (rl ? ' and replicate within environment' : '') + ' fixed, genotype and genotype x environment random; SVD of the interaction BLUPs; Olivoto et al. (2019)' };
    if (noGE || flat) out.waasbyReason = 'no_interaction_variance';
    return out;
  }

  // ---------------------------------------------------------------- FA(k) by REML
  function faModel(input, options = {}) {
    const ID = 'fa_model', o = plain(options) ? options : {};
    const k = o.factors === undefined ? 1 : o.factors;
    if (k !== 1 && k !== 2) return refuse(ID, 'bad_factors');
    const P = readPlots(ID, input, { cells: false }); if (P.bad) return P.bad;
    const { n, y, gl, el, rl, g, e, cnt } = P;
    if (e > 50) return refuse(ID, 'too_large');
    if (k === 2 && e < 5) return refuse(ID, 'too_few_environments', { min: 5 });
    // within-cell variance per environment (start values; also the replicate check)
    const wss = new Float64Array(e), wdf = new Float64Array(e);
    const cm = new Float64Array(g * e); for (let c = 0; c < g * e; c++) cm[c] = cnt[c] ? P.tot[c] / cnt[c] : NaN;
    for (let t = 0; t < n; t++) { const c = gl.codes[t] * e + el.codes[t]; wss[el.codes[t]] += (y[t] - cm[c]) ** 2; }
    for (let c = 0; c < g * e; c++) if (cnt[c]) wdf[c % e] += cnt[c] - 1;
    for (let j = 0; j < e; j++) if (!(wdf[j] > 0)) return refuse(ID, 'no_replicates_in_environment', { environment: el.names[j] });
    // fixed levels: environment, or replicate within environment
    const lvMap = new Map(), lev = new Int32Array(n), levEnv = [];
    for (let t = 0; t < n; t++) {
      const key = rl ? el.codes[t] + '\u0000' + rl.codes[t] : String(el.codes[t]);
      let l = lvMap.get(key); if (l === undefined) { l = lvMap.size; lvMap.set(key, l); levEnv.push(el.codes[t]); }
      lev[t] = l;
    }
    const p = lvMap.size;
    // standardise y (the model is the same in other units; variances map back by sd^2)
    let my = 0; for (const v of y) my += v / n;
    let vy = 0; for (const v of y) vy += (v - my) ** 2; const sdY = Math.sqrt(vy / (n - 1));
    const ys = Float64Array.from(y, v => (v - my) / sdY);
    // plots grouped by genotype
    const byG = Array.from({ length: g }, () => []);
    for (let t = 0; t < n; t++) byG[gl.codes[t]].push(t);
    let work = 0; for (const b of byG) work += b.length ** 3;
    if (work > 2e8) return refuse(ID, 'too_large');
    for (let j = 0; j < e; j++) { wss[j] /= sdY * sdY; }
    // parameters: free loadings (row j, column l <= j), then sqrt Psi (e), then sqrt residual variance (e)
    const lamIdx = []; for (let j = 0; j < e; j++) for (let l = 0; l < k; l++) if (l <= j) lamIdx.push([j, l]);
    const nL = lamIdx.length, npar = nL + 2 * e;
    const unpack = th => {
      const L = Array.from({ length: e }, () => new Array(k).fill(0));
      lamIdx.forEach(([j, l], a) => { L[j][l] = th[a]; });
      const ps = th.slice(nL, nL + e), ss = th.slice(nL + e);
      return { L, ps, ss };
    };
    const Gof = (L, ps) => Array.from({ length: e }, (_, a) => Array.from({ length: e }, (_, b) => {
      let s = 0; for (let l = 0; l < k; l++) s += L[a][l] * L[b][l]; return s + (a === b ? ps[a] * ps[a] : 0);
    }));
    // criterion and (when wanted) its gradient and the pieces for the BLUPs
    function evalAt(th, want) {
      const { L, ps, ss } = unpack(th), G = Gof(L, ps);
      const A = Array.from({ length: p }, () => new Float64Array(p)), bv = new Float64Array(p);
      const per = []; let logdet = 0;
      for (let i = 0; i < g; i++) {
        const pl = byG[i], m = pl.length;
        const V = Array.from({ length: m }, (_, a) => Float64Array.from({ length: m }, (_, b) => G[el.codes[pl[a]]][el.codes[pl[b]]] + (a === b ? ss[el.codes[pl[a]]] ** 2 : 0)));
        const C = cholesky(V); if (!C) return null;
        logdet += cholLogDet(C);
        const Vi = Array.from({ length: m }, (_, a) => { const u = new Float64Array(m); u[a] = 1; return cholSolve(C, u); });
        const yi = Float64Array.from(pl, t => ys[t]), viy = cholSolve(C, yi);
        for (let a = 0; a < m; a++) { const la_ = lev[pl[a]]; bv[la_] += viy[a]; for (let b = 0; b < m; b++) A[la_][lev[pl[b]]] += Vi[a][b]; }
        per.push({ pl, Vi });
      }
      const CA = cholesky(A); if (!CA) return null;
      const beta = cholSolve(CA, bv), ldA = cholLogDet(CA);
      let quad = 0;
      for (const q of per) {
        const r = q.pl.map(t => ys[t] - beta[lev[t]]);
        q.qv = q.Vi.map(row => { let s = 0; for (let b = 0; b < row.length; b++) s += row[b] * r[b]; return s; });
        for (let a = 0; a < r.length; a++) quad += r[a] * q.qv[a];
      }
      const crit = (n - p) * LOG2PI + logdet + ldA + quad;
      if (!want) return { crit };
      const Ainv = Array.from({ length: p }, (_, j) => { const u = new Float64Array(p); u[j] = 1; return cholSolve(CA, u); });
      const S = Array.from({ length: e }, () => new Float64Array(e)), Rg = new Float64Array(e);
      for (const q of per) {
        const { pl, Vi, qv } = q, m = pl.length;
        // W = Vi X (m x p, local levels only)
        const loc = [...new Set(pl.map(t => lev[t]))];
        const W = Vi.map(row => loc.map(l => { let s = 0; for (let b = 0; b < m; b++) if (lev[pl[b]] === l) s += row[b]; return s; }));
        const WA = W.map(row => loc.map((_, c) => { let s = 0; for (let d = 0; d < loc.length; d++) s += row[d] * Ainv[loc[d]][loc[c]]; return s; }));
        for (let a = 0; a < m; a++) {
          const ja = el.codes[pl[a]];
          for (let b = 0; b < m; b++) {
            const jb = el.codes[pl[b]];
            let h = 0; for (let c = 0; c < loc.length; c++) h += WA[a][c] * W[b][c];
            S[ja][jb] += Vi[a][b] - h - qv[a] * qv[b];
            if (a === b) Rg[ja] += Vi[a][a] - h - qv[a] * qv[a];
          }
        }
      }
      const grad = new Array(npar).fill(0);
      lamIdx.forEach(([j, l], a) => { let s = 0; for (let c = 0; c < e; c++) s += S[j][c] * L[c][l]; grad[a] = 2 * s; });
      for (let j = 0; j < e; j++) { grad[nL + j] = 2 * ps[j] * S[j][j]; grad[nL + e + j] = 2 * ss[j] * Rg[j]; }
      return { crit, grad, beta, per, G, L, ps, ss };
    }
    const f = th => { const r = evalAt(th, false); return r ? r.crit : Infinity; };
    const gr = th => { const r = evalAt(th, true); return r ? r.grad : th.map(() => NaN); };
    // starts from moment estimates: residual from within cells; genetic covariance from the cell means
    const s2 = Array.from(wss, (v, j) => v / wdf[j]);
    const Cg = Array.from({ length: e }, () => new Array(e).fill(0));
    for (let a = 0; a < e; a++) for (let b = a; b < e; b++) {
      const rows = []; for (let i = 0; i < g; i++) if (cnt[i * e + a] && cnt[i * e + b]) rows.push(i);
      let v = 0;
      if (rows.length >= 2) {
        const xa = rows.map(i => (cm[i * e + a] - my) / sdY), xb = rows.map(i => (cm[i * e + b] - my) / sdY);
        const ma = mean(xa), mb = mean(xb); for (let t = 0; t < rows.length; t++) v += (xa[t] - ma) * (xb[t] - mb); v /= rows.length - 1;
        if (a === b) { let hr = 0; for (const i of rows) hr += 1 / cnt[i * e + a]; v -= s2[a] * hr / rows.length; }
      }
      Cg[a][b] = Cg[b][a] = v;
    }
    for (let j = 0; j < e; j++) Cg[j][j] = Math.max(Cg[j][j], 0.05 * s2[j] + 1e-3);
    // rotate a two-column loading matrix so the loading of environment 1 on factor 2 is zero (the identifying constraint)
    const rot2 = L => { const [a, b] = L[0], h = Math.hypot(a, b) || 1, c = a / h, s = b / h; return L.map(([x, z]) => [x * c + z * s, -x * s + z * c]); };
    const topVecs = (C, m) => { const ev = la.eigSym(C), o = ev.values.map((v, i) => i).sort((a, b) => ev.values[b] - ev.values[a]);
      return Array.from({ length: e }, (_, j) => o.slice(0, m).map(c => ev.vectors[j][c] * Math.sqrt(Math.max(ev.values[c], 1e-3)))); };
    let L0 = topVecs(Cg, k);
    if (k === 2) L0 = rot2(L0);
    const psiFor = L => Cg.map((rw, j) => Math.sqrt(Math.max(rw[j] - L[j].reduce((a, v) => a + v * v, 0), 0.1 * rw[j])));
    const psi0 = psiFor(L0), sig0 = s2.map(Math.sqrt);
    const pack = (L, ps, ss) => [...lamIdx.map(([j, l]) => L[j][l]), ...ps, ...ss];
    const starts = [pack(L0, psi0, sig0), pack(L0.map(r => r.map(v => 0.5 * v)), psi0.map(v => 1.5 * v + 0.1), sig0),
      pack(L0.map(r => r.map(v => 1.3 * v)), psi0.map(v => 0.5 * v), sig0.map(v => 0.9 * v)), pack(L0.map(r => r.map(v => 0.8 * v)), psi0.map(() => 0.3), sig0.map(v => 1.1 * v))];
    // Heywood starts (batch 17: the REML surface of FA models has local minima, often one with a specific variance at zero):
    // the first factor through each environment j in turn (lambda = C[., j] / sqrt(C[j][j]), Psi_j near zero)
    for (let j = 0; j < e; j++) {
      const l1 = Cg.map(rw => rw[j] / Math.sqrt(Cg[j][j]));
      let L = l1.map(v => [v]);
      if (k === 2) { const Rm = Cg.map((rw, a) => rw.map((v, b) => v - l1[a] * l1[b])), l2 = topVecs(Rm, 1); L = rot2(l1.map((v, a) => [v, l2[a][0]])); }
      const ps = psiFor(L); ps[j] = 0.1 * Math.sqrt(Cg[j][j]);
      starts.push(pack(L, ps, sig0));
    }
    // every start is run (none stops the others); the fit is kept only when two or more converged starts reach the best value
    const runs = starts.map(st => minimise(f, [st], { grad: gr, maxIter: 3000 }));
    let best = null; for (const rn of runs) if (rn.converged && Number.isFinite(rn.value) && (!best || rn.value < best.value)) best = rn;
    const agree = best ? runs.filter(rn => rn.converged && rn.value - best.value <= 1e-6 * (1 + Math.abs(best.value))).length : 0;
    const opt = { converged: !!best, x: best && best.x, iterations: best && best.iterations, starts: { run: runs.length, converged: runs.filter(rn => rn.converged).length, agree } };
    if (!opt.converged || agree < 2) return refuse(ID, 'did_not_converge', { starts: opt.starts });
    const R = evalAt(opt.x, true);
    const s2Y = sdY * sdY;
    // rotate the loadings to orthogonal columns: Lambda = U S V', report U S
    let Lr, Vrot;
    if (k === 1) { const sgn = R.L.reduce((a, r) => a + r[0], 0) < 0 ? -1 : 1; Lr = R.L.map(r => [sgn * r[0]]); Vrot = [[sgn]]; }
    else {
      const sv = la.svd(R.L); Vrot = sv.V.map(r => r.slice());
      Lr = R.L.map(r => [0, 1].map(c => r[0] * Vrot[0][c] + r[1] * Vrot[1][c]));
      for (let c = 0; c < 2; c++) if (Lr.reduce((a, r) => a + r[c], 0) < 0) { for (const r of Lr) r[c] = -r[c]; Vrot[0][c] = -Vrot[0][c]; Vrot[1][c] = -Vrot[1][c]; }
    }
    const G = R.G.map(rw => rw.map(v => v * s2Y)), sdL = Math.sqrt(s2Y);
    const loadings = Lr.map(r => r.map(v => v * sdL)), psi = R.ps.map(v => v * v * s2Y), res = R.ss.map(v => v * v * s2Y);
    let trLL = 0, trG = 0;
    const environments = el.names.map((name, j) => {
      const ll = loadings[j].reduce((a, v) => a + v * v, 0); trLL += ll; trG += G[j][j];
      const envMean = (() => { let s = 0, c = 0; for (let l = 0; l < p; l++) if (levEnv[l] === j) { s += R.beta[l]; c++; } return my + sdY * s / c; })();
      return { environment: name, mean: envMean, loadings: loadings[j], specificVariance: psi[j], geneticVariance: G[j][j], residualVariance: res[j],
        explainedPercent: G[j][j] > 0 ? 100 * ll / G[j][j] : null };
    });
    const heywood = el.names.filter((_, j) => !(psi[j] > 1e-6 * G[j][j]));
    const corr = G.map((rw, a) => rw.map((v, b) => v / Math.sqrt(G[a][a] * G[b][b])));
    const genotypes = gl.names.map((name, i) => {
      const q = R.per[i], w = new Array(e).fill(0);
      q.pl.forEach((t, a) => { w[el.codes[t]] += q.qv[a]; });
      const u = R.G.map(rw => rw.reduce((s, v, j) => s + v * w[j], 0) * sdY);
      const fs = Array.from({ length: k }, (_, l) => R.L.reduce((s, rw, j) => s + rw[l] * w[j], 0));
      const fr = Array.from({ length: k }, (_, c) => fs.reduce((s, v, l) => s + v * Vrot[l][c], 0));
      return { genotype: name, blup: u, predicted: u.map((v, j) => environments[j].mean + v), scores: fr };
    });
    const crit = R.crit + (n - p) * Math.log(s2Y), nFree = npar;
    return { ok: true, analysis: ID, factors: k, n, genotypes, environments, geneticCorrelation: corr, geneticCovariance: G,
      explainedPercent: trG > 0 ? 100 * trLL / trG : null, heywood, criterion: crit, logLik: -crit / 2, parameters: nFree, aic: crit + 2 * nFree,
      convergence: { iterations: opt.iterations, starts: opt.starts },
      method: 'REML; genotype effects in environments with variance Lambda Lambda\' + Psi (FA' + k + '), residual variance per environment; ' + (rl ? 'replicate within environment' : 'environment') + ' fixed; BFGS with the exact gradient' };
  }

  return { ammi, ggeBiplot, finlayWilkinson, waasb, faModel };
}
