// The figure menu walked start to finish in the real Tally.html (job figure-menu, 28 Nov 2026): every new function
// used once, a look saved and laid on a new figure, the figure downloaded. MIT License, Copyright (c) 2026 Daniel Brady.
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


test('Tally.html: the figure menu, start to finish', { skip: chromium ? false : 'Playwright is not installed', timeout: 240000 }, async () => {
  execFileSync(process.execPath, [path.join(tally, 'build.mjs')], { stdio: 'ignore', cwd: tally });
  const b = await chromium.launch();
  try {
    const p = await b.newPage({ viewport: { width: 1366, height: 768 }, acceptDownloads: true }), errors = [];
    p.on('pageerror', e => errors.push(String(e))); p.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    await (await dashFirst(p)).goto(pathToFileURL(path.join(tally, 'Tally.html')).href); await seedSilkLive(p);
    await p.locator('[data-project="p-silk"]').first().click(); await p.locator('#home .projpage a.c-experiment').first().click();
    await p.locator('#rail .nv:has-text("Figures")').click();
    await p.locator('#figures .fig svg.g').waitFor({ timeout: 10000 });
    const svg = () => p.evaluate(() => document.querySelector('#figures .fig svg.g').outerHTML);
    /* a point's place on screen, read from the drawing */
    const dot = async (item, nth) => { const c = p.locator(`#figures .fig [data-el="figure"][data-item="${item}"] [data-el="points"] > *`).nth(nth); const bb = await c.boundingBox(); return { x: bb.x + bb.width / 2, y: bb.y + bb.height / 2 }; };
    const enter = async (label, v) => { await p.fill(`#figures [aria-label="${label}"]`, v); await p.press(`#figures [aria-label="${label}"]`, 'Enter'); };
    // Data points: two groups picked, their own colour; overlap in a line
    let xy = await dot(0, 0); await p.mouse.click(xy.x, xy.y);
    xy = await dot(0, 7); await p.keyboard.down('Shift'); await p.mouse.click(xy.x, xy.y); await p.keyboard.up('Shift');
    assert.equal(await p.locator('#figures .r.apl .chip').count(), 2);
    await p.click('#figures [aria-label="Fill"] >> [aria-label="Black"]');
    await enter('Fill see-through (%)', '30');
    await p.click('#figures .form >> text=In a line');
    // hide one point, ring one, label one
    await p.click('#figures [aria-label="Hide points"]'); xy = await dot(0, 17); await p.mouse.click(xy.x, xy.y); await p.click('#figures [aria-label="Hide points"]');
    assert.match(await p.textContent('#figures .cap'), /1 point is hidden\. All statistics include it\./);
    await p.click('#figures [aria-label="Ring points"]'); xy = await dot(0, 2); await p.mouse.click(xy.x, xy.y); await p.click('#figures [aria-label="Ring points"]');
    await p.click('#figures [aria-label="Label a point"]'); xy = await dot(0, 3); await p.mouse.click(xy.x, xy.y);
    await enter('Label', 'Larva 4');
    // axes, key, reference line, a line between points
    await p.click('#figures .tabs >> text=Axes');
    await enter('Title size', '11'); await enter('Number size', '10');
    await p.click('#figures .tabs >> text=Page & Looks');   // the key is on Page & Looks (Daniel, 4 Dec 2026)
    await p.click('#figures [aria-label="Key"]');
    await p.click('#figures .tabs >> text=Lines');
    await p.check('#figures .ck >> text=Average line');
    await p.click('#figures .form >> text=Pick points on the graph'); xy = await dot(0, 0); await p.mouse.click(xy.x, xy.y); xy = await dot(0, 12); await p.mouse.click(xy.x, xy.y);
    const s = await svg();
    for (const el of ['legend', 'labels', 'reference-lines', 'point-lines']) assert.ok(s.includes(`data-el="${el}"`), el);
    // save the look; a new figure; the look laid on it
    await p.click('#figures .tbar .lk');
    await p.fill('#figures [aria-label="Look name"]', 'Walk');
    await p.click('#figures .lkmenu >> text=Save this look');
    await p.keyboard.press('Escape');
    await p.click('#figures .more'); await p.click('#figures .menu >> text=New figure');
    await p.click('#figures .tbar .lk'); await p.click('#figures .lkmenu >> text=Walk');
    const s2 = await svg();
    assert.ok(s2.includes('fill="#000000"') && s2.includes('data-el="legend"'), 'the new figure takes the look');
    assert.equal(s2.includes('data-el="labels"'), false, 'never the first figure’s labels');
    await p.click('#figures .tbar .dl');
    const [d] = await Promise.all([p.waitForEvent('download', { timeout: 60000 }), p.click('#figures .dlmenu >> text="SVG"')]);
    assert.equal(d.suggestedFilename(), 'Figure-2.svg');
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});
