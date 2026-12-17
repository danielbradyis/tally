// Job ux-dockable-panel-fix (10 Dec 2026), the built trial page in Chromium at 1366 x 768: the side panel docks left or right by one
// icon button with one fixed name; the suggestion box moves by keyboard (arrows 16 px, Shift 64 px, Home back to its own place), stays
// inside the window after a resize and after a kept place is restored, by default covers neither the docked panel nor its buttons, and
// closes on Esc with focus back on the Suggestion button; the dock side is kept after a reload.
// Run from tally/ after node build.mjs: node --test tests/dock-suggest-page.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dashFirst } from './start-dashboard.mjs';
const here = path.dirname(fileURLToPath(import.meta.url));
let chromium = null;
try { chromium = createRequire(import.meta.url)('playwright').chromium; } catch { /* no browser here */ }
const PAGE = pathToFileURL(path.join(here, '..', 'Tally.html')).href;
const CSV = 'Plant,Group,Height (cm)\n' + [10.1, 11.2, 9.8, 10.9, 10.4, 12.5, 13.1, 12.2, 13.8, 12.9].map((v, i) => 'P' + (i + 1) + ',' + (i < 5 ? 'Control' : 'Fertiliser') + ',' + v).join('\n') + '\n';

async function load(p) {
  await p.setInputFiles('#fileIn', { name: 'data.csv', mimeType: 'text/csv', buffer: Buffer.from(CSV) });
  await p.waitForFunction(() => !document.getElementById('msg').hidden, null, { timeout: 20000 });
  await p.evaluate(() => document.querySelector('#rpanel [data-act="confirm"]')?.click()); await p.waitForTimeout(300);
  await p.evaluate(() => window.TallyQuick.guide(true)); await p.waitForTimeout(300);
}
async function open(b) {
  const ctx = await b.newContext({ viewport: { width: 1366, height: 768 } });
  await ctx.addInitScript(() => { window.TALLY_TRIAL = true; window.TALLY_FIELD_QUESTION = true; window.TALLY_LABELS_MORE = true; });
  const p = await ctx.newPage(); p.errors = []; p.on('pageerror', e => p.errors.push(String(e)));
  await (await dashFirst(p)).goto(PAGE); await load(p);
  return { ctx, p };
}
const band = p => p.evaluate(() => { const r = document.querySelector('.tband').getBoundingClientRect(); return { l: Math.round(r.left), t: Math.round(r.top), r: Math.round(r.right), b: Math.round(r.bottom), w: innerWidth, h: innerHeight }; });
const inside = x => x.l >= 0 && x.t >= 0 && x.r <= x.w && x.b <= x.h;
/* the box against the panel and every button in it: the names of whatever it covers */
const covers = p => p.evaluate(() => {
  const r = document.querySelector('.tband').getBoundingClientRect(), hit = e => { const q = e.getBoundingClientRect(); return q.width && q.height && q.left < r.right && q.right > r.left && q.top < r.bottom && q.bottom > r.top; };
  const P = document.getElementById('rpanel');
  return [P, ...P.querySelectorAll('button')].filter(hit).map(e => e.id || e.textContent.trim() || e.getAttribute('aria-label'));
});

test('dock button: one icon, one fixed name, no pressed state; side kept after a reload', { skip: !chromium }, async () => {
  const b = await chromium.launch();
  try {
    const { p } = await open(b);
    const side = () => p.evaluate(() => { const e = document.querySelector('#rpanel .rp-side'); return { name: e.getAttribute('aria-label'), pressed: e.getAttribute('aria-pressed'), svg: !!e.querySelector('svg'), text: e.textContent.trim(), left: document.body.classList.contains('rp-left'), row: [...document.querySelectorAll('#rpanel .rp-swb, #rpanel .rp-ur, #rpanel .rp-side')].map(x => Math.round(x.getBoundingClientRect().top)) }; });
    let s = await side();
    assert.deepEqual([s.name, s.pressed, s.svg, s.text, s.left], ['Move panel to the left', null, true, '', false]);
    assert.equal(new Set(s.row).size, 1, 'switch, Undo, Redo and the dock button on one row: ' + s.row);
    await p.click('#rpanel .rp-side'); await p.waitForTimeout(300);
    s = await side();
    assert.deepEqual([s.name, s.pressed, s.left], ['Move panel to the right', null, true]);
    assert.equal(await p.evaluate(() => document.activeElement.classList.contains('rp-side')), true, 'focus stays on the dock button');
    await p.reload(); await load(p);
    s = await side();
    assert.deepEqual([s.name, s.left], ['Move panel to the right', true]);
    /* the Result pane's own dock button: the same drawing and the same fixed names */
    await p.evaluate(() => window.TallyQuick.guide(false)); await p.waitForTimeout(300);
    const q = await p.evaluate(() => { const e = document.querySelector('#qpane .qp-side'); return e && [e.getAttribute('aria-label'), e.getAttribute('aria-pressed'), !!e.querySelector('svg'), e.textContent.trim()]; });
    assert.deepEqual(q, ['Move panel to the right', null, true, '']);
    assert.deepEqual(p.errors, []);
  } finally { await b.close(); }
});

