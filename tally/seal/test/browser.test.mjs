/* Task 10: the seal modules run in Chromium and give the same verdicts and reports as in Node, on the stored fixtures.
   The folder is served from a local static server on 127.0.0.1 (a secure context, so WebCrypto works); nothing else
   is fetched. Skipped when Playwright or Chromium is missing. WebKit and Firefox are not run here. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import * as R from '../record.mjs';
import * as D from '../verdict.mjs';
import { QTST, GRANTED } from '../trustlist.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const dir = root + 'test/fixtures/revocation/';
const rv = n => new Uint8Array(readFileSync(dir + n));
const RECORD = JSON.parse(readFileSync(dir + 'record.json', 'utf8'));
const T0 = '2020-01-01T00:00:00Z';
const svc = (certName, o = {}) => ({ country: 'ZZ', tsp: 'Made-up provider', name: 'Made-up QTST', type: QTST, status: GRANTED,
  start: o.start || T0, startMs: Date.parse(o.start || T0), certName, history: [], listIssued: '2026-11-01T00:00:00Z' });
const withCerts = list => list.map(({ certName, ...s }) => ({ ...s, certs: [rv(certName)] }));
const WORDS = JSON.parse(readFileSync(root + 'words.json', 'utf8'));
const trWords = W => (k, v) => (W[k] === undefined ? 'MISSING ' + k : W[k].replace(/\{(\w+)\}/g, (m, n) => (v && n in v ? v[n] : 'MISSING')));

/* the cases: [name, sealing options (fixture names), services (by certificate file), give the plan?] */
const CASES = [
  ['covered', ['ocsp-tsa-good', 'crl-root-good'], [svc('root.der')]],
  ['no stored data', null, [svc('root.der')]],
  ['partly covered', ['ocsp-tsa-good'], [svc('root.der')]],
  ['revoked (swapped in after sealing)', ['ocsp-tsa-good', 'crl-root-good'], [svc('root.der')], ['ocsp-tsa-revoked', 'crl-root-good']],
  ['listed only later', ['ocsp-tsa-good', 'crl-root-good'], [svc('root.der', { start: '2030-01-01T00:00:00Z' })]],
  ['no trusted list', ['ocsp-tsa-good', 'crl-root-good'], []],
  ['sealed locally', 'local', [svc('root.der')]],
];
const MIME = { '.mjs': 'text/javascript', '.js': 'text/javascript', '.json': 'application/json', '.der': 'application/octet-stream', '.html': 'text/html' };

async function filesFor() {
  const out = [];
  for (const [name, rev, services, swap] of CASES) {
    let f = rev === 'local' ? await R.sealFile(RECORD)
      : await R.sealFile(RECORD, { reply: rv('token.tsr'), nonce: null, roots: [rv('root.der')], revocation: rev && rev.map(n => ({ kind: n.startsWith('ocsp') ? 'ocsp' : 'crl', der: rv(n + '.der') })) });
    if (swap) { f = JSON.parse(JSON.stringify(f)); f.stamp.revocation = swap.map(n => ({ kind: n.startsWith('ocsp') ? 'ocsp' : 'crl', data: R.toBase64(rv(n + '.der')) })); f.statement = R.statementFor(f.record, f.stamp); }
    out.push({ name, text: JSON.stringify(f), services });
  }
  out.push({ name: 'junk', text: '{"not":"a seal"}', services: [svc('root.der')] });
  /* task 11: the record number typed from the stamp, right and wrong, through checkFile with the caller's root */
  const first = JSON.parse(out[0].text);
  out.push({ name: 'typed number right', text: out[0].text, services: out[0].services, roots: true, expectId: first.id.toLowerCase() });
  out.push({ name: 'typed number wrong', text: out[0].text, services: out[0].services, roots: true, expectId: first.id.replace(/-0001-/, '-0002-') });
  /* 19 November 2026: a data seal with each value status, and a format 1 data record made before statuses were sealed */
  const values = [{ value: 'M04,3', status: 'questioned', reason: 'Checked twice; the fly is small.', entry: 'a'.repeat(64) },
    { value: 'M07,2', status: 'excluded', reason: 'Wing damaged in handling', entry: 'c'.repeat(64) }, { value: 'M01,1', status: 'corrected', reason: 'Typed 23.1 for 2.31', entry: 'b'.repeat(64) },
    { value: 'M09,4', status: 'missing', reason: 'Died', entry: null }];
  const data = await R.sealFile(await R.dataRecord({ program: { version: RECORD.program.version }, installation: RECORD.installation, date: '2026-11-19', serial: 2,
    data: await R.dataFingerprint({ rows: [[1, 2.31]] }), plan: first, values }));
  out.push({ name: 'data seal with value statuses', text: JSON.stringify(data), services: out[0].services });
  out.push({ name: 'format 1 data record', text: readFileSync(root + 'test/fixtures/format1-data.json', 'utf8'), services: out[0].services });
  return out;
}

async function inNode(c) {
  const opts = { services: withCerts(c.services) };
  if (c.roots) opts.roots = [rv('root.der')];
  if (c.expectId !== undefined) opts.expectId = c.expectId;
  const { qualified: q, report } = await D.checkFile(c.text, opts, trWords(WORDS));
  const lines = await D.checkLines(c.text, opts, trWords(WORDS));   /* V1 to V7: the check lines */
  return JSON.stringify({ q, report, lines });
}

test('Chromium gives the same verdicts and reports as Node on the stored fixtures', async t => {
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
    const cases = await filesFor();
    for (const c of cases) {
      const got = await page.evaluate(async c => {
        const D = await import('/verdict.mjs');
        await Promise.all(['/seal.mjs', '/revocation.mjs', '/qualified.mjs', '/trustlist.mjs'].map(m => import(m)));
        const der = async n => new Uint8Array(await (await fetch('/test/fixtures/revocation/' + n)).arrayBuffer());
        const services = [];
        for (const { certName, ...s } of c.services) services.push({ ...s, certs: [await der(certName)] });
        const W = await (await fetch('/words.json')).json();
        const tr = (k, v) => (W[k] === undefined ? 'MISSING ' + k : W[k].replace(/\{(\w+)\}/g, (m, n) => (v && n in v ? v[n] : 'MISSING')));
        const opts = { services };
        if (c.roots) opts.roots = [await der('root.der')];
        if (c.expectId !== undefined) opts.expectId = c.expectId;
        const { qualified: q, report } = await D.checkFile(c.text, opts, tr);
        const lines = await D.checkLines(c.text, opts, tr);
        return JSON.stringify({ q, report, lines });
      }, c);
      assert.equal(got, await inNode(c), c.name);
      assert.ok(!got.includes('MISSING'), c.name);
      t.diagnostic(c.name + ": " + JSON.parse(got).q.verdict);
    }
    const verdicts = new Set();
    for (const c of cases) verdicts.add(JSON.parse(await inNode(c)).q.verdict);
    assert.deepEqual([...verdicts].sort(), ['incomplete', 'not-qualified', 'qualified']);   /* all three verdicts compared */
    const typed = await Promise.all(cases.filter(c => c.expectId !== undefined).map(async c => JSON.parse(await inNode(c)).report.answers.unchanged));
    assert.deepEqual(typed, ['yes', 'fails']);
  } finally { if (browser) await browser.close(); server.close(); }
});
