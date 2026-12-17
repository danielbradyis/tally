// Editing the SD by hand after a paste drops the earlier-study record (review finding, 1 Dec 2026). Same setup as paper-data-page.test.mjs.
// (The spread from an earlier study, in the built page (Tally.html), in Chromium: paste the PlantGrowth values, see each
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
test('paste, then edit the SD by hand, then seal: no earlier-study row and no paperData in the record', { skip: !chromium && 'playwright not installed', timeout: 240000 }, async () => {
  const b = await chromium.launch();
  try {
    const p = await (await b.newContext({ viewport: { width: 1366, height: 768 } })).newPage();
    await seedSilk(p); await p.addInitScript(() => { window.TALLY_FIELD_QUESTION = true; window.TALLY_LABELS_MORE = true; }); await p.goto(PAGE);
    const click = sel => p.locator(sel).first().click({ timeout: 10000 });
    await click('[data-project="p-silk"]'); /* Changed 1 Dec 2026 on Daniel's words (raw/2026-12-01-daniel-q224-project-page-first-yes-five-gaps-continue-session_01UZiJV8qbce7cwmNh6cBfjY.txt): a project clicked in the left panel opens its project page first, then the experiment */ await click('#home .projpage a.c-experiment'); await click('#rail .nv:has-text("Plan")'); await pickField(p, 'silkworms'); await click('#qf-pack .btn.primary'); await play(p, SILK);
    await p.locator('#plan .sec[data-row="groups"] .ln').waitFor();
    await click('#plan .sec[data-row="size"] .pen'); await click('#plan .pdintro .btn');
    await p.locator('#plan .pdta').fill(TEXT); await p.locator('#plan .pds').waitFor({ timeout: 30000 });
    await p.locator('#plan .pdsm').fill('0.37'); await p.locator('#plan .pdsm').dispatchEvent('change');
    await p.locator('#plan .pdbig').waitFor({ timeout: 30000 }); await click('#plan .pdgraph');
    await p.locator('#plan .szsvg svg').waitFor({ timeout: 30000 });
    assert.ok(await p.evaluate(() => !!TallyProjects.project('p-silk').plan.answers.paperData), 'the record is there before the edit');
    await p.locator('#plan .sz[data-key="sd"]').fill('0.8'); await p.locator('#plan .sz[data-key="sd"]').dispatchEvent('change');
    await p.waitForFunction(() => !TallyProjects.project('p-silk').plan.answers.paperData);
    await click('#plan .szp .btn');
    await click('.nextrow .btn, #plan .acts .btn'); await click('.sealdlg .btn');
    await p.locator('#plan .sl').waitFor();
    const rec = await p.evaluate(() => TallyProjects.project('p-silk').plan.sealed.record);
    assert.equal(rec.answers.sd, '0.8'); assert.equal(rec.answers.paperData, undefined);
    assert.ok(!('Spread (SD) from' in rec.plan));
    assert.doesNotMatch(flat(await p.locator('#plan').innerText()), /earlier study/);
  } finally { await b.close(); }
});
