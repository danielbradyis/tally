// Four tests, each picked from the list (listOnly; job stats-g10-s4, 13 Dec 2026; rows 10.15, 10.16 and 10.19 of docs/STATS-LIST.md):
//   benchmark_dose   the dose that gives a chosen small effect (the benchmark dose) with its lower and upper limits, from a log-logistic model of counts or a Hill model of measurements (engine door benchmark_dose; partly built: one model, no model averaging)
//   parallelline     the relative potency of a test preparation to a standard from parallel lines on the log dose, with Fieller limits and the validity checks (engine door parallelline)
//   sloperatio       the same from lines with a common intercept on the dose (engine door sloperatio)
//   drug_synergy     the excess of two drugs given together over what Bliss, highest single agent, Loewe and ZIP expect (engine door drug_synergy)
// The hand-over (handover.js g10d*) reads named columns or text typed in a box: every choice (counts or measurements, the benchmark response, the standard preparation, inhibition or viability) is the user's,
// chosen or typed on the "You chose" page and never defaulted or read from the data. Numbers come only from the engine; the figures (dose response with the BMD and its limits, the assay lines, the synergy
// heat maps) are drawn here from the engine's own numbers, the same drawing on the Result page and in the Report. Decisions: docs/jobs/g10-s4/DECISIONS.md. MIT License, Copyright (c) 2026 Daniel Brady.
(function (root) {
  'use strict';
  const R = root.TallyResultFamilies || (typeof module === 'object' && module.exports && typeof require === 'function' ? require('./registry.js') : null);
  if (!R) return;
  const V = { input: { kind: 'variables' }, extra: [], report: true };
  const IDS = ['benchmark_dose', 'parallelline', 'sloperatio', 'drug_synergy'];
  const TESTS = Object.fromEntries(IDS.map(id => [id, V]));
  const NAMES = { benchmark_dose: 'Benchmark dose', parallelline: 'Parallel-line assay', sloperatio: 'Slope-ratio assay', drug_synergy: 'Drug synergy' };
  const TYPED_MOST = 5000, MOST_ROWS = 400;
  const fin = v => typeof v === 'number' && Number.isFinite(v);
  const rec = v => v !== null && typeof v === 'object' && !Array.isArray(v);
  const unitIn = s => { const m = /\(([^)]*)\)\s*$/.exec(String(s == null ? '' : s)); return m ? m[1].trim() : ''; };
  const bare = s => String(s == null ? '' : s).replace(/\s*\([^)]*\)\s*$/, '').trim();
  const cut = (s, n) => { s = String(s); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
  const grp = t => String(t).replace(/^(-?)(\d{4,})(?=\.|$)/, (m, sg, d) => sg + d.replace(/\B(?=(\d{3})+$)/g, ','));
  const sig = (v, k = 3) => { if (!fin(v)) return ''; if (v === 0) return '0'; const a = Math.abs(v); return (a >= 1e-4 && a < 1e15 ? grp(String(Number(v.toPrecision(k)))) : v.toPrecision(k)).replace(/-/g, '−'); };
  const fx = (v, d) => (fin(v) ? grp(v.toFixed(d)).replace(/-/g, '−') : '');
  const pct = (v, d = 1) => (fin(v) ? fx(Number(v.toFixed(d)) === 0 ? 0 : v, d) : '');
  const pfm = p => (!fin(p) ? '' : p < 0.001 ? '< 0.001' : p.toFixed(3));
  const whole = v => grp(String(v));
  const hasCi = c => Array.isArray(c) && c.length === 2 && c.every(fin);
  const nameOf = (id, tr) => (NAMES[id] ? tr(NAMES[id]) : '');
  const cnt = (n, one, many, tr) => (n === 1 ? tr(one, { n }) : tr(many, { n }));
  const wrap = (w, s, tr) => (s ? tr('{w} ({u})', { w, u: s }) : w);
  const lvlPct = l => String(Number(((fin(l) ? l : 0.95) * 100).toPrecision(3)));
  const withU = (v, u) => (u ? v + ' ' + u : v);

  /* the engine's refusals, under codes the adapter words (engine-adapter.js); a code not here gets its test's general one */
  const REASONS = {
    benchmark_dose: { too_few_doses: 'bd_doses_few', no_response_change: 'bd_no_change', bmr_not_reached: 'bd_bmr_not_reached', not_converged: 'bd_not_converged' },
    parallelline: { needs_two_preparations: 'al_two_preps', standard_not_in_data: 'al_standard_not_in_data', non_positive_dose: 'al_dose_not_positive', fewer_than_two_doses_in_a_preparation: 'al_doses_few', no_replicates: 'al_no_replicates', no_residual_variance: 'al_no_variance', slope_is_zero: 'al_slope_zero', model_not_fitted: 'al_not_fitted' },
    drug_synergy: { untreated_missing: 'ds_untreated_missing', monotherapy_missing: 'ds_mono_missing', no_combinations: 'ds_no_combinations', too_many_doses: 'ds_too_many_doses' },
  };
  REASONS.sloperatio = REASONS.parallelline;
  const GENERAL = { benchmark_dose: 'bd_layout', parallelline: 'al_layout', sloperatio: 'al_layout', drug_synergy: 'ds_layout' };

  /* ---------------- the engine ---------------- */
  async function runs(A, id, input, options, unit, call) {
    const primary = Object.assign(await call(A, id, input, options || {}), { test: id }), q = primary.result;
    if (q && q.ok === false) primary.result = Object.assign({}, q, { reason: REASONS[id][q.reason] || GENERAL[id], engineReason: q.reason });
    return { primary, robustness: [], power: null, means: [] };
  }
  function fits(id, input) {
    if (!rec(input)) return 'test_not_in_adapter';
    if (id === 'benchmark_dose') return Array.isArray(input.groups) || Array.isArray(input.dose) ? null : 'test_not_in_adapter';
    if (id === 'drug_synergy') return Array.isArray(input.rows) ? null : 'test_not_in_adapter';
    return Array.isArray(input.prep) ? null : 'test_not_in_adapter';
  }
  const input = () => ({ groups: [{ name: '', values: [] }], missing: [{ name: '', count: 0 }] });
  const perUnit = () => 1;
  const plans = c => (c.factors === 'one' || !c.factors) && !c.summary && !c.slope && !c.start && !c.sexWithin && !c.log && !c.reps && !c.period && !c.mixed && !c.family;
  const named = (id, c) => [String((c && c.name) || '')];
  const WHAT = { benchmark_dose: 'The dose that gives a chosen small effect, with its lower and upper limits', parallelline: 'The potency of a test preparation relative to a standard, from parallel lines on the log dose',
    sloperatio: 'The potency of a test preparation relative to a standard, from lines with a common intercept', drug_synergy: 'How far two drugs together act above what each model of no interaction expects' };
  const planWords = (id, o, tr) => (WHAT[id] ? tr(WHAT[id]) : '');
  const planCompares = () => ({ control: '', pairs: 1 });
  const planCount = (id, o, tr) => ({ level: id === 'drug_synergy' ? tr('Scores, no test') : tr('An estimate with its interval'), comparisons: tr('One estimate') });
  const ASKS = ['g11_no_rows', 'g11_both', 'g9_column_gone', 'g9_roles_repeat', 'bd_kind_missing', 'bd_bmr_missing', 'bd_bmr_bad', 'bd_dose_missing', 'bd_n_missing', 'bd_affected_missing', 'bd_response_missing', 'bd_rows_missing',
    'al_standard_missing', 'al_prep_missing', 'al_dose_missing', 'al_response_missing', 'al_rows_missing', 'ds_response_is_missing', 'ds_a_missing', 'ds_b_missing', 'ds_response_missing', 'ds_rows_missing'];
  const asks = code => ASKS.includes(code);
  const plannedAs = (an, pr) => !!pr && pr.ok === true && !!an && pr.analysis === an.id;

  /* ---------------- the picks ---------------- */
  const choiceOf = a => (a && a.flow && a.flow.choice) || {};
  const nameOne = v => (typeof v === 'string' && v.trim() && v.length <= 200 ? v : '');
  const textOne = v => (typeof v === 'string' && v.trim() && v.length <= TYPED_MOST ? v : '');
  const WORDS = { bdKind: ['quantal', 'continuous'], dsResponseIs: ['inhibition', 'viability'] };
  const NAMEP = ['bdDose', 'bdN', 'bdAffected', 'bdResponse', 'alPrep', 'alDose', 'alResponse', 'alStandard', 'dsA', 'dsB', 'dsResponse', 'dsNameA', 'dsNameB'];
  const TEXTP = ['bdBmr', 'bdTyped', 'alTyped', 'dsTyped'], PICKS = NAMEP.concat(TEXTP, Object.keys(WORDS));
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
    const distinct = (j, most) => { const seen = new Set(), out = []; if (j < 0) return out; for (let r = 0; r < t.rows && out.length < most; r++) { const x = spaced(t.cols[j].cells[r] == null ? '' : t.cols[j].cells[r]); if (x && x.length <= 200 && !seen.has(x)) { seen.add(x); out.push(x); } } return out; };
    const lv = { preps: id === 'parallelline' || id === 'sloperatio' ? distinct(at(P.alPrep), 30) : [] };
    return { sheet: { cols, labels }, rows: [], order: [], measure: tr('Response'), unit: '', unitShort: '', groupCol: '', measureCol: '', decimals: 2, others: [], holder: '', test: id, columns, picks: P, levels: lv, one: s.one, many: s.many, unitCol: '' };
  }

  /* ---------------- the "You chose" page ---------------- */
  const rowId = (key, t) => { let h = 5381; for (const ch of key + '|' + t) h = ((h * 33) ^ ch.charCodeAt(0)) >>> 0; return 'bio-chk-' + h.toString(36); };
  const sel = (el, label, field, value, opts, save, blank) => el('p', {}, el('label', { class: 'doeo' }, el('span', { text: label }), ' ',
    el('select', { 'aria-label': label, 'data-field': field, onchange: e => save({ [field]: e.currentTarget.value || null }) },
      [el('option', { value: '', text: blank })].concat(opts.map(([v, t]) => el('option', { value: v, text: t, selected: v === value ? true : null }))))));
  const txtBox = (el, label, field, value, save, eg, rows) => el('p', {}, el('label', { class: 'doeo' }, el('span', { text: label }), el('br'),
    el('textarea', { rows: String(rows || 5), cols: '40', placeholder: eg || null, maxlength: String(TYPED_MOST), 'data-field': field, 'aria-label': label, text: value, onchange: e => { const v = e.currentTarget.value; save({ [field]: v.trim() ? v.slice(0, TYPED_MOST) : null }); } })));
  const numBox = (el, label, field, value, save, eg) => el('p', {}, el('label', { class: 'doeo' }, el('span', { text: label }), ' ',
    el('input', { type: 'text', size: '12', inputmode: 'decimal', maxlength: '60', placeholder: eg || null, 'data-field': field, 'aria-label': label, value: value || '', onchange: e => { const v = e.currentTarget.value.trim(); save({ [field]: v ? v.slice(0, 60) : null }); } })));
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
    if (id === 'benchmark_dose') {
      const used = taken(['bdDose', 'bdN', 'bdAffected', 'bdResponse']), q = P.bdKind === 'quantal', c = P.bdKind === 'continuous';
      more = save => el('div', { 'data-design': 'bmd' },
        sel(el, tr('The response is'), 'bdKind', P.bdKind, [['quantal', tr('a count of subjects affected in each group')], ['continuous', tr('a measurement on each subject')]], save, tr('Choose')),
        numBox(el, tr('Benchmark response (for example 0.1 or 10%)'), 'bdBmr', P.bdBmr, save, q ? '0.1' : '0.05'),
        col(save, tr('Dose column'), 'bdDose', null, used),
        q ? col(save, tr('Subjects in each group'), 'bdN', null, used) : null, q ? col(save, tr('Subjects affected'), 'bdAffected', null, used) : null, c ? col(save, tr('Measurement column'), 'bdResponse', null, used) : null,
        txtBox(el, tr('Or type one line for each group (dose, subjects, affected) or each subject (dose, measurement)'), 'bdTyped', P.bdTyped, save, tr('For example:') + '\n0, 50, 2\n1, 50, 4\n10, 50, 25', 6));
      heads = [tr('Rows from'), tr('Response'), tr('Benchmark response'), q ? tr('Groups') : tr('Subjects')];
      cells = [src(['bdDose', 'bdN', 'bdAffected', 'bdResponse'], ['bdTyped']), q ? tr('Counts') : c ? tr('Measurements') : dash, P.bdBmr || dash, u ? String(u.n) : dash];
    } else if (id === 'drug_synergy') {
      const used = taken(['dsA', 'dsB', 'dsResponse']);
      more = save => el('div', { 'data-design': 'syn' },
        sel(el, tr('The response is the percent'), 'dsResponseIs', P.dsResponseIs, [['inhibition', tr('inhibition (0 for no effect, 100 for full)')], ['viability', tr('viability (100 for no effect)')]], save, tr('Choose')),
        col(save, tr('Dose of the first drug (0 for none)'), 'dsA', null, used), col(save, tr('Dose of the second drug (0 for none)'), 'dsB', null, used), col(save, tr('Response column'), 'dsResponse', null, used),
        numBox(el, tr('Name of the first drug (optional)'), 'dsNameA', P.dsNameA, save), numBox(el, tr('Name of the second drug (optional)'), 'dsNameB', P.dsNameB, save),
        txtBox(el, tr('Or type one line for each well: dose of the first drug, dose of the second drug, response'), 'dsTyped', P.dsTyped, save, tr('For example:') + '\n0, 0, 1.2\n1, 0, 20.5\n0, 5, 31\n1, 5, 58', 6));
      heads = [tr('Rows from'), tr('Response'), tr('Wells')];
      cells = [src(['dsA', 'dsB', 'dsResponse'], ['dsTyped']), P.dsResponseIs === 'inhibition' ? tr('Inhibition') : P.dsResponseIs === 'viability' ? tr('Viability') : dash, u ? String(u.n) : dash];
    } else {
      const used = taken(['alPrep', 'alDose', 'alResponse']), typedOnly = !P.alPrep;
      more = save => el('div', { 'data-design': 'assay' },
        col(save, tr('Preparation column (standard and test)'), 'alPrep', null, used), col(save, tr('Dose column'), 'alDose', null, used), col(save, tr('Response column'), 'alResponse', null, used),
        typedOnly ? numBox(el, tr('Standard preparation, as typed in the lines'), 'alStandard', P.alStandard, save) : sel(el, tr('The standard preparation is'), 'alStandard', P.alStandard, lv.preps.map(w => [w, w]), save, tr('Choose')),
        txtBox(el, tr('Or type one line for each reading: preparation, dose, response'), 'alTyped', P.alTyped, save, tr('For example:') + '\nS, 1, 2.1\nS, 2, 3.4\nT, 1, 2.8\nT, 2, 4.1', 6));
      heads = [tr('Rows from'), tr('Standard'), tr('Preparations'), tr('Readings')];
      cells = [src(['alPrep', 'alDose', 'alResponse'], ['alTyped']), P.alStandard || dash, u ? String(g.preps.length) : dash, u ? String(u.n) : dash];
    }
    const checks = [];
    if (b && !b.ok) { const t = W.TallyEngineAdapter ? W.TallyEngineAdapter.stopWords(b, tr, kit.PL().subj({})) : tr('This cannot be run yet.'); checks.push([false, t, rowId('run', t)]); }
    if (ok) {
      const left = u.leftMissing || 0, t = g.typed ? tr('The rows typed here are used; no datasheet column is read') : tr(id === 'benchmark_dose' ? 'Every row chosen is read as one group or subject' : id === 'drug_synergy' ? 'Every row chosen is read as one well' : 'Every row chosen is read as one reading');
      checks.push([true, t, rowId('src', t)]);
      if (left) checks.push([true, tr('Rows left out for a missing value: {k}', { k: left }), rowId('left', 'l')]);
    }
    return { card: nameOf(id, tr), title: nameOf(id, tr), heads, cells, more, ready: ok, checks };
  }

  /* ---------------- the facts of a result ---------------- */
  function facts(pr, T, unit) { const g = (unit && unit.design) || {}; return { pr, T, unit: unit || {}, g, n: unit && fin(unit.n) ? unit.n : 0, rows: unit && fin(unit.rows) ? unit.rows : 0, left: unit && fin(unit.leftMissing) ? unit.leftMissing : 0 }; }
  function read(p) { const Rs = p.result; return facts(Rs.primary.result, Rs.primary.test, (Rs.handover && Rs.handover.unit) || {}); }
  const tableEl = (el, t, many) => el('table', { class: 'rtab cm' }, (many || t.showTitle) && t.title ? el('caption', { text: t.title }) : null, el('thead', {}, el('tr', {}, t.head.map(h => el('th', { text: h })))),
    el('tbody', {}, t.rows.map(r => el('tr', {}, r.map((c, i) => el(i ? 'td' : 'th', { text: c, class: i ? (/ to /.test(c) ? 'nw ci' : 'nw') : null }))))));
  const checkList = (el, tr, ck) => (ck.length ? [el('h3', { class: 'ckh', text: tr('Checks') }), el('ul', { class: 'chk' }, ck.map(t => el('li', { text: t })))] : []);

  /* ---------------- the figures (shared drawing helpers) ---------------- */
  const esc = s => String(s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f￾￿]|[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g, '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const INK = '#1d2b3a', BLUE = '#0072B2', ORANGE = '#D55E00', GREY = '#8a97a6';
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
  const svgBox = (W, H, body, label) => '<svg viewBox="0 0 ' + W + ' ' + H + '" font-family="Lexend,sans-serif" role="img" aria-label="' + esc(label) + '">' + body + '</svg>';
  const ylab = (H, Tp, B, text) => '<text transform="translate(16 ' + ((Tp + H - B) / 2).toFixed(1) + ') rotate(-90)" text-anchor="middle" font-size="13" fill="' + INK + '">' + esc(R.cap1(text)) + '</text>';
  /* a log axis for doses: decades with their labels; a zero dose has a place of its own at the left */
  function logTicks(lo, hi) { const out = []; for (let e = Math.floor(Math.log10(lo)); e <= Math.ceil(Math.log10(hi)) && out.length < 12; e++) { const v = Math.pow(10, e); if (v >= lo / 1.0001 && v <= hi * 1.0001) out.push(v); } return out; }
  const dnum = v => axisTxt(Number(v.toPrecision(6)));

  /* ---------------- benchmark dose ---------------- */
  const bdQuantal = x => x.pr.response === 'quantal';
  const bdDoseU = x => unitIn(x.g.doseName), bdRespU = x => unitIn(x.g.respName);
  const bdPct = (v, tr) => tr('{p}%', { p: String(Number((v * 100).toPrecision(3))) });
  const bdOk = x => x.pr && x.pr.ok === true && fin(x.pr.bmd) && Array.isArray(x.pr.fitted) && x.pr.fitted.length >= 3 && (bdQuantal(x) ? Array.isArray(x.g.groups) : Array.isArray(x.g.points));
  function bdWords(x, tr) {
    const pr = x.pr, q = bdQuantal(x), u = bdDoseU(x), out = [], ci = hasCi([pr.bmdl, pr.bmdu]);
    const eff = q ? tr('an extra risk of {b}', { b: bdPct(pr.bmr, tr) }) : tr('a {b} change in the mean response from its level without the substance', { b: bdPct(pr.bmr, tr) });
    out.push(ci ? tr('The benchmark dose for {e} is {d}, with a {l}% confidence interval from {lo} to {hi}.', { e: eff, d: withU(sig(pr.bmd, 3), u), l: lvlPct(pr.level), lo: sig(pr.bmdl, 3), hi: withU(sig(pr.bmdu, 3), u) })
      : tr('The benchmark dose for {e} is {d}; its confidence interval is not fully bounded by the data.', { e: eff, d: withU(sig(pr.bmd, 3), u) }));
    out.push(q ? tr('A log-logistic model was fitted to {k} dose groups ({s} subjects).', { k: (x.g.groups || []).length, s: whole(x.g.subjects || 0) }) : tr('A Hill model was fitted to {s} subjects at {k} doses.', { s: whole(x.g.subjects || 0), k: pr.fitted.length }));
    out.push(tr('The lower limit, the BMDL, is the value usually carried forward as the point of departure.'));
    return out;
  }
  function bdChecks(x, tr) {
    const pr = x.pr, out = [], w = pr.warnings || [];
    out.push(tr('Only the {m} model was fitted; averaging several models, which EFSA recommends, and a hybrid benchmark response are not available yet.', { m: bdQuantal(x) ? tr('log-logistic') : tr('Hill') }));
    if (w.includes('bmd_above_highest_dose')) out.push(tr('The benchmark dose lies above the highest dose tested, so it rests on the curve beyond the data.'));
    if (w.includes('bmd_below_lowest_positive_dose')) out.push(tr('The benchmark dose lies below the lowest dose above 0, so it rests on the curve beyond the data.'));
    if (pr.bmdl === null || pr.bmdl === undefined) out.push(tr('The lower limit is not bounded by the data, so none is given.'));
    if (pr.bmdu === null || pr.bmdu === undefined) out.push(tr('The upper limit is not bounded by the data, so none is given.'));
    return out;
  }
  function bdTables(x, tr) {
    const pr = x.pr, q = bdQuantal(x), du = bdDoseU(x), ru = bdRespU(x);
    const t1 = { title: tr('Benchmark dose'), head: [tr('Quantity'), wrap(tr('Dose'), du, tr)], rows: [[tr('BMDL (lower limit)'), fin(pr.bmdl) ? sig(pr.bmdl, 3) : tr('not bounded')], [tr('BMD (estimate)'), sig(pr.bmd, 3)], [tr('BMDU (upper limit)'), fin(pr.bmdu) ? sig(pr.bmdu, 3) : tr('not bounded')]] };
    const t2 = q ? { title: tr('Observed and fitted'), head: [wrap(tr('Dose'), du, tr), tr('Subjects (n)'), tr('Affected (n)'), tr('Observed (%)'), tr('Fitted (%)')], rows: pr.fitted.map(f => [sig(f.dose, 4), String(f.n), String(f.affected), pct(100 * f.affected / f.n), pct(100 * f.expected / f.n)]) }
      : { title: tr('Observed and fitted'), head: [wrap(tr('Dose'), du, tr), tr('Subjects (n)'), wrap(tr('Mean'), ru, tr), wrap(tr('Fitted'), ru, tr)], rows: pr.fitted.map(f => [sig(f.dose, 4), String(f.n), sig(f.mean, 4), sig(f.expected, 4)]) };
    return [t1, t2];
  }
  /* the fitted curve and the level of the benchmark response, from the engine's parameters */
  function bdCurve(x) {
    const p = x.pr.parameters;
    if (bdQuantal(x)) { const a = p.intercept, b = p.slope, g = p.background; return { f: d => (d > 0 ? g + (1 - g) / (1 + Math.exp(-a - b * Math.log(d))) : g), level: g + (1 - g) * x.pr.bmr }; }
    const a = p.background, c = p.maximumChange, h = p.hill, k = p.ed50; return { f: d => (d > 0 ? a + c * Math.pow(d, h) / (Math.pow(k, h) + Math.pow(d, h)) : a), level: a + (c < 0 ? -1 : 1) * x.pr.bmr * Math.abs(a) };
  }
  function bdSvg(x, tr) {
    const pr = x.pr, q = bdQuantal(x), cv = bdCurve(x), W = 480, H = 320, L = 66, Rm = 18, Tp = 14, B = 74, f = pr.fitted;
    const pos = f.map(r => r.dose).filter(d => d > 0), hasZero = f.some(r => r.dose === 0), lo0 = Math.min(...pos, pr.bmdl > 0 ? pr.bmdl : Infinity), hi0 = Math.max(...pos, fin(pr.bmdu) ? pr.bmdu : 0), lo = Math.log10(lo0 / 1.6), hi = Math.log10(hi0 * 1.6);
    const zx = L + 10, x0 = hasZero ? L + 44 : L + 10, px = d => (d <= 0 ? zx : x0 + (Math.log10(d) - lo) / (hi - lo) * (W - Rm - x0));
    const pts = q ? f.map(r => ({ d: r.dose, y: 100 * r.affected / r.n })) : (x.g.points || []).map(r => ({ d: r.dose, y: r.response }));
    const cvY = d => (q ? 100 * cv.f(d) : cv.f(d)), lvl = q ? 100 * cv.level : cv.level;
    const ys = pts.map(r => r.y).concat([lvl]); for (let i = 0; i <= 40; i++) ys.push(cvY(Math.pow(10, lo + (hi - lo) * i / 40)));
    let y0 = Math.min(...ys), y1 = Math.max(...ys); if (q) { y0 = Math.min(0, y0); y1 = Math.max(100 * 0 + y1, 1); } const pad = (y1 - y0) * 0.06 || 1, ya = q ? Math.max(0, y0 - pad) : y0 - pad, yb = y1 + pad, py = v => Tp + (H - Tp - B) * (1 - (v - ya) / (yb - ya));
    let s = '<line x1="' + L + '" x2="' + L + '" y1="' + Tp + '" y2="' + (H - B) + '" stroke="' + INK + '"/><line x1="' + L + '" x2="' + (W - Rm) + '" y1="' + (H - B) + '" y2="' + (H - B) + '" stroke="' + INK + '"/>';
    for (const t of ticks(ya, yb)) s += '<line x1="' + (L - 5) + '" x2="' + L + '" y1="' + py(t).toFixed(1) + '" y2="' + py(t).toFixed(1) + '" stroke="' + INK + '"/>' + T(L - 8, py(t) + 4, axisTxt(t), ' text-anchor="end"');
    for (const t of logTicks(Math.pow(10, lo), Math.pow(10, hi))) s += '<line x1="' + px(t).toFixed(1) + '" x2="' + px(t).toFixed(1) + '" y1="' + (H - B) + '" y2="' + (H - B + 5) + '" stroke="' + INK + '"/>' + T(px(t), H - B + 19, dnum(t), ' text-anchor="middle"');
    if (hasZero) s += '<line x1="' + zx + '" x2="' + zx + '" y1="' + (H - B) + '" y2="' + (H - B + 5) + '" stroke="' + INK + '"/>' + T(zx, H - B + 19, '0', ' text-anchor="middle"');
    s += '<line x1="' + L + '" x2="' + (W - Rm) + '" y1="' + py(lvl).toFixed(1) + '" y2="' + py(lvl).toFixed(1) + '" stroke="' + GREY + '" stroke-dasharray="4 3" data-level="' + lvl + '"/>';
    for (const [v, k, dash] of [[pr.bmdl, 'bmdl', ' stroke-dasharray="5 3"'], [pr.bmd, 'bmd', ''], [pr.bmdu, 'bmdu', ' stroke-dasharray="5 3"']]) if (fin(v) && v > 0) s += '<line x1="' + px(v).toFixed(1) + '" x2="' + px(v).toFixed(1) + '" y1="' + Tp + '" y2="' + (H - B) + '" stroke="' + ORANGE + '" stroke-width="' + (k === 'bmd' ? 2.2 : 1.4) + '"' + dash + ' data-' + k + '="' + v + '"/>';
    let d = ''; for (let i = 0; i <= 120; i++) { const dd = Math.pow(10, lo + (hi - lo) * i / 120); d += (i ? 'L' : 'M') + px(dd).toFixed(1) + ',' + py(cvY(dd)).toFixed(1); }
    s += '<path d="' + d + '" fill="none" stroke="' + BLUE + '" stroke-width="2"/>';
    pts.forEach((r, i) => { const jit = q ? 0 : ((i * 37) % 11 - 5) / 5 * 5; s += '<circle cx="' + (px(r.d) + jit).toFixed(1) + '" cy="' + py(r.y).toFixed(1) + '" r="' + (q ? 4.5 : 3.2) + '" fill="' + BLUE + '" fill-opacity="0.75" stroke="#fff" data-dose="' + r.d + '" data-y="' + r.y + '"/>'; });
    s += T((L + W - Rm) / 2, H - 8, R.cap1(wrap(tr('Dose'), bdDoseU(x), tr)), ' text-anchor="middle"') + ylab(H, Tp, B, q ? tr('Subjects affected (%)') : wrap(tr('Response'), bdRespU(x), tr));
    return svgBox(W, H, s, tr('Dose response curve with the benchmark dose and its limits'));
  }
  const bdCap = (x, tr) => (bdQuantal(x) ? tr('Share of subjects affected at each dose (dots; {k} groups, {s} subjects), the fitted log-logistic curve (line), the benchmark response (dashed horizontal line), and the BMD (solid) with its limits BMDL and BMDU (dashed verticals). Dose on a log scale; the dose 0 is at the left.', { k: (x.g.groups || []).length, s: whole(x.g.subjects || 0) })
    : tr('Measurement of each subject (dots; {s} subjects), the fitted Hill curve (line), the benchmark response (dashed horizontal line), and the BMD (solid) with its limits BMDL and BMDU (dashed verticals). Dose on a log scale; the dose 0 is at the left.', { s: whole(x.g.subjects || 0) }));

  /* ---------------- parallel-line and slope-ratio assays ---------------- */
  const alPar = x => x.T === 'parallelline';
  const alStd = x => String(x.pr.standard), alTest = x => String(x.pr.test);
  const alOk = x => x.pr && x.pr.ok === true && fin(x.pr.potency) && Array.isArray(x.g.points) && x.g.points.length >= 4;
  const alDoseU = x => unitIn(x.g.doseName), alRespU = x => unitIn(x.g.respName);
  const alCheckSet = x => (alPar(x) ? [['regression', 'Regression', 'regression'], ['parallelism', 'Parallelism', 'nonParallelism'], ['linearity', 'Linearity', 'nonLinearity']] : [['regression', 'Regression', 'regression'], ['intersection', 'Common intercept', 'intersection'], ['linearity', 'Linearity', 'nonLinearity']]);
  const alTests = x => (alPar(x) ? x.pr.anova : x.pr.tests) || {};
  function alWords(x, tr) {
    const pr = x.pr, out = [], s = alStd(x), t = alTest(x), ci = hasCi(pr.limits), lv = lvlPct(pr.level), r = pr.potency;
    const how = alPar(x) ? tr('parallel-line assay') : tr('slope-ratio assay');
    if (r > 1) out.push(tr('Preparation {t} is {r} times as potent as the standard {s}.', { t, r: sig(r, 3), s })); else if (r < 1) out.push(tr('Preparation {t} is {r} times as potent as the standard {s}, so weaker.', { t, r: sig(r, 3), s })); else out.push(tr('Preparation {t} is as potent as the standard {s}.', { t, s }));
    out.push(ci ? tr('The {l}% confidence interval is from {lo} to {hi} (Fieller), from a {h} on {n} readings.', { l: lv, lo: sig(pr.limits[0], 3), hi: sig(pr.limits[1], 3), h: how, n: whole(pr.n) })
      : tr('The {l}% confidence interval is not given, because the slope is too uncertain for Fieller limits (from a {h} on {n} readings).', { l: lv, h: how, n: whole(pr.n) }));
    const failed = alCheckSet(x).filter(c => pr.validity && pr.validity[c[0]] === 'failed');
    out.push(failed.length ? tr('The assay failed {k}, so the potency should not be relied on.', { k: failed.map(c => tr(c[1]).toLowerCase()).join(' and ') }) : tr('The assay passed its validity checks.'));
    return out;
  }
  function alChecks(x, tr) {
    const pr = x.pr, out = [], w = pr.warnings || [];
    if (w.includes('non_parallelism_significant')) out.push(tr('The lines are not parallel, so one potency does not describe the two preparations.'));
    if (w.includes('lines_do_not_meet_at_dose_0')) out.push(tr('The lines do not meet at dose 0, so one common intercept does not fit.'));
    if (w.includes('non_linearity_significant')) out.push(tr('The response is not a straight line in the doses used.'));
    if (w.includes('regression_not_significant')) out.push(tr('The response does not change clearly with dose.'));
    return out;
  }
  function alTables(x, tr) {
    const pr = x.pr, ts = alTests(x), df = pr.residual ? pr.residual.df : null;
    const t1 = { title: tr('Relative potency'), head: [tr('Test to standard'), tr('Estimate'), tr('{l}% CI', { l: lvlPct(pr.level) })], rows: [[alTest(x) + ' / ' + alStd(x), sig(pr.potency, 3), hasCi(pr.limits) ? sig(pr.limits[0], 3) + ' ' + tr('to') + ' ' + sig(pr.limits[1], 3) : tr('not given')]] };
    const t2 = { title: tr('Validity checks'), head: [tr('Check'), tr('F'), tr('df'), tr('P'), tr('Result')], rows: alCheckSet(x).map(c => { const e = ts[c[2]] || {}; return [tr(c[1]), sig(e.F, 3), (e.df === undefined ? '' : e.df) + ', ' + df, pfm(e.p), pr.validity && pr.validity[c[0]] === 'passed' ? tr('Passed') : tr('Failed')]; }) };
    return [t1, t2];
  }
  function alLines(x) {
    const pts = x.g.points, pr = x.pr, par = alPar(x), xf = d => (par ? Math.log(d) : d), out = {};
    for (const p of [alStd(x), alTest(x)]) {
      const q = pts.filter(r => r.prep === p), mx = q.reduce((s, r) => s + xf(r.dose), 0) / q.length, my = q.reduce((s, r) => s + r.response, 0) / q.length;
      out[p] = par ? { slope: pr.slope.common, at: [mx, my] } : { slope: p === alStd(x) ? pr.slope.standard : pr.slope.test, at: [0, pr.intercept] };
    }
    return out;
  }
  function alSvg(x, tr) {
    const pts = x.g.points, par = alPar(x), xf = d => (par ? Math.log(d) : d), W = 480, H = 320, L = 66, Rm = 18, Tp = 14, B = 66, lines = alLines(x), names = [alStd(x), alTest(x)], col = { [names[0]]: BLUE, [names[1]]: ORANGE };
    const xs = pts.map(r => xf(r.dose)), x0 = par ? Math.min(...xs) : 0, x1 = Math.max(...xs), xp = (x1 - x0) * 0.06 || 1, xa = x0 - (par ? xp : 0), xb = x1 + xp, px = v => L + (v - xa) / (xb - xa) * (W - L - Rm);
    const yl = pts.map(r => r.response); for (const n of names) for (const v of [xa, xb]) yl.push(lines[n].at[1] + lines[n].slope * (v - lines[n].at[0]));
    const ya0 = Math.min(...yl), yb0 = Math.max(...yl), yp = (yb0 - ya0) * 0.06 || 1, ya = ya0 - yp, yb = yb0 + yp, py = v => Tp + (H - Tp - B) * (1 - (v - ya) / (yb - ya));
    let s = '<line x1="' + L + '" x2="' + L + '" y1="' + Tp + '" y2="' + (H - B) + '" stroke="' + INK + '"/><line x1="' + L + '" x2="' + (W - Rm) + '" y1="' + (H - B) + '" y2="' + (H - B) + '" stroke="' + INK + '"/>';
    for (const t of ticks(ya, yb)) s += '<line x1="' + (L - 5) + '" x2="' + L + '" y1="' + py(t).toFixed(1) + '" y2="' + py(t).toFixed(1) + '" stroke="' + INK + '"/>' + T(L - 8, py(t) + 4, axisTxt(t), ' text-anchor="end"');
    const doses = [...new Set(pts.map(r => r.dose))].sort((a, b) => a - b), dt = par ? doses : ticks(0, x1);
    for (const d of (dt.length > 8 ? dt.filter((v, i) => i % Math.ceil(dt.length / 8) === 0) : dt)) s += '<line x1="' + px(xf(d)).toFixed(1) + '" x2="' + px(xf(d)).toFixed(1) + '" y1="' + (H - B) + '" y2="' + (H - B + 5) + '" stroke="' + INK + '"/>' + T(px(xf(d)), H - B + 19, dnum(d), ' text-anchor="middle"');
    for (const n of names) { const l = lines[n], ya1 = l.at[1] + l.slope * (xa - l.at[0]), yb1 = l.at[1] + l.slope * (xb - l.at[0]); s += '<line x1="' + px(xa).toFixed(1) + '" x2="' + px(xb).toFixed(1) + '" y1="' + py(ya1).toFixed(1) + '" y2="' + py(yb1).toFixed(1) + '" stroke="' + col[n] + '" stroke-width="2" data-prep="' + esc(n) + '" data-slope="' + l.slope + '"/>'; }
    pts.forEach((r, i) => { const jit = ((i * 37) % 11 - 5) / 5 * 3; s += '<circle cx="' + (px(xf(r.dose)) + jit).toFixed(1) + '" cy="' + py(r.response).toFixed(1) + '" r="3.8" fill="' + (col[r.prep] || INK) + '" fill-opacity="0.75" stroke="#fff" data-prep="' + esc(r.prep) + '" data-dose="' + r.dose + '" data-y="' + r.response + '"/>'; });
    names.forEach((n, i) => { s += '<circle cx="' + (L + 14 + i * 120) + '" cy="' + (H - 14) + '" r="5" fill="' + col[n] + '"/>' + T(L + 24 + i * 120, H - 10, cut(n, 14), ''); });
    s += T((L + W - Rm) / 2 + 40, H - 10, R.cap1(wrap(tr('Dose'), par ? [alDoseU(x), tr('log scale')].filter(Boolean).join(', ') : alDoseU(x), tr)), ' text-anchor="middle"') + ylab(H, Tp, B, wrap(tr('Response'), alRespU(x), tr));
    return svgBox(W, H, s, par ? tr('Response against log dose for the standard and the test preparation, with the fitted parallel lines') : tr('Response against dose for the standard and the test preparation, with the fitted lines of a common intercept'));
  }
  const alCap = (x, tr) => tr('Readings of the standard {s} and the test {t} (dots; {n} readings) and the {w}.', { s: alStd(x), t: alTest(x), n: whole(x.n), w: alPar(x) ? tr('fitted parallel lines on the logarithm of the dose') : tr('fitted lines with one common intercept') });

  /* ---------------- drug synergy ---------------- */
  const dsMethods = [['bliss', 'Bliss'], ['hsa', 'Highest single agent'], ['loewe', 'Loewe'], ['zip', 'ZIP']];
  const dsOk = x => x.pr && x.pr.ok === true && Array.isArray(x.pr.cells) && x.pr.cells.length >= 1 && x.pr.summary && Array.isArray(x.pr.dosesA) && Array.isArray(x.pr.dosesB);
  const dsNames = x => ({ a: x.g.nameA || bare(x.g.aName) || 'Drug A', b: x.g.nameB || bare(x.g.bName) || 'Drug B', ua: unitIn(x.g.aName), ub: unitIn(x.g.bName) });
  const dsScore = (c, m) => (c[m] && fin(c[m].score) ? c[m].score : null);
  function dsWords(x, tr) {
    const pr = x.pr, S = pr.summary, nm = dsNames(x), out = [], n = pr.cells.length, ms = dsMethods.filter(m => S[m[0]] && fin(S[m[0]].mean));
    const bl = S.bliss && fin(S.bliss.mean) ? S.bliss.mean : null;
    out.push(bl === null ? tr('Across {n} combinations of {a} and {b}, no Bliss score could be worked out.', { n, a: nm.a, b: nm.b })
      : tr(bl >= 0 ? 'Across {n} combinations of {a} and {b}, the observed response is on average {m} percentage points above the Bliss expectation.' : 'Across {n} combinations of {a} and {b}, the observed response is on average {m} percentage points below the Bliss expectation.', { n, a: nm.a, b: nm.b, m: fx(Math.abs(bl), 1) }));
    const hi = ms.filter(m => S[m[0]].mean > 0).length, lo = ms.filter(m => S[m[0]].mean < 0).length;
    out.push(hi === ms.length ? tr('All {k} reference models give a mean score above 0: on average the combinations did better than each model of no interaction expects.', { k: ms.length }) : lo === ms.length ? tr('All {k} reference models give a mean score below 0: on average the combinations did worse than each model of no interaction expects.', { k: ms.length }) : tr('The reference models do not agree on whether the drugs act together above or below expectation.'));
    return out;
  }
  function dsChecks(x, tr) {
    const pr = x.pr, S = pr.summary, out = [tr('A score is a difference from a model of no interaction, not a tested effect; no P value or interval is given.')], w = pr.warnings || [];
    for (const m of dsMethods) if (S[m[0]] && S[m[0]].cells < pr.cells.length) out.push(tr('{m} could not be worked out for {k} of the {n} combinations, which are left blank.', { m: tr(m[1]), k: pr.cells.length - S[m[0]].cells, n: pr.cells.length }));
    if (w.includes('monotherapy_fit_failed')) out.push(tr('A curve could not be fitted to one drug alone, so the Loewe and ZIP scores are not given.'));
    return out;
  }
  function dsTables(x, tr) {
    const pr = x.pr, S = pr.summary;
    return [{ title: tr('Synergy scores'), head: [tr('Reference model'), tr('Mean score (points)'), tr('Combinations (n)')], rows: dsMethods.map(m => [tr(m[1]), S[m[0]] && fin(S[m[0]].mean) ? fx(S[m[0]].mean, 2) : tr('not given'), String(S[m[0]] ? S[m[0]].cells : 0)]) }];
  }
  function dsSvg(x, tr) {
    const pr = x.pr, nm = dsNames(x), da = pr.dosesA.filter(v => v > 0), db = pr.dosesB.filter(v => v > 0), W = 520, H = 488, L = 54, Tp = 24, pw = 210, ph = 150, gx = 36, gy = 44, cw = pw / da.length, ch = ph / db.length;
    let mx = 0; for (const c of pr.cells) for (const m of dsMethods) { const v = dsScore(c, m[0]); if (v !== null) mx = Math.max(mx, Math.abs(v)); } mx = mx || 1;
    const col = v => { const t = Math.min(1, Math.abs(v) / mx), c0 = v >= 0 ? [213, 94, 0] : [0, 114, 178]; return 'rgb(' + c0.map((k, i) => Math.round(255 + (k - 255) * t)).join(',') + ')'; };
    let s = '';
    dsMethods.forEach((m, k) => {
      const ox = L + (k % 2) * (pw + gx), oy = Tp + Math.floor(k / 2) * (ph + gy + 18);
      s += T(ox, oy - 8, tr(m[1]), ' font-weight="600"', 13);
      for (const c of pr.cells) { const i = da.indexOf(c.doseA), j = db.indexOf(c.doseB); if (i < 0 || j < 0) continue; const v = dsScore(c, m[0]), cx = ox + i * cw, cy = oy + (db.length - 1 - j) * ch;
        s += '<rect x="' + cx.toFixed(1) + '" y="' + cy.toFixed(1) + '" width="' + (cw - 1).toFixed(1) + '" height="' + (ch - 1).toFixed(1) + '" fill="' + (v === null ? '#e9edf1' : col(v)) + '" data-method="' + m[0] + '" data-a="' + c.doseA + '" data-b="' + c.doseB + (v === null ? '' : '" data-score="' + v) + '"/>'; }
      da.forEach((v, i) => { if (da.length <= 6 || i % 2 === 0) s += T(ox + (i + 0.5) * cw, oy + ph + 13, dnum(v), ' text-anchor="middle"', 10); });
      db.forEach((v, j) => { if (db.length <= 6 || j % 2 === 0) s += T(ox - 4, oy + (db.length - 1 - j + 0.5) * ch + 3, dnum(v), ' text-anchor="end"', 10); });
    });
    s += T(L + pw + gx / 2, Tp + 2 * ph + gy + 18 + 40, R.cap1(wrap(nm.a, nm.ua, tr)), ' text-anchor="middle"') + '<text transform="translate(12 ' + (Tp + ph) + ') rotate(-90)" text-anchor="middle" font-size="13" fill="' + INK + '">' + esc(R.cap1(wrap(nm.b, nm.ub, tr))) + '</text>';
    const bx = L + 40, by = H - 36, bw = 260;
    for (let i = 0; i < 40; i++) { const v = -mx + 2 * mx * i / 39; s += '<rect x="' + (bx + i * bw / 40).toFixed(1) + '" y="' + by + '" width="' + (bw / 40 + 0.5).toFixed(1) + '" height="10" fill="' + col(v) + '"/>'; }
    s += T(bx, by + 22, fx(-mx, 1), ' text-anchor="middle"', 11) + T(bx + bw / 2, by + 22, '0', ' text-anchor="middle"', 11) + T(bx + bw, by + 22, fx(mx, 1), ' text-anchor="middle"', 11) + T(bx + bw + 14, by + 9, tr('Score (points)'), '', 11);
    return svgBox(W, H, s, tr('Synergy score of each combination of the two drugs under four reference models'));
  }
  const dsCap = (x, tr) => { const nm = dsNames(x); return tr('Observed response minus the response expected with no interaction, for each of {n} combinations of {a} and {b} (percentage points; above 0 is synergy, below 0 antagonism), under four reference models on one colour scale. Grey cells could not be worked out. Doses on a rank scale.', { n: x.pr.cells.length, a: nm.a, b: nm.b }); };

  /* one record of what each test shows: words, tables, checks, the figure and its caption */
  const KIND = {
    benchmark_dose: { words: bdWords, tables: bdTables, checks: bdChecks, ok: bdOk, svg: bdSvg, cap: bdCap },
    parallelline: { words: alWords, tables: alTables, checks: alChecks, ok: alOk, svg: alSvg, cap: alCap },
    sloperatio: { words: alWords, tables: alTables, checks: alChecks, ok: alOk, svg: alSvg, cap: alCap },
    drug_synergy: { words: dsWords, tables: dsTables, checks: dsChecks, ok: dsOk, svg: dsSvg, cap: dsCap },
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
    if (x.T === 'benchmark_dose') return [[tr('Model'), bdQuantal(x) ? tr('log-logistic, extra risk') : tr('Hill, relative deviation')], [tr('Benchmark response'), bdPct(pr.bmr, tr)], [tr('Interval level'), tr('{l}%', { l: lvlPct(pr.level) })], [tr('Log-likelihood'), fx(pr.logLikelihood, 2)], [tr('AIC'), fx(pr.aic, 2)]]
      .concat(bdQuantal(x) ? [[tr('Background'), sig(pr.parameters.background, 3)], [tr('Intercept'), sig(pr.parameters.intercept, 3)], [tr('Slope on ln dose'), sig(pr.parameters.slope, 3)]]
        : [[tr('Response without the substance'), sig(pr.parameters.background, 3)], [tr('Largest change'), sig(pr.parameters.maximumChange, 3)], [tr('Hill exponent'), sig(pr.parameters.hill, 3)], [tr('Dose at half the change'), sig(pr.parameters.ed50, 3)], [tr('Residual SD'), sig(pr.parameters.sd, 3)]]);
    if (x.T === 'drug_synergy') return [[tr('Response'), x.g.responseIs === 'viability' ? tr('percent viability, turned into percent inhibition (100 minus viability)') : tr('percent inhibition')], [tr('Combinations'), String(pr.cells.length)]];
    const df = pr.residual ? pr.residual.df : '';
    const rows = [[tr('Standard'), alStd(x)], [tr('Test'), alTest(x)], [tr('Residual mean square'), sig(pr.residual.ms, 3)], [tr('Residual df'), String(df)]];
    return alPar(x) ? rows.concat([[tr('Common slope'), sig(pr.slope.common, 3)], [tr('Standard error of the slope'), sig(pr.slope.se, 3)], [tr('Log potency'), sig(pr.logPotency, 3)]])
      : rows.concat([[tr('Common intercept'), sig(pr.intercept, 3)], [tr('Slope of the standard'), sig(pr.slope.standard, 3)], [tr('Slope of the test'), sig(pr.slope.test, 3)]]);
  }

  /* ---------------- the Result page ---------------- */
  function view(p, kit) {
    const { el, tr } = kit, x = read(p), ts = tablesOf(x, tr), ck = cautions(x, tr);
    return { words: wordsOf(x, tr), table: el('div', {}, ...ts.map(t => tableEl(el, t, ts.length > 1)), ...checkList(el, tr, ck)), figure: figure(x, kit) };
  }
  const HOW = {
    benchmark_dose: 'The benchmark dose is the dose at which the fitted curve reaches the benchmark response: for counts an extra risk (P(d) − P(0)) / (1 − P(0)) on a log-logistic curve P(d) = g + (1 − g) / (1 + exp(−a − b ln d)); for measurements a relative deviation from the level without the substance on a Hill curve; the limits BMDL and BMDU are where the profile likelihood falls by half the chi-square quantile of one degree of freedom (EFSA 2022; Crump 1984; Slob 2002); one model is fitted and none is averaged',
    parallelline: 'The responses of the standard and the test are fitted by straight lines of a common slope on the natural logarithm of the dose; the relative potency is the dose of the standard over the dose of the test for the same response, exp(difference of the intercepts / common slope), with Fieller limits; the analysis of variance of the preparations, regression, parallelism and linearity takes its error from the replicates at each dose (Finney 1978)',
    sloperatio: 'The responses of the standard and the test are fitted by straight lines on the dose with one common intercept; the relative potency is the slope of the test over the slope of the standard, with Fieller limits; the analysis of variance of the regression, the common intercept and linearity takes its error from the replicates at each dose (Finney 1978)',
    drug_synergy: 'For each pair of doses with both drugs above 0 the observed response is compared with the response expected under Bliss independence (yA + yB − yA yB / 100), the highest single agent (the larger of yA and yB), Loewe additivity (a / xA + b / xB = 1 on the fitted four-parameter curves) and ZIP (the curves of one drug at each dose of the other, fitted with the lower plateau at the effect of that dose alone and the upper plateau at 100); the score is observed minus expected, so above 0 is synergy and below 0 antagonism' };
  const UNIT = { benchmark_dose: 'Group', parallelline: 'Reading', sloperatio: 'Reading', drug_synergy: 'Well' };
  function details(p, kit) {
    const { el, tr, trn, kv } = kit, x = read(p), g = x.g, id = x.T, ck = cautions(x, tr), data = [], rows = [[tr('Method'), tr(HOW[id])], [tr('Rows from'), g.typed ? tr('typed here') : tr('the datasheet')]];
    const more = (k, noun) => (k > MOST_ROWS ? [el('p', { class: 'later-note', text: tr('The first {m} of {k} {w} are listed.', { m: MOST_ROWS, k: whole(k), w: noun }) })] : []);
    if (id === 'benchmark_dose') {
      const q = bdQuantal(x);
      data.push(el('h3', { text: q ? tr('Dose groups') : tr('Subjects') }), tableEl(el, q ? { head: [wrap(tr('Dose'), bdDoseU(x), tr), tr('Subjects (n)'), tr('Affected (n)')], rows: g.groups.slice(0, MOST_ROWS).map(r => [sig(r.dose, 4), String(r.n), String(r.affected)]) }
        : { head: [wrap(tr('Dose'), bdDoseU(x), tr), wrap(tr('Measurement'), bdRespU(x), tr)], rows: g.points.slice(0, MOST_ROWS).map(r => [sig(r.dose, 4), sig(r.response, 4)]) }, false), ...more(q ? g.groups.length : g.points.length, q ? tr('groups') : tr('subjects')));
      rows.push([tr('Benchmark response'), bdPct(x.pr.bmr, tr)]);
    } else if (id === 'drug_synergy') {
      const nm = dsNames(x), W = (c, m) => { const v = c[m]; return v && fin(v.expected) ? sig(v.expected, 4) + ' / ' + fx(v.score, 2) : '' };
      data.push(el('h3', { text: tr('Wells') }), tableEl(el, { head: [wrap(nm.a, nm.ua, tr), wrap(nm.b, nm.ub, tr), tr('Response (%)')], rows: g.rows.slice(0, MOST_ROWS).map(r => [sig(r.doseA, 4), sig(r.doseB, 4), sig(g.responseIs === 'viability' ? 100 - r.response : r.response, 4)]) }, false), ...more(g.rows.length, tr('wells')));
      data.push(el('h3', { text: tr('Each combination') }), tableEl(el, { head: [wrap(nm.a, nm.ua, tr), wrap(nm.b, nm.ub, tr), tr('Observed (%)')].concat(dsMethods.map(m => tr(m[1]) + ' ' + tr('expected / score'))), rows: x.pr.cells.slice(0, MOST_ROWS).map(c => [sig(c.doseA, 4), sig(c.doseB, 4), sig(c.observed, 4)].concat(dsMethods.map(m => W(c, m[0])))) }, false));
    } else {
      data.push(el('h3', { text: tr('Readings') }), tableEl(el, { head: [tr('Preparation'), wrap(tr('Dose'), alDoseU(x), tr), wrap(tr('Response'), alRespU(x), tr)], rows: g.points.slice(0, MOST_ROWS).map(r => [cut(r.prep, 30), sig(r.dose, 4), sig(r.response, 4)]) }, false), ...more(g.points.length, tr('readings')));
      const ts = alTests(x); rows.push([tr('Analysis of variance'), alCheckSet(x).map(c => tr(c[1]) + ' F = ' + sig((ts[c[2]] || {}).F, 3)).join('; ')]);
    }
    return { died: false, unit: tr(UNIT[id]), data, test: [el('h3', { text: tr('Method') }), kv(rows), el('h3', { text: tr('Estimate') }), kv(estRows(x, tr))].concat(ck.length ? [el('h3', { text: tr('Checks') }), el('ul', { class: 'chk' }, ck.map(t => el('li', { text: t })))] : []),
      analysed: id === 'benchmark_dose' ? trn(x.n, '1 row', '{n} rows') : id === 'drug_synergy' ? trn(x.n, '1 well', '{n} wells') : trn(x.n, '1 reading', '{n} readings'),
      entered: fin(x.unit.rows) ? trn(x.unit.rows + x.left, '1 row', '{n} rows') : undefined };
  }

  /* ---------------- the report ---------------- */
  function ofReport(c, kit) { const m = c.measures[0], r = kit.R(c, m); return Object.assign(facts(r.primary.result, r.primary.test, r.unit || {}), { mm: m }); }
  const wrapHead = h => String(h).split(' ').reduce((ls, w) => { const l = ls[ls.length - 1]; if (l && (l + ' ' + w).length <= 18) ls[ls.length - 1] = l + ' ' + w; else ls.push(w); return ls; }, []).join('\n');
  const NOUN = { benchmark_dose: ['row', 'rows'], parallelline: ['reading', 'readings'], sloperatio: ['reading', 'readings'], drug_synergy: ['well', 'wells'] };
  const reportDoc = {
    unitWords(c, kit) { const n = NOUN[c.test]; return n ? { one: kit.tr(n[0]), many: kit.tr(n[1]) } : {}; },
    methodSentence(c, kit, version) {
      const tr = kit.tr, v = { t: version }, id = c.test;
      const s = { benchmark_dose: [tr('The benchmark dose was calculated in Tally {t}.', v), tr('The benchmark dose was calculated in Tally.')],
        parallelline: [tr('Relative potency was estimated from a parallel-line assay in Tally {t}.', v), tr('Relative potency was estimated from a parallel-line assay in Tally.')],
        sloperatio: [tr('Relative potency was estimated from a slope-ratio assay in Tally {t}.', v), tr('Relative potency was estimated from a slope-ratio assay in Tally.')],
        drug_synergy: [tr('Drug synergy was scored in Tally {t}.', v), tr('Drug synergy was scored in Tally.')] }[id] || ['', ''];
      return version ? s[0] : s[1];
    },
    results(c, kit) {
      const { tr } = kit, x = ofReport(c, kit), ts = tablesOf(x, tr), notes = cautions(x, tr);
      return { tables: ts.map(t => ({ title: t.title, columns: t.head.map(wrapHead), rows: t.rows })), paragraphs: [kit.bound(wordsOf(x, tr).join(' '))].concat(notes, [tr('How the test was chosen, the checks and the methods are in the supplementary information.')]), screenOnly: [notes.length + 1] };
    },
    unitSentence(c, kit) {
      const tr = kit.tr, id = c.test;
      return id === 'benchmark_dose' ? tr('Each dose group, or each subject, counted once in the model.') : id === 'drug_synergy' ? tr('Each well was one reading; the readings of a dose pair were averaged before it was scored.') : tr('Each reading was one independent unit at its preparation and dose.');
    },
    question(c, kit) { const tr = kit.tr; return { benchmark_dose: tr('Which dose gives the chosen small effect, and how well the data fix it'), parallelline: tr('How potent the test preparation is relative to the standard, and whether the assay is valid'),
      sloperatio: tr('How potent the test preparation is relative to the standard, and whether the assay is valid'), drug_synergy: tr('Whether the two drugs together act above or below what a model of no interaction expects') }[c.test] || ''; },
    groupsUnit(c, kit) {
      const x = ofReport(c, kit), tr = kit.tr;
      return x.T === 'benchmark_dose' ? (bdQuantal(x) ? tr('{k} dose groups, {s} subjects', { k: (x.g.groups || []).length, s: whole(x.g.subjects || 0) }) : tr('{s} subjects', { s: whole(x.g.subjects || 0) }))
        : x.T === 'drug_synergy' ? tr('{w} in a grid of {a} by {b} doses', { w: cnt(x.n, '1 well', '{n} wells', tr), a: (x.pr.dosesA || []).length, b: (x.pr.dosesB || []).length }) : tr('{r} on 2 preparations', { r: cnt(x.n, '1 reading', '{n} readings', tr) });
    },
    methodsFirst(c, kit) { const x = ofReport(c, kit), tr = kit.tr; return kit.rich('{t}', { t: tr('The analysis used {k}.', { k: cnt(x.rows || x.n, '1 row', '{n} rows', tr) }) }); },
    usedSentence(c, kit) { const x = ofReport(c, kit); return x.left ? kit.tr('Rows with all the values chosen were used: {n}.', { n: x.rows }) : kit.tr('Every row with all the values chosen was used.'); },
    missingLine(c, kit) { const x = ofReport(c, kit); return x.left ? kit.tr('Rows left out because a value was missing: {k}; nothing was filled in or estimated.', { k: x.left }) : kit.tr('None: every row had all the values chosen, and all were used.'); },
    figure(c, kit) { const x = ofReport(c, kit); return { label: kit.tr('Figure 1.'), caption: drawable(x) ? capOf(x, kit.tr) : kit.tr('No figure could be drawn.') }; },
    methodName(c, { tr }) { return nameOf(c.test, tr); },
    testRow(c, kit) { return kit.tr(HOW[ofReport(c, kit).T]); },
    checkRows(c, kit) {
      const { tr, row } = kit, x = ofReport(c, kit);
      return [row(tr('Independence'), x.T === 'drug_synergy' ? tr('The wells are taken as independent of each other') : tr('The readings are taken as independent of each other'))].concat(cautions(x, tr).map(t => row(tr('Caution'), t)));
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

  R.register({ id: 'bioassay', tests: TESTS, names: NAMES, fits, runs, view, details, input, perUnit, plans, named, planWords, planCompares, planCount, plannedAs, asks, gather, screen, reportDoc, listOnly: true, unitOfPlan: true, shapes: { bdCurve, alLines } });
})(typeof window !== 'undefined' ? window : globalThis);
