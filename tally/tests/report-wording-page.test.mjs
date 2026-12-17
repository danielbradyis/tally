// The report and the supplementary information of a plan made after data were entered, in the built page (Tally.html),
// in Chromium: on the screen and as printed (print media with the class the Print button sets), they say "Plan written
// on [date]" and never "after the data" (Daniel, 28 Nov 2026; spec TS-D-14). The Word files and ARRIVE are in
// report-wording.test.mjs. The walk to a plan is the one of seal-wording-2-page.test.mjs.
// Run from tally/ after a build: node build.mjs && node --test tests/report-wording-page.test.mjs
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
const SILK = {
  o_line: { tap: '#main [data-opt=l2]' }, o_measures: { fill: { '[data-typed]': 'Silk productivity' } },
  o_form: { tap: '#main [data-opt=diet]' }, o_given: { fill: { '#t-in': 'Blend' } },
  o_usual: { tap: '#main [data-opt=u1]', fill2: { '[data-typein]': 'Leaf' } },
  o_amounts: { tap: '#main [data-opt=others]', fill2: { '[data-typein=others]': 'Pellet' } },
  o_when: { tap: '#main [data-opt=end]' }, q_allow: { tap: '#main [data-opt=none]' },
  o_per_holder: { fill: { '#n-in': 1 } }, s_holders: { fill: { '#n-in': 18 } },
  o_reach: { tap: '#main [data-opt=each]' }, o_about: { fill: { '[data-f=n]': 18 } }, r_smallest: { fill: { '#n-in': 2 } },
};
const REJECTED = /after the data|after data were|data were collected|data were entered|pre-?regist/i;
let chromium = null;
try { chromium = createRequire(import.meta.url)('playwright').chromium; } catch { /* no browser here */ }

test('report and supplementary information, on the screen and as printed: "Plan written on [date]", never "after the data"', { skip: !chromium && 'playwright not installed', timeout: 240000 }, async () => {
  const b = await chromium.launch();
  try {
    const p = await (await b.newContext({ viewport: { width: 1366, height: 768 } })).newPage();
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

    /* what a reader sees: the page's visible words; as printed: the same with print media and the Print button's class */
    const seen = async () => flat(await p.locator('body').innerText());
    const printed = async () => {
      await p.emulateMedia({ media: 'print' });
      await p.evaluate(() => document.body.classList.add('rp-printing'));
      try { return flat(await p.locator('body').innerText()); }
      finally { await p.evaluate(() => document.body.classList.remove('rp-printing')); await p.emulateMedia({ media: 'screen' }); }
    };
    const check = (words, want, where) => {
      console.log(where.padEnd(22) + ':', (words.match(/(Plan written|Written) on[^.]*\./) || ['(not found)'])[0]);
      assert.ok(words.includes(want), `${where}: ${want}`);
      assert.doesNotMatch(words, REJECTED, where);
    };

    await click('#rail button:has-text("Report")');
    await p.locator('#report .rp-report .svgbox svg').waitFor({ timeout: 60000 });
    check(await seen(), `Plan written on ${day}.`, 'report, screen');
    const paper = await printed();
    check(paper, `Plan written on ${day}.`, 'report, printed');
    assert.ok(!paper.includes('Save as PDF') && paper.includes('Methods'), 'the printed words are the pages only, without the buttons');

    await click('#report [role=tab]:has-text("Supplementary information")');
    await p.locator('#report .sicols2 .ts1').waitFor({ timeout: 60000 });
    check(await seen(), `Written on ${day}. The test is the one the plan named`, 'SI, screen');
    check(await printed(), `Written on ${day}. The test is the one the plan named`, 'SI, printed');
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});
