// More mixed models (job stats-g7-s2, 10 Dec 2026; rows 7.7, 7.8, 7.13 and 7.18 of docs/STATS-PROGRESS.md), each picked from the list. Each test id is
// the engine's own front-door id (engine/results/index.mjs):
//   mixed-slopes-ladder  7.7: a linear mixed model with a random intercept per subject and a random slope for every part of the model that changes
//                        within a subject (the group, when each subject is measured under both; each covariate that varies within a subject), fixed
//                        by the design before the fit (Barr et al. 2013); simplified only when a fit fails, by the ladder fixed in advance: no
//                        correlations, then one slope removed at a time, smallest first (Matuschek et al. 2017; engine/mixed/slopes-ladder.mjs).
//                        Two groups: the group effect is one coefficient, its Kenward-Roger t test the joint test
//   mmrm, logmmrm        7.8 and 7.18: the same subjects read at several visits, group × visit (and the baseline covariates of the sheet), no
//                        random effects, one covariance over the visits from the pattern chosen on the "You chose" page before the run
//                        (unstructured unless another is chosen); REML, Kenward-Roger. The main result is the planned group contrast at the
//                        last visit (2 groups: its t; 3 or more: the joint F there, then every pair there, Holm-adjusted); the group × visit
//                        interaction is secondary (ruling of 10 Dec 2026; engine/results/repeated.mjs lastVisit; logmmrm on natural logs, ratios)
//   glmm                 7.13: counts (Poisson or negative binomial, log link, no exposure offset) or yes-or-no answers and successes out of
//                        trials (binomial, logit link), two groups, a random intercept for the unit of the design; the distribution chosen
//                        before the run; adaptive Gauss-Hermite quadrature with 25 nodes; the group tested by t on between-within degrees of
//                        freedom (units minus 2 for a group each unit belongs to; Li and Redden 2015), never a Wald z (engine/results/glmm.mjs)
// The hand-over (handover.js g7s2Run) reads the sheet and names the unit; numbers come only from the engine. MIT License, Copyright (c) 2026 Daniel Brady.
(function (root) {
  'use strict';
  /* the engine's denominator-df methods, named; any other string is not named */
  const MLAB = { satterthwaite: 'Satterthwaite', 'kenward-roger': 'Kenward-Roger', 'satterthwaite-empirical': 'Satterthwaite (robust)' }, mlab = m => (Object.prototype.hasOwnProperty.call(MLAB, m) ? MLAB[m] : '');
  const R = root.TallyResultFamilies || (typeof module === 'object' && module.exports && typeof require === 'function' ? require('./registry.js') : null);
  if (!R) return;
  const V = { input: { kind: 'variables' }, extra: [], report: true };
  const IDS = ['mixed-slopes-ladder', 'mmrm', 'logmmrm', 'glmm'];
  const TESTS = Object.fromEntries(IDS.map(id => [id, V]));
  const NAMES = { 'mixed-slopes-ladder': 'Mixed model with random slopes and a planned simplification ladder', mmrm: 'Mixed model for repeated measures (MMRM)',
    logmmrm: 'Mixed model for repeated measures (MMRM) on log values', glmm: 'Generalised linear mixed model of counts or yes-or-no answers' };
  /* the engine's analysis name for each screen id (plannedAs) */
  const ANALYSIS = { logmmrm: 'mmrm' };
  const VISITS = ['mmrm', 'logmmrm'];
  /* the covariance patterns of engine/mixed/repeated.mjs STRUCTURES, in its order, with their names */
  const PATTERNS = [['unstructured', 'Unstructured'], ['toeplitz', 'Toeplitz'], ['toeplitz-heterogeneous', 'Heterogeneous Toeplitz'], ['ar1', 'First-order autoregressive, AR(1)'],
    ['ar1-heterogeneous', 'Heterogeneous AR(1)'], ['compound-symmetry', 'Compound symmetry'], ['compound-symmetry-heterogeneous', 'Heterogeneous compound symmetry'],
    ['exponential', 'Spatial exponential'], ['antedependence', 'Antedependence'], ['antedependence-heterogeneous', 'Heterogeneous antedependence']];
  const FAMILIES = [['poisson', 'Poisson'], ['negative_binomial', 'Negative binomial'], ['binomial', 'Binomial']];
  const NB = ' ', NUMERIC = /^\s*[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?\s*$/;
  const fin = v => typeof v === 'number' && Number.isFinite(v);
  const rec = v => v !== null && typeof v === 'object' && !Array.isArray(v);
  const bare = s => String(s == null ? '' : s).replace(/\s*\([^)]*\)\s*$/, '').trim();
  const sig = (v, k = 4) => { if (!fin(v)) return ''; if (v === 0) return '0'; const a = Math.abs(v); return (a >= 1e-4 && a < 1e15 ? String(Number(v.toPrecision(k))) : v.toPrecision(k)).replace(/-/g, '−'); };
  const dfTxt = v => (fin(v) && Math.abs(v - Math.round(v)) < 1e-9 ? String(Math.round(v)) : sig(v, 3));
  const isLog = id => id === 'logmmrm';
  const patternName = (s, tr) => { const q = PATTERNS.find(p => p[0] === s); return q ? tr(q[1]) : ''; };
  /* a pattern's name inside a sentence: the first letter lower case, AR(1) and Toeplitz as the menu writes them (fix round 1) */
  const patternLow = (s, tr) => { const t = patternName(s, tr); return /^Toeplitz/.test(t) ? t : t.charAt(0).toLowerCase() + t.slice(1); };
  const familyName = (s, tr) => { const q = FAMILIES.find(p => p[0] === s); return q ? tr(q[1]) : ''; };
  const REASONS = {
    mmrm: { group_varies_within_subject: 'g7s2_subject_two_groups', two_readings_at_one_time: 'g7s2_time_repeats', a_factor_has_one_level: 'g7s2_too_few_times',
      fewer_than_2_subjects: 'g7s2_too_few_subjects', empty_cell: 'g7s2_empty_cell', exponential_needs_numeric_times: 'g7s2_exponential_times', log_needs_positive_values: 'not_positive' },
    'mixed-slopes-ladder': { 'no-convergence': 'g7s2_not_converged', 'random-term-not-identified': 'g7s2_not_fitted', 'too-many-random-columns': 'g7s2_not_fitted',
      'too-few-rows-per-level': 'g7s2_not_fitted', 'response-constant': 'g7s2_no_variation', 'too-few-clusters': 'g7s2_too_few_subjects', 'too-few-values': 'g7s2_too_few_subjects',
      'fixed-columns-nearly-collinear': 'g7s2_collinear' },
    glmm: { not_converged: 'g7s2_not_converged', hessian_not_positive_definite: 'g7s2_not_fitted', start_not_found: 'g7s2_not_fitted', fit_failed: 'g7s2_not_fitted',
      perfect_separation: 'g7s2_separation', level_all_zero: 'g7s2_level_all_zero', all_zero_counts: 'g7s2_no_variation', no_variation: 'g7s2_no_variation',
      too_few_levels: 'g7s2_too_few_units', group_with_one_row: 'g7s2_unit_one_row', too_much_work: 'g7s2_too_large', too_large: 'g7s2_too_large',
      fixed_columns_collinear: 'g7s2_collinear', constant_column: 'g7s2_collinear', counts_not_whole: 'g7s2_not_counts', successes_above_trials: 'g7s2_not_trials', trials_not_whole: 'g7s2_not_trials' },
  };
  const kindOf = id => (id === 'logmmrm' ? 'mmrm' : id);
  /* a model that does not converge is named as such: the engine's own code, or the fit's reason inside model_not_fitted */
  function mapReason(id, q) {
    if (!q || q.ok !== false) return q;
    const m = REASONS[kindOf(id)] || {}, inner = String(q.engineReason || '');
    const code = m[q.reason] || (q.reason === 'model_not_fitted' ? (/converg/.test(inner) ? 'g7s2_not_converged' : 'g7s2_not_fitted') : 'g7s2_layout');
    return Object.assign({}, q, { reason: code, engineReason: q.reason, engineDetail: inner || null });
  }

  /* ---------------- the engine ---------------- */
  async function runs(A, id, input, options, unit, call) {
    const o = rec(options) ? options : {};
    /* the ladder's door takes { model, data } and no options; the MMRM and the GLMM take their data and the options the hand-over set */
    const primary = id === 'mixed-slopes-ladder' ? Object.assign(await call(A, id, { model: input.model, data: input.data }, {}), { test: id })
      : Object.assign(await call(A, id, input.data, o), { test: id });
    primary.result = mapReason(id, primary.result);
    return { primary, robustness: [], power: null, means: [] };
  }
  function fits(id, input) {
    if (!rec(input) || !rec(input.data) || !Array.isArray(input.data.y)) return 'test_not_in_adapter';
    if (id === 'mixed-slopes-ladder') return rec(input.model) && Array.isArray(input.data.s) ? null : 'test_not_in_adapter';
    if (id === 'glmm') return rec(input.data.groups) && rec(input.data.x) ? null : 'test_not_in_adapter';
    return Array.isArray(input.data.t) && Array.isArray(input.data.s) ? null : 'test_not_in_adapter';
  }
  /* the groups' own values, for the page's counts: the ladder and the MMRM read g as the group label; the GLMM keeps its labels beside the 0/1 column */
  function input(b) {
    const d = b.input.data, g = Array.isArray(b.input.labels) ? b.input.labels : d.g, order = Array.isArray(b.input.order) ? b.input.order : [...new Set(g)];
    return { groups: order.map(n => ({ name: n, values: d.y.filter((_, i) => g[i] === n) })), missing: order.map(n => ({ name: n, count: 0 })) };
  }
  const perUnit = (id, x) => (rec(x) && rec(x.data) && Array.isArray(x.data.y) && fin(x.units) && x.units > 0 ? Math.max(1, x.data.y.length / x.units) : 1);
  const plans = c => !c.family && !c.reps;
  const named = (id, c) => [String((c && c.name) || '')];
  const nameOf = (id, tr) => (NAMES[id] ? tr(NAMES[id]) : '');
  const planWords = (id, o, tr) => nameOf(id, tr);
  const planCompares = () => ({ control: '', pairs: 1 });
  const planCount = (id, { alpha }, tr) => (VISITS.includes(id) ? { level: tr('Significance level {a}, the groups at the last visit', { a: alpha }), comparisons: tr('The groups at the last visit') }
    : { level: tr('Significance level {a}, the 2 groups compared', { a: alpha }), comparisons: tr('The groups') });
  const ASKS = ['g7s2_time_missing', 'g7s2_family_missing', 'g7s2_trials_missing', 'design_roles_repeat'];
  const asks = code => ASKS.includes(code);
  const plannedAs = (an, pr) => !!pr && pr.ok === true && !!an && pr.analysis === (ANALYSIS[an.id] || an.id);

  /* ---------------- the datasheet ---------------- */
  const choiceOf = a => (a && a.flow && a.flow.choice) || {};
  const rolesAt = (labels, role) => (labels && Array.isArray(labels.cols) ? labels.cols.map((c, j) => (c && c.role === role ? j : -1)).filter(j => j >= 0) : []);
  function gather({ t, X, a, labels, picks, test, groupNames }, { tr, PL, root: W }) {
    const id = test, cols = t.cols.map(c => ({ name: c.name, cells: c.cells.slice(0, t.rows) }));
    const w = W.TallyHandover.find({ cols, labels, options: { order: groupNames } });
    if (!w.ok || w.group < 0 || w.measure < 0) return { reason: tr('Mark a group column and a measurement column in the datasheet.') };
    const y = w.measure, jg = w.group, idc = w.id, jh = w.holder >= 0 ? w.holder : -1, jd = rolesAt(labels, 'date')[0] ?? -1, c = Object.assign({}, choiceOf(a), picks || {});
    const cell = (j, r) => String(t.cols[j].cells[r] == null ? '' : t.cols[j].cells[r]).trim(), nm = j => String(t.cols[j].name == null ? '' : t.cols[j].name).trim();
    const covs = rolesAt(labels, 'covariate').filter(j => ![y, jg, idc, jh].includes(j) && nm(j));
    const cand = t.cols.map((_, j) => j).filter(j => ![y, jg, idc, jh].includes(j) && !covs.includes(j) && nm(j));
    const at = n => cand.find(j => nm(j) === String(n == null ? '' : n).trim());
    const jt = VISITS.includes(id) ? (at(c.designTime) !== undefined ? at(c.designTime) : jd >= 0 && cand.includes(jd) ? jd : -1) : -1;
    const jn = id === 'glmm' && c.designFamily === 'binomial' && at(c.designTrials) !== undefined ? at(c.designTrials) : -1;
    const rows = [], left = new Map();
    for (const q of labels.sheet.left || []) { if (!left.has(q.row)) left.set(q.row, []); left.get(q.row).push(q); }
    for (let r = 0; r < t.rows; r++) {
      const g = cell(jg, r), v = cell(y, r);
      if (!g && !v) continue;
      const lab = (left.get(r) || []).find(q => q.col === undefined || q.col === null || q.col === y || (idc >= 0 && q.col === idc));
      const mk0 = X.mark(t, r, y) || (idc >= 0 ? X.mark(t, r, idc) : null), mk = mk0 || (lab ? { kind: 'out', text: lab.text || '' } : null);
      rows.push({ row: r, id: idc >= 0 ? cell(idc, r) : String(r + 1), group: g, value: v, holder: jh >= 0 ? cell(jh, r) : '', at: jt >= 0 ? [cell(jt, r)] : [],
        trials: jn >= 0 ? cell(jn, r) : '', cov: covs.map(j => cell(j, r)), mark: mk && (mk.kind === 'out' || mk.kind === 'died') ? mk : null });
    }
    const seen = [...new Set(rows.map(q => q.group).filter(Boolean))];
    const order = groupNames.length && groupNames.every(n => seen.includes(n)) && seen.every(n => groupNames.includes(n)) ? groupNames : seen;
    /* the unit the hand-over will send (rule 1), its n and n per group, and the ladder's slopes as it fixes them, so this page and the result say the same */
    const H = W.TallyHandover, units = H && H.g7Units ? H.g7Units({ cols, labels, chosen: { id, factors: 'one', k: order.length, designTime: jt >= 0 ? nm(jt) : c.designTime,
      designCovariance: c.designCovariance, designFamily: c.designFamily, designTrials: c.designTrials }, options: { order } }) : null;
    /* what changes within a subject, read as the hand-over reads it (numbers as numbers): the ladder's random slopes, an MMRM covariate that is not baseline */
    const live = rows.filter(q => !q.mark && q.value !== '');
    const val = v => (NUMERIC.test(v) ? Number(v) : v);
    const within = f => { const m = new Map(); for (const q of live) { const k = q.id, v = val(f(q)); if (!m.has(k)) m.set(k, v); else if (m.get(k) !== v) return true; } return false; };
    const slopes = id !== 'mixed-slopes-ladder' || idc < 0 ? [] : units && units.slopes ? units.slopes
      : (within(q => q.group) ? [t.cols[jg].name] : []).concat(covs.filter((j, k) => within(q => q.cov[k])).map(nm));
    const covVaries = VISITS.includes(id) && idc >= 0 ? covs.filter((j, k) => within(q => q.cov[k])).map(nm) : [];
    /* the GLMM with the holder as the unit and several rows of one subject: refused until row 7.15 */
    const glmmHolder = id === 'glmm' && jh >= 0 && idc >= 0 && labels.sheet && labels.sheet.reached !== 'each' ? (() => { const ids = live.map(q => q.id); return new Set(ids).size < ids.length; })() : false;
    const head = X.header(t, y), lc = labels.cols && labels.cols[y];
    return { sheet: { cols, labels }, rows, order, measure: head[0], unit: head[3], unitShort: PL().unitShort(head[3]), groupCol: t.cols[jg].name, measureCol: t.cols[y].name,
      decimals: R.places(X, t, y), others: [], holder: jh >= 0 ? nm(jh) : '', idCol: idc >= 0 ? nm(idc) : '', covs: covs.map(nm), slopes, covVaries, glmmHolder, units,
      times: cand.map(j => ({ name: nm(j) })), time: jt >= 0 ? nm(jt) : '', trialsCol: jn >= 0 ? nm(jn) : '',
      pattern: PATTERNS.some(p => p[0] === c.designCovariance) ? c.designCovariance : 'unstructured',
      family: lc && lc.sort === 'yesno' ? 'binomial' : FAMILIES.some(p => p[0] === c.designFamily) ? c.designFamily : '', yesNo: !!(lc && lc.sort === 'yesno'),
      unitCol: units && units.column ? units.column : id === 'glmm' ? (jh >= 0 && labels.sheet && labels.sheet.reached !== 'each' ? nm(jh) : idc >= 0 ? nm(idc) : '') : idc >= 0 ? nm(idc) : '' };
  }

  /* the one plural of the datasheet (sheet.js plural: mouse, mice), a plain s where the sheet is not loaded */
  const manyOf = w => (root.TallySheet && typeof root.TallySheet.plural === 'function' ? root.TallySheet.plural(w) : w + 's');
  /* ---------------- the "You chose" page ---------------- */
  const rowId = (key, t) => { let h = 5381; for (const ch of key + '|' + t) h = ((h * 33) ^ ch.charCodeAt(0)) >>> 0; return 'mx-chk-' + h.toString(36); };
  function problems(d, id, tr) {
    const out = [];
    if (id === 'mixed-slopes-ladder' || VISITS.includes(id)) {
      if (!d.idCol) out.push(['id', tr('Mark the column that names each subject in the datasheet.')]);
      else if (id === 'mixed-slopes-ladder' && !d.slopes.length) out.push(['slopes', tr('Neither the group nor a covariate changes within a {s}, so there is no random slope to fit.', { s: bare(d.idCol).toLowerCase() })]);
    }
    if (VISITS.includes(id) && !d.time) out.push(['time', tr('Choose the column of the visits.')]);
    if (VISITS.includes(id) && d.idCol) for (const c of d.covVaries || []) out.push(['cov', tr('{c} changes from visit to visit within one {s}; this model takes only covariates measured once, before the first visit.', { c, s: bare(d.idCol).toLowerCase() })]);
    if (id === 'glmm') {
      /* the sheet's own column nouns, never "holder" (fix round 1) */
      if (!d.unitCol) out.push(['unit', tr('Mark the column that says which subject, or which group of subjects, each row came from.')]);
      else if (d.glmmHolder) { const one = bare(d.idCol).toLowerCase(); out.push(['unit', tr('Needs one row for each {s}, and in your design several {ss} share a {h}. This model takes one level of grouping.', { s: one, ss: manyOf(one), h: bare(d.holder).toLowerCase() })]); }
      if (!d.family) out.push(['family', tr('Choose the distribution.')]);
      else if (d.family === 'binomial' && !d.yesNo && !d.trialsCol) out.push(['trials', tr('Choose the column of the number of trials.')]);
    }
    if ((id === 'mixed-slopes-ladder' || id === 'glmm') && d.order.length !== 2) out.push(['groups', tr('This model compares 2 groups, and you have {k}.', { k: d.order.length })]);
    return out;
  }
  const selectRow = (el, label, field, errId, opts, cur, save, blankText) => el('p', {}, el('label', { class: 'doeo' }, el('span', { text: label }), ' ',
    el('select', { 'aria-label': label, 'data-field': field, 'aria-invalid': errId ? 'true' : null, 'aria-describedby': errId, onchange: e => save({ [field]: e.currentTarget.value || null }) },
      (blankText ? [el('option', { value: '', text: blankText })] : []).concat(opts.map(([v, t]) => el('option', { value: v, text: t, selected: cur === v ? true : null }))))));
  function screen(d, an, { tr, el, list }) {
    const id = an && an.id, live = d.rows.filter(r => !r.mark && r.value !== ''), bad = problems(d, id, tr).map(([k, t]) => [k, t, rowId(k, t)]);
    const errKey = key => { const b = bad.find(q => q[0] === key); return b ? b[2] : null; };
    /* the unit and its n are the hand-over's own (d.units, rule 1); counted here only while the hand-over cannot run yet */
    const U = d.units, unitCol = U && U.column ? U.column : id === 'glmm' ? d.unitCol : d.idCol, unitOf = r => (id === 'glmm' && d.unitCol === d.holder ? r.holder : r.id);
    const per = g => { if (U) { const q = U.per.find(z => z.group === g); return String(q ? q.n : 0); } return String(new Set(live.filter(r => r.group === g).map(unitOf)).size); };
    const more = save => {
      if (VISITS.includes(id)) return el('div', { 'data-design': 'visits' },
        selectRow(el, tr('Visit'), 'designTime', errKey('time'), d.times.map(q => [q.name, q.name]), d.time, save, tr('Choose a column')),
        selectRow(el, tr('Covariance pattern'), 'designCovariance', null, PATTERNS.map(([v, t]) => [v, tr(t)]), d.pattern, save, ''));
      if (id === 'glmm' && !d.yesNo) return el('div', { 'data-design': 'glmm' },
        selectRow(el, tr('Distribution'), 'designFamily', errKey('family'), FAMILIES.map(([v, t]) => [v, tr(t)]), d.family, save, tr('Choose')),
        d.family === 'binomial' ? selectRow(el, tr('Trials'), 'designTrials', errKey('trials'), d.times.map(q => [q.name, q.name]), d.trialsCol, save, tr('Choose a column')) : null);
      return null;
    };
    const heads = [tr('Columns'), tr('Groups'), tr('{u}: how many per group', { u: bare(unitCol || tr('Unit')) }), tr('Rows')];
    const cells = [[d.groupCol, d.measureCol].concat(d.time ? [d.time] : [], d.trialsCol ? [d.trialsCol] : [], d.covs, d.holder ? [d.holder] : [], d.idCol ? [d.idCol] : []).join(', '), d.order.join(', '), list(d.order.map(per)), String(live.length)];
    const s = bare(unitCol || tr('subject')).toLowerCase();
    const counted = tr('{n} {w}, {parts}', { w: manyOf(s), n: U ? U.n : new Set(live.map(unitOf)).size, parts: list(d.order.map(g => tr('{k} in {g}', { k: per(g), g }))) });
    const values = id === 'glmm' ? [live.length > 0 && (d.yesNo || live.every(r => /^\d+$/.test(r.value))), d.yesNo ? tr('Answers yes or no') : d.family === 'binomial' ? tr('Successes: whole numbers, 0 up to the trials') : tr('Counts: whole numbers, 0 or more')]
      : isLog(id) ? [live.length > 0 && live.every(r => NUMERIC.test(r.value) && Number(r.value) > 0), tr('Numeric values above zero')] : [live.length > 0 && live.every(r => NUMERIC.test(r.value)), tr('Numeric values')];
    const model = id === 'mixed-slopes-ladder' ? (d.slopes.length ? [[true, tr('Random slopes for each {s}: {list}', { s, list: d.slopes.join(', ') })]] : [])
      : id === 'glmm' ? (d.family ? [[true, tr('{f} distribution, {l} link', { f: familyName(d.family, tr), l: d.family === 'binomial' ? 'logit' : 'log' })]] : []) : [];
    const unitLine = id === 'glmm' ? [!!d.unitCol, tr('Every row used, with the {h} as a random effect: {c}', { h: s, c: counted })] : [!!d.idCol, tr('Every reading of each {s} used, the {s} the unit: {c}', { s, c: counted })];
    const checks = [[d.order.length >= 2, d.order.length === 2 ? tr('Two groups') : tr('{n} groups', { n: d.order.length })]].concat(bad.map(b => [false, b[1], b[2], 'alert']), model, [unitLine, values]);
    return { card: nameOf(id, tr), title: tr('Compare groups'), heads, cells, more, ready: !bad.length, checks };
  }

  /* ---------------- the facts of a result ---------------- */
  function read(p) {
    const Rs = p.result, D = Rs.data, H = (Rs.handover && Rs.handover.unit) || {};
    return facts(D, Rs.primary.result, Rs.primary.test, (Rs.planned && Rs.planned.alpha) || 0.05, H, D.groups || (Rs.input && Rs.input.groups) || []);   /* the stored result keeps the groups in its data (result.js) */
  }
  function facts(D, pr, T, alpha, unit, groups) {
    const g = (unit && unit.design) || {}, u = D.unitShort || '';
    const hName = bare(g.unit || g.subject || unit.column || '');
    const h = hName ? R.lowName(hName) : (T === 'glmm' ? 'unit' : 'subject');
    return { D, pr, T, alpha, unit: unit || {}, g, u, ut: u ? (u === '%' ? '%' : NB + u) : '', m: R.lowName(bare(D.measure || g.measure || '')), groups,
      h, hs: manyOf(h), n: unit && fin(unit.n) ? unit.n : 0, left: unit && fin(unit.leftMissing) ? unit.leftMissing : 0, log: isLog(T) };
  }
  const pOf = (p, shown, below) => R.P.text(p, shown, below);
  /* the engine's names of the ladder's columns, in the user's words: g the second group against the first, c0, c1 the covariates */
  function termName(x, name, tr) {
    const n = String(name || '').replace(/ \(centred\)$/, ''), gs = (x.g.groups || []), cv = x.g.covariates || [];
    if (n === '(Intercept)') return tr('Intercept');
    if (n === 'g') return gs.length === 2 ? gs[1] + ' − ' + gs[0] : tr('Group');
    const m = /^c(\d+)$/.exec(n);
    return m && cv[Number(m[1])] ? bare(cv[Number(m[1])]) : n;
  }
  function structureWords(x, s, tr) {
    const v = String(s || '');
    if (v === 'maximal') return tr('As planned, with correlations');
    if (v === 'no-correlations') return tr('Without correlations');
    if (v === 'intercepts-only') return tr('Random intercepts only');
    if (/^dropped:/.test(v)) return tr('Without the slope of {list}', { list: v.slice(8).split(',').map(t => termName(x, (/\b(g|c\d+)\b/.exec(t) || [t])[0], tr)).join(', ') });
    return v;
  }
  /* why a rung of the ladder was left, in plain words */
  function failWords(code, tr) {
    const c = String(code || '');
    if (/converg/.test(c)) return tr('it did not converge');
    if (/identif/.test(c)) return tr('its random effects could not be told apart from the error');
    if (/too-many/.test(c)) return tr('it had more random effects than the data allow');
    if (/rows-per-level/.test(c)) return tr('too few rows for each subject');
    return tr('the fit failed');
  }
  function singularLine(x, tr) {
    const pr = x.pr;
    if (x.T === 'mixed-slopes-ladder') return pr.boundary ? tr('The fit is singular: a variance between {hs} was estimated as zero. The model was kept as planned.', { h: x.h, hs: x.hs }) : '';
    if (x.T === 'glmm') return pr.convergence && pr.convergence.singular ? tr('The fit is singular: the variance between {hs} was estimated as zero. The model was kept as planned.', { h: x.h, hs: x.hs }) : '';
    return '';
  }
  /* o.inDetails: All the details states the model chosen in its own row, so its notes do not say it again (fix round 1) */
  function noteLines(x, tr, o = {}) {
    const out = [], pr = x.pr, s = singularLine(x, tr);
    if (s) out.push(s);
    if (VISITS.includes(x.T)) {
      if (!o.inDetails) out.push(tr('Covariance over the visits: {p}, chosen before the run.', { p: patternName(pr.model && pr.model.residualCovariance, tr) }));
      if (pr.testReason) out.push(tr('With {n} {hs} for {k} visits, the unstructured pattern leaves too few {hs} for a trustworthy P value, so no P value or interval is given; the estimates are shown.', { n: x.n, h: x.h, hs: x.hs, k: (pr.times || []).length }));
      if (pr.dfFallback) out.push(tr('Kenward-Roger could not be worked out for some tests; Satterthwaite was used there.'));
      const c = pr.counts || {}; if (c.incompleteSubjects) out.push(tr('{k} {hs} missed one or more visits; their other readings were used.', { k: c.incompleteSubjects, h: x.h, hs: x.hs }));
    }
    if (x.T === 'mixed-slopes-ladder') {
      if (pr.secondStart && pr.secondStart.agree === false) out.push(tr('Two starting points of the fit ended in different places; the better fit is reported.'));
      const e = ladderEffect(x); if (e && e.method === 'satterthwaite') out.push(tr('Kenward-Roger could not be worked out; Satterthwaite was used.'));
    }
    if (x.T === 'glmm') {
      if (!o.inDetails) out.push(tr('Generalised linear mixed model, {f} distribution, {l} link, chosen before the run.', { f: familyName(pr.family, tr).toLowerCase(), l: pr.link }));
      if (pr.family !== 'binomial') out.push(tr('No exposure offset is used: each count is compared as it stands, so the rows should cover the same time, area or effort.'));
      const e = glmmEffect(x);
      if (e && fin(e.df)) out.push(fin(e.pT) ? (e.level === 'within' ? tr('The group is tested by t on {df} degrees of freedom (between-within: rows minus {hs} minus the terms that change within a {h}; Li and Redden 2015), not by a z test, which is too liberal with few {hs}.', { df: dfTxt(e.df), h: x.h, hs: x.hs }) : tr('The group is tested by t on {df} degrees of freedom (between-within: {hs} minus the terms that are the same for every row of a {h}; Li and Redden 2015), not by a z test, which is too liberal with few {hs}.', { df: dfTxt(e.df), h: x.h, hs: x.hs }))
        : tr('With {n} {hs}, too few are left for a trustworthy P value, so no P value or interval is given; the estimate is shown.', { n: x.n, hs: x.hs }));
      if (pr.convergence && pr.convergence.converged === false) out.push(tr('The fit did not converge; the estimates may not be the best ones.'));
      if (pr.convergence && pr.convergence.thetaAtBound) out.push(tr('The negative binomial shape reached its limit: the counts vary no more than a Poisson model expects.'));
      const od = pr.overdispersion; if (od && fin(od.p) && od.p < x.alpha) out.push(tr('The counts vary more than a Poisson model expects (ratio {r}, P = {p}); the negative binomial is the model for that, chosen before the data.', { r: sig(od.ratio, 3), p: pOf(od.p, '', false) }));
    }
    return out;
  }

  /* ---------------- the words ---------------- */
  /* the ladder's group effect: the Kenward-Roger test of the one group coefficient */
  function ladderEffect(x) {
    const pr = x.pr, gs = x.g.groups || [];
    const q = pr.fit && Array.isArray(pr.fit.tests) ? pr.fit.tests.find(t => t && t.ok && t.name === 'g') : null;
    if (!q || gs.length !== 2) return null;
    return { a: gs[0], b: gs[1], est: q.estimate, se: q.se, t: q.t, df: q.df, p: q.p, lo: q.lower, hi: q.upper, method: q.method };
  }
  const glmmEffect = x => { const f = (x.pr.fixed || []).find(q => q.name === 'g'), gs = x.g.groups || []; return f && gs.length === 2 ? Object.assign({ a: gs[0], b: gs[1] }, f) : null; };
  function wordsOf(x, tr) {
    const { pr, T, m } = x;
    if (VISITS.includes(T)) {
      /* the main result: the planned group contrast at the last visit; the group x visit interaction after it, as secondary (ruling of 10 Dec 2026) */
      const lv = pr.lastVisit || {}, n = pr.counts && fin(pr.counts.subjects) ? pr.counts.subjects : x.n, out = [];
      const base = { m, n, h: x.h, hs: x.hs, t: lv.time, k: (pr.groups || []).length };
      if ((pr.groups || []).length === 2) {
        const q = (lv.pairs || [])[0];
        if (q && fin(q.estimate)) {
          const v = Object.assign({}, base, { a: q.groups[1], b: q.groups[0], d: sig(q.estimate, x.log ? 3 : 4) + (x.log ? '' : x.ut) });
          const sg = fin(q.p) && q.p < x.alpha, up = q.estimate > 0, tail = '';
          const dlab = x.log ? tr('ratio of geometric means, {b} to {a}: {d}', v) : tr('mean difference, {b} minus {a}: {d}', v);
          const sv = { df: dfTxt(q.df), tt: sig(q.t, 3), p: pOf(q.p, q.shown, q.belowFloor), k2: mlab(q.method) };
          const stat = fin(q.p) ? (Array.isArray(q.ci) ? tr('95% CI {lo} to {hi}; {k2} t({df}) = {tt}, P = {p}', Object.assign({ lo: sig(q.ci[0]), hi: sig(q.ci[1]) }, sv)) : tr('{k2} t({df}) = {tt}, P = {p}', sv)) : '';
          const lead = !fin(q.p) ? tr('At the last visit ({t}), in {n} {hs}, {m} in the {b} group was compared with the {a} group', v) : !sg ? tr('At the last visit ({t}), in {n} {hs}, {m} did not differ significantly between the {a} and {b} groups', v)
            : x.log ? tr('At the last visit ({t}), in {n} {hs}, the geometric mean of {m} in the {b} group was {d} times that in the {a} group', v) : up ? tr('At the last visit ({t}), in {n} {hs}, {m} was higher in the {b} group than in the {a} group', v) : tr('At the last visit ({t}), in {n} {hs}, {m} was lower in the {b} group than in the {a} group', v);
          const inner = [sg && x.log ? '' : dlab, stat].filter(Boolean).join(', ');
          out.push(R.sciLine(R.cap1(lead) + tail, inner ? R.P.bound('(' + inner + ')') : '(' + dlab + ')'));
        }
      } else {
        const te = lv.test || null, df = te && Array.isArray(te.df) ? te.df : [];
        const sg3 = te && fin(te.p) && te.p < x.alpha;
        const head = R.cap1(!(te && fin(te.p)) ? tr('At the last visit ({t}), {m} was compared between the {k} groups, across {n} {hs}', base) : sg3 ? tr('At the last visit ({t}), {m} differed among the {k} groups, across {n} {hs}', base) : tr('At the last visit ({t}), {m} did not differ significantly among the {k} groups, across {n} {hs}', base));
        out.push(te && fin(te.p) ? R.sciLine(head, R.P.bound(tr('({k2} F({d1}, {d2}) = {F}, P = {p}; pairwise comparisons in the table are Holm-adjusted)', { d1: dfTxt(df[0]), d2: dfTxt(df[1]), F: sig(te.value, 3), p: pOf(te.p, te.shown, te.belowFloor),
          k2: mlab(te.method) }))) : head + '.');
      }
      const te = pr.test || null, df = te && Array.isArray(te.df) ? te.df : [];
      /* Kenward-Roger said once: the interaction's F names it only when the main result was not Kenward-Roger (fix round 1) */
      const mainM = (pr.groups || []).length === 2 ? ((lv.pairs || [])[0] || {}).method : (lv.test || {}).method, kr = te && te.method && te.method !== mainM ? (mlab(te.method) ? mlab(te.method) + ' ' : '') : '';
      if (te && fin(te.p)) out.push(R.sciLine(te.p < x.alpha ? tr('In the secondary analysis, the course of {m} over the {k} visits differed between the groups', { m, k: (pr.times || []).length }) : tr('In the secondary analysis, the course of {m} over the {k} visits did not differ significantly between the groups', { m, k: (pr.times || []).length }),
        R.P.bound(tr('(group × visit interaction: {kr}F({d1}, {d2}) = {F}, P = {p})', { kr, d1: dfTxt(df[0]), d2: dfTxt(df[1]), F: sig(te.value, 3), p: pOf(te.p, te.shown, te.belowFloor) }))));
      return out;
    }
    if (T === 'mixed-slopes-ladder') {
      const steps = pr.steps || [], why = steps.filter(s => s.outcome !== 'fitted').map(s => failWords(s.reason, tr));
      const lead = pr.rung === 1 ? tr('The planned random structure was fitted, across {n} {hs}', { n: x.n, h: x.h, hs: x.hs })
        : tr('The planned random structure could not be fitted ({why}), so the simpler structure fixed in advance was used: {s}, across {n} {hs}', { why: why.join('; '), s: structureWords(x, pr.structure, tr).toLowerCase(), n: x.n, h: x.h, hs: x.hs });
      const e = ladderEffect(x);
      if (!e) return [lead + '.'];
      const v = { a: e.a, b: e.b, m, d: sig(e.est) + x.ut, lo: sig(e.lo), hi: sig(e.hi), t: sig(e.t, 3), df: dfTxt(e.df), p: pOf(e.p, '', false), k: mlab(e.method) };
      const sg = fin(e.p) && e.p < x.alpha, M = R.cap1(m);
      return [lead + '.', R.sciLine(sg && e.est > 0 ? tr('{M} was higher in the {b} group than in the {a} group', Object.assign({ M }, v)) : sg ? tr('{M} was lower in the {b} group than in the {a} group', Object.assign({ M }, v)) : tr('{M} did not differ significantly between the {a} and {b} groups', Object.assign({ M }, v)),
        R.P.bound(tr('(mean difference, {b} minus {a}: {d}, 95% CI {lo} to {hi}; {k} t({df}) = {t}, P = {p})', v)))];
    }
    /* glmm: the ratio of the second group to the first */
    const e = glmmEffect(x), nh = pr.groups && pr.groups[0] ? pr.groups[0].levels : x.n;
    if (!e) return [];
    /* t on the between-within degrees of freedom (units minus 2 for a group each unit belongs to; Li and Redden 2015), never a Wald z */
    const ok = fin(e.pT) && Array.isArray(e.ratioCiT);
    const v = { m, a: e.a, b: e.b, r: sig(e.ratio, 3), lo: ok ? sig(e.ratioCiT[0], 3) : '', hi: ok ? sig(e.ratioCiT[1], 3) : '', t: sig(e.t, 3), df: dfTxt(e.df), p: ok ? pOf(e.pT, '', false) : '', n: nh, h: x.h, hs: x.hs };
    /* plain grammar, no column name inside it (fix round 1; as job G7-S1's "odds of a yes"): the odds of a yes, or of a success out of the trials; the rate */
    const sg = ok && e.pT < x.alpha, al = tr('allowing for variation between the {n} {hs}', v), what = pr.family === 'binomial' ? (x.g.trials ? tr('the odds of a success') : tr('the odds of a yes')) : tr('the rate');
    const head = sg || !ok ? (pr.family === 'binomial' ? (x.g.trials ? tr('The odds of a success in {b} were {r} times those in {a}, {al}', Object.assign({ al }, v)) : tr('The odds of a yes in {b} were {r} times those in {a}, {al}', Object.assign({ al }, v))) : tr('The rate in {b} was {r} times that in {a}, {al}', Object.assign({ al }, v)))
      : R.cap1(tr('{what} did not differ significantly between the {a} and {b} groups, {al}', Object.assign({ al, what }, v)));
    return [ok ? R.sciLine(head, R.P.bound(sg ? tr('(95% CI {lo} to {hi}; t({df}) = {t}, P = {p})', v) : tr('({ratio} {b} to {a}: {r}, 95% CI {lo} to {hi}; t({df}) = {t}, P = {p})', Object.assign({ ratio: pr.family === 'binomial' ? tr('odds ratio,') : tr('rate ratio,') }, v)))) : head + '.'];
  }

  /* ---------------- the tables ---------------- */
  const ci = (lo, hi, k) => (fin(lo) && fin(hi) ? sig(lo, k) + ' to ' + sig(hi, k) : '');
  function tableOf(x, tr) {
    const { pr, T } = x, un = x.log ? '' : x.u ? ' (' + x.u + ')' : '';
    if (VISITS.includes(T)) {
      return { head: [tr('Group'), tr('Visit'), T === 'logmmrm' ? tr('Geometric mean{u}', { u: x.u ? ' (' + x.u + ')' : '' }) : tr('Estimated mean{u}', { u: un }), tr('95% CI')],
        rows: (pr.emmeans || []).map(e => [String(e.group), String(e.time), sig(T === 'logmmrm' ? e.geometricMean : e.estimate), Array.isArray(e.ci) ? ci(e.ci[0], e.ci[1]) : '']) };
    }
    if (T === 'mixed-slopes-ladder') {
      const tests = pr.fit && Array.isArray(pr.fit.tests) ? pr.fit.tests.filter(q => q && q.name !== '(Intercept)') : [];
      return { head: [tr('Term'), tr('Estimate'), tr('SE'), tr('95% CI'), tr('df'), tr('P')],
        rows: tests.map(q => [termName(x, q.name, tr), q.ok ? sig(q.estimate) : '', q.ok ? sig(q.se) : '', q.ok ? ci(q.lower, q.upper) : '', q.ok ? dfTxt(q.df) : '', q.ok ? R.P.cell(q.p, '', false) : '']) };
    }
    const ratio = pr.family === 'binomial' ? tr('Odds ratio') : tr('Rate ratio');
    return { head: [tr('Term'), ratio, tr('95% CI'), tr('t'), tr('df'), tr('P')],
      rows: (pr.fixed || []).filter(q => q.name !== '(Intercept)').map(q => { const ok = fin(q.pT) && Array.isArray(q.ratioCiT);
        return [termName(x, q.name, tr), sig(q.ratio, 3), ok ? ci(q.ratioCiT[0], q.ratioCiT[1], 3) : '', ok ? sig(q.t, 3) : '', fin(q.df) ? dfTxt(q.df) : '', ok ? R.P.cell(q.pT, '', false) : '']; }) };
  }
  /* MMRM with 3 or more groups: every pair of groups at the last visit, Holm-adjusted within those pairs (the main result's pairs) */
  function pairsTable(x, tr) {
    if (!VISITS.includes(x.T) || (x.pr.groups || []).length < 3) return null;
    const lv = x.pr.lastVisit;
    if (!lv || !Array.isArray(lv.pairs) || !lv.pairs.length) return null;
    const un = x.log ? '' : x.u ? ' (' + x.u + ')' : '';
    return { head: [tr('Pair at {t}', { t: lv.time }), x.log ? tr('Ratio') : tr('Difference{u}', { u: un }), tr('95% CI'), tr('P (Holm)')],
      rows: lv.pairs.map(q => [q.groups[0] + ' − ' + q.groups[1], sig(q.estimate, x.log ? 3 : 4), Array.isArray(q.ci) ? ci(q.ci[0], q.ci[1]) : '', fin(q.pHolm) ? R.P.cell(q.pHolm, q.pHolmShown, false) : '']) };
  }
  /* secondary (details only): each group against the first at each visit, Holm-adjusted over all of them */
  function visitPairsTable(x, tr) {
    if (!VISITS.includes(x.T)) return null;
    const ef = x.pr.effect;
    if (!ef || !Array.isArray(ef.pairs) || !ef.pairs.length) return null;
    const un = x.log ? '' : x.u ? ' (' + x.u + ')' : '';
    return { head: [tr('Comparison'), tr('Visit'), x.log ? tr('Ratio') : tr('Difference{u}', { u: un }), tr('95% CI'), tr('P (Holm)')],
      rows: ef.pairs.map(q => [q.groups[0] + ' − ' + q.groups[1], String(q.time), sig(q.estimate, x.log ? 3 : 4), Array.isArray(q.ci) ? ci(q.ci[0], q.ci[1]) : '', fin(q.pHolm) ? R.P.cell(q.pHolm, q.pHolmShown, false) : '']) };
  }
  /* variance components (ladder, GLMM); the fitted covariance over the visits (MMRM) */
  function vcTable(x, tr) {
    const pr = x.pr, u2 = x.log ? '' : x.u ? ' (' + x.u + '²)' : '', u1 = x.log ? '' : x.u ? ' (' + x.u + ')' : '';
    if (VISITS.includes(x.T)) {
      const c = pr.covariance; if (!c || !Array.isArray(c.sd)) return null;
      const times = c.times || [];
      return { head: [tr('Visit'), tr('SD{u}', { u: u1 })].concat(times.map(String)), over: times.length ? [[tr('Correlation'), 2, times.length]] : null,
        rows: (c.times || []).map((t, i) => [String(t), sig(c.sd[i])].concat((c.corr && c.corr[i] ? c.corr[i] : []).map(v => sig(v, 3)))) };
    }
    if (x.T === 'mixed-slopes-ladder') {
      const vc = pr.fit && Array.isArray(pr.fit.varcomp) ? pr.fit.varcomp : [];
      const rows = [];
      for (const c of vc) (c.effects || []).forEach((e, i) => rows.push([e === '(Intercept)' ? tr('Between {hs}', { h: x.h, hs: x.hs }) : tr('Slope of {t} for each {h}', { t: termName(x, e, tr), h: x.h, hs: x.hs }), sig(c.cov[i][i]), sig(c.sd[i])]));
      if (pr.fit && fin(pr.fit.sigma2)) rows.push([tr('Residual'), sig(pr.fit.sigma2), sig(pr.fit.sigma)]);
      return rows.length ? { head: [tr('Source'), tr('Variance'), tr('SD')], rows } : null;
    }
    const vc = Array.isArray(pr.varcomp) ? pr.varcomp : [];
    return vc.length ? { log: true, head: [tr('Source'), tr('Variance'), tr('SD')], rows: vc.map(c => [tr('Between {hs}', { h: x.h, hs: x.hs }), sig(Array.isArray(c.variance) ? c.variance[0] : c.variance), sig(Array.isArray(c.sd) ? c.sd[0] : c.sd)]) } : null;
  }
  function stepsTable(x, tr) {
    if (x.T !== 'mixed-slopes-ladder') return null;
    return { head: [tr('Step'), tr('Random structure'), tr('Outcome')], left: [true, true, true],
      rows: (x.pr.steps || []).map(s => [String(s.rung), structureWords(x, s.structure, tr), s.outcome === 'fitted' ? tr('Used') : tr('Not fitted: {why}', { why: failWords(s.reason, tr) })]) };
  }
  /* fix round 1: words in a column of words left-aligned under a left-aligned heading (t.left); every other cell, the term and each interval
     among them, kept on one line (class nw, as job G8-S1's model tables) and on the baseline (result.css .rtab.mx); t.over: a heading over some columns */
  const cellCls = (t, i) => (t.left && t.left[i] ? 'l' : 'nw');
  const overTr = (el, t) => { const cells = []; let at = 0;
    for (const [label, from, n] of t.over) { if (from > at) cells.push(el('th', { colspan: String(from - at) })); cells.push(el('th', { colspan: String(n), class: 'over', scope: 'colgroup', text: label })); at = from + n; }
    if (at < t.head.length) cells.push(el('th', { colspan: String(t.head.length - at) }));
    return el('tr', { class: 'over' }, cells); };
  const tableEl = (el, t) => el('table', { class: 'rtab mx' }, el('thead', {}, t.over ? overTr(el, t) : null, el('tr', {}, t.head.map((h, i) => el('th', { text: h, class: t.left && t.left[i] ? 'l' : null })))),
    el('tbody', {}, t.rows.map(r => el('tr', {}, r.map((c, i) => el(i ? 'td' : 'th', { text: c, class: cellCls(t, i) }))))));
  /* the ladder's steps on the Result only when a step failed; always in All the details (fix round 1: the lead already says the planned structure fitted) */
  const stepsShown = x => x.T === 'mixed-slopes-ladder' && x.pr.rung !== 1;

  /* ---------------- the figures ---------------- */
  const LINE_DASH = ['', '7 4', '2 3', '9 3 2 3'], MARKS = ['circle', 'square', 'triangle', 'diamond'];
  const chartTheme = (kit, light) => { const C = kit.root.Charts, dark = !light && !!(kit.root.document && kit.root.document.documentElement.dataset.theme === 'dark'); return { C, th: C ? C.THEMES[dark ? 'dark' : 'light'] : null }; };
  function capOf(x, tr) {
    if (VISITS.includes(x.T)) return tr('Estimated {w} of {m}{u} of each group at each visit, from the model (n = {n} {hs}).', { w: x.log ? tr('geometric mean') : tr('mean'), m: x.m, u: x.u ? ' (' + x.u + ')' : '', n: x.n, h: x.h, hs: x.hs });
    return tr('{m}{u} of each row, by group, with the mean and SD of the rows; the model counts the {hs} (n = {n} {hs}, {r} rows).', { m: R.cap1(x.m), u: x.u ? ' (' + x.u + ')' : '', h: x.h, hs: x.hs, n: x.n, r: x.unit.rows || 0 });
  }
  function figureOf(x, tr, C, th, w, h) {
    if (!C) return { error: tr('The figure code is not in this page.') };
    if (VISITS.includes(x.T)) {
      const em = x.pr.emmeans || [], gs = [...new Set(em.map(e => String(e.group)))], val = e => (x.log ? e.geometricMean : e.estimate);
      if (!em.length || !em.every(e => fin(val(e)))) return null;
      /* visits that are not numbers (V1, V2, ...) sit at equal steps in the order the engine gives them, each tick named */
      const numeric = em.every(e => NUMERIC.test(String(e.time))), order = [...new Set(em.map(e => String(e.time)))], pos = e => (numeric ? Number(e.time) : order.indexOf(String(e.time)) + 1);
      /* each group its own colour, line pattern and marker, and its name at the end of its line (WCAG 1.4.1: colour is never the only cue) */
      const list = gs.map((g, i) => ({ pts: em.filter(e => String(e.group) === g).map(e => [pos(e), val(e)]).sort((a, b) => a[0] - b[0]), color: th.series[i % th.series.length], tip: g, name: g,
        dash: LINE_DASH[i % LINE_DASH.length], marker: MARKS[i % MARKS.length], end: g }));
      const ys = list.flatMap(c => c.pts.map(p => p[1])), lo = Math.min(...ys), hi = Math.max(...ys), pad = (hi - lo) * 0.1 || 1;
      /* ticks at the visits observed, else at whole numbers when every visit is one */
      const ts = [...new Set(em.map(pos))].sort((a, b) => a - b), whole = ts.every(Number.isInteger);
      const right = 14 + Math.min(110, 7 * Math.max(...gs.map(g => g.length)));
      const r = C.curves(list, th, w, h, Object.assign({ xTitle: x.g.time || tr('Visit'), yTitle: x.D.measure + (x.u ? ' (' + x.u + ')' : ''), yDomain: [lo - pad, hi + pad], margin: { l: 64, r: right }, label: tr('Estimated course of each group') },
        numeric ? (ts.length <= 12 ? { xTicks: ts } : { xWhole: whole }) : { xTicks: order.map((t, i) => [i + 1, t]), xDomain: [0.7, order.length + 0.3] }));
      return { svg: r.svg, caption: capOf(x, tr) };
    }
    const groups = x.groups.map(g => ({ name: g.name, values: g.values.slice() }));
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
  const vcHead = (x, tr) => (VISITS.includes(x.T) ? tr('Covariance over the visits') : x.T === 'glmm' ? tr('Variance components (log scale)') : tr('Variance components'));
  function view(p, kit) {
    const { el, tr } = kit, x = read(p), ck = noteLines(x, tr), pt = pairsTable(x, tr), vt = vcTable(x, tr), st = stepsShown(x) ? stepsTable(x, tr) : null;
    return { words: wordsOf(x, tr).map(w => R.P.main(w)), table: el('div', {}, tableEl(el, tableOf(x, tr)), pt ? tableEl(el, pt) : null, st ? tableEl(el, st) : null,
      vt && !VISITS.includes(x.T) ? el('h3', { class: 'ckh', text: vcHead(x, tr) }) : null, vt && !VISITS.includes(x.T) ? tableEl(el, vt) : null,
      ck.length ? el('h3', { class: 'ckh', text: tr('Checks') }) : null, ck.length ? el('ul', { class: 'chk' }, ck.map(t => el('li', { text: t }))) : null), figure: figure(x, kit) };
  }
  function how(x, tr) {
    const pr = x.pr;
    if (VISITS.includes(x.T)) return (x.log ? tr('On natural logs: ') : '') + tr('Mixed model for repeated measures, group × visit with the visit as categories{c}, no random effects, a {p} covariance over the visits, REML, Kenward-Roger tests; the main result is the group contrast at the last visit, the group × visit interaction and each group against {a} at each visit (Holm-adjusted) secondary',
      { p: patternLow(pr.model && pr.model.residualCovariance, tr), a: pr.groups && pr.groups[0] ? pr.groups[0].name : '', c: (x.g.covariates || []).length ? tr(', adjusted for {list}', { list: x.g.covariates.map(bare).join(', ') }) : '' });
    if (x.T === 'mixed-slopes-ladder') return tr('Linear mixed model with a random intercept and slopes ({list}) per {h}, REML, Kenward-Roger tests; a ladder fixed before the data (no correlations, then the smallest slope out, one at a time), left only when a fit fails',
      { list: (x.g.slopes || []).map(bare).join(', '), h: x.h, hs: x.hs });
    return tr('Generalised linear mixed model, {f} with a {l} link{o}, a random intercept per {h}, adaptive Gauss-Hermite quadrature (25 nodes), t tests on between-within degrees of freedom (Li and Redden 2015)',
      { f: familyName(pr.family, tr).toLowerCase(), l: pr.link, h: x.h, o: pr.family === 'binomial' ? '' : tr(', no exposure offset') });
  }
  function details(p, kit) {
    const { el, tr, trn, kv } = kit, x = read(p), { pr, T } = x, rows = [[tr('Test'), how(x, tr)]];
    if (VISITS.includes(T)) {
      rows.push([tr('Covariance pattern'), tr('{p} (chosen before the run)', { p: patternName(pr.model && pr.model.residualCovariance, tr) })]);
      if (pr.fit) rows.push([tr('Log-likelihood (REML)'), sig(pr.fit.logLik, 6)]);
      const c = pr.counts || {}; if (Array.isArray(c.subjectsByGroup)) rows.push([tr('{hs} per group', { hs: R.cap1(x.hs) }), c.subjectsByGroup.join(', ')]);
      if (fin(c.readings)) rows.push([tr('Readings'), String(c.readings)]);
    }
    if (T === 'mixed-slopes-ladder') {
      rows.push([tr('Step used'), tr('{r} of {k}', { r: pr.rung, k: (pr.steps || []).length })], [tr('Random structure'), structureWords(x, pr.structure, tr)]);
      if (pr.fit) rows.push([tr('Log-likelihood (REML)'), sig(pr.fit.logLik, 6)]);
      if (Array.isArray(pr.clusters) && pr.clusters[0]) rows.push([tr('{hs}', { hs: R.cap1(x.hs) }), String(pr.clusters[0].levels)]);
    }
    if (T === 'glmm') {
      rows.push([tr('Distribution'), tr('{f}, {l} link (chosen before the run)', { f: familyName(pr.family, tr), l: pr.link })]);
      if (pr.family === 'negative_binomial' && fin(pr.theta)) rows.push([tr('Negative binomial shape (θ)'), sig(pr.theta, 4)]);
      rows.push([tr('Log-likelihood'), sig(pr.logLik, 6)], [tr('AIC'), sig(pr.aic, 6)]);
      if (pr.groups && pr.groups[0]) rows.push([tr('{hs}', { hs: R.cap1(x.hs) }), String(pr.groups[0].levels)]);
    }
    rows.push([tr('Significance level'), String(x.alpha)]);
    const units = trn(x.n, '1 ' + x.h, '{n} ' + x.h + 's'), entered = fin(x.unit.rows) ? trn(x.unit.rows, '1 row', '{n} rows') : undefined;
    const notes = noteLines(x, tr, { inDetails: true }); if (notes.length) rows.push([tr('Notes'), notes.join(' ')]);
    const pt = pairsTable(x, tr), vp = visitPairsTable(x, tr), vt = vcTable(x, tr), st = stepsTable(x, tr);
    return { data: [el('h3', { text: tr('Estimates') }), tableEl(el, tableOf(x, tr))].concat(pt ? [tableEl(el, pt)] : [], vp ? [el('h3', { text: tr('Each group against {a} at each visit (secondary)', { a: x.pr.control || '' }) }), tableEl(el, vp)] : [], st ? [el('h3', { text: tr('Ladder') }), tableEl(el, st)] : [], vt ? [el('h3', { text: vcHead(x, tr) }), tableEl(el, vt)] : []),
      test: [el('h3', { text: tr('Test') }), kv(rows)], entered, analysed: units, unit: x.unit.column ? bare(x.unit.column) : R.cap1(x.h) };
  }

  /* ---------------- the report (families/registry.js reportDoc) ---------------- */
  const italicP = s => String(s).split(/(\bP)(?=[\s ][=<>])/).map((t, i) => (i % 2 ? { text: t, italic: true } : t)).filter(t => t !== '');
  function ofReport(c, kit) {
    const m = c.measures[0], r = kit.R(c, m), pr = r.primary.result;
    return facts({ measure: m.name, unitShort: m.unit || '', decimals: m.decimals }, pr, c.test, c.alpha || 0.05, r.unit || {}, (r.input && r.input.groups) || []);
  }
  const METHOD = {
    mmrm: (tr, x) => tr('a mixed model for repeated measures (group × visit, the visit as categories, a {p} covariance over the visits chosen before the data), fitted by REML with Kenward-Roger tests (Kenward and Roger 1997; Mallinckrodt et al. 2008), with the group contrast at the last visit as the main result and the group × visit interaction as secondary',
      { p: patternLow(x.pr.model && x.pr.model.residualCovariance, tr) }),
    'mixed-slopes-ladder': () => 'a linear mixed model with a random intercept and random slopes for each subject, as the design justifies (Barr et al. 2013), simplified only if the fit failed, by a ladder fixed before the data (Matuschek et al. 2017), fitted by REML with Kenward-Roger tests',
    glmm: (tr, x) => tr('a generalised linear mixed model ({f} distribution, {l} link, chosen before the data{o}) with a random intercept per unit, fitted by adaptive Gauss-Hermite quadrature (Pinheiro and Bates 1995; Bolker et al. 2009), with t tests on between-within degrees of freedom (Li and Redden 2015)',
      { f: familyName(x.pr.family, tr).toLowerCase(), l: x.pr.link, o: x.pr.family === 'binomial' ? '' : tr('; no exposure offset') }),
  };
  const reportDoc = {
    results(c, kit) {
      const { tr } = kit, x = ofReport(c, kit), t = tableOf(x, tr), pt = pairsTable(x, tr), vt = vcTable(x, tr), st = stepsTable(x, tr);
      const body = wordsOf(x, tr).concat(noteLines(x, tr), x.left ? [tr('{k} rows were left out because a value was missing.', { k: x.left })] : []).join(' ');
      const vOver = vt && vt.log ? [[tr('Log scale'), 1, 2]] : vt && vt.over ? vt.over : null;
      return { tables: [{ columns: t.head, rows: t.rows }].concat(pt ? [{ columns: pt.head, rows: pt.rows }] : [], st ? [{ columns: st.head, rows: st.rows }] : [], vt ? [Object.assign({ columns: vt.head, rows: vt.rows }, vOver ? { over: vOver } : {})] : []),
        paragraphs: [italicP(R.P.main(body)), tr('How the test was chosen, the checks and the methods are in the supplementary information.')], screenOnly: [1] };
    },
    methodsFirst(c, kit) {
      const { rich } = kit, x = ofReport(c, kit), v = { m: c.measures[0].name, n: x.n, h: x.h, hs: x.hs, rows: x.unit.rows || 0, t: bare(x.g.time || '') };
      return VISITS.includes(x.T) ? rich('{m} was read at the visits in {t} on each of {n} {hs} ({rows} readings).', v) : rich('{m} was measured in {rows} rows from {n} {hs}.', v);
    },
    usedSentence(c, kit) {
      const { tr } = kit, x = ofReport(c, kit), rows = x.unit.rows || 0;
      return x.left ? tr('{used} of {all} rows had every value and were used; the others are described in the supplementary information.', { used: rows, all: rows + x.left }) : tr('All {n} rows had every value and were used.', { n: rows });
    },
    figure(c, kit) { const x = ofReport(c, kit); return { label: kit.tr('Figure 1.'), caption: capOf(x, kit.tr) }; },
    unitSentence(c, kit) {
      const { tr } = kit, x = ofReport(c, kit);
      return x.T === 'glmm' ? tr('Each {h} was one unit of analysis, in the model as a random effect; all its rows were used ({n} {hs}, {r} rows).', { h: x.h, hs: x.hs, n: x.n, r: x.unit.rows || 0 })
        : tr('Each {h} was one unit of analysis; all its readings were used in the model ({n} {hs}).', { h: x.h, hs: x.hs, n: x.n });
    },
    groupsUnit(c, kit) { const x = ofReport(c, kit), tr = kit.tr; return tr('{k} groups; {n} {hs}, the {h} the unit.', { k: x.groups.length, n: x.n, h: x.h, hs: x.hs }); },
    unitWords(c, kit) { const x = ofReport(c, kit); return { one: x.h, many: x.h + 's' }; },
    question(c, kit) {
      const { tr } = kit, x = ofReport(c, kit), v = { m: R.lowName(bare(c.measures[0].name)), h: x.h, hs: x.hs };
      return VISITS.includes(x.T) ? tr('Whether {m} at the last visit differed between the groups', v) : tr('Whether {m} differed between the groups, allowing for the {hs}', v);
    },
    methodName(c, kit) { const x = ofReport(c, kit), f = METHOD[kindOf(c.test)]; return f ? f(kit.tr, x) : nameOf(c.test, kit.tr); },
    testRow(c, kit) { return how(ofReport(c, kit), kit.tr); },
    checkRows(c, kit) {
      const { tr, row } = kit, x = ofReport(c, kit), notes = noteLines(x, tr);
      const ind = tr('{n} {hs}, taken as independent of each other; the rows of one {h} are modelled as related', { n: x.n, h: x.h, hs: x.hs });
      const shape = x.T === 'glmm' ? tr('The counts or answers are taken to follow the distribution chosen, given the {h}', { h: x.h, hs: x.hs }) : tr('The P values assume the residuals and the random effects are roughly normal');
      return [row(tr('Independence'), ind), row(tr('Shape of the data'), shape)].concat(notes.length ? [row(tr('Notes'), notes.join(' '))] : []);
    },
    effectRows() { return []; },
    draw(inp, pageW, kit) {
      const { tr } = kit, m = inp.plan.measures[0], r = m && inp.results[m.key], pr = r && r.primary && r.primary.result;
      if (!pr || !pr.ok) return { ok: false, none: true, reason: tr('no figure is drawn for this test') };
      const x = facts({ measure: m.name, unitShort: m.unit || '', decimals: 2 }, pr, r.primary.test, 0.05, r.unit || {}, (r.input && r.input.groups) || []);
      const { C, th } = chartTheme(kit, true), w = Math.min(pageW, 120), h = Math.round(w * 300 / 420 * 10) / 10, fg = C ? figureOf(x, tr, C, th, 420, 300) : null;
      if (!fg || fg.error || !fg.svg) return { ok: false, none: true, reason: tr('no figure is drawn for this test') };
      return { ok: true, svg: fg.svg.replace('<svg ', `<svg width="${w}mm" height="${h}mm" `).replace(/ width="420" height="300"/, ''), page: { w, h } };
    },
  };

  R.register({ id: 'mixedmore', tests: TESTS, names: NAMES, fits, runs, view, details, input, perUnit, plans, named, planWords, planCompares, planCount, plannedAs, asks, gather, screen, reportDoc, noteLines,
    listOnly: true, ownCluster: true, pageClass: 'mxp', patterns: PATTERNS.map(q => q[0]) });
})(typeof window !== 'undefined' ? window : globalThis);
