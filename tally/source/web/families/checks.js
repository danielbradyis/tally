// The checks family (job stats-g1-s2, 9 Dec 2026; rows 1.19, 1.20 and 1.24 of docs/STATS-PROGRESS.md): five tests that look at the data themselves.
//   one_variance      the chi-squared test and 95% CI of one SD against a claimed value (input kind 'one'; the claimed SD is the plan's fixed value)
//   distribution_fit  the fit report (normal, log-normal, gamma, ...; AIC; Anderson-Darling for the normal) with a bell curve fitted to the histogram
//                     (the engine's histogram_gauss, run on the engine's own bins), one column of values
//   mardia            Mardia's skewness and kurtosis tests of multivariate normality, every measurement column of the sheet (one row, one unit)
//   box_m             Box's M test that the groups share one covariance matrix, every measurement column and the group column (A.box_m, engine/results/index.mjs)
//   bartlett_box      the Bartlett-Box F test that the groups share one variance, one measurement column and the group column
// The hand-over (handover.js checksFamily) reads the columns; numbers come only from the engine. Each test is in the list of tests (test-list.js) and its report
// is the family's own (reportDoc, families/registry.js). Mardia's and Box's M tests draw no figure (the engine gives no distances or residuals to draw).
// MIT License, Copyright (c) 2026 Daniel Brady.
(function (root) {
  'use strict';
  const R = root.TallyResultFamilies || (typeof module === 'object' && module.exports && typeof require === 'function' ? require('./registry.js') : null);
  if (!R) return;
  const TESTS = {
    one_variance: { input: { kind: 'one' }, extra: [], report: true },
    distribution_fit: { input: { kind: 'one' }, extra: [], report: true },
    mardia: { input: { kind: 'variables' }, extra: [], report: true },
    box_m: { input: { kind: 'variables' }, extra: [], report: true },
    bartlett_box: { input: { kind: 'variables' }, extra: [], report: true },
  };
  const NAMES = { one_variance: 'Test of one SD against a claimed value', distribution_fit: 'Distribution fit', mardia: "Mardia's test of multivariate normality", box_m: "Box's M test of equal covariance", bartlett_box: 'Bartlett-Box F test of equal variances' };
  const NB = ' ', MAXB = 40;
  const fin = v => typeof v === 'number' && Number.isFinite(v);
  const rec = v => v !== null && typeof v === 'object' && !Array.isArray(v);
  const num = (v, d) => { if (!fin(v)) return ''; const s = v.toFixed(d); return (/^-0\.?0*$/.test(s) ? s.slice(1) : s).replace('-', '−'); };
  const sig = (v, k = 3) => (fin(v) ? String(Number(v.toPrecision(k))) : '');
  const eqP = p => R.P.eq(p, '', false);
  const dfw = v => (Number.isInteger(v) ? String(v) : v >= 100 ? String(Math.round(v)) : v.toFixed(1));
  const meanOf = a => a.reduce((s, v) => s + v, 0) / (a.length || 1);

  /* ---------------- the engine ---------------- */
  async function runs(A, id, input, options, unit, call) {
    let primary, robustness = [];
    if (id === 'one_variance') primary = await call(A, id, input.values, options);
    else if (id === 'distribution_fit') {
      primary = await call(A, id, input.values);
      const h = await call(A, 'histogram', input.values);
      robustness.push(h);
      if (h.result && h.result.ok) robustness.push(await call(A, 'histogram_gauss', { values: input.values, edges: h.result.edges }));
    } else if (id === 'mardia') primary = await call(A, id, { matrix: input.matrix });
    else if (id === 'box_m') primary = await call(A, id, { matrix: input.matrix, groups: input.labels });
    else primary = await call(A, id, { groups: input.groups });
    return { primary, robustness, power: null, means: [] };
  }
  const fits = (id, input) => {
    if (!rec(input)) return 'test_not_in_adapter';
    if (id === 'one_variance' || id === 'distribution_fit') return Array.isArray(input.values) ? null : 'test_not_in_adapter';
    if (id === 'bartlett_box') return !Array.isArray(input.groups) ? 'test_not_in_adapter' : input.groups.length < 2 ? 'fewer_than_2_groups' : null;
    if (!Array.isArray(input.matrix) || !Array.isArray(input.names)) return 'test_not_in_adapter';
    return input.names.length < 2 ? 'test_needs_two_variables' : null;
  };
  /* what the adapter's result keeps of the hand-over's input, as groups of values (the Result page counts them, the figure draws them) */
  function input(b) {
    const q = b.input;
    if (Array.isArray(q.matrix)) return { groups: q.names.map((n, j) => ({ name: n, values: q.matrix.map(r => r[j]) })), missing: q.names.map(n => ({ name: n, count: 0 })) };
    if (Array.isArray(q.values)) return { groups: [{ name: q.name, values: q.values }], missing: [{ name: q.name, count: 0 }] };
    return { groups: q.groups, missing: q.groups.map(g => ({ name: g.name, count: 0 })) };
  }
  const plans = c => !c.summary && !c.start && !(Array.isArray(c.blocks) ? c.blocks.length : c.blocks) && !c.sexWithin && !c.log && !c.reps && !c.period && !c.mixed && !c.family && !c.slope;
  const named = (id, c) => [String((c && c.name) || '')];
  /* one name for each test on every page: the card, the list, the details and the Methods (DECISIONS.md, 9) */
  const nameOf = (id, tr) => (NAMES[id] ? tr(NAMES[id]) : '');
  const planWords = (id, o, tr) => nameOf(id, tr);
  const planCompares = () => ({ control: '', pairs: 1 });
  const planCount = (id, { alpha }, tr) => ({ level: tr('Significance level {a}, one test', { a: alpha }), comparisons: tr('One test') });
  const plannedAs = () => true;
  const perUnit = () => 1;

  /* ---------------- the datasheet: the measurement columns, a group column when there is one ---------------- */
  function gather({ t, X, a, labels, groupNames, test }, { tr, PL, root: W }) {
    const cols = t.cols.map(c => ({ name: c.name, cells: c.cells.slice(0, t.rows) }));
    let w = W.TallyHandover.find({ cols, labels, options: {} });
    if (!w.ok) return { reason: tr('Mark a measurement column in the datasheet.') };
    /* Bartlett-Box F on one column for each group (the sheet says the columns are not paired): each filled cell is a value of its own in the group its column names, as the hand-over reads it */
    if (test === 'bartlett_box' && w.wide && w.measures.length >= 2 && labels.sheet.paired === false) {
      const wj = w.measures, gn = wj.map(j => X.header(t, j)[0].replace(/\s*\([^)]*\)\s*$/, '').trim()), named = String(a.measure || '').trim(), wr = [];
      for (let r = 0; r < t.rows; r++) for (const j of wj) {
        const v = String(t.cols[j].cells[r] == null ? '' : t.cols[j].cells[r]).trim(), own = (labels.sheet.left || []).find(q => q.row === r && (q.col === undefined || q.col === j)), m = X.mark(t, r, j) || (own ? { kind: 'out', text: own.text || '' } : null);
        if (!v && !m) continue;
        wr.push({ row: r, id: gn[wj.indexOf(j)] + ' ' + (r + 1), group: gn[wj.indexOf(j)], value: v, holder: '', mark: m && (m.kind === 'out' || m.kind === 'died') ? m : null });
      }
      const h0 = X.header(t, wj[0]);
      return { sheet: { cols, labels }, rows: wr, order: gn, wide: true, measure: named || tr('Measurement'), unit: h0[3], unitShort: PL().unitShort(h0[3]), groupCol: tr('Group'), measureCol: named || tr('Measurement'), columnNames: gn.join(', '),
        decimals: Math.max(...wj.map(j => R.places(X, t, j))), others: [], holder: '', claimed: null, columns: 1 };
    }
    const js = w.measures, y = js[0], id = w.id, gc = w.group, cell = (j, r) => String(t.cols[j].cells[r] == null ? '' : t.cols[j].cells[r]).trim(), rows = [];
    for (let r = 0; r < t.rows; r++) {
      const vs = js.map(j => cell(j, r));
      if (vs.every(v => !v) && !(id >= 0 && cell(id, r))) continue;
      const lab = (labels.sheet.left || []).find(q => q.row === r && (q.col === undefined || js.includes(q.col) || (id >= 0 && q.col === id)));
      const mk0 = js.map(j => X.mark(t, r, j)).find(Boolean) || (id >= 0 ? X.mark(t, r, id) : null), mk = mk0 || (lab ? { kind: 'out', text: lab.text || '' } : null);
      rows.push({ row: r, id: id >= 0 ? cell(id, r) : String(r + 1), group: gc >= 0 ? cell(gc, r) : '', value: vs.every(v => v) ? vs.join('\t') : '', holder: '', mark: mk && (mk.kind === 'out' || mk.kind === 'died') ? mk : null });
    }
    const head = X.header(t, y), names = js.map(j => X.header(t, j)[0]), gnames = gc >= 0 ? [...new Set(rows.map(q => q.group).filter(Boolean))] : [];
    return { sheet: { cols, labels }, rows, order: gnames.length ? gnames : w.wide && js.length >= 2 ? names : groupNames, measure: head[0], unit: head[3], unitShort: PL().unitShort(head[3]),
      groupCol: gc >= 0 ? t.cols[gc].name : '', measureCol: t.cols[y].name, columnNames: names.join(', '), decimals: Math.max(...js.map(j => R.places(X, t, j))), others: [], holder: '',
      claimed: a.flow && a.flow.choice && fin(a.flow.choice.claimedSd) ? a.flow.choice.claimedSd : null, columns: js.length };
  }
  const NUMERIC = /^\s*[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?\s*$/;
  function screen(d, an, { tr, trn, PL, el }) {
    const live = d.rows.filter(r => !r.mark && r.value !== ''), out = d.rows.filter(r => r.mark && r.mark.kind === 'out').length, id = an && an.id;
    const ids = live.map(r => r.id), s = PL().subj({}), left = out ? trn(out, '1 left out', '{n} left out') : tr('None');
    const grouped = id === 'box_m' || id === 'bartlett_box', several = id === 'mardia' || id === 'box_m';
    const title = nameOf(id, tr) || tr('Check the data'), u = d.unitShort ? ' (' + d.unitShort + ')' : '';
    const more = id === 'one_variance' ? (save, hold) => el('p', { 'data-claimed': '1' }, el('label', {}, el('span', { text: tr('Claimed SD{u}', { u }) }), ' ',
      el('input', { type: 'number', step: 'any', min: '0', value: fin(d.claimed) ? String(d.claimed) : '', 'aria-label': tr('Claimed SD'), onchange: e => { const v = Number(e.currentTarget.value); save({ claimedSd: e.currentTarget.value !== '' && v > 0 ? v : null }); } }))) : null;
    return { card: title, title, heads: [tr('Columns'), tr('Values'), tr('Left out')].concat(grouped ? [tr('Groups')] : []),
      cells: [d.columnNames || d.measureCol, String(live.length), left].concat(grouped ? [String(d.order.length)] : []), more,
      checks: [[new Set(ids).size === ids.length, tr('One row per {one}', { one: s.one })], [live.every(r => r.value.split('\t').every(v => NUMERIC.test(v))), tr('Numeric values')],
        ...(several ? [[d.columns >= 2, tr('At least two measurement columns')]] : []), ...(grouped ? [[d.order.length >= 2, tr('At least two groups')]] : []), [id !== 'one_variance' || fin(d.claimed) && d.claimed > 0, tr('Claimed SD entered')], ...(grouped ? [] : [[d.order.length < 2, tr('One group')]])] };
  }

  /* ---------------- the facts of a result ---------------- */
  function read(p, kit) {
    const Rs = p.result, D = Rs.data, pr = Rs.primary.result, T = Rs.primary.test, u = D.unitShort;
    return facts(Rs, D, pr, T, u, (Rs.planned && Rs.planned.alpha) || 0.05, Rs.robustness || [], D.groups || [], kit.PL().subj(p.plan.answers));
  }
  function facts(Rs, D, pr, T, u, alpha, extra, groups, s) {
    return { Rs, D, pr, T, u, ut: u ? (u === '%' ? '%' : NB + u) : '', alpha, extra, g: groups, s, dd: Math.min(R.decimalsCap(D), Math.max(1, D.decimals || 0)),
      hist: (extra.find(x => x.test === 'histogram') || {}).result, gauss: (extra.find(x => x.test === 'histogram_gauss') || {}).result,
      n: unitsOf(pr, T, groups) };
  }
  /* the units analysed: one row is one unit (a value of every measurement column) */
  const unitsOf = (pr, T, g) => (pr && fin(pr.n) ? pr.n : pr && Array.isArray(pr.n) ? pr.n.reduce((a, b) => a + b, 0) : pr && Array.isArray(pr.counts) ? pr.counts.reduce((a, b) => a + b, 0) : g[0] ? g[0].values.length : 0);
  const f1 = (v, x) => (fin(v) ? v.toFixed(x.dd) : '');
  const nRange = (g, tr) => { const ns = g.map(x => x.values.length), lo = Math.min(...ns), hi = Math.max(...ns); return lo === hi ? String(lo) : tr('{lo} to {hi}', { lo, hi }); };
  const bare = n => String(n).replace(/\s*\([^)]*\)\s*$/, '');
  const joinNames = (xs, tr) => (xs.length < 2 ? xs.join('') : xs.slice(0, -1).join(', ') + ' ' + tr('and') + ' ' + xs[xs.length - 1]);

  /* ---------------- the words, one sentence for the page and the report ---------------- */
  /* -> { lead, sci, more: [sentences] } */
  function wordsOf(x, tr, f, P, many) {
    const { pr, T, ut, alpha, dd } = x;
    if (T === 'one_variance') {
      const sd0 = Math.sqrt(pr.claimedVariance), c = String(Number(sd0.toPrecision(6))) + ut, m = R.lowName(x.D.measure), sig2 = pr.p < alpha, v = { m, c };
      const lead = sig2 && pr.sd > sd0 ? tr('The SD of {m} was higher than the claimed value of {c}', v) : sig2 && pr.sd < sd0 ? tr('The SD of {m} was lower than the claimed value of {c}', v) : tr('The SD of {m} did not differ significantly from the claimed value of {c}', v);
      return { lead, sci: tr('95% CI of the SD {lo} to {hi}{ut}; χ²({df}) = {x}, {pp}', { df: pr.df, x: f(pr.statistic, 2), lo: f(pr.ciSD[0], dd), hi: f(pr.ciSD[1], dd), ut, pp: P(pr.p) }), stat: tr('χ²({df}) = {x}', { df: pr.df, x: f(pr.statistic, 2) }), more: [] };
    }
    if (T === 'distribution_fit') {
      const fam = pr.families.filter(q => q.fitted), best = fam.slice().sort((a, b) => a.aic - b.aic)[0], nm = fam.find(q => q.family === 'normal');
      const lead = best ? tr('The {fam} distribution had the lowest AIC ({aic}) of the {k} distributions fitted', { fam: famName(best.family, tr), aic: f(best.aic, 1), k: fam.length }) : tr('No distribution could be fitted');
      const more = nm && fin(nm.pValue) ? [tr('Normality was assessed with the Anderson-Darling test ({pp}).', { pp: P(nm.pValue) })] : [];
      return { lead, sci: '', more };
    }
    if (T === 'mardia') {
      const rec0 = pr.recommended || {}, sk = pr.skewness[rec0.skewness] || pr.skewness.asymptotic, ku = pr.kurtosis[rec0.kurtosis] || pr.kurtosis.asymptotic, bs = sk.p < alpha, bk = ku.p < alpha;
      const names = joinNames(x.g.map(q => bare(q.name)), tr), v = { names };
      const lead = bs && bk ? tr('{names} departed from multivariate normality in skewness and kurtosis', v) : bs ? tr('{names} departed from multivariate normality in skewness', v) : bk ? tr('{names} departed from multivariate normality in kurtosis', v) : tr('{names} did not depart significantly from multivariate normality', v);
      return { lead, sci: tr('Skewness χ²({df}) = {a}, {p1}; kurtosis z = {z}, {p2}', { df: pr.skewness.df, a: f(sk.statistic, 2), p1: P(sk.p), z: f(ku.z, 2), p2: P(ku.p) }), more: [] };
    }
    if (T === 'box_m') {
      const sg = pr.F.p < alpha, v = { names: joinNames(x.g.map(q => bare(q.name)), tr) };
      return { lead: sg ? tr('The covariance of {names} differed between the groups', v) : tr('The covariance of {names} did not differ significantly between the groups', v),
        sci: tr("Box's M = {M}, F({d1}, {d2}) = {F}, {pp}", { M: f(pr.M, 2), d1: f(pr.F.df1, 0), d2: dfw(pr.F.df2), F: f(pr.F.statistic, 2), pp: P(pr.F.p) }), more: [] };
    }
    const sg = pr.f.p < alpha, v = { m: R.lowName(x.D.measure) };
    return { lead: sg ? tr('The variance of {m} differed between the groups', v) : tr('The variance of {m} did not differ significantly between the groups', v),
      sci: tr('Bartlett-Box F({d1}, {d2}) = {F}, {pp}', { d1: f(pr.f.df1, 0), d2: dfw(pr.f.df2), F: f(pr.f.statistic, 2), pp: P(pr.f.p) }), more: [] };
  }
  const FAM = { normal: 'normal', lognormal: 'log-normal', exponential: 'exponential', gamma: 'gamma', weibull: 'Weibull', logistic: 'logistic', gumbel: 'Gumbel (maximum)', gumbel_min: 'Gumbel (minimum)' };
  const famName = (k, tr) => (FAM[k] ? tr(FAM[k]) : String(k));
  const paramText = (q, f) => Object.entries(q.parameters || {}).map(([k, v]) => k + ' ' + f(v, 3)).join(', ');
  const sentences = (w, ...more) => [w.sci ? R.sciLine(w.lead, '(' + w.sci + ')') : R.cap1(String(w.lead).replace(/[.\s]+$/, '')) + '.'].concat(w.more).concat(more);

  /* ---------------- the table of each test: [heads, rows] ---------------- */
  function tableOf(x, tr, f) {
    const { pr, T, u, dd } = x, un = x.u ? ' (' + x.u + ')' : '';
    if (T === 'one_variance') { const v = x.g[0].values; return { head: [tr('Measurement'), 'n', tr('Mean{u}', { u: un }), tr('SD{u}', { u: un })], rows: [[x.D.measure, String(pr.n), f(meanOf(v), dd), f(pr.sd, dd)]] }; }
    if (T === 'distribution_fit') {
      const fam = pr.families.filter(q => q.fitted).sort((a, b) => a.aic - b.aic), lo = fam.length ? fam[0].aic : 0;
      return { head: [tr('Distribution'), 'AIC', 'ΔAIC'], rows: fam.map(q => [R.cap1(famName(q.family, tr)), f(q.aic, 1), f(q.aic - lo, 1)]) };
    }
    if (T === 'mardia') return { head: [tr('Measurements'), 'n', tr('Multivariate skewness'), tr('Multivariate kurtosis')], rows: [[joinNames(x.g.map(q => bare(q.name)), tr), String(pr.n), f(pr.b1p, 2), f(pr.b2p, 2)]] };
    if (T === 'box_m') return { head: [tr('Group'), tr('Log of generalised variance')], rows: pr.groups.map((g, i) => [tr('{g} (n = {n})', { g: String(g), n: pr.counts[i] }), f(pr.logDet[i], 2)]) };
    return { head: [tr('Group'), tr('SD{u}', { u: un })], rows: x.g.map((g, i) => [g.name, f(Math.sqrt(pr.variances[i]), dd)]) };
  }
  const tableEl = (el, t) => el('table', { class: 'rtab' }, el('thead', {}, el('tr', {}, t.head.map(h => el('th', { text: h })))), el('tbody', {}, t.rows.map(r => el('tr', {}, r.map((c, i) => el(i ? 'td' : 'th', { text: c }))))));

  /* ---------------- the figures ---------------- */
  const theme = (C, dark) => C.THEMES[dark ? 'dark' : 'light'];
  /* a histogram on the engine's own bins, with the fitted bell curve (height in counts) when there is one */
  function histogramSvg(C, th, values, bins, gauss, yTitle, w, h) {
    const r = C.histogram(values, th, w, h, { xTitle: yTitle, yTitle: 'Count', bins: Math.max(3, Math.min(MAXB, bins || 0)) || undefined }), dom = C.domainOf(values);
    if (!gauss || !gauss.ok) return r.svg;
    const pts = Array.from({ length: 80 }, (_, i) => { const v = dom[0] + (dom[1] - dom[0]) * i / 79; return `${r.x(v).toFixed(1)},${r.y(gauss.amplitude * Math.exp(-((v - gauss.mean) ** 2) / (2 * gauss.sd * gauss.sd))).toFixed(1)}`; });
    return r.svg.replace(/<\/svg>\s*$/, `<polyline points="${pts.join(' ')}" fill="none" stroke="${th.ink}" stroke-width="2" stroke-linejoin="round"/></svg>`);
  }
  /* -> { svg, caption } or null when the test has no figure */
  function figureOf(x, tr, C, th, w, h) {
    const { T, g, D } = x, yTitle = D.measure + (D.unitShort ? ' (' + D.unitShort + ')' : '');
    if (!C) return { error: tr('The figure code is not in this page.') };
    if (T === 'one_variance' || T === 'distribution_fit') {
      const v = g[0].values, hb = x.hist && x.hist.ok ? x.hist.binCount : 0;
      const svg = histogramSvg(C, th, v, hb, T === 'distribution_fit' ? x.gauss : null, yTitle, w, h);
      return { svg, caption: capOf(x, tr) };
    }
    if (T === 'bartlett_box') {
      const r = C.dotPlot(g, th, w, h, { yTitle, unit: D.unitShort || '', label: tr('Every value') });
      return { svg: r.svg, caption: tr('{y} of each {one} (n = {n} {many} per group). Each dot is one {one}.', { y: yTitle, one: x.s.one, many: x.s.many, n: nRange(g, tr) }) };
    }
    return null;
  }
  const chartTheme = (kit, light) => { const C = kit.root.Charts, dark = !light && !!(kit.root.document && kit.root.document.documentElement.dataset.theme === 'dark'); return { C, th: C ? theme(C, dark) : null }; };
  function figure(x, kit) {
    const { el, tr } = kit, { C, th } = chartTheme(kit), r = figureOf(x, tr, C, th, 420, 300);
    if (!r) return null;
    if (r.error) return el('div', { class: 'rfig' }, el('p', { class: 'later-note', text: r.error }));
    return el('figure', { class: 'rfig' }, el('div', { class: 'svgbox', svg: r.svg }), el('figcaption', {}, el('b', { text: tr('Figure 1.') + ' ' }), r.caption), kit.editLink());
  }

  /* ---------------- the Result page ---------------- */
  function view(p, kit) {
    const { el, tr } = kit, f = (v, d) => kit.f(v, d).replace('-', '\u2212'), x = read(p, kit), w = wordsOf(x, tr, f, eqP, x.s.many), ck = checkLines(x, tr);
    return { words: sentences(w).map(s => R.P.main(s)), table: el('div', {}, tableEl(el, tableOf(x, tr, f)), ck.length ? el('h3', { class: 'ckh', text: tr('Checks') }) : null, ck.length ? el('ul', { class: 'chk' }, ck.map(t => el('li', { text: t }))) : null), figure: figure(x, kit) };
  }
  /* the checks shown on the page: only what the engine flags for these data */
  function checkLines(x, tr) {
    const out = [], ws = (x.pr.warnings || []);
    if (x.T === 'mardia' && ws.includes('few_units_read_small_sample_skewness')) out.push(tr('With fewer than 20 units the small-sample skewness test is the one read.'));
    if (x.T === 'box_m' && x.pr.warnings && x.pr.warnings.includes('near_collinear_accuracy')) out.push(tr('Some measurements are almost exact combinations of others, so M is less precise.'));
    return out;
  }
  function details(p, kit) {
    const { el, tr, trn, kv } = kit, f = (v, d) => kit.f(v, d).replace('-', '\u2212'), x = read(p, kit), { pr, T, dd } = x, P = R.P.text, one = x.s.one, many = x.s.many;
    const data = [el('h3', { text: tr('Descriptives') }), tableEl(el, tableOf(x, tr, f))];
    let rows = [], est = [];
    if (T === 'one_variance') {
      rows = [[tr('Test'), planWords(T, {}, tr)], [tr('Claimed SD'), String(Number(Math.sqrt(pr.claimedVariance).toPrecision(6))) + x.ut], [tr('Statistic'), 'χ²(' + pr.df + ') = ' + f(pr.statistic, 2)], [tr('P value'), P(pr.p, '', false)], [tr('Significance level'), String(x.alpha)]];
      est = [[tr('SD'), f(pr.sd, dd) + ', 95% CI ' + f(pr.ciSD[0], dd) + ' ' + tr('to') + ' ' + f(pr.ciSD[1], dd)], [tr('Variance'), f(pr.variance, dd + 1) + ', 95% CI ' + f(pr.ci[0], dd + 1) + ' ' + tr('to') + ' ' + f(pr.ci[1], dd + 1)],
        [tr('Assumption'), tr('The values are normally distributed; heavy tails give a wrong P')]];
    } else if (T === 'distribution_fit') {
      const fam = pr.families, t = el('table', { class: 'rtab' }, el('thead', {}, el('tr', {}, [tr('Distribution'), tr('Parameters'), tr('Log-likelihood'), 'AIC', 'BIC', tr('Kolmogorov-Smirnov D'), tr('Anderson-Darling A²'), tr('P value')].map(h => el('th', { text: h })))),
        el('tbody', {}, fam.map(q => el('tr', {}, [R.cap1(famName(q.family, tr)), q.fitted ? paramText(q, f) : tr('not fitted'), q.fitted ? f(q.logLikelihood, 2) : '', q.fitted ? f(q.aic, 2) : '', q.fitted ? f(q.bic, 2) : '', q.fitted ? f(q.ks, 3) : '', q.fitted ? f(q.family === 'normal' && fin(q.adCase3) ? q.adCase3 : q.ad, 3) : '',
          q.fitted && fin(q.pValue) ? P(q.pValue, '', false) : ''].map((c, i) => el(i ? 'td' : 'th', { text: c }))))));
      data.push(el('h3', { text: tr('Every distribution') }), t);
      rows = [[tr('Test'), tr('Maximum likelihood fits compared by AIC; Anderson-Darling test for the normal distribution only')], [tr('P value'), tr('Given for the normal distribution only; for the others the parameters are estimated from the data, so no P is given')]];
      const g = x.gauss;
      est = g && g.ok ? [[tr('Bell curve fitted to the histogram'), tr('height {a} (SE {as}), mean {m} (SE {ms}), SD {s} (SE {ss}); {b} bars', { a: f(g.amplitude, 2), as: f(g.se.amplitude, 2), m: f(g.mean, dd + 1), ms: f(g.se.mean, dd + 1), s: f(g.sd, dd + 1), ss: f(g.se.sd, dd + 1), b: g.bins }) ], [tr('Fit of the curve to the bars'), tr('residual sum of squares {r} on {d} degrees of freedom', { r: f(g.rss, 3), d: g.df })]] : [];
    } else if (T === 'mardia') {
      const rc = pr.recommended || {}, line = (o) => 'b₁ = ' + f(o.b1p, 3) + ', b₂ = ' + f(o.b2p, 3);
      rows = [[tr('Test'), planWords(T, {}, tr)], [tr('Read'), tr('skewness {a}, kurtosis {b}', { a: rc.skewness === 'smallSample' ? tr('small-sample') : tr('asymptotic'), b: rc.kurtosis === 'smallSample' ? tr('small-sample') : tr('asymptotic') })],
        [tr('Skewness'), 'χ²(' + pr.skewness.df + ') = ' + f(pr.skewness.asymptotic.statistic, 2) + ', ' + eqP(pr.skewness.asymptotic.p) + ' (' + tr('asymptotic') + '); ' + f(pr.skewness.smallSample.statistic, 2) + ', ' + eqP(pr.skewness.smallSample.p) + ' (' + tr('small-sample') + ')'],
        [tr('Kurtosis'), 'z = ' + f(pr.kurtosis.asymptotic.z, 2) + ', ' + eqP(pr.kurtosis.asymptotic.p) + ' (' + tr('asymptotic') + '); z = ' + f(pr.kurtosis.smallSample.z, 2) + ', ' + eqP(pr.kurtosis.smallSample.p) + ' (' + tr('small-sample') + ')'],
        [tr('Significance level'), String(x.alpha)]];
      est = [[tr('Covariance divisor n'), line(pr)], [tr('Covariance divisor n − 1'), line(pr.covarianceDivisorNMinus1)]];
    } else if (T === 'box_m') {
      rows = [[tr('Test'), planWords(T, {}, tr)], [tr('Statistic'), 'M = ' + f(pr.M, 3)], [tr('F approximation'), 'F(' + f(pr.F.df1, 0) + ', ' + dfw(pr.F.df2) + ') = ' + f(pr.F.statistic, 3) + ', ' + eqP(pr.F.p)],
        [tr('Chi-squared approximation'), 'χ²(' + pr.chi2.df + ') = ' + f(pr.chi2.statistic, 3) + ', ' + eqP(pr.chi2.p)], [tr('Significance level'), String(x.alpha)]];
      est = [[tr('Assumption'), tr('Very sensitive to non-normal data: a small P can mean heavy tails')]];
    } else {
      rows = [[tr('Test'), planWords(T, {}, tr)], [tr('Statistic'), 'F(' + f(pr.f.df1, 0) + ', ' + dfw(pr.f.df2) + ') = ' + f(pr.f.statistic, 3)], [tr('P value'), P(pr.f.p, '', false)],
        [tr('Chi-squared approximation'), 'χ²(' + pr.chiSquare.df + ') = ' + f(pr.chiSquare.statistic, 3) + ', ' + eqP(pr.chiSquare.p)], [tr('Significance level'), String(x.alpha)]];
      est = [[tr('Pooled variance'), f(pr.pooledVariance, dd + 1)]];
    }
    const test = [el('h3', { text: tr('Test') }), kv(rows)].concat(est.length ? [el('h3', { text: tr('Estimate') }), kv(est)] : []);
    return { data, test, analysed: T === 'mardia' || T === 'box_m' ? trn(pr.n || x.g[0].values.length, '1 {one}', '{n} {many}', { one, many }) : undefined };
  }

  /* ---------------- the report (families/registry.js reportDoc) ---------------- */
  const italicP = s => String(s).split(/(\bP)(?=[\s ][=<>])/).map((t, i) => (i % 2 ? { text: t, italic: true } : t)).filter(t => t !== '');
  function ofReport(c, kit) {
    const m = c.measures[0], r = kit.R(c, m), pr = r.primary.result, groups = r.input.groups, unit = m.unit && m.unit !== '%' ? NB + m.unit : m.unit || '';
    const x = facts(null, { measure: m.name, unitShort: m.unit || '', decimals: m.decimals, groups }, pr, c.test, m.unit || '', c.alpha || 0.05, r.robustness || [], groups, { one: c.one, many: c.many });
    x.dd = Math.min(3, Math.max(1, kit.dp(m))); x.ut = unit; x.r = r; x.m = m; x.left = r.unit && fin(r.unit.leftMissing) ? r.unit.leftMissing : 0;
    return x;
  }
  const fix = kit => (v, d) => kit.fixed(v, d);
  const independence = (c, { tr, row }) => row(tr('Independence'), c.alone ? tr('Each {one} was {kept} alone. No averaging was needed; the {one} is the unit', { one: c.one, kept: c.kept })
    : tr('Not known: how the {many} were housed was not entered. The analysis treats each {one} as one independent value; if they shared a container, the container should be the unit', { many: c.many, one: c.one }));
  const reportDoc = {
    results(c, kit) {
      const { tr } = kit, x = ofReport(c, kit), f = fix(kit), t = tableOf(x, tr, f), w = wordsOf(x, tr, f, p => R.P.eq(p, '', false), c.many);
      const body = sentences(w, x.left ? tr('{k} {many} were left out because a value was missing.', { k: x.left, many: c.many }) : '').filter(Boolean).join(' ');
      return { tables: [{ columns: t.head, rows: t.rows }], paragraphs: [italicP(R.P.main(body)), tr('How the test was chosen, the checks and the methods are in the supplementary information.')], screenOnly: [1] };
    },
    methodsFirst(c, kit) {
      const { tr, rich } = kit, x = ofReport(c, kit), pl = c.plan, T = x.T, n = x.n + x.left;
      const gs = T === 'box_m' ? x.pr.groups.map(String) : T === 'bartlett_box' ? x.g.map(q => q.name) : [];
      const v = { n, who: c.who, latin: pl.latin ? kit.I(pl.latin) : '', ids: c.data.ids || '', m: T === 'mardia' || T === 'box_m' ? joinNames(x.g.map(q => q.name), tr) : x.m.name, k: gs.length, groups: joinNames(gs, tr) };
      const what = T === 'mardia' ? 'were studied. {m} were measured on each.' : T === 'box_m' ? 'were studied in {k} groups ({groups}). {m} were measured on each.' : T === 'bartlett_box' ? (x.m.name === tr('Measurement') ? 'were studied in {k} groups ({groups}). One measurement was taken on each.' : 'were studied in {k} groups ({groups}). {m} was measured on each.') : 'were studied. {m} was measured on each.';
      const who = pl.latin && v.ids ? '{n} {who} ({latin}; {ids}) ' : pl.latin ? '{n} {who} ({latin}) ' : v.ids ? '{n} {who} ({ids}) ' : '{n} {who} ';
      return rich(who + what, v);
    },
    usedSentence(c, kit) {
      const { tr } = kit, x = ofReport(c, kit);
      return x.left ? tr('{used} of {all} {many} had every value and were used; the others are described in the supplementary information.', { used: x.n, all: x.n + x.left, many: c.many }) : tr('All {n} {many} had every value and were used.', { n: x.n, many: c.many });
    },
    figure(c, kit) { return { label: kit.tr('Figure 1.'), caption: capOf(ofReport(c, kit), kit.tr) }; },
    methodName(c, { tr }) { return nameOf(c.test, tr); },
    question(c, kit) {
      const { tr } = kit, x = ofReport(c, kit), T = x.T, ms = joinNames(x.g.map(q => q.name), tr);
      if (T === 'one_variance') return tr('Whether the SD of {m} differs from the claimed value', { m: x.m.name });
      if (T === 'distribution_fit') return tr('Which distribution best fits {m}, and whether {m} departs from a normal distribution', { m: x.m.name });
      if (T === 'bartlett_box') return tr('Whether the {k} groups differ in the variance of {m}', { k: x.g.length, m: x.m.name });
      if (T === 'mardia') return tr('Whether {m} follow a joint multivariate normal distribution across all {n} {many} pooled', { m: ms, n: x.n, many: c.many });
      if (T === 'box_m') return tr('Whether the {k} groups ({gs}) have the same covariance matrix for {m}', { k: x.pr.groups.length, gs: joinNames(x.pr.groups.map(String), tr), m: ms });
      return '';
    },
    groupsUnit(c, kit) {
      const { tr } = kit, x = ofReport(c, kit), T = x.T, ms = joinNames(x.g.map(q => q.name), tr);
      if (T === 'one_variance' || T === 'distribution_fit') return tr('One sample, {n} {many}.', { n: x.n, many: c.many });
      if (T === 'mardia') return tr('One pooled sample of {n} {many} across {p} variables ({m}).', { n: x.n, many: c.many, p: x.g.length, m: ms });
      if (T === 'box_m') {
        const by = x.pr.groups.map((g, i) => g + ' ' + x.pr.counts[i]).join(', ');
        return tr('{k} groups ({by}), {n} {many} in all across {p} variables ({m}).', { k: x.pr.groups.length, by, n: x.n, many: c.many, p: x.g.length, m: ms });
      }
      return tr('{k} groups, {per} {many} each.', { k: x.g.length, per: nRange(x.g, tr), many: c.many });
    },
    testRow(c, { tr }) {
      return { one_variance: tr('Chi-squared test of one SD against the claimed value, two-sided. It assumes the values are normally distributed'), distribution_fit: tr('Maximum likelihood fits of eight distributions compared by AIC, with the Anderson-Darling test of a normal distribution'),
        mardia: tr("Mardia's tests of multivariate skewness and kurtosis, which assume each unit is independent"), box_m: tr("Box's M test that every group has the same covariance matrix, with its F approximation"),
        bartlett_box: tr('Bartlett-Box F test that every group has the same variance') }[c.test] || '';
    },
    checkRows(c, kit) {
      const { tr, row } = kit, x = ofReport(c, kit), rows = [independence(c, kit)];
      if (x.T === 'one_variance') rows.push(row(tr('Normality'), tr('The test of one SD is sensitive to non-normal data: heavy tails give a wrong P. The shape of the values is shown in Figure 1')));
      if (x.T === 'box_m') rows.push(row(tr('Normality'), tr("Box's M is very sensitive to non-normal data: a small P can mean heavy tails")));
      if (x.T === 'bartlett_box') rows.push(row(tr('Normality'), tr('The Bartlett-Box test is sensitive to non-normal data: heavy tails give a wrong P')));
      if (x.T === 'mardia') rows.push(row(tr('Sample size'), x.n < 20 ? tr('Fewer than 20 units, so the small-sample skewness test was read') : tr('20 or more units, so the asymptotic skewness test was read')));
      return rows;
    },
    effectRows(c, kit) {
      const { tr, row } = kit, x = ofReport(c, kit), f = fix(kit), { pr, T, dd, ut } = x;
      if (T === 'one_variance') return [row(tr('SD'), `${f(pr.sd, dd)}${ut}, 95% CI ${f(pr.ciSD[0], dd)} ${tr('to')} ${f(pr.ciSD[1], dd)}${ut}`), row(tr('Variance'), `${f(pr.variance, dd + 1)}, 95% CI ${f(pr.ci[0], dd + 1)} ${tr('to')} ${f(pr.ci[1], dd + 1)}`)];
      if (T === 'distribution_fit') { const g = x.gauss; return g && g.ok ? [row(tr('Bell curve fitted to the histogram'), tr('mean {m} (SE {ms}), SD {s} (SE {ss}){ut}; {b} bars', { m: f(g.mean, dd), ms: f(g.se.mean, dd), s: f(g.sd, dd), ss: f(g.se.sd, dd), b: g.bins, ut }))] : []; }
      if (T === 'mardia') return [row(tr('Multivariate skewness and kurtosis'), `b₁ = ${f(pr.b1p, 3)}, b₂ = ${f(pr.b2p, 3)}`)];
      if (T === 'box_m') return [row("Box's M", f(pr.M, 3))];
      return [row(tr('Pooled variance'), f(pr.pooledVariance, dd + 1))];
    },
    draw(inp, pageW, kit) {
      const { tr } = kit, m = inp.plan.measures[0], r = m && inp.results[m.key], pr = r && r.primary && r.primary.result;
      if (!pr || !pr.ok) return { ok: false, none: true, reason: tr('no figure is drawn for this test') };
      const x = facts(null, { measure: m.name, unitShort: m.unit || '', decimals: 2, groups: r.input.groups }, pr, r.primary.test, m.unit || '', 0.05, r.robustness || [], r.input.groups, { one: (inp.plan.unit || {}).one || '', many: (inp.plan.unit || {}).many || '' });
      const { C, th } = chartTheme(kit, true), w = Math.min(pageW, 120), h = Math.round(w * 300 / 420 * 10) / 10, fg = figureOf(x, tr, C, th, 420, 300);
      if (!fg || fg.error) return { ok: false, none: true, reason: tr('no figure is drawn for this test') };
      return { ok: true, svg: fg.svg.replace('<svg viewBox', `<svg width="${w}mm" height="${h}mm" viewBox`), page: { w, h } };
    },
  };
  function capOf(x, tr) {  /* the legend of the histogram and the dots, on the page and in the report */
    const yTitle = x.D.measure + (x.D.unitShort ? ' (' + x.D.unitShort + ')' : ''), hb = x.hist && x.hist.ok ? x.hist.binCount : '';
    if (x.T === 'bartlett_box') return tr('{y} of each {one} (n = {n} {many} per group). Each dot is one {one}.', { y: yTitle, one: x.s.one, many: x.s.many, n: nRange(x.g, tr) });
    if (x.T === 'one_variance') return tr('{y} of each {one} (n = {n} {many}).', { y: yTitle, one: x.s.one, many: x.s.many, n: x.g[0].values.length });
    if (x.T === 'distribution_fit') return tr('{y} of each {one} (n = {n} {many}), in {b} bins.', { y: yTitle, one: x.s.one, many: x.s.many, n: x.g[0].values.length, b: hb }) + (x.gauss && x.gauss.ok ? ' ' + tr('Line: a normal curve fitted to the bar heights (mean {m}{ut}, SD {s}{ut}); it is fitted to the bars, so its mean can differ from the mean of the values.', { m: f1(x.gauss.mean, x), s: f1(x.gauss.sd, x), ut: x.ut }) : '');
    return '';
  }

  R.register({ id: 'checks', tests: TESTS, names: NAMES, fits, runs, view, details, plans, named, planWords, planCompares, planCount, plannedAs, perUnit, input, gather, screen, reportDoc });
})(typeof window !== 'undefined' ? window : globalThis);
