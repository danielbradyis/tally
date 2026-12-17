// Tally engine, results: counts with two factors and their interaction (the tester's "two questions on counts").
// MIT, Copyright (c) 2026 Daniel Brady. Clean-room. Keys, numbers and reason codes only; no visible words.
//
//   nbtwoway(data, options)   negative binomial GLM (log link, theta by maximum likelihood) with two factors and A:B
//
// Decision: tally/engine/CHOOSER-GAPS.md pattern 3 and pipeline/tally-v1/QUESTIONS.md (19 November 2026, chooser gaps).
// Conventions follow twoWay (models.mjs) and ordinal2 (ordinal.mjs): the interaction is tested first by likelihood
// ratio (the model with A:B against the model without it, theta re-estimated in each, as anova(m0, m1) on two
// MASS::glm.nb fits); simple effects of `factor` at each level of `by` when that P < 0.05 or `eachLevel` is asked,
// else the effect averaged over the levels of `by` (equal weights on the log scale, as emmeans averages the linear
// predictor). Each effect is a rate ratio, level against the control (exp of one coefficient). Interval: profile
// likelihood with theta re-estimated at every point (headline), Wald beside it (conditional standard error, theta
// held, as vcov(glm.nb) and emmeans). P: the likelihood-ratio test of that one coefficient; Holm across the family.
// Caution carried in the result: the likelihood-ratio test of a negative binomial model is liberal in small samples.
//
// Each effect is one coefficient of a refit of the same model in another coding, built here as 0/1 columns (as in
// ordinal2): the control as reference of `factor`; for a simple effect the level of `by` as its reference, for the
// averaged effect `by` in sum-to-zero coding. The likelihood is the same in every coding (checked).
//
// Poisson only when theta's estimate in the interaction model reaches its upper boundary (no overdispersion; the
// engine's 'no-overdispersion'): every fit is then Poisson, named in `fallback`. If the interaction model has a
// finite theta but a smaller or recoded fit reaches the boundary, the analysis is refused ('theta_at_boundary').
// A cell whose counts are all zero has no finite log rate, so it is refused ('all_zero_cell'), as separation is in
// the binomial models. Optional `exposure` (a column of positive numbers): its log is the offset, and the effects
// are ratios of rates per unit of exposure.
//
// WITHHELD (LR_MIN_CELL below; NOTES.md, "nbtwoway and nbthreeway: size at small samples"): the tests described above
// reject a true null too often at every size measured (3 to 50 a cell), so the result carries no P, no interval and
// no verdict on the interaction: test null, testReason, interaction.p and .present null, the simple effects of
// `factor` at every level of `by` as estimates only (ci, p null, resultClass 'C7'), sensitivity.result null. The
// numbers of the route above are kept under `unadjusted` (basis 'information'), where the R references check them.
//
// Check (information only): Pearson chi-squared over residual df on the Poisson fit of the interaction model.
// Sensitivity fixed in advance (as nbreg, TA-G11-1): quasi-Poisson (dispersion estimated, F and t references), the
// same terms and the contrasts at the same level as the main result; sameClass when the interaction verdict and
// every contrast's sign and broad class agree.
import { load as loadResults, pDisplay, resultClass, sortLevels } from './results.mjs';
import { loadLinalg } from '../linalg/linalg.mjs';
import { loadDist } from '../lm/boost-dist.mjs';
import { createGlm } from '../glm/glm.mjs';
import { rowUnits, withUnits } from './units.mjs';

