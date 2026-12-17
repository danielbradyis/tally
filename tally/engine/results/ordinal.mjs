// Tally engine, results: an ordered score with two factors and their interaction (the tester's "two questions on scores").
// MIT, Copyright (c) 2026 Daniel Brady. Clean-room. Keys, numbers and reason codes only; no visible words.
//
//   ordinal2(data, options)   proportional-odds model (logit link) with two factors and their interaction
//
// Conventions follow twoWay in models.mjs: the interaction is tested first (likelihood ratio, the factor-coded
// model against the model without A:B); simple effects of `factor` at each level of `by` when the interaction
// P < 0.05 or `eachLevel` is asked, else the effect averaged over the levels of `by` (as emmeans averages the
// linear predictor; QUESTIONS.md 2026-11-19). Each effect is a cumulative odds ratio, level against the control:
// odds of a higher score, P(Y > j), for the level over the control, the same at every cut j (exp(beta), the
// sign of MASS::polr). Interval: profile likelihood (headline, engine/ordinal profile), Wald beside it.
// P: the likelihood-ratio test of that one coefficient; Holm across the family (policy 4.4).
//
// Each effect is one coefficient of a refit of the same model in another coding, built here as 0/1 columns:
// the control as reference of `factor`; for a simple effect the level of `by` as its reference, for the
// averaged effect `by` in sum-to-zero coding. The likelihood is the same in every coding, so the profile
// interval of that coefficient is the profile interval of the effect.
//
// Check (information only, TA-G9-3): the proportional-odds check of engine/ordinal on the interaction model,
// likelihood-ratio form (all terms relaxed) and Brant (validated in the engine against an R route from Brant 1990,
// ordinal-5). A Brant refusal passes through as `reason` (`covariance-indefinite` with `nonNested`, the rows whose
// separate-fit probabilities are not nested; `rank-lost`, `separation`, ...). A Brant test given while some rows are
// not nested (positive definite covariance) carries the engine's `warning: 'not-nested'` (its P is less certain).
// Sensitivity fixed in advance (QUESTIONS.md 2026-11-19): the same model with the probit link, reported at the
// same level as the main result; sameClass when the interaction verdict and every contrast's sign and broad class
// agree. It tests the link only.
// Partial proportional odds (`sensitivityPartial`, information beside the probit sensitivity; QUESTIONS.md,
// 19 November, results-join-10): the interaction model refitted with `factor` relaxed (one slope per cut for
// its columns, engine/ordinal partial; Peterson and Harrell 1990), A:B kept parallel. Its log cumulative odds
// ratio at each cut for every contrast of the main result (same level of `by`, or averaged), Wald limits from
// the observed information; the likelihood-ratio test against the proportional fit; the score test of the
// same relaxation (engine proportionalOdds score, needs only the proportional fit). The model "effect of the
// factor varies by cut, the interaction does not" is the same in every coding of `by`, so the treatment-coded
// fit is used and the averaged effect is a linear combination of its coefficients. A refusal of the partial
// fit (`crossing`, `separation`, ...) is passed through with no estimates; the score test stands.
//
// Further terms (CHOOSER-GAPS `two_questions_scores`; QUESTIONS.md 19 November, "ordinal2 options"): `covariate` (or
// `covariates`), `start` (a start value: a numeric covariate, reported with role 'start') and `block` (or `blocks`,
// labels) enter the model as additive terms beside A, B and A:B; tests and intervals stay as above (Type III
// likelihood ratio, profile limits), each further term reported in `adjustedFor` with its own likelihood-ratio test.
//
// Holders (`holder`: subjects that share a cage, litter, tank): the same model, cluster-robust variance by holder
// under the project's few-cluster rule as built for Cox and icluster (QUESTIONS.md 19 November, "Cox few clusters:
// score-space CR2"): CR2-type adjustment of the per-holder score sums under the working model Var(score sum) = the
// holder's share of the information (Bell and McCaffrey 2002; Pustejovsky and Tipton 2018; engine/ordinal gives the
// parts, engine/survival cr2Parts the algebra), each contrast a Wald t on its Bell-McCaffrey df, the interaction
// the HTZ approximate F. Likelihood-ratio tests and profile limits assume independent rows and are not given.
// A contrast (or the interaction) whose df, or whose design df (the same df in the linear model on the columns
// alone, no outcome), is below 3 gets no P and no limits (the df first lowered for unequal holders, below): `reason: 'too_few_effective_clusters'`, class C7; under
// 8 the warning `few_effective_clusters`. Fewer than 5 holders: refused (`fewer_than_5_holders`). The interaction
// not answered: simple effects are reported (nothing shows the effect is the same at each level). Holm counts a
// contrast with no P as untested (the others keep the multipliers of the whole family). Size under the null:
// test/ordinal-sim.mjs (table in test/ordinal-sim.json).
// Unequal holders (review, 19 November): the working model lets the variance of a holder's score sum grow with its
// size m, but with a holder effect it grows towards m squared, so a few large holders carry more of the variance
// than the df allows for (0.06 to 0.07 at 0.05 with a quarter of the holders at 30 subjects among 3 to 6). Each df is
// therefore multiplied by `sizeFactor` <= 1: the ratio of the Satterthwaite df (sum v)^2 / sum v^2 of the holders'
// shares v_g = L'C O_g C L of the contrast's variance taken as m_g v_g (subjects of a holder fully alike, the safe
// end for holders of moderate size) to the same with v_g; 1 when the holders are equal. Several rows together take the smallest of their factors.
// The design df is held to 3 after the same factor (without that, 3 unequal holders a cell with a strong holder effect
// gave simple effects that rejected 0.062 in 16,000 data sets; with it 0.045). The plain sandwich on t(G - 1) rejected 0.05 to 0.24 at 0.05 (to 0.66 with a dominant holder).
// A holder that dominates (review round 2, 19 November): when one holder carries most of a cell, the cell's estimate
// is that holder's and the spread between holders cannot be seen; CR2 then understates the variance and no df repairs
// it (one holder of 60 among four of 3 to 6 in every cell: 0.08 to 0.10 at 0.05). The leverage of a holder is taken
// in the design, with no outcome: the largest eigenvalue of C^(1/2) O_g C^(1/2) in the linear model 1 + the model's
// columns (C the inverse of X'X, O_g = X_g'X_g; for holders nested in cells, the holder's share of its cell's
// subjects; 1 / holders a cell when they are equal). A test gets no P (`reason: 'holder_dominates'`, C7) when a holder
// with leverage above MAX_LEVERAGE = 0.6 carries more than LEVERAGE_SHARE = 0.01 of the variance of that contrast in
// that linear model (several rows together: of some contrast in their span, so the reference level does not matter).
// Both links share the design, so the probit sensitivity is withheld exactly where the main test is.
// A leverage of exactly 0.6 (3 subjects of 5 in a cell, 24 of 40) is answered: the eigenvalue comes out as 0.6 give or
// take 1e-15 and differently for each reference level, so the comparison allows LEVERAGE_TOL = 1e-9 above the limit.
// Why the design (20 November): the leverage in the fitted information depends on the scores, so a limit on it kept
// the unusual data sets of a design near the limit, and those rejected about 0.06 (5 holders a cell, one of 24; a
// lower limit only moved this to another design). On the design, in test/ordinal-sim.json, the rows just under the
// limit (60 to 69: dominant holder of 10 to 42 among 3 to 8 a cell, mean leverage 0.49 to 0.58) reject at most
// 0.043 (logit) and 0.045 (probit) on 2,600 or more answered tests each; two equal holders a cell (leverage 0.5, rows
// 70 to 72) at most 0.048 and 0.051. Runs with no gate (not in the table; whole
// designs of 5,000 data sets) gave at most 0.048 up to a leverage of 0.64 and 0.053 to 0.056 at 0.66.
import { load as loadResults, pDisplay, resultClass, sortLevels } from './results.mjs';
import { createSurvival } from '../survival/survival.mjs';
import { loadLinalg } from '../linalg/linalg.mjs';
import { loadDist } from '../lm/boost-dist.mjs';
import { createOrdinal } from '../ordinal/ordinal.mjs';

