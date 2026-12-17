/* Tally reader for Excel .xlsx workbooks (Oscail Office), job excel-e. Loads after i18n.js; needs nothing else.
   Tally's own reader, written from the published file format (ECMA-376 for the workbook parts, the ZIP
   application note for the container) and from nothing else: no code, wording or library of Excel or of any
   other reader. "Excel" names the product the file came from; Tally is not affiliated with Microsoft.

   The file is untrusted. Each rule below has a code, a plain sentence and a test.
   Container: the bytes must start as a zip and end with one directory; a directory that disagrees with itself,
   an entry that is encrypted, named twice, named with a path trick (.., a leading slash, a backslash, a drive
   letter) or laid over another entry is refused. Nothing is ever written to disk and no name is used as a path.
   Unzipping uses the platform's DecompressionStream; only the parts that are needed are unzipped, each stopped
   at its stated size, with a cap on the total, on the ratio and a checksum on the result.
   XML: read by the small reader below, which builds no document, runs nothing and fetches nothing: a document
   type or entity declaration is refused, only the five standard entities and numbered characters are decoded.
   Links out of the file (external targets) are never followed. Macros are never read or run.
   Nothing about who made the file (author, company, dates inside the file) is read or returned.

   TallyExcel.readXlsx(bytes, opts) -> Promise of
     { ok: true, kind: 'xlsx', file: { name, size, modified, sha256 }, date1904, sheets: [sheet], warnings }
     or { ok: false, code, message }. It never throws.
   opts: name (the file's name; folders are dropped), lastModified (milliseconds or a Date), limits (see LIMITS).
   sheet: { name, index, hidden, state ('visible' | 'hidden' | 'veryHidden'), kind ('worksheet' | 'chart' |
     'dialog' | 'macro' | 'other'), rows, cols, cells, merged, hiddenRows, hiddenCols }
   cells: only the cells the file holds, in reading order (by row, then column), each
     { row, col, type, value } with row and col counted from 0 and type one of
       'text' (string), 'number' (number), 'boolean' (true or false), 'empty' (null),
       'date' (text: 'YYYY-MM-DD', 'YYYY-MM-DDTHH:MM:SS' or 'HH:MM:SS', with part 'date' | 'datetime' | 'time'
               and serial, the number Excel stored), 'error' (Excel's own error text, such as '#DIV/0!').
     A formula cell has formula: true and the value Excel saved for it; the formula itself is not read.
     A number shown as elapsed time ([h]:mm) stays a number of days, with elapsed: true.
   merged: [{ ref, top, left, bottom, right }]; the value of a merged block is in its top left cell.
   hiddenRows: [row]; hiddenCols: [[first, last]].
   warnings: [{ code, message, sheet, count }]. Sheet names and cell text come from the file, also inside a
   warning's message: escape them like any other text before they reach the page.
   MIT License, Copyright (c) 2026 Daniel Brady. */
