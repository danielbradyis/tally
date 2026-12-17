/* Tally figures, export (Oscail Office; editor part 3, 19 November 2026).
   F.export(input, { format, dpi, widthMm, colour }) -> Promise of a Blob.
   input:  one figure { description, data, look } exactly as F.make takes them, or an A4 page { layout, items }
           exactly as F.panel takes them.
           Or a drawing made elsewhere { svg, wMm, hMm, title }: SVG text with its size in mm (viewBox in pt from
           0 0, as this module writes it). That text is untrusted (AGENTS.md rule 6): it is read by this file's
           own strict reader and, in a browser, by DOMParser as image/svg+xml as well; only the drawing elements
           this module writes are let through, and scripts, foreignObject, images, links, event attributes and
           any address outside the drawing are refused (the plain sentence `failed`). widthMm does not apply.
   format: 'svg', 'png', 'pdf', 'eps', 'tiff' or 'docx'.  dpi: for png (300 unless said; 72 to 1200); for tiff 600 unless said, never under 300.
   widthMm: null (as drawn) or a width in mm (the widths of a preset: F.presets.widthChoices(preset)). A width redraws
           the figure through F.make at that width; the height stays. Nothing is ever scaled, and a journal width
           is refused when any text would be under 6 pt.
   colour: 'colour' or 'grey'.
   The Blob carries `notes` (plain sentences worth showing, e.g. two groups that look the same in grey), and `mm`
   ({ w, h }). When the export cannot be made the Promise is rejected with an Error whose `plain` is true and whose
   message is a plain sentence for the person (F.export.WORDS holds every sentence).
   Fonts: the host hands in Inter 4.x as F.export.fonts = { regular, bold, italic, boldItalic }, each a
   Uint8Array of the .ttf file, or { deflated: Uint8Array (zlib), length } to save the page from carrying it twice.
   PDF and Word are written here (NOTES-F3.md, "Export approach"): no library, no dynamic code, no network.
   Load after panel.js. MIT License, Copyright (c) 2026 Daniel Brady. */
