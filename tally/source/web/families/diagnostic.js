// Scores and predicted risks, each with columns picked on the "You chose" page (job stats-g13-s2, 11 Dec 2026; rows 13.12, 13.14 and 13.15 of
// docs/STATS-PROGRESS.md), each picked from the list (listOnly); the measurement is the sheet's marked outcome column.
//   roc                      one score and a two-valued outcome: the ROC curve and the area under it (AUC), DeLong's standard error and 95% CI, the rank test of an
//                            area of 0.5; the level that is the condition and which way a higher score points are chosen on the page, never read from the data
//   auc_difference           two scores on the same rows and the outcome: DeLong's test of the difference of the two areas (engine door auc_difference), with each
//                            score's own curve from the engine's roc
//   decision_curve           a yes or no outcome and a risk from 0 to 1: net benefit of the model, of treating everyone and of treating no one at each threshold
//                            from 1% to 99% (Vickers and Elkin 2006)
//   prediction_performance   a yes or no outcome and a risk strictly between 0 and 1: C statistic, Brier score, calibration in the large and slope, the
//                            calibration groups and the smoothed calibration curve (ICI, E50, E90, Emax)
// The hand-over (handover.js g13Diag) reads the sheet: one row per unit, rows that share a unit refused, nothing rescaled. Numbers come only from the engine;
// the figures draw the engine's numbers. Every name from a file reaches an SVG escaped. MIT License, Copyright (c) 2026 Daniel Brady.
(function (root) {
  'use strict';
  const R = root.TallyResultFamilies || (typeof module === 'object' && module.exports && typeof require === 'function' ? require('./registry.js') : null);
  if (!R) return;
  const V = { input: { kind: 'variables' }, extra: [], report: true };
  const IDS = ['roc', 'auc_difference', 'decision_curve', 'prediction_performance'];
  const TESTS = Object.fromEntries(IDS.map(id => [id, V]));
  const NAMES = { roc: 'ROC curve and area under it (AUC)', auc_difference: 'Comparing two areas under the ROC curve (DeLong)', decision_curve: 'Decision curve (net benefit)', prediction_performance: 'Prediction model performance' };
  const NUMERIC = /^\s*[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?\s*$/, YES = ['yes', '1', 'true'], NO = ['no', '0', 'false'];
  const SCORED = ['roc', 'auc_difference'];
  const fin = v => typeof v === 'number' && Number.isFinite(v);
  const rec = v => v !== null && typeof v === 'object' && !Array.isArray(v);
  const hasCi = c => Array.isArray(c) && c.length === 2 && c.every(fin);
  const bare = s => String(s == null ? '' : s).replace(/\s*\([^)]*\)\s*$/, '').trim();
  const sig = (v, k = 3) => { if (!fin(v)) return ''; if (v === 0) return '0'; const a = Math.abs(v); return (a >= 1e-4 && a < 1e15 ? String(Number(v.toPrecision(k))) : v.toPrecision(k)).replace(/-/g, '−'); };
  const ynOf = t => { const s = String(t == null ? '' : t).trim().toLowerCase(); return YES.includes(s) ? 1 : NO.includes(s) ? 0 : -1; };
  const cut = (s, n) => { s = String(s); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
  /* the engine's refusals, under codes the adapter words (engine-adapter.js REASON_WORDS) */
  const REASONS = { a_class_is_empty: 'dx_one_class', no_events: 'dx_one_class', one_outcome_only: 'dx_one_class', outcome_needs_two_levels: 'dx_outcome_levels', positive_level_not_present: 'dx_positive_not_present',
    a_group_has_no_spread: 'dx_scores_no_spread', values_not_numbers: 'dx_scores_not_numbers', missing_values: 'dx_missing_values', too_few_units_per_class: 'dx_too_few_per_class',
    difference_has_no_spread: 'dx_difference_no_spread', several_values_per_unit_values_are_not_independent: 'dx_rows_share_units', risk_outside_0_to_1: 'dx_risk_range', risk_not_probability: 'dx_risk_open',
    outcome_not_0_or_1: 'dx_not_yes_no', separation: 'dx_separation', fit_not_converged: 'dx_not_converged', too_large: 'dx_too_large' };

  /* ---------------- the engine ---------------- */
  async function runs(A, id, input, options, unit, call) {
    const primary = Object.assign(await call(A, id, input, options || {}), { test: id }), q = primary.result;
    if (q && q.ok === false && REASONS[q.reason]) primary.result = Object.assign({}, q, { reason: REASONS[q.reason], engineReason: q.reason });
    /* two scores: each one's own ROC curve and area from the engine's roc, kept with the difference so every page that shows it has the curves */
    else if (id === 'auc_difference' && q && q.ok && rec(input)) {
      const one = async s => { const r = await call(A, 'roc', [{ name: 'score', values: s }, { name: 'outcome', values: input.outcome }], options); return r.result && r.result.ok ? r.result : null; };
      primary.result = Object.assign({}, q, { rocs: [await one(input.score1), await one(input.score2)] });
    }
    return { primary, robustness: [], power: null, means: [] };
  }
  function fits(id, input) {
    if (id === 'roc') return Array.isArray(input) && input.length === 2 && input.every(g => g && Array.isArray(g.values)) ? null : 'test_not_in_adapter';
    if (!rec(input)) return 'test_not_in_adapter';
    if (id === 'auc_difference') return Array.isArray(input.score1) && Array.isArray(input.score2) && Array.isArray(input.outcome) ? null : 'test_not_in_adapter';
    return Array.isArray(input.outcome) && Array.isArray(input.risk) ? null : 'test_not_in_adapter';
  }
  /* what the adapter's result keeps: one value per unit for the Result page's counts */
  function input(b) {
    const q = b.input, nm = (b.unit && b.unit.design && b.unit.design.measure) || '';
    const vals = Array.isArray(q) ? q[1].values.map(v => (v === (b.options || {}).positive ? 1 : 0)) : q.outcome.map(v => (v === (b.options || {}).positive || v === 1 ? 1 : 0));
    return { groups: [{ name: nm, values: vals }], missing: [{ name: nm, count: 0 }] };
  }
  const perUnit = () => 1;
  const plans = c => (c.factors === 'one' || !c.factors) && !c.summary && !c.slope && !c.start && !c.sexWithin && !c.log && !c.reps && !c.period && !c.mixed && !c.family;
  const named = (id, c) => [String((c && c.name) || '')];
  const nameOf = (id, tr) => (NAMES[id] ? tr(NAMES[id]) : '');
  const planWords = (id, o, tr) => ({ roc: tr('ROC curve and area under it, with its 95% CI'), auc_difference: tr('Difference of two areas under the ROC curve, with its 95% CI and P (DeLong)'),
    decision_curve: tr('Net benefit of the model across threshold risks'), prediction_performance: tr('C statistic, Brier score and calibration, each with its 95% CI') }[id] || '');
  const planCompares = () => ({ control: '', pairs: 1 });
  const planCount = (id, o, tr) => ({ level: id === 'roc' || id === 'auc_difference' ? tr('Level 0.05 (95% CI)') : tr('No test: an estimate'), comparisons: id === 'auc_difference' ? tr('The two scores against each other') : tr('No comparison') });
  const ASKS = ['dx_scores_missing', 'dx_risk_missing', 'dx_direction_missing', 'dx_positive_missing', 'dx_positive_not_present', 'design_roles_repeat'];
  const asks = code => ASKS.includes(code);
  /* the level of every engine result here is 0.95 (the rank test's P is read at 0.05 by the plan's own alpha) */
  const plannedAs = (an, pr) => { const lv = pr && (pr.level !== undefined ? pr.level : pr.effect && pr.effect.level); return !!pr && pr.ok === true && !!an && pr.analysis === an.id && (lv === undefined || Math.abs(lv - 0.95) < 1e-9); };

  /* ---------------- the datasheet ---------------- */
  const choiceOf = a => (a && a.flow && a.flow.choice) || {};
  function gather({ t, X, a, labels, picks, test }, { tr, PL, root: W }) {
    const id = test, cols = t.cols.map(c => ({ name: c.name, cells: c.cells.slice(0, t.rows) }));
    const w = W.TallyHandover.find({ cols, labels, options: {} });
    if (!w.ok) return { reason: tr('Mark a measurement column in the datasheet.') };
    const y = w.measure, idc = w.id, c = Object.assign({}, choiceOf(a), picks || {});
    const cell = (j, r) => String(t.cols[j].cells[r] == null ? '' : t.cols[j].cells[r]).trim(), nm = j => String(t.cols[j].name == null ? '' : t.cols[j].name).trim();
    const cand = t.cols.map((_, j) => j).filter(j => j !== y && j !== idc && nm(j));
    /* no other column to choose: never listed as a test that can run, so a sheet of one column keeps its plain page */
    if (!cand.length) return { reason: tr('Mark a group column and a measurement column in the datasheet.') };
    const at = n => cand.find(j => nm(j) === String(n == null ? '' : n).trim());
    const wanted = SCORED.includes(id) ? (Array.isArray(c.scoreColumns) ? c.scoreColumns : []) : [c.riskColumn];
    const picked = wanted.map(at).filter(j => j !== undefined), slots = wanted.map(n => { const j = at(n); return j === undefined ? '' : nm(j); });   /* slots keep their place: a second score picked first stays second */
    const left = new Map(), rows = [];
    for (const q of labels.sheet.left || []) { if (!left.has(q.row)) left.set(q.row, []); left.get(q.row).push(q); }
    for (let r = 0; r < t.rows; r++) {
      const read = [y, ...picked];
      if (read.concat(idc >= 0 ? [idc] : []).every(j => !cell(j, r))) continue;
      const lab = (left.get(r) || []).find(q => (q.col === undefined || q.col === null || q.col === y || (idc >= 0 && q.col === idc)));
      const mk0 = [y].concat(idc >= 0 ? [idc] : []).map(j => X.mark(t, r, j)).find(Boolean), mk = mk0 || (lab ? { kind: 'out', text: lab.text || '' } : null);
      const full = read.every(j => cell(j, r)) && (idc < 0 || !!cell(idc, r));
      rows.push({ row: r, id: idc >= 0 ? cell(idc, r) : String(r + 1), group: '', value: full ? cell(y, r).normalize('NFC').replace(/\s+/g, ' ') : '', holder: '', mark: mk && (mk.kind === 'out' || mk.kind === 'died') ? mk : null,
        at: picked.map(j => cell(j, r)) });
    }
    const live = rows.filter(q => !q.mark && q.value !== '');
    const factors = cand.map(j => { const v = live.map(q => cell(j, q.row)).filter(Boolean), u = [...new Set(v)], nums = u.every(x => NUMERIC.test(x)) ? u.map(Number) : [];
      return { name: nm(j), levels: u, numeric: u.length > 0 && u.every(x => NUMERIC.test(x)), shares: nums.length > 0 && nums.every(x => x >= 0 && x <= 1), open: nums.length > 0 && nums.every(x => x > 0 && x < 1), spread: u.length > 1 }; });
    const head = X.header(t, y);
    return { sheet: { cols, labels }, rows, order: [], measure: head[0], unit: head[3], unitShort: PL().unitShort(head[3]), groupCol: '', measureCol: t.cols[y].name,
      decimals: R.places(X, t, y), others: [], holder: '', factors, chosen: picked.map(nm), slots, levels: [...new Set(live.map(q => q.value))], positive: typeof c.scorePositive === 'string' ? c.scorePositive.normalize('NFC').replace(/\s+/g, ' ').trim() : '',
      direction: c.scoreDirection === 'higher' || c.scoreDirection === 'lower' ? c.scoreDirection : '', unitCol: idc >= 0 ? nm(idc) : '' };
  }

  /* ---------------- the "You chose" page ---------------- */
  const need = id => (id === 'auc_difference' ? 2 : 1);
  /* the problems of what is picked, each tied to its field: [[field key ('' for the whole), words]]; none before anything is picked */
  function problems(d, id, tr) {
    const out = [], live = d.rows.filter(r => !r.mark && r.value !== ''), f = n => d.factors.find(q => q.name === n), scored = SCORED.includes(id), twice = n => d.factors.filter(q => q.name === n).length > 1;
    if (!d.chosen.length && !d.positive && !d.direction) return out;
    for (const n of d.chosen) {
      const q = f(n);
      if (twice(n)) out.push([n, tr('More than one column is headed {f}.', { f: n })]);
      else if (q && !q.numeric) out.push([n, tr('{f} has values that are not numbers.', { f: n })]);
      else if (q && !q.spread) out.push([n, tr('{f} has the same value in every row, so it cannot tell the outcomes apart.', { f: n })]);
      else if (!scored && q && id === 'decision_curve' && !q.shares) out.push([n, tr('{f} must hold risks from 0 to 1; a percentage is not rescaled.', { f: n })]);
      else if (!scored && q && id === 'prediction_performance' && !q.open) out.push([n, tr('{f} must hold risks strictly between 0 and 1; a percentage is not rescaled.', { f: n })]);
    }
    if (scored) {
      if (d.levels.length > 2) out.push(['', tr('The outcome has {k} different values; it needs exactly 2.', { k: d.levels.length })]);
      else if (live.length && d.levels.length < 2) out.push(['', tr('The outcome needs both of its values; every row has the same one.')]);
      if (d.positive && d.levels.length && !d.levels.includes(d.positive)) out.push(['positive', tr('{v} is not an outcome in the datasheet.', { v: cut(d.positive, 30) })]);
    } else {
      if (live.some(r => ynOf(r.value) < 0)) out.push(['', tr('Each outcome must be yes or no.')]);
      else if (live.length && new Set(live.map(r => ynOf(r.value))).size < 2) out.push(['', tr('The outcome needs both yes and no.')]);
    }
    return out;
  }
  /* each problem's check row has an id of its own words, so a new problem in an old row's place is announced (as families/countpicks.js) */
  const rowId = (key, t) => { let h = 5381; for (const ch of key + '|' + t) h = ((h * 33) ^ ch.charCodeAt(0)) >>> 0; return 'dx-chk-' + h.toString(36); };
  function screen(d, an, { tr, el, PL }) {
    const id = an && an.id, live = d.rows.filter(r => !r.mark && r.value !== ''), scored = SCORED.includes(id), s = PL().subj({});
    const bad = problems(d, id, tr).map(([n, t]) => [n, t, rowId(n, t)]), general = bad.find(b => !b[0]), errKey = key => { const b = bad.find(q => q[0] === key); return b ? b[2] : null; };
    const errOf = n => { const b = bad.find(q => q[0] === n) || general; return b ? b[2] : null; };
    const k = need(id), ready = d.chosen.length === k && !bad.length && (!scored || (!!d.positive && !!d.direction));
    const pick = (label, field, value, options, save, slot, err) => el('p', {}, el('label', { class: 'doeo' }, el('span', { text: label }), ' ',
      el('select', { 'aria-label': label, 'data-field': field, 'data-slot': slot === undefined ? null : String(slot), 'aria-invalid': err ? 'true' : null, 'aria-describedby': err || null, onchange: e => save(field, e.currentTarget, slot) },
        [el('option', { value: '', text: tr('Choose') })].concat(options.map(([v, t]) => el('option', { value: v, text: t, selected: v === value ? true : null }))))));
    const more = save => {
      const cols = d.factors.filter(q => q.numeric).map(q => [q.name, q.name]);
      const saveCols = (field, node, slot) => { const fs = node.closest('[data-design]'), vals = [...fs.querySelectorAll('select[data-field="scoreColumns"]')].map(x => x.value || ''); save({ scoreColumns: vals.some(Boolean) ? vals : [] }); };
      const one = (field, node) => save({ [field]: node.value || null });
      if (!scored) return el('div', { 'data-design': 'diagnostic' }, pick(tr('Predicted risk'), 'riskColumn', d.chosen[0] || '', cols, one, undefined, errOf(d.chosen[0])));
      const slots = k === 2 ? [0, 1].map(i => pick(i ? tr('Second score') : tr('First score'), 'scoreColumns', d.slots[i] || '', cols.filter(c => c[0] === d.slots[i] || c[0] !== d.slots[1 - i]), saveCols, i, errOf(d.slots[i]))) : [pick(tr('Score'), 'scoreColumns', d.chosen[0] || '', cols, saveCols, 0, errOf(d.chosen[0]))];
      return el('div', { 'data-design': 'diagnostic' }, ...slots, pick(tr('Outcome that is the condition'), 'scorePositive', d.positive, d.levels.map(v => [v, cut(v, 40)]), one, undefined, errKey('positive') || (general ? general[2] : null)),
        pick(tr('Condition goes with'), 'scoreDirection', d.direction, [['higher', tr('Higher scores')], ['lower', tr('Lower scores')]], one));
    };
    const m = scored && d.positive ? live.filter(r => r.value === d.positive).length : !scored ? live.filter(r => ynOf(r.value) === 1).length : null;
    const nUnits = d.unitCol ? new Set(live.map(r => r.id)).size : live.length;
    const heads = [tr('Outcome'), scored ? (k === 2 ? tr('Scores') : tr('Score')) : tr('Predicted risk'), tr('Rows'), scored ? tr('With the condition') : tr('Yes'), scored ? tr('Without') : tr('No')];
    const cells = [d.measureCol, d.chosen.join(', '), String(live.length), m === null ? '' : String(m), m === null ? '' : String(live.length - m)];
    return { card: nameOf(id, tr), title: nameOf(id, tr), heads, cells, more, ready,
      checks: (ready ? [[true, scored ? tr('Score: {f}', { f: d.chosen.join(', ') }) : tr('Predicted risk: {f}', { f: d.chosen[0] })]] : bad.map(b => [false, b[1], b[2]]))
        .concat([[!d.unitCol || nUnits === live.length, d.unitCol ? tr('One row per {u}', { u: bare(d.unitCol) }) : tr('Each row taken as one {one}', { one: s.one })]]) };
  }

  /* ---------------- the facts of a result ---------------- */
  function read(p, kit) {
    const Rs = p.result, D = Rs.data;
    return Object.assign(facts(Rs.primary.result, Rs.primary.test, (Rs.handover && Rs.handover.unit) || {}, D.measure), { s: kit && kit.PL ? kit.PL().subj((p.plan && p.plan.answers) || {}) : null });
  }
  function facts(pr, T, unit, measure) {
    const g = (unit && unit.design) || {};
    return { pr, T, unit: unit || {}, g, n: unit && fin(unit.n) ? unit.n : 0, c: g.counts || { positive: 0, negative: 0 }, sc: (g.scores || []).map(bare), pos: g.positive === undefined ? '' : String(g.positive), neg: g.negative === undefined ? '' : String(g.negative),
      dir: g.direction, m: R.lowName(bare(measure || g.measure || '')), assumed: !!g.assumed };
  }
  const oneMany = (x, tr) => ({ one: (x.s && x.s.one) || tr('unit'), many: (x.s && x.s.many) || tr('units') });
  const ci = (c, tr, f = sig) => (hasCi(c) ? tr('95% CI {lo} to {hi}', { lo: f(c[0]), hi: f(c[1]) }) : '');
  const span = (c, tr, f = sig) => (hasCi(c) ? tr('{lo} to {hi}', { lo: f(c[0]), hi: f(c[1]) }).replace(/ /g, '\u00a0') : '');   /* no-break spaces: an interval never wraps in a cell */
  const pct = v => (fin(v) ? sig(v * 100, 3) : '');
  /* the headline AUC and its interval: roc's own effect, or one of the two curves of a comparison */
  const aucOf = e => (e && fin(e.estimate) ? e : null);
  /* the P of an area of 0.5: the rank test (exact for no ties with both classes under 50, as R wilcox.test) */
  const ties = pr => Array.isArray(pr.checks) && pr.checks.some(c => c && c.id === 'ties' && c.outcome === 'ties_present');
  const rankP = pr => (pr && pr.rankTest && fin(pr.rankTest.p) ? pr.rankTest.p : null);
  /* the decision curve: the thresholds at which the model's net benefit is above both treating everyone and treating no one, as runs [lo, hi] */
  function beatsRuns(curve) {
    const runs = []; let cur = null;
    for (const r of curve) { const win = r.netBenefit > Math.max(r.treatAll, 0) + 1e-12; if (win && !cur) { cur = [r.threshold, r.threshold]; runs.push(cur); } else if (win) cur[1] = r.threshold; else cur = null; }
    return runs;
  }
  function cautions(x, tr) {
    const out = [], pr = x.pr, u = oneMany(x, tr), w = Array.isArray(pr.warnings) ? pr.warnings : [];
    if (w.includes('assumes_each_value_is_a_separate_unit') || x.assumed) out.push(tr('No id column was given, so each row is taken as a different {one}; repeated readings of one {one} would make the 95% CI too narrow.', u));
    if (x.T === 'roc') {
      const ec = pr.effect.ci, p = rankP(pr);
      if (fin(pr.effect.estimate) && pr.effect.estimate < 0.5) out.push(hasCi(ec) && ec[1] < 0.5 ? tr('The area is below 0.5: scores run the other way from the one chosen. The direction is yours and is not changed to suit the data.')
        : tr('The area is below 0.5; the 95% CI includes 0.5, so the direction chosen is not shown to be wrong. The direction is yours and is not changed to suit the data.'));
      /* the rank test and DeLong's interval can differ about 0.5 (the P by ranks, the interval by the standard error): both named, neither hidden */
      if (hasCi(ec) && p !== null && p < 0.05 && ec[0] <= 0.5 && ec[1] >= 0.5) out.push(tr('The P value says the outcomes differ, but the 95% CI includes 0.5; the rank test and DeLong’s interval need not agree.'));
      else if (hasCi(ec) && p !== null && p >= 0.05 && (ec[0] > 0.5 || ec[1] < 0.5)) out.push(tr('The P value does not show a difference, but the 95% CI excludes 0.5; the rank test and DeLong’s interval need not agree.'));
      if (p !== null && pr.rankTest.method !== 'mann_whitney_exact') out.push(tr('The rank test P value uses the normal approximation without a continuity correction, so it can differ slightly from R’s wilcox.test.'));
      if (pr.effect.truncated) out.push(tr('The 95% CI was cut at 0 or 1.'));
      if (Math.min(x.c.positive, x.c.negative) < 10) out.push(tr('One outcome has fewer than 10 {many}, so the standard error is rough.', u));
      if (pr.effect.se === 0 || (w || []).includes('delong_se_zero_interval_has_no_width')) out.push(tr('The scores separate the outcomes perfectly, so the 95% CI has no width.'));
    }
    if (x.T === 'auc_difference') {
      const rs = (pr.rocs || []).filter(Boolean);
      if (rs.length < 2) out.push(tr('The curve of one score could not be drawn.'));
      if (Math.min(x.c.positive, x.c.negative) < 10) out.push(tr('One outcome has fewer than 10 {many}, so the P value is rough.', u));
    }
    if (x.T === 'decision_curve') {
      out.push(tr('The prevalence ({p}%) is that of this sample; net benefit holds for a population with the same prevalence, not for one built by choosing cases and controls separately.', { p: pct(pr.prevalence) }));
      out.push(tr('The risks are taken as given; if the model was fitted to these same rows, the net benefit is higher than it will be on new {many}. The curve has no interval.', u));
      if (pr.events < 10) out.push(tr('Only {e} {many} had the outcome, so the curve is very uncertain.', Object.assign({ e: pr.events }, u)));
    }
    if (x.T === 'prediction_performance') {
      out.push(tr('The risks are taken as given; if the model was fitted to these same rows, its performance is better than it will be on new {many}.', u));
      const small = Math.min(pr.events, pr.n - pr.events);
      if (small < 200) out.push(tr('The smaller outcome has {k} {many}. Advised before judging calibration: at least 100; about 200 for a calibration curve.', Object.assign({ k: small }, u)));
      if (!pr.calibrationSlope || !fin(pr.calibrationSlope.estimate)) out.push(tr('Every risk is the same, so there is no calibration slope.'));
      const sm = pr.smoothCalibration;
      if (sm && sm.reason) out.push(tr('The smoothed calibration curve could not be fitted: the risks are too alike for its knots, or the fit failed.'));
    }
    return out;
  }
  function wordsOf(x, tr, pOf) {
    const pr = x.pr, u = oneMany(x, tr), po = pOf || (p => R.P.eq(p));
    if (x.T === 'roc') {
      const e = pr.effect, v = Object.assign({ s: x.sc[0] || '', pos: x.pos, neg: x.neg, a: sig(e.estimate), ci: ci(e.ci, tr), pc: pct(e.estimate), w: x.dir === 'lower' ? tr('lower') : tr('higher'), t: ties(pr) ? tr(', counting ties as half') : '' }, u), p = rankP(pr);
      return [(hasCi(e.ci) ? tr('The area under the ROC curve of {s}, {pos} against {neg}, was {a} ({ci}{t}). A {one} with {pos} scored {w} than one with {neg} in {pc}% of such pairs.', v)
        : tr('The area under the ROC curve of {s}, {pos} against {neg}, was {a}{t}. A {one} with {pos} scored {w} than one with {neg} in {pc}% of such pairs.', v))]
        .concat(p === null ? [] : [R.P.bound(p < 0.05 ? tr('Scores differed between the outcomes (two-sided rank test, P = {p}).', { p: po(p) }) : tr('Scores did not differ significantly between the outcomes (two-sided rank test, P = {p}).', { p: po(p) }))]);
    }
    if (x.T === 'auc_difference') {
      const rs = pr.rocs || [], c1 = rs[0] && rs[0].effect, c2 = rs[1] && rs[1].effect, v = { s1: x.sc[0] || '', s2: x.sc[1] || '', a1: sig(pr.auc[0]), a2: sig(pr.auc[1]), d: sig(pr.difference), ci: ci(pr.ci, tr), z: sig(pr.z), p: po(pr.p) };
      return [tr('The area under the ROC curve was {a1}{c1} for {s1} and {a2}{c2} for {s2}.', Object.assign(v, { c1: c1 && hasCi(c1.ci) ? ' (' + ci(c1.ci, tr) + ')' : '', c2: c2 && hasCi(c2.ci) ? ' (' + ci(c2.ci, tr) + ')' : '' })),
        R.P.bound(tr('The difference between the areas ({s1} minus {s2}) was {d} ({ci}, z = {z}, P = {p}; DeLong’s test, both scores on the same {many}).', Object.assign(v, u)))];
    }
    if (x.T === 'decision_curve') {
      const runs = beatsRuns(pr.curve), r = q => tr('{lo}% to {hi}%', { lo: pct(q[0]), hi: pct(q[1]) });
      return [runs.length ? tr('The model’s net benefit was above both treating everyone and treating no one at threshold risks of {r}.', { r: runs.slice(0, 3).map(r).join(tr(' and ')) + (runs.length > 3 ? tr(' and {k} more ranges', { k: runs.length - 3 }) : '') })
        : tr('The model’s net benefit was not above both treating everyone and treating no one at any threshold risk from 1% to 99%.')];
    }
    const c = pr.cStatistic, s = pr.calibrationSlope, a = pr.calibrationInTheLarge, v = { c: sig(c.estimate), cci: ci(c.interval, tr), b: sig(pr.brier.score), sb: sig(pr.brier.scaled), s: s && fin(s.estimate) ? sig(s.estimate) : '', sci: s && hasCi(s.interval) ? ci(s.interval, tr) : '',
      a: sig(a.estimate), aci: ci(a.interval, tr) };
    const out = [tr('The C statistic was {c} ({cci}) and the Brier score {b} (scaled {sb}).', v), tr('Calibration in the large was {a} ({aci}).', v)];
    if (v.s) out.push(tr('The calibration slope was {s} ({sci}).', v));
    if (s && hasCi(s.interval) && s.interval[1] < 1) out.push(tr('A slope below 1: the predicted risks are too spread out, the high ones too high and the low ones too low.'));
    else if (s && hasCi(s.interval) && s.interval[0] > 1) out.push(tr('A slope above 1: the predicted risks are too narrow, the high ones too low and the low ones too high.'));
    return out;
  }
  /* the table on the Result page: units in a header row, never in a cell */
  function tableOf(x, tr) {
    const pr = x.pr;
    if (x.T === 'roc') return { head: [tr('Area under the curve'), tr('95% CI'), tr('n ({v})', { v: cut(x.pos, 20) }), tr('n ({v})', { v: cut(x.neg, 20) })], rows: [[sig(pr.effect.estimate), span(pr.effect.ci, tr), String(x.c.positive), String(x.c.negative)]] };
    if (x.T === 'auc_difference') {
      const rs = pr.rocs || [], cs = rs.map(q => (q && q.effect && hasCi(q.effect.ci) ? span(q.effect.ci, tr) : ''));
      return { head: [tr('Score'), tr('Area under the curve'), tr('95% CI')], rows: [[x.sc[0] || '', sig(pr.auc[0]), cs[0] || ''], [x.sc[1] || '', sig(pr.auc[1]), cs[1] || ''], [tr('Difference'), sig(pr.difference), span(pr.ci, tr)]] };
    }
    if (x.T === 'decision_curve') {
      const want = [0.05, 0.1, 0.2, 0.3, 0.4, 0.5], rows = pr.curve.filter(r => want.some(w => Math.abs(w - r.threshold) < 1e-9));
      return { head: [tr('Threshold risk (%)'), tr('Net benefit, model'), tr('Net benefit, treat everyone')], rows: rows.map(r => [pct(r.threshold), sig(r.netBenefit), sig(r.treatAll)]) };
    }
    const c = pr.cStatistic, s = pr.calibrationSlope, a = pr.calibrationInTheLarge;
    return { head: [tr('Measure'), tr('Estimate'), tr('95% CI')], rows: [[tr('C statistic'), sig(c.estimate), span(c.interval, tr)], [tr('Calibration in the large'), sig(a.estimate), span(a.interval, tr)]]
      .concat(s && fin(s.estimate) ? [[tr('Calibration slope'), sig(s.estimate), span(s.interval, tr)]] : []).concat([[tr('Brier score'), sig(pr.brier.score), ''], [tr('Observed / expected'), sig(a.observedExpected), '']]) };
  }
  const tableEl = (el, t) => el('table', { class: 'rtab' }, el('thead', {}, el('tr', {}, t.head.map(h => el('th', { text: h })))), el('tbody', {}, t.rows.map(r => el('tr', {}, r.map((c, i) => el(i ? 'td' : 'th', { text: c }))))));
  /* every estimate and interval: [label, text] */
  function estRows(x, tr) {
    const pr = x.pr, kv = (k, e) => [k, sig(e.estimate) + (hasCi(e.interval || e.ci) ? ', ' + ci(e.interval || e.ci, tr) : '')];
    if (x.T === 'roc') { const y = pr.youden && pr.youden.at && pr.youden.at[0];
      return [[tr('Area under the curve'), sig(pr.effect.estimate) + (hasCi(pr.effect.ci) ? ', ' + ci(pr.effect.ci, tr) : '')], [tr('Standard error (DeLong)'), sig(pr.effect.se)],
        [tr('Rank test of no difference between the outcomes (two-sided)'), rankP(pr) === null ? '' : R.P.eq(rankP(pr))]].concat(pr.test && fin(pr.test.p) ? [[tr('Wald test of an area of 0.5'), R.P.eq(pr.test.p)]] : [])
        .concat(y ? [[tr('Best threshold on these data (Youden)'), tr('score {t}: sensitivity {se}%, specificity {sp}%', { t: sig(y.threshold), se: pct(y.sensitivity), sp: pct(y.specificity) })]] : []); }
    if (x.T === 'auc_difference') return [[tr('Difference'), sig(pr.difference) + ', ' + ci(pr.ci, tr)], [tr('Standard error of the difference'), sig(pr.seDifference)], [tr('z'), sig(pr.z)], [tr('P'), R.P.eq(pr.p)],
      [tr('Covariance of the two areas'), sig(pr.covariance)]];
    if (x.T === 'decision_curve') return [[tr('Rows with the outcome'), String(pr.events) + ' / ' + String(pr.n)], [tr('Prevalence (%)'), pct(pr.prevalence)], [tr('Thresholds'), tr('1% to 99%, every 1%')]];
    const sm = pr.smoothCalibration, base = [kv(tr('C statistic'), pr.cStatistic), [tr('Brier score'), sig(pr.brier.score)], [tr('Brier score, scaled'), sig(pr.brier.scaled)], kv(tr('Calibration in the large'), pr.calibrationInTheLarge),
      [tr('Observed / expected'), sig(pr.calibrationInTheLarge.observedExpected)]].concat(pr.calibrationSlope && fin(pr.calibrationSlope.estimate) ? [kv(tr('Calibration slope'), pr.calibrationSlope)] : []);
    return base.concat(sm && !sm.reason ? [[tr('ICI (mean gap between smoothed and predicted)'), sig(sm.ici)], [tr('E50 (median gap)'), sig(sm.e50)], [tr('E90 (90th percentile of the gap)'), sig(sm.e90)], [tr('Emax (largest gap)'), sig(sm.emax)]] : []);
  }

  /* ---------------- the figures ---------------- */
  const esc = s => String(s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f￾￿]|[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g, '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const INK = '#1d2b3a', BLUE = '#0072B2', ORANGE = '#D55E00', GREY = '#6b7785';
  const T = (px, py, t, o) => '<text x="' + px.toFixed(1) + '" y="' + py.toFixed(1) + '" font-size="13" fill="' + INK + '"' + (o || '') + '>' + esc(t) + '</text>';
  /* the frame of a plot with its ticks: scales X and Y from the data range, labels away from the turned axis title */
  function frame(W, H, xr, yr, xt, yt, xl, yl, xf, yf) {
    const L = 64, Rm = 14, Tp = 14, B = 52, X = v => L + (v - xr[0]) / (xr[1] - xr[0]) * (W - L - Rm), Y = v => H - B - (v - yr[0]) / (yr[1] - yr[0]) * (H - B - Tp);
    let s = '<line x1="' + L + '" x2="' + (W - Rm) + '" y1="' + (H - B) + '" y2="' + (H - B) + '" stroke="' + INK + '"/><line x1="' + L + '" x2="' + L + '" y1="' + Tp + '" y2="' + (H - B) + '" stroke="' + INK + '"/>';
    for (const v of xt) s += '<line x1="' + X(v).toFixed(1) + '" x2="' + X(v).toFixed(1) + '" y1="' + (H - B) + '" y2="' + (H - B + 5) + '" stroke="' + INK + '"/>' + T(X(v), H - B + 19, xf(v), ' text-anchor="middle"');
    for (const v of yt) s += '<line x1="' + (L - 5) + '" x2="' + L + '" y1="' + Y(v).toFixed(1) + '" y2="' + Y(v).toFixed(1) + '" stroke="' + INK + '"/>' + T(L - 8, Y(v) + 4, yf(v), ' text-anchor="end"');
    s += T((L + W - Rm) / 2, H - 6, cut(xl, 56), ' text-anchor="middle"') + '<text transform="translate(14 ' + ((Tp + H - B) / 2).toFixed(1) + ') rotate(-90)" text-anchor="middle" font-size="13" fill="' + INK + '">' + esc(cut(yl, 44)) + '</text>';
    return { s, X, Y };
  }
  const path = (pts, X, Y, c, o) => '<polyline fill="none" stroke="' + c + '" stroke-width="2"' + (o || '') + ' points="' + pts.map(q => X(q[0]).toFixed(1) + ',' + Y(q[1]).toFixed(1)).join(' ') + '"/>';
  const unitTicks = [0, 0.25, 0.5, 0.75, 1], f2 = v => String(Number(v.toFixed(2)));
  /* a ROC curve: sensitivity against 1 - specificity (the engine's points), the diagonal of chance dashed */
  const rocPts = c => (c && Array.isArray(c.fpr) && Array.isArray(c.sensitivity) ? c.fpr.map((f, i) => [f, c.sensitivity[i]]).filter(q => q.every(fin)).reverse() : []);
  function rocChart(x, tr) {
    const W = 360, H = 340, F = frame(W, H, [0, 1], [0, 1], unitTicks, unitTicks, tr('1 − specificity'), tr('Sensitivity'), f2, f2);
    let s = F.s + '<line x1="' + F.X(0).toFixed(1) + '" y1="' + F.Y(0).toFixed(1) + '" x2="' + F.X(1).toFixed(1) + '" y2="' + F.Y(1).toFixed(1) + '" stroke="' + GREY + '" stroke-dasharray="4 3"/>';
    if (x.T === 'roc') s += path(rocPts(x.pr.curve), F.X, F.Y, BLUE);
    else {
      const rs = x.pr.rocs || [];
      [[rs[0], BLUE, '', x.sc[0]], [rs[1], ORANGE, ' stroke-dasharray="7 4"', x.sc[1]]].forEach(([r, c, dash, name], i) => { if (r) s += path(rocPts(r.curve), F.X, F.Y, c, dash);
        const ly = 232 + i * 18; s += '<line x1="190" x2="216" y1="' + ly + '" y2="' + ly + '" stroke="' + c + '" stroke-width="2"' + dash + '/>' + T(222, ly + 4, cut(name || '', 16)); });
    }
    return '<svg viewBox="0 0 ' + W + ' ' + H + '" font-family="Lexend,sans-serif" role="img" aria-label="' + esc(x.T === 'roc' ? tr('ROC curve of {s}', { s: x.sc[0] || '' }) : tr('ROC curves of {a} and {b}', { a: x.sc[0] || '', b: x.sc[1] || '' })) + '">' + s + '</svg>';
  }
  function dcaChart(x, tr) {
    const pr = x.pr, prev = pr.prevalence, lo = -0.1 * prev, hi = prev * 1.05, W = 420, H = 320, cl = v => Math.max(lo, Math.min(hi, v));
    const step = hi > 0.4 ? 0.2 : hi > 0.2 ? 0.1 : hi > 0.08 ? 0.05 : 0.02, yt = []; for (let v = 0; v <= hi + 1e-9; v += step) yt.push(Number(v.toFixed(4)));
    const F = frame(W, H, [0, 1], [lo, hi], [0, 0.2, 0.4, 0.6, 0.8, 1], yt, tr('Threshold risk (%)'), tr('Net benefit'), v => String(Math.round(v * 100)), v => String(Number(v.toFixed(2))));
    const line = (k, c, o) => path(pr.curve.map(r => [r.threshold, cl(r[k])]), F.X, F.Y, c, o);
    /* treat everyone stops where its net benefit reaches 0, at threshold = prevalence: the points above 0, then the exact root (the line on the axis to 100% says nothing) */
    const root = prev > 0.01 && prev < 0.99 ? prev : null, allPts = pr.curve.filter(r => r.treatAll >= 0 && (root === null || r.threshold < root)).map(r => [r.threshold, cl(r.treatAll)]);
    if (root !== null) allPts.push([root, 0]);
    let s = F.s + '<line x1="' + F.X(0).toFixed(1) + '" x2="' + F.X(1).toFixed(1) + '" y1="' + F.Y(0).toFixed(1) + '" y2="' + F.Y(0).toFixed(1) + '" stroke="' + GREY + '"/>' + path(allPts, F.X, F.Y, GREY, ' stroke-dasharray="7 4"') + line('netBenefit', BLUE);
    [[BLUE, '', tr('Model')], allPts.length > 1 ? [GREY, ' stroke-dasharray="7 4"', tr('Treat everyone')] : null, [GREY, '', tr('Treat no one')]].filter(Boolean).forEach(([c, d, t], i) => { const ly = 36 + i * 18; s += '<line x1="260" x2="286" y1="' + ly + '" y2="' + ly + '" stroke="' + c + '" stroke-width="2"' + d + '/>' + T(292, ly + 4, t); });
    return '<svg viewBox="0 0 ' + W + ' ' + H + '" font-family="Lexend,sans-serif" role="img" aria-label="' + esc(tr('Decision curve: net benefit across threshold risks')) + '">' + s + '</svg>';
  }
  function calChart(x, tr) {
    const pr = x.pr, W = 360, H = 340, F = frame(W, H, [0, 1], [0, 1], unitTicks, unitTicks, tr('Predicted risk'), tr('Observed share'), f2, f2), sm = pr.smoothCalibration;
    let s = F.s + '<line x1="' + F.X(0).toFixed(1) + '" y1="' + F.Y(0).toFixed(1) + '" x2="' + F.X(1).toFixed(1) + '" y2="' + F.Y(1).toFixed(1) + '" stroke="' + GREY + '" stroke-dasharray="4 3"/>';
    if (sm && Array.isArray(sm.curve)) s += path(sm.curve.map(q => [q.predicted, q.observed]).filter(q => q.every(fin)), F.X, F.Y, BLUE);
    for (const g of pr.groups || []) if (fin(g.meanRisk) && fin(g.observed)) s += '<circle cx="' + F.X(g.meanRisk).toFixed(1) + '" cy="' + F.Y(g.observed).toFixed(1) + '" r="4.5" fill="#fff" stroke="' + INK + '" stroke-width="1.5"/>';
    return '<svg viewBox="0 0 ' + W + ' ' + H + '" font-family="Lexend,sans-serif" role="img" aria-label="' + esc(tr('Calibration plot: observed share against predicted risk')) + '">' + s + '</svg>';
  }
  const capOf = (x, tr) => {
    const u = oneMany(x, tr), pr = x.pr;
    if (x.T === 'roc') return tr('ROC curve of {s} ({pos}, n = {m}; {neg}, n = {k}). Dashed line: no better than chance.', { s: x.sc[0] || '', pos: cut(x.pos, 24), neg: cut(x.neg, 24), m: x.c.positive, k: x.c.negative });
    if (x.T === 'auc_difference') return tr('ROC curves of the two scores on the same {many} ({pos}, n = {m}; {neg}, n = {k}). Dashed line: no better than chance.', Object.assign({ pos: cut(x.pos, 24), neg: cut(x.neg, 24), m: x.c.positive, k: x.c.negative }, u));
    if (x.T === 'decision_curve') return tr('Net benefit across threshold risks (n = {n} {many}, {e} with the outcome). Values below the axis are not drawn.', Object.assign({ n: pr.n, e: pr.events }, u));
    return tr('Calibration of the predicted risks (n = {n} {many}, {e} with the outcome). Circles: {g} groups by predicted risk; line: smoothed curve; dashed line: perfect calibration.', Object.assign({ n: pr.n, e: pr.events, g: (pr.groups || []).length }, u));
  };
  function figureOf(x, tr) { return { svg: x.T === 'decision_curve' ? dcaChart(x, tr) : x.T === 'prediction_performance' ? calChart(x, tr) : rocChart(x, tr), caption: capOf(x, tr) }; }
  function figure(x, kit) {
    const { el, tr } = kit, r = figureOf(x, tr);
    return el('figure', { class: 'rfig' }, el('div', { class: 'svgbox', svg: r.svg }), el('figcaption', {}, el('b', { text: tr('Figure 1.') + ' ' }), r.caption), kit.editLink());
  }

  /* ---------------- the Result page ---------------- */
  function view(p, kit) {
    const { el, tr } = kit, x = read(p, kit), ck = cautions(x, tr);
    return { words: wordsOf(x, tr), table: el('div', {}, tableEl(el, tableOf(x, tr)), ck.length ? el('h3', { class: 'ckh', text: tr('Checks') }) : null, ck.length ? el('ul', { class: 'chk' }, ck.map(t => el('li', { text: t }))) : null), figure: figure(x, kit) };
  }
  function how(x, tr) {
    if (x.T === 'roc') return tr('Area under the ROC curve as the Mann-Whitney U over m n, ties one half; standard error and 95% CI by DeLong (1988), cut at 0 and 1; P by the two-sided rank test of no difference between the outcomes');
    if (x.T === 'auc_difference') return tr('DeLong’s test (1988) of the difference of two areas under the ROC curve measured on the same rows: variance of the difference from the two variances and their covariance, z referred to the normal distribution');
    if (x.T === 'decision_curve') return tr('Net benefit = true positives / n − false positives / n × t / (1 − t) at each threshold risk t, those with a risk of t or more treated; treating everyone gives prevalence − (1 − prevalence) × t / (1 − t) (Vickers and Elkin 2006)');
    return tr('C statistic with DeLong’s standard error; Brier score; calibration in the large and slope by logistic recalibration (Cox 1958; Van Calster and colleagues 2016), Wald intervals; smoothed calibration curve by a restricted cubic spline of logit risk (Austin and Steyerberg 2019)');
  }
  function details(p, kit) {
    const { el, tr, trn, kv } = kit, x = read(p, kit), pr = x.pr, ck = cautions(x, tr), u = oneMany(x, tr);
    const direction = x.dir === 'lower' ? tr('A lower score points to {v}', { v: x.pos }) : tr('A higher score points to {v}', { v: x.pos });
    const rows = [[tr('Method'), how(x, tr)]].concat(SCORED.includes(x.T) ? [[tr('Condition'), x.pos], [tr('Direction'), direction]] : [], [[tr('{u} per outcome', { u: R.cap1(u.many) }), x.T === 'roc' || x.T === 'auc_difference' ? x.pos + ': ' + x.c.positive + ', ' + x.neg + ': ' + x.c.negative : tr('Yes: {y}, no: {n}', { y: x.c.positive, n: x.c.negative })]]);
    let data = [];
    if (x.T === 'prediction_performance') {
      data = [el('h3', { text: tr('Calibration groups') }), tableEl(el, { head: [tr('Group'), tr('n'), tr('Mean predicted risk'), tr('Observed share')], rows: (pr.groups || []).map((g, i) => [String(i + 1), String(g.n), sig(g.meanRisk), sig(g.observed)]) })];
    }
    if (x.T === 'decision_curve') data = [el('h3', { text: tr('Net benefit at each threshold') }), tableEl(el, { head: [tr('Threshold risk (%)'), tr('Net benefit, model'), tr('Net benefit, treat everyone'), tr('True positives'), tr('False positives')],
      rows: pr.curve.filter((r, i) => i % 5 === 4 || i === 0).map(r => [pct(r.threshold), sig(r.netBenefit), sig(r.treatAll), String(r.truePositives), String(r.falsePositives)]) })];
    return { data, test: [el('h3', { text: tr('Method') }), kv(rows), el('h3', { text: tr('Estimate') }), kv(estRows(x, tr))].concat(ck.length ? [el('h3', { text: tr('Checks') }), el('ul', { class: 'chk' }, ck.map(t => el('li', { text: t })))] : []),
      analysed: trn(x.n, '1 {one}', '{n} {many}', u), entered: fin(x.unit.rows) ? trn(x.unit.rows, '1 row', '{n} rows') : undefined };
  }

  /* ---------------- the report (families/registry.js reportDoc) ---------------- */
  function ofReport(c, kit) {
    const m = c.measures[0], r = kit.R(c, m);
    return Object.assign(facts(r.primary.result, r.primary.test, r.unit || {}, m.name), { mm: m, s: { one: c.one, many: c.many } });
  }
  const reportDoc = {
    /* the Result page's noun (plan.js subj: subjects when the plan names none), never the report's plain "units" (as families/countpicks.js) */
    unitWords(c, kit) { const u = c && c.plan && c.plan.unit; return u && u.one ? {} : { one: kit.tr('subject'), many: kit.tr('subjects') }; },
    methodSentence(c, kit, version) {
      const x = ofReport(c, kit), tr = kit.tr, v = { t: version, s: x.sc.join(' and ') };
      switch (c.test || x.T) {
        case 'roc': return version ? tr('The ability of {s} to tell the two outcomes apart was given as the area under the ROC curve with DeLong’s 95% CI in Tally {t}.', v) : tr('The ability of {s} to tell the two outcomes apart was given as the area under the ROC curve with DeLong’s 95% CI in Tally.', v);
        case 'auc_difference': return version ? tr('The areas under the ROC curve of {s} were compared with DeLong’s test in Tally {t}.', v) : tr('The areas under the ROC curve of {s} were compared with DeLong’s test in Tally.', v);
        case 'decision_curve': return version ? tr('The predicted risks were assessed by decision curve analysis in Tally {t}.', v) : tr('The predicted risks were assessed by decision curve analysis in Tally.', v);
        default: return version ? tr('The predicted risks were assessed for discrimination and calibration in Tally {t}.', v) : tr('The predicted risks were assessed for discrimination and calibration in Tally.', v);
      }
    },
    results(c, kit) {
      const { tr } = kit, x = ofReport(c, kit), t = tableOf(x, tr);
      return { tables: [{ columns: t.head, rows: t.rows }], paragraphs: [kit.bound(wordsOf(x, tr, v => kit.fmtP(v)).concat(cautions(x, tr)).join(' ')), tr('How the test was chosen, the checks and the methods are in the supplementary information.')], screenOnly: [1] };
    },
    methodsFirst(c, kit) {
      const x = ofReport(c, kit), u = oneMany(x, kit.tr), many = x.n === 1 ? u.one : u.many;
      return SCORED.includes(x.T) ? kit.rich('{n} {many} each had an outcome ({pos} or {neg}) and {s}.', { n: x.n, many, pos: x.pos, neg: x.neg, s: x.sc.join(' and ') })
        : kit.rich('{n} {many} each had a yes-or-no outcome and a predicted risk.', { n: x.n, many });
    },
    usedSentence(c, kit) { const x = ofReport(c, kit), u = oneMany(x, kit.tr); return kit.tr('All {n} {many} with every value were used.', { n: x.n, many: x.n === 1 ? u.one : u.many }); },
    figure(c, kit) { return { label: kit.tr('Figure 1.'), caption: capOf(ofReport(c, kit), kit.tr) }; },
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
      const pu = inp.plan && inp.plan.unit, x = Object.assign(facts(pr, r.primary.test, r.unit || {}, m.name), { s: pu && pu.one ? pu : { one: tr('subject'), many: tr('subjects') } }), fg = figureOf(x, tr), vb = /viewBox="0 0 (\d+) (\d+)"/.exec(fg.svg);
      const w = Math.min(pageW, 100), h = Math.round(w * vb[2] / vb[1] * 10) / 10;
      return { ok: true, svg: fg.svg.replace('<svg viewBox', '<svg width="' + w + 'mm" height="' + h + 'mm" viewBox'), page: { w, h } };
    },
  };

  R.register({ id: 'diagnostic', tests: TESTS, names: NAMES, fits, runs, view, details, input, perUnit, plans, named, planWords, planCompares, planCount, plannedAs, asks, gather, screen, reportDoc, listOnly: true, unitOfPlan: true });
})(typeof window !== 'undefined' ? window : globalThis);
