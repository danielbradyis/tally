// Multiple t tests with a volcano plot (job stats-g5-s3, 10 Dec 2026; row 5.9 of docs/STATS-PROGRESS.md). Each measurement column is one test of the
// same two groups (the group column): Welch's t test per column, every P adjusted by Holm's method over all the columns tested, so the chance of
// even one false positive stays at the plan's level (engine multiple_t_tests: engine/results/multit.mjs). Never unadjusted: the adjustment is fixed
// here, by design, and said on every page. The difference is the second group minus the first, in the order of the sheet. A unit in a shared holder
// counts once (handover.js g5s3TRun: the holder's values averaged per column). Every number is the engine's. MIT License, Copyright (c) 2026 Daniel Brady.
(function (root) {
  'use strict';
  const R = root.TallyResultFamilies || (typeof module === 'object' && module.exports && typeof require === 'function' ? require('./registry.js') : null);
  if (!R) return;
  const TESTS = { multiple_t_tests: { input: { kind: 'variables' }, extra: [], report: true } };
  const NAMES = { multiple_t_tests: 'Multiple t tests with Holm adjustment (volcano plot)' };
  const ALPHA = 0.05, NB = ' ';
  const fin = v => typeof v === 'number' && Number.isFinite(v);
  const rec = v => v !== null && typeof v === 'object' && !Array.isArray(v);
  const NUMERIC = /^\s*[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?\s*$/;
  const MISSING = /^(na|n\/a|#n\/a|nan|-|\.)$/i;
  const joinNames = (xs, tr) => (xs.length < 2 ? xs.join('') : xs.slice(0, -1).join(', ') + ' ' + tr('and') + ' ' + xs[xs.length - 1]);

  function buildOptions(p) {
    const P = root.TallyPlan, a = p && p.plan && p.plan.answers, an = P && P.analysis && a && a.flow ? P.analysis(a) : null;
    return { alpha: an && fin(an.alpha) && an.alpha > 0 && an.alpha < 0.5 ? an.alpha : ALPHA };
  }
  async function runs(A, id, input, options, unit, call) {
    const o = options || {}, rows = input.rows.map(r => ({ name: r.name, group1: r.group1.slice(), group2: r.group2.slice() }));
    return { primary: await call(A, id, { rows }, { test: 'welch', adjust: 'holm', alpha: fin(o.alpha) ? o.alpha : ALPHA }), robustness: [], power: null, means: [] };
  }
  const fits = (id, input) => (rec(input) && Array.isArray(input.rows) && input.rows.length >= 2 ? null : 'multit_one_column');
  /* what the adapter's result keeps: the two groups with the first column's values (the counts on the page); every column is in the engine's record */
  function input(b) { const u = (b.unit && b.unit.multit) || {}, g = Array.isArray(u.groups) ? u.groups : ['1', '2'], r0 = b.input.rows[0];
    return { groups: [{ name: g[0], values: r0.group1.slice() }, { name: g[1], values: r0.group2.slice() }], missing: [{ name: g[0], count: 0 }, { name: g[1], count: 0 }] }; }
  const plans = c => !c.family && !c.slope && !c.reps;
  const named = (id, c) => [String((c && c.name) || '')];
  const nameOf = (id, tr) => (NAMES[id] ? tr(NAMES[id]) : '');
  const planWords = (id, o, tr) => nameOf(id, tr);
  const planCompares = () => ({ control: '', pairs: 1 });
  const planCount = (id, { alpha }, tr) => ({ level: tr('Family-wise error rate {a}, Holm adjustment across the measurements', { a: alpha }), comparisons: tr('One Welch t test for each measurement') });
  const plannedAs = (an, pr) => !!pr && pr.ok === true && !!an && pr.analysis === an.id;

  /* ---------------- the datasheet: a group column and two or more measurement columns ---------------- */
  function gather({ t, X, a, labels, groupNames }, { tr, root: W }) {
    const cols = t.cols.map(c => ({ name: c.name, cells: c.cells.slice(0, t.rows) }));
    const w = W.TallyHandover.find({ cols, labels, options: { order: groupNames || [] } });
    if (!w.ok || w.wide || w.group < 0) return { reason: tr('Mark a group column with two groups and two or more measurement columns in the datasheet.') };
    const jg = w.group, js = w.measures || [], idc = w.id, cell = (j, r) => String(t.cols[j].cells[r] == null ? '' : t.cols[j].cells[r]).trim(), rows = [];
    const hc = w.holder >= 0 ? w.holder : -1;
    for (let r = 0; r < t.rows; r++) {
      const g = cell(jg, r); if (!g && !js.some(j => cell(j, r))) continue;
      /* a row is read when it has a group and at least one measurement cell that is neither blank nor marked, as the hand-over reads it
         (handover.js g5s3TRun counts the same rows in unit.rows); a row whose every cell is marked, or whose id is, is left out whole */
      const cm = js.map(j => { const m = X.mark(t, r, j); return m && (m.kind === 'out' || m.kind === 'died') ? m : null; }), im = idc >= 0 ? X.mark(t, r, idc) : null;
      const vs = js.map((j, i) => (cm[i] || MISSING.test(cell(j, r)) ? '' : cell(j, r)));
      const mk = im && (im.kind === 'out' || im.kind === 'died') ? im : vs.every(v => v === '') ? cm.find(Boolean) || null : null;
      rows.push({ row: r, id: idc >= 0 ? cell(idc, r) : String(r + 1), group: g, value: g ? vs.find(v => v !== '') || '' : '', values: vs, holder: hc >= 0 ? cell(hc, r) : '', mark: mk });
    }
    const seen = [...new Set(rows.map(q => q.group).filter(Boolean))];
    const order = Array.isArray(groupNames) && groupNames.length === seen.length && groupNames.every(n => seen.includes(n)) ? groupNames.slice() : seen;
    const head = X.header(t, js[0]);
    return { sheet: { cols, labels }, rows, order, measure: head[0], unit: head[3], unitShort: '', groupCol: t.cols[jg].name, measureCol: t.cols[js[0]].name, measureCols: js.map(j => t.cols[j].name),
      decimals: 3, others: [], holder: hc >= 0 ? String(t.cols[hc].name).replace(/\s*\([^)]*\)\s*$/, '') : '' };
  }
  function screen(d, an, { tr, el, PL }) {
    const k = d.order.length, n = (d.measureCols || []).length, live = d.rows.filter(r => !r.mark), vals = live.flatMap(r => r.values || []).filter(v => v !== '');
    return { card: nameOf('multiple_t_tests', tr), title: nameOf('multiple_t_tests', tr),
      heads: [tr('Groups'), tr('Measurements'), d.holder ? tr('{u} per group', { u: d.holder }) : tr('Per group')],
      cells: [d.order.join(', '), String(n), d.order.map(g => String(d.holder ? new Set(live.filter(r => r.group === g && r.holder).map(r => r.holder)).size : live.filter(r => r.group === g).length)).join(', ')],
      checks: [[k === 2, k === 2 ? tr('Two groups: {b} minus {a}', { a: d.order[0], b: d.order[1] }) : tr('Exactly 2 groups; the group column has {k}', { k }), 'mt-chk-groups'],
        [n >= 2, n >= 2 ? tr('{n} measurement columns, one test each', { n }) : tr('At least 2 measurement columns'), 'mt-chk-columns'],
        [vals.length > 0 && vals.every(v => NUMERIC.test(v)), tr('Numeric values'), 'mt-chk-values', 'alert'],
        [true, d.holder ? tr('One value per {h}: the mean of its rows', { h: d.holder.toLowerCase() }) : tr('One value per {one}', { one: PL().subj({}).one })],
        [true, tr("Each P adjusted by Holm's method over every measurement")]] };
  }

  /* ---------------- the facts of a result ---------------- */
  function read(p) { const Rs = p.result, u = (Rs.handover && Rs.handover.unit) || {}; return facts(Rs.primary.result, (Rs.planned && Rs.planned.alpha) || Rs.primary.result.alpha || ALPHA, u); }
  function facts(pr, alpha, unit) {
    const g = unit && unit.multit && Array.isArray(unit.multit.groups) ? unit.multit.groups : ['1', '2'];
    return { pr, alpha: fin(pr.alpha) ? pr.alpha : alpha, g1: g[0], g2: g[1], rows: pr.rows, tested: pr.rows.filter(r => r.reason === undefined), sig: pr.rows.filter(r => r.significant === true),
      level: unit && unit.level, holder: unit && unit.column };
  }
  const REASON = { too_few_values: 'fewer than 2 values in a group', no_spread: 'no spread in either group' };
  function wordsOf(x, tr) {
    const v = { k: x.sig.length, n: x.tested.length, a: x.alpha, g1: x.g1, g2: x.g2, list: x.sig.length <= 6 ? joinNames(x.sig.map(r => r.name), tr) : tr('{list} and {n} more', { list: x.sig.slice(0, 6).map(r => r.name).join(', '), n: x.sig.length - 6 }) };
    return x.sig.length ? tr('{k} of the {n} measurements differed between {g2} and {g1} after Holm\'s adjustment (family-wise α = {a}): {list}.', v)
      : tr('None of the {n} measurements differed significantly between {g2} and {g1} after Holm\'s adjustment (family-wise α = {a}).', v);
  }
  function noteLines(x, tr) {
    const out = [tr("Welch's t test for each measurement; every P is adjusted by Holm's method over all {n} tests, so the chance of even one false positive stays at {a}.", { n: x.tested.length, a: x.alpha })];
    const un = x.rows.filter(r => r.reason !== undefined);
    if (un.length) out.push(tr('Not tested: {list}.', { list: un.map(r => tr('{m} ({why})', { m: r.name, why: tr(REASON[r.reason] || 'could not be tested') })).join('; ') }));
    if (x.level === 'holder') out.push(tr('Each {h} counts once: the mean of its rows in each measurement.', { h: String(x.holder || '').toLowerCase() }));
    return out;
  }
  const num = (v, d) => (fin(v) ? Number(v.toPrecision(4)).toString().replace('-', '−') : '');
  function tableOf(x, tr, cell) {
    const c = v => (fin(v) ? cell(v) : '');
    /* the same n in every measurement: said once, in the mean's header, so the table fits beside the figure; else a column each */
    const same = k => x.rows.every(r => r[k] === x.rows[0][k]);
    if (x.rows.length && same('n1') && same('n2')) return { head: [tr('Measurement'), tr('Mean ({g}, n = {n})', { g: x.g1, n: x.rows[0].n1 }), tr('Mean ({g}, n = {n})', { g: x.g2, n: x.rows[0].n2 }), tr('Difference'), 'P', tr('Adjusted P')],
      rows: x.rows.map(r => [r.name, num(r.mean1), num(r.mean2), num(r.difference), c(r.p), r.reason ? tr('Not tested') : c(r.pAdjusted)]) };
    return { head: [tr('Measurement'), tr('n ({g})', { g: x.g1 }), tr('n ({g})', { g: x.g2 }), tr('Mean ({g})', { g: x.g1 }), tr('Mean ({g})', { g: x.g2 }), tr('Difference'), 'P', tr('Adjusted P')],
      rows: x.rows.map(r => [r.name, String(r.n1), String(r.n2), num(r.mean1), num(r.mean2), num(r.difference), c(r.p), r.reason ? tr('Not tested') : c(r.pAdjusted)]) };
  }
  const tableEl = (el, t) => el('table', { class: 'rtab' }, el('thead', {}, el('tr', {}, t.head.map(h => el('th', { text: h })))), el('tbody', {}, t.rows.map(r => el('tr', {}, r.map((c, i) => el(i ? 'td' : 'th', { text: c }))))));
  const two = v => R.P.two(v, '', false);

  /* ---------------- the volcano plot ---------------- */
  const capOf = (x, tr) => tr('Each dot is one measurement (n = {n} measurements): the difference, {g2} minus {g1}, in its own unit, against −log₁₀ P. Coloured dots differed after Holm\'s adjustment at α = {a}.',
    { n: x.tested.length, g1: x.g1, g2: x.g2, a: x.alpha });
  function figureOf(x, tr, C, th, w, h) {
    if (!C) return { error: tr('The figure code is not in this page.') };
    const shown = x.tested.filter(r => fin(r.negLog10P) || r.pBelowDouble), top = Math.max(1, ...shown.map(r => (fin(r.negLog10P) ? r.negLog10P : 0)));
    const pts = shown.map(r => ({ x: r.difference, y: fin(r.negLog10P) ? r.negLog10P : top * 1.05, color: r.significant ? th.series[0] : th.muted, tip: r.name + ': ' + num(r.difference) + ', P ' + two(r.p) }));
    const xs = pts.map(q => q.x), span = Math.max(...xs.map(Math.abs), 1e-9);
    const r = C.scatter(pts, th, w, h, { xDomain: [-span * 1.1, span * 1.1], yDomain: [0, top * 1.12], xTitle: tr('Difference, {b} minus {a}', { a: x.g1, b: x.g2 }), yTitle: '−log₁₀ P', margin: { l: 60 } });
    const x0 = Math.round(r.x(0) * 10) / 10;
    const s = `<line x1="${x0}" x2="${x0}" y1="${Math.round(r.y(0) * 10) / 10}" y2="${Math.round(r.y(top * 1.12) * 10) / 10}" stroke="${th.muted}" stroke-width="1" stroke-dasharray="2 3"/>`;
    return { svg: r.svg.replace(/<\/svg>\s*$/, s + '</svg>'), caption: capOf(x, tr) };
  }
  const chartTheme = (kit, light) => { const C = kit.root.Charts, dark = !light && !!(kit.root.document && kit.root.document.documentElement.dataset.theme === 'dark'); return { C, th: C ? C.THEMES[dark ? 'dark' : 'light'] : null }; };
  function figure(x, kit) {
    const { el, tr } = kit, { C, th } = chartTheme(kit), r = figureOf(x, tr, C, th, 420, 300);
    if (r.error) return el('div', { class: 'rfig' }, el('p', { class: 'later-note', text: r.error }));
    return el('figure', { class: 'rfig' }, el('div', { class: 'svgbox', svg: r.svg }), el('figcaption', {}, el('b', { text: tr('Figure 1.') + ' ' }), r.caption), kit.editLink ? kit.editLink() : null);
  }

  /* ---------------- the pages ---------------- */
  function view(p, kit) {
    const { el, tr } = kit, x = read(p), ck = noteLines(x, tr);
    return { words: [wordsOf(x, tr)], table: el('div', {}, tableEl(el, tableOf(x, tr, two)), el('h3', { class: 'ckh', text: tr('Checks') }), el('ul', { class: 'chk' }, ck.map(t => el('li', { text: t })))), figure: figure(x, kit) };
  }
  function details(p, kit) {
    const { el, tr, trn, kv } = kit, x = read(p);
    const rows = [[tr('Test'), tr("Welch's t test for each measurement, two-sided")], [tr('Adjustment'), tr("Holm's step-down method over all the measurements tested (Holm 1979)")],
      [tr('Controls'), tr('The family-wise error rate: the chance of even one false positive among the measurements')], [tr('Significance level'), String(x.alpha)],
      [tr('Measurements tested'), String(x.tested.length)], [tr('Difference'), tr('{b} minus {a}', { a: x.g1, b: x.g2 })]];
    return { data: [el('h3', { text: tr('Each measurement') }), tableEl(el, tableOf(x, tr, v => R.P.exact(v, '', false)))], test: [el('h3', { text: tr('Test') }), kv(rows)],
      entered: trn(x.rows.length, '1 measurement', '{n} measurements'), analysed: trn(x.tested.length, '1 measurement', '{n} measurements') };
  }
  function ofReport(c, kit) { const r = kit.R(c, c.measures[0]); return facts(r.primary.result, c.alpha || ALPHA, r.unit || {}); }
  const reportDoc = {
    results(c, kit) {
      const { tr } = kit, x = ofReport(c, kit), t = tableOf(x, tr, v => R.P.cell(v, '', false));
      return { tables: [{ columns: t.head, rows: t.rows }], paragraphs: [[wordsOf(x, tr)].concat(noteLines(x, tr)).join(' '), tr('How the test was chosen, the checks and the methods are in the supplementary information.')], screenOnly: [1] };
    },
    methodsFirst(c, kit) { const x = ofReport(c, kit); return kit.rich('{n} measurements were each compared between {g1} and {g2}. ', { n: x.rows.length, g1: x.g1, g2: x.g2 }); },
    usedSentence(c, kit) { const x = ofReport(c, kit), u = x.rows.length - x.tested.length; return u ? kit.tr('{t} of {n} measurements could be tested.', { t: x.tested.length, n: x.rows.length }) : ''; },
    figure(c, kit) { return { label: kit.tr('Figure 1.'), caption: capOf(ofReport(c, kit), kit.tr) }; },
    methodName(c, kit) { return kit.tr("Welch's t test for each measurement, with Holm's adjustment"); },
    testRow(c, kit) { return kit.tr("Welch's t test for each measurement, two-sided; every P adjusted by Holm's step-down method (Holm 1979), which controls the family-wise error rate under any dependence between the measurements"); },
    checkRows(c, kit) {
      const { tr, row } = kit, x = ofReport(c, kit);
      return [row(tr('Independence'), x.level === 'holder' ? tr('Each {h} counted once: the mean of its rows in each measurement', { h: String(x.holder || '').toLowerCase() }) : tr('Each row was treated as one independent {one}', { one: c.one })),
        row(tr('Shape of the data'), tr('Each test assumes the values in each group are roughly normal; it does not assume equal spread'))];
    },
    effectRows(c, kit) { const { tr, row } = kit, x = ofReport(c, kit); return x.sig.map(r => row(r.name, tr('{d}, adjusted P {p}', { d: num(r.difference), p: R.P.cell(r.pAdjusted, '', false) }))); },
    draw(inp, pageW, kit) {
      const { tr } = kit, m = inp.plan.measures[0], r = m && inp.results[m.key], pr = r && r.primary && r.primary.result;
      if (!pr || !pr.ok) return { ok: false, none: true, reason: tr('no figure is drawn for this test') };
      const x = facts(pr, ALPHA, r.unit || {}), { C, th } = chartTheme(kit, true), w = Math.min(pageW, 120), h = Math.round(w * 300 / 420 * 10) / 10, fg = C ? figureOf(x, tr, C, th, 420, 300) : null;
      if (!fg || fg.error) return { ok: false, none: true, reason: tr('no figure is drawn for this test') };
      return { ok: true, svg: fg.svg.replace('<svg ', `<svg width="${w}mm" height="${h}mm" `).replace(/ width="420" height="300"/, ''), page: { w, h } };
    },
  };

  R.register({ id: 'multit', tests: TESTS, names: NAMES, fits, runs, view, details, input, plans, named, planWords, planCompares, planCount, plannedAs, gather, screen, reportDoc,
    buildOptions, listOnly: true, wordsOf, noteLines });
})(typeof window !== 'undefined' ? window : globalThis);
