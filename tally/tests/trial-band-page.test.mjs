// The trial's comment band in the built page (job trial-comment-move, 1 Dec 2026), in Chromium at 1366 x 768 and 1920 x 1080:
// it shows on every Tally screen in the trial build and on none in the version 1 build (window.TALLY_TRIAL); it covers no content
// (the shown screen ends above it); a typed comment is kept; Save results gives one file that holds the comment of every screen,
// those outside the questions keyed "tally:<screen>". Run from tally/ after a build: node --test tests/trial-band-page.test.mjs
// Pictures: SHOTS=<folder> (band-question-<w>.png, band-result-<w>.png).
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
let chromium = null;
try { chromium = createRequire(import.meta.url)('playwright').chromium; } catch { /* no browser here */ }
const SHOTS = process.env.SHOTS || '';
const VIEWS = ['home', 'plan', 'questions', 'data', 'analyse', 'result', 'figures', 'report', 'learn'];
const SIZES = [[1366, 768], [1920, 1080]];
async function open(b, size, trial) {
  const p = await b.newPage({ viewport: { width: size[0], height: size[1] }, acceptDownloads: true });
  if (trial) await p.addInitScript(() => { window.TALLY_TRIAL = true; });
  await p.goto(pathToFileURL(path.join(here, '..', 'Tally.html')).href);
  await p.evaluate(() => { const pr = window.TallyProjects.addProject('Band', null); window.TallyShell.openProject(pr.id, 'data'); });
  return p;
}
const geom = p => p.evaluate(() => {
  const band = document.getElementById('band'), r = band ? band.getBoundingClientRect() : null;
  const v = [...document.querySelectorAll('section.view')].find(e => !e.hidden), vr = v ? v.getBoundingClientRect() : null;
  return { band: r && r.width > 0 ? { l: r.left, t: r.top, b: r.bottom, r: r.right } : null, view: vr && { b: vr.bottom, id: v.id }, h: innerHeight, w: innerWidth };
});
for (const size of SIZES) {
  test(`trial build ${size.join('x')}: the band shows on every screen and covers no content`, { skip: !chromium && 'no browser here' }, async () => {
    const b = await chromium.launch(), p = await open(b, size, true);
    for (const v of VIEWS) {
      await p.evaluate(v => window.TallyApp.show(v), v); await p.waitForTimeout(80);   // the room kept under the screen follows the band's height one frame later
      const g = await geom(p);
      assert.ok(g.band, v + ': the band is shown');
      assert.ok(g.band.l <= 1 && g.band.b >= g.h - 1, v + ': at the bottom left');
      assert.ok(g.view && g.view.b <= g.band.t + 1, `${v}: the screen ends above the band (${g.view && g.view.b} vs ${g.band.t})`);
      assert.equal(await p.evaluate(() => document.getElementById('note').dataset.id), v === 'questions' ? await p.evaluate(() => document.getElementById('note-id').textContent) : 'tally:' + v, v + ': the comment is keyed to the screen');
    }
    await p.click('#tband-more'); await p.evaluate(() => window.TallyApp.show('result')); await p.waitForTimeout(80);
    const g = await geom(p);
    assert.ok(g.view.b <= g.band.t + 1, 'opened, the band still covers nothing');
    assert.ok(await p.isVisible('#tband-copy'), 'Copy all is in the opened band');
    await b.close();
  });
}
test('version 1 build: no band on any screen', { skip: !chromium && 'no browser here' }, async () => {
  const b = await chromium.launch(), p = await open(b, SIZES[0], false);
  for (const v of VIEWS) { await p.evaluate(v => window.TallyApp.show(v), v); assert.equal((await geom(p)).band, null, v); }
  await b.close();
});
test('a typed comment is kept and Copy all gives one text with every screen\'s comment and each test run', { skip: !chromium && 'no browser here' }, async () => {
  const b = await chromium.launch(), p = await open(b, SIZES[0], true);
  await p.evaluate(() => { window.__copied = ''; Object.defineProperty(navigator, 'clipboard', { value: { writeText: t => { window.__copied = t; return Promise.resolve(); } }, configurable: true });
    window.TallyProjects.project().runs = [{ at: '2026-12-01T10:00:00.000Z', test: 'welch', name: 'Welch t test', p: 0.031, dataSha: 'abc123', planSha: null }]; });
  await p.evaluate(() => window.TallyApp.show('result')); await p.fill('#note', 'result words, "quoted"');
  await p.evaluate(() => window.TallyApp.show('report')); await p.fill('#note', 'report words');
  await p.evaluate(() => window.TallyApp.show('questions')); await p.fill('#note', 'question words');
  await p.evaluate(() => window.TallyApp.show('result'));
  assert.equal(await p.inputValue('#note'), 'result words, "quoted"', 'a screen shows its own comment again');
  assert.match(await p.textContent('#copy-msg'), /^Copy all, then email it to tallytrial@oscail\.app\. Your raw data have not been included, unless you choose to include them\.$/);
  await p.click('#tband-more');
  assert.equal(await p.isVisible('#save-res'), false, 'no file is saved');
  await p.click('#tband-copy'); await p.waitForFunction(() => window.__copied);
  const text = await p.evaluate(() => window.__copied);
  for (const w of ['tally:result', 'result words, ""quoted""', 'tally:report', 'report words', 'question words', 'Welch t test (welch)', 'Tally 1.0.0-beta.1', 'engine 1.0.0-beta.1', 'project Band', 'experiment Band', 'data fingerprint abc123', '2026-12-01']) assert.ok(text.includes(w), 'the text holds ' + w);
  assert.equal(text.split('\r\n').filter(l => l.startsWith('participant')).length, 1, 'one text, one header');
  await b.close();
});
test('pictures', { skip: !SHOTS || (!chromium && 'no browser here') }, async () => {
  fs.mkdirSync(SHOTS, { recursive: true });
  const b = await chromium.launch();
  for (const size of SIZES) {
    const p = await open(b, size, true);
    await p.evaluate(() => { window.TallyApp.show('questions'); }); await p.waitForTimeout(400);
    await p.fill('#note', 'The word "unit" is unclear here.');
    await p.screenshot({ path: path.join(SHOTS, `band-question-${size[0]}.png`) });
    await p.evaluate(() => window.TallyApp.show('result')); await p.waitForTimeout(300);
    await p.click('#tband-more');
    await p.screenshot({ path: path.join(SHOTS, `band-result-${size[0]}.png`) });
  }
  await b.close();
});
