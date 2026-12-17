// A plan made after the data were entered, in the built page (Tally.html), in Chromium: the silkworm diets study, whose
// datasheet already holds its 18 values when the plan is made. The plan page shows no stamp picture and the link "Save
// the plan", the left list says "Plan written", and the report and the supplementary information say when the
// plan was written and never that it was fixed before the data (Daniel, 28 Nov 2026; ARRIVE is in seal-wording-2.test.mjs). The same pages with the record's
// count of entered values set to none keep the words of a plan sealed before any data.
// Run from tally/ after a build: node build.mjs && node --test tests/seal-wording-2-page.test.mjs
// Pictures for a job folder: SHOTS=<folder> (plan-page.png and report-page.png, 1366 x 768, twice the pixels).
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
const CLAIMS = /before the data|before any data|before the experiment|fixed in advance|stamped by Tally|stamped plan|plan stamped|preregist|pre-regist|sealed|chosen after/i;
let chromium = null;
try { chromium = createRequire(import.meta.url)('playwright').chromium; } catch { /* no browser here */ }
const SHOTS = process.env.SHOTS || '';

test('a plan made after data were entered: plan page, left list, report and supplementary information', { skip: !chromium && 'playwright not installed', timeout: 240000 }, async () => {
  const b = await chromium.launch();
  try {
    const p = await (await b.newContext({ viewport: { width: 1366, height: 768 }, deviceScaleFactor: SHOTS ? 2 : 1 })).newPage();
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
    const sealed = await p.evaluate(() => TallyProjects.project('p-silk').plan.sealed);
    assert.ok(sealed.record.dataEntered > 0, 'the datasheet held values when the plan was made');
    const day = await p.evaluate(at => new Date(at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }), sealed.at);
    const fp = sealed.sha256.slice(0, 12).toUpperCase().replace(/(.{4})(?=.)/g, '$1 ');

    /* the plan page: no stamp picture, no seal words */
    assert.equal(await p.locator('#plan .stamp').count(), 0, 'no stamp picture');
    assert.equal(await p.locator('#plan .stampcol svg').count(), 0, 'no picture beside the plan');
    const planWords = flat(await p.locator('#plan .sl').innerText());
    console.log('plan page, after data  :', planWords);
    assert.equal(planWords, `Plan written on ${day} Fingerprint ${fp} Trial version: not signed or time-stamped Save the plan`);
    const whole = flat(await p.locator('#plan').innerText());
    assert.doesNotMatch(whole, /TRIAL VERSION/);
    assert.doesNotMatch(whole.replace('Trial version: not signed or time-stamped', ''), CLAIMS);
    const rail = () => p.locator('#rail .nv:has-text("Plan") em').first().textContent();
    console.log('left list, after data  :', await rail());
    assert.equal(await rail(), 'Plan written');
    if (SHOTS) await p.screenshot({ path: path.join(SHOTS, 'plan-page.png') });

    /* the report and the supplementary information */
    await click('#rail button:has-text("Report")');
    await p.locator('#report .rp-report .svgbox svg').waitFor({ timeout: 60000 });
    const report = flat(await p.locator('#report').innerText());
    const sentence = `Plan written on ${day}.`;
    console.log('report, after data     :', (report.match(/Plan written on[^.]*\./) || report.match(/Sealed on[^.]*\.[^.]*\./) || ['(no plan sentence found)'])[0]);
    assert.ok(report.includes(sentence), 'the report says when the plan was written');
    assert.doesNotMatch(report, CLAIMS);
    if (SHOTS) await p.screenshot({ path: path.join(SHOTS, 'report-page.png') });
    await click('#report [role=tab]:has-text("Supplementary information")');
    await p.locator('#report .sicols2 .ts1').waitFor({ timeout: 60000 });
    const si = flat(await p.locator('#report').innerText());
    console.log('SI, after data         :', (si.match(/Written on[^.]*\.[^.]*named/) || si.match(/Sealed on[^.]*\.[^.]*data/) || ['(no plan row found)'])[0]);
    assert.ok(si.includes(`Written on ${day}. The test is the one the plan named`));
    assert.doesNotMatch(si, CLAIMS);
    /* the same pages with the record's count of entered values set to none: a plan sealed before any data, unchanged */
    await p.evaluate(() => { TallyProjects.project('p-silk').plan.sealed.record.dataEntered = 0; });
    await click('#rail .nv:has-text("Plan")');
    await p.locator('#plan .stamp').waitFor();
    assert.match(await p.locator('#plan .stamp').innerHTML(), /TRIAL VERSION/);
    const before = flat(await p.locator('#plan .sl').innerText());
    console.log('plan page, before data :', before);
    assert.match(before, /^Pre-sealed experiment design \w{3}, \d{1,2} \w{3} \d{4}, \d\d:\d\d Fingerprint .* Trial version: not signed or time-stamped Save the sealed plan$/);
    console.log('left list, before data :', await rail());
    assert.equal(await rail(), 'Sealed');
    await click('#rail button:has-text("Report")');
    await click('#report [role=tab]:has-text("Report")');
    await p.locator('#report .rp-report .svgbox svg').waitFor({ timeout: 60000 });
    const reportBefore = flat(await p.locator('#report').innerText());
    console.log('report, before data    :', (reportBefore.match(/Sealed on[^.]*\.[^.]*\.[^.]*\./) || ['(no plan sentence found)'])[0]);
    assert.ok(reportBefore.includes(`Sealed on ${sealed.at}, before the data. The plan named the measures and the test used here, so the analysis was fixed in advance.`));
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});
