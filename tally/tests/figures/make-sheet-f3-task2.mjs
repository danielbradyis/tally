// Renders the golden SVGs of F3 task 2 into one PNG sheet with Playwright (Chromium), at true size and 2x, for a
// person to look at. Run from tally/:  node tests/figures/make-sheet-f3-task2.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { here } from './load.mjs';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const names = ['graph-dots-over-caps', 'graph-dots-behind', 'graph-dots-beside-bracket', 'graph-dots-beside-gap', 'graph-dots-beside-cross',
  'graph-dots-beside-slim', 'graph-dots-by', 'graph-dots-columns', 'graph-holder', 'graph-paired', 'graph-diff-paired', 'graph-diff-control'];
const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const cells = names.map(n => `<figure><div>${fs.readFileSync(path.join(here, 'golden', n + '.svg'), 'utf8')}</div><figcaption>${esc(n)}</figcaption></figure>`).join('');
const html = `<!doctype html><meta charset="utf-8"><style>body{margin:12px;background:#fff;font:11px sans-serif}
main{display:grid;grid-template-columns:repeat(3,max-content);gap:14px}figure{margin:0}figure div{outline:1px solid #ddd}figcaption{color:#555;margin-top:3px}</style><main>${cells}</main>`;
const browser = await chromium.launch();
const page = await browser.newPage({ deviceScaleFactor: 2 });
await page.setContent(html);
await page.screenshot({ path: path.join(here, 'golden', 'sheet-f3-task2.png'), fullPage: true });
await browser.close();
