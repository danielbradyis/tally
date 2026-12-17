// The two-factor family (job fam-factors, 29 Nov 2026): two-way ANOVA with the interaction (Type III sums of squares,
// the engine's `twoway`), and the same on log values (`logtwoway`). The result is the interaction first; when it is clear
// the effect of the first factor is given at each level of the second (simple effects), otherwise averaged over it; the
// first factor's levels are compared with its first level, Holm-adjusted. Numbers come only from the engine; the Q-Q plot
// of the residuals is the figure code's (the engine's `influence` rows); the interaction plot is drawn here, from the
// engine's cells and the values, since the figure code has no two-factor graph. The contract: families/registry.js.
// Design: docs/mockups/result-families-2026-11-29/3-two-way-anova.html. MIT License, Copyright (c) 2026 Daniel Brady.
(function (root) {
  'use strict';
  const R = root.TallyResultFamilies || (typeof module === 'object' && module.exports && typeof require === 'function' ? require('./registry.js') : null);
  const decimalsCap = D => R.decimalsCap(D);   /* 3 decimals, more for small values (registry.js; trial-gaps c) */
  const lowName = t => R.lowName(t);   /* a sheet name in a sentence (registry.js; trial-gaps b) */
  if (!R) return;
  const TESTS = {
    twoway: { input: { kind: 'factors', factors: 2 }, extra: [], report: true },
    logtwoway: { input: { kind: 'factors', factors: 2 }, extra: [], report: true },
  };
  const NAMES = { twoway: 'Two-way ANOVA', logtwoway: 'Two-way ANOVA on log values' };
  /* two-way ANCOVA, the engine's ancova2: the chooser's two-way ANOVA with a start value, as the hand-over runs it (job dead-paths-3b, 6 Dec 2026) */
  const RUNS_AS = { ancova2: 'twoway' };
  /* the hand-over's columns of ancova2 ({ y, group, by, x }) in the two-way shape ({ response, factor, by }) */
  const shape = I => (isRec(I) && !Array.isArray(I.response) && Array.isArray(I.y) ? Object.assign({}, I, { response: I.y, factor: I.group }) : I);
  const NB = ' ', MINUS = '−', TIMES = '×';
  const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  const isRec = v => v !== null && typeof v === 'object' && !Array.isArray(v);
  const num = (v, d) => (Number.isFinite(v) ? (v < 0 && +v.toFixed(d) !== 0 ? MINUS : '') + Math.abs(v).toFixed(d) : '');
  const sup = n => String(n).replace(/-/g, '⁻').replace(/\d/g, c => '⁰¹²³⁴⁵⁶⁷⁸⁹'[c]);
  /* P as the engine shows it; below 0.0001 in powers of ten, as journals print it: "P = 3.0 × 10⁻⁶" */
  function pVal(p, shown) {
    if (!Number.isFinite(p)) return '';
    if (p < 0.001) return R.P.cell(p);   /* a table cell: "< 0.001" (job figure-words, 5 Dec 2026; registry.js P) */
    return typeof shown === 'string' && shown ? shown : p.toFixed(4);
  }
  /* in a sentence: "P < 0.001 (3.0 × 10⁻⁶)", the exact value in brackets (registry.js P.text) */
  const pEq = (p, shown) => (Number.isFinite(p) && p < 0.001 ? R.P.bound(`P${NB}=${NB}${R.P.text(p, typeof shown === 'string' && shown ? shown : p >= 1e-4 ? String(Number(p.toPrecision(2))) : p.toExponential(1))}`) : `P${NB}=${NB}${pVal(p, shown)}`);
  const pEqC = (...a) => R.P.main(pEq(...a));   /* a check on the Result page: P < 0.001 alone, the exact value is in All the details (wording job, 7 Dec 2026) */
  /* a P of a check: two decimals ("P = 0.99"), below 0.001 as a bound */
  const pCheck = p => R.P.eq(p).replace(/\u00a0/g, NB);   /* one formatter for the checks: 2 significant figures, < 0.001 alone (wording job, 7 Dec 2026) */
  const lowerLevel = s => (/^[A-Z][a-z]/.test(String(s)) ? String(s).charAt(0).toLowerCase() + String(s).slice(1) : String(s));

  /* ---------------- the input: the hand-over's columns { response, factor, by, holder? } ---------------- */
  /* the cells in order of first appearance, the second factor (by) outermost: [{ lv: [level of factor, level of by], values, holders? }] */
  function cellsOf(input) {
    const fl = [...new Set(input.factor.map(String))], bl = [...new Set(input.by.map(String))], hold = Array.isArray(input.holder);
    const out = [];
    for (const b of bl) for (const f of fl) {
      const idx = input.response.map((_, i) => i).filter(i => String(input.factor[i]) === f && String(input.by[i]) === b);
      if (idx.length) out.push(Object.assign({ lv: [f, b], values: idx.map(i => input.response[i]) }, hold ? { holders: idx.map(i => input.holder[i]) } : {}));
    }
    return { fl, bl, cells: out };
  }
  const cellName = c => `${c.lv[1]} (${c.lv[0]})`;
  const fits = (id, input) => {
    input = shape(input);
    if (id === 'ancova2' && !(isRec(input) && Array.isArray(input.x) && input.x.length === (input.response || []).length)) return 'test_needs_a_start_value';
    if (!isRec(input) || !['response', 'factor', 'by'].every(k => Array.isArray(input[k]))) return 'columns_not_lists';
    if (input.factor.length !== input.response.length || input.by.length !== input.response.length) return 'columns_differ_in_length';
    return new Set(input.factor.map(String)).size < 2 || new Set(input.by.map(String)).size < 2 ? 'a_factor_has_one_level' : null;
  };
  /* what the result keeps of the input: each cell as a group (its two levels, the names of the two columns, the holders), so the page can draw it */
  /* holder means (job dead-paths-3a, 6 Dec 2026): a cell's values are its holders' means, one per holder in order of first appearance, as the
     engine averaged them (units.mjs), so the figure's dots and n are the holders; blk: the one thing allowed for, by name */
  const holderMeans = c => { const by = new Map(); c.holders.forEach((h, i) => { if (!by.has(h)) by.set(h, []); by.get(h).push(c.values[i]); });
    return { values: [...by.values()].map(v => v.reduce((a, x) => a + x, 0) / v.length) }; };   /* no holders kept: result.js then takes the values as the unit means */
  function input(b) {
    const I = shape(b.input), C = cellsOf(I), names = b.columns && Array.isArray(b.columns.names) ? b.columns.names.map(String) : [];
    /* what is allowed for, by name (a list; job dead-paths-3a passes one as `block`), the start value's column, and holder means (job dead-paths-3a) */
    const blk = b.columns && Array.isArray(b.columns.blocks) ? b.columns.blocks.map(String) : b.columns && typeof b.columns.block === 'string' ? [b.columns.block] : [];
    const cov = b.columns && b.columns.covariate ? String(b.columns.covariate) : '', avg = !!(b.unit && b.unit.averaged);
    const groups = C.cells.map(c => Object.assign({ name: cellName(c), values: c.values, lv: c.lv, fac: names }, blk.length ? { blk: blk.length === 1 ? blk[0] : blk } : {}, cov ? { cov } : {}, c.holders ? (avg ? holderMeans(c) : { holders: c.holders }) : {}));
    return { groups, missing: groups.map(g => ({ name: g.name, count: 0 })) };
  }

  /* ---------------- the engine: the test, the residuals for the Q-Q plot, each cell's mean with its interval ---------------- */
  async function runs(A, id, inp0, options, unit, call, rows) {
    const inp = shape(inp0), C = cellsOf(inp);
    let shared = !!(unit && (unit.averaged || (Number.isFinite(unit.n) && Number.isFinite(unit.rows) && unit.n < unit.rows))), bare = C.cells.map(c => c.values);
    if (shared && unit.averaged && A && typeof A.unitRows === 'function' && C.cells.every(c => Array.isArray(c.holders))) {
      const m = C.cells.map(c => A.unitRows(c.holders, 'average', [{ values: c.values, how: 'mean' }]));
      if (m.every(r => !r.reason)) { bare = m.map(r => r.cols[0]); shared = false; }
    }
    const noUnit = test => ({ test, result: null, reason: 'does_not_read_the_unit' });
    const primary = await call(A, id, inp0, options);
    const robustness = [];
    /* the residuals, from the same model (the engine's `influence`): only what the Q-Q plot reads is kept */
    if (shared || id === 'ancova2' || options && options.block) robustness.push(noUnit('influence'));
    else {
      const model = { response: 'y', terms: ['factor', 'by', 'factor:by'], factors: { factor: C.fl, by: C.bl } };
      const r = await call(A, 'influence', { model, data: { y: inp.response, factor: inp.factor.map(String), by: inp.by.map(String) } }, {});
      const x = r.result;
      robustness.push(x && x.ok ? { test: 'influence', result: { ok: true, p: x.p, n: x.n, rows: x.rows.map(q => ({ row: Array.isArray(rows) && rows.length === inp.response.length && rows[q.row] !== undefined ? rows[q.row] : q.row, leverage: q.leverage, residual: q.residual, standardised: q.standardised, flags: q.flags })) } } : r);
    }
    const means = [];
    for (let i = 0; i < C.cells.length; i++) means.push(Object.assign({ name: cellName(C.cells[i]) }, shared ? noUnit('onesample') : await call(A, 'onesample', { name: cellName(C.cells[i]), values: bare[i] }, { value: 0 })));
    return { primary, robustness, power: noUnit('power'), means };
  }
  /* the engine's own record is the plan's: level, Type III, Holm over the comparisons of each level against the first */
  const plannedAs = (an, pr) => !!(pr && pr.ok && pr.test && pr.test.alpha === an.alpha && pr.test.type === 3 && pr.effect && pr.effect.family
    && /^holm/.test(String(pr.effect.family.adjustment)) && pr.effect.family.rule === 'each_against_control');

  /* ---------------- the plan ---------------- */
  /* the question flow's choice runs as chosen: two factors, no start value, no further thing allowed for, no holder means,
     no spread of its own for each sex (that is `twowayvar`) */
  /* job dead-paths-3a (6 Dec 2026): holder means and one thing allowed for; job dead-paths-3b (6 Dec 2026): a start value (two-way ANCOVA, the
     engine's ancova2) and two or more things allowed for; each thing allowed for a main effect only, no interaction assumed, Type III in the
     sum-to-zero coding (two science checks each) */
  const nBlocks = c => (Array.isArray(c.blockRoles) ? c.blockRoles.filter(b => b && b.role !== 'covariate').length : Number(c.blocks) || 0);
  const covBlock = c => (Array.isArray(c.blockRoles) ? c.blockRoles : []).some(b => b && b.role === 'covariate');
  const plans = (c, g) => c.factors === 'two' && (c.k || g.length) >= 2 && !(c.start && c.log) && !covBlock(c) && (!c.summary || c.summary === 'mean' || (c.summary === 'share' && c.id === 'twoway' && !c.start && !c.log)) && !c.slope && !c.sexWithin && !c.reps && !c.period && !c.mixed && !c.family && !(c.sexSpread && c.f2 === 'sex');
  /* the chooser's names: two-way ANOVA with a start value (choice.js), which runs as the engine's ancova2; the things allowed for are taken off
     by plan.js (bareName) or named here with one (job dead-paths-3a) */
  const START = 'Two-way ANOVA with the start value as a further term (two-way analysis of covariance)';
  const named = (id, c) => { const m = c && /, allowing for [^()]+ \(no interaction with (?:it|them)\)$/.exec(String(c.name || ''));
    return id === 'twoway' ? [START].concat(m ? [NAMES[id] + m[0], START + m[0]] : []) : m && NAMES[id] ? [NAMES[id] + m[0]] : []; };
  const planWords = (id, o, tr) => (id === 'logtwoway' ? tr('Two-way ANOVA on log values with the interaction, two-sided') : tr('Two-way ANOVA with the interaction, two-sided'));
  const planCompares = () => ({ control: '', pairs: 1 });

  /* ---------------- what the pages say (the same words on the Result page and in the report) ---------------- */
  /* the facts of a result: the names, the levels, the cells and the comparisons, from the engine's record */
  function facts(pr, groups, tr) {
    const g0 = groups[0] || {}, fac = Array.isArray(g0.fac) ? g0.fac : [];
    const F = fac[0] || tr('first factor'), B = fac[1] || tr('second factor');
    const fl = [...new Set(groups.map(g => g.lv[0]))], bl = [...new Set(groups.map(g => g.lv[1]))];
    const kf = pr.factors.factor || pr.factors.group, kb = pr.factors.by, anc = pr.analysis === 'ancova2';
    /* what was allowed for (as named in the sheet) and the start value: named in the words, no interaction with them assumed */
    const blk = (Array.isArray(g0.blk) ? g0.blk : g0.blk ? [g0.blk] : []).map(String), cov = g0.cov ? String(g0.cov).replace(/\s*\([^)]*\)\s*$/, '').trim() : tr('start value');
    const termName = t => (t === 'factor' || t === kf ? F : t === 'by' ? B : t === kf + ':by' || t === 'factor:by' ? `${F} ${TIMES} ${B}` : anc && t === (pr.covariate || {}).name ? cov
      : t === 'block' && blk[0] ? blk[0] : /^block\d+$/.test(t) && blk[Number(t.slice(5)) - 1] ? blk[Number(t.slice(5)) - 1] : /^holderBlock$/.test(t) && blk.length ? blk[blk.length - 1] : t);
    const cell = (f, b) => (pr.cells || []).find(c => String(c.levels[kf]) === f && String(c.levels[kb]) === b) || null;
    const inter = pr.interaction || {}, ef = pr.effect || {}, log = pr.scale === 'log';
    /* the comparisons in the order the second factor's levels appear in the data */
    const at = c => (c.at ? bl.indexOf(String(c.at.by)) : 0), cons = (ef.contrasts || []).slice().sort((a, b) => at(a) - at(b));
    return { F, B, K: blk.length ? blk.map(lowName).join(' ' + tr('and') + ' ') : '', fl, bl, cell, inter, ef, log, cons, simple: ef.report === 'simple_effects', ctl: ef.family ? String(ef.family.control) : fl[0], anc, blk, cov, termName };
  }
  /* the result in words: [the lead sentence, the comparisons]. s: { measure, du, dd, many, alpha }; x: { num, p } the number words of the page */
  /* plain: the Result page's words (job plain-words, 6 Dec 2026): the interaction and each comparison with its P only; the ANOVA, F, t
     and Holm are in All the details. The report keeps the full words. */
  function say(k, s, x, tr, list, plain) {
    const { F, B, fl, bl, inter, log, cons, simple } = k, f = lowName(F), b = lowName(B), m = lowerLevel(s.measure);   /* "TG" stays TG (N12) */
    const up = c => (log ? c.estimate > 1 : c.estimate > 0);
    const pI = x.p(inter.p, inter.shown), d1 = inter.df ? inter.df[0] : '', d2 = inter.df ? inter.df[1] : '';
    /* the interaction, as a paper's Results has it (the F test is with the numbers; the plain page keeps P only) */
    const stat = plain ? pI : tr('F({d1}, {d2}){nb}={nb}{F}, {p}', { d1, d2, F: x.num(inter.F, 1), p: pI, nb: NB });
    const depends = inter.p < s.alpha
      ? (plain ? tr('The effect of {f} on {m} depended on {b} ({p}).', { f, m, b, p: pI }) : tr('The effect of {f} on {m} depended on {b} ({f}{nb}{x}{nb}{b} interaction: {stat}).', { f, m, b, x: TIMES, nb: NB, stat }))
      : tr('There was no significant interaction between {f} and {b} ({stat}).', { f, b, stat });
    /* one comparison as a sentence: the direction in a verb, the signed difference, its interval and adjusted P in the brackets */
    const sentence = (c, first) => {
      const at = c.at ? lowerLevel(c.at[kbOf(c)]) : '', lo = c.ci ? c.ci[0] : NaN, hi = c.ci ? c.ci[1] : NaN, sig = c.pHolm < s.alpha, a = c.of[0], z = c.of[1];
      const est = log ? x.num(c.estimate, 2) : `${x.num(c.estimate, s.dd)}${s.du ? NB + s.du : ''}`;
      const range = log ? `${x.num(lo, 2)} ${tr('to')} ${x.num(hi, 2)}` : `${x.num(lo, s.dd)} ${tr('to')} ${x.num(hi, s.dd)}${s.du ? NB + s.du : ''}`;
      const what = log ? tr('ratio of geometric means, {a} over {c}', { a, c: z }) : tr('mean difference, {a} minus {c}', { a, c: z }),
        label = k.anc ? (log ? tr('adjusted ratio of geometric means, {a} over {c}, at the mean {cv}', { a, c: z, cv: lowName(k.cov) }) : tr('adjusted mean difference, {a} minus {c}, at the mean {cv}', { a, c: z, cv: lowName(k.cov) })) : what;
      const pw = (cons.length > 1 || (!plain && !k.anc) ? (plain ? tr('adjusted') : tr('Holm-adjusted')) + ' ' : '') + x.p(c.pHolm, c.pHolmShown);
      const nums = plain ? tr('{label}: {est}, 95%{nb}CI {r}, {p}', { label, est, nb: NB, r: range, p: pw }) : tr('{label}: {est}, 95%{nb}CI {r}; t({d}){nb}={nb}{t}, {p}', { label, est, nb: NB, r: range, d: c.df, t: x.num(c.t, 2), p: pw });
      const body = sig ? (log ? tr('the geometric mean {m} was {dir} in the {a} group than in the {c} group', { m, dir: up(c) ? tr('higher') : tr('lower'), a, c: z }) : tr('{m} was {dir} in the {a} group than in the {c} group', { m, dir: up(c) ? tr('higher') : tr('lower'), a, c: z })) : tr('{m} did not differ significantly between the {a} and {c} groups', { m, a, c: z });
      const lead = at ? tr('In the {x} group, ', { x: at }) : first && !simple ? tr('Across all {b} groups, ', { b }) : '';
      return R.cap1(lead + body) + ` (${nums}).`;
    };
    const main = cons.map((c, i) => sentence(c, i === 0)).join(' ');
    /* the one thing allowed for, named (job dead-paths-3a, 6 Dec 2026) */
    const out = [depends, main];   /* the interaction first: it conditions how the main effects are read */
    if (k.K) out.push(plain ? tr('The analysis allowed for {k}.', { k: lowName(k.K) }) : tr('The analysis allowed for {k}, with no interaction assumed between {k} and the factors.', { k: lowName(k.K) }));
    return out;
  }
  const kbOf = () => 'by';

  /* the two checks the Result page lists, each with its conclusion: [{ label, text }]. s: { many }, x: number words */
  function checks(pr, s, x, tr, k) {
    const out = [], sw = (pr.checks || []).find(c => c.method === 'shapiro_wilk'), size = (pr.checks || []).find(c => c.id === 'units_per_cell');
    if (sw) {
      const what = sw.outcome === 'no_departure' ? tr('consistent with a normal distribution (Shapiro-Wilk W{nb}={nb}{w}, {p})', { nb: NB, w: x.num(sw.value, 2), p: pCheck(sw.p) })
        : sw.outcome === 'departure' ? tr('not consistent with a normal distribution (Shapiro-Wilk W{nb}={nb}{w}, {p}); treat the P values as approximate', { nb: NB, w: x.num(sw.value, 2), p: pCheck(sw.p) })
        : tr('not run: with {df} residual degrees of freedom there are too few values to judge the shape of the residuals', { df: Number.isFinite(sw.dfRes) ? sw.dfRes : (pr.test || {}).residualDf });
      out.push({ label: tr('Normality of the residuals'), text: what });
    }
    /* two-way ANCOVA: is the start value's slope the same in every group and at each level of the second factor (each term added last; information) */
    const sl = (pr.checks || []).filter(c => c.id === 'homogeneity_of_slopes');
    if (sl.length && k) {
      const part = c => { const fac = String(c.term).split(':')[0], who = fac === (pr.factors || {}).by ? lowName(k.B) : lowName(k.F);
        return c.outcome === 'not_computable' ? tr('across {f} not judged', { f: who })
          : tr('{same} across {f} (F({d1}, {d2}){nb}={nb}{F}, {p})', { same: c.outcome === 'slopes_differ' ? tr('differs') : tr('not significantly different'), f: who, d1: c.df[0], d2: c.df[1], F: x.num(c.value, 2), p: pCheck(c.p), nb: NB }); };
      out.push({ label: tr('Equal slopes'), text: tr('the slope of {c} is {parts}', { c: lowName(k.cov), parts: sl.map(part).join('; ') })
        + (sl.some(c => c.outcome === 'slopes_differ') ? tr('; the adjusted differences assume one slope, so read them with care') : '') });
    }
    const sens = pr.sensitivity;
    if (size) {
      const cells = (pr.counts && pr.counts.byCell) || [], lo = Math.min(...cells), hi = Math.max(...cells);
      let t = size.outcome === 'equal_cells' ? tr('equal, {n} {many} in each', { n: size.value, many: s.many }) : tr('unequal, from {lo} to {hi} {many} per group', { lo, hi, many: s.many });
      if (size.outcome !== 'equal_cells' && sens && sens.id === 'type_2' && sens.result) {
        const r = (sens.result.rows || []).find(q => q.term === (pr.interaction || {}).term), clear = r && r.p < (pr.test.alpha || 0.05), was = !!(pr.interaction || {}).present;
        if (r) t += '; ' + (clear === was ? (clear ? tr('the interaction is also found with Type II sums of squares ({p})', { p: pEqC(r.p, r.shown) }) : tr('the interaction is also not found with Type II sums of squares ({p})', { p: pEqC(r.p, r.shown) }))
          : (clear ? tr('with Type II sums of squares the interaction is found ({p}), so it is uncertain', { p: pEqC(r.p, r.shown) }) : tr('with Type II sums of squares the interaction is not found ({p}), so it is uncertain', { p: pEqC(r.p, r.shown) })));
      }
      out.push({ label: tr('Group sizes'), text: t });
    }
    if (sens && sens.id === 'raw_scale' && sens.result && sens.result.interaction) {
      const ri = sens.result.interaction, was = !!(pr.interaction || {}).present;
      out.push({ label: tr('Original scale'), text: ri.present === was
        ? (ri.present ? tr('the interaction is also found on the original scale ({p})', { p: pEqC(ri.p, ri.shown) }) : tr('the interaction is also not found on the original scale ({p})', { p: pEqC(ri.p, ri.shown) }))
        : (ri.present ? tr('on the original scale the interaction is found ({p}), so it depends on the scale', { p: pEqC(ri.p, ri.shown) }) : tr('on the original scale the interaction is not found ({p}), so it depends on the scale', { p: pEqC(ri.p, ri.shown) })) });
    }
    return out.map(c => (c && typeof c.text === 'string' ? Object.assign({}, c, { text: R.P.bound(c.text) }) : c));   /* a P inside brackets in square ones (registry.js P.bound) */
  }

  /* ---------------- the Result page ---------------- */
  const pageNum = (kit) => ({ num, p: pEq });
  function view(p, kit) {
    const { el, tr, PL, list, cap } = kit, R0 = p.result, D = R0.data, pr = R0.primary.result, a = p.plan.answers, s = PL().subj(a);
    const k = facts(pr, D.groups, tr), u = D.unitShort, du = PL().diffUnit(D.unit), dd = Math.min(decimalsCap(D), Math.max(1, D.decimals || 2));
    const alpha = (R0.planned && R0.planned.alpha) || a.alpha || 0.05;
    const many = D.holder ? R.plural(D.holder.toLowerCase()) : PL().unitIsHolder(a) ? tr('cages') : s.many;
    const words = say(k, { measure: D.measure, du, dd, many, alpha }, pageNum(kit), tr, list, true);
    const heads = [k.B, k.F, tr('Mean ({u})', { u }), tr('SD ({u})', { u })].concat(k.log ? [tr('Geometric mean ({u})', { u })] : []).map(R.noEmpty);
    const rows = [];
    for (const b of k.bl) for (const f of k.fl) { const c = k.cell(f, b); if (c) rows.push([b, f, num(c.mean, dd), num(c.sd, dd)].concat(k.log ? [num(c.geometricMean, dd)] : [])); }
    const table = el('table', { class: 'rtab' }, el('thead', {}, el('tr', {}, heads.map(t => el('th', { text: t })))),
      el('tbody', {}, rows.map(r => el('tr', {}, r.map((v, i) => el('td', { text: v, class: i < 2 ? 'lv' : null }))))));
    const list2 = checks(pr, { many }, pageNum(kit), tr, k);
    const box = el('div', { class: 'ftab' }, table, list2.length ? el('h3', { class: 'ckh', text: tr('Checks') }) : null,
      list2.length ? el('ul', { class: 'chk' }, list2.map(c => el('li', {}, el('b', { text: c.label + ': ' }), c.text))) : null);
    return { words: words.filter(Boolean), table: box, figure: drawn(kit, D, k, R0, many, s, a, p.figures && p.figures.twoLayout, p) };
  }

  /* ---------------- the interaction plot, drawn here from the engine's cells and the values ---------------- */
  const esc = t => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const INK = '#1d2b3a';
  /* three ways to draw two factors (job figure-words, 6 Dec 2026; Daniel on the preview: "all three will be available for the user to chose ...
     your explanations are also required"; "put C in as a graph but explain the meaning"; design preview-fruitfly.html, round20 style):
     'side' (the default): the first factor on the x axis, the second factor's levels side by side within it, every single value a dot in its
       level's colour, the mean and 95% CI as a bracket beside the dots (as the approved silkworm figure), the key with its title outside the data;
     'panels': one small graph for each level of the first factor, on the same y scale, one ink colour, the second factor's levels under each;
     'lines': as 'side', with each level's means as squares and its 95% CI as a bar, the means of a level joined by a line across the x axis.
     Muted colours that stay apart in colour blindness and in greyscale: Tally's blue, a light ochre, then lighter and darker partners. */
  const COLOURS = ['#2f5f8a', '#d1a054', '#8fb0cf', '#8a6a3b', '#5b8c7a', '#a3a3a3'];
  const LOOKS = ['side', 'panels', 'lines'];
  const lookOf = v => (LOOKS.includes(v) ? v : 'side');
  const W = 480, H = 270, L = 78, T = 22, Bm = 236;
  const f1 = v => v.toFixed(1);
  const dot = (x, y, c, op) => `<circle cx="${f1(x)}" cy="${f1(y)}" r="4" fill="${c}"${op ? ` fill-opacity="${op}"` : ''}/>`;
  const square = (x, y, c, r) => `<rect x="${f1(x - r)}" y="${f1(y - r)}" width="${2 * r}" height="${2 * r}" fill="${c}" stroke="#fff" stroke-width="1.2"/>`;
  const bar = (x, lo, hi, w) => `<path d="M${f1(x - w)} ${f1(lo)}H${f1(x + w)}M${f1(x)} ${f1(lo)}V${f1(hi)}M${f1(x - w)} ${f1(hi)}H${f1(x + w)}" stroke="${INK}" stroke-width="1.8" fill="none"/>`;
  /* the mean and its 95% CI as a bracket beside the dots (round20): the CI's span with short ends towards the dots and a tick at the mean */
  const bracket = (x, m, lo, hi) => `<path d="M${f1(x - 5)} ${f1(hi)}H${f1(x)}V${f1(lo)}H${f1(x - 5)}M${f1(x - 9)} ${f1(m)}H${f1(x)}" stroke="${INK}" stroke-width="1.8" fill="none"/>`;
  /* the dots of one cell side by side where they would overlap (a small beeswarm centred on x0, at most two steps each way) */
  function swarm(x0, ys, step) {
    const placed = [], offs = [0, -1, 1, -2, 2].map(k => k * step);
    return ys.map(y => { for (const dx of offs) if (placed.every(q => Math.hypot(q[0] - (x0 + dx), q[1] - y) >= step)) { placed.push([x0 + dx, y]); return [x0 + dx, y]; }
      placed.push([x0, y]); return [x0, y]; });
  }
  function plot(D, k, R0, yTitle, look, unitScale) {
    look = lookOf(look);
    const vals = [], ci = new Map(), cut = v => (unitScale ? Math.min(1, Math.max(0, v)) : v);   /* a share: the axis and the bars kept within 0 to 1 */
    D.groups.forEach((g, i) => { g.values.forEach(v => vals.push(v)); const e = R0.means && R0.means[i] && R0.means[i].result && R0.means[i].result.effect; if (e && Array.isArray(e.ci)) { const c = e.ci.map(cut); ci.set(i, c); vals.push(c[0], c[1]); } });
    const fin = vals.filter(Number.isFinite); if (!fin.length) return '';
    const lo = Math.min(0, ...fin), hi = Math.max(...fin), span = (hi - lo) * 1.12 || 1, raw = span / 5, mag = Math.pow(10, Math.floor(Math.log10(raw))), step = (raw / mag <= 1 ? 1 : raw / mag <= 2 ? 2 : raw / mag <= 5 ? 5 : 10) * mag;
    const y0 = Math.floor(lo / step + 1e-9) * step, y1 = unitScale ? Math.min(1, Math.ceil((lo + span) / step - 1e-9) * step) : Math.ceil((lo + span) / step - 1e-9) * step, dec = step >= 1 ? 0 : Math.min(3, Math.ceil(-Math.log10(step)));
    const yv = v => Bm - (v - y0) / (y1 - y0) * (Bm - T);
    const cellAt = (f, b) => { const gi = D.groups.findIndex(g => g.lv[0] === f && g.lv[1] === b); return gi < 0 ? null : { gi, c: k.cell(f, b), ys: D.groups[gi].values.filter(Number.isFinite).map(yv).sort((p, q) => p - q), e: ci.get(gi) }; };
    const yAxis = (x, ticks) => { let t = ''; if (ticks) for (let v = y0; v <= y1 + step / 1e6; v += step) t += `<line x1="${x - 6}" x2="${x}" y1="${f1(yv(v))}" y2="${f1(yv(v))}" stroke="${INK}" stroke-width="1.5"/><text x="${x - 10}" y="${f1(yv(v) + 6)}" text-anchor="end" font-size="17" fill="${INK}">${v.toFixed(dec)}</text>`;
      return t + `<line x1="${x}" y1="${T - 6}" x2="${x}" y2="${Bm}" stroke="${INK}" stroke-width="1.5"/>`; };
    const xTick = (x, text, yy, bold) => `<line x1="${f1(x)}" x2="${f1(x)}" y1="${Bm}" y2="${Bm + 6}" stroke="${INK}" stroke-width="1.5"/><text x="${f1(x)}" y="${yy}" text-anchor="middle" font-size="17"${bold ? ' font-weight="600"' : ''} fill="${INK}">${esc(text)}</text>`;
    let s = `<text transform="translate(18 ${(T + Bm) / 2}) rotate(-90)" text-anchor="middle" font-size="17" fill="${INK}">${esc(yTitle)}</text>`;
    if (look === 'panels') {
      /* one graph per level of the first factor, the same y scale, the second factor's levels under each and the first factor's level below them */
      const nf = k.fl.length, gapP = 22, pw = (W - L - 10 - gapP * (nf - 1)) / nf;
      k.fl.forEach((f, i) => {
        const x0 = L + i * (pw + gapP), x1 = x0 + pw, slot = (pw - 12) / k.bl.length;
        s += yAxis(x0, i === 0) + `<line x1="${x0}" y1="${Bm}" x2="${f1(x1)}" y2="${Bm}" stroke="${INK}" stroke-width="1.5"/>`;
        if (nf > 1) s += `<text x="${f1(x0 - (i ? 18 : 52))}" y="${T - 4}" font-size="18" font-weight="700" fill="${INK}">${'ABCDEF'[i] || ''}</text>`;
        k.bl.forEach((b, j) => { const x = x0 + 10 + slot * (j + 0.45), q = cellAt(f, b); s += xTick(x + 4, b, Bm + 25, true).replace('font-size="17"', `font-size="${String(b).length > 6 ? 14 : 17}"`); if (!q) return;
          swarm(x, q.ys, 8).forEach(([px, py]) => { s += dot(px, py, COLOURS[0]); });
          if (q.e && q.c) s += bracket(x + 24, yv(q.c.mean), yv(q.e[0]), yv(q.e[1])); });
        s += `<text x="${f1((x0 + x1) / 2)}" y="${Bm + 52}" text-anchor="middle" font-size="17" fill="${INK}">${esc(f)}</text>`;
      });
      return `<svg viewBox="0 0 ${W} ${H + 24}" font-family="Inter,Lexend,sans-serif" role="img" aria-label="${esc(yTitle)}">${s}</svg>`;
    }
    /* 'side' and 'lines': the key's width from its longest name (17 px text, about 9.5 px a character), so the axes end before it */
    const keyW = Math.min(170, Math.max(30 + 9.5 * Math.max(...k.bl.map(b => String(b).length)), 14 + 10 * String(k.B).length)), Rt = W - keyW - 12;
    s += yAxis(L, true) + `<line x1="${L}" y1="${Bm}" x2="${Rt}" y2="${Bm}" stroke="${INK}" stroke-width="1.5"/>`;
    const nf = k.fl.length, nb = k.bl.length, slot = (Rt - L) / nf, xs = k.fl.map((_, i) => L + slot * (i + 0.5)), gap = Math.min(90, slot * 0.92 / Math.max(nb, 1));
    k.fl.forEach((f, i) => { s += xTick(xs[i], f, Bm + 25, true); });
    const dots = [], marks = [], lines = [];
    k.bl.forEach((b, j) => {
      const col = COLOURS[j % COLOURS.length], off = (j - (nb - 1) / 2) * gap, pts = [];
      k.fl.forEach((f, i) => {
        const q = cellAt(f, b); if (!q) return;
        const x = xs[i] + off - 8, mx = x + 24;
        swarm(x, q.ys, 8).forEach(([px, py]) => { dots.push(dot(px, py, col, look === 'lines' ? 0.45 : null)); });
        if (!q.c || !Number.isFinite(q.c.mean)) return;
        if (look === 'lines') { pts.push([mx, yv(q.c.mean)]); if (q.e) marks.push(bar(mx, yv(q.e[0]), yv(q.e[1]), 5)); marks.push(square(mx, yv(q.c.mean), col, 6)); }
        else if (q.e) marks.push(bracket(mx, yv(q.c.mean), yv(q.e[0]), yv(q.e[1])));
      });
      if (look === 'lines' && pts.length > 1) lines.push(`<polyline points="${pts.map(q => f1(q[0]) + ',' + f1(q[1])).join(' ')}" fill="none" stroke="${col}" stroke-width="2"/>`);
    });
    s += dots.join('') + lines.join('') + marks.join('');
    /* the key, outside the axes on the right, titled with the factor's name ("Diet"), as the x axis has no title (job figure-words, 6 Dec 2026) */
    s += `<text x="${Rt + 14}" y="${T + 2}" font-size="17" font-weight="600" fill="${INK}">${esc(k.B)}</text>`;
    k.bl.forEach((b, j) => { const ky = T + 24 + j * 26, c = COLOURS[j % COLOURS.length]; s += (look === 'lines' ? square(Rt + 22, ky, c, 6) : dot(Rt + 22, ky, c)) + `<text x="${Rt + 36}" y="${ky + 6}" font-size="17" fill="${INK}">${esc(b)}</text>`; });
    return `<svg viewBox="0 0 ${W} ${H}" font-family="Inter,Lexend,sans-serif" role="img" aria-label="${esc(yTitle)}">${s}</svg>`;
  }
  /* each way's name, its legend's middle and the plain reason the user reads where they choose it (every word through tr) */
  const LOOK_WORDS = {
    side: { label: '{b} side by side', reason: 'The {b} groups sit side by side within each {f} on one shared axis, so the difference {b} makes is read directly; every {one} is shown. The usual choice.',
      marks: 'Dots are single {many}; brackets beside the dots: mean and 95% CI.' },
    panels: { label: 'One graph per {f}', reason: 'One small graph for each {f}, all on the same scale: each is a simple picture of {b}. Comparing one {f} with another means looking across the graphs.',
      marks: 'Dots are single {many}; brackets beside the dots: mean and 95% CI.' },
    lines: { label: 'Means joined by lines', reason: 'Lines join the means of each {b} across the levels of {f}. Parallel lines suggest that the effect of {b} is similar in each {f}; lines that cross or move apart suggest that it differs from one {f} to another (an interaction).',
      marks: 'Dots are single {many}; squares are means with bars for the 95% CI; a line joins the means of each {b}.' },
  };
  const lookVars = (k, one, many) => ({ f: lowName(k.F), fs: lowName(k.F) + (/s$/.test(lowName(k.F)) ? '' : 's'), b: lowName(k.B), one, many });
  function legendOf(look, k, yTitle, nWords, many, tr) {
    look = lookOf(look); const v = lookVars(k, '', many);
    const by = look === 'panels' ? tr('{y} by {b}, one graph for each {f} ({list})', { y: yTitle, b: v.b, f: v.f, list: k.fl.map((f, i) => `${'ABCDEF'[i]}: ${f}`).join(', ') }) : tr('{y} by {f} and {b}', { y: yTitle, f: v.f, b: v.b });
    return by + ' (' + nWords + '). ' + tr(LOOK_WORDS[look].marks, v);
  }
  /* the Result page's choice (result.js): each way drawn small with its name and reason; the chosen one is kept in p.figures.twoLayout */
  function looks(p, kit) {
    const { tr, PL } = kit, R0 = p.result, D = R0.data, pr = R0.primary.result, k = facts(pr, D.groups, tr), s = PL().subj(p.plan.answers);
    /* a share of yes per holder: the previews on the share axis and title, as Figure 1 (drawn below; job report-routes, 6 Dec 2026) */
    const uw = R.unitWords(p, tr, s), yTitle = uw.share ? uw.yTitle : `${D.measure}${D.unitShort ? ` (${D.unitShort})` : ''}`, v = lookVars(k, s.one, uw.share ? uw.many : s.many);
    return { current: lookOf(p.figures && p.figures.twoLayout), list: LOOKS.map(id => ({ id, label: tr(LOOK_WORDS[id].label, { b: R.cap1(v.b), f: v.f }), reason: tr(LOOK_WORDS[id].reason, v), svg: plot(D, k, R0, yTitle, id, uw.share) })) };
  }
  function drawn(kit, D, k, R0, many, s, a, look, p) {
    /* a share of yes per holder (job dead-paths-e2, review round 1): "Share of flies that climbed", the axis 0 to 1, n in holders */
    const { el, tr } = kit, uw = p ? R.unitWords(p, tr, s) : { share: false }, yTitle = uw.share ? uw.yTitle : `${D.measure}${D.unitShort ? ` (${D.unitShort})` : ''}`;
    if (uw.share) many = uw.many;
    const svg = plot(D, k, R0, yTitle, look, uw.share);
    if (!svg) return el('div', { class: 'rfig' }, el('p', { class: 'qerr', text: R.figureWords('no-data', tr) }));
    const n = D.groups.map(g => g.values.length), lo = Math.min(...n), hi = Math.max(...n);
    const legend = legendOf(look, k, yTitle, lo === hi ? tr('n = {n} {many} in each group', { n: lo, many }) : tr('n = {lo} to {hi} {many} in each group', { lo, hi, many }), many, tr);
    return el('figure', { class: 'rfig' }, el('div', { class: 'svgbox', svg }), el('figcaption', {}, el('b', { text: tr('Figure 1.') + ' ' }), legend), kit.editLink());
  }

  /* ---------------- All the details ---------------- */
  function details(p, kit) {
    const { el, tr, PL, f, pTxt, kv } = kit, R0 = p.result, D = R0.data, pr = R0.primary.result, u = D.unitShort, dd = Math.min(decimalsCap(D), Math.max(1, D.decimals || 2));
    const k = facts(pr, D.groups, tr), du = PL().diffUnit(D.unit), x = pageNum(kit);
    const rows = [];
    for (const b of k.bl) for (const fl of k.fl) {
      const gi = D.groups.findIndex(g => g.lv[0] === fl && g.lv[1] === b), c = k.cell(fl, b), e = gi >= 0 && R0.means[gi] && R0.means[gi].result && R0.means[gi].result.effect;
      if (c) rows.push(el('tr', {}, el('td', { text: b }), el('td', { text: fl }), el('td', { text: String(c.n) }), el('td', { text: num(c.mean, dd) }), el('td', { text: num(c.sd, dd) }),
        el('td', { text: e && e.ci ? `${num(e.ci[0], dd)} ${tr('to')} ${num(e.ci[1], dd)}` : '' })));
    }
    const sw = (pr.checks || []).find(c => c.method === 'shapiro_wilk'), inf = (R0.robustness || []).find(r => r && r.test === 'influence');
    const data = [
      el('h3', { text: tr('Descriptives') }),
      el('table', { class: 'rtab' }, el('thead', {}, el('tr', {}, [k.B, k.F, tr('n'), tr('Mean ({u})', { u }), tr('SD ({u})', { u }), tr('95% CI of mean ({u})', { u })].map(R.noEmpty).map(t => el('th', { text: t })))), el('tbody', {}, rows)),
      el('h3', { text: tr('Assumption check') }),
      kv([sw ? [tr('Shapiro-Wilk'), Number.isFinite(sw.value) ? tr('Residuals: W = {w}, {p}', { w: num(sw.value, 2), p: pCheck(sw.p) }) : tr('Residuals: not run, too few values')] : null]),
      qq(kit, inf, tr), leverage(kit, inf, tr)];
    const t = pr.test || {}, name = k.termName;
    const anova = el('table', { class: 'rtab' }, el('thead', {}, el('tr', {}, [tr('Term'), tr('df'), tr('F'), tr('P'), tr('Partial ω² (95% CI)')].map(h => el('th', { text: h })))),
      el('tbody', {}, (t.rows || []).map(r => { const e = r.effectSize;
        return el('tr', {}, el('td', { text: name(r.term) }), el('td', { text: String(r.df) }), el('td', { text: num(r.F, 2) }), el('td', { text: pVal(r.p, r.shown) }),
          el('td', { text: e && Number.isFinite(e.estimate) ? `${num(e.estimate, 2)}${e.ci ? ` (${num(e.ci[0], 2)} ${tr('to')} ${num(e.ci[1], 2)})` : ''}` : '' })); }),
        el('tr', {}, el('td', { text: tr('Residual') }), el('td', { text: String(t.residualDf) }), el('td', {}), el('td', {}), el('td', {}))));
    const est = k.cons.map(c => { const at = c.at ? `, ${c.at.by}` : '', lab = k.log ? `${c.of[0]} / ${c.of[1]}${at}` : `${c.of[0]} ${MINUS} ${c.of[1]}${at} (${du})`;
      return [lab, `${num(c.estimate, k.log ? 2 : dd)}, 95% CI ${num(c.ci[0], k.log ? 2 : dd)} ${tr('to')} ${num(c.ci[1], k.log ? 2 : dd)}; t(${c.df}) = ${num(c.t, 2)}; ${R.P.bound(`P (Holm) = ${Number.isFinite(c.pHolm) && c.pHolm < 0.001 ? R.P.text(c.pHolm, c.pHolmShown || c.pHolm.toExponential(1)) : pVal(c.pHolm, c.pHolmShown)}`)}`]; });
    const test = [
      el('h3', { text: tr('Test') }),
      kv([[tr('Test'), k.anc ? tr('Two-way ANCOVA with {c} (Type III sums of squares, sum-to-zero coding){allow}, then {l} against {ctl} at the mean {c}, Holm-adjusted, two-sided', { c: lowName(k.cov), l: tr('each level of {f}', { f: lowName(k.F) }), ctl: k.ctl,
          allow: k.blk.length ? tr(', allowing for {b} (no interaction with {it} was assumed)', { b: k.blk.map(lowName).join(' ' + tr('and') + ' '), it: k.blk.length > 1 ? tr('them') : tr('it') }) : '' }) : k.log ? tr('Two-way ANOVA on log values (Type III sums of squares), then {l} against {c}, Holm-adjusted, two-sided', { l: tr('each level of {f}', { f: lowName(k.F) }), c: k.ctl })
          : tr('Two-way ANOVA (Type III sums of squares), then {l} against {c}, Holm-adjusted, two-sided', { l: tr('each level of {f}', { f: lowName(k.F) }), c: k.ctl })],
        k.K ? [tr('Allowed for'), tr('{k}, as a main effect; no block interaction is assumed', { k: k.K })] : null,
        [tr('Interaction'), `F(${(k.inter.df || []).join(', ')}) = ${f(k.inter.F, 2)}, ${pEq(k.inter.p, k.inter.shown)}`],
        t.alpha !== undefined ? [tr('Significance level'), String(t.alpha)] : null]),
      el('h3', { text: tr('Effects') }), anova,
      el('h3', { text: k.log ? tr('Ratios') : tr('Estimate') }), kv(est)];
    return { data, test };
  }
  /* the Q-Q plot of the residuals (the figure code's own, from the engine's residuals); nothing when it cannot be drawn */
  function qq(kit, inf, tr) {
    const { el } = kit, F = kit.root.TallyFigures;
    if (!inf || !inf.result || !F || !F.make) return null;
    if (!F.make.preset && kit.root.TALLY_FIGURE_PRESET) F.make.preset = kit.root.TALLY_FIGURE_PRESET;
    const r = F.make({ graph: 'qq' }, { influence: inf.result, xTitle: tr('Normal quantile'), yTitle: tr('Standardised residual') });
    return r && r.ok ? el('figure', { class: 'rfig' }, el('div', { class: 'svgbox', svg: r.svg }), el('figcaption', {}, el('b', { text: tr('Q-Q plot') + '. ' }), tr('Residuals of the two-way model against the normal quantiles.'))) : null;
  }

  /* the leverage plot (catalogue 1.10, job stats-g1-s3): standardised residual against leverage with Cook's distance contours, from the same influence rows as the Q-Q plot;
     the rows the engine flags carry their sheet row number; nothing is removed */
  function leverage(kit, inf, tr) {
    const { el } = kit, F = kit.root.TallyFigures;
    if (!inf || !inf.result || !inf.result.ok || !F || !F.make) return null;
    if (!F.make.preset && kit.root.TALLY_FIGURE_PRESET) F.make.preset = kit.root.TALLY_FIGURE_PRESET;
    const r = F.make({ graph: 'leverage', key: { show: false } }, { influence: inf.result, xTitle: tr('Leverage'), yTitle: tr('Standardised residual') });
    return r && r.ok ? el('figure', { class: 'rfig', 'data-fig': 'leverage' }, el('div', { class: 'svgbox', svg: r.svg }), el('figcaption', {}, el('b', { text: tr('Leverage plot') + '. ' }), tr("Standardised residual against leverage, n = {n}. Dashed lines: Cook's distance of 0.5 and 1. Values flagged as influential are labelled with their row in the datasheet; none is removed.", { n: inf.result.rows.length }))) : null;
  }

  /* ---------------- the report's words (report-writer.js) ---------------- */
  const gnames = c => { const m = c.measures[0], g = m && c.results[m.key] && c.results[m.key].input.groups[0]; return g && Array.isArray(g.fac) ? g.fac : []; };
  const report = {
    about: (tid, prim, groups, { tr }) => ({ rank: false, control: '', testThe: tr('the Holm-adjusted comparisons'), testName: tid === 'ancova2' ? tr('Two-way ANCOVA') : tid === 'logtwoway' ? tr('Two-way ANOVA on log values') : tr('Two-way ANOVA') }),
    /* the pairs of cells the engine compared (the first factor's level against its first, within a level of the second); none for a log analysis (ratios) or averaged ones */
    pairs(entry, names, { norm }) {
      const res = entry && entry.result;
      if (!res || !res.ok) return null;
      if (res.scale === 'log' || res.effect.report !== 'simple_effects') return [];
      return res.effect.contrasts.map(q => norm(q.of.map(l => names.indexOf(`${q.at.by} (${l})`)), q.estimate, q.ci, q.pHolm, names));
    },
    rankWay: () => undefined,
    overall: () => [],
    testRow(c, nP, { tr, rich, P }) {
      const n = gnames(c), f = lowName(n[0] || tr('first factor')), b = lowName(n[1] || tr('second factor'));
      const m0 = c.measures[0], g0 = (m0 && c.results[m0.key] && c.results[m0.key].input.groups[0]) || {}, blk = (Array.isArray(g0.blk) ? g0.blk : g0.blk ? [g0.blk] : []).map(lowName);
      const allow = blk.length ? tr(', with {b} as a main effect (no interaction with {it} was assumed)', { b: blk.join(' ' + tr('and') + ' '), it: blk.length > 1 ? tr('them') : tr('it') }) : '';
      if (c.test === 'ancova2') return rich("Groups were compared with a two-way ANCOVA of {f}, {b}, their interaction and {c} as a covariate{allow} (Type III sums of squares, sum-to-zero coding). Each level of {f} was compared with the first at the mean {c}, within each level of {b} when the interaction was significant, with Holm's adjustment of {P}. Equal slopes of {c} across groups were checked. Residuals were assumed to be normal with similar spread in every group.",
        { f, b, c: lowName(g0.cov ? String(g0.cov).replace(/\s*\([^)]*\)\s*$/, '') : tr('start value')), allow, P });
      if (allow) return rich("Groups were compared with a {test} of {f}, {b} and their interaction{allow} (Type III sums of squares). Each level of {f} was compared with the first, within each level of {b} when the interaction was significant, with Holm's adjustment of {P}. Residuals were assumed to be normal with similar spread in every group.",
        { test: c.test === 'logtwoway' ? tr('two-way ANOVA (on log-transformed values)') : tr('two-way ANOVA'), f, b, allow, P });
      return rich("Groups were compared with a {test} of {f}, {b} and their interaction (Type III sums of squares). Each level of {f} was compared with the first, within each level of {b} when the interaction was significant, with Holm's adjustment of {P}. Residuals were assumed to be normal with similar spread in every group.",
        { test: c.test === 'logtwoway' ? tr('two-way ANOVA (on log-transformed values)') : tr('two-way ANOVA'), f, b, P });
    },
    shapeRow: () => '',
    effectRows: () => [],
    checkName: () => null,
    checkShort: () => null,
    checkOverall: () => [],
    figure: () => ({ rank: false, welchPairs: false }),
    /* Figure 1 of the report: the Result page's interaction plot of each measure (plot above), side by side, lettered when more than one */
    draw(c, pageW, { tr }) {
      const ms = drawnMeasures(c.plan.measures, c.results);
      const svgs = ms.map(m => { const r = c.results[m.key], groups = r.input.groups;
        return plot({ groups }, facts(r.primary.result, groups, tr), { means: r.means }, m.unit ? `${m.name} (${m.unit})` : m.name, lookOf(c.figs && c.figs.two)); });
      if (!svgs.length || svgs.some(x => !x)) return { ok: false, reason: tr('no values') };
      /* the way chosen on the Result page (p.figures.twoLayout, report-page.js figSettings: figs.two); one graph per level is a little taller */
      const Hh = lookOf(c.figs && c.figs.two) === 'panels' ? H + 24 : H;
      const n = svgs.length, w = Math.min(pageW, n > 1 ? 90 * n : 120), h = Math.round(w * Hh / (W * n) * 10) / 10;
      const body = svgs.map((x, i) => x.replace('<svg viewBox', `<svg x="${i * W}" y="0" width="${W}" height="${Hh}" viewBox`)
        + (n > 1 ? `<text x="${i * W + 4}" y="18" font-size="18" font-weight="bold" fill="${INK}">${'ABCDEF'[i]}</text>` : '')).join('');
      return { ok: true, svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${w}mm" height="${h}mm" viewBox="0 0 ${W * n} ${Hh}" font-family="Inter,Lexend,sans-serif">${body}</svg>`, page: { w, h } };
    },
    /* what a "group" is: each combination of the two factors */
    names(c, { tr }) {
      const n = gnames(c), f = lowName(n[0] || tr('first factor')), b = lowName(n[1] || tr('second factor'));
      return { fOne: tr('combination of {f} and {b}', { f, b }), fMany: tr('combinations of {f} and {b}', { f, b }) };
    },
    section(id, c, kit) {
      const { tr, fixed, withUnit, dp, row, list, word } = kit, ms = c.measures, m = ms[0];
      if (!m || !c.results[m.key] || !c.results[m.key].primary || !c.results[m.key].primary.result || !c.results[m.key].primary.result.ok) return null;
      const res = ms.map(q => c.results[q.key]), pr = res[0].primary.result, groups = res[0].input.groups;
      const k = facts(pr, groups, tr), du = m.unit === '%' ? tr('percentage points') : m.unit || '', x = { num: (v, d) => (Number.isFinite(v) ? fixed(v, d) : ''), p: (p, shown) => pEqC(p, shown).replace(/\u00a0/g, ' ') };   /* the Result page's P words (pEq): below 0.001 the exact value in brackets */
      const nbsp = t => String(t).replace(/ /g, ' ');
      const cellOf = (r, f, b) => facts(r.primary.result, r.input.groups, tr).cell(f, b);
      if (id === 'results') {
        const lines = ms.map(q => { const r = c.results[q.key], kk = facts(r.primary.result, r.input.groups, tr);
          return say(kk, { measure: q.name, du: q.unit === '%' ? tr('percentage points') : q.unit || '', dd: dp(q), many: c.many, alpha: c.alpha }, x, tr, list).filter(Boolean).map(nbsp).join(' '); });
        const t1 = { columns: [k.B, k.F, ...ms.map(q => tr('{name}, mean (95% CI)', { name: withUnit(q) }))].slice(0, 2).concat(tr('n'), ms.map(q => tr('{name}, mean (95% CI)', { name: withUnit(q) }))), rows: [] };
        k.bl.forEach(b => k.fl.forEach(f => {
          const gi = groups.findIndex(g => g.lv[0] === f && g.lv[1] === b); if (gi < 0) return;
          t1.rows.push([b, f, String(groups[gi].values.length), ...ms.map(q => { const r = c.results[q.key], e = r.means[gi] && r.means[gi].result && r.means[gi].result.effect, cc = cellOf(r, f, b);
            return e && e.ci ? tr('{mean} ({lo} to {hi})', { mean: fixed(e.estimate, dp(q)), lo: fixed(e.ci[0], dp(q)), hi: fixed(e.ci[1], dp(q)) }) : cc ? fixed(cc.mean, dp(q)) : kit.NK(); })]);
        }));
        const rows = (pr.test.rows || []).map(r => [k.termName(r.term), String(r.df), fixed(r.F, 2), kit.fmtCell(r.p)]);
        const t2 = ms.length === 1 ? { columns: [k.log ? tr('Term (log scale)') : tr('Term'), tr('df'), tr('F'), tr('P')], rows: rows.concat([[tr('Residual'), String(pr.test.residualDf), '', '']]) } : null;
        return { id: 'results', heading: tr('Results'), tables: t2 ? [t1, t2] : [t1], paragraphs: [lines.join(' '), tr('How the test was chosen, the checks and the methods are in the supplementary information.')], screenOnly: [1] };
      }
      if (id === 'figure') {
        const fm = drawnMeasures(ms, c.results), who = c.who;
        const n = Math.min(...c.ns) === Math.max(...c.ns) ? tr('n = {n} {many} per combination', { n: c.ns[0], many: c.many }) : tr('n = {r} {many} per combination', { r: kit.range(c.ns), many: c.many });
        /* the words of the interaction plot (draw), as the Result page's legend has them */
        const lettered = fm.length > 1 ? list(fm.map((q, i) => tr('{name} ({L})', { name: q.name, L: 'ABCDEF'[i] }))) : (fm[0] || m).name;
        const look = lookOf((c.figs && c.figs.two) || (c.data && c.data.twoLook)), v = Object.assign(lookVars(k, '', c.many), { which: lettered, who, n });
        const by = look === 'panels' ? tr('{which} of {who} by {b}, one graph for each {f} ({list}) ({n}).', Object.assign({ list: k.fl.map((f, i) => `${'ABCDEF'[i]}: ${f}`).join(', ') }, v)) : tr('{which} of {who} by {f} and {b} ({n}).', v);
        return { label: tr('Figure 1.'), caption: by + ' ' + tr(LOOK_WORDS[look].marks, v) };
      }
      if (id === 'checks') {
        const sds = [], rowsNew = [];
        ms.forEach((q, i) => {
          const r = c.results[q.key], kk = facts(r.primary.result, r.input.groups, tr), s = [];
          kk.bl.forEach(b => kk.fl.forEach(f => { const cc = kk.cell(f, b); if (cc && Number.isFinite(cc.sd)) s.push([`${b} (${f})`, cc.sd]); }));
          const ratio = Math.max(...s.map(z => z[1])) / Math.min(...s.map(z => z[1])), unit = q.unit ? tr(' ({unit})', { unit: q.unit }) : '';
          const meaning = ratio < 1.25 ? tr('The spreads were similar across groups, as two-way ANOVA assumes')
            : ratio < 2 ? tr('The spreads differed a little, which two-way ANOVA tolerates when the groups are of similar size')
              : tr('The spreads differed between groups, which two-way ANOVA does not assume, so its P values and intervals are approximate');
          if (!Number.isFinite(ratio)) { sds.push(tr('The spread of {name} was not assessed: there were too few values in the groups to give a spread in each', { name: i ? q.name : q.name.toLowerCase() }) + '.'); return; }
          sds.push(tr('SD of {name}: {values}{unit}; largest over smallest {r}.', { name: i ? q.name : q.name.toLowerCase(), values: s.map(z => `${z[0]} ${fixed(z[1], 2)}`).join(', '), unit, r: fixed(ratio, 1) }) + (i === ms.length - 1 ? ' ' + meaning : ''));
        });
        rowsNew.push(row(tr('Spread'), sds.join(' ')));
        const cks = ms.map(q => { const r = c.results[q.key]; return checks(r.primary.result, { many: c.many }, x, tr, facts(r.primary.result, r.input.groups, tr)).map(z => ({ q, z })); });
        const norm = cks.flat().filter(z => z.z.label === tr('Normality of the residuals')).map(z => (ms.length > 1 ? z.q.name + ': ' : '') + z.z.text);
        if (norm.length) rowsNew.push(row(tr('Normality'), nbsp(norm.join('; ') + '.')));
        for (const label of [...new Set(cks.flat().filter(z => z.z.label !== tr('Normality of the residuals')).map(z => z.z.label))])
          rowsNew.push(row(label, nbsp(cks.flat().filter(z => z.z.label === label).map(z => (ms.length > 1 ? z.q.name + ': ' : '') + z.z.text).join('; ') + '.')));
        const n = pr.effect.contrasts.length;
        rowsNew.push(row(tr('Several comparisons'), n === 0 ? tr('No comparison was made') : n > 1 ? tr("{n} comparisons were made, so Holm's adjustment was applied to the P of each comparison; the P of the main effects and of the interaction is not adjusted", { n: cap1(word(n)) }) : tr('Only one comparison was made, so no adjustment was needed')));
        /* several in one holder (flies in vials): the holders' means, as the writer's own row says it (report-writer.js checksSection; job report-routes) */
        const indep = row(tr('Independence'), c.nest ? tr('The {inside} in one {one} are not independent of each other, so each {one} was averaged and counted once: the {one} is the unit', { inside: c.nest.many, one: c.one }) : c.alone ? tr('Each {one} was {kept} alone. No averaging was needed; the {one} is the unit', { one: c.one, kept: c.kept })
          : tr('Not known: how the {many} were housed was not entered. The analysis treats each {one} as one independent value; if they shared a container, the container should be the unit', { many: c.many, one: c.one }));
        return { id: 'checks', heading: tr('Assumption checks and what was found'), rows: [indep, ...rowsNew, row(tr('Missing values'), kit.missingLine(c))] };
      }
      if (id === 'robust') {
        const rows = ms.map(q => { const r = c.results[q.key], s = r.primary.result.sensitivity;
          return row(withUnit(q), !s || !s.id ? tr('None were run: the groups are of equal size and the analysis is on the original scale.') : s.id === 'type_2' ? tr('Type II sums of squares were run because the groups are of unequal size; the result is given with the checks of the group sizes.') : tr('The analysis was repeated on the original scale; the result is given with the checks.')); });
        return { id: 'robust', heading: tr('Extra checks, not planned in advance'), rows };
      }
      if (id === 'effect') {
        const rows = ms.map(q => { const r = c.results[q.key], kk = facts(r.primary.result, r.input.groups, tr), t = r.primary.result.test.rows || [];
          /* two-way ANCOVA: the adjusted differences with their 95% CIs (the engine gives no partial ω² for it) */
          if (kk.anc) return row(tr('Adjusted difference'), (ms.length > 1 ? q.name + ': ' : '') + kk.cons.map(z => `${z.of[0]} ${MINUS} ${z.of[1]}${z.at ? ' ' + tr('in {x}', { x: lowerLevel(z.at.by) }) : ''} ${fixed(z.estimate, dp(q))} (95% CI ${fixed(z.ci[0], dp(q))} ${tr('to')} ${fixed(z.ci[1], dp(q))})`).join('; '));
          const om = t.filter(z => z.effectSize && Number.isFinite(z.effectSize.estimate)).map(z => `${kk.termName(z.term)} ${fixed(z.effectSize.estimate, 2)}${z.effectSize.ci ? ` (95% CI ${fixed(z.effectSize.ci[0], 2)} to ${fixed(z.effectSize.ci[1], 2)})` : ''}`);
          return row(tr('Partial ω²'), (ms.length > 1 ? q.name + ': ' : '') + om.join('; ')); });
        return { id: 'effect', heading: tr('Effect sizes'), rows };
      }
      return null;
    },
  };
  const cap1 = t => (t ? t.charAt(0).toUpperCase() + t.slice(1) : t);
  /* the measures Figure 1 draws: those with a result, at most six (lettered A to F, as the report page's panel) */
  function drawnMeasures(measures, results) {
    return measures.filter(m => results[m.key] && results[m.key].primary && results[m.key].primary.result && results[m.key].primary.result.ok).slice(0, 6);
  }

    const planCount = (id, { alpha }, tr) => ({ level: tr('Significance level {a}, each factor and their interaction', { a: alpha }), comparisons: tr('Each factor and their interaction') });
R.register({ id: 'factors', tests: TESTS, names: NAMES, runsAs: RUNS_AS, fits, runs, view, details, looks, plans, named, planWords, planCompares, planCount, input, plannedAs, report, holderMeans: true });
})(typeof window !== 'undefined' ? window : globalThis);
