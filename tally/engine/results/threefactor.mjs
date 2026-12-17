// Tally engine, results: three factors with every interaction for counts, scores, yes/no and times.
// MIT, Copyright (c) 2026 Daniel Brady. Clean-room. Keys, numbers and reason codes only; no visible words.
//
//   nbthreeway(data, options)  counts: negative binomial GLM (log link, theta by maximum likelihood), rate ratios
//   ordinal3(data, options)    scores: proportional-odds model (logit link), cumulative odds ratios
//   logit3(data, options)      yes/no: logistic regression, odds ratios; `by` may name ONE factor (the two-factor
//                              logistic model) or two
//   cox3(data, options)        times: Cox regression (Efron ties), hazard ratios
//
// Decision: tally/engine/CHOOSER-GAPS.md section 1 and pipeline/tally-v1/QUESTIONS.md (19 November 2026,
// "three_things by kind" and "three-factor wrappers: events per coefficient, theta, monotone likelihood").
// The model is always the full factorial y ~ A*B*C. Nothing here falls back to a smaller model.
//
// Tests (follow threeWay in factorial.mjs): likelihood ratio per term, Type III primary with sum-to-zero coding
// (the term's columns dropped from the sum-coded design, as car::Anova(type = 3) with contr.sum), highest order
// first; Type II (the term against the model without it, both without the terms that contain it) is the sealed
// sensitivity, always given because the two differ in these models even with equal cells. The designs are built
// here as numeric columns, so every engine sees the same model.
//
// Reporting rule (threeWay's): the three-way interaction present (P < 0.05) or `eachLevel` -> simple effects of
// `factor` in each cell of by[0] x by[1], and the simple interaction factor:by[0] at each level of by[1]
// (likelihood ratio, Holm); else factor:by[0] and factor:by[1] both present -> each cell; one of them -> each
// level of that factor (averaged over the other); none -> the effect averaged over both. Averages are over the
// linear predictor with equal weights (as emmeans). Each effect is one coefficient of a refit of the same model
// in another coding (the control as reference of `factor`; a `by` factor coded with the level as reference for a
// simple effect, sum to zero for an average); the maximum is the same in every coding (checked: a different
// maximum is refused). Effect: exp(coefficient), level against the control, with the profile-likelihood interval
// (headline) and the Wald interval beside it; P by the likelihood-ratio test of that coefficient; Holm across the
// family (policy 4.4).
//
// Cautions carried in the result, never refusals: `three_way_interaction_low_power` (always with three factors, not for logit2:
// its standard error on the log scale is about sqrt(32/n) at a share of 0.5, n per cell); `few_events_per_coefficient`
// (logit3, cox3: 5 to under 10); `lr_liberal_small_samples` (nbthreeway); `firth_fitted_toward_half` (logit3 after
// the planned Firth refit).
//
// Events per coefficient (logit3 and cox3; data-quality tier, two independent reviewers agreed, QUESTIONS.md):
// events = the smaller of the yes and no totals (logit3), the observed events (cox3); coefficients = the slopes of
// the full model (cells - 1; no intercept). Refused below 5 (`too_few_events_per_coefficient`): Vittinghoff and
// McCulloch (2007, Am J Epidemiol 165:710) found bias, coverage and test size acceptable at 5 to 9 and problems
// frequent at 2 to 4. Caution below 10: Peduzzi et al. (1996, J Clin Epidemiol 49:1373, logistic; 1995, 48:1503,
// Cox). Not stricter: van Smeden et al. (2016, BMC Med Res Methodol 16:163) show the 10 has weak support and most
// low-count damage is separation, which is handled by its own rule.
//
// Per wrapper:
// - nbthreeway is WITHHELD (NB_LR_MIN_CELL; NOTES.md, "nbtwoway and nbthreeway: size at small samples"): its tests
//   reject a true null too often at every size measured, so the result has test null, testReason, interaction.p,
//   .present and .twoWay null, the simple effects at every combination of the `by` levels as estimates only, and
//   sensitivity.result and sensitivityFamily.result null; what is described here is kept under `unadjusted`
//   (basis 'information'), where the R references check it.
// - nbthreeway: theta is re-estimated in every reduced fit (a likelihood ratio needs each model at its own
//   maximum; as anova(m0, m1) on two MASS::glm.nb fits and as nbtwoway). For the three-way interaction the value
//   with theta held at the full model's estimate (car::Anova on a glm.nb fit) is given beside it, as information
//   (`interaction.thetaHeld`); it is never the decision. Poisson only when theta's estimate in the full model
//   reaches its upper boundary (no overdispersion), named in `model.fallback`; a reduced or recoded fit at the
//   boundary while the full model has a finite theta makes that test `refit_failed` (the interaction test or a
//   contrast: refused, `theta_at_boundary`). A cell of zeros is refused (`all_zero_cell`). Sensitivity beside
//   Type II (as nbtwoway, TA-G11-1): quasi-Poisson, F tests, the contrasts at the same level.
// - ordinal3: checks (information): proportional odds on the full model, likelihood-ratio form and Brant.
//   Sensitivity beside Type II (as ordinal2): the probit link at the same level.
// - logit3: separation in the full model -> the whole analysis is refitted with Firth's penalised likelihood
//   (the plan's step, `onSeparation: 'firth'`, the default; penalised likelihood-ratio tests, Heinze and Schemper
//   2002), named in `model.method` and `model.fallback`; with `onSeparation: 'refuse'` it is refused
//   (`separation`). Never a silent switch.
// - cox3: a monotone likelihood (no finite maximum, for example a cell without events) is refused
//   (`monotone_likelihood`; a cell without events is refused first, `cell_without_events`): the engine's Firth fit
//   uses Breslow ties, so it would change the estimator and the ties at once, and the estimate for such a cell
//   would come from the penalty. Optional `strata` (a column): a stratified baseline hazard. Check: the
//   proportional-hazards score test (rank time) on the full model.
import { load as loadResults, pDisplay, resultClass, sortLevels } from './results.mjs';
import { loadLinalg } from '../linalg/linalg.mjs';
import { loadDist } from '../lm/boost-dist.mjs';
import { createGlm } from '../glm/glm.mjs';
import { rowUnits, withUnits } from './units.mjs';
import { createOrdinal } from '../ordinal/ordinal.mjs';
import { createSurvival as createEngine } from '../survival/survival.mjs';

