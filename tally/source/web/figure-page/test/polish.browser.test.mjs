// Pre-trial polish (5 Dec 2026), in Chromium on the figure page's own build: at every zoom the whole figure can be
// reached by scrolling (Daniel, 5 Dec 2026: "Fix the 200% zoom clipping bug cutting panels off on the right"). Bug found
// at 400 %: the stage centred the figure up and down, so its top was cut off above where scrolling can reach.
// MIT License, Copyright (c) 2026 Daniel Brady.
import { dashFirst } from '../../../../tests/start-dashboard.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { here } from './load.mjs';

let chromium = null;
for (const from of [import.meta.url, '/opt/node-tools/x.js']) { try { ({ chromium } = createRequire(from)('playwright')); break; } catch { /* next */ } }
execFileSync(process.execPath, [path.join(here, 'build.mjs')], { stdio: 'ignore' });
const url = pathToFileURL(path.join(here, 'figure-page.html')).href;
const skip = chromium ? false : 'Playwright is not installed';

test('zoom 150, 200 and 400 %: every edge of the figure can be scrolled into view, and both panels show all three groups', { skip }, async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = []; p.on('pageerror', e => errors.push(String(e)));
  try {
    await (await dashFirst(p)).goto(url);
    for (const z of [150, 200, 400]) {
      await p.evaluate(z => { const a = window.figurePage.api; a.ui.zoom = z; a.render(); }, z);
      const r = await p.evaluate(() => {
        const c = document.querySelector('.tfp .centre'), f = c.querySelector('.stage svg.g'), cr = c.getBoundingClientRect();
        c.scrollTop = 0; c.scrollLeft = 0; const a = f.getBoundingClientRect();
        c.scrollTop = 1e6; c.scrollLeft = 1e6; const e = f.getBoundingClientRect();
        return { top: a.top >= cr.top - 0.5, left: a.left >= cr.left - 0.5, bottom: e.bottom <= cr.bottom + 0.5, right: e.right <= cr.right + 0.5,
          names: [...f.querySelectorAll('[data-el="x-labels"]')].map(g => g.querySelectorAll('text').length) };
      });
      assert.deepEqual(r, { top: true, left: true, bottom: true, right: true, names: [3, 3] }, z + ' %');
    }
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('A4 page and Publication at 150, 200 and 400 %: every edge of the sheet can be scrolled into view', { skip }, async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = []; p.on('pageerror', e => errors.push(String(e)));
  try {
    await (await dashFirst(p)).goto(url);
    for (const view of ['a4', 'publication']) for (const z of [150, 200, 400]) {
      await p.evaluate(([v, z]) => { const a = window.figurePage.api; a.ui.view = v; a.ui.tab = 'page'; a.ui.zoom = z; a.render(); }, [view, z]);
      const r = await p.evaluate(() => {
        const c = document.querySelector('.tfp .sheetbg'), f = c && c.querySelector('.sheetp');
        if (!f) return null;
        const cr = c.getBoundingClientRect(); c.scrollTop = 0; c.scrollLeft = 0; const a = f.getBoundingClientRect();
        c.scrollTop = 1e6; c.scrollLeft = 1e6; const e = f.getBoundingClientRect();
        return { top: a.top >= cr.top - 0.5, left: a.left >= cr.left - 0.5, bottom: e.bottom <= cr.bottom + 1.5, right: e.right <= cr.right + 1.5 };   // a sheet in rem rounds to a whole pixel
      });
      assert.deepEqual(r, { top: true, left: true, bottom: true, right: true }, view + ' ' + z + ' %');
    }
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});
