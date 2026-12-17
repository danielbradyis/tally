// Text size on the Result page (job results-r-1, 29 Nov 2026; findings A1 and A2 of
// docs/jobs/engine-review-2026-11-29/verify-out-result-pages-r/REPORT.md). The root font size scaled with the window only,
// min(100vw / 85.4, 100vh / 48): 4.6 px at 390 px wide, and browser zoom could not enlarge it (zoom shrinks the CSS
// viewport by as much as it enlarges each pixel). Now: body text is never below 14 px, the layout at 1366 x 900 keeps its
// size, and zoom always enlarges the text. Browser zoom z is emulated as Chromium makes it: the CSS viewport divided by z,
// each CSS pixel drawn as z device pixels. "Run again" is a target of at least 24 x 24 px (WCAG 2.2, 2.5.8). The text size
// buttons (A- and A+, project.js: 0.9, 1, 1.1, 1.2) scale the floored root, so each size differs at every window size (round 2).
// Run from tally/: node build.mjs && node --test tests/text-size-page.test.mjs. MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { seedSilk } from './silk-seed.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const PAGE = pathToFileURL(path.join(here, '..', 'Tally.html')).href;
const { chromium } = createRequire(import.meta.url)('playwright');

/* the Result page of the silkworm example at a window of w x h device pixels and zoom z: the body text in device pixels and the Run again box */
async function measure(b, w, h, z = 1, sizes = []) {
  const p = await b.newPage({ viewport: { width: Math.round(w / z), height: Math.round(h / z) }, deviceScaleFactor: z });
  try {
    await seedSilk(p); await p.goto(PAGE);
    await p.evaluate(() => window.TallyShell.openProject('p-silk', 'data'));
    await p.evaluate(() => window.TallyApp.show('result'));
    await p.click('#result .trow'); await p.click('#result .btn.primary');
    await p.waitForFunction(() => !!document.querySelector('#result .rcols'), null, { timeout: 30000 });
    const roots = [];
    for (const t of sizes) roots.push(await p.evaluate(t2 => { document.documentElement.style.setProperty('--ts', String(t2)); return parseFloat(getComputedStyle(document.documentElement).fontSize); }, t));
    if (sizes.length) await p.evaluate(() => document.documentElement.style.setProperty('--ts', '1'));
    return await p.evaluate(z2 => { const a = [...document.querySelectorAll('#result .lnk')].find(x => x.textContent === 'Run again'), r = a.getBoundingClientRect();
      return { root: parseFloat(getComputedStyle(document.documentElement).fontSize), body: parseFloat(getComputedStyle(document.body).fontSize) * z2, text: parseFloat(getComputedStyle(document.querySelector('#result .rtext')).fontSize), again: [r.width, r.height] }; }, z).then(m => Object.assign(m, { roots }));
  } finally { await p.close(); }
}

test('body text is never below 14 px, the 1366 x 900 page keeps its size, browser zoom enlarges the text, and Run again is at least 24 x 24 px', async () => {
  const b = await chromium.launch();
  try {
    const phone = await measure(b, 390, 844), lap = await measure(b, 1366, 900);
    assert.ok(phone.body >= 14, 'body at 390 px: ' + phone.body);
    assert.ok(phone.text >= 14, 'result text at 390 px: ' + phone.text);
    assert.ok(Math.abs(lap.root - 16) < 0.05, 'root at 1366 x 900 stays 16 px: ' + lap.root);
    for (const m of [phone, lap]) assert.ok(m.again[0] >= 24 && m.again[1] >= 24, 'Run again ' + m.again.join(' x '));
    /* zoom: 200% at 1366 x 900, and 125% and 200% at 1920 x 1080 (where the window alone set the size before) */
    const lap2 = await measure(b, 1366, 900, 2);
    assert.ok(lap2.body > lap.body * 1.5, `200% zoom at 1366: ${lap.body} -> ${lap2.body}`);
    const big = await measure(b, 1920, 1080), big125 = await measure(b, 1920, 1080, 1.25), big2 = await measure(b, 1920, 1080, 2);
    assert.ok(big125.body > big.body + 0.5, `125% zoom at 1920: ${big.body} -> ${big125.body}`);
    assert.ok(big2.body > big125.body, `200% zoom at 1920: ${big125.body} -> ${big2.body}`);
  } finally { await b.close(); }
});

test('the four text sizes each give their own root size at 1024 x 768 and 1366 x 900, scaling the floored root', async () => {
  const b = await chromium.launch(), SIZES = [0.9, 1, 1.1, 1.2];
  try {
    for (const [w, h] of [[1024, 768], [1366, 900]]) {
      const m = await measure(b, w, h, 1, SIZES), base = m.roots[1];
      assert.equal(new Set(m.roots.map(r => r.toFixed(2))).size, 4, `${w} x ${h}: ${m.roots.join(', ')}`);
      SIZES.forEach((t, i) => assert.ok(Math.abs(m.roots[i] - base * t) < 0.05, `${w} x ${h}, size ${t}: ${m.roots[i]} against ${base * t}`));
    }
    const big = await measure(b, 1920, 1080), big2 = await measure(b, 1920, 1080, 2);
    assert.ok(big2.body > big.body, `200% zoom at 1920: ${big.body} -> ${big2.body}`);
  } finally { await b.close(); }
});