const ALPHA = 0.05, LEVEL = 0.95;
// No P and no interval are given below this many units in the smallest cell: at every size, until a route is shown to
// hold size (NOTES.md, "nbtwoway and nbthreeway: size at small samples": the interaction LR rejects a true null in 5.7%
// to 12% at 3 to 50 a cell and the family of contrasts in 7% to 17%; two independent checks: withhold).
export const LR_MIN_CELL = Infinity;
const refuse = (analysis, reason, extra = {}) => ({ ok: false, analysis, reason, ...extra });
const broad = c => (/^C[123]$|C0_difference/.test(c) ? 'difference' : /^C[45]$|C0_inconclusive/.test(c) ? 'inconclusive' : c);
const keyOf = v => String(v);
const blank = v => v === null || v === undefined || v === '' || (typeof v === 'number' && !Number.isFinite(v));
const sum = a => a.reduce((s, v) => s + v, 0);
// Engine refusal codes (kebab case) to result reason codes.
const ENGINE = { separation: 'separation', 'estimate-at-boundary': 'estimate_at_boundary', 'not-converged': 'model_not_fitted', 'no-valid-step': 'model_not_fitted',
  'rank-lost': 'aliased_terms', 'outcome-constant': 'no_spread', 'no-residual-df': 'no_residual_df', 'no-overdispersion': 'theta_at_boundary' };

