// The block designs (job stats-g3-s1, 10 Dec 2026; rows 3.6 to 3.9 of docs/STATS-PROGRESS.md): treatments laid out in blocks, rows and columns, or
// whole plots and subplots, the plot (one cell of the design) the unit.
//   rcbd          randomised block ANOVA: the treatment F test after the blocks; blocks fixed (the block F too) or random (the treatment means
//                 with their intervals, the variance between blocks), engine door rcbd (lm/wrappers.mjs)
//   latin_square  Latin square ANOVA: the treatment F test after the rows and the columns, fixed or random, engine door latin_square
//   split_plot    split-plot ANOVA: the whole-plot factor tested against the whole-plot error (block x whole-plot factor), the subplot factor and the
//                 interaction against the subplot error, the means of each factor with intervals from the error strata, engine door split_plot
//   strip_plot    strip-plot ANOVA: each factor against its own strip error, the interaction against the plot error, engine door strip_plot
// The group column of the sheet is the treatment (the whole-plot factor of a split plot, the horizontal factor of a strip plot). The other parts are
// columns picked on the "You chose" page (screen more), kept on the plan's choice by name (designBlock, designRow, designCol, designFactor2,
// designRandom); the hand-over (handover.js designFamily) reads them. Numbers come only from the engine. MIT License, Copyright (c) 2026 Daniel Brady.
(function (root) {
  'use strict';
  const R = root.TallyResultFamilies || (typeof module === 'object' && module.exports && typeof require === 'function' ? require('./registry.js') : null);
  if (!R) return;
  const T3 = { input: { kind: 'groups', groups: 3 }, extra: [], report: true };
  const TESTS = { rcbd: T3, latin_square: T3, split_plot: T3, strip_plot: T3 };
  const NAMES = { rcbd: 'Randomised block ANOVA', latin_square: 'Latin square ANOVA', split_plot: 'Split-plot ANOVA', strip_plot: 'Strip-plot ANOVA' };
  /* the parts each design asks for on the "You chose" page: [choice key, label] (the treatment is the sheet's group column) */
  const ROLES = { rcbd: [['designBlock', 'Block']], latin_square: [['designRow', 'Row'], ['designCol', 'Column']],
    split_plot: [['designBlock', 'Block'], ['designFactor2', 'Subplot factor']], strip_plot: [['designBlock', 'Block'], ['designFactor2', 'Vertical factor']] };
  const FIRST = { rcbd: 'Treatment', latin_square: 'Treatment', split_plot: 'Whole-plot factor', strip_plot: 'Horizontal factor' };
  const RANDOM = new Set(['rcbd', 'latin_square']);
  const MIN_K = { rcbd: 2, latin_square: 3, split_plot: 2, strip_plot: 2 };
  const NB = ' ';
  const fin = v => typeof v === 'number' && Number.isFinite(v);
  const eqP = p => R.P.eq(p, '', false);
  const bare = s => String(s || '').replace(/\s*\([^)]*\)\s*$/, '').trim();
  const NUMERIC = /^\s*[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?\s*$/;
  /* the engine's refusals of a design, under codes of their own (engine-adapter.js words them) */
  const REASONS = { unbalanced: 'design_unbalanced', missing_plot: 'design_unbalanced', repeated_units: 'design_repeated', repeated_plots: 'design_repeated',
    unit_contradicts_error: 'design_unit', input_refused: 'design_layout', bad_input: 'design_layout' };

  /* ---------------- the engine ---------------- */
  async function runs(A, id, input, options, unit, call) {
    const primary = Object.assign(await call(A, id, input.data, options || {}), { test: id });
    const pr = primary.result;
    if (pr && pr.ok === false && REASONS[pr.reason]) primary.result = Object.assign({}, pr, { reason: REASONS[pr.reason], engineReason: pr.reason });
    return { primary, robustness: [], power: null, means: [] };
  }
  const fits = (id, input) => {
    if (!input || typeof input !== 'object' || !Array.isArray(input.groups) || !input.data) return 'test_not_in_adapter';
    return input.groups.length < 2 ? 'fewer_than_2_groups' : input.groups.length < MIN_K[id] ? 'test_does_not_fit_the_groups' : null;
  };
  /* what the adapter's result keeps: each treatment's values with the plot of each, so the Result page draws one value per plot */
  function input(b) {
    const q = b.input;
    const two = Array.isArray(q.block) && Array.isArray(q.f2);   /* split and strip plots: each value's block and second factor, for the figure */
    return { groups: q.groups.map(n => { const at = q.trt.map((g, i) => (g === n ? i : -1)).filter(i => i >= 0);
      return Object.assign({ name: n, values: at.map(i => q.y[i]), holders: at.map(i => q.plots[i]) }, two ? { blocks: at.map(i => String(q.block[i])), f2: at.map(i => String(q.f2[i])) } : {}); }),
      missing: q.groups.map(n => ({ name: n, count: 0 })) };
  }
  const plans = c => (c.factors === 'one' || !c.factors) && (!c.summary || c.summary === 'mean') && !c.slope && !c.start && !c.sexWithin && !c.log && !c.reps && !c.period && !c.mixed && !c.family;
  /* chosen from the list, never by the questions: the choice's own name passes plan.js's name check (as families/checks.js) */
  const named = (id, c) => [String((c && c.name) || '')];
  const nameOf = (id, tr) => (NAMES[id] ? tr(NAMES[id]) : '');
  const planWords = (id, o, tr) => nameOf(id, tr);
  const planCompares = () => ({ control: '', pairs: 1 });
  const planCount = (id, { alpha }, tr) => (id === 'split_plot' || id === 'strip_plot'
    ? { level: tr('Significance level {a}, an F test for each factor and their interaction', { a: alpha }), comparisons: tr('The F tests') }
    : { level: tr('Significance level {a}, one F test of the treatments', { a: alpha }), comparisons: tr('The F test') });
  const asks = code => code === 'design_roles_missing' || code === 'design_roles_repeat';
  /* the engine's own record against the plan: the design's own door */
  const plannedAs = (an, pr) => !!pr && pr.ok === true && !!an && pr.analysis === an.id;

  /* ---------------- the "You chose" page: the parts of the design, picked from the sheet's columns ---------------- */
  /* the plan's choice, and the parts picked with no plan's choice to keep them (result.js picksOf, job stats-g3-s2) */
  const choiceOf = (W, id) => { try { const p = W.TallyProjects && W.TallyProjects.project(), f = p && p.plan && p.plan.answers && p.plan.answers.flow, R = W.TallyResult;
    return Object.assign({}, R && R.picksOf && id ? R.picksOf(p, id) : {}, (f && f.choice) || {}); }   /* the plan's choice wins (fix round 1) */ catch (e) { return {}; } };
  function screen(d, an, { tr, el, root: W }) {
    const id = an && an.id, live = d.rows.filter(r => !r.mark && r.value !== ''), c = choiceOf(W, id), k = d.order.length;
    const names = ((d.sheet && d.sheet.cols) || []).map(x => String(x.name == null ? '' : x.name).trim()).filter(n => n && n !== d.groupCol && n !== d.measureCol);
    /* a box not yet chosen, or one column given to two parts, is marked invalid and names its failing check row (UI and code review, fix round 1) */
    const bad = key => !names.includes(c[key]) ? 'dz-chk-' + key : allChosen && !distinct ? 'dz-chk-distinct' : null;
    const pick = (save, key, label) => el('label', {}, el('span', { text: tr(label) }), ' ',
      el('select', { 'aria-label': tr(label), 'data-field': key, 'aria-invalid': bad(key) ? 'true' : null, 'aria-describedby': bad(key), onchange: e => save({ [key]: e.currentTarget.value || null }) },
        [el('option', { value: '', text: tr('Choose a column') })].concat(names.map(n => el('option', { value: n, text: n, selected: c[key] === n ? true : null })))));
    /* "Treat blocks as": what the box sets, not a second "Block" (UI review, fix round 1) */
    const rl = id === 'rcbd' ? tr('Treat blocks as') : tr('Treat rows and columns as');
    /* this test's own setting only, never one another test saved on the plan's choice (job stats-g3-s4 decision c; as handover.js designFamily) */
    const own = c.designRandom === true && (c.designRandomOf === undefined || c.designRandomOf === id);
    const rnd = save => el('label', {}, el('span', { text: rl }), ' ',
      el('select', { 'aria-label': rl, 'data-field': 'designRandom', onchange: e => save({ designRandom: e.currentTarget.value === 'random', designRandomOf: id }) },
        el('option', { value: 'fixed', text: tr('Fixed'), selected: own ? null : true }), el('option', { value: 'random', text: tr('Random'), selected: own ? true : null })));
    const roles = ROLES[id] || [], chosen = roles.map(([key]) => names.includes(c[key])), distinct = new Set(roles.map(([key]) => c[key])).size === roles.length, allChosen = chosen.every(Boolean);
    /* one box per line */
    const more = save => el('div', { 'data-design': '1' }, ...roles.map(([key, label]) => el('p', {}, pick(save, key, label))), RANDOM.has(id) ? el('p', {}, rnd(save)) : null);
    return { card: nameOf(id, tr), title: nameOf(id, tr), heads: [tr(FIRST[id] || 'Treatment'), tr('Levels'), tr('Values')], cells: [d.groupCol, String(k), String(live.length)], more,
      checks: [[k >= (MIN_K[id] || 2), tr('{f}: {c}, {k} levels', { f: tr(FIRST[id] || 'Treatment'), c: d.groupCol, k })]]
        .concat(roles.map(([key, label], i) => [chosen[i], chosen[i] ? tr('{r}: {c}', { r: tr(label), c: c[key] }) : tr('{r}: choose its column', { r: tr(label) }), 'dz-chk-' + key]))
        /* said only once every part is chosen: before that it is a cross for nothing done wrong (UI review, fix round 1) */
        .concat(roles.length > 1 && allChosen ? [[distinct, tr('A different column for each part'), 'dz-chk-distinct']] : [])
        .concat([[live.length > 0 && live.every(r => NUMERIC.test(r.value)), tr('Numeric values')]]) };
  }

  /* ---------------- the facts of a result ---------------- */
  function read(p, kit) {
    const Rs = p.result, D = Rs.data, H = (Rs.handover && Rs.handover.unit) || {};
    return facts(D, Rs.primary.result, Rs.primary.test, (Rs.planned && Rs.planned.alpha) || 0.05, kit.PL().subj(p.plan.answers), H, D.groups || []);
  }
  function facts(D, pr, T, alpha, s, unit, groups) {
    const g = (unit && unit.design) || {}, u = D.unitShort || '';
    const nm = k => bare(g[k]) || '';
    return { D, pr, T, alpha, s, unit: unit || {}, u, ut: u ? (u === '%' ? '%' : NB + u) : '', g: groups, names: { trt: nm('trt'), block: nm('block'), row: nm('row'), col: nm('col'), f2: nm('factor2') },
      random: pr && pr.random === true, plots: unit && fin(unit.n) ? unit.n : pr && pr.n, rows: unit && fin(unit.rows) ? unit.rows : pr && pr.n, dd: Math.min(R.decimalsCap(D), Math.max(1, D.decimals || 0)),
      strata: strata(T, unit, groups) };
  }
  /* n in each stratum (science review, fix round 1): r blocks, a levels of the first factor, b of the second; whole plots r x a and subplots
     r x a x b (split plot), strips r x a and r x b and plots r x a x b (strip plot); null when the hand-over gave no counts */
  function strata(T, unit, groups) {
    const c = unit && unit.counts;
    if (!c || (T !== 'split_plot' && T !== 'strip_plot') || !fin(c.block) || !fin(c.factor2)) return null;
    const r = c.block, a = fin(c.trt) ? c.trt : (groups || []).length, b = c.factor2;
    return { r, a, b, whole: r * a, sub: r * a * b, hs: r * a, vs: r * b };
  }
  /* a mean square to 4 significant figures (UI review, fix round 1); at least the whole number */
  const sig4 = (v, f) => (fin(v) ? f(v, v === 0 ? 0 : Math.max(0, 3 - Math.floor(Math.log10(Math.abs(v))))) : '');
  const dfTxt = (v, f) => (fin(v) && Math.abs(v - Math.round(v)) < 1e-6 ? String(Math.round(v)) : f(v, 2));
  const lowF = s => R.lowName(s);
  /* the F tests of a result, each { key, name, df, ddf, F, p, error } in the order of the table; errors as rows of their own */
  function tests(x, tr) {
    const { pr, T, names: n } = x;
    if (T === 'rcbd' || T === 'latin_square') {
      const t = pr.trt, ddf = fin(t.ddf) ? t.ddf : pr.dfResidual;
      const out = [{ key: 'trt', name: n.trt, df: t.df, ddf, ms: t.ms, F: t.F, p: t.p }];
      /* fixed blocks, rows and columns: their mean square only, no F or P (as the split- and strip-plot tables; science review, fix round 1) */
      if (!x.random && T === 'rcbd') out.push({ key: 'block', name: n.block, df: pr.block.df, ms: pr.block.ms, error: true });
      if (!x.random && T === 'latin_square') out.push({ key: 'row', name: n.row, df: pr.row.df, ms: pr.row.ms, error: true }, { key: 'col', name: n.col, df: pr.col.df, ms: pr.col.ms, error: true });
      out.push({ key: 'resid', name: tr('Residual'), df: pr.dfResidual, ms: pr.mse, error: true });
      return out;
    }
    const by = k => (pr.table || []).find(r => r.source === k) || null;
    const ab = tr('{a} × {b}', { a: n.trt, b: n.f2 });
    const errName = {
      split_plot: { 'Error(a)': tr('Whole-plot error ({b} × {a})', { a: n.trt, b: n.block }), 'Error(b)': tr('Subplot error') },
      strip_plot: { 'Error(a)': tr('Error ({b} × {a})', { a: n.trt, b: n.block }), 'Error(b)': tr('Error ({b} × {a})', { a: n.f2, b: n.block }), 'Error(c)': tr('Plot error') } }[T];
    const ddfOf = r => { const e = r && r.error ? by(r.error) : null; return e ? e.df : NaN; };
    const order = T === 'split_plot' ? ['block', 'A', 'Error(a)', 'B', 'A:B', 'Error(b)'] : ['block', 'A', 'Error(a)', 'B', 'Error(b)', 'A:B', 'Error(c)'];
    return order.map(k => by(k)).filter(Boolean).map(r => r.source === 'block' ? { key: 'block', name: n.block, df: r.df, ms: r.ms, error: true }
      : /^Error/.test(r.source) ? { key: r.source, name: errName[r.source], df: r.df, ms: r.ms, error: true }
        : { key: r.source, name: r.source === 'A' ? n.trt : r.source === 'B' ? n.f2 : ab, df: r.df, ddf: ddfOf(r), ms: r.ms, F: r.F, p: r.p, errorName: errName[r.error] });
  }

  /* what the engine reports beside the result (lesson c of job stats-g2-s1): each caution in a sentence for the page and the Report */
  function noteLines(x, tr) {
    const { pr } = x, out = [];
    for (const w of Array.isArray(pr.warnings) ? pr.warnings : []) {
      const code = w && typeof w === 'object' ? w.code : String(w);
      if (code === 'averaged_repeated_units' || code === 'averaged_repeated_plots') out.push(tr('Some plots had more than one value; the values of each plot were averaged first, so n is the number of plots ({n}).', { n: x.plots }));
      else if (code === 'sed_df_not_computable') out.push(tr('Every error mean square is 0, so some standard errors of differences have no degrees of freedom.'));
      /* any other caution in one plain sentence: the engine's own message names its option and column codes, which the form cannot act on */
      else if (code) out.push(tr('The analysis flagged the layout of the design; check the column chosen for each part.'));
    }
    if (pr.negativeComponent === true) out.push(tr('A variance component was estimated below zero. The analysis by error strata keeps it, where a mixed model would set it to zero, so the intervals of the means may differ from such a fit.'));
    if (x.random || x.T === 'split_plot') out.push(tr('The intervals of the means combine the error strata, with Satterthwaite degrees of freedom.'));
    return [...new Set(out)];
  }

  /* ---------------- the words, one sentence for each F test ---------------- */
  function wordsOf(x, tr, f, P) {
    const m = R.lowName(x.D.measure), ts = tests(x, tr).filter(t => !t.error && t.key !== 'block' && t.key !== 'row' && t.key !== 'col');
    return ts.map(t => {
      const sg = t.p < x.alpha, v = { m, f: lowF(t.name), a: lowF(x.names.trt), b: lowF(x.names.f2), d1: dfTxt(t.df, f), d2: dfTxt(t.ddf, f), F: f(t.F, 2), pp: P(t.p) };
      const lead = t.key === 'A:B' ? (sg ? tr('The effect of {b} on {m} depended on {a}', v) : tr('There was no significant interaction between {a} and {b} in their effect on the mean of {m}', v))
        : sg ? tr('The mean of {m} differed between the levels of {f}', v) : tr('The mean of {m} did not differ significantly between the levels of {f}', v);
      return R.sciLine(lead, t.key === 'A:B' ? tr('({a} × {b} interaction: F({d1}, {d2}) = {F}, {pp})', v) : tr('(F({d1}, {d2}) = {F}, {pp})', v));
    });
  }

  /* ---------------- the table: the analysis of variance ---------------- */
  function tableOf(x, tr, f) {
    return { head: [tr('Source'), tr('df'), tr('Mean square'), tr('F'), tr('P')],
      rows: tests(x, tr).map(t => [t.name, dfTxt(t.df, f), sig4(t.ms, f), t.error ? '' : f(t.F, 2), t.error ? '' : R.P.two(t.p, '', false)]) };
  }
  /* the source names may wrap: kept on one line, the split-plot table ran under the figure at 1366 wide (fix round 1, DECISIONS) */
  const tableEl = (el, t) => el('table', { class: 'rtab' }, el('thead', {}, el('tr', {}, t.head.map(h => el('th', { text: h })))), el('tbody', {}, t.rows.map(r => el('tr', {}, r.map((c, i) => el(i ? 'td' : 'th', { text: c }))))));
  /* the means with their intervals (random blocks, rows and columns; the split plot), or the plain means (strip plot) */
  function meansOf(x, tr, f) {
    const { pr, T, dd, ut } = x, ci = r => tr('{m}{ut} (95% CI {lo} to {hi}{ut})', { m: f(r.estimate, dd), lo: f(r.lower, dd), hi: f(r.upper, dd), ut });
    if (x.random) return (pr.means || []).map(r => [String(r.level), ci(r)]);
    if (T === 'split_plot') return [['whole', x.names.trt], ['sub', x.names.f2]].flatMap(([k, nm]) => ((pr.means && pr.means[k]) || []).map(r => [nm + ': ' + String(r.level), ci(r)]));
    if (T === 'strip_plot') return [['horizontal', x.names.trt], ['vertical', x.names.f2]].flatMap(([k, nm]) => ((pr.means && pr.means[k]) || []).map(r => [nm + ': ' + String(r[k]), f(r.mean, dd) + ut]));
    return [];
  }

  /* ---------------- the figure: one value per plot, by treatment, n in the legend ---------------- */
  /* split and strip plots (science review, fix round 1): two panels on one axis, the first factor by its whole plots (split) or strips (strip),
     each dot the mean of one, n = r per level; the second factor by its subplots (split, n = r x a) or strips (strip, n = r). The means of each
     whole plot or strip are the engine's own (unitRows), never worked out here */
  const range = (ns, tr) => { const lo = Math.min(...ns), hi = Math.max(...ns); return lo === hi ? String(lo) : tr('{lo} to {hi}', { lo, hi }); };
  const SEP = ' · ';   /* handover.js designFamily joins the parts of a plot so: block, treatment, second factor */
  function panelsOf(x, groups, A) {
    if ((x.T !== 'split_plot' && x.T !== 'strip_plot') || !A || typeof A.unitRows !== 'function' || !groups.every(g => Array.isArray(g.holders))) return null;
    /* each value's block and second factor as the hand-over gave them apart; a result saved before has only the plot's name, read when it parts cleanly */
    const given = groups.every(g => Array.isArray(g.blocks) && Array.isArray(g.f2) && g.blocks.length === g.values.length && g.f2.length === g.values.length);
    const parts = given ? groups.map(g => g.values.map((v, j) => [g.blocks[j], null, g.f2[j]])) : groups.map(g => g.holders.map(h => String(h).split(SEP)));
    if (parts.some(ps => ps.some(q => q.length !== 3))) return null;
    const mean = (keys, values) => { const u = A.unitRows(keys, 'average', [{ values, how: 'mean' }]); return u && !u.reason ? u.cols[0] : null; };
    const first = groups.map((g, i) => ({ name: g.name, values: mean(parts[i].map(q => q[0]), g.values) }));
    const levels = [...new Set(parts.flatMap(ps => ps.map(q => q[2])))];
    const second = levels.map(L => { const keys = [], values = [];
      groups.forEach((g, i) => parts[i].forEach((q, j) => { if (q[2] === L) { keys.push(x.T === 'split_plot' ? g.holders[j] : q[0]); values.push(g.values[j]); } }));
      return { name: L, values: mean(keys, values) }; });
    return first.concat(second).some(g => !g.values) ? null : [first, second];
  }
  const yOf = x => x.D.measure + (x.D.unitShort ? ' (' + x.D.unitShort + ')' : '');
  const capOf = (x, groups, tr, panels) => {
    const y = yOf(x);
    if (panels && x.T === 'split_plot') return tr('{y}. Left: by {a}, each dot the mean of one whole plot (n = {r} whole plots per level). Right: by {s}, each dot one subplot (n = {m} subplots per level).',
      { y, a: lowF(x.names.trt), s: lowF(x.names.f2), r: range(panels[0].map(g => g.values.length), tr), m: range(panels[1].map(g => g.values.length), tr) });
    if (panels) return tr('{y}. Left: by {a}; right: by {s}. Each dot is the mean of one strip (n = {r} strips per level).',
      { y, a: lowF(x.names.trt), s: lowF(x.names.f2), r: range(panels[0].concat(panels[1]).map(g => g.values.length), tr) });
    const n = range(groups.map(g => g.values.length), tr);
    return x.rows > x.plots ? tr('{y}, the mean of each plot, by {t} (n = {n} plots per level). Each dot is one plot.', { y, t: lowF(x.names.trt), n })
      : tr('{y} by {t} (n = {n} plots per level). Each dot is one plot.', { y, t: lowF(x.names.trt), n });
  };
  const chartTheme = (kit, light) => { const C = kit.root.Charts, dark = !light && !!(kit.root.document && kit.root.document.documentElement.dataset.theme === 'dark'); return { C, th: C ? C.THEMES[dark ? 'dark' : 'light'] : null }; };
  /* the left margin wide enough for the longest tick label, so the y title never meets it (UI review, fix round 1) */
  function leftFor(C, dom) {
    const tk = C.ticks(dom[0], dom[1], 5), d = Math.max(0, -Math.floor(Math.log10(tk.step) + 1e-9));
    const len = Math.max(...tk.values.map(v => C.num(v, d).length));
    return Math.max(56, 34 + 7 * len);
  }
  function figureOf(x, groups, tr, C, th, w, h, A) {
    if (!C) return { error: tr('The figure code is not in this page.') };
    const panels = panelsOf(x, groups, A);
    /* a split or strip plot without its panels draws nothing: one panel of the first factor would count subplots as its replicates (polish) */
    if (!panels && (x.T === 'split_plot' || x.T === 'strip_plot')) return { none: true };
    const all = (panels ? panels[0].concat(panels[1]) : groups).flatMap(g => g.values);
    const dom = C.domainOf(all.length ? all : [0, 1]), l = leftFor(C, dom), unit = x.D.unitShort || '';
    if (!panels) {
      const r = C.dotPlot(groups.map(g => ({ name: g.name, values: g.values })), th, w, h, { yTitle: yOf(x), unit, label: x.names.trt, domain: dom, margin: { l } });
      return { svg: r.svg, caption: capOf(x, groups, tr, null), w, h };
    }
    /* two panels side by side, each titled by its factor, on one y axis range */
    /* the two panels together as wide as one figure, so the labels are drawn at the size of every other Tally figure (polish: 7 px before) */
    const pw = Math.round(w / 2), W = pw * 2, t = 30;
    const one = (gs, name, title) => C.dotPlot(gs, th, pw, h, { yTitle: title, unit, label: name, domain: dom, margin: { l, t } }).svg.replace(/^<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '');
    const head = (name, x0) => `<text x="${x0 + l + (pw - l - 14) / 2}" y="18" text-anchor="middle" fill="${th.ink}" font-size="13" font-weight="600">${C.esc(name)}</text>`;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${h}" width="${W}" height="${h}" role="img" aria-label="${C.esc(x.names.trt + ', ' + x.names.f2)}" font-family="${C.esc(th.font)}" font-size="12">` +
      `<g>${one(panels[0], x.names.trt, yOf(x))}${head(x.names.trt, 0)}</g><g transform="translate(${pw},0)">${one(panels[1], x.names.f2, '')}${head(x.names.f2, 0)}</g></svg>`;
    return { svg, caption: capOf(x, groups, tr, panels), w: W, h };
  }
  function figure(x, kit) {
    const { el, tr } = kit, { C, th } = chartTheme(kit), r = figureOf(x, x.g, tr, C, th, 420, 300, kit.root.TallyEngineA);
    if (r.error) return el('div', { class: 'rfig' }, el('p', { class: 'later-note', text: r.error }));
    if (r.none) return null;
    return el('figure', { class: 'rfig' }, el('div', { class: 'svgbox', svg: r.svg }), el('figcaption', {}, el('b', { text: tr('Figure 1.') + ' ' }), r.caption), kit.editLink());
  }

  /* ---------------- the Result page ---------------- */
  const minus = kit => (v, d) => kit.f(v, d).replace('-', '−');
  function view(p, kit) {
    const { el, tr } = kit, f = minus(kit), x = read(p, kit), ck = noteLines(x, tr);
    return { words: wordsOf(x, tr, f, eqP).map(w => R.P.main(w)), table: el('div', {}, tableEl(el, tableOf(x, tr, f)), ck.length ? el('h3', { class: 'ckh', text: tr('Checks') }) : null, ck.length ? el('ul', { class: 'chk' }, ck.map(t => el('li', { text: t }))) : null), figure: figure(x, kit) };
  }
  /* how the design was analysed, in one line: the Test row of All the details and of the Report */
  function how(x, tr) {
    const n = x.names;
    if (x.T === 'rcbd') return x.random ? tr('Randomised block ANOVA, {b} as random effects (error strata), F test of {t}', { b: n.block, t: n.trt }) : tr('Randomised block ANOVA, {b} as fixed effects, F test of {t} after {b}', { b: n.block, t: n.trt });
    if (x.T === 'latin_square') return x.random ? tr('Latin square ANOVA, {r} and {c} as random effects (error strata), F test of {t}', { r: n.row, c: n.col, t: n.trt }) : tr('Latin square ANOVA, {r} and {c} as fixed effects, F test of {t} after them', { r: n.row, c: n.col, t: n.trt });
    if (x.T === 'split_plot') return tr('Split-plot ANOVA by error strata: {a} on whole plots in {b}, tested against the whole-plot error; {s} and {a} × {s} against the subplot error', { a: n.trt, b: n.block, s: n.f2 });
    return tr('Strip-plot ANOVA by error strata: {a} and {s} in strips across {b}, each tested against its own strip error; {a} × {s} against the plot error', { a: n.trt, b: n.block, s: n.f2 });
  }
  /* the plots of each stratum in words (science review, fix round 1) */
  function countWords(x, tr) {
    const q = x.strata, n = x.names;
    if (q && x.T === 'split_plot') return tr('{w} whole plots, {n} subplots', { w: q.whole, n: x.plots });
    if (q && x.T === 'strip_plot') return tr('{h} {a} strips, {v} {s} strips, {n} plots', { h: q.hs, a: n.trt, v: q.vs, s: n.f2, n: x.plots });
    return tr('{n} plots', { n: x.plots });
  }
  function details(p, kit) {
    const { el, tr, kv } = kit, f = minus(kit), x = read(p, kit), rows = [[tr('Test'), how(x, tr)]];
    tests(x, tr).filter(t => !t.error).forEach(t => rows.push([t.name, 'F(' + dfTxt(t.df, f) + ', ' + dfTxt(t.ddf, f) + ') = ' + f(t.F, 3) + ', ' + R.P.text(t.p, '', false)]));
    if (x.random && x.pr.variance) Object.entries(x.pr.variance).forEach(([k, v]) => rows.push([k === 'residual' ? tr('Residual variance') : tr('Variance between levels of {c}', { c: k === 'block' ? x.names.block : k === 'row' ? x.names.row : x.names.col }), f(v, 4)]));
    const word = w => (w === 'A' ? x.names.trt : w === 'B' ? x.names.f2 : w === 'A:B' ? tr('{a} × {b}', { a: x.names.trt, b: x.names.f2 }) : w === 'within' ? tr('within') : w);
    if (x.T === 'strip_plot') (x.pr.sed || []).forEach(s => rows.push([tr('SED, {c}', { c: String(s.comparison).split(' ').map(word).join(' ') }), f(s.sed, 3) + ' (df ' + dfTxt(s.df, f) + ')']));
    rows.push([tr('Plots counted'), countWords(x, tr)], [tr('Significance level'), String(x.alpha)]);
    const mean = meansOf(x, tr, f);
    return { data: [el('h3', { text: tr('Analysis of variance') }), tableEl(el, tableOf(x, tr, f))], test: [el('h3', { text: tr('Test') }), kv(rows)].concat(mean.length ? [el('h3', { text: tr('Means') }), kv(mean)] : []) };
  }

  /* ---------------- the report (families/registry.js reportDoc) ---------------- */
  const italicP = s => String(s).split(/(\bP)(?=[\s ][=<>])/).map((t, i) => (i % 2 ? { text: t, italic: true } : t)).filter(t => t !== '');
  function ofReport(c, kit) {
    const m = c.measures[0], r = kit.R(c, m), pr = r.primary.result;
    const x = facts({ measure: m.name, unitShort: m.unit || '', decimals: m.decimals, groups: r.input.groups }, pr, c.test, c.alpha || 0.05, { one: c.one, many: c.many }, r.unit || {}, r.input.groups);
    x.dd = Math.min(3, Math.max(1, kit.dp(m))); x.m = m; x.left = r.unit && fin(r.unit.leftMissing) ? r.unit.leftMissing : 0;
    return x;
  }
  const fix = kit => (v, d) => kit.fixed(v, d);
  /* one value per plot for the report's figure, from the engine's own unitRows when the page has it (as result.js) */
  function plotMeans(groups, kit) {
    const A = (kit.root || root).TallyEngineA;
    if (!groups.every(g => Array.isArray(g.holders))) return groups;
    if (groups.every(g => new Set(g.holders).size === g.holders.length)) return groups;
    if (!A || typeof A.unitRows !== 'function') return null;
    const m = groups.map(g => A.unitRows(g.holders, 'average', [{ values: g.values, how: 'mean' }]));
    return m.some(q => !q || q.reason) ? null : groups.map((g, i) => ({ name: g.name, values: m[i].cols[0] }));
  }
  const fixedWords = (x, tr) => (x.T === 'rcbd' ? (x.random ? tr('The blocks were taken as random effects.') : tr('The blocks were taken as fixed effects.'))
    : x.T === 'latin_square' ? (x.random ? tr('The rows and the columns were taken as random effects.') : tr('The rows and the columns were taken as fixed effects.'))
      : x.T === 'strip_plot' ? tr('The blocks and the strips were taken as random strata.') : tr('The blocks and the whole plots were taken as random strata.'));
  const reportDoc = {
    results(c, kit) {
      const { tr } = kit, x = ofReport(c, kit), f = fix(kit), t = tableOf(x, tr, f), P = p => R.P.eq(p, '', false);
      const body = wordsOf(x, tr, f, P).concat(noteLines(x, tr), x.left ? [tr('{k} rows were left out because a value was missing.', { k: x.left })] : []).join(' ');
      return { tables: [{ columns: t.head, rows: t.rows }], paragraphs: [italicP(R.P.main(body)), tr('How the test was chosen, the checks and the methods are in the supplementary information.')], screenOnly: [1] };
    },
    methodsFirst(c, kit) {
      /* the plots of each stratum, never the plan's subjects (science and UI review, fix round 1) */
      const { rich } = kit, x = ofReport(c, kit), k = x.g.length, nm = x.names, q = x.strata;
      const v = { n: x.plots, w: q ? q.whole : '', ids: c.data.ids || '', m: x.m.name, k, groups: x.g.map(g => g.name).join(', '), t: nm.trt, b: nm.block, r: nm.row, c: nm.col, s: nm.f2 };
      const who = x.T === 'split_plot' && q ? '{n} subplots in {w} whole plots ' : v.ids ? '{n} plots ({ids}) ' : '{n} plots ';
      const design = x.T === 'rcbd' ? 'were studied in a randomised block design: {k} levels of {t} ({groups}), each given once in every level of {b}. '
        : x.T === 'latin_square' ? 'were studied in a {k} × {k} Latin square: {k} levels of {t} ({groups}), each given once in every level of {r} and of {c}. '
          : x.T === 'split_plot' ? 'were studied in a split-plot design: {k} levels of {t} ({groups}) on whole plots within each level of {b}, and the levels of {s} on subplots within each whole plot. '
            : 'were studied in a strip-plot design: {k} levels of {t} ({groups}) in strips one way and the levels of {s} in strips across them, within each level of {b}. ';
      return rich(who + design + '{m} was measured on each.', v);
    },
    usedSentence(c, kit) {
      const { tr } = kit, x = ofReport(c, kit);
      return x.left ? tr('{used} of {all} rows had a value and were used; the others are described in the supplementary information.', { used: x.rows, all: x.rows + x.left }) : tr('All {n} rows had a value and were used.', { n: x.rows });
    },
    figure(c, kit) { const x = ofReport(c, kit), A = (kit.root || root).TallyEngineA,   /* the report writer's kit has no root: the page's own engine */ pn = panelsOf(x, x.g, A), g = pn ? x.g : plotMeans(x.g, kit) || x.g;
      if (!pn && (x.T === 'split_plot' || x.T === 'strip_plot')) return null;   /* no figure, so no legend */
      return { label: kit.tr('Figure 1.'), caption: capOf(x, g, kit.tr, pn) }; },
    /* the unit is the plot, one cell of the design; whole-plot effects are tested against the whole-plot error (registry.js reportDoc unitSentence) */
    unitSentence(c, kit) {
      const { tr } = kit, x = ofReport(c, kit), nm = x.names;
      const q = x.strata, avg = x.rows > x.plots;
      const base = x.T === 'split_plot' && q ? tr('{a} was given to whole plots, so it was tested against the whole-plot error ({b} × {a}, {d} df; {w} whole plots); {s} and the interaction were tested against the subplot error ({n} subplots).',
        { a: nm.trt, b: nm.block, s: nm.f2, d: (tests(x, tr).find(t => t.key === 'Error(a)') || {}).df, w: q.whole, n: x.plots }) + (avg ? ' ' + tr('The values within a subplot were averaged first.') : '')
        : x.T === 'strip_plot' && q ? tr('{a} was given to {h} strips and {s} to {v} strips across them, so each was tested against its own strip error; the interaction was tested against the plot error ({n} plots).',
          { a: nm.trt, s: nm.f2, h: q.hs, v: q.vs, n: x.plots }) + (avg ? ' ' + tr('The values within a plot were averaged first.') : '')
          : avg ? tr('The plot was the unit of analysis ({n} plots); the values within a plot were averaged first.', { n: x.plots }) : tr('The plot was the unit of analysis ({n} plots).', { n: x.plots });
      return base + ' ' + fixedWords(x, tr);
    },
    groupsUnit(c, kit) { const x = ofReport(c, kit), q = x.strata, n = x.names, tr = kit.tr;
      if (q && x.T === 'split_plot') return tr('{k} levels of {t} on {w} whole plots; {b} levels of {s} on {n} subplots.', { k: q.a, t: n.trt, w: q.whole, b: q.b, s: n.f2, n: x.plots });
      if (q && x.T === 'strip_plot') return tr('{k} levels of {t} on {h} strips; {b} levels of {s} on {v} strips; {n} plots.', { k: q.a, t: n.trt, h: q.hs, b: q.b, s: n.f2, v: q.vs, n: x.plots });
      return tr('{k} levels of {t}; {n} plots, the plot the unit.', { k: x.g.length, t: n.trt, n: x.plots }); },
    /* the method's name in Methods, with the blocks fixed or random (brief of job stats-g3-s1: "fixed versus random block stated in Methods") */
    methodName(c, kit) {
      const { tr } = kit, x = ofReport(c, kit), n = nameOf(c.test, tr);
      if (c.test === 'rcbd') return x.random ? tr('{n} (blocks as random effects)', { n }) : tr('{n} (blocks as fixed effects)', { n });
      if (c.test === 'latin_square') return x.random ? tr('{n} (rows and columns as random effects)', { n }) : tr('{n} (rows and columns as fixed effects)', { n });
      return c.test === 'strip_plot' ? tr('{n} (blocks and strips as random strata)', { n }) : tr('{n} (blocks and whole plots as random strata)', { n });
    },
    testRow(c, kit) { const x = ofReport(c, kit); return how(x, kit.tr); },
    checkRows(c, kit) {
      const { tr, row } = kit, x = ofReport(c, kit), notes = noteLines(x, tr);
      const fw = fixedWords(x, tr), lead = x.strata && (x.T === 'split_plot' || x.T === 'strip_plot') ? countWords(x, tr) + '. ' + fw : tr('{n} plots in all. The plot is the unit; {f}', { n: x.plots, f: fw.charAt(0).toLowerCase() + fw.slice(1) });
      return [row(tr('Independence'), lead),
        row(tr('Shape of the data'), tr('The analysis assumes the residuals are normally distributed with the same spread in every treatment'))].concat(notes.length ? [row(tr('Notes'), notes.join(' '))] : []);
    },
    tableTitle(c, kit, { rows, what }) { return what ? kit.tr('The {r} rows of the design: {what}.', { r: rows, what }) : kit.tr('The {r} rows of the design.', { r: rows }); },
    missingLine(c, kit) {
      const { tr } = kit, x = ofReport(c, kit);
      return x.left ? tr('{k} rows were left out because a value was missing; nothing was filled in or estimated', { k: x.left }) : tr('None: all {n} rows have a value, and all were used', { n: x.rows });
    },
    effectRows(c, kit) {
      const { tr, row } = kit, x = ofReport(c, kit), m = meansOf(x, tr, fix(kit));
      return m.length ? m.map(([k, v]) => row(k, v)) : [row(tr('Means'), tr('The F test compares the treatments as a whole; each plot is drawn in Figure 1.'))];
    },
    draw(inp, pageW, kit) {
      const { tr } = kit, m = inp.plan.measures[0], r = m && inp.results[m.key], pr = r && r.primary && r.primary.result;
      if (!pr || !pr.ok) return { ok: false, none: true, reason: tr('no figure is drawn for this test') };
      const x = facts({ measure: m.name, unitShort: m.unit || '', decimals: 2, groups: r.input.groups }, pr, r.primary.test, 0.05, { one: (inp.plan.unit || {}).one || '', many: (inp.plan.unit || {}).many || '' }, r.unit || {}, r.input.groups);
      const A = kit.root && kit.root.TallyEngineA, two = !!panelsOf(x, r.input.groups, A), g = two ? r.input.groups : plotMeans(r.input.groups, kit);
      if (!g) return { ok: false, none: true, reason: tr('no figure is drawn for this test') };
      const { C, th } = chartTheme(kit, true), fg = figureOf(x, g, tr, C, th, 420, 300, A);
      if (fg.error || fg.none) return { ok: false, none: true, reason: tr('no figure is drawn for this test') };
      const w = Math.min(pageW, 120), h = Math.round(w * fg.h / fg.w * 10) / 10;
      return { ok: true, svg: fg.svg.replace('<svg viewBox', `<svg width="${w}mm" height="${h}mm" viewBox`), page: { w, h } };
    },
  };

  R.register({ id: 'blocks', tests: TESTS, names: NAMES, fits, runs, view, details, input, plans, named, planWords, planCompares, planCount, plannedAs, asks, screen, reportDoc, ownCluster: true, noteLines, tableOf, panelsOf, capOf, figureOf, listOnly: true, keepHolders: ['blocks', 'f2'] });
})(typeof window !== 'undefined' ? window : globalThis);
