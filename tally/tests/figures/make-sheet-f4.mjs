// Draws the F4 options into one PNG sheet with Playwright (Chromium), at true size and 2x, for a person to look at:
// axis start, end and step; a cut axis with its break mark; the interval behind with a shape; the holder interval
// over and behind; marks hidden in the pairs and differences graphs.
// Run from tally/:  node tests/figures/make-sheet-f4.mjs   (writes tests/figures/golden/sheet-f4.png)
// MIT License, Copyright (c) 2026 Daniel Brady.
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { createRequire } from 'node:module';
import { here, tally, src, FILES, fixtureFigure } from './load.mjs';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const ctx = {};
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(tally, 'source', 'web', 'stats.js'), 'utf8'), ctx);
for (const f of [...FILES, 'graphs.js', 'graphs-more.js']) vm.runInContext(fs.readFileSync(path.join(src, f), 'utf8'), ctx);
const F = ctx.TallyFigures, G = F.graphs;
const fig = (y = {}, iv, over) => { const f = fixtureFigure(F); Object.assign(f.style.ticks.y, y); if (iv) f.style.interval = iv; if (over) f.overrides = over; return f; };
const two = { yTitle: 'Weight (g)', xTitle: 'Diet', groups: [{ name: 'Chow', values: [12, 14, 15, 15.5, 17, 18, 21] }, { name: 'High fat', values: [20, 22, 23, 25, 26, 28, 40] }] };
const holders = { yTitle: 'Weight (g)', xTitle: 'Diet', groups: [
  { name: 'Chow', holders: [{ name: 'v1', values: [10, 12, 13] }, { name: 'v2', values: [14, 15, 16] }, { name: 'v3', values: [11, 13, 15] }] },
  { name: 'High fat', holders: [{ name: 'v4', values: [18, 20, 22] }, { name: 'v5', values: [19, 23, 24] }, { name: 'v6', values: [21, 22, 26] }] }] };
const pairs = { yTitle: 'Score', groups: [{ name: 'Before', values: [10, 12, 13, 15, 16] }, { name: 'After', values: [12, 15, 14, 19, 18] }] };
const cells = [
  ['axis 0 to 50, step 10', G.dots(fig({ from: 0, to: 50, step: 10 }, { shape: 'caps', place: 'over' }), two)],
  ['axis to 30, cut: true (break mark)', G.dots(fig({ from: 10, to: 30, step: 5, cut: true }, { shape: 'caps', place: 'over' }), two)],
  ['behind, band: false, slim (bar behind)', G.dots(fig({}, { shape: 'slim', place: 'behind', band: false }), two)],
  ['behind, band: false, caps', G.dots(fig({}, { shape: 'caps', place: 'behind', band: false }), two)],
  ['holder, over, caps', G.holder(fig({}, { shape: 'caps', place: 'over' }), holders)],
  ['holder, behind (band)', G.holder(fig({}, { shape: null, place: 'behind' }), holders)],
  ['holder, behind, band: false, caps', G.holder(fig({}, { shape: 'caps', place: 'behind', band: false }), holders)],
  ['pairs, points hidden', G.paired(fig({}, null, { points: { hidden: true } }), pairs)],
  ['differences (paired), points hidden', G.diff(fig({}, null, { points: { hidden: true } }), Object.assign({ paired: true }, pairs))],
];
for (const [n, r] of cells) if (!r.ok) throw new Error(n + ': ' + r.reason);
const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const html = `<!doctype html><meta charset="utf-8"><style>body{margin:12px;background:#fff;font:11px sans-serif}
main{display:grid;grid-template-columns:repeat(3,max-content);gap:14px}figure{margin:0}figure div{outline:1px solid #ddd}figcaption{color:#555;margin-top:3px}</style><main>${cells.map(([n, r]) => `<figure><div>${r.svg}</div><figcaption>${esc(n)}</figcaption></figure>`).join('')}</main>`;
const browser = await chromium.launch();
const page = await browser.newPage({ deviceScaleFactor: 2 });
await page.setContent(html);
await page.screenshot({ path: path.join(here, 'golden', 'sheet-f4.png'), fullPage: true });
await browser.close();
