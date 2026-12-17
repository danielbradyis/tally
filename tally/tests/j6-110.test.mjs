// J6 point 110 (Daniel's trial, 3 Dec 2026): "It says what would you like to do and then in red ... mark a group column
// and a measurement column in the data sheet. There's nothing here, so I've hit a dead end." The page held only the
// question and a red line. Now the line is plain text and a button beside it takes the user to the datasheet.
// Checked against main after PR 1801 (no guessing): the page was unchanged there.
// Fixture: the shape of his sheet when he reached the page: cocoon weights and no group column marked.
// Run from tally/: node build.mjs && node --test tests/j6-110.test.mjs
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
const SHOTS = process.env.J6_SHOTS || null;
const SHEET = ['Cocoon weight (g)', '1.72', '1.69', '1.78', '1.87', '1.54', '1.60'].join('\n');

test('110: the result page with no group column marked: the reason in plain text, never red, and a button that opens the datasheet', async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = []; p.on('pageerror', e => errors.push(String(e)));
  try {
    await p.addInitScript(() => { window.TALLY_GUIDE_DEFAULT = true; window.TALLY_FIELD_QUESTION = true; window.TALLY_LABELS_MORE = true; }); await (await dashFirst(p)).goto(PAGE);
    await p.evaluate(() => { const pr = window.TallyProjects.addProject('Silk test', null); window.TallyShell.openProject(pr.id, 'data'); });
    await p.waitForSelector('#rpanel', { state: 'attached' });
    await p.evaluate(t => (window.Grid.paste(t), window.document.querySelector('#rpanel [data-act="confirm"]')?.click()), SHEET);
    await p.evaluate(() => window.TallyShell.go('result'));
    await p.waitForSelector('#result h1');
    const r = await p.evaluate(() => {
      const host = document.getElementById('result'), line = [...host.querySelectorAll('p')].find(e => /Mark a group column/.test(e.textContent));
      const c = line ? /rgba?\((\d+), (\d+), (\d+)/.exec(getComputedStyle(line).color) : null;
      const btn = [...host.querySelectorAll('button')].find(e => e.offsetWidth && /datasheet/i.test(e.textContent));
      return { h: host.querySelector('h1').textContent, line: line ? line.textContent : null, red: !!c && +c[1] > 150 && +c[2] < 90 && +c[3] < 90, btn: btn ? btn.textContent : null };
    });
    assert.equal(r.h, 'What would you like to do?');
    assert.equal(r.line, 'Mark a group column and a measurement column in the datasheet.');
    assert.equal(r.red, false, 'not in red');
    assert.ok(r.btn, 'a way on: a button to the datasheet');
    if (SHOTS) await p.screenshot({ path: path.join(SHOTS, 'j6-110-result-way-on.png') });
    await p.click(`#result button >> text="${r.btn}"`);
    assert.equal(await p.evaluate(() => !document.getElementById('data').hidden), true, 'the datasheet is shown');
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});
