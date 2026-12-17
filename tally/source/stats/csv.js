/* Reads a CSV, TSV or semicolon file (or pasted text) into a table. Never throws; a bad file gives {ok:false, error:<words key>}. */
(function (g) {
  'use strict';
  const MAX_CHARS = 8000000, MAX_ROWS = 5000, MAX_COLS = 200, MAX_CELLS = 150000, MAX_CELL_CHARS = 8000000;   /* a cell: a memory bound, as web/data.js */
  const fail = error => ({ ok: false, error });
  const NUM = /^[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/;
  function parse(text) {
    if (typeof text !== 'string') return fail('stats.err.read');
    if (text.charCodeAt(0) === 0xFEFF) text = text.slice(1);
    if (text.length > MAX_CHARS) return fail('stats.err.large');
    text = text.replace(/\u0000/g, '');
    const first = text.split(/\r\n|\n|\r/, 1)[0] || '';
    const cnt = ch => first.split(ch).length - 1;
    let d = ',';
    if (cnt('\t') > cnt(',')) d = '\t'; else if (cnt(';') > cnt(',')) d = ';';
    const rows = []; let row = [], f = '', q = false, i = 0, long = false, gaps = [], gapRows = 0;
    /* a line of empty cells is held as a count (its width only) until a line with data follows, so blank lines at
       the end never count toward the row limit and cost no memory (as web/data.js) */
    const line = () => {
      if (row.every(v => v === '')) {
        const g = gaps[gaps.length - 1];
        if (g && g[0] === row.length) g[1]++;
        else { if (gaps.length >= 2 * MAX_ROWS) return false; gaps.push([row.length, 1]); }   /* runs of changing widths stop at twice the row limit */
        gapRows++; row = []; return true;
      }
      if (rows.length + gapRows + 1 > MAX_ROWS + 1) return false;
      for (const [w, k] of gaps) for (let x = 0; x < k; x++) rows.push(new Array(w).fill(''));
      gaps = []; gapRows = 0; rows.push(row); row = []; return true;
    };
    const n = text.length;
    /* a field grows by runs of the text (text.slice), never a character at a time, and stops at Excel's limit */
    const add = s => { f += s; if (f.length > MAX_CELL_CHARS) long = true; };
    while (i < n && !long) {
      if (q) {
        const j = text.indexOf('"', i);
        if (j < 0) { add(text.slice(i)); i = n; break; }
        add(text.slice(i, j));
        if (text[j + 1] === '"') { add('"'); i = j + 2; } else { q = false; i = j + 1; }
        continue;
      }
      const c = text[i];
      if (c === '"' && f === '') { q = true; i++; continue; }
      if (c === d) { row.push(f); f = ''; i++; continue; }
      if (c === '\r' || c === '\n') {
        row.push(f); f = '';
        if (!line()) return fail('stats.err.large');
        if (c === '\r' && text[i + 1] === '\n') i++;
        i++;
        continue;
      }
      let j = i + 1;
      while (j < n) { const e = text[j]; if (e === d || e === '\r' || e === '\n') break; j++; }
      add(text.slice(i, j)); i = j;
    }
    if (long) return fail('stats.err.large');
    if (q) return fail('stats.err.quote');
    if ((f !== '' || row.length) && (row.push(f), !line())) return fail('stats.err.large');
    while (rows.length && rows[rows.length - 1].every(v => v.trim() === '')) rows.pop();
    if (!rows.length) return fail('stats.err.empty');
    let w = 0; for (const r of rows) if (r.length > w) w = r.length;
    if (w > MAX_COLS || rows.length > MAX_ROWS + 1 || w * rows.length > MAX_CELLS) return fail('stats.err.large');
    const header = rows[0].slice(); while (header.length < w) header.push('');
    const body = rows.slice(1).map(r => { const x = r.slice(); while (x.length < w) x.push(''); return x; });
    return { ok: true, header, rows: body, delimiter: d };
  }
  const isBlank = v => String(v).trim() === '';
  const isNumber = v => NUM.test(String(v).trim());
  /* a column is numeric when every non-blank value is a number and there is at least one */
  function numericColumn(rows, c) { let any = false; for (const r of rows) { const v = r[c]; if (isBlank(v)) continue; if (!isNumber(v)) return false; any = true; } return any; }
  /* A cell as Copy puts it on the clipboard, by the rule of the exports (web/data.js safeCell and grid.js clipCell):
     text a spreadsheet would run as a formula (= + - @, a tab or a carriage return, or their full-width forms, after
     spaces, controls, zero-width or bidi marks) gets a leading apostrophe; a cell holding a tab, line break or quote
     is quoted, so it stays one cell. */
  const FORMULA = /^[\s\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u034f\u061c\u180e\u200b-\u200f\u202a-\u202e\u2060-\u2064\u2066-\u2069\u3164\ufe00-\ufe0f\ufeff\uffa0]*[=+\-@\t\r\uff1d\uff0b\uff0d\uff20]/;
  function clipCell(v) {
    let s = String(v);
    if (!isNumber(s) && FORMULA.test(s)) s = "'" + s;
    return /["\t\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }
  /* the reverse, for text pasted into the stats page: the apostrophe clipCell (or Excel) put before a formula is
     dropped, as web/data.js unsafeCell does on the main page */
  const unclip = v => { const s = String(v); return s[0] === "'" && FORMULA.test(s.slice(1)) && !isNumber(s.slice(1)) ? s.slice(1) : s; };
  function parsePasted(text) {
    const r = parse(text);
    return r.ok ? { ...r, header: r.header.map(unclip), rows: r.rows.map(x => x.map(unclip)) } : r;
  }
  g.TS = g.TS || {}; g.TS.csv = { parse, parsePasted, isBlank, isNumber, numericColumn, clipCell, unclip, limits: { MAX_CHARS, MAX_ROWS, MAX_COLS, MAX_CELLS, MAX_CELL_CHARS } };
})(typeof window !== 'undefined' ? window : globalThis);
