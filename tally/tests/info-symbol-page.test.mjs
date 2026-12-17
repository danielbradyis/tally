// Job info-symbol (2 Dec 2026): the small (i) beside each test opens that test's one-page sheet (one-pager.js). Daniel, 2 Dec 2026:
// "when a test is open or on display, they can click a little symbol that gives this sheet" and "keep it recognisable and don't
// make it a clutter issue". The real page (Tally.html) at 1366 x 768: the symbol on every row of the test list, on the chosen test,
// beside the result sentence, and in Learn's test explainer; the sheet's words and figure are those of source/web/one-pagers/<id>.json
// and .svg; Escape closes it and focus goes back to the symbol; text from the sheet reaches the page as text only.
// INFO_SHOT=<folder> saves the screenshots. Run from tally/: node build.mjs && node --test tests/info-symbol-page.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { chromium, SHEETS, openResult } from './browse-helpers.mjs';

const dir = new URL('../source/web/one-pagers/', import.meta.url);
const ORDER = createRequire(import.meta.url)('../source/web/test-list.js').ORDER;   /* every test on the list: counts follow the list and the index (Daniel, 10 Dec 2026: yes to the count edit) */
const INDEX = JSON.parse(readFileSync(new URL('index.json', dir), 'utf8'));
const SHEET = Object.fromEntries(INDEX.map(({ id }) => [id, JSON.parse(readFileSync(new URL(id + '.json', dir), 'utf8'))]));
const SHOT = process.env.INFO_SHOT || '';
const shot = async (p, name) => { if (SHOT) await p.screenshot({ path: SHOT.replace(/\/?$/, '/') + name }); };

/* the open sheet as the page shows it */
const sheetNow = p => p.evaluate(() => {
  const d = document.querySelector('dialog.oneP'); if (!d) return null;
  const img = d.querySelector('.opfig img');
  return { open: d.open, id: d.dataset.sheet, h2: d.querySelector('h2').textContent, text: d.innerText, heads: [...d.querySelectorAll('h3')].map(h => h.textContent),
    img: img ? { w: img.naturalWidth, h: img.naturalHeight } : null, legend: (d.querySelector('figcaption') || {}).textContent, focus: document.activeElement && document.activeElement.className };
});
/* opens the sheet with a click on the symbol (or Enter on it), checks it against the stored sheet, then closes it with Escape and checks focus */
async function check(p, sel, id, { key = false, name = '' } = {}) {
  const b = p.locator(sel);
  assert.equal(await b.count(), 1, sel);
  if (key) { await b.focus(); await p.keyboard.press('Enter'); } else await b.click();
  await p.waitForSelector('dialog.oneP[open]');
  const s = await sheetNow(p), J = SHEET[id], flat = t => t.replace(/\s+/g, ' ');
  assert.equal(s.id, id); assert.equal(s.h2, J.test);
  assert.deepEqual(s.heads.filter(h => h !== 'What does this P value mean?'), ['For', 'When to use', 'Not for', 'Example', 'Result', 'How to report']);   /* the P-value explanation sits between Result and How to report (job prose, 13 Dec 2026) */
  for (const t of [J.for, J.notFor, J.example.title, J.example.question, J.example.source, J.report.methods, J.report.results, ...J.needs.map(n => n.title), J.result.head[0]])
    assert.ok(flat(s.text).includes(flat(t)), `${id}: shows "${t.slice(0, 50)}"`);
  if (!J.example.source.includes(J.example.licence)) assert.ok(s.text.includes('Licence: ' + J.example.licence), `${id}: the licence`);
  assert.equal(flat(s.text).split(flat(J.report.results)).length - 1, 1, `${id}: the result sentence once`);
  assert.ok(s.img && s.img.w > 100 && s.img.h > 50, `${id}: the figure is drawn (${JSON.stringify(s.img)})`);
  assert.equal(s.legend, J.figure.legend);
  assert.equal(s.focus, 'opx', 'focus starts on Close');
  if (name) await shot(p, name);
  await p.keyboard.press('Escape');
  await p.waitForFunction(() => !document.querySelector('dialog.oneP'));
  assert.equal(await p.evaluate(s => document.activeElement === document.querySelector(s), sel), true, `${id}: focus back on the symbol`);
}

