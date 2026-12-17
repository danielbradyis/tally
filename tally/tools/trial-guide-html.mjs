// Builds the trial guide as one self-contained page: tally/docs/TRIAL-GUIDE.md plus its pictures (inlined as data: URIs).
// Handles only the markdown the guide uses: headings, paragraphs, bullet and numbered lists (one nested level), bold, code, pictures.
// No dependency; every piece of text is escaped. MIT License, Copyright (c) 2026 Daniel Brady.
import fs from 'node:fs';
import path from 'node:path';

const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function inline(s) {
  const parts = s.split(/(`[^`]*`)/);
  return parts.map((p, i) => i % 2 ? '<code>' + esc(p.slice(1, -1)) + '</code>'
    : esc(p).replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')).join('');
}

function picture(alt, rel, baseDir) {
  const file = path.resolve(baseDir, rel);
  if (path.relative(path.resolve(baseDir), file).startsWith('..') || path.isAbsolute(rel) || !/\.png$/i.test(file) || !fs.existsSync(file)) throw new Error('guide picture missing or not a PNG: ' + rel);
  const b64 = fs.readFileSync(file).toString('base64');
  return `<figure><img alt="${esc(alt)}" src="data:image/png;base64,${b64}"><figcaption>${esc(alt)}</figcaption></figure>`;
}

export function guideHtml(mdPath) {
  const baseDir = path.dirname(mdPath);
  const lines = fs.readFileSync(mdPath, 'utf8').replace(/\r\n/g, '\n').split('\n');
  const out = [];
  let title = 'Tally trial guide';
  let list = null;        // 'ul' | 'ol' | null
  let item = false;       // a top-level <li> is open
  let sub = false;        // its nested <ul> is open
  const endItem = () => { if (sub) { out.push('</ul>'); sub = false; } if (item) { out.push('</li>'); item = false; } };
  const closeList = () => { endItem(); if (list) { out.push(`</${list}>`); list = null; } };
  const openItem = (kind, text) => { endItem(); if (list !== kind) { closeList(); out.push(`<${kind}>`); list = kind; } out.push('<li>' + inline(text)); item = true; };
  for (const l of lines) {
    let m;
    if (!l.trim()) continue;
    if ((m = /^(#{1,3}) (.*)$/.exec(l))) {
      closeList(); out.push(`<h${m[1].length}>${inline(m[2])}</h${m[1].length}>`);
      if (m[1].length === 1) title = m[2];
    } else if ((m = /^!\[([^\]]*)\]\(([^)]+)\)\s*$/.exec(l))) { closeList(); out.push(picture(m[1], m[2], baseDir)); }
    else if ((m = /^   - (.*)$/.exec(l)) && item) {
      if (!sub) { out.push('<ul>'); sub = true; }
      out.push('<li>' + inline(m[1]) + '</li>');
    } else if ((m = /^- (.*)$/.exec(l))) openItem('ul', m[1]);
    else if ((m = /^\d+\. (.*)$/.exec(l))) openItem('ol', m[1]);
    else { closeList(); out.push('<p>' + inline(l) + '</p>'); }
  }
  closeList();
  const body = out.join('\n');
  const css = 'body{font:16px/1.55 system-ui,sans-serif;max-width:46rem;margin:2rem auto;padding:0 1rem;color:#1c1c1c;background:#fff}'
    + 'h1,h2{line-height:1.25}code{background:#f0f0f0;padding:0 .25em;border-radius:3px}'
    + 'figure{margin:1rem 0}img{max-width:100%;height:auto;border:1px solid #ccc}figcaption{font-size:.85rem;color:#555}';
  return `<!doctype html>\n<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">`
    + `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'">`
    + `<title>${esc(title)}</title><style>${css}</style></head><body>\n${body}\n</body></html>\n`;
}
