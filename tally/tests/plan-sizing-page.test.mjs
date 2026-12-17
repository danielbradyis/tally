// Plan-novice L2 (10 Dec 2026): the Sample size screens for someone who does not know the numbers: numbers printed in a paper,
// "Not sure" with a table and one marked planning value, the allowance for losses, holders for every outcome, and the seal lines.
// Run from tally/ after node build.mjs: node --test tests/plan-sizing-page.test.mjs   (SHOTS=<folder> writes 1366 x 768 pictures)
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
const SHOTS = process.env.SHOTS || '';
const FIX = JSON.parse(fs.readFileSync(path.join(here, 'fixtures', 'field-words-plants-plan.json'), 'utf8'));
let chromium = null;
try { chromium = createRequire(import.meta.url)('playwright').chromium; } catch { /* no browser here */ }
const BASE0 = { org: 'Plants', subject: 'plant', subjects: 'plants', measure: 'Height', unit: 'Height (cm)', goal: 'Does fertiliser change height?', groups: ['Control', 'Fertiliser'], power: '80' };
const BASE = { ...FIX.answers, share: 'no', whole: 'no', per: '', ...BASE0 };
const flow = (id, name, k = 2) => ({ ...FIX.answers.flow, choice: { ...FIX.answers.flow.choice, id, name, k } });
const WELCH = flow('welch', "Welch's t-test");

async function open(b, answers, notSureSmallest) {
  const ctx = await b.newContext({ viewport: { width: 1366, height: 768 } }), p = await ctx.newPage();
  p.errors = []; p.on('pageerror', e => p.errors.push(String(e)));
  await (await dashFirst(p)).goto(PAGE);
  const run0 = JSON.parse(JSON.stringify(FIX.run)); if (notSureSmallest) run0.answers.r_smallest = { v: '', nd: true, unit: 'cm' };
  await p.evaluate(({ run, answers }) => {
    const pr = window.TallyProjects.addProject('Size', null);
    localStorage.setItem('tally.questions.v1.p.' + pr.id, JSON.stringify(run));
    pr.plan.answers = answers; window.TallyProjects.save(); window.pid = pr.id;
    window.TallyShell.openProject(pr.id, 'plan');
  }, { run: run0, answers });
  await p.locator('#plan .sec[data-row="size"] .pen').first().click({ timeout: 15000 });
  return p;
}
const ans = p => p.evaluate(() => window.TallyProjects.project(window.pid).plan.answers);
const settled = p => p.waitForFunction(() => { const e = document.querySelector('#plan .szsay span'); return e && e.textContent && !/Working it out/.test(e.textContent); }, null, { timeout: 30000 });
const shot = async (p, name) => { if (SHOTS) await p.screenshot({ path: path.join(SHOTS, `l2-${name}.png`), fullPage: true }); };

test('numbers printed in a paper give the SD, the upper limit is the default, and the sizing record keeps both', { skip: !chromium && 'playwright not installed', timeout: 240000 }, async () => {
  const b = await chromium.launch();
  try {
    const p = await open(b, { ...BASE, smallest: '3', flow: WELCH });
    await p.locator('#plan select[aria-label="What the ± is"]').selectOption('none');   /* "Not marked, or not sure" is chosen on purpose, never preselected */
    await p.locator('#plan [data-paper="mean"]').fill('20'); await p.locator('#plan [data-paper="se"]').fill('1.5'); await p.locator('#plan [data-paper="n"]').fill('16');
    await p.locator('#plan [data-paper="n"]').blur();
    await p.locator('#plan [data-act="paper-use"]').waitFor();
    const said = await p.locator('#plan .pdpaper').innerText();
    assert.match(said, /Spread found: 6/); assert.match(said, /7\.238/);
    await shot(p, 'paper-card');
    await p.locator('#plan [data-act="paper-use"]').click();
    await settled(p);
    const lossIn = p.locator('#plan .sz[data-key="lossPct"]'); await lossIn.fill('10'); await lossIn.blur();
    await p.waitForFunction(() => /start with \d+ plants per group/.test(document.querySelector('#plan .szsay').textContent));
    await p.locator('#plan [data-act="use-needed"]').click();
    const a = await ans(p);
    assert.equal(a.sd, '7.238'); assert.equal(a.sizing.sdSource.form, 'pm_unmarked'); assert.ok(Math.abs(a.sizing.sdSource.sd - 6) < 1e-9); assert.equal(a.sizing.sdSource.browne, true);
    assert.equal(a.sizing.loss, 0.1); assert.deepEqual(a.sizing.assumes.find(x => x.id === 'sd').value, 7.238); assert.equal(a.sizing.perGroupFinal, Math.ceil(a.sizing.perGroup / 0.9 - 1e-9)); assert.equal(a.n, String(a.sizing.perGroupFinal));
    const lines = await p.evaluate(() => window.TallyPlanSeal.items(window.TallyProjects.project(window.pid)).map(x => x.join(': ')).join('\n'));
    assert.match(lines, /Allowing for losses: 10% expected/); assert.match(lines, /Spread \(SD\) from: 7\.238/);
    assert.deepEqual(p.errors, []);
  } finally { await b.close(); }
});

