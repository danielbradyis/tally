/* Tally data (Oscail Office): tables, reading and writing CSV and TSV, numbers from cells, the example
   dataset and the samples the lessons draw.
   A table keeps every cell as the text that was typed or imported: "SEPT9" stays text, "00123" keeps its
   zeros, a blank is missing (never 0). Numbers are read from that text only when a column is analysed.
   MIT License, Copyright (c) 2026 Daniel Brady. */
(function (root) {
  'use strict';
  const S = root.Stats;
  const tr = (x, v) => (root.TALLY_T ? root.TALLY_T.tr(x, v) : String(x).replace(/\{(\w+)\}/g, (m, k) => (v && k in v ? String(v[k]) : m)));

  /* A number only when the whole cell is one plain number (a dot for decimals). "1,5", "12 mg", "1e" and
     "SEPT9" are text; so are hidden characters inside a number. */
  const NUM = /^[+-]?(\d+(\.\d*)?|\.\d+)([eE][+-]?\d+)?$/;
  function parseNumber(t) {
    if (t === null || t === undefined) return null;
    const s = String(t).trim();
    if (!s || !NUM.test(s)) return null;
    const v = Number(s);
    return Number.isFinite(v) && !lostDigits(s, v) ? v : null;
  }
  /* true when the number Tally would hold is not the number written: a whole number beyond 2^53 whose digits
     change (a 17-digit id), or a value so small it becomes 0. Such a cell stays text, so no wrong value enters
     a calculation unnoticed; the user is told when the file opens (tooManyDigits). */
  function lostDigits(s, v) {
    if (v === 0) return /[1-9]/.test(s.replace(/[eE].*$/, ''));
    if (Math.abs(v) <= Number.MAX_SAFE_INTEGER || !/^[+-]?\d+$/.test(s)) return false;
    return BigInt(s.replace(/^\+/, '')) !== BigInt(v);
  }
  /* a cell written as a number that Tally keeps as text because its digits cannot be held exactly */
  const tooManyDigits = t => { if (t === null || t === undefined) return false; const s = String(t).trim(); return NUM.test(s) && Number.isFinite(Number(s)) && lostDigits(s, Number(s)); };
  const cellKind = t => (t === null || t === undefined || String(t).trim() === '' ? 'blank' : parseNumber(t) === null ? 'text' : 'number');

  /* ---------- CSV and TSV ---------- */

  /* One delimiter for each way in, never guessed (Daniel, 29 Nov 2026: data come in by paste or from an .xlsx
     workbook; the manager's ruling of the same day keeps opening the .csv and .tsv files Tally saves): a paste and a
     .tsv are split at tabs, a .csv and Tally's own stored datasheet (autosave, project) at commas. Before this a
     delimiter was guessed from the first lines (guessDelimiter, walk-fix-b), which could read a file wrongly unseen. */
  const FILE_DELIM = { csv: ',', tsv: '\t' };
  const NOT_SPLIT = {
    csv: 'This file does not use commas between columns, so Tally cannot read it safely. Open it in Excel and paste the data in.',
    tsv: 'This file does not use tabs between columns, so Tally cannot read it safely. Open it in Excel and paste the data in.',
  };
  /* The delimiters on each line of a file outside quoted text, read with the quoting rule parseDelimited uses for
     `delim` (a quote opens a field only at its start; "" inside is a quote): one { ',', ';', tab } per line that holds
     anything. A quoted "a; b" counts nothing. */
  function unquoted(text, delim) {
    text = String(text).replace(/^\ufeff/, '');
    const out = [], fresh = () => ({ ',': 0, ';': 0, '\t': 0, any: false });
    let cur = fresh(), q = false, start = true;
    for (let i = 0, n = text.length; i < n; i++) {
      const c = text[i];
      if (q) { if (c === '"') { if (text[i + 1] === '"') i++; else q = false; } continue; }
      if (c === '\n' || c === '\r') { if (cur.any) out.push(cur); cur = fresh(); start = true; continue; }
      cur.any = true;
      if (c === '"' && start) { q = true; start = false; continue; }
      if (c === ',' || c === ';' || c === '\t') cur[c]++;
      start = c === delim;
    }
    if (cur.any) out.push(cur);
    return out;
  }
  /* A .csv or .tsv file's text as rows, by its own delimiter. Fails safely, in plain words (error.plain), never
     loading a file read at the wrong delimiter (manager's ruling and review, 29 Nov 2026; counted outside quotes):
     - a .csv whose every line holds a semicolon, or whose first line holds more semicolons than commas (a semicolon
       file, often with decimal commas: "1;A;8,6"), or whose every line under the first holds a semicolon
       (a semicolon file under a title line; Tally's own Save quotes every cell holding one), or that is one column on every line with a tab in it;
     - a .tsv with no tab on any line whose lines hold commas or semicolons.
     A one-column file (no delimiter, or one only inside quotes) opens. -> { rows, delim } */
  function readFileText(text, kind) {
    const delim = FILE_DELIM[kind]; if (!delim) throw Object.assign(new Error(tr('Tally opens Excel workbooks (.xlsx). For a CSV file, open it in Excel and paste the data in.')), { plain: true });
    const ls = unquoted(text, delim);
    const refuse = kind === 'csv'
      ? ls.length > 0 && (ls.every(l => l[';'] > 0) || ls[0][';'] > ls[0][','] || (ls.length > 1 && ls.slice(1).every(l => l[';'] > 0)) || (ls.every(l => l[','] === 0) && ls.some(l => l['\t'] > 0)))
      : ls.every(l => l['\t'] === 0) && ls.some(l => l[','] > 0 || l[';'] > 0);
    if (refuse) throw Object.assign(new Error(tr(NOT_SPLIT[kind])), { plain: true });
    return parseDelimited(text, delim);
  }
  /* The largest table Tally holds: Excel's limits on columns and rows (rows of data: a header line is not counted),
     and limits on cells and on the characters in one cell, so that a crafted file cannot use up the computer's memory.
     The same limits hold on every path in (a file, a workbook, a paste, a reopened datasheet), so what Tally holds it
     can save and open again. Bigger input stops with a plain message (error.plain). */
  const LIMITS = Object.freeze({ cols: 16384, rows: 1048576, cells: 20e6, cellChars: 8e6 });
  const TOO_LARGE = {
    cols: 'it has more than {n} columns, the most a Tally table can hold.',
    rows: 'it has more than {n} rows, the most a Tally table can hold.',
    cells: 'it has more than {n} cells, the most a Tally table can hold.',
    cellChars: 'a cell has more than {n} characters, the most a Tally cell can hold.',
  };
  function tooLarge(what) {
    const e = new Error(tr(TOO_LARGE[what], { n: LIMITS[what].toLocaleString('en-GB') }));
    e.plain = true; return e;
  }
  /* RFC 4180 reading: quoted fields may hold the delimiter, line breaks and doubled quotes. The delimiter is the
     caller's, a comma when none is given; it is never guessed. */
  function parseDelimited(text, delim = ',') {
    text = String(text).replace(/^\ufeff/, '');
    const rows = [];
    let row = [], field = '', q = false, cells = 0, gapW = new Uint16Array(64), gapK = new Float64Array(64), gaps = 0, gapRows = 0;
    /* a field grows by runs of the text (text.slice), never a character at a time, and stops at the cell limit */
    const add = s => { field += s; if (field.length > LIMITS.cellChars) throw tooLarge('cellChars'); };
    const end = () => { row.push(field); field = ''; if (row.length > LIMITS.cols) throw tooLarge('cols'); };
    /* The first line may be the header, so it is not counted; every later line is. Blank lines are held as runs of
       one width (two typed arrays: width, count) until a line with data follows, so blank lines at the end never
       count and a run of one width costs nothing. Runs of changing widths cost 10 bytes each and stop at twice the
       row limit (round 2: alternating widths took 978 MB for 15 MB). */
    const put = r => { if (rows.length && (cells += r.length) > LIMITS.cells) throw tooLarge('cells'); rows.push(r); };
    const line = () => {
      end();
      if (row.every(v => v === '')) {
        if (gaps && gapW[gaps - 1] === row.length) gapK[gaps - 1]++;
        else {
          if (gaps >= 2 * LIMITS.rows) throw tooLarge('rows');
          if (gaps === gapW.length) { const w = new Uint16Array(gaps * 2), k = new Float64Array(gaps * 2); w.set(gapW); k.set(gapK); gapW = w; gapK = k; }
          gapW[gaps] = row.length; gapK[gaps++] = 1;
        }
        gapRows++; row = []; return;
      }
      if (rows.length + gapRows > LIMITS.rows) throw tooLarge('rows');
      for (let g = 0; g < gaps; g++) for (let i = 0; i < gapK[g]; i++) put(new Array(gapW[g]).fill(''));
      gaps = 0; gapRows = 0;
      put(row); row = [];
    };
    const n = text.length;
    for (let i = 0; i < n;) {
      if (q) {
        const j = text.indexOf('"', i);
        if (j < 0) { add(text.slice(i)); break; }   /* a quote never closed: the rest is the field */
        add(text.slice(i, j));
        if (text[j + 1] === '"') { add('"'); i = j + 2; } else { q = false; i = j + 1; }
        continue;
      }
      const c = text[i];
      if (c === '"' && field === '') { q = true; i++; }
      else if (c === delim) { end(); i++; }
      else if (c === '\n' || c === '\r') { i += c === '\r' && text[i + 1] === '\n' ? 2 : 1; line(); }
      else {
        let j = i + 1;
        while (j < n) { const d = text[j]; if (d === delim || d === '\n' || d === '\r') break; j++; }
        add(text.slice(i, j)); i = j;
      }
    }
    if (field !== '' || row.length) line();
    while (rows.length && rows[rows.length - 1].every(v => v === '')) rows.pop();
    return { rows, delim };
  }
  /* Rows to a table. The first row is the header when any of its cells is text, or always with { header: true }:
     Tally's own stored datasheet, whose first line tableToText always writes as the header (job sheet-size, 29 Nov
     2026: names that all looked like numbers, or were all empty, came back as a row of data). */
  /* Bidirectional controls (U+061C, U+200E, U+200F, U+202A to U+202E, U+2066 to U+2069) in text from a file can
     reorder a group name in a result or report (a name that reads backwards); they are dropped from names and text
     cells and from the file name. Letters of any script, Arabic and Hebrew included, are kept. */
  const BIDI = /[\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/g;
  const noBidi = v => (typeof v === 'string' ? v.replace(BIDI, '') : v);   /* for names */
  /* for cells: one that would read as a number once cleaned stays as typed (text, left out with the "mixes numbers and text" note) */
  const noBidiCell = v => { const c = noBidi(v); return c === v || parseNumber(c) !== null ? v : c; };
  /* A title line above the column names ("Experiment 7: body weights, November 2026", then Mouse, Group, Weight (g)):
     one text cell alone in the first line, then a line of two or more names, all text, then the data. Before this
     (walk P9, job walk-fix-b, 29 Nov 2026) the title became column A's name and the names a row of data, unsaid.
     Since 29 Nov 2026 it only suggests (suggestNames): the user confirms in the right panel. Empty cells after the
     title in a paste or a workbook (a spreadsheet copies the whole row) are not part of it; in a .csv they are. -> the title, or null */
  function titleAbove(rows, delim) {
    if (!Array.isArray(rows) || rows.length < 3) return null;
    const isBlank = v => cellKind(noBidiCell(v)) === 'blank';
    const width = r => { let n = r.length; while (n > 0 && isBlank(r[n - 1])) n--; return n; };
    const top = delim === ',' ? rows[0] : rows[0].slice(0, Math.max(1, width(rows[0]))), names = rows[1];   /* a .csv keeps the Gene,, rule (review round 3) */
    /* one field, or prose cut by the delimiter (each later piece starts with a space: "..., November 2026"); a row with
       empty cells beside one name ("Gene,,") is a header with names left blank, never a title */
    if (top.length > 1 && !top.slice(1).every(v => /^\s+\S/.test(String(v)))) return null;
    const title = noBidi(top.join(delim === undefined ? ', ' : delim === '\t' ? ' ' : delim)).trim();
    if (cellKind(title) !== 'text') return null;
    /* the names: two or more, all text, none blank, as wide as the widest data line under them, wider than the title line */
    let data = 0; for (let r = 2; r < rows.length; r++) { const w = width(rows[r]); if (w > data) data = w; }
    const nw = width(names);
    if (nw < 2 || nw < data || nw <= top.length) return null;
    for (let j = 0; j < nw; j++) if (cellKind(noBidiCell(names[j])) !== 'text') return null;
    return title;
  }
  /* The detector's suggestion, never applied unseen (Daniel, 29 Nov 2026: "the detector suggests; the user
     confirms"): the row of the column names in rows as they came in, after the title lines above it (titleAbove,
     line after line, at most 5), or -1 when the first row holds no text (no names). The right panel shows it and the
     user accepts or changes it (sheet.js arrive, layout). */
  function suggestNames(rows, delim) {
    if (!Array.isArray(rows)) return -1;
    /* a line of one text cell (empty cells after it aside) */
    const lone = r => { const x = r.filter(v => cellKind(noBidiCell(v)) !== 'blank'); return x.length === 1 && cellKind(noBidiCell(r[0])) === 'text'; };
    let k = 0;
    for (let n = 5; n >= 1 && !k; n--) if (rows.slice(0, n - 1).every(lone) && titleAbove(rows.slice(n - 1), delim) !== null) k = n;
    return rows[k] && rows[k].some(v => cellKind(noBidiCell(v)) === 'text') ? k : -1;
  }
  /* header: true, the first row holds the names (Tally's own stored datasheet; the row the user confirmed); 'none',
     no row does; false, the first row is the names when any of its cells is text */
  function tableFromRows(rows, name = 'Table', { header: first = false } = {}) {
    name = noBidi(name);
    let width = 1;
    for (const r of rows) if (r.length > width) width = r.length;   /* a loop: spreading many rows overflows the call stack */
    if (width > LIMITS.cols) throw tooLarge('cols');
    const header = rows.length && first !== 'none' && (first === true || rows[0].some(v => cellKind(noBidiCell(v)) === 'text')) ? rows[0] : null;
    const body = header ? rows.slice(1) : rows;
    if (body.length > LIMITS.rows) throw tooLarge('rows');
    if (width * body.length > LIMITS.cells) throw tooLarge('cells');
    for (const r of rows) for (const v of r) if (v.length > LIMITS.cellChars) throw tooLarge('cellChars');
    const cols = Array.from({ length: width }, (_, j) => ({
      name: (header && header[j] && noBidi(header[j]).trim()) || `Column ${j + 1}`,
      cells: body.map(r => (r[j] === undefined ? '' : noBidiCell(r[j]))),
    }));
    return { name, cols, rows: body.length };
  }
  /* Tally's own text (a stored datasheet, an example): split at opts.delim, a comma when none is given */
  const tableFromText = (text, name, opts = {}) => tableFromRows(parseDelimited(text, opts.delim || ',').rows, name, opts);
  /* A workbook read by TallyExcel.readXlsx (excel-xlsx.js) as a Tally table: the first sheet that is shown in Excel
     (not hidden), is a sheet of cells and holds a value. Every cell becomes text, as in a CSV: text as written, a
     number as the shortest text that reads back as the same number, a date or time as the reader's text
     (2026-11-28, 2026-11-28T09:15:00, 09:15:00), TRUE or FALSE, Excel's own error text; a formula gives the value
     Excel saved, and a merged block has its value in its top left cell. Cells keep their place: an empty row or
     column before the data stays, and rows and columns hidden in Excel are part of the table (hidden says there are
     some). Returns { rows, table, sheet, others, hidden } (rows: the cells as they are, for the right panel to confirm
     where the names are (sheet.js arrive); table: built from them when asked) (the sheet's name, and how many other sheets the workbook has),
     or null when no sheet holds data. The text is the file's: escape it like any other. */
  const cellText = c => (!c || c.value === null || c.value === undefined ? '' : c.type === 'boolean' ? (c.value ? 'TRUE' : 'FALSE') : String(c.value));
  function workbookTable(book, name = 'Table') {
    const sheets = book && Array.isArray(book.sheets) ? book.sheets : [];
    for (const s of sheets) {
      if (!s || s.hidden || s.kind !== 'worksheet' || !Array.isArray(s.cells)) continue;
      let high = -1, wide = -1;
      for (const c of s.cells) if (cellText(c) !== '') { if (c.row > high) high = c.row; if (c.col > wide) wide = c.col; }
      if (high < 0) continue;
      if (wide + 1 > LIMITS.cols) throw tooLarge('cols');
      if ((wide + 1) * (high + 1) > LIMITS.cells) throw tooLarge('cells');
      const rows = Array.from({ length: high + 1 }, () => new Array(wide + 1).fill(''));
      for (const c of s.cells) { const t = cellText(c); if (t !== '') rows[c.row][c.col] = t; }
      return { rows, get table() { return tableFromRows(rows, name); }, sheet: String(s.name), others: sheets.length - 1,
        hidden: (Array.isArray(s.hiddenRows) && s.hiddenRows.some(r => r <= high)) || (Array.isArray(s.hiddenCols) && s.hiddenCols.some(c => c[0] <= wide)) };
    }
    return null;
  }

  /* File bytes to text. UTF-8 is expected; UTF-16 (with a byte-order mark, or plain text with every other
     byte zero) is read as UTF-16; anything that is not valid UTF-8 is read as Windows text (windows-1252).
     UTF-32 is read too. note says which, so the user can be told to check the result: null, 'utf16', 'utf32'
     or 'windows-1252'. */
  function decodeBytes(bytes) {
    let b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    /* UTF-32 (its byte-order mark begins like UTF-16's): read four bytes per character */
    const le32 = b[0] === 0xff && b[1] === 0xfe && b[2] === 0 && b[3] === 0, be32 = b[0] === 0 && b[1] === 0 && b[2] === 0xfe && b[3] === 0xff;
    if (le32 || be32) {
      const dv = new DataView(b.buffer, b.byteOffset, b.byteLength), out = [];
      for (let i = 4; i + 3 < b.length; i += 4) {
        const cp = dv.getUint32(i, le32);
        out.push(cp > 0x10ffff || (cp >= 0xd800 && cp <= 0xdfff) ? '\ufffd' : String.fromCodePoint(cp));
      }
      return { text: out.join(''), note: 'utf32' };
    }
    /* a UTF-8 byte-order mark is dropped even when the rest is not valid UTF-8 */
    if (b[0] === 0xef && b[1] === 0xbb && b[2] === 0xbf) b = b.subarray(3);
    let enc = b[0] === 0xff && b[1] === 0xfe ? 'utf-16le' : b[0] === 0xfe && b[1] === 0xff ? 'utf-16be' : null;
    if (!enc) {
      const n = Math.min(b.length, 4096) & ~1, half = n / 2;
      let even = 0, odd = 0;
      for (let i = 0; i < n; i += 2) { if (b[i] === 0) even++; if (b[i + 1] === 0) odd++; }
      if (n >= 4 && odd > half * 0.4 && even < half * 0.05) enc = 'utf-16le';
      else if (n >= 4 && even > half * 0.4 && odd < half * 0.05) enc = 'utf-16be';
    }
    if (enc) return { text: new TextDecoder(enc).decode(b), note: 'utf16' };
    try { return { text: new TextDecoder('utf-8', { fatal: true }).decode(b), note: null }; }
    catch { return { text: new TextDecoder('windows-1252').decode(b), note: 'windows-1252' }; }
  }

  /* Writing. A text cell that a spreadsheet would run as a formula (starting with = + - @, a tab or a
     carriage return, or their full-width forms, after any spaces, NULs, zero-width characters or bidi marks) is written
     with a leading apostrophe; numbers, including negative ones, stay as they are. A field holding a comma,
     semicolon, tab, quote or line break is quoted whatever the delimiter, so a spreadsheet that splits on
     another character (semicolons in most of Europe) cannot cut it into a formula. */
  const FORMULA = /^[\s\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u034f\u061c\u180e\u200b-\u200f\u202a-\u202e\u2060-\u2064\u2066-\u2069\u3164\ufe00-\ufe0f\ufeff\uffa0]*[=+\-@\t\r\uff1d\uff0b\uff0d\uff20]/;
  function safeCell(v) {
    const s = String(v);
    if (cellKind(s) !== 'text') return s;
    return FORMULA.test(s) ? "'" + s : s;
  }
  /* the reverse, for cells pasted into Tally: the apostrophe safeCell (or Excel) put before a formula is dropped */
  const unsafeCell = s => (s[0] === "'" && FORMULA.test(s.slice(1)) && cellKind(s.slice(1)) === 'text' ? s.slice(1) : s);
  /* one field for CSV, TSV or the clipboard */
  const field = (v, delim, safe = true) => { const s = safe ? safeCell(v) : String(v); return /["\r\n,;\t]/.test(s) || s.includes(delim) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  /* above: the lines above the names (sheet.js meta.above), written first by Save so a saved file keeps them; never
     in Tally's own stored datasheet, whose first line is always the names */
  function tableToText(t, delim = ',', { safe = true, above = null } = {}) {
    const q = v => field(v, delim, safe);
    /* a first cell reading sep=... would be taken for Excel's delimiter line when read back: it is quoted */
    const first = (v, j) => { const s = q(v); return j === 0 && /^\ufeff?sep=/i.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
    const lines = (Array.isArray(above) ? above : []).map(r => r.map((v, j) => first(v, j)).join(delim));
    lines.push(t.cols.map((c, j) => first(c.name, j)).join(delim));
    for (let i = 0; i < t.rows; i++) lines.push(t.cols.map(c => q(c.cells[i] === undefined ? '' : c.cells[i])).join(delim));
    return lines.join('\r\n') + '\r\n';
  }

  /* ---------- reading columns ---------- */

  /* What a column holds: counts of numbers, text and blanks, and its distinct text values. */
  function columnInfo(col) {
    let numbers = 0, text = 0, blank = 0;
    const levels = new Map();
    for (const c of col.cells) {
      const k = cellKind(c);
      if (k === 'number') numbers++; else if (k === 'text') text++; else blank++;
      if (k !== 'blank') { const s = String(c).trim(); levels.set(s, (levels.get(s) || 0) + 1); }
    }
    const kind = numbers && !text ? 'numbers' : text && !numbers ? 'text' : numbers && text ? 'mixed' : 'empty';
    return { numbers, text, blank, kind, levels: [...levels.keys()], counts: levels };
  }
  /* Rows passing every filter [{ col, value }]. */
  function rowsWhere(t, filters = []) {
    const idx = [];
    for (let i = 0; i < t.rows; i++) {
      if (filters.every(f => { const c = t.cols[f.col]; return c && String(c.cells[i]).trim() === String(f.value); })) idx.push(i);
    }
    return idx;
  }

  /* ---------- the example dataset ---------- */

  /* Silkworm larvae: weight (mg) of 24 larvae (6 per sex and diet) on days 3, 6, 9 and 12. Simulated data
     for testing and teaching (docs/reference, "Tally silkworm fixture"); one larva's Day 6 weight, 890 mg, is a
     deliberate outlier. build.mjs puts examples/silkworm.csv into the page as TALLY_EXAMPLES.silkworm. */
  function example(name = 'silkworm') {
    const src = (root.TALLY_EXAMPLES || {})[name];
    if (!src) return null;
    return tableFromText(src, 'Silkworm larvae (example)');
  }
  let silkCache = null;
  function silk(sex, diet, day) {
    if (!silkCache) silkCache = example();
    const t = silkCache, col = n => t.cols.findIndex(c => c.name === n);
    const s = col('sex'), d = col('diet'), y = col('day'), w = col('weight_mg'), id = col('subject');
    const values = [], ids = [];
    for (let i = 0; i < t.rows; i++) {
      if ((!sex || t.cols[s].cells[i] === sex) && (!diet || t.cols[d].cells[i] === diet) && (!day || t.cols[y].cells[i] === String(day))) {
        values.push(parseNumber(t.cols[w].cells[i])); ids.push(t.cols[id].cells[i]);
      }
    }
    return { values, ids };
  }

  /* ---------- samples for the lessons ---------- */

  const SHAPES = {
    normal: 'Bell-shaped (normal)', skewed: 'Skewed (log-normal)', bimodal: 'Two peaks', heavy: 'Heavy tails', uniform: 'Flat (uniform)',
  };
  /* n values from a population with the given mean and SD; the shape sets everything else.
     Skewed: log-normal with log-SD 0.55 (skewness about 2), shifted and scaled to that mean and SD.
     Heavy tails: t with 3 degrees of freedom, scaled to that SD. */
  function sample(shape, n, rng, mean = 100, sdv = 15) {
    const out = new Array(n), sg = 0.55, k = sdv / Math.sqrt(Math.exp(sg * sg) - 1);
    for (let i = 0; i < n; i++) {
      let v;
      if (shape === 'skewed') v = mean + k * (Math.exp(sg * rng.normal() - sg * sg / 2) - 1);
      else if (shape === 'bimodal') v = mean + (rng() < 0.5 ? -1 : 1) * 0.9 * sdv + 0.45 * sdv * rng.normal();
      else if (shape === 'heavy') { const z = rng.normal(), c = rng.normal() ** 2 + rng.normal() ** 2 + rng.normal() ** 2; v = mean + sdv * z / Math.sqrt(c / 3) / Math.sqrt(3); }
      else if (shape === 'uniform') v = mean + sdv * Math.sqrt(3) * (2 * rng() - 1);
      else v = mean + sdv * rng.normal();
      out[i] = v;
    }
    return out;
  }
  const round = (v, d = 1) => Math.round(v * 10 ** d) / 10 ** d;

  root.TallyData = { LIMITS, tooLarge, decodeBytes, parseNumber, cellKind, tooManyDigits, field, parseDelimited, readFileText, suggestNames, stripBidi: noBidi, stripBidiCell: noBidiCell, tableFromRows, tableFromText, titleAbove, workbookTable, tableToText, safeCell, unsafeCell, columnInfo, rowsWhere, example, silk, SHAPES, sample, round };
})(typeof globalThis !== 'undefined' ? globalThis : this);
