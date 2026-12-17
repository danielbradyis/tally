// Job trial-words (28 Nov 2026): the words the old Tally screens show about the silkworm example, in the built
// page (Tally.html) in Chromium. Daniel, 18 Nov 2026 (docs/STATE.md, item 8a; ledger L2-506): never "made-up
// data"; say "simulated data". Step 0 first: the message and the About line as they exist.
// Run from tally/: node build.mjs && node --test tests/trial-words-page.test.mjs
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
const MADE_UP = /made[- ]?up/i;

async function open() {
  const b = await chromium.launch(), c = await b.newContext({ viewport: { width: 1440, height: 900 } }), p = await c.newPage();
  const errors = []; p.on('pageerror', e => errors.push(String(e)));
  await (await dashFirst(p)).goto(PAGE);
  await p.evaluate(() => { window.confirm = () => true; });
  return { b, p, errors };
}
/* open the silkworm example the way the start card does, and read the message it shows */
async function example(p) {
  await p.evaluate(() => window.TallyApp.loadExample());
  await p.waitForFunction(() => { const t = window.TallyApp.table(); return t && t.rows === 96; });
  return p.evaluate(() => document.getElementById('msg').textContent);
}
async function about(p) {
  await p.evaluate(() => window.TallyApp.about());
  return p.evaluate(() => [...document.querySelectorAll('dialog.dlg p')].map(x => x.textContent));
}

/* ---------- step 0: what exists ---------- */

test('step 0: opening the silkworm example loads 96 rows and says what the example is', async () => {
  const { b, p, errors } = await open();
  try {
    const msg = await example(p);
    assert.match(msg, /^The silkworm example: 24 larvae weighed on four days\. /);
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('About Tally has no line about the silkworm example (Daniel, 2 Dec 2026)', async () => {
  const { b, p, errors } = await open();
  try {
    const ps = await about(p);
    assert.equal(ps.filter(t => /silkworm/i.test(t)).length, 0);
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

/* ---------- the words Daniel decided (18 Nov 2026) ---------- */

test('opening the silkworm example says "Simulated data for learning."', async () => {
  const { b, p, errors } = await open();
  try {
    assert.equal(await example(p), 'The silkworm example: 24 larvae weighed on four days. Simulated data for learning.');
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('About Tally does not mention the silkworm data (Daniel, 2 Dec 2026)', async () => {
  const { b, p, errors } = await open();
  try {
    assert.ok(!(await about(p)).includes('The example silkworm data are simulated'));
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('"made up" and "made-up" appear nowhere in what the old screens show: the example in Data and Analyse, About, Shortcuts', async () => {
  const { b, p, errors } = await open();
  try {
    const seen = [await example(p)];
    const page = () => p.evaluate(() => document.body.innerText + '\n' + [...document.querySelectorAll('dialog')].map(d => d.textContent).join('\n'));
    seen.push(await page());
    await p.evaluate(() => window.TallyApp.show('analyse')); seen.push(await page());
    await p.evaluate(() => window.TallyApp.about()); seen.push(await page());
    await p.evaluate(() => { document.querySelectorAll('dialog').forEach(d => d.close()); window.TallyApp.shortcuts(); }); seen.push(await page());
    for (const t of seen) assert.doesNotMatch(t, MADE_UP);
    assert.ok(seen.join('\n').length > 2000, 'the screens were read');
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});
