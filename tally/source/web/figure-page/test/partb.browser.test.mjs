// Part B in Chromium, on the figure page's own build (the silkworm example): click any part of a figure and its settings
// open beside it; Tab, Enter, Esc; double-click words to edit them in place with the format bar; the analysis's own
// words stay locked with one line saying so. Daniel, 5 Dec 2026 (design/raw/2026-12-05-daniel-yes-start-part-b-...):
// "click any part of a figure to edit it, double-click text to edit in place". MIT License, Copyright (c) 2026 Daniel Brady.
import { dashFirst } from '../../../../tests/start-dashboard.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { here } from './load.mjs';

let chromium = null;
for (const from of [import.meta.url, '/opt/node-tools/x.js']) { try { ({ chromium } = createRequire(from)('playwright')); break; } catch { /* next */ } }
execFileSync(process.execPath, [path.join(here, 'build.mjs')], { stdio: 'ignore' });
const url = pathToFileURL(path.join(here, 'figure-page.html')).href;
const skip = chromium ? false : 'Playwright is not installed';
async function open(hash = '') {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = []; p.on('pageerror', e => errors.push(String(e)));
  await (await dashFirst(p)).goto(url + hash);
  return { b, p, errors };
}
const ui = p => p.evaluate(() => { const u = window.figurePage.api.ui; return { el: u.el, tab: u.tab, axis: u.axis, hl: u.hl }; });
const A = '.stage [data-el="figure"][data-item="0"] ';
/* select characters a..b of the words being edited in place */
const pick = (p, sel, a, b) => p.evaluate(([sel, a, b]) => { const box = document.querySelector(sel), w = document.createTreeWalker(box, 4); let at = 0, A = null, B = null; for (let n = w.nextNode(); n; n = w.nextNode()) { const l = n.nodeValue.length; if (!A && a <= at + l) A = [n, a - at]; if (!B && b <= at + l) { B = [n, b - at]; break; } at += l; } const r = document.createRange(); r.setStart(...A); r.setEnd(...B); const s = getSelection(); s.removeAllRanges(); s.addRange(r); }, [sel, a, b]);