const ALPHA = 0.05, LEVEL = 0.95, EPC_REFUSE = 5, EPC_CAUTION = 10;
const refuse = (analysis, reason, extra = {}) => ({ ok: false, analysis, reason, ...extra });
const broad = c => (/^C[123]$|C0_difference/.test(c) ? 'difference' : /^C[45]$|C0_inconclusive/.test(c) ? 'inconclusive' : c);
const keyOf = v => String(v);
const blank = v => v === null || v === undefined || v === '' || (typeof v === 'number' && !Number.isFinite(v));
const sum = a => a.reduce((s, v) => s + v, 0);
const median = a => { const s = [...a].sort((x, y) => x - y), h = s.length >> 1; return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2; };
// Engine refusal codes (kebab case) to result reason codes.
const ENGINE = { separation: 'separation', 'estimate-at-boundary': 'estimate_at_boundary', 'not-converged': 'model_not_fitted', 'no-valid-step': 'model_not_fitted',
  'rank-lost': 'aliased_terms', 'outcome-constant': 'no_spread', 'no-residual-df': 'no_residual_df', 'no-overdispersion': 'theta_at_boundary',
  'empty-category': 'empty_category', 'no-events': 'no_events', 'monotone-likelihood': 'monotone_likelihood', 'variance-singular': 'aliased_terms', overflow: 'model_not_fitted' };
const engineReason = r => ENGINE[r] || 'model_not_fitted';

/** Columns, factors and cells shared by the four wrappers. `extra`: other column names that must be present.
 *  minBy: 1 lets `by` name one factor. Returns { err } or the parsed design. */
function readDesign(A, data, o, extra, minBy, takesBlock) {
  const { response, factor } = o, by = Array.isArray(o.by) ? o.by : typeof o.by === 'string' ? [o.by] : [];
  if (by.length > 2 || by.length < minBy) return { err: refuse(A, 'bad_columns') };
  if (o.block != null && (!takesBlock || by.length !== 1)) return { err: refuse(A, 'bad_columns') };
  const blocks = o.block == null ? [] : Array.isArray(o.block) ? o.block : [o.block];
  const names = [response, factor, ...by, ...blocks, ...extra];
  if (!data || typeof data !== 'object' || !names.every(k => typeof k === 'string' && Array.isArray(data[k]))) return { err: refuse(A, 'bad_columns') };
  if (new Set(names).size !== names.length) return { err: refuse(A, 'bad_columns') };
  const n = data[response].length;
  if (names.some(k => data[k].length !== n)) return { err: refuse(A, 'columns_differ_in_length') };
  if (names.some(k => data[k].some(blank))) return { err: refuse(A, 'missing_values') };
  const fa = data[factor].map(keyOf), fby = by.map(b => data[b].map(keyOf));
  const lvA0 = sortLevels([...new Set(fa)]), lvBy = fby.map(f => sortLevels([...new Set(f)]));
  if (lvA0.length < 2 || lvBy.some(l => l.length < 2)) return { err: refuse(A, 'a_factor_has_one_level') };
  const control = o.control != null ? keyOf(o.control) : lvA0[0];
  if (!lvA0.includes(control)) return { err: refuse(A, 'bad_control') };
  if (o.sesoi != null && !(typeof o.sesoi === 'number' && o.sesoi > 1)) return { err: refuse(A, 'bad_sesoi') };
  const lvA = [control, ...lvA0.filter(a => a !== control)];
  // Cells in the order factor (slowest), by[0], by[1]; each holds the row numbers of its units.
  const cells = [];
  const walk = (k, lev, rows) => {
    if (k === by.length) { cells.push({ levels: { [factor]: lev[0], ...Object.fromEntries(by.map((b, j) => [b, lev[j + 1]])) }, idx: rows }); return; }
    for (const l of lvBy[k]) walk(k + 1, [...lev, l], rows.filter(i => fby[k][i] === l));
  };
  for (const a of lvA) walk(0, [a], fa.map((_, i) => i).filter(i => fa[i] === a));
  // job dead-paths-3b (6 Dec 2026, two science checks): one thing allowed for (logit2 only), an additive main effect in the
  // sum-to-zero coding, in every fit and never in an interaction; the tests and ratios are of the two questions, adjusted for it
  // a block with one level allows for nothing: listed as unused and left out (as ancova2; polish of job dead-paths-3b)
  const all = blocks.map(name => { const f = data[name].map(keyOf); return { name, f, lv: sortLevels([...new Set(f)]) }; }), blk = all.filter(b => b.lv.length >= 2);
  return { n, factor, by, fa, fby, lvA, lvBy, control, targets: lvA.slice(1), cells, slopes: cells.length - 1 + sum(blk.map(b => b.lv.length - 1)), blk: blk.length ? blk : null,
    blocksUnused: all.filter(b => b.lv.length < 2).map(b => b.name) };
}

const SUM_CODING = Symbol('sum-to-zero coding');
/** The design as numeric columns. codeA: 'sum' or 'treatment' (the control the reference). refs[k]: a level of
 *  by[k] (treatment coding with that reference) or null (sum to zero, the last level -1).
 *  Returns { cols, groups: { termKey: [column names] }, order: [column names] }; term keys 'A', 'B', 'C', 'A:B', ... */
function design(D, codeA, refs) {
  const { fa, fby, lvA, lvBy } = D, cols = {}, groups = {}, main = [];
  // sum-to-zero coding is marked by SUM_CODING, never by text: a level may itself be labelled "sum"
  const code = (f, lv, ref, tag) => {
    const others = ref === SUM_CODING ? lv.slice(0, -1) : lv.filter(l => l !== ref), last = lv[lv.length - 1];
    return others.map((l, s) => { const name = tag + s; cols[name] = f.map(v => (v === l ? 1 : ref === SUM_CODING && v === last ? -1 : 0)); return name; });
  };
  main.push(code(fa, lvA, codeA === 'sum' ? SUM_CODING : lvA[0], 'a'));
  fby.forEach((f, k) => main.push(code(f, lvBy[k], refs[k] == null ? SUM_CODING : refs[k], k === 0 ? 'b' : 'c')));
  const keys = ['A', 'B', 'C'].slice(0, main.length);
  keys.forEach((k, i) => { groups[k] = main[i]; });
  const product = (ns) => { const name = ns.join('_'); cols[name] = cols[ns[0]].map((_, i) => ns.reduce((p, q) => p * cols[q][i], 1)); return name; };
  const cross = (sets) => sets.reduce((acc, set) => acc.flatMap(a => set.map(s => [...a, s])), [[]]).map(product);
  for (let i = 0; i < main.length; i++) for (let j = i + 1; j < main.length; j++) groups[keys[i] + ':' + keys[j]] = cross([main[i], main[j]]);
  if (main.length === 3) groups['A:B:C'] = cross(main);
  const termOrder = main.length === 3 ? ['A', 'B', 'C', 'A:B', 'A:C', 'B:C', 'A:B:C'] : ['A', 'B', 'A:B'];
  const blockCols = (D.blk || []).flatMap((b, j) => code(b.f, b.lv, SUM_CODING, 'k' + j + '_'));
  return { cols, groups, termOrder, order: termOrder.flatMap(t => groups[t]).concat(blockCols) };
}

