/* Identity task 2: version 3 files (personal keys, the vendored Ed25519 library) give the same results and reports in
   Chromium as in Node. Files are made in Node (keys-helpers.mjs); the folder is served from 127.0.0.1 (a secure
   context, so WebCrypto works); nothing else is fetched. Skipped when Playwright or Chromium is missing.
   MIT licence, Copyright (c) 2026 Daniel Brady. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import * as K from '../keys.mjs';
import * as R from '../record.mjs';
import * as D from '../verdict.mjs';
import * as H from './keys-helpers.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const WORDS = JSON.parse(readFileSync(root + 'words.json', 'utf8'));
const MIME = { '.mjs': 'text/javascript', '.js': 'text/javascript', '.json': 'application/json' };

async function cases() {
  const l = await H.listAB(), a = await H.auth(), roots = [Array.from(a.root.der)];
  const good = await H.sealV3(l, H.B, { stamp: '2026-11-20T12:00:00Z' });
  const note = await K.revocationNote({ key: await H.pub(H.A), made: '2026-11-19' }, H.signer(H.A));
  let withdrawn = await K.revokeKey(l, { keyId: l.listId, reason: 'lost', note, date: '2026-12-01', by: await H.pub(H.B) }, H.signer(H.B));
  withdrawn = await H.stampEvent(withdrawn, 2, '2026-12-01T09:00:00Z');
  const after = await H.sealV3(l, H.A, { date: '2026-12-02', stamp: '2026-12-02T12:00:00Z' });
  const badSig = H.clone(good); badSig.signature.value = R.toBase64(new Uint8Array(64));
  const fork = await H.listAB({ addDate: '2026-11-22' });
  return [
    { name: 'good, stamped, roots', text: JSON.stringify(good), opts: { roots } },
    { name: 'local, no stamp', text: JSON.stringify(await H.sealV3(l, H.A)), opts: {} },
    { name: 'signature changed', text: JSON.stringify(badSig), opts: {} },
    { name: 'withdrawn before sealing', text: JSON.stringify(after), opts: { keyList: withdrawn } },
    { name: 'fork', text: JSON.stringify(good), opts: { keyList: fork } },
    { name: 'loose note', text: JSON.stringify(good), opts: { revocations: [note] } },
    { name: 'version 2', text: JSON.stringify(await R.sealFile(H.plan())), opts: {} },
  ];
}
const withRoots = o => (o.roots ? { ...o, roots: o.roots.map(r => Uint8Array.from(r)) } : o);
const trW = (k, v) => (WORDS[k] === undefined ? 'MISSING ' + k : WORDS[k].replace(/\{(\w+)\}/g, (m, n) => (v && n in v ? v[n] : 'MISSING')));

test('Chromium gives the same results and reports as Node on version 3 files', async t => {
  let chromium;
  try { ({ chromium } = createRequire(import.meta.url)('playwright')); } catch { t.skip('Playwright not installed'); return; }
  const server = createServer(async (req, res) => {
    const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (path === '/') { res.writeHead(200, { 'content-type': 'text/html' }); res.end('<!doctype html><title>seal</title>'); return; }
    if (path.includes('..')) { res.writeHead(400); res.end(); return; }
    try { const body = await readFile(root + path.slice(1)); res.writeHead(200, { 'content-type': MIME[path.slice(path.lastIndexOf('.'))] || 'application/octet-stream' }); res.end(body); }
    catch { res.writeHead(404); res.end(); }
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  let browser;
  try {
    try { browser = await chromium.launch(); } catch { t.skip('Chromium not installed'); return; }
    const page = await browser.newPage();
    await page.goto(`http://127.0.0.1:${server.address().port}/`);
    const seen = new Set();
    for (const c of await cases()) {
      const got = await page.evaluate(async c => {
        const D = await import('/verdict.mjs');
        const W = await (await fetch('/words.json')).json();
        const tr = (k, v) => (W[k] === undefined ? 'MISSING ' + k : W[k].replace(/\{(\w+)\}/g, (m, n) => (v && n in v ? v[n] : 'MISSING')));
        const opts = c.opts.roots ? { ...c.opts, roots: c.opts.roots.map(r => Uint8Array.from(r)) } : c.opts;
        const { result, report } = await D.checkFile(c.text, opts, tr);
        return JSON.stringify({ checks: result.checks, messages: result.messages, level: result.level, ok: result.ok, report });
      }, c);
      const { result, report } = await D.checkFile(c.text, withRoots(c.opts), trW);
      const want = JSON.stringify({ checks: result.checks, messages: result.messages, level: result.level, ok: result.ok, report });
      assert.equal(got, want, c.name);
      assert.ok(!got.includes('MISSING'), c.name);
      seen.add(result.checks.signer + '/' + result.checks.signature);
      t.diagnostic(c.name + ': ' + result.level + ', signer ' + result.checks.signer);
    }
    assert.deepEqual([...seen].sort(), ['listed/verified', 'not-applicable/not-applicable', 'not-checked/invalid', 'refused/verified']);
  } finally { if (browser) await browser.close(); server.close(); }
});
