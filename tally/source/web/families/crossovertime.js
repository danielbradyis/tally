// The time until an event with each one given every condition in turn (job dead-ends, crossover builder, 5 Dec 2026):
// `crossovertime`, the Cox model stratified by each one, with the condition and the period as terms (Efron ties); the
// likelihood-ratio test of the condition, the hazard ratio of each condition against the first with its profile-likelihood
// interval, Holm across them (engine/results/survival3.mjs, checked against R survival coxph: refs-survival3.json). The
// hand-over (handover.js turnTimes) gives one row per one and period. Figure 1 is the Kaplan-Meier curves of each condition,
// from the engine's own kaplanmeier on the same rows (a description: each one is counted under every condition). Shared
// holders (the holder-robust variance) are not planned here: their chooser name differs, so the plan says the test cannot run.
// The contract: families/registry.js. MIT License, Copyright (c) 2026 Daniel Brady.
(function (root) {
  'use strict';
  const R = root.TallyResultFamilies || (typeof module === 'object' && module.exports && typeof require === 'function' ? require('./registry.js') : null);
  if (!R) return;
  const NB = ' ';
  /* kind 'repeated': each one is read under every condition, so the report counts each one once per condition (report-page.js within) */
  const TESTS = { crossovertime: { input: { kind: 'repeated' }, extra: [], report: true } };
  const NAMES = { crossovertime: 'Cox model stratified by each one, with the condition and the period' };
  const fin = v => typeof v === 'number' && Number.isFinite(v);
  const isRec = v => v !== null && typeof v === 'object' && !Array.isArray(v);
  const num = (v, d) => { if (!fin(v)) return ''; const s = v.toFixed(d); return (/^-0\.?0*$/.test(s) ? s.slice(1) : s).replace('-', '−'); };
  const ratio = v => (!fin(v) ? '' : v !== 0 && Math.abs(v) < 0.1 ? String(Number(v.toPrecision(2))) : num(v, 2));
  const pEq = t => R.P.bound(`P${NB}=${NB}${R.P.text(t.p, t.shown, t.belowFloor)}`);
  const pHolm = q => R.P.bound(`P${NB}=${NB}${R.P.text(q.pHolm, q.pHolmShown, false)}`);
  const pCheck = p => R.P.eq(p).replace(/\u00a0/g, NB);   /* one formatter for the checks: 2 significant figures, < 0.001 alone (wording job, 7 Dec 2026) */
  const colName = s => String(s || '').replace(/\s*\([^)]*\)\s*$/, '').trim();
  const lower1 = s => { const w = String(s).split(/\s/)[0]; return w === w.toUpperCase() && /[A-Z]/.test(w) ? String(s) : String(s).charAt(0).toLowerCase() + String(s).slice(1); };
  const YN = ['yes', 'no', '1', '0', 'true', 'false'];

  /* ---------------- the datasheet: the condition, the time and the event of each row ---------------- */
  const eventCol = labels => ((labels && labels.cols) || []).findIndex(c => c && c.role === 'event');
  function gather({ t, X, labels, groupNames }, { tr, PL, root: W }) {
    const cols = t.cols.map(c => ({ name: c.name, cells: c.cells.slice(0, t.rows) })), need = { reason: tr('Mark a condition column, a time column, a column that says whether the event happened and the date or period of each row.') };
    const w = W.TallyHandover.find({ cols, labels, options: { order: groupNames } }), je = eventCol(labels);
    if (!w.ok || w.group < 0 || w.measure < 0 || je < 0) return need;
    const jg = w.group, jt = w.measure, id = w.id, cell = (j, r) => String(t.cols[j].cells[r] == null ? '' : t.cols[j].cells[r]).trim(), rows = [];
    for (let r = 0; r < t.rows; r++) {
      const g = cell(jg, r), x = cell(jt, r), e = cell(je, r);
      if (!g && !x && !e) continue;
      const lab = (labels.sheet.left || []).find(q => q.row === r && (q.col === undefined || q.col === jt || q.col === je || (id >= 0 && q.col === id)));
      const mk = X.mark(t, r, jt) || X.mark(t, r, je) || (id >= 0 ? X.mark(t, r, id) : null) || (lab ? { kind: 'out', text: lab.text || '' } : null);
      rows.push({ row: r, id: id >= 0 ? cell(id, r) : String(r + 1), group: g, value: x && e ? x + '\t' + e : '', holder: '', mark: mk && (mk.kind === 'out' || mk.kind === 'died') ? mk : null });
    }
    const seen = [...new Set(rows.map(q => q.group).filter(Boolean))];
    const order = groupNames.length && groupNames.every(n => seen.includes(n)) && seen.every(n => groupNames.includes(n)) ? groupNames : seen;
    const head = X.header(t, jt);
    return { sheet: { cols, labels }, rows, order, measure: head[0], unit: head[3], unitShort: PL().unitShort(head[3]), groupCol: t.cols[jg].name, measureCol: t.cols[jt].name,
      decimals: X.decimals(t, jt), others: [], holder: '', eventCol: t.cols[je].name };
  }
  function screen(d, an, { tr, trn, PL, list }) {
    const live = d.rows.filter(r => !r.mark && r.value !== ''), out = d.rows.filter(r => r.mark && r.mark.kind === 'out').length, died = d.rows.filter(r => r.mark && r.mark.kind === 'died').length;
    const s = PL().subj({}), vs = live.map(r => r.value.split('\t'));
    const times = vs.every(v => /^\s*(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?\s*$/.test(v[0])), answers = vs.every(v => YN.includes(String(v[1]).toLowerCase()));
    const per = new Map(); for (const r of live) per.set(r.id, (per.get(r.id) || 0) + 1);
    return { card: tr('Compare the time to an event'), title: tr('Compare the time to an event'),
      heads: [tr('Columns'), tr('Conditions'), tr('Rows under each'), tr('Values'), tr('Left out or died')],
      cells: [[d.groupCol, d.measureCol, d.eventCol].join(', '), d.order.join(', '), list(d.order.map(g => String(live.filter(r => r.group === g).length))), tr('Times, and whether the event happened'),
        [out ? trn(out, '1 left out', '{n} left out') : '', died ? trn(died, '1 died', '{n} died') : ''].filter(Boolean).join(', ') || tr('None')],
      checks: [[[...per.values()].every(n => n <= d.order.length), tr('One row per {one} and period', { one: s.one })], [d.order.length >= 2, d.order.length === 2 ? tr('Two conditions') : tr('{n} conditions', { n: d.order.length })],
        [times, tr('Times that are numbers, none below zero')], [answers, tr('The event answered yes or no')]] };
  }

  /* ---------------- the engine ---------------- */
  const fits = (id, input) => {
    if (!isRec(input) || !['time', 'event', 'condition', 'period'].every(k => Array.isArray(input[k]))) return 'test_not_in_adapter';
    const n = input.time.length;
    if (!['event', 'condition', 'period'].every(k => input[k].length === n)) return 'columns_differ_in_length';
    return new Set(input.condition.map(String)).size < 2 ? 'fewer_than_2_groups' : null;
  };
  /* the times of each condition (for the figure and the counts), in the hand-over's order */
  function input(b) {
    const x = b.input, order = b.options && Array.isArray(b.options.order) ? b.options.order.map(String) : [...new Set(x.condition.map(String))];
    const groups = order.map(c => { const idx = x.condition.map((v, i) => i).filter(i => String(x.condition[i]) === c); return { name: c, values: idx.map(i => x.time[i]), events: idx.map(i => (x.event[i] ? 1 : 0)) }; });
    return { groups, missing: groups.map(g => ({ name: g.name, count: 0 })) };
  }
  /* the planned model, then the Kaplan-Meier curves of each condition on the same rows (a description for Figure 1, never a test) */
  async function runs(A, id, inp, options, unit, call) {
    const primary = await call(A, id, inp, options);
    const km = await call(A, 'kaplanmeier', { time: inp.time, event: inp.event, group: inp.condition }, { order: options && options.order, curve: true });
    if (primary && primary.result && primary.result.ok && km && km.result && km.result.ok) primary.result.curves = km.result.groups.map(g => ({ name: g.name, n: g.n, curve: g.curve }));
    return { primary, robustness: [], power: null, means: [] };
  }
  /* each one gives one row under each condition */
  const perUnit = (id, x) => (Array.isArray(x) ? x.length : isRec(x) && Array.isArray(x.condition) ? new Set(x.condition.map(String)).size : 2);
  const plannedAs = (an, pr) => { const t = pr && pr.test; if (!pr || !pr.ok || !t || t.alpha !== an.alpha || t.sided !== 'two') return false;
    const each = Array.isArray(pr.effect.each) ? pr.effect.each : [pr.effect]; return each.length === an.pairs; };

  /* ---------------- the plan ---------------- */
  const plans = (c, g) => { const k = c.k || g.length, blocks = Array.isArray(c.blocks) ? c.blocks.length : c.blocks;
    return c.id === 'crossovertime' && c.period === true && k >= 2 && !c.summary && !c.start && !blocks && !c.reps && !c.mixed && !c.family; };
  /* shared holders (job allow-for, 6 Dec 2026): the chooser's name begins "One stratum per {one}, clusters by {holder}: "; the engine adds the
     holder-robust variance and its few-cluster rule (results/survival3.mjs holder) */
  const HELD = /^One stratum per [^,:]+, clusters by [^:]+: Cox model stratified by each one, with the condition and the period(?: \(hazard ratio of each condition against the first\))?$/;   /* the chooser's TEST_NAMES ends with the effect in brackets (job dead-paths, 6 Dec 2026) */
  const named = id => (id === 'crossovertime' ? Object.assign([], { includes: n => HELD.test(String(n || '')) }) : []);
  const planWords = (id, o, tr) => (id === 'crossovertime' ? tr("Cox model stratified by each one, with the condition and the period (likelihood-ratio test), hazard ratios of each condition against the first, Holm-adjusted, two-sided") : '');
  const planCompares = (c, g, k) => ({ control: '', pairs: Math.max(1, (k || 2) - 1) });
  const planCount = (id, { alpha }, tr) => ({ level: tr('Significance level {a}, the condition first, then each hazard ratio against the first condition, Holm-adjusted', { a: alpha }), comparisons: tr('Each condition against the first, Holm-adjusted') });

  /* ---------------- the facts of a result ---------------- */
  function facts(p, kit) {
    const { tr, PL } = kit, R0 = p.result, D = R0.data, pr = R0.primary.result, s = PL().subj((p.plan && p.plan.answers) || {});
    const each = Array.isArray(pr.effect.each) ? pr.effect.each : [pr.effect], names = pr.order || D.order;
    const um = /\(([^)]*)\)\s*$/.exec(String(D.measureCol || ''));
    return { R0, D, pr, each, names, s, one: s.one, many: s.many, alpha: (R0.planned && R0.planned.alpha) || pr.test.alpha || 0.05, y: colName(D.measureCol) || D.measure, unit: um ? um[1] : '', k: names.length };
  }
  const ci = (q, tr) => (Array.isArray(q.ci) ? `${q.open && q.open[0] ? '0' : ratio(q.ci[0])} ${tr('to')} ${q.open && q.open[1] ? '∞' : ratio(q.ci[1])}` : '');
  /* the main test: the likelihood-ratio test, or with shared holders the robust t test of the few-cluster rule */
  const lrOf = (t, tr) => (t.statistic === 't' ? tr('holder-robust t({d}){nb}={nb}{v}, {p}', { d: num(t.df, t.df % 1 ? 1 : 0), v: num(t.value, 2), p: pEq(t), nb: NB }) : tr('LR χ²({d}){nb}={nb}{v}, {p}', { d: t.df, v: num(t.value, 2), p: pEq(t), nb: NB }));
  /* plain: the Result page's words (job plain-words, 6 Dec 2026): each hazard ratio with its CI and P; the Cox model, its statistic and
     Holm are in All the details. The report keeps the full words. */
  function words(x, tr, plain) {
    const t = x.pr.test, y = x.y, two = x.k === 2, q0 = x.each[0], sig = t.p < x.alpha;
    if (two) {
      const a = x.names[q0.of[0]], b = x.names[q0.of[1]];
      const lead = sig && q0.estimate > 1 ? tr('The event ({y}) came sooner under {a} than under {b}', { y: lower1(y), a, b }) : sig && q0.estimate < 1 ? tr('The event ({y}) came later under {a} than under {b}', { y: lower1(y), a, b })
        : tr('{y} did not differ significantly between {b} and {a}', { y: R.cap1(y), a, b });
      if (plain) return [R.P.bound(R.sciLine(lead, tr('(hazard ratio, {a} against {b}: {hr}, 95%{nb}CI {ci}, {p})', { a, b, hr: ratio(q0.estimate), ci: ci(q0, tr), p: pEq(t), nb: NB })))];
      return [R.sciLine(lead, tr('(hazard ratio, {a} versus {b}, {hr}, 95%{nb}CI {ci}; Cox model stratified by {one} with period as a covariate, {lr})', { one: x.one, a, b, hr: ratio(q0.estimate), ci: ci(q0, tr), lr: lrOf(t, tr), nb: NB }))];
    }
    const lead = sig ? tr('{y} differed between the conditions', { y: R.cap1(y) }) : tr('{y} did not differ significantly between the conditions', { y: R.cap1(y) });
    const list = x.each.map(q => tr('{a} {hr} (95%{nb}CI {ci}, {p})', { a: x.names[q.of[0]], hr: ratio(q.estimate), ci: ci(q, tr), p: (plain && x.each.length > 1 ? tr('adjusted') + ' ' : '') + pHolm(q), nb: NB })).join('; ');
    if (plain) return [R.P.bound(`${lead} (${pEq(t)}).`), tr('Hazard ratios against {b} (a ratio above 1 means the event came sooner): {list}.', { b: x.names[0], list })];
    return [R.sciLine(lead, tr('(Cox model stratified by {one} with period as a covariate, {lr})', { one: x.one, lr: lrOf(t, tr) })),
      tr('Hazard ratios against {b} (a ratio above 1 means the event came sooner; P values Holm-adjusted, 95% CIs not): {list}.', { b: x.names[0], list })];
  }
  function checks(x, tr) {
    const ck = x.pr.checks || [], out = [], ph = ck.find(c => c.id === 'proportional_hazards'), u = x.pr.counts && x.pr.counts.uninformative, pe = x.pr.cox && x.pr.cox.periodEffects;
    if (ph) out.push({ label: tr('Proportional hazards'), text: !fin(ph.p) ? tr('not judged') : (ph.outcome === 'departure' ? tr('evidence that the hazard ratio changes over time, so it is an average over time') : tr('the hazard ratio did not change significantly over time'))
      + ` (${tr('score test χ²({d}){nb}={nb}{v}, {p}', { d: ph.df, v: num(ph.value, 2), p: pCheck(ph.p), nb: NB })})` });
    if (u) out.push({ label: tr('{many} that add nothing', { many: lower1(x.many).charAt(0).toUpperCase() + lower1(x.many).slice(1) }), text: tr('{a} with no event in any period, {b} timed in one period only; they leave the hazard ratio unchanged', { a: u.noEvent || 0, b: u.onePeriod || 0 }) });
    if (Array.isArray(pe) && pe.length) out.push({ label: tr('Period'), text: pe.map(q => tr('hazard ratio of period {a} against period {b}: {hr}', { a: (x.pr.periods || [])[q.of[0]] || q.of[0] + 1, b: (x.pr.periods || [])[q.of[1]] || q.of[1] + 1, hr: ratio(q.estimate) })).join('; ') + ' ' + tr('(allowed for in the model)') });
    out.push({ label: tr('Carry-over'), text: tr('assumed gone before the next period, as planned; not tested') });
    return out;
  }

  /* ---------------- the figure: the Kaplan-Meier curves of each condition ---------------- */
  function curveData(pr, F) {
    const gs = (pr.curves || []).filter(g => g.curve && Array.isArray(g.curve.time));
    if (!gs.length || gs.length !== (pr.curves || []).length) return null;
    const max = Math.max(0, ...gs.map(g => g.curve.time[g.curve.time.length - 1])), at = F && F.relate && F.relate.times ? F.relate.times(max) : [];
    return { groups: gs.map(g => {
      const c = g.curve, steps = [], censorMarks = [];
      c.time.forEach((t, j) => {
        if (c.events[j] > 0) steps.push({ t, s: c.survival[j], lo: fin(c.lower[j]) ? c.lower[j] : null, hi: fin(c.upper[j]) ? c.upper[j] : null });
        if (c.censored[j] > 0) censorMarks.push({ t, s: c.survival[j] });
      });
      const end = c.time.length - 1;
      if (!steps.length || steps[steps.length - 1].t < c.time[end]) steps.push({ t: c.time[end], s: c.survival[end], lo: fin(c.lower[end]) ? c.lower[end] : null, hi: fin(c.upper[end]) ? c.upper[end] : null, end: true });
      const risk = t => { const j = c.time.findIndex(v => v >= t); return j < 0 ? 0 : c.atRisk[j]; };
      return { group: g.name, steps, censorMarks, atRisk: at.length ? at.map(t => ({ t, nRisk: risk(t) })) : null };
    }) };
  }
  const item = (x, F, tr, size) => { const curve = curveData(x.pr, F);
    return curve ? { description: Object.assign({ graph: 'survival', key: { show: false }, words: { atRisk: tr('Number at risk') } }, size ? { size } : {}), data: { curve, xTitle: x.unit ? `${x.y} (${x.unit})` : x.y, yTitle: tr('Proportion event-free') } } : null; };
  /* the ticks are named only when a time was censored */
  const caption = (x, tr) => (x.pr.groups.some(g => g.censored > 0)
    ? tr('Kaplan-Meier curves of the time to the event under each condition (n = {n} {many}, each timed under every condition). Each step down is an event; each tick is one or more censored at that time. Shaded: 95% CI.', { n: x.pr.counts.subjects, many: x.many })
    : tr('Kaplan-Meier curves of the time to the event under each condition (n = {n} {many}, each timed under every condition; none censored). Each step down is an event. Shaded: 95% CI.', { n: x.pr.counts.subjects, many: x.many }));
  function drawn(kit, x) {
    const { el, tr } = kit, F = kit.root.TallyFigures;
    if (!F || !F.make) return el('div', { class: 'rfig' }, el('p', { class: 'later-note', text: tr('The figure code is not in this page.') }));
    if (!F.make.preset && kit.root.TALLY_FIGURE_PRESET) F.make.preset = kit.root.TALLY_FIGURE_PRESET;
    const it = item(x, F, tr), r = it ? F.make(it.description, it.data) : { ok: false, reason: tr('the curves are not in this result') };
    if (!r.ok) return el('div', { class: 'rfig' }, el('p', { class: 'qerr', text: R.figureWords(r.reason, tr) }));
    return el('figure', { class: 'rfig' }, el('div', { class: 'svgbox', svg: r.svg }), el('figcaption', {}, el('b', { text: tr('Figure 1.') + ' ' }), caption(x, tr)), kit.editLink ? kit.editLink() : null);
  }

  /* ---------------- the Result page and All the details ---------------- */
  const tableRows = x => x.pr.groups.map(g => [g.name, String(g.n), String(g.events), String(g.censored)]);
  function view(p, kit) {
    const { el, tr } = kit, x = facts(p, kit), ck = checks(x, tr), head = [x.D.groupCol || tr('Condition'), tr('Rows'), tr('Events'), tr('Censored')];
    const table = el('table', { class: 'rtab' }, el('thead', {}, el('tr', {}, head.map(h => el('th', { text: h })))), el('tbody', {}, tableRows(x).map(r => el('tr', {}, r.map(c => el('td', { text: c }))))));
    return { words: words(x, tr, true), table: el('div', { class: 'ftab' }, table, el('h3', { class: 'ckh', text: tr('Checks') }), el('ul', { class: 'chk' }, ck.map(c => el('li', {}, el('b', { text: c.label + ': ' }), c.text + '.')))), figure: drawn(kit, x) };
  }
  function details(p, kit) {
    const { el, tr, trn, kv } = kit, x = facts(p, kit), pr = x.pr, w = pr.wald, all = pr.cox && pr.cox.lrAll;
    const hr = x.each.map(q => [tr('{a} against {b}', { a: x.names[q.of[0]], b: x.names[q.of[1]] }), `${ratio(q.estimate)}, 95% CI ${ci(q, tr)}${fin(q.pHolm) && x.k > 2 ? `; ${tr('P (Holm) = {p}', { p: R.P.text(q.pHolm, q.pHolmShown, false) })}` : ''}`]);
    const test = [el('h3', { text: tr('Test') }),
      kv([[tr('Test'), planWords('crossovertime', {}, tr)], [tr('Likelihood-ratio test of the condition'), lrOf(pr.test, tr)], w ? [tr('Wald test'), `χ²(${w.df}) = ${num(w.value, 2)}, P = ${R.P.text(w.p, w.shown, w.belowFloor)}`] : null,
        all ? [tr('Condition and period together'), `LR χ²(${all.df}) = ${num(all.statistic, 2)}, P = ${R.P.text(all.p, null, false)}`] : null, [tr('Ties'), tr('Efron')],
        [tr('Strata'), tr('{n} {many}, each its own baseline', { n: pr.cox ? pr.cox.nStrata : '', many: x.many })], [tr('Significance level'), String(pr.test.alpha || x.alpha)]]),
      el('h3', { text: tr('Hazard ratios') }), kv([...hr, [tr('Interval'), tr('profile likelihood')]])];
    return { data: [], test, analysed: trn(pr.counts.subjects, '1 {one}', '{n} {many}', { one: x.one, many: x.many }) };
  }

  /* ---------------- the report's words (as families/factormodels.js) ---------------- */
  function ofReport(c, kit) {
    const m = (c.measures || (c.plan && c.plan.measures) || [])[0], r = m && c.results[m.key], pr = r && r.primary && r.primary.result;
    if (!pr || !pr.ok || !r.input || !Array.isArray(r.input.groups)) return null;
    const tr = kit.tr, D = { groups: r.input.groups, order: r.input.groups.map(g => g.name), measure: m.name, measureCol: m.unit ? `${m.name} (${m.unit})` : m.name, groupCol: '' };
    const PL = () => ({ subj: () => ({ one: c.one || tr('unit'), many: c.many || tr('units') }) });
    const p = { result: { data: D, primary: { test: r.primary.test, result: pr }, planned: { alpha: c.alpha || pr.test.alpha } }, plan: { answers: {} } };
    return Object.assign(facts(p, { tr, PL }), { m, r });
  }
  const effectRowsOf = (x, tr, row) => x.each.map(q => row(tr('Hazard ratio, {a} against {b}', { a: x.names[q.of[0]], b: x.names[q.of[1]] }), `${ratio(q.estimate)} (${tr('95% CI {r}', { r: ci(q, tr) })})`));
  /* the whole report in the registry's reportDoc (as families/mixed.js): the rows are one per one and period, which the report counts through perUnit */
  const reportDoc = {
    results(c, kit) {
      const { tr } = kit, x = ofReport(c, kit); if (!x) return { tables: [], paragraphs: [] };
      return { tables: [{ columns: [tr('Condition'), tr('Rows'), tr('Events'), tr('Censored')], rows: tableRows(x) }],
        paragraphs: [words(x, tr).join(' '), tr('How the test was chosen, the checks and the methods are in the supplementary information.')] };
    },
    figure: (c, kit) => { const x = ofReport(c, kit); return { label: kit.tr('Figure 1.'), caption: x ? caption(x, kit.tr) : '' }; },
    testRow(c, { tr }) {
      const x = ofReport(c, { tr });
      /* shared holders: the holder-robust variance and the few-cluster rule are the test (job allow-for, 6 Dec 2026) */
      if (x && x.pr.test && x.pr.test.statistic === 't') return tr("Cox proportional-hazards model stratified by each {one}, with the condition and the period as terms, Efron's method for tied times; the {many} share holders, so the variance is the holder-robust one (CR2) and each hazard ratio is tested by a t test on the Bell-McCaffrey degrees of freedom{holm}, two-sided. Each period is timed from its own start", { one: c.one, many: c.many, holm: x.k > 2 ? tr(", Holm-adjusted") : '' });
      return tr("Cox proportional-hazards model stratified by each {one} (a baseline hazard of its own for each), with the condition and the period as terms, Efron's method for tied times; the condition tested by a likelihood-ratio test, the hazard ratio of each condition against the first with a profile-likelihood 95% CI{holm}, two-sided. Each period is timed from its own start, and the hazard ratio compares one {one} with itself", { one: c.one, holm: x && x.k > 2 ? tr(" and Holm's adjustment of P") : '' });
    },
    methodsFirst(c, kit) {
      const { rich, list } = kit, x = ofReport(c, kit); if (!x) return null;
      const pl = c.plan, v = { n: x.pr.counts.subjects, who: c.who, latin: pl.latin ? kit.I(pl.latin) : '', list: list(x.names) };
      return rich(pl.latin ? '{n} {who} ({latin}), each had every condition ({list}) in turn, in an order drawn by lot, and was timed to the event in each period.' : '{n} {who}, each had every condition ({list}) in turn, in an order drawn by lot, and was timed to the event in each period.', v);
    },
    usedSentence(c, kit) { const x = ofReport(c, kit); return x ? kit.tr('All {r} rows of the {n} {many} were used, one for each period.', { r: x.pr.counts.total, n: x.pr.counts.subjects, many: c.many }) : ''; },
    tableTitle: (c, kit, { rows, what }) => kit.tr('The {n} rows, one for each {one} and period: {what}.', { n: rows, one: c.one, what }),
    checkRows(c, kit) {
      const { tr, row } = kit, x = ofReport(c, kit); if (!x) return [];
      return [row(tr('Independence'), tr('Each {one} is a stratum of its own, so its periods are compared with each other and not with other {many}', { one: c.one, many: c.many }))]
        .concat(checks(x, tr).map(q => row(q.label, q.text.charAt(0).toUpperCase() + q.text.slice(1))),
          [row(tr('Several comparisons'), x.k > 2 ? tr("{n} hazard ratios are given; Holm's adjustment was applied to the P of each hazard ratio; an overall P is not adjusted", { n: x.k - 1 }) : tr('Only one comparison is made, so no adjustment was needed'))]);
    },
    effectRows(c, kit) { const x = ofReport(c, kit); return x ? effectRowsOf(x, kit.tr, kit.row) : []; },
    /* Figure 1 for the screen, A4 and Word: the Result page's curves, sized in mm (inp: report-page.js inputs) */
    draw(inp, pageW, { tr, root: W }) {
      const x = ofReport(inp, { tr }), F = (W || root).TallyFigures, it = x && F && F.make ? item(x, F, tr) : null, r = it ? F.make(it.description, it.data) : null;
      if (!r || !r.ok || !r.svg) return { ok: false, reason: tr('no figure is drawn for this test') };
      const vb = /viewBox="[\d.\s-]*?([\d.]+)\s+([\d.]+)"/.exec(r.svg), w = Math.min(pageW || 120, 120), h = vb ? Math.round(w * Number(vb[2]) / Number(vb[1]) * 10) / 10 : 90;
      return { ok: true, svg: r.svg.replace(/<svg(?![^>]*\swidth=)/, `<svg width="${w}mm" height="${h}mm"`), page: { w, h } };
    },
  };

  R.register({ id: 'crossovertime', tests: TESTS, names: NAMES, fits, runs, view, details, input, perUnit, plans, named, planWords, planCompares, planCount, plannedAs, gather, screen, reportDoc });
})(typeof window !== 'undefined' ? window : globalThis);
