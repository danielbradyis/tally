/* The selection model of the sheet: pure functions, no page. A selection is
   { kind:'none'|'cell'|'col'|'row', cells:Set('r,c'), hdr:Set(c) (whole columns lit in the header), anchor:{r,c}, active:{r,c} }.
   Rows and columns count from 0. Every function returns a new selection. */
(function (g) {
  'use strict';
  const key = (r, c) => r + ',' + c;
  const none = () => ({ kind: 'none', cells: new Set(), hdr: new Set(), anchor: null, active: null });
  const mk = (kind, cells, hdr, anchor, active) => ({ kind, cells, hdr, anchor, active });
  const single = (r, c) => mk('cell', new Set([key(r, c)]), new Set(), { r, c }, { r, c });
  function rect(r1, c1, r2, c2) {
    const s = new Set();
    for (let r = Math.min(r1, r2); r <= Math.max(r1, r2); r++) for (let c = Math.min(c1, c2); c <= Math.max(c1, c2); c++) s.add(key(r, c));
    return s;
  }
  const block = (sel, r, c) => { const a = sel.anchor || { r, c }; return mk('cell', rect(a.r, a.c, r, c), new Set(), a, { r, c }); };
  function toggle(sel, r, c) {
    const cells = new Set(sel.kind === 'cell' ? sel.cells : []); const k = key(r, c);
    if (cells.has(k)) cells.delete(k); else cells.add(k);
    return cells.size ? mk('cell', cells, new Set(), { r, c }, { r, c }) : none();
  }
  function column(c, nrows) {
    const cells = new Set(); for (let r = 0; r < nrows; r++) cells.add(key(r, c));
    return mk('col', cells, new Set([c]), { r: 0, c }, { r: 0, c });
  }
  function row(r, ncols) {
    const cells = new Set(); for (let c = 0; c < ncols; c++) cells.add(key(r, c));
    return mk('row', cells, new Set(), { r, c: 0 }, { r, c: 0 });
  }
  function all(nrows, ncols) { return nrows && ncols ? mk('cell', rect(0, 0, nrows - 1, ncols - 1), new Set(), { r: 0, c: 0 }, { r: nrows - 1, c: ncols - 1 }) : none(); }
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  /* an arrow key: moves the active cell by (dr, dc) inside the sheet; the result is one cell (or, with extend, a block from the anchor) */
  function move(sel, dr, dc, nrows, ncols, extend) {
    if (!nrows || !ncols) return sel;
    const a = sel.active || { r: 0, c: 0 };
    const r = clamp(a.r + dr, 0, nrows - 1), c = clamp(a.c + dc, 0, ncols - 1);
    if (!sel.active) return single(0, 0);
    if (extend) { const base = sel.kind === 'cell' ? sel : single(a.r, a.c); return block(base, r, c); }
    return single(r, c);
  }
  /* is this cell in the selection; r = -1 is the header of a lit column */
  const has = (sel, r, c) => (r === -1 ? sel.hdr.has(c) : sel.cells.has(key(r, c)));
  /* which sides of the cell carry the one border: a side shows only where the neighbour is not selected, so touching cells share one border */
  function edges(sel, r, c, nrows, ncols) {
    if (!has(sel, r, c)) return null;
    const up = r === 0 ? sel.hdr.has(c) : (r > 0 && has(sel, r - 1, c));
    return { t: !up, b: !(r + 1 < nrows && has(sel, r + 1, c)), l: !(c > 0 && has(sel, r, c - 1)), r: !(c + 1 < ncols && has(sel, r, c + 1)) };
  }
  /* rows touched, ascending */
  function rows(sel) { const s = new Set(); for (const k of sel.cells) s.add(+k.split(',')[0]); return [...s].sort((a, b) => a - b); }
  function cols(sel) { const s = new Set(); for (const k of sel.cells) s.add(+k.split(',')[1]); return [...s].sort((a, b) => a - b); }
  const count = sel => rows(sel).length;
  const cellList = sel => [...sel.cells].map(k => k.split(',').map(Number)).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  /* which menu a selection opens: 'none', 'one', 'many' (cells in two or more rows), 'oneRow' (several cells in one row), 'col', 'row' */
  function menuKind(sel) {
    if (sel.kind === 'none' || !sel.cells.size) return 'none';
    if (sel.kind === 'col') return 'col';
    if (sel.kind === 'row') return 'row';
    if (sel.cells.size === 1) return 'one';
    return rows(sel).length === 1 ? 'oneRow' : 'many';
  }
  g.TS = g.TS || {};
  g.TS.sel = { key, none, single, block, toggle, column, row, all, move, has, edges, rows, cols, count, cellList, menuKind, rect };
})(typeof window !== 'undefined' ? window : globalThis);
