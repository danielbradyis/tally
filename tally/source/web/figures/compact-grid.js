/* Tally figures, a compact grid: many small graphs drawn together with shared axes (Oscail Office; editor part 2b,
   19 November 2026). Daniel: "9 graphs that are very small and simple, and that have the same maybe x-axis or
   y-axis on the columns and rows. So they can be very compact and have little clutter".
   F.grid(layout, items, style) -> { ok, svg, w, h, rows, cols, plot, cells, titles, floor } or { ok: false, reason }.
   layout: { rows, cols (1 to 4 each), w, h (mm: the size of the whole grid), gap (mm between neighbouring graphs,
     2 to 3, 2.5 unless said), shareY: 'row' (one y range for each row), 'all' (one for every graph) or 'none'
     (each graph keeps its own range and its own numbers), name }.
   items: [{ description, data, row, col, heading }]: a description and its data exactly as F.make takes them, the
     place in the grid (from 0), and, when wanted, a short heading above the graph.
   style: { text (pt, one size for all text, 6 to 12, 8 unless said), point (mm, 1.4 unless said), alpha, line (pt) }.
   Rules:
   - in this mode only, the grid sets each graph's size (Daniel's exception to "a graph is never shrunk"): every
     plot area gets the same width and height, worked out from the grid's size. Each graph is still drawn by
     F.make at that size with the text size asked for; nothing is scaled, so the text is the size it says;
   - text is never below 6 pt (FLOOR): a smaller size is refused ('text-too-small'). Journals' own lowest size is
     5 pt (journal-figure-rules.md), so 6 pt leaves a margin;
   - shared y: the range is the lowest start and the highest end of the graphs that share it, so every value is
     inside it. The y numbers stand only at the first graph of each row;
   - shared x: where every graph in a column has the same group names, the names stand only under the lowest one;
   - shared titles once: a y title that every graph of a row has is written once beside that row (once for the
     whole grid when every row has it); a graph whose title differs from its row's carries it as a heading. An x
     title that all graphs have is written once under the grid;
   - no P value brackets and no key: a grid is for an overview, and they would be the clutter it avoids.
   For graphs with groups along the x axis (dots, box, violin, bardots, bar, pairs, diff). Load after figure.js.
   MIT License, Copyright (c) 2026 Daniel Brady. */
