// Eight binding and receptor curves, each picked from the list (listOnly; job stats-g10-s1, 14 Dec 2026; rows 10.6 and 10.7 of docs/STATS-LIST.md):
//   binding_saturation    one-site saturation binding, specific alone or with a non-specific part: Bmax and Kd (engine door binding_saturation)
//   binding_competitive   one-site competition against the log10 concentration: IC50 and, with the labelled ligand's concentration and Kd, Ki by Cheng and Prusoff (engine door binding_competitive)
//   binding_association   the rise of binding with time: kob, half-time and, with the ligand concentration and koff, kon and Kd (engine door binding_association)
//   binding_dissociation  the fall of binding with time: koff, half-life, starting binding and the part that stays (engine door binding_dissociation)
//   schild                the Schild regression of log10(dose ratio - 1) on log10 antagonist concentration: slope, its test against 1, pA2 and pKB (engine door schild)
//   operational_model     the operational model of agonism fitted jointly to several curves: KA, tau of each curve (engine door operational_model)
//   dose_biphasic         a dose-response curve of two parts (engine door dose_biphasic)
//   dose_bell             a dose-response curve that rises and falls (engine door dose_bell)
// The hand-over (handover.js g10bFamily) reads named columns and typed numbers: every column, choice and number is the user's, chosen on the "You chose" page and never read from the data
// or defaulted; a row with a missing value leaves out and is counted; the rows are readings, replicates are rows that share a concentration. Numbers come only from the engine; the one
// figure of each test (points with the fitted curve, or the Schild plot with its regression line) is drawn here from the engine's own estimates, the same drawing on the Result page and
// in the Report. Decisions: docs/jobs/g10-s1/DECISIONS.md. MIT License, Copyright (c) 2026 Daniel Brady.
(function (root) {
  'use strict';
  const R = root.TallyResultFamilies || (typeof module === 'object' && module.exports && typeof require === 'function' ? require('./registry.js') : null);
  if (!R) return;
  const V = { input: { kind: 'variables' }, extra: [], report: true };
  const IDS = ['binding_saturation', 'binding_competitive', 'binding_association', 'binding_dissociation', 'schild', 'operational_model', 'dose_biphasic', 'dose_bell'];
  const TESTS = Object.fromEntries(IDS.map(id => [id, V]));
  const NAMES = { binding_saturation: 'Saturation binding', binding_competitive: 'Competitive binding', binding_association: 'Association kinetics', binding_dissociation: 'Dissociation kinetics',
    schild: 'Schild regression', operational_model: 'Operational model of agonism', dose_biphasic: 'Biphasic dose-response curve', dose_bell: 'Bell-shaped dose-response curve' };
  const LOGX = ['binding_competitive', 'operational_model', 'dose_biphasic', 'dose_bell'], TYPED_MOST = 200, MOST_POINTS = 600, MOST_TABLE = 60;
  const MISSING = /^(na|n\/a|#n\/a|nan|-|\.)$/i, NUMERIC = /^\s*[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?\s*$/;
  const fin = v => typeof v === 'number' && Number.isFinite(v);
  const rec = v => v !== null && typeof v === 'object' && !Array.isArray(v);
  const bare = s => String(s == null ? '' : s).replace(/\s*\([^)]*\)\s*$/, '').trim();
  const unitIn = s => { const m = /\(([^)]*)\)\s*$/.exec(String(s == null ? '' : s)); return m ? m[1].trim() : ''; };
  const cut = (s, n) => { s = String(s); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
  const grp = t => String(t).replace(/^(-?)(\d{4,})(?=\.|$)/, (m, sg, d) => sg + d.replace(/\B(?=(\d{3})+$)/g, ','));
  const sig = (v, k = 3) => { if (!fin(v)) return ''; if (v === 0) return '0'; const a = Math.abs(v); return (a >= 1e-4 && a < 1e15 ? grp(String(Number(v.toPrecision(k)))) : v.toPrecision(k)).replace(/-/g, '−'); };
  const p2 = v => (fin(v) ? v.toFixed(2).replace(/^-0\.00$/, '0.00').replace('-', '−') : '');   /* a log10 value (pIC50, pA2, log tau): 2 decimals */
  const whole = v => grp(String(v));
  const hasCi = c => Array.isArray(c) && c.length === 2 && c.every(fin);
  const ciOf = (c, tr, f) => (hasCi(c) ? f(c[0]) + ' ' + tr('to') + ' ' + f(c[1]) : '');
  const lvlOf = (l, tr) => (fin(l) ? tr('{l}% CI', { l: String(Number((l * 100).toPrecision(3))) }) : tr('95% CI'));
  const pCell = p => (fin(p) ? R.P.cell(p) : '');
  const pEq = p => (fin(p) ? R.P.eq(p) : '');
  const nameOf = (id, tr) => (NAMES[id] ? tr(NAMES[id]) : '');
  const cnt = (n, one, many, tr) => (n === 1 ? tr(one, { n }) : tr(many, { n }));
  const lbl = (n, u) => (u ? n + ' (' + u + ')' : n);
  const withU = (v, u, f) => (fin(v) ? (f || sig)(v) + (u ? ' ' + u : '') : '');
  const per = (u) => (u ? '1/' + u : '');

  /* the engine's refusals, under the codes the adapter words (engine-adapter.js) */
  const REASONS = { data_missing: 'rc_layout', values_missing: 'rc_layout', missing_values: 'rc_layout', values_not_numbers: 'rc_layout', values_too_large: 'rc_layout', lengths_differ: 'rc_layout', too_few_values: 'rc_few_values', x_negative: 'rc_x_negative',
    fit_failed: 'rc_fit_failed', not_decaying: 'rc_not_decaying', dose_ratio_not_above_1: 'rc_ratio_not_above_1', dose_ratio_too_close_to_1: 'rc_ratio_too_close', antagonist_constant: 'rc_antagonist_constant', antagonist_not_positive: 'rc_not_positive', ec50_not_positive: 'rc_not_positive',
    too_few_doses: 'rc_few_doses', y_constant: 'rc_y_constant', exact_fit: 'rc_exact_fit', not_identifiable: 'rc_not_identifiable', budget_exhausted: 'rc_budget', not_converged: 'rc_not_converged', em_needed_for_one_curve: 'rc_em_needed',
    bad_curve_name: 'rc_curve_name', bad_curve: 'rc_curve_name', too_many_curves: 'rc_too_many_curves', bad_dose: 'rc_bad_dose', doses_differ_only_by_rounding: 'rc_doses_rounding', too_large: 'rc_too_large', estimate_not_finite: 'rc_fit_failed' };
  async function runs(A, id, input, options, unit, call) {
    const primary = Object.assign(await call(A, id, input, options || {}), { test: id }), q = primary.result;
    if (q && q.ok === false) primary.result = Object.assign({}, q, { reason: REASONS[q.reason] || 'rc_layout', engineReason: q.reason });
    return { primary, robustness: [], power: null, means: [] };
  }
  function fits(id, input) {
    if (!rec(input)) return 'test_not_in_adapter';
    if (id === 'schild') return Array.isArray(input.antagonist) ? null : 'test_not_in_adapter';
    if (id === 'operational_model') return Array.isArray(input.curves) ? null : 'test_not_in_adapter';
    return Array.isArray(input.x) && Array.isArray(input.y) ? null : 'test_not_in_adapter';
  }
  const input = b => ({ groups: [{ name: ((b.unit && b.unit.design && b.unit.design.y) || ''), values: [] }], missing: [{ name: '', count: 0 }] });
  const perUnit = () => 1;
  const plans = c => (c.factors === 'one' || !c.factors) && !c.summary && !c.slope && !c.start && !c.sexWithin && !c.log && !c.reps && !c.period && !c.mixed && !c.family;
  const named = (id, c) => [String((c && c.name) || '')];
  const PLAN = { binding_saturation: 'The maximum binding and the concentration that gives half of it, with intervals', binding_competitive: 'The concentration of a competitor that halves the binding of a labelled ligand, and its inhibition constant, with intervals',
    binding_association: 'How fast binding rises after a ligand is added, with an interval', binding_dissociation: 'How fast bound ligand comes off, and its half-life, with intervals', schild: 'How strongly an antagonist shifts an agonist: the Schild slope, its test against 1 and pA2',
    operational_model: 'The affinity and the efficacy of agonists, from curves fitted together, with intervals', dose_biphasic: 'The two parts of a dose-response curve, with intervals', dose_bell: 'The rise and the fall of a bell-shaped dose-response curve, with intervals' };
  const planWords = (id, o, tr) => (PLAN[id] ? tr(PLAN[id]) : '');
  const planCompares = () => ({ control: '', pairs: 1 });
  const planCount = (id, o, tr) => ({ level: tr('{l}% intervals, no comparison of groups', { l: String(Number(((1 - o.alpha) * 100).toPrecision(3))) }), comparisons: id === 'schild' ? tr('The slope against 1') : tr('The parameters of the curve') });
  const ASKS = ['g11_no_rows', 'g9_column_gone', 'g9_roles_repeat', 'g9_no_rows', 'rc_x_missing', 'rc_y_missing', 'rc_curve_missing', 'rc_model_missing', 'rc_xkind_missing', 'rc_antagonist_missing', 'rc_sc_from_missing', 'rc_unit_missing', 'rc_sc_value_missing', 'rc_control_missing', 'rc_typed_number', 'rc_pair_needed', 'rc_not_positive', 'rc_em_needed'];
  const asks = code => ASKS.includes(code);
  const plannedAs = (an, pr) => !!pr && pr.ok === true && !!an && pr.analysis === an.id;

  /* ---------------- the picks ---------------- */
  const choiceOf = a => (a && a.flow && a.flow.choice) || {};
  const nameOne = v => (typeof v === 'string' && v.trim() && v.length <= 200 ? v : '');
  const textOne = v => (typeof v === 'string' && v.trim() && v.length <= TYPED_MOST ? v : '');
  const NAMEP = ['rcX', 'rcY', 'rcCurve', 'rcAntagonist', 'rcRatio', 'rcEc50'], TEXTP = ['rcRadio', 'rcKd', 'rcLigand', 'rcKoff', 'rcEm', 'rcControl'];
  const WORDS = { rcModel: ['specific', 'total'], rcXKind: ['conc', 'log'], rcFrom: ['ratio', 'ec50'], rcUnit: ['M', 'mM', 'uM', 'nM', 'pM'] };
  const PICKS = NAMEP.concat(TEXTP, Object.keys(WORDS));
  function picked(c) { const P = {}; for (const k of NAMEP) P[k] = nameOne(c[k]); for (const k of TEXTP) P[k] = textOne(c[k]); for (const k of Object.keys(WORDS)) P[k] = WORDS[k].includes(c[k]) ? c[k] : ''; return P; }
  const chosenOf = (id, P) => { const o = { id, factors: 'one', k: 0 }; for (const k of PICKS) if (P[k] !== '' && P[k] !== undefined) o[k] = P[k]; return o; };

  /* ---------------- the datasheet ---------------- */
  const spaced = s => String(s).normalize('NFC').trim().replace(/\s+/g, ' ');
  function gather({ t, labels, picks, a, test }, { tr, PL }) {
    const cols = t.cols.map(c => ({ name: c.name, cells: c.cells.slice(0, t.rows) })), c = Object.assign({}, picks || {}, choiceOf(a)), P = picked(c), s = PL().subj(a);
    const nm = j => String(t.cols[j].name == null ? '' : t.cols[j].name).trim(), columns = [];
    for (let j = 0; j < t.cols.length; j++) {
      if (!nm(j)) continue;
      const seen = new Set(), vals = []; let numeric = true, any = false;
      for (let r = 0; r < t.rows; r++) { const x = spaced(t.cols[j].cells[r] == null ? '' : t.cols[j].cells[r]); if (!x || MISSING.test(x)) continue; any = true; if (!NUMERIC.test(x)) numeric = false; if (!seen.has(x) && x.length <= 200 && vals.length < 60) { seen.add(x); vals.push(x); } }
      if (!any) continue;
      columns.push({ name: nm(j), numeric: any && numeric, levels: seen.size, values: vals });
    }
    return { sheet: { cols, labels }, rows: [], order: [], measure: tr('Reading'), unit: '', unitShort: '', groupCol: '', measureCol: '', decimals: 2, others: [], holder: '', test, columns, picks: P, one: s.one, many: s.many, unitCol: '' };
  }

  /* ---------------- the "You chose" page ---------------- */
  const rowId = (key, t) => { let h = 5381; for (const ch of key + '|' + t) h = ((h * 33) ^ ch.charCodeAt(0)) >>> 0; return 'in-chk-' + h.toString(36); };
  const sel = (el, label, field, value, opts, save, blank) => el('p', {}, el('label', { class: 'doeo' }, el('span', { text: label }), ' ',
    el('select', { 'aria-label': label, 'data-field': field, onchange: e => save({ [field]: e.currentTarget.value || null }) }, [el('option', { value: '', text: blank })].concat(opts.map(([v, t]) => el('option', { value: v, text: t, selected: v === value ? true : null }))))));
  const txtBox = (el, label, field, value, save, eg) => el('p', {}, el('label', { class: 'doeo' }, el('span', { text: label }), ' ',
    el('input', { type: 'text', 'data-field': field, 'aria-label': label, placeholder: eg || null, maxlength: String(TYPED_MOST), value: value || '', onchange: e => { const v = e.currentTarget.value; save({ [field]: v.trim() ? v.slice(0, TYPED_MOST) : null }); } })));
  function verdict(d, id, W) { try { return W.TallyHandover.build({ cols: d.sheet.cols, labels: d.sheet.labels, chosen: chosenOf(id, d.picks), options: {} }); } catch (e) { return null; } }
  const opts = (names, drop, keep) => names.filter(n => !drop.includes(n) || n === keep).map(n => [n, n]);
  function screen(d, an, kit) {
    const { tr, el, root: W } = kit, id = (an && an.id) || d.test, P = d.picks, dash = '-', b = verdict(d, id, W), ok = !!b && b.ok === true, u = ok ? b.unit : null, many = d.many;
    const names = d.columns.map(q => q.name), blank = tr('Choose a column');
    let more, heads, cells;
    if (id === 'schild') {
      const used = [P.rcAntagonist, P.rcRatio, P.rcEc50].filter(Boolean), from = P.rcFrom;
      more = save => el('div', { 'data-design': 'schild' },
        sel(el, tr('Antagonist concentration'), 'rcAntagonist', P.rcAntagonist, opts(names, used, P.rcAntagonist), save, blank),
        sel(el, tr('The antagonist concentration is in'), 'rcUnit', P.rcUnit, [['M', 'M (mol/L)'], ['mM', 'mM'], ['uM', 'µM'], ['nM', 'nM'], ['pM', 'pM']], save, tr('Choose')),
        sel(el, tr('You have'), 'rcFrom', from, [['ratio', tr('The dose ratio of each concentration')], ['ec50', tr('The agonist EC50 at each concentration')]], save, tr('Choose')),
        from === 'ratio' ? sel(el, tr('Dose ratio'), 'rcRatio', P.rcRatio, opts(names, used, P.rcRatio), save, blank) : null,
        from === 'ec50' ? sel(el, tr('Agonist EC50'), 'rcEc50', P.rcEc50, opts(names, used, P.rcEc50), save, blank) : null,
        from === 'ec50' ? txtBox(el, tr('Agonist EC50 with no antagonist (same unit)'), 'rcControl', P.rcControl, save, '8') : null);
      heads = [tr('Antagonist'), from === 'ec50' ? tr('Agonist EC50') : tr('Dose ratio'), many.charAt(0).toUpperCase() + many.slice(1)];
      cells = [P.rcAntagonist || dash, (from === 'ec50' ? P.rcEc50 : P.rcRatio) || dash, u ? whole(u.n) : dash];
    } else {
      const used = [P.rcX, P.rcY, P.rcCurve].filter(Boolean), xName = { binding_association: tr('Time'), binding_dissociation: tr('Time'), binding_saturation: tr('Concentration of the ligand') }[id] || (id === 'binding_competitive' ? tr('Concentration of the competitor') : tr('Concentration or dose'));
      more = save => el('div', { 'data-design': 'curve' },
        sel(el, xName, 'rcX', P.rcX, opts(names, used, P.rcX), save, blank),
        sel(el, tr('Response'), 'rcY', P.rcY, opts(names, used, P.rcY), save, blank),
        id === 'operational_model' ? sel(el, tr('Curve (which curve each row belongs to)'), 'rcCurve', P.rcCurve, opts(names, used, P.rcCurve), save, blank) : null,
        id === 'operational_model' ? txtBox(el, tr('System maximum Em (needed for one curve; with several it is fitted if left empty)'), 'rcEm', P.rcEm, save, '100') : null,
        id === 'binding_saturation' ? sel(el, tr('Fit'), 'rcModel', P.rcModel, [['specific', tr('Specific binding alone')], ['total', tr('Total binding: specific plus a non-specific part')]], save, tr('Choose')) : null,
        id === 'binding_competitive' ? sel(el, tr('The column holds'), 'rcXKind', P.rcXKind, [['conc', tr('The concentration')], ['log', tr('The log10 of the concentration')]], save, tr('Choose')) : null,
        id === 'binding_competitive' ? txtBox(el, tr('Labelled ligand concentration, for Ki (optional, same unit)'), 'rcRadio', P.rcRadio, save, '2') : null,
        id === 'binding_competitive' ? txtBox(el, tr('Kd of the labelled ligand, for Ki (optional, same unit)'), 'rcKd', P.rcKd, save, '0.8') : null,
        id === 'binding_association' ? txtBox(el, tr('Ligand concentration, for kon and Kd (optional)'), 'rcLigand', P.rcLigand, save, '5') : null,
        id === 'binding_association' ? txtBox(el, tr('Dissociation rate koff, for kon and Kd (optional)'), 'rcKoff', P.rcKoff, save, '0.05') : null);
      heads = [xName, tr('Response')].concat(id === 'operational_model' ? [tr('Curve')] : [], [many.charAt(0).toUpperCase() + many.slice(1)]);
      cells = [P.rcX || dash, P.rcY || dash].concat(id === 'operational_model' ? [P.rcCurve || dash] : [], [u ? whole(u.n) : dash]);
    }
    const checks = [];
    if (b && !b.ok) { const t = W.TallyEngineAdapter ? W.TallyEngineAdapter.stopWords(b, tr, kit.PL().subj({})) : tr('This cannot be run yet.'); checks.push([false, t, rowId('run', t)]); }
    if (ok) {
      const t = tr('Each row is one reading; rows at the same concentration are replicates of one curve'); checks.push([true, t, rowId('unit', t)]);
      const left = u.leftMissing || 0; if (left) checks.push([true, tr('Rows left out for a missing value: {k}', { k: left }), rowId('left', 'l')]);
    }
    return { card: nameOf(id, tr), title: nameOf(id, tr), heads, cells, more, ready: ok, checks };
  }

  /* ---------------- the facts of a result ---------------- */
  function facts(pr, T, unit) { const g = (unit && unit.design) || {}; return { pr, T, unit: unit || {}, g, n: unit && fin(unit.n) ? unit.n : 0, rows: unit && fin(unit.rows) ? unit.rows : 0, left: unit && fin(unit.leftMissing) ? unit.leftMissing : 0 }; }
  function read(p) { const Rs = p.result; return facts(Rs.primary.result, Rs.primary.test, (Rs.handover && Rs.handover.unit) || {}); }
  const tableEl = (el, t, many) => el('table', { class: 'rtab cm' }, (many || t.showTitle) && t.title ? el('caption', { text: t.title }) : null, el('thead', {}, el('tr', {}, t.head.map(h => el('th', { text: h })))),
    el('tbody', {}, t.rows.map(r => el('tr', {}, r.map((c, i) => el(i ? 'td' : 'th', { text: c, class: i ? (/ to /.test(c) ? 'nw ci' : 'nw') : null }))))));
  const checkList = (el, tr, ck) => (ck.length ? [el('h3', { class: 'ckh', text: tr('Checks') }), el('ul', { class: 'chk' }, ck.map(t => el('li', { text: t })))] : []);
  const WARN = { limit_at_bound: 'An EC50 sits at the edge of the doses tested, so the curve was not seen to turn there.', phases_not_separated: 'The two EC50 values are less than 0.1 log units apart, so the two parts are not separated.',
    weakly_identified: 'Some values are only weakly fixed by these data: the share of the first part is near 0 or 1, an EC50 has a standard error above one log unit, or a slope is at its limit or less certain than its own size. Treat the description in two parts with caution.',
    slope_differs_from_1: 'The slope differs from 1, so the antagonist does not behave as a simple competitive antagonist, and pA2 is then an empirical value, not an equilibrium constant.', kob_not_above_koff: 'kob is not above koff, so kon and Kd cannot be worked out.' };
  const head4 = (tr, l, first) => [first || tr('Parameter'), tr('Estimate'), tr('SE'), lvlOf(l, tr)];
  const prow = (label, e, se, ci, f, tr) => [label, f(e), fin(se) ? f(se) : '', ci ? ciOf(ci, tr, f) : ''];
  const PAL = ['#0072B2', '#D55E00', '#009E73', '#CC79A7', '#E69F00', '#56B4E9', '#7A6A00', '#6B4C9A', '#444444', '#B2182B'];
  const LOG = Math.LN10;

  function model(x, tr) {
    const pr = x.pr, g = x.g, id = x.T, yN = bare(g.y), xN = bare(g.x), xu = unitIn(g.x), yu = unitIn(g.y), L = pr.level, f3 = sig, lvl = lvlOf(L, tr), W = String(xN);
    const out = { words: [], tables: [], cautions: [], est: [], plot: { pts: [], curves: [], series: [], xlab: '', ylab: wrapU(yN, yu), xlog: false, xIsLog: false } };
    const head = head4(tr, L), nR = cnt(x.rows, '1 reading', '{n} readings', tr), E = pr.estimates || {}, S = pr.se || {}, I = pr.intervals || {};
    const parEst = nm => (pr.parameters || []).find(q => q.name === nm);
    const prm = (label, nm, f) => { const q = parEst(nm); return q ? prow(label, q.estimate, q.se, q.interval, f || f3, tr) : null; };
    const pts = (series) => (g.points || []).slice(0, MOST_POINTS).map(q => ({ x: q[0], y: q[1], s: series ? q[2] : 0 }));
    const shown = (g.points || []).length > MOST_POINTS ? ' ' + tr('The first {m} of {k} readings are drawn.', { m: MOST_POINTS, k: g.points.length }) : '';
    out.plot.note = shown;
    if (id === 'binding_saturation') {
      const tot = g.model === 'total';
      out.words.push(tr('A one-site model was fitted to {n}: the maximum binding (Bmax) is {b} and the Kd, the concentration giving half of it, is {k} ({ci} {c}).', { n: nR, b: withU(E.Bmax, yu), k: withU(E.Kd, xu), ci: lvl, c: ciOf([I.Kd.lower, I.Kd.upper], tr, f3) }));
      out.tables.push({ title: tr('Fit'), head, rows: [prow(lbl('Bmax', yu), E.Bmax, S.Bmax, [I.Bmax.lower, I.Bmax.upper], f3, tr), prow(lbl('Kd', xu), E.Kd, S.Kd, [I.Kd.lower, I.Kd.upper], f3, tr)].concat(tot ? [prow(lbl('NS', yu && xu ? yu + '/' + xu : ''), E.NS, S.NS, [I.NS.lower, I.NS.upper], f3, tr)] : []), showTitle: false });
      out.plot.pts = pts(); out.plot.xlab = wrapU(xN, xu); out.plot.curves.push({ s: 0, kind: 'sat', params: tot ? { Bmax: E.Bmax, Kd: E.Kd, NS: E.NS } : { Bmax: E.Bmax, Kd: E.Kd } });
      out.est = [[tr('Model'), tot ? tr('specific plus non-specific binding') : tr('specific binding alone')], [tr('Residual SD'), sig(pr.sigma, 4)], [tr('Residual degrees of freedom'), String(pr.df)]];
    } else if (id === 'binding_competitive') {
      const ki = fin(pr.Ki);
      out.words.push(ki ? tr('A one-site competition curve was fitted to {n}: the IC50 is {ic} and the inhibition constant Ki is {k} ({ci} {c}).', { n: nR, ic: withU(pr.IC50, xu), k: withU(pr.Ki, xu), ci: lvl, c: ciOf([pr.KiInterval.lower, pr.KiInterval.upper], tr, f3) })
        : tr('A one-site competition curve was fitted to {n}: the IC50 is {ic} ({ci} {c}).', { n: nR, ic: withU(pr.IC50, xu), ci: lvl, c: ciOf([pr.IC50Interval.lower, pr.IC50Interval.upper], tr, f3) }));
      const rows = [prow(lbl('log10 IC50', xu), E.logIC50, S.logIC50, [I.logIC50.lower, I.logIC50.upper], p2, tr), [lbl('IC50', xu), f3(pr.IC50), '', ciOf([pr.IC50Interval.lower, pr.IC50Interval.upper], tr, f3)]];
      if (ki) rows.push(prow(lbl('log10 Ki', xu), pr.logKi, pr.seLogKi, [pr.logKiInterval.lower, pr.logKiInterval.upper], p2, tr), [lbl('Ki', xu), f3(pr.Ki), '', ciOf([pr.KiInterval.lower, pr.KiInterval.upper], tr, f3)]);
      rows.push(prow(lbl('Bottom', yu), E.bottom, S.bottom, [I.bottom.lower, I.bottom.upper], f3, tr), prow(lbl('Top', yu), E.top, S.top, [I.top.lower, I.top.upper], f3, tr));
      out.tables.push({ title: tr('Fit'), head, rows, showTitle: false });
      out.plot.pts = pts(); out.plot.xIsLog = true; out.plot.xlab = tr('log10 {x}', { x: wrapU(xN, xu) }); out.plot.curves.push({ s: 0, kind: 'comp', params: { bottom: E.bottom, top: E.top, logIC50: E.logIC50 } });
      out.est = [[tr('Residual SD'), sig(pr.sigma, 4)], [tr('Residual degrees of freedom'), String(pr.df)]].concat(ki ? [[tr('Cheng and Prusoff'), tr('Ki = IC50 / (1 + [L] / Kd), with [L] = {l} and Kd = {k}', { l: sig(pr.radioligand), k: sig(pr.kd) })]] : []);
      if (!ki) out.cautions.push(tr('Without the labelled ligand concentration and its Kd, only the IC50 is given; it depends on the labelled ligand concentration used.'));
    } else if (id === 'binding_association') {
      const kon = fin(pr.kon), tu = unitIn(g.x);
      out.words.push(kon ? tr('A single exponential rise was fitted to {n}: the observed rate kob is {k}, the half-time {h}, and with koff = {o} the on-rate kon is {on} and Kd is {kd}.', { n: nR, k: withU(E.kob, per(tu)), h: withU(pr.halfTime, tu), o: sig(pr.koff), on: sig(pr.kon), kd: sig(pr.kd) })
        : tr('A single exponential rise was fitted to {n}: the observed rate kob is {k} and the half-time {h}.', { n: nR, k: withU(E.kob, per(tu)), h: withU(pr.halfTime, tu) }));
      const rows = [prow(lbl('Ymax', yu), E.Ymax, S.Ymax, [I.Ymax.lower, I.Ymax.upper], f3, tr), prow(lbl('kob', per(tu)), E.kob, S.kob, [I.kob.lower, I.kob.upper], f3, tr), prow(lbl(tr('Half-time'), tu), pr.halfTime, pr.seHalfTime, null, f3, tr)];
      if (kon) rows.push(prow('kon', pr.kon, pr.seKon, null, f3, tr), prow('Kd', pr.kd, pr.seKd, null, f3, tr));
      out.tables.push({ title: tr('Fit'), head, rows, showTitle: false });
      out.plot.pts = pts(); out.plot.xlab = wrapU(xN, xu); out.plot.curves.push({ s: 0, kind: 'rise', params: { Ymax: E.Ymax, kob: E.kob } });
      out.est = [[tr('Residual SD'), sig(pr.sigma, 4)], [tr('Residual degrees of freedom'), String(pr.df)]].concat(kon ? [[tr('Ligand concentration and koff'), tr('{l} and {k}, taken as known', { l: sig(pr.ligand), k: sig(pr.koff) })]] : []);
      if ((pr.warnings || []).includes('kob_not_above_koff')) out.cautions.push(tr(WARN.kob_not_above_koff));
      if (!kon) out.cautions.push(tr('Without the ligand concentration and koff, only kob and the half-time are given.'));
    } else if (id === 'binding_dissociation') {
      const tu = unitIn(g.x);
      out.words.push(tr('A single exponential decay with a plateau was fitted to {n}: the dissociation rate koff is {k} and the half-life {h}.', { n: nR, k: withU(E.koff, per(tu)), h: withU(pr.halfLife, tu) }));
      out.tables.push({ title: tr('Fit'), head, rows: [prow(lbl('Y0', yu), E.Y0, S.Y0, [I.Y0.lower, I.Y0.upper], f3, tr), prow(lbl('NS', yu), E.NS, S.NS, [I.NS.lower, I.NS.upper], f3, tr), prow(lbl('koff', per(tu)), E.koff, S.koff, [I.koff.lower, I.koff.upper], f3, tr), prow(lbl(tr('Half-life'), tu), pr.halfLife, pr.seHalfLife, null, f3, tr)], showTitle: false });
      out.plot.pts = pts(); out.plot.xlab = wrapU(xN, xu); out.plot.curves.push({ s: 0, kind: 'fall', params: { Y0: E.Y0, NS: E.NS, koff: E.koff } });
      out.est = [[tr('Residual SD'), sig(pr.sigma, 4)], [tr('Residual degrees of freedom'), String(pr.df)]];
    } else if (id === 'schild') {
      const o = pr.slopeOneTest, from = g.from;
      out.words.push(tr('The Schild regression of {n} readings has a slope of {s} ({ci} {c}) and a pA2 of {a}; a test of the slope against 1 gave t({d}) = {t}, {p}.', { n: pr.n, s: sig(pr.slope), ci: lvl, c: ciOf([pr.slopeInterval.lower, pr.slopeInterval.upper], tr, f3), a: p2(pr.pA2), d: o.df, t: sig(o.t), p: pEq(o.p) }));
      out.words.push(tr('With the slope held at 1, pKB is {k} ({ci} {c}).', { k: p2(pr.pKB), ci: lvl, c: ciOf([pr.pKBInterval.lower, pr.pKBInterval.upper], tr, p2) }));
      out.tables.push({ title: tr('Regression of log10 (dose ratio − 1) on log10 antagonist concentration'), head, rows: [prow(tr('Slope'), pr.slope, pr.seSlope, [pr.slopeInterval.lower, pr.slopeInterval.upper], f3, tr), prow(tr('Intercept'), pr.intercept, pr.seIntercept, null, f3, tr)], showTitle: false });
      out.tables.push({ title: tr('Antagonist affinity'), head: [tr('Quantity'), tr('Estimate'), tr('SE'), lvl], rows: [[tr('pA2'), p2(pr.pA2), '', ''], [lbl('KB', 'M'), f3(pr.KB), '', ''], prow(tr('pKB, slope held at 1'), pr.pKB, pr.sePKB, [pr.pKBInterval.lower, pr.pKBInterval.upper], p2, tr)] });
      out.tables.push({ title: tr('Test of slope = 1'), head: [tr('t'), tr('df'), 'P'], rows: [[sig(o.t), String(o.df), pCell(o.p)]] });
      out.plot.xIsLog = true; out.plot.xlab = tr('log10 {x}', { x: wrapU(bare(g.x), 'M') }); out.plot.ylab = tr('log10 (dose ratio − 1)'); out.plot.pts = (pr.points || []).map(q => ({ x: q.logAntagonist, y: q.logDoseRatioMinus1, s: 0 }));
      out.plot.curves.push({ s: 0, kind: 'line', params: { slope: pr.slope, intercept: pr.intercept } }); out.plot.schild = true;
      out.est = [[tr('Dose ratios from'), from === 'ec50' ? tr('the EC50 at each antagonist concentration, over {c}', { c: sig(g.control) }) : tr('the dose ratio column')], [tr('Antagonist concentration'), tr('turned from {u} into mol/L before the fit', { u: g.concUnit === 'uM' ? 'µM' : g.concUnit })], [tr('Degrees of freedom'), String(pr.df)], [tr('Residual sum of squares'), sig(pr.rss, 4)]];
      if ((pr.warnings || []).includes('slope_differs_from_1')) out.cautions.push(tr(WARN.slope_differs_from_1));
      if (pr.n < 5) out.cautions.push(tr('Only {n} readings: the slope and its test rest on very few points.', { n: pr.n }));
    } else if (id === 'operational_model') {
      const Cs = pr.curves || [], fixed = fin(pr.emFixed), par = nm => parEst(nm);
      out.words.push(tr('The operational model was fitted to {k} curves together ({n}), with one system maximum, slope and affinity: log10 KA is {a}, and log10 tau runs from {lo} to {hi} across the curves.', { k: Cs.length, n: nR, a: p2(par('logKA').estimate), lo: p2(Math.min(...Cs.map(c => c.logTau.estimate))), hi: p2(Math.max(...Cs.map(c => c.logTau.estimate))) }));
      const rows = [prm(lbl('Basal', yu), 'basal', f3)].concat(fixed ? [[lbl('Em', yu), f3(pr.emFixed), '', tr('fixed')]] : [prm(lbl('Em', yu), 'Em', f3)], [prm(lbl('log10 KA', xu), 'logKA', p2), prm(tr('n (slope)'), 'n', f3)]);
      out.tables.push({ title: tr('Shared by every curve'), head, rows });
      const cn = Object.fromEntries((g.curves || []).map(c => [c.name, c.n]));
      out.tables.push({ title: tr('Each curve'), head: [tr('Curve'), tr('n'), tr('log10 tau (SE)'), tr('log10 (tau / KA) (SE)'), lbl(tr('log10 EC50 (SE)'), xu), lbl(tr('Emax (SE)'), yu)],
        rows: Cs.map(c => [cut(c.name, 24), String(cn[c.name] || ''), p2(c.logTau.estimate) + ' (' + p2(c.logTau.se) + ')', p2(c.logTauOverKA.estimate) + ' (' + p2(c.logTauOverKA.se) + ')', p2(c.logEC50.estimate) + ' (' + p2(c.logEC50.se) + ')', f3(c.emax.estimate) + ' (' + f3(c.emax.se) + ')']) });
      out.plot.xlog = true; out.plot.xlab = tr('log10 {x}', { x: wrapU(xN, xu) }); out.plot.pts = pts(true); out.plot.series = Cs.map(c => c.name);
      Cs.forEach((c, j) => out.plot.curves.push({ s: j, kind: 'op', params: { basal: par('basal').estimate, Em: fixed ? pr.emFixed : par('Em').estimate, logKA: par('logKA').estimate, n: par('n').estimate, logTau: c.logTau.estimate } }));
      out.est = Cs.map(c => [c.name, tr('log10 tau {t} ({l} {a}); log10 (tau / KA) {r} ({l} {b})', { t: p2(c.logTau.estimate), l: lvl, a: ciOf(c.logTau.interval, tr, p2), r: p2(c.logTauOverKA.estimate), b: ciOf(c.logTauOverKA.interval, tr, p2) })])
        .concat([[tr('Residual SD'), sig(pr.sigma, 4)], [tr('Residual degrees of freedom'), String(pr.df)], [tr('R²'), sig(pr.rSquared, 3)]]);
      if (fixed) out.cautions.push(tr('The system maximum was held at {v}, as you typed it, not fitted.', { v: sig(pr.emFixed) }));
      if (Cs.length === 1) out.cautions.push(tr('One curve cannot give both KA and tau unless the system maximum is known; it was held at the value typed.'));
    } else {
      const bell = id === 'dose_bell', par = nm => parEst(nm);
      const lo1 = par('logEC50_1'), lo2v = par('logEC50_2');
      out.words.push(bell ? tr('A bell-shaped curve was fitted to {n}: the response rises about log10 EC50 {a} to a peak of {p} and falls about log10 EC50 {b} to {f}.', { n: nR, a: p2(lo1.estimate), p: withU(par('peak').estimate, yu), b: p2(lo2v.estimate), f: withU(par('final').estimate, yu) })
        : tr('A curve of two parts was fitted to {n}: the first part, {f} of the rise, is centred at log10 EC50 {a} and the second at {b}.', { n: nR, f: sig(par('fraction1').estimate), a: p2(lo1.estimate), b: p2(lo2v.estimate) }));
      const rows = bell ? [prm(lbl('Base', yu), 'base'), prm(lbl('Peak', yu), 'peak'), prm(lbl('Final', yu), 'final')] : [prm(lbl('Bottom', yu), 'bottom'), prm(lbl('Top', yu), 'top'), prm(tr('Share of the first part'), 'fraction1')];
      rows.push(prm(lbl('log10 EC50, first', xu), 'logEC50_1', p2), prm(tr('Slope, first'), 'hill1'), prm(lbl('log10 EC50, second', xu), 'logEC50_2', p2), prm(tr('Slope, second'), 'hill2'));
      out.tables.push({ title: tr('Fit'), head, rows, showTitle: false });
      out.plot.xlog = true; out.plot.xlab = tr('log10 {x}', { x: wrapU(xN, xu) }); out.plot.pts = pts();
      out.plot.curves.push({ s: 0, kind: bell ? 'bell' : 'bi', params: Object.fromEntries((pr.parameters || []).map(q => [q.name, q.estimate])) });
      out.est = [[tr('Residual SD'), sig(pr.sigma, 4)], [tr('Residual degrees of freedom'), String(pr.df)], [tr('R²'), sig(pr.rSquared, 3)], [tr('Starts that reached the best fit'), String(pr.startsAgreeing)]];
      for (const w of pr.warnings || []) if (WARN[w]) out.cautions.push(tr(WARN[w]));
    }
    if (!(['dose_biphasic', 'dose_bell'].includes(id)) && Array.isArray(pr.warnings)) for (const w of pr.warnings) if (WARN[w] && !out.cautions.includes(tr(WARN[w]))) out.cautions.push(tr(WARN[w]));
    if (x.left) out.cautions.push(tr('Rows left out for a missing value: {k}.', { k: x.left }));
    return out;
  }
  const wrapU = (n, u) => (u ? n + ' (' + u + ')' : n);
  const drawable = x => !!x.pr && x.pr.ok === true && model(x, s => s).plot.pts.length > 0;

  /* ---------------- the figure: the readings with the curve fitted to them, or the Schild plot ---------------- */
  const esc = s => String(s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f￾￿]|[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g, '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const INK = '#1d2b3a';
  const T = (px, py, t, o, fs) => '<text x="' + px.toFixed(1) + '" y="' + py.toFixed(1) + '" font-size="' + (fs || 12) + '" fill="' + INK + '"' + (o || '') + '>' + esc(t) + '</text>';
  function ticks(lo, hi) {
    if (!fin(lo) || !fin(hi) || !fin(hi - lo)) return [];
    if (!(hi > lo)) hi = lo + 1;
    const raw = (hi - lo) / 5, mag = Math.pow(10, Math.floor(Math.log10(raw))), step = [1, 2, 5, 10].map(k => k * mag).find(v => v >= raw) || mag, out = [];
    if (!fin(step) || !(step > 0)) return [];
    for (let k = Math.ceil(lo / step - 1e-9); k * step <= hi + step * 1e-9 && out.length < 11; k++) out.push(Number((k * step).toPrecision(12)));
    return out;
  }
  const axisTxt = v => grp(String(v)).replace('-', '−');
  const sg = (L, n, X) => 1 / (1 + Math.pow(10, (L - X) * n));
  /* the curve of a fit at x (a concentration, a time, or a log10 value, as the figure's axis holds it); only the engine's own estimates enter */
  function curveAt(c, x) {
    if (typeof c.fn === 'function') return c.fn(x);   /* a family that draws its own curve through this plot (families/curveforms.js) gives the function of x; its params are still written on the line */
    const p = c.params;
    switch (c.kind) {
      case 'sat': return p.Bmax * x / (p.Kd + x) + (fin(p.NS) ? p.NS * x : 0);
      case 'comp': return p.bottom + (p.top - p.bottom) / (1 + Math.pow(10, x - p.logIC50));
      case 'rise': return p.Ymax * (1 - Math.exp(-p.kob * x));
      case 'fall': return (p.Y0 - p.NS) * Math.exp(-p.koff * x) + p.NS;
      case 'line': return p.intercept + p.slope * x;
      case 'op': { const tn = Math.pow(10, p.n * p.logTau), KA = Math.pow(10, p.logKA), A = x, gg = tn * Math.pow(A, p.n) / (Math.pow(A + KA, p.n) + tn * Math.pow(A, p.n)); return p.basal + (p.Em - p.basal) * gg; }
      case 'bi': { const X = Math.log10(x); return p.bottom + (p.top - p.bottom) * (p.fraction1 * sg(p.logEC50_1, p.hill1, X) + (1 - p.fraction1) * sg(p.logEC50_2, p.hill2, X)); }
      default: { const X = Math.log10(x); return p.base + (p.peak - p.base) * sg(p.logEC50_1, p.hill1, X) + (p.final - p.peak) * sg(p.logEC50_2, p.hill2, X); }
    }
  }
  function plotSvg(m, tr) {
    const P = m.plot, W = 520, H = 330, Lm = 66, Rm = 16, Tp = 14, Bm = 50, n = P.series.length, legendH = n > 1 ? 0 : 0;
    const pos = x => (P.xlog ? (x > 0 ? Math.log10(x) : NaN) : x);   /* the position of a reading on the axis; 0 on a log axis is drawn at a break */
    const finPos = P.pts.map(q => pos(q.x)).filter(fin), hasZero = P.xlog && P.pts.some(q => q.x === 0);
    if (!finPos.length) return '';
    let a = Math.min(...finPos), b = Math.max(...finPos); if (!(b > a)) { a -= 1; b += 1; }
    const span = b - a, gap = hasZero ? Math.max(0.6, span * 0.1) : 0, zeroAt = a - gap;
    const xa = (hasZero ? zeroAt : a) - span * 0.04, xb = b + span * 0.04, px = v => Lm + ((v - xa) / (xb - xa)) * (W - Lm - Rm);
    const xOf = q => (P.xlog && !(q.x > 0) ? zeroAt : pos(q.x));
    const N = 160, curves = P.curves.map(c => { const d = []; for (let i = 0; i <= N; i++) { const t = a + (b - a) * i / N, x = P.xlog ? Math.pow(10, t) : t, y = curveAt(c, x); if (fin(y)) d.push([t, y]); } return { c, d }; });
    const refs = Array.isArray(P.refs) ? P.refs : [];   /* reference lines a family asks for (families/curvetests.js): { axis: 'x' | 'y', v, lo?, hi?, kind }; a band when lo and hi are given */
    const ys = P.pts.map(q => q.y).concat(...curves.map(q => q.d.map(r => r[1])), refs.filter(r => r.axis === 'y').map(r => r.v)).filter(fin);
    let lo = Math.min(...ys), hi = Math.max(...ys); if (!(hi > lo)) { lo -= 1; hi += 1; } const pad = (hi - lo) * 0.06; lo -= pad; hi += pad;
    const py = v => Tp + (1 - (v - lo) / (hi - lo)) * (H - Tp - Bm), col = j => PAL[j % PAL.length];
    let s = '<line x1="' + Lm + '" x2="' + (W - Rm) + '" y1="' + (H - Bm) + '" y2="' + (H - Bm) + '" stroke="' + INK + '"/><line x1="' + Lm + '" x2="' + Lm + '" y1="' + Tp + '" y2="' + (H - Bm) + '" stroke="' + INK + '"/>';
    for (const t of ticks(a, b)) s += '<line x1="' + px(t).toFixed(1) + '" x2="' + px(t).toFixed(1) + '" y1="' + (H - Bm) + '" y2="' + (H - Bm + 5) + '" stroke="' + INK + '"/>' + T(px(t), H - Bm + 19, axisTxt(t), ' text-anchor="middle"');
    if (hasZero) s += '<line x1="' + px(zeroAt).toFixed(1) + '" x2="' + px(zeroAt).toFixed(1) + '" y1="' + (H - Bm) + '" y2="' + (H - Bm + 5) + '" stroke="' + INK + '"/>' + T(px(zeroAt), H - Bm + 19, '0', ' text-anchor="middle"');
    for (const t of ticks(lo, hi)) s += '<line x1="' + (Lm - 5) + '" x2="' + Lm + '" y1="' + py(t).toFixed(1) + '" y2="' + py(t).toFixed(1) + '" stroke="' + INK + '"/>' + T(Lm - 8, py(t) + 4, axisTxt(t), ' text-anchor="end"');
    for (const r of refs) {
      const at = v => (r.axis === 'x' ? px(pos(v)) : py(v)), v0 = at(r.v);
      if (!fin(v0) || (r.axis === 'x' && (v0 < Lm || v0 > W - Rm))) continue;
      if (fin(r.lo) && fin(r.hi)) { const a0 = at(r.lo), a1 = at(r.hi); if (fin(a0) && fin(a1)) { const lo = Math.min(a0, a1), hi = Math.max(a0, a1); s += r.axis === 'x' ? '<rect class="refband" x="' + Math.max(Lm, lo).toFixed(1) + '" y="' + Tp + '" width="' + Math.max(0, Math.min(W - Rm, hi) - Math.max(Lm, lo)).toFixed(1) + '" height="' + (H - Tp - Bm) + '" fill="' + INK + '" fill-opacity="0.12" data-lo="' + r.lo + '" data-hi="' + r.hi + '"/>' : '<rect class="refband" x="' + Lm + '" y="' + lo.toFixed(1) + '" width="' + (W - Lm - Rm) + '" height="' + (hi - lo).toFixed(1) + '" fill="' + INK + '" fill-opacity="0.12" data-lo="' + r.lo + '" data-hi="' + r.hi + '"/>'; } }
      s += r.axis === 'x' ? '<line class="ref" data-axis="x" data-v="' + r.v + '" data-kind="' + (r.kind || '') + '" x1="' + v0.toFixed(1) + '" x2="' + v0.toFixed(1) + '" y1="' + Tp + '" y2="' + (H - Bm) + '" stroke="' + INK + '" stroke-dasharray="5 4"/>' : '<line class="ref" data-axis="y" data-v="' + r.v + '" data-kind="' + (r.kind || '') + '" x1="' + Lm + '" x2="' + (W - Rm) + '" y1="' + v0.toFixed(1) + '" y2="' + v0.toFixed(1) + '" stroke="' + INK + '" stroke-dasharray="5 4"/>';
    }
    for (const { c, d } of curves) s += '<path class="fit" fill="none" stroke="' + col(c.s) + '" stroke-width="1.8" data-kind="' + c.kind + '" data-series="' + c.s + '"' + Object.entries(c.params).map(([k, v]) => ' data-p-' + k + '="' + v + '"').join('') + ' d="' + d.map((r, i) => (i ? 'L' : 'M') + px(r[0]).toFixed(1) + ' ' + py(r[1]).toFixed(1)).join('') + '"/>';
    for (const q of P.pts) { const X = xOf(q); if (fin(X) && fin(q.y)) s += '<circle class="pt" cx="' + px(X).toFixed(1) + '" cy="' + py(q.y).toFixed(1) + '" r="3.6" fill="' + col(q.s) + '" fill-opacity="0.75" stroke="#fff" stroke-width="0.8" data-x="' + q.x + '" data-y="' + q.y + '" data-series="' + q.s + '"/>'; }
    if (n > 1) P.series.slice(0, 10).forEach((nm, j) => { s += '<circle cx="' + (Lm + 12) + '" cy="' + (Tp + 10 + j * 16) + '" r="4" fill="' + col(j) + '"/>' + T(Lm + 22, Tp + 14 + j * 16, cut(nm, 24), '', 11); });
    s += T((Lm + W - Rm) / 2, H - 8, R.cap1(P.xlab), ' text-anchor="middle"') + T(0, 0, R.cap1(P.ylab), ' text-anchor="middle" transform="translate(14 ' + ((Tp + H - Bm) / 2).toFixed(1) + ') rotate(-90)"');
    return '<svg viewBox="0 0 ' + W + ' ' + H + '" font-family="Lexend,sans-serif" role="img" aria-label="' + esc(P.schild ? tr('Schild plot with its regression line') : tr('The readings with the fitted curve')) + '">' + s + '</svg>';
  }
  function capOf(x, m, tr) {
    const P = m.plot;
    if (P.schild) return tr('Schild plot of {n} readings (dots) with the regression line (slope {s}).', { n: x.pr.n, s: sig(x.pr.slope) }) + P.note;
    if (P.series.length > 1) return tr('Readings (dots, n = {n} on {k} curves) with the operational model fitted to all curves together (lines).', { n: whole(x.rows), k: P.series.length }) + P.note;
    return tr('Readings (dots, n = {n}) with the fitted curve (line).', { n: whole(x.rows) }) + P.note;
  }
  function figure(x, kit) {
    const { el, tr } = kit;
    if (!drawable(x)) return el('p', { class: 'later-note', text: tr('The figure could not be drawn.') });
    const m = model(x, tr);
    return el('figure', { class: 'rfig' }, el('div', { class: 'svgbox', svg: plotSvg(m, tr) }), el('figcaption', {}, el('b', { text: tr('Figure 1.') + ' ' }), capOf(x, m, tr)), kit.editLink());
  }

  /* ---------------- the Result page ---------------- */
  function view(p, kit) {
    const { el, tr } = kit, x = read(p), m = model(x, tr);
    return { words: m.words, table: el('div', {}, ...m.tables.map(t => tableEl(el, t, m.tables.length > 1)), ...checkList(el, tr, m.cautions)), figure: figure(x, kit) };
  }
  const HOW = {
    binding_saturation: 'Nonlinear least squares of B = Bmax x / (Kd + x), or with a non-specific part + NS x, from several starting values; standard errors from s² (J′J)⁻¹ and Wald t intervals on n minus the number of parameters degrees of freedom (Motulsky and Christopoulos 2004)',
    binding_competitive: 'Nonlinear least squares of bottom + (top − bottom) / (1 + 10^(x − log IC50)) on the log10 competitor concentration (one site, slope −1); Ki = IC50 / (1 + [L] / Kd) by Cheng and Prusoff (1973), with [L] and Kd taken as known',
    binding_association: 'Nonlinear least squares of Y = Ymax (1 − exp(−kob t)); kon = (kob − koff) / [L] and Kd = koff / kon, with koff and [L] taken as known and the standard errors by the delta method from kob',
    binding_dissociation: 'Nonlinear least squares of Y = (Y0 − NS) exp(−koff t) + NS; half-life = ln 2 / koff, its standard error by the delta method',
    schild: 'Least squares of log10 (dose ratio − 1) on log10 antagonist concentration (Arunlakshana and Schild 1959); pA2 = intercept / slope; t test of the slope against 1; pKB from the mean of log10 (dose ratio − 1) − log10 [B] with the slope held at 1',
    operational_model: 'The operational model E = basal + (Em − basal) τⁿ Aⁿ / ((A + KA)ⁿ + τⁿ Aⁿ) fitted to all curves together by nonlinear least squares, with basal, Em, KA and n shared and τ for each curve (Black and Leff 1983; Black et al. 1985); derived values by the delta method',
    dose_biphasic: 'Nonlinear least squares of bottom + (top − bottom) [f / (1 + 10^((logEC50₁ − x) n₁)) + (1 − f) / (1 + 10^((logEC50₂ − x) n₂))] from a grid of starting values, with logEC50₁ below logEC50₂; refused where one phase describes the data',
    dose_bell: 'Nonlinear least squares of base + (peak − base) / (1 + 10^((logEC50₁ − x) n₁)) + (final − peak) / (1 + 10^((logEC50₂ − x) n₂)) from a grid of starting values, with logEC50₁ below logEC50₂; refused where one phase describes the data' };
  function details(p, kit) {
    const { el, tr, trn, kv } = kit, x = read(p), pr = x.pr, g = x.g, id = x.T, m = model(x, tr);
    const rows = [[tr('Method'), tr(HOW[id])], [tr('Rows from'), tr('the datasheet')]];
    if (id === 'schild') rows.push([tr('Antagonist'), g.x], [g.from === 'ec50' ? tr('Agonist EC50') : tr('Dose ratio'), g.y]);
    else { rows.push([tr('Concentration, time or dose'), g.x], [tr('Response'), g.y]); if (id === 'operational_model') rows.push([tr('Curve'), g.curve]); }
    if (id === 'binding_saturation') rows.push([tr('Fit'), g.model === 'total' ? tr('total binding: specific plus a non-specific part') : tr('specific binding alone')]);
    if (id === 'binding_competitive') rows.push([tr('The column holds'), g.xKind === 'log' ? tr('the log10 of the concentration') : tr('the concentration, turned into its log10 here')]);
    return { died: false, unit: tr('Reading'), data: [], test: [el('h3', { text: tr('Method') }), kv(rows), el('h3', { text: tr('Estimate') }), kv(m.est)].concat(m.cautions.length ? [el('h3', { text: tr('Checks') }), el('ul', { class: 'chk' }, m.cautions.map(t => el('li', { text: t })))] : []),
      analysed: trn(x.n, '1 reading', '{n} readings'), entered: fin(x.unit.rows) ? trn(x.unit.rows + x.left, '1 reading', '{n} readings') : undefined };
  }

  /* ---------------- the report ---------------- */
  function ofReport(c, kit) { const m = c.measures[0], r = kit.R(c, m); return Object.assign(facts(r.primary.result, r.primary.test, r.unit || {}), { mm: m }); }
  const wrapHead = h => String(h).split(' ').reduce((ls, w) => { const l = ls[ls.length - 1]; if (l && (l + ' ' + w).length <= 18) ls[ls.length - 1] = l + ' ' + w; else ls.push(w); return ls; }, []).join('\n');
  const reportDoc = {
    unitWords(c, kit) { return { one: kit.tr('reading'), many: kit.tr('readings') }; },
    methodSentence(c, kit, version) {
      const tr = kit.tr, v = { t: version }, id = c.test, w = { binding_saturation: 'Saturation binding was fitted to a one-site model', binding_competitive: 'Competition binding was fitted to a one-site model', binding_association: 'Association binding was fitted to a single exponential rise',
        binding_dissociation: 'Dissociation was fitted to a single exponential decay', schild: 'A Schild regression was fitted by least squares', operational_model: 'The operational model of agonism was fitted jointly to the curves', dose_biphasic: 'A dose-response curve of two parts was fitted', dose_bell: 'A bell-shaped dose-response curve was fitted' }[id];
      return version ? tr(w + ' in Tally {t}.', v) : tr(w + ' in Tally.');
    },
    results(c, kit) {
      const { tr } = kit, x = ofReport(c, kit), m = model(x, tr), notes = m.cautions;
      return { tables: m.tables.map(t => ({ title: t.title, columns: t.head.map(wrapHead), rows: t.rows })), paragraphs: [kit.bound(m.words.join(' '))].concat(notes, [tr('How the test was chosen, the checks and the methods are in the supplementary information.')]), screenOnly: [notes.length + 1] };
    },
    unitSentence(c, kit) { return kit.tr('Each row is one reading; readings at one concentration are replicates of the same curve.'); },
    question(c, kit) { const tr = kit.tr; return { binding_saturation: tr('How much ligand binds at saturation and at what concentration half of it binds'), binding_competitive: tr('At what concentration a competitor halves the binding of a labelled ligand, and its inhibition constant'), binding_association: tr('How fast binding rises after the ligand is added'),
      binding_dissociation: tr('How fast bound ligand comes off'), schild: tr('How strongly an antagonist shifts an agonist, and whether the shift follows simple competition'), operational_model: tr('The affinity and the efficacy of the agonists'), dose_biphasic: tr('Whether the response has two parts, and where each lies'), dose_bell: tr('Where the response rises and where it falls') }[c.test] || ''; },
    groupsUnit(c, kit) { const x = ofReport(c, kit); return cnt(x.rows, '1 reading', '{n} readings', kit.tr); },
    methodsFirst(c, kit) { const x = ofReport(c, kit); return kit.rich('{t}', { t: cnt(x.rows, '1 reading was read.', '{n} readings were read.', kit.tr) }); },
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
      const svg = plotSvg(model(x, tr), tr), vb = /viewBox="0 0 (\d+) (\d+)"/.exec(svg), w = Math.min(pageW, 130), h = Math.round(w * vb[2] / vb[1] * 10) / 10;
      return { ok: true, svg: svg.replace('<svg viewBox', '<svg width="' + w + 'mm" height="' + h + 'mm" viewBox'), page: { w, h } };
    },
  };

  /* the parts another curve family draws on (families/curveforms.js), looked up when used because that file loads first */
  const helpers = { sig, p2, grp, whole, ciOf, lvlOf, cnt, lbl, withU, per, bare, unitIn, cut, tableEl, checkList, wrapHead, wrapU, esc, sel, txtBox, opts, rowId, nameOne, textOne, choiceOf, spaced };
  R.register({ id: 'receptor', tests: TESTS, names: NAMES, fits, runs, view, details, input, perUnit, plans, named, planWords, planCompares, planCount, plannedAs, asks, gather, screen, reportDoc, listOnly: true, unitOfPlan: true, plotSvg, model, helpers });
})(typeof window !== 'undefined' ? window : globalThis);
