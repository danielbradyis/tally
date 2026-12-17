// Figures block F2, independent check in a real browser (Chromium through Playwright, with Inter 2.x
// installed): the golden SVGs render at their size in mm, text measured by the browser matches our metrics, and
// no two labels overlap and none leaves the figure. Not part of `npm test` (needs a browser):
// run from tally/:  node --test tests/figures/browser.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { here } from './load.mjs';

let chromium = null;
try { chromium = createRequire(import.meta.url)('playwright').chromium; } catch { /* no browser here */ }

test('golden SVGs in Chromium: true size, text widths, no overlaps', { skip: !chromium && 'playwright not installed' }, async () => {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    for (const [file, wMm, hMm] of [['dots-safe-common.svg', 84, 59], ['dots-nature-183.svg', 183, 62]]) {
      const svg = fs.readFileSync(path.join(here, 'golden', file), 'utf8');
      await page.setContent(`<!doctype html><body style="margin:0">${svg}</body>`);
      await page.evaluate(() => document.fonts.ready);
      const r = await page.evaluate(() => {
        const s = document.querySelector('svg'), box = s.getBoundingClientRect(), ctm = s.getScreenCTM();
        const texts = [...s.querySelectorAll('text')].map(t => {
          const b = t.getBoundingClientRect();
          return { str: t.textContent, len: t.getComputedTextLength(), font: getComputedStyle(t).fontFamily, size: Number(t.getAttribute('font-size')), b: { x1: b.left, y1: b.top, x2: b.right, y2: b.bottom } };
        });
        return { w: box.width, h: box.height, scale: ctm.a, texts };
      });
      const px = mm => mm / 25.4 * 96;
      // layout rounds to 1/64 px
      assert.ok(Math.abs(r.w - px(wMm)) < 1 / 32 && Math.abs(r.h - px(hMm)) < 1 / 32, `${file}: ${r.w} x ${r.h} px`);
      assert.ok(Math.abs(r.scale - 96 / 72) < 1e-3, `${file}: one user unit is one point`);
      // widths: browser (with kerning) against our metrics (no kerning), within 3%
      const { text } = (await import('./load.mjs')).load();
      for (const t of r.texts) {
        const mine = text.width(t.str, t.size);
        assert.ok(Math.abs(t.len - mine) <= Math.max(0.03 * mine, 0.2), `${file} "${t.str}": browser ${t.len} pt, ours ${mine} pt`);
        assert.ok(t.b.x1 >= -0.5 && t.b.y1 >= -0.5 && t.b.x2 <= r.w + 0.5 && t.b.y2 <= r.h + 0.5, `${file} "${t.str}" leaves the figure`);
      }
      for (let i = 0; i < r.texts.length; i++) for (let j = i + 1; j < r.texts.length; j++) {
        const a = r.texts[i].b, b = r.texts[j].b;
        assert.ok(a.x2 <= b.x1 || b.x2 <= a.x1 || a.y2 <= b.y1 || b.y2 <= a.y1, `${file}: "${r.texts[i].str}" overlaps "${r.texts[j].str}"`);
      }
      if (process.env.SHOT) await page.screenshot({ path: path.join(process.env.SHOT, file.replace('.svg', '.png')), clip: { x: 0, y: 0, width: r.w, height: r.h } });
    }
  } finally { await browser.close(); }
});
