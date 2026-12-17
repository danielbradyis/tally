/* The Zenodo witness in Chromium gives the same note, plan and lines as in Node (NOTES.md Part 3, V13 and V14).
   Skipped when Playwright or Chromium is not installed. The page fetches only the module files from a local server;
   nothing is asked of Zenodo or DataCite. MIT licence, Copyright (c) 2026 Daniel Brady. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const MIME = { '.mjs': 'text/javascript', '.json': 'application/json' };

/* the same work in both places: a note, the plan, and the lines for four sets of answers */
async function work(Z, words, sealed) {
  const tr = (k, v) => (words[k] === undefined ? 'MISSING ' + k : words[k].replace(/\{(\w+)\}/g, (m, n) => (v && n in v ? v[n] : 'MISSING')));
  const RID = '1234567', DOI = '10.5281/zenodo.' + RID, ZU = 'https://zenodo.org/api/records/' + RID, name = 'TLY-20261118-0001-AAAAA-BBBBB-CCCCC-DDDDD-EEEEE-FF.tally-seal.json';
  const note = await Z.depositNote({ seal: name.slice(0, -16), sealedFile: sealed, doi: 'https://doi.org/' + DOI, nowMs: Date.parse('2027-03-01T10:00:00Z') });
  const r = await Z.readDepositNote(note, sealed, name.slice(0, -16));
  const sha = await Z.sealSha256Of(sealed);
  const j = (o, s, url) => ({ status: s, url, text: typeof o === 'string' ? o : JSON.stringify(o) });
  const rec = o => j({ id: 1234567, doi: DOI, created: '2026-12-01T09:00:00.1+00:00', updated: o.updated || '2026-12-01T09:00:00.1+00:00',
    metadata: { description: 'SHA-256: ' + (o.sha || sha), publication_date: '2019-01-01', access_right: o.access || 'open' }, files: [{ key: name, size: 10 }] }, 200, ZU);
  const files = j({ entries: [{ key: name, created: '2026-12-01T09:00:01Z', updated: '2026-12-01T09:00:02Z' }] }, 200, ZU + '/files');
  const dc = j({ data: { attributes: { doi: DOI, url: 'https://zenodo.org/records/' + RID, registered: '2026-12-01T09:00:10Z' } } }, 200, 'https://api.datacite.org/dois/' + DOI);
  const file = b => ({ status: 200, url: ZU + '/files/x/content', bytes: new TextEncoder().encode(b) });
  const sets = [
    { record: rec({}), files, file: file(sealed), datacite: dc },
    { record: rec({ updated: '2027-01-15T12:00:00Z', sha: 'f'.repeat(64) }), files, file: file(sealed + ' '), datacite: { error: true } },
    { record: rec({ access: 'restricted' }), datacite: j('{', 200, 'https://api.datacite.org/dois/' + DOI) },
    { record: j({ status: 410 }, 410, ZU), datacite: j({}, 404, 'https://api.datacite.org/dois/' + DOI) },
  ];
  const lines = await Promise.all(sets.map(answers => Z.zenodoLines({ note: r.note, sealedFile: sealed, stamped: true, line7: 'passed', stampMs: Date.parse('2026-11-18T21:14:02Z'), nowMs: Date.parse('2027-03-01T10:00:00Z'), answers }, tr)));
  return JSON.stringify({ note, r, plan: Z.zenodoPlan(r.note, tr), filePlan: Z.zenodoFilePlan(r.note, sets[0].record), steps: Z.depositSteps({ id: 'x', version: 3 }, tr), lines });
}

test('Chromium gives the same Zenodo note, plan and lines as Node', async t => {
  let chromium;
  try { ({ chromium } = createRequire(import.meta.url)('playwright')); } catch { t.skip('Playwright not installed'); return; }
  const sealed = '{"format":"tally-seal","test":"é ✓"}\n';
  const words = JSON.parse(readFileSync(root + 'words.json', 'utf8'));
  const node = await work(await import('../zenodo.mjs'), words, sealed);
  const server = createServer(async (req, res) => {
    const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (path === '/') { res.writeHead(200, { 'content-type': 'text/html' }); res.end('<!doctype html><title>zenodo</title>'); return; }
    if (path.includes('..') || !/^\/[\w.-]+\.(mjs|json)$/.test(path)) { res.writeHead(404); res.end(); return; }
    try { const body = await readFile(root + path.slice(1)); res.writeHead(200, { 'content-type': MIME[path.slice(path.lastIndexOf('.'))] }); res.end(body); }
    catch { res.writeHead(404); res.end(); }
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  let browser;
  try {
    try { browser = await chromium.launch(); } catch { t.skip('Chromium not installed'); return; }
    const page = await browser.newPage();
    await page.goto(`http://127.0.0.1:${server.address().port}/`);
    const got = await page.evaluate(async ([src, words, sealed]) => {
      const Z = await import('/zenodo.mjs');
      const work = new Function('return ' + src)();   /* the test's own function, the same text as in Node */
      return work(Z, words, sealed);
    }, [work.toString(), words, sealed]);
    assert.equal(got, node);
    assert.ok(!got.includes('MISSING'));
    assert.equal(JSON.parse(node).lines.length, 4);
  } finally { if (browser) await browser.close(); server.close(); }
});