(function (root) {
  'use strict';
  const F = root.TallyFigures = root.TallyFigures || {};
  const env = k => (F.export.env && F.export.env[k]) || root[k];
  const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);
  const fin = v => typeof v === 'number' && isFinite(v);
  const MM = 72 / 25.4, EMU = 36000, MIN_PT = 6;
  const WIDTHS = { column: 89, full: 183 };   // legacy: read only by the 2026-11-19 try-out test; the export takes its widths from the preset (F.presets.widthChoices)
  const HUES = ['#0072b2', '#d55e00', '#009e73', '#cc79a7', '#e69f00', '#56b4e9', '#f0e442', '#000000'];   // figure.js, the same order
  const WORDS = {
    nothing: 'There is nothing to download yet.',
    noFit: 'This graph cannot be drawn {0} mm wide with its text at this size, so nothing was downloaded. Choose a wider size, or show fewer groups.',
    smallText: 'The smallest text in this graph is {0} pt. Journals ask for at least 6 pt, so make the text larger and download again.',
    pageWidth: 'An A4 page is always 210 mm wide. For a journal width, download a single graph.',
    greySame: 'In grey, {0} and {1} look the same. Give them different point shapes, or download in colour.',
    greyMany: 'In grey, {0} and {1} look the same. Give each a different point shape, or download in colour.',
    noGlyph: 'The font in the PDF has no “{0}”, so the PDF was not made. Change that text, or download PNG or SVG.',
    noShape: 'The PDF cannot place the text “{0}” correctly (accents written as separate marks, or writing from right to left). Download PNG or SVG.',
    noFont: 'The font file is missing, so this file type cannot be made here. Download SVG.',
    otherFont: 'The PDF can only carry the Inter font, and this graph uses another one. Download PNG or SVG.',
    noCanvas: 'This file type needs a browser that can draw pictures. Download SVG or PDF.',
    epsFlat: 'EPS has no transparency, so the semi-transparent colours were mixed with white.',
    failed: 'The file could not be made. Nothing was downloaded.',
  };
  const say = (k, ...a) => WORDS[k].replace(/\{(\d)\}/g, (_, i) => String(a[+i]));
  const plain = (k, ...a) => Object.assign(new Error(say(k, ...a)), { plain: true, code: k });
  const num = v => { const s = (Math.round(v * 1000) / 1000).toString(); return s === '-0' ? '0' : s; };
  const utf8 = s => new (env('TextEncoder'))().encode(s);
  const join = parts => { let n = 0; for (const p of parts) n += p.length; const out = new Uint8Array(n); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; } return out; };
  const latin = s => { const b = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i) & 255; return b; };
  let CRC = null;
  function crc32(bytes) { if (!CRC) { CRC = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; CRC[n] = c >>> 0; } } let c = 0xffffffff; for (let i = 0; i < bytes.length; i++) c = CRC[(c ^ bytes[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
  function pipe(bytes, Kind, format) {
    const K = env(Kind), R = env('Response'), B = env('Blob');
    if (!K || !R || !B) return Promise.reject(plain('failed'));
    return new R(new B([bytes]).stream().pipeThrough(new K(format))).arrayBuffer().then(a => new Uint8Array(a));
  }
  const deflate = bytes => pipe(bytes, 'CompressionStream', 'deflate'), inflate = bytes => pipe(bytes, 'DecompressionStream', 'deflate');
  function b64(bytes) {
    const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'; let out = '';
    for (let i = 0; i < bytes.length; i += 3) {
      const a = bytes[i], b = bytes[i + 1], c = bytes[i + 2], n = (a << 16) | ((b || 0) << 8) | (c || 0);
      out += A[n >> 18] + A[(n >> 12) & 63] + (i + 1 < bytes.length ? A[(n >> 6) & 63] : '=') + (i + 2 < bytes.length ? A[n & 63] : '=');
    }
    return out;
  }

  /* ---------- fonts ---------- */
  const FACES = { regular: 'Inter-Regular', bold: 'Inter-Bold', italic: 'Inter-Italic', boldItalic: 'Inter-BoldItalic' };
  const faceCache = new Map();   // face name -> Promise of { raw, z, font }
  function face(name) {
    const src = F.export.fonts && F.export.fonts[name];
    if (!src) return Promise.reject(plain('noFont'));
    if (faceCache.has(name) && faceCache.get(name).src === src) return faceCache.get(name).p;
    const p = (src.deflated ? inflate(src.deflated).then(raw => ({ raw, z: src.deflated })) : deflate(src).then(z => ({ raw: src, z })))
      .then(o => Object.assign(o, { font: ttf(o.raw) }));
    faceCache.set(name, { src, p });
    return p;
  }
  /* The few tables a PDF needs from a TrueType file: units, box, heights, advance widths and the character map. */
  function ttf(bytes) {
    const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), T = {};
    const n = dv.getUint16(4);
    for (let i = 0; i < n; i++) { const o = 12 + 16 * i; T[String.fromCharCode(bytes[o], bytes[o + 1], bytes[o + 2], bytes[o + 3])] = dv.getUint32(o + 8); }
    for (const t of ['head', 'hhea', 'hmtx', 'maxp', 'cmap', 'post', 'OS/2']) if (T[t] === undefined) throw plain('noFont');
    const upm = dv.getUint16(T.head + 18), k = 1000 / upm, numH = dv.getUint16(T.hhea + 34);
    const f = {
      upm, bbox: [36, 38, 40, 42].map(o => Math.round(dv.getInt16(T.head + o) * k)),
      ascent: Math.round(dv.getInt16(T.hhea + 4) * k), descent: Math.round(dv.getInt16(T.hhea + 6) * k),
      capHeight: Math.round((dv.getUint16(T['OS/2']) >= 2 ? dv.getInt16(T['OS/2'] + 88) : dv.getInt16(T.hhea + 4) * 0.7) * k),
      italicAngle: dv.getInt32(T.post + 4) / 65536,
      advance: g => dv.getUint16(T.hmtx + 4 * Math.min(g, numH - 1)),
    };
    // character map: Windows full Unicode (format 12) if there, else Windows or Unicode BMP (format 4)
    let f4 = null, f12 = null;
    for (let i = 0, c = dv.getUint16(T.cmap + 2); i < c; i++) {
      const o = T.cmap + 4 + 8 * i, plat = dv.getUint16(o), at = T.cmap + dv.getUint32(o + 4), fmt = dv.getUint16(at);
      if (fmt === 12 && (plat === 3 || plat === 0)) f12 = at; else if (fmt === 4 && (plat === 3 || plat === 0)) f4 = at;
    }
    const seen = new Map();
    f.glyph = cp => {
      if (seen.has(cp)) return seen.get(cp);
      let g = 0;
      if (f12 !== null) {
        for (let i = 0, c = dv.getUint32(f12 + 12); i < c; i++) { const o = f12 + 16 + 12 * i, a = dv.getUint32(o), b = dv.getUint32(o + 4); if (cp >= a && cp <= b) { g = dv.getUint32(o + 8) + cp - a; break; } }
      } else if (f4 !== null && cp <= 0xffff) {
        const segs = dv.getUint16(f4 + 6) / 2, end = f4 + 14, start = end + 2 * segs + 2, delta = start + 2 * segs, range = delta + 2 * segs;
        for (let i = 0; i < segs; i++) {
          if (cp > dv.getUint16(end + 2 * i)) continue;
          const s = dv.getUint16(start + 2 * i);
          if (cp < s) break;
          const ro = dv.getUint16(range + 2 * i);
          if (ro === 0) g = (cp + dv.getInt16(delta + 2 * i)) & 0xffff;
          else { const v = dv.getUint16(range + 2 * i + ro + 2 * (cp - s)); g = v ? (v + dv.getInt16(delta + 2 * i)) & 0xffff : 0; }
          break;
        }
      }
      seen.set(cp, g); return g;
    };
    /* glyph outlines (EPS writes the text as paths): contours of { x, y, on } in font units, y up; simple and composite glyphs */
    const loca = g => (dv.getInt16(T.head + 50) ? dv.getUint32(T.loca + 4 * g) : dv.getUint16(T.loca + 2 * g) * 2);
    const outlines = new Map();
    function contours(g, depth) {
      if (depth > 6 || g < 0 || g >= dv.getUint16(T.maxp + 4)) throw plain('noFont');
      const a = loca(g), b = loca(g + 1); if (a === b) return [];
      let at = T.glyf + a; const nc = dv.getInt16(at); at += 10;
      if (nc >= 0) {
        const ends = []; for (let i = 0; i < nc; i++) ends.push(dv.getUint16(at + 2 * i));
        at += 2 * nc; at += 2 + dv.getUint16(at);
        const n = nc ? ends[nc - 1] + 1 : 0, flags = [];
        while (flags.length < n) { const fl = dv.getUint8(at++); flags.push(fl); if (fl & 8) { let r = dv.getUint8(at++); while (r-- > 0) flags.push(fl); } }
        const xs = [], ys = []; let v = 0;
        for (let i = 0; i < n; i++) { const fl = flags[i]; if (fl & 2) { const d = dv.getUint8(at++); v += fl & 16 ? d : -d; } else if (!(fl & 16)) { v += dv.getInt16(at); at += 2; } xs.push(v); }
        v = 0;
        for (let i = 0; i < n; i++) { const fl = flags[i]; if (fl & 4) { const d = dv.getUint8(at++); v += fl & 32 ? d : -d; } else if (!(fl & 32)) { v += dv.getInt16(at); at += 2; } ys.push(v); }
        const out = []; let from = 0;
        for (const e of ends) { const c = []; for (let i = from; i <= e; i++) c.push({ x: xs[i], y: ys[i], on: !!(flags[i] & 1) }); out.push(c); from = e + 1; }
        return out;
      }
      const out = []; let more = true;
      while (more) {
        const fl = dv.getUint16(at), gi = dv.getUint16(at + 2); at += 4;
        let dx, dy; if (!(fl & 2)) throw plain('noFont');   // matching points: not in this font
        if (fl & 1) { dx = dv.getInt16(at); dy = dv.getInt16(at + 2); at += 4; } else { dx = dv.getInt8(at); dy = dv.getInt8(at + 1); at += 2; }
        let m = [1, 0, 0, 1];
        const f2 = o => dv.getInt16(at + o) / 16384;
        if (fl & 8) { m = [f2(0), 0, 0, f2(0)]; at += 2; } else if (fl & 0x40) { m = [f2(0), 0, 0, f2(2)]; at += 4; } else if (fl & 0x80) { m = [f2(0), f2(2), f2(4), f2(6)]; at += 8; }
        for (const c of contours(gi, depth + 1)) out.push(c.map(q => ({ x: m[0] * q.x + m[2] * q.y + dx, y: m[1] * q.x + m[3] * q.y + dy, on: q.on })));
        more = !!(fl & 0x20);
      }
      return out;
    }
    /* ops of one glyph: ['M', x, y] ['L', x, y] ['C', x1, y1, x2, y2, x, y] ['Z'], quadratic curves raised to cubic */
    f.outline = g => {
      if (outlines.has(g)) return outlines.get(g);
      if (T.glyf === undefined || T.loca === undefined) throw plain('noFont');
      const ops = [];
      for (const pts of contours(g, 0)) {
        if (!pts.length) continue;
        const s0 = pts.findIndex(q => q.on), n = pts.length;
        const list = s0 < 0 ? [{ x: (pts[0].x + pts[n - 1].x) / 2, y: (pts[0].y + pts[n - 1].y) / 2, on: true }].concat(pts) : pts.slice(s0).concat(pts.slice(0, s0));
        let cur = list[0], ctrl = null; ops.push(['M', cur.x, cur.y]);
        const quad = (c, e) => ops.push(['C', cur.x + 2 / 3 * (c.x - cur.x), cur.y + 2 / 3 * (c.y - cur.y), e.x + 2 / 3 * (c.x - e.x), e.y + 2 / 3 * (c.y - e.y), e.x, e.y]);
        for (let i = 1; i <= list.length; i++) {
          const q = i < list.length ? list[i] : list[0];
          if (q.on || i === list.length) { if (ctrl) quad(ctrl, q); else ops.push(['L', q.x, q.y]); cur = q; ctrl = null; }
          else { if (ctrl) { const mid = { x: (ctrl.x + q.x) / 2, y: (ctrl.y + q.y) / 2 }; quad(ctrl, mid); cur = mid; } ctrl = q; }
        }
        ops.push(['Z']);
      }
      outlines.set(g, ops); return ops;
    };
    return f;
  }

  /* ---------- the SVG the module writes, read back ---------- */
  const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
  const unesc = s => s.replace(/&(#x[0-9a-fA-F]+|#\d+|[a-z]+);/g, (m, e) => e[0] === '#' ? String.fromCodePoint(e[1] === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)) : ENT[e] !== undefined ? ENT[e] : m);
  function parse(svg) {
    const rootNode = { tag: '#root', a: {}, kids: [] }, stack = [rootNode];
    const re = /<\/([A-Za-z]+)\s*>|<([A-Za-z]+)((?:\s+[A-Za-z_:][\w:.-]*="[^"]*")*)\s*(\/?)>|([^<]+)/g;
    let m, at = 0;
    while ((m = re.exec(svg))) {
      if (m.index !== at) throw new Error('export: svg not understood at ' + at);
      at = re.lastIndex;
      const top = stack[stack.length - 1];
      if (m[1]) { if (top.tag !== m[1] || stack.length < 2) throw new Error('export: svg close ' + m[1]); stack.pop(); }
      else if (m[2]) {
        const node = { tag: m[2], a: {}, kids: [] };
        for (const a of m[3].matchAll(/([A-Za-z_:][\w:.-]*)="([^"]*)"/g)) node.a[a[1]] = unesc(a[2]);
        top.kids.push(node); if (!m[4]) stack.push(node);
      } else top.kids.push(unesc(m[5]));
    }
    if (at !== svg.length || stack.length !== 1) throw new Error('export: svg not closed');
    const s = rootNode.kids.find(k => k.tag === 'svg');
    if (!s || rootNode.kids.some(k => k !== s && (typeof k !== 'string' || k.trim() !== ''))) throw new Error('export: no svg, or more than the svg');
    return s;
  }
  function colourOf(v) {
    if (v === undefined || v === null) return undefined;
    if (v === 'none') return null;
    let m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(v);
    if (m) return m.slice(1).map(h => parseInt(h, 16) / 255);
    m = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/i.exec(v);
    if (m) return m.slice(1).map(h => parseInt(h + h, 16) / 255);
    if (v === 'black') return [0, 0, 0];
    if (v === 'white') return [1, 1, 1];
    throw new Error('export: colour ' + v);
  }
  function matrixOf(t) {
    let M = [1, 0, 0, 1, 0, 0];
    const mul = (a, b) => [a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3], a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]];
    const re = /\s*([a-z]+)\(([^)]*)\)\s*/gy; let m, at = 0;
    while ((m = re.exec(t))) {
      at = re.lastIndex;
      const v = m[2].trim().split(/[\s,]+/).map(Number);
      if (v.some(x => !isFinite(x))) throw new Error('export: transform ' + t);
      if (m[1] === 'translate') M = mul(M, [1, 0, 0, 1, v[0], v[1] || 0]);
      else if (m[1] === 'scale') M = mul(M, [v[0], 0, 0, v.length > 1 ? v[1] : v[0], 0, 0]);
      else if (m[1] === 'rotate') { const r = v[0] * Math.PI / 180, c = Math.cos(r), s = Math.sin(r), cx = v[1] || 0, cy = v[2] || 0; M = mul(M, [1, 0, 0, 1, cx, cy]); M = mul(M, [c, s, -s, c, 0, 0]); M = mul(M, [1, 0, 0, 1, -cx, -cy]); }
      else if (m[1] === 'matrix' && v.length === 6) M = mul(M, v);
      else throw new Error('export: transform ' + m[1]);
    }
    if (at !== t.length) throw new Error('export: transform ' + t);
    return M;
  }
  function pathOps(d) {
    const out = [], tok = d.match(/[A-Za-z]|-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi) || [];
    let i = 0, x = 0, y = 0, sx = 0, sy = 0, cmd = null;
    const n = () => { const v = Number(tok[i++]); if (!isFinite(v)) throw new Error('export: path ' + d.slice(0, 40)); return v; };
    while (i < tok.length) {
      if (/[A-Za-z]/.test(tok[i])) cmd = tok[i++];
      const rel = cmd === cmd.toLowerCase(), C = cmd.toUpperCase(), ox = rel ? x : 0, oy = rel ? y : 0;
      if (C === 'M') { x = ox + n(); y = oy + n(); sx = x; sy = y; out.push(`${num(x)} ${num(y)} m`); cmd = rel ? 'l' : 'L'; }
      else if (C === 'L') { x = ox + n(); y = oy + n(); out.push(`${num(x)} ${num(y)} l`); }
      else if (C === 'H') { x = ox + n(); out.push(`${num(x)} ${num(y)} l`); }
      else if (C === 'V') { y = oy + n(); out.push(`${num(x)} ${num(y)} l`); }
      else if (C === 'C') { const a = [ox + n(), oy + n(), ox + n(), oy + n()]; x = ox + n(); y = oy + n(); out.push(`${a.map(num).join(' ')} ${num(x)} ${num(y)} c`); }
      else if (C === 'Q') { const qx = ox + n(), qy = oy + n(), ex = ox + n(), ey = oy + n(); out.push(`${num(x + 2 / 3 * (qx - x))} ${num(y + 2 / 3 * (qy - y))} ${num(ex + 2 / 3 * (qx - ex))} ${num(ey + 2 / 3 * (qy - ey))} ${num(ex)} ${num(ey)} c`); x = ex; y = ey; }
      else if (C === 'A') {
        // an arc of an ellipse, as SVG defines it (endpoint form), drawn as cubic curves of a quarter turn at most
        let rx = Math.abs(n()), ry = Math.abs(n()); const phi = n() * Math.PI / 180, large = n() !== 0, sweep = n() !== 0, ex = ox + n(), ey = oy + n();
        if (!rx || !ry) out.push(`${num(ex)} ${num(ey)} l`);
        else if (ex !== x || ey !== y) {
          const cp = Math.cos(phi), sp = Math.sin(phi), dx = (x - ex) / 2, dy = (y - ey) / 2, x1 = cp * dx + sp * dy, y1 = -sp * dx + cp * dy;
          const lam = x1 * x1 / (rx * rx) + y1 * y1 / (ry * ry); if (lam > 1) { rx *= Math.sqrt(lam); ry *= Math.sqrt(lam); }
          const q = Math.sqrt(Math.max(0, (rx * rx * ry * ry - rx * rx * y1 * y1 - ry * ry * x1 * x1) / (rx * rx * y1 * y1 + ry * ry * x1 * x1))) * (large === sweep ? -1 : 1);
          const cx1 = q * rx * y1 / ry, cy1 = -q * ry * x1 / rx, cx = cp * cx1 - sp * cy1 + (x + ex) / 2, cy = sp * cx1 + cp * cy1 + (y + ey) / 2;
          const ang = (ux, uy) => Math.atan2(uy, ux), t1 = ang((x1 - cx1) / rx, (y1 - cy1) / ry);
          let dt = ang((-x1 - cx1) / rx, (-y1 - cy1) / ry) - t1;
          if (sweep && dt < 0) dt += 2 * Math.PI; else if (!sweep && dt > 0) dt -= 2 * Math.PI;
          const parts = Math.max(1, Math.ceil(Math.abs(dt) / (Math.PI / 2) - 1e-9)), step = dt / parts, k = 4 / 3 * Math.tan(step / 4);
          const pt = (t, dxk, dyk) => { const ux = rx * (Math.cos(t) + dxk), uy = ry * (Math.sin(t) + dyk); return `${num(cx + cp * ux - sp * uy)} ${num(cy + sp * ux + cp * uy)}`; };
          for (let i = 0; i < parts; i++) { const a = t1 + i * step, b = a + step; out.push(`${pt(a, -k * Math.sin(a), k * Math.cos(a))} ${pt(b, k * Math.sin(b), -k * Math.cos(b))} ${i === parts - 1 ? `${num(ex)} ${num(ey)}` : pt(b, 0, 0)} c`); }
        }
        x = ex; y = ey;
      }
      else if (C === 'Z') { out.push('h'); x = sx; y = sy; }
      else throw new Error('export: path command ' + cmd);
    }
    return out.join(' ');
  }
  const INHERIT = ['fill', 'stroke', 'stroke-width', 'stroke-linecap', 'stroke-linejoin', 'stroke-dasharray', 'fill-opacity', 'stroke-opacity', 'font-size', 'font-weight', 'font-style', 'text-anchor'];
  const SCRIPTS = /^[\p{Script=Latin}\p{Script=Greek}\p{Script=Cyrillic}\p{Script=Common}]*$/u;

  /* The drawing as PDF page content. `fonts` has the four faces (those loaded); the result lists what was used. */
  /* ps (EPS): the same drawing as PostScript Level 2 text. PostScript has no transparency, so a colour with opacity is mixed
     with white (the paper) and `flat.opacity` says so; text is written as outlines (glyph paths), so no font is needed. */
  const PSOP = { m: 'moveto', l: 'lineto', c: 'curveto', h: 'closepath' };
  const toPs = geom => geom.replace(/(?<![\w.-])[mlch](?![\w.-])/g, c => PSOP[c]);
  function content(svgRoot, fonts, ps) {
    const gs = new Map(), forms = [], used = {}, flat = { opacity: false };   // used[face] = Map(glyph -> code point string)
    const gsName = (ca, CA) => { const k = num(ca) + ' ' + num(CA); if (!gs.has(k)) gs.set(k, 'G' + gs.size); return gs.get(k); };
    const clips = {};
    (function find(n) { for (const k of n.kids) if (typeof k !== 'string') { if (k.tag === 'clipPath' && k.a.id) clips[k.a.id] = k; find(k); } })(svgRoot);
    const col = (c, op) => (c[0] === c[1] && c[1] === c[2] ? `${num(c[0])} ${op === 'f' ? 'g' : 'G'}` : `${c.map(num).join(' ')} ${op === 'f' ? 'rg' : 'RG'}`);
    function paint(st, o, geom) {
      const fill = colourOf(st.fill === undefined ? '#000000' : st.fill), stroke = colourOf(st.stroke === undefined ? 'none' : st.stroke), sw = st['stroke-width'] === undefined ? 1 : +st['stroke-width'];
      const doS = stroke && sw > 0;
      if (!fill && !doS) return '';
      const ca = (st['fill-opacity'] === undefined ? 1 : +st['fill-opacity']) * o, CA = (st['stroke-opacity'] === undefined ? 1 : +st['stroke-opacity']) * o;
      if (ps) {
        const mix = (c, a) => { if (a < 1) flat.opacity = true; return c.map(v => 1 - a * (1 - v)); };
        const set = c => (c[0] === c[1] && c[1] === c[2] ? `${num(c[0])} setgray` : `${c.map(num).join(' ')} setrgbcolor`);
        let t = 'gsave ' + toPs(geom) + ' ';
        if (fill) t += `${doS ? 'gsave ' : ''}${set(mix(fill, ca))} fill${doS ? ' grestore' : ''} `;
        if (doS) {
          t += `${set(mix(stroke, CA))} ${num(sw)} setlinewidth `;
          const cap = { butt: 0, round: 1, square: 2 }[st['stroke-linecap'] || 'butt'], jn = { miter: 0, round: 1, bevel: 2 }[st['stroke-linejoin'] || 'miter'];
          if (cap === undefined || jn === undefined) throw new Error('export: line end');
          if (cap) t += cap + ' setlinecap '; if (jn) t += jn + ' setlinejoin ';
          const da = st['stroke-dasharray'];
          if (da && da !== 'none') { const v = da.trim().split(/[\s,]+/).map(Number); if (v.some(x => !(x >= 0))) throw new Error('export: dash'); t += `[${v.map(num).join(' ')}] 0 setdash `; }
          t += 'stroke ';
        }
        return t + 'grestore\n';
      }
      let s = 'q ';
      if (ca < 1 || CA < 1) s += `/${gsName(ca, CA)} gs `;
      if (fill) s += col(fill, 'f') + ' ';
      if (doS) {
        s += `${col(stroke, 's')} ${num(sw)} w `;
        const cap = { butt: 0, round: 1, square: 2 }[st['stroke-linecap'] || 'butt'], jn = { miter: 0, round: 1, bevel: 2 }[st['stroke-linejoin'] || 'miter'];
        if (cap === undefined || jn === undefined) throw new Error('export: line end');
        if (cap) s += cap + ' J '; if (jn) s += jn + ' j ';
        const da = st['stroke-dasharray'];
        if (da && da !== 'none') { const v = da.trim().split(/[\s,]+/).map(Number); if (v.some(x => !(x >= 0))) throw new Error('export: dash'); s += `[${v.map(num).join(' ')}] 0 d `; }
      }
      return s + geom + (fill && doS ? ' B' : fill ? ' f' : ' S') + ' Q\n';
    }
    function textOf(node, st, o) {
      // runs of one face, size, colour and rise each (Part B, 5 Dec 2026: formatted words from the format bar are tspans
      // with font-size, fill, text-decoration and a dy that raises or lowers them; dy adds up, as SVG draws it);
      // white space as SVG shows it (runs of spaces become one, the ends are trimmed)
      const runs = [], base = st['font-size'] === undefined ? 16 : parseFloat(st['font-size']);
      let rise = 0;
      (function walk(n, s) {
        for (const k of n.kids) {
          if (typeof k === 'string') runs.push({ str: k, bold: s['font-weight'] === 'bold' || +s['font-weight'] >= 600, italic: s['font-style'] === 'italic' || s['font-style'] === 'oblique',
            size: s['font-size'] === undefined ? base : parseFloat(s['font-size']), fill: s.fill, under: s['text-decoration'] === 'underline', rise });
          else if (k.tag === 'tspan') {
            if (['x', 'y', 'dx', 'rotate'].some(a => k.a[a] !== undefined)) throw new Error('export: tspan position');
            if (k.a.dy !== undefined) { const v = parseFloat(k.a.dy); if (!isFinite(v)) throw new Error('export: tspan position'); rise -= v; }
            const s2 = Object.assign({}, s, pick(k.a)); if (k.a['text-decoration'] !== undefined) s2['text-decoration'] = k.a['text-decoration'];
            walk(k, s2);
          }
          else throw new Error('export: inside text, ' + k.tag);
        }
      })(node, st);
      let all, prevSpace = true;
      for (const r of runs) { let t = ''; for (const ch of r.str.replace(/[\t\n\r]/g, ' ')) { if (ch === ' ') { if (!prevSpace) t += ch; prevSpace = true; } else { t += ch; prevSpace = false; } } r.str = t; }
      for (let i = runs.length - 1; i >= 0; i--) { runs[i].str = runs[i].str.replace(/ +$/, ''); if (runs[i].str) break; }
      all = runs.map(r => r.str).join('');
      if (!all) return '';
      if (all !== all.normalize('NFC') || /\p{M}/u.test(all) || !SCRIPTS.test(all)) throw plain('noShape', all.slice(0, 40));
      if (!(base > 0) || runs.some(r => !(r.size > 0))) throw new Error('export: font-size');
      const ca = (st['fill-opacity'] === undefined ? 1 : +st['fill-opacity']) * o;
      const x = parseFloat(node.a.x || 0), y = parseFloat(node.a.y || 0), an = st['text-anchor'];
      let total = 0;
      for (const r of runs) {
        r.face = r.bold && r.italic ? 'boldItalic' : r.bold ? 'bold' : r.italic ? 'italic' : 'regular';
        const f = fonts[r.face]; if (!f) throw plain('noFont');
        r.c = colourOf(r.fill === undefined ? '#000000' : r.fill); r.w = 0; r.glyphs = []; r.hex = '';
        const u = ps ? null : (used[r.face] = used[r.face] || new Map());
        for (const ch of r.str) {
          const g = f.font.glyph(ch.codePointAt(0)); if (!g) throw plain('noGlyph', ch);
          if (u) u.set(g, ch);
          r.glyphs.push(g); r.hex += g.toString(16).padStart(4, '0'); r.w += f.font.advance(g) * r.size / f.font.upm;
        }
        total += r.w;
      }
      const x0 = x - (an === 'middle' ? total / 2 : an === 'end' ? total : 0);
      /* underlines: a thin bar under each underlined run, in its colour */
      const bars = []; { let at = x0; for (const r of runs) { if (r.under && r.c && r.w > 0) bars.push({ x: at, y: y - r.rise + r.size * 0.12, w: r.w, h: Math.max(0.3, r.size * 0.06), c: r.c }); at += r.w; } }
      if (ps) {
        if (ca < 1) flat.opacity = true;
        const mix = c => c.map(v => 1 - ca * (1 - v)), setc = c => (c[0] === c[1] && c[1] === c[2] ? `${num(c[0])} setgray` : `${c.map(num).join(' ')} setrgbcolor`);
        let at = x0, out = '', t = '', cNow = null;
        const flush = () => { if (t && cNow) out += `gsave ${setc(mix(cNow))} newpath ${t}fill grestore\n`; t = ''; };
        for (const r of runs) {
          const f = fonts[r.face].font, k = r.size / f.upm, yb = y - r.rise;
          if (!cNow || !r.c || r.c.join(' ') !== cNow.join(' ')) { flush(); cNow = r.c; }
          for (const g of r.glyphs) {
            const X = v => num(at + v * k), Y = v => num(yb - v * k);
            for (const op of f.outline(g)) t += op[0] === 'M' ? `${X(op[1])} ${Y(op[2])} moveto ` : op[0] === 'L' ? `${X(op[1])} ${Y(op[2])} lineto ` : op[0] === 'C' ? `${X(op[1])} ${Y(op[2])} ${X(op[3])} ${Y(op[4])} ${X(op[5])} ${Y(op[6])} curveto ` : 'closepath ';
            at += f.advance(g) * k;
          }
        }
        flush();
        for (const b of bars) out += `gsave ${setc(mix(b.c))} newpath ${num(b.x)} ${num(b.y)} moveto ${num(b.x + b.w)} ${num(b.y)} lineto ${num(b.x + b.w)} ${num(b.y + b.h)} lineto ${num(b.x)} ${num(b.y + b.h)} lineto closepath fill grestore\n`;
        return out;
      }
      if (runs.every(r => !r.c)) return '';
      const c0 = (runs.find(r => r.hex && r.c) || {}).c;
      let s = 'q ' + (ca < 1 ? `/${gsName(ca, 1)} gs ` : '') + col(c0, 'f') + ` BT 1 0 0 -1 ${num(x0)} ${num(y)} Tm`, cNow = c0.join(' '), rNow = 0;
      for (const r of runs) {
        if (!r.hex) continue;
        const c = r.c || [1, 1, 1], key = c.join(' ');
        if (key !== cNow) { s += ' ' + col(c, 'f'); cNow = key; }
        if (r.rise !== rNow) { s += ` ${num(r.rise)} Ts`; rNow = r.rise; }
        s += ` /${r.face} ${num(r.size)} Tf ${r.c ? '' : '3 Tr '}<${r.hex}> Tj${r.c ? '' : ' 0 Tr'}`;
      }
      s += ' ET';
      for (const b of bars) s += ` ${col(b.c, 'f')} ${num(b.x)} ${num(b.y)} ${num(b.w)} ${num(b.h)} re f`;
      return s + ' Q\n';
    }
    const pick = a => { const o = {}; for (const k of INHERIT) if (a[k] !== undefined) o[k] = a[k]; return o; };
    const f = v => { const x = parseFloat(v === undefined ? 0 : v); if (!isFinite(x)) throw new Error('export: number'); return x; };
    function draw(node, inherited, grp = 1) {   // grp: the product of the opacities of the groups above (EPS only: it has no transparency, so it is mixed with white when painting)
      if (typeof node === 'string') { if (node.trim()) throw new Error('export: loose text'); return ''; }
      const a = node.a, st = Object.assign({}, inherited, pick(a)), o = (a.opacity === undefined ? 1 : +a.opacity);
      let body;
      switch (node.tag) {
        case 'title': case 'desc': case 'defs': case 'clipPath': return '';
        case 'svg': case 'g': {
          const down = st, downGrp = ps ? grp * o : 1;   // a group's opacity goes to its parts, as a separate factor so a part's own fill-opacity cannot replace it
          body = node.kids.map(k => draw(k, down, downGrp)).join('');
          if (a['clip-path']) {
            const m = /^url\(#([^)]+)\)$/.exec(a['clip-path']), c = m && clips[m[1]], r = c && c.kids.length === 1 && c.kids[0].tag === 'rect' ? c.kids[0].a : null;
            if (!r) throw new Error('export: clip');
            const rx = f(r.x), ry = f(r.y), rw = f(r.width), rh = f(r.height);
            body = ps ? `gsave newpath ${num(rx)} ${num(ry)} moveto ${num(rx + rw)} ${num(ry)} lineto ${num(rx + rw)} ${num(ry + rh)} lineto ${num(rx)} ${num(ry + rh)} lineto closepath clip newpath\n${body}grestore\n`
              : `q ${num(rx)} ${num(ry)} ${num(rw)} ${num(rh)} re W n\n${body}Q\n`;
          }
          if (o < 1 && body && !ps) { forms.push(body); body = `q /${gsName(o, o)} gs /X${forms.length - 1} Do Q\n`; }
          break;
        }
        case 'rect': { const rx = f(a.x), ry = f(a.y), rw = f(a.width), rh = f(a.height); body = paint(st, o * grp, ps ? `${num(rx)} ${num(ry)} m ${num(rx + rw)} ${num(ry)} l ${num(rx + rw)} ${num(ry + rh)} l ${num(rx)} ${num(ry + rh)} l h` : `${num(rx)} ${num(ry)} ${num(rw)} ${num(rh)} re`); break; }
        case 'line': body = paint(Object.assign({}, st, { fill: 'none' }), o * grp, `${num(f(a.x1))} ${num(f(a.y1))} m ${num(f(a.x2))} ${num(f(a.y2))} l`); break;
        case 'circle': {
          const cx = f(a.cx), cy = f(a.cy), r = f(a.r), k = r * 0.5522847498;
          const p = (...v) => v.map(num).join(' ');
          body = paint(st, o * grp, `${p(cx + r, cy)} m ${p(cx + r, cy + k, cx + k, cy + r, cx, cy + r)} c ${p(cx - k, cy + r, cx - r, cy + k, cx - r, cy)} c ${p(cx - r, cy - k, cx - k, cy - r, cx, cy - r)} c ${p(cx + k, cy - r, cx + r, cy - k, cx + r, cy)} c h`);
          break;
        }
        case 'path': body = paint(st, o * grp, pathOps(a.d || '')); break;
        case 'text': body = textOf(node, st, o * grp); break;
        default: throw new Error('export: element ' + node.tag);
      }
      if (a.transform && body) body = ps ? `gsave [${matrixOf(a.transform).map(num).join(' ')}] concat\n${body}grestore\n` : `q ${matrixOf(a.transform).map(num).join(' ')} cm\n${body}Q\n`;
      return body;
    }
    const body = draw(svgRoot, {});
    return { body, gs, forms, used, flat };
  }

  /* ---------- PDF ---------- */
  function hash128(bytes) {   // not for secrecy: a stable file identifier (four FNV-1a passes with different starts)
    let out = '';
    for (const seed of [0x811c9dc5, 0x01000193, 0x9e3779b9, 0x85ebca6b]) { let h = seed; for (let i = 0; i < bytes.length; i++) { h ^= bytes[i]; h = Math.imul(h, 0x01000193) >>> 0; } out += h.toString(16).padStart(8, '0'); }
    return out;
  }
  const pdfText = s => '<FEFF' + Array.from(String(s), c => c.charCodeAt(0).toString(16).padStart(4, '0')).join('').toUpperCase() + '>';
  function pdf(svg, wMm, hMm, title) {
    const rootNode = parse(svg), fam = (rootNode.a['font-family'] || '').trim();
    if (!/^'?Inter'?\s*(,|$)/.test(fam)) return Promise.reject(plain('otherFont'));
    const vb = (rootNode.a.viewBox || '').trim().split(/[\s,]+/).map(Number), W = wMm * MM, H = hMm * MM;
    if (vb.length !== 4 || Math.abs(vb[2] - W) > 0.01 || Math.abs(vb[3] - H) > 0.01 || vb[0] || vb[1]) return Promise.reject(new Error('export: the svg is not in points'));
    const want = ['regular'];
    if (/font-weight="(bold|[6-9]00)"/.test(svg)) want.push('bold');
    if (/font-style="(italic|oblique)"/.test(svg)) want.push('italic');
    if (want.length === 3) want.push('boldItalic');
    return Promise.all(want.map(n => face(n).then(f => [n, f], e => (n === 'boldItalic' ? [n, null] : Promise.reject(e))))).then(list => {
      const fonts = {}; for (const [n, f] of list) if (f) fonts[n] = f;
      const c = content(rootNode, fonts);
      const objs = [null];   // 1-based; each { dict, stream? }
      const add = o => (objs.push(o), objs.length - 1);
      const cat = add(null), pages = add(null), page = add(null), res = add(null), info = add(null);
      const todo = [];
      const stream = (dict, bytes, raw) => { const id = add(null); todo.push((raw ? Promise.resolve(bytes) : deflate(bytes)).then(z => { objs[id] = { dict: `${dict} /Filter /FlateDecode /Length ${z.length}`, stream: z }; })); return id; };
      const main = stream('', latin(`4 M\n1 0 0 -1 0 ${num(H)} cm\n${c.body}`));
      const big = '[-20000 -20000 20000 20000]';
      const formIds = c.forms.map(b => stream(`/Type /XObject /Subtype /Form /BBox ${big} /Group << /S /Transparency /CS /DeviceRGB >> /Resources ${res} 0 R`, latin(b)));
      const fontIds = {};
      for (const n of Object.keys(c.used)) {
        const f = fonts[n], ft = f.font, name = FACES[n], glyphs = [...c.used[n].keys()].sort((a, b) => a - b);
        const file = stream(`/Length1 ${f.raw.length}`, f.z, true);
        const desc = add({ dict: `/Type /FontDescriptor /FontName /${name} /Flags ${ft.italicAngle ? 96 : 32} /FontBBox [${ft.bbox.join(' ')}] /ItalicAngle ${num(ft.italicAngle)} /Ascent ${ft.ascent} /Descent ${ft.descent} /CapHeight ${ft.capHeight} /StemV ${/bold/i.test(n) ? 140 : 80} /FontFile2 ${file} 0 R` });
        const cid = add({ dict: `/Type /Font /Subtype /CIDFontType2 /BaseFont /${name} /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> /FontDescriptor ${desc} 0 R /DW 1000 /W [${glyphs.map(g => `${g} [${Math.round(ft.advance(g) * 1000 / ft.upm)}]`).join(' ')}] /CIDToGIDMap /Identity` });
        const hex4 = v => v.toString(16).padStart(4, '0').toUpperCase(), u16 = ch => Array.from(ch, x => hex4(x.charCodeAt(0))).join('');
        let map = '/CIDInit /ProcSet findresource begin\n12 dict begin\nbegincmap\n/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def\n/CMapName /Adobe-Identity-UCS def\n/CMapType 2 def\n1 begincodespacerange\n<0000> <FFFF>\nendcodespacerange\n';
        for (let i = 0; i < glyphs.length; i += 100) { const part = glyphs.slice(i, i + 100); map += `${part.length} beginbfchar\n${part.map(g => `<${hex4(g)}> <${u16(c.used[n].get(g))}>`).join('\n')}\nendbfchar\n`; }
        map += 'endcmap\nCMapName currentdict /CMap defineresource pop\nend\nend\n';
        const uni = stream('', latin(map));
        fontIds[n] = add({ dict: `/Type /Font /Subtype /Type0 /BaseFont /${name} /Encoding /Identity-H /DescendantFonts [${cid} 0 R] /ToUnicode ${uni} 0 R` });
      }
      objs[cat] = { dict: `/Type /Catalog /Pages ${pages} 0 R` };
      objs[pages] = { dict: `/Type /Pages /Kids [${page} 0 R] /Count 1` };
      objs[page] = { dict: `/Type /Page /Parent ${pages} 0 R /MediaBox [0 0 ${num(W)} ${num(H)}] /Resources ${res} 0 R /Contents ${main} 0 R /Group << /S /Transparency /CS /DeviceRGB >>` };
      objs[res] = { dict: `/Font << ${Object.keys(fontIds).map(n => `/${n} ${fontIds[n]} 0 R`).join(' ')} >> /ExtGState << ${[...c.gs].map(([k, n]) => { const [ca, CA] = k.split(' '); return `/${n} << /ca ${ca} /CA ${CA} >>`; }).join(' ')} >> /XObject << ${formIds.map((id, i) => `/X${i} ${id} 0 R`).join(' ')} >>` };
      objs[info] = { dict: `/Title ${pdfText(title || '')} /Producer (Tally)` };
      return Promise.all(todo).then(() => {
        const parts = [latin('%PDF-1.7\n%\xE2\xE3\xCF\xD3\n')], offs = [0]; let at = parts[0].length;
        const put = b => { parts.push(b); at += b.length; };
        for (let i = 1; i < objs.length; i++) {
          offs[i] = at; const o = objs[i];
          put(latin(`${i} 0 obj\n<< ${o.dict.trim()} >>\n` + (o.stream ? 'stream\n' : 'endobj\n')));
          if (o.stream) { put(o.stream); put(latin('\nendstream\nendobj\n')); }
        }
        const id = hash128(join(parts));
        let x = `xref\n0 ${objs.length}\n0000000000 65535 f \n`;
        for (let i = 1; i < objs.length; i++) x += String(offs[i]).padStart(10, '0') + ' 00000 n \n';
        x += `trailer\n<< /Size ${objs.length} /Root ${cat} 0 R /Info ${info} 0 R /ID [<${id}> <${id}>] >>\nstartxref\n${at}\n%%EOF\n`;
        put(latin(x));
        return join(parts);
      });
    });
  }

  /* ---------- EPS (Adobe Encapsulated PostScript 3.0, PostScript Level 2; written here from Adobe's published specification) ---------- */
  /* The figure's own vector drawing, the same one the PDF has; text is outlines (glyph shapes of Inter), so it looks the
     same on every machine and no font has to travel with the file. The bounding box is the figure's size in points. */
  function eps(svg, wMm, hMm, title, notes) {
    const rootNode = parse(svg), fam = (rootNode.a['font-family'] || '').trim();
    if (!/^'?Inter'?\s*(,|$)/.test(fam)) return Promise.reject(plain('otherFont'));
    const vb = (rootNode.a.viewBox || '').trim().split(/[\s,]+/).map(Number), W = wMm * MM, H = hMm * MM;
    if (vb.length !== 4 || Math.abs(vb[2] - W) > 0.01 || Math.abs(vb[3] - H) > 0.01 || vb[0] || vb[1]) return Promise.reject(new Error('export: the svg is not in points'));
    const want = ['regular'];
    if (/font-weight="(bold|[6-9]00)"/.test(svg)) want.push('bold');
    if (/font-style="(italic|oblique)"/.test(svg)) want.push('italic');
    if (want.length === 3) want.push('boldItalic');
    return Promise.all(want.map(n => face(n).then(f => [n, f], e => (n === 'boldItalic' ? [n, null] : Promise.reject(e))))).then(list => {
      const fonts = {}; for (const [n, f] of list) if (f) fonts[n] = f;
      const c = content(rootNode, fonts, true);
      if (c.flat.opacity) notes.push(say('epsFlat'));
      const name = String(title || '').replace(/[^\x20-\x7e]/g, '?').replace(/[()\\]/g, '').slice(0, 100) || 'Figure';
      const head = ['%!PS-Adobe-3.0 EPSF-3.0', `%%BoundingBox: 0 0 ${Math.ceil(W - 1e-6)} ${Math.ceil(H - 1e-6)}`, `%%HiResBoundingBox: 0 0 ${num(W)} ${num(H)}`, `%%Title: ${name}`, '%%Creator: Tally', '%%LanguageLevel: 2', '%%DocumentData: Clean7Bit', '%%Pages: 1', '%%EndComments', '%%BeginProlog', '%%EndProlog', '%%Page: 1 1', 'gsave', `newpath 0 0 moveto ${num(W)} 0 lineto ${num(W)} ${num(H)} lineto 0 ${num(H)} lineto closepath clip newpath`, `[1 0 0 -1 0 ${num(H)}] concat`, '4 setmiterlimit', ''].join('\n');
      return latin(head + c.body + 'grestore\n%%Trailer\n%%EOF\n');
    });
  }

  /* ---------- greyscale ---------- */
  const lin = c => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
  const lum = rgb => 0.2126 * lin(rgb[0]) + 0.7152 * lin(rgb[1]) + 0.0722 * lin(rgb[2]);
  const greyHex = hex => { const y = lum(colourOf(hex)), v = Math.round(255 * (y <= 0.0031308 ? 12.92 * y : 1.055 * Math.pow(y, 1 / 2.4) - 0.055)); return '#' + v.toString(16).padStart(2, '0').repeat(3); };
  const lightness = hex => { const y = lum(colourOf(hex)); return y > 0.008856 ? 116 * Math.cbrt(y) - 16 : 903.3 * y; };   // CIE L*
  const toGrey = svg => svg.replace(/="(#[0-9a-fA-F]{6}|#[0-9a-fA-F]{3})"/g, (_, h) => `="${greyHex(h)}"`);
  const SAME = 15;   // L* units: closer than this, two greys are hard to tell apart in print
  function greyNotes(description, data) {
    const out = [];
    if (!isObj(description) || !isObj(data) || !Array.isArray(data.groups)) return out;
    const n = data.groups.length, set = Array.isArray(description.colours) && description.colours.length ? description.colours : HUES.slice(0, Math.max(1, Math.min(n, HUES.length)));
    const marks = isObj(description.marks) && isObj(description.marks.groups) ? description.marks.groups : {};
    const look = i => { const m = isObj(marks[i]) ? marks[i] : {}, c = typeof m.fill === 'string' && /^#[0-9a-f]{6}$/i.test(m.fill) ? m.fill : set[i % set.length]; return { c: String(c).toLowerCase(), shape: m.shape || (isObj(description.points) && description.points.shape) || 'circle' }; };
    const alike = new Set();
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
      const a = look(i), b = look(j);
      let near; try { near = Math.abs(lightness(a.c) - lightness(b.c)) < SAME; } catch (e) { near = false; }
      if (a.c !== b.c && a.shape === b.shape && near) { alike.add(i); alike.add(j); }
    }
    const names = [...alike].sort((a, b) => a - b).map(i => data.groups[i].name);
    if (names.length === 2) out.push(say('greySame', names[0], names[1]));
    else if (names.length > 2) { const few = names.slice(0, 6); out.push(say('greyMany', few.slice(0, -1).join(', '), few[few.length - 1])); }
    return out;
  }

  /* Does the lettering have room? False when two labels on one line run into each other, or a label leaves the
     picture. Measured as the module measures (advance widths), on the SVG it has just drawn. */
  function lettersFit(svg, wMm) {
    const boxes = [], W = wMm * MM;
    (function walk(n, M, st) {
      for (const k of n.kids) {
        if (typeof k === 'string') continue;
        const s = Object.assign({}, st); for (const a of ['font-size', 'font-weight', 'text-anchor']) if (k.a[a] !== undefined) s[a] = k.a[a];
        if (k.tag === 'text') {
          if (k.a.transform) continue;   // turned text (the y title) runs along the height, which a width does not change
          const str = (function all(t) { return t.kids.map(c => (typeof c === 'string' ? c : all(c))).join(''); })(k).replace(/\s+/g, ' ').trim();
          const size = parseFloat(s['font-size'] || 16), w = F.text.width(str, size, s['font-weight'] === 'bold'), x = parseFloat(k.a.x || 0), an = s['text-anchor'];
          const x0 = M[4] + x - (an === 'middle' ? w / 2 : an === 'end' ? w : 0);
          if (str) boxes.push({ x0, x1: x0 + w, y: M[5] + parseFloat(k.a.y || 0), size });
        } else if (k.tag !== 'defs') { const T = k.a.transform ? matrixOf(k.a.transform) : null; walk(k, T ? [1, 0, 0, 1, M[4] + T[4], M[5] + T[5]] : M, s); }
      }
    })(parse(svg), [1, 0, 0, 1, 0, 0], {});
    for (let i = 0; i < boxes.length; i++) {
      const a = boxes[i];
      if (a.x0 < -0.5 || a.x1 > W + 0.5) return false;
      for (let j = i + 1; j < boxes.length; j++) { const b = boxes[j]; if (Math.abs(a.y - b.y) < Math.min(a.size, b.size) * 0.5 && Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) > 0.5) return false; }
    }
    return true;
  }

  /* ---------- the drawing to export ---------- */
  /* ---------- a drawing made elsewhere: untrusted SVG text ---------- */
  const SVG_OK = ['svg', 'g', 'path', 'line', 'rect', 'circle', 'ellipse', 'polygon', 'polyline', 'text', 'tspan', 'title', 'desc', 'defs', 'clipPath'];
  const XMLNS = { xmlns: 'http://www.w3.org/2000/svg', 'xmlns:xlink': 'http://www.w3.org/1999/xlink' };
  function attrSafe(name, value) {
    const n = String(name).toLowerCase(), v = String(value);
    if (n.startsWith('xmlns')) return XMLNS[n] === v;
    if (n.startsWith('on') || n === 'href' || n.endsWith(':href') || n === 'src' || n.includes(':')) return false;   // events, links, anything in another namespace
    if (/javascript:|data:|@\s*import|expression|\\|&#/i.test(v)) return false;
    return !/url/i.test(v.replace(/url\(#[\w.-]+\)/g, ''));   // url(#id) inside the drawing only
  }
  function checkedSvg(input) {
    const text = typeof input.svg === 'string' ? input.svg.trim() : '';
    if (!text || text.length > 8e6 || !text.startsWith('<svg ') || !(fin(input.wMm) && fin(input.hMm) && input.wMm >= 5 && input.wMm <= 2000 && input.hMm >= 5 && input.hMm <= 2000)) throw plain('failed');
    let tree;
    try { tree = parse(text); } catch (e) { throw plain('failed'); }   // comments, declarations, CDATA, single quotes: not this module's SVG
    (function walk(n) {
      if (!SVG_OK.includes(n.tag)) throw plain('failed');
      for (const k of Object.keys(n.a)) if (!attrSafe(k, n.a[k])) throw plain('failed');
      for (const k of n.kids) if (typeof k !== 'string') walk(k);
    })(tree);
    const DP = env('DOMParser');
    if (DP) {   // the browser's own reading must agree: same elements, same attributes, nothing more
      const doc = new DP().parseFromString(text, 'image/svg+xml'), top = doc && doc.documentElement;
      if (!top || doc.getElementsByTagName('parsererror').length) throw plain('failed');
      (function walk(el) {
        if (el.namespaceURI !== XMLNS.xmlns || !SVG_OK.includes(el.localName)) throw plain('failed');
        for (const a of Array.from(el.attributes)) if (!attrSafe(a.name, a.value)) throw plain('failed');
        for (const k of Array.from(el.childNodes)) { if (k.nodeType === 1) walk(k); else if (k.nodeType !== 3) throw plain('failed'); }
      })(top);
    }
    return { ok: true, svg: text, w: input.wMm, h: input.hMm };
  }

  function prepare(input, o) {
    if (!isObj(input)) throw plain('nothing');
    const notes = [], grey = o.colour === 'grey', width = o.widthMm === undefined || o.widthMm === null ? null : o.widthMm;
    if (width !== null && !(fin(width) && width >= 20 && width <= 500)) throw new Error('export: widthMm');
    let r, title = '';
    if (input.svg !== undefined) {
      if (width !== null) throw plain('failed');
      r = checkedSvg(input);
      title = typeof input.title === 'string' ? input.title.slice(0, 200) : '';
    } else if (Array.isArray(input.items)) {
      if (width !== null) throw plain('pageWidth');
      r = F.panel(input.layout || {}, input.items);
      if (!r || !r.ok) throw plain('nothing');
      if (grey) for (const it of input.items) for (const s of isObj(it) && !it.grid && it.equation === undefined ? greyNotes(it.description, it.data) : []) if (!notes.includes(s)) notes.push(s);
    } else if (input.equation !== undefined) {
      // a formula (equation.js) has its own size: a journal width does not apply
      r = typeof F.equation === 'function' ? F.equation(input.equation, input.style) : null;
      if (!r || !r.ok) throw plain('nothing');
      title = r.tree.name || '';
    } else {
      let d = input.description;
      if (!isObj(d) || !isObj(input.data)) throw plain('nothing');
      title = typeof d.name === 'string' ? d.name : '';
      if (width !== null) d = Object.assign({}, d, { size: Object.assign({}, isObj(d.size) ? d.size : null, { w: width }) });
      r = F.make(d, input.data, input.look);
      if (!r || !r.ok) throw (width !== null ? plain('noFit', num(width)) : plain('nothing'));
      if (width !== null) {
        if (Math.abs(r.w - width) > 0.005) throw plain('noFit', num(width));
        let least = Infinity; for (const m of r.svg.matchAll(/font-size="([\d.]+)"/g)) least = Math.min(least, +m[1]);
        if (least < MIN_PT) throw plain('smallText', num(least));
        if (!lettersFit(r.svg, r.w)) throw plain('noFit', num(width));
      }
      if (grey) notes.push(...greyNotes(d, input.data));
    }
    let svg = r.svg;
    if (grey) svg = toGrey(svg);
    // text sits where the module measured it (advance widths only), in every format and every reader
    svg = svg.replace(/^<svg /, '<svg font-kerning="none" style="font-kerning:none;font-variant-ligatures:none" ');
    return { svg, w: r.w, h: r.h, notes, title };
  }

  /* ---------- PNG (needs a browser) ---------- */
  function withFonts(svg) {
    const want = [['regular', 'normal', 'normal']];
    if (/font-weight="(bold|[6-9]00)"/.test(svg)) want.push(['bold', 'bold', 'normal']);
    if (/font-style="(italic|oblique)"/.test(svg)) want.push(['italic', 'normal', 'italic']);
    if (want.length === 3) want.push(['boldItalic', 'bold', 'italic']);
    return Promise.all(want.map(w => face(w[0]).then(f => `@font-face{font-family:'Inter';font-weight:${w[1]};font-style:${w[2]};src:url(data:font/ttf;base64,${b64(f.raw)}) format('truetype')}`, () => '')))
      .then(css => svg.replace(/^(<svg [^>]*>)/, `$1<style>${css.join('')}</style>`));
  }
  function withDpi(png, dpi) {
    const ppm = Math.round(dpi / 0.0254), chunk = new Uint8Array(21), dv = new DataView(chunk.buffer);
    dv.setUint32(0, 9); chunk.set([112, 72, 89, 115], 4); dv.setUint32(8, ppm); dv.setUint32(12, ppm); chunk[16] = 1;
    dv.setUint32(17, crc32(chunk.subarray(4, 17)));
    return join([png.subarray(0, 33), chunk, png.subarray(33)]);
  }
  function png(p, dpi) {
    const doc = root.document, Img = root.Image;
    const px = v => Math.round(v / 25.4 * dpi), w = px(p.w), h = px(p.h);
    if (typeof F.export.raster === 'function') return Promise.resolve(F.export.raster(p.svg, w, h)).then(b => withDpi(b, dpi));
    if (!doc || !Img) return Promise.reject(plain('noCanvas'));
    return withFonts(p.svg).then(svg => new Promise((ok, no) => {
      const img = new Img(w, h), fail = () => no(plain('noCanvas'));
      img.onload = () => {
        const c = doc.createElement('canvas'); c.width = w; c.height = h;
        const g = c.getContext('2d'); if (!g) return fail();
        const go = () => { g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.drawImage(img, 0, 0, w, h); };
        go();
        // a second pass a moment later: some browsers draw the first one before the font inside the picture is ready
        setTimeout(() => { go(); c.toBlob(bl => (bl ? bl.arrayBuffer().then(a => ok(withDpi(new Uint8Array(a), dpi)), fail) : fail()), 'image/png'); }, 60);
      };
      img.onerror = fail;
      img.src = 'data:image/svg+xml;base64,' + b64(utf8(svg));
    }));
  }

  /* ---------- TIFF (baseline TIFF 6.0, written here from Adobe's published specification; no library) ---------- */
  /* The PNG the page draws, read back to plain 8-bit RGB (colour type 2 or 6, not interlaced; alpha is laid on white). */
  function pngPixels(bytes) {
    const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    if (bytes.length < 33 || dv.getUint32(0) !== 0x89504e47) throw plain('failed');
    let w = 0, h = 0, ct = 0; const idat = [];
    for (let at = 8; at + 12 <= bytes.length;) {
      const n = dv.getUint32(at), type = String.fromCharCode(bytes[at + 4], bytes[at + 5], bytes[at + 6], bytes[at + 7]);
      if (type === 'IHDR') { w = dv.getUint32(at + 8); h = dv.getUint32(at + 12); ct = bytes[at + 17]; if (bytes[at + 16] !== 8 || (ct !== 2 && ct !== 6) || bytes[at + 20] !== 0) throw plain('failed'); }
      else if (type === 'IDAT') idat.push(bytes.subarray(at + 8, at + 8 + n));
      else if (type === 'IEND') break;
      at += 12 + n;
    }
    if (!w || !h || w * h > 4e8) throw plain('failed');
    return inflate(join(idat)).then(raw => {
      const bpp = ct === 6 ? 4 : 3, stride = w * bpp, out = new Uint8Array(w * h * 3);
      if (raw.length !== (stride + 1) * h) throw plain('failed');
      let prev = new Uint8Array(stride), cur = new Uint8Array(stride);
      for (let y = 0; y < h; y++) {
        const f = raw[y * (stride + 1)], line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
        for (let i = 0; i < stride; i++) {
          const a = i >= bpp ? cur[i - bpp] : 0, b = prev[i], c = i >= bpp ? prev[i - bpp] : 0;
          let v = line[i];
          if (f === 1) v += a; else if (f === 2) v += b; else if (f === 3) v += (a + b) >> 1;
          else if (f === 4) { const pa = Math.abs(b - c), pb = Math.abs(a - c), pc = Math.abs(a + b - 2 * c); v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
          else if (f !== 0) throw plain('failed');
          cur[i] = v & 255;
        }
        for (let x = 0; x < w; x++) {
          const al = bpp === 4 ? cur[x * 4 + 3] : 255;
          for (let k = 0; k < 3; k++) out[(y * w + x) * 3 + k] = al === 255 ? cur[x * bpp + k] : Math.round((cur[x * bpp + k] * al + 255 * (255 - al)) / 255);
        }
        const t = prev; prev = cur; cur = t;
      }
      return { w, h, rgb: out };
    });
  }
  /* Baseline RGB, 8 bits a channel, uncompressed, one row to a strip, little-endian; the resolution is in dots per inch. */
  function tiff(img, dpi) {
    const { w, h, rgb } = img, rowBytes = w * 3, dataLen = rowBytes * h, ifdAt = 8 + dataLen + (dataLen & 1);
    const N = 14, valuesAt = ifdAt + 2 + N * 12 + 4, bpsAt = valuesAt, xAt = bpsAt + 6, yAt = xAt + 8, swAt = yAt + 8, offAt = swAt + 6, cntAt = offAt + 4 * h, total = cntAt + 4 * h;
    const out = new Uint8Array(total), dv = new DataView(out.buffer);
    out.set([0x49, 0x49, 42, 0], 0); dv.setUint32(4, ifdAt, true);   // 'II', 42, offset of the first directory
    out.set(rgb, 8);
    let e = ifdAt; dv.setUint16(e, N, true); e += 2;
    const SHORT = 3, LONG = 4, RATIONAL = 5, ASCII = 2;
    const tag = (id, type, count, value) => { dv.setUint16(e, id, true); dv.setUint16(e + 2, type, true); dv.setUint32(e + 4, count, true); if (type === SHORT && count === 1) dv.setUint16(e + 8, value, true); else dv.setUint32(e + 8, value, true); e += 12; };
    tag(256, LONG, 1, w); tag(257, LONG, 1, h); tag(258, SHORT, 3, bpsAt); tag(259, SHORT, 1, 1); tag(262, SHORT, 1, 2); tag(273, LONG, h, h === 1 ? 8 : offAt);
    tag(277, SHORT, 1, 3); tag(278, LONG, 1, 1); tag(279, LONG, h, h === 1 ? rowBytes : cntAt); tag(282, RATIONAL, 1, xAt); tag(283, RATIONAL, 1, yAt); tag(284, SHORT, 1, 1); tag(296, SHORT, 1, 2); tag(305, ASCII, 6, swAt);
    dv.setUint32(e, 0, true);   // no further directory
    for (let i = 0; i < 3; i++) dv.setUint16(bpsAt + 2 * i, 8, true);
    const ppi = Math.round(dpi * 100); dv.setUint32(xAt, ppi, true); dv.setUint32(xAt + 4, 100, true); dv.setUint32(yAt, ppi, true); dv.setUint32(yAt + 4, 100, true);
    out.set(latin('Tally\0'), swAt);
    for (let y = 0; y < h; y++) { dv.setUint32(offAt + 4 * y, 8 + y * rowBytes, true); dv.setUint32(cntAt + 4 * y, rowBytes, true); }
    return out;
  }

  /* ---------- Word ---------- */
  function zip(files) {   // stored entries (the picture is already compressed), fixed times
    const parts = [], dir = []; let at = 0;
    for (const [name, data] of files) {
      const nm = utf8(name), crc = crc32(data), head = new Uint8Array(30), dv = new DataView(head.buffer);
      dv.setUint32(0, 0x04034b50, true); dv.setUint16(4, 20, true); dv.setUint16(6, 0x0800, true); dv.setUint16(10, 0, true); dv.setUint16(12, 0x21, true);
      dv.setUint32(14, crc, true); dv.setUint32(18, data.length, true); dv.setUint32(22, data.length, true); dv.setUint16(26, nm.length, true);
      const cd = new Uint8Array(46), cv = new DataView(cd.buffer);
      cv.setUint32(0, 0x02014b50, true); cv.setUint16(4, 20, true); cv.setUint16(6, 20, true); cv.setUint16(8, 0x0800, true); cv.setUint16(14, 0x21, true);
      cv.setUint32(16, crc, true); cv.setUint32(20, data.length, true); cv.setUint32(24, data.length, true); cv.setUint16(28, nm.length, true); cv.setUint32(42, at, true);
      parts.push(head, nm, data); dir.push(cd, nm); at += 30 + nm.length + data.length;
    }
    const dirLen = dir.reduce((n, p) => n + p.length, 0), end = new Uint8Array(22), ev = new DataView(end.buffer);
    ev.setUint32(0, 0x06054b50, true); ev.setUint16(8, files.length, true); ev.setUint16(10, files.length, true); ev.setUint32(12, dirLen, true); ev.setUint32(16, at, true);
    return join([...parts, ...dir, end]);
  }
  function docx(p, pngBytes) {
    const x = s => F.svg.esc(s), cx = Math.round(p.w * EMU), cy = Math.round(p.h * EMU), tw = v => Math.round(v / 25.4 * 1440);
    const margin = 12.7, pw = Math.max(210, p.w + 2 * margin), ph = Math.max(297, p.h + 2 * margin + 10);   // A4 unless the picture needs more
    const head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n', pkg = 'http://schemas.openxmlformats.org/package/2006/', off = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
    const types = `${head}<Types xmlns="${pkg}content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="svg" ContentType="image/svg+xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>`;
    const rels = `${head}<Relationships xmlns="${pkg}relationships"><Relationship Id="rId1" Type="${off}/officeDocument" Target="word/document.xml"/></Relationships>`;
    const docRels = `${head}<Relationships xmlns="${pkg}relationships"><Relationship Id="rId1" Type="${off}/image" Target="media/image1.png"/><Relationship Id="rId2" Type="${off}/image" Target="media/image2.svg"/></Relationships>`;
    const a = 'http://schemas.openxmlformats.org/drawingml/2006/main', pic = 'http://schemas.openxmlformats.org/drawingml/2006/picture';
    const doc = `${head}<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="${off}" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"><w:body><w:p><w:pPr><w:spacing w:before="0" w:after="0"/></w:pPr><w:r><w:drawing>`
      + `<wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:effectExtent l="0" t="0" r="0" b="0"/><wp:docPr id="1" name="Figure 1" descr="${x(p.title || '')}"/><wp:cNvGraphicFramePr><a:graphicFrameLocks xmlns:a="${a}" noChangeAspect="1"/></wp:cNvGraphicFramePr>`
      + `<a:graphic xmlns:a="${a}"><a:graphicData uri="${pic}"><pic:pic xmlns:pic="${pic}"><pic:nvPicPr><pic:cNvPr id="2" name="image1.png"/><pic:cNvPicPr/></pic:nvPicPr>`
      + `<pic:blipFill><a:blip r:embed="rId1"><a:extLst><a:ext uri="{96DAC541-7B7A-43D3-8B79-37D633B846F1}"><asvg:svgBlip xmlns:asvg="http://schemas.microsoft.com/office/drawing/2016/SVG/main" r:embed="rId2"/></a:ext></a:extLst></a:blip><a:stretch><a:fillRect/></a:stretch></pic:blipFill>`
      + `<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline>`
      + `</w:drawing></w:r></w:p><w:sectPr><w:pgSz w:w="${tw(pw)}" w:h="${tw(ph)}"/><w:pgMar w:top="${tw(margin)}" w:right="${tw(margin)}" w:bottom="${tw(margin)}" w:left="${tw(margin)}" w:header="0" w:footer="0" w:gutter="0"/></w:sectPr></w:body></w:document>`;
    // Word draws the SVG with the fonts on that computer: Arial (the same widths) is named first for it
    const svg = p.svg.replace(/font-family="'Inter', Arial, sans-serif"/, `font-family="Arial, 'Inter', sans-serif"`);
    return zip([['[Content_Types].xml', utf8(types)], ['_rels/.rels', utf8(rels)], ['word/document.xml', utf8(doc)], ['word/_rels/document.xml.rels', utf8(docRels)], ['word/media/image1.png', pngBytes], ['word/media/image2.svg', utf8('<?xml version="1.0" encoding="UTF-8"?>\n' + svg)]]);
  }

  const TIFF_DPI = { min: 300, line: 600 };   // journal-figure-rules.md: 300 at least, 600 for line art (most journals; 1200 can be chosen)
  const TYPES = { svg: 'image/svg+xml', png: 'image/png', pdf: 'application/pdf', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', tiff: 'image/tiff', eps: 'application/postscript' };
  function exportFigure(input, options) {
    const o = isObj(options) ? options : {}, format = o.format || 'svg', dpi = o.dpi === undefined ? 300 : o.dpi;
    return new Promise(ok => {
      if (!TYPES[format]) throw new Error('export: format');
      if (!(fin(dpi) && dpi >= 72 && dpi <= 1200)) throw new Error('export: dpi');
      if (format === 'tiff' && o.dpi !== undefined && dpi < TIFF_DPI.min) throw new Error('export: dpi');   // journals ask for 300 dpi at least
      const p = prepare(input, o);
      const bytes = format === 'svg' ? utf8(p.svg) : format === 'png' ? png(p, dpi) : format === 'pdf' ? pdf(p.svg, p.w, p.h, p.title)
        : format === 'eps' ? eps(p.svg, p.w, p.h, p.title, p.notes)
        : format === 'tiff' ? (n => png(p, n).then(pngPixels).then(img => tiff(img, n)))(o.dpi === undefined ? TIFF_DPI.line : dpi) : png(p, 600).then(b => docx(p, b));
      ok(Promise.resolve(bytes).then(b => Object.assign(new (env('Blob'))([b], { type: TYPES[format] }), { notes: p.notes, mm: { w: p.w, h: p.h } })));
    }).catch(e => { throw (e && e.plain ? e : Object.assign(new Error(say('failed')), { plain: true, code: 'failed', cause: e })); });
  }

  F.export = exportFigure;
  F.export.WIDTHS = WIDTHS;
  F.export.WORDS = WORDS;
  F.export.FORMATS = Object.keys(TYPES);
  F.export.MIN_PT = MIN_PT;
  F.export.fonts = null;
  F.export.env = null;      // tests may hand in { Blob, Response, CompressionStream, DecompressionStream, TextEncoder }
  F.export.raster = null;   // tests may hand in (svg, widthPx, heightPx) -> Promise of PNG bytes
})(typeof globalThis !== 'undefined' ? globalThis : this);
