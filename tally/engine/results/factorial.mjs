// Tally engine, results: three factors, and one factor measured in turn on the same units.
// MIT, Copyright (c) 2026 Daniel Brady. Clean-room. Keys, numbers and reason codes only; no visible words.
//
//   threeWay(data, options)    three factors with all interactions, Type III primary (the tester's "three things varied")
//   repeated(groups, options)  three or more conditions in turn on the same units, subject as block,
//                              Huynh-Feldt corrected F (Lecoutre 1991), paired t per pair with Holm
//   mixedAnova(data, options)  groups of different units, each unit measured on every occasion (one factor between
//                              the units, one within them): Type III, Huynh-Feldt on the occasion and the
//                              interaction, the groups compared at each occasion with Holm
//
// Conventions follow twoWay in models.mjs: Type III with sum-to-zero coding, Type II as the sealed
// sensitivity when cells are unequal, the raw scale for a log analysis with equal cells, Dunnett within each
// level the effect is reported at, Holm across the whole family (policy 4.4).
//
// Sphericity (QUESTIONS.md, 2026-11-19, two subagents agreed): Huynh-Feldt epsilon with Lecoutre's correction,
// capped at 1, applied always (no Mauchly gate: no data-driven switching); Greenhouse-Geisser as the sealed
// sensitivity; Mauchly's W shown as information only. Pairwise follow-ups use each pair's own differences
// (separate error; Maxwell and Delaney 2004, ch. 12-13; Keselman 1998), Holm across the family.
import { load as loadResults, pDisplay, resultClass, sortLevels } from './results.mjs';
import { load as loadMvt } from '../distributions/module/tally_mvt.mjs';
import { loadLinalg } from '../linalg/linalg.mjs';
import { createLm } from '../lm/lm.mjs';
import { createEmm } from '../lm/emm.mjs';
import { loadDist } from '../lm/boost-dist.mjs';
import { load as loadBoost } from '../distributions/module/tally_dist.mjs';
import { etaSquaredInterval } from './effectci.mjs';
import { createNct } from './nct.mjs';
import { pooledRule, tableRule } from './normrule.mjs';

const ALPHA = 0.05, LEVEL = 0.95;
const sum = a => a.reduce((s, v) => s + v, 0);
const mean = a => sum(a) / a.length;
const variance = a => { const m = mean(a); return sum(a.map(v => (v - m) * (v - m))) / (a.length - 1); };
const median = a => { const s = [...a].sort((x, y) => x - y), h = s.length >> 1; return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2; };
const refuse = (analysis, reason, extra = {}) => ({ ok: false, analysis, reason, ...extra });
const broad = c => (/^C[123]$|C0_difference/.test(c) ? 'difference' : /^C[45]$|C0_inconclusive/.test(c) ? 'inconclusive' : c);
const isNum = v => typeof v === 'number' && Number.isFinite(v);
const keyOf = v => String(v);
const blank = v => v === null || v === undefined || v === '';

// Small dense helpers (matrices of at most a few dozen rows).
const mul = (A, B) => A.map(r => B[0].map((_, j) => r.reduce((s, v, k) => s + v * B[k][j], 0)));
const tr = A => A.reduce((s, r, i) => s + r[i], 0);
const T = A => A[0].map((_, j) => A.map(r => r[j]));
// Solve A x = b by Gaussian elimination with partial pivoting; null when singular. Also gives det.
function solve(A, b) {
  const n = A.length, M = A.map((r, i) => [...r, ...(b ? [b[i]] : [])]);
  let det = 1;
  const scale = Math.max(...A.map(r => Math.max(...r.map(Math.abs)))) || 1;
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    if (Math.abs(M[p][c]) <= 1e-12 * scale) return { x: null, det: 0 };
    if (p !== c) { [M[p], M[c]] = [M[c], M[p]]; det = -det; }
    det *= M[c][c];
    for (let r = c + 1; r < n; r++) { const f = M[r][c] / M[c][c]; for (let j = c; j < M[r].length; j++) M[r][j] -= f * M[c][j]; }
  }
  if (!b) return { x: null, det };
  const x = new Array(n).fill(0);
  for (let r = n - 1; r >= 0; r--) { let s = M[r][n]; for (let j = r + 1; j < n; j++) s -= M[r][j] * x[j]; x[r] = s / M[r][r]; }
  return { x, det };
}
// Orthonormal Helmert contrasts, k x (k - 1).
const helmert = k => Array.from({ length: k }, (_, i) => Array.from({ length: k - 1 }, (_, j) => {
  const m = j + 1; return i < m ? 1 / Math.sqrt(m * (m + 1)) : i === m ? -m / Math.sqrt(m * (m + 1)) : 0; }));

