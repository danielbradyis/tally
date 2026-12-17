// Job learn-engine step 4 (1 Dec 2026): each Learn lesson in a real browser (1366 x 768) on the main engine: open it, move a dot
// or a control, and the numbers change; no page error. LEARN_SHOT=<folder> also saves a screenshot of the lesson with a moved dot.
// Run from tally/: node build.mjs && node --test tests/learn-engine-page.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { IDS, openPage, openLesson, shown } from './learn-harness.mjs';

let page;
before(async () => { page = await openPage(); });
test.after(async () => { if (page) await page.b.close(); });

const text = p => p.evaluate(() => { const L = document.querySelector('#learn article.lesson'); return [...L.querySelectorAll('.readout')].map(n => n.innerText).join('|') + '#' + L.querySelector('.figure').innerHTML.length + L.querySelector('.figure').innerHTML.slice(0, 4000).replace(/\s+/g, ''); });
async function dragFirstDot(p) {
  const dot = p.locator('#learn article.lesson [data-drag]').first();
  const b = await dot.boundingBox();
  await dot.dispatchEvent('pointerdown');   /* the squares lie over the dots in Lesson 5: the press goes to the dot itself */
  await p.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await p.mouse.move(b.x + b.width / 2, b.y + b.height / 2 - 40, { steps: 5 }); await p.mouse.up();
}
const slide = (p, i) => p.evaluate(i => { const r = document.querySelectorAll('#learn article.lesson .controls input[type=range]')[i]; r.value = String(+r.value + (+r.max - +r.min) * 0.3 > +r.max ? +r.value - (+r.max - +r.min) * 0.3 : +r.value + (+r.max - +r.min) * 0.3); r.dispatchEvent(new Event('input', { bubbles: true })); }, i);
const click = (p, name) => p.getByRole('button', { name, exact: true }).click();
const MOVE = {
  generate: p => slide(p, 0), pictures: dragFirstDot, threed: p => slide(p, 0), param: dragFirstDot, squares: dragFirstDot,
  pvalue: p => click(p, 'Shuffle 100'), independence: p => click(p, 'New experiment'), normality: p => click(p, 'New sample'),
  variance: p => click(p, 'New example'), outliers: dragFirstDot,
};
for (const id of IDS) {
  test(`Learn lesson ${id}: open it, move a dot or a control, the numbers change`, { timeout: 60000 }, async () => {
    await page.p.setViewportSize({ width: 1366, height: 768 });
    await openLesson(page.p, id);
    const before = await text(page.p);
    await MOVE[id](page.p); await page.p.waitForTimeout(500);
    assert.notEqual(await text(page.p), before);
    if (process.env.LEARN_SHOT && id === 'param') await page.p.screenshot({ path: process.env.LEARN_SHOT + '/learn-param-moved-dot-1366x768.png' });
    assert.deepEqual(page.errors, []);
  });
}
