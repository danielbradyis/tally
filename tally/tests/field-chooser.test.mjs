// Job chooser-a, step 3 (1 Dec 2026; API-BRIEF.md): the field chooser component, shared/field-chooser/field-chooser.js, in Chromium on a bare page
// (its own style sheet, the tree, a stand-in for the host's tr()): tree roles and aria-expanded, tick boxes, tick order, the box text,
// keyboard, the live count of search results, the 403 hidden names, "Something else", the short list, no ERC code on screen, every word through tr().
// Run from tally/: node --test tests/field-chooser.test.mjs   (needs Playwright with Chromium)
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url)), DIR = path.join(here, '..', '..', 'shared', 'field-chooser');
const JS = fs.readFileSync(path.join(DIR, 'field-chooser.js'), 'utf8'), CSS = fs.readFileSync(path.join(DIR, 'field-chooser.css'), 'utf8');
const TREE = JSON.parse(fs.readFileSync(path.join(DIR, 'field-tree.json'), 'utf8'));
const { chromium } = createRequire(import.meta.url)('playwright');

/* a bare page: the style sheet, the component, and a chooser made with the options given (a function body; the page keeps the calls in window.log) */
async function page(opts = '{}') {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 900, height: 1000 } });
  const errors = []; p.on('pageerror', e => errors.push(String(e)));
  await p.setContent('<!doctype html><html><head><style>' + CSS + '</style></head><body><div id="host"></div></body></html>');
  await p.evaluate(tree => { window.TREE = tree; }, TREE);
  await p.addScriptTag({ content: JS });
  await p.evaluate(src => {
    window.log = { change: [], escape: 0, tr: [] };
    const o = new Function('return (' + src + ')')();
    window.C = window.OscailFieldChooser.create(Object.assign({ tree: window.TREE, tr: (s, v) => { window.log.tr.push(s); return v ? s.replace(/\{(\w+)\}/g, (m, k) => v[k]) : s; }, onChange: t => window.log.change.push(t), onEscape: () => { window.log.escape++; } }, o));
    document.getElementById('host').append(window.C.el);
  }, opts);
  return { b, p, errors };
}
const items = (p, level) => p.evaluate(l => [...document.querySelectorAll('[role=treeitem]')].filter(e => !l || e.getAttribute('aria-level') === String(l)).map(e => e.querySelector('.nm').textContent), level || 0);
const box = (p, id) => p.click('[data-id="' + id + '"] > .frow .bx');
const row = (p, id) => p.click('[data-id="' + id + '"] > .frow .nm');
const focused = p => p.evaluate(() => (document.activeElement.getAttribute('data-id') || document.activeElement.className));
const sorted = a => a.slice().sort((x, y) => x.localeCompare(y, 'en'));

