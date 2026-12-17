// Trial data (job trial-data, 2 Dec 2026; Daniel: raw/2026-12-02-daniel-sure-not-done-before-trial-data-labelled-what-can-start-now-split-jobs-session_01UZiJVAZ31SkDs1S9pcysqa.txt):
// a fresh start has no projects; TallyTrialData.open() lists the four practice sets under "Trial data"; choosing one makes one project.
import { dashFirst } from './start-dashboard.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const PAGE = pathToFileURL(path.join(here, '..', 'Tally.html')).href;
let chromium = null;
try { chromium = createRequire(import.meta.url)('playwright').chromium; } catch { /* no browser here */ }
const SHOTS = process.env.SHOTS || '';

test('trial data: no projects on a fresh start; the list shows the four sets; choosing one makes one project', { skip: !chromium && 'playwright not installed', timeout: 120000 }, async () => {
  const b = await chromium.launch();
  try {
    const p = await (await b.newContext({ viewport: { width: 1366, height: 768 } })).newPage();
    const errors = []; p.on('pageerror', e => errors.push(String(e)));
    await (await dashFirst(p)).goto(PAGE);
    await p.waitForFunction(() => window.TallyProjects && window.TallyTrialData && window.TallyApp);
    assert.deepEqual(await p.evaluate(() => window.TallyProjects.load().projects.length), 0, 'a new user has no projects');
    assert.equal(await p.locator('[data-project]').count(), 0, 'none in the left panel');
    assert.equal(await p.evaluate(() => /Silkworm diets/.test(document.body.innerText)), false, 'no silkworm diets project shown');
    await p.evaluate(() => window.TallyTrialData.open());
    const dlg = p.locator('dialog[aria-label="Trial data"]');
    await dlg.waitFor();
    assert.equal(await dlg.locator('h2').textContent(), 'Trial data');
    const sets = dlg.locator('[data-trial-set]');
    assert.equal(await sets.count(), 4);
    assert.deepEqual(await sets.evaluateAll(a => a.map(x => x.getAttribute('data-trial-set'))), ['fieldmice', 'fieldflies', 'fieldpeople', 'fieldsport']);
    for (const t of await sets.allTextContents()) assert.ok(t.length > 20, 'a name and what it is good for: ' + t);
    assert.equal(await p.evaluate(() => window.TallyProjects.load().projects.length), 0, 'opening the list makes nothing');
    if (SHOTS) await p.screenshot({ path: path.join(SHOTS, 'trial-data-1366x768.png') });
    await sets.nth(2).click();
    await p.waitForFunction(() => window.TallyProjects.load().projects.length === 1);
    assert.deepEqual(await p.evaluate(() => window.TallyProjects.load().projects.map(x => x.example)), ['fieldpeople']);
    assert.equal(await dlg.count(), 0, 'the list closes');
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});
