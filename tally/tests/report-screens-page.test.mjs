// The Report and Supplementary information pages in the built page (Tally.html), in Chromium: the silkworm diets
// study opened from Home, its Report and SI tabs, the A4 pages, Copy and the Word file. Numbers must equal
// tally/docs/mockups/shared-example-silkworm-2026-11-22/EXAMPLE.md. Run from tally/: npm run test:screens (builds first).
// MIT License, Copyright (c) 2026 Daniel Brady.
import { dashFirst } from './start-dashboard.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { seedSilk } from './silk-seed.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const PAGE = pathToFileURL(path.join(here, '..', 'Tally.html')).href;
let chromium = null;
try { chromium = createRequire(import.meta.url)('playwright').chromium; } catch { /* no browser here */ }

test('report pages: Report, SI, A4, Copy and Word for the silkworm diets study', { skip: !chromium && 'playwright not installed', timeout: 180000 }, async () => {
  const b = await chromium.launch();
  try {
    const ctx = await b.newContext({ viewport: { width: 1366, height: 768 }, acceptDownloads: true, permissions: ['clipboard-read', 'clipboard-write'] });
    const p = await ctx.newPage();
    const errors = [];
    p.on('pageerror', e => errors.push(e.message));
    await seedSilk(p); await (await dashFirst(p)).goto(PAGE);
    // from Home: the trial project, then Report in the left list
    await p.click('text=Silkworm diets');
    // the project opens its page first (Daniel's Q224): open its experiment from there, then the rail shows
    await p.click('text=Diets and silk productivity');
    await p.click('#rail button:has-text("Report")');
    await p.waitForSelector('#report .rp-report .svgbox svg', { timeout: 60000 });
    const rep = await p.textContent('#report');
    for (const s of ['12.396 (10.972 to 13.820)', '15.407 (14.448 to 16.367)', '15.396 (13.927 to 16.866)', '1.760 (1.668 to 1.853)', '0.0047', '0.9875', '0.0073', '0.8946', '0.6795',
      'Silk productivity was higher on Blend and on Pellet than on Leaf']) assert.ok(rep.includes(s), 'report misses ' + s);
    // Copy: the report as plain text
    await p.click('#report button:has-text("Copy")');
    await p.waitForTimeout(300);
    const copied = await p.evaluate(() => navigator.clipboard.readText());
    assert.ok(copied.startsWith('Silkworm diets\n'), copied.slice(0, 80));
    assert.ok(copied.includes('Leaf\t6\t12.396 (10.972 to 13.820)\t1.760 (1.668 to 1.853)'), 'copied table');
    // the SI tab
    await p.click('#report [role=tab]:has-text("Supplementary information")');
    await p.waitForSelector('#report .sicols2 .ts1', { timeout: 60000 });
    const si = await p.textContent('#report');
    for (const s of ['How the test was chosen', 'Table S1.', 'W01', '11.214', 'Figure S1.']) assert.ok(si.includes(s), 'SI misses ' + s);
    // Export: the A4 pages, SI on 3 pages, the report on 1
    await p.click('#report button:has-text("Export")');
    await p.waitForSelector('#report .a4page.on', { timeout: 60000 });
    assert.match(await p.textContent('#report .rp-count'), /Page 1 of 3/);
    await p.click('#report [role=tab]:has-text("Report")');
    await p.waitForSelector('#report .a4page .svgbox svg', { state: 'attached', timeout: 60000 });
    /* two pages since 5 Dec 2026 (job report-figures), Daniel: "I don't see effect sizes in the comparisons ... effect sizes always go in when they're
       there": Table 2 now gives each pair's difference and Hedges' g, so the figure starts page 2 (was one page) */
    assert.match(await p.textContent('#report .rp-count'), /Page 1 of 2/);
    // Word: a .docx (a ZIP) with the report's name
    const [dl] = await Promise.all([p.waitForEvent('download', { timeout: 60000 }), p.click('#report button:has-text("Word (.docx)")')]);
    assert.equal(dl.suggestedFilename(), 'Silkworm diets - Report.docx');
    const fs = await import('node:fs'), file = await dl.path(), head = fs.readFileSync(file).subarray(0, 2).toString();
    assert.equal(head, 'PK');
    // Close: back to the screen
    await p.click('#report button:has-text("Close")');
    await p.waitForSelector('#report .rp-report', { timeout: 60000 });
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});
