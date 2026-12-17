// Plan-novice L9 (10 Dec 2026): a plan with 3 or more groups is sized for the comparisons it will report (tally/QUESTIONS.md,
// "sizing 3+ groups when the analysis compares pairs"): every pair at alpha / m (86 per group for 3 groups, d 0.5, power 80%),
// each against one control by Dunnett, the overall F only when the analysis is the F test alone; the "Not sure" spread table and
// the paper card are on the page. References: engine/results/test/several-groups-pairwise-{ref.py,ref.txt}, dunnett-many-vs-control-ref.py.
// Run from tally/ after node build.mjs: node --test tests/plan-several-groups-page.test.mjs   (SHOTS=<folder> writes l9-several-groups.png)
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
const names = k => Array.from({ length: k }, (_, i) => 'G' + (i + 1));
const BASE = { ...FIX.answers, org: 'Plants', subject: 'plant', subjects: 'plants', measure: 'Height', unit: 'Height (cm)', goal: 'Does fertiliser change height?', power: '80', share: 'no', whole: 'no', per: '', smallest: '1' };
const flow = (id, k, extra = {}) => ({ ...FIX.answers.flow, choice: { ...FIX.answers.flow.choice, id, name: id, k, ...extra }, answers: { ...(FIX.answers.flow.answers || {}) } });
const PAIRS = { groups: names(3), flow: flow('anova', 3) };
const CONTROL = { groups: names(3), flow: flow('welchanova', 3, { follow: 'control', controlNamed: true }) };
const OVERALL = { groups: names(3), flow: flow('anova', 3, { follow: 'overall' }) };

async function open(b, ans) {
  const p = await (await b.newContext({ viewport: { width: 1366, height: 768 } })).newPage();
  p.errors = []; p.on('pageerror', e => p.errors.push(String(e)));
  await (await dashFirst(p)).goto(PAGE);
  await p.evaluate(({ run, answers }) => {
    const pr = window.TallyProjects.addProject('Size', null);
    localStorage.setItem('tally.questions.v1.p.' + pr.id, JSON.stringify(run));
    pr.plan.answers = answers; window.TallyProjects.save(); window.pid = pr.id;
    window.TallyShell.openProject(pr.id, 'plan');
  }, { run: JSON.parse(JSON.stringify(FIX.run)), answers: { ...BASE, ...ans } });
  await p.locator('#plan .sec[data-row="size"] .pen').first().click({ timeout: 15000 });
  return p;
}
const fill = async (p, key, v) => { const i = p.locator(`#plan .szp .sz[data-key="${key}"]`); await i.fill(v); await i.dispatchEvent('change'); };
const nOf = async (p, want) => {
  if (want !== undefined) await p.waitForFunction(w => { const x = document.querySelector('#plan [data-route-n]'); return x && x.dataset.routeN === String(w); }, want, { timeout: 30000 }).catch(() => {});
  else await p.locator('#plan [data-route-n]').waitFor({ timeout: 30000 });
  return Number(await p.locator('#plan [data-route-n]').getAttribute('data-route-n'));
};

test('every pair, 3 groups, d 0.5: 86 per group (alpha 0.05 / 3), the seal names the method', { skip: !chromium && 'playwright not installed', timeout: 120000 }, async () => {
  const b = await chromium.launch();
  try {
    const p = await open(b, PAIRS);
    await p.locator('#plan [data-route="anova"]').waitFor({ timeout: 15000 });
    assert.equal(await p.locator('#plan .szp .sz[data-key="difference"]').inputValue(), '1', 'the Plan\'s smallest difference');
    await fill(p, 'sd', '2'); await fill(p, 'loss', '0');
    assert.equal(await nOf(p, 86), 86, 'every pair at 0.05/3: 86 (several-groups-pairwise-ref.txt)');
    assert.match(await p.locator('#plan .szsay').innerText(), /Each of the 3 comparisons is made at 0\.05 divided by 3\./);
    if (SHOTS) await p.screenshot({ path: path.join(SHOTS, 'l9-several-groups.png') });
    await p.locator('#plan [data-act="route-use"]').click();
    const a = await p.evaluate(() => window.TallyProjects.project(window.pid).plan.answers);
    assert.equal(a.sizing.design, 'anova'); assert.equal(a.sizing.perGroup, 86); assert.equal(a.sizing.method, 'two_sample_t_each_pair');
    assert.deepEqual(p.errors, []);
  } finally { await b.close(); }
});

