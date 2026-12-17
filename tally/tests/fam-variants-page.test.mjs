// Job fam-1 (29 Nov 2026) in the built page: Student's t-test and Welch's t-test on log values (Leaf against Blend), one-way ANOVA and
// Welch's ANOVA on log values (the three diets), each planned as the question flow writes it, run on the Result page, then the
// Report tab: the result sentence, All the details, the figure and the report are shown, with no error and no "cannot run" line.
// Screenshots at 1366 px go to FAM1_SHOTS (default test-results/fam-variants).
// Run from tally/: node build.mjs && node --test tests/fam-variants-page.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { dashFirst } from './start-dashboard.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { seedSilk } from './silk-seed.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const PAGE = pathToFileURL(path.join(here, '..', 'Tally.html')).href;
const SHOTS = process.env.FAM1_SHOTS || path.join(here, '..', 'test-results', 'fam-variants');
const { chromium } = createRequire(import.meta.url)('playwright');

/* the plan's test as the question flow writes it (qflow.js: a.flow.choice with the chooser's name; the log scale for a test on log values);
   two groups: the sheet keeps Leaf and Blend */
const planTest = (p, id, groups) => p.evaluate(([id, groups]) => {
  const t = window.TallyApp.table(), d = t.cols.findIndex(c => c.name === 'Diet'), keep = [];
  for (let r = 0; r < t.rows; r++) if (groups.includes(String(t.cols[d].cells[r]).trim())) keep.push(r);
  if (keep.length < t.rows) { for (const c of t.cols) c.cells = keep.map(r => c.cells[r]); t.rows = keep.length; window.TallyApp.changed(); }
  const a = window.TallyProjects.project().plan.answers; a.groups = groups;
  a.flow = { rows: [['Test', id]], choice: { id, name: window.TrialChoice.TEST_NAMES[id], factors: 'one', k: groups.length, log: /^log/.test(id) } };
  window.TallyProjects.save(); window.TallyApp.show('result');
}, [id, groups]);

const CASES = [['student', ['Leaf', 'Blend'], 'Blend minus Leaf: '], ['logwelch', ['Leaf', 'Blend'], 'over Leaf: '], ['anova', ['Leaf', 'Blend', 'Pellet'], '(overall test, P = '], ['logwelchanova', ['Leaf', 'Blend', 'Pellet'], 'over Leaf: ']];   // plain words (6 Dec 2026)

test('each variant runs end to end in the page: Result page, All the details, figure and report, with screenshots at 1366 px', async () => {
  fs.mkdirSync(SHOTS, { recursive: true });
  const b = await chromium.launch();
  try {
    await Promise.all(CASES.map(async ([id, groups, key]) => {
      const p = await b.newPage({ viewport: { width: 1366, height: 900 } }), errors = [];
      p.on('pageerror', e => errors.push(String(e)));
      await seedSilk(p); await (await dashFirst(p)).goto(PAGE);
      await p.evaluate(() => window.TallyShell.openProject('p-silk', 'data'));
      await planTest(p, id, groups);
      await p.click('#result .trow'); await p.click('#result .btn.primary');
      await p.waitForFunction(() => !!window.TallyProjects.project().result && !!document.querySelector('#result .rcols'), null, { timeout: 60000 });
      await p.waitForTimeout(400);
      const res = await p.evaluate(() => ({ test: window.TallyProjects.project().result.primary.test, text: document.querySelector('#result').innerText }));
      assert.equal(res.test, id);
      assert.ok(res.text.includes(key), id + ': ' + res.text.slice(0, 400));
      assert.ok(!/cannot run this test|engine did not run/.test(res.text), id);
      await p.screenshot({ path: path.join(SHOTS, id + '-result.png'), fullPage: true });
      await p.locator('#result figure.rfig').first().screenshot({ path: path.join(SHOTS, id + '-figure.png') });
      await p.click('#result details.alld > summary');
      await p.waitForTimeout(200);
      assert.ok(/Descriptives/.test(await p.locator('#result details.alld').innerText()), id);
      await p.locator('#result details.alld').screenshot({ path: path.join(SHOTS, id + '-details.png') });
      await p.evaluate(() => window.TallyApp.show('report'));
      await p.waitForFunction(() => /Methods/.test(document.querySelector('#report').innerText), null, { timeout: 60000 });
      await p.waitForTimeout(400);
      const rep = await p.evaluate(() => document.querySelector('#report').innerText);
      assert.ok(!/has no wording yet/.test(rep), id);
      await p.screenshot({ path: path.join(SHOTS, id + '-report.png'), fullPage: true });
      await p.click('#report [role=tab] >> text="Supplementary information"');
      await p.waitForFunction(() => /How the test was chosen/.test(document.querySelector('#report').innerText), null, { timeout: 60000 });
      await p.screenshot({ path: path.join(SHOTS, id + '-si.png'), fullPage: true });
      assert.deepEqual(errors, [], id);
      await p.close();
    }));
  } finally { await b.close(); }
});
