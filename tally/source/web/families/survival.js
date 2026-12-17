// The survival family (job fam-4, 29 Nov 2026): Kaplan-Meier curves with the log-rank test, for the time to an event of each
// unit in two or more groups, some of them still without the event when they were last seen (censored). The data are three
// columns: what was given (the group), the time, and whether the event happened (yes or no). Numbers come only from the engine
// (A.kaplanmeier: the log-rank test, each group's median time with its 95% CI, the Cox hazard ratio of each group against the
// first with its profile-likelihood interval, the proportional-hazards check, the restricted mean time, and with options.curve
// the curves themselves); this file counts rows only. A unit with no time or no event answer is left out whole by the
// hand-over and counted (handover.js survivalFamily). Units that share a holder (a vial) are not run here yet. The input kind is 'variables'
// (columns set against each other, not groups of one measurement to take means of), so the report asks this file for each of its sections.
// The contract: families/registry.js.
// MIT License, Copyright (c) 2026 Daniel Brady.
(function (root) {
  'use strict';
  const R = root.TallyResultFamilies || (typeof module === 'object' && module.exports && typeof require === 'function' ? require('./registry.js') : null);
  const decimalsOf = (X, t, j) => R.places(X, t, j);   /* counts 4e-3 as 3 decimals (registry.js; trial-gaps c) */
  if (!R) return;
  /* stratlogrank (job allow-for, 6 Dec 2026): the log-rank test worked out inside each stratum (each combination of what is only taken into
     account, the panel's C31) and added up, with the Cox hazard ratio stratified the same way (engine survival.mjs stratlogrank; R survdiff
     with strata(), coxph with strata()); the curves of Figure 1 are over all strata */
  const TESTS = { kaplanmeier: { input: { kind: 'variables' }, extra: [], report: true }, stratlogrank: { input: { kind: 'variables' }, extra: [], report: true } };
  const NAMES = { kaplanmeier: 'Kaplan-Meier curves and the log-rank test', stratlogrank: 'Stratified log-rank test' };
  const NB = '\u00a0';
  const fin = v => typeof v === 'number' && Number.isFinite(v);
  /* a number as text: fixed decimals, a real minus sign, never "-0.00" */
  const num = (v, d) => { if (!fin(v)) return ''; const s = v.toFixed(d); return (/^-0\.?0*$/.test(s) ? s.slice(1) : s).replace('-', '−'); };
  /* a ratio: two decimals, or two significant digits below 0.1 (a hazard ratio of 0.004 is not "0.00") */
  const ratio = v => (!fin(v) ? '' : v !== 0 && Math.abs(v) < 0.1 ? String(Number(v.toPrecision(2))) : num(v, 2));
  const colName = s => String(s || '').replace(/\s*\([^)]*\)\s*$/, '').trim();
  const lower1 = s => { const w = s.split(/\s/)[0]; return w === w.toUpperCase() && /[A-Z]/.test(w) ? s : s.charAt(0).toLowerCase() + s.slice(1); };
  const pct = l => String(+(l * 100).toFixed(2));

  /* ---------------- the engine ---------------- */
  /* input: the hand-over's { time, event, group }, one place per unit; the curves are asked for with the test (options.curve) */
  async function runs(A, id, input, options, unit, call) {
    /* the n of a group is the units, so a sheet where a unit has more than one row is not run (the rows are not independent units) */
    if (unit && Number.isFinite(unit.rows) && unit.rows !== unit.n) return { ok: false, reason: 'units_with_more_than_one_row_not_run_yet' };
    return { primary: await call(A, id, input, Object.assign({}, options, { curve: true })), robustness: [], power: null, means: [] };
  }
  const fits = (id, input) => {
    if (!input || typeof input !== 'object' || Array.isArray(input)) return 'test_not_in_adapter';
    if (![input.time, input.event, input.group].every(Array.isArray)) return 'test_needs_time_event_and_group';
    if (input.time.length !== input.event.length || input.time.length !== input.group.length) return 'columns_differ_in_length';
    /* units sharing a holder: the engine's clustered analysis has no words on this page yet, and the rows are not units */
    if (input.cluster) return 'units_sharing_a_holder_not_run_yet';
    if (id === 'stratlogrank' ? !Array.isArray(input.strata) || input.strata.length !== input.time.length : input.strata) return id === 'stratlogrank' ? 'test_not_in_adapter' : 'units_sharing_a_holder_not_run_yet';
    return new Set(input.group.map(String)).size < 2 ? 'fewer_than_2_groups' : null;
  };
  /* what the result keeps of the input: each group's times and events, in the planned order */
  const input = b => { const x = b.input, order = (b.options && b.options.order) || [...new Set(x.group.map(String))];
    const of = g => x.group.map((v, i) => (String(v) === g ? i : -1)).filter(i => i >= 0);
    return { groups: order.map(g => ({ name: g, values: of(g).map(i => x.time[i]), events: of(g).map(i => (x.event[i] ? 1 : 0)) })), missing: order.map(g => ({ name: g, count: 0 })) }; };
  const plans = (c, g) => { const k = c.k || g.length, blocks = Array.isArray(c.blocks) ? c.blocks.length : c.blocks;
    return k >= 2 && k === g.length && !c.cluster && !c.summary && !c.start && (c.id === 'stratlogrank' ? !!blocks : !blocks) && !c.sexWithin && !c.log && !c.reps && !c.period && !c.mixed && !c.family && !c.slope; };
  /* the chooser's name for the stratified test: "Stratified log-rank test, stratified by {what}" (tools/session-tester/choice.js) */
  const named = id => (id === 'stratlogrank' ? Object.assign([], { includes: n => /^Stratified log-rank test, stratified by .+$/i.test(String(n || '')) }) : []);
  const planWords = (id, o, tr) => (id === 'kaplanmeier' ? tr('Kaplan-Meier curves with the log-rank test, two-sided') : id === 'stratlogrank' ? tr('Log-rank test stratified by what was taken into account, with the Cox hazard ratio stratified the same way, two-sided') : '');
  const planCompares = () => ({ control: '', pairs: 1 });
  const planCount = (id, { alpha }, tr) => ({ level: tr('Significance level {a}, one log-rank test of all the groups', { a: alpha }), comparisons: tr('One log-rank test') });
  /* the engine ran the log-rank test (stratified when planned so) at the planned level, each unit on its own */
  const plannedAs = (an, pr) => !!pr && !!pr.test && pr.test.method === (an.id === 'stratlogrank' ? 'stratified_log_rank' : 'log_rank') && pr.test.alpha === an.alpha && pr.test.sided === 'two';

  /* ---------------- the datasheet: group, time and event of each unit ---------------- */
  const eventCol = labels => (labels && Array.isArray(labels.cols) ? labels.cols.findIndex(c => c && c.role === 'event') : -1);
  function gather({ t, X, a, labels, groupNames }, { tr, PL, root: W }) {
    const cols = t.cols.map(c => ({ name: c.name, cells: c.cells.slice(0, t.rows) })), need = { reason: tr('Mark a group column, a time column and a column that says whether the event happened.') };
    const w = W.TallyHandover.find({ cols, labels, options: { order: groupNames } }), je = eventCol(labels);
    if (!w.ok || w.group < 0 || w.measure < 0 || je < 0) return need;
    const jg = w.group, jt = w.measure, id = w.id, cell = (j, r) => String(t.cols[j].cells[r] == null ? '' : t.cols[j].cells[r]).trim(), rows = [];
    for (let r = 0; r < t.rows; r++) {
      const g = cell(jg, r), x = cell(jt, r), e = cell(je, r);
      if (!g && !x && !e) continue;
      const lab = (labels.sheet.left || []).find(q => q.row === r && (q.col === undefined || q.col === jt || q.col === je || (id >= 0 && q.col === id)));
      const mk = X.mark(t, r, jt) || X.mark(t, r, je) || (id >= 0 ? X.mark(t, r, id) : null) || (lab ? { kind: 'out', text: lab.text || '' } : null);
      /* a unit is used only with both its time and its event answer */
      rows.push({ row: r, id: id >= 0 ? cell(id, r) : String(r + 1), group: g, value: x && e ? x + '\t' + e : '', holder: '', mark: mk && (mk.kind === 'out' || mk.kind === 'died') ? mk : null });
    }
    const seen = [...new Set(rows.map(q => q.group).filter(Boolean))];
    const order = groupNames.length && groupNames.every(n => seen.includes(n)) && seen.every(n => groupNames.includes(n)) ? groupNames : seen;
    const head = X.header(t, jt);
    return { sheet: { cols, labels }, rows, order, measure: head[0], unit: head[3], unitShort: PL().unitShort(head[3]), groupCol: t.cols[jg].name, measureCol: t.cols[jt].name,
      decimals: decimalsOf(X, t, jt), others: [], holder: '', eventCol: t.cols[je].name };
  }
  const YN = ['yes', 'no', '1', '0', 'true', 'false'];
  function screen(d, an, { tr, trn, PL, list }) {
    const live = d.rows.filter(r => !r.mark && r.value !== ''), out = d.rows.filter(r => r.mark && r.mark.kind === 'out').length, died = d.rows.filter(r => r.mark && r.mark.kind === 'died').length;
    const s = PL().subj({}), ids = live.map(r => r.id), unique = new Set(ids).size === ids.length, vs = live.map(r => r.value.split('\t'));
    const times = vs.every(v => /^\s*(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?\s*$/.test(v[0])), answers = vs.every(v => YN.includes(v[1].toLowerCase()));
    return { card: tr('Compare the time to an event'), title: tr('Compare the time to an event'),
      heads: [tr('Columns'), tr('Groups'), tr('Per group'), tr('Values'), tr('Left out or died')],
      cells: [[d.groupCol, d.measureCol, d.eventCol].join(', '), d.order.join(', '), list(d.order.map(g => String(live.filter(r => r.group === g).length))), tr('Times, and whether the event happened'),
        [out ? trn(out, '1 left out', '{n} left out') : '', died ? trn(died, '1 died', '{n} died') : ''].filter(Boolean).join(', ') || tr('None')],
      checks: [[unique, tr('One row per {one}', { one: s.one })], [d.order.length >= 2, d.order.length === 2 ? tr('Two groups') : tr('{n} groups', { n: d.order.length })],
        [times, tr('Times that are numbers, none below zero')], [answers, tr('The event answered yes or no')]] };
  }

  /* the model the engine used for the hazard ratio, as its effect.method says (a penalised model where it was needed) */
  const hrMethod = (x, tr) => (x.each.some(q => /firth/.test(String(q.method))) ? tr('penalised (Firth) Cox model, Breslow ties; penalised profile-likelihood interval') : tr('Cox model, Efron ties; profile-likelihood interval'));
  /* ---------------- the facts of a result, for the page and the report alike ---------------- */
  /* pr: the engine's result; D: { groupCol, measureCol, decimals }; p: the log-rank P as the caller writes it */
  function facts(pr, D, many, p) {
    const e = pr.effect || {}, each = Array.isArray(e.each) ? e.each : e.estimate !== undefined || e.reason ? [e] : [];
    const tm = colName(D.measureCol), um = /\(([^)]*)\)\s*$/.exec(String(D.measureCol || ''));
    return { pr, gs: pr.groups, k: pr.groups.length, t: pr.test, each, level: fin(e.level) ? e.level : pr.level, adjusted: e.adjusted === 'bonferroni', many, p,
      groupCol: colName(D.groupCol), time: tm, unit: um ? um[1] : (D.unitShort && D.unitShort !== '%' ? D.unitShort : ''), dec: Math.min(3, Math.max(0, D.decimals || 0)), sig: !!pr.test && fin(pr.test.p) && pr.test.p < (pr.test.alpha || 0.05),
      strat: !!pr.test && pr.test.method === 'stratified_log_rank', ks: pr.counts && fin(pr.counts.strata) ? pr.counts.strata : 0 };
  }
  /* a time as it was entered, or with one more decimal where the engine gives the middle of a flat stretch */
  const time = (x, v) => (fin(v) ? String(+v.toFixed(Math.min(4, x.dec + 1))) : '');
  /* an end of an interval the data do not reach: the hazard ratio's is 0 or infinity (the engine's open side), a median's is not reached */
  const hrEnd = (q, i) => (q.open && q.open[i] ? (i ? '∞' : '0') : ratio(q.ci && q.ci[i]));
  const hrCi = (q, tr) => (q.ci && (fin(q.ci[0]) || fin(q.ci[1]) || (q.open && (q.open[0] || q.open[1]))) ? hrEnd(q, 0) + ' ' + tr('to') + ' ' + hrEnd(q, 1) : '');
  const median = (x, g, tr) => (g.medianReached && fin(g.median) ? time(x, g.median) : tr('not reached'));
  const medianCi = (x, g, tr) => { const c = g.medianCi || [], end = v => (fin(v) ? time(x, v) : tr('not reached')); return end(c[0]) + ' ' + tr('to') + ' ' + end(c[1]); };
  const stat = (x, tr, sym = s => s) => tr('{chi}({df}) = {x}, {P} = {p}', { chi: sym('χ²'), df: x.t.df, x: num(x.t.value, 2), P: sym('P'), p: x.p });
  /* the median of each group, as a paper puts it in brackets: "median 42 vs 38 days" (a group whose median is not reached says so) */
  const medians = (x, tr, flip) => {
    const u = x.unit ? ' ' + x.unit : '', m = x.gs.map(g => median(x, g, tr) + (g.medianReached && fin(g.median) ? u : ''));
    if (x.gs.every(g => !(g.medianReached && fin(g.median)))) return x.k === 2 ? tr('median not reached in either group') : tr('median not reached in any group');
    return x.k === 2 ? (flip ? tr('median {a} vs {b}', { a: m[1], b: m[0] }) : tr('median {a} vs {b}', { a: m[0], b: m[1] })) : tr('median {list}', { list: x.gs.map((g, i) => g.name + ' ' + m[i]).join(', ') });
  };
  /* does the hazard ratio's interval leave out 1 (an open end is 0 or infinity)? */
  const hrExcludes1 = q => { const lo = q.open && q.open[0] ? 0 : q.ci && q.ci[0], hi = q.open && q.open[1] ? Infinity : q.ci && q.ci[1]; return fin(lo) && lo > 1 ? true : fin(hi) && hi < 1 ? true : false; };
  /* the sentences: whether survival differs (the log-rank test, with each group's median), then the hazard ratio of each group against the first */
  /* plain: the Result page's words (job plain-words, 6 Dec 2026): the finding with its P; the log-rank test, χ² and the Bonferroni
     adjustment are in All the details. The report keeps the full words. */
  function words(x, tr, sym, plain) {
    const a = x.gs[0].name, where = '', both = x.k === 2 && x.gs.every(g => g.medianReached && fin(g.median)) && x.gs[0].median !== x.gs[1].median;
    /* a significant two-group result with both medians reached gives the direction, the shorter-lived group first, the medians in that order */
    const short = both ? (x.gs[1].median < x.gs[0].median ? 1 : 0) : -1, flip = short === 1, lead = (x.k === 2
      ? (x.sig && both ? tr('Survival was shorter in the {s} group than in the {l} group', { s: x.gs[short].name, l: x.gs[1 - short].name }) : x.sig ? tr('Survival differed between the {a} and {b} groups', { a, b: x.gs[1].name }) : tr('Survival did not differ significantly between the {a} and {b} groups', { a, b: x.gs[1].name }))
      : (x.sig ? tr('Survival differed among the {k} groups', { k: x.k }) : tr('Survival did not differ significantly among the {k} groups', { k: x.k }))) + where;
    const first = x.t && plain ? R.P.bound(`${lead} (${medians(x, tr, x.sig && flip)}; ${tr('P = {p}', { p: x.p })}).`)
      : x.t ? R.P.bound(R.sciLine(lead, '(' + medians(x, tr, x.sig && flip) + '; ' + (x.strat ? tr('log-rank test stratified over {k} strata,', { k: x.ks }) : tr('log-rank')) + ' ' + stat(x, tr, sym) + ')')) : tr('No log-rank test was made of the {k} groups.', { k: x.k });
    const got = x.each.filter(q => fin(q.estimate));
    if (!got.length) return [first, tr('No hazard ratio could be estimated.')];
    const ci = tr('{l}% CI', { l: pct(x.level) });
    if (x.k === 2) {
      const q = got[0], c = hrCi(q, tr), b = x.gs[1].name, hr = tr('hazard ratio {hr}', { hr: ratio(q.estimate) }), inside = '(' + hr + (c ? ', ' + ci + ' ' + c : '') + ').';
      if (!(x.sig && (hrExcludes1(q) || !c))) return [first, tr('The hazard ratio for the {b} group compared with the {a} group was {hr}', { b, a, hr: ratio(q.estimate) }) + (c ? ' (' + ci + ' ' + c + ').' : '.')];
      return [first, (q.estimate > 1 ? tr('The hazard was higher in the {b} group than in the {a} group', { b, a }) : tr('The hazard was lower in the {b} group than in the {a} group', { b, a })) + ' ' + inside];
    }
    const list = got.map(q => { const c = hrCi(q, tr); return x.gs[q.of[0]].name + ' ' + ratio(q.estimate) + (c ? ' (' + c + ')' : ''); }).join('; ');
    return [first, tr('Compared with {a}, the hazard ratios were {list}', { a, list }) + ' (' + (x.adjusted ? tr('{ci}, Bonferroni-adjusted for the {n} comparisons', { ci, n: x.each.length }) : ci) + ').'];
  }
  /* the table: each group's units, events, censored and median time */
  function tableData(x, tr) {
    const what = x.unit ? tr('Median {t} ({u}), 95% CI', { t: lower1(x.time), u: x.unit }) : tr('Median {t}, 95% CI', { t: lower1(x.time) });
    return { head: [x.groupCol || tr('Group'), 'n', tr('Events'), tr('Censored'), what],
      rows: x.gs.map(g => [g.name, String(g.n), String(g.events), String(g.censored), median(x, g, tr) + ' (' + medianCi(x, g, tr) + ')']) };
  }
  /* the checks: proportional hazards (the hazard ratio's own assumption) */
  function phWords(x, tr, pOf, sym = s => s) {
    const c = (x.pr.checks || []).find(q => q.id === 'proportional_hazards');
    if (!c || !fin(c.p)) return tr('not judged');
    return R.P.bound((c.outcome === 'departure' ? tr('the hazard ratio changed over time, so it is an average over the follow-up') : tr('the hazard ratio did not change significantly over time'))
      + ' (' + tr('{chi}({df}) = {x}, {P} = {p}', { chi: sym('χ²'), df: c.df, x: num(c.value, 2), P: sym('P'), p: pOf(c) }) + ')');
  }
  /* the restricted mean time (the engine's check fixed in advance): each later group minus the first, up to the horizon */
  function rmstRows(x, tr, pOf, sym = s => s) {
    const s = x.pr.sensitivity, r = s && s.id === 'rmst_difference' ? s.result : null;
    if (!r || !Array.isArray(r.differences)) return [];
    /* an interval the engine could not estimate (every time the same, so no spread) is said so, never read from a missing interval */
    return r.differences.filter(q => q && Number.isFinite(q.estimate) && Array.isArray(q.of) && x.gs[q.of[0]] && x.gs[q.of[1]]).map(q => [tr('Difference in restricted mean {t} up to {h} ({b} minus {a})', { t: lower1(x.time), h: time(x, r.horizon) + (x.unit ? ' ' + x.unit : ''), b: x.gs[q.of[0]].name, a: x.gs[q.of[1]].name }),
      R.P.bound(num(q.estimate, x.dec + 1) + ' (' + (Array.isArray(q.ci) && Number.isFinite(q.ci[0]) && Number.isFinite(q.ci[1])
        ? tr('{l}% CI', { l: pct(q.level) }) + ' ' + num(q.ci[0], x.dec + 1) + ' ' + tr('to') + ' ' + num(q.ci[1], x.dec + 1) : tr('no interval could be estimated'))
        + (Number.isFinite(q.p) ? '; ' + tr('{P} = {p}', { P: sym('P'), p: pOf(q) }) : '') + ')')]);
  }

  /* ---------------- the figure: step curves, censor ticks and the numbers at risk ---------------- */
  /* the figure code's 'survival' data from the engine's curves: a step at each time with an event, a tick at each time a unit was
     censored, the curve run on to the group's last time, and under the axis the number still at risk at each of the axis's own times (read from the curve, never worked out) */
  function curveData(pr, F) {
    const gs = pr.groups.filter(g => g.curve && Array.isArray(g.curve.time));
    if (gs.length !== pr.groups.length) return null;
    const max = Math.max(0, ...gs.map(g => g.curve.time[g.curve.time.length - 1])), at = F && F.relate && F.relate.times ? F.relate.times(max) : [];
    return { groups: gs.map(g => {
      const c = g.curve, steps = [], censorMarks = [];
      c.time.forEach((t, j) => {
        if (c.events[j] > 0) steps.push({ t, s: c.survival[j], lo: fin(c.lower[j]) ? c.lower[j] : null, hi: fin(c.upper[j]) ? c.upper[j] : null });
        if (c.censored[j] > 0) censorMarks.push({ t, s: c.survival[j] });
      });
      /* the curve runs level to the last time the group was followed (a censored time after its last event; with no event it stays at 1) */
      const end = c.time.length - 1;
      if (!steps.length || steps[steps.length - 1].t < c.time[end]) steps.push({ t: c.time[end], s: c.survival[end], lo: fin(c.lower[end]) ? c.lower[end] : null, hi: fin(c.upper[end]) ? c.upper[end] : null, end: true });
      const risk = t => { const j = c.time.findIndex(v => v >= t); return j < 0 ? 0 : c.atRisk[j]; };
      return { group: g.name, steps, censorMarks, atRisk: at.length ? at.map(t => ({ t, nRisk: risk(t) })) : null };
    }) };
  }
  const titles = (x, tr) => ({ xTitle: x.unit ? x.time + ' (' + x.unit + ')' : x.time, yTitle: tr('Proportion event-free') });
  const item = (x, F, tr, size, extra) => { const curve = curveData(x.pr, F);
    return curve ? { description: Object.assign({ graph: 'survival', key: { show: false }, words: { atRisk: tr('Number at risk') } }, size ? { size } : {}, extra || {}), data: Object.assign({ curve }, titles(x, tr)) } : null; };
  const caption = (x, tr) => (x.strat ? tr('Kaplan-Meier curves of the {k} groups ({n}), over all {s} strata; the test compares the groups inside each stratum. Each step down is an event; each tick is one or more {many} censored at that time. Shaded: 95% CI.',
    { k: x.k, s: x.ks, many: x.many, n: x.gs.map(g => g.name + ' n' + NB + '=' + NB + g.n).join(', ') }) : tr('Kaplan-Meier curves of the {k} groups ({n}). Each step down is an event; each tick is one or more {many} censored at that time. Shaded: 95% CI.',
    { k: x.k, many: x.many, n: x.gs.map(g => g.name + ' n' + NB + '=' + NB + g.n).join(', ') }));
  function drawn(kit, x, extra) {
    const { el, tr } = kit, F = kit.root.TallyFigures;
    if (!F || !F.make) return el('div', { class: 'rfig' }, el('p', { class: 'later-note', text: tr('The figure code is not in this page.') }));
    if (!F.make.preset && kit.root.TALLY_FIGURE_PRESET) F.make.preset = kit.root.TALLY_FIGURE_PRESET;
    const it = item(x, F, tr, undefined, extra), r = it ? F.make(it.description, it.data) : { ok: false, reason: tr('the curves are not in this result') };
    if (!r.ok) return el('div', { class: 'rfig' }, el('p', { class: 'qerr', text: R.figureWords(r.reason, tr) }));
    return el('figure', { class: 'rfig' }, el('div', { class: 'svgbox', svg: r.svg }), el('figcaption', {}, el('b', { text: tr('Figure 1.') + ' ' }), caption(x, tr)), kit.editLink());
  }

  /* ---------------- the Result page ---------------- */
  const pPage = t => R.P.text(t.p, t.shown, t.belowFloor);
  const pMain = t => R.P.two(t.p, t.shown, t.belowFloor);   /* a check on the Result page: 2 significant figures, "< 0.001" alone (wording job, 7 Dec 2026) */
  const ofPage = (p, kit) => { const R0 = p.result, pr = R0.primary.result; return facts(pr, R0.data, kit.PL().subj(p.plan.answers).many, pr.test ? pPage(pr.test) : ''); };
  function view(p, kit) {
    const { el, tr } = kit, x = ofPage(p, kit), t = tableData(x, tr);
    const table = el('table', { class: 'rtab' }, el('thead', {}, el('tr', {}, t.head.map(h => el('th', { text: h })))), el('tbody', {}, t.rows.map(r => el('tr', {}, r.map(c => el('td', { text: c }))))));
    const checks = [el('p', { class: 'rcheck' }, el('b', { text: tr('Proportional hazards') + ': ' }), phWords(x, tr, pMain) + '.')];
    return { words: words(x, tr, undefined, true), table: el('div', { class: 'rbody' }, table, el('h3', { class: 'checks', text: tr('Checks') }), ...checks), figure: drawn(kit, x, p.figure) };
  }
  function details(p, kit) {
    const { el, tr, trn, kv } = kit, x = ofPage(p, kit), pr = x.pr, n = pr.counts.total, ci = tr('{l}% CI', { l: pct(x.level) });
    const obs = pr.test && Array.isArray(pr.test.observed) ? el('table', { class: 'rtab' }, el('thead', {}, el('tr', {}, [x.groupCol || tr('Group'), tr('Events seen'), tr('Events expected if the groups did not differ')].map(h => el('th', { text: h })))),
      el('tbody', {}, x.gs.map((g, i) => el('tr', {}, [g.name, String(pr.test.observed[i]), num(pr.test.expected[i], 2)].map(c => el('td', { text: c })))))) : null;
    const data = [el('h3', { text: tr('Events seen and expected') }), obs].filter(Boolean);
    const hr = x.each.map(q => [tr('Hazard ratio, {b} against {a}', { b: x.gs[q.of[0]].name, a: x.gs[q.of[1]].name }),
      fin(q.estimate) ? ratio(q.estimate) + (hrCi(q, tr) ? ', ' + ci + ' ' + hrCi(q, tr) : '') : tr('not estimated')]);
    const test = [el('h3', { text: tr('Test') }),
      kv([[tr('Test'), x.strat ? tr('Log-rank test stratified by what was taken into account, two-sided') : tr('Log-rank test, two-sided')], x.strat ? [tr('Strata'), String(x.ks)] : null, pr.test ? [tr('Statistic'), 'χ²(' + pr.test.df + ') = ' + num(pr.test.value, 2)] : null, pr.test ? [tr('P value'), x.p] : null, pr.test ? [tr('Significance level'), String(pr.test.alpha)] : null]),
      el('h3', { text: tr('Estimate') }),
      kv([...hr, hr.length ? [tr('Hazard ratio method'), hrMethod(x, tr) + (x.adjusted ? '; ' + tr('Bonferroni-adjusted for the {n} comparisons', { n: x.each.length }) : '')] : null,
        [tr('Median and its interval'), tr('Kaplan-Meier; log-log interval')], ...rmstRows(x, tr, pPage)]),
      el('h3', { text: tr('Checks') }), kv([[tr('Proportional hazards'), phWords(x, tr, pPage)]])];
    return { data, test, analysed: trn(n, '1 {one}', '{n} {many}', { one: kit.PL().subj(p.plan.answers).one, many: x.many }) };
  }

  /* ---------------- the report's words (report-writer.js, report-page.js; families/registry.js report) ---------------- */
  const mark = s => '\u0001' + s + '\u0002';
  const italic = s => String(s).split(/\u0001([^\u0002]*)\u0002/).map((t, i) => (i % 2 ? { text: t, italic: true } : t)).filter(t => t !== '');
  const symRep = s => (s === 'P' ? mark('P') : s === 'χ²' ? mark('χ') + '²' : s);
  const pRep = kit => t => kit.fmtP(t.p);
  /* the facts of the report's own result c */
  function ofReport(c, kit) {
    const m = c.measures[0], r = m && c.results[m.key], pr = r && r.primary && r.primary.result;
    if (!pr || !pr.ok) return null;
    const x = facts(pr, { groupCol: kit.cap(c.fOne), measureCol: m.unit ? m.name + ' (' + m.unit + ')' : m.name, decimals: m.decimals }, c.many, pr.test ? kit.fmtP(pr.test.p) : '');
    return Object.assign(x, { m, r, n: pr.counts.total, left: r.unit && fin(r.unit.leftMissing) ? r.unit.leftMissing : 0 });
  }
  const leftWords = (k, c, tr) => (k === 1 ? tr('1 {one} was left out because its time or its event answer was missing.', { one: c.one }) : tr('{n} {many} were left out because a time or an event answer was missing.', { n: k, many: c.many }));
  const rowsOf = (pairs, row) => pairs.map(([a, b]) => row(a, italic(b)));
  const report = {
    about: (tid, prim, groups, { tr }) => ({ rank: false, control: '', testThe: tid === 'stratlogrank' ? tr('the stratified log-rank test') : tr('the log-rank test'), testName: tid === 'stratlogrank' ? tr('Stratified log-rank test') : tr('Log-rank test'), units: prim && prim.counts && fin(prim.counts.total) ? prim.counts.total : undefined }),
    pairs: () => [],
    rankWay: () => undefined,
    overall: () => [],
    testRow: (c, nP, { tr }) => (c.test === 'stratlogrank' ? tr('Groups were compared with the log-rank test stratified by what was taken into account (each combination a stratum, the strata added up; two-sided), and hazard ratios were estimated with a Cox model stratified the same way (Efron method for ties, profile-likelihood confidence intervals). Each {one} contributed for as long as it was followed; one still without the event when last seen was censored, not left out', { one: c.one })
      : tr('Survival was described with Kaplan-Meier curves, and the groups were compared over the whole follow-up with the log-rank test (two-sided). Each {one} contributed for as long as it was followed; one still without the event when last seen was censored, not left out. Hazard ratios were estimated with a Cox model (method and interval as given under Effect sizes)', { one: c.one })),
    shapeRow: () => '',
    effectRows: () => [],
    checkName: () => null,
    checkShort: () => null,
    checkOverall: () => [],
    figure: () => ({ rank: false, welchPairs: false }),
    how(c, kit) {
      const { tr } = kit, x = ofReport(c, kit); if (!x) return null;
      return { question: tr('Whether the time to the event differs between the {k} groups', { k: x.k }),
        unit: [tr('Groups and unit'), tr('{k} groups ({list}). The {t} of each {one} and whether the event happened were recorded.', { k: x.k, list: x.gs.map(g => g.name + ' ' + g.n).join(', '), t: lower1(x.time), one: c.one }) + ' ' +
          (c.alone ? tr('Each {one} was {kept} alone; thus, each {one} is the experimental unit', { one: c.one, kept: c.kept }) : tr('How the {many} were housed is not known, so whether one could affect another is not known', { many: c.many }))] };
    },
    /* Figure 1: the Result page's curves (the figure code's 'survival' graph), set out by the report page's panel */
    draw(c, pageW, kit) {
      const { tr, panel } = kit, m = c.plan.measures[0], r = m && c.results[m.key], pr = r && r.primary && r.primary.result, F = kit.root && kit.root.TallyFigures;
      const x = pr && pr.ok ? facts(pr, { groupCol: '', measureCol: m.unit ? m.name + ' (' + m.unit + ')' : m.name, decimals: m.decimals }, '', '') : null, it = x ? item(x, F, tr, { h: 70, w: 116 }) : null;
      return it && typeof panel === 'function' ? panel([it]) : { ok: false, reason: tr('no figure is drawn for this test') };
    },
    section(id, c, kit) {
      const { tr, row, cap } = kit, x = ofReport(c, kit);
      if (!x) return null;
      const pOf = pRep(kit);
      if (id === 'methods') {
        const pl = c.plan, who = c.who, n = Number.isFinite(c.data.entered) ? c.data.entered : x.n + x.left;
        const v = { n, who, latin: pl.latin ? kit.I(pl.latin) : '', ids: c.data.ids || '', k: x.k, groups: kit.list(x.gs.map(g => g.name)) };
        const first = kit.rich(pl.latin && c.data.ids ? '{n} {who} ({latin}; {ids}) were studied, in {k} groups: {groups}.' : pl.latin ? '{n} {who} ({latin}) were studied, in {k} groups: {groups}.' : c.data.ids ? '{n} {who} ({ids}) were studied, in {k} groups: {groups}.' : '{n} {who} were studied, in {k} groups: {groups}.', v);
        const unitS = c.alone ? tr('Each {one} was {kept} alone, so the {one} was the unit of analysis.', { one: c.one, kept: c.kept }) : tr('The analysis treated each row as an independent observation. Check that the rows represent separate experimental units.');
        const used = n > x.n ? tr('{used} of {all} {many} had a time and an event answer and were used; the others are described in the supplementary information.', { used: x.n, all: n, many: c.many }) : tr('All {n} {many} had a time and an event answer and were used.', { n: x.n, many: c.many });
        const again = kit.runsLine(c.data.runs);
        return { id: 'methods', heading: tr('Methods'), paragraphs: [kit.merge([...first, ' ' + [unitS, used].join(' ')])].concat(again ? [again] : []) };
      }
      if (id === 'results') {
        const t = tableData(x, tr), w = words(x, tr, symRep);
        const n = x.left ? tr('{n} {many} were analysed; {left}', { n: x.n, many: c.many, left: leftWords(x.left, c, tr) }) : tr('{n} {many} were analysed.', { n: x.n, many: c.many });
        return { id: 'results', heading: tr('Results'), tables: [{ columns: t.head, rows: t.rows }], paragraphs: [italic(kit.bound([...w, n].join(' '))), tr('How the test was chosen, the checks and the methods are in the supplementary information.')], screenOnly: [1] };
      }
      if (id === 'figure') return { label: tr('Figure 1.'), caption: caption(x, tr) };
      if (id === 'checks') {
        const marked = (Array.isArray(c.data.leftOut) ? c.data.leftOut : []).map(q => tr('{id}: left out, because {why}', { id: q.id || tr('not known'), why: R.reasonOf(q.reason, tr) }));
        const missing = !x.left && !marked.length ? tr('None: all {n} {many} have a time and an event answer, and all were used', { n: x.n, many: c.many })
          : [x.left ? cap(leftWords(x.left, c, tr)) : '', marked.join('; ') + (marked.length ? '.' : ''), tr('The analysis used the {n} {many} that remain; nothing was filled in or estimated', { n: x.n, many: c.many })].filter(Boolean).join(' ');
        return { id: 'checks', heading: tr('Assumption checks and what was found'), rows: [
          row(tr('Independence'), c.alone ? tr('Each {one} was {kept} alone. No averaging was needed; the {one} is the unit', { one: c.one, kept: c.kept })
            : tr('Not known: how the {many} were housed was not entered. The analysis treats each {one} as one independent value; if they shared a container, the container should be the unit', { many: c.many, one: c.one })),
          row(tr('Censoring'), tr('{n} of {all} {many} were censored. The method assumes that being censored says nothing about when the event would have happened', { n: x.gs.reduce((s, g) => s + g.censored, 0), all: x.n, many: c.many })),
          row(tr('Proportional hazards'), italic(kit.bound(cap(phWords(x, tr, pOf, symRep))))),
          row(tr('Missing values'), missing)] };
      }
      if (id === 'effect') {
        const ci = tr('{l}% CI', { l: pct(x.level) });
        const hr = x.each.map(q => [tr('Hazard ratio, {b} against {a}', { b: x.gs[q.of[0]].name, a: x.gs[q.of[1]].name }),
          fin(q.estimate) ? ratio(q.estimate) + (hrCi(q, tr) ? ' (' + ci + ' ' + hrCi(q, tr) + (x.adjusted ? '; ' + tr('Bonferroni-adjusted for the {n} comparisons', { n: x.each.length }) : '') + ')' : '') : tr('not estimated')]);
        return { id: 'effect', heading: tr('Effect sizes'), rows: rowsOf([...hr, ...(hr.length ? [[tr('Hazard ratio method'), hrMethod(x, tr)]] : []), ...rmstRows(x, tr, pOf, symRep).map(r => [r[0], kit.bound(r[1])])], row) };
      }
      if (id === 'data') {
        const e = Number.isFinite(c.data.entered) ? c.data.entered : null;
        return { id: 'data', heading: tr('Data used'), rows: [row(cap(c.many), e == null ? tr('{n} analysed; how many were entered is not known', { n: x.n })
          : tr('{e} entered{ids}; {used} with a time and an event answer analysed', { e, ids: c.data.ids ? tr(' ({ids})', { ids: c.data.ids }) : '', used: e === x.n ? tr('all {n}', { n: x.n }) : String(x.n) }))] };
      }
      return null;
    },
  };

  R.register({ id: 'survival', tests: TESTS, names: NAMES, fits, runs, view, details, input, plans, named, planWords, planCompares, planCount, plannedAs, gather, screen, report });
})(typeof window !== 'undefined' ? window : globalThis);