const ALPHA = 0.05, LEVEL = 0.95;
export const MIN_HOLDERS = 5, MIN_SMALL_DF = 3, WARN_SMALL_DF = 8, MAX_LEVERAGE = 0.6, LEVERAGE_SHARE = 0.01, LEVERAGE_TOL = 1e-9;
const refuse = (analysis, reason, extra = {}) => ({ ok: false, analysis, reason, ...extra });
const broad = c => (/^C[123]$|C0_difference/.test(c) ? 'difference' : /^C[45]$|C0_inconclusive/.test(c) ? 'inconclusive' : c);
const keyOf = v => String(v);
const blank = v => v === null || v === undefined || v === '' || (typeof v === 'number' && !Number.isFinite(v));
const median = a => { const s = [...a].sort((x, y) => x - y), h = s.length >> 1; return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2; };
// Engine refusal codes (kebab case) to result reason codes.
const ENGINE = { separation: 'separation', 'not-converged': 'model_not_fitted', 'rank-lost': 'aliased_terms', 'empty-category': 'empty_category', 'outcome-constant': 'no_spread', 'too-few-clusters': 'fewer_than_5_holders' };
const names = v => (v == null ? [] : Array.isArray(v) ? v : [v]);
const isNum = v => typeof v === 'number' && Number.isFinite(v);
const dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0);
const quad = (L, V) => L.reduce((s, v, i) => (v === 0 ? s : s + v * dot(L, V[i])), 0);

/** Partial proportional-odds block on a fitted proportional-odds model `full` with factor term `fa` (levels lvA,
 *  the first the control), `by` term `fb` (levels lvB, the first the reference of its coding) and, if present in
 *  the model, their interaction `fa:fb`; columns named term + level, as the engine names them. Other terms (a
 *  covariate) stay parallel. simple: per-cut effects at each level of `by`; else averaged over its levels (equal
 *  weights). score: the engine's score test result on `full` (or null). Returns the block (never throws for data). */