test('the page holds every sheet in the index, word for word from one-pagers/<id>.json and its figure', async () => {
  const b = await chromium.launch();
  try {
    const p = await openResult(b, SHEETS.plants, { id: 'welch' }, { width: 1366, height: 768 });
    const got = await p.evaluate(() => window.TALLY_ONE_PAGERS);
    assert.deepEqual(Object.keys(got).sort(), INDEX.map(x => x.id).sort());
    assert.equal(Object.keys(got).length, INDEX.length);   /* 59 sheets on 10 Dec 2026; the count follows source/web/one-pagers/index.json */   /* +5 strata and icluster tests: cmh, gcmh, vanelteren, vanelteren3, stratlogrank (job allow-for; Daniel 5 Dec 2026: no dead ends) */   /* seven more: the crossover tests and splitsex, job dead-ends (Daniel, 5 Dec 2026) */ /* +4 survival extras: coxinteraction, vialfrailty, clusteredcat, catslope (Daniel, 5 Dec 2026: "do this") */
    for (const { id } of INDEX) {
      const J = SHEET[id], G = got[id];
      assert.deepEqual([G.test, G.for, G.notFor, G.methods, G.results, G.legend, G.example.source], [J.test, J.for, J.notFor, J.report.methods, J.report.results, J.figure.legend, J.example.source], id);
      assert.deepEqual(G.result.rows, J.result.rows, id);
      assert.equal(G.svg, readFileSync(new URL(J.figure.file, dir), 'utf8').trim(), id);
    }
  } finally { await b.close(); }
});

test('the test list: one symbol after every test row; it opens the sheet for Tally\'s choice, another test and a test that does not apply', { timeout: 120000 }, async () => {
  const b = await chromium.launch();
  try {
    const p = await openResult(b, SHEETS.plants, { id: 'welch' }, { width: 1366, height: 768 });
    await p.waitForSelector('#result .tests .opi');
    const pairs = await p.evaluate(() => [...document.querySelectorAll('#result .tests .opi')].map(o => [o.dataset.sheet, o.previousElementSibling && o.previousElementSibling.classList.contains('trow') ? o.previousElementSibling.querySelector('.tn').textContent : null, o.getAttribute('aria-label')]));
    assert.equal(await p.locator('#result .trow').count(), ORDER.length, 'the rows themselves are unchanged'); /* +5 checks of the data (job stats-g1-s2, 9 Dec 2026): no one-page sheet yet, so no symbol */ /* +4 survival extras: coxinteraction, vialfrailty, clusteredcat, catslope (Daniel, 5 Dec 2026: "do this") */
    assert.equal(pairs.length, INDEX.length);   /* every test with a sheet has its symbol */   /* every test has its sheet: the crossover tests and splitsex added by job dead-ends (Daniel, 5 Dec 2026) */ /* +4 survival extras: coxinteraction, vialfrailty, clusteredcat, catslope (Daniel, 5 Dec 2026: "do this") */
    for (const [id, row, label] of pairs) { assert.ok(row, id + ' follows its row'); assert.equal(label, 'About ' + row); }
    assert.equal(pairs[0][0], 'welch');
    /* the symbol sits on the line of the test's name, in Tally's blue */
    const at = await p.evaluate(() => { const o = document.querySelector('#result .tests > .opi'), r = o.previousElementSibling, i = o.querySelector('svg').getBoundingClientRect(), n = r.querySelector('.tn').getBoundingClientRect();
      return { dy: Math.abs((i.top + i.bottom) / 2 - (n.top + n.bottom) / 2), right: r.getBoundingClientRect().right <= o.getBoundingClientRect().left + 1, colour: getComputedStyle(o).color }; });
    assert.ok(at.dy < 8, 'on the name line: ' + at.dy); assert.ok(at.right); assert.equal(at.colour, 'rgb(29, 58, 138)');   /* Tally navy since 8 Dec 2026 */
    await shot(p, 'IS-1-test-list.png');
    await check(p, '#result .tests > .opi[data-sheet="welch"]', 'welch', { name: 'IS-2-sheet-from-list.png' });
    await check(p, '#result .tests > .opi[data-sheet="mannwhitney"]', 'mannwhitney', { key: true });
    await p.click('#result .tgl');
    await check(p, '#result .tests .na > .opi[data-sheet="welchanova"]', 'welchanova');
    /* the symbol never picks the test: the list is still there */
    assert.equal(await p.locator('#result .tests').count(), 1);
    assert.deepEqual(p.errors, []);
  } finally { await b.close(); }
});

