// Tests from summary statistics (job stats-g2-s2, 10 Dec 2026; row 2.16 of docs/STATS-PROGRESS.md): each group's mean, SD and n, typed on the
// "You chose" page (screen more), as printed in a paper, in place of the values. One group: the one-sample t-test against a reference value; two:
// Welch's t-test; three or more: Welch's ANOVA with Welch pairs, Holm (engine/results/summary.mjs summaryonesample, summarywelch, summarywelchanova).
// The numbers are kept on the plan's choice (summaryRows, summaryUnits, summaryValue) and checked by the hand-over (handover.js summaryCheck, the one
// rule for the page and the report); a refusal is a sentence under the form. Numbers come only from the engine. No figure: there are no values to
// draw. The report is the family's own (reportDoc, families/registry.js). MIT License, Copyright (c) 2026 Daniel Brady.
(function (root) {
  'use strict';
  const R = root.TallyResultFamilies || (typeof module === 'object' && module.exports && typeof require === 'function' ? require('./registry.js') : null);
  if (!R) return;
  /* input kind 'one': the registry's kinds are fixed; the numbers come from the form, not the sheet, and the hand-over (handover.js summaryRun) and the
     report (report-page.js summaryInputs) read them by the test's id */
  const TESTS = { fromsummary: { input: { kind: 'one' }, extra: [], report: true } };
  const NAMES = { fromsummary: 'Tests from summary statistics' };
  const fin = v => typeof v === 'number' && Number.isFinite(v);
  const eqP = p => R.P.eq(p, '', false);
  const isRec = v => v !== null && typeof v === 'object' && !Array.isArray(v);
  const blankRow = r => !isRec(r) || ((r.name == null || String(r.name).trim() === '') && r.mean == null && r.sd == null && r.n == null);
  const ENGINE = k => (k === 1 ? 'summaryonesample' : k === 2 ? 'summarywelch' : 'summarywelchanova');
  /* the test that ran, by the number of groups, in words for the details, the Methods and the report */
  const KIND_NAMES = { summaryonesample: 'One-sample t-test from summary statistics', summarywelch: "Welch's t-test from summary statistics", summarywelchanova: "Welch's ANOVA from summary statistics" };

  /* ---------------- the engine ---------------- */
  async function runs(A, id, input, options, unit, call) {
    const g = input.groups.map(x => ({ name: x.name, mean: x.mean, sd: x.sd, n: x.n }));
    /* the engine's door is named by the number of groups; the run is kept under the test's own id, so the page and the plan find this family */
    const primary = Object.assign(await call(A, ENGINE(g.length), g, options), { test: id });
    return { primary, robustness: [], power: null, means: [] };
  }
  const fits = (id, input) => (!isRec(input) || !Array.isArray(input.groups) || !input.groups.length ? 'test_not_in_adapter' : null);
  /* what the adapter's result keeps: the groups by name (no values: none were given) */
  const input = b => ({ groups: b.input.groups.map(g => ({ name: g.name, values: [] })), missing: b.input.groups.map(g => ({ name: g.name, count: 0 })) });
  const plans = c => !c.slope && !c.start && !(Array.isArray(c.blocks) ? c.blocks.length : c.blocks) && !c.sexWithin && !c.log && !c.reps && !c.period && !c.mixed && !c.family;
  const named = (id, c) => [String((c && c.name) || '')];
  const nameOf = (id, tr) => (NAMES[id] ? tr(NAMES[id]) : '');
  const planWords = (id, o, tr) => nameOf(id, tr);
  const planCompares = () => ({ control: '', pairs: 1 });
  const planCount = (id, { alpha }, tr) => ({ level: tr('Significance level {a}, one test', { a: alpha }), comparisons: tr('One test') });
  /* the numbers typed on the "You chose" page (handover.js summaryCheck): without them, or with one wrong, that page shows its form and the sentence */
  const ASKS = new Set(['no_summary_numbers', 'n_not_stated_as_independent_units', 'summary_name_missing', 'summary_names_repeat', 'summary_mean_missing', 'summary_sd_missing', 'negative_sd', 'n_not_whole_number', 'summary_n_below_2', 'no_fixed_value']);
  const asks = code => ASKS.has(code);
  /* the engine's own record against the plan: from summary numbers, at the plan's level */
  const plannedAs = (an, pr) => !!pr && pr.ok === true && pr.source === 'summary_numbers' && !!pr.test && pr.test.alpha === ((an && an.alpha) || 0.05);

  /* ---------------- the numbers typed, as the page's data record ---------------- */
  const rowsOf = ch => (ch && Array.isArray(ch.summaryRows) ? ch.summaryRows.filter(r => !blankRow(r)) : []);
  const places = v => { const s = String(v); return /e/i.test(s) ? 3 : (s.split('.')[1] || '').length; };
  function gather({ t, a, labels }, { tr }) {
    const ch = a.flow && a.flow.choice, rs = rowsOf(ch), cols = t.cols.map(c => ({ name: c.name, cells: c.cells.slice(0, t.rows) }));
    const rows = rs.map((r, i) => ({ row: i, id: String(r.name == null ? '' : r.name).trim() || String(i + 1), group: String(r.name == null ? '' : r.name).trim(), value: [r.mean, r.sd, r.n].map(v => (v == null ? '' : String(v))).join(' | '), holder: '', mark: null }));
    const dec = Math.min(3, Math.max(1, ...rs.flatMap(r => [r.mean, r.sd]).filter(fin).map(places)));
    return { sheet: { cols, labels }, rows, order: rows.map(r => r.group), measure: String(a.measure || '').trim() || tr('Measurement'), unit: '', unitShort: '', groupCol: '', measureCol: '',
      decimals: dec, others: [], holder: '', summary: { rows: rs, raw: ch && Array.isArray(ch.summaryRows) ? ch.summaryRows.filter(isRec) : [], units: !!(ch && ch.summaryUnits === true), value: ch && fin(ch.summaryValue) ? ch.summaryValue : null } };
  }
  /* the form: one line per group (name, mean, SD, n), the yes that each n counts independent units, the reference value for one group; under it the
     hand-over's verdict in a sentence. save (result.js) keeps the fields on the plan's choice and draws the page again */
  function screen(d, an, kit) {
    const { tr, el, root: W } = kit, S = d.summary || { rows: [], units: false, value: null };
    /* every line typed, blank ones too, so a half-filled form keeps its lines; two blank lines to start */
    const raw = S.raw || S.rows, shown = raw.length ? raw.map(r => Object.assign({}, r)) : [{ name: '', mean: null, sd: null, n: null }, { name: '', mean: null, sd: null, n: null }];
    const choice = { summaryRows: S.rows, summaryUnits: S.units, summaryValue: S.value };
    const bad = W.TallyHandover && W.TallyHandover.summaryCheck ? W.TallyHandover.summaryCheck(choice) : null;
    const why = bad && W.TallyEngineAdapter ? W.TallyEngineAdapter.stopWords(Object.assign({ ok: false }, bad), tr, kit.PL().subj({})) : '';
    /* a box left empty, or text the browser could not read as a number, is kept as none, and the hand-over says which is missing */
    const num = t => { if (String(t).trim() === '') return null; const v = Number(t); return Number.isFinite(v) ? v : null; };
    /* the box the hand-over's first problem is about (handover.js summaryCheck: detail.row, or detail.group by its name), so the sentence is tied to it */
    const rowOf = g => { const at = shown.map((r, i) => (String(r.name == null ? '' : r.name).trim() === g ? i : -1)).filter(i => i >= 0); return bad && bad.reason === 'summary_names_repeat' ? at[at.length - 1] : at[0]; };
    const FIELD = { summary_name_missing: 'name', summary_names_repeat: 'name', summary_mean_missing: 'mean', summary_sd_missing: 'sd', negative_sd: 'sd', n_not_whole_number: 'n', summary_n_below_2: 'n' };
    const badAt = !bad ? null : FIELD[bad.reason] ? { row: bad.reason === 'summary_name_missing' ? (Number(bad.detail && bad.detail.row) || 1) - 1 : rowOf(String((bad.detail || {}).group)), key: FIELD[bad.reason] }
      : bad.reason === 'n_not_stated_as_independent_units' ? { key: 'units' } : bad.reason === 'no_fixed_value' ? { key: 'value' } : null;
    const WHY = 'sum-why', flag = on => (on && why ? { 'aria-invalid': 'true', 'aria-describedby': WHY } : {});
    const HEADS = [tr('Group'), tr('Mean'), tr('SD (not SEM)'), 'n'];
    const more = save => {
      const put = rows => save({ summaryRows: rows });
      const cell = (i, key, type) => el('td', {}, el('input', { type, step: 'any', ...(type === 'number' && key !== 'mean' ? { min: '0' } : {}), value: shown[i][key] == null ? '' : String(shown[i][key]),
        'aria-label': tr('{what}, row {r}', { what: HEADS[['name', 'mean', 'sd', 'n'].indexOf(key)], r: i + 1 }), 'data-field': key, 'data-row': String(i), ...flag(!!badAt && badAt.row === i && badAt.key === key),
        onchange: e => { const rows = shown.map(r => Object.assign({}, r)), t = e.currentTarget.value; rows[i][key] = key === 'name' ? t.trim() : num(t); put(rows); } }));
      /* one table for the headings and the boxes: plain cells, so each heading starts where its boxes start */
      return el('div', { 'data-summary': '1' },
        el('table', { class: 'sumform' }, el('tbody', {}, el('tr', {}, HEADS.map((h, j) => el('td', { 'data-head': String(j) }, el('b', { text: h }))).concat([el('td', {})])),
          ...shown.map((r, i) => el('tr', {}, cell(i, 'name', 'text'), cell(i, 'mean', 'number'), cell(i, 'sd', 'number'), cell(i, 'n', 'number'),
            el('td', {}, el('button', { type: 'button', class: 'lnk', 'data-remove': String(i), text: tr('Remove'), onclick: () => put(shown.filter((_, j) => j !== i)) })))))),
        el('p', {}, el('button', { type: 'button', class: 'lnk', 'data-add': '1', text: tr('Add a group'), onclick: () => put(shown.concat([{ name: tr('Group {n}', { n: shown.length + 1 }), mean: null, sd: null, n: null }])) })),
        el('p', {}, el('label', {}, el('input', { type: 'checkbox', 'data-field': 'units', checked: S.units ? true : null, ...flag(!!badAt && badAt.key === 'units'), onchange: e => save({ summaryUnits: e.currentTarget.checked }) }), ' ',
          el('span', { text: tr('Each n counts independent units, not repeated readings of the same ones') }))),
        S.rows.length === 1 ? el('p', {}, el('label', {}, el('span', { text: tr('Reference value') }), ' ', el('input', { type: 'number', step: 'any', 'data-field': 'value', value: fin(S.value) ? String(S.value) : '', ...flag(!!badAt && badAt.key === 'value'),
          onchange: e => save({ summaryValue: num(e.currentTarget.value) }) }))) : null,
        why ? el('p', { class: 'qerr', role: 'alert', id: WHY, 'data-summary-why': '1', text: why }) : null);
    };
    const k = S.rows.length;
    return { card: nameOf('fromsummary', tr), title: nameOf('fromsummary', tr), heads: [tr('Groups'), 'n'], cells: [String(k), String(S.rows.reduce((a, r) => a + (Number.isInteger(r.n) ? r.n : 0), 0))], more,
      checks: [[!bad, bad ? tr('Summary numbers not complete') : k === 1 ? tr('One group and a reference value') : tr('{k} groups', { k })]] };
  }

  /* ---------------- the facts of a result ---------------- */
  function read(p) {
    const Rs = p.result, D = Rs.data, pr = Rs.primary.result;
    return facts(D, pr, (Rs.planned && Rs.planned.alpha) || 0.05);
  }
  const facts = (D, pr, alpha) => ({ D, pr, alpha, an: pr.analysis, names: (pr.groups || []).map(g => g.name), dd: Math.min(3, Math.max(1, D.decimals || 0)) });
  /* the engine's notes and warnings (lesson c of job stats-g2-s1): every one in a sentence on the Result page and in the Report */
  const NOTE = {
    assumptions_not_checkable_from_summaries: 'The shape of the values and any outliers cannot be checked from summaries.',
    rounded_summaries_limit_precision: 'Means and SDs rounded for print move t and P a little, typically in the third figure.',
    n_taken_as_number_of_independent_units: 'Each n was taken as the number of independent units, as you confirmed.',
    spread_given_as_sem_converted_to_sd: 'The spreads were given as standard errors and turned into SDs (SD = SE × √n).',
  };
  const noteLines = (pr, tr) => [...(pr.notes || []), ...(pr.warnings || [])].filter(c => typeof c === 'string' && NOTE[c]).map(c => tr(NOTE[c]));

  /* ---------------- the words, one sentence for the page and the report ---------------- */
  function wordsOf(x, tr, f, P) {
    const { pr, alpha, dd, names } = x, m = R.lowName(x.D.measure), t = pr.test;
    if (x.an === 'summaryonesample') {
      const e = pr.effect, sg = t.p < alpha, v = { m, ref: f(e.fixedValue, dd), d: f(e.estimate, dd), lo: f(e.ci[0], dd), hi: f(e.ci[1], dd), df: String(t.df), t: f(t.value, 2), pp: P(t.p) };
      const lead = sg && e.estimate > 0 ? tr('The mean of {m} was higher than the reference value of {ref}', v) : sg && e.estimate < 0 ? tr('The mean of {m} was lower than the reference value of {ref}', v) : tr('The mean of {m} did not differ significantly from the reference value of {ref}', v);
      return { lead, sci: tr('(mean difference from {ref}: {d}, 95% CI {lo} to {hi}; t({df}) = {t}, {pp})', v) };
    }
    if (x.an === 'summarywelch') {
      const e = pr.effect, sg = t.p < alpha, v = { m, a: names[0], b: names[1], d: f(e.estimate, dd), lo: f(e.ci[0], dd), hi: f(e.ci[1], dd), df: f(t.df, 2), t: f(t.value, 2), pp: P(t.p) };
      const lead = sg && e.estimate > 0 ? tr('The mean of {m} was higher in {b} than in {a}', v) : sg && e.estimate < 0 ? tr('The mean of {m} was lower in {b} than in {a}', v) : tr('The mean of {m} did not differ significantly between {a} and {b}', v);
      return { lead, sci: tr('(mean difference, {b} minus {a}: {d}, 95% CI {lo} to {hi}; t({df}) = {t}, {pp})', v) };
    }
    const sg = t.p < alpha, v = { m, d1: f(t.df[0], 0), d2: f(t.df[1], 2), F: f(t.value, 2), pp: P(t.p) };
    const pairs = ((pr.effect && pr.effect.pairs) || []).map(q => tr('{b} minus {a}: {d}, 95% CI {lo} to {hi}, Holm-adjusted {pp}', { a: names[q.of[1]], b: names[q.of[0]], d: f(q.estimate, dd), lo: f(q.ci[0], dd), hi: f(q.ci[1], dd), pp: P(q.pHolm) }));
    return { lead: sg ? tr('The mean of {m} differed among the groups', v) : tr('The mean of {m} did not differ significantly among the groups', v), sci: tr("(Welch's ANOVA, F({d1}, {d2}) = {F}, {pp})", v), after: pairs.length ? tr('Mean differences between pairs of groups: {list}.', { list: pairs.join('; ') }) : '' };
  }
  const sentence = w => R.sciLine(w.lead, w.sci) + (w.after ? ' ' + w.after : '');
  const tableOf = (x, tr, f) => ({ head: [tr('Group'), 'n', tr('Mean'), tr('SD')], rows: (x.pr.groups || []).map(g => [g.name, String(g.n), f(g.mean, x.dd), f(g.sd, x.dd)]) });
  const tableEl = (el, t) => el('table', { class: 'rtab' }, el('thead', {}, el('tr', {}, t.head.map(h => el('th', { text: h })))), el('tbody', {}, t.rows.map(r => el('tr', {}, r.map((c, i) => el(i ? 'td' : 'th', { text: c }))))));

  /* ---------------- the Result page ---------------- */
  const minus = kit => (v, d) => kit.f(v, d).replace('-', '−');
  function view(p, kit) {
    const { el, tr } = kit, f = minus(kit), x = read(p), ck = noteLines(x.pr, tr);
    return { words: [R.P.main(sentence(wordsOf(x, tr, f, eqP)))], table: el('div', {}, tableEl(el, tableOf(x, tr, f)), ck.length ? el('h3', { class: 'ckh', text: tr('Checks') }) : null, ck.length ? el('ul', { class: 'chk' }, ck.map(t => el('li', { text: t }))) : null), figure: null };
  }
  function details(p, kit) {
    const { el, tr, kv } = kit, f = minus(kit), x = read(p), { pr, dd, names } = x, t = pr.test, P = R.P.text;
    const stat = x.an === 'summarywelchanova' ? 'F(' + f(t.df[0], 0) + ', ' + f(t.df[1], 2) + ') = ' + f(t.value, 3) : 't(' + (x.an === 'summaryonesample' ? String(t.df) : f(t.df, 2)) + ') = ' + f(t.value, 3);
    const rows = [[tr('Test'), tr(KIND_NAMES[x.an] || NAMES.fromsummary) + ', ' + tr('two-sided')], [tr('Statistic'), stat], [tr('P value'), P(t.p, '', false)], [tr('Significance level'), String(x.alpha)]];
    const est = x.an === 'summarywelchanova' ? ((pr.effect && pr.effect.pairs) || []).map(q => [tr('Mean difference, {b} minus {a}', { a: names[q.of[1]], b: names[q.of[0]] }), f(q.estimate, dd) + ', 95% CI ' + f(q.ci[0], dd) + ' ' + tr('to') + ' ' + f(q.ci[1], dd) + '; Holm ' + eqP(q.pHolm)])
      : [[x.an === 'summaryonesample' ? tr('Mean difference from the reference value') : tr('Mean difference, {b} minus {a}', { a: names[0], b: names[1] }), f(pr.effect.estimate, dd) + ', 95% CI ' + f(pr.effect.ci[0], dd) + ' ' + tr('to') + ' ' + f(pr.effect.ci[1], dd)]];
    /* no values were entered: the groups and the units their n count (result.js detailsGrid: entered, analysed) */
    const units = (pr.groups || []).reduce((a, g) => a + g.n, 0), k = (pr.groups || []).length;
    return { entered: kit.trn(k, '1 group', '{n} groups'), analysed: kit.trn(units, '1 unit, from the summary numbers', '{n} units, from the summary numbers'),
      data: [el('h3', { text: tr('Descriptives') }), tableEl(el, tableOf(x, tr, f))], test: [el('h3', { text: tr('Test') }), kv(rows), el('h3', { text: tr('Estimate') }), kv(est)] };
  }

  /* ---------------- the report (families/registry.js reportDoc) ---------------- */
  const italicP = s => String(s).split(/(\bP)(?=[\s ][=<>])/).map((t, i) => (i % 2 ? { text: t, italic: true } : t)).filter(t => t !== '');
  function ofReport(c, kit) {
    const m = c.measures[0], r = kit.R(c, m), pr = r.primary.result, x = facts({ measure: m.name, decimals: m.decimals }, pr, c.alpha || 0.05);
    x.dd = Math.min(3, Math.max(1, kit.dp(m))); x.m = m;
    return x;
  }
  const fix = kit => (v, d) => kit.fixed(v, d);
  const reportDoc = {
    results(c, kit) {
      const { tr } = kit, x = ofReport(c, kit), f = fix(kit), t = tableOf(x, tr, f), body = [sentence(wordsOf(x, tr, f, p => R.P.eq(p, '', false))), ...noteLines(x.pr, tr)].join(' ');
      return { tables: [{ columns: t.head, rows: t.rows }], paragraphs: [italicP(R.P.main(body)), tr('How the test was chosen, the checks and the methods are in the supplementary information.')], screenOnly: [1] };
    },
    methodsFirst(c, kit) {
      const { rich } = kit, x = ofReport(c, kit), k = x.names.length;
      return k === 1 ? rich('The mean, SD and n of {m} were entered as summary statistics and held against the reference value of {ref}.', { m: x.m.name, ref: kit.fixed(x.pr.effect.fixedValue, x.dd) })
        : rich('The mean, SD and n of {m} in each of {k} groups ({groups}) were entered as summary statistics.', { m: x.m.name, k, groups: x.names.join(', ') });
    },
    usedSentence(c, kit) { const x = ofReport(c, kit); return kit.tr('Each n is the number of independent units; {n} in all.', { n: (x.pr.groups || []).reduce((a, g) => a + g.n, 0) }); },
    figure(c, kit) { return { label: kit.tr('Figure 1.'), caption: kit.tr('No figure: only summary statistics were given.') }; },
    methodName(c, kit) { const x = ofReport(c, kit); return kit.tr(KIND_NAMES[x.an] || NAMES.fromsummary); },
    testRow(c, kit) {
      const { tr } = kit, x = ofReport(c, kit);
      return x.an === 'summaryonesample' ? tr('One-sample t-test from the mean, SD and n, two-sided') : x.an === 'summarywelch' ? tr("Welch's t-test from each group's mean, SD and n, two-sided; it does not assume equal spread")
        : tr("Welch's ANOVA from each group's mean, SD and n, with Welch t-tests of the pairs, Holm-adjusted; it does not assume equal spread");
    },
    checkRows(c, kit) {
      const { tr, row } = kit, x = ofReport(c, kit);
      return [row(tr('Independence'), tr('Each n was stated to count independent units, not repeated readings of the same ones')), row(tr('Shape of the data'), tr(NOTE.assumptions_not_checkable_from_summaries)),
        row(tr('Rounding'), tr(NOTE.rounded_summaries_limit_precision))].concat((x.pr.warnings || []).filter(w => NOTE[w]).map(w => row(tr('Spread'), tr(NOTE[w]))));
    },
    effectRows(c, kit) {
      const { tr, row } = kit, x = ofReport(c, kit), f = fix(kit), { pr, dd, names } = x;
      if (x.an === 'summarywelchanova') return ((pr.effect && pr.effect.pairs) || []).map(q => row(tr('Mean difference, {b} minus {a}', { a: names[q.of[1]], b: names[q.of[0]] }), `${f(q.estimate, dd)}, 95% CI ${f(q.ci[0], dd)} ${tr('to')} ${f(q.ci[1], dd)}; Holm ${R.P.eq(q.pHolm, '', false)}`));
      return [row(x.an === 'summaryonesample' ? tr('Mean difference from the reference value') : tr('Mean difference, {b} minus {a}', { a: names[0], b: names[1] }), `${f(pr.effect.estimate, dd)}, 95% CI ${f(pr.effect.ci[0], dd)} ${tr('to')} ${f(pr.effect.ci[1], dd)}`)];
    },
    draw(inp, pageW, { tr }) { return { ok: false, none: true, reason: tr('no figure is drawn for this test') }; },
  };

  R.register({ id: 'summary', tests: TESTS, names: NAMES, fits, runs, view, details, input, plans, named, planWords, planCompares, planCount, plannedAs, asks, gather, screen, reportDoc });
})(typeof window !== 'undefined' ? window : globalThis);
