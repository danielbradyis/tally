// Job two-tabs (10 Dec 2026): Tally open in two tabs of one browser. A save in one tab must not write back the other
// tab's old copy of the projects: each project survives, the later write wins for the same project, and a project
// removed in one tab does not come back from the other. Served over http (file:// may lose localStorage on reload).
// Run from tally/: node build.mjs && node --test tests/two-tabs-page.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const HTML = fs.readFileSync(path.join(here, '..', 'Tally.html'));
const { chromium } = createRequire(import.meta.url)('playwright');
const pj = (id, name) => ({ id, folder: null, name, title: name, plan: { answers: {}, sealed: null }, sheet: { csv: 'a,b\n1,2' }, result: null, at: 1 });
const STORE = { v: 1, folders: [], projects: [pj('p1', 'One'), pj('p2', 'Two'), pj('p3', 'Three')] };

async function two(store = STORE) {
  const server = http.createServer((q, r) => { r.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); r.end(HTML); });
  await new Promise(ok => server.listen(0, '127.0.0.1', ok));
  const url = `http://127.0.0.1:${server.address().port}/`;
  const b = await chromium.launch(), c = await b.newContext(), errors = [];
  await c.addInitScript(() => { window.TALLY_START_DASHBOARD = true; });   /* open on the project list, as the page did when this test was written */
  const a = await c.newPage(); a.on('pageerror', e => errors.push(String(e)));
  await a.goto(url); await a.evaluate(s => localStorage.setItem('tally.projects', s), JSON.stringify(store));
  await a.reload(); await a.waitForSelector('#home');
  const bb = await c.newPage(); bb.on('pageerror', e => errors.push(String(e)));
  await bb.goto(url); await bb.waitForSelector('#home');
  for (const p of [a, bb]) await p.evaluate(() => globalThis.TallyProjects.load());
  return { a, b: bb, errors, done: async () => { await b.close(); server.close(); } };
}
const edit = (page, id, csv) => page.evaluate(([id, csv]) => { const P = globalThis.TallyProjects; P.project(id).sheet = { csv }; return P.save(); }, [id, csv]);
const stored = page => page.evaluate(() => {
  const s = JSON.parse(localStorage.getItem('tally.projects'));
  return Object.fromEntries(s.projects.map(p => [p.id, (p.experiments ? p.experiments[0] : p).sheet.csv]));
});
const settle = page => page.waitForTimeout(150);   /* the other tab's storage event */

test('two tabs editing different projects: both changes are kept', async () => {
  const t = await two();
  try {
    assert.equal(await edit(t.a, 'p1', 'a,b\n6,2'), true);
    await settle(t.b);
    assert.equal(await edit(t.b, 'p2', 'a,b\n9,2'), true);
    const s = await stored(t.a);
    assert.equal(s.p1, 'a,b\n6,2', "tab A's change to P1 survives tab B's save");
    assert.equal(s.p2, 'a,b\n9,2');
    assert.equal(await t.b.evaluate(() => globalThis.TallyProjects.project('p1').sheet.csv), 'a,b\n6,2', 'tab B took in P1 from tab A');
    assert.deepEqual(t.errors, []);
  } finally { await t.done(); }
});

test('the same project in two tabs: the later write wins for it, no other project is lost', async () => {
  const t = await two();
  try {
    await edit(t.a, 'p2', 'a,b\n5,5');
    await edit(t.a, 'p1', 'a,b\n6,2');
    await settle(t.b);
    await edit(t.b, 'p1', 'a,b\n6,7');
    const s = await stored(t.b);
    assert.equal(s.p1, 'a,b\n6,7');
    assert.equal(s.p2, 'a,b\n5,5', 'P2 from tab A is kept');
    assert.equal(s.p3, 'a,b\n1,2');
    assert.deepEqual(t.errors, []);
  } finally { await t.done(); }
});

