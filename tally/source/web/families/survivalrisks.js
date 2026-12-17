// Two more tests of the time to an event (job stats-g12-s2, 11 Dec 2026; rows 12.12 and 12.13 of docs/STATS-PROGRESS.md), each picked from the list (listOnly):
//   competing    one status column that holds several kinds of event: the cumulative incidence of the event of interest by a time (Aalen-Johansen), with other events
//                counted as competing and not as censored, Gray's test across the groups, the Fine-Gray subdistribution hazard ratio and, as a check, the cause-specific
//                hazard ratio (engine door competing)
//   dailychecks  deaths known only to fall between two checks (interval-censored): Turnbull's estimate of each group's survival, the generalised log-rank test, a
//                grouped-continuous proportional hazards ratio and a Wilcoxon-type score test as the check (engine door dailychecks)
// The hand-over (handover.js g12Risk) reads the sheet: one row per unit (rows that share an id or a holder refused), the event of interest and the censored status
// named by the user (never guessed), the two time columns of the checks with the user's layout. Numbers come only from the engine; the two figures are drawn here
// (the figure code's survival graph starts at 1 and steps down), the same drawing on the Result page and in the Report. MIT License, Copyright (c) 2026 Daniel Brady.
(function (root) {
  'use strict';
  const R = root.TallyResultFamilies || (typeof module === 'object' && module.exports && typeof require === 'function' ? require('./registry.js') : null);
  if (!R) return;
  const V = { input: { kind: 'variables' }, extra: [], report: true };
  const IDS = ['competing', 'dailychecks'];
  const TESTS = Object.fromEntries(IDS.map(id => [id, V]));
  const NAMES = { competing: 'Cumulative incidence with competing events (Gray test)', dailychecks: 'Survival from checks (interval-censored, Turnbull)' };
  const NONE = '~no-censoring', MOST_STATUS = 20;
  const NUMERIC = /^\s*[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?\s*$/;
  const fin = v => typeof v === 'number' && Number.isFinite(v);
  const rec = v => v !== null && typeof v === 'object' && !Array.isArray(v);
  const unitIn = s => { const m = /\(([^)]*)\)\s*$/.exec(String(s == null ? '' : s)); return m ? m[1].trim() : ''; };
  const cut = (s, n) => { s = String(s); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
  const sig = (v, k = 3) => { if (!fin(v)) return ''; if (v === 0) return '0'; const a = Math.abs(v); return (a >= 1e-4 && a < 1e15 ? String(Number(v.toPrecision(k))) : v.toPrecision(k)).replace(/-/g, '−'); };
  const pct1 = v => (fin(v) ? (v * 100).toFixed(1) : '');
  const pct = v => (fin(v) ? String(Number((v * 100).toPrecision(3))) : '');
  const ratio = v => (!fin(v) ? '' : v !== 0 && Math.abs(v) < 0.1 ? String(Number(v.toPrecision(2))) : v.toFixed(2).replace('-', '−'));
  const hasCi = c => Array.isArray(c) && c.length === 2 && c.every(fin);
  const NB = ' ';
  const REASONS = { clusters_not_supported: 'cr_clusters', cause_not_given: 'cr_cause_missing', cause_is_the_censoring_code: 'cr_cause_is_censoring', no_events: null, found_dead_before_last_alive: 'iv_right_before_left', too_few_rows: 'iv_too_few_rows' };

  /* ---------------- the engine ---------------- */
  async function runs(A, id, input, options, unit, call) {
    const primary = Object.assign(await call(A, id, input, options || {}), { test: id }), q = primary.result;
    if (q && q.ok === false && Object.prototype.hasOwnProperty.call(REASONS, q.reason)) {
      const code = REASONS[q.reason] || (id === 'competing' ? 'cr_no_events_of_cause' : 'iv_no_events');
      primary.result = Object.assign({}, q, { reason: code, engineReason: q.reason });
    }
    return { primary, robustness: [], power: null, means: [] };
  }
  function fits(id, input) {
    if (!rec(input) || !Array.isArray(input.group)) return 'test_not_in_adapter';
    if (id === 'competing') return Array.isArray(input.time) && Array.isArray(input.status) && input.time.length === input.status.length && input.group.length === input.time.length ? null : 'test_not_in_adapter';
    const a = Array.isArray(input.lastAlive) ? [input.lastAlive, input.foundDead] : [input.left, input.right];
    return Array.isArray(a[0]) && Array.isArray(a[1]) && a[0].length === a[1].length && input.group.length === a[0].length ? null : 'test_not_in_adapter';
  }
  /* what the result keeps of the input: each group's times and whether the event of interest (or a death) was seen */
  function input(b) {
    const x = b.input, g = (b.unit && b.unit.design) || {}, ev = (x.status ? x.status.map(s => (String(s) === String(g.cause) ? 1 : 0)) : (x.foundDead || x.right).map(v => (v === null || v === undefined ? 0 : 1)));
    const tm = x.time || (x.lastAlive || x.left).map((a, i) => { const f = (x.foundDead || x.right)[i]; return f === null || f === undefined ? a : f; });
    const order = (b.options && b.options.order) || [...new Set(x.group.map(String))], of = n => x.group.map((v, i) => (String(v) === n ? i : -1)).filter(i => i >= 0);
    return { groups: order.map(n => ({ name: n, values: of(n).map(i => tm[i]), events: of(n).map(i => ev[i]) })), missing: order.map(n => ({ name: n, count: 0 })) };
  }
  const perUnit = () => 1;
  const plans = c => (c.factors === 'one' || !c.factors) && !c.summary && !c.slope && !c.start && !c.sexWithin && !c.log && !c.reps && !c.period && !c.mixed && !c.family;
  const named = (id, c) => [String((c && c.name) || '')];
  const nameOf = (id, tr) => (NAMES[id] ? tr(NAMES[id]) : '');
  const planWords = (id, o, tr) => ({ competing: tr('Cumulative incidence of the event you choose, with the other events counted as competing, compared between the groups with Gray\'s test'),
    dailychecks: tr('Survival of each group from deaths known only to fall between two checks, compared with the generalised log-rank test') }[id] || '');
  const planCompares = () => ({ control: '', pairs: 1 });
  const planCount = (id, { alpha }, tr) => ({ level: tr('Significance level {a}, one test of all the groups', { a: alpha }), comparisons: tr('One test') });
  const ASKS = ['cr_cause_missing', 'cr_censored_missing', 'cr_cause_not_present', 'cr_censored_not_present', 'cr_cause_is_censoring', 'cr_horizon_beyond', 'iv_layout_missing'];
  const asks = code => ASKS.includes(code);
  const plannedAs = (an, pr) => !!pr && pr.ok === true && !!an && pr.analysis === an.id;

  /* ---------------- the datasheet ---------------- */
  const choiceOf = a => (a && a.flow && a.flow.choice) || {};
  const roleAt = (labels, role) => (labels && Array.isArray(labels.cols) ? labels.cols.findIndex(c => c && c.role === role) : -1);
  const ENDED = ['alive_at_end', 'lost_to_follow'];
  function gather({ t, X, a, labels, picks, test }, { tr, PL, root: W }) {
    const id = test, cols = t.cols.map(c => ({ name: c.name, cells: c.cells.slice(0, t.rows) })), c = Object.assign({}, choiceOf(a), picks || {}), comp = id === 'competing';
    const w = W.TallyHandover.find({ cols, labels, options: {} }), je = comp ? roleAt(labels, 'event') : roleAt(labels, 'founddead'), js = comp ? w.measure : roleAt(labels, 'seenalive');
    if (!w.ok || w.group < 0) return { reason: comp ? tr('Mark a group column, a time column and a column that holds the status of each unit.') : tr('Mark a group column, the time last seen alive and the time found dead.') };
    if (je < 0 || js < 0) return { reason: comp ? tr('Mark a group column, a time column and a column that holds the status of each unit.') : tr('Mark a group column, the time last seen alive and the time found dead.') };
    const jg = w.group, idc = w.id, cell = (j, r) => String(t.cols[j].cells[r] == null ? '' : t.cols[j].cells[r]).trim().normalize('NFC').replace(/\s+/g, ' '), rows = [];
    const why = r => { const lc = labels.cols[je] || {}, b = Array.isArray(lc.blanks) ? lc.blanks.find(x => x && x.row === r) : null; return b && b.why ? String(b.why) : lc.blankWhy ? String(lc.blankWhy) : 'blank'; };
    const block = labels.cols.map((q, j) => (q && ((q.role === 'start' && !(labels.sheet && labels.sheet.startRepeat)) || q.role === 'source' || ((q.role === 'given' || q.role === 'kind') && q.compare === 'allow')) ? j : -1)).filter(j => j >= 0);
    let noTime = 0, blankEnd = 0;
    for (let r = 0; r < t.rows; r++) {
      const g = cell(jg, r), x = cell(js, r), e = cell(je, r);
      if (!g && !x && !e && !(idc >= 0 && cell(idc, r))) continue;
      if (idc >= 0 && !cell(idc, r)) { rows.push({ row: r, id: '', group: g, value: '', holder: '', mark: null, strata: '' }); continue; }   /* a row with no id is left out, as the hand-over does */
      const lab = ((labels.sheet && labels.sheet.left) || []).find(q => q.row === r && (q.col === undefined || q.col === null || q.col === js || q.col === je || (idc >= 0 && q.col === idc)));
      let mk = X.mark(t, r, js) || X.mark(t, r, je) || (idc >= 0 ? X.mark(t, r, idc) : null) || (lab ? { kind: 'out', text: lab.text || '' } : null);
      if (mk && !(mk.kind === 'out' || mk.kind === 'died')) mk = null;
      let kind = '';
      if (comp) { if (!mk && e && !x && g) noTime++; }
      else if (!mk && g && !x) noTime++;
      else if (!mk && g && x) { if (e) kind = 'dead'; else { const y = why(r); if (ENDED.includes(y)) kind = 'end'; else if (y === 'blank') blankEnd++; else mk = { kind: 'out', text: y }; } }
      rows.push({ row: r, id: idc >= 0 ? cell(idc, r) : String(r + 1), group: g, value: comp ? (x && e && g ? x + '\t' + e : '') : (g && x && kind ? x + '\t' + e + '\t' + kind : ''), holder: w.holder >= 0 ? cell(w.holder, r) : '', mark: mk,
        strata: block.map(j => cell(j, r)).join(' | ') });
    }
    const seen = [...new Set(rows.filter(q => !q.mark && q.value !== '').map(q => q.group).filter(Boolean))], hs = X.header(t, js);
    return { sheet: { cols, labels }, rows, order: seen, measure: hs[0], unit: comp ? hs[3] : unitIn(t.cols[js].name), unitShort: PL().unitShort(comp ? hs[3] : unitIn(t.cols[js].name)), groupCol: t.cols[jg].name, measureCol: t.cols[js].name, decimals: R.places(X, t, js), others: [], holder: '',
      eventCol: t.cols[je].name, unitCol: idc >= 0 ? t.cols[idc].name : '', noTime, blankEnd, levels: seen, strataCols: block.map(j => t.cols[j].name), otherUnit: comp ? '' : unitIn(t.cols[je].name), holderCol: w.holder >= 0 ? t.cols[w.holder].name : '',
      statuses: comp ? [...new Set(rows.filter(q => !q.mark && q.value !== '').map(q => q.value.split('\t')[1]))] : [],
      picks: { crCause: typeof c.crCause === 'string' ? c.crCause : '', crCensored: typeof c.crCensored === 'string' ? c.crCensored : '', crHorizon: fin(c.crHorizon) ? c.crHorizon : null,
        ivLayout: c.ivLayout === 'checks' || c.ivLayout === 'intervals' ? c.ivLayout : '', ivAt: fin(c.ivAt) && c.ivAt >= 0 ? c.ivAt : null } };
  }

  /* ---------------- the "You chose" page ---------------- */
  const rowId = (key, t) => { let h = 5381; for (const ch of key + '|' + t) h = ((h * 33) ^ ch.charCodeAt(0)) >>> 0; return 'sr-chk-' + h.toString(36); };
  const liveOf = d => d.rows.filter(r => !r.mark && r.value !== '');
  const lookKey = v => (NUMERIC.test(v) ? 'n' + Number(v) : 't' + v.toLowerCase());
  const lastOf = (live, g) => live.filter(r => r.group === g).map(r => Number(r.value.split('\t')[0])).filter(fin).reduce((m, v) => (v > m ? v : m), 0);
  function problems(d, id, tr) {
    const out = [], live = liveOf(d), vs = live.map(r => r.value.split('\t')), P = d.picks;
    if (!live.length && !d.noTime && !d.blankEnd) return out;
    const hs = live.map(r => r.holder).filter(Boolean);
    if (d.holderCol && new Set(hs).size < hs.length) out.push(['', tr('Some rows share a holder; this test treats every row as independent, so give each holder one row.')]);
    if (id === 'competing') {
      if (vs.some(v => !NUMERIC.test(v[0]))) out.push(['', tr('Times must be numbers.')]); else if (vs.some(v => !(Number(v[0]) >= 0))) out.push(['', tr('Times must be zero or above.')]);
      if (d.noTime) out.push(['', tr('Some units have a status but no time.')]);
      if (d.statuses.length > MOST_STATUS) out.push(['', tr('The status column has more than {k} different values; it may not be a status column.', { k: MOST_STATUS })]);
      const keys = new Map(); for (const s of d.statuses) { const k = lookKey(s); if (keys.has(k)) { out.push(['', tr('"{a}" and "{b}" look like the same status written two ways.', { a: cut(keys.get(k), 30), b: cut(s, 30) })]); break; } keys.set(k, s); }
      if (P.crCause && !d.statuses.includes(P.crCause)) out.push(['crCause', tr('"{v}" is not a status in the datasheet.', { v: cut(P.crCause, 30) })]);
      if (P.crCensored && P.crCensored !== NONE && !d.statuses.includes(P.crCensored)) out.push(['crCensored', tr('"{v}" is not a status in the datasheet.', { v: cut(P.crCensored, 30) })]);
      if (P.crCause && P.crCause === P.crCensored) out.push(['crCensored', tr('The event of interest and the censored status are the same value.')]);
      if (P.crCause && d.statuses.includes(P.crCause) && !vs.some(v => v[1] === P.crCause)) out.push(['', tr('No unit had the event of interest.')]);
      if (d.statuses.includes(NONE)) out.push(['', tr('A status is the text "{t}", which Tally keeps to mean that no row is censored; rename it.', { t: NONE })]);
      if (P.crHorizon !== null && !(P.crHorizon > 0)) out.push(['crHorizon', tr('The time must be above zero.')]);
      else if (P.crHorizon !== null && d.levels.length > 1) { const last = Math.min(...d.levels.map(g => lastOf(live, g))); if (P.crHorizon > last) out.push(['crHorizon', tr('The time is later than {t}, the end of the shortest follow-up of a group.', { t: sig(last) })]); }
    } else {
      if (vs.some(v => !NUMERIC.test(v[0]) || (v[1] !== '' && !NUMERIC.test(v[1])))) out.push(['', tr('Times must be numbers; dates are not read.')]);
      else if (vs.some(v => !(Number(v[0]) >= 0))) out.push(['', tr('Times must be zero or above.')]);
      else if (P.ivLayout === 'checks' && vs.some(v => v[2] === 'dead' && !(Number(v[1]) > Number(v[0])))) out.push(['', tr('Each time found dead must be later than the time last seen alive.')]);
      else if (P.ivLayout === 'intervals' && vs.some(v => v[2] === 'dead' && Number(v[1]) < Number(v[0]))) out.push(['', tr('A right end must not be before its left end.')]);
      if (d.noTime) out.push(['', tr('Some rows have no earlier time (the time last seen alive, or the left end).')]);
      if (d.blankEnd) out.push(['', tr('Some rows have no later time and no reason; give the time, or the reason "Still alive at the end" or "Lost".')]);
      if (unitIn(d.measureCol) !== d.otherUnit) out.push(['', tr('The two time columns are headed with different units.')]);
      if (live.length && !vs.some(v => v[2] === 'dead')) out.push(['', tr('No unit was found dead.')]);
    }
    if (d.levels.length < 2 && live.length) out.push(['', tr('At least 2 groups are needed.')]);
    if (d.levels.length > 30) out.push(['', tr('More than 30 groups; these tests are checked for up to 30.')]);
    return out;
  }
  function screen(d, an, { tr, el, list, PL }) {
    const id = an && an.id, comp = id === 'competing', live = liveOf(d), P = d.picks, s = PL().subj({}), k = d.levels.length;
    const bad = problems(d, id, tr).map(([n, t]) => [n, t, rowId(n, t)]);
    const pick = (label, field, value, options, save) => el('p', {}, el('label', { class: 'doeo' }, el('span', { text: label }), ' ',
      el('select', { 'aria-label': label, 'data-field': field, 'aria-invalid': null, 'aria-describedby': null, onchange: e => save({ [field]: e.currentTarget.value || null }) },
        [el('option', { value: '', text: tr('Choose') })].concat(options.map(([v, t]) => el('option', { value: v, text: t, selected: v === value ? true : null }))))));
    const number = (label, field, value, save, min) => el('p', {}, el('label', { class: 'doeo' }, el('span', { text: label + (d.unitShort || d.unit ? ' (' + (d.unitShort || d.unit) + ')' : '') }), ' ',
      el('input', { type: 'number', min: String(min), step: 'any', inputmode: 'decimal', 'data-field': field, 'aria-label': label, value: value === null ? '' : String(value),
        onchange: e => { const v = e.currentTarget.value.trim(), n = Number(v); save({ [field]: v === '' || !Number.isFinite(n) || (field === 'ivAt' && n < min) ? null : n }); } })));
    const more = save => (comp
      ? el('div', { 'data-design': 'survivalrisks' }, pick(tr('Event of interest'), 'crCause', P.crCause, d.statuses.map(v => [v, cut(v, 40)]), save), pick(tr('Censored status'), 'crCensored', P.crCensored, d.statuses.map(v => [v, cut(v, 40)]).concat([[NONE, tr('No row is censored')]]), save),
        number(tr('Time to read the incidence at'), 'crHorizon', P.crHorizon, save, 0))
      : el('div', { 'data-design': 'survivalrisks' }, pick(tr('The two columns give'), 'ivLayout', P.ivLayout, [['checks', tr('The time last seen alive and the time found dead')], ['intervals', tr('The left and right end of each interval')]], save),
        number(tr('Time to read survival at'), 'ivAt', P.ivAt, save, 0)));
    const wanted = comp ? (!P.crCause ? [tr('Event of interest: not chosen')] : !P.crCensored ? [tr('Censored status: not chosen')] : []) : (!P.ivLayout ? [tr('What the two columns give: not chosen')] : []);
    const ids0 = live.map(r => r.id).filter(Boolean), unitOk = !d.unitCol || new Set(ids0).size === ids0.length;
    const ready = !bad.length && !wanted.length && live.length > 0 && k >= 2 && unitOk;
    const per = g => live.filter(r => r.group === g), ev = r => (comp ? r.value.split('\t')[1] === P.crCause : r.value.split('\t')[2] === 'dead');
    const stat = r => r.value.split('\t')[1], chosen = comp && P.crCause && P.crCensored;
    const out = d.rows.filter(r => r.mark && (r.mark.kind === 'out' || r.mark.kind === 'died')).length;
    const heads = comp ? [tr('Groups'), 'n', tr('Events'), tr('Other events'), tr('Censored'), tr('Left out')] : [tr('Groups'), 'n', tr('Found dead'), tr('Censored'), tr('Left out')];
    const left = out ? String(out) : tr('None'), notYet = tr('Not chosen');
    const cells = comp ? [d.levels.join(', '), list(d.levels.map(g => String(per(g).length))), chosen ? list(d.levels.map(g => String(per(g).filter(ev).length))) : notYet,
      chosen ? list(d.levels.map(g => String(per(g).filter(r => stat(r) !== P.crCause && stat(r) !== P.crCensored).length))) : notYet, chosen ? list(d.levels.map(g => String(per(g).filter(r => stat(r) === P.crCensored).length))) : notYet, left]
      : [d.levels.join(', '), list(d.levels.map(g => String(per(g).length))), list(d.levels.map(g => String(per(g).filter(ev).length))), list(d.levels.map(g => String(per(g).filter(r => !ev(r)).length))), left];
    const last = k >= 2 ? Math.min(...d.levels.map(g => lastOf(live, g))) : 0, u = d.unitShort || d.unit;
    const extra = [];
    if (ready && comp) {
      const others = d.statuses.filter(v => v !== P.crCause && v !== P.crCensored);
      extra.push([true, tr('Event of interest: {c}; other events: {o}; censored: {z}', { c: cut(P.crCause, 30), o: others.length ? others.map(v => cut(v, 30)).join(', ') : tr('none'), z: P.crCensored === NONE ? tr('none') : cut(P.crCensored, 30) }), rowId('chose', 'c')]);
      extra.push([true, P.crHorizon === null ? tr('Incidence read at {t}{u}, the end of the shortest follow-up', { t: sig(last), u: u ? ' ' + u : '' }) : tr('Incidence read at {t}{u}', { t: sig(P.crHorizon), u: u ? ' ' + u : '' }), rowId('horizon', 'h')]);
      const sk = [...new Set(live.map(r => r.strata))].filter(Boolean);
      if (d.strataCols.length && sk.length) extra.push([true, tr('Gray\'s test stratified by {c}: {k} strata, {n}', { c: d.strataCols.join(', '), k: sk.length, n: sk.map(q => cut(q, 24) + NB + 'n' + NB + '=' + NB + live.filter(r => r.strata === q).length).join(', ') }), rowId('strata', 's')]);
    }
    if (ready && !comp) extra.push([true, P.ivLayout === 'checks' ? tr('Each death lies after the time last seen alive and up to the time found dead') : tr('Each death lies between the left and right end of its interval'), rowId('layout', 'l')]);
    const unitRow = (() => { const ids = live.map(r => r.id).filter(Boolean), t = d.unitCol ? tr('One row per {u}', { u: d.unitCol.replace(/\s*\([^)]*\)\s*$/, '') }) : tr('Each row taken as one {one}', { one: s.one }); return [!d.unitCol || new Set(ids).size === ids.length, t, rowId('unit', t)]; })();
    return { card: nameOf(id, tr), title: nameOf(id, tr), heads, cells, more, ready,
      checks: (ready ? [[true, comp ? tr('Status column: {c}, read as written', { c: d.eventCol }) : tr('Times: {a} and {b}', { a: d.measureCol, b: d.eventCol }), rowId('cols', 'c')]] : bad.map(b => [false, b[1], b[2]]).concat(wanted.map(t => [false, t, rowId('want', t)]))).concat(extra, [unitRow]) };
  }

  /* ---------------- the facts of a result ---------------- */
  function facts(pr, T, unit) { const g = (unit && unit.design) || {}; return { pr, T, unit: unit || {}, g, n: unit && fin(unit.n) ? unit.n : 0, u: g.unit || '', assumed: !!g.assumed, counts: Array.isArray(g.counts) ? g.counts : [] }; }
  function read(p, kit) { const Rs = p.result; return Object.assign(facts(Rs.primary.result, Rs.primary.test, (Rs.handover && Rs.handover.unit) || {}), { s: kit && kit.PL ? kit.PL().subj((p.plan && p.plan.answers) || {}) : null, D: Rs.data || {} }); }
  const oneMany = (x, tr) => ({ one: (x.s && x.s.one) || tr('unit'), many: (x.s && x.s.many) || tr('units') });
  const each = pr => (pr.effect && Array.isArray(pr.effect.each) ? pr.effect.each : pr.effect ? [pr.effect] : []);
  const nm = (x, i) => ((x.g.order || [])[i] || '');
  const ciOf = (e, tr) => (hasCi(e.ci) ? ratio(e.ci[0]) + ' ' + tr('to') + ' ' + ratio(e.ci[1]) : '');
  const lvl = (e, tr) => (e && fin(e.level) ? tr('{l}% CI', { l: pct(e.level) }) : tr('95% CI'));
  const countsText = (x, tr) => (x.counts || []).map(q => q.group + ' (n' + NB + '=' + NB + q.n + ', ' + tr('{e} events', { e: q.events }) + ')').join(', ');
  /* the event as the data names it: a word code is itself; a number code is read with its column ("Status = 1") */
  const evt = (x, tr) => { const c = String((x.g && x.g.cause) == null ? '' : x.g.cause), col = (x.g && x.g.eventCol) || ''; return !c ? tr('the event') : /^-?\d+(\.\d+)?$/.test(c) ? (col ? col + NB + '=' + NB + c : tr('the event')) : c; };
  const horizonOf = (x, tr) => sig(x.pr.horizon ? x.pr.horizon.time : x.g.horizon) + (x.u ? ' ' + x.u : '');

  function cautions(x, tr) {
    const out = [], pr = x.pr, u = oneMany(x, tr), comp = x.T === 'competing';
    if (x.assumed) out.push(tr('No id column was given, so each row is taken as a different {one}; repeated events of one {one} are not independent and would make the result look more certain than it is.', u));
    if (comp) {
      const c = evt(x, tr), others = (x.g.competing || []).join(', '), few = x.counts.filter(q => q.events < 5);
      out.push(tr('Censoring is assumed to say nothing about when the event would have happened.'));
      if (others) out.push(tr('Other events ({o}) are counted as events that stop {c} from happening, not as censoring, so this is not 1 minus a Kaplan-Meier curve, which would overstate the incidence.', { o: others, c }));
      if (few.length) out.push(tr('{g}: fewer than 5 events of {c}, so the incidence and the ratio rest on very little.', { g: few.map(q => q.group).join(', '), c }));
      if (pr.stratified) out.push(tr('Gray\'s test is stratified by {c}; the curves and the ratios are not, so they show the groups with the strata pooled.', { c: (x.g.strataCols || []).join(', ') }));
      if (!pr.test) out.push(tr('Gray\'s test could not be computed: the groups give too little to compare.'));
      else if (pr.test.p >= 0.05) out.push(tr('A P value of 0.05 or above does not demonstrate that the incidence is equal in every group.'));
      out.push(tr('The Fine-Gray ratio assumes the subdistribution hazards are proportional; it is neither a ratio of the incidences nor a ratio of the hazards among those still free of every event.'));
      each(pr).forEach(e => { if (!fin(e.estimate)) out.push(tr('The ratio {b} against {a} is not given: it cannot be estimated, for example when a group has no event of interest.', { b: nm(x, e.of ? e.of[0] : 1), a: nm(x, e.of ? e.of[1] : 0) })); });
      const cs = pr.sensitivity && pr.sensitivity.result && Array.isArray(pr.sensitivity.result.effects) ? pr.sensitivity.result.effects : [];
      cs.forEach((e, i) => {
        if (!fin(e.estimate)) return;
        const fg = each(pr)[i], same = fg && hasCi(fg.ci) && hasCi(e.ci) ? (fg.estimate > 1) === (e.estimate > 1) : null;
        out.push(tr('Check treating other events as censored, {b} against {a}: cause-specific hazard ratio {h}{ci}{d}. It answers a different question from the ratio above.', { b: nm(x, e.of ? e.of[0] : i + 1), a: nm(x, e.of ? e.of[1] : 0), h: ratio(e.estimate), ci: hasCi(e.ci) ? ' (' + lvl(e, tr) + ' ' + ciOf(e, tr) + ')' : '',
          d: same === null ? '' : same ? '; ' + tr('the same direction') : '; ' + tr('the opposite direction') }));
      });
    } else {
      const few = x.counts.filter(q => q.events < 5);
      out.push(tr('Units still alive at the last check are censored: known only to have lived beyond it.'));
      out.push(tr('The hazard ratio assumes the hazard in one group is a fixed multiple of the other\'s throughout. It is fitted by treating time as continuous, with each unit known only to lie between two checks.'));
      if (few.length) out.push(tr('{g}: fewer than 5 units found dead, so the curve and the ratio rest on very little.', { g: few.map(q => q.group).join(', ') }));
      if (x.g.exact > 0) out.push(tr('{k} rows have equal left and right ends and are treated as exact times of death.', { k: x.g.exact }));
      if (x.g.at !== null && x.g.at !== undefined) out.push(tr('Where the checks leave survival uncertain, it is given as a range, not a confidence interval.'));
      if (!pr.test) out.push(tr('The log-rank test could not be computed: the groups give too little to compare.'));
      else if (pr.test.p >= 0.05) out.push(tr('A P value of 0.05 or above does not demonstrate that survival is equal in every group.'));
      out.push(tr('The checks are assumed to be unrelated to when deaths happen; this fails if the groups were checked on different schedules or a check followed a sign of illness.'));
      each(pr).forEach(e => { if (!fin(e.estimate)) out.push(tr('The ratio {b} against {a} is not given: it cannot be estimated, for example when a group has nobody found dead.', { b: nm(x, e.of ? e.of[0] : 1), a: nm(x, e.of ? e.of[1] : 0) })); });
      const s = pr.sensitivity;
      if (s && s.result && fin(s.result.p)) out.push(s.sameClass === null || s.sameClass === undefined ? tr('Check without proportional hazards (Wilcoxon-type score test): {p}.', { p: R.P.eq(s.result.p) }) : tr('Check without proportional hazards (Wilcoxon-type score test): {p}; it {w} the main test about whether P is below 0.05{d}.', { p: R.P.eq(s.result.p), w: s.sameClass === false ? tr('does not agree with') : tr('agrees with'), d: s.sameClass === false ? '' : s.compares === 'significance_and_direction' ? tr(' and about the direction') : '' }));
    }
    return out;
  }
  function wordsOf(x, tr, pOf) {
    const pr = x.pr, po = pOf || (p => R.P.eq(p)), comp = x.T === 'competing', k = (x.g.order || []).length, out = [];
    const sigP = pr.test && fin(pr.test.p) && pr.test.p < (pr.test.alpha || x.alpha || (x.g && x.g.alpha) || 0.05);
    const ratioText = e => ratio(e.estimate) + (hasCi(e.ci) ? ' (' + lvl(e, tr) + ' ' + ciOf(e, tr) + (pr.effect && pr.effect.adjusted ? '; ' + tr('adjusted for {m} comparisons', { m: each(pr).length }) : '') + ')' : '');
    if (comp) {
      const c = evt(x, tr), t = horizonOf(x, tr), by = g => g.name + ' ' + (g.atHorizon ? pct1(g.atHorizon.estimate) + '%' + (hasCi(g.atHorizon.ci) ? ' (' + lvl({ level: pr.level }, tr) + ' ' + pct1(g.atHorizon.ci[0]) + ' ' + tr('to') + ' ' + pct1(g.atHorizon.ci[1]) + ')' : '') : tr('not available'));
      out.push(tr('The cumulative incidence of {c} by {t} was {l}.', { c, t, l: pr.groups.map(by).join('; ') }));
      if (pr.test) {
        const s = pr.stratified ? tr(', stratified by {c}', { c: (x.g.strataCols || []).join(', ') }) : '', st = tr("Gray's test{s}: χ²({df}) = {v}, {p}", { s, df: pr.test.df, v: sig(pr.test.value), p: po(pr.test.p) });
        out.push(R.sciLine(sigP ? tr('The cumulative incidence of {c} differed between the {k} groups', { c, k }) : tr('The cumulative incidence of {c} did not differ significantly between the {k} groups', { c, k }), '(' + st + ')'));
      }
      each(pr).forEach(e => { if (fin(e.estimate)) out.push(tr('The subdistribution hazard ratio of {c} for {b} compared with {a} was {r}.', { c, b: nm(x, e.of[0]), a: nm(x, e.of[1]), r: ratioText(e) })); });
      return out;
    }
    if (pr.test) out.push(R.sciLine(sigP ? tr('Survival differed between the {k} groups', { k }) : tr('Survival did not differ significantly between the {k} groups', { k }), '(' + tr('generalised log-rank test, allowing for deaths known only to fall between checks: χ²({df}) = {v}, {p}', { df: pr.test.df, v: sig(pr.test.value), p: po(pr.test.p) }) + ')'));
    each(pr).forEach(e => { if (fin(e.estimate)) out.push(tr('The hazard ratio for {b} compared with {a} was {r}.', { b: nm(x, e.of[0]), a: nm(x, e.of[1]), r: ratioText(e) })); });
    return out;
  }
  function tableOf(x, tr) {
    const pr = x.pr, h = x.g.groupCol || tr('Group'), rows = [];
    if (x.T === 'competing') {
      pr.groups.forEach(g => { const a = g.atHorizon;
        rows.push([g.name, String(g.n), String(g.events), String(g.competing), a ? pct1(a.estimate) : '', a && hasCi(a.ci) ? pct1(a.ci[0]) + ' ' + tr('to') + ' ' + pct1(a.ci[1]) : '']); });
      return { head: [h, 'n', tr('Events'), tr('Other events'), tr('Cumulative incidence (%)'), tr('95% CI (%)')], rows };
    }
    const at = x.g.at !== null && x.g.at !== undefined;
    pr.groups.forEach(g => rows.push([g.name, String(g.n), String(g.events), String(g.censored)].concat(at ? [g.at && hasCi(g.at.range) ? sig(g.at.range[0]) + ' ' + tr('to') + ' ' + sig(g.at.range[1]) : tr('not available')] : [])));
    return { head: [h, 'n', tr('Found dead'), tr('Censored')].concat(at ? [x.u ? tr('Survival at {t} ({u})', { t: sig(x.g.at), u: x.u }) : tr('Survival at {t}', { t: sig(x.g.at) })] : []), rows };
  }
  const tableEl = (el, t) => el('table', { class: 'rtab sv' }, el('thead', {}, el('tr', {}, t.head.map(h => el('th', { text: h })))), el('tbody', {}, t.rows.map(r => el('tr', {}, r.map((c, i) => el(i ? 'td' : 'th', { text: c, class: i ? 'nw' : null }))))));
  function estRows(x, tr) {
    const pr = x.pr, rows = [];
    if (pr.test) rows.push([tr('Statistic'), 'χ²(' + pr.test.df + ') = ' + sig(pr.test.value)], [tr('P'), R.P.text(pr.test.p)]);
    each(pr).forEach(e => rows.push([x.T === 'competing' ? tr('Subdistribution hazard ratio, {b} against {a}', { b: nm(x, e.of[0]), a: nm(x, e.of[1]) }) : tr('Hazard ratio, {b} against {a}', { b: nm(x, e.of[0]), a: nm(x, e.of[1]) }),
      fin(e.estimate) ? ratio(e.estimate) + (hasCi(e.ci) ? ', ' + lvl(e, tr) + ' ' + ciOf(e, tr) : '') + (fin(e.p) ? ', P' + NB + '=' + NB + R.P.text(e.p) : '') : tr('not estimated')]));
    return rows;
  }

  /* ---------------- the figures (the Result page and the Report draw these) ---------------- */
  const esc = s => String(s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f￾￿]|[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g, '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const INK = '#1d2b3a', COLOURS = ['#0072B2', '#D55E00', '#009E73', '#CC79A7', '#E69F00', '#56B4E9'], DASH = ['', '6 3', '2 2', '8 3 2 3', '5 2 1 2', '3 3'];
  const T = (px, py, t, o) => '<text x="' + px.toFixed(1) + '" y="' + py.toFixed(1) + '" font-size="13" fill="' + INK + '"' + (o || '') + '>' + esc(t) + '</text>';
  const ticks = hi => { const raw = hi / 5, mag = Math.pow(10, Math.floor(Math.log10(raw || 1))), st = [1, 2, 5, 10].map(k => k * mag).find(v => v >= raw) || mag, out = []; for (let v = 0; v <= hi + 1e-9; v += st) out.push(Number(v.toPrecision(12))); return out; };
  const yScale = top => { const st = [0.05, 0.1, 0.2, 0.25, 0.5].find(s => Math.ceil(top / s - 1e-9) <= 6) || 0.5, hi = Math.min(1, Math.max(st, Math.ceil(top / st - 1e-9) * st)); const out = []; for (let v = 0; v <= hi + 1e-9; v += st) out.push(Number(v.toPrecision(6))); return { hi, ticks: out }; };
  /* curves: [{ name, pts: [[t, y]...] step points (the value from t on), band: [[t, lo, hi]...] or null, span: [[from, to, hiY, loY]...] }]; the chart draws them on a shared frame */
  function frame(x, tr, curves, xTop, yTopWanted, yTitle) {
    const W = 480, H = 320, L = 64, Rm = 100, Tp = 14, B = 52, ys = yScale(yTopWanted), X = v => L + v / xTop * (W - L - Rm), Y = v => H - B - v / ys.hi * (H - B - Tp);
    let s = '<line x1="' + L + '" x2="' + (W - Rm) + '" y1="' + (H - B) + '" y2="' + (H - B) + '" stroke="' + INK + '"/><line x1="' + L + '" x2="' + L + '" y1="' + Tp + '" y2="' + (H - B) + '" stroke="' + INK + '"/>';
    for (const v of ticks(xTop)) s += '<line x1="' + X(v).toFixed(1) + '" x2="' + X(v).toFixed(1) + '" y1="' + (H - B) + '" y2="' + (H - B + 5) + '" stroke="' + INK + '"/>' + T(X(v), H - B + 19, String(v), ' text-anchor="middle"');
    for (const v of ys.ticks) s += '<line x1="' + (L - 5) + '" x2="' + L + '" y1="' + Y(v).toFixed(1) + '" y2="' + Y(v).toFixed(1) + '" stroke="' + INK + '"/>' + T(L - 8, Y(v) + 4, String(v), ' text-anchor="end"');
    s += T((L + W - Rm) / 2, H - 6, cut(R.cap1(x.u ? 'time (' + x.u + ')' : 'time'), 40), ' text-anchor="middle"') + '<text transform="translate(14 ' + ((Tp + H - B) / 2).toFixed(1) + ') rotate(-90)" text-anchor="middle" font-size="13" fill="' + INK + '">' + esc(cut(yTitle, 44)) + '</text>';
    const ends = [];
    curves.forEach((c, i) => {
      const col = COLOURS[i % COLOURS.length], dash = DASH[i % DASH.length];
      if (c.band && c.band.length) { let up = 'M' + X(0).toFixed(1) + ',' + Y(0).toFixed(1), lo = ''; c.band.forEach(q => { up += 'H' + X(q[0]).toFixed(1) + 'V' + Y(q[2]).toFixed(1); }); for (let j = c.band.length - 1; j >= 0; j--) lo += 'H' + X(c.band[j][0]).toFixed(1) + 'V' + Y(j ? c.band[j - 1][1] : 0).toFixed(1); s += '<path d="' + up + 'H' + X(c.xEnd === undefined ? xTop : c.xEnd).toFixed(1) + 'V' + Y(c.band[c.band.length - 1][1]).toFixed(1) + lo + 'Z" fill="' + col + '" fill-opacity="0.12" stroke="none"/>'; }
      for (const r of c.span || []) s += '<rect x="' + X(r[0]).toFixed(1) + '" y="' + Y(r[2]).toFixed(1) + '" width="' + Math.max(1, X(r[1]) - X(r[0])).toFixed(1) + '" height="' + Math.max(1, Y(r[3]) - Y(r[2])).toFixed(1) + '" fill="' + col + '" fill-opacity="0.18" stroke="none"/>';
      let d = 'M' + X(c.pts[0][0]).toFixed(1) + ',' + Y(c.pts[0][1]).toFixed(1);
      for (let j = 1; j < c.pts.length; j++) d += 'H' + X(c.pts[j][0]).toFixed(1) + 'V' + Y(c.pts[j][1]).toFixed(1);
      s += '<path d="' + d + '" fill="none" stroke="' + col + '" stroke-width="2"' + (dash ? ' stroke-dasharray="' + dash + '"' : '') + '/>';
      if (c.end) { const q = c.pts[c.pts.length - 1]; s += '<circle cx="' + X(q[0]).toFixed(1) + '" cy="' + Y(q[1]).toFixed(1) + '" r="3" fill="' + col + '"/>'; }
      ends.push({ i, y: Y(c.pts[c.pts.length - 1][1]) + 4, name: c.name });
    });
    ends.sort((a, b) => a.y - b.y); for (let j = 1; j < ends.length; j++) if (ends[j].y - ends[j - 1].y < 14) ends[j].y = ends[j - 1].y + 14;
    for (const e of ends) s += T(W - Rm + 6, e.y, cut(e.name, 14), ' fill-opacity="1" style="fill:' + COLOURS[e.i % COLOURS.length] + '"');
    return '<svg viewBox="0 0 ' + W + ' ' + H + '" font-family="Lexend,sans-serif" role="img" aria-label="' + esc(tr('Curves of the groups')) + '">' + s + '</svg>';
  }
  function incidenceSvg(x, tr) {
    const pr = x.pr, tau0 = pr.horizon && fin(pr.horizon.time) ? pr.horizon.time : x.g.horizon, tau = fin(tau0) ? tau0 : 1, curves = [];
    let top = 0.05;
    for (const g of pr.groups) {
      const c = g.curve; if (!c || !Array.isArray(c.time)) continue;
      const pts = [[0, 0]], band = []; let open = true;
      c.time.forEach((t, j) => { if (!fin(t) || t > tau || !fin(c.estimate[j])) return; const e = c.estimate[j], lo = e === 0 ? 0 : c.lower[j], hi = e === 0 ? 0 : c.upper[j];
        pts.push([t, e]); if (open && fin(lo) && fin(hi)) { band.push([t, lo, hi]); top = Math.max(top, hi); } else open = false; top = Math.max(top, e); });
      pts.push([tau, pts[pts.length - 1][1]]);
      curves.push({ name: g.name, pts, band: open && band.length ? band : null, xEnd: tau, end: true });
    }
    return frame(x, tr, curves, (tau > 0 ? tau : 1) * 1.06, top * 1.02, tr('Cumulative incidence'));
  }
  function turnbullSvg(x, tr) {
    const pr = x.pr, curves = []; let xTop = 0;
    for (const g of pr.groups) for (const v of (g.curve && g.curve.intervals) || []) { if (fin(v.right)) xTop = Math.max(xTop, v.right); else if (fin(v.left)) xTop = Math.max(xTop, v.left); }
    xTop = xTop > 0 ? xTop * 1.03 : 1;
    for (const g of pr.groups) {
      const iv = ((g.curve && g.curve.intervals) || []).filter(v => fin(v.left) && fin(v.mass)).sort((a, b) => a.left - b.left), pts = [[0, 1]], span = []; let s = 1;
      for (const v of iv) { const r = fin(v.right) ? v.right : xTop, before = s; s = Math.max(0, s - v.mass); pts.push([r, s]); span.push([v.left, r, before, s]); }
      pts.push([xTop, s]);
      curves.push({ name: g.name, pts, span });
    }
    return frame(x, tr, curves, xTop, 1, tr('Proportion surviving'));
  }
  const figureSvg = (x, tr) => (x.T === 'competing' ? incidenceSvg(x, tr) : turnbullSvg(x, tr));
  const capOf = (x, tr) => {
    const list = countsText(x, tr);
    if (x.T === 'competing') return tr('Cumulative incidence of {c} by {t}, with other events counted as competing, not censored: {l}. Shaded: 95% CI.', { c: evt(x, tr), t: horizonOf(x, tr), l: list });
    return tr('Turnbull estimate of survival: {l}. The curve is known between the shaded intervals; inside one, the checks do not say where survival falls.', { l: x.counts.map(q => q.group + ' (n' + NB + '=' + NB + q.n + ', ' + tr('{e} found dead', { e: q.events }) + ')').join(', ') });
  };
  function figure(p, x, kit) {
    const { el, tr } = kit;
    if (!x.pr.groups.some(g => g.curve && (Array.isArray(g.curve.time) || Array.isArray(g.curve.intervals)))) return el('p', { class: 'later-note', text: tr('The curves could not be drawn.') });
    return el('figure', { class: 'rfig' }, el('div', { class: 'svgbox', svg: figureSvg(x, tr) }), el('figcaption', {}, el('b', { text: tr('Figure 1.') + ' ' }), capOf(x, tr)), kit.editLink());
  }

  /* ---------------- the Result page ---------------- */
  function view(p, kit) {
    const { el, tr } = kit, x = read(p, kit), ck = cautions(x, tr);
    return { words: wordsOf(x, tr), table: el('div', {}, tableEl(el, tableOf(x, tr)), ck.length ? el('h3', { class: 'ckh', text: tr('Checks') }) : null, ck.length ? el('ul', { class: 'chk' }, ck.map(t => el('li', { text: t }))) : null), figure: figure(p, x, kit) };
  }
  function how(x, tr) {
    if (x.T === 'competing') return tr('Aalen-Johansen estimate of the cumulative incidence (limits on the log(-log) scale), Gray\'s (1988) test across the groups, and the Fine-Gray (1999) subdistribution hazard ratio with a robust standard error; other events are competing, never censored');
    return tr('Turnbull\'s estimate of each group\'s survival from intervals, the generalised log-rank test (Finkelstein 1986), and a proportional hazards ratio fitted by treating time as continuous (grouped-continuous model); each unit lies somewhere inside its interval and is never placed at its midpoint');
  }
  function details(p, kit) {
    const { el, tr, trn, kv } = kit, x = read(p, kit), pr = x.pr, ck = cautions(x, tr), u = oneMany(x, tr), comp = x.T === 'competing';
    const rows = [[tr('Method'), how(x, tr)]];
    if (comp) rows.push([tr('Event of interest'), x.g.cause], [tr('Other events'), (x.g.competing || []).length ? x.g.competing.join(', ') : tr('none')], [tr('Censored'), x.g.noCensoring ? tr('none') : x.g.censored], [tr('Status column'), x.g.eventCol || ''],
      [tr('Incidence read at'), horizonOf(x, tr) + ' (' + (x.g.horizonFrom === 'chosen' ? tr('chosen') : tr('the end of the shortest follow-up')) + ')'], [tr('Units and events'), countsText(x, tr)]);
    else rows.push([tr('Columns'), x.g.layout === 'checks' ? tr('{a}: last seen alive; {b}: found dead', { a: x.g.leftCol, b: x.g.rightCol }) : tr('{a}: left end; {b}: right end of (left, right]', { a: x.g.leftCol, b: x.g.rightCol })], [tr('Units and found dead'), countsText(x, tr)]);
    const data = [];
    if (comp && Array.isArray(x.g.counts) && x.g.counts.length) data.push(el('h3', { text: tr('Units by status') }), tableEl(el, { head: [x.g.groupCol || tr('Group'), tr('Status'), 'n'], rows: [].concat(...x.g.counts.map(q => (q.by || []).map(b => [q.group, b[0], String(b[1])]))) }));
    if (comp && Array.isArray(x.g.strata) && x.g.strata.length) data.push(el('h3', { text: tr('Strata') }), tableEl(el, { head: [tr('Stratum'), 'n', tr('Events')], rows: x.g.strata.map(q => [q.stratum, String(q.n), String(q.events)]) }));
    if (!comp) {
      const body = [].concat(...pr.groups.map(g => (g.curve && Array.isArray(g.curve.intervals) ? g.curve.intervals : []).map(v => [g.name, sig(v.left) + ' ' + tr('to') + ' ' + (fin(v.right) ? sig(v.right) : '∞'), pct1(v.mass)])));
      if (body.length) data.push(el('h3', { text: tr('Where the deaths fall') }), tableEl(el, { head: [x.g.groupCol || tr('Group'), x.u ? tr('Interval ({u})', { u: x.u }) : tr('Interval'), tr('Share of the group (%)')], rows: body.slice(0, 60) }), body.length > 60 ? el('p', { text: tr('and {k} more intervals', { k: body.length - 60 }) }) : null);
    }
    return { data, test: [el('h3', { text: tr('Method') }), kv(rows), el('h3', { text: tr('Estimate') }), kv(estRows(x, tr))].concat(ck.length ? [el('h3', { text: tr('Checks') }), el('ul', { class: 'chk' }, ck.map(t => el('li', { text: t })))] : []),
      analysed: trn(x.n, '1 {one}', '{n} {many}', u), entered: fin(x.unit.rows) ? trn(x.unit.rows, '1 row', '{n} rows') : undefined };
  }

  /* ---------------- the report ---------------- */
  function ofReport(c, kit) {
    const m = c.measures[0], r = kit.R(c, m);
    return Object.assign(facts(r.primary.result, r.primary.test, r.unit || {}), { mm: m, s: { one: c.one, many: c.many }, D: { decimals: m.decimals, groupCol: '', measureCol: m.name } });
  }
  const reportP = kit => p => { const t = kit.fmtP(p); return /^[<>]/.test(t) ? 'P ' + t : 'P = ' + t; };
  const reportDoc = {
    unitWords(c, kit) { const u = c && c.plan && c.plan.unit; return u && u.one ? {} : { one: kit.tr('subject'), many: kit.tr('subjects') }; },
    methodSentence(c, kit, version) {
      const x = ofReport(c, kit), tr = kit.tr, v = { t: version, c: evt(x, tr) };
      if ((c.test || x.T) === 'competing') return version ? tr('The cumulative incidence of {c}, with other events as competing events, was compared between the groups with Gray\'s test, and the subdistribution hazard ratio estimated by Fine-Gray regression, in Tally {t}.', v) : tr('The cumulative incidence of {c}, with other events as competing events, was compared between the groups with Gray\'s test, and the subdistribution hazard ratio estimated by Fine-Gray regression, in Tally.', v);
      return version ? tr('Survival from deaths known only to fall between checks was estimated by Turnbull\'s method and compared between the groups with the generalised log-rank test, with a grouped-continuous proportional hazards ratio, in Tally {t}.', v) : tr('Survival from deaths known only to fall between checks was estimated by Turnbull\'s method and compared between the groups with the generalised log-rank test, with a grouped-continuous proportional hazards ratio, in Tally.', v);
    },
    results(c, kit) {
      const { tr } = kit, x = ofReport(c, kit), t = tableOf(x, tr);
      return { tables: [{ columns: t.head, rows: t.rows }], paragraphs: [kit.bound(wordsOf(x, tr, reportP(kit)).concat(cautions(x, tr)).join(' ')), tr('How the test was chosen, the checks and the methods are in the supplementary information.')], screenOnly: [1] };
    },
    methodsFirst(c, kit) { const x = ofReport(c, kit), u = oneMany(x, kit.tr), many = x.n === 1 ? u.one : u.many; return kit.rich('{n} {many}, in {k} groups: {list}.', { n: x.n, many, k: x.counts.length, list: countsText(x, kit.tr) }); },
    usedSentence(c, kit) { const x = ofReport(c, kit), u = oneMany(x, kit.tr); return kit.tr('All {n} {many} with a time and an answer were used.', { n: x.n, many: x.n === 1 ? u.one : u.many }); },
    figure(c, kit) { const x = ofReport(c, kit); return { label: kit.tr('Figure 1.'), caption: capOf(x, kit.tr) }; },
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
      const x = facts(pr, r.primary.test, r.unit || {}), svg = figureSvg(x, tr), vb = /viewBox="0 0 (\d+) (\d+)"/.exec(svg);
      const w = Math.min(pageW, 110), h = Math.round(w * vb[2] / vb[1] * 10) / 10;
      return { ok: true, svg: svg.replace('<svg viewBox', '<svg width="' + w + 'mm" height="' + h + 'mm" viewBox'), page: { w, h } };
    },
  };

  R.register({ id: 'survivalrisks', tests: TESTS, names: NAMES, fits, runs, view, details, input, perUnit, plans, named, planWords, planCompares, planCount, plannedAs, asks, gather, screen, reportDoc, listOnly: true, unitOfPlan: true });
})(typeof window !== 'undefined' ? window : globalThis);
