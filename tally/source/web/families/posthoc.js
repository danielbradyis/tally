// The post hoc family (job stats-g5-s2, 10 Dec 2026; rows 5.3, 5.12, 5.13, 5.14 and 5.22 of docs/STATS-PROGRESS.md): the tests that compare
// the groups or conditions two at a time after a test of three or more, each picked from the list of tests by design, never by the data.
//   dunnett    Dunnett's test: each group against the control (the first group of the sheet's order), pooled SD, P by the exact multivariate t
//              (engine dunnett: lm/emm.mjs, trt.vs.ctrl with the Dunnett adjustment), simultaneous 95% CI
//   scheffe    Scheffe's test of every pair (engine scheffe: lm/emm.mjs, pairwise with the Scheffe adjustment), simultaneous 95% CI over every contrast
//   dunnettt3  Dunnett's T3 and Tamhane's T2 for every pair of groups that differ in spread (engine dunnettt3, tamhanet2: results unequalPairs),
//   tamhanet2  each pair with its own Welch SE and df, simultaneous 95% CI
//   regwq, snk, duncan  the step-down range tests (engine regwq, snk, duncan: lm/namedposthoc.mjs): which pairs differ, no interval
//   gt2        Hochberg's GT2 (engine gt2: lm/namedposthoc.mjs): every pair with its simultaneous 95% CI, groups of any size
//   nemenyi    Nemenyi's test of every pair of conditions after Friedman's test (engine nemenyi: ranks/blocks.mjs friedmanPosthoc), on rank sums
// Tukey's test of every pair (row 5.20) is one-way ANOVA's own follow-up (families/independent.js) and Games-Howell Welch's ANOVA's.
// The hand-over (handover.js DOORS, LATER.B3) gives one value per unit (rule 3: a unit's rows averaged first); nemenyi gives each unit under every
// condition. Numbers come only from the engine. Text from a file reaches the page only as text (kit.el). MIT License, Copyright (c) 2026 Daniel Brady.
(function (root) {
  'use strict';
  const R = root.TallyResultFamilies || (typeof module === 'object' && module.exports && typeof require === 'function' ? require('./registry.js') : null);
  if (!R) return;
  const g3 = () => ({ input: { kind: 'groups', groups: 3 }, extra: [], report: true });
  const TESTS = { dunnett: g3(), scheffe: g3(), dunnettt3: g3(), tamhanet2: g3(), regwq: g3(), snk: g3(), duncan: g3(), gt2: g3(), nemenyi: { input: { kind: 'repeated' }, extra: [], report: true } };
  const NAMES = { dunnett: "Dunnett's test against a control", scheffe: "Scheffe's test", dunnettt3: "Dunnett's T3 test", tamhanet2: "Tamhane's T2 test",
    regwq: 'REGWQ test', snk: 'Student-Newman-Keuls test', duncan: "Duncan's multiple range test", gt2: "Hochberg's GT2 test", nemenyi: 'Nemenyi test after Friedman' };
  const NAMED = ['regwq', 'snk', 'duncan', 'gt2'], STEP = ['regwq', 'snk', 'duncan'], EQUAL = ['dunnett', 'scheffe', 'regwq', 'snk', 'duncan', 'gt2'];
  /* the engine's own name for each record (plannedAs) */
  const ANALYSIS = { dunnett: 'dunnett', scheffe: 'scheffe', nemenyi: 'nemenyi', dunnettt3: 'dunnett_t3', tamhanet2: 'tamhane_t2', regwq: 'named_posthoc', snk: 'named_posthoc', duncan: 'named_posthoc', gt2: 'named_posthoc' };
  const ALPHA = 0.05, NB = ' ';
  const fin = v => typeof v === 'number' && Number.isFinite(v);

  /* ---------------- the engine ---------------- */
  async function runs(A, id, input, options, unit, call) {
    const o = options || {}, alpha = fin(o.alpha) && o.alpha > 0 && o.alpha < 1 ? o.alpha : ALPHA;
    const groups = input.map(g => ({ name: g.name, values: g.values.slice() }));
    let primary;
    if (id === 'nemenyi') primary = await call(A, id, groups);
    /* the hand-over gave one value per unit: each is said to be its own unit, so the engine adds no caution that it cannot know it */
    else if (NAMED.includes(id)) primary = await call(A, id, groups.map((g, i) => Object.assign(g, { units: g.values.map((v, j) => 'u' + (i + 1) + '.' + (j + 1)) })), { alpha });
    else if (id === 'dunnett') primary = await call(A, id, groups, { control: Number.isInteger(o.control) ? o.control : 0 });
    else primary = await call(A, id, groups);
    return { primary, robustness: [], power: null, means: [] };
  }
  const fits = (id, input) => {
    if (!Array.isArray(input)) return 'test_not_in_adapter';
    if (id === 'nemenyi') return input.length < 3 ? 'fewer_than_3_conditions' : input.some(x => !x || !Array.isArray(x.values) || x.values.length !== input[0].values.length) ? 'units_differ_in_length' : null;
    return input.length < 2 ? 'fewer_than_2_groups' : input.length < 3 ? 'test_does_not_fit_the_groups' : null;
  };
  const nameOf = (id, tr) => (NAMES[id] ? tr(NAMES[id]) : '');
  /* chosen from the list only: the choice's own name passes plan.js's name check (as families/twosample.js) */
  const named = (id, c) => [String((c && c.name) || '')];
  /* one factor, one value per unit (or each unit under every condition for nemenyi), no other design part: as families/groupmeans.js */
  /* nemenyi: each unit is measured under every condition, so a unit's k rows are one unit (as families/repeated.js) */
  const perUnit = (id, input) => (id === 'nemenyi' && Array.isArray(input) && input.length ? input.length : 1);
  const plans = c => (c.factors === 'one' || !c.factors) && (!c.summary || c.summary === 'mean') && !c.slope && !c.start && !(Array.isArray(c.blocks) ? c.blocks.length : c.blocks) && !c.sexWithin && !c.log && !c.reps && !c.period && !c.mixed && !c.family;
  /* Dunnett's control (phase 2, step 3): the group the user chose on the "You chose" page (dunnettControl, kept in the picks or on the plan's
     choice) before any result, else the first group of the sheet's order; never from the data. A choice that is no longer a group is kept, so the
     hand-over refuses it (control_not_a_group) and the page asks again (asks), never a silent first group */
  const controlOf = (c, g) => (c && typeof c.dunnettControl === 'string' && c.dunnettControl ? c.dunnettControl : (g && g[0]) || '');
  const planWords = (id, o, tr) => (id === 'dunnett' ? tr("Dunnett's test of each group against {c}, the control, two-sided", { c: (o && o.control) || tr('the first group') }) : nameOf(id, tr));
  /* the plan's words are the method's own (planCount, with the control: ownControl, plan.js finish), never "Holm-adjusted" */
  const planCompares = (c, g, k) => (c && c.id === 'dunnett' ? { control: controlOf(c, g), pairs: Math.max(1, (k || (g || []).length) - 1) } : { control: '', pairs: 1 });
  const asks = code => code === 'control_not_a_group';
  const ADJUST = {
    dunnett: 'each group against {c}, the control, adjusted by Dunnett\'s method', scheffe: 'every pair, adjusted by Scheffe\'s method',
    dunnettt3: 'every pair, adjusted by Dunnett\'s T3 method', tamhanet2: 'every pair, adjusted by Tamhane\'s T2 method', regwq: 'every pair, step by step (REGWQ)',
    snk: 'every pair, step by step (Student-Newman-Keuls)', duncan: 'every pair, step by step (Duncan)', gt2: 'every pair, adjusted by Hochberg\'s GT2 method', nemenyi: 'every pair of conditions, adjusted by Nemenyi\'s method',
  };
  const adjust = (id, tr, control) => tr(ADJUST[id], { c: control || tr('the first group') });
  const planCount = (id, { alpha, control }, tr) => ({ level: tr('Significance level {a}, {how}', { a: alpha, how: adjust(id, tr, control) }), comparisons: R.cap1(adjust(id, tr, control)) });
  const plannedAs = (an, pr) => !!pr && pr.ok === true && !!an && pr.analysis === ANALYSIS[an.id] && (!NAMED.includes(an.id) || (pr.method === an.id && pr.alpha === (an.alpha || ALPHA)))
    && (an.id !== 'dunnett' || !an.control || pr.control === an.control);

  /* ---------------- the "You chose" page: Dunnett's control ---------------- */
  /* the plan's choice over the picks typed with no plan's choice (result.js keepPicks, picksOf), as families/equivalence.js */
  const choiceOf = (W, id) => { try { const p = W.TallyProjects && W.TallyProjects.project(), f = p && p.plan && p.plan.answers && p.plan.answers.flow, Rs = W.TallyResult;
    return Object.assign({}, Rs && Rs.picksOf && id ? Rs.picksOf(p, id) : {}, (f && f.choice) || {}); } catch (e) { return {}; } };
  const sameName = (a, b) => String(a).replace(/\s+/g, ' ').trim().toLowerCase() === String(b).replace(/\s+/g, ' ').trim().toLowerCase();
  /* one box, label and select on one line, the sheet's groups in its order; the page's own checks stay (no checks given). A choice that is
     not a group of this sheet: the box is invalid, names the message, the message is an alert and Run test waits */
  function screen(d, an, { tr, el, root: W }) {
    if (!an || an.id !== 'dunnett' || !d || !Array.isArray(d.order) || !d.order.length) return null;
    const want = choiceOf(W, 'dunnett').dunnettControl, has = typeof want === 'string' && want !== '';
    const cur = has ? d.order.find(g => sameName(g, want)) : d.order[0], bad = has && !cur, msgId = 'dn-ctl-msg';
    const more = save => el('div', { 'data-control': '1' },
      el('p', {}, el('label', {}, el('span', { text: tr('Control') }), ' ',
        el('select', { 'data-field': 'dunnettControl', 'aria-invalid': bad ? 'true' : null, 'aria-describedby': bad ? msgId : null, onchange: e => save({ dunnettControl: e.currentTarget.value || null }) },
          (bad ? [el('option', { value: '', text: '', selected: true })] : []).concat(d.order.map(g => el('option', { value: g, text: g, selected: g === cur ? true : null })))))),
      bad ? el('p', { class: 'qerr', id: msgId, role: 'alert', text: tr('{c} is not a group in this datasheet. Choose the control.', { c: want }) }) : null);
    return { more, ready: !bad };
  }

  /* ---------------- the facts of a result: one shape for every test ---------------- */
  function read(p, kit) {
    const Rs = p.result, D = Rs.data, pr = Rs.primary.result, T = Rs.primary.test;
    const groups = D.groups && D.groups.length ? D.groups : (Rs.input && Rs.input.groups) || [];
    return facts(D, pr, T, D.unitShort, (Rs.planned && Rs.planned.alpha) || ALPHA, groups, kit.PL().subj(p.plan.answers));
  }
  function facts(D, pr, T, u, alpha, groups, s) {
    return { D, pr, T, u, ut: u ? (u === '%' ? '%' : NB + u) : '', alpha, g: groups, s, names: groups.map(x => x.name), dd: Math.min(R.decimalsCap(D), Math.max(1, D.decimals || 0)), pairs: pairsOf(T, pr, groups) };
  }
  /* every comparison as { a, b, estimate (a minus b, or a's mean rank minus b's), ci (or null), p (adjusted), differs } */
  function pairsOf(T, pr, groups) {
    if (!pr || !pr.ok) return [];
    const alpha = fin(pr.alpha) ? pr.alpha : ALPHA;
    if (T === 'dunnettt3' || T === 'tamhanet2') return pr.effect.pairs.map(x => ({ a: groups[x.of[0]].name, b: groups[x.of[1]].name, estimate: x.estimate, ci: x.ci, p: x.p, shown: x.shown, below: x.belowFloor, differs: x.p < alpha }));
    if (NAMED.includes(T)) return pr.comparisons.map(x => ({ a: x.high, b: x.low, estimate: x.difference, ci: Array.isArray(x.ci) ? x.ci : null, p: x.pAdjusted, differs: !!x.different }));
    if (T === 'nemenyi') return pr.comparisons.map(x => ({ a: x.of[0], b: x.of[1], estimate: x.meanRankDifference, ci: null, p: x.pAdjusted, differs: x.pAdjusted < alpha }));
    return pr.comparisons.map(x => ({ a: x.of[0], b: x.of[1], estimate: x.difference, ci: x.ci, p: x.pAdjusted, differs: x.pAdjusted < alpha }));
  }
  const sorted = v => v.slice().sort((a, b) => a - b);
  const median = v => { const s = sorted(v), n = s.length; return n ? (n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2) : NaN; };
  const mean = v => v.reduce((a, x) => a + x, 0) / v.length;
  const sdOf = v => { if (v.length < 2) return NaN; const m = mean(v); return Math.sqrt(v.reduce((a, x) => a + (x - m) ** 2, 0) / (v.length - 1)); };
  const nRange = (g, tr) => { const ns = g.map(x => x.values.length), lo = Math.min(...ns), hi = Math.max(...ns); return lo === hi ? String(lo) : tr('{lo} to {hi}', { lo, hi }); };
  const listAnd = (xs, tr) => (xs.length < 2 ? xs.join('') : tr('{a} and {b}', { a: xs.slice(0, -1).join(', '), b: xs[xs.length - 1] }));

  /* ---------------- the words, one sentence for the page and the report ---------------- */
  function wordsOf(x, tr) {
    const { pr, T, pairs } = x, m = R.lowName(x.D.measure), d = pairs.filter(q => q.differs), n = pairs.length;
    if (T === 'dunnett') {
      const v = { m, c: pr.control, d: d.length, n, list: listAnd(d.map(q => q.a), tr) };
      return d.length ? tr('Average {m} differed significantly from that of {c}, the control, in {d} of the {n} groups: {list}', v) : tr('Average {m} did not differ significantly between {c}, the control, and any other group', v);
    }
    const v = { m, d: d.length, n, list: listAnd(d.map(q => tr('{a} vs {b}', { a: q.a, b: q.b })), tr) };   /* "vs" within a pair, so a list of pairs never runs together (fix round 1) */
    if (T === 'nemenyi') return d.length ? tr('Values of {m} differed significantly in {d} of the {n} pairs of conditions: {list}', v) : tr('Values of {m} did not differ significantly between any pair of conditions', v);
    return d.length ? tr('Average {m} differed significantly in {d} of the {n} pairs of groups: {list}', v) : tr('Average {m} did not differ significantly between any pair of groups', v);
  }
  const howLine = (x, tr) => {
    const n = x.pairs.length, v = { n, a: x.alpha };
    if (STEP.includes(x.T)) return tr('A pair was counted as different only if every run of neighbouring averages containing both also differed.', v);
    return tr('Each P was adjusted for all {n} comparisons.', v);
  };
  const sentence = (x, tr) => R.P.main(wordsOf(x, tr) + '. ' + howLine(x, tr));

  /* the plain check lines: error control the method does not give, sizes that make it approximate, ties within units */
  function checkLines(x, tr) {
    const ws = (x.pr && x.pr.warnings) || [], k = x.g.length, out = [];
    if (ws.includes('no_familywise_error_control')) out.push(tr("Duncan's test does not keep the chance of any false difference among the pairs at {a}; with {k} groups that chance is higher.", { a: x.alpha, k }));
    if (ws.includes('no_familywise_error_control_beyond_three_groups')) out.push(tr('The Student-Newman-Keuls test keeps the chance of any false difference at {a} only for up to 3 groups; with {k} groups it is higher.', { a: x.alpha, k }));
    if (ws.includes('unequal_group_sizes_harmonic_mean_used_error_rate_approximate')) out.push(tr('The groups differ in size, so this test uses the harmonic mean of the group sizes, {h}; its error rate is then approximate.', { h: x.pr.harmonicN.toFixed(2) }));
    if (ws.includes('ties_within_units_no_correction')) out.push(tr('Some {many} had tied values; tied values share the average rank, and the P values are not corrected for ties.', { many: x.s.many }));
    return out;
  }

  /* ---------------- the tables: the groups, then every comparison ---------------- */
  function groupTable(x, tr, f) {
    const un = x.u ? ' (' + x.u + ')' : '';
    if (x.T === 'nemenyi') return { head: [tr('Condition'), 'n', tr('Mean rank'), tr('Median{u}', { u: un })], rows: x.g.map((q, i) => [q.name, String(q.values.length), f(x.pr.groups[i].meanRank, 2), f(median(q.values), x.dd)]) };
    return { head: [tr('Group'), 'n', tr('Mean{u}', { u: un }), tr('SD{u}', { u: un })], rows: x.g.map(q => [q.name, String(q.values.length), f(mean(q.values), x.dd), q.values.length > 1 ? f(sdOf(q.values), x.dd) : '–']) };
  }
  function pairTable(x, tr, f, pc) {
    const un = x.u ? ' (' + x.u + ')' : '', withCi = x.pairs.some(q => q.ci), dd = x.dd;
    const head = [tr('Comparison'), x.T === 'nemenyi' ? tr('Difference in mean rank') : tr('Difference{u}', { u: un })].concat(withCi ? [tr('95% CI{u}', { u: un })] : [], [tr('P (adjusted)')]);
    const rows = x.pairs.map(q => [tr('{a} minus {b}', { a: q.a, b: q.b }), f(q.estimate, x.T === 'nemenyi' ? 2 : dd)].concat(withCi ? [q.ci ? f(q.ci[0], dd) + ' ' + tr('to') + ' ' + f(q.ci[1], dd) : '–'] : [], [pc(q.p, q.shown, q.below)]));
    return { head, rows };
  }
  const tableEl = (el, t) => el('table', { class: 'rtab' }, el('thead', {}, el('tr', {}, t.head.map(h => el('th', { text: h })))), el('tbody', {}, t.rows.map(r => el('tr', {}, r.map((c, i) => el(i ? 'td' : 'th', { text: c }))))));

  /* ---------------- the figure: every value of each group ---------------- */
  const capOf = (x, tr) => { const v = { y: x.D.measure + (x.D.unitShort ? ' (' + x.D.unitShort + ')' : ''), one: x.s.one, many: x.s.many, n: nRange(x.g, tr) };
    return x.T === 'nemenyi' ? tr('{y} of each {one} under each condition (n = {n} {many}). Each dot is one {one}.', v) : tr('{y} of each {one} (n = {n} {many} per group). Each dot is one {one}.', v); };
  function figureOf(x, tr, C, th, w, h) {
    if (!C) return { error: tr('The figure code is not in this page.') };
    const r = C.dotPlot(x.g, th, w, h, { yTitle: x.D.measure + (x.D.unitShort ? ' (' + x.D.unitShort + ')' : ''), unit: x.D.unitShort || '', label: tr('Every value') });
    return { svg: r.svg, caption: capOf(x, tr) };
  }
  const chartTheme = (kit, light) => { const C = kit.root.Charts, dark = !light && !!(kit.root.document && kit.root.document.documentElement.dataset.theme === 'dark'); return { C, th: C ? C.THEMES[dark ? 'dark' : 'light'] : null }; };
  function figure(x, kit) {
    const { el, tr } = kit, { C, th } = chartTheme(kit), r = figureOf(x, tr, C, th, 420, 300);
    if (r.error) return el('div', { class: 'rfig' }, el('p', { class: 'later-note', text: r.error }));
    return el('figure', { class: 'rfig' }, el('div', { class: 'svgbox', svg: r.svg }), el('figcaption', {}, el('b', { text: tr('Figure 1.') + ' ' }), r.caption), kit.editLink());
  }

  /* ---------------- the Result page ---------------- */
  const minus = kit => (v, d) => kit.f(v, d).replace('-', '−');
  function view(p, kit) {
    const { el, tr } = kit, f = minus(kit), x = read(p, kit), ck = checkLines(x, tr);
    return { words: [sentence(x, tr)], table: el('div', {}, tableEl(el, groupTable(x, tr, f)), tableEl(el, pairTable(x, tr, f, R.P.cell)),
      ck.length ? el('h3', { class: 'ckh', text: tr('Checks') }) : null, ck.length ? el('ul', { class: 'chk' }, ck.map(t => el('li', { text: t }))) : null), figure: figure(x, kit) };
  }
  function details(p, kit) {
    const { el, tr, kv } = kit, f = minus(kit), x = read(p, kit), { pr, T } = x;
    const rows = [[tr('Test'), nameOf(T, tr) + ', ' + tr('two-sided')], [tr('Comparisons'), adjust(T, tr, pr.control)], [tr('Number of comparisons'), String(x.pairs.length)]];
    if (T === 'dunnett') rows.push([tr('Control'), pr.control], [tr('Method'), pr.exact ? tr('exact multivariate t, shared control') : tr('multivariate t, numerical')]);
    if (EQUAL.includes(T)) rows.push([tr('Pooled SD'), f(Math.sqrt(pr.mse), x.dd + 1) + x.ut], [tr('Error degrees of freedom'), String(pr.df)]);
    if (T === 'scheffe') rows.push([tr('Contrasts allowed for'), tr('every contrast among the {k} averages', { k: pr.k })]);
    if (T === 'gt2') rows.push([tr('Critical value'), f(pr.critical, 4)]);
    if (STEP.includes(T)) rows.push([tr('Group size used'), pr.groups.every(g => g.n === pr.groups[0].n) ? String(pr.groups[0].n) : tr('harmonic mean, {h}', { h: f(pr.harmonicN, 2) })],
      [tr('Keeps the chance of any false difference at the level'), pr.controlsFamilywiseError ? tr('yes') : tr('no')]);
    if (T === 'dunnettt3' || T === 'tamhanet2') rows.push([tr('Degrees of freedom'), tr("each pair its own (Welch)")]);
    if (T === 'nemenyi') rows.push([tr('Units'), String(pr.units)], [tr('Ranks'), tr('within each {one}', { one: x.s.one })]);
    rows.push([tr('Significance level'), String(x.alpha)]);
    const ck = checkLines(x, tr);
    return { data: [el('h3', { text: tr('Descriptives') }), tableEl(el, groupTable(x, tr, f))],
      test: [el('h3', { text: tr('Test') }), kv(rows), el('h3', { text: tr('Comparisons') }), tableEl(el, pairTable(x, tr, f, R.P.text))].concat(ck.length ? [el('ul', { class: 'chk' }, ck.map(t => el('li', { text: t })))] : []) };
  }

  /* ---------------- the report (families/registry.js reportDoc) ---------------- */
  const italicP = s => String(s).split(/(\bP)(?=[\s ][=<>(])/).map((t, i) => (i % 2 ? { text: t, italic: true } : t)).filter(t => t !== '');
  function ofReport(c, kit) {
    const m = c.measures[0], r = kit.R(c, m), pr = r.primary.result, groups = r.input.groups;
    const x = facts({ measure: m.name, unitShort: m.unit || '', decimals: m.decimals, groups }, pr, c.test, m.unit || '', c.alpha || ALPHA, groups, { one: c.one, many: c.many });
    x.dd = Math.min(3, Math.max(1, kit.dp(m))); x.m = m; x.left = r.unit && fin(r.unit.leftMissing) ? r.unit.leftMissing : 0;
    return x;
  }
  const fix = kit => (v, d) => kit.fixed(v, d);
  const TEST_ROW = {
    dunnett: (tr, c, sealed) => sealed
      ? tr("Dunnett's test, two-sided: each group against {c}, the control, chosen before the results, with one pooled SD; each P and 95% CI is adjusted for all the comparisons with the control", { c })
      : tr("Dunnett's test, two-sided: each group against {c}, the control, with one pooled SD; each P and 95% CI is adjusted for all the comparisons with the control", { c }),
    scheffe: tr => tr("Scheffe's test, two-sided: every pair, with one pooled SD; each P and 95% CI allows for every comparison among the averages, so a comparison chosen after seeing the data is covered"),
    dunnettt3: tr => tr("Dunnett's T3 test, two-sided: every pair, each with its own SD and Welch's degrees of freedom, adjusted through the studentised maximum modulus; it does not assume equal spread"),
    tamhanet2: tr => tr("Tamhane's T2 test, two-sided: every pair, each with its own SD and Welch's degrees of freedom, adjusted by Sidak's correction; it does not assume equal spread"),
    regwq: tr => tr('The Ryan-Einot-Gabriel-Welsch Q test (REGWQ): every pair, step by step from the most different averages, with one pooled SD; it keeps the chance of any false difference at the level for equal group sizes'),
    snk: tr => tr('The Student-Newman-Keuls test: every pair, step by step from the most different averages, with one pooled SD; with more than 3 groups it does not keep the chance of any false difference at the level'),
    duncan: tr => tr("Duncan's multiple range test: every pair, step by step from the most different averages, with one pooled SD; it does not keep the chance of any false difference at the level"),
    gt2: tr => tr("Hochberg's GT2 test, two-sided: every pair, with one pooled SD and each pair's own group sizes, adjusted through the studentised maximum modulus"),
    nemenyi: tr => tr("Nemenyi's test after Friedman's test: every pair of conditions, on the sums of the ranks within each unit, adjusted through the studentised range"),
  };
  const reportDoc = {
    results(c, kit) {
      const { tr } = kit, x = ofReport(c, kit), f = fix(kit), g = groupTable(x, tr, f), t = pairTable(x, tr, f, R.P.cell);
      const body = [wordsOf(x, tr) + '.', howLine(x, tr)].concat(checkLines(x, tr), x.left ? [tr('{k} {many} were left out because a value was missing.', { k: x.left, many: c.many })] : []).join(' ');
      return { tables: [{ columns: g.head, rows: g.rows }, { columns: t.head, rows: t.rows }], paragraphs: [italicP(R.P.main(body)), tr('How the test was chosen, the checks and the methods are in the supplementary information.')], screenOnly: [2] };
    },
    methodsFirst(c, kit) {
      const { rich } = kit, x = ofReport(c, kit), pl = c.plan, n = x.g.reduce((s, q) => s + q.values.length, 0) + x.left, k = x.g.length;
      if (c.test === 'nemenyi') {
        const v = { n: x.g[0] ? x.g[0].values.length : 0, who: c.who, k, m: x.m.name, list: x.names.join(', ') };
        return rich('{n} {who} were each measured under {k} conditions ({list}). {m} was measured under each.', v);
      }
      const v = { n, who: c.who, latin: pl.latin ? kit.I(pl.latin) : '', ids: c.data.ids || '', m: x.m.name, k, list: x.names.join(', ') };
      const who = pl.latin && v.ids ? '{n} {who} ({latin}; {ids}) ' : pl.latin ? '{n} {who} ({latin}) ' : v.ids ? '{n} {who} ({ids}) ' : '{n} {who} ';
      return rich(who + 'were studied in {k} groups ({list}). {m} was measured on each.', v);
    },
    usedSentence(c, kit) {
      const { tr } = kit, x = ofReport(c, kit), n = c.test === 'nemenyi' ? (x.g[0] ? x.g[0].values.length : 0) : x.g.reduce((s, q) => s + q.values.length, 0);
      return x.left ? tr('{used} of {all} {many} had every value and were used; the others are described in the supplementary information.', { used: n, all: n + x.left, many: c.many }) : tr('All {n} {many} had every value and were used.', { n, many: c.many });
    },
    figure(c, kit) { return { label: kit.tr('Figure 1.'), caption: capOf(ofReport(c, kit), kit.tr) }; },
    methodName(c, { tr }) { return nameOf(c.test, tr); },
    testRow(c, kit) { const { tr } = kit; return TEST_ROW[c.test] ? TEST_ROW[c.test](tr, c.test === 'dunnett' ? ofReport(c, kit).pr.control : '', !!(c.sealed && !(c.seal && c.seal.dataEntered))) : ''; },
    checkRows(c, kit) {
      const { tr, row } = kit, T = c.test, x = ofReport(c, kit), out = [];
      if (T === 'nemenyi') out.push(row(tr('Independence'), tr('Each {one} was measured under every condition; the values are ranked within each {one}, so differences between {many} do not count', { one: c.one, many: c.many })));
      else out.push(row(tr('Independence'), c.alone ? tr('Each {one} was {kept} alone. No averaging was needed; the {one} is the unit', { one: c.one, kept: c.kept })
        : tr('Not known: how the {many} were housed was not entered. The analysis treats each {one} as one independent value; if they shared a container, the container should be the unit', { many: c.many, one: c.one })));
      if (T === 'nemenyi') out.push(row(tr('Shape of the data'), tr('The test uses only the order of the values within each {one}, so it does not assume a normal shape', { one: c.one })));
      else out.push(row(tr('Shape of the data'), tr('The test assumes the values in each group are roughly normal; with skewed values a rank test fits better')),
        row(tr('Spread'), EQUAL.includes(T) ? tr('The test assumes the groups are equally variable and uses one pooled SD; with unequal spread, Dunnett\'s T3 test fits better') : tr('The test does not assume equal spread: each pair uses its own SD')));
      const ck = checkLines(x, tr);
      return ck.length ? out.concat([row(tr('Error rate'), ck.join(' '))]) : out;
    },
    effectRows(c, kit) {
      const { tr, row } = kit, x = ofReport(c, kit), f = fix(kit);
      return x.pairs.map(q => row(tr('{a} minus {b}', { a: q.a, b: q.b }), x.T === 'nemenyi' ? tr('{d} in mean rank', { d: f(q.estimate, 2) })
        : q.ci ? `${f(q.estimate, x.dd)}${x.ut}, 95% CI ${f(q.ci[0], x.dd)} ${tr('to')} ${f(q.ci[1], x.dd)}${x.ut}` : `${f(q.estimate, x.dd)}${x.ut}`));
    },
    draw(inp, pageW, kit) {
      const { tr } = kit, m = inp.plan.measures[0], r = m && inp.results[m.key], pr = r && r.primary && r.primary.result;
      if (!pr || !pr.ok) return { ok: false, none: true, reason: tr('no figure is drawn for this test') };
      const x = facts({ measure: m.name, unitShort: m.unit || '', decimals: 2, groups: r.input.groups }, pr, r.primary.test, m.unit || '', ALPHA, r.input.groups, { one: (inp.plan.unit || {}).one || '', many: (inp.plan.unit || {}).many || '' });
      const { C, th } = chartTheme(kit, true), w = Math.min(pageW, 120), h = Math.round(w * 300 / 420 * 10) / 10, fg = figureOf(x, tr, C, th, 420, 300);
      if (fg.error) return { ok: false, none: true, reason: tr('no figure is drawn for this test') };
      return { ok: true, svg: fg.svg.replace('<svg viewBox', `<svg width="${w}mm" height="${h}mm" viewBox`), page: { w, h } };
    },
  };

  R.register({ id: 'posthoc', tests: TESTS, names: NAMES, fits, runs, view, details, named, plans, perUnit, planWords, planCompares, planCount, plannedAs, asks, screen, reportDoc, listOnly: true, ownControl: true,
    pairsOf, wordsOf, checkLines });
})(typeof window !== 'undefined' ? window : globalThis);
