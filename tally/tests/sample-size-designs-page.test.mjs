// Job stats-jobs-1 (3 Dec 2026): the Sample size page sizes the design the plan names (separate groups, paired, cages,
// proportions, survival), states the total, and says in plain words when a design is outside what Tally can size.
// Before this job the page gave the separate-groups number for every design, per group only. The numbers are the engine's
// samplesize id, checked against an independent SciPy reference (engine/results/test/samplesize.test.mjs).
// Run from tally/ after node build.mjs: node --test tests/sample-size-designs-page.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { dashFirst } from './start-dashboard.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
const PAGE = pathToFileURL(path.join(here, '..', 'Tally.html')).href;
const SHOTS = process.env.SIZE_SHOTS || '';
/* a planted plan's question-flow run (field-words), so the plan page opens on the plan, not on the questions */
const FIX = JSON.parse(fs.readFileSync(path.join(here, 'fixtures', 'field-words-plants-plan.json'), 'utf8'));
let chromium = null;
try { chromium = createRequire(import.meta.url)('playwright').chromium; } catch { /* no browser here */ }

const BASE0 = { org: 'Plants', subject: 'plant', subjects: 'plants', measure: 'Height', unit: 'Height (cm)', goal: 'Does fertiliser change height?', groups: ['Control', 'Fertiliser'], power: '80' };
const BASE = { ...FIX.answers, share: 'no', whole: 'no', per: '', ...BASE0 };
const flow = (id, name, k = 2) => ({ ...FIX.answers.flow, choice: { ...FIX.answers.flow.choice, id, name, k } });
const CASES = [
  /* separate groups: n per group as before (17 for a difference of one SD at 80%, R power.t.test), now with the total */
  ['groups', { ...BASE, sd: '3', smallest: '3', flow: flow('welch', "Welch's t-test") }, /To find 3 cm: 17 plants per group, 34 in all\./],
  /* the same plants measured twice: the paired t test on the SD of the differences (power.t.test type paired: 34) */
  ['paired', { ...BASE, sdDiff: '2', smallest: '1', flow: flow('pairedt', 'Paired t-test') }, /To find 1 cm: 34 plants, each measured under every condition\./],
  /* whole cages given the treatment: cages per group by the design effect (SD of cage means 3 x sqrt(1.6 / 4)), and both totals */
  ['holders', { ...BASE, share: 'yes', whole: 'yes', per: '4', icc: '0.2', sd: '3', smallest: '3', flow: flow('welch', "Welch's t-test") }, /To find 3 cm: 8 cages per group \(32 plants\), 16 cages and 64 plants in all\./],
  /* yes or no in two groups: Fisher's exact test, 20% against 50% (Fleiss-Tytun-Ury: 45) */
  ['proportions', { ...BASE, unit: 'Flowered (%)', p1: '20', smallest: '30', flow: flow('fisher', "Fisher's exact test") }, /To find 30 percentage points: 45 plants per group, 90 in all\./],
  /* survival: 30% dead by the end against 60% (Schoenfeld: 36 events, 40 per group) */
  ['survival', { ...BASE, p1: '30', smallest: '30', flow: flow('kaplanmeier', 'Kaplan-Meier curves with the log-rank test') }, /40 plants per group, 80 in all; about 36 events are needed\./],
  /* the share can move either way: 60% against 30% needs more than 60% against 90% (49 against 38 per group; final review, 3 Dec) */
  ['both-ways', { ...BASE, unit: 'Flowered (%)', p1: '60', smallest: '30', flow: flow('fisher', "Fisher's exact test") }, /To find 30 percentage points: 49 plants per group, 98 in all\./],
  /* chi-square, 3 groups and the convention of 2 outcomes with w 0.3: 108 in all (SciPy noncentral chi-square, engine/results/test/size-outside-cases-ref.py); every "Not sure" is chosen */
  ['outside-chisq', { ...BASE, groups: ['A', 'B', 'C'], unit: 'Flowered (%)', p1: '20', smallest: '30', flow: flow('chisq', 'Chi-square test', 3) }, /36 plants per group, 108 in all\./],
  /* two-way ANOVA, 2 x 2, the convention f 0.25 for a main effect: 128 in all (SciPy noncentral F, same script) */
  ['outside-twoway', { ...BASE, groups: ['A', 'B', 'C', 'D'], sd: '3', smallest: '3', flow: flow('twoway', 'Two-way ANOVA', 4) }, /32 plants per group, 128 in all\./],
];

test('the Sample size page sizes each design and gives the total', { skip: !chromium && 'playwright not installed', timeout: 300000 }, async () => {
  const b = await chromium.launch();
  try {
    for (const [name, answers, want] of CASES) {
      const ctx = await b.newContext({ viewport: { width: 1366, height: 900 } }), p = await ctx.newPage();
      const errors = []; p.on('pageerror', e => errors.push(String(e)));
      await (await dashFirst(p)).goto(PAGE);
      await p.evaluate(({ run, answers }) => {
        const pr = window.TallyProjects.addProject('Size', null);
        localStorage.setItem('tally.questions.v1.p.' + pr.id, JSON.stringify(run));
        pr.plan.answers = answers; window.TallyProjects.save();
        window.TallyShell.openProject(pr.id, 'plan');
      }, { run: FIX.run, answers });
      await p.locator('#plan .sec[data-row="size"] .pen').first().click({ timeout: 15000 });
      const sel = '#plan .szsay span';
      if (name.startsWith('outside')) { await p.locator('#plan [data-route]').waitFor({ timeout: 15000 }); for (const k of await p.locator('#plan [data-ns]').evaluateAll(n => n.map(x => x.dataset.ns))) await p.locator(`#plan [data-ns="${k}"]`).click(); }
      await p.waitForFunction(s => { const e = document.querySelector(s); return e && e.textContent && !/Working it out/.test(e.textContent); }, sel, { timeout: 30000 });
      const text = (await p.locator(sel).first().innerText()).replace(/\s+/g, ' ').trim();
      assert.match(text, want, name + ': ' + text);
      assert.doesNotMatch(await p.locator('#plan').innerText(), /could not work this out/, name);
      assert.deepEqual(errors, [], name);
      if (SHOTS) await p.screenshot({ path: path.join(SHOTS, `size-${name}.png`), fullPage: true });
      await ctx.close();
    }
  } finally { await b.close(); }
});
