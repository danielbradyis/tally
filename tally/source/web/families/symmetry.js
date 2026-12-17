// Bowker's test of symmetry and the Stuart-Maxwell test of marginal homogeneity (job stats-g13-s1, 10 Dec 2026; row 13.9 of docs/STATS-PROGRESS.md):
// each unit put in one of the same set of categories twice (two raters, or before and after on one scale). The engine's symmetry
// (engine/results/symmetry.mjs) on the k x k table of the two ratings: Stuart-Maxwell asks whether the share in each category differs between the
// two (k - 1 df), Bowker whether the changes between each pair of categories are lopsided (k(k - 1) / 2 df); for 2 categories Bowker's is McNemar's
// test without continuity correction. The hand-over reads the two rating columns as Cohen's kappa does (handover.js alignedFamily: categories as
// text, a unit without both ratings left out and counted, several rows of one unit refused, never summarised). This file only counts the table from
// the two lists, each unit once. Chosen from the list only (listOnly). Numbers come only from the engine; the figure is the table, drawn here (an SVG
// string; every name from a file is escaped). MIT License, Copyright (c) 2026 Daniel Brady.
(function (root) {
  'use strict';
  const R = root.TallyResultFamilies || (typeof module === 'object' && module.exports && typeof require === 'function' ? require('./registry.js') : null);
  if (!R) return;
  const TESTS = { symmetry: { input: { kind: 'variables' }, extra: [], report: true } };
  const NAMES = { symmetry: 'Stuart-Maxwell and Bowker tests' };
  const NB = ' ', MAX_LEVELS = 12, NUMERIC = /^\s*[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?\s*$/;
  const fin = v => typeof v === 'number' && Number.isFinite(v);
  const num = (v, d) => { if (!fin(v)) return ''; const s = v.toFixed(d); return (/^-0\.?0*$/.test(s) ? s.slice(1) : s).replace('-', '−'); };
  const colName = s => String(s == null ? '' : s).replace(/[\u0001\u0002]/g, '').replace(/\s*\([^)]*\)\s*$/, '').trim();
  const blank = v => v === null || v === undefined || String(v).trim() === '';
  const REASONS = { no_pairs_off_the_diagonal: 'sym_no_change', fewer_than_2_categories: 'sym_one_category', table_missing: 'sym_layout', table_not_square: 'sym_layout', counts_not_whole_numbers: 'sym_layout' };

  /* ---------------- the engine ---------------- */
  /* the categories in one order for rows and columns: numbers in numeric order, else as first met (the first rating, then the second); the tests do
     not depend on the order, as long as rows and columns share it */
  /* a Set keeps it linear; reading stops one past 12, which fits() refuses */
  function levelsOf(input) {
    const seen = new Set();
    for (const g of input) for (const v of g.values) { const t = String(v); if (!blank(t)) { seen.add(t); if (seen.size > MAX_LEVELS) return [...seen]; } }
    const L = [...seen];
    return L.every(t => NUMERIC.test(t)) ? L.sort((a, b) => Number(a) - Number(b)) : L;
  }
  function tableOf(input) {
    const L = levelsOf(input), at = new Map(L.map((l, i) => [l, i])), T = L.map(() => L.map(() => 0)), a = input[0].values, b = input[1].values;
    for (let i = 0; i < a.length; i++) T[at.get(String(a[i]))][at.get(String(b[i]))]++;
    return { levels: L, table: T };
  }
  async function runs(A, id, input, options, unit, call) {
    const t = tableOf(input), primary = Object.assign(await call(A, 'symmetry', { table: t.table }), { test: id }), q = primary.result;
    if (q && q.ok === false && REASONS[q.reason]) primary.result = Object.assign({}, q, { reason: REASONS[q.reason], engineReason: q.reason });
    else if (q && q.ok) primary.result = Object.assign({}, q, { levels: t.levels, table: t.table });
    return { primary, robustness: [], power: { test: 'power', result: null, reason: 'not_run_for_symmetry' }, means: [] };
  }
  const fits = (id, input) => {
    if (!Array.isArray(input)) return 'test_not_in_adapter';
    if (input.length !== 2) return 'test_needs_two_variables';
    if (!input.every(g => g && Array.isArray(g.values))) return 'group_without_answers';
    if (input[0].values.length !== input[1].values.length) return 'unaligned_pairs';
    return levelsOf(input).length > MAX_LEVELS ? 'more_than_12_categories' : null;
  };
  const plans = c => !c.summary && !c.start && !(Array.isArray(c.blocks) ? c.blocks.length : c.blocks) && !c.sexWithin && !c.log && !c.reps && !c.period && !c.mixed && !c.family && !c.slope;
  const named = (id, c) => [String((c && c.name) || '')];
  const nameOf = (id, tr) => (NAMES[id] ? tr(NAMES[id]) : '');
  const planWords = (id, o, tr) => tr('Stuart-Maxwell test of whether the share in each category changed, with Bowker’s test of symmetry beside it');
  const planCompares = () => ({ control: '', pairs: 1 });
  const planCount = (id, { alpha }, tr) => ({ level: tr('Significance level {a}, each of the two tests', { a: alpha }), comparisons: tr('The two ratings of each unit') });
  const plannedAs = (an, pr) => !!pr && pr.ok === true && pr.analysis === 'symmetry';

  /* ---------------- the datasheet: two ratings of each unit, as families/kappa.js reads them ---------------- */
  function gather({ t, X, labels, groupNames }, { tr, root: W }) {
    const cols = t.cols.map(c => ({ name: c.name, cells: c.cells.slice(0, t.rows) })), need = { reason: tr('Mark two rating columns in the datasheet, one for each rating.') };
    const w = W.TallyHandover.find({ cols, labels, options: {} });
    if (!w.ok || w.measures.length < 2) return need;
    const [jx, jy] = w.measures, id = w.id, cell = (j, r) => String(t.cols[j].cells[r] == null ? '' : t.cols[j].cells[r]).trim(), rows = [];
    for (let r = 0; r < t.rows; r++) {
      const x = cell(jx, r), y = cell(jy, r);
      if (!x && !y) continue;
      const lab = (labels.sheet.left || []).find(q => q.row === r && (q.col === undefined || q.col === jx || q.col === jy || (id >= 0 && q.col === id)));
      const mk = X.mark(t, r, jx) || X.mark(t, r, jy) || (id >= 0 ? X.mark(t, r, id) : null) || (lab ? { kind: 'out', text: lab.text || '' } : null);
      rows.push({ row: r, id: id >= 0 ? cell(id, r) : String(r + 1), group: '', value: x && y ? x : '', pair: x && y ? [x, y] : [], holder: '', mark: mk && (mk.kind === 'out' || mk.kind === 'died') ? mk : null });
    }
    return { sheet: { cols, labels }, rows, order: groupNames, measure: t.cols[jy].name, unit: '', unitShort: '', groupCol: t.cols[jy].name, measureCol: t.cols[jx].name, decimals: 0, others: w.measures.slice(2).map(j => t.cols[j].name), holder: '' };
  }
  function screen(d, an, { tr, trn, PL }) {
    const live = d.rows.filter(r => !r.mark && r.value !== ''), out = d.rows.filter(r => r.mark && r.mark.kind === 'out').length, died = d.rows.filter(r => r.mark && r.mark.kind === 'died').length;
    const ids = live.map(r => r.id), unique = new Set(ids).size === ids.length, s = PL().subj({}), cats = new Set(live.flatMap(r => r.pair)).size;
    return { card: nameOf('symmetry', tr), title: nameOf('symmetry', tr),
      heads: [tr('Columns'), tr('Pairs'), tr('Categories'), tr('Left out or died')],
      cells: [d.measureCol + ', ' + d.groupCol, String(live.length), String(cats), [out ? trn(out, '1 left out', '{n} left out') : '', died ? trn(died, '1 died', '{n} died') : ''].filter(Boolean).join(', ') || tr('None')],
      checks: [[live.length >= 2, tr('Both ratings of each {one}', { one: s.one })], [unique, tr('One pair of ratings per {one}', { one: s.one })], [cats >= 2 && cats <= MAX_LEVELS, tr('From 2 to {n} categories', { n: MAX_LEVELS })]] };
  }

  /* ---------------- the facts of a result ---------------- */
  function facts(pr, a, b, alpha, one, many, pOf) {
    const n = pr.n, same = pr.table.reduce((s, r, i) => s + r[i], 0);
    const sig = t => !!t && fin(t.p) && t.p < alpha;
    return { pr, a: colName(a), b: colName(b), levels: pr.levels, counts: pr.table, n, same, alpha, one, many, pOf, sm: pr.stuartMaxwell, bw: pr.bowker, smSig: sig(pr.stuartMaxwell), bwSig: sig(pr.bowker),
      stuck: stuckOf(pr.table, pr.levels), left: (pr.stuartMaxwellDropped || []).map(i => pr.levels[i]), kept: pr.levels.filter((l, i) => !(pr.stuartMaxwellDropped || []).includes(i)), sparse: sparseOf(pr.table) };
  }
  /* why the Stuart-Maxwell covariance cannot be inverted (ruling of 10 Dec 2026, point 13): a category no unit moved into or out of (its row and column
     off the diagonal all 0); otherwise the categories fall into sets with no unit moving between them (the graph of changes is not connected) */
  function stuckOf(T, L) {
    if (!Array.isArray(T)) return [];
    return L.filter((l, i) => T.every((r, j) => j === i || (r[i] === 0 && T[i][j] === 0)));
  }
  /* Bowker's chi-square is rough when a pair of categories has fewer than 5 changes between them (n_ij + n_ji below 5) */
  function sparseOf(T) {
    if (!Array.isArray(T)) return 0;
    let k = 0; for (let i = 0; i < T.length; i++) for (let j = i + 1; j < T.length; j++) if (T[i][j] + T[j][i] < 5) k++;
    return k;
  }
  const smWhy = (x, tr) => (x.stuck.length ? tr('no {one} moved into or out of {c}', { one: x.one, c: x.stuck.join(', ') })
    : tr('the categories fall into separate sets with no {one} moving between them', { one: x.one }));
  /* the cautions, in words, for the Result page, All the details and the Report alike */
  function cautions(x, tr) {
    const out = x.left.length ? [tr('No {one} moved into or out of {c}, so {c} is left out of the Stuart-Maxwell test, which is worked out on {kept}.', { one: x.one, c: x.left.join(', '), kept: x.kept.length > 1 ? x.kept.slice(0, -1).join(', ') + ' ' + tr('and') + ' ' + x.kept[x.kept.length - 1] : x.kept.join('') })] : [];
    return out.concat(x.sparse ? [tr('Some pairs of categories have fewer than 5 changes between them, so Bowker’s P, from the chi-square approximation, is rough.')] : []);
  }
  const stat = (t, x, sym = s => s) => sym('χ²') + '(' + t.df + ')' + NB + '=' + NB + num(t.statistic, 2) + ', ' + sym('P') + ' = ' + x.pOf(t.p);
  /* the sentences: how many kept their category, then the Stuart-Maxwell test (the shares), then Bowker's (each pair of categories) */
  function words(x, tr, sym = s => s) {
    const v = { a: x.a, b: x.b, m: x.same, n: x.n, many: x.n === 1 ? x.one : x.many };
    const out = [tr('{m} of {n} {many} were in the same category under {a} and {b}.', v)];
    if (x.sm) out.push(R.P.bound((x.smSig ? tr('The share in each category differed between {a} and {b}', v) : tr('The share in each category did not differ significantly between {a} and {b}', v)) + ' (' + tr('Stuart-Maxwell') + ', ' + stat(x.sm, x, sym) + ').'));
    else out.push(tr('The Stuart-Maxwell test has no answer here: {why}, so the shares cannot be compared category by category.', { why: smWhy(x, tr) }));
    out.push(R.P.bound((x.bwSig ? tr('Changes between some pair of categories ran more in one direction than the other', v) : tr('Changes between pairs of categories showed no significant asymmetry', v)) + ' (' + tr('Bowker') + ', ' + stat(x.bw, x, sym) + ').'));
    return out;
  }
  const tableData = (x, tr) => ({ head: [tr('{a} (rows), {b} (columns)', { a: x.a, b: x.b }), ...x.levels, tr('Total')],
    rows: x.levels.map((l, i) => [l, ...x.counts[i].map(String), String(x.pr.rowTotals[i])]).concat([[tr('Total'), ...x.pr.columnTotals.map(String), String(x.n)]]) });
  function testRows(x, tr, sym = s => s) {
    return [[tr('Stuart-Maxwell (marginal homogeneity)'), x.sm ? stat(x.sm, x, sym) : tr('no answer: {why}', { why: smWhy(x, tr) })], [tr('Bowker (symmetry)'), stat(x.bw, x, sym)]];
  }

  /* ---------------- the figure: the table of the two ratings, the cells of no change outlined ---------------- */
  const esc = s => String(s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f￾￿]|[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g, '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const cut = (s, n) => { s = String(s); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
  const INK = '#1d2b3a', BLUE = '#0072B2', WHITE = '#ffffff';
  /* WCAG 2.x contrast of each cell's number on its fill (fix round 1 of the UI review: every cell 4.5:1 at least). The fill is BLUE at an opacity over
     white; dark ink where it reaches 4.5:1, else white, the cell darkened just enough for white to reach it (BLUE itself gives white 5.2:1) */
  const lin = c => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
  const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  const lum = c => 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]);
  const over = (h, a) => rgb(h).map(v => 255 + (v - 255) * a);
  const contrast = (p, q) => { const a = lum(p), b = lum(q); return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05); };
  function cellLook(v, max) {
    let a = Math.floor(0.85 * v / max * 1000) / 1000;   /* the opacity as drawn (3 decimals): rounded lighter for ink, darker for white */
    if (contrast(over(BLUE, a), rgb(INK)) >= 4.5) return { a, ink: INK };
    while (a < 1 && contrast(over(BLUE, a), rgb(WHITE)) < 4.5) a = Math.min(1, Math.round((a + 0.005) * 1000) / 1000);
    return { a, ink: WHITE };
  }
  function chart(x, tr) {
    const k = x.levels.length, X0 = 112, Y0 = 62, S = Math.min(56, 264 / k), W = X0 + k * S + 14, H = Y0 + k * S + 12, max = Math.max(1, ...x.counts.flat()), fs = k > 8 ? 12 : 15;
    const T = (px, py, t, o) => '<text x="' + px.toFixed(1) + '" y="' + py.toFixed(1) + '" font-size="' + fs + '" fill="' + INK + '"' + (o || '') + '>' + esc(t) + '</text>';
    let s = T(X0 + k * S / 2, 18, cut(x.b, 34), ' text-anchor="middle"') + '<text transform="translate(16 ' + (Y0 + k * S / 2).toFixed(1) + ') rotate(-90)" text-anchor="middle" font-size="' + fs + '" fill="' + INK + '">' + esc(cut(x.a, 30)) + '</text>';
    x.levels.forEach((l, i) => { s += T(X0 + (i + 0.5) * S, Y0 - 8, cut(l, k > 6 ? 5 : 8), ' text-anchor="middle"') + T(X0 - 8, Y0 + (i + 0.5) * S + fs / 3, cut(l, 9), ' text-anchor="end"'); });
    x.counts.forEach((r, i) => r.forEach((v, j) => {
      const px = X0 + j * S, py = Y0 + i * S, c = cellLook(v, max);
      s += '<rect x="' + px.toFixed(1) + '" y="' + py.toFixed(1) + '" width="' + S.toFixed(1) + '" height="' + S.toFixed(1) + '" fill="' + BLUE + '" fill-opacity="' + c.a.toFixed(3) + '" stroke="' + INK + '" stroke-width="' + (i === j ? 2.4 : 0.6) + '"' + (i === j ? ' data-same="1"' : '') + '/>'
        + T(px + S / 2, py + S / 2 + fs / 3, v, ' text-anchor="middle"' + (c.ink === WHITE ? ' style="fill:#fff"' : ''));
    }));
    return '<svg viewBox="0 0 ' + W.toFixed(0) + ' ' + H.toFixed(0) + '" font-family="Lexend,sans-serif" role="img" aria-label="' + esc(tr('Table of {a} and {b}', { a: x.a, b: x.b })) + '">' + s + '</svg>';
  }
  const caption = (x, tr) => tr('{a} (rows) against {b} (columns): the number of {many} in each pair of categories (n = {n}). Outlined cells: the same category both times.', { a: x.a, b: x.b, many: x.many, n: x.n });
  function figure(x, kit) {
    const { el, tr } = kit;
    return el('figure', { class: 'rfig' }, el('div', { class: 'svgbox', svg: chart(x, tr) }), el('figcaption', {}, el('b', { text: tr('Figure 1.') + ' ' }), caption(x, tr)), kit.editLink());
  }

  /* ---------------- the Result page ---------------- */
  function ofPage(p, kit) {
    const R0 = p.result, D = R0.data, s = kit.PL().subj(p.plan.answers), alpha = (R0.planned && R0.planned.alpha) || 0.05;
    return facts(R0.primary.result, D.measureCol, D.groupCol, alpha, s.one, s.many, v => R.P.text(v));
  }
  const tableEl = (el, t) => el('table', { class: 'rtab' }, el('thead', {}, el('tr', {}, t.head.map(h => el('th', { text: h })))), el('tbody', {}, t.rows.map(r => el('tr', {}, r.map((c, i) => el(i ? 'td' : 'th', { text: c }))))));
  function view(p, kit) {
    const { el, tr } = kit, x = ofPage(p, kit);
    const ck = cautions(x, tr);
    return { words: words(x, tr), table: el('div', {}, tableEl(el, tableData(x, tr)), ck.length ? el('h3', { class: 'ckh', text: tr('Checks') }) : null, ck.length ? el('ul', { class: 'chk' }, ck.map(t => el('li', { text: t }))) : null), figure: figure(x, kit) };
  }
  function details(p, kit) {
    const { el, tr, trn, kv } = kit, x = ofPage(p, kit);
    const test = [el('h3', { text: tr('Tests') }),
      kv([[tr('Method'), tr('Stuart (1955) and Maxwell (1970) test of marginal homogeneity, k − 1 df; Bowker (1948) test of symmetry, k(k − 1) / 2 df; pairs of categories with no change either way add 0 and still count in the df')],
        ...testRows(x, tr), [tr('Significance level'), String(x.alpha)]])].concat(cautions(x, tr).length ? [el('h3', { text: tr('Checks') }), el('ul', { class: 'chk' }, cautions(x, tr).map(t => el('li', { text: t })))] : []);
    return { data: [], test, analysed: trn(x.n, '1 pair of ratings', '{n} pairs of ratings') };
  }

  /* ---------------- the report (families/registry.js reportDoc) ---------------- */
  const mark = s => '\u0001' + s + '\u0002';
  const italic = s => String(s).split(/\u0001([^\u0002]*)\u0002/).map((t, i) => (i % 2 ? { text: t, italic: true } : t)).filter(t => t !== '');
  function ofReport(c, kit) {
    const m = c.measures[0], r = kit.R(c, m), g = r.input.groups || [];
    /* the plan's units (report-page.js runInputs, unitOfPlan), else plain units; the plan's significance level, else 0.05 */
    return Object.assign(facts(r.primary.result, (g[0] || {}).name, (g[1] || {}).name, fin(c.alpha) ? c.alpha : 0.05, c.one || kit.tr('unit'), c.many || kit.tr('units'), v => kit.fmtP(v)), { m });
  }
  const reportDoc = {
    results(c, kit) {
      const { tr } = kit, x = ofReport(c, kit), t = tableData(x, tr);
      return { tables: [{ columns: t.head, rows: t.rows }], paragraphs: [italic(kit.bound(words(x, tr, mark).concat(cautions(x, tr)).join(' '))), tr('How the test was chosen, the checks and the methods are in the supplementary information.')], screenOnly: [1] };
    },
    methodsFirst(c, kit) { const x = ofReport(c, kit); return kit.rich('{n} {many} were each put in one of {k} categories under {a} and under {b}.', { n: x.n, many: x.n === 1 ? x.one : x.many, k: x.levels.length, a: x.a, b: x.b }); },
    usedSentence(c, kit) { const x = ofReport(c, kit); return kit.tr('All {n} {many} with both ratings were used.', { n: x.n, many: x.n === 1 ? x.one : x.many }); },
    figure(c, kit) { return { label: kit.tr('Figure 1.'), caption: caption(ofReport(c, kit), kit.tr) }; },
    methodName(c, { tr }) { return nameOf(c.test, tr); },
    testRow(c, { tr }) { return tr('Stuart-Maxwell test of marginal homogeneity (Stuart 1955; Maxwell 1970) and Bowker’s test of symmetry (Bowker 1948), each a chi-square test on the table of the two ratings of each unit'); },
    checkRows(c, kit) {
      const { tr, row } = kit, x = ofReport(c, kit);
      return [row(tr('Pairing'), tr('Each {one} was rated under both; each counts once', { one: x.one })),
        row(tr('Categories'), tr('{k}, the same for both ratings', { k: x.levels.length }))].concat(cautions(x, tr).map(t => row(tr('Caution'), t)));
    },
    effectRows(c, kit) { const x = ofReport(c, kit); return testRows(x, kit.tr, mark).map(r => kit.row(r[0], italic(kit.bound(r[1])))); },
    draw(inp, pageW, kit) {
      const { tr } = kit, m = inp.plan.measures[0], r = m && inp.results[m.key], pr = r && r.primary && r.primary.result, g = r && r.input && r.input.groups;
      if (!pr || !pr.ok || !pr.table || !g) return { ok: false, none: true, reason: tr('no figure is drawn for this test') };
      const svg = chart(facts(pr, g[0].name, g[1].name, 0.05, '', '', () => ''), tr), vb = /viewBox="0 0 (\d+) (\d+)"/.exec(svg), w = Math.min(pageW, 90), h = Math.round(w * vb[2] / vb[1] * 10) / 10;
      return { ok: true, svg: svg.replace('<svg viewBox', '<svg width="' + w + 'mm" height="' + h + 'mm" viewBox'), page: { w, h } };
    },
  };

  R.register({ id: 'symmetry', tests: TESTS, names: NAMES, fits, runs, view, details, plans, named, planWords, planCompares, planCount, plannedAs, gather, screen, reportDoc, listOnly: true, unitOfPlan: true });
})(typeof window !== 'undefined' ? window : globalThis);