test('a change not yet saved in the other tab is kept, and the other project too', async () => {
  const t = await two();
  try {
    /* tab B's copy of P1 changed but not yet saved when tab A writes P2 */
    await t.b.evaluate(() => { globalThis.TallyProjects.project('p1').sheet = { csv: 'a,b\n8,8' }; });
    await edit(t.a, 'p2', 'a,b\n4,4');
    await settle(t.b);
    assert.equal(await t.b.evaluate(() => globalThis.TallyProjects.project('p1').sheet.csv), 'a,b\n8,8', "tab B's unsaved change is not replaced");
    await t.b.evaluate(() => globalThis.TallyProjects.save());
    const s = await stored(t.a);
    assert.equal(s.p1, 'a,b\n8,8'); assert.equal(s.p2, 'a,b\n4,4');
  } finally { await t.done(); }
});

test('a project removed in one tab does not come back from the other', async () => {
  const t = await two();
  try {
    await t.a.evaluate(() => { const P = globalThis.TallyProjects, s = P.load(); s.projects = s.projects.filter(p => p.id !== 'p3'); P.save(); });
    await settle(t.b);
    assert.equal(await t.b.evaluate(() => globalThis.TallyProjects.project('p3')), null, 'tab B no longer lists P3');
    await edit(t.b, 'p1', 'a,b\n3,3');
    const s = await stored(t.a);
    assert.equal('p3' in s, false, 'P3 stays removed');
    assert.equal(s.p1, 'a,b\n3,3'); assert.equal(s.p2, 'a,b\n1,2');
    /* and removed in B after A's write: A's write does not bring it back either */
    await t.b.evaluate(() => { const P = globalThis.TallyProjects, s = P.load(); s.projects = s.projects.filter(p => p.id !== 'p2'); P.save(); });
    await settle(t.a);
    await edit(t.a, 'p1', 'a,b\n2,2');
    const s2 = await stored(t.b);
    assert.deepEqual(Object.keys(s2), ['p1']);
    assert.deepEqual(t.errors, []);
  } finally { await t.done(); }
});

/* the same, through the page itself: cells typed in the grid and the dashboard's Rename menu (fix round 2) */
const SEALED = { v: 1, folders: [], projects: ['One', 'Two', 'Three'].map((n, i) => Object.assign(pj('p' + (i + 1), n), { plan: { answers: {}, sealed: { at: 1 } }, sheet: { csv: 'a,b\n1,2\n3,4' } })) };
const row = (page, id, r = 1) => page.evaluate(([id, r]) => { const x = JSON.parse(localStorage.getItem('tally.projects')).projects.find(x => x.id === id); return x ? (x.experiments ? x.experiments[0] : x).sheet.csv.split(/\r?\n/)[r].split(',').slice(0, 2).join(',') : 'MISSING'; }, [id, r]);
const openData = async (page, id) => { await page.evaluate(id => globalThis.TallyShell.openProject(id, 'data'), id); await page.waitForSelector('#data .gc[data-r="0"][data-c="0"]'); };
const type = async (page, r, text) => { await page.click(`#data .gc[data-r="${r}"][data-c="0"]`); await page.keyboard.type(text); await page.keyboard.press('Enter'); await page.waitForTimeout(800); };

test('a cell typed in one tab is not undone by the other tab, which has the same project open', async () => {
  const t = await two(SEALED);
  try {
    await openData(t.a, 'p1'); await t.a.waitForTimeout(600);
    await openData(t.b, 'p1');
    await type(t.b, 0, '99');
    assert.equal(await row(t.a, 'p1'), '99,2');
    await t.a.waitForTimeout(300);
    assert.equal((await t.a.textContent('#data .gc[data-r="0"][data-c="0"]')).trim(), '99', "tab A's open datasheet shows tab B's value");
    await t.a.evaluate(() => { const P = globalThis.TallyProjects; P.project('p2').name = 'A2'; P.save(); });
    assert.equal(await row(t.a, 'p1'), '99,2', "tab A's save of P2 keeps tab B's cell");
    await type(t.a, 1, '55');
    assert.equal(await row(t.a, 'p1'), '99,2'); assert.equal(await row(t.a, 'p1', 2), '55,4', 'both cells kept');
    assert.deepEqual(t.errors, []);
  } finally { await t.done(); }
});