/** The shared analysis on a backend `be`:
 *    be.fit(names, cols) -> { ok, reason?, ... }           one fit of the columns `names`
 *    be.lr(small, big)   -> { ok, statistic, df, p, F? }   likelihood ratio (or F) of nested fits
 *    be.profile(fit, names) -> [{ estimate, se, z, lower, upper, lowerOpen, upperOpen, failed, lr: { statistic, p } }]
 *    be.same(f, g)       -> the two fits reached the same maximum
 *    be.crit             -> the Wald critical value; be.F -> tests are F (quasi family)
 *  Returns { ok: false, reason, ... } or { ok, full, rows3, rows2, verdict, at, reason, contrasts, simpleInteractions }. */
function analyse(D, be, o, holm, atForced) {
  const S = design(D, 'sum', D.by.map(() => null)), three = D.by.length === 2;
  const nameOf = { A: D.factor, B: D.by[0], C: D.by[1] }, label = t => t.split(':').map(v => nameOf[v]).join(':');
  const cache = new Map();
  const fitSum = names => { const k = names.join(); if (!cache.has(k)) cache.set(k, be.fit(names, S.cols)); return cache.get(k); };
  const full = fitSum(S.order);
  if (!full.ok) return full;
  const contains = (t, u) => u !== t && t.split(':').every(v => u.split(':').includes(v));
  const without = drop => S.order.filter(c => !drop.includes(c));
  const testRow = (t, small, big) => {
    const df = S.groups[t].length, row = { term: label(t), df };
    if (!small.ok || !big.ok) return { ...row, statistic: be.F ? 'F' : 'LR', value: NaN, ...pDisplay(NaN), reason: 'refit_failed', engineReason: !small.ok ? small.reason : big.reason };
    let c;
    try { c = be.lr(small, big); } catch (e) { c = { ok: false }; }
    if (!c.ok || !Number.isFinite(c.p)) return { ...row, statistic: be.F ? 'F' : 'LR', value: NaN, ...pDisplay(NaN), reason: 'refit_failed' };
    return { ...row, statistic: be.F ? 'F' : 'LR', value: c.statistic, ...(be.F ? { df: [c.df1, c.df2] } : {}), ...pDisplay(c.p) };
  };
  const top = three ? 'A:B:C' : 'A:B', keep = [...S.termOrder].reverse().sort((x, y) => y.split(':').length - x.split(':').length || S.termOrder.indexOf(x) - S.termOrder.indexOf(y));
  const rows3 = keep.map(t => testRow(t, fitSum(without(S.groups[t])), full));
  const rows2 = keep.map((t, i) => {
    if (t === top) return { ...rows3[i] };
    const rel = S.termOrder.filter(u => contains(t, u)).flatMap(u => S.groups[u]);
    return testRow(t, fitSum(without([...rel, ...S.groups[t]])), fitSum(without(rel)));
  });
  const row = (rows, t) => rows[keep.indexOf(t)], pres = (rows, t) => row(rows, t).p < ALPHA;
  const ir = row(rows3, top);
  if (!Number.isFinite(ir.p)) return { ok: false, reason: ir.engineReason === 'theta_at_boundary' ? 'theta_at_boundary' : 'interaction_not_tested' };
  // Where the effect of `factor` is reported: positions in `by` (threeWay's rule; twoWay's with one `by`).
  const decide = rows => {
    if (!three) return pres(rows, 'A:B') ? { at: [0], reason: 'interaction_present' } : { at: [], reason: 'no_interaction' };
    const ab = pres(rows, 'A:B'), ac = pres(rows, 'A:C');
    if (pres(rows, top)) return { at: [0, 1], reason: 'three_way_interaction_present' };
    if (ab && ac) return { at: [0, 1], reason: 'both_two_way_interactions_present' };
    if (ab) return { at: [0], reason: 'interaction_present' };
    if (ac) return { at: [1], reason: 'interaction_present' };
    return { at: [], reason: 'no_interaction' };
  };
  const lowerOrderMissing = (three ? ['A:B', 'A:C'] : []).some(t => !Number.isFinite(row(rows3, t).p));
  let dec = decide(rows3);
  if (o.eachLevel) dec = { at: D.by.map((_, k) => k), reason: 'asked_each_level' };
  else if (lowerOrderMissing && dec.at.length < 2 && !atForced) return { ok: false, reason: 'interaction_not_tested' };
  if (atForced) dec = { at: atForced, reason: dec.reason };
  const { at } = dec;
  // The contrasts: one recoded refit for each combination of the levels of the `by` factors in `at`.
  const combos = at.reduce((acc, k) => acc.flatMap(c => D.lvBy[k].map(l => ({ ...c, [k]: l }))), [{}]);
  const rows = [];
  for (const combo of combos) {
    const R = design(D, 'treatment', D.by.map((_, k) => (k in combo ? combo[k] : null)));
    const f = be.fit(R.order, R.cols);
    if (!f.ok) return { ok: false, reason: f.reason };
    if (!be.same(f, full)) return { ok: false, reason: 'model_not_fitted' };
    let pr;
    try { pr = be.profile(f, R.groups.A); } catch (e) { return { ok: false, reason: 'contrasts_not_computed' }; }
    for (let k = 0; k < pr.length; k++) {
      const q = pr[k];
      if (!q.lr || !Number.isFinite(q.lr.p) || q.failed || !Number.isFinite(q.estimate)) return { ok: false, reason: 'contrasts_not_computed' };
      rows.push({ of: [D.targets[k], D.control], ...(at.length ? { at: Object.fromEntries(at.map(j => [D.by[j], combo[j]])) } : {}),
        estimate: be.tf(q.estimate), logEstimate: q.estimate, se: q.se, ci: [be.tf(q.lower), be.tf(q.upper)], ciOpen: [!!q.lowerOpen, !!q.upperOpen], interval: 'profile',
        waldCi: [be.tf(q.estimate - be.crit * q.se), be.tf(q.estimate + be.crit * q.se)], [be.F ? 't' : 'z']: q.z,
        statistic: be.F ? 'F' : 'LR', value: q.lr.statistic, df: be.F ? [1, q.lr.df2] : 1, ...pDisplay(q.lr.p) });
    }
  }
  const adj = holm(rows.map(r => r.p), rows.length);
  rows.forEach((r, i) => {
    r.pHolm = adj[i]; r.pHolmShown = pDisplay(adj[i]).shown;
    r.resultClass = resultClass(r.ci, be.kind, be.kind === 'ratio' ? o.sesoi : null, adj[i] < ALPHA);
    r.rangeNotAdjustedNote = (r.ci[0] > be.nul || r.ci[1] < be.nul) && !(adj[i] < ALPHA);
  });
  // Simple interactions: factor:by[0] at each level of by[1] (its columns dropped from the model coded with that
  // level as the reference of by[1]), Holm across the levels.
  let simpleInteractions = null;
  if (three && at.length === 2) {
    simpleInteractions = D.lvBy[1].map(c => {
      const R = design(D, 'treatment', [null, c]), f = be.fit(R.order, R.cols);
      const small = f.ok ? be.fit(R.order.filter(x => !R.groups['A:B'].includes(x)), R.cols) : f;
      const r = testRow('A:B', small, f.ok && !be.same(f, full) ? { ok: false, reason: 'model_not_fitted' } : f);
      return { ...r, at: { [D.by[1]]: c } };
    });
    const ah = holm(simpleInteractions.map(s => (Number.isFinite(s.p) ? s.p : 1)), simpleInteractions.length);
    simpleInteractions.forEach((s, i) => { if (Number.isFinite(s.p)) { s.pHolm = ah[i]; s.pHolmShown = pDisplay(ah[i]).shown; } });
  }
  const twoWay = three ? Object.fromEntries(['A:B', 'A:C', 'B:C'].map(t => [label(t), pres(rows3, t)])) : null;
  const d2 = decide(rows2);
  return { ok: true, full, rows3, rows2, at, atNames: at.map(k => D.by[k]), reason: dec.reason, contrasts: rows, simpleInteractions, sumDesign: S, fitSum, without,
    interaction: { term: label(top), statistic: ir.statistic, value: ir.value, df: ir.df, p: ir.p, shown: ir.shown, belowFloor: ir.belowFloor, present: ir.p < ALPHA, ...(twoWay ? { twoWay } : {}) },
    type2: { rows: rows2, sameClass: rows2.every(r => Number.isFinite(r.p)) && d2.reason === decide(rows3).reason && d2.at.join() === decide(rows3).at.join() },
    verdict: () => [ir.p < ALPHA, at.join('.'), ...rows.map(r => Math.sign(r.logEstimate) + broad(resultClass(r.ci, be.kind, null, r.pHolm < ALPHA)))].join() };
}

