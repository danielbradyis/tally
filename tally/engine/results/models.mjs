// Tally engine, results: analyses built on the linear-model and curve engines (fly examples 1 and 2).
// MIT, Copyright (c) 2026 Daniel Brady. Clean-room. Keys, numbers and reason codes only; no visible words.
//
//   twoWay(data, options)        two factors with interaction, Type III primary (catalogue 3.4, TA-G1-5)
//   eachControl(groups, options) one line against each of several controls (intersection-union, row 9)
//   doseResponse(data, options)  four-parameter log-logistic curve, ED50, Dunnett against dose 0 (row 10.20)
//
// Built on engine/lm (lm.fit, lm.anova, emm.emmeans, emm.contrast with Dunnett from tally_mvt) and
// engine/nls (LL4, LL3, ed with profile limits). The parent passes in pDisplay, resultClass, holm,
// welchCore, residual helpers and the constants, so the result objects match results.mjs.
import { pooledRule, curveRule } from './normrule.mjs';
import { rowUnits, unitRows, NO_UNIT, sortLevels } from './units.mjs';
import { etaSquaredInterval } from './effectci.mjs';

export function createModels({ lm, emm, nls, glm, Stats, h }) {
  const { ALPHA, LEVEL, pDisplay, resultClass, broad, holm, welchCore, mean, variance, refuse } = h;
  const isNum = v => typeof v === 'number' && Number.isFinite(v);
  const sameLength = (cols, n) => cols.every(c => Array.isArray(c) && c.length === n);
  const keyOf = v => String(v);

  // TA-R-5: Shapiro-Wilk on the model's residuals, as information only.
  function swCheck(res, on) {
    const sw = Stats.shapiroWilk(res);
    if (!sw.ok) return { id: 'residual_shape', method: 'shapiro_wilk', on, outcome: 'not_computable', reason: sw.status || 'not_computable', n: res.length, switchesTest: false };
    return { id: 'residual_shape', method: 'shapiro_wilk', on, statistic: 'W', value: sw.W, p: sw.p, threshold: ALPHA, outcome: sw.state, n: res.length, switchesTest: false };
  }
  // With n (total units) and the residual df: per term, partial omega squared (Olejnik and Algina 2003, df (F - 1) /
  // (df (F - 1) + n); reported clamped at 0 with `clampedAtZero`, raw value in `estimateRaw`) and the 95% interval on
  // population partial eta squared by noncentral F inversion, lambda / (lambda + n) (Cohen 1988; Steiger 2004; effectci.mjs). The interval
  // follows the sums of squares of the table it is built on (Type III for the main table, Type II in the sensitivity).
  const sizeOf = (r, n, dfRes) => {
    const raw = r.df * (r.F - 1) / (r.df * (r.F - 1) + n);
    return { kind: 'partial_omega_squared', estimate: Math.max(0, raw), estimateRaw: raw, ...(raw < 0 ? { clampedAtZero: true } : {}), of: 'population_partial_eta_squared',
      ...etaSquaredInterval(h.B, r.F, r.df, dfRes, LEVEL, n) };
  };
  const anovaRows = (tab, keep, n, dfRes) => tab.rows.filter(r => keep.includes(r.term)).map(r => ({ term: r.term, df: r.df, ss: r.ss, F: r.F, p: r.p, shown: pDisplay(r.p).shown,
    ...(n != null ? { effectSize: sizeOf(r, n, dfRes) } : {}) }));

  // The intersection-union rule (Berger 1982): the line counts only if it differs from every control in
  // the same direction, each comparison at alpha with no adjustment; its P is the largest of the P values.
  function iut(rows) {
    const p = Math.max(...rows.map(r => r.p)), signs = new Set(rows.map(r => Math.sign(r.diff)));
    return { p, ...pDisplay(p), sameDirection: signs.size === 1 && !signs.has(0), direction: signs.size === 1 ? [...signs][0] : 0 };
  }

  /** Two factors with interaction (catalogue 3.4, TA-G1-5; fly example 2; Waiting list row 10).
   *  data: columns { [response]: numbers, [factor]: labels, [by]: labels, [block]?: labels }, one row per unit.
   *  options: { response, factor, by, block, log, sesoi, control (label), line + controls (labels) with
   *  rule 'each' (intersection-union) | 'any' (Holm), eachLevel (a result in each level of `by`) }. */
  function twoWay(data, o) {
    o = o && typeof o === 'object' ? o : {};
    // block: one column name, or a list of them (job dead-paths-3b, 6 Dec 2026: two things allowed for), each a main effect only
    const A = 'two_way', { response, factor, by } = o, blocks = o.block == null ? [] : Array.isArray(o.block) ? o.block : [o.block], block = blocks.length ? o.block : null;
    if (!data || typeof data !== 'object' || ![response, factor, by].every(k => typeof k === 'string' && Array.isArray(data[k]))) return refuse(A, 'bad_columns');
    if (blocks.some(b => typeof b !== 'string' || !Array.isArray(data[b]))) return refuse(A, 'bad_columns');
    if (new Set([response, factor, by, ...blocks]).size !== 3 + blocks.length) return refuse(A, 'bad_columns');
    const n = data[response].length;
    if (!sameLength([data[factor], data[by], ...blocks.map(b => data[b])], n)) return refuse(A, 'columns_differ_in_length');
    const blank = v => v === null || v === undefined || v === '';
    if ([data[factor], data[by], ...blocks.map(b => data[b])].some(c => c.some(blank))) return refuse(A, 'missing_values');
    if (!data[response].every(isNum)) return refuse(A, 'values_not_numbers');
    const log = !!o.log;
    if (log && data[response].some(v => v <= 0)) return refuse(A, 'log_needs_positive_values');
    const y = log ? data[response].map(Math.log) : data[response].slice();
    const fa = data[factor].map(keyOf), fb = data[by].map(keyOf);
    const lvA = sortLevels([...new Set(fa)]), lvB = sortLevels([...new Set(fb)]);
    if (lvA.length < 2 || lvB.length < 2) return refuse(A, 'a_factor_has_one_level');
    // Cells: every combination must hold at least one unit, and the model needs residual df.
    const cells = [];
    for (const a of lvA) for (const b of lvB) {
      const v = y.filter((_, i) => fa[i] === a && fb[i] === b), raw = data[response].filter((_, i) => fa[i] === a && fb[i] === b);
      cells.push({ levels: { [factor]: a, [by]: b }, n: v.length, mean: v.length ? mean(raw) : NaN, sd: v.length > 1 ? Math.sqrt(variance(raw)) : NaN,
        ...(log && v.length ? { geometricMean: Math.exp(mean(v)) } : {}) });
    }
    if (cells.some(c => c.n === 0)) return refuse(A, 'empty_cell', { cells });
    // Which comparisons: one line against named controls, or each level against one control.
    let line = null, controls, rule;
    if (o.line != null || o.controls != null) {
      line = keyOf(o.line); controls = Array.isArray(o.controls) ? o.controls.map(keyOf) : [];
      if (!lvA.includes(line) || !controls.length || controls.some(c => !lvA.includes(c) || c === line) || new Set(controls).size !== controls.length) return refuse(A, 'bad_line_or_controls');
      rule = o.rule === 'any' ? 'any' : o.rule === 'each' ? 'each' : null;
      if (!rule) return refuse(A, 'bad_rule');
    } else {
      const ctl = o.control != null ? keyOf(o.control) : lvA[0];
      if (!lvA.includes(ctl)) return refuse(A, 'bad_control');
      controls = [ctl]; rule = 'each_against_control';
    }
    // a block with one level allows for nothing: listed as unused and left out (as ancova2; polish of job dead-paths-3b)
    const lvK = Object.fromEntries(blocks.map(b => [b, sortLevels([...new Set(data[b].map(keyOf))])])), used = blocks.filter(b => lvK[b].length >= 2), unused = blocks.filter(b => lvK[b].length < 2);
    const factors = { [factor]: lvA, [by]: lvB, ...Object.fromEntries(used.map(b => [b, lvK[b]])) };
    const cols = { y, [factor]: fa, [by]: fb, ...Object.fromEntries(used.map(b => [b, data[b].map(keyOf)])) };
    const inter = factor + ':' + by, terms = [factor, by, ...used, inter];
    let fit;
    try { fit = lm.fit({ response: 'y', terms, factors }, cols); } catch (e) { return refuse(A, 'model_not_fitted'); }
    if (!(fit.dfResidual > 0)) return refuse(A, 'no_residual_df', { cells });
    if (fit.aliasedTerms && fit.aliasedTerms.length) return refuse(A, 'aliased_terms', { aliased: fit.aliasedTerms.slice() });
    if (!(fit.sigma > 0)) return refuse(A, 'no_spread');
    const t3 = lm.anova(fit, { type: 3 }), t2 = lm.anova(fit, { type: 2 });
    const ir = t3.row(inter), present = ir.p < ALPHA;
    const simple = !!o.eachLevel || present;
    const means = simple ? emm.emmeans(fit, [factor, by]) : emm.emmeans(fit, [factor]);
    // Contrasts (line minus control) built from the level labels, Dunnett within each level of `by`.
    const pos = lab => { const at = means.rows.filter(r => !simple || r.levels[by] === means.rows[0].levels[by]); return at.findIndex(r => keyOf(r.levels[factor]) === lab); };
    const k = simple ? means.rows.filter(r => r.levels[by] === means.rows[0].levels[by]).length : means.rows.length;
    const set = {}, pairs = [];
    const targets = line != null ? [line] : lvA.filter(a => a !== controls[0]);
    for (const t of targets) for (const c of (line != null ? controls : controls)) {
      const coef = new Array(k).fill(0); coef[pos(t)] = 1; coef[pos(c)] = -1;
      const name = t + '\u0001' + c; set[name] = coef; pairs.push({ name, of: [t, c] });
    }
    let con;
    try { con = emm.contrast(means, set, { by: simple ? by : undefined, adjust: 'dunnett' }); } catch (e) { return refuse(A, 'contrasts_not_computed'); }
    const kind = log ? 'ratio' : 'difference', tf = v => (log ? Math.exp(v) : v), nul = log ? 1 : 0;
    const rows = con.rows.map(r => {
      const pr = pairs.find(q => q.name === r.contrast);
      return { of: pr.of, ...(simple ? { at: { [by]: keyOf(r.by[by]) } } : {}), estimate: tf(r.estimate), diff: r.estimate, ci: [tf(r.lower), tf(r.upper)],
        simultaneousCi: [tf(r.lowerAdjusted), tf(r.upperAdjusted)], simultaneous: 'dunnett', critical: r.critical, se: r.se, t: r.t, df: r.df, ...pDisplay(r.p), pDunnett: r.pAdjusted };
    });
    // The family (policy 4.4): Holm across its members. Rule 'each': one member per level of `by` (the IUT P);
    // otherwise every contrast is a member.
    let lines = null;
    if (rule === 'each') {
      const groups = simple ? lvB.map(b => rows.filter(r => r.at[by] === b)) : [rows];
      lines = groups.map(g => ({ line, controls: controls.slice(), ...(simple ? { at: g[0].at } : {}), rule: 'intersection_union', ...iut(g) }));
      const adj = holm(lines.map(l => l.p), lines.length);
      lines.forEach((l, i) => { l.pHolm = adj[i]; l.pHolmShown = pDisplay(adj[i]).shown; l.called = adj[i] < ALPHA && l.sameDirection; l.unvalidated = ['called']; });
      // Intersection-union: each contrast is tested at alpha unadjusted, so its own interval decides its class.
      rows.forEach(r => { r.resultClass = resultClass(r.ci, kind, o.sesoi); });
    } else {
      const adj = holm(rows.map(r => r.p), rows.length);
      rows.forEach((r, i) => { r.pHolm = adj[i]; r.pHolmShown = pDisplay(adj[i]).shown; r.resultClass = resultClass(r.ci, kind, o.sesoi, adj[i] < ALPHA);
        r.rangeNotAdjustedNote = (r.ci[0] > nul || r.ci[1] < nul) && !(adj[i] < ALPHA); });
    }
    rows.forEach(r => delete r.diff);
    const sizes = cells.map(c => c.n), unequal = new Set(sizes).size > 1;
    const keep = [factor, by, ...used, inter];
    const out = { ok: true, analysis: A, scale: log ? 'log' : 'raw', factors: { factor, by, block: block ?? null }, levels: { [factor]: lvA, [by]: lvB }, cells,
      ...(blocks.length ? { blocks: { used: used.map(b => ({ col: b, levels: lvK[b].slice(), tested: false })), unused, interaction: 'none_assumed' } } : {}),
      test: { type: 3, coding: 'sum_to_zero', rows: anovaRows(t3, keep, n, fit.dfResidual), residualDf: fit.dfResidual, sigma: fit.sigma, alpha: ALPHA },
      interaction: { term: inter, F: ir.F, df: [ir.df, fit.dfResidual], ...pDisplay(ir.p), present },
      effect: { kind, level: LEVEL, report: simple ? 'simple_effects' : 'main_effect', reason: o.eachLevel ? 'asked_each_level' : present ? 'interaction_present' : 'no_interaction',
        family: { adjustment: 'holm', size: lines ? lines.length : rows.length, rule, ...(line != null ? { line, controls } : { control: controls[0] }) }, contrasts: rows, ...(lines ? { lines } : {}) },
      checks: [pooledRule('model_residuals', cells.map(c => c.n), fit.dfResidual, true) || swCheck(fit.residuals, 'model_residuals'),
        { id: 'units_per_cell', statistic: 'smallest_n', value: Math.min(...sizes), outcome: unequal ? 'unequal_cells' : 'equal_cells', switchesTest: false }],
      counts: { total: n, byCell: sizes } };
    // The sealed second analysis: Type II when cells are unequal (catalogue 3.4); otherwise the raw scale
    // for a log analysis (policy 9.2); otherwise none.
    if (unequal) {
      const r2 = t2.row(inter);
      out.sensitivity = { id: 'type_2', basis: 'catalogue_3_4', result: { type: 2, rows: anovaRows(t2, keep, n, fit.dfResidual) }, sameClass: (r2.p < ALPHA) === present,
        ...(log ? { precedence: 'type_2_before_raw_scale' } : {}) };
    } else if (log) {
      const raw = twoWay(data, { ...o, log: false, sesoi: null });
      // Compared without the SESOI (the raw scale has none of its own): the calls, or the broad classes.
      const verdict = (res, k) => (res.effect.lines ? res.effect.lines.map(l => l.called)
        : res.effect.contrasts.map(r => broad(resultClass(r.ci, k, null, r.pHolm < ALPHA)))).join();
      out.sensitivity = raw.ok ? { id: 'raw_scale', basis: 'policy_9_2', result: { effect: raw.effect, interaction: raw.interaction }, sameClass: verdict(raw, 'difference') === verdict(out, 'ratio') }
        : { id: 'raw_scale', basis: 'policy_9_2', result: null, reason: raw.reason };
    } else out.sensitivity = { id: null, reason: 'equal_cells_type_2_same' };
    return out;
  }

  /** One line against each of several controls, one factor (Waiting list row 9; fly example 2B without sex).
   *  Welch t per control (TA-G1-3 route). groups: [{ name, values }]; options: { line, controls (indexes),
   *  rule 'each' | 'any', log, sesoi }. 'each': intersection-union, P the largest; 'any': Holm across controls. */
  function eachControl(groups, o) {
    o = o && typeof o === 'object' ? o : {};
    const A = 'each_control', log = !!o.log;
    if (!Array.isArray(groups) || groups.length < 3) return refuse(A, 'wrong_number_of_groups');
    for (const g of groups) {
      if (!g || !Array.isArray(g.values) || g.values.some(v => !isNum(v))) return refuse(A, 'values_not_numbers');
      if (log && g.values.some(v => v <= 0)) return refuse(A, 'log_needs_positive_values');
    }
    const line = o.line, controls = o.controls, rule = o.rule;
    if (!Number.isInteger(line) || line < 0 || line >= groups.length || !Array.isArray(controls) || !controls.length
      || controls.some(c => !Number.isInteger(c) || c < 0 || c >= groups.length || c === line) || new Set(controls).size !== controls.length) return refuse(A, 'bad_line_or_controls');
    if (rule !== 'each' && rule !== 'any') return refuse(A, 'bad_rule');
    const used = [line, ...controls];
    if (used.some(i => groups[i].values.length < 2)) return refuse(A, 'fewer_than_2_units', { resultClass: 'C7' });
    const L = groups.map(g => (log ? g.values.map(Math.log) : g.values));
    if (used.some(i => !(variance(L[i]) > 0))) return refuse(A, 'a_group_has_no_spread');
    const kind = log ? 'ratio' : 'difference', tf = v => (log ? Math.exp(v) : v), nul = log ? 1 : 0;
    const rows = controls.map(c => { const w = welchCore(L[c], L[line]); return { of: [line, c], estimate: tf(w.diff), diff: w.diff, ci: w.ci.map(tf), t: w.t, df: w.df, se: w.se, ...pDisplay(w.p) }; });
    let lineResult = null;
    if (rule === 'each') {
      lineResult = { line, controls: controls.slice(), rule: 'intersection_union', ...iut(rows) };
      lineResult.called = lineResult.p < ALPHA && lineResult.sameDirection; lineResult.unvalidated = ['called'];
      rows.forEach(r => { r.resultClass = resultClass(r.ci, kind, o.sesoi); });
    } else {
      const adj = holm(rows.map(r => r.p), rows.length);
      rows.forEach((r, i) => { r.pHolm = adj[i]; r.pHolmShown = pDisplay(adj[i]).shown; r.resultClass = resultClass(r.ci, kind, o.sesoi, adj[i] < ALPHA);
        r.rangeNotAdjustedNote = (r.ci[0] > nul || r.ci[1] < nul) && !(adj[i] < ALPHA); });
    }
    rows.forEach(r => delete r.diff);
    const res = []; for (const i of used) { const m = mean(L[i]); for (const v of L[i]) res.push(v - m); }
    const small = Math.min(...used.map(i => L[i].length));
    const out = { ok: true, analysis: A, scale: log ? 'log' : 'raw',
      groups: groups.map(g => ({ name: g.name, n: g.values.length, mean: g.values.length ? mean(g.values) : NaN, sd: g.values.length > 1 ? Math.sqrt(variance(g.values)) : NaN, ...(log ? { geometricMean: Math.exp(mean(g.values.map(Math.log))) } : {}) })),
      effect: { kind, level: LEVEL, method: 'welch_t', simultaneous: rule === 'each' ? 'not_needed_intersection_union' : 'none', family: { rule, adjustment: rule === 'each' ? 'none_intersection_union' : 'holm', size: rows.length }, contrasts: rows, ...(lineResult ? { line: lineResult } : {}) },
      test: { statistic: 't', sided: 'two', alpha: ALPHA, ...(lineResult ? pDisplay(lineResult.p) : pDisplay(Math.min(...rows.map(r => r.pHolm)))) },
      checks: [pooledRule('residuals_from_group_means', used.map(i => L[i].length), res.length - used.length) || { ...swCheck(res, 'residuals_from_group_means'), note: 'unstandardised' },
        { id: 'units_per_group', statistic: 'smallest_n', value: small, threshold: 6, outcome: small < 6 ? 'caution_below_threshold' : 'at_or_above_threshold', switchesTest: false }],
      counts: { byGroup: groups.map(g => g.values.length), total: groups.reduce((s, g) => s + g.values.length, 0) } };
    if (log) {
      const raw = eachControl(groups, { ...o, log: false, sesoi: null });
      const verdict = r => (r.effect.line ? r.effect.line.called : r.effect.contrasts.map(c => c.pHolm < ALPHA).join());
      out.sensitivity = raw.ok ? { id: 'raw_scale', basis: 'policy_9_2', result: { effect: raw.effect }, sameClass: verdict(raw) === verdict(out) } : { id: 'raw_scale', result: null, reason: raw.reason };
    } else out.sensitivity = { id: null, reason: 'none_named_for_complete_data' };
    return out;
  }

  /** Dose-response (catalogue row 10.20; fly example 1): four-parameter log-logistic fitted by least squares
   *  with dose 0 kept, ED50 with its profile interval (nls; Wald on the log scale beside it, information);
   *  each dose against dose 0 by Dunnett after a linear model with dose as categories and the block;
   *  lack of fit against dose as categories (information); the three-parameter model (floor 0) as the
   *  sealed sensitivity analysis. data: { dose: numbers, y: numbers, block?: labels }; options: { sesoi, ed }. */
  function doseResponse(data, o) {
    o = o && typeof o === 'object' ? o : {};
    const A = 'dose_response';
    if (!data || !Array.isArray(data.dose) || !Array.isArray(data.y)) return refuse(A, 'bad_columns');
    const n = data.y.length;
    if (data.dose.length !== n || (data.block != null && (!Array.isArray(data.block) || data.block.length !== n))) return refuse(A, 'columns_differ_in_length');
    if (!data.y.every(isNum) || !data.dose.every(isNum)) return refuse(A, 'values_not_numbers');
    if (data.dose.some(d => d < 0)) return refuse(A, 'negative_dose');
    if (data.block != null && data.block.some(v => v === null || v === undefined || v === '')) return refuse(A, 'missing_values');
    const hasCounts = data.successes != null || data.trials != null;
    if (hasCounts && (!Array.isArray(data.successes) || !Array.isArray(data.trials) || data.successes.length !== n || data.trials.length !== n
      || data.trials.some(t => !Number.isInteger(t) || t < 1) || data.successes.some((s, i) => !Number.isInteger(s) || s < 0 || s > data.trials[i]))) return refuse(A, 'bad_counts');
    const p = o.ed ?? 50;
    if (!isNum(p) || p <= 0 || p >= 100) return refuse(A, 'bad_ed');
    // the experimental unit of each row (holder or holders, units.mjs; applied by the door below): one row a unit here; it goes to the GLM of the counts model
    const u = rowUnits(n, null, data, o);
    if (u.reason) return refuse(A, u.reason);
    const doses = [...new Set(data.dose)].sort((a, b) => a - b);
    if (doses.length < 5) return refuse(A, 'fewer_than_5_doses');
    const x = data.dose, y = data.y;
    const curve = (name) => {
      const f = nls.fit(name, x, y);
      const res = () => x.map((xi, i) => y[i] - f.model.f(xi, f.theta, new Array(f.theta.length)));
      // nls status 'boundary' (not identifiable): the estimates shown as information only, no ED and no interval.
      if (f.status === 'boundary') return { ok: true, model: name, status: 'boundary', reportable: false, reason: 'curve_not_identifiable', identifiability: f.identifiability,
        validated: f.validated, df: f.df, rss: f.rss, caution: f.caution || null, information: { estimates: { ...f.estimates }, se: { ...f.se }, sigma: f.sigma },
        ed: { p, estimate: null, reason: 'curve_not_identifiable' }, residuals: res() };
      if (f.status !== 'ok') return { ok: false, model: name, reason: f.reason };
      const d = nls.ed(f, p);
      return { ok: true, model: name, status: 'ok', reportable: true, validated: f.validated, estimates: { ...f.estimates }, se: { ...f.se }, sigma: f.sigma, df: f.df, rss: f.rss, caution: f.caution || null,
        ed: d.status === 'ok' ? { p, estimate: d.estimate, countedFrom: d.countedFrom, ci: [d.profile.lo, d.profile.hi], level: LEVEL, method: 'profile_likelihood_f',
          wald: { se: d.se, natural: [d.wald.lo, d.wald.hi], log: [d.wald.logLo, d.wald.logHi], covariance: 'gauss_newton', role: 'information' } } : { p, estimate: null, reason: d.reason },
        residuals: res() };
    };
    const main = curve('LL4');
    if (!main.ok) return refuse(A, 'curve_not_fitted', { model: 'LL4', fitReason: main.reason });
    // Lack of fit (information): the curve against dose as categories, no block (pure error).
    let cat = null;
    try { cat = lm.fit({ response: 'y', terms: ['dose'], factors: { dose: doses } }, { y, dose: x }); } catch (e) { cat = null; }
    const lof = c => { // not computable without replicates (pure error) or without spread within doses
      if (!cat || !(cat.dfResidual > 0) || !(c.df - cat.dfResidual > 0) || !(cat.rss > 0)) return { id: 'lack_of_fit', outcome: 'not_computable', reason: 'no_pure_error', switchesTest: false };
      const df1 = c.df - cat.dfResidual, F = Math.max(0, ((c.rss - cat.rss) / df1) / (cat.rss / cat.dfResidual));
      const pv = h.fSf(F, df1, cat.dfResidual);
      if (!Number.isFinite(pv)) return { id: 'lack_of_fit', outcome: 'not_computable', reason: 'no_p', switchesTest: false };
      return { id: 'lack_of_fit', statistic: 'F', value: F, df: [df1, cat.dfResidual], ...pDisplay(pv), threshold: ALPHA, outcome: pv < ALPHA ? 'lack_of_fit' : 'no_clear_lack_of_fit', switchesTest: false }; };
    // Each dose against dose 0, Dunnett, in the linear model with dose as categories and the block (if any).
    let comparisons;
    if (doses[0] !== 0) comparisons = { reason: 'no_zero_dose' };
    else {
      const cols = { y, dose: x, ...(data.block != null ? { block: data.block.map(keyOf) } : {}) };
      let fit = null, t2, con, why = null;
      try { fit = lm.fit({ response: 'y', terms: ['dose', ...(data.block != null ? ['block'] : [])], factors: { dose: doses, ...(data.block != null ? { block: true } : {}) } }, cols); } catch (e) { why = 'model_not_fitted'; }
      if (!why && fit.aliasedTerms && fit.aliasedTerms.length) why = 'block_aliased_with_dose';
      if (!why && !(fit.dfResidual > 0)) why = 'no_residual_df';
      if (!why && !(fit.sigma > 0)) why = 'no_spread';
      if (!why) try { t2 = lm.anova(fit, { type: 2 }); con = emm.contrast(emm.emmeans(fit, ['dose']), 'trt.vs.ctrl', { refIndex: 0, adjust: 'dunnett' }); } catch (e) { why = 'contrasts_not_computed'; }
      if (!why && !con.rows.every(r => Number.isFinite(r.pAdjusted) && Number.isFinite(r.critical))) why = 'dunnett_not_computed';
      if (why) comparisons = { reason: why };
      else {
      comparisons = { model: { terms: ['dose', ...(data.block != null ? ['block'] : [])], type: 2, rows: anovaRows(t2, ['dose', 'block']), residualDf: fit.dfResidual },
        adjustment: 'dunnett', control: 0, critical: con.rows[0].critical, method: con.rows[0].adjustMethod,
        contrasts: con.rows.map((r, i) => { const sim = [r.lowerAdjusted, r.upperAdjusted];
          return { of: [doses[i + 1], 0], estimate: r.estimate, ci: [r.lower, r.upper], simultaneousCi: sim, se: r.se, t: r.t, df: r.df, p: r.p,
            pDunnett: r.pAdjusted, pDunnettShown: pDisplay(r.pAdjusted).shown, belowFloor: pDisplay(r.pAdjusted).belowFloor,
            resultClass: resultClass(sim, 'difference', o.sesoi, r.pAdjusted < ALPHA) }; }) };
      }
    }
    const sens = curve('LL3');
    const pos = doses.filter(d => d > 0), edv = main.ed.estimate;
    const strip = c => { const { residuals, ...rest } = c; return rest; };
    return { ok: true, analysis: A, scale: 'raw', doses: doses.map(d => { const v = y.filter((_, i) => x[i] === d); return { dose: d, n: v.length, mean: mean(v), sd: v.length > 1 ? Math.sqrt(variance(v)) : null, ...(v.length > 1 ? {} : { sdReason: 'one_reading' }) }; }),
      curve: strip(main), effect: main.ed.estimate != null ? { kind: 'ed', ...main.ed } : { kind: 'ed', estimate: null, reason: main.ed.reason },
      comparisons,
      checks: [curveRule('curve_residuals', main.residuals.length, main.residuals.length - main.df) || swCheck(main.residuals, 'curve_residuals'), lof(main),
        { id: 'ed_within_doses', value: edv, range: [pos[0], pos[pos.length - 1]], outcome: edv == null ? 'not_computable' : edv >= pos[0] && edv <= pos[pos.length - 1] ? 'inside' : 'outside', switchesTest: false },
        { id: 'fit_minima', outcome: main.caution || 'single_minimum', switchesTest: false }],
      sensitivity: sens.ok ? { id: 'll3_floor_zero', basis: 'fly_example_1_sealed', result: { ...strip(sens), checks: [lof(sens)] } } : { id: 'll3_floor_zero', result: null, reason: sens.reason },
      countsModel: hasCounts ? quasiBinomial(data, doses, u.units) : { id: 'quasi_binomial_counts', reason: 'no_counts_given' },
      counts: { total: n, byDose: doses.map(d => x.filter(v => v === d).length) } };
  }

  // Fly example 1, 8.4 (sealed): quasi-binomial GLM of the summed counts per unit, dose (categories) + block;
  // dispersion estimated, so Wald ratios on t with the residual df (SETTLED.md point 3). Log odds against dose 0.
  // units: the unit of each row, or undefined (glm.mjs, model.units): rows that share a unit are refused (reason 'units_repeated',
  // with units, rows, instead 'gee'); the model has units { stated, n, rows } and the fit's warnings ('assumes_each_value_is_a_separate_unit' without a unit).
  function quasiBinomial(data, doses, units) {
    const lv = doses.map(String), cols = { s: data.successes, n: data.trials, dose: data.dose.map(String), ...(data.block != null ? { block: data.block.map(keyOf) } : {}) };
    let f;
    try { f = glm.fit({ response: 's', trials: 'n', terms: ['dose', ...(data.block != null ? ['block'] : [])], family: 'binomial', dispersion: 'estimate', ...(units !== undefined ? { units } : {}),
      factors: { dose: lv, ...(data.block != null ? { block: sortLevels([...new Set(cols.block)]) } : {}) } }, cols); } catch (e) { return { id: 'quasi_binomial_counts', reason: 'model_not_fitted' }; }
    if (!f.ok && f.reason === 'units-repeated') return { id: 'quasi_binomial_counts', reason: 'units_repeated', units: f.units, rows: f.rows, instead: f.instead, message: f.message };
    if (!f.ok) return { id: 'quasi_binomial_counts', reason: f.reason };
    if (doses[0] !== 0) return { id: 'quasi_binomial_counts', reason: 'no_zero_dose' };
    const term = f.terms.find(t => t.label === 'dose'), q = h.tInv(1 - (1 - LEVEL) / 2, f.dfResidual);
    const contrasts = term.columns.map((j, i) => { const b = f.coefficients[j], se = f.se[j];
      return { of: [doses[i + 1], 0], kind: 'log_odds_ratio', estimate: b, se, ci: [b - q * se, b + q * se], oddsRatio: Math.exp(b), oddsRatioCi: [Math.exp(b - q * se), Math.exp(b + q * se)],
        t: f.statistic[j], df: f.dfResidual, ...pDisplay(f.pValues[j]) }; });
    return { id: 'quasi_binomial_counts', basis: 'fly_example_1_sealed', reference: f.statisticType, dispersion: f.dispersion, dfResidual: f.dfResidual, adjustment: 'none', contrasts,
      units: { stated: units !== undefined, n: f.nUnits ?? null, rows: f.nUsed }, warnings: (f.warnings || []).filter(w => w === NO_UNIT) };
  }

  // ---- Experimental units (job front-doors-fix-1, 26 Nov 2026; Daniel, 26 Nov: the unit is stated in the column header).
  // The three analyses above count every row (every value of a group) as one unit. The doors below read the unit first
  // (`holders` or `holder`, with the data or in the options: a label per row, or for twoWay the name of a column; for
  // eachControl a list `holders` in each group or in the options) and apply it (units.mjs, unitRows): several rows in a unit are refused
  // ('units_repeated'), or with options.duplicates 'average' the unit means are analysed (the response averaged, counts
  // summed; a unit in two cells, doses or blocks is refused). The result has units { stated, n, rows, averaged? } and
  // `warnings`: 'assumes_each_value_is_a_separate_unit' when no unit was named, 'rows_averaged_within_units' when averaged.
  const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);
  const noHolders = q => Object.fromEntries(Object.entries(q).filter(([k]) => k !== 'holder' && k !== 'holders'));
  const done = (r, U) => (r && r.ok === true ? { ...r, units: U.units, warnings: [...(Array.isArray(r.warnings) ? r.warnings : []), ...U.warnings] } : r);
  const listed = (data, keys) => keys.every(k => Array.isArray(data[k]) && data[k].length === data[keys[0]].length);
  function twoWayDoor(data, o) {
    o = isObj(o) ? o : {};
    const A = 'two_way', keys = [o.response, o.factor, o.by, ...(o.block == null ? [] : Array.isArray(o.block) ? o.block : [o.block])];
    // input the analysis refuses anyway (columns missing, lengths, values that are not numbers) goes to it as it is
    if (!isObj(data) || !keys.every(k => typeof k === 'string') || !listed(data, keys) || !data[o.response].every(isNum)) return twoWay(data, o);
    const u = rowUnits(data[o.response].length, data, data, o);
    if (u.reason) return refuse(A, u.reason);
    const U = unitRows(u.units, o.duplicates, keys.map((k, j) => ({ values: data[k], how: j === 0 ? 'mean' : 'same' })));
    if (U.reason) { const { reason, column, ...extra } = U; return refuse(A, reason, { ...extra, ...(column !== undefined ? { column: keys[column] } : {}) }); }
    const d = { ...data }; keys.forEach((k, j) => { d[k] = U.cols[j]; });
    return done(twoWay(d, o), U);
  }
  // eachControl: the unit is read by the one reader of the group doors (results.mjs, unitDoor): `holders` in each group, or
  // in the options (a list for each group, or one list in group order); a unit column that cannot be applied is refused.
  function eachControlDoor(groups, o) { return h.unitDoor('each_control', eachControl)(groups, isObj(o) ? o : {}); }
  function doseResponseDoor(data, o) {
    o = isObj(o) ? o : {};
    const A = 'dose_response';
    if (!isObj(data)) return doseResponse(data, o);
    const keys = ['dose', 'y', ...(data.block != null ? ['block'] : []), ...(data.successes != null ? ['successes'] : []), ...(data.trials != null ? ['trials'] : [])];
    if (!listed(data, keys) || !['dose', 'y', 'successes', 'trials'].every(k => !keys.includes(k) || data[k].every(isNum))) return doseResponse(data, o);
    const u = rowUnits(data.y.length, null, data, o);
    if (u.reason) return refuse(A, u.reason);
    const U = unitRows(u.units, o.duplicates, keys.map(k => ({ values: data[k], how: k === 'y' ? 'mean' : k === 'successes' || k === 'trials' ? 'sum' : 'same' })));
    if (U.reason) { const { reason, column, ...extra } = U; return refuse(A, reason, { ...extra, ...(column !== undefined ? { column: keys[column] } : {}) }); }
    const d = noHolders(data); keys.forEach((k, j) => { d[k] = U.cols[j]; });
    if (U.labels !== undefined) d.holders = U.labels;
    return done(doseResponse(d, noHolders(o)), U);
  }
  return { twoWay: twoWayDoor, eachControl: eachControlDoor, doseResponse: doseResponseDoor };
}
