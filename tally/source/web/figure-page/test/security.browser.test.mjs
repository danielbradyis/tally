// The figure page: downloads, hostile text from a study, and every visible word through TALLY_T.tr.
// MIT License, Copyright (c) 2026 Daniel Brady.
import { dashFirst } from '../../../../tests/start-dashboard.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { here } from './load.mjs';

let chromium = null;
for (const from of [import.meta.url, '/opt/node-tools/x.js']) { try { ({ chromium } = createRequire(from)('playwright')); break; } catch { /* next */ } }
const skip = chromium ? false : 'Playwright is not installed';
if (chromium) execFileSync(process.execPath, [path.join(here, 'build.mjs')], { stdio: 'ignore' });
const url = pathToFileURL(path.join(here, 'figure-page.html')).href;
async function open(hash = '') {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1366, height: 768 }, acceptDownloads: true }), errors = [];
  p.on('pageerror', e => errors.push(String(e))); p.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await (await dashFirst(p)).goto(url + hash);
  return { b, p, errors };
}

test('Download: PNG, SVG, PDF and Word files are made from the figure as shown', { skip, timeout: 120000 }, async () => {
  const { b, p, errors } = await open();
  try {
    const want = { 'PNG, 300 dpi': [/^Figure-1\.png$/, [0x89, 0x50, 0x4e, 0x47]], SVG: [/^Figure-1\.svg$/, [0x3c]], PDF: [/^Figure-1\.pdf$/, [0x25, 0x50, 0x44, 0x46]], Word: [/^Figure-1\.docx$/, [0x50, 0x4b]] };
    for (const [item, [name, magic]] of Object.entries(want)) {
      await p.click('.tbar .dl');
      const [d] = await Promise.all([p.waitForEvent('download', { timeout: 60000 }), p.click(`.dlmenu >> text="${item}"`)]);
      assert.match(d.suggestedFilename(), name);
      const head = [...fs.readFileSync(await d.path()).subarray(0, magic.length)];
      assert.deepEqual(head, magic, item);
    }
    assert.match(await p.textContent('.stat'), /Saved Figure-1\.docx/);
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('hostile names from a study reach the page as text only', { skip }, async () => {
  const { b, p, errors } = await open();
  try {
    const bad = '<img src=x onerror="window.hit=1">';
    await p.evaluate(bad => {
      const S = JSON.parse(JSON.stringify(window.TALLY_SILKWORM));
      S.title = bad; S.subject = bad; S.measures[0].name = bad; S.measures[0].groups[0].name = bad; S.measures[0].unit = bad;
      window.figurePage.unmount(); window.figurePage = window.TallyFigurePage.mount(document.getElementById('main'), { study: S });
    }, bad);
    await p.click('.tbar >> text=Table');
    await p.click('.tabs >> text=Graph');
    await p.waitForTimeout(200);
    assert.equal(await p.locator('#main img').count(), 0);
    assert.equal(await p.evaluate(() => window.hit), undefined);
    assert.ok((await p.textContent('.cap')).includes(bad), 'shown as the words it is');
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('every visible word goes through TALLY_T.tr (pseudo-language check)', { skip }, async () => {
  const { b, p, errors } = await open();
  try {
    const unwrapped = await p.evaluate(async () => {
      const T = window.TALLY_T, plain = T.tr;
      T.tr = (t, v) => '⟦' + plain(t, v) + '⟧';
      // data, a figure's own name, and symbols (P, mm, pt) are not words to translate
      const S = window.TALLY_SILKWORM, data = new Set([...window.figurePage.state.figures.map(f => f.name), 'P', 'mm', 'pt', S.title, ...S.measures.flatMap(m => [m.name, m.unit, ...m.groups.map(g => g.name)])]);
      const bad = new Set();
      const look = () => {
        const w = document.createTreeWalker(document.querySelector('.tfp'), NodeFilter.SHOW_TEXT);
        for (let n = w.nextNode(); n; n = w.nextNode()) {
          if (n.parentElement.closest('svg, .nums')) continue;   // the figure itself and the numbers table hold data
          const t = n.textContent.trim();
          if (!t || /^[\d.,\s%+−×()A-Hn-]*$/.test(t) || data.has(t) || /^⟦[\s\S]*⟧$/.test(t)) continue;
          bad.add(t);
        }
      };
      const fp = window.figurePage;
      for (const view of ['screen', 'a4', 'publication']) for (const tab of ['graph', 'points', 'axes', 'lines', 'caption', 'page']) { fp.ui.view = view; fp.ui.tab = tab; fp.api.render(); look(); }
      fp.ui.view = 'screen'; fp.ui.menu = true; fp.api.render(); look(); fp.ui.menu = false; fp.ui.reset = { sure: false }; fp.api.render(); look();
      fp.ui.reset = null; fp.ui.dl = true; fp.api.render(); look();
      T.tr = plain;
      return [...bad];
    });
    assert.deepEqual(unwrapped, []);
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});
