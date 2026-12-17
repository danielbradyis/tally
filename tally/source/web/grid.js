/* Tally data grid (Oscail Office): a spreadsheet of text cells that draws only the rows in view, so long
   tables stay quick. Type to edit, Enter and Tab to move, paste from Excel or a CSV, Ctrl+Z to undo.
   Cells keep exactly what was typed (data.js); nothing is converted to a number until it is analysed.
   MIT License, Copyright (c) 2026 Daniel Brady. */
(function (root) {
  'use strict';
  const D = root.TallyData, U = root.UI, { el } = U;
  let ROW_H = 28, COL_W = 128, NUM_W = 52;
  const OVERSCAN = 8;
  /* the new look (sheet M1): sizes follow the page's rem, a column's four header lines, marks and calculated columns */
  const SH = () => root.TallySheet && document.body.classList.contains('nlook') ? root.TallySheet : null;
  function sizes() {
    if (!SH()) { ROW_H = 28; COL_W = 128; NUM_W = 52; CW = []; return; }
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
    /* desktop proportions (Daniel, 8 Dec 2026: "the spreadsheet is too large"): rows 24 px, one narrow width for every column */
    const k = rem / 15;   /* the text-size buttons (panel.css --ts) scale the sheet too */
    ROW_H = Math.round(24 * k); COL_W = Math.round(96 * k); NUM_W = Math.round(40 * k);
    { const t0 = T(); if (t0 && t0.meta && t0.meta.rowH) ROW_H = Math.round(rem * t0.meta.rowH); }   /* a height the user set for the rows (rowHeight) */
    /* each column as wide as its longest header line needs (about half a rem a letter), at least COL_W */
    const t = T(), X = root.TallySheet;
    /* a title wraps onto two lines, so it needs the room of its longer half */
    /* a titled sheet (right panel; Daniel 24 Nov: "the cells are far too big for the numbers in them"): a column is as
       wide as its title, broken over two lines, or its longest value in the first 200 rows needs, and at least TL_W */
    const tl = !!t && X.titled(t), TL_W = Math.round(72 * k);
    /* Titled columns: keep empty columns compact (TL_W) and size named columns so the longest single word never splits mid-word while units wrap cleanly to row 2 */
    const tlWidth = j => {
      const [tn, tw] = X.title(t, j);
      if (!tn) return TL_W;
      const words = (tn + ' ' + (tw || '')).split(/\s+/).filter(Boolean);
      const maxWord = words.reduce((m, w) => Math.max(m, w.length), 0);
      return Math.min(Math.round(145 * k), Math.max(TL_W, Math.round(rem * (1.85 + 0.56 * maxWord))));
    };
    const lines = (c, j) => X.header(t, j);
    CW = t ? t.cols.map((c, j) => t.meta && t.meta.cols[j] && t.meta.cols[j].width ? Math.round(rem * t.meta.cols[j].width) : tl ? tlWidth(j) : Math.max(COL_W, Math.round(rem * (1.2 + 0.52 * lines(c, j).reduce((m, x) => Math.max(m, String(x).length), 0))))) : [];
    /* the row numbers in a slim grey gutter column at the left (preview v2, 5 Dec 2026) */
    if (tl) NUM_W = Math.round(31 * k);
    /* the label rows (labels.js): the gutter holds the field names, and the open column is wide enough for its boxes */
    const L = LB();
    if (L && L.rowsOn(t)) {
      NUM_W = Math.round(rem * L.GUTTER); const o = L.state().open; if (CW[o] !== undefined && !(t.meta && t.meta.cols[o] && t.meta.cols[o].width)) CW[o] = Math.max(CW[o], Math.round(rem * L.OPEN));   /* a width the user set for the open column is kept (Daniel, 5 Dec 2026: "they can change it to whatever size they want") */
      /* every other column keeps the one width; a long answer in the title rows is cut with an ellipsis and read whole in its box when its column is
         opened (round 3, 5 Dec 2026: "all the cells will be different sizes and it will look cluttered") */
    }
  }
  /* labels.js loads after the grid is mounted, so it is given its places the first time it is asked for */
  let labReady = false;
  const LB = () => {
    if (!root.TallyLabels || !root.document || !SH()) return null;   /* no page (tests of the table operations): no label rows */
    if (!labReady && labRows) { labReady = true; root.TallyLabels.mount({ table: T, record, render, focus: () => wrap.focus(), changed: renamed => { changed(); if (renamed) app.columnsChanged(); } }, { rows: labRows, bar: labBar, strip: labStrip, foot: labFoot }); }
    return root.TallyLabels;
  };
  let labRows = null, labBar = null, labFoot = null, labStrip = null, LAB_H = 0;
  let CW = [];
  /* the longer of the two lines a title takes when broken at the space nearest its middle */
  function halves(name) {
    const w = String(name).split(' '); let best = String(name);
    for (let i = 1; i < w.length; i++) { const a = w.slice(0, i).join(' '), b = w.slice(i).join(' '), m = a.length > b.length ? a : b; if (m.length < best.length) best = m; }
    return best;
  }
  const colW = c => CW[c] || COL_W;
  const colX = c => { let x = NUM_W; for (let j = 0; j < c; j++) x += colW(j); return x; };
  const gcols = n => SH() ? `${NUM_W}px ${Array.from({ length: n }, (_, j) => colW(j) + 'px').join(' ')}` : `${NUM_W}px repeat(${n}, ${COL_W}px)`;
  let strip = null;
  let r1Btn = null;   /* "Use Row 1 as column titles", shown while row 1 looks like the titles (sheet.js row1Titles) */
  /* one click, one step for Undo (Daniel's four-persona test, 9 Dec 2026, item 2) */
  function useRow1() {
    const t = T(), X = root.TallySheet; if (!t || !X || !X.row1Titles(t)) return;
    record(TT('Titles from row 1'));
    if (!X.useRow1(t)) return;
    changed(); app.columnsChanged();
    if (root.TallyPanel && root.TallyPanel.refresh && root.document.body.classList.contains('qguide')) root.TallyPanel.refresh();
  }
  let app = null, aboveEl = null, wrap = null, head = null, body = null, win = null, editor = null, info = null;
  const sel = { r: 0, c: 0, r2: 0, c2: 0 };
  let selShown = true;
  const extraCols = new Set();
  const extraCells = new Set();
  const clearExtraCols = () => { if (extraCols.size) extraCols.clear(); };
  const clearExtraCells = () => { if (extraCells.size) extraCells.clear(); };
  function selectedCellsList(t) {
    if (extraCells.size > 0) {
      const out = [];
      for (const k of extraCells) {
        const [rr, cc] = k.split(',').map(Number);
        if (Number.isInteger(rr) && Number.isInteger(cc) && rr >= 0 && cc >= 0 && (!t || (rr < t.rows && cc < t.cols.length))) out.push([rr, cc]);
      }
      if (out.length) return out;
    }
    const R = range(), out = [];
    const maxR = t ? Math.min(R.r1, t.rows - 1) : R.r1, maxC = t ? Math.min(R.c1, t.cols.length - 1) : R.c1;
    for (let rr = R.r0; rr <= maxR; rr++) for (let cc = R.c0; cc <= maxC; cc++) out.push([rr, cc]);
    return out;
  }
  function selectedCols() {
    if (!selShown) return [];
    const { c0, c1 } = range();
    const out = new Set();
    for (let j = c0; j <= c1; j++) out.add(j);
    for (const j of extraCols) out.add(j);
    return [...out].filter(j => Number.isInteger(j) && j >= 0).sort((a, b) => a - b);
  }
  const history = { undo: [], redo: [] };
  let raf = 0;

  const T = () => app.table();
  /* a selection of several cells being typed into keeps its box while the cell in use moves through it (box.key: the selection it belongs to; any
     other change of the selection ends it) (Daniel, 5 Dec 2026: "type, press enter and go to the cell below, when that is reached the top cell in the
     next row becomes active") */
  let box = null;
  const boxKey = () => sel.r + ',' + sel.c + ',' + sel.r2 + ',' + sel.c2;
  const range = () => (box && box.key === boxKey() ? box : { r0: Math.min(sel.r, sel.r2), r1: Math.max(sel.r, sel.r2), c0: Math.min(sel.c, sel.c2), c1: Math.max(sel.c, sel.c2) });

  /* ---------- history ---------- */
  const snap = t => JSON.stringify({ name: t.name, rows: t.rows, cols: t.cols.map(c => ({ name: c.name, cells: c.cells })), meta: t.meta || null });
  function record(label) {
    const t = T(); if (!t) return;
    history.undo.push({ label, s: snap(t) });
    let size = history.undo.reduce((s, h) => s + h.s.length, 0);
    while (history.undo.length > 1 && (history.undo.length > 100 || size > 60e6)) size -= history.undo.shift().s.length;
    history.redo = [];
  }
  function restore(from, to) {
    const h = from.pop(); if (!h) return;
    to.push({ label: h.label, s: snap(T()) });
    const o = JSON.parse(h.s);
    app.setTable(Object.assign(T(), o), 'undo');
    clampSel(); render(true);
  }
  const undo = () => restore(history.undo, history.redo), redo = () => restore(history.redo, history.undo);

  /* ---------- editing the table ---------- */
  function ensure(rows, cols) {
    const t = T();
    /* never a name already in the table: after a column was deleted, "Column 6" may still be there (two columns of one name stop the hand-over) */
    while (t.cols.length < cols) { let n = t.cols.length + 1; while (t.cols.some(c => c.name === `Column ${n}`)) n++; t.cols.push({ name: `Column ${n}`, cells: new Array(t.rows).fill('') }); }
    if (rows > t.rows) { for (const c of t.cols) while (c.cells.length < rows) c.cells.push(''); t.rows = rows; }
  }
  function setCell(r, c, v) { ensure(r + 1, c + 1); T().cols[c].cells[r] = D.stripBidiCell(v); }   /* text from a paste or typed: no bidirectional controls (data.js stripBidi) */
  function changed() { const X = root.TallySheet; if (X && T().meta) X.recalc(T()); app.changed(); render(true); }
  /* no value, no name and no details in any column */
  const empty = t => !(t.meta && t.meta.labels) && t.cols.every((c, j) => { const X = root.TallySheet, m = t.meta && t.meta.cols[j]; if (X && !X.defaultName(c.name, j)) return false; if (m && (m.what || m.holds || m.unit || m.calc || m.info)) return false; for (let r = 0; r < t.rows; r++) if (D.cellKind(c.cells[r]) !== 'blank') return false; return true; });
  function paste(text) {
    /* split at tabs, as a spreadsheet copies (Daniel, 29 Nov 2026): a paste with no tab is one column, a line per row;
       nothing is guessed */
    let rows; const delim = '\t';
    try { rows = D.parseDelimited(text, delim).rows.map(r => r.map(v => D.unsafeCell(D.stripBidiCell(v)))); }
    catch (e) { if (!e.plain) throw e; return app.say(`Could not paste: ${e.message}`, 'error'); }
    if (!rows.length) return;
    const { r0, c0 } = range(), t = T();
    let width = 0;
    for (const x of rows) if (x.length > width) width = x.length;   /* a loop: spreading many rows overflows the call stack */
    const cols = Math.max(t.cols.length, c0 + width), high = Math.max(t.rows, r0 + rows.length), total = high * cols;
    const over = cols > D.LIMITS.cols ? 'cols' : high > D.LIMITS.rows ? 'rows' : total > D.LIMITS.cells ? 'cells' : null;   /* the limits of a file (data.js LIMITS) */
    if (over) return app.say(`Could not paste: ${D.tooLarge(over).message.replace('it has', 'the table would have')}`, 'error');
    if (root.TallySheet && T().meta) for (let j = 0; j < width; j++) if (root.TallySheet.isCalc(t, c0 + j)) return app.say(TT('This column is calculated by Tally; paste into the columns it is calculated from.'), 'warn');
    /* A paste on row 1 of an empty sheet is new data: the detector suggests the names row and any title lines above
       it, and the right panel asks the user to confirm them before anything is calculated (sheet.js arrive). */
    const X = root.TallySheet;
    if (X && X.arrive && r0 === 0 && empty(t)) {
      if (rows.every(r => r.every(v => D.cellKind(v) === 'blank'))) return;   /* nothing but blank cells: nothing came in */
      record('Paste');
      X.arrive(t, rows.map(r => new Array(c0).fill('').concat(r)), delim);
      sel.r = sel.r2 = 0; sel.c = sel.c2 = c0;
      changed();
      return app.columnsChanged();
    }
    /* row 1 of a paste into unnamed, empty columns of a sheet that holds data is the title row (sheet.js takesTitles):
       the names go to the header with their units, the lines under it are the data */
    const titles = !!(X && X.takesTitles && X.takesTitles(t, r0, c0, rows));
    record('Paste');
    if (titles) { ensure(t.rows, c0 + width); X.setTitles(t, c0, rows[0]); rows = rows.slice(1); }
    rows.forEach((row, i) => row.forEach((v, j) => setCell(r0 + i, c0 + j, v)));
    dropFmt(r0, r0 + rows.length - 1, c0, c0 + width - 1);   /* pasted cells take no formatting left under them (review, 6 Dec 2026) */
    sel.r = r0; sel.c = c0; sel.r2 = r0 + Math.max(rows.length, 1) - 1; sel.c2 = c0 + width - 1;
    changed();
    if (titles) { if (LB()) { LB().start(c0); render(true); } return app.columnsChanged(); }
    app.say(`Pasted ${rows.length.toLocaleString('en-GB')} row${rows.length === 1 ? '' : 's'}. Cells keep the text you pasted.`);
  }
  /* Copied cells go out as tab-separated text that Excel reads safely: a cell it would run as a formula gets a
     leading apostrophe, and a cell holding a tab, quote or line break is quoted so the columns stay in place. */
  const clipCell = v => { const s = D.safeCell(v); return /["\t\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  /* the last row and column holding a value: select-all stops there, so a copy carries no blank padding */
  function used() {
    const t = T(); let r = 0, c = 0;
    t.cols.forEach((col, j) => { for (let i = Math.min(t.rows, col.cells.length) - 1; i >= 0; i--) if (String(col.cells[i] ?? '') !== '') { if (i > r) r = i; c = j; break; } });
    return { r, c };
  }
  function copyText() {
    const t = T(), { r0, r1, c0, c1 } = range(), lines = [];
    for (let r = r0; r <= r1; r++) { const l = []; for (let c = c0; c <= c1; c++) l.push(t.cols[c] ? clipCell(t.cols[c].cells[r] ?? '') : ''); lines.push(l.join('\t')); }
    return lines.join('\r\n');
  }
  /* a cell's bold, italic, underline or strikethrough (Daniel, 6 Dec 2026: "yes allow bold, italic, underline and strikethrough in cells. this menu is built, reuse the one we have"): on for every cell in the selection that holds a value, or off when all
     of them have it already; the look only, kept with the sheet (meta.fmt), undoable; the value and the statistics never change */
  const FK = { bold: 'b', italic: 'i', underline: 'u', strike: 's' };
  function fmtCells(cells, k) {
    const t = T(), X = root.TallySheet; if (!X || !FK[k]) return;
    const key = FK[k], m = X.ensure(t), f = m.fmt || (m.fmt = {});
    const held = cells.filter(([r, c]) => t.cols[c] && String(t.cols[c].cells[r] ?? '') !== '');
    if (!held.length) return;
    const all = held.every(([r, c]) => f[r + ',' + c] && f[r + ',' + c][key]);
    record(TT('Format'));
    for (const [r, c] of held) { const id = r + ',' + c, o = Object.assign({}, f[id]); if (all) delete o[key]; else o[key] = true; if (Object.keys(o).length) f[id] = o; else delete f[id]; }
    changed();
  }
  function fmtRange(k) { const t = T(); if (!t) return; fmtCells(selectedCellsList(t), k); }
  function setCellColor(prop, hex) {
    const t = T(), X = root.TallySheet; if (!t || !X || (prop !== 'bg' && prop !== 'fg')) return;
    const clean = hex && /^#[0-9a-fA-F]{6}$/.test(hex) ? hex : null;
    const cells = selectedCellsList(t);
    const m = X.ensure(t), f = m.fmt || (m.fmt = {});
    record(prop === 'bg' ? TT('Cell fill colour') : TT('Text colour'));
    for (const [r, c] of cells) {
      if (r < 0 || r >= t.rows || c < 0 || c >= t.cols.length) continue;
      const id = r + ',' + c, o = Object.assign({}, f[id]);
      if (clean) o[prop] = clean; else delete o[prop];
      if (Object.keys(o).length) f[id] = o; else delete f[id];
    }
    selShown = true;
    changed();
  }
  function sortByCol(c, dir) {
    const t = T(); if (!t || c < 0 || c >= t.cols.length) return;
    let lastR = -1;
    for (let r = t.rows - 1; r >= 0; r--) {
      if (t.cols.some(col => String(col.cells[r] ?? '').trim() !== '')) { lastR = r; break; }
    }
    if (lastR < 1) return;
    record(dir < 0 ? TT('Sort Z to A') : TT('Sort A to Z'));
    const idx = Array.from({ length: lastR + 1 }, (_, i) => i);
    const col = t.cols[c].cells;
    const numCount = idx.filter(i => { const v = String(col[i] ?? '').trim(); return v !== '' && Number.isFinite(Number(v)); }).length;
    const nonBlank = idx.filter(i => String(col[i] ?? '').trim() !== '').length;
    const numeric = nonBlank > 0 && numCount >= nonBlank * 0.8;
    const mult = dir < 0 ? -1 : 1;
    idx.sort((a, b) => {
      const sa = String(col[a] ?? '').trim(), sb = String(col[b] ?? '').trim();
      if (!sa && !sb) return a - b;
      if (!sa) return 1;
      if (!sb) return -1;
      if (numeric) {
        const na = Number(sa), nb = Number(sb);
        if (Number.isFinite(na) && Number.isFinite(nb)) return (na - nb) * mult || (a - b);
      }
      return sa.localeCompare(sb, undefined, { numeric: true, sensitivity: 'base' }) * mult || (a - b);
    });
    for (const cc of t.cols) {
      const next = cc.cells.slice();
      for (let i = 0; i <= lastR; i++) next[i] = cc.cells[idx[i]];
      cc.cells = next;
    }
    /* Move cell formatting and marks along with their sorted rows */
    if (t.meta) {
      const rev = new Map();
      idx.forEach((oldR, newR) => rev.set(oldR, newR));
      for (const mapKey of ['fmt', 'marks']) {
        if (!t.meta[mapKey]) continue;
        const nextMap = {};
        for (const [k, v] of Object.entries(t.meta[mapKey])) {
          const [rr, cc] = k.split(',').map(Number);
          const nr = rev.has(rr) ? rev.get(rr) : rr;
          nextMap[nr + ',' + cc] = v;
        }
        t.meta[mapKey] = nextMap;
      }
    }
    changed();
  }
  const fmtOf = (r, c) => { const t = T(), f = t.meta && t.meta.fmt && t.meta.fmt[r + ',' + c]; return { bold: !!(f && f.b), italic: !!(f && f.i), underline: !!(f && f.u), strike: !!(f && f.s), bg: (f && f.bg) || '', fg: (f && f.fg) || '' }; };
  /* what was last copied in Tally, with its formatting: a paste of the same text puts the formatting back too */
  let clip = null;
  function dropFmt(r0, r1, c0, c1) {
    const m = T().meta; if (!m || !m.fmt) return;
    for (const key of Object.keys(m.fmt)) { const [r, c] = key.split(',').map(Number); if (r >= r0 && r <= r1 && c >= c0 && c <= c1) delete m.fmt[key]; }
  }
  function clearSel() {
    const t = T(), { r0, r1, c0, c1 } = range();
    record('Delete');
    for (let c = c0; c <= c1; c++) for (let r = r0; r <= r1; r++) if (t.cols[c] && r < t.rows) t.cols[c].cells[r] = '';
    dropFmt(r0, r1, c0, c1);   /* a cleared cell keeps no style for what is typed next (review, 6 Dec 2026) */
    changed();
  }
  function addRows(n = 10) { record('Add rows'); ensure(T().rows + n, T().cols.length); changed(); }
  function insertCol(at) {
    record('Insert column');
    const t = T();
    let n = t.cols.length + 1; while (t.cols.some(c => c.name === `Column ${n}`)) n++;   /* never a name already in the table */
    t.cols.splice(at, 0, { name: `Column ${n}`, cells: new Array(t.rows).fill('') });
    shiftMeta(t, at, +1);
    changed(); app.columnsChanged();
  }
  function deleteCol(at) {
    const t = T(); if (t.cols.length <= 1) return app.say('A table needs at least one column.', 'warn');
    record('Delete column');
    t.cols.splice(at, 1); shiftMeta(t, at, -1); clampSel(); changed(); app.columnsChanged();
  }
  /* column widths (TS-S-29): dragged on the header edge, or fitted to the longest value; kept in rem with the column's
     details, so they move with the column, are saved with the sheet and are undoable */
  const WMIN = 2.5, WMAX = 60;
  function setWidth(c, w, quiet) {
    const t = T(), X = root.TallySheet; if (!X) return;
    if (!quiet) record('Column width');
    X.ensure(t).cols[c].width = Math.round(Math.max(WMIN, Math.min(WMAX, w)) * 100) / 100;
    changed();
  }
  function fitWidth(t, c, measure, pad) {
    const X = root.TallySheet; let m = 0;
    if (X) for (const x of X.header(t, c)) m = Math.max(m, measure(x, 'head'));
    const d = X ? X.shownDecimals(t, c) : 0;
    const N = root.TallyNames;   /* a renamed group shows its name with its value beside it (names.js): both are measured */
    for (let r = 0; r < t.rows; r++) { const v = t.cols[c].cells[r]; if (v !== '' && v != null) { const nm = N ? N.renamed(t, c, v) : ''; m = Math.max(m, measure(nm ? nm + ' ' + v : X ? X.shown(t, c, v, X.cellDecimals(v, d)) : v, 'cell')); } }
    return Math.ceil(m) + pad;
  }
  let canvas = null;
  /* the rows' height (Daniel, 5 Dec 2026: "The rows and columns should be adaptable, so the user can double click and it'll fit to adapt, or they can
     change it to whatever size they want"): one height for every row, dragged on a row number's lower edge, fitted back to the text by a
     double-click; kept in rem with the sheet's details, saved with the project and undoable */
  const HMIN = 1.2, HMAX = 6;
  function rowHeight(h, quiet) {
    const t = T(), X = root.TallySheet; if (!X) return;
    if (!quiet) record('Row height');
    const m = X.ensure(t); if (h === null) delete m.rowH; else m.rowH = Math.round(Math.max(HMIN, Math.min(HMAX, h)) * 100) / 100;
    changed();
  }
  /* a column's alignment, for its title, its title-row answers and its values (Daniel, 5 Dec 2026: "the labels should be centerable left right and top
     bottom, and justify left or right"): kept with the column's details, saved with the sheet and undoable */
  function align(c, k, v) {
    const t = T(), X = root.TallySheet; if (!X) return;
    record('Alignment');
    const m = X.ensure(t).cols[c], a = Object.assign({ h: 'center', v: 'middle' }, m.align || {}); a[k] = v; m.align = a;
    changed(); render(true);
  }
  /* the alignment icon: nine small squares, the top left one filled (the program's own drawing) */
  const ALIGN_ICON = '<svg viewBox="0 0 16 16" width="16" height="16"><g fill="none" stroke="currentColor" stroke-width="1"><rect x="1.5" y="1.5" width="13" height="13" rx="1.5"/></g><g fill="currentColor"><rect x="3" y="3" width="3" height="3" rx=".5"/></g><g fill="currentColor" opacity=".35"><rect x="6.5" y="3" width="3" height="3" rx=".5"/><rect x="10" y="3" width="3" height="3" rx=".5"/><rect x="3" y="6.5" width="3" height="3" rx=".5"/><rect x="6.5" y="6.5" width="3" height="3" rx=".5"/><rect x="10" y="6.5" width="3" height="3" rx=".5"/><rect x="3" y="10" width="3" height="3" rx=".5"/><rect x="6.5" y="10" width="3" height="3" rx=".5"/><rect x="10" y="10" width="3" height="3" rx=".5"/></g></svg>';
  /* the 3x3 panel of a column's alignment: top, middle or bottom by left, centre or right; the current one pressed; Esc or a click away closes it */
  function alignPanel(c, x, y) {
    document.querySelectorAll('.al-pop').forEach(n => n.remove());
    const t = T(), cur = (t.meta && t.meta.cols[c] && t.meta.cols[c].align) || { h: 'center', v: 'middle' };
    const V = [['top', 'Top'], ['middle', 'Middle'], ['bottom', 'Bottom']], H = [['left', 'left'], ['center', 'centre'], ['right', 'right']];
    let pop = null;
    const close = () => { if (pop) pop.remove(); removeEventListener('pointerdown', away, true); wrap.focus(); };
    const away = e => { if (pop && !pop.contains(e.target)) close(); };
    const cells = V.flatMap(([v, vw]) => H.map(([h, hw]) => el('button', { type: 'button', class: 'al-c al-' + h + ' av-' + v, 'aria-label': TT(vw + ' ' + hw), title: TT(vw + ' ' + hw), 'aria-pressed': String(cur.h === h && cur.v === v),
      onclick: () => { close(); align2(c, h, v); } }, el('i', { 'aria-hidden': 'true' }))));
    pop = el('div', { class: 'al-pop', role: 'dialog', 'aria-label': TT('Alignment'), onkeydown: e => { if (e.key === 'Escape') { e.preventDefault(); close(); } } }, el('div', { class: 'al-grid', role: 'group' }, ...cells));
    document.body.append(pop);
    const r = pop.getBoundingClientRect();
    pop.style.left = Math.max(8, Math.min(x, innerWidth - r.width - 8)) + 'px'; pop.style.top = Math.max(8, Math.min(y, innerHeight - r.height - 8)) + 'px';
    (pop.querySelector('[aria-pressed="true"]') || cells[0]).focus();
    setTimeout(() => addEventListener('pointerdown', away, true));
  }
  function align2(c, h, v) {
    const t = T(), X = root.TallySheet; if (!X) return;
    record('Alignment');
    X.ensure(t).cols[c].align = { h, v };
    changed(); render(true);
  }
  function alignRange(h) {
    if (!['left', 'center', 'right'].includes(h)) return;
    const t = T(), X = root.TallySheet; if (!t || !X) return;
    const { c0, c1 } = range();
    record('Alignment');
    const cols = X.ensure(t).cols;
    for (let c = c0; c <= c1; c++) {
      if (!cols[c]) continue;
      cols[c].align = Object.assign({ h: 'center', v: 'middle' }, cols[c].align || {}, { h });
    }
    changed(); render(true);
  }
  function currentAlign() {
    const t = T(); if (!t || !t.meta || !t.meta.cols) return 'center';
    const { c0 } = range(), m = t.meta.cols[c0];
    return (m && m.align && m.align.h) || 'center';
  }
  function fitCol(c, quiet) {
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
    const g = (canvas = canvas || document.createElement('canvas')).getContext('2d');
    /* the font shorthand of getComputedStyle is an empty string in Chromium for these cells, and a canvas then measures in its 10px default; the parts are joined instead */
    const fontOf = s => { const n = wrap && wrap.querySelector(s); if (!n) return `${rem}px sans-serif`; const k = getComputedStyle(n); return k.font || `${k.fontStyle} ${k.fontWeight} ${k.fontSize} ${k.fontFamily}`; };
    const fh = fontOf('.gh .n'), fc = fontOf('.gc .v');
    const w = fitWidth(T(), c, (x, kind) => { g.font = kind === 'head' ? fh : fc; return g.measureText(String(x)).width; }, rem * 1.6) / rem;
    /* quiet: a width only, after a group was renamed on another page; no step to undo and no change to the data (the result stands) */
    if (quiet) { const X = root.TallySheet; if (X) X.ensure(T()).cols[c].width = Math.round(Math.max(WMIN, Math.min(WMAX, w)) * 100) / 100; return; }
    setWidth(c, w);
  }
  /* rows inserted or deleted anywhere (TS-S-22); marks move with their row; deleting every row leaves one blank row */
  function insertRows(at, n = 1) {
    const t = T(); at = Math.max(0, Math.min(at, t.rows));
    record(n === 1 ? 'Insert row' : 'Insert rows');
    for (const c of t.cols) { while (c.cells.length < t.rows) c.cells.push(''); c.cells.splice(at, 0, ...new Array(n).fill('')); }
    t.rows += n; shiftRows(t, at, n, 0);
    changed();
  }
  function deleteRows(r0, r1) {
    const t = T(); r1 = Math.min(r1, t.rows - 1); if (r0 < 0 || r0 > r1) return;
    const k = r1 - r0 + 1;
    record(k === 1 ? 'Delete row' : 'Delete rows');
    for (const c of t.cols) c.cells.splice(r0, k);
    t.rows -= k; shiftRows(t, r0, -k, k);
    if (!t.rows) ensure(1, t.cols.length);
    clampSel(); changed();
  }
  function shiftRows(t, at, d, gone) {
    if (!t.meta) return;
    const marks = {};
    for (const [key, v] of Object.entries(t.meta.marks || {})) {
      const [r, c] = key.split(',').map(Number);
      if (gone && r >= at && r < at + gone) continue;
      marks[(r >= at ? r + d : r) + ',' + c] = v;
    }
    t.meta.marks = marks;
    if (t.meta.fmt) { const f = {}; for (const [key, v] of Object.entries(t.meta.fmt)) { const [r, c] = key.split(',').map(Number); if (gone && r >= at && r < at + gone) continue; f[(r >= at ? r + d : r) + ',' + c] = v; } t.meta.fmt = f; }   /* a cell's formatting moves with its row */
    /* the panel's labels by row move with their row too, and go with a deleted row (review, 27 Nov 2026): rows left
       out, rows flagged, the reasons of empty cells */
    const L = t.meta.labels; if (!L || !L.sheet) return;
    const move = list => (Array.isArray(list) ? list.filter(x => !(gone && x.row >= at && x.row < at + gone)).map(x => (x.row >= at ? Object.assign({}, x, { row: x.row + d }) : x)) : null);
    for (const k of ['left', 'flagged']) { const v = move(L.sheet[k]); if (v && v.length) L.sheet[k] = v; else delete L.sheet[k]; }
    for (const c of L.cols || []) { const v = move(c && c.blanks); if (v && v.length) c.blanks = v; else if (c) delete c.blanks; }
  }
  /* column details and marks move with their column; a calculation whose source is deleted stops */
  function shiftMeta(t, at, d) {
    if (!t.meta) return;
    const m = t.meta, fix = j => (j > at || (d > 0 && j === at) ? j + d : j);
    if (d > 0) m.cols.splice(at, 0, { what: '', holds: '', unit: '', calc: null }); else m.cols.splice(at, 1);
    if (m.labels) {   /* the panel's labels move with their column; a cell left out goes with its deleted column */
      if (d > 0) m.labels.cols.splice(at, 0, { role: 'none' }); else m.labels.cols.splice(at, 1);
      const left = m.labels.sheet && m.labels.sheet.left;
      if (Array.isArray(left)) { const v = left.filter(x => !(d < 0 && x.col === at)).map(x => (x.col === undefined ? x : Object.assign({}, x, { col: fix(x.col) }))); if (v.length) m.labels.sheet.left = v; else delete m.labels.sheet.left; }
    }
    for (const c of m.cols) if (c.calc) { if (d < 0 && (c.calc.a === at || c.calc.b === at)) c.calc = null; else c.calc = { op: c.calc.op, a: fix(c.calc.a), b: fix(c.calc.b) }; }
    const marks = {};
    for (const [k, v] of Object.entries(m.marks)) { const [r, c] = k.split(',').map(Number); if (d < 0 && c === at) continue; marks[r + ',' + fix(c)] = v; }
    m.marks = marks;
    if (m.fmt) { const f = {}; for (const [k, v] of Object.entries(m.fmt)) { const [r, c] = k.split(',').map(Number); if (d < 0 && c === at) continue; f[r + ',' + fix(c)] = v; } m.fmt = f; }   /* and with its column */
  }
  const TT = (x, v) => (root.TALLY_T ? root.TALLY_T.tr(x, v) : x);
  const EARLY_RE = /\b(finished early|reached endpoint|spinning|pupat\w*|completed\b.*\bearly|moved to next stage)\b/i;
  const isEarlyMark = mk => !!(mk && mk.kind === 'out' && EARLY_RE.test(String(mk.text || '')));
  const MARK_CATS = [
    ['out', 'Leave value out', 'out'],
    ['early', 'Finished early', 'out'],
    ['died', 'Died / lost', 'died'],
  ];
  const MARK_PRESETS = {
    out: [
      'Measurement missing / lost',
      'Technical / equipment error',
      'Suspect / outlier reading',
      'Excluded by study criteria',
    ],
    early: [
      'Finished early / reached endpoint',
      'Spinning / pupated early',
      'Completed trial early',
      'Moved to next stage',
    ],
    died: [
      'Died during study',
      'Withdrew / dropped out',
      'Reached welfare endpoint',
      'Sample lost / damaged',
    ],
  };
  function lastDataCol(t) {
    const X = root.TallySheet;
    let last = t.cols.length - 1;
    while (last > 0 && X && X.defaultName(t.cols[last].name, last) && t.cols[last].cells.every(v => D.cellKind(v) === 'blank')) last--;
    return last;
  }
  function applyMarkRange(t, cells, kind, text) {
    const X = root.TallySheet; if (!X || !t || !cells.length) return;
    record('Mark');
    for (const [rr, cc] of cells) {
      if (rr >= 0 && rr < t.rows && cc >= 0 && cc < t.cols.length) X.setMark(t, rr, cc, kind, text);
    }
    changed();
  }
  /* Unified mark dialog for both cell and row-number right-clicks: switching category or clicking a Finished early chip ALWAYS sets the matching status (never shows Finished early as Died!) */
  function askMarkReason(title, startCat, curText, opts, onApply) {
    const cat0 = MARK_PRESETS[startCat] ? startCat : 'out';
    if (!app.dialog) {
      const storeKind = cat0 === 'died' ? 'died' : 'out';
      return app.askText(title, TT('Reason (kept with the data and shown in the result)'), curText || '', text => onApply(text, opts.defaultScope || 'cell', storeKind));
    }
    let cat = cat0;
    let scope = opts.defaultScope || (cat === 'died' && !opts.wholeRow && !opts.multiCell && opts.hasRightCols ? 'right' : 'cell');
    const inp = el('input', { type: 'text', class: 'mk-in', maxlength: '300', value: curText || '', placeholder: TT('Click a reason above or type your own…'), 'aria-label': TT('Reason') });
    const tabsWrap = el('div', { class: 'mk-tabs', role: 'tablist', 'aria-label': TT('Mark category') });
    const chipsWrap = el('div', { class: 'mk-chips', role: 'group', 'aria-label': TT('Common reasons') });
    const scopeBox = el('div', { class: 'mk-scope-wrap' });
    let dlg = null;
    const storeKindOf = c => (c === 'died' ? 'died' : 'out');
    const syncChips = () => {
      const val = inp.value.trim().toLowerCase();
      for (const b of chipsWrap.querySelectorAll('.mk-chip')) b.classList.toggle('on', b.dataset.v.toLowerCase() === val);
    };
    const renderScope = () => {
      scopeBox.replaceChildren();
      if (opts.wholeRow) {
        scope = 'row';
        scopeBox.append(el('p', { class: 'mk-scope-note', text: opts.kRows > 1 ? TT('Applies to rows {a} to {b} (all data columns).', { a: opts.r0 + 1, b: opts.r1 + 1 }) : TT('Applies to row {a} (all data columns).', { a: opts.r0 + 1 }) }));
      } else if (opts.multiCell) {
        scope = 'cell';
        scopeBox.append(el('p', { class: 'mk-scope-note', text: TT('Applies to all {n} selected cells.', { n: opts.cellCount }) }));
      } else {
        const rightOpt = opts.hasRightCols ? el('label', { class: 'mk-scope-chk' },
          el('input', { type: 'radio', name: 'mk-scope', value: 'right', checked: scope === 'right', onchange: () => { scope = 'right'; } }),
          el('span', { text: TT('From this column to the end of row {n}', { n: opts.r0 + 1 }) })) : null;
        const cellOpt = el('label', { class: 'mk-scope-chk' },
          el('input', { type: 'radio', name: 'mk-scope', value: 'cell', checked: scope === 'cell', onchange: () => { scope = 'cell'; } }),
          el('span', { text: TT('Only this cell') }));
        const rowOpt = el('label', { class: 'mk-scope-chk' },
          el('input', { type: 'radio', name: 'mk-scope', value: 'row', checked: scope === 'row', onchange: () => { scope = 'row'; } }),
          el('span', { text: TT('Entire row {n}', { n: opts.r0 + 1 }) }));
        scopeBox.append(el('div', { class: 'mk-scope-radios' }, cellOpt, rightOpt, rowOpt));
      }
    };
    const renderCat = () => {
      tabsWrap.replaceChildren(...MARK_CATS.map(([id, lbl]) => el('button', {
        type: 'button', role: 'tab', 'aria-selected': String(cat === id),
        class: 'mk-tab mk-tab-' + id + (cat === id ? ' on' : ''),
        text: TT(lbl),
        onclick: () => {
          cat = id;
          if (!opts.wholeRow && !opts.multiCell) scope = (id === 'died' && opts.hasRightCols) ? 'right' : 'cell';
          renderCat();
        },
      })));
      chipsWrap.replaceChildren(...(MARK_PRESETS[cat] || []).map(p => {
        const label = TT(p);
        return el('button', {
          type: 'button',
          class: 'mk-chip' + (inp.value.trim().toLowerCase() === label.toLowerCase() ? ' on' : ''),
          'data-v': label,
          text: label,
          onclick: () => { inp.value = label; syncChips(); inp.focus(); },
          ondblclick: () => { inp.value = label; submit(); },
        });
      }));
      renderScope();
    };
    const submit = () => {
      const txt = inp.value.trim();
      const finalCat = EARLY_RE.test(txt) ? 'early' : cat;
      const finalKind = storeKindOf(finalCat);
      const fallbackTxt = finalCat === 'died' ? TT('Died during study') : finalCat === 'early' ? TT('Finished early / reached endpoint') : '';
      if (finalCat === 'out' && !txt) { inp.focus(); return; }
      if (dlg) dlg.close();
      onApply(txt || fallbackTxt, scope, finalKind);
    };
    inp.addEventListener('input', syncChips);
    inp.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); submit(); } });
    renderCat();
    const body = el('div', { class: 'mk-dlg' },
      tabsWrap,
      el('p', { class: 'mk-lead', text: TT('Choose a reason or type your own. Kept with the data and shown in the result.') }),
      chipsWrap,
      inp,
      scopeBox);
    const btns = el('div', { class: 'btns end' },
      U.button(TT('Cancel'), () => dlg && dlg.close(), 'btn'),
      U.button(TT('Apply'), submit, 'btn primary'));
    dlg = app.dialog(title, body, btns);
    setTimeout(() => inp.focus(), 10);
  }
  /* Unified marks menu on both cell and row-number right-click (Daniel, 13 Dec 2026) */
  function markMenu(r, c, x, y, isRow) {
    const t = T(), X = root.TallySheet; if (!X || r >= t.rows) return;
    X.ensure(t);
    const R = range();
    const r0 = Math.max(0, Math.min(R.r0, t.rows - 1)), r1 = Math.max(r0, Math.min(R.r1, t.rows - 1));
    const lastC = lastDataCol(t);
    const wholeRow = !!isRow || (R.c0 === 0 && R.c1 >= Math.max(lastC, t.cols.length - 1));
    const c0 = wholeRow ? 0 : Math.max(0, Math.min(R.c0, t.cols.length - 1));
    const c1 = wholeRow ? lastC : Math.max(c0, Math.min(R.c1, t.cols.length - 1));
    const kRows = r1 - r0 + 1, kCols = c1 - c0 + 1;
    const hasExtraCells = !wholeRow && extraCells.size > 1;
    const multiCell = !wholeRow && (hasExtraCells || (kRows * kCols > 1));
    /* Snapshot selected cells BEFORE opening any menu/dialog so clicks inside the dialog can never shrink the selection */
    const snapCellList = hasExtraCells ? selectedCellsList(t) : (() => {
      const list = [];
      for (let rr = r0; rr <= r1; rr++) for (let cc = c0; cc <= c1; cc++) list.push([rr, cc]);
      return list;
    })();
    const cellsOf = scope => {
      if (scope === 'row' || wholeRow) {
        const list = [];
        for (let rr = r0; rr <= r1; rr++) for (let cc = 0; cc <= lastC; cc++) list.push([rr, cc]);
        return list;
      }
      if (scope === 'right') {
        const list = [];
        for (let cc = c; cc <= lastC; cc++) list.push([r, cc]);
        return list;
      }
      return snapCellList.slice();
    };
    const activeCells = cellsOf(wholeRow ? 'row' : 'cell');
    const m = X.mark(t, r, Math.max(0, c));
    const hasMark = activeCells.some(([rr, cc]) => !!X.mark(t, rr, cc));
    const askQuick = (title, startCat) => askMarkReason(
      title,
      startCat,
      m && ((startCat === 'died' && m.kind === 'died') || (startCat === 'early' && isEarlyMark(m)) || (startCat === 'out' && m.kind === 'out' && !isEarlyMark(m))) ? m.text : (startCat === 'early' ? TT('Finished early / reached endpoint') : ''),
      { wholeRow, multiCell, r0, r1, kRows, cellCount: activeCells.length, hasRightCols: c < lastC, defaultScope: wholeRow ? 'row' : (startCat === 'died' && !multiCell && c < lastC ? 'right' : 'cell') },
      (text, scope, finalKind) => applyMarkRange(t, cellsOf(scope), finalKind, text));
    const askPlain = (title, label, kind) => app.askText(title, label, m && m.kind === kind ? m.text : '', text => applyMarkRange(t, activeCells, kind, text));
    const outLabel = wholeRow
      ? (kRows > 1 ? TT('Leave {n} rows out…', { n: kRows }) : TT('Leave this row out…'))
      : multiCell ? TT('Leave {n} selected values out…', { n: activeCells.length }) : TT('Leave this value out…');
    const earlyLabel = wholeRow
      ? (kRows > 1 ? TT('Finished early ({n} rows)…', { n: kRows }) : TT('Finished early (whole row)…'))
      : multiCell ? TT('Finished early ({n} cells)…', { n: activeCells.length }) : TT('Finished early / reached endpoint…');
    const diedLabel = wholeRow
      ? (kRows > 1 ? TT('Died / lost ({n} rows)…', { n: kRows }) : TT('Died / lost (whole row)…'))
      : multiCell ? TT('Died / lost ({n} cells)…', { n: activeCells.length }) : TT('Died / lost from here on…');
    const items = [
      [outLabel, () => askQuick(wholeRow ? TT('Leave row out') : TT('Leave value out'), 'out')],
      [earlyLabel, () => askQuick(TT('Finished early / reached endpoint'), 'early')],
      [diedLabel, () => askQuick(TT('Died / lost'), 'died')],
    ];
    if (hasMark) items.push([wholeRow || multiCell ? TT('Remove marks from selection') : TT('Remove the mark'), () => applyMarkRange(t, activeCells, null, '')]);
    items.push(null,
      [TT('Corrected value…'), () => askPlain(TT('Corrected value'), TT('What was corrected and why'), 'corr')],
      [TT('Add a note…'), () => askPlain(TT('Note'), TT('Note'), 'note')],
      [TT('Needs attention…'), () => askPlain(TT('Needs attention'), TT('What needs attention'), 'attn')]);
    const k = Math.min(R.r1, t.rows - 1) - R.r0 + 1;
    const del = k > 0 ? [[k > 1 ? TT('Delete {n} rows', { n: k }) : TT('Delete this row'), () => deleteRows(R.r0, R.r1)]] : [];
    items.push(null,
      [TT('Insert a row above'), () => insertRows(r0, 1)],
      [TT('Insert a row below'), () => insertRows(r0 + kRows, 1)],
      [TT('Add 10 rows'), () => addRows(10)],
      [TT('Add a column'), () => insertCol(t.cols.length)],
      ...del);
    app.menu(x, y, items);
  }
  function renameCol(at) {
    const t = T(), cell = head.querySelector(`[data-c="${at}"]`); if (!cell) return;
    /* in a titled sheet a typed title is read as a pasted one is: its unit is taken from its brackets */
    const X = root.TallySheet, tl = !!(SH() && X.titled(t));
    const inp = el('input', { class: 'hedit', value: tl && X.defaultName(t.cols[at].name, at) ? '' : t.cols[at].name, 'aria-label': 'Column name' });
    cell.replaceChildren(inp); inp.focus(); inp.select();
    const done = ok => { const typed = D.stripBidi(inp.value); if (ok && typed.trim() && typed.trim() !== t.cols[at].name) { record('Rename column'); if (tl) X.setTitles(t, at, [typed]); else t.cols[at].name = typed.trim(); app.changed(); app.columnsChanged(); } render(true); wrap.focus(); };
    inp.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') done(true); if (e.key === 'Escape') done(false); });
    inp.addEventListener('blur', () => done(true), { once: true });
  }
  function clampSel() {
    const t = T(), mr = Math.max(0, t.rows - 1), mc = Math.max(0, t.cols.length - 1);
    for (const k of ['r', 'r2']) sel[k] = Math.max(0, Math.min(sel[k], mr + 1));
    for (const k of ['c', 'c2']) sel[k] = Math.max(0, Math.min(sel[k], mc));
  }

  /* ---------- the in-cell editor ---------- */
  function startEdit(initial) {
    if (editor && editor.isConnected) return;   /* one editor at a time (review, 8 Dec 2026) */
    const t = T();
    if (root.TallySheet && t.meta && root.TallySheet.isCalc(t, sel.c)) return app.say(TT('This column is calculated by Tally from other columns.'), 'info');
    ensure(sel.r + 1, sel.c + 1);
    const x = colX(sel.c), y = sel.r * ROW_H;
    editor = el('input', { class: 'gedit', value: initial !== undefined ? initial : String(t.cols[sel.c].cells[sel.r] ?? ''), 'aria-label': `${t.cols[sel.c].name}, row ${sel.r + 1}` });
    Object.assign(editor.style, { left: x + 'px', top: y + 'px', width: colW(sel.c) + 'px', height: ROW_H + 'px' });
    body.append(editor); editor.focus();
    if (root.TallyFormatBar && root.TallyFormatBar.input) root.TallyFormatBar.input(editor, SH() ? { fmt: { get: () => fmtOf(sel.r, sel.c), toggle: k => { const rr = sel.r, cc = sel.c, v = editor ? editor.value : '', s0 = editor ? editor.selectionStart : 0, s1 = editor ? editor.selectionEnd : 0; if (editor && v !== String(T().cols[cc].cells[rr] ?? '')) { record('Edit'); setCell(rr, cc, v); } fmtCells([[rr, cc]], k); if (editor) { editor.classList.toggle('f-b', fmtOf(rr, cc).bold); editor.classList.toggle('f-i', fmtOf(rr, cc).italic); editor.classList.toggle('f-u', fmtOf(rr, cc).underline); editor.classList.toggle('f-s', fmtOf(rr, cc).strike); body.append(editor); editor.focus(); try { editor.setSelectionRange(s0, s1); } catch { /* no selection to keep */ } } } } } : undefined);   /* words selected while typing: the format bar of Part B (Daniel, 6 Dec 2026: "if the user highlights the word in a cell, this appears in the popup menu (with bold, italics etc)") */
    if (initial === undefined) editor.select(); else editor.setSelectionRange(editor.value.length, editor.value.length);   /* the next key goes after the first */
    const r = sel.r, c = sel.c;
    const finish = (ok, move) => {
      if (!editor) return;
      const ed = editor, v = ed.value; editor = null; ed.remove();   /* null first: removing it fires its blur, which calls finish again */
      if (ok && v !== String(t.cols[c].cells[r] ?? '')) { record('Edit'); setCell(r, c, v); changed(); }
      const R = range(), multi = R.r0 !== R.r1 || R.c0 !== R.c1;
      if (move && multi) {   /* within the selection: down (Enter) or along (Tab); from its end to the start of the next column or row, round to the first */
        let nr = sel.r, nc = sel.c;
        if (move[0]) { nr += move[0]; if (nr > R.r1) { nr = R.r0; nc = nc + 1 > R.c1 ? R.c0 : nc + 1; } else if (nr < R.r0) { nr = R.r1; nc = nc - 1 < R.c0 ? R.c1 : nc - 1; } }
        else { nc += move[1]; if (nc > R.c1) { nc = R.c0; nr = nr + 1 > R.r1 ? R.r0 : nr + 1; } else if (nc < R.c0) { nc = R.c1; nr = nr - 1 < R.r0 ? R.r1 : nr - 1; } }
        const keep = { r0: R.r0, r1: R.r1, c0: R.c0, c1: R.c1 };
        sel.r = nr; sel.c = nc; sel.r2 = nr === keep.r0 && nc === keep.c0 ? keep.r1 : keep.r0; sel.c2 = nr === keep.r0 && nc === keep.c0 ? keep.c1 : keep.c0;
        box = Object.assign(keep, { key: boxKey() }); scrollTo();
      } else if (move) moveSel(move[0], move[1], false);
      wrap.focus(); render();
    };
    editor.addEventListener('keydown', e => {
      e.stopPropagation();
      if (e.key === 'Enter') { e.preventDefault(); finish(true, [e.shiftKey ? -1 : 1, 0]); }
      else if (e.key === 'Tab') { e.preventDefault(); finish(true, [0, e.shiftKey ? -1 : 1]); }
      else if (e.key === 'Escape') finish(false);
    });
    editor.addEventListener('blur', e => { const to = e.relatedTarget, bar = document.querySelector('.tfb'); if (bar && ((to && bar.contains(to)) || bar.matches(':hover'))) return; finish(true); });
  }

  function moveSel(dr, dc, extend) {
    const t = T();
    selShown = true;
    const r = Math.max(0, Math.min((extend ? sel.r2 : sel.r) + dr, t.rows)), c = Math.max(0, Math.min((extend ? sel.c2 : sel.c) + dc, t.cols.length - 1));
    if (extend) { sel.r2 = r; sel.c2 = c; } else { sel.r = sel.r2 = r; sel.c = sel.c2 = c; }
    scrollTo(); render();
  }
  /* Ctrl+arrow (TS-S-26), as in Excel: inside a block of filled cells, to its last filled cell; otherwise to the next
     filled cell; with none, to the edge of the table */
  const filled = (t, r, c) => String((t.cols[c] && t.cols[c].cells[r]) ?? '').trim() !== '';
  function jump(t, r, c, dr, dc) {
    const mr = Math.max(0, t.rows - 1), mc = Math.max(0, t.cols.length - 1), inT = (y, x) => y >= 0 && y <= mr && x >= 0 && x <= mc;
    r = Math.min(r, mr);
    if (!inT(r + dr, c + dc)) return [r, c];
    if (filled(t, r, c) && filled(t, r + dr, c + dc)) {
      while (inT(r + dr, c + dc) && filled(t, r + dr, c + dc)) { r += dr; c += dc; }
      return [r, c];
    }
    do { r += dr; c += dc; } while (inT(r + dr, c + dc) && !filled(t, r, c));
    return [r, c];
  }
  /* Ctrl+End: the last row and the last column that hold anything */
  function lastUsed(t) {
    let lr = 0, lc = 0;
    t.cols.forEach((col, c) => { for (let r = Math.min(col.cells.length, t.rows) - 1; r >= 0; r--) if (filled(t, r, c)) { if (r > lr) lr = r; if (c > lc) lc = c; break; } });
    return [lr, lc];
  }
  function goTo(r, c, extend) {
    selShown = true;
    if (extend) { sel.r2 = r; sel.c2 = c; } else { sel.r = sel.r2 = r; sel.c = sel.c2 = c; }
    scrollTo(); render();
  }
  function scrollTo() {
    const r = sel.r2, c = sel.c2, top = r * ROW_H + LAB_H, left = colX(c), hh = head.offsetHeight;
    if (top < wrap.scrollTop) wrap.scrollTop = top;
    else if (top + ROW_H > wrap.scrollTop + wrap.clientHeight - hh) wrap.scrollTop = top + ROW_H - wrap.clientHeight + hh;
    if (left < wrap.scrollLeft + NUM_W) wrap.scrollLeft = left - NUM_W;
    else if (left + colW(c) > wrap.scrollLeft + wrap.clientWidth) wrap.scrollLeft = left + colW(c) - wrap.clientWidth;
  }

  /* the column open in the title rows, brought whole into view beside the gutter (panel.js, as a question about columns opens; blank-cells
     fix round, 5 Dec 2026: the open column scrolls with the sheet, so its boxes are not left cut by the gutter) */
  function showOpen() {
    const L = LB(), t = T(); if (!wrap || !L || !L.rowsOn(t)) return;
    const c = L.state().open; if (c === undefined || c === null || c < 0 || c >= t.cols.length) return;
    const left = colX(c);
    if (left < wrap.scrollLeft + NUM_W) wrap.scrollLeft = left - NUM_W;
    else if (left + colW(c) > wrap.scrollLeft + wrap.clientWidth) wrap.scrollLeft = Math.min(left - NUM_W, left + colW(c) - wrap.clientWidth);
  }

  /* a cell the right panel asks about, brought whole into view with its column's title, the selection unchanged (panel.js, as the blank-cell
     card opens; fix round 2, 5 Dec 2026: column D ran past the sheet's right edge at 1440x900 with the title rows open) */
  function showCell(r, c) {
    const t = T(); if (!wrap || !t || c < 0 || c >= t.cols.length) return;
    const left = colX(c), top = r * ROW_H + LAB_H, hh = head.offsetHeight;
    if (left + colW(c) + 2 > wrap.scrollLeft + wrap.clientWidth) wrap.scrollLeft = Math.min(left - NUM_W, left + colW(c) + 2 - wrap.clientWidth);   /* 2 px: the cell's frame whole */
    else if (left < wrap.scrollLeft + NUM_W) wrap.scrollLeft = left - NUM_W;
    if (top + ROW_H > wrap.scrollTop + wrap.clientHeight - hh) wrap.scrollTop = top + ROW_H - wrap.clientHeight + hh;
    else if (top < wrap.scrollTop) wrap.scrollTop = top;
  }

  /* ---------- drawing ---------- */
  function render(full) {
    const t = T(); if (!t || !wrap) return;
    const X = SH(); if (X) X.ensure(t);
    if (r1Btn) r1Btn.hidden = !(X && X.row1Titles && X.row1Titles(t));
    const tl = !!(X && X.titled(t));   /* the title row and a column of row numbers (right panel, 26 Nov 2026) */
    const ab = (t.meta && t.meta.above) || [], abKey = JSON.stringify(ab);
    if (aboveEl && aboveEl.dataset.k !== abKey) { aboveEl.dataset.k = abKey; aboveEl.replaceChildren(...ab.map(r => el('span', { text: r.filter(v => String(v).trim() !== '').join(' ') }))); aboveEl.hidden = !ab.length; }
    const lon = !!(tl && LB() && LB().rowsOn(t));   /* the label rows are open (labels.js) */
    sizes(); wrap.classList.toggle('m1', !!X); wrap.classList.toggle('tlm', tl); wrap.classList.toggle('lbm', lon);
    wrap.style.setProperty('--gcols', gcols(t.cols.length)); wrap.style.setProperty('--numw', NUM_W + 'px');
    const width = colX(t.cols.length);
    if (full || head.childElementCount !== t.cols.length + 1) {
      const hadFocus = lon && head.contains(document.activeElement) ? document.activeElement.dataset.c : null, hadAll = lon && document.activeElement && document.activeElement.id === 'lb-all';
      if (tl) head.replaceChildren(el('div', { class: 'gcorner' }, lon ? LB().corner(t) : null), ...t.cols.map((c, j) => {
        let [n, what] = X.title(t, j);
        /* Wrap trailing unit in parentheses onto the second header row (Daniel, 13 Dec 2026) */
        if (!what && n) {
          const um = /^(.*?)\s+(\([^()]{1,24}\))$/.exec(n);
          if (um && um[1]) { n = um[1]; what = um[2]; }
        }
        /* with the label rows open, a title opens its column (labels.js): by a click, or by Enter or Space */
        const al = t.meta && t.meta.cols[j] && t.meta.cols[j].align;
        return el('div', Object.assign({ class: 'gh m1h tl' + (al ? ' al-' + al.h + ' av-' + al.v : '') + (j === 0 ? ' c0' : '') + (app.colMark && app.colMark(j) ? ' ' + app.colMark(j) : '') + (lon && LB().isOpen(j) ? ' lb-open' : '') + (lon && LB().isPicked(j) ? ' lb-sel' : ''), 'data-c': j, role: 'columnheader', title: (n ? [n, what].filter(Boolean).join(' ') + '\n' : '') + TT('Double-click for the labels; right-click to rename and more.') },   /* the words say what a double-click does here (Daniel, 8 Dec 2026) */
          lon ? { tabindex: LB().isOpen(j) ? '0' : '-1', 'aria-selected': String(LB().isOpen(j) || LB().isPicked(j)) } : {}),   /* one stop for Tab (the open title); the arrow keys go along the titles */
          el('i', { class: 'cl', text: X.letter(j), 'aria-hidden': 'true' }), el('span', { class: 'n', text: n }), el('span', { class: 'w', text: what }), el('i', { class: 'rz', 'aria-hidden': 'true', title: TT('Drag to change the width; double-click to fit') }));
      })); else
      if (X) head.replaceChildren(el('div', { class: 'gcorner' }), ...t.cols.map((c, j) => {
        const [n, what, holds, unit] = X.header(t, j);
        return el('div', { class: 'gh m1h' + (X.isCalc(t, j) ? ' calc' : '') + (j === 0 ? ' c0' : ''), 'data-c': j, role: 'columnheader', title: TT('Double-click to rename; right-click for more.') },
          el('i', { class: 'cl', text: X.letter(j), 'aria-hidden': 'true' }), el('span', { class: 'n', text: n }), el('span', { text: what }), el('span', { text: holds }), el('span', { class: 'u', text: unit }), el('i', { class: 'rz', 'aria-hidden': 'true', title: TT('Drag to change the width; double-click to fit') }));
      })); else
      head.replaceChildren(el('div', { class: 'gcorner', title: 'Row numbers' }), ...t.cols.map((c, j) => {
        const k = D.columnInfo(c);
        const badge = { numbers: 'Numbers', text: `Text · ${k.levels.length} value${k.levels.length === 1 ? '' : 's'}`, mixed: 'Numbers and text', empty: 'Empty' }[k.kind];
        return el('div', { class: 'gh ' + k.kind, 'data-c': j, role: 'columnheader', title: `${c.name}: ${k.numbers} number${k.numbers === 1 ? '' : 's'}, ${k.text} text, ${k.blank} blank. Double-click to rename; right-click for more.` },
          el('span', { class: 'gname', text: c.name }), el('span', { class: 'gbadge', text: badge }));
      }));
      head.style.width = width + 'px';
      if (labRows) { const L = LB(); labRows.style.width = width + 'px'; LAB_H = L ? L.draw(lon ? t : null, gcols(t.cols.length)) : 0; if (L) L.drawBar(tl ? t : null); }
      if (hadFocus !== null && hadFocus !== undefined) { const h = head.querySelector(`.gh[data-c="${hadFocus}"]`); if (h) h.focus({ preventScroll: true }); }
      if (hadAll) { const a = head.querySelector('#lb-all'); if (a) a.focus({ preventScroll: true }); }
      body.style.height = (t.rows + 1) * ROW_H + 'px'; body.style.width = width + 'px';
      wrap.setAttribute('aria-rowcount', String(t.rows + 2)); wrap.setAttribute('aria-colcount', String(t.cols.length + 1));
    }
    /* highlight column headers spanning the active selection (Excel-style, plus Ctrl+clicked non-adjacent columns) */
    const sc0 = Math.min(sel.c, sel.c2), sc1 = Math.max(sel.c, sel.c2);
    for (const h of head.querySelectorAll('.gh[data-c]')) { const j = +h.dataset.c; h.classList.toggle('sel-col', selShown && ((j >= sc0 && j <= sc1) || extraCols.has(j))); }
    /* the label rows lie between the titles and the data and scroll away with the data */
    const hh = head.offsetHeight || 44, first = Math.max(0, Math.floor(Math.max(0, wrap.scrollTop - LAB_H) / ROW_H) - OVERSCAN);
    const count = Math.ceil((wrap.clientHeight - hh) / ROW_H) + 2 * OVERSCAN, last = Math.min(t.rows + 1, first + count);
    const { r0, r1, c0, c1 } = range(), rows = [];
    /* what the right panel points at (panel.js): a class on a column's cells and title, and on a row */
    const cm = t.cols.map((_, j) => (app.colMark ? app.colMark(j) : '')), rmark = r => (app.rowMark && r < t.rows ? app.rowMark(r) : '');
    const dec = X ? t.cols.map((_, c) => X.shownDecimals(t, c)) : [], odd = X ? t.cols.map((_, c) => X.misfits(t, c)) : [];
    /* the column open in the title rows: its cells carry its box down (blank-cells job, 5 Dec 2026;
       Daniel: "why it's not flush over the column as it should be. So the numbered ... rows below are not highlighted") */
    const openC = lon ? t.cols.findIndex((_, j) => LB().isOpen(j)) : -1;
    const colName = j => (X && X.letter ? X.letter(j) : (() => { let s = '', n = j; do { s = String.fromCharCode(65 + (n % 26)) + s; n = Math.floor(n / 26) - 1; } while (n >= 0); return s; })());
    const lastC = lastDataCol(t);
    for (let r = first; r < last; r++) {
      const rowSel = selShown && r < t.rows && r >= r0 && r <= r1;
      let rowMarkCls = '';
      if (X && r < t.rows && lastC >= 0) {
        let nDied = 0, nEarly = 0, nOut = 0;
        for (let cc = 0; cc <= lastC; cc++) {
          const rm = X.mark(t, r, cc);
          if (rm && rm.kind === 'died') nDied++;
          else if (isEarlyMark(rm)) nEarly++;
          else if (rm && rm.kind === 'out') nOut++;
        }
        if (nDied > 0 && nDied >= lastC) rowMarkCls = ' row-died';
        else if (nEarly > 0 && nEarly >= lastC) rowMarkCls = ' row-early';
        else if (nOut > 0 && nOut >= lastC) rowMarkCls = ' row-out';
        else if (nDied > 0) rowMarkCls = ' row-died-part';
        else if (nEarly > 0) rowMarkCls = ' row-early-part';
        else if (nOut > 0) rowMarkCls = ' row-out-part';
      }
      const cells = [el('div', { class: 'gn' + (rowSel ? ' sel-row' : '') + rowMarkCls, role: 'rowheader', 'data-r': r < t.rows ? r : null, text: tl ? (r < t.rows ? String(r + 1) : '') : X ? '' : r < t.rows ? String(r + 1) : '+', 'aria-label': String(r + 1), 'data-tag': app.rowTag && r < t.rows ? app.rowTag(r) || null : null }, X && r < t.rows ? el('i', { class: 'rzr', 'aria-hidden': 'true', title: TT('Drag to change the row height; double-click to fit') }) : null)];
      for (let c = 0; c < t.cols.length; c++) {
        let v = r < t.rows ? t.cols[c].cells[r] : '';
        const kind = D.cellKind(v);
        const inExtraCol = selShown && extraCols.has(c) && r < t.rows;
        const inExtraCell = selShown && extraCells.has(r + ',' + c);
        const inBox = selShown && extraCells.size === 0 && r >= r0 && r <= r1 && c >= c0 && c <= c1;
        const on = inBox || inExtraCol || inExtraCell, cur = selShown && r === sel.r && c === sel.c, act = cur && (r0 !== r1 || c0 !== c1 || extraCols.size > 0 || extraCells.size > 1);
        const mk = X && r < t.rows ? X.mark(t, r, c) : null, calc = X && X.isCalc(t, c), mf = X && r < t.rows ? odd[c](r) : null;
        const tip = [mk && mk.text, mf && (mf.kind === 'text' ? TT('Text in a measurement column') : TT('Differs from “{v}” only by case or spaces', { v: mf.like }))].filter(Boolean).join(' · ');
        /* a group renamed on another page (names.js): its name shown, the cell's own value kept beside it in grey; the cell is unchanged */
        const nm = r < t.rows && v !== '' && root.TallyNames ? root.TallyNames.renamed(t, c, v) : '';
        if (X && v !== '') v = X.shown(t, c, v, X.cellDecimals(v, dec[c]));
        const edge = on ? (inExtraCell ? ' e-t e-b e-l e-r' : inExtraCol ? (r === 0 ? ' e-t' : '') + (r === t.rows - 1 ? ' e-b' : '') + ' e-l e-r' : (r === r0 ? ' e-t' : '') + (r === r1 ? ' e-b' : '') + (c === c0 ? ' e-l' : '') + (c === c1 ? ' e-r' : '')) : '';
        const fObj = X && t.meta && t.meta.fmt && t.meta.fmt[r + ',' + c];
        const fCls = fObj ? ['b', 'i', 'u', 's'].filter(k => fObj[k]).map(k => 'f-' + k).join(' ') : '';
        const fStyle = fObj && (fObj.bg || fObj.fg) ? Object.assign({}, fObj.bg ? { backgroundColor: fObj.bg } : {}, fObj.fg ? { color: fObj.fg } : {}) : null;
        const early = isEarlyMark(mk);
        const mkCls = mk ? (early ? ' mk-early' : ' mk-' + mk.kind) : '';
        const cell = el('div', { class: `gc ${kind}${on ? ' on' + edge : ''}${cur ? ' cur' : ''}${act ? ' act' : ''}${fCls ? ' ' + fCls : ''}${fObj && fObj.bg ? ' has-bg' : ''}${X && t.meta && t.meta.cols[c] && t.meta.cols[c].align ? ' al-' + t.meta.cols[c].align.h + ' av-' + t.meta.cols[c].align.v : ''}${mkCls}${calc ? ' calc' : ''}${X && c === 0 ? ' c0' : ''}${mf ? ' odd' : ''}${cm[c] ? ' ' + cm[c] : ''}${lon && openC === c && r < t.rows ? ' lb-col' + (r === t.rows - 1 ? ' lb-end' : '') : ''}${app.cellMark && r < t.rows && app.cellMark(r, c) ? ' ' + app.cellMark(r, c) : ''}`, style: fStyle, role: 'gridcell', 'aria-colindex': String(c + 2), 'aria-selected': on ? 'true' : null, 'data-r': r, 'data-c': c, title: tip || null },
          X && !tl && c === 0 && r < t.rows ? el('i', { class: 'rn', text: String(r + 1), 'aria-hidden': 'true' }) : null,
          el('span', { class: 'v', text: mk && mk.kind === 'died' && v === '' ? TT('died') : early && v === '' ? TT('early') : nm || v }, nm ? el('span', { class: 'was', text: v }) : null),
          early ? el('b', { class: 'sym', text: '✓', 'aria-label': TT('finished early') }) : (mk && mk.kind === 'out' ? el('b', { class: 'sym', text: '×', 'aria-label': TT('left out') }) : null),
          mk && mk.kind === 'died' ? el('b', { class: 'sym', text: '⌀', 'aria-label': TT('died') }) : null,
          mk && mk.kind === 'attn' ? el('b', { class: 'sym at', svg: root.TallyIcons ? root.TallyIcons.svg('attn') : '', 'aria-label': TT('needs attention') }) : null);
        cells.push(cell);
      }
      rows.push(el('div', { class: 'grow' + (r >= t.rows ? ' ghost' : '') + (rmark(r) ? ' ' + rmark(r) : ''), role: 'row', 'aria-rowindex': String(r + 2), style: { top: r * ROW_H + 'px', height: ROW_H + 'px', gridTemplateColumns: gcols(t.cols.length) } }, ...cells));
    }
    win.replaceChildren(...rows);
    if (X && strip) strip(t, r0, r1);
    if (info) {
      const k = r1 - r0 + 1, kc = c1 - c0 + 1;
      const d = selStats(t, r0, r1, c0, c1), N = root.Charts.num;
      const apart = [d.blank ? TT('{n} blank', { n: d.blank }) : '', d.na ? TT('{n} NA', { n: d.na }) : ''].filter(Boolean).join(', ');
      info.textContent = `${t.cols[sel.c] ? t.cols[sel.c].name : ''}, row ${sel.r + 1}${k * kc > 1 ? ` · ${k} × ${kc} cells` : ''}` + (d.n && apart ? ` · ${apart}` : '') + (d.n ? ` · ${d.n} number${d.n === 1 ? '' : 's'}, sum ${N(d.sum)}, mean ${N(d.mean)}${d.n > 1 ? `, SD ${N(d.sd)}` : ''}` : '');
      info.title = info.textContent;   /* the full line on hover when it is cut at narrow widths (review 10 Dec 2026) */
    }
    if (fRef) fRef.textContent = r0 === r1 && c0 === c1 ? colName(c0) + (r0 + 1) : `${colName(c0)}${r0 + 1}:${colName(c1)}${r1 + 1}`;
    if (fIn && document.activeElement !== fIn) loadBar();
  }

  /* the selection line's numbers (TS-S-30): count, sum, mean, SD with n - 1 (Stats.describe, checked against R in
     tests/grid.test.mjs); blank cells and NA are left out and counted apart; the row past the end is not counted */
  const isNA = v => /^\s*(na|n\/a)\s*$/i.test(String(v));
  function selStats(t, r0, r1, c0, c1) {
    const nums = []; let blank = 0, na = 0, text = 0;
    for (let c = c0; c <= c1; c++) for (let r = r0; r <= Math.min(r1, t.rows - 1); r++) {
      const v = t.cols[c] ? t.cols[c].cells[r] : '', x = D.parseNumber(v);
      if (x !== null && x !== undefined) nums.push(x); else if (D.cellKind(v) === 'blank') blank++; else if (isNA(v)) na++; else text++;
    }
    const d = root.Stats.describe(nums);
    return { n: d.n, sum: d.sum, mean: d.mean, sd: d.sd, blank, na, text };
  }
  function cellAt(e) { const c = e.target.closest('.gc'); return c ? [+c.dataset.r, +c.dataset.c] : null; }

  let fRef = null, fIn = null, fCell = null, fDirty = false;
  const barText = (t, r, c) => t && t.cols[c] && r < t.rows ? (t.cols[c].cells[r] || '') : '';
  /* loads the bar with a cell's text (the selected cell unless one is given) and binds the bar to that cell */
  function loadBar(at) {
    if (!fIn) return;
    const t = T(); fCell = at || { r: sel.r, c: sel.c }; fDirty = false;
    fIn.value = barText(t, fCell.r, fCell.c);
  }
  function mount(container, appApi) {
    app = appApi;
    fRef = el('span', { class: 'gf-ref', 'aria-label': TT('Selected cell') });
    fIn = el('input', { type: 'text', class: 'gf-in', 'aria-label': TT('Cell value or formula'), placeholder: TT('Value or =formula') });
    /* the bar is bound to the cell it was loaded for (fCell), never to whatever is selected when it loses focus,
       and writes only when the user typed (fDirty); Enter or a click elsewhere would otherwise write into another cell */
    const commitBar = () => {
      const t = T(), at = fCell; if (!t || !at || !fDirty) return;
      fDirty = false;
      if (root.TallySheet && t.meta && root.TallySheet.isCalc(t, at.c)) { app.say(TT('This column is calculated by Tally from other columns.'), 'info'); return; }
      if (fIn.value !== barText(t, at.r, at.c)) { record('Edit cell'); setCell(at.r, at.c, fIn.value); changed(); }
    };
    fIn.addEventListener('input', () => { fDirty = true; });
    fIn.addEventListener('keydown', e => {
      if (e.key === 'Enter') { e.preventDefault(); commitBar(); moveSel(1, 0, false); wrap.focus(); }
      else if (e.key === 'Escape') { e.preventDefault(); fDirty = false; loadBar(fCell); wrap.focus(); }
    });
    fIn.addEventListener('blur', () => { commitBar(); loadBar(); });
    const fbar = el('div', { class: 'gfbar', role: 'group', 'aria-label': TT('Formula bar') }, fRef, el('span', { class: 'gf-fx', 'aria-hidden': 'true', text: 'fx' }), fIn);
    const tools = el('div', { class: 'gtools' },
      U.button('Undo', undo), U.button('Redo', redo), el('span', { class: 'sep' }),
      el('button', { type: 'button', class: 'gadd', title: TT('Add 10 rows'), 'aria-label': TT('Add 10 rows'), onclick: () => addRows(10), text: TT('+ Rows') }),
      el('button', { type: 'button', class: 'gadd', title: TT('Add a column'), 'aria-label': TT('Add a column'), onclick: () => insertCol(T().cols.length), text: TT('+ Col') }),
      r1Btn = el('button', { type: 'button', class: 'gr1', hidden: true, onclick: useRow1, text: TT('Use Row 1 as column titles') }),
      fbar,
      el('span', { class: 'sep' }), info = el('span', { class: 'ginfo', 'aria-live': 'polite' }));
    head = el('div', { class: 'ghead', role: 'row', 'aria-rowindex': '1' });
    win = el('div', { class: 'gwin' });
    body = el('div', { class: 'gbody' }, win);
    /* the label rows between the titles and the data, and their bar above the sheet (labels.js, design title-row-b) */
    labRows = el('div', { class: 'glab', role: 'rowgroup', 'aria-label': TT('Labels'), hidden: true });
    labBar = el('div', { class: 'glbar', role: 'toolbar', 'aria-label': TT('Labels'), hidden: true });
    labFoot = el('div', { class: 'glfoot', role: 'group', 'aria-label': TT('Labels'), hidden: true });
    const promptBar = el('div', { class: 'gprompt', role: 'region', 'aria-label': TT('Header details prompt'), hidden: true });
    const dismissedPrompts = new WeakSet();
    const TIME_HEAD_RE = /^(day|d|wk|week|hr|hour|hrs|min|mins|month|mo|yr|year|t|time|tp|visit|session|stage|instar|point|timepoint)[\s._#-]*\d+/i;
    const renderPromptBar = t => {
      const X = root.TallySheet;
      if (!t || !X || !t.cols || !t.cols.length || dismissedPrompts.has(t) || (LB() && LB().rowsOn(t))) {
        promptBar.hidden = true;
        return;
      }
      let filledRows = 0;
      for (let r = 0; r < Math.min(t.rows, 8); r++) {
        if (t.cols.some(col => String(col.cells[r] ?? '').trim() !== '')) filledRows++;
      }
      if (filledRows < 2) { promptBar.hidden = true; return; }
      const timeCols = [];
      for (let j = 0; j < t.cols.length; j++) {
        const raw = String(t.cols[j].name || '').trim();
        const base = raw.replace(/\s*\([^)]*\)\s*$/, '').trim();
        if (!TIME_HEAD_RE.test(base)) continue;
        let nums = 0;
        for (let r = 0; r < Math.min(t.rows, 25); r++) if (D.parseNumber(t.cols[j].cells[r]) !== null) nums++;
        if (nums >= 2) timeCols.push({ j, base, unit: (/\(([^()]{1,20})\)\s*$/.exec(raw) || ['', ''])[1].trim() || (t.meta && t.meta.cols[j] && t.meta.cols[j].unit) || '' });
      }
      const hasMeasured = timeCols.some(tc => t.meta && t.meta.cols[tc.j] && t.meta.cols[tc.j].info && String(t.meta.cols[tc.j].info.measured || '').trim());
      const anyInfo = !!(t.meta && Array.isArray(t.meta.cols) && t.meta.cols.some(c => c && c.info && (c.info.holds || c.info.one || c.info.measured)));
      if (timeCols.length >= 3 && !hasMeasured) {
        const units = [...new Set(timeCols.map(x => x.unit).filter(Boolean))];
        const u = units.length === 1 ? units[0] : '';
        const sug = /^(pg|ng|µg|ug|mg|g|kg)$/i.test(u) ? TT('Mass') : /^(µm|um|mm|cm|m)$/i.test(u) ? TT('Length') : /^(µl|ul|ml|l)$/i.test(u) ? TT('Volume') : '';
        const span = `${timeCols[0].base} to ${timeCols[timeCols.length - 1].base}`;
        const key = 'tc:' + span + ':' + u;
        if (promptBar.dataset.key === key && !promptBar.hidden) return;
        promptBar.dataset.key = key;
        const mIn = el('input', {
          type: 'text', class: 'gprompt-in', maxlength: '80',
          placeholder: sug ? TT('e.g. {s}, Weight, Body mass', { s: sug }) : TT('e.g. Weight, Length, Concentration'),
          'aria-label': TT('What was measured across {span}', { span }),
        });
        const saveMeasure = val => {
          const clean = String(val || '').replace(/[\r\n<>]/g, '').trim().slice(0, 80);
          if (!clean) { mIn.focus(); return; }
          record('Measured variable');
          X.ensure(t);
          for (const tc of timeCols) {
            const cm = t.meta.cols[tc.j];
            if (!cm) continue;
            cm.info = Object.assign({}, cm.info, { holds: 'measure', measured: clean });
            if (tc.unit && !cm.unit) cm.unit = tc.unit;
          }
          t.meta.figure = Object.assign({}, t.meta.figure, { y: u ? `${clean} (${u})` : clean });
          changed();
          if (app.say) app.say(TT('Saved measurement name "{m}" for {span}.', { m: clean, span }), 'info');
        };
        mIn.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); saveMeasure(mIn.value); } });
        promptBar.replaceChildren(...[
          el('span', { class: 'gprompt-msg', text: u ? TT('{span} give timepoints (unit: {u}). What did you measure?', { span, u }) : TT('{span} give timepoints. What did you measure?', { span }) }),
          mIn,
          sug ? el('button', { type: 'button', class: 'gprompt-chip', title: TT('Suggested from unit ({u})', { u }), onclick: () => saveMeasure(sug), text: TT('Use "{s}" (from {u})', { s: sug, u }) }) : null,
          el('button', { type: 'button', class: 'gprompt-btn primary', onclick: () => saveMeasure(mIn.value), text: TT('Save') }),
          LB() ? el('button', { type: 'button', class: 'gprompt-btn', onclick: () => { LB().start(0); render(true); }, text: TT('Label headers') }) : null,
          el('button', { type: 'button', class: 'gprompt-x', 'aria-label': TT('Dismiss'), title: TT('Dismiss'), onclick: () => { dismissedPrompts.add(t); promptBar.hidden = true; }, text: '\u00d7' }),
        ].filter(Boolean));
        promptBar.hidden = false;
        return;
      }
      if (!anyInfo && X.titled && X.titled(t)) {
        const key = 'lbl:' + t.cols.length;
        if (promptBar.dataset.key === key && !promptBar.hidden) return;
        promptBar.dataset.key = key;
        promptBar.replaceChildren(
          el('span', { class: 'gprompt-msg', text: TT('Check or label your column headers so figures, groups, and results use your exact wording.') }),
          LB() ? el('button', { type: 'button', class: 'gprompt-btn primary', onclick: () => { LB().start(0); render(true); }, text: TT('Label headers') }) : null,
          root.TallyIdentify ? el('button', { type: 'button', class: 'gprompt-btn', onclick: () => root.TallyIdentify.show(), text: TT('Identify my data') }) : null,
          el('button', { type: 'button', class: 'gprompt-x', 'aria-label': TT('Dismiss'), title: TT('Dismiss'), onclick: () => { dismissedPrompts.add(t); promptBar.hidden = true; }, text: '\u00d7' }));
        promptBar.hidden = false;
        return;
      }
      promptBar.hidden = true;
    };
    wrap = el('div', { class: 'gwrap', tabindex: '0', role: 'grid', 'aria-label': 'Data table', 'aria-description': 'Arrow keys and Tab move between cells. Escape, then Tab, leaves the table. Shift+F10 opens the column menu.' }, head, labRows, body);

    /* sheet M1: the study's title above, the legend of marks and the animals line below (shown in the new look only) */
    const title = el('h1', { class: 'm1only gtitle' });
    const legend = el('div', { class: 'm1only glegend', 'aria-label': TT('Marks') }, ...[['lo', TT('Left out')], ['le', TT('Finished early')], ['ld', TT('Died')], ['ln', TT('Note')], ['lc', TT('Corrected')], ['la', TT('Attention')]].map(([k, t]) =>
      el('span', {}, k === 'la' ? el('i', { class: k, svg: root.TallyIcons ? root.TallyIcons.svg('attn') : '' }) : el('i', { class: k }), t)));
    const stripText = el('span'), stripBar = el('div', { class: 'm1only gstrip' }, el('b', { text: TT('Animals') }), stripText);
    strip = (t, r0, r1) => {
      renderPromptBar(t);
      title.textContent = app.sheetTitle ? app.sheetTitle() : t.name;
      const X = root.TallySheet, id = t.meta ? t.meta.cols.findIndex(c => c.holds === 'Animal code') : -1;
      if (id < 0) { stripBar.hidden = true; return; }
      stripBar.hidden = false;
      let n = 0, sel2 = 0;
      for (let r = 0; r < t.rows; r++) if (String(t.cols[id].cells[r] || '').trim()) { n++; if (r >= r0 && r <= r1) sel2++; }
      stripText.textContent = TT('{a} selected of {n}', { a: sel2, n });
      void X;
    };
    labStrip = el('button', { type: 'button', class: 'glfold', hidden: true });   /* the right panel folded while the label rows are in use (labels.js) */
    /* the lines above the column names (sheet.js meta.above): kept as text above the sheet, never deleted */
    aboveEl = el('span', { class: 'gabove', hidden: true });
    tools.prepend(aboveEl);
    container.replaceChildren(title, tools, labBar, promptBar, wrap, labFoot, legend, stripBar, labStrip);
    wrap.addEventListener('scroll', () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => render()); }, { passive: true });
    let dragging = false, draggingRows = false, ctrlDragging = false, ctrlAnchor = null, ctrlBase = null, ctrlMoved = false;
    /* a second press on the same cell soon after the first opens its editor, as Enter does: the first press redraws the row, so the browser's
       own dblclick never comes (Daniel, 8 Dec 2026, bug c) */
    let lastPress = { r: -1, c: -1, at: 0 };
    body.addEventListener('pointerdown', e => {
      if (e.button !== 0) return;
      if (editor && editor.isConnected && e.target.closest && e.target.closest('.cedit')) return;
      const gn = e.target.closest && e.target.closest('.gn[data-r]');
      if (gn && !e.target.closest('.rzr')) {
        const t = T(), r = +gn.dataset.r;
        if (!t || !Number.isInteger(r)) return;
        e.preventDefault();
        clearExtraCols(); clearExtraCells();
        selShown = true; box = null;
        const maxC = Math.max(0, t.cols.length - 1);
        if (e.shiftKey) { sel.c = 0; sel.c2 = maxC; sel.r2 = r; } else { sel.c = 0; sel.c2 = maxC; sel.r = sel.r2 = r; }
        draggingRows = true; render(); wrap.focus(); return;
      }
      const at = cellAt(e);
      if (!at) {
        if (selShown) { clearExtraCols(); clearExtraCells(); selShown = false; box = null; sel.r2 = sel.r; sel.c2 = sel.c; render(); }
        return;
      }
      e.preventDefault();
      clearExtraCols();
      if (e.ctrlKey || e.metaKey) {
        if (selShown && extraCells.size === 0) {
          const R0 = range();
          for (let rr = R0.r0; rr <= R0.r1; rr++) for (let cc = R0.c0; cc <= R0.c1; cc++) extraCells.add(rr + ',' + cc);
        }
        ctrlBase = new Set(extraCells);
        ctrlAnchor = [at[0], at[1]];
        ctrlMoved = false;
        ctrlDragging = true;
        const key = at[0] + ',' + at[1];
        if (extraCells.has(key) && extraCells.size > 1) extraCells.delete(key); else extraCells.add(key);
        selShown = true; box = null;
        sel.r = sel.r2 = at[0]; sel.c = sel.c2 = at[1];
        render(); wrap.focus(); return;
      }
      clearExtraCells();
      selShown = true; box = null;
      const now = Date.now(), again = !e.shiftKey && lastPress.r === at[0] && lastPress.c === at[1] && now - lastPress.at < 500;
      lastPress = again ? { r: -1, c: -1, at: 0 } : { r: at[0], c: at[1], at: now };
      if (e.shiftKey) { sel.r2 = at[0]; sel.c2 = at[1]; } else { sel.r = sel.r2 = at[0]; sel.c = sel.c2 = at[1]; }
      dragging = true; render(); wrap.focus();
      if (again) { dragging = false; startEdit(); }
    });
    /* Clicking outside the spreadsheet cleanly clears the active selection highlight (Excel-style deselect), except ribbon, toolbar, menu, and dialog controls acting on the selection */
    document.addEventListener('pointerdown', e => {
      if (!selShown || !wrap || !wrap.isConnected) return;
      if (wrap.contains(e.target)) return;
      if (e.target.closest && (e.target.closest('dialog') || e.target.closest('.menu') || e.target.closest('.popmenu') || e.target.closest('.tfb') || e.target.closest('.tb-edit') || e.target.closest('.tb-ribbon') || e.target.closest('.rb-cpop') || e.target.closest('.tb-strip') || e.target.closest('.gtools') || e.target.closest('.gprompt'))) return;
      clearExtraCols(); clearExtraCells();
      selShown = false; box = null; sel.r2 = sel.r; sel.c2 = sel.c; render();
    }, true);
    /* Window-level pointermove using elementFromPoint makes plain cell drag & Ctrl+drag smooth like Excel even when DOM redraws */
    addEventListener('pointermove', e => {
      if (dragging) {
        const hit = document.elementFromPoint(e.clientX, e.clientY);
        const gc = hit && hit.closest && hit.closest('.gc[data-r][data-c]');
        if (gc) {
          const r = +gc.dataset.r, c = +gc.dataset.c;
          if (Number.isInteger(r) && Number.isInteger(c) && (r !== sel.r2 || c !== sel.c2)) { sel.r2 = r; sel.c2 = c; render(); }
        }
        return;
      }
      if (ctrlDragging && ctrlAnchor && ctrlBase) {
        const hit = document.elementFromPoint(e.clientX, e.clientY);
        const gc = hit && hit.closest && hit.closest('.gc[data-r][data-c]');
        if (gc) {
          const r = +gc.dataset.r, c = +gc.dataset.c;
          if (Number.isInteger(r) && Number.isInteger(c) && (r !== sel.r2 || c !== sel.c2)) {
            ctrlMoved = true;
            extraCells.clear();
            for (const k of ctrlBase) extraCells.add(k);
            const ar0 = Math.min(ctrlAnchor[0], r), ar1 = Math.max(ctrlAnchor[0], r);
            const ac0 = Math.min(ctrlAnchor[1], c), ac1 = Math.max(ctrlAnchor[1], c);
            for (let rr = ar0; rr <= ar1; rr++) for (let cc = ac0; cc <= ac1; cc++) extraCells.add(rr + ',' + cc);
            sel.r2 = r; sel.c2 = c;
            render();
          }
        }
        return;
      }
      if (draggingRows) {
        const hit = document.elementFromPoint(e.clientX, e.clientY);
        const rowEl = hit && hit.closest && (hit.closest('.gn[data-r]') || hit.closest('.gc[data-r]'));
        if (rowEl) { const r = +rowEl.dataset.r; if (Number.isInteger(r) && r !== sel.r2) { sel.r2 = r; render(); } }
      }
    });
    addEventListener('pointerup', () => { dragging = false; draggingRows = false; ctrlDragging = false; ctrlAnchor = null; ctrlBase = null; ctrlMoved = false; });
    addEventListener('pointercancel', () => { dragging = false; draggingRows = false; ctrlDragging = false; ctrlAnchor = null; ctrlBase = null; ctrlMoved = false; });
    body.addEventListener('dblclick', e => { if (e.target.closest && e.target.closest('.rzr')) { rowHeight(null); return; } if (cellAt(e)) startEdit(); });   /* a second press on a cell also opens it (pointerdown above), as the browser's dblclick may not come */
    body.addEventListener('pointerdown', e => {
      const z = e.target.closest && e.target.closest('.rzr'); if (!z || e.button !== 0) return;
      e.preventDefault(); e.stopPropagation();
      const y0 = e.clientY, h0 = ROW_H, rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
      let moved = false;
      const move = ev => { if (!moved && Math.abs(ev.clientY - y0) < 2) return; if (!moved) record('Row height'); moved = true; rowHeight((h0 + ev.clientY - y0) / rem, true); };
      const up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); };
      addEventListener('pointermove', move); addEventListener('pointerup', up);
    }, true);
    head.addEventListener('dblclick', e => { const h = e.target.closest('.gh'); if (!h) return; if (e.target.closest('.rz')) return fitCol(+h.dataset.c); if (SH() && SH().titled(T()) && LB()) return; renameCol(+h.dataset.c); });
    /* a titled sheet: a double-click on a column title opens or closes the title rows (Daniel, 5 Dec 2026: "the user opens the label and header menu by
       double clicking on it? how do they close it? double click again?"); Rename is on the right-click menu. Two presses on the same column's title
       close together are watched before anything else (a first press may redraw the titles, so the browser's own dblclick never comes); the second
       press does nothing else */
    let lastDown = { c: -1, at: 0 };
    root.addEventListener('pointerdown', e => {
      if (e.button !== 0 || !wrap || !wrap.isConnected) return;
      const h = e.target.closest && e.target.closest('.gh[data-c]'); if (!h || !head.contains(h) || e.target.closest('.rz')) { lastDown = { c: -1, at: 0 }; return; }
      const t = T(), c = +h.dataset.c, now = e.timeStamp;
      if (!(SH() && SH().titled(t) && LB() && LB().toggle)) return;
      if (lastDown.c === c && now - lastDown.at < 500) { e.preventDefault(); e.stopPropagation(); lastDown = { c: -1, at: 0 }; LB().toggle(c, t); render(true); return; }
      lastDown = { c, at: now };
    }, true);   /* a titled sheet: the title rows open and close (Daniel, 5 Dec 2026: "the user opens the label and header menu by double clicking on it? ... double click again?"); Rename is on the right-click menu */
    let draggingCols = false;
    head.addEventListener('pointerdown', e => {
      if (e.button === 0 && e.target.closest('.gcorner') && !e.target.closest('button')) {
        const t = T(); if (!t) return;
        selShown = true; box = null;
        sel.r = 0; sel.c = 0; sel.r2 = Math.max(0, t.rows - 1); sel.c2 = Math.max(0, t.cols.length - 1);
        render(); wrap.focus(); return;
      }
      const h = e.target.closest('.gh[data-c]');
      if (h && e.button === 0 && !e.target.closest('.rz') && LB() && LB().rowsOn(T())) { LB().pick(+h.dataset.c, e.ctrlKey || e.metaKey); return; }
      const z = e.target.closest('.rz');
      if (z && e.button === 0) {
        e.preventDefault();
        const c = +z.parentNode.dataset.c, x0 = e.clientX, w0 = colW(c), rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
        let moved = false;
        const move = ev => { if (!moved && Math.abs(ev.clientX - x0) < 2) return; if (!moved) record('Column width'); moved = true; setWidth(c, (w0 + ev.clientX - x0) / rem, true); };
        const up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); };
        addEventListener('pointermove', move); addEventListener('pointerup', up);
        return;
      }
      /* Excel-style column-header click, drag, Shift+click, and Ctrl+click (non-adjacent columns for quick graphing) */
      if (h && e.button === 0) {
        const t = T(), c = +h.dataset.c;
        if (!t || !Number.isInteger(c)) return;
        const maxR = Math.max(0, t.rows - 1);
        if (e.ctrlKey || e.metaKey) {
          if (selShown) {
            const { c0, c1 } = range();
            for (let j = c0; j <= c1; j++) extraCols.add(j);
            if (extraCols.has(c) && extraCols.size > 1) extraCols.delete(c); else extraCols.add(c);
            const firstCol = [...extraCols].sort((a, b) => a - b)[0];
            sel.r = 0; sel.r2 = maxR; sel.c = sel.c2 = firstCol;
          } else {
            extraCols.clear();
            sel.r = 0; sel.r2 = maxR; sel.c = sel.c2 = c;
          }
          selShown = true; box = null;
          render(); wrap.focus(); return;
        }
        clearExtraCols();
        selShown = true; box = null;
        if (e.shiftKey) { sel.r = 0; sel.r2 = maxR; sel.c2 = c; } else { sel.r = 0; sel.r2 = maxR; sel.c = sel.c2 = c; }
        draggingCols = true; render(); wrap.focus();
      }
    });
    addEventListener('pointermove', e => {
      if (!draggingCols) return;
      const hit = document.elementFromPoint(e.clientX, e.clientY);
      const colEl = hit && hit.closest && (hit.closest('.gh[data-c]') || hit.closest('.gc[data-c]'));
      if (colEl) { const c = +colEl.dataset.c; if (Number.isInteger(c) && c !== sel.c2) { sel.c2 = c; render(); } }
    });
    addEventListener('pointerup', () => { draggingCols = false; });
    addEventListener('pointercancel', () => { draggingCols = false; });
    const colMenu = (c, x, y) => app.menu(x, y, [
      ...(root.TallyIdentify && root.TallyIdentify.makeFigureFromSelection ? [[TT('Make figure from selected columns'), () => { const sc = selectedCols(); if (!sc.includes(c)) { clearExtraCols(); selShown = true; sel.r = 0; sel.r2 = Math.max(0, T().rows - 1); sel.c = sel.c2 = c; render(); } root.TallyIdentify.makeFigureFromSelection(); }], null] : []),
      [TT('Rename column'), () => renameCol(c)], [TT('Insert a column to the left'), () => insertCol(c)], [TT('Insert a column to the right'), () => insertCol(c + 1)], [TT('Delete this column'), () => deleteCol(c)]]
      .concat(SH() && SH().titled(T()) ? [[TT('Alignment'), () => alignPanel(c, x, y), ALIGN_ICON]] : [])   /* one item, a 3x3 panel (Daniel, 6 Dec 2026: "a single button with the panel of nine options ... a 3x3 panel, with a clear icon") */
      .concat(LB() && SH().titled(T()) ? [[TT('Label this column'), () => { LB().start(c); render(true); }]] : [])
      .concat(SH() && SH().titled(T()) ? [[SH().shows('unit') ? TT('Hide the units') : TT('Show the units'), () => { SH().setShow('unit', !SH().shows('unit')); render(true); }], [SH().shows('date') ? TT('Hide the dates') : TT('Show the dates'), () => { SH().setShow('date', !SH().shows('date')); render(true); }]] : []));
    body.addEventListener('contextmenu', e => {
      if (!SH()) return;
      const gn = e.target.closest && e.target.closest('.gn[data-r]');
      if (gn) {
        const t = T(), r = +gn.dataset.r;
        if (!t || !Number.isInteger(r) || r >= t.rows) return;
        e.preventDefault();
        selShown = true; box = null;
        const maxC = Math.max(0, t.cols.length - 1);
        const inRows = r >= Math.min(sel.r, sel.r2) && r <= Math.max(sel.r, sel.r2) && Math.min(sel.c, sel.c2) === 0 && Math.max(sel.c, sel.c2) >= lastDataCol(t);
        if (!inRows) { sel.r = sel.r2 = r; sel.c = 0; sel.c2 = maxC; }
        render();
        markMenu(r, 0, e.clientX, e.clientY, true);
        return;
      }
      const at = cellAt(e); if (!at) return; e.preventDefault();
      selShown = true;
      const inExtra = extraCells.size > 0 && extraCells.has(at[0] + ',' + at[1]);
      const inBox = extraCells.size === 0 && at[0] >= Math.min(sel.r, sel.r2) && at[0] <= Math.max(sel.r, sel.r2) && at[1] >= Math.min(sel.c, sel.c2) && at[1] <= Math.max(sel.c, sel.c2);
      if (!inExtra && !inBox) { clearExtraCells(); sel.r = sel.r2 = at[0]; sel.c = sel.c2 = at[1]; render(); }
      markMenu(at[0], at[1], e.clientX, e.clientY, false);
    });
    head.addEventListener('contextmenu', e => {
      const h = e.target.closest('.gh'); if (!h) return; e.preventDefault();
      colMenu(+h.dataset.c, e.clientX, e.clientY);
    });
    /* Tab moves along a row but leaves the table at its first and last column, and Escape then Tab always
       leaves it, so the keyboard is never trapped (WCAG 2.1.2; audit H2). */
    let leave = false;
    wrap.addEventListener('pointerdown', () => { leave = false; });
    wrap.addEventListener('keydown', e => {
      if (editor) return;
      const hd = e.target.closest && e.target.closest('.gh[data-c]');   /* a title in focus (label rows open): Enter or Space opens its column, with Ctrl selects it */
      if (hd && (e.key === 'Enter' || e.key === ' ') && LB() && LB().rowsOn(T())) { e.preventDefault(); const c = +hd.dataset.c; if (e.ctrlKey || e.metaKey) LB().pick(c, true); else LB().enter(c); return; }
      if (hd && (e.key === 'ArrowLeft' || e.key === 'ArrowRight') && LB() && LB().rowsOn(T())) { e.preventDefault(); const n = head.querySelector(`.gh[data-c="${+hd.dataset.c + (e.key === 'ArrowRight' ? 1 : -1)}"]`); if (n) n.focus(); return; }
      if (hd && e.key === 'Tab') return;   /* on from the titles to the boxes of the open column */
      if (e.target.closest && e.target.closest('.gcorner')) return;
      const mod = e.ctrlKey || e.metaKey, k = e.key, out = leave; leave = false;
      if (k === 'Escape') {
        if (sel.r !== sel.r2 || sel.c !== sel.c2 || selShown || extraCols.size || extraCells.size) { clearExtraCols(); clearExtraCells(); sel.r2 = sel.r; sel.c2 = sel.c; box = null; selShown = false; render(); }
        leave = true; info.textContent = 'Press Tab to leave the table, or Shift+Tab to go back.'; return;
      }
      if (k === 'Tab' && (out || (e.shiftKey ? sel.c === 0 : sel.c === T().cols.length - 1))) return;
      if (k === 'ContextMenu' || (k === 'F10' && e.shiftKey)) {   /* the column menu by keyboard (audit M2) */
        e.preventDefault(); const h = head.querySelector(`[data-c="${sel.c}"]`), b = h ? h.getBoundingClientRect() : wrap.getBoundingClientRect();
        return colMenu(sel.c, b.left, b.bottom);
      }
      const moves = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };
      const page = () => Math.max(1, Math.floor((wrap.clientHeight - head.offsetHeight) / ROW_H) - 1);
      if (moves[k] && mod) { e.preventDefault(); const t = T(); goTo(...jump(t, e.shiftKey ? sel.r2 : sel.r, e.shiftKey ? sel.c2 : sel.c, ...moves[k]), e.shiftKey); }
      else if (moves[k]) { e.preventDefault(); moveSel(...moves[k], e.shiftKey); }
      else if (k === 'Home' && mod) { e.preventDefault(); goTo(0, 0, e.shiftKey); }
      else if (k === 'End' && mod) { e.preventDefault(); goTo(...lastUsed(T()), e.shiftKey); }
      else if (k === 'PageDown' || k === 'PageUp') { e.preventDefault(); moveSel(k === 'PageDown' ? page() : -page(), 0, e.shiftKey); }
      else if ((k === 'Enter' || k === ' ') && !mod && app.pickKey && app.pickKey(sel.r, sel.c, e.shiftKey)) e.preventDefault();   /* the right panel's question asks for a column or a row: this key picks it (WCAG 2.1.1) */
      else if (k === 'Enter') { e.preventDefault(); startEdit(); }
      else if (k === 'Tab') { e.preventDefault(); moveSel(0, e.shiftKey ? -1 : 1, false); }
      else if (k === 'Delete' || k === 'Backspace') { e.preventDefault(); clearSel(); }
      else if (k === 'F2') { e.preventDefault(); startEdit(); }
      else if (mod && k.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); }
      else if (mod && k.toLowerCase() === 'y') { e.preventDefault(); redo(); }
      else if (mod && k.toLowerCase() === 'a') { e.preventDefault(); const u = used(); sel.r = 0; sel.c = 0; sel.r2 = u.r; sel.c2 = u.c; render(); }
      else if (mod && !e.altKey && ['b', 'i', 'u'].includes(k.toLowerCase()) && SH()) { e.preventDefault(); fmtRange({ b: 'bold', i: 'italic', u: 'underline' }[k.toLowerCase()]); }
      else if (k.length === 1 && !mod && !e.altKey) { e.preventDefault(); startEdit(k); }
    });
    const keepClip = () => { const t = T(), { r0, r1, c0, c1 } = range(), f = []; for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) { const v = t.meta && t.meta.fmt && t.meta.fmt[r + ',' + c]; if (v) f.push([r - r0, c - c0, v]); } clip = { text: copyText(), fmt: f }; };
    wrap.addEventListener('copy', e => { if (editor) return; e.preventDefault(); keepClip(); e.clipboardData.setData('text/plain', clip.text); app.say('Copied.'); });
    wrap.addEventListener('cut', e => { if (editor) return; e.preventDefault(); keepClip(); e.clipboardData.setData('text/plain', clip.text); clearSel(); });
    wrap.addEventListener('paste', e => {
      if (editor) return; e.preventDefault();
      const text = e.clipboardData.getData('text/plain'), same = clip && clip.text === text ? clip : null, { r0, c0 } = range();
      paste(text);
      if (same && same.fmt.length && T().meta) { const m = T().meta, f = m.fmt || (m.fmt = {}); for (const [dr, dc, v] of same.fmt) f[(r0 + dr) + ',' + (c0 + dc)] = Object.assign({}, v); render(true); app.changed(); }   /* pasted in Tally: the formatting comes too */
    });
    addEventListener('resize', () => render());
  }
  /* A titled sheet fills the space it is given, as a spreadsheet does (manager, 26 Nov 2026; Daniel 24 Nov: more of
     the spreadsheet must show): empty, unnamed columns and rows are added until the sheet is as wide and as tall as
     its place on the page. They are no data: not an undo step, not a change, and the panel does not count them. */
  function fill() {
    const t = T(), X = SH(); if (!t || !wrap || !X || !X.titled(t) || !wrap.clientWidth) return;
    sizes();
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16, w = Math.round(72 * rem / 15);   /* the one column width (sizes, TL_W) */
    let cols = t.cols.length, x = colX(cols);
    while (x + w <= wrap.clientWidth && cols < 60) { x += w; cols++; }
    const rows = Math.max(t.rows, Math.min(300, Math.floor((wrap.clientHeight - (head.offsetHeight || ROW_H * 3)) / ROW_H) - 1));
    if (cols > t.cols.length || rows > t.rows) { ensure(rows, cols); render(true); }
  }
  /* the cells the panel is asking about, shown with the sheet's own one border */
  function select(r0, c0, r1, c1) { sel.r = r0; sel.c = c0; sel.r2 = r1; sel.c2 = c1; clampSel(); render(); }
  function reset() { if (root.TallyLabels) root.TallyLabels.reset(); history.undo = []; history.redo = []; sel.r = sel.c = sel.r2 = sel.c2 = 0; if (wrap) { wrap.scrollTop = 0; wrap.scrollLeft = 0; } render(true); }
  const focus = () => { if (wrap) wrap.focus(); };

  root.Grid = { goTo, showOpen, showCell, mount, render, fill, select, reset, undo, redo, paste, focus, record, addRows, addCol: () => insertCol(T().cols.length), useRow1, insertCol, deleteCol, insertRows, deleteRows, fmtRange, setCellColor, sortByCol, alignRange, currentAlign, selectedRange: () => Object.assign({ active: selShown }, range()), selectedCols, jump, lastUsed, setWidth, fitWidth, fit: c => fitCol(c, true), selStats,
    /* tests only (tests/grid.test.mjs): run the table operations without a page */
    _bind: a => { app = a; } };
})(typeof globalThis !== 'undefined' ? globalThis : this);