/** The parts of the result every wrapper shares. */
function assemble(A, D, be, res, o, extra) {
  const sizes = D.cells.map(c => c.n ?? c.idx.length), three = D.by.length === 2;
  return {
    ok: true, analysis: A, scale: 'log', factors: { factor: D.factor, by: D.by.slice() },
    levels: { [D.factor]: D.lvA, ...Object.fromEntries(D.by.map((b, k) => [b, D.lvBy[k]])) }, ...(extra.top || {}), cells: extra.cells,
    model: extra.model,
    test: { type: 3, coding: 'sum_to_zero', statistic: be.F ? 'F' : 'LR', method: extra.testMethod || 'likelihood_ratio', rows: res.rows3, alpha: ALPHA },
    interaction: { ...res.interaction, ...(extra.interaction || {}) },
    effect: { kind: 'ratio', measure: extra.measure, ...(extra.direction ? { direction: extra.direction } : {}), level: LEVEL, interval: 'profile',
      report: res.at.length ? 'simple_effects' : 'main_effect', at: res.atNames, reason: res.reason,
      family: { adjustment: 'holm', size: res.contrasts.length, rule: 'each_against_control', control: D.control }, contrasts: res.contrasts,
      ...(res.simpleInteractions ? { simpleInteractions: res.simpleInteractions } : {}) },
    cautions: [...(three ? [{ id: 'three_way_interaction_low_power', on: 'interaction_test', smallestCell: Math.min(...sizes) }] : []), ...(extra.cautions || [])],
    checks: [...(extra.checks || []),
      { id: 'units_per_cell', statistic: 'smallest_n', value: Math.min(...sizes), outcome: new Set(sizes).size > 1 ? 'unequal_cells' : 'equal_cells', switchesTest: false }],
    counts: { total: D.n, byCell: sizes, ...(extra.counts || {}) },
    sensitivity: { id: 'type_2', basis: 'catalogue_3_4', result: { type: 2, rows: res.type2.rows }, sameClass: res.type2.sameClass },
  };
}
const epc = (events, slopes) => ({ id: 'events_per_coefficient', statistic: 'ratio', value: events / slopes, events, coefficients: slopes, refuseBelow: EPC_REFUSE, cautionBelow: EPC_CAUTION,
  outcome: events / slopes < EPC_REFUSE ? 'too_few' : events / slopes < EPC_CAUTION ? 'few' : 'ok', switchesTest: false });

// nbthreeway: no P and no interval are given below this many units in the smallest cell: at every size, until a route
// is shown to hold size (NOTES.md, "nbtwoway and nbthreeway: size at small samples": the three-way LR rejects a true
// null in 9% to 13% at 3 to 10 a cell; two independent checks: withhold).
export const NB_LR_MIN_CELL = Infinity;

