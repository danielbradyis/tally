// Job ux-clean-launch (10 Dec 2026): Tally opens on a clean datasheet with the Start window, and Help's "Reset local data"
// asks first, deletes nothing on Cancel, keeps the old projects' recovery copy, and on Delete removes exactly the listed names.
// Run from tally/: node build.mjs && node --test tests/clean-launch-page.test.mjs
// Pictures (1366x768): SHOTS=1 node --test tests/clean-launch-page.test.mjs, into docs/jobs/ux-clean-launch-2026-12-10/.
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const PAGE = pathToFileURL(path.join(here, '..', 'Tally.html')).href;
const SHOTS = process.env.SHOTS ? path.join(here, '..', 'docs', 'jobs', 'ux-clean-launch-2026-12-10') : null;
const { chromium } = createRequire(import.meta.url)('playwright');

const STORE = JSON.stringify({ v: 1, folders: [], projects: [{ id: 'p1', folder: null, name: 'Seeded', title: 'Seeded exp', plan: { answers: {}, sealed: null }, sheet: null, result: null, at: Date.now() - 1000 }] });
/* every name the page might hold: the first group goes on Reset, the second stays */
const GOES = { 'tally.projects': STORE, 'tally.dashboard': '{"v":1}', 'tally.today': '{"v":1}', 'tally.questions.v1.p.p1': '{}', 'tally.panel.v1.p.p1': '{}', 'tally.quick.v1.labels.p1': '{}' };
const STAYS = { 'tally.projects.v1-backup': 'old projects', 'tally.recovery': 'x', 'tally.prefs': '{}', 'tally.field': '{}', 'tally.field.own': '{}', 'tally.panels': '{}',
  'tally.figures.looks': '{}', 'tally.figures.mine': '{}', 'tally.textsize': '2', 'tally.titlerow': '{}', 'tally.labelrows': '{}', 'other.app': 'kept' };

async function open(seed) {
  const b = await chromium.launch(), c = await b.newContext({ viewport: { width: 1366, height: 768 } }), p = await c.newPage();
  const errors = []; p.on('pageerror', e => errors.push(String(e)));
  if (seed) await c.addInitScript(s => { if (window.name) return; window.name = 'seeded'; for (const [k, v] of Object.entries(s)) localStorage.setItem(k, v); }, seed);
  await p.goto(PAGE);
  return { b, p, errors };
}
const store = p => p.evaluate(() => { const o = {}; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); o[k] = localStorage.getItem(k); } return o; });
/* an empty grid to type in: cells drawn, with room on the screen */
async function gridShown(p, why) {
  await p.waitForSelector('#data [role="grid"] [role="gridcell"]', { timeout: 5000 });
  const n = await p.$$eval('#data [role="gridcell"]', c => c.filter(x => { const r = x.getBoundingClientRect(); return r.width > 10 && r.height > 10; }).length);
  assert.ok(n >= 20, `${why}: the grid shows its cells (${n})`);
}
/* contrast of an element's text on its own background, as WCAG counts it */
const contrast = (p, sel) => p.$eval(sel, e => {
  const rgb = c => c.match(/[\d.]+/g).slice(0, 3).map(Number), lum = a => { const [r, g, b] = a.map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const s = getComputedStyle(e), f = lum(rgb(s.color)); let bg = e, b = s.backgroundColor;
  while (bg && /rgba\(.*, 0\)|transparent/.test(b)) { bg = bg.parentElement; b = bg ? getComputedStyle(bg).backgroundColor : 'rgb(255,255,255)'; }
  const k = lum(rgb(b)); return (Math.max(f, k) + 0.05) / (Math.min(f, k) + 0.05);
});
const shot = async (p, name) => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await p.screenshot({ path: path.join(SHOTS, name) }); } };

