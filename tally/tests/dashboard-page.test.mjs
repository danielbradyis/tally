// Job dashboard-build, step 1 (1 Dec 2026): D-1 / D-1r in the built page: cards by folder, pin, Rows and Show, Move up/down, sizes, archive,
// rename, timeline day list, names from files shown as text, choices kept after a reload, and the three ways in still there.
// Run from tally/: node build.mjs && node --test tests/dashboard-page.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { dashFirst } from './start-dashboard.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const PAGE = pathToFileURL(path.join(here, '..', 'Tally.html')).href;
const { chromium } = createRequire(import.meta.url)('playwright');
const now = Date.now(), DAY = 86400000;
const pj = (id, name, folder, at, extra = {}) => Object.assign({ id, folder, name, title: name + ' exp', plan: { answers: {}, sealed: null }, sheet: null, result: null, at }, extra);
const STORE = { v: 1, folders: [{ id: 'f1', name: 'Diet studies', open: true }], projects: [
  pj('p1', 'Alpha', 'f1', now - DAY), pj('p2', 'Beta', 'f1', now - 2 * DAY, { sheet: { csv: 'a\n1', complete: true } }), pj('p3', 'Gamma', null, now - 3 * DAY, { plan: { answers: {}, sealed: { x: 1 } }, sheet: { csv: 'a\n1' } }),
  pj('p4', '<img src=x onerror=window.__x=1>', null, now - 4 * DAY)] };

async function open() {
  const b = await chromium.launch(), c = await b.newContext({ viewport: { width: 1366, height: 768 } }), p = await c.newPage();
  const errors = []; p.on('pageerror', e => errors.push(String(e)));
  await c.addInitScript(s => { if (!sessionStorage.getItem('db-set')) { sessionStorage.setItem('db-set', '1'); localStorage.setItem('tally.projects', s); } }, JSON.stringify(STORE));
  await (await dashFirst(p)).goto(PAGE); await p.waitForSelector('#home .dashmain');
  return { b, p, errors };
}

/* "After a reload" without the browser's own race. A localStorage write made in the last milliseconds before a reload is sometimes lost by the browser itself
   (1 of 150 under load, with the key missing after the reload while the app's earlier keys were kept; a plain page lost 0 of 240; log in REPORT.md), so a
   test that reloads straight after a change fails now and then whatever the app does. Here the page's own stored text is read and checked to be there, and a
   fresh page starts from exactly that text: what is written and what is read back are both tested, and neither waits on that interval. */
async function restart(b, p, errors) {
  const keep = await p.evaluate(() => ({ d: localStorage.getItem('tally.dashboard'), p: localStorage.getItem('tally.projects') }));
  assert.ok(keep.p, 'the projects are stored');
  const c = await b.newContext({ viewport: { width: 1366, height: 768 } }), q = await c.newPage();
  if (errors) q.on('pageerror', e => errors.push(String(e)));
  await c.addInitScript(k => { if (k.p !== null) localStorage.setItem('tally.projects', k.p); if (k.d !== null) localStorage.setItem('tally.dashboard', k.d); }, keep);
  await (await dashFirst(q)).goto(PAGE); await q.waitForSelector('#home .dashmain');
  return q;
}
const names = p => p.$$eval('#home .pcard .pn', n => n.map(x => x.textContent));
const menu = async (p, name, item) => { await p.click(`#home .pcard:has(.pn b:text-is("${name}")) .more`); await p.click(`.popmenu button:text-is("${item}")`); };

