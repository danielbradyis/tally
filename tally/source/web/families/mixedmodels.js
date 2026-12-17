// Models of several values from each unit (job stats-g7-s1, 10 Dec 2026; rows 7.5, 7.9, 7.10 and 7.12 of docs/STATS-PROGRESS.md), each picked from the
// list. Each test id is the engine's own front-door id (engine/results/index.mjs):
//   growth, loggrowth    7.5: the same subjects read at several times, group × time, a random intercept per subject and its own slope over time where
//                        the times allow it (designSlope 'no' leaves the slope out, chosen before the run); REML, Kenward-Roger tests, a variance
//                        estimated at zero kept and named (engine/results/mixed.mjs growth; loggrowth on natural logs, ratios)
//   holders, logholders  7.9: units that share holders, the group effect with the holder as a random intercept; the variance components with
//                        their profile limits and the intraclass correlation (the share of the variance between holders) (mixed.mjs holders)
//   mixed-fallback-ladder 7.10: the planned model (the group, a random intercept per holder), and only if it cannot be fitted, one mean per holder
//                        (7.1); the rung reached and why are said; a fit with a variance at zero is valid and kept (engine/mixed/fallback.mjs)
//   geeslope             7.12: how fast a yes-or-no answer or a count changes over time, compared between groups; GEE with an exchangeable working
//                        correlation within each subject, the Mancl-DeRouen small-sample variance and t on subjects minus parameters
//                        (engine/results/geeslope.mjs)
// The hand-over (handover.js g7Run) reads the sheet and names the unit; numbers come only from the engine. MIT License, Copyright (c) 2026 Daniel Brady.
(function (root) {
  'use strict';
  const R = root.TallyResultFamilies || (typeof module === 'object' && module.exports && typeof require === 'function' ? require('./registry.js') : null);
  if (!R) return;
  const V = { input: { kind: 'variables' }, extra: [], report: true };
  const IDS = ['growth', 'loggrowth', 'holders', 'logholders', 'mixed-fallback-ladder', 'geeslope'];
  const TESTS = Object.fromEntries(IDS.map(id => [id, V]));
  const NAMES = { growth: 'Linear mixed model of the change over time', loggrowth: 'Linear mixed model of the change over time on log values',
    holders: 'Linear mixed model with the holder as a random effect (variance components and ICC)', logholders: 'Linear mixed model with the holder as a random effect, on log values',
    'mixed-fallback-ladder': 'Mixed model with a planned fallback to one mean per holder', geeslope: 'GEE of the change over time of a yes-or-no answer or a count' };
  /* the engine's analysis name for each screen id (plannedAs) */
  const ANALYSIS = { loggrowth: 'growth', logholders: 'holders' };
  const TIME = ['growth', 'loggrowth', 'geeslope'];
  const NB = ' ', NUMERIC = /^\s*[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?\s*$/, TIMES = '×';
  const fin = v => typeof v === 'number' && Number.isFinite(v);
  const andList = (xs, tr) => (xs.length < 2 ? xs.join('') : xs.slice(0, -1).join(', ') + ' ' + tr('and') + ' ' + xs[xs.length - 1]);
  const rec = v => v !== null && typeof v === 'object' && !Array.isArray(v);
  const bare = s => String(s == null ? '' : s).replace(/\s*\([^)]*\)\s*$/, '').trim();
  const unitIn = s => { const m = /\(([^)]*)\)\s*$/.exec(String(s == null ? '' : s)); return m ? m[1].trim() : ''; };
  const sig = (v, k = 4) => { if (!fin(v)) return ''; if (v === 0) return '0'; const a = Math.abs(v); return (a >= 1e-4 && a < 1e15 ? String(Number(v.toPrecision(k))) : v.toPrecision(k)).replace(/-/g, '−'); };
  const dfTxt = v => (fin(v) && Math.abs(v - Math.round(v)) < 1e-9 ? String(Math.round(v)) : sig(v, 3));
  const isLog = id => id === 'loggrowth' || id === 'logholders';
  const REASONS = {
    growth: { group_varies_within_subject: 'g7_subject_two_groups', a_factor_has_one_level: 'g7_too_few_times', bad_levels: 'g7_layout', model_not_fitted: 'g7_not_fitted', log_needs_positive_values: 'not_positive',
      missing_values: 'g7_layout', bad_columns: 'g7_layout', columns_differ_in_length: 'g7_layout', values_not_numbers: 'g7_layout', contrasts_not_computed: 'g7_not_fitted' },
    holders: { fewer_than_2_holders: 'g7_too_few_clusters', a_factor_has_one_level: 'g7_one_group', model_not_fitted: 'g7_not_fitted', contrasts_not_computed: 'g7_not_fitted', log_needs_positive_values: 'not_positive',
      bad_levels: 'g7_layout', missing_values: 'g7_layout', bad_columns: 'g7_layout', columns_differ_in_length: 'g7_layout', values_not_numbers: 'g7_layout' },
    'mixed-fallback-ladder': { 'too-few-clusters': 'g7_too_few_clusters', 'no-variation-between-clusters': 'g7_no_variation', 'predictor-varies-within-cluster': 'g7_averaging_across_groups',
      'response-constant': 'g7_no_variation', 'too-few-values': 'g7_too_few_clusters', 'effects-not-estimable': 'g7_layout', 'no-residual-variation': 'g7_no_variation', 'estimate-not-finite': 'g7_layout' },
    geeslope: { fewer_than_5_subjects: 'g7_gee_too_few', a_group_has_fewer_than_2_subjects: 'g7_gee_too_few', too_few_subjects_for_groups: 'g7_gee_too_few', subject_in_two_groups: 'g7_subject_two_groups',
      time_has_no_variation: 'g7_too_few_times', separation: 'g7_gee_separation', outcome_constant_in_a_group: 'g7_gee_separation' },
  };
  const kindOf = id => (id === 'loggrowth' ? 'growth' : id === 'logholders' ? 'holders' : id);
  const mapReason = (id, q) => { const m = REASONS[kindOf(id)] || {}; return q && q.ok === false ? Object.assign({}, q, { reason: m[q.reason] || 'g7_layout', engineReason: q.reason }) : q; };

  /* ---------------- the engine ---------------- */
  async function runs(A, id, input, options, unit, call) {
    const o = rec(options) ? options : {};
    const primary = id === 'mixed-fallback-ladder' ? Object.assign(await call(A, id, { model: input.model, data: input.data }, {}), { test: id })
      : Object.assign(await call(A, id, input.data, o), { test: id });
    primary.result = mapReason(id, primary.result);
    return { primary, robustness: [], power: null, means: [] };
  }
  function fits(id, input) {
    if (!rec(input) || !rec(input.data) || !Array.isArray(input.data.y)) return 'test_not_in_adapter';
    if (id === 'mixed-fallback-ladder') return rec(input.model) && Array.isArray(input.data.c) ? null : 'test_not_in_adapter';
    if (id === 'holders' || id === 'logholders') return Array.isArray(input.data.h) ? null : 'test_not_in_adapter';
    return Array.isArray(input.data.t) && Array.isArray(input.data.s) ? null : 'test_not_in_adapter';
  }
  function input(b) {
    const d = b.input.data, order = [...new Set(d.g)], u = d.c || d.h || d.s || null;
    /* each value's unit (the cluster, holder or subject), so the Result page counts the units of each group */
    return { groups: order.map(g => Object.assign({ name: g, values: d.y.filter((_, i) => d.g[i] === g) }, u ? { units: u.filter((_, i) => d.g[i] === g).map(String) } : {})), missing: order.map(g => ({ name: g, count: 0 })) };
  }
  const perUnit = (id, x) => (rec(x) && rec(x.data) && Array.isArray(x.data.y) && fin(x.units) && x.units > 0 ? Math.max(1, x.data.y.length / x.units) : 1);
  const plans = c => !c.family && !c.reps;
  const named = (id, c) => [String((c && c.name) || '')];
  const nameOf = (id, tr) => (NAMES[id] ? tr(NAMES[id]) : '');
  const planWords = (id, o, tr) => nameOf(id, tr);
  const planCompares = () => ({ control: '', pairs: 1 });
  const planCount = (id, { alpha }, tr) => (TIME.includes(id) ? { level: tr('Significance level {a}, the group × time interaction', { a: alpha }), comparisons: tr('The groups over time') }
    : { level: tr('Significance level {a}, the groups compared', { a: alpha }), comparisons: tr('The groups') });
  const ASKS = ['g7_time_missing', 'design_roles_repeat'];
  const asks = code => ASKS.includes(code);
  const plannedAs = (an, pr) => !!pr && pr.ok === true && !!an && pr.analysis === (ANALYSIS[an.id] || an.id);

  /* ---------------- the datasheet ---------------- */
  const choiceOf = a => (a && a.flow && a.flow.choice) || {};
  const roleAt = (labels, role) => (labels && Array.isArray(labels.cols) ? labels.cols.findIndex(c => c && c.role === role) : -1);
  function gather({ t, X, a, labels, picks, test, groupNames }, { tr, PL, root: W }) {
    const id = test, cols = t.cols.map(c => ({ name: c.name, cells: c.cells.slice(0, t.rows) }));
    const w = W.TallyHandover.find({ cols, labels, options: { order: groupNames } });
    if (!w.ok || w.group < 0 || w.measure < 0) return { reason: tr('Mark a group column and a measurement column in the datasheet.') };
    const y = w.measure, jg = w.group, idc = w.id, jh = w.holder >= 0 ? w.holder : -1, jd = roleAt(labels, 'date'), c = Object.assign({}, choiceOf(a), picks || {});
    const cell = (j, r) => String(t.cols[j].cells[r] == null ? '' : t.cols[j].cells[r]).trim(), nm = j => String(t.cols[j].name == null ? '' : t.cols[j].name).trim();
    const cand = t.cols.map((_, j) => j).filter(j => ![y, jg, idc, jh].includes(j) && nm(j));
    const at = n => cand.find(j => nm(j) === String(n == null ? '' : n).trim());
    const jt = TIME.includes(id) ? (at(c.designTime) !== undefined ? at(c.designTime) : jd >= 0 && cand.includes(jd) ? jd : -1) : -1;
    const rows = [], left = new Map();
    for (const q of labels.sheet.left || []) { if (!left.has(q.row)) left.set(q.row, []); left.get(q.row).push(q); }
    for (let r = 0; r < t.rows; r++) {
      const g = cell(jg, r), v = cell(y, r);
      if (!g && !v) continue;
      const lab = (left.get(r) || []).find(q => q.col === undefined || q.col === null || q.col === y || (idc >= 0 && q.col === idc));
      const mk0 = X.mark(t, r, y) || (idc >= 0 ? X.mark(t, r, idc) : null), mk = mk0 || (lab ? { kind: 'out', text: lab.text || '' } : null);
      rows.push({ row: r, id: idc >= 0 ? cell(idc, r) : String(r + 1), group: g, value: jt >= 0 && !cell(jt, r) ? '' : v, holder: jh >= 0 ? cell(jh, r) : '', at: jt >= 0 ? [cell(jt, r)] : [],
        mark: mk && (mk.kind === 'out' || mk.kind === 'died') ? mk : null });
    }
    const seen = [...new Set(rows.map(q => q.group).filter(Boolean))];
    const order = groupNames.length && groupNames.every(n => seen.includes(n)) && seen.every(n => groupNames.includes(n)) ? groupNames : seen;
    const times = cand.map(j => ({ name: nm(j), numeric: rows.some(q => cell(j, q.row)) && rows.filter(q => !q.mark && cell(j, q.row)).every(q => NUMERIC.test(cell(j, q.row))) }));
    /* the unit the hand-over will send (rule 1), counted from its own labels, so this page and the result say the same unit and n (G7-S1 fix round 1) */
    const H = W.TallyHandover, units = H.g7Units ? H.g7Units({ cols, labels, chosen: { id, factors: 'one', k: order.length, designTime: jt >= 0 ? nm(jt) : c.designTime, designSummary: c.designSummary, designSlope: c.designSlope }, options: { order } }) : null;
    const head = X.header(t, y), lc = labels.cols && labels.cols[y];
    return { sheet: { cols, labels }, rows, order, measure: head[0], unit: head[3], unitShort: PL().unitShort(head[3]), groupCol: t.cols[jg].name, measureCol: t.cols[y].name,
      decimals: R.places(X, t, y), others: [], holder: jh >= 0 ? nm(jh) : '', idCol: idc >= 0 ? nm(idc) : '', times, time: jt >= 0 ? nm(jt) : '', units,
      slope: c.designSlope === 'no' ? 'no' : 'yes', yesNo: !!(lc && lc.sort === 'yesno') };
  }

  /* the one plural of the datasheet (sheet.js plural: mouse, mice), a plain s where the sheet is not loaded */
  const manyOf = w => (root.TallySheet && typeof root.TallySheet.plural === 'function' ? root.TallySheet.plural(w) : w + 's');
  /* ---------------- the "You chose" page ---------------- */
  const rowId = (key, t) => { let h = 5381; for (const ch of key + '|' + t) h = ((h * 33) ^ ch.charCodeAt(0)) >>> 0; return 'mm-chk-' + h.toString(36); };
  function problems(d, id, tr) {
    const out = [];
    if (TIME.includes(id)) {
      if (!d.idCol) out.push(['id', tr('Mark the column that names each subject in the datasheet.')]);
      if (!d.time) { out.push(['time', tr('Choose the column of the times.')]); return out; }
      const tc = d.times.find(q => q.name === d.time);
      if (tc && !tc.numeric) out.push(['time', tr('{f} has times that are not numbers.', { f: d.time })]);
    }
    if ((id === 'holders' || id === 'logholders') && !d.holder) out.push(['holder', tr('Mark the column that says which holder each row was in.')]);
    if ((id === 'mixed-fallback-ladder') && d.order.length !== 2) out.push(['groups', tr('This model compares 2 groups, and you have {k}.', { k: d.order.length })]);
    return out;
  }
  function screen(d, an, { tr, el, list }) {
    const id = an && an.id, live = d.rows.filter(r => !r.mark && r.value !== ''), bad = problems(d, id, tr).map(([k, t]) => [k, t, rowId(k, t)]);
    const errKey = key => { const b = bad.find(q => q[0] === key); return b ? b[2] : null; };
    /* the unit and its n are the hand-over's own (d.units, rule 1), so this page and the result say the same (G7-S1 fix round 1) */
    const U = d.units, unitCol = U && U.column ? U.column : TIME.includes(id) ? d.idCol : d.holder || d.idCol;
    const per = g => { if (U) { const q = U.per.find(z => z.group === g); return String(q ? q.n : 0); } return String(new Set(live.filter(r => r.group === g).map(r => (TIME.includes(id) || !d.holder ? r.id : r.holder))).size); };
    const more = !TIME.includes(id) ? null : save => {
      const tErr = errKey('time');
      return el('div', { 'data-design': 'overtime' },
        el('p', {}, el('label', { class: 'doeo' }, el('span', { text: tr('Time') }), ' ',
          el('select', { 'aria-label': tr('Time'), 'data-field': 'designTime', 'aria-invalid': tErr ? 'true' : null, 'aria-describedby': tErr, onchange: e => save({ designTime: e.currentTarget.value || null }) },
            [el('option', { value: '', text: tr('Choose a column') })].concat(d.times.map(q => el('option', { value: q.name, text: q.name, selected: d.time === q.name ? true : null })))))),
        id === 'geeslope' ? null : el('p', {}, el('label', { class: 'doeo' }, el('span', { text: tr('Each subject has its own slope') }), ' ',
          el('select', { 'aria-label': tr('Each subject has its own slope'), 'data-field': 'designSlope', onchange: e => save({ designSlope: e.currentTarget.value === 'no' ? 'no' : 'yes' }) },
            [['yes', tr('Yes, where the times allow')], ['no', tr('No')]].map(([v, t]) => el('option', { value: v, text: t, selected: d.slope === v ? true : null }))))));
    };
    const heads = [tr('Columns'), tr('Groups'), tr('{u}: how many per group', { u: bare(unitCol || tr('Unit')) }), tr('Rows')];
    const cells = [[d.groupCol, d.measureCol].concat(d.time ? [d.time] : [], d.holder ? [d.holder] : [], d.idCol ? [d.idCol] : []).join(', '), d.order.join(', '), list(d.order.map(per)), String(live.length)];
    const values = id === 'geeslope' ? [live.length > 0 && (d.yesNo || live.every(r => /^\d+$/.test(r.value))), d.yesNo ? tr('Answers yes or no') : tr('Counts: whole numbers, 0 or more')]
      : isLog(id) ? [live.length > 0 && live.every(r => NUMERIC.test(r.value) && Number(r.value) > 0), tr('Numeric values above zero')] : [live.length > 0 && live.every(r => NUMERIC.test(r.value)), tr('Numeric values')];
    /* the n of units and the n in each group, said once on the unit's own check row (brief: n of units and n per group shown before the run) */
    const counted = w => tr('{n} {w}, {parts}', { w: manyOf(w), n: U ? U.n : new Set(live.map(r => (TIME.includes(id) || !d.holder ? r.id : r.holder))).size, parts: list(d.order.map(g => tr('{k} in {g}', { k: per(g), g }))) });
    const uw = bare(unitCol || (TIME.includes(id) ? tr('subject') : tr('holder'))).toLowerCase();
    const unitLine = TIME.includes(id) ? [!!d.idCol, tr('Every reading of each {s} used, the {s} the unit: {c}', { s: uw, c: counted(uw) })]
      : [!!(d.holder || d.idCol), tr('Every row used, with the {h} in the model: {c}', { h: uw, c: counted(uw) })];
    const checks = [[d.order.length >= 2, d.order.length === 2 ? tr('Two groups') : tr('{n} groups', { n: d.order.length })]].concat(bad.map(b => [false, b[1], b[2], 'alert']), [unitLine, values]);
    return { card: nameOf(id, tr), title: nameOf(id, tr), heads, cells, more, ready: !bad.length, checks };
  }

  /* ---------------- the facts of a result ---------------- */
  function read(p) {
    const Rs = p.result, D = Rs.data, H = (Rs.handover && Rs.handover.unit) || {};
    return facts(D, Rs.primary.result, Rs.primary.test, (Rs.planned && Rs.planned.alpha) || 0.05, H, D.groups || (Rs.input && Rs.input.groups) || []);   /* the stored result keeps the groups in its data (result.js), not the adapter's input */
  }
  function facts(D, pr, T, alpha, unit, groups) {
    const g = (unit && unit.design) || {}, u = D.unitShort || '';
    const hName = bare(g.cluster || g.holder || g.subject || unit.column || '');
    return { D, pr, T, alpha, unit: unit || {}, g, u, ut: u ? (u === '%' ? '%' : NB + u) : '', tu: unitIn(g.time), m: R.lowName(bare(D.measure || g.measure || '')), groups,
      h: hName ? R.lowName(hName) : (TIME.includes(T) ? 'subject' : 'holder'), hs: manyOf(hName ? R.lowName(hName) : (TIME.includes(T) ? 'subject' : 'holder')), n: unit && fin(unit.n) ? unit.n : 0, left: unit && fin(unit.leftMissing) ? unit.leftMissing : 0, log: isLog(T) };
  }
  const pOf = (p, shown, below) => R.P.text(p, shown, below);
  const vcs = x => (Array.isArray(x.pr.varianceComponents) ? x.pr.varianceComponents : []);
  /* a variance estimated at zero, named in one plain sentence (the fit is singular; the model is kept, as planned) */
  function singularLine(x, tr) {
    const pr = x.pr;
    if (x.T === 'mixed-fallback-ladder') return pr.boundary ? tr('The fit is singular: the variance between {hs} was estimated as zero. The model was kept as planned.', { h: x.h, hs: x.hs || manyOf(x.h) }) : '';
    const z = Array.isArray(pr.zeroVariance) ? pr.zeroVariance : [];
    if (!z.length && !(pr.fit && pr.fit.singular)) return '';
    const slope = z.some(t => /:slope$/.test(t)), level = z.some(t => !/:slope$/.test(t) && t !== 'residual');
    const what = slope && level ? tr('the variances between {hs} and of their slopes', { h: x.h, hs: x.hs || manyOf(x.h) }) : slope ? tr('the variance of the {hs}’ slopes', { h: x.h, hs: x.hs || manyOf(x.h) }) : tr('the variance between {hs}', { h: x.h, hs: x.hs || manyOf(x.h) });
    return tr('The fit is singular: {w} was estimated as zero. The model was kept as planned.', { w: what });
  }
  function noteLines(x, tr) {
    const out = [], pr = x.pr, s = singularLine(x, tr);
    if (s) out.push(s);
    if (x.T === 'growth' || x.T === 'loggrowth') {
      if (pr.model && pr.model.slopeLeftOut && (pr.cautions || []).some(c => c.id === 'subject_slopes_not_modelled')) out.push(tr('Each subject’s own slope could not be fitted, so the test assumes every subject changes at the same rate; its P value may be too small.'));
      if (pr.dfFallback) out.push(tr('Kenward-Roger could not be worked out for some tests; Satterthwaite was used there.'));
      const c = pr.counts || {}; if (c.incompleteSubjects) out.push(tr('{k} subjects missed one or more readings; their other readings were used.', { k: c.incompleteSubjects }));
    }
    if ((x.T === 'holders' || x.T === 'logholders') && pr.model && pr.model.route === 'welch_on_holder_means') out.push(tr('The groups had different numbers of {hs}, so the result is the more cautious of the model and Welch’s t-test on the {h} means.', { h: x.h, hs: x.hs || manyOf(x.h) }));
    if (x.T === 'geeslope') {
      /* the engine's own flag (the negative binomial form is checked against Tally alone): the line the other GEE screens use (clusteredyn.js cautions) */
      if (pr.validated && pr.validated !== 'reference') out.push(tr('This form of the model is not checked against a reference tool.'));
      for (const c of pr.checks || []) {
        if (c.id === 'few_subjects') out.push(tr('With {n} subjects the small-sample variance can be conservative.', { n: c.value }));
        if (c.id === 'overdispersion' && c.outcome === 'above') out.push(tr('The counts vary more than a Poisson model expects (φ = {v}); the robust variance allows for it.', { v: sig(c.value, 3) }));
      }
    }
    return out;
  }

  /* ---------------- the words ---------------- */
  function wordsOf(x, tr) {
    const { pr, T, m } = x;
    if (T === 'growth' || T === 'loggrowth') {
      const te = pr.test || {}, df = Array.isArray(te.df) ? te.df : [], n = (pr.counts && Array.isArray(pr.counts.subjectsByGroup)) ? pr.counts.subjectsByGroup.reduce((a, b) => a + b, 0) : x.n;
      /* n of subjects in each group, said once here (the details keep the counts too) */
      const per = (pr.groups || []).filter(g => g && fin(g.subjects)).map(g => tr('{k} in {g}', { k: g.subjects, g: g.name }));
      const v = { m, n, k: (pr.times || []).length, F: sig(te.value, 3), d1: dfTxt(df[0]), d2: dfTxt(df[1]), p: pOf(te.p, te.shown, te.belowFloor) };
      const sg = fin(te.p) && te.p < x.alpha;
      const out = [R.sciLine(sg ? tr('The course of {m} across the {k} time points differed between the groups', v) : tr('The course of {m} across the {k} time points did not differ significantly between the groups', v), R.P.bound(tr('(group × time interaction: F({d1}, {d2}) = {F}, P = {p}; Kenward-Roger)', v))),
        (per.length ? tr('The model used {n} subjects ({per}).', Object.assign({ per: andList(per, tr) }, v)) : tr('The model used {n} subjects.', v))];
      /* the difference at each time is in the table of comparisons below: said once there, not again here */
      return out;
    }
    if (T === 'holders' || T === 'logholders') {
      const te = pr.test || {}, ef = pr.effect || {}, gs = (pr.groups || []).map(g => g.name), nh = pr.counts ? pr.counts.holders : x.n, v0 = { h: x.h, hs: x.hs || manyOf(x.h), n: nh, m };
      const icc = pr.icc && fin(pr.icc.estimate) ? tr('ICC {i}: {pc}% of the variance of {m} lay between {hs}', Object.assign({ i: sig(pr.icc.estimate, 2), pc: sig(100 * pr.icc.estimate, 2) }, v0)) : '';
      let main;
      if (gs.length === 2 && fin(ef.estimate)) {
        const v = Object.assign({ a: gs[0], b: gs[1], d: T === 'logholders' ? sig(ef.estimate, 3) : sig(Math.abs(ef.estimate)) + x.ut, lo: sig(ef.ci[0]), hi: sig(ef.ci[1]), t: sig(te.value, 3), df: dfTxt(te.df), p: pOf(te.p, te.shown, te.belowFloor) }, v0);
        const sg = fin(te.p) && te.p < x.alpha, al = tr('allowing for variation between the {n} {hs}', v), M = R.cap1(m), ciT = tr('95% CI {lo} to {hi}; t({df}) = {t}, P = {p}; Kenward-Roger', v);
        if (!sg) main = R.sciLine(tr('{M} did not differ significantly between the {a} and {b} groups, {al}', Object.assign({ M, al }, v)), R.P.bound('(' + (T === 'logholders' ? tr('ratio of geometric means, {b} to {a}: {d}, ', v) : tr('mean difference, {b} minus {a}: {e}, ', Object.assign({ e: sig(ef.estimate) + x.ut }, v))) + ciT + ')'));
        else main = R.sciLine(T === 'logholders' ? tr('The geometric mean of {m} in the {b} group was {d} times that in the {a} group, {al}', Object.assign({ al }, v)) : ef.estimate >= 0 ? tr('{M} was {d} higher in the {b} group than in the {a} group, {al}', Object.assign({ M, al }, v)) : tr('{M} was {d} lower in the {b} group than in the {a} group, {al}', Object.assign({ M, al }, v)), R.P.bound('(' + ciT + ')'));
      } else {
        const df = Array.isArray(te.df) ? te.df : [], v = Object.assign({ k: gs.length, F: sig(te.value, 3), d1: dfTxt(df[0]), d2: dfTxt(df[1]), p: pOf(te.p, te.shown, te.belowFloor) }, v0);
        const sg = fin(te.p) && te.p < x.alpha, al = tr('allowing for variation between the {n} {hs}', v);
        main = R.sciLine(sg ? tr('{M} differed among the {k} groups, {al}', Object.assign({ M: R.cap1(m), al }, v)) : tr('{M} did not differ significantly among the {k} groups, {al}', Object.assign({ M: R.cap1(m), al }, v)), R.P.bound(tr('(F({d1}, {d2}) = {F}, P = {p}; Kenward-Roger)', v)));
      }
      return icc ? [main, icc + '.'] : [main];
    }
    if (T === 'mixed-fallback-ladder') {
      const rungs = (pr.steps || []).length, why = (pr.steps || []).filter(s => s.outcome === 'failed' || s.outcome === 'refused').map(s => failWords(s.reason, tr));
      /* the model used, named plainly (fix round 1: never the internal word "rung") */
      const lead = pr.step === 'planned' ? tr('The planned mixed model was fitted', {})
        : pr.step === 'cluster-summary' ? tr('The planned mixed model could not be fitted ({why}), so the simpler analysis planned for that case was used: one mean for each {h}, compared by least squares', { why: why.join('; '), h: x.h, hs: x.hs || manyOf(x.h) })
          : tr('The planned mixed model could not be fitted ({why}), so the simpler model planned for that case was used: the same model without the random slopes', { why: why.join('; ') });
      const eff = ladderEffect(x);
      if (!eff) return [lead + '.'];
      const v = { a: eff.a, b: eff.b, d: sig(eff.est) + x.ut, lo: sig(eff.lo), hi: sig(eff.hi), t: sig(eff.t, 3), df: dfTxt(eff.df), p: pOf(eff.p, '', false) };
      const sg = fin(eff.p) && eff.p < x.alpha, M = R.cap1(m), tail = eff.ci ? tr('95% CI {lo} to {hi}; t({df}) = {t}, P = {p}', v) : tr('SE {se}; t({df}) = {t}, P = {p}', Object.assign({ se: sig(eff.se) }, v));
      return [lead + '.', R.sciLine(sg && eff.est > 0 ? tr('{M} was higher in the {b} group than in the {a} group', Object.assign({ M }, v)) : sg ? tr('{M} was lower in the {b} group than in the {a} group', Object.assign({ M }, v)) : tr('{M} did not differ significantly between the {a} and {b} groups', Object.assign({ M }, v)), R.P.bound('(' + tr('mean difference, {b} minus {a}: {d}, ', v) + tail + ')'))];
    }
    /* geeslope: the ratio per unit of time of the odds (or rates), each group against the first */
    /* the direction in plain words, never the column's name inside the grammar (fix round 1): the odds of a yes, or the rate of the counts */
    const te = pr.test || {}, ef = pr.effect || {}, gs = (pr.groups || []).map(g => g.name), what = pr.family === 'binomial' ? tr('the odds of a yes') : tr('the rate of the counts');
    const n = pr.model ? pr.model.subjects : x.n, per = x.tu ? x.tu.replace(/s$/, '') : tr('unit of time');
    if (gs.length === 2 && fin(ef.estimate)) {
      const v = { m, w: what, a: gs[0], b: gs[1], r: sig(ef.estimate, 3), lo: sig(ef.ci[0], 3), hi: sig(ef.ci[1], 3), t: sig(te.value, 3), df: dfTxt(te.df), p: pOf(te.p, te.shown, te.belowFloor), n, per };
      /* the direction of each group in words, from its own factor per unit of time (the table gives the factors; a ratio above 1 alone does not say
         that either group rose), then the ratio once */
      const fOf = name => { const g = (pr.groups || []).find(q => q && q.name === name); return g && g.perUnitTime && fin(g.perUnitTime.estimate) && g.perUnitTime.estimate > 0 ? g.perUnitTime.estimate : NaN; };
      const fa = fOf(gs[0]), fb = fOf(gs[1]), up = f => f >= 1;
      const way = !(fin(fa) && fin(fb)) ? '' : up(fa) === up(fb) ? (up(fa) ? tr('{w} rose over time in both groups', v) : tr('{w} fell over time in both groups', v))
        : up(fb) ? tr('{w} rose over time in {b} and fell in {a}', v) : tr('{w} fell over time in {b} and rose in {a}', v);
      if (!(fin(te.p) && te.p < x.alpha)) return [R.sciLine(tr('Across {n} subjects, the change over time in {w} did not differ significantly between the {a} and {b} groups', v), R.P.bound(tr('(ratio of the change factors per {per}, {b} to {a}: {r}, 95% CI {lo} to {hi}; t({df}) = {t}, P = {p})', v)))];
      const lead = way ? tr('Across {n} subjects, {way}; per {per}, its factor in {b} was {r} times that in {a}', Object.assign({ way }, v))
        : tr('Across {n} subjects, the factor by which {w} changed per {per} in {b} was {r} times that in {a}', v);
      return [R.sciLine(lead, R.P.bound(tr('(95% CI {lo} to {hi}; t({df}) = {t}, P = {p})', v)))];
    }
    const df = Array.isArray(te.df) ? te.df : [], v = { m, w: what, k: gs.length, n, F: sig(te.value, 3), d1: dfTxt(df[0]), d2: dfTxt(df[1]), p: pOf(te.p, te.shown, te.belowFloor) };
    return [R.sciLine(tr('Across {n} subjects, the change over time of {w} was compared between the {k} groups, each against {a}', Object.assign({ a: gs[0] }, v)), R.P.bound(tr('(Wald F({d1}, {d2}) = {F}, P = {p}, as information; the pairs are Holm-adjusted)', v)))];
  }
  /* why a rung of the ladder was left, in plain words */
  function failWords(code, tr) {
    const c = String(code || '');
    if (/converg/.test(c)) return tr('it did not converge');
    if (/identif/.test(c)) return tr('its random effect could not be told apart from the error');
    if (/too-many/.test(c)) return tr('it was too large to fit');
    return tr('the fit failed');
  }
  /* the difference of the two groups at the rung reached: the mixed model's own test of the group coefficient (Kenward-Roger), or the least squares one on the holder means */
  function ladderEffect(x) {
    const pr = x.pr, lv = x.groups.map(g => g.name);
    if (lv.length !== 2) return null;
    if (pr.step === 'cluster-summary' && pr.summary) {
      const s = pr.summary, j = (s.names || []).findIndex(n => n.charAt(0) === 'g' && lv.includes(n.slice(1)));
      if (j < 0) return null;
      const b = s.names[j].slice(1), a = lv.find(g => g !== b);
      return { a, b, est: s.coefficients[j], se: s.se[j], t: s.t[j], df: s.dfResidual, p: s.p[j], ci: false };
    }
    const tests = pr.fit && Array.isArray(pr.fit.tests) ? pr.fit.tests : [], q = tests.find(t => t && t.ok && typeof t.name === 'string' && t.name.charAt(0) === 'g' && lv.includes(t.name.slice(1)));
    if (!q) return null;
    const b = q.name.slice(1), a = lv.find(g => g !== b);
    return { a, b, est: q.estimate, se: q.se, t: q.t, df: q.df, p: q.p, lo: q.lower, hi: q.upper, ci: true, method: q.method };
  }

  /* ---------------- the tables ---------------- */
  function vcTable(x, tr) {
    const v = vcs(x).length ? vcs(x) : (x.pr.fit && Array.isArray(x.pr.fit.varcomp) ? x.pr.fit.varcomp.map(c => ({ term: 'holder', effect: 'intercept', variance: c.cov[0][0], sd: c.sd[0], zeroVariance: !!c.zeroVariance[0] }))
      .concat([{ term: 'residual', variance: x.pr.fit.sigma2, sd: x.pr.fit.sigma }]) : []);
    if (!v.length) return null;
    const u2 = x.log ? '' : x.u ? ' (' + x.u + '²)' : '', u1 = x.log ? '' : x.u ? ' (' + x.u + ')' : '';
    const nameOfRow = c => (c.term === 'residual' ? tr('Residual') : c.effect === 'slope' ? tr('Slope of each {h}', { h: x.h, hs: x.hs || manyOf(x.h) }) : tr('Between {hs}', { h: x.h, hs: x.hs || manyOf(x.h) }));
    /* the limits column only when the engine gave limits (the ladder's fit has none): no empty column */
    const lim = v.some(c => c.limits);
    return { head: [tr('Source'), tr('Variance{u}', { u: u2 }), tr('SD{u}', { u: u1 })].concat(lim ? [tr('95% CI of the variance')] : []),
      rows: v.map(c => [nameOfRow(c), sig(c.variance), sig(c.sd)].concat(lim ? [c.limits ? sig(c.lower) + ' ' + tr('to') + ' ' + (c.upperUnbounded ? '∞' : sig(c.upper)) : ''] : [])) };
  }
  function tableOf(x, tr) {
    const { pr, T } = x, un = x.log ? '' : x.u ? ' (' + x.u + ')' : '';
    if (T === 'growth' || T === 'loggrowth') {
      const em = pr.emmeans || [];
      return { head: [tr('Group'), tr('Time{u}', { u: x.tu ? ' (' + x.tu + ')' : '' }), T === 'loggrowth' ? tr('Geometric mean{u}', { u: x.u ? ' (' + x.u + ')' : '' }) : tr('Estimated mean{u}', { u: un }), tr('95% CI')],
        rows: em.map(e => [String(e.group), String(e.time), sig(e.estimate), Array.isArray(e.ci) ? sig(e.ci[0]) + ' ' + tr('to') + ' ' + sig(e.ci[1]) : '']) };
    }
    if (T === 'holders' || T === 'logholders') {
      const hb = pr.counts && pr.counts.holdersByGroup;
      return { head: [tr('Group'), tr('{hs}', { hs: R.cap1(x.hs || manyOf(x.h)) }), tr('Rows'), T === 'logholders' ? tr('Geometric mean{u}', { u: x.u ? ' (' + x.u + ')' : '' }) : tr('Estimated mean{u}', { u: un }), tr('95% CI')],
        rows: (pr.emmeans || []).map((e, i) => [String(e.group), hb ? String(hb[i]) : '', pr.groups && pr.groups[i] ? String(pr.groups[i].n) : '', sig(e.estimate), Array.isArray(e.ci) ? sig(e.ci[0]) + ' ' + tr('to') + ' ' + sig(e.ci[1]) : '']) };
    }
    if (T === 'mixed-fallback-ladder') {
      /* n of units and rows in each group; the rungs are a table of their own only when more than one was tried (pairsTable), else the sentence says the rung */
      return { head: [tr('Group'), tr('{hs}', { hs: R.cap1(x.hs || manyOf(x.h)) }), tr('Rows')],
        rows: x.groups.map(g => [String(g.name), Array.isArray(g.units) ? String(new Set(g.units).size) : '', String(g.values.length)]) };
    }
    return geeTable(x, tr);
  }
  function rungsTable(x, tr) {
    const pr = x.pr;
    return { head: [tr('Step'), tr('Model'), tr('Outcome')],
        rows: (pr.steps || []).map(s => [String(s.rung), s.step === 'planned' ? tr('Planned mixed model') : s.step === 'cluster-summary' ? tr('One mean for each {h}', { h: x.h, hs: x.hs || manyOf(x.h) }) : tr('Without the random slopes'),
          s.outcome === 'fitted' || s.outcome === 'computed' ? tr('Used') : s.outcome === 'not-possible' ? tr('Not possible') : tr('Not fitted: {why}', { why: failWords(s.reason, tr) })]) };
  }
  function geeTable(x, tr) {
    const pr = x.pr;
    const what = pr.family === 'binomial' ? tr('Odds ratio per unit of time') : tr('Rate ratio per unit of time');
    return { head: [tr('Group'), tr('Subjects'), tr('Readings'), what, tr('95% CI')],
      rows: (pr.groups || []).map(g => [String(g.name), String(g.subjects), String(g.n), sig(g.perUnitTime && g.perUnitTime.estimate, 3), g.perUnitTime && Array.isArray(g.perUnitTime.ci) ? sig(g.perUnitTime.ci[0], 3) + ' ' + tr('to') + ' ' + sig(g.perUnitTime.ci[1], 3) : '']) };
  }
  /* the pairs of three or more groups, Holm-adjusted (holders, geeslope); the groups against the control at each time (growth) */
  function pairsTable(x, tr) {
    if (x.T === 'mixed-fallback-ladder') return (x.pr.steps || []).length > 1 ? rungsTable(x, tr) : null;
    const ef = x.pr.effect, gs = (x.pr.groups || []).map(g => g.name);
    if (!ef || !Array.isArray(ef.pairs) || !ef.pairs.length) return null;
    const ratio = x.T === 'geeslope' || x.log, un = ratio ? '' : x.u ? ' (' + x.u + ')' : '';
    if (x.T === 'growth' || x.T === 'loggrowth') return { head: [tr('Comparison'), tr('Time'), ratio ? tr('Ratio') : tr('Difference{u}', { u: un }), tr('95% CI'), tr('P (Holm)')],
      rows: ef.pairs.map(q => [q.groups[0] + ' − ' + q.groups[1], String(q.time), sig(q.estimate, ratio ? 3 : 4), Array.isArray(q.ci) ? sig(q.ci[0]) + ' ' + tr('to') + ' ' + sig(q.ci[1]) : '', fin(q.pHolm) ? R.P.cell(q.pHolm, q.pHolmShown, false) : ''])};
    if (gs.length < 3) return null;
    return { head: [tr('Comparison'), ratio ? tr('Ratio') : tr('Difference{u}', { u: un }), tr('95% CI'), tr('P (Holm)')],
      rows: ef.pairs.map(q => [gs[q.of[0]] + ' − ' + gs[q.of[1]], sig(q.estimate, ratio ? 3 : 4), Array.isArray(q.ci) ? sig(q.ci[0]) + ' ' + tr('to') + ' ' + sig(q.ci[1]) : '', fin(q.pHolm) ? R.P.cell(q.pHolm, q.pHolmShown, false) : R.P.cell(q.p, q.shown, q.belowFloor)]) };
  }
  /* class mm (result.css): row labels on the numbers' baseline, number cells kept on one line with room between them (fix round 1) */
  const tableEl = (el, t) => el('table', { class: 'rtab mm' }, el('thead', {}, el('tr', {}, t.head.map(h => el('th', { text: h })))), el('tbody', {}, t.rows.map(r => el('tr', {}, r.map((c, i) => el(i ? 'td' : 'th', { text: c }))))));

  /* ---------------- the figures ---------------- */
  const LINE_DASH = ['', '7 4', '2 3', '9 3 2 3'], MARKS = ['circle', 'square', 'triangle', 'diamond'];
  const chartTheme = (kit, light) => { const C = kit.root.Charts, dark = !light && !!(kit.root.document && kit.root.document.documentElement.dataset.theme === 'dark'); return { C, th: C ? C.THEMES[dark ? 'dark' : 'light'] : null }; };
  function capOf(x, tr) {
    if (x.T === 'growth' || x.T === 'loggrowth') return tr('Estimated {w} of {m}{u} of each group at each time, from the mixed model (n = {n} subjects).', { w: x.log ? tr('geometric mean') : tr('mean'), m: x.m, u: x.u ? ' (' + x.u + ')' : '', n: x.n });
    if (x.T === 'geeslope') return '';
    if (x.T === 'mixed-fallback-ladder' && x.pr.step === 'cluster-summary') return tr('Mean {m}{u} of each {h}, by group, with the mean and SD of the {h} means (n = {n} {hs}).', { m: x.m, u: x.u ? ' (' + x.u + ')' : '', h: x.h, hs: x.hs || manyOf(x.h), n: x.n });
    return tr('{m}{u} of each row, by group, with the mean and SD of the rows; the test counts the {hs} (n = {n} {hs}, {r} rows).', { m: R.cap1(x.m), u: x.u ? ' (' + x.u + ')' : '', h: x.h, hs: x.hs || manyOf(x.h), n: x.n, r: x.unit.rows || 0 });
  }
  function figureOf(x, tr, C, th, w, h) {
    if (!C) return { error: tr('The figure code is not in this page.') };
    if (x.T === 'geeslope') return null;
    if (x.T === 'growth' || x.T === 'loggrowth') {
      const em = x.pr.emmeans || [], gs = [...new Set(em.map(e => String(e.group)))];
      if (!em.length || !em.every(e => NUMERIC.test(String(e.time)) && fin(e.estimate))) return null;
      /* each group its own colour, line pattern and marker, and its name at the end of its line (WCAG 1.4.1: colour is never the only cue) */
      const list = gs.map((g, i) => ({ pts: em.filter(e => String(e.group) === g).map(e => [Number(e.time), e.estimate]).sort((a, b) => a[0] - b[0]), color: th.series[i % th.series.length], tip: g, name: g,
        dash: LINE_DASH[i % LINE_DASH.length], marker: MARKS[i % MARKS.length], end: g }));
      const ys = list.flatMap(c => c.pts.map(p => p[1])), lo = Math.min(...ys), hi = Math.max(...ys), pad = (hi - lo) * 0.1 || 1;
      /* ticks at the times observed (a few of them), else at whole numbers when every time is one: never 1.5 on whole-number visits */
      const ts = [...new Set(em.map(e => Number(e.time)))].sort((a, b) => a - b), whole = ts.every(Number.isInteger);
      const right = 14 + Math.min(110, 7 * Math.max(...gs.map(g => g.length)));
      const r = C.curves(list, th, w, h, Object.assign({ xTitle: x.g.time || tr('Time'), yTitle: x.D.measure + (x.u ? ' (' + x.u + ')' : ''), yDomain: [lo - pad, hi + pad], margin: { l: 64, r: right }, label: tr('Estimated course of each group') },
        ts.length <= 12 ? { xTicks: ts } : { xWhole: whole }));
      return { svg: r.svg, caption: capOf(x, tr) };
    }
    let groups;
    if (x.T === 'mixed-fallback-ladder' && x.pr.step === 'cluster-summary' && x.pr.summary && x.pr.summary.data) {
      const d = x.pr.summary.data; groups = x.groups.map(g => ({ name: g.name, values: d.y.filter((_, i) => String(d.g[i]) === g.name), ids: d.c.filter((_, i) => String(d.g[i]) === g.name).map(String) }));
    } else groups = x.groups.map(g => ({ name: g.name, values: g.values.slice() }));
    if (!groups.length || groups.every(g => !g.values.length)) return null;
    const yTitle = x.D.measure + (x.u ? ' (' + x.u + ')' : '');
    return { svg: C.dotPlot(groups, th, w, h, { summary: 'mean-sd', yTitle, caption: false, label: yTitle }).svg, caption: capOf(x, tr) };
  }
  function figure(x, kit) {
    const { el, tr } = kit, { C, th } = chartTheme(kit), r = figureOf(x, tr, C, th, 420, 300);
    if (!r || !r.svg) return r && r.error ? el('div', { class: 'rfig' }, el('p', { class: 'later-note', text: r.error })) : null;
    return el('figure', { class: 'rfig' }, el('div', { class: 'svgbox', svg: r.svg }), el('figcaption', {}, el('b', { text: tr('Figure 1.') + ' ' }), r.caption), kit.editLink());
  }

  /* ---------------- the Result page ---------------- */
  function view(p, kit) {
    const { el, tr } = kit, x = read(p), ck = noteLines(x, tr), pt = pairsTable(x, tr), vt = x.T === 'geeslope' ? null : vcTable(x, tr);
    return { words: wordsOf(x, tr).map(w => R.P.main(w)), table: el('div', {}, tableEl(el, tableOf(x, tr)), pt ? tableEl(el, pt) : null,
      vt ? el('h3', { class: 'ckh', text: tr('Variance components') }) : null, vt ? tableEl(el, vt) : null,
      ck.length ? el('h3', { class: 'ckh', text: tr('Checks') }) : null, ck.length ? el('ul', { class: 'chk' }, ck.map(t => el('li', { text: t }))) : null), figure: figure(x, kit) };
  }
  function how(x, tr) {
    const pr = x.pr;
    if (x.T === 'growth' || x.T === 'loggrowth') {
      const slope = pr.model && pr.model.random === 'intercept_and_slope_per_subject';
      return (x.log ? tr('On natural logs: ') : '') + (slope ? tr('Linear mixed model, group × time with time as categories, a random intercept and slope per subject (unstructured), REML, Kenward-Roger tests')
        : tr('Linear mixed model, group × time with time as categories, a random intercept per subject, REML, Kenward-Roger tests'));
    }
    if (x.T === 'holders' || x.T === 'logholders') return (x.log ? tr('On natural logs: ') : '') + tr('Linear mixed model, the group as fixed effect and a random intercept per {h}, REML, Kenward-Roger tests; variance components with profile limits', { h: x.h, hs: x.hs || manyOf(x.h) });
    if (x.T === 'mixed-fallback-ladder') return tr('A ladder fixed before the data: the planned mixed model (a random intercept per {h}, REML, Kenward-Roger), then one mean for each {h} by least squares, left only when a fit fails', { h: x.h, hs: x.hs || manyOf(x.h) });
    return pr.family === 'binomial' ? tr('GEE logistic model, group × time with time as a number, exchangeable working correlation within each subject, Mancl-DeRouen variance, t on subjects minus parameters')
      : tr('GEE Poisson model with the dispersion estimated, group × time with time as a number, exchangeable working correlation within each subject, Mancl-DeRouen variance, t on subjects minus parameters');
  }
  function details(p, kit) {
    const { el, tr, trn, kv } = kit, x = read(p), { pr, T } = x, rows = [[tr('Test'), how(x, tr)]];
    if (T === 'growth' || T === 'loggrowth') {
      rows.push([tr('Each subject has its own slope'), x.g.slope === 'no' ? tr('No (chosen before the run)') : pr.model && pr.model.slopeLeftOut ? tr('No: it could not be fitted') : tr('Yes')]);
      if (pr.fit) rows.push([tr('Log-likelihood (REML)'), sig(pr.fit.logLik, 6)]);
      const c = pr.counts || {}; if (Array.isArray(c.subjectsByGroup)) rows.push([tr('Subjects per group'), c.subjectsByGroup.join(', ')]);
    }
    if (T === 'holders' || T === 'logholders') {
      if (pr.icc && fin(pr.icc.estimate)) rows.push([tr('Intraclass correlation (ICC)'), sig(pr.icc.estimate, 3)]);
      if (pr.counts) rows.push([tr('{hs} per group', { hs: R.cap1(x.hs || manyOf(x.h)) }), (pr.counts.holdersByGroup || []).join(', ')]);
      /* several rows of one subject inside a holder that is the unit: said, since the rows are not independent subjects (G7-S1 fix round 1) */
      if (x.g.subjectRepeats && x.g.subject) { const sw = R.lowName(bare(x.g.subject)); rows.push([tr('Readings of each {s}', { s: sw }), tr('Several, each a row inside its {h}; the {h} is the unit', { h: x.h, hs: x.hs || manyOf(x.h) })]); }
    }
    if (T === 'mixed-fallback-ladder') {
      rows.push([tr('Model used'), pr.step === 'planned' ? tr('The planned mixed model') : pr.step === 'cluster-summary' ? tr('One mean for each {h}, by least squares', { h: x.h, hs: x.hs || manyOf(x.h) }) : tr('The planned model without the random slopes')]);
      const e = ladderEffect(x); if (e && e.method) rows.push([tr('Degrees of freedom'), e.method === 'kenward-roger' ? 'Kenward-Roger' : 'Satterthwaite']);
    }
    if (T === 'geeslope' && pr.model) rows.push([tr('Working correlation'), sig(pr.model.alpha, 3)], [tr('Degrees of freedom'), dfTxt(pr.model.df)]);
    rows.push([tr('Significance level'), String(x.alpha)]);
    const units = trn(x.n, '1 ' + x.h, '{n} ' + (x.hs || manyOf(x.h))), entered = fin(x.unit.rows) ? trn(x.unit.rows, '1 row', '{n} rows') : undefined;
    const pt = pairsTable(x, tr), vt = T === 'geeslope' ? null : vcTable(x, tr);
    return { data: [el('h3', { text: tr('Estimates') }), tableEl(el, tableOf(x, tr))].concat(pt ? [tableEl(el, pt)] : [], vt ? [el('h3', { text: tr('Variance components') }), tableEl(el, vt)] : []),
      test: [el('h3', { text: tr('Test') }), kv(rows)], entered, analysed: units, unit: x.unit.column ? bare(x.unit.column) : R.cap1(x.h) };
  }

  /* ---------------- the report (families/registry.js reportDoc) ---------------- */
  const italicP = s => String(s).split(/(\bP)(?=[\s ][=<>])/).map((t, i) => (i % 2 ? { text: t, italic: true } : t)).filter(t => t !== '');
  function ofReport(c, kit) {
    const m = c.measures[0], r = kit.R(c, m), pr = r.primary.result;
    return facts({ measure: m.name, unitShort: m.unit || '', decimals: m.decimals }, pr, c.test, c.alpha || 0.05, r.unit || {}, (r.input && r.input.groups) || []);
  }
  const METHOD = {
    growth: tr => tr('a linear mixed model of the change over time (group × time, a random intercept and, where the times allowed, slope per subject), fitted by REML with Kenward-Roger tests (Kenward and Roger 1997)'),
    holders: tr => tr('a linear mixed model with the holder as a random intercept, fitted by REML with Kenward-Roger tests (Kenward and Roger 1997), and the intraclass correlation from its variance components'),
    'mixed-fallback-ladder': tr => tr('a mixed model with a fallback fixed before the data: one mean per holder by least squares if the model could not be fitted (Hayes and Moulton 2017)'),
    geeslope: tr => tr('generalised estimating equations with an exchangeable working correlation and the Mancl-DeRouen small-sample variance (Liang and Zeger 1986; Mancl and DeRouen 2001)'),
  };
  const reportDoc = {
    results(c, kit) {
      const { tr } = kit, x = ofReport(c, kit), t = tableOf(x, tr), pt = pairsTable(x, tr), vt = x.T === 'geeslope' ? null : vcTable(x, tr);
      const body = wordsOf(x, tr).concat(noteLines(x, tr), x.left ? [tr('{k} rows were left out because a value was missing.', { k: x.left })] : []).join(' ');
      return { tables: [{ columns: t.head, rows: t.rows }].concat(pt ? [{ columns: pt.head, rows: pt.rows }] : [], vt ? [{ columns: vt.head, rows: vt.rows }] : []),
        paragraphs: [italicP(R.P.main(body)), tr('How the test was chosen, the checks and the methods are in the supplementary information.')], screenOnly: [1] };
    },
    methodsFirst(c, kit) {
      const { rich } = kit, x = ofReport(c, kit), v = { m: c.measures[0].name, n: x.n, h: x.h, hs: x.hs || manyOf(x.h), rows: x.unit.rows || 0, t: bare(x.g.time || '') };
      return TIME.includes(x.T) ? rich('{m} was read at the times in {t} on each of {n} subjects ({rows} readings).', v) : rich('{m} was measured in {rows} rows from {n} {hs}.', v);
    },
    usedSentence(c, kit) {
      const { tr } = kit, x = ofReport(c, kit), rows = x.unit.rows || 0;
      return x.left ? tr('{used} of {all} rows had every value and were used; the others are described in the supplementary information.', { used: rows, all: rows + x.left }) : tr('All {n} rows had every value and were used.', { n: rows });
    },
    figure(c, kit) { const x = ofReport(c, kit); return { label: kit.tr('Figure 1.'), caption: capOf(x, kit.tr) }; },
    unitSentence(c, kit) {
      const { tr } = kit, x = ofReport(c, kit);
      return TIME.includes(x.T) ? tr('Each subject was one unit of analysis; all its readings were used in the model ({n} subjects).', { n: x.n })
        : tr('Each {h} was one unit of analysis, in the model as a random effect; all its rows were used ({n} {hs}, {r} rows).', { h: x.h, hs: x.hs || manyOf(x.h), n: x.n, r: x.unit.rows || 0 });
    },
    groupsUnit(c, kit) { const x = ofReport(c, kit), tr = kit.tr; return tr('{k} groups; {n} {hs}, the {h} the unit.', { k: x.groups.length, n: x.n, h: x.h, hs: x.hs || manyOf(x.h) }); },
    unitWords(c, kit) { const x = ofReport(c, kit); return { one: x.h, many: x.hs || manyOf(x.h) }; },
    question(c, kit) {
      const { tr } = kit, x = ofReport(c, kit), v = { m: R.lowName(bare(c.measures[0].name)) };
      return TIME.includes(x.T) ? tr('Whether {m} changed differently over time between the groups', v) : tr('Whether {m} differed between the groups, allowing for the holders', v);
    },
    methodName(c, kit) { return (METHOD[kindOf(c.test)] || (t => nameOf(c.test, t)))(kit.tr); },
    testRow(c, kit) { return how(ofReport(c, kit), kit.tr); },
    checkRows(c, kit) {
      const { tr, row } = kit, x = ofReport(c, kit), notes = noteLines(x, tr);
      const ind = TIME.includes(x.T) ? tr('{n} subjects, taken as independent of each other; the readings of one subject are modelled as related', { n: x.n })
        : tr('{n} {hs}, taken as independent of each other; the rows of one {h} are modelled as related', { n: x.n, h: x.h, hs: x.hs || manyOf(x.h) });
      const shape = x.T === 'geeslope' ? tr('No shape is assumed for the answers; the robust variance allows for a wrong working correlation') : tr('The P values assume the residuals and the random effects are roughly normal');
      return [row(tr('Independence'), ind), row(tr('Shape of the data'), shape)].concat(notes.length ? [row(tr('Notes'), notes.join(' '))] : []);
    },
    effectRows(c, kit) {
      const { tr, row } = kit, x = ofReport(c, kit), pr = x.pr;
      if ((x.T === 'holders' || x.T === 'logholders') && pr.icc && fin(pr.icc.estimate)) return [row(tr('Intraclass correlation (ICC)'), sig(pr.icc.estimate, 3))];
      return [];
    },
    draw(inp, pageW, kit) {
      const { tr } = kit, m = inp.plan.measures[0], r = m && inp.results[m.key], pr = r && r.primary && r.primary.result;
      if (!pr || !pr.ok) return { ok: false, none: true, reason: tr('no figure is drawn for this test') };
      const x = facts({ measure: m.name, unitShort: m.unit || '', decimals: 2 }, pr, r.primary.test, 0.05, r.unit || {}, (r.input && r.input.groups) || []);
      const { C, th } = chartTheme(kit, true), w = Math.min(pageW, 120), h = Math.round(w * 300 / 420 * 10) / 10, fg = C ? figureOf(x, tr, C, th, 420, 300) : null;
      if (!fg || fg.error || !fg.svg) return { ok: false, none: true, reason: tr('no figure is drawn for this test') };
      return { ok: true, svg: fg.svg.replace('<svg ', `<svg width="${w}mm" height="${h}mm" `).replace(/ width="420" height="300"/, ''), page: { w, h } };
    },
  };

  R.register({ id: 'mixedmodels', tests: TESTS, names: NAMES, fits, runs, view, details, input, perUnit, plans, named, planWords, planCompares, planCount, plannedAs, asks, gather, screen, reportDoc, noteLines,
    listOnly: true, ownCluster: true });
})(typeof window !== 'undefined' ? window : globalThis);
