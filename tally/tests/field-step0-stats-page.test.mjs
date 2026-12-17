// Job chooser-a, step 0 (1 Dec 2026): the field window on the second page that packs field.js, Tally-stats.html
// (build-stats.mjs): "Use Tally stats" asks the field once; Skip or Escape go on to the empty sheet and keep the record
// "tally.field"; asked again only while nothing is kept. Step 3 changes the window itself; these hold after it.
// Run from tally/: node build-stats.mjs && node --test tests/field-step0-stats-page.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { dashFirst } from './start-dashboard.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const PAGE = pathToFileURL(path.join(here, '..', 'Tally-stats.html')).href;
const { chromium } = createRequire(import.meta.url)('playwright');

async function start() {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = []; p.on('pageerror', e => errors.push(String(e)));
  await (await dashFirst(p)).goto(PAGE);
  return { b, p, errors };
}
const win = p => p.evaluate(() => { const d = document.querySelector('dialog.fwin'); return d && d.open ? { h: d.querySelector('h1').textContent, skip: !!d.querySelector('[data-act=skip]'), choose: !!d.querySelector('[data-act=choose]') } : null; });
const record = p => p.evaluate(() => JSON.parse(localStorage.getItem('tally.field') || 'null'));
const useCard = p => p.click('.float.live >> nth=1');   // the cards are: plan (not live), analyse, use

for (const how of ['skip', 'escape']) {
  test('Tally stats page: "Use Tally stats" asks the field once; ' + how + ' goes on to the empty sheet and is remembered', async () => {
    const { b, p, errors } = await start();
    try {
      assert.equal(await win(p), null, 'not asked on the start page');
      await useCard(p);
      assert.deepEqual(await win(p), { h: 'Which field of research do you work in?', skip: true, choose: true });
      if (how === 'skip') await p.click('dialog.fwin [data-act=skip]'); else await p.keyboard.press('Escape');
      assert.equal(await win(p), null); assert.equal(await p.locator('.p-empty').count(), 1, 'the empty sheet follows');
      const r = await record(p); assert.deepEqual([r.v >= 1, r.skipped], [true, true]);
      await p.evaluate(() => document.querySelector('.p-empty') && window.TS && window.TS.showStart && window.TS.showStart());
      assert.deepEqual(errors, []);
    } finally { await b.close(); }
  });
}

test('Tally stats page: a field kept is not asked again', async () => {
  const { b, p, errors } = await start();
  try {
    await p.evaluate(() => localStorage.setItem('tally.field', JSON.stringify({ v: 1, field: 'life.plants', skipped: false })));
    await p.reload();
    await useCard(p);
    assert.equal(await win(p), null); assert.equal(await p.locator('.p-empty').count(), 1);
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});