(function (root) {
  'use strict';
  const F = root.TallyFigures = root.TallyFigures || {};
  const FLOOR = 6, MAX_SIDE = 4;
  const KINDS = ['dots', 'box', 'violin', 'bardots', 'bar', 'pairs', 'diff'];
  const DEFAULTS = { gap: 2.5, shareY: 'row', style: { text: 8, point: 1.4, alpha: 0.8, line: 0.5 } };   // 22 Nov (Daniel, picture 308/309): numbers readable and dots visible when printed small
  const bad = (reason, at) => (at === undefined ? { ok: false, reason } : { ok: false, reason, at });
  const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);
  const fin = v => typeof v === 'number' && Number.isFinite(v);
  const mm = v => F.units.mmToPt(v), toMm = pt => pt / F.units.mmToPt(1);
  const r2 = v => Math.round(v * 100) / 100;
  const tidy = v => Number(v.toPrecision(12));
  const inner = svg => { const a = svg.indexOf('/>', svg.indexOf('</desc>')) + 2; return svg.slice(a, svg.lastIndexOf('</svg>')); };   // without the root and its white ground
  const without = (body, el) => body.replace(new RegExp('<g data-el="' + el + '"[^>]*>.*?</g>', 's'), '');
  const yTitleOf = it => (isObj(it.description.titles) && typeof it.description.titles.y === 'string' ? it.description.titles.y : typeof it.data.yTitle === 'string' ? it.data.yTitle : '').trim().slice(0, 200);
  const xTitleOf = it => (isObj(it.description.titles) && typeof it.description.titles.x === 'string' ? it.description.titles.x : '').trim().slice(0, 200);
  const same = list => (list.length && list.every(v => v === list[0]) ? list[0] : null);

  /* Words broken into lines that fit `width` pt. */
  function lines(words, size, width, bold) {
    const out = []; let cur = '';
    for (const w of String(words).split(/\s+/).filter(Boolean)) {
      const next = cur ? cur + ' ' + w : w;
      if (cur && F.text.width(next, size, bold) * 1.03 > width) { out.push(cur); cur = w; } else cur = next;
    }
    if (cur) out.push(cur);
    return out;
  }

  function grid(layoutIn, itemsIn, styleIn) {
    if (!isObj(layoutIn) || !Array.isArray(itemsIn)) return bad('bad-input');
    if (typeof F.make !== 'function') return bad('no-figures');
    const L = Object.assign({ gap: DEFAULTS.gap, shareY: DEFAULTS.shareY }, layoutIn), st = Object.assign({}, DEFAULTS.style, isObj(styleIn) ? styleIn : null);
    const int = Number.isInteger, rows = L.rows, cols = L.cols;
    if (!int(rows) || !int(cols) || rows < 1 || cols < 1 || rows > MAX_SIDE || cols > MAX_SIDE) return bad('bad-grid');
    if (!fin(L.w) || !fin(L.h) || L.w < 20 || L.w > 500 || L.h < 20 || L.h > 500) return bad('bad-size');
    if (!fin(L.gap) || L.gap < 2 || L.gap > 3) return bad('bad-gap');
    if (!['row', 'all', 'none'].includes(L.shareY)) return bad('bad-share');
    if (!fin(st.text)) return bad('bad-style');
    if (st.text < FLOOR) return bad('text-too-small');
    if (st.text > 12 || !fin(st.point) || st.point < 0.4 || st.point > 4 || !fin(st.alpha) || st.alpha < 0.2 || st.alpha > 1 || !fin(st.line) || st.line < 0.25 || st.line > 2) return bad('bad-style');
    if (!itemsIn.length) return bad('no-data');
    const at = [];   // at[row][col]: the item's index
    for (let r = 0; r < rows; r++) at.push(new Array(cols).fill(-1));
    for (let i = 0; i < itemsIn.length; i++) {
      const it = itemsIn[i];
      if (!isObj(it) || !isObj(it.description) || !isObj(it.data)) return bad('bad-input', i);
      if (!KINDS.includes(it.description.graph === undefined ? 'dots' : it.description.graph)) return bad('not-for-grid', i);
      if (!int(it.row) || !int(it.col) || it.row < 0 || it.col < 0 || it.row >= rows || it.col >= cols) return bad('bad-cell', i);
      if (at[it.row][it.col] >= 0) return bad('cells-overlap', i);
      at[it.row][it.col] = i;
    }
    const T = st.text, cap = F.text.capHeight(T), S = F.svg;
    /* One graph's description: the grid's text size, points and lines; no title (the grid writes it), no key, no P values. */
    const describe = (it, w, h, axis) => {
      const d = Object.assign({}, it.description, { size: { w, h, groupWidth: 9 }, text: { tick: T, group: T, title: T, p: T }, titles: { y: '', x: null }, key: { show: false }, comparisons: 'none', nudges: null });
      d.points = Object.assign({}, isObj(d.points) ? d.points : null, { size: st.point, alpha: st.alpha, outlineWidth: 0.25 });
      d.lines = { axis: st.line, data: Math.round(st.line * 4 / 3 * 100) / 100 };
      d.yAxis = axis ? Object.assign({}, isObj(d.yAxis) ? d.yAxis : null, { from: axis.from, to: axis.to, step: axis.step }) : (L.shareY === 'none' ? d.yAxis : Object.assign({}, isObj(d.yAxis) ? d.yAxis : null, { from: null, to: null, step: null }));
      return d;
    };
    const drawAll = (sizes, axes) => {
      const out = [];
      for (let i = 0; i < itemsIn.length; i++) {
        const r = F.make(describe(itemsIn[i], sizes[i].w, sizes[i].h, axes && axes[i]), itemsIn[i].data);
        if (!r.ok) return bad(r.reason === 'bad-size' ? 'too-small' : r.reason, i);
        if (!r.plot || !r.axis) return bad('not-for-grid', i);
        out.push(r);
      }
      return out;
    };
    // 1. every graph alone, at about the size it will have: its own y range
    const about = { w: Math.max(20, r2(L.w / cols + 6)), h: Math.max(20, r2(L.h / rows + 4)) };
    let res = drawAll(itemsIn.map(() => about), null);
    if (!Array.isArray(res)) return res;
    // 2. the shared ranges: the lowest start and the highest end, with the largest step
    const axes = res.map(r => ({ from: r.axis.from, to: r.axis.to, step: r.axis.step }));
    const share = idx => {
      let from = Infinity, to = -Infinity, step = 0;
      for (const i of idx) { from = Math.min(from, axes[i].from); to = Math.max(to, axes[i].to); step = Math.max(step, axes[i].step); }
      if (step > 0 && (to - from) / step > 8) { const mag = Math.pow(10, Math.floor(Math.log10((to - from) / 5))), n = (to - from) / 5 / mag; step = (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * mag; }
      to = tidy(Math.ceil(to / step - 1e-9) * step);   // the top number is one of the axis's own
      for (const i of idx) axes[i] = { from, to, step };
    };
    if (L.shareY === 'all') share(itemsIn.map((it, i) => i));
    else if (L.shareY === 'row') for (let r = 0; r < rows; r++) { const idx = at[r].filter(i => i >= 0); if (idx.length) share(idx); }
    // 3. which graph shows what
    const shared = L.shareY !== 'none';
    const namesOf = i => JSON.stringify(itemsIn[i].data.groups ? itemsIn[i].data.groups.map(g => g && g.name) : null) + (itemsIn[i].description.graph === 'diff' ? 'diff' : '');
    const colSame = [];   // every graph in the column has the same group names
    for (let c = 0; c < cols; c++) { const idx = at.map(row => row[c]).filter(i => i >= 0); colSame.push(idx.length > 0 && same(idx.map(namesOf)) !== null); }
    const show = itemsIn.map((it, i) => {
      const firstInRow = at[it.row].find(k => k >= 0) === i;
      let lowest = true; for (let r = it.row + 1; r < rows; r++) if (at[r][it.col] >= 0) lowest = false;
      return { y: !shared || firstInRow, x: !colSame[it.col] || lowest };
    });
    // 4. titles: once for the grid, once for a row, or as a heading on the graph
    const rowIdx = r => at[r].filter(i => i >= 0);
    const rowTitle = []; for (let r = 0; r < rows; r++) rowTitle.push(rowIdx(r).length ? same(rowIdx(r).map(i => yTitleOf(itemsIn[i]))) : null);
    const used = rowTitle.filter((t, r) => rowIdx(r).length);
    const gridY = used.length && used.every(t => t) ? same(used) : null;
    const xTitle = same(itemsIn.map(xTitleOf)) || '';
    const head = itemsIn.map((it, i) => {
      const parts = [];
      if (typeof it.heading === 'string' && it.heading.trim()) parts.push(it.heading.trim().slice(0, 100));
      if (!rowTitle[it.row] && yTitleOf(it)) parts.push(yTitleOf(it));   // its title differs from its neighbours': it carries its own
      return parts.join(', ');
    });
    // a heading that every graph of a column has stands only on the highest one
    for (let c = 0; c < cols; c++) { const idx = at.map(row => row[c]).filter(i => i >= 0); if (idx.length > 1 && idx.every(i => head[i]) && same(idx.map(i => head[i])) !== null && idx.every(i => rowTitle[itemsIn[i].row])) idx.slice(1).forEach(i => { head[i] = ''; }); }
    // 5. the room round the plots (pt), from a drawing with the final ranges; twice, so the plots come out the size asked
    const lineH = cap * 1.6, tickLen = mm(1.2), titleRoom = cap + mm(1.6);
    let geo = null, sizes = itemsIn.map(() => about);
    for (let turn = 0; turn < 4; turn++) {
      res = drawAll(sizes, axes);
      if (!Array.isArray(res)) return res;
      const m = res.map(r => ({ l: r.plot.x, r: mm(r.w) - r.plot.x - r.plot.w, t: r.plot.y, b: mm(r.h) - r.plot.y - r.plot.h }));
      const max = (pick, keep) => { let v = 0; itemsIn.forEach((it, i) => { if (!keep || keep(it, i)) v = Math.max(v, pick(m[i])); }); return v; };
      const leftRoom = max(q => q.l, (it, i) => show[i].y && at[it.row].find(k => k >= 0) === i);
      const rightRoom = max(q => q.r) , topRoom = max(q => q.t), names = max(q => q.b, (it, i) => show[i].x);
      const gapX = shared ? mm(L.gap) + tickLen : mm(L.gap) + max(q => q.l);
      const gapY = Math.max(mm(L.gap), cap + mm(1.2));   // the top number of one row and the bottom number of the row above never meet
      // a title beside the rows: one line, or two when it is longer than what it stands beside (from the last turn's plot height)
      const phWas = geo ? geo.ph : mm(L.h) / rows - mm(8), fits = (ws, len) => ws.every(w => F.text.width(w, T) * 1.03 <= len);
      const sideLines = gridY ? [lines(gridY, T, rows * phWas + (rows - 1) * gapY)] : rowTitle.map(t => (t ? lines(t, T, phWas + gapY - mm(1.5)) : []));
      if (sideLines.some((ws, r) => ws.length > 2 || !fits(ws, gridY ? rows * phWas + (rows - 1) * gapY : phWas + gapY - mm(1.5)))) return bad('words-do-not-fit');
      const sideN = Math.max(0, ...sideLines.map(ws => ws.length));
      const left = (sideN ? mm(0.7) + sideN * cap + (sideN - 1) * (lineH - cap) + mm(1.7) : 0) + leftRoom;
      const pw = (mm(L.w) - left - rightRoom - (cols - 1) * gapX) / cols;
      if (!(pw >= mm(8))) return bad('too-small');
      // group names side by side: each needs its own share of the plot's width
      for (let i = 0; i < itemsIn.length; i++) if (show[i].x && itemsIn[i].description.graph !== 'diff') { const gs = itemsIn[i].data.groups || []; for (const g of gs) if (F.text.width(String((g && g.name) || ''), T, !(isObj(itemsIn[i].description.groupNames) && itemsIn[i].description.groupNames.bold === false)) * 1.03 + mm(0.5) > pw / Math.max(1, gs.length)) return bad('names-do-not-fit', i); }
      // headings: as many lines as the longest needs, over each row that has one
      const headW = pw + (shared ? mm(L.gap) : 0), headLines = head.map(t => (t ? lines(t, T, headW, true) : []));
      if (headLines.some(ws => ws.length > 3 || ws.some(w => F.text.width(w, T, true) * 1.03 > headW))) return bad('words-do-not-fit');
      const headRoom = []; for (let r = 0; r < rows; r++) { const n = Math.max(0, ...rowIdx(r).map(i => headLines[i].length)); headRoom.push(n ? n * lineH + mm(0.6) : 0); }
      const below = []; for (let r = 0; r < rows; r++) below.push(Math.max(0, ...rowIdx(r).filter(i => show[i].x).map(i => m[i].b)));
      const fixed = topRoom + headRoom.reduce((a, v) => a + v, 0) + below.reduce((a, v) => a + v, 0) + (rows - 1) * gapY + (xTitle ? titleRoom + mm(0.6) : 0) + mm(0.5);
      const ph = (mm(L.h) - fixed) / rows;
      if (!(ph >= mm(8))) return bad('too-small');
      const X = [], Y = []; for (let c = 0; c < cols; c++) X.push(left + c * (pw + gapX));
      let y = topRoom; for (let r = 0; r < rows; r++) { y += headRoom[r]; Y.push(y); y += ph + below[r] + gapY; }
      geo = { m, pw, ph, X, Y, left, headLines, headRoom, below, sideLines, bottom: y - gapY };
      const okNow = res.every(r => Math.abs(r.plot.w - pw) < 0.02 && Math.abs(r.plot.h - ph) < 0.02);
      if (okNow) break;
      sizes = res.map((r, i) => ({ w: toMm(pw + m[i].l + m[i].r), h: toMm(ph + m[i].t + m[i].b) }));
      if (sizes.some(z => z.w < 20 || z.h < 20)) return bad('too-small');
    }
    if (!res.every(r => Math.abs(r.plot.w - geo.pw) < 0.5 && Math.abs(r.plot.h - geo.ph) < 0.5)) return bad('too-small');
    // 6. the picture
    let body = '';
    const cells = [], titles = [];
    itemsIn.forEach((it, i) => {
      const r = res[i], tx = geo.X[it.col] - r.plot.x, ty = geo.Y[it.row] - r.plot.y;
      let g = inner(r.svg);
      if (!show[i].y) g = without(g, 'y-labels');
      if (!show[i].x) g = without(g, 'x-labels');
      body += `<g${S.attrs({ 'data-el': 'graph', 'data-item': i, 'data-row': it.row, 'data-col': it.col, transform: `translate(${S.num(tx)} ${S.num(ty)})` })}>${g}</g>`;
      if (geo.headLines[i].length) {
        const n = geo.headLines[i].length;
        body += `<g${S.attrs({ 'data-el': 'heading', 'data-item': i })}>${geo.headLines[i].map((line, k) => S.text(geo.X[it.col] + geo.pw / 2, geo.Y[it.row] - mm(0.6) - (n - 1 - k) * lineH - (lineH - cap) / 2, line, { size: T, bold: true, anchor: 'middle' })).join('')}</g>`;
      }
      cells.push({ row: it.row, col: it.col, plot: { x: geo.X[it.col], y: geo.Y[it.row], w: r.plot.w, h: r.plot.h }, axis: { from: r.axis.from, to: r.axis.to, step: r.axis.step }, showsY: show[i].y, showsX: show[i].x,
        heading: head[i] || null, points: (r.points || []).map(p => ({ g: p.g, k: p.k, x: p.x + tx, y: p.y + ty, r: p.r })), numbers: r.numbers });
    });
    const side = (ws, yMid, r) => { titles.push({ el: 'y-title', text: ws.join(' '), row: r }); return `<g${S.attrs({ 'data-el': 'y-title', 'data-row': r })}>${ws.map((w, k) => S.text(mm(0.7) + cap + k * lineH, yMid, w, { size: T, anchor: 'middle', rotate: -90 })).join('')}</g>`; };
    if (gridY) body += side(geo.sideLines[0], (geo.Y[0] + geo.Y[rows - 1] + geo.ph) / 2, null);
    else rowTitle.forEach((t, r) => { if (t) body += side(geo.sideLines[r], geo.Y[r] + geo.ph / 2, r); });
    if (xTitle) { titles.push({ el: 'x-title', text: xTitle, row: null }); body += `<g data-el="x-title">${S.text((geo.X[0] + geo.X[cols - 1] + geo.pw) / 2, mm(L.h) - mm(0.8), xTitle, { size: T, anchor: 'middle' })}</g>`; }
    const svg = S.doc(L.w, L.h, body, { title: typeof L.name === 'string' ? L.name.slice(0, 200) : '', desc: '', font: F.make.preset && F.make.preset.font && (typeof F.make.preset.font === 'string' ? F.make.preset.font : F.make.preset.font.family), background: '#ffffff' });
    return { ok: true, svg, w: L.w, h: L.h, rows, cols, shareY: L.shareY, gap: L.gap, text: T, floor: FLOOR, plot: { w: geo.pw, h: geo.ph }, cells, titles };
  }

  F.grid = grid;
  F.grid.DEFAULTS = DEFAULTS;
  F.grid.FLOOR = FLOOR;
  F.grid.MAX_SIDE = MAX_SIDE;
  F.grid.KINDS = KINDS;
})(typeof globalThis !== 'undefined' ? globalThis : this);
