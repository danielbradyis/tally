// Job learn-engine, added step (1 Dec 2026): Learn links to the test explainers of lessons.json ("tests"), nothing copied. Every
// lesson lists the tests it teaches; every test is in the browse list; every link opens the explainer of that test, with the
// words of lessons.json. LEARN_SHOT=<folder> saves a screenshot of one explainer.
// Run from tally/: node build.mjs && node --test tests/learn-explainers-page.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { openPage, openLesson } from './learn-harness.mjs';

const L = JSON.parse(readFileSync(new URL('../source/web/lessons.json', import.meta.url), 'utf8'));
const ids = Object.keys(L.tests), lessonIds = L.lessons.map(l => l.id);
let page;
before(async () => { page = await openPage(); });
test.after(async () => { if (page) await page.b.close(); });

const heading = p => p.evaluate(() => { const a = document.querySelector('#learn article.lesson'); return { test: a.dataset.test || null, h2: (a.querySelector('h2') || {}).textContent, text: a.innerText }; });

test('every explainer names a lesson that exists', () => {
  for (const id of ids) assert.ok(lessonIds.includes(L.tests[id].lesson), `${id} names lesson ${L.tests[id].lesson}`);
});
test('each lesson lists exactly the tests that name it, and each link opens that explainer', { timeout: 120000 }, async () => {
  const { p } = page;
  for (const lid of lessonIds) {
    const want = ids.filter(t => L.tests[t].lesson === lid);
    await openLesson(p, lid);
    const links = p.locator('#learn article.lesson section.try:has(h3:text-is("Tests this lesson teaches")) button');
    assert.deepEqual(await links.allInnerTexts(), want.map(t => L.tests[t].name), lid);
    for (let i = 0; i < want.length; i++) {
      await openLesson(p, lid);
      await links.nth(i).click();
      const h = await heading(p);
      assert.equal(h.test, want[i]); assert.equal(h.h2, L.tests[want[i]].name);
      assert.ok(h.text.includes(L.tests[want[i]].answers.slice(0, 40)), 'the answers line of lessons.json is shown');
    }
  }
  assert.deepEqual(page.errors, []);
});
test('the browse list has every test once and each entry opens its explainer; the lesson link goes back', { timeout: 120000 }, async () => {
  const { p } = page;
  await openLesson(p, 'generate');
  await p.getByRole('button', { name: /Test explainers/ }).click();
  const names = await p.locator('#learn article.tests ul button').allInnerTexts();
  assert.deepEqual([...names].sort(), ids.map(t => L.tests[t].name).sort());
  for (const t of ids) {
    await p.getByRole('button', { name: /Test explainers/ }).click();
    await p.locator('#learn article.tests ul button', { hasText: new RegExp('^' + L.tests[t].name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$') }).click();
    const h = await heading(p);
    assert.equal(h.test, t); assert.equal(h.h2, L.tests[t].name);
    if (process.env.LEARN_SHOT && t === 'welch') await p.screenshot({ path: process.env.LEARN_SHOT + '/learn-test-explainer-welch-1366x768.png' });
  }
  await p.getByRole('button', { name: /^Lesson: /, exact: false }).click();
  assert.match((await heading(p)).h2, new RegExp(L.lessons.find(l => l.id === L.tests[ids[ids.length - 1]].lesson).title.slice(0, 10)));
  assert.deepEqual(page.errors, []);
});
