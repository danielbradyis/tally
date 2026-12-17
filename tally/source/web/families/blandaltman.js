// The Bland-Altman family (job fam-4, 29 Nov 2026): the agreement of two methods that each measured every unit (input kind
// 'variables': two measurement columns, the first the method compared against). The engine (A.blandaltman) gives the bias (the
// mean of second minus first) with its 95% CI and t test, the 95% limits of agreement (bias ± 1.96 SD of the differences) each
// with its 95% CI, the checks (the differences' shape, a trend of the difference with the size of the measurement) and the same
// analysis on the log scale as its check fixed in advance. Numbers come only from the engine; a unit without both values is left
// out whole by the hand-over and counted. The contract: families/registry.js. MIT License, Copyright (c) 2026 Daniel Brady.
(function (root) {
  'use strict';
  const R = root.TallyResultFamilies || (typeof module === 'object' && module.exports && typeof require === 'function' ? require('./registry.js') : null);
  const decimalsOf = (X, t, j) => R.places(X, t, j);   /* counts 4e-3 as 3 decimals (registry.js; trial-gaps c) */
  if (!R) return;
  const TESTS = { blandaltman: { input: { kind: 'variables' }, extra: [], report: true } };
  const NAMES = { blandaltman: 'Bland-Altman limits of agreement' };
  const NB = '\u00a0';
  const fin = v => typeof v === 'number' && Number.isFinite(v);
  /* a number as text: fixed decimals, a real minus sign, never "-0.00" */
  const num = (v, d) => { if (!fin(v)) return ''; const s = v.toFixed(d); return (/^-0\.?0*$/.test(s) ? s.slice(1) : s).replace('-', '−'); };
  /* "Glucose, meter (mmol/L)" -> { name, unit, full } */
  const split = full => { const s = String(full == null ? '' : full).replace(/[\u0001\u0002]/g, ''), m = /\(([^)]*)\)\s*$/.exec(s); return { full: s, name: m ? s.replace(/\s*\([^)]*\)\s*$/, '') : s, unit: m ? m[1] : '' }; };
  const NUMERIC = /^\s*[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?\s*$/;
  /* the texts the hand-over reads as a missing number (handover.js MISSING_TEXT): such a cell is a missing value here too */
  const MISSING = /^(na|n\/a|#n\/a|nan|-|\.)$/i, has = v => v !== '' && !MISSING.test(v);

  /* ---------------- the engine ---------------- */
  /* input: [{ name, values }, { name, values }], place i the same unit in both */
  async function runs(A, id, input, options, unit, call) { return { primary: await call(A, id, input, options), robustness: [], power: null, means: [] }; }
  const fits = (id, input) => {
    if (!Array.isArray(input)) return 'test_not_in_adapter';
    if (input.length !== 2) return 'test_needs_two_variables';
    if (!input.every(g => g && Array.isArray(g.values))) return 'values_not_numbers';
    return input[0].values.length !== input[1].values.length ? 'unaligned_pairs' : null;
  };
  const plans = c => !c.summary && !c.start && !(Array.isArray(c.blocks) ? c.blocks.length : c.blocks) && !c.sexWithin && !c.log && !c.reps && !c.period && !c.mixed && !c.family && !c.slope;
  const planWords = (id, o, tr) => (id === 'blandaltman' ? tr('Bland-Altman analysis: the bias and the 95% limits of agreement') : '');
  const planCompares = () => ({ control: '', pairs: 1 });
  const planCount = (id, { alpha }, tr) => ({ level: tr('Significance level {a}, one test of the bias', { a: alpha }), comparisons: tr('One test of the bias') });
  /* the engine tested the bias at the planned level, two-sided, on the measured scale */
  const plannedAs = (an, pr) => !!pr && !!pr.test && pr.scale === 'raw' && pr.test.alpha === an.alpha && pr.test.sided === 'two';

  /* ---------------- the datasheet: two measurements of each unit ---------------- */
  function gather({ t, X, a, labels, groupNames }, { tr, PL, root: W }) {
    const cols = t.cols.map(c => ({ name: c.name, cells: c.cells.slice(0, t.rows) })), need = { reason: tr('Mark two measurement columns in the datasheet.') };
    const w = W.TallyHandover.find({ cols, labels, options: {} });
    if (!w.ok || w.measures.length < 2) return need;
    const [jx, jy] = w.measures, id = w.id, cell = (j, r) => String(t.cols[j].cells[r] == null ? '' : t.cols[j].cells[r]).trim(), rows = [];
    for (let r = 0; r < t.rows; r++) {
      const x = cell(jx, r), y = cell(jy, r);
      if (!x && !y) continue;
      const lab = (labels.sheet.left || []).find(q => q.row === r && (q.col === undefined || q.col === jx || q.col === jy || (id >= 0 && q.col === id)));
      const mk = X.mark(t, r, jx) || X.mark(t, r, jy) || (id >= 0 ? X.mark(t, r, id) : null) || (lab ? { kind: 'out', text: lab.text || '' } : null);
      rows.push({ row: r, id: id >= 0 ? cell(id, r) : String(r + 1), group: '', value: has(x) && has(y) ? x + '\t' + y : '', holder: '', mark: mk && (mk.kind === 'out' || mk.kind === 'died') ? mk : null });
    }
    const hy = X.header(t, jy);
    return { sheet: { cols, labels }, rows, order: groupNames, measure: hy[0], unit: hy[3], unitShort: PL().unitShort(hy[3]), groupCol: t.cols[jy].name, measureCol: t.cols[jx].name,
      decimals: Math.max(decimalsOf(X, t, jx), decimalsOf(X, t, jy)), others: w.measures.slice(2).map(j => t.cols[j].name), holder: '' };
  }
  function screen(d, an, { tr, trn, PL }) {
    const live = d.rows.filter(r => !r.mark && r.value !== ''), out = d.rows.filter(r => r.mark && r.mark.kind === 'out').length, died = d.rows.filter(r => r.mark && r.mark.kind === 'died').length;
    const ids = live.map(r => r.id), unique = new Set(ids).size === ids.length, s = PL().subj({}), numeric = live.every(r => r.value.split('\t').every(v => NUMERIC.test(v)));
    return { card: tr('Compare two methods'), title: tr('Compare two methods'),
      heads: [tr('Columns'), tr('Pairs'), tr('Values'), tr('Left out or died')],
      cells: [d.measureCol + ', ' + d.groupCol, String(live.length), tr('Numbers'), [out ? trn(out, '1 left out', '{n} left out') : '', died ? trn(died, '1 died', '{n} died') : ''].filter(Boolean).join(', ') || tr('None')],
      checks: [[live.length >= 3, tr('Both methods on each {one}', { one: s.one })], [unique, tr('One pair per {one}', { one: s.one })], [numeric, tr('Numeric values')]] };
  }

  /* ---------------- the facts of a result, for the page and the report alike ---------------- */
  /* pr: the engine's result; a, b: the first and second method ({ name, unit }); dec: the decimals of the data; pOf(t): a P as the caller writes it */
  function facts(pr, a, b, dec, many, pOf) {
    const L = pr.limits, t = pr.test, unit = a.unit && a.unit === b.unit ? a.unit : a.unit || b.unit || '';
    return { pr, a, b, unit, u: unit ? ' ' + unit : '', d: Math.min(4, Math.max(1, dec || 0) + 1), many, pOf, t, e: pr.effect, L, n: pr.counts && fin(pr.counts.pairs) ? pr.counts.pairs : pr.groups[0].n,
      sig: !!t && fin(t.p) && t.p < (t.alpha || 0.05) };
  }
  const ci95 = tr => tr('95% CI').replace(' ', NB);   /* kept on one line */
  const ci = (x, c, tr) => ci95(tr) + ' ' + num(c[0], x.d) + ' ' + tr('to') + ' ' + num(c[1], x.d);
  /* the sentences: whether one method reads higher on average (the bias and its test), then the limits of agreement */
  /* plain: the Result page's words (job plain-words, 6 Dec 2026): the bias with its CI and P; the method's name and t are in All the
     details. The report keeps the full words. */
  function words(x, tr, sym = s => s, plain) {
    const v = { a: x.a.name, b: x.b.name }, way = x.sig && x.e.estimate !== 0;
    const lead = !way ? tr('{b} and {a} did not differ significantly on average', v) : x.e.estimate > 0 ? tr('{b} read higher than {a} on average', v) : tr('{b} read lower than {a} on average', v);
    const dif = tr('mean difference, {b} minus {a}: {d}{u}, {ci}', { a: v.a, b: v.b, d: num(x.e.estimate, x.d), u: x.u, ci: ci(x, x.e.ci, tr) });
    const first = R.sciLine(lead, '(' + dif + (plain ? '' : ', ' + tr('{t}({df}) = {x}', { t: sym('t'), df: x.t.df, x: num(x.t.value, 2) })) + ', ' + tr('{P} = {p}', { P: sym('P'), p: x.pOf(x.t) }) + ')');
    const r2 = c => num(c[0], x.d) + ' ' + tr('to') + ' ' + num(c[1], x.d);   /* plain: 25 words or fewer (job plain-words, 6 Dec 2026) */
    if (plain) return [R.P.bound(first), tr('95% limits of agreement: {lo} to {hi}{u} ({ci} of the lower limit {cl}, of the upper {ch}).', { lo: num(x.L.lower.estimate, x.d), hi: num(x.L.upper.estimate, x.d), u: x.u, ci: ci95(tr), cl: r2(x.L.lower.ci), ch: r2(x.L.upper.ci) })];
    const second = tr('95% limits of agreement: {lo} to {hi}{u} ({cl} for the lower limit, {ch} for the upper).', { lo: num(x.L.lower.estimate, x.d), hi: num(x.L.upper.estimate, x.d), u: x.u, cl: ci(x, x.L.lower.ci, tr), ch: ci(x, x.L.upper.ci, tr) });
    return [R.P.bound(first), second];
  }
  /* the table: each method's own mean and SD (the bias and the limits are in the sentences) */
  const withUnit = (s, u) => (u ? s + ' (' + u + ')' : s);
  function tableData(x, tr, n) {
    const gs = x.pr.groups, names = [x.a, x.b];
    return { head: [tr('Method'), ...(n ? ['n'] : []), tr('Mean'), tr('SD')], rows: gs.map((g, i) => [withUnit(names[i].name, names[i].unit), ...(n ? [String(g.n)] : []), num(g.mean, x.d), num(g.sd, x.d)]) };
  }
  /* the checks: the shape of the differences, and whether the difference changes with the size of the measurement */
  function checkRows(x, tr, sym = s => s, page = false) {
    const cs = x.pr.checks || [], sw = cs.find(c => c.method === 'shapiro_wilk'), pb = cs.find(c => c.id === 'proportional_bias'), P = c => tr('{P} = {p}', { P: sym('P'), p: page ? R.P.main(Number.isFinite(c.p) && c.p >= 0.001 ? R.P.two(c.p) : x.pOf(c)) : x.pOf(c) });
    const shape = !sw ? tr('not judged') : sw.outcome === 'not_run' ? tr('not judged: with {n} pairs they cannot be told from a normal distribution; at least {need} are needed', { n: sw.n, need: sw.needs })
      : fin(sw.value) ? (sw.outcome === 'no_departure' ? tr('consistent with a normal distribution') : tr('evidence that they depart from a normal distribution, so the limits of agreement may not hold 95% of the differences'))
        + ' (' + tr('Shapiro-Wilk') + ' ' + sym('W') + NB + '=' + NB + num(sw.value, 2) + ', ' + P(sw) + ')' : tr('not judged');
    const trend = !pb || !fin(pb.p) ? tr('not judged') : (pb.outcome === 'trend' ? tr('the difference changes with the size of the measurement, so one bias and one pair of limits do not describe every size') : tr('the difference did not change significantly with the size of the measurement'))
      + ' (' + tr('slope {s}, 95% CI {lo} to {hi}', { s: num(pb.value, 3), lo: num(pb.ci[0], 3), hi: num(pb.ci[1], 3) }) + ', ' + P(pb) + ')';
    return [[tr('Shape of the differences'), R.P.bound(shape)], [tr('Difference against size'), R.P.bound(trend)]];
  }
  /* the engine's check fixed in advance: the same analysis on the log scale, as ratios (only when every value is above zero) */
  function logRows(x, tr) {
    const s = x.pr.sensitivity, r = s && s.id === 'log_scale' ? s.result : null;
    if (!r || !r.effect || !r.limits) return [];
    const q = v => num(v, 3), c = e => q(e.estimate) + ' (' + ci95(tr) + ' ' + q(e.ci[0]) + ' ' + tr('to') + ' ' + q(e.ci[1]) + ')';
    return [[tr('On the log scale: ratio, {b} to {a}', { a: x.a.name, b: x.b.name }), c(r.effect)], [tr('On the log scale: limits of agreement of the ratio'), q(r.limits.lower.estimate) + ' ' + tr('to') + ' ' + q(r.limits.upper.estimate)]];
  }

  /* ---------------- the figure: the difference against the mean, with the bias, the limits and their intervals ---------------- */
  const item = (x, tr, size) => ({ description: Object.assign({ graph: 'agreement', key: { show: false } }, size ? { size } : {}),
    data: { ba: { points: x.pr.points, meanDiff: x.e.estimate, ciMeanDiff: x.e.ci, limits: [x.L.lower.estimate, x.L.upper.estimate], ciLowerLimit: x.L.lower.ci, ciUpperLimit: x.L.upper.ci },
      xTitle: withUnit(tr('Mean of the two methods'), x.unit), yTitle: withUnit(tr('Difference'), x.unit) } });
  const caption = (x, tr, one) => tr('Difference, {b} minus {a}, against the mean of the two methods (n = {n} {many}). Each dot is one {one}. Solid line: the bias. Dashed lines: the 95% limits of agreement. Shaded: the 95% CI of each.',
    { a: x.a.name, b: x.b.name, n: x.n, many: x.many, one });
  function drawn(kit, x, one) {
    const { el, tr } = kit, F = kit.root.TallyFigures;
    if (!F || !F.make) return el('div', { class: 'rfig' }, el('p', { class: 'later-note', text: tr('The figure code is not in this page.') }));
    if (!F.make.preset && kit.root.TALLY_FIGURE_PRESET) F.make.preset = kit.root.TALLY_FIGURE_PRESET;
    const it = item(x, tr), r = F.make(it.description, it.data);
    if (!r.ok) return el('div', { class: 'rfig' }, el('p', { class: 'qerr', text: R.figureWords(r.reason, tr) }));
    return el('figure', { class: 'rfig' }, el('div', { class: 'svgbox', svg: r.svg }), el('figcaption', {}, el('b', { text: tr('Figure 1.') + ' ' }), caption(x, tr, one)), kit.editLink());
  }

  /* ---------------- the Result page ---------------- */
  const pPage = t => R.P.text(t.p, t.shown, t.belowFloor);
  const ofPage = (p, kit) => { const R0 = p.result, D = R0.data; return facts(R0.primary.result, split(D.measureCol), split(D.groupCol), D.decimals, kit.PL().subj(p.plan.answers).many, pPage); };
  const tableEl = (el, t) => el('table', { class: 'rtab' }, el('thead', {}, el('tr', {}, t.head.map(h => el('th', { text: h })))), el('tbody', {}, t.rows.map(r => el('tr', {}, r.map(c => el('td', { text: c }))))));
  function view(p, kit) {
    const { el, tr } = kit, x = ofPage(p, kit);
    const checks = checkRows(x, tr, undefined, true).map(([k, v]) => el('p', { class: 'rcheck' }, el('b', { text: k + ': ' }), v + '.'));
    return { words: words(x, tr, undefined, true), table: el('div', { class: 'rbody' }, tableEl(el, tableData(x, tr)), el('h3', { class: 'checks', text: tr('Checks') }), ...checks), figure: drawn(kit, x, kit.PL().subj(p.plan.answers).one) };
  }
  function details(p, kit) {
    const { el, tr, trn, kv } = kit, x = ofPage(p, kit);
    const data = [el('h3', { text: tr('Descriptives') }), tableEl(el, tableData(x, tr, true))];
    const test = [el('h3', { text: tr('Test') }),
      kv([[tr('Test'), tr('Bland-Altman analysis; t test of the mean difference against zero, two-sided')], [tr('Statistic'), 't(' + x.t.df + ') = ' + num(x.t.value, 2)], [tr('P value'), pPage(x.t)], [tr('Significance level'), String(x.t.alpha)]]),
      el('h3', { text: tr('Estimate') }),
      kv([[tr('Bias, {b} minus {a}', { a: x.a.name, b: x.b.name }), num(x.e.estimate, x.d) + x.u + ', ' + ci(x, x.e.ci, tr)], [tr('SD of the differences'), num(x.L.sd, x.d) + x.u],
        [tr('Lower limit of agreement'), num(x.L.lower.estimate, x.d) + x.u + ', ' + ci(x, x.L.lower.ci, tr)], [tr('Upper limit of agreement'), num(x.L.upper.estimate, x.d) + x.u + ', ' + ci(x, x.L.upper.ci, tr)],
        [tr('Limits of agreement'), tr('bias ± {k} SD of the differences', { k: num(x.L.k, 2) })], ...logRows(x, tr)]),
      el('h3', { text: tr('Checks') }), kv(checkRows(x, tr))];
    return { data, test, analysed: trn(x.n, '1 pair', '{n} pairs') };
  }

  /* ---------------- the report's words (report-writer.js, report-page.js; families/registry.js report) ---------------- */
  const mark = s => '\u0001' + s + '\u0002';
  const italic = s => String(s).split(/\u0001([^\u0002]*)\u0002/).map((t, i) => (i % 2 ? { text: t, italic: true } : t)).filter(t => t !== '');
  /* the facts of the report's own result c: the first measurement column is the method compared against, as on the Result page */
  function ofReport(c, kit) {
    const m = c.measures[0], r = m && c.results[m.key], pr = r && r.primary && r.primary.result;
    if (!pr || !pr.ok) return null;
    const g = r.input.groups, x = facts(pr, split(g[0].name), split(g[1].name), m.decimals, c.many, t => kit.fmtP(t.p));
    return Object.assign(x, { m, r, left: (r.unit && fin(r.unit.leftMissing) ? r.unit.leftMissing : 0) + (pr.counts && fin(pr.counts.lostPairs) ? pr.counts.lostPairs : 0) });
  }
  const leftWords = (k, c, tr) => (k === 1 ? tr('1 {one} was left out because a value was missing.', { one: c.one }) : tr('{n} {many} were left out because a value was missing.', { n: k, many: c.many }));
  const report = {
    about: (tid, prim, groups, { tr }) => ({ rank: false, control: '', testThe: tr('the Bland-Altman analysis'), testName: tr('Bland-Altman analysis'), units: prim && prim.counts && fin(prim.counts.pairs) ? prim.counts.pairs : undefined }),
    pairs: () => [],
    rankWay: () => undefined,
    overall: () => [],
    testRow: (c, nP, { tr }) => tr('Bland-Altman analysis: the mean difference between the two methods (the bias) with its 95% CI and a two-sided t test against zero, and the 95% limits of agreement (bias ± 1.96 SD of the differences), each with its 95% CI. A correlation would show only that the two rise together, not that they agree'),
    shapeRow: () => '',
    effectRows: () => [],
    checkName: () => null,
    checkShort: () => null,
    checkOverall: () => [],
    figure: () => ({ rank: false, welchPairs: false }),
    how(c, kit) {
      const { tr } = kit, x = ofReport(c, kit); if (!x) return null;
      return { question: tr('How closely {a} and {b} agree in the {many}', { a: x.a.name, b: x.b.name, many: c.many }),
        unit: [tr('Measurements and unit'), tr('{x} and {y}, both measured on each of {n} {many}.', { x: x.a.name, y: x.b.name, n: x.n, many: c.many }) + ' ' +
          (c.alone ? tr('Each {one} was {kept} alone; thus, each {one} is the experimental unit', { one: c.one, kept: c.kept }) : tr('How the {many} were housed is not known, so whether one could affect another is not known', { many: c.many }))] };
    },
    /* Figure 1: the Result page's plot (the figure code's 'agreement' graph), set out by the report page's panel */
    draw(c, pageW, kit) {
      const { tr, panel } = kit, m = c.plan.measures[0], r = m && c.results[m.key], pr = r && r.primary && r.primary.result, g = r && r.input && r.input.groups;
      if (!pr || !pr.ok || !g || g.length !== 2 || typeof panel !== 'function') return { ok: false, reason: tr('no figure is drawn for this test') };
      return panel([item(facts(pr, split(g[0].name), split(g[1].name), m.decimals, '', () => ''), tr, { h: 60, w: 116 })]);
    },
    section(id, c, kit) {
      const { tr, row, cap } = kit, x = ofReport(c, kit);
      if (!x) return null;
      const sym = s => mark(s);
      if (id === 'methods') {
        const pl = c.plan, who = c.who, n = Number.isFinite(c.data.entered) ? c.data.entered : x.n + x.left;
        const v = { n, who, latin: pl.latin ? kit.I(pl.latin) : '', ids: c.data.ids || '', x: x.a.name, y: x.b.name };
        const first = kit.rich(pl.latin && c.data.ids ? '{n} {who} ({latin}; {ids}) were studied. {x} and {y} were measured on each.' : pl.latin ? '{n} {who} ({latin}) were studied. {x} and {y} were measured on each.'
          : c.data.ids ? '{n} {who} ({ids}) were studied. {x} and {y} were measured on each.' : '{n} {who} were studied. {x} and {y} were measured on each.', v);
        const unitS = c.alone ? tr('Each {one} was {kept} alone, so the {one} was the unit of analysis.', { one: c.one, kept: c.kept }) : tr('The analysis treated each row as an independent observation. Check that the rows represent separate experimental units.');
        const used = n > x.n ? tr('{used} of {all} {many} had both measurements and were used; the others are described in the supplementary information.', { used: x.n, all: n, many: c.many }) : tr('All {n} {many} had both measurements and were used.', { n: x.n, many: c.many });
        const again = kit.runsLine(c.data.runs);
        return { id: 'methods', heading: tr('Methods'), paragraphs: [kit.merge([...first, ' ' + [unitS, used].join(' ')])].concat(again ? [again] : []) };
      }
      if (id === 'results') {
        const t = tableData(x, tr), w = words(x, tr, sym);
        const n = x.left ? tr('{n} complete pairs were analysed; {left}', { n: x.n, left: leftWords(x.left, c, tr) }) : tr('{n} complete pairs were analysed.', { n: x.n });
        return { id: 'results', heading: tr('Results'), tables: [{ columns: t.head, rows: t.rows }], paragraphs: [italic(kit.bound([...w, n].join(' '))), tr('How the test was chosen, the checks and the methods are in the supplementary information.')], screenOnly: [1] };
      }
      if (id === 'figure') return { label: tr('Figure 1.'), caption: caption(x, tr, c.one) };
      if (id === 'checks') {
        const marked = (Array.isArray(c.data.leftOut) ? c.data.leftOut : []).map(q => tr('{id}: left out, because {why}', { id: q.id || tr('not known'), why: R.reasonOf(q.reason, tr) }));
        const missing = !x.left && !marked.length ? tr('None: all {n} {many} have both measurements, and all were used', { n: x.n, many: c.many })
          : [x.left ? cap(leftWords(x.left, c, tr)) : '', marked.join('; ') + (marked.length ? '.' : ''), tr('The analysis used the {n} complete pairs; nothing was filled in or estimated', { n: x.n })].filter(Boolean).join(' ');
        return { id: 'checks', heading: tr('Assumption checks and what was found'), rows: [
          row(tr('Independence'), c.alone ? tr('Each {one} was {kept} alone. No averaging was needed; the {one} is the unit', { one: c.one, kept: c.kept })
            : tr('Not known: how the {many} were housed was not entered. The analysis treats each {one} as one independent value; if they shared a container, the container should be the unit', { many: c.many, one: c.one })),
          ...checkRows(x, tr, sym).map(([k, v]) => row(k, italic(kit.bound(cap(v))))), row(tr('Missing values'), missing)] };
      }
      if (id === 'effect') {
        const e = (est, c2) => num(est, x.d) + x.u + ' (' + ci(x, c2, tr) + ')';
        return { id: 'effect', heading: tr('Effect sizes'), rows: [row(tr('Bias, {b} minus {a}', { a: x.a.name, b: x.b.name }), e(x.e.estimate, x.e.ci)), row(tr('SD of the differences'), num(x.L.sd, x.d) + x.u),
          row(tr('Lower limit of agreement'), e(x.L.lower.estimate, x.L.lower.ci)), row(tr('Upper limit of agreement'), e(x.L.upper.estimate, x.L.upper.ci)), ...logRows(x, tr).map(([k, v]) => row(k, v))] };
      }
      if (id === 'data') {
        const e2 = Number.isFinite(c.data.entered) ? c.data.entered : null;
        return { id: 'data', heading: tr('Data used'), rows: [row(cap(c.many), e2 == null ? tr('{n} analysed; how many were entered is not known', { n: x.n })
          : tr('{e} entered{ids}; {used} with both measurements analysed', { e: e2, ids: c.data.ids ? tr(' ({ids})', { ids: c.data.ids }) : '', used: e2 === x.n ? tr('all {n}', { n: x.n }) : String(x.n) }))] };
      }
      return null;
    },
  };

  R.register({ id: 'blandaltman', tests: TESTS, names: NAMES, fits, runs, view, details, plans, planWords, planCompares, planCount, plannedAs, gather, screen, report });
})(typeof window !== 'undefined' ? window : globalThis);
