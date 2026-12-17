// The stamp reminder in the built page (Tally.html), in Chromium (job stamp-save, 2 Dec 2026; Daniel: the stamp is never
// enforced, "they can be reminded"): a finished plan that is not sealed gets one plain reminder when its data are analysed,
// with "Stamp my design" and "Carry on without it". Carrying on leaves the plan unsealed and the result open, with no
// warning on it; the reminder does not come back for that project in the session. Stamping seals the plan.
// Run from tally/ after a build: node build.mjs && node --test tests/stamp-remind-page.test.mjs
// Picture: SHOT=<file.png> (1366 x 768).
// MIT License, Copyright (c) 2026 Daniel Brady.
// The field question is shown here (TALLY_FIELD_QUESTION, qflow.js): since 8 Dec 2026 Tally no longer asks it on screen.
import { dashFirst } from './start-dashboard.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { play } from './question-flow-walk.mjs';
import { pickField } from './field-pick.mjs';
import { seedSilk } from './silk-seed.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const PAGE = pathToFileURL(path.join(here, '..', 'Tally.html')).href;
const SILK = {
  o_line: { tap: '#main [data-opt=l2]' }, o_measures: { fill: { '[data-typed]': 'Silk productivity' } },
  o_form: { tap: '#main [data-opt=diet]' }, o_given: { fill: { '#t-in': 'Blend' } },
  o_usual: { tap: '#main [data-opt=u1]', fill2: { '[data-typein]': 'Leaf' } },
  o_amounts: { tap: '#main [data-opt=others]', fill2: { '[data-typein=others]': 'Pellet' } },
  o_when: { tap: '#main [data-opt=end]' }, q_allow: { tap: '#main [data-opt=none]' },
  o_per_holder: { fill: { '#n-in': 1 } }, s_holders: { fill: { '#n-in': 18 } },
  o_reach: { tap: '#main [data-opt=each]' }, o_about: { fill: { '[data-f=n]': 18 } }, r_smallest: { fill: { '#n-in': 2 } },
};
let chromium = null;
try { chromium = createRequire(import.meta.url)('playwright').chromium; } catch { /* no browser here */ }
const SHOT = process.env.SHOT || '';

async function toResult(b, viewport) {
  const p = await (await b.newContext({ viewport })).newPage();
  const errors = [];
  p.on('pageerror', e => errors.push(String(e)));
  await seedSilk(p); await p.addInitScript(() => { window.TALLY_FIELD_QUESTION = true; window.TALLY_LABELS_MORE = true; }); await (await dashFirst(p)).goto(PAGE);
  const click = sel => p.locator(sel).first().click({ timeout: 10000 });
  await click('[data-project="p-silk"]');
  await click('#home .projpage a.c-experiment'); await click('#rail .nv:has-text("Plan")');
  await pickField(p, 'silkworms'); await click('#qf-pack .btn.primary');
  await play(p, SILK);
  await p.locator('#plan .sec[data-row="groups"] .ln').waitFor();
  await click('#plan .sec[data-row="size"] .pen'); await p.locator('#plan .sz[data-key="sd"]').fill('1.5'); await p.locator('#plan .sz[data-key="loss"]').fill('0'); await p.locator('#plan .sz[data-key="loss"]').blur();   /* L8: three diets size on the several-groups page (plan-routing.js) */
  await p.locator('#plan [data-act="route-use"]:visible').waitFor({ timeout: 30000 });
  await click('#plan .szp .btn');
  await click('#rail .nv:has-text("Result")');
  return { p, click, errors };
}

test('an unsealed plan: one reminder at the analysis; carry on leaves it unsealed and the result open', { skip: !chromium && 'playwright not installed', timeout: 180000 }, async () => {
  const b = await chromium.launch();
  try {
    const { p, click, errors } = await toResult(b, { width: 1366, height: 768 });
    await p.locator('#result .stampnote').waitFor({ timeout: 10000 });
    const words = (await p.locator('#result .stampnote').innerText()).replace(/\s+/g, ' ');
        assert.match(words, /planned before you ran it/);
    assert.equal(await p.locator('#result .stampnote [data-act=stamp]').innerText(), 'Stamp my design');
    assert.equal(await p.locator('#result .stampnote [data-act=carry]').innerText(), 'Carry on without it');
    assert.equal(await p.locator('#result .stampnote .qerr, #result .stampnote [role=alert]').count(), 0, 'no warning style');
    if (SHOT) await p.screenshot({ path: SHOT });
    await click('#result .stampnote [data-act=carry]');
    await p.locator('#result .stampnote').waitFor({ state: 'detached' });
    assert.equal(await p.evaluate(() => !!TallyProjects.project('p-silk').plan.sealed), false, 'carrying on seals nothing');
    /* the analysis goes on: a test can be picked and run, and no word about the missing stamp shows on the page */
    await click('#result .acard'); await click('#result .nextrow .btn');
    await p.locator('#result .rcols').waitFor({ timeout: 30000 });
    assert.doesNotMatch(await p.locator('#result').innerText(), /not stamped|unstamped|without a stamp|not sealed/i);
    /* away and back: not asked again in this session */
    await click('#rail .nv:has-text("Plan")'); await click('#rail .nv:has-text("Result")');
    await p.waitForTimeout(500);
    assert.equal(await p.locator('#result .stampnote').count(), 0, 'asked once');
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('an unsealed plan: "Stamp my design" seals it and the analysis page stays', { skip: !chromium && 'playwright not installed', timeout: 180000 }, async () => {
  const b = await chromium.launch();
  try {
    const { p, click, errors } = await toResult(b, { width: 1366, height: 768 });
    await p.locator('#result .stampnote').waitFor({ timeout: 10000 });
    await click('#result .stampnote [data-act=stamp]');
    await p.locator('dialog.sealdlg').waitFor();
    await click('.sealdlg .btn');
    await p.waitForFunction(() => !!TallyProjects.project('p-silk').plan.sealed, null, { timeout: 10000 });
    assert.equal(await p.locator('dialog').count(), 0);
    assert.ok(await p.locator('#result .pg').count() > 0, 'still on the analysis page');
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});