export function partialOdds(ord, dist, full, { fa, fb, lvA, lvB, simple, score, level = LEVEL, names = {} }) {
  const nm = t => names[t] || t, block = { id: 'partial_proportional_odds', basis: 'proportional_odds_assumption', relaxed: [nm(fa)], parallel: 'other_terms', switchesTest: false };
  const sc = t => (score && score.ok ? score.terms.find(q => q.term === t) : null), st = sc(fa);
  block.score = score && score.ok
    ? { statistic: 'chi2', all: { value: score.statistic, df: score.df, p: score.p }, ...(st && st.ok ? { value: st.statistic, df: st.df, ...pDisplay(st.p) } : { reason: st ? st.reason : 'not_computable' }) }
    : { reason: score ? score.reason : 'not_computable' };
  let pp;
  try { pp = ord.partial(full, { relax: [fa] }); } catch (e) { pp = { ok: false, reason: 'not-computable' }; }
  if (!pp.ok) return { ...block, outcome: 'not_computable', reason: pp.reason, ...(pp.rows ? { crossingRows: pp.rows.length } : {}) };
  const ix = new Map(pp.covNames.map((v, i) => [v, i])), cuts = pp.thresholdNames, inter = fa + ':' + fb;
  const hasInter = pp.columns.some(c => c.term === inter), targets = lvA.slice(1), z = dist.normInv(1 - (1 - level) / 2);
  // Weights over pp.cov for the effect of target t at cut j: at level b of `by`, or averaged (b = null).
  function weights(t, j, b) {
    const w = new Map(), add = (k, v) => { if (!ix.has(k)) throw new Error('column ' + k); w.set(ix.get(k), (w.get(ix.get(k)) || 0) + v); };
    add(fa + t + ':' + cuts[j], 1);
    if (hasInter) for (const bb of lvB.slice(1)) { const v = b == null ? 1 / lvB.length : bb === b ? 1 : 0; if (v) add(fa + t + ':' + fb + bb, v); }
    return w;
  }
  // Value of each entry of pp.cov by its name: thresholds, parallel columns (name), relaxed columns (name:cut).
  const val = new Map(cuts.map((c, j) => [c, pp.thresholds[j]]));
  for (const col of pp.columns) { if (col.parallel) val.set(col.name, col.coefficients[0]); else cuts.forEach((c, j) => val.set(col.name + ':' + c, col.coefficients[j])); }
  const coef = i => (val.has(pp.covNames[i]) ? val.get(pp.covNames[i]) : NaN);
  const rows = [];
  try {
    for (const b of (simple ? lvB : [null])) for (const t of targets) {
      const per = cuts.map((cut, j) => {
        const w = [...weights(t, j, b)];
        const e = w.reduce((s, [i, v]) => s + v * coef(i), 0), se = Math.sqrt(w.reduce((s, [i, v]) => s + w.reduce((u, [k, x]) => u + v * x * pp.cov[i][k], 0), 0));
        return { cut, logEstimate: e, estimate: Math.exp(e), se, ci: [Math.exp(e - z * se), Math.exp(e + z * se)], interval: 'wald', z: e / se, ...pDisplay(2 * dist.normSf(Math.abs(e / se))) };
      });
      rows.push({ of: [t, lvA[0]], ...(simple ? { at: { [nm(fb)]: b } } : {}), cuts: per });
    }
  } catch (e) { return { ...block, outcome: 'not_computable', reason: 'columns_not_matched' }; }
  return { ...block, outcome: pp.lr.p < ALPHA ? 'departure' : 'no_departure', threshold: ALPHA,
    lr: { statistic: 'LR', value: pp.lr.statistic, df: pp.lr.df, ...pDisplay(pp.lr.p) }, logLik: pp.logLik, level, kind: 'ratio', measure: 'cumulative_odds_ratio', cuts, contrasts: rows };
}

