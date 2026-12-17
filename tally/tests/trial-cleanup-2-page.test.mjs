// Job trial-cleanup-2 (2 Dec 2026; Daniel: raw/2026-12-02-daniel-sure-not-done-before-trial-data-labelled-what-can-start-now-split-jobs-session_01UZiJVAZ31SkDs1S9pcysqa.txt):
// a trial user sees no silkworm in Help or on the start page and one way to practice data (Help > Trial data); the link
// #example=silkworm-diets still opens the diets project; the Edit figure button is hidden when printing.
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
const opts = { skip: !chromium && 'playwright not installed', timeout: 120000 };

async function open(hash = '') {
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: 1366, height: 768 } })).newPage();
  const errors = []; p.on('pageerror', e => errors.push(String(e)));
  await (await dashFirst(p)).goto(PAGE + hash);
  await p.waitForFunction(() => window.TallyProjects && window.TallyTrialData && window.TallyApp);
  return { b, p, errors };
}

test('Help shows Trial data and no silkworm or field-example rows', opts, async () => {
  const { b, p, errors } = await open();
  try {
    await p.locator('.helpb').first().click();
    const rows = await p.locator('.popmenu [role=menuitem]').allTextContents();
    assert.ok(rows.includes('Trial data'), rows.join(' | '));
    assert.equal(rows.filter(t => /silkworm|sex by day/i.test(t)).length, 0);
    assert.equal(rows.filter(t => /^(Mice|Fruit flies|People|Sport)[a-z ]*:/i.test(t)).length, 0);
    if (SHOTS) await p.screenshot({ path: path.join(SHOTS, 'help-menu-1366x768.png') });
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('the start page has no silkworm card', opts, async () => {
  const { b, p, errors } = await open();
  try {
    await p.evaluate(() => window.TallyApp.show('start'));
    const cards = await p.locator('#start .startcard').allTextContents();
    assert.ok(cards.length >= 2, 'the other cards stay');
    assert.equal(cards.filter(t => /silkworm/i.test(t)).length, 0);
    assert.equal(await p.evaluate(() => /silkworm/i.test(document.getElementById('start').innerText)), false);
    if (SHOTS) await p.screenshot({ path: path.join(SHOTS, 'start-page-1366x768.png') });
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('the link #example=silkworm-diets still opens the diets project', opts, async () => {
  const { b, p } = await open('#example=silkworm-diets&page=report');
  try {
    await p.waitForFunction(() => window.TallyProjects.load().projects.some(x => x.example === 'silkdiets'), null, { timeout: 30000 });
  } finally { await b.close(); }
});

test('printing hides the Edit figure button', opts, async () => {
  const { b, p } = await open();
  try {
    await p.evaluate(() => { const x = document.createElement('button'); x.className = 'lnk figedit'; x.id = 'fe'; x.textContent = 'Edit figure'; document.body.append(x); });
    await p.emulateMedia({ media: 'print' });
    assert.equal(await p.locator('#fe').isHidden(), true);
    await p.emulateMedia({ media: 'screen' });
    assert.equal(await p.locator('#fe').isHidden(), false);
  } finally { await b.close(); }
});
