// Mixtures, robust parameter design and optimal designs (job stats-g3-s3, 10 Dec 2026; rows 3.14 and 3.21 of docs/STATS-PROGRESS.md). One run is
// one unit; the columns are picked on the "You chose" page (screen more), kept on the plan's choice or the project's picks by name.
//   mixture_fit              Scheffe's canonical polynomial (linear, quadratic, special cubic or full cubic) in the proportions of 2 to 12
//                            components, by least squares with no intercept; ANOVA about the mean and lack of fit against pure error (Cornell
//                            2002, ch. 2 and 4). Engine door mixture_fit; the Cox response trace beside it (mixture_response_trace; Cornell
//                            2002, ch. 5). The figure: contours on the simplex for 3 components, else the response trace
//   robust_parameter_design  the main-effect models of each run's mean and of its log variance over the outer-array (or repeated) results,
//                            and Taguchi's signal-to-noise ratio on request (Montgomery, Design and Analysis of Experiments, ch. 12). Door
//                            robust_parameter_design
//   d_optimal_design         a design, not a test: from the candidate runs (every combination of each factor's settings, or the rows as
//                            given), the runs that make the chosen criterion best for the chosen model, by the modified Fedorov exchange
//                            (Cook and Nachtsheim 1980). D: door d_optimal_design; A, I and G: door optimal_design (Atkinson, Donev and Tobias 2007)
//   mixture_design           (job stats-g3-s4, rest of row 3.14) a design, not a test: the {q, m} simplex lattice (Scheffe 1958) or the simplex centroid
//                            design (Scheffe 1963) of 2 to 12 components, typed on the "You chose" page (no column read). Door mixture_design
//   extreme_vertices_design  a design: the vertices, face centroids and overall centroid of a mixture region with a lowest and highest proportion for
//                            each component (McLean and Anderson 1966; Piepel 1983), typed one line a component. Door extreme_vertices_design
//   mixture_process_design   a design: each blend of the component columns crossed with every combination of the settings listed in the process
//                            columns (Cornell 2002, ch. 7). Door mixture_process_design
//   mixture_process_fit      the Scheffe model of the blends crossed with the process variables: every mixture term times every process term, by least
//                            squares with no intercept (Cornell 2002, sec. 7.2). Door mixture_process_fit
//   dynamic_taguchi          a dynamic characteristic: each run's results at several signal levels give a slope and Taguchi's signal-to-noise ratio, and
//                            the response tables rank the factors (Taguchi, Chowdhury and Wu 2005, ch. 5). Door dynamic_taguchi
// The hand-over (handover.js mixFamily, freeRun) reads the sheet. Numbers come only from the engine; the page decodes the coded design back
// to the sheet's own settings and draws the engine's fitted polynomial. MIT License, Copyright (c) 2026 Daniel Brady.
(function (root) {
  'use strict';
  const R = root.TallyResultFamilies || (typeof module === 'object' && module.exports && typeof require === 'function' ? require('./registry.js') : null);
  if (!R) return;
  const V = { input: { kind: 'variables' }, extra: [], report: true };
  const IDS = ['mixture_fit', 'robust_parameter_design', 'd_optimal_design', 'mixture_design', 'extreme_vertices_design', 'mixture_process_design', 'mixture_process_fit', 'dynamic_taguchi'];
  /* a design makes a plan of runs and tests nothing; the typed ones read no column */
  const DESIGNS = ['d_optimal_design', 'mixture_design', 'extreme_vertices_design', 'mixture_process_design'], TYPED = ['mixture_design', 'extreme_vertices_design'];
  const isDesign = id => DESIGNS.includes(id), isMixFit = id => id === 'mixture_fit' || id === 'mixture_process_fit';
  const TESTS = Object.fromEntries(IDS.map(id => [id, V]));
  const NAMES = { mixture_fit: 'Mixture model', robust_parameter_design: 'Robust parameter design', d_optimal_design: 'Optimal design', mixture_design: 'Mixture design', extreme_vertices_design: 'Constrained mixture design',
    mixture_process_design: 'Mixture-process design', mixture_process_fit: 'Mixture-process model', dynamic_taguchi: 'Dynamic parameter design' };
  const NB = '\u00a0', NUMERIC = /^\s*[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?\s*$/;
  const fin = v => typeof v === 'number' && Number.isFinite(v);
  const rec = v => v !== null && typeof v === 'object' && !Array.isArray(v);
  const bare = s => String(s == null ? '' : s).replace(/\s*\([^)]*\)\s*$/, '').trim();
  /* four significant figures, a real minus sign */
  const sig = (v, k = 4) => { if (!fin(v)) return ''; if (v === 0) return '0'; const a = Math.abs(v); return (a >= 1e-4 && a < 1e15 ? String(Number(v.toPrecision(k))) : v.toPrecision(k)).replace('-', '−'); };
  const dfTxt = v => (fin(v) && Math.abs(v - Math.round(v)) < 1e-9 ? String(Math.round(v)) : sig(v, 3));
  const joinNames = (xs, tr) => (xs.length < 2 ? xs.join('') : xs.slice(0, -1).join(', ') + ' ' + tr('and') + ' ' + xs[xs.length - 1]);
  const MIX_MODELS = ['linear', 'quadratic', 'special_cubic', 'cubic'], OPT_MODELS = ['linear', 'interaction', 'quadratic'];
  const MODEL_WORDS = { linear: 'Linear', quadratic: 'Quadratic', special_cubic: 'Special cubic', cubic: 'Full cubic', interaction: 'Linear with two-factor interactions' };
  const modelName = (m, tr) => tr(MODEL_WORDS[m] || m);
  const lowFirst = s => String(s).charAt(0).toLowerCase() + String(s).slice(1);
  /* the engine's refusals, under codes the adapter words (engine-adapter.js) */
  const REASONS = { design_does_not_support_model: 'mix_layout', rows_not_proportions: 'mix_not_proportions', too_few_runs: 'mix_too_few_runs', no_residual_variation: 'mix_exact_fit',
    factors_confounded: 'rpd_confounded', candidates_do_not_support_model: 'opt_layout', no_nonsingular_design_found: 'opt_layout', too_much_work: 'opt_too_many_candidates',
    too_many_candidates: 'opt_too_many_candidates', input_refused: 'mix_layout', bad_input: 'mix_layout' };
  const OPT_REASONS = { too_few_runs: 'opt_too_few_runs', input_refused: 'opt_layout', bad_input: 'opt_layout' };
  /* the engine's refusals of the rest of row 3.14, by door */
  const MORE_REASONS = {
    mixture_design: { q_needed: 'mxd_components_bad', bad_q: 'mxd_components_bad', bad_degree: 'mxd_degree_bad', too_many_points: 'mxd_too_many', bad_names: 'mxd_names' },
    extreme_vertices_design: { upper_not_above_lower: 'xv_upper_not_above', bound_range_zero: 'xv_upper_not_above', lower_bounds_sum_to_one_or_more: 'xv_lower_sum', upper_bounds_sum_to_one_or_less: 'xv_upper_sum',
      too_many_points: 'xv_too_many', too_many_faces: 'xv_too_many', bad_bounds: 'xv_line_bad', bad_names: 'xv_names_repeat', bad_face_centroids: 'xv_faces_bad', bounds_needed: 'xv_bounds_missing' },
    mixture_process_design: { bad_levels: 'mxp_levels', levels_differ_only_by_rounding: 'mxp_levels', too_many_runs: 'mxp_too_many_runs', rows_not_proportions: 'mxp_not_proportions', values_not_numbers: 'mxp_process_not_numbers',
      bad_process: 'mxp_process_missing', process_missing: 'mxp_process_missing', too_few_components: 'mix_components_missing' },
    mixture_process_fit: { process_variable_constant: 'mxp_process_constant', y_constant: 'mxp_y_constant', too_few_runs: 'mix_too_few_runs', design_does_not_support_model: 'mxp_cannot_fit', no_residual_variation: 'mix_exact_fit',
      too_many_terms: 'mxp_too_many_terms', too_much_work: 'mxp_too_many_terms', rows_not_proportions: 'mix_not_proportions' },
    dynamic_taguchi: { factor_has_one_level: 'dyn_one_level', signal_needs_two_levels: 'dyn_signal_two', too_few_responses_per_run: 'dyn_too_few_responses', too_many_levels: 'dyn_too_many_levels' },
  };

  /* ---------------- the engine ---------------- */
  const call1 = async (call, A, door, input, options, as) => { const r = Object.assign(await call(A, door, input, options || {}), { test: as || door }); const q = r.result;
    const map = as === 'd_optimal_design' ? Object.assign({}, REASONS, OPT_REASONS) : MORE_REASONS[door] || REASONS;
    /* blends that cannot fit every term: the refusal names the model (fix round 1) */
    const own = door === 'mixture_fit' && q && q.reason === 'design_does_not_support_model' && MIX_MODELS.includes((options || {}).model) ? 'mix_cannot_fit_' + options.model : null;
    if (q && q.ok === false && (own || map[q.reason])) r.result = Object.assign({}, q, { reason: own || map[q.reason], engineReason: q.reason });
    return r; };
  async function runs(A, id, input, options, unit, call) {
    const o = options || {}, robustness = [];
    let primary;
    if (id === 'mixture_fit') {
      const model = MIX_MODELS.includes(o.model) ? o.model : 'quadratic', data = { x: input.x, y: input.y };
      primary = await call1(call, A, 'mixture_fit', data, { model });
      /* the Cox response trace from the mean of the distinct blends, along each component, within the proportions the runs used (Cornell 2002, ch. 5) */
      /* kept with the fit, not as an extra check: the trace is part of this analysis, not a second test of it */
      if (primary.result && primary.result.ok === true) { const t = await call1(call, A, 'mixture_response_trace', data, { model, direction: 'cox' }); primary.result = Object.assign({}, primary.result, { trace: t.result }); }
    } else if (id === 'robust_parameter_design') {
      primary = await call1(call, A, id, { factors: input.factors, y: input.y }, { snr: ['larger', 'smaller', 'nominal'].includes(o.snr) ? o.snr : 'none' });
    } else if (TYPED.includes(id)) {
      primary = await call1(call, A, id, input, {}, id);
    } else if (id === 'mixture_process_design') {
      primary = await call1(call, A, id, { mixture: input.mixture, process: input.process }, {}, id);
    } else if (id === 'mixture_process_fit') {
      primary = await call1(call, A, id, { x: input.x, z: input.z, y: input.y }, { mixtureModel: o.mixtureModel, processModel: o.processModel }, id);
    } else if (id === 'dynamic_taguchi') {
      primary = await call1(call, A, id, { factors: input.factors, signal: input.signal, y: input.y }, { model: o.model }, id);
    } else {
      /* D-optimal by its own door; A, I and G by optimal_design; seed 1 and 10 starts, so the same choices give the same design */
      const crit = ['A', 'I', 'G'].includes(input.criterion) ? input.criterion : 'D';
      const base = Object.assign(rec(input.candidates) ? { candidates: input.candidates } : { factors: input.factors }, { model: input.model, runs: input.runs, starts: 10, seed: 1 });
      primary = crit === 'D' ? await call1(call, A, 'd_optimal_design', base, {}, 'd_optimal_design') : await call1(call, A, 'optimal_design', Object.assign({ criterion: crit }, base), {}, 'd_optimal_design');
    }
    return { primary, robustness, power: null, means: [] };
  }
  function fits(id, input) {
    if (!rec(input)) return 'test_not_in_adapter';
    if (id === 'mixture_fit') return rec(input.x) && Array.isArray(input.y) ? null : 'test_not_in_adapter';
    if (id === 'mixture_process_fit') return rec(input.x) && rec(input.z) && Array.isArray(input.y) ? null : 'test_not_in_adapter';
    if (id === 'robust_parameter_design' || id === 'dynamic_taguchi') return rec(input.factors) && Array.isArray(input.y) ? null : 'test_not_in_adapter';
    if (id === 'mixture_design') return Number.isInteger(input.q) ? null : 'test_not_in_adapter';
    if (id === 'extreme_vertices_design') return Array.isArray(input.lower) && Array.isArray(input.upper) ? null : 'test_not_in_adapter';
    if (id === 'mixture_process_design') return rec(input.mixture) && rec(input.process) ? null : 'test_not_in_adapter';
    return rec(input.factors) || rec(input.candidates) ? null : 'test_not_in_adapter';
  }
  /* what the adapter's result keeps: the runs as one set of values (the Result page counts them); a design keeps no values */
  function input(b) {
    const q = b.input, id = b.id;
    if (isMixFit(id)) return { groups: [{ name: q.measure, values: q.y }], missing: [{ name: q.measure, count: 0 }] };
    const rs = id === 'robust_parameter_design' || id === 'dynamic_taguchi', nm = rs ? (q.responses || []).join(', ') : '';
    return { groups: [{ name: nm, values: rs ? q.y.map(r => r[0]) : [] }], missing: [{ name: nm, count: 0 }] };
  }
  const plans = c => (c.factors === 'one' || !c.factors) && (!c.summary || c.summary === 'mean') && !c.slope && !c.start && !c.sexWithin && !c.log && !c.reps && !c.period && !c.mixed && !c.family;
  /* chosen from the list, never by the questions (as families/doe.js) */
  const named = (id, c) => [String((c && c.name) || '')];
  const nameOf = (id, tr) => (NAMES[id] ? tr(NAMES[id]) : '');
  const planWords = (id, o, tr) => nameOf(id, tr);
  const planCompares = () => ({ control: '', pairs: 1 });
  const planCount = (id, { alpha }, tr) => (isDesign(id) ? { level: tr('A design of runs, no test'), comparisons: tr('The design') }
    : isMixFit(id) ? { level: tr('Significance level {a}, one model of the blends', { a: alpha }), comparisons: tr('The model') }
      : id === 'dynamic_taguchi' ? { level: tr('No significance test, the factors ranked by their effect'), comparisons: tr('The factors') }
        : { level: tr('Significance level {a}, each factor judged', { a: alpha }), comparisons: tr('The factors') });
  /* a refusal for what the "You chose" page asks: the page shows its form, with the problem beside the field */
  const ASKS = ['mix_components_missing', 'mix_columns_repeat', 'mix_too_many', 'mix_model_needs_three', 'mix_not_numbers', 'mix_negative', 'mix_not_proportions', 'mix_too_few_runs',
    'rpd_factors_missing', 'rpd_responses_missing', 'rpd_levels_not_numbers', 'rpd_too_few_runs',
    'opt_factors_missing', 'opt_levels_not_numbers', 'opt_one_level', 'opt_runs_bad', 'opt_too_few_runs', 'opt_too_many_candidates',
    'mxd_components_bad', 'mxd_degree_bad', 'mxd_too_many', 'xv_bounds_missing', 'xv_components_bad', 'xv_line_bad', 'xv_bounds_not_numbers', 'xv_bounds_not_proportions', 'xv_names_repeat', 'xv_faces_bad',
    'mxp_process_missing', 'mxp_process_not_numbers', 'mxpf_process_missing', 'mxpf_process_not_numbers', 'mxp_interaction_needs_two', 'dyn_signals_missing', 'dyn_signals_count', 'dyn_signals_not_numbers', 'dyn_too_few_runs'];
  const asks = code => ASKS.includes(code);
  const plannedAs = (an, pr) => !!pr && pr.ok === true && !!an && (pr.analysis === an.id || (an.id === 'd_optimal_design' && pr.analysis === 'optimal_design'));

  /* ---------------- the datasheet ---------------- */
  const choiceOf = a => (a && a.flow && a.flow.choice) || {};
  /* the rows as the hand-over reads them (handover.js mixFamily, freeRows), so the rows shown are the rows the test reads */
  function gather({ t, X, a, labels, picks, test }, { tr, PL, root: W }) {
    const id = test, cols = t.cols.map(c => ({ name: c.name, cells: c.cells.slice(0, t.rows) })), c = Object.assign({}, choiceOf(a), picks || {});
    /* a typed design reads no column: its numbers are the picks (job stats-g3-s4) */
    if (TYPED.includes(id)) return { sheet: { cols, labels }, rows: [], order: [], measure: '', unit: '', unitShort: '', groupCol: '', measureCol: '', decimals: 0, others: [], holder: '', factors: [], chosen: [], responses: [], process: [], runIds: false, picks: c, test: id };
    const w = W.TallyHandover.find({ cols, labels, options: {} }), needY = isMixFit(id);
    if (needY && !w.ok) return { reason: tr('Mark a measurement column in the datasheet.') };
    const y = needY ? w.measure : -1, idc = needY ? w.id : -1;
    const cell = (j, r) => String(t.cols[j].cells[r] == null ? '' : t.cols[j].cells[r]).trim(), nm = j => String(t.cols[j].name == null ? '' : t.cols[j].name).trim();
    const cand = t.cols.map((_, j) => j).filter(j => j !== y && j !== idc && nm(j));
    const of = list => (Array.isArray(list) ? list.map(n => cand.find(j => nm(j) === String(n).trim())).filter(j => j !== undefined) : []);
    const dyn = id === 'robust_parameter_design' || id === 'dynamic_taguchi', picked = of(c.designFactors), resp = dyn ? of(c.designResponses) : [], proc = id === 'mixture_process_design' || id === 'mixture_process_fit' ? of(c.designProcess) : [];
    const rowsMode = id === 'd_optimal_design' && c.designCandidates === 'rows', need = dyn || rowsMode;
    const read = needY ? [y, ...picked, ...proc] : picked.concat(resp, proc), left = labels.sheet.left || [], rows = [];
    for (let r = 0; r < t.rows; r++) {
      if ((read.length ? read : cand).concat(idc >= 0 ? [idc] : []).every(j => !cell(j, r))) continue;   /* nothing picked yet: every row with a value, so each column's settings can be listed */
      const lab = left.find(q => q.row === r && (q.col === undefined || q.col === null || (needY ? q.col === y || (idc >= 0 && q.col === idc) : read.includes(q.col))));
      const mk0 = (needY ? [y].concat(idc >= 0 ? [idc] : []) : read).map(j => X.mark(t, r, j)).find(Boolean), mk = mk0 || (lab ? { kind: 'out', text: lab.text || '' } : null);
      const full = needY ? !!cell(y, r) && picked.every(j => cell(j, r)) && proc.every(j => cell(j, r)) && (idc < 0 || !!cell(idc, r)) : !read.length ? false : need ? read.every(j => cell(j, r)) : read.some(j => cell(j, r));
      rows.push({ row: r, id: idc >= 0 ? cell(idc, r) : String(r + 1), group: '', value: full ? (needY ? cell(y, r) : '1') : '', holder: '', mark: mk && (mk.kind === 'out' || mk.kind === 'died') ? mk : null });
    }
    /* each column that may be picked: its settings among the rows read (the form checks them beside the field) */
    const live = needY ? rows.filter(q => !q.mark && q.value !== '') : rows.filter(q => !q.mark);
    const factors = cand.map(j => { const v = live.map(q => cell(j, q.row)).filter(Boolean), u = [...new Set(v)];
      return { name: nm(j), levels: u, numeric: u.length > 0 && u.every(x => NUMERIC.test(x)), values: v }; }).filter(f => f.levels.length);
    /* the blends of a mixture-process design: the rows whose every component cell is filled (the process columns list their settings in rows of their own) */
    const blendSums = id === 'mixture_process_design' && picked.length ? rows.filter(q => !q.mark && picked.every(j => cell(j, q.row))).map(q => ({ row: q.row, sum: picked.every(j => NUMERIC.test(cell(j, q.row))) ? picked.reduce((a, j) => a + Number(cell(j, q.row)), 0) : null })) : [];
    const head = needY ? X.header(t, y) : ['', '', '', ''];
    return { sheet: { cols, labels }, rows, order: [], measure: head[0], unit: head[3], unitShort: needY ? PL().unitShort(head[3]) : '', groupCol: '', measureCol: needY ? t.cols[y].name : '',
      decimals: needY ? R.places(X, t, y) : 0, others: [], holder: '', factors, chosen: picked.map(nm), responses: resp.map(nm), runIds: idc >= 0,
      process: proc.map(nm), blendSums, signals: String(c.designSignals || ''), dynModel: c.designDynModel, pmodel: c.designProcessModel, picks: c, test: id,
      model: c.designModel, snr: c.designSnr, candidates: rowsMode ? 'rows' : 'grid', criterion: ['A', 'I', 'G'].includes(c.designCriterion) ? c.designCriterion : 'D',
      runsAsked: c.designRuns === undefined || c.designRuns === null || c.designRuns === '' ? null : c.designRuns };
  }

  /* ---------------- the "You chose" page ---------------- */
  const choose2 = k => (k * (k - 1)) / 2, choose3 = k => (k * (k - 1) * (k - 2)) / 6;
  const mixTerms = (k, m) => k + (m === 'linear' ? 0 : choose2(k)) + (m === 'cubic' ? choose2(k) : 0) + (m === 'special_cubic' || m === 'cubic' ? choose3(k) : 0);
  const optTerms = (fs, m) => 1 + fs.length + (m === 'linear' ? 0 : choose2(fs.length)) + (m === 'quadratic' ? fs.filter(f => f.levels.length >= 3).length : 0);
  /* the scale of the rows, as the hand-over judges it (handover.js mixScale) */
  const mixScale = sums => root.TallyHandover.mixScale(sums);
  /* the problems of what is picked, each tied to its field: [[field key ('' for the count), words]]; none before anything is picked */
  function problems(d, id, tr) {
    const out = [], live = d.rows.filter(r => !r.mark && r.value !== ''), f = n => d.factors.find(q => q.name === n), k = d.chosen.length;
    if (id === 'mixture_fit' || id === 'mixture_process_fit') {
      const proc = id === 'mixture_process_fit', pz = d.process || [];
      if (!k) return out;
      const model = (proc ? MIX_MODELS.slice(0, 3) : MIX_MODELS).includes(d.model) ? d.model : 'quadratic', pint = d.pmodel === 'interaction';
      if (k < 2) out.push(['', tr('Choose at least 2 components.')]);
      if (k > 12) out.push(['', tr('Choose at most {n} components.', { n: 12 })]);
      if (k < 3 && (model === 'special_cubic' || model === 'cubic')) out.push(['model', tr('A cubic model needs at least 3 components.')]);
      for (const n of d.chosen) { const q = f(n); if (!q) continue;
        if (!q.numeric) out.push([n, tr('{f} has proportions that are not numbers.', { f: n })]);
        else if (q.levels.some(v => Number(v) < 0)) out.push([n, tr('{f} has a proportion below zero.', { f: n })]); }
      if (proc) {
        for (const n of pz) { const q = f(n); if (d.chosen.includes(n)) out.push([n, tr('{f} is chosen both as a component and as a process variable.', { f: n })]); else if (q && !q.numeric) out.push([n, tr('{f} has settings that are not numbers.', { f: n })]); }
        if (pz.length > 6) out.push(['', tr('Choose at most {n} process variables.', { n: 6 })]);
        if (pint && pz.length === 1) out.push(['pmodel', tr('Interactions need at least 2 process variables.')]);
      }
      if (!out.length && k >= 2 && (!proc || pz.length)) {
        const cs = d.chosen.map(f), sums = live.map((_, i) => cs.reduce((s, q) => s + Number(q.values[i]), 0));
        const sc = mixScale(sums), bad = sc.scale ? -1 : sc.bad, terms = mixTerms(k, model) * (proc ? 1 + pz.length + (pint ? choose2(pz.length) : 0) : 1);
        if (bad >= 0 && sc.mixed) out.push(['', tr('Some rows are percentages and others proportions (row {r} adds up to {s}); use one scale.', { r: live[bad].row + 1, s: sig(sums[bad], 6) })]);
        else if (bad >= 0) out.push(['', tr('Row {r}: the components add up to {s}, not to {t}.', { r: live[bad].row + 1, s: sig(sums[bad], 6), t: sc.target })]);
        else if (live.length <= terms) out.push(['', tr('This model needs at least {m} runs; there are {n}.', { m: terms + 1, n: live.length })]);
      }
      return out;
    }
    if (id === 'mixture_process_design') {
      const pz = d.process || [];
      if (!k && !pz.length) return out;
      if (k && k < 2) out.push(['', tr('Choose at least 2 components.')]);
      if (k > 12) out.push(['', tr('Choose at most {n} components.', { n: 12 })]);
      if (pz.length > 6) out.push(['', tr('Choose at most {n} process variables.', { n: 6 })]);
      for (const n of d.chosen) { const q = f(n); if (!q) continue;
        if (pz.includes(n)) out.push([n, tr('{f} is chosen both as a component and as a process variable.', { f: n })]);
        else if (!q.numeric) out.push([n, tr('{f} has proportions that are not numbers.', { f: n })]);
        else if (q.levels.some(v => Number(v) < 0)) out.push([n, tr('{f} has a proportion below zero.', { f: n })]); }
      let runs = d.blendSums.length || 1;
      for (const n of pz) { const q = f(n); if (!q || d.chosen.includes(n)) continue;
        if (!q.numeric) { out.push([n, tr('{f} has settings that are not numbers.', { f: n })]); continue; }
        const u = new Set(q.levels.map(Number)).size; runs *= u;
        if (u < 2) out.push([n, tr('{f} has one setting; each process variable needs at least 2.', { f: n })]);
        else if (u > 10) out.push([n, tr('{f} has {n} settings; at most {m} are taken.', { f: n, n: u, m: 10 })]); }
      if (!out.length && k >= 2) {
        const sums = d.blendSums.map(q => q.sum), sc = mixScale(sums), bad = sc.scale ? -1 : sc.bad;
        if (bad >= 0 && sc.mixed) out.push(['', tr('Some rows are percentages and others proportions (row {r} adds up to {s}); use one scale.', { r: d.blendSums[bad].row + 1, s: sig(sums[bad], 6) })]);
        else if (bad >= 0) out.push(['', tr('Row {r}: the components add up to {s}, not to {t}.', { r: d.blendSums[bad].row + 1, s: sig(sums[bad], 6), t: sc.target })]);
        else if (runs > 100000) out.push(['', tr('There would be {n} runs; choose fewer blends or settings, to 100,000 at most.', { n: runs })]);
      }
      return out;
    }
    if (id === 'dynamic_taguchi') {
      const rs = d.responses, sg = d.signals.split(/[\s,;]+/).filter(Boolean), complete = d.rows.filter(r => !r.mark && r.value !== '').length;
      if (!k && !rs.length) return out;
      if (rs.length === 1) out.push(['resp', tr('Choose at least 2 result columns.')]);
      for (const n of d.chosen) { if (rs.includes(n)) out.push([n, tr('{f} is chosen both as a factor and as a result.', { f: n })]);
        else if (f(n) && f(n).levels.length < 2) out.push([n, tr('{f} has one setting; each factor needs at least 2.', { f: n })]); }
      for (const n of rs) if (!d.chosen.includes(n) && f(n) && !f(n).numeric) out.push([n, tr('{f} has results that are not numbers.', { f: n })]);
      if (rs.length >= 2) {
        if (sg.length) { if (sg.some(v => !NUMERIC.test(v))) out.push(['signals', tr('The signal levels must be numbers.')]);
          else if (sg.length !== rs.length) out.push(['signals', tr('{n} signal levels are typed, and {m} result columns are chosen.', { n: sg.length, m: rs.length })]);
          else if (new Set(sg.map(Number)).size < 2) out.push(['signals', tr('The signal needs at least 2 different levels.')]); }
        else if (!rs.every(n => NUMERIC.test(bare(n)))) out.push(['signals', tr('Type the signal level of each result column, in the order of the columns.')]);
        if (d.dynModel === 'linear_equation' && rs.length < 3) out.push(['dynmodel', tr('The linear equation needs at least 3 result columns.')]);
      }
      if (!out.length && k && rs.length >= 2 && complete < 2) out.push(['', tr('At least 2 complete runs are needed; there are {n}.', { n: complete })]);
      return out;
    }
    if (id === 'robust_parameter_design') {
      const rs = d.responses;
      if (!k && !rs.length) return out;
      /* a part not yet picked is not crossed (Run test waits, screen ready); one result column of two is */
      if (rs.length === 1) out.push(['resp', tr('Choose at least 2 result columns.')]);
      for (const n of d.chosen) { if (rs.includes(n)) out.push([n, tr('{f} is chosen both as a factor and as a result.', { f: n })]);
        else if (f(n) && !f(n).numeric) out.push([n, tr('{f} has settings that are not numbers.', { f: n })]); }
      for (const n of rs) if (!d.chosen.includes(n) && f(n) && !f(n).numeric) out.push([n, tr('{f} has results that are not numbers.', { f: n })]);
      if (!out.length && k && rs.length >= 2 && live.length < k + 2) out.push(['', tr('{k} factors need at least {m} runs; there are {n}.', { k, m: k + 2, n: live.length })]);
      return out;
    }
    if (!k) return out;
    const model = OPT_MODELS.includes(d.model) ? d.model : 'quadratic', fs = d.chosen.map(f).filter(Boolean);
    if (k > 20) out.push(['', tr('Choose at most {n} factors.', { n: 20 })]);
    for (const q of fs) { if (!q.numeric) out.push([q.name, tr('{f} has settings that are not numbers.', { f: q.name })]);
      else if (q.levels.map(Number).filter((v, i, a) => a.indexOf(v) === i).length < 2) out.push([q.name, tr('{f} has one setting; each factor needs at least 2.', { f: q.name })]); }
    if (!out.length) {
      const size = d.candidates === 'rows' ? live.length : fs.reduce((a, q) => a * new Set(q.levels.map(Number)).size, 1), p = optTerms(fs.map(q => ({ levels: [...new Set(q.levels.map(Number))] })), model);
      if (size > 50000) out.push(['', tr('There are {n} candidate runs; choose fewer factors or settings, to 50,000 at most.', { n: size })]);
      const asked = d.runsAsked === null ? null : Number(d.runsAsked);
      if (asked !== null && !(Number.isInteger(asked) && asked >= 1 && asked <= 500)) out.push(['runs', tr('The number of runs must be a whole number from 1 to 500.')]);
      else if (asked !== null && asked < p) out.push(['runs', tr('This model has {p} terms, so the design needs at least {p} runs.', { p })]);
    }
    return out;
  }
  /* each problem's check row has an id of its own words (fix round 1: an id by position moved to another problem when one went away, so a new
     problem in an old row's place was not announced) */
  const rowId = (key, t) => { let h = 5381; for (const ch of key + '|' + t) h = ((h * 33) ^ ch.charCodeAt(0)) >>> 0; return 'mix-chk-' + h.toString(36); };
  /* a typed design: the hand-over's verdict on the numbers as typed, in its own words, tied to the field it is about */
  const TYPED_KEY = { mxd_components_bad: 'q', mxd_degree_bad: 'degree', xv_faces_bad: 'faces', xv_bounds_missing: null };
  function typedVerdict(d, id, kit) {
    let b = null;
    try { b = kit.root.TallyHandover.build({ cols: [], labels: { cols: [], sheet: {} }, chosen: Object.assign({ id, factors: 'one', k: 0 }, d.picks), options: {} }); } catch (e) { b = null; }
    return b;
  }
  const mixCount = (q, type, m, centroid) => (type === 'centroid' ? Math.pow(2, q) - 1 : (() => { let r = 1; for (let i = 1; i <= m; i++) r = r * (q + m - 1 - m + i) / i; return Math.round(r) + (centroid ? 1 : 0); })());
  function screen(d, an, kit) {
    const { tr, el } = kit;
    const id = an && an.id, typed = TYPED.includes(id), P = d.picks || {}, live = d.rows.filter(r => !r.mark && r.value !== '');
    const tb = typed ? typedVerdict(d, id, kit) : null, typedEmpty = (id === 'extreme_vertices_design' && !String(P.designBounds || '').trim()) || (id === 'mixture_design' && !String(P.designQ === undefined ? '' : P.designQ).trim());
    let bad = typed ? [] : problems(d, id, tr).map(([n, t]) => [n, t, rowId(n, t)]);
    if (typed && tb && !tb.ok && !typedEmpty) { const t = kit.root.TallyEngineAdapter ? kit.root.TallyEngineAdapter.stopWords(tb, tr, kit.PL().subj({})) : tr('This cannot be run yet.'); const key = tb.reason in TYPED_KEY ? TYPED_KEY[tb.reason] : id === 'extreme_vertices_design' ? 'bounds' : ''; bad = [[key || '', t, rowId(key || '', t)]]; }
    const general = bad.find(b => !b[0]), errOf = (n, set, key) => { const b = bad.find(q => q[0] === n) || (set.includes(n) ? bad.find(q => key && q[0] === key) || general : null); return b ? b[2] : null; };
    const errKey = key => { const b = bad.find(q => q[0] === key); return b ? b[2] : null; };
    const boxes = (field, set, legend, key) => el('fieldset', {}, el('legend', { text: legend }), d.factors.map(f => el('label', { class: 'doef' },
      el('input', { type: 'checkbox', 'data-field': field, 'data-col': f.name, checked: set.includes(f.name) ? true : null, 'aria-invalid': errOf(f.name, set, key) ? 'true' : null, 'aria-describedby': errOf(f.name, set, key),
        onchange: e => { const fs = e.currentTarget.closest('fieldset'); boxes.save({ [field]: [...fs.querySelectorAll(`input[data-field="${field}"]`)].filter(x => x.checked).map(x => x.getAttribute('data-col')) }); } }),
      ' ', el('span', { text: f.name }))));
    const select = (field, label, opts, now, key) => el('label', { class: 'doeo' }, el('span', { text: label }), ' ',
      el('select', { 'aria-label': label, 'data-field': field, 'aria-invalid': key && errKey(key) ? 'true' : null, 'aria-describedby': key ? errKey(key) : null, onchange: e => boxes.save({ [field]: e.currentTarget.value }) },
        opts.map(([v, t]) => el('option', { value: v, text: t, selected: v === now ? true : null }))));
    /* a short typed number or list, kept as the text typed (the hand-over judges it) */
    const typedIn = (field, label, now, key, { size = '8', ph = null } = {}) => el('label', { class: 'doeo' }, el('span', { text: label }), ' ',
      el('input', { type: 'text', size, maxlength: '200', inputmode: 'decimal', 'data-field': field, 'aria-label': label, value: now || '', placeholder: ph, 'aria-invalid': key && errKey(key) ? 'true' : null, 'aria-describedby': key ? errKey(key) : null,
        onchange: e => { const v = e.currentTarget.value.trim(); boxes.save({ [field]: v ? v.slice(0, 200) : null }); } }));
    const more = (save, hold) => {
      boxes.save = save;
      if (id === 'mixture_fit') return el('div', { 'data-design': 'mixture' }, boxes('designFactors', d.chosen, tr('Components')),
        select('designModel', tr('Model'), MIX_MODELS.map(m => [m, modelName(m, tr)]), MIX_MODELS.includes(d.model) ? d.model : 'quadratic', 'model'));
      if (id === 'mixture_process_fit') return el('div', { 'data-design': 'mixture' }, boxes('designFactors', d.chosen, tr('Components')), boxes('designProcess', d.process, tr('Process variables')),
        select('designModel', tr('Mixture model'), MIX_MODELS.slice(0, 3).map(m => [m, modelName(m, tr)]), MIX_MODELS.slice(0, 3).includes(d.model) ? d.model : 'quadratic', 'model'),
        select('designProcessModel', tr('Process model'), [['main', tr('Main effects')], ['interaction', tr('Main effects and interactions')]], d.pmodel === 'interaction' ? 'interaction' : 'main', 'pmodel'));
      if (id === 'mixture_process_design') return el('div', { 'data-design': 'mixture' }, boxes('designFactors', d.chosen, tr('Components')), boxes('designProcess', d.process, tr('Process variables')));
      if (id === 'dynamic_taguchi') return el('div', { 'data-design': 'robust' }, boxes('designFactors', d.chosen, tr('Factors')), boxes('designResponses', d.responses, tr('Results of each run'), 'resp'),
        typedIn('designSignals', tr('Signal level of each result column'), P.designSignals, 'signals', { size: '24', ph: tr('for example 1, 2, 3, 4') }),
        select('designDynModel', tr('Equation'), [['zero_point', tr('Zero point (result proportional to the signal)')], ['linear_equation', tr('Linear (a line that need not pass through zero)')]], d.dynModel === 'linear_equation' ? 'linear_equation' : 'zero_point', 'dynmodel'));
      if (id === 'mixture_design') {
        const type = P.designType === 'centroid' ? 'centroid' : 'lattice';
        return el('div', { 'data-design': 'mixture' }, typedIn('designQ', tr('Components'), P.designQ === undefined ? '' : P.designQ, 'q', { size: '4', ph: tr('2 to 12') }),
          select('designType', tr('Design'), [['lattice', tr('Simplex lattice')], ['centroid', tr('Simplex centroid')]], type),
          type === 'lattice' ? select('designDegree', tr('Degree'), [1, 2, 3, 4, 5, 6].map(v => [String(v), String(v)]), String(P.designDegree || '2'), 'degree') : null,
          type === 'lattice' ? select('designCentroid', tr('Add the overall centroid'), [['no', tr('No')], ['yes', tr('Yes')]], P.designCentroid === 'yes' ? 'yes' : 'no') : null);
      }
      if (id === 'extreme_vertices_design') return el('div', { 'data-design': 'mixture' },
        el('p', {}, el('label', { class: 'doeo' }, el('span', { text: tr('One line for each component: its name, lowest proportion and highest proportion') }), el('br'),
          el('textarea', { rows: '6', cols: '40', placeholder: tr('For example:') + '\nA, 0.1, 0.6\nB, 0.1, 0.5\nC, 0.1, 0.4', maxlength: '5000', 'data-field': 'designBounds', 'aria-label': tr('Bounds of each component'), text: P.designBounds || '',
            'aria-invalid': errKey('bounds') ? 'true' : null, 'aria-describedby': errKey('bounds'), onchange: e => { const v = e.currentTarget.value; boxes.save({ designBounds: v.trim() ? v.slice(0, 5000) : null }); } }))),
        typedIn('designFaces', tr('Face centroids to add (0 for none)'), P.designFaces === undefined ? '0' : P.designFaces, 'faces'),
        select('designCentroid', tr('Overall centroid'), [['yes', tr('Add')], ['no', tr('Leave out')]], P.designCentroid === 'no' ? 'no' : 'yes'));
      if (id === 'robust_parameter_design') return el('div', { 'data-design': 'robust' }, boxes('designFactors', d.chosen, tr('Control factors')),
        boxes('designResponses', d.responses, tr('Results of each run'), 'resp'),
        select('designSnr', tr('Signal-to-noise ratio'), [['none', tr('None')], ['larger', tr('Larger is better')], ['smaller', tr('Smaller is better')], ['nominal', tr('Nominal is best')]], ['larger', 'smaller', 'nominal'].includes(d.snr) ? d.snr : 'none'));
      const runsErr = errKey('runs');
      return el('div', { 'data-design': 'optimal' }, boxes('designFactors', d.chosen, tr('Factors')),
        select('designCandidates', tr('Candidate runs'), [['grid', tr('Every combination of the settings in each column')], ['rows', tr('Each row as given')]], d.candidates),
        select('designModel', tr('Model'), OPT_MODELS.map(m => [m, modelName(m, tr)]), OPT_MODELS.includes(d.model) ? d.model : 'quadratic'),
        select('designCriterion', tr('Criterion'), [['D', tr('D: most precise coefficients')], ['A', tr('A: smallest average variance of the coefficients')], ['I', tr('I: smallest average prediction variance')], ['G', tr('G: most precise worst prediction')]], d.criterion),
        el('label', { class: 'doeo' }, el('span', { text: tr('Runs') }), ' ', el('input', { type: 'number', min: '1', max: '500', step: '1', inputmode: 'numeric', 'data-field': 'designRuns', 'aria-label': tr('Runs'),
          value: d.runsAsked === null ? '' : String(d.runsAsked), placeholder: tr('automatic'), 'aria-invalid': runsErr ? 'true' : null, 'aria-describedby': runsErr,
          /* a run count that is not whole is rounded before it is kept (fix round 1) */
          onchange: e => { const v = e.currentTarget.value.trim(), n = Number(v); save({ designRuns: v === '' || !Number.isFinite(n) ? null : Math.round(n) }); } })));
    };
    const k = d.chosen.length, pk = (d.process || []).length;
    const heads = { mixture_fit: [tr('Measurement'), tr('Components'), tr('Runs')], robust_parameter_design: [tr('Factors'), tr('Results per run'), tr('Runs')], mixture_process_fit: [tr('Measurement'), tr('Components'), tr('Process variables'), tr('Runs')],
      mixture_process_design: [tr('Components'), tr('Process variables'), tr('Blends')], dynamic_taguchi: [tr('Factors'), tr('Results per run'), tr('Runs')], mixture_design: [tr('Components'), tr('Runs')],
      extreme_vertices_design: [tr('Components')] }[id] || [tr('Factors'), tr('Rows read')];
    const q0 = Number(String(P.designQ === undefined ? '' : P.designQ).trim() || NaN), type0 = P.designType === 'centroid' ? 'centroid' : 'lattice', m0 = Number(P.designDegree || 2);
    const xvLines = String(P.designBounds || '').split(/\r?\n/).filter(t => t.trim()).length;
    const cells = { mixture_fit: [d.measureCol, String(k), String(live.length)], robust_parameter_design: [String(k), String((d.responses || []).length), String(live.length)], mixture_process_fit: [d.measureCol, String(k), String(pk), String(live.length)],
      mixture_process_design: [String(k), String(pk), String(d.blendSums ? d.blendSums.length : 0)], dynamic_taguchi: [String(k), String((d.responses || []).length), String(live.length)],
      mixture_design: [Number.isInteger(q0) && q0 >= 2 && q0 <= 12 ? String(q0) : '–', Number.isInteger(q0) && q0 >= 2 && q0 <= 12 && (type0 === 'centroid' || (m0 >= 1 && m0 <= 6)) ? String(mixCount(q0, type0, m0, P.designCentroid === 'yes')) : '–'],
      extreme_vertices_design: [xvLines ? String(xvLines) : '–'] }[id] || [String(k), String(live.length)];
    const ids = live.map(r => r.id);
    const okLine = { mixture_fit: tr('Components: {f}', { f: d.chosen.join(', ') }), robust_parameter_design: tr('Factors: {f}; results: {r}', { f: d.chosen.join(', '), r: (d.responses || []).join(', ') }),
      mixture_process_fit: tr('Components: {f}; process variables: {p}', { f: d.chosen.join(', '), p: (d.process || []).join(', ') }), mixture_process_design: tr('Components: {f}; process variables: {p}', { f: d.chosen.join(', '), p: (d.process || []).join(', ') }),
      dynamic_taguchi: tr('Factors: {f}; results: {r}', { f: d.chosen.join(', '), r: (d.responses || []).join(', ') }),
      mixture_design: tr('{n} components', { n: cells[0] }), extreme_vertices_design: tr('{n} components', { n: xvLines }) }[id] || tr('Factors: {f}', { f: d.chosen.join(', ') });
    const READY = { mixture_fit: k >= 2, robust_parameter_design: k >= 1 && (d.responses || []).length >= 2, mixture_process_fit: k >= 2 && pk >= 1, mixture_process_design: k >= 2 && pk >= 1,
      dynamic_taguchi: k >= 1 && (d.responses || []).length >= 2, mixture_design: !typedEmpty, extreme_vertices_design: !typedEmpty }, ready = id in READY ? READY[id] : k >= 1;
    return { card: nameOf(id, tr), title: nameOf(id, tr), heads, cells, more, ready,
      checks: (ready && !bad.length ? [[true, okLine]] : bad.map(b => [false, b[1], b[2]]))
        .concat(d.runIds ? [[new Set(ids).size === ids.length, tr('One row per run')]] : [])
        .concat(isMixFit(id) ? [[live.length > 0 && live.every(r => NUMERIC.test(r.value)), tr('Numeric values')]] : []) };
  }

  /* ---------------- the facts of a result ---------------- */
  function read(p) {
    const Rs = p.result, D = Rs.data, H = (Rs.handover && Rs.handover.unit) || {};
    return facts(D, Rs.primary.result, Rs.primary.test, (Rs.planned && Rs.planned.alpha) || 0.05, H, Rs.robustness || []);
  }
  function facts(D, pr, T, alpha, unit, extra) {
    const g = (unit && unit.design) || {}, u = D.unitShort || '';
    const trace = pr && pr.trace;
    const comps = Array.isArray(g.components) ? g.components : [], coding = Array.isArray(g.coding) ? g.coding : [];
    const proc = Array.isArray(g.process) ? g.process : [];
    return { D, pr, T, alpha, unit: unit || {}, g, u, ut: u ? (u === '%' ? '%' : NB + u) : '', comps, coding, proc, names: (comps.length ? comps : coding.length ? coding : (Array.isArray(g.factors) ? g.factors : []).map(n => ({ name: n }))).map(c => bare(c.name)),
      trace: trace && trace.ok === true ? trace : null, n: unit && fin(unit.n) ? unit.n : 0, m: R.lowName(bare(D.measure || '')), left: unit && fin(unit.leftMissing) ? unit.leftMissing : 0 };
  }
  /* a term of the engine (x1, x1:x2, x1:x2:(x1-x2); A, (Intercept)) in the sheet's own names */
  function termName(x, t, tr) {
    if (t === '(Intercept)') return tr('Intercept');
    if (x.T === 'mixture_process_fit') {
      const [mx, pz] = String(t).split('*'), mixN = mx.split(':').map(c => x.names[Number(c.slice(1)) - 1] || c).join(' × ');
      return pz === undefined ? mixN : mixN + ' × ' + pz.split(':').map(c => bare((x.proc[Number(c.slice(1)) - 1] || {}).name || c)).join(' × ');
    }
    const one = s => { const m = /^\((x\d+)-(x\d+)\)$/.exec(s); if (m) return '(' + one(m[1]) + ' − ' + one(m[2]) + ')';
      const i = x.T === 'mixture_fit' ? Number(String(s).slice(1)) - 1 : x.coding.findIndex(c => c.letter === s); return x.names[i] || s; };
    const ps = String(t).split(':').map(one);
    return ps.length === 2 && ps[0] === ps[1] && !/^x\d+$/.test(String(t).split(':')[0]) ? ps[0] + '²' : ps.join(' × ');
  }
  const isLinear = t => /^x\d+$/.test(t);
  const coefs = x => (isMixFit(x.T) ? x.pr.coefficients || [] : []);
  const anovaRow = (x, s) => (Array.isArray(x.pr.anova) ? x.pr.anova.find(a => a.source === s) : null) || {};
  /* the design decoded to the sheet's settings: the coded value c is mid + half c, to 12 significant figures (no rounding noise) */
  const decode = (x, c, i) => { const q = x.coding[i]; return q ? Number((q.mid + q.half * c).toPrecision(12)) : c; };
  const designRows = x => (Array.isArray(x.pr.design) ? x.pr.design.map(r => r.map((c, i) => decode(x, c, i))) : []);
  /* the A value: trace((X'X)^-1) for every design (d_optimal_design gives it as aTrace; its aValue is scaled by n / p) */
  const aOf = pr => (pr.analysis === 'd_optimal_design' ? pr.aTrace : pr.aValue);
  /* the average prediction variance: over the box of the factors' ranges for a grid of settings, over the candidate runs for rows as given (engine iBasis) */
  const iName = (pr, tr) => (pr.iBasis === 'candidates' ? tr('prediction variance averaged over the candidate runs') : tr("average prediction variance over the factors' ranges"));
  const plainNum = v => String(v).replace('-', '−');
  /* a factor of the dynamic design: the engine names it by its letter, the sheet by its column */
  const factorName = (x, letter) => { const c = x.coding.find(q => q.letter === letter); return c ? c.name : letter; };

  /* what the engine reports beside the result: each caution in one plain sentence, for the page and the Report */
  function noteLines(x, tr) {
    const out = [], { pr, T } = x;
    if (T === 'mixture_fit') {
      if (x.g.percent) out.push(tr('The components were given as percentages and analysed as proportions of 1.'));
      out.push(tr('The coefficient of each component alone is its predicted {m} when it is the only component, so it is not tested against zero.', { m: x.m }));
      const never = x.comps.filter(c => fin(c.high) && c.high < 1 - 1e-9).map(c => bare(c.name));
      if (never.length) out.push(tr('No run used {list} alone, so the coefficients of the components alone are predictions beyond the blends tried.', { list: joinNames(never, tr) }));
      const l = anovaRow(x, 'lack_of_fit');
      if (fin(l.p) && l.p < x.alpha) out.push(tr('The lack of fit was significant ({pp}), so the model misses part of the pattern of the blends.', { pp: R.P.eq(l.p, '', false) }));
      else if (!fin(l.F)) out.push(tr('The lack of fit could not be tested: that needs repeated blends and more distinct blends than terms in the model.'));
    }
    if (T === 'mixture_process_fit') {
      if (x.g.percent) out.push(tr('The components were given as percentages and analysed as proportions of 1.'));
      out.push(tr('The coefficient of each component alone is its predicted {m} when it is the only component and every process variable is zero, so it is not tested against zero.', { m: x.m }));
      const away = x.proc.filter(c => fin(c.low) && (c.low > 0 || c.high < 0)).map(c => bare(c.name));
      if (away.length) out.push(tr('Zero is outside the settings run for {list}, so those coefficients describe settings beyond the runs.', { list: joinNames(away, tr) }));
      const l = anovaRow(x, 'lack_of_fit');
      if (fin(l.p) && l.p < x.alpha) out.push(tr('The lack of fit was significant ({pp}), so the model misses part of the pattern of the blends and settings.', { pp: R.P.eq(l.p, '', false) }));
      else if (!fin(l.F)) out.push(tr('The lack of fit could not be tested: that needs repeated runs and more distinct runs than terms in the model.'));
    }
    if (T === 'dynamic_taguchi') {
      const none = (pr.perRun || []).filter(q => q.sn === null).length;
      if (none) out.push(tr('{k} of the {n} runs have no signal-to-noise ratio, because their results fit the equation exactly or the slope is no larger than the error, so the response table of the slope is shown.', { k: none, n: pr.runs }));
    }
    if (T === 'extreme_vertices_design') {
      const lo = x.g.lower || [], hi = x.g.upper || [], tight = x.names.map((n, i) => [n, i]).filter(([n, i]) => fin(lo[i]) && (Math.abs(pr.impliedLower[i] - lo[i]) > 1e-9 || Math.abs(pr.impliedUpper[i] - hi[i]) > 1e-9));
      if (tight.length) out.push(tr('The bounds of {list} are tighter than typed, because the other components cannot reach their limits: {b}.', { list: joinNames(tight.map(q => q[0]), tr), b: tight.map(([n, i]) => n + ' ' + sig(pr.impliedLower[i]) + ' ' + tr('to') + ' ' + sig(pr.impliedUpper[i])).join(', ') }));
    }
    if (T === 'robust_parameter_design') {
      if (pr.lnVarianceModel === null) out.push(pr.lnVarianceReason === 'a_run_has_no_spread' ? tr('At least one run gave identical results every time, so the spread could not be modelled.')
        : tr('The model of the spread fits the runs exactly, so its effects could not be tested.'));
      if (pr.snrModel === null) out.push(pr.snrReason === 'a_response_is_zero' ? tr('A result of zero leaves the signal-to-noise ratio undefined, so it was not modelled.')
        : pr.snrReason === 'all_responses_zero' ? tr('A run gave zero every time, so the signal-to-noise ratio was not modelled.')
          : pr.snrReason === 'a_run_has_no_spread' ? tr('At least one run gave identical results every time, so the signal-to-noise ratio was not modelled.')
            : tr('The signal-to-noise ratio fits the runs exactly, so its effects could not be tested.'));
    }
    if (T === 'd_optimal_design') {
      if (pr.workCapReached === true) out.push(tr('The search stopped at its time limit, so a better design may exist. Fewer candidate runs or runs in the design make the search complete.'));
      const rows = designRows(x).map(r => r.join('|')), reps = rows.length - new Set(rows).size;
      if (reps > 0) out.push(tr('{k} of the runs repeat a setting already in the design; repeated runs measure the error directly.', { k: reps }));
    }
    return out;
  }

  /* ---------------- the words: a plain sentence, then the scientific one ---------------- */
  function wordsOf(x, tr, P) {
    const { pr, T, m } = x;
    if (T === 'mixture_fit') {
      const a = anovaRow(x, 'model'), r2 = sig(pr.rSquared, 3), mod = lowFirst(modelName(pr.model, tr));
      const lead = fin(a.p) && a.p < x.alpha ? tr('The blend of the components changed {m} significantly', { m }) : tr('{m} did not depend significantly on the blend of the components', { m: R.cap1(m) });
      const out = [R.sciLine(lead, tr('({mod} Scheffé model, F({d1}, {d2}) = {F}, {pp}; R² = {r2})', { mod, d1: dfTxt(a.df), d2: dfTxt(pr.anova.find(q => q.source === 'residual').df), F: sig(a.F, 3), pp: P(a.p), r2 }))];
      const blend = coefs(x).filter(c => !isLinear(c.name) && fin(c.p) && c.p < x.alpha);
      if (blend.length) out.push(blend.map(c => (c.estimate > 0 ? tr('{t} gave a higher {m} than the components alone predict (coefficient {b}{ut}, {pp}).', { t: termName(x, c.name, tr), m, b: sig(c.estimate), ut: x.ut, pp: P(c.p) })
        : tr('{t} gave a lower {m} than the components alone predict (coefficient {b}{ut}, {pp}).', { t: termName(x, c.name, tr), m, b: sig(c.estimate), ut: x.ut, pp: P(c.p) }))).join(' '));
      return out;
    }
    if (T === 'mixture_process_fit') {
      const a = anovaRow(x, 'model'), r2 = sig(pr.rSquared, 3), mod = lowFirst(modelName(pr.mixtureModel, tr));
      const lead = fin(a.p) && a.p < x.alpha ? tr('The blend and the process settings changed {m}', { m }) : tr('No effect of the blend or the process settings on {m} could be shown', { m });
      const out = [R.sciLine(lead, tr('{mod} Scheffé model crossed with {pm} process terms, F({d1}, {d2}) = {F}, {pp}; R² = {r2}', { mod: R.cap1(mod), pm: pr.processModel === 'interaction' ? tr('main-effect and interaction') : tr('main-effect'), d1: dfTxt(a.df), d2: dfTxt(pr.anova.find(q => q.source === 'residual').df), F: sig(a.F, 3), pp: P(a.p), r2 }))];
      const act = coefs(x).filter(c => /\*/.test(c.name) && fin(c.p) && c.p < x.alpha).slice(0, 4);
      if (act.length) out.push(act.map(c => (c.estimate > 0 ? tr('{t} raised {m} (coefficient {b}{ut}, {pp}).', { t: termName(x, c.name, tr), m, b: sig(c.estimate), ut: x.ut, pp: P(c.p) }) : tr('{t} lowered {m} (coefficient {b}{ut}, {pp}).', { t: termName(x, c.name, tr), m, b: sig(c.estimate), ut: x.ut, pp: P(c.p) }))).join(' '));
      return out;
    }
    if (T === 'mixture_design') {
      const v = { n: pr.runs, k: x.names.length, names: joinNames(x.names, tr), m: pr.degree };
      const lead = pr.design === 'centroid' ? tr('A simplex centroid design in {names} has {n} runs', v) : tr('A simplex lattice design of degree {m} in {names} has {n} runs', v);
      return [R.sciLine(lead, pr.design === 'centroid' ? tr('every blend of one component alone and of equal shares of 2 or more components, each blend adding up to 1') : tr('every blend whose proportions are multiples of 1/{m} adding up to 1', v))];
    }
    if (T === 'extreme_vertices_design') {
      const v = { n: pr.runs, k: x.names.length, names: joinNames(x.names, tr), vx: pr.vertices };
      return [R.sciLine(tr('The region of blends of {names} has {vx} vertices, and the design has {n} runs', v), tr('the vertices, with the centroid of every face asked for and the overall centroid, each blend adding up to 1'))];
    }
    if (T === 'mixture_process_design') {
      const v = { n: pr.runs, b: pr.blends, c: pr.processCombinations, names: joinNames(x.names, tr) };
      return [R.sciLine(tr('The design has {n} runs, made from {b} blends of {names} and {c} combinations of the process settings', v), tr('every blend is run at every combination of the settings'))];
    }
    if (T === 'dynamic_taguchi') {
      const top = (pr.responseTables.sn || pr.responseTables.beta).slice().sort((a, b) => a.rank - b.rank)[0], key = pr.responseTables.sn ? 'sn' : 'beta', what = key === 'sn' ? tr('signal-to-noise ratio') : tr('slope');
      const best = (pr.responseTables.sn || pr.responseTables.beta).slice().sort((a, b) => a.rank - b.rank).map(r => { const i = r.means.indexOf(Math.max(...r.means)); return bare(factorName(x, r.factor)) + ' = ' + String(r.levels[i]); });
      const unitW = key === 'sn' ? NB + 'dB' : '';
      return [R.sciLine(tr('{f} changed the {w} most, by {d}{u} between its settings', { f: bare(factorName(x, top.factor)), w: what, d: sig(top.delta, 3), u: unitW }),
        tr('{eq} equation, {r} results at {k} signal levels in each of {n} runs; the highest {w} is at {list}', { eq: pr.model === 'linear_equation' ? tr('linear') : tr('zero-point'), r: pr.responsesPerRun, k: pr.responsesPerRun, n: pr.runs, w: what, list: best.join(', ') }))];
    }
    if (T === 'robust_parameter_design') {
      const act = (model, M) => (M && Array.isArray(M.coefficients) ? M.coefficients.filter(c => c.name !== '(Intercept)' && fin(c.p) && c.p < x.alpha) : []);
      const am = act('mean', pr.meanModel), av = act('var', pr.lnVarianceModel), as = act('snr', pr.snrModel), nm = c => termName(x, c.name, tr);
      const parts = [am.length ? tr('{list} significantly changed the mean result', { list: joinNames(am.map(nm), tr) }) : tr('No factor had a significant effect on the mean result')];
      if (pr.lnVarianceModel) parts.push(av.length ? tr('{list} significantly changed its spread', { list: joinNames(av.map(nm), tr) }) : tr('no factor had a significant effect on its spread'));
      const sci = am.map(c => tr('{t} on the mean: {b}{ut} per unit, t({df}) = {tv}, {pp}', { t: nm(c), b: sig(c.estimate), ut: x.ut, df: dfTxt(pr.meanModel.df), tv: sig(c.t, 3), pp: P(c.p) }))
        .concat(av.map(c => tr('{t} on log variance: {b} per unit, t({df}) = {tv}, {pp}', { t: nm(c), b: sig(c.estimate), df: dfTxt(pr.lnVarianceModel.df), tv: sig(c.t, 3), pp: P(c.p) }))).join('; ');
      const out = [sci ? R.sciLine(parts.join('; '), `(${sci})`) : parts.join('; ') + '.'];
      if (pr.snrModel) out.push(as.length ? tr('{list} significantly changed the signal-to-noise ratio.', { list: joinNames(as.map(nm), tr) }) : tr('No factor had a significant effect on the signal-to-noise ratio.'));
      return out;
    }
    const v = { n: pr.runs, c: pr.candidates, mod: lowFirst(modelName(x.g.model || 'quadratic', tr)), k: x.names.length, names: joinNames(x.names, tr) };
    const lead = tr('{n} runs were chosen from {c} candidate runs for a {mod} model in {names}', v);
    const eff = tr('D-efficiency {d}%, G-efficiency {g}% (closer to 100% is better)', { d: sig(pr.dEfficiency, 4), g: sig(pr.gEfficiency, 4) });
    const vars = [tr('average variance of the coefficients {a}', { a: sig(aOf(pr), 4) })].concat(fin(pr.iValue) ? [iName(pr, tr) + ' ' + sig(pr.iValue, 4)] : []);
    return [R.sciLine(lead, eff + '; ' + tr('{list} (lower is better)', { list: vars.join(', ') }))];
  }

  /* ---------------- the tables ---------------- */
  function tableOf(x, tr) {
    const un = x.u ? ' (' + x.u + ')' : '';
    if (isMixFit(x.T)) {
      /* coefficient and SE to one number of decimals: enough for the smallest SE to 3 significant figures (fix round 1) */
      const ses = coefs(x).map(c => c.se).filter(v => fin(v) && v > 0), dp = ses.length ? Math.min(8, Math.max(0, 2 - Math.floor(Math.log10(Math.min(...ses))))) : 3;
      const fx = v => (fin(v) ? v.toFixed(dp).replace('-', '−') : '');
      return { head: [tr('Term'), tr('Coefficient{u}', { u: un }), tr('SE{u}', { u: un }), 't', 'P'],
      rows: coefs(x).map(c => [termName(x, c.name, tr), fx(c.estimate), fx(c.se)].concat(isLinear(c.name) ? ['', ''] : [sig(c.t, 3), fin(c.p) ? R.P.two(c.p, '', false) : ''])) }; }
    if (x.T === 'robust_parameter_design') {
      const { pr } = x, by = (M, n) => (M && Array.isArray(M.coefficients) ? M.coefficients.find(c => c.name === n) : null);
      /* the signal-to-noise model has a table of its own (snrTable), so this one fits its column at 1366 wide */
      const head = [tr('Factor'), tr('Effect on the mean per unit of the setting{u}', { u: un }), tr('P, mean')].concat(pr.lnVarianceModel ? [tr('Effect on log variance per unit of the setting'), tr('P, log variance')] : []);
      const rows = x.coding.map(c => { const a = by(pr.meanModel, c.letter), b = by(pr.lnVarianceModel, c.letter), pv = q => (q && fin(q.p) ? R.P.two(q.p, '', false) : '');
        return [bare(c.name), sig(a && a.estimate), pv(a)].concat(pr.lnVarianceModel ? [sig(b && b.estimate), pv(b)] : []); });
      return { head, rows };
    }
    if (DESIGN_TABLES.includes(x.T)) return blendTable(x, tr);
    if (x.T === 'dynamic_taguchi') return responseTable(x, tr);
    return { head: [tr('Run')].concat(x.coding.map(c => String(c.name))), rows: designRows(x).map((r, i) => [String(i + 1)].concat(r.map(plainNum))) };
  }
  /* the run tables of the mixture designs: the blends as proportions to 4 significant figures; copy holds them to 12, so a pasted run sums to 1 for the mixture model */
  const DESIGN_TABLES = ['mixture_design', 'extreme_vertices_design', 'mixture_process_design'], exact = v => String(Number(Number(v).toPrecision(12)));
  const POINT_WORDS = { vertex: 'Vertex', overall_centroid: 'Overall centroid' };
  const pointWord = (q, tr) => (q.type === 'face_centroid' ? (q.dimension === 1 ? tr('Edge centroid') : tr('Face centroid')) : tr(POINT_WORDS[q.type] || q.type));
  function runList(x) {   /* each run: { p: the blend's proportions, kind, z: process settings } */
    const { pr, T } = x;
    if (T === 'mixture_design') return pr.proportions.map(p => ({ p, kind: 'point' }));
    if (T === 'extreme_vertices_design') return pr.points.map(q => ({ p: q.proportions, kind: q.type, point: q }));
    const keys = x.names.map((_, i) => 'x' + (i + 1)), zk = x.proc.map((_, i) => 'z' + (i + 1));
    return Array.from({ length: pr.runs }, (_, r) => ({ p: keys.map(k => pr.mixture[k][r]), kind: 'point', z: zk.map(k => pr.process[k][r]) }));
  }
  function blendTable(x, tr) {
    const runs = runList(x), pt = x.T === 'extreme_vertices_design', head = [tr('Run')].concat(pt ? [tr('Point')] : [], x.names.map(n => String(n)), x.T === 'mixture_process_design' ? x.proc.map(c => String(c.name)) : []);
    const row = (q, i, f) => [String(i + 1)].concat(pt ? [pointWord(q.point, tr)] : [], q.p.map(f), q.z ? q.z.map(f === exact ? exact : v => sig(v, 6)) : []);
    return { head, rows: runs.map((q, i) => row(q, i, v => sig(v, 4))), copy: runs.map((q, i) => row(q, i, exact)), total: runs.length };
  }
  /* the response table of a dynamic design: the mean signal-to-noise ratio at each setting of each factor, the range and the rank of the factor named once */
  function responseTable(x, tr, want) {
    const T = x.pr.responseTables, key = want || (T.sn ? 'sn' : 'beta'), tab = T[key], by = tab.slice().sort((a, b) => a.rank - b.rank), rows = [];
    for (const r of by) r.levels.forEach((l, i) => rows.push([i ? '' : bare(factorName(x, r.factor)), String(l), sig(r.means[i], 4), i ? '' : sig(r.delta, 3), i ? '' : String(r.rank)]));
    const mean = { sn: tr('Mean S/N (dB)'), beta: tr('Mean slope'), sensitivity: tr('Mean sensitivity (dB)') }[key], range = key === 'beta' ? tr('Range') : tr('Range (dB)');
    return { head: [tr('Factor'), tr('Setting'), mean, range, tr('Rank')], rows, key };
  }
  /* each run's slope, error variance and signal-to-noise ratio (a dynamic design), for All the details */
  function dynRunTable(x, tr) {
    const pr = x.pr, sn = pr.perRun.some(q => q.sn !== null);
    return { head: [tr('Run'), tr('Slope')].concat(sn ? [tr('S/N (dB)'), tr('Sensitivity (dB)')] : [], [tr('Error variance')]),
      rows: pr.perRun.map((q, i) => [String(i + 1), sig(q.beta)].concat(sn ? [q.sn === null ? '' : sig(q.sn), q.sensitivity === null ? '' : sig(q.sensitivity)] : [], [sig(q.vE)])) };
  }
  /* the effects on the signal-to-noise ratio (robust parameter design, when asked for) */
  function snrTable(x, tr) {
    const M = x.pr.snrModel; if (!M) return null;
    return { head: [tr('Factor'), tr('Effect on S/N per unit of the setting (dB)'), tr('P, S/N')], rows: x.coding.map(c => { const q = M.coefficients.find(k => k.name === c.letter); return [bare(c.name), sig(q && q.estimate), q && fin(q.p) ? R.P.two(q.p, '', false) : '']; }) };
  }
  /* each run's mean, variance and signal-to-noise ratio (robust parameter design), for All the details */
  function perRunTable(x, tr) {
    const un = x.u ? ' (' + x.u + ')' : '', pr = x.pr, sn = Array.isArray(pr.perRun) && pr.perRun.some(q => q.snr !== undefined);
    return { head: [tr('Run'), tr('Mean{u}', { u: un }), tr('Variance')].concat(sn ? [tr('S/N (dB)')] : []),
      rows: (pr.perRun || []).map((q, i) => [String(i + 1), sig(q.mean), sig(q.variance)].concat(sn ? [sig(q.snr)] : [])) };
  }
  const tableEl = (el, t) => el('table', { class: 'rtab' }, el('thead', {}, el('tr', {}, t.head.map(h => el('th', { text: h })))), el('tbody', {}, t.rows.map(r => el('tr', {}, r.map((c, i) => el(i ? 'td' : 'th', { text: c }))))));

  /* ---------------- the figures ---------------- */
  const chartTheme = (kit, light) => { const C = kit.root.Charts, dark = !light && !!(kit.root.document && kit.root.document.documentElement.dataset.theme === 'dark'); return { C, th: C ? C.THEMES[dark ? 'dark' : 'light'] : null }; };
  const r1 = v => Math.round(v * 10) / 10;
  const short = (s, k) => (String(s).length > k ? String(s).slice(0, k - 1) + '…' : String(s));
  /* the engine's fitted Scheffe polynomial at a blend (drawing only): the sum of each coefficient times its term */
  function fitted(x) {
    const terms = coefs(x).map(c => ({ b: c.estimate, parts: String(c.name).split(':') }));
    const val = (s, pt) => { const m = /^\(x(\d+)-x(\d+)\)$/.exec(s); return m ? pt[Number(m[1]) - 1] - pt[Number(m[2]) - 1] : pt[Number(String(s).slice(1)) - 1]; };
    return pt => terms.reduce((a, t) => a + t.b * t.parts.reduce((p, s) => p * val(s, pt), 1), 0);
  }
  /* contours on the simplex of three components (Cornell 2002, ch. 2): corner x1 bottom left, x2 bottom right, x3 top; drawn only over the
     blends inside the range of proportions the runs used, so nothing is shown beyond the data */
  function simplexOf(x, tr, C, th, w, h) {
    if (x.comps.length !== 3 || !coefs(x).length) return null;
    const esc = C.esc, padX = 24, padT = 30, padB = 34, side = Math.min(w - 2 * padX, (h - padT - padB) / (Math.sqrt(3) / 2)), H3 = side * Math.sqrt(3) / 2;
    const ox = (w - side) / 2, oy = padT + H3, at = pt => [ox + side * (pt[1] + pt[2] / 2), oy - H3 * pt[2]];
    const F = fitted(x), G = 40, lo = x.comps.map(c => c.low - 1e-9), hi = x.comps.map(c => c.high + 1e-9), inside = pt => pt.every((v, i) => v >= lo[i] && v <= hi[i]);
    const node = (i, j) => [(G - i - j) / G, i / G, j / G];
    let s = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="${esc(tr('Contours on the simplex of three components'))}" font-family="${esc(th.font)}" font-size="12"><rect width="${w}" height="${h}" fill="${th.surface}"/>`;
    const A0 = at([1, 0, 0]), B0 = at([0, 1, 0]), C0 = at([0, 0, 1]);
    /* the region of the data, shaded faintly */
    const cells = [];
    for (let i = 0; i < G; i++) for (let j = 0; j < G - i; j++) { cells.push([node(i, j), node(i + 1, j), node(i, j + 1)]); if (i + j < G - 1) cells.push([node(i + 1, j), node(i + 1, j + 1), node(i, j + 1)]); }
    const live = cells.filter(c => c.every(inside)), vals = live.flatMap(c => c.map(F)), vlo = Math.min(...vals), vhi = Math.max(...vals);
    s += `<path d="${live.map(c => 'M' + c.map(pt => at(pt).map(r1).join(',')).join('L') + 'Z').join('')}" fill="${th.grid}" stroke="none"/>`;
    s += `<path class="tri" d="M${A0.map(r1).join(',')}L${B0.map(r1).join(',')}L${C0.map(r1).join(',')}Z" fill="none" stroke="${th.muted}" stroke-width="1.2"/>`;
    /* contour labels (fix round 1): each at the point of its line, nearest the line's middle, whose box stays 4 px inside the triangle and clear of
       every label already placed and of the runs' dots; a line with no such point is left unlabelled. Every label to the same decimals */
    const E3 = [[A0, B0], [B0, C0], [C0, A0]], cen = [(A0[0] + B0[0] + C0[0]) / 3, (A0[1] + B0[1] + C0[1]) / 3];
    const sd = (pt, [a, b]) => { const dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy), v = ((pt[0] - a[0]) * dy - (pt[1] - a[1]) * dx) / L, vc = ((cen[0] - a[0]) * dy - (cen[1] - a[1]) * dx) / L; return vc > 0 ? v : -v; };
    const dots = (x.g.points || []).filter(pt => Array.isArray(pt) && pt.length === 3).map(at).map(([px, py]) => ({ l: px - 4, r: px + 4, t: py - 4, b: py + 4 }));
    const placed = [], hit = (a, c) => a.l < c.r + 2 && c.l < a.r + 2 && a.t < c.b + 2 && c.t < a.b + 2;
    const levels = live.length && vhi > vlo ? C.ticks(vlo, vhi, 7).values.filter(z => z > vlo && z < vhi) : [];
    const ldp = levels.reduce((m, z) => Math.max(m, (String(Number(z.toPrecision(6))).split('.')[1] || '').length), 0);
    for (const z of levels) {
      const segs = [];
      for (const c of live) { const v = c.map(pt => F(pt) - z), pts = [];
        for (let e = 0; e < 3; e++) { const a = e, b = (e + 1) % 3; if ((v[a] < 0) !== (v[b] < 0)) { const t = v[a] / (v[a] - v[b]); pts.push(c[a].map((q, k) => q + t * (c[b][k] - q))); } }
        if (pts.length === 2) segs.push(pts); }
      if (!segs.length) continue;
      s += `<path d="${segs.map(([p, q]) => `M${at(p).map(r1).join(',')}L${at(q).map(r1).join(',')}`).join('')}" fill="none" stroke="${th.series[0]}" stroke-width="1.5"/>`;
      const word = z.toFixed(ldp).replace('-', '−'), bw = 6.6 * word.length + 4, half = segs.length / 2;
      const order = segs.map((_, i) => i).sort((a, b) => Math.abs(a - half) - Math.abs(b - half));
      for (const i of order) {
        const [p, q] = segs[i], mid = at(p.map((v, k) => (v + q[k]) / 2)), bx = { l: mid[0] - bw / 2, r: mid[0] + bw / 2, t: mid[1] - 7, b: mid[1] + 7 };
        const corners = [[bx.l, bx.t], [bx.r, bx.t], [bx.l, bx.b], [bx.r, bx.b]];
        if (!corners.every(c => E3.every(e => sd(c, e) >= 4)) || placed.some(c => hit(bx, c)) || dots.some(c => hit(bx, c))) continue;
        placed.push(bx);
        s += `<text class="clab" x="${r1(mid[0])}" y="${r1(mid[1] + 4)}" text-anchor="middle" fill="${th.ink}" font-size="11" stroke="${th.surface}" stroke-width="3" paint-order="stroke">${esc(word)}</text>`;
        break;
      }
    }
    for (const pt of x.g.points || []) if (Array.isArray(pt) && pt.length === 3) { const [px, py] = at(pt); s += `<circle cx="${r1(px)}" cy="${r1(py)}" r="3" fill="${th.muted}" stroke="${th.surface}" stroke-width="1"/>`; }
    /* each corner named once: the bottom two inside the edge of the figure, the top one above its corner */
    const nm = x.names.map(n => short(n, 28));
    s += `<text x="${r1(Math.max(2, A0[0] - 6))}" y="${r1(A0[1] + 20)}" text-anchor="start" fill="${th.ink}" font-size="12">${esc(nm[0])}</text>`;
    s += `<text x="${r1(Math.min(w - 2, B0[0] + 6))}" y="${r1(B0[1] + 20)}" text-anchor="end" fill="${th.ink}" font-size="12">${esc(nm[1])}</text>`;
    s += `<text x="${r1(C0[0])}" y="${r1(C0[1] - 10)}" text-anchor="middle" fill="${th.ink}" font-size="12">${esc(nm[2])}</text>`;
    return { svg: s + '</svg>', caption: capOf(x, tr) };
  }
  /* the Cox response trace (Cornell 2002, ch. 5): the predicted value along each component's direction from the reference blend, each line named at its end */
  function traceOf(x, tr, C, th, w, h) {
    const T = x.trace; if (!T) return null;
    const ok = T.traces.filter(q => Array.isArray(q.deviation) && Array.isArray(q.predicted));
    if (!ok.length) return null;
    const labels = ok.map(q => short(termName(x, q.component, tr), 18)), right = Math.min(150, 14 + 7 * Math.max(...labels.map(l => l.length)));
    const ys = ok.flatMap(q => q.predicted), y0 = Math.min(...ys), y1 = Math.max(...ys), pad = (y1 - y0) * 0.08 || 1;
    const r = C.curves(ok.map((q, i) => ({ pts: q.deviation.map((d, k) => [d, q.predicted[k]]), color: th.series[i % th.series.length] })), th, w, h,
      { xTitle: tr('Change in proportion from the reference blend'), yTitle: x.u ? tr('Predicted {m} ({u})', { m: x.m, u: x.u }) : tr('Predicted {m}', { m: x.m }), yDomain: [y0 - pad, y1 + pad], margin: { l: 64, r: right }, label: tr('Response trace') });
    let s = '';
    ok.forEach((q, i) => { const k = q.deviation.length - 1; s += `<text x="${r1(r.x(q.deviation[k]) + 5)}" y="${r1(r.y(q.predicted[k]) + 4)}" text-anchor="start" fill="${th.series[i % th.series.length]}" font-size="11">${C.esc(labels[i])}</text>`; });
    return { svg: r.svg.replace(/<\/svg>\s*$/, s + '</svg>'), caption: capOf(x, tr) };
  }
  /* the two models of a robust design side by side (each factor's coefficient and its 95% interval): the mean on the left, log variance on the right */
  function effectsOf(x, tr, C, th, w, h) {
    const { pr } = x, M = [[pr.meanModel, x.u ? tr('Effect on the mean ({u})', { u: x.u }) : tr('Effect on the mean')], [pr.lnVarianceModel, tr('Effect on log variance')]].filter(q => q[0] && Array.isArray(q[0].coefficients));
    if (!M.length || !x.coding.length) return null;
    const esc = C.esc, names = x.coding.map(c => short(bare(c.name), 18)), left = Math.min(140, 16 + 7 * Math.max(...names.map(n => n.length))), top = 14, bottom = 44, gap = 24;
    const pw = (w - left - 12 - gap * (M.length - 1)) / M.length, rowH = (h - top - bottom) / x.coding.length;
    let s = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="${esc(tr('Effects of the factors'))}" font-family="${esc(th.font)}" font-size="12"><rect width="${w}" height="${h}" fill="${th.surface}"/>`;
    names.forEach((n, i) => { s += `<text x="${r1(left - 8)}" y="${r1(top + rowH * (i + 0.5) + 4)}" text-anchor="end" fill="${th.ink}" font-size="12">${esc(n)}</text>`; });
    M.forEach(([mod, title], k) => {
      const x0 = left + k * (pw + gap), x1 = x0 + pw, cs = x.coding.map(c => mod.coefficients.find(q => q.name === c.letter)).map(q => q || null);
      const all = cs.flatMap(q => (q && Array.isArray(q.interval) ? q.interval : [])).concat([0]).filter(fin), lo = Math.min(...all), hi = Math.max(...all), sp = (hi - lo) * 0.06 || 1;
      const X = v => x0 + (v - (lo - sp)) / ((hi + sp) - (lo - sp)) * pw, tk = C.ticks(lo - sp, hi + sp, 4);
      s += `<line x1="${r1(X(0))}" x2="${r1(X(0))}" y1="${top}" y2="${r1(h - bottom)}" stroke="${th.muted}" stroke-dasharray="3 3"/>`;
      s += `<line x1="${r1(x0)}" x2="${r1(x1)}" y1="${r1(h - bottom)}" y2="${r1(h - bottom)}" stroke="${th.muted}"/>`;
      for (const v of tk.values) { const px = X(v); if (px < x0 - 0.5 || px > x1 + 0.5) continue; s += `<line x1="${r1(px)}" x2="${r1(px)}" y1="${r1(h - bottom)}" y2="${r1(h - bottom + 4)}" stroke="${th.muted}"/><text x="${r1(px)}" y="${r1(h - bottom + 17)}" text-anchor="middle" fill="${th.muted}" font-size="11">${esc(String(Number(v.toPrecision(4))).replace('-', '−'))}</text>`; }
      s += `<text x="${r1((x0 + x1) / 2)}" y="${r1(h - 6)}" text-anchor="middle" fill="${th.ink}" font-size="12">${esc(title)}</text>`;
      cs.forEach((q, i) => { if (!q || !fin(q.estimate)) return; const cy = top + rowH * (i + 0.5);
        if (Array.isArray(q.interval) && q.interval.every(fin)) s += `<line x1="${r1(X(q.interval[0]))}" x2="${r1(X(q.interval[1]))}" y1="${r1(cy)}" y2="${r1(cy)}" stroke="${th.ink}" stroke-width="1.5"/>`;
        s += `<circle cx="${r1(X(q.estimate))}" cy="${r1(cy)}" r="4" fill="${th.series[k]}"/>`; });
    });
    return { svg: s + '</svg>', caption: capOf(x, tr) };
  }
  /* the design's runs over its first two factors (one factor: the runs at each setting); in a grid, the settings not chosen as open circles */
  function designOf(x, tr, C, th, w, h) {
    const rows = designRows(x); if (!rows.length) return null;
    const esc = C.esc, k = x.coding.length, key = r => (k === 1 ? String(r[0]) : r[0] + '|' + r[1]), count = new Map();
    for (const r of rows) count.set(key(r), (count.get(key(r)) || 0) + 1);
    const a = x.coding[0], b = k > 1 ? x.coding[1] : null, pad = q => (q.high - q.low) * 0.08 || 1;
    if (!b) {
      const pts = [...count].map(([v, n]) => ({ x: Number(v), y: n, tip: a.name + ' ' + v + ': ' + n }));
      const r = C.scatter(pts, th, w, h, { xDomain: [a.low - pad(a), a.high + pad(a)], yDomain: [0, Math.max(...pts.map(p => p.y)) + 1], xTitle: String(a.name), yTitle: tr('Runs'), margin: { l: 60 } });
      return { svg: r.svg, caption: capOf(x, tr) };
    }
    const r = C.scatter([], th, w, h, { xDomain: [a.low - pad(a), a.high + pad(a)], yDomain: [b.low - pad(b), b.high + pad(b)], xTitle: String(a.name), yTitle: String(b.name), margin: { l: 64 } });
    let s = '';
    if (x.g.candidates !== 'rows' && Array.isArray(a.values) && Array.isArray(b.values) && a.values.length * b.values.length <= 2500) {
      const seen = new Set(rows.map(key));
      for (const u of a.values) for (const v of b.values) if (!seen.has(u + '|' + v)) s += `<circle cx="${r1(r.x(u))}" cy="${r1(r.y(v))}" r="3.5" fill="none" stroke="${th.muted}" stroke-width="1"/>`;
    }
    for (const [kk, n] of count) { const [u, v] = kk.split('|').map(Number), px = r.x(u), py = r.y(v);
      s += `<circle cx="${r1(px)}" cy="${r1(py)}" r="5" fill="${th.series[0]}" stroke="${th.surface}" stroke-width="1"/>`;
      if (n > 1) s += `<text x="${r1(px + 8)}" y="${r1(py - 6)}" fill="${th.ink}" font-size="11">${esc('×' + n)}</text>`; }
    return { svg: r.svg.replace(/<\/svg>\s*$/, s + '</svg>'), caption: capOf(x, tr) };
  }
  /* ---- the figures of the rest of row 3.14 (job stats-g3-s4): every plotted mark carries its values (data-p, data-term, data-factor), so a test can hold them to the table ---- */
  const svgOpen = (C, th, w, h, label) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="${C.esc(label)}" font-family="${C.esc(th.font)}" font-size="12"><rect width="${w}" height="${h}" fill="${th.surface}"/>`;
  /* the runs of a mixture design: on the triangle for three components, else over the first two components (the others not shown) */
  function blendOf(x, tr, C, th, w, h) {
    const runs = runList(x), q = x.names.length, esc = C.esc, nm = x.names.map(n => short(n, 28)), seen = new Set(), pts = [];
    for (const r of runs) { const k = r.p.map(exact).join('|'); if (seen.has(k)) continue; seen.add(k); pts.push(r); }
    const dot = (r, px, py) => { const open = r.kind === 'face_centroid', ctr = r.kind === 'overall_centroid', col = ctr ? th.series[1 % th.series.length] : th.series[0];
      return `<circle class="run" data-p="${esc(r.p.map(exact).join('|'))}" cx="${r1(px)}" cy="${r1(py)}" r="${ctr ? 5 : 4.5}" fill="${open ? th.surface : col}" stroke="${open ? col : th.surface}" stroke-width="${open ? 1.6 : 1}"/>`; };
    if (q === 3) {
      const padX = 24, padT = 30, padB = 34, side = Math.min(w - 2 * padX, (h - padT - padB) / (Math.sqrt(3) / 2)), H3 = side * Math.sqrt(3) / 2, ox = (w - side) / 2, oy = padT + H3, at = p => [ox + side * (p[1] + p[2] / 2), oy - H3 * p[2]];
      const A0 = at([1, 0, 0]), B0 = at([0, 1, 0]), C0 = at([0, 0, 1]);
      let s = svgOpen(C, th, w, h, tr('The runs of the design on the triangle of three components'));
      if (x.T === 'extreme_vertices_design') {   /* the region: the vertices in order round their centre */
        const v = runs.filter(r => r.kind === 'vertex').map(r => ({ r, a: at(r.p) })), cx = v.reduce((a, q) => a + q.a[0], 0) / v.length, cy = v.reduce((a, q) => a + q.a[1], 0) / v.length;
        v.sort((a, b) => Math.atan2(a.a[1] - cy, a.a[0] - cx) - Math.atan2(b.a[1] - cy, b.a[0] - cx));
        if (v.length >= 3) s += `<path class="region" d="M${v.map(q => q.a.map(r1).join(',')).join('L')}Z" fill="${th.grid}" stroke="${th.series[0]}" stroke-width="1"/>`;
      }
      s += `<path class="tri" d="M${A0.map(r1).join(',')}L${B0.map(r1).join(',')}L${C0.map(r1).join(',')}Z" fill="none" stroke="${th.muted}" stroke-width="1.2"/>`;
      for (const r of pts) { const [px, py] = at(r.p); s += dot(r, px, py); }
      s += `<text x="${r1(Math.max(2, A0[0] - 6))}" y="${r1(A0[1] + 20)}" text-anchor="start" fill="${th.ink}" font-size="12">${esc(nm[0])}</text>`;
      s += `<text x="${r1(Math.min(w - 2, B0[0] + 6))}" y="${r1(B0[1] + 20)}" text-anchor="end" fill="${th.ink}" font-size="12">${esc(nm[1])}</text>`;
      s += `<text x="${r1(C0[0])}" y="${r1(C0[1] - 10)}" text-anchor="middle" fill="${th.ink}" font-size="12">${esc(nm[2])}</text>`;
      return { svg: s + '</svg>' };
    }
    const lo = i => Math.min(...pts.map(r => r.p[i])), hi = i => Math.max(...pts.map(r => r.p[i])), pad = i => (hi(i) - lo(i)) * 0.08 || 0.05;
    const r = C.scatter([], th, w, h, { xDomain: [lo(0) - pad(0), hi(0) + pad(0)], yDomain: [lo(1) - pad(1), hi(1) + pad(1)], xTitle: nm[0], yTitle: nm[1], margin: { l: 64 } });
    let s = '';
    for (const p of pts) s += dot(p, r.x(p.p[0]), r.y(p.p[1]));
    return { svg: r.svg.replace(/<\/svg>\s*$/, s + '</svg>') };
  }
  /* the terms of a mixture-process model with their 95% intervals: all of them, or the ones with a process variable when there are more than 24 */
  function termsOf(x) {
    const all = coefs(x).filter(c => fin(c.estimate)), fewer = all.length > 24 ? all.filter(c => /\*/.test(c.name)) : all;
    return { shown: fewer.slice(0, 24), cut: fewer.length < all.length || fewer.length > 24 };
  }
  function forestOf(x, tr, C, th, w, h) {
    const { shown } = termsOf(x); if (!shown.length) return null;
    const esc = C.esc, names = shown.map(c => short(termName(x, c.name, tr), 26)), left = Math.min(170, 16 + 6.5 * Math.max(...names.map(n => n.length))), top = 14, bottom = 44, pw = w - left - 14, rowH = (h - top - bottom) / shown.length;
    const all = shown.flatMap(c => (Array.isArray(c.interval) ? c.interval : [c.estimate])).concat([0]).filter(fin), lo = Math.min(...all), hi = Math.max(...all), sp = (hi - lo) * 0.06 || 1;
    const X = v => left + (v - (lo - sp)) / ((hi + sp) - (lo - sp)) * pw, tk = C.ticks(lo - sp, hi + sp, 4);
    let s = svgOpen(C, th, w, h, tr('Coefficients of the model'));
    names.forEach((n, i) => { s += `<text x="${r1(left - 8)}" y="${r1(top + rowH * (i + 0.5) + 4)}" text-anchor="end" fill="${th.ink}" font-size="${rowH < 13 ? 10 : 12}">${esc(n)}</text>`; });
    s += `<line x1="${r1(X(0))}" x2="${r1(X(0))}" y1="${top}" y2="${r1(h - bottom)}" stroke="${th.muted}" stroke-dasharray="3 3"/><line x1="${left}" x2="${r1(left + pw)}" y1="${r1(h - bottom)}" y2="${r1(h - bottom)}" stroke="${th.muted}"/>`;
    for (const v of tk.values) { const px = X(v); if (px < left - 0.5 || px > left + pw + 0.5) continue; s += `<line x1="${r1(px)}" x2="${r1(px)}" y1="${r1(h - bottom)}" y2="${r1(h - bottom + 4)}" stroke="${th.muted}"/><text x="${r1(px)}" y="${r1(h - bottom + 17)}" text-anchor="middle" fill="${th.muted}" font-size="11">${esc(String(Number(v.toPrecision(4))).replace('-', '−'))}</text>`; }
    s += `<text x="${r1(left + pw / 2)}" y="${r1(h - 6)}" text-anchor="middle" fill="${th.ink}" font-size="12">${esc(x.u ? tr('Coefficient ({u})', { u: x.u }) : tr('Coefficient'))}</text>`;
    shown.forEach((c, i) => { const cy = top + rowH * (i + 0.5);
      if (Array.isArray(c.interval) && c.interval.every(fin)) s += `<line x1="${r1(X(c.interval[0]))}" x2="${r1(X(c.interval[1]))}" y1="${r1(cy)}" y2="${r1(cy)}" stroke="${th.ink}" stroke-width="1.5"/>`;
      s += `<circle class="term" data-term="${esc(c.name)}" data-est="${exact(c.estimate)}" cx="${r1(X(c.estimate))}" cy="${r1(cy)}" r="3.5" fill="${th.series[0]}"/>`; });
    return { svg: s + '</svg>' };
  }
  /* the mean signal-to-noise ratio (else the slope) at each setting of each factor, the factors with the largest range first, as many as fit */
  function meanFacts(x) {
    const T = x.pr.responseTables, key = T.sn ? 'sn' : 'beta', by = T[key].slice().sort((a, b) => a.rank - b.rank), shown = []; let total = 0;
    for (const f of by) { if (total + f.levels.length > 24 && shown.length) break; shown.push(f); total += f.levels.length; }
    const runs = x.pr.perRun.map(q => q[key]).filter(v => v !== null);
    return { key, shown, total, cut: shown.length < by.length, grand: runs.reduce((a, v) => a + v, 0) / runs.length };
  }
  function meansOf(x, tr, C, th, w, h) {
    const { key, shown, total, grand, cut } = meanFacts(x);
    const esc = C.esc, left = 52, right = 10, top = 22, bottom = 52, px = (w - left - right) / (total + (shown.length - 1) * 0.6);
    const all = shown.flatMap(f => f.means), lo0 = Math.min(...all), hi0 = Math.max(...all), sp = (hi0 - lo0) * 0.1 || 1, lo = lo0 - sp, hi = hi0 + sp, Y = v => top + (hi - v) / (hi - lo) * (h - top - bottom), tk = C.ticks(lo, hi, 4);
    let s = svgOpen(C, th, w, h, tr('Mean results at each setting of each factor')), at = left + px / 2;
    s += `<line x1="${left}" x2="${left}" y1="${top}" y2="${h - bottom}" stroke="${th.muted}"/>`;
    for (const v of tk.values) { if (v < lo || v > hi) continue; s += `<line x1="${left - 4}" x2="${left}" y1="${r1(Y(v))}" y2="${r1(Y(v))}" stroke="${th.muted}"/><text x="${left - 7}" y="${r1(Y(v) + 4)}" text-anchor="end" fill="${th.muted}" font-size="11">${esc(String(Number(v.toPrecision(4))).replace('-', '−'))}</text>`; }
    s += `<text transform="rotate(-90)" x="${-(top + (h - top - bottom) / 2)}" y="13" text-anchor="middle" fill="${th.ink}" font-size="12">${esc(key === 'sn' ? tr('Mean S/N (dB)') : tr('Mean slope'))}</text>`;
    s += `<line x1="${left}" x2="${w - right}" y1="${r1(Y(grand))}" y2="${r1(Y(grand))}" stroke="${th.muted}" stroke-dasharray="3 3"/>`;
    shown.forEach((f, fi) => {
      const xs = f.levels.map((_, i) => at + i * px);
      s += `<path d="M${xs.map((v, i) => r1(v) + ',' + r1(Y(f.means[i]))).join('L')}" fill="none" stroke="${th.series[0]}" stroke-width="1.5"/>`;
      f.levels.forEach((l, i) => { s += `<circle class="mean" data-factor="${esc(bare(factorName(x, f.factor)))}" data-level="${esc(String(l))}" data-v="${exact(f.means[i])}" cx="${r1(xs[i])}" cy="${r1(Y(f.means[i]))}" r="4" fill="${th.series[0]}" stroke="${th.surface}" stroke-width="1"/>`;
        s += `<text x="${r1(xs[i])}" y="${h - bottom + 15}" text-anchor="middle" fill="${th.muted}" font-size="11">${esc(short(String(l), 7))}</text>`; });
      s += `<text x="${r1((xs[0] + xs[xs.length - 1]) / 2)}" y="${h - bottom + 32}" text-anchor="middle" fill="${th.ink}" font-size="12">${esc(short(bare(factorName(x, f.factor)), 14))}</text>`;
      at = xs[xs.length - 1] + px * 1.6;
    });
    return { svg: s + '</svg>' };
  }
  function capOf(x, tr) {
    const n = x.n;
    if (x.T === 'mixture_fit') {
      if (x.comps.length === 3) return tr('Contours of the fitted {m}{u} over the blends of {names}; each corner is one component alone, and the shaded part is the range of blends run. Each dot is one run (n = {n} runs).', { m: x.m, u: x.u ? ' (' + x.u + ')' : '', names: joinNames(x.names, tr), n });
      return tr('Response trace of the fitted {m}: each line follows one component from the reference blend (the mean of the blends run), the others in proportion (Cox direction) (n = {n} runs).', { m: x.m, n });
    }
    if (x.T === 'mixture_design' || x.T === 'extreme_vertices_design' || x.T === 'mixture_process_design') {
      const q = x.names.length, runs = x.pr.runs, sep = x.T === 'mixture_process_design' ? ' ' + tr('Each blend is run at every combination of the process settings.') : '';
      const where = q === 3 ? tr('over the triangle of {names}; each corner is one component alone', { names: joinNames(x.names, tr) }) : tr('over {a} and {b}{rest}', { a: x.names[0], b: x.names[1], rest: q > 2 ? tr(', the other components not shown') : '' });
      const kind = x.T === 'extreme_vertices_design' ? ' ' + (q === 3 ? tr('The shaded part is the region allowed.') + ' ' : '') + tr('Filled circles: vertices. Open circles: face centroids.') : '';
      return (x.T === 'mixture_process_design' ? tr('The blends of the design {w} (n = {n} runs in the design).', { w: where, n: runs }) : tr('The runs of the design {w} (n = {n} runs in the design).', { w: where, n: runs })) + sep + kind;
    }
    if (x.T === 'mixture_process_fit') return tr('Each term of the model with its 95% confidence interval; the dashed line marks an effect of zero (n = {n} runs).', { n }) + (termsOf(x).cut ? ' ' + tr('Only the terms with a process variable are shown.') : '');
    if (x.T === 'dynamic_taguchi') {
      const m = meanFacts(x);
      return tr('Mean {w} at each setting of each factor, the largest range first; the dashed line is the mean of all runs ({v}{u}) (n = {n} runs, {r} signal levels).', { w: m.key === 'sn' ? tr('signal-to-noise ratio') : tr('slope'), v: sig(m.grand, 4), u: m.key === 'sn' ? NB + 'dB' : '', n, r: x.pr.responsesPerRun })
        + (m.cut ? ' ' + tr('Only the factors that fit are shown.') : '');
    }
    if (x.T === 'robust_parameter_design') return tr('Effect of each factor per unit of its setting, with its 95% confidence interval; the dashed line marks an effect of zero (n = {n} runs, {r} results each).', { n, r: x.pr.responsesPerRun });
    const runs = x.pr.runs, k = x.coding.length;
    if (k === 1) return tr('The number of runs at each setting of {a} (n = {n} runs in the design).', { a: bare(x.coding[0].name), n: runs });
    const rs = designRows(x).map(r => r[0] + '|' + r[1]), reps = rs.length > new Set(rs).size;
    return tr('The runs of the design over {a} and {b}{rest} (n = {n} runs in the design).', { a: bare(x.coding[0].name), b: bare(x.coding[1].name), n: runs, rest: k > 2 ? tr(', the other factors not shown') : '' })
      + (reps ? ' ' + tr('× gives the number of runs at one setting.') : '')
      + (x.g.candidates !== 'rows' ? ' ' + tr('Open circles: settings not chosen.') : '');
  }
  function figureOf(x, tr, C, th, w, h) {
    if (!C) return { error: tr('The figure code is not in this page.') };
    let r;
    if (x.T === 'mixture_fit') return x.comps.length === 3 ? simplexOf(x, tr, C, th, w, h) : traceOf(x, tr, C, th, w, h);
    if (DESIGN_TABLES.includes(x.T)) r = blendOf(x, tr, C, th, w, h);
    else if (x.T === 'mixture_process_fit') r = forestOf(x, tr, C, th, w, h);
    else if (x.T === 'dynamic_taguchi') r = meansOf(x, tr, C, th, w, h);
    if (r) return { svg: r.svg, caption: capOf(x, tr) };
    if (x.T === 'mixture_process_fit') return null;
    return x.T === 'robust_parameter_design' ? effectsOf(x, tr, C, th, w, h) : designOf(x, tr, C, th, w, h);
  }
  function figure(x, kit) {
    const { el, tr } = kit, { C, th } = chartTheme(kit), r = figureOf(x, tr, C, th, 420, 320);
    if (!r) return null;
    if (r.error) return el('div', { class: 'rfig' }, el('p', { class: 'later-note', text: r.error }));
    return el('figure', { class: 'rfig' }, el('div', { class: 'svgbox', svg: r.svg }), el('figcaption', {}, el('b', { text: tr('Figure 1.') + ' ' }), r.caption), kit.editLink());
  }

  /* ---------------- the Result page ---------------- */
  function view(p, kit) {
    const { el, tr } = kit, x = read(p), ck = noteLines(x, tr), eqP = q => R.P.eq(q, '', false), t = tableOf(x, tr);
    /* a design: what to do with it, in one line, and its runs to copy as tab-separated text (a spreadsheet pastes them as cells) */
    const cut = isDesign(x.T) && t.rows.length > SHOWN_RUNS, shown = cut ? Object.assign({}, t, { rows: t.rows.slice(0, SHOWN_RUNS) }) : t;
    const use = isDesign(x.T) ? el('div', { class: 'runuse' }, el('p', { text: tr('Run the rows in random order, then enter the results in the datasheet.') + (cut ? ' ' + tr('The first {k} of {n} runs are shown; Copy runs copies all of them.', { k: SHOWN_RUNS, n: t.rows.length }) : '') }),
      el('button', { type: 'button', class: 'btn', 'data-copy-runs': '', text: tr('Copy runs'), onclick: e => copyRuns(e.currentTarget, runsText({ head: t.head, rows: t.copy || t.rows }), kit) }),
      el('span', { role: 'status', class: 'copied' })) : null;
    /* a robust design with the S/N ratio asked for: its effects on the Result page too, beside the sentence that names them (fix round 1) */
    const sn = x.T === 'robust_parameter_design' ? snrTable(x, tr) : null, snEl = sn ? [el('h3', { class: 'ckh', text: tr('Signal-to-noise ratio') }), tableEl(el, sn)] : [];
    return { words: wordsOf(x, tr, eqP).map(w => R.P.main(w)), table: el('div', {}, tableEl(el, shown), ...snEl, use, ck.length ? el('h3', { class: 'ckh', text: tr('Checks') }) : null, ck.length ? el('ul', { class: 'chk' }, ck.map(t => el('li', { text: t }))) : null), figure: figure(x, kit) };
  }
  /* the run table as tab-separated text (round 2 hardening): numbers with every minus sign ASCII; text that a spreadsheet would read as a formula
     (starting with =, + or @, or a minus not followed by a digit) gets an apostrophe; tabs and line breaks inside a cell become spaces */
  function runsText(t) {
    const cell = c => { const v = String(c == null ? '' : c).replace(/[\t\r\n]+/g, ' '), n = v.replace(/\u2212/g, '-');
      if (NUMERIC.test(n)) return n.trim();
      return /^\s*([=+@]|-(?!\d))/.test(v) ? "'" + v : v; };
    return [t.head].concat(t.rows).map(r => r.map(cell).join('\t')).join('\n');
  }
  async function copyRuns(btn, text, { tr, root: W }) {
    const st = btn.parentNode && btn.parentNode.querySelector('[role="status"]'), say = s => { if (st) st.textContent = s; };
    const nav = W && W.navigator, doc = W && W.document;
    try { await nav.clipboard.writeText(text); say(tr('Copied.')); return; } catch { /* no clipboard permission: a hidden text box instead */ }
    try { const ta = doc.createElement('textarea'); ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0'; doc.body.append(ta); ta.select(); const ok = doc.execCommand('copy'); ta.remove(); say(ok ? tr('Copied.') : tr('Copying is not allowed here.')); }
    catch { say(tr('Copying is not allowed here.')); }
  }
  /* how the data were analysed, in one line: the Test row of All the details and of the Report */
  function how(x, tr) {
    if (x.T === 'mixture_fit') return tr('{mod} Scheffé mixture model by least squares, with no intercept', { mod: modelName(x.pr.model, tr) });
    if (x.T === 'robust_parameter_design') return x.pr.snrModel !== undefined ? tr('Main-effect models of the mean, the log variance and the signal-to-noise ratio of each run, by least squares')
      : tr('Main-effect models of the mean and the log variance of each run, by least squares');
    if (x.T === 'mixture_design') return x.pr.design === 'centroid' ? tr('Simplex centroid design of {q} components', { q: x.pr.q }) : tr('Simplex lattice design of degree {m} of {q} components', { m: x.pr.degree, q: x.pr.q });
    if (x.T === 'extreme_vertices_design') return tr('Extreme vertices design: the vertices of the region, with the centroids asked for');
    if (x.T === 'mixture_process_design') return tr('Every blend crossed with every combination of the process settings');
    if (x.T === 'mixture_process_fit') return tr('{mod} Scheffé mixture model crossed with {pm} process terms, by least squares with no intercept', { mod: modelName(x.pr.mixtureModel, tr), pm: x.pr.processModel === 'interaction' ? tr('main-effect and interaction') : tr('main-effect') });
    if (x.T === 'dynamic_taguchi') return tr('Dynamic characteristic: slope and signal-to-noise ratio of each run from the {eq} equation, with response tables', { eq: x.pr.model === 'linear_equation' ? tr('linear') : tr('zero-point') });
    const c = x.pr.criterion || 'D';
    return tr('{c}-optimal design by the modified Fedorov exchange, {s} random starts', { c, s: x.pr.starts });
  }
  const SHOWN_RUNS = 200;
  const SNR_WORDS = { larger: 'larger is better', smaller: 'smaller is better', nominal: 'nominal is best' };
  function details(p, kit) {
    const { el, tr, trn, kv } = kit, x = read(p), rows = [[tr('Test'), how(x, tr)]], { pr } = x;
    if (isMixFit(x.T)) {
      for (const c of x.comps) rows.push([bare(c.name), tr('{lo} to {hi}', { lo: sig(c.low), hi: sig(c.high) })]);
      for (const c of x.proc) rows.push([bare(c.name), tr('{k} settings, {lo} to {hi}', { k: c.levels, lo: sig(c.low), hi: sig(c.high) })]);
      const a = anovaRow(x, 'model'), l = anovaRow(x, 'lack_of_fit'), pe = anovaRow(x, 'pure_error');
      rows.push([tr('Model'), 'F(' + dfTxt(a.df) + ', ' + dfTxt(anovaRow(x, 'residual').df) + ') = ' + sig(a.F, 4) + ', ' + R.P.text(a.p, '', false)],
        [tr('R²'), sig(pr.rSquared, 4)], [tr('Adjusted R²'), sig(pr.adjRSquared, 4)], [tr('Residual SD'), sig(pr.sigma) + x.ut + ' (' + dfTxt(anovaRow(x, 'residual').df) + ' df)']);
      if (fin(l.F)) rows.push([tr('Lack of fit'), 'F(' + dfTxt(l.df) + ', ' + dfTxt(pe.df) + ') = ' + sig(l.F, 4) + ', ' + R.P.text(l.p, '', false)]);
      if (x.trace) rows.push([tr('Reference blend of the trace'), x.trace.reference.map((v, i) => x.names[i] + ' ' + sig(v)).join(', ')]);
    }
    if (x.T === 'mixture_design') rows.push([tr('Overall centroid added'), x.g.centroid ? tr('Yes') : tr('No')], [tr('Blends'), String(pr.runs)]);
    if (x.T === 'extreme_vertices_design') {
      x.names.forEach((n, i) => rows.push([n, tr('{lo} to {hi}', { lo: sig(x.g.lower[i]), hi: sig(x.g.upper[i]) }) + (Math.abs(pr.impliedLower[i] - x.g.lower[i]) > 1e-9 || Math.abs(pr.impliedUpper[i] - x.g.upper[i]) > 1e-9 ? ' (' + tr('tightened to {lo} to {hi}', { lo: sig(pr.impliedLower[i]), hi: sig(pr.impliedUpper[i]) }) + ')' : '')]));
      rows.push([tr('Vertices'), String(pr.vertices)], [tr('Faces of each dimension'), Object.keys(pr.faces).map(k => tr('{d} dimensions: {n}', { d: k, n: pr.faces[k] })).join('; ')], [tr('Face centroids added up to dimension'), String(x.g.faces)], [tr('Overall centroid'), x.g.overall ? tr('Added') : tr('Left out')]);
    }
    if (x.T === 'mixture_process_design') {
      x.names.forEach(n => rows.push([n, tr('{k} blends', { k: pr.blends })]));
      x.proc.forEach(c => rows.push([bare(c.name), tr('{k} settings, {lo} to {hi}', { k: c.levels, lo: sig(c.low), hi: sig(c.high) })]));
      rows.push([tr('Blends'), String(pr.blends)], [tr('Combinations of the process settings'), String(pr.processCombinations)]);
    }
    if (x.T === 'dynamic_taguchi') {
      for (const c of x.coding) rows.push([bare(c.name), tr('{k} settings', { k: c.levels })]);
      rows.push([tr('Results of each run'), (x.g.responses || []).join(', ')], [tr('Signal levels'), (x.g.signal || []).map(v => sig(v, 6)).join(', ')], [tr('Degrees of freedom of the error of a run'), String(pr.errorDf)]);
    }
    if (x.T === 'robust_parameter_design') {
      for (const c of x.coding) rows.push([bare(c.name), tr('{k} settings, {lo} to {hi}', { k: c.levels, lo: sig(c.low), hi: sig(c.high) })]);
      rows.push([tr('Results of each run'), (x.g.responses || []).join(', ')], [tr('Residual SD of the mean model'), sig(pr.meanModel.sigma) + x.ut + ' (' + dfTxt(pr.meanModel.df) + ' df)']);
      if (pr.lnVarianceModel) rows.push([tr('Residual SD of the log variance model'), sig(pr.lnVarianceModel.sigma) + ' (' + dfTxt(pr.lnVarianceModel.df) + ' df)']);
      if (pr.snrModel) rows.push([tr('Signal-to-noise ratio'), tr(SNR_WORDS[pr.snrModel.kind] || pr.snrModel.kind)]);
    }
    if (x.T === 'd_optimal_design') {
      for (const c of x.coding) rows.push([bare(c.name), tr('{k} settings, {lo} to {hi}, coded −1 to +1', { k: c.levels, lo: sig(c.low), hi: sig(c.high) })]);
      rows.push([tr('Model terms'), (pr.terms || []).map(t => termName(x, t, tr)).join(', ')], [tr('Candidate runs'), String(pr.candidates)],
        [tr('Efficiency (closer to 100% is better)'), tr('D {d}%, G {g}%', { d: sig(pr.dEfficiency), g: sig(pr.gEfficiency) })],
        [tr('Average variance of the coefficients (lower is better)'), sig(aOf(pr))]);
      if (fin(pr.iValue)) rows.push([tr('Average prediction variance (lower is better)'), sig(pr.iValue) + ', ' + (pr.iBasis === 'candidates' ? tr('averaged over the candidate runs') : tr("over the factors' ranges"))]);
      rows.push([tr('Seed'), String(pr.seed)]);
    }
    const designed = isDesign(x.T), units = designed ? trn(pr.runs, '1 run', '{n} runs') : trn(x.n, '1 run', '{n} runs');
    rows.push([tr('Units counted'), units]);
    if (!designed && x.T !== 'dynamic_taguchi') rows.push([tr('Significance level'), String(x.alpha)]);
    const full = tableOf(x, tr), cap = designed && full.rows.length > SHOWN_RUNS ? Object.assign({}, full, { rows: full.rows.slice(0, SHOWN_RUNS) }) : full;
    const data = [el('h3', { text: isMixFit(x.T) ? tr('Coefficients') : x.T === 'robust_parameter_design' ? tr('Effects') : x.T === 'dynamic_taguchi' ? tr('Response table') : tr('Design') }), tableEl(el, cap)]
      .concat(designed && cap !== full ? [el('p', { text: tr('The first {k} of {n} runs are shown; Copy runs on the Result page copies all of them.', { k: SHOWN_RUNS, n: full.rows.length }) })] : [])
      .concat(x.T === 'robust_parameter_design' && snrTable(x, tr) ? [el('h3', { text: tr('Signal-to-noise ratio') }), tableEl(el, snrTable(x, tr))] : [])
      .concat(x.T === 'robust_parameter_design' ? [el('h3', { text: tr('Each run') }), tableEl(el, perRunTable(x, tr))] : [])
      .concat(x.T === 'dynamic_taguchi' ? ['sn', 'sensitivity', 'beta'].filter(k => pr.responseTables[k] && k !== full.key).flatMap(k => [el('h3', { text: k === 'beta' ? tr('Slope') : k === 'sn' ? tr('Signal-to-noise ratio') : tr('Sensitivity') }), tableEl(el, responseTable(x, tr, k))])
        .concat([el('h3', { text: tr('Each run') }), tableEl(el, dynRunTable(x, tr))]) : []);
    const typedPage = TYPED.includes(x.T);
    return { data, test: [el('h3', { text: tr('Test') }), kv(rows)],
      entered: typedPage ? tr('Typed on the page') : designed ? trn(x.n, '1 row', '{n} rows') : trn(p.result.data.entered || x.n, '1 run', '{n} runs'), enteredLabel: designed ? (typedPage ? tr('Numbers read') : tr('Settings read')) : null, analysed: units, unit: tr('Run') };
  }

  /* ---------------- the report (families/registry.js reportDoc) ---------------- */
  const italicP = s => String(s).split(/(\bP)(?=[\s ][=<>])/).map((t, i) => (i % 2 ? { text: t, italic: true } : t)).filter(t => t !== '');
  function ofReport(c, kit) {
    const m = c.measures[0], r = kit.R(c, m), pr = r.primary.result;
    return facts({ measure: m.name, unitShort: m.unit || '', decimals: m.decimals, groups: r.input.groups }, pr, c.test, c.alpha || 0.05, r.unit || {}, r.robustness || []);
  }
  const METHOD = {
    mixture_fit: (x, tr) => tr('{mod} Scheffé canonical polynomial for mixtures, fitted by least squares with no intercept, with the response trace along the Cox direction (Scheffé 1958; Cornell 2002)', { mod: lowFirst(modelName(x.pr.model, tr)) }),
    robust_parameter_design: (x, tr) => (x.pr.snrModel !== undefined ? tr("main-effect models of the mean and the log variance of each run, and of Taguchi's signal-to-noise ratio ({k}) (Montgomery 2017, chapter 12)", { k: tr(SNR_WORDS[x.g.snr] || '') })
      : tr('main-effect models of the mean and the log variance of each run (Montgomery 2017, chapter 12)')),
    mixture_process_fit: (x, tr) => tr('{mod} Scheffé canonical polynomial crossed with {pm} process terms, fitted by least squares with no intercept (Scheffé 1958; Cornell 2002, chapter 7)', { mod: lowFirst(modelName(x.pr.mixtureModel, tr)), pm: x.pr.processModel === 'interaction' ? tr('main-effect and interaction') : tr('main-effect') }),
    dynamic_taguchi: (x, tr) => tr('dynamic characteristic with the {eq} equation: the slope and signal-to-noise ratio of each run, and response tables of the factors (Taguchi, Chowdhury and Wu 2005, chapter 5)', { eq: x.pr.model === 'linear_equation' ? tr('linear') : tr('zero-point') }),
    mixture_design: (x, tr) => (x.pr.design === 'centroid' ? tr('simplex centroid design (Scheffé 1963)') : tr('{{q}, {m}} simplex lattice design (Scheffé 1958)', { q: x.pr.q, m: x.pr.degree })),
    extreme_vertices_design: (x, tr) => tr('extreme vertices design of a constrained mixture region (McLean and Anderson 1966; Piepel 1983)'),
    mixture_process_design: (x, tr) => tr('mixture-process design, every blend crossed with every combination of the process settings (Cornell 2002, chapter 7)'),
    d_optimal_design: (x, tr) => (x.pr.criterion === 'I' ? tr('{c}-optimal design, minimising the {w}, by the modified Fedorov exchange (Cook and Nachtsheim 1980; Atkinson, Donev and Tobias 2007)', { c: 'I', w: iName(x.pr, tr) })
      : tr('{c}-optimal design by the modified Fedorov exchange (Cook and Nachtsheim 1980; Atkinson, Donev and Tobias 2007)', { c: x.pr.criterion || 'D' })),
  };
  const reportDoc = {
    results(c, kit) {
      const { tr } = kit, x = ofReport(c, kit), t = tableOf(x, tr), P = q => R.P.eq(q, '', false);
      const body = wordsOf(x, tr, P).concat(noteLines(x, tr), x.left ? [tr('{k} runs were left out because a value was missing.', { k: x.left })] : []).join(' ');
      const st = x.T === 'robust_parameter_design' ? snrTable(x, tr) : null;
      return { tables: [{ columns: t.head, rows: isDesign(x.T) ? t.rows.slice(0, 100) : t.rows }].concat(st ? [{ columns: st.head, rows: st.rows }] : []), paragraphs: [italicP(R.P.main(body)), tr('How the test was chosen, the checks and the methods are in the supplementary information.')], screenOnly: [1] };
    },
    methodsFirst(c, kit) {
      const { rich } = kit, x = ofReport(c, kit), v = { k: x.names.length, names: joinNames(x.names, kit.tr), n: x.n + x.left, m: c.measures[0].name, runs: x.pr.runs, cand: x.pr.candidates, r: x.pr.responsesPerRun };
      if (isMixFit(x.T)) return rich(x.T === 'mixture_fit' ? 'Blends of {k} components ({names}) were run in {n} runs, each component given as its proportion of the whole. {m} was measured in each run.'
        : 'Blends of {k} components ({names}) were run in {n} runs at the settings of {p} process variables, each component given as its proportion of the whole. {m} was measured in each run.', Object.assign({ p: x.proc.length }, v));
      if (x.T === 'mixture_design') return rich(x.pr.design === 'centroid' ? 'A simplex centroid design of {runs} runs in {k} components ({names}) was made, each run a blend adding up to 1.' : 'A simplex lattice design of degree {d} with {runs} runs in {k} components ({names}) was made, each run a blend adding up to 1.', Object.assign({ d: x.pr.degree }, v));
      if (x.T === 'extreme_vertices_design') return rich('A design of {runs} runs in {k} components ({names}) was made from the vertices of the region set by a lowest and a highest proportion for each component, with the centroids asked for.', v);
      if (x.T === 'mixture_process_design') return rich('A design of {runs} runs was made by crossing {b} blends of {k} components ({names}) with every combination of the settings of {p} process variables.', Object.assign({ b: x.pr.blends, p: x.proc.length }, v));
      if (x.T === 'dynamic_taguchi') return rich('{k} factors ({names}) were set in {n} runs, and each run gave {r} results at {r} signal levels.', v);
      if (x.T === 'robust_parameter_design') return rich('{k} control factors ({names}) were set in {n} runs, and each run gave {r} results under the noise settings or repeats.', v);
      return rich('A design of {runs} runs in {k} factors ({names}) was chosen from {cand} candidate runs, with each factor coded from −1 at its lowest setting to +1 at its highest.', v);
    },
    usedSentence(c, kit) {
      const { tr } = kit, x = ofReport(c, kit);
      if (isDesign(x.T)) return '';   /* the run count is in the sentence before (methodsFirst) */
      return x.left ? tr('{used} of {all} runs had a value and were used; the others are described in the supplementary information.', { used: x.n, all: x.n + x.left }) : tr('All {n} runs had a value and were used.', { n: x.n });
    },
    figure(c, kit) { const x = ofReport(c, kit); return { label: kit.tr('Figure 1.'), caption: capOf(x, kit.tr) }; },
    unitSentence(c, kit) {
      const { tr } = kit, x = ofReport(c, kit);
      if (x.T === 'd_optimal_design') return tr('Each run of the design is one setting of every factor ({n} runs).', { n: x.pr.runs });
      if (isDesign(x.T)) return tr('Each run of the design is one blend, at one setting of every process variable where there are any ({n} runs).', { n: x.pr.runs });
      return tr('Each run was one unit of analysis ({n} runs).', { n: x.n }) + ' ' + (isMixFit(x.T) ? tr('The components were analysed as proportions summing to 1.') : tr('The factors were analysed in their own units, as entered.'));
    },
    groupsUnit(c, kit) { const x = ofReport(c, kit); return isDesign(x.T) ? kit.tr('{k} factors; {n} runs in the design.', { k: x.names.length, n: x.pr.runs }) : kit.tr('{k} factors; {n} runs, the run the unit.', { k: x.names.length, n: x.n }); },
    unitWords(c, kit) { return { one: kit.tr('run'), many: kit.tr('runs') }; },
    question(c, kit) {
      const { tr } = kit, x = ofReport(c, kit), v = { names: joinNames(x.names, tr), m: R.lowName(bare(c.measures[0].name)), n: x.pr.runs, mod: lowFirst(modelName(x.g.model || 'quadratic', tr)) };
      if (x.T === 'mixture_design' || x.T === 'extreme_vertices_design') return tr('Which blends of {names} to run', v);
      if (x.T === 'mixture_process_design') return tr('Which runs cross the blends of {names} with the process settings', v);
      if (x.T === 'mixture_process_fit') return tr('How the blend of {names} and the process settings change {m}', v);
      if (x.T === 'dynamic_taguchi') return tr('Which settings of {names} keep the response proportional to the signal and steady', v);
      return isMixFit(x.T) ? tr('How the blend of {names} changes {m}', v) : x.T === 'robust_parameter_design' ? tr('Which settings of {names} keep {m} on target and steady', v)
        : tr('Which {n} runs estimate a {mod} model in {names} best', v);
    },
    methodName(c, kit) { const x = ofReport(c, kit); return (METHOD[c.test] || (() => nameOf(c.test, kit.tr)))(x, kit.tr); },
    testRow(c, kit) { return how(ofReport(c, kit), kit.tr); },
    /* a design is not an analysis of a measurement: its own Methods sentence (report-writer.js testLine) */
    methodSentence(c, kit, version) {
      const x = ofReport(c, kit); if (!isDesign(x.T)) return '';
      const v = { m: METHOD[x.T](x, kit.tr), t: version };
      if (x.T !== 'd_optimal_design') return version ? kit.tr('The runs were those of the {m} in Tally {t}.', v) : kit.tr('The runs were those of the {m} in Tally.', v);
      return version ? kit.tr('The runs were chosen as a {m} in Tally {t}.', v) : kit.tr('The runs were chosen as a {m} in Tally.', v);
    },
    checkRows(c, kit) {
      const { tr, row } = kit, x = ofReport(c, kit), notes = noteLines(x, tr);
      if (x.T === 'd_optimal_design') return [row(tr('Search'), tr('{s} random starts, seed {seed}', { s: x.pr.starts, seed: x.pr.seed }))].concat(notes.length ? [row(tr('Notes'), notes.join(' '))] : []);
      if (isDesign(x.T)) return notes.length ? [row(tr('Notes'), notes.join(' '))] : [];
      const shape = isMixFit(x.T) ? tr('The model assumes the errors are normally distributed with similar spread for every blend and setting')
        : x.T === 'dynamic_taguchi' ? tr('The response tables are descriptive: the signal-to-noise ratio is a ratio of the slope to the spread of the results about the equation, and no test is made on it')
        : tr('The models assume the errors of each run are normally distributed, and that the results of a run are comparable across its noise settings');
      return [row(tr('Independence'), tr('{n} runs; each run is one unit, and the runs are taken as independent of each other', { n: x.n })), row(tr('Shape of the data'), shape)]
        .concat(notes.length ? [row(tr('Notes'), notes.join(' '))] : []);
    },
    effectRows(c, kit) {
      const { tr, row } = kit, x = ofReport(c, kit), pr = x.pr;
      if (isMixFit(x.T)) return [row(tr('R²'), sig(pr.rSquared, 4)), row(tr('Residual SD'), sig(pr.sigma) + x.ut)];
      if (x.T === 'dynamic_taguchi') { const t = pr.responseTables.sn || pr.responseTables.beta; return [row(pr.responseTables.sn ? tr('Range of the signal-to-noise ratio (dB)') : tr('Range of the slope'), t.slice().sort((a, b) => a.rank - b.rank).map(r => bare(factorName(x, r.factor)) + ' ' + sig(r.delta, 3)).join(', '))]; }
      if (x.T === 'mixture_design' || x.T === 'extreme_vertices_design' || x.T === 'mixture_process_design') return [row(tr('Runs'), String(pr.runs))];
      if (x.T === 'robust_parameter_design') return [row(tr('Residual SD of the mean model'), sig(pr.meanModel.sigma) + x.ut + ' (' + dfTxt(pr.meanModel.df) + ' df)')];
      /* each measure of the design with its plain meaning, one line each */
      return [row(tr('D-efficiency'), tr('{v}%: how precisely the runs estimate all the coefficients together, against an ideal design; closer to 100% is better', { v: sig(pr.dEfficiency) })),
        row(tr('G-efficiency'), tr('{v}%: how precise the least precise prediction is, against an ideal design; closer to 100% is better', { v: sig(pr.gEfficiency) })),
        row(tr('Average variance of the coefficients'), tr('{v}: how uncertain the coefficients are on average, per unit of error variance; lower is better', { v: sig(aOf(pr)) }))]
        .concat(fin(pr.iValue) ? [row(tr('Average prediction variance'), (pr.iBasis === 'candidates' ? tr('{v}: how uncertain a prediction is on average over the candidate runs, per unit of error variance; lower is better', { v: sig(pr.iValue) })
          : tr("{v}: how uncertain a prediction is on average over the factors' ranges, per unit of error variance; lower is better", { v: sig(pr.iValue) })))] : []);
    },
    draw(inp, pageW, kit) {
      const { tr } = kit, m = inp.plan.measures[0], r = m && inp.results[m.key], pr = r && r.primary && r.primary.result;
      if (!pr || !pr.ok) return { ok: false, none: true, reason: tr('no figure is drawn for this test') };
      const x = facts({ measure: m.name, unitShort: m.unit || '', decimals: 2, groups: r.input.groups }, pr, r.primary.test, 0.05, r.unit || {}, r.robustness || []);
      const { C, th } = chartTheme(kit, true), w = Math.min(pageW, 120), h = Math.round(w * 320 / 420 * 10) / 10, fg = C ? figureOf(x, tr, C, th, 420, 320) : null;
      if (!fg || fg.error) return { ok: false, none: true, reason: tr('no figure is drawn for this test') };
      return { ok: true, svg: fg.svg.replace('<svg ', `<svg width="${w}mm" height="${h}mm" `).replace(/ width="420" height="320"/, ''), page: { w, h } };
    },
  };

  R.register({ id: 'mixture', tests: TESTS, names: NAMES, fits, runs, view, details, input, plans, named, planWords, planCompares, planCount, plannedAs, asks, gather, screen, reportDoc, noteLines, runsText, listOnly: true });
})(typeof window !== 'undefined' ? window : globalThis);
