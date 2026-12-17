// Job g5-s3 (rows 5.10, 5.18) on the real page: the sealed plan prints its confirmatory family (the count the plan computes), the Report ends with the disclosure.
// Screenshots at 1366x768 into SHOT_DIR. Run from tally/ after a build: node build.mjs && node --test tests/stats-g5s3b-page.test.mjs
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
const SHOTS = process.env.SHOT_DIR || '';



test('sealed plan prints its family; the report discloses', { skip: !chromium && 'playwright not installed', timeout: 240000 }, async () => {
  const b = await chromium.launch();
  try {
    const p = await (await b.newContext({ viewport: { width: 1366, height: 768 }, deviceScaleFactor: 1 })).newPage();
    const errors = [];
    p.on('pageerror', e => errors.push(String(e)));
    await seedSilk(p); await p.addInitScript(() => { window.TALLY_FIELD_QUESTION = true; window.TALLY_LABELS_MORE = true; }); await (await dashFirst(p)).goto(PAGE);
    const click = sel => p.locator(sel).first().click({ timeout: 10000 });
    await click('[data-project="p-silk"]'); await click('#home .projpage a.c-experiment'); await click('#rail .nv:has-text("Plan")'); await pickField(p, 'silkworms'); await click('#qf-pack .btn.primary');
    await play(p, SILK);
    await p.locator('#plan .sec[data-row="groups"] .ln').waitFor({ timeout: 15000 });
    await click('#plan .sec[data-row="size"] .pen'); await p.locator('#plan .sz[data-key="sd"]').fill('1.5'); await p.locator('#plan .sz[data-key="loss"]').fill('0'); await p.locator('#plan .sz[data-key="loss"]').blur();
    await p.locator('#plan [data-act="route-use"]:visible').waitFor({ timeout: 30000 });
    await click('#plan .szp .btn'); await click('#plan .acts .btn');
    const dlg = flat(await p.locator('.sealdlg').innerText());
    assert.match(dlg, /Confirmatory family/, 'the seal dialog prints the family before sealing');
    await click('.sealdlg .btn');
    await p.locator('#plan .sl').waitFor();
    const planned = await p.evaluate(() => { const a = TallyProjects.project('p-silk').plan.answers, an = TallyPlan.analysis(a), f = TallyPlan.family(an); return { pairs: an.pairs, n: f.n, text: f.text, rec: TallyProjects.project('p-silk').plan.sealed.record.plan['Confirmatory family'] }; });
    assert.ok(planned.pairs >= 1, 'the plan counts its comparisons');
    assert.equal(planned.n, planned.pairs, 'the family size is the count the plan computes');
    assert.equal(planned.rec, undefined, 'the record is unchanged: the family is shown from the sealed answers, not added to the fingerprint');
    const sealed = flat(await p.locator('#plan .srec').innerText());
    assert.ok(sealed.includes('Confirmatory family') && sealed.includes(planned.text), sealed);
    if (SHOTS) await p.screenshot({ path: path.join(SHOTS, 'g5s3-sealed-plan.png') });
    await click('#rail button:has-text("Report")');
    await p.locator('#report .rp-report .svgbox svg').waitFor({ timeout: 60000 });
    const rep = flat(await p.locator('#report .rp-report').innerText());
    const at = rep.indexOf('Disclosure');
    assert.ok(at > rep.indexOf('Results'), 'the disclosure follows the Results');
    const d = rep.slice(at);
    for (const w of ['Measures recorded', 'Conditions: ', 'Stopping rule:', 'Confirmatory family: ' + planned.text.split('.')[0], 'Deviations from the plan:']) assert.ok(d.includes(w), w + ' in ' + d);
    assert.doesNotMatch(d, /[\u2013\u2014]/);
    if (SHOTS) { await p.locator('#report .rp-report section.rs h2:has-text("Disclosure")').scrollIntoViewIfNeeded(); await p.screenshot({ path: path.join(SHOTS, 'g5s3-report-disclosure.png') }); }
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});
