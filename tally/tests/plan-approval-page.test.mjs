// Job ethics-plan (2 Dec 2026): the approval fields on the plan page in the built page (Tally.html), Chromium: typed, kept in
// answers.arrive, cleared to no key; screenshot at 1366x768 with SHOT=<path>.
// Run from tally/ after a build: node build.mjs && node --test tests/plan-approval-page.test.mjs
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

const here = path.dirname(fileURLToPath(import.meta.url));
import { seedSilk } from './silk-seed.mjs';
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


test('approval fields: typed on the plan page, kept in answers.arrive, cleared to no key', { skip: !chromium && 'playwright not installed', timeout: 180000 }, async () => {
  const b = await chromium.launch();
  try {
    const p = await (await b.newContext({ viewport: { width: 1366, height: 768 }, deviceScaleFactor: SHOT ? 2 : 1 })).newPage();
    const errors = [];
    p.on('pageerror', e => errors.push(String(e)));
    await seedSilk(p); await p.addInitScript(() => { window.TALLY_FIELD_QUESTION = true; window.TALLY_LABELS_MORE = true; }); await (await dashFirst(p)).goto(PAGE);
    const click = sel => p.locator(sel).first().click({ timeout: 10000 });
    await click('[data-project="p-silk"]'); await click('#home .projpage a.c-experiment'); await click('#rail .nv:has-text("Plan")'); await pickField(p, 'silkworms'); await click('#qf-pack .btn.primary');
    await play(p, SILK);
    await p.locator('#plan .sec[data-row="groups"] .ln').waitFor({ timeout: 15000 });
    const get = () => p.evaluate(() => JSON.stringify(TallyProjects.project('p-silk').plan.answers.arrive || null));
    assert.equal(await get(), 'null', 'nothing typed, no key');
    await p.locator('#plan .sty[data-key=committee]').fill('Animal Welfare Body <b>1</b>');
    await p.locator('#plan .sty[data-key=licence]').fill('P-2026-17'); await p.locator('#plan .sty[data-key=licence]').blur();
    assert.equal(await get(), JSON.stringify({ committee: 'Animal Welfare Body <b>1</b>', licence: 'P-2026-17' }));
    assert.equal(await p.locator('#plan b', { hasText: '1' }).count(), 0, 'typed markup is text');
    if (SHOT) await p.screenshot({ path: SHOT });
    await p.locator('#plan .sty[data-key=committee]').fill(''); await p.locator('#plan .sty[data-key=licence]').fill(''); await p.locator('#plan .sty[data-key=licence]').blur();
    assert.equal(await get(), 'null', 'cleared, no key left');
    await p.locator('#plan .sty[data-key=committee]').fill('Animal Welfare Body'); await p.locator('#plan .sty[data-key=licence]').fill('P-2026-17'); await p.locator('#plan .sty[data-key=licence]').blur();
    await click('#plan .sec[data-row="size"] .pen'); await p.locator('#plan .sz[data-key="sd"]').fill('1.5'); await p.locator('#plan .sz[data-key="loss"]').fill('0'); await p.locator('#plan .sz[data-key="loss"]').blur();   /* L8: three diets size on the several-groups page (plan-routing.js) */
    await p.locator('#plan [data-act="route-use"]:visible').waitFor({ timeout: 30000 });
    await click('#plan .szp .btn'); await click('#plan .acts .btn'); await click('.sealdlg .btn');
    await p.locator('#plan .sl').waitFor();
    assert.match(await p.locator('#plan .srec').innerText(), /Approved by\s+Animal Welfare Body[\s\S]*Licence or approval number\s+P-2026-17/);
    if (SHOT) await p.screenshot({ path: SHOT.replace('.png', '-sealed.png') });
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});
