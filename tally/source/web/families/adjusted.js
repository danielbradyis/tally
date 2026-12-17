// The adjusted-comparison family (job wire-three, 5 Dec 2026): groups compared allowing for something measured or set
// beforehand, with no interaction. `ancova`: the end value allowing for the start value (analysis of covariance;
// engine/results/ancova.mjs ancova). `additive`: a general linear model with no interaction, the groups compared allowing
// for blocks (sex, batch, start day, a shared cage) and, when the sheet has one, the start value (ancova.mjs additive).
// The test for the groups is the engine's: with two groups the t of the adjusted difference, with three or more the
// Type II F and each group against the control, Holm-adjusted. Adjusted means are the engine's emmeans means (the start
// value at its mean, every block level weighted equally). Numbers come only from the engine; the figure (each value, the
// adjusted means with their 95% CI) is drawn here in the style of families/factors.js, since the figure code has no graph
// of adjusted means. The data are read from the sheet by gather (as families/survival.js), so two groups and three or more
// are one test each. The contract: families/registry.js. MIT License, Copyright (c) 2026 Daniel Brady.
(function (root) {
  'use strict';
  const R = root.TallyResultFamilies || (typeof module === 'object' && module.exports && typeof require === 'function' ? require('./registry.js') : null);
  const decimalsCap = D => R.decimalsCap(D);   /* 3 decimals, more for small values (registry.js; trial-gaps c) */
  const decimalsOf = (X, t, j) => R.places(X, t, j);   /* counts 4e-3 as 3 decimals (registry.js; trial-gaps c) */
  if (!R) return;
  const TESTS = { ancova: { input: { kind: 'variables' }, extra: [], report: true }, additive: { input: { kind: 'variables' }, extra: [], report: true } };
  const NAMES = { ancova: 'Analysis of covariance (ANCOVA): the end value allowing for the start value', additive: 'Additive model (a general linear model with no interaction)' };
  const NB = ' ', MINUS = '−';
  const fin = v => typeof v === 'number' && Number.isFinite(v);
  const isRec = v => v !== null && typeof v === 'object' && !Array.isArray(v);
  const num = (v, d) => { if (!fin(v)) return ''; const s = v.toFixed(d); return (/^-0\.?0*$/.test(s) ? s.slice(1) : s).replace('-', MINUS); };
  const colName = s => String(s || '').replace(/\s*\([^)]*\)\s*$/, '').trim();
  const lower1 = s => { const w = String(s).split(/\s/)[0]; return w === w.toUpperCase() && /[A-Z]/.test(w) ? String(s) : String(s).charAt(0).toLowerCase() + String(s).slice(1); };
  const pEq = t => R.P.bound(`P${NB}=${NB}${R.P.text(t.p, t.shown, t.belowFloor)}`);
  const pHolm = c => R.P.bound(`P${NB}=${NB}${R.P.text(c.pHolm, c.pHolmShown, false)}`);
  const pCheck = p => R.P.eq(p).replace(/\u00a0/g, NB);   /* one formatter for the checks: 2 significant figures, < 0.001 alone (wording job, 7 Dec 2026) */

  /* ---------------- the datasheet: group, value, start value (and blocks) of each unit ---------------- */
  const roleAt = (labels, role) => (labels && Array.isArray(labels.cols) ? labels.cols.findIndex(c => c && c.role === role) : -1);
  function gather({ t, X, a, labels, groupNames }, { tr, PL, root: W }) {
    const cols = t.cols.map(c => ({ name: c.name, cells: c.cells.slice(0, t.rows) }));
    const named = String(a.measure || '').trim();
    let w = W.TallyHandover.find({ cols, labels, options: named ? { order: groupNames, measure: named } : { order: groupNames } });
    if (!w.ok && w.reason === 'measure_not_found') w = W.TallyHandover.find({ cols, labels, options: { order: groupNames } });
    if (!w.ok || w.group < 0 || w.measure < 0) return { reason: tr('Mark a group column and a measurement column in the datasheet.') };
    const jg = w.group, jy = w.measure, jx = roleAt(labels, 'covariate'), id = w.id, cell = (j, r) => String(t.cols[j].cells[r] == null ? '' : t.cols[j].cells[r]).trim();
    /* units kept together in a holder (cage, pot): the holder is what is counted, as the hand-over counts it (result.js gather) */
    const hc = labels.sheet && labels.sheet.together === true && w.holder >= 0 ? w.holder : -1, rows = [];
    for (let r = 0; r < t.rows; r++) {
      const g = cell(jg, r), y = cell(jy, r), x = jx >= 0 ? cell(jx, r) : '';
      if (!g && !y) continue;
      const lab = ((labels.sheet && labels.sheet.left) || []).find(q => q.row === r && (q.col === undefined || q.col === jy || q.col === jx || (id >= 0 && q.col === id)));
      const mk = X.mark(t, r, jy) || (id >= 0 ? X.mark(t, r, id) : null) || (lab ? { kind: 'out', text: lab.text || '' } : null);
      rows.push({ row: r, id: id >= 0 ? cell(id, r) : String(r + 1), group: g, value: y, start: x, holder: hc >= 0 ? cell(hc, r) : '', mark: mk && (mk.kind === 'out' || mk.kind === 'died') ? mk : null });
    }
    const seen = [...new Set(rows.map(q => q.group).filter(Boolean))];
    const order = groupNames.length && groupNames.every(n => seen.includes(n)) && seen.every(n => groupNames.includes(n)) ? groupNames : seen;
    /* the columns allowed for (blocks), as the hand-over reads them: a given or kind column marked to allow for, a start day, a source */
    const allow = (labels.cols || []).map((c, j) => (c && ((['given', 'kind'].includes(c.role) && c.compare === 'allow') || ['start', 'source'].includes(c.role)) ? j : -1)).filter(j => j >= 0 && j < t.cols.length).map(j => t.cols[j].name);
    const head = X.header(t, jy), nm = W.TallyNames ? W.TallyNames.measure(t, jy) : null;
    return { sheet: { cols, labels }, rows, order, measure: nm && nm.name ? nm.name : head[0], unit: head[3], unitShort: nm ? nm.unit : PL().unitShort(head[3]), groupCol: t.cols[jg].name, measureCol: t.cols[jy].name,
      decimals: decimalsOf(X, t, jy), others: [], holder: hc >= 0 ? colName(t.cols[hc].name) : '', startCol: jx >= 0 ? t.cols[jx].name : '', allowCols: allow };
  }
  const NUM = /^\s*[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?\s*$/;
  function screen(d, an, { tr, trn, PL, list }) {
    const id = an && an.id, live = d.rows.filter(r => !r.mark && r.value !== ''), out = d.rows.filter(r => r.mark && r.mark.kind === 'out').length, died = d.rows.filter(r => r.mark && r.mark.kind === 'died').length;
    const s = PL().subj({}), ids = live.map(r => r.id), unique = new Set(ids).size === ids.length, k = d.order.length;
    const per = g => (d.holder ? new Set(live.filter(r => r.group === g && r.holder).map(r => r.holder)).size : live.filter(r => r.group === g).length);
    const needStart = id === 'ancova';
    return { card: tr('Compare groups'), title: tr('Compare groups'),
      heads: [tr('Columns'), tr('Groups'), d.holder ? tr('{u} per group', { u: d.holder }) : tr('Per group'), tr('Values'), tr('Left out or died')],
      cells: [[d.groupCol].concat(d.allowCols || [], [d.startCol, d.measureCol]).filter(Boolean).join(', '), d.order.join(', '), list(d.order.map(g => String(per(g)))), tr('Numbers'),
        [out ? trn(out, '1 left out', '{n} left out') : '', died ? trn(died, '1 died', '{n} died') : ''].filter(Boolean).join(', ') || tr('None')],
      checks: [d.holder ? [true, tr('One value per {one}: the mean of its rows', { one: d.holder.toLowerCase() })] : [unique, tr('One value per {one}', { one: s.one })],
        [k >= 2, k === 2 ? tr('Two groups') : tr('{n} groups', { n: k })],
        [live.every(r => NUM.test(r.value)), tr('Numeric values')]].concat(needStart ? [[!!d.startCol && live.every(r => NUM.test(r.start)), tr('A start value for each one')]] : []) };
  }

  /* ---------------- the engine ---------------- */
  const fits = (id, input) => {
    if (!isRec(input) || !Array.isArray(input.y) || !Array.isArray(input.group)) return 'test_not_in_adapter';
    if (input.group.length !== input.y.length) return 'columns_differ_in_length';
    if (id === 'ancova' && (!Array.isArray(input.start) || input.start.length !== input.y.length)) return 'test_needs_a_start_value';
    /* the additive model needs something to allow for: a block or the start value (the engine refuses nothing_to_allow_for); said before it is run, so the list gives the reason */
    if (id === 'additive' && !Array.isArray(input.start) && !Object.keys(input).some(k => /^block\d+$|^holderBlock$/.test(k))) return 'nothing_to_allow_for';
    return new Set(input.group.map(String)).size < 2 ? 'fewer_than_2_groups' : null;
  };
  /* what the result keeps of the input: each group's values (one per unit, as the engine counted them) and start values, with the columns' names */
  function input(b) {
    const x = b.input, o = b.options || {}, c = b.columns || {}, names = Array.isArray(c.names) ? c.names : [];
    const seen = [...new Set(x.group.map(String))], ctl = o.control !== undefined ? String(o.control) : null, order = ctl && seen.includes(ctl) ? [ctl, ...seen.filter(g => g !== ctl)] : seen;
    const of = g => x.group.map((v, i) => (String(v) === g ? i : -1)).filter(i => i >= 0);
    const about = { gcol: names[0] || '', cov: c.covariate || '', blocks: Array.isArray(c.blocks) ? c.blocks.map(String) : [] };
    const groups = order.map(g => Object.assign({ name: g, values: of(g).map(i => x.y[i]) }, Array.isArray(x.start) ? { start: of(g).map(i => x.start[i]) } : {}, about));
    return { groups, missing: groups.map(g => ({ name: g.name, count: 0 })) };
  }
  async function runs(A, id, inp, options, unit, call) {
    return { primary: await call(A, id, inp, options), robustness: [], power: null, means: [] };
  }
  /* the engine ran the plan's test: its level, two-sided for two groups, Holm over each group against the control for more */
  const plannedAs = (an, pr) => !!(pr && pr.ok && pr.test && pr.test.alpha === an.alpha
    && (pr.effect && pr.effect.family ? /^holm/.test(String(pr.effect.family.adjustment)) && pr.effect.family.rule === 'each_against_control' : pr.test.sided === 'two'));

  /* ---------------- the plan ---------------- */
  /* the question flow's choice runs as chosen: one factor, a start value for ANCOVA; nothing the engine cannot take (no repeats, no log scale, no holder summary asked) */
  const plans = (c, g) => { const k = c.k || g.length;
    return k >= 2 && (!c.factors || c.factors === 'one') && !c.log && !c.reps && !c.period && !c.mixed && !c.family && !c.sexWithin && !c.slope && (!c.summary || c.summary === 'mean') && (c.id !== 'ancova' || c.start !== false); };
  /* the names the question flow's chooser gives the additive model (tools/session-tester/choice.js, route C32): "the additive model: the
     sides compared, allowing for {what} (no interaction)", after "One value per {holder}, then " when each holder's mean is the unit. The
     list it allows for differs with every plan, so the list returned answers includes() by that pattern (plan.js name check); a log scale,
     a rate or the sexes averaged inside a holder carry other words and stay refused, as plans() refuses them (job wiring-followups, 5 Dec 2026) */
  const FLOW_ADDITIVE = /^(?:One value per [^,()]+, then )?the additive model: the sides compared, allowing for [^()]+ \(no interaction\)$/i;
  const named = id => (id === 'additive' ? Object.assign([], { includes: n => FLOW_ADDITIVE.test(String(n || '')) }) : []);
  const planWords = (id, o, tr) => (id === 'ancova' ? tr('Analysis of covariance: the end value allowing for the start value, each group against the first, Holm-adjusted, two-sided')
    : tr('General linear model with no interaction, allowing for the blocks, each group against the first, Holm-adjusted, two-sided'));
  /* two groups: one comparison; three or more: each group against the plan's first, which the hand-over passes to the engine as the control */
  const planCompares = (c, g, k) => { const n = k || g.length; return n > 2 && g.length ? { control: String(g[0]), pairs: n - 1 } : { control: '', pairs: 1 }; };

  /* ---------------- the facts of a result ---------------- */
  function facts(p, kit) {
    const { tr, PL } = kit, R0 = p.result, D = R0.data, pr = R0.primary.result, a = p.plan.answers, s = PL().subj(a), g0 = D.groups[0] || {};
    /* the engine's level names to the names shown (a group renamed since keeps its place) */
    const shownName = l => { const i = (pr.levels || []).indexOf(l), g = i >= 0 && pr.groups && pr.groups[i]; return g ? String(g.name) : String(l); };
    const many = D.holder ? R.plural(D.holder.toLowerCase()) : PL().unitIsHolder(a) ? tr('cages') : s.many;
    const one = D.holder ? D.holder.toLowerCase() : PL().unitIsHolder(a) ? tr('cage') : s.one;
    const dd = Math.min(decimalsCap(D), Math.max(1, D.decimals || 2)), u = D.unitShort || '', du = PL().diffUnit(D.unit) || u;
    const ef = pr.effect || {}, two = (pr.levels || []).length === 2, cons = two ? [Object.assign({ pHolm: pr.test.p, pHolmShown: pr.test.shown, t: pr.test.value }, ef)] : (ef.contrasts || []);
    const start = colName(g0.cov || D.startCol || ''), blocks = (g0.blocks || []).map(colName);
    const alpha = (R0.planned && R0.planned.alpha) || a.alpha || pr.test.alpha || 0.05;
    return { R0, D, pr, s, many, one, dd, u, du, two, cons, start, blocks, alpha, name: shownName, ctl: shownName((pr.levels || [])[0]), log: pr.scale === 'log', sig: fin(pr.test.p) && pr.test.p < alpha, id: R0.primary.test };
  }
  /* what is allowed for, in words: "the start weight", "sex and batch", "sex, batch and the start weight" */
  function allowed(x, tr, list) {
    const parts = x.blocks.map(lower1).concat(x.start ? [tr('the {s}', { s: lower1(x.start) })] : []);
    return parts.length ? list(parts) : tr('the start value');
  }
  /* the numbers of one comparison, for the brackets: "adjusted mean difference, B minus A: 2.33 g, 95% CI -0.29 to 4.94 g; t(20) = 1.85, P = 0.079" */
  function item(x, c, tr, plain) {
    const range = `${num(c.ci[0], x.dd)} ${tr('to')} ${num(c.ci[1], x.dd)}${x.du ? NB + x.du : ''}`, est = `${num(c.estimate, x.dd)}${x.du ? NB + x.du : ''}`;
    const label = tr('adjusted mean difference, {a} minus {b}', { a: x.name(c.of[0]), b: x.name(c.of[1]) });
    return plain ? tr('{label}: {est}, 95%{nb}CI {r}, {p}', { label, est, nb: NB, r: range, p: (x.two ? '' : tr('adjusted') + ' ') + (x.two ? pEq(x.pr.test) : pHolm(c)) })
      : tr(x.two ? '{label}: {est}, 95%{nb}CI {r}{g}; t({d}){nb}={nb}{t}, {p}' : '{label}: {est}, 95%{nb}CI {r}{g}; t({d}){nb}={nb}{t}, {p}', { label, est, nb: NB, r: range, g: gWords(c, tr), d: c.df, t: num(c.t, 2), p: (x.two ? '' : tr('Holm-adjusted') + ' ') + (x.two ? pEq(x.pr.test) : pHolm(c)) });
  }
  /* the adjusted difference's Hedges' g (effect-gaps, 5 Dec 2026, Q190: every result shows its effect size): "; Hedges' g 0.39, 95% CI −0.07 to 0.86" */
  const gOk = c => !!(c && c.standardised && fin(c.standardised.estimate));
  const gWords = (c, tr) => (!gOk(c) ? '' : '; ' + (Array.isArray(c.standardised.ci) ? tr('Hedges’ g{nb}={nb}{g}, 95%{nb}CI {lo} to {hi}', { nb: NB, g: num(c.standardised.estimate, 2), lo: num(c.standardised.ci[0], 2), hi: num(c.standardised.ci[1], 2) }) : tr('Hedges’ g{nb}={nb}{g}', { nb: NB, g: num(c.standardised.estimate, 2) })));
  /* which SD, and that the interval is approximate (and, with several comparisons, not adjusted), said once */
  const gSd = (x, tr) => (!x.cons.some(gOk) ? '' : x.two ? tr('Hedges’ g is the adjusted difference divided by the pooled within-group SD of {m}, which is not adjusted for the covariates; its 95% CI is approximate.', { m: lower1(x.D.measure) })
    : tr('Hedges’ g is each adjusted difference divided by the pooled within-group SD of {m}, which is not adjusted for the covariates; its 95% CI is approximate and, like that of the difference, is not adjusted for multiple comparisons.', { m: lower1(x.D.measure) }));
  /* the result in words: the plain sentence and the scientific line, then the comparisons (three or more groups) */
  /* kit.plain: the Result page's words (job plain-words, 6 Dec 2026): the finding, each adjusted difference with its CI and P; the test, F,
     t, Hedges' g and Holm are in All the details. The report keeps the full words. */
  function words(x, kit) {
    const { tr, list } = kit, m = lower1(x.D.measure), what = allowed(x, tr, list), plainPage = !!kit.plain;
    if (x.two) {
      const c = x.cons[0], up = c.estimate > 0, b = x.name(c.of[0]), a = x.name(c.of[1]);
      const lead = x.sig ? tr('Allowing for {w}, {m} was {hl} in the {b} group than in the {a} group', { w: what, m, hl: up ? tr('higher') : tr('lower'), b, a })
        : tr('Allowing for {w}, {m} did not differ significantly between the {b} and {a} groups', { w: what, m, b, a });
      const sentence = R.sciLine(lead, `(${item(x, c, tr, plainPage)})`);
      return plainPage ? [R.P.bound(sentence)] : [R.P.main(sentence), gSd(x, tr)].filter(Boolean);
    }
    const lead = x.sig ? tr('Allowing for {w}, {m} differed between the groups', { w: what, m }) : tr('Allowing for {w}, {m} did not differ significantly between the groups', { w: what, m });
    const t = x.pr.test, stat = plainPage ? pEq(t) : tr('F({d1}, {d2}){nb}={nb}{F}, {p}', { d1: t.df[0], d2: t.df[1], F: num(t.value, 2), p: pEq(t), nb: NB });
    const first = R.sciLine(lead, `(${stat})`);
    /* each comparison against the first group, as a sentence of its own */
    const cmp = x.cons.map(c => { const hi = c.estimate > 0, a = x.name(c.of[0]), b = x.name(c.of[1]), sig = c.pHolm < x.alpha;
      const body = sig ? tr('{m} was {hl} in the {a} group than in the {b} group', { m: R.cap1(m), hl: hi ? tr('higher') : tr('lower'), a, b }) : tr('{m} did not differ significantly between the {a} and {b} groups', { m: R.cap1(m), a, b });
      return `${body} (${item(x, c, tr, plainPage)}).`; }).join(' ');
    return plainPage ? [R.P.bound(first), R.P.bound(cmp)] : [R.P.main(first), R.P.main(cmp), gSd(x, tr)].filter(Boolean);
  }
  /* the checks the engine made, each with its conclusion: [{ label, text }] */
  function checks(x, tr) {
    const out = [], ck = x.pr.checks || [], hs = ck.find(c => c.id === 'homogeneity_of_slopes'), sw = ck.find(c => c.id === 'residual_shape'), size = ck.find(c => c.id === 'units_per_group');
    if (hs) out.push({ label: tr('Same slope in every group'), text: hs.outcome === 'not_computable' ? tr('not judged')
      : hs.outcome === 'slopes_differ' ? tr('the slope of {m} on {s} differs between the groups (F({d1}, {d2}){nb}={nb}{F}, {p}), so the adjusted difference depends on the start value', { m: lower1(x.D.measure), s: lower1(x.start || tr('the start value')), d1: hs.df[0], d2: hs.df[1], F: num(hs.value, 2), p: pCheck(hs.p), nb: NB })
      : tr('the slopes did not differ significantly between the groups (F({d1}, {d2}){nb}={nb}{F}, {p})', { d1: hs.df[0], d2: hs.df[1], F: num(hs.value, 2), p: pCheck(hs.p), nb: NB }) });
    if (sw) out.push({ label: tr('Normality of the residuals'), text: sw.outcome === 'no_departure' ? tr('consistent with a normal distribution (Shapiro-Wilk W{nb}={nb}{w}, {p})', { nb: NB, w: num(sw.value, 2), p: pCheck(sw.p) })
      : sw.outcome === 'departure' ? tr('not consistent with a normal distribution (Shapiro-Wilk W{nb}={nb}{w}, {p}); treat the P values as approximate', { nb: NB, w: num(sw.value, 2), p: pCheck(sw.p) })
      : tr('not run: with {df} residual degrees of freedom and {n} in the smallest group there are too few values to judge the shape of the residuals', { df: fin(sw.dfRes) ? sw.dfRes : x.pr.model.residualDf, n: fin(sw.smallest) ? sw.smallest : Math.min(...x.pr.counts.byGroup) }) });
    if (size) { const ns = x.pr.counts.byGroup, lo = Math.min(...ns), hi = Math.max(...ns);
      out.push({ label: tr('Group sizes'), text: lo === hi ? tr('equal, {n} {many} in each', { n: lo, many: x.many }) : tr('unequal, from {lo} to {hi} {many} per group', { lo, hi, many: x.many }) }); }
    const sens = x.pr.sensitivity;
    if (sens && sens.id === 'hc3') out.push({ id: 'hc3', label: tr('Robust standard errors (HC3)'), text: !sens.result ? tr('not computed')
      : sens.sameClass ? tr('every comparison kept its conclusion') : tr('a different conclusion for at least one comparison, so the result depends on the spread being equal in the groups') });
    return out;
  }
  /* each group: n, the start value's mean, the measure's mean and SD, the adjusted mean with its 95% CI */
  function tableData(x, tr) {
    const pr = x.pr, u = x.u ? ` (${x.u})` : '', su = x.start ? (/\(([^)]*)\)\s*$/.exec(String(x.D.groups[0].cov || '')) || ['', ''])[1] : '';
    const head = [colName(x.D.groups[0].gcol || x.D.groupCol) || tr('Group'), 'n'].concat(x.start ? [`${tr('Mean {s}', { s: lower1(x.start) })}${su ? ` (${su})` : ''}`] : [],
      [`${tr('Mean')}${u}`, `${tr('SD')}${u}`, `${tr('Adjusted mean (95% CI)')}${u}`]);
    const rows = (pr.levels || []).map((l, i) => { const g = pr.groups[i], m = pr.adjustedMeans.rows[i], dg = x.D.groups.find(q => q.name === g.name) || x.D.groups[i] || {};
      const st = Array.isArray(dg.start) && dg.start.length ? dg.start.reduce((s, v) => s + v, 0) / dg.start.length : NaN;
      return [x.name(l), String(g.n)].concat(x.start ? [num(st, x.dd)] : [], [num(g.mean, x.dd), num(g.sd, x.dd), `${num(m.estimate, x.dd)} (${num(m.ci[0], x.dd)} ${tr('to')} ${num(m.ci[1], x.dd)})`]); });
    return { head, rows };
  }

  /* ---------------- the figure: each value, and each group's adjusted mean with its 95% CI (style of families/factors.js) ---------------- */
  const esc = t => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const INK = '#1d2b3a', COLOURS = ['#0072B2', '#D55E00', '#009E73', '#CC79A7', '#E69F00', '#56B4E9'];
  const W = 480, H = 300, L = 78, Rt = 460, T = 22, Bm = 236, f1 = v => v.toFixed(1);
  function plot(x, yTitle) {
    const pr = x.pr, vals = [];
    pr.adjustedMeans.rows.forEach(m => vals.push(m.estimate, m.ci[0], m.ci[1]));
    x.D.groups.forEach(g => g.values.forEach(v => vals.push(v)));
    const fv = vals.filter(fin); if (!fv.length) return '';
    const lo0 = Math.min(...fv), hi0 = Math.max(...fv), pad = (hi0 - lo0) * 0.08 || 1, lo = lo0 - pad, span = hi0 + pad - lo, raw = span / 5, mag = Math.pow(10, Math.floor(Math.log10(raw)));
    const step = (raw / mag <= 1 ? 1 : raw / mag <= 2 ? 2 : raw / mag <= 5 ? 5 : 10) * mag, y0 = Math.floor(lo / step + 1e-9) * step, y1 = Math.ceil((lo + span) / step - 1e-9) * step;
    const dec = step >= 1 ? 0 : Math.min(3, Math.ceil(-Math.log10(step))), yv = v => Bm - (v - y0) / (y1 - y0) * (Bm - T);
    let s = '';
    for (let v = y0; v <= y1 + step / 1e6; v += step) s += `<line x1="${L - 6}" x2="${L}" y1="${f1(yv(v))}" y2="${f1(yv(v))}" stroke="${INK}" stroke-width="1.5"/><text x="${L - 10}" y="${f1(yv(v) + 6)}" text-anchor="end" font-size="17" fill="${INK}">${num(v, dec)}</text>`;
    s += `<line x1="${L}" y1="${T - 6}" x2="${L}" y2="${Bm}" stroke="${INK}" stroke-width="1.5"/><line x1="${L}" y1="${Bm}" x2="${Rt}" y2="${Bm}" stroke="${INK}" stroke-width="1.5"/>`;
    s += `<text transform="translate(18 ${(T + Bm) / 2}) rotate(-90)" text-anchor="middle" font-size="17" fill="${INK}">${esc(yTitle)}</text>`;
    const lv = pr.levels || [], slot = (Rt - L) / lv.length;
    lv.forEach((l, i) => {
      const cx = L + slot * (i + 0.5), col = COLOURS[i % COLOURS.length], m = pr.adjustedMeans.rows[i], g = x.D.groups.find(q => q.name === pr.groups[i].name) || x.D.groups[i];
      s += `<line x1="${f1(cx)}" x2="${f1(cx)}" y1="${Bm}" y2="${Bm + 6}" stroke="${INK}" stroke-width="1.5"/><text x="${f1(cx)}" y="${Bm + 25}" text-anchor="middle" font-size="17" fill="${INK}">${esc(x.name(l))}</text>`;
      (g ? g.values : []).forEach((v, n) => { if (fin(v)) s += `<circle cx="${f1(cx - 26 + (((n * 37) % 9) - 4) * 2.4)}" cy="${f1(yv(v))}" r="5" fill="${col}" fill-opacity="0.55" stroke="#fff" stroke-width="1"/>`; });
      const bx = cx + 18;
      s += `<path d="M${f1(bx - 8)} ${f1(yv(m.ci[0]))}H${f1(bx + 8)}M${f1(bx)} ${f1(yv(m.ci[0]))}V${f1(yv(m.ci[1]))}M${f1(bx - 8)} ${f1(yv(m.ci[1]))}H${f1(bx + 8)}" stroke="${INK}" stroke-width="2.2" fill="none"/>`;
      s += `<circle cx="${f1(bx)}" cy="${f1(yv(m.estimate))}" r="7.5" fill="${col}" stroke="#fff" stroke-width="1.4"/>`;
    });
    s += `<text x="${(L + Rt) / 2}" y="${Bm + 52}" text-anchor="middle" font-size="17" fill="${INK}">${esc(colName(x.D.groups[0].gcol || x.D.groupCol))}</text>`;
    return `<svg viewBox="0 0 ${W} ${H}" font-family="Lexend,sans-serif" role="img" aria-label="${esc(yTitle)}">${s}</svg>`;
  }
  /* the figure's legend, the same words on the Result page and in the report */
  function legendOf(x, tr, list) {
    const yTitle = `${x.D.measure}${x.u ? ` (${x.u})` : ''}`, ns = x.pr.counts.byGroup, lo = Math.min(...ns), hi = Math.max(...ns);
    const at = x.start ? (x.pr.covariate && fin(x.pr.covariate.overallMean) ? tr('{s} at its mean, {v}', { s: lower1(x.start), v: num(x.pr.covariate.overallMean, x.dd) + ((/\(([^)]*)\)\s*$/.exec(String(x.D.groups[0].cov || '')) || ['', ''])[1] ? NB + (/\(([^)]*)\)\s*$/.exec(String(x.D.groups[0].cov || '')))[1] : '') }) : tr('{s} at its mean', { s: lower1(x.start) })) : '';
    const blocks = x.blocks.length ? tr('averaged over {b}', { b: list(x.blocks.map(lower1)) }) : '';
    const legend = tr('{y} by group ({n}). Small marks are single {many}; large marks are adjusted means ({how}) with bars for their 95% CI.', {
      y: yTitle, many: x.many, n: lo === hi ? tr('n = {n} {many} per group', { n: lo, many: x.many }) : tr('n = {lo} to {hi} {many} per group', { lo, hi, many: x.many }), how: [at, blocks].filter(Boolean).join('; ') });
    return legend;
  }
  function drawn(kit, x) {
    const { el, tr, list } = kit, yTitle = `${x.D.measure}${x.u ? ` (${x.u})` : ''}`, svg = plot(x, yTitle);
    if (!svg) return el('div', { class: 'rfig' }, el('p', { class: 'qerr', text: R.figureWords('no-data', tr) }));
    const legend = legendOf(x, tr, list);
    return el('figure', { class: 'rfig' }, el('div', { class: 'svgbox', svg }), el('figcaption', {}, el('b', { text: tr('Figure 1.') + ' ' }), legend), kit.editLink());
  }

  /* a term of the model in the datasheet's words */
  const termOf = (x, tr, q) => (q === 'group' ? colName(x.D.groups[0].gcol || x.D.groupCol) || tr('Group') : q === 'start' ? x.start || tr('Start value')
    : /^block(\d+)$/.test(q) ? x.blocks[Number(q.slice(5)) - 1] || q : q === 'holderBlock' ? x.blocks[x.blocks.length - 1] || q : q);

  /* ---------------- the Result page and All the details ---------------- */
  function view(p, kit) {
    const { el, tr } = kit, x = facts(p, kit), t = tableData(x, tr), ck = checks(x, tr);
    const table = el('table', { class: 'rtab' }, el('thead', {}, el('tr', {}, t.head.map(h => el('th', { text: h })))), el('tbody', {}, t.rows.map(r => el('tr', {}, r.map((c, i) => el('td', { text: c, class: i === 0 ? 'lv' : null }))))));
    const box = el('div', { class: 'ftab' }, table, ck.length ? el('h3', { class: 'ckh', text: tr('Checks') }) : null,
      ck.length ? el('ul', { class: 'chk' }, ck.map(c => el('li', {}, el('b', { text: c.label + ': ' }), c.text))) : null);
    return { words: words(x, Object.assign({}, kit, { plain: true })), table: box, figure: drawn(kit, x) };
  }
  function details(p, kit) {
    const { el, tr, trn, kv, list } = kit, x = facts(p, kit), pr = x.pr, m = pr.model, n = pr.counts.total;
    const term = q => termOf(x, tr, q);
    const model = el('table', { class: 'rtab' }, el('thead', {}, el('tr', {}, [tr('Term'), 'df', 'F', 'P'].map(h => el('th', { text: h })))),
      el('tbody', {}, m.rows.map(r => el('tr', {}, [term(r.term), String(r.df), num(r.F, 2), R.P.cell(r.p, r.shown, false)].map(c => el('td', { text: c })))),
        el('tr', {}, [tr('Residual'), String(m.residualDf), '', ''].map(c => el('td', { text: c })))));
    const slopes = (m.slopes || []).map(sl => [tr('Slope on {s}', { s: lower1(term(sl.term)) }), `${num(sl.estimate, 3)} (SE ${num(sl.se, 3)})`]);
    const blocks = pr.blocks && Array.isArray(pr.blocks.used) ? pr.blocks.used.filter(b => isRec(b) && fin(b.difference)).map(b => [tr('{b}: difference, {l2} minus {l1} (allowed for, not tested)', { b: term(b.col), l2: b.levels[1], l1: b.levels[0] }), `${num(b.difference, x.dd)}${x.du ? NB + x.du : ''}`]) : [];
    const est = x.cons.map(c => [tr('{a} minus {b}', { a: x.name(c.of[0]), b: x.name(c.of[1]) }) + (x.du ? ` (${x.du})` : ''),
      `${num(c.estimate, x.dd)}, 95% CI ${num(c.ci[0], x.dd)} ${tr('to')} ${num(c.ci[1], x.dd)}; t(${c.df}) = ${num(c.t, 2)}; ${x.two ? pEq(pr.test) : tr('P (Holm) = {p}', { p: R.P.text(c.pHolm, c.pHolmShown, false) })}${gWords(c, tr)}`]);
    const hc = pr.sensitivity && pr.sensitivity.id === 'hc3' && pr.sensitivity.result ? pr.sensitivity.result.contrasts.map(c => [tr('HC3: {a} minus {b}', { a: x.name(c.of[0]), b: x.name(c.of[1]) }),
      `${num(c.estimate, x.dd)}, 95% CI ${num(c.ci[0], x.dd)} ${tr('to')} ${num(c.ci[1], x.dd)}; ${x.two ? pEq(c) : tr('P (Holm) = {p}', { p: R.P.text(c.pHolm, null, false) })}`]) : [];
    const dropped = Array.isArray(pr.covariatesDropped) && pr.covariatesDropped.length ? [[tr('Further covariates left out'), tr('fewer than 5 residual degrees of freedom would remain')]] : [];
    const data = [el('h3', { text: tr('Model') }), model];
    const test = [el('h3', { text: tr('Test') }),
      kv([[tr('Test'), x.id === 'ancova' ? tr('Analysis of covariance (Type II sums of squares), adjusted means at the mean start value; each group against {c}, Holm-adjusted, two-sided', { c: x.ctl })
          : tr('General linear model with no interaction (Type II sums of squares), adjusted means with every block level weighted equally; each group against {c}, Holm-adjusted, two-sided', { c: x.ctl })],
        x.two ? [tr('Statistic'), `t(${pr.test.df}) = ${num(pr.test.value, 2)}`] : [tr('Statistic'), `F(${pr.test.df.join(', ')}) = ${num(pr.test.value, 2)}`],
        [tr('P value'), R.P.text(pr.test.p, pr.test.shown, pr.test.belowFloor)], [tr('Significance level'), String(pr.test.alpha)], ...dropped]),
      el('h3', { text: tr('Estimate') }), kv([...est, ...slopes, ...blocks, ...hc])].concat(gSd(x, tr) ? [el('p', { class: 'note', text: gSd(x, tr) })] : []);   /* which SD Hedges' g uses, off the Result page since plain words (6 Dec 2026) */
    return { data, test, analysed: trn(n, '1 {one}', '{n} {many}', { one: x.one, many: x.many }) };
  }

  /* ---------------- the report's words (report-writer.js, report-page.js; families/registry.js report) ---------------- */
  /* the facts of the report's own result c, through facts() above, so the report says what the Result page says */
  function ofReport(c, kit) {
    /* c is the writer's context, or (Figure 1) the report page's inputs, whose measures are the plan's */
    const m = (c.measures || (c.plan && c.plan.measures) || [])[0], r = m && c.results[m.key], pr = r && r.primary && r.primary.result;
    if (!pr || !pr.ok || !r.input || !Array.isArray(r.input.groups)) return null;
    const gs = r.input.groups, g0 = gs[0] || {}, tr = kit.tr;
    const D = { groups: gs, measure: m.name, unit: m.unit || '', unitShort: m.unit || '', decimals: m.decimals, groupCol: g0.gcol || '', startCol: g0.cov || '', holder: '' };
    const PL = () => ({ subj: () => ({ one: c.one, many: c.many }), unitIsHolder: () => false, diffUnit: u => (u === '%' ? tr('percentage points') : u) });
    const p = { result: { data: D, primary: { test: r.primary.test, result: pr }, planned: { alpha: c.alpha || pr.test.alpha }, robustness: [] }, plan: { answers: {} } };
    return Object.assign(facts(p, { tr, PL }), { m, r });
  }
  const listOf = (a, tr) => (a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' ' + tr('and') + ' ' + a[a.length - 1]);
  const report = {
    about: (tid, prim, groups, { tr }) => ({ rank: false, control: '', testThe: tid === 'ancova' ? tr('the ANCOVA') : tr('the general linear model'), testName: tid === 'ancova' ? tr('ANCOVA') : tr('General linear model with no interaction') }),
    pairs: () => [],
    rankWay: () => undefined,
    overall: () => [],
    /* the Test row of "How the test was chosen": the method as fitted (Type II, adjusted means), the comparisons and their adjustment, what it assumes */
    testRow(c, nP, { tr, list }) {
      const x = ofReport(c, { tr }); if (!x) return '';
      const what = allowed(x, tr, list), cmp = x.two ? tr('the adjusted difference between the two groups with its t test, two-sided')
        : tr("each group against {c} with Holm's adjustment of P (the 95% CIs are not adjusted), two-sided", { c: x.ctl });
      return x.id === 'ancova'
        ? tr('Analysis of covariance (ANCOVA) of {m} allowing for {w} (Type II sums of squares; adjusted means at the mean {s}), then {cmp}. It assumes the same slope on {s} in every group, normal residuals and the same spread in every group', { m: lower1(x.D.measure), w: what, s: lower1(x.start || tr('start value')), cmp })
        : tr('General linear model of {m} with no interaction, allowing for {w} (Type II sums of squares; adjusted means {at}), then {cmp}. It assumes that the effect of the groups is the same at every level of what is allowed for, normal residuals and the same spread in every group', { m: lower1(x.D.measure), w: what, cmp,
          at: [x.blocks.length ? tr('with every level of {b} weighted equally', { b: list(x.blocks.map(lower1)) }) : '', x.start ? tr('at the mean {s}', { s: lower1(x.start) }) : ''].filter(Boolean).join(', ') });
    },
    shapeRow: () => '',
    effectRows: () => [],
    checkName: () => null,
    checkShort: () => null,
    checkOverall: () => [],
    figure: () => ({ rank: false, welchPairs: false }),
    /* the checks the engine made, as on the Result page, with the independence and several-comparisons rows of every report */
    checkRows(c, kit) {
      const { tr, row, word, cap } = kit, x = ofReport(c, kit); if (!x) return [];
      const indep = row(tr('Independence'), c.nest ? tr('The {inside} in one {one} are not independent of each other, so each {one} was averaged and counted once: the {one} is the unit', { inside: c.nest.many, one: c.one })
        : c.alone ? tr('Each {one} was {kept} alone. No averaging was needed; the {one} is the unit', { one: c.one, kept: c.kept })
        : tr('Not known: how the {many} were housed was not entered. The analysis treats each {one} as one independent value; if they shared a container, the container should be the unit', { many: c.many, one: c.one }));
      const n = x.cons.length;
      const several = row(tr('Several comparisons'), n > 1 ? tr("{n} comparisons are made, so a small P can arise by chance. Holm's adjustment was applied; every P of a comparison in the report is already adjusted; the F test of the model is a single test, so its P is not adjusted", { n: cap(word(n)) }) : tr('Only one comparison is made, so no adjustment was needed'));
      return [indep, ...checks(x, tr).filter(q => q.id !== 'hc3').map(q => row(q.label, q.text)), several];
    },
    /* Figure 1 of the report: the Result page's figure (plot above), each value and the adjusted means with their 95% CI */
    draw(c, pageW, { tr }) {
      const x = ofReport(c, { tr }), svg = x ? plot(x, `${x.D.measure}${x.u ? ` (${x.u})` : ''}`) : '';
      if (!svg) return { ok: false, reason: tr('no values') };
      const w = Math.min(pageW, 120), h = Math.round(w * H / W * 10) / 10;
      return { ok: true, svg: svg.replace('<svg viewBox', `<svg xmlns="http://www.w3.org/2000/svg" width="${w}mm" height="${h}mm" viewBox`), page: { w, h } };
    },
    section(id, c, kit) {
      const { tr, row } = kit, x = ofReport(c, kit);
      if (!x) return null;
      if (id === 'results') {
        const t = tableData(x, tr), m = x.pr.model;
        const t2 = { columns: [tr('Term'), tr('df'), tr('F'), tr('P')], rows: m.rows.map(r => [termOf(x, tr, r.term), String(r.df), num(r.F, 2), kit.fmtCell(r.p)]).concat([[tr('Residual'), String(m.residualDf), '', '']]) };
        return { id: 'results', heading: tr('Results'), tables: [{ columns: t.head, rows: t.rows }, t2], paragraphs: [words(x, { tr, list: a => listOf(a, tr) }).join(' '), tr('How the test was chosen, the checks and the methods are in the supplementary information.')], screenOnly: [1] };
      }
      if (id === 'figure') return { label: tr('Figure 1.'), caption: legendOf(x, tr, a => listOf(a, tr)) };
      if (id === 'robust') {
        /* the comparisons repeated with robust standard errors, said here once (not again among the checks) */
        const hc = checks(x, tr).find(q => q.id === 'hc3');
        return { id: 'robust', heading: tr('Extra checks, not planned in advance'), rows: [row(hc ? hc.label : kit.withUnit(x.m), hc ? hc.text : tr('None were run.'))] };
      }
      if (id === 'effect') {
        const rows = x.cons.map(q => row(tr('{a} minus {b}, adjusted', { a: x.name(q.of[0]), b: x.name(q.of[1]) }), `${num(q.estimate, x.dd)}${x.du ? NB + x.du : ''} (${tr('95% CI {lo} to {hi}', { lo: num(q.ci[0], x.dd), hi: num(q.ci[1], x.dd) })}${x.du ? NB + x.du : ''})${gWords(q, tr)}`));
        /* how Hedges' g was found (effect-gaps, 5 Dec 2026; docs/jobs/effect-gaps-2026-12-05/NOTES.md) */
        if (x.cons.some(gOk)) rows.push(row(tr('Hedges’ g'), tr('The adjusted difference over the SD of {m} pooled within the groups, not adjusted for what is allowed for, so it can be compared with a t-test’s; with a small-sample correction. Its 95% CI is approximate (delta method){alone}', { m: lower1(x.D.measure), alone: x.two ? '' : tr(' and, like that of the difference, for that comparison alone (not adjusted)') })));
        return { id: 'effect', heading: tr('Effect sizes'), rows };
      }
      return null;
    },
  };

  R.register({ id: 'adjusted', tests: TESTS, names: NAMES, fits, runs, view, details, input, plans, named, planWords, planCompares, plannedAs, gather, screen, report, describeRefusal: true, holderMeans: true });
})(typeof window !== 'undefined' ? window : globalThis);
