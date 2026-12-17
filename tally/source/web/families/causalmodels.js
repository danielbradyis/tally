// Four tests of cause, panels and hidden confounding (job stats-g9-s1, 11 Dec 2026; rows 9.2, 9.7, 9.12 and 9.18 of docs/STATS-PROGRESS.md), each picked from the list (listOnly):
//   hausman             random against fixed effects: whether the two sets of estimates of a panel differ more than chance would explain (engine door hausman)
//   iv_2sls             instrumental variables by two-stage least squares: an estimate under stated assumptions, the first-stage F and, with spare instruments, Sargan's test (engine door iv_2sls)
//   propensity_scores   inverse-probability weights, the balance of the covariates before and after weighting and the overlap of the groups; no outcome is read and no effect is
//                       estimated (engine door propensity_scores)
//   e_value             the E-value of a typed estimate and its limits: how strong a hidden factor would have to be; typed numbers, no data column (engine door e_value)
// The hand-over (handover.js g9Panel, g9Iv, g9Propensity, g9Evalue) reads the sheet or the typed numbers: every column and number is the user's, chosen on the "You chose" page and never
// read from the data; rows that share a unit refuse (a panel's units repeat on purpose); a missing value leaves its row out, counted. Numbers come only from the engine; the one figure
// (the balance plot of the propensity scores) is drawn here, the same drawing on the Result page and in the Report. Decisions: docs/jobs/g9-s1/DECISIONS.md.
// MIT License, Copyright (c) 2026 Daniel Brady.
(function (root) {
  'use strict';
  const R = root.TallyResultFamilies || (typeof module === 'object' && module.exports && typeof require === 'function' ? require('./registry.js') : null);
  if (!R) return;
  const V = { input: { kind: 'variables' }, extra: [], report: true };
  const IDS = ['hausman', 'iv_2sls', 'propensity_scores', 'e_value'];
  const TESTS = Object.fromEntries(IDS.map(id => [id, V]));
  const NAMES = { hausman: 'Random or fixed effects (Hausman test)', iv_2sls: 'Instrumental variables (two-stage least squares)', propensity_scores: 'Propensity score weights and balance', e_value: 'E-value for hidden confounding' };
  const NUMERIC = /^\s*[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?\s*$/, MISSING = /^(na|n\/a|#n\/a|nan|-|\.)$/i, NB = ' ', MOST = 20, GUIDE = 0.1, WEAK = 10;
  const fin = v => typeof v === 'number' && Number.isFinite(v);
  const rec = v => v !== null && typeof v === 'object' && !Array.isArray(v);
  const bare = s => String(s == null ? '' : s).replace(/\s*\([^)]*\)\s*$/, '').trim();
  const unitIn = s => { const m = /\(([^)]*)\)\s*$/.exec(String(s == null ? '' : s)); return m ? m[1].trim() : ''; };
  const cut = (s, n) => { s = String(s); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
  const sig = (v, k = 3) => { if (!fin(v)) return ''; if (v === 0) return '0'; const a = Math.abs(v); return (a >= 1e-4 && a < 1e15 ? String(Number(v.toPrecision(k))) : v.toPrecision(k)).replace(/-/g, '−'); };
  const two = v => (fin(v) ? v.toFixed(2).replace('-', '−') : '');
  const dfTxt = v => (fin(v) && Math.abs(v - Math.round(v)) < 1e-9 ? String(Math.round(v)) : sig(v, 3));
  const hasCi = c => Array.isArray(c) && c.length === 2 && c.every(fin);
  const ciTxt = (c, tr, k = 3) => (hasCi(c) ? sig(c[0], k) + ' ' + tr('to') + ' ' + sig(c[1], k) : '');
  const joinNames = (xs, tr) => (xs.length < 2 ? xs.join('') : xs.slice(0, -1).join(', ') + ' ' + tr('and') + ' ' + xs[xs.length - 1]);
  const low = s => (/^[A-Z]$/.test(String(s == null ? '' : s).trim()) ? String(s).trim() : R.lowName(s));
  const nameOf = (id, tr) => (NAMES[id] ? tr(NAMES[id]) : '');

  /* the engine's refusals, under codes the adapter words (engine-adapter.js); a code not here gets its test's general one */
  const REASONS = {
    hausman: { 'bad-data': 'pan_layout', 'bad-options': 'pan_layout', 'column-named-twice': 'g9_roles_repeat', 'column-not-found': 'pan_layout', 'columns-differ-in-length': 'pan_layout', 'not-a-number': 'pan_layout', 'missing-unit': 'pan_layout',
      'missing-time': 'pan_layout', 'not-finite': 'pan_layout', 'duplicate-unit-time': 'pan_duplicate_unit_time', 'too-few-units': 'pan_too_few_units', 'one-row-per-unit': 'pan_units_do_not_repeat', 'regressor-constant': 'pan_regressor_constant',
      'response-constant': 'pan_response_constant', 'no-regressor-varies-within-units': 'pan_none_varies', 'too-few-rows': 'pan_too_few_rows', 'regressors-collinear-within-units': 'pan_collinear', 'regressors-collinear-between-units': 'pan_collinear',
      'regressors-collinear': 'pan_collinear', 'no-residual-variation': 'pan_no_residual', 'not-computable': 'pan_layout' },
    iv_2sls: { under_identified: 'tsls_under_identified', collinear: 'tsls_collinear', not_identified: 'tsls_not_identified', too_few_rows: 'tsls_too_few_rows', too_large: 'tsls_too_large', name_repeated: 'g9_roles_repeat' },
    propensity_scores: { 'too-few-units': 'ps_too_few_units', separation: 'ps_separation', 'constant-covariate': 'ps_constant_covariate', 'collinear-covariates': 'ps_collinear', 'repeated-unit': 'g9_rows_share_unit', 'propensity-failed': 'ps_failed' },
    e_value: { bad_measure: 'ev_measure_missing', estimate_missing: 'ev_estimate_missing', ratio_not_positive: 'ev_ratio_not_positive', interval_not_around_estimate: 'ev_interval_not_around', rare_needed: 'ev_rare_missing', se_needed: 'ev_se_missing', value_out_of_range: 'ev_out_of_range' },
  };
  const GENERAL = { hausman: 'pan_layout', iv_2sls: 'tsls_layout', propensity_scores: 'ps_failed', e_value: 'ev_out_of_range' };

  /* ---------------- the engine ---------------- */
  async function runs(A, id, input, options, unit, call) {
    const primary = Object.assign(await call(A, id, input, options || {}), { test: id }), q = primary.result;
    if (q && q.ok === false) primary.result = Object.assign({}, q, { reason: REASONS[id][q.reason] || GENERAL[id], engineReason: q.reason });
    /* beside Sargan's test, which assumes equal spread, Hansen's J from the GMM door, which does not (the main interval is the robust one) */
    if (id === 'iv_2sls' && q && q.ok === true && q.sargan) {
      try { const g = await call(A, 'iv_gmm', input, options || {}), r = g && g.result; if (r && r.ok === true && r.hansenJ && Number.isFinite(r.hansenJ.p)) primary.result = Object.assign({}, q, { hansen: r.hansenJ }); } catch (e) { /* Sargan alone, said to assume equal spread */ }
    }
    return { primary, robustness: [], power: null, means: [] };
  }
  function fits(id, input) {
    if (!rec(input)) return 'test_not_in_adapter';
    if (id === 'hausman') return rec(input.data) && typeof input.unit === 'string' && typeof input.response === 'string' && Array.isArray(input.regressors) ? null : 'test_not_in_adapter';
    if (id === 'iv_2sls') return Array.isArray(input.y) && rec(input.endogenous) && rec(input.instruments) ? null : 'test_not_in_adapter';
    if (id === 'propensity_scores') return Array.isArray(input.treatment) && rec(input.x) ? null : 'test_not_in_adapter';
    return typeof input.measure === 'string' && fin(input.estimate) ? null : 'test_not_in_adapter';
  }
  /* what the result keeps of the input: no values (the page draws none from them) */
  const input = b => ({ groups: [{ name: ((b.unit && b.unit.design && (b.unit.design.outcome || b.unit.design.treatment)) || ''), values: [] }], missing: [{ name: '', count: 0 }] });
  /* a panel's unit gives several rows; the others one */
  const perUnit = (id, x) => (id === 'hausman' && x && rec(x.data) && Array.isArray(x.data.u) && x.data.u.length ? Math.max(1, x.data.u.length / new Set(x.data.u).size) : 1);
  const plans = c => (c.factors === 'one' || !c.factors) && !c.summary && !c.slope && !c.start && !c.sexWithin && !c.log && !c.reps && !c.period && !c.mixed && !c.family;
  const named = (id, c) => [String((c && c.name) || '')];
  const planWords = (id, o, tr) => ({ hausman: tr('Whether the fixed-effects and random-effects estimates of a panel differ more than chance would explain'),
    iv_2sls: tr('An estimate of the effect of a variable on an outcome from instruments, with the strength of the instruments checked'),
    propensity_scores: tr('Weights that make a treated and a comparison group alike on chosen covariates, with the balance and overlap checked'),
    e_value: tr('How strong a hidden factor would have to be to explain away a typed estimate') }[id] || '');
  const planCompares = () => ({ control: '', pairs: 1 });
  const planCount = (id, { alpha }, tr) => ({ hausman: { level: tr('Significance level {a}, one test', { a: alpha }), comparisons: tr('One test') },
    iv_2sls: { level: tr('Significance level {a}, each estimate with its interval', { a: alpha }), comparisons: tr('The variables instrumented') },
    propensity_scores: { level: tr('No test: balance is judged by size, not by P'), comparisons: tr('The covariates') },
    e_value: { level: tr('No test: there is no P value'), comparisons: tr('One estimate') } }[id]);
  const ASKS = ['pan_outcome_missing', 'pan_unit_missing', 'pan_regressors_missing', 'tsls_outcome_missing', 'tsls_endogenous_missing', 'tsls_instruments_missing', 'tsls_under_identified', 'ps_treatment_missing', 'ps_treated_missing',
    'ps_covariates_missing', 'ps_estimand_missing', 'ps_treatment_levels', 'ps_treated_not_present', 'g9_roles_repeat', 'g9_column_gone', 'g9_too_many', 'ev_measure_missing', 'ev_estimate_missing', 'ev_se_missing', 'ev_one_limit',
    'ev_ratio_not_positive', 'ev_interval_not_around', 'ev_rare_missing'];
  const asks = code => ASKS.includes(code);
  const plannedAs = (an, pr) => !!pr && pr.ok === true && !!an && pr.analysis === an.id;

  /* ---------------- the datasheet ---------------- */
  const choiceOf = a => (a && a.flow && a.flow.choice) || {};
  const nameList = v => (Array.isArray(v) ? v.filter(x => typeof x === 'string' && x.trim() && x.length <= 200).slice(0, MOST) : []);
  const nameOne = v => (typeof v === 'string' && v.trim() && v.length <= 200 ? v : '');
  const PICKS = ['pnOutcome', 'pnUnit', 'pnTime', 'pnRegressors', 'tslsOutcome', 'tslsEndogenous', 'tslsInstruments', 'tslsControls', 'psTreatment', 'psTreated', 'psCovariates', 'psEstimand', 'evMeasure', 'evEstimate', 'evLower', 'evUpper', 'evSe', 'evRare'];
  /* the picks of the test, in their own shape only */
  function picked(c) {
    return { pnOutcome: nameOne(c.pnOutcome), pnUnit: nameOne(c.pnUnit), pnTime: nameOne(c.pnTime), pnRegressors: nameList(c.pnRegressors),
      tslsOutcome: nameOne(c.tslsOutcome), tslsEndogenous: nameList(c.tslsEndogenous), tslsInstruments: nameList(c.tslsInstruments), tslsControls: nameList(c.tslsControls),
      psTreatment: nameOne(c.psTreatment), psTreated: nameOne(c.psTreated), psCovariates: nameList(c.psCovariates), psEstimand: c.psEstimand === 'ATE' || c.psEstimand === 'ATT' ? c.psEstimand : '',
      evMeasure: ['rr', 'or', 'hr', 'smd'].includes(c.evMeasure) ? c.evMeasure : '', evEstimate: fin(c.evEstimate) ? c.evEstimate : null, evLower: fin(c.evLower) ? c.evLower : null, evUpper: fin(c.evUpper) ? c.evUpper : null,
      evSe: fin(c.evSe) ? c.evSe : null, evRare: c.evRare === 'yes' || c.evRare === 'no' ? c.evRare : '' };
  }
  /* the picks as the hand-over takes them: only a pick that is made is sent (a blank one is absent, never a text standing for none) */
  const chosenOf = (id, P) => { const o = { id, factors: 'one', k: 0 }; for (const k of PICKS) { const v = P[k]; if (v !== '' && v !== null && !(Array.isArray(v) && !v.length)) o[k] = v; } return o; };
  function gather({ t, X, a, labels, picks, test }, { tr, PL, root: W }) {
    const id = test, cols = t.cols.map(c => ({ name: c.name, cells: c.cells.slice(0, t.rows) })), c = Object.assign({}, picks || {}, choiceOf(a)), P = picked(c), s = PL().subj(a);
    if (id === 'e_value') return { sheet: { cols, labels }, rows: [], order: [], measure: tr('Estimate'), unit: '', unitShort: '', groupCol: '', measureCol: '', decimals: 2, others: [], holder: '', test: id, columns: [], picks: P, one: s.one, many: s.many, unitCol: '' };
    const w = W.TallyHandover.find({ cols, labels, options: {} });
    if (!w.ok) return { reason: tr('Mark a measurement column in the datasheet.') };
    const idc = w.id, hc = w.holder, cell = (j, r) => { const v = String(t.cols[j].cells[r] == null ? '' : t.cols[j].cells[r]).trim(); return MISSING.test(v) ? '' : v; };
    const text = (j, r) => String(t.cols[j].cells[r] == null ? '' : t.cols[j].cells[r]).trim().normalize('NFC').replace(/\s+/g, ' ');
    const nm = j => String(t.cols[j].name == null ? '' : t.cols[j].name).trim(), panel = id === 'hausman';
    const filled = j => { for (let r = 0; r < t.rows; r++) if (cell(j, r)) return true; return false; };
    /* a panel's unit and time may be the id column; the other tests never offer the id or the holder as a role */
    const cand = t.cols.map((_, j) => j).filter(j => nm(j) && filled(j) && (panel || (j !== idc && j !== hc)));
    if (cand.length < 2) return { reason: tr('Mark a measurement column, and have at least one other column with values.') };
    const at = n => cand.find(j => nm(j) === String(n == null ? '' : n).trim()), one = n => (n ? at(n) : undefined), list = v => v.map(at).filter(j => j !== undefined);
    const roles = panel ? { y: one(P.pnOutcome), u: one(P.pnUnit), t: one(P.pnTime), xs: list(P.pnRegressors) }
      : id === 'iv_2sls' ? { y: one(P.tslsOutcome), en: list(P.tslsEndogenous), zs: list(P.tslsInstruments), cs: list(P.tslsControls) } : { t: one(P.psTreatment), xs: list(P.psCovariates) };
    const numeric = [].concat(roles.y !== undefined ? [roles.y] : [], roles.xs || [], roles.en || [], roles.zs || [], roles.cs || []), texts = [].concat(roles.u !== undefined ? [roles.u] : [], roles.t !== undefined ? [roles.t] : []);
    const used = numeric.concat(texts), left = new Map(), rows = [];
    for (const q of labels.sheet.left || []) { if (!left.has(q.row)) left.set(q.row, []); left.get(q.row).push(q); }
    const markOf = (js, r) => { const ks = js.concat(idc >= 0 ? [idc] : []), lab = (left.get(r) || []).find(q => q.col === undefined || q.col === null || ks.includes(q.col));
      const mk = ks.map(j => X.mark(t, r, j)).find(Boolean) || (lab ? { kind: 'out', text: lab.text || '' } : null); return mk && (mk.kind === 'out' || mk.kind === 'died') ? mk : null; };
    const done = (js, r, num) => js.every(j => (num.includes(j) ? cell(j, r) : text(j, r))) && (panel || idc < 0 || !!cell(idc, r)) && !markOf(js, r);
    for (let r = 0; r < t.rows; r++) {
      if (used.every(j => !cell(j, r)) && (idc < 0 || !cell(idc, r))) continue;
      const full = used.length > 0 && used.every(j => (numeric.includes(j) ? cell(j, r) : text(j, r))) && (panel || idc < 0 || !!cell(idc, r));
      rows.push({ row: r, id: idc >= 0 ? cell(idc, r) : String(r + 1), group: '', value: full ? used.map(j => cell(j, r)).join('\t') : '', holder: hc >= 0 ? cell(hc, r) : '', mark: markOf(used, r), at: used.map(j => cell(j, r)) });
    }
    /* each column read from the rows the test would read with it chosen: numbers or not, its different values */
    const columns = cand.map(j => { const js = used.includes(j) ? used : used.concat([j]), v = [];
      for (let r = 0; r < t.rows; r++) if (done(js, r, numeric.concat(used.includes(j) ? [] : [j]))) v.push(cell(j, r));
      return { name: nm(j), levels: new Set(v.map(x => x.normalize('NFC'))).size, numeric: v.length > 0 && v.every(x => NUMERIC.test(x)), values: [...new Set(v.map(x => x.normalize('NFC')))].slice(0, 60) }; });
    const head = X.header(t, w.measure);
    return { sheet: { cols, labels }, rows, order: [], measure: head[0], unit: head[3], unitShort: PL().unitShort(head[3]), groupCol: '', measureCol: t.cols[w.measure].name, decimals: R.places(X, t, w.measure), others: [], holder: '',
      test: id, columns, picks: P, one: s.one, many: s.many, unitCol: idc >= 0 ? nm(idc) : hc >= 0 ? nm(hc) : '' };
  }

  /* ---------------- the "You chose" page ---------------- */
  const rowId = (key, t) => { let h = 5381; for (const ch of key + '|' + t) h = ((h * 33) ^ ch.charCodeAt(0)) >>> 0; return 'cm-chk-' + h.toString(36); };
  const FIELD_ROW = { pnOutcome: 'cm-chk-outcome', pnUnit: 'cm-chk-unit', pnRegressors: 'cm-chk-regressors', tslsOutcome: 'cm-chk-outcome', tslsEndogenous: 'cm-chk-endogenous', tslsInstruments: 'cm-chk-instruments',
    psTreatment: 'cm-chk-treatment', psTreated: 'cm-chk-treated', psCovariates: 'cm-chk-covariates', psEstimand: 'cm-chk-estimand', evMeasure: 'cm-chk-measure', evEstimate: 'cm-chk-estimate', evRare: 'cm-chk-rare', evSe: 'cm-chk-se' };
  /* what is still wanted, each tied to its field: [[field, words]] */
  function wanted(id, P, tr) {
    const w = [], add = (f, t) => w.push([f, t]);
    if (id === 'hausman') { if (!P.pnOutcome) add('pnOutcome', tr('Outcome: not chosen')); if (!P.pnUnit) add('pnUnit', tr('Unit followed over time: not chosen')); if (!P.pnRegressors.length) add('pnRegressors', tr('Regressors: none chosen')); }
    else if (id === 'iv_2sls') { if (!P.tslsOutcome) add('tslsOutcome', tr('Outcome: not chosen')); if (!P.tslsEndogenous.length) add('tslsEndogenous', tr('Variable to instrument: not chosen')); if (!P.tslsInstruments.length) add('tslsInstruments', tr('Instruments: none chosen')); }
    else if (id === 'propensity_scores') { if (!P.psTreatment) add('psTreatment', tr('Treatment column: not chosen')); if (!P.psTreated) add('psTreated', tr('Treated group: not chosen')); if (!P.psCovariates.length) add('psCovariates', tr('Covariates: none chosen')); if (!P.psEstimand) add('psEstimand', tr('Who the weights are for: not chosen')); }
    return w;
  }
  /* the problems of what is chosen from the sheet's columns, each tied to its field: [[field, words]] */
  function problems(d, id, tr) {
    const out = [], P = d.picks, col = n => d.columns.find(q => q.name === n) || {}, num = (f, n) => { if (n && !col(n).numeric) out.push([f, tr('{c} has values that are not numbers.', { c: n }), n]); };
    if (id === 'hausman') { num('pnOutcome', P.pnOutcome); P.pnRegressors.forEach(n => num('pnRegressors', n)); }
    else if (id === 'iv_2sls') { num('tslsOutcome', P.tslsOutcome); [].concat(P.tslsEndogenous, P.tslsInstruments, P.tslsControls).forEach(n => num('', n)); }
    else if (id === 'propensity_scores') { P.psCovariates.forEach(n => num('psCovariates', n)); const tc = col(P.psTreatment); if (P.psTreatment && tc.levels > 2) out.push(['psTreatment', tr('{c} has {k} different values; the treatment column must have exactly 2.', { c: P.psTreatment, k: tc.levels }), P.psTreatment]); else if (P.psTreatment && tc.levels === 1) out.push(['psTreatment', tr('{c} has one value; it must have exactly 2.', { c: P.psTreatment }), P.psTreatment]); }
    return out;
  }
  const sel = (el, tr, label, field, value, opts, describe, save, blank) => el('p', {}, el('label', { class: 'doeo' }, el('span', { text: label }), ' ',
    el('select', { 'aria-label': label, 'data-field': field, 'aria-invalid': describe ? 'true' : null, 'aria-describedby': describe, onchange: e => save({ [field]: e.currentTarget.value || null }) },
      [el('option', { value: '', text: blank || tr('Choose a column') })].concat(opts.map(([v, t]) => el('option', { value: v, text: t, selected: v === value ? true : null }))))));
  const boxes = (el, legend, field, chosen, opts, describe, errOf, save) => el('fieldset', {}, el('legend', { text: legend }),
    opts.map(o => (Array.isArray(o) ? o[0] : o)).map(n => el('label', { class: 'doef' }, el('input', { type: 'checkbox', 'data-field': field, 'data-col': n, checked: chosen.includes(n) ? true : null, 'aria-invalid': errOf(n) || describe ? 'true' : null, 'aria-describedby': errOf(n) || describe,
      onchange: e => { const fs = e.currentTarget.closest('fieldset'); save({ [field]: [...fs.querySelectorAll('input[data-field="' + field + '"]')].filter(x => x.checked).map(x => x.getAttribute('data-col')) }); } }), ' ', el('span', { text: n }))));
  const numBox = (el, label, field, value, describe, save) => el('p', {}, el('label', { class: 'doeo' }, el('span', { text: label }), ' ',
    el('input', { type: 'number', step: 'any', inputmode: 'decimal', 'data-field': field, 'aria-label': label, value: value === null ? '' : String(value), 'aria-invalid': describe ? 'true' : null, 'aria-describedby': describe,
      onchange: e => { const v = e.currentTarget.value.trim(), n = Number(v); save({ [field]: v === '' || !Number.isFinite(n) ? null : n }); } })));
  /* the hand-over's verdict on the picks as they stand: the same rows the run reads, so the page and the run never differ */
  function verdict(d, id, W) {
    const H = W.TallyHandover; let b = null;
    try { b = H.build({ cols: d.sheet.cols, labels: d.sheet.labels, chosen: chosenOf(id, d.picks), options: {} }); } catch (e) { b = null; }
    return b;
  }
  function screen(d, an, kit) {
    const { tr, el, root: W } = kit, id = (an && an.id) || d.test, P = d.picks, s = kit.PL().subj({});
    if (id === 'e_value') return evScreen(d, id, kit);
    const want = wanted(id, P, tr), pro = problems(d, id, tr).map(([f, t, c]) => [f, t, rowId(f, t), c]), b = want.length ? null : verdict(d, id, W), ok = !!b && b.ok === true && !pro.length;
    const errOf = n => { const q = pro.find(x => x[3] === n); return q ? q[2] : null; }, errKey = k => { const q = pro.find(x => x[0] === k); return q ? q[2] : null; };
    const wantRow = f => (want.some(x => x[0] === f) ? FIELD_ROW[f] : null), nameOpts = (xs, drop) => xs.filter(q => !drop.includes(q.name)).map(q => [q.name, q.name]), all = d.columns;
    let more, heads, cells;
    const live = d.rows.filter(r => !r.mark && r.value !== ''), n = b && b.ok ? b.unit.n : null, rowsUsed = b && b.ok ? b.unit.rows : null, dash = '–';
    if (id === 'hausman') {
      const taken = [P.pnOutcome, P.pnUnit, P.pnTime].filter(Boolean);
      more = save => el('div', { 'data-design': 'panel' }, sel(el, tr, tr('Outcome'), 'pnOutcome', P.pnOutcome, nameOpts(all, [P.pnUnit, P.pnTime].concat(P.pnRegressors)), errKey('pnOutcome') || wantRow('pnOutcome'), save),
        sel(el, tr, tr('Unit followed over time'), 'pnUnit', P.pnUnit, nameOpts(all, [P.pnOutcome, P.pnTime].concat(P.pnRegressors)), wantRow('pnUnit'), save),
        sel(el, tr, tr('Time (optional)'), 'pnTime', P.pnTime, nameOpts(all, [P.pnOutcome, P.pnUnit].concat(P.pnRegressors)), null, save, tr('No time column')),
        boxes(el, tr('Regressors'), 'pnRegressors', P.pnRegressors, nameOpts(all, taken), wantRow('pnRegressors'), errOf, save));
      heads = [tr('Outcome'), tr('Unit'), tr('Regressors'), tr('Units'), tr('Rows')]; cells = [P.pnOutcome || dash, P.pnUnit || dash, P.pnRegressors.join(', ') || dash, n === null ? dash : String(n), rowsUsed === null ? dash : String(rowsUsed)];
    } else if (id === 'iv_2sls') {
      const taken = [P.tslsOutcome].concat(P.tslsEndogenous, P.tslsInstruments, P.tslsControls).filter(Boolean);
      more = save => el('div', { 'data-design': 'instrumental' }, sel(el, tr, tr('Outcome'), 'tslsOutcome', P.tslsOutcome, nameOpts(all, P.tslsEndogenous.concat(P.tslsInstruments, P.tslsControls)), errKey('tslsOutcome') || wantRow('tslsOutcome'), save),
        boxes(el, tr('Variable to instrument'), 'tslsEndogenous', P.tslsEndogenous, nameOpts(all, taken.filter(x => !P.tslsEndogenous.includes(x))), wantRow('tslsEndogenous'), errOf, save),
        boxes(el, tr('Instruments'), 'tslsInstruments', P.tslsInstruments, nameOpts(all, taken.filter(x => !P.tslsInstruments.includes(x))), wantRow('tslsInstruments'), errOf, save),
        boxes(el, tr('Allow for (optional)'), 'tslsControls', P.tslsControls, nameOpts(all, taken.filter(x => !P.tslsControls.includes(x))), null, errOf, save));
      heads = [tr('Outcome'), tr('Instrumented'), tr('Instruments'), tr('Allowed for'), s.many.charAt(0).toUpperCase() + s.many.slice(1)];
      cells = [P.tslsOutcome || dash, P.tslsEndogenous.join(', ') || dash, P.tslsInstruments.join(', ') || dash, P.tslsControls.join(', ') || dash, n === null ? dash : String(n)];
    } else {
      const tc = all.find(q => q.name === P.psTreatment), taken = [P.psTreatment].filter(Boolean), levels = tc ? tc.values : [];
      more = save => el('div', { 'data-design': 'propensity' }, sel(el, tr, tr('Treatment column'), 'psTreatment', P.psTreatment, nameOpts(all, P.psCovariates), errKey('psTreatment') || wantRow('psTreatment'), save),
        sel(el, tr, tr('Treated group'), 'psTreated', P.psTreated, levels.map(v => [v, cut(v, 40)]), wantRow('psTreated'), save, tr('Choose a value')),
        boxes(el, tr('Covariates'), 'psCovariates', P.psCovariates, nameOpts(all, taken), wantRow('psCovariates'), errOf, save),
        sel(el, tr, tr('The weights are for'), 'psEstimand', P.psEstimand, [['ATE', tr('Everyone (average effect on everyone, ATE)')], ['ATT', tr('The treated (average effect on the treated, ATT)')]], wantRow('psEstimand'), save, tr('Choose')));
      const ct = b && b.ok ? b.unit.design.counts : null;
      heads = [tr('Treatment'), tr('Covariates'), tr('Weights for'), tr('Treated'), tr('Comparison')]; cells = [P.psTreatment || dash, P.psCovariates.join(', ') || dash, P.psEstimand === 'ATE' ? tr('Everyone') : P.psEstimand === 'ATT' ? tr('The treated') : dash, ct ? String(ct.treated) : dash, ct ? String(ct.comparison) : dash];
    }
    const checks = want.map(([f, t]) => [false, t, FIELD_ROW[f]]).concat(pro.map(q => [false, q[1], q[2]]));
    if (b && !b.ok && !pro.length) { const t = kit.root.TallyEngineAdapter ? kit.root.TallyEngineAdapter.stopWords(b, tr, s) : tr('This cannot be run yet.'); checks.push([false, t, rowId('run', t)]); }
    if (ok) {
      const left = b.unit.leftMissing || 0, u = b.unit.column ? tr('{c}: one row for each {one}', { c: bare(b.unit.column), one: s.one }) : tr('Each row assumed to be a separate {one}', { one: s.one });
      if (id === 'hausman') checks.push([true, tr('Each {one} followed over time, {a} to {b} rows each', { one: s.one, a: b.unit.design.rowsPerUnit.min, b: b.unit.design.rowsPerUnit.max }), rowId('panel', 'p')]);
      else checks.push([true, u, rowId('unit', u)]);
      if (left) checks.push([true, tr('Rows left out for a missing value: {k}', { k: left }), rowId('left', 'l')]);
      if (id === 'hausman' && !P.pnTime) { const t = tr('No time column: two rows of one unit at the same time cannot be looked for'); checks.push([true, t, rowId('notime', t)]); }
    }
    return { card: nameOf(id, tr), title: nameOf(id, tr), heads, cells, more, ready: ok && live.length > 0, checks };
  }
  /* the E-value: the typed numbers, in one form; the hand-over's own check says what is wrong, in one sentence under the form */
  function evScreen(d, id, kit) {
    const { tr, el, root: W } = kit, P = d.picks, H = W.TallyHandover, bad = H && H.evalueCheck ? H.evalueCheck(Object.assign({}, P, { evRare: P.evRare || undefined, evMeasure: P.evMeasure || undefined })) : null;
    const why = bad && W.TallyEngineAdapter ? W.TallyEngineAdapter.reasonSentence(bad.reason, tr, kit.PL().subj({})) : '';
    const WHY = 'cm-ev-why', flag = on => (on && why ? { 'aria-invalid': 'true', 'aria-describedby': WHY } : {}), m = P.evMeasure, smd = m === 'smd';
    const FIELD = { ev_measure_missing: 'evMeasure', ev_estimate_missing: 'evEstimate', ev_se_missing: 'evSe', ev_one_limit: 'evLower', ev_ratio_not_positive: 'evEstimate', ev_interval_not_around: 'evLower', ev_rare_missing: 'evRare' };
    const lowBad = P.evLower !== null && (P.evLower > P.evEstimate || P.evLower <= 0), upBad = P.evUpper !== null && (P.evUpper < P.evEstimate || P.evUpper <= 0);
    const flagged = !bad ? [] : bad.reason === 'ev_one_limit' ? [P.evLower === null ? 'evLower' : 'evUpper'] : bad.reason === 'ev_interval_not_around' ? [].concat(lowBad ? ['evLower'] : [], upBad ? ['evUpper'] : []) : FIELD[bad.reason] ? [FIELD[bad.reason]] : [], at = null;
    const fl = f => flag(flagged.includes(f)), wh = f => (flagged.includes(f) ? WHY : null), MEAS = [['rr', tr('Risk ratio')], ['or', tr('Odds ratio')], ['hr', tr('Hazard ratio')], ['smd', tr('Standardised mean difference (d, in SD units)')]];
    const more = save => el('div', { 'data-design': 'evalue' },
      el('p', {}, el('label', { class: 'doeo' }, el('span', { text: tr('The estimate is a') }), ' ', el('select', { 'aria-label': tr('The estimate is a'), 'data-field': 'evMeasure', ...fl('evMeasure'), onchange: e => save({ evMeasure: e.currentTarget.value || null }) },
        [el('option', { value: '', text: tr('Choose') })].concat(MEAS.map(([v, t]) => el('option', { value: v, text: t, selected: v === m ? true : null })))))),
      numBox(el, tr('Estimate'), 'evEstimate', P.evEstimate, wh('evEstimate'), save),
      smd ? numBox(el, tr('Standard error of d'), 'evSe', P.evSe, wh('evSe'), save)
        : el('div', {}, numBox(el, tr('Lower limit of the confidence interval (optional)'), 'evLower', P.evLower, wh('evLower'), save), numBox(el, tr('Upper limit of the confidence interval (optional)'), 'evUpper', P.evUpper, wh('evUpper'), save)),
      m === 'or' || m === 'hr' ? sel(el, tr, tr('Is the outcome rare (under 15% of the units)?'), 'evRare', P.evRare, [['yes', tr('Yes')], ['no', tr('No')]], wh('evRare'), save, tr('Choose')) : null,
      why ? el('p', { class: 'qerr', role: 'alert', id: WHY, 'data-ev-why': '1', text: why }) : null);
    const label = MEAS.find(q => q[0] === m);
    return { card: nameOf(id, tr), title: nameOf(id, tr), heads: [tr('Scale'), tr('Estimate')], cells: [label ? label[1] : '–', fin(P.evEstimate) ? sig(P.evEstimate, 4) : '–'], more, ready: !bad,
      checks: [[!bad, bad ? tr('The numbers are not complete') : tr('The numbers you typed'), rowId('ev', bad ? 'no' : 'yes')]] };
  }

  /* ---------------- the facts of a result ---------------- */
  function facts(pr, T, unit) { const g = (unit && unit.design) || {}; return { pr, T, unit: unit || {}, g, n: unit && fin(unit.n) ? unit.n : 0, rows: unit && fin(unit.rows) ? unit.rows : 0, left: unit && fin(unit.leftMissing) ? unit.leftMissing : 0, assumed: !!unit && !unit.column && unit.level === 'one' && T !== 'e_value' && T !== 'hausman' }; }
  function read(p, kit) { const Rs = p.result; return Object.assign(facts(Rs.primary.result, Rs.primary.test, (Rs.handover && Rs.handover.unit) || {}), { s: kit && kit.PL ? kit.PL().subj((p.plan && p.plan.answers) || {}) : null }); }
  const oneMany = (x, tr) => ({ one: (x.s && x.s.one) || tr('unit'), many: (x.s && x.s.many) || tr('units') });
  const lvl = (pr, tr) => (fin(pr.level) ? tr('{l}% CI', { l: String(Number((pr.level * 100).toPrecision(3))) }) : tr('95% CI'));
  const tableEl = (el, t) => el('table', { class: 'rtab cm' }, t.caption ? el('caption', { text: t.caption }) : null, el('thead', {}, el('tr', {}, t.head.map(h => el('th', { text: h })))),
    el('tbody', {}, t.rows.map(r => el('tr', {}, r.map((c, i) => el(i ? 'td' : 'th', { text: c, class: i ? (/ to /.test(c) ? 'nw ci' : 'nw') : null }))))));
  const checkList = (el, tr, ck) => (ck.length ? [el('h3', { class: 'ckh', text: tr('Checks') }), el('ul', { class: 'chk' }, ck.map(t => el('li', { text: t })))] : []);

  /* ---------------- the words of each test: the engine's numbers in plain sentences ---------------- */
  const alphaOf = p => (p && p.result && p.result.planned && fin(p.result.planned.alpha) ? p.result.planned.alpha : 0.05);
  /* the engine's own names for the columns (x1, e1, z1, c1) back to the sheet's */
  function shown(x, nm) {
    const g = x.g, m = /^([xezc])(\d+)$/.exec(String(nm)), list = m ? ({ x: g.regressors, e: g.endogenous, z: g.instruments, c: g.controls }[m[1]] || []) : [];
    return m && list[Number(m[2]) - 1] !== undefined ? list[Number(m[2]) - 1] : nm;
  }
  /* Hausman: the form of the test that could be computed */
  function hform(pr) {
    const h = pr && pr.hausman; if (!h) return null;
    if (fin(h.statistic) && fin(h.p)) return { statistic: h.statistic, df: h.df, p: h.p, common: false };
    const c = h.commonVariance; return c && fin(c.statistic) && fin(c.p) ? { statistic: c.statistic, df: c.df, p: c.p, common: true } : null;
  }
  function hausmanWords(x, tr, alpha, P) {
    const f = hform(x.pr);
    if (!f) return [tr('The Hausman test could not be computed from these data: the two sets of estimates cannot be set against each other.')];
    const hit = f.p < alpha, k = x.pr.hausman.names.length;
    return [R.sciLine(hit ? tr('The fixed-effects and random-effects estimates differed significantly') : tr('The fixed-effects and random-effects estimates did not differ significantly'),
      tr('(Hausman test on {k} regressors: χ²({df}) = {v}, {p})', { k, df: dfTxt(f.df), v: sig(f.statistic), p: P(f.p) }))];
  }
  function hausmanChecks(x, tr, alpha) {
    const pr = x.pr, f = hform(pr), out = [];
    if (f) out.push(f.p < alpha ? tr('A small P value says the two sets of estimates differ more than chance explains. Unit effects that are related to the regressors are the usual reason, but errors with unequal spread, or correlated over time within a unit, can also cause it; fixed effects is the safer estimate.')
      : tr('A P value of {a} or above does not show that random effects are right: the test may have too little power to tell the two sets of estimates apart.', { a: alpha }));
    if (f && f.common) out.push(tr('The usual form of the test could not be computed here, so one variance was used for both sets of estimates (Wooldridge 2010); read it in the same way.'));
    if (Array.isArray(pr.notes) && pr.notes.includes('time-not-given')) out.push(tr('No time column was given, so two rows of one unit at the same time could not be looked for.'));
    const tin = pr.fixed && Array.isArray(pr.fixed.timeInvariant) ? pr.fixed.timeInvariant.map(n => shown(x, n)) : [];
    if (tin.length) out.push(tr('{c} does not change within a unit, so fixed effects cannot estimate it and it is not compared.', { c: joinNames(tin, tr) }));
    if (pr.random && pr.random.varianceAtZero) out.push(tr('The estimated variance between units is zero, so the random-effects estimate equals that of a pooled line through all the rows.'));
    if (pr.balanced === false) out.push(tr('The panel is not balanced: units have {a} to {b} rows.', { a: pr.rowsPerUnit.min, b: pr.rowsPerUnit.max }));
    if (fin(pr.units) && pr.units < 10) out.push(tr('With fewer than 10 units the test has little power, so a large P value says little.'));
    out.push(tr('The usual form of the test assumes that, if random effects is right, it is fully efficient: errors of equal spread that are not correlated over time within a unit.'));
    out.push(tr('Each unit is assumed to be independent of the others; units that sit inside larger groups, such as firms in a country, are not allowed for.'));
    out.push(tr('The regressors are assumed not to be affected by earlier values of the outcome.'));
    return out;
  }
  function hausmanTable(x, tr) {
    const pr = x.pr, h = pr.hausman || {}, yu = unitIn(x.g.outcome), names = Array.isArray(h.names) ? h.names : [], rows = [];
    names.forEach((nm, k) => { const fi = (pr.fixed.names || []).indexOf(nm), ri = (pr.random.names || []).indexOf(nm); const xn = shown(x, nm);
      rows.push([bare(xn), fin(pr.fixed.coef[fi]) ? sig(pr.fixed.coef[fi], 4) : '', fin(pr.random.coef[ri]) ? sig(pr.random.coef[ri], 4) : '', Array.isArray(h.difference) && fin(h.difference[k]) ? sig(h.difference[k], 3) : '']); });
    const hd = t => (yu ? tr('{t} ({u})', { t, u: yu }) : t);
    return { head: [tr('Regressor'), hd(tr('Fixed effects')), hd(tr('Random effects')), tr('Difference')], rows, caption: dwRows(x, tr).length ? '' : tr('{r} rows from {u} units ({c})', { r: pr.rows, u: pr.units, c: bare(x.g.unitCol) }) };
  }

  /* IV: the estimates of the variables instrumented, from the robust standard errors */
  const ivRows = x => ((x.pr.robust && x.pr.robust.coefficients) || []).filter(q => q.name !== '(intercept)');
  function ivWords(x, tr, P) {
    const yu = unitIn(x.g.outcome), y = low(bare(x.g.outcome)), out = [];
    ivRows(x).filter(q => /^e\d+$/.test(q.name)).forEach(q => { const v = shown(x, q.name), xu = unitIn(v);
      out.push(R.sciLine(tr('Under the stated assumptions, a rise of 1 in {x} is estimated to change {y} by {b}{yu}', { x: low(bare(v)) + (xu ? ' (' + xu + ')' : ''), y, b: sig(q.estimate, 3), yu: yu ? ' ' + yu : '' }),
        tr('(two-stage least squares; {l} {ci}; t({df}) = {t}, {p})', { l: lvl(x.pr, tr), ci: ciTxt(q.interval, tr), df: dfTxt(x.pr.df), t: sig(q.t, 3), p: P(q.p) }))); });
    return out;
  }
  function ivChecks(x, tr) {
    const pr = x.pr, out = [tr('Whether the instruments are valid cannot be tested from the data: each is assumed to affect the outcome only through the variable it stands in for, and to be unrelated to anything else that moves the outcome.')];
    const many = (pr.firstStage || []).length > 1;
    (pr.firstStage || []).forEach(f => { const v = low(bare(shown(x, f.name))), v0 = { x: v, F: sig(f.partialF, 3), a: f.df1, b: f.df2, t: WEAK };
      out.push(many ? tr('First stage, {x}: F = {F}, worked out as if the spread were equal and shown for information only: with two or more variables instrumented it can look adequate when it is not. The Cragg-Donald statistic judges the strength.', v0)
        : fin(f.partialF) && f.partialF >= WEAK ? tr('First stage, {x}: F = {F} for the instruments ({a} and {b} degrees of freedom), worked out as if the spread were equal. Above {t} limits the bias; the interval can still be too narrow unless F is much larger.', v0)
          : tr('First stage, {x}: F = {F}, worked out as if the spread were equal, and below {t}. With instruments of this strength the estimate and its interval can be badly misleading.', v0)); });
    if (pr.craggDonald && fin(pr.craggDonald.statistic)) out.push(fin(pr.craggDonald.stockYogoSize10) ? tr('With two variables instrumented, the Cragg-Donald statistic is {c} against the Stock-Yogo value of {v}; below it, the instruments are weak, carrying too little information about the instrumented variables.', { c: sig(pr.craggDonald.statistic, 3), v: sig(pr.craggDonald.stockYogoSize10, 3) })
      : tr('With this many variables and instruments no Stock-Yogo value is tabulated, so the strength of the instruments cannot be judged from the Cragg-Donald statistic of {c}.', { c: sig(pr.craggDonald.statistic, 3) }));
    const h = pr.hansen && fin(pr.hansen.p) ? pr.hansen : null, sg = pr.sargan && fin(pr.sargan.p) ? pr.sargan : null;
    if (sg) out.push(h ? tr('Whether the instruments agree with each other: a test that allows unequal spread (Hansen\'s J) gives χ²({df}) = {v}, {p}; a test that assumes equal spread (Sargan\'s test) gives {p2}. A large P does not show the instruments are valid; a small one says at least one is not valid, or that the effect differs between people.', { df: dfTxt(h.df), v: sig(h.statistic, 3), p: R.P.eq(h.p), p2: R.P.eq(sg.p) })
      : tr('Whether the instruments agree with each other, by a test that assumes equal spread (Sargan\'s test): χ²({df}) = {v}, {p}. A large P does not show the instruments are valid; a small one says at least one is not valid, or that the effect differs between people.', { df: dfTxt(sg.df), v: sig(sg.statistic, 3), p: R.P.eq(sg.p) }));
    else out.push(tr('Whether the instruments agree with each other cannot be tested: there is one instrument for each variable instrumented.'));
    out.push(tr('If the effect differs between people, the estimate is an average weighted towards those whose value the instruments move.'));
    out.push(tr('The intervals use standard errors that do not assume equal spread (the robust form, HC1); the classical ones are in All the details.'));
    (x.g.binary || []).forEach((b, i) => { if (b) out.push(tr('{x} is yes or no, read as 0 and 1; the estimate is a change in the outcome for a rise of 1, with no model of the yes or no.', { x: low(bare((x.g.endogenous || [])[i] || '')) })); });
    if (x.assumed) { const u = oneMany(x, tr); out.push(tr('No id column was given, so each row is taken as a different {one}; repeated rows of one {one} are not independent and would make the result look more certain than it is.', u)); }
    return out;
  }
  function ivTable(x, tr) {
    const yu = unitIn(x.g.outcome), u = oneMany(x, tr);
    return { head: [tr('Variable'), yu ? tr('Estimate ({u} per unit)', { u: yu }) : tr('Estimate'), lvl(x.pr, tr), 'P'],
      rows: ivRows(x).map(q => [bare(shown(x, q.name)), sig(q.estimate, 3), ciTxt(q.interval, tr), R.P.cell(q.p)]), caption: dwRows(x, tr).length ? '' : tr('n = {n} {many}', { n: x.n, many: x.n === 1 ? u.one : u.many }) };
  }

  /* propensity scores: the weights' balance and overlap */
  const target = (g, tr) => (g.estimand === 'ATT' ? tr('the treated') : tr('everyone'));
  function psWords(x, tr) {
    const pr = x.pr, k = (pr.balance || []).length, hit = (pr.aboveGuideWeighted || []).length;
    if (!fin(pr.maxAbsSmd) || !fin(pr.maxAbsWeightedSmd)) return [tr('Balance could not be measured: a covariate has no spread in the group that sets the scale.')];
    return [R.sciLine(tr('With the weights, the largest standardised difference between the groups on the covariates chosen went from {a} to {b}, taking {t} as the group the weights stand for', { a: two(pr.maxAbsSmd), b: two(pr.maxAbsWeightedSmd), t: target(x.g, tr) }),
      hit ? (hit === 1 ? tr('{h} of {k} covariates is still above {g} after weighting', { h: hit, k, g: GUIDE }) : tr('{h} of {k} covariates are still above {g} after weighting', { h: hit, k, g: GUIDE })) : tr('all {k} covariates are {g} or below after weighting', { k, g: GUIDE }))];
  }
  function psChecks(x, tr) {
    const pr = x.pr, g = x.g, o = pr.overlap || {}, T = o.treated || {}, C = o.comparison || {}, out = [];
    out.push(g.estimand === 'ATT' ? tr('The weights stand for the treated: they make the comparison group look like the treated (the average effect on the treated, ATT).') : tr('The weights stand for everyone: they make each group look like all the units together (the average effect on everyone, ATE).'));
    out.push(tr('This builds weights and checks balance; it does not estimate an effect. The groups are alike only on the covariates chosen; they may still differ in anything else, so this does not show cause.'));
    if ((pr.aboveGuideWeighted || []).length) out.push(tr('Still above {g} after weighting: {c}. The groups are not yet alike on these.', { g: GUIDE, c: joinNames(pr.aboveGuideWeighted.map(n => bare(psName(x, n))), tr) }));
    const outside = (T.outsideCommonSupport || 0) + (C.outsideCommonSupport || 0);
    if (outside > 0) out.push(tr('{k} rows lie outside the range of scores both groups share, where there is nobody to compare them with; the weights there rest on very little.', { k: outside }));
    [[T, tr('treated')], [C, tr('comparison')]].forEach(([q, w]) => { if (fin(q.effectiveSampleSize) && fin(q.n) && q.effectiveSampleSize < q.n / 2) out.push(tr('The weights leave an effective sample size of {e} in the {w} group, from {n}; the result rests on fewer units than it seems.', { e: sig(q.effectiveSampleSize, 3), w, n: q.n })); });
    [[T, tr('treated')], [C, tr('comparison')]].forEach(([q, w]) => { const k = q.kept || q.n, mean = fin(q.sumOfWeights) && k > 0 ? q.sumOfWeights / k : NaN;
      if (fin(q.maxWeight) && fin(mean) && mean > 0 && q.maxWeight > 10 * mean) out.push(tr('The largest weight in the {w} group is {m}, more than 10 times that group\'s mean weight of {a}: a few rows count for a great deal.', { w, m: sig(q.maxWeight, 3), a: sig(mean, 3) })); });
    const vr = (pr.balance || []).filter(q => fin(q.weightedVarianceRatio) && (q.weightedVarianceRatio < 0.5 || q.weightedVarianceRatio > 2));
    if (vr.length) out.push(tr('The spread of {c} still differs between the groups after weighting (variance ratio outside 0.5 to 2, Austin 2009).', { c: joinNames(vr.map(q => bare(psName(x, q.name))), tr) }));
    out.push(tr('The score is a logistic regression of the treatment on the covariates; weights, not matching, are used.'));
    if (x.assumed) { const u = oneMany(x, tr); out.push(tr('No id column was given, so each row is taken as a different {one}; repeated rows of one {one} are not independent and would make the result look more certain than it is.', u)); }
    return out;
  }
  /* the covariate names the engine gives back (c1, c2) as the sheet's */
  const psName = (x, n) => { const m = /^c(\d+)$/.exec(String(n)); return m && (x.g.covariates || [])[Number(m[1]) - 1] !== undefined ? x.g.covariates[Number(m[1]) - 1] : n; };
  function psTable(x, tr) {
    const pr = x.pr;
    return { head: [tr('Covariate'), tr('Mean, treated / comparison'), tr('Standardised difference, before / after'), tr('Variance ratio, before / after')],
      rows: (pr.balance || []).map(b => [psName(x, b.name), sig(b.meanTreated, 3) + ' / ' + sig(b.meanComparison, 3), (fin(b.smd) ? two(b.smd) : '–') + ' / ' + (fin(b.weightedSmd) ? two(b.weightedSmd) : '–'), fin(b.varianceRatio) ? two(b.varianceRatio) + ' / ' + (fin(b.weightedVarianceRatio) ? two(b.weightedVarianceRatio) : '–') : '–']) };
  }

  /* the E-value */
  const MEASURE = { rr: 'risk ratio', or: 'odds ratio', hr: 'hazard ratio', smd: 'standardised mean difference' };
  function evWords(x, tr) {
    const pr = x.pr, e = pr.eValue, el = pr.eValueLimit, rr = pr.riskRatio;
    const lead = e === 1 ? tr('The estimate corresponds to a risk ratio of 1, so no hidden factor is needed to explain it away')
      : tr('To explain away this estimate, a hidden factor would have to be linked to both the exposure and the outcome by a risk ratio of at least {e} each, beyond the factors already allowed for', { e: two(e) });
    const sci = pr.limitUsed === 'interval_holds_the_null' ? tr('(E-value {e}; the confidence interval includes a ratio of 1, so the E-value of its limit is 1)', { e: two(e) })
      : fin(el) ? tr('(E-value {e} for the estimate, risk ratio {r}; {l} for the confidence limit closest to a ratio of 1)', { e: two(e), r: two(rr), l: two(el) }) : tr('(E-value {e} for the estimate, risk ratio {r}; no confidence interval was given)', { e: two(e), r: two(rr) });
    return [R.sciLine(lead, sci)];
  }
  function evChecks(x, tr) {
    const pr = x.pr, m = pr.measure, out = [];
    if (m === 'smd') out.push(tr('The standardised mean difference was turned into a risk ratio as exp(0.91 × d) (VanderWeele and Ding 2017); this is approximate and assumes the outcome is roughly normal.'));
    else if (m === 'or' || m === 'hr') out.push(pr.rare === true ? tr('The {m} was read as a risk ratio because the outcome is rare (under 15% of the units).', { m: tr(MEASURE[m]) })
      : m === 'or' ? tr('The outcome is not rare, so the odds ratio was turned into a risk ratio by its square root (VanderWeele and Ding 2017); this is approximate.') : tr('The outcome is not rare, so the hazard ratio was turned into a risk ratio by the formula of VanderWeele and Ding (2017); this is approximate.'));
    out.push(tr('The E-value does not say whether the estimate is right or wrong, nor that a hidden factor of that size exists.'));
    out.push(tr('It speaks only of hidden factors; bias from who was included, or from how things were measured, is not covered.'));
    out.push(tr('There is no P value: a larger E-value means more hidden confounding would be needed, and what counts as large depends on what is known about the topic.'));
    return out;
  }
  function evTable(x, tr) {
    const pr = x.pr, ci = Array.isArray(pr.riskRatioInterval) ? pr.riskRatioInterval : null, used = pr.limitUsed;
    const rows = [[tr('Estimate'), two(pr.riskRatio), two(pr.eValue)]];
    if (ci) rows.push([tr('Confidence limit closest to a ratio of 1'), used === 'interval_holds_the_null' ? tr('includes a ratio of 1') : two(used === 'lower' ? ci[0] : ci[1]), two(pr.eValueLimit)]);
    return { head: ['', tr('Risk ratio'), tr('E-value')], rows };
  }

  const wordsOf = (x, tr, P, alpha) => (x.T === 'hausman' ? hausmanWords(x, tr, alpha, P) : x.T === 'iv_2sls' ? ivWords(x, tr, P) : x.T === 'propensity_scores' ? psWords(x, tr) : evWords(x, tr));
  const cautions = (x, tr, alpha) => (x.T === 'hausman' ? hausmanChecks(x, tr, alpha) : x.T === 'iv_2sls' ? ivChecks(x, tr) : x.T === 'propensity_scores' ? psChecks(x, tr) : evChecks(x, tr));
  const tableOf = (x, tr) => (x.T === 'hausman' ? hausmanTable(x, tr) : x.T === 'iv_2sls' ? ivTable(x, tr) : x.T === 'propensity_scores' ? psTable(x, tr) : evTable(x, tr));
  function estRows(x, tr) {
    const pr = x.pr;
    if (x.T === 'hausman') { const f = hform(pr); return f ? [[tr('Statistic'), 'χ²(' + dfTxt(f.df) + ') = ' + sig(f.statistic)], [tr('P'), R.P.text(f.p)]] : []; }
    if (x.T === 'iv_2sls') return ivRows(x).filter(q => /^e\d+$/.test(q.name)).map(q => [bare(shown(x, q.name)), sig(q.estimate, 3) + ', ' + lvl(pr, tr) + ' ' + ciTxt(q.interval, tr) + ', P' + NB + '=' + NB + R.P.text(q.p)]);
    if (x.T === 'propensity_scores') return [[tr('Largest standardised difference'), tr('{a} before weighting, {b} after', { a: two(pr.maxAbsSmd), b: two(pr.maxAbsWeightedSmd) })]];
    return [[tr('E-value'), two(pr.eValue)]].concat(fin(pr.eValueLimit) ? [[tr('E-value of the limit closest to a ratio of 1'), two(pr.eValueLimit)]] : []);
  }

  /* ---------------- the figure: the balance plot of the propensity scores (the Result page and the Report draw this) ---------------- */
  const esc = s => String(s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f￾￿]|[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g, '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const INK = '#1d2b3a', BLUE = '#0072B2';
  const T = (px, py, t, o) => '<text x="' + px.toFixed(1) + '" y="' + py.toFixed(1) + '" font-size="13" fill="' + INK + '"' + (o || '') + '>' + esc(t) + '</text>';
  const smdOk = b => fin(b.smd) && fin(b.weightedSmd);
  const AXIS_TOP = 5;   /* the axis stops at 5 standardised units: a dot beyond it sits on the edge and the figure says so */
  function balanceSvg(x, tr) {
    const bal = (x.pr.balance || []).filter(smdOk).slice(0, MOST), W = 480, L = 150, Rm = 20, Tp = 12, rowH = 24;
    const big = Math.max(0.2, ...bal.map(b => Math.max(Math.abs(b.smd), Math.abs(b.weightedSmd)))), top = Math.min(AXIS_TOP, big * 1.08), beyond = big > top, B = 46 + (beyond ? 16 : 0), H = Tp + B + rowH * Math.max(1, bal.length);
    const clamp = v => Math.min(Math.abs(v), top), X = v => L + clamp(v) / top * (W - L - Rm), Y = i => Tp + rowH * (i + 0.5);
    const raw = top / 5, mag = Math.pow(10, Math.floor(Math.log10(raw))), step = [1, 2, 5, 10].map(k => k * mag).find(v => v >= raw) || mag, ticks = [];
    for (let k = 0; k <= 10 && k * step <= top + 1e-9; k++) ticks.push(Number((k * step).toPrecision(6)));
    let s = '<line x1="' + L + '" x2="' + (W - Rm) + '" y1="' + (H - B) + '" y2="' + (H - B) + '" stroke="' + INK + '"/>';
    for (const v of ticks) s += '<line x1="' + X(v).toFixed(1) + '" x2="' + X(v).toFixed(1) + '" y1="' + (H - B) + '" y2="' + (H - B + 5) + '" stroke="' + INK + '"/>' + T(X(v), H - B + 19, String(v), ' text-anchor="middle"');
    s += '<line x1="' + X(GUIDE).toFixed(1) + '" x2="' + X(GUIDE).toFixed(1) + '" y1="' + Tp + '" y2="' + (H - B) + '" stroke="' + INK + '" stroke-dasharray="4 3"/>';
    bal.forEach((b, i) => { const nm = cut(bare(psName(x, b.name)), 20);
      s += T(L - 8, Y(i) + 4, nm, ' text-anchor="end"') + '<line x1="' + X(b.smd).toFixed(1) + '" x2="' + X(b.weightedSmd).toFixed(1) + '" y1="' + Y(i).toFixed(1) + '" y2="' + Y(i).toFixed(1) + '" stroke="' + BLUE + '" stroke-opacity="0.35"/>'
        + '<circle cx="' + X(b.smd).toFixed(1) + '" cy="' + Y(i).toFixed(1) + '" r="5" fill="#fff" stroke="' + BLUE + '" stroke-width="2"/><circle cx="' + X(b.weightedSmd).toFixed(1) + '" cy="' + Y(i).toFixed(1) + '" r="5" fill="' + BLUE + '" stroke="' + BLUE + '" stroke-width="2"/>'; });
    s += T((L + W - Rm) / 2, H - 6 - (beyond ? 16 : 0), cut(R.cap1(tr('absolute standardised difference')), 40), ' text-anchor="middle"');
    if (beyond) s += T((L + W - Rm) / 2, H - 6, tr('A dot on the right edge is beyond the axis.'), ' text-anchor="middle"');
    return '<svg viewBox="0 0 ' + W + ' ' + H + '" font-family="Lexend,sans-serif" role="img" aria-label="' + esc(tr('Balance of the covariates')) + '">' + s + '</svg>';
  }
  /* the dot-and-whisker figure of the Hausman and IV screens: each estimate with its 95% interval on one axis */
  const ORANGE = '#D55E00', ZCRIT = 1.959964;
  function dwRows(x, tr) {
    if (x.T === 'hausman') {
      const pr = x.pr, h = pr.hausman || {}, out = [];
      (Array.isArray(h.names) ? h.names : []).forEach(nm => {
        const fi = (pr.fixed.names || []).indexOf(nm), ri = (pr.random.names || []).indexOf(nm), grp = bare(shown(x, nm)), one = (arr, se, i, label, col) => (i >= 0 && fin(arr[i]) && fin(se[i]) ? out.push({ grp, label, est: arr[i], lo: arr[i] - ZCRIT * se[i], hi: arr[i] + ZCRIT * se[i], col }) : 0);
        one(pr.fixed.coef || [], pr.fixed.se || [], fi, tr('Fixed effects'), BLUE); one(pr.random.coef || [], pr.random.se || [], ri, tr('Random effects'), ORANGE); });
      return out;
    }
    return ivRows(x).filter(q => /^e\d+$/.test(q.name) && fin(q.estimate) && hasCi(q.interval)).map(q => ({ grp: '', label: cut(bare(shown(x, q.name)), 24), est: q.estimate, lo: q.interval[0], hi: q.interval[1], col: BLUE }));
  }
  function dwSvg(x, tr, rows) {
    const W = 480, L = 150, Rm = 20, Tp = 12, rowH = 24, grpH = 22, B = 46, hs = x.T === 'hausman';
    let lo = Math.min(0, ...rows.map(r => r.lo)), hi = Math.max(0, ...rows.map(r => r.hi)); if (!(hi > lo)) { lo = -1; hi = 1; }
    const pad = (hi - lo) * 0.05; lo -= pad; hi += pad;
    const raw = (hi - lo) / 5, mag = Math.pow(10, Math.floor(Math.log10(raw))), step = [1, 2, 5, 10].map(k => k * mag).find(v => v >= raw) || mag, ticks = [];
    for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9 * step && ticks.length < 12; v += step) ticks.push(Number(v.toPrecision(6)));
    const X = v => L + (v - lo) / (hi - lo) * (W - L - Rm); let y = Tp, s = '';
    const placed = rows.map((r, i) => { if (hs && (i === 0 || rows[i - 1].grp !== r.grp)) { s += T(8, y + 15, cut(r.grp, 26), ' font-weight="600"'); y += grpH; } const c = y + rowH / 2; y += rowH; return Object.assign({ c }, r); });
    const H = y + B;
    s += '<line x1="' + L + '" x2="' + (W - Rm) + '" y1="' + (H - B) + '" y2="' + (H - B) + '" stroke="' + INK + '"/>';
    for (const v of ticks) s += '<line x1="' + X(v).toFixed(1) + '" x2="' + X(v).toFixed(1) + '" y1="' + (H - B) + '" y2="' + (H - B + 5) + '" stroke="' + INK + '"/>' + T(X(v), H - B + 19, sig(v, 3), ' text-anchor="middle"');
    s += '<line x1="' + X(0).toFixed(1) + '" x2="' + X(0).toFixed(1) + '" y1="' + Tp + '" y2="' + (H - B) + '" stroke="' + INK + '" stroke-dasharray="4 3"/>';
    placed.forEach(r => { s += T(L - 8, r.c + 4, r.label, ' text-anchor="end"') + '<line x1="' + X(r.lo).toFixed(1) + '" x2="' + X(r.hi).toFixed(1) + '" y1="' + r.c.toFixed(1) + '" y2="' + r.c.toFixed(1) + '" stroke="' + r.col + '" stroke-width="2"/>'
      + '<line x1="' + X(r.lo).toFixed(1) + '" x2="' + X(r.lo).toFixed(1) + '" y1="' + (r.c - 4).toFixed(1) + '" y2="' + (r.c + 4).toFixed(1) + '" stroke="' + r.col + '" stroke-width="2"/><line x1="' + X(r.hi).toFixed(1) + '" x2="' + X(r.hi).toFixed(1) + '" y1="' + (r.c - 4).toFixed(1) + '" y2="' + (r.c + 4).toFixed(1) + '" stroke="' + r.col + '" stroke-width="2"/>'
      + '<circle cx="' + X(r.est).toFixed(1) + '" cy="' + r.c.toFixed(1) + '" r="5" fill="' + r.col + '"/>'; });
    const yu = unitIn(x.g.outcome); s += T((L + W - Rm) / 2, H - 6, cut(R.cap1(yu ? tr('estimate ({u})', { u: yu }) : tr('estimate')), 44), ' text-anchor="middle"');
    return '<svg viewBox="0 0 ' + W + ' ' + H + '" font-family="Lexend,sans-serif" role="img" aria-label="' + esc(hs ? tr('Fixed-effects and random-effects estimates with intervals') : tr('Instrumental-variable estimates with intervals')) + '">' + s + '</svg>';
  }
  const dwCap = (x, tr) => (x.T === 'hausman' ? tr('Fixed-effects and random-effects estimates of each regressor with 95% intervals (estimate ± 1.96 standard errors); n = {r} rows from {u} units; dashed line: no effect.', { r: x.pr.rows, u: x.pr.units })
    : tr('Two-stage least squares estimate of the effect of each variable instrumented on the outcome with {l} (robust standard errors); n = {n} {many}; dashed line: no effect.', { l: lvl(x.pr, tr), n: x.n, many: x.n === 1 ? oneMany(x, tr).one : oneMany(x, tr).many }));
  const capOf = (x, tr) => { const c = x.g.counts || {}; return tr('Absolute standardised difference between the treated (n = {a}) and the comparison group (n = {b}) on each covariate, before weighting (open) and after (filled); dashed line: {g}.', { a: c.treated, b: c.comparison, g: GUIDE }); };
  function figure(p, x, kit) {
    const { el, tr } = kit;
    if (x.T === 'hausman' || x.T === 'iv_2sls') { const rows = dwRows(x, tr); return rows.length ? el('figure', { class: 'rfig' }, el('div', { class: 'svgbox', svg: dwSvg(x, tr, rows) }), el('figcaption', {}, el('b', { text: tr('Figure 1.') + ' ' }), dwCap(x, tr)), kit.editLink()) : null; }
    if (x.T !== 'propensity_scores') return null;
    if (!(x.pr.balance || []).some(smdOk)) return el('p', { class: 'later-note', text: tr('The balance plot could not be drawn.') });
    return el('figure', { class: 'rfig' }, el('div', { class: 'svgbox', svg: balanceSvg(x, tr) }), el('figcaption', {}, el('b', { text: tr('Figure 1.') + ' ' }), capOf(x, tr)), kit.editLink());
  }

  /* ---------------- the Result page ---------------- */
  function view(p, kit) {
    const { el, tr } = kit, x = read(p, kit), al = alphaOf(p), ck = cautions(x, tr, al);
    return { words: wordsOf(x, tr, q => R.P.eq(q), al), table: el('div', {}, tableEl(el, tableOf(x, tr)), ...checkList(el, tr, ck)), figure: figure(p, x, kit) };
  }
  const HOW = {
    hausman: 'Hausman (1978) test of the fixed-effects estimates against the random-effects estimates (Swamy and Arora variances), on the regressors that change within a unit',
    iv_2sls: 'Two-stage least squares (Wooldridge 2010), with the first-stage F of the instruments (Staiger and Stock 1997) and, when there are spare instruments, Sargan\'s test',
    propensity_scores: 'A logistic regression of the treatment on the covariates gives each row\'s score; inverse-probability weights (Austin and Stuart 2015) make the groups alike, and balance is the standardised difference (Austin 2011)',
    e_value: 'The E-value of VanderWeele and Ding (2017) for the estimate and the confidence limit closest to a ratio of 1' };
  function details(p, kit) {
    const { el, tr, trn, kv } = kit, x = read(p, kit), pr = x.pr, al = alphaOf(p), ck = cautions(x, tr, al), u = oneMany(x, tr), id = x.T, g = x.g;
    const rows = [[tr('Method'), tr(HOW[id])]], data = [];
    if (id === 'hausman') {
      rows.push([tr('Outcome'), g.outcome], [tr('Unit'), g.unitCol], [tr('Time'), g.timeCol || tr('not given')], [tr('Regressors'), (g.regressors || []).join(', ')]);
      const rs = (pr.random.names || []).map((nm, i) => [nm === '(Intercept)' ? tr('Intercept') : bare(shown(x, nm)), sig(pr.random.coef[i], 4), sig(pr.random.se[i], 3)]), fx = (pr.fixed.names || []).map((nm, i) => [bare(shown(x, nm)), sig(pr.fixed.coef[i], 4), sig(pr.fixed.se[i], 3)]);
      data.push(el('h3', { text: tr('Fixed effects') }), tableEl(el, { head: [tr('Regressor'), tr('Estimate'), tr('Standard error')], rows: fx }), el('h3', { text: tr('Random effects') }), tableEl(el, { head: [tr('Regressor'), tr('Estimate'), tr('Standard error')], rows: rs }));
      if (pr.rowsPerUnit) rows.push([tr('Rows for each unit'), tr('{a} to {b}', { a: pr.rowsPerUnit.min, b: pr.rowsPerUnit.max })]);
    } else if (id === 'iv_2sls') {
      rows.push([tr('Outcome'), g.outcome], [tr('Instrumented'), (g.endogenous || []).join(', ')], [tr('Instruments'), (g.instruments || []).join(', ')], [tr('Allowed for'), (g.controls || []).join(', ') || tr('none')]);
      const cl = ((pr.coefficients) || []).map(q => [bare(shown(x, q.name === '(intercept)' ? tr('Intercept') : q.name)), sig(q.estimate, 4), sig(q.se, 3), ciTxt(q.interval, tr), R.P.cell(q.p)]);
      data.push(el('h3', { text: tr('Classical standard errors') }), tableEl(el, { head: [tr('Term'), tr('Estimate'), tr('Standard error'), lvl(pr, tr), 'P'], rows: cl }),
        el('h3', { text: tr('First stage') }), tableEl(el, { head: [tr('Variable'), 'R²', 'F', tr('Degrees of freedom'), 'P'], rows: (pr.firstStage || []).map(f => [bare(shown(x, f.name)), sig(f.rSquared, 3), sig(f.partialF, 3), f.df1 + ', ' + f.df2, R.P.cell(f.p)]) }));
    } else if (id === 'propensity_scores') {
      const o = pr.overlap || {}, T1 = o.treated || {}, C1 = o.comparison || {};
      rows.push([tr('Treatment'), g.treatment], [tr('Treated group'), g.treated], [tr('Covariates'), (g.covariates || []).join(', ')], [tr('Weights for'), target(g, tr)], [tr('Shared range of scores'), ciTxt(o.commonSupport, tr, 3)]);
      data.push(el('h3', { text: tr('Overlap') }), tableEl(el, { head: ['', tr('Treated'), tr('Comparison')], rows: [[tr('Rows'), String(T1.n), String(C1.n)], [tr('Rows outside the shared range'), String(T1.outsideCommonSupport), String(C1.outsideCommonSupport)],
        [tr('Effective sample size'), sig(T1.effectiveSampleSize, 3), sig(C1.effectiveSampleSize, 3)], [tr('Largest weight'), sig(T1.maxWeight, 3), sig(C1.maxWeight, 3)]] }));
    } else rows.push([tr('Scale'), tr(MEASURE[pr.measure] || '')], [tr('Risk ratio used'), two(pr.riskRatio)]);
    return { data, test: [el('h3', { text: tr('Method') }), kv(rows), el('h3', { text: tr('Estimate') }), kv(estRows(x, tr))].concat(ck.length ? [el('h3', { text: tr('Checks') }), el('ul', { class: 'chk' }, ck.map(t => el('li', { text: t })))] : []),
      analysed: id === 'e_value' ? tr('One estimate, typed') : id === 'hausman' ? tr('{r} rows from {u} units', { r: pr.rows, u: pr.units }) : trn(x.n, '1 {one}', '{n} {many}', u), entered: id === 'e_value' ? tr('The numbers typed') : fin(x.unit.rows) ? trn(x.unit.rows + x.left, '1 row', '{n} rows') : undefined };
  }

  /* ---------------- the report ---------------- */
  function ofReport(c, kit) {
    const m = c.measures[0], r = kit.R(c, m);
    return Object.assign(facts(r.primary.result, r.primary.test, r.unit || {}), { mm: m, s: { one: c.one, many: c.many } });
  }
  const reportP = kit => p => { const t = kit.fmtP(p); return /^[<>]/.test(t) ? 'P ' + t : 'P = ' + t; };
  /* the Report keeps a header on the lines the writer breaks (report.css, white-space: pre): break at about 14 letters so the table fits its column */
  const wrapHead = h => String(h).split(' ').reduce((ls, w) => { const l = ls[ls.length - 1]; if (l && (l + ' ' + w).length <= 14) ls[ls.length - 1] = l + ' ' + w; else ls.push(w); return ls; }, []).join('\n');
  const reportDoc = {
    unitWords(c, kit) { const u = c && c.plan && c.plan.unit; return u && u.one ? {} : { one: kit.tr('subject'), many: kit.tr('subjects') }; },
    methodSentence(c, kit, version) {
      const x = ofReport(c, kit), tr = kit.tr, v = { t: version }, id = c.test || x.T;
      const s = { hausman: [tr('The fixed-effects and random-effects estimates of the panel were compared with the Hausman test, in Tally {t}.', v), tr('The fixed-effects and random-effects estimates of the panel were compared with the Hausman test, in Tally.')],
        iv_2sls: [tr('The effect of the instrumented variable on the outcome was estimated by two-stage least squares, with the strength of the instruments checked, in Tally {t}.', v), tr('The effect of the instrumented variable on the outcome was estimated by two-stage least squares, with the strength of the instruments checked, in Tally.')],
        propensity_scores: [tr('Inverse-probability weights from a propensity score were made and the balance of the covariates checked before and after weighting, in Tally {t}.', v), tr('Inverse-probability weights from a propensity score were made and the balance of the covariates checked before and after weighting, in Tally.')],
        e_value: [tr('The E-value of the typed estimate was worked out, in Tally {t}.', v), tr('The E-value of the typed estimate was worked out, in Tally.')] }[id] || ['', ''];
      return version ? s[0] : s[1];
    },
    results(c, kit) {
      const { tr } = kit, x = ofReport(c, kit), t = tableOf(x, tr), al = c.alpha || 0.05;
      return { tables: [{ columns: t.head.map(wrapHead), rows: t.rows }], paragraphs: [kit.bound(wordsOf(x, tr, reportP(kit), al).concat(cautions(x, tr, al)).join(' ')), tr('How the test was chosen, the checks and the methods are in the supplementary information.')], screenOnly: [1] };
    },
    unitSentence(c, kit) {
      const x = ofReport(c, kit), tr = kit.tr;
      if (x.T === 'e_value') return '';
      if (x.T === 'hausman') return x.g.timeCol ? tr('The unit followed over time was {u}, with periods given by {t}.', { u: bare(x.g.unitCol), t: bare(x.g.timeCol) }) : tr('The unit followed over time was {u}.', { u: bare(x.g.unitCol) });
      return x.unit && x.unit.column ? tr('Each row was one unit, named by the {c} column.', { c: bare(x.unit.column) }) : tr('No id column was given, so each row was taken as one unit.');
    },
    methodsFirst(c, kit) {
      const x = ofReport(c, kit), u = oneMany(x, kit.tr), many = x.n === 1 ? u.one : u.many;
      return kit.rich('{t}', { t: x.T === 'e_value' ? kit.tr('This result is computed from the typed estimate and limits; no data were analysed here.') : x.T === 'hausman' ? kit.tr('{r} rows from {n} units.', { r: x.pr.rows, n: x.pr.units }) : kit.tr('{n} {many}.', { n: x.n, many }) });
    },
    usedSentence(c, kit) { const x = ofReport(c, kit), u = oneMany(x, kit.tr); return x.T === 'e_value' ? '' : kit.tr('Every {one} with all the values chosen was used; {n} in all.', { one: u.one, n: x.n }); },
    figure(c, kit) { const x = ofReport(c, kit); return { label: kit.tr('Figure 1.'), caption: x.T === 'propensity_scores' ? capOf(x, kit.tr) : (x.T === 'hausman' || x.T === 'iv_2sls') && dwRows(x, kit.tr).length ? dwCap(x, kit.tr) : kit.tr('No figure: this test gives a table.') }; },
    methodName(c, { tr }) { return nameOf(c.test, tr); },
    testRow(c, kit) { return kit.tr(HOW[ofReport(c, kit).T]); },
    checkRows(c, kit) {
      const { tr, row } = kit, x = ofReport(c, kit), u = oneMany(x, tr);
      return [row(tr('Independence'), x.T === 'e_value' ? tr('Not applicable: no data were used') : x.T === 'hausman' ? tr('Units are assumed independent of each other; rows of one unit repeat on purpose') : x.assumed ? tr('No id column: each row taken as one {one}', u) : tr('Each row one {one}; rows that shared a {one} were refused', u))]
        .concat(cautions(x, tr, c.alpha || 0.05).map(t => row(tr('Caution'), t)));
    },
    effectRows(c, kit) { return estRows(ofReport(c, kit), kit.tr).map(r => kit.row(r[0], r[1])); },
    draw(inp, pageW, kit) {
      const { tr } = kit, m = inp.plan.measures[0], r = m && inp.results[m.key], pr = r && r.primary && r.primary.result;
      const dw = pr && pr.ok && (r.primary.test === 'hausman' || r.primary.test === 'iv_2sls');
      if (!pr || !pr.ok || (r.primary.test !== 'propensity_scores' && !dw)) return { ok: false, none: true, reason: tr('no figure is drawn for this test') };
      const x = facts(pr, r.primary.test, r.unit || {}), rws = dw ? dwRows(x, tr) : null;
      if (dw && !rws.length) return { ok: false, none: true, reason: tr('no figure is drawn for this test') };
      const svg = dw ? dwSvg(x, tr, rws) : balanceSvg(x, tr), vb = /viewBox="0 0 (\d+) (\d+)"/.exec(svg);
      const w = Math.min(pageW, 110), h = Math.round(w * vb[2] / vb[1] * 10) / 10;
      return { ok: true, svg: svg.replace('<svg viewBox', '<svg width="' + w + 'mm" height="' + h + 'mm" viewBox'), page: { w, h } };
    },
  };

  R.register({ id: 'causalmodels', tests: TESTS, names: NAMES, fits, runs, view, details, input, perUnit, plans, named, planWords, planCompares, planCount, plannedAs, asks, gather, screen, reportDoc, listOnly: true, unitOfPlan: true });
})(typeof window !== 'undefined' ? window : globalThis);
