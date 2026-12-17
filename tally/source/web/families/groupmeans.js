// More tests of the means of groups (job stats-g3-s5, 10 Dec 2026; rows 3.18, 3.28 and 3.29 of docs/STATS-PROGRESS.md), each picked from the list.
//   brownforsythe        Brown and Forsythe's (1974) F* test of equal means of 3 or more groups whose spreads may differ (engine door brownforsythe);
//                        the Welch t-test of each pair, Holm-adjusted, beside it (the engine's own pairs)
//   trend_contrasts      orthogonal polynomial trend contrasts (linear, quadratic, cubic) across 3 or more ordered groups on the one-way model
//                        (engine door trend_contrasts, lm/emm.mjs): the groups' own names as the spacing when every name is a number, else equal
//                        spacing in the order of the groups, said with the result
//   tukey_nonadditivity  Tukey's (1949) one-degree-of-freedom test of non-additivity: one value in each combination of the group column and a
//                        second factor picked on the "You chose" page (designFactor2); engine door tukey_nonadditivity
// The hand-over (handover.js DOORS and tukeyFamily) gives one value per unit (rule 3). Numbers come only from the engine. The report is the
// family's own (reportDoc, families/registry.js). MIT License, Copyright (c) 2026 Daniel Brady.
(function (root) {
  'use strict';
  const R = root.TallyResultFamilies || (typeof module === 'object' && module.exports && typeof require === 'function' ? require('./registry.js') : null);
  if (!R) return;
  const T3 = { input: { kind: 'groups', groups: 3 }, extra: [], report: true };
  const TESTS = { brownforsythe: T3, trend_contrasts: T3, tukey_nonadditivity: { input: { kind: 'groups', groups: 3 }, extra: [], report: true } };
  const NAMES = { brownforsythe: 'Brown-Forsythe test of means', trend_contrasts: 'Polynomial trend contrasts', tukey_nonadditivity: "Tukey's test of non-additivity" };
  const NB = ' ', NUMERIC = /^\s*[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?\s*$/;
  const fin = v => typeof v === 'number' && Number.isFinite(v);
  const bare = s => String(s == null ? '' : s).replace(/\s*\([^)]*\)\s*$/, '').trim();
  /* four significant figures, a real minus sign */
  const sig = (v, k = 4) => { if (!fin(v)) return ''; if (v === 0) return '0'; const a = Math.abs(v); return (a >= 1e-4 && a < 1e15 ? String(Number(v.toPrecision(k))) : v.toPrecision(k)).replace(/-/g, '−'); };
  const dfTxt = v => (fin(v) && Math.abs(v - Math.round(v)) < 1e-9 ? String(Math.round(v)) : sig(v, 3));
  const joinNames = (xs, tr) => (xs.length < 2 ? xs.join('') : xs.slice(0, -1).join(', ') + ' ' + tr('and') + ' ' + xs[xs.length - 1]);
  const EQ = '\u00a0=\u00a0';
  const DEGREE = { linear: 'Linear', quadratic: 'Quadratic', cubic: 'Cubic', quartic: 'Quartic' };
  /* the engine's refusals, under codes the adapter words (engine-adapter.js) */
  const REASONS = {
    brownforsythe: { no_spread: 'bf_no_spread' },
    trend_contrasts: { too_few_groups: 'trend_too_few_groups', scores_repeat: 'trend_scores_repeat', no_residual_df: 'trend_no_residual', no_spread: 'trend_no_spread', bad_scores: 'trend_layout',
      group_empty: 'trend_layout', bad_group: 'trend_layout', input_refused: 'trend_layout', bad_max_degree: 'trend_layout' },
    tukey_nonadditivity: { table_too_small: 'tukey_too_small', no_row_effect: 'tukey_no_effect', no_column_effect: 'tukey_no_effect', no_residual: 'tukey_no_residual',
      bad_table: 'tukey_layout', table_missing: 'tukey_layout', table_too_large: 'tukey_layout' },
  };

  /* ---------------- the order of the groups and the spacing of a trend ---------------- */
  /* every group named by a number: those numbers, the groups in their order; else equal spacing in the order given */
  /* two names that are the same number ("1" and "1.0"): the first such pair, so a tie is said as a tie */
  function tieOf(names) {
    if (!names.every(n => NUMERIC.test(String(n)))) return null;
    for (let i = 0; i < names.length; i++) for (let j = i + 1; j < names.length; j++) if (Number(names[i]) === Number(names[j])) return { a: String(names[i]), b: String(names[j]) };
    return null;
  }
  function spacingOf(names) {
    const nums = names.every(n => NUMERIC.test(String(n))) ? names.map(Number) : null;
    if (!nums || new Set(nums).size !== nums.length) return { numeric: false, order: names.map((_, i) => i), scores: null };
    const order = names.map((_, i) => i).sort((a, b) => nums[a] - nums[b]);
    return { numeric: true, order, scores: order.map(i => nums[i]) };
  }

  /* ---------------- the engine ---------------- */
  async function runs(A, id, input, options, unit, call) {
    let primary;
    if (id === 'tukey_nonadditivity') primary = await call(A, id, { table: input.table });
    else if (id === 'trend_contrasts') {
      const sp = spacingOf(input.map(g => g.name)), gs = sp.order.map(i => ({ name: input[i].name, values: input[i].values.slice() }));
      primary = await call(A, id, gs, sp.scores ? { scores: sp.scores } : {});
    } else {
      /* Brown-Forsythe: each value's unit stated to the engine (holders, as Welch's ANOVA), a unit's rows averaged there when asked; no control, every pair: the plan's count */
      const gs = input.map(g => Object.assign({ name: g.name, values: g.values.slice() }, Array.isArray(g.holders) ? { holders: g.holders.slice() } : {}));
      primary = await call(A, id, gs, options && options.duplicates ? { duplicates: options.duplicates } : {});
    }
    primary = Object.assign(primary, { test: id });
    const q = primary.result, map = REASONS[id] || {};
    if (q && q.ok === false && map[q.reason]) primary.result = Object.assign({}, q, { reason: map[q.reason], engineReason: q.reason });
    return { primary, robustness: [], power: null, means: [] };
  }
  function fits(id, input) {
    if (id === 'tukey_nonadditivity') {
      if (!input || typeof input !== 'object' || !Array.isArray(input.groups) || !Array.isArray(input.table)) return 'test_not_in_adapter';
      return input.groups.length < 2 ? 'fewer_than_2_groups' : null;
    }
    if (!Array.isArray(input)) return 'test_not_in_adapter';
    return input.length < 2 ? 'fewer_than_2_groups' : input.length < 3 ? 'test_does_not_fit_the_groups' : null;
  }
  /* what the adapter's result keeps: each group's values (Tukey: each group's value in each level of the second factor) */
  function input(b) {
    const q = b.input;
    if (b.id !== 'tukey_nonadditivity') return { groups: q, missing: q.map(g => ({ name: g.name, count: 0 })) };
    /* each group keeps the second factor's level of each value (levels, never holders: they are not units), for the table of values in All the details */
    return { groups: q.groups.map((n, j) => ({ name: n, values: q.table.map(r => r[j]), levels: q.rows.slice() })), rows: q.rows.slice(), missing: q.groups.map(n => ({ name: n, count: 0 })) };
  }
  const plans = c => (c.factors === 'one' || !c.factors) && (!c.summary || c.summary === 'mean') && !c.slope && !c.start && !c.sexWithin && !c.log && !c.reps && !c.period && !c.mixed && !c.family;
  /* chosen from the list, never by the questions: the choice's own name passes plan.js's name check (as families/checks.js) */
  const named = (id, c) => [String((c && c.name) || '')];
  const nameOf = (id, tr) => (NAMES[id] ? tr(NAMES[id]) : '');
  const planWords = (id, o, tr) => nameOf(id, tr);
  const planCompares = () => ({ control: '', pairs: 1 });
  const planCount = (id, { alpha }, tr) => (id === 'trend_contrasts' ? { level: tr('Significance level {a}, each trend tested', { a: alpha }), comparisons: tr('The trends') }
    : { level: tr('Significance level {a}, one F test', { a: alpha }), comparisons: tr('The F test') });
  /* the second factor is chosen on the "You chose" page, and a choice that does not fit (a combination with repeats or with none) is marked there, beside its box */
  const asks = code => ['design_roles_missing', 'design_roles_repeat', 'tukey_cell_repeats', 'tukey_cell_missing'].includes(code);
  const ANALYSIS = { brownforsythe: 'brown_forsythe', trend_contrasts: 'trend_contrasts', tukey_nonadditivity: 'tukey_nonadditivity' };
  const plannedAs = (an, pr) => !!pr && pr.ok === true && !!an && pr.analysis === ANALYSIS[an.id];

  /* ---------------- the "You chose" page: Tukey's second factor ---------------- */
  const choiceOf = (W, id) => { try { const p = W.TallyProjects && W.TallyProjects.project(), f = p && p.plan && p.plan.answers && p.plan.answers.flow, Rs = W.TallyResult;
    return Object.assign({}, Rs && Rs.picksOf && id ? Rs.picksOf(p, id) : {}, (f && f.choice) || {}); } catch (e) { return {}; } };
  function screen(d, an, { tr, el, root: W }) {
    const id = an && an.id, live = d.rows.filter(r => !r.mark && r.value !== ''), k = d.order.length;
    const numeric = live.length > 0 && live.every(r => NUMERIC.test(r.value));
    if (id === 'trend_contrasts') {
      const sp = spacingOf(d.order);
      return { card: nameOf(id, tr), title: nameOf(id, tr), heads: [tr('Groups'), tr('Values')], cells: [String(k), String(live.length)],
        checks: [[k >= 3, tr('{k} groups, at least 3', { k })],
          [true, sp.numeric ? tr('Spacing: the group names as numbers ({list})', { list: sp.scores.map(v => sig(v, 6)).join(', ') })
            : tieOf(d.order) ? tr('Spacing: equal, in the order {list}; {a} and {b} are the same number', Object.assign({ list: d.order.join(', ') }, tieOf(d.order))) : tr('Spacing: equal, in the order {list}', { list: d.order.join(', ') })],
          [numeric, tr('Numeric values')]] };
    }
    if (id !== 'tukey_nonadditivity') return null;
    const c = choiceOf(W, id), names = ((d.sheet && d.sheet.cols) || []).filter(x => (x.cells || []).some(v => String(v == null ? '' : v).trim())).map(x => String(x.name == null ? '' : x.name).trim()).filter(n => n && n !== d.groupCol && n !== d.measureCol);   /* columns with data only */
    const chosen = names.includes(c.designFactor2);
    /* each combination of the two factors needs one unit's value: more than one, or none, is said in the check row of the second factor (as the hand-over refuses it) */
    let clash = '';
    if (chosen) {
      const col = d.sheet.cols.find(x => String(x.name == null ? '' : x.name).trim() === c.designFactor2), units = new Map();
      for (const r of live) { const lv = String(col.cells[r.row] == null ? '' : col.cells[r.row]).trim(); if (!lv) continue;
        const key = r.group + '\u0001' + lv; if (!units.has(key)) units.set(key, new Set()); units.get(key).add(r.id); }
      const levels = new Set([...units.keys()].map(q => q.split('\u0001')[1]));
      if ([...units.values()].some(u => u.size > 1)) clash = tr('A combination of {a} and {b} has more than one value; this test takes one, and a two-way ANOVA with the interaction tests it directly.', { a: d.groupCol, b: c.designFactor2 });
      else if (units.size < k * levels.size) clash = tr('A combination of {a} and {b} has no value; this test needs one in every combination.', { a: d.groupCol, b: c.designFactor2 });
    }
    /* a clash has its own row id, so the row that turns from "choose" to the clash is new to the page and is read out (result.js: alert) */
    const rowId = clash ? 'gm-chk-factor2-fit' : 'gm-chk-factor2', errId = chosen && !clash ? null : rowId;
    const more = save => el('div', { 'data-design': '1' }, el('p', {}, el('label', {}, el('span', { text: tr('Second factor') }), ' ',
      el('select', { 'aria-label': tr('Second factor'), 'data-field': 'designFactor2', 'aria-invalid': errId ? 'true' : null, 'aria-describedby': errId, onchange: e => save({ designFactor2: e.currentTarget.value || null }) },
        [el('option', { value: '', text: tr('Choose a column') })].concat(names.map(n => el('option', { value: n, text: n, selected: c.designFactor2 === n ? true : null })))))));
    return { card: nameOf(id, tr), title: nameOf(id, tr), heads: [tr('First factor'), tr('Levels'), tr('Values')], cells: [d.groupCol, String(k), String(live.length)], more,
      checks: [[k >= 2, tr('First factor: {c}, {k} levels', { c: d.groupCol, k })],
        [chosen && !clash, clash || (chosen ? tr('Second factor: {c}', { c: c.designFactor2 }) : tr('Second factor: choose its column')), rowId],
        [numeric, tr('Numeric values')]] };
  }

  /* ---------------- the facts of a result ---------------- */
  function read(p) {
    const Rs = p.result, D = Rs.data, H = (Rs.handover && Rs.handover.unit) || {};
    return facts(D, Rs.primary.result, Rs.primary.test, (Rs.planned && Rs.planned.alpha) || 0.05, H, D.groups || []);
  }
  function facts(D, pr, T, alpha, unit, groups) {
    const u = D.unitShort || '', g = (unit && unit.design) || {};
    return { D, pr, T, alpha, unit: unit || {}, u, ut: u ? (u === '%' ? '%' : NB + u) : '', g: groups, m: R.lowName(bare(D.measure || '')), x: bare(D.groupCol || g.trt || ''), f2: bare(g.factor2 || ''),
      n: unit && fin(unit.n) ? unit.n : groups.reduce((s, q) => s + q.values.length, 0), left: unit && fin(unit.leftMissing) ? unit.leftMissing : 0 };
  }
  const nRange = (gs, tr) => { const ns = gs.map(x => x.n !== undefined ? x.n : x.values.length), lo = Math.min(...ns), hi = Math.max(...ns); return lo === hi ? String(lo) : tr('{lo} to {hi}', { lo, hi }); };
  const isUp = (x, q) => q.estimate > 0;   /* unit-length coefficients rise with the score: a positive linear estimate is a rise */
  function spacingLine(x, tr) {
    const pr = x.pr, names = pr.groups.map(q => q.name);
    return pr.scoresGiven ? (pr.spacing === 'equal' ? tr('The groups were placed at their own values ({list}), which are equally spaced.', { list: pr.scores.map(v => sig(v, 6)).join(', ') })
      : tr('The groups were placed at their own values ({list}), which are unequally spaced; the contrasts use that spacing.', { list: pr.scores.map(v => sig(v, 6)).join(', ') }))
      : tieOf(names) ? tr('{a} and {b} are the same number, so the group names cannot be the spacing; the groups were taken as equally spaced, in the order {list}.', Object.assign({ list: names.join(', ') }, tieOf(names)))
        : tr('The group names are not numbers, so the groups were taken as equally spaced, in the order {list}.', { list: names.join(', ') });
  }
  /* what the engine reports beside the result: each caution in one plain sentence, for the page and the Report */
  function noteLines(x, tr) {
    const out = [], { pr, T } = x;
    if (T === 'trend_contrasts') {
      out.push(spacingLine(x, tr));
      if (pr.departure && fin(pr.departure.p) && pr.departure.p < x.alpha) out.push(tr('The groups also differed in a way the trends shown did not capture ({pp}).', { pp: R.P.eq(pr.departure.p, '', false) }));
    }
    if (T === 'brownforsythe') {
      const one = pr.groups.filter(q => q.n < 2).map(q => q.name);
      if (one.length) out.push(tr('{list} had fewer than 2 values and was left out of the test.', { list: joinNames(one, tr) }));
    }
    if (T === 'tukey_nonadditivity' && fin(pr.p) && pr.p < x.alpha) out.push(fin(pr.suggestedPower)
      ? tr('Raising the values to the power {p} would make the effects closer to adding up (1 is no change, 0 the log).', { p: sig(pr.suggestedPower, 2) })
      : tr('Some values are zero or below, so no power transformation is suggested.'));
    return out;
  }

  /* ---------------- the words: a plain sentence, then the scientific one ---------------- */
  function wordsOf(x, tr, P) {
    const { pr, T, m, alpha } = x;
    if (T === 'brownforsythe') {
      const t = pr.test, k = pr.groups.length, v = { m, k, d1: dfTxt(t.df[0]), d2: sig(t.df[1], 3), F: sig(t.value, 3), pp: P(t.p) };
      return [R.sciLine(t.p < alpha ? tr('The mean {m} differed among the {k} groups', v) : tr('The mean {m} did not differ significantly among the {k} groups', v), tr('(Brown-Forsythe F*({d1}, {d2})\u00a0=\u00a0{F}, {pp})', v))];
    }
    if (T === 'trend_contrasts') {
      const sigs = pr.contrasts.filter(q => q.p < alpha), lin = pr.contrasts[0], name = q => tr(DEGREE[q.name] || q.name).toLowerCase();
      const v = { m, x: R.lowName(x.x) || tr('the groups') };
      const lead = !sigs.length ? tr('The mean {m} showed no significant trend across the ordered groups', v)
        : lin.p < alpha ? (isUp(x, lin) ? tr('The mean {m} rose across the ordered groups', v) : tr('The mean {m} fell across the ordered groups', v)) + (sigs.length > 1 ? ' ' + tr('and the line curved') : '')
          : tr('The mean {m} followed a curve across the ordered groups', v);
      const sci = (sigs.length ? sigs : [lin]).map(q => tr('{d} contrast: {b}{ut}, t({df})\u00a0=\u00a0{t}, {pp}', { d: name(q), b: sig(q.estimate), ut: x.ut, df: dfTxt(q.df), t: sig(q.t, 3), pp: P(q.p) })).join('; ');
      return [R.sciLine(lead, '(' + sci + ')')];
    }
    const v = { m, a: x.x || tr('the first factor'), b: x.f2 || tr('the second factor'), d: dfTxt(pr.df[1]), F: sig(pr.F, 3), pp: P(pr.p) };
    return [R.sciLine(pr.p < alpha ? tr('The effects of {a} and {b} on {m} did not simply add up', v) : tr('The effects of {a} and {b} on {m} did not depart significantly from additivity', v),
      tr("(Tukey's one-degree-of-freedom test: F(1, {d})\u00a0=\u00a0{F}, {pp})", v))];
  }

  /* ---------------- the tables ---------------- */
  function tableOf(x, tr, f, dd) {
    const un = x.u ? ' (' + x.u + ')' : '', { pr, T } = x;
    if (T === 'brownforsythe') return { head: [tr('Group'), 'n', tr('Mean{u}', { u: un }), tr('SD{u}', { u: un })], rows: pr.groups.map(q => [q.name, String(q.n), f(q.mean, dd), q.sd === null ? '' : f(q.sd, dd)]) };
    if (T === 'trend_contrasts') return { head: [tr('Trend'), tr('Estimate{u}', { u: un }), tr('SE{u}', { u: un }), 't', 'P'],
      rows: pr.contrasts.map(q => [tr(DEGREE[q.name] || q.name), sig(q.estimate), sig(q.se), sig(q.t, 3), R.P.two(q.p, '', false)]) };
    const SRC = { rows: x.f2 || tr('Second factor'), columns: x.x || tr('First factor'), nonadditivity: tr('Non-additivity'), remainder: tr('Remainder') };
    const at = { columns: 0, rows: 1 }, tab = pr.table.slice().sort((a, b) => (at[a.source] ?? 2) - (at[b.source] ?? 2));   /* the order of the sentence: the group column, the second factor; then non-additivity, remainder */
    return { head: [tr('Source'), 'df', tr('Sum of squares'), 'F', 'P'], rows: tab.map(q => [SRC[q.source] || q.source, dfTxt(q.df), sig(q.ss), fin(q.F) ? sig(q.F, 3) : '', fin(q.p) ? R.P.two(q.p, '', false) : '']) };
  }
  /* each group's mean, in the order of the trend (All the details) */
  const trendGroups = (x, tr, f, dd) => { const un = x.u ? ' (' + x.u + ')' : '';
    return { head: [tr('Group'), tr('Score'), 'n', tr('Mean{u}', { u: un }), tr('SD{u}', { u: un })], rows: x.pr.groups.map((q, i) => [String(q.name), sig(x.pr.scores[i], 6), String(q.n), f(q.mean, dd), q.sd === null ? '' : f(q.sd, dd)]) }; };
  const tableEl = (el, t) => el('table', { class: 'rtab' }, el('thead', {}, el('tr', {}, t.head.map(h => el('th', { text: h })))), el('tbody', {}, t.rows.map(r => el('tr', {}, r.map((c, i) => el(i ? 'td' : 'th', { text: c }))))));

  /* ---------------- the figures ---------------- */
  const chartTheme = (kit, light) => { const C = kit.root.Charts, dark = !light && !!(kit.root.document && kit.root.document.documentElement.dataset.theme === 'dark'); return { C, th: C ? C.THEMES[dark ? 'dark' : 'light'] : null }; };
  const r1 = v => Math.round(v * 10) / 10;
  const yTitle = x => x.D.measure + (x.D.unitShort ? ' (' + x.D.unitShort + ')' : '');
  /* the groups of a trend in its order, for the dot plot */
  const ordered = x => (x.T === 'trend_contrasts' && x.pr && Array.isArray(x.pr.groups) ? x.pr.groups.map(q => x.g.find(g => String(g.name) === String(q.name))).filter(Boolean) : x.g);
  /* Tukey's diagnostic: each value's residual from the additive fit against that fit (drawing only, from the table the engine was given); a curve means non-additivity */
  function tukeyPoints(x) {
    const gs = x.g, r = gs.length ? gs[0].values.length : 0, c = gs.length;
    if (!r || !c) return [];
    const at = (i, j) => gs[j].values[i], rowM = Array.from({ length: r }, (_, i) => gs.reduce((s, g, j) => s + at(i, j), 0) / c), colM = gs.map(g => g.values.reduce((s, v) => s + v, 0) / r);
    const grand = rowM.reduce((s, v) => s + v, 0) / r, out = [];
    for (let i = 0; i < r; i++) for (let j = 0; j < c; j++) { const fit = rowM[i] + colM[j] - grand; out.push({ x: fit, y: at(i, j) - fit, tip: gs[j].name }); }
    return out;
  }
  function capOf(x, tr) {
    if (x.T === 'tukey_nonadditivity') return tr('Residual of each value from the additive fit of {a} and {b}, against that fit; a curved pattern means the effects do not add up. Each dot is one combination (n = {n} combinations).', { a: x.x, b: x.f2, n: x.g.length ? x.g.length * x.g[0].values.length : 0 });
    const s = x.T === 'trend_contrasts' ? ' ' + tr('The groups are in the order of the trend.') : '';
    return tr('{y} of each unit by group (n = {n} per group). Each dot is one unit.', { y: x.D.measure + (x.D.unitShort ? ' (' + x.D.unitShort + ')' : ''), n: nRange(ordered(x), tr) }) + s;
  }
  function figureOf(x, tr, C, th, w, h) {
    if (!C) return { error: tr('The figure code is not in this page.') };
    if (x.T === 'tukey_nonadditivity') {
      const pts = tukeyPoints(x); if (!pts.length) return null;
      const r = C.scatter(pts, th, w, h, { xTitle: tr('Additive fit') + (x.u ? ' (' + x.u + ')' : ''), yTitle: tr('Residual') + (x.u ? ' (' + x.u + ')' : ''), margin: { l: 64 } });
      const xs = pts.map(q => q.x), y0 = r.y(0), xa = r.x(Math.min(...xs)), xb = r.x(Math.max(...xs));
      return { svg: r.svg.replace(/<\/svg>\s*$/, `<line class="zero" x1="${r1(xa)}" x2="${r1(xb)}" y1="${r1(y0)}" y2="${r1(y0)}" stroke="${th.muted}" stroke-dasharray="3 3"/></svg>`), caption: capOf(x, tr) };
    }
    const r = C.dotPlot(ordered(x), th, w, h, { yTitle: yTitle(x), unit: x.D.unitShort || '', label: tr('Every value') });
    return { svg: r.svg, caption: capOf(x, tr) };
  }
  function figure(x, kit) {
    const { el, tr } = kit, { C, th } = chartTheme(kit), r = figureOf(x, tr, C, th, 420, 300);
    if (!r) return null;
    if (r.error) return el('div', { class: 'rfig' }, el('p', { class: 'later-note', text: r.error }));
    return el('figure', { class: 'rfig' }, el('div', { class: 'svgbox', svg: r.svg }), el('figcaption', {}, el('b', { text: tr('Figure 1.') + ' ' }), r.caption), kit.editLink());
  }

  /* ---------------- the Result page ---------------- */
  const minus = kit => (v, d) => kit.f(v, d).replace('-', '−');
  const ddOf = D => Math.min(R.decimalsCap(D), Math.max(1, D.decimals || 0));
  function view(p, kit) {
    const { el, tr } = kit, f = minus(kit), x = read(p), ck = noteLines(x, tr), eqP = q => R.P.eq(q, '', false);
    return { words: wordsOf(x, tr, eqP).map(w => R.P.main(w)), table: el('div', {}, tableEl(el, tableOf(x, tr, f, ddOf(x.D))), ck.length ? el('h3', { class: 'ckh', text: tr('Checks') }) : null, ck.length ? el('ul', { class: 'chk' }, ck.map(t => el('li', { text: t }))) : null), figure: figure(x, kit) };
  }
  /* how the data were analysed, in one line: the Test row of All the details and of the Report */
  function how(x, tr) {
    if (x.T === 'brownforsythe') return tr("Brown-Forsythe test of equal means, then Welch's t-test for each pair, Holm-adjusted, two-sided");
    if (x.T === 'trend_contrasts') return tr('Orthogonal polynomial contrasts of the group means on the one-way model, each two-sided and not adjusted');
    return tr("Tukey's one-degree-of-freedom test of non-additivity, one value in each combination");
  }
  function details(p, kit) {
    const { el, tr, trn, kv } = kit, f = minus(kit), x = read(p), { pr, T } = x, dd = ddOf(x.D), rows = [[tr('Test'), how(x, tr)]];
    let data = [el('h3', { text: tr('Descriptives') }), tableEl(el, tableOf(x, tr, f, dd))];
    if (T === 'brownforsythe') {
      rows.push([tr('Statistic'), 'F*(' + dfTxt(pr.test.df[0]) + ', ' + sig(pr.test.df[1], 4) + ')' + EQ + sig(pr.test.value, 4)], [tr('P value'), R.P.text(pr.test.p, '', false)]);
      const ps = pr.effect && Array.isArray(pr.effect.pairs) ? pr.effect.pairs.filter(q => !q.reason) : [], nm = i => pr.groups[i].name;
      if (ps.length) data = data.concat([el('h3', { text: tr("Each pair, Welch's t-test, Holm-adjusted") }), kv(ps.map(q => [tr('{b} minus {a}', { a: nm(q.of[1]), b: nm(q.of[0]) }) + (x.u ? ' (' + x.u + ')' : ''),
        tr('{d}, 95% CI {lo} to {hi}; P (Holm) {p}', { d: f(q.estimate, dd), lo: f(q.ci[0], dd), hi: f(q.ci[1], dd), p: R.P.two(q.pHolm, '', false) })]))]);
    } else if (T === 'trend_contrasts') {
      rows.push([tr('Overall'), 'F(' + dfTxt(pr.overall.df[0]) + ', ' + dfTxt(pr.overall.df[1]) + ')' + EQ + sig(pr.overall.F, 4) + ', ' + R.P.text(pr.overall.p, '', false)],
        [tr('Spacing'), spacingLine(x, tr)], [tr('Residual SD'), sig(pr.sigma) + x.ut + ' (' + dfTxt(pr.dfResidual) + ' df)']);
      if (pr.departure) rows.push([tr('Beyond the trends shown'), 'F(' + dfTxt(pr.departure.df[0]) + ', ' + dfTxt(pr.departure.df[1]) + ')' + EQ + sig(pr.departure.F, 4) + ', ' + R.P.text(pr.departure.p, '', false)]);
      data = data.concat([el('h3', { text: tr('Groups') }), tableEl(el, trendGroups(x, tr, f, dd)), el('h3', { text: tr('Coefficients') }),
        kv(pr.contrasts.map(q => [tr(DEGREE[q.name] || q.name), q.coefficients.map(v => sig(v, 3)).join(', ')]))]);
    } else {
      /* the values themselves, one in each combination (the analysis table is on the Result page already) */
      const gs = x.g, lv = gs.length && Array.isArray(gs[0].levels) ? gs[0].levels : null;
      if (lv) data = [el('h3', { text: tr('Values{u}', { u: x.u ? ' (' + x.u + ')' : '' }) }), tableEl(el, { head: [x.f2 || tr('Second factor')].concat(gs.map(g => String(g.name))),
        rows: lv.map((l, i) => [String(l)].concat(gs.map(g => (fin(g.values[i]) ? f(g.values[i], dd) : '')))) })];
      rows.push([tr('Statistic'), 'F(1, ' + dfTxt(pr.df[1]) + ')' + EQ + sig(pr.F, 4)], [tr('P value'), R.P.text(pr.p, '', false)], [tr('Table'), tr('{r} levels of {b} by {c} levels of {a}', { r: pr.rows, b: x.f2, c: pr.columns, a: x.x })]);
      if (fin(pr.suggestedPower)) rows.push([tr('Suggested power'), sig(pr.suggestedPower, 3)]);
    }
    rows.push([tr('Significance level'), String(x.alpha)]);
    const units = T === 'tukey_nonadditivity' ? trn(x.n, '1 combination', '{n} combinations') : trn(x.n, '1 unit', '{n} units');
    /* Tukey: the unit is the combination, and every row entered is one (the hand-over's unit.rows) */
    if (T === 'tukey_nonadditivity') return { data, test: [el('h3', { text: tr('Test') }), kv(rows)], analysed: units, unit: tr('Combination'),
      ...(fin(x.unit.rows) ? { entered: trn(x.unit.rows, '1 row', '{n} rows') } : {}) };
    return { data, test: [el('h3', { text: tr('Test') }), kv(rows)], analysed: units };
  }

  /* ---------------- the report (families/registry.js reportDoc) ---------------- */
  const italicP = s => String(s).split(/(\bP)(?=[\s ][=<>])/).map((t, i) => (i % 2 ? { text: t, italic: true } : t)).filter(t => t !== '');
  function ofReport(c, kit) {
    const m = c.measures[0], r = kit.R(c, m), pr = r.primary.result, groups = r.input.groups;
    const x = facts({ measure: m.name, unitShort: m.unit || '', decimals: m.decimals, groupCol: (r.unit && r.unit.design && r.unit.design.trt) || c.groupCol || '' }, pr, c.test, c.alpha || 0.05, r.unit || {}, groups);
    x.dd = Math.min(3, Math.max(1, kit.dp(m))); x.mm = m;
    return x;
  }
  const METHOD = {
    brownforsythe: tr => tr("Brown-Forsythe test of equal means, which allows the groups to differ in spread (Brown and Forsythe 1974), then Welch's t-test for each pair with Holm's adjustment"),
    trend_contrasts: (tr, x) => { const d = x ? x.pr.contrasts.map(q => tr(DEGREE[q.name] || q.name).toLowerCase()) : [], list = d.length > 1 ? d.slice(0, -1).join(', ') + ' ' + tr('and') + ' ' + d[d.length - 1] : d.join('');
      return tr('orthogonal polynomial contrasts ({list}) of the group means on the one-way model, each tested by t on the residual df', { list })
        + (x && x.pr.departure ? tr('; what the groups differ by beyond them, by the F test of the lack of fit of the polynomial in the score') : ''); },
    tukey_nonadditivity: tr => tr("Tukey's one-degree-of-freedom test of non-additivity (Tukey 1949)"),
  };
  const reportDoc = {
    results(c, kit) {
      const { tr } = kit, x = ofReport(c, kit), f = (v, d) => kit.fixed(v, d), t = tableOf(x, tr, f, x.dd), P = q => R.P.eq(q, '', false);
      const body = wordsOf(x, tr, P).concat(noteLines(x, tr), x.left ? [tr('{k} {many} were left out because a value was missing.', { k: x.left, many: c.many })] : []).join(' ');
      const tables = [{ columns: t.head, rows: t.rows }];
      if (x.T === 'brownforsythe') {
        const ps = x.pr.effect && Array.isArray(x.pr.effect.pairs) ? x.pr.effect.pairs.filter(q => !q.reason) : [], nm = i => x.pr.groups[i].name;
        const un = x.u ? ' (' + x.u + ')' : '';
        if (ps.length) tables.push({
          columns: [tr('Comparison'), tr('Difference{u}', { u: un }), tr('95% CI{u}', { u: un }), tr('P (Holm)')],
          rows: ps.map(q => [tr('{b} minus {a}', { a: nm(q.of[1]), b: nm(q.of[0]) }), f(q.estimate, x.dd), f(q.ci[0], x.dd) + ' ' + tr('to') + ' ' + f(q.ci[1], x.dd), R.P.two(q.pHolm, '', false)]),
        });
      }
      return { tables, paragraphs: [italicP(R.P.main(body)), tr('How the test was chosen, the checks and the methods are in the supplementary information.')], screenOnly: [1] };
    },
    methodsFirst(c, kit) {
      const { rich } = kit, x = ofReport(c, kit), list = x.g.map(q => q.name).join(', '), v = { n: x.n + x.left, who: c.who || c.many, k: x.g.length, x: x.x, list, m: x.mm.name, b: x.f2 };
      if (x.T === 'tukey_nonadditivity') return rich('{m} was measured once in each combination of {k} levels of {x} and the levels of {b}.', v);
      if (x.x) return rich('{n} {who} were studied in {k} groups of {x} ({list}). {m} was measured on each.', v);
      return rich('{n} {who} were studied in {k} groups ({list}). {m} was measured on each.', v);
    },
    usedSentence(c, kit) {
      const { tr } = kit, x = ofReport(c, kit), many = x.T === 'tukey_nonadditivity' ? tr('combinations') : c.many;
      return x.left ? tr('{used} of {all} {many} had a value and were used; the others are described in the supplementary information.', { used: x.n, all: x.n + x.left, many }) : tr('All {n} {many} had a value and were used.', { n: x.n, many });
    },
    figure(c, kit) { return { label: kit.tr('Figure 1.'), caption: capOf(ofReport(c, kit), kit.tr) }; },
    methodName(c, kit) { return (METHOD[c.test] || (t => nameOf(c.test, t)))(kit.tr, c.test === 'trend_contrasts' ? ofReport(c, kit) : null); },
    testRow(c, kit) { return how(ofReport(c, kit), kit.tr); },
    groupsUnit(c, kit) { const x = ofReport(c, kit); return x.T === 'tukey_nonadditivity' ? kit.tr('{r} levels of {b} by {k} levels of {a}; one value in each of the {n} combinations, the combination the unit.', { r: x.pr.rows, b: x.f2, k: x.pr.columns, a: x.x, n: x.n }) : null; },
    checkRows(c, kit) {
      const { tr, row } = kit, x = ofReport(c, kit), notes = noteLines(x, tr);
      const ind = x.T === 'tukey_nonadditivity' ? row(tr('Independence'), tr('{n} combinations, one value each, taken as independent of each other', { n: x.n }))
        : row(tr('Independence'), c.alone ? tr('Each {one} was {kept} alone; the {one} is the unit', { one: c.one, kept: c.kept }) : tr('Not known: how the {many} were housed was not entered. The analysis treats each {one} as one independent value', { many: c.many, one: c.one }));
      const shape = x.T === 'brownforsythe' ? tr('The test assumes each group is roughly normal; it does not assume the groups share the same spread')
        : x.T === 'trend_contrasts' ? tr('The contrasts assume each group is roughly normal, with equal spread in every group') : tr('The test assumes the errors are roughly normal with equal spread in every combination');
      return [ind, row(tr('Shape of the data'), shape)].concat(notes.length ? [row(tr('Notes'), notes.join(' '))] : []);
    },
    effectRows(c, kit) {
      const { tr, row } = kit, x = ofReport(c, kit), { pr, T } = x;
      if (T === 'brownforsythe') {
        const out = [row(tr('Brown-Forsythe F*'), tr('{F} on {d1} and {d2} df', { F: sig(pr.test.value), d1: dfTxt(pr.test.df[0]), d2: sig(pr.test.df[1], 3) }))];
        const ps = pr.effect && Array.isArray(pr.effect.pairs) ? pr.effect.pairs.filter(q => !q.reason) : [], nm = i => pr.groups[i].name, f = (v, d) => kit.fixed(v, d);
        for (const q of ps) out.push(row(tr('{b} minus {a}', { a: nm(q.of[1]), b: nm(q.of[0]) }), tr('{d}{ut}, 95% CI {lo} to {hi}{ut}; P (Holm) {p}', { d: f(q.estimate, x.dd), lo: f(q.ci[0], x.dd), hi: f(q.ci[1], x.dd), ut: x.ut, p: R.P.two(q.pHolm, '', false) })));
        return out;
      }
      if (T === 'trend_contrasts') return pr.contrasts.map(q => row(tr('{d} contrast', { d: tr(DEGREE[q.name] || q.name) }), tr('{b}{ut}, 95% CI {lo} to {hi}{ut}; on the group means with coefficients of length 1', { b: sig(q.estimate), lo: sig(q.lower), hi: sig(q.upper), ut: x.ut })));
      return [row(tr('Non-additivity'), tr('Sum of squares {s} of {t} left after both factors', { s: sig(pr.table[2].ss), t: sig(pr.table[2].ss + pr.table[3].ss) }))];
    },
    draw(inp, pageW, kit) {
      const { tr } = kit, m = inp.plan.measures[0], r = m && inp.results[m.key], pr = r && r.primary && r.primary.result;
      if (!pr || !pr.ok) return { ok: false, none: true, reason: tr('no figure is drawn for this test') };
      const x = facts({ measure: m.name, unitShort: m.unit || '', decimals: 2, groupCol: (r.unit && r.unit.design && r.unit.design.trt) || '' }, pr, r.primary.test, 0.05, r.unit || {}, r.input.groups);
      const { C, th } = chartTheme(kit, true), w = Math.min(pageW, 120), h = Math.round(w * 300 / 420 * 10) / 10, fg = figureOf(x, tr, C, th, 420, 300);
      if (!fg || fg.error) return { ok: false, none: true, reason: tr('no figure is drawn for this test') };
      return { ok: true, svg: fg.svg.replace('<svg ', `<svg width="${w}mm" height="${h}mm" `).replace(/ width="420" height="300"/, ''), page: { w, h } };
    },
  };

  R.register({ id: 'groupmeans', tests: TESTS, names: NAMES, fits, runs, view, details, input, plans, named, planWords, planCompares, planCount, plannedAs, asks, screen, reportDoc, noteLines, spacingOf, listOnly: true });
})(typeof window !== 'undefined' ? window : globalThis);
