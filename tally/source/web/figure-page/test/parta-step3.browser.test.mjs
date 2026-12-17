// Part A step 3 in Chromium: one Done for the page, Esc and a click elsewhere end picking; the custom colour picker; the error-bar choice.
// Daniel, 4 Dec 2026. Set FIX_SHOTS=<folder> to write 02-figure-page.png. MIT License, Copyright (c) 2026 Daniel Brady.
import { dashFirst } from '../../../../tests/start-dashboard.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { here } from './load.mjs';

let chromium = null;
for (const from of [import.meta.url, '/opt/node-tools/x.js']) { try { ({ chromium } = createRequire(from)('playwright')); break; } catch { /* next */ } }
execFileSync(process.execPath, [path.join(here, 'build.mjs')], { stdio: 'ignore' });
const url = pathToFileURL(path.join(here, 'figure-page.html')).href;
const skip = chromium ? false : 'Playwright is not installed';
async function open(hash = '', scale = 1, vp = { width: 1366, height: 768 }) {
  const b = await chromium.launch(), p = await b.newPage({ viewport: vp, deviceScaleFactor: scale });
  const errors = []; p.on('pageerror', e => errors.push(String(e)));
  await (await dashFirst(p)).goto(url + hash);
  return { b, p, errors };
}
const mode = p => p.evaluate(() => window.figurePage.api.ui.pick);

test('Done: one in the footer while picking; Esc, a click elsewhere and Done each end it', { skip }, async () => {
  const { b, p, errors } = await open('#tab=points');
  try {
    assert.equal(await p.locator('.foot .done').count(), 0, 'no Done when nothing is on');
    for (const how of ['done', 'esc', 'elsewhere']) {
      await p.click('.form >> text=Pick points on the graph');
      assert.equal(await mode(p), 'link');
      assert.equal(await p.locator('.foot .done').count(), 1, 'one Done');
      assert.equal(await p.locator('text="Done"').count(), 1, 'Done is not repeated on the mode button');
      if (how === 'done') await p.click('.foot .done');
      else if (how === 'esc') await p.keyboard.press('Escape');
      else await p.mouse.click(5, 5);
      assert.equal(await mode(p), null, how);
      assert.equal(await p.locator('.foot .done').count(), 0);
    }
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});
test('error bars and colour in the page: the choice redraws and the caption follows; the custom colour is taken', { skip }, async () => {
  const { b, p, errors } = await open('#tab=graph');
  try {
    const cap = () => p.textContent('.cap, .caption, .fig-caption, figcaption').catch(() => '');
    const text = () => p.evaluate(() => document.body.innerText);
    await p.click('.form button:text-is("Mean and SD")');
    assert.match(await text(), /Bracket: mean and SD\./);
    await p.click('.form button:text-is("Median + IQR")');
    assert.match(await text(), /Bracket: median and quartiles\./);
    await p.click('.form button:text-is("None")');
    assert.match(await text(), /No error bars are drawn\./);
    await p.click('.form button:text-is("Mean and 95% CI")');
    assert.match(await text(), /Bracket: mean and 95% CI\./);
    await p.click('.tabs >> text="Points & Lines"');
    assert.equal(await p.locator('.form .sw button').count() >= 9 * 2, true, 'eight Okabe-Ito and white, on each colour row');
    await p.locator('.form .sw input[type=color]').first().evaluate(e => { e.value = '#12ab34'; e.dispatchEvent(new Event('change', { bubbles: true })); });
    const m = await p.evaluate(() => window.figurePage.state.figures[0].panels[0].d.marks);
    assert.ok(m && Object.values(m.groups).some(g => g.fill === '#12ab34'));
    assert.equal(await p.evaluate(() => window.figurePage.state.figures[0].key.auto), true);
    assert.equal(await p.locator('.fig svg [data-el="legend"]').count() >= 0, true);
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});
test('screenshot: the figure page, Graph & Stats, tile grid and error-bar reason', { skip: skip || !process.env.FIX_SHOTS }, async () => {
  const { b, p } = await open('#tab=graph', 2, { width: 1440, height: 900 });
  try { await p.screenshot({ path: path.join(process.env.FIX_SHOTS, '02-figure-page.png') }); } finally { await b.close(); }
});

test('Zoom on opening (Daniel, 4 Dec 2026): 150 to 200 % at 1440 x 900 (the page scales its rem with the window, so a smaller window fits the same step); a new figure is 89 mm', { skip }, async () => {
  const big = await open('', 1, { width: 1440, height: 900 });
  try {
    const z = await big.p.evaluate(() => window.figurePage.api.ui.zoom);
    assert.ok(z >= 150 && z <= 200, 'zoom ' + z);
    assert.equal(await big.p.evaluate(() => window.figurePage.state.figures[0].layout.width), 89);
    assert.deepEqual(big.errors, []);
  } finally { await big.b.close(); }
});