test('first open: the clean datasheet with the Start window; Tab stays inside, Esc closes it and focus goes back to the sheet', async () => {
  const { b, p, errors } = await open(null);
  try {
    await p.waitForSelector('dialog[open] [data-launch-modal]');
    assert.equal(await p.isVisible('#data'), true, 'the datasheet is behind the window');
    assert.equal(await p.isVisible('#home'), false, 'not the dashboard');
    await shot(p, 'start-window.png');
    const inDialog = () => p.evaluate(() => !!document.activeElement && !!document.activeElement.closest('dialog[open]'));
    assert.ok(await inDialog(), 'the window has the focus when it opens');
    for (let i = 0; i < 5; i++) { await p.keyboard.press('Tab'); assert.ok(await inDialog(), 'Tab stays inside the window'); }
    for (let i = 0; i < 5; i++) { await p.keyboard.press('Shift+Tab'); assert.ok(await inDialog(), 'Shift+Tab stays inside the window'); }
    await p.keyboard.press('Escape');
    await p.waitForSelector('dialog[open]', { state: 'detached' });
    const f = await p.evaluate(() => { const a = document.activeElement; return { body: a === document.body, inData: !!(a && a.closest('#data')) }; });
    assert.equal(f.body, false, 'focus is not lost to the page');
    assert.ok(f.inData, 'focus goes back to the datasheet');
    await gridShown(p, 'after Esc');
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('the Start window: its words, Start new project is the main choice, and both ways out leave an empty grid to type in', async () => {
  for (const way of ['new', 'close']) {
    const { b, p, errors } = await open(null);
    try {
      await p.waitForSelector('dialog[open] [data-launch-modal]');
      const words = await p.$$eval('dialog[open] button', n => n.map(x => x.textContent.trim()));
      assert.deepEqual(words, ['Start new project', 'Open project or spreadsheet (Excel, CSV, TSV)', 'Open Projects dashboard', 'Close']);
      assert.equal(await p.$('dialog[open] .startcard span'), null, 'no line of grey text under the choices');
      assert.ok(await p.$eval('[data-launch="new"]', e => e.classList.contains('primary')), 'Start new project is the main choice');
      assert.ok(!(await p.$eval('dialog[open] button:text-is("Close")', e => e.classList.contains('primary'))), 'Close is a plain button');
      for (const sel of ['[data-launch="new"]', 'dialog[open] button:text-is("Close")']) assert.ok(await contrast(p, sel) >= 4.5, `${sel}: text at least 4.5:1`);
      await p.click(way === 'new' ? '[data-launch="new"]' : 'dialog[open] button:text-is("Close")');
      await p.waitForSelector('dialog[open]', { state: 'detached' });
      await gridShown(p, way);
      if (way === 'new') await shot(p, 'empty-grid.png');
      assert.deepEqual(errors, []);
    } finally { await b.close(); }
  }
});

/* a launch: a fresh browser window holding exactly the names the last one left (headless Chromium on file:// can lose
   stored names on a reload, so no launch here depends on a reload keeping them; dashboard-page.test.mjs restart()) */
async function launch(b, names) {
  const c = await b.newContext({ viewport: { width: 1366, height: 768 } }), p = await c.newPage();
  const errors = []; p.on('pageerror', e => errors.push(String(e)));
  await c.addInitScript(n => { for (const [k, v] of Object.entries(n)) localStorage.setItem(k, v); }, names);
  await p.goto(PAGE); await p.waitForSelector('dialog[open] [data-launch-modal]');
  return { c, p, errors };
}
test('five launches with nothing done store no project; the first edit keeps it', async () => {
  const b = await chromium.launch();
  try {
    let names = { 'tally.projects': STORE };
    const list = n => JSON.parse(n['tally.projects']).projects.map(x => x.name);
    let first = null;
    for (let i = 0; i < 5; i++) {
      const { c, p, errors } = await launch(b, names);
      if (i % 2) await p.click('[data-launch="new"]'); else await p.keyboard.press('Escape');
      await p.waitForTimeout(600);
      names = await store(p); await c.close();
      if (!first) first = list(names);
      assert.deepEqual(first, ['Seeded']);
      assert.deepEqual(list(names), first, `launch ${i + 1}: the project list is unchanged`);
      assert.deepEqual(Object.keys(names).filter(k => /^tally\.(questions|panel|quick)\./.test(k)), [], `launch ${i + 1}: no record of an unstored project`);
      assert.deepEqual(errors, []);
    }
    const { p } = await launch(b, names);
    await p.keyboard.press('Escape');
    await p.click('#data [role="gridcell"][data-r="0"][data-c="0"]'); await p.keyboard.type('5'); await p.keyboard.press('Enter');
    await p.waitForFunction(() => JSON.parse(localStorage.getItem('tally.projects')).projects.length === 2, null, { timeout: 5000 });
    assert.deepEqual(list(await store(p)), ['Seeded', 'New project'], 'an edit keeps the new project');
  } finally { await b.close(); }
});

test('an address ending in #tally-reset deletes nothing', async () => {
  const b = await chromium.launch(), c = await b.newContext({ viewport: { width: 1366, height: 768 } }), p = await c.newPage();
  try {
    await c.addInitScript(s => { if (!localStorage.getItem('test.seeded')) { localStorage.setItem('test.seeded', '1'); for (const [k, v] of Object.entries(s)) localStorage.setItem(k, v); } }, GOES);
    await p.goto(PAGE + '#tally-reset'); await p.waitForTimeout(800);
    const s = await store(p);
    assert.match(s['tally.projects'] || '', /Seeded/, 'the projects are still there');
    for (const k of Object.keys(GOES).filter(k => k !== 'tally.projects')) assert.equal(s[k], GOES[k], `${k} is kept`);
  } finally { await b.close(); }
});

test('a page opened with a link (#...) has no Start window', async () => {
  const b = await chromium.launch(), p = await (await b.newContext({ viewport: { width: 1366, height: 768 } })).newPage();
  try { await p.goto(PAGE + '#x=1'); await p.waitForTimeout(300); assert.equal(await p.$('[data-launch-modal]'), null); } finally { await b.close(); }
});

test('Reset local data asks first: Cancel and Esc delete nothing; Delete removes exactly the listed names and keeps the recovery copy', async () => {
  const { b, p, errors } = await open({ ...GOES, ...STAYS });
  try {
    await p.waitForSelector('dialog[open] [data-launch-modal]'); await p.keyboard.press('Escape');
    const before = await store(p);
    const ask = async () => { p.evaluate(() => { window.TallyShell.resetLocalData(); }); await p.waitForSelector('dialog[open][data-reset-ask]'); };
    await ask();
    assert.ok(await p.evaluate(() => document.activeElement && document.activeElement.textContent === 'Cancel'), 'Cancel has the focus');
    assert.match(await p.textContent('dialog[data-reset-ask]'), /project/, 'the question names what is deleted');
    assert.ok(await p.$eval('dialog[data-reset-ask] button:text-is("Cancel")', e => e.classList.contains('primary')), 'Cancel is the main button');
    assert.ok(!(await p.$eval('dialog[data-reset-ask] button:text-is("Delete all projects")', e => e.classList.contains('primary'))), 'the deleting button is a plain one');
    for (const t of ['Cancel', 'Delete all projects']) assert.ok(await contrast(p, `dialog[data-reset-ask] button:text-is("${t}")`) >= 4.5, `${t}: text at least 4.5:1`);
    await shot(p, 'reset-question.png');
    await p.click('dialog[data-reset-ask] button:text-is("Cancel")');
    await p.waitForSelector('dialog[data-reset-ask]', { state: 'detached' });
    assert.deepEqual(await store(p), before, 'Cancel deletes nothing');
    await ask(); await p.keyboard.press('Escape');
    await p.waitForSelector('dialog[data-reset-ask]', { state: 'detached' });
    assert.deepEqual(await store(p), before, 'Esc deletes nothing');
    /* what the page holds as it goes (beforeunload), kept in window.name, which a reload keeps: the browser here can lose stored
       names on a reload (launch(), above), so the deletion is read at the moment the page leaves */
    await p.evaluate(() => addEventListener('beforeunload', () => { const o = {}; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); o[k] = localStorage.getItem(k); } window.name = JSON.stringify(o); }));
    await ask();
    await Promise.all([p.waitForEvent('load'), p.click('dialog[data-reset-ask] button:text-is("Delete all projects")')]);
    await p.waitForSelector('dialog[open] [data-launch-modal]');
    const after = JSON.parse(await p.evaluate(() => window.name));
    const now = await store(p);
    if (now['other.app']) assert.deepEqual(JSON.parse(now['tally.projects'] || '{"projects":[]}').projects, [], 'the page that loads again stores no project');
    assert.ok(before['tally.projects.v1-backup'], 'the recovery copy of the old projects is there before');
    for (const k of Object.keys(STAYS)) assert.equal(after[k], before[k], `${k} is kept as it was`);
    for (const k of Object.keys(GOES)) assert.ok(!(k in after) || !String(after[k]).includes('Seeded') && after[k] !== GOES[k], `${k} is deleted: ${after[k]}`);
    const extra = Object.keys(after).filter(k => !(k in STAYS) && !(k in GOES));
    assert.deepEqual(extra, [], 'no other name is written: nothing held before the Reset comes back');
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});
