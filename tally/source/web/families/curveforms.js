// Eight curves of one response against one number, each picked from the list (listOnly; job stats-g10-s2, 14 Dec 2026; rows 10.4, 10.5, 10.8, 10.9, 10.17, 10.18 and 10.20 of docs/STATS-LIST.md):
//   inhibition         four kinds of enzyme inhibition fitted to the rate against substrate and inhibitor together, ranked by AIC (engine door inhibition)
//   logisticgrowth     a logistic growth curve: ceiling, rate and time of fastest growth (engine door logisticgrowth)
//   curve-form         one of six named curves: two-phase decay, Gaussian, Lorentzian, Boltzmann, segmental line, sine wave (engine door curve-form)
//   user_equation_fit  the user's own equation, read as text by the engine's parser and never run as code (engine door user_equation_fit)
//   linearplateau, quadraticplateau   a rise that bends into a plateau: join point, plateau and intervals (engine doors linearplateau, quadraticplateau)
//   von_bertalanffy    growth towards a final size: Linf, K and t0 (engine door von_bertalanffy)
//   doseresponse       a four-parameter dose-response curve with its ED50 and each dose against the zero dose by Dunnett (engine door doseresponse)
// One "fit a curve" screen for all eight: a plain-words lead, one table of parameters with their standard errors and intervals (and the models compared, or each dose against the control, where the test has them),
// and one figure of the readings with the fitted curve. The hand-over (handover.js g10cFamily) reads named columns and typed text: every column, choice and number is the user's, chosen on the "You chose" page and never
// read from the data or defaulted. Numbers come only from the engine; the figure's curves are drawn from the engine's own estimates by the plot of families/receptor.js (plotSvg), and the dose-response curve by the
// figure of families/fourpl.js (chart), so neither is drawn twice. Decisions: docs/jobs/g10-s2/DECISIONS.md. MIT License, Copyright (c) 2026 Daniel Brady.
(function (root) {
  'use strict';
  const R = root.TallyResultFamilies || (typeof module === 'object' && module.exports && typeof require === 'function' ? require('./registry.js') : null);
  if (!R) return;
  const V = { input: { kind: 'variables' }, extra: [], report: true };
  const IDS = ['inhibition', 'logisticgrowth', 'curve-form', 'user_equation_fit', 'linearplateau', 'quadraticplateau', 'von_bertalanffy', 'doseresponse'];
  const TESTS = Object.fromEntries(IDS.map(id => [id, V]));
  const NAMES = { inhibition: 'Enzyme inhibition', logisticgrowth: 'Logistic growth curve', 'curve-form': 'Named curve', user_equation_fit: 'Your own equation', linearplateau: 'Linear plateau',
    quadraticplateau: 'Quadratic plateau', von_bertalanffy: 'Von Bertalanffy growth', doseresponse: 'Dose response in a field trial' };
  const FORMS = ['EXP2', 'GAUSS', 'LORENTZ', 'BOLTZMANN', 'SEGLINE', 'SINE'];
  const FORM_NAMES = { EXP2: 'Two-phase decay', GAUSS: 'Gaussian peak', LORENTZ: 'Lorentzian peak', BOLTZMANN: 'Boltzmann curve', SEGLINE: 'Line with one bend (segmental)', SINE: 'Sine wave' };
  const MOST_POINTS = 600, EQ_MOST = 1000, STARTS_MOST = 200;
  const MISSING = /^(na|n\/a|#n\/a|nan|-|\.)$/i;
  const fin = v => typeof v === 'number' && Number.isFinite(v);
  const rec = v => v !== null && typeof v === 'object' && !Array.isArray(v);
  const RC = () => { const f = R.of('schild'); return f && f.helpers ? f : null; };   /* the receptor family: its plot, its sheet reader and its small helpers (loaded after this file, so looked up when used) */
  const H = () => RC().helpers;
  const nameOf = (id, tr) => (NAMES[id] ? tr(NAMES[id]) : '');
  const safeKey = k => String(k).replace(/[^A-Za-z0-9_]/g, '');

  /* the engine's refusals, under the codes the adapter words (engine-adapter.js); an unknown code is a failed fit, never a raw code */
  const REASONS = { data_missing: 'cf_curve_layout', columns_missing: 'cf_curve_layout', bad_columns: 'cf_curve_layout', values_missing: 'cf_curve_layout', missing_values: 'cf_curve_layout', values_not_numbers: 'cf_curve_layout', not_numeric: 'cf_curve_layout', bad_data: 'cf_curve_layout',
    lengths_differ: 'cf_curve_layout', columns_differ_in_length: 'cf_curve_layout', values_too_large: 'cf_curve_layout', unknown_form: 'cf_curve_layout', form_missing: 'cf_curve_layout', bad_option: 'cf_curve_layout', option_not_taken: 'cf_curve_layout', option_not_available: 'cf_curve_layout', bad_level: 'cf_curve_layout', bad_model: 'cf_curve_layout',
    no_values: 'cf_curve_layout', negative_dose: 'cf_x_domain', x_negative: 'cf_x_domain', x_not_positive: 'cf_x_domain', x_zero: 'cf_x_domain',
    too_few_values: 'cf_few_values', too_few_points: 'cf_few_values', too_few_x_values: 'cf_few_values', no_residual_df: 'cf_few_values', fewer_than_5_doses: 'cf_few_doses', x_constant: 'cf_no_spread', y_constant: 'cf_no_spread',
    non_positive_substrate: 'cf_inhibition_data', negative_inhibitor: 'cf_inhibition_data', no_inhibitor_levels: 'cf_inhibition_data', no_substrate_levels: 'cf_inhibition_data',
    fit_failed: 'cf_fit_failed', not_fitted: 'cf_fit_failed', no_model_fitted: 'cf_fit_failed', model_not_fitted: 'cf_fit_failed', curve_not_fitted: 'cf_fit_failed', estimate_not_finite: 'cf_fit_failed', internal_error: 'cf_fit_failed',
    not_converged: 'cf_not_converged', not_identifiable: 'cf_not_identifiable', exact_fit: 'cf_exact_fit', no_plateau: 'cf_no_plateau', too_large: 'cf_too_large', too_many_values: 'cf_too_large',
    starts_missing: 'cf_equation_start', start_missing: 'cf_equation_start', start_not_used: 'cf_equation_start', bad_start: 'cf_equation_start', not_defined_at_start: 'cf_equation_start' };
  const EQUATION = ['bad_character', 'bad_number', 'bad_name', 'name_too_long', 'too_long', 'too_many_tokens', 'too_deep', 'too_many_nodes', 'too_many_parameters', 'unknown_function', 'function_needs_brackets', 'wrong_argument_count', 'missing_operator',
    'unexpected_token', 'unexpected_end', 'unbalanced_brackets', 'bad_equals', 'no_parameters', 'equation_missing'];
  const codeOf = r => { const k = String(r == null ? '' : r).replace(/-/g, '_'); return REASONS[k] || (EQUATION.includes(k) ? 'cf_equation_bad' : 'cf_fit_failed'); };
  async function runs(A, id, input, options, unit, call) {
    const primary = Object.assign(await call(A, id, input, options || {}), { test: id }), q = primary.result;
    if (q && q.ok === false) primary.result = Object.assign({}, q, { reason: codeOf(q.reason), engineReason: q.reason });
    return { primary, robustness: [], power: null, means: [] };
  }
  function fits(id, input) {
    if (!rec(input)) return 'test_not_in_adapter';
    if (id === 'inhibition') return Array.isArray(input.substrate) && Array.isArray(input.inhibitor) && Array.isArray(input.rate) ? null : 'test_not_in_adapter';
    if (id === 'logisticgrowth') return Array.isArray(input.time) && Array.isArray(input.value) ? null : 'test_not_in_adapter';
    if (id === 'doseresponse') return Array.isArray(input.dose) && Array.isArray(input.y) ? null : 'test_not_in_adapter';
    return Array.isArray(input.x) && Array.isArray(input.y) ? null : 'test_not_in_adapter';
  }
  const input = b => ({ groups: [{ name: ((b.unit && b.unit.design && b.unit.design.y) || ''), values: [] }], missing: [{ name: '', count: 0 }] });
  const perUnit = () => 1;
  const plans = c => (c.factors === 'one' || !c.factors) && !c.summary && !c.slope && !c.start && !c.sexWithin && !c.log && !c.reps && !c.period && !c.mixed && !c.family;
  const named = (id, c) => [String((c && c.name) || '')];
  const PLAN = { inhibition: 'Which kind of inhibition fits best, with its Vmax, Km and Ki and their intervals', logisticgrowth: 'The ceiling, the rate and the time of fastest growth of a logistic curve, with intervals',
    'curve-form': 'The parts of a named curve, with standard errors and intervals', user_equation_fit: 'The parameters of your own equation, with standard errors and intervals', linearplateau: 'Where a response stops rising and the level of its plateau, with intervals',
    quadraticplateau: 'Where a response stops rising and the level of its plateau, with intervals', von_bertalanffy: 'The final size, the growth coefficient and the starting age of a growth curve, with intervals',
    doseresponse: 'The dose that gives half of the change (ED50) with its interval, and each dose against the zero dose' };
  const planWords = (id, o, tr) => (PLAN[id] ? tr(PLAN[id]) : '');
  const planCompares = () => ({ control: '', pairs: 1 });
  const planCount = (id, o, tr) => ({ level: tr('{l}% intervals', { l: String(Number(((1 - o.alpha) * 100).toPrecision(3))) }), comparisons: id === 'doseresponse' ? tr('The ED50, and each dose against the zero dose') : id === 'inhibition' ? tr('Four models, ranked by AIC') : tr('The parameters of the curve') });
  const ASKS = ['g11_no_rows', 'g9_column_gone', 'g9_roles_repeat', 'g9_no_rows', 'cf_x_missing', 'cf_z_missing', 'cf_y_missing', 'cf_form_missing', 'cf_equation_missing', 'cf_equation_long', 'cf_starts_missing', 'cf_start_form'];
  const asks = code => ASKS.includes(code);
  const plannedAs = (an, pr) => !!pr && pr.ok === true && !!an && (pr.analysis === an.id || (an.id === 'doseresponse' && pr.analysis === 'dose_response') || (an.id === 'curve-form' && pr.analysis === 'curve-form'));

  /* ---------------- the picks ---------------- */
  const NAMEP = ['cfX', 'cfY', 'cfZ'];
  const picked = c => { const h = H(), P = {}; for (const k of NAMEP) P[k] = h.nameOne(c[k]); P.cfEquation = typeof c.cfEquation === 'string' && c.cfEquation.trim() && c.cfEquation.length <= EQ_MOST ? c.cfEquation : '';
    P.cfStarts = typeof c.cfStarts === 'string' && c.cfStarts.trim() && c.cfStarts.length <= STARTS_MOST ? c.cfStarts : ''; P.cfForm = FORMS.includes(c.cfForm) ? c.cfForm : ''; return P; };
  const chosenOf = (id, P) => { const o = { id, factors: 'one', k: 0 }; for (const k of Object.keys(P)) if (P[k] !== '' && P[k] !== undefined) o[k] = P[k]; return o; };

  /* ---------------- the datasheet ---------------- */
  function gather(ctx, kit) {
    const d = RC().gather(ctx, kit), h = H();
    d.picks = picked(Object.assign({}, ctx.picks || {}, h.choiceOf(ctx.a)));
    return d;
  }

  /* ---------------- the "You chose" page ---------------- */
  function verdict(d, id, W) { try { return W.TallyHandover.build({ cols: d.sheet.cols, labels: d.sheet.labels, chosen: chosenOf(id, d.picks), options: {} }); } catch (e) { return null; } }
  function screen(d, an, kit) {
    const { tr, el, root: W } = kit, h = H(), id = (an && an.id) || d.test, P = d.picks, dash = '-', b = verdict(d, id, W), ok = !!b && b.ok === true, u = ok ? b.unit : null, many = d.many;
    const names = d.columns.map(q => q.name), blank = tr('Choose a column'), used = [P.cfX, P.cfY, P.cfZ].filter(Boolean);
    const xName = { logisticgrowth: tr('Time'), von_bertalanffy: tr('Age'), doseresponse: tr('Dose'), inhibition: tr('Substrate concentration') }[id] || tr('Number (x)');
    const yName = id === 'inhibition' ? tr('Rate') : tr('Response');
    const more = save => el('div', { 'data-design': 'curve' },
      h.sel(el, xName, 'cfX', P.cfX, h.opts(names, used, P.cfX), save, blank),
      id === 'inhibition' ? h.sel(el, tr('Inhibitor concentration'), 'cfZ', P.cfZ, h.opts(names, used, P.cfZ), save, blank) : null,
      h.sel(el, yName, 'cfY', P.cfY, h.opts(names, used, P.cfY), save, blank),
      id === 'curve-form' ? h.sel(el, tr('Curve'), 'cfForm', P.cfForm, FORMS.map(f => [f, tr(FORM_NAMES[f])]), save, tr('Choose')) : null,
      id === 'user_equation_fit' ? el('p', {}, el('label', { class: 'doeo' }, el('span', { text: tr('Equation (use x and parameter names of your own)') }), ' ',
        el('input', { type: 'text', 'data-field': 'cfEquation', 'aria-label': tr('Equation'), placeholder: 'a*exp(-k*x)+c', maxlength: String(EQ_MOST), value: P.cfEquation || '', onchange: e => { const v = e.currentTarget.value; save({ cfEquation: v.trim() ? v.slice(0, EQ_MOST) : null }); } }))) : null,
      id === 'user_equation_fit' ? h.txtBox(el, tr('Starting value of every parameter'), 'cfStarts', P.cfStarts, save, 'a = 8, k = 0.2, c = 1') : null);
    const heads = [xName].concat(id === 'inhibition' ? [tr('Inhibitor')] : [], [yName, many.charAt(0).toUpperCase() + many.slice(1)]);
    const cells = [P.cfX || dash].concat(id === 'inhibition' ? [P.cfZ || dash] : [], [P.cfY || dash, u ? h.whole(u.n) : dash]);
    const checks = [];
    if (b && !b.ok) { const t = W.TallyEngineAdapter ? W.TallyEngineAdapter.stopWords(b, tr, kit.PL().subj({})) : tr('This cannot be run yet.'); checks.push([false, t, h.rowId('run', t)]); }
    if (ok) {
      const t = tr('Each row is one reading; rows with the same number are replicates of one curve'); checks.push([true, t, h.rowId('unit', t)]);
      const left = u.leftMissing || 0; if (left) checks.push([true, tr('Rows left out for a missing value: {k}', { k: left }), h.rowId('left', 'l')]);
    }
    return { card: nameOf(id, tr), title: nameOf(id, tr), heads, cells, more, ready: ok, checks };
  }

  /* ---------------- the facts of a result ---------------- */
  const facts = (pr, T, unit) => { const g = (unit && unit.design) || {}; return { pr, T, unit: unit || {}, g, n: unit && fin(unit.n) ? unit.n : 0, rows: unit && fin(unit.rows) ? unit.rows : 0, left: unit && fin(unit.leftMissing) ? unit.leftMissing : 0 }; };
  const read = p => { const Rs = p.result; return facts(Rs.primary.result, Rs.primary.test, (Rs.handover && Rs.handover.unit) || {}); };
  const WARN = { weak_parameters: 'Some values are only weakly fixed by these data: their intervals reach zero or are open.', best_within_2_aic: 'Another model is within 2 AIC units of the best, so the data do not decide between them.',
    several_minima: 'Different starting values ended at different curves; the one closest to the data is reported.', join_interval_approximate_often_too_narrow: 'The interval of the join point is approximate and is often too narrow.',
    slope_interval_approximate_often_too_narrow: 'The interval of the slope is approximate and is often too narrow.', other_plateau_model_finds_no_plateau: 'The other plateau model finds no plateau in these data.',
    plateau_rests_on_one_x_level: 'The plateau rests on readings at one value only.', join_interval_reaches_beyond_largest_x: 'The interval of the join point reaches beyond the largest value measured.',
    join_on_a_measured_x_no_standard_error_for_the_join: 'The join point falls on a value that was measured, so it has no standard error.', equation_has_no_x: 'The equation does not contain x, so the curve is a constant.' };
  const KIND = { competitive: 'competitive', uncompetitive: 'uncompetitive', noncompetitive: 'noncompetitive', mixed: 'mixed' };

  /* the engine's own estimates, one list for every test: { name, est, se, lo, hi, how } (how: the interval's method) */
  const tLimits = (q, d) => ({ lo: Array.isArray(q.wald) ? q.wald[0] : d.lo, hi: Array.isArray(q.wald) ? q.wald[1] : d.hi });
  function parameters(pr, id) {
    const out = [];
    if (id === 'inhibition') {
      const m = (pr.models || []).find(q => q.model === pr.best); if (!m) return { list: [], how: '' };
      const prof = m.parameters.every(q => Array.isArray(q.profile) && q.profile.length === 2 && q.profile.every(fin) && q.profileState && q.profileState.every(s => s === 'value'));
      for (const q of m.parameters) { const w = prof ? q.profile : q.wald; out.push({ name: q.name, est: q.estimate, se: q.se, lo: Array.isArray(w) ? w[0] : NaN, hi: Array.isArray(w) ? w[1] : NaN }); }
      return { list: out, how: prof ? 'profile' : 'wald' };
    }
    if (id === 'logisticgrowth') {
      const prof = pr.parameters.every(q => Array.isArray(q.profile) && q.profile.every(fin) && q.profileState && q.profileState.every(s => s === 'value'));
      for (const q of pr.parameters) { const w = prof ? q.profile : q.wald; out.push({ name: q.name, est: q.estimate, se: q.se, lo: Array.isArray(w) ? w[0] : NaN, hi: Array.isArray(w) ? w[1] : NaN }); }
      return { list: out, how: prof ? 'profile' : 'wald' };
    }
    if (id === 'curve-form') { for (const nm of pr.parameters || []) { const w = pr.fit && pr.fit.wald && pr.fit.wald[nm]; out.push({ name: nm, est: pr.estimates[nm], se: pr.se[nm], lo: w ? w.lo : NaN, hi: w ? w.hi : NaN }); } return { list: out, how: 'wald' }; }
    if (id === 'user_equation_fit') { for (const nm of pr.parameters || []) { const w = pr.intervals && pr.intervals[nm]; out.push({ name: nm, est: pr.estimates[nm], se: pr.se[nm], lo: Array.isArray(w) ? w[0] : NaN, hi: Array.isArray(w) ? w[1] : NaN }); } return { list: out, how: 'wald' }; }
    if (id === 'linearplateau' || id === 'quadraticplateau') { for (const q of pr.parameters || []) { const w = Array.isArray(q.wald) ? q.wald : []; out.push({ name: q.name, est: q.estimate, se: q.se, lo: w[0], hi: w[1] }); } return { list: out, how: 'wald' }; }
    if (id === 'von_bertalanffy') { for (const nm of Object.keys(pr.estimates || {})) { const w = pr.intervals && pr.intervals[nm]; out.push({ name: nm, est: pr.estimates[nm], se: pr.se[nm], lo: w ? w.lower : NaN, hi: w ? w.upper : NaN }); } return { list: out, how: 'wald' }; }
    return { list: out, how: 'wald' };
  }
  const phi2 = v => { const w = ((v + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI; return w; };

  /* the curve of each fit as a function of x, from the engine's estimates only */
  function interp(xs, ys) {
    const pts = xs.map((v, i) => [v, ys[i]]).filter(q => fin(q[0]) && fin(q[1])).sort((a, b) => a[0] - b[0]), uniq = [];
    for (const q of pts) { const l = uniq[uniq.length - 1]; if (l && l[0] === q[0]) { l[1] = (l[1] * l[2] + q[1]) / (l[2] + 1); l[2]++; } else uniq.push([q[0], q[1], 1]); }
    return x => { if (!uniq.length) return NaN; if (x <= uniq[0][0]) return uniq[0][1]; if (x >= uniq[uniq.length - 1][0]) return uniq[uniq.length - 1][1];
      let lo = 0, hi = uniq.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (uniq[m][0] <= x) lo = m; else hi = m; }
      return uniq[lo][1] + (uniq[hi][1] - uniq[lo][1]) * (x - uniq[lo][0]) / (uniq[hi][0] - uniq[lo][0]); };
  }
  const formFn = (f, E) => ({
    EXP2: x => E.a1 * Math.exp(-E.k1 * x) + E.a2 * Math.exp(-E.k2 * x) + E.c, GAUSS: x => E.A * Math.exp(-((x - E.m) ** 2) / (2 * E.s * E.s)), LORENTZ: x => E.A / (1 + ((x - E.m) / E.w) ** 2),
    BOLTZMANN: x => E.bottom + (E.top - E.bottom) / (1 + Math.exp((E.V50 - x) / E.slope)), SEGLINE: x => (x < E.x0 ? E.y0 + E.s1 * (x - E.x0) : E.y0 + E.s2 * (x - E.x0)), SINE: x => E.base + E.A * Math.sin(2 * Math.PI * x / E.P + E.phi) }[f]);
  const inhFn = (kind, E, I) => ({ competitive: S => E.Vmax * S / (E.Km * (1 + I / E.Ki) + S), uncompetitive: S => E.Vmax * S / (E.Km + S * (1 + I / E.Ki)), noncompetitive: S => E.Vmax * S / ((E.Km + S) * (1 + I / E.Ki)),
    mixed: S => E.Vmax * S / (E.Km * (1 + I / E.Ki) + S * (1 + I / (E.alpha * E.Ki))) }[kind]);

  /* the tables, words, cautions and plot of a result; the one description used by the Result page, All the details and the Report */
  function model(x, tr) {
    const h = H(), { sig, p2, ciOf, lvlOf, lbl, withU, per, bare, unitIn, cnt, wrapU: wu } = h;
    const pr = x.pr, g = x.g, id = x.T, xN = bare(g.x), yN = bare(g.y), xu = unitIn(g.x), yu = unitIn(g.y), zN = bare(g.z || ''), zu = unitIn(g.z || ''), L = fin(pr.level) ? pr.level : 0.95, lvl = lvlOf(L, tr), nR = cnt(x.rows, '1 reading', '{n} readings', tr);
    const out = { words: [], tables: [], cautions: [], est: [], plot: { pts: [], curves: [], series: [], xlab: wu(xN, xu), ylab: wu(yN, yu), xlog: false, xIsLog: false, note: '' } };
    const pts = (series) => (g.points || []).slice(0, MOST_POINTS).map(q => ({ x: q[0], y: q[1], s: series ? q[2] : 0 }));
    if ((g.points || []).length > MOST_POINTS) out.plot.note = ' ' + tr('The first {m} of {k} readings are drawn.', { m: MOST_POINTS, k: g.points.length });
    const P = parameters(pr, id), by = Object.fromEntries(P.list.map(q => [q.name, q]));
    const head = [tr('Parameter'), tr('Estimate'), tr('SE'), lvl];
    const fmtCi = (q, f) => (q && fin(q.lo) && fin(q.hi) ? f(q.lo) + ' ' + tr('to') + ' ' + f(q.hi) : '');
    const row = (label, name, f) => { const q = by[name]; return q ? [label, (f || sig)(q.est), fin(q.se) ? (f || sig)(q.se) : '', fmtCi(q, f || sig)] : null; };
    const wc = (name, f) => { const q = by[name]; return q ? (f || sig)(q.est) + (fmtCi(q, f || sig) ? ' (' + lvl + ' ' + fmtCi(q, f || sig) + ')' : '') : ''; };
    const rowsOf = (spec) => spec.map(s => row(s[0], s[1], s[2])).filter(Boolean);
    const setCurve = (fn, params) => { out.plot.curves.push({ s: 0, kind: 'fn', fn, params: Object.fromEntries(Object.entries(params).filter(q => fin(q[1])).map(q => [safeKey(q[0]), q[1]])) }); };
    out.plot.pts = pts();
    const fitSrc = id === 'inhibition' ? ((pr.models || []).find(q => q.model === pr.best) || {}) : id === 'doseresponse' ? (pr.curve || {}) : pr;
    const fitRows = [[tr('Residual SD'), sig(fitSrc.sigma, 4)], [tr('Residual degrees of freedom'), String(fitSrc.df)]];
    if (id === 'inhibition') {
      const ms = pr.models || [], best = ms.find(q => q.model === pr.best), next = ms.find(q => q.status === 'ok' && q.model !== pr.best && fin(q.deltaAic));
      const mname = m => tr(KIND[m] ? KIND[m].charAt(0).toUpperCase() + KIND[m].slice(1) : String(m));
      if (best) {
        const bn = tr(KIND[best.model] || 'competitive');
        out.words.push(tr('Of four kinds of inhibition fitted to {n}, the {m} model fitted best (AIC {a}): Vmax is {v}, Km is {k} and Ki is {i} ({ci} {c}).', { n: nR, m: bn, a: sig(best.aic, 4), v: withU(by.Vmax.est, yu), k: withU(by.Km.est, xu), i: withU(by.Ki.est, zu), ci: lvl, c: fmtCi(by.Ki, sig) }));
        if (next) out.words.push(tr('The next best, the {m} model, has an AIC that is higher by {d}.', { m: tr(KIND[next.model]), d: sig(next.deltaAic, 3) }));
      }
      out.tables.push({ title: tr('Models compared'), head: [tr('Model'), tr('AIC'), tr('ΔAIC')], rows: ms.map(q => [mname(q.model), q.status === 'ok' && fin(q.aic) ? sig(q.aic, 4) : tr('not fitted'), q.status === 'ok' && fin(q.deltaAic) ? sig(q.deltaAic, 3) : '']) });
      if (best) {
        const spec = [[lbl('Vmax', yu), 'Vmax'], [lbl('Km', xu), 'Km'], [lbl('Ki', zu), 'Ki']].concat(by.alpha ? [['alpha', 'alpha']] : []);
        out.tables.push({ title: tr('Parameters of the {m} model', { m: tr(KIND[best.model]) }), head, rows: rowsOf(spec) });
        const levels = g.levels || [], E = Object.fromEntries(P.list.map(q => [q.name, q.est]));
        out.plot.series = levels.slice(0, 10).map(v => tr('{z} {v}', { z: zN || tr('Inhibitor'), v: sig(v) }));
        levels.slice(0, 10).forEach((v, j) => out.plot.curves.push({ s: j, kind: 'fn', fn: inhFn(best.model, E, v), params: Object.fromEntries(P.list.map(q => [safeKey(q.name), q.est])) }));
        out.plot.pts = pts(true).filter(q => q.s < 10);
        fitRows.unshift([tr('Model'), tr(KIND[best.model]) + ', ' + tr('chosen by the lowest AIC')]);
      }
      for (const w of pr.warnings || []) if (WARN[w]) out.cautions.push(tr(WARN[w]));
    } else if (id === 'logisticgrowth') {
      out.words.push(tr('A logistic curve was fitted to {n}: the ceiling is {A}, the growth rate is {k} and growth is fastest at {m} ({ci} {c}).', { n: nR, A: withU(by.A.est, yu), k: sig(by.k.est) + (xu ? ' per ' + xu : ''), m: sig(by.m.est) + (xu ? ' ' + xu : ''), ci: lvl, c: fmtCi(by.m, sig) }));
      out.tables.push({ title: tr('Fit'), head, rows: rowsOf([[lbl(tr('Ceiling, A'), yu), 'A'], [lbl(tr('Rate, k'), per(xu)), 'k'], [lbl(tr('Time of fastest growth, m'), xu), 'm']]), showTitle: false });
      const E = Object.fromEntries(P.list.map(q => [q.name, q.est])); setCurve(t => E.A / (1 + Math.exp(-E.k * (t - E.m))), E);
    } else if (id === 'curve-form') {
      const f = g.form, nmF = tr(FORM_NAMES[f] || f), E = pr.estimates || {};
      const lead = { EXP2: () => tr('A two-phase decay was fitted to {n}: the fast phase has a rate of {k1} and the slow phase a rate of {k2}, around a floor of {c}.', { n: nR, k1: sig(E.k1) + (xu ? ' per ' + xu : ''), k2: sig(E.k2) + (xu ? ' per ' + xu : ''), c: withU(E.c, yu) }),
        GAUSS: () => tr('A Gaussian peak was fitted to {n}: its height is {A}, at {m}, with a width (SD) of {s}.', { n: nR, A: withU(E.A, yu), m: withU(E.m, xu), s: withU(E.s, xu) }),
        LORENTZ: () => tr('A Lorentzian peak was fitted to {n}: its height is {A}, at {m}, with a half width at half height of {w}.', { n: nR, A: withU(E.A, yu), m: withU(E.m, xu), w: withU(E.w, xu) }),
        BOLTZMANN: () => tr('A Boltzmann curve was fitted to {n}: it goes from {b} to {t}, with its midpoint at {v} and a slope factor of {s}.', { n: nR, b: withU(E.bottom, yu), t: withU(E.top, yu), v: withU(E.V50, xu), s: withU(E.slope, xu) }),
        SEGLINE: () => tr('A line with one bend was fitted to {n}: the bend is at {x0}, the slope before it is {s1} and after it {s2}.', { n: nR, x0: withU(E.x0, xu), s1: sig(E.s1), s2: sig(E.s2) }),
        SINE: () => tr('A sine wave was fitted to {n}: its period is {P}, its amplitude {A} and its baseline {b}.', { n: nR, P: withU(E.P, xu), A: withU(E.A, yu), b: withU(E.base, yu) }) }[f];
      if (lead) out.words.push(lead());
      const LAB = { EXP2: [['a1', lbl(tr('Fast amplitude, a1'), yu)], ['k1', lbl(tr('Fast rate, k1'), per(xu))], ['a2', lbl(tr('Slow amplitude, a2'), yu)], ['k2', lbl(tr('Slow rate, k2'), per(xu))], ['c', lbl(tr('Floor, c'), yu)]],
        GAUSS: [['A', lbl(tr('Height, A'), yu)], ['m', lbl(tr('Centre, m'), xu)], ['s', lbl(tr('Width (SD), s'), xu)]], LORENTZ: [['A', lbl(tr('Height, A'), yu)], ['m', lbl(tr('Centre, m'), xu)], ['w', lbl(tr('Half width, w'), xu)]],
        BOLTZMANN: [['bottom', lbl(tr('Bottom'), yu)], ['top', lbl(tr('Top'), yu)], ['V50', lbl(tr('Midpoint, V50'), xu)], ['slope', lbl(tr('Slope factor'), xu)]],
        SEGLINE: [['y0', lbl(tr('Level at the bend, y0'), yu)], ['s1', lbl(tr('Slope before the bend, s1'), yu && xu ? yu + ' per ' + xu : '')], ['s2', lbl(tr('Slope after the bend, s2'), yu && xu ? yu + ' per ' + xu : '')], ['x0', lbl(tr('Bend, x0'), xu)]],
        SINE: [['base', lbl(tr('Baseline'), yu)], ['A', lbl(tr('Amplitude, A'), yu)], ['P', lbl(tr('Period, P'), xu)], ['phi', tr('Phase, phi (radians)')]] }[f] || [];
      const rows = LAB.map(([k, lab]) => { const q = by[k]; if (!q) return null; const ff = k === 'phi' ? p2 : sig; return [lab, ff(k === 'phi' ? phi2(q.est) : q.est), fin(q.se) ? ff(q.se) : '', q.lo !== undefined && fin(q.lo) && fin(q.hi) ? (k === 'phi' ? p2(phi2(q.lo)) + ' ' + tr('to') + ' ' + p2(phi2(q.hi)) : fmtCi(q, ff)) : '']; }).filter(Boolean);
      out.tables.push({ title: nmF, head, rows, showTitle: false });
      const fn = formFn(f, E); if (fn) setCurve(fn, E);
      fitRows.unshift([tr('Curve'), nmF + ': ' + String(pr.equation || '')]);
      for (const w of pr.warnings || []) if (WARN[w]) out.cautions.push(tr(WARN[w]));
    } else if (id === 'user_equation_fit') {
      const first = P.list.slice(0, 4).map(q => q.name + ' = ' + sig(q.est)).join(', ');
      out.words.push(tr('Your equation was fitted to {n}: {p}; R² is {r}.', { n: nR, p: first + (P.list.length > 4 ? ', ...' : ''), r: sig(pr.rSquared, 3) }));
      out.tables.push({ title: tr('Fit'), head, rows: P.list.map(q => [q.name, sig(q.est), fin(q.se) ? sig(q.se) : '', fmtCi(q, sig)]), showTitle: false });
      const fx = (g.points || []).map(q => q[0]), f = interp(Array.isArray(pr.fitted) && pr.fitted.length === fx.length ? fx : [], Array.isArray(pr.fitted) ? pr.fitted : []);
      setCurve(f, Object.fromEntries(P.list.map(q => [q.name, q.est])));
      fitRows.unshift([tr('Equation'), String(pr.equation || '')], [tr('R²'), sig(pr.rSquared, 3)]);
      for (const w of pr.warnings || []) if (WARN[w]) out.cautions.push(tr(WARN[w]));
    } else if (id === 'linearplateau' || id === 'quadraticplateau') {
      const lin = id === 'linearplateau', dv = pr.derived || {}, jp = dv.joinPoint || {}, pl = dv.plateau || {}, E = Object.fromEntries(P.list.map(q => [q.name, q.est])), wcd = (d, u) => (fin(d.estimate) ? sig(d.estimate) + (u ? ' ' + u : '') : '');
      const ci = d => (Array.isArray(d.wald) && d.wald.every(fin) ? sig(d.wald[0]) + ' ' + tr('to') + ' ' + sig(d.wald[1]) : '');
      out.words.push(lin ? tr('A straight line that bends into a plateau was fitted to {n}: the response rises by {b} per unit of {x} up to {c} ({ci} {cc}) and then stays at {p} ({ci2} {pc}).', { n: nR, b: withU(E.b, yu), x: xN || tr('the number'), c: wcd(jp, xu), ci: lvl, cc: ci(jp), p: wcd(pl, yu), ci2: lvl, pc: ci(pl) })
        : tr('A curve that bends into a plateau was fitted to {n}: the response stops rising at {c} ({ci} {cc}) and stays at {p} ({ci2} {pc}).', { n: nR, c: wcd(jp, xu), ci: lvl, cc: ci(jp), p: wcd(pl, yu), ci2: lvl, pc: ci(pl) }));
      const rows = rowsOf(lin ? [[lbl(tr('Intercept, a'), yu), 'a'], [lbl(tr('Slope, b'), yu && xu ? yu + ' per ' + xu : ''), 'b'], [lbl(tr('Join point, c'), xu), 'c']] : [[lbl(tr('Intercept, a'), yu), 'a'], [lbl(tr('Linear term, b'), yu && xu ? yu + ' per ' + xu : ''), 'b'], [lbl(tr('Quadratic term, q'), yu && xu ? yu + ' per ' + xu + '²' : ''), 'q']]);
      const dRow = (label, d) => [label, fin(d.estimate) ? sig(d.estimate) : '', fin(d.se) ? sig(d.se) : '', ci(d)];
      if (!lin) rows.push(dRow(lbl(tr('Join point'), xu), jp));
      rows.push(dRow(lbl(tr('Plateau'), yu), pl));
      out.tables.push({ title: tr('Fit'), head, rows, showTitle: false });
      const c = lin ? E.c : jp.estimate;
      setCurve(lin ? t => (t < c ? E.a + E.b * t : E.a + E.b * c) : t => (t < c ? E.a + E.b * t + E.q * t * t : E.a - E.b * E.b / (4 * E.q)), Object.assign({}, E, { plateau: pl.estimate }));
      for (const w of pr.warnings || []) if (WARN[w]) out.cautions.push(tr(WARN[w]));
    } else if (id === 'von_bertalanffy') {
      const E = pr.estimates || {};
      out.words.push(tr('A von Bertalanffy curve was fitted to {n}: the final size (Linf) is {l} ({ci} {c}), the growth coefficient (K) is {k} and the size would be zero at {t}.', { n: nR, l: withU(E.Linf, yu), ci: lvl, c: fmtCi(by.Linf, sig), k: sig(E.K) + (xu ? ' per ' + xu : ''), t: withU(E.t0, xu) }));
      out.tables.push({ title: tr('Fit'), head, rows: rowsOf([[lbl('Linf', yu), 'Linf'], [lbl('K', per(xu)), 'K'], [lbl('t0', xu), 't0']]), showTitle: false });
      setCurve(t => E.Linf * (1 - Math.exp(-E.K * (t - E.t0))), E);
      for (const w of pr.warnings || []) if (WARN[w]) out.cautions.push(tr(WARN[w]));
    } else {   /* doseresponse */
      const cv = pr.curve || {}, E = cv.reportable === true && cv.estimates ? cv.estimates : null, S = cv.se || {}, ed = pr.effect || {}, edCi = Array.isArray(ed.ci) ? ed.ci.map(c => (c && c.state === 'value' ? c.value : NaN)) : [];
      const reported = !!E && fin(ed.estimate) && edCi.length === 2 && edCi.every(fin), cons = (pr.comparisons && pr.comparisons.contrasts) || [], nSig = cons.filter(q => fin(q.pDunnett) && q.pDunnett < 0.05).length;
      out.plot.xlog = true; out.plot.fourpl = true;
      if (reported) {
        out.words.push(tr('A four-parameter curve was fitted to {n}: half of the change between its two plateaus is reached at {e} (ED50; {ci} {c}).', { n: nR, e: withU(ed.estimate, xu), ci: lvl, c: sig(edCi[0]) + ' ' + tr('to') + ' ' + sig(edCi[1]) }));
      } else out.words.push(tr('A four-parameter curve was fitted to {n}, but no ED50 is reported: the data do not pin it down, so its interval has no end on at least one side.', { n: nR }));
      if (cons.length) out.words.push(nSig ? tr('Of the {m} doses, {k} differ from the zero dose (Dunnett, adjusted P < 0.05).', { k: nSig, m: cons.length }) : tr('No dose was shown to differ from the zero dose (Dunnett, adjusted P of 0.05 or more).'));
      if (E) {
        const low = E.b < 0 ? 'c' : 'd', high = E.b < 0 ? 'd' : 'c', rows = [];
        if (reported) rows.push([lbl('ED50', xu), sig(ed.estimate), fin(S.e) ? sig(S.e) : '', sig(edCi[0]) + ' ' + tr('to') + ' ' + sig(edCi[1])]);
        rows.push([lbl(tr('Plateau at low doses'), yu), sig(E[low]), fin(S[low]) ? sig(S[low]) : '', ''], [lbl(tr('Plateau at high doses'), yu), sig(E[high]), fin(S[high]) ? sig(S[high]) : '', ''], [tr('Slope, b'), sig(E.b), fin(S.b) ? sig(S.b) : '', '']);
        out.tables.push({ title: tr('Fit'), head, rows, showTitle: false });
      }
      if (cons.length) out.tables.push({ title: tr('Each dose against the zero dose (Dunnett)'), head: [lbl(tr('Dose'), xu), lbl(tr('Difference'), yu), tr('Simultaneous 95% CI'), tr('Adjusted P')],
        rows: cons.map(q => [sig(q.of[0]), sig(q.estimate), Array.isArray(q.simultaneousCi) ? sig(q.simultaneousCi[0]) + ' ' + tr('to') + ' ' + sig(q.simultaneousCi[1]) : '', fin(q.pDunnett) ? R.P.text(q.pDunnett, q.pDunnettShown, q.belowFloor) : '']) });
      else if (pr.comparisons && pr.comparisons.reason === 'no_zero_dose') out.cautions.push(tr('There is no zero dose, so no dose is compared with it.'));
      const lof = (pr.checks || []).find(q => q.id === 'lack_of_fit'), sw = (pr.checks || []).find(q => q.id === 'residual_shape'), pT = q => R.P.eq(q.p);
      if (lof && fin(lof.p)) out.cautions.push((lof.outcome === 'lack_of_fit' ? tr('The curve does not follow the mean response at each dose, so its ED50 may mislead') : tr('A lack of fit to the mean response at each dose could not be shown')) + ' (F(' + lof.df[0] + ', ' + lof.df[1] + ') = ' + sig(lof.value, 3) + ', ' + pT(lof) + ').');
      if (sw && fin(sw.value)) out.cautions.push((sw.outcome === 'no_departure' ? tr('The residuals are consistent with a normal distribution') : tr('The residuals depart from a normal distribution')) + ' (' + tr('Shapiro-Wilk') + ' W = ' + sig(sw.value, 3) + ', ' + pT(sw) + ').');
      if (E) fitRows.unshift([tr('Curve'), tr('y = c + (d − c) / (1 + exp(b (ln x − ln ED50)))')]);
      out.plot.fp = { est: E, ed: reported ? { estimate: ed.estimate, ci: edCi } : null };
    }
    out.est = fitRows.concat([[tr('Intervals'), tr(P.how === 'profile' ? 'profile likelihood' : id === 'doseresponse' ? 'profile likelihood (ED50)' : 'Wald, from the standard error and the t distribution')]]);
    if (pr.caution && WARN[pr.caution] && !out.cautions.includes(tr(WARN[pr.caution]))) out.cautions.push(tr(WARN[pr.caution]));
    if (x.left) out.cautions.push(tr('Rows left out for a missing value: {k}.', { k: x.left }));
    return out;
  }
  const drawable = x => !!x.pr && x.pr.ok === true && (g => Array.isArray(g.points) && g.points.length > 0)(x.g);

  /* ---------------- the figure ---------------- */
  /* the dose-response curve is drawn by the figure of families/fourpl.js (its dose axis on a log scale, the ED50 and its interval), the rest by the plot of families/receptor.js */
  function svgOf(x, m, tr) {
    if (x.T === 'doseresponse') {
      const F = R.of('fourpl'), g = x.g, ed = m.plot.fp.ed, E = m.plot.fp.est;
      if (!F || !F.chart || !F.facts) return '';
      const split = (full, nm) => ({ full: String(full || nm), name: nm, unit: H().unitIn(full) });
      const fx = F.facts({ curve: { reportable: !!E, estimates: E || undefined, se: x.pr.curve && x.pr.curve.se }, effect: { reported: !!ed, estimate: ed && ed.estimate, ci: ed && ed.ci }, counts: { total: x.rows }, checks: [] }, split(g.x, H().bare(g.x)), split(g.y, H().bare(g.y)), 2,
        (g.points || []).slice(0, MOST_POINTS).map(q => ({ x: q[0], y: q[1] })), () => '');
      return F.chart(fx, tr) || '';
    }
    return RC().plotSvg(m, tr);
  }
  function capOf(x, m, tr) {
    const P = m.plot, n = H().whole(x.rows), note = P.note || '';
    if (x.T === 'inhibition') return tr('Rate against substrate concentration (dots, n = {n}) with the curve of the best model at each inhibitor concentration (lines).', { n }) + note;
    if (x.T === 'doseresponse') return tr('Response against dose, on a log scale (dots, n = {n}) with the fitted curve (line).', { n }) + (P.fp && P.fp.ed ? ' ' + tr('Dashed line: the ED50; shaded: its 95% CI.') : '') + note;
    return tr('Readings (dots, n = {n}) with the fitted curve (line).', { n }) + note;
  }
  function figure(x, kit) {
    const { el, tr } = kit;
    if (!drawable(x)) return el('p', { class: 'later-note', text: tr('The figure could not be drawn.') });
    const m = model(x, tr), svg = svgOf(x, m, tr);
    if (!svg) return el('p', { class: 'later-note', text: tr('The figure could not be drawn.') });
    return el('figure', { class: 'rfig' }, el('div', { class: 'svgbox', svg }), el('figcaption', {}, el('b', { text: tr('Figure 1.') + ' ' }), capOf(x, m, tr)), kit.editLink());
  }

  /* ---------------- the Result page ---------------- */
  function view(p, kit) {
    const { el, tr } = kit, h = H(), x = read(p), m = model(x, tr);
    return { words: m.words, table: el('div', {}, ...m.tables.map(t => h.tableEl(el, t, m.tables.length > 1)), ...h.checkList(el, tr, m.cautions)), figure: figure(x, kit) };
  }
  const HOW = {
    inhibition: 'Nonlinear least squares of the rate on substrate and inhibitor together for four models (competitive, uncompetitive, noncompetitive, mixed), ranked by AIC; standard errors from s² (J′J)⁻¹, intervals by profile likelihood where found and else by Wald t limits (Copeland 2000)',
    logisticgrowth: 'Nonlinear least squares of A / (1 + exp(−k (t − m))); standard errors from s² (J′J)⁻¹ and profile-likelihood intervals',
    'curve-form': 'Nonlinear least squares of the chosen curve on the readings as measured, from several starting values; standard errors from s² (J′J)⁻¹ and Wald t intervals on n minus the number of parameters degrees of freedom',
    user_equation_fit: 'Levenberg-Marquardt least squares of the equation you typed, from your starting values, with exact derivatives; the equation is read by a fixed parser and never run as code; standard errors from s² (J′J)⁻¹ and Wald t intervals (Bates and Watts 1988)',
    linearplateau: 'Nonlinear least squares of a + b x below the join point c and a + b c from c on, the join point searched over the range first; the plateau by the delta method; Wald t intervals, approximate for the join point',
    quadraticplateau: 'Nonlinear least squares of a + b x + q x² below the join point c = −b / (2q) and a − b² / (4q) from c on; the join point and plateau by the delta method; Wald t intervals, approximate for the join point',
    von_bertalanffy: 'Nonlinear least squares of Linf (1 − exp(−K (t − t0))) (von Bertalanffy 1938); standard errors from s² (J′J)⁻¹ and Wald t intervals on n minus 3 degrees of freedom',
    doseresponse: 'Nonlinear least squares of a four-parameter log-logistic curve; the ED50 with a profile-likelihood interval; each dose against the zero dose by Dunnett\'s test in a one-way model; lack of fit and the shape of the residuals checked' };
  function details(p, kit) {
    const { el, tr, trn, kv } = kit, x = read(p), g = x.g, id = x.T, m = model(x, tr);
    const rows = [[tr('Method'), tr(HOW[id])], [tr('Rows from'), tr('the datasheet')]];
    if (id === 'inhibition') rows.push([tr('Substrate concentration'), g.x], [tr('Inhibitor concentration'), g.z], [tr('Rate'), g.y]);
    else rows.push([id === 'doseresponse' ? tr('Dose') : tr('Number (x)'), g.x], [tr('Response'), g.y]);
    if (id === 'curve-form') rows.push([tr('Curve'), tr(FORM_NAMES[g.form] || '')]);
    if (id === 'user_equation_fit') rows.push([tr('Equation'), g.equation], [tr('Starting values'), Object.entries(g.starts || {}).map(q => q[0] + ' = ' + q[1]).join(', ')]);
    return { died: false, unit: tr('Reading'), data: [], test: [el('h3', { text: tr('Method') }), kv(rows), el('h3', { text: tr('Estimate') }), kv(m.est)].concat(m.cautions.length ? [el('h3', { text: tr('Checks') }), el('ul', { class: 'chk' }, m.cautions.map(t => el('li', { text: t })))] : []),
      analysed: trn(x.n, '1 reading', '{n} readings'), entered: fin(x.unit.rows) ? trn(x.unit.rows + x.left, '1 reading', '{n} readings') : undefined };
  }

  /* ---------------- the report ---------------- */
  function ofReport(c, kit) { const m = c.measures[0], r = kit.R(c, m); return Object.assign(facts(r.primary.result, r.primary.test, r.unit || {}), { mm: m }); }
  const reportDoc = {
    unitWords(c, kit) { return { one: kit.tr('reading'), many: kit.tr('readings') }; },
    methodSentence(c, kit, version) {
      const tr = kit.tr, v = { t: version }, w = { inhibition: 'Four kinds of enzyme inhibition were fitted to the rates together', logisticgrowth: 'A logistic growth curve was fitted', 'curve-form': 'A named curve was fitted', user_equation_fit: 'A user-defined equation was fitted',
        linearplateau: 'A linear-plateau model was fitted', quadraticplateau: 'A quadratic-plateau model was fitted', von_bertalanffy: 'A von Bertalanffy growth curve was fitted', doseresponse: 'A four-parameter dose-response curve was fitted' }[c.test];
      return version ? tr(w + ' in Tally {t}.', v) : tr(w + ' in Tally.');
    },
    results(c, kit) {
      const { tr } = kit, x = ofReport(c, kit), m = model(x, tr), notes = m.cautions;
      return { tables: m.tables.map(t => ({ title: t.title, columns: t.head.map(H().wrapHead), rows: t.rows })), paragraphs: [kit.bound(m.words.join(' '))].concat(notes, [tr('How the test was chosen, the checks and the methods are in the supplementary information.')]), screenOnly: [notes.length + 1] };
    },
    unitSentence(c, kit) { return kit.tr('Each row is one reading; readings at one number are replicates of the same curve.'); },
    question(c, kit) { const tr = kit.tr; return { inhibition: tr('Which kind of inhibition fits best, and what are its constants'), logisticgrowth: tr('How large the response grows, how fast, and when growth is fastest'), 'curve-form': tr('The parts of the curve that follows the readings'),
      user_equation_fit: tr('The parameters of the equation'), linearplateau: tr('Where the response stops rising and at what level'), quadraticplateau: tr('Where the response stops rising and at what level'), von_bertalanffy: tr('The final size, the growth coefficient and the starting age'),
      doseresponse: tr('The dose that gives half of the change, and which doses differ from the zero dose') }[c.test] || ''; },
    groupsUnit(c, kit) { const x = ofReport(c, kit); return H().cnt(x.rows, '1 reading', '{n} readings', kit.tr); },
    methodsFirst(c, kit) { const x = ofReport(c, kit); return kit.rich('{t}', { t: H().cnt(x.rows, '1 reading was read.', '{n} readings were read.', kit.tr) }); },
    usedSentence(c, kit) { const x = ofReport(c, kit); return x.left ? (x.rows === 1 ? kit.tr('1 row with all the values chosen was used.') : kit.tr('{n} rows with all the values chosen were used.', { n: x.rows })) : kit.tr('Every row with all the values chosen was used.'); },
    missingLine(c, kit) { const x = ofReport(c, kit); return x.left ? (x.left === 1 ? kit.tr('1 row was left out because a value was missing; nothing was filled in or estimated.') : kit.tr('{k} rows were left out because a value was missing; nothing was filled in or estimated.', { k: x.left })) : kit.tr('None: every row had all the values chosen, and all were used.'); },
    figure(c, kit) { const x = ofReport(c, kit); return { label: kit.tr('Figure 1.'), caption: drawable(x) ? capOf(x, model(x, kit.tr), kit.tr) : kit.tr('No figure could be drawn.') }; },
    methodName(c, { tr }) { return nameOf(c.test, tr); },
    testRow(c, kit) { return kit.tr(HOW[ofReport(c, kit).T]); },
    checkRows(c, kit) { const { tr, row } = kit, x = ofReport(c, kit); return [row(tr('Independence'), tr('Each reading is taken as independent, with errors of one spread'))].concat(model(x, tr).cautions.map(t => row(tr('Caution'), t))); },
    effectRows(c, kit) { return model(ofReport(c, kit), kit.tr).est.map(r => kit.row(r[0], r[1])); },
    draw(inp, pageW, kit) {
      const { tr } = kit, m = inp.plan.measures[0], r = m && inp.results[m.key], pr = r && r.primary && r.primary.result;
      if (!pr || !pr.ok || !IDS.includes(r.primary.test)) return { ok: false, none: true, reason: tr('no figure is drawn for this test') };
      const x = facts(pr, r.primary.test, r.unit || {});
      if (!drawable(x)) return { ok: false, reason: tr('no figure is drawn for this test') };
      const svg = svgOf(x, model(x, tr), tr), vb = /viewBox="0 0 (\d+) (\d+)"/.exec(svg || '');
      if (!vb) return { ok: false, reason: tr('no figure is drawn for this test') };
      const w = Math.min(pageW, 130), h = Math.round(w * vb[2] / vb[1] * 10) / 10;
      return { ok: true, svg: svg.replace('<svg viewBox', '<svg width="' + w + 'mm" height="' + h + 'mm" viewBox'), page: { w, h } };
    },
  };

  R.register({ id: 'curveforms', tests: TESTS, names: NAMES, fits, runs, view, details, input, perUnit, plans, named, planWords, planCompares, planCount, plannedAs, asks, gather, screen, reportDoc, listOnly: true, unitOfPlan: true, model, svgOf, helpers: { codeOf, FORMS } });
})(typeof window !== 'undefined' ? window : globalThis);
