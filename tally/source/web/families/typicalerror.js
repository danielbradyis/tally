// The typical error of a test done twice on the same units (job stats-g6-s1, 10 Dec 2026; row 6.8 of docs/STATS-PROGRESS.md): test-retest
// reliability as Hopkins (2000) gives it. The engine's typical_error (engine/results/typicalerror.mjs) on the two trials, paired by unit: the
// typical error (the SD of the differences over the square root of 2) with its chi-square interval, as a CV% when every value is above zero,
// the change in the mean with its t interval, and the smallest worthwhile change (0.2 of the SD between units in trial 1, the engine's default).
// The hand-over reads the two trials as the paired tests read two conditions (handover.js PAIRED pairedFamily: one value per unit, a unit's
// rows averaged first). Chosen from the list only (listOnly): no question of the flow leads to it. Numbers come only from the engine.
// The report is the family's own (reportDoc, families/registry.js). MIT License, Copyright (c) 2026 Daniel Brady.
(function (root) {
  'use strict';
  const R = root.TallyResultFamilies || (typeof module === 'object' && module.exports && typeof require === 'function' ? require('./registry.js') : null);
  if (!R) return;
  const TESTS = { typical_error: { input: { kind: 'paired' }, extra: [], report: true } };
  const NAMES = { typical_error: 'Typical error (test-retest)' };
  const NB = ' ';
  const fin = v => typeof v === 'number' && Number.isFinite(v);
  const hasCi = c => Array.isArray(c) && c.length === 2 && c.every(fin);

  /* ---------------- the engine ---------------- */
  async function runs(A, id, input, options, unit, call) {
    /* the engine's door is typical_error; trial 1 is the first condition, trial 2 the second (the order of the plan) */
    const primary = Object.assign(await call(A, 'typical_error', { trial1: input[0].values.slice(), trial2: input[1].values.slice() }), { test: id });
    return { primary, robustness: [], power: { test: 'power', result: null, reason: 'not_run_for_reliability' }, means: [] };
  }
  const fits = (id, input) => {
    if (!Array.isArray(input)) return 'test_not_in_adapter';
    if (input.length < 2) return 'fewer_than_2_groups';
    if (input.length !== 2) return 'test_does_not_fit_the_groups';
    return input[0].values.length !== input[1].values.length ? 'unequal_lengths' : null;
  };
  /* two trials, one factor, nothing added */
  const plans = (c, g) => { const k = c.k || g.length;
    return k === 2 && g.length === 2 && (!c.summary || c.summary === 'mean') && !c.slope && !c.start && !(Array.isArray(c.blocks) ? c.blocks.length : c.blocks) && !c.sexWithin && !c.reps && !c.period && !c.mixed && !c.family && !c.inTurn && !c.log; };
  /* chosen from the list, never by the questions: the choice's own name passes plan.js's name check (as families/knownsd.js) */
  const named = (id, c) => [String((c && c.name) || '')];
  const nameOf = (id, tr) => (NAMES[id] ? tr(NAMES[id]) : '');
  const planWords = (id, o, tr) => tr('Typical error of the two trials, with its 95% CI, and the smallest worthwhile change');
  const planCompares = () => ({ control: '', pairs: 1 });
  const planCount = (id, o, tr) => ({ level: tr('No test: an estimate with its 95% CI'), comparisons: tr('No comparison') });
  const perUnit = () => 2;
  /* the engine's own record: test-retest at 95% */
  const plannedAs = (an, pr) => !!pr && pr.ok === true && pr.analysis === 'typical_error' && !!pr.testRetest && Math.abs(pr.level - 0.95) < 1e-9;

  /* ---------------- the facts of a result ---------------- */
  function read(p, kit) {
    const Rs = p.result, D = Rs.data, pr = Rs.primary.result;
    return facts(D, pr, D.unitShort, D.order || [], kit.PL().subj(p.plan.answers), D.groups || []);
  }
  function facts(D, pr, u, order, s, groups) {
    const t = pr.testRetest || {};
    return { D, pr, t, u, ut: u ? (u === '%' ? '%' : NB + u) : '', s, g: groups, a: order[0] || '', b: order[1] || '', n: t.n, dd: Math.min(R.decimalsCap(D), Math.max(1, (D.decimals || 0) + 1)) };
  }
  /* the numbers, one record for the page, the details and the report: [label (unit in brackets), value] */
  function rowsOf(x, tr, f) {
    const { t, dd, u } = x, un = u ? ' (' + u + ')' : '', iv = c => (hasCi(c) ? ', 95% CI ' + f(c[0], dd) + ' ' + tr('to') + ' ' + f(c[1], dd) : '');
    const out = [[tr('Typical error{u}', { u: un }), f(t.typicalError, dd) + iv(t.interval)]];
    if (t.cv && fin(t.cv.percent)) out.push([tr('Typical error as a CV (%)'), f(t.cv.percent, 1) + (hasCi(t.cv.interval) ? ', 95% CI ' + f(t.cv.interval[0], 1) + ' ' + tr('to') + ' ' + f(t.cv.interval[1], 1) : '')]);
    out.push([tr('Smallest worthwhile change{u}', { u: un }), f(t.smallestWorthwhileChange, dd)],
      [tr('Change in the mean from {a} to {b}{u}', { a: x.a, b: x.b, u: un }), f(t.meanChange, dd) + iv(t.meanChangeInterval)]);
    return out;
  }
  /* one sentence: the typical error against the smallest worthwhile change (Hopkins 2000: a test is good enough to see that change when its typical
     error is smaller than it; equal is not enough, fix round 1) */
  function sentence(x, tr, f) {
    const { t, dd, ut } = x, v = { te: f(t.typicalError, dd) + ut, swc: f(t.smallestWorthwhileChange, dd) + ut, n: t.n, many: x.s.many,
      lo: hasCi(t.interval) ? f(t.interval[0], dd) : '', hi: hasCi(t.interval) ? f(t.interval[1], dd) + ut : '' };
    const te = hasCi(t.interval) ? tr('The typical error was {te} (95% CI {lo} to {hi})', v) : tr('The typical error was {te}', v);
    return te + '; ' + (t.typicalError < t.smallestWorthwhileChange ? tr('smaller than the smallest worthwhile change of {swc}, so one reading can show a change of that size.', v)
      : t.typicalError === t.smallestWorthwhileChange ? tr('equal to the smallest worthwhile change of {swc}, so one reading cannot show a change of that size.', v)
      : tr('larger than the smallest worthwhile change of {swc}, so one reading cannot show a change of that size.', v));
  }
  const tableEl = (el, head, rows) => el('table', { class: 'rtab' }, el('thead', {}, el('tr', {}, head.map(h => el('th', { text: h })))), el('tbody', {}, rows.map(r => el('tr', {}, r.map((c, i) => el(i ? 'td' : 'th', { text: c }))))));

  /* ---------------- the figure: each unit's difference, trial 2 minus trial 1 ---------------- */
  const capOf = (x, tr) => tr('Change from {a} to {b} for each {one} (n = {n} {many}). Each dot is one {one}.', { a: x.a, b: x.b, one: x.s.one, many: x.s.many, n: x.n });
  const chartTheme = (kit, light) => { const C = kit.root.Charts, dark = !light && !!(kit.root.document && kit.root.document.documentElement.dataset.theme === 'dark'); return { C, th: C ? C.THEMES[dark ? 'dark' : 'light'] : null }; };
  function figureOf(x, tr, C, th, w, h) {
    if (!C) return { error: tr('The figure code is not in this page.') };
    const a = (x.g[0] || {}).values || [], b = (x.g[1] || {}).values || [], d = b.map((v, i) => v - a[i]).filter(fin);
    const yT = tr('{b} − {a}', { a: x.a, b: x.b }) + (x.u ? ' (' + x.u + ')' : '');
    const r = C.dotPlot([{ name: '', values: d }], th, w, h, { yTitle: yT, unit: x.u || '', label: tr('Each difference') });
    return { svg: r.svg, caption: capOf(x, tr) };
  }
  function figure(x, kit) {
    const { el, tr } = kit, { C, th } = chartTheme(kit), r = figureOf(x, tr, C, th, 300, 300);
    if (r.error) return el('div', { class: 'rfig' }, el('p', { class: 'later-note', text: r.error }));
    return el('figure', { class: 'rfig' }, el('div', { class: 'svgbox', svg: r.svg }), el('figcaption', {}, el('b', { text: tr('Figure 1.') + ' ' }), r.caption), kit.editLink());
  }

  /* ---------------- the Result page ---------------- */
  const minus = kit => (v, d) => kit.f(v, d).replace('-', '−');
  function view(p, kit) {
    const { el, tr } = kit, f = minus(kit), x = read(p, kit);
    /* the typical error and the smallest worthwhile change are in the sentence, so the table beside it has the other two (each fact once) */
    const un = x.u ? ' (' + x.u + ')' : '', said = [tr('Typical error{u}', { u: un }), tr('Smallest worthwhile change{u}', { u: un })];
    return { words: [sentence(x, tr, f)], table: tableEl(el, [tr('Estimate'), tr('Value')], rowsOf(x, tr, f).filter(r => !said.includes(r[0]))), figure: figure(x, kit) };
  }
  function details(p, kit) {
    const { el, tr, kv } = kit, f = minus(kit), x = read(p, kit), { t } = x;
    const rows = [[tr('Method'), tr('Typical error: the SD of the differences over √2, its 95% CI from the chi-square distribution (Hopkins 2000)')],
      [tr('Smallest worthwhile change'), tr('{k} × the SD between {many} in {a} ({sd})', { k: f(t.swcFactor, 1), many: x.s.many, a: x.a, sd: f(t.betweenSubjectSd, x.dd) + x.ut })],
      [tr('Pairs'), String(t.n)]];
    return { data: [], test: [el('h3', { text: tr('Method') }), kv(rows), el('h3', { text: tr('Estimate') }), kv(rowsOf(x, tr, f))] };
  }

  /* ---------------- the report (families/registry.js reportDoc) ---------------- */
  function ofReport(c, kit) {
    const m = c.measures[0], r = kit.R(c, m), pr = r.primary.result, g = r.input.groups || [];
    const x = facts({ measure: m.name, unitShort: m.unit || '', decimals: m.decimals }, pr, m.unit || '', g.map(q => q.name), { one: c.one, many: c.many }, g);
    x.dd = Math.min(3, Math.max(1, kit.dp(m) + 1)); x.m = m;
    return x;
  }
  const fix = kit => (v, d) => kit.fixed(v, d);
  const reportDoc = {
    results(c, kit) {
      const { tr } = kit, x = ofReport(c, kit), f = fix(kit);
      return { tables: [{ columns: [tr('Estimate'), tr('Value')], rows: rowsOf(x, tr, f) }], paragraphs: [sentence(x, tr, f), tr('How the test was chosen, the checks and the methods are in the supplementary information.')], screenOnly: [1] };
    },
    methodsFirst(c, kit) {
      const { rich } = kit, x = ofReport(c, kit);
      return rich('{n} {who} were measured twice ({a}, then {b}) with the same test. {m} was compared between the two trials of each {one}.', { n: x.n, who: c.who, a: x.a, b: x.b, m: x.m.name, one: c.one });
    },
    usedSentence(c, kit) { return kit.tr('All {n} {many} with both trials were used.', { n: ofReport(c, kit).n, many: c.many }); },
    figure(c, kit) { return { label: kit.tr('Figure 1.'), caption: capOf(ofReport(c, kit), kit.tr) }; },
    methodName(c, { tr }) { return nameOf(c.test, tr); },
    testRow(c, { tr }) { return tr('Typical error of measurement from the two trials (Hopkins 2000): the SD of the differences over √2, its 95% CI from the chi-square distribution; the smallest worthwhile change 0.2 of the SD between units in the first trial'); },
    checkRows(c, kit) {
      const { tr, row } = kit;
      return [row(tr('Pairing'), tr('Each {one} was measured in both trials; the typical error works on each {one}’s own difference', { one: c.one })),
        row(tr('Shape of the data'), tr('The interval assumes the differences are normally distributed'))];
    },
    effectRows(c, kit) { const x = ofReport(c, kit), f = fix(kit); return rowsOf(x, kit.tr, f).map(r => kit.row(r[0], r[1])); },
    draw(inp, pageW, kit) {
      const { tr } = kit, m = inp.plan.measures[0], r = m && inp.results[m.key], pr = r && r.primary && r.primary.result;
      if (!pr || !pr.ok || !r.input) return { ok: false, none: true, reason: tr('no figure is drawn for this test') };
      const g = r.input.groups || [], x = facts({ measure: m.name, unitShort: m.unit || '', decimals: 2 }, pr, m.unit || '', g.map(q => q.name), { one: (inp.plan.unit || {}).one || '', many: (inp.plan.unit || {}).many || '' }, g);
      const { C, th } = chartTheme(kit, true), w = Math.min(pageW, 80), h = Math.round(w * 10) / 10, fg = figureOf(x, tr, C, th, 300, 300);
      if (fg.error) return { ok: false, none: true, reason: tr('no figure is drawn for this test') };
      return { ok: true, svg: fg.svg.replace('<svg viewBox', `<svg width="${w}mm" height="${h}mm" viewBox`), page: { w, h } };
    },
  };

  R.register({ id: 'typicalerror', tests: TESTS, names: NAMES, fits, runs, view, details, plans, named, planWords, planCompares, planCount, plannedAs, perUnit, reportDoc, listOnly: true });
})(typeof window !== 'undefined' ? window : globalThis);
