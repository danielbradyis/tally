/* Tally datasheet checks (job stats-g1-s4, 9 Dec 2026; catalogue rows 1.14 to 1.17): checks and summaries of the datasheet itself, not tests.
   Chosen in the Descriptives menu of the bar above the sheet (quick.js DESC, ids sheet:*); shown in the pane beside the sheet, on the Result,
   Figures and Report pages, hooked in as Descriptives is (descriptives.js).
     sheet:rules   Impossible-value rules: per column a minimum, maximum, whole numbers, allowed values; the cells that break one are listed,
                   none removed (engine impossible_values). The rules are kept on the plan with their SHA-256 (engine seal_value_rules: RFC 8785
                   text) and sealed with it (plan-seal.js); a sealed plan's rules cannot be changed.
     sheet:checks  Data checks: first digits against Benford's law with its figure, last digits, repeated values, copied columns (engine data_checks).
     sheet:limits  Detection limits: a cell written "<0.5" (also "< 0.5", "<=0.5", the sign U+2264) is a value below the limit 0.5, left-censored,
                   never 0, the limit or missing; Kaplan-Meier for left-censored data with robust ROS beside it (engine nondetects).
     sheet:multi   Multiple-response sets: the columns that form one set; responses and percentages of responses and of cases (engine multiple_response).
   Cells left out: as the main table (result.js gather): a wide unpaired sheet by cell, every other layout by row; a cell marked out or died is
   always left out. Columns are never pooled: each column, and each group of a chosen group column, is its own summary.
   Every number is the engine's; every text from the sheet reaches the page as text only (UI.el) or through Charts.esc in the figure.
   MIT License, Copyright (c) 2026 Daniel Brady. */