test('the tree: three domains first, children only after their parent is opened, alphabetical, roles and aria-expanded', async () => {
  const { b, p, errors } = await page();
  try {
    assert.equal(await p.getAttribute('[role=tree]', 'aria-multiselectable'), 'true');
    assert.deepEqual(await items(p), ['Life Sciences', 'Physical Sciences and Engineering', 'Social Sciences and Humanities']);
    assert.deepEqual(await p.evaluate(() => [...document.querySelectorAll('[role=treeitem]')].map(e => [e.getAttribute('aria-level'), e.getAttribute('aria-expanded'), e.getAttribute('aria-checked')])), [['1', 'false', 'false'], ['1', 'false', 'false'], ['1', 'false', 'false']]);
    await row(p, 'LS');
    const panels = await items(p, 2); assert.equal(panels.length, 9); assert.deepEqual(panels, sorted(panels));
    assert.equal(await p.getAttribute('[data-id=LS]', 'aria-expanded'), 'true');
    assert.equal(await p.locator('[aria-level="3"]').count(), 0, 'no study before its panel is opened');
    assert.equal(await p.getAttribute('[data-id=LS1]', 'aria-expanded'), 'false', 'Molecules of Life has a study to open');
    assert.equal(await p.getAttribute('[data-id=LS5]', 'aria-expanded'), null, 'Neuroscience has no study: nothing to open');
    await row(p, 'LS4'); assert.deepEqual(await items(p, 3), ['Mice', 'Sports science']);
    assert.equal(await p.locator('[data-id=LS4] [role=group] [role=treeitem]').count(), 2, 'the studies sit inside their panel');
    await row(p, 'LS'); assert.equal(await p.locator('[aria-level="2"]').count(), 0, 'closing a domain hides its panels');
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('ticks: a box ticks (a row that opens opens on its name), the order is kept, the box text changes after the first tick, the chips name them first first', async () => {
  const { b, p, errors } = await page();
  try {
    assert.equal(await p.getAttribute('.fq', 'placeholder'), 'Search for your field');
    assert.equal(await p.locator('.fchips').isVisible(), false);
    await row(p, 'SH'); await row(p, 'SH4'); await box(p, 'SH4'); await row(p, 'LS'); await row(p, 'LS1');
    await box(p, 'biochemistry'); await box(p, 'LS5'); await box(p, 'PE');
    assert.deepEqual(await p.evaluate(() => window.log.change), [['SH4'], ['SH4', 'biochemistry'], ['SH4', 'biochemistry', 'LS5'], ['SH4', 'biochemistry', 'LS5', 'PE']]);
    assert.equal(await p.getAttribute('.fq', 'placeholder'), 'add another if necessary - your primary field first', 'Daniel, 1 Dec: his words exactly');
    assert.deepEqual(await p.locator('.fchip').allTextContents(), ['The Human Mind and Its Complexity', 'Biochemistry', 'Neuroscience and Disorders of the Nervous System', 'Physical Sciences and Engineering']);
    assert.equal(await p.locator('.fchip.first').count(), 1); assert.equal(await p.locator('.fchip').first().getAttribute('class'), 'fchip first');
    assert.equal(await p.getAttribute('[data-id=biochemistry]', 'aria-checked'), 'true');
    await p.click('.fchip[data-chip=biochemistry]');
    assert.deepEqual(await p.evaluate(() => window.C.ticked()), ['SH4', 'LS5', 'PE'], 'un-ticking keeps the order of the rest');
    await box(p, 'SH4'); assert.deepEqual(await p.evaluate(() => window.C.ticked()), ['LS5', 'PE'], 'the next tick is the primary field now');
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('opened again with ticks: their branches are open and the ticks are shown in the order they were made', async () => {
  const { b, p } = await page("{ ticked: ['mice', 'SH4', 'biochemistry'] }");
  try {
    assert.deepEqual(await p.evaluate(() => window.C.ticked()), ['mice', 'SH4', 'biochemistry']);
    assert.deepEqual(await p.locator('.fchip').allTextContents(), ['Mice', 'The Human Mind and Its Complexity', 'Biochemistry']);
    for (const id of ['mice', 'SH4', 'biochemistry']) assert.equal(await p.getAttribute('[data-id=' + id + ']', 'aria-checked'), 'true');
    assert.equal(await p.getAttribute('[data-id=PE]', 'aria-expanded'), 'false', 'a branch with no tick stays shut');
  } finally { await b.close(); }
});

test('keyboard: Down and Up move, Right opens then goes in, Left closes then goes out, Space ticks, Enter opens or ticks, Home and End, a letter goes to the search box, Escape is Skip', async () => {
  const { b, p, errors } = await page();
  try {
    await p.focus('.fq'); await p.keyboard.press('ArrowDown'); assert.equal(await focused(p), 'LS');
    await p.keyboard.press('ArrowDown'); assert.equal(await focused(p), 'PE'); await p.keyboard.press('ArrowUp'); assert.equal(await focused(p), 'LS');
    await p.keyboard.press('ArrowRight'); assert.equal(await p.getAttribute('[data-id=LS]', 'aria-expanded'), 'true'); assert.equal(await focused(p), 'LS');
    await p.keyboard.press('ArrowRight'); assert.equal(await focused(p), 'LS9', 'the first panel, alphabetically');
    await p.keyboard.press('ArrowLeft'); assert.equal(await focused(p), 'LS', 'Left from a closed row goes to its parent');
    await p.keyboard.press('ArrowLeft'); assert.equal(await p.getAttribute('[data-id=LS]', 'aria-expanded'), 'false'); assert.equal(await focused(p), 'LS');
    await p.keyboard.press('Enter'); assert.equal(await p.getAttribute('[data-id=LS]', 'aria-expanded'), 'true', 'Enter opens a row that opens');
    await p.keyboard.press('Space'); assert.equal(await p.getAttribute('[data-id=LS]', 'aria-checked'), 'true', 'Space ticks it');
    await p.keyboard.press('End'); assert.equal(await focused(p), 'SH'); await p.keyboard.press('Home'); assert.equal(await focused(p), 'LS');
    await p.keyboard.press('ArrowDown'); await p.keyboard.press('ArrowDown'); await p.keyboard.press('ArrowDown');
    assert.equal(await focused(p), 'LS8', 'Environmental Biology, Ecology and Evolution: a panel with no study');
    await p.keyboard.press('Enter'); assert.deepEqual(await p.evaluate(() => window.C.ticked()), ['LS', 'LS8'], 'Enter ticks a row that does not open');
    assert.equal(await p.locator('[role=treeitem][tabindex="0"]').count(), 1, 'one stop in the tree for Tab');
    await p.keyboard.press('x'); assert.equal(await focused(p), 'fq'); assert.equal(await p.inputValue('.fq'), 'x', 'the letter starts the search');
    await p.keyboard.press('Escape'); assert.equal(await p.evaluate(() => window.log.escape), 1, 'Escape is Skip');
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('search: panel names, study names and the 403 hidden group names; the count is said as it changes; ticking from a result; clearing returns the tree', async () => {
  const { b, p, errors } = await page();
  try {
    await p.fill('.fq', 'glycobiology');
    assert.equal(await p.textContent('.fcount'), '1 result'); assert.equal(await p.getAttribute('.fcount', 'aria-live'), 'polite'); assert.equal(await p.getAttribute('.fcount', 'role'), 'status');
    assert.deepEqual(await items(p), ['Molecules of Life'], 'a hidden group name leads to its panel');
    assert.match(await p.textContent('[role=treeitem]'), /^Molecules of Life· Glycobiology$/);
    assert.equal(await p.locator('.frow .mw .hit').count(), 1);
    await p.fill('.fq', 'biochem');
    assert.deepEqual(await items(p), ['Molecules of Life', 'Biochemistry']); assert.equal(await p.textContent('.fcount'), '2 results');
    await box(p, 'biochemistry'); assert.deepEqual(await p.evaluate(() => window.C.ticked()), ['biochemistry']);
    assert.equal(await p.inputValue('.fq'), 'biochem', 'ticking a result keeps the search');
    await p.fill('.fq', 'mice'); assert.deepEqual(await items(p), ['Mice']);
    await p.fill('.fq', 'cell biology'); assert.ok((await items(p)).includes('Cell Biology, Development, Stem Cells and Regeneration'), 'every word must match, in any order of the name');
    await p.fill('.fq', 'zzzz'); assert.equal(await p.textContent('.fcount'), 'No result'); assert.deepEqual(await items(p), []);
    await p.fill('.fq', ''); assert.equal(await p.textContent('.fcount'), ''); assert.deepEqual(await items(p, 1), ['Life Sciences', 'Physical Sciences and Engineering', 'Social Sciences and Humanities']);
    assert.equal(await p.getAttribute('[data-id=LS1]', 'aria-expanded'), 'true', 'the branch of a tick is open');
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('every one of the 403 hidden names finds its panel', async () => {
  const { b, p } = await page();
  try {
    const all = TREE.domains.flatMap(d => d.panels.flatMap(pn => pn.words.map(w => [pn.id, w])));
    assert.equal(all.length, 403);
    const bad = await p.evaluate(all => { const out = [], input = document.querySelector('.fq'); for (const [panel, w] of all) { input.value = w; input.dispatchEvent(new Event('input')); const ids = [...document.querySelectorAll('[role=treeitem]')].map(e => e.getAttribute('data-id')); if (!ids.includes(panel)) out.push(w); } return out; }, all);
    assert.deepEqual(bad, []);
  } finally { await b.close(); }
});

test('no ERC code on screen, nothing greyed out or disabled, every row has a tick box, no red', async () => {
  const { b, p } = await page("{ open: 'ready', hasPack: id => (id === 'mice' ? 'mice' : null) }");
  try {
    for (const id of ['LS', 'PE', 'SH']) { if ((await p.getAttribute('[data-id=' + id + ']', 'aria-expanded')) === 'false') await row(p, id); }
    for (const id of await p.evaluate(() => [...document.querySelectorAll('[aria-expanded=false]')].map(e => e.getAttribute('data-id')))) await row(p, id);
    const text = await p.evaluate(() => document.querySelector('.fchooser').innerText), html = await p.evaluate(() => document.querySelector('.fchooser').outerHTML);
    assert.doesNotMatch(text, /\b(LS|PE|SH)\d+(_\d+)?\b/); assert.doesNotMatch(html, /disabled|aria-disabled|grey|gray/i);
    assert.equal(await p.locator('[role=treeitem]').count(), 3 + 28 + 13);
    assert.equal(await p.locator('[role=treeitem] > .frow .bx').count(), 44, 'a tick box on every domain, panel and study');
    assert.doesNotMatch(CSS.replace(/\/\*[\s\S]*?\*\//g, ''), /\bred\b|#c0392b|#d93025|#c62828|#ff[0-9a-f]{4}\b/i, 'the style sheet has no red');
  } finally { await b.close(); }
});

test('every word goes through tr(): each text is a name of the tree or one of the chooser\'s own words; the translation list is complete', async () => {
  const { b, p } = await page('{ ticked: ["mice"], neutral: { id: "neutral", name: "Something else", note: "In plain words", pack: "neutral" } }');
  try {
    await p.evaluate(() => { document.querySelectorAll('[aria-expanded=false]').forEach(e => e.querySelector('.frow').click()); });
    for (const id of await p.evaluate(() => [...document.querySelectorAll('[aria-expanded=false]')].map(e => e.getAttribute('data-id')))) await row(p, id);
    await p.fill('.fq', 'e'); await p.fill('.fq', 'zz'); await p.fill('.fq', '');
    await p.evaluate(() => { document.querySelector('.fq').value = 'cell'; document.querySelector('.fq').dispatchEvent(new Event('input')); });
    const used = new Set(await p.evaluate(() => window.log.tr)), W = await p.evaluate(() => window.OscailFieldChooser.words(window.TREE));
    const known = new Set([...W.ui, ...W.names, ...W.hidden, 'Something else', 'In plain words']);
    for (const s of used) assert.ok(known.has(s), 'a word that is not on the translation list: ' + s);
    for (const n of W.names) assert.ok(used.has(n), 'every name is shown through tr(): ' + n);
    for (const s of ['Search for your field', 'add another if necessary - your primary field first', 'Fields of research', 'Ticked fields', 'Remove {name}']) assert.ok(used.has(s), s);
    assert.deepEqual([W.names.length, W.hidden.length, W.ui.length], [44, 403, 8]);
  } finally { await b.close(); }
});

test('the short list and "Something else": only the rows given, one tick at a time, the plain-words row last with its two texts, the word list hooks', async () => {
  const { b, p } = await page('{ only: ["plants", "mice"], single: true, hasPack: id => id, neutral: { id: "neutral", name: "Something else", note: "In plain words", pack: "neutral" } }');
  try {
    assert.equal(await p.locator('.fsearch').count(), 0, 'no search box in a short list');
    assert.deepEqual(await p.locator('[data-fieldpack]').evaluateAll(e => e.map(x => x.dataset.fieldpack)), ['plants', 'mice', 'neutral'], 'the order given, Something else last');
    assert.deepEqual(await p.locator('.ans[data-fieldpack="neutral"] span').allTextContents(), ['Something else', 'In plain words']);
    assert.equal(await p.locator('.ans.on').count(), 0, 'nothing ticked in advance');
    await p.click('.ans[data-fieldpack=plants]'); await p.click('.ans[data-fieldpack=mice]');
    assert.deepEqual(await p.evaluate(() => window.C.ticked()), ['mice'], 'a tick replaces the last'); assert.equal(await p.locator('.ans.on').count(), 1);
    await p.click('.ans[data-fieldpack=mice]'); assert.deepEqual(await p.evaluate(() => window.C.ticked()), []);
  } finally { await b.close(); }
});

test('the full chooser for a sheet with no pack: every branch that holds a word list is open, the word lists carry data-fieldpack, Something else is last', async () => {
  const ready = ['cells', 'education', 'flies', 'mice', 'plants', 'psychology', 'silk-materials', 'silkworms', 'sports'];
  const { b, p } = await page('{ open: "ready", hasPack: id => (' + JSON.stringify(ready) + '.includes(id) ? id : null), neutral: { id: "neutral", name: "Something else", note: "In plain words", pack: "neutral" } }');
  try {
    const got = await p.locator('[data-fieldpack]').evaluateAll(e => e.map(x => x.dataset.fieldpack));
    assert.deepEqual(got.slice().sort(), ready.concat('neutral').sort()); assert.equal(got[got.length - 1], 'neutral');
    assert.equal(await p.locator('[data-id=biochemistry]').count(), 0, 'Molecules of Life has no word list here, so it stays shut');
    assert.equal(await p.locator('[data-id=biochemistry]').getAttribute('data-fieldpack').catch(() => null), null);
    await p.click('.ans[data-fieldpack=psychology]'); await p.click('.ans[data-fieldpack=mice]');
    assert.deepEqual(await p.evaluate(() => window.C.ticked()), ['psychology', 'mice'], 'several ticks, in order');
  } finally { await b.close(); }
});
