// Background and aims on the plan page, in the built page (Tally.html), Chromium (job plan-aims, 1 Dec 2026): typed, kept in the project,
// sealed with the plan, shown on the sealed plan page; markup typed in is shown as text.
// Run from tally/ after a build: node build.mjs && node --test tests/plan-aims-page.test.mjs
// A picture: SHOT=<file.png> (1366 x 768).
// MIT License, Copyright (c) 2026 Daniel Brady.
// The field question is shown here (TALLY_FIELD_QUESTION, qflow.js): since 8 Dec 2026 Tally no longer asks it on screen.
import { dashFirst } from './start-dashboard.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { pickField } from './field-pick.mjs';
import { play, flat } from './question-flow-walk.mjs';
import { seedSilkLive } from './silk-seed.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const PAGE = pathToFileURL(path.join(here, '..', 'Tally.html')).href;
/* the answers of screens-page.test.mjs (three diets, the larva is the unit, 18 larvae) */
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


test('background and aims: typed on the plan page, kept, sealed, shown after sealing, never run as markup', { skip: !chromium && 'playwright not installed', timeout: 180000 }, async () => {
  const b = await chromium.launch();
  try {
    const p = await (await b.newContext({ viewport: { width: 1366, height: 768 } })).newPage();
    const errors = [];
    p.on('pageerror', e => errors.push(String(e)));
    await p.addInitScript(() => { window.TALLY_FIELD_QUESTION = true; window.TALLY_LABELS_MORE = true; }); await (await dashFirst(p)).goto(PAGE); await seedSilkLive(p);
    const click = sel => p.locator(sel).first().click({ timeout: 10000 });
    await click('[data-project="p-silk"]'); await click('#home .projpage a.c-experiment'); await click('#rail .nv:has-text("Plan")'); await pickField(p, 'silkworms'); await click('#qf-pack .btn.primary');
    await play(p, SILK);
    await p.locator('#plan .sec[data-row="groups"] .ln').waitFor({ timeout: 15000 }).catch(e => { throw new Error(errors.join(' | ') + ' ' + e.message); });
    const BG = 'Silk is costly to make. <img src=x onerror=window.__x=1>', AIM = 'Find which diet gives the most silk.';
    await p.locator('#plan .sty[data-key=background]').fill(BG); await p.locator('#plan .sty[data-key=aims]').fill(AIM);
    await p.locator('#plan .sty[data-key=aims]').blur();
    assert.deepEqual(await p.evaluate(() => { const a = TallyProjects.project('p-silk').plan.answers; return [a.background, a.aims]; }), [BG, AIM], 'kept in the project');
    if (SHOT) await p.screenshot({ path: SHOT });
    await click('#plan .sec[data-row="size"] .pen'); await p.locator('#plan .sz[data-key="sd"]').fill('1.5'); await p.locator('#plan .sz[data-key="loss"]').fill('0'); await p.locator('#plan .sz[data-key="loss"]').blur();   /* L8: three diets size on the several-groups page (plan-routing.js) */
    await p.locator('#plan [data-act="route-use"]:visible').waitFor({ timeout: 30000 });
    await click('#plan .szp .btn'); await click('#plan .acts .btn');
    assert.match(await p.locator('.sealdlg').innerText(), /Background[\s\S]*Silk is costly[\s\S]*Aims[\s\S]*most silk/);
    await click('.sealdlg .btn');
    await p.locator('#plan .sl').waitFor();
    const sealed = await p.evaluate(() => TallyProjects.project('p-silk').plan.sealed);
    assert.equal(sealed.record.answers.background, BG); assert.equal(sealed.record.plan.Aims, AIM);
    assert.equal(await p.evaluate(() => window.__x), undefined, 'typed markup did not run');
    assert.equal(await p.locator('#plan img').count(), 0);
    assert.match(await p.locator('#plan .srec').innerText(), /Background\s+Silk is costly to make\. <img/);
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});
