// Job edit-link (2 Dec 2026): on the Result of a two-group test, the figure has its x title and an "Edit figure" link that opens
// the Figures page; the old "not in this trial version" note is gone. Built page (Tally.html) in Chromium, set up as fam-4-page.test.mjs.
// SHOTS=<folder> saves 1366 x 768 pictures. Run from tally/: node build.mjs && node --test tests/edit-link-page.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
// The guided panel opens by default here (TALLY_GUIDE_DEFAULT, quick.js): since 8 Dec 2026 it opens from "Check which test to use".
import { dashFirst } from './start-dashboard.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const PAGE = pathToFileURL(path.join(here, '..', 'Tally.html')).href, SHOTS = process.env.SHOTS || '';
let chromium = null;
try { chromium = createRequire(import.meta.url)('playwright').chromium; } catch { /* no browser here */ }
const CSV = 'Mouse,Diet,Weight (g)\n' + [['Control', [21.2, 22.4, 20.8, 23.1, 22.0, 21.7]], ['High fat', [27.5, 29.1, 26.8, 30.2, 28.4, 27.9]]]
  .flatMap(([g, v]) => v.map((x, i) => `${g[0]}${i + 1},${g},${x}`)).join('\n') + '\n';

test('Result: the Edit figure link opens the Figures page, the figure has its x title', { skip: !chromium && 'playwright not installed', timeout: 120000 }, async () => {
  const b = await chromium.launch();
  try {
    const ctx = await b.newContext({ viewport: { width: 1366, height: 768 } }), p = await ctx.newPage(), errors = [];
    p.on('pageerror', e => errors.push(String(e))); p.on('dialog', d => d.accept());
    await p.addInitScript(() => { window.TALLY_GUIDE_DEFAULT = true; }); await (await dashFirst(p)).goto(PAGE);
    await p.setInputFiles('#fileIn', { name: 'diet.csv', mimeType: 'text/csv', buffer: Buffer.from(CSV) });
    await p.waitForFunction(() => !document.getElementById('msg').hidden, null, { timeout: 20000 });
    await p.evaluate(() => document.querySelector('#rpanel [data-act="confirm"]')?.click());
    await p.evaluate(() => { const t = TallyApp.table(); t.meta.labels = { cols: [{ role: 'id' }, { role: 'given' }, { role: 'measure' }], sheet: { layout: 'long', differs: 'given', together: false } };
      t.meta.cols[2].unit = 'g'; TallyApp.changed();
      const an = TallyProjects.project().plan.answers; an.groups = ['Control', 'High fat']; an.measure = '';
      an.flow = { rows: [['Test', 'welch']], choice: { id: 'welch', name: TrialChoice.TEST_NAMES.welch, factors: 'one', k: 2 } };
      TallyProjects.save(); TallyApp.show('plan'); });
    await p.evaluate(() => TallyApp.show('result'));
    await p.click('#result .trow');
    await p.click('#result .btn.primary');
    await p.waitForFunction(() => document.querySelector('#result .rcols') || (document.querySelector('#result [role=alert]') || {}).textContent, null, { timeout: 60000 });
    await p.evaluate(() => { const m = document.getElementById('msg'); if (m) m.hidden = true; });
    assert.ok(await p.locator('#result .rfig svg').count(), 'the figure is drawn');
    assert.doesNotMatch(await p.locator('#result').innerText(), /not in this trial version/);
    assert.match(await p.locator('#result .rfig svg').first().innerHTML(), />Diet</, 'the x title is in the figure');
    assert.equal(await p.locator('#result .rfig .figedit').textContent(), 'Edit figure');
    if (SHOTS) await p.screenshot({ path: path.join(SHOTS, 'edit-link-result.png') });
    await p.click('#result .rfig .figedit');
    await p.locator('#figures').waitFor({ state: 'visible', timeout: 10000 });
    await p.locator('#figures svg').first().waitFor({ timeout: 20000 });
    if (SHOTS) await p.screenshot({ path: path.join(SHOTS, 'edit-link-figures.png') });
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});
