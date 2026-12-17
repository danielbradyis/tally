/* Tally reader for what GraphPad Prism exports (Oscail Office), job prism-reader: a data table or a results sheet
   saved from Prism's Export button as TXT (tabs) or CSV, or the same text pasted.
   Written from Daniel's own five exports (tests/fixtures/prism/) and nothing else: no GraphPad code, schema or
   wording. "Prism" names the product the file came from; Tally is not affiliated with GraphPad Software, LLC.
   Every file is untrusted: nothing here runs, fetches or evaluates content; every refusal has a code and a plain
   sentence, and a cell Tally cannot read is always reported, never taken for a blank.

   TallyPrism.readData(input, opts)    -> { ok: true, kind: 'data', table, delimiter, decimal, warnings }
   TallyPrism.readResults(input, opts) -> { ok: true, kind: 'results', tableAnalysed, test, columnsUsed, factors,
                                            nValues, sections, repaired, delimiter, decimal, warnings }
   either                              -> { ok: false, code, message }
   input is the file's bytes (Uint8Array or ArrayBuffer) or its text. opts.maxBytes changes the size limit;
   opts.map (source/web/prism-map.json) lets readResults name the test, which it never guesses: the title and
   the design printed beside it must both be in the map.

   A table (the same shape prism-pzfx.js gives):
     { title, kind, rowTitles: [text] or null, x: group or null,
       groups: [{ title, replicates, subTitles, values: [row][replicate] }], rows, values, blanks, unread }
   A value is a number, null (a blank cell) or the cell's own text (a cell that is neither: listed in unread).
   MIT License, Copyright (c) 2026 Daniel Brady. */
