/* Tally datasheet details (Oscail Office), design sheet M1 (released 22 Nov 2026): the four header lines of a column
   (name, what it is, what it holds, unit), marks on cells (left out with its reason, died, note, corrected, needs
   attention; each symbol after the value), and calculated columns (Silk productivity = silk shell / cocoon x 100).
   Kept beside the cells: table.meta = { cols: [{ what, holds, unit, calc }], marks: { "row,col": { kind, text } } }.
   The CSV keeps only the cells (a calculated column is written as its numbers); the project keeps the meta.
   MIT License, Copyright (c) 2026 Daniel Brady. */
(function (root) {
  'use strict';
  const D = root.TallyData, { tr } = root.TALLY_T;
  const KINDS = ['out', 'died', 'note', 'corr', 'attn'];
  const HOLDS = ['Animal code', 'Group', 'Measurement', 'Calculated', 'Other'];
  const s = (v, max = 300) => typeof v === 'string' && v.length <= max ? v : '';

  /* the silkworm diets study (EXAMPLE.md, 22 Nov 2026): the worm is the unit; productivity is calculated */
  const EXAMPLES = {
    silkdiets: {
      cols: [{ what: 'one larva', holds: 'Animal code' }, { what: 'food given', holds: 'Group' },
        /* the measures' words are their titles ("Cocoon weight (g)"): one source for the sheet, figures and report (Daniel, 1 Dec 2026) */
        { holds: 'Measurement', unit: 'gram (g)' }, { holds: 'Measurement', unit: 'gram (g)' },
        { what: 'shell / cocoon x 100', holds: 'Calculated', unit: 'percent (%)', calc: { op: 'ratio100', a: 3, b: 2 } }],
      add: ['Silk productivity (%)'],
    },
    /* silkworm sexes by day (simulated; job mixed-route, 29 Nov 2026): one row per weighing, the larva is the unit, the day the occasion */
    silkdays: {
      cols: [{ what: 'one larva', holds: 'Animal code' }, { what: 'sex', holds: 'Group' }, { what: 'day of the fifth instar', holds: '' }, { what: 'weight', holds: 'Measurement', unit: 'milligram (mg)' }],
      labels: { sheet: { layout: 'long', readings: 'one', together: false }, cols: [{ role: 'id' }, { role: 'kind' }, { role: 'date' }, { role: 'measure', unit: 'mg', sort: 'number' }] },
    },
  };
  /* ---- the label rows (design title-row-b, released 27 Nov 2026; words: docs/jobs/question-flow/FLOW.md version 6):
     one row per field between the column titles and the data. A column's answers are kept with its other details:
     meta.cols[j].info = { holds, one, many, species, strain, started, kept, by, notes, measured, sort } (only the ones
     answered), meta.cols[j].copied = the fields whose answer was copied from another column (shown in grey). The unit
     and the date measured are the title's own (meta.cols[j].unit, .date), so the header and the label rows agree. */
  const I_TEXT = { one: 60, many: 60, species: 120, strain: 120, started: 40, kept: 120, by: 120, notes: 300, measured: 120 };
  const I_HOLDS = ['id', 'group', 'sex', 'measure', 'date', 'other'], I_SORT = ['number', 'ratio', 'count', 'score', 'yesno', 'category', 'time'];
  const LKEYS = ['holds', 'one', 'measured', 'unit', 'sort', 'dmeasured', 'species', 'strain', 'started', 'kept', 'by', 'notes'];
  const M_KEYS = ['measured', 'unit', 'sort', 'dmeasured'];
  function cleanInfo(o) {
    if (!o || typeof o !== 'object') return null;
    const out = {}, has = k => Object.prototype.hasOwnProperty.call(o, k);   /* only what the record itself holds */
    if (has('holds') && I_HOLDS.includes(o.holds)) out.holds = o.holds;
    if (has('sort') && I_SORT.includes(o.sort)) out.sort = o.sort;
    for (const [k, max] of Object.entries(I_TEXT)) if (has(k) && typeof o[k] === 'string' && o[k] && o[k].length <= max) out[k] = o[k];
    return Object.keys(out).length ? out : null;
  }
  function cleanMeta(m, ncols) {
    const cols = Array.from({ length: ncols }, (_, j) => {
      const c = m && Array.isArray(m.cols) && m.cols[j] && typeof m.cols[j] === 'object' ? m.cols[j] : {};
      const calc = c.calc && c.calc.op === 'ratio100' && Number.isInteger(c.calc.a) && Number.isInteger(c.calc.b) && c.calc.a >= 0 && c.calc.b >= 0 && c.calc.a < ncols && c.calc.b < ncols ? { op: 'ratio100', a: c.calc.a, b: c.calc.b } : null;
      const out = { what: s(c.what, 120), holds: HOLDS.includes(c.holds) ? c.holds : '', unit: s(c.unit, 60), calc };
      if (typeof c.width === 'number' && c.width >= 1 && c.width <= 60) out.width = c.width;   /* set by the user, in rem */
      if (c.align && ['left', 'center', 'right'].includes(c.align.h) && ['top', 'middle', 'bottom'].includes(c.align.v)) out.align = { h: c.align.h, v: c.align.v };   /* the column's alignment, set by the user (5 Dec 2026) */
      if (typeof c.date === 'string' && c.date.length <= 40) out.date = c.date;   /* the date or time the title names (Daniel, 27 Nov 2026: "There will be a field for that"); '' when the user says it names none */
      /* the label rows (design title-row-b, 27 Nov 2026): the answers of this column, and which of them were copied
         from another column; a sheet saved before them has neither */
      const info = cleanInfo(c.info); if (info) out.info = info;
      if (Array.isArray(c.copied)) { const cp = LKEYS.filter(k => c.copied.includes(k)); if (cp.length) out.copied = cp; }
      /* the groups the user renamed on another page (names.js setGroup): value -> name shown; the cells keep their values */
      const shown = root.TallyNames && c.shown ? root.TallyNames.cleanShown(c.shown) : null; if (shown) out.shown = shown;
      return out;
    });
    const marks = {};
    if (m && m.marks && typeof m.marks === 'object') for (const [k, v] of Object.entries(m.marks).slice(0, 20000)) {
      if (/^\d{1,7},\d{1,4}$/.test(k) && v && KINDS.includes(v.kind)) marks[k] = { kind: v.kind, text: s(v.text) };
    }
    const out = { cols, marks }, labels = cleanLabels(m && m.labels, ncols);
    if (m && typeof m.rowH === 'number' && m.rowH >= 1 && m.rowH <= 10) out.rowH = m.rowH;
    /* a cell's bold, italic, underline and strikethrough, by "row,column" (Daniel, 6 Dec 2026: "yes allow bold, italic, underline and strikethrough in cells. this menu is built, reuse the one we have"): the look only; the value is never touched */
    if (m && m.fmt && typeof m.fmt === 'object' && !Array.isArray(m.fmt)) {
      const fmt = {}; for (const [k, v] of Object.entries(m.fmt).slice(0, 20000)) { if (!/^\d{1,7},\d{1,4}$/.test(k) || !v || typeof v !== 'object') continue; const o = {}; for (const x of ['b', 'i', 'u', 's']) if (v[x] === true) o[x] = true; if (typeof v.bg === 'string' && /^#[0-9a-fA-F]{6}$/.test(v.bg)) o.bg = v.bg; if (typeof v.fg === 'string' && /^#[0-9a-fA-F]{6}$/.test(v.fg)) o.fg = v.fg; if (Object.keys(o).length) fmt[k] = o; }
      if (Object.keys(fmt).length) out.fmt = fmt;
    }
    /* the figure's labels as checked once the data are in (panel.js C18): title, axis titles, the title-row fields in the legend */
    if (m && m.figure && typeof m.figure === 'object') {
      const f = m.figure, o = {}, str = (v, n) => (typeof v === 'string' && v.length <= n ? v : null);
      for (const [k, n] of [['title', 200], ['x', 120], ['y', 120]]) { const v = str(f[k], n); if (v !== null) o[k] = v; }
      if (Array.isArray(f.legend)) o.legend = ['species', 'strain', 'started', 'kept', 'by'].filter(k => f.legend.includes(k));
      if (Object.keys(o).length) out.figure = o;
    }   /* the rows' height set by the user, in rem (Daniel, 5 Dec 2026: "the user can double click and it'll fit ... or they can change it to whatever size they want") */
    if (labels) out.labels = labels;
    /* the Copy ticks of the label rows (labels.js), kept with the sheet once the user has changed one: meta.ticks =
       { field: true or false }, only the fields of the label rows; a sheet saved before them has none and opens
       with the ticks of the design */
    if (m && m.ticks && typeof m.ticks === 'object' && !Array.isArray(m.ticks)) {
      const tk = {}; for (const k of LKEYS) if (Object.prototype.hasOwnProperty.call(m.ticks, k) && typeof m.ticks[k] === 'boolean') tk[k] = m.ticks[k];
      if (Object.keys(tk).length) out.ticks = tk;
    }
    /* the data as they came in, until the user confirms them in the right panel (Daniel, 29 Nov 2026: "the detector
       suggests; the user confirms"): check = { names: whether a row of the sheet's is the column names }, kept until
       confirmed; above = the lines above the names, cell by cell, kept as text and shown above the sheet, never
       deleted. A sheet saved before either has neither: confirmed, with nothing above. A damaged record is dropped. */
    if (m && Array.isArray(m.above) && m.above.length <= ABOVE_MOST && m.above.every(r => Array.isArray(r) && r.length <= D.LIMITS.cols && r.every(v => typeof v === 'string' && v.length <= D.LIMITS.cellChars)) && m.above.length) out.above = m.above.map(r => r.slice());
    if (m && m.check && typeof m.check === 'object' && typeof m.check.names === 'boolean') {
      out.check = { names: m.check.names };
      /* the names row as it came in, so a choice of another row rebuilds it exactly (a real name "Column 9" included) */
      const r = m.check.raw;
      if (m.check.names && Array.isArray(r) && r.length <= D.LIMITS.cols && r.every(v => typeof v === 'string' && v.length <= D.LIMITS.cellChars)) out.check.raw = r.slice();
    }
    return out;
  }
  /* the labels of the right panel (docs/jobs/handover-spec/SPEC.md sections 3 and 5; the record TallyHandover.build
     reads): one record for the sheet and one per column, every field checked against the values the hand-over knows */
  const L_SHEET = { layout: ['long', 'wide'], differs: ['given', 'kind', 'when', 'measurements'], readings: ['one', 'several'], reached: ['each', 'holder', 'above', 'unknown'] };
  const L_SOME = ['one', 'several'], L_CONDUCT = { start: L_SOME, rooms: L_SOME, unit: L_SOME, shelf: L_SOME, placed: ['random', 'none', 'order', 'unknown'], together: [true, false], conditions: ['same', 'differ', 'unknown'], measurers: L_SOME, given: ['room'], whoPerColumn: [true], startPerColumn: [true], whoPerGroup: [true, 'some'] };
  /* seenalive, founddead: the day each one was last seen alive and the day it was found dead, for deaths seen only at checks (icluster; job allow-for, 6 Dec 2026) */
  const L_ROLE = ['id', 'given', 'kind', 'holder', 'above', 'start', 'source', 'date', 'measure', 'covariate', 'event', 'exposure', 'seenalive', 'founddead', 'none'];
  const L_SORT = ['number', 'ratio', 'count', 'yesno', 'category', 'score', 'time'];
  function cleanLabels(l, ncols) {
    if (!l || typeof l !== 'object' || !l.sheet || typeof l.sheet !== 'object' || !Array.isArray(l.cols)) return null;
    const sheet = {};
    for (const [k, ok] of Object.entries(L_SHEET)) if (ok.includes(l.sheet[k])) sheet[k] = l.sheet[k];
    for (const k of ['paired', 'together', 'startRepeat']) if (typeof l.sheet[k] === 'boolean') sheet[k] = l.sheet[k];
    /* how the study was run, from the title row and the panel's questions on start day, place and who measured
       (panel.js conductOf): only the values the hand-over knows */
    if (l.sheet.conduct && typeof l.sheet.conduct === 'object') {
      const c = {}, has = k => Object.prototype.hasOwnProperty.call(l.sheet.conduct, k);
      for (const [k, ok] of Object.entries(L_CONDUCT)) if (has(k) && ok.includes(l.sheet.conduct[k])) c[k] = l.sheet.conduct[k];
      if (Object.keys(c).length) sheet.conduct = c;
    }
    /* everything the user ticked on "What differs between ..." (several can hold at once; Daniel, 27 Nov 2026) */
    if (Array.isArray(l.sheet.differsAll)) { const all = L_SHEET.differs.filter(x => l.sheet.differsAll.includes(x)); if (all.length) sheet.differsAll = l.sheet.differsAll.filter((x, i, a) => all.includes(x) && a.indexOf(x) === i); }
    const cols = Array.from({ length: ncols }, (_, j) => {
      const c = l.cols[j] && typeof l.cols[j] === 'object' ? l.cols[j] : {}, o = { role: L_ROLE.includes(c.role) ? c.role : 'none' };
      if (s(c.unit, 60)) o.unit = c.unit;
      if (L_SORT.includes(c.sort)) o.sort = c.sort;
      if (typeof c.blankWhy === 'string' && /^[a-z_]{1,30}$/.test(c.blankWhy)) o.blankWhy = c.blankWhy;
      if (c.own === true) o.own = true;   /* a holder column that is the user's own: never taken away by the panel */
      /* "allowed for, not compared" (the panel's question C31; handover.js compared and allowed): only on a column of what was given or a kind */
      if (c.compare === 'allow' && (o.role === 'given' || o.role === 'kind')) o.compare = 'allow';
      /* a score typed as words: its words low to high, as the user put them (handover.js reads each word as its place) */
      if (o.sort === 'score' && Array.isArray(c.order)) { const w = c.order.slice(0, 30).filter(x => s(x, 60)).map(x => String(x)); if (w.length >= 2 && w.length === new Set(w).size) o.order = w; }
      /* the reason of single empty cells (hand-over: cols[].blanks) */
      if (Array.isArray(c.blanks)) { const b = c.blanks.slice(0, 20000).filter(x => x && Number.isInteger(x.row) && x.row >= 0 && typeof x.why === 'string' && /^[a-z_]{1,30}$/.test(x.why)).map(x => ({ row: x.row, why: x.why, text: s(x.text) })); if (b.length) o.blanks = b; }
      return o;
    });
    /* rows (or cells) left out, each with its reason as text */
    if (Array.isArray(l.sheet.left)) {
      const left = l.sheet.left.slice(0, 20000).filter(x => x && Number.isInteger(x.row) && x.row >= 0 && (x.col === undefined || (Number.isInteger(x.col) && x.col >= 0 && x.col < ncols)))
        .map(x => Object.assign({ row: x.row, why: typeof x.why === 'string' && /^[a-z_]{1,30}$/.test(x.why) ? x.why : 'left_out', text: s(x.text) }, x.col === undefined ? {} : { col: x.col }));
      if (left.length) sheet.left = left;
    }
    /* rows the user does not trust, kept in the analysis and flagged, each with its reason (Daniel, 27 Nov 2026:
       nothing is removed "without the user absolutely saying, yes, remove this") */
    if (Array.isArray(l.sheet.flagged)) {
      const f = l.sheet.flagged.slice(0, 20000).filter(x => x && Number.isInteger(x.row) && x.row >= 0).map(x => ({ row: x.row, text: s(x.text) }));
      if (f.length) sheet.flagged = f;
    }
    /* grouped scatter / regression settings persisted with the sheet */
    if (l.sheet.relate && typeof l.sheet.relate === 'object' && Number.isInteger(l.sheet.relate.x) && Number.isInteger(l.sheet.relate.y) && l.sheet.relate.x >= 0 && l.sheet.relate.x < ncols && l.sheet.relate.y >= 0 && l.sheet.relate.y < ncols && l.sheet.relate.x !== l.sheet.relate.y) {
      const r0 = l.sheet.relate;
      const g = Number.isInteger(r0.group) && r0.group >= 0 && r0.group < ncols ? r0.group : -1;
      sheet.relate = { x: r0.x, y: r0.y, group: g, showLine: r0.showLine !== false, showBand: r0.showBand !== false };
    }
    /* repeated-measures / time-course growth curve settings persisted with the sheet */
    if (l.sheet.timeCourse && typeof l.sheet.timeCourse === 'object' && Array.isArray(l.sheet.timeCourse.cols)) {
      const tc = l.sheet.timeCourse;
      const cs = [...new Set(tc.cols.filter(j => Number.isInteger(j) && j >= 0 && j < ncols))];
      if (cs.length >= 2) {
        const g = Number.isInteger(tc.group) && tc.group >= 0 && tc.group < ncols ? tc.group : -1;
        const eb = ['ci95', 'sd', 'iqr', 'none'].includes(tc.errorBar) ? tc.errorBar : 'ci95';
        sheet.timeCourse = { cols: cs, group: g, errorBar: eb, showIndiv: tc.showIndiv === true };
      }
    }
    /* direct descriptive figure-only selection (no statistical test run yet; Daniel, 13 Dec 2026) */
    if (l.sheet.plotSpec && typeof l.sheet.plotSpec === 'object' && Array.isArray(l.sheet.plotSpec.cols)) {
      const ps = l.sheet.plotSpec;
      const PLOT_MODES = ['groups', 'wideGroups', 'scatter', 'timecourse', 'single'];
      const cs = [...new Set(ps.cols.filter(j => Number.isInteger(j) && j >= 0 && j < ncols))].slice(0, 60);
      if (cs.length >= 1 && PLOT_MODES.includes(ps.mode)) {
        const g = Number.isInteger(ps.group) && ps.group >= 0 && ps.group < ncols ? ps.group : -1;
        sheet.plotSpec = { mode: ps.mode, cols: cs, group: g, paired: ps.paired === true, figureOnly: ps.figureOnly !== false };
      }
    }
    return { sheet, cols };
  }
  function applyMeta(t, m) { t.meta = cleanMeta(m, t.cols.length); recalc(t); return t; }
  function exampleMeta(t, name, opts) {
    const f = (root.TALLY_FIELD_EXAMPLES || []).find(x => x.id === name), e = EXAMPLES[name] || (f && { cols: f.cols });
    if (!e) return t;
    for (const n of e.add || []) if (!t.cols.some(c => c.name === n)) t.cols.push({ name: n, cells: new Array(t.rows).fill('') });
    /* Raw sample datasets use the modern editable header-label model (titled(t) === true) so users can inspect and edit every column freely */
    if (opts && opts.modern && Array.isArray(e.cols)) {
      const mapHolds = h => (h === 'Animal code' ? 'id' : h === 'Group' ? 'group' : h === 'Measurement' ? 'measure' : 'other');
      const shortU = u => { const m = /\(([^()]+)\)\s*$/.exec(String(u || '')); return m ? m[1].trim() : String(u || '').trim(); };
      const cols = e.cols.map(c => {
        const info = {};
        if (c && c.holds) info.holds = mapHolds(c.holds);
        if (c && c.what && info.holds !== 'measure') info.one = c.what;
        return { what: '', holds: '', unit: shortU(c && c.unit), calc: null, ...(Object.keys(info).length ? { info } : {}) };
      });
      return applyMeta(t, { cols, marks: {} });
    }
    return applyMeta(t, Object.assign({ cols: e.cols, marks: {} }, e.labels ? { labels: e.labels } : {}));
  }
  const metaOf = t => t.meta ? Object.assign({ cols: t.meta.cols, marks: t.meta.marks }, t.meta.rowH ? { rowH: t.meta.rowH } : {}, t.meta.fmt && Object.keys(t.meta.fmt).length ? { fmt: t.meta.fmt } : {}, t.meta.figure ? { figure: t.meta.figure } : {}, t.meta.labels ? { labels: t.meta.labels } : {}, t.meta.ticks ? { ticks: t.meta.ticks } : {}, t.meta.above ? { above: t.meta.above } : {}, t.meta.check ? { check: t.meta.check } : {}) : null;
  function ensure(t) {
    if (!t.meta) t.meta = cleanMeta(null, t.cols.length);
    if (!t.meta.marks || typeof t.meta.marks !== 'object') t.meta.marks = {};
    while (t.meta.cols.length < t.cols.length) t.meta.cols.push({ what: '', holds: '', unit: '', calc: null });
    if (t.meta.cols.length > t.cols.length) t.meta.cols.length = t.cols.length;
    return t.meta;
  }
  /* a calculated column's cells, from its sources, rounded for display only by the sheet (kept to 6 decimals here) */
  function recalc(t) {
    const m = ensure(t);
    m.cols.forEach((c, j) => {
      if (!c.calc || !t.cols[j]) return;
      const A = t.cols[c.calc.a], B = t.cols[c.calc.b]; if (!A || !B) return;
      for (let r = 0; r < t.rows; r++) {
        const a = D.parseNumber(A.cells[r]), b = D.parseNumber(B.cells[r]);
        t.cols[j].cells[r] = a !== null && a !== undefined && b ? String(+(a / b * 100).toFixed(6)) : '';
      }
    });
  }
  const isCalc = (t, c) => !!(t.meta && t.meta.cols[c] && t.meta.cols[c].calc);
  const mark = (t, r, c) => (t.meta && t.meta.marks && t.meta.marks[r + ',' + c]) || null;
  function setMark(t, r, c, kind, text) {
    const m = ensure(t), k = r + ',' + c;
    if (!kind) delete m.marks[k]; else m.marks[k] = { kind, text: s(String(text || '').slice(0, 300)) };
  }
  /* the four header lines: a name without its unit (the unit is line 4), what it is, what it holds, the unit */
  function header(t, c) {
    const col = t.cols[c], m = (t.meta && t.meta.cols[c]) || {};
    const unit = m.unit || '', short = unit ? col.name.replace(/\s*\([^)]*\)\s*$/, '') : col.name;
    return [short, m.what || '', m.holds ? tr(m.holds) : '', unit];
  }
  /* complete: every measurement of every row that has an animal code is filled in or marked */
  function complete(t) {
    const m = ensure(t), id = m.cols.findIndex(c => c.holds === 'Animal code');
    const meas = m.cols.map((c, j) => c.holds === 'Measurement' ? j : -1).filter(j => j >= 0);
    if (id < 0 || !meas.length) return false;
    let rows = 0;
    for (let r = 0; r < t.rows; r++) {
      if (!String(t.cols[id].cells[r] || '').trim()) continue;
      rows++;
      for (const j of meas) if (!String(t.cols[j].cells[r] || '').trim() && !mark(t, r, j)) return false;
    }
    return rows > 0;
  }
  /* what a cell shows: every number in a column with the same decimals (the most any of its cells was typed with,
     so 0.28 in a column of 0.247 shows 0.280); a calculated column with 2. The cell itself keeps what was typed. */
  function decimals(t, c) {
    if (isCalc(t, c)) return 2;
    let d = 0;
    for (const v of t.cols[c].cells) { const k = typedDecimals(v); if (k > d) d = Math.min(k, 10); }
    return d;
  }
  /* the decimals a cell was typed with; 12 or more significant digits are a spreadsheet's binary noise
     (1.7234999999999999), read as the number they stand for (1.7235) (J6 point 105) */
  function typedDecimals(v) {
    /* 4e-3 has 3 decimals, 1.5e-2 has 3, 2e3 none: the power of ten counted, as the pages count it (families/registry.js places) */
    const e = /^\s*[-+]?(\d*)(?:\.(\d+))?[eE]([-+]?\d+)\s*$/.exec(String(v)); if (e) return Math.max(0, (e[2] || '').length - Number(e[3]));
    const m = /^\s*[-+]?(\d*)\.(\d+)\s*$/.exec(String(v)); if (!m) return 0;
    if ((m[1].replace(/^0+/, '') + m[2]).replace(/^0+/, '').length < 12) return m[2].length;
    const s = String(Number(Number(String(v).trim()).toPrecision(12))), x = /\.(\d+)$/.exec(s);
    return /e/i.test(s) ? m[2].length : x ? x[1].length : 0;
  }
  /* the decimals the sheet shows for a column (J6 point 105, Daniel, 3 Dec 2026: "for a weight in grams, you only need
     one or two decimal places"): 3 significant figures of the column's middle value, at least 2 decimals, never more
     than were typed. Only what is shown: the cell keeps what was typed. */
  function shownDecimals(t, c) {
    const d = decimals(t, c); if (isCalc(t, c) || d <= 2) return d;
    const xs = t.cols[c].cells.map(v => (/^\s*[-+]?(\d+\.?\d*|\.\d+)\s*$/.test(String(v)) ? Math.abs(D.parseNumber(v)) : NaN)).filter(x => Number.isFinite(x) && x > 0).sort((a, b) => a - b);
    if (!xs.length) return d;
    const mid = xs[Math.floor(xs.length / 2)], sf3 = Math.max(0, 2 - Math.floor(Math.log10(mid)));
    return Math.min(d, Math.max(2, sf3));
  }
  /* a cell shown with `d` decimals: a value that is not zero is never shown as 0; it gets enough decimals for 2
     significant figures, never more than it was typed with (independent check, J6) */
  function cellDecimals(v, d) {
    const n = D.parseNumber(v); if (!n || Math.abs(n) >= 0.5 * Math.pow(10, -d)) return d;
    return Math.max(d, Math.min(typedDecimals(v), 1 - Math.floor(Math.log10(Math.abs(n)))));
  }
  function shown(t, c, v, d) {
    const n = D.parseNumber(v);
    if (n === null || n === undefined || !/^\s*[-+]?(\d+\.?\d*|\.\d+)\s*$/.test(String(v))) return v;
    return n.toFixed(d === undefined ? decimals(t, c) : d);
  }
  /* a value of the wrong kind for its column (TS-S-31), shown in the sheet, never blocked or changed: text in a
     measurement column (blank and NA are fine), or a group label that differs from the usual spelling of the same
     label only by case or spaces (anywhere in it). Returns r => null | { kind: 'text' } | { kind: 'variant', like } */
  const NA = /^\s*(na|n\/a)\s*$/i;
  function misfits(t, c) {
    const m = t.meta && t.meta.cols[c], col = t.cols[c];
    if (!m || !col) return () => null;
    if (m.holds === 'Measurement') return r => { const v = col.cells[r]; return D.cellKind(v) === 'text' && !NA.test(String(v)) ? { kind: 'text' } : null; };
    if (m.holds !== 'Group') return () => null;
    const key = v => String(v).replace(/\s+/g, '').toLowerCase(), seen = new Map();
    for (let r = 0; r < t.rows; r++) {
      const v = col.cells[r]; if (D.cellKind(v) === 'blank') continue;
      const k = key(v), raw = String(v); let g = seen.get(k); if (!g) seen.set(k, g = new Map());
      g.set(raw, (g.get(raw) || 0) + 1);
    }
    /* the usual spelling is the one used most; when two are used equally often, every spelling is shown */
    const spell = new Map();
    for (const [k, g] of seen) if (g.size > 1) spell.set(k, [...g].sort((a, b) => b[1] - a[1]));
    return r => {
      const v = col.cells[r]; if (!spell.size || D.cellKind(v) === 'blank') return null;
      const g = spell.get(key(v)); if (!g) return null;
      const raw = String(v), top = g[0][1] > g[1][1] ? g[0][0] : null;
      return raw === top ? null : { kind: 'variant', like: g.find(x => x[0] !== raw)[0] };
    };
  }
  /* ---- the title row (right panel, 26 Nov 2026; Daniel 24 Nov: "The top row is the name row") ----
     The header of a column is its title: the name as typed, with its unit in brackets, and under it what it holds.
     A sheet whose columns carry the older details (holds, a calculation) keeps the four header lines above. */
  const defaultName = (name, j) => /^Column \d+$/.test(String(name)) || name === tr('Column {n}', { n: j + 1 });
  /* the unit is read from the brackets at the end of a title, "Height 3 Mar (cm)" gives "cm"; it is never asked */
  /* The brackets hold a unit only when every part of them is one: a symbol with an SI prefix and a power (mg, mL,
     µmol, cm2, s-1), joined by / · * or "per" (mg/kg, g per day), a unit written out (grams, millilitres, days), or
     % and degrees. "Feed (A or B)" and "Weight (before)" give no unit (manager, 26 Nov 2026). */
  const U_SYM = 'm|g|L|l|s|min|h|d|mol|M|N|Pa|J|W|V|A|Hz|Bq|Gy|Sv|K|C|F|Da|bp|U|IU|cal|bar|eV|Ω|ohm';
  const U_WORD = '(?:(?:kilo|centi|milli|micro|nano|pico)?(?:gram|metre|meter|litre|liter|mole|second|joule|watt|volt|pascal|newton|dalton|calorie)s?|minutes?|hours?|days?|weeks?|months?|years?|sec|secs|hr|hrs|wk|wks|yr|yrs|percent|degrees?|rpm|ppm|ppb|ppt|cfu|pfu|cells?|counts?|beats?|breaths?|units?|fold|AU|a\\.u\\.|OD|cpm|dpm|bpm|pH|mmHg|kcal)';
  const U_PART = new RegExp('^(?:%|‰|°|°[CFK]|(?:Y|Z|E|P|T|G|M|k|h|da|d|c|m|µ|μ|u|n|p|f|a)?(?:' + U_SYM + ')(?:\\^?[-−]?[1-4]|[²³])?|' + U_WORD + '(?:\\^?[-−]?[1-4]|[²³])?)$');
  const isUnit = text => {
    const parts = String(text).trim().split(/\s*[\/·*×.]\s*|\s+per\s+|\s+/).filter(Boolean);
    return parts.length > 0 && parts.length <= 6 && parts.every(x => U_PART.test(x));
  };
  const unitOf = name => { const m = /\(([^()]{1,60})\)\s*$/.exec(String(name)); return m && isUnit(m[1]) ? m[1].trim() : ''; };
  const titled = t => !(t.meta && t.meta.cols.some(c => c.holds || c.calc));
  /* the date or time a title names: "3 Mar", "March 3 2026", "2026-03-03", "Day 14", "week 2". -> { text, kind, n }
     (kind 'date': n in days; else n counted in `kind`), or null. Like the unit, it is read from the title the user
     typed and shown back in the title row, where the user sees and corrects it. */
  const MON = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
  const MON_RE = 'jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?';
  const D_DM = new RegExp('(?:^|[^\\w])((\\d{1,2})(?:st|nd|rd|th)?\\s+(' + MON_RE + ')\\.?(?:\\s+(\\d{4}))?)(?![\\w])', 'i');
  const D_MD = new RegExp('(?:^|[^\\w])((' + MON_RE + ')\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s+(\\d{4}))?)(?![\\w])', 'i');
  const D_ISO = /(?:^|[^\w])((\d{4})-(\d{2})-(\d{2}))(?![\w])/, D_N = /(?:^|[^\w])((day|week|month|hour)\s*(\d{1,4}))(?![\w])/i;
  const dayNo = (y, m, d) => (m >= 0 && m < 12 && d >= 1 && d <= 31 ? Math.round(Date.UTC(y || 2001, m, d) / 864e5)   /* a date without its year is counted in a year of 365 days */ : NaN);
  function dateOf(text) {
    const v = String(text); let m;
    if ((m = D_ISO.exec(v))) return { text: m[1], kind: 'date', n: dayNo(+m[2], +m[3] - 1, +m[4]), year: true };
    if ((m = D_DM.exec(v))) return { text: m[1], kind: 'date', n: dayNo(m[4] ? +m[4] : 0, MON.indexOf(m[3].slice(0, 3).toLowerCase()), +m[2]), year: !!m[4] };
    if ((m = D_MD.exec(v))) return { text: m[1], kind: 'date', n: dayNo(m[4] ? +m[4] : 0, MON.indexOf(m[2].slice(0, 3).toLowerCase()), +m[3]), year: !!m[4] };
    if ((m = D_N.exec(v))) return { text: m[1], kind: m[2].toLowerCase(), n: +m[3] };
    return null;
  }
  /* what the title row shows is the viewer's choice (Daniel, 27 Nov 2026: "it's selectable what information is seen,
     so you don't have to see centimeters"): the unit and the date, each shown or hidden; kept on this computer
     (localStorage "tally.titlerow", an internal name that never changes) */
  const SHOW = { unit: true, date: true };
  try { const o = JSON.parse(root.localStorage.getItem('tally.titlerow') || 'null'); if (o && typeof o === 'object') for (const k of ['unit', 'date']) if (typeof o[k] === 'boolean') SHOW[k] = o[k]; } catch { /* no storage: both shown */ }
  const shows = k => SHOW[k] === true;
  function setShow(k, on) { if (!(k in SHOW)) return; SHOW[k] = !!on; try { root.localStorage.setItem('tally.titlerow', JSON.stringify(SHOW)); } catch { /* lasts this visit */ } }
  /* the fields of a title: "Height 3 Mar (cm)" is the measurement "Height", the unit "cm" and the date "3 Mar" */
  function parts(t, c) {
    const col = t.cols[c], m = (t.meta && t.meta.cols[c]) || {}, name = defaultName(col.name, c) ? '' : String(col.name);
    /* the brackets are taken off the title only when they hold a unit: a unit typed in the label rows never hides "(before)" */
    const unit = m.unit || '', bare = unit && unitOf(name) ? name.replace(/\s*\([^()]*\)\s*$/, '') : name;
    /* a date the user typed is shown whole, with its time ("28 Oct 2026, 09:00") */
    const when = typeof m.date === 'string' ? (m.date ? Object.assign({ kind: '', n: NaN }, dateOf(m.date), { text: m.date }) : null) : dateOf(bare);
    let base = when && bare.includes(when.text) ? bare.replace(when.text, ' ').replace(/\s+/g, ' ').replace(/^[\s,;:-]+|[\s,;:-]+$|\s+(?:on|at)$/gi, '').trim() : bare;
    const alone = !base; if (alone) base = bare;   /* a title that is only a date is the name itself */
    return { name, base, unit, date: when && !alone ? when.text : '', when };
  }
  /* the two lines a titled column shows: the measurement, then its unit ("Height (cm)"), and the date on the next
     line, never "Height 3 Mar (cm)" (Daniel, 24 and 27 Nov 2026); a column not yet named shows nothing */
  function title(t, c) {
    const p = parts(t, c), m = (t.meta && t.meta.cols[c]) || {};
    if (!p.name) return ['', m.what || ''];
    const date = shows('date') ? p.date : '';
    return [p.base + (p.unit && shows('unit') ? ' (' + p.unit + ')' : ''), date || m.what || ''];
  }
  /* a column as a question names it: "Height on 3 Mar" */
  function spoken(t, c) { const p = parts(t, c); return p.date ? p.base + (p.when.kind === 'date' ? ' ' + tr('on') + ' ' : ', ') + p.date : p.base || letter(c); }
  /* A paste gives the titles when it starts on row 1, its first line holds text (the rule D.tableFromRows uses for a
     file's header), and every column it lands on is still unnamed and empty: a title the user has is never replaced
     and a value is never taken for a title in a sheet that holds data. */
  function takesTitles(t, r0, c0, rows) {
    if (r0 !== 0 || !rows.length || !rows[0].some(v => D.cellKind(v) === 'text')) return false;
    let width = 0; for (const x of rows) if (x.length > width) width = x.length;
    for (let j = c0; j < Math.min(c0 + width, t.cols.length); j++) {
      const col = t.cols[j], m = t.meta && t.meta.cols[j];
      if (!defaultName(col.name, j) || (m && (m.what || m.holds || m.unit || m.calc))) return false;
      for (let r = 0; r < t.rows; r++) if (D.cellKind(col.cells[r]) !== 'blank') return false;
    }
    return true;
  }
  /* Row 1 typed as the column titles (Daniel's four-persona test, 9 Dec 2026, item 2: "Liver TG (mg/g)" above 44.2, "Silk shell weight (g)"
     above 0.21): no filled column has a title yet, every filled column has text in row 1, and at least one has numbers under that text.
     -> the filled columns (indexes), or null. A sheet whose names are waiting to be confirmed (pending) is the paste detector's to settle. */
  function row1Titles(t) {
    if (!t || !Array.isArray(t.cols) || !(t.rows > 1) || pending(t) || !titled(t)) return null;
    const k = v => D.cellKind(v), filled = t.cols.map((c, j) => j).filter(j => t.cols[j].cells.slice(0, t.rows).some(v => k(v) !== 'blank'));
    if (!filled.length || filled.some(j => !defaultName(t.cols[j].name, j) || k(t.cols[j].cells[0]) !== 'text')) return null;
    const under = j => t.cols[j].cells.slice(1, t.rows).filter(v => k(v) !== 'blank');
    return filled.some(j => { const u = under(j); return u.length > 0 && u.every(v => k(v) === 'number'); }) ? filled : null;
  }
  /* Row 1 becomes the titles of the given columns and their values move up one row; a cell's format and mark move with its value, and row 1's
     go with it into the title. The caller records the step for Undo first (grid.js record). -> true when it changed the sheet */
  function useRow1(t, filled) {
    filled = filled || row1Titles(t); if (!filled || !filled.length) return false;
    ensure(t);
    setTitles(t, 0, t.cols.map((c, j) => (filled.includes(j) ? String(c.cells[0]) : '')));
    for (const j of filled) { const c = t.cols[j].cells; c.splice(0, 1); c.push(''); }
    const m = t.meta || {};
    for (const key of ['fmt', 'marks']) if (m[key] && typeof m[key] === 'object') {
      const moved = {};
      for (const x of Object.keys(m[key])) { const at = /^(\d+),(\d+)$/.exec(x); if (!at) { moved[x] = m[key][x]; continue; } const r = +at[1], c = +at[2];
        if (!filled.includes(c)) moved[x] = m[key][x]; else if (r > 0) moved[(r - 1) + ',' + c] = m[key][x]; }
      m[key] = moved;
    }
    return true;
  }
  const RATIO_NAME = /\b(ratio|proportion|percent|percentage|fraction|rate|share)\b|%|‰/i;
  /* the titles of the columns from c0 on: each name as typed (a blank title leaves the column unnamed), its unit kept */
  function setTitles(t, c0, names) {
    const m = ensure(t);
    names.forEach((v, i) => {
      const j = c0 + i, name = String(v ?? '').replace(/\s+/g, ' ').trim(); if (!t.cols[j] || !name) return;
      t.cols[j].name = name.slice(0, 300); m.cols[j].unit = s(unitOf(name), 60);
      const d = dateOf(m.cols[j].unit ? name.replace(/\s*\([^()]*\)\s*$/, '') : name); if (d) m.cols[j].date = d.text.slice(0, 40); else delete m.cols[j].date;
      if ((m.cols[j].unit === '%' || m.cols[j].unit === '\u2030' || RATIO_NAME.test(name)) && !(m.cols[j].info && m.cols[j].info.sort)) {
        m.cols[j].info = Object.assign({}, m.cols[j].info, { holds: (m.cols[j].info && m.cols[j].info.holds) || 'measure', sort: 'ratio' });
      }
    });
  }
  /* ---- data that have just come in: the detector suggests, the user confirms (Daniel, 29 Nov 2026) ----
     After a paste into an empty sheet or a file opened, the rows go in as data.js suggestNames reads them: the title
     lines above the names are kept in meta.above, the names row gives the titles, the rest are the data, and
     meta.check says it is not confirmed yet. Until the user confirms in the right panel, nothing is calculated and
     no test is offered (pending). The rows as they came in are read back from the sheet (rawRows), so the user can
     choose another row for the names (layout) any number of times; nothing is lost on the way. */
  const ABOVE_MOST = 20;   /* the panel offers the first rows for the names (panel.js): never more lines above them */
  const pending = t => !!(t && t.meta && t.meta.check);
  /* most: the first rows only (the panel's list) */
  function rawRows(t, most = Infinity) {
    const m = t.meta || {}, out = (m.above || []).map(r => r.slice());
    if (m.check && m.check.names) out.push(Array.isArray(m.check.raw) ? m.check.raw.slice() : t.cols.map((c, j) => (defaultName(c.name, j) ? '' : c.name)));
    const lim = Math.min(t.rows, Math.max(0, most - out.length));
    let rows = 0; t.cols.forEach(c => { for (let r = Math.min(c.cells.length, lim) - 1; r >= rows; r--) if (D.cellKind(c.cells[r]) !== 'blank') { rows = r + 1; break; } });
    for (let r = 0; r < rows; r++) out.push(t.cols.map(c => String(c.cells[r] ?? '')));
    for (const r of out) { while (r.length && D.cellKind(r[r.length - 1]) === 'blank') r.pop(); }
    return out;
  }
  /* the sheet from rows as they came in, with row `names` as the names (-1: none), not yet confirmed */
  function fromRows(t, raw, names) {
    names = Number.isInteger(names) && names >= 0 && names < raw.length && names < ABOVE_MOST ? names : -1;
    const n = D.tableFromRows(names < 0 ? raw : raw.slice(names), t.name, { header: names < 0 ? 'none' : true });
    if (!n.cols.length) n.cols.push({ name: 'Column 1', cells: new Array(n.rows).fill('') });
    if (!Array.isArray(t.cols)) t.cols = [];
    /* the sheet keeps at least its size (the empty rows and columns the datasheet shows), as a paste does */
    const wide = t.cols.length, high = Number.isInteger(t.rows) ? t.rows : 0;
    t.cols.length = 0; for (const c of n.cols) t.cols.push(c);   /* the table's own list, refilled */
    for (let j = t.cols.length; j < wide; j++) { let k = j + 1; while (t.cols.some(c => c.name === `Column ${k}`)) k++; t.cols.push({ name: `Column ${k}`, cells: [] }); }
    t.rows = Math.max(n.rows, high); for (const c of t.cols) while (c.cells.length < t.rows) c.cells.push('');
    t.meta = cleanMeta(null, t.cols.length);
    if (names >= 0) setTitles(t, 0, raw[names].slice(0, t.cols.length));
    if (names > 0) t.meta.above = raw.slice(0, names).map(r => { const x = r.map(v => String(v)); while (x.length && D.cellKind(x[x.length - 1]) === 'blank') x.pop(); return x; });   /* the empty cells after a title are not kept */
    t.meta.check = names >= 0 ? { names: true, raw: raw[names].map(v => String(v)) } : { names: false };
    recalc(t);
    return t;
  }
  /* new data in: the detector's suggestion */
  const arrive = (t, raw, delim) => fromRows(t, raw, D.suggestNames(raw, delim));   /* delim: ',' for a .csv (data.js titleAbove) */
  /* the user's choice of the names row (-1: none), on the rows as they came in */
  function layout(t, names) { return fromRows(t, rawRows(t), names); }
  /* the row of the names in rawRows, or -1 */
  const namesRow = t => (t.meta && t.meta.check && t.meta.check.names ? (t.meta.above || []).length : -1);
  function confirm(t) { if (t && t.meta) delete t.meta.check; }
  /* ---- the label rows: fields, answers, copying (see the note above cleanInfo) ---- */
  /* the fields in the order of the rows; tick: ticked for copying when the rows open (Date measured is not, "because
     each column usually has its own date"; the picture TR-B.png leaves This column holds, Measured by and Notes
     unticked too); m: only a measurement column has it; living: only asked of living things */
  /* hide: a field nothing reads (header audit, 8 Dec 2026, docs/jobs/handover-2026-12-08/HEADER-AUDIT.md): not drawn in the label rows; an
     answer already saved is still kept, read and copied (rule 8) */
  const FIELDS = [
    { k: 'holds', name: 'This column holds', kind: 'select' },
    { k: 'one', name: 'Each row is one', tick: true },
    { k: 'measured', name: 'What was measured', m: true, tick: true, hide: true },
    { k: 'unit', name: 'Unit', m: true, tick: true, ph: 'mg, \u00b5g, g, mm, mL, d, %' },
    { k: 'sort', name: 'Type of number', m: true, kind: 'select', tick: true },
    { k: 'dmeasured', name: 'Date measured', m: true, date: true, ph: 'Date, and time if needed' },
    { sec: 'More information' },
    { k: 'species', name: 'Species', rec: true, tick: true, living: true, ph: 'Mus musculus' },
    { k: 'strain', name: 'Strain or line', rec: true, tick: true, living: true, ph: 'C57BL/6' },
    { k: 'started', name: 'Date started', date: true, tick: true },
    { k: 'kept', name: 'Where kept', tick: true, ph: 'room 2, rack B' },
    { k: 'by', name: 'Measured by', ph: 'Type a name' },
    { k: 'notes', name: 'Notes', ph: 'Anything else', hide: true }];
  const infoOf = (t, c) => (t.meta && t.meta.cols[c] && t.meta.cols[c].info) || {};
  /* the plural of a word, for "One is called mouse (mice)"; the user can type another */
  const ODD = { mouse: 'mice', person: 'people', child: 'children', man: 'men', woman: 'women', fish: 'fish', sheep: 'sheep', larva: 'larvae', pupa: 'pupae', fly: 'flies', leaf: 'leaves', calf: 'calves', foot: 'feet', tooth: 'teeth', fungus: 'fungi', bacterium: 'bacteria', embryo: 'embryos', species: 'species', deer: 'deer', louse: 'lice', ox: 'oxen', goose: 'geese' };
  function plural(word) {
    const w = String(word || '').trim(); if (!w) return '';
    const low = w.toLowerCase(), last = low.split(/\s+/).pop();
    if (Object.prototype.hasOwnProperty.call(ODD, last)) return w.slice(0, w.length - last.length) + ODD[last];
    if (/[^aeiou]y$/.test(low)) return w.slice(0, -1) + 'ies';
    if (/(s|x|z|ch|sh)$/.test(low)) return w + 'es';
    return w + 's';
  }
  /* the answer of a field as it is kept ('' when there is none). What was measured, the unit and the date measured
     start from the title the user typed ("Weight day 7 (g)": Weight, g, day 7); a plural starts from its singular. */
  function labelValue(t, c, k) {
    const m = (t.meta && t.meta.cols[c]) || {}, i = m.info || {};
    if (k === 'unit') return m.unit || '';
    if (k === 'dmeasured') return t.cols[c] ? parts(t, c).date : '';
    if (k === 'measured') return i.measured || (i.holds === 'measure' && t.cols[c] ? parts(t, c).base : '');
    if (k === 'many') return i.many || plural(i.one);
    return i[k] || '';
  }
  const HOLD_WORDS = { id: ['The ID of each {one}', 'An ID or a name'], group: ['The group each {one} was in', 'A group'], sex: ['The sex of each {one}', 'Sex'], measure: ['A measurement'], date: ['A date or a time'], other: ['Something else'] };
  const SORT_WORDS = { number: 'A measured amount, such as 21.4', ratio: 'A ratio, proportion, or percentage (e.g. 15.2%, 0.42)', count: 'A count, such as 12', score: 'A score or a rating', yesno: 'Yes or no, as 1 or 0', category: 'A code for a category', time: 'The time until something happened' };
  /* the choices of the two fields that are chosen, not typed: [value, words]; `one` is what one is called in column c */
  function labelChoices(t, c, k) {
    const one = infoOf(t, c).one || '';
    if (k === 'holds') return I_HOLDS.map(v => [v, one && HOLD_WORDS[v][0].includes('{one}') ? tr(HOLD_WORDS[v][0], { one }) : tr(HOLD_WORDS[v][1] || HOLD_WORDS[v][0])]);
    if (k === 'sort') return I_SORT.map(v => [v, tr(SORT_WORDS[v])]);
    return [];
  }
  /* what a column shows of a field: its words, and whether they were copied from another column (grey) */
  function label(t, c, k) {
    const v = labelValue(t, c, k), m = (t.meta && t.meta.cols[c]) || {};
    const text = !v ? '' : k === 'holds' || k === 'sort' ? (labelChoices(t, c, k).find(x => x[0] === v) || ['', ''])[1] : v;
    return { value: v, text, copied: !!v && Array.isArray(m.copied) && m.copied.includes(k) };
  }
  function markCopied(m, k, copied) {
    const cp = (m.copied || []).filter(x => x !== k); if (copied) cp.push(k);
    if (cp.length) m.copied = LKEYS.filter(x => cp.includes(x)); else delete m.copied;
  }
  /* auto-fill Type of number when a physical unit, ratio/percent header, or measurement column makes it clear (user can still change it) */
  const COUNT_UNIT = /^(cells|cfu|colonies|counts?)(\/|$|\s)/i;
  function autoSort(t, c, m) {
    const cur = m.info && m.info.sort;
    if (cur) return;
    const u = String(m.unit || '').trim();
    const cname = t && t.cols && t.cols[c] ? String(t.cols[c].name || '') : '';
    if (u === '%' || u === '\u2030' || RATIO_NAME.test(cname)) {
      m.info = Object.assign({}, m.info, { sort: 'ratio' });
      return;
    }
    if (u) {
      const next = COUNT_UNIT.test(u) ? 'count' : 'number';
      m.info = Object.assign({}, m.info, { sort: next });
      return;
    }
    if (m.info && m.info.holds === 'measure') {
      const vals = (t.cols[c] && t.cols[c].cells || []).filter(x => x !== '' && x !== null && x !== undefined);
      const hasDec = vals.some(x => /^-?\d+\.\d+$/.test(String(x).trim()));
      if (hasDec) m.info = Object.assign({}, m.info, { sort: 'number' });
    }
  }
  /* write one answer; -> true when the column's title changed with it (its unit) */
  function put(t, c, k, v, copied) {
    const m = ensure(t).cols[c]; if (!m || !t.cols[c] || ![...LKEYS, 'many'].includes(k)) return false;
    v = String(v ?? '').replace(/[\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '').replace(/\s+/g, ' ').trim();   /* no bidirectional controls (data.js stripBidi) */
    let renamed = false;
    if (k === 'unit') {
      /* the unit is part of the title: "Weight (g)" follows a unit typed here; a title without brackets keeps its words */
      v = v.slice(0, 60); const name = String(t.cols[c].name), had = unitOf(name);
      if (had && v !== had) { const next = (v ? name.replace(/\(([^()]*)\)\s*$/, '(' + v.replace(/[()]/g, '') + ')') : name.replace(/\s*\([^()]*\)\s*$/, '')).slice(0, 300); if (next.trim() && !t.cols.some((x, j) => j !== c && x.name === next)) { t.cols[c].name = next; renamed = true; } }
      m.unit = v;
      if (v && !copied) autoSort(t, c, m);
    } else if (k === 'dmeasured') m.date = v.slice(0, 40);   /* '' : the user says the column has no date */
    else {
      const ok = k === 'holds' ? I_HOLDS.includes(v) : k === 'sort' ? I_SORT.includes(v) : v.length <= I_TEXT[k];
      const i = Object.assign({}, m.info); if (v && ok) i[k] = v; else if (!v) delete i[k]; else return false;
      if (Object.keys(i).length) m.info = i; else delete m.info;
      if (k === 'holds' && v === 'measure' && !copied) autoSort(t, c, m);
    }
    if (k !== 'many') markCopied(m, k, !!copied && !!v);
    return renamed;
  }
  const setLabel = (t, c, k, v) => put(t, c, k, v, false);
  /* the columns in use: every column up to the last one with a title or with data, so a blank column inserted between
     them is in use too (J6 point 94, Daniel's trial of 3 Dec 2026: "Copy to all ... won't copy to the left"); the empty
     columns that only fill the sheet's width, right of the last, are not */
  function usedCols(t) {
    let last = -1;
    t.cols.forEach((col, j) => { if (!defaultName(col.name, j) || col.cells.some(v => D.cellKind(v) !== 'blank')) last = j; });
    return Array.from({ length: last + 1 }, (_, j) => j);
  }
  /* can column j take the answers only a measurement has? Yes when it is labelled a measurement; when it is not yet
     labelled, yes if it has a unit or holds only numbers (it is then labelled a measurement, in grey, for the user to see) */
  function measures(t, j) {
    const h = infoOf(t, j).holds; if (h) return h === 'measure';
    if (t.meta && t.meta.cols[j] && t.meta.cols[j].unit) return true;
    return D.columnInfo(t.cols[j]).kind === 'numbers';
  }
  /* a column that holds a species or strain: it is headed so, or has an answer in either of those rows */
  const holdsLiving = t => t.cols.some((col, j) => /^\s*(species|strain|strain or line)\s*$/i.test(String(col.name)) || labelValue(t, j, 'species') || labelValue(t, j, 'strain'));
  /* The fields the label rows show for the open column: a measurement column adds its four; species and strain only
     for living things (opts.living === false leaves them out), and wherever a column already holds one. */
  function labelFields(t, c, opts) {
    const meas = infoOf(t, c).holds === 'measure', living = !(opts && opts.living === false) || holdsLiving(t);
    /* The Unit row is there at once for every data column; "Each row is one" (biological/experimental unit) stays off measurement columns so it never confuses measurement entry */
    const unit = meas || measures(t, c);
    return FIELDS.filter(f => !f.hide && !(meas && f.k === 'one') && (!f.m || meas || (f.k === 'unit' && unit)) && (!f.living || living));
  }
  /* Copy the answers of the fields `keys` from column `from` to the columns `to` (Copy to all: every column in use;
     Copy to selected: the highlighted ones). An empty answer is never copied. `over`: also replace an answer the
     target column has of its own (Copy to selected, where the user pointed at the columns); without it an own answer
     is kept and only empty and copied ones are filled. -> { cells, cols, renamed } */
  function copyLabels(t, from, keys, to, over) {
    ensure(t);
    let cells = 0, renamed = false; const cols = new Set();
    for (const j of to) {
      if (j === from || !t.cols[j] || !t.cols[from]) continue;
      const mok = measures(t, j);
      for (const k of LKEYS) {
        if (!keys.includes(k)) continue;
        const v = labelValue(t, from, k); if (!v) continue;
        if (M_KEYS.includes(k)) { if (!mok) continue; if (!infoOf(t, j).holds) put(t, j, 'holds', 'measure', true); }
        /* Never blindly overwrite a continuous numeric measurement column with copied Sex / Group / ID role */
        if (k === 'holds' && (v === 'sex' || v === 'group' || v === 'id') && mok) {
          const uniqNums = new Set(t.cols[j].cells.slice(0, t.rows).map(x => String(x || '').trim()).filter(Boolean)).size;
          if (uniqNums > 10) continue;
        }
        const m = t.meta.cols[j], has = k === 'measured' ? (m.info || {}).measured || '' : labelValue(t, j, k);
        const own = !!has && !(m.copied || []).includes(k);
        if (own && (!over || has === v)) continue;
        if (has === v && !own) continue;
        if (put(t, j, k, v, true)) renamed = true;
        if (k === 'one') { const many = infoOf(t, from).many; put(t, j, 'many', many || '', true); }
        cells++; cols.add(j);
      }
    }
    return { cells, cols: cols.size, renamed };
  }
  /* ---- the predictive Unit box (Daniel, 4 Dec 2026: "predictive units box"): what is typed (um, mL-1, mL^-1, degC)
     is matched with the common units and shown with the real characters (µm, mL⁻¹, °C). Only suggested: the user picks. ---- */
  const SUP = { '0': '\u2070', '1': '\u00b9', '2': '\u00b2', '3': '\u00b3', '4': '\u2074', '5': '\u2075', '6': '\u2076', '7': '\u2077', '8': '\u2078', '9': '\u2079', '-': '\u207b' };
  const UNITS = ['mg', 'g', 'kg', '\u00b5g', 'ng', 'pg', 'mL', '\u00b5L', 'L', 'mm', 'cm', 'm', '\u00b5m', 'nm', 'mM', '\u00b5M', 'nM', 'M', 'mol/L', 'mmol/L', '\u00b5mol/L', 'mg/mL', '\u00b5g/mL', 'ng/mL', 'mg/L', 'g/L', 'mg/kg', 'U/mL', 'mL\u207b\u00b9', 'g\u207b\u00b9', 'm\u00b2', 'cm\u00b2', 'mm\u00b2', 'mm\u00b3', '\u00b0C', 'K', '%', '\u2030', 's', 'ms', 'min', 'h', 'd', 'Hz', 'kHz', 'rpm', '\u00d7g', 'kDa', 'Da', 'Pa', 'kPa', 'mmHg', 'V', 'mV', 'A', 'mA', 'W', 'J', 'kJ', 'kcal', 'cells/mL', 'CFU/mL', 'AU', 'OD', 'pH', 'bp', 'kb'];
  /* the real characters for what was typed: u before a unit letter is µ, degC is °C, and a power (-1, ^-1, 2, ^2) is raised */
  function realUnit(s) {
    let v = String(s || '').trim();
    v = v.replace(/^deg\s*([CFK])$/i, (_, x) => '\u00b0' + x.toUpperCase()).replace(/^u(?=(?:[gLMm]|mol)\b|(?:[gLMm]|mol)\/)/, '\u00b5');
    return v.replace(/([A-Za-z\u00b5\u00b0%])\^?(-?\d)(?=$|[\s/.\u00b7)])/g, (_, a, n) => a + n.split('').map(ch => SUP[ch]).join(''));
  }
  const plainUnit = u => u.replace(/\u00b5/g, 'u').replace(/\u00b0C/g, 'degC').replace(/[\u207b\u00b9\u00b2\u00b3\u2070-\u2079]+/g, m => '^' + m.split('').map(ch => (Object.entries(SUP).find(e => e[1] === ch) || ['?'])[0]).join(''));
  const COMMON_UNITS = ['mg', '\u00b5g', 'pg', 'ng', 'g', 'kg', 'mm', 'cm', 'm', 'mL', '\u00b5L', 'L', 's', 'min', 'h', 'd', '%', '\u00b0C', 'mM', '\u00b5M', 'cells/mL', 'CFU/mL'];
  function unitSuggest(text, max) {
    const typed = String(text || '').trim();
    if (!typed) return COMMON_UNITS.slice(0, max || 14);
    const real = realUnit(typed), lo = typed.toLowerCase(), rl = real.toLowerCase(), out = [];
    const add = u => { if (u && !out.includes(u)) out.push(u); };
    if (real !== typed) add(real);
    for (const u of UNITS) { const a = plainUnit(u).toLowerCase(), l = u.toLowerCase(); if (l.startsWith(rl) || a.startsWith(lo) || a.replace('^', '').startsWith(lo)) add(u); }
    return out.filter(u => u !== typed).slice(0, max || 10);
  }
  /* the label rows are shown or hidden as the viewer chooses ("Hide labels"); kept on this computer (localStorage
     "tally.labelrows", an internal name that never changes) */
  let LAB_SHOW = true;
  try { const o = JSON.parse(root.localStorage.getItem('tally.labelrows') || 'null'); if (o && typeof o.show === 'boolean') LAB_SHOW = o.show; } catch { /* no storage: shown */ }
  const labelsShown = () => LAB_SHOW;
  function showLabels(on) { LAB_SHOW = !!on; try { root.localStorage.setItem('tally.labelrows', JSON.stringify({ show: LAB_SHOW })); } catch { /* lasts this visit */ } }
  const letter = j => { let s2 = ''; j++; while (j > 0) { const k = (j - 1) % 26; s2 = String.fromCharCode(65 + k) + s2; j = Math.floor((j - 1) / 26); } return s2; };
  root.TallySheet = { row1Titles, useRow1, pending, rawRows, arrive, layout, namesRow, confirm, ABOVE_MOST, applyMeta, exampleMeta, metaOf, ensure, recalc, isCalc, mark, setMark, header, complete, letter, decimals, shownDecimals, cellDecimals, shown, misfits, KINDS, HOLDS, titled, title, parts, spoken, dateOf, shows, setShow, takesTitles, setTitles, unitOf, isUnit, defaultName, cleanLabels,
    FIELDS, LKEYS, measures, realUnit, unitSuggest, labelFields, labelValue, labelChoices, label, setLabel, copyLabels, usedCols, plural, labelsShown, showLabels };
})(typeof globalThis !== 'undefined' ? globalThis : this);
