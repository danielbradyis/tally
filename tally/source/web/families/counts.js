// The counts family (job result-families, 29 Nov 2026): Fisher's exact test for two groups of yes/no answers and
// Pearson's chi-square test (without continuity correction) for two or more groups of yes/no or category answers; and
// (job fam-3, 29 Nov 2026) McNemar's exact test and Cochran's Q test for yes/no answers of the same units under two, or three
// or more, conditions (the hand-over gives one list per condition, 1 for yes and 0 for no, place i the same unit in every list;
// a unit without an answer under every condition is left out whole and counted by the hand-over).
// Each unit gives one answer; the engine counts them (tables.mjs fisher, chisq). A blank answer is left out by the
// engine and counted as left out, never read as a zero. Numbers come only from the engine. The contract: families/registry.js.
// The figure code takes no given interval, so the figure is drawn here from the engine's own numbers (the share with its Wilson
// 95% interval, or the stacked shares; an SVG string, every name from a file is escaped). MIT License, Copyright (c) 2026 Daniel Brady.
(function (root) {
  'use strict';
  const R = root.TallyResultFamilies || (typeof module === 'object' && module.exports && typeof require === 'function' ? require('./registry.js') : null);
  if (!R) return;
  const TESTS = {
    fisher: { input: { kind: 'table' }, extra: [], report: true },
    chisq: { input: { kind: 'table' }, extra: [], report: true },
    mcnemar: { input: { kind: 'paired' }, extra: [], report: true },
    cochranq: { input: { kind: 'repeated' }, extra: [], report: true },
  };
  const NAMES = { fisher: "Fisher's exact test", chisq: 'Pearson chi-square test', mcnemar: "McNemar's exact test", cochranq: "Cochran's Q test" };
  /* the tests of yes/no answers of the same units under each condition */
  const same = id => id === 'mcnemar' || id === 'cochranq';

  /* the engine's fisher or chisq on the hand-over's groups [{ name, values }], one answer per unit */
  async function runs(A, id, input, options, unit, call) {
    const primary = await call(A, id, input, options);
    return { primary, robustness: [], power: { test: 'power', result: null, reason: 'not_run_for_counts' }, means: [] };
  }
  const fits = (id, input) => {
    if (!Array.isArray(input)) return 'test_not_in_adapter';
    if (input.length < 2) return 'fewer_than_2_groups';
    if (same(id)) {
      if (id === 'mcnemar' ? input.length !== 2 : input.length < 3) return 'test_does_not_fit_the_groups';
      if (!input.every(g => g && Array.isArray(g.values))) return 'group_without_answers';
      return input.some(g => g.values.length !== input[0].values.length) ? 'unequal_lengths' : null;
    }
    if (id === 'fisher' && input.length !== 2) return 'test_does_not_fit_the_groups';
    if (!input.every(g => g && Array.isArray(g.values))) return 'group_without_answers';
    /* the stacked bars have eight colours and a legend entry each: more categories are refused, with the reason */
    const cats = new Set(); for (const g of input) for (const v of g.values) if (v !== null && v !== undefined && String(v).trim() !== '') cats.add(String(v));
    return cats.size > 8 ? 'more_than_8_categories' : null;
  };
  /* the plan (plan.js): the flow's choice runs exactly as chosen, one factor, nothing added */
  const plans = (c, g) => {
    const k = c.k || g.length, blocks = Array.isArray(c.blocks) ? c.blocks.length : c.blocks;
    return c.factors === 'one' && k === g.length && (c.id === 'fisher' || c.id === 'mcnemar' ? k === 2 : c.id === 'cochranq' ? k >= 3 : k >= 2)
      && !c.summary && !c.start && !blocks && !c.sexWithin && !c.log && !c.reps && !c.period && !c.mixed && !c.family && !(same(c.id) && c.inTurn);
  };
  const planWords = (id, o, tr) => (id === 'fisher' ? tr("Fisher's exact test, two-sided") : id === 'chisq' ? tr('Pearson chi-square test without continuity correction')
    : id === 'mcnemar' ? tr("McNemar's exact test, two-sided") : id === 'cochranq' ? tr("Cochran's Q test, then McNemar's exact tests for each pair with Holm's correction, two-sided") : '');
  /* Cochran's Q is followed by McNemar's exact test for every pair of conditions, Holm-adjusted (the engine's follow) */
  const planCompares = (c, g, k) => (c && c.id === 'cochranq' ? { control: '', pairs: k * (k - 1) / 2 } : { control: '', pairs: 1 });
  /* the engine ran the planned test at the planned level: Fisher's and McNemar's P are two-sided, the chi-square test and Cochran's Q
     have no side; Cochran's Q is followed by Holm over every pair of conditions */
  const plannedAs = (an, pr) => !!pr && !!pr.test && pr.test.alpha === an.alpha && (an.id === 'fisher' || an.id === 'mcnemar' ? pr.test.sided === 'two' : pr.test.sided === null)
    && (an.id !== 'cochranq' || (!!pr.follow && /^holm/.test(String(pr.follow.adjustment)) && pr.follow.of === 'all_pairs' && (pr.follow.pairs || []).length === an.pairs));
  /* each unit gives one answer under each condition: the Result page counts a unit's rows as one unit */
  const perUnit = (id, input) => (id === 'mcnemar' ? 2 : id === 'cochranq' && Array.isArray(input) && input.length ? input.length : 1);
  /* the pages before the run, for the tests of the same units under each condition (the groups' own pages read yes and no as not numbers) */
  const YN = /^(yes|no|1|0|true|false)$/i;
  function screen(d, an, { tr, trn, PL }) {
    if (!an || !same(an.id)) return null;
    const live = d.rows.filter(r => !r.mark && r.value !== ''), out = d.rows.filter(r => r.mark && r.mark.kind === 'out').length, died = d.rows.filter(r => r.mark && r.mark.kind === 'died').length;
    const s = PL().subj({}), k = d.order.length, keys = live.map(r => r.id + '\u0001' + r.group);
    const counts = d.order.map(g => new Set(live.filter(r => r.group === g).map(r => r.id)).size);
    return { card: tr('Compare conditions'), title: tr('Compare conditions'),
      heads: [tr('Columns'), tr('Conditions'), tr('{u} per condition', { u: cap1(s.many) }), tr('Values'), tr('Left out or died')],
      cells: [d.wide ? d.order.join(', ') : `${d.groupCol}, ${d.measureCol}`, d.order.join(', '), counts.join(', '), tr('Answers'),
        [out ? trn(out, '1 left out', '{n} left out') : '', died ? trn(died, '1 died', '{n} died') : ''].filter(Boolean).join(', ') || tr('None')],
      checks: [[new Set(keys).size === keys.length, tr('One answer per {one} under each condition', { one: s.one })],
        [an.id === 'mcnemar' ? k === 2 : k >= 3, k === 2 ? tr('Two conditions') : tr('{n} conditions', { n: k })],
        [live.length > 0 && live.every(r => YN.test(r.value.trim())), tr('Answers yes or no')]] };
  }

  /* ---------- words and numbers ---------- */
  const N = (v, d) => (v === Infinity ? '∞' : Number.isFinite(v) ? (v < 0 && +v.toFixed(d) !== 0 ? '−' : '') + Math.abs(v).toFixed(d) : '');
  /* the lead ends with its own bracket of counts: the numbers join it with a semicolon, "Treated (12/20, 60%) and Control (9/20, 45%; difference ...)" */
  /* the effect as a phrase after the group counts: "..., a difference of 15 percentage points (95% CI ...; test, P = ...)" */
  const effect = (lead, d, sign, inner, tr) => { const dif = tr('difference {d} percentage points', { d }) + (sign ? ', ' + sign : '') + ', ' + inner;
    return /\)$/.test(lead) ? lead.slice(0, -1) + '; ' + dif + ').' : lead + ' (' + dif + ').'; };
  /* a column's name as the end of "The proportion with ...": a capitalised word loses its capital; names like BMI or HIV stay */
  const subj = s => (/^[A-Z][a-z]/.test(s) ? s.charAt(0).toLowerCase() + s.slice(1) : s);
  const merge = (lead, sci) => (/\)$/.test(lead) ? lead.slice(0, -1) + '; ' + sci.slice(1) + '.' : R.sciLine(lead, sci));
  const bound = R.P.bound;   /* "P = < 0.001" -> "P < 0.001" (registry.js) */
  const colName = s => String(s || '').replace(/\s*\([^)]*\)\s*$/, '').trim();   /* the column's own name, as given: never changed into a plural */
  const cap1 = s => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);
  /* what the page needs of a result: yes/no (two groups, an odds ratio) or categories */
  function facts(p, kit) {
    const { PL } = kit, R0 = p.result, D = R0.data, a = p.plan.answers;
    return Object.assign(mk(R0.primary.result, R0.primary.test, D.measureCol, PL().subj(a).many, D, kit), { one: PL().subj(a).one });
  }
  /* the facts from the engine's result pr of test T; D: { groupCol, order }; pt: the P as the page words it */
  function mk(pr, T, col, many, D, kit, pt) {
    if (same(T)) return mkSame(pr, T, col, many, D, kit, pt);
    const m = colName(col) || kit.tr('outcome'), binary = !!pr.effect, of = binary ? pr.effect.of : [D.order[0], D.order[1]];
    return { D, pr, T, many, m, binary, of, b: of[0], a: of[1], alpha: pr.test.alpha || 0.05,
      pt: pt || R.P.text(pr.test.p, pr.test.shown, pr.test.belowFloor), rd: pr.other && pr.other.riskDifference };
  }
  const orText = (x, tr) => tr('odds ratio for {b} versus {a}, {or}, 95% CI {lo} to {hi}', { b: x.b, a: x.a, or: NZ(x.pr.effect, x.pr.effect.estimate), lo: NZ(x.pr.effect, x.pr.effect.ci[0]), hi: NZ(x.pr.effect, x.pr.effect.ci[1]) }) + zeroNote(x.pr.effect, tr);
  /* an odds ratio of 0 or infinity (a zero cell): the engine says why (reason zero_cell_infinite) */
  /* Infinity reaches the page as null after the result is stored as JSON: with the reason given it is the infinity */
  const NZ = (e, v) => (e && e.reason === 'zero_cell_infinite' && (v === null || v === undefined || v === Infinity) ? '∞' : N(v, 2));
  function zeroNote(e, tr) { return e && e.reason === 'zero_cell_infinite' ? ' (' + tr('one cell is zero, so the odds ratio is 0 or infinite') + ')' : ''; }
  /* what is computed, said once in All the details and once in the report's effect sizes (results-r-1, N5 and N6): the engine's V is
     Bergsma's (2013) bias-corrected V; a chi-square odds ratio with a zero count has 0.5 added to every cell (Haldane-Anscombe) */
  const vName = (tr, how) => (how ? tr("Cramér's V (bias-corrected, Bergsma)") : tr("Cramér's V"));
  /* no interval when chi-square is too small for one: the engine says so (reason chi_square_too_small; N10), and so does the page */
  const noCi = (v, tr) => (v && !v.ci && v.reason === 'chi_square_too_small' ? tr('95% CI not defined: χ² is too small for one') : '');
  const halfNote = (e, tr, how) => (how && e && e.correction === 'haldane_anscombe' ? '; ' + tr('0.5 added to every cell, as a count is zero (Haldane-Anscombe)') : '');

  /* plain: the Result page's words (job plain-words, 6 Dec 2026): the finding with its counts, the effect with its CI and P; the test and
     χ² are in All the details. The report keeps the full words. */
  function words(x, kit, plain) {
    const { tr } = kit, { pr, T } = x, sig = pr.test.p < x.alpha;
    const stat = T === 'fisher' ? tr("Fisher's exact test, two-sided") : tr('Pearson chi-square test without continuity correction');
    const chi = T === 'chisq' ? tr('χ²({df}) = {x}, P = {p}', { df: pr.test.df, x: N(pr.test.value, 2), p: x.pt }) : '';
    if (!x.binary) {
      const v = pr.standardised, ci = v && v.ci ? tr(', 95% CI {lo} to {hi}', { lo: N(v.ci[0], 2), hi: N(v.ci[1], 2) }) : noCi(v, tr) ? ', ' + noCi(v, tr) : '';
      const lead = sig ? tr('The distribution of {m} across its categories differed between the groups', { m: x.m }) : tr('The distribution of {m} across its categories did not differ significantly between the groups', { m: x.m });
      if (plain) return [bound(R.sciLine(lead, `(${tr("Cramér's V = {v}", { v: N(v && v.estimate, 2) })}${v && v.ci ? tr(', 95% CI {lo} to {hi}', { lo: N(v.ci[0], 2), hi: N(v.ci[1], 2) }) : noCi(v, tr) ? ', ' + noCi(v, tr) : ''}; ${tr('P = {p}', { p: x.pt })})`))];
      return [bound(R.sciLine(lead, `(${tr("bias-corrected Cramér's V = {v}", { v: N(v && v.estimate, 2) })}${ci}; ${stat}, ${chi})`))];
    }
    const d = x.rd.estimate;
    const gp = n => { const g = pr.groups.find(q => q.name === n); return g ? { y: g.yes, n: g.n, p: N(g.share * 100, 0) } : { y: '', n: '', p: '' }; };
    const A = gp(x.a), B = gp(x.b), v = { m: x.m, a: x.a, b: x.b, ya: A.y, na: A.n, pa: A.p, yb: B.y, nb: B.n, pb: B.p };
    const nosig = !sig || d === 0, mm = subj(x.m);
    const v2 = Object.assign({}, v, { m: mm });
    const lead = nosig ? tr('The proportion with {m} did not differ significantly between the {a} group ({ya}/{na}, {pa}%) and the {b} group ({yb}/{nb}, {pb}%)', v2)
      : d < 0 ? tr('The proportion with {m} was lower in the {b} group ({yb}/{nb}, {pb}%) than in the {a} group ({ya}/{na}, {pa}%)', v2) : tr('The proportion with {m} was higher in the {b} group ({yb}/{nb}, {pb}%) than in the {a} group ({ya}/{na}, {pa}%)', v2);
    const sign = nosig ? tr('{b} minus {a}', { a: x.a, b: x.b }) : '';
    const ci95 = tr('95% CI {lo} to {hi}', { lo: N(x.rd.ci[0] * 100, 0), hi: N(x.rd.ci[1] * 100, 0) });
    const e = pr.effect, zn = e && e.reason === 'zero_cell_infinite' ? '; ' + tr('one cell is zero, so the odds ratio is 0 or infinite') : '';
    const orv = { a: x.a, b: x.b, or: NZ(e, e.estimate), orlo: NZ(e, e.ci[0]), orhi: NZ(e, e.ci[1]) };
    const orp = nosig ? tr('odds ratio for {b} versus {a}, {or}, 95% CI {orlo} to {orhi}', orv) : tr('odds ratio {or}, 95% CI {orlo} to {orhi}', orv);
    if (plain) {
      /* the zero-cell note inside the bracket (review, 6 Dec 2026) */
      return [bound(effect(lead, N(d * 100, 0), sign, ci95 + '; ' + orp + '; ' + tr('P = {p}', { p: x.pt }) + zn, tr))];
    }
    const inside = T === 'fisher' ? `${stat}, ${tr('P = {p}', { p: x.pt })}` : `${stat}, ${chi}`;
    return [bound(effect(lead, N(d * 100, 0), sign, `${ci95}; ${orp}${zeroNote(e, tr) ? '; ' + tr('one cell is zero, so the odds ratio is 0 or infinite') : ''}; ${inside}`, tr))];
  }
  /* the one check the Result page shows */
  function checkText(x, kit) {
    const { tr } = kit, c = (x.pr.checks || []).find(k => k.id === 'expected_counts');
    if (x.T === 'fisher') return tr('no minimum needed for an exact test.');
    if (!c) return '';
    const cells = x.pr.groups.length * (x.pr.outcomes ? x.pr.outcomes.length : 2), under = Math.round(c.shareBelow5 * cells), small = c.outcome === 'small_expected';
    const lead = under ? tr('smallest {min}, {n} of {c} under 5', { min: N(c.value, 1), n: under, c: cells }) : tr('smallest {min}, none under 5', { min: N(c.value, 1) });
    return small ? lead + ', ' + tr('so the chi-square P may not be reliable.') + (c.exactP ? ' ' + bound(tr('The exact P is {p}.', { p: N(c.exactP.p, 3) })) : '') : lead + ', ' + tr('so the chi-square P is reliable.');
  }

  /* ---------- yes/no answers of the same units under each condition: McNemar's exact test, Cochran's Q ---------- */
  /* the facts of the engine's result pr: the first condition a, the second b (McNemar's difference is b minus a), n the units analysed */
  function mkSame(pr, T, col, many, D, kit, pt) {
    const g = pr.groups;
    return { D, pr, T, many, m: colName(col) || kit.tr('outcome'), binary: true, same: true, a: g[0].name, b: g[1].name, n: pr.counts.total, alpha: pr.test.alpha || 0.05,
      pt: pt || R.P.text(pr.test.p, pr.test.shown, pr.test.belowFloor) };
  }
  const pct = g => N(g.share * 100, 0);
  /* a matched odds ratio of infinity (no unit with a yes under the first condition only) reaches the page as null after the result is stored as JSON */
  const OR = v => (v === null || v === undefined || v === Infinity ? '∞' : N(v, 2));
  function sameWords(x, { tr }, plain) {
    const { pr } = x, sig = pr.test.p < x.alpha;
    if (x.T === 'cochranq') {
      const lead = sig ? tr('The share with a yes for {m} differed between the conditions', { m: x.m }) : tr('The share with a yes for {m} did not differ significantly between the conditions', { m: x.m });
      if (plain) return [bound(`${lead} (${tr('P = {p}', { p: x.pt })}).`)];
      return [bound(R.sciLine(lead, tr("(Cochran's Q test: Q({df}) = {q}, P = {p})", { df: pr.test.df, q: N(pr.test.value, 2), p: x.pt })))];
    }
    const [A, B] = pr.groups, t = pr.pairsTable, e = pr.effect, d = e.estimate, v = { m: x.m, a: x.a, b: x.b, ya: A.yes, pa: pct(A), yb: B.yes, pb: pct(B), n: x.n };
    const v2 = Object.assign({}, v, { m: subj(x.m) });
    const lead = !sig || d === 0 ? tr('The proportion with {m} did not differ significantly between the {a} readings ({ya}/{n}, {pa}%) and the {b} readings ({yb}/{n}, {pb}%)', v2)
      : d < 0 ? tr('The proportion with {m} was lower in the {b} readings ({yb}/{n}, {pb}%) than in the {a} readings ({ya}/{n}, {pa}%)', v2) : tr('The proportion with {m} was higher in the {b} readings ({yb}/{n}, {pb}%) than in the {a} readings ({ya}/{n}, {pa}%)', v2);
    const sign = !sig || d === 0 ? tr('{b} minus {a}', { a: x.a, b: x.b }) : '', ci95 = tr('95% CI {lo} to {hi}', { lo: N(e.ci[0] * 100, 0), hi: N(e.ci[1] * 100, 0) });
    const only = tr('{nb} with a yes in {b} only and {na} in {a} only', { nb: t.yesOnlyGroup2, na: t.yesOnlyGroup1, a: x.a, b: x.b });
    if (plain) return [bound(effect(lead, N(d * 100, 0), sign, `${ci95}; ${only}; ${tr('P = {p}', { p: x.pt })}`, tr))];
    return [bound(effect(lead, N(d * 100, 0), sign, `${ci95}; ${only}; ${tr("McNemar's exact test, P = {p}", { p: x.pt })}`, tr))];
  }
  /* the one check the Result page shows */
  function sameCheck(x, { tr }) {
    const { pr } = x;
    if (x.T === 'mcnemar') { const t = pr.pairsTable; return t.yesOnlyGroup1 + t.yesOnlyGroup2 ? tr('no minimum needed for an exact test.') : tr('no {one} gave different answers in the two conditions, so the test has nothing to compare.', { one: x.one || x.many }); }
    const c = (pr.checks || []).find(k => k.id === 'informative_sets');
    return tr("{v} of {n} {many} gave a yes in some conditions and a no in others; the P of Cochran's Q is from the chi-square approximation.", { v: c ? c.value : '', n: x.n, many: x.many });
  }
  /* the second table: McNemar's answers of each unit in the two conditions; Cochran's Q, McNemar's exact test for each pair, Holm-adjusted.
     pt(p, shown): P as the page or the report writes it */
  function sameTable(x, tr, pt) {
    const { pr } = x;
    if (x.T === 'mcnemar') {
      const t = pr.pairsTable, yes = c => tr('{c}: yes', { c }), no = c => tr('{c}: no', { c });
      return { head: [x.m, yes(x.b), no(x.b)], rows: [[yes(x.a), String(t.bothYes), String(t.yesOnlyGroup1)], [no(x.a), String(t.yesOnlyGroup2), String(t.bothNo)]] };
    }
    return { head: [tr('Pair'), tr('Difference in share (percentage points)'), tr('95% CI'), tr('P (Holm)')],
      rows: pr.follow.pairs.map(q => [tr('{b} minus {a}', { b: q.names[0], a: q.names[1] }), N(q.estimate * 100, 0), `${N(q.ci[0] * 100, 0)} ${tr('to')} ${N(q.ci[1] * 100, 0)}`, pt(q.pHolm, q.pHolmShown)]) };
  }
  const elTable = ({ head, rows }, { el }) => el('table', { class: 'rtab' }, el('thead', {}, el('tr', {}, head.map(t => el('th', { text: t })))),
    el('tbody', {}, rows.map(r => el('tr', {}, r.map(t => el('td', { text: t }))))));
  /* McNemar's estimates: the difference in share (Newcombe's interval for paired shares) and the matched odds ratio (conditional exact interval);
     how: the report's effect sizes and All the details say how each interval is computed */
  function sameEstimates(x, tr, how) {
    const e = x.pr.effect, o = x.pr.other && x.pr.other.matchedOddsRatio, to = tr('to');
    return [[tr('Difference in share, {b} minus {a} (percentage points)', { b: x.b, a: x.a }), `${N(e.estimate * 100, 0)} (95% CI ${N(e.ci[0] * 100, 0)} ${to} ${N(e.ci[1] * 100, 0)})${how ? '; ' + tr('Newcombe interval for paired shares') : ''}`],
      [tr('Matched odds ratio, {b} against {a}', { b: x.b, a: x.a }), o ? `${OR(o.estimate)} (95% CI ${OR(o.ci[0])} ${to} ${OR(o.ci[1])})${how ? '; ' + tr('conditional exact interval') : ''}` : tr('not defined: no {one} gave different answers', { one: x.one || x.many })]];
  }

  /* ---------- the table ---------- */
  function tableData(x, tr, details) {
    const { pr, D } = x;
    /* in the details the share's 95% CI sits in its own cell, "75 (60 to 86)": a column of its own overflowed at 1366 px (fix round 1) */
    const head = x.binary ? [D.groupCol, tr('{m}: yes', { m: x.m }), tr('{m}: no', { m: x.m }), ...(details ? ['n'] : []), details ? tr('{m}: yes (%, 95% CI)', { m: x.m }) : tr('{m}: yes (%)', { m: x.m })]
      : [D.groupCol, ...pr.outcomes.map(String), ...(details ? ['n'] : [])];
    const rows = pr.groups.map(g => x.binary
      ? [g.name, String(g.yes), String(g.n - g.yes), ...(details ? [String(g.n)] : []), details ? `${N(g.share * 100, 0)} (${N(g.ci[0] * 100, 0)} ${tr('to')} ${N(g.ci[1] * 100, 0)})` : N(g.share * 100, 0)]
      : [g.name, ...g.byOutcome.map(String), ...(details ? [String(g.n)] : [])]);
    return { head, rows };
  }
  function countsTable(x, kit, details) {
    const { el, tr } = kit, { head, rows } = tableData(x, tr, details);
    return el('table', { class: 'rtab' }, el('thead', {}, el('tr', {}, head.map(t => el('th', { text: t })))),
      el('tbody', {}, rows.map(r => el('tr', {}, r.map(t => el('td', { text: t }))))));
  }

  /* ---------- the figure: the share with its Wilson interval, or the shares of each category stacked ---------- */
  const esc = s => String(s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]|[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g, '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const cut = (s, n) => { s = String(s); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
  const INK = '#1d2b3a', PAL = ['#0072B2', '#D55E00', '#009E73', '#E69F00', '#56B4E9', '#CC79A7', '#F0E442', '#999999'];
  const TX = (x, y, t, o) => `<text x="${x}" y="${y}" font-size="17" fill="${INK}"${o || ''}>${esc(t)}</text>`;
  const L = (x1, y1, x2, y2) => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${INK}" stroke-width="1.5"/>`;
  function chart(x, kit) {
    const { tr } = kit, { pr, D } = x, k = pr.groups.length, X0 = 78, X1 = x.binary ? 460 : 340, Y0 = 236, Y1 = 22, y = v => (Y0 - (Y0 - Y1) * v).toFixed(1);
    const yTitle = x.binary ? tr('{m}: yes (%)', { m: x.m }) : tr('Share of {many} (%)', { many: x.many });
    let s = [0, 25, 50, 75, 100].map(t => L(72, y(t / 100), X0, y(t / 100)) + TX(68, +y(t / 100) + 6, t, ' text-anchor="end"')).join('')
      + L(X0, 16, X0, Y0) + L(X0, Y0, X1, Y0) + `<text transform="translate(18 129) rotate(-90)" text-anchor="middle" font-size="17" fill="${INK}">${esc(cut(yTitle, 30))}</text>`;
    const gap = Math.min(160, (X1 - X0) / k), cx = i => (X0 + X1) / 2 + 1 + (i - (k - 1) / 2) * gap;
    pr.groups.forEach((g, i) => { s += L(cx(i), Y0, cx(i), 242) + TX(cx(i), 261, cut(g.name, k > 3 ? 8 : 14), ' text-anchor="middle"'); });
    s += TX((X0 + X1) / 2, 288, cut(D.groupCol, 30), ' text-anchor="middle"');
    if (x.binary) {
      pr.groups.forEach((g, i) => {
        const c = PAL[i % PAL.length], u = cx(i);
        s += `<path d="M${u - 10} ${y(g.ci[0])}H${u + 10}M${u} ${y(g.ci[0])}V${y(g.ci[1])}M${u - 10} ${y(g.ci[1])}H${u + 10}" stroke="${INK}" stroke-width="2.2" fill="none"/>`
          + (i % 2 ? `<rect x="${u - 8}" y="${(+y(g.share) - 8).toFixed(1)}" width="16" height="16" fill="${c}" stroke="#fff" stroke-width="1.4"/>` : `<circle cx="${u.toFixed(1)}" cy="${y(g.share)}" r="8" fill="${c}" stroke="#fff" stroke-width="1.4"/>`);
      });
    } else {
      const w = Math.min(60, gap * 0.6);
      pr.groups.forEach((g, i) => { let acc = 0; g.shares.forEach((v, j) => { s += `<rect x="${(cx(i) - w / 2).toFixed(1)}" y="${y(acc + v)}" width="${w.toFixed(1)}" height="${((Y0 - Y1) * v).toFixed(1)}" fill="${PAL[j % PAL.length]}" stroke="#fff" stroke-width="1"/>`; acc += v; }); });
      pr.outcomes.slice(0, 8).forEach((o, j) => { s += `<rect x="352" y="${22 + j * 24}" width="14" height="14" fill="${PAL[j % PAL.length]}"/>` + TX(372, 35 + j * 24, cut(o, 9), ' font-size="14"').replace('font-size="17" ', ''); });
    }
    const label = x.binary ? tr('Share of {many} with a yes for {m} (%), with 95% CI', { many: x.many, m: x.m }) : tr('Share of {many} in each category of {m} (%)', { many: x.many, m: x.m });
    return `<svg viewBox="0 0 480 300" font-family="Lexend,sans-serif" role="img" aria-label="${esc(label)}">${s}</svg>`;
  }
  function caption(x, tr) {
    if (x.same) return tr('Share of {many} with a yes for {m} (%) in {names}, the same {n} {many} in each. Bars are the 95% CI (Wilson) of each share.',
      { many: x.many, m: x.m, n: x.n, names: x.D.order.length > 1 ? x.D.order.slice(0, -1).join(', ') + ' ' + tr('and') + ' ' + x.D.order[x.D.order.length - 1] : x.D.order.join('') });
    const { pr, D } = x, n = pr.groups.map(g => g.n), same = n.every(v => v === n[0]);
    const names = D.order.length > 1 ? D.order.slice(0, -1).join(', ') + ' ' + tr('or') + ' ' + D.order[D.order.length - 1] : D.order.join('');
    const size = same ? tr('n = {n} {many} per group', { n: n[0], many: x.many }) : D.order.map((g, i) => `${g} n = ${n[i]}`).join(', ');
    const cap = x.binary ? tr('Share of {many} with a yes for {m} (%) after {names} ({size}). Bars are the 95% CI (Wilson).', { many: x.many, m: x.m, names, size })
      : tr('Share of {many} in each category of {m} (%) after {names} ({size}).', { many: x.many, m: x.m, names, size });
    return cap;
  }
  function figure(x, kit) {
    const { el, tr } = kit, cap = caption(x, tr);
    return el('figure', { class: 'rfig' }, el('div', { class: 'svgbox', svg: chart(x, kit) }), el('figcaption', {}, el('b', { text: tr('Figure 1.') + ' ' }), cap),
      kit.editLink());
  }


  /* ---------- the report (report-writer.js, report-page.js; families/registry.js reportDoc): the Result page's sentences and numbers ---------- */
  const italicP = s => s.split(/(\bP)(?= [=<])/).map((t, i) => (i % 2 ? { text: t, italic: true } : t)).filter(t => t !== '');
  /* the facts from the writer's context c (the report's own results) */
  function ofReport(c, kit) {
    const m = c.measures[0], pr = kit.R(c, m).primary.result, T = c.test;
    return mk(pr, T, m.name, c.many, { groupCol: c.fOne ? cap1(c.fOne) : '', order: c.groups }, kit, pr.test.shown ? R.P.text(pr.test.p, pr.test.shown, pr.test.belowFloor) : kit.fmtP(pr.test.p));
  }
  /* how: the report's effect sizes, which say what is computed (the Results table keeps the plain names) */
  const rows2 = (x, tr, how) => {
    const { pr } = x, to = tr('to'), ci = e => `${NZ(e, e.estimate)} (95% CI ${NZ(e, e.ci[0])} ${to} ${NZ(e, e.ci[1])})${zeroNote(e, tr)}${halfNote(e, tr, how)}`;
    if (!x.binary) { const v = pr.standardised; return [[vName(tr, how), v && v.ci ? `${N(v.estimate, 2)} (95% CI ${N(v.ci[0], 2)} ${to} ${N(v.ci[1], 2)})` : N(v && v.estimate, 2) + (noCi(v, tr) ? ` (${noCi(v, tr)})` : '')]]; }
    const orHow = how ? (x.T === 'fisher' ? '; ' + tr('conditional maximum-likelihood estimate, exact 95% CI') : '; ' + tr('sample odds ratio, log-Wald 95% CI')) : '';
    return [[tr('Odds ratio, {b} against {a}', { b: x.b, a: x.a }), ci(pr.effect) + orHow],
      [tr('Difference in share, {b} minus {a} (percentage points)', { b: x.b, a: x.a }), `${N(x.rd.estimate * 100, 0)} (95% CI ${N(x.rd.ci[0] * 100, 0)} ${to} ${N(x.rd.ci[1] * 100, 0)})`],
      [tr('Risk ratio, {b} against {a}', { b: x.b, a: x.a }), pr.other.riskRatio ? ci(pr.other.riskRatio) : tr('not defined with a zero count')]].concat(phiRow(x, tr));
  };
  /* job stats-g6-s1 (row 6.6): phi of a 2 x 2 table, the engine's Cramer's V of the chi-square test (equal to the size of phi there; bias-corrected,
     Bergsma) with its noncentral chi-square interval; its sign is the direction of the difference in share above. Fisher's exact test gives none. */
  const phiRow = (x, tr) => { const v = x.T === 'chisq' && x.pr.standardised; if (!v || !Number.isFinite(v.estimate)) return [];
    return [[tr('Phi, size (bias-corrected)'), v.ci ? `${N(v.estimate, 2)} (95% CI ${N(v.ci[0], 2)} ${tr('to')} ${N(v.ci[1], 2)})` : N(v.estimate, 2) + (noCi(v, tr) ? ` (${noCi(v, tr)})` : '')]]; };
  const pReport = kit => (p, shown) => (shown ? R.P.text(p, shown) : kit.fmtP(p));
  const independence = (c, { tr, row }) => row(tr('Independence'), c.alone ? tr('Each {one} was {kept} alone. No averaging was needed; the {one} is the unit', { one: c.one, kept: c.kept })
    : tr('Not known: how the {many} were housed was not entered. The analysis treats each {one} as one independent value; if they shared a container, the container should be the unit', { many: c.many, one: c.one }));
  const reportDoc = {
    results(c, kit) {
      if (same(c.test)) {
        const { tr } = kit, x = Object.assign(ofReport(c, kit), { one: c.one }), t = tableData(x, tr, false), t2 = sameTable(x, tr, (p, shown) => (shown ? R.P.cell(p, shown) : kit.fmtCell(p)));   /* a table: "< 0.001" (job figure-words) */
        return { tables: [{ columns: t.head, rows: t.rows }, { columns: t2.head, rows: t2.rows }].concat(x.T === 'mcnemar' ? [{ columns: [tr('Estimate'), tr('Value')], rows: sameEstimates(x, tr) }] : []),
          paragraphs: [italicP(sameWords(x, kit).join(' ')), tr('How the test was chosen, the checks and the methods are in the supplementary information.')],
          screenOnly: [1] };
      }
      const { tr } = kit, x = ofReport(c, kit), t = tableData(x, tr, false), w = words(x, kit);
      return { tables: [{ columns: t.head, rows: t.rows }, { columns: [tr('Estimate'), tr('Value')], rows: rows2(x, tr) }],
        paragraphs: [italicP(w.join(' ')), tr('How the test was chosen, the checks and the methods are in the supplementary information.')],
        screenOnly: [1] };
    },
    figure: (c, kit) => ({ label: kit.tr('Figure 1.'), caption: caption(ofReport(c, kit), kit.tr) }),
    testRow(c, { tr }) {
      if (c.test === 'mcnemar') return tr("Answers were compared between the two conditions with McNemar's exact test (two-sided). Each {one} was scored under both conditions, and only the {many} whose two answers differed contributed to the test", { one: c.one, many: c.many });
      if (c.test === 'cochranq') return tr("Answers were compared across conditions with Cochran's Q test (chi-square approximation), as each {one} was scored under every condition. Pairs of conditions were then compared with McNemar's exact test, with Holm adjustment", { one: c.one });
      return c.test === 'fisher' ? tr("Counts were compared with Fisher's exact test (two-sided)")
        : tr('Counts were compared with Pearson’s chi-square test without continuity correction', { f: c.fOne });
    },
    checkRows(c, kit) {
      if (same(c.test)) return [independence(c, kit), kit.row(kit.tr('Counts'), sameCheck(Object.assign(ofReport(c, kit), { one: c.one }), kit).replace(/\.$/, ''))];
      const { tr, row } = kit, x = ofReport(c, kit), chk = (x.pr.checks || []).find(k => k.id === 'expected_counts');
      return [row(tr('Independence'), c.alone ? tr('Each {one} was {kept} alone. No averaging was needed; the {one} is the unit', { one: c.one, kept: c.kept })
        : tr('Not known: how the {many} were housed was not entered. The analysis treats each {one} as one independent value; if they shared a container, the container should be the unit', { many: c.many, one: c.one })),
        row(tr('Expected counts'), x.T === 'fisher' ? tr("Fisher's exact test does not need a minimum count; the smallest expected count is {min}", { min: N(chk && chk.value, 1) }) : checkText(x, kit).replace(/\.$/, ''))];
    },
    effectRows(c, kit) {
      const { tr, row } = kit, x = Object.assign(ofReport(c, kit), { one: c.one });
      if (x.T === 'mcnemar') return sameEstimates(x, tr, true).map(r => row(r[0], r[1]));
      /* Cochran's Q has no single effect: each pair's difference in share, with Newcombe's interval for paired shares and its Holm-adjusted P */
      if (x.T === 'cochranq') return x.pr.follow.pairs.map(q => row(tr('Difference in share, {b} minus {a} (percentage points)', { b: q.names[0], a: q.names[1] }),
        kit.bound(tr('{d} (95% CI {lo} to {hi}; Newcombe interval for paired shares), P = {p} (Holm)', { d: N(q.estimate * 100, 0), lo: N(q.ci[0] * 100, 0), hi: N(q.ci[1] * 100, 0), p: pReport(kit)(q.pHolm, q.pHolmShown) }))));
      return rows2(x, tr, true).map(r => row(r[0], r[1]));
    },
    /* Figure 1 for the screen, A4 and Word: the inputs of report-page.js compute ({ plan, results, test }) */
    draw(inp, pageW, kit) {
      const { tr } = kit, m = inp.plan.measures[0], r = m && inp.results[m.key], pr = r && r.primary && r.primary.result;
      if (!pr || !pr.ok) return { ok: false, reason: tr('The figure code is not in this page.') };
      const f = inp.plan.factor || {}, x = mk(pr, inp.test && inp.test.id, m.name, (inp.plan.unit || {}).many || tr('units'), { groupCol: f.one ? cap1(f.one) : '', order: pr.groups.map(g => g.name) }, { tr, pTxt: () => '' });
      const w = Math.min(pageW, 120), h = Math.round(w * 300 / 480 * 10) / 10;
      return { ok: true, svg: chart(x, { tr }).replace('<svg viewBox', `<svg width="${w}mm" height="${h}mm" viewBox`), page: { w, h } };
    },
  };

  function view(p, kit) {
    const { el, tr } = kit, x = facts(p, kit), chk = x.same ? sameCheck(x, kit) : checkText(x, kit);
    const label = x.T === 'chisq' ? tr('Expected counts') : tr('Counts');
    const checks = el('div', {}, el('h3', { text: tr('Checks') }), el('p', {}, el('b', { text: label + ': ' }), chk));
    return { words: x.same ? sameWords(x, kit, true) : words(x, kit, true), table: el('div', {}, countsTable(x, kit, false), x.same ? elTable(sameTable(x, tr, R.P.cell), kit) : null, checks), figure: figure(x, kit) };
  }

  function details(p, kit) {
    if (same(p.result.primary.test)) return sameDetails(p, kit);
    const { el, tr, kv } = kit, x = facts(p, kit), { pr } = x, pdf = x.rd ? tr('percentage points') : '';
    const left = pr.counts && pr.counts.leftOut;
    const data = [el('h3', { text: tr('Counts') }), countsTable(x, kit, true),
      left ? kv([[tr('No answer'), tr('{n} left out, not counted as zero', { n: left })]]) : null].filter(Boolean);
    const est = [];
    if (x.binary) {
      est.push([tr('Odds ratio, {b} against {a}', { b: x.b, a: x.a }), `${NZ(pr.effect, pr.effect.estimate)}, 95% CI ${NZ(pr.effect, pr.effect.ci[0])} ${tr('to')} ${NZ(pr.effect, pr.effect.ci[1])}${zeroNote(pr.effect, tr)}${halfNote(pr.effect, tr, true)}`]);
      est.push([tr('Difference in share, {b} minus {a} ({u})', { b: x.b, a: x.a, u: pdf }), `${N(x.rd.estimate * 100, 0)}, 95% CI ${N(x.rd.ci[0] * 100, 0)} ${tr('to')} ${N(x.rd.ci[1] * 100, 0)}`]);
      const rr = pr.other.riskRatio; est.push([tr('Risk ratio, {b} against {a}', { b: x.b, a: x.a }), rr ? `${N(rr.estimate, 2)}, 95% CI ${N(rr.ci[0], 2)} ${tr('to')} ${N(rr.ci[1], 2)}` : tr('not defined with a zero count')]);
      est.push(...phiRow(x, tr));
    } else {
      const v = pr.standardised;
      est.push([vName(tr, true), `${N(v.estimate, 2)}${v.ci ? `, 95% CI ${N(v.ci[0], 2)} ${tr('to')} ${N(v.ci[1], 2)}` : noCi(v, tr) ? ', ' + noCi(v, tr) : ''}`]);
    }
    const c = (pr.checks || []).find(k => k.id === 'expected_counts');
    const test = [el('h3', { text: tr('Test') }),
      kv([[tr('Test'), x.T === 'fisher' ? tr("Fisher's exact test, two-sided") : tr('Pearson chi-square test without continuity correction')],
        x.T === 'chisq' ? [tr('Statistic'), `χ²(${pr.test.df}) = ${N(pr.test.value, 2)}`] : null,
        [tr('P value'), R.P.text(pr.test.p, pr.test.shown, pr.test.belowFloor)],
        [tr('Significance level'), String(pr.test.alpha)]]),
      el('h3', { text: tr('Estimate') }), kv(est),
      x.T === 'chisq' && c ? el('h3', { text: tr('Expected counts') }) : null,
      x.T === 'chisq' && c ? kv([[tr('Smallest'), N(c.value, 1)], [tr('Cells under 5'), `${Math.round(c.shareBelow5 * pr.groups.length * (pr.outcomes ? pr.outcomes.length : 2))} ${tr('of')} ${pr.groups.length * (pr.outcomes ? pr.outcomes.length : 2)}`],
        c.exactP ? [tr('Exact P (Freeman-Halton)'), kit.pTxt(c.exactP.p, '')] : null]) : null].filter(Boolean);
    return { data, test };
  }

  /* All the details of McNemar's exact test and Cochran's Q: the counts, the test and the estimates; the units analysed are counted, not their answers */
  function sameDetails(p, kit) {
    const { el, tr, trn, kv, PL } = kit, s = PL().subj(p.plan.answers), x = Object.assign(facts(p, kit), { one: s.one }), { pr } = x, t = pr.pairsTable;
    const data = [el('h3', { text: tr('Counts') }), countsTable(x, kit, true), elTable(sameTable(x, tr, R.P.cell), kit)];
    const test = [el('h3', { text: tr('Test') }),
      kv([[tr('Test'), x.T === 'mcnemar' ? tr("McNemar's exact test, two-sided") : tr("Cochran's Q test")],
        [tr('Statistic'), x.T === 'mcnemar' ? tr('{n} with different answers', { n: t.yesOnlyGroup1 + t.yesOnlyGroup2 }) : `Q(${pr.test.df}) = ${N(pr.test.value, 2)}`],
        [tr('P value'), R.P.text(pr.test.p, pr.test.shown, pr.test.belowFloor)],
        [tr('Significance level'), String(pr.test.alpha)],
        x.T === 'cochranq' ? [tr('Each pair'), tr("McNemar's exact test, Holm-adjusted; Newcombe interval for paired shares")] : null]),
      x.T === 'mcnemar' ? el('h3', { text: tr('Estimate') }) : null, x.T === 'mcnemar' ? kv(sameEstimates(x, tr, true)) : null].filter(Boolean);
    return { data, test, analysed: trn(x.n, '1 {one}', '{n} {many}', { one: s.one, many: s.many }) };
  }

    const planCount = (id, { alpha }, tr) => ({ level: tr('Significance level {a}, one test of the counts', { a: alpha }), comparisons: tr('One test of the counts') });
R.register({ id: 'counts', tests: TESTS, names: NAMES, fits, runs, view, details, plans, planWords, planCompares, planCount, plannedAs, perUnit, screen, reportDoc });
})(typeof window !== 'undefined' ? window : globalThis);
