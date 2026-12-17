// The nested family (job stats-g2-s2, 10 Dec 2026; row 2.9 of docs/STATS-PROGRESS.md): groups compared when several units share each holder
// (a cage, pot or plate), the holder the unit.
//   nestedt      two groups: the engine's mixed model of holders (engine/results/mixed.mjs holders: the group fixed, a random intercept per
//                holder, REML, Kenward-Roger t); with holder counts that differ, Welch's t on the holder means beside it and the larger P, its
//                interval the span of the two
//   nestedanova  three or more groups: the same model, the Kenward-Roger F of the groups and each pair (or each against the control), Holm
// The hand-over (handover.js nestedFamily) gives every row with its group and holder; numbers come only from the engine. The Result page shows the
// holders' means (result.js averages each holder's rows with the engine's unitRows), n = holders. The report is the family's own (reportDoc).
// MIT License, Copyright (c) 2026 Daniel Brady.
(function (root) {
  'use strict';
  const R = root.TallyResultFamilies || (typeof module === 'object' && module.exports && typeof require === 'function' ? require('./registry.js') : null);
  if (!R) return;
  const TESTS = { nestedt: { input: { kind: 'groups', groups: 2 }, extra: [], report: true }, nestedanova: { input: { kind: 'groups', groups: 3 }, extra: [], report: true } };
  const NAMES = { nestedt: 'Nested t-test', nestedanova: 'Nested one-way ANOVA' };
  const NB = ' ';
  const fin = v => typeof v === 'number' && Number.isFinite(v);
  const eqP = p => R.P.eq(p, '', false);
  const cap = s => String(s).charAt(0).toUpperCase() + String(s).slice(1);
  const low = s => String(s).charAt(0).toLowerCase() + String(s).slice(1);
  const bare = s => String(s || '').replace(/\s*\([^)]*\)\s*$/, '').trim();
  /* the holder column's own name in its plural: box, boxes; dish, dishes; colony, colonies; cage, cages */
  const plural = w => (/(s|x|z|ch|sh)$/i.test(w) ? w + 'es' : /[^aeiou]y$/i.test(w) ? w.slice(0, -1) + 'ies' : w + 's');

  /* ---------------- the engine ---------------- */
  async function runs(A, id, input, options, unit, call) {
    const o = options || {}, d = input.data;
    const opt = Object.assign({ response: 'y', group: 'g', holder: 'h', order: o.order || input.groups }, o.control !== undefined ? { control: o.control } : {}, o.sesoi !== undefined ? { sesoi: o.sesoi } : {});
    /* the engine's door is holders; the run is kept under the test's own id, so the page and the plan find this family */
    const primary = Object.assign(await call(A, 'holders', { y: d.y.slice(), g: d.g.slice(), h: d.h.slice() }, opt), { test: id });
    /* job stats-g6-s1 (row 6.9): two groups, Hedges' g of a cluster design (Hedges 2007; the engine's cluster_hedges_g), standardised by the SD of
       every unit in its group and corrected for the clustering, with the holder ICC the model just estimated (REML) taken as known; second group
       minus first, as the model's difference */
    const pr = primary.result, icc = pr && pr.ok && pr.icc ? pr.icc.estimate : null;
    if (id === 'nestedt' && typeof icc === 'number' && Number.isFinite(icc) && input.groups.length === 2)
      primary.clusterG = await call(A, 'cluster_hedges_g', { values: d.y.slice(), arm: d.g.slice(), cluster: d.h.slice(), icc, order: [input.groups[1], input.groups[0]] });
    return { primary, robustness: [], power: null, means: [] };
  }
  const fits = (id, input) => {
    if (!input || typeof input !== 'object' || !Array.isArray(input.groups) || !input.data) return 'test_not_in_adapter';
    const k = input.groups.length;
    if (k < 2) return 'fewer_than_2_groups';
    return id === 'nestedt' ? (k === 2 ? null : 'test_does_not_fit_the_groups') : (k >= 3 ? null : 'test_does_not_fit_the_groups');
  };
  /* what the adapter's result keeps: each group's values with the holder of each, so the Result page draws the holders' means */
  function input(b) {
    const q = b.input, d = q.data;
    return { groups: q.groups.map(n => { const at = d.g.map((g, i) => (g === n ? i : -1)).filter(i => i >= 0); return { name: n, values: at.map(i => d.y[i]), holders: at.map(i => d.h[i]) }; }),
      missing: q.groups.map(n => ({ name: n, count: 0 })) };
  }
  const plans = (c, g) => (c.factors === 'one' || !c.factors) && (!c.summary || c.summary === 'mean') && !c.slope && !c.start && !(Array.isArray(c.blocks) ? c.blocks.length : c.blocks) && !c.sexWithin && !c.log && !c.reps && !c.period && !c.mixed && !c.family;
  const named = (id, c) => [String((c && c.name) || '')];
  const nameOf = (id, tr) => (NAMES[id] ? tr(NAMES[id]) : '');
  const planWords = (id, o, tr) => nameOf(id, tr);
  const planCompares = (c, groups, k) => ({ control: (c && c.control) || '', pairs: (k || (groups || []).length) > 2 ? ((n => (c && c.control ? n - 1 : n * (n - 1) / 2))(k || groups.length)) : 1 });
  /* the engine's own record against the plan: the model of holders at the plan's level, two-sided */
  const plannedAs = (an, pr) => !!pr && pr.ok === true && pr.analysis === 'holders' && !!pr.test && pr.test.alpha === ((an && an.alpha) || 0.05);

  /* ---------------- the facts of a result ---------------- */
  function read(p, kit) {
    const Rs = p.result, D = Rs.data, pr = Rs.primary.result;
    return facts(D, pr, Rs.primary.test, D.unitShort, (Rs.planned && Rs.planned.alpha) || 0.05, kit.PL().subj(p.plan.answers), D.holder || '', D.groups || []);
  }
  function facts(D, pr, T, u, alpha, s, hName, groups) {
    const h = low(bare(hName)) || 'holder';
    const H = cap(bare(hName)) || 'Holder';
    return { D, pr, T, u, ut: u ? (u === '%' ? '%' : NB + u) : '', alpha, s, h, hs: plural(h), H, Hs: plural(H), g: groups, names: (pr.groups || []).map(q => q.name), dd: Math.min(R.decimalsCap(D), Math.max(1, D.decimals || 0)) };
  }
  const holdersRange = (x, tr) => { const ns = (x.pr.groups || []).map(q => q.holders), lo = Math.min(...ns), hi = Math.max(...ns); return lo === hi ? String(lo) : tr('{lo} to {hi}', { lo, hi }); };
  const holdersAll = x => (x.pr.counts && fin(x.pr.counts.holders) ? x.pr.counts.holders : (x.pr.groups || []).reduce((a, q) => a + q.holders, 0));

  /* what the engine reports beside the result (lesson c of job stats-g2-s1): the route, the cautions and the checks, each in a sentence for the page and the Report */
  function noteLines(x, tr, P) {
    const { pr, h, hs } = x, out = [], ck = id => (pr.checks || []).find(c => c.id === id) || {};
    if (pr.model && pr.model.routeReason === 'holder_counts_differ_larger_p')
      out.push(tr('The groups have different numbers of {hs}, so Welch\'s t-test on the {h} means was worked out beside the model and the larger P is given ({w}); the 95% CI spans both intervals.', { h, hs, w: pr.model.route === 'welch_on_holder_means' ? tr('Welch\'s') : tr('the model\'s') }));
    if ((pr.cautions || []).some(c => c.id === 'holder_variance_assumed_equal')) out.push(tr('The groups have different numbers of {hs}, and the model takes the {hs} to vary as much in each group; if the group with fewer {hs} varies more, P may be too small.', { h, hs }));
    const z = ck('variance_at_zero').outcome;
    if (z === 'zero_variance_kept_in_model' || z === 'near_zero_variance') out.push(tr('The {hs} differed no more than their units would by chance (a {h} variance at or near zero); the {h} stays in the model.', { h, hs }));
    if (ck('convergence').outcome === 'starts_differ') out.push(tr('The model fit gave slightly different answers from different starting points.'));
    const sh = ck('residual_shape');
    if (sh.outcome === 'departure' || sh.outcome === 'departure_low_power') out.push(tr('The residuals depart from a normal shape (Shapiro-Wilk {pp}); the test was kept, as Tally does not switch tests on a pre-test.', { pp: P(sh.p) }));
    /* 3 or fewer holders in a group: the spread between holders rests on 2 or fewer degrees of freedom there */
    const few = (pr.groups || []).filter(q => q.holders <= 3);
    if (few.length) out.push(few.length === 1 ? tr('{g} has only {n} {hs}; with so few, the spread between {hs} is poorly known, so the interval and P rest on little.', { g: few[0].name, n: few[0].holders, hs })
      : tr('{list}; with so few, the spread between {hs} is poorly known, so the interval and P rest on little.', { hs, list: few.map((q, i) => (i ? tr('{g} only {n} {hs}', { g: q.name, n: q.holders, hs }) : tr('{g} has only {n} {hs}', { g: q.name, n: q.holders, hs }))).join(' ' + tr('and') + ' ') }));
    const fb = pr.test && pr.test.fallback ? pr.test.fallback : pr.dfFallback;
    if (fb) out.push(tr('The Kenward-Roger degrees of freedom could not be worked out for every test; Satterthwaite\'s were used there.'));
    return out;
  }

  /* job stats-g6-s1 (row 6.9): the cluster design's Hedges' g with its interval and what the engine says beside it (prim: the planned run) */
  /* decisions 12 and 13 (two independent reviewers, tally/docs/STATS-DECISIONS.md 10 Dec 2026 "ICC for cluster effect sizes"): the ICC is the
     model's estimate from these data, treated as known; an estimate of 0 is not evidence of no clustering, so the words never say the {hs} did
     not differ; with an ICC of 0 or few degrees of freedom (the engine's warning) one sentence says the interval assumes this ICC */
  const CG_WARN = { icc_zero_same_as_independent_individuals: 'With an ICC of 0 it equals the usual Hedges\u2019 g.',
    one_cluster_in_an_arm_effect_cannot_be_told_from_that_cluster: 'A group has one {h} only, so its effect cannot be told apart from that {h}.' };
  const CG_NARROW = { few: 'With few {hs}, the interval assumes this ICC and is likely too narrow.', zero: 'The interval assumes this ICC and is likely too narrow.' };
  function clusterG(prim, x, tr) {
    const q = prim && prim.clusterG && prim.clusterG.result;
    if (!q || q.ok !== true || !fin(q.estimate)) return null;
    const w = q.warnings || [], v = { h: x.h, hs: x.hs }, few = w.includes('few_degrees_of_freedom_variance_runs_low'), zero = w.includes('icc_zero_same_as_independent_individuals') || q.icc === 0;
    return { g: q.estimate, ci: Array.isArray(q.ci) && q.ci.every(fin) ? q.ci : null, icc: q.icc, few, zero,
      notes: w.filter(k => CG_WARN[k]).map(k => tr(CG_WARN[k], v)).concat(few ? [tr(CG_NARROW.few, v)] : zero ? [tr(CG_NARROW.zero, v)] : []) };
  }
  /* the Result page names no ICC before its caution, so there the caution gives the ICC's value; the details and the Report say it in cgHow */
  const cgResult = (c, x, f, tr) => {
    const v = { h: x.h, hs: x.hs, icc: f(c.icc, 2) }, narrow = c.few ? tr('With few {hs}, the interval assumes the {h} ICC estimated here ({icc}) and is likely too narrow.', v)
      : c.zero ? tr('The interval assumes the {h} ICC estimated here ({icc}) and is likely too narrow.', v) : '';
    return c.notes.filter(t => t !== tr(CG_NARROW.few, v) && t !== tr(CG_NARROW.zero, v)).concat(narrow ? [narrow] : []);
  };
  const cgName = tr => tr('Hedges\u2019 g for clustered data');
  const cgText = (c, f, tr) => (c.ci ? tr('{g} (95% CI {lo} to {hi})', { g: f(c.g, 2), lo: f(c.ci[0], 2), hi: f(c.ci[1], 2) }) : f(c.g, 2));
  const cgHow = (c, x, f, tr) => [tr('Standardised by the SD of all {many} in each group and corrected for the {hs} (Hedges 2007).', { many: x.s.many, hs: x.hs }),
    tr('The {h} ICC, {icc}, was estimated from these data and treated as known.', { h: x.h, icc: f(c.icc, 2) })].concat(c.notes).join(' ');

  /* ---------------- the words, one sentence for the page and the report ---------------- */
  function wordsOf(x, tr, f, P) {
    const { pr, ut, alpha, dd, names } = x, m = R.lowName(x.D.measure), t = pr.test;
    if (x.T === 'nestedt') {
      const e = pr.effect, sg = t.p < alpha, v = { m, a: names[0], b: names[1], d: f(e.estimate, dd), lo: f(e.ci[0], dd), hi: f(e.ci[1], dd), ut, df: f(t.df, 2), t: f(t.value, 2), pp: P(t.p) };
      const lead = sg && e.estimate > 0 ? tr('The mean of {m} was higher in the {b} group than in the {a} group', v) : sg && e.estimate < 0 ? tr('The mean of {m} was lower in the {b} group than in the {a} group', v) : tr('The mean of {m} did not differ significantly between the {a} and {b} groups', v);
      return { lead, sci: tr('(mean difference, {b} minus {a}: {d}{ut}, 95% CI {lo} to {hi}{ut}; t({df}) = {t}, {pp})', v) };
    }
    const sg = t.p < alpha, v = { m, d1: f(t.df[0], 0), d2: f(t.df[1], 2), F: f(t.value, 2), pp: P(t.p) };
    const pairs = ((pr.effect && pr.effect.pairs) || []).filter(q => !q.reason).map(q => tr(q.estimate < 0 ? 'in {b} the mean was {d}{ut} lower than in {a} (95% CI of the difference, {b} minus {a}: {lo} to {hi}{ut}; Holm-adjusted {pp})' : 'in {b} the mean was {d}{ut} higher than in {a} (95% CI of the difference, {b} minus {a}: {lo} to {hi}{ut}; Holm-adjusted {pp})', { a: names[q.of[1]], b: names[q.of[0]], d: f(Math.abs(q.estimate), dd), lo: f(q.ci[0], dd), hi: f(q.ci[1], dd), ut, pp: P(q.pHolm) }));
    return { lead: sg ? tr('The mean of {m} differed among the groups', v) : tr('The mean of {m} did not differ significantly among the groups', v), sci: tr('(F({d1}, {d2}) = {F}, {pp})', v), after: pairs.length ? tr('Between pairs of groups, {list}.', { list: pairs.join('; ') }) : '' };
  }
  const sentence = w => R.sciLine(w.lead, w.sci) + (w.after ? ' ' + w.after : '');

  /* ---------------- the table: each group's holders (n), units and mean ---------------- */
  function tableOf(x, tr, f) {
    const un = x.u ? ' (' + x.u + ')' : '';
    return { head: [tr('Group'), tr('{Hs} (n)', { Hs: x.Hs }), cap(x.s.many), tr('Mean{u}', { u: un })], rows: (x.pr.groups || []).map(q => [q.name, String(q.holders), String(q.n), f(q.mean, x.dd)]) };
  }
  const tableEl = (el, t) => el('table', { class: 'rtab' }, el('thead', {}, el('tr', {}, t.head.map(h => el('th', { text: h })))), el('tbody', {}, t.rows.map(r => el('tr', {}, r.map((c, i) => el(i ? 'td' : 'th', { text: c }))))));

  /* ---------------- the figure: the mean of each holder, n = holders ---------------- */
  const capOf = (x, tr) => tr('{y}, the mean of each {h} (n = {n} {hs} per group). Each dot is one {h}.', { y: x.D.measure + (x.D.unitShort ? ' (' + x.D.unitShort + ')' : ''), h: x.h, hs: x.hs, n: holdersRange(x, tr) });
  const chartTheme = (kit, light) => { const C = kit.root.Charts, dark = !light && !!(kit.root.document && kit.root.document.documentElement.dataset.theme === 'dark'); return { C, th: C ? C.THEMES[dark ? 'dark' : 'light'] : null }; };
  function figureOf(x, groups, tr, C, th, w, h) {
    if (!C) return { error: tr('The figure code is not in this page.') };
    const r = C.dotPlot(groups.map(g => ({ name: g.name, values: g.values })), th, w, h, { yTitle: x.D.measure + (x.D.unitShort ? ' (' + x.D.unitShort + ')' : ''), unit: x.D.unitShort || '', label: tr('The mean of each {h}', { h: x.h, hs: x.hs }) });
    return { svg: r.svg, caption: capOf(x, tr) };
  }
  function figure(x, kit) {
    const { el, tr } = kit, { C, th } = chartTheme(kit), r = figureOf(x, x.g, tr, C, th, 420, 300);
    if (r.error) return el('div', { class: 'rfig' }, el('p', { class: 'later-note', text: r.error }));
    return el('figure', { class: 'rfig' }, el('div', { class: 'svgbox', svg: r.svg }), el('figcaption', {}, el('b', { text: tr('Figure 1.') + ' ' }), r.caption), kit.editLink());
  }

  /* ---------------- the Result page ---------------- */
  const minus = kit => (v, d) => kit.f(v, d).replace('-', '−');
  function view(p, kit) {
    const { el, tr } = kit, f = minus(kit), x = read(p, kit), ck = noteLines(x, tr, eqP), cg = clusterG(p.result.primary, x, tr);
    return { words: [R.P.main(sentence(wordsOf(x, tr, f, eqP)))].concat(cg ? [[tr('Effect size: {name} {v}.', { name: cgName(tr), v: cgText(cg, f, tr) })].concat(cgResult(cg, x, f, tr)).join(' ')] : []), after: cg ? 1 : 0, table: el('div', {}, tableEl(el, tableOf(x, tr, f)), ck.length ? el('h3', { class: 'ckh', text: tr('Checks') }) : null, ck.length ? el('ul', { class: 'chk' }, ck.map(t => el('li', { text: t }))) : null), figure: figure(x, kit) };
  }
  function details(p, kit) {
    const { el, tr, kv } = kit, f = minus(kit), x = read(p, kit), { pr, dd, names } = x, t = pr.test, P = R.P.text, un = x.u ? ' (' + x.u + ')' : '';
    const how = t.method === 'satterthwaite' ? tr('Satterthwaite') : tr('Kenward-Roger');
    const rows = [[tr('Test'), x.T === 'nestedt' ? tr('Mixed model, a random intercept for each {h}, two-sided', { h: x.h, hs: x.hs }) : tr('Mixed model, a random intercept for each {h}; pairs Holm-adjusted', { h: x.h, hs: x.hs })],
      [tr('Statistic'), x.T === 'nestedt' ? 't(' + f(t.df, 2) + ') = ' + f(t.value, 3) : 'F(' + f(t.df[0], 0) + ', ' + f(t.df[1], 2) + ') = ' + f(t.value, 3)], [tr('P value'), P(t.p, '', false)],
      [tr('Degrees of freedom'), pr.model && pr.model.route === 'welch_on_holder_means' ? tr('Welch, on the {h} means', { h: x.h, hs: x.hs }) : how], [tr('Units counted'), tr('{n} {hs} ({v} values)', { v: (pr.groups || []).reduce((a, q) => a + q.n, 0), n: holdersAll(x), h: x.h, hs: x.hs })], [tr('Significance level'), String(x.alpha)]];
    const est = x.T === 'nestedt' ? [[tr('{b} minus {a}', { a: names[0], b: names[1] }) + un, f(pr.effect.estimate, dd) + ', 95% CI ' + f(pr.effect.ci[0], dd) + ' ' + tr('to') + ' ' + f(pr.effect.ci[1], dd)]]
      : ((pr.effect && pr.effect.pairs) || []).filter(q => !q.reason).map(q => [tr('{b} minus {a}', { a: names[q.of[1]], b: names[q.of[0]] }) + un, f(q.estimate, dd) + ', 95% CI ' + f(q.ci[0], dd) + ' ' + tr('to') + ' ' + f(q.ci[1], dd) + '; Holm ' + eqP(q.pHolm)]);
    const cg = clusterG(p.result.primary, x, tr);
    if (cg) est.push([cgName(tr), cgText(cg, f, tr)], [tr('Standardised by'), cgHow(cg, x, f, tr)]);
    return { data: [el('h3', { text: tr('Descriptives') }), tableEl(el, tableOf(x, tr, f))], test: [el('h3', { text: tr('Test') }), kv(rows), el('h3', { text: tr('Estimate') }), kv(est)] };
  }

  /* ---------------- the report (families/registry.js reportDoc) ---------------- */
  const italicP = s => String(s).split(/(\bP)(?=[\s ][=<>])/).map((t, i) => (i % 2 ? { text: t, italic: true } : t)).filter(t => t !== '');
  function ofReport(c, kit) {
    const m = c.measures[0], r = kit.R(c, m), pr = r.primary.result;
    const x = facts({ measure: m.name, unitShort: m.unit || '', decimals: m.decimals }, pr, c.test, m.unit || '', c.alpha || 0.05, { one: c.one, many: c.many }, (r.unit && r.unit.column) || '', r.input.groups);
    x.dd = Math.min(3, Math.max(1, kit.dp(m))); x.m = m; x.rows = (pr.groups || []).reduce((a, q) => a + q.n, 0); x.left = r.unit && fin(r.unit.leftMissing) ? r.unit.leftMissing : 0;
    return x;
  }
  const fix = kit => (v, d) => kit.fixed(v, d);
  /* the holders' means for the report's figure, from the engine's own unitRows when the page has it (as result.js), else every row */
  function meansOf(groups, kit) {
    const A = kit.root && kit.root.TallyEngineA;
    if (!A || typeof A.unitRows !== 'function' || !groups.every(g => Array.isArray(g.holders))) return null;
    const m = groups.map(g => A.unitRows(g.holders, 'average', [{ values: g.values, how: 'mean' }]));
    return m.some(q => !q || q.reason) ? null : groups.map((g, i) => ({ name: g.name, values: m[i].cols[0] }));
  }
  const reportDoc = {
    results(c, kit) {
      const { tr } = kit, x = ofReport(c, kit), f = fix(kit), t = tableOf(x, tr, f), P = p => R.P.eq(p, '', false);
      const body = [sentence(wordsOf(x, tr, f, P)), ...noteLines(x, tr, P), x.left ? tr('{k} {many} were left out because a value was missing.', { k: x.left, many: c.many }) : ''].filter(Boolean).join(' ');
      return { tables: [{ columns: t.head, rows: t.rows }], paragraphs: [italicP(R.P.main(body)), tr('How the test was chosen, the checks and the methods are in the supplementary information.')], screenOnly: [1] };
    },
    methodsFirst(c, kit) {
      const { rich } = kit, x = ofReport(c, kit), pl = c.plan, n = x.rows + x.left;
      const v = { n, who: c.who, latin: pl.latin ? kit.I(pl.latin) : '', ids: c.data.ids || '', m: x.m.name, k: x.names.length, groups: x.names.join(', '), H: holdersAll(x), h: x.h, hs: x.hs };
      const who = pl.latin && v.ids ? '{n} {who} ({latin}; {ids}) ' : pl.latin ? '{n} {who} ({latin}) ' : v.ids ? '{n} {who} ({ids}) ' : '{n} {who} ';
      return rich(who + 'were studied in {k} groups ({groups}), kept in {H} {hs}. {m} was measured on each.', v);
    },
    usedSentence(c, kit) {
      const { tr } = kit, x = ofReport(c, kit);
      return x.left ? tr('{used} of {all} {many} had a value and were used; the others are described in the supplementary information.', { used: x.rows, all: x.rows + x.left, many: c.many }) : tr('All {n} {many} had a value and were used.', { n: x.rows, many: c.many });
    },
    figure(c, kit) { return { label: kit.tr('Figure 1.'), caption: capOf(ofReport(c, kit), kit.tr) }; },
    /* the unit is the holder, whatever the housing answers say (registry.js reportDoc unitSentence, groupsUnit) */
    unitSentence(c, kit) { const x = ofReport(c, kit); return kit.tr('The {many} shared {hs}, so the {h} was the unit of analysis ({H} {hs}); the {many} in one {h} were not counted as independent.', { many: c.many, h: x.h, hs: x.hs, H: holdersAll(x) }); },
    groupsUnit(c, kit) { const x = ofReport(c, kit); return kit.tr('{k} groups of {hs}, {n} {hs} per group; the {h} is the unit.', { k: x.names.length, h: x.h, hs: x.hs, n: holdersRange(x, kit.tr) }); },
    methodName(c, { tr }) { return nameOf(c.test, tr); },
    testRow(c, kit) {
      const { tr } = kit, x = ofReport(c, kit);
      const base = c.test === 'nestedt' ? tr('Nested t-test: a linear mixed model with the group as a fixed effect and a random intercept for each {h}, fitted by REML, with the Kenward-Roger t test, two-sided', { h: x.h, hs: x.hs })
        : tr('Nested one-way ANOVA: a linear mixed model with the group as a fixed effect and a random intercept for each {h}, fitted by REML, with the Kenward-Roger F test of the groups and Holm-adjusted t tests of the pairs', { h: x.h, hs: x.hs });
      return x.pr.model && x.pr.model.routeReason === 'holder_counts_differ_larger_p' ? base + '. ' + tr('With different numbers of {hs} in the two groups, Welch\'s t-test on the {h} means was worked out too and the larger P is reported', { h: x.h, hs: x.hs }) : base;
    },
    checkRows(c, kit) {
      const { tr, row } = kit, x = ofReport(c, kit), notes = noteLines(x, tr, p => R.P.eq(p, '', false));
      return [row(tr('Independence'), tr('{H} {hs} in all. The {h} is the unit: the {many} in one {h} are not counted as independent', { H: holdersAll(x), h: x.h, hs: x.hs, many: c.many })),
        row(tr('Shape of the data'), tr('The model assumes the residuals and the {h} effects are normally distributed', { h: x.h, hs: x.hs }))].concat(notes.length ? [row(tr('Notes'), notes.join(' '))] : []);
    },
    effectRows(c, kit) {
      const { tr, row } = kit, x = ofReport(c, kit), f = fix(kit), { pr, dd, ut, names } = x;
      if (c.test === 'nestedt') { const cg = clusterG(kit.R(c, x.m).primary, x, tr);
        return [row(tr('Difference in means'), `${tr('{b} minus {a}', { a: names[0], b: names[1] })} ${f(pr.effect.estimate, dd)}${ut}, 95% CI ${f(pr.effect.ci[0], dd)} ${tr('to')} ${f(pr.effect.ci[1], dd)}${ut}`)]
          .concat(cg ? [row(cgName(tr), tr('{b} minus {a}: {v}. {how}', { a: names[0], b: names[1], v: cgText(cg, f, tr), how: cgHow(cg, x, f, tr) }))] : []); }
      return ((pr.effect && pr.effect.pairs) || []).filter(q => !q.reason).map(q => row(tr('{b} minus {a}', { a: names[q.of[1]], b: names[q.of[0]] }), `${f(q.estimate, dd)}${ut}, 95% CI ${f(q.ci[0], dd)} ${tr('to')} ${f(q.ci[1], dd)}${ut}; Holm ${R.P.eq(q.pHolm, '', false)}`));
    },
    draw(inp, pageW, kit) {
      const { tr } = kit, m = inp.plan.measures[0], r = m && inp.results[m.key], pr = r && r.primary && r.primary.result;
      if (!pr || !pr.ok) return { ok: false, none: true, reason: tr('no figure is drawn for this test') };
      const x = facts({ measure: m.name, unitShort: m.unit || '', decimals: 2 }, pr, r.primary.test, m.unit || '', 0.05, { one: (inp.plan.unit || {}).one || '', many: (inp.plan.unit || {}).many || '' }, (r.unit && r.unit.column) || '', r.input.groups);
      const g = meansOf(r.input.groups, kit);
      if (!g) return { ok: false, none: true, reason: tr('no figure is drawn for this test') };
      const { C, th } = chartTheme(kit, true), w = Math.min(pageW, 120), h = Math.round(w * 300 / 420 * 10) / 10, fg = figureOf(x, g, tr, C, th, 420, 300);
      if (fg.error) return { ok: false, none: true, reason: tr('no figure is drawn for this test') };
      return { ok: true, svg: fg.svg.replace('<svg viewBox', `<svg width="${w}mm" height="${h}mm" viewBox`), page: { w, h } };
    },
  };

  R.register({ id: 'nested', tests: TESTS, names: NAMES, fits, runs, view, details, input, plans, named, planWords, planCompares, plannedAs, reportDoc, ownCluster: true });
})(typeof window !== 'undefined' ? window : globalThis);
