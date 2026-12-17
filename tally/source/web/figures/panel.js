/* Tally figures, a panel: several figures on one page (Oscail Office; editor part 2, 19 November 2026).
   F.panel(layout, items) -> { ok, svg, w, h, items, style } or { ok: false, reason }.
   layout: plain JSON, every part optional (see DEFAULTS): the page in mm (A4 upright unless said), its margins, a
   grid of squares inside the margins, one style for every figure, and the panel letters.
   items: [{ description, data, cell: { col, row, cols, rows } }]: a figure description and its data exactly as
   F.make takes them, and the grid squares the figure may use.
   Rules (specification 4.5):
   - TF-P-1: a figure is never scaled. It is drawn by F.make at its own size in mm and set on the page as it is, its
     top left corner at the top left of its squares (under its letter). When it is larger than its squares the
     result says so (`fits` false, `overW` and `overH` in mm) and the caller offers to resize the figure itself
     (F.panel.fitted gives the size to ask for). Nothing is clipped;
   - one style: layout.style (text sizes, point size, see-through points, line weights, the key) is laid over every
     description before it is drawn, so the figures match; a figure's own colours and marked points stay;
   - TF-P-5: letters a, b, c in reading order (rows from the top, then left to right), 8 pt bold lowercase unless
     the layout says otherwise (Nature's style; journal-figure-rules.md, "Panel letters").
   The page's grid, margins and fold guides are a screen's business and are not drawn here.
   Part 2b (19 November 2026):
   - an item may be a compact grid instead of one figure: { grid: { layout, items, style }, cell } (compact-grid.js).
     The grid is drawn to fill its squares: there, and only there, the page sets the size of the small graphs;
   - an item may carry `shift` { x, y } in mm: the figure (and its letter) stands that far from the top left of its
     squares. The tools below work these out; they move figures and never resize them. A shifted figure "fits"
     when it is inside the page's margins;
   - layout.titleOnce (TF-P-8): in a row of squares whose figures have the same y title, only the first shows it.
     This hides the repeats on the page only; the figures are not changed;
   - F.panel.tidy(layout, items, { axes, gap, only }) (TF-P-3, TF-P-4): `axes` lines up the x-axis lines of each
     row and the y-axis lines of each column, whatever the width of the axis numbers; `gap` (mm) sets equal gaps
     between neighbours in each row and column. Rows and columns are found from where the figures are;
   - F.panel.quick(layout, items, kind, gap) (TF-P-6): squares and shifts for a quick layout ('1x2', '1x3', '2x2',
     '2x3', '1+2'), lined up by axes and spaced evenly, and by how many mm it is too wide for the page, if it is.
   Load after figure.js. MIT License, Copyright (c) 2026 Daniel Brady. */
