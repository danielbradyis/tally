// Trial road row 16 (1 Dec 2026), in the built page: a test picked from the list that is not Tally's choice gets one plain note on the
// Result page and in the report and the Word file, which the user can remove. Daniel's words (docs/jobs/weaker-note/WORDS.md):
//   22 Nov  "we just print ... that this is not the most appropriate test ... but the user can remove that if they want to. So if they export it as Word, they can also remove that."
//   30 Nov  (Q205) no red line in the figures, the Result page or the report about the user's own choices
// Run from tally/: node build.mjs && node --test tests/weaker-note-page.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { chromium, SHEETS, openResult, text } from './browse-helpers.mjs';

const require = createRequire(import.meta.url);
const L = require('../source/web/test-list.js');
const NOTE = "Tally would have chosen Welch's t-test. Why: Two groups of different plants, measured as numbers.";
const SHOT = process.env.WEAKER_SHOT || '';

test('weakerNote: what Tally would have chosen and why, from the list\'s own line; nothing when there was no choice', () => {
  const tr = (s, v) => String(s).replace(/\{(\w+)\}/g, (m, k) => (v && v[k] !== undefined ? v[k] : m));
  assert.equal(L.weakerNote('welch', "Welch's t-test", { many: 'plants' }, tr), NOTE);
  assert.equal(L.weakerNote('', '', {}, tr), '');
  assert.equal(L.weakerNote('nosuchtest', 'x', {}, tr), '');
  assert.match(L.weakerNote('welchanova', 'Welch\'s ANOVA', { many: 'mice', k: 3 }, tr), /3 groups of different mice/);
});

test('a test picked from the list: the note shows, is not red, goes in the report and the Word file, and goes when removed', { skip: !chromium && 'playwright not installed', timeout: 240000 }, async () => {
  const b = await chromium.launch();
  try {
    const p = await openResult(b, SHEETS.plants, { id: 'welch' });
    await p.waitForSelector('#result .tests');
    /* Tally's own choice: no note */
    await p.click('#result .trow >> nth=0'); await p.click('#result .btn.primary'); await p.waitForSelector('#result .rcols');
    assert.equal(await p.locator('#result .weakernote').count(), 0, 'Tally\'s own choice has no note');
    await p.click('#result .lnk >> text="Run again"');
    await p.locator('#result .trow', { hasText: 'Mann-Whitney test' }).click();
    await p.click('#result .btn.primary'); await p.waitForSelector('#result .rcols');
    const n = p.locator('#result .weakernote');
    assert.equal(await n.count(), 1);
    assert.equal(await n.locator('span').textContent(), NOTE);
    const colours = await p.evaluate(() => { const red = getComputedStyle(document.body).getPropertyValue('--nl-red').trim(), pr = document.createElement('i'); pr.style.color = red; document.body.append(pr);
      const w = getComputedStyle(pr).color, s = document.querySelector('#result .weakernote span'); return { red: w, note: getComputedStyle(s).color, ink: getComputedStyle(document.querySelector('#result .rtext p')).color, size: getComputedStyle(s).fontSize, width: getComputedStyle(document.querySelector('#result .weakernote')).maxWidth }; });
    assert.notEqual(colours.note, colours.red, 'not red (Q205)');
    const grey = await p.evaluate(() => { const g = document.createElement('i'); g.style.color = getComputedStyle(document.body).getPropertyValue('--nl-grey').trim(); document.body.append(g); return getComputedStyle(g).color; });
    assert.equal(colours.note, grey, 'the note is plain grey (Daniel, 1 Dec, Q230)');
    assert.equal(await p.evaluate(() => /--weaker-note-colour/.test([...document.styleSheets].flatMap(s => [...s.cssRules]).map(r => r.cssText).join(''))), true, 'colour, size and width come from one set of variables');
    if (SHOT) { await p.setViewportSize({ width: 1366, height: 768 }); await p.screenshot({ path: SHOT }); await p.setViewportSize({ width: 1366, height: 900 }); }
    /* the report and the Word file say it */
    await p.evaluate(() => TallyApp.show('report'));
    await p.waitForFunction(() => /Methods/.test(document.querySelector('#report').innerText), null, { timeout: 20000 });
    assert.equal(((await text(p, '#report')).match(/Tally would have chosen Welch's t-test\. Why: /g) || []).length, 1);
    await p.waitForSelector('#report .rp-report', { timeout: 60000 }); await p.click('#report button:has-text("Export")');
    await p.waitForSelector('#report .a4page.on', { timeout: 60000 });
    const word = async () => { const [dl] = await Promise.all([p.waitForEvent('download', { timeout: 60000 }), p.click('#report button:has-text("Word (.docx)")')]);
      const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'wk-')), 'r.docx'); await dl.saveAs(f); return execFileSync('unzip', ['-p', f, 'word/document.xml'], { maxBuffer: 1 << 26 }).toString(); };
    assert.match(await word(), /Tally would have chosen Welch&apos;s t-test\. Why: /, 'in the Word file');
    /* removed: gone from the page, and from the report and the Word file */
    await p.evaluate(() => TallyApp.show('result'));
    await p.click('#result [data-weaker-remove]');
    assert.equal(await p.locator('#result .weakernote').count(), 0, 'gone when removed');
    await p.evaluate(() => TallyApp.show('data')); await p.evaluate(() => TallyApp.show('result'));
    assert.equal(await p.locator('#result .weakernote').count(), 0, 'stays removed');
    await p.evaluate(() => TallyApp.show('report'));
    await p.waitForFunction(() => /Methods/.test(document.querySelector('#report').innerText), null, { timeout: 20000 });
    assert.doesNotMatch(await text(p, '#report'), /Tally would have chosen/);
    assert.match(await text(p, '#report'), /The test was picked from the list of all tests/, 'the one plain line of the report stays');
    if (!(await p.locator('#report button:has-text("Word (.docx)")').count())) { await p.waitForSelector('#report .rp-report', { timeout: 60000 }); await p.click('#report button:has-text("Export")'); }
    await p.waitForSelector('#report .a4page.on', { timeout: 60000 });
    assert.doesNotMatch(await word(), /Tally would have chosen/);
    assert.deepEqual(p.errors, []);
  } finally { await b.close(); }
});

test('the names in the note are text, never markup', { skip: !chromium && 'playwright not installed', timeout: 240000 }, async () => {
  const b = await chromium.launch();
  try {
    const p = await openResult(b, SHEETS.plants, { id: 'welch' });
    await p.waitForSelector('#result .tests');
    await p.locator('#result .trow', { hasText: 'Mann-Whitney test' }).click();
    await p.click('#result .btn.primary'); await p.waitForSelector('#result .rcols');
    await p.evaluate(() => { TallyProjects.project().result.tallysChoice.name = '<img src=x onerror="window.__x=1"><b>Bold</b>'; TallyApp.show('data'); TallyApp.show('result'); });
    await p.waitForSelector('#result .weakernote');
    assert.equal(await p.locator('#result .weakernote img, #result .weakernote b').count(), 0, 'no element made from the text');
    assert.equal(await p.evaluate(() => window.__x), undefined);
    assert.match(await p.locator('#result .weakernote span').textContent(), /Welch's t-test|<img/);
  } finally { await b.close(); }
});