export function createThreeFactor({ glm: engineGlm, ord, sv, dist, holm }) {
  const z975 = dist.normInv(1 - (1 - LEVEL) / 2);
  // The experimental unit of each row (nbthreeway, logit3): `holders` (or `holder`), with the data or in the options, a label
  // per row or the name of a column (units.mjs). It goes to every fit (glm.mjs, model.units): rows that share a unit are
  // refused ('units_repeated', with units, rows, instead 'gee'); the result has units { stated, n, rows } and, when no unit
  // is named, the warning 'assumes_each_value_is_a_separate_unit'. ordinal3 and cox3 do not call the GLM and take no unit here.
  const unitsDoor = (A, core) => (data, o) => {
    o = o && typeof o === 'object' ? o : {};
    const rows = data && typeof data === 'object' && typeof o.response === 'string' && Array.isArray(data[o.response]) ? data[o.response].length : null;
    const u = rows === null ? { units: undefined } : rowUnits(rows, data, data, o);
    if (u.reason) return refuse(A(o), u.reason);
    const U = withUnits(engineGlm, u.units);
    return U.finish(core(data, o, backendOf(U.glm)), A(o));
  };
  const backendOf = glm => (y, off, family, extra) => {
    const quasi = !!extra.dispersion, firth = !!extra.firth;
    const withOff = cols => (off ? { ...cols, y, off } : { ...cols, y });
    return {
      F: quasi, kind: 'ratio', nul: 1, tf: Math.exp, crit: z975,
      fit(names, cols) {
        let f;
        try { f = glm.fit({ response: 'y', terms: names, family, ...(off ? { offset: 'off' } : {}), ...extra }, withOff(cols)); } catch (e) { return { ok: false, reason: 'model_not_fitted' }; }
        if (!f.ok) return { ok: false, reason: engineReason(f.reason), ...(f.separation ? { separation: f.separation } : {}) };
        if (f.aliased && f.aliased.length) return { ok: false, reason: 'aliased_terms' };
        if (quasi) this.crit = dist.tInv(1 - (1 - LEVEL) / 2, f.dfResidual);
        return f;
      },
      lr(small, big) { const c = glm.compare(small, big); return c.ok === false ? c : { ok: true, statistic: c.statistic, df: c.df, df1: c.df1, df2: c.df2, p: c.p }; },
      profile(f, names) {
        return glm.profile(f, { level: LEVEL, which: names }).map((q, k) => { const j = f.names.indexOf(names[k]);
          return { estimate: q.estimate, se: f.se[j], z: f.statistic[j], lower: q.lower, upper: q.upper, lowerOpen: q.lowerOpen, upperOpen: q.upperOpen, failed: !!(q.lowerReason || q.upperReason),
            lr: { statistic: q.lr.statistic, p: q.lr.p, df2: f.dfResidual } }; });
      },
      // Firth: the penalised maximum moves by a constant between codings, the fitted values do not.
      same: (f, g) => Math.abs(f.deviance - g.deviance) <= 1e-6 * (1 + Math.abs(g.deviance)) && (g.theta == null || firth || Math.abs(f.theta - g.theta) <= 1e-5 * g.theta),
    };
  };

  /** Counts. data: columns { [response]: whole numbers >= 0, [factor], [by[0]], [by[1]]: labels, [exposure]?: numbers > 0 }.
   *  options: { response, factor, by: [second, third], exposure, control, eachLevel, sesoi (a rate ratio above 1) }. */
  const nbthreeway = unitsDoor(() => 'nb_three_way', nbthreewayCore);
  function nbthreewayCore(data, o, glmBackend) {
    const A = 'nb_three_way', { response, exposure } = o;
    const D = readDesign(A, data, o, exposure != null ? [exposure] : [], 2); if (D.err) return D.err;
    const y = data[response];
    if (!y.every(v => Number.isInteger(v) && v >= 0)) return refuse(A, 'values_not_counts');
    if (exposure != null && !data[exposure].every(v => typeof v === 'number' && v > 0)) return refuse(A, 'exposure_not_positive');
    const ex = exposure != null ? data[exposure] : null, off = ex ? ex.map(Math.log) : null;
    const cells = D.cells.map(c => { const total = sum(c.idx.map(i => y[i])), te = ex ? sum(c.idx.map(i => ex[i])) : null;
      return { levels: c.levels, n: c.idx.length, totalCount: total, mean: c.idx.length ? total / c.idx.length : NaN, ...(ex ? { totalExposure: te, rate: c.idx.length ? total / te : NaN } : {}) }; });
    if (cells.some(c => c.n === 0)) return refuse(A, 'empty_cell', { cells });
    if (y.every(v => v === y[0])) return refuse(A, 'no_spread', { cells });
    if (cells.some(c => c.totalCount === 0)) return refuse(A, 'all_zero_cell', { cells, zeroCells: cells.filter(c => c.totalCount === 0).map(c => c.levels) });
    if (!(D.n - cells.length > 0)) return refuse(A, 'no_residual_df', { cells });
    let family = 'negative_binomial', fallback = null, be = glmBackend(y, off, 'negativeBinomial', {});
    let res = analyse(D, be, o, holm);
    if (!res.ok && res.reason === 'theta_at_boundary') {
      // Only the full model decides the family.
      const S = design(D, 'sum', [null, null]), probe = be.fit(S.order, S.cols);
      if (!probe.ok && probe.reason === 'theta_at_boundary') {
        family = 'poisson'; fallback = { from: 'negative_binomial', to: 'poisson', trigger: 'theta_infinite', planned: true };
        be = glmBackend(y, off, 'poisson', {}); res = analyse(D, be, o, holm);
      }
    }
    if (!res.ok) { const { ok, ...rest } = res; return refuse(A, res.reason, { ...rest, cells }); }
    const th = family === 'poisson' ? null : res.full.theta;
    // Information: the three-way interaction with theta held at the full model's estimate (car::Anova on glm.nb).
    let thetaHeld = null;
    if (th != null) {
      const held = glmBackend(y, off, 'negativeBinomial', { theta: th, dispersion: 'fixed' }), S = res.sumDesign;
      const big = held.fit(S.order, S.cols), small = held.fit(res.without(S.groups['A:B:C']), S.cols);
      let c = null;
      if (big.ok && small.ok) { try { c = held.lr(small, big); } catch (e) { c = null; } }
      thetaHeld = c && c.ok && Number.isFinite(c.p) ? { statistic: 'LR', value: c.statistic, df: c.df, ...pDisplay(c.p), basis: 'information', sameVerdict: (c.p < ALPHA) === res.interaction.present }
        : { reason: 'not_computable', basis: 'information' };
    }
    const pois = family === 'poisson' ? res.full : glmBackend(y, off, 'poisson', {}).fit(res.sumDesign.order, res.sumDesign.cols);
    const ratio = pois.ok && Number.isFinite(pois.pearsonChi2 / pois.dfResidual) ? pois.pearsonChi2 / pois.dfResidual : null;
    const out = assemble(A, D, be, res, o, { cells, measure: ex ? 'rate_ratio' : 'mean_count_ratio',
      model: { family, link: 'log', offset: ex ? 'log_exposure' : null, theta: th, alpha: th == null ? 0 : 1 / th, seTheta: res.full.seTheta ?? null, thetaInTests: th == null ? null : 're_estimated', pearsonRatio: Number.isFinite(res.full.pearsonChi2 / res.full.dfResidual) ? res.full.pearsonChi2 / res.full.dfResidual : null,
        logLik: res.full.logLik, deviance: res.full.deviance, dfResidual: res.full.dfResidual, fallback },
      interaction: thetaHeld ? { thetaHeld } : {},
      cautions: family === 'poisson' ? [] : [{ id: 'lr_liberal_small_samples', on: 'interaction_test' }],
      checks: [{ id: 'overdispersion', method: 'pearson_chi_squared_over_df', on: 'poisson_fit', statistic: 'ratio', value: ratio, outcome: 'shown', switchesTest: false }],
      counts: { totalCount: sum(y) } });
    // Second sensitivity (fixed in advance): quasi-Poisson, contrasts at the same level as the main result.
    const qb = glmBackend(y, off, 'poisson', { dispersion: 'estimate' }), qp = analyse(D, qb, o, holm, res.at);
    out.sensitivityFamily = !qp.ok ? { id: 'quasi_poisson', basis: 'ta_g11_1', result: null, reason: qp.reason }
      : { id: 'quasi_poisson', basis: 'ta_g11_1', result: { interaction: qp.interaction, rows: qp.rows3, contrasts: qp.contrasts, dispersion: qp.full.dispersion, df: qp.full.dfResidual }, sameClass: qp.verdict() === res.verdict() };
    // Withheld (NB_LR_MIN_CELL): no P, no interval and no verdict on any interaction. The simple effects are estimated
    // at every combination of the levels of `by`, because without a usable test nothing says they may be averaged.
    // What the chi-squared route gives is kept apart under `unadjusted` (information; checked against R; not a result).
    const hold = Math.min(...cells.map(c => c.n)) < NB_LR_MIN_CELL ? 'lr_liberal_small_samples' : null;
    if (!hold) return out;
    const all = D.by.map((_, k) => k), each = res.at.length === all.length ? res : analyse(D, be, o, holm, all);
    if (!each.ok) { const { ok, ...rest } = each; return refuse(A, each.reason, { ...rest, cells }); }
    const it = out.interaction;
    return { ...out, test: null, testReason: hold,
      interaction: { term: it.term, statistic: it.statistic, value: it.value, df: it.df, p: null, shown: null, present: null, twoWay: null, reason: hold },
      effect: { kind: out.effect.kind, measure: out.effect.measure, level: out.effect.level, interval: null, report: 'simple_effects', at: D.by.slice(),
        reason: o.eachLevel ? 'asked_each_level' : 'interaction_test_withheld', family: { ...out.effect.family, size: each.contrasts.length },
        contrasts: each.contrasts.map(r => ({ of: r.of, at: r.at, estimate: r.estimate, logEstimate: r.logEstimate, se: r.se, ci: null, ciOpen: null, interval: null, waldCi: null,
          p: null, shown: null, pHolm: null, pHolmShown: null, reason: hold, resultClass: 'C7' })) },
      cautions: [...out.cautions.filter(c => c.id === 'three_way_interaction_low_power'), { id: hold, on: 'interaction_test' }, { id: hold, on: 'effect' }],
      sensitivity: { id: 'type_2', basis: 'catalogue_3_4', result: null, reason: hold },
      // the quasi-Poisson F rejects a true null too often at these sizes as well, so it is not shown either
      sensitivityFamily: { id: 'quasi_poisson', basis: 'ta_g11_1', result: null, reason: hold },
      unadjusted: { basis: 'information', reference: 'chi_squared', anticonservative: true, reason: hold, test: out.test, interaction: out.interaction, effect: out.effect,
        cautions: out.cautions, sensitivity: out.sensitivity, sensitivityFamily: out.sensitivityFamily } };
  }

  /** Scores. data: columns { [response]: scores (numbers, or text with `levels`), [factor], [by[0]], [by[1]]: labels }.
   *  options: { response, factor, by: [second, third], levels (order of the scores, low to high; needed for text),
   *  control, eachLevel, sesoi (an odds ratio above 1) }. */
  function ordinal3(data, o) {
    o = o && typeof o === 'object' ? o : {};
    const A = 'ordinal_three_way';
    const D = readDesign(A, data, o, [], 2); if (D.err) return D.err;
    const raw = data[o.response];
    if (!raw.every(v => (typeof v === 'number' && Number.isFinite(v)) || typeof v === 'string')) return refuse(A, 'values_not_scores');
    let levels;
    if (o.levels != null) {
      if (!Array.isArray(o.levels) || o.levels.length < 2 || new Set(o.levels.map(keyOf)).size !== o.levels.length) return refuse(A, 'bad_levels');
      levels = o.levels.map(keyOf);
      if (raw.some(v => !levels.includes(keyOf(v)))) return refuse(A, 'value_not_in_levels');
    } else {
      if (!raw.every(v => typeof v === 'number')) return refuse(A, 'levels_needed');
      levels = [...new Set(raw)].sort((a, b) => a - b).map(keyOf);
    }
    const y = raw.map(keyOf), unusedLevels = levels.filter(l => !y.includes(l));
    levels = levels.filter(l => y.includes(l));
    const rank = y.map(v => levels.indexOf(v));
    const cells = D.cells.map(c => ({ levels: c.levels, n: c.idx.length, counts: levels.map(l => c.idx.filter(i => y[i] === l).length), medianRank: c.idx.length ? median(c.idx.map(i => rank[i])) : NaN }));
    if (cells.some(c => c.n === 0)) return refuse(A, 'empty_cell', { cells });
    if (levels.length < 2) return refuse(A, 'no_spread', { cells });
    const backend = link => ({
      F: false, kind: link === 'logit' ? 'ratio' : 'difference', nul: link === 'logit' ? 1 : 0, tf: link === 'logit' ? Math.exp : v => v, crit: z975,
      fit(names, cols) {
        let f;
        try { f = ord.fit({ response: 'y', levels, link, terms: names }, { ...cols, y }); } catch (e) { return { ok: false, reason: 'model_not_fitted' }; }
        if (!f.ok) return { ok: false, reason: engineReason(f.reason), ...(f.separation ? { separation: f.separation } : {}) };
        if (f.aliased && f.aliased.length) return { ok: false, reason: 'aliased_terms' };
        return f;
      },
      lr: (small, big) => ord.compare(small, big),
      profile: (f, names) => ord.profile(f, { level: LEVEL, which: names }).map((q, k) => ({ estimate: q.estimate, se: q.se, z: f.statistic[f.names.indexOf(names[k])], lower: q.lower, upper: q.upper,
        lowerOpen: q.lowerOpen, upperOpen: q.upperOpen, failed: !Number.isFinite(q.lower) && !q.lowerOpen || !Number.isFinite(q.upper) && !q.upperOpen, lr: q.lr })),
      same: (f, g) => Math.abs(f.logLik - g.logLik) <= 1e-6 * (1 + Math.abs(g.logLik)),
    });
    const be = backend('logit'), res = analyse(D, be, o, holm);
    if (!res.ok) { const { ok, ...rest } = res; return refuse(A, res.reason, { ...rest, cells }); }
    // The proportional-odds checks on the full model (information only; never switch the test).
    let po;
    try { po = ord.proportionalOdds(res.full); } catch (e) { po = { ok: false, reason: 'not_computable' }; }
    const poCheck = { id: 'proportional_odds', method: 'likelihood_ratio_partial', on: 'full_model', switchesTest: false };
    if (!po.ok) Object.assign(poCheck, { outcome: 'not_computable', reason: po.reason });
    else if (po.lr.ok) Object.assign(poCheck, { basis: 'all_terms', statistic: 'LR', value: po.lr.statistic, df: po.lr.df, p: po.lr.p, threshold: ALPHA, outcome: po.lr.p < ALPHA ? 'departure' : 'no_departure' });
    else Object.assign(poCheck, { basis: 'all_terms', outcome: 'not_computable', reason: po.lr.reason });
    const brant = po.ok && po.brant ? po.brant : { ok: false, reason: po.reason };
    const brantCheck = { id: 'proportional_odds_brant', method: 'brant', on: 'full_model', switchesTest: false,
      ...(brant.ok ? { statistic: 'chi2', value: brant.statistic, df: brant.df, p: brant.p, threshold: ALPHA, outcome: brant.p < ALPHA ? 'departure' : 'no_departure', ...(brant.warning ? { warning: brant.warning } : {}) }
        : { outcome: 'not_computable', reason: brant.reason, ...(Number.isFinite(brant.nonNested) ? { nonNested: brant.nonNested } : {}) }) };
    const out = assemble(A, D, be, res, o, { cells, top: { scoreLevels: levels, unusedLevels }, measure: 'cumulative_odds_ratio', direction: 'higher_score',
      model: { kind: 'proportional_odds', link: 'logit', thresholds: res.full.thresholds, thresholdNames: res.full.thresholdNames, logLik: res.full.logLik },
      checks: [poCheck, brantCheck] });
    const pb = analyse(D, backend('probit'), o, holm, res.at);
    out.sensitivityLink = !pb.ok ? { id: 'probit_link', basis: 'link_choice', result: null, reason: pb.reason }
      : { id: 'probit_link', basis: 'link_choice', result: { interaction: pb.interaction, rows: pb.rows3, contrasts: pb.contrasts, kind: 'difference', scale: 'latent' }, sameClass: pb.verdict() === res.verdict() };
    return out;
  }

  /** Yes/no. data: columns { [response]: 1/0 or true/false (or labels with `yes`), [factor], [by...]: labels }.
   *  options: { response, factor, by (one name, or [second, third]), yes (the label that counts as yes), control,
   *  eachLevel, sesoi (an odds ratio above 1), onSeparation: 'firth' (default) | 'refuse' }. */
  const logitName = o => ((Array.isArray(o.by) ? o.by.length : 1) === 2 ? 'logit_three_way' : 'logit_two_way');
  const logit3 = unitsDoor(logitName, logit3Core);
  function logit3Core(data, o, glmBackend) {
    const A = logitName(o);
    const D = readDesign(A, data, o, [], 1, true); if (D.err) return D.err;
    // with a block the plan refuses a zero cell or separation (two science checks, 6 Dec 2026): no Firth refit
    const onSep = D.blk || D.blocksUnused.length ? 'refuse' : o.onSeparation ?? 'firth';
    if (onSep !== 'firth' && onSep !== 'refuse') return refuse(A, 'bad_on_separation');
    const raw = data[o.response];
    let y;
    if (o.yes != null) {
      if (new Set(raw.map(keyOf)).size > 2) return refuse(A, 'values_not_yes_no');
      if (!raw.some(v => keyOf(v) === keyOf(o.yes))) return refuse(A, 'yes_label_not_found');
      y = raw.map(v => (keyOf(v) === keyOf(o.yes) ? 1 : 0));
    } else {
      if (!raw.every(v => v === 0 || v === 1 || v === true || v === false)) return refuse(A, 'values_not_yes_no');
      y = raw.map(v => (v === 1 || v === true ? 1 : 0));
    }
    const cells = D.cells.map(c => { const yes = sum(c.idx.map(i => y[i])); return { levels: c.levels, n: c.idx.length, yes, no: c.idx.length - yes, share: c.idx.length ? yes / c.idx.length : NaN }; });
    if (cells.some(c => c.n === 0)) return refuse(A, 'empty_cell', { cells });
    if ((D.blk || D.blocksUnused.length) && cells.some(c => c.yes === 0 || c.no === 0)) return refuse(A, 'separation', { cells, zeroCells: cells.filter(c => c.yes === 0 || c.no === 0).map(c => c.levels), fallback: 'none_planned' });
    const yes = sum(y), events = Math.min(yes, D.n - yes), check = epc(events, D.slopes);
    if (events === 0) return refuse(A, 'no_spread', { cells });
    if (check.outcome === 'too_few') return refuse(A, 'too_few_events_per_coefficient', { cells, events, coefficients: D.slopes, eventsPerCoefficient: check.value, refuseBelow: EPC_REFUSE });
    let be = glmBackend(y, null, 'binomial', {}), res = analyse(D, be, o, holm), fallback = null, separation = null;
    if (!res.ok && res.reason === 'separation') {
      separation = res.separation ? { kind: res.separation.kind ?? null } : null;
      const zeroCells = cells.filter(c => c.yes === 0 || c.no === 0).map(c => c.levels);
      if (onSep === 'refuse') return refuse(A, 'separation', { cells, zeroCells, fallback: 'none_planned' });
      fallback = { from: 'ml', to: 'firth', trigger: 'separation', planned: true, zeroCells };
      be = glmBackend(y, null, 'binomial', { firth: true }); res = analyse(D, be, o, holm);
    }
    if (!res.ok) { const { ok, ...rest } = res; return refuse(A, res.reason, { ...rest, cells, ...(fallback ? { fallback } : {}) }); }
    return assemble(A, D, be, res, o, { cells, measure: 'odds_ratio', testMethod: fallback ? 'penalised_likelihood_ratio' : 'likelihood_ratio',
      model: { family: 'binomial', link: 'logit', method: fallback ? 'firth' : 'ml', fallback, ...(D.blk || D.blocksUnused.length ? { blocks: (D.blk || []).map(b => ({ name: b.name, levels: b.lv.slice() })), blocksUnused: D.blocksUnused.slice() } : {}), logLik: res.full.logLik, deviance: res.full.deviance, dfResidual: res.full.dfResidual },
      cautions: [...(check.outcome === 'few' ? [{ id: 'few_events_per_coefficient', on: 'model', value: check.value }] : []), ...(fallback ? [{ id: 'firth_fitted_toward_half', on: 'model' }] : [])],
      checks: [check], counts: { yes, no: D.n - yes } });
  }

  /** Times. data: columns { [response]: times (numbers >= 0), [event]: 1/0 or true/false (1 = the event was seen),
   *  [factor], [by[0]], [by[1]]: labels, [strata]?: labels }.
   *  options: { response, event, factor, by: [second, third], strata, control, eachLevel, sesoi (a hazard ratio above 1) }. */
  function cox3(data, o) {
    o = o && typeof o === 'object' ? o : {};
    const A = 'cox_three_way', { response, event, strata } = o;
    const D = readDesign(A, data, o, [event, ...(strata != null ? [strata] : [])], 2); if (D.err) return D.err;
    const time = data[response];
    if (!time.every(v => typeof v === 'number' && v >= 0)) return refuse(A, 'values_not_numbers');
    if (!data[event].every(v => v === 0 || v === 1 || v === true || v === false)) return refuse(A, 'bad_event');
    const ev = data[event].map(v => (v === 1 || v === true ? 1 : 0)), st = strata != null ? data[strata].map(keyOf) : null;
    const cells = D.cells.map(c => ({ levels: c.levels, n: c.idx.length, events: sum(c.idx.map(i => ev[i])) }));
    if (cells.some(c => c.n === 0)) return refuse(A, 'empty_cell', { cells });
    const events = sum(ev), check = epc(events, D.slopes);
    if (events === 0) return refuse(A, 'no_events', { cells });
    if (cells.some(c => c.events === 0)) return refuse(A, 'cell_without_events', { cells, zeroCells: cells.filter(c => c.events === 0).map(c => c.levels) });
    if (check.outcome === 'too_few') return refuse(A, 'too_few_events_per_coefficient', { cells, events, coefficients: D.slopes, eventsPerCoefficient: check.value, refuseBelow: EPC_REFUSE });
    const base = { time, event: ev, ...(st ? { strata: st } : {}) };
    const be = {
      F: false, kind: 'ratio', nul: 1, tf: Math.exp, crit: z975,
      fit(names, cols) {
        let f;
        try { f = sv.cox({ ...base, x: Object.fromEntries(names.map(k => [k, cols[k]])) }, { ties: 'efron', level: LEVEL }); } catch (e) { return { ok: false, reason: 'model_not_fitted' }; }
        if (!f.ok) return { ok: false, reason: engineReason(f.reason) };
        return f;
      },
      lr(small, big) { const df = big.names.length - small.names.length, statistic = 2 * (big.logLik - small.logLik); return { ok: df > 0, statistic, df, p: dist.chi2Sf(Math.max(statistic, 0), df) }; },
      profile: (f, names) => sv.profile(f, { which: names, level: LEVEL }).map((q, k) => { const j = f.names.indexOf(names[k]);
        return { estimate: f.coefficients[j], se: f.se[j], z: f.coefficients[j] / f.se[j], lower: q.lower, upper: q.upper, lowerOpen: q.lowerOpen, upperOpen: q.upperOpen, failed: q.lowerFailed || q.upperFailed,
          lr: q.lr ? { statistic: q.lr.statistic, p: q.lr.p } : null }; }),
      same: (f, g) => Math.abs(f.logLik - g.logLik) <= 1e-6 * (1 + Math.abs(g.logLik)),
    };
    const res = analyse(D, be, o, holm);
    if (!res.ok) { const { ok, ...rest } = res; return refuse(A, res.reason, { ...rest, cells }); }
    let zph = null;
    try { zph = sv.zph(res.full, { transform: 'rank' }).global; } catch (e) { zph = null; }
    return assemble(A, D, be, res, o, { cells, measure: 'hazard_ratio',
      model: { kind: 'cox', ties: 'efron', strata: st ? new Set(st).size : null, logLik: res.full.logLik, events },
      cautions: check.outcome === 'few' ? [{ id: 'few_events_per_coefficient', on: 'model', value: check.value }] : [],
      checks: [check, zph && Number.isFinite(zph.statistic)
        ? { id: 'proportional_hazards', method: 'score_test_rank_time', on: 'full_model', statistic: 'chi_squared', value: zph.statistic, df: zph.df, p: zph.p, threshold: ALPHA, outcome: zph.p < ALPHA ? 'departure' : 'no_departure', switchesTest: false }
        : { id: 'proportional_hazards', outcome: 'not_computed', switchesTest: false }],
      counts: { events, eventsByCell: cells.map(c => c.events) } });
  }
  return { nbthreeway, ordinal3, logit3, cox3 };
}

let pending = null;
/** load(options) -> { nbthreeway, ordinal3, logit3, cox3 }. In a browser pass the bytes: load({ linalgBytes, distBytes }). */
export function load(options = {}) {
  if (!pending) pending = (async () => {
    const base = await loadResults(options);
    let bytes = options.linalgBytes;
    if (!bytes) { const { readFileSync } = await import('node:fs'); bytes = readFileSync(new URL('../linalg/pkg/tally_linalg.wasm', import.meta.url)); }
    const [la, dist] = await Promise.all([loadLinalg(bytes), loadDist(options.distBytes)]);
    return createThreeFactor({ glm: createGlm({ la, dist }), ord: createOrdinal({ la, dist }), sv: createEngine({ la, dist }), dist, holm: base.holm });
  })().catch(e => { pending = null; throw e; });
  return pending;
}
