// Job walk-fix-c (29 Nov 2026), problems 7 and 8 of docs/jobs/engine-review-2026-11-29/verify-out-walk/REPORT.md.
// Run from tally/: node build.mjs && node --test tests/walk-keyboard-page.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
// Since 29 Nov 2026 new data wait for the user to confirm the column names in the right panel (panel.js drawArrive):
// each paste here is confirmed with the panel's own Confirm button, as the user would.
// The guided panel opens by default here (TALLY_GUIDE_DEFAULT, quick.js): since 8 Dec 2026 it opens from "Check which test to use".
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const PAGE = pathToFileURL(path.join(here, '..', 'Tally.html')).href;
const { chromium } = createRequire(import.meta.url)('playwright');
const DATA = 'Mouse ID\tDiet\tW0\tW7\nM1\tLow\t21\t22\nM2\tHigh\t22\t23\nM3\tLow\t23\t24';

async function open() {
  const b = await chromium.launch(), p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  await p.addInitScript(() => { window.TALLY_GUIDE_DEFAULT = true; }); await p.goto(PAGE);
  await p.evaluate(() => { const pr = window.TallyProjects.addProject('Mouse diets', null); window.TallyShell.openProject(pr.id, 'data'); });
  await p.waitForSelector('#rpanel .rp-card');
  await p.evaluate(t => (window.Grid.paste(t), window.document.querySelector('#rpanel [data-act="confirm"]')?.click()), DATA);
  return { b, p };
}
const where = p => p.evaluate(() => { const a = document.activeElement, r = document.getElementById('rpanel'); return { inPanel: !!(r && r.contains(a)), inLab: !!a.closest('.glab'), w: r ? r.offsetWidth : -1, txt: (a.getAttribute('aria-label') || a.textContent || '').slice(0, 60) }; });

test('P7: Tab from the sheet reaches the right panel without opening the label boxes or folding the panel', async () => {
  const { b, p } = await open();
  try {
    await p.focus('.gwrap');
    const seen = [];
    for (let i = 0; i < 30; i++) { await p.keyboard.press('Tab'); const w = await where(p); seen.push(w); if (w.inPanel) break; }
    const last = seen[seen.length - 1];
    assert.ok(last.inPanel, 'the panel is reached');
    assert.ok(seen.every(w => !w.inLab), 'no label box took the focus');
    assert.ok(last.w > 100, 'the panel stays open');
  } finally { await b.close(); }
});

test('P7: Enter on a title makes its label boxes Tab stops; Escape closes them and returns the focus to the sheet', async () => {
  const { b, p } = await open();
  try {
    await p.focus('.gh.lb-open');
    await p.keyboard.press('Enter'); await p.keyboard.press('Tab');
    assert.equal((await where(p)).inLab, true);
    await p.keyboard.press('Escape');
    assert.equal(await p.evaluate(() => document.activeElement.classList.contains('gwrap')), true);
  } finally { await b.close(); }
});

/* problem 8: before the questions are finished no test is offered for before/after (c002) or repeated (c003) data */
import fs from 'node:fs';
const C = n => fs.readFileSync(path.join(here, 'walk-fix-c-data', n), 'utf8');
for (const [name, file] of [['paired (walk c002)', 'c002.txt'], ['repeated (walk c003)', 'c003.txt']]) {
  test(`P8: ${name}: the Result page offers no Welch test before the questions are answered`, async () => {
    const b = await chromium.launch(), p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
    try {
      await p.addInitScript(() => { window.TALLY_GUIDE_DEFAULT = true; }); await p.goto(PAGE);
      await p.evaluate(() => { const pr = window.TallyProjects.addProject('Walk', null); window.TallyShell.openProject(pr.id, 'data'); });
      await p.waitForSelector('#rpanel .rp-card');
      await p.evaluate(t => (window.Grid.paste(t), window.document.querySelector('#rpanel [data-act="confirm"]')?.click()), C(file));
      await p.evaluate(() => { const t = window.TallyApp.table(); t.meta.labels = { sheet: { layout: 'long', differs: 'when' }, cols: [{ role: 'id' }, { role: 'given' }, { role: 'measure' }] }; window.TallyApp.changed(); window.TallyApp.show('result'); });
      await p.waitForSelector('#result .tests');
      const r = await p.evaluate(() => ({ rows: [...document.querySelectorAll('#result .trow')].map(x => x.textContent), wait: !!document.querySelector('#result [data-wait]') }));
      assert.equal(r.wait, true);
      assert.equal(r.rows.some(x => /Welch/.test(x) && /choice/.test(x)), false, JSON.stringify(r.rows));
    } finally { await b.close(); }
  });
}