test('suggestion box: default place, keyboard move, Home, inside the window, Esc and focus', { skip: !chromium }, async () => {
  const b = await chromium.launch();
  try {
    const { ctx, p } = await open(b);
    /* collapsed and open, with the panel on either side: the box covers neither the panel nor its buttons */
    for (const left of [false, true]) {
      await p.evaluate(l => window.TallyPanel.setSide(l ? 'left' : 'right', true), left); await p.waitForTimeout(300);
      assert.deepEqual(await covers(p), [], 'collapsed, panel ' + (left ? 'left' : 'right'));
      const panelAt = () => p.evaluate(() => JSON.stringify(document.getElementById('rpanel').getBoundingClientRect()));
      const before = await panelAt();
      await p.click('.sugg'); await p.waitForTimeout(300);
      assert.deepEqual(await covers(p), [], 'open, panel ' + (left ? 'left' : 'right'));
      assert.equal(await panelAt(), before, 'opening the box does not shrink the panel');
      await p.keyboard.press('Escape'); await p.waitForTimeout(150);
    }
    /* the collapsed comment box shows its whole placeholder */
    const ph = await p.evaluate(() => { const t = document.querySelector('#note'), c = document.createElement('canvas').getContext('2d'), cs = getComputedStyle(t); c.font = cs.fontSize + ' ' + cs.fontFamily; return [c.measureText(t.placeholder).width, t.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight)]; });
    assert.ok(ph[0] <= ph[1], 'placeholder fits: ' + ph);

    await p.evaluate(() => window.TallyPanel.setSide('right', true)); await p.waitForTimeout(200);
    await p.click('.sugg'); await p.waitForTimeout(300);
    assert.equal(await p.evaluate(() => document.querySelector('.tband').classList.contains('sg-on')), true);
    /* Tab from the Suggestion button goes into the box; the move button is a real, named button */
    await p.focus('.sugg'); await p.keyboard.press('Tab');
    const mv = await p.evaluate(() => { const a = document.activeElement; return [a.tagName, a.className, a.getAttribute('aria-label'), a.tabIndex, !!a.closest('.sg-top')]; });
    assert.deepEqual(mv, ['BUTTON', 'tband-move', 'Move suggestion box', 0, true]);
    const home = await band(p);
    await p.keyboard.press('ArrowRight');   /* the first step also rounds the place to whole pixels */
    const one = await band(p);
    assert.ok(Math.abs(one.l - home.l - 16) <= 1 && Math.abs(one.t - home.t) <= 1, JSON.stringify([home, one]));
    await p.keyboard.press('ArrowRight'); await p.keyboard.press('Shift+ArrowUp');
    const moved = await band(p);
    assert.deepEqual([moved.l - one.l, moved.t - one.t], [16, -64]);
    assert.ok(await p.evaluate(() => localStorage.getItem('tally.tband.pos')), 'the place is kept');
    await p.keyboard.press('Home'); await p.waitForTimeout(100);
    assert.deepEqual(await band(p), home);
    assert.equal(await p.evaluate(() => localStorage.getItem('tally.tband.pos')), null);
    /* far to the bottom right, then a smaller window: still inside */
    for (let i = 0; i < 25; i++) await p.keyboard.press('Shift+ArrowRight');
    const far = await band(p);
    assert.ok(inside(far) && far.r > far.w - 20, JSON.stringify(far));
    await p.setViewportSize({ width: 900, height: 600 }); await p.waitForTimeout(300);
    assert.ok(inside(await band(p)), JSON.stringify(await band(p)));
    /* Esc in the box closes it, focus back on the Suggestion button */
    await p.focus('.sg-top .tband-move'); await p.keyboard.press('Escape'); await p.waitForTimeout(150);
    assert.deepEqual(await p.evaluate(() => [document.querySelector('.tband').classList.contains('sg-on'), document.activeElement.classList.contains('sugg')]), [false, true]);
    /* a kept place outside the window is brought back inside on load */
    await p.evaluate(() => localStorage.setItem('tally.tband.pos', JSON.stringify({ left: 5000, top: 5000 })));
    await p.reload(); await p.waitForTimeout(500);
    assert.ok(inside(await band(p)), JSON.stringify(await band(p)));
    assert.deepEqual(p.errors, []);
    await ctx.close();
  } finally { await b.close(); }
});
