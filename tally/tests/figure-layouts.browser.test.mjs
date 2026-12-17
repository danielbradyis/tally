// Job figure-layouts-build (1 Dec 2026), in the real Tally page: the Result figure opens four layouts, the choice and
// a Figures-page edit are kept with the project through a reload and reach the report. Builds Tally.html first; skipped
// without Playwright. Screenshots (1366x768 and 1920x1080) go to docs/jobs/figure-layouts-build/.
// MIT License, Copyright (c) 2026 Daniel Brady.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

let chromium = null;
for (const from of [import.meta.url, '/opt/node-tools/x.js']) { try { ({ chromium } = createRequire(from)('playwright')); break; } catch { /* next */ } }
const tally = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const shots = path.join(tally, 'docs', 'jobs', 'figure-layouts-build');
const CSV = ['Plant,Treatment,Batch,Height (cm)', 'P1,Control,A,10.1', 'P2,Control,A,10.9', 'P3,Control,B,9.8', 'P4,Control,B,11.2', 'P5,Control,A,10.4', 'P6,Control,B,10.2',
  'P7,Fertiliser,A,12.9', 'P8,Fertiliser,A,13.8', 'P9,Fertiliser,B,12.2', 'P10,Fertiliser,B,13.1', 'P11,Fertiliser,A,12.5', 'P12,Fertiliser,B,13.0'].join('\n');

test('Tally.html: layouts on the Result figure, kept after a reload, in the report; a Figures edit too', { skip: chromium ? false : 'Playwright is not installed', timeout: 300000 }, async () => {
  execFileSync(process.execPath, [path.join(tally, 'build.mjs')], { stdio: 'ignore', cwd: tally });
  const b = await chromium.launch();
  try {
    const ctx = await b.newContext({ viewport: { width: 1366, height: 768 } }), p = await ctx.newPage(), errors = [];
    p.on('pageerror', e => errors.push(String(e))); p.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    await p.goto(pathToFileURL(path.join(tally, 'Tally.html')).href);
    const id = await p.evaluate(csv => { const P = window.TallyProjects, pr = P.addProject('Plants', null);
      pr.sheet = { csv, meta: { cols: [{ what: 'one plant', holds: 'Animal code' }, { what: 'treatment', holds: 'Group' }, { what: 'batch', holds: 'Group' }, { what: 'height', holds: 'Measurement', unit: 'centimetre (cm)' }], marks: {} }, complete: true };
      pr.plan.answers = { measure: 'Height' }; P.save(); return pr.id; }, CSV);
    const open = async page => { await p.locator(`[data-project="${id}"]`).first().click(); await p.locator('#home .projpage a.c-experiment').first().click(); await p.locator(`#rail .nv:has-text("${page}")`).click(); };
    await p.reload(); await open('Result');
    await p.locator('#result .acard').click();
    await p.locator('#result button:has-text("Run test")').click();
    await p.locator('#result .rcols').waitFor({ timeout: 20000 });
    const own = await p.locator('#result .rfig svg').first().innerHTML();
    /* A: four layouts, the test's own marked */
    await p.locator('#result .figbtn').click();
    assert.deepEqual(await p.locator('#result .flc').evaluateAll(n => n.map(x => x.dataset.layout)), ['group', 'second', 'groupSecond', 'secondGroup']);
    assert.equal(await p.locator('#result .flc.on').getAttribute('data-layout'), 'group');
    await p.screenshot({ path: path.join(shots, 'popup-1366x768.png') });
    await p.setViewportSize({ width: 1920, height: 1080 }); await p.screenshot({ path: path.join(shots, 'popup-1920x1080.png') });
    await p.setViewportSize({ width: 1366, height: 768 });
    await p.locator('#result .flc[data-layout="groupSecond"]').click();
    assert.equal(await p.locator('#result .flpop').count(), 0, 'the pop-up closes');
    const chosen = await p.locator('#result .rfig svg').first().innerHTML();
    assert.notEqual(chosen, own, 'choosing changes the Result figure');
    assert.match(await p.locator('#result .rfig').first().textContent(), /Treatment and Batch/);
    await p.screenshot({ path: path.join(shots, 'result-chosen-1366x768.png') });
    /* the Escape key closes the pop-up and changes nothing */
    await p.locator('#result .figbtn').click(); await p.keyboard.press('Escape');
    assert.equal(await p.locator('#result .flpop').count(), 0);
    /* B: after a reload the choice is still there, and the report draws it */
    await p.reload(); await open('Result');
    assert.equal(await p.locator('#result .rfig svg').first().innerHTML(), chosen, 'the layout is kept with the project');
    await p.locator('#rail .nv:has-text("Report")').click();
    await p.locator('#report .svgbox svg').first().waitFor({ timeout: 30000 });
    const reportLayout = await p.locator('#report .svgbox svg').first().innerHTML();
    assert.ok(reportLayout.includes('Fertiliser'), 'the report figure is drawn');
    assert.match(await p.locator('#report figcaption').first().textContent(), /Treatment and Batch/);
    /* a Figures-page edit is kept and the report draws it */
    await p.locator('#rail .nv:has-text("Figures")').click();
    await p.locator('#figures .fig svg.g').waitFor({ timeout: 10000 });
    await p.click('#figures .tabs >> text=Axes');
    const start = p.locator('#figures [aria-label="Axis start"]').first();
    await start.fill('5'); await start.press('Enter');
    await p.waitForTimeout(400);
    const fig = await p.locator('#figures .fig svg.g').first().innerHTML();
    await p.reload(); await open('Figures');
    await p.locator('#figures .fig svg.g').waitFor({ timeout: 10000 });
    await p.click('#figures .tabs >> text=Axes');
    assert.equal(await p.locator('#figures [aria-label="Axis start"]').first().inputValue(), '5', 'the edit is kept with the project');
    await p.locator('#rail .nv:has-text("Report")').click();
    await p.locator('#report .svgbox svg').first().waitFor({ timeout: 30000 });
    const reportEdit = await p.locator('#report .svgbox svg').first().innerHTML();
    assert.notEqual(reportEdit, reportLayout, 'the edit changes the report');
    const words = svg => [...svg.matchAll(/<text[^>]*>([^<]*)</g)].map(m => m[1]).join('|');
    assert.equal(words(reportEdit), words(fig), 'the report draws the Figures page figure');
    assert.ok(words(reportEdit).includes('|6|'), 'the axis starts where the person put it, not at the report default');
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});
