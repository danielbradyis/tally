// The figure page inside Tally.html: Figures in the project list opens the silkworm figure. Builds Tally.html first.
// MIT License, Copyright (c) 2026 Daniel Brady.
import { dashFirst } from '../../../../tests/start-dashboard.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { here } from './load.mjs';
import { seedSilkLive } from '../../../../tests/silk-seed.mjs';

let chromium = null;
for (const from of [import.meta.url, '/opt/node-tools/x.js']) { try { ({ chromium } = createRequire(from)('playwright')); break; } catch { /* next */ } }
const tally = path.join(here, '..', '..', '..');

test('Tally.html: Figures opens the silkworm figure beside the project list', { skip: chromium ? false : 'Playwright is not installed', timeout: 180000 }, async () => {
  execFileSync(process.execPath, [path.join(tally, 'build.mjs')], { stdio: 'ignore', cwd: tally });
  const b = await chromium.launch();
  try {
    const p = await b.newPage({ viewport: { width: 1366, height: 768 }, acceptDownloads: true }), errors = [];
    p.on('pageerror', e => errors.push(String(e))); p.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    await (await dashFirst(p)).goto(pathToFileURL(path.join(tally, 'Tally.html')).href); await seedSilkLive(p);
    await p.locator('[data-project="p-silk"]').first().click(); await p.locator('#home .projpage a.c-experiment').first().click();
    await p.locator('#rail .nv:has-text("Figures")').click();
    await p.locator('#figures .fig svg.g').waitFor({ timeout: 10000 });
    assert.equal(await p.locator('#figures .fig [data-el="figure"]').count(), 2);
    assert.match(await p.textContent('#figures .cap b'), /^Figure 1\. Silk productivity \(A\) and cocoon weight \(B\)/);
    const rail = await p.locator('#rail').boundingBox(), card = await p.locator('#figures .card').boundingBox(), fig = await p.locator('#figures .fig').boundingBox();
    assert.ok(rail.x < fig.x && fig.x + fig.width < card.x, 'list, figure, right panel from left to right');
    await p.click('#figures .tabs >> text=Axes');
    assert.equal(await p.locator('#figures [aria-label="Axis start"]').count(), 1);
    await p.click('#figures .tbar .dl');
    const [d] = await Promise.all([p.waitForEvent('download', { timeout: 60000 }), p.click('#figures .dlmenu >> text="PDF"')]);
    assert.equal(d.suggestedFilename(), 'Figure-1.pdf', 'Download works inside Tally.html');
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});