test('cards by folder with their statuses; the two module entries are in the toolbar; names are text, never markup', async () => {
  const { b, p, errors } = await open();
  try {
    assert.deepEqual(await p.$$eval('#home .fg h2', h => h.map(x => x.textContent)), ['Diet studies', 'No folder']);
    assert.deepEqual(await names(p), ['Alpha', 'Beta', 'Gamma', '<img src=x onerror=window.__x=1>']);
    assert.deepEqual(await p.$$eval('#home .pcard .st', n => n.map(x => x.textContent)), ['Plan draft', 'Ready to analyse', 'Collecting', 'Plan draft']);
    assert.deepEqual(await p.$$eval('#home .dway', n => n.map(x => x.dataset.way)), ['stats', 'design']);   /* New Analysis first, then Experimental Design (Daniel, 8 Dec 2026) */
    assert.equal(await p.evaluate(() => window.__x), undefined); assert.equal(await p.locator('#home .dashmain img').count(), 0);
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('pin puts a project first and shows the pin; Move up and Move down hold after a reload', async () => {
  let { b, p, errors } = await open();
  try {
    await menu(p, 'Beta', 'Pin'); assert.deepEqual((await names(p)).slice(0, 2), ['Beta', 'Alpha']);
    assert.equal(await p.locator('#home .pcard:has(.pn b:text-is("Beta")) header .pin').count(), 1);
    await menu(p, 'Beta', 'Unpin'); await menu(p, 'Alpha', 'Move down'); assert.deepEqual((await names(p)).slice(0, 2), ['Beta', 'Alpha']);
    p = await restart(b, p, errors); assert.deepEqual((await names(p)).slice(0, 2), ['Beta', 'Alpha']);
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('Rows and Show: five columns by default, Newest result and Figure off; the choice is kept', async () => {
  let { b, p } = await open();
  try {
    await p.click('#home .seg button:has-text("Rows")');
    assert.deepEqual(await p.locator('#home .rhd').first().locator('span').allTextContents(), ['Project', 'Experiment', 'Status', 'Next', 'Last changed']);
    assert.equal(await p.locator('#home .rhd').count(), 1, 'one header row for all folders, not one per folder');
    assert.deepEqual(await p.locator('#home .rfold').allTextContents(), ['Diet studies', 'No folder']);
    await p.click('#home .showb'); await p.click('#home .showpop button:has-text("Newest result")');
    assert.deepEqual(await p.locator('#home .rhd').first().locator('span').allTextContents(), ['Project', 'Experiment', 'Status', 'Next', 'Newest result', 'Last changed']);
    p = await restart(b, p); await p.waitForSelector('#home .rtable');
    assert.equal(await p.locator('#home .rhd').first().locator('span').count(), 6);
  } finally { await b.close(); }
});

test('size L spans two columns; archive moves a project under Archived; rename keeps text only', async () => {
  const { b, p } = await open();
  try {
    await menu(p, 'Alpha', 'Size L'); assert.equal(await p.locator('#home .pcard.size-L').count(), 1);
    await menu(p, 'Gamma', 'Archive'); assert.deepEqual(await names(p), ['Alpha', 'Beta', '<img src=x onerror=window.__x=1>']);
    await p.click('#home .fg.arch h2 button'); assert.equal(await p.locator('#home .fg.arch .pcard .pn b:text-is("Gamma")').count(), 1);
    await menu(p, 'Beta', 'Rename'); await p.fill('#home .pcard input.nmi', 'Beta two'); await p.keyboard.press('Enter');
    assert.equal(await p.locator('#home .pcard .pn b:text-is("Beta two")').count(), 1);
    assert.equal(await p.evaluate(() => JSON.parse(localStorage.getItem('tally.projects')).projects.some(x => x.name === 'Beta two')), true);
  } finally { await b.close(); }
});

/* removed 8 Dec 2026 (job stats-first-ui): the timeline is no longer on the default Projects screen (Daniel: "Remove ... the naked empty timeline ruler") */
test('a card line opens the experiment at its page; the card name opens the project; Ctrl + drag reorders', async () => {
  const { b, p } = await open();
  try {
    await p.click('#home .pcard:has(.pn b:text-is("Beta")) .er');
    await p.waitForSelector('body.inproj'); assert.equal(await p.evaluate(() => window.TallyApp && document.querySelector('#data') && !document.querySelector('#data').hidden), true);
  } finally { await b.close(); }
  const t = await open();
  try {
    const src = t.p.locator('#home .pcard:has(.pn b:text-is("Beta"))'), dst = t.p.locator('#home .pcard:has(.pn b:text-is("Alpha"))');
    await t.p.keyboard.down('Control'); await src.dragTo(dst); await t.p.keyboard.up('Control');
    assert.deepEqual((await names(t.p)).slice(0, 2), ['Beta', 'Alpha']);
  } finally { await t.b.close(); }
});

const U = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const STORE2 = { v: 2, folders: [], projects: [{ id: 'q1', folder: null, name: 'Metabolic health', at: now, experiments: [
  { id: U(1), title: 'High-fat diet, liver weight', plan: { answers: {}, sealed: { x: 1 } }, sheet: { csv: 'a\n1', complete: true }, result: { ok: true, primary: { test: 'welch', result: { effect: { estimate: 0.41, ci: [0.14, 0.68], method: 'Welch difference' } } }, data: { unitShort: 'g', decimals: 2 } }, runs: [{ at: new Date(now).toISOString(), test: 'welch', name: '', alpha: 0.05, control: '', pairs: null, p: 0.011, shown: '', dataSha: null, planSha: null, reason: '' }] },
  { id: U(2), title: 'Protein powder, glucose', plan: { answers: {}, sealed: { x: 1 } }, sheet: { csv: 'a\n1' } },
  { id: U(3), title: 'Insulin tolerance', plan: { answers: {}, sealed: null } }] }] };
async function open2() {
  const b = await chromium.launch(), c = await b.newContext({ viewport: { width: 1366, height: 768 } }), p = await c.newPage();
  const errors = []; p.on('pageerror', e => errors.push(String(e)));
  await c.addInitScript(s => { if (!sessionStorage.getItem('db-set')) { sessionStorage.setItem('db-set', '1'); localStorage.setItem('tally.projects', s); } }, JSON.stringify(STORE2));
  await (await dashFirst(p)).goto(PAGE); await p.waitForSelector('#home .dashmain');
  return { b, p, errors };
}

test('D-2: the card name opens one project: marks E1 to E3, statuses, next steps, the test and p; All projects goes back', async () => {
  const { b, p, errors } = await open2();
  try {
    await p.click('#home .pcard .pn');
    assert.equal(await p.textContent('#home .ptitle h1'), 'Metabolic health');
    assert.equal(await p.locator('#home .ptitle .ck1 b').first().textContent(), '1 of 3');
    assert.deepEqual(await p.$$eval('#home .trow .mk', n => n.map(x => x.getAttribute('aria-label').split(':')[0])), ['Mark E1', 'Mark E2', 'Mark E3']);
    assert.deepEqual(await p.$$eval('#home .trow .st', n => n.map(x => x.textContent)), ['Result', 'Collecting', 'Plan draft']);
    assert.deepEqual(await p.$$eval('#home .trow .c-next', n => n.map(x => x.textContent)), ['', '', 'Finish plan']);
    assert.deepEqual(await p.locator('#home .exps .thead > span').allTextContents(), ['', 'Experiment', 'Status', 'Next', 'Effect (95% CI)', 'p']);
    assert.deepEqual(await p.$$eval('#home .trow .c-effect', n => n.map(x => x.textContent)), ['+0.41 g (0.14 to 0.68)', '', '']);
    assert.deepEqual(await p.$$eval('#home .trow .c-p', n => n.map(x => x.textContent)), ['0.011', '', '']);
    assert.equal(await p.locator('#home .c-test').count(), 0, 'Test is under Show, off by default');
    await p.click('#home .showb[aria-label="Show"]'); await p.click('#home .showpop button:has-text("Test")');
    const plain = await p.evaluate(() => window.TallyResultFamilies.name('welch'));
    assert.equal(await p.locator('#home .trow .c-test').first().textContent(), plain); assert.notEqual(plain, 'welch');
    assert.deepEqual(await p.$$eval('#home .outputs .ptile b', n => n.map(x => x.textContent)), ['Report', 'Figures', 'Statistical methods', 'Data exports', 'ARRIVE 2.0']);
    assert.equal(await p.locator('#home .ptile[data-output="Figures"] em').textContent(), 'Nothing yet');
    assert.equal(await p.locator('#home .ptile[data-output="Report"] .code').first().textContent(), 'E1');
    assert.equal(await p.locator('#home .donewhen .ck1').count(), 6);
    assert.equal(await p.locator('#home .donewhen .ck1.on').count(), 0, 'nothing is ticked that is not kept');
    await p.click('#home .hpanel .row.all'); await p.waitForSelector('#home .pcard');
    await p.click('#home .pcard .pn'); await p.waitForSelector('#home .ptitle h1');
    await p.click('#home .hpanel .row.all'); await p.waitForSelector('#home .pcard');
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('markers: right click gives shape and colour; the change is kept for that experiment only, after a reload, and the same mark shows beside the project\'s sheet pages', async () => {
  let { b, p, errors } = await open2();
  try {
    await p.click('#home .pcard .pn');
    const before = await p.locator(`#home .mk[data-exp="${U(2)}"]`).innerHTML();
    await p.locator(`#home .mk[data-exp="${U(1)}"]`).click({ button: 'right' });
    await p.click('.popmenu button:text-is("Shape")'); await p.click('.popmenu button:text-is("Star")');
    await p.locator(`#home .mk[data-exp="${U(1)}"]`).click({ button: 'right' });
    await p.click('.popmenu button:text-is("Colour")'); await p.click('.popmenu button:text-is("Orange")');
    const star = await p.locator(`#home .mk[data-exp="${U(1)}"]`).innerHTML();
    assert.ok(star.includes('#D55E00') && star.includes('17.4'), 'a star in orange');
    assert.equal(await p.locator(`#home .mk[data-exp="${U(2)}"]`).innerHTML(), before, 'E2 is unchanged');
    p = await restart(b, p, errors); await p.click('#home .pcard .pn');
    assert.equal(await p.locator(`#home .mk[data-exp="${U(1)}"]`).innerHTML(), star);
    await p.locator('#home .trow a.c-experiment').first().click(); await p.waitForSelector('body.inproj');
    assert.equal(await p.locator(`#rail h2 .mk[data-exp="${U(1)}"]`).innerHTML(), star, 'the same symbol follows the experiment into the project pages');
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('opening Tally lands on the dashboard: no card screen, also with no project; the two module entries are named; the person\'s name is shown and kept as text', async () => {
  let b = await chromium.launch(), c = await b.newContext({ viewport: { width: 1366, height: 768 } }), p = await c.newPage();
  const errors = []; p.on('pageerror', e => errors.push(String(e)));
  try {
    await c.addInitScript(() => { if (!sessionStorage.getItem('e-set')) { sessionStorage.setItem('e-set', '1'); localStorage.setItem('tally.projects', JSON.stringify({ v: 1, folders: [], projects: [] })); } });
    await (await dashFirst(p)).goto(PAGE); await p.waitForSelector('#home .dashmain');
    assert.equal(await p.locator('#home .hstart').count(), 0, 'no first-open card screen');
    assert.deepEqual(await p.locator('#home .dway').allTextContents(), ['New Analysis', 'Experimental Design']);   /* Daniel's names, 8 Dec 2026 */
    assert.equal(await p.locator('#home .pcard').count(), 0);
    assert.equal(await p.locator('#home .who').count(), 0, 'no name line until a name is set');
    await p.click('#home .helpb'); await p.click('.popmenu button:text-is("Your name…")'); await p.fill('#home .who input', '<b>Daniel</b>'); await p.keyboard.press('Enter');
    assert.equal(await p.textContent('#home .whob'), '<b>Daniel</b>'); assert.equal(await p.locator('#home .who b').count(), 0);
    p = await restart(b, p, errors);
    assert.equal(await p.textContent('#home .whob'), '<b>Daniel</b>');
    await p.click('#home .dway[data-way="design"]'); await p.waitForSelector('body.inproj');
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('with projects Tally also opens on the dashboard, and New Analysis opens the datasheet with no window', async () => {
  let { b, p, errors } = await open();
  try {
    assert.equal(await p.locator('#home .hcard:not(.dway)').count(), 0);
    assert.equal(await p.locator('#home .hstart').count(), 0);
    await p.click('#home .dway[data-way="stats"]'); await p.waitForSelector('#data:not([hidden]) .tq-bar');
    assert.equal(await p.locator('dialog[open]').count(), 0, 'no field window (Daniel, 8 Dec 2026)');
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('red mark: a saved test that is not Tally\'s choice gets one red exclamation mark with a hover note on the dashboard; one that is Tally\'s choice gets none; nothing else on the dashboard is red', async () => {
  const st = JSON.parse(JSON.stringify(STORE2));
  const ex = st.projects[0].experiments;
  ex[0].result = { ok: true, tallysChoice: { id: 'welch', name: 'Welch' } };   // run test is not Tally's choice
  ex[1].result = { ok: true };                                                  // Tally's choice: no mark
  const b = await chromium.launch(), c = await b.newContext({ viewport: { width: 1366, height: 768 } }), p = await c.newPage();
  const errors = []; p.on('pageerror', e => errors.push(String(e)));
  try {
    await c.addInitScript(s => { if (!sessionStorage.getItem('r-set')) { sessionStorage.setItem('r-set', '1'); localStorage.setItem('tally.projects', s); } }, JSON.stringify(st));
    await (await dashFirst(p)).goto(PAGE); await p.waitForSelector('#home .dashmain');
    assert.equal(await p.locator('#home .pcard .bang').count(), 1);
    await p.locator('#home .pcard .bang').hover();
    assert.equal(await p.locator('#home .pcard .bang .tip').isVisible(), true);
    assert.equal(await p.textContent('#home .pcard .bang .tip'), 'This is not the most appropriate test');
    assert.equal(await p.getAttribute('#home .pcard .bang', 'aria-label'), 'This is not the most appropriate test');
    const red = await p.evaluate(() => { const bad = []; for (const n of document.querySelectorAll('#home .dashmain *')) { if (n.closest('.bang')) continue; const c = getComputedStyle(n).color; if (/^rgb\(\s*(1[89]\d|2\d\d),\s*(\d|[1-5]\d),\s*(\d|[1-5]\d)\)/.test(c)) bad.push(n.className); } return bad; });
    assert.deepEqual(red, [], 'no red text elsewhere on the dashboard');
    await p.click('#home .pcard .pn'); await p.waitForSelector('#home .exps');
    assert.deepEqual(await p.$$eval('#home .trow', rows => rows.map(r => r.querySelectorAll('.bang').length)), [1, 0, 0]);
    await p.click('#home .hpanel .row.all'); await p.click('#home .seg button:has-text("Rows")');
    assert.equal(await p.locator('#home .rr .bang').count(), 1);
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('fix round: a collected experiment has a Run analysis link in Next that opens the Result; the panel has no folder count', async () => {
  const { b, p, errors } = await open();
  try {
    assert.equal(await p.locator('#home .hpanel .cnt').count(), 0);
    await p.click('#home .pcard:has(.pn b:text-is("Beta")) .pn');
    await p.waitForSelector('#home .exps');
    assert.equal(await p.locator('#home .trow .runa').textContent(), 'Run analysis');
    await p.click('#home .trow .runa'); await p.waitForSelector('body.inproj');
    assert.equal(await p.evaluate(() => document.querySelector('#result') && !document.querySelector('#result').hidden), true);
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('fix round: the marker menu works from the keyboard (Enter on the mark, Enter on the items)', async () => {
  const { b, p, errors } = await open2();
  try {
    await p.click('#home .pcard .pn');
    await p.locator(`#home .mk[data-exp="${U(2)}"]`).focus(); await p.keyboard.press('Enter');
    await p.locator('.popmenu button:text-is("Shape")').focus(); await p.keyboard.press('Enter');
    await p.locator('.popmenu button:text-is("Diamond")').focus(); await p.keyboard.press('Enter');
    assert.ok((await p.locator(`#home .mk[data-exp="${U(2)}"]`).innerHTML()).includes('M12 2.5L21.5 12'), 'a diamond');
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('fix round: every text on the dashboard (timeline labels, dates, statuses, names) has contrast 4.5 : 1 or more with its background', async () => {
  const { b, p } = await open();
  try {
    const bad = await p.evaluate(() => {
      const rgb = c => c.match(/[\d.]+/g).slice(0, 3).map(Number), lum = ([r, g, bl]) => { const f = v => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }; return .2126 * f(r) + .7152 * f(g) + .0722 * f(bl); };
      const bgOf = n => { for (let e = n; e; e = e.parentElement) { const c = getComputedStyle(e).backgroundColor; if (c && !/rgba?\(.*,\s*0\)$/.test(c) && c !== 'transparent') return c; } return 'rgb(255,255,255)'; };
      const out = [];
      for (const n of document.querySelectorAll('#home .dashmain *')) {
        if (![...n.childNodes].some(x => x.nodeType === 3 && x.textContent.trim())) continue;
        const a = lum(rgb(getComputedStyle(n).color)), c = lum(rgb(bgOf(n))), r = (Math.max(a, c) + .05) / (Math.min(a, c) + .05);
        if (r < 4.5) out.push(n.className + ' ' + r.toFixed(2));
      }
      return out;
    });
    assert.deepEqual(bad, []);
  } finally { await b.close(); }
});

test('panel: a project clicked (or Enter on its row) shows its project page of experiments first; the experiment then opens the project', async () => {
  /* Daniel, 1 Dec 2026 (raw/2026-12-01-daniel-q224-project-page-first-yes-five-gaps-continue-session_01UZiJV8qbce7cwmNh6cBfjY.txt): "should show the project page of experiments first" */
  const { b, p, errors } = await open();
  try {
    await p.click('#home .hpanel [data-project="p2"]'); await p.waitForSelector('#home .projpage');
    assert.equal(await p.locator('#home .ptitle h1').textContent(), 'Beta');
    assert.deepEqual(await p.$$eval('#home .projpage .trow .c-experiment', n => n.map(x => x.textContent)), ['Beta exp']);
    assert.equal(await p.locator('#home .hpanel [data-project="p2"]').getAttribute('aria-current'), 'page');
    assert.equal(await p.locator('body.inproj').count(), 0, 'the project itself is not open yet');
    /* keyboard: another row, reached by focus, Enter */
    await p.locator('#home .hpanel [data-project="p1"]').focus(); await p.keyboard.press('Enter');
    await p.waitForFunction(() => document.querySelector('#home .ptitle h1')?.textContent === 'Alpha');
    assert.deepEqual(await p.$$eval('#home .projpage .trow .c-experiment', n => n.map(x => x.textContent)), ['Alpha exp']);
    await p.click('#home .projpage a.c-experiment'); await p.waitForSelector('body.inproj');
    assert.ok((await p.locator('#rail h2').textContent()).startsWith('Alpha'));
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});
