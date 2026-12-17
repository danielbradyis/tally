// The words about when the plan was sealed, in the built page (Tally.html), in Chromium: the silkworm diets study, whose
// datasheet already holds its 18 values when the plan is sealed (the "after data" case), on the sealed plan page
// (plan-seal.js) and in the result's details (result.js). Daniel, 28 Nov 2026: data already collected gets no special
// stamp (no stamp picture, the link reads "Save the plan"), only "Plan written on [date]"; nothing may read as a
// preregistration.
// Run from tally/ after a build: node build.mjs && node --test tests/seal-wording-page.test.mjs
// A picture of the sealed plan page for a job folder: SHOT=<file.png> (1366 x 768, twice the pixels).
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
import { seedSilk } from './silk-seed.mjs';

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

test('a plan made after data were entered: the plan page and the result say only "Plan written on [date]"', { skip: !chromium && 'playwright not installed', timeout: 180000 }, async () => {
  const b = await chromium.launch();
  try {
    const p = await (await b.newContext({ viewport: { width: 1366, height: 768 }, deviceScaleFactor: SHOT ? 2 : 1 })).newPage();
    const errors = [];
    p.on('pageerror', e => errors.push(String(e)));
    await seedSilk(p); await p.addInitScript(() => { window.TALLY_FIELD_QUESTION = true; window.TALLY_LABELS_MORE = true; }); await (await dashFirst(p)).goto(PAGE);
    const click = sel => p.locator(sel).first().click({ timeout: 10000 });
    await click('[data-project="p-silk"]'); /* Changed 1 Dec 2026 on Daniel's words (raw/2026-12-01-daniel-q224-project-page-first-yes-five-gaps-continue-session_01UZiJV8qbce7cwmNh6cBfjY.txt): a project clicked in the left panel opens its project page first, then the experiment */ await click('#home .projpage a.c-experiment'); await click('#rail .nv:has-text("Plan")'); /* Changed 1 Dec 2026 on Daniel's words: the right-panel field question must not list word lists as answers (raw/2026-11-30-daniel-different-ways-to-sort-opus-look-show-me-the-12-packs-issue-session_01UZiJV8yRecQrCntw4tzGwP.txt, WORDS.md row 12) */ await pickField(p, 'silkworms'); await click('#qf-pack .btn.primary');
    await play(p, SILK);
    await p.locator('#plan .sec[data-row="groups"] .ln').waitFor();
    await click('#plan .sec[data-row="size"] .pen'); await p.locator('#plan .sz[data-key="sd"]').fill('1.5'); await p.locator('#plan .sz[data-key="loss"]').fill('0'); await p.locator('#plan .sz[data-key="loss"]').blur();   /* L8: three diets size on the several-groups page (plan-routing.js) */
    await p.locator('#plan [data-act="route-use"]:visible').waitFor({ timeout: 30000 });
    await click('#plan .szp .btn'); await click('#plan .acts .btn'); await click('.sealdlg .btn');
    await p.locator('#plan .sl').waitFor();
    assert.equal(await p.locator('#plan .stamp').count(), 0, 'no stamp picture on a plan made after the data');
    const sealed = await p.evaluate(() => TallyProjects.project('p-silk').plan.sealed);
    assert.ok(sealed.record.dataEntered > 0, 'the datasheet held values when the plan was sealed');
    const planWords = flat(await p.locator('#plan .sl').innerText());
    console.log('plan page, after data  :', planWords);
    const day = await p.evaluate(at => new Date(at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }), sealed.at);
    assert.match(day, /^\d{1,2} \w{3} \d{4}$/);
    assert.equal(planWords, `Plan written on ${day} Fingerprint ${sealed.sha256.slice(0, 12).toUpperCase().replace(/(.{4})(?=.)/g, '$1 ')} Trial version: not signed or time-stamped Save the plan`);
    assert.doesNotMatch(planWords, /after data|preregist/i);
    if (SHOT) await p.screenshot({ path: SHOT });
    await click('#rail .nv:has-text("Result")'); await click('#result .acard'); await click('#result .nextrow .btn');
    await p.locator('#result .rcols').waitFor({ timeout: 30000 });
    const status = () => p.locator('#result .alld dt', { hasText: /^Status$/ }).locator('xpath=following-sibling::dd[1]').textContent();
    const resultWords = flat(await status());
    console.log('result, after data     :', resultWords);
    assert.equal(resultWords, `Plan written on ${day}`);
    assert.doesNotMatch(flat(await p.locator('#result').innerText()), /after data were entered|preregist/i);
    /* the same pages with the record's count of entered values set to none: the "before any data" words */
    await p.evaluate(() => { TallyProjects.project('p-silk').plan.sealed.record.dataEntered = 0; });
    await click('#rail .nv:has-text("Plan")');
    await p.locator('#plan .stamp').waitFor();
    const before = flat(await p.locator('#plan .sl').innerText());
    console.log('plan page, before data :', before);
    assert.match(before, /^Pre-sealed experiment design \w{3}, \d{1,2} \w{3} \d{4}, \d\d:\d\d Fingerprint /);
    assert.doesNotMatch(before, /Plan written/);
    await click('#rail .nv:has-text("Result")');
    await p.locator('#result .rcols').waitFor({ timeout: 30000 });
    const beforeResult = flat(await status());
    console.log('result, before data    :', beforeResult);
    assert.equal(beforeResult, 'Sealed before data');
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});
