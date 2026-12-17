// Job learn-engine (2 Dec 2026): Learn says it in plain words when the engine refuses (no_spread, fewer_than_2_units), shows the
// Mann-Whitney message in its readout, shows a plain sentence when the engine is not there, and drops a queued open of a lesson
// when the user has opened another one. The engine's answers are stubbed in the page for the refusals.
// Run from tally/: node build.mjs && node --test tests/learn-polish-page.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { openPage, openLesson } from './learn-harness.mjs';

let page;
before(async () => { page = await openPage(); });
test.after(async () => { if (page) await page.b.close(); });
const text = p => p.evaluate(() => document.querySelector('#learn').innerText.replace(/\s+/g, ' '));

test('refusals are plain sentences, in the Welch row and in the Mann-Whitney row', async () => {
  const { p } = page;
  await p.evaluate(() => { const A = window.TallyEngineA; window.__keep = { welch: A.welch, mannwhitney: A.mannwhitney };
    A.welch = () => ({ ok: false, reason: 'no_spread' }); A.mannwhitney = () => ({ ok: false, reason: 'fewer_than_2_units' }); });
  await openLesson(p, 'param');
  const t = await text(p);
  assert.match(t, /Every value is the same, so there is nothing to compare\./);
  assert.match(t, /Each group needs at least 2 values\./);
  assert.doesNotMatch(t, /no spread|fewer than 2 units|NaN/);
  await p.evaluate(() => { Object.assign(window.TallyEngineA, window.__keep); });
});
test('a queued open is dropped when another lesson was opened meanwhile', async () => {
  const { p } = page;
  const shown = await p.evaluate(async () => {
    const A = window.TallyEngineA; window.TallyEngineA = null; window.__opened = [];
    const was = window.TallyApp.lessonOpened; window.TallyApp.lessonOpened = id => { window.__opened.push(id); if (was) was(id); };
    window.TallyApp.openLesson('generate'); window.TallyApp.openLesson('pictures');   // both queue
    window.TallyEngineA = A;
    await new Promise(r => setTimeout(r, 300));
    return document.querySelector('#learn article.lesson h2') && document.querySelector('#learn article.lesson h2').textContent;
  });
  const titles = await p.evaluate(() => [...document.querySelectorAll('#learn nav [aria-current="true"]')].map(b => b.dataset.id));
  assert.deepEqual(titles, ['pictures'], `opened ${shown}`);
  assert.deepEqual(await p.evaluate(() => window.__opened), ['pictures'], 'the first queued open is dropped');
});
test('without the engine a plain sentence stands in for a blank page', async () => {
  const { p } = page;
  const t = await p.evaluate(async () => {
    const A = window.TallyEngineA; window.TallyEngineA = null;
    window.TallyApp.openLesson('generate'); await new Promise(r => setTimeout(r, 300));
    const out = document.querySelector('#learn').innerText; window.TallyEngineA = A; return out;
  });
  assert.match(t, /statistics engine could not be loaded/);
  assert.deepEqual(page.errors, []);
});