test('each against a control, 2 treatments, d 0.5: Dunnett (76 per group)', { skip: !chromium && 'playwright not installed', timeout: 120000 }, async () => {
  const b = await chromium.launch();
  try {
    const p = await open(b, CONTROL);
    await p.locator('#plan [data-route="many_vs_control"]').waitFor({ timeout: 15000 });
    await fill(p, 'sd', '2'); await fill(p, 'loss', '0');
    assert.equal(await nOf(p, 76), 76, 'Dunnett, 2 treatments, d 0.5, power 0.8: 76 (engine dunnettN; eachControlN, every treatment must differ, gives 79)');
    assert.deepEqual(p.errors, []);
  } finally { await b.close(); }
});

test('overall F only: anovaN from the entered difference and SD (79), never a typed f', { skip: !chromium && 'playwright not installed', timeout: 120000 }, async () => {
  const b = await chromium.launch();
  try {
    const p = await open(b, OVERALL);
    await p.locator('#plan [data-route="anova"]').waitFor({ timeout: 15000 });
    assert.equal(await p.locator('#plan .szp .sz[data-key="f"]').count(), 0, 'no typed f');
    await fill(p, 'sd', '2'); await fill(p, 'loss', '0');
    assert.equal(await nOf(p, 79), 79, 'anovaN means 0, 0.25, 0.5 (SD 1): 79 (several-groups-pairwise-engine.txt)');
    assert.doesNotMatch(await p.locator('#plan .szsay').innerText(), /comparisons is made/);
    assert.deepEqual(p.errors, []);
  } finally { await b.close(); }
});

test('"Not sure" on the spread shows the spread table for 3 groups; a row picked is used and recorded', { skip: !chromium && 'playwright not installed', timeout: 120000 }, async () => {
  const b = await chromium.launch();
  try {
    const p = await open(b, PAIRS);
    await p.locator('#plan [data-route="anova"]').waitFor({ timeout: 15000 });
    await fill(p, 'loss', '0');
    await p.locator('#plan [data-ns="sd"]').click();
    const t = p.locator('#plan .szconv table'); await t.waitFor({ timeout: 30000 });
    await p.waitForFunction(() => [...document.querySelectorAll('#plan .szconv tbody tr')].map(r => r.cells[1].textContent).join(',') === '23,86,190', null, { timeout: 30000 });
    assert.match(await t.locator('thead').innerText(), /\(cm\)/, 'the unit in the header row');
    assert.equal(await nOf(p, 86), 86, 'the marked planning value: SD twice the difference');
    await p.locator('#plan .szconv [data-pick="2"]').click();
    assert.equal(await nOf(p, 190), 190);
    await p.locator('#plan [data-act="route-use"]').click();
    const a = await p.evaluate(() => window.TallyProjects.project(window.pid).plan.answers);
    assert.equal(a.sizing.perGroup, 190); assert.equal(a.conventions.sd.value, 3); assert.equal(a.sizing.conventions.sd.value, 3);
    assert.deepEqual(p.errors, []);
  } finally { await b.close(); }
});

test('the paper card is on the page for 3 groups and its spread is used', { skip: !chromium && 'playwright not installed', timeout: 120000 }, async () => {
  const b = await chromium.launch();
  try {
    const p = await open(b, PAIRS);
    await p.locator('#plan [data-route="anova"] .pdpaper').waitFor({ timeout: 15000 });
    await fill(p, 'loss', '0');
    await p.locator('#plan .pdpaper select[aria-label="What the ± is"]').selectOption('sd');
    for (const [k, v] of [['mean', '10'], ['pm', '2'], ['n', '200']]) { const i = p.locator(`#plan .pdpaper .sz[data-key="${k}"]`); await i.fill(v); await i.evaluate(e => e.blur()); }
    await p.locator('#plan .pdpaper [data-act="paper-plain"]').filter({ hasText: 'Use 2 instead' }).waitFor({ timeout: 30000 });
    await p.locator('#plan .pdpaper [data-act="paper-plain"]').click();
    assert.equal(await p.locator('#plan .szp .sz[data-key="sd"]').inputValue(), '2');
    assert.equal(await nOf(p, 86), 86);
    await p.locator('#plan [data-act="route-use"]').click();
    const a = await p.evaluate(() => window.TallyProjects.project(window.pid).plan.answers);
    assert.equal(a.sdSource.form, 'sd'); assert.equal(a.sizing.sdSource.form, 'sd');
    assert.deepEqual(p.errors, []);
  } finally { await b.close(); }
});
