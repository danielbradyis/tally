/* Tally report as a Word file (Oscail Institute): the report or the supplementary information, written as a .docx from
   plain blocks. No library: a ZIP writer and a few fixed WordprocessingML parts, the approach agreed for figures
   (figures/NOTES-F3.md, "Export approach"). The ZIP writer is a copy of the one in figures/export.js (that file is
   not this builder's to change); share it from there later and drop this copy.
   Every text is data from the datasheet or the writer: it is XML-escaped here before it enters any part, and
   characters XML 1.0 does not allow are dropped (AGENTS.md rule 6).
   TallyReportDocx.build(blocks, { title }) -> Uint8Array (the .docx file). Blocks, in order:
     { kind: 'title', text } | { kind: 'subtitle', text } | { kind: 'heading', text } | { kind: 'para', runs }
     { kind: 'rows', rows: [{ label, value }] }   label and value as runs: a two-column list without lines
     { kind: 'table', title, columns, rows }       title, every cell and header as runs
     { kind: 'figure', png: Uint8Array, svg, wMm, hMm, caption: [runs, ...] }   svg optional (Word 2019 and later
       show it; the PNG is the fallback for older Word, LibreOffice and Google Docs)
   Runs: a string, or an array of strings and { text, italic, bold } (the writer's rich text).
   Page: A4, margins 18 mm top and bottom, 20 mm left and right (as the A4 pages on screen).
   MIT License, Copyright (c) 2026 Daniel Brady. */
