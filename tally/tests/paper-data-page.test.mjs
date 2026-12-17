// The spread from an earlier study, in the built page (Tally.html), in Chromium: paste the PlantGrowth values, see each
// group's n, mean and SD, the pooled SD and the sample size (the engine's, matching SciPy: tests/paper-data.test.mjs), use it,
// seal the plan and find the source in the sealed record; a bad paste gets a plain sentence; the typed spread still works.
// Run from tally/ after a build: node build.mjs && node --test tests/paper-data-page.test.mjs
// Pictures: SHOTS=<folder> writes the screens at 1366 x 768 and 1920 x 1080.
// MIT License, Copyright (c) 2026 Daniel Brady.
// The field question is shown here (TALLY_FIELD_QUESTION, qflow.js): since 8 Dec 2026 Tally no longer asks it on screen.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { pickField } from './field-pick.mjs';
import { play, flat } from './question-flow-walk.mjs';
import { seedSilk } from './silk-seed.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const PAGE = pathToFileURL(path.join(here, '..', 'Tally.html')).href;
const PG = JSON.parse(fs.readFileSync(path.join(here, 'fixtures/plantgrowth-2groups.json'), 'utf8')).groups;
const REF = JSON.parse(fs.readFileSync(path.join(here, '../docs/jobs/paper-data-build/reference-output.json'), 'utf8'));
const TEXT = ['Control\tTreatment 1', ...PG[0].values.map((v, i) => `${v}\t${PG[1].values[i]}`)].join('\n');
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
const SHOTS = process.env.SHOTS || '';

test('paste an earlier study: summary, sample size, the plan record, a bad paste, the typed route', { skip: !chromium && 'playwright not installed', timeout: 240000 }, async () => {
  const b = await chromium.launch();
  try {
    for (const [w, h] of [[1366, 768], [1920, 1080]]) {
      const p = await (await b.newContext({ viewport: { width: w, height: h } })).newPage();
      const errors = []; p.on('pageerror', e => errors.push(String(e)));
      await seedSilk(p); await p.addInitScript(() => { window.TALLY_FIELD_QUESTION = true; window.TALLY_LABELS_MORE = true; }); await p.goto(PAGE);
      const click = sel => p.locator(sel).first().click({ timeout: 10000 });
      await click('[data-project="p-silk"]'); /* Changed 1 Dec 2026 on Daniel's words (raw/2026-12-01-daniel-q224-project-page-first-yes-five-gaps-continue-session_01UZiJV8qbce7cwmNh6cBfjY.txt): a project clicked in the left panel opens its project page first, then the experiment */ await click('#home .projpage a.c-experiment'); await click('#rail .nv:has-text("Plan")'); await pickField(p, 'silkworms'); await click('#qf-pack .btn.primary'); await play(p, SILK);
      await p.locator('#plan .sec[data-row="groups"] .ln').waitFor();
      await click('#plan .sec[data-row="size"] .pen');
      await p.locator('#plan .pdintro').waitFor();
      assert.ok(await p.locator('#plan .fin[data-key="sd"]').count(), 'the typed route is on the same screen');
      if (SHOTS) await p.screenshot({ path: path.join(SHOTS, `paper-data-build-1-${w}x${h}.png`) });
      await click('#plan .pdintro .btn');
      const ta = p.locator('#plan .pdta'); await ta.waitFor();
      /* a bad paste: a plain sentence, not red */
      await ta.fill('4.1\t5.2');
      await p.locator('#plan .pdnote').waitFor();
      assert.match(await p.locator('#plan .pdnote').innerText(), /only one value/);
      assert.notEqual(await p.locator('#plan .pdnote').evaluate(e => getComputedStyle(e).color), 'rgb(192, 57, 43)');
      await ta.fill('A\tB\n4.1\tabc'); await p.locator('#plan .pdnote').filter({ hasText: 'is not a number' }).waitFor();
      await p.locator('#plan .pdsrc').fill('Dobson 1983');
      await ta.fill(TEXT);
      await p.locator('#plan .pds').waitFor({ timeout: 30000 });
      const rows = await p.locator('#plan .pds tbody tr').evaluateAll(trs => trs.map(t => [...t.children].map(c => c.textContent)));
      assert.deepEqual(rows, [['Control', '10', '5.03', '0.58'], ['Treatment 1', '10', '4.66', '0.79']]);
      const words = flat(await p.locator('#plan .pdout').innerText());
      assert.match(words, new RegExp(`Difference between the means: ${Math.abs(REF.groups[0].mean - REF.groups[1].mean).toFixed(2)}`));
      assert.match(words, /\(pooled SD\): 0\.70/);
      /* the smallest difference is the user's (2 from the plan questions), the earlier difference is only shown */
      assert.equal(await p.locator('#plan .pdsm').inputValue(), '2');
      await p.locator('#plan .pdsm').fill('0.37'); await p.locator('#plan .pdsm').dispatchEvent('change');
      await p.locator('#plan .pdbig').filter({ hasText: `${REF['nNeeded diff=0.37']} larvae per group` }).waitFor({ timeout: 30000 });
      if (SHOTS) await p.screenshot({ path: path.join(SHOTS, `paper-data-build-2-${w}x${h}.png`) });
      await click('#plan .pduse');
      await p.locator('#plan .sec[data-row="size"] .ln').filter({ hasText: `${REF['nNeeded diff=0.37']} larvae per group` }).waitFor();
      const ans = await p.evaluate(() => { const a = TallyProjects.project('p-silk').plan.answers; return { sd: a.sd, smallest: a.smallest, pd: a.paperData }; });
      assert.equal(ans.smallest, '0.37'); assert.equal(ans.sd, '0.6964'); assert.equal(ans.pd.source, 'Dobson 1983'); assert.equal(ans.pd.groups[0].values.length, 10);
      await click('.nextrow .btn, #plan .acts .btn'); await click('.sealdlg .btn');
      await p.locator('#plan .sl').waitFor();
      const sealed = await p.evaluate(() => TallyProjects.project('p-silk').plan.sealed.record);
      assert.equal(sealed.answers.paperData.source, 'Dobson 1983'); assert.match(sealed.plan['Spread (SD) from'], /earlier study \(Dobson 1983\)/);
      assert.match(flat(await p.locator('#plan').innerText()), /Spread \(SD\) from/);
      assert.deepEqual(errors, []);
      await p.close();
    }
    /* the typed route still works and keeps no earlier-study record */
    const p = await (await b.newContext({ viewport: { width: 1366, height: 768 } })).newPage();
    await seedSilk(p); await p.addInitScript(() => { window.TALLY_FIELD_QUESTION = true; window.TALLY_LABELS_MORE = true; }); await p.goto(PAGE); await p.locator('[data-project="p-silk"]').first().click(); await p.locator('#home .projpage a.c-experiment').first().click(); await p.locator('#rail .nv:has-text("Plan")').click(); await pickField(p, 'silkworms'); await p.locator('#qf-pack .btn.primary').first().click(); await play(p, SILK);
    await p.locator('#plan .sec[data-row="groups"] .ln').waitFor();
    await p.locator('#plan .sec[data-row="size"] .pen').click(); await p.locator('#plan .fin[data-key="sd"]').fill('1.5'); await p.locator('#plan .nextrow .btn').first().click();
    await p.locator('#plan .szsvg svg').waitFor({ timeout: 30000 });
    assert.equal(await p.evaluate(() => TallyProjects.project('p-silk').plan.answers.paperData), undefined);
  } finally { await b.close(); }
});
