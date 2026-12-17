/* Tally reader for the data tables of a GraphPad Prism .pzfx file (Oscail Office), job prism-reader step 5.
   Loads after data.js, i18n.js and prism-export.js; gives tables in the shape prism-export.js gives.
   Tally's own reader, written from five sample files with a stated licence (tests/fixtures/prism/pzfx/) and from
   nothing else: no GraphPad code, schema file or wording (docs/jobs/prism-explore/LEGAL.md). "Prism" names the
   product the file came from; Tally is not affiliated with GraphPad Software, LLC.

   The file is untrusted. The XML is read by the small reader below, which builds no document, runs nothing and
   fetches nothing: a document type or entity declaration is refused (so no entity can be defined, inside or
   outside the file), only the five standard entities and numbered characters are decoded, depth, size and cell
   count are bounded, and every refusal has a code and a plain sentence. The part that holds analyses, graphs and
   layouts is Prism's own binary: it is skipped, never decoded, and said. A .prism file (a zip) is refused.
   Nothing about who made the file (login names, dates, project notes) is read or returned.

   TallyPrism.readPzfx(input, opts) -> { ok: true, kind: 'pzfx', tables: [table], binaryParts, warnings }
                                    or { ok: false, code, message }
   table: as in prism-export.js, plus id, tableType, xFormat, yFormat and marked (cells carrying a mark, as Prism
   puts on a value left out of its analyses: null in values, counted as neither value nor blank, and listed
   with their text, for the caller to decide).
   MIT License, Copyright (c) 2026 Daniel Brady. */
