// Five tests, each picked from the list (listOnly; job stats-g11-s3, 13 Dec 2026; rows 11.1 and 10.13 of docs/STATS-LIST.md):
//   plate_normalise                every well of a plate as a percentage between the blank wells (0%) and the control wells (100%) of its own plate (engine door plate_normalise)
//   standard_curve_interpolation   unknowns read from a four or five parameter curve through standards, with intervals and flags (engine door standard_curve_interpolation)
//   curve_area                     the area under one curve above a baseline, with its standard error and its peaks (engine door curve_area)
//   curve_smooth                   a moving average of one curve (engine door curve_smooth)
//   curve_derivative               the first or second slope of one curve (engine door curve_derivative)
// The hand-over (handover.js g11c*) reads named columns or text typed in a box: every choice (which words are controls and blanks, the mean or the median, the curve, the limits, the baseline, the
// neighbours, the order of the slope) is the user's, chosen or typed on the "You chose" page and never defaulted or read from the data. Numbers come only from the engine; the figures (readings by
// well group, standard curve, shaded area, smoothed curve, slope) are drawn here, the same drawing on the Result page and in the Report. Decisions: docs/jobs/g11-s3/DECISIONS.md. MIT License, Copyright (c) 2026 Daniel Brady.
(function (root) {
  'use strict';
  const R = root.TallyResultFamilies || (typeof module === 'object' && module.exports && typeof require === 'function' ? require('./registry.js') : null);
  if (!R) return;
  const V = { input: { kind: 'variables' }, extra: [], report: true };
  const IDS = ['plate_normalise', 'standard_curve_interpolation', 'curve_area', 'curve_smooth', 'curve_derivative'];
  const TESTS = Object.fromEntries(IDS.map(id => [id, V]));
  const NAMES = { plate_normalise: 'Plate normalisation', standard_curve_interpolation: 'Standard curve', curve_area: 'Area under a curve', curve_smooth: 'Smoothed curve', curve_derivative: 'Slope of a curve' };
  const MISSING = /^(na|n\/a|#n\/a|nan|-|\.)$/i, TYPED_MOST = 5000, MOST_ROWS = 400;
  const fin = v => typeof v === 'number' && Number.isFinite(v);
  const rec = v => v !== null && typeof v === 'object' && !Array.isArray(v);
  const unitIn = s => { const m = /\(([^)]*)\)\s*$/.exec(String(s == null ? '' : s)); return m ? m[1].trim() : ''; };
  const bare = s => String(s == null ? '' : s).replace(/\s*\([^)]*\)\s*$/, '').trim();
  const cut = (s, n) => { s = String(s); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
  const grp = t => String(t).replace(/^(-?)(\d{4,})(?=\.|$)/, (m, sg, d) => sg + d.replace(/\B(?=(\d{3})+$)/g, ','));
  const sig = (v, k = 3) => { if (!fin(v)) return ''; if (v === 0) return '0'; const a = Math.abs(v); return (a >= 1e-4 && a < 1e15 ? grp(String(Number(v.toPrecision(k)))) : v.toPrecision(k)).replace(/-/g, '−'); };
  const pc = v => (fin(v) ? (Number(v.toFixed(1)) === 0 ? '0.0' : grp(v.toFixed(1)).replace(/-/g, '−')) : '');
  const whole = v => grp(String(v));
  const hasCi = c => Array.isArray(c) && c.length === 2 && c.every(fin);
  const ciTxt = (c, tr, k = 3) => (hasCi(c) ? sig(c[0], k) + ' ' + tr('to') + ' ' + sig(c[1], k) : '');
  const nameOf = (id, tr) => (NAMES[id] ? tr(NAMES[id]) : '');
  const cnt = (n, one, many, tr) => (n === 1 ? tr(one, { n }) : tr(many, { n }));
  const lvlOf = (l, tr) => (fin(l) ? tr('{l}% CI', { l: String(Number((l * 100).toPrecision(3))) }) : tr('95% CI'));
  const wrap = (w, s, tr) => (s ? tr('{w} ({u})', { w, u: s }) : w);
  const avg = a => a.reduce((s, v) => s + v, 0) / a.length;
  const sdOf = a => { if (a.length < 2) return null; const m = avg(a); return Math.sqrt(a.reduce((s, v) => s + (v - m) * (v - m), 0) / (a.length - 1)); };

  /* the engine's refusals, under codes the adapter words (engine-adapter.js); a code not here gets its test's general one */
  const REASONS = {
    plate_normalise: { controls_do_not_differ: 'pn_controls_same', controls_missing: 'pn_control_missing' },
    standard_curve_interpolation: { too_few_standards: 'sc_standards_few', bad_limits: 'sc_limits_bad', curve_not_identifiable: 'sc_not_identifiable', fit_failed: 'sc_fit_failed', unknowns_missing: 'sc_unknowns_missing' },
    curve_area: { too_few_points: 'cv_few' }, curve_smooth: { too_few_points: 'cv_few' }, curve_derivative: { too_few_points: 'cv_few' },
  };
  const GENERAL = { plate_normalise: 'pn_layout', standard_curve_interpolation: 'sc_layout', curve_area: 'cv_layout', curve_smooth: 'cv_layout', curve_derivative: 'cv_layout' };

  /* ---------------- the engine ---------------- */
  async function runs(A, id, input, options, unit, call) {
    const primary = Object.assign(await call(A, id, input, options || {}), { test: id }), q = primary.result;
    if (q && q.ok === false) primary.result = Object.assign({}, q, { reason: REASONS[id][q.reason] || GENERAL[id], engineReason: q.reason });
    return { primary, robustness: [], power: null, means: [] };
  }
  function fits(id, input) {
    if (!rec(input)) return 'test_not_in_adapter';
    if (id === 'plate_normalise') return Array.isArray(input.wells) ? null : 'test_not_in_adapter';
    return Array.isArray(input.x) ? null : 'test_not_in_adapter';
  }
  const input = () => ({ groups: [{ name: '', values: [] }], missing: [{ name: '', count: 0 }] });
  const perUnit = () => 1;
  const plans = c => (c.factors === 'one' || !c.factors) && !c.summary && !c.slope && !c.start && !c.sexWithin && !c.log && !c.reps && !c.period && !c.mixed && !c.family;
  const named = (id, c) => [String((c && c.name) || '')];
  const WHAT = { plate_normalise: 'Each well of a plate as a percentage between the blank wells (0%) and the control wells (100%) of its own plate',
    standard_curve_interpolation: 'The concentration of unknown samples, read from a curve fitted to standards, with an interval for each', curve_area: 'The area under one curve above a baseline, with its peaks',
    curve_smooth: 'One curve smoothed by a moving average', curve_derivative: 'The slope of one curve at each point' };
  const planWords = (id, o, tr) => (WHAT[id] ? tr(WHAT[id]) : '');
  const planCompares = () => ({ control: '', pairs: 1 });
  const planCount = (id, o, tr) => ({ level: id === 'standard_curve_interpolation' || id === 'curve_area' ? tr('An estimate with its interval, no test') : tr('No test, no interval'), comparisons: tr('One estimate') });
  const ASKS = ['g11_no_rows', 'g11_both', 'g9_column_gone', 'g9_roles_repeat', 'pn_summary_missing', 'pn_value_column_missing', 'pn_role_column_missing', 'pn_control_label_missing', 'pn_sample_label_missing', 'pn_blank_missing', 'pn_role_label_twice', 'pn_role_unknown', 'pn_rows_missing', 'pn_control_missing',
    'sc_model_missing', 'sc_x_missing', 'sc_y_missing', 'sc_rows_missing', 'sc_unknowns_missing', 'sc_lloq_bad', 'sc_uloq_bad', 'ca_baseline_missing', 'ca_baseline_bad', 'ca_minheight_bad', 'cs_neighbours_missing', 'cs_neighbours_bad', 'cd_order_missing', 'cv_x_missing', 'cv_y_missing', 'cv_rows_missing'];
  const asks = code => ASKS.includes(code);
  const plannedAs = (an, pr) => !!pr && pr.ok === true && !!an && pr.analysis === an.id;

  /* ---------------- the picks ---------------- */
  const choiceOf = a => (a && a.flow && a.flow.choice) || {};
  const nameOne = v => (typeof v === 'string' && v.trim() && v.length <= 200 ? v : '');
  const textOne = v => (typeof v === 'string' && v.trim() && v.length <= TYPED_MOST ? v : '');
  const WORDS = { pnSummary: ['mean', 'median'], pnNoBlank: ['yes'], scModel: ['LL4', 'LL5'], cdOrder: ['1', '2'] };
  const NAMEP = ['pnValue', 'pnRole', 'pnPlate', 'pnGroup', 'pnCtrlLabel', 'pnBlankLabel', 'pnSampleLabel', 'scX', 'scY', 'scName', 'cvX', 'cvY', 'cvSem'];
  const TEXTP = ['pnTyped', 'scTyped', 'scTypedUnknown', 'cvTyped', 'scLloq', 'scUloq', 'caBase', 'caMinHeight', 'csNeighbours'], PICKS = NAMEP.concat(TEXTP, Object.keys(WORDS));
  function picked(c) {
    const P = {};
    for (const k of NAMEP) P[k] = nameOne(c[k]);
    for (const k of TEXTP) P[k] = textOne(c[k]);
    for (const k of Object.keys(WORDS)) P[k] = WORDS[k].includes(c[k]) ? c[k] : '';
    return P;
  }
  const chosenOf = (id, P) => { const o = { id, factors: 'one', k: 0 }; for (const k of PICKS) { const v = P[k]; if (v !== '' && v !== null && v !== undefined) o[k] = v; } return o; };

  /* ---------------- the datasheet ---------------- */
  const spaced = s => String(s).normalize('NFC').trim().replace(/\s+/g, ' ');
  function gather({ t, labels, picks, a, test }, { tr, PL }) {
    const id = test, cols = t.cols.map(c => ({ name: c.name, cells: c.cells.slice(0, t.rows) })), c = Object.assign({}, picks || {}, choiceOf(a)), P = picked(c), s = PL().subj(a);
    const nm = j => String(t.cols[j].name == null ? '' : t.cols[j].name).trim();
    const columns = t.cols.map((_, j) => j).filter(j => nm(j)).map(j => ({ name: nm(j) }));
    const at = name => (name ? t.cols.findIndex((q, j) => nm(j) === name) : -1);
    const distinct = (j, most) => { const seen = new Set(), out = []; if (j < 0) return out; for (let r = 0; r < t.rows && out.length < most; r++) { const x = spaced(t.cols[j].cells[r] == null ? '' : t.cols[j].cells[r]); if (x && x.length <= 200 && !MISSING.test(x) && !seen.has(x)) { seen.add(x); out.push(x); } } return out; };
    const lv = { roles: id === 'plate_normalise' ? distinct(at(P.pnRole), 30) : [] };
    return { sheet: { cols, labels }, rows: [], order: [], measure: tr('Reading'), unit: '', unitShort: '', groupCol: '', measureCol: '', decimals: 2, others: [], holder: '', test: id, columns, picks: P, levels: lv, one: s.one, many: s.many, unitCol: '' };
  }

  /* ---------------- the "You chose" page ---------------- */
  const rowId = (key, t) => { let h = 5381; for (const ch of key + '|' + t) h = ((h * 33) ^ ch.charCodeAt(0)) >>> 0; return 'pc-chk-' + h.toString(36); };
  const sel = (el, label, field, value, opts, save, blank) => el('p', {}, el('label', { class: 'doeo' }, el('span', { text: label }), ' ',
    el('select', { 'aria-label': label, 'data-field': field, onchange: e => save({ [field]: e.currentTarget.value || null }) },
      [el('option', { value: '', text: blank })].concat(opts.map(([v, t]) => el('option', { value: v, text: t, selected: v === value ? true : null }))))));
  const txtBox = (el, label, field, value, save, eg, rows) => el('p', {}, el('label', { class: 'doeo' }, el('span', { text: label }), el('br'),
    el('textarea', { rows: String(rows || 5), cols: '40', placeholder: eg || null, maxlength: String(TYPED_MOST), 'data-field': field, 'aria-label': label, text: value, onchange: e => { const v = e.currentTarget.value; save({ [field]: v.trim() ? v.slice(0, TYPED_MOST) : null }); } })));
  const numBox = (el, label, field, value, save, eg) => el('p', {}, el('label', { class: 'doeo' }, el('span', { text: label }), ' ',
    el('input', { type: 'text', size: '10', inputmode: 'decimal', maxlength: '40', placeholder: eg || null, 'data-field': field, 'aria-label': label, value: value || '', onchange: e => { const v = e.currentTarget.value.trim(); save({ [field]: v ? v.slice(0, 40) : null }); } })));
  function verdict(d, id, W) {
    let b = null;
    try { b = W.TallyHandover.build({ cols: d.sheet.cols, labels: d.sheet.labels, chosen: chosenOf(id, d.picks), options: {} }); } catch (e) { b = null; }
    return b;
  }
  function screen(d, an, kit) {
    const { tr, trn, el, root: W } = kit, id = (an && an.id) || d.test, P = d.picks, dash = '–', b = verdict(d, id, W), ok = !!b && b.ok === true, u = ok ? b.unit : null, g = u ? u.design : {};
    const names = d.columns.map(q => q.name), lv = d.levels, taken = ks => ks.map(k => P[k]).filter(Boolean);
    const src = (ks, typedKeys) => (typedKeys.some(k => P[k]) ? tr('Typed rows') : taken(ks).join(', ') || dash);
    const col = (save, label, field, blank, used) => sel(el, label, field, P[field], names.filter(n => !used.includes(n) || n === P[field]).map(n => [n, n]), save, blank || tr('Choose a column'));
    let more, heads, cells;
    if (id === 'plate_normalise') {
      const used = taken(['pnValue', 'pnRole', 'pnPlate', 'pnGroup']), word = (save, label, field, blank) => sel(el, label, field, P[field], lv.roles.map(w => [w, w]), save, blank || tr('Choose a word'));
      more = save => el('div', { 'data-design': 'plate' },
        sel(el, tr('The 100% and 0% signals of each plate are the'), 'pnSummary', P.pnSummary, [['mean', tr('mean of its control wells and of its blank wells')], ['median', tr('median of its control wells and of its blank wells')]], save, tr('Choose')),
        col(save, tr('Reading column'), 'pnValue', null, used), col(save, tr('Role column (which wells are controls, blanks and samples)'), 'pnRole', null, used), col(save, tr('Plate column (one plate if none)'), 'pnPlate', tr('No column'), used), col(save, tr('Well group column (the figure groups by role if none)'), 'pnGroup', tr('No column'), used),
        word(save, tr('Word for control wells (100% signal; the maximum release of an LDH kit)'), 'pnCtrlLabel'), word(save, tr('Word for blank wells (0% signal; the spontaneous release of an LDH kit)'), 'pnBlankLabel', tr('None')),
        P.pnBlankLabel ? null : sel(el, tr('Blank wells'), 'pnNoBlank', P.pnNoBlank, [['yes', tr('The plates have none; 0 is the 0% signal')]], save, tr('Choose')), word(save, tr('Word for samples'), 'pnSampleLabel'),
        txtBox(el, tr('Or type one line for each well: plate, role (control, blank or sample), reading'), 'pnTyped', P.pnTyped, save, tr('For example:') + '\nP1, control, 1.82\nP1, blank, 0.21\nP1, sample, 0.95', 6));
      heads = [tr('Rows from'), tr('Plates'), tr('Control wells'), tr('Blank wells'), tr('Samples')];
      cells = [src(['pnValue', 'pnRole'], ['pnTyped']), u ? String(g.plates.length) : dash, u ? String(g.nControl) : dash, u ? String(g.nBlank) : dash, u ? String(g.nSample) : dash];
    } else if (id === 'standard_curve_interpolation') {
      const used = taken(['scX', 'scY', 'scName']);
      more = save => el('div', { 'data-design': 'curve' },
        sel(el, tr('Curve'), 'scModel', P.scModel, [['LL4', tr('Four parameters (LL4)')], ['LL5', tr('Five parameters (LL5)')]], save, tr('Choose')),
        col(save, tr('Concentration column (blank for an unknown)'), 'scX', null, used), col(save, tr('Reading column'), 'scY', null, used), col(save, tr('Name column for the unknowns'), 'scName', tr('No column'), used),
        numBox(el, tr('Lower limit of quantification (lowest standard if blank)'), 'scLloq', P.scLloq, save), numBox(el, tr('Upper limit of quantification (highest standard if blank)'), 'scUloq', P.scUloq, save),
        txtBox(el, tr('Or type one line for each standard: concentration, reading'), 'scTyped', P.scTyped, save, tr('For example:') + '\n0.1, 0.07\n1, 0.35\n10, 1.2\n100, 2.2\n1000, 2.4', 6),
        txtBox(el, tr('and one line for each unknown: name, reading (or the reading alone)'), 'scTypedUnknown', P.scTypedUnknown, save, tr('For example:') + '\nA, 0.8\nB, 1.9', 3));
      heads = [tr('Rows from'), tr('Curve'), tr('Standards'), tr('Unknowns')];
      cells = [src(['scX', 'scY'], ['scTyped']), P.scModel === 'LL4' ? tr('Four parameters') : P.scModel === 'LL5' ? tr('Five parameters') : dash, u ? String(u.n) : dash, u ? String(g.unknowns.length) : dash];
    } else {
      const used = taken(['cvX', 'cvY', 'cvSem']), area = id === 'curve_area';
      more = save => el('div', { 'data-design': 'curve' },
        col(save, tr('x column'), 'cvX', null, used), col(save, tr('y column (repeated x values are replicates)'), 'cvY', null, used), area ? col(save, tr('Standard error column (optional)'), 'cvSem', tr('No column'), used) : null,
        area ? numBox(el, tr('Baseline'), 'caBase', P.caBase, save, '0') : null, area ? numBox(el, tr('Smallest peak height to list (all peaks if blank)'), 'caMinHeight', P.caMinHeight, save) : null,
        id === 'curve_smooth' ? numBox(el, tr('Neighbours averaged on each side'), 'csNeighbours', P.csNeighbours, save, '2') : null,
        id === 'curve_derivative' ? sel(el, tr('Slope'), 'cdOrder', P.cdOrder, [['1', tr('First slope')], ['2', tr('Second slope')]], save, tr('Choose')) : null,
        txtBox(el, tr('Or type one line for each point: x, y'), 'cvTyped', P.cvTyped, save, tr('For example:') + '\n0, 1.2\n5, 3.4\n10, 2.1', 6));
      heads = [tr('Rows from'), id === 'curve_area' ? tr('Baseline') : id === 'curve_smooth' ? tr('Neighbours') : tr('Slope'), tr('Points')];
      cells = [src(['cvX', 'cvY'], ['cvTyped']), id === 'curve_area' ? (P.caBase || dash) : id === 'curve_smooth' ? (P.csNeighbours || dash) : P.cdOrder === '1' ? tr('First') : P.cdOrder === '2' ? tr('Second') : dash, u ? String(u.n) : dash];
    }
    const checks = [];
    if (b && !b.ok) { const t = W.TallyEngineAdapter ? W.TallyEngineAdapter.stopWords(b, tr, kit.PL().subj({})) : tr('This cannot be run yet.'); checks.push([false, t, rowId('run', t)]); }
    if (ok) {
      const left = u.leftMissing || 0, t = g.typed ? tr('The rows typed here are used; no datasheet column is read') : tr('Every row chosen is read as one well, standard or point');
      checks.push([true, t, rowId('src', t)]);
      if (left) checks.push([true, tr('Rows left out for a missing value: {k}', { k: left }), rowId('left', 'l')]);
      if (id === 'plate_normalise') checks.push([true, trn(g.plates.length, '1 plate', '{n} plates'), rowId('plates', String(g.plates.length))]);
      if (id === 'standard_curve_interpolation') checks.push([true, trn(u.n, '1 standard', '{n} standards'), rowId('std', String(u.n))]);
    }
    return { card: nameOf(id, tr), title: nameOf(id, tr), heads, cells, more, ready: ok, checks };
  }

  /* ---------------- the facts of a result ---------------- */
  function facts(pr, T, unit) { const g = (unit && unit.design) || {}; return { pr, T, unit: unit || {}, g, n: unit && fin(unit.n) ? unit.n : 0, rows: unit && fin(unit.rows) ? unit.rows : 0, left: unit && fin(unit.leftMissing) ? unit.leftMissing : 0 }; }
  function read(p) { const Rs = p.result; return facts(Rs.primary.result, Rs.primary.test, (Rs.handover && Rs.handover.unit) || {}); }
  const tableEl = (el, t, many) => el('table', { class: 'rtab cm' }, (many || t.showTitle) && t.title ? el('caption', { text: t.title }) : null, el('thead', {}, el('tr', {}, t.head.map(h => el('th', { text: h })))),
    el('tbody', {}, t.rows.map(r => el('tr', {}, r.map((c, i) => el(i ? 'td' : 'th', { text: c, class: i ? (/ to /.test(c) ? 'nw ci' : 'nw') : null }))))));
  const checkList = (el, tr, ck) => (ck.length ? [el('h3', { class: 'ckh', text: tr('Checks') }), el('ul', { class: 'chk' }, ck.map(t => el('li', { text: t })))] : []);
  const xUnit = x => unitIn(x.g.xName), yUnit = x => unitIn(x.g.yName);
  const xHead = (x, tr, w) => wrap(w || bare(x.g.xName) || tr('x'), xUnit(x), tr), yHead = (x, tr, w) => wrap(w || bare(x.g.yName) || tr('y'), yUnit(x), tr);

  /* ---------------- plate normalisation ---------------- */
  function pnGroups(x) {
    const W = x.g.wells || [], P = x.pr.percent || [], by = new Map();
    W.forEach((w, i) => { if (!by.has(w.group)) by.set(w.group, []); if (fin(P[i])) by.get(w.group).push(P[i]); });
    return [...by.entries()].map(([name, v]) => ({ name, v, n: v.length, mean: v.length ? avg(v) : null, sd: sdOf(v), lo: v.length ? Math.min(...v) : null, hi: v.length ? Math.max(...v) : null }));
  }
  const pnSamples = x => { const W = x.g.wells || [], P = x.pr.percent || []; return W.map((w, i) => (w.role === 'sample' ? P[i] : null)).filter(fin); };
  function pnWords(x, tr) {
    const g = x.g, pr = x.pr, out = [], s = pnSamples(x), no = (pr.plates || []).filter(p => !p.nBlank).length;
    out.push(tr('Each of {w} was set between the blank wells (0%) and the control wells (100%) of its own plate, using the {m} of each.', { w: cnt(x.n, '1 well', '{n} wells', tr), m: g.summary === 'median' ? tr('median') : tr('mean') }));
    if (s.length) out.push(tr('The sample wells average {m}%, from {lo}% to {hi}% ({k}).', { m: pc(avg(s)), lo: pc(Math.min(...s)), hi: pc(Math.max(...s)), k: cnt(s.length, '1 well', '{n} wells', tr) }));
    if (no) out.push(no === 1 ? tr('One plate has no blank wells, so 0 was taken as its 0% signal.') : tr('No blank wells were found on {k} of the plates, so 0 was taken as their 0% signal.', { k: no }));
    return out;
  }
  function pnChecks(x, tr) {
    const out = [], few = (x.pr.plates || []).filter(p => p.nControl < 3).length, s = pnSamples(x), off = s.filter(v => v < 0 || v > 100).length;
    if (few) out.push(few === 1 ? tr('One plate has fewer than 3 control wells, so its 100% signal rests on very few wells.') : tr('Fewer than 3 control wells were found on {k} of the plates, so their 100% signal rests on very few wells.', { k: few }));
    if (off) out.push(tr('Sample wells below 0% or above 100% are kept as they are: {k}.', { k: off }));
    return out;
  }
  function pnTables(x, tr) {
    const u = unitIn(x.g.valueName), pl = x.pr.plates || [], gs = pnGroups(x);
    return [{ title: tr('Signals of each plate'), head: [tr('Plate'), tr('Control wells (n)'), tr('Blank wells (n)'), wrap(tr('100% signal'), u, tr), wrap(tr('0% signal'), u, tr)], rows: pl.map(p => [cut(String(p.plate), 30), String(p.nControl), String(p.nBlank), sig(p.control, 4), sig(p.blank, 4)]) },
      { title: tr('Normalised readings by well group'), head: [tr('Group'), tr('Wells (n)'), tr('Mean (%)'), tr('SD (%)'), tr('Lowest (%)'), tr('Highest (%)')], rows: gs.map(q => [cut(String(q.name), 30), String(q.n), pc(q.mean), q.sd === null ? '' : pc(q.sd), pc(q.lo), pc(q.hi)]) }];
  }
  const pnOk = x => x.pr && x.pr.ok === true && Array.isArray(x.pr.percent) && Array.isArray(x.g.wells) && x.g.wells.length === x.pr.percent.length && pnGroups(x).some(q => q.n) && pnGroups(x).length <= 12;
  /* the readings by well group: a dot for each well, a bar at the group mean, dashed lines at 0% and 100% */
  function pnSvg(x, tr) {
    const gs = pnGroups(x), W = 480, H = 300, L = 66, Rm = 16, Tp = 12, B = 70, all = gs.reduce((a, q) => a.concat(q.v), []).concat([0, 100]), y0 = Math.min(...all), y1 = Math.max(...all), pad = (y1 - y0) * 0.05, ya = y0 - pad, yb = y1 + pad;
    const py = v => Tp + (H - Tp - B) * (1 - (v - ya) / (yb - ya)), cw = (W - L - Rm) / gs.length, cx = i => L + (i + 0.5) * cw;
    let s = '<line x1="' + L + '" x2="' + L + '" y1="' + Tp + '" y2="' + (H - B) + '" stroke="' + INK + '"/><line x1="' + L + '" x2="' + (W - Rm) + '" y1="' + (H - B) + '" y2="' + (H - B) + '" stroke="' + INK + '"/>';
    for (const t of ticks(ya, yb)) s += '<line x1="' + (L - 5) + '" x2="' + L + '" y1="' + py(t).toFixed(1) + '" y2="' + py(t).toFixed(1) + '" stroke="' + INK + '"/>' + T(L - 8, py(t) + 4, axisTxt(t), ' text-anchor="end"');
    for (const t of [0, 100]) s += '<line x1="' + L + '" x2="' + (W - Rm) + '" y1="' + py(t).toFixed(1) + '" y2="' + py(t).toFixed(1) + '" stroke="#8a97a6" stroke-dasharray="4 3"/>';
    gs.forEach((q, i) => {
      q.v.forEach((v, k) => { const jit = ((k * 37) % 11 - 5) / 5 * Math.min(cw * 0.3, 22); s += '<circle cx="' + (cx(i) + jit).toFixed(1) + '" cy="' + py(v).toFixed(1) + '" r="4" fill="' + BLUE + '" fill-opacity="0.7" stroke="#fff"/>'; });
      if (q.mean !== null) s += '<line x1="' + (cx(i) - cw * 0.35).toFixed(1) + '" x2="' + (cx(i) + cw * 0.35).toFixed(1) + '" y1="' + py(q.mean).toFixed(1) + '" y2="' + py(q.mean).toFixed(1) + '" stroke="' + INK + '" stroke-width="2.5" data-group="' + esc(q.name) + '" data-mean="' + q.mean + '"/>';
      s += T(cx(i), H - B + 16, cut(String(q.name), Math.max(4, Math.floor(cw / 7))), ' text-anchor="middle"', 12);
    });
    s += T((L + W - Rm) / 2, H - 8, R.cap1(tr('Well group')), ' text-anchor="middle"') + '<text transform="translate(16 ' + ((Tp + H - B) / 2).toFixed(1) + ') rotate(-90)" text-anchor="middle" font-size="13" fill="' + INK + '">' + esc(R.cap1(tr('Normalised reading (%)'))) + '</text>';
    return '<svg viewBox="0 0 ' + W + ' ' + H + '" font-family="Lexend,sans-serif" role="img" aria-label="' + esc(tr('Normalised reading of each well by well group, with the group means')) + '">' + s + '</svg>';
  }
  const pnCap = (x, tr) => tr('Normalised reading of {k} wells in {g} groups. Dots: wells; bars: group means; dashed lines: 0% and 100%. Wells per group: {l}.', { k: x.n, g: pnGroups(x).length, l: pnGroups(x).map(q => cut(String(q.name), 20) + ' ' + q.n).join(', ') });

  /* ---------------- standard curve ---------------- */
  const SCFLAG = { below_lloq: 'below lower limit', above_uloq: 'above upper limit', outside_curve: 'off the curve' };
  const scCount = pr => { const u = pr.unknowns || []; return { all: u.length, read: u.filter(q => q.estimate !== null && q.estimate !== undefined).length, below: u.filter(q => q.flag === 'below_lloq').length, above: u.filter(q => q.flag === 'above_uloq').length, outside: u.filter(q => q.flag === 'outside_curve').length }; }
  function scWords(x, tr) {
    const pr = x.pr, c = scCount(pr), cv = pr.curve || {}, out = [];
    out.push(tr('A {m} logistic curve was fitted to {s} (residual SD {sd}, {df}).', { m: pr.model === 'LL5' ? tr('five-parameter') : tr('four-parameter'), s: cnt(x.n, '1 standard', '{n} standards', tr), sd: sig(cv.sigma, 3), df: cnt(cv.df, '1 degree of freedom', '{n} degrees of freedom', tr) }));
    const parts = [tr('Of {k} unknowns, {r} were read from the curve, each with a {l}% interval.', { r: c.read, k: c.all, l: String(Number((pr.level * 100).toPrecision(3))) })];
    if (c.below) parts.push(c.below === 1 ? tr('Of these, one lies below the lower limit ({v}).', { v: sig(pr.lloq, 3) }) : tr('Of these, {k} lie below the lower limit ({v}).', { k: c.below, v: sig(pr.lloq, 3) }));
    if (c.above) parts.push(c.above === 1 ? tr('Of these, one lies above the upper limit ({v}).', { v: sig(pr.uloq, 3) }) : tr('Of these, {k} lie above the upper limit ({v}).', { k: c.above, v: sig(pr.uloq, 3) }));
    if (c.outside) parts.push(c.outside === 1 ? tr('One has a reading beyond the ends of the curve and no value.') : tr('Of the unknowns, {k} have a reading beyond the ends of the curve and no value.', { k: c.outside }));
    out.push(parts.join(' '));
    return out;
  }
  function scChecks(x, tr) {
    const pr = x.pr, out = [], c = scCount(pr);
    out.push(pr.limitsFrom === 'options' ? tr('The limits of quantification are the ones typed: {a} and {b}.', { a: sig(pr.lloq, 3), b: sig(pr.uloq, 3) }) : tr('The limits of quantification are the lowest and the highest standard above 0: {a} and {b}.', { a: sig(pr.lloq, 3), b: sig(pr.uloq, 3) }));
    if (pr.curve && pr.curve.caution) out.push(tr('Some starting values for the fit reached a poorer curve; the best of them was used. Compare the curve with the standards before relying on the intervals.'));
    if (c.read) out.push(tr('Each interval allows for the uncertainty of the curve and of the mean of that sample\'s readings.'));
    return out;
  }
  function scTables(x, tr) {
    const pr = x.pr, cv = pr.curve || {}, est = cv.estimates || {}, se = cv.se || {}, uk = pr.unknowns || [], xu = xUnit(x), yu = yUnit(x);
    const rows = uk.slice(0, MOST_ROWS).map(q => [cut(String(q.name), 30), String(q.replicates), sig(q.response, 3), q.estimate === null || q.estimate === undefined ? tr('not given') : sig(q.estimate, 3), hasCi(q.interval) ? ciTxt(q.interval, tr, 3) : '', q.flag ? tr(SCFLAG[q.flag]) : '']);
    const par = [['b', tr('Slope (b)')], ['c', tr('Lower plateau (c)')], ['d', tr('Upper plateau (d)')], ['e', tr('Mid-point (e)')]].concat(pr.model === 'LL5' ? [['f', tr('Asymmetry (f)')]] : []).filter(q => fin(est[q[0]]));
    return [{ title: tr('Unknowns'), head: [tr('Sample'), tr('Wells (n)'), wrap(tr('Reading'), yu, tr), wrap(tr('Concentration'), xu, tr), lvlOf(pr.level, tr), tr('Flag')], rows },
      { title: tr('Curve'), head: [tr('Parameter'), tr('Estimate'), tr('SE')], rows: par.map(q => [q[1], sig(est[q[0]], 4), fin(se[q[0]]) ? sig(se[q[0]], 3) : '']) }];
  }
  const llf = (th, v) => { const f = th.f === undefined ? 1 : th.f; return th.c + (th.d - th.c) / Math.pow(1 + Math.exp(th.b * (Math.log(v) - Math.log(th.e))), f); };
  const scOk = x => x.pr && x.pr.ok === true && x.pr.curve && x.pr.curve.estimates && fin(x.pr.curve.estimates.e) && Array.isArray(x.g.standards) && x.g.standards.filter(q => q.x > 0).length >= 3;
  /* the log axis: a tick at each power of ten inside the range, or the two ends when the range is under one power */
  function logTicks(lo, hi) {
    const a = Math.ceil(Math.log10(lo) - 1e-9), b = Math.floor(Math.log10(hi) + 1e-9), out = [];
    for (let k = a; k <= b && out.length < 12; k++) out.push(Number(Math.pow(10, k).toPrecision(6)));
    return out.length >= 2 ? out : [lo, hi];
  }
  function scSvg(x, tr) {
    const pr = x.pr, th = pr.curve.estimates, S = x.g.standards.filter(q => q.x > 0 && fin(q.y)), U = (pr.unknowns || []).filter(q => fin(q.estimate)), W = 480, H = 300, L = 66, Rm = 16, Tp = 12, B = 54;
    const xs = S.map(q => q.x).concat(U.map(q => q.estimate)), lo = Math.min(...xs), hi = Math.max(...xs), a = Math.log10(lo), b = Math.log10(hi), span = b > a ? b - a : 1;
    const xa = Math.pow(10, a - span * 0.04), xb = Math.pow(10, b + span * 0.04), la = Math.log10(xa), lb = Math.log10(xb), curve = [];
    for (let i = 0; i <= 120; i++) { const v = Math.pow(10, la + (lb - la) * i / 120), y = llf(th, v); if (fin(y)) curve.push([v, y]); }
    const ys = S.map(q => q.y).concat(U.map(q => q.response)).concat(curve.map(q => q[1])), y0 = Math.min(...ys), y1 = Math.max(...ys), pad = (y1 - y0 || 1) * 0.05, ya = y0 - pad, yb = y1 + pad;
    const px = v => L + ((Math.log10(v) - la) / (lb - la)) * (W - L - Rm), py = v => Tp + (H - Tp - B) * (1 - (v - ya) / (yb - ya));
    let s = '<line x1="' + L + '" x2="' + L + '" y1="' + Tp + '" y2="' + (H - B) + '" stroke="' + INK + '"/><line x1="' + L + '" x2="' + (W - Rm) + '" y1="' + (H - B) + '" y2="' + (H - B) + '" stroke="' + INK + '"/>';
    for (const t of ticks(ya, yb)) s += '<line x1="' + (L - 5) + '" x2="' + L + '" y1="' + py(t).toFixed(1) + '" y2="' + py(t).toFixed(1) + '" stroke="' + INK + '"/>' + T(L - 8, py(t) + 4, axisTxt(t), ' text-anchor="end"');
    for (const t of logTicks(xa, xb)) if (t >= xa && t <= xb) s += '<line x1="' + px(t).toFixed(1) + '" x2="' + px(t).toFixed(1) + '" y1="' + (H - B) + '" y2="' + (H - B + 5) + '" stroke="' + INK + '"/>' + T(px(t), H - B + 19, axisTxt(t), ' text-anchor="middle"');
    s += '<polyline fill="none" stroke="' + INK + '" stroke-width="2" data-line="curve" points="' + curve.map(q => px(q[0]).toFixed(1) + ',' + py(q[1]).toFixed(1)).join(' ') + '"/>';
    s += S.map(q => '<circle cx="' + px(q.x).toFixed(1) + '" cy="' + py(q.y).toFixed(1) + '" r="5" fill="' + BLUE + '" fill-opacity="0.8" stroke="#fff"/>').join('');
    s += U.map(q => { const cx = px(q.estimate), cy = py(q.response), w = hasCi(q.interval) ? '<line x1="' + px(Math.max(q.interval[0], xa)).toFixed(1) + '" x2="' + px(Math.min(q.interval[1], xb)).toFixed(1) + '" y1="' + cy.toFixed(1) + '" y2="' + cy.toFixed(1) + '" stroke="' + ORANGE + '" stroke-width="2"/>' : '';
      return w + '<path d="M' + cx.toFixed(1) + ' ' + (cy - 7).toFixed(1) + 'L' + (cx + 6).toFixed(1) + ' ' + cy.toFixed(1) + 'L' + cx.toFixed(1) + ' ' + (cy + 7).toFixed(1) + 'L' + (cx - 6).toFixed(1) + ' ' + cy.toFixed(1) + 'Z" fill="' + ORANGE + '" stroke="#fff" data-unknown="' + esc(q.name) + '" data-conc="' + q.estimate + '" data-resp="' + q.response + '"/>'; }).join('');
    s += T((L + W - Rm) / 2, H - 8, R.cap1(wrap(tr('Concentration'), xUnit(x), tr)), ' text-anchor="middle"') + '<text transform="translate(16 ' + ((Tp + H - B) / 2).toFixed(1) + ') rotate(-90)" text-anchor="middle" font-size="13" fill="' + INK + '">' + esc(R.cap1(wrap(tr('Reading'), yUnit(x), tr))) + '</text>';
    return '<svg viewBox="0 0 ' + W + ' ' + H + '" font-family="Lexend,sans-serif" role="img" aria-label="' + esc(tr('Reading against concentration on a log scale, with the fitted curve and the unknowns read from it')) + '">' + s + '</svg>';
  }
  const scCap = (x, tr) => { const c = scCount(x.pr), z = x.g.standards.filter(q => q.x <= 0).length; return tr('Reading against concentration (log scale) for {s}. Dots: standards; line: the fitted {m} curve; diamonds with bars: the {r} of {k} unknowns that have a value, with {l}% intervals.', { s: cnt(x.n, '1 standard', '{n} standards', tr), m: x.pr.model === 'LL5' ? tr('five-parameter') : tr('four-parameter'), r: c.read, k: c.all, l: String(Number((x.pr.level * 100).toPrecision(3))) }) + (z ? ' ' + tr('Standards at 0 cannot be shown on a log scale.') : ''); };

  /* ---------------- the area, the smoothed curve and the slope of one curve ---------------- */
  const cvOk = x => x.pr && x.pr.ok === true && Array.isArray(x.g.x) && x.g.x.length >= 2 && x.g.x.length === x.g.y.length;
  function caWords(x, tr) {
    const pr = x.pr, out = [], k = pr.peaks.length;
    out.push(fin(pr.se) ? tr('The area under the curve above a baseline of {b} is {a} (standard error {se}; {l} {ci}), from {n}.', { b: sig(pr.baseline, 3), a: sig(pr.netArea, 4), se: sig(pr.se, 3), l: lvlOf(pr.level, tr), ci: ciTxt(pr.interval, tr, 4), n: cnt(pr.points, '1 point', '{n} points', tr) })
      : tr('The area under the curve above a baseline of {b} is {a}, from {n}. No standard error is given because the spread of each point is not known.', { b: sig(pr.baseline, 3), a: sig(pr.netArea, 4), n: cnt(pr.points, '1 point', '{n} points', tr) }));
    if (!k) out.push(tr('No part of the curve rises above the baseline by the smallest height asked for.'));
    else { const top = pr.peaks.reduce((m, q) => (q.height > m.height ? q : m), pr.peaks[0]); out.push(tr('Above the baseline there are {k}; the highest reaches {h} above it at x = {x}.', { k: cnt(k, '1 peak', '{n} peaks', tr), h: sig(top.height, 3), x: sig(top.x, 3) })); }
    return out;
  }
  function caChecks(x, tr) {
    const g = x.g, out = [];
    if (g.reps) out.push(tr('Repeated x values were taken as replicates: each point is their mean, and the standard error comes from their spread.'));
    if (g.sorted) out.push(tr('The points were put in order of x.'));
    if (g.y.some(v => v < g.baseline)) out.push(tr('Area below the baseline counts as negative.'));
    if (fin(x.pr.se)) out.push(tr('The standard error treats the points as independent of each other.'));
    return out;
  }
  function caTables(x, tr) {
    const pr = x.pr, xu = xUnit(x), yu = yUnit(x), pk = pr.peaks || [];
    return [{ title: tr('Area'), head: [wrap(tr('Net area'), yu && xu ? yu + ' × ' + xu : '', tr), tr('SE'), lvlOf(pr.level, tr)], rows: [[sig(pr.netArea, 4), fin(pr.se) ? sig(pr.se, 3) : tr('not given'), hasCi(pr.interval) ? ciTxt(pr.interval, tr, 4) : '']] },
      { title: tr('Peaks'), head: [tr('Peak'), xHead(x, tr, tr('From')), xHead(x, tr, tr('To')), xHead(x, tr, tr('At')), yHead(x, tr, tr('Height')), tr('Area')], rows: pk.map((q, i) => [String(i + 1), sig(q.start, 3), sig(q.end, 3), sig(q.x, 3), sig(q.height, 3), sig(q.area, 4)]).concat(pk.length > 1 ? [[tr('All'), '', '', '', '', sig(pr.totalPeakArea, 4)]] : []) }];
  }
  /* the shaded area: the pieces of the curve above the baseline and below it, cut where the line between two points crosses the baseline; the corners are kept in the data's own units */
  function caPieces(x) {
    const X = x.g.x, Y = x.g.y, b = x.pr.baseline, pieces = []; let cur = null;
    const open = (sign, x0) => { cur = { sign, pts: [[x0, b]] }; };
    const close = x1 => { cur.pts.push([x1, b]); pieces.push(cur); cur = null; };
    for (let i = 0; i < X.length; i++) {
      const d = Y[i] - b, sign = d > 0 ? 1 : d < 0 ? -1 : 0;
      if (i > 0) { const d0 = Y[i - 1] - b; if ((d0 > 0 && d < 0) || (d0 < 0 && d > 0)) { const xc = X[i - 1] + (X[i] - X[i - 1]) * d0 / (d0 - d); if (cur) close(xc); open(d > 0 ? 1 : -1, xc); } }
      if (sign === 0) { if (cur) close(X[i]); continue; }
      if (!cur) open(sign, i > 0 && (Y[i - 1] - b) !== 0 && Math.sign(Y[i - 1] - b) === sign ? X[i - 1] : X[i]);
      if (cur.sign === sign) cur.pts.push([X[i], Y[i]]);
    }
    if (cur) close(X[X.length - 1]);
    return pieces;
  }
  const shoelace = pts => { let s = 0; for (let i = 0; i < pts.length; i++) { const a = pts[i], c = pts[(i + 1) % pts.length]; s += a[0] * c[1] - c[0] * a[1]; } return s / 2; };
  /* the curve frame shared by the three curve figures */
  function frame(x0, x1, y0, y1, xt, yt, tr) {
    const W = 480, H = 300, L = 66, Rm = 16, Tp = 12, B = 54, padx = (x1 - x0) * 0.03 || 1, pady = (y1 - y0) * 0.06 || 1, xa = x0 - padx, xb = x1 + padx, ya = y0 - pady, yb = y1 + pady;
    const px = v => L + ((v - xa) / (xb - xa)) * (W - L - Rm), py = v => Tp + (H - Tp - B) * (1 - (v - ya) / (yb - ya));
    let s = '<line x1="' + L + '" x2="' + L + '" y1="' + Tp + '" y2="' + (H - B) + '" stroke="' + INK + '"/><line x1="' + L + '" x2="' + (W - Rm) + '" y1="' + (H - B) + '" y2="' + (H - B) + '" stroke="' + INK + '"/>';
    for (const t of ticks(ya, yb)) s += '<line x1="' + (L - 5) + '" x2="' + L + '" y1="' + py(t).toFixed(1) + '" y2="' + py(t).toFixed(1) + '" stroke="' + INK + '"/>' + T(L - 8, py(t) + 4, axisTxt(t), ' text-anchor="end"');
    for (const t of ticks(xa, xb)) s += '<line x1="' + px(t).toFixed(1) + '" x2="' + px(t).toFixed(1) + '" y1="' + (H - B) + '" y2="' + (H - B + 5) + '" stroke="' + INK + '"/>' + T(px(t), H - B + 19, axisTxt(t), ' text-anchor="middle"');
    const tail = T((L + W - Rm) / 2, H - 8, R.cap1(xt), ' text-anchor="middle"') + '<text transform="translate(16 ' + ((Tp + H - B) / 2).toFixed(1) + ') rotate(-90)" text-anchor="middle" font-size="13" fill="' + INK + '">' + esc(R.cap1(yt)) + '</text>';
    return { W, H, px, py, s, tail };
  }
  const svgWrap = (f, body, label) => '<svg viewBox="0 0 ' + f.W + ' ' + f.H + '" font-family="Lexend,sans-serif" role="img" aria-label="' + esc(label) + '">' + f.s + body + f.tail + '</svg>';
  const poly = (f, pts) => pts.map(q => f.px(q[0]).toFixed(1) + ',' + f.py(q[1]).toFixed(1)).join(' ');
  const dataPts = pts => pts.map(q => q[0] + ',' + q[1]).join(';');
  const dots = (f, X, Y) => X.map((v, i) => '<circle cx="' + f.px(v).toFixed(1) + '" cy="' + f.py(Y[i]).toFixed(1) + '" r="4" fill="' + BLUE + '" fill-opacity="0.8" stroke="#fff"/>').join('');
  function caSvg(x, tr) {
    const g = x.g, pieces = caPieces(x), f = frame(Math.min(...g.x), Math.max(...g.x), Math.min(...g.y, x.pr.baseline), Math.max(...g.y, x.pr.baseline), xHead(x, tr), yHead(x, tr), tr);
    let b = pieces.map(q => '<polygon points="' + poly(f, q.pts) + '" fill="' + (q.sign > 0 ? BLUE : ORANGE) + '" fill-opacity="0.35" stroke="none" data-area="' + (q.sign > 0 ? 'above' : 'below') + '" data-pts="' + dataPts(q.pts) + '"/>').join('');
    b += '<line x1="' + f.px(Math.min(...g.x)).toFixed(1) + '" x2="' + f.px(Math.max(...g.x)).toFixed(1) + '" y1="' + f.py(x.pr.baseline).toFixed(1) + '" y2="' + f.py(x.pr.baseline).toFixed(1) + '" stroke="#8a97a6" stroke-dasharray="4 3"/>';
    b += '<polyline fill="none" stroke="' + INK + '" stroke-width="2" points="' + poly(f, g.x.map((v, i) => [v, g.y[i]])) + '"/>' + dots(f, g.x, g.y);
    return svgWrap(f, b, tr('The curve with the area above the baseline shaded'));
  }
  const caCap = (x, tr) => tr('The curve through {n} points (dots; the mean of the replicates where x is repeated), with the baseline {b} (dashed line) and the area above it (blue) and below it (orange, counted as negative) shaded.', { n: x.n, b: sig(x.pr.baseline, 3) });
  const smTables = (x, tr) => {
    const g = x.g, S = x.pr.smoothed || [];
    return [{ title: tr('Readings and smoothed values'), head: [xHead(x, tr), yHead(x, tr), yHead(x, tr, tr('Smoothed'))], rows: g.x.slice(0, MOST_ROWS).map((v, i) => [sig(v, 4), sig(g.y[i], 4), sig(S[i], 4)]) }];
  };
  function smWords(x, tr) {
    const S = x.pr.smoothed, g = x.g, out = [tr('Each of {n} was replaced by the mean of itself and up to {k} on each side (fewer at the two ends).', { n: cnt(x.n, '1 point', '{n} points', tr), k: cnt(x.pr.neighbours, '1 neighbour', '{n} neighbours', tr) })];
    out.push(tr('The readings run from {a} to {b} and the smoothed values from {c} to {d}.', { a: sig(Math.min(...g.y), 4), b: sig(Math.max(...g.y), 4), c: sig(Math.min(...S), 4), d: sig(Math.max(...S), 4) }));
    return out;
  }
  const smChecks = (x, tr) => [tr('Smoothing lowers and widens sharp peaks; use it to show a shape, not to measure a height.')];
  function smSvg(x, tr) {
    const g = x.g, S = x.pr.smoothed, f = frame(Math.min(...g.x), Math.max(...g.x), Math.min(...g.y, ...S), Math.max(...g.y, ...S), xHead(x, tr), yHead(x, tr), tr), pts = g.x.map((v, i) => [v, S[i]]);
    return svgWrap(f, dots(f, g.x, g.y) + '<polyline fill="none" stroke="' + INK + '" stroke-width="2" data-series="smoothed" data-pts="' + dataPts(pts) + '" points="' + poly(f, pts) + '"/>', tr('The readings and the smoothed curve'));
  }
  const smCap = (x, tr) => tr('The readings of {n} points (dots) and the same readings smoothed over up to {k} neighbours on each side (line).', { n: x.n, k: x.pr.neighbours });
  const cdTables = (x, tr) => {
    const g = x.g, D = x.pr.derivative || [], u = xUnit(x) && yUnit(x) ? (x.pr.order === 2 ? yUnit(x) + '/' + xUnit(x) + '²' : yUnit(x) + '/' + xUnit(x)) : '';
    return [{ title: tr('Readings and slopes'), head: [xHead(x, tr), yHead(x, tr), wrap(x.pr.order === 2 ? tr('Second slope') : tr('First slope'), u, tr)], rows: g.x.slice(0, MOST_ROWS).map((v, i) => [sig(v, 4), sig(g.y[i], 4), sig(D[i], 4)]) }];
  };
  function cdWords(x, tr) {
    const D = x.pr.derivative, g = x.g, hi = D.indexOf(Math.max(...D)), lo = D.indexOf(Math.min(...D)), o = x.pr.order === 2 ? tr('second slope') : tr('first slope');
    return [tr('The {o} was worked out at each of {n} from the points either side of it (from the point and its one neighbour at the two ends).', { o, n: cnt(x.n, '1 point', '{n} points', tr) }),
      tr('The {o} is highest ({a}) at x = {xa} and lowest ({b}) at x = {xb}.', { o, a: sig(D[hi], 3), xa: sig(g.x[hi], 3), b: sig(D[lo], 3), xb: sig(g.x[lo], 3) })];
  }
  const cdChecks = (x, tr) => [tr('A slope from noisy readings is noisier than the readings; smooth them first if the noise hides the shape.')];
  function cdSvg(x, tr) {
    const g = x.g, D = x.pr.derivative, f = frame(Math.min(...g.x), Math.max(...g.x), Math.min(...D, 0), Math.max(...D, 0), xHead(x, tr), x.pr.order === 2 ? tr('Second slope') : tr('First slope'), tr), pts = g.x.map((v, i) => [v, D[i]]);
    return svgWrap(f, '<line x1="' + f.px(Math.min(...g.x)).toFixed(1) + '" x2="' + f.px(Math.max(...g.x)).toFixed(1) + '" y1="' + f.py(0).toFixed(1) + '" y2="' + f.py(0).toFixed(1) + '" stroke="#8a97a6" stroke-dasharray="4 3"/><polyline fill="none" stroke="' + INK + '" stroke-width="2" data-series="slope" data-pts="' + dataPts(pts) + '" points="' + poly(f, pts) + '"/>' + dots(f, g.x, D), tr('The slope of the curve at each point'));
  }
  const cdCap = (x, tr) => tr('The {o} at each of {n} points (dots and line); the dashed line marks a slope of 0.', { n: x.n, o: x.pr.order === 2 ? tr('second slope') : tr('first slope') });

  /* ---------------- the figures (the Result page and the Report draw these) ---------------- */
  const esc = s => String(s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f￾￿]|[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g, '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const INK = '#1d2b3a', BLUE = '#0072B2', ORANGE = '#D55E00';
  const T = (px, py, t, o, fs) => '<text x="' + px.toFixed(1) + '" y="' + py.toFixed(1) + '" font-size="' + (fs || 13) + '" fill="' + INK + '"' + (o || '') + '>' + esc(t) + '</text>';
  function ticks(lo, hi) {
    if (!fin(lo) || !fin(hi) || !fin(hi - lo)) return [];
    if (!(hi > lo)) hi = lo + 1;
    const raw = (hi - lo) / 5, mag = Math.pow(10, Math.floor(Math.log10(raw))), step = [1, 2, 5, 10].map(k => k * mag).find(v => v >= raw) || mag, out = [];
    if (!fin(step) || !(step > 0)) return [];
    for (let k = Math.ceil(lo / step - 1e-9); k * step <= hi + step * 1e-9 && out.length < 11; k++) out.push(Number((k * step).toPrecision(12)));
    return out;
  }
  const axisTxt = v => grp(String(v)).replace('-', '−');

  /* one record of what each test shows: words, tables, checks, the figure and its caption */
  const KIND = {
    plate_normalise: { words: pnWords, tables: pnTables, checks: pnChecks, ok: pnOk, svg: pnSvg, cap: pnCap },
    standard_curve_interpolation: { words: scWords, tables: scTables, checks: scChecks, ok: scOk, svg: scSvg, cap: scCap },
    curve_area: { words: caWords, tables: caTables, checks: caChecks, ok: cvOk, svg: caSvg, cap: caCap },
    curve_smooth: { words: smWords, tables: smTables, checks: smChecks, ok: x => cvOk(x) && Array.isArray(x.pr.smoothed) && x.pr.smoothed.length === x.g.x.length, svg: smSvg, cap: smCap },
    curve_derivative: { words: cdWords, tables: cdTables, checks: cdChecks, ok: x => cvOk(x) && Array.isArray(x.pr.derivative) && x.pr.derivative.length === x.g.x.length, svg: cdSvg, cap: cdCap },
  };
  const tablesOf = (x, tr) => KIND[x.T].tables(x, tr), wordsOf = (x, tr) => KIND[x.T].words(x, tr), cautions = (x, tr) => KIND[x.T].checks(x, tr);
  const drawable = x => !!KIND[x.T] && KIND[x.T].ok(x), svgOf = (x, tr) => KIND[x.T].svg(x, tr), capOf = (x, tr) => KIND[x.T].cap(x, tr);
  function figure(x, kit) {
    const { el, tr } = kit;
    if (!drawable(x)) return el('p', { class: 'later-note', text: tr('The figure could not be drawn.') });
    return el('figure', { class: 'rfig' }, el('div', { class: 'svgbox', svg: svgOf(x, tr) }), el('figcaption', {}, el('b', { text: tr('Figure 1.') + ' ' }), capOf(x, tr)), kit.editLink());
  }
  function estRows(x, tr) {
    const pr = x.pr;
    if (x.T === 'plate_normalise') return [[tr('Wells'), String(x.n)], [tr('Plates'), String((pr.plates || []).length)], [tr('100% and 0% signals from'), pr.summary === 'median' ? tr('the median of the wells') : tr('the mean of the wells')]];
    if (x.T === 'standard_curve_interpolation') { const c = scCount(pr), cv = pr.curve || {}; return [[tr('Residual SD'), sig(cv.sigma, 3)], [tr('Degrees of freedom'), String(cv.df)], [tr('Lower limit of quantification'), sig(pr.lloq, 3)], [tr('Upper limit of quantification'), sig(pr.uloq, 3)], [tr('Unknowns with a value'), c.read + ' ' + tr('of') + ' ' + c.all]]; }
    if (x.T === 'curve_area') return [[tr('Net area'), sig(pr.netArea, 4)], [tr('Standard error'), fin(pr.se) ? sig(pr.se, 3) : tr('not given')], [lvlOf(pr.level, tr), hasCi(pr.interval) ? ciTxt(pr.interval, tr, 4) : tr('not given')], [tr('Total area of the peaks listed'), sig(pr.totalPeakArea, 4)], [tr('Smallest peak height listed'), sig(pr.minHeight, 3)]];
    if (x.T === 'curve_smooth') return [[tr('Neighbours on each side'), String(pr.neighbours)]];
    return [[tr('Slope'), pr.order === 2 ? tr('second') : tr('first')]];
  }

  /* ---------------- the Result page ---------------- */
  function view(p, kit) {
    const { el, tr } = kit, x = read(p), ts = tablesOf(x, tr), ck = cautions(x, tr);
    return { words: wordsOf(x, tr), table: el('div', {}, ...ts.map(t => tableEl(el, t, ts.length > 1)), ...checkList(el, tr, ck)), figure: figure(x, kit) };
  }
  const HOW = {
    plate_normalise: 'Percent = 100 (value − blank) / (control − blank) for each well, the control and the blank being the mean (or the median) of the wells of that role on the same plate; a plate with no blank wells uses 0 as its 0% signal; controls and blanks are normalised like every other well, and nothing is removed',
    standard_curve_interpolation: 'The standards are fitted by least squares to y = c + (d − c) / (1 + exp(b (ln x − ln e)))^f, with f = 1 for four parameters; each unknown is read from the mean of its readings through the inverse of the curve; the standard error of ln x is worked out by the delta method from the covariance of the fit, with the variance of the mean reading added, and the interval is exp(ln x ± t se) on the residual degrees of freedom; a value below the lower limit or above the upper limit is flagged, a reading beyond a plateau gets no value',
    curve_area: 'The area is the trapezoid rule applied to y − baseline over the points in order of x; with the spread of each point known, its variance is the sum of c² SEM², c being half the distance between the neighbours of a point (half the end gap at either end), and the interval is the area ± z standard errors (Gagnon and Peterson 1998); a peak is a run of the curve above the baseline, its ends where the line between two points crosses the baseline',
    curve_smooth: 'Each point is replaced by the mean of itself and the stated number of neighbours on each side, fewer at the two ends',
    curve_derivative: 'The slope at a point is (y after − y before) / (x after − x before) from the points either side of it, and from the point and its one neighbour at the two ends; the second slope applies the same rule to the first' };
  const UNIT = { plate_normalise: 'Well', standard_curve_interpolation: 'Standard', curve_area: 'Point', curve_smooth: 'Point', curve_derivative: 'Point' };
  function details(p, kit) {
    const { el, tr, trn, kv } = kit, x = read(p), pr = x.pr, g = x.g, id = x.T, ck = cautions(x, tr), data = [], rows = [[tr('Method'), tr(HOW[id])], [tr('Rows from'), g.typed ? tr('typed here') : tr('the datasheet')]];
    if (id === 'plate_normalise') {
      const W = g.wells || [], P = pr.percent || [];
      data.push(el('h3', { text: tr('Normalised reading of each well') }), tableEl(el, { head: [tr('Plate'), tr('Role'), wrap(tr('Reading'), unitIn(g.valueName), tr), tr('Normalised (%)')], rows: W.slice(0, MOST_ROWS).map((w, i) => [cut(String(w.plate), 20), tr(w.role), sig(w.value, 4), pc(P[i])]) }, false), ...(W.length > MOST_ROWS ? [el('p', { class: 'later-note', text: tr('The first {m} of {k} wells are listed.', { m: MOST_ROWS, k: whole(W.length) }) })] : []));
      rows.push([tr('Well groups'), (g.groupCol ? tr('the group column') : tr('the role of each well'))]);
    } else if (id === 'standard_curve_interpolation') {
      rows.push([tr('Curve'), pr.model === 'LL5' ? tr('five parameters') : tr('four parameters')], [tr('Intervals'), tr('include the uncertainty of the curve and of the mean reading')]);
      data.push(el('h3', { text: tr('Standards') }), tableEl(el, { head: [wrap(tr('Concentration'), xUnit(x), tr), wrap(tr('Reading'), yUnit(x), tr)], rows: g.standards.slice(0, MOST_ROWS).map(q => [sig(q.x, 4), sig(q.y, 4)]) }, false));
    } else {
      const area = id === 'curve_area';
      if (area) rows.push([tr('Baseline'), sig(pr.baseline, 4)]);
      data.push(el('h3', { text: tr('Points') }), tableEl(el, { head: [xHead(x, tr), yHead(x, tr)], rows: (g.x || []).slice(0, MOST_ROWS).map((v, i) => [sig(v, 4), sig(g.y[i], 4)]) }, false), ...((g.x || []).length > MOST_ROWS ? [el('p', { class: 'later-note', text: tr('The first {m} of {k} points are listed.', { m: MOST_ROWS, k: whole(g.x.length) }) })] : []));
    }
    return { died: false, unit: tr(UNIT[id]), data, test: [el('h3', { text: tr('Method') }), kv(rows), el('h3', { text: tr('Estimate') }), kv(estRows(x, tr))].concat(ck.length ? [el('h3', { text: tr('Checks') }), el('ul', { class: 'chk' }, ck.map(t => el('li', { text: t })))] : []),
      analysed: id === 'plate_normalise' ? trn(x.n, '1 well', '{n} wells') : id === 'standard_curve_interpolation' ? trn(x.n, '1 standard', '{n} standards') : trn(x.n, '1 point', '{n} points'),
      entered: fin(x.unit.rows) ? trn(x.unit.rows + x.left, '1 row', '{n} rows') : undefined };
  }

  /* ---------------- the report ---------------- */
  function ofReport(c, kit) { const m = c.measures[0], r = kit.R(c, m); return Object.assign(facts(r.primary.result, r.primary.test, r.unit || {}), { mm: m }); }
  const wrapHead = h => String(h).split(' ').reduce((ls, w) => { const l = ls[ls.length - 1]; if (l && (l + ' ' + w).length <= 18) ls[ls.length - 1] = l + ' ' + w; else ls.push(w); return ls; }, []).join('\n');
  const NOUN = { plate_normalise: ['well', 'wells'], standard_curve_interpolation: ['standard', 'standards'], curve_area: ['point', 'points'], curve_smooth: ['point', 'points'], curve_derivative: ['point', 'points'] };
  const reportDoc = {
    unitWords(c, kit) { const n = NOUN[c.test]; return n ? { one: kit.tr(n[0]), many: kit.tr(n[1]) } : {}; },
    methodSentence(c, kit, version) {
      const tr = kit.tr, v = { t: version }, id = c.test;
      const s = { plate_normalise: [tr('Readings were expressed as a percentage between the blank wells and the control wells of each plate in Tally {t}.', v), tr('Readings were expressed as a percentage between the blank wells and the control wells of each plate in Tally.')],
        standard_curve_interpolation: [tr('Unknown samples were read from a curve fitted to standards in Tally {t}.', v), tr('Unknown samples were read from a curve fitted to standards in Tally.')],
        curve_area: [tr('The area under the curve was calculated in Tally {t}.', v), tr('The area under the curve was calculated in Tally.')],
        curve_smooth: [tr('The curve was smoothed with a moving average in Tally {t}.', v), tr('The curve was smoothed with a moving average in Tally.')],
        curve_derivative: [tr('The slope of the curve was calculated in Tally {t}.', v), tr('The slope of the curve was calculated in Tally.')] }[id] || ['', ''];
      return version ? s[0] : s[1];
    },
    results(c, kit) {
      const { tr } = kit, x = ofReport(c, kit), ts = tablesOf(x, tr), notes = cautions(x, tr);
      return { tables: ts.map(t => ({ title: t.title, columns: t.head.map(wrapHead), rows: t.rows })), paragraphs: [kit.bound(wordsOf(x, tr).join(' '))].concat(notes, [tr('How the test was chosen, the checks and the methods are in the supplementary information.')]), screenOnly: [notes.length + 1] };
    },
    unitSentence(c, kit) {
      const tr = kit.tr, id = c.test;
      return id === 'plate_normalise' ? tr('Every well belonged to one plate and was set against the control and blank wells of that plate only.')
        : id === 'standard_curve_interpolation' ? tr('Each standard was one point of the curve; the readings of one unknown were averaged before it was read from the curve.')
        : tr('Each point of the curve counted once; where an x value was repeated, its readings were replicates and were averaged.');
    },
    question(c, kit) { const tr = kit.tr; return { plate_normalise: tr('Where each well sits between the blank signal and the control signal of its plate'), standard_curve_interpolation: tr('What concentration the unknown samples have, read from the curve of the standards'),
      curve_area: tr('How large the area under the curve is, and where its peaks are'), curve_smooth: tr('What the curve looks like with the point-to-point noise averaged out'), curve_derivative: tr('How steeply the curve rises or falls at each point') }[c.test] || ''; },
    groupsUnit(c, kit) {
      const x = ofReport(c, kit), tr = kit.tr;
      return x.T === 'plate_normalise' ? tr('{w} on {p}', { w: cnt(x.n, '1 well', '{n} wells', tr), p: cnt((x.g.plates || []).length, '1 plate', '{n} plates', tr) })
        : x.T === 'standard_curve_interpolation' ? tr('{s} and {u}', { s: cnt(x.n, '1 standard', '{n} standards', tr), u: cnt((x.g.unknowns || []).length, '1 unknown', '{n} unknowns', tr) })
        : tr('{p} of one curve', { p: cnt(x.n, '1 point', '{n} points', tr) });
    },
    methodsFirst(c, kit) { const x = ofReport(c, kit), tr = kit.tr; return kit.rich('{t}', { t: tr('The analysis used {k}.', { k: cnt(x.rows || x.n, '1 reading', '{n} readings', tr) }) }); },
    usedSentence(c, kit) { const x = ofReport(c, kit); return x.left ? kit.tr('Rows with all the values chosen were used: {n}.', { n: x.rows }) : kit.tr('Every row with all the values chosen was used.'); },
    missingLine(c, kit) { const x = ofReport(c, kit); return x.left ? kit.tr('Rows left out because a value was missing: {k}; nothing was filled in or estimated.', { k: x.left }) : kit.tr('None: every row had all the values chosen, and all were used.'); },
    figure(c, kit) { const x = ofReport(c, kit); return { label: kit.tr('Figure 1.'), caption: drawable(x) ? capOf(x, kit.tr) : kit.tr('No figure could be drawn.') }; },
    methodName(c, { tr }) { return nameOf(c.test, tr); },
    testRow(c, kit) { return kit.tr(HOW[ofReport(c, kit).T]); },
    checkRows(c, kit) {
      const { tr, row } = kit, x = ofReport(c, kit);
      return [row(tr('Independence'), x.T === 'plate_normalise' ? tr('The wells of one plate are taken as independent of each other') : x.T === 'standard_curve_interpolation' ? tr('Each standard is one point, and the wells of one unknown are replicates of it') : tr('The points are taken as independent of each other'))].concat(cautions(x, tr).map(t => row(tr('Caution'), t)));
    },
    effectRows(c, kit) { return estRows(ofReport(c, kit), kit.tr).map(r => kit.row(r[0], r[1])); },
    draw(inp, pageW, kit) {
      const { tr } = kit, m = inp.plan.measures[0], r = m && inp.results[m.key], pr = r && r.primary && r.primary.result;
      if (!pr || !pr.ok || !IDS.includes(r.primary.test)) return { ok: false, none: true, reason: tr('no figure is drawn for this test') };
      const x = facts(pr, r.primary.test, r.unit || {});
      if (!drawable(x)) return { ok: false, reason: tr('no figure is drawn for this test') };
      const svg = svgOf(x, tr), vb = /viewBox="0 0 (\d+) (\d+)"/.exec(svg), w = Math.min(pageW, 110), h = Math.round(w * vb[2] / vb[1] * 10) / 10;
      return { ok: true, svg: svg.replace('<svg viewBox', '<svg width="' + w + 'mm" height="' + h + 'mm" viewBox'), page: { w, h } };
    },
  };

  R.register({ id: 'platecurve', tests: TESTS, names: NAMES, fits, runs, view, details, input, perUnit, plans, named, planWords, planCompares, planCount, plannedAs, asks, gather, screen, reportDoc, listOnly: true, unitOfPlan: true, shapes: { caPieces, shoelace } });
})(typeof window !== 'undefined' ? window : globalThis);
