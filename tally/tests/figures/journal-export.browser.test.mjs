// The figure page's Download menu offers TIFF and EPS, and the files the browser's canvas makes are the figure's size in mm.
// Needs Playwright and Chromium; skipped without them. Run from tally/:  node --test tests/figures/journal-export.browser.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { here } from '../../source/web/figure-page/test/load.mjs';

let chromium = null;
for (const from of [import.meta.url, '/opt/node-tools/x.js']) { try { ({ chromium } = createRequire(from)('playwright')); break; } catch { /* next */ } }
const skip = chromium ? false : 'Playwright is not installed';
if (chromium) execFileSync(process.execPath, [path.join(here, 'build.mjs')], { stdio: 'ignore' });
const url = pathToFileURL(path.join(here, 'figure-page.html')).href;

test('Download menu: PNG, SVG, PDF, EPS, TIFF, Word; the TIFF and EPS are the size of the figure on the page', { skip, timeout: 120000 }, async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1366, height: 768 }, acceptDownloads: true }), errors = [];
  p.on('pageerror', e => errors.push(String(e))); p.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  try {
    await p.goto(url);
    await p.click('.tbar .dl');
    assert.deepEqual(await p.$$eval('.dlmenu [role=menuitem]', els => els.map(e => e.textContent.trim())), ['PNG, 300 dpi', 'PNG, 600 dpi', 'SVG', 'PDF', 'EPS', 'TIFF, 600 dpi', 'Word']);
    if (process.env.JOURNAL_SHOT) await p.screenshot({ path: process.env.JOURNAL_SHOT });
    const get = async item => { if (!(await p.$('.dlmenu'))) await p.click('.tbar .dl'); const [d] = await Promise.all([p.waitForEvent('download', { timeout: 60000 }), p.click(`.dlmenu >> text="${item}"`)]); return { name: d.suggestedFilename(), bytes: fs.readFileSync(await d.path()) }; };
    const svg = (await get('SVG')).bytes.toString('utf8'), mm = /^<svg [^>]*?width="([\d.]+)mm" height="([\d.]+)mm"/.exec(svg);
    const t = await get('TIFF, 600 dpi'), e = await get('EPS');
    assert.match(t.name, /^Figure-1\.tiff$/); assert.match(e.name, /^Figure-1\.eps$/);
    assert.equal(t.bytes.subarray(0, 4).toString('latin1'), 'II*\0');
    const at = t.bytes.readUInt32LE(4), n = t.bytes.readUInt16LE(at), tag = {};
    for (let i = 0; i < n; i++) { const o = at + 2 + 12 * i; tag[t.bytes.readUInt16LE(o)] = t.bytes.readUInt16LE(o + 2) === 3 ? t.bytes.readUInt16LE(o + 8) : t.bytes.readUInt32LE(o + 8); }
    assert.equal(tag[256], Math.round(+mm[1] / 25.4 * 600)); assert.equal(tag[257], Math.round(+mm[2] / 25.4 * 600));
    const eps = e.bytes.toString('latin1'), hi = /%%HiResBoundingBox: 0 0 ([\d.]+) ([\d.]+)/.exec(eps);
    assert.ok(Math.abs(+hi[1] / (72 / 25.4) - +mm[1]) < 0.1 && Math.abs(+hi[2] / (72 / 25.4) - +mm[2]) < 0.1);
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});
