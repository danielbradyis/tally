// The correlation family (job fam-correlation, 29 Nov 2026): Pearson's correlation and Spearman's rank correlation of two
// measurements made on each unit (input kind 'variables'). Pearson's is planned with Spearman's as its second check (the engine's
// own sensitivity, run here as an extra check); Spearman's has no second check. Numbers come only from the engine
// (A.pearson, A.spearman, and A.influence for the residuals behind the Q-Q plot). The contract: families/registry.js.
// The report's words (job report-fix-2, 29 Nov 2026): the Result page's sentence, the number of complete pairs and of those left
// out, and the scatter plot as Figure 1 (report below).
// MIT License, Copyright (c) 2026 Daniel Brady.
(function (root) {
  'use strict';
  const R = root.TallyResultFamilies || (typeof module === 'object' && module.exports && typeof require === 'function' ? require('./registry.js') : null);
  const decimalsCap = D => R.decimalsCap(D);   /* 3 decimals, more for small values (registry.js; trial-gaps c) */
  const decimalsOf = (X, t, j) => R.places(X, t, j);   /* counts 4e-3 as 3 decimals (registry.js; trial-gaps c) */
  if (!R) return;
  const TESTS = {
    pearson: { input: { kind: 'variables' }, extra: ['spearman'], report: true },
    spearman: { input: { kind: 'variables' }, extra: [], report: true },
  };
  const NAMES = { pearson: "Pearson's correlation", spearman: "Spearman's rank correlation" };
  const NB = ' ', SUP = { '-': '⁻', 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹' };
  const fin = v => typeof v === 'number' && Number.isFinite(v);
  /* a number as text: fixed decimals, a real minus sign, never "-0.00" */
  const num = (v, d) => { if (!fin(v)) return ''; const s = v.toFixed(d); return (/^-0\.?0*$/.test(s) ? s.slice(1) : s).replace('-', '−'); };
  const sci = p => { const [m, e] = p.toExponential(1).split('e'); return `${m} × 10${[...String(Number(e))].map(c => SUP[c]).join('')}`; };
  /* "P = 0.012", "P = 7.5 × 10⁻⁷" or "P < 0.001": the engine's P, set out for a sentence (d: decimals) */
  function pWords(t, d, exact) {
    if (!t || !fin(t.p)) return 'P' + NB + '=' + NB + '?';
    if (!exact && (t.p < 0.001 || t.belowFloor || t.pBound === 'below_0_001')) return 'P' + NB + '<' + NB + '0.001';   /* the main line and the checks: P < 0.001 alone; the exact value is in All the details (wording job, 7 Dec 2026) */
    if (t.pBound === 'below_0_001') return 'P' + NB + '<' + NB + '0.001';
    if (t.belowFloor && typeof t.shown === 'string' && fin(parseFloat(t.shown.replace(/^</, '')))) return 'P' + NB + '<' + NB + sci(parseFloat(t.shown.replace(/^</, '')));
    return 'P' + NB + '=' + NB + (t.p < 0.001 ? sci(t.p) : t.p.toFixed(d === undefined ? 3 : d));
  }
  /* a name in the middle of a sentence: its first letter in lower case, unless its first word is an abbreviation (BMI, A, T4) */
  const lower1 = s => { const w = s.split(/\s/)[0]; return w === w.toUpperCase() && /[A-Z]/.test(w) ? s : s.charAt(0).toLowerCase() + s.slice(1); };
  /* "Body weight (g)" -> { name: 'Body weight', unit: 'g', full } */
  const split = full => { const s = String(full == null ? '' : full).replace(/[\u0001\u0002]/g, ''), m = /\(([^)]*)\)\s*$/.exec(s); return { full: s, name: m ? s.replace(/\s*\([^)]*\)\s*$/, '') : s, unit: m ? m[1] : '' }; };
  const titleOf = v => (v.unit ? `${v.name} (${v.unit})` : v.name);
  const NUMERIC = /^\s*[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?\s*$/;

  /* ---------------- the engine ---------------- */
  /* input: [{ name, values }, { name, values }], place i the same unit in both. The planned test; for Pearson's also Spearman's
     (its planned second check) and the line's residuals for the Q-Q plot. No unit is read: the hand-over has already given one
     pair per unit (unit means where several rows share a unit). */
  async function runs(A, id, input, options, unit, call, rows) {
    const primary = await call(A, id, input, options), robustness = [];
    if (id === 'pearson') {
      robustness.push(await call(A, 'spearman', input));
      const x = [], y = [], at = [];
      for (let i = 0; i < input[0].values.length; i++) if (fin(input[0].values[i]) && fin(input[1].values[i])) { x.push(input[0].values[i]); y.push(input[1].values[i]); at.push(Array.isArray(rows) && rows.length === input[0].values.length ? rows[i] : i); }
      const inf = await call(A, 'influence', { model: { response: 'y', terms: ['x'] }, data: { x, y } });
      /* the pictures name a row by the datasheet's row, not by the place in the list of pairs (a blank cell or a marked row leaves a gap) */
      if (inf.result && inf.result.ok && Array.isArray(inf.result.rows)) inf.result = Object.assign({}, inf.result, { rows: inf.result.rows.map(q => Object.assign({}, q, { row: at[q.row] !== undefined ? at[q.row] : q.row })) });
      robustness.push(inf);
    }
    return { primary, robustness, power: null, means: [] };
  }
  const fits = (id, input) => {
    if (!Array.isArray(input)) return 'test_not_in_adapter';
    if (input.length !== 2) return 'test_needs_two_variables';
    if (!input.every(g => g && Array.isArray(g.values))) return 'values_not_numbers';
    return input[0].values.length !== input[1].values.length ? 'unaligned_pairs' : null;
  };
  /* the plan: Pearson's or Spearman's exactly as chosen, nothing added */
  const plans = c => !c.summary && !c.start && !(Array.isArray(c.blocks) ? c.blocks.length : c.blocks) && !c.sexWithin && !c.log && !c.reps && !c.period && !c.mixed && !c.family && !c.slope;
  const planWords = (id, o, tr) => (id === 'pearson' ? tr('Pearson correlation, two-sided') : id === 'spearman' ? tr('Spearman rank correlation, two-sided') : '');
  const planCompares = () => ({ control: '', pairs: 1 });

  /* ---------------- the datasheet: two measurements on each unit ---------------- */
  function gather({ t, X, a, labels, groupNames }, { tr, PL, root: W }) {
    const cols = t.cols.map(c => ({ name: c.name, cells: c.cells.slice(0, t.rows) })), need = { reason: tr('Mark two measurement columns in the datasheet.') };
    const w = W.TallyHandover.find({ cols, labels, options: {} });
    if (!w.ok || w.measures.length < 2) return need;
    const [jx, jy] = w.measures, id = w.id, cell = (j, r) => String(t.cols[j].cells[r] == null ? '' : t.cols[j].cells[r]).trim();
    const rows = [];
    for (let r = 0; r < t.rows; r++) {
      const x = cell(jx, r), y = cell(jy, r);
      if (!x && !y) continue;
      const lab = (labels.sheet.left || []).find(q => q.row === r && (q.col === undefined || q.col === jx || q.col === jy || (id >= 0 && q.col === id)));
      const mk = X.mark(t, r, jx) || X.mark(t, r, jy) || (id >= 0 ? X.mark(t, r, id) : null) || (lab ? { kind: 'out', text: lab.text || '' } : null);
      rows.push({ id: id >= 0 ? cell(id, r) : String(r + 1), group: '', value: x && y ? x + '\t' + y : '', holder: '', mark: mk && (mk.kind === 'out' || mk.kind === 'died') ? mk : null });
    }
    const hx = X.header(t, jx), hy = X.header(t, jy);
    return { sheet: { cols, labels }, rows, order: groupNames, measure: hy[0], unit: hy[3], unitShort: PL().unitShort(hy[3]), groupCol: t.cols[jy].name, measureCol: t.cols[jx].name,
      decimals: Math.max(decimalsOf(X, t, jx), decimalsOf(X, t, jy)), others: w.measures.slice(2).map(j => t.cols[j].name), holder: '', first: hx[0] };
  }
  /* the pages before the run */
  function screen(d, an, { tr, trn, PL }) {
    const live = d.rows.filter(r => !r.mark && r.value !== ''), out = d.rows.filter(r => r.mark && r.mark.kind === 'out').length, died = d.rows.filter(r => r.mark && r.mark.kind === 'died').length;
    const ids = live.map(r => r.id), unique = new Set(ids).size === ids.length, s = PL().subj({});
    const numeric = live.every(r => r.value.split('\t').every(v => NUMERIC.test(v)));
    return { card: tr('Relate two measurements'), title: tr('Relate two measurements'),
      heads: [tr('Columns'), tr('Pairs'), tr('Values'), tr('Left out or died')],
      cells: [`${d.measureCol}, ${d.groupCol}`, String(live.length), tr('Numbers'), [out ? trn(out, '1 left out', '{n} left out') : '', died ? trn(died, '1 died', '{n} died') : ''].filter(Boolean).join(', ') || tr('None')],
      checks: [[live.length >= 3, tr('Two measurements on each {one}', { one: s.one })], [unique, tr('One pair per {one}', { one: s.one })], [numeric, tr('Numeric values')]] };
  }

  /* ---------------- the Result page ---------------- */
  const sym = id => (id === 'pearson' ? 'r' : 'ρ');
  /* how the engine got Spearman's P (its test.method), one map for every page: the Result page's checks and details and the report */
  const pMethod = (m, tr) => ({ exact: tr('exact'), exact_permutation_with_ties: tr('exact over every ordering of the tied ranks'),
    edgeworth_as89: tr('the Edgeworth series approximation (AS 89)'), t_approximation: tr('the t approximation on n − 2 degrees of freedom') }[m] || '');
  /* mk marks a symbol for italics in the report (mark below); the Result page leaves it plain */
  const pIs = (m, tr, mk = x => x) => (!pMethod(m, tr) ? tr('how {P} was found is not known', { P: mk('P') }) : /^exact/.test(m) ? tr('{P} is {how}', { P: mk('P'), how: pMethod(m, tr) }) : tr('{P} is from {how}', { P: mk('P'), how: pMethod(m, tr) }));
  /* the tied values of Spearman's correlation, and how P was found (from the engine's method, never guessed) */
  const tiesWords = (ck, m, tr, mk) => tr('{some}; {how}', { some: ck.outcome === 'no_ties' ? tr('none') : tr('some'), how: pIs(m, tr, mk) });
  const ci = (e, tr) => (e && Array.isArray(e.ci) && fin(e.ci[0]) && fin(e.ci[1]) ? `95%${NB}CI ${num(e.ci[0], 2)} ${tr('to')} ${num(e.ci[1], 2)}` : '');
  /* the engine's P method in words, for the P value: "exact " before it where it is exact */
  const exactWord = (id, t, tr) => (id === 'spearman' && t && (t.method === 'exact' || t.method === 'exact_permutation_with_ties') ? tr('exact') + ' ' : '');
  /* r or rho with its interval, as "r = 0.94, 95% CI 0.81 to 0.98" */
  /* why a correlation has no interval (the engine's intervalReason), in words; D5 (families-r, 29 Nov 2026): at 1 or -1 the formula has no width */
  const noCi = (reason, tr) => (reason === 'interval_needs_4_pairs' ? tr('not given below 4 pairs') : reason === 'interval_needs_10_pairs' ? tr('not given below 10 pairs')
    : reason === 'rho_is_plus_or_minus_1' ? tr('not given: the correlation is 1 or −1, a perfect rank order, and the interval formula cannot be used there') : '');
  /* a correlation and its interval near 1 or -1, the three together: two decimals; three when a value short of 1 reads 1.00 at two;
     a value still reading 1.000 is a bound ("> 0.999"); an exact 1 or -1 is "1.00". -> { est, bound, ci } ('' when no interval) */
  function near(e, tr) {
    const has = Array.isArray(e.ci) && fin(e.ci[0]) && fin(e.ci[1]), vs = [e.estimate].concat(has ? e.ci : []);
    const d = vs.some(v => fin(v) && Math.abs(v) < 1 && Math.abs(+v.toFixed(2)) === 1) ? 3 : 2;
    const one = v => (!fin(v) ? { s: '' } : Math.abs(v) === 1 ? { s: num(v, 2) } : d === 3 && Math.abs(+v.toFixed(3)) === 1 ? { s: v > 0 ? `>${NB}0.999` : `<${NB}−0.999`, bound: true } : { s: num(v, d) });
    const [E, L, H] = vs.map(one), ciTxt = !has ? '' : L.bound && H.bound && L.s === H.s ? tr('{ci}: both ends {b}', { ci: `95%${NB}CI`, b: L.s }) : `95%${NB}CI ${L.s} ${tr('to')} ${H.s}`;
    return { est: E.s, bound: !!E.bound, ci: ciTxt };
  }
  /* "r = 0.94, 95% CI 0.81 to 0.98", "r > 0.999, 95% CI: both ends > 0.999"; symb: the symbol as it is written (marked in the report) */
  const estimate = (id, e, tr, reason, symb = sym(id)) => { const q = near(e, tr), w = q.ci ? '' : noCi(reason, tr);
    return `${symb}${NB}${q.bound ? '' : '=' + NB}${q.est}${q.ci ? ', ' + q.ci : w ? ', ' + tr('95% CI {why}', { why: w }) : ''}`; };
  /* the plain conclusion: which way, or that none is clear */
  const way = (e, t, alpha) => (fin(t.p) && t.p < alpha && fin(e.estimate) && e.estimate !== 0 ? (e.estimate > 0 ? 1 : -1) : 0);
  /* plain (the Result page, job plain-words, 6 Dec 2026): "higher x went with higher y" for "were positively correlated" (readability audit and review, 6 Dec 2026) */
  function conclusion(d, e, t, kit, caps, plain) {
    const { tr, cap } = kit, { x, y, many } = d, w = way(e, t, t.alpha || 0.05), v = { many, x: lower1(x.name), y: lower1(y.name) };
    const s = plain && w > 0 ? tr('higher {x} went with higher {y}', v) : plain && w < 0 ? tr('higher {x} went with lower {y}', v) : w > 0 ? tr('{x} and {y} were positively correlated', v) : w < 0 ? tr('{x} and {y} were negatively correlated', v) : tr('{x} and {y} were not significantly correlated', v);
    return caps ? cap(s) : w === 0 ? s.charAt(0).toLowerCase() + s.slice(1) : s;
  }
  function vars(p, kit) {
    const R0 = p.result, D = R0.data, s = kit.PL().subj(p.plan.answers);
    return { x: split(D.measureCol), y: split(D.groupCol), many: s.many, one: s.one, dec: Math.min(decimalsCap(D), Math.max(1, D.decimals || 2)) };
  }
  function drawn(kit, d, pr, a) {
    const { el, tr } = kit, F = kit.root.TallyFigures, D = d.D;
    if (!F || !F.make) return el('div', { class: 'rfig' }, el('p', { class: 'later-note', text: tr('The figure code is not in this page.') }));
    if (!F.make.preset && kit.root.TALLY_FIGURE_PRESET) F.make.preset = kit.root.TALLY_FIGURE_PRESET;
    const pts = [];
    for (let i = 0; i < D.groups[0].values.length; i++) if (fin(D.groups[0].values[i]) && fin(D.groups[1].values[i])) pts.push({ x: D.groups[0].values[i], y: D.groups[1].values[i] });
    const r = F.make({ graph: 'relate', key: { show: false } }, { points: pts, xTitle: titleOf(d.x), yTitle: titleOf(d.y) });
    if (!r.ok) return el('div', { class: 'rfig' }, el('p', { class: 'qerr', text: R.figureWords(r.reason, tr) }));
    const when = a && typeof a.when === 'string' && a.when.trim() ? ' ' + tr('at {when}', { when: a.when.trim() }) : '';
    const legend = tr('{y} against {x}{when} (n = {n} {many}). Each dot is one {one}.', { y: titleOf(d.y), x: lower1(titleOf(d.x)), when, n: pts.length, many: d.many, one: d.one });
    return el('figure', { class: 'rfig' }, el('div', { class: 'svgbox', svg: r.svg }), el('figcaption', {}, el('b', { text: tr('Figure 1.') + ' ' }), legend), kit.editLink());
  }
  function view(p, kit) {
    const { el, tr } = kit, f = (v, d) => kit.f(v, d).replace('-', '−'), R0 = p.result, D = R0.data, id = R0.primary.test, pr = R0.primary.result, v = vars(p, kit), d = Object.assign({ D }, v);
    const e = pr.effect, t = pr.test, rank = id === 'spearman', dec = v.dec;
    /* plain words (job plain-words, 6 Dec 2026): the finding with r or rho, its interval and P; the test, S or t and the P method are in All the details */
    const q = near(e, tr), why = q.ci ? '' : noCi(pr.intervalReason, tr), ciw = q.ci || (why ? tr('95% CI {why}', { why }) : '');
    const sentence = R.sciLine(conclusion(d, e, t, kit, true, true), `(${sym(id)}${NB}${q.bound ? '' : '=' + NB}${q.est}${ciw ? ', ' + ciw : ''}, ${pWords(t)})`);
    const head = ['', titleOf(v.x), titleOf(v.y)], gs = pr.groups;
    const rowsOf = rank ? [[tr('Median'), gs[0].median, gs[1].median]] : [[tr('Mean'), gs[0].mean, gs[1].mean], [tr('SD'), gs[0].sd, gs[1].sd]];
    const table = el('table', { class: 'rtab' }, el('thead', {}, el('tr', {}, head.map(h => el('th', { text: h })))),
      el('tbody', {}, rowsOf.map(r => el('tr', {}, el('td', { text: r[0] }), el('td', { text: f(r[1], dec) }), el('td', { text: f(r[2], dec) })))));
    const checks = [];
    const line = (lead, text) => el('p', { class: 'rcheck' }, el('b', { text: lead + ': ' }), text);
    if (id === 'pearson') {
      const sw = (pr.checks || []).find(c => c.method === 'shapiro_wilk');
      if (sw && sw.outcome === 'not_run') checks.push(line(tr('Normality around the line'), tr('not judged: with {n} pairs it cannot be told from a normal distribution; at least {need} are needed', { n: sw.n, need: sw.needs })));
      else if (sw && fin(sw.value)) checks.push(line(tr('Normality around the line'), (sw.outcome === 'no_departure' ? tr('consistent with a normal distribution') : tr('evidence that it departs from a normal distribution'))
        + ` (${tr('Shapiro-Wilk')} W${NB}=${NB}${num(sw.value, 2)}, ${pWords({ p: sw.p }, 2)}).`));
      const sp = (R0.robustness || []).find(q => q.test === 'spearman'), sr = sp && sp.result;
      if (sr && sr.ok) checks.push(line(tr('Spearman correlation, planned second'), `${(q => `${sym('spearman')}${NB}${q.bound ? '' : '=' + NB}${q.est}${q.ci ? ' (' + q.ci + ')' : ''}`)(near(sr.effect, tr))}, ${pWords(sr.test)}; ${conclusion(d, sr.effect, sr.test, kit, false)}.`));
      else if (sp) checks.push(line(tr('Spearman correlation, planned second'), tr('not available')));
    } else {
      const ck = (pr.checks || []).find(c => c.id === 'ties'), m = t.method;
      if (ck) checks.push(line(tr('Tied values'), tiesWords(ck, m, tr)));
    }
    const body = el('div', { class: 'rbody' }, table, checks.length ? el('h3', { class: 'checks', text: tr('Checks') }) : null, ...checks);
    return { words: [sentence], table: body, figure: drawn(kit, d, pr, p.plan.answers) };
  }

  /* ---------------- All the details ---------------- */
  function details(p, kit) {
    const { el, tr, trn, f, pTxt, kv } = kit, R0 = p.result, D = R0.data, id = R0.primary.test, pr = R0.primary.result, v = vars(p, kit), rank = id === 'spearman', dec = v.dec, t = pr.test, e = pr.effect;
    const gs = pr.groups, ofs = [v.x, v.y];
    const table = el('table', { class: 'rtab' }, el('thead', {}, el('tr', {}, [tr('Variable'), 'n', ...(rank ? [tr('Median')] : [tr('Mean'), tr('SD')])].map(h => el('th', { text: h })))),
      el('tbody', {}, gs.map((g, i) => el('tr', {}, el('td', { text: titleOf(ofs[i]) }), el('td', { text: String(g.n) }), ...(rank ? [g.median] : [g.mean, g.sd]).map(q => el('td', { text: f(q, dec) }))))));
    const data = [el('h3', { text: tr('Descriptives') }), table];
    if (id === 'pearson') {
      const inf = (R0.robustness || []).find(q => q.test === 'influence'), F = kit.root.TallyFigures;
      if (inf && inf.result && inf.result.ok && F && F.make) {
        const r = F.make({ graph: 'qq', key: { show: false } }, { influence: inf.result, xTitle: tr('Normal quantile'), yTitle: tr('Standardised residual') });
        data.push(el('h3', { text: tr('Normality around the line') }));
        data.push(r.ok ? el('figure', { class: 'rfig' }, el('div', { class: 'svgbox', svg: r.svg }), el('figcaption', {}, tr('Normal Q-Q plot of the standardised residuals of the line of {y} on {x}.', { y: lower1(titleOf(v.y)), x: lower1(titleOf(v.x)) })))
          : el('p', { class: 'qerr', text: R.figureWords(r.reason, tr) }));
        const lv = F.make({ graph: 'leverage', key: { show: false } }, { influence: inf.result, xTitle: tr('Leverage'), yTitle: tr('Standardised residual') });
        if (lv.ok) data.push(el('figure', { class: 'rfig', 'data-fig': 'leverage' }, el('div', { class: 'svgbox', svg: lv.svg }), el('figcaption', {}, tr("Standardised residual against leverage, n = {n}. Dashed lines: Cook's distance of 0.5 and 1. Values flagged as influential are labelled with their row in the datasheet; none is removed.", { n: inf.result.rows.length }))));
      }
    }
    const intervalWhy = noCi(pr.intervalReason, tr);
    const est = `${num(e.estimate, 3)}${ci(e, tr) ? ', ' + ci(e, tr) : intervalWhy ? ', ' + tr('95% CI {why}', { why: intervalWhy }) : ''}`;
    const test = [el('h3', { text: tr('Test') }),
      kv([[tr('Test'), rank ? tr('Spearman rank correlation, two-sided') : tr('Pearson correlation, two-sided')],
        rank && t.statistic !== 'S' ? null : [tr('Statistic'), rank ? `S = ${+Number(t.value).toFixed(2)}` : `t(${t.df}) = ${num(t.value, 2)}`],
        [tr('P value'), pWords(t, undefined, true).replace(/^P\u00a0=?\u00a0/, '').replace(/\u00a0/g, ' ')],
        rank && pMethod(t.method, tr) ? [tr('P value method'), pMethod(t.method, tr)] : null,
        [tr('Significance level'), String(t.alpha)]]),
      el('h3', { text: tr('Estimate') }),
      kv([[rank ? tr('Spearman rho') : tr('Pearson r'), est], rank ? null : [tr('r squared'), num(pr.standardised && pr.standardised.estimate, 3)]])];
    const n = pr.counts && Number.isFinite(pr.counts.pairs) ? pr.counts.pairs : gs[0].n;
    return { data, test, analysed: trn(n, '1 pair', '{n} pairs') };
  }

  /* ---------------- the report's words (report-writer.js, report-page.js; families/registry.js report) ---------------- */
  /* the facts of the report's own result c: the two measurements (x is the first column, as on the Result page), the pairs used and left out */
  function ofReport(c) {
    const m = c.measures[0], r = m && c.results[m.key], pr = r && r.primary && r.primary.result;
    if (!pr || !pr.ok) return null;
    const g = r.input.groups, pairs = pr.counts && fin(pr.counts.pairs) ? pr.counts.pairs : g[0].values.length;
    const left = (r.unit && fin(r.unit.leftMissing) ? r.unit.leftMissing : 0) + (pr.counts && fin(pr.counts.lostPairs) ? pr.counts.lostPairs : 0);
    return { m, r, pr, id: r.primary.test, x: split(g[0].name), y: split(g[1].name), pairs, left, d: { x: split(g[0].name), y: split(g[1].name), many: c.many } };
  }
  /* the report's runs: only the symbols this file writes are italic (P, r, t, ρ, S, W), each marked where it is written (mark), never
     found by reading the text, so a measurement named "P" stays plain; the marks are taken out of names from the file (split) */
  const mark = x => `\u0001${x}\u0002`;
  const italicP = s => String(s).split(/\u0001([PrtSρW])\u0002/).map((t, i) => (i % 2 ? { text: t, italic: true } : t)).filter(t => t !== '');
  /* P as the report writes it everywhere (the writer's fmtP and bound): "P = 0.0033", "P < 0.0001" */
  /* t: the engine's test (or check) record; its bound wins (assoc.mjs: pBound 'below_0_001', the only one it gives) */
  const pRep = (t, kit) => (t && t.pBound === 'below_0_001' ? `${mark('P')}${NB}<${NB}0.001` : mark('P') + kit.bound(' = ' + (kit.fmtR ? kit.fmtR(t) : kit.fmtP(t && t.p))).replace(/ /g, NB));
  /* a Spearman P from the t approximation: the engine gives its degrees of freedom, not its t, so the df are said (no t is worked out here) */
  const statRep = (id, t, kit) => (id === 'pearson' ? `${mark('t')}(${t.df})${NB}=${NB}${num(t.value, 2)}, ` : t.statistic === 'S' && fin(t.value) ? `${mark('S')}${NB}=${NB}${+t.value.toFixed(2)}, `
    : t.method === 't_approximation' && fin(t.df) ? kit.tr('t approximation on {df} degrees of freedom', { df: t.df }) + ', ' : '') + kit.tr('two-sided') + ' ' + exactWord(id, t, kit.tr) + pRep(t, kit);
  const testLong = (id, tr) => (id === 'spearman' ? tr("Spearman's rank correlation") : tr("Pearson's correlation"));
  const indep = (c, { tr, row }) => row(tr('Independence'), c.alone ? tr('Each {one} was {kept} alone. No averaging was needed; the {one} is the unit', { one: c.one, kept: c.kept })
    : tr('Not known: how the {many} were housed was not entered. The analysis treats each {one} as one independent value; if they shared a container, the container should be the unit', { many: c.many, one: c.one }));
  const leftWords = (k, c, tr) => (k === 1 ? tr('1 {one} was left out because a value was missing.', { one: c.one }) : tr('{n} {many} were left out because a value was missing.', { n: k, many: c.many }));
  const cap1 = t => t.charAt(0).toUpperCase() + t.slice(1);
  function missingRow(c, x, { tr, row }) {
    const marked = (Array.isArray(c.data.leftOut) ? c.data.leftOut : []).map(q => tr('{id}: left out, because {why}', { id: q.id || tr('not known'), why: R.reasonOf(q.reason, tr) }));
    if (!x.left && !marked.length) return row(tr('Missing values'), tr('None: all {n} {many} have both measurements, and all were used', { n: x.pairs, many: c.many }));
    const lead = x.left ? cap1(leftWords(x.left, c, tr)) : '';
    return row(tr('Missing values'), [lead, marked.join('; ') + (marked.length ? '.' : ''), tr('The analysis used the {n} complete pairs; nothing was filled in or estimated', { n: x.pairs })].filter(Boolean).join(' '));
  }
  const report = {
    about: (tid, prim, groups, { tr }) => ({ rank: tid === 'spearman', control: '', testThe: testLong(tid, tr), testName: testLong(tid, tr),
      units: prim && prim.counts && fin(prim.counts.pairs) ? prim.counts.pairs : undefined }),
    pairs: () => [],
    rankWay: () => undefined,
    overall: () => [],
    testRow(c, nP, { tr }) {
      const t = (ofReport(c) || {}).pr, m = t && t.test && t.test.method;
      return c.test === 'spearman'
        ? italicP(tr("Association was tested with Spearman's rank correlation (two-sided), with a 95% CI by the method of Bonett and Wright") + (pMethod(m, tr) ? '. ' + pIs(m, tr, mark) : ''))
        : tr("Association was tested with Pearson's correlation (two-sided), with a 95% CI from Fisher's z");
    },
    shapeRow: () => '',
    effectRows: () => [],
    checkName: () => null,
    checkShort: () => null,
    checkOverall: () => [],
    figure: () => ({ rank: false, welchPairs: false }),
    /* "How the test was chosen": the question and the unit, for two measurements of each unit */
    how(c, { tr }) {
      const x = ofReport(c); if (!x) return null;
      return { question: tr('How closely {x} and {y} go together in the {many}', { x: lower1(x.x.name), y: lower1(x.y.name), many: c.many }),
        unit: [tr('Measurements and unit'), tr('{x} and {y}, both measured on each of {n} {many}.', { x: x.x.name, y: lower1(x.y.name), n: x.pairs, many: c.many }) + ' ' +
          (c.alone ? tr('Each {one} was {kept} alone; thus, each {one} is the experimental unit', { one: c.one, kept: c.kept }) : tr('How the {many} were housed is not known, so whether one could affect another is not known', { many: c.many }))] };
    },
    /* Figure 1: the Result page's scatter plot (the figure code's 'relate' graph), set out by the report page's panel */
    draw(c, pageW, { tr, panel }) {
      const m = c.plan.measures[0], r = m && c.results[m.key], g = r && r.input && r.input.groups;
      if (!g || g.length !== 2 || typeof panel !== 'function') return { ok: false, reason: tr('no figure is drawn for this test') };
      const points = [];
      for (let i = 0; i < g[0].values.length; i++) if (fin(g[0].values[i]) && fin(g[1].values[i])) points.push({ x: g[0].values[i], y: g[1].values[i] });
      return panel([{ description: { graph: 'relate', key: { show: false }, size: { h: 60, w: 70 } }, data: { points, xTitle: titleOf(split(g[0].name)), yTitle: titleOf(split(g[1].name)) } }]);
    },
    section(id, c, kit) {
      const { tr, row, fixed, dp, cap } = kit, x = ofReport(c);
      if (!x) return null;
      const { pr, id: T, m } = x, e = pr.effect, t = pr.test, rank = T === 'spearman', s = { tr, cap };
      if (id === 'methods') {
        const pl = c.plan, who = c.who, n = Number.isFinite(c.data.entered) ? c.data.entered : x.pairs + x.left;
        const v = { n, who, latin: pl.latin ? kit.I(pl.latin) : '', ids: c.data.ids || '', x: x.x.name, y: lower1(x.y.name) };
        const first = kit.rich(pl.latin && c.data.ids ? '{n} {who} ({latin}; {ids}) were studied. {x} and {y} were measured on each.' : pl.latin ? '{n} {who} ({latin}) were studied. {x} and {y} were measured on each.'
          : c.data.ids ? '{n} {who} ({ids}) were studied. {x} and {y} were measured on each.' : '{n} {who} were studied. {x} and {y} were measured on each.', v);
        const unitS = c.alone ? tr('Each {one} was {kept} alone, so the {one} was the unit of analysis.', { one: c.one, kept: c.kept })
          : tr('The analysis treated each row as an independent observation. Check that the rows represent separate experimental units.');
        const used = n > x.pairs ? tr('{used} of {all} {many} had both measurements and were used; the others are described in the supplementary information.', { used: x.pairs, all: n, many: c.many })
          : tr('All {n} {many} had both measurements and were used.', { n: x.pairs, many: c.many });
        const again = kit.runsLine(c.data.runs);
        return { id: 'methods', heading: tr('Methods'), paragraphs: [kit.merge([...first, ' ' + [unitS, used].join(' ')])].concat(again ? [again] : []) };
      }
      if (id === 'results') {
        const d = dp(m), gs = pr.groups;
        const t1 = rank ? { columns: [tr('Measurement'), tr('Median')], rows: gs.map((q, i) => [titleOf([x.x, x.y][i]), fixed(q.median, d)]) }
          : { columns: [tr('Measurement'), tr('Mean'), tr('SD')], rows: gs.map((q, i) => [titleOf([x.x, x.y][i]), fixed(q.mean, d), fixed(q.sd, d)]) };
        const lead = R.sciLine(conclusion(x.d, e, t, s, true), `(${rank ? tr('Spearman') : tr('Pearson')} ${estimate(T, e, tr, pr.intervalReason, mark(sym(T)))}, ${statRep(T, t, kit)})`);
        const n = x.left ? tr('{n} complete pairs were analysed; {left}', { n: x.pairs, left: leftWords(x.left, c, tr) })
          : tr('{n} complete pairs were analysed.', { n: x.pairs });
        return { id: 'results', heading: tr('Results'), tables: [t1], paragraphs: [italicP([lead, n].join(' ')), tr('How the test was chosen, the checks and the methods are in the supplementary information.')], screenOnly: [1] };
      }
      if (id === 'figure') {
        return { label: tr('Figure 1.'), caption: tr('{y} against {x}{when} (n = {n} {many}). Each dot is one {one}.', { y: titleOf(x.y), x: lower1(titleOf(x.x)), when: '', n: x.pairs, many: c.many, one: c.one }) };
      }
      if (id === 'checks') {
        const rows = [indep(c, kit)];
        if (!rank) {
          const sw = (pr.checks || []).find(q => q.method === 'shapiro_wilk');
          rows.push(row(tr('Normality around the line'), sw && sw.outcome === 'not_run' ? tr('Not judged: {n} pairs are too few to judge; at least {need} are needed.', { n: sw.n, need: sw.needs })
            : sw && fin(sw.value) ? italicP((sw.outcome === 'no_departure' ? tr('Consistent with a normal distribution') : tr('Evidence that it departs from a normal distribution')) + ` (${tr('Shapiro-Wilk')} ${mark('W')}${NB}=${NB}${num(sw.value, 2)}, ${pRep(sw, kit)})`)
              : tr('Not known')));
        } else {
          const ck = (pr.checks || []).find(q => q.id === 'ties');
          if (ck) rows.push(row(tr('Tied values'), italicP(cap(tiesWords(ck, t.method, tr, mark)))));
        }
        rows.push(missingRow(c, x, kit));
        return { id: 'checks', heading: tr('Assumption checks and what was found'), rows };
      }
      if (id === 'robust') {
        const sp = (x.r.robustness || []).find(q => q.test === 'spearman'), sr = sp && sp.result;
        if (rank || !sp) return null;
        const planned = c.sealed && !kit.afterData(c) && c.plan.robustnessPlanned;
        const nq = sr && sr.ok ? near(sr.effect, tr) : null;
        const found = nq ? `${mark('ρ')}${NB}${nq.bound ? '' : '=' + NB}${nq.est}${nq.ci ? ' (' + nq.ci + ')' : ''}, ${pRep(sr.test, kit)}` : tr('not known, not run');
        const wS = sr && sr.ok ? way(sr.effect, sr.test, t.alpha || 0.05) : null, wP = way(e, t, t.alpha || 0.05), agree = wS === null ? null : wS === wP;
        const meaning = agree === null ? tr('Whether the conclusion depends on the method is not known')
          : !agree && wS * wP < 0 ? tr("It disagreed with Pearson's correlation on the direction of the relationship. Pearson's correlation is kept, as {chosen}, but the conclusion depends on the method and should be read with care", { chosen: c.sealed ? tr('planned') : tr('chosen') })
          : agree ? tr("It agreed with Pearson's correlation ({same}), so the conclusion does not depend on the method", { same: conclusion(x.d, e, t, s, false) })
            : tr("It disagreed with Pearson's correlation on whether the two are significantly correlated. Pearson's correlation is kept, as {chosen}, but the conclusion depends on the method and should be read with care", { chosen: c.sealed ? tr('planned') : tr('chosen') });
        return { id: 'robust', heading: planned ? tr('Extra checks, planned in advance') : tr('Extra checks, not planned in advance'),
          paragraphs: [tr('The analysis was repeated with a method that assumes less about the shape of the data.')],
          rows: [row(tr("Spearman's rank correlation"), italicP(found + '. ' + meaning))] };
      }
      if (id === 'effect') {
        const q = near(e, tr), w = q.ci ? ` (${q.ci})` : noCi(pr.intervalReason, tr) ? ' (' + tr('95% CI {why}', { why: noCi(pr.intervalReason, tr) }) + ')' : '';
        const rows = [row(rank ? tr('Spearman rho') : tr('Pearson r'), q.est + w)];
        if (!rank && pr.standardised && fin(pr.standardised.estimate)) rows.push(row(tr('r squared'), num(pr.standardised.estimate, 2)));
        return { id: 'effect', heading: tr('Effect sizes'), rows };
      }
      if (id === 'data') {
        const e2 = Number.isFinite(c.data.entered) ? c.data.entered : null;
        return { id: 'data', heading: tr('Data used'), rows: [row(cap(c.many), e2 == null ? tr('{n} analysed; how many were entered is not known', { n: x.pairs })
          : tr('{e} entered{ids}; {used} with both measurements analysed', { e: e2, ids: c.data.ids ? tr(' ({ids})', { ids: c.data.ids }) : '', used: e2 === x.pairs ? tr('all {n}', { n: x.pairs }) : String(x.pairs) }))] };
      }
      return null;
    },
  };

    const planCount = (id, { alpha }, tr) => ({ level: tr('Significance level {a}, one correlation', { a: alpha }), comparisons: tr('One correlation') });
R.register({ id: 'correlation', tests: TESTS, names: NAMES, fits, runs, view, details, plans, planWords, planCompares, planCount, gather, screen, report });
})(typeof window !== 'undefined' ? window : globalThis);
