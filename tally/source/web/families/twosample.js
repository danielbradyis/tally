// The two-sample family (job stats-g2-s1, 10 Dec 2026; rows 2.11, 2.12 and 2.13 of docs/STATS-PROGRESS.md): four more tests of two
// independent groups, each on the list of tests beside the t-test and the Mann-Whitney test.
//   yuen            Yuen's test of 20% trimmed means (engine basictests yuen): the difference of trimmed means with its 95% CI, t, df and P
//   kstwo           the two-sample Kolmogorov-Smirnov test (engine results ksTwo): D and its P (exact when the engine can)
//   moses           Moses' test of extreme reactions (engine sb1 moses): the span of the control group's ranks, trimmed and untrimmed, one-sided
//   wald_wolfowitz  the Wald-Wolfowitz runs test (engine sb1 waldWolfowitz): the number of runs against chance, one-sided
//   brunnermunzel   the Brunner-Munzel test (engine brunnermunzel; job stats-g2-s2, 10 Dec 2026, row 2.15): the chance that a value of the second group is
//                   higher than one of the first (ties count half) against one half, with its Brunner-Munzel t interval, t, df and P, two-sided
// The hand-over (handover.js DOORS) gives each group's values, one value per unit (rule 3: a unit's rows averaged first). Numbers come only
// from the engine. The first group of the sheet's order is the control of Moses' test. The report is the family's own (reportDoc,
// families/registry.js). MIT License, Copyright (c) 2026 Daniel Brady.
(function (root) {
  'use strict';
  const R = root.TallyResultFamilies || (typeof module === 'object' && module.exports && typeof require === 'function' ? require('./registry.js') : null);
  if (!R) return;
  const TESTS = {
    yuen: { input: { kind: 'groups', groups: 2 }, extra: [], report: true },
    kstwo: { input: { kind: 'groups', groups: 2 }, extra: [], report: true },
    moses: { input: { kind: 'groups', groups: 2 }, extra: [], report: true },
    wald_wolfowitz: { input: { kind: 'groups', groups: 2 }, extra: [], report: true },
    brunnermunzel: { input: { kind: 'groups', groups: 2 }, extra: [], report: true },
  };
  const NAMES = { yuen: "Yuen's test of trimmed means", kstwo: 'Kolmogorov-Smirnov test', moses: "Moses' test of extreme reactions", wald_wolfowitz: 'Wald-Wolfowitz runs test', brunnermunzel: 'Brunner-Munzel test' };
  const NB = ' ';
  const fin = v => typeof v === 'number' && Number.isFinite(v);
  const eqP = p => R.P.eq(p, '', false);

  /* ---------------- the engine ---------------- */
  async function runs(A, id, input, options, unit, call) {
    const [a, b] = input, vals = g => g.values.slice();
    /* the later group against the first, as the t-test gives it: x is the second group, so the difference is second minus first */
    const primary = id === 'yuen' ? await call(A, id, { x: vals(b), y: vals(a) }) : await call(A, id, [{ name: a.name, values: vals(a) }, { name: b.name, values: vals(b) }]);   /* brunnermunzel: the second group against the first */
    return { primary, robustness: [], power: null, means: [] };
  }
  const fits = (id, input) => (!Array.isArray(input) ? 'test_not_in_adapter' : input.length < 2 ? 'fewer_than_2_groups' : input.length !== 2 ? 'test_does_not_fit_the_groups' : null);
  /* the plan: one factor with two groups, nothing added (as families/independent.js plans) */
  const plans = (c, g) => c.factors === 'one' && g.length === 2 && (c.k || g.length) === 2 && (!c.summary || c.summary === 'mean') && !c.slope && !c.start && !c.blocks && !c.sexWithin && !c.log && !c.reps && !c.period && !c.mixed && !c.family;
  /* one name for each test on every page: the card, the list, the details and the Methods */
  const nameOf = (id, tr) => (NAMES[id] ? tr(NAMES[id]) : '');
  /* chosen from the list or the test bar, never by the questions: the choice's own name passes plan.js's name check (as families/checks.js) */
  const named = (id, c) => [String((c && c.name) || '')];
  const planWords = (id, o, tr) => nameOf(id, tr);
  const planCompares = () => ({ control: '', pairs: 1 });
  /* the engine's own record against the plan (result.js): Yuen and Kolmogorov-Smirnov two-sided at the plan's level; Moses and the runs test one-sided by design */
  const plannedAs = (an, pr) => {
    const a = (an && an.alpha) || 0.05;
    if (!pr || !pr.ok) return false;
    if (pr.analysis === 'yuen') return pr.alternative === 'two-sided' && Math.abs(pr.level - (1 - a)) < 1e-9;
    if (pr.analysis === 'ks_two' || pr.analysis === 'brunner_munzel') return !!pr.test && pr.test.sided === 'two' && pr.test.alpha === a;
    return (pr.analysis === 'moses' || pr.analysis === 'wald_wolfowitz') && pr.sided === 'one';
  };

  /* ---------------- the facts of a result ---------------- */
  function read(p, kit) {
    const Rs = p.result, D = Rs.data, pr = Rs.primary.result, T = Rs.primary.test;
    return facts(D, pr, T, D.unitShort, (Rs.planned && Rs.planned.alpha) || 0.05, D.groups || [], kit.PL().subj(p.plan.answers));
  }
  function facts(D, pr, T, u, alpha, groups, s) {
    return { D, pr, T, u, ut: u ? (u === '%' ? '%' : NB + u) : '', alpha, g: groups, s, names: groups.map(x => x.name), dd: Math.min(R.decimalsCap(D), Math.max(1, D.decimals || 0)) };
  }
  const sorted = v => v.slice().sort((a, b) => a - b);
  const median = v => { const s = sorted(v), n = s.length; return n ? (n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2) : NaN; };
  const nRange = (g, tr) => { const ns = g.map(x => x.values.length), lo = Math.min(...ns), hi = Math.max(...ns); return lo === hi ? String(lo) : tr('{lo} to {hi}', { lo, hi }); };
  /* Wald-Wolfowitz: with values shared by both groups the number of runs is a range (fewest to most); the engine's P is for the most runs, the larger P */
  const wwTied = pr => !!(pr.fewest && pr.most && pr.fewest.runs !== pr.most.runs);
  const runsText = (pr, tr) => (wwTied(pr) ? tr('{a} to {b} runs', { a: pr.fewest.runs, b: pr.most.runs }) : tr('{r} runs', { r: (pr.fewest || {}).runs }));
  /* ties across the groups, as the engine reports them, in one sentence for the page and the Report; '' without ties */
  function tieLine(T, pr, tr) {
    const ws = (pr && pr.warnings) || [];
    if (T === 'kstwo' && (ws.includes('ties_between_groups_p_conservative') || ws.includes('ties_between_groups'))) return tr('Some values are in both groups, so this P is an upper bound; allowing for the ties it would be no larger.');
    if (T === 'moses' && ws.includes('ties_between_groups')) return tr('Some values are in both groups; the P depends on how the tied values are ordered, so it is approximate.');
    if (T === 'wald_wolfowitz' && wwTied(pr)) return tr('The number of runs depends on the order of tied values; the P given is for the larger count, which gives the larger P.');
    return '';
  }
  /* the Brunner-Munzel interval is the estimate plus or minus a multiple of its standard error, so it can pass 0 or 1, which a chance cannot */
  const pastBound = (T, pr, tr) => (T === 'brunnermunzel' && pr && pr.effect && Array.isArray(pr.effect.ci) && (pr.effect.ci[0] < 0 || pr.effect.ci[1] > 1)
    ? tr('The 95% CI is the estimate plus or minus a multiple of its standard error, so it can pass 0 or 1, which a chance cannot.') : '');

  /* ---------------- the words, one sentence for the page and the report ---------------- */
  function wordsOf(x, tr, f, P) {
    const { pr, T, ut, alpha, dd, names } = x, m = R.lowName(x.D.measure), A0 = names[0], B0 = names[1];
    if (T === 'yuen') {
      const sg = pr.p < alpha, v = { m, a: A0, b: B0, d: f(pr.difference, dd), lo: f(pr.ci[0], dd), hi: f(pr.ci[1], dd), ut, df: f(pr.df, 2), t: f(pr.statistic, 2), pp: P(pr.p) };
      const lead = sg && pr.difference > 0 ? tr('The 20% trimmed mean of {m} was higher in the {b} group than in the {a} group', v) : sg && pr.difference < 0 ? tr('The 20% trimmed mean of {m} was lower in the {b} group than in the {a} group', v) : tr('The 20% trimmed mean of {m} did not differ significantly between the {a} and {b} groups', v);
      return { lead, sci: tr('(trimmed mean difference, {b} minus {a}: {d}{ut}, 95% CI {lo} to {hi}{ut}; t({df}) = {t}, {pp})', v) };
    }
    if (T === 'brunnermunzel') {
      const e = pr.effect, t = pr.test, sg = t.p < alpha, v = { m, a: A0, b: B0, e: f(e.estimate, 2), lo: f(e.ci[0], 2), hi: f(e.ci[1], 2), df: f(t.df, 2), t: f(t.value, 2), pp: P(t.p) };
      const lead = sg && e.estimate > 0.5 ? tr('Values of {m} tended to be higher in the {b} group than in the {a} group', v) : sg && e.estimate < 0.5 ? tr('Values of {m} tended to be lower in the {b} group than in the {a} group', v) : tr('Values of {m} did not differ significantly between the {a} and {b} groups', v);
      return { lead, sci: tr('(probability that a value in {b} is higher than one in {a}, ties counted as half: {e}, 95% CI {lo} to {hi}; t({df}) = {t}, {pp})', v) };
    }
    if (T === 'kstwo') {
      const t = pr.test, sg = t.p < alpha, v = { m, a: A0, b: B0 };
      return { lead: sg ? tr('The distribution of {m} differed between the {a} and {b} groups', v) : tr('The distribution of {m} did not differ significantly between the {a} and {b} groups', v), sci: tr('(Kolmogorov-Smirnov D = {d}, {pp})', { d: f(t.value, 3), pp: P(t.p) }) };
    }
    if (T === 'moses') {
      const tm = pr.trimmed, sg = tm.p < alpha, v = { m, c: pr.control, o: pr.other };
      const cGrp = (x.g || []).find(q => q.name === pr.control) || (x.g && x.g[0]), oGrp = (x.g || []).find(q => q.name === pr.other) || (x.g && x.g[1]);
      const cVals = cGrp && Array.isArray(cGrp.values) ? cGrp.values : [], oVals = oGrp && Array.isArray(oGrp.values) ? oGrp.values : [];
      const bothEnds = cVals.length > 0 && oVals.length > 0 && Math.min(...oVals) < Math.min(...cVals) && Math.max(...oVals) > Math.max(...cVals);
      const lead = !sg ? tr('The values of {m} in {o} did not reach significantly further out at both ends than in {c}', v)
        : bothEnds ? tr('The values of {m} in {o} reached further out at both ends than in {c}', v)
        : tr('The trimmed rank span of {m} in {c} was shorter than expected under random group labelling (values in {o} did not extend beyond both ends of {c}; a location shift can also produce a short span)', v);
      return { lead, sci: tr('(Moses test: the ranks of {c} spanned {s} places after cutting {h} from each end, {pp}, one-sided)', { c: pr.control, s: tm.span, h: tm.trim, pp: P(tm.p) }) };
    }
    /* the runs test in one sentence: how mixed the two groups are in order of value, the runs in brackets, and with ties the P of the larger count */
    const sg = pr.p < alpha, v = { m, a: A0, b: B0, e: f(pr.expectedRuns, 1), pp: P(pr.p) };
    const lead = sg ? tr('In order of value, the values of {m} in {a} and {b} were less mixed than expected by chance', v) : tr('In order of value, the values of {m} in {a} and {b} did not differ significantly from a random mixture', v);
    const bracket = wwTied(pr) ? tr('(Wald-Wolfowitz runs test: {lo} to {hi} runs, depending on the order of tied values, with {e} expected; {pp} for {hi} runs, the larger P, one-sided)', Object.assign(v, { lo: pr.fewest.runs, hi: pr.most.runs }))
      : tr('(Wald-Wolfowitz runs test: {r} runs, {e} expected; {pp}, one-sided)', Object.assign(v, { r: pr.fewest.runs }));
    return { full: R.sciLine(lead, bracket) };
  }
  const sentence = w => w.full || R.sciLine(w.lead, w.sci);

  /* ---------------- the table of each test: { head, rows } ---------------- */
  function tableOf(x, tr, f) {
    const { pr, T, dd, g } = x, un = x.u ? ' (' + x.u + ')' : '';
    if (T === 'yuen') {
      const s = [pr.sample2, pr.sample1];   /* sample2 is the first group (y), sample1 the second (x) */
      return { head: [tr('Group'), 'n', tr('20% trimmed mean{u}', { u: un }), tr('Winsorised SD{u}', { u: un })], rows: g.map((q, i) => [q.name, String(s[i].n), f(s[i].trimmedMean, dd), f(Math.sqrt(s[i].winsorisedVariance), dd)]) };
    }
    if (T === 'moses') return { head: [tr('Group'), 'n', tr('Lowest{u}', { u: un }), tr('Highest{u}', { u: un })], rows: g.map(q => { const s = sorted(q.values); return [q.name, String(s.length), f(s[0], dd), f(s[s.length - 1], dd)]; }) };
    return { head: [tr('Group'), 'n', tr('Median{u}', { u: un })], rows: g.map(q => [q.name, String(q.values.length), f(median(q.values), dd)]) };
  }
  const tableEl = (el, t) => el('table', { class: 'rtab' }, el('thead', {}, el('tr', {}, t.head.map(h => el('th', { text: h })))), el('tbody', {}, t.rows.map(r => el('tr', {}, r.map((c, i) => el(i ? 'td' : 'th', { text: c }))))));

  /* ---------------- the figure: every value of each group ---------------- */
  const capOf = (x, tr) => tr('{y} of each {one} (n = {n} {many} per group). Each dot is one {one}.', { y: x.D.measure + (x.D.unitShort ? ' (' + x.D.unitShort + ')' : ''), one: x.s.one, many: x.s.many, n: nRange(x.g, tr) });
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
  /* the runs test says its ties in its own sentence; the other two in a check line */
  function checkLines(x, tr) { const t = x.T === 'wald_wolfowitz' ? '' : tieLine(x.T, x.pr, tr); return [t, pastBound(x.T, x.pr, tr)].filter(Boolean); }
  function view(p, kit) {
    const { el, tr } = kit, f = minus(kit), x = read(p, kit), ck = checkLines(x, tr);
    return { words: [R.P.main(sentence(wordsOf(x, tr, f, eqP)))], table: el('div', {}, tableEl(el, tableOf(x, tr, f)), ck.length ? el('h3', { class: 'ckh', text: tr('Checks') }) : null, ck.length ? el('ul', { class: 'chk' }, ck.map(t => el('li', { text: t }))) : null), figure: figure(x, kit) };
  }
  function details(p, kit) {
    const { el, tr, kv } = kit, f = minus(kit), x = read(p, kit), { pr, T, dd, ut, names } = x, P = R.P.text;
    const data = [el('h3', { text: tr('Descriptives') }), tableEl(el, tableOf(x, tr, f))];
    let rows, est;
    if (T === 'yuen') {
      rows = [[tr('Test'), tr("Yuen's test of 20% trimmed means, two-sided")], [tr('Statistic'), 't(' + f(pr.df, 2) + ') = ' + f(pr.statistic, 3)], [tr('P value'), P(pr.p, '', false)], [tr('Significance level'), String(x.alpha)]];
      est = [[tr('Trimmed mean difference, {b} minus {a}', { a: names[0], b: names[1] }) + (x.u ? ' (' + x.u + ')' : ''), f(pr.difference, dd) + ', 95% CI ' + f(pr.ci[0], dd) + ' ' + tr('to') + ' ' + f(pr.ci[1], dd)], [tr('Standard error'), f(pr.se, dd + 1)],
        [tr('Values trimmed at each end'), tr('{a}: {i}; {b}: {j}', { a: names[0], b: names[1], i: pr.sample2.trimmed, j: pr.sample1.trimmed })]];
    } else if (T === 'brunnermunzel') {
      const e = pr.effect, t = pr.test;
      rows = [[tr('Test'), tr('Brunner-Munzel test, two-sided')], [tr('Statistic'), 't(' + f(t.df, 2) + ') = ' + f(t.value, 3)], [tr('P value'), P(t.p, '', false)], [tr('Significance level'), String(x.alpha)]];
      est = [[tr('Chance that a value in {b} is higher than one in {a}, ties counted half', { a: names[0], b: names[1] }), f(e.estimate, 3) + ', 95% CI ' + f(e.ci[0], 3) + ' ' + tr('to') + ' ' + f(e.ci[1], 3)], [tr('Standard error'), f(e.se, 4)]];
    } else if (T === 'kstwo') {
      const t = pr.test;
      rows = [[tr('Test'), tr('Two-sample Kolmogorov-Smirnov test, two-sided')], [tr('Statistic'), 'D = ' + f(t.value, 4)], [tr('P value'), P(t.p, '', false)], [tr('Method'), t.method === 'exact' ? tr('exact') : tr('asymptotic')], [tr('Significance level'), String(x.alpha)]];
      est = fin(t.location) ? [[tr('Largest gap between the two cumulative distributions'), tr('at {v}{ut}', { v: f(t.location, dd), ut })]] : [];
    } else if (T === 'moses') {
      rows = [[tr('Test'), tr("Moses' test of extreme reactions, one-sided")], [tr('Control'), pr.control], [tr('Trimmed span'), tr('{s}, {h} cut from each end; {pp}', { s: pr.trimmed.span, h: pr.trimmed.trim, pp: eqP(pr.trimmed.p) })],
        [tr('Untrimmed span'), tr('{s}; {pp}', { s: pr.untrimmed.span, pp: eqP(pr.untrimmed.p) })], [tr('Significance level'), String(x.alpha)]];
      est = [];
    } else {
      rows = [[tr('Test'), tr('Wald-Wolfowitz runs test, one-sided')], [tr('Runs'), runsText(pr, tr)], [tr('Expected runs'), f(pr.expectedRuns, 2) + ', SD ' + f(Math.sqrt(pr.varianceRuns), 2)], [tr('P value'), P(pr.p, '', false)],
        [tr('Method'), pr.method === 'exact' ? tr('exact') : tr('normal approximation')], [tr('Significance level'), String(x.alpha)]];
      est = [];
    }
    return { data, test: [el('h3', { text: tr('Test') }), kv(rows)].concat(est.length ? [el('h3', { text: tr('Estimate') }), kv(est)] : []) };
  }

  /* ---------------- the report (families/registry.js reportDoc) ---------------- */
  const italicP = s => String(s).split(/(\bP)(?=[\s ][=<>])/).map((t, i) => (i % 2 ? { text: t, italic: true } : t)).filter(t => t !== '');
  function ofReport(c, kit) {
    const m = c.measures[0], r = kit.R(c, m), pr = r.primary.result, groups = r.input.groups;
    const x = facts({ measure: m.name, unitShort: m.unit || '', decimals: m.decimals, groups }, pr, c.test, m.unit || '', c.alpha || 0.05, groups, { one: c.one, many: c.many });
    x.dd = Math.min(3, Math.max(1, kit.dp(m))); x.m = m; x.left = r.unit && fin(r.unit.leftMissing) ? r.unit.leftMissing : 0;
    return x;
  }
  const fix = kit => (v, d) => kit.fixed(v, d);
  const TEST_ROW = {
    yuen: tr => tr("Yuen's test of 20% trimmed means, two-sided, with Welch's degrees of freedom. It compares the middle 60% of each group, so a few extreme values carry little weight"),
    kstwo: tr => tr('Two-sample Kolmogorov-Smirnov test, two-sided. It compares the whole distributions, so a difference in location, spread or shape can give a small P'),
    moses: tr => tr("Moses' test of extreme reactions, one-sided, with the first group as the control. It tests whether the trimmed rank span of the control group is unusually short under random group labelling (which can arise from wider spread at both ends or from a location shift)"),
    wald_wolfowitz: tr => tr('Wald-Wolfowitz runs test, one-sided. It counts runs of values from one group in the pooled order; few runs mean the groups differ in location, spread or shape'),
    brunnermunzel: tr => tr('Brunner-Munzel test, two-sided. It tests whether a value in one group is as likely to be higher as lower than one in the other, and allows the groups to differ in spread and shape'),
  };
  const reportDoc = {
    results(c, kit) {
      const { tr } = kit, x = ofReport(c, kit), f = fix(kit), t = tableOf(x, tr, f);
      const body = [sentence(wordsOf(x, tr, f, p => R.P.eq(p, '', false))), x.T === 'wald_wolfowitz' ? '' : tieLine(x.T, x.pr, tr), pastBound(x.T, x.pr, tr), x.left ? tr('{k} {many} were left out because a value was missing.', { k: x.left, many: c.many }) : ''].filter(Boolean).join(' ');
      return { tables: [{ columns: t.head, rows: t.rows }], paragraphs: [italicP(R.P.main(body)), tr('How the test was chosen, the checks and the methods are in the supplementary information.')], screenOnly: [1] };
    },
    methodsFirst(c, kit) {
      const { rich } = kit, x = ofReport(c, kit), pl = c.plan, n = x.g.reduce((s, q) => s + q.values.length, 0) + x.left;
      const v = { n, who: c.who, latin: pl.latin ? kit.I(pl.latin) : '', ids: c.data.ids || '', m: x.m.name, a: x.names[0], b: x.names[1] };
      const who = pl.latin && v.ids ? '{n} {who} ({latin}; {ids}) ' : pl.latin ? '{n} {who} ({latin}) ' : v.ids ? '{n} {who} ({ids}) ' : '{n} {who} ';
      return rich(who + 'were studied in 2 groups ({a} and {b}). {m} was measured on each.', v);
    },
    usedSentence(c, kit) {
      const { tr } = kit, x = ofReport(c, kit), n = x.g.reduce((s, q) => s + q.values.length, 0);
      return x.left ? tr('{used} of {all} {many} had every value and were used; the others are described in the supplementary information.', { used: n, all: n + x.left, many: c.many }) : tr('All {n} {many} had every value and were used.', { n, many: c.many });
    },
    figure(c, kit) { return { label: kit.tr('Figure 1.'), caption: capOf(ofReport(c, kit), kit.tr) }; },
    methodName(c, { tr }) { return nameOf(c.test, tr); },
    testRow(c, { tr }) { return TEST_ROW[c.test] ? TEST_ROW[c.test](tr) : ''; },
    checkRows(c, kit) {
      const { tr, row } = kit;
      const ind = row(tr('Independence'), c.alone ? tr('Each {one} was {kept} alone. No averaging was needed; the {one} is the unit', { one: c.one, kept: c.kept })
        : tr('Not known: how the {many} were housed was not entered. The analysis treats each {one} as one independent value; if they shared a container, the container should be the unit', { many: c.many, one: c.one }));
      const shape = c.test === 'yuen' ? tr('Trimming 20% at each end makes the test robust to a few extreme values and heavy tails; with skewed values a trimmed mean differs from the mean')
        : tr('The test uses only the order of the values, so it does not assume a normal shape');
      const pr0 = ofReport(c, kit).pr, tie = c.test === 'brunnermunzel' ? tr('Tied values count half') : tieLine(c.test, pr0, tr), wl = [pastBound(c.test, pr0, tr)].filter(Boolean);
      return [ind, row(tr('Shape of the data'), c.test === 'brunnermunzel' ? tr('The test uses only the order of the values, so it does not assume a normal shape, and the groups may differ in spread') : shape)]
        .concat(tie ? [row(tr('Ties'), tie)] : [], wl.length ? [row(tr('Interval'), wl.join(' '))] : []);
    },
    effectRows(c, kit) {
      const { tr, row } = kit, x = ofReport(c, kit), f = fix(kit), { pr, T, dd, ut } = x;
      if (T === 'yuen') return [row(tr('Difference of 20% trimmed means'), `${f(pr.difference, dd)}${ut}, 95% CI ${f(pr.ci[0], dd)} ${tr('to')} ${f(pr.ci[1], dd)}${ut}`)];
      if (T === 'brunnermunzel') return [row(tr('Probability of superiority'), tr('{e}, 95% CI {lo} to {hi}. The chance that a value in {b} is higher than one in {a}, ties counted half; 0.5 means neither tends higher', { e: f(pr.effect.estimate, 2), lo: f(pr.effect.ci[0], 2), hi: f(pr.effect.ci[1], 2), a: x.names[0], b: x.names[1] }))];
      if (T === 'kstwo') return [row(tr('Kolmogorov-Smirnov D'), tr('{d}. The largest gap between the two cumulative distributions, from 0 (none) to 1 (no overlap)', { d: f(pr.test.value, 3) }))];
      if (T === 'moses') return [row(tr('Span of the control ranks'), tr('{s} trimmed, {u} untrimmed', { s: pr.trimmed.span, u: pr.untrimmed.span }))];
      return [row(tr('Runs'), tr('{r}, {e} expected', { r: runsText(pr, tr), e: f(pr.expectedRuns, 1) }))];
    },
    draw(inp, pageW, kit) {
      const { tr } = kit, m = inp.plan.measures[0], r = m && inp.results[m.key], pr = r && r.primary && r.primary.result;
      if (!pr || !pr.ok) return { ok: false, none: true, reason: tr('no figure is drawn for this test') };
      const x = facts({ measure: m.name, unitShort: m.unit || '', decimals: 2, groups: r.input.groups }, pr, r.primary.test, m.unit || '', 0.05, r.input.groups, { one: (inp.plan.unit || {}).one || '', many: (inp.plan.unit || {}).many || '' });
      const { C, th } = chartTheme(kit, true), w = Math.min(pageW, 120), h = Math.round(w * 300 / 420 * 10) / 10, fg = figureOf(x, tr, C, th, 420, 300);
      if (fg.error) return { ok: false, none: true, reason: tr('no figure is drawn for this test') };
      return { ok: true, svg: fg.svg.replace('<svg viewBox', `<svg width="${w}mm" height="${h}mm" viewBox`), page: { w, h } };
    },
  };

  R.register({ id: 'twosample', tests: TESTS, names: NAMES, fits, runs, view, details, plans, named, planWords, planCompares, plannedAs, reportDoc });
})(typeof window !== 'undefined' ? window : globalThis);