(function (root) {
  'use strict';
  const D = root.TallyData;
  const tr = (x, v) => root.TALLY_T.tr(x, v);

  const MAX_BYTES = 64 * 1024 * 1024;
  const fail = (code, message) => ({ ok: false, code, message });
  const warn = (list, code, message, more) => { list.push(Object.assign({ code, message }, more || {})); };

  /* ---------- bytes or text in, checked text out ---------- */

  /* Returns { text, note } or a refusal. Shared with prism-pzfx.js, which allows the XML this reader refuses. */
  function textOf(input, opts) {
    const max = (opts && opts.maxBytes) || MAX_BYTES;
    let text, note = null;
    if (typeof input === 'string') {
      if (input.length > max) return fail('too-large', tr('The file is larger than {mb} MB, the most Tally reads from Prism.', { mb: Math.round(max / 1048576) }));
      text = input.replace(/^﻿/, '');
    } else {
      let b;
      if (input instanceof Uint8Array) b = input;
      else if (input instanceof ArrayBuffer || (input && typeof input.byteLength === 'number' && !ArrayBuffer.isView(input))) b = new Uint8Array(input);
      else if (ArrayBuffer.isView(input)) b = new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
      else return fail('not-text', tr('This is not a text file.'));
      if (b.length === 0) return fail('empty', tr('The file is empty.'));
      if (b.length > max) return fail('too-large', tr('The file is larger than {mb} MB, the most Tally reads from Prism.', { mb: Math.round(max / 1048576) }));
      if (b[0] === 0x50 && b[1] === 0x4b) return { zip: true };
      const decoded = D.decodeBytes(b);
      text = decoded.text.replace(/^﻿/, ''); note = decoded.note;
    }
    if (/^PK[\u0003\u0005\u0007]/.test(text)) return { zip: true };
    if (text.trim() === '') return fail('empty', tr('The file is empty.'));
    /* a NUL or another control character (tab and line breaks apart) means a binary file, not exported text */
    if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(text)) return fail('not-text', tr('This is not a text file.'));
    return { text, note };
  }
  const looksLikeXml = text => /^\s*<(\?xml|!DOCTYPE|GraphPadPrismFile)/i.test(text);

  function exportText(input, opts) {
    const t = textOf(input, opts);
    if (t.ok === false) return t;
    if (t.zip || looksLikeXml(t.text)) return fail('prism-file', tr('This is a Prism project file (.pzfx or .prism), not an exported table. In Prism, open the sheet, choose Export and save it as TXT.'));
    return t;
  }

  /* ---------- delimiter: the first of tab, semicolon, comma that gives every row one width ---------- */

  const widths = rows => { const w = new Set(); for (const r of rows) w.add(r.length); return w; };
  function split(text) {
    let comma = null;
    for (const delim of ['\t', ';', ',']) {
      let rows;
      try { rows = D.parseDelimited(text, delim).rows; } catch (e) { if (e && e.plain) return { tooLarge: e.message }; throw e; }
      if (delim === ',') comma = rows;
      const w = widths(rows);
      if (rows.length && w.size === 1 && rows[0].length > 1) return { rows, delim };
    }
    return { rows: null, comma };
  }
  /* the reader's own reason (data.js tooLarge, already through tr), as app.js shows it */
  const tooLarge = why => fail('too-large', tr('Tally cannot hold this table: {why}', { why }));

  /* ---------- numbers ---------- */

  const DOT = /^[+-]?(\d+\.\d*|\.\d+)([eE][+-]?\d+)?$/, COMMA = /^[+-]?\d+,\d+([eE][+-]?\d+)?$/, THOUSANDS = /^[+-]?[1-9]\d{0,2},\d{3}$/;
  /* A decimal comma is accepted only when the delimiter is not a comma, some cell is written with one and no cell
     is written with a decimal point: a file never mixes the two, and "1,234" beside "1.5" stays unread. */
  function decimalOf(cells, delim) {
    if (delim === ',') return '.';
    let commas = 0, thousands = 0, first = '';
    for (const c of cells) {
      const s = c.trim();
      if (DOT.test(s)) return '.';
      if (COMMA.test(s)) { commas++; if (THOUSANDS.test(s)) { thousands++; if (!first) first = s; } }
    }
    /* every comma cell could as well be a whole number with a thousands comma: 1,234 is 1.234 or 1234, and
       nothing in the file says which. Returned as { ambiguous }, and the file is refused rather than guessed. */
    if (commas && thousands === commas) return { ambiguous: first };
    return commas ? ',' : '.';
  }
  const ambiguous = d => fail('comma-ambiguous', tr('The numbers use a comma in a way that could mean either a decimal comma or thousands ("{first}" could be {a} or {b}), and Tally will not guess. In Prism, export again with a decimal point.', { first: d.ambiguous, a: d.ambiguous.replace(',', '.'), b: d.ambiguous.replace(',', '') }));
  const numberOf = (s, decimal) => D.parseNumber(decimal === ',' ? (s.indexOf('.') >= 0 ? 'x' : s.replace(',', '.')) : s);

  /* One cell to a value: a number, null for a blank, or its own text when it is neither (counted in t.unread). */
  function put(t, where, textCell, decimal) {
    const s = String(textCell === undefined || textCell === null ? '' : textCell).trim();
    if (s === '') { t.blanks++; return null; }
    const v = numberOf(s, decimal);
    if (v === null) { t.unread.push(Object.assign({}, where, { text: s })); return s; }
    t.values++;
    return v;
  }
  const emptyTable = () => ({ title: null, kind: null, rowTitles: null, x: null, groups: [], rows: 0, values: 0, blanks: 0, unread: [] });
  function unreadWarning(t, warnings) {
    if (!t.unread.length) return;
    warn(warnings, 'cells-not-numbers', root.TALLY_T.trn(t.unread.length,
      '{n} cell is neither a number nor blank (first: "{first}"). It was not read as a number and not treated as blank.',
      '{n} cells are neither numbers nor blank (first: "{first}"). They were not read as numbers and not treated as blank.',
      { first: t.unread[0].text }), { count: t.unread.length });
  }

  /* ---------- the data table ---------- */

  function readData(input, opts) {
    const t0 = exportText(input, opts);
    if (t0.ok === false) return t0;
    const s = split(t0.text);
    if (s.tooLarge) return tooLarge(s.tooLarge);
    if (!s.rows) return fail('ragged', tr('The rows do not all have the same number of cells with a tab, a semicolon or a comma between them, so this is not a table exported from Prism.'));
    const rows = s.rows, head = rows[0].map(c => c.trim()), body = rows.slice(1), warnings = [];
    if (head.every(c => c === '')) return fail('not-a-data-table', tr('The first row has no column titles. If this is a results sheet, open it as results.'));
    if (!body.length) return fail('no-data', tr('The table has column titles and no rows.'));
    if (t0.note) warn(warnings, 'encoding', tr('The file is not UTF-8 text; check that the titles read correctly.'), { encoding: t0.note });

    /* column 1 holds the row titles when its own title is blank and it holds text; an untitled first column of
       numbers could be either titles or data, so it is kept as data and said */
    let first = 0, rowTitles = null;
    if (head[0] === '') {
      const col = body.map(r => r[0].trim());
      if (col.some(c => c !== '' && D.parseNumber(c.replace(',', '.')) === null)) { rowTitles = col; first = 1; }
      else if (col.some(c => c !== '')) warn(warnings, 'first-column-untitled', tr('The first column has no title and holds only numbers. It was read as data; if it holds row titles, leave it out.'));
      else { rowTitles = col; first = 1; }
    }
    const cells = [];
    for (const r of body) for (let j = first; j < r.length; j++) cells.push(r[j]);
    const decimal = decimalOf(cells, s.delim);
    if (decimal.ambiguous) return ambiguous(decimal);
    if (decimal === ',') warn(warnings, 'decimal-comma', tr('The numbers are written with a decimal comma and were read that way (9,63 as 9.63). Check one value against Prism.'));

    /* adjacent columns with one title are the replicates of one group */
    const t = emptyTable();
    t.rowTitles = rowTitles; t.rows = body.length;
    let untitled = 0;
    for (let j = first; j < head.length; j++) {
      const last = t.groups[t.groups.length - 1];
      if (head[j] !== '' && last && last.title === head[j] && last.to === j - 1) { last.to = j; last.replicates++; }
      else { if (head[j] === '') untitled++; t.groups.push({ title: head[j], replicates: 1, subTitles: null, values: [], from: j, to: j }); }
    }
    const seen = new Set();
    for (const g of t.groups) {
      if (g.title !== '' && seen.has(g.title)) warn(warnings, 'title-repeated', tr('The title "{title}" is used by columns that are not side by side; they were kept as separate groups.', { title: g.title }), { title: g.title });
      seen.add(g.title);
    }
    if (untitled) warn(warnings, 'untitled-columns', root.TALLY_T.trn(untitled, '{n} column has no title.', '{n} columns have no title.'), { count: untitled });
    t.groups.forEach((g, gi) => {
      g.values = body.map((r, i) => { const out = []; for (let j = g.from; j <= g.to; j++) out.push(put(t, { group: gi, row: i, replicate: j - g.from }, r[j], decimal)); return out; });
      delete g.from; delete g.to;
    });
    unreadWarning(t, warnings);
    if (t.values === 0) return fail('no-data', tr('No cell in the table holds a number.'));
    return { ok: true, kind: 'data', table: t, delimiter: s.delim, decimal, warnings };
  }

  /* ---------- the results sheet ---------- */

  /* A CSV results sheet from Prism does not quote a cell that holds a comma ("F (2, 24) = 1.750"), so that row
     has one cell too many. Every such cell seen has the comma inside brackets: a cell that opens a bracket and
     does not close it is joined to the next. The repair counts only when all rows then have one width. */
  function repair(rows) {
    let joined = 0;
    const out = rows.map(r => {
      const o = [];
      for (let j = 0; j < r.length; j++) {
        let c = r[j], open = depth(c);
        while (open > 0 && j + 1 < r.length) { c += ',' + r[++j]; open = depth(c); joined++; }
        o.push(c);
      }
      return o;
    });
    return widths(out).size === 1 ? { rows: out, joined } : null;
  }
  function depth(s) { let d = 0; for (const ch of s) { if (ch === '(') d++; else if (ch === ')' && d > 0) d--; } return d; }

  const NUM = { '.': '[+-]?(?:\\d+\\.?\\d*|\\.\\d+)(?:[eE][+-]?\\d+)?', ',': '[+-]?\\d+(?:,\\d+)?(?:[eE][+-]?\\d+)?' };
  const FORMS = {};
  function forms(decimal) {
    if (FORMS[decimal]) return FORMS[decimal];
    const n = NUM[decimal];
    return (FORMS[decimal] = {
      number: new RegExp('^' + n + '$'),
      bound: new RegExp('^([<>])\\s*(' + n + ')$'),
      p: new RegExp('^P\\s*([=<>])\\s*(' + n + ')$'),
      f: new RegExp('^F\\s*\\(\\s*(' + n + ')\\s*[,;]\\s*(' + n + ')\\s*\\)\\s*=\\s*(' + n + ')$'),
      range: new RegExp('^(' + n + ') to (' + n + ')$'),
    });
  }
  /* One results cell. text is always the cell as printed; the number forms seen in the exports are also read:
     number, bound ("<0.0001"), p ("P=0.1953", "P<0.0001"), f ("F (2, 24) = 1.750"), range ("-0.4324 to 0.1676").
     valueText (lowText, highText) keeps the digits as printed, for halfUnit. Anything else stays text. */
  function cellOf(raw, decimal) {
    const text = String(raw === undefined || raw === null ? '' : raw).trim();
    if (text === '') return { kind: 'blank', text };
    const F = forms(decimal || '.'), val = s => Number(decimal === ',' ? s.replace(',', '.') : s);
    let m;
    if (F.number.test(text)) return { kind: 'number', text, value: val(text), valueText: text };
    if ((m = F.bound.exec(text))) return { kind: 'bound', text, op: m[1], value: val(m[2]), valueText: m[2] };
    if ((m = F.p.exec(text))) return { kind: 'p', text, op: m[1], value: val(m[2]), valueText: m[2] };
    if ((m = F.f.exec(text))) return { kind: 'f', text, dfn: val(m[1]), dfd: val(m[2]), value: val(m[3]), valueText: m[3] };
    if ((m = F.range.exec(text))) return { kind: 'range', text, low: val(m[1]), high: val(m[2]), lowText: m[1], highText: m[2] };
    return { kind: 'text', text };
  }
  /* Half a unit in the last digit printed: "107.8" -> 0.05, "24" -> 0.5, "1.5e-3" -> 0.00005. */
  function halfUnit(valueText) {
    const m = /^[+-]?(\d*)(?:[.,](\d*))?(?:[eE]([+-]?\d+))?$/.exec(String(valueText).trim());
    if (!m || (m[1] === '' && !m[2])) return NaN;
    return 0.5 * Math.pow(10, (m[3] ? Number(m[3]) : 0) - (m[2] ? m[2].length : 0));
  }

  /* Labels seen in Daniel's exports (English). They are matched to find facts, never shown as Tally's words. */
  const SEEN = { table: /^Table Analyzed$/i, mean: /^Mean of (.+)$/, factor: /^Number of (columns|rows) \((.+)\)$/, count: /^Number of values$/ };
  const norm = s => String(s).replace(/[‘’]/g, "'").replace(/\s+/g, ' ').trim().toLowerCase();

  function readResults(input, opts) {
    const t0 = exportText(input, opts);
    if (t0.ok === false) return t0;
    const s = split(t0.text), warnings = [];
    if (s.tooLarge) return tooLarge(s.tooLarge);
    let rows = s.rows, delim = s.delim, repaired = false;
    if (!rows) {
      const fixed = s.comma && s.comma.length && s.comma[0].length > 1 ? repair(s.comma) : null;
      if (!fixed) return fail('results-ragged', tr('The rows of this results sheet do not all have the same number of cells, so its numbers cannot be placed safely. In Prism, export the sheet as TXT instead of CSV.'));
      rows = fixed.rows; delim = ','; repaired = true;
      warn(warnings, 'csv-repaired', root.TALLY_T.trn(fixed.joined,
        '{n} cell held a comma that the CSV did not mark, and was put back together. The TXT export does not need this.',
        '{n} cells held a comma that the CSV did not mark, and were put back together. The TXT export does not need this.'), { count: fixed.joined });
    }
    if (t0.note) warn(warnings, 'encoding', tr('The file is not UTF-8 text; check that the titles read correctly.'), { encoding: t0.note });
    const all = [];
    for (const r of rows) for (let j = 1; j < r.length; j++) all.push(r[j]);
    const decimal = decimalOf(all, delim);
    if (decimal.ambiguous) return ambiguous(decimal);
    if (decimal === ',') warn(warnings, 'decimal-comma', tr('The numbers are written with a decimal comma and were read that way (9,63 as 9.63). Check one value against Prism.'));

    /* a label with no space before it starts a section; the rows under it are indented; an indented label with
       no cells names a family for the deeper rows that follow */
    const sections = [];
    let sec = null, family = null;
    for (const r of rows) {
      const raw = r[0], label = raw.trim();
      const cells = r.slice(1).map(c => cellOf(c, decimal));
      while (cells.length && cells[cells.length - 1].kind === 'blank') cells.pop();
      if (label === '' && !cells.length) continue;
      const indent = raw.length - raw.replace(/^ +/, '').length;
      if (indent === 0 || !sec) { sec = { title: label, header: cells.map(c => c.text), rows: [], families: [] }; sections.push(sec); family = null; continue; }
      if (family && indent <= family.indent) family = null;
      if (!cells.length) { family = { label, indent }; sec.families.push(label); continue; }
      /* no prototype: a heading may be any text ("constructor", "__proto__") and is only ever a key */
      const by = Object.create(null);
      sec.header.forEach((h, k) => { if (h !== '' && cells[k] && !(h in by)) by[h] = cells[k]; });
      sec.rows.push({ label, indent, family: family ? family.label : null, cells, by });
    }
    if (!sections.length) return fail('no-data', tr('The results sheet holds no rows.'));

    const out = { ok: true, kind: 'results', tableAnalysed: null, test: null, columnsUsed: null, factors: null, nValues: null, sections, repaired, delimiter: delim, decimal, warnings };
    const names = [];
    for (const a of (opts && opts.map && opts.map.analyses) || []) for (const p of a.printed || []) names.push([norm(p), a, p]);
    /* The design is the one cell a sheet prints beside the test's title ("Ordinary"; column headings are several
       cells and are not a design). A title names a test only together with its design: a map entry that lists
       designs (variant) matches only those, and an entry that lists none matches only a sheet that prints none.
       Any other design is another test under the same title, so nothing is named. */
    const designOf = sc => { const said = sc.header.filter(h => h !== ''); return said.length === 1 ? said[0] : null; };
    const fits = (a, design) => (Array.isArray(a.variant) && a.variant.length ? design !== null && a.variant.some(v => norm(v) === norm(design)) : design === null);
    const used = [], factors = {};
    for (const sc of sections) {
      if (SEEN.table.test(sc.title) && sc.header[0]) out.tableAnalysed = sc.header[0];
      if (!out.test) {
        const design = designOf(sc), hit = names.find(n => n[0] === norm(sc.title) && fits(n[1], design));
        if (hit) out.test = { printed: sc.title, variant: design, ids: hit[1].ids.slice(), state: hit[1].state || null, table: hit[1].table || null };
      }
      for (const row of sc.rows) {
        let m;
        if ((m = SEEN.mean.exec(row.label))) used.push(m[1]);
        else if ((m = SEEN.factor.exec(row.label)) && row.cells[0] && row.cells[0].kind === 'number') factors[m[1]] = { name: m[2], levels: row.cells[0].value };
        else if (SEEN.count.test(row.label) && row.cells[0] && row.cells[0].kind === 'number') out.nValues = row.cells[0].value;
      }
    }
    if (used.length) out.columnsUsed = used;
    if (factors.rows || factors.columns) out.factors = { rows: factors.rows || null, columns: factors.columns || null };
    if (!out.tableAnalysed) warn(warnings, 'table-not-named', tr('The sheet does not say which table was analysed.'));
    if (!out.test) warn(warnings, 'test-not-named', tr('The sheet does not name a test that Tally knows, so none was assumed.'));
    if (!out.columnsUsed) warn(warnings, 'columns-not-named', tr('The sheet does not say which columns were analysed, so none were assumed.'));
    return out;
  }
  /* The row of a section by its label (and the section by its title): find(result, 'ANOVA table', 'Residual'). */
  function find(result, title, label) {
    const sc = result.sections.find(x => norm(x.title) === norm(title));
    if (!sc || label === undefined) return sc || null;
    return sc.rows.find(r => norm(r.label) === norm(label)) || null;
  }

  root.TallyPrism = Object.assign(root.TallyPrism || {}, { MAX_BYTES, readData, readResults, cellOf, halfUnit, find,
    _shared: { fail, warn, textOf, put, emptyTable, unreadWarning } });
})(typeof globalThis !== 'undefined' ? globalThis : this);
