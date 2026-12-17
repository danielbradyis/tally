// A model of an outcome on columns picked on the "You chose" page (job stats-g8-s1, 10 Dec 2026; rows 8.1, 8.4 and 8.13 of docs/STATS-PROGRESS.md),
// each picked from the list. The outcome is chosen on that page (it starts at the column marked as the measurement), and so are the predictor or
// predictors, the columns to allow for and the variance power: never read from the data. Each test id is the engine's own front-door id:
//   regression           the least-squares line of the outcome on one numeric predictor: slope and intercept with t intervals, R², the t test of
//                        slope 0, Shapiro-Wilk on the residuals and Spearman's rho fixed in advance as the second check (engine/results/assoc.mjs)
//   partial_correlation  the partial correlation of the outcome and one predictor with the covariates removed from both (Fisher z interval), and
//                        the semi-partial correlation, with the covariates removed from the predictor only (its large-sample interval from n of 150
//                        and up to 3 covariates); one t test for both (engine/multiplicity/partial.mjs)
//   tweedie              a Tweedie model of an outcome of amounts with exact zeros: variance φμ^p with the power p typed on the page (1 < p < 2),
//                        log link, each predictor a slope (a column of numbers) or categories against the first level; ratios of means with
//                        the engine's Wald intervals on the t distribution with the residual df, at 1 - the plan's alpha (engine/glm/tweedie.mjs;
//                        checked against statsmodels conf_int, engine/glm/test/tweedie-ci.test.mjs)
// The hand-over (handover.js modelFamily) reads the sheet and gives the engine the unit of each row when a column names it; with none, the
// engine's caution that each row is assumed to be a separate unit is shown on every page. Numbers come only from the engine.
// MIT License, Copyright (c) 2026 Daniel Brady.
(function (root) {
  'use strict';
  const R = root.TallyResultFamilies || (typeof module === 'object' && module.exports && typeof require === 'function' ? require('./registry.js') : null);
  if (!R) return;
  const IDS = ['regression', 'partial_correlation', 'tweedie'];
  const V = { input: { kind: 'variables' }, extra: [], report: true };
  const TESTS = Object.fromEntries(IDS.map(id => [id, V]));
  const NAMES = { regression: 'Linear regression', partial_correlation: 'Partial and semi-partial correlation', tweedie: 'Tweedie model' };
  const NUMERIC = /^\s*[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?\s*$/, MISSING = /^(na|n\/a|#n\/a|nan|-|\.)$/i;
  const fin = v => typeof v === 'number' && Number.isFinite(v);
  const rec = v => v !== null && typeof v === 'object' && !Array.isArray(v);
  const bare = s => String(s == null ? '' : s).replace(/\s*\([^)]*\)\s*$/, '').trim();
  const unitIn = s => { const m = /\(([^)]*)\)\s*$/.exec(String(s == null ? '' : s)); return m ? m[1].trim() : ''; };
  /* four significant figures, a real minus sign */
  const sig = (v, k = 4) => { if (!fin(v)) return ''; if (v === 0) return '0'; const a = Math.abs(v); return (a >= 1e-4 && a < 1e15 ? String(Number(v.toPrecision(k))) : v.toPrecision(k)).replace(/-/g, '−'); };
  const dfTxt = v => (fin(v) && Math.abs(v - Math.round(v)) < 1e-9 ? String(Math.round(v)) : sig(v, 3));
  const joinNames = (xs, tr) => (xs.length < 2 ? xs.join('') : xs.slice(0, -1).join(', ') + ' ' + tr('and') + ' ' + xs[xs.length - 1]);
  const cap1 = t => String(t).charAt(0).toUpperCase() + String(t).slice(1);
  /* the engine's refusals, under codes the adapter words (engine-adapter.js) */
  const REASONS = {
    regression: { fewer_than_3_pairs: 'model_too_few_rows', a_group_has_no_spread: 'model_no_spread' },
    partial_correlation: { too_few_rows: 'model_too_few_rows', covariates_collinear: 'model_collinear', x_explained_by_covariates: 'model_x_explained',
      y_explained_by_covariates: 'model_y_explained', repeated_subjects: 'model_rows_share_unit', lengths_differ: 'model_layout', not_numbers: 'model_layout', subject_bad: 'model_layout', z_bad: 'model_layout' },
    tweedie: { 'outcome-all-zero': 'model_all_zero', aliased: 'model_collinear', 'no-residual-df': 'model_too_few_rows', 'estimate-at-boundary': 'model_boundary',
      'not-converged': 'model_not_converged', 'no-valid-step': 'model_not_converged', 'units-repeated': 'model_rows_share_unit', input_refused: 'model_layout' },
  };
  /* the plan's significance level, for the hand-over: the Tweedie interval level is 1 - alpha */
  const buildOptions = p => { const a = p && p.plan && p.plan.answers; return { alpha: a && fin(a.alpha) && a.alpha > 0 && a.alpha < 0.5 ? a.alpha : 0.05 }; };
  /* the engine's caution when no column names the unit (partial.mjs notes, tweedie.mjs warnings); regression's engine has none */
  const assumedUnit = pr => !!pr && ((pr.notes || []).includes('rows_taken_as_independent_subjects') || (pr.warnings || []).includes('assumes_each_value_is_a_separate_unit'));
  /* the user's own word for a row (the plan's subject or organism); with none, plain "observation(s)", never a guess at subjects */
  const rowWords = (a, tr, PL) => (a && (a.subject || String(a.org || '').trim()) ? PL().subj(a) : { one: tr('observation'), many: tr('observations') });
  const pct = v => String(Number((v * 100).toPrecision(6)));
  const ciHead = (pr, tr) => tr('{l}% CI', { l: pct(pr && fin(pr.ciLevel) ? pr.ciLevel : 0.95) });
  /* how each predictor will be read: a slope (a column of numbers), or categories compared with the first in the engine's order (lm.mjs:
     strings by code unit, after the hand-over's spacing) */
  const normT = v => String(v).normalize('NFC').trim().replace(/\s+/g, ' ');
  const firstLevel = vs => [...new Set(vs.map(normT))].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  const slopeWord = (name, tr) => (unitIn(name) ? tr('{c}: a slope (per {u})', { c: bare(name), u: unitIn(name) }) : tr('{c}: a slope', { c: bare(name) }));
  const catWord = (name, k, first, tr) => tr('{c}: {k} categories, each compared with {a}', { c: bare(name), k, a: first });

  /* ---------------- the engine ---------------- */
  async function runs(A, id, input, options, unit, call) {
    const primary = Object.assign(await call(A, id, input, {}), { test: id }), q = primary.result, map = REASONS[id] || {};
    if (q && q.ok === false && map[q.reason]) primary.result = Object.assign({}, q, { reason: map[q.reason], engineReason: q.reason });
    return { primary, robustness: [], power: null, means: [] };
  }
  function fits(id, input) {
    if (id === 'regression') return Array.isArray(input) && input.length === 2 && input.every(g => rec(g) && Array.isArray(g.values)) ? null : 'test_not_in_adapter';
    if (id === 'partial_correlation') return rec(input) && Array.isArray(input.x) && Array.isArray(input.y) && Array.isArray(input.z) ? null : 'test_not_in_adapter';
    return rec(input) && rec(input.model) && rec(input.data) ? null : 'test_not_in_adapter';
  }
  /* what the adapter's result keeps: the line's two columns (the figure draws them), else the outcome as one set (the Result page counts it) */
  function input(b) {
    const q = b.input, d = (b.unit && b.unit.design) || {}, nm = d.outcome || '';
    if (b.id === 'regression') return { groups: q.map(g => ({ name: g.name, values: g.values.slice() })), missing: q.map(g => ({ name: g.name, count: 0 })) };
    const values = b.id === 'partial_correlation' ? q.y.slice() : q.data.y.slice();
    return { groups: [{ name: nm, values }], missing: [{ name: nm, count: 0 }] };
  }
  const plans = c => (c.factors === 'one' || !c.factors) && (!c.summary || c.summary === 'mean') && !c.slope && !c.start && !c.sexWithin && !c.log && !c.reps && !c.period && !c.mixed && !c.family;
  /* chosen from the list, never by the questions: the choice's own name passes plan.js's name check (as families/doe.js) */
  const named = (id, c) => [String((c && c.name) || '')];
  const nameOf = (id, tr) => (NAMES[id] ? tr(NAMES[id]) : '');
  const planWords = (id, o, tr) => nameOf(id, tr);
  const planCompares = () => ({ control: '', pairs: 1 });
  const planCount = (id, { alpha }, tr) => (id === 'tweedie' ? { level: tr('Significance level {a}, each term tested', { a: alpha }), comparisons: tr('The terms of the model') }
    : id === 'partial_correlation' ? { level: tr('Significance level {a}, one correlation', { a: alpha }), comparisons: tr('One correlation') }
      : { level: tr('Significance level {a}, one slope', { a: alpha }), comparisons: tr('One slope') });
  /* what the "You chose" page asks for itself: the columns and the power, and the outcome when the one chosen does not fit */
  const ASKS = ['model_outcome_missing', 'model_predictor_missing', 'model_one_predictor', 'model_covariates_missing', 'model_roles_repeat', 'model_too_many',
    'model_power_missing', 'model_power_bad', 'model_negative', 'model_one_level', 'model_too_many_levels'];
  const asks = code => ASKS.includes(code);
  const plannedAs = (an, pr) => !!pr && pr.ok === true && !!an && pr.analysis === an.id;

  /* ---------------- the datasheet ---------------- */
  const choiceOf = a => (a && a.flow && a.flow.choice) || {};
  /* the rows as the hand-over reads them (handover.js modelFamily), so the rows shown are the rows the test reads */
  function gather({ t, X, a, labels, picks, test }, { tr, PL, root: W }) {
    const id = test, cols = t.cols.map(c => ({ name: c.name, cells: c.cells.slice(0, t.rows) }));
    const w = W.TallyHandover.find({ cols, labels, options: {} });
    if (!w.ok) return { reason: tr('Mark a measurement column in the datasheet.') };
    const idc = w.id, hc = w.holder, c = Object.assign({}, picks || {}, choiceOf(a));
    const cell = (j, r) => { const v = String(t.cols[j].cells[r] == null ? '' : t.cols[j].cells[r]).trim(); return MISSING.test(v) ? '' : v; };
    const nm = j => String(t.cols[j].name == null ? '' : t.cols[j].name).trim();
    /* a column with no value (the datasheet's spare columns) is never offered */
    const filled = j => { for (let r = 0; r < t.rows; r++) if (cell(j, r)) return true; return false; };
    const cand = t.cols.map((_, j) => j).filter(j => j !== idc && j !== hc && nm(j) && filled(j));
    const at = n => cand.find(j => nm(j) === String(n == null ? '' : n).trim());
    /* an outcome stored by name that is now renamed or empty falls back to the measurement (as handover.js modelFamily) */
    const y0 = typeof c.modelOutcome === 'string' && c.modelOutcome.trim() ? at(c.modelOutcome) : undefined, y = y0 !== undefined ? y0 : w.measure;
    /* no other column to choose: never listed as a test that can run, so a sheet of one column keeps its plain page (tests/j6-110.test.mjs) */
    if (y === undefined || !cand.some(j => j !== y)) return { reason: tr('Mark a group column and a measurement column in the datasheet.') };
    const list = v => (Array.isArray(v) ? v.map(at).filter(j => j !== undefined) : []);
    const xs = list(c.modelPredictors), zs = id === 'partial_correlation' ? list(c.modelCovariates) : [], picked = xs.concat(zs);
    const left = new Map(), rows = [];
    for (const q of labels.sheet.left || []) { if (!left.has(q.row)) left.set(q.row, []); left.get(q.row).push(q); }
    const used = [y].concat(picked);
    /* a row's mark over the columns js (and the id column): the datasheet's own, else a row left out with a reason */
    const markOf = (js, r) => { const ks = js.concat(idc >= 0 ? [idc] : []), lab = (left.get(r) || []).find(q => q.col === undefined || q.col === null || ks.includes(q.col));
      const mk = ks.map(j => X.mark(t, r, j)).find(Boolean) || (lab ? { kind: 'out', text: lab.text || '' } : null); return mk && (mk.kind === 'out' || mk.kind === 'died') ? mk : null; };
    /* the rows the test reads with the columns js: every value there, the id too, and not left out (handover.js readRows) */
    const usedBy = (js, r) => js.every(j => cell(j, r)) && (idc < 0 || !!cell(idc, r)) && !markOf(js, r);
    for (let r = 0; r < t.rows; r++) {
      if (used.concat(idc >= 0 ? [idc] : []).every(j => !cell(j, r))) continue;
      const full = used.every(j => cell(j, r)) && (idc < 0 || !!cell(idc, r));
      rows.push({ row: r, id: idc >= 0 ? cell(idc, r) : String(r + 1), group: '', value: full ? used.map(j => cell(j, r)).join('\t') : '', holder: hc >= 0 ? cell(hc, r) : '',
        mark: markOf(used, r), at: used.map(j => cell(j, r)) });
    }
    /* each column read from the rows the test would read with it picked (the outcome, the columns picked and this one), so the page says the
       same as the run (handover.js modelFamily): numbers or not, its categories, any value below 0 */
    const columns = cand.map(j => { const js = used.includes(j) ? used : used.concat([j]), v = [];
      for (let r = 0; r < t.rows; r++) if (usedBy(js, r)) v.push(cell(j, r));
      const u = [...new Set(v.map(normT))]; return { name: nm(j), levels: u.length, numeric: v.length > 0 && v.every(x => NUMERIC.test(x)), negative: v.some(x => NUMERIC.test(x) && Number(x) < 0) }; });
    const head = X.header(t, y), s = rowWords(a, tr, PL);
    return { sheet: { cols, labels }, rows, order: [], measure: head[0], unit: head[3], unitShort: PL().unitShort(head[3]), groupCol: '', measureCol: t.cols[w.measure].name,
      decimals: R.places(X, t, y), others: [], holder: '', test: id, columns, outcome: nm(y), predictors: xs.map(nm), covariates: zs.map(nm),
      power: fin(c.modelPower) ? c.modelPower : null, unitCol: idc >= 0 ? nm(idc) : hc >= 0 ? nm(hc) : '', one: s.one, many: s.many };
  }

  /* ---------------- the "You chose" page ---------------- */
  /* the problems of what is picked, each tied to its field: [[field key ('' for the count), words]] */
  function problems(d, id, tr) {
    const out = [], col = n => d.columns.find(q => q.name === n) || {}, live = d.rows.filter(r => !r.mark && r.value !== '');
    const y = col(d.outcome);
    if (!y.numeric) out.push(['outcome', tr('{c} has values that are not numbers; the outcome must be numbers.', { c: d.outcome })]);
    else if (id === 'tweedie' && y.negative) out.push(['outcome', tr('{c} has values below 0; a Tweedie model needs amounts of 0 or above.', { c: d.outcome })]);
    for (const n of d.predictors.concat(d.covariates)) {
      if (n === d.outcome) out.push([n, tr('{c} is the outcome; choose another column.', { c: n })]);
      else if (id !== 'tweedie' && !col(n).numeric) out.push([n, tr('{c} has values that are not numbers.', { c: n })]);
      else if (id === 'tweedie' && !col(n).numeric && col(n).levels < 2) out.push([n, tr('{c} has one category; it needs at least 2.', { c: n })]);
      else if (id === 'tweedie' && !col(n).numeric && col(n).levels > 50) out.push([n, tr('{c} has {k} categories; a predictor takes at most 50.', { c: n, k: col(n).levels })]);
    }
    if (d.predictors.length + d.covariates.length > 20) out.push(['', tr('Choose at most {n} columns.', { n: 20 })]);
    if (id === 'tweedie' && d.power !== null && !(d.power > 1 && d.power < 2)) out.push(['power', tr('The variance power must be between 1 and 2.')]);
    if (!out.length && d.predictors.length && (id !== 'partial_correlation' || d.covariates.length)) {
      const k = d.covariates.length, need = id === 'regression' ? 3 : id === 'partial_correlation' ? k + 4 : 2 + d.predictors.length;
      if (live.length < need) out.push(['', tr('There are {n} complete rows, and this needs at least {m}.', { n: live.length, m: need })]);
    }
    return out;
  }
  /* each problem's check row has an id of its own words, so a new problem in an old row's place is announced (as families/pickedcols.js) */
  const rowId = (key, t) => { let h = 5381; for (const ch of key + '|' + t) h = ((h * 33) ^ ch.charCodeAt(0)) >>> 0; return 'md-chk-' + h.toString(36); };
  const FIELD_ROW = { outcome: 'md-chk-outcome', predictor: 'md-chk-predictor', covariates: 'md-chk-covariates', power: 'md-chk-power' };
  /* the model in words, once: its mean and variance (the Tweedie model) */
  const powerWords = (p, tr) => tr('Variance rises with the mean (power {p}), log link', { p: sig(p, 4) });
  function screen(d, an, { tr, el }) {
    const id = (an && an.id) || d.test, live = d.rows.filter(r => !r.mark && r.value !== ''), bad = problems(d, id, tr).map(([n, t]) => [n, t, rowId(n, t)]);
    const general = bad.find(b => !b[0]), errKey = key => { const b = bad.find(q => q[0] === key); return b ? b[2] : null; };
    const errOf = n => { const b = bad.find(q => q[0] === n); return b ? b[2] : null; };
    const one = id !== 'tweedie', ready = d.predictors.length > 0 && (id !== 'partial_correlation' || d.covariates.length > 0) && (id !== 'tweedie' || d.power !== null);
    const others = d.columns.filter(q => q.name !== d.outcome);
    /* each field tied to its check row: the row of its own problem, else the row that asks for it while it is empty */
    const want = (key, empty) => errKey(key) || (empty ? FIELD_ROW[key] : null);
    const sel = (label, field, value, opts, describe, onchange) => el('p', {}, el('label', { class: 'doeo' }, el('span', { text: label }), ' ',
      el('select', { 'aria-label': label, 'data-field': field, 'aria-invalid': describe ? 'true' : null, 'aria-describedby': describe, onchange },
        [el('option', { value: '', text: tr('Choose a column') })].concat(opts.map(q => el('option', { value: q.name, text: q.name, selected: value === q.name ? true : null }))))));
    const boxes = (legend, field, chosen, opts, describe, save) => el('fieldset', {}, el('legend', { text: legend }),
      opts.map(q => el('label', { class: 'doef' },
        el('input', { type: 'checkbox', 'data-field': field, 'data-col': q.name, checked: chosen.includes(q.name) ? true : null, 'aria-invalid': errOf(q.name) || describe ? 'true' : null, 'aria-describedby': errOf(q.name) || describe,
          onchange: e => { const fs = e.currentTarget.closest('fieldset'); save([...fs.querySelectorAll('input[data-field="' + field + '"]')].filter(x => x.checked).map(x => x.getAttribute('data-col'))); } }),
        ' ', el('span', { text: q.name }))));
    const more = save => el('div', { 'data-design': 'model' },
      sel(tr('Outcome'), 'modelOutcome', d.outcome, d.columns, errKey('outcome'), e => save({ modelOutcome: e.currentTarget.value || null })),
      one ? sel(tr('Predictor'), 'modelPredictors', d.predictors[0] || '', others, errOf(d.predictors[0]) || want('predictor', !d.predictors.length), e => save({ modelPredictors: e.currentTarget.value ? [e.currentTarget.value] : [] }))
        : boxes(tr('Predictors'), 'modelPredictors', d.predictors, others, !d.predictors.length ? FIELD_ROW.predictor : null, v => save({ modelPredictors: v })),
      id === 'partial_correlation' ? boxes(tr('Allow for'), 'modelCovariates', d.covariates, others.filter(q => !d.predictors.includes(q.name)), !d.covariates.length ? FIELD_ROW.covariates : null, v => save({ modelCovariates: v })) : null,
      id === 'tweedie' ? el('p', {}, el('label', { class: 'doeo' }, el('span', { text: tr('Variance power') }), ' ',
        el('input', { type: 'number', min: '1.01', max: '1.99', step: '0.05', inputmode: 'decimal', 'data-field': 'modelPower', 'aria-label': tr('Variance power'), value: d.power === null ? '' : String(d.power),
          'aria-invalid': want('power', d.power === null) ? 'true' : null, 'aria-describedby': want('power', d.power === null),
          onchange: e => { const v = e.currentTarget.value.trim(), n = Number(v); save({ modelPower: v === '' || !Number.isFinite(n) ? null : n }); } }))) : null);
    const heads = [tr('Outcome'), one ? tr('Predictor') : tr('Predictors')].concat(id === 'partial_correlation' ? [tr('Allowed for')] : [], [tr('Rows')]);
    const cells = [d.outcome, d.predictors.join(', ') || '–'].concat(id === 'partial_correlation' ? [d.covariates.join(', ') || '–'] : [], [String(live.length)]);
    /* what is still wanted, each a crossed row tied to its field; then the problems; then what the run will take as given */
    const wanted = [].concat(!d.predictors.length ? [[false, one ? tr('Predictor: not chosen') : tr('Predictors: none chosen'), FIELD_ROW.predictor]] : [],
      id === 'partial_correlation' && !d.covariates.length ? [[false, tr('Columns to allow for: none chosen'), FIELD_ROW.covariates]] : [],
      id === 'tweedie' && d.power === null ? [[false, tr('Variance power: not chosen'), FIELD_ROW.power]] : []);
    const unitRow = [true, d.unitCol ? tr('{c}: one row for each {one}', { one: d.one, c: bare(d.unitCol) }) : tr('Each row assumed to be a separate {one}', { one: d.one })];
    /* how each predictor will be read, before the run (ruling of 10 Dec 2026): a slope, or categories compared with the first */
    const reading = id === 'partial_correlation' ? [] : d.predictors.filter(n => !errOf(n)).map(n => {
      const i = d.predictors.indexOf(n), c = d.columns.find(q => q.name === n) || {};
      if (c.numeric || id === 'regression') return [true, slopeWord(n, tr)];
      const lv = firstLevel(live.map(r => (r.at || [])[1 + i]).filter(v => v !== undefined && v !== ''));
      return lv.length ? [true, catWord(n, lv.length, lv[0], tr)] : null;
    }).filter(Boolean);
    const form = id === 'tweedie' && d.power !== null && !errKey('power') ? [[true, powerWords(d.power, tr)]] : [];
    return { card: nameOf(id, tr), title: nameOf(id, tr), heads, cells, more, ready: ready && !general,
      checks: wanted.concat(bad.map(b => [false, b[1], b[2]]), reading, form, [unitRow]) };
  }

  /* ---------------- the facts of a result ---------------- */
  function read(p) {
    const Rs = p.result, D = Rs.data, H = (Rs.handover && Rs.handover.unit) || {};
    return facts({ measure: D.measure, unitShort: D.unitShort || '', decimals: D.decimals }, Rs.primary.result, Rs.primary.test, (Rs.planned && Rs.planned.alpha) || 0.05, H, D.groups || []);
  }
  function facts(D, pr, T, alpha, unit, groups) {
    const g = (unit && unit.design) || {}, yName = g.outcome || D.measure || '', xs = Array.isArray(g.predictors) ? g.predictors : [], zs = Array.isArray(g.covariates) ? g.covariates : [];
    const yu = unitIn(yName), xu = xs.length ? unitIn(xs[0]) : '';
    return { D, pr, T, alpha, unit: unit || {}, g, groups, y: bare(yName), yu, x: xs.length ? bare(xs[0]) : '', xu, xs, zs, kinds: Array.isArray(g.kinds) ? g.kinds : [],
      n: unit && fin(unit.n) ? unit.n : 0, rows: unit && fin(unit.rows) ? unit.rows : 0, left: unit && fin(unit.leftMissing) ? unit.leftMissing : 0 };
  }
  /* a name in running text: lower case as the registry writes it, but a column named by one capital letter (X, Y) keeps its own name */
  const low = s => (/^[A-Z]$/.test(String(s == null ? '' : s).trim()) ? String(s).trim() : R.lowName(s));
  const pOf = t => (t && fin(t.p) ? t : null);
  /* the slope's unit: "g per cm", or the outcome's alone, or none */
  const slopeUnit = (x, tr) => (x.yu && x.xu ? tr('{y} per {x}', { y: x.yu, x: x.xu }) : x.yu ? tr('{y} per unit of {x}', { y: x.yu, x: low(x.x) }) : '');
  const ciTxt = (ci, tr, k = 4) => (Array.isArray(ci) && fin(ci[0]) && fin(ci[1]) ? tr('{a} to {b}', { a: sig(ci[0], k), b: sig(ci[1], k) }) : '');
  const way = (est, p, alpha) => (fin(p) && p < alpha && fin(est) && est !== 0 ? (est > 0 ? 1 : -1) : 0);

  /* the Tweedie model's terms: each coefficient but the intercept, its name (a slope per unit of a column, or a category against the first), the ratio of
     means exp(b) and its interval */
  function termsOf(x, tr) {
    const pr = x.pr, out = [], assign = Array.isArray(pr.assign) ? pr.assign : [], lv = rec(pr.factors) ? pr.factors : {};
    (pr.terms || []).forEach((t, ti) => {
      const name = x.xs[ti] !== undefined ? x.xs[ti] : t.label, levels = Array.isArray(lv[t.label]) ? lv[t.label] : null;
      (t.columns || []).forEach((j, k) => {
        if (assign[j] !== ti) return;
        const b = pr.coefficients[j], ci = Array.isArray(pr.ci) ? pr.ci[j] : null;
        const label = levels ? tr('{c}: {a} against {b}', { c: bare(name), a: String(levels[k + 1]), b: String(levels[0]) }) : unitIn(name) ? tr('{c} (per {u})', { c: bare(name), u: unitIn(name) }) : tr('{c} (per 1)', { c: bare(name) });
        out.push({ j, label, b, se: pr.se[j], t: pr.statistic[j], p: pr.pValues[j], ratio: fin(b) ? Math.exp(b) : NaN, ci: ci ? [Math.exp(ci[0]), Math.exp(ci[1])] : null });
      });
    });
    return out;
  }

  /* ---------------- the words: a plain sentence, then the scientific one ---------------- */
  function wordsOf(x, tr, P) {
    const { pr, T } = x;
    if (T === 'regression') {
      const e = pr.effect, t = pr.test, w = way(e.estimate, t.p, x.alpha), v = { x: low(x.x), y: low(x.y), Y: cap1(low(x.y)), n: x.n };
      const plain = w > 0 ? tr('{Y} increased with {x}', v) : w < 0 ? tr('{Y} decreased with {x}', v) : tr('{Y} was not significantly associated with {x}', v);
      const u = slopeUnit(x, tr);
      return [R.sciLine(plain, tr('({slope} {b}{u}, 95% CI {ci}; t({df}) = {t}, {P}; R² = {r2})',
        { slope: tr('slope'), b: sig(e.estimate), u: u ? ' ' + u : '', ci: ciTxt(e.ci, tr), df: dfTxt(t.df), t: sig(t.value, 3), P: P(t.p, t.shown, t.belowFloor), r2: sig(pr.standardised.estimate, 3) }))];
    }
    if (T === 'partial_correlation') {
      const q = pr.partial, w = way(q.r, q.p, x.alpha), v = { x: low(x.x), y: low(x.y), z: joinNames(x.zs.map(n => low(bare(n))), tr) };
      const plain = w > 0 ? tr('With {z} allowed for, {x} and {y} were positively correlated', v) : w < 0 ? tr('With {z} allowed for, {x} and {y} were negatively correlated', v)
        : tr('With {z} allowed for, {x} and {y} were not significantly correlated', v);
      return [R.sciLine(plain, tr('(partial r = {r}, 95% CI {ci}; t({df}) = {t}, {P})', { r: sig(q.r, 3), ci: ciTxt(q.ci, tr, 3), df: dfTxt(q.df), t: sig(q.t, 3), P: P(q.p) }))];
    }
    const ts = termsOf(x, tr), hit = ts.filter(q => fin(q.p) && q.p < x.alpha);
    const v = { y: low(x.y), k: hit.length, m: ts.length, a: x.alpha, list: joinNames(hit.map(q => q.label), tr) };
    return [hit.length ? tr('In the Tweedie model of {y}, {k} of {m} terms differed significantly from a ratio of 1 (α = {a}): {list}.', v)
      : tr('In the Tweedie model of {y}, no term differed significantly from a ratio of 1 (α = {a}).', v)];
  }
  /* what the engine reports beside the result, each in one plain sentence, for the page and the Report */
  /* unitSaid: the page says the assumed unit elsewhere (the Report's Independence row), so not again here */
  function noteLines(x, tr, unitSaid) {
    const out = [], { pr, T } = x;
    /* no column names the unit: said for all three tests, once (regression's engine has no caution of its own) */
    if (!unitSaid && (assumedUnit(pr) || !(x.unit && x.unit.column))) out.push(tr('Each row was assumed to be a separate {one}: no column names the {many}.', { one: x.one || tr('unit'), many: x.many || tr('units') }));
    if (T === 'regression') {
      const sw = (pr.checks || []).find(c => c.method === 'shapiro_wilk');
      if (sw && sw.outcome === 'not_run') out.push(tr('Normality of the residuals was not judged: {n} rows are too few; at least {need} are needed.', { n: sw.n, need: sw.needs }));
      else if (sw && fin(sw.value)) out.push(tr(sw.outcome === 'no_departure' ? 'The residuals were consistent with a normal distribution (Shapiro-Wilk W = {w}, {P}).'
        : 'The residuals departed from a normal distribution (Shapiro-Wilk W = {w}, {P}).', { w: sig(sw.value, 3), P: R.P.eq(sw.p) }));
    }
    if (T === 'partial_correlation') {
      const s = pr.semipartial;
      if (s && !Array.isArray(s.ci)) out.push(s.ciReason === 'semipartial_interval_many_covariates' ? tr('The semi-partial correlation has no interval with more than 3 columns allowed for; its large-sample interval does not hold there.')
        : tr('The semi-partial correlation has no interval below 150 rows; its large-sample interval does not hold there.'));
      if ((pr.notes || []).includes('duplicate_rows')) out.push(tr('Some rows are exactly alike; if they are repeats of one {one}, they are not independent.', { one: x.one || tr('unit') }));
    }
    if (T === 'tweedie') {
      if (fin(pr.zeros)) out.push(tr('{z} of {n} values of {y} were 0.', { z: pr.zeros, n: pr.nUsed, y: low(x.y) }));
    }
    return out;
  }

  /* ---------------- the tables ---------------- */
  function tableOf(x, tr) {
    const { pr, T } = x, P = q => (fin(q.p) ? R.P.two(q.p, q.shown, q.belowFloor) : '');
    if (T === 'regression') {
      const u = slopeUnit(x, tr), e = pr.effect, i = pr.intercept, t = pr.test;
      return { head: [tr('Term'), tr('Estimate'), tr('95% CI'), 'P'],
        rows: [[x.yu ? tr('Intercept ({u})', { u: x.yu }) : tr('Intercept'), sig(i.estimate), ciTxt(i.ci, tr), P(i)], [u ? tr('Slope ({u})', { u }) : tr('Slope'), sig(e.estimate), ciTxt(e.ci, tr), P(t)]] };
    }
    if (T === 'partial_correlation') {
      const s = pr.semipartial, q = pr.partial;
      return { head: [tr('Correlation'), 'r', tr('95% CI')], rows: [[tr('Partial'), sig(q.r, 3), ciTxt(q.ci, tr, 3)], [tr('Semi-partial'), sig(s.r, 3), Array.isArray(s.ci) ? ciTxt(s.ci, tr, 3) : tr('not given')]] };
    }
    return { head: [tr('Term'), tr('Ratio of means'), ciHead(pr, tr), 't', 'P'], rows: termsOf(x, tr).map(q => [q.label, sig(q.ratio, 3), ciTxt(q.ci, tr, 3), sig(q.t, 3), P(q)]) };
  }
  /* the term and each interval kept on one line (class nw, result.css [data-design="model"]) */
  const tableEl = (el, t) => { const nw = t.head.map((h, i) => !i || / CI$/.test(h));
    return el('table', { class: 'rtab' }, el('thead', {}, el('tr', {}, t.head.map(h => el('th', { text: h })))), el('tbody', {}, t.rows.map(r => el('tr', {}, r.map((c, i) => el(i ? 'td' : 'th', { text: c, class: nw[i] ? 'nw' : null })))))); };

  /* ---------------- the figures ---------------- */
  const chartTheme = (kit, light) => { const C = kit.root.Charts, dark = !light && !!(kit.root.document && kit.root.document.documentElement.dataset.theme === 'dark'); return { C, th: C ? C.THEMES[dark ? 'dark' : 'light'] : null }; };
  const r1 = v => Math.round(v * 10) / 10;
  const axisTitle = (name, u) => bare(name) + (u ? ' (' + u + ')' : '');
  /* the line: every row as a dot, and the engine's least-squares line across the predictor's range */
  function lineOf(x, tr, C, th, w, h) {
    const g = x.groups; if (!Array.isArray(g) || g.length !== 2) return null;
    const pts = []; for (let i = 0; i < g[0].values.length; i++) if (fin(g[0].values[i]) && fin(g[1].values[i])) pts.push({ x: g[0].values[i], y: g[1].values[i] });
    if (pts.length < 2) return null;
    const r = C.scatter(pts, th, w, h, { xTitle: axisTitle(x.x, x.xu), yTitle: axisTitle(x.y, x.yu) }), xs = pts.map(q => q.x), lo = Math.min(...xs), hi = Math.max(...xs), b = x.pr.effect.estimate, a = x.pr.intercept.estimate;
    const line = `<line x1="${r1(r.x(lo))}" y1="${r1(r.y(a + b * lo))}" x2="${r1(r.x(hi))}" y2="${r1(r.y(a + b * hi))}" stroke="${th.ink}" stroke-width="2"/>`;
    return { svg: r.svg.replace(/<\/svg>$/, line + '</svg>'), caption: capOf(x, tr) };
  }
  /* the Tweedie model: each term's ratio of means with its interval, on a log scale, the dashed line at 1 (no effect) */
  function ratiosOf(x, tr, C, th, w, h) {
    const items = termsOf(x, tr).filter(q => fin(q.ratio) && q.ci && fin(q.ci[0]) && fin(q.ci[1]) && q.ci[0] > 0);
    if (!items.length) return null;
    const esc = C.esc, short = s => (s.length > 24 ? s.slice(0, 23) + '…' : s), names = items.map(q => short(q.label)), left = Math.min(180, 16 + 7 * Math.max(...names.map(n => n.length))), top = 12, bottom = 44, rowH = (h - top - bottom) / items.length;
    const ls = items.flatMap(q => [Math.log(q.ci[0]), Math.log(q.ci[1])]).concat([0]), lo = Math.min(...ls), hi = Math.max(...ls), sp = (hi - lo) * 0.06 || 0.1, x0 = left, x1 = w - 14;
    const X = v => x0 + (Math.log(v) - (lo - sp)) / ((hi + sp) - (lo - sp)) * (x1 - x0);
    const tk = C.ticks(Math.exp(lo - sp), Math.exp(hi + sp), 4).values.filter(v => v > 0);
    let s = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="${esc(tr('Ratio of means of each term'))}" font-family="${esc(th.font)}" font-size="12"><rect width="${w}" height="${h}" fill="${th.surface}"/>`;
    s += `<line x1="${r1(x0)}" x2="${r1(x1)}" y1="${r1(h - bottom)}" y2="${r1(h - bottom)}" stroke="${th.muted}"/>`;
    for (const v of tk) { const px = X(v); if (px < x0 - 0.5 || px > x1 + 0.5) continue; s += `<line x1="${r1(px)}" x2="${r1(px)}" y1="${r1(h - bottom)}" y2="${r1(h - bottom + 4)}" stroke="${th.muted}"/><text x="${r1(px)}" y="${r1(h - bottom + 17)}" text-anchor="middle" fill="${th.muted}" font-size="11">${esc(String(Number(v.toPrecision(3))))}</text>`; }
    s += `<line x1="${r1(X(1))}" x2="${r1(X(1))}" y1="${top}" y2="${r1(h - bottom)}" stroke="${th.muted}" stroke-dasharray="3 3"/>`;
    s += `<text x="${r1((x0 + x1) / 2)}" y="${r1(h - 6)}" text-anchor="middle" fill="${th.ink}" font-size="12">${esc(tr('Ratio of means (log scale)'))}</text>`;
    items.forEach((q, i) => { const cy = top + rowH * (i + 0.5);
      s += `<text x="${r1(x0 - 8)}" y="${r1(cy + 4)}" text-anchor="end" fill="${th.ink}" font-size="12">${esc(names[i])}</text>`;
      s += `<line x1="${r1(X(q.ci[0]))}" x2="${r1(X(q.ci[1]))}" y1="${r1(cy)}" y2="${r1(cy)}" stroke="${th.series[0]}" stroke-width="2"/><circle cx="${r1(X(q.ratio))}" cy="${r1(cy)}" r="4.5" fill="${th.series[0]}"/>`; });
    return { svg: s + '</svg>', caption: capOf(x, tr) };
  }
  function capOf(x, tr) {
    if (x.T === 'regression') return tr('{y} against {x}, with the least-squares line (n = {n} {many}).', { y: axisTitle(x.y, x.yu), x: low(axisTitle(x.x, x.xu)), n: x.n, many: x.many || tr('rows') });
    return tr('Ratio of the mean {y} for each term, with its {ci}; the dashed line marks a ratio of 1 (n = {n} {many}).', { y: low(x.y), ci: ciHead(x.pr, tr), n: x.n, many: x.many || tr('rows') });
  }
  function figureOf(x, tr, C, th, w, h) {
    if (x.T === 'partial_correlation') return null;   /* a scatter of the raw values would show the relation before the covariates were removed, not the result */
    if (!C) return { error: tr('The figure code is not in this page.') };
    return x.T === 'regression' ? lineOf(x, tr, C, th, w, h) : ratiosOf(x, tr, C, th, w, h);
  }
  function figure(x, kit) {
    const { el, tr } = kit, { C, th } = chartTheme(kit), r = figureOf(x, tr, C, th, 420, 300);
    if (!r) return null;
    if (r.error) return el('div', { class: 'rfig' }, el('p', { class: 'later-note', text: r.error }));
    return el('figure', { class: 'rfig' }, el('div', { class: 'svgbox', svg: r.svg }), el('figcaption', {}, el('b', { text: tr('Figure 1.') + ' ' }), r.caption), kit.editLink());
  }

  /* ---------------- the Result page ---------------- */
  function view(p, kit) {
    const { el, tr } = kit, x = read(p), s = kit.PL ? rowWords(p.plan.answers, tr, kit.PL) : { one: tr('unit'), many: tr('units') }; x.many = s.many; x.one = s.one;
    const ck = noteLines(x, tr), eqP = (q, sh, b) => R.P.eq(q, sh, b);
    return { words: wordsOf(x, tr, eqP).map(w => R.P.main(w)), table: el('div', { 'data-design': 'model' }, tableEl(el, tableOf(x, tr)), ck.length ? el('h3', { class: 'ckh', text: tr('Checks') }) : null, ck.length ? el('ul', { class: 'chk' }, ck.map(t => el('li', { text: t }))) : null), figure: figure(x, kit) };
  }
  /* the model in one line: the Test row of All the details and of the Report */
  function how(x, tr) {
    if (x.T === 'regression') return tr('Least-squares regression of {y} on {x}, a straight line; t test of slope 0, two-sided', { y: low(x.y), x: low(x.x) });
    if (x.T === 'partial_correlation') return tr('Partial and semi-partial correlation of {y} and {x}, allowing for {z}; t test, two-sided', { y: low(x.y), x: low(x.x), z: joinNames(x.zs.map(n => low(bare(n))), tr) });
    return tr('Tweedie model of {y} on {xs}: variance φμ^{p}, log link, dispersion φ from the Pearson chi-square; t tests on {df} residual df, two-sided',
      { y: low(x.y), xs: joinNames(readOf(x, tr), tr), p: sig(x.pr.power, 4), df: dfTxt(x.pr.dfResidual) });
  }
  /* each predictor of the Tweedie model with how it was read, from the engine's own levels: "temperature (a slope)", "site (categories, each
     compared with a)" */
  function readOf(x, tr, name = n => low(bare(n))) {
    const lv = rec(x.pr.factors) ? x.pr.factors : {};
    return x.xs.map((n, i) => { const L = lv['x' + (i + 1)];
      return Array.isArray(L) && L.length ? tr('{c} (categories, each compared with {a})', { c: name(n), a: String(L[0]) }) : tr('{c} (a slope)', { c: name(n) }); });
  }
  /* All the details: only what the Result page does not show (ruling of 10 Dec 2026, review fix 7): the model, the residual SD or the
     dispersion and deviance, the interval method, how each predictor was read, and the Tweedie coefficients on the log scale with their SEs */
  function details(p, kit) {
    const { el, tr, trn, kv } = kit, x = read(p), { pr, T } = x, rows = [[tr('Test'), how(x, tr)]];
    if (T === 'regression') {
      rows.push([tr('Residual SD'), sig(pr.residualSd) + (x.yu ? ' ' + x.yu : '')], [tr('Interval'), tr('Estimate ± t quantile × SE on the residual df')]);
      const sp = pr.sensitivity && pr.sensitivity.result;
      if (sp && sp.effect && fin(sp.effect.estimate)) rows.push([tr("Spearman's rho, planned second check"), `${sig(sp.effect.estimate, 3)}, ${R.P.eq(sp.test && sp.test.p)}`]);
    }
    if (T === 'partial_correlation') {
      const s = pr.semipartial;
      rows.push([tr('Partial r interval'), tr('Fisher z')], [tr('Semi-partial r interval'), Array.isArray(s.ci) ? tr('large-sample Wald (Aloe and Becker 2012)') : tr('not given')],
        [tr('R² with and without {x}', { x: low(x.x) }), `${sig(s.r2Full, 4)}, ${sig(s.r2Reduced, 4)}`]);
    }
    if (T === 'tweedie') {
      rows.push([tr('Dispersion φ'), sig(pr.dispersion, 4)], [tr('Deviance'), tr('{d} on {df} df; null {n}', { d: sig(pr.deviance, 5), df: dfTxt(pr.dfResidual), n: sig(pr.nullDeviance, 5) })],
        [tr('Interval'), tr('Wald, coefficient ± t quantile × SE on the residual df, then exponentiated')]);
    }
    rows.push([tr('Significance level'), String(x.alpha)]);
    const coef = T === 'tweedie' ? { head: [tr('Term'), tr('Coefficient (log scale)'), 'SE'], rows: termsOf(x, tr).map(q => [q.label, sig(q.b), sig(q.se)]) } : null;
    const col = x.unit.column ? bare(x.unit.column) : '';
    return { data: coef ? [el('div', { 'data-design': 'model' }, el('h3', { text: tr('Coefficients') }), tableEl(el, coef))] : [], test: [el('h3', { text: tr('Test') }), kv(rows)],
      analysed: trn(x.n, '1 row', '{n} rows'), ...(col ? { unit: col } : {}) };
  }

  /* ---------------- the report (families/registry.js reportDoc) ---------------- */
  const italicP = s => String(s).split(/(\bP)(?=[\s ][=<>])/).map((t, i) => (i % 2 ? { text: t, italic: true } : t)).filter(t => t !== '');
  function ofReport(c, kit) {
    const m = c.measures[0], r = kit.R(c, m), pr = r.primary.result, x = facts({ measure: m.name, unitShort: m.unit || '', decimals: m.decimals }, pr, c.test, c.alpha || 0.05, r.unit || {}, r.input.groups || []);
    x.many = c.many; x.one = c.one;
    /* the analysis ledger (handover.js, 16 Dec 2026): every row left out, by a mark as well as by a missing value, each once */
    const lg = c.data && c.data.ledgers ? c.data.ledgers[m.key] : null;
    if (lg && lg.consistent === true && lg.omitted && Number.isInteger(lg.omitted.total) && !lg.subunits) { x.left = lg.omitted.total; x.marked = lg.omitted.excluded || 0; }
    return x;
  }
  const METHOD = {
    regression: tr => tr('least-squares linear regression'),
    partial_correlation: tr => tr('partial and semi-partial correlation (Cohen, Cohen, West and Aiken 2003)'),
    tweedie: tr => tr('a Tweedie generalised linear model (Jørgensen 1987; Dunn and Smyth 2005)'),
  };
  const reportDoc = {
    unitWords(c, kit) { const u = c && c.plan && c.plan.unit; return u && u.one ? {} : { one: kit.tr('observation'), many: kit.tr('observations') }; },
    results(c, kit) {
      const { tr } = kit, x = ofReport(c, kit), t = tableOf(x, tr), P = (q, sh, b) => R.P.eq(q, sh, b);
      const body = wordsOf(x, tr, P).concat(noteLines(x, tr), x.left ? [x.marked ? tr('{k} rows were left out; each is listed with its reason.', { k: x.left }) : tr('{k} rows were left out because a value was missing.', { k: x.left })] : []).join(' ');
      return { tables: [{ columns: t.head, rows: t.rows }], paragraphs: [italicP(R.P.main(body)), tr('How the test was chosen, the checks and the methods are in the supplementary information.')], screenOnly: [1] };
    },
    methodsFirst(c, kit) {
      const { rich } = kit, x = ofReport(c, kit), v = { n: x.n, many: c.many, y: x.y, x: x.x, xs: x.T === 'tweedie' ? joinNames(readOf(x, kit.tr, bare), kit.tr) : joinNames(x.xs.map(bare), kit.tr), z: joinNames(x.zs.map(bare), kit.tr), p: sig(x.pr.power, 4) };
      if (x.T === 'regression') return rich('{y} and {x} were measured on each of {n} {many}; {y} was the outcome and {x} the predictor.', v);
      if (x.T === 'partial_correlation') return rich('{y}, {x} and {z} were measured on each of {n} {many}; {y} was the outcome and {x} the predictor, allowing for {z}.', v);
      return rich('{y} was modelled on {xs} in {n} {many} with a Tweedie model, variance power {p} chosen before the analysis, log link.', v);
    },
    usedSentence(c, kit) {
      const { tr } = kit, x = ofReport(c, kit);
      const v = { used: x.rows, all: x.rows + x.left };
      return !x.left ? tr('All {n} rows had every value and were used.', { n: x.rows }) : x.marked ? tr('{used} of {all} rows were used; the others are described in the supplementary information.', v) : tr('{used} of {all} rows had every value and were used; the others are described in the supplementary information.', v);
    },
    figure(c, kit) { const x = ofReport(c, kit); return x.T === 'partial_correlation' ? null : { label: kit.tr('Figure 1.'), caption: capOf(x, kit.tr) }; },
    unitSentence(c, kit) {
      const { tr } = kit, x = ofReport(c, kit);
      const v = { c: x.unit.column ? bare(x.unit.column) : '', n: x.n, many: x.many || tr('units') };
      return x.unit.column ? tr('Each row was one unit of analysis, named in {c} ({n} {many}).', v) : tr('Each row was assumed to be one unit of analysis ({n} {many}).', v);
    },
    groupsUnit(c, kit) { const x = ofReport(c, kit), tr = kit.tr, many = x.many || tr('units');
      return x.T === 'tweedie' ? tr('{k} predictors; {n} {many}, one row each.', { k: x.xs.length, n: x.n, many }) : x.T === 'partial_correlation' ? tr('1 predictor, {k} allowed for; {n} {many}, one row each.', { k: x.zs.length, n: x.n, many })
        : tr('1 predictor; {n} {many}, one row each.', { n: x.n, many }); },
    question(c, kit) {
      const { tr } = kit, x = ofReport(c, kit), v = { y: low(x.y), x: low(x.x), z: joinNames(x.zs.map(n => low(bare(n))), tr), xs: joinNames(x.xs.map(n => low(bare(n))), tr) };
      return x.T === 'regression' ? tr('How {y} changes along {x}', v) : x.T === 'partial_correlation' ? tr('How closely {y} and {x} go together once {z} are allowed for', v) : tr('How the mean {y} changes with {xs}', v);
    },
    methodName(c, kit) { return (METHOD[c.test] || (t => nameOf(c.test, t)))(kit.tr); },
    testRow(c, kit) { return how(ofReport(c, kit), kit.tr); },
    checkRows(c, kit) {
      /* the assumed unit is said in the Independence row, so not again in the notes */
      const { tr, row } = kit, x = ofReport(c, kit), notes = noteLines(x, tr, true);
      const ind = x.unit.column ? tr('Each row is one unit ({c}), and the units are taken as independent of each other', { c: bare(x.unit.column) })
        : tr('No column names the units: each row is assumed to be a separate unit, independent of the others');
      const shape = x.T === 'regression' ? tr('The P value and intervals assume a straight line, residuals that are roughly normal with similar spread along it, and {x} measured without error', { x: low(x.x) })
        : x.T === 'partial_correlation' ? tr('The P value and intervals assume straight-line relations, with residuals roughly normal')
          : tr('The model assumes the variance of {y} is φ times its mean to the power {p}, with the log of the mean a straight-line function of the predictors', { y: low(x.y), p: sig(x.pr.power, 4) });
      return [row(tr('Independence'), ind), row(tr('Shape of the data'), shape)].concat(notes.length ? [row(tr('Notes'), notes.join(' '))] : []);
    },
    effectRows(c, kit) {
      const { tr, row } = kit, x = ofReport(c, kit), pr = x.pr;
      if (x.T === 'regression') {
        const u = slopeUnit(x, tr);
        return [
          row(u ? tr('Slope ({u})', { u }) : tr('Slope'), tr('{b} (95% CI {ci})', { b: sig(pr.effect.estimate), ci: ciTxt(pr.effect.ci, tr) })),
          row(x.yu ? tr('Intercept ({u})', { u: x.yu }) : tr('Intercept'), tr('{a} (95% CI {ci})', { a: sig(pr.intercept.estimate), ci: ciTxt(pr.intercept.ci, tr) })),
          row(tr('R²'), sig(pr.standardised.estimate, 3)),
        ];
      }
      const withCi = g => (Array.isArray(g.ci) ? tr('{r} (95% CI {ci})', { r: sig(g.r, 3), ci: ciTxt(g.ci, tr, 3) }) : sig(g.r, 3));
      if (x.T === 'partial_correlation') return [row(tr('Partial r'), withCi(pr.partial)), row(tr('Semi-partial r'), withCi(pr.semipartial))];
      return termsOf(x, tr).map(q => row(q.label, tr('ratio {r} ({h} {ci})', { r: sig(q.ratio, 3), h: ciHead(pr, tr), ci: ciTxt(q.ci, tr, 3) })));
    },
    draw(inp, pageW, kit) {
      const { tr } = kit, m = inp.plan.measures[0], r = m && inp.results[m.key], pr = r && r.primary && r.primary.result;
      if (!pr || !pr.ok) return { ok: false, none: true, reason: tr('no figure is drawn for this test') };
      const x = facts({ measure: m.name, unitShort: m.unit || '', decimals: 2 }, pr, r.primary.test, 0.05, r.unit || {}, r.input.groups || []); x.many = inp.many;
      const { C, th } = chartTheme(kit, true), w = Math.min(pageW, 120), h = Math.round(w * 300 / 420 * 10) / 10, fg = C ? figureOf(x, tr, C, th, 420, 300) : null;
      if (!fg || fg.error) return { ok: false, none: true, reason: tr('no figure is drawn for this test') };
      return { ok: true, svg: fg.svg.replace('<svg ', `<svg width="${w}mm" height="${h}mm" `).replace(/ width="420" height="300"/, ''), page: { w, h } };
    },
  };

  R.register({ id: 'models', tests: TESTS, names: NAMES, fits, runs, buildOptions, view, details, input, plans, named, planWords, planCompares, planCount, plannedAs, asks, gather, screen, reportDoc, noteLines, listOnly: true, unitOfPlan: true, rowWords });
})(typeof window !== 'undefined' ? window : globalThis);