export function createOrdinal2({ ord, dist, holm, cr2 = null, la = null }) {
  // Inverse of a symmetric positive definite matrix by its eigenvalues; null when it is not (to 1e-10 of the largest).
  function spdInverse(M) {
    const e = la.eigSym(M), top = Math.max(...e.values);
    if (!(Math.min(...e.values) > 1e-10 * top)) return null;
    return M.map((_, i) => M.map((__, j) => e.values.reduce((s, l, k) => s + e.vectors[i][k] * e.vectors[j][k] / l, 0)));
  }
  /** data: columns { [response]: scores (numbers, or text with `levels`), [factor]: labels, [by]: labels, and any of
   *  [covariate]: numbers, [start]: numbers, [block]: labels, [holder]: ids }, one row per unit.
   *  options: { response, factor, by, levels (order of the scores, low to high; needed for text), control (label of
   *  `factor`; default the first sorted level), eachLevel, sesoi (an odds ratio above 1), covariate | covariates,
   *  start, block | blocks, holder }. */
  function ordinal2(data, o) {
    o = o && typeof o === 'object' ? o : {};
    const A = 'ordinal_two_way', { response, factor, by } = o;
    const startN = names(o.start), covN = [...names(o.covariates ?? o.covariate), ...startN], blkN = names(o.blocks ?? o.block), holder = o.holder ?? null;
    const extra = [...covN, ...blkN, ...(holder != null ? [holder] : [])];
    if (!data || typeof data !== 'object' || ![response, factor, by, ...extra].every(k => typeof k === 'string' && Array.isArray(data[k]))) return refuse(A, 'bad_columns');
    if (new Set([response, factor, by, ...extra]).size !== 3 + extra.length) return refuse(A, 'bad_columns');
    const n = data[response].length;
    if ([factor, by, ...extra].some(k => data[k].length !== n)) return refuse(A, 'columns_differ_in_length');
    if ([response, factor, by, ...extra].some(k => data[k].some(blank))) return refuse(A, 'missing_values');
    for (const c of covN) {
      if (!data[c].every(isNum)) return refuse(A, 'covariate_not_numbers', { column: c });
      if (data[c].every(v => v === data[c][0])) return refuse(A, 'covariate_has_no_spread', { column: c });
    }
    // Further terms under names of their own (x0, k0, ...; h the holder), so no column name can clash with the model's.
    const xcols = {}, xterms = [], xfactors = {}, xname = {}, xrole = {};
    covN.forEach((c, i) => { xcols['x' + i] = data[c]; xterms.push('x' + i); xname['x' + i] = c; xrole['x' + i] = startN.includes(c) ? 'start' : 'covariate'; });
    for (const [i, b] of blkN.entries()) {
      const col = data[b].map(keyOf), lv = sortLevels([...new Set(col)]);
      if (lv.length < 2) return refuse(A, 'block_has_one_level', { column: b });
      xcols['k' + i] = col; xterms.push('k' + i); xfactors['k' + i] = lv; xname['k' + i] = b; xrole['k' + i] = 'block';
    }
    const hold = holder != null ? data[holder].map(v => typeof v + ':' + v) : null;
    if (hold && !(cr2 && la)) return refuse(A, 'cluster_rule_not_loaded');
    const raw = data[response];
    if (!raw.every(v => (typeof v === 'number' && Number.isFinite(v)) || typeof v === 'string')) return refuse(A, 'values_not_scores');
    // The order of the scores: given, or numeric order; text cannot be ordered by the alphabet.
    let levels;
    if (o.levels != null) {
      if (!Array.isArray(o.levels) || o.levels.length < 2 || new Set(o.levels.map(keyOf)).size !== o.levels.length) return refuse(A, 'bad_levels');
      levels = o.levels.map(keyOf);
      if (raw.some(v => !levels.includes(keyOf(v)))) return refuse(A, 'value_not_in_levels');
    } else {
      if (!raw.every(v => typeof v === 'number')) return refuse(A, 'levels_needed');
      levels = [...new Set(raw)].sort((a, b) => a - b).map(keyOf);
    }
    const y = raw.map(keyOf);
    const fa = data[factor].map(keyOf), fb = data[by].map(keyOf);
    const lvA0 = sortLevels([...new Set(fa)]), lvB = sortLevels([...new Set(fb)]);
    if (lvA0.length < 2 || lvB.length < 2) return refuse(A, 'a_factor_has_one_level');
    const control = o.control != null ? keyOf(o.control) : lvA0[0];
    if (!lvA0.includes(control)) return refuse(A, 'bad_control');
    const lvA = [control, ...lvA0.filter(a => a !== control)], targets = lvA.slice(1);
    if (o.sesoi != null && !(typeof o.sesoi === 'number' && o.sesoi > 1)) return refuse(A, 'bad_sesoi');
    // Scores on the scale that nobody had are left out of the fit (no threshold can be placed for them).
    const unusedLevels = levels.filter(l => !y.includes(l));
    levels = levels.filter(l => y.includes(l));
    if (levels.length < 2) return refuse(A, 'no_spread');
    // Cells: every combination must hold a unit; the counts of each score are returned with it.
    const cells = [], rank = y.map(v => levels.indexOf(v));
    for (const a of lvA) for (const b of lvB) {
      const idx = y.map((_, i) => i).filter(i => fa[i] === a && fb[i] === b);
      cells.push({ levels: { [factor]: a, [by]: b }, n: idx.length, counts: levels.map(l => idx.filter(i => y[i] === l).length),
        medianRank: idx.length ? median(idx.map(i => rank[i])) : NaN });
    }
    if (cells.some(c => c.n === 0)) return refuse(A, 'empty_cell', { cells });
    // Holders: at least MIN_HOLDERS in all (nothing robust is given below that; few-cluster rule (c)).
    let hcount = null;
    if (hold) {
      const per = new Map(); hold.forEach(k => per.set(k, (per.get(k) || 0) + 1));
      const byCell = []; for (const a of lvA) for (const b of lvB) byCell.push(new Set(hold.filter((_, i) => fa[i] === a && fb[i] === b)).size);
      hcount = { holders: per.size, byCell, sizes: [...per.values()] };
      if (per.size < MIN_HOLDERS) return refuse(A, 'fewer_than_5_holders', { resultClass: 'C7', cells, counts: { total: n, holders: per.size, holdersByCell: byCell }, minimum: MIN_HOLDERS });
    }
    // The design gate of the few-cluster rule: Bell-McCaffrey df (HTZ eta for several rows) of contrast rows of the
    // slopes in the linear model 1 + the model's columns, one share per holder; no outcome and no estimate.
    function designGate(full) {
      const J1 = full.thresholds.length, cn = full.covNames.slice(J1), val = new Map();
      for (const t of targets) val.set('A' + t, fa.map(v => (v === t ? 1 : 0)));
      for (const b of lvB.slice(1)) val.set('B' + b, fb.map(v => (v === b ? 1 : 0)));
      for (const t of targets) for (const b of lvB.slice(1)) val.set('A' + t + ':B' + b, fa.map((v, i) => (v === t && fb[i] === b ? 1 : 0)));
      for (const k of xterms) { if (xfactors[k]) for (const l of xfactors[k].slice(1)) val.set(k + l, xcols[k].map(v => (v === l ? 1 : 0))); else val.set(k, xcols[k]); }
      if (!cn.every(c => val.has(c))) return null;
      const p = cn.length + 1, idx = new Map(), Om = [], sm = [];
      for (let i = 0; i < n; i++) {
        if (!idx.has(hold[i])) { idx.set(hold[i], Om.length); Om.push(Array.from({ length: p }, () => new Array(p).fill(0))); sm.push(new Array(p).fill(0)); }
        const g = idx.get(hold[i]), x = [1, ...cn.map(c => val.get(c)[i])];
        for (let a = 0; a < p; a++) { sm[g][a] += x[a]; for (let b = 0; b < p; b++) Om[g][a][b] += x[a] * x[b]; }
      }
      const tot = Om[0].map((r, a) => r.map((_, b) => Om.reduce((t, O) => t + O[a][b], 0))), cov = spdInverse(tot);
      if (!cov) return Object.assign(() => 0, { leverage: () => NaN });
      // the scores only feed cr2's covariance, which is not used here: any per-holder vectors with an invertible sum do
      const sums = sm.map((v, k) => v.map((x, a) => x + (k % p === a ? 1 : 0)));
      const eta = rows => { try { const c = cr2({ shares: Om, cov, sums, beta: new Array(p).fill(0), C: rows.map(L => [0, ...L.slice(J1)]) }); return c.ok && Number.isFinite(c.eta) ? c.eta : 0; } catch (e) { return 0; } };
      // Leverage of each holder in the design: the largest eigenvalue of C^(1/2) O_g C^(1/2), C = (X'X)^(-1), O_g = X_g'X_g.
      const mul = (A, B) => A.map(r => B[0].map((_, b) => r.reduce((t, v, k) => t + v * B[k][b], 0))), sym = M => M.map((r, i) => r.map((v, j) => (v + M[j][i]) / 2));
      let lev = null, CO = null;
      // The largest leverage among the holders that carry more than LEVERAGE_SHARE of the variance of some contrast in
      // the span of the rows: a holder's largest share over the span is the largest eigenvalue of
      // M^(-1/2) (R C O_g C R') M^(-1/2), M = R C R' (for one row, its share of that row's variance). It depends on the
      // span only, so not on which level of a factor is the reference.
      eta.leverage = rows0 => {
        try {
          if (!lev) { const e = la.eigSym(cov), root = cov.map((_, i) => cov.map((__, j) => e.values.reduce((t, l, k) => t + Math.sqrt(Math.max(l, 0)) * e.vectors[i][k] * e.vectors[j][k], 0)));
            lev = Om.map(O => Math.max(...la.eigSym(sym(mul(mul(root, O), root))).values)); CO = Om.map(O => mul(cov, O)); }
          const rows = rows0.map(L => [0, ...L.slice(J1)]), q = rows.length, CR = rows.map(L => cov.map(r => dot(r, L))), M = rows.map(a => CR.map(c => dot(a, c)));
          let W = [[1 / Math.sqrt(M[0][0])]];
          if (q > 1) { const e = la.eigSym(M); if (!(Math.min(...e.values) > 1e-12 * Math.max(...e.values))) return NaN; W = M.map((_, i) => M.map((__, j) => e.values.reduce((t, l, k) => t + e.vectors[i][k] * e.vectors[j][k] / Math.sqrt(l), 0))); }
          if (!W.every(r => r.every(Number.isFinite))) return NaN;
          const share = CO.map(Mg => {
            const N = rows.map(L => { const LCO = Mg[0].map((_, b) => dot(L, Mg.map(r => r[b]))); return CR.map(c => dot(LCO, c)); });   // R C O_g C R'
            return q === 1 ? N[0][0] * W[0][0] * W[0][0] : Math.max(...la.eigSym(sym(mul(mul(W, N), W))).values);
          });
          return Math.max(0, ...lev.filter((_, g) => share[g] > LEVERAGE_SHARE));
        } catch (e) { return NaN; }
      };
      return eta;
    }

    const z975 = dist.normInv(1 - (1 - LEVEL) / 2);
    // One run of the whole analysis for one link: interaction test, then the contrasts at the level asked for.
    function run(link, simpleForced) {
      const base = { response: 'y', levels, link };
      let full;
      try { full = ord.fit({ ...base, terms: ['A', 'B', 'A:B', ...xterms], factors: { A: lvA, B: lvB, ...xfactors }, ...(hold ? { cluster: 'h' } : {}) }, { y, A: fa, B: fb, ...xcols, ...(hold ? { h: hold } : {}) }); } catch (e) { return { ok: false, reason: 'model_not_fitted' }; }
      if (!full.ok) return { ok: false, reason: ENGINE[full.reason] || 'model_not_fitted', ...(full.separation ? { separation: full.separation } : {}) };
      if (full.aliased && full.aliased.length) return { ok: false, reason: 'aliased_terms', aliased: full.aliased.map(a => xname[a.term] || a.column) };
      if (hold) return clusteredRun(link, full, simpleForced);
      const tests = ord.termTests(full), tt = tests.find(t => t.term === 'A:B');
      if (!tt || !tt.ok) return { ok: false, reason: 'interaction_not_tested', engineReason: tt ? tt.reason : null };
      const present = tt.p < ALPHA, simple = simpleForced != null ? simpleForced : (!!o.eachLevel || present);
      // A recoded refit: 0/1 columns for `factor` (control the reference), `by` coded at reference r (simple)
      // or sum to zero (averaged; r = null), and their products.
      function recoded(r) {
        const cols = { y }, terms = [], aNames = targets.map((_, t) => 'a' + t);
        targets.forEach((t, k) => { cols[aNames[k]] = fa.map(v => (v === t ? 1 : 0)); terms.push(aNames[k]); });
        const others = r != null ? lvB.filter(b => b !== r) : lvB.slice(0, -1), last = lvB[lvB.length - 1];
        others.forEach((b, s) => {
          const bn = 'b' + s; cols[bn] = fb.map(v => (v === b ? 1 : r == null && v === last ? -1 : 0)); terms.push(bn);
          aNames.forEach(an => { cols[an + bn] = cols[an].map((x, i) => x * cols[bn][i]); terms.push(an + bn); });
        });
        let f;
        try { f = ord.fit({ ...base, terms: [...terms, ...xterms], factors: xfactors }, { ...cols, ...xcols }); } catch (e) { return { ok: false, reason: 'model_not_fitted' }; }
        if (!f.ok) return { ok: false, reason: ENGINE[f.reason] || 'model_not_fitted' };
        if (f.aliased && f.aliased.length) return { ok: false, reason: 'aliased_terms' };
        let pr;
        try { pr = ord.profile(f, { level: LEVEL, which: aNames }); } catch (e) { return { ok: false, reason: 'contrasts_not_computed' }; }
        return { ok: true, rows: pr.map((q, k) => ({ q, of: [targets[k], control], z: f.statistic[f.names.indexOf(aNames[k])] })), logLik: f.logLik };
      }
      const rows = [];
      for (const r of (simple ? lvB : [null])) {
        const rc = recoded(r);
        if (!rc.ok) return rc;
        // The same likelihood in every coding: a different maximum means a fit went wrong.
        if (Math.abs(rc.logLik - full.logLik) > 1e-6 * (1 + Math.abs(full.logLik))) return { ok: false, reason: 'model_not_fitted' };
        for (const { q, of, z } of rc.rows) {
          if (!q.lr) return { ok: false, reason: 'contrasts_not_computed' };
          rows.push({ of, ...(simple ? { at: { [by]: r } } : {}), estimate: tf(link, q.estimate), logEstimate: q.estimate, se: q.se,
            ci: [tf(link, q.lower), tf(link, q.upper)], ciOpen: [q.lowerOpen, q.upperOpen], interval: 'profile',
            waldCi: [tf(link, q.estimate - z975 * q.se), tf(link, q.estimate + z975 * q.se)], z,
            statistic: 'LR', value: q.lr.statistic, df: 1, ...pDisplay(q.lr.p) });
        }
      }
      const adj = holm(rows.map(r => r.p), rows.length), kind = link === 'logit' ? 'ratio' : 'difference', nul = link === 'logit' ? 1 : 0;
      rows.forEach((r, i) => {
        r.pHolm = adj[i]; r.pHolmShown = pDisplay(adj[i]).shown;
        r.resultClass = resultClass(r.ci, kind, link === 'logit' ? o.sesoi : null, adj[i] < ALPHA);
        r.rangeNotAdjustedNote = (r.ci[0] > nul || r.ci[1] < nul) && !(adj[i] < ALPHA);
      });
      // Each further term: its likelihood-ratio test (the term dropped); a covariate also with its Wald z and limits.
      const adjustedFor = xterms.map(k => {
        const t = tests.find(q => q.term === k), row = { term: xname[k], role: xrole[k] };
        if (!xfactors[k]) { const j = full.names.indexOf(k), b = full.coefficients[j], se = full.se[j]; Object.assign(row, { logEstimate: b, estimate: tf(link, b), se, ci: [tf(link, b - z975 * se), tf(link, b + z975 * se)], interval: 'wald', per: 'unit' }); }
        return t && t.ok ? { ...row, statistic: 'LR', value: t.statistic, df: t.df, ...pDisplay(t.p) } : { ...row, reason: t ? t.reason : 'not_tested' };
      });
      return { ok: true, full, present, simple, rows, kind, adjustedFor,
        interaction: { term: factor + ':' + by, statistic: 'LR', value: tt.statistic, df: tt.df, ...pDisplay(tt.p), present } };
    }
    const tf = (link, v) => (link === 'logit' ? Math.exp(v) : v);

    // The holder route: the treatment-coded fit with the engine's per-holder parts; every effect a contrast row L of
    // its coefficients (thresholds first), under the few-cluster rule described at the top of this file.
    function clusteredRun(link, full, simpleForced) {
      const c = full.cluster, nm = full.covNames, beta = [...full.thresholds, ...full.coefficients], ix = new Map(nm.map((v, i) => [v, i]));
      const gate = designGate(full);
      // Two columns under one name (a level label that spells another column, such as 't:Bm') cannot be told apart by name.
      if (!gate || beta.some(v => !Number.isFinite(v)) || ix.size !== nm.length) return { ok: false, reason: 'columns_not_matched' };
      // The df factor for unequal holders (top of this file).
      const CO = c.shares.map(O => full.cov.map(r => O[0].map((_, b) => r.reduce((t, v, k) => t + v * O[k][b], 0))));   // C O_g
      const shareOf = L => { const CL = full.cov.map(r => dot(r, L)); return CO.map(M => L.reduce((t, l, a) => (l === 0 ? t : t + l * dot(M[a], CL)), 0)).map(x => Math.max(x, 0)); };
      const leverageOf = rows => gate.leverage(rows);
      const sizeFactor = L => {
        const v = shareOf(L);
        const sat = w => { const a = w.reduce((t, x) => t + x, 0), b = w.reduce((t, x) => t + x * x, 0); return b > 0 ? a * a / b : 0; };
        const d0 = sat(v), d1 = sat(v.map((x, g) => x * c.sizes[g]));
        return d0 > 0 ? Math.min(1, d1 / d0) : 0;
      };
      const row = pairs => { const L = new Array(nm.length).fill(0); for (const [k, v] of pairs) { if (!ix.has(k)) throw new Error('column ' + k); L[ix.get(k)] += v; } return L; };
      const small = rows => { try { const r = cr2({ shares: c.shares, cov: full.cov, sums: c.scoreSums, beta, C: rows }); return r.ok ? r : { ok: false, reason: String(r.reason).replace(/-/g, '_') }; } catch (e) { return { ok: false, reason: 'variance_singular' }; } };
      // One contrast: estimate, CR2 SE, Bell-McCaffrey df, design df; t, P and limits only when both df reach MIN_SMALL_DF.
      function one(L) {
        const est = dot(L, beta), r = small([L]), out = { estimate: tf(link, est), logEstimate: est, seModel: Math.sqrt(quad(L, full.cov)), variance: 'CR2', interval: 'wald_t' };
        const none = reason => ({ ...out, ci: null, statistic: 't', value: null, p: null, pShown: null, reason });
        if (!r.ok) return { ...none(r.reason), se: null, df: null, designDf: null };
        const sizeF = sizeFactor(L), se = Math.sqrt(quad(L, r.cov)), df = r.eta * sizeF, designDf = gate([L]);
        const leverage = leverageOf([L]);
        Object.assign(out, { se, df, designDf, sizeFactor: sizeF, leverage });
        if (!Number.isFinite(leverage)) return none('variance_singular');
        if (leverage > MAX_LEVERAGE + LEVERAGE_TOL) return none('holder_dominates');
        if (!(df >= MIN_SMALL_DF && designDf * sizeF >= MIN_SMALL_DF && se > 0)) return none('too_few_effective_clusters');
        const q = dist.tInv(1 - (1 - LEVEL) / 2, df), t = est / se;
        return { ...out, ci: [tf(link, est - q * se), tf(link, est + q * se)], statistic: 't', value: t, ...pDisplay(dist.tTwoSided(t, df)) };
      }
      // Several rows together (the interaction, a block): the HTZ approximate F on (q, eta - q + 1).
      function joint(rows) {
        const q = rows.length, r = small(rows), none = (reason, more = {}) => ({ statistic: 'F', value: null, df: null, p: null, pShown: null, reason, ...more });
        if (!r.ok) return none(r.reason);
        const designDf = gate(rows), sizeF = Math.min(...rows.map(sizeFactor)), eta = r.eta * sizeF, d2 = eta - q + 1, F = (d2 / (eta * q)) * r.Q, leverage = leverageOf(rows);
        if (!Number.isFinite(leverage)) return none('variance_singular', { eta, designDf, sizeFactor: sizeF });
        if (leverage > MAX_LEVERAGE + LEVERAGE_TOL) return none('holder_dominates', { eta, designDf, sizeFactor: sizeF, leverage });
        if (!(eta >= MIN_SMALL_DF && d2 >= 1 && designDf * sizeF >= MIN_SMALL_DF && Number.isFinite(F))) return none('too_few_effective_clusters', { eta, designDf, sizeFactor: sizeF });
        return { statistic: 'F', value: F, df: [q, d2], eta, designDf, sizeFactor: sizeF, leverage, method: 'cr2_htz', ...pDisplay(dist.fSf(F, q, d2)) };
      }
      let rows, inter, adjustedFor;
      const kind = link === 'logit' ? 'ratio' : 'difference', nul = link === 'logit' ? 1 : 0;
      let present, simple;
      try {
        inter = joint(targets.flatMap(t => lvB.slice(1).map(b => row([['A' + t + ':B' + b, 1]]))));
        present = inter.p == null ? null : inter.p < ALPHA;
        simple = simpleForced != null ? simpleForced : (!!o.eachLevel || present !== false);
        rows = [];
        for (const r of (simple ? lvB : [null])) for (const t of targets) {
          const L = row([['A' + t, 1], ...lvB.slice(1).filter(b => r == null || b === r).map(b => ['A' + t + ':B' + b, r == null ? 1 / lvB.length : 1])]);
          rows.push({ of: [t, control], ...(simple ? { at: { [by]: r } } : {}), ...one(L) });
        }
        adjustedFor = xterms.map(k => ({ term: xname[k], role: xrole[k], ...(xfactors[k] ? joint(xfactors[k].slice(1).map(l => row([[k + l, 1]]))) : { ...one(row([[k, 1]])), per: 'unit' }) }));
      } catch (e) { return { ok: false, reason: 'columns_not_matched' }; }
      // Holm: a contrast with no P is untested and counted last, so the others keep the whole family's multipliers.
      const adj = holm(rows.map(r => (r.p == null ? 1 : r.p)), rows.length), some = rows.some(r => r.p == null);
      rows.forEach((r, i) => {
        if (r.p == null) { r.resultClass = 'C7'; return; }
        r.pHolm = adj[i]; r.pHolmShown = pDisplay(adj[i]).shown; if (some) r.holmPartner = 'withheld';
        r.resultClass = resultClass(r.ci, kind, link === 'logit' ? o.sesoi : null, adj[i] < ALPHA);
        r.rangeNotAdjustedNote = (r.ci[0] > nul || r.ci[1] < nul) && !(adj[i] < ALPHA);
      });
      return { ok: true, full, present, simple, rows, kind, adjustedFor, interaction: { term: factor + ':' + by, ...inter, present } };
    }

    const main = run('logit');
    if (!main.ok) { const { ok, ...rest } = main; return refuse(A, main.reason, { ...rest, cells }); }
    // The proportional-odds check on the interaction model (information only; never switches the test).
    let po;
    try { po = ord.proportionalOdds(main.full); } catch (e) { po = { ok: false, reason: 'not_computable' }; }
    const poCheck = { id: 'proportional_odds', method: 'likelihood_ratio_partial', on: 'interaction_model', switchesTest: false };
    // All terms relaxed together when that fit exists; else each term relaxed alone (the engine's per-term
    // tests): 'departure' if any is below alpha, 'no_departure' only if every term was tested.
    const tname = t => (t === 'A' ? factor : t === 'B' ? by : t === 'A:B' ? factor + ':' + by : xname[t] || t);
    // With holders the two checks below still take the rows as independent (likelihood ratio and Brant): `rows: 'independent'`.
    if (hold) poCheck.rows = 'independent';
    if (!po.ok) Object.assign(poCheck, { outcome: 'not_computable', reason: po.reason });
    else {
      const terms = po.lr.terms.map(t => ({ term: tname(t.term), ...(t.ok ? { statistic: 'LR', value: t.statistic, df: t.df, p: t.p } : { reason: t.reason, df: t.df }) }));
      if (po.lr.ok) Object.assign(poCheck, { basis: 'all_terms', statistic: 'LR', value: po.lr.statistic, df: po.lr.df, p: po.lr.p, threshold: ALPHA, outcome: po.lr.p < ALPHA ? 'departure' : 'no_departure', terms });
      else {
        const done = terms.filter(t => Number.isFinite(t.p));
        Object.assign(poCheck, { basis: 'each_term', allTermsReason: po.lr.reason, threshold: ALPHA, terms,
          outcome: done.some(t => t.p < ALPHA) ? 'departure' : done.length === terms.length && done.length ? 'no_departure' : 'not_computable' });
      }
    }
    const brant = po.ok && po.brant ? po.brant : { ok: false, reason: po.reason };
    const brantCheck = { id: 'proportional_odds_brant', method: 'brant', on: 'interaction_model', switchesTest: false, ...(hold ? { rows: 'independent' } : {}),
      ...(brant.ok ? { statistic: 'chi2', value: brant.statistic, df: brant.df, p: brant.p, threshold: ALPHA, outcome: brant.p < ALPHA ? 'departure' : 'no_departure', ...(brant.warning ? { warning: brant.warning } : {}) }
        : { outcome: 'not_computable', reason: brant.reason, ...(Number.isFinite(brant.nonNested) ? { nonNested: brant.nonNested } : {}) }) };
    const sizes = cells.map(c => c.n);
    const out = {
      ok: true, analysis: A, scale: 'log', factors: { factor, by }, levels: { [factor]: lvA, [by]: lvB, score: levels }, unusedLevels, cells,
      model: { kind: 'proportional_odds', link: 'logit', thresholds: main.full.thresholds, thresholdNames: main.full.thresholdNames, logLik: main.full.logLik,
        terms: [factor, by, factor + ':' + by, ...xterms.map(k => xname[k])], ...(hold ? { variance: 'cluster_robust_cr2', method: 'cr2_score_bm_t', holders: hcount.holders } : {}) },
      test: main.interaction.p == null ? null : main.interaction, ...(main.interaction.p == null ? { testReason: main.interaction.reason } : {}), interaction: main.interaction,
      effect: { kind: 'ratio', measure: 'cumulative_odds_ratio', direction: 'higher_score', level: LEVEL, interval: hold ? 'wald_t' : 'profile',
        report: main.simple ? 'simple_effects' : 'main_effect', reason: o.eachLevel ? 'asked_each_level' : main.present ? 'interaction_present' : main.present == null ? 'interaction_not_tested' : 'no_interaction',
        family: { adjustment: 'holm', size: main.rows.length, rule: 'each_against_control', control }, contrasts: main.rows },
      checks: [poCheck, brantCheck,
        { id: 'units_per_cell', statistic: 'smallest_n', value: Math.min(...sizes), outcome: new Set(sizes).size > 1 ? 'unequal_cells' : 'equal_cells', switchesTest: false }],
      counts: { total: n, byCell: sizes, ...(hold ? { holders: hcount.holders, holdersByCell: hcount.byCell } : {}) },
    };
    if (xterms.length) out.adjustedFor = main.adjustedFor;
    const dom = r => r.reason === 'holder_dominates';
    if (hold) {
      const shown = [...main.rows, main.interaction].filter(r => r.p != null), eff = shown.map(r => Math.min(Array.isArray(r.df) ? r.eta : r.df, r.designDf * r.sizeFactor));
      const key = [...main.rows, main.interaction], tested = [...key, ...(main.adjustedFor || [])];
      const deff = main.rows.filter(r => r.se != null).map(r => (r.se / r.seModel) ** 2), least = eff.length ? Math.min(...eff) : null;
      out.checks.push(
        { id: 'holders', value: hcount.holders, minPerCell: Math.min(...hcount.byCell), threshold: MIN_HOLDERS, switchesTest: false },
        { id: 'holder_size', min: Math.min(...hcount.sizes), max: Math.max(...hcount.sizes), switchesTest: false },
        { id: 'design_effect', statistic: 'largest_variance_ratio', value: deff.length ? Math.max(...deff) : null, values: deff, switchesTest: false },
        // every test of the main analysis, the further terms included; `withheld` counts those with no P for this cause
        { id: 'holder_leverage', value: Math.max(0, ...tested.map(r => r.leverage).filter(Number.isFinite)), threshold: MAX_LEVERAGE, share: LEVERAGE_SHARE,
          withheld: tested.filter(dom).length, outcome: tested.some(dom) ? 'dominates' : 'ok', switchesTest: false },
        // no P anywhere: 'holder_dominates' when that is the cause of every withheld test, else 'too_few'
        { id: 'effective_df', value: least, threshold: MIN_SMALL_DF, warn: WARN_SMALL_DF, withheld: main.rows.filter(r => r.p == null).length + (main.interaction.p == null ? 1 : 0),
          outcome: least == null ? (key.every(dom) ? 'holder_dominates' : 'too_few') : least < WARN_SMALL_DF ? 'few' : 'ok', switchesTest: false });
      out.warnings = least != null && least < WARN_SMALL_DF ? ['few_effective_clusters'] : [];
      if (!shown.length) out.resultClass = 'C7';
    }
    // Sensitivity (fixed in advance): the probit link, contrasts at the same level as the main result.
    // With holders the leverage gate is on the design, the same for both links: a test withheld in the main analysis
    // for a dominating holder is withheld here too.
    const pb = run('probit', main.simple);
    if (!pb.ok) out.sensitivity = { id: 'probit_link', basis: 'link_choice', result: null, reason: pb.reason };
    else {
      // Agreement: the interaction verdict, and per contrast its sign and its broad class (Holm decides).
      const verdict = res => [res.present, ...res.rows.map(r => Math.sign(r.logEstimate) + (r.p == null ? 'C7' : broad(resultClass(r.ci, res.kind, null, r.pHolm < ALPHA))))].join();
      out.sensitivity = { id: 'probit_link', basis: 'link_choice', result: { interaction: pb.interaction, contrasts: pb.rows, kind: 'difference', scale: 'latent' },
        sameClass: verdict(pb) === verdict(main) };
    }
    // Partial proportional odds on the interaction model (information beside the sensitivity; never switches the test).
    // With holders it is not given: its tests are likelihood-ratio and score tests on independent rows.
    const part = hold ? { id: 'partial_proportional_odds', basis: 'proportional_odds_assumption', outcome: 'not_computable', reason: 'not_with_holders', switchesTest: false } : partialOdds(ord, dist, main.full, { fa: 'A', fb: 'B', lvA, lvB, simple: main.simple, score: po.ok ? po.score : null, names: { A: factor, B: by, 'A:B': factor + ':' + by } });
    if (part.contrasts) {
      // Agreement: every cut's log ratio has the sign of the main contrast it belongs to (same order).
      part.sameDirection = part.contrasts.length === main.rows.length && part.contrasts.every((c, i) => c.cuts.every(q => Math.sign(q.logEstimate) === Math.sign(main.rows[i].logEstimate)));
    }
    out.sensitivityPartial = part;
    return out;
  }
  return { ordinal2 };
}

let pending = null;
/** load(options) -> { ordinal2 }. In a browser pass the linear algebra bytes: load({ linalgBytes }). */
export function load(options = {}) {
  if (!pending) pending = (async () => {
    const base = await loadResults(options);
    let bytes = options.linalgBytes;
    if (!bytes) { const { readFileSync } = await import('node:fs'); bytes = readFileSync(new URL('../linalg/pkg/tally_linalg.wasm', import.meta.url)); }
    const [la, dist] = await Promise.all([loadLinalg(bytes), loadDist(options.distBytes)]);
    return createOrdinal2({ ord: createOrdinal({ la, dist }), dist, holm: base.holm, cr2: createSurvival({ la, dist }).cr2Parts, la });
  })().catch(e => { pending = null; throw e; });
  return pending;
}