export function createCounts({ glm: engineGlm, dist, holm }) {
  /** data: columns { [response]: counts (whole numbers >= 0), [factor]: labels, [by]: labels, [exposure]?: numbers > 0 }, one row per unit.
   *  options: { response, factor, by, exposure (column name, optional), control (label of `factor`; default the first
   *  sorted level), eachLevel, sesoi (a rate ratio above 1) }.
   *  The experimental unit of each row: `holders` (or `holder`), with the data or in the options, a label per row or the name
   *  of a column (units.mjs). It goes to every fit (glm.mjs, model.units): rows that share a unit are refused
   *  ('units_repeated', with units, rows, instead 'gee'); the result has units { stated, n, rows } and, when no unit is
   *  named, the warning 'assumes_each_value_is_a_separate_unit'. */
  function nbtwoway(data, o) {
    o = o && typeof o === 'object' ? o : {};
    const A = 'nb_two_way', rows = data && typeof data === 'object' && typeof o.response === 'string' && Array.isArray(data[o.response]) ? data[o.response].length : null;
    const u = rows === null ? { units: undefined } : rowUnits(rows, data, data, o);
    if (u.reason) return refuse(A, u.reason);
    const U = withUnits(engineGlm, u.units);
    return U.finish(nbtwowayCore(data, o, U.glm), A);
  }
  function nbtwowayCore(data, o, glm) {
    const A = 'nb_two_way', { response, factor, by, exposure } = o;
    const names = [response, factor, by, ...(exposure != null ? [exposure] : [])];
    if (!data || typeof data !== 'object' || !names.every(k => typeof k === 'string' && Array.isArray(data[k]))) return refuse(A, 'bad_columns');
    if (new Set(names).size !== names.length) return refuse(A, 'bad_columns');
    const n = data[response].length;
    if (names.some(k => data[k].length !== n)) return refuse(A, 'columns_differ_in_length');
    if (names.some(k => data[k].some(blank))) return refuse(A, 'missing_values');
    const y = data[response];
    if (!y.every(v => Number.isInteger(v) && v >= 0)) return refuse(A, 'values_not_counts');
    if (exposure != null && !data[exposure].every(v => typeof v === 'number' && v > 0)) return refuse(A, 'exposure_not_positive');
    const ex = exposure != null ? data[exposure] : null;
    const fa = data[factor].map(keyOf), fb = data[by].map(keyOf);
    const lvA0 = sortLevels([...new Set(fa)]), lvB = sortLevels([...new Set(fb)]);
    if (lvA0.length < 2 || lvB.length < 2) return refuse(A, 'a_factor_has_one_level');
    const control = o.control != null ? keyOf(o.control) : lvA0[0];
    if (!lvA0.includes(control)) return refuse(A, 'bad_control');
    const lvA = [control, ...lvA0.filter(a => a !== control)], targets = lvA.slice(1);
    if (o.sesoi != null && !(typeof o.sesoi === 'number' && o.sesoi > 1)) return refuse(A, 'bad_sesoi');
    const cells = [];
    for (const a of lvA) for (const b of lvB) {
      const idx = y.map((_, i) => i).filter(i => fa[i] === a && fb[i] === b), total = sum(idx.map(i => y[i]));
      cells.push({ levels: { [factor]: a, [by]: b }, n: idx.length, totalCount: total, mean: idx.length ? total / idx.length : NaN,
        ...(ex ? { totalExposure: sum(idx.map(i => ex[i])), rate: idx.length ? total / sum(idx.map(i => ex[i])) : NaN } : {}) });
    }
    if (cells.some(c => c.n === 0)) return refuse(A, 'empty_cell', { cells });
    if (y.every(v => v === y[0])) return refuse(A, 'no_spread', { cells });
    if (cells.some(c => c.totalCount === 0)) return refuse(A, 'all_zero_cell', { cells, zeroCells: cells.filter(c => c.totalCount === 0).map(c => c.levels) });
    if (!(n - lvA.length * lvB.length > 0)) return refuse(A, 'no_residual_df', { cells });

    const off = ex ? ex.map(Math.log) : null;
    const withOff = cols => (off ? { ...cols, off } : cols);
    const model = (family, terms, extra = {}) => ({ response: 'y', terms, family, ...(off ? { offset: 'off' } : {}), ...extra });
    const fitOne = (family, terms, cols, extra) => {
      let f;
      try { f = glm.fit(model(family, terms, extra), withOff(cols)); } catch (e) { return { ok: false, reason: 'model_not_fitted' }; }
      if (!f.ok) return { ok: false, reason: ENGINE[f.reason] || 'model_not_fitted' };
      return f;
    };
    const fCols = { y, A: fa, B: fb }, factors = { A: lvA, B: lvB };

    // One run of the whole analysis for one family: interaction test, then the contrasts at the level asked for.
    function run(family, extra, simpleForced) {
      const full = fitOne(family, ['A', 'B', 'A:B'], fCols, { factors, ...extra });
      if (!full.ok) return full;
      if (full.aliased && full.aliased.length) return { ok: false, reason: 'aliased_terms' };
      const add = fitOne(family, ['A', 'B'], fCols, { factors, ...extra });
      if (!add.ok) return add;
      let cmp;
      try { cmp = glm.compare(add, full); } catch (e) { return { ok: false, reason: 'interaction_not_tested' }; }
      if (cmp.ok === false || !Number.isFinite(cmp.p)) return { ok: false, reason: 'interaction_not_tested' };
      const present = cmp.p < ALPHA, simple = simpleForced != null ? simpleForced : (!!o.eachLevel || present);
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
        const f = fitOne(family, terms, cols, extra);
        if (!f.ok) return f;
        let pr;
        try { pr = glm.profile(f, { level: LEVEL, which: aNames }); } catch (e) { return { ok: false, reason: 'contrasts_not_computed' }; }
        return { ok: true, f, rows: pr.map((q, k) => { const j = f.names.indexOf(aNames[k]); return { q, of: [targets[k], control], se: f.se[j], z: f.statistic[j] }; }) };
      }
      const est = !!extra.dispersion, crit = est ? dist.tInv(1 - (1 - LEVEL) / 2, full.dfResidual) : dist.normInv(1 - (1 - LEVEL) / 2), rows = [];
      for (const r of (simple ? lvB : [null])) {
        const rc = recoded(r);
        if (!rc.ok) return rc;
        // The same likelihood in every coding: a different maximum means a fit went wrong.
        if (Math.abs(rc.f.deviance - full.deviance) > 1e-6 * (1 + Math.abs(full.deviance)) || (full.theta != null && Math.abs(rc.f.theta - full.theta) > 1e-5 * full.theta)) return { ok: false, reason: 'model_not_fitted' };
        for (const { q, of, se, z } of rc.rows) {
          if (!q.lr || !Number.isFinite(q.lr.p) || q.lowerReason || q.upperReason) return { ok: false, reason: 'contrasts_not_computed' };
          rows.push({ of, ...(simple ? { at: { [by]: r } } : {}), estimate: Math.exp(q.estimate), logEstimate: q.estimate, se,
            ci: [Math.exp(q.lower), Math.exp(q.upper)], ciOpen: [q.lowerOpen, q.upperOpen], interval: 'profile',
            waldCi: [Math.exp(q.estimate - crit * se), Math.exp(q.estimate + crit * se)], [est ? 't' : 'z']: z,
            statistic: est ? 'F' : 'LR', value: q.lr.statistic, df: est ? [1, full.dfResidual] : 1, ...pDisplay(q.lr.p) });
        }
      }
      const adj = holm(rows.map(r => r.p), rows.length);
      rows.forEach((r, i) => {
        r.pHolm = adj[i]; r.pHolmShown = pDisplay(adj[i]).shown;
        r.resultClass = resultClass(r.ci, 'ratio', o.sesoi, adj[i] < ALPHA);
        r.rangeNotAdjustedNote = (r.ci[0] > 1 || r.ci[1] < 1) && !(adj[i] < ALPHA);
      });
      return { ok: true, full, present, simple, rows,
        interaction: { term: factor + ':' + by, statistic: cmp.type === 'F' ? 'F' : 'LR', value: cmp.statistic, df: cmp.type === 'F' ? [cmp.df1, cmp.df2] : cmp.df, ...pDisplay(cmp.p), present } };
    }

    let family = 'negative_binomial', fallback = null;
    let main = run('negativeBinomial', {});
    if (!main.ok && main.reason === 'theta_at_boundary') {
      // Only the interaction model decides the family: refit it alone to see where the boundary was reached.
      const probe = fitOne('negativeBinomial', ['A', 'B', 'A:B'], fCols, { factors });
      if (!probe.ok && probe.reason === 'theta_at_boundary') {
        family = 'poisson'; fallback = { from: 'negative_binomial', to: 'poisson', trigger: 'theta_infinite', planned: true };
        main = run('poisson', {});
      }
    }
    if (!main.ok) { const { ok, ...rest } = main; return refuse(A, main.reason, { ...rest, cells }); }
    const pois = family === 'poisson' ? main.full : fitOne('poisson', ['A', 'B', 'A:B'], fCols, { factors });
    const pearson = f => { if (!f.ok) return null; const r = f.pearsonChi2 / f.dfResidual; return Number.isFinite(r) ? r : null; };
    const sizes = cells.map(c => c.n), th = family === 'poisson' ? null : main.full.theta;
    const out = {
      ok: true, analysis: A, scale: 'log', factors: { factor, by }, levels: { [factor]: lvA, [by]: lvB }, cells,
      model: { family, link: 'log', offset: ex ? 'log_exposure' : null, theta: th, alpha: th == null ? 0 : 1 / th, seTheta: main.full.seTheta ?? null, pearsonRatio: pearson(main.full),
        logLik: main.full.logLik, deviance: main.full.deviance, dfResidual: main.full.dfResidual, fallback },
      test: main.interaction, interaction: main.interaction,
      effect: { kind: 'ratio', measure: ex ? 'rate_ratio' : 'mean_count_ratio', level: LEVEL, interval: 'profile',
        report: main.simple ? 'simple_effects' : 'main_effect', reason: o.eachLevel ? 'asked_each_level' : main.present ? 'interaction_present' : 'no_interaction',
        family: { adjustment: 'holm', size: main.rows.length, rule: 'each_against_control', control }, contrasts: main.rows },
      cautions: family === 'poisson' ? [] : [{ id: 'lr_liberal_small_samples', on: 'interaction_test' }],
      checks: [
        { id: 'overdispersion', method: 'pearson_chi_squared_over_df', on: 'poisson_fit', statistic: 'ratio', value: pearson(pois), outcome: 'shown', switchesTest: false },
        { id: 'units_per_cell', statistic: 'smallest_n', value: Math.min(...sizes), outcome: new Set(sizes).size > 1 ? 'unequal_cells' : 'equal_cells', switchesTest: false }],
      counts: { total: n, byCell: sizes, totalCount: sum(y) },
    };
    // Sensitivity (fixed in advance): quasi-Poisson, contrasts at the same level as the main result.
    const qp = run('poisson', { dispersion: 'estimate' }, main.simple);
    if (!qp.ok) out.sensitivity = { id: 'quasi_poisson', basis: 'ta_g11_1', result: null, reason: qp.reason };
    else {
      const verdict = res => [res.present, ...res.rows.map(r => Math.sign(r.logEstimate) + broad(resultClass(r.ci, 'ratio', null, r.pHolm < ALPHA)))].join();
      out.sensitivity = { id: 'quasi_poisson', basis: 'ta_g11_1', result: { interaction: qp.interaction, contrasts: qp.rows, dispersion: qp.full.dispersion, df: qp.full.dfResidual },
        sameClass: verdict(qp) === verdict(main) };
    }
    // Withheld (see LR_MIN_CELL): no P, no interval and no verdict on the interaction. The simple effects are
    // estimated at every level of `by`, because without a usable interaction test nothing says they may be averaged.
    // What the chi-squared route gives is kept apart under `unadjusted` (information; checked against R; not a result).
    const hold = Math.min(...sizes) < LR_MIN_CELL ? 'lr_liberal_small_samples' : null;
    if (!hold) return out;
    const each = main.simple ? main : run(family === 'poisson' ? 'poisson' : 'negativeBinomial', {}, true);
    if (!each.ok) { const { ok, ...rest } = each; return refuse(A, each.reason, { ...rest, cells }); }
    const it = main.interaction;
    return { ...out, test: null, testReason: hold,
      interaction: { term: it.term, statistic: it.statistic, value: it.value, df: it.df, p: null, shown: null, present: null, reason: hold },
      effect: { ...out.effect, interval: null, report: 'simple_effects', reason: o.eachLevel ? 'asked_each_level' : 'interaction_test_withheld',
        family: { ...out.effect.family, size: each.rows.length },
        contrasts: each.rows.map(r => ({ of: r.of, at: r.at, estimate: r.estimate, logEstimate: r.logEstimate, se: r.se, ci: null, ciOpen: null, interval: null, waldCi: null,
          p: null, shown: null, pHolm: null, pHolmShown: null, reason: hold, resultClass: 'C7' })) },
      cautions: [{ id: hold, on: 'interaction_test' }, { id: hold, on: 'effect' }],
      // the quasi-Poisson F rejects a true null too often at these sizes as well, so it is not shown either
      sensitivity: { id: 'quasi_poisson', basis: 'ta_g11_1', result: null, reason: hold },
      unadjusted: { basis: 'information', reference: 'chi_squared', anticonservative: true, reason: hold, test: out.test, interaction: out.interaction, effect: out.effect, sensitivity: out.sensitivity } };
  }
  return { nbtwoway };
}

let pending = null;
/** load(options) -> { nbtwoway }. In a browser pass the linear algebra bytes: load({ linalgBytes }). */
export function load(options = {}) {
  if (!pending) pending = (async () => {
    const base = await loadResults();
    let bytes = options.linalgBytes;
    if (!bytes) { const { readFileSync } = await import('node:fs'); bytes = readFileSync(new URL('../linalg/pkg/tally_linalg.wasm', import.meta.url)); }
    const [la, dist] = await Promise.all([loadLinalg(bytes), loadDist()]);
    return createCounts({ glm: createGlm({ la, dist }), dist, holm: base.holm });
  })().catch(e => { pending = null; throw e; });
  return pending;
}
