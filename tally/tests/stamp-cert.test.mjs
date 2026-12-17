// The printable certificate of a trusted time (job stamp-cert, 2 Dec 2026), in the built page: the sealed plan page offers
// "Print certificate" for a stamped plan; it prints one page with the fingerprint, time, service and how to check, and
// makes no network call. The stored time's own check is tested in stamp-trial.test.mjs; here it is stood in for.
// Run from tally/: node build.mjs && node --test tests/stamp-cert.test.mjs. MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { chromium, SHEETS, openResult } from './browse-helpers.mjs';

const SHOT = process.env.CERT_SHOT || '';
const FP = '0123456789abcdef'.repeat(4);

test('Print certificate on a stamped sealed plan prints the certificate; an unstamped plan has no button', { skip: !chromium && 'playwright not installed', timeout: 240000 }, async () => {
  const b = await chromium.launch();
  try {
    const p = await openResult(b, SHEETS.plants, { id: 'welch' });
    const net = []; p.on('request', r => { if (!/^(file|data|blob|about):/.test(r.url())) net.push(r.url()); });
    const out = await p.evaluate(async fp => {
      const host = document.createElement('div'); host.id = 'certhost'; document.body.append(host);
      const T = window.TallyTrustedTime;
      T.checkStored = async () => ({ ok: true, time: '2026-12-01T09:31:07.000Z', service: 'Sectigo' });
      const at = '2026-12-01T09:30:00.000Z';
      const mk = stamp => ({ project: { id: 'c1', name: 'Silk', title: 'Diets and silk productivity', plan: { sealed: { record: { kind: 'tally-plan', plan: { Test: 'Welch' }, sealedAt: at, dataEntered: 0 }, sha256: fp, at, ...(stamp ? { stamp: { file: { stamp: {} }, service: 'sectigo' } } : {}) } } }, A: { saveFile() {} }, save() {} });
      TallyPlanSeal.sealedPage(host, mk(false));
      const without = [...host.querySelectorAll('button')].map(x => x.textContent);
      TallyPlanSeal.sealedPage(host, mk(true));
      return { without, withBtn: [...host.querySelectorAll('button')].map(x => x.textContent) };
    }, FP);
    assert.ok(!out.without.includes('Print certificate'));
    assert.ok(out.withBtn.includes('Print certificate'));
    await p.evaluate(() => { window.__printed = 0; window.print = () => { window.__printed++; }; });
    await p.click('#certhost button:has-text("Print certificate")');
    await p.waitForFunction(() => window.__printed === 1);
    assert.equal(await p.locator('#stamp-cert').count(), 1);
    await p.emulateMedia({ media: 'print' });
    const pdf = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'sc-')), 'c.pdf');
    await p.pdf({ path: pdf, format: 'A4' });
    const txt = execFileSync('pdftotext', ['-layout', pdf, '-']).toString();
    assert.equal(execFileSync('pdfinfo', [pdf]).toString().match(/Pages:\s+(\d+)/)[1], '1', 'one page');
    for (const w of ['Certificate of trusted time', 'Diets and silk productivity', FP.slice(0, 8) + ' ' + FP.slice(8, 16), '2026-12-01 09:31:07 UTC', 'Sectigo', 'Check this stamp']) assert.ok(txt.includes(w), 'printed: ' + w);
    assert.ok(!/Print certificate|Fingerprint\s+[0-9A-F]{4} /.test(txt), 'only the certificate is printed, not the page');
    if (SHOT) { fs.copyFileSync(pdf, SHOT.replace(/\.png$/, '.pdf')); execFileSync('pdftoppm', ['-png', '-singlefile', '-scale-to-y', '768', pdf, SHOT.replace(/\.png$/, '')]); }
    assert.deepEqual(net, [], 'no network call');
    assert.deepEqual(p.errors, []);
  } finally { await b.close(); }
});
