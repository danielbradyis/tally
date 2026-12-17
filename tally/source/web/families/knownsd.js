// The one-sample z-test with a known SD (job stats-g2-s2, 10 Dec 2026; row 2.14 of docs/STATS-PROGRESS.md): one column of values held against a
// reference value when the true SD is known in advance (engine basictests zTest, front door z_one_sample: z, P, the mean with its 95% interval).
// The reference value and the known SD are typed on the "You chose" page (screen more) and kept on the plan's choice as zValue and knownSd; the
// plan's own fixed value is the reference value until one is typed. The hand-over (handover.js DOORS zknown, k 1) gives { name, values }, one value
// per unit. Numbers come only from the engine. The report is the family's own (reportDoc, families/registry.js). MIT License, Copyright (c) 2026 Daniel Brady.
(function (root) {
  'use strict';
  const R = root.TallyResultFamilies || (typeof module === 'object' && module.exports && typeof require === 'function' ? require('./registry.js') : null);
  if (!R) return;
  const TESTS = { zknown: { input: { kind: 'one' }, extra: [], report: true } };
  const NAMES = { zknown: 'One-sample z-test with a known SD' };
  const NB = ' ';
  const fin = v => typeof v === 'number' && Number.isFinite(v);
  const eqP = p => R.P.eq(p, '', false);
  const NUMERIC = /^\s*[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?\s*$/;

  /* ---------------- the engine ---------------- */
  async function runs(A, id, input, options, unit, call) {
    const o = options || {};
    /* the engine's door is z_one_sample; the run is kept under the test's own id, so the page and the plan find this family */
    const primary = Object.assign(await call(A, 'z_one_sample', input.values.slice(), { sigma: o.knownSd, mu: o.value }), { test: id });
    return { primary, robustness: [], power: { test: 'power', result: null, reason: 'not_run_for_one_sample_tests' }, means: [] };
  }
  const fits = (id, input) => (!input || typeof input !== 'object' || Array.isArray(input) || !Array.isArray(input.values) ? 'test_not_in_adapter' : null);
  const input = b => ({ groups: [b.input], missing: b.missing || [{ name: b.input.name, count: 0 }] });
  const plans = c => (!c.summary || c.summary === 'mean') && !c.start && !(Array.isArray(c.blocks) ? c.blocks.length : c.blocks) && !c.sexWithin && !c.reps && !c.period && !c.mixed && !c.family && !c.inTurn && !c.log;
  /* chosen from the list, never by the questions: the choice's own name passes plan.js's name check (as families/checks.js) */
  const named = (id, c) => [String((c && c.name) || '')];
  const nameOf = (id, tr) => (NAMES[id] ? tr(NAMES[id]) : '');
  const planWords = (id, o, tr) => tr('One-sample z-test with a known SD against the reference value, two-sided');
  const planCompares = () => ({ control: '', pairs: 1 });
  const planCount = (id, { alpha }, tr) => ({ level: tr('Significance level {a}, one test', { a: alpha }), comparisons: tr('One test') });
  const perUnit = () => 1;
  /* the two numbers typed on the "You chose" page: without them that page shows its form, not a refusal */
  const asks = code => code === 'no_known_sd' || code === 'no_fixed_value';
  /* the engine's own record against the plan: two-sided at the plan's level */
  const plannedAs = (an, pr) => !!pr && pr.ok === true && pr.test === 'z_one_sample' && pr.alternative === 'two-sided' && Math.abs(pr.level - (1 - ((an && an.alpha) || 0.05))) < 1e-9;

  /* ---------------- the datasheet: one measurement column (as families/onesample.js reads it) ---------------- */
  const norm = v => String(v).normalize('NFC').trim().replace(/\s+/g, ' ');
  const typed = ch => ({ value: ch && fin(ch.zValue) ? ch.zValue : ch && fin(ch.fixed) ? ch.fixed : null, sd: ch && fin(ch.knownSd) && ch.knownSd > 0 ? ch.knownSd : null });
  function gather({ t, X, a, labels }, { tr, PL, root: W }) {
    const cols = t.cols.map(c => ({ name: c.name, cells: c.cells.slice(0, t.rows) })), named0 = String(a.measure || '').trim();
    let w = W.TallyHandover.find({ cols, labels, options: named0 ? { measure: named0 } : {} });
    if (!w.ok && w.reason === 'measure_not_found') w = W.TallyHandover.find({ cols, labels, options: {} });
    if (!w.ok) return { reason: tr('Mark a measurement column in the datasheet.') };
    const y = w.measure, id = w.id, cell = (j, r) => String(t.cols[j].cells[r] == null ? '' : t.cols[j].cells[r]).trim(), rows = [];
    for (let r = 0; r < t.rows; r++) {
      const v = cell(y, r), mk0 = X.mark(t, r, y) || (id >= 0 ? X.mark(t, r, id) : null);
      if (!v && !mk0 && !(id >= 0 && cell(id, r))) continue;
      const lab = (labels.sheet.left || []).find(q => q.row === r && (q.col === undefined || q.col === y || (id >= 0 && q.col === id)));
      const mk = mk0 || (lab ? { kind: 'out', text: lab.text || '' } : null);
      rows.push({ row: r, id: id >= 0 ? cell(id, r) : String(r + 1), group: '', value: v, holder: '', mark: mk && (mk.kind === 'out' || mk.kind === 'died') ? mk : null });
    }
    const head = X.header(t, y), q = typed(a.flow && a.flow.choice);
    return { sheet: { cols, labels }, rows, order: [norm(t.cols[y].name)], measure: head[0], unit: head[3], unitShort: PL().unitShort(head[3]), groupCol: '', measureCol: t.cols[y].name,
      decimals: R.places(X, t, y), others: [], holder: '', fixed: q.value, knownSd: q.sd };
  }
  /* the pages before the run: the data, the two numbers typed here, and the conditions */
  function screen(d, an, { tr, trn, PL, el }) {
    const live = d.rows.filter(r => !r.mark && r.value !== ''), out = d.rows.filter(r => r.mark).length, ids = live.map(r => r.id), s = PL().subj({});
    const u = d.unitShort ? ' (' + d.unitShort + ')' : '';
    /* save (result.js) keeps the number on the plan's choice and draws the page again; an empty box, text or an SD of 0 or below is kept as none.
       A box still empty is marked, with its sentence beside it (aria-invalid, aria-describedby, role alert); each box on its own line */
    const box = (save, label, key, val, min, missing) => el('p', {}, el('label', {}, el('span', { text: label }), ' ',
        el('input', { type: 'number', step: 'any', ...(min ? { min: '0' } : {}), value: fin(val) ? String(val) : '', 'aria-label': label, 'data-field': key,
          ...(missing ? { 'aria-invalid': 'true', 'aria-describedby': 'zk-' + key } : {}),
          onchange: e => { const t = e.currentTarget.value, v = Number(t); save({ [key]: t !== '' && Number.isFinite(v) && (!min || v > 0) ? v : null }); } })),
      missing ? [' ', el('span', { class: 'qerr', role: 'alert', id: 'zk-' + key, text: missing })] : null);
    const more = save => el('div', { 'data-zknown': '1' }, box(save, tr('Reference value{u}', { u }), 'zValue', d.fixed, false, fin(d.fixed) ? '' : tr('Enter the reference value.')),
      box(save, tr('Known SD{u}', { u }), 'knownSd', d.knownSd, true, fin(d.knownSd) ? '' : tr('Enter the known SD, above zero.')));
    return { card: nameOf('zknown', tr), title: nameOf('zknown', tr), heads: [tr('Column'), tr('Values'), tr('Left out')],
      cells: [d.measureCol, String(live.length), out ? trn(out, '1 left out', '{n} left out') : tr('None')], more,
      checks: [[new Set(ids).size === ids.length, tr('One value per {one}', { one: s.one })], [live.length >= 1, tr('At least one value')], [live.every(r => NUMERIC.test(r.value)), tr('Numeric values')],
        [fin(d.fixed), tr('Reference value entered')], [fin(d.knownSd), tr('Known SD entered')]] };
  }

  /* ---------------- the facts of a result ---------------- */
  function read(p, kit) {
    const Rs = p.result, D = Rs.data, pr = Rs.primary.result;
    return facts(D, pr, D.unitShort, (Rs.planned && Rs.planned.alpha) || 0.05, D.groups || [], kit.PL().subj(p.plan.answers));
  }
  function facts(D, pr, u, alpha, groups, s) {
    return { D, pr, u, ut: u ? (u === '%' ? '%' : NB + u) : '', alpha, g: groups, s, n: pr.n, dd: Math.min(R.decimalsCap(D), Math.max(1, D.decimals || 0)) };
  }
  /* what the engine reports beside the result (lesson c of job stats-g2-s1: every warning reaches the Result page and the Report) */
  const WARN = { sigma_equals_sample_sd_use_t_test: 'The known SD equals the SD of these values, so it was probably worked out from them; the one-sample t-test is then the right test.' };
  const warnLines = (pr, tr) => ((pr && pr.warnings) || []).filter(w => typeof w === 'string' && WARN[w]).map(w => tr(WARN[w]));

  /* ---------------- the words, one sentence for the page and the report ---------------- */
  function wordsOf(x, tr, f, P) {
    const { pr, ut, alpha, dd } = x, m = R.lowName(x.D.measure), sg = pr.p < alpha;
    const v = { m, ref: f(pr.mu, dd) + ut, mean: f(pr.mean, dd), lo: f(pr.ci[0], dd), hi: f(pr.ci[1], dd), ut, sd: f(pr.sigma, dd) + ut, z: f(pr.statistic, 2), pp: P(pr.p) };
    const lead = sg && pr.mean > pr.mu ? tr('The mean of {m} was higher than the reference value of {ref}', v) : sg && pr.mean < pr.mu ? tr('The mean of {m} was lower than the reference value of {ref}', v)
      : tr('The mean of {m} did not differ significantly from the reference value of {ref}', v);
    return { lead, sci: tr('(mean {mean}{ut}, 95% CI {lo} to {hi}{ut}; known SD {sd}; z = {z}, {pp})', v) };
  }
  const sentence = w => R.sciLine(w.lead, w.sci);
  function tableOf(x, tr, f) {
    const un = x.u ? ' (' + x.u + ')' : '', g = x.g[0] || { name: x.D.measure };
    return { head: [tr('Column'), 'n', tr('Mean{u}', { u: un }), tr('Known SD{u}', { u: un })], rows: [[g.name, String(x.pr.n), f(x.pr.mean, x.dd), f(x.pr.sigma, x.dd)]] };
  }
  const tableEl = (el, t) => el('table', { class: 'rtab' }, el('thead', {}, el('tr', {}, t.head.map(h => el('th', { text: h })))), el('tbody', {}, t.rows.map(r => el('tr', {}, r.map((c, i) => el(i ? 'td' : 'th', { text: c }))))));

  /* ---------------- the figure: every value ---------------- */
  const capOf = (x, tr) => tr('{y} of each {one} (n = {n} {many}). Each dot is one {one}.', { y: x.D.measure + (x.D.unitShort ? ' (' + x.D.unitShort + ')' : ''), one: x.s.one, many: x.s.many, n: x.n });
  const chartTheme = (kit, light) => { const C = kit.root.Charts, dark = !light && !!(kit.root.document && kit.root.document.documentElement.dataset.theme === 'dark'); return { C, th: C ? C.THEMES[dark ? 'dark' : 'light'] : null }; };
  function figureOf(x, tr, C, th, w, h) {
    if (!C) return { error: tr('The figure code is not in this page.') };
    const r = C.dotPlot(x.g.map(g => ({ name: '', values: g.values })), th, w, h, { yTitle: x.D.measure + (x.D.unitShort ? ' (' + x.D.unitShort + ')' : ''), unit: x.D.unitShort || '', label: tr('Every value') });
    return { svg: r.svg, caption: capOf(x, tr) };
  }
  function figure(x, kit) {
    const { el, tr } = kit, { C, th } = chartTheme(kit), r = figureOf(x, tr, C, th, 300, 300);
    if (r.error) return el('div', { class: 'rfig' }, el('p', { class: 'later-note', text: r.error }));
    return el('figure', { class: 'rfig' }, el('div', { class: 'svgbox', svg: r.svg }), el('figcaption', {}, el('b', { text: tr('Figure 1.') + ' ' }), r.caption), kit.editLink());
  }

  /* ---------------- the Result page ---------------- */
  const minus = kit => (v, d) => kit.f(v, d).replace('-', '−');
  function view(p, kit) {
    const { el, tr } = kit, f = minus(kit), x = read(p, kit), ck = warnLines(x.pr, tr);
    return { words: [R.P.main(sentence(wordsOf(x, tr, f, eqP)))], table: el('div', {}, tableEl(el, tableOf(x, tr, f)), ck.length ? el('h3', { class: 'ckh', text: tr('Checks') }) : null, ck.length ? el('ul', { class: 'chk' }, ck.map(t => el('li', { text: t }))) : null), figure: figure(x, kit) };
  }
  function details(p, kit) {
    const { el, tr, kv } = kit, f = minus(kit), x = read(p, kit), { pr, dd, ut } = x;
    const rows = [[tr('Test'), tr('One-sample z-test with a known SD, two-sided')], [tr('Reference value'), f(pr.mu, dd) + ut], [tr('Known SD'), f(pr.sigma, dd) + ut], [tr('Statistic'), 'z = ' + f(pr.statistic, 3)],
      [tr('P value'), R.P.text(pr.p, '', false)], [tr('Significance level'), String(x.alpha)]];
    const est = [[tr('Mean') + (x.u ? ' (' + x.u + ')' : ''), f(pr.mean, dd) + ', 95% CI ' + f(pr.ci[0], dd) + ' ' + tr('to') + ' ' + f(pr.ci[1], dd)], [tr('Standard error'), f(pr.se, dd + 1)]];
    return { data: [el('h3', { text: tr('Descriptives') }), tableEl(el, tableOf(x, tr, f))], test: [el('h3', { text: tr('Test') }), kv(rows), el('h3', { text: tr('Estimate') }), kv(est)] };
  }

  /* ---------------- the report (families/registry.js reportDoc) ---------------- */
  const italicP = s => String(s).split(/(\bP)(?=[\s ][=<>])/).map((t, i) => (i % 2 ? { text: t, italic: true } : t)).filter(t => t !== '');
  function ofReport(c, kit) {
    const m = c.measures[0], r = kit.R(c, m), pr = r.primary.result, groups = r.input.groups;
    const x = facts({ measure: m.name, unitShort: m.unit || '', decimals: m.decimals, groups }, pr, m.unit || '', c.alpha || 0.05, groups, { one: c.one, many: c.many });
    x.dd = Math.min(3, Math.max(1, kit.dp(m))); x.m = m; x.left = r.unit && fin(r.unit.leftMissing) ? r.unit.leftMissing : 0;
    return x;
  }
  const fix = kit => (v, d) => kit.fixed(v, d);
  const reportDoc = {
    results(c, kit) {
      const { tr } = kit, x = ofReport(c, kit), f = fix(kit), t = tableOf(x, tr, f);
      const body = [sentence(wordsOf(x, tr, f, p => R.P.eq(p, '', false))), ...warnLines(x.pr, tr), x.left ? tr('{k} {many} were left out because a value was missing.', { k: x.left, many: c.many }) : ''].filter(Boolean).join(' ');
      return { tables: [{ columns: t.head, rows: t.rows }], paragraphs: [italicP(R.P.main(body)), tr('How the test was chosen, the checks and the methods are in the supplementary information.')], screenOnly: [1] };
    },
    methodsFirst(c, kit) {
      const { rich, fixed } = kit, x = ofReport(c, kit), pl = c.plan, n = x.n + x.left;
      const v = { n, who: c.who, latin: pl.latin ? kit.I(pl.latin) : '', ids: c.data.ids || '', m: x.m.name, ref: fixed(x.pr.mu, x.dd) + x.ut, sd: fixed(x.pr.sigma, x.dd) + x.ut };
      const who = pl.latin && v.ids ? '{n} {who} ({latin}; {ids}) ' : pl.latin ? '{n} {who} ({latin}) ' : v.ids ? '{n} {who} ({ids}) ' : '{n} {who} ';
      return rich(who + 'were studied. {m} was measured on each and held against the reference value of {ref}, with a known SD of {sd}.', v);
    },
    usedSentence(c, kit) {
      const { tr } = kit, x = ofReport(c, kit);
      return x.left ? tr('{used} of {all} {many} had a value and were used; the others are described in the supplementary information.', { used: x.n, all: x.n + x.left, many: c.many }) : tr('All {n} {many} had a value and were used.', { n: x.n, many: c.many });
    },
    figure(c, kit) { return { label: kit.tr('Figure 1.'), caption: capOf(ofReport(c, kit), kit.tr) }; },
    methodName(c, { tr }) { return nameOf(c.test, tr); },
    testRow(c, { tr }) { return tr('One-sample z-test, two-sided, with the SD known in advance rather than worked out from these values. It assumes the mean of the values is normally distributed'); },
    checkRows(c, kit) {
      const { tr, row } = kit, wl = warnLines(ofReport(c, kit).pr, tr);
      const ind = row(tr('Independence'), c.alone ? tr('Each {one} was {kept} alone. No averaging was needed; the {one} is the unit', { one: c.one, kept: c.kept })
        : tr('Not known: how the {many} were housed was not entered. The analysis treats each {one} as one independent value; if they shared a container, the container should be the unit', { many: c.many, one: c.one }));
      return [ind, row(tr('Shape of the data'), tr('The mean is close to normally distributed when the values are, and for other shapes once there are many values')), row(tr('Known SD'), wl.length ? wl.join(' ') : c.sealed && c.sealed.dataEntered === 0 ? tr('Given before the data, not worked out from them') : tr('Typed in, not worked out from these values'))];   /* before the data only when a sealed plan says so (16 Dec 2026) */
    },
    effectRows(c, kit) {
      const { tr, row } = kit, x = ofReport(c, kit), f = fix(kit), { pr, dd, ut } = x;
      return [row(tr('Mean'), `${f(pr.mean, dd)}${ut}, 95% CI ${f(pr.ci[0], dd)} ${tr('to')} ${f(pr.ci[1], dd)}${ut}; ${tr('reference value {r}', { r: f(pr.mu, dd) + ut })}`)];
    },
    draw(inp, pageW, kit) {
      const { tr } = kit, m = inp.plan.measures[0], r = m && inp.results[m.key], pr = r && r.primary && r.primary.result;
      if (!pr || !pr.ok) return { ok: false, none: true, reason: tr('no figure is drawn for this test') };
      const x = facts({ measure: m.name, unitShort: m.unit || '', decimals: 2, groups: r.input.groups }, pr, m.unit || '', 0.05, r.input.groups, { one: (inp.plan.unit || {}).one || '', many: (inp.plan.unit || {}).many || '' });
      const { C, th } = chartTheme(kit, true), w = Math.min(pageW, 80), h = Math.round(w * 10) / 10, fg = figureOf(x, tr, C, th, 300, 300);
      if (fg.error) return { ok: false, none: true, reason: tr('no figure is drawn for this test') };
      return { ok: true, svg: fg.svg.replace('<svg viewBox', `<svg width="${w}mm" height="${h}mm" viewBox`), page: { w, h } };
    },
  };

  R.register({ id: 'knownsd', tests: TESTS, names: NAMES, fits, runs, view, details, input, plans, named, planWords, planCompares, planCount, plannedAs, perUnit, asks, gather, screen, reportDoc });
})(typeof window !== 'undefined' ? window : globalThis);