test('the open test: the chosen test, the result and a test that cannot run each have the symbol; Learn\'s explainer links to the same sheet', { timeout: 180000 }, async () => {
  const b = await chromium.launch();
  try {
    const p = await openResult(b, SHEETS.plants, { id: 'welch' }, { width: 1366, height: 768 });
    await p.waitForSelector('#result .tests .opi');
    /* Tally's choice, chosen: the heading keeps its words, the symbol beside it */
    await p.locator('#result .tests > .trow').first().click();
    assert.equal(await p.locator('#result .chosen h2').textContent(), "You chose: Welch's t-test");
    await shot(p, 'IS-3-chosen.png');
    await check(p, '#result .chosen h2 .opi[data-sheet="welch"]', 'welch');
    /* run: the symbol at the end of the result sentence */
    await p.click('#result .btn.primary'); await p.waitForSelector('#result .rcols');
    await shot(p, 'IS-4-result.png');
    await check(p, '#result .rtext > p .opi[data-sheet="welch"]', 'welch', { name: 'IS-5-sheet-from-result.png' });
    /* another test, chosen and run */
    await p.click('#result .lnk >> text="Run again"');
    await p.locator('#result .trow', { hasText: 'Mann-Whitney test' }).click();
    assert.equal(await p.locator('#result .chosen h2').textContent(), 'You chose: Mann-Whitney test');
    await check(p, '#result .chosen h2 .opi[data-sheet="mannwhitney"]', 'mannwhitney', { key: true });
    await p.click('#result .btn.primary'); await p.waitForSelector('#result .rcols');
    await check(p, '#result .rtext > p .opi[data-sheet="mannwhitney"]', 'mannwhitney');
    /* a test that cannot run: the choice, the reason and the symbol */
    await p.click('#result .lnk >> text="Run again"');
    await p.click('#result .tgl');
    await p.locator('#result .trow', { hasText: "Welch's ANOVA" }).first().click();
    assert.equal(await p.locator('#result .chosen h2').textContent(), "You chose: Welch's ANOVA");
    await check(p, '#result .chosen h2 .opi[data-sheet="welchanova"]', 'welchanova');
    /* Learn: the explainer of the paired t test links to the same sheet */
    await p.evaluate(() => window.TallyApp.show('learn'));
    await p.click('#learn nav.lessons button[data-id="_tests"]');
    await p.locator('#learn article.lesson button', { hasText: 'Paired t test' }).first().click();
    await p.waitForSelector('#learn article.lesson[data-test="pairedt"]');
    await shot(p, 'IS-6-learn.png');
    await check(p, '#learn article.lesson footer button.opl-link', 'pairedt', { name: 'IS-7-sheet-from-learn.png' });
    assert.deepEqual(p.errors, []);
  } finally { await b.close(); }
});

test('text from a sheet reaches the page as text, never as markup; a click outside the box closes it', async () => {
  const b = await chromium.launch();
  try {
    const p = await openResult(b, SHEETS.plants, { id: 'welch' }, { width: 1366, height: 768 });
    await p.waitForSelector('#result .tests .opi');
    await p.evaluate(() => { const s = window.TALLY_ONE_PAGERS.welch; s.for = '<img src=x onerror="window.__bad=1"><b>bold</b>'; s.svg = '<svg xmlns="http://www.w3.org/2000/svg"><script>window.__bad=2</script></svg>'; });
    await p.click('#result .tests > .opi[data-sheet="welch"]');
    await p.waitForSelector('dialog.oneP[open]');
    const r = await p.evaluate(() => { const d = document.querySelector('dialog.oneP'); return { text: d.querySelector('section p').textContent, tags: d.querySelector('section p').children.length, bad: window.__bad || 0 }; });
    assert.equal(r.text, '<img src=x onerror="window.__bad=1"><b>bold</b>');
    assert.equal(r.bad, 0);
    await p.mouse.click(5, 5);
    await p.waitForFunction(() => !document.querySelector('dialog.oneP'));
    assert.deepEqual(p.errors, []);
  } finally { await b.close(); }
});