(function (root) {
  'use strict';
  const tr = (x, v) => root.TALLY_T.tr(x, v), trn = (...a) => root.TALLY_T.trn(...a);
  const MIB = 1048576;
  /* bytes: the file; entries: files in the zip; inflated: all unzipped parts together; ratio: unzipped over
     zipped size of one part, checked from ratioFrom bytes up; textChars: all text handed to cells together;
     cells, merged (blocks) and hiddenRanges (runs of hidden columns) are counted over the whole workbook */
  const LIMITS = Object.freeze({ bytes: 100 * MIB, entries: 10000, inflated: 256 * MIB, ratio: 200, ratioFrom: MIB,
    sheets: 1000, strings: 5e6, cells: 2e6, textChars: 100e6, merged: 100000, hiddenRanges: 100000, depth: 64 });
  const MAX_ROW = 1048576, MAX_COL = 16384, PIECE = 65536;

  class Refuse extends Error { constructor(code, message) { super(message); this.code = code; } }
  const fail = (code, message) => ({ ok: false, code, message });
  const damaged = () => new Refuse('zip-damaged', tr('The file is damaged: its contents list does not match the file. Open it in Excel and save it again.'));
  const malformed = () => new Refuse('xml-malformed', tr('The file is damaged: its markup does not close properly.'));
  const missing = () => new Refuse('missing-part', tr('The file is damaged: a part of the workbook it names is not inside it.'));
  const mb = n => Math.max(1, Math.round(n / MIB));

  /* ---------- SHA-256 (the platform's when it has one, else the one below; both are tested) ---------- */

  const K = new Uint32Array([0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2]);
  function sha256(b) {
    const n = b.length, total = ((n + 9 + 63) >> 6) << 6, tail = new Uint8Array(total - (n & ~63));
    tail.set(b.subarray(n & ~63));
    tail[n & 63] = 0x80;
    const tv = new DataView(tail.buffer);
    tv.setUint32(tail.length - 8, Math.floor(n / 0x20000000)); tv.setUint32(tail.length - 4, (n << 3) >>> 0);
    const h = new Uint32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]), w = new Uint32Array(64);
    const block = (src, p) => {
      for (let i = 0; i < 16; i++, p += 4) w[i] = ((src[p] << 24) | (src[p + 1] << 16) | (src[p + 2] << 8) | src[p + 3]) >>> 0;
      for (let i = 16; i < 64; i++) {
        const x = w[i - 15], y = w[i - 2];
        w[i] = (w[i - 16] + (((x >>> 7) | (x << 25)) ^ ((x >>> 18) | (x << 14)) ^ (x >>> 3)) + w[i - 7] + (((y >>> 17) | (y << 15)) ^ ((y >>> 19) | (y << 13)) ^ (y >>> 10))) >>> 0;
      }
      let a = h[0], bb = h[1], c = h[2], d = h[3], e = h[4], f = h[5], g = h[6], hh = h[7];
      for (let i = 0; i < 64; i++) {
        const t1 = (hh + (((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7))) + ((e & f) ^ (~e & g)) + K[i] + w[i]) >>> 0;
        const t2 = ((((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10))) + ((a & bb) ^ (a & c) ^ (bb & c))) >>> 0;
        hh = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = bb; bb = a; a = (t1 + t2) >>> 0;
      }
      h[0] += a; h[1] += bb; h[2] += c; h[3] += d; h[4] += e; h[5] += f; h[6] += g; h[7] += hh;
    };
    for (let p = 0; p + 64 <= n; p += 64) block(b, p);
    for (let p = 0; p < tail.length; p += 64) block(tail, p);
    let out = '';
    for (let i = 0; i < 8; i++) out += h[i].toString(16).padStart(8, '0');
    return out;
  }
  async function fingerprint(b) {
    const c = root.crypto;
    if (c && c.subtle && typeof c.subtle.digest === 'function') {
      try {
        const d = new Uint8Array(await c.subtle.digest('SHA-256', b));
        let out = '';
        for (let i = 0; i < d.length; i++) out += d[i].toString(16).padStart(2, '0');
        if (out.length === 64) return out;
      } catch (e) { /* fall through to our own */ }
    }
    return sha256(b);
  }

  /* ---------- the zip container ---------- */

  const u16 = (b, i) => b[i] | (b[i + 1] << 8);
  const u32 = (b, i) => (b[i] | (b[i + 1] << 8) | (b[i + 2] << 16) | (b[i + 3] << 24)) >>> 0;
  let CRC = null;
  function crc32(b) {
    if (!CRC) { CRC = new Int32Array(256); for (let i = 0; i < 256; i++) { let c = i; for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1; CRC[i] = c; } }
    let c = -1;
    for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8);
    return (c ^ -1) >>> 0;
  }
  const badPath = () => new Refuse('zip-path', tr('The file was not opened: something inside it has a name that points outside the file. Open it in Excel and save it again.'));
  const zip64 = () => new Refuse('zip64', tr('The file is packed in a way used for files over 4 GB, which Tally does not read. Open it in Excel and save it again.'));

  /* the directory at the end of the zip: { byName: Map(lower-case name -> entry), dataEnd } */
  function directory(b, L) {
    const n = b.length;
    if (n >= 8 && u32(b, 0) === 0xe011cfd0 && u32(b, 4) === 0xe11ab1a1) throw new Refuse('old-or-locked', tr('This is an older Excel file (.xls) or one protected with a password. In Excel, save it as .xlsx without a password.'));
    if (n < 22 || u32(b, 0) !== 0x04034b50) throw new Refuse('not-xlsx', tr('This is not an Excel .xlsx file.'));
    let e = -1;
    for (let i = n - 22, stop = Math.max(0, n - 22 - 65535); i >= stop; i--) if (u32(b, i) === 0x06054b50 && i + 22 + u16(b, i + 20) === n) { e = i; break; }
    if (e < 0) throw damaged();
    const total = u16(b, e + 10), cdSize = u32(b, e + 12), cdOff = u32(b, e + 16);
    if (total === 0xffff || cdSize === 0xffffffff || cdOff === 0xffffffff) throw zip64();
    if (u16(b, e + 4) || u16(b, e + 6) || u16(b, e + 8) !== total || cdOff + cdSize > e) throw damaged();
    if (total > L.entries) throw new Refuse('zip-entries', tr('The file holds more than {n} parts, more than any workbook Tally reads.', { n: L.entries }));
    const dec = new root.TextDecoder('utf-8'), byName = new Map(), all = [];
    let p = cdOff;
    for (let k = 0; k < total; k++) {
      if (p + 46 > cdOff + cdSize || u32(b, p) !== 0x02014b50) throw damaged();
      const flags = u16(b, p + 8), nl = u16(b, p + 28), el = u16(b, p + 30), cl = u16(b, p + 32);
      const ent = { method: u16(b, p + 10), crc: u32(b, p + 16), csize: u32(b, p + 20), usize: u32(b, p + 24), offset: u32(b, p + 42), start: 0, end: 0 };
      if (p + 46 + nl + el + cl > cdOff + cdSize) throw damaged();
      if (ent.csize === 0xffffffff || ent.usize === 0xffffffff || ent.offset === 0xffffffff) throw zip64();
      if (flags & 0x2041) throw new Refuse('zip-encrypted', tr('The file is protected with a password. In Excel, save it without a password.'));
      /* the name in the directory and the name in front of the data must be the same bytes */
      const o = ent.offset;
      if (o + 30 > cdOff || u32(b, o) !== 0x04034b50 || u16(b, o + 26) !== nl) throw damaged();
      for (let i = 0; i < nl; i++) if (b[o + 30 + i] !== b[p + 46 + i]) throw damaged();
      ent.start = o + 30 + nl + u16(b, o + 28); ent.end = ent.start + ent.csize;
      if (ent.end > cdOff) throw damaged();
      let name = dec.decode(b.subarray(p + 46, p + 46 + nl));
      p += 46 + nl + el + cl;
      if (name === '') throw damaged();
      if (name.indexOf('\\') >= 0 || name.indexOf('\0') >= 0 || name[0] === '/' || /^[A-Za-z]:/.test(name)) throw badPath();
      const isDir = name[name.length - 1] === '/';
      if (isDir) name = name.slice(0, -1);
      for (const seg of name.split('/')) if (seg === '' || seg === '.' || seg === '..') throw badPath();
      const key = name.toLowerCase();
      if (byName.has(key)) throw new Refuse('zip-duplicate', tr('The file was not opened: two parts inside it have the same name, so it is not clear which one holds the data.'));
      ent.isDir = isDir;
      byName.set(key, ent); all.push(ent);
    }
    if (p !== cdOff + cdSize) throw damaged();
    all.sort((x, y) => x.offset - y.offset);
    for (let i = 1; i < all.length; i++) if (all[i].offset < all[i - 1].end) throw new Refuse('zip-overlap', tr('The file was not opened: parts inside it are laid over each other, as in a file made to exhaust a computer.'));
    return byName;
  }

  /* one part, unzipped: never more than its stated size, the total cap or the ratio cap */
  async function inflate(b, ent, L, used) {
    if (ent.usize > L.inflated - used.n) throw new Refuse('zip-too-large', tr('The file unpacks to more than {mb} MB, the most Tally reads from Excel.', { mb: mb(L.inflated) }));
    if (ent.usize > L.ratioFrom && ent.usize > ent.csize * L.ratio) throw new Refuse('zip-ratio', tr('The file was not opened: a part of it unpacks to more than {n} times its size, as in a file made to exhaust a computer.', { n: L.ratio }));
    used.n += ent.usize;
    const src = b.subarray(ent.start, ent.end);
    let out;
    if (ent.method === 0) { if (ent.csize !== ent.usize) throw damaged(); out = src; }
    else if (ent.method === 8) {
      if (typeof root.DecompressionStream !== 'function') throw new Refuse('no-unzip', tr('This computer cannot unpack Excel files here. Save the sheet as CSV in Excel and open that.'));
      out = new Uint8Array(ent.usize);
      let n = 0, lied = false;
      /* fed in pieces of 64 KB, each awaited, so that what comes out is checked against the stated size as it comes */
      const ds = new root.DecompressionStream('deflate-raw'), w = ds.writable.getWriter(), r = ds.readable.getReader();
      let stop = false, failed = false;
      const feed = (async () => {
        try {
          for (let p = 0; p < src.length && !stop; p += PIECE) { await w.ready; if (stop) return; await w.write(src.subarray(p, Math.min(src.length, p + PIECE))); }
          if (!stop) await w.close();
        } catch (e) { /* the reading side reports it */ }
      })();
      try {
        for (;;) {
          const { done, value } = await r.read();
          if (done) break;
          if (n + value.length > ent.usize) { lied = true; break; }
          out.set(value, n); n += value.length;
        }
      } catch (e) { failed = true; }
      stop = true;
      if (lied || failed) { r.cancel().catch(() => {}); w.abort().catch(() => {}); } else await feed;
      if (failed) throw damaged();
      if (lied || n !== ent.usize) throw new Refuse('zip-size', tr('The file was not opened: a part of it is not the size the file says it is.'));
    } else throw new Refuse('zip-method', tr('The file is packed in a way Tally does not read. Open it in Excel and save it again.'));
    if (crc32(out) !== ent.crc) throw new Refuse('zip-crc', tr('The file is damaged: a part of it fails its checksum. Open it in Excel and save it again.'));
    return out;
  }

  function textOf(b) {
    let enc = 'utf-8';
    if (b.length >= 2 && b[0] === 0xff && b[1] === 0xfe) enc = 'utf-16le'; else if (b.length >= 2 && b[0] === 0xfe && b[1] === 0xff) enc = 'utf-16be';
    const bad = name => new Refuse('xml-encoding', tr('The file says its text is in "{name}", which Tally does not read from Excel.', { name: String(name).replace(/[^\w. \-]/g, '').slice(0, 30) }));
    let x;
    try { x = new root.TextDecoder(enc, { fatal: true }).decode(b); } catch (e) { throw bad(enc === 'utf-8' ? tr('damaged UTF-8') : enc); }
    const m = /^\s*<\?xml[^?]*?encoding\s*=\s*["']([^"']*)["']/.exec(x.slice(0, 200));
    if (m && !/^utf-?(8|16)$/i.test(m[1])) throw bad(m[1]);
    return x;
  }

  /* ---------- a small XML reader: calls on.open(name, attrText, depth, parent), on.text(text, cdata), on.close(name, depth) ---------- */

  const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
  /* one pass with indexOf: runs between entities are copied as they are, each entity is looked up by hand and the
     result is written into a 16-bit buffer (never more units than the input has), so the cost is linear in time and
     in memory however many entities there are */
  const refuseEntity = m => new Refuse('xml-entity', tr('The file uses a text shortcut Tally does not accept ("{name}"), so it was not opened.', { name: m.replace(/[^\w#&;]/g, '').slice(0, 14) }));
  function decode(s) {
    let at = s.indexOf('&');
    if (at < 0) return s;
    const n = s.length, buf = new Uint16Array(n), parts = [];
    let o = 0, from = 0;
    const flush = () => { for (let k = 0; k < o; k += 8192) parts.push(String.fromCharCode.apply(null, buf.subarray(k, Math.min(o, k + 8192)))); o = 0; };
    while (at >= 0) {
      for (let k = from; k < at; k++) buf[o++] = s.charCodeAt(k);
      /* the name: up to 12 characters, ended by ; (or by anything that cannot be in a name) */
      let e = at + 1;
      const stop = Math.min(n, at + 14);
      while (e < stop) { const c = s.charCodeAt(e); if (c === 59 || c === 38 || c === 60 || c <= 32) break; e++; }
      const semi = e < n && s.charCodeAt(e) === 59;
      const name = s.slice(at + 1, e);
      let cp = -1;
      if (semi) {
        if (name === 'amp') cp = 38; else if (name === 'lt') cp = 60; else if (name === 'gt') cp = 62; else if (name === 'quot') cp = 34; else if (name === 'apos') cp = 39;
        else if (/^#x[0-9a-fA-F]{1,6}$/.test(name)) cp = parseInt(name.slice(2), 16);
        else if (/^#[0-9]{1,7}$/.test(name)) cp = parseInt(name.slice(1), 10);
        if (cp >= 0 && !(cp === 9 || cp === 10 || cp === 13 || (cp >= 32 && cp <= 0x10ffff && !(cp >= 0xd800 && cp <= 0xdfff) && cp !== 0xfffe && cp !== 0xffff))) cp = -1;
      }
      if (cp < 0) throw refuseEntity(s.slice(at, semi ? e + 1 : e));
      if (cp > 0xffff) { cp -= 0x10000; buf[o++] = 0xd800 + (cp >> 10); buf[o++] = 0xdc00 + (cp & 1023); } else buf[o++] = cp;
      from = semi ? e + 1 : e;
      at = s.indexOf('&', from);
    }
    for (let k = from; k < n; k++) buf[o++] = s.charCodeAt(k);
    flush();
    return parts.join('');
  }
  const NAME = /^[A-Za-z_][\w.\-]*(:[A-Za-z_][\w.\-]*)?$/;
  const local = n => { const i = n.indexOf(':'); return i < 0 ? n : n.slice(i + 1); };
  function attrsOf(s, want) {
    const out = Object.create(null), re = /\s+([^\s=<>"'\/]+)\s*=\s*(?:"([^"<]*)"|'([^'<]*)')/y;
    let i = 0, m;
    re.lastIndex = 0;
    while ((m = re.exec(s))) { if (!NAME.test(m[1]) || m[1] in out) throw malformed(); out[m[1]] = want && want.indexOf(m[1]) < 0 ? '' : decode(m[2] !== undefined ? m[2] : m[3]); i = re.lastIndex; }
    if (s.slice(i).trim() !== '') throw malformed();
    return out;
  }
  const CELL_ATTRS = ['r', 't', 's'], ROW_ATTRS = ['r', 'hidden'];
  function walk(x, on, maxDepth) {
    const stack = [], okNames = new Map();
    let i = 0, roots = 0;
    const n = x.length;
    if (x.charCodeAt(0) === 0xfeff) i = 1;
    while (i < n) {
      const lt = x.indexOf('<', i);
      if (stack.length) { if ((lt < 0 ? n : lt) > i) on.text(x.slice(i, lt < 0 ? n : lt), false); } else if (x.slice(i, lt < 0 ? n : lt).trim() !== '') throw malformed();
      if (lt < 0) break;
      if (x.startsWith('<!--', lt)) { const e = x.indexOf('-->', lt + 4); if (e < 0) throw malformed(); i = e + 3; continue; }
      if (x.startsWith('<![CDATA[', lt)) { const e = x.indexOf(']]>', lt + 9); if (e < 0 || !stack.length) throw malformed(); on.text(x.slice(lt + 9, e), true); i = e + 3; continue; }
      if (x.startsWith('<!', lt)) throw new Refuse('xml-doctype', tr('The file declares its own document type or text shortcuts. Tally does not open such a file, because they can be used to make a computer read other files.'));
      if (x.startsWith('<?', lt)) { const e = x.indexOf('?>', lt + 2); if (e < 0) throw malformed(); i = e + 2; continue; }
      /* the end of the tag: the first > outside a quoted attribute value */
      let e = lt + 1, q = 0;
      for (; e < n; e++) { const c = x.charCodeAt(e); if (q) { if (c === q) q = 0; } else if (c === 34 || c === 39) q = c; else if (c === 62) break; else if (c === 60) throw malformed(); }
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
      let ln = okNames.get(name);
      if (ln === undefined) { if (!NAME.test(name)) throw malformed(); ln = local(name); if (okNames.size < 1000) okNames.set(name, ln); }
      if (!stack.length && ++roots > 1) throw malformed();
      if (stack.length >= maxDepth) throw new Refuse('xml-too-deep', tr('The file is nested more deeply than any Excel file; it was not opened.'));
      on.open(ln, sp < 0 ? '' : body.slice(sp), stack.length, stack.length ? local(stack[stack.length - 1]) : '');
      if (selfClosed) on.close(ln, stack.length); else stack.push(name);
    }
    if (stack.length || !roots) throw malformed();
  }

  /* ---------- the workbook parts ---------- */

  const truthy = v => v === '1' || v === 'true' || v === 'on';
  /* Excel writes a character XML cannot hold as _xHHHH_ (and a real "_x" before four hex digits as _x005F_x...) */
  const unescape = s => s.indexOf('_x') < 0 ? s : s.replace(/_x([0-9A-Fa-f]{4})_/g, (m, h) => {
    const n = parseInt(h, 16);
    return n === 9 || n === 10 || n === 13 || (n >= 32 && !(n >= 0xd800 && n <= 0xdfff) && n < 0xfffe) ? String.fromCharCode(n) : m;
  });

  function readRels(x, L) {
    const out = Object.create(null);
    walk(x, { open(name, a, depth) {
      if (depth !== 1 || name !== 'Relationship') return;
      const at = attrsOf(a);
      if (typeof at.Id === 'string' && !(at.Id in out)) out[at.Id] = { type: at.Type || '', target: at.Target || '', external: at.TargetMode === 'External' };
    }, text() {}, close() {} }, L.depth);
    return out;
  }
  const relOfType = (rels, end) => { for (const id in rels) if (rels[id].type.endsWith(end) && !rels[id].external) return rels[id]; return null; };
  /* where a target points, as a lower-case name inside the zip; never outside it */
  function resolve(base, target) {
    const out = target[0] === '/' ? [] : base.split('/').filter(Boolean);
    for (const seg of target.split('/')) {
      if (seg === '' || seg === '.') continue;
      if (seg === '..') { if (!out.length) throw badPath(); out.pop(); } else out.push(seg);
    }
    return out.join('/').toLowerCase();
  }

  /* a sheet name as Excel allows it: at most 31 characters, and none that hide or reorder what is shown: control
     characters, the marks that turn the direction of text, and characters that take no room (zero-width space,
     joiners, word joiner, soft hyphen, byte-order mark and the like). The one place a sheet name is taken from the file. */
  const HIDDEN = /[\u0000-\u001f\u007f-\u009f\u00ad\u034f\u061c\u115f\u1160\u17b4\u17b5\u180b-\u180f\u200b\u200e\u200f\u2028-\u202e\u2060-\u206f\u3164\ufeff\uffa0\ufff9-\ufffb]/g;
  const cleanName = s => Array.from(s.replace(HIDDEN, '')).slice(0, 31).join('');
  /* two names that show as the same: equal after cleaning, in one letter case and one canonical Unicode form (Excel itself allows no such pair) */
  const sameName = s => s.normalize('NFC').toLowerCase();

  function readWorkbook(x, L) {
    const sheets = [], seen = new Set();
    let date1904 = false;
    walk(x, { open(name, a, depth, parent) {
      if (depth === 1 && name === 'workbookPr') date1904 = truthy(attrsOf(a).date1904);
      else if (depth === 2 && parent === 'sheets' && name === 'sheet') {
        if (sheets.length >= L.sheets) throw new Refuse('too-many-sheets', tr('The workbook has more than {n} sheets, the most Tally reads.', { n: L.sheets }));
        const at = attrsOf(a);
        let rid = at['r:id'];
        if (rid === undefined) for (const k in at) if (/:id$/.test(k)) rid = at[k];
        const given = at.name === undefined ? '' : at.name, name = cleanName(given);
        const key = sameName(name);
        if (seen.has(key)) throw new Refuse('duplicate-sheet-name', tr('The file was not opened: two sheets have the same name once hidden characters and letter case are ignored ("{name}"), so a sheet could be mistaken for the other.', { name }));
        seen.add(key);
        sheets.push({ name, changed: name !== given, state: at.state === 'hidden' || at.state === 'veryHidden' ? at.state : 'visible', rid });
      }
    }, text() {}, close() {} }, L.depth);
    return { sheets, date1904 };
  }

  function readStrings(x, L) {
    const out = [];
    let cur = null, take = false;
    walk(x, {
      open(name, a, depth, parent) {
        if (depth === 1 && name === 'si') {
          if (out.length >= L.strings) throw new Refuse('too-many-strings', tr('The workbook holds more than {n} different pieces of text, the most Tally reads.', { n: L.strings.toLocaleString('en-GB') }));
          cur = '';
        } else if (cur !== null && name === 't' && (depth === 2 || (depth === 3 && parent === 'r'))) take = true;   /* not the phonetic guide (rPh) */
      },
      text(t, cdata) { if (take) cur += cdata ? t : decode(t); },
      close(name, depth) { if (name === 't') take = false; else if (depth === 1 && name === 'si') { out.push(unescape(cur)); cur = null; } },
    }, L.depth);
    return out;
  }

  /* what a number format shows: 0 a number, 1 a date (with or without a time), 2 elapsed time, 3 a time of day alone */
  function formatKind(id, code) {
    if (code === undefined) return (id >= 14 && id <= 17) || id === 22 || (id >= 27 && id <= 36) || (id >= 50 && id <= 58) ? 1 : (id >= 18 && id <= 21) || id === 45 || id === 47 ? 3 : id === 46 ? 2 : 0;
    let s = code.replace(/"[^"]*"?/g, '').replace(/\\./g, '').replace(/[_*]./g, '');
    if (/\[(h+|m+|s+)\]/i.test(s)) return 2;
    s = s.replace(/\[[^\]]*\]/g, '');
    if (!/[dmyhs]/i.test(s)) return 0;
    s = s.replace(/AM\/PM|A\/P/gi, '');
    /* a day, a year or a month name makes it a date; m beside h or s alone is minutes */
    return /[dy]|m{3,}/i.test(s) || !/[hs]/i.test(s) ? 1 : 3;
  }
  function readStyles(x, L) {
    const custom = new Map(), ids = [];
    walk(x, { open(name, a, depth, parent) {
      if (parent === 'numFmts' && name === 'numFmt') { const at = attrsOf(a); if (/^\d{1,9}$/.test(at.numFmtId || '') && typeof at.formatCode === 'string') custom.set(+at.numFmtId, at.formatCode); }
      else if (parent === 'cellXfs' && name === 'xf') { const v = attrsOf(a).numFmtId; ids.push(/^\d{1,9}$/.test(v || '') ? +v : 0); }
    }, text() {}, close() {} }, L.depth);
    return ids.map(id => formatKind(id, custom.get(id)));
  }

  /* ---------- dates ---------- */

  const p2 = n => (n < 10 ? '0' : '') + n;
  const clock = ms => { const s = Math.floor(ms / 1000), f = ms % 1000; return p2(Math.floor(s / 3600)) + ':' + p2(Math.floor(s / 60) % 60) + ':' + p2(s % 60) + (f ? '.' + String(f).padStart(3, '0') : ''); };
  const ymdOf = t => { const d = new Date(t); return String(d.getUTCFullYear()).padStart(4, '0') + '-' + p2(d.getUTCMonth() + 1) + '-' + p2(d.getUTCDate()); };
  /* Excel's day number to a date. The 1900 system counts 1 January 1900 as day 1 and counts a 29 February 1900
     that never was (day 60), so days 1 to 59 sit one later than the count from day 61 on implies. The 1904
     system counts from 1 January 1904 as day 0, so there a value under one day is that date unless the format shows
     a time alone (timeOnly); the 1900 system has no day 0, so there it is a time of day. Rounded to the millisecond.
     null: outside what Excel shows as a date (below zero, or after the year 9999). */
  function fromSerial(v, date1904, timeOnly) {
    if (!(v >= 0) || v > 2958466) return null;
    let day = Math.floor(v), ms = Math.round((v - day) * 86400000);
    if (ms >= 86400000) { day += 1; ms = 0; }
    if (day === 0 && (timeOnly || !date1904)) return { part: 'time', value: clock(ms) };
    let ymd, noSuchDay = false;
    if (!date1904 && day === 60) { ymd = '1900-02-29'; noSuchDay = true; }
    else {
      const t = date1904 ? Date.UTC(1904, 0, 1) + day * 86400000 : Date.UTC(1899, 11, 30) + (day < 60 ? day + 1 : day) * 86400000;
      if (new Date(t).getUTCFullYear() > 9999) return null;
      ymd = ymdOf(t);
    }
    const out = ms ? { part: 'datetime', value: ymd + 'T' + clock(ms) } : { part: 'date', value: ymd };
    if (noSuchDay) out.noSuchDay = true;
    return out;
  }
  /* a date written as text in the file (the strict form of the format): checked, never guessed */
  function fromIso(s) {
    const m = /^(\d{4})-(\d\d)-(\d\d)(?:T(\d\d):(\d\d):(\d\d)(?:\.(\d{1,9}))?)?Z?$/.exec(s);
    if (!m) return null;
    const y = +m[1], mo = +m[2], d = +m[3], day = new Date(0);
    day.setUTCFullYear(y, mo - 1, d);
    if (y < 1 || mo < 1 || mo > 12 || d < 1 || ymdOf(day.getTime()) !== m[1] + '-' + m[2] + '-' + m[3]) return null;
    if (m[4] === undefined) return { part: 'date', value: m[1] + '-' + m[2] + '-' + m[3] };
    if (+m[4] > 23 || +m[5] > 59 || +m[6] > 59) return null;
    const ms = (+m[4] * 3600 + +m[5] * 60 + +m[6]) * 1000 + (m[7] ? +m[7].padEnd(3, '0').slice(0, 3) : 0)   /* digits past the millisecond are cut, never rounded: rounding .9999 up carried into the next second and was lost */
    ;
    return ms ? { part: 'datetime', value: m[1] + '-' + m[2] + '-' + m[3] + 'T' + clock(ms) } : { part: 'date', value: m[1] + '-' + m[2] + '-' + m[3] };
  }

  /* ---------- one sheet ---------- */

  const REF = /^([A-Z]{1,3})([1-9][0-9]{0,6})$/, RANGE = /^([A-Z]{1,3})([1-9][0-9]{0,6}):([A-Z]{1,3})([1-9][0-9]{0,6})$/;
  const NUMBER = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/;
  const colOf = s => { let n = 0; for (let i = 0; i < s.length; i++) n = n * 26 + s.charCodeAt(i) - 64; return n; };
  const badRef = () => new Refuse('bad-ref', tr('The file is damaged: a cell or a merged block has a position that is not on an Excel sheet.'));
  const outOfOrder = () => new Refuse('cell-order', tr('The file is damaged: its cells are out of order or one position is given twice, so it is not clear which value is meant. Open it in Excel and save it again.'));

  function readSheet(x, ctx) {
    /* too many cells is refused before the heavy parse: a plain count of cell tags, stopping once the cap is passed
       (the sheet's <dimension> is not used: it is the file's claim and a sparse sheet may span far more than it fills) */
    let left = ctx.L.cells - ctx.cells.n;
    const over = () => new Refuse('too-many-cells', tr('The workbook has more than {n} filled cells, the most Tally reads from Excel without freezing the page. Save the part you need as a smaller workbook or as a .csv file.', { n: ctx.L.cells.toLocaleString('en-GB') }));
    const ends = c => c === 32 || c === 62 || c === 47 || c === 9 || c === 10 || c === 13;
    for (let at = x.indexOf('<c'); at >= 0; at = x.indexOf('<c', at + 2)) if (ends(x.charCodeAt(at + 2)) && --left < 0) throw over();
    /* a prefixed cell tag, <x:c ...>: the prefix is walked back over name characters to its "<" (linear, no regex) */
    for (let at = x.indexOf(':c'); at >= 0; at = x.indexOf(':c', at + 2)) {
      if (!ends(x.charCodeAt(at + 2))) continue;
      let k = at - 1;
      while (k >= 0 && at - k <= 64) { const c = x.charCodeAt(k); if ((c >= 48 && c <= 57) || (c >= 65 && c <= 90) || (c >= 97 && c <= 122) || c === 95 || c === 46 || c === 45) k--; else break; }
      if (k >= 0 && k < at - 1 && x.charCodeAt(k) === 60 && --left < 0) throw over();
    }
    const L = ctx.L, cells = [], merged = [], hiddenRows = [], hiddenCols = [];
    const counts = { noValue: 0, badValue: 0, badDate: 0, noSuchDay: 0 };
    let rowNo = 0, colNo = 0, inRow = false, cell = null, take = false, has = false, text = '', rows = 0, cols = 0;

    function finish() {
      const out = { row: rowNo - 1, col: colNo - 1, type: 'empty', value: null }, t = cell.t;
      const asText = s => { out.type = 'text'; out.value = s; };
      if (t === 'inlineStr') { if (has) asText(unescape(text)); }
      else if (!has || (text === '' && t !== 'str')) { /* empty */ }
      else if (t === 's') {
        if (!/^\d{1,9}$/.test(text) || +text >= ctx.strings.length) throw new Refuse('bad-string-index', tr('The file is damaged: a cell points to text that is not in the workbook.'));
        asText(ctx.strings[+text]);
      } else if (t === 'str') asText(unescape(text));
      else if (t === 'b' && (text === '1' || text === '0')) { out.type = 'boolean'; out.value = text === '1'; }
      else if (t === 'e') { out.type = 'error'; out.value = text; }
      else if (t === 'd') {
        const d = fromIso(text.trim());
        if (d) { out.type = 'date'; out.value = d.value; out.part = d.part; out.serial = null; } else { asText(text); counts.badDate++; }
      } else if (t === 'n' && NUMBER.test(text) && isFinite(+text)) {
        const v = +text, kind = /^\d{1,9}$/.test(cell.s || '') ? ctx.styles[+cell.s] || 0 : 0;
        out.type = 'number'; out.value = v;
        if (kind === 2) out.elapsed = true;
        else if (kind === 1 || kind === 3) {
          const d = fromSerial(v, ctx.date1904, kind === 3);
          if (d) { out.type = 'date'; out.value = d.value; out.part = d.part; out.serial = v; if (d.noSuchDay) { out.noSuchDay = true; counts.noSuchDay++; } } else counts.badDate++;
        }
      } else { asText(text); counts.badValue++; }
      if (out.type === 'text' || out.type === 'error') {
        ctx.text.n += out.value.length;
        if (ctx.text.n > L.textChars) throw new Refuse('too-much-text', tr('The workbook holds more text than Tally reads from Excel ({n} million characters).', { n: Math.round(L.textChars / 1e6) }));
      }
      if (cell.formula) { out.formula = true; if (out.type === 'empty') counts.noValue++; }
      cells.push(out);
      if (rowNo > rows) rows = rowNo;
      if (colNo > cols) cols = colNo;
    }

    walk(x, {
      open(name, a, depth, parent) {
        if (depth === 3 && parent === 'row' && name === 'c' && inRow) {
          const at = attrsOf(a, CELL_ATTRS);
          let c = colNo + 1;
          if (at.r !== undefined) { const m = REF.exec(at.r); if (!m) throw badRef(); c = colOf(m[1]); if (+m[2] !== rowNo) throw outOfOrder(); }
          if (c > MAX_COL) throw badRef();
          if (c <= colNo) throw outOfOrder();
          if (++ctx.cells.n > L.cells) throw new Refuse('too-many-cells', tr('The workbook has more than {n} filled cells, the most Tally reads from Excel without freezing the page. Save the part you need as a smaller workbook or as a .csv file.', { n: L.cells.toLocaleString('en-GB') }));
          colNo = c; cell = { t: at.t === undefined ? 'n' : at.t, s: at.s, formula: false }; has = false; text = '';
        } else if (cell && depth === 4 && parent === 'c') {
          if (name === 'v' && cell.t !== 'inlineStr') { take = true; has = true; } else if (name === 'f') cell.formula = true;
        } else if (cell && name === 't' && cell.t === 'inlineStr' && ((depth === 5 && parent === 'is') || (depth === 6 && parent === 'r'))) { take = true; has = true; }
        else if (depth === 2 && parent === 'sheetData' && name === 'row') {
          const at = a ? attrsOf(a, ROW_ATTRS) : {};
          let r = rowNo + 1;
          if (at.r !== undefined) { if (!/^[1-9][0-9]{0,6}$/.test(at.r)) throw badRef(); r = +at.r; }
          if (r > MAX_ROW) throw badRef();
          if (r <= rowNo) throw outOfOrder();
          rowNo = r; colNo = 0; inRow = true;
          if (truthy(at.hidden)) hiddenRows.push(r - 1);
        } else if (depth === 2 && parent === 'mergeCells' && name === 'mergeCell') {
          if (++ctx.merged.n > L.merged) throw new Refuse('too-many-merged', tr('The workbook has more than {n} merged blocks, the most Tally reads.', { n: L.merged.toLocaleString('en-GB') }));
          const ref = attrsOf(a).ref, m = RANGE.exec(ref === undefined ? '' : ref);
          if (!m) throw badRef();
          const left = colOf(m[1]), top = +m[2], right = colOf(m[3]), bottom = +m[4];
          if (right > MAX_COL || bottom > MAX_ROW || left > right || top > bottom) throw badRef();
          merged.push({ ref, top: top - 1, left: left - 1, bottom: bottom - 1, right: right - 1 });
        } else if (depth === 2 && parent === 'cols' && name === 'col') {
          const at = attrsOf(a);
          if (truthy(at.hidden) && /^[1-9]\d{0,4}$/.test(at.min || '') && /^[1-9]\d{0,4}$/.test(at.max || '') && +at.min <= +at.max && +at.max <= MAX_COL) {
            if (++ctx.hidden.n > L.hiddenRanges) throw new Refuse('too-many-hidden', tr('The workbook has more than {n} runs of hidden columns, the most Tally reads.', { n: L.hiddenRanges.toLocaleString('en-GB') }));
            hiddenCols.push([+at.min - 1, +at.max - 1]);
          }
        }
      },
      text(t, cdata) { if (take) text += cdata ? t : decode(t); },
      close(name, depth) {
        if (take && (name === 'v' || name === 't')) take = false;
        else if (depth === 3 && cell && name === 'c') { finish(); cell = null; }
        else if (depth === 2 && name === 'row') inRow = false;
      },
    }, L.depth);
    return { rows, cols, cells, merged, hiddenRows, hiddenCols, counts };
  }

  /* ---------- the whole file ---------- */

  const KINDS = [['/worksheet', 'worksheet'], ['/chartsheet', 'chart'], ['/dialogsheet', 'dialog'], ['/xlMacrosheet', 'macro'], ['/xlIntlMacrosheet', 'macro']];

  async function read(input, opts) {
    const L = Object.assign({}, LIMITS, opts.limits || {});
    let b;
    if (input && ArrayBuffer.isView(input)) b = new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
    else if (Object.prototype.toString.call(input) === '[object ArrayBuffer]') b = new Uint8Array(input);
    else throw new Refuse('not-bytes', tr('The file could not be read.'));
    if (b.length === 0) throw new Refuse('empty-file', tr('The file is empty.'));
    if (b.length > L.bytes) throw new Refuse('too-large', tr('The file is larger than {mb} MB, the most Tally reads from Excel.', { mb: mb(L.bytes) }));

    const byName = directory(b, L), used = { n: 0 }, warnings = [];
    const seen = new Set();
    /* each part is read once: a second sheet pointing at a part already read is refused */
    const part = async key => {
      const ent = byName.get(key);
      if (!ent || ent.isDir) throw missing();
      if (seen.has(key)) throw new Refuse('part-twice', tr('The file was not opened: two sheets point to the same part of the workbook, so it is not clear which data belong to which.'));
      seen.add(key);
      return textOf(await inflate(b, ent, L, used));
    };
    const warn = (code, message, more) => warnings.push(Object.assign({ code, message }, more || {}));

    let wbKey = 'xl/workbook.xml';
    if (byName.has('_rels/.rels')) { const r = relOfType(readRels(await part('_rels/.rels'), L), '/officeDocument'); if (r) wbKey = resolve('', r.target); }
    if (!byName.has(wbKey)) throw new Refuse('not-xlsx', tr('This is not an Excel .xlsx file.'));
    if (/\.bin$/.test(wbKey)) throw new Refuse('xlsb', tr('This is an Excel binary workbook (.xlsb), which Tally does not read. In Excel, save it as .xlsx.'));
    const wb = readWorkbook(await part(wbKey), L);
    if (!wb.sheets.length) throw new Refuse('no-sheets', tr('The workbook has no sheets.'));
    const cut = wbKey.lastIndexOf('/'), base = cut < 0 ? '' : wbKey.slice(0, cut), relsKey = (base ? base + '/' : '') + '_rels/' + wbKey.slice(cut + 1) + '.rels';
    const rels = readRels(await part(relsKey), L);
    const sst = relOfType(rels, '/sharedStrings'), sty = relOfType(rels, '/styles');
    const ctx = { L, date1904: wb.date1904, cells: { n: 0 }, text: { n: 0 }, merged: { n: 0 }, hidden: { n: 0 },
      strings: sst ? readStrings(await part(resolve(base, sst.target)), L) : [],
      styles: sty ? readStyles(await part(resolve(base, sty.target)), L) : [] };
    if (byName.has('xl/vbaproject.bin')) warn('macros', tr('The workbook holds macros. Tally did not read them and never runs them.'));

    const sheets = [];
    for (const s of wb.sheets) {
      const rel = s.rid !== undefined ? rels[s.rid] : undefined;
      if (!rel || rel.external) throw missing();
      const found = KINDS.find(k => rel.type.endsWith(k[0])), kind = found ? found[1] : 'other';
      const sheet = { name: s.name, index: sheets.length, hidden: s.state !== 'visible', state: s.state, kind, rows: 0, cols: 0, cells: [], merged: [], hiddenRows: [], hiddenCols: [] };
      if (s.changed) warn('sheet-name-changed', tr('A sheet name was longer than the 31 characters Excel allows, or held hidden characters; it is shown here as "{name}".', { name: s.name }), { sheet: s.name });
      if (kind !== 'worksheet') warn('sheet-not-data', tr('The sheet "{name}" is a chart or a macro sheet, not a table of cells; it was not read.', { name: s.name }), { sheet: s.name });
      else {
        const r = readSheet(await part(resolve(base, rel.target)), ctx), c = r.counts;
        delete r.counts;
        Object.assign(sheet, r);
        if (c.noValue) warn('formula-no-value', trn(c.noValue, 'In the sheet "{name}", {n} formula has no saved result, so its cell is empty here. Open the file in Excel and save it to store the results.', 'In the sheet "{name}", {n} formulas have no saved result, so their cells are empty here. Open the file in Excel and save it to store the results.', { name: s.name }), { sheet: s.name, count: c.noValue });
        if (c.noSuchDay) warn('date-1900-feb-29', trn(c.noSuchDay, 'In the sheet "{name}", {n} cell holds 29 February 1900, a day Excel counts but that never was; the day meant may be 28 February or 1 March 1900.', 'In the sheet "{name}", {n} cells hold 29 February 1900, a day Excel counts but that never was; the day meant may be 28 February or 1 March 1900.', { name: s.name }), { sheet: s.name, count: c.noSuchDay });
        if (c.badDate) warn('date-out-of-range', trn(c.badDate, 'In the sheet "{name}", {n} cell is formatted as a date but holds a value that is not a date; it was left as it is written.', 'In the sheet "{name}", {n} cells are formatted as dates but hold values that are not dates; they were left as they are written.', { name: s.name }), { sheet: s.name, count: c.badDate });
        if (c.badValue) warn('bad-value', trn(c.badValue, 'In the sheet "{name}", {n} cell holds a value that is not what the file says it is; it was read as text.', 'In the sheet "{name}", {n} cells hold values that are not what the file says they are; they were read as text.', { name: s.name }), { sheet: s.name, count: c.badValue });
      }
      sheets.push(sheet);
    }

    const when = opts.lastModified === undefined || opts.lastModified === null ? NaN : +new Date(opts.lastModified);
    const file = { name: String(opts.name === undefined || opts.name === null ? '' : opts.name).split(/[\\/]/).pop().slice(0, 255),
      size: b.length, modified: isFinite(when) && Math.abs(when) <= 8.64e15 ? new Date(when).toISOString() : null, sha256: await fingerprint(b) };
    return { ok: true, kind: 'xlsx', file, date1904: wb.date1904, sheets, warnings };
  }

  async function readXlsx(input, opts) {
    try { return await read(input, opts || {}); }
    catch (e) {
      if (e instanceof Refuse) return fail(e.code, e.message);
      /* anything unforeseen, Tally's words not being loaded included: a fixed sentence if tr itself fails */
      let message = 'The file could not be read.';
      try { message = tr('The file could not be read; it may be damaged or too large for this computer. Open it in Excel and save it again.'); } catch (e2) { /* keep the fixed sentence */ }
      return fail('unreadable', message);
    }
  }

  root.TallyExcel = Object.freeze({ readXlsx, LIMITS, _test: { sha256, fromSerial, formatKind, crc32 } });
})(typeof globalThis !== 'undefined' ? globalThis : this);