(function (root) {
  'use strict';
  const F = root.TallyFigures = root.TallyFigures || {};
  const MAX_ITEMS = 8, MAX_SHIFT = 250;                                   // concept, row 1: up to 8 figures on a panel
  const DEFAULTS = {
    page: { w: 210, h: 297 },                            // mm: A4 upright
    margins: { top: 13.5, right: 15, bottom: 13.5, left: 15 },   // mm
    grid: { square: 10 },                                // mm: 18 by 27 squares inside these margins
    style: { text: { tick: 12, group: 16, title: 16, p: 10 }, point: 1.7, alpha: 1, line: 0.75, key: false },   // solid points, as the agreed 19 Nov style (figure-style-compare fig2); the single figure's own defaults (figure.js; the editor's "Paper"). text: pt for axis numbers, group names, axis titles and P values, or one number for all four; point: mm; alpha 0.2 to 1; line: pt; key: the line under each figure that explains its marks
    letters: { on: true, start: 'a', size: 8, bold: true, brackets: false },
    titleOnce: { on: false },
  };
  const bad = (reason, at) => (at === undefined ? { ok: false, reason } : { ok: false, reason, at });
  const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);
  const fin = v => typeof v === 'number' && Number.isFinite(v);
  const int = v => Number.isInteger(v);
  const mm = v => F.units.mmToPt(v);
  const r2 = v => Math.round(v * 100) / 100;

  function merged(l) {
    const out = {};
    for (const k of Object.keys(DEFAULTS)) out[k] = Object.assign({}, DEFAULTS[k], isObj(l[k]) ? l[k] : null);
    const t = out.style.text;   // one number: every text that size
    out.style.text = fin(t) ? { tick: t, group: t, title: t, p: t } : Object.assign({}, DEFAULTS.style.text, isObj(t) ? t : null);
    return out;
  }
  /* The grid inside the margins: whole squares only. */
  function gridOf(L) {
    const sq = L.grid.square, w = L.page.w - L.margins.left - L.margins.right, h = L.page.h - L.margins.top - L.margins.bottom;
    return { square: sq, cols: Math.floor(w / sq + 1e-9), rows: Math.floor(h / sq + 1e-9), x: L.margins.left, y: L.margins.top };
  }
  function check(L) {
    const p = L.page, m = L.margins, s = L.style, t = L.letters;
    if (!fin(p.w) || !fin(p.h) || p.w < 50 || p.w > 500 || p.h < 50 || p.h > 500) return 'bad-page';
    for (const k of ['top', 'right', 'bottom', 'left']) if (!fin(m[k]) || m[k] < 0 || m[k] > 100) return 'bad-margins';
    if (!fin(L.grid.square) || L.grid.square < 2 || L.grid.square > 100) return 'bad-grid';
    const g = gridOf(L);
    if (g.cols < 1 || g.rows < 1) return 'bad-margins';
    if (['tick', 'group', 'title', 'p'].some(k => !fin(s.text[k]) || s.text[k] < 5 || s.text[k] > 72) || !fin(s.point) || s.point < 0.4 || s.point > 8 || !fin(s.alpha) || s.alpha < 0.2 || s.alpha > 1 || !fin(s.line) || s.line < 0.25 || s.line > 4) return 'bad-style';
    if (typeof t.start !== 'string' || !/^[A-Za-z]$/.test(t.start) || !fin(t.size) || t.size < 5 || t.size > 72) return 'bad-letters';   // to 72 pt: Daniel's 20 Nov rule (no small text cap)
    return null;
  }
  /* The room above a figure for its letter (mm); nothing when the letters are off. */
  const letterRoom = L => (L.letters.on === false ? 0 : Math.ceil((F.text.capHeight(L.letters.size) / mm(1) + 1.6) * 2) / 2);   // to the next half millimetre: 4 mm for an 8 pt letter
  /* A cell in mm on the page: where its squares are, and the room a figure has in it (under the letter). */
  function cellBox(L, cell) {
    const g = gridOf(L), top = letterRoom(L);
    const x = g.x + cell.col * g.square, y = g.y + cell.row * g.square, w = cell.cols * g.square, h = cell.rows * g.square;
    return { x, y, w, h, figX: x, figY: y + top, figW: w, figH: r2(h - top) };
  }
  /* One style over a description: the same text size everywhere, the same points and line weights. */
  function styled(description, s) {
    const d = Object.assign({}, description);
    d.text = fin(s.text) ? { tick: s.text, group: s.text, title: s.text, p: s.text } : { tick: s.text.tick, group: s.text.group, title: s.text.title, p: s.text.p };
    d.points = Object.assign({}, isObj(d.points) ? d.points : null, { size: s.point, alpha: s.alpha });
    d.lines = { axis: s.line, data: Math.round(s.line * 4 / 3 * 100) / 100 };   // data lines a third heavier than the axes, as in a single figure (1 to 0.75)
    d.key = Object.assign({}, isObj(d.key) ? d.key : null, { show: s.key === true && !(isObj(d.key) && d.key.show === false) });
    // the y title as the page says: s.titleFit 'wrap' wraps long titles (the page sets one title size for all); otherwise as drawn before
    d.titles = Object.assign({}, isObj(d.titles) ? d.titles : null, { fit: s.titleFit === 'wrap' ? 'wrap' : false });
    return d;
  }
  const letterAt = (start, i) => { const base = start >= 'a' ? 97 : 65; return String.fromCharCode(base + ((start.charCodeAt(0) - base + i) % 26)); };
  const rootInner = svg => svg.slice(svg.indexOf('>') + 1, svg.lastIndexOf('</svg>'));
  const fontOf = svg => { const m = /^<svg[^>]* font-family="([^"]*)"/.exec(svg); return m ? m[1] : null; };

  function panel(layoutIn, itemsIn) {
    if (!isObj(layoutIn) || !Array.isArray(itemsIn)) return bad('bad-input');
    if (itemsIn.length > MAX_ITEMS) return bad('too-many');
    if (typeof F.make !== 'function') return bad('no-figures');
    const L = merged(layoutIn), why = check(L);
    if (why) return bad(why);
    const g = gridOf(L), S = F.svg;
    // every item: a description, data, and whole squares inside the grid that no other item uses
    const used = new Set();
    for (let i = 0; i < itemsIn.length; i++) {
      const it = itemsIn[i], c = isObj(it) ? it.cell : null;
      if (!isObj(it) || !isObj(c) || !(isObj(it.grid) ? Array.isArray(it.grid.items) && typeof F.grid === 'function' : it.equation !== undefined ? typeof F.equation === 'function' : isObj(it.description) && isObj(it.data))) return bad('bad-input', i);
      if (it.shift !== undefined && it.shift !== null && !(isObj(it.shift) && fin(it.shift.x) && fin(it.shift.y) && Math.abs(it.shift.x) <= MAX_SHIFT && Math.abs(it.shift.y) <= MAX_SHIFT)) return bad('bad-shift', i);
      if (![c.col, c.row, c.cols, c.rows].every(int) || c.col < 0 || c.row < 0 || c.cols < 1 || c.rows < 1 || c.col + c.cols > g.cols || c.row + c.rows > g.rows) return bad('bad-cell', i);
      for (let x = c.col; x < c.col + c.cols; x++) for (let y = c.row; y < c.row + c.rows; y++) { const k = x + ':' + y; if (used.has(k)) return bad('cells-overlap', i); used.add(k); }
    }
    // letters in reading order: rows from the top, then left to right
    const order = itemsIn.map((it, i) => i).sort((a, b) => itemsIn[a].cell.row - itemsIn[b].cell.row || itemsIn[a].cell.col - itemsIn[b].cell.col);
    const rank = []; order.forEach((i, k) => { rank[i] = k; });
    // TF-P-8: in a row of squares, a y title the figure before already shows is not repeated
    const hideTitle = new Set();
    if (L.titleOnce.on === true) {
      const seen = {};
      for (const i of order) { const it = itemsIn[i]; if (it.grid || it.equation !== undefined) continue; const t = titleOf(it), k = it.cell.row + ':' + it.cell.rows; if (t && seen[k] === t) hideTitle.add(i); else seen[k] = t; }
    }
    /* one look for the points of every panel (Daniel, 5 Dec 2026: "the 2 different graphs have different colored dots ... just have them the same"):
       a panel whose points overlap heavily draws them see-through (points.js); every other panel then takes the same see-through, so a group has
       one colour across the figure */
    let L2 = L;
    const plain = itemsIn.filter(it => !it.grid && it.equation === undefined);
    if (plain.length > 1) {
      const alphaOf = svg => { const at = svg.indexOf('data-el="points"'); if (at < 0) return 1; const end = svg.indexOf('</g>', at), part = svg.slice(at, end < 0 ? undefined : end); let a = 1; part.replace(/fill-opacity="([\d.]+)"/g, (m, v) => { a = Math.min(a, +v); return m; }); return a; };
      const each = plain.map(it => { const r = F.make(styled(it.description, L.style), it.data); return r && r.ok ? alphaOf(r.svg) : 1; });
      const least = Math.max(0.2, Math.min(...each));
      if (least < 1 && each.some(a => Math.abs(a - least) > 1e-9) && !(L.style.alpha < least)) L2 = Object.assign({}, L, { style: Object.assign({}, L.style, { alpha: least }) });
    }
    let body = '';
    const out = [];
    for (let i = 0; i < itemsIn.length; i++) {
      const it = itemsIn[i], box = cellBox(L, it.cell), letter = L.letters.on === false ? null : letterAt(L.letters.start, rank[i]);
      const sh = it.shift ? { x: it.shift.x, y: it.shift.y } : null, sx = sh ? sh.x : 0, sy = sh ? sh.y : 0;
      let r;
      if (it.grid) r = F.grid(Object.assign({}, isObj(it.grid.layout) ? it.grid.layout : null, { w: box.figW, h: box.figH }), it.grid.items, it.grid.style);
      else if (it.equation !== undefined) r = F.equation(it.equation, { size: fin(L.style.text) ? L.style.text : L.style.text.title, colour: isObj(it.style) ? it.style.colour : undefined });   // a formula (equation.js): the page's text size
      else { const d = styled(it.description, L2.style); if (hideTitle.has(i)) d.titles = Object.assign({}, isObj(d.titles) ? d.titles : null, { y: '' }); r = F.make(d, it.data); }
      const info = { ok: r.ok, reason: r.ok ? null : r.reason, letter, cell: { x: box.x, y: box.y, w: box.w, h: box.h }, room: { w: box.figW, h: box.figH }, x: r2(box.figX + sx), y: r2(box.figY + sy), w: null, h: null, fits: false, overW: 0, overH: 0,
        grid: !!it.grid, shift: sh, plot: null, titleHidden: hideTitle.has(i) };
      if (letter !== null) {
        const words = L.letters.brackets ? '(' + letter + ')' : letter;
        body += `<g${S.attrs({ 'data-el': 'letter', 'data-item': i })}>${S.text(mm(box.x + sx + 0.4), mm(box.y + sy) + F.text.capHeight(L.letters.size) + mm(0.4), words, { size: L.letters.size, bold: L.letters.bold !== false })}</g>`;
      }
      if (r.ok) {
        info.w = r.w; info.h = r.h;
        if (sh) { info.overW = Math.max(0, r2(info.x + r.w - (L.page.w - L.margins.right)), r2(L.margins.left - info.x)); info.overH = Math.max(0, r2(info.y + r.h - (L.page.h - L.margins.bottom))); }   // moved by a tool: it must stay inside the margins
        else { info.overW = Math.max(0, r2(r.w - box.figW)); info.overH = Math.max(0, r2(r.h - box.figH)); }
        info.fits = info.overW <= 0.01 && info.overH <= 0.01;
        if (it.grid) info.gridResult = { rows: r.rows, cols: r.cols, cells: r.cells, titles: r.titles, plot: r.plot, text: r.text };
        else if (r.plot) info.plot = { x: r.plot.x / mm(1), y: r.plot.y / mm(1), w: r.plot.w / mm(1), h: r.plot.h / mm(1) };   // mm inside the figure: where its axis lines are
        info.points = r.points; info.numbers = r.numbers; info.pairs = r.pairs;
        const font = fontOf(r.svg);
        body += `<g${S.attrs({ 'data-el': 'figure', 'data-item': i, transform: `translate(${S.num(mm(box.figX + sx))} ${S.num(mm(box.figY + sy))})`, 'font-family': font })}>${rootInner(r.svg)}</g>`;
      }
      out.push(info);
    }
    const svg = S.doc(L.page.w, L.page.h, body, { title: typeof layoutIn.name === 'string' ? layoutIn.name.slice(0, 200) : '', desc: '', font: F.make.preset && F.make.preset.font && (typeof F.make.preset.font === 'string' ? F.make.preset.font : F.make.preset.font.family), background: '#ffffff' });
    return { ok: true, svg, w: L.page.w, h: L.page.h, items: out, grid: g, style: Object.assign({}, L.style, { text: Object.assign({}, L.style.text) }), margins: Object.assign({}, L.margins) };
  }

  const titleOf = it => (isObj(it.description.titles) && typeof it.description.titles.y === 'string' ? it.description.titles.y : typeof it.data.yTitle === 'string' ? it.data.yTitle : '').trim();

  /* Rows or columns from where the figures are: two figures belong together when the middle of each lies inside
     the other's extent. spans: [{ i, a, b }] (mm). Returns lists of item numbers, in order of position. */
  function bands(spans) {
    const parent = spans.map((s, k) => k), find = k => (parent[k] === k ? k : (parent[k] = find(parent[k])));
    for (let p = 0; p < spans.length; p++) for (let q = p + 1; q < spans.length; q++) {
      const A = spans[p], B = spans[q], ma = (A.a + A.b) / 2, mb = (B.a + B.b) / 2;
      if (ma > B.a && ma < B.b && mb > A.a && mb < A.b) parent[find(p)] = find(q);
    }
    const sets = {};
    spans.forEach((s, k) => { (sets[find(k)] = sets[find(k)] || []).push(s); });
    return Object.values(sets).sort((p, q) => Math.min(...p.map(s => s.a)) - Math.min(...q.map(s => s.a))).map(set => set.map(s => s.i));
  }

  /* TF-P-3 and TF-P-4: where each figure goes so that the axes line up and the gaps are equal. Figures move; none
     is resized. Returns { ok, shifts: [{ x, y }] (mm from each item's squares), rows, cols, differ: [{ items,
     heights }] (rows whose plot heights differ, mm), overW, overH (mm beyond the margins) }. */
  function tidy(layoutIn, itemsIn, optsIn) {
    const o = isObj(optsIn) ? optsIn : {}, r = panel(layoutIn, itemsIn);
    if (!r.ok) return r;
    if (o.gap !== undefined && o.gap !== null && !(fin(o.gap) && o.gap >= 0 && o.gap <= 50)) return bad('bad-gap');
    const L = merged(layoutIn), top = letterRoom(L), gap = fin(o.gap) ? o.gap : null, axes = o.axes === true;
    const use = r.items.map((it, i) => it.ok && (!Array.isArray(o.only) || o.only.includes(i)));
    const idx = r.items.map((it, i) => i).filter(i => use[i]);
    // each figure's box in mm (with the room for its letter), and where its axis lines are inside that box
    const box = r.items.map(it => (it.ok ? { x: it.x, y: it.y - top, w: it.w, h: it.h + top, ax: axes && it.plot ? it.plot.x : 0, ay: axes && it.plot ? top + it.plot.y + it.plot.h : axes ? it.h + top : 0 } : null));
    const cols = Array.isArray(o.cols) ? o.cols : bands(idx.map(i => ({ i, a: box[i].x, b: box[i].x + box[i].w })));
    const rows = Array.isArray(o.rows) ? o.rows : bands(idx.map(i => ({ i, a: box[i].y, b: box[i].y + box[i].h })));
    const place = (sets, at, size, lead, start) => {
      let next = null;
      const out = {};
      sets.forEach((set, k) => {
        const before = Math.max(...set.map(i => lead(box[i]))), after = Math.max(...set.map(i => size(box[i]) - lead(box[i])));
        const from = gap === null || next === null ? (gap !== null && fin(start) && k === 0 ? start : Math.min(...set.map(i => at(box[i])))) : next;
        for (const i of set) out[i] = from + before - lead(box[i]);
        next = from + before + after + (gap === null ? 0 : gap);
      });
      return out;
    };
    const X = place(cols, b => b.x, b => b.w, b => b.ax, o.startX), Y = place(rows, b => b.y, b => b.h, b => b.ay, o.startY);
    const g = gridOf(L);
    const shifts = itemsIn.map((it, i) => {
      if (!use[i]) return it.shift ? { x: it.shift.x, y: it.shift.y } : { x: 0, y: 0 };
      return { x: r2((X[i] !== undefined ? X[i] : box[i].x) - (g.x + it.cell.col * g.square)), y: r2((Y[i] !== undefined ? Y[i] : box[i].y) - (g.y + it.cell.row * g.square)) };
    });
    const differ = [];
    for (const set of rows) { const hs = set.filter(i => r.items[i].plot).map(i => Math.round(r.items[i].plot.h * 10) / 10); if (hs.length > 1 && Math.max(...hs) - Math.min(...hs) > 0.05) differ.push({ items: set.filter(i => r.items[i].plot), heights: hs }); }
    let overW = 0, overH = 0;
    for (const i of idx) { const x = g.x + itemsIn[i].cell.col * g.square + shifts[i].x, y = g.y + itemsIn[i].cell.row * g.square + shifts[i].y; overW = Math.max(overW, x + box[i].w - (L.page.w - L.margins.right)); overH = Math.max(overH, y + box[i].h - (L.page.h - L.margins.bottom)); }
    return { ok: true, shifts, rows, cols, differ, overW: Math.max(0, r2(overW)), overH: Math.max(0, r2(overH)) };
  }

  /* TF-P-6: a quick layout. The figures, in the order given, go into rows and columns ('1+2': the first at the
     left, the next two above each other at its right), lined up by axes with `gap` mm between them (4 unless
     said), none resized. Returns { ok, cells, shifts, overW, overH, fitW } or { ok: false, reason }: fitW is the
     width in mm each figure could have for the layout to fit the page. */
  const QUICK = { '1x2': [1, 2], '1x3': [1, 3], '2x2': [2, 2], '2x3': [2, 3], '1+2': [2, 2] };
  function quick(layoutIn, itemsIn, kind, gapIn) {
    if (!QUICK[kind] || !Array.isArray(itemsIn)) return bad('bad-input');
    const gap = fin(gapIn) ? gapIn : 4, n = itemsIn.length, [R, C] = QUICK[kind];
    if (n < 2 || n > (kind === '1+2' ? 3 : R * C)) return bad('wrong-count');
    const L = merged(isObj(layoutIn) ? layoutIn : {}), why = check(L);
    if (why) return bad(why);
    const g = gridOf(L), top = letterRoom(L);
    // each figure's own size: drawn alone in the whole grid (a compact grid keeps the size of its squares)
    const sizes = [];
    for (let i = 0; i < n; i++) {
      const it = itemsIn[i];
      if (!isObj(it)) return bad('bad-input', i);
      if (it.grid) { if (!isObj(it.cell)) return bad('bad-input', i); sizes.push({ w: it.cell.cols * g.square, h: it.cell.rows * g.square }); continue; }
      const one = panel(Object.assign({}, layoutIn, { titleOnce: { on: false } }), [Object.assign({}, it, { cell: { col: 0, row: 0, cols: g.cols, rows: g.rows }, shift: null })]);
      if (!one.ok) return bad(one.reason, i);
      if (!one.items[0].ok) return bad(one.items[0].reason, i);
      sizes.push({ w: one.items[0].w, h: one.items[0].h + top });
    }
    const cols = [], rows = [];
    for (let i = 0; i < n; i++) { const c = kind === '1+2' ? (i ? 1 : 0) : i % C, r = kind === '1+2' ? (i === 2 ? 1 : 0) : Math.floor(i / C); (cols[c] = cols[c] || []).push(i); if (!(kind === '1+2' && i === 0)) (rows[r] = rows[r] || []).push(i); }
    const sq = v => Math.max(2, Math.ceil((v + gap) / g.square - 1e-9));
    const colW = cols.map(set => sq(Math.max(...set.map(i => sizes[i].w)) + 6)), rowH = rows.filter(Boolean).map(set => sq(Math.max(...set.map(i => sizes[i].h)) + 4));   // squares; a little more than the widest, for the lining up
    const cells = [];
    for (let i = 0; i < n; i++) {
      const c = cols.findIndex(set => set.includes(i)), r = rows.findIndex(set => set && set.includes(i));
      const cell = { col: colW.slice(0, c).reduce((a, v) => a + v, 0), row: r < 0 ? 0 : rowH.slice(0, r).reduce((a, v) => a + v, 0), cols: colW[c], rows: r < 0 ? Math.max(sq(sizes[i].h), rowH.reduce((a, v) => a + v, 0)) : rowH[r] };
      cell.cols = Math.max(1, Math.min(cell.cols, g.cols - cell.col)); cell.rows = Math.max(1, Math.min(cell.rows, g.rows - cell.row));
      if (cell.col >= g.cols || cell.row >= g.rows) return bad('does-not-fit');
      cells.push(cell);
    }
    const placed = itemsIn.map((it, i) => Object.assign({}, it, { cell: cells[i], shift: null }));
    const t = tidy(layoutIn, placed, { axes: true, gap, cols, rows: rows.filter(Boolean), startX: g.x, startY: g.y });   // '1+2': the large figure keeps the top of its squares
    if (!t.ok) return t;
    const inner = L.page.w - L.margins.left - L.margins.right;
    return { ok: true, cells, shifts: t.shifts, overW: t.overW, overH: t.overH, differ: t.differ, fitW: Math.floor((inner - (cols.length - 1) * gap) / cols.length) };
  }

  /* The size (mm) to give a figure so that it fills, and fits, these squares: an edit of the figure, never a scale. */
  function fitted(layoutIn, cell) {
    const L = merged(isObj(layoutIn) ? layoutIn : {});
    if (check(L) || !isObj(cell)) return null;
    const b = cellBox(L, cell);
    return { w: b.figW, h: b.figH };
  }

  F.panel = panel;
  F.panel.DEFAULTS = DEFAULTS;
  F.panel.MAX_ITEMS = MAX_ITEMS;
  F.panel.grid = layoutIn => { const L = merged(isObj(layoutIn) ? layoutIn : {}); return check(L) ? null : gridOf(L); };
  F.panel.fitted = fitted;
  F.panel.styled = styled;
  F.panel.tidy = tidy;
  F.panel.quick = quick;
  F.panel.QUICK = Object.keys(QUICK);
})(typeof globalThis !== 'undefined' ? globalThis : this);