(function (root) {
  'use strict';
  const D = root.TallyData, P = root.TallyPrism, S = P._shared;
  const tr = (x, v) => root.TALLY_T.tr(x, v), trn = (...a) => root.TALLY_T.trn(...a);
  const MAX_DEPTH = 32;

  class Refuse extends Error { constructor(code, message) { super(message); this.code = code; } }
  const malformed = () => new Refuse('xml-malformed', tr('The file is damaged: its markup does not close properly.'));

  /* ---------- a small XML reader: calls on.open(name, attrs), on.text(text), on.close(name) ---------- */

  const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
  function decode(s) {
    if (s.indexOf('&') < 0) return s;
    return s.replace(/&([^;&<\s]{0,12})(;?)/g, (m, name, semi) => {
      if (semi && Object.prototype.hasOwnProperty.call(ENT, name)) return ENT[name];
      const n = semi && /^#x[0-9a-fA-F]{1,6}$/.test(name) ? parseInt(name.slice(2), 16) : semi && /^#[0-9]{1,7}$/.test(name) ? parseInt(name.slice(1), 10) : -1;
      /* a character XML allows: tab, line breaks, and everything from space up, without the surrogates */
      if (n === 9 || n === 10 || n === 13 || (n >= 32 && n <= 0x10ffff && !(n >= 0xd800 && n <= 0xdfff) && n !== 0xfffe && n !== 0xffff)) return String.fromCodePoint(n);
      throw new Refuse('xml-entity', tr('The file uses a text shortcut Tally does not accept ("{name}"), so it was not opened.', { name: m.slice(0, 14) }));
    });
  }
  const NAME = /^[A-Za-z_][\w.\-]*(:[A-Za-z_][\w.\-]*)?$/;
  const local = n => { const i = n.indexOf(':'); return i < 0 ? n : n.slice(i + 1); };
  function attrsOf(s) {
    const out = {}, re = /\s+([^\s=<>"'\/]+)\s*=\s*(?:"([^"<]*)"|'([^'<]*)')/y;
    let i = 0, m;
    re.lastIndex = 0;
    while ((m = re.exec(s))) { if (!NAME.test(m[1]) || m[1] in out) throw malformed(); out[m[1]] = decode(m[2] !== undefined ? m[2] : m[3]); i = re.lastIndex; }
    if (s.slice(i).trim() !== '') throw malformed();
    return out;
  }
  function walk(x, on) {
    const stack = [];
    let i = 0, roots = 0;
    const n = x.length;
    while (i < n) {
      const lt = x.indexOf('<', i);
      const chunk = x.slice(i, lt < 0 ? n : lt);
      if (stack.length) on.text(chunk, false); else if (chunk.trim() !== '') throw malformed();
      if (lt < 0) break;
      if (x.startsWith('<!--', lt)) { const e = x.indexOf('-->', lt + 4); if (e < 0) throw malformed(); i = e + 3; continue; }
      if (x.startsWith('<![CDATA[', lt)) { const e = x.indexOf(']]>', lt + 9); if (e < 0 || !stack.length) throw malformed(); on.text(x.slice(lt + 9, e), true); i = e + 3; continue; }
      if (x.startsWith('<!', lt)) throw new Refuse('xml-doctype', tr('The file declares its own document type or text shortcuts. Tally does not open such a file, because they can be used to make a computer read other files.'));
      if (x.startsWith('<?', lt)) { const e = x.indexOf('?>', lt + 2); if (e < 0) throw malformed(); i = e + 2; continue; }
      /* the end of the tag: the first > outside a quoted attribute value */
      let e = lt + 1, q = '';
      for (; e < n; e++) { const c = x[e]; if (q) { if (c === q) q = ''; } else if (c === '"' || c === "'") q = c; else if (c === '>') break; else if (c === '<') throw malformed(); }
      if (e >= n) throw malformed();
      let body = x.slice(lt + 1, e);
      i = e + 1;
      if (body[0] === '/') {
        const name = body.slice(1).trim();
        if (!stack.length || stack[stack.length - 1] !== name) throw malformed();
        stack.pop(); on.close(local(name), stack.length);
        continue;
      }
      const selfClosed = body[body.length - 1] === '/';
      if (selfClosed) body = body.slice(0, -1);
      const sp = body.search(/\s/), name = sp < 0 ? body : body.slice(0, sp);
      if (!NAME.test(name)) throw malformed();
      if (!stack.length && ++roots > 1) throw malformed();
      if (stack.length >= MAX_DEPTH) throw new Refuse('xml-too-deep', tr('The file is nested more deeply than any Prism file; it was not opened.'));
      on.open(local(name), sp < 0 ? '' : body.slice(sp), stack.length);
      if (selfClosed) on.close(local(name), stack.length); else stack.push(name);
    }
    if (stack.length || !roots) throw malformed();
  }

  /* ---------- the tables ---------- */

  /* what each table type seen in the samples is in Tally's words (prism-map.json holds the same list) */
  const KINDS = { OneWay: 'column', TwoWay: 'grouped', XY: 'xy', Survival: 'survival' };
  /* top-level parts known to hold no table data; Created and Info name people and dates and are never read */
  const QUIET = new Set(['Created', 'Info', 'InfoSequence', 'TableSequence']);

  function readPzfx(input, opts) {
    const t0 = S.textOf(input, opts);
    if (t0.ok === false) return t0;
    if (t0.zip) return S.fail('prism-zip', tr('This is a .prism file, which is a zip archive. Tally does not read it yet; in Prism, save the project as .pzfx or export the table as TXT.'));
    const x = t0.text, warnings = [];
    if (!/^\s*</.test(x)) return S.fail('not-pzfx', tr('This is not a .pzfx file.'));
    const enc = /^\s*<\?xml[^?]*?encoding\s*=\s*["']([^"']*)["']/.exec(x);
    if (enc && !/^utf-?(8|16)$/i.test(enc[1])) return S.fail('xml-encoding', tr('The file says its text is in "{name}", which Tally does not read from a Prism file.', { name: enc[1].slice(0, 30) }));
    if (t0.note) S.warn(warnings, 'encoding', tr('The file is not UTF-8 text; check that the titles read correctly.'), { encoding: t0.note });

    const maxCells = (opts && opts.maxCells) || D.LIMITS.cells;
    const tables = [], unknown = new Set();
    let binaryParts = 0, cells = 0, places = 0, isRoot = false;
    /* The limit counts every cell, sub-column and column as it opens, and then every place a table would hold
       (rows x sub-columns, an empty column or sub-column included, summed over all tables) before any of it is
       laid out: a few empty tags beside one long column must not make a small file ask for a huge table. */
    const big = () => new Refuse('too-large', tr('The file has more cells than a Tally table can hold.'));
    const counted = () => { if (++cells > maxCells) throw big(); };
    const placesOf = tb => {
      let rows = 0, wide = 0;
      for (const c of tb.cols) { wide += Math.max(1, c.subs.length); for (const s of c.subs) if (s.length > rows) rows = s.length; }
      return rows * wide;
    };
    let table = null, col = null, sub = null, cell = null, title = null;   /* what is open now */
    const on = {
      open(name, rest, depth) {
        if (depth === 0) {
          if (name !== 'GraphPadPrismFile') throw new Refuse('not-pzfx', tr('This is not a .pzfx file.'));
          isRoot = true; return;
        }
        if (depth === 1) {
          if (name === 'Table') { const a = attrsOf(rest); table = { id: a.ID || null, a, title: '', cols: [], other: new Set() }; }
          else if (name === 'Template') binaryParts++;
          else if (!QUIET.has(name)) unknown.add(name);
          return;
        }
        if (!table) return;
        if (depth === 2) {
          if (name === 'Title') title = { of: table, text: '' };
          else if (/Column$/.test(name) || name === 'SubColumnTitles') { counted(); col = { tag: name, a: attrsOf(rest), title: '', subs: [] }; table.cols.push(col); }
          else table.other.add(name);
        } else if (depth === 3 && col) {
          if (name === 'Title') title = { of: col, text: '' };
          else if (name === 'Subcolumn') { counted(); sub = []; col.subs.push(sub); }
        } else if (depth === 4 && sub && name === 'd') {
          counted();
          cell = { text: '', marks: Object.keys(attrsOf(rest)) };
        }
      },
      text(s, literal) {
        const to = cell || title;
        if (to) to.text += literal ? s : decode(s);
      },
      close(name, depth) {
        if (depth === 4 && cell && name === 'd') { sub.push(cell); cell = null; }
        else if (depth === 3 && name === 'Subcolumn') sub = null;
        else if (title && ((depth === 3 && title.of === col) || (depth === 2 && title.of === table)) && name === 'Title') { title.of.title = title.text.replace(/\s+/g, ' ').trim(); title = null; }
        else if (depth === 2 && col && name === col.tag) col = null;
        else if (depth === 1 && name === 'Table' && table) {
          places += placesOf(table);
          if (places > maxCells) throw big();
          tables.push(build(table, warnings)); table = null;
        }
      },
    };
    try { walk(x, on); } catch (e) { if (e instanceof Refuse) return S.fail(e.code, e.message); throw e; }
    if (!isRoot) return S.fail('not-pzfx', tr('This is not a .pzfx file.'));
    if (!tables.length) return S.fail('no-tables', tr('The file holds no data table.'));
    if (binaryParts) S.warn(warnings, 'analyses-not-read', tr('The analyses, graphs and layouts of this file are stored in a form only Prism reads. Tally read the data tables and nothing else.'));
    if (unknown.size) S.warn(warnings, 'parts-not-read', tr('Parts of the file that Tally does not know were not read: {names}.', { names: [...unknown].slice(0, 10).join(', ') }), { names: [...unknown] });
    return { ok: true, kind: 'pzfx', tables, binaryParts, warnings };
  }

  function build(src, warnings) {
    const t = S.emptyTable(), a = src.a, name = src.title || src.id || '';
    const say = (code, message, more) => S.warn(warnings, code, message, Object.assign({ table: src.id }, more || {}));
    t.id = src.id; t.title = src.title || null;
    t.tableType = a.TableType || null; t.xFormat = a.XFormat || null; t.yFormat = a.YFormat || null; t.marked = [];
    t.kind = a.ExtTableType === 'Nested' ? 'nested' : (a.ExtTableType === undefined && Object.prototype.hasOwnProperty.call(KINDS, a.TableType) ? KINDS[a.TableType] : null);
    if (!t.kind) say('table-kind-unknown', tr('Table "{name}" is of a kind Tally has not seen; its cells were read as written.', { name }));
    let rows = 0;
    for (const c of src.cols) if (c.tag !== 'SubColumnTitles') for (const s of c.subs) if (s.length > rows) rows = s.length;
    t.rows = rows;
    const texts = s => Array.from({ length: rows }, (_, i) => (s[i] ? s[i].text.trim() : ''));
    const group = (c, where) => {
      const g = { title: c.title, replicates: c.subs.length, subTitles: null, values: Array.from({ length: rows }, () => []) };
      c.subs.forEach((s, k) => {
        for (let i = 0; i < rows; i++) {
          if (!s[i]) { t.blanks++; g.values[i].push(null); continue; }   /* past the end of a shorter sub-column */
          const at = Object.assign({}, where, { row: i, replicate: k });
          /* a marked cell (Prism can mark a value as left out of its analyses) never enters the values */
          if (s[i].marks.length) { t.marked.push(Object.assign({}, at, { marks: s[i].marks, text: s[i].text.trim() })); g.values[i].push(null); continue; }
          g.values[i].push(S.put(t, at, s[i].text, '.'));
        }
      });
      if (c.a.Subcolumns !== undefined && Number(c.a.Subcolumns) !== c.subs.length) say('subcolumn-count', tr('Column "{title}" of table "{name}" says it has {said} sub-columns and holds {held}; what it holds was read.', { title: c.title, name, said: c.a.Subcolumns, held: c.subs.length }));
      return g;
    };
    let xCol = null, subTitles = null;
    for (const c of src.cols) {
      if (c.tag === 'YColumn') t.groups.push(group(c, { group: t.groups.length }));
      else if (c.tag === 'XColumn' && !xCol) { xCol = c; t.x = group(c, { x: true }); }
      else if (c.tag === 'RowTitlesColumn' && !t.rowTitles) { const r = texts(c.subs[0] || []); if (r.some(v => v !== '')) t.rowTitles = r; }
      else if (c.tag === 'SubColumnTitles') {
        if (c.subs.every(s => s.length <= 1)) subTitles = c.subs.map(s => (s[0] ? s[0].text.trim() : ''));
        else say('subcolumn-titles-unclear', tr('The sub-column titles of table "{name}" are laid out in a way Tally has not seen; they were left out.', { name }));
      } else if (c.tag === 'XAdvancedColumn' && xCol && same(c, xCol)) { /* a second copy of the X column, cell for cell */ }
      else say('column-not-read', tr('A column of a kind Tally does not know ({kind}) in table "{name}" was not read.', { kind: c.tag, name }), { column: c.tag });
    }
    if (subTitles) for (const g of t.groups) if (g.replicates === subTitles.length) g.subTitles = subTitles.slice();
    if (t.yFormat && t.yFormat !== 'replicates' && t.groups.some(g => g.replicates > 1)) say('subcolumns-not-replicates', tr('The sub-columns of table "{name}" are not replicates (Prism calls their layout "{format}"). They were read as written; do not analyse them as repeated measurements.', { name, format: t.yFormat }), { format: t.yFormat });
    if (src.other.size) say('parts-not-read', tr('Parts of the file that Tally does not know were not read: {names}.', { names: [...src.other].slice(0, 10).join(', ') }), { names: [...src.other] });
    if (t.marked.length) say('cells-marked', trn(t.marked.length,
      '{n} cell of table "{name}" carries a mark (Prism can mark a value as left out). It was left out of the values and is listed.',
      '{n} cells of table "{name}" carry a mark (Prism can mark a value as left out). They were left out of the values and are listed.', { name }), { count: t.marked.length });
    const before = warnings.length;
    S.unreadWarning(t, warnings);
    if (warnings.length > before) warnings[warnings.length - 1].table = src.id;
    return t;
  }
  const same = (a, b) => a.subs.length === b.subs.length && a.subs.every((s, k) => s.length === b.subs[k].length && s.every((c, i) => c.text.trim() === b.subs[k][i].text.trim()));

  P.readPzfx = readPzfx;
})(typeof globalThis !== 'undefined' ? globalThis : this);