(function (root) {
  'use strict';
  const utf8 = s => new TextEncoder().encode(s);
  /* an SVG part is read only with its namespace (the counts figure has none: families/counts.js; walk P10, 29 Nov 2026) */
  const withNs = svg => (/^\s*<svg\b(?![^>]*\sxmlns=)/.test(String(svg)) ? String(svg).replace(/^\s*<svg\b/, '<svg xmlns="http://www.w3.org/2000/svg"') : svg);
  /* an SVG embedded in the Word file is untrusted text: same safety standard as checkedSvg in figures/export.js (that one is
     private to its module, so this mirrors it). Returns the cleaned text, or '' when it must not be embedded (PNG only). */
  const cleanSvg = input => {
    try {
      if (typeof input !== 'string') return '';
      let t = input.replace(/[^\u0009\u000A\u000D -\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, '').replace(/^\s*<\?xml[^>]*\?>\s*/i, '').trim();
      if (!t || t.length > 8e6 || !/^<svg[\s>]/.test(t)) return '';
      if (/<\?xml/i.test(t) || /<!(?:DOCTYPE|ENTITY)/i.test(t) || /<\s*(?:script|foreignObject)\b/i.test(t)) return '';
      if (/<[^>]*[\s"'\/]on[a-z]+\s*=/i.test(t)) return '';
      if (/\b(?:[\w-]+:)?(?:href|src)\s*=\s*["']\s*(?!#)/i.test(t)) return '';
      if (/javascript:|data:|@\s*import/i.test(t)) return '';
      if (/url\(/i.test(t.replace(/url\(\s*["']?#[\w.-]+["']?\s*\)/g, ''))) return '';
      // Word gets plain SVG only: the editor's own hooks (data-el, data-item, data-mark, data-ptlabel, pointer-events) go, inside tags only
      t = t.replace(/<[^<>]+>/g, tag => tag.replace(/\s(?:data-[\w.-]+|pointer-events)\s*=\s*(?:"[^"]*"|'[^']*')/g, ''));
      if (typeof DOMParser === 'function') {
        const doc = new DOMParser().parseFromString(t, 'image/svg+xml');
        if (!doc || !doc.documentElement || doc.getElementsByTagName('parsererror').length) return '';
      }
      return t;
    } catch (e) { return ''; }
  };
  /* XML text: the five escapes, and only the characters XML 1.0 allows */
  const esc = s => String(s == null ? '' : s)
    .replace(/[^\u0009\u000A\u000D -퟿-�\u{10000}-\u{10FFFF}]/gu, '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');

  /* ---------- ZIP (stored entries, fixed times): a copy of figures/export.js zip() ---------- */
  let CRC = null;
  function crc32(bytes) {
    if (!CRC) { CRC = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; CRC[n] = c >>> 0; } }
    let c = 0xffffffff; for (let i = 0; i < bytes.length; i++) c = CRC[(c ^ bytes[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0;
  }
  function join(parts) { const n = parts.reduce((a, p) => a + p.length, 0), out = new Uint8Array(n); let at = 0; for (const p of parts) { out.set(p, at); at += p.length; } return out; }
  function zip(files) {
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

  /* ---------- WordprocessingML ---------- */
  const tw = mm => Math.round(mm / 25.4 * 1440), EMU = 36000;
  const runList = x => (x == null ? [] : Array.isArray(x) ? x.flatMap(runList) : typeof x === 'number' ? (Number.isFinite(x) ? [String(x)] : []) : [x]);   /* a number, 0 included, is written, never dropped */
  function runs(x, extra) {
    return runList(x).map(r => {
      const o = typeof r === 'string' ? { text: r } : { text: r.text != null ? r.text : r.italic != null && r.italic !== true ? r.italic : '', italic: r.italic != null && r.italic !== false, bold: !!r.bold };
      const pr = (extra && extra.bold) || o.bold ? '<w:b/>' : '';
      const it = o.italic ? '<w:i/>' : '';
      /* formatted words from the figure page (Part B: the format bar): underline, super and subscript, colour, size */
      const R = typeof r === 'object' && r ? r : {}, hex = typeof R.colour === 'string' && /^#[0-9a-f]{6}$/i.test(R.colour) ? R.colour.slice(1).toUpperCase() : '';
      const st = R.strike === true ? '<w:strike/>' : '', un = R.underline === true ? '<w:u w:val="single"/>' : '', va = R.sup === true ? '<w:vertAlign w:val="superscript"/>' : R.sub === true ? '<w:vertAlign w:val="subscript"/>' : '';
      const half = Number.isFinite(R.size) && R.size >= 4 && R.size <= 48 ? Math.round(R.size * 2) : extra && extra.size ? extra.size : 0;
      const sz = half ? `<w:sz w:val="${half}"/><w:szCs w:val="${half}"/>` : '';
      const col = hex ? `<w:color w:val="${hex}"/>` : extra && extra.grey ? '<w:color w:val="333333"/>' : '';
      /* a line break in the words (a wrapped table header, 5 Dec 2026) is Word's own break */
      return `<w:r>${pr || it || st || sz || col || un || va ? `<w:rPr>${pr}${it}${st}${col}${sz}${un}${va}</w:rPr>` : ''}<w:t xml:space="preserve">${String(o.text).split('\n').map(esc).join('</w:t><w:br/><w:t xml:space="preserve">')}</w:t></w:r>`;
    }).join('');
  }
  const p = (inner, ppr) => `<w:p>${ppr ? `<w:pPr>${ppr}</w:pPr>` : ''}${inner}</w:p>`;
  const space = (before, after) => `<w:spacing w:before="${before}" w:after="${after}"/>`;
  const cellBorder = (bottom, top) => `<w:tcBorders>${top ? `<w:top w:val="single" w:sz="${top}" w:color="999999"/>` : ''}${bottom ? `<w:bottom w:val="single" w:sz="${bottom}" w:color="999999"/>` : '<w:bottom w:val="nil"/>'}</w:tcBorders>`;
  /* columns only as wide as their content (Daniel, 5 Dec 2026: "make that table narrower ... It's ridiculously spaced"): the longest line of
     each column at 9 pt (about 1.7 mm a character) plus the cell's gap, never wider than the page's text (170 mm) */
  const plainOf = x => runList(x).map(r => (typeof r === 'string' ? r : r && r.text != null ? r.text : r && typeof r.italic === 'string' ? r.italic : '')).join('');
  function fitWidths(t, n, most) {
    const skip = new Set(t.groups || []), longest = Array(n).fill(0);
    const see = (x, i) => { for (const line of plainOf(x).split('\n')) longest[i] = Math.max(longest[i], line.length); };
    (t.columns || []).forEach(see); t.rows.forEach((r, k) => { if (!skip.has(k)) r.forEach(see); });
    const w = longest.map(c => Math.max(10, c * 1.7 + 3)), sum = w.reduce((a, b) => a + b, 0);
    return sum > most ? w.map(v => v * most / sum) : w;
  }
  function table(t, opts) {
    const o = opts || {}, n = t.columns ? t.columns.length : (t.rows[0] || []).length;
    const colW = o.colW || (o.fit ? fitWidths(t, n, o.width || 170) : Array(n).fill((o.width || 170) / n)), width = o.colW || o.fit ? colW.reduce((a, b) => a + b, 0) : o.width || 170;
    const cell = (x, w, border, head) => `<w:tc><w:tcPr><w:tcW w:w="${tw(w)}" w:type="dxa"/>${border}</w:tcPr>${p(runs(x, { size: 18, grey: head }), space(20, 20))}</w:tc>`;
    const grid = `<w:tblGrid>${colW.map(w => `<w:gridCol w:w="${tw(w)}"/>`).join('')}</w:tblGrid>`;
    /* an optional heading over some columns (t.over: [[label, first column, how many]]), one cell spanning them (fix round 1 of job stats-g7-s2) */
    const wide = (from, k) => colW.slice(from, from + k).reduce((a, b) => a + b, 0);
    const overCell = (x, from, k) => `<w:tc><w:tcPr><w:tcW w:w="${tw(wide(from, k))}" w:type="dxa"/>${k > 1 ? `<w:gridSpan w:val="${k}"/>` : ''}${x ? cellBorder(4) : cellBorder(0)}</w:tcPr>${p(x ? runs(x, { size: 18, grey: true }) : '', space(20, 20))}</w:tc>`;
    const over = Array.isArray(t.over) && t.over.length && t.columns ? (() => { let at = 0, out = ''; for (const [x, from, k] of t.over) { if (from > at) out += overCell('', at, from - at); out += overCell(x, from, k); at = from + k; } if (at < n) out += overCell('', at, n - at); return `<w:tr><w:trPr><w:tblHeader/></w:trPr>${out}</w:tr>`; })() : '';
    const head = over + (t.columns ? `<w:tr><w:trPr><w:tblHeader/></w:trPr>${t.columns.map((c, i) => cell(c, colW[i], o.lines ? cellBorder(8) : cellBorder(0), true)).join('')}</w:tr>` : '');
    /* a measure's own row (Table 2's blocks): its name and unit across the row, in italics, no line under it */
    const groups = new Set(t.groups || []), whole = colW.reduce((a, b) => a + b, 0);
    const span = x => `<w:tc><w:tcPr><w:tcW w:w="${tw(whole)}" w:type="dxa"/><w:gridSpan w:val="${n}"/>${cellBorder(0)}</w:tcPr>${p(runList(x).map(r => runs(typeof r === 'string' ? { text: r, italic: true } : Object.assign({}, r, { italic: true }), { size: 18 })).join(''), space(80, 20) + '<w:keepNext/>')}</w:tc>`;
    const body = t.rows.map((r, k) => `<w:tr><w:trPr><w:cantSplit/></w:trPr>${groups.has(k) ? span(r[0]) : r.map((c, i) => cell(c, colW[i], o.lines ? cellBorder(4) : cellBorder(0), false)).join('')}</w:tr>`).join('');
    return `<w:tbl><w:tblPr><w:tblW w:w="${tw(width)}" w:type="dxa"/><w:tblLayout w:type="fixed"/><w:tblCellMar><w:left w:w="0" w:type="dxa"/><w:right w:w="113" w:type="dxa"/></w:tblCellMar></w:tblPr>${grid}${head}${body}</w:tbl>`;
  }
  function drawing(f, id) {
    const cx = Math.round(f.wMm * EMU), cy = Math.round(f.hMm * EMU), a = 'http://schemas.openxmlformats.org/drawingml/2006/main', pic = 'http://schemas.openxmlformats.org/drawingml/2006/picture';
    const svg = f.svgRel ? `<a:extLst><a:ext uri="{96DAC541-7B7A-43D3-8B79-37D633B846F1}"><asvg:svgBlip xmlns:asvg="http://schemas.microsoft.com/office/drawing/2016/SVG/main" r:embed="${f.svgRel}"/></a:ext></a:extLst>` : '';
    return `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:effectExtent l="0" t="0" r="0" b="0"/><wp:docPr id="${id}" name="Figure ${id}" descr="${esc(f.descr || '')}"/><wp:cNvGraphicFramePr><a:graphicFrameLocks xmlns:a="${a}" noChangeAspect="1"/></wp:cNvGraphicFramePr>`
      + `<a:graphic xmlns:a="${a}"><a:graphicData uri="${pic}"><pic:pic xmlns:pic="${pic}"><pic:nvPicPr><pic:cNvPr id="${id}" name="figure${id}.png"/><pic:cNvPicPr/></pic:nvPicPr>`
      + `<pic:blipFill><a:blip r:embed="${f.pngRel}">${svg}</a:blip><a:stretch><a:fillRect/></a:stretch></pic:blipFill>`
      + `<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;
  }

  function build(blocks, opts) {
    const o = opts || {}, media = [], rels = [];
    const rel = (target, type) => { const id = 'rId' + (rels.length + 10); rels.push(`<Relationship Id="${id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/${type}" Target="${target}"/>`); return id; };
    let figN = 0;
    const body = (blocks || []).map(b => {
      switch (b && b.kind) {
        case 'title': return p(runs(b.text), '<w:pStyle w:val="Heading1"/>');
        case 'subtitle': return p(runs(b.text, { size: 26 }), space(0, 120));
        case 'heading': return p(runs(b.text), '<w:pStyle w:val="Heading2"/>');
        case 'para': return p(runs(b.runs), space(40, 40));
        case 'rows': return table({ rows: b.rows.map(r => [r.label, r.value]) }, { colW: [40, 130] });
        case 'table': return (b.title ? p(runs(b.title), '<w:keepNext/>' + space(160, 60)) : '') + table(b, { lines: true, width: b.width || 170, fit: b.fit === true }) + p('', space(0, 60));
        case 'figure': {
          if (!(b.png instanceof Uint8Array) || !(Number.isFinite(b.wMm) && b.wMm > 0 && Number.isFinite(b.hMm) && b.hMm > 0)) return '';
          figN++;
          const png = 'media/figure' + figN + '.png';
          media.push(['word/' + png, b.png]);
          const f = { wMm: b.wMm, hMm: b.hMm, descr: b.descr, pngRel: rel(png, 'image') };
          const safeSvg = cleanSvg(b.svg);
          if (safeSvg) {
            const svg = 'media/figure' + figN + '.svg';
            media.push(['word/' + svg, utf8('<?xml version="1.0" encoding="UTF-8"?>\n' + withNs(safeSvg).replace(/font-family="'Inter', Arial, sans-serif"/g, `font-family="Arial, 'Inter', sans-serif"`))]);
            f.svgRel = rel(svg, 'image');
          }
          return p(drawing(f, figN), '<w:keepNext/>' + space(160, 60)) + (b.caption || []).map(c => p(runs(c, { size: 18 }), space(20, 20))).join('');
        }
        default: return '';
      }
    }).join('');
    /* a body that ends with a table needs a paragraph before the section properties */
    const bodyEnd = /<\/w:tbl>$/.test(body) ? '<w:p/>' : '';
    const head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n', pkg = 'http://schemas.openxmlformats.org/package/2006/', off = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
    const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
    const types = `${head}<Types xmlns="${pkg}content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="svg" ContentType="image/svg+xml"/>`
      + `<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>`;
    const pkgRels = `${head}<Relationships xmlns="${pkg}relationships"><Relationship Id="rId1" Type="${off}/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>`;
    const docRels = `${head}<Relationships xmlns="${pkg}relationships"><Relationship Id="rId1" Type="${off}/styles" Target="styles.xml"/>${rels.join('')}</Relationships>`;
    const styles = `${head}<w:styles xmlns:w="${W}"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:eastAsia="Arial" w:cs="Arial"/><w:sz w:val="20"/><w:szCs w:val="20"/><w:lang w:val="en-GB"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="0" w:line="264" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>`
      + `<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>`
      + `<w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:uiPriority w:val="9"/><w:qFormat/><w:pPr><w:keepNext/><w:spacing w:before="0" w:after="80"/><w:outlineLvl w:val="0"/></w:pPr><w:rPr><w:b/><w:bCs/><w:sz w:val="34"/><w:szCs w:val="34"/></w:rPr></w:style>`
      + `<w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:uiPriority w:val="9"/><w:unhideWhenUsed/><w:qFormat/><w:pPr><w:keepNext/><w:spacing w:before="200" w:after="60"/><w:outlineLvl w:val="1"/></w:pPr><w:rPr><w:b/><w:bCs/><w:sz w:val="24"/><w:szCs w:val="24"/></w:rPr></w:style></w:styles>`;
    const core = `${head}<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>${esc(o.title || '')}</dc:title><dc:creator>Tally</dc:creator></cp:coreProperties>`;
    const doc = `${head}<w:document xmlns:w="${W}" xmlns:r="${off}" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"><w:body>${body}${bodyEnd}`
      + `<w:sectPr><w:pgSz w:w="${tw(210)}" w:h="${tw(297)}"/><w:pgMar w:top="${tw(18)}" w:right="${tw(20)}" w:bottom="${tw(18)}" w:left="${tw(20)}" w:header="${tw(9)}" w:footer="${tw(9)}" w:gutter="0"/></w:sectPr></w:body></w:document>`;
    return zip([['[Content_Types].xml', utf8(types)], ['_rels/.rels', utf8(pkgRels)], ['docProps/core.xml', utf8(core)], ['word/document.xml', utf8(doc)], ['word/styles.xml', utf8(styles)], ['word/_rels/document.xml.rels', utf8(docRels)], ...media]);
  }

  const api = { build, esc, withNs, cleanSvg };
  root.TallyReportDocx = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