test('a cell typed while the other tab saves another project is kept', async () => {
  const t = await two(SEALED);
  try {
    await openData(t.a, 'p1');
    await t.a.click('#data .gc[data-r="0"][data-c="0"]'); await t.a.keyboard.type('77'); await t.a.keyboard.press('Enter');
    await t.b.evaluate(() => { const P = globalThis.TallyProjects; P.project('p2').name = 'B2'; P.save(); });   /* within the page's 400 ms pause */
    await t.a.waitForTimeout(800);
    assert.equal(await row(t.a, 'p1'), '77,2');
    assert.equal(await t.a.evaluate(() => JSON.parse(localStorage.getItem('tally.projects')).projects.find(x => x.id === 'p2').name), 'B2');
    assert.deepEqual(t.errors, []);
  } finally { await t.done(); }
});

test('the open project removed in another tab is not stored again unless changed here', async () => {
  const t = await two(SEALED);
  try {
    await openData(t.a, 'p1');
    await t.b.evaluate(() => { const P = globalThis.TallyProjects, s = P.load(); s.projects = s.projects.filter(x => x.id !== 'p1'); P.save(); });
    await t.a.waitForTimeout(200);
    await t.a.evaluate(() => { const P = globalThis.TallyProjects; P.project('p3').name = 'A3'; P.save(); });
    assert.equal(await row(t.a, 'p1'), 'MISSING', 'a save of another project does not bring P1 back');
    assert.equal(await t.a.evaluate(() => globalThis.TallyProjects.project() && globalThis.TallyProjects.project().id), 'p1', 'tab A keeps P1 open, no new project made');
    const n = await t.a.evaluate(() => JSON.parse(localStorage.getItem('tally.projects')).projects.length);
    assert.equal(n, 2);
    await t.a.evaluate(() => globalThis.TallyShell.home());
    await t.a.waitForSelector('#home .dashmain');
    assert.equal(await t.a.evaluate(() => globalThis.TallyProjects.load().projects.some(x => x.id === 'p1')), false, 'gone from tab A once it is closed');
    assert.deepEqual(t.errors, []);
  } finally { await t.done(); }
});

test('typing in the open project another tab removed stores it again', async () => {
  const t = await two(SEALED);
  try {
    await openData(t.a, 'p1');
    await t.b.evaluate(() => { const P = globalThis.TallyProjects, s = P.load(); s.projects = s.projects.filter(x => x.id !== 'p1'); P.save(); });
    await t.a.waitForTimeout(200);
    await type(t.a, 1, '55');
    assert.equal(await row(t.a, 'p1', 2), '55,4');
    await t.b.evaluate(() => { const P = globalThis.TallyProjects; P.project('p2').name = 'B2'; P.save(); });
    assert.equal(await row(t.b, 'p1', 2), '55,4', "tab B's next save keeps it");
    assert.deepEqual(t.errors, []);
  } finally { await t.done(); }
});

test('a name being typed on Home is not wiped when the other tab saves', async () => {
  const t = await two(SEALED);
  try {
    await t.a.waitForSelector('#home .dashmain');
    await t.a.click('#home .pcard:has(.pn b:text-is("One")) .more');
    await t.a.click('.popmenu button:has(.pm-t:text-is("Rename"))');
    await t.a.locator('input.nmi').fill('Typed by A');
    await t.b.evaluate(() => { const P = globalThis.TallyProjects; P.project('p3').name = 'B3'; P.save(); });
    await t.a.waitForTimeout(300);
    assert.equal(await t.a.locator('input.nmi').inputValue(), 'Typed by A');
    await t.a.keyboard.press('Enter');
    await t.a.waitForTimeout(300);
    const names = await t.a.evaluate(() => JSON.parse(localStorage.getItem('tally.projects')).projects.map(x => x.name));
    assert.deepEqual(names, ['Typed by A', 'Two', 'B3']);
    assert.ok(await t.a.locator('#home .pcard .pn b:text-is("B3")').count(), "Home shows tab B's name once the field is left");
    assert.deepEqual(t.errors, []);
  } finally { await t.done(); }
});
