// IC50 rules and curve tests, each picked from the list (listOnly; job stats-g10-s3, 14 Dec 2026; rows 10.2, 10.11, 10.24 and 10.25 of docs/STATS-LIST.md):
//   ic50-rules          which IC50 a dose-response curve allows: the counts of concentrations on each side of the bend points and of the response asked for (engine door ic50-rules)
//   ic50-relative       the relative IC50, half way between the curve's own plateaus, with a profile-likelihood interval (engine door ic50-relative)
//   ic50-absolute       the absolute IC50, where the curve crosses a response the user states, with a delta-method interval (engine door ic50-absolute)
//   ic50-across-runs    the geometric mean IC50 and the mean pIC50 over runs (engine door ic50-across-runs)
//   curve-parameter-test  one parameter of a fitted curve against a value the user states: profile likelihood F test, Wald t test, profile interval (engine door curve-parameter-test)
//   curve_residual_tests  the runs test and the lack-of-fit test of a fitted curve (engine door curve_residual_tests)
//   curve_robust        a robust (Lorentzian) fit, outliers flagged by ROUT, and the least-squares fit to the readings kept (engine door curve_robust)
//   curve_poisson       a curve fitted to counts by Poisson likelihood, with an exposure if given (engine door curve_poisson)
// The bend-point rule of the relative IC50 rests on a constant (4.6805) not yet checked against its paper (Q89): every screen that uses it says it is provisional.
// One screen shape for the eight: a plain-words lead, a table, and a figure whose plotted values are the table's. The hand-over (handover.js g10dFamily) reads named columns and typed text; every column, choice and number
// is the user's, never read from the data or defaulted. The curve drawn for the IC50 screens comes from the engine's own least-squares fit of the same curve (door curve_residual_tests), so no curve is worked out here.
// Numbers come only from the engine. The plot is that of families/receptor.js (plotSvg). Decisions: docs/jobs/g10-s3/DECISIONS.md. MIT License, Copyright (c) 2026 Daniel Brady.
(function (root) {
  'use strict';
  const R = root.TallyResultFamilies || (typeof module === 'object' && module.exports && typeof require === 'function' ? require('./registry.js') : null);
  if (!R) return;
  const V = { input: { kind: 'variables' }, extra: [], report: true };
  const IDS = ['ic50-rules', 'ic50-relative', 'ic50-absolute', 'ic50-across-runs', 'curve-parameter-test', 'curve_residual_tests', 'curve_robust', 'curve_poisson'];
  const TESTS = Object.fromEntries(IDS.map(id => [id, V]));
  const NAMES = { 'ic50-rules': 'IC50 reporting rules', 'ic50-relative': 'Relative IC50', 'ic50-absolute': 'Absolute IC50', 'ic50-across-runs': 'IC50 across runs', 'curve-parameter-test': 'A curve parameter against a stated value',
    curve_residual_tests: 'Residual tests of a curve', curve_robust: 'Robust curve fit with outliers', curve_poisson: 'Curve fitted to counts (Poisson)' };
  const IC = ['ic50-rules', 'ic50-relative', 'ic50-absolute'], CURVE = IC.concat(['curve-parameter-test']);
  const FORM_NAMES = { LL4: 'Four-parameter logistic (LL4)', LL3: 'Three-parameter logistic, bottom at 0 (LL3)', LL5: 'Five-parameter logistic (LL5)', MM: 'Michaelis-Menten', HILL: 'Hill equation', EXP: 'Exponential', EXP3: 'Exponential with a floor',
    RISE: 'Rise to a maximum', GOMPERTZ: 'Gompertz', LOGISTIC: 'Logistic', LINE: 'Straight line', LOGX: 'Line on ln x', POWER: 'Power', GAUSS: 'Gaussian peak', LORENTZ: 'Lorentzian peak' };
  const FORM_PARAMS = { LL4: ['b', 'c', 'd', 'e'], LL3: ['b', 'd', 'e'], LL5: ['b', 'c', 'd', 'e', 'f'], MM: ['Vm', 'K'], HILL: ['Vmax', 'K', 'n'], EXP: ['a', 'k'], EXP3: ['a', 'k', 'c'], RISE: ['A', 'k'], GOMPERTZ: ['A', 'k', 'm'], LOGISTIC: ['A', 'k', 'm'],
    LINE: ['a', 'b'], LOGX: ['a', 'b'], POWER: ['a', 'b'], GAUSS: ['A', 'm', 's'], LORENTZ: ['A', 'm', 'w'] };
  const FORMS = Object.keys(FORM_PARAMS), IC_FORMS = ['LL4', 'LL3', 'LL5'];
  const UNITS = [['M', 'M'], ['mM', 'mM'], ['uM', 'µM'], ['nM', 'nM'], ['pM', 'pM'], ['fM', 'fM']], UNIT_EXP = { M: 0, mM: -3, uM: -6, nM: -9, pM: -12, fM: -15 }, shownUnit = u => (u === 'uM' ? 'µM' : u);
  const MOST_POINTS = 600, TYPED_MOST = 200;
  const fin = v => typeof v === 'number' && Number.isFinite(v);
  const rec = v => v !== null && typeof v === 'object' && !Array.isArray(v);
  const RC = () => { const f = R.of('schild'); return f && f.helpers ? f : null; };   /* the receptor family: its plot, its sheet reader and its small helpers (loaded after this file, so looked up when used) */
  const H = () => RC().helpers;
  const CF = () => { const f = R.of('inhibition'); return f && f.helpers ? f.helpers : null; };
  const nameOf = (id, tr) => (NAMES[id] ? tr(NAMES[id]) : '');

  /* the curves as functions of x, from the engine's own estimates only (the equations are those the engine reports) */
  const FN = { LL4: E => x => E.c + (E.d - E.c) / (1 + Math.pow(x / E.e, E.b)), LL3: E => x => E.d / (1 + Math.pow(x / E.e, E.b)), LL5: E => x => E.c + (E.d - E.c) / Math.pow(1 + Math.pow(x / E.e, E.b), E.f),
    MM: E => x => E.Vm * x / (E.K + x), HILL: E => x => E.Vmax * Math.pow(x, E.n) / (Math.pow(E.K, E.n) + Math.pow(x, E.n)), EXP: E => x => E.a * Math.exp(E.k * x), EXP3: E => x => E.c + E.a * Math.exp(E.k * x), RISE: E => x => E.A * (1 - Math.exp(-E.k * x)),
    GOMPERTZ: E => x => E.A * Math.exp(-Math.exp(-E.k * (x - E.m))), LOGISTIC: E => x => E.A / (1 + Math.exp(-E.k * (x - E.m))), LINE: E => x => E.a + E.b * x, LOGX: E => x => E.a + E.b * Math.log(x), POWER: E => x => E.a * Math.pow(x, E.b),
    GAUSS: E => x => E.A * Math.exp(-Math.pow(x - E.m, 2) / (2 * E.s * E.s)), LORENTZ: E => x => E.A / (1 + Math.pow((x - E.m) / E.w, 2)) };
  const curveFn = (form, E) => (FN[form] && rec(E) ? FN[form](E) : null);
  const safeKey = k => String(k).replace(/[^A-Za-z0-9_]/g, '');

  /* the engine's refusals, under the codes the adapter words (engine-adapter.js); an unknown code is a failed fit, never a raw code */
  const REASONS = { too_few_concentrations_beyond_bend: 'ct_no_bend', too_few_concentrations_each_side_of_response: 'ct_no_sides', curve_does_not_reach_response: 'ct_not_reached', outside_tested_concentrations: 'ct_outside', fixed_plateaus: 'ct_fixed_plateaus',
    unit_not_molar: 'ct_unit_not_molar', unit_needed: 'ct_unit_missing', value_not_positive: 'ct_value_not_positive', several_values_per_run: 'ct_several_runs', unknown_parameter: 'ct_param_unknown', mean_not_positive: 'ct_mean_not_positive',
    counts_not_whole: 'ct_counts_whole', all_zero: 'ct_all_zero', bad_exposure: 'ct_bad_exposure', robust_spread_zero: 'ct_robust_spread', form_not_offered: 'ct_form_not_offered', not_a_dose_response_fit: 'ct_form_not_offered',
    parameter_needed: 'ct_param_missing', value_needed: 'ct_value_missing', model_needed: 'ct_form_missing', form_missing: 'ct_form_missing', bad_q: 'ct_q_missing', missing_values: 'cf_layout', not_numeric: 'cf_layout', bad_data: 'cf_layout', not_a_number: 'cf_layout',
    no_covariance: 'cf_not_identifiable', estimate_not_finite: 'cf_fit_failed', not_available: 'cf_fit_failed', bad_level: 'cf_layout', bad_option: 'cf_layout' };
  const codeOf = r => { const k = String(r == null ? '' : r).replace(/-/g, '_'); if (REASONS[k]) return REASONS[k]; const f = CF() && CF().codeOf; return f ? f(r) : 'cf_fit_failed'; };
  async function runs(A, id, input, options, unit, call) {
    const primary = Object.assign(await call(A, id, input, options || {}), { test: id }), q = primary.result;
    if (q && q.ok === false) primary.result = Object.assign({}, q, { reason: codeOf(q.reason), engineReason: q.reason });
    else if (q && q.ok === true && CURVE.includes(id) && rec(input) && typeof input.model === 'string') {   /* the curve to draw: the engine's own least-squares fit of the same curve */
      const f = await call(A, 'curve_residual_tests', { form: input.model, x: input.x, y: input.y }, { level: options && options.level });
      primary.curve = f && f.result && f.result.ok === true ? { form: input.model, estimates: f.result.estimates } : null;
    }
    return { primary, robustness: [], power: null, means: [] };
  }
  function fits(id, input) {
    if (!rec(input)) return 'test_not_in_adapter';
    if (id === 'ic50-across-runs') return Array.isArray(input.values) ? null : 'test_not_in_adapter';
    return Array.isArray(input.x) && Array.isArray(input.y) ? null : 'test_not_in_adapter';
  }
  const input = b => ({ groups: [{ name: ((b.unit && b.unit.design && b.unit.design.y) || ''), values: [] }], missing: [{ name: '', count: 0 }] });
  const perUnit = () => 1;
  const plans = c => (c.factors === 'one' || !c.factors) && !c.summary && !c.slope && !c.start && !c.sexWithin && !c.log && !c.reps && !c.period && !c.mixed && !c.family;
  const named = (id, c) => [String((c && c.name) || '')];
  const PLAN = { 'ic50-rules': 'Which IC50 the data allow you to report, from the concentrations on each side of the bend points', 'ic50-relative': 'The concentration half way between the two plateaus of the curve, with an interval',
    'ic50-absolute': 'The concentration at which the curve crosses the response you state, with an interval', 'ic50-across-runs': 'The geometric mean IC50 and the mean pIC50 over runs, with intervals',
    'curve-parameter-test': 'Whether one parameter of the fitted curve differs from the value you state, with its interval', curve_residual_tests: 'Whether the curve follows the readings, by the runs test and the test of lack of fit',
    curve_robust: 'The outliers among the readings and the curve fitted without them', curve_poisson: 'The parameters of a curve fitted to counts, with intervals and a check for overdispersion' };
  const planWords = (id, o, tr) => (PLAN[id] ? tr(PLAN[id]) : '');
  const planCompares = () => ({ control: '', pairs: 1 });
  const planCount = (id, o, tr) => ({ level: tr('{l}% intervals', { l: String(Number(((1 - o.alpha) * 100).toPrecision(3))) }), comparisons: id === 'curve-parameter-test' ? tr('One parameter against one value') : tr('The results of one curve') });
  const ASKS = ['g11_no_rows', 'g9_column_gone', 'g9_roles_repeat', 'g9_no_rows', 'ct_x_missing', 'ct_y_missing', 'ct_form_missing', 'ct_unit_missing', 'ct_resp_missing', 'ct_typed_number', 'ct_param_missing', 'ct_value_missing', 'ct_q_missing'];
  const asks = code => ASKS.includes(code);
  const plannedAs = (an, pr) => !!pr && pr.ok === true && !!an && pr.analysis === an.id;

  /* ---------------- the picks ---------------- */
  const NAMEP = ['ctX', 'ctY', 'ctW'], TEXTP = ['ctResp', 'ctValue'];
  const picked = c => { const h = H(), P = {}; for (const k of NAMEP) P[k] = h.nameOne(c[k]); for (const k of TEXTP) P[k] = typeof c[k] === 'string' && c[k].trim() && c[k].length <= TYPED_MOST ? c[k] : '';
    P.ctForm = FORMS.includes(c.ctForm) ? c.ctForm : ''; P.ctParam = P.ctForm && FORM_PARAMS[P.ctForm].includes(c.ctParam) ? c.ctParam : ''; P.ctUnit = UNITS.some(u => u[0] === c.ctUnit) ? c.ctUnit : ''; P.ctQ = c.ctQ === '1' || c.ctQ === '5' ? c.ctQ : ''; return P; };
  const chosenOf = (id, P) => { const o = { id, factors: 'one', k: 0 }; for (const k of Object.keys(P)) if (P[k] !== '' && P[k] !== undefined) o[k] = P[k]; return o; };

  /* ---------------- the datasheet ---------------- */
  function gather(ctx, kit) {
    const d = RC().gather(ctx, kit), h = H();
    d.picks = picked(Object.assign({}, ctx.picks || {}, h.choiceOf(ctx.a)));
    return d;
  }

  /* ---------------- the "You chose" page ---------------- */
  function verdict(d, id, W) { try { return W.TallyHandover.build({ cols: d.sheet.cols, labels: d.sheet.labels, chosen: chosenOf(id, d.picks), options: {} }); } catch (e) { return null; } }
  const xWord = (id, tr) => (id === 'ic50-across-runs' ? tr('IC50 of each run') : CURVE.includes(id) ? tr('Concentration') : tr('Number (x)'));
  const yWord = (id, tr) => (id === 'curve_poisson' ? tr('Count') : tr('Response'));
  function screen(d, an, kit) {
    const { tr, el, root: W } = kit, h = H(), id = (an && an.id) || d.test, P = d.picks, dash = '-', b = verdict(d, id, W), ok = !!b && b.ok === true, u = ok ? b.unit : null, many = d.many;
    const names = d.columns.map(q => q.name), blank = tr('Choose a column'), used = [P.ctX, P.ctY, P.ctW].filter(Boolean), runs_ = id === 'ic50-across-runs', ic = IC.includes(id), forms = ic ? IC_FORMS : FORMS;
    const xName = xWord(id, tr), yName = yWord(id, tr);
    const formSel = save => h.sel(el, tr('Curve'), 'ctForm', P.ctForm, forms.map(f => [f, tr(FORM_NAMES[f])]), id === 'curve-parameter-test' ? (v => save(Object.assign({}, v, { ctParam: null }))) : save, tr('Choose'));
    const more = save => el('div', { 'data-design': 'curve' },
      h.sel(el, xName, 'ctX', P.ctX, h.opts(names, used, P.ctX), save, blank),
      runs_ ? null : h.sel(el, yName, 'ctY', P.ctY, h.opts(names, used, P.ctY), save, blank),
      id === 'curve_poisson' ? h.sel(el, tr('Exposure (optional)'), 'ctW', P.ctW, h.opts(names, used, P.ctW), save, tr('None: each count is of one unit of exposure')) : null,
      runs_ ? h.sel(el, tr('Unit of the IC50 values'), 'ctUnit', P.ctUnit, UNITS.map(q => [q[0], q[1]]), save, tr('Choose')) : formSel(save),
      id === 'ic50-absolute' ? h.txtBox(el, tr('Response at which the IC50 is read (on the scale of the response column)'), 'ctResp', P.ctResp, save, '50') : null,
      id === 'curve-parameter-test' && P.ctForm ? h.sel(el, tr('Parameter to test'), 'ctParam', P.ctParam, FORM_PARAMS[P.ctForm].map(q => [q, q]), save, tr('Choose')) : null,
      id === 'curve-parameter-test' ? h.txtBox(el, tr('Stated value to test it against'), 'ctValue', P.ctValue, save, '1') : null,
      id === 'curve_robust' ? h.sel(el, tr('Outlier threshold (Q)'), 'ctQ', P.ctQ, [['1', tr('1% (stricter)')], ['5', tr('5%')]], save, tr('Choose')) : null);
    const heads = runs_ ? [xName, many.charAt(0).toUpperCase() + many.slice(1)] : [xName, yName, many.charAt(0).toUpperCase() + many.slice(1)];
    const cells = runs_ ? [P.ctX || dash, u ? h.whole(u.n) : dash] : [P.ctX || dash, P.ctY || dash, u ? h.whole(u.n) : dash];
    const checks = [];
    if (b && !b.ok) { const t = W.TallyEngineAdapter ? W.TallyEngineAdapter.stopWords(b, tr, kit.PL().subj({})) : tr('This cannot be run yet.'); checks.push([false, t, h.rowId('run', t)]); }
    if (ok) {
      const t = runs_ ? tr('Each row is the IC50 of one run') : tr('Each row is one reading; rows with the same number are replicates of one curve'); checks.push([true, t, h.rowId('unit', t)]);
      const left = u.leftMissing || 0; if (left) checks.push([true, tr('Rows left out for a missing value: {k}', { k: left }), h.rowId('left', 'l')]);
    }
    return { card: nameOf(id, tr), title: nameOf(id, tr), heads, cells, more, ready: ok, checks };
  }

  /* ---------------- the facts of a result ---------------- */
  const facts = (pr, T, unit, curve) => { const g = (unit && unit.design) || {}; return { pr, T, unit: unit || {}, g, curve: curve || null, n: unit && fin(unit.n) ? unit.n : 0, rows: unit && fin(unit.rows) ? unit.rows : 0, left: unit && fin(unit.leftMissing) ? unit.leftMissing : 0 }; };
  const read = p => { const Rs = p.result; return facts(Rs.primary.result, Rs.primary.test, (Rs.handover && Rs.handover.unit) || {}, Rs.primary.curve); };
  const WARN = { bend_point_rule_provisional: 'The rule for the relative IC50 rests on a bend-point constant (4.6805) that has not yet been checked against its paper, so it is provisional.',
    assumes_each_value_is_a_separate_run: 'Each value is taken as one run. Average replicates of one run before they are entered.', assumes_each_value_is_a_separate_unit: 'Each row is taken as an independent reading.',
    overdispersion_use_quasi: 'The counts vary more than a Poisson count should, so the standard errors and intervals shown are the quasi-Poisson ones, widened by the square root of the dispersion.',
    runs_test_needs_both_signs: 'The runs test needs residuals of both signs.', replicates_test_needs_repeated_x: 'The test of lack of fit needs readings repeated at some values of the first column.',
    replicates_test_needs_more_x_than_parameters: 'The test of lack of fit needs more different values in the first column than the curve has parameters.', replicates_test_no_pure_error: 'The replicates agree exactly, so the test of lack of fit has no scatter to compare with.' };
  const pText = (p, tr) => (fin(p) ? R.P.eq(p) : '');

  /* the tables, words, cautions and plot of a result; the one description used by the Result page, All the details and the Report */
  function model(x, tr) {
    const h = H(), { sig, p2, lvlOf, lbl, withU, bare, unitIn, cnt, wrapU: wu } = h;
    const pr = x.pr, g = x.g, id = x.T, xN = bare(g.x), yN = bare(g.y || ''), xu = id === 'ic50-across-runs' ? shownUnit(g.unit) : unitIn(g.x), yu = unitIn(g.y || ''), L = fin(pr.level) ? pr.level : 0.95, lvl = lvlOf(L, tr);
    const nR = cnt(x.rows, id === 'ic50-across-runs' ? '1 run' : '1 reading', id === 'ic50-across-runs' ? '{n} runs' : '{n} readings', tr);
    const out = { words: [], tables: [], cautions: [], est: [], plot: { pts: [], curves: [], series: [], xlab: wu(xN, xu), ylab: wu(yN, yu), xlog: false, xIsLog: false, refs: [], note: '', ci: '' } };
    const pts = (flag) => (g.points || []).slice(0, MOST_POINTS).map((q, i) => ({ x: q[0], y: q[1], s: flag ? (flag.includes(i) ? 1 : 0) : 0 }));
    if ((g.points || []).length > MOST_POINTS) out.plot.note = ' ' + tr('The first {m} of {k} readings are drawn.', { m: MOST_POINTS, k: g.points.length });
    const ci = (lo, hi, f) => (fin(lo) && fin(hi) ? (f || sig)(lo) + ' ' + tr('to') + ' ' + (f || sig)(hi) : '');
    const head = [tr('Parameter'), tr('Estimate'), tr('SE'), lvl];
    const curveOn = () => { const c = x.curve, fn = c && curveFn(c.form, c.estimates); if (fn) { out.plot.curves.push({ s: 0, kind: 'fn', fn, params: Object.fromEntries(Object.entries(c.estimates).filter(q => fin(q[1])).map(q => [safeKey(q[0]), q[1]])) }); } };
    out.plot.pts = pts(); if (CURVE.includes(id) || (['curve_robust', 'curve_residual_tests'].includes(id) && IC_FORMS.includes(g.form))) { out.plot.xlog = true; out.plot.xlab = tr('log10 {x}', { x: wu(xN, xu) }); }   /* concentrations of a logistic curve are drawn on a log axis, a zero at a break */
    const yes = v => (v ? tr('Yes') : tr('No')), cc = (n) => (n === 1 ? tr('1 concentration') : tr('{n} concentrations', { n }));
    if (id === 'ic50-rules') {
      const rel = pr.relative || {}, ab = pr.absolute || {}, bd = pr.bend || {};
      const wr = rel.ok ? tr('The relative IC50 can be reported: {a} lie below the lower bend point and {b} above the upper one (at least {c} are needed on each side).', { a: cc(rel.below), b: cc(rel.above), c: rel.needed })
        : tr('The relative IC50 cannot be reported: {a} lie below the lower bend point and {b} above the upper one, and at least {c} are needed on each side.', { a: cc(rel.below), b: cc(rel.above), c: rel.needed });
      const wa = ab.ok ? tr('The absolute IC50 at a response of {l} can be reported: {a} have a predicted response below it and {b} above it (at least {c} are needed on each side).', { l: sig(ab.response), a: cc(ab.below), b: cc(ab.above), c: ab.needed })
        : tr('The absolute IC50 at a response of {l} cannot be reported: {a} have a predicted response below it and {b} above it, and at least {c} are needed on each side.', { l: sig(ab.response), a: cc(ab.below), b: cc(ab.above), c: ab.needed });
      out.words.push(wr, wa);
      out.tables.push({ title: tr('Rules'), head: [tr('IC50'), tr('May be reported'), tr('On the low side'), tr('On the high side'), tr('Needed on each side')],
        rows: [[tr('Relative'), yes(rel.ok), String(rel.below), String(rel.above), String(rel.needed)], [lbl(tr('Absolute at a response of {l}', { l: sig(ab.response) }), yu), yes(ab.ok), String(ab.below), String(ab.above), String(ab.needed)]] });
      out.tables.push({ title: tr('Bend points'), head: [tr('Bend point'), lbl(tr('Concentration'), xu)], rows: [[tr('Lower (provisional)'), sig(bd.lower)], [tr('Upper (provisional)'), sig(bd.upper)]] });
      out.plot.refs.push({ axis: 'x', v: bd.lower, kind: 'bend-lower' }, { axis: 'x', v: bd.upper, kind: 'bend-upper' }); curveOn();
      out.est = [[tr('Curve'), tr(FORM_NAMES[pr.model] || pr.model || '')], [tr('Concentrations tested'), String(pr.concentrations)], [tr('Lowest'), withU(pr.tested && pr.tested.lowest, xu)], [tr('Highest'), withU(pr.tested && pr.tested.highest, xu)], [tr('Bend-point constant'), sig(bd.constant, 5) + ' (' + tr('provisional') + ')']];
    } else if (id === 'ic50-relative' || id === 'ic50-absolute') {
      const rel = id === 'ic50-relative', iv = pr.interval || {}, lab = rel ? tr('Relative IC50') : tr('Absolute IC50');
      out.words.push(rel ? tr('The relative IC50, the concentration half way between the two plateaus of the fitted curve, is {v} ({l} {c}).', { v: withU(pr.estimate, xu), l: lvl, c: ci(iv.lower, iv.upper) })
        : tr('The absolute IC50, the concentration at which the fitted curve crosses a response of {r}, is {v} ({l} {c}).', { r: withU(pr.response, yu), v: withU(pr.estimate, xu), l: lvl, c: ci(iv.lower, iv.upper) }));
      out.tables.push({ title: lab, head, rows: [[lbl(rel ? lab : tr('Absolute IC50 at a response of {r}', { r: sig(pr.response) }), xu), sig(pr.estimate), fin(pr.se) ? sig(pr.se) : '', ci(iv.lower, iv.upper)]], showTitle: false });
      out.plot.refs.push({ axis: 'x', v: pr.estimate, lo: iv.lower, hi: iv.upper, kind: rel ? 'ic50-relative' : 'ic50-absolute' }); if (!rel) out.plot.refs.push({ axis: 'y', v: pr.response, kind: 'response' }); curveOn(); out.plot.ci = ci(iv.lower, iv.upper);
      out.est = [[tr('Curve'), tr(FORM_NAMES[pr.model] || pr.model || '')]].concat(rel ? [] : [[tr('Residual degrees of freedom'), String(pr.df)]], [[tr('Interval'), tr(rel ? 'profile likelihood' : 'delta method on the log scale, with t')]]);
    } else if (id === 'ic50-across-runs') {
      const pi = pr.pIC50 || {}, iv = pr.interval || {}, unitW = shownUnit(pr.unit || g.unit);
      out.words.push(tr('Over {n}, the geometric mean IC50 is {v} ({l} {c}) and the mean pIC50 is {p} (SD {s}).', { n: nR, v: withU(pr.geometricMean, unitW), l: lvl, c: ci(iv.lower, iv.upper), p: p2(pi.mean), s: p2(pi.sd) }));
      out.tables.push({ title: tr('IC50 across runs'), head: [tr('Quantity'), tr('Estimate'), tr('SE'), lvl], rows: [[lbl(tr('Geometric mean IC50'), unitW), sig(pr.geometricMean), '', ci(iv.lower, iv.upper)], [tr('Mean pIC50'), p2(pi.mean), p2(pi.sem), ci(pi.lower, pi.upper, p2)], [tr('SD of pIC50'), p2(pi.sd), '', '']], showTitle: false });
      const ex = UNIT_EXP[pr.unit || g.unit]; out.plot.pts = (g.points || []).slice(0, MOST_POINTS).map(q => ({ x: q[0], y: -Math.log10(q[1] * Math.pow(10, ex)), s: 0 }));
      out.plot.xlab = tr('Run'); out.plot.ylab = tr('pIC50'); out.plot.refs.push({ axis: 'y', v: pi.mean, lo: pi.lower, hi: pi.upper, kind: 'pic50-mean' }); out.plot.ci = ci(pi.lower, pi.upper, p2);
      out.est = [[tr('Runs'), String(pr.n)], [tr('Interval'), tr('t on the log scale, over the runs')]];
    } else if (id === 'curve-parameter-test') {
      const w = pr.wald || {}, pf = pr.profile || {}, iv = pr.interval || {}, prof = iv.lo && iv.hi && iv.lo.state === 'value' && iv.hi.state === 'value', lo = prof ? iv.lo.value : w.lo, hi = prof ? iv.hi.value : w.hi, usedProfile = pr.reported === 'profile' && fin(pf.p);
      const pName = String(pr.parameter), P = fin(pr.p) ? pr.p : NaN;
      out.words.push(tr('The estimate of {p} is {v} ({l} {c}), against the stated value of {s}: {pv} ({m}). The data {d} that {p} differs from {s}.', { p: pName, v: sig(pr.estimate), l: lvl, c: ci(lo, hi), s: sig(pr.value), pv: pText(P, tr), m: usedProfile ? tr('profile likelihood F test') : tr('Wald t test'), d: pr.differs ? tr('show') : tr('do not show') }));
      out.tables.push({ title: tr('Test'), head: [tr('Parameter'), tr('Estimate'), tr('SE'), lvl, tr('Stated value'), tr('P')], rows: [[pName, sig(pr.estimate), fin(pr.se) ? sig(pr.se) : '', ci(lo, hi), sig(pr.value), fin(P) ? R.P.cell(P) : '']], showTitle: false });
      out.plot.test = { est: pr.estimate, lo, hi, value: pr.value, name: pName }; out.plot.ci = ci(lo, hi);
      out.est = [[tr('Curve'), tr(FORM_NAMES[pr.model] || pr.model || '')], [tr('Test'), usedProfile ? tr('Profile likelihood F test, F = {f} on 1 and {d} degrees of freedom', { f: sig(pf.F), d: pf.df2 }) : tr('Wald t test')], [tr('Wald t test'), 't = ' + sig(w.t) + ', ' + pText(w.p, tr)],
        [tr('Residual degrees of freedom'), String(pr.df)], [tr('Interval'), tr(prof ? 'profile likelihood' : 'Wald, from the standard error and the t distribution')]];
    } else if (id === 'curve_residual_tests') {
      const rn = pr.runs, rp = pr.replicates, rows = [];
      if (rn) { out.words.push(tr('The runs test finds {r} runs of residuals of one sign where {e} are expected ({p}, chance of this few runs or fewer), so the residuals {a} follow a pattern.', { r: rn.runs, e: sig(rn.expected), p: pText(rn.p, tr), a: rn.p < 0.05 ? tr('do') : tr('do not clearly') }));
        rows.push([tr('Runs test'), tr('{r} runs, {e} expected', { r: rn.runs, e: sig(rn.expected) }), '', R.P.cell(rn.p)]); }
      if (rp) { out.words.push(tr('Against the scatter between replicates, the curve {a} (F = {f} on {d1} and {d2} degrees of freedom, {p}).', { a: rp.p < 0.05 ? tr('does not follow the mean at each value') : tr('shows no clear lack of fit'), f: sig(rp.F), d1: rp.dfLackOfFit, d2: rp.dfPureError, p: pText(rp.p, tr) }));
        rows.push([tr('Lack of fit'), 'F = ' + sig(rp.F), rp.dfLackOfFit + ', ' + rp.dfPureError, R.P.cell(rp.p)]); }
      if (!rows.length) out.words.push(tr('Neither test could be worked out for these readings.'));
      out.tables.push({ title: tr('Tests'), head: [tr('Test'), tr('Result'), tr('df'), tr('P')], rows, showTitle: false });
      const res = Array.isArray(pr.residuals) ? pr.residuals : []; out.plot.pts = (g.points || []).slice(0, MOST_POINTS).map((q, i) => ({ x: q[0], y: res[i], s: 0 })).filter(q => fin(q.y));
      out.plot.ylab = tr('Residual'); out.plot.refs.push({ axis: 'y', v: 0, kind: 'zero' });
      for (const w of pr.warnings || []) if (WARN[w]) out.cautions.push(tr(WARN[w]));
      out.est = [[tr('Curve'), tr(FORM_NAMES[g.form] || g.form || '') + ': ' + String(pr.equation || '')], [tr('Residual degrees of freedom'), String(pr.df)], [tr('Runs test'), tr('exact chance of this few runs or fewer, one-sided')], [tr('Lack of fit'), tr('F test of the misfit against the scatter between replicates')]];
    } else if (id === 'curve_robust') {
      const ro = pr.robust || {}, fo = pr.fitWithoutOutliers || {}, ou = pr.outliers || {}, flagged = Array.isArray(ou.flagged) ? ou.flagged : [], k = flagged.length, q100 = String(Number((ou.q * 100).toPrecision(3)));
      out.words.push(k ? tr('The robust fit flags {k} of {n} as outliers at Q = {q}%; the curve fitted by least squares without them is drawn and tabulated.', { k, n: nR, q: q100 }) : tr('The robust fit flags no outliers among {n} at Q = {q}%, so the curve fitted by least squares uses every reading.', { n: nR, q: q100 }));
      const rows = (pr.parameters || []).map(nm => { const w = fo.intervals && fo.intervals[nm]; return [nm, sig(ro.estimates && ro.estimates[nm]), sig(fo.estimates && fo.estimates[nm]), fin(fo.se && fo.se[nm]) ? sig(fo.se[nm]) : '', Array.isArray(w) ? ci(w[0], w[1]) : '']; });
      out.tables.push({ title: tr('Curve'), head: [tr('Parameter'), tr('Robust fit'), tr('Least squares without outliers'), tr('SE'), lvl], rows, showTitle: false });
      if (k) out.tables.push({ title: tr('Outliers'), head: [tr('Row'), lbl(xN || tr('First column'), xu), lbl(yN || tr('Response'), yu), tr('P (ROUT)')], rows: flagged.map(i => { const p = (g.points || [])[i - 1] || []; return [String(i), sig(p[0]), sig(p[1]), fin(ou.p && ou.p[i - 1]) ? R.P.cell(ou.p[i - 1]) : '']; }) });
      out.plot.pts = pts(flagged.map(i => i - 1)); if (k) out.plot.series = [tr('Kept'), tr('Flagged as outliers')];
      const fn = curveFn(g.form, ro.estimates); if (fn) out.plot.curves.push({ s: 0, kind: 'fn', fn, params: Object.fromEntries(Object.entries(ro.estimates || {}).filter(q => fin(q[1])).map(q => [safeKey(q[0]), q[1]])) });
      for (const w of pr.warnings || []) if (WARN[w]) out.cautions.push(tr(WARN[w]));
      out.est = [[tr('Curve'), tr(FORM_NAMES[g.form] || g.form || '')], [tr('Robust spread of the residuals (RSDR)'), withU(ro.rsdr, yu)], [tr('Outlier threshold'), 'Q = ' + q100 + '%'], [tr('Readings kept'), String(fo.n)], [tr('Residual degrees of freedom'), String(fo.df)],
        [tr('Intervals'), tr('Wald, from the standard error and the t distribution')]];
    } else {   /* curve_poisson */
      const co = pr.coefficients || [], quasi = (pr.warnings || []).includes('overdispersion_use_quasi'), expo = Array.isArray(g.exposures) && g.exposures.length > 0;
      const row = c => { const q = quasi ? c.quasi : c; return [c.name, sig(c.estimate), fin(q.se) ? sig(q.se) : '', ci(q.interval[0], q.interval[1]), R.P.cell(q.p)]; };
      const gof = tr('deviance') + ' ' + pText(pr.devianceP, tr) + ', ' + tr('Pearson') + ' ' + pText(pr.pearsonP, tr);
      out.words.push(tr('A curve was fitted to {n} by Poisson likelihood: {e}.', { n: nR, e: co.map(c => c.name + ' = ' + sig(c.estimate)).join(', ') }) + ' ' + (pr.devianceP < 0.05 || pr.pearsonP < 0.05 ? tr('The counts depart from the curve more than a Poisson count would ({d}).', { d: gof }) : tr('The counts do not depart detectably from the curve ({d}).', { d: gof })));
      out.tables.push({ title: tr('Parameters'), head: [tr('Parameter'), tr('Estimate'), quasi ? tr('SE (quasi-Poisson)') : tr('SE'), lvl, tr('P')], rows: co.map(row), showTitle: false });
      out.tables.push({ title: tr('Goodness of fit'), head: [tr('Measure'), tr('Value'), tr('df'), tr('P')], rows: [[tr('Deviance'), sig(pr.deviance), String(pr.df), R.P.cell(pr.devianceP)], [tr('Pearson X²'), sig(pr.pearson), String(pr.df), R.P.cell(pr.pearsonP)], [tr('Dispersion'), sig(pr.dispersion), '', '']] });
      const ex = expo ? g.exposures : null; out.plot.pts = (g.points || []).slice(0, MOST_POINTS).map((q, i) => ({ x: q[0], y: ex ? q[1] / ex[i] : q[1], s: 0 })); if (expo) out.plot.ylab = tr('{y} per unit of exposure', { y: wu(yN, yu) });
      const fn = curveFn(g.form, pr.estimates); if (fn) out.plot.curves.push({ s: 0, kind: 'fn', fn, params: Object.fromEntries(Object.entries(pr.estimates || {}).filter(q => fin(q[1])).map(q => [safeKey(q[0]), q[1]])) });
      for (const w of pr.warnings || []) if (WARN[w]) out.cautions.push(tr(WARN[w]));
      out.est = [[tr('Curve'), tr(FORM_NAMES[g.form] || g.form || '')], [tr('Exposure'), expo ? g.exposure : tr('none: each count is of one unit')], [tr('Log-likelihood'), sig(pr.logLik, 5)], [tr('Residual degrees of freedom'), String(pr.df)], [tr('Intervals'), tr('normal, from the standard error')]];
    }
    if (IC.includes(id) && Array.isArray(pr.warnings)) for (const w of pr.warnings) if (WARN[w] && !out.cautions.includes(tr(WARN[w]))) out.cautions.push(tr(WARN[w]));
    if (id === 'ic50-across-runs' && Array.isArray(pr.warnings)) for (const w of pr.warnings) if (WARN[w]) out.cautions.push(tr(WARN[w]));
    if (x.left) out.cautions.push(tr('Rows left out for a missing value: {k}.', { k: x.left }));
    return out;
  }
  const drawable = x => !!x.pr && x.pr.ok === true && (g => Array.isArray(g.points) && g.points.length > 0)(x.g);

  /* ---------------- the figure ---------------- */
  /* an interval of one parameter beside its stated value (curve-parameter-test): the estimate, its limits and the stated value, on one axis */
  function intervalSvg(m, tr) {
    const T = m.plot.test, W = 520, Hh = 150, Lm = 30, Rm = 30, y0 = 70, h = H(), esc = h.esc, vs = [T.est, T.lo, T.hi, T.value].filter(fin);
    if (vs.length < 4) return '';
    let a = Math.min(...vs), b = Math.max(...vs); const pad = (b - a || Math.abs(a) || 1) * 0.15; a -= pad; b += pad;
    const px = v => Lm + (v - a) / (b - a) * (W - Lm - Rm), step = Math.pow(10, Math.floor(Math.log10((b - a) / 4))), unit = [1, 2, 5, 10].map(k => k * step).find(s => (b - a) / s <= 7) || step * 10, INK = '#1d2b3a';
    let s = '<line x1="' + Lm + '" x2="' + (W - Rm) + '" y1="' + (Hh - 40) + '" y2="' + (Hh - 40) + '" stroke="' + INK + '"/>';
    for (let t = Math.ceil(a / unit) * unit; t <= b + 1e-12; t += unit) { const v = Number(t.toPrecision(12)); s += '<line x1="' + px(v).toFixed(1) + '" x2="' + px(v).toFixed(1) + '" y1="' + (Hh - 40) + '" y2="' + (Hh - 35) + '" stroke="' + INK + '"/><text x="' + px(v).toFixed(1) + '" y="' + (Hh - 20) + '" font-size="12" text-anchor="middle" fill="' + INK + '">' + esc(h.sig(v).replace(/^0$/, '0')) + '</text>'; }
    s += '<line class="ref" data-axis="x" data-v="' + T.value + '" data-kind="stated" x1="' + px(T.value).toFixed(1) + '" x2="' + px(T.value).toFixed(1) + '" y1="12" y2="' + (Hh - 40) + '" stroke="' + INK + '" stroke-dasharray="5 4"/>';
    s += '<line class="ci" data-lo="' + T.lo + '" data-hi="' + T.hi + '" x1="' + px(T.lo).toFixed(1) + '" x2="' + px(T.hi).toFixed(1) + '" y1="' + y0 + '" y2="' + y0 + '" stroke="#0072B2" stroke-width="2.4"/>';
    s += '<line x1="' + px(T.lo).toFixed(1) + '" x2="' + px(T.lo).toFixed(1) + '" y1="' + (y0 - 6) + '" y2="' + (y0 + 6) + '" stroke="#0072B2" stroke-width="2"/><line x1="' + px(T.hi).toFixed(1) + '" x2="' + px(T.hi).toFixed(1) + '" y1="' + (y0 - 6) + '" y2="' + (y0 + 6) + '" stroke="#0072B2" stroke-width="2"/>';
    s += '<circle class="pt" cx="' + px(T.est).toFixed(1) + '" cy="' + y0 + '" r="5.5" fill="#0072B2" stroke="#fff" stroke-width="1" data-x="' + T.est + '"/>';
    s += '<text x="' + ((Lm + W - Rm) / 2) + '" y="' + (Hh - 3) + '" font-size="13" text-anchor="middle" fill="' + INK + '">' + esc(T.name) + '</text>';
    return '<svg viewBox="0 0 ' + W + ' ' + Hh + '" font-family="Lexend,sans-serif" role="img" aria-label="' + esc(tr('The estimate with its interval and the stated value')) + '">' + s + '</svg>';
  }
  const svgOf = (x, m, tr) => (m.plot.test ? intervalSvg(m, tr) : RC().plotSvg(m, tr));
  function capOf(x, m, tr) {
    const P = m.plot, n = H().whole(x.rows), note = P.note || '', id = x.T, lv = String(Number(((fin(x.pr.level) ? x.pr.level : 0.95) * 100).toPrecision(3)));
    if (id === 'ic50-rules') return tr('Readings (dots, n = {n}) with the fitted curve (line); dashed lines: the bend points, which are provisional.', { n }) + note;
    if (id === 'ic50-relative') return tr('Readings (dots, n = {n}) with the fitted curve (line). Dashed line: the relative IC50; shaded: its {l}% CI.', { n, l: lv }) + note;
    if (id === 'ic50-absolute') return tr('Readings (dots, n = {n}) with the fitted curve (line). Horizontal dashed line: the response asked for; vertical: the absolute IC50; shaded: its {l}% CI.', { n, l: lv }) + note;
    if (id === 'ic50-across-runs') return tr('pIC50 of each run (dots, n = {n} runs). Dashed line: the mean; shaded: its {l}% CI.', { n, l: lv }) + note;
    if (id === 'curve-parameter-test') return tr('Estimate (dot) and {l}% CI (line) of {p}; dashed line: the stated value.', { p: P.test ? P.test.name : '', l: lv });
    if (id === 'curve_residual_tests') return tr('Residuals of the fitted curve against the first column (dots, n = {n}); dashed line: zero.', { n }) + note;
    if (id === 'curve_robust') return tr('Readings (dots, n = {n}) with the robust curve (line)', { n }) + (P.series.length ? tr(', the readings flagged as outliers drawn in a second colour.') : '.') + note;
    return tr('Counts (dots, n = {n}) with the fitted curve (line).', { n }) + (P.ylab && /exposure/.test(P.ylab) ? ' ' + tr('Each count is divided by its exposure.') : '') + note;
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
    'ic50-rules': 'Nonlinear least squares of the dose-response curve; concentrations counted on each side of the bend points e k^(-1/|b|) and e k^(1/|b|) (k = 4.6805, provisional) and of the response asked for (Sebaugh 2011; Sebaugh and McCray 2003); a dose of zero is a control and is not counted',
    'ic50-relative': 'Nonlinear least squares of the dose-response curve; the relative IC50 is its parameter e, with a profile-likelihood interval, reported only when at least two concentrations lie beyond each bend point (provisional rule, Sebaugh and McCray 2003) and never beyond the concentrations tested',
    'ic50-absolute': 'Nonlinear least squares of the dose-response curve solved for the stated response; standard error by the delta method on ln x, limits exp(ln x ± t se) with t on the residual degrees of freedom (Sebaugh 2011)',
    'ic50-across-runs': 'Geometric mean of the IC50 of each run, with t limits on the log scale; pIC50 = -log10(IC50 in mol/L) as mean, SD and SEM over runs (NIH Assay Guidance Manual)',
    'curve-parameter-test': 'Nonlinear least squares; the parameter against the stated value by the profile likelihood F test, with the Wald t test beside it, and the profile-likelihood interval',
    curve_residual_tests: 'Nonlinear least squares; the runs test of Wald and Wolfowitz (1940) on the signs of the residuals in the order of the first column, exact and one-sided (too few runs), and the F test of lack of fit against pure error between replicates',
    curve_robust: 'Robust nonlinear regression with a Lorentzian loss and RSDR = P68 N / (N - K) (Motulsky and Brown 2006); outliers flagged by ROUT (false discovery rate, t on N - K degrees of freedom); then least squares on the readings not flagged, with Wald t intervals',
    curve_poisson: 'Poisson maximum likelihood by Fisher scoring (McCullagh and Nelder 1989), the mean being the exposure times the curve; standard errors from the expected information, z tests and normal intervals; deviance and Pearson X² against chi-square, quasi-Poisson errors when they show overdispersion' };
  function details(p, kit) {
    const { el, tr, trn, kv } = kit, x = read(p), g = x.g, id = x.T, m = model(x, tr);
    const rows = [[tr('Method'), tr(HOW[id])], [tr('Rows from'), tr('the datasheet')]];
    if (id === 'ic50-across-runs') rows.push([tr('IC50 of each run'), g.x], [tr('Unit'), shownUnit(g.unit)]);
    else { rows.push([CURVE.includes(id) ? tr('Concentration') : tr('Number (x)'), g.x], [id === 'curve_poisson' ? tr('Count') : tr('Response'), g.y]); if (g.form) rows.push([tr('Curve'), tr(FORM_NAMES[g.form] || g.form)]); }
    if (id === 'ic50-absolute') rows.push([tr('Response asked for'), String(g.response)]);
    if (id === 'curve-parameter-test') rows.push([tr('Parameter tested'), g.parameter], [tr('Stated value'), String(g.value)]);
    if (id === 'curve_robust') rows.push([tr('Outlier threshold'), 'Q = ' + String(Number((g.q * 100).toPrecision(3))) + '%']);
    if (id === 'curve_poisson' && g.exposure) rows.push([tr('Exposure'), g.exposure]);
    return { died: false, unit: id === 'ic50-across-runs' ? tr('Run') : tr('Reading'), data: [], test: [el('h3', { text: tr('Method') }), kv(rows), el('h3', { text: tr('Estimate') }), kv(m.est)].concat(m.cautions.length ? [el('h3', { text: tr('Checks') }), el('ul', { class: 'chk' }, m.cautions.map(t => el('li', { text: t })))] : []),
      analysed: trn(x.n, id === 'ic50-across-runs' ? '1 run' : '1 reading', id === 'ic50-across-runs' ? '{n} runs' : '{n} readings'), entered: fin(x.unit.rows) ? trn(x.unit.rows + x.left, id === 'ic50-across-runs' ? '1 run' : '1 reading', id === 'ic50-across-runs' ? '{n} runs' : '{n} readings') : undefined };
  }

  /* ---------------- the report ---------------- */
  function ofReport(c, kit) { const m = c.measures[0], r = kit.R(c, m); return Object.assign(facts(r.primary.result, r.primary.test, r.unit || {}, r.primary.curve), { mm: m }); }
  const METHOD = { 'ic50-rules': 'The concentrations on each side of the bend points of a fitted dose-response curve were counted to decide which IC50 may be reported', 'ic50-relative': 'The relative IC50 was worked out from a fitted dose-response curve',
    'ic50-absolute': 'The absolute IC50 was worked out from a fitted dose-response curve', 'ic50-across-runs': 'IC50 values of separate runs were combined', 'curve-parameter-test': 'A parameter of a fitted curve was tested against a stated value',
    curve_residual_tests: 'The fit of a curve was checked by the runs test and the test of lack of fit', curve_robust: 'A curve was fitted robustly and outliers were flagged by the ROUT method', curve_poisson: 'A curve was fitted to counts by Poisson likelihood' };
  const reportDoc = {
    unitWords(c, kit) { return c.test === 'ic50-across-runs' ? { one: kit.tr('run'), many: kit.tr('runs') } : { one: kit.tr('reading'), many: kit.tr('readings') }; },
    methodSentence(c, kit, version) { const tr = kit.tr, w = METHOD[c.test]; return version ? tr(w + ' in Tally {t}.', { t: version }) : tr(w + ' in Tally.'); },
    results(c, kit) {
      const { tr } = kit, x = ofReport(c, kit), m = model(x, tr), notes = m.cautions;
      return { tables: m.tables.map(t => ({ title: t.title, columns: t.head.map(H().wrapHead), rows: t.rows })), paragraphs: [kit.bound(m.words.join(' '))].concat(notes, [tr('How the test was chosen, the checks and the methods are in the supplementary information.')]), screenOnly: [notes.length + 1] };
    },
    unitSentence(c, kit) { return c.test === 'ic50-across-runs' ? kit.tr('Each row is the IC50 of one run.') : kit.tr('Each row is one reading; readings at one number are replicates of the same curve.'); },
    question(c, kit) { const tr = kit.tr; return { 'ic50-rules': tr('Which IC50 the data allow to be reported'), 'ic50-relative': tr('The concentration half way between the two plateaus of the curve'), 'ic50-absolute': tr('The concentration at which the curve crosses the stated response'),
      'ic50-across-runs': tr('The typical IC50 over several runs'), 'curve-parameter-test': tr('Whether a parameter of the curve differs from the stated value'), curve_residual_tests: tr('Whether the curve follows the readings'), curve_robust: tr('Which readings are outliers, and the curve without them'),
      curve_poisson: tr('The curve that follows the counts') }[c.test] || ''; },
    groupsUnit(c, kit) { const x = ofReport(c, kit); return H().cnt(x.rows, c.test === 'ic50-across-runs' ? '1 run' : '1 reading', c.test === 'ic50-across-runs' ? '{n} runs' : '{n} readings', kit.tr); },
    methodsFirst(c, kit) { const x = ofReport(c, kit), run_ = c.test === 'ic50-across-runs'; return kit.rich('{t}', { t: H().cnt(x.rows, run_ ? '1 run was read.' : '1 reading was read.', run_ ? '{n} runs were read.' : '{n} readings were read.', kit.tr) }); },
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
      const x = facts(pr, r.primary.test, r.unit || {}, r.primary.curve);
      if (!drawable(x)) return { ok: false, reason: tr('no figure is drawn for this test') };
      const svg = svgOf(x, model(x, tr), tr), vb = /viewBox="0 0 (\d+) (\d+)"/.exec(svg || '');
      if (!vb) return { ok: false, reason: tr('no figure is drawn for this test') };
      const w = Math.min(pageW, 130), h = Math.round(w * vb[2] / vb[1] * 10) / 10;
      return { ok: true, svg: svg.replace('<svg viewBox', '<svg width="' + w + 'mm" height="' + h + 'mm" viewBox'), page: { w, h } };
    },
  };

  R.register({ id: 'curvetests', tests: TESTS, names: NAMES, fits, runs, view, details, input, perUnit, plans, named, planWords, planCompares, planCount, plannedAs, asks, gather, screen, reportDoc, listOnly: true, unitOfPlan: true, model, svgOf, helpers: { codeOf, FORMS, FORM_PARAMS } });
})(typeof window !== 'undefined' ? window : globalThis);
