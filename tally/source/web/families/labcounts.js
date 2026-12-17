// Four counts and readings of a laboratory sample (job stats-g11-s1, 11 Dec 2026; rows 11.5, 11.9, 11.4 and 11.5 of docs/STATS-LIST.md), each picked from the list (listOnly):
//   cfu_count        colony-forming units from plate counts of a dilution series, with the exact Poisson interval (engine door cfu_count)
//   mpn              the most probable number from tubes at several dilutions, with its interval (engine door mpn)
//   cell_counts      cells per mL from a counting chamber, viability from live and dead counts, and doubling time from two counts (engine door cell_counts)
//   od_calibration   a straight line through standards, read back for unknown samples inside the standards only (engine door od_calibration)
// The hand-over (handover.js g11Cfu, g11Mpn, g11Cell, g11Od) reads named columns or a small table typed in a box: every column and number is the user's, chosen or typed on the "You chose"
// page and never defaulted or read from the data; a row with a missing value leaves out and is counted; all rows are the plates, tubes, squares or standards of ONE sample (replicates are
// never independent samples). Numbers come only from the engine; the one figure (the calibration line) is drawn here, the same drawing on the Result page and in the Report.
// Decisions: docs/jobs/g11-s1/DECISIONS.md. MIT License, Copyright (c) 2026 Daniel Brady.
(function (root) {
  'use strict';
  const R = root.TallyResultFamilies || (typeof module === 'object' && module.exports && typeof require === 'function' ? require('./registry.js') : null);
  if (!R) return;
  const V = { input: { kind: 'variables' }, extra: [], report: true };
  const IDS = ['cfu_count', 'mpn', 'cell_counts', 'od_calibration'];
  const TESTS = Object.fromEntries(IDS.map(id => [id, V]));
  const NAMES = { cfu_count: 'Colony counts (CFU)', mpn: 'Most probable number (MPN)', cell_counts: 'Cell counts, viability and doubling time', od_calibration: 'Calibration line for readings' };
  const NUMERIC = /^\s*[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?\s*$/, MISSING = /^(na|n\/a|#n\/a|nan|-|\.)$/i, TNTC = /^(tntc|tmtc|too many( to count)?)$/i, NB = ' ', TYPED_MOST = 5000, MOST_ROWS = 50, READER = 1.5;
  const fin = v => typeof v === 'number' && Number.isFinite(v);
  const rec = v => v !== null && typeof v === 'object' && !Array.isArray(v);
  const bare = s => String(s == null ? '' : s).replace(/\s*\([^)]*\)\s*$/, '').trim();
  const unitIn = s => { const m = /\(([^)]*)\)\s*$/.exec(String(s == null ? '' : s)); return m ? m[1].trim() : ''; };
  const cut = (s, n) => { s = String(s); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
  /* one number formatter for the four tests, everywhere: thousands apart by commas, as the Report writer does ("2,829"); an exponent form is left as it is */
  const grp = t => String(t).replace(/^(-?)(\d{4,})(?=\.|$)/, (m, sg, d) => sg + d.replace(/\B(?=(\d{3})+$)/g, ','));
  const sig = (v, k = 3) => { if (!fin(v)) return ''; if (v === 0) return '0'; const a = Math.abs(v); return (a >= 1e-4 && a < 1e15 ? grp(String(Number(v.toPrecision(k)))) : v.toPrecision(k)).replace(/-/g, '−'); };
  /* a large count (10 000 or more: CFU or cells per mL) in powers of ten, "2.0 × 10⁷", with k significant figures; a smaller one is written out as sig does */
  const SUP = { '-': '⁻', 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹' };
  const supOf = e => String(e).split('').map(c => SUP[c] || c).join('');
  /* the form follows the ROUNDED value (9 996 to 3 figures is 1.00 × 10⁴); `force` writes a small value in powers of ten too, so both limits of one interval share a form */
  const bsig = (v, k = 3, force = false) => { if (!fin(v)) return sig(v, k); if (v === 0) return '0'; if (!force && Math.abs(Number(v.toPrecision(k))) < 1e4) return sig(v, k); const [m, e] = v.toExponential(k - 1).split('e'); return m.replace(/^-/, '−') + '\u00a0×\u00a010' + supOf(Number(e)); };
  const whole = v => grp(String(v));
  const pct = v => (fin(v) ? (v * 100).toFixed(1) : '');
  const hasCi = c => Array.isArray(c) && c.length === 2 && c.every(fin);
  const big = (v, k) => fin(v) && Math.abs(Number(v.toPrecision(k))) >= 1e4;
  const ciTxt = (c, tr, k = 3) => { if (!hasCi(c)) return ''; const f = big(c[0], k) || big(c[1], k); return bsig(c[0], k, f) + ' ' + tr('to') + ' ' + bsig(c[1], k, f); };
  /* the CFU estimate to 3 figures, like its limits (the engine's unrounded value; its 2-figure reported value only if that is all there is) */
  const cfuEst = pr => (fin(pr.cfu) ? pr.cfu : pr.reported);
  const nameOf = (id, tr) => (NAMES[id] ? tr(NAMES[id]) : '');
  const per = u => (u === 'g' ? 'g' : 'mL');
  const cnt = (n, one, many, tr) => (n === 1 ? tr(one, { n }) : tr(many, { n }));

  /* the engine's refusals, under codes the adapter words (engine-adapter.js); a code not here gets its test's general one */
  const REASONS = {
    cfu_count: { all_too_many_to_count: 'cf_all_tntc', too_large: 'g11_too_large' },
    mpn: { all_positive: 'mp_all_positive', too_many_tubes: 'mp_too_many_tubes' },
    cell_counts: { bad_counts: 'cc_counts_bad', bad_dilution: 'cc_dilution_bad', bad_live_dead: 'cc_live_dead_bad', nothing_to_calculate: 'cc_nothing' },
    od_calibration: { too_few_values: 'od_too_few', no_spread: 'od_no_spread', values_not_positive: 'od_log_not_positive', slope_zero: 'od_slope_zero', too_large: 'g11_too_large' },
  };
  const GENERAL = { cfu_count: 'cf_layout', mpn: 'mp_layout', cell_counts: 'cc_layout', od_calibration: 'od_layout' };

  /* ---------------- the engine ---------------- */
  async function runs(A, id, input, options, unit, call) {
    const primary = Object.assign(await call(A, id, input, options || {}), { test: id }), q = primary.result;
    if (q && q.ok === false) primary.result = Object.assign({}, q, { reason: REASONS[id][q.reason] || GENERAL[id], engineReason: q.reason });
    return { primary, robustness: [], power: null, means: [] };
  }
  function fits(id, input) {
    if (!rec(input)) return 'test_not_in_adapter';
    if (id === 'cfu_count') return Array.isArray(input.plates) ? null : 'test_not_in_adapter';
    if (id === 'mpn') return Array.isArray(input.levels) ? null : 'test_not_in_adapter';
    if (id === 'od_calibration') return Array.isArray(input.x) && Array.isArray(input.y) ? null : 'test_not_in_adapter';
    return null;
  }
  /* what the result keeps of the input: the standards of the line (the figure draws them); nothing else */
  const input = b => (b.id === 'od_calibration' && b.input && Array.isArray(b.input.x) ? { groups: [{ name: 'standards', values: b.input.x.slice() }, { name: 'readings', values: b.input.y.slice() }], missing: [] }
    : { groups: [{ name: '', values: [] }], missing: [{ name: '', count: 0 }] });
  const perUnit = () => 1;
  const plans = c => (c.factors === 'one' || !c.factors) && !c.summary && !c.slope && !c.start && !c.sexWithin && !c.log && !c.reps && !c.period && !c.mixed && !c.family;
  const named = (id, c) => [String((c && c.name) || '')];
  const planWords = (id, o, tr) => ({ cfu_count: tr('Colony-forming units per mL or g of a sample, from plate counts of a dilution series, with an exact interval'),
    mpn: tr('The most probable number of organisms per mL or g, from tubes at several dilutions, with an interval'),
    cell_counts: tr('Cells per mL from counting-chamber counts, viability from live and dead cells, and the doubling time from two counts'),
    od_calibration: tr('A straight line through standards, used to read the concentration of unknown samples inside the standards') }[id] || '');
  const planCompares = () => ({ control: '', pairs: 1 });
  const planCount = (id, o, tr) => ({ level: tr('No test: an estimate with its interval'), comparisons: tr('One estimate') });
  const ASKS = ['cf_range_missing', 'cf_unit_missing', 'cf_rows_missing', 'cf_dilution_column_missing', 'cf_counts_column_missing', 'cf_volume_missing', 'cf_volume_twice', 'cf_plated_bad', 'mp_unit_missing', 'mp_rows_missing', 'mp_column_missing',
    'cc_nothing', 'cc_squares_missing', 'cc_dilution_missing', 'cc_dilution_bad', 'cc_live_dead_bad', 'cc_counts_incomplete', 'cc_times_order', 'cc_counts_bad', 'cc_counts_equal', 'cc_time_unit_missing',
    'g11_no_rows', 'od_scale_missing', 'od_x_missing', 'od_y_missing', 'g11_both', 'g9_column_gone', 'g9_roles_repeat'];
  const asks = code => ASKS.includes(code);
  const plannedAs = (an, pr) => !!pr && pr.ok === true && !!an && pr.analysis === an.id;

  /* ---------------- the picks ---------------- */
  const choiceOf = a => (a && a.flow && a.flow.choice) || {};
  const nameOne = v => (typeof v === 'string' && v.trim() && v.length <= 200 ? v : '');
  const textOne = v => (typeof v === 'string' && v.trim() && v.length <= TYPED_MOST ? v : '');
  const numOne = v => (fin(v) && Math.abs(v) <= 1e15 ? v : null);
  const WORDS = { cfUnit: ['ml', 'g'], cfRange: ['25-250', '30-300'], mpUnit: ['ml', 'g'], ccTimeUnit: ['minutes', 'hours', 'days'], odScale: ['linear', 'log'] };
  const NAMEP = ['cfDilution', 'cfCounts', 'cfVolume', 'mpTubes', 'mpPositive', 'mpVolume', 'ccSquares', 'odX', 'odY', 'odName'], TEXTP = ['cfTyped', 'mpTyped', 'ccSquaresTyped', 'odTyped', 'odTypedUnknown'];
  const NUMP = ['cfPlated', 'ccDilution', 'ccLive', 'ccDead', 'ccT1', 'ccN1', 'ccT2', 'ccN2'], PICKS = NAMEP.concat(TEXTP, NUMP, Object.keys(WORDS));
  function picked(c) {
    const P = {};
    for (const k of NAMEP) P[k] = nameOne(c[k]);
    for (const k of TEXTP) P[k] = textOne(c[k]);
    for (const k of NUMP) P[k] = numOne(c[k]);
    for (const k of Object.keys(WORDS)) P[k] = WORDS[k].includes(c[k]) ? c[k] : '';
    return P;
  }
  /* the picks as the hand-over takes them: only a pick that is made is sent (a blank one is absent, never a text standing for none) */
  const chosenOf = (id, P) => { const o = { id, factors: 'one', k: 0 }; for (const k of PICKS) { const v = P[k]; if (v !== '' && v !== null && v !== undefined) o[k] = v; } return o; };

  /* ---------------- the datasheet ---------------- */
  function gather({ t, labels, picks, a, test }, { tr, PL }) {
    const id = test, cols = t.cols.map(c => ({ name: c.name, cells: c.cells.slice(0, t.rows) })), c = Object.assign({}, picks || {}, choiceOf(a)), P = picked(c), s = PL().subj(a);
    const nm = j => String(t.cols[j].name == null ? '' : t.cols[j].name).trim(), filled = j => { const v = []; for (let r = 0; r < t.rows; r++) { const x = String(t.cols[j].cells[r] == null ? '' : t.cols[j].cells[r]).trim(); if (x && !MISSING.test(x)) v.push(x); } return v; };
    const columns = t.cols.map((_, j) => j).filter(j => nm(j)).map(j => { const v = filled(j); return { name: nm(j), numeric: v.length > 0 && v.every(x => NUMERIC.test(x)), counts: v.length > 0 && v.every(x => NUMERIC.test(x) || TNTC.test(x)) }; });
    return { sheet: { cols, labels }, rows: [], order: [], measure: tr('Reading'), unit: '', unitShort: '', groupCol: '', measureCol: '', decimals: 2, others: [], holder: '', test: id, columns, picks: P, one: s.one, many: s.many, unitCol: '' };
  }

  /* ---------------- the "You chose" page ---------------- */
  const rowId = (key, t) => { let h = 5381; for (const ch of key + '|' + t) h = ((h * 33) ^ ch.charCodeAt(0)) >>> 0; return 'lc-chk-' + h.toString(36); };
  const sel = (el, label, field, value, opts, describe, save, blank) => el('p', {}, el('label', { class: 'doeo' }, el('span', { text: label }), ' ',
    el('select', { 'aria-label': label, 'data-field': field, 'aria-invalid': describe ? 'true' : null, 'aria-describedby': describe, onchange: e => save({ [field]: e.currentTarget.value || null }) },
      [el('option', { value: '', text: blank })].concat(opts.map(([v, t]) => el('option', { value: v, text: t, selected: v === value ? true : null }))))));
  const numBox = (el, label, field, value, describe, save) => el('p', {}, el('label', { class: 'doeo' }, el('span', { text: label }), ' ',
    el('input', { type: 'number', step: 'any', inputmode: 'decimal', 'data-field': field, 'aria-label': label, value: value === null ? '' : String(value), 'aria-invalid': describe ? 'true' : null, 'aria-describedby': describe,
      onchange: e => { const v = e.currentTarget.value.trim(), n = Number(v); save({ [field]: v === '' || !Number.isFinite(n) ? null : n }); } })));
  const txtBox = (el, label, field, value, describe, save, eg) => el('p', {}, el('label', { class: 'doeo' }, el('span', { text: label }), ' ',
    el('textarea', { rows: '5', cols: '40', placeholder: eg || null, maxlength: String(TYPED_MOST), 'data-field': field, 'aria-label': label, text: value, 'aria-invalid': describe ? 'true' : null, 'aria-describedby': describe,
      onchange: e => { const v = e.currentTarget.value; save({ [field]: v.trim() ? v.slice(0, TYPED_MOST) : null }); } })));
  /* the hand-over's verdict on the picks as they stand: the same rows the run reads, so the page and the run never differ */
  function verdict(d, id, W) {
    const H = W.TallyHandover; let b = null;
    try { b = H.build({ cols: d.sheet.cols, labels: d.sheet.labels, chosen: chosenOf(id, d.picks), options: {} }); } catch (e) { b = null; }
    return b;
  }
  function screen(d, an, kit) {
    const { tr, trn, el, root: W } = kit, id = (an && an.id) || d.test, P = d.picks, dash = '–', b = verdict(d, id, W), ok = !!b && b.ok === true, u = ok ? b.unit : null;
    const names = d.columns.map(q => q.name);
    let more, heads, cells;
    const unitWord = k => (P[k] === 'g' ? tr('per g') : P[k] === 'ml' ? tr('per mL') : dash), UNITS = [['ml', tr('per mL of the sample')], ['g', tr('per g of the sample')]];
    const taken = ks => ks.map(k => P[k]).filter(Boolean);
    const src = (ks, typedKeys) => (typedKeys.some(k => P[k]) ? tr('Typed rows') : taken(ks).join(', ') || dash);
    if (id === 'cfu_count') {
      more = save => { const tk = taken(['cfDilution', 'cfCounts', 'cfVolume']); return el('div', { 'data-design': 'cfu' },
        sel(el, tr('Result per'), 'cfUnit', P.cfUnit, UNITS, null, save, tr('Choose')),
        sel(el, tr('Countable range (colonies per plate)'), 'cfRange', P.cfRange, [['25-250', tr('25 to 250 (FDA Bacteriological Analytical Manual)')], ['30-300', tr('30 to 300')]], null, save, tr('Choose')),
        sel(el, tr('Dilution column (the fraction of the sample, such as 0.001 or 1/1000)'), 'cfDilution', P.cfDilution, names.filter(n => !tk.includes(n) || n === P.cfDilution).map(n => [n, n]), null, save, tr('Choose a column')),
        sel(el, tr('Colony count column (a whole number, or TNTC)'), 'cfCounts', P.cfCounts, names.filter(n => !tk.includes(n) || n === P.cfCounts).map(n => [n, n]), null, save, tr('Choose a column')),
        sel(el, tr('Amount plated column (mL, optional)'), 'cfVolume', P.cfVolume, names.filter(n => !tk.includes(n) || n === P.cfVolume).map(n => [n, n]), null, save, tr('No column')),
        numBox(el, tr('Or one amount plated on every plate (mL)'), 'cfPlated', P.cfPlated, null, save),
        txtBox(el, tr('Or type the plates, one line each: dilution, count, and the amount plated if it is not given above'), 'cfTyped', P.cfTyped, null, save, tr('For example:') + '\n0.001, 212, 0.1\n0.001, 187, 0.1\n0.0001, 23, 0.1')); };
      heads = [tr('Rows from'), tr('Result per'), tr('Range'), tr('Plates')]; cells = [src(['cfDilution', 'cfCounts', 'cfVolume'], ['cfTyped']), unitWord('cfUnit'), P.cfRange ? P.cfRange.replace('-', ' ' + tr('to') + ' ') : dash, u ? String(u.n) : dash];
    } else if (id === 'mpn') {
      more = save => { const tk = taken(['mpTubes', 'mpPositive', 'mpVolume']), opts = k => names.filter(n => !tk.includes(n) || n === P[k]).map(n => [n, n]); return el('div', { 'data-design': 'mpn' },
        sel(el, tr('Result per'), 'mpUnit', P.mpUnit, UNITS, null, save, tr('Choose')),
        sel(el, tr('Tubes at each dilution column'), 'mpTubes', P.mpTubes, opts('mpTubes'), null, save, tr('Choose a column')),
        sel(el, tr('Positive tubes column'), 'mpPositive', P.mpPositive, opts('mpPositive'), null, save, tr('Choose a column')),
        sel(el, tr('Sample in each tube column (mL or g of the original sample, such as 0.1, 0.01, 0.001)'), 'mpVolume', P.mpVolume, opts('mpVolume'), null, save, tr('Choose a column')),
        txtBox(el, tr('Or type one line for each dilution: tubes, positive tubes, sample in each tube'), 'mpTyped', P.mpTyped, null, save, tr('For example:') + '\n3, 3, 0.1\n3, 1, 0.01\n3, 0, 0.001')); };
      heads = [tr('Rows from'), tr('Result per'), tr('Dilutions'), tr('Tubes')]; cells = [src(['mpTubes', 'mpPositive', 'mpVolume'], ['mpTyped']), unitWord('mpUnit'), u ? String(u.rows) : dash, u ? String(u.n) : dash];
    } else if (id === 'cell_counts') {
      more = save => { return el('div', { 'data-design': 'cells' },
        sel(el, tr('Counts of large squares column (whole numbers)'), 'ccSquares', P.ccSquares, names.map(n => [n, n]), null, save, tr('No column')),
        txtBox(el, tr('Or type the counts of the large squares, separated by commas or spaces'), 'ccSquaresTyped', P.ccSquaresTyped, null, save, tr('For example:') + ' 112 98 105 120'),
        numBox(el, tr('Dilution factor (1 if none, 2 for 1 part stain to 1 part cells)'), 'ccDilution', P.ccDilution, null, save),
        numBox(el, tr('Live cells counted'), 'ccLive', P.ccLive, null, save), numBox(el, tr('Dead cells counted'), 'ccDead', P.ccDead, null, save),
        sel(el, tr('Time unit'), 'ccTimeUnit', P.ccTimeUnit, [['minutes', tr('minutes')], ['hours', tr('hours')], ['days', tr('days')]], null, save, tr('Choose')),
        numBox(el, tr('First count: time'), 'ccT1', P.ccT1, null, save), numBox(el, tr('First count: cells'), 'ccN1', P.ccN1, null, save),
        numBox(el, tr('Second count: time'), 'ccT2', P.ccT2, null, save), numBox(el, tr('Second count: cells'), 'ccN2', P.ccN2, null, save)); };
      const parts = u ? [u.design.concentration ? tr('Concentration') : '', u.design.viability ? tr('Viability') : '', u.design.doubling ? tr('Doubling time') : ''].filter(Boolean).join(', ') : dash;
      heads = [tr('Worked out'), tr('Squares'), tr('Cells counted')]; cells = [parts, u && u.design.concentration ? String(u.n) : dash, u && u.design.concentration ? String(u.design.cells) : dash];
    } else {
      more = save => { const tk = taken(['odX', 'odY', 'odName']), opts = k => names.filter(n => !tk.includes(n) || n === P[k]).map(n => [n, n]); return el('div', { 'data-design': 'calibration' },
        sel(el, tr('Line through the standards'), 'odScale', P.odScale, [['linear', tr('Straight line against the concentration')], ['log', tr('Straight line against the log of the concentration')]], null, save, tr('Choose')),
        sel(el, tr('Concentration column (the standards)'), 'odX', P.odX, opts('odX'), null, save, tr('Choose a column')),
        sel(el, tr('Reading column'), 'odY', P.odY, opts('odY'), null, save, tr('Choose a column')),
        sel(el, tr('Sample name column (names the unknowns: rows with a reading and no concentration)'), 'odName', P.odName, opts('odName'), null, save, tr('No column')),
        txtBox(el, tr('Or type the standards, one line each: concentration, reading'), 'odTyped', P.odTyped, null, save, tr('For example:') + '\n0, 0.05\n10, 0.21\n20, 0.40'),
        txtBox(el, tr('And the unknown samples, one line each: name, reading (or just the reading)'), 'odTypedUnknown', P.odTypedUnknown, null, save, tr('For example:') + '\nSample 1, 0.52\nSample 2, 0.30')); };
      heads = [tr('Rows from'), tr('Line'), tr('Standards'), tr('Samples')]; cells = [src(['odX', 'odY', 'odName'], ['odTyped', 'odTypedUnknown']), P.odScale === 'log' ? tr('Against log concentration') : P.odScale === 'linear' ? tr('Against concentration') : dash, u ? String(u.n) : dash, u ? String(u.design.unknowns.length) : dash];
    }
    const checks = [];
    if (b && !b.ok) { const t = W.TallyEngineAdapter ? W.TallyEngineAdapter.stopWords(b, tr, kit.PL().subj({})) : tr('This cannot be run yet.'); checks.push([false, t, rowId('run', t)]); }
    if (ok) {
      const left = b.unit.leftMissing || 0, t = b.unit.design.typed ? tr('The rows typed here are used; no datasheet column is read') : tr('Every row chosen is read as one of the same sample');
      checks.push([true, t, rowId('src', t)]);
      if (left) checks.push([true, tr('Rows left out for a missing value: {k}', { k: left }), rowId('left', 'l')]);
      if (u && id !== 'cell_counts' && u.n) checks.push([true, id === 'cfu_count' ? trn(u.n, '1 plate', '{n} plates') : id === 'mpn' ? trn(u.n, '1 tube', '{n} tubes') : trn(u.n, '1 standard', '{n} standards'), rowId('n', String(u.n))]);
    }
    return { card: nameOf(id, tr), title: nameOf(id, tr), heads, cells, more, ready: ok, checks };
  }

  /* ---------------- the facts of a result ---------------- */
  function facts(pr, T, unit) { const g = (unit && unit.design) || {}; return { pr, T, unit: unit || {}, g, n: unit && fin(unit.n) ? unit.n : 0, rows: unit && fin(unit.rows) ? unit.rows : 0, left: unit && fin(unit.leftMissing) ? unit.leftMissing : 0 }; }
  function read(p, kit) { const Rs = p.result; return Object.assign(facts(Rs.primary.result, Rs.primary.test, (Rs.handover && Rs.handover.unit) || {}), { pts: points(Rs.data && Rs.data.groups) }); }
  const points = g => (Array.isArray(g) && g.length === 2 && Array.isArray(g[0].values) && Array.isArray(g[1].values) ? g[0].values.map((d, i) => ({ x: d, y: g[1].values[i] })).filter(p => fin(p.x) && fin(p.y)) : []);
  const lvl = (pr, tr) => (fin(pr.level) ? tr('{l}% CI', { l: String(Number((pr.level * 100).toPrecision(3))) }) : tr('95% CI'));
  const tableEl = (el, t) => el('table', { class: 'rtab cm' }, t.caption ? el('caption', { text: t.caption }) : null, el('thead', {}, el('tr', {}, t.head.map(h => el('th', { text: h })))),
    el('tbody', {}, t.rows.map(r => el('tr', {}, r.map((c, i) => el(i ? 'td' : 'th', { text: c, class: i ? (/ to /.test(c) ? 'nw ci' : 'nw') : null }))))));
  const checkList = (el, tr, ck) => (ck.length ? [el('h3', { class: 'ckh', text: tr('Checks') }), el('ul', { class: 'chk' }, ck.map(t => el('li', { text: t })))] : []);
  const dilList = x => (x.g.dilutions || []).map(q => sig(q.dilution, 3));

  /* ---------------- the words of each test: the engine's numbers in plain sentences ---------------- */
  /* colony counts */
  /* the engine's all-zero branch gives only the detection limit: the one-sided Poisson upper limit -ln(1 - level) / (sum of amount times dilution over every counted plate) is worked out here and labelled */
  function zeroLimit(x) { const w = x.g.platedAll, l = x.g.level; return fin(w) && w > 0 && fin(l) && l > 0 && l < 1 ? -Math.log(1 - l) / w : null; }
  function cfuWords(x, tr) {
    const pr = x.pr, u = per(x.g.unit), c = whole(pr.colonies), k = pr.platesUsed, d = (pr.dilutionsUsed || []).length, rg = x.g.range || pr.range || [0, 0], pl = k === 1 ? tr('plate') : tr('plates');
    if (pr.method === 'all_zero') { const z = zeroLimit(x);
      return [(z === null ? tr('No colonies were counted: below the detection limit, less than {x} CFU per {u} (the usual reporting convention), and no estimate is given.', { x: bsig(pr.lessThan, 2), u })
        : tr('No colonies were counted: below the detection limit, less than {x} CFU per {u} (the usual reporting convention); the one-sided {l}% Poisson upper limit is {z} CFU per {u}.', { x: bsig(pr.lessThan, 2), u, l: String(Number((x.g.level * 100).toPrecision(3))), z: bsig(z, 3) }))]; }
    const v = { r: bsig(cfuEst(pr), 3), u, lo: rg[0], hi: rg[1], c, k, pl, l: lvl(pr, tr), ci: ciTxt(pr.interval, tr), d: sig((pr.dilutionsUsed || [])[0], 3) };
    if (pr.method === 'in_range') return [tr('The sample contained about {r} CFU per {u}, from {c} colonies on {k} {pl} at {dn} {dl} in the range {lo} to {hi} ({l} {ci}; exact Poisson limits).', Object.assign({ dn: d, dl: d === 1 ? tr('dilution') : tr('dilutions') }, v))];
    return [tr('No plate was within {lo} to {hi}; the count is estimated from the dilution nearest the range ({d}), about {r} CFU per {u}, from {c} colonies on {k} {pl} ({l} {ci}; exact Poisson limits).', v)];
  }
  function cfuChecks(x, tr) {
    const pr = x.pr, out = [];
    if ((pr.warnings || []).includes('tntc_left_out')) out.push(tr('Plates marked TNTC at a dilution that was used are left out of the estimate, so the estimate may be low.'));
    if (pr.method !== 'all_zero') out.push(tr('The interval covers counting error only; errors of pipetting, dilution and mixing are not in it.'));
    return out;
  }
  const cfuTable = (x, tr) => {
    const pr = x.pr, u = per(x.g.unit), zero = pr.method === 'all_zero', est = zero ? tr('less than {x}', { x: bsig(pr.lessThan, 2) }) : bsig(cfuEst(pr), 3), zl = zero ? zeroLimit(x) : null;
    return { head: [tr('Estimate (CFU/{u})', { u }), lvl(pr, tr), tr('Plates (n)'), tr('Colonies')], rows: [[est, zero ? (zl === null ? '' : ciTxt([0, zl], tr, 3)) : ciTxt(pr.interval, tr), String(zero ? x.n : pr.platesUsed), zero ? '0' : whole(pr.colonies)]] };
  };
  /* most probable number */
  function mpnWords(x, tr) {
    const pr = x.pr, u = per(x.g.unit), tl = x.g.tubes === 1 ? tr('tube') : tr('tubes'), dn = (x.g.levels || []).length;
    if (pr.method === 'all_negative_upper_limit') return [tr('No tube was positive, so the sample held fewer than {x} MPN per {u}: the {l}% upper limit from {k} {tl}, with no most probable number given.', { x: bsig(pr.interval[1], 3), u, l: String(Number((pr.level * 100).toPrecision(3))), k: x.g.tubes, tl })];
    return [tr('The most probable number was {m} per {u}, from {p} positive {tl} of {k} at {j} {dl} ({l} {ci}; Wald interval on the log scale).', { m: bsig(pr.mpn, 3), u, p: x.g.positive, k: x.g.tubes, tl: x.g.positive === 1 ? tr('tube') : tr('tubes'), j: dn, dl: dn === 1 ? tr('dilution') : tr('dilutions'), l: lvl(pr, tr), ci: ciTxt(pr.interval, tr) })];
  }
  function mpnChecks(x, tr) {
    const out = [];
    if ((x.pr.warnings || []).includes('improbable_pattern')) out.push(tr('This pattern of positive tubes is very unlikely at this number; check the dilutions and what was entered.'));
    out.push(tr('The tubes are assumed independent and the organisms spread at random through the sample, one organism being enough for a positive tube.'));
    return out;
  }
  const mpnTable = (x, tr) => {
    const pr = x.pr, u = per(x.g.unit), neg = pr.method === 'all_negative_upper_limit';
    return { head: [tr('MPN (per {u})', { u }), lvl(pr, tr), tr('Tubes (n)'), tr('Positive')], rows: [[neg ? tr('less than {x}', { x: bsig(pr.interval[1], 3) }) : bsig(pr.mpn, 3), neg ? '' : ciTxt(pr.interval, tr), String(x.g.tubes), String(x.g.positive)]] };
  };
  /* cell counts */
  const tUnit = (x, tr) => ({ minutes: tr('minutes'), hours: tr('hours'), days: tr('days') }[x.g.timeUnit] || '');
  const tOne = (x, tr) => ({ minutes: tr('minute'), hours: tr('hour'), days: tr('day') }[x.g.timeUnit] || '');
  function cellWords(x, tr) {
    const pr = x.pr, out = [], c = pr.concentration, v = pr.viability, d = pr.doublingTime, L = String(Number((pr.level * 100).toPrecision(3)));
    if (c) out.push(tr('The sample contained about {c} cells per mL, from a mean of {m} cells per large square over {k} {sq} and a dilution factor of {d}.', { c: bsig(c.cellsPerMl, 3), m: sig(c.meanPerSquare, 3), k: c.squares, sq: c.squares === 1 ? tr('square') : tr('squares'), d: sig(c.dilution, 3) }));
    if (v) out.push(tr('Of the {n} cells counted, {p}% were alive ({a} live and {b} dead; {l}% CI {lo}% to {hi}%, Wilson interval).', { n: whole(v.live + v.dead), p: pct(v.proportion), a: whole(v.live), b: whole(v.dead), l: L, lo: pct(v.interval[0]), hi: pct(v.interval[1]) }));
    if (d) out.push(d.doublingTime === null ? tr('The count did not rise between the two counts, so there is no doubling time; the growth rate was {r} per {u}.', { r: sig(d.growthRate, 3), u: tOne(x, tr) })
      : tr('The count doubled about every {t} {u}, assuming exponential growth between the two counts; an interval cannot be worked out from two counts.', { t: sig(d.doublingTime, 3), u: tUnit(x, tr) }));
    return out;
  }
  function cellChecks(x, tr) {
    const out = [], pr = x.pr;
    if (pr.concentration) { out.push(tr('The factor 10⁴ is for a large square of 1 mm by 1 mm and 0.1 mm deep.')); if (fin(x.g.cells) && x.g.cells < 100) out.push(tr('Fewer than 100 cells were counted, so the count alone has an error of more than 10%.')); }
    if (pr.viability) out.push(tr('Trypan blue stains only damaged cells; a high share alive does not show the cells are healthy.'));
    if (pr.doublingTime) out.push(tr('The doubling time describes only the interval between the two counts.'));
    return out;
  }
  function cellTable(x, tr) {
    const pr = x.pr, rows = [], c = pr.concentration, v = pr.viability, d = pr.doublingTime;
    if (c) rows.push([tr('Concentration (cells/mL)'), bsig(c.cellsPerMl, 3), '', String(c.squares)]);
    if (v) rows.push([tr('Viability (%)'), pct(v.proportion), pct(v.interval[0]) + ' ' + tr('to') + ' ' + pct(v.interval[1]), whole(v.live + v.dead)]);
    if (d) rows.push([tr('Doubling time ({u})', { u: tUnit(x, tr) }), d.doublingTime === null ? tr('no rise') : sig(d.doublingTime, 3), '', '2']);
    return { head: [tr('Quantity'), tr('Estimate'), lvl(pr, tr), 'n'], rows };
  }
  /* the line */
  const slopeUnit = x => ({ x: unitIn(x.g.xName), y: unitIn(x.g.yName) });
  const OUT = f => (f || []).includes('outside_standards'), NEG = f => (f || []).includes('below_zero'), UNB = f => (f || []).includes('interval_unbounded');
  const range = x => { const v = x.pts.map(p => p.x); return v.length ? [Math.min(...v), Math.max(...v)] : [NaN, NaN]; };
  function odWords(x, tr) {
    const pr = x.pr, log = pr.scale === 'log', un = pr.unknowns || [], bad = un.filter(q => OUT(q.flags) || NEG(q.flags)).length;
    const lead = log ? tr('The reading changed by {b} for each tenfold rise in concentration', { b: sig(pr.slope, 3) }) : tr('The reading changed by {b} per unit increase in concentration', { b: sig(pr.slope, 3) });
    const out = [tr('{lead} ({n} standards; intercept {a}; R² = {r}; residual SD {s}, {df}).', { lead, n: pr.n, a: sig(pr.intercept, 3), r: sig(pr.rSquared, 3), s: sig(pr.residualSd, 3), df: cnt(pr.df, '1 degree of freedom', '{n} degrees of freedom', tr) })];
    if (un.length && bad) out.push(bad === 1 ? tr('1 of {k} samples lies outside the standards, so no concentration is given for it.', { k: un.length }) : tr('{b} of {k} samples lie outside the standards, so no concentration is given for them.', { b: bad, k: un.length }));
    return out;
  }
  function odChecks(x, tr) {
    const pr = x.pr, un = pr.unknowns || [], out = [], r = range(x), ys = x.pts.map(p => p.y).concat(un.map(q => q.meanResponse)).filter(fin);
    if (un.some(q => OUT(q.flags) || NEG(q.flags))) out.push(tr('The standards run from {lo} to {hi}; a sample outside them is not read, because the line is not known to hold there. Add a standard beyond it or dilute the sample.', { lo: sig(r[0], 3), hi: sig(r[1], 3) }));
    const nb = un.filter(q => UNB(q.flags) && !OUT(q.flags)).length;
    if (nb) out.push(nb === 1 ? tr('For 1 sample the line is too weak to give an interval.') : tr('For {k} samples the line is too weak to give an interval.', { k: nb }));
    if (ys.length && Math.max(...ys) > READER) out.push(tr('The largest reading is {v}. If these are optical density readings, a reader often stops responding in a straight line above about {m}; judge the line from the figure.', { v: sig(Math.max(...ys), 3), m: READER }));
    if (un.some(q => q.m > 1)) out.push(tr('The wells of one sample are replicates of that sample, read back from their mean; they are not separate samples.'));
    return out;
  }
  function odTable(x, tr) {
    const pr = x.pr, un = pr.unknowns || [], u = slopeUnit(x), wrap = (w, s) => (s ? tr('{w} ({u})', { w, u: s }) : w);
    if (!un.length) return { head: [tr('Standards (n)'), tr('Slope'), tr('Intercept'), 'R²'], rows: [[String(pr.n), sig(pr.slope, 3), sig(pr.intercept, 3), sig(pr.rSquared, 3)]] };
    const row = q => { const out = OUT(q.flags) || NEG(q.flags); return [cut(String(q.name), 30), String(q.m), sig(q.meanResponse, 3), out ? (NEG(q.flags) && !OUT(q.flags) ? tr('below zero') : tr('outside the standards')) : sig(q.estimate, 3), out ? '' : hasCi(q.interval) ? ciTxt(q.interval, tr) : tr('not bounded')]; };
    return { head: [tr('Sample'), tr('Readings (n)'), wrap(tr('Mean reading'), u.y), wrap(tr('Concentration'), u.x), lvl(pr, tr)], rows: un.slice(0, MOST_ROWS).map(row) };
  }
  const titleOf = (x, tr) => (x.T === 'cfu_count' ? tr('Colony-forming units of the sample.') : x.T === 'mpn' ? tr('Most probable number of the sample.') : x.T === 'cell_counts' ? tr('Cell concentration, viability and doubling time.')
    : (x.pr.unknowns || []).length ? tr('Concentration of each sample read back from the line.') : tr('The line through the standards.'));
  const wordsOf = (x, tr) => (x.T === 'cfu_count' ? cfuWords(x, tr) : x.T === 'mpn' ? mpnWords(x, tr) : x.T === 'cell_counts' ? cellWords(x, tr) : odWords(x, tr));
  const cautions = (x, tr) => (x.T === 'cfu_count' ? cfuChecks(x, tr) : x.T === 'mpn' ? mpnChecks(x, tr) : x.T === 'cell_counts' ? cellChecks(x, tr) : odChecks(x, tr));
  const tableOf = (x, tr) => (x.T === 'cfu_count' ? cfuTable(x, tr) : x.T === 'mpn' ? mpnTable(x, tr) : x.T === 'cell_counts' ? cellTable(x, tr) : odTable(x, tr));
  function estRows(x, tr) {
    const pr = x.pr, u = per(x.g.unit), l = lvl(pr, tr);
    if (x.T === 'cfu_count') return pr.method === 'all_zero' ? [[tr('Detection limit'), tr('less than {x} CFU/{u}', { x: bsig(pr.lessThan, 2), u })]].concat(zeroLimit(x) === null ? [] : [[tr('Upper limit ({l}%, one-sided)', { l: String(Number((x.g.level * 100).toPrecision(3))) }), bsig(zeroLimit(x), 3) + ' CFU/' + u]])
      : [[tr('Estimate'), bsig(cfuEst(pr), 3) + ' CFU/' + u + (pr.method === 'in_range' ? '' : ' (' + tr('estimated') + ')')], [l, ciTxt(pr.interval, tr)], [tr('Colonies counted'), whole(pr.colonies)], [tr('Plates used'), String(pr.platesUsed)], [tr('Dilutions used'), (pr.dilutionsUsed || []).map(d => sig(d, 3)).join(', ')], [tr('Countable range'), (pr.range || []).map(whole).join(' ' + tr('to') + ' ')]];
    if (x.T === 'mpn') return pr.method === 'all_negative_upper_limit' ? [[tr('Upper limit'), tr('less than {x} MPN/{u}', { x: bsig(pr.interval[1], 3), u })]]
      : [[tr('Most probable number'), bsig(pr.mpn, 3) + ' MPN/' + u], [l, ciTxt(pr.interval, tr)], [tr('Standard error of the log'), sig(pr.seLog, 3)], [tr('Tubes'), String(x.g.tubes)], [tr('Positive tubes'), String(x.g.positive)]];
    if (x.T === 'cell_counts') return cellTable(x, tr).rows.map(r => [r[0], r[1] + (r[2] ? ', ' + lvl(pr, tr) + ' ' + r[2] : '')]);
    return [[tr('Slope'), sig(pr.slope, 4)], [tr('Intercept'), sig(pr.intercept, 4)], [tr('Residual SD'), sig(pr.residualSd, 3) + ' (' + cnt(pr.df, '1 degree of freedom', '{n} degrees of freedom', tr) + ')'], ['R²', sig(pr.rSquared, 4)]];
  }

  /* ---------------- the figure: the calibration line (the Result page and the Report draw this) ---------------- */
  const esc = s => String(s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f￾￿]|[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g, '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const INK = '#1d2b3a', BLUE = '#0072B2';
  const T = (px, py, t, o, fs) => '<text x="' + px.toFixed(1) + '" y="' + py.toFixed(1) + '" font-size="' + (fs || 13) + '" fill="' + INK + '"' + (o || '') + '>' + esc(t) + '</text>';
  /* up to 11 round numbers from lo to hi on a 1-2-5 scale; none for a range that is not finite */
  function ticks(lo, hi) {
    if (!fin(lo) || !fin(hi) || !fin(hi - lo)) return [];
    if (!(hi > lo)) hi = lo + 1;
    const raw = (hi - lo) / 5, mag = Math.pow(10, Math.floor(Math.log10(raw))), step = [1, 2, 5, 10].map(k => k * mag).find(v => v >= raw) || mag, out = [];
    if (!fin(step) || !(step > 0)) return [];
    for (let k = Math.ceil(lo / step - 1e-9); k * step <= hi + step * 1e-9 && out.length < 11; k++) out.push(Number((k * step).toPrecision(12)));
    return out;
  }
  const odOk = x => x.pr && x.pr.ok === true && fin(x.pr.slope) && fin(x.pr.intercept) && x.pts.length >= 3;
  function odSvg(x, tr) {
    const log = x.pr.scale === 'log', W = 480, H = 300, L = 66, Rm = 16, Tp = 12, B = 54, pts = x.pts.filter(p => (!log || p.x > 0)), uOf = v => (log ? Math.log10(v) : v);
    const xs = pts.map(p => p.x), x0 = Math.min(...xs), x1 = Math.max(...xs), line = [x0, x1].map(v => ({ x: v, y: x.pr.intercept + x.pr.slope * uOf(v) })).filter(p => fin(p.y));
    const un = (x.pr.unknowns || []).filter(q => !OUT(q.flags) && !NEG(q.flags) && fin(q.estimate) && fin(q.meanResponse) && (!log || q.estimate > 0));
    const ys = pts.map(p => p.y).concat(line.map(p => p.y), un.map(q => q.meanResponse)).filter(fin), y0 = Math.min(...ys), y1 = Math.max(...ys), pad = (y1 - y0 || 1) * 0.05;
    const ya = y0 - pad, yb = y1 + pad, ua = uOf(x0), ub = uOf(x1), pxu = v => L + (ub > ua ? (uOf(v) - ua) / (ub - ua) : 0.5) * (W - L - Rm), py = v => Tp + (H - Tp - B) * (1 - (v - ya) / (yb - ya));
    let s = '<line x1="' + L + '" x2="' + L + '" y1="' + Tp + '" y2="' + (H - B) + '" stroke="' + INK + '"/><line x1="' + L + '" x2="' + (W - Rm) + '" y1="' + (H - B) + '" y2="' + (H - B) + '" stroke="' + INK + '"/>';
    for (const t of ticks(ya, yb)) s += '<line x1="' + (L - 5) + '" x2="' + L + '" y1="' + py(t).toFixed(1) + '" y2="' + py(t).toFixed(1) + '" stroke="' + INK + '"/>' + T(L - 8, py(t) + 4, grp(String(t)).replace('-', '−'), ' text-anchor="end"');
    for (const t of ticks(x0, x1).filter(v => !log || v > 0)) s += '<line x1="' + pxu(t).toFixed(1) + '" x2="' + pxu(t).toFixed(1) + '" y1="' + (H - B) + '" y2="' + (H - B + 5) + '" stroke="' + INK + '"/>' + T(pxu(t), H - B + 19, grp(String(t)).replace('-', '−'), ' text-anchor="middle"');
    if (line.length === 2) s += '<line x1="' + pxu(line[0].x).toFixed(1) + '" x2="' + pxu(line[1].x).toFixed(1) + '" y1="' + py(line[0].y).toFixed(1) + '" y2="' + py(line[1].y).toFixed(1) + '" stroke="' + INK + '" stroke-width="2" data-line="fit"/>';
    s += pts.map(p => '<circle cx="' + pxu(p.x).toFixed(1) + '" cy="' + py(p.y).toFixed(1) + '" r="5" fill="' + BLUE + '" fill-opacity="0.8" stroke="#fff"/>').join('');
    s += un.map(q => '<circle cx="' + pxu(q.estimate).toFixed(1) + '" cy="' + py(q.meanResponse).toFixed(1) + '" r="5" fill="#fff" stroke="' + BLUE + '" stroke-width="2"/>').join('');
    s += T((L + W - Rm) / 2, H - 8, cut(R.cap1(x.g.xName || tr('concentration')), 44), ' text-anchor="middle"') + '<text transform="translate(16 ' + ((Tp + H - B) / 2).toFixed(1) + ') rotate(-90)" text-anchor="middle" font-size="13" fill="' + INK + '">' + esc(cut(R.cap1(x.g.yName || tr('reading')), 30)) + '</text>';
    return '<svg viewBox="0 0 ' + W + ' ' + H + '" font-family="Lexend,sans-serif" role="img" aria-label="' + esc(tr('Readings of the standards against concentration, with the fitted line')) + '">' + s + '</svg>';
  }
  /* colony counts: the CFU per mL each plate gives (count over the amount plated times the dilution), one dot per plate, at each dilution, on a log axis; the estimate and its interval across */
  const cfuPlates = x => { const out = [], used = (x.pr.dilutionsUsed || []);
    (x.g.dilutions || []).forEach((q, i) => (q.counts || []).forEach((c, j) => { const vol = fin((q.volumes || [])[j]) ? q.volumes[j] : x.g.plated, y = fin(c) && c > 0 && fin(vol) && vol > 0 ? c / (vol * q.dilution) : null;
      if (y !== null) out.push({ i, j, k: q.counts.length, y, used: used.some(d => Math.abs(d - q.dilution) <= 1e-9 * Math.abs(q.dilution)) }); }));
    return out; };
  const cfuOk = x => x.pr && x.pr.ok === true && fin(x.pr.reported) && x.pr.reported > 0 && hasCi(x.pr.interval) && x.pr.interval[0] > 0 && cfuPlates(x).length >= 1;
  const decade = e => '10' + supOf(e), dilLabel = d => { const e = Math.round(Math.log10(d)); return Math.abs(Math.log10(d) - e) < 1e-9 ? decade(e) : sig(d, 3); };
  function cfuSvg(x, tr) {
    const W = 480, H = 300, L = 66, Rm = 16, Tp = 12, B = 54, pts = cfuPlates(x), ds = x.g.dilutions || [], ci = x.pr.interval, vals = pts.map(p => p.y).concat(ci, [cfuEst(x.pr)]);
    let e0 = Math.floor(Math.log10(Math.min(...vals)) + 1e-9), e1 = Math.ceil(Math.log10(Math.max(...vals)) - 1e-9); if (e1 <= e0) e1 = e0 + 1;
    const py = v => Tp + (H - Tp - B) * (1 - (Math.log10(v) - e0) / (e1 - e0)), pxi = i => L + ((i + 0.5) / ds.length) * (W - L - Rm), sp = Math.min(14, (W - L - Rm) / ds.length / 4);
    let s = '<rect x="' + L + '" y="' + py(ci[1]).toFixed(1) + '" width="' + (W - L - Rm) + '" height="' + Math.max(1, py(ci[0]) - py(ci[1])).toFixed(1) + '" fill="' + BLUE + '" fill-opacity="0.15" data-band="ci"/>';
    s += '<line x1="' + L + '" x2="' + L + '" y1="' + Tp + '" y2="' + (H - B) + '" stroke="' + INK + '"/><line x1="' + L + '" x2="' + (W - Rm) + '" y1="' + (H - B) + '" y2="' + (H - B) + '" stroke="' + INK + '"/>';
    for (let e = e0; e <= e1; e++) for (const m of [1, 2, 5]) { const v = m * Math.pow(10, e); if (e === e1 && m > 1) break; if (v < Math.pow(10, e0) || v > Math.pow(10, e1)) continue;
      s += '<line x1="' + (L - (m === 1 ? 5 : 3)) + '" x2="' + L + '" y1="' + py(v).toFixed(1) + '" y2="' + py(v).toFixed(1) + '" stroke="' + INK + '"/>' + T(L - 8, py(v) + 4, m === 1 ? decade(e) : m + '\u00a0×\u00a0' + decade(e), ' text-anchor="end"', 11); }
    ds.forEach((q, i) => { s += '<line x1="' + pxi(i).toFixed(1) + '" x2="' + pxi(i).toFixed(1) + '" y1="' + (H - B) + '" y2="' + (H - B + 5) + '" stroke="' + INK + '"/>' + T(pxi(i), H - B + 19, dilLabel(q.dilution), ' text-anchor="middle"', 11); });
    s += '<line x1="' + L + '" x2="' + (W - Rm) + '" y1="' + py(cfuEst(x.pr)).toFixed(1) + '" y2="' + py(cfuEst(x.pr)).toFixed(1) + '" stroke="' + INK + '" stroke-width="2" data-line="estimate"/>';
    s += pts.map(p => { const cx = pxi(p.i) + (p.k > 1 ? (p.j - (p.k - 1) / 2) * sp : 0); return '<circle cx="' + cx.toFixed(1) + '" cy="' + py(p.y).toFixed(1) + '" r="5" ' + (p.used ? 'fill="' + BLUE + '" fill-opacity="0.8" stroke="#fff"' : 'fill="#fff" stroke="' + BLUE + '" stroke-width="2"') + '/>'; }).join('');
    s += T((L + W - Rm) / 2, H - 8, tr('Dilution'), ' text-anchor="middle"') + '<text transform="translate(16 ' + ((Tp + H - B) / 2).toFixed(1) + ') rotate(-90)" text-anchor="middle" font-size="13" fill="' + INK + '">' + esc(tr('CFU per {u}', { u: per(x.g.unit) })) + '</text>';
    return '<svg viewBox="0 0 ' + W + ' ' + H + '" font-family="Lexend,sans-serif" role="img" aria-label="' + esc(tr('Colony-forming units per mL given by each plate, at each dilution, with the estimate and its interval')) + '">' + s + '</svg>';
  }
  const cfuCap = (x, tr) => { const k = cfuPlates(x).length, left = x.n - k;
    return tr('CFU per {u} given by each plate (n = {k} plates at {d} dilutions). Filled dots: dilutions used; open dots: dilutions not used. Line and band: the estimate and its {l}.', { u: per(x.g.unit), k, d: (x.g.dilutions || []).length, l: lvl(x.pr, tr) }) + (left > 0 ? ' ' + tr('Plates with no colonies or marked TNTC are not drawn.') : ''); };
  /* cell counts: the cells counted in each large square, with their mean */
  const sqOk = x => x.pr && x.pr.ok === true && x.pr.concentration && Array.isArray(x.g.squareCounts) && x.g.squareCounts.length >= 1 && x.g.squareCounts.every(fin) && fin(x.pr.concentration.meanPerSquare);
  function cellSvg(x, tr) {
    const W = 480, H = 300, L = 66, Rm = 16, Tp = 12, B = 54, v = x.g.squareCounts, top = Math.max(...v, x.pr.concentration.meanPerSquare) * 1.1 || 1, tk = ticks(0, top), yb = Math.max(top, tk[tk.length - 1] || 0), py = t => Tp + (H - Tp - B) * (1 - t / yb), cx = (L + W - Rm) / 2, seen = {};
    let s = '<line x1="' + L + '" x2="' + L + '" y1="' + Tp + '" y2="' + (H - B) + '" stroke="' + INK + '"/><line x1="' + L + '" x2="' + (W - Rm) + '" y1="' + (H - B) + '" y2="' + (H - B) + '" stroke="' + INK + '"/>';
    for (const t of tk) s += '<line x1="' + (L - 5) + '" x2="' + L + '" y1="' + py(t).toFixed(1) + '" y2="' + py(t).toFixed(1) + '" stroke="' + INK + '"/>' + T(L - 8, py(t) + 4, grp(String(t)), ' text-anchor="end"');
    s += '<line x1="' + (cx - 60) + '" x2="' + (cx + 60) + '" y1="' + py(x.pr.concentration.meanPerSquare).toFixed(1) + '" y2="' + py(x.pr.concentration.meanPerSquare).toFixed(1) + '" stroke="' + INK + '" stroke-width="2" data-line="mean"/>';
    s += v.map(c => { const j = seen[c] = (seen[c] || 0) + 1; return '<circle cx="' + (cx + (j === 1 ? 0 : (j % 2 ? -1 : 1) * Math.floor(j / 2) * 12)).toFixed(1) + '" cy="' + py(c).toFixed(1) + '" r="5" fill="' + BLUE + '" fill-opacity="0.8" stroke="#fff"/>'; }).join('');
    s += T(cx, H - B + 19, tr('Large squares'), ' text-anchor="middle"') + '<text transform="translate(16 ' + ((Tp + H - B) / 2).toFixed(1) + ') rotate(-90)" text-anchor="middle" font-size="13" fill="' + INK + '">' + esc(tr('Cells per large square')) + '</text>';
    return '<svg viewBox="0 0 ' + W + ' ' + H + '" font-family="Lexend,sans-serif" role="img" aria-label="' + esc(tr('Cells counted in each large square, with their mean')) + '">' + s + '</svg>';
  }
  const cellCap = (x, tr) => tr('Cells counted in each of {n} large squares (dots) and their mean (line).', { n: x.g.squareCounts.length });
  /* the figure of a test, or null where it has none */
  const figOf = x => (x.T === 'od_calibration' ? (odOk(x) ? { svg: odSvg, cap: capOf } : false) : x.T === 'cfu_count' && x.pr.method !== 'all_zero' ? (cfuOk(x) ? { svg: cfuSvg, cap: cfuCap } : false) : x.T === 'cell_counts' && x.pr.concentration ? (sqOk(x) ? { svg: cellSvg, cap: cellCap } : false) : null);
  const capOf = (x, tr) => {
    const un = (x.pr.unknowns || []).filter(q => !OUT(q.flags) && !NEG(q.flags)).length;
    return tr('Readings of {k} standards against concentration{log}. Dots: standards; line: the fitted line.', { k: x.pr.n, log: x.pr.scale === 'log' ? ' ' + tr('(log scale)') : '' }) + (un ? ' ' + tr('Open circles: {m} samples read back from the line.', { m: un }) : '');
  };
  function figure(x, kit) {
    const { el, tr } = kit, f = figOf(x);
    if (f === null) return el('p', { class: 'later-note', text: tr('No figure for this result.') });
    if (!f) return el('p', { class: 'later-note', text: tr('The figure could not be drawn.') });
    return el('figure', { class: 'rfig' }, el('div', { class: 'svgbox', svg: f.svg(x, tr) }), el('figcaption', {}, el('b', { text: tr('Figure 1.') + ' ' }), f.cap(x, tr)), kit.editLink());
  }

  /* ---------------- the Result page ---------------- */
  function view(p, kit) {
    const { el, tr } = kit, x = read(p, kit), t = tableOf(x, tr), ck = cautions(x, tr), more = x.T === 'od_calibration' && (x.pr.unknowns || []).length > MOST_ROWS ? [tr('The first {m} of {k} samples are shown; all are in All the details.', { m: MOST_ROWS, k: x.pr.unknowns.length })] : [];
    return { words: wordsOf(x, tr), table: el('div', {}, tableEl(el, t), ...checkList(el, tr, ck.concat(more))), figure: figure(x, kit) };
  }
  const HOW = {
    cfu_count: 'Colonies over the plated amount: the total of the colonies counted divided by the total of the amount of sample on the plates used (the ISO 7218 formula applied to the dilutions with a plate in range; FDA Bacteriological Analytical Manual chapter 3); a dilution is used when any of its plates lies in the countable range, and every counted plate of a used dilution is used; exact Poisson limits',
    mpn: 'The maximum likelihood estimate for tubes at several dilutions (Blodgett, FDA Bacteriological Analytical Manual appendix 2) with a Wald interval on the log scale (Jarvis et al. 2010); the published tables use another interval method, so their limits differ',
    cell_counts: 'Mean count of the large squares of a counting chamber times the dilution factor times 10⁴ gives cells per mL; viability is live over live plus dead with a Wilson interval; the doubling time is (t2 − t1) ln 2 / ln(N2 / N1) (Freshney, Culture of Animal Cells)',
    od_calibration: 'A line through the standards by least squares; each sample is read back from the mean of its readings with the inverse prediction interval (Draper and Smith 1998), inside the range of the standards only; a blank subtracted from every reading would change only the intercept, so none is subtracted' };
  function details(p, kit) {
    const { el, tr, trn, kv } = kit, x = read(p, kit), pr = x.pr, g = x.g, id = x.T, ck = cautions(x, tr), data = [];
    const rows = [[tr('Method'), tr(HOW[id])], [tr('Rows from'), g.typed ? tr('typed here') : tr('the datasheet')]];
    if (id === 'cfu_count') {
      rows.push([tr('Result per'), tr(per(g.unit) === 'g' ? 'g of the sample' : 'mL of the sample')], [tr('Countable range'), (g.range || []).join(' ' + tr('to') + ' ')]);
      if (g.plated) rows.push([tr('Amount plated on each plate'), sig(g.plated, 4) + ' mL']);
      data.push(el('h3', { text: tr('Plates at each dilution') }), tableEl(el, { head: [tr('Dilution'), tr('Plates (n)'), tr('Colony counts')], rows: (g.dilutions || []).map(q => [sig(q.dilution, 3), String(q.counts.length), q.counts.join(', ')]) }));
    } else if (id === 'mpn') {
      rows.push([tr('Result per'), tr(per(g.unit) === 'g' ? 'g of the sample' : 'mL of the sample')]);
      if (Array.isArray(pr.warnings)) rows.push([tr('Rarity index'), sig(pr.rarityIndex, 3)]);
      data.push(el('h3', { text: tr('Tubes at each dilution') }), tableEl(el, { head: [tr('Sample in each tube ({u})', { u: per(g.unit) }), tr('Tubes (n)'), tr('Positive')], rows: (g.levels || []).map(q => [sig(q.volume, 3), String(q.tubes), String(q.positive)]) }));
    } else if (id === 'cell_counts') {
      if (pr.doublingTime) rows.push([tr('Time unit'), tUnit(x, tr)]);
    } else {
      rows.push([tr('Line'), pr.scale === 'log' ? tr('against the log of the concentration') : tr('against the concentration')]);
      if (x.pts.length) data.push(el('h3', { text: tr('Standards') }), tableEl(el, { head: [tr('Concentration'), tr('Reading')], rows: x.pts.map(q => [sig(q.x, 4), sig(q.y, 4)]) }));
      if ((pr.unknowns || []).length > MOST_ROWS) data.push(el('h3', { text: tr('Samples') }), tableEl(el, { head: [tr('Sample'), tr('Readings (n)'), tr('Mean reading'), tr('Concentration'), lvl(pr, tr)], rows: pr.unknowns.map(q => [cut(String(q.name), 30), String(q.m), sig(q.meanResponse, 3), OUT(q.flags) || NEG(q.flags) ? tr('outside the standards') : sig(q.estimate, 3), OUT(q.flags) || NEG(q.flags) ? '' : ciTxt(q.interval, tr)]) }));
    }
    return { died: false, unit: { cfu_count: tr('Plate'), mpn: tr('Tube'), cell_counts: tr('Sample'), od_calibration: tr('Well') }[id], data, test: [el('h3', { text: tr('Method') }), kv(rows), el('h3', { text: tr('Estimate') }), kv(estRows(x, tr))].concat(ck.length ? [el('h3', { text: tr('Checks') }), el('ul', { class: 'chk' }, ck.map(t => el('li', { text: t })))] : []),
      analysed: id === 'cfu_count' ? trn(x.n, '1 plate', '{n} plates') : id === 'mpn' ? trn(x.n, '1 tube', '{n} tubes') : id === 'cell_counts' ? tr('One sample') : trn(x.n, '1 standard', '{n} standards'),
      entered: fin(x.unit.rows) ? trn(x.unit.rows + x.left, '1 row', '{n} rows') : undefined };
  }

  /* ---------------- the report ---------------- */
  function ofReport(c, kit) { const m = c.measures[0], r = kit.R(c, m); return Object.assign(facts(r.primary.result, r.primary.test, r.unit || {}), { mm: m, pts: points(r.input && r.input.groups) }); }
  /* the report keeps a header on the lines the writer breaks (report.css, white-space: pre): break at about 14 letters so the table fits its column */
  const wrapHead = h => String(h).split(' ').reduce((ls, w) => { const l = ls[ls.length - 1]; if (l && (l + ' ' + w).length <= 18) ls[ls.length - 1] = l + ' ' + w; else ls.push(w); return ls; }, []).join('\n');
  const NOUN = { cfu_count: ['plate', 'plates'], mpn: ['tube', 'tubes'], cell_counts: ['square', 'squares'], od_calibration: ['standard', 'standards'] };
  const reportDoc = {
    unitWords(c, kit) { const n = NOUN[c.test]; return n ? { one: kit.tr(n[0]), many: kit.tr(n[1]) } : {}; },
    methodSentence(c, kit, version) {
      const tr = kit.tr, v = { t: version }, id = c.test;
      const s = { cfu_count: [tr('Colony-forming units were estimated from plate counts of a dilution series, in Tally {t}.', v), tr('Colony-forming units were estimated from plate counts of a dilution series, in Tally.')],
        mpn: [tr('The most probable number of organisms was estimated from tubes at several dilutions, in Tally {t}.', v), tr('The most probable number of organisms was estimated from tubes at several dilutions, in Tally.')],
        cell_counts: [tr('Cells were counted in a counting chamber and the results worked out in Tally {t}.', v), tr('Cells were counted in a counting chamber and the results worked out in Tally.')],
        od_calibration: [tr('Samples were read back from a line through standards, in Tally {t}.', v), tr('Samples were read back from a line through standards, in Tally.')] }[id] || ['', ''];
      return version ? s[0] : s[1];
    },
    results(c, kit) {
      const { tr } = kit, x = ofReport(c, kit), t = tableOf(x, tr);
      const notes = cautions(x, tr);   /* the sentences are the Result page's own; each caution is a short paragraph of its own, not part of them */
      return { tables: [{ title: titleOf(x, tr), columns: t.head.map(wrapHead), rows: t.rows }], paragraphs: [kit.bound(wordsOf(x, tr).join(' '))].concat(notes, [tr('How the test was chosen, the checks and the methods are in the supplementary information.')]), screenOnly: [notes.length + 1] };
    },
    unitSentence(c, kit) {
      const tr = kit.tr, id = c.test;
      return id === 'cfu_count' ? tr('Every plate belonged to one sample; the plates of one dilution are replicates of that sample, not independent samples.')
        : id === 'mpn' ? tr('Every tube belonged to one sample; the tubes are taken as independent of each other.')
        : id === 'cell_counts' ? tr('Every count belonged to one sample; the squares counted are replicate counts of that sample.')
        : tr('The standards were one series; the wells of one sample are replicates of that sample, not independent samples.');
    },
    question(c, kit) { const tr = kit.tr; return { cfu_count: tr('How many colony-forming units the sample holds'), mpn: tr('How many organisms the sample holds, from tubes at several dilutions'), cell_counts: tr('How many cells the sample holds, how many are alive and how fast they double'), od_calibration: tr('What concentration the unknown samples have, read from a line through standards') }[c.test] || ''; },
    groupsUnit(c, kit) {
      const x = ofReport(c, kit), tr = kit.tr, k = x.n;
      return x.T === 'cfu_count' ? tr('{p} of one sample at {d}; the {pl} of one dilution are replicates of that sample', { p: cnt(k, '1 plate', '{n} plates', tr), d: cnt((x.g.dilutions || []).length, '1 dilution', '{n} dilutions', tr), pl: k === 1 ? tr('plate') : tr('plates') })
        : x.T === 'mpn' ? tr('{p} of one sample at {d}; the tubes are taken as independent', { p: cnt(k, '1 tube', '{n} tubes', tr), d: cnt((x.g.levels || []).length, '1 dilution', '{n} dilutions', tr) })
        : x.T === 'cell_counts' ? tr('One sample; {k}, or typed numbers', { k: cnt(x.g.squares || 0, '1 large square counted', '{n} large squares counted', tr) }) : tr('{k} and {m}; the wells of one sample are replicates of that sample', { k: cnt(k, '1 standard', '{n} standards', tr), m: cnt((x.g.unknowns || []).length, '1 sample', '{n} samples', tr) });
    },
    methodsFirst(c, kit) {
      const x = ofReport(c, kit), tr = kit.tr;
      return kit.rich('{t}', { t: x.T === 'cfu_count' ? cnt(x.n, '1 plate was counted.', '{n} plates were counted.', tr) : x.T === 'mpn' ? cnt(x.n, '1 tube was scored.', '{n} tubes were scored.', tr) : x.T === 'cell_counts' ? (x.pr.concentration ? cnt(x.g.squares || 0, '1 large square was counted.', '{n} large squares were counted.', tr) : x.pr.viability ? tr('Live and dead cells were counted.') : tr('Cells were counted at two times.')) : cnt(x.n, '1 standard was read.', '{n} standards were read.', tr) });
    },
    usedSentence(c, kit) { const x = ofReport(c, kit); return x.left ? (x.rows === 1 ? kit.tr('1 row with all the values chosen was used.') : kit.tr('{n} rows with all the values chosen were used.', { n: x.rows })) : kit.tr('Every row with all the values chosen was used.'); },
    missingLine(c, kit) { const x = ofReport(c, kit); return x.left ? (x.left === 1 ? kit.tr('1 row was left out because a value was missing; nothing was filled in or estimated.') : kit.tr('{k} rows were left out because a value was missing; nothing was filled in or estimated.', { k: x.left })) : kit.tr('None: every row had all the values chosen, and all were used.'); },
    figure(c, kit) { const x = ofReport(c, kit); return { label: kit.tr('Figure 1.'), caption: figOf(x) ? figOf(x).cap(x, kit.tr) : kit.tr('No figure: this test gives a table.') }; },
    methodName(c, { tr }) { return nameOf(c.test, tr); },
    testRow(c, kit) { return kit.tr(HOW[ofReport(c, kit).T]); },
    checkRows(c, kit) {
      const { tr, row } = kit, x = ofReport(c, kit);
      return [row(tr('Independence'), x.T === 'mpn' ? tr('The tubes are taken as independent; the organisms are assumed spread at random through the sample') : tr('Replicates of one sample, not independent samples; all the rows are one sample'))].concat(cautions(x, tr).map(t => row(tr('Caution'), t)));
    },
    effectRows(c, kit) { return estRows(ofReport(c, kit), kit.tr).map(r => kit.row(r[0], r[1])); },
    draw(inp, pageW, kit) {
      const { tr } = kit, m = inp.plan.measures[0], r = m && inp.results[m.key], pr = r && r.primary && r.primary.result;
      if (!pr || !pr.ok) return { ok: false, none: true, reason: tr('no figure is drawn for this test') };
      const x = Object.assign(facts(pr, r.primary.test, r.unit || {}), { pts: points(r.input && r.input.groups) }), f = figOf(x);
      if (!f) return { ok: false, none: f === null, reason: tr('no figure is drawn for this test') };
      const svg = f.svg(x, tr), vb = /viewBox="0 0 (\d+) (\d+)"/.exec(svg), w = Math.min(pageW, 110), h = Math.round(w * vb[2] / vb[1] * 10) / 10;
      return { ok: true, svg: svg.replace('<svg viewBox', '<svg width="' + w + 'mm" height="' + h + 'mm" viewBox'), page: { w, h } };
    },
  };

  R.register({ id: 'labcounts', tests: TESTS, names: NAMES, fits, runs, view, details, input, perUnit, plans, named, planWords, planCompares, planCount, plannedAs, asks, gather, screen, reportDoc, listOnly: true, unitOfPlan: true });
})(typeof window !== 'undefined' ? window : globalThis);
