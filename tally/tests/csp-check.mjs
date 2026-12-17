// The check behind tests/csp-hashes.test.mjs and tests/csp.test.mjs: which executable inline scripts of a page
// its meta Content-Security-Policy does not allow, with each script hashed as the browser hashes it.
// MIT License, Copyright (c) 2026 Daniel Brady.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';

/* What the HTML parser leaves as each executable inline script's text, and the page's meta policy. */
export function pageScripts(html) {
  const norm = html.replace(/\r\n?/g, '\n');
  const scripts = [];
  for (const m of norm.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)) {
    /* a script runs when it has no type, an empty one, a JavaScript MIME type (parameters ignored) or "module" */
    const type = /(?:^|\s)type\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(m[1]);
    const t = type ? (type[1] ?? type[2] ?? type[3]).split(';')[0].trim().toLowerCase() : '';
    if (t && t !== 'module' && !/^(text|application)\/(x-)?(java|ecma)script(1\.[0-5])?$|^text\/(jscript|livescript)$/.test(t)) continue; // data blocks do not run
    assert.ok(!/\bsrc\s*=/i.test(m[1]), 'no external scripts');
    scripts.push(m[2]);
  }
  const metas = [...norm.matchAll(/<meta http-equiv="Content-Security-Policy" content="([^"]+)">/gi)];
  assert.equal(metas.length, 1, 'exactly one meta policy');
  return { scripts, csp: metas[0][1] };
}

export const sha = t => `'sha256-${createHash('sha256').update(t, 'utf8').digest('base64')}'`;
export const scriptSrc = csp => (csp.split(';').map(s => s.trim().split(/\s+/)).find(d => d[0].toLowerCase() === 'script-src') || []).slice(1);

export function uncovered(html) {
  const { scripts, csp } = pageScripts(html);
  const allowed = new Set(scriptSrc(csp));
  assert.ok(!allowed.has("'unsafe-inline'") && !allowed.has("'unsafe-eval'"), 'no unsafe-inline or unsafe-eval');
  return { count: scripts.length, missing: scripts.map(sha).filter(h => !allowed.has(h)) };
}