export function createFactorial({ lm, emm, Stats, dist, holm, B, la }) {
  // Sphericity cannot be judged when the covariance of the orthonormal contrasts is singular: R (car's rank check)
  // gives NA epsilons and Tally refuses whole. Relative rule, so the scale of the readings never matters: the smallest
  // eigenvalue at or below 1e-10 of the largest. An exact dependence leaves only rounding (about 1e-16 relative, often
  // far less); 1e-10 is a dependence hidden by noise about 1e-5 of the spread, below any reading's recorded precision.
  // Symmetrised first (the product C' S C carries rounding); a failed decomposition counts as singular (refused, never thrown).
  // Standardised differences (effect-gaps, 5 Dec 2026, Q190: every result shows its effect size): the exact small-sample
  // factor J (Hedges 1981) and the interval by inverting the noncentral t (Steiger and Fouladi 1997; nct.mjs); ci null with
  // ciReason where the noncentral t cannot be computed, never a wrong interval. Method and sources: docs/jobs/effect-gaps-2026-12-05/NOTES.md.
  const J = df => Math.exp(Stats.lnGamma(df / 2) - Math.log(Math.sqrt(df / 2)) - Stats.lnGamma((df - 1) / 2));
  const nct = createNct({ B, Stats });
  const nctCi = (t, df, k, j) => { const q = nct.interval(t, df, LEVEL); return q.limits ? { ci: [q.limits[0] * k * j, q.limits[1] * k * j] } : { ci: null, ciReason: q.ciReason }; };
  const singular = S => { try { const v = la.eigSym(S.map((r, i) => r.map((x, j) => (x + S[j][i]) / 2))).values; return !(v[0] > 1e-10 * v[v.length - 1]); } catch { return true; } };
  function swCheck(res, on) {
    const sw = Stats.shapiroWilk(res);
    if (!sw.ok) return { id: 'residual_shape', method: 'shapiro_wilk', on, outcome: 'not_computable', reason: sw.status || 'not_computable', n: res.length, switchesTest: false };
    return { id: 'residual_shape', method: 'shapiro_wilk', on, statistic: 'W', value: sw.W, p: sw.p, threshold: ALPHA, outcome: sw.state, n: res.length, switchesTest: false };
  }
  const anovaRows = (tab, keep) => keep.map(t => tab.row(t)).map(r => ({ term: r.term, df: r.df, ss: r.ss, F: r.F, p: r.p, shown: pDisplay(r.p).shown }));

  // Wald F for a set of linear functions K beta (rows of K) with the fit's covariance (pooled error).
  function waldF(fit, K) {
    const b = fit.coefficients, est = K.map(k => k.reduce((s, v, j) => s + v * b[j], 0));
    const V = mul(mul(K, fit.cov), T(K)), { x } = solve(V, est);
    if (!x) return { F: NaN, df: [K.length, fit.dfResidual], p: NaN };
    const F = sum(est.map((e, i) => e * x[i])) / K.length;
    return { F, df: [K.length, fit.dfResidual], p: dist.fSf(F, K.length, fit.dfResidual) };
  }

  /** Three factors with every interaction (the tester's "three things varied").
   *  data: columns { [response]: numbers, [factor], [by[0]], [by[1]]: labels, [block]?: labels }, one row per unit.
   *  options: { response, factor (the one compared against its control), by: [second, third], block, log, sesoi,
   *  control (label of `factor`, default the first sorted level), eachLevel (a result in every cell of the other two) }.
   *  Follow-up, highest order first: the three-way interaction present (or eachLevel) -> simple effects of
   *  `factor` in each cell of by[0] x by[1], and the simple interaction factor:by[0] at each level of by[1];
   *  else factor:by[0] and factor:by[1] both present -> each cell; one of them -> each level of that factor;
   *  none -> the main effect averaged over the other two. */
  function threeWay(data, o) {
    o = o && typeof o === 'object' ? o : {};
    const A = 'three_way', { response, factor, block } = o, by = Array.isArray(o.by) ? o.by : [];
    const [B, C] = by;
    if (!data || typeof data !== 'object' || by.length !== 2 || ![response, factor, B, C].every(k => typeof k === 'string' && Array.isArray(data[k]))) return refuse(A, 'bad_columns');
    if (block != null && !Array.isArray(data[block])) return refuse(A, 'bad_columns');
    const names = [response, factor, B, C, ...(block != null ? [block] : [])];
    if (new Set(names).size !== names.length) return refuse(A, 'bad_columns');
    const n = data[response].length, labelCols = names.slice(1).map(k => data[k]);
    if (!labelCols.every(c => c.length === n)) return refuse(A, 'columns_differ_in_length');
    if (labelCols.some(c => c.some(blank))) return refuse(A, 'missing_values');
    if (!data[response].every(isNum)) return refuse(A, 'values_not_numbers');
    const log = !!o.log;
    if (log && data[response].some(v => v <= 0)) return refuse(A, 'log_needs_positive_values');
    const y = log ? data[response].map(Math.log) : data[response].slice();
    const fa = data[factor].map(keyOf), fb = data[B].map(keyOf), fc = data[C].map(keyOf), fk = block != null ? data[block].map(keyOf) : null;
    const lvA = sortLevels([...new Set(fa)]), lvB = sortLevels([...new Set(fb)]), lvC = sortLevels([...new Set(fc)]);
    if (lvA.length < 2 || lvB.length < 2 || lvC.length < 2 || (fk && new Set(fk).size < 2)) return refuse(A, 'a_factor_has_one_level');
    const cells = [];
    for (const a of lvA) for (const b of lvB) for (const c of lvC) {
      const idx = y.map((_, i) => i).filter(i => fa[i] === a && fb[i] === b && fc[i] === c);
      const raw = idx.map(i => data[response][i]), v = idx.map(i => y[i]);
      cells.push({ levels: { [factor]: a, [B]: b, [C]: c }, n: idx.length, mean: idx.length ? mean(raw) : NaN, sd: idx.length > 1 ? Math.sqrt(variance(raw)) : NaN,
        ...(log && idx.length ? { geometricMean: Math.exp(mean(v)) } : {}) });
    }
    if (cells.some(c => c.n === 0)) return refuse(A, 'empty_cell', { cells });
    if (cells.some(c => c.n < 2)) return refuse(A, 'fewer_than_2_per_cell', { cells });
    const ctl = o.control != null ? keyOf(o.control) : lvA[0];
    if (!lvA.includes(ctl)) return refuse(A, 'bad_control');
    const factors = { [factor]: lvA, [B]: lvB, [C]: lvC, ...(block != null ? { [block]: sortLevels([...new Set(fk)]) } : {}) };
    const cols = { y, [factor]: fa, [B]: fb, [C]: fc, ...(block != null ? { [block]: fk } : {}) };
    const AB = factor + ':' + B, AC = factor + ':' + C, BC = B + ':' + C, ABC = factor + ':' + B + ':' + C;
    const terms = [factor, B, C, ...(block != null ? [block] : []), AB, AC, BC, ABC];
    let fit;
    try { fit = lm.fit({ response: 'y', terms, factors }, cols); } catch (e) { return refuse(A, 'model_not_fitted'); }
    if (!(fit.dfResidual > 0)) return refuse(A, 'no_residual_df', { cells });
    if (fit.aliasedTerms && fit.aliasedTerms.length) return refuse(A, 'aliased_terms', { aliased: fit.aliasedTerms.slice() });
    if (!(fit.sigma > 0)) return refuse(A, 'no_spread');
    const t3 = lm.anova(fit, { type: 3 }), t2 = lm.anova(fit, { type: 2 });
    const keep = [ABC, AB, AC, BC, factor, B, C, ...(block != null ? [block] : [])];   // highest order first
    const pr = t => t3.row(t).p < ALPHA;
    const three = pr(ABC), ab = pr(AB), ac = pr(AC);
    // Where the effect of `factor` is reported (the `by` of its contrasts).
    let at, reason;
    if (o.eachLevel) { at = [B, C]; reason = 'asked_each_level'; }
    else if (three) { at = [B, C]; reason = 'three_way_interaction_present'; }
    else if (ab && ac) { at = [B, C]; reason = 'both_two_way_interactions_present'; }
    else if (ab) { at = [B]; reason = 'interaction_present'; }
    else if (ac) { at = [C]; reason = 'interaction_present'; }
    else { at = []; reason = 'no_interaction'; }
    const means = emm.emmeans(fit, [factor, ...at]);
    const k = lvA.length, posA = lab => lvA.indexOf(lab);
    const set = {}, pairs = [];
    for (const t of lvA.filter(a => a !== ctl)) {
      const coef = new Array(k).fill(0); coef[posA(t)] = 1; coef[posA(ctl)] = -1;
      const name = t + '\u0001' + ctl; set[name] = coef; pairs.push({ name, of: [t, ctl] });
    }
    // emm orders the means with `factor` fastest, so within each `by` group the positions are lvA's order.
    let con;
    try { con = emm.contrast(means, set, { by: at.length ? at : undefined, adjust: 'dunnett' }); } catch (e) { return refuse(A, 'contrasts_not_computed'); }
    const kind = log ? 'ratio' : 'difference', tf = v => (log ? Math.exp(v) : v), nul = log ? 1 : 0;
    const rows = con.rows.map(r => {
      const q = pairs.find(x => x.name === r.contrast);
      return { of: q.of, ...(at.length ? { at: Object.fromEntries(at.map(f => [f, keyOf(r.by[f])])) } : {}), estimate: tf(r.estimate), ci: [tf(r.lower), tf(r.upper)],
        simultaneousCi: [tf(r.lowerAdjusted), tf(r.upperAdjusted)], simultaneous: 'dunnett', critical: r.critical, se: r.se, t: r.t, df: r.df, ...pDisplay(r.p), pDunnett: r.pAdjusted };
    });
    const adj = holm(rows.map(r => r.p), rows.length);
    rows.forEach((r, i) => { r.pHolm = adj[i]; r.pHolmShown = pDisplay(adj[i]).shown; r.resultClass = resultClass(r.ci, kind, o.sesoi, adj[i] < ALPHA);
      r.rangeNotAdjustedNote = (r.ci[0] > nul || r.ci[1] < nul) && !(adj[i] < ALPHA); });
    // Simple interactions (pooled error): factor:B at each level of C, Holm across the levels of C.
    let simpleInteractions = null;
    if (at.length === 2) {
      const cm = emm.emmeans(fit, [factor, B, C]), idx = (a, b, c) => cm.rows.findIndex(r => keyOf(r.levels[factor]) === a && keyOf(r.levels[B]) === b && keyOf(r.levels[C]) === c);
      const la = lvA.length, lb = lvB.length;
      simpleInteractions = lvC.map(c => {
        const K = [];
        for (let i = 0; i < la - 1; i++) for (let j = 0; j < lb - 1; j++) {
          const w = [[idx(lvA[i], lvB[j], c), 1], [idx(lvA[i], lvB[lb - 1], c), -1], [idx(lvA[la - 1], lvB[j], c), -1], [idx(lvA[la - 1], lvB[lb - 1], c), 1]];
          K.push(cm.L[0].map((_, p) => sum(w.map(([r, s]) => s * cm.L[r][p]))));
        }
        const w = waldF(fit, K);
        return { term: AB, at: { [C]: c }, F: w.F, df: w.df, ...pDisplay(w.p) };
      });
      const ah = holm(simpleInteractions.map(s => s.p), simpleInteractions.length);
      simpleInteractions.forEach((s, i) => { s.pHolm = ah[i]; s.pHolmShown = pDisplay(ah[i]).shown; });
    }
    const sizes = cells.map(c => c.n), unequal = new Set(sizes).size > 1, ir = t3.row(ABC);
    const out = { ok: true, analysis: A, scale: log ? 'log' : 'raw', factors: { factor, by: [B, C], block: block ?? null }, levels: { [factor]: lvA, [B]: lvB, [C]: lvC }, cells,
      test: { type: 3, coding: 'sum_to_zero', rows: anovaRows(t3, keep), residualDf: fit.dfResidual, sigma: fit.sigma, alpha: ALPHA },
      interaction: { term: ABC, F: ir.F, df: [ir.df, fit.dfResidual], ...pDisplay(ir.p), present: three,
        twoWay: { [AB]: ab, [AC]: ac, [BC]: pr(BC) } },
      effect: { kind, level: LEVEL, report: at.length ? 'simple_effects' : 'main_effect', at, reason,
        family: { adjustment: 'holm', size: rows.length, rule: 'each_against_control', control: ctl }, contrasts: rows,
        ...(simpleInteractions ? { simpleInteractions } : {}) },
      checks: [pooledRule('model_residuals', cells.map(c => c.n), fit.dfResidual, true) || swCheck(fit.residuals, 'model_residuals'),
        { id: 'units_per_cell', statistic: 'smallest_n', value: Math.min(...sizes), outcome: unequal ? 'unequal_cells' : 'equal_cells', switchesTest: false }],
      counts: { total: n, byCell: sizes } };
    if (unequal) {
      // the same class when type 2 leads to the same report: the three-way term agrees and, when neither type finds it
      // and the each-level report was not asked for, the layout the two-way terms give (both, A:B only, A:C only, none)
      // is the same. A two-way term that flips without moving the layout does not count.
      const sig2 = t => t2.row(t).p < ALPHA, three2 = sig2(ABC);
      const layout = (x, y) => (x && y ? 'both' : x ? 'ab' : y ? 'ac' : 'none');
      const differs = three2 !== three ? [ABC]
        : three || o.eachLevel || layout(sig2(AB), sig2(AC)) === layout(ab, ac) ? [] : [AB, AC].filter(t => sig2(t) !== pr(t));
      out.sensitivity = { id: 'type_2', basis: 'catalogue_3_4', result: { type: 2, rows: anovaRows(t2, keep) }, sameClass: differs.length === 0, differs,
        ...(log ? { precedence: 'type_2_before_raw_scale' } : {}) };
    } else if (log) {
      const raw = threeWay(data, { ...o, log: false, sesoi: null });
      const verdict = (res, kd) => res.effect.contrasts.map(r => broad(resultClass(r.ci, kd, null, r.pHolm < ALPHA))).join();
      out.sensitivity = raw.ok ? { id: 'raw_scale', basis: 'policy_9_2', result: { effect: raw.effect, interaction: raw.interaction }, sameClass: verdict(raw, 'difference') === verdict(out, 'ratio') }
        : { id: 'raw_scale', basis: 'policy_9_2', result: null, reason: raw.reason };
    } else out.sensitivity = { id: null, reason: 'equal_cells_type_2_same' };
    return out;
  }

  /** Three or more conditions in turn on the same units (one within-unit factor, unit as block).
   *  groups: [{ name, values }] aligned by unit (value i of every group is unit i), as paired.mjs.
   *  options: { log, sesoi, control (group index; default all pairs) }. Effect of a pair: group j minus group i
   *  (ratio on logs), paired t on that pair's differences, unadjusted and Bonferroni simultaneous intervals, Holm p. */
  function repeated(groups, o) {
    o = o && typeof o === 'object' ? o : {};
    const A = 'repeated', log = !!o.log;
    if (!Array.isArray(groups) || groups.length < 3) return refuse(A, 'wrong_number_of_groups');
    for (const g of groups) {
      if (!g || !Array.isArray(g.values) || g.values.some(v => !isNum(v))) return refuse(A, 'values_not_numbers');
      if (log && g.values.some(v => v <= 0)) return refuse(A, 'log_needs_positive_values');
    }
    const k = groups.length, n = groups[0].values.length;
    if (groups.some(g => g.values.length !== n)) return refuse(A, 'units_differ_in_length');
    const counts = { byGroup: groups.map(() => n), total: n };
    if (n < 3) return refuse(A, 'fewer_than_3_units', { resultClass: 'C7', counts });
    const ctl = o.control == null ? null : o.control;
    if (ctl !== null && !(Number.isInteger(ctl) && ctl >= 0 && ctl < k)) return refuse(A, 'bad_control');
    const Y = Array.from({ length: n }, (_, i) => groups.map(g => (log ? Math.log(g.values[i]) : g.values[i])));
    const colM = groups.map((_, j) => mean(Y.map(r => r[j]))), rowM = Y.map(mean), gm = mean(colM);
    const ssCond = n * sum(colM.map(m => (m - gm) ** 2)), ssSubj = k * sum(rowM.map(m => (m - gm) ** 2));
    const resid = []; let ssErr = 0;
    Y.forEach((r, i) => r.forEach((v, j) => { const e = v - rowM[i] - colM[j] + gm; resid.push(e); ssErr += e * e; }));
    if (!(ssErr > 1e-14 * (ssCond + ssSubj + ssErr))) return refuse(A, 'no_spread', { counts });
    // n - 1 < k - 1: the covariance of the k - 1 contrasts has rank at most n - 1, so no epsilon (R gives NA); refused whole
    if (n < k) return refuse(A, 'too_few_units_for_conditions', { counts: { ...counts, conditions: k, unitsNeeded: k } });
    const df1 = k - 1, df2 = (k - 1) * (n - 1), F = (ssCond / df1) / (ssErr / df2);
    // Epsilons from the covariance of orthonormal contrasts (Greenhouse and Geisser 1959; Huynh and Feldt 1976,
    // Lecoutre 1991 correction, which for one group of units equals the original; capped at 1).
    const S = groups.map((_, a) => groups.map((_, b) => sum(Y.map(r => (r[a] - colM[a]) * (r[b] - colM[b]))) / (n - 1)));
    const Cm = helmert(k), M = mul(mul(T(Cm), S), Cm), p1 = k - 1;
    if (singular(M)) return refuse(A, 'covariance_singular', { counts: { ...counts, conditions: k } });   // a condition follows exactly from the others
    const gg = tr(M) ** 2 / (p1 * tr(mul(M, M)));
    const den = p1 * (n - 1 - p1 * gg), hfRaw = (n * p1 * gg - 2) / den;
    const hf = den > 0 ? Math.min(1, Math.max(hfRaw, 1 / p1)) : 1;
    const pAt = e => dist.fSf(F, e * df1, e * df2);
    const pHF = pAt(hf), pGG = pAt(gg), pUn = pAt(1);
    // Mauchly's W (information only; never switches the test).
    const { det } = solve(M), W = det / (tr(M) / p1) ** p1;
    if (!(det > 0)) return refuse(A, 'covariance_singular', { counts: { ...counts, conditions: k } });   // not reached after the rule above; kept so Mauchly always has a value
    const mauchly = (() => {   // chi-square with Anderson's (2003) second-order term, as pingouin 0.7.0, which states it follows R's mauchly.test (k, not k - 1, in w2; zero for k = 3)
        const f = 1 - (2 * p1 * p1 + p1 + 2) / (6 * p1 * (n - 1)), chi = -(n - 1) * f * Math.log(W), d = p1 * (p1 + 1) / 2 - 1;
        const w2 = (p1 + 2) * (p1 - 1) * (p1 - 2) * (2 * p1 ** 3 + 6 * p1 * p1 + 3 * k + 2) / (288 * ((n - 1) * p1 * f) ** 2);
        const a = dist.chi2Sf(chi, d), p = d > 0 ? a + w2 * (dist.chi2Sf(chi, d + 4) - a) : NaN;
        return { id: 'sphericity', method: 'mauchly', statistic: 'W', value: W, chiSquare: chi, df: d, p, threshold: ALPHA,
          outcome: p < ALPHA ? 'departure' : 'no_departure', switchesTest: false }; })();
    // Pairs: each against the control, or all pairs; paired t on that pair's differences.
    const list = [];
    if (ctl !== null) { for (let j = 0; j < k; j++) if (j !== ctl) list.push([j, ctl]); }
    else if (k <= 10) for (let i = 0; i < k; i++) for (let j = i + 1; j < k; j++) list.push([j, i]);   // above 10 conditions the all-pairs table is left out (crash-fix-1)
    const omitted = ctl === null && k > 10, m = list.length, kind = log ? 'ratio' : 'difference', tf = v => (log ? Math.exp(v) : v), nul = log ? 1 : 0;
    const tq = dist.tInv(1 - (1 - LEVEL) / 2, n - 1), tb = m ? dist.tInv(1 - (1 - LEVEL) / (2 * m), n - 1) : NaN;
    const pairs = list.map(([j, i]) => {
      const d = Y.map(r => r[j] - r[i]), md = mean(d), se = Math.sqrt(variance(d) / n), t = md / se, p = se > 0 ? dist.tTwoSided(t, n - 1) : NaN;
      // the pair's Hedges' g_z (Lakens 2013): mean over SD of the pair's differences (on logs for a log test), as paired.mjs hedgesDz; for that pair alone
      const jj = J(n - 1), standardised = se > 0 ? { kind: 'hedges_gz', estimate: md / Math.sqrt(variance(d)) * jj, ...nctCi(t, n - 1, 1 / Math.sqrt(n), jj), level: LEVEL,
        sd: 'differences', scale: log ? 'log' : 'raw', method: 'nct_inversion', correction: 'exact_J', adjusted: false } : { kind: 'hedges_gz', estimate: null, ci: null, reason: 'no_spread' };
      return { of: [j, i], names: [groups[j].name, groups[i].name], estimate: tf(md), se, t, df: n - 1, ...pDisplay(p),
        ci: [tf(md - tq * se), tf(md + tq * se)], simultaneousCi: [tf(md - tb * se), tf(md + tb * se)], simultaneous: 'bonferroni', standardised };
    });
    if (pairs.some(q => !Number.isFinite(q.p))) return refuse(A, 'a_pair_has_no_spread', { counts });
    const adj = holm(pairs.map(q => q.p), m);
    pairs.forEach((q, i) => { q.pHolm = adj[i]; q.pHolmShown = pDisplay(adj[i]).shown; q.resultClass = resultClass(q.ci, kind, o.sesoi, adj[i] < ALPHA);
      q.rangeNotAdjustedNote = (q.ci[0] > nul || q.ci[1] < nul) && !(adj[i] < ALPHA); });
    const pd = pDisplay(pHF);
    // Overall effect size (docs/jobs/rm-eta-ci/NOTES.md). Partial eta squared SS_cond / (SS_cond + SS_error) with a 95%
    // interval by noncentral F inversion (effectci.mjs) on e df1, e df2 (Box's approximation: the noncentrality scales
    // by e too). The interval given uses the Greenhouse-Geisser e, not the main test's Huynh-Feldt e (science review,
    // 28 Nov 2026: with sphericity violated the Huynh-Feldt interval covered 91.6 to 92.8%, Greenhouse-Geisser 93.3 to
    // 96.3%; coverage_sim.out), so it is always `approximate` and says `dfDiffersFromTest`; the Huynh-Feldt interval
    // is in the sensitivity. Conversion lambda / (lambda + e n (k - 1)), n units: lambda = n sum(alpha^2) / s2 and the
    // sample ratio settles on sum(alpha^2) / (sum(alpha^2) + (k - 1) s2), exact under sphericity (Smithson's N less 1).
    // Neither n nor n k: both miss the point estimate as n grows. Generalised eta squared (Olejnik and Algina 2003;
    // Bakeman 2005: the units' spread joins the denominator) is a point: no published interval.
    const sizeAt = (e, correction) => ({ ...etaSquaredInterval(B, F, e * df1, e * df2, LEVEL, e * n * df1), conversionN: e * n * df1,
      conversionBasis: 'epsilon_times_units_times_conditions_minus_1', units: n, correction, epsilon: e, approximate: correction === 'greenhouse_geisser' || e < 1 });
    const overall = { kind: 'partial_eta_squared', partialEtaSquared: ssCond / (ssCond + ssErr), of: 'population_partial_eta_squared',
      ...sizeAt(gg, 'greenhouse_geisser'), dfDiffersFromTest: true,
      generalisedEtaSquared: { kind: 'generalised_eta_squared', estimate: ssCond / (ssCond + ssSubj + ssErr), denominator: 'condition_units_error',
        ci: null, reason: 'no_published_interval' } };
    return { ok: true, analysis: A, scale: log ? 'log' : 'raw',
      groups: groups.map((g, j) => ({ name: g.name, n, mean: mean(g.values), sd: Math.sqrt(variance(g.values)), median: median(g.values),
        ...(log ? { geometricMean: Math.exp(colM[j]) } : {}) })),
      test: { statistic: 'F', value: F, df: [hf * df1, hf * df2], dfUncorrected: [df1, df2], correction: 'huynh_feldt_lecoutre', epsilon: hf,
        epsilonUncapped: hfRaw, sided: 'two', alpha: ALPHA, p: pHF, shown: pd.shown, belowFloor: pd.belowFloor,
        table: { condition: { ss: ssCond, df: df1 }, units: { ss: ssSubj, df: n - 1 }, error: { ss: ssErr, df: df2 } } },
      effect: { kind, level: LEVEL, family: { adjustment: 'holm', size: omitted ? k * (k - 1) / 2 : m, of: ctl === null ? 'all_pairs' : 'each_against_control', control: ctl, error: 'separate_per_pair', ...(omitted ? { listed: false, reason: 'pairs_not_listed_above_10_groups', groups: k, pairCount: k * (k - 1) / 2 } : {}) }, pairs },
      variance: overall,
      // k = 2 conditions: the check is run on the n differences (n >= 12); k >= 3: residuals of the table when (n - 1)(k - 1) >= 40 (normrule.mjs)
      checks: [tableRule('model_residuals', n, k) || swCheck(k === 2 ? Y.map(r => r[1] - r[0]) : resid, k === 2 ? 'differences' : 'model_residuals'), mauchly,
        { id: 'uncorrected_f', statistic: 'F', value: F, df: [df1, df2], p: pUn, switchesTest: false }],
      sensitivity: { id: 'greenhouse_geisser', basis: 'sphericity_correction', result: { epsilon: gg, df: [gg * df1, gg * df2], p: pGG, ...pDisplay(pGG), variance: sizeAt(hf, 'huynh_feldt_lecoutre') },
        sameClass: (pGG < ALPHA) === (pHF < ALPHA) },
      counts };
  }

  /** Groups of different units, every unit measured on each occasion (between-within ANOVA: one factor between the
   *  units, 2 to 6 groups; one within them, 3 to 10 occasions). As afex::aov_car(y ~ group * occasion + Error(unit /
   *  occasion)): Type III with sum-to-zero coding; the group is tested between the units (on their means), the occasion
   *  and the group x occasion interaction within them, both with the Huynh-Feldt epsilon (Lecoutre's form, as car;
   *  capped at 1, applied always: no Mauchly gate) and Greenhouse-Geisser as the sealed sensitivity.
   *  data: columns { response, group, occasion, unit }, one row per reading; a blank response is a missing reading.
   *  A unit without a reading on every occasion is left out whole and counted (complete cases; never a switch of method).
   *  options: { order (group labels), occasions (occasion labels in time order); default: sorted, numbers by value }.
   *  Follow-up: the groups compared at each occasion (each pair, the error of that occasion alone pooled over the
   *  groups, df N - g, as emmeans on the multivariate model: no sphericity is assumed), Holm across the whole family. */
  function mixedAnova(data, o) {
    o = o && typeof o === 'object' ? o : {};
    const A = 'mixed_anova', cols = ['response', 'group', 'occasion', 'unit'];
    if (!data || typeof data !== 'object' || !cols.every(c => Array.isArray(data[c]))) return refuse(A, 'bad_columns');
    const rows = data.response.length;
    if (cols.some(c => data[c].length !== rows)) return refuse(A, 'columns_differ_in_length');
    if (['group', 'occasion', 'unit'].some(c => data[c].some(blank))) return refuse(A, 'missing_values');
    if (data.response.some(v => !blank(v) && !isNum(v))) return refuse(A, 'values_not_numbers');
    const fg = data.group.map(keyOf), ft = data.occasion.map(keyOf), fu = data.unit.map(keyOf);
    const given = (list, found) => { if (!Array.isArray(list)) return sortLevels(found); const l = list.map(keyOf); return new Set(l).size === l.length && l.length === found.length && found.every(x => l.includes(x)) ? l : null; };
    const lvG = given(o.order, [...new Set(fg)]), lvT = given(o.occasions, [...new Set(ft)]);
    if (!lvG || !lvT) return refuse(A, 'order_not_the_levels');
    const g = lvG.length, k = lvT.length;
    if (g < 2 || g > 6) return refuse(A, 'wrong_number_of_groups', { groups: g });
    if (k < 3 || k > 10) return refuse(A, 'wrong_number_of_occasions', { occasions: k });
    // one record per unit: its group and its reading on each occasion
    const units = new Map();
    for (let i = 0; i < rows; i++) {
      if (!units.has(fu[i])) units.set(fu[i], { id: fu[i], group: fg[i], y: new Array(k).fill(null) });
      const u = units.get(fu[i]), t = lvT.indexOf(ft[i]);
      if (u.group !== fg[i]) return refuse(A, 'unit_in_more_than_one_group', { unit: u.id });
      if (blank(data.response[i])) continue;
      if (u.y[t] !== null) return refuse(A, 'units_repeated', { unit: u.id, occasion: lvT[t] });
      u.y[t] = data.response[i];
    }
    const all = [...units.values()], left = all.filter(u => u.y.some(v => v === null)), used = all.filter(u => u.y.every(v => v !== null));
    const byG = lvG.map(l => used.filter(u => u.group === l)), sizes = byG.map(x => x.length), N = used.length;
    const counts = { units: N, byGroup: sizes, occasions: k, readings: N * k, entered: all.length,
      leftOut: { units: left.length, ids: left.map(u => u.id), reason: 'missing_occasion' } };
    if (sizes.some(n => n < 2)) return refuse(A, 'fewer_than_2_units_per_group', { resultClass: 'C7', counts });
    // fewer error df than contrasts (N - g < k - 1): the pooled covariance is rank deficient and has no epsilon
    // (R, car and afex, give NA); refused whole rather than a test that runs above its level
    if (N - g < k - 1) return refuse(A, 'too_few_units_for_occasions', { counts: { ...counts, groups: g, unitsNeeded: g + k - 1 } });
    const q = k - 1, v = N - g, Cm = helmert(k);
    const colMeans = M => M[0].map((_, j) => mean(M.map(r => r[j])));
    // between the units: one-way ANOVA of the units' means (sums of squares on the scale of the readings: times k)
    const um = byG.map(G => G.map(u => mean(u.y))), gmU = um.map(mean), grandU = sum(um.flat()) / N;
    const ssG = k * sum(gmU.map((m, j) => sizes[j] * (m - grandU) ** 2)), residB = um.flatMap((x, j) => x.map(m => m - gmU[j])), ssUnits = k * sum(residB.map(e => e * e));
    // within the units: the orthonormal contrasts of each unit's readings; E pooled within the groups
    const Z = byG.map(G => mul(G.map(u => u.y), Cm)), zbar = Z.map(colMeans), zw = Cm[0].map((_, c) => sum(zbar.map((m, j) => sizes[j] * m[c])) / N);
    const E = Cm[0].map((_, a) => Cm[0].map((_, b) => sum(Z.map((Zj, j) => sum(Zj.map(z => (z[a] - zbar[j][a]) * (z[b] - zbar[j][b])))))));
    const ssErr = tr(E), ssInt = sum(zbar.map((m, j) => sizes[j] * sum(m.map((x, c) => (x - zw[c]) ** 2))));
    // Type III occasion effect: the unweighted mean of the groups' contrast means against its own variance
    const zu = colMeans(zbar), ssT = g * g / sum(sizes.map(n => 1 / n)) * sum(zu.map(x => x * x));
    if (!(ssUnits > 0) || !(ssErr > 1e-14 * (ssG + ssUnits + ssT + ssInt + ssErr))) return refuse(A, 'no_spread', { counts });
    // N - g >= k - 1 but a reading follows exactly from the others: the pooled covariance is singular (R gives NA)
    if (singular(E)) return refuse(A, 'covariance_singular', { counts: { ...counts, groups: g } });
    const gg = ssErr ** 2 / (q * tr(mul(E, E))), den = q * (v - q * gg), hfRaw = ((v + 1) * q * gg - 2) / den;
    const hf = den > 0 ? Math.min(1, Math.max(hfRaw, 1 / q)) : 1;
    const FG = (ssG / (g - 1)) / (ssUnits / v), pG = dist.fSf(FG, g - 1, v);
    const within = (term, ss, d1) => { const d2 = v * q, F = (ss / d1) / (ssErr / d2), p = dist.fSf(F, hf * d1, hf * d2);
      return { term, stratum: 'within', ss, ssError: ssErr, F, df: [hf * d1, hf * d2], dfUncorrected: [d1, d2], ...pDisplay(p),
        pUncorrected: dist.fSf(F, d1, d2), pGreenhouseGeisser: dist.fSf(F, gg * d1, gg * d2) }; };
    const rowG = { term: 'group', stratum: 'between', ss: ssG, ssError: ssUnits, F: FG, df: [g - 1, v], dfUncorrected: [g - 1, v], ...pDisplay(pG) };
    const rowT = within('occasion', ssT, q), rowI = within('group:occasion', ssInt, (g - 1) * q);
    // Mauchly's W of the pooled covariance of the contrasts (information only), with the chi-square and its
    // second-order term as R's mauchly.test and car (k, not k - 1, in w2, as in repeated above)
    const { det } = solve(E.map(r => r.map(x => x / v))), W = det / (ssErr / v / q) ** q;
    if (!(det > 0)) return refuse(A, 'covariance_singular', { counts: { ...counts, groups: g } });   // not reached after the rule above; kept so Mauchly always has a value
    const mauchly = (() => { const rho = 1 - (2 * q * q + q + 2) / (6 * q * v), chi = -v * rho * Math.log(W), d = q * (q + 1) / 2 - 1;
        const w2 = (q + 2) * (q - 1) * (q - 2) * (2 * q ** 3 + 6 * q * q + 3 * k + 2) / (288 * (v * q * rho) ** 2);
        const a = dist.chi2Sf(chi, d), p = a + w2 * (dist.chi2Sf(chi, d + 4) - a);
        return { id: 'sphericity', method: 'mauchly', statistic: 'W', value: W, chiSquare: chi, df: d, p, threshold: ALPHA, outcome: p < ALPHA ? 'departure' : 'no_departure', switchesTest: false }; })();
    // each cell: its own mean, SD and t interval (no pooling)
    const cells = [];
    byG.forEach((G, j) => lvT.forEach((t, c) => { const x = G.map(u => u.y[c]), m = mean(x), sd = Math.sqrt(variance(x)), h = dist.tInv(1 - (1 - LEVEL) / 2, x.length - 1) * sd / Math.sqrt(x.length);
      cells.push({ group: lvG[j], occasion: t, n: x.length, mean: m, sd, ci: [m - h, m + h], level: LEVEL }); }));
    const cell = (j, c) => cells[j * k + c];
    // the groups at each occasion: each pair, the error of that occasion pooled over the groups (df N - g)
    const tq = dist.tInv(1 - (1 - LEVEL) / 2, v), contrasts = [];
    lvT.forEach((t, c) => {
      const s2 = sum(byG.map((G, j) => sum(G.map(u => (u.y[c] - cell(j, c).mean) ** 2)))) / v;
      for (let a = 0; a < g; a++) for (let b = a + 1; b < g; b++) {
        const est = cell(b, c).mean - cell(a, c).mean, se = Math.sqrt(s2 * (1 / sizes[a] + 1 / sizes[b])), tv = est / se, p = se > 0 ? dist.tTwoSided(tv, v) : NaN;
        // Hedges' g on the occasion's SD pooled over the groups (the comparison's own error, df N - g); for that comparison alone
        const kk = Math.sqrt(1 / sizes[a] + 1 / sizes[b]), jj = J(v), standardised = se > 0 ? { kind: 'hedges_g', estimate: est / Math.sqrt(s2) * jj, ...nctCi(tv, v, kk, jj), level: LEVEL,
          sd: 'pooled_within_occasion', method: 'nct_inversion', correction: 'exact_J', adjusted: false } : { kind: 'hedges_g', estimate: null, ci: null, reason: 'no_spread' };
        contrasts.push({ of: [b, a], names: [lvG[b], lvG[a]], at: c, occasion: t, estimate: est, se, t: tv, df: v, ...pDisplay(p), ci: [est - tq * se, est + tq * se], standardised });
      }
    });
    if (contrasts.some(x => !Number.isFinite(x.p))) return refuse(A, 'an_occasion_has_no_spread', { counts });
    const adj = holm(contrasts.map(x => x.p), contrasts.length);
    contrasts.forEach((x, i) => { x.pHolm = adj[i]; x.pHolmShown = pDisplay(adj[i]).shown; x.resultClass = resultClass(x.ci, 'difference', o.sesoi, adj[i] < ALPHA);
      x.rangeNotAdjustedNote = (x.ci[0] > 0 || x.ci[1] < 0) && !(adj[i] < ALPHA); });
    // Partial eta squared of each term with its interval (effectci.mjs). Between the units: the one-way rule, n = N.
    // Within the units: as rmanova (docs/jobs/rm-eta-ci/NOTES.md), the interval on the Greenhouse-Geisser df with
    // conversion e N (k - 1), so always approximate; the Huynh-Feldt interval is in the sensitivity.
    const sizeAt = (r, e, correction) => ({ ...etaSquaredInterval(B, r.F, e * r.dfUncorrected[0], e * r.dfUncorrected[1], LEVEL, e * N * q), conversionN: e * N * q,
      conversionBasis: 'epsilon_times_units_times_occasions_minus_1', units: N, correction, epsilon: e, approximate: true });
    const eta = r => ({ kind: 'partial_eta_squared', partialEtaSquared: r.ss / (r.ss + r.ssError), of: 'population_partial_eta_squared' });
    const variance_ = { group: { ...eta(rowG), ...etaSquaredInterval(B, FG, g - 1, v, LEVEL, N), units: N },
      occasion: { ...eta(rowT), ...sizeAt(rowT, gg, 'greenhouse_geisser'), dfDiffersFromTest: true },
      interaction: { ...eta(rowI), ...sizeAt(rowI, gg, 'greenhouse_geisser'), dfDiffersFromTest: true } };
    // residuals within the units: reading less unit mean less cell mean plus group mean (what the within tests read)
    const residW = byG.flatMap((G, j) => G.flatMap((u, i) => u.y.map((y, c) => y - um[j][i] - cell(j, c).mean + gmU[j])));
    const same = r => (r.pGreenhouseGeisser < ALPHA) === (r.p < ALPHA);
    return { ok: true, analysis: A, scale: 'raw', levels: { group: lvG, occasion: lvT },
      groups: lvG.map((name, j) => ({ name, n: sizes[j], mean: gmU[j] })), cells,
      test: { type: 3, coding: 'sum_to_zero', rows: [rowI, rowG, rowT], correction: 'huynh_feldt_lecoutre', epsilon: hf, epsilonUncapped: hfRaw, sided: 'two', alpha: ALPHA },
      interaction: { term: rowI.term, F: rowI.F, df: rowI.df, p: rowI.p, shown: rowI.shown, present: rowI.p < ALPHA },
      effect: { kind: 'difference', level: LEVEL, report: 'groups_at_each_occasion',
        family: { adjustment: 'holm', size: contrasts.length, of: 'all_pairs_at_each_occasion', control: null, error: 'pooled_within_occasion' }, contrasts },
      variance: variance_,
      // unit means: normrule's pooled rule on the groups; within residuals: its table rule, less the (g - 1)(k - 1) interaction parameters
      checks: [pooledRule('unit_means', sizes, v) || swCheck(residB, 'unit_means'), tableRule('model_residuals', N, k, (g - 1) * q) || swCheck(residW, 'model_residuals'), mauchly,
        { id: 'units_per_group', statistic: 'smallest_n', value: Math.min(...sizes), outcome: new Set(sizes).size > 1 ? 'unequal_groups' : 'equal_groups', switchesTest: false }],
      sensitivity: { id: 'greenhouse_geisser', basis: 'sphericity_correction', result: { epsilon: gg, rows: [rowI, rowT].map(r => ({ term: r.term, df: r.dfUncorrected.map(d => gg * d), ...pDisplay(r.pGreenhouseGeisser) })),
        variance: { occasion: sizeAt(rowT, hf, 'huynh_feldt_lecoutre'), interaction: sizeAt(rowI, hf, 'huynh_feldt_lecoutre') } },
        sameClass: same(rowI) && same(rowT), differs: [rowI, rowT].filter(r => !same(r)).map(r => r.term) },
      counts };
  }

  return { threeWay, repeated, mixedAnova };
}

// Loads every part once (Node or browser). In a browser pass the linalg bytes: load({ linalgBytes }).
let pending = null;
export function load(options = {}) {
  if (!pending) pending = (async () => {
    const base = await loadResults(options);
    let bytes = options.linalgBytes;
    if (!bytes) { const { readFileSync } = await import('node:fs'); bytes = readFileSync(new URL('../linalg/pkg/tally_linalg.wasm', import.meta.url)); }
    const [mvt, la, dist, B] = await Promise.all([loadMvt(options.distBytes), loadLinalg(bytes), loadDist(options.distBytes), loadBoost(options.distBytes)]);
    return createFactorial({ lm: createLm({ la, dist }), emm: createEmm({ la, dist, mvt }), Stats: globalThis.Stats, dist, holm: base.holm, B, la });
  })().catch(e => { pending = null; throw e; });
  return pending;
}
