// Four assay tests, each picked from the list (listOnly; job stats-g11-s2, 11 Dec 2026; rows 11.2, 11.3, 11.7 and 11.8 of docs/STATS-LIST.md):
//   plate_quality     Z', robust Z', signal to background, signal window, drift and edge effect of one assay plate (engine door plate_quality)
//   b_score           the B-score of every well of one or more plates: median polish of the rows and columns, then the residual over its MAD (engine door b_score)
//   qpcr_efficiency   the amplification efficiency of a qPCR assay from a dilution series, with its interval (engine door qpcr_efficiency)
//   qpcr_normalise    relative quantification of a gene against reference genes and a calibrator group, fold change on the log2 scale (engine door qpcr_normalise)
// The hand-over (handover.js g11bPlate, g11bEff, g11bNorm) reads named columns or text typed in a box: every choice (plate size, which wells are controls, the B-score scale, the form of the amount,
// the genes, the calibrator, the efficiencies) is the user's, chosen or typed on the "You chose" page and never defaulted or read from a well's position or from the data; a row with a missing
// value leaves out and is counted; the wells of one dilution or one sample are replicates, never independent units. Numbers come only from the engine; the figures (plate map, standard curve,
// strip of samples by group) are drawn here, the same drawing on the Result page and in the Report. Decisions: docs/jobs/g11-s2/DECISIONS.md. MIT License, Copyright (c) 2026 Daniel Brady.
(function (root) {
  'use strict';
  const R = root.TallyResultFamilies || (typeof module === 'object' && module.exports && typeof require === 'function' ? require('./registry.js') : null);
  if (!R) return;
  const V = { input: { kind: 'variables' }, extra: [], report: true };
  const IDS = ['plate_quality', 'b_score', 'qpcr_efficiency', 'qpcr_normalise'];
  const TESTS = Object.fromEntries(IDS.map(id => [id, V]));
  const NAMES = { plate_quality: 'Plate quality (Z′)', b_score: 'B-score of plate wells', qpcr_efficiency: 'qPCR amplification efficiency', qpcr_normalise: 'qPCR relative quantification' };
  const MISSING = /^(na|n\/a|#n\/a|nan|-|\.)$/i, TYPED_MOST = 5000, MOST_ROWS = 50, MOST_TABLE = 400;
  const fin = v => typeof v === 'number' && Number.isFinite(v);
  const rec = v => v !== null && typeof v === 'object' && !Array.isArray(v);
  const bare = s => String(s == null ? '' : s).replace(/\s*\([^)]*\)\s*$/, '').trim();
  const unitIn = s => { const m = /\(([^)]*)\)\s*$/.exec(String(s == null ? '' : s)); return m ? m[1].trim() : ''; };
  const cut = (s, n) => { s = String(s); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
  /* one number formatter for the four tests, everywhere: thousands apart by commas, as the Report writer does ("2,829"); an exponent form is left as it is */
  const grp = t => String(t).replace(/^(-?)(\d{4,})(?=\.|$)/, (m, sg, d) => sg + d.replace(/\B(?=(\d{3})+$)/g, ','));
  const sig = (v, k = 3) => { if (!fin(v)) return ''; if (v === 0) return '0'; const bg = R.big(v, k - 1); if (bg) return bg; const a = Math.abs(v); return (a >= 1e-4 && a < 1e15 ? grp(String(Number(v.toPrecision(k)))) : v.toPrecision(k)).replace(/-/g, '−'); };
  const whole = v => grp(String(v));
  const hasCi = c => Array.isArray(c) && c.length === 2 && c.every(fin);
  const ciTxt = (c, tr, k = 3) => (hasCi(c) ? sig(c[0], k) + ' ' + tr('to') + ' ' + sig(c[1], k) : '');
  const nameOf = (id, tr) => (NAMES[id] ? tr(NAMES[id]) : '');
  const cnt = (n, one, many, tr) => (n === 1 ? tr(one, { n }) : tr(many, { n }));
  const lvlOf = (l, tr) => (fin(l) ? tr('{l}% CI', { l: String(Number((l * 100).toPrecision(3))) }) : tr('95% CI'));
  const pCell = p => (fin(p) ? R.P.cell(p) : '');
  const rowName = r => (r <= 26 ? String.fromCharCode(64 + r) : 'A' + String.fromCharCode(64 + r - 26));
  const nb = (a, b) => a + ' ' + b;

  /* the engine's refusals, under codes the adapter words (engine-adapter.js); a code not here gets its test's general one */
  const REASONS = {
    plate_quality: { controls_do_not_differ: 'pl_controls_same' },
    b_score: { no_spread: 'bs_no_spread', too_large: 'g11_too_large', too_many_wells: 'g11_too_large', plate_too_large: 'g11_too_large' },
    qpcr_efficiency: { slope_not_negative: 'qe_slope_not_negative', quantity_constant: 'qe_quantity_constant', fewer_than_3_points: 'qe_dilutions_few' },
    qpcr_normalise: { sample_without_gene: 'qn_sample_gene_missing', sample_in_two_groups: 'qn_sample_two_groups', control_not_a_group: 'qn_control_not_present', gene_not_in_wells: 'qn_gene_not_present' },
  };
  const GENERAL = { plate_quality: 'pl_layout', b_score: 'bs_layout', qpcr_efficiency: 'qe_layout', qpcr_normalise: 'qn_layout' };

  /* ---------------- the engine ---------------- */
  async function runs(A, id, input, options, unit, call) {
    const primary = Object.assign(await call(A, id, input, options || {}), { test: id }), q = primary.result;
    if (q && q.ok === false) primary.result = Object.assign({}, q, { reason: REASONS[id][q.reason] || GENERAL[id], engineReason: q.reason });
    return { primary, robustness: [], power: null, means: [] };
  }
  function fits(id, input) {
    if (!rec(input)) return 'test_not_in_adapter';
    if (id === 'qpcr_efficiency') return Array.isArray(input.cq) ? null : 'test_not_in_adapter';
    return Array.isArray(input.wells) ? null : 'test_not_in_adapter';
  }
  /* what the result keeps of the input: nothing (the figures are drawn from the hand-over's own record of the wells) */
  const input = () => ({ groups: [{ name: '', values: [] }], missing: [{ name: '', count: 0 }] });
  const perUnit = () => 1;
  const plans = c => (c.factors === 'one' || !c.factors) && !c.summary && !c.slope && !c.start && !c.sexWithin && !c.log && !c.reps && !c.period && !c.mixed && !c.family;
  const named = (id, c) => [String((c && c.name) || '')];
  const planWords = (id, o, tr) => ({ plate_quality: tr('How well the controls of one assay plate are separated (Z′), with drift across the plate and the edge effect'),
    b_score: tr('The B-score of each well of a plate: row and column effects removed by median polish'),
    qpcr_efficiency: tr('The amplification efficiency of a qPCR assay, from a dilution series, with an interval'),
    qpcr_normalise: tr('The fold change of a gene between groups, normalised to reference genes and a calibrator group, with an interval') }[id] || '');
  const planCompares = () => ({ control: '', pairs: 1 });
  const planCount = (id, o, tr) => ({ level: id === 'qpcr_normalise' ? tr('95% interval, one test for each group against the calibrator') : tr('No test: an estimate with its interval'), comparisons: id === 'qpcr_normalise' ? tr('Each group against the calibrator') : tr('One estimate') });
  const ASKS = ['g11_no_rows', 'g11_both', 'g9_column_gone', 'g9_roles_repeat',
    'pl_rows_missing', 'pl_well_column_missing', 'pl_value_column_missing', 'pl_role_column_missing', 'pl_size_missing', 'pl_control_labels_missing', 'pl_sample_label_missing', 'pl_rest_missing', 'pl_role_unknown', 'pl_controls_few', 'bs_scale_missing', 'bs_controls_missing',
    'qe_scale_missing', 'qe_qty_column_missing', 'qe_cq_column_missing', 'qe_rows_missing',
    'qn_target_missing', 'qn_refs_missing', 'qn_control_missing', 'qn_eff_missing', 'qn_columns_missing', 'qn_rows_missing', 'qn_eff_rows_missing', 'qn_eff_missing_gene'];
  const asks = code => ASKS.includes(code);
  const plannedAs = (an, pr) => !!pr && pr.ok === true && !!an && pr.analysis === an.id;

  /* ---------------- the picks ---------------- */
  const choiceOf = a => (a && a.flow && a.flow.choice) || {};
  const nameOne = v => (typeof v === 'string' && v.trim() && v.length <= 200 ? v : '');
  const textOne = v => (typeof v === 'string' && v.trim() && v.length <= TYPED_MOST ? v : '');
  const WORDS = { plSize: ['6', '12', '24', '48', '96', '384', '1536'], plRest: ['sample', 'none'], plNoControls: ['yes'], bsScale: ['mad', 'mad_normal'], qeScale: ['amount', 'log10'], qnEff: ['assumed', 'typed'] };
  const NAMEP = ['plWell', 'plValue', 'plRole', 'plPlate', 'plPosLabel', 'plNegLabel', 'plSampleLabel', 'plBlankLabel', 'qeQty', 'qeCq', 'qnSample', 'qnGroup', 'qnGene', 'qnCq', 'qnTarget', 'qnRef1', 'qnRef2', 'qnRef3', 'qnControl'];
  const TEXTP = ['plGrid', 'plPosWells', 'plNegWells', 'plBlankWells', 'qeTyped', 'qnTyped', 'qnEffTyped'], PICKS = NAMEP.concat(TEXTP, Object.keys(WORDS));
  function picked(c) {
    const P = {};
    for (const k of NAMEP) P[k] = nameOne(c[k]);
    for (const k of TEXTP) P[k] = textOne(c[k]);
    for (const k of Object.keys(WORDS)) P[k] = WORDS[k].includes(c[k]) ? c[k] : '';
    return P;
  }
  /* the picks as the hand-over takes them: only a pick that is made is sent (a blank one is absent, never a text standing for none) */
  const chosenOf = (id, P) => { const o = { id, factors: 'one', k: 0 }; for (const k of PICKS) { const v = P[k]; if (v !== '' && v !== null && v !== undefined) o[k] = v; } return o; };

  /* ---------------- the datasheet ---------------- */
  const spaced = s => String(s).normalize('NFC').trim().replace(/\s+/g, ' ');
  function gather({ t, labels, picks, a, test }, { tr, PL }) {
    const id = test, cols = t.cols.map(c => ({ name: c.name, cells: c.cells.slice(0, t.rows) })), c = Object.assign({}, picks || {}, choiceOf(a)), P = picked(c), s = PL().subj(a);
    const nm = j => String(t.cols[j].name == null ? '' : t.cols[j].name).trim();
    const columns = t.cols.map((_, j) => j).filter(j => nm(j)).map(j => ({ name: nm(j) }));
    const at = name => (name ? t.cols.findIndex((q, j) => nm(j) === name) : -1);
    const distinct = (j, most) => { const seen = new Set(), out = []; if (j < 0) return out; for (let r = 0; r < t.rows && out.length < most; r++) { const x = spaced(t.cols[j].cells[r] == null ? '' : t.cols[j].cells[r]); if (x && x.length <= 200 && !MISSING.test(x) && !seen.has(x)) { seen.add(x); out.push(x); } } return out; };
    const lv = { roles: [], genes: [], groups: [] };
    if (id === 'plate_quality' || id === 'b_score') lv.roles = distinct(at(P.plRole), 30);
    if (id === 'qpcr_normalise') {
      if (P.qnGene || P.qnGroup) { lv.genes = distinct(at(P.qnGene), 100); lv.groups = distinct(at(P.qnGroup), 100); }
      else if (P.qnTyped) { const g = new Set(), q = new Set(); for (const l of P.qnTyped.split(/\r?\n/).slice(0, 200)) { const it = l.split(/[\t;,]/).map(spaced); if (it.length === 4) { if (it[2]) g.add(it[2]); if (it[1]) q.add(it[1]); } } lv.genes = [...g].slice(0, 100); lv.groups = [...q].slice(0, 100); }
    }
    return { sheet: { cols, labels }, rows: [], order: [], measure: tr('Reading'), unit: '', unitShort: '', groupCol: '', measureCol: '', decimals: 2, others: [], holder: '', test: id, columns, picks: P, levels: lv, one: s.one, many: s.many, unitCol: '' };
  }

  /* ---------------- the "You chose" page ---------------- */
  const rowId = (key, t) => { let h = 5381; for (const ch of key + '|' + t) h = ((h * 33) ^ ch.charCodeAt(0)) >>> 0; return 'as-chk-' + h.toString(36); };
  const sel = (el, label, field, value, opts, describe, save, blank) => el('p', {}, el('label', { class: 'doeo' }, el('span', { text: label }), ' ',
    el('select', { 'aria-label': label, 'data-field': field, 'aria-invalid': describe ? 'true' : null, 'aria-describedby': describe, onchange: e => save({ [field]: e.currentTarget.value || null }) },
      [el('option', { value: '', text: blank })].concat(opts.map(([v, t]) => el('option', { value: v, text: t, selected: v === value ? true : null }))))));
  const txtBox = (el, label, field, value, describe, save, eg, rows) => el('p', {}, el('label', { class: 'doeo' }, el('span', { text: label }), el('br'),
    el('textarea', { rows: String(rows || 5), cols: '40', placeholder: eg || null, maxlength: String(TYPED_MOST), 'data-field': field, 'aria-label': label, text: value, 'aria-invalid': describe ? 'true' : null, 'aria-describedby': describe,
      onchange: e => { const v = e.currentTarget.value; save({ [field]: v.trim() ? v.slice(0, TYPED_MOST) : null }); } })));
  /* the hand-over's verdict on the picks as they stand: the same rows the run reads, so the page and the run never differ */
  function verdict(d, id, W) {
    const H = W.TallyHandover; let b = null;
    try { b = H.build({ cols: d.sheet.cols, labels: d.sheet.labels, chosen: chosenOf(id, d.picks), options: {} }); } catch (e) { b = null; }
    return b;
  }
  function plateForm(kit, d, id, save) {
    const { tr, el } = kit, P = d.picks, names = d.columns.map(q => q.name), lv = d.levels, quality = id === 'plate_quality', tk = ['plWell', 'plValue', 'plRole', 'plPlate'].map(k => P[k]).filter(Boolean);
    const col = (label, field, blank) => sel(el, label, field, P[field], names.filter(n => !tk.includes(n) || n === P[field]).map(n => [n, n]), null, save, blank || tr('Choose a column'));
    const word = (label, field) => sel(el, label, field, P[field], lv.roles.map(w => [w, w]), null, save, tr('None'));
    return el('div', { 'data-design': 'plate' },
      quality ? null : sel(el, tr('Scale of the B-score'), 'bsScale', P.bsScale, [['mad', tr('Residual over the median absolute deviation (MAD)')], ['mad_normal', tr('Residual over 1.4826 times the MAD')]], null, save, tr('Choose')),
      col(tr('Well column (names such as A1 or H12)'), 'plWell'), col(tr('Value column'), 'plValue'),
      quality ? null : col(tr('Plate column (one plate if none)'), 'plPlate', tr('No column')),
      col(quality ? tr('Role column (which wells are controls and samples)') : tr('Role column (which wells are controls to leave out)'), 'plRole', quality ? tr('Choose a column') : tr('No column')),
      word(tr('Word for positive controls'), 'plPosLabel'), word(tr('Word for negative controls'), 'plNegLabel'), word(tr('Word for samples'), 'plSampleLabel'), word(tr('Word for blank wells'), 'plBlankLabel'),
      quality ? sel(el, tr('Plate size (wells)'), 'plSize', P.plSize, WORDS.plSize.map(v => [v, v]), null, save, tr('Choose')) : sel(el, tr('Control wells'), 'plNoControls', P.plNoControls, [['yes', tr('The plates have no control or blank wells')]], null, save, tr('Choose')),
      txtBox(el, tr('Or type the plate as a grid, one line for each row of the plate (tabs between items, NA for an empty well)'), 'plGrid', P.plGrid, null, save, tr('For example:') + '\n120\t118\t4\t5\n122\t119\t6\t5', 6),
      txtBox(el, tr('Positive control wells of the grid (such as A1:H1)'), 'plPosWells', P.plPosWells, null, save, 'A1:H1', 2), txtBox(el, tr('Negative control wells of the grid'), 'plNegWells', P.plNegWells, null, save, 'A12:H12', 2),
      txtBox(el, tr('Blank wells of the grid'), 'plBlankWells', P.plBlankWells, null, save, null, 2),
      sel(el, tr('Every other well of the grid'), 'plRest', P.plRest, quality ? [['sample', tr('is a sample')], ['none', tr('is not used')]] : [['sample', tr('is a sample')]], null, save, tr('Choose')));
  }
  function screen(d, an, kit) {
    const { tr, trn, el, root: W } = kit, id = (an && an.id) || d.test, P = d.picks, dash = '–', b = verdict(d, id, W), ok = !!b && b.ok === true, u = ok ? b.unit : null, g = u ? u.design : {};
    const names = d.columns.map(q => q.name), lv = d.levels;
    let more, heads, cells;
    const taken = ks => ks.map(k => P[k]).filter(Boolean);
    const src = (ks, typedKeys) => (typedKeys.some(k => P[k]) ? tr('Typed rows') : taken(ks).join(', ') || dash);
    if (id === 'plate_quality' || id === 'b_score') {
      more = save => plateForm(kit, d, id, save);
      if (id === 'plate_quality') { heads = [tr('Rows from'), tr('Plate'), tr('Positive controls'), tr('Negative controls'), tr('Samples')]; cells = [P.plGrid ? tr('Typed grid') : src(['plWell', 'plValue', 'plRole'], []), u ? nb(g.layout[0], tr('by')) + ' ' + g.layout[1] : dash, u ? String(g.positive) : dash, u ? String(g.negative) : dash, u ? String(g.sample) : dash]; }
      else { heads = [tr('Rows from'), tr('Scale'), tr('Plates'), tr('Wells scored')]; cells = [P.plGrid ? tr('Typed grid') : src(['plWell', 'plValue', 'plPlate', 'plRole'], []), P.bsScale === 'mad' ? tr('MAD') : P.bsScale === 'mad_normal' ? tr('1.4826 × MAD') : dash, u ? String(g.plates.length) : dash, u ? whole(u.n) : dash]; }
    } else if (id === 'qpcr_efficiency') {
      more = save => { const tk = taken(['qeQty', 'qeCq']), opts = k => names.filter(n => !tk.includes(n) || n === P[k]).map(n => [n, n]); return el('div', { 'data-design': 'qpcr' },
        sel(el, tr('The first column holds'), 'qeScale', P.qeScale, [['amount', tr('The amount of template (1, 0.1, 0.01 and so on)')], ['log10', tr('The log10 of the amount')]], null, save, tr('Choose')),
        sel(el, tr('Amount column'), 'qeQty', P.qeQty, opts('qeQty'), null, save, tr('Choose a column')), sel(el, tr('Cq column (Undetermined for a well with no Cq)'), 'qeCq', P.qeCq, opts('qeCq'), null, save, tr('Choose a column')),
        txtBox(el, tr('Or type one line for each well: amount, Cq'), 'qeTyped', P.qeTyped, null, save, tr('For example:') + '\n1, 17.1\n1, 17.3\n0.1, 20.4\n0.1, 20.5\n0.01, 23.8\n0.01, 23.7')); };
      heads = [tr('Rows from'), tr('Amount given as'), tr('Dilutions'), tr('Wells')]; cells = [src(['qeQty', 'qeCq'], ['qeTyped']), P.qeScale === 'log10' ? tr('Log10 of the amount') : P.qeScale === 'amount' ? tr('Amount') : dash, u ? String(u.n) : dash, u ? String(g.wells) : dash];
    } else {
      more = save => { const tk = taken(['qnSample', 'qnGroup', 'qnGene', 'qnCq']), opts = k => names.filter(n => !tk.includes(n) || n === P[k]).map(n => [n, n]), gene = k => sel(el, k[1], k[0], P[k[0]], lv.genes.map(n => [n, n]), null, save, k[2] || tr('Choose a gene')); return el('div', { 'data-design': 'qpcr' },
        sel(el, tr('Sample column (the biological sample)'), 'qnSample', P.qnSample, opts('qnSample'), null, save, tr('Choose a column')), sel(el, tr('Group column'), 'qnGroup', P.qnGroup, opts('qnGroup'), null, save, tr('Choose a column')),
        sel(el, tr('Gene column'), 'qnGene', P.qnGene, opts('qnGene'), null, save, tr('Choose a column')), sel(el, tr('Cq column (Undetermined for a well with no Cq)'), 'qnCq', P.qnCq, opts('qnCq'), null, save, tr('Choose a column')),
        txtBox(el, tr('Or type one line for each well: sample, group, gene, Cq'), 'qnTyped', P.qnTyped, null, save, tr('For example:') + '\nS1, control, GENE, 24.1\nS1, control, REF, 18.2\nS2, treated, GENE, 22.0\nS2, treated, REF, 18.3', 6),
        gene(['qnTarget', tr('Gene to compare')]), gene(['qnRef1', tr('Reference gene')]), gene(['qnRef2', tr('Second reference gene (optional)'), tr('None')]), gene(['qnRef3', tr('Third reference gene (optional)'), tr('None')]),
        sel(el, tr('Group the others are compared with (the calibrator)'), 'qnControl', P.qnControl, lv.groups.map(n => [n, n]), null, save, tr('Choose a group')),
        sel(el, tr('Efficiencies'), 'qnEff', P.qnEff, [['assumed', tr('Taken as 100% for every gene (a doubling each cycle)')], ['typed', tr('Typed here, in per cent, for each gene')]], null, save, tr('Choose')),
        txtBox(el, tr('Efficiencies typed here, one line for each gene: gene, per cent'), 'qnEffTyped', P.qnEffTyped, null, save, tr('For example:') + '\nGENE, 98\nREF, 101', 3)); };
      heads = [tr('Rows from'), tr('Gene compared'), tr('Reference genes'), tr('Calibrator'), tr('Samples')]; cells = [src(['qnSample', 'qnGroup', 'qnGene', 'qnCq'], ['qnTyped']), P.qnTarget || dash, taken(['qnRef1', 'qnRef2', 'qnRef3']).join(', ') || dash, P.qnControl || dash, u ? String(u.n) : dash];
    }
    const checks = [];
    if (b && !b.ok) { const t = W.TallyEngineAdapter ? W.TallyEngineAdapter.stopWords(b, tr, kit.PL().subj({})) : tr('This cannot be run yet.'); checks.push([false, t, rowId('run', t)]); }
    if (ok) {
      const left = u.leftMissing || 0, t = g.typed ? tr('The rows typed here are used; no datasheet column is read') : tr('Every row chosen is read as one well of one run');
      checks.push([true, t, rowId('src', t)]);
      if (left) checks.push([true, tr('Rows left out for a missing value: {k}', { k: left }), rowId('left', 'l')]);
      if (id === 'plate_quality' || id === 'b_score') checks.push([true, trn(id === 'b_score' ? g.plates.length : 1, '1 plate', '{n} plates'), rowId('plates', String(id))]);
      if (id === 'plate_quality' && g.blank) checks.push([true, tr('Blank wells are left out of every statistic: {k}', { k: g.blank }), rowId('blank', 'b')]);
      if (id === 'b_score' && g.excluded) checks.push([true, tr('Control and blank wells left out of the polish: {k}', { k: g.excluded }), rowId('excl', 'e')]);
      if ((id === 'qpcr_efficiency' || id === 'qpcr_normalise') && g.nd) checks.push([true, tr('Wells with no Cq are left out and not counted as 0: {k}', { k: g.nd }), rowId('nd', 'n')]);
      if (id === 'qpcr_efficiency') checks.push([true, trn(u.n, '1 dilution', '{n} dilutions'), rowId('n', String(u.n))]);
      if (id === 'qpcr_normalise') { const t2 = g.eff === 'typed' ? tr('The efficiencies typed here are used') : tr('Every efficiency is taken as 100%, a doubling each cycle'); checks.push([true, t2, rowId('eff', g.eff)]); }
    }
    return { card: nameOf(id, tr), title: nameOf(id, tr), heads, cells, more, ready: ok, checks };
  }

  /* ---------------- the facts of a result ---------------- */
  function facts(pr, T, unit) { const g = (unit && unit.design) || {}; return { pr, T, unit: unit || {}, g, n: unit && fin(unit.n) ? unit.n : 0, rows: unit && fin(unit.rows) ? unit.rows : 0, left: unit && fin(unit.leftMissing) ? unit.leftMissing : 0 }; }
  function read(p, kit) { const Rs = p.result; return facts(Rs.primary.result, Rs.primary.test, (Rs.handover && Rs.handover.unit) || {}); }
  const tableEl = (el, t, many) => el('table', { class: 'rtab cm' }, (many || t.showTitle) && t.title ? el('caption', { text: t.title }) : null, el('thead', {}, el('tr', {}, t.head.map(h => el('th', { text: h })))),
    el('tbody', {}, t.rows.map(r => el('tr', {}, r.map((c, i) => el(i ? 'td' : 'th', { text: c, class: i ? (/ to /.test(c) ? 'nw ci' : 'nw') : null }))))));
  const checkList = (el, tr, ck) => (ck.length ? [el('h3', { class: 'ckh', text: tr('Checks') }), el('ul', { class: 'chk' }, ck.map(t => el('li', { text: t })))] : []);
  const wrap = (w, s, tr) => (s ? tr('{w} ({u})', { w, u: s }) : w);
  const valueUnit = x => unitIn(x.g.valueName);

  /* ---------------- plate quality ---------------- */
  /* the signal to background is oriented here, higher control mean over the lower, so that an inhibition assay (positive mean below the negative) does not read below 1; the engine's own ratio is positive over negative */
  const sbOf = pr => { const a = pr.positive.mean, b = pr.negative.mean, hi = Math.max(a, b), lo = Math.min(a, b); return fin(hi) && fin(lo) && lo > 0 ? hi / lo : null; };
  const band = z => (!fin(z) ? '' : z >= 0.5 ? 'high' : z > 0 ? 'mid' : 'low');
  function plateWords(x, tr) {
    const pr = x.pr, e = pr.edge || {}, out = [], bandTxt = { high: tr('a Z′ of 0.5 or above marks an excellent assay'), mid: tr('a Z′ above 0 and below 0.5 marks a marginal assay'), low: tr('a Z′ of 0 or below means the control signals overlap') }[band(pr.zPrime)];
    const rz = fin(pr.robustZPrime) ? tr('robust Z′ {r}', { r: sig(pr.robustZPrime, 2) }) : tr('no robust Z′, the control medians are equal');
    out.push(tr('Z′ is {z} ({rz}) from {p} positive and {n} negative control wells; in Zhang\'s guide (1999) {b}, which is a guide and not a verdict on the plate.', { z: sig(pr.zPrime, 2), rz, p: pr.counts.positive, n: pr.counts.negative, b: bandTxt }));
    const parts = [sbOf(pr) !== null ? tr('the signal to background ratio (higher control mean over the lower) is {s}', { s: sig(sbOf(pr), 3) }) : tr('the signal to background ratio cannot be worked out because the lower control mean is 0 or below')];
    if (fin(pr.signalWindow)) parts.push(tr('the signal window is {s}', { s: sig(pr.signalWindow, 3) }));
    out.push(tr('The positive controls average {mp} and the negative controls {mn}; {rest}.', { mp: sig(pr.positive.mean, 3), mn: sig(pr.negative.mean, 3), rest: parts.join(' ' + tr('and') + ' ') }));
    const kind = e.wells === 'sample' ? tr('sample wells') : tr('negative control wells');
    if (fin(e.ratio)) { const v = { k: kind, r: Number(e.ratio.toFixed(2)) === 1 ? '1.00' : Number(e.ratio.toFixed(2)), a: e.nEdge, b: e.nInner, t: e.welch ? tr('Welch\'s t test, {p}', { p: R.P.eq(e.welch.p) }) : tr('no test, the wells do not vary') };
      out.push(tr('The {k} on the outer rows and columns averaged {r} times those inside ({a} outer and {b} inner wells; {t}).', v)); }
    else out.push(tr('The edge effect was not worked out: it needs at least 2 {k} on the outer rows and columns and at least 2 inside, and there are {a} outside and {b} inside.', { k: kind, a: e.nEdge || 0, b: e.nInner || 0 }));
    return out;
  }
  function plateChecks(x, tr) {
    const pr = x.pr, g = x.g, out = [], e = pr.edge || {};
    if (fin(pr.robustZPrime) && band(pr.zPrime) !== band(pr.robustZPrime)) out.push(tr('Z′ and the robust Z′ fall in different bands of the guide; look at the plate map for a control well far from the others.'));
    out.push(tr('Z′ assumes each control kind varies about its mean much as a normal distribution does; one control well far from the rest changes it, which is why the robust Z′ is shown beside it and no well is removed.'));
    { const d = pr.drift || {}, gap = Math.abs(pr.positive.mean - pr.negative.mean), cut = (m, a) => a && fin(a.percentAcross) && Math.abs(m) < 0.05 * gap;
      if ([d.positive, d.negative].some((v, i) => v && [v.byColumn, v.byRow].some(a => cut(i ? pr.negative.mean : pr.positive.mean, a)))) out.push(tr('A drift percentage is not given for a control kind whose mean is within 5% of the gap between the two control means, because a change of that size is a percentage of almost nothing; its P is not shown either.')); }
    out.push(tr('Drift: each control kind is fitted by a straight line against column number and against row number; the change is the line\'s change from the first to the last column or row as a percentage of the mean, and P tests a slope of 0 (not adjusted for the four tests).'));
    if (fin(e.ratio)) out.push(e.wells === 'sample' ? tr('The edge effect assumes the sample wells on the outer rows and columns hold material like those inside; if samples were placed by group, a difference is not proof of an edge effect.') : tr('There are no sample wells, so the edge effect is worked out from the negative controls.'));
    if (g.blank) out.push(g.blank === 1 ? tr('1 blank well was left out of every statistic and no blank was subtracted.') : tr('{k} blank wells were left out of every statistic and no blank was subtracted.', { k: g.blank }));
    if (g.empty) out.push(g.empty === 1 ? tr('1 well with no value was left out and nothing was filled in.') : tr('{k} wells with no value were left out and nothing was filled in.', { k: g.empty }));
    if (g.unused) out.push(g.unused === 1 ? tr('1 well of the grid was not used.') : tr('{k} wells of the grid were not used.', { k: g.unused }));
    return out;
  }
  function plateTables(x, tr) {
    const pr = x.pr, u = valueUnit(x), k = (name, c) => [name, String(c.n), sig(c.mean, 3), sig(c.sd, 3)], d = pr.drift || {}, gap = Math.abs(pr.positive.mean - pr.negative.mean), pc = (d, m) => (d && fin(d.percentAcross) && Math.abs(m) >= 0.05 * gap ? sig(d.percentAcross, 3) : tr('not given')), one = (v, name, m) => { const c = v && v.byColumn, r = v && v.byRow; const cell = (q, v) => (v === tr('not given') || !q ? v : v + ' (' + pCell(q.p) + ')'); return [name, cell(c, pc(c, m)), cell(r, pc(r, m))]; };
    return [{ title: wrap(tr('Control wells'), u, tr), head: [tr('Controls'), tr('Wells'), tr('Mean'), tr('SD')], rows: [k(tr('Positive'), { n: pr.counts.positive, mean: pr.positive.mean, sd: pr.positive.sd }), k(tr('Negative'), { n: pr.counts.negative, mean: pr.negative.mean, sd: pr.negative.sd })] },
      { title: tr('Drift of the controls across the plate (% of the mean, P)'), head: [tr('Controls'), tr('By column'), tr('By row')], rows: [one(d.positive, tr('Positive'), pr.positive.mean), one(d.negative, tr('Negative'), pr.negative.mean)] }];
  }
  /* ---------------- the B-score ---------------- */
  const big = (a, nameOf1) => { let k = -1, m = 0; a.forEach((v, i) => { if (fin(v) && Math.abs(v) > m) { m = Math.abs(v); k = i; } }); return k < 0 ? null : { v: a[k], at: nameOf1(k + 1) }; };
  function bscoreWords(x, tr) {
    const pr = x.pr, P = pr.plates || [], k = P.length, out = [], norm = pr.scale === 'mad_normal';
    out.push(norm ? tr('Each of {n} wells on {k} {pl} was scored by a median polish of its rows and columns, with the residual divided by 1.4826 times the median absolute deviation of the plate.', { n: whole(x.n), k, pl: k === 1 ? tr('plate') : tr('plates') })
      : tr('Each of {n} wells on {k} {pl} was scored by a median polish of its rows and columns, with the residual divided by the median absolute deviation of the plate.', { n: whole(x.n), k, pl: k === 1 ? tr('plate') : tr('plates') }));
    if (k === 1) { const r = big(P[0].rowEffects || [], rowName), c = big(P[0].columnEffects || [], String);
      if (r && c) out.push(tr('The largest row effect is {a} (row {r}) and the largest column effect is {b} (column {c}).', { a: sig(r.v, 3), r: r.at, b: sig(c.v, 3), c: c.at })); }
    const un = P.filter(q => q.converged === false).length;
    out.push(un === 0 ? (k === 1 ? tr('The median polish settled within the 10 sweeps allowed.') : tr('The median polish settled within the 10 sweeps allowed on every plate.')) : (k === 1 ? tr('The median polish had not settled after the 10 sweeps allowed; check the scores.') : tr('The median polish had not settled after the 10 sweeps allowed on {u} of {k} plates; check the scores.', { u: un, k })));
    return out;
  }
  function bscoreChecks(x, tr) {
    const g = x.g, out = [tr('The B-score removes row and column effects only; a corner, a cluster of wells or a drift in time stays in the scores.'), tr('It assumes most wells are not active; where most wells respond, part of the response is removed with the row and column effects.')];
    if (g.excluded) out.push(g.excluded === 1 ? tr('1 control or blank well was left out of the polish and has no B-score.') : tr('{k} control or blank wells were left out of the polish and have no B-score.', { k: g.excluded }));
    if (g.empty) out.push(g.empty === 1 ? tr('1 well with no value was left out and nothing was filled in.') : tr('{k} wells with no value were left out and nothing was filled in.', { k: g.empty }));
    if (g.unused) out.push(tr('{k} wells of the grid were not used.', { k: g.unused }));
    return out;
  }
  function bscoreTables(x, tr) {
    const pr = x.pr, u = valueUnit(x), P = (pr.plates || []).slice(0, MOST_ROWS);
    return [{ title: wrap(tr('Row and column effects of each plate'), u, tr), showTitle: !!u, head: [tr('Plate'), tr('Wells'), tr('Layout'), tr('Rows'), tr('Columns'), tr('MAD')],
      rows: P.map(q => { const r = big(q.rowEffects || [], rowName), c = big(q.columnEffects || [], String); return [cut(String(q.plate), 20), String(q.wells), nb(q.rows, tr('by')) + ' ' + q.columns, r ? sig(r.v, 3) + ' (' + r.at + ')' : '', c ? sig(c.v, 3) + ' (' + c.at + ')' : '', sig(q.mad, 3)]; }) }];
  }
  /* the efficiency to 3 figures, to 4 within 0.05 of 90 or 110, so the value shown agrees with "below", "inside" or "above" */
  /* near 90 or 110, two decimals with their zeros kept, so the shown value agrees with below, inside or above */
  const effTxt = v => (fin(v) && (Math.abs(v - 90) < 0.05 || Math.abs(v - 110) < 0.05) ? v.toFixed(2) : sig(v, 3));
  /* ---------------- qPCR efficiency ---------------- */
  const r2Txt = v => (!fin(v) ? '' : v.toFixed(3) === '1.000' ? '> 0.999' : v.toFixed(3));
  function effWords(x, tr) {
    const pr = x.pr, ci = hasCi(pr.percentCi) ? ciTxt(pr.percentCi, tr, 3) : '', d = x.n;
    return [ci ? tr('The amplification efficiency was {e}% ({l} {ci}); the slope of Cq against the log10 amount was {b} and the R² of the dilution means was {r}, from {d} dilutions.', { e: effTxt(pr.percent), l: lvlOf(pr.level, tr), ci, b: sig(pr.slope, 3), r: r2Txt(pr.r2), d })
      : tr('The amplification efficiency was {e}%, with no bounded interval because the interval of the slope reaches 0; the slope of Cq against the log10 amount was {b} and the R² of the dilution means was {r}, from {d} dilutions.', { e: effTxt(pr.percent), b: sig(pr.slope, 3), r: r2Txt(pr.r2), d })];
  }
  function effChecks(x, tr) {
    const pr = x.pr, g = x.g, out = [], w = (pr.warnings || []).map(q => q.code);
    if (w.includes('fewer_than_5_dilution_levels')) out.push(tr('The line rests on {k} dilutions; 5 or more are usual.', { k: x.n }));
    if (w.includes('range_under_3_log10')) out.push(tr('The amounts cover {r} log10; 3 log10 (a 1000-fold range) or more is usual.', { r: sig(pr.dynamicRangeLog10, 2) }));
    if (w.includes('efficiency_outside_90_110')) out.push(pr.percent > 110 ? tr('The efficiency is above 110%, outside the usual guide of 90 to 110%. It often comes from inhibition in the most concentrated wells or from a pipetting error; look at the figure.') : tr('The efficiency is below 90%, outside the usual guide of 90 to 110%; look at the figure.'));
    if (w.includes('r2_below_0_98')) out.push(tr('R² of the dilution means is below 0.98, the usual guide.'));
    out.push(tr('The line slopes downward because a sample with more starting template reaches the threshold in fewer cycles. The efficiency is {s} the usual range of 90 to 110%.', { s: pr.percent < 90 ? tr('below') : pr.percent > 110 ? tr('above') : tr('inside') }));
    out.push(tr('R² is not evidence that the line is straight; judge that from the figure.'), tr('R² here is of the dilution means; the 0.98 guide is usually applied to every well, which is stricter.'));
    out.push(tr('The wells of one dilution are replicates; each dilution counts once, at the mean Cq of its wells.'));
    if (g.nd) out.push((g.nd === 1 ? tr('1 well with no Cq was left out and not counted as 0') : tr('{k} wells with no Cq were left out and not counted as 0', { k: g.nd })) + (fin(g.ndLowest) ? tr('; the lowest amount with a missing Cq is {a}.', { a: sig(g.ndLowest, 3) }) : '.'));
    if (g.dropped) out.push(g.dropped === 1 ? tr('1 dilution had no Cq in any well and is not a point of the line.') : tr('{k} dilutions had no Cq in any well and are not points of the line.', { k: g.dropped }));
    return out;
  }
  function effTables(x, tr) {
    const pr = x.pr;
    return [{ title: tr('Amplification efficiency'), head: [tr('Efficiency'), lvlOf(pr.level, tr), tr('Slope'), tr('R² (means)'), tr('Dilutions')], rows: [[effTxt(pr.percent) + '%', hasCi(pr.percentCi) ? ciTxt(pr.percentCi, tr) + '%' : tr('not bounded'), sig(pr.slope, 3), r2Txt(pr.r2), String(x.n)]] }];
  }
  /* ---------------- qPCR relative quantification ---------------- */
  const effList = x => Object.keys(x.g.effPercent || {}).map(k => k + ' ' + sig(x.g.effPercent[k], 3) + '%').join(', ');
  function normPairs(pr) {
    const c = pr.comparison;
    if (!c || c.ok !== true) return [];
    if (Array.isArray(c.pairs)) return c.pairs.map(q => ({ group: q.of[0], fold: q.foldChange, ci: q.foldCiSimultaneous, p: q.pHolm, level: q.level }));
    return [{ group: c.of[0], fold: c.foldChange, ci: c.foldCi, p: c.p, level: c.level }];
  }
  function normWords(x, tr) {
    const pr = x.pr, out = [], c = pr.comparison || {}, many = Array.isArray(c.pairs), t = pr.target;
    if (c.ok === true) for (const q of normPairs(pr)) out.push(many ? tr('The level of {t} in {g} was {f} times its level in {c} ({l} {ci}, adjusted for the {m} comparisons; Holm-adjusted {p}).', { t, g: q.group, f: sig(q.fold, 3), c: pr.control, l: lvlOf(q.level, tr), ci: ciTxt(q.ci, tr), m: c.pairs.length, p: R.P.eq(q.p) })
      : tr('The level of {t} in {g} was {f} times its level in {c} ({l} {ci}; Welch\'s t test on the log2 scale, {p}).', { t, g: q.group, f: sig(q.fold, 3), c: pr.control, l: lvlOf(q.level, tr), ci: ciTxt(q.ci, tr), p: R.P.eq(q.p) }));
    else out.push(c.reason === 'fewer_than_2_biological_samples_in_a_group' ? tr('No fold change was tested: each group needs at least 2 biological samples, and technical wells are never counted as samples.')
      : c.reason === 'one_group' ? tr('No fold change was tested: there is only one group.') : tr('No fold change could be worked out from these samples.'));
    const refs = pr.references || [];
    out.push(tr('Each sample was normalised to the geometric mean of {r} ({k} reference {gw}), relative to {c} set to 1; {e}.', { r: refs.join(', '), k: refs.length, gw: refs.length === 1 ? tr('gene') : tr('genes'), c: pr.control,
      e: x.g.eff === 'typed' ? tr('the efficiencies typed here were used ({l})', { l: effList(x) }) : tr('every efficiency was taken as 100%, a doubling each cycle') }));
    return out;
  }
  function normChecks(x, tr) {
    const pr = x.pr, out = [], w = pr.warnings || [], has = c => w.find(q => q.code === c), many = pr.comparison && Array.isArray(pr.comparison.pairs);
    if (has('one_reference_gene')) out.push(tr('There is one reference gene, and its stability is not checked here; two or more guard against a reference that changes between groups.'));
    if (has('fewer_than_3_biological_samples_in_a_group')) out.push(tr('A group has fewer than 3 biological samples, so the interval is wide and rests on little.'));
    const dis = has('technical_wells_disagree'); if (dis) out.push(tr('The wells of {k} sample and gene pairs differ by more than 0.5 cycles in standard deviation; check those wells.', { k: (dis.where || []).length }));
    if (has('cq_above_35')) out.push(tr('Some Cq values are above 35, where the signal is less reliable.'));
    if (x.g.nd) out.push(x.g.nd === 1 ? tr('1 well with no Cq was left out and counted; nothing was set to a late cycle.') : tr('{k} wells with no Cq were left out and counted; nothing was set to a late cycle.', { k: x.g.nd }));
    if (x.g.other) out.push(tr('{k} wells of other genes were not used.', { k: x.g.other }));
    if (Object.values(x.g.effPercent || {}).some(v => v > 110)) out.push(tr('An efficiency typed here is above 110%, outside the usual guide of 90 to 110%; check it.'));
    out.push(tr('The unit is the biological sample: the wells of one sample and gene were averaged first and are not counted as separate samples.'));
    out.push(tr('The interval assumes the log2 values are roughly normal within each group and the samples independent; it leaves out the uncertainty of the efficiencies.'));
    if (many) out.push(tr('With more than two groups, Welch\'s test of all the groups was followed by each group against {c}; the P values are adjusted by Holm\'s method and the intervals for the number of comparisons, so a Holm-adjusted P and the adjusted intervals can disagree: a group can be significant by Holm while its interval contains 1.', { c: pr.control }));
    return out;
  }
  function normTables(x, tr) {
    const pr = x.pr, many = pr.comparison && Array.isArray(pr.comparison.pairs), by = new Map(normPairs(pr).map(q => [q.group, q])), lvl = (normPairs(pr)[0] || {}).level;
    const rows = (pr.groups || []).map(g => { const q = by.get(g.name); return g.name === pr.control ? [cut(g.name, 30), String(g.n), '1', '', ''] : [cut(g.name, 30), String(g.n), q ? sig(q.fold, 3) : '', q ? ciTxt(q.ci, tr) : '', q ? pCell(q.p) : '']; });
    return [{ title: tr('Fold change of {t} against {c}', { t: pr.target, c: pr.control }), head: [tr('Group'), tr('Samples'), tr('Fold'), many ? tr('Adjusted {l}% CI', { l: String(Number(((lvl || 0.95) * 100).toPrecision(3))) }) : lvlOf(lvl || 0.95, tr), many ? tr('Adjusted P') : 'P'], rows }];
  }
  const tablesOf = (x, tr) => (x.T === 'plate_quality' ? plateTables(x, tr) : x.T === 'b_score' ? bscoreTables(x, tr) : x.T === 'qpcr_efficiency' ? effTables(x, tr) : normTables(x, tr));
  const wordsOf = (x, tr) => (x.T === 'plate_quality' ? plateWords(x, tr) : x.T === 'b_score' ? bscoreWords(x, tr) : x.T === 'qpcr_efficiency' ? effWords(x, tr) : normWords(x, tr));
  const cautions = (x, tr) => (x.T === 'plate_quality' ? plateChecks(x, tr) : x.T === 'b_score' ? bscoreChecks(x, tr) : x.T === 'qpcr_efficiency' ? effChecks(x, tr) : normChecks(x, tr));
  const titleOf = (x, tr) => tablesOf(x, tr)[0].title;
  function estRows(x, tr) {
    const pr = x.pr;
    if (x.T === 'plate_quality') return [['Z′', sig(pr.zPrime, 3)], [tr('Robust Z′'), sig(pr.robustZPrime, 3)], [tr('Signal to background (higher mean over lower)'), sig(sbOf(pr), 3)], [tr('Signal window'), sig(pr.signalWindow, 3)],
      [tr('Positive controls: median and scaled MAD'), sig(pr.positive.median, 3) + ' ' + tr('and') + ' ' + sig(pr.positive.madScaled, 3)], [tr('Negative controls: median and scaled MAD'), sig(pr.negative.median, 3) + ' ' + tr('and') + ' ' + sig(pr.negative.madScaled, 3)],
      [tr('Edge effect, ratio of means'), sig((pr.edge || {}).ratio, 3)]].filter(r => r[1] !== '');
    if (x.T === 'b_score') return (pr.plates || []).slice(0, MOST_ROWS).map(q => [tr('Plate {p}: overall median, sweeps', { p: cut(String(q.plate), 20) }), sig(q.overall, 3) + ', ' + q.iterations]);
    if (x.T === 'qpcr_efficiency') return [[tr('Efficiency'), sig(pr.percent, 4) + '%'], [lvlOf(pr.level, tr) + ' ' + tr('of the efficiency'), ciTxt(pr.percentCi, tr, 4) || tr('not bounded')], [tr('Amplification factor E'), sig(pr.E, 4)], [tr('Slope'), sig(pr.slope, 4) + (hasCi(pr.slopeCi) ? ' (' + ciTxt(pr.slopeCi, tr, 4) + ')' : '')], [tr('Intercept'), sig(pr.intercept, 4)],
      [tr('Residual SD'), sig(pr.residualSd, 3) + ' (' + cnt(pr.df, '1 degree of freedom', '{n} degrees of freedom', tr) + ')'], [tr('R² of the dilution means'), r2Txt(pr.r2)], [tr('Range of the amounts (log10)'), sig(pr.dynamicRangeLog10, 3)]];
    const c = pr.comparison || {};
    return normPairs(pr).map(q => [tr('Fold change of {g}', { g: q.group }), sig(q.fold, 4) + ' (' + ciTxt(q.ci, tr, 4) + ')']).concat(c.ok === true && !Array.isArray(c.pairs) ? [[tr('Difference of the means on the log2 scale'), sig(c.log2FoldChange, 4) + ' (' + ciTxt(c.log2Ci, tr, 4) + ')'], [tr('Welch degrees of freedom'), sig(c.df, 4)]] : []);
  }

  /* ---------------- the figures (the Result page and the Report draw these) ---------------- */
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
  const axisTxt = v => grp(String(v)).replace('-', '−');
  /* the plate map: one-hue ramp from light to dark blue, the value written in each well of a plate of 96 wells or fewer, the role of a control by its outline */
  const ROLE = { 1: ' stroke="' + INK + '" stroke-width="2.4"', 2: ' stroke="' + INK + '" stroke-width="2.4" stroke-dasharray="4 2"', 4: ' stroke="' + INK + '" stroke-width="1.8" stroke-dasharray="1.5 2"' };
  function plateCells(x) {
    const g = x.g;
    if (x.T === 'plate_quality') return { rows: g.layout[0], cols: g.layout[1], cells: (g.map || []).map(m => ({ r: m[0], c: m[1], v: m[2], role: m[3] })) };
    const B = x.pr.bScore || [], P0 = (g.plates || [])[0] || { rows: 0, cols: 0 };
    return { rows: P0.rows, cols: P0.cols, cells: (g.map || []).map(m => ({ r: m[0], c: m[1], v: m[3] === 3 && m[4] >= 0 ? B[m[4]] : null, role: m[3] })) };
  }
  const plateOk = x => { const q = plateCells(x); return x.pr && x.pr.ok === true && Number.isInteger(q.rows) && Number.isInteger(q.cols) && q.rows >= 1 && q.rows <= 32 && q.cols >= 1 && q.cols <= 48 && q.cells.some(m => fin(m.v)); };
  const ramp = t => { const k = Math.min(1, Math.max(0, t)), m = (a, b) => Math.round(a + (b - a) * k); return 'rgb(' + m(234, 8) + ',' + m(242, 48) + ',' + m(250, 107) + ')'; };
  /* the text colour of a well: black or white, whichever has the higher WCAG contrast with the well's fill (the best of the two is at least 4.58:1 on this ramp) */
  const lum = rgb => { const q = /(\d+),(\d+),(\d+)/.exec(rgb).slice(1).map(v => { const c = Number(v) / 255; return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }); return 0.2126 * q[0] + 0.7152 * q[1] + 0.0722 * q[2]; };
  const contrast = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const inkOn = fill => (contrast(fill, 'rgb(0,0,0)') >= contrast(fill, 'rgb(255,255,255)') ? '#000' : '#fff');
  function plateRange(x) { const v = plateCells(x).cells.map(m => m.v).filter(fin); return v.length ? [Math.min(...v), Math.max(...v)] : [0, 0]; }
  function plateSvg(x, tr) {
    const q = plateCells(x), rows = q.rows, cols = q.cols, W = 480, Lm = 30, Tm = 22, cw = (W - Lm - 8) / cols, H = Math.round(Tm + rows * cw + 10), rg = plateRange(x), text = rows <= 8 && cols <= 12, fs = Math.max(7, Math.min(13, cw * 0.4));
    let s = '';
    for (let r = 1; r <= rows; r++) for (let c = 1; c <= cols; c++) s += '<rect x="' + (Lm + (c - 1) * cw).toFixed(1) + '" y="' + (Tm + (r - 1) * cw).toFixed(1) + '" width="' + cw.toFixed(1) + '" height="' + cw.toFixed(1) + '" fill="#fff" stroke="#c9d1d9" stroke-width="0.6"/>';
    for (const m of q.cells) {
      if (!(m.r >= 1 && m.r <= rows && m.c >= 1 && m.c <= cols)) continue;
      const px = Lm + (m.c - 1) * cw, py = Tm + (m.r - 1) * cw, has = fin(m.v), t = has ? (rg[1] > rg[0] ? (m.v - rg[0]) / (rg[1] - rg[0]) : 0.5) : 0;
      s += '<rect x="' + (px + 1).toFixed(1) + '" y="' + (py + 1).toFixed(1) + '" width="' + (cw - 2).toFixed(1) + '" height="' + (cw - 2).toFixed(1) + '" fill="' + (has ? ramp(t) : '#fff') + '"' + (ROLE[m.role] || ' stroke="#fff" stroke-width="0.6"') + (has ? '><title>' + esc(rowName(m.r) + m.c + ': ' + sig(m.v, 3)) + '</title></rect>' : '/>');
      if (text && has) { let v = sig(m.v, 3); if (v.length > 5) v = sig(m.v, 2); const f2 = Math.min(fs, Math.round(cw * 0.94 / (v.length * 0.62) * 10) / 10); if (f2 >= 7) s += T(px + cw / 2, py + cw / 2 + f2 * 0.35, v, ' text-anchor="middle"', f2).replace('fill="' + INK + '"', 'fill="' + inkOn(ramp(t)) + '"'); }
    }
    const stepC = cols > 24 ? 4 : cols > 12 ? 2 : 1, stepR = rows > 16 ? 2 : 1;
    for (let c = 1; c <= cols; c += stepC) s += T(Lm + (c - 0.5) * cw, Tm - 6, String(c), ' text-anchor="middle"', 11);
    for (let r = 1; r <= rows; r += stepR) s += T(Lm - 6, Tm + (r - 0.5) * cw + 4, rowName(r), ' text-anchor="end"', 11);
    return '<svg viewBox="0 0 ' + W + ' ' + H + '" font-family="Lexend,sans-serif" role="img" aria-label="' + esc(tr('Plate map: the value of each well, darker is higher')) + '">' + s + '</svg>';
  }
  function plateCap(x, tr) {
    const rg = plateRange(x), g = x.g, rs = tr('Outlines: solid, positive controls; dashed, negative controls; dotted, blank wells.'), colour = tr('Darker is higher, from {lo} to {hi}.', { lo: sig(rg[0], 3), hi: sig(rg[1], 3) });
    if (x.T === 'plate_quality') { const m = g.map || [], k = r => m.filter(q => q[3] === r).length; return tr('Plate map of {n} wells ({a} positive and {b} negative controls, {c} samples, {d} blank). {col} {rs}', { n: whole(m.length), a: k(1), b: k(2), c: k(3), d: k(4), col: colour, rs }); }
    const P0 = (g.plates || [])[0] || {}, many = (g.plates || []).length > 1;
    return tr('B-scores of {w} wells of {p}. {col} Wells with no B-score were left out of the polish. {rs}', { w: whole(P0.scored || 0), p: many ? tr('the first of {k} plates', { k: g.plates.length }) : tr('the plate'), col: colour, rs });
  }
  /* the standard curve: the Cq of each well against the log10 of the amount, with the fitted line */
  const effOk = x => x.pr && x.pr.ok === true && fin(x.pr.slope) && fin(x.pr.intercept) && Array.isArray(x.g.wx) && x.g.wx.length >= 3;
  function effSvg(x, tr) {
    const W = 480, H = 300, L = 66, Rm = 16, Tp = 12, B = 54, xs = x.g.wx.slice(0, 2000), ys = x.g.wy.slice(0, 2000), x0 = Math.min(...xs), x1 = Math.max(...xs), line = [x0, x1].map(v => ({ x: v, y: x.pr.intercept + x.pr.slope * v })).filter(p => fin(p.y));
    const all = ys.concat(line.map(p => p.y)).filter(fin), y0 = Math.min(...all), y1 = Math.max(...all), pad = (y1 - y0 || 1) * 0.05, ya = y0 - pad, yb = y1 + pad;
    const px = v => L + (x1 > x0 ? (v - x0) / (x1 - x0) : 0.5) * (W - L - Rm), py = v => Tp + (H - Tp - B) * (1 - (v - ya) / (yb - ya));
    let s = '<line x1="' + L + '" x2="' + L + '" y1="' + Tp + '" y2="' + (H - B) + '" stroke="' + INK + '"/><line x1="' + L + '" x2="' + (W - Rm) + '" y1="' + (H - B) + '" y2="' + (H - B) + '" stroke="' + INK + '"/>';
    for (const t of ticks(ya, yb)) s += '<line x1="' + (L - 5) + '" x2="' + L + '" y1="' + py(t).toFixed(1) + '" y2="' + py(t).toFixed(1) + '" stroke="' + INK + '"/>' + T(L - 8, py(t) + 4, axisTxt(t), ' text-anchor="end"');
    for (const t of ticks(x0, x1)) s += '<line x1="' + px(t).toFixed(1) + '" x2="' + px(t).toFixed(1) + '" y1="' + (H - B) + '" y2="' + (H - B + 5) + '" stroke="' + INK + '"/>' + T(px(t), H - B + 19, axisTxt(t), ' text-anchor="middle"');
    if (line.length === 2) s += '<line x1="' + px(line[0].x).toFixed(1) + '" x2="' + px(line[1].x).toFixed(1) + '" y1="' + py(line[0].y).toFixed(1) + '" y2="' + py(line[1].y).toFixed(1) + '" stroke="' + INK + '" stroke-width="2" data-line="fit"/>';
    s += xs.map((v, i) => '<circle cx="' + px(v).toFixed(1) + '" cy="' + py(ys[i]).toFixed(1) + '" r="5" fill="' + BLUE + '" fill-opacity="0.8" stroke="#fff"/>').join('');
    s += T((L + W - Rm) / 2, H - 8, R.cap1(tr('log10 of the amount')), ' text-anchor="middle"') + '<text transform="translate(16 ' + ((Tp + H - B) / 2).toFixed(1) + ') rotate(-90)" text-anchor="middle" font-size="13" fill="' + INK + '">' + esc(R.cap1(tr('Cq'))) + '</text>';
    return '<svg viewBox="0 0 ' + W + ' ' + H + '" font-family="Lexend,sans-serif" role="img" aria-label="' + esc(tr('Cq of each well against the log10 of the amount, with the fitted line')) + '">' + s + '</svg>';
  }
  const effCap = (x, tr) => tr('Cq of {k} wells at {d} dilutions against the log10 of the amount. Dots: wells; line: the fitted line through the mean Cq of each dilution.', { k: x.g.wells, d: x.n });
  /* the samples by group: log2 of the relative expression of each biological sample, with the group mean */
  const normOk = x => x.pr && x.pr.ok === true && Array.isArray(x.pr.samples) && x.pr.samples.length >= 1 && Array.isArray(x.pr.groups) && x.pr.groups.length >= 1 && x.pr.groups.length <= 12;
  function normSvg(x, tr) {
    const pr = x.pr, G = pr.groups, base = (G.find(g => g.name === pr.control) || { meanLog2: 0 }).meanLog2, S = pr.samples.slice(0, 500).map(q => ({ g: q.group, y: Math.log2(q.relative) })).filter(q => fin(q.y));
    const W = 480, H = 320, L = 66, Rm = 16, Tp = 12, B = 78, means = G.map(g => g.meanLog2 - base).filter(fin), all = S.map(q => q.y).concat(means, [0]), y0 = Math.min(...all), y1 = Math.max(...all), pad = (y1 - y0 || 1) * 0.08, ya = y0 - pad, yb = y1 + pad;
    const slot = (W - L - Rm) / G.length, py = v => Tp + (H - Tp - B) * (1 - (v - ya) / (yb - ya));
    let s = '<line x1="' + L + '" x2="' + L + '" y1="' + Tp + '" y2="' + (H - B) + '" stroke="' + INK + '"/><line x1="' + L + '" x2="' + (W - Rm) + '" y1="' + (H - B) + '" y2="' + (H - B) + '" stroke="' + INK + '"/>';
    for (const t of ticks(ya, yb)) s += '<line x1="' + (L - 5) + '" x2="' + L + '" y1="' + py(t).toFixed(1) + '" y2="' + py(t).toFixed(1) + '" stroke="' + INK + '"/>' + T(L - 8, py(t) + 4, axisTxt(t), ' text-anchor="end"');
    G.forEach((g, i) => {
      const cx = L + slot * (i + 0.5), mine = S.filter(q => q.g === g.name), m = g.meanLog2 - base;
      s += mine.map((q, k) => '<circle cx="' + (cx + ((k % 5) - 2) * 7).toFixed(1) + '" cy="' + py(q.y).toFixed(1) + '" r="4.5" fill="' + BLUE + '" fill-opacity="0.8" stroke="#fff"/>').join('');
      if (fin(m)) s += '<line x1="' + (cx - 20).toFixed(1) + '" x2="' + (cx + 20).toFixed(1) + '" y1="' + py(m).toFixed(1) + '" y2="' + py(m).toFixed(1) + '" stroke="' + INK + '" stroke-width="2.4"/>';
      s += '<text transform="translate(' + (cx + 4).toFixed(1) + ' ' + (H - B + 14) + ') rotate(-35)" text-anchor="end" font-size="12" fill="' + INK + '">' + esc(cut(g.name, 14)) + '</text>';
    });
    s += '<text transform="translate(16 ' + ((Tp + H - B) / 2).toFixed(1) + ') rotate(-90)" text-anchor="middle" font-size="13" fill="' + INK + '">' + esc(R.cap1(tr('log2 relative expression'))) + '</text>';
    return '<svg viewBox="0 0 ' + W + ' ' + H + '" font-family="Lexend,sans-serif" role="img" aria-label="' + esc(tr('Log2 relative expression of each biological sample, by group, with the group mean')) + '">' + s + '</svg>';
  }
  const normCap = (x, tr) => tr('Log2 relative expression of {t} in {k} biological samples, relative to {c}. Dots: samples; bars: group means. Samples per group: {l}.', { t: x.pr.target, k: x.n, c: x.pr.control, l: (x.pr.groups || []).map(g => cut(g.name, 20) + ' ' + g.n).join(', ') });
  const drawable = x => (x.T === 'plate_quality' || x.T === 'b_score' ? plateOk(x) : x.T === 'qpcr_efficiency' ? effOk(x) : normOk(x));
  const svgOf = (x, tr) => (x.T === 'plate_quality' || x.T === 'b_score' ? plateSvg(x, tr) : x.T === 'qpcr_efficiency' ? effSvg(x, tr) : normSvg(x, tr));
  const capOf = (x, tr) => (x.T === 'plate_quality' || x.T === 'b_score' ? plateCap(x, tr) : x.T === 'qpcr_efficiency' ? effCap(x, tr) : normCap(x, tr));
  function figure(x, kit) {
    const { el, tr } = kit;
    if (!drawable(x)) return el('p', { class: 'later-note', text: tr('The figure could not be drawn.') });
    return el('figure', { class: 'rfig' }, el('div', { class: 'svgbox', svg: svgOf(x, tr) }), el('figcaption', {}, el('b', { text: tr('Figure 1.') + ' ' }), capOf(x, tr)), kit.editLink());
  }

  /* ---------------- the Result page ---------------- */
  function view(p, kit) {
    const { el, tr } = kit, x = read(p, kit), ts = tablesOf(x, tr), ck = cautions(x, tr);
    return { words: wordsOf(x, tr), table: el('div', {}, ...ts.map(t => tableEl(el, t, ts.length > 1)), ...checkList(el, tr, ck)), figure: figure(x, kit) };
  }
  const HOW = {
    plate_quality: 'Z′ = 1 − 3 (SD of the positive controls + SD of the negative controls) / the difference of their means (Zhang, Chung and Oldenburg 1999); the robust Z′ uses medians and 1.4826 times the median absolute deviation (Birmingham et al. 2009); signal window from the Assay Guidance Manual; drift by a straight line of the controls on column and on row number; edge effect by Welch\'s t test of the outer wells against the inner wells; no well is removed and no blank is subtracted',
    b_score: 'Tukey\'s two-way median polish of each plate (rows first, at most 10 sweeps, stopping when the residuals change by less than 1%), then the residual divided by the median absolute deviation of the plate\'s residuals (Brideau et al. 2003); control and blank wells are left out of the polish',
    qpcr_efficiency: 'Least squares of the mean Cq of each dilution on the log10 of the amount; amplification factor E = 10^(−1/slope), efficiency 100 (E − 1) per cent (Pfaffl 2001); interval from the t interval of the slope on the number of dilutions minus 2 degrees of freedom, carried through 10^(−1/slope)',
    qpcr_normalise: 'Quantity E^(−mean Cq) of each gene for each biological sample, target over the geometric mean of the reference genes (Vandesompele et al. 2002; Hellemans et al. 2007), relative to the geometric mean of the calibrator group; groups compared on log2 with Welch\'s t test (Welch\'s test of all the groups and Holm adjustment for more than two groups); with every efficiency 2 this is the 2^−ΔΔCq of Livak and Schmittgen (2001), with one reference gene and measured efficiencies it is Pfaffl\'s ratio (2001)' };
  const UNIT = { plate_quality: 'Well', b_score: 'Well', qpcr_efficiency: 'Dilution', qpcr_normalise: 'Sample' };
  function details(p, kit) {
    const { el, tr, trn, kv } = kit, x = read(p, kit), pr = x.pr, g = x.g, id = x.T, ck = cautions(x, tr), data = [];
    const rows = [[tr('Method'), tr(HOW[id])], [tr('Rows from'), g.typed ? tr('typed here') : tr('the datasheet')]];
    if (id === 'b_score') {
      rows.push([tr('Scale'), g.scale === 'mad_normal' ? tr('1.4826 times the MAD') : tr('the MAD')], [tr('Sweeps and stop'), tr('at most 10 sweeps; stops when the residuals change by less than 1%')]);
      const T0 = g.table || [], B = pr.bScore || [];
      if (T0.length) data.push(el('h3', { text: tr('B-score of each well') }), tableEl(el, { head: [tr('Plate'), tr('Well'), wrap(tr('Value'), valueUnit(x), tr), tr('B-score')], rows: T0.map((q, i) => [cut(String((g.plates[q[0]] || {}).name || q[0] + 1), 20), rowName(q[1]) + q[2], sig(q[3], 4), sig(B[i], 3)]) }, false), ...(x.n > T0.length ? [el('p', { class: 'later-note', text: tr('The first {m} of {k} scored wells are listed.', { m: T0.length, k: whole(x.n) }) })] : []));
    } else if (id === 'plate_quality') rows.push([tr('Plate'), nb(g.layout[0], tr('by')) + ' ' + g.layout[1] + ' ' + tr('wells')], [tr('Signal to noise'), tr('not given: the signal window above counts the spread of both control kinds')]);
    else if (id === 'qpcr_efficiency') {
      rows.push([tr('Amount given as'), g.scale === 'log10' ? tr('log10 of the amount') : tr('the amount')]);
      data.push(el('h3', { text: tr('Wells at each dilution') }), tableEl(el, { head: [tr('Amount'), tr('Wells (n)'), tr('No Cq'), tr('Mean Cq'), tr('SD')], rows: (g.levels || []).map(q => [sig(q.amount, 4), String(q.wells), String(q.nd), sig(q.mean, 4), sig(q.sd, 3)]) }, false));
    } else {
      rows.push([tr('Gene compared'), pr.target], [tr('Reference genes'), (pr.references || []).join(', ')], [tr('Calibrator'), pr.control], [tr('Efficiencies'), g.eff === 'typed' ? effList(x) : tr('every one taken as 100% (E = 2)')]);
      data.push(el('h3', { text: tr('Samples') }), tableEl(el, { head: [tr('Sample'), tr('Group'), tr('Relative expression')], rows: (pr.samples || []).slice(0, MOST_ROWS).map(q => [cut(String(q.sample), 30), cut(String(q.group), 30), sig(q.relative, 3)]) }, false), ...((pr.samples || []).length > MOST_ROWS ? [el('p', { class: 'later-note', text: tr('The first {m} of {k} samples are listed.', { m: MOST_ROWS, k: (pr.samples || []).length }) })] : []));
    }
    return { died: false, unit: tr(UNIT[id]), data, test: [el('h3', { text: tr('Method') }), kv(rows), el('h3', { text: tr('Estimate') }), kv(estRows(x, tr))].concat(ck.length ? [el('h3', { text: tr('Checks') }), el('ul', { class: 'chk' }, ck.map(t => el('li', { text: t })))] : []),
      analysed: id === 'qpcr_efficiency' ? trn(x.n, '1 dilution', '{n} dilutions') : id === 'qpcr_normalise' ? trn(x.n, '1 sample', '{n} samples') : trn(x.n, '1 well', '{n} wells'),
      entered: fin(x.unit.rows) ? trn(x.unit.rows + x.left, '1 row', '{n} rows') : undefined };
  }

  /* ---------------- the report ---------------- */
  function ofReport(c, kit) { const m = c.measures[0], r = kit.R(c, m); return Object.assign(facts(r.primary.result, r.primary.test, r.unit || {}), { mm: m }); }
  /* the report keeps a header on the lines the writer breaks (report.css, white-space: pre): break at about 18 letters so the table fits its column */
  const wrapHead = h => String(h).split(' ').reduce((ls, w) => { const l = ls[ls.length - 1]; if (l && (l + ' ' + w).length <= 18) ls[ls.length - 1] = l + ' ' + w; else ls.push(w); return ls; }, []).join('\n');
  const NOUN = { plate_quality: ['well', 'wells'], b_score: ['well', 'wells'], qpcr_efficiency: ['dilution', 'dilutions'], qpcr_normalise: ['sample', 'samples'] };
  const reportDoc = {
    unitWords(c, kit) { const n = NOUN[c.test]; return n ? { one: kit.tr(n[0]), many: kit.tr(n[1]) } : {}; },
    methodSentence(c, kit, version) {
      const tr = kit.tr, v = { t: version }, id = c.test;
      const s = { plate_quality: [tr('The quality of an assay plate was assessed from its control wells in Tally {t}.', v), tr('The quality of an assay plate was assessed from its control wells in Tally.')],
        b_score: [tr('Plate wells were scored by median polish of the rows and columns (B-score) in Tally {t}.', v), tr('Plate wells were scored by median polish of the rows and columns (B-score) in Tally.')],
        qpcr_efficiency: [tr('The amplification efficiency was estimated from a dilution series in Tally {t}.', v), tr('The amplification efficiency was estimated from a dilution series in Tally.')],
        qpcr_normalise: [tr('Relative expression was calculated from Cq values normalised to reference genes in Tally {t}.', v), tr('Relative expression was calculated from Cq values normalised to reference genes in Tally.')] }[id] || ['', ''];
      return version ? s[0] : s[1];
    },
    results(c, kit) {
      const { tr } = kit, x = ofReport(c, kit), ts = tablesOf(x, tr), notes = cautions(x, tr);   /* the sentences are the Result page's own; each caution is a short paragraph of its own, not part of them */
      return { tables: ts.map(t => ({ title: t.title, columns: t.head.map(wrapHead), rows: t.rows })), paragraphs: [kit.bound(wordsOf(x, tr).join(' '))].concat(notes, [tr('How the test was chosen, the checks and the methods are in the supplementary information.')]), screenOnly: [notes.length + 1] };
    },
    unitSentence(c, kit) {
      const tr = kit.tr, id = c.test;
      return id === 'plate_quality' ? tr('Every well belonged to one plate; the wells of one control kind are replicates of that control and are taken as independent of each other.')
        : id === 'b_score' ? tr('Each well was scored within its own plate; the wells of a plate share the row and column effects that the median polish removes.')
        : id === 'qpcr_efficiency' ? tr('The wells of one dilution are replicates of that dilution; each dilution counted once, at the mean Cq of its wells.')
        : tr('The unit was the biological sample; the wells of one sample and gene are technical replicates, averaged first and never counted as separate samples.');
    },
    question(c, kit) { const tr = kit.tr; return { plate_quality: tr('How well the controls of the assay plate are separated, and whether they drift or show an edge effect'), b_score: tr('What each well of the plate scores once its row and column effects are removed'),
      qpcr_efficiency: tr('How efficiently the qPCR assay copies its target'), qpcr_normalise: tr('How many times higher or lower the gene is in each group than in the calibrator group') }[c.test] || ''; },
    groupsUnit(c, kit) {
      const x = ofReport(c, kit), tr = kit.tr, g = x.g;
      return x.T === 'plate_quality' ? tr('{w} of one plate; {p} positive and {n} negative control wells', { w: cnt(x.n, '1 well', '{n} wells', tr), p: g.positive, n: g.negative })
        : x.T === 'b_score' ? tr('{w} on {p}', { w: cnt(x.n, '1 well', '{n} wells', tr), p: cnt((g.plates || []).length, '1 plate', '{n} plates', tr) })
        : x.T === 'qpcr_efficiency' ? tr('{d} of one assay; the wells of one dilution are replicates', { d: cnt(x.n, '1 dilution', '{n} dilutions', tr) })
        : tr('{s} in {k}; the wells of one sample are technical replicates', { s: cnt(x.n, '1 biological sample', '{n} biological samples', tr), k: cnt((g.groups || []).length, '1 group', '{n} groups', tr) });
    },
    methodsFirst(c, kit) {
      const x = ofReport(c, kit), tr = kit.tr;
      return kit.rich('{t}', { t: x.T === 'qpcr_efficiency' ? cnt(x.g.wells || 0, '1 well was read.', '{n} wells were read.', tr) : x.T === 'qpcr_normalise' ? cnt(x.g.wells || 0, '1 well was read.', '{n} wells were read.', tr) : cnt(x.n, '1 well was read.', '{n} wells were read.', tr) });
    },
    usedSentence(c, kit) { const x = ofReport(c, kit); return x.left ? (x.rows === 1 ? kit.tr('1 row with all the values chosen was used.') : kit.tr('{n} rows with all the values chosen were used.', { n: x.rows })) : kit.tr('Every row with all the values chosen was used.'); },
    missingLine(c, kit) { const x = ofReport(c, kit); return x.left ? (x.left === 1 ? kit.tr('1 row was left out because a value was missing; nothing was filled in or estimated.') : kit.tr('{k} rows were left out because a value was missing; nothing was filled in or estimated.', { k: x.left })) : kit.tr('None: every row had all the values chosen, and all were used.'); },
    figure(c, kit) { const x = ofReport(c, kit); return { label: kit.tr('Figure 1.'), caption: drawable(x) ? capOf(x, kit.tr) : kit.tr('No figure could be drawn.') }; },
    methodName(c, { tr }) { return nameOf(c.test, tr); },
    testRow(c, kit) { return kit.tr(HOW[ofReport(c, kit).T]); },
    checkRows(c, kit) {
      const { tr, row } = kit, x = ofReport(c, kit);
      return [row(tr('Independence'), x.T === 'qpcr_normalise' ? tr('Biological samples, with the technical wells of each averaged first; the wells are not separate samples') : x.T === 'qpcr_efficiency' ? tr('The wells of a dilution are replicates, not independent points; each dilution counts once') : tr('The wells of one plate are taken as independent of each other'))].concat(cautions(x, tr).map(t => row(tr('Caution'), t)));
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

  R.register({ id: 'assays', ramp, inkOn, contrast, tests: TESTS, names: NAMES, fits, runs, view, details, input, perUnit, plans, named, planWords, planCompares, planCount, plannedAs, asks, gather, screen, reportDoc, listOnly: true, unitOfPlan: true });
})(typeof window !== 'undefined' ? window : globalThis);