test('Not sure about the spread and the difference ends in a table, a marked value, and the seal says convention', { skip: !chromium && 'playwright not installed', timeout: 240000 }, async () => {
  const b = await chromium.launch();
  try {
    const p = await open(b, { ...BASE, smallest: '?', flow: WELCH }, true);
    await p.locator('#plan [data-act="ns-spread"]').click();
    await p.locator('#plan [data-act="use-convention"]').waitFor();
    assert.equal(await p.locator('#plan [data-pick]').count(), 4); assert.match(await p.locator('#plan .szconv').innerText(), /convention, not your field's evidence/);
    assert.match(await p.locator('#plan .szconv tr.szmk').innerText(), /^0\.5\s+64\b/); assert.match(await p.locator('#plan .szconv thead').innerText(), /\(SD\)/);
    await p.locator('#plan .szconv').scrollIntoViewIfNeeded(); await shot(p, 'not-sure-table');
    await p.locator('#plan [data-act="use-convention"]').click(); await settled(p);
    const lossLink = p.locator('#plan [data-act="ns-loss"]'); await lossLink.click(); await settled(p);
    await p.locator('#plan [data-act="use-needed"]').click();
    const a = await ans(p);
    assert.equal(a.smallest, '0.5'); assert.equal(a.standardised, true); assert.equal(a.sizing.convention.what, 'd'); assert.equal(a.sizing.convention.value, 0.5);
    assert.equal(a.sizing.perGroup, 64); assert.equal(a.sizing.perGroupFinal, 72); assert.equal(a.sizing.loss, 0.1);
    const lines = await p.evaluate(() => window.TallyPlanSeal.items(window.TallyProjects.project(window.pid)).map(x => x.join(': ')).join('\n'));
    assert.match(lines, /Convention used: d 0\.5/); assert.match(lines, /Allowing for losses: 10% expected: start with 72 per group \(64 needed\)/);
    assert.deepEqual(p.errors, []);
  } finally { await b.close(); }
});

test('whole holders: holders are counted for a yes or no outcome, with the design effect and at least four a group', { skip: !chromium && 'playwright not installed', timeout: 240000 }, async () => {
  const b = await chromium.launch();
  try {
    const p = await open(b, { ...BASE, share: 'yes', whole: 'yes', per: '25', icc: '0.05', unit: 'Flowered (%)', p1: '30', smallest: '20', flow: flow('fisher', "Fisher's exact test") });
    await settled(p);
    const t = (await p.locator('#plan .szsay span').innerText()).replace(/\s+/g, ' ');
    assert.match(t, /10 cages per group/);   // 103 per group x design effect 2.2 / 25 = 10 (engine samplesize-l2 reference)
    await p.locator('#plan .btn.primary.big').first().click();
    const a = await ans(p);
    assert.equal(a.sizing.unit, 'holders'); assert.ok(a.sizing.assumes.some(x => /design_effect/.test(x.id) && typeof x.label === 'string')); assert.equal(a.sizing.perGroup, 10);
    assert.deepEqual(p.errors, []);
  } finally { await b.close(); }
});
