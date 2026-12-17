// Four more tests of the time to an event (job stats-g12-s1, 11 Dec 2026; rows 12.6 to 12.9 of docs/STATS-PROGRESS.md), each picked from the list (listOnly):
//   logrank-trend        three or more groups in an order the user states: the log-rank test for a trend across them (engine door logrank-trend, scores 1, 2, 3 ...
//                        equally spaced, plain log-rank weights), with the Kaplan-Meier curves
//   weighted-logrank     two or more groups: Gehan-Breslow, Tarone-Ware or Peto-Peto weights, chosen by the user (engine door weighted-logrank), with the curves
//   life_table           one sample: the actuarial (Cutler-Ederer) life table on intervals of a width the user types (engine door life_table)
//   parametric-survival  one sample: Weibull, exponential, log-normal or log-logistic by maximum likelihood (engine door parametric-survival), the time by which a
//                        chosen share have had the event with its likelihood-ratio 95% CI (parametric-survival-quantile), and the observed positions against the fitted
//                        curve (probability-plot-positions for complete data, the Kaplan-Meier curve of the one sample when some times are censored)
// The hand-over (handover.js g12Surv) reads the sheet: one row per unit, rows that share a unit refused, the event as yes or no (never guessed), times above zero.
// Numbers come only from the engine; the curves of the two group tests are the Kaplan-Meier screen's own figure. MIT License, Copyright (c) 2026 Daniel Brady.
(function (root) {
  'use strict';
  const R = root.TallyResultFamilies || (typeof module === 'object' && module.exports && typeof require === 'function' ? require('./registry.js') : null);
  if (!R) return;
  const V = { input: { kind: 'variables' }, extra: [], report: true };
  const IDS = ['logrank-trend', 'weighted-logrank', 'life_table', 'parametric-survival'];
  const TESTS = Object.fromEntries(IDS.map(id => [id, V]));
  const NAMES = { 'logrank-trend': 'Log-rank test for a trend across ordered groups', 'weighted-logrank': 'Weighted log-rank test', life_table: 'Life table', 'parametric-survival': 'Parametric survival model' };
  const GROUPED = ['logrank-trend', 'weighted-logrank'];
  const WEIGHTS = { 'gehan-breslow': 'Gehan-Breslow', 'tarone-ware': 'Tarone-Ware', 'peto-prentice': 'Peto-Peto' };
  const FAMILIES = { weibull: 'Weibull', exponential: 'Exponential', lognormal: 'Log-normal', loglogistic: 'Log-logistic' };
  const SHARES = ['0.01', '0.05', '0.1', '0.25', '0.5'];
  const GRID = [0.01, 0.02, 0.05, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 0.95];
  const MOST_BREAKS = 100;
  const NUMERIC = /^\s*[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?\s*$/, YN = ['yes', 'no', '1', '0', 'true', 'false'];
  const fin = v => typeof v === 'number' && Number.isFinite(v);
  const rec = v => v !== null && typeof v === 'object' && !Array.isArray(v);
  const bare = s => String(s == null ? '' : s).replace(/\s*\([^)]*\)\s*$/, '').trim();
  const unitOf = s => { const m = /\(([^)]*)\)\s*$/.exec(String(s == null ? '' : s)); return m ? m[1].trim() : ''; };
  const cut = (s, n) => { s = String(s); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
  const sig = (v, k = 3) => { if (!fin(v)) return ''; if (v === 0) return '0'; const a = Math.abs(v); return (a >= 1e-4 && a < 1e15 ? String(Number(v.toPrecision(k))) : v.toPrecision(k)).replace(/-/g, '−'); };
  const pct = v => (fin(v) ? String(Number((v * 100).toPrecision(3))) : '');
  const hasCi = c => Array.isArray(c) && c.length === 2 && c.every(fin);
  const NB = ' ';
  /* the engine's refusals, under codes the adapter words (engine-adapter.js REASON_WORDS) */
  const REASONS = { group_order_needed: 'sv_order_not_the_groups', order_does_not_match_groups: 'sv_order_not_the_groups', no_events: 'sv_no_events', one_group: 'sv_one_group', group_never_at_risk_at_an_event_time: 'sv_group_never_at_risk',
    zero_variance: 'sv_not_computable', variance_singular: 'sv_not_computable', scores_not_usable: 'sv_not_computable', not_computable: 'sv_not_computable', too_few_rows: 'sv_too_few_rows',
    'too-few-failures': 'sv_too_few_events', 'times-all-equal': 'sv_times_all_equal', 'not-converged': 'sv_not_converged', 'information-not-positive-definite': 'sv_not_converged', 'estimate-not-finite': 'sv_not_converged',
    'effects-not-estimable': 'sv_not_converged', 'time-not-positive': 'sv_time_not_positive', 'several-rows-per-unit': 'sv_rows_share_units', too_many_intervals: 'sv_too_many_intervals', breaks_not_increasing: 'sv_width_missing' };

  /* ---------------- the engine ---------------- */
  async function runs(A, id, input, options, unit, call) {
    const o = options || {}, fitOpt = Object.assign({}, o); delete fitOpt.share;   /* the share is the quantile's, not the fit's */
    const primary = Object.assign(await call(A, id, input, fitOpt), { test: id }), q = primary.result;
    if (q && q.ok === false && REASONS[q.reason]) { primary.result = Object.assign({}, q, { reason: REASONS[q.reason], engineReason: q.reason }); return { primary, robustness: [], power: null, means: [] }; }
    if (!q || !q.ok) return { primary, robustness: [], power: null, means: [] };
    const keep = async (test, inp, opt) => { try { const r = await call(A, test, inp, opt); return r.result && r.result.ok ? r.result : null; } catch (e) { return null; } };
    /* the curves: the Kaplan-Meier screen's own engine door, so its figure draws them */
    if (GROUPED.includes(id)) primary.km = await keep('kaplanmeier', input, { order: o.order, curve: true });
    if (id === 'parametric-survival') {
      const base = fitOpt;
      primary.quantile = await keep('parametric-survival-quantile', input, Object.assign({}, base, { p: Number(o.share) }));
      primary.curve = [];
      for (const p of GRID) { const r = await keep('parametric-survival-quantile', input, Object.assign({}, base, { p })); if (r && fin(r.estimate)) primary.curve.push({ p, t: r.estimate }); }
      const complete = input.event.every(e => e === 1 || e === true);
      primary.positions = complete ? await keep('probability-plot-positions', { times: input.time, events: input.event }, {}) : null;
      /* censored: the kaplanmeier door needs two groups, so the observed points are the engine's life table on 10 equal intervals (survival at the end of each) */
      const top = input.time.reduce((m, v) => (v > m ? v : m), 0);
      primary.actuarial = complete || !(top > 0) ? null : await keep('life_table', { time: input.time, event: input.event, breaks: Array.from({ length: 10 }, (_, i) => Number((i * top / 10).toPrecision(12))) }, {});
    }
    return { primary, robustness: [], power: null, means: [] };
  }
  function fits(id, input) {
    if (!rec(input) || !Array.isArray(input.time) || !Array.isArray(input.event) || input.time.length !== input.event.length) return 'test_not_in_adapter';
    if (GROUPED.includes(id)) return Array.isArray(input.group) && input.group.length === input.time.length ? null : 'test_not_in_adapter';
    if (id === 'life_table') return Array.isArray(input.breaks) ? null : 'test_not_in_adapter';
    return null;
  }
  /* what the result keeps of the input: each group's times and events, or the one sample */
  function input(b) {
    const x = b.input, g = (b.unit && b.unit.design) || {}, order = (b.options && b.options.order) || (Array.isArray(x.group) ? [...new Set(x.group.map(String))] : [g.measure || '']);
    const of = n => x.time.map((v, i) => (!Array.isArray(x.group) || String(x.group[i]) === n ? i : -1)).filter(i => i >= 0);
    return { groups: order.map(n => ({ name: n, values: of(n).map(i => x.time[i]), events: of(n).map(i => (x.event[i] ? 1 : 0)) })), missing: order.map(n => ({ name: n, count: 0 })) };
  }
  const perUnit = () => 1;
  const plans = c => (c.factors === 'one' || !c.factors) && !c.summary && !c.slope && !c.start && !c.sexWithin && !c.log && !c.reps && !c.period && !c.mixed && !c.family;
  const named = (id, c) => [String((c && c.name) || '')];
  const nameOf = (id, tr) => (NAMES[id] ? tr(NAMES[id]) : '');
  const planWords = (id, o, tr) => ({ 'logrank-trend': tr('Log-rank test for a trend across the groups in the order you give, two-sided'), 'weighted-logrank': tr('Weighted log-rank test of the groups, with the weighting you choose, two-sided'),
    life_table: tr('Life table on intervals of the width you choose'), 'parametric-survival': tr('Survival model of the distribution you choose, with the time by which a share you choose have had the event') }[id] || '');
  const planCompares = () => ({ control: '', pairs: 1 });
  const planCount = (id, { alpha }, tr) => (GROUPED.includes(id) ? { level: tr('Significance level {a}, one test of all the groups', { a: alpha }), comparisons: tr('One test') } : { level: tr('No test: an estimate'), comparisons: tr('No comparison') });
  const ASKS = ['sv_order_missing', 'sv_order_not_the_groups', 'sv_weight_missing', 'sv_width_missing', 'sv_width_too_wide', 'sv_too_many_intervals', 'sv_family_missing', 'sv_share_missing'];
  const asks = code => ASKS.includes(code);
  const plannedAs = (an, pr) => !!pr && pr.ok === true && !!an && pr.analysis === an.id;

  /* ---------------- the datasheet ---------------- */
  const choiceOf = a => (a && a.flow && a.flow.choice) || {};
  const eventCol = labels => (labels && Array.isArray(labels.cols) ? labels.cols.findIndex(c => c && c.role === 'event') : -1);
  function gather({ t, X, a, labels, picks, test }, { tr, PL, root: W }) {
    const id = test, cols = t.cols.map(c => ({ name: c.name, cells: c.cells.slice(0, t.rows) })), c = Object.assign({}, choiceOf(a), picks || {});
    const w = W.TallyHandover.find({ cols, labels, options: {} }), je = eventCol(labels);
    if (!w.ok || w.measure < 0 || je < 0) return { reason: tr('Mark a time column and a column that says whether the event happened.') };
    const grouped = GROUPED.includes(id), jg = w.group, jt = w.measure, idc = w.id;
    if (grouped && jg < 0) return { reason: tr('Mark a group column, a time column and a column that says whether the event happened.') };
    const cell = (j, r) => String(t.cols[j].cells[r] == null ? '' : t.cols[j].cells[r]).trim(), rows = [];
    let noTime = 0;
    for (let r = 0; r < t.rows; r++) {
      const g = grouped ? cell(jg, r) : '', x = cell(jt, r), e = cell(je, r);
      if (!g && !x && !e) continue;
      const lab = (labels.sheet.left || []).find(q => q.row === r && (q.col === undefined || q.col === jt || q.col === je || (idc >= 0 && q.col === idc)));
      const mk = X.mark(t, r, jt) || X.mark(t, r, je) || (idc >= 0 ? X.mark(t, r, idc) : null) || (lab ? { kind: 'out', text: lab.text || '' } : null), live = !(mk && (mk.kind === 'out' || mk.kind === 'died'));
      if (live && e && !x && (!grouped || g)) noTime++;
      rows.push({ row: r, id: idc >= 0 ? cell(idc, r) : String(r + 1), group: g, value: x && e && (!grouped || g) ? x + '\t' + e : '', holder: '', mark: live ? null : mk });
    }
    const seen = [...new Set(rows.filter(q => !q.mark && q.value !== '').map(q => q.group).filter(Boolean))], head = X.header(t, jt);
    return { sheet: { cols, labels }, rows, order: seen, measure: head[0], unit: head[3], unitShort: PL().unitShort(head[3]), groupCol: grouped ? t.cols[jg].name : '', measureCol: t.cols[jt].name, decimals: R.places(X, t, jt), others: [], holder: '',
      eventCol: t.cols[je].name, unitCol: idc >= 0 ? t.cols[idc].name : '', noTime, groupMarked: !grouped && jg >= 0, levels: seen,
      picks: { trendOrder: Array.isArray(c.trendOrder) ? c.trendOrder.map(v => String(v)) : [], survWeight: WEIGHTS[c.survWeight] ? c.survWeight : '', lifeWidth: fin(c.lifeWidth) && c.lifeWidth > 0 ? c.lifeWidth : null,
        survFamily: FAMILIES[c.survFamily] ? c.survFamily : '', survShare: SHARES.includes(c.survShare) ? c.survShare : '' } };
  }

  /* ---------------- the "You chose" page ---------------- */
  const rowId = (key, t) => { let h = 5381; for (const ch of key + '|' + t) h = ((h * 33) ^ ch.charCodeAt(0)) >>> 0; return 'sv-chk-' + h.toString(36); };
  /* the rows the hand-over will use: not marked, with a time and an event answer (and a group for the group tests) */
  const liveOf = d => d.rows.filter(r => !r.mark && r.value !== '');
  function problems(d, id, tr) {
    const out = [], live = liveOf(d), vs = live.map(r => r.value.split('\t')), grouped = GROUPED.includes(id);
    if (!live.length && !d.noTime) return out;
    if (d.groupMarked) out.push(['', tr('The sheet has a group column; this test describes one sample, so remove the group mark first.')]);
    if (vs.some(v => !NUMERIC.test(v[0]))) out.push(['', tr('Times must be numbers.')]);
    else if (vs.some(v => (id === 'parametric-survival' ? !(Number(v[0]) > 0) : !(Number(v[0]) >= 0)))) out.push(['', id === 'parametric-survival' ? tr('Times must be above zero; this model works on the log of the time.') : tr('Times must be zero or above.')]);
    if (d.noTime) out.push(['', tr('Some units have an event answer but no time.')]);
    if (vs.some(v => !YN.includes(v[1].toLowerCase()))) out.push(['', tr('The event must be answered yes or no.')]);
    else if (live.length && !vs.some(v => ['yes', '1', 'true'].includes(v[1].toLowerCase()))) out.push(['', tr('No unit had the event.')]);
    if (grouped && d.levels.length < 2) out.push(['', tr('At least 2 groups are needed.')]);
    if (grouped && d.levels.length > 30) out.push(['', tr('More than 30 groups; these tests are checked for up to 30.')]);
    return out;
  }
  const maxTime = d => liveOf(d).map(r => Number(r.value.split('\t')[0])).filter(fin).reduce((m, v) => (v > m ? v : m), 0);
  const nBreaks = (d, w) => Math.floor(maxTime(d) / w) + 1;
  function screen(d, an, { tr, el, list, PL }) {
    const id = an && an.id, live = liveOf(d), grouped = GROUPED.includes(id), P = d.picks, s = PL().subj({}), ev = r => ['yes', '1', 'true'].includes(r.value.split('\t')[1].toLowerCase());
    const bad = problems(d, id, tr).map(([n, t]) => [n, t, rowId(n, t)]), general = bad[0] ? bad[0][2] : null;
    const pick = (label, field, value, options, save, slot) => el('p', {}, el('label', { class: 'doeo' }, el('span', { text: label }), ' ',
      el('select', { 'aria-label': label, 'data-field': field, 'data-slot': slot === undefined ? null : String(slot), 'aria-invalid': null, 'aria-describedby': null, onchange: e => save(field, e.currentTarget, slot) },
        [el('option', { value: '', text: tr('Choose') })].concat(options.map(([v, t]) => el('option', { value: v, text: t, selected: v === value ? true : null }))))));
    const k = d.levels.length, unitName = unit => (unit ? ' (' + unit + ')' : '');
    const order = Array.from({ length: k }, (_, i) => P.trendOrder[i] && d.levels.includes(P.trendOrder[i]) ? P.trendOrder[i] : '');
    const orderOk = id === 'logrank-trend' && k >= 2 && order.every(Boolean) && new Set(order).size === k;
    const widthBad = id === 'life_table' && P.lifeWidth !== null && (nBreaks(d, P.lifeWidth) < 2 ? tr('The width is larger than the longest time, so there is only one interval.') : nBreaks(d, P.lifeWidth) > MOST_BREAKS ? tr('That width gives more than {k} intervals.', { k: MOST_BREAKS }) : '');
    const more = save => {
      const one = (field, node) => save({ [field]: node.value || null }), orderSave = (field, node) => { const fs = node.closest('[data-design]'); save({ trendOrder: [...fs.querySelectorAll('select[data-field="trendOrder"]')].map(x => x.value || '') }); };
      if (id === 'logrank-trend') return el('div', { 'data-design': 'survivaltests' }, ...Array.from({ length: k }, (_, i) => pick(i === 0 ? tr('Lowest group') : i === k - 1 ? tr('Highest group') : tr('Group {i} in the order', { i: i + 1 }),
        'trendOrder', order[i], d.levels.filter(g => g === order[i] || !order.includes(g)).map(g => [g, cut(g, 40)]), orderSave, i)));
      if (id === 'weighted-logrank') return el('div', { 'data-design': 'survivaltests' }, pick(tr('Weighting'), 'survWeight', P.survWeight, Object.keys(WEIGHTS).map(w => [w, tr(WEIGHTS[w])]), one));
      if (id === 'life_table') return el('div', { 'data-design': 'survivaltests' }, el('p', {}, el('label', { class: 'doeo' }, el('span', { text: tr('Width of each interval') + unitName(d.unitShort || d.unit) }), ' ',
        el('input', { type: 'number', min: '0', step: 'any', inputmode: 'decimal', 'data-field': 'lifeWidth', 'aria-label': tr('Width of each interval'), value: P.lifeWidth === null ? '' : String(P.lifeWidth),
          onchange: e => { const v = e.currentTarget.value.trim(), n = Number(v); save({ lifeWidth: v === '' || !Number.isFinite(n) || n <= 0 ? null : n }); } }))));
      return el('div', { 'data-design': 'survivaltests' }, pick(tr('Distribution'), 'survFamily', P.survFamily, Object.keys(FAMILIES).map(f => [f, tr(FAMILIES[f])]), one),
        pick(tr('Share that have had the event'), 'survShare', P.survShare, SHARES.map(v => [v, pct(Number(v)) + '%']), one));
    };
    const want = (ok, text, key) => (ok ? [] : [[false, text, rowId(key, text)]]);
    const wanted = id === 'logrank-trend' ? want(orderOk, tr('Order of the groups: not chosen'), 'order') : id === 'weighted-logrank' ? want(!!P.survWeight, tr('Weighting: not chosen'), 'weight')
      : id === 'life_table' ? want(P.lifeWidth !== null && !widthBad, widthBad || tr('Width of each interval: not chosen'), 'width') : want(!!P.survFamily && !!P.survShare, tr('Distribution and share: not both chosen'), 'family');
    const ready = !bad.length && !wanted.length && live.length > 0;
    const per = g => live.filter(r => r.group === g), heads = grouped ? [tr('Groups'), 'n', tr('Events'), tr('Left out')] : [tr('Time'), 'n', tr('Events'), tr('Left out')];
    const out = d.rows.filter(r => r.mark && r.mark.kind === 'out').length + d.rows.filter(r => r.mark && r.mark.kind === 'died').length;
    const cells = grouped ? [(orderOk ? order : d.levels).join(', '), list((orderOk ? order : d.levels).map(g => String(per(g).length))), list((orderOk ? order : d.levels).map(g => String(per(g).filter(ev).length))), out ? String(out) : tr('None')]
      : [d.measureCol, String(live.length), String(live.filter(ev).length), out ? String(out) : tr('None')];
    return { card: nameOf(id, tr), title: nameOf(id, tr), heads, cells, more, ready,
      checks: (ready ? [[true, tr('Event: {c}, answered yes or no', { c: d.eventCol })]] : bad.map(b => [false, b[1], b[2]]).concat(wanted))
        .concat([(() => { const ids = live.map(r => r.id).filter(Boolean), t = d.unitCol ? tr('One row per {u}', { u: bare(d.unitCol) }) : tr('Each row taken as one {one}', { one: s.one }); return [!d.unitCol || new Set(ids).size === ids.length, t, rowId('unit', t)]; })()]) };
  }

  /* ---------------- the facts of a result ---------------- */
  function facts(pr, T, unit, measure) {
    const g = (unit && unit.design) || {}, m = String(measure || g.measure || '');
    return { pr, T, unit: unit || {}, g, n: unit && fin(unit.n) ? unit.n : 0, time: R.lowName(bare(m)), u: unitOf(m), assumed: !!g.assumed, groups: Array.isArray(g.counts) ? g.counts : [] };
  }
  function read(p, kit) {
    const Rs = p.result;
    return Object.assign(facts(Rs.primary.result, Rs.primary.test, (Rs.handover && Rs.handover.unit) || {}, Rs.data.measureCol), { s: kit && kit.PL ? kit.PL().subj((p.plan && p.plan.answers) || {}) : null, km: Rs.primary.km || null, ex: Rs.primary, D: Rs.data });
  }
  const oneMany = (x, tr) => ({ one: (x.s && x.s.one) || tr('unit'), many: (x.s && x.s.many) || tr('units') });
  const wordsFor = (w, tr) => ({ 'gehan-breslow': tr('Gehan-Breslow weights each event time by the number still at risk, which also falls as units are censored, so differences early on count most.'),
    'tarone-ware': tr('Tarone-Ware weights each event time by the square root of the number still at risk, so differences early on count more, less steeply than Gehan-Breslow.'),
    'peto-prentice': tr('Peto-Peto weights each event time by the pooled survival estimate there, so differences count less as survival falls and early differences count more.') }[w] || '');
  const nameW = (w, tr) => tr(WEIGHTS[w] || w), detailW = (w, tr) => (w === 'peto-prentice' ? tr('Peto-Peto (Prentice)') : nameW(w, tr));
  const counts = (x, tr) => x.groups.map(q => q.group + ' (n' + NB + '=' + NB + q.n + ', ' + tr('{e} events', { e: q.events }) + ')').join(', ');
  const orderWords = x => (x.g.order || []).join(' < ');
  const dec = (x, v) => (fin(v) ? String(Number(v.toFixed(Math.min(4, (x.D && x.D.decimals) || 0) + 1))) : '');
  const unitHead = (x, tr, what) => (x.u ? tr('{w} ({u})', { w: what, u: x.u }) : what);

  function cautions(x, tr) {
    const out = [], pr = x.pr, u = oneMany(x, tr), w = Array.isArray(pr.warnings) ? pr.warnings : [];
    if (x.assumed) out.push(tr('No id column was given, so each row is taken as a different {one}; repeated events of one {one} are not independent and would make the result look more certain than it is.', u));
    out.push(tr('Only the first event of a {one} can be used here; other kinds of event that stop the one you chose (competing events) are not handled by this test and are treated as censored, which is not the same as the event never happening.', u));
    out.push(tr('Censoring is assumed to say nothing about when the event would have happened.'));
    if (w.includes('near_equal_times_treated_as_tied')) out.push(tr('Some times differ only by rounding and were treated as tied.'));
    if (GROUPED.includes(x.T)) {
      const few = x.groups.filter(q => q.events < 5);
      if (few.length) out.push(tr('{g}: fewer than 5 events, so the test has little to go on there.', { g: few.map(q => q.group).join(', ') }));
    }
    if (x.T === 'logrank-trend') out.push(tr('A trend test looks only for a steady rise or fall along the order you gave, with equal steps between groups; groups that rise and then fall can give a large P value.'));
    if (x.T === 'weighted-logrank') out.push(tr('Choose the weighting before looking at the data; if the curves cross, the weightings can disagree.'));
    if (x.T === 'life_table') out.push(tr('Units censored in an interval are counted as at risk for half of it; the last interval has no end, so it has no density or hazard.'));
    if (x.T === 'parametric-survival') {
      if (w.includes('fewer_than_5_failures')) out.push(tr('Fewer than 5 units had the event, so the estimates are very uncertain.'));
      if (w.includes('likelihood_ratio_limit_not_found')) out.push(tr('A limit of the interval could not be found; the end shown as open may be reached with more data.'));
      out.push(tr('The fit assumes the {f} distribution; the figure shows how closely it follows the observed units, and no single number says the distribution is right.', { f: tr(FAMILIES[x.g.family] || x.g.family || '') }));
      if (x.ex && x.ex.quantile && fin(x.ex.quantile.estimate) && fin(x.g.maxTime) && x.ex.quantile.estimate > x.g.maxTime) out.push(tr('The time for {s}% lies beyond the longest time observed ({t}); it is the chosen distribution carried past the data, not something observed.', { s: pct(x.g.share), t: dec(x, x.g.maxTime) + (x.u ? ' ' + x.u : '') }));
      if (x.ex && x.ex.quantile && fin(x.ex.quantile.estimate) && fin(x.g.minTime) && x.ex.quantile.estimate < x.g.minTime) out.push(tr('The time for {s}% lies before the shortest time observed ({t}); it is the chosen distribution carried back past the data, not something observed.', { s: pct(x.g.share), t: dec(x, x.g.minTime) + (x.u ? ' ' + x.u : '') }));
      if (!(x.ex && (x.ex.actuarial || x.ex.positions))) out.push(tr('The observed curve could not be drawn.'));
    }
    return out;
  }
  function wordsOf(x, tr, pOf) {
    const pr = x.pr, po = pOf || (p => R.P.eq(p));
    const yes = fin(pr.p) && pr.p < (pr.alpha || x.g.alpha || 0.05);
    if (x.T === 'logrank-trend') return [R.sciLine(yes ? tr('Survival showed a significant trend across {o}, in the order given', { o: x.g.order.join(', ') }) : tr('There was no significant trend in survival across {o}, in the order given', { o: x.g.order.join(', ') }), '(' + tr('log-rank test for trend: χ²({df}) = {c}, {p}', { df: pr.df, c: sig(pr.statistic), p: po(pr.p) }) + ')')];
    if (x.T === 'weighted-logrank') return [R.sciLine(x.groups.length === 2 ? (yes ? tr('Survival differed between the two groups') : tr('Survival did not differ significantly between the two groups')) : yes ? tr('Survival differed among the {k} groups', { k: x.groups.length }) : tr('Survival did not differ significantly among the {k} groups', { k: x.groups.length }), '(' + tr('log-rank test with {w} weights: χ²({df}) = {c}, {p}', { w: nameW(x.g.weight, tr), df: pr.df, c: sig(pr.statistic), p: po(pr.p) }) + ')')];
    if (x.T === 'life_table') return [fin(pr.medianSurvival) ? tr('Median {t} was {m}{u}, interpolated within the interval where survival crosses 0.5.', { t: x.time, m: dec(x, pr.medianSurvival), u: x.u ? ' ' + x.u : '' }) : tr('Survival did not fall below 0.5 within the closed intervals, so the median was not reached.')];
    const q = x.ex && x.ex.quantile, f = tr(FAMILIES[x.g.family] || '');
    if (!q || !fin(q.estimate)) return [tr('{f} model fitted; the time for the chosen share could not be estimated.', { f })];
    const end = v => (fin(v) ? sig(v) : tr('open'));
    return [tr('Under the {f} model, the estimated time by which {s}% had the event was {t}{u} (95% CI {a} to {b}).', { f, s: pct(x.g.share), t: sig(q.estimate), u: x.u ? ' ' + x.u : '', a: end(q.lr && q.lr.lower), b: end(q.lr && q.lr.upper) })];
  }
  function tableOf(x, tr) {
    const pr = x.pr;
    if (x.T === 'logrank-trend') return { head: [x.g.groupCol || tr('Group'), 'n', tr('Events'), tr('Expected events')], rows: pr.groups.map(g => [g.group, String(g.n), String(g.observed), sig(g.expected)]) };
    if (x.T === 'weighted-logrank') return { head: [x.g.groupCol || tr('Group'), 'n', tr('Events'), tr('Expected events')], rows: pr.groups.map(g => [g.group, String(g.n), String(g.observed), sig(g.expected)]) };
    if (x.T === 'life_table') return { head: [unitHead(x, tr, tr('Interval')), tr('Entering'), tr('Withdrawn'), tr('Events'), tr('Survival at end')], rows: pr.intervals.map((r, i, a) => [i < a.length - 1 ? dec(x, r.start) + ' to ' + dec(x, a[i + 1].start) : dec(x, r.start) + ' +', String(r.entering), String(r.withdrawn), String(r.events), sig(r.cumulativeSurvival)]) };
    const q = x.ex && x.ex.quantile, sc = pr.scale || {}, rows = [];
    if (q) rows.push([tr('Time by which {s}% had the event', { s: pct(x.g.share) }), sig(q.estimate), (q.lr && fin(q.lr.lower) ? sig(q.lr.lower) : tr('open')) + ' ' + tr('to') + ' ' + (q.lr && fin(q.lr.upper) ? sig(q.lr.upper) : tr('open'))]);
    if (fin(pr.shape)) rows.push([tr('Shape'), sig(pr.shape), pr.family === 'exponential' ? '' : sig(sc.lr && sc.lr.upper ? 1 / sc.lr.upper : null) + ' ' + tr('to') + ' ' + sig(sc.lr && sc.lr.lower ? 1 / sc.lr.lower : null)]);
    else if (fin(sc.value)) rows.push([tr('σ (scale of log time)'), sig(sc.value), sig(sc.lr && sc.lr.lower) + ' ' + tr('to') + ' ' + sig(sc.lr && sc.lr.upper)]);
    return { head: [tr('Quantity'), tr('Estimate'), tr('95% CI')], rows };
  }
  const tableEl = (el, t) => el('table', { class: 'rtab sv' }, el('thead', {}, el('tr', {}, t.head.map(h => el('th', { text: h })))), el('tbody', {}, t.rows.map(r => el('tr', {}, r.map((c, i) => el(i ? 'td' : 'th', { text: c, class: i ? 'nw' : null }))))));
  function estRows(x, tr) {
    const pr = x.pr;
    if (x.T === 'logrank-trend') return [[tr('Statistic'), 'χ²(1) = ' + sig(pr.statistic)], [tr('P'), R.P.text(pr.p)], [tr('z'), sig(pr.z)], [tr('Scores'), pr.scores.join(', ')], [tr('Weights'), tr('log-rank (every event time counts equally)')]];
    if (x.T === 'weighted-logrank') return [[tr('Statistic'), 'χ²(' + pr.df + ') = ' + sig(pr.statistic)], [tr('P'), R.P.text(pr.p)], [tr('Weighting'), detailW(x.g.weight, tr) + '. ' + wordsFor(x.g.weight, tr)]].concat(fin(pr.z) ? [[tr('z'), sig(pr.z)]] : []);
    if (x.T === 'life_table') return [[tr('Interval width'), dec(x, x.g.width) + (x.u ? ' ' + x.u : '')], [tr('Median'), fin(pr.medianSurvival) ? dec(x, pr.medianSurvival) : tr('not reached')]];
    const sc = pr.scale || {};
    return [[tr('Distribution'), tr(FAMILIES[pr.family] || pr.family)], [tr('Units, events'), pr.n + ', ' + pr.events], [tr('σ (scale of log time)'), sig(sc.value)], [tr('Log-likelihood'), sig(pr.logLik, 5)]]
      .concat(fin(pr.characteristicLife) ? [[tr('Characteristic life'), sig(pr.characteristicLife)]] : []);
  }

  /* ---------------- the figure ---------------- */
  const esc = s => String(s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f￾￿]|[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g, '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const INK = '#1d2b3a', BLUE = '#0072B2', ORANGE = '#D55E00';
  const T = (px, py, t, o) => '<text x="' + px.toFixed(1) + '" y="' + py.toFixed(1) + '" font-size="13" fill="' + INK + '"' + (o || '') + '>' + esc(t) + '</text>';
  const ticks = hi => { const raw = hi / 5, mag = Math.pow(10, Math.floor(Math.log10(raw || 1))), st = [1, 2, 5, 10].map(k => k * mag).find(v => v >= raw) || mag, out = []; for (let v = 0; v <= hi + 1e-9; v += st) out.push(Number(v.toPrecision(12))); return out; };
  function chart(x, tr, steps, dots, curve) {
    const W = 420, H = 320, L = 64, Rm = 14, Tp = 14, B = 52, top = steps.concat(dots, curve).reduce((m, q) => (q[0] > m ? q[0] : m), 1e-9) * 1.03;
    const X = v => L + v / top * (W - L - Rm), Y = v => H - B - v * (H - B - Tp);
    let s = '<line x1="' + L + '" x2="' + (W - Rm) + '" y1="' + (H - B) + '" y2="' + (H - B) + '" stroke="' + INK + '"/><line x1="' + L + '" x2="' + L + '" y1="' + Tp + '" y2="' + (H - B) + '" stroke="' + INK + '"/>';
    for (const v of ticks(top)) s += '<line x1="' + X(v).toFixed(1) + '" x2="' + X(v).toFixed(1) + '" y1="' + (H - B) + '" y2="' + (H - B + 5) + '" stroke="' + INK + '"/>' + T(X(v), H - B + 19, String(v), ' text-anchor="middle"');
    for (const v of [0, 0.25, 0.5, 0.75, 1]) s += '<line x1="' + (L - 5) + '" x2="' + L + '" y1="' + Y(v).toFixed(1) + '" y2="' + Y(v).toFixed(1) + '" stroke="' + INK + '"/>' + T(L - 8, Y(v) + 4, String(v), ' text-anchor="end"');
    s += T((L + W - Rm) / 2, H - 6, cut(R.cap1(x.u ? x.time + ' (' + x.u + ')' : x.time), 56), ' text-anchor="middle"') + '<text transform="translate(14 ' + ((Tp + H - B) / 2).toFixed(1) + ') rotate(-90)" text-anchor="middle" font-size="13" fill="' + INK + '">' + esc(tr('Proportion event-free')) + '</text>';
    const line = (pts, c, o) => (pts.length > 1 ? '<polyline fill="none" stroke="' + c + '" stroke-width="2"' + (o || '') + ' points="' + pts.map(q => X(q[0]).toFixed(1) + ',' + Y(q[1]).toFixed(1)).join(' ') + '"/>' : '');
    if (steps.length) { const pts = []; steps.forEach((q, i) => { if (i) pts.push([q[0], steps[i - 1][1]]); pts.push(q); }); s += line(pts, INK); }
    for (const q of dots) s += '<circle cx="' + X(q[0]).toFixed(1) + '" cy="' + Y(q[1]).toFixed(1) + '" r="3.5" fill="#fff" stroke="' + INK + '" stroke-width="1.5"/>';
    s += line(curve, BLUE);
    return '<svg viewBox="0 0 ' + W + ' ' + H + '" font-family="Lexend,sans-serif" role="img" aria-label="' + esc(tr('Survival curve of {t}', { t: x.time })) + '">' + s + '</svg>';
  }
  function figureSvg(x, tr) {
    const pr = x.pr;
    if (x.T === 'life_table') {
      /* survival holds level through each interval and drops at its end, to the table's "Survival at end"; the open last interval has no end, so the curve stops at its start */
      const iv = pr.intervals, pts = [];
      if (iv.length && fin(iv[0].start)) { let lvl = 1; pts.push([iv[0].start, 1]); for (let i = 0; i < iv.length - 1; i++) { const e = iv[i + 1].start, sv = iv[i].cumulativeSurvival; if (!fin(e) || !fin(sv)) break; pts.push([e, lvl], [e, sv]); lvl = sv; } }
      return chart(x, tr, [], [], pts);
    }
    const ex = x.ex || {}, steps = [], dots = [];
    if (ex.positions && Array.isArray(ex.positions.points)) for (const q of ex.positions.points) dots.push([q.time, 1 - q.position]);
    else if (ex.actuarial && Array.isArray(ex.actuarial.intervals)) { const a = ex.actuarial.intervals; for (let j = 0; j < a.length - 1; j++) if (fin(a[j + 1].start) && fin(a[j].cumulativeSurvival)) dots.push([a[j + 1].start, a[j].cumulativeSurvival]); }
    return chart(x, tr, steps, dots, [[0, 1]].concat((ex.curve || []).map(q => [q.t, 1 - q.p]).sort((a, b) => a[0] - b[0])));
  }
  const capOf = (x, tr) => {
    if (x.T === 'life_table') return tr('Life table: proportion event-free, level through each interval of width {w}{u} and dropping at its end to the survival at end shown in the table (n = {n}, {e} events).', { w: dec(x, x.g.width), u: x.u ? ' ' + x.u : '', n: x.n, e: x.g.events });
    return tr('{f} model (line) against the observed units ({how}; n = {n}, {e} events). A line that follows the points is a fit that looks reasonable; it does not show the distribution is right.', { f: tr(FAMILIES[x.g.family] || ''), n: x.n, e: x.g.events,
      how: x.ex && x.ex.positions ? tr('circles, median-rank positions of the times, none censored') : tr('circles, survival at the end of each of 10 equal intervals from the life table') });
  };
  const kmView = (p, kit, x) => {
    const K = R.of && R.of('kaplanmeier');
    if (!x.km || !K || typeof K.view !== 'function') return null;
    const F = root.TallyFigures, HUES = F && F.make && F.make.HUES, k = Math.max(1, x.groups.length);
    /* the shared survival graph draws one blue by default; here the groups are told apart by colour (Okabe-Ito, colour-blind safe) as well as by line style, and the names stay 1.2 mm above the axis */
    const figure = Object.assign({ survival: { nameClear: 1.2 } }, HUES ? { colours: HUES.slice(0, Math.min(k, HUES.length)) } : {});
    try {
      const f = K.view({ result: { primary: { result: x.km }, data: x.D }, plan: p.plan, figure }, kit).figure, cap = f && f.querySelector ? f.querySelector('figcaption') : null;
      /* the Kaplan-Meier caption gives n per group; for these tests it also gives the events */
      if (cap && x.groups.length) cap.appendChild(root.document.createTextNode(' ' + kit.tr('Events: {list}.', { list: x.groups.map(q => q.group + ' ' + q.events).join(', ') })));
      return f;
    } catch (e) { return null; }
  };
  function figure(p, x, kit) {
    const { el, tr } = kit;
    if (GROUPED.includes(x.T)) return kmView(p, kit, x) || el('p', { class: 'later-note', text: tr('The curves could not be drawn.') });
    return el('figure', { class: 'rfig' }, el('div', { class: 'svgbox', svg: figureSvg(x, tr) }), el('figcaption', {}, el('b', { text: tr('Figure 1.') + ' ' }), capOf(x, tr)), kit.editLink());
  }

  /* ---------------- the Result page ---------------- */
  function view(p, kit) {
    const { el, tr } = kit, x = read(p, kit), ck = cautions(x, tr);
    return { words: wordsOf(x, tr), table: el('div', {}, tableEl(el, tableOf(x, tr)), ck.length ? el('h3', { class: 'ckh', text: tr('Checks') }) : null, ck.length ? el('ul', { class: 'chk' }, ck.map(t => el('li', { text: t }))) : null), figure: figure(p, x, kit) };
  }
  function how(x, tr) {
    if (x.T === 'logrank-trend') return tr('Log-rank test for trend (Tarone 1975): the observed minus expected events of each group combined with scores 1, 2, 3 ... in the order given, divided by their standard deviation, squared and referred to chi-squared on 1 degree of freedom');
    if (x.T === 'weighted-logrank') return tr('Weighted log-rank test: observed minus expected events at each event time, weighted by the {w} weight, combined over the groups and referred to chi-squared on (groups − 1) degrees of freedom', { w: nameW(x.g.weight, tr) });
    if (x.T === 'life_table') return tr('Actuarial (Cutler-Ederer) life table: units censored in an interval count as at risk for half of it; survival is the product of the interval proportions surviving, with Greenwood standard errors');
    return tr('Accelerated-failure-time model by maximum likelihood, censored times included; the interval of a time is the likelihood-ratio interval (Meeker, Escobar and Pascual 2022)');
  }
  function details(p, kit) {
    const { el, tr, trn, kv } = kit, x = read(p, kit), pr = x.pr, ck = cautions(x, tr), u = oneMany(x, tr);
    const rows = [[tr('Method'), how(x, tr)], [tr('Event'), tr('{c}: yes is the event, no is censored', { c: x.g.eventCol || '' })]].concat(GROUPED.includes(x.T) ? [[tr('Units and events'), counts(x, tr)]] : [], x.T === 'logrank-trend' ? [[tr('Order'), orderWords(x)]] : []);
    let data = [];
    if (x.T === 'life_table') data = [el('h3', { text: tr('Each interval') }), tableEl(el, { head: [unitHead(x, tr, tr('Start')), tr('Exposed'), tr('Proportion terminating'), tr('Survival at end'), tr('Standard error'), tr('Hazard')],
      rows: pr.intervals.map(r => [dec(x, r.start), sig(r.exposed), sig(r.proportionTerminating), sig(r.cumulativeSurvival), sig(r.se), fin(r.hazard) ? sig(r.hazard) : ''] ) })];
    return { data, test: [el('h3', { text: tr('Method') }), kv(rows), el('h3', { text: tr('Estimate') }), kv(estRows(x, tr))].concat(ck.length ? [el('h3', { text: tr('Checks') }), el('ul', { class: 'chk' }, ck.map(t => el('li', { text: t })))] : []),
      analysed: trn(x.n, '1 {one}', '{n} {many}', u), entered: fin(x.unit.rows) ? trn(x.unit.rows, '1 row', '{n} rows') : undefined };
  }

  /* ---------------- the report ---------------- */
  function ofReport(c, kit) {
    const m = c.measures[0], r = kit.R(c, m);
    return Object.assign(facts(r.primary.result, r.primary.test, r.unit || {}, m.unit ? m.name + ' (' + m.unit + ')' : m.name), { mm: m, s: { one: c.one, many: c.many }, km: r.primary.km || null, ex: r.primary, D: { decimals: m.decimals, groupCol: '', measureCol: m.name } });
  }
  const reportDoc = {
    unitWords(c, kit) { const u = c && c.plan && c.plan.unit; return u && u.one ? {} : { one: kit.tr('subject'), many: kit.tr('subjects') }; },
    methodSentence(c, kit, version) {
      const x = ofReport(c, kit), tr = kit.tr, v = { t: version, o: (x.g.order || []).join(', ') };
      switch (c.test || x.T) {
        case 'logrank-trend': return version ? tr('A trend in the time to the event across the groups ({o}, in that order) was tested with the log-rank test for trend in Tally {t}.', v) : tr('A trend in the time to the event across the groups ({o}, in that order) was tested with the log-rank test for trend in Tally.', v);
        case 'weighted-logrank': return version ? tr('The time to the event was compared between the groups with the weighted log-rank test, {w} weights, in Tally {t}.', Object.assign({ w: nameW(x.g.weight, tr) }, v)) : tr('The time to the event was compared between the groups with the weighted log-rank test, {w} weights, in Tally.', Object.assign({ w: nameW(x.g.weight, tr) }, v));
        case 'life_table': return version ? tr('Survival was described by an actuarial life table in Tally {t}.', v) : tr('Survival was described by an actuarial life table in Tally.', v);
        default: return version ? tr('The time to the event was modelled by a {f} distribution fitted by maximum likelihood in Tally {t}.', Object.assign({ f: tr(FAMILIES[x.g.family] || '') }, v)) : tr('The time to the event was modelled by a {f} distribution fitted by maximum likelihood in Tally.', Object.assign({ f: tr(FAMILIES[x.g.family] || '') }, v));
      }
    },
    results(c, kit) {
      const { tr } = kit, x = ofReport(c, kit), t = tableOf(x, tr);
      return { tables: [{ columns: t.head, rows: t.rows }], paragraphs: [kit.bound(wordsOf(x, tr, v => { const t = kit.fmtP(v); return /^[<>]/.test(t) ? 'P ' + t : 'P = ' + t; }).concat(cautions(x, tr)).join(' ')), tr('How the test was chosen, the checks and the methods are in the supplementary information.')], screenOnly: [1] };
    },
    methodsFirst(c, kit) {
      const x = ofReport(c, kit), u = oneMany(x, kit.tr), many = x.n === 1 ? u.one : u.many;
      return GROUPED.includes(x.T) ? kit.rich('{n} {many} each had a time and an event answer, in {k} groups ({list}).', { n: x.n, many, k: x.groups.length, list: counts(x, kit.tr) }) : kit.rich('{n} {many} each had a time and an event answer.', { n: x.n, many });
    },
    usedSentence(c, kit) { const x = ofReport(c, kit), u = oneMany(x, kit.tr); return kit.tr('All {n} {many} with a time and an event answer were used.', { n: x.n, many: x.n === 1 ? u.one : u.many }); },
    figure(c, kit) { const x = ofReport(c, kit); return { label: kit.tr('Figure 1.'), caption: GROUPED.includes(x.T) ? kit.tr('Kaplan-Meier curves of the groups ({n}).', { n: counts(x, kit.tr) }) : capOf(x, kit.tr) }; },
    methodName(c, { tr }) { return nameOf(c.test, tr); },
    testRow(c, kit) { return how(ofReport(c, kit), kit.tr); },
    checkRows(c, kit) {
      const { tr, row } = kit, x = ofReport(c, kit), u = oneMany(x, tr);
      return [row(tr('Independence'), x.assumed ? tr('No id column: each row taken as one {one}', u) : tr('Each row one {one}; rows that shared a {one} were refused', u))].concat(cautions(x, tr).map(t => row(tr('Caution'), t)));
    },
    effectRows(c, kit) { return estRows(ofReport(c, kit), kit.tr).map(r => kit.row(r[0], r[1])); },
    draw(inp, pageW, kit) {
      const { tr } = kit, m = inp.plan.measures[0], r = m && inp.results[m.key], pr = r && r.primary && r.primary.result;
      if (!pr || !pr.ok) return { ok: false, none: true, reason: tr('no figure is drawn for this test') };
      if (GROUPED.includes(r.primary.test)) {
        const K = R.of && R.of('kaplanmeier'), km = r.primary.km;
        if (!km || !K || !K.report || typeof K.report.draw !== 'function') return { ok: false, none: true, reason: tr('the curves are not in this result') };
        return K.report.draw(Object.assign({}, inp, { results: Object.assign({}, inp.results, { [m.key]: Object.assign({}, r, { primary: Object.assign({}, r.primary, { result: km }) }) }) }), pageW, kit);
      }
      const x = Object.assign(facts(pr, r.primary.test, r.unit || {}, m.unit ? m.name + ' (' + m.unit + ')' : m.name), { ex: r.primary, km: r.primary.km || null, D: { decimals: m.decimals } }), svg = figureSvg(x, tr), vb = /viewBox="0 0 (\d+) (\d+)"/.exec(svg);
      const w = Math.min(pageW, 100), h = Math.round(w * vb[2] / vb[1] * 10) / 10;
      return { ok: true, svg: svg.replace('<svg viewBox', '<svg width="' + w + 'mm" height="' + h + 'mm" viewBox'), page: { w, h } };
    },
  };

  R.register({ id: 'survivaltests', tests: TESTS, names: NAMES, fits, runs, view, details, input, perUnit, plans, named, planWords, planCompares, planCount, plannedAs, asks, gather, screen, reportDoc, listOnly: true, unitOfPlan: true });
})(typeof window !== 'undefined' ? window : globalThis);