(function (root) {
  'use strict';
  const T = () => root.TALLY_T || { tr: (s, v) => String(s).replace(/\{(\w+)\}/g, (m, k) => (v && v[k] !== undefined ? String(v[k]) : m)) };
  const tr = (s, v) => T().tr(s, v);
  const fin = v => typeof v === 'number' && Number.isFinite(v);
  const UI = () => root.UI;
  /* replaceChildren and append write null as the text "null": only real nodes and strings go in */
  const kids = xs => xs.flat(Infinity).filter(x => x !== null && x !== undefined && x !== false && x !== '');

  const CHECKS = [['sheet:rules', 'Impossible-value rules'], ['sheet:checks', 'Data checks'], ['sheet:limits', 'Detection limits'], ['sheet:multi', 'Multiple-response sets']];
  const nameOf = id => { const c = CHECKS.find(x => x[0] === id); return c ? tr(c[1]) : ''; };

  /* ---------- reading cells ---------- */
  const NUMTXT = '[+-]?(?:\\d+(?:\\.\\d*)?|\\.\\d+)(?:[eE][+-]?\\d+)?';
  const CENS = new RegExp('^(?:<=?|≤)\\s*(' + NUMTXT + ')$');
  const parseNumber = v => (root.TallyData ? root.TallyData.parseNumber(v) : (/^[+-]?(\d+(\.\d*)?|\.\d+)([eE][+-]?\d+)?$/.test(String(v).trim()) ? Number(String(v).trim()) : null));
  /* one cell -> { kind: 'blank' } | { kind: 'number', value } | { kind: 'below', limit } | { kind: 'text', text } */
  function readCell(v) {
    const s = v === null || v === undefined ? '' : String(v).trim();
    if (!s) return { kind: 'blank' };
    const n = parseNumber(s); if (n !== null) return { kind: 'number', value: n };
    const m = CENS.exec(s); if (m) { const l = parseNumber(m[1]); if (l !== null) return { kind: 'below', limit: l }; }
    return { kind: 'text', text: s };
  }
  const decimalsOf = s => (String(s).trim().split(/[eE]/)[0].split('.')[1] || '').length;
  /* a list that is one value up to rounding, as [0.1, 0.3 - 0.2]: engine/results/zerotest.mjs ssIsZero (sum of squared deviations not above
     1e-20 x the sum of squares), copied here because the page cannot import the engine's modules; tests/sheet-checks.test.mjs checks both agree */
  const REL_ZERO = 1e-20;
  function constant(values) {
    if (!values.length) return true;
    let m = 0; for (const v of values) m += v; m /= values.length;
    let ss = 0, q = 0; for (const v of values) { ss += (v - m) * (v - m); q += v * v; }
    return !(ss > REL_ZERO * q);
  }
  /* two different numbers the same up to rounding (zerotest.mjs nearTies, copied as above) */
  function nearTies(values) {
    const a = [...new Set(values)].sort((x, y) => x - y);
    let big = 0; for (const v of a) big = Math.max(big, Math.abs(v));
    for (let i = 1; i < a.length; i++) if (!(a[i] - a[i - 1] > 1e-12 * big)) return true;
    return false;
  }

  /* ---------- state, per project, in memory (the rules themselves are on the plan) ---------- */
  const memo = new Map();
  const st = p => { if (!memo.has(p.id)) memo.set(p.id, { on: false, id: null, checks: { cols: null, decimals: '' }, limits: { cols: null, group: null }, multi: { cols: null, coding: 'dichotomy', counted: '1', group: null }, draft: null, rulesReason: '' }); return memo.get(p.id); };
  function use(p, id) { if (!p) return; const s = st(p); if (id && CHECKS.some(c => c[0] === id)) { s.on = true; s.id = id; } else s.on = false; }
  const active = p => !!p && memo.has(p.id) && st(p).on === true && !!st(p).id;

  /* ---------- the sheet as the checks read it ---------- */
  function read(p) {
    const A = root.TallyApp, X = root.TallySheet, t = A && A.table();
    if (!t || !t.cols || !t.cols.length) return { reason: tr('There is no datasheet yet.') };
    /* the sheet's rows up to the last one holding anything: the empty rows the grid adds to fill the window are not rows of data */
    let rows = 0; for (const c of t.cols) for (let r = Math.min(t.rows, c.cells.length) - 1; r >= rows; r--) if (String(c.cells[r] == null ? '' : c.cells[r]).trim()) { rows = r + 1; break; }
    const cols = t.cols.map((c, j) => { const name = String(c.name || '').trim(); return { j, name, label: name || (X && X.letter ? X.letter(j) : String(j + 1)), cells: Array.from({ length: rows }, (_, r) => (c.cells[r] === null || c.cells[r] === undefined ? '' : String(c.cells[r]))) }; });
    let d = null; try { d = root.TallyResult && root.TallyResult.gather ? root.TallyResult.gather(p) : null; } catch { d = null; }
    const okD = d && !d.reason && Array.isArray(d.rows), cellWise = okD && !!d.wide && !d.paired;
    const rowOut = new Set(), cellOut = new Set(), key = (r, name) => r + '\u0000' + name;
    if (okD) for (const x of d.rows) if ((x.mark || x.unused) && x.row !== undefined) { if (cellWise) cellOut.add(key(x.row, String(x.group))); else rowOut.add(x.row); }
    /* a cell marked out or died is left out wherever it is; the right panel's "remove it from the analysis" by its row or cell */
    if (X && X.mark) for (let r = 0; r < rows; r++) for (const c of cols) { const mk = X.mark(t, r, c.j); if (mk && (mk.kind === 'out' || mk.kind === 'died')) cellOut.add(key(r, c.name)); }
    let left = []; try { const L = root.TallyHandover && root.TallyHandover.forSheet && t.meta ? root.TallyHandover.forSheet(t.meta) : null; left = (L && L.sheet && L.sheet.left) || []; } catch { left = []; }
    for (const x of left) { if (!Number.isInteger(x.row)) continue; if (x.col === undefined) rowOut.add(x.row); else if (cols[x.col]) cellOut.add(key(x.row, cols[x.col].name)); }
    const out = (r, c) => rowOut.has(r) || cellOut.has(key(r, c.name));
    const nLeft = cols.reduce((n, c) => n + c.cells.filter((v, r) => v.trim() && out(r, c)).length, 0);
    const groupCol = okD && !d.wide && !d.paired ? cols.findIndex(c => c.name === String(d.groupCol || '').trim()) : -1;
    return { t, cols, rows, out, rowOut, cellWise, nLeft, groupCol };
  }
  const filled = (rd, c) => c.cells.map((v, r) => ({ r, v: v.trim(), cell: readCell(v) })).filter(x => x.v && !rd.out(x.r, c));
  const groupLike = (rd, c) => { const f = filled(rd, c); if (!f.length || f.some(x => x.cell.kind !== 'text')) return false; const k = new Set(f.map(x => x.v)).size; return k >= 2 && k <= 20 && k <= 0.5 * f.length; };
  /* the cells left out, as marked, in the columns a check reads (never the whole sheet's: a marked cell elsewhere is not this check's) */
  const leftIn = (rd, cols) => cols.reduce((n, c) => n + c.cells.filter((v, r) => v.trim() && rd.out(r, c)).length, 0);
  /* a group column: its value in row r, blank where that cell is left out; refused past 50 groups before any loop (each group is its own summary) */
  const MAX_GROUPS = 50;
  const groupOf = (rd, g) => r => (!g || rd.out(r, g) ? '' : g.cells[r].trim());
  const tooManyGroups = (rd, g) => { if (!g) return ''; const v = groupOf(rd, g), k = new Set(); for (let r = 0; r < rd.rows; r++) { const x = v(r); if (x) { k.add(x); if (k.size > MAX_GROUPS) return tr('{g} has more than {k} groups; choose a column with {k} groups or fewer.', { g: g.label, k: MAX_GROUPS }); } } return ''; };
  const textCols = rd => rd.cols.filter(c => { const f = filled(rd, c); return f.length && f.every(x => x.cell.kind === 'text'); });

  /* ---------- words ---------- */
  const fx = (v, k) => (fin(v) ? v.toFixed(Math.max(0, Math.min(10, k))) : '');
  const pct = v => (fin(v) ? v.toFixed(1) : '');
  function pWords(p) {
    if (!fin(p)) return '';
    const RF = root.TallyResultFamilies, v = RF && RF.P && RF.P.two ? RF.P.two(p) : (p < 0.001 ? '< 0.001' : p.toPrecision(2));
    return /^[<>]/.test(v) ? 'P ' + v : 'P = ' + v;
  }
  const CHECK_WORDS = { missing: 'Missing', bad_value: 'Not a value', not_a_number: 'Not a number', below_min: 'Below the minimum', above_max: 'Above the maximum',
    not_integer: 'Not a whole number', not_allowed: 'Not an allowed value', bad_characters: 'A character not allowed' };
  const CONFORMITY = { close: 'close conformity', acceptable: 'acceptable conformity', marginal: 'marginal conformity', nonconformity: 'nonconformity' };
  const ENGINE_REASON = {
    fewer_than_3_detected: 'Fewer than 3 values above the limit.', no_values: 'No values.', no_responses: 'No case gave a response.',
    lengths_differ: 'The columns differ in length.', bad_rule: 'A rule cannot be read.', unknown_column: 'A rule names a column that is not on the datasheet.',
    name_repeated: 'Two columns have the same name.', bad_name: 'A column has no usable name.', too_large: 'The datasheet is too large for this check.',
    too_many_values: 'The datasheet is too large for this check.', too_many_columns: 'Choose 200 columns or fewer.',
  };
  const why = r => tr(ENGINE_REASON[r && r.reason] || 'Tally could not run this check on these data.');

  /* ---------- Impossible-value rules ---------- */
  const RULE_FIELDS = [['min', 'Minimum'], ['max', 'Maximum'], ['integer', 'Whole numbers'], ['allowed', 'Allowed values']];
  /* the rules that count: on a sealed plan the sealed record's (plan-seal.js), never the plan's own copy, which a stored file could change;
     differs: the plan's own copy is not the sealed one */
  const listOf = vr => (vr && Array.isArray(vr.rules) ? vr.rules : []);
  function rulesSource(p) {
    const plan = p && p.plan, live = plan && plan.valueRules && Array.isArray(plan.valueRules.rules) ? plan.valueRules : null;
    if (!(plan && plan.sealed)) return { vr: live, sealed: false, differs: false };
    /* the sealed record's rules through the same shape check as a stored plan's (project.js valueRules); a record that fails it is unreadable */
    const rec = plan.sealed.record && plan.sealed.record.valueRules, P = root.TallyProjects, vr = rec === undefined || rec === null ? null : P && P.valueRules ? P.valueRules(rec) : null;
    if (rec !== undefined && rec !== null && !vr) return { vr: null, sealed: true, differs: false, bad: true };
    return { vr, sealed: true, differs: JSON.stringify(listOf(live)) !== JSON.stringify(listOf(vr)) };
  }
  /* the draft (the boxes' text, by column name; no prototype, so a column named __proto__ is only a name) from the rules that count */
  function draftOf(p) {
    const s = st(p), src = rulesSource(p); if (s.draft && !src.sealed) return s.draft;
    const d = Object.create(null);
    for (const r of listOf(src.vr)) d[String(r.column)] = { min: r.min === undefined ? '' : String(r.min), max: r.max === undefined ? '' : String(r.max), integer: r.integer === true, allowed: Array.isArray(r.allowed) ? r.allowed.join(', ') : '' };
    if (!src.sealed) s.draft = d;
    return d;
  }
  /* the rules in one order (by column, allowed values sorted), so the same rules always give the same SHA-256; only new seals are sorted */
  const order = (a, b) => (typeof a === typeof b ? (typeof a === 'number' ? a - b : a < b ? -1 : a > b ? 1 : 0) : typeof a === 'number' ? -1 : 1);
  const sortRules = rules => rules.map(r => (Array.isArray(r.allowed) ? Object.assign({}, r, { allowed: r.allowed.slice().sort(order) }) : r)).sort((a, b) => order(String(a.column), String(b.column)));
  /* the draft -> { rules } in the engine's form, or { reason } */
  function rulesOf(draft) {
    const rules = [];
    for (const col of Object.keys(draft)) {
      const x = draft[col], r = { column: col };
      for (const k of ['min', 'max']) { const s = String(x[k] || '').trim(); if (!s) continue; const v = parseNumber(s); if (v === null) return { reason: tr('The {f} for {c} is not a number.', { f: tr(k === 'min' ? 'minimum' : 'maximum'), c: col }) }; r[k] = v; }
      if (r.min !== undefined && r.max !== undefined && r.min > r.max) return { reason: tr('The minimum for {c} is above its maximum.', { c: col }) };
      if (x.integer) r.integer = true;
      const al = String(x.allowed || '').split(',').map(w => w.trim()).filter(Boolean);
      if (al.length) r.allowed = al.map(w => { const v = parseNumber(w); return v === null ? w : v; });
      if (Object.keys(r).length > 1) rules.push(r);
    }
    return { rules };
  }
  /* the rules onto the plan, with the engine's fingerprint; nothing changes once the plan is sealed */
  async function keepRules(p, E) {
    const s = st(p); if (p.plan && p.plan.sealed) return;
    const q = rulesOf(draftOf(p));
    s.rulesReason = q.reason || '';
    if (q.reason) return;
    if (!q.rules.length) { if (p.plan) delete p.plan.valueRules; }
    else {
      const rules = sortRules(q.rules);
      let fp = null; try { fp = E && E.seal_value_rules ? await E.seal_value_rules({ rules }) : null; } catch { fp = null; }
      if (p.plan.sealed) return;
      p.plan.valueRules = fp && fp.ok ? { rules: fp.rules, sha256: fp.sha256, version: 1 } : { rules, version: 1 };
    }
    if (root.TallyProjects && root.TallyProjects.save) root.TallyProjects.save();
  }
  function rulesControls(p, rd, again) {
    const { el } = UI(), draft = draftOf(p), sealed = !!(p.plan && p.plan.sealed);
    const cols = rd.cols.filter(c => c.cells.some(v => v.trim())), text = new Set(textCols(rd).map(c => c.label));
    const cell = (c, k, label) => {
      if ((k === 'min' || k === 'max') && text.has(c.label)) return null;   /* a column of words has no minimum or maximum */
      const x = draft[c.label] || (draft[c.label] = { min: '', max: '', integer: false, allowed: '' });
      const aria = tr('{f} for {c}', { f: tr(label), c: c.label });
      if (k === 'integer') { const b = el('input', { type: 'checkbox', 'aria-label': aria, 'data-rule': k, 'data-col': c.label }); b.checked = !!x.integer; b.disabled = sealed; b.addEventListener('change', () => { x.integer = b.checked; st(p).rulesDirty = true; again(); }); return b; }
      const i = el('input', { type: 'text', 'aria-label': aria, 'data-rule': k, 'data-col': c.label, inputmode: k === 'allowed' ? 'text' : 'decimal', size: k === 'allowed' ? 12 : 6 });
      i.value = x[k] || ''; i.disabled = sealed; i.addEventListener('change', () => { x[k] = i.value; st(p).rulesDirty = true; again(); }); return i;
    };
    return el('div', { class: 'sc-scroll' }, el('table', { class: 'ds-table sc-rules', 'aria-label': sealed ? tr('Rules, sealed with the plan') : tr('Rules') }, sealed ? el('caption', { text: tr('Rules, sealed with the plan') }) : null,
      el('thead', {}, el('tr', {}, el('th', { scope: 'col', text: tr('Column') }), RULE_FIELDS.map(([, w]) => el('th', { scope: 'col', text: tr(w) })))),
      el('tbody', {}, cols.map(c => el('tr', {}, el('th', { scope: 'row', text: c.label }), RULE_FIELDS.map(([k, w]) => el('td', {}, ...kids([cell(c, k, w)]))))))));
  }
  async function rulesRecord(p, rd, E) {
    const src = rulesSource(p), q = rulesOf(draftOf(p));
    if (q.reason) return { ok: false, keep: true, reason: q.reason };
    const vr = src.vr, sealed = src.sealed;
    const rules = sealed ? listOf(vr) : q.rules;
    const differ = src.differs ? [tr('The rules saved with this project differ from the rules sealed with the plan; the sealed rules are used.')] : [];
    const base = { ok: true, id: 'sheet:rules', sealed, sha256: vr && typeof vr.sha256 === 'string' ? vr.sha256 : '', rulesCount: rules.length, tables: [], notes: differ };
    if (src.bad) return Object.assign(base, { none: true, results: tr('The sealed rules cannot be read.') });
    if (!rules.length) return Object.assign(base, { none: true, results: tr('No rule is set.') });
    const named = new Set(rules.map(r => String(r.column))), byName = new Map();
    for (const c of rd.cols) if (named.has(c.label)) { if (byName.has(c.label)) return { ok: false, keep: true, reason: tr('Two columns are named {c}; rename one.', { c: c.label }) }; byName.set(c.label, c); }
    const missingCols = [...named].filter(n => !byName.has(n));
    const use = rules.filter(r => byName.has(String(r.column)));
    let below = 0;
    const columns = [...byName.values()].map(c => ({ name: c.label, values: c.cells.map((v, r) => { if (rd.out(r, c)) return ''; const x = readCell(v); if (x.kind === 'below') { below++; return ''; } return x.kind === 'number' ? x.value : x.kind === 'text' ? x.text : ''; }) }));
    if (!use.length) return Object.assign(base, { none: true, results: tr('No rule names a column on this datasheet.'), notes: differ.concat([tr('Columns in the rules but not on the datasheet: {c}', { c: missingCols.join(', ') })]) });
    const r = await E.impossible_values({ columns, rules: use }, { listMax: 1000 });
    if (!r || !r.ok) return { ok: false, keep: true, reason: why(r) };
    const rows = [];
    for (const R of r.rules) { const c = byName.get(String(R.column)); for (const f of R.flags) rows.push([String(R.column), String(f.row), c.cells[f.row - 1].trim(), f.checks.map(k => tr(CHECK_WORDS[k] || k)).join(', ')]); }
    rows.sort((a, b) => Number(a[1]) - Number(b[1]) || a[0].localeCompare(b[0]));
    const notes = differ.slice(), ruled = [...byName.values()], nLeft = leftIn(rd, ruled);
    /* the rows checked: a row whose every ruled cell is left out is not one */
    const nRows = [...Array(rd.rows).keys()].filter(i => !ruled.every(c => rd.out(i, c))).length;
    if (r.rules.some(R => R.truncated)) notes.push(tr('The first 1,000 flagged cells of each rule are listed.'));
    if (below) notes.push(tr('Cells below a detection limit, not checked: {n}', { n: below }));
    if (nLeft) notes.push(tr('Cells left out, as marked: {n}', { n: nLeft }));
    if (missingCols.length) notes.push(tr('Columns in the rules but not on the datasheet: {c}', { c: missingCols.join(', ') }));
    if (base.sha256) notes.push(tr('Rules fingerprint (SHA-256): {h}', { h: base.sha256.slice(0, 12) }));   /* the whole of it is in the Methods */
    const title = tr('Values that break a rule ({k} of {n} rows)', { k: r.flaggedRows, n: nRows });
    return Object.assign(base, { flagged: r.flaggedRows, n: nRows,
      tables: [{ key: 'flags', bare: true, title, columns: [tr('Column'), tr('Row'), tr('Value'), tr('Rule broken')], rows, paneNotes: r.flaggedRows ? [tr('Rows with a value that breaks a rule: {k} of {n}', { k: r.flaggedRows, n: nRows })] : [] }], notes,
      methods: tr('Each value was checked against rules set for its column (minimum, maximum, whole numbers, allowed values){when}; values that break a rule were listed and none was removed or changed.', { when: sealed ? tr(', sealed with the analysis plan before the data were analysed') : '' }) + (base.sha256 ? ' ' + tr('SHA-256 of the rules (RFC 8785 text): {h}.', { h: base.sha256 }) : ''),
      results: r.flaggedRows ? tr('The values that break a rule are listed in Table 1.') : tr('No value broke a rule (Table 1).') });
  }

  /* ---------- Data checks ---------- */
  const numericCols = rd => rd.cols.filter(c => filled(rd, c).some(x => x.cell.kind === 'number'));
  function chips(list, chosen, set, label) {
    const { el } = UI();
    return el('div', { class: 'ds-sel sc-colrow' }, el('span', { text: tr('Columns') }), el('div', { class: 'qp-cols sc-chips', role: 'group', 'aria-label': label }, list.map(c => el('button', { type: 'button', class: 'qp-chip', 'data-col': c.label, 'aria-pressed': String(chosen.includes(c.label)), title: c.label,
      onclick: () => { const on = chosen.includes(c.label); set(on ? chosen.filter(n => n !== c.label) : chosen.concat(c.label)); } }, el('span', { text: c.label })))));
  }
  const labelled = (text, control) => UI().el('label', { class: 'ds-sel' }, UI().el('span', { text }), control);
  /* a column of two values only (0 and 1, yes and no coded as numbers): its first and last digits mean nothing, so it is never chosen unasked */
  const twoValued = (rd, c) => new Set(filled(rd, c).filter(x => x.cell.kind === 'number').map(x => x.cell.value)).size <= 2;
  function checksControls(p, rd, again) {
    const { el } = UI(), s = st(p).checks, list = numericCols(rd);
    if (!s.cols || !s.cols.every(n => list.some(c => c.label === n))) s.cols = list.filter(c => !twoValued(rd, c)).map(c => c.label);
    /* blank: each column at its own decimal places (the most written in it); a number: every column at that place */
    const dec = el('input', { type: 'number', min: '0', max: '10', step: '1', 'data-sel': 'decimals', size: 3 }); dec.value = s.decimals;
    dec.addEventListener('change', () => { s.decimals = dec.value; again(); });
    return el('div', { class: 'ds-opts sc-opts' }, chips(list, s.cols, v => { s.cols = v; again(true); }, tr('Columns checked')), labelled(tr('Decimal places recorded'), dec));
  }
  async function checksRecord(p, rd, E) {
    const s = st(p).checks, chosen = numericCols(rd).filter(c => (s.cols || []).includes(c.label));
    if (!chosen.length) return { ok: false, keep: true, reason: tr('Choose a column of numbers.') };
    const decS = String(s.decimals).trim(), fixed = decS === '' ? null : Number(decS);
    if (fixed !== null && (!Number.isInteger(fixed) || fixed < 0 || fixed > 10)) return { ok: false, keep: true, reason: tr('Decimal places: a whole number from 0 to 10.') };
    let notNumbers = 0;
    /* places: the decimal places each value is written to; with the box blank a column written to different places has no last-digit test
       (a value written to fewer places would count as 0 at the last place) */
    const per = chosen.map(c => { const f = filled(rd, c), nums = new Map(), places = []; for (const x of f) { if (x.cell.kind === 'number') { nums.set(x.r, x.cell.value); places.push(decimalsOf(x.v)); } else notNumbers++; } const lo = Math.min(...places), hi = Math.max(...places); return { c, nums, places, lo, hi, mixed: fixed === null && lo !== hi, decimals: fixed === null ? Math.min(10, hi) : fixed }; });
    /* each column on its own: digits of columns recorded to different places are never pooled */
    const tables = [], notes = [], series = [];
    const one = chosen.length > 1;
    for (const x of per) {
      const name = x.c.label, head = t => (one ? tr('{c}: {t}', { c: name, t }) : t);
      const r = await E.data_checks({ values: [...x.nums.values()] }, { decimals: x.decimals });
      if (!r || !r.ok) { notes.push(tr('{c}: {w}', { c: name, w: why(r) })); continue; }
      const B = r.benford, L = r.lastDigits, R = r.repeated;
      if (B) {
        series.push({ name, B });
        tables.push({ key: 'benford', col: name, title: head(tr('First digits (n = {n})', { n: B.n })), columns: [tr('First digit'), tr('Count'), tr('Observed (%)'), tr('Benford (%)')],
          rows: B.digits.map(d => [String(d.digit), String(d.count), pct(100 * d.share), pct(100 * d.expected)]),
          notes: [tr('Chi-square = {x}, df = {df}, {p}; mean absolute deviation {m} ({c})', { x: fx(B.chiSquare, 2), df: B.df, p: pWords(B.p), m: fx(B.mad, 4), c: tr(CONFORMITY[B.conformity] || B.conformity) }),
            ...B.warnings.map(w => (w === 'fewer_than_100_values' ? tr('Fewer than 100 values: the first-digit test is weak.') : tr('The values span less than two powers of ten: the first-digit test is weak.')))] });
      }
      if (L && x.mixed) notes.push(head(tr('Last digits not checked: values are written to {a} to {b} decimal places; type the places recorded to check them.', { a: x.lo, b: x.hi })));
      const fewer = x.places.filter(d => d < x.decimals).length;
      if (L && !x.mixed) tables.push({ key: 'last', col: name, title: head(L.decimals === 0 ? tr('Last digits of whole numbers (n = {n})', { n: L.n }) : T().trn ? T().trn(L.decimals, 'Last digits, {d} decimal place (n = {n})', 'Last digits, {d} decimal places (n = {n})', { d: L.decimals, n: L.n }) : tr('Last digits, {d} decimal places (n = {n})', { d: L.decimals, n: L.n })), columns: [tr('Last digit'), tr('Count')],
        rows: L.counts.map((k, d) => [String(d), String(k)]), notes: [tr('Chi-square against equal shares = {x}, df = {df}, {p}', { x: fx(L.chiSquare, 2), df: L.df, p: pWords(L.p) }),
          ...(fewer ? [tr('{k} of {n} values written to fewer than {d} places, counted as 0 at that place', { k: fewer, n: x.places.length, d: x.decimals })] : [])] });
      tables.push({ key: 'repeats', col: name, title: head(tr('Values seen more than once ({k} of {d} different values)', { k: R.totalRepeated, d: R.distinct })), columns: [tr('Value'), tr('Count')],
        rows: R.repeatedValues.slice(0, 10).map(v => [String(v.value), String(v.count)]),
        notes: [tr('Share of values in repeats: {s}%', { s: pct(100 * R.shareInRepeats) }), ...(R.totalRepeated > 10 ? [tr('The 10 most repeated are listed.')] : [])] });
    }
    if (!tables.length) return { ok: false, keep: true, reason: notes[0] || why(null) };
    /* copied columns: the rows every chosen column holds, so the columns stay side by side; a column constant up to rounding is left out */
    if (per.length >= 2) {
      let copied = [];
      const constantCols = [], rowsAll = [...Array(rd.rows).keys()].filter(i => per.every(x => x.nums.has(i))), cols = Object.create(null);
      for (const x of per) { const v = rowsAll.map(i => x.nums.get(i)); if (v.length >= 2 && constant(v)) constantCols.push(x.c.label); else if (v.length >= 2 && x.c.label !== '__proto__') cols[x.c.label] = v; }
      let notChecked = '';
      /* equal, differing by a constant or in a ratio: numbers compared at 12 significant figures, whatever the places written */
      if (Object.keys(cols).length >= 2) { const q = await E.data_checks({ columns: cols }, { decimals: Math.max(...per.map(x => x.decimals)) }); if (q && q.ok) copied = q.copiedColumns || []; else notChecked = q && q.reason === 'too_many_columns' ? tr('Copied columns not checked: choose 200 columns or fewer.') : tr('Copied columns not checked: {w}', { w: why(q) }); }
      const rel = c => (c.relation === 'identical' ? tr('Identical') : c.relation === 'constant_difference' ? tr('Differ by {d}', { d: String(+c.difference.toPrecision(6)) }) : tr('Ratio {r}', { r: String(+c.ratio.toPrecision(6)) }));
      tables.push({ key: 'copied', title: tr('Copied columns'), columns: [tr('Columns'), tr('Relation')], rows: copied.map(c => [c.columns.join(', '), rel(c)]),
        notes: [...(notChecked ? [notChecked] : copied.length ? [] : [tr('No two columns are copies.')]), ...(constantCols.length ? [tr('Constant columns, left out: {c}', { c: constantCols.join(', ') })] : [])] });
    }
    if (notNumbers) notes.push(tr('Cells that are not numbers, left out: {n}', { n: notNumbers }));
    const nLeft = leftIn(rd, chosen); if (nLeft) notes.push(tr('Cells left out, as marked: {n}', { n: nLeft }));
    const cols = chosen.map(c => c.label).join(', ');
    const legendCols = series.map(x => tr('{c} (n = {n})', { c: x.name, n: x.B.n })).join(', ');
    return { ok: true, id: 'sheet:checks', n: per.reduce((t, x) => t + x.nums.size, 0), series, tables, notes, cols,
      figure: series.length ? (th, w, h) => benfordFigure(series, th, w, h) : null,
      legend: series.length ? tr('First digits of {c} against Benford\'s law.', { c: legendCols }) : '',
      methods: tr('Each of {c} was checked on its own, as information only: first digits against Benford\'s law (chi-square on 8 df; mean absolute deviation with Nigrini\'s ranges), the digit at the decimal place recorded for each column (named in each table) against equal shares (chi-square on 9 df), values seen more than once, and columns equal in every row, differing by a constant or in a constant ratio. No value was removed or changed.', { c: cols }),
      results: tr('The results are in Tables 1 to {k}{f}.', { k: tables.length, f: series.length ? tr(' and Figure 1') : '' }) };
  }
  /* bar fills at least 3:1 on the figure's background (light #fff, dark #1b1d21): checked in tests/sheet-checks-page.test.mjs; hatch angles per column */
  const FILLS = { light: ['#1f5fae', '#b34a00', '#00796b', '#6a3d9a', '#8c564b', '#555555'], dark: ['#7fb2f0', '#f0a35e', '#4fc3b0', '#c9a3e6', '#d9a38f', '#cccccc'] };
  const HATCH = ['', ' patternTransform="rotate(45)"', ' patternTransform="rotate(-45)"', ' patternTransform="rotate(90)"'];
  let figTurn = 0;
  /* one figure: a bar per column at each first digit (one colour per column, keyed above), Benford's shares as one line */
  function benfordFigure(series, th, w = 420, h = 280) {
    if (!Array.isArray(series)) series = [{ name: '', B: series }];
    const C = root.Charts, esc = C.esc, k = series.length, key = k > 1 ? 18 : 0, l = 52, r = 14, t = 14 + key, b = 44, x0 = l, x1 = w - r, y0 = h - b, y1 = t;
    const B0 = series[0].B;
    const top = Math.max(...series.flatMap(x => x.B.digits.map(d => Math.max(d.share, d.expected)))) * 100, tk = C.ticks(0, top * 1.08, 5), hi = tk.values[tk.values.length - 1] >= top ? tk.values[tk.values.length - 1] : top * 1.08;
    const y = v => y0 - (v / hi) * (y0 - y1), band = (x1 - x0) / 9, cx = i => x0 + band * (i + 0.5), r1 = v => Math.round(v * 10) / 10;
    let s = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="${esc(tr('First digits against Benford\'s law'))}" font-family="${esc(th.font)}" font-size="12"><rect width="${w}" height="${h}" fill="${th.surface}"/>`;
    for (const v of tk.values) { if (v > hi + 1e-9) continue; const p = r1(y(v)); s += `<line x1="${x0}" x2="${x1}" y1="${p}" y2="${p}" stroke="${th.grid}"/><text x="${x0 - 8}" y="${p + 4}" text-anchor="end" fill="${th.muted}">${esc(String(+v.toFixed(6)))}</text>`; }
    s += `<line x1="${x0}" x2="${x0}" y1="${y1}" y2="${y0}" stroke="${th.muted}"/><line x1="${x0}" x2="${x1}" y1="${y0}" y2="${y0}" stroke="${th.muted}"/>`;
    const group = Math.min(band * 0.8, 30 * k), bw = group / k, dark = th.surface !== '#ffffff', pal = dark ? FILLS.dark : FILLS.light, uid = 'scb' + (++figTurn);
    /* each column its own fill (at least 3:1 on the background) and, from the second on, its own hatch, so colour is never the only cue */
    const fillOf = j => (j % HATCH.length ? `url(#${uid}-${j})` : pal[j % pal.length]);
    s += '<defs>' + series.map((x, j) => (j % HATCH.length ? `<pattern id="${uid}-${j}" patternUnits="userSpaceOnUse" width="6" height="6"${HATCH[j % HATCH.length]}><rect width="6" height="6" fill="${pal[j % pal.length]}"/><line x1="0" y1="0" x2="0" y2="6" stroke="${th.surface}" stroke-width="1.5"/></pattern>` : '')).join('') + '</defs>';
    let kx = x0;
    series.forEach((x, j) => {
      const col = pal[j % pal.length];
      x.B.digits.forEach((d, i) => { const left = cx(i) - group / 2 + j * bw; s += `<rect x="${r1(left)}" y="${r1(y(100 * d.share))}" width="${r1(bw)}" height="${r1(y0 - y(100 * d.share))}" fill="${fillOf(j)}" stroke="${col}" data-tip="${esc(`${x.name ? x.name + ', ' : ''}${d.digit}: ${(100 * d.share).toFixed(1)}%`)}"/>`; });
      if (k > 1) { s += `<rect class="key" x="${r1(kx)}" y="5" width="11" height="11" fill="${fillOf(j)}" stroke="${col}"/><text x="${r1(kx + 15)}" y="15" fill="${th.ink}">${esc(x.name)}</text>`; kx += 15 + 7 * String(x.name).length + 14; }
    });
    if (k > 1) s += `<line x1="${r1(kx)}" x2="${r1(kx + 16)}" y1="10.5" y2="10.5" stroke="${th.ink}" stroke-width="2"/><circle cx="${r1(kx + 8)}" cy="10.5" r="3" fill="${th.ink}"/><text x="${r1(kx + 20)}" y="15" fill="${th.ink}">${esc(tr('Benford'))}</text>`;
    B0.digits.forEach((d, i) => { s += `<text x="${r1(cx(i))}" y="${y0 + 17}" text-anchor="middle" fill="${th.ink}">${d.digit}</text>`; });
    s += `<polyline points="${B0.digits.map((d, i) => `${r1(cx(i))},${r1(y(100 * d.expected))}`).join(' ')}" fill="none" stroke="${th.ink}" stroke-width="2"/>`;
    B0.digits.forEach((d, i) => { s += `<circle cx="${r1(cx(i))}" cy="${r1(y(100 * d.expected))}" r="3.5" fill="${th.ink}" data-tip="${esc(`${d.digit}: ${(100 * d.expected).toFixed(1)}%`)}"/>`; });
    s += `<text x="${(x0 + x1) / 2}" y="${h - 6}" text-anchor="middle" fill="${th.ink}" font-size="12.5">${esc(tr('First digit'))}</text>`;
    s += `<text transform="translate(14,${(y0 + y1) / 2}) rotate(-90)" text-anchor="middle" fill="${th.ink}" font-size="12.5">${esc(tr('Share of values (%)'))}</text></svg>`;
    return { svg: s };
  }

  /* ---------- Detection limits ---------- */
  const limitCols = rd => rd.cols.filter(c => { const f = filled(rd, c); return f.length && f.every(x => x.cell.kind === 'number' || x.cell.kind === 'below') && f.some(x => x.cell.kind === 'number'); });
  function groupSelect(rd, s, skip, again) {
    const { el } = UI(), opts = textCols(rd).filter(c => !skip.includes(c.label));
    if (s.group === null) { const g = rd.groupCol >= 0 && opts.some(c => c.j === rd.groupCol) ? rd.cols[rd.groupCol] : opts.find(c => groupLike(rd, c)); s.group = g ? g.label : ''; }
    if (s.group && !opts.some(c => c.label === s.group)) s.group = '';
    const sel = el('select', { 'data-sel': 'group' }, el('option', { value: '', text: tr('No groups') }), opts.map(c => el('option', { value: c.label, text: c.label })));
    sel.value = s.group; sel.addEventListener('change', () => { s.group = sel.value; again(); });
    return labelled(tr('Group'), sel);
  }
  function limitsControls(p, rd, again) {
    const { el } = UI(), s = st(p).limits, list = limitCols(rd);
    if (!s.cols || !s.cols.every(n => list.some(c => c.label === n))) { const withBelow = list.filter(c => filled(rd, c).some(x => x.cell.kind === 'below')); s.cols = (withBelow.length ? withBelow : list).map(c => c.label); }
    return el('div', { class: 'ds-opts sc-opts' }, chips(list, s.cols, v => { s.cols = v; again(true); }, tr('Columns summarised')), groupSelect(rd, s, s.cols, again));
  }
  const LIMIT_WARN = { fewer_than_8_values: '{c}: fewer than 8 values.', km_mean_places_mass_below_limit_at_smallest_detected_value: '{c}: the Kaplan-Meier mean places the share below the smallest value above a limit at that value, so it may be a little high.',
    more_than_half_below_limit_no_mean_or_sd: '{c}: more than half the values are below a limit, so no mean or SD is given.', ros_imputed_value_above_its_limit: '{c}: robust ROS placed a value above its own limit.',
    ros_dropped_nondetects_above_largest_detected: '{c}: robust ROS leaves out values below a limit higher than every measured value.' };
  const LIMIT_BLANK = { km_sd_not_computable: '{c}: the Kaplan-Meier SD cannot be computed from these values.', km_mean_not_computable: '{c}: the Kaplan-Meier mean cannot be computed from these values.',
    ros_detected_value_not_positive: '{c}: robust ROS needs every measured value above 0.', ros_detected_values_all_equal: '{c}: robust ROS needs measured values that differ.',
    ros_not_computable: '{c}: robust ROS cannot be computed from these values.' };
  async function limitsRecord(p, rd, E) {
    const s = st(p).limits, chosen = limitCols(rd).filter(c => (s.cols || []).includes(c.label));
    if (!limitCols(rd).length) return { ok: false, reason: tr('No column holds only numbers and values below a limit, such as <0.5.') };
    if (!chosen.length) return { ok: false, keep: true, reason: tr('Choose a column.') };
    const g = s.group ? rd.cols.find(c => c.label === s.group) : null, many = tooManyGroups(rd, g);
    if (many) return { ok: false, keep: true, reason: many };
    const gv = groupOf(rd, g), parts = [];
    /* a limit of 0 or less is not a detection limit: that cell is left out and counted */
    const badLimit = x => x.cell.kind === 'below' && !(x.cell.limit > 0);
    let nBad = 0;
    for (const c of chosen) {
      const f0 = filled(rd, c), f = f0.filter(x => !badLimit(x)), levels = g ? [...new Set(f.map(x => gv(x.r)).filter(Boolean))] : [''];
      nBad += f0.length - f.length;
      for (const lv of levels) {
        const xs = g ? f.filter(x => gv(x.r) === lv) : f, dec = Math.min(6, Math.max(0, ...xs.map(x => decimalsOf(x.v))));
        parts.push({ title: g ? (chosen.length > 1 ? `${c.label}, ${lv}` : lv) : c.label, col: c.label, dec, values: xs.map(x => (x.cell.kind === 'below' ? x.cell.limit : x.cell.value)), below: xs.map(x => x.cell.kind === 'below') });
      }
    }
    const noGroup = g ? chosen.reduce((n, c) => n + filled(rd, c).filter(x => !badLimit(x) && !gv(x.r)).length, 0) : 0;
    const res = [];
    for (const q of parts) { let r = null; try { r = await E.nondetects({ values: q.values, below: q.below }); } catch { r = null; } res.push(r); }
    const notes = [], failed = new Map(), said = (m, k, who) => (m.get(k) || m.set(k, []).get(k)).push(who), q2 = (Q, k) => (!Q ? '' : Q.value === null || Q.value === undefined ? (fin(Q.belowLimit) ? '< ' + fx(Q.belowLimit, k) : '') : fx(Q.value, k));
    const col = (r, q) => {
      const k = q.dec + 1;
      if (!r || !r.ok) { said(failed, why(r), q.title); return [r && fin(r.n) ? String(r.n) : String(q.values.length), r && fin(r.below) ? `${r.below} (${pct(r.percentBelow)})` : '', '', '', '', '', ''].map(String); }
      for (const w of r.warnings || []) if (LIMIT_WARN[w]) said(warned, w, q.title);
      const km = r.km, ros = r.ros;
      /* why a number is blank, unless a warning already says so */
      if (fin(km.mean) && !fin(km.sd) && km.seReason) said(warned, 'km_sd_' + km.seReason, q.title);
      else if (!fin(km.mean) && km.meanReason && km.meanReason !== 'more_than_half_below_limit') said(warned, 'km_mean_' + km.meanReason, q.title);
      if (!ros && r.rosReason && r.rosReason !== 'more_than_half_below_limit') said(warned, 'ros_' + r.rosReason, q.title);
      return [String(r.n), `${r.below} (${pct(r.percentBelow)})`, r.limits.map(v => fx(v, q.dec)).join(', '),
        fin(km.mean) && fin(km.sd) ? `${fx(km.mean, k)} (${fx(km.sd, k)})` : fin(km.mean) ? fx(km.mean, k) : '', q2(km.median, q.dec), km.q25 && km.q75 ? tr('{a} to {b}', { a: q2(km.q25, q.dec), b: q2(km.q75, q.dec) }) : '',
        ros && fin(ros.mean) ? `${fx(ros.mean, k)} (${fx(ros.sd, k)})` : ''];
    };
    const warned = new Map(), cells = parts.map((q, i) => col(res[i], q));
    /* each reason and warning once, naming every summary it applies to */
    for (const [m, who] of failed) notes.push(`${who.join(', ')}: ${m}`);
    for (const [w, who] of warned) notes.push(tr(LIMIT_WARN[w] || LIMIT_BLANK[w] || '{c}: Tally could not compute every number for these values.', { c: who.join(', ') }));
    const labels = [tr('n'), tr('Below a limit, n (%)'), tr('Limits'), tr('Mean (SD), Kaplan-Meier'), tr('Median'), tr('IQR'), tr('Mean (SD), robust ROS')];
    const rows = labels.map((lb, i) => [lb, ...cells.map(c => c[i])]);
    if (noGroup) notes.push(tr('Values without a group, left out: {n}', { n: noGroup }));
    if (nBad) notes.push(tr('Cells below a limit of 0 or less, left out: {n}', { n: nBad }));
    const nLeft = leftIn(rd, chosen); if (nLeft) notes.push(tr('Cells left out, as marked: {n}', { n: nLeft }));
    return { ok: true, id: 'sheet:limits', tables: [{ key: 'limits', bare: true, title: tr('Values below a detection limit kept as limits'), columns: [tr('Statistic'), ...parts.map(q => q.title)], rows }], notes,
      methods: tr('Values written as below a detection limit (such as <0.5) were kept as left-censored at that limit and never replaced by zero, half the limit or the limit. The mean (SD), median and quartiles are Kaplan-Meier estimates for left-censored data (as NADA cenfit; the share below the smallest measured value placed at that value, SD as square root of n times the standard error); the mean (SD) from robust regression on order statistics with Helsel-Cohn plotting positions (as NADA cenros) is given beside it. No mean or SD is given when more than half the values are below a limit.{g}', { g: g ? ' ' + tr('Each group of {g} is summarised on its own.', { g: g.label }) : '' }),
      results: tr('The summaries are in Table 1.') };
  }

  /* ---------- Multiple-response sets ---------- */
  function multiControls(p, rd, again) {
    const { el } = UI(), s = st(p).multi, list = rd.cols.filter(c => filled(rd, c).length);
    if (!s.cols || !s.cols.every(n => list.some(c => c.label === n))) { const tick = list.filter(c => { const f = filled(rd, c); return f.every(x => x.cell.kind === 'number' && (x.cell.value === 0 || x.cell.value === 1)); }); s.cols = tick.length >= 2 ? tick.map(c => c.label) : []; }
    const coding = el('select', { 'data-sel': 'coding' }, el('option', { value: 'dichotomy', text: tr('One column per answer') }), el('option', { value: 'category', text: tr('Answer codes in the cells') }));
    coding.value = s.coding; coding.addEventListener('change', () => { s.coding = coding.value; again(true); });
    const counted = el('input', { type: 'text', 'data-sel': 'counted', size: 4 }); counted.value = s.counted;
    counted.addEventListener('change', () => { s.counted = counted.value; again(); });
    return el('div', { class: 'ds-opts sc-opts' }, chips(list, s.cols, v => { s.cols = v; again(true); }, tr('Columns in the set')), labelled(tr('Coding'), coding),
      s.coding === 'dichotomy' ? labelled(tr('Value that means chosen'), counted) : null, groupSelect(rd, s, s.cols, again));
  }
  async function multiRecord(p, rd, E) {
    const s = st(p).multi, chosen = rd.cols.filter(c => (s.cols || []).includes(c.label));
    if (chosen.length < 2) return { ok: false, keep: true, reason: tr('Choose two or more columns that form one set.') };
    const g = s.group ? rd.cols.find(c => c.label === s.group) : null, many = tooManyGroups(rd, g);
    if (many) return { ok: false, keep: true, reason: many };
    const keep = [...Array(rd.rows).keys()].filter(r => !rd.rowOut.has(r) && (chosen.some(c => c.cells[r].trim()) || (g && g.cells[r].trim())));
    const val = (c, r) => { if (rd.out(r, c)) return ''; const x = readCell(c.cells[r]); return x.kind === 'number' ? x.value : x.kind === 'blank' ? '' : c.cells[r].trim(); };
    const cols = chosen.map(c => ({ name: c.label, values: keep.map(r => val(c, r)) }));
    if (s.coding === 'category') { const nums = cols.flatMap(c => c.values.filter(fin)); if (nearTies(nums)) return { ok: false, keep: true, reason: tr('Two answer codes differ only by rounding; make them the same or clearly different.') }; }
    const cv = String(s.counted).trim(), counted = cv === '' ? 1 : (parseNumber(cv) === null ? cv : parseNumber(cv));
    const input = s.coding === 'category' ? { columns: cols } : { items: cols };
    if (g) { const gv = groupOf(rd, g); input.group = keep.map(gv); }
    const r = await E.multiple_response(input, s.coding === 'category' ? {} : { counted });
    if (!r || !r.ok) return { ok: false, keep: true, reason: why(r) };
    const table = (x, title) => ({ key: 'multi', title, columns: [tr('Answer'), tr('Responses (n)'), tr('Of responses (%)'), tr('Of cases (%)')],
      rows: x.categories.map(c => [String(c.category), String(c.responses), pct(c.percentOfResponses), pct(c.percentOfCases)]).concat([[tr('Total'), String(x.totalResponses), x.totalResponses > 0 ? pct(100) : '', x.totalResponses > 0 ? pct(x.categories.reduce((t, c) => t + (c.percentOfCases || 0), 0)) : '']]),
      notes: fin(x.cases) && fin(x.validCases) && x.cases > x.validCases ? [tr('Cases with no answer chosen, left out of the % of cases: {n} of {N}', { n: x.cases - x.validCases, N: x.cases })] : [] });
    const tables = g ? r.byGroup.map(x => table(x, tr('{g} (n = {n} cases with a response)', { g: String(x.group), n: x.base }))) : [table(r, tr('Multiple-response set (n = {n} cases with a response)', { n: r.base }))];
    const notes = [];
    if (g && r.groupMissing) notes.push(tr('Cases without a group, left out: {n}', { n: r.groupMissing }));
    const nLeft = leftIn(rd, chosen); if (nLeft) notes.push(tr('Cells left out, as marked: {n}', { n: nLeft }));   /* the set's cells only: a group cell left out is a case without a group */
    const set = chosen.map(c => c.label).join(', ');
    return { ok: true, id: 'sheet:multi', tables, notes,
      methods: tr('The columns {c} were summarised as one multiple-response set ({k}): for each answer the number of responses, its percentage of all responses and of the cases with at least one response.{g}', { c: set, k: s.coding === 'category' ? tr('answer codes in the cells, each code counted once per case') : tr('one column per answer, "{v}" meaning chosen', { v: String(counted) }), g: g ? ' ' + tr('Each group of {g} is summarised on its own.', { g: g.label }) : '' }),
      results: tables.length > 1 ? tr('The counts and percentages are in Tables 1 to {k}.', { k: tables.length }) : tr('The counts and percentages are in Table 1.') };
  }

  /* ---------- one record for the chosen check ---------- */
  const PARTS = { 'sheet:rules': [rulesControls, rulesRecord], 'sheet:checks': [checksControls, checksRecord], 'sheet:limits': [limitsControls, limitsRecord], 'sheet:multi': [multiControls, multiRecord] };
  async function engine() { try { return root.TallyEngine && root.TallyEngine.ready ? await root.TallyEngine.ready : null; } catch { return null; } }
  async function record(p, rd) {
    const id = st(p).id, E = await engine();
    if (!E) return { ok: false, reason: tr('The statistics engine did not load.') };
    if (rd.reason) return { ok: false, reason: rd.reason };
    return PARTS[id][1](p, rd, E);
  }
  const theme = () => { const C = root.Charts, dark = !!(root.document && root.document.documentElement.dataset.theme === 'dark'); return C.THEMES[dark ? 'dark' : 'light']; };

  /* at most 500 rows of a table on the page; Copy and the report keep every row */
  const SHOWN = 500;
  function tablesNodes(R, numbered) {
    const { el } = UI();
    return R.tables.map((x, i) => el('div', { class: 'ds-extra sc-table', 'data-table': x.key, ...(x.col ? { 'data-col': x.col } : {}) },
      numbered ? el('p', { class: 'ds-ttitle', text: tr('Table {n}. {t}.', { n: i + 1, t: x.title }) }) : null,
      x.rows.length ? el('table', { class: 'ds-table', 'aria-label': x.title }, numbered || x.bare ? null : el('caption', { text: x.title }),
        el('thead', {}, el('tr', {}, x.columns.map(c => el('th', { scope: 'col', text: c })))),
        el('tbody', {}, x.rows.slice(0, SHOWN).map(r => el('tr', {}, r.map((v, j) => (j ? el('td', { text: v }) : el('th', { scope: 'row', text: v })))))))
        : (numbered ? null : el('p', { class: 'ds-note', text: x.title })),
      x.rows.length > SHOWN ? el('p', { class: 'ds-note', 'data-shown': String(SHOWN), text: tr('First {k} of {n} rows', { k: SHOWN, n: x.rows.length }) }) : null,
      (x.notes || []).concat(numbered ? [] : x.paneNotes || []).map(n => el('p', { class: 'ds-note', text: n }))));
  }
  const notesNodes = R => (R.notes || []).map(n => UI().el('p', { class: 'ds-note', text: n }));
  const figNode = (R, w, h, cap) => { if (!R.figure) return null; const { el } = UI(), f = R.figure(theme(), w, h); return el('figure', { class: 'rfig ds-fig sc-fig' }, el('div', { class: 'svgbox', svg: f.svg }), cap ? el('figcaption', { text: R.legend }) : null); };
  const tsvOf = R => R.tables.map(x => [x.title, ...[x.columns, ...x.rows].map(r => r.map(c => String(c).replace(/[\t\r\n]+/g, ' ')).join('\t')), ...(x.notes || [])].join('\n')).concat(R.notes || []).join('\n\n');

  /* the controls and the result box; the controls stay while only the result is filled again, so the keyboard focus stays where it is */
  const turns = { pane: 0, page: 0 };
  function block(p, where, w, h) {
    const { el } = UI(), s = st(p), id = s.id, rd = read(p);
    const box = el('div', { class: 'sc', 'data-check': id || '' }), out = el('div', { class: 'sc-out', 'aria-live': 'polite' });
    if (!id || !PARTS[id]) return box;
    if (rd.reason) { box.append(el('p', { class: 'qp-why', text: rd.reason })); return box; }
    let controls = null;
    const fill = async () => {
      const me = ++turns[where];
      out.replaceChildren(el('p', { class: 'qp-busy', text: tr('Running…') }));
      let R;
      try {
        /* the rules are kept one write at a time, in the order of the edits, so the last edit always wins */
        if (id === 'sheet:rules' && s.rulesDirty) { s.rulesDirty = false; const E0 = await engine(); s.keeping = (s.keeping || Promise.resolve()).then(() => keepRules(p, E0)).catch(() => {}); await s.keeping; }
        R = await record(p, rd);
      } catch (e) { R = { ok: false, reason: tr('Could not run the check: {m}', { m: (e && e.message) || String(e) }) }; }
      if (me !== turns[where]) return;
      if (!R.ok) return out.replaceChildren(el('p', { class: 'qp-why', role: 'alert', text: R.reason }));
      out.replaceChildren(...kids([R.none ? el('p', { class: 'ds-note', text: R.results }) : null, tablesNodes(R, false), notesNodes(R), R.tables.length ? el('div', { class: 'ds-acts' }, el('button', { type: 'button', class: 'btn ds-copy', onclick: () => root.TallyApp.copy(tsvOf(R)) }, tr('Copy table'))) : null, figNode(R, w, h, true)]));
    };
    /* again(true): the controls are drawn again too (a column chosen changes the lists); else only the result */
    const again = redraw => {
      if (redraw) {
        const a = root.document.activeElement, sel = a && controls.contains(a) ? ['data-col', 'data-sel', 'data-rule'].filter(k => a.hasAttribute(k)).map(k => `[${k}="${CSS.escape(a.getAttribute(k))}"]`).join('') : '';
        const n = PARTS[id][0](p, rd, again); controls.replaceWith(n); controls = n;
        const b = sel ? n.querySelector(sel) : null; if (b) b.focus();   /* the keyboard focus stays on the control just used */
      }
      fill();
    };
    controls = PARTS[id][0](p, rd, again);
    box.append(controls, out);
    fill();
    return box;
  }
  function pane(p) { const { el } = UI(); return el('div', { class: 'qp-res ds sc-pane' }, block(p, 'pane', 400, 260)); }
  function resultPage(host, ctx) {
    const { el } = UI(), p = ctx.project, go = v => () => (ctx.go ? ctx.go(v) : root.TallyShell && root.TallyShell.go(v));
    host.replaceChildren(el('div', { class: 'pg res ds-page sc-page' }, el('h1', { class: 'big', text: nameOf(st(p).id) }), block(p, 'page', 560, 340),
      el('button', { type: 'button', class: 'btn', text: tr('Go to the datasheet'), onclick: go('data') })));
  }
  /* a page filled when the record is ready, only while it is still the page shown */
  let laterTurn = 0;
  function later(host, cls, title, p, fill) {
    const { el } = UI(), me = String(++laterTurn);
    host.replaceChildren(el('div', { class: cls, 'data-sc-turn': me }, el('h1', { class: 'big', text: title }), el('p', { class: 'qp-busy', text: tr('Running…') })));
    const mine = () => !!host.querySelector(`[data-sc-turn="${me}"]`) && (!root.TallyProjects || root.TallyProjects.project() === p) && active(p);
    return record(p, read(p)).then(R => { if (mine()) fill(R); }, e => { if (mine()) host.replaceChildren(el('div', { class: cls }, el('h1', { class: 'big', text: title }), el('p', { class: 'why', text: tr('Could not run the check: {m}', { m: (e && e.message) || String(e) }) }))); });
  }
  const fileBase = p => String(p.name || 'Tally').replace(/[\\/:*?"<>|\u0000-\u001f؜‎‏‪-‮⁦-⁩]+/g, ' ').trim().slice(0, 80) || 'Tally';
  function figuresPage(host, ctx) {
    const { el } = UI(), p = ctx.project;
    return later(host, 'pg res ds-page sc-page', tr('Figures'), p, R => {
      const head = el('h1', { class: 'big', text: tr('Figures') });
      if (!R.ok) return host.replaceChildren(el('div', { class: 'pg res ds-page sc-page' }, head, el('p', { class: 'why', text: R.reason })));
      if (!R.figure) return host.replaceChildren(el('div', { class: 'pg res ds-page sc-page' }, head, el('p', { class: 'why', text: tr('{c} has no figure.', { c: nameOf(R.id) }) })));
      const light = R.figure(root.Charts.THEMES.light, 640, 400), name = ext => `${fileBase(p)} - ${nameOf(R.id)}.${ext}`;
      host.replaceChildren(el('div', { class: 'pg res ds-page sc-page' }, head, figNode(R, 640, 400, true),
        el('div', { class: 'ds-acts' },
          el('button', { type: 'button', class: 'btn', 'data-save': 'svg', onclick: () => root.TallyApp.saveFile(name('svg'), light.svg, 'image/svg+xml') }, tr('Save SVG')),
          el('button', { type: 'button', class: 'btn', 'data-save': 'png', onclick: () => root.TallyApp.savePng(name('png'), light.svg, 300) }, tr('Save PNG (300 dpi)')))));
    });
  }
  function reportText(R, title) {
    const cell = s => String(s).replace(/[\t\r\n]+/g, ' ');
    return [title, '', tr('Methods'), R.methods || '', '', tr('Results'), R.results || '', ...R.tables.flatMap((x, i) => ['', tr('Table {n}. {t}.', { n: i + 1, t: x.title }), ...(x.rows.length ? [[x.columns, ...x.rows].map(r => r.map(cell).join('\t')).join('\n')] : []), ...(x.notes || [])]),
      ...(R.notes || []), ...(R.figure ? ['', tr('Figure 1. {l}', { l: R.legend })] : [])].join('\n');
  }
  function reportPage(host, ctx) {
    const { el } = UI(), p = ctx.project;
    return later(host, 'pg rp sc-report', p.name, p, R => {
      if (!R.ok) return host.replaceChildren(el('div', { class: 'pg rp' }, el('h1', { text: p.name }), el('p', { class: 'why', text: R.reason })));
      const f = R.figure ? R.figure(root.Charts.THEMES.light, 560, 340) : null, figTitle = R.figure ? tr('Figure 1. {l}', { l: R.legend }) : '';
      const word = async () => {
        try {
          const blocks = [{ kind: 'title', text: p.title || p.name }, { kind: 'heading', text: tr('Methods') }, { kind: 'para', runs: [R.methods || ''] }, { kind: 'heading', text: tr('Results') }, { kind: 'para', runs: [R.results || ''] },
            ...R.tables.flatMap((x, i) => (x.rows.length ? [{ kind: 'table', title: [{ text: tr('Table {n}. {t}.', { n: i + 1, t: x.title }), bold: true }], columns: x.columns, rows: x.rows, fit: true }] : [{ kind: 'para', runs: [tr('Table {n}. {t}.', { n: i + 1, t: x.title })] }]).concat((x.notes || []).map(n => ({ kind: 'para', runs: [n] })))),
            ...(R.notes || []).map(n => ({ kind: 'para', runs: [n] }))];
          if (f && root.TallyReport && root.TallyReport.raster) {
            const png = await root.TallyReport.raster(f.svg, 150, Math.round(150 * 340 / 560), 300);
            blocks.push({ kind: 'figure', png, svg: f.svg, wMm: 150, hMm: Math.round(150 * 340 / 560), caption: [[{ text: figTitle }]] });
          }
          const bytes = root.TallyReportDocx.build(blocks, { title: p.name });
          await root.TallyApp.saveFile(`${fileBase(p)} - ${tr('Report')}.docx`, bytes, 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
        } catch (x) { root.TallyApp.say(tr('Could not make the Word file: {m}', { m: (x && x.message) || String(x) }), 'error'); }
      };
      host.replaceChildren(el('div', { class: 'pg rp sc-report' },
        el('div', { class: 'rp-hd' }, el('h1', { text: p.name }),
          el('div', { class: 'rp-acts' },
            el('button', { type: 'button', class: 'btn', 'data-act': 'copy', onclick: () => root.TallyApp.copy(reportText(R, p.title || p.name)) }, tr('Copy')),
            el('button', { type: 'button', class: 'btn primary', 'data-act': 'word', onclick: word }, tr('Word (.docx)')))),
        el('div', { class: 'rp-body' },
          el('h2', { text: tr('Methods') }), el('p', { class: 'sc-methods', text: R.methods || '' }),
          el('h2', { text: tr('Results') }), el('p', { class: 'sc-results', text: R.results || '' }),
          ...tablesNodes(R, true), ...notesNodes(R),
          f ? el('figure', { class: 'rfig ds-fig' }, el('div', { class: 'svgbox', svg: f.svg }), el('figcaption', { text: figTitle })) : null)));
    });
  }

  /* the rules as the plan's seal lists them (plan-seal.js): one line, only when rules are set */
  function planLine(p) {
    const vr = p && p.plan ? rulesSource(p).vr : null; if (!vr || !Array.isArray(vr.rules) || !vr.rules.length) return '';
    const part = r => [r.min !== undefined ? tr('at least {v}', { v: r.min }) : '', r.max !== undefined ? tr('at most {v}', { v: r.max }) : '', r.integer ? tr('whole numbers') : '', Array.isArray(r.allowed) ? tr('one of {v}', { v: r.allowed.join(', ') }) : ''].filter(Boolean).join(', ');
    return vr.rules.map(r => `${r.column}: ${part(r)}`).join('; ') + (vr.sha256 ? ' ' + tr('(SHA-256 {h})', { h: vr.sha256.slice(0, 12) }) : '');
  }

  root.TallySheetChecks = { CHECKS, nameOf, use, active, readCell, constant, nearTies, rulesOf, read, record, pane, resultPage, figuresPage, reportPage, reportText, planLine, benfordFigure };
})(typeof globalThis !== 'undefined' ? globalThis : this);