test('click any part: its tab opens with the row that changes it lit and in view, an outline round the part', { skip }, async () => {
  const { b, p, errors } = await open();
  try {
    const want = [['[data-el="y-title"] text', 'y-title', 'axes', 'y title'], ['[data-el="y-labels"] text', 'y-axis', 'axes', 'Range'], ['[data-el="x-labels"] text', 'x-labels', 'axes', 'Names in bold'],
      ['[data-el="pairs"] text', 'pairs', 'graph', 'P value brackets'], ['[data-el="interval"] path, [data-el="interval"] line', 'interval', 'graph', 'Show']];
    for (const [sel, kind, tab, row] of want) {
      await p.locator(A + sel).first().click({ force: true });
      const u = await ui(p);
      assert.ok(kind === 'interval' ? ['interval', 'summary'].includes(u.el.kind) : u.el.kind === kind, sel + ': ' + u.el.kind); assert.equal(u.tab, tab, sel);   // the mean's mark sits on its bracket: both open Error bars
      assert.equal(await p.getAttribute('.rp .form .hl', 'data-row'), row, sel);
      assert.equal(await p.locator('.selbox').count(), 1, 'one outline');
    }
    await p.locator('.stage [data-el="letter"] text').first().click({ force: true });
    assert.equal((await ui(p)).el.kind, 'letter');
    await p.click('.centre > .cap');
    /* changed 5 Dec 2026 on Daniel's words (polish raw file): "move the Caption toggle on Axes & Labels out from under the 'Axis break' heading into its own heading": the row is Show under the heading Caption */
    assert.deepEqual([(await ui(p)).el.kind, await p.getAttribute('.rp .form .hl', 'data-row')], ['caption', 'Show']);
    /* Esc and a click elsewhere let it go */
    await p.keyboard.press('Escape');
    assert.equal((await ui(p)).el, null);
    await p.locator(A + '[data-el="y-title"] text').click({ force: true });
    await p.mouse.click(700, 40);
    assert.equal((await ui(p)).el, null, 'a click elsewhere');
    assert.equal(await p.locator('.selbox').count(), 0);
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('keyboard: Tab goes through the parts, Enter takes you to the part\'s setting, Esc lets go', { skip }, async () => {
  const { b, p, errors } = await open();
  try {
    await p.focus('.stage .fig');
    const seen = [];
    for (let i = 0; i < 4; i++) { await p.keyboard.press('Tab'); seen.push((await ui(p)).el.kind); }
    assert.deepEqual(seen, ['letter', 'y-title', 'y-axis', 'points']);
    await p.keyboard.press('Shift+Tab');
    assert.equal((await ui(p)).el.kind, 'y-axis');
    await p.keyboard.press('Enter');
    assert.equal(await p.evaluate(() => !!document.activeElement.closest('.rp .form .r.hl')), true, 'focus in the lit row');
    await p.focus('.stage .fig'); await p.keyboard.press('Escape');
    assert.equal((await ui(p)).el, null);
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('double-click the y title: edited in place with the format bar; "(%)" made superscript and italic is kept and drawn', { skip }, async () => {
  const { b, p, errors } = await open();
  try {
    await p.dblclick(A + '[data-el="y-title"] text');
    assert.equal(await p.locator('.ined').count(), 1);
    const n = (await p.textContent('.ined')).length;
    await pick(p, '.ined', n - 3, n);
    await p.waitForTimeout(50);
    assert.equal(await p.locator('.tfb:not([hidden])').count(), 1, 'the bar is over the selection');
    for (const k of ['bold', 'italic', 'underline', 'sup', 'sub', 'symbols', 'colours']) assert.equal(await p.locator(`.tfb [data-fb="${k}"]`).count(), 1, k);
    assert.equal(await p.locator('.tfb select[aria-label="Text size"]').count(), 1);
    await p.click('.tfb [data-fb="sup"]'); await p.click('.tfb [data-fb="italic"]');
    assert.equal(await p.getAttribute('.tfb [data-fb="sup"]', 'aria-pressed'), 'true');
    await p.keyboard.press('Enter');
    const d = await p.evaluate(() => window.figurePage.state.figures[0].panels[0].d);
    assert.deepEqual(d.rich['y-title'][1], { text: '(%)', italic: true, sup: true });
    assert.match(await p.innerHTML(A + '[data-el="y-title"]'), /<tspan dy="-[\d.]+" font-size="[\d.]+" font-style="italic">\(%\)<\/tspan>/);
    await p.click('.foot button:has-text("Undo")');
    assert.doesNotMatch(await p.innerHTML(A + '[data-el="y-title"]'), /tspan/, 'Undo takes it back');
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('Esc while editing keeps the words as they were; a group name and the caption title are edited the same way', { skip }, async () => {
  const { b, p, errors } = await open();
  try {
    await p.dblclick(A + '[data-el="y-title"] text');
    await p.keyboard.type('x');
    await p.keyboard.press('Escape');
    assert.equal(await p.locator('.ined').count(), 0);
    assert.doesNotMatch(await p.textContent(A + '[data-el="y-title"]'), /^x$/);
    await p.locator(A + '[data-el="x-labels"] text').first().dblclick({ force: true });
    await pick(p, '.ined', 0, 4);
    await p.click('.tfb [data-fb="bold"]');
    await p.keyboard.press('Enter');
    assert.ok((await p.evaluate(() => window.figurePage.state.figures[0].panels[0].d.rich.groups[0])).length >= 1, 'a group\'s formatting kept by its place');
    await p.dblclick('.centre > .cap .ct');
    await pick(p, '.cap .ct', 0, 15);
    await p.click('.tfb [data-fb="italic"]');
    await p.keyboard.press('Enter');
    const t = await p.evaluate(() => window.figurePage.state.figures[0].caption.title);
    assert.ok(Array.isArray(t) && t.some(r => r.italic), 'the caption title keeps its formatting');
    assert.match(await p.innerHTML('.centre > .cap'), /<i>/);
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('the analysis\'s own words stay: double-click a P value or the caption\'s statistics, and one plain line says why', { skip }, async () => {
  const { b, p, errors } = await open();
  try {
    await p.locator(A + '[data-el="pairs"] text').first().dblclick({ force: true });
    assert.equal(await p.locator('.ined').count(), 0, 'not editable');
    assert.equal(await p.textContent('.rp .stat.info'), 'These words come from the analysis, so they change only with it.');
    await p.locator('.centre > .cap .lk').first().dblclick();
    assert.equal(await p.locator('.cap [contenteditable="true"]').count(), 0);
    assert.equal(await p.locator('.rp .stat.info').count(), 1);
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('the format bar on a plain box (the tab\'s y title): x² makes real superscript characters', { skip }, async () => {
  const { b, p, errors } = await open('#tab=axes');
  try {
    await p.click('.form .sg button:has-text("Y axis")');
    const box = p.locator('.form input[aria-label="y title"]');
    await box.fill('Rate (s-1)');
    await box.evaluate(i => { i.focus(); i.setSelectionRange(7, 9); i.dispatchEvent(new Event('select')); });
    assert.equal(await p.locator('.tfb:not([hidden])').count(), 1);
    assert.equal(await p.locator('.tfb [data-fb="bold"]').isDisabled(), true, 'bold cannot be kept in a plain box');
    await p.click('.tfb [data-fb="sup"]');
    assert.equal(await box.inputValue(), 'Rate (s⁻¹)');
    await box.press('Enter'); await p.click('.centre', { position: { x: 5, y: 300 } });
    assert.match(await p.textContent(A + '[data-el="y-title"]'), /s⁻¹/);
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('moving a figure: the ... menu moves the figure shown earlier, and "Figure 2" becomes Figure 1 (Part B numbering)', { skip }, async () => {
  const { b, p, errors } = await open();
  try {
    await p.click('.more'); await p.click('.menu >> text=New figure');
    assert.equal(await p.evaluate(() => window.figurePage.state.current), 1);
    await p.click('.more'); await p.click('.menu [aria-expanded]');
    await p.click('.menu >> text=Move earlier');
    const st = await p.evaluate(() => window.figurePage.state);
    assert.equal(st.current, 0);
    assert.deepEqual(st.figures.map(f => f.name), ['Figure 1', 'Figure 2']);
    assert.match(await p.textContent('.cap b'), /^Figure 1\. /);
    assert.equal(await p.locator('.menu >> text=Move earlier').isDisabled(), true, 'the first cannot move earlier');
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('after the first change that goes to all figures, one calm line says so and how to change one only, once', { skip }, async () => {
  const { b, p, errors } = await open();
  try {
    await p.click('.more'); await p.click('.menu >> text=New figure');
    await p.click('.tabs button:has-text("Points & Lines")');
    const size = p.locator('.form input[aria-label="Size"]').first();
    await size.fill('2.2'); await size.press('Enter');
    assert.equal(await p.textContent('.rp .stat.info'), 'All 2 figures of this analysis changed. To change this one alone, choose This figure under Apply to (Page & Looks).');
    assert.equal(await p.locator('.rp .stat.info svg').count(), 0, 'calm: no warning sign');
    await size.fill('2.4'); await size.press('Enter');
    assert.equal(await p.locator('.rp .stat.info').count(), 0, 'shown once');
    assert.equal(await p.evaluate(() => window.figurePage.state.notedAll), true, 'kept with the project');
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

/* bug found in the Tally.html walk (5 Dec 2026): with a part picked, the first click on the ... button only let the part
   go (the page was drawn again under the pointer) and the menu did not open */
test('with a part picked, one click on ... opens the menu and lets the part go', { skip }, async () => {
  const { b, p, errors } = await open();
  try {
    await p.locator(A + '[data-el="y-title"] text').click({ force: true });
    assert.equal((await ui(p)).el.kind, 'y-title');
    await p.click('.more');
    assert.equal(await p.locator('.menu').count(), 1, 'the menu is open');
    assert.equal((await ui(p)).el, null);
    assert.equal(await p.locator('.selbox').count(), 0);
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

/* review defects 1 and 3 (5 Dec 2026): while words are edited in place the bar must be reachable by keyboard (Alt+F10 or
   Tab into it, arrows between its buttons, Esc back to the words) without ending the edit; Shift+Tab finishes cleanly */
test('keyboard into the bar: Alt+F10 or Tab enters it, arrows move, Enter applies, Esc goes back to the words; the edit stays open', { skip }, async () => {
  const { b, p, errors } = await open();
  try {
    await p.dblclick(A + '[data-el="y-title"] text');
    const n = (await p.textContent('.ined')).length;
    await pick(p, '.ined', n - 3, n);
    await p.keyboard.press('Alt+F10');
    assert.equal(await p.evaluate(() => document.activeElement.getAttribute('data-fb')), 'bold', 'focus on the first button');
    await p.keyboard.press('ArrowRight');
    assert.equal(await p.evaluate(() => document.activeElement.getAttribute('data-fb')), 'italic');
    await p.keyboard.press('Enter');
    assert.equal(await p.getAttribute('.tfb [data-fb="italic"]', 'aria-pressed'), 'true', 'applied to the selection');
    assert.equal(await p.evaluate(() => document.activeElement.getAttribute('data-fb')), 'italic', 'focus stays in the bar');
    assert.equal(await p.locator('.tfb:not([hidden])').count(), 1);
    assert.equal(await p.locator('.ined').count(), 1, 'still editing');
    await p.keyboard.press('Escape');
    assert.equal(await p.evaluate(() => !!document.activeElement.closest('.ined')), true, 'back in the words');
    assert.equal(await p.locator('.ined').count(), 1, 'Esc in the bar does not end the edit');
    await p.keyboard.press('Tab');
    assert.equal(await p.evaluate(() => !!document.activeElement.closest('.tfb')), true, 'Tab from the words enters the bar');
    await p.keyboard.press('Escape');
    await p.keyboard.press('Shift+Tab');
    assert.equal(await p.locator('.ined').count(), 0, 'Shift+Tab finishes the edit');
    assert.deepEqual((await p.evaluate(() => window.figurePage.state.figures[0].panels[0].d.rich['y-title']))[1], { text: '(%)', italic: true });
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

/* review defect 2 (5 Dec 2026): when an edit in place ends (Enter, Esc; the caption too) the focus goes back to the figure
   with the edited part still picked, never to the page's body */
test('after an edit in place ends, the focus is back on the figure with the part picked', { skip }, async () => {
  const { b, p, errors } = await open();
  try {
    const back = async (what, part) => { assert.equal(await p.evaluate(() => !!document.activeElement.closest('.stage .fig')), true, what + ': focus on the figure'); assert.equal((await ui(p)).el.kind, part, what); };
    await p.dblclick(A + '[data-el="y-title"] text'); await p.keyboard.press('Enter'); await back('Enter, nothing changed', 'y-title');
    await p.dblclick(A + '[data-el="y-title"] text'); await p.keyboard.type('x'); await p.keyboard.press('Escape'); await back('Esc', 'y-title');
    await p.dblclick(A + '[data-el="y-title"] text'); await p.keyboard.press('End'); await p.keyboard.type(' x'); await p.keyboard.press('Enter'); await back('Enter, changed', 'y-title');
    await p.dblclick('.centre > .cap .ct'); await p.keyboard.press('Escape'); await back('caption, Esc', 'caption');
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

/* review defect 6 (5 Dec 2026): formatting was dropped when the words held a doubled space or a no-break space (the
   words were tidied, the formatted runs not) */
test('a doubled space or a no-break space in edited words keeps their formatting', { skip }, async () => {
  const { b, p, errors } = await open();
  try {
    for (const [typed, want] of [['Rate  (s)', 'Rate (s)'], ['Rate (s)', 'Rate (s)']]) {
      await p.dblclick(A + '[data-el="y-title"] text');
      await p.keyboard.press('Control+A'); await p.keyboard.insertText(typed);
      await pick(p, '.ined', typed.length - 3, typed.length);
      await p.click('.tfb [data-fb="italic"]');
      await p.keyboard.press('Enter');
      const r = await p.evaluate(() => (window.figurePage.state.figures[0].panels[0].d.rich || {})['y-title']);
      assert.ok(Array.isArray(r), JSON.stringify(typed) + ': formatting kept');
      assert.equal(r.map(x => x.text).join(''), want);
      assert.match(await p.innerHTML(A + '[data-el="y-title"]'), /font-style="italic">\(s\)</);
    }
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});
