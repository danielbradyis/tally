// The kappa family (job fam-4, 29 Nov 2026): the agreement of two raters who each put every unit in a category. Cohen's kappa for
// categories without an order, and weighted kappa (linear weights, as planned) for an ordered score, where a near miss counts as
// part agreement. The data are two columns, one per rater (input kind 'variables'). The engine (A.kappa, A.wkappa) gives the
// agreement table, kappa with its 95% CI (Fleiss, Cohen and Everitt 1969; the interval is not cut off at 1), the z test against
// agreement by chance alone, and for weighted kappa the same with quadratic weights as its check fixed in advance. Numbers come only
// from the engine; this file counts the units on which the two agree exactly (the table's diagonal). A unit without both ratings is
// left out whole by the hand-over and counted. The figure is the agreement table, drawn here (an SVG string; every name from a
// file is escaped). The contract: families/registry.js. MIT License, Copyright (c) 2026 Daniel Brady.
(function (root) {
  'use strict';
  const R = root.TallyResultFamilies || (typeof module === 'object' && module.exports && typeof require === 'function' ? require('./registry.js') : null);
  if (!R) return;
  const TESTS = { kappa: { input: { kind: 'variables' }, extra: [], report: true }, wkappa: { input: { kind: 'variables' }, extra: [], report: true } };
  const NAMES = { kappa: "Cohen's kappa", wkappa: 'Weighted kappa' };
  const NB = '\u00a0', MAX_LEVELS = 12;
  const fin = v => typeof v === 'number' && Number.isFinite(v);
  const num = (v, d) => { if (!fin(v)) return ''; const s = v.toFixed(d); return (/^-0\.?0*$/.test(s) ? s.slice(1) : s).replace('-', '−'); };
  const colName = s => String(s == null ? '' : s).replace(/[\u0001\u0002]/g, '').replace(/\s*\([^)]*\)\s*$/, '').trim();
  const blank = v => v === null || v === undefined || String(v).trim() === '';

  /* ---------------- the engine ---------------- */
  /* input: [{ name, values }, { name, values }], place i the same unit under both raters; options.levels: the order of a score */
  async function runs(A, id, input, options, unit, call) { return { primary: await call(A, id, input, options), robustness: [], power: null, means: [] }; }
  const fits = (id, input) => {
    if (!Array.isArray(input)) return 'test_not_in_adapter';
    if (input.length !== 2) return 'test_needs_two_variables';
    if (!input.every(g => g && Array.isArray(g.values))) return 'group_without_answers';
    if (input[0].values.length !== input[1].values.length) return 'unaligned_pairs';
    /* the agreement table is drawn cell by cell: more categories than it can show are refused, with the reason */
    return new Set(input.flatMap(g => g.values.filter(v => !blank(v)).map(String))).size > MAX_LEVELS ? 'more_than_12_categories' : null;
  };
  const plans = c => !c.summary && !c.start && !(Array.isArray(c.blocks) ? c.blocks.length : c.blocks) && !c.sexWithin && !c.log && !c.reps && !c.period && !c.mixed && !c.family && !c.slope;
  const planWords = (id, o, tr) => (id === 'kappa' ? tr("Cohen's kappa, with a two-sided test against agreement by chance alone") : id === 'wkappa' ? tr('Weighted kappa with linear weights, with a two-sided test against agreement by chance alone') : '');
  /* the question flow's chooser names weighted kappa with its weights (tools/session-tester/observed.js row 39): the test it runs as chosen (registry.js named) */
  const named = id => (id === 'wkappa' ? ['Weighted kappa (linear weights)'] : []);
  const planCompares = () => ({ control: '', pairs: 1 });
  const planCount = (id, { alpha }, tr) => ({ level: tr('Significance level {a}, one test of the agreement', { a: alpha }), comparisons: tr('One test of the agreement') });
  /* the engine ran the planned kappa (the planned weights) and, where kappa can be tested, tested it two-sided at the planned level */
  const plannedAs = (an, pr) => !!pr && !!pr.effect && pr.effect.kind === 'kappa' && pr.weights === (an.id === 'wkappa' ? 'linear' : 'none') && (!pr.test || (pr.test.alpha === an.alpha && pr.test.sided === 'two'));

  /* ---------------- the datasheet: two ratings of each unit ---------------- */
  function gather({ t, X, a, labels, groupNames }, { tr, root: W }) {
    const cols = t.cols.map(c => ({ name: c.name, cells: c.cells.slice(0, t.rows) })), need = { reason: tr('Mark two rating columns in the datasheet, one for each rater.') };
    const w = W.TallyHandover.find({ cols, labels, options: {} });
    if (!w.ok || w.measures.length < 2) return need;
    const [jx, jy] = w.measures, id = w.id, cell = (j, r) => String(t.cols[j].cells[r] == null ? '' : t.cols[j].cells[r]).trim(), rows = [];
    for (let r = 0; r < t.rows; r++) {
      const x = cell(jx, r), y = cell(jy, r);
      if (!x && !y) continue;
      const lab = (labels.sheet.left || []).find(q => q.row === r && (q.col === undefined || q.col === jx || q.col === jy || (id >= 0 && q.col === id)));
      const mk = X.mark(t, r, jx) || X.mark(t, r, jy) || (id >= 0 ? X.mark(t, r, id) : null) || (lab ? { kind: 'out', text: lab.text || '' } : null);
      rows.push({ row: r, id: id >= 0 ? cell(id, r) : String(r + 1), group: '', value: x && y ? x + '\t' + y : '', holder: '', mark: mk && (mk.kind === 'out' || mk.kind === 'died') ? mk : null });
    }
    return { sheet: { cols, labels }, rows, order: groupNames, measure: t.cols[jy].name, unit: '', unitShort: '', groupCol: t.cols[jy].name, measureCol: t.cols[jx].name, decimals: 0, others: w.measures.slice(2).map(j => t.cols[j].name), holder: '' };
  }
  function screen(d, an, { tr, trn, PL }) {
    const live = d.rows.filter(r => !r.mark && r.value !== ''), out = d.rows.filter(r => r.mark && r.mark.kind === 'out').length, died = d.rows.filter(r => r.mark && r.mark.kind === 'died').length;
    const ids = live.map(r => r.id), unique = new Set(ids).size === ids.length, s = PL().subj({}), score = an && an.id === 'wkappa';
    const cats = new Set(live.flatMap(r => r.value.split('\t'))).size;
    return { card: tr('Compare two raters'), title: tr('Compare two raters'),
      heads: [tr('Columns'), tr('Pairs'), tr('Values'), tr('Left out or died')],
      cells: [d.measureCol + ', ' + d.groupCol, String(live.length), score ? tr('Scores in order') : tr('Categories'), [out ? trn(out, '1 left out', '{n} left out') : '', died ? trn(died, '1 died', '{n} died') : ''].filter(Boolean).join(', ') || tr('None')],
      checks: [[live.length >= 2, tr('Both ratings of each {one}', { one: s.one })], [unique, tr('One pair of ratings per {one}', { one: s.one })], [cats <= MAX_LEVELS, tr('No more than {n} categories', { n: MAX_LEVELS })]] };
  }

  /* ---------------- the facts of a result, for the page and the report alike ---------------- */
  /* pr: the engine's result; a, b: the first and second rater's column; notes: the hand-over's (the words of a score, in order); pOf(t): a P as the caller writes it */
  function facts(pr, T, a, b, notes, one, many, pOf) {
    const tb = pr.table, said = (Array.isArray(notes) ? notes : []).find(q => q && q.code === 'scores_read_in_order' && Array.isArray(q.value));
    const levels = tb.levels.map((l, i) => (said && said.value[i] !== undefined && tb.levels.length === said.value.length ? String(said.value[i]) : String(l)));
    const n = pr.counts && fin(pr.counts.pairs) ? pr.counts.pairs : tb.counts.reduce((s, r) => s + r.reduce((u, v) => u + v, 0), 0);
    return { pr, T, a: colName(a), b: colName(b), levels, counts: tb.counts, n, same: tb.counts.reduce((s, r, i) => s + r[i], 0), one, many, pOf, e: pr.effect, t: pr.test,
      sig: !!pr.test && fin(pr.test.p) && pr.test.p < (pr.test.alpha || 0.05), weights: pr.weights };
  }
  const kLead = (x, tr) => (x.T === 'wkappa' ? (x.weights === 'quadratic' ? tr('quadratically weighted') : tr('linearly weighted')) + ' ' : tr("Cohen's") + ' ');
  const kName = (x, tr) => (x.T === 'wkappa' ? (x.weights === 'quadratic' ? tr('weighted kappa, quadratic weights') : tr('weighted kappa, linear weights')) : tr("Cohen's kappa"));
  const ci = (e, tr) => (e && Array.isArray(e.ci) && fin(e.ci[0]) && fin(e.ci[1]) ? tr('95% CI').replace(' ', NB) + ' ' + num(Math.max(-1, e.ci[0]), 2) + ' ' + tr('to') + ' ' + num(Math.min(1, e.ci[1]), 2) : '');   /* shown cut at the limits of kappa; the engine's interval is not cut */
  /* the sentences: on how many units the two agree, then kappa and whether that is more than chance alone would give */
  /* plain: the Result page's words (job plain-words, 6 Dec 2026): kappa with its CI and P; its name, the weights and z are in All the
     details. The report keeps the full words. */
  function words(x, tr, sym = s => s, plain) {
    const v = { a: x.a, b: x.b, m: x.same, n: x.n, many: x.n === 1 ? x.one : x.many }, why = x.pr.reason;
    const pc = num(x.same / x.n * 100, 0);   /* the share of exact matches, from the two counts shown; the weighted observed agreement is named apart */
    const first = x.T === 'wkappa' ? tr('{a} and {b} gave the same score to {m} of {n} {many} ({pc}%; weighted observed agreement {w}%).', Object.assign({ pc, w: num(x.pr.agreement.observed * 100, 0) }, v))
      : tr('{a} and {b} agreed on {m} of {n} {many} ({pc}%).', Object.assign({ pc }, v));
    if (why === 'expected_agreement_is_1') return [first, tr('Kappa could not be calculated, because both raters used the same single category throughout.')];
    if (why === 'one_rater_used_one_category') return [first, tr('Kappa is 0 and is not tested: one of the two used a single category throughout.')];
    const k = sym('κ') + NB + '=' + NB + num(x.e.estimate, 2) + (ci(x.e, tr) ? ', ' + ci(x.e, tr) : '');
    if (!x.t) return [first, tr('{name}: {k}. It is not tested: the two shared no category.', { name: kName(x, tr).replace(/^./, c => c.toUpperCase()), k })];
    const lead = !x.sig || x.e.estimate === 0 ? tr('Agreement did not differ significantly from that expected by chance') : x.e.estimate > 0 ? tr('Agreement exceeded that expected by chance') : tr('Agreement was below that expected by chance');
    const pr = tr('{P} = {p}', { P: sym('P'), p: x.pOf(x.t) });
    if (plain) return [first, R.P.bound(R.sciLine(lead, `(${sym('κ')}${NB}=${NB}${num(x.e.estimate, 2)}, ${ci(x.e, tr) ? ci(x.e, tr) + ', ' : ''}${pr})`))];
    return [first, R.P.bound(R.sciLine(lead, '(' + kLead(x, tr) + k + ', ' + tr('{z} = {x}', { z: sym('z'), x: num(x.t.value, 2) }) + ', ' + pr + ')'))];
  }
  /* the agreement table: the first rater in rows, the second in columns */
  const tableData = (x, tr) => ({ head: [tr('{a} (rows), {b} (columns)', { a: x.a, b: x.b }), ...x.levels], rows: x.levels.map((l, i) => [l, ...x.counts[i].map(String)]) });
  function checkRows(x, tr) {
    const c = (x.pr.checks || []).find(q => q.id === 'pairs');
    return c ? [[tr('Number of pairs'), c.outcome === 'few_pairs_interval_approximate' ? tr('{n}, fewer than {min}, so the interval is approximate', { n: c.value, min: c.threshold }) : tr('{n}, enough for the interval', { n: c.value })]] : [];
  }
  /* what kappa is made of, and for weighted kappa its check fixed in advance (the other weights) */
  function estRows(x, tr, sym = s => s) {
    const w = x.T === 'wkappa', ag = x.pr.agreement, rows = [];
    if (fin(x.e.estimate)) rows.push([w ? tr('Weighted kappa (linear weights)') : tr("Cohen's kappa"), num(x.e.estimate, 3) + (ci(x.e, tr) ? ', ' + ci(x.e, tr) : '')]);
    if (fin(x.e.se)) rows.push([tr('Standard error'), num(x.e.se, 3)]);
    if (ag) rows.push([w ? tr('Weighted agreement, observed') : tr('Agreement, observed'), num(ag.observed, 3)], [w ? tr('Weighted agreement, expected by chance') : tr('Agreement, expected by chance'), num(ag.expected, 3)]);
    if (ci(x.e, tr)) rows.push([tr('Interval method'), tr('Fleiss, Cohen and Everitt (1969); shown cut at −1 and 1, the limits of kappa; the engine’s own value is not cut')]);
    if (w && x.e.scores) rows.push([tr('Steps between scores'), x.e.scores === 'levels_given' ? tr('the scale as labelled in the datasheet') : x.e.scores === 'whole_integer_scale' ? tr('every whole number from the lowest to the highest score used') : tr('the scores that were used')]);
    const s = x.pr.sensitivity, r = s && s.id === 'quadratic_weights' ? s.result : null;
    if (r && r.effect) rows.push([tr('With quadratic weights'), R.P.bound(sym('κ') + NB + '=' + NB + num(r.effect.estimate, 2) + (ci(r.effect, tr) ? ', ' + ci(r.effect, tr) : '') + (r.test ? '; ' + tr('{P} = {p}', { P: sym('P'), p: x.pOf(r.test) }) : ''))]);
    return rows;
  }

  /* ---------------- the figure: the agreement table, the cells on which the two agree outlined ---------------- */
  const esc = s => String(s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]|[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g, '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const cut = (s, n) => { s = String(s); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
  const INK = '#1d2b3a', BLUE = '#0072B2';
  function chart(x, tr) {
    const k = x.levels.length, X0 = 112, Y0 = 62, S = Math.min(56, 264 / k), W = X0 + k * S + 14, H = Y0 + k * S + 12, max = Math.max(1, ...x.counts.flat()), fs = k > 8 ? 12 : 15;
    const T = (px, py, t, o) => '<text x="' + px.toFixed(1) + '" y="' + py.toFixed(1) + '" font-size="' + fs + '" fill="' + INK + '"' + (o || '') + '>' + esc(t) + '</text>';
    let s = T(X0 + k * S / 2, 18, cut(x.b, 34), ' text-anchor="middle"') + '<text transform="translate(16 ' + (Y0 + k * S / 2).toFixed(1) + ') rotate(-90)" text-anchor="middle" font-size="' + fs + '" fill="' + INK + '">' + esc(cut(x.a, 30)) + '</text>';
    x.levels.forEach((l, i) => { s += T(X0 + (i + 0.5) * S, Y0 - 8, cut(l, k > 6 ? 5 : 8), ' text-anchor="middle"') + T(X0 - 8, Y0 + (i + 0.5) * S + fs / 3, cut(l, 9), ' text-anchor="end"'); });
    x.counts.forEach((r, i) => r.forEach((v, j) => {
      const px = X0 + j * S, py = Y0 + i * S, dark = v / max > 0.55;
      s += '<rect x="' + px.toFixed(1) + '" y="' + py.toFixed(1) + '" width="' + S.toFixed(1) + '" height="' + S.toFixed(1) + '" fill="' + BLUE + '" fill-opacity="' + (0.85 * v / max).toFixed(3) + '" stroke="' + INK + '" stroke-width="' + (i === j ? 2.4 : 0.6) + '"' + (i === j ? ' data-agree="1"' : '') + '/>'
        + T(px + S / 2, py + S / 2 + fs / 3, v, ' text-anchor="middle"' + (dark ? ' style="fill:#fff"' : ''));
    }));
    return '<svg viewBox="0 0 ' + W.toFixed(0) + ' ' + H.toFixed(0) + '" font-family="Lexend,sans-serif" role="img" aria-label="' + esc(tr('Agreement table of {a} and {b}', { a: x.a, b: x.b })) + '">' + s + '</svg>';
  }
  const caption = (x, tr) => tr('Agreement table of {a} (rows) and {b} (columns): the number of {many} in each pair of ratings (n = {n}). Outlined cells: the two agree.', { a: x.a, b: x.b, many: x.many, n: x.n });
  function figure(x, kit) {
    const { el, tr } = kit;
    return el('figure', { class: 'rfig' }, el('div', { class: 'svgbox', svg: chart(x, tr) }), el('figcaption', {}, el('b', { text: tr('Figure 1.') + ' ' }), caption(x, tr)), kit.editLink());
  }

  /* ---------------- the Result page ---------------- */
  const pPage = t => R.P.text(t.p, t.shown, t.belowFloor);
  function ofPage(p, kit) { const R0 = p.result, D = R0.data, s = kit.PL().subj(p.plan.answers); return facts(R0.primary.result, R0.primary.test, D.measureCol, D.groupCol, R0.handover && R0.handover.notes, s.one, s.many, pPage); }
  const tableEl = (el, t) => el('table', { class: 'rtab' }, el('thead', {}, el('tr', {}, t.head.map(h => el('th', { text: h })))), el('tbody', {}, t.rows.map(r => el('tr', {}, r.map((c, i) => el(i ? 'td' : 'th', { text: c }))))));
  function view(p, kit) {
    const { el, tr } = kit, x = ofPage(p, kit), cs = checkRows(x, tr);
    return { words: words(x, tr, undefined, true), table: el('div', { class: 'rbody' }, tableEl(el, tableData(x, tr)), cs.length ? el('h3', { class: 'checks', text: tr('Checks') }) : null, ...cs.map(([k, v]) => el('p', { class: 'rcheck' }, el('b', { text: k + ': ' }), v + '.'))), figure: figure(x, kit) };
  }
  function details(p, kit) {
    const { el, tr, trn, kv } = kit, x = ofPage(p, kit);
    const totals = { head: [tr('Category'), x.a, x.b], rows: x.levels.map((l, i) => [l, String(x.counts[i].reduce((s, v) => s + v, 0)), String(x.counts.reduce((s, r) => s + r[i], 0))]) };
    const data = [el('h3', { text: tr('How often each used each category') }), tableEl(el, totals)];
    const test = [el('h3', { text: tr('Test') }),
      kv([[tr('Test'), x.T === 'wkappa' ? tr('Weighted kappa with linear weights; z test against agreement by chance alone, two-sided') : tr("Cohen's kappa; z test against agreement by chance alone, two-sided")],
        x.t ? [tr('Statistic'), 'z = ' + num(x.t.value, 2)] : null, x.t ? [tr('P value'), pPage(x.t)] : null, x.t ? [tr('Significance level'), String(x.t.alpha)] : null]),
      el('h3', { text: tr('Estimate') }), kv(estRows(x, tr)),
      ...(checkRows(x, tr).length ? [el('h3', { text: tr('Checks') }), kv(checkRows(x, tr))] : [])];
    return { data, test, analysed: trn(x.n, '1 pair of ratings', '{n} pairs of ratings') };
  }

  /* ---------------- the report's words (report-writer.js, report-page.js; families/registry.js report) ---------------- */
  const mark = s => '\u0001' + s + '\u0002';
  const italic = s => String(s).split(/\u0001([^\u0002]*)\u0002/).map((t, i) => (i % 2 ? { text: t, italic: true } : t)).filter(t => t !== '');
  function ofReport(c, kit) {
    const m = c.measures[0], r = m && c.results[m.key], pr = r && r.primary && r.primary.result;
    if (!pr || !pr.ok || !pr.table) return null;
    const g = r.input.groups, x = facts(pr, c.test, g[0].name, g[1].name, r.notes, c.one, c.many, t => kit.fmtP(t.p));
    return Object.assign(x, { m, r, left: (r.unit && fin(r.unit.leftMissing) ? r.unit.leftMissing : 0) + (pr.counts && fin(pr.counts.lostPairs) ? pr.counts.lostPairs : 0) });
  }
  const leftWords = (k, c, tr) => (k === 1 ? tr('1 {one} was left out because a rating was missing.', { one: c.one }) : tr('{n} {many} were left out because a rating was missing.', { n: k, many: c.many }));
  const report = {
    about: (tid, prim, groups, { tr }) => ({ rank: false, control: '', testThe: tid === 'wkappa' ? tr('weighted kappa') : tr("Cohen's kappa"), testName: tid === 'wkappa' ? tr('Weighted kappa') : tr("Cohen's kappa"),
      units: prim && prim.counts && fin(prim.counts.pairs) ? prim.counts.pairs : undefined }),
    pairs: () => [],
    rankWay: () => undefined,
    overall: () => [],
    testRow: (c, nP, { tr }) => (c.test === 'wkappa'
      ? tr('Weighted kappa with linear weights, with its 95% CI and a two-sided z test against agreement by chance alone. The scores have an order, so a near miss counts as part agreement and a far miss as less')
      : tr("Cohen's kappa, with its 95% CI and a two-sided z test against agreement by chance alone. It measures how often the two agree beyond the agreement chance alone would give")),
    shapeRow: () => '',
    effectRows: () => [],
    checkName: () => null,
    checkShort: () => null,
    checkOverall: () => [],
    figure: () => ({ rank: false, welchPairs: false }),
    how(c, kit) {
      const { tr } = kit, x = ofReport(c, kit); if (!x) return null;
      return { question: tr('How closely {a} and {b} agree on the {many}', { a: x.a, b: x.b, many: c.many }),
        unit: [tr('Ratings and unit'), tr('{a} and {b} each rated each of {n} {many}.', { a: x.a, b: x.b, n: x.n, many: c.many }) + ' ' +
          (c.alone ? tr('Each {one} was {kept} alone; thus, each {one} is the experimental unit', { one: c.one, kept: c.kept }) : tr('How the {many} were housed is not known, so whether one could affect another is not known', { many: c.many }))] };
    },
    /* Figure 1 for the screen, A4 and Word: the agreement table of the Result page */
    draw(c, pageW, kit) {
      const { tr } = kit, m = c.plan.measures[0], r = m && c.results[m.key], pr = r && r.primary && r.primary.result, g = r && r.input && r.input.groups;
      if (!pr || !pr.ok || !pr.table || !g) return { ok: false, reason: tr('no figure is drawn for this test') };
      const svg = chart(facts(pr, r.primary.test, g[0].name, g[1].name, r.notes, '', '', () => ''), tr), vb = /viewBox="0 0 (\d+) (\d+)"/.exec(svg), w = Math.min(pageW, 90), h = Math.round(w * vb[2] / vb[1] * 10) / 10;
      return { ok: true, svg: svg.replace('<svg viewBox', '<svg width="' + w + 'mm" height="' + h + 'mm" viewBox'), page: { w, h } };
    },
    section(id, c, kit) {
      const { tr, row, cap } = kit, x = ofReport(c, kit);
      if (!x) return null;
      if (id === 'methods') {
        const pl = c.plan, who = c.who, n = Number.isFinite(c.data.entered) ? c.data.entered : x.n + x.left;
        const v = { n, who, latin: pl.latin ? kit.I(pl.latin) : '', ids: c.data.ids || '', a: x.a, b: x.b };
        const first = kit.rich(pl.latin && c.data.ids ? '{n} {who} ({latin}; {ids}) were studied. {a} and {b} each rated every one.' : pl.latin ? '{n} {who} ({latin}) were studied. {a} and {b} each rated every one.'
          : c.data.ids ? '{n} {who} ({ids}) were studied. {a} and {b} each rated every one.' : '{n} {who} were studied. {a} and {b} each rated every one.', v);
        const unitS = c.alone ? tr('Each {one} was {kept} alone, so the {one} was the unit of analysis.', { one: c.one, kept: c.kept }) : tr('The analysis treated each row as an independent observation. Check that the rows represent separate experimental units.');
        const used = n > x.n ? tr('{used} of {all} {many} had both ratings and were used; the others are described in the supplementary information.', { used: x.n, all: n, many: c.many }) : tr('All {n} {many} had both ratings and were used.', { n: x.n, many: c.many });
        const again = kit.runsLine(c.data.runs);
        return { id: 'methods', heading: tr('Methods'), paragraphs: [kit.merge([...first, ' ' + [unitS, used].join(' ')])].concat(again ? [again] : []) };
      }
      if (id === 'results') {
        const t = tableData(x, tr), w = words(x, tr, mark);
        const left = x.left ? [cap(leftWords(x.left, c, tr))] : [];
        return { id: 'results', heading: tr('Results'), tables: [{ columns: t.head, rows: t.rows }], paragraphs: [italic(kit.bound([...w, ...left].join(' '))), tr('How the test was chosen, the checks and the methods are in the supplementary information.')], screenOnly: [1] };
      }
      if (id === 'figure') return { label: tr('Figure 1.'), caption: caption(x, tr) };
      if (id === 'checks') {
        const marked = (Array.isArray(c.data.leftOut) ? c.data.leftOut : []).map(q => tr('{id}: left out, because {why}', { id: q.id || tr('not known'), why: R.reasonOf(q.reason, tr) }));
        const missing = !x.left && !marked.length ? tr('None: all {n} {many} have both ratings, and all were used', { n: x.n, many: c.many })
          : [x.left ? cap(leftWords(x.left, c, tr)) : '', marked.join('; ') + (marked.length ? '.' : ''), tr('The analysis used the {n} complete pairs of ratings; nothing was filled in or estimated', { n: x.n })].filter(Boolean).join(' ');
        return { id: 'checks', heading: tr('Assumption checks and what was found'), rows: [
          row(tr('Independence'), c.alone ? tr('Each {one} was {kept} alone. No averaging was needed; the {one} is the unit', { one: c.one, kept: c.kept })
            : tr('Not known: how the {many} were housed was not entered. The analysis treats each {one} as one independent value; if they shared a container, the container should be the unit', { many: c.many, one: c.one })),
          ...checkRows(x, tr).map(([k, v]) => row(k, v)), row(tr('Missing values'), missing)] };
      }
      if (id === 'effect') return { id: 'effect', heading: tr('Effect sizes'), rows: estRows(x, tr, mark).map(([k, v]) => row(k, italic(kit.bound(v)))) };
      if (id === 'data') {
        const e2 = Number.isFinite(c.data.entered) ? c.data.entered : null;
        return { id: 'data', heading: tr('Data used'), rows: [row(cap(c.many), e2 == null ? tr('{n} analysed; how many were entered is not known', { n: x.n })
          : tr('{e} entered{ids}; {used} with both ratings analysed', { e: e2, ids: c.data.ids ? tr(' ({ids})', { ids: c.data.ids }) : '', used: e2 === x.n ? tr('all {n}', { n: x.n }) : String(x.n) }))] };
      }
      return null;
    },
  };

  R.register({ id: 'kappa', tests: TESTS, names: NAMES, fits, runs, view, details, plans, named, planWords, planCompares, planCount, plannedAs, gather, screen, report });
})(typeof window !== 'undefined' ? window : globalThis);
