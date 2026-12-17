// Figures block F3, independent check in a real browser (Chromium through Playwright) of every golden SVG of F3
// tasks 1 to 3 (graph-*.svg): true size in mm, browser text widths against our metrics, no label overlapping another
// or leaving the figure, and every mark the reader must see (summary, interval, holder means, zero line) showing on
// top over enough of its own area. Not part of `npm test` (needs a browser):
// run from tally/:  npm run test:figures-browser      (SHOT=<folder> also saves a PNG of each)
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { here, load } from './load.mjs';

let chromium = null;
try { chromium = createRequire(import.meta.url)('playwright').chromium; } catch { /* no browser here */ }

const GOLDEN = path.join(here, 'golden');
export const goldenFiles = () => fs.readdirSync(GOLDEN).filter(f => /^graph-.*\.svg$/.test(f)).sort();
// Marks that must be seen. For each drawn shape, the share of its painted area that is topmost (not under another
// shape) must reach MIN_SHOWN; a group drawn behind the points (opacity attribute) needs MIN_BEHIND, since there the
// points are meant to lie over it and only its ends and edges show.
export const MUST_SEE = ['summary', 'interval', 'holders', 'zero'];
export const MIN_SHOWN = 0.5, MIN_BEHIND = 0.1;
// Found by this check on the task 1 and 2 goldens (18 November 2026) and kept: each is a drawing order those tasks chose
// on purpose (points over the box, the holder means and the side means), and changing it would change a golden file,
// which task 3 may not do. Listed in NOTES-F3.md as open points for the owner. Any other finding fails.
export const KNOWN = [
  'graph-paired.svg: summary line #1: 37% on top', 'graph-paired.svg: summary line #2: 37% on top',   // side means under points
  'graph-holder.svg: holders rect #6: 46% on top',     // a holder mean under its own points (percentages re-pinned for Inter, 2 Dec 2026)
  'graph-paired-by.svg: summary line #1: 33% on top',   // task 3, same drawing order as task 2's paired, kept alike
];
// The box graph's whiskers are drawn over the dots since 2 Dec 2026 (graphs.js box): its six allowances are gone.

/* In the page: per must-see shape, sample its painted area on a grid (0.25 pt) and count the samples where the shape
   itself is the topmost element. */
function measure(mustSee) {
  const s = document.querySelector('svg'), box = s.getBoundingClientRect(), ctm = s.getScreenCTM();
  const texts = [...s.querySelectorAll('text')].map(t => {
    const b = t.getBoundingClientRect();
    return { str: t.textContent, len: t.getComputedTextLength(), size: Number(t.getAttribute('font-size')), b: { x1: b.left, y1: b.top, x2: b.right, y2: b.bottom } };
  });
  const marks = [];
  for (const id of mustSee) {
    const g = s.querySelector(`[data-el="${id}"]`);
    if (!g) continue;
    const behind = g.hasAttribute('opacity');
    for (const el of g.querySelectorAll('line, path, rect, circle, polygon, polyline, ellipse')) {
      const bb = el.getBBox(), sw = Number(el.getAttribute('stroke-width') || 0), pad = sw / 2 + 0.5;
      const pt = s.createSVGPoint();
      let painted = 0, top = 0;
      const step = 0.25;
      for (let x = bb.x - pad; x <= bb.x + bb.width + pad; x += step) for (let y = bb.y - pad; y <= bb.y + bb.height + pad; y += step) {
        pt.x = x; pt.y = y;
        const fill = el.getAttribute('fill');
        const inFill = fill !== 'none' && el.tagName !== 'line' && el.isPointInFill(pt);
        const inStroke = el.getAttribute('stroke') && el.getAttribute('stroke') !== 'none' && el.isPointInStroke(pt);
        if (!inFill && !inStroke) continue;
        painted++;
        const sp = pt.matrixTransform(ctm);
        if (document.elementFromPoint(sp.x, sp.y) === el) top++;
      }
      marks.push({ id, tag: el.tagName, behind, painted, top });
    }
  }
  return { w: box.width, h: box.height, scale: ctm.a, texts, marks };
}

export async function checkSvg(page, svg) {
  await page.setContent(`<!doctype html><body style="margin:0">${svg}</body>`);
  await page.evaluate(() => document.fonts.ready);
  return page.evaluate(measure, MUST_SEE);
}

export function problems(file, svg, r, text) {
  const out = [];
  const px = mm => mm / 25.4 * 96;
  const [, wMm, hMm] = svg.match(/^<svg[^>]* width="([\d.]+)mm" height="([\d.]+)mm"/).map(Number);
  if (!(Math.abs(r.w - px(wMm)) < 1 / 32 && Math.abs(r.h - px(hMm)) < 1 / 32)) out.push(`size ${r.w} x ${r.h} px, not ${wMm} x ${hMm} mm`);
  if (!(Math.abs(r.scale - 96 / 72) < 1e-3)) out.push('one user unit is not one point');
  for (const t of r.texts) {
    const mine = text.width(t.str, t.size);
    if (!(Math.abs(t.len - mine) <= Math.max(0.03 * mine, 0.2))) out.push(`"${t.str}" width: browser ${t.len} pt, ours ${mine} pt`);
    if (!(t.b.x1 >= -0.5 && t.b.y1 >= -0.5 && t.b.x2 <= r.w + 0.5 && t.b.y2 <= r.h + 0.5)) out.push(`"${t.str}" leaves the figure`);
  }
  for (let i = 0; i < r.texts.length; i++) for (let j = i + 1; j < r.texts.length; j++) {
    const a = r.texts[i].b, b = r.texts[j].b;
    if (!(a.x2 <= b.x1 || b.x2 <= a.x1 || a.y2 <= b.y1 || b.y2 <= a.y1)) out.push(`"${r.texts[i].str}" overlaps "${r.texts[j].str}"`);
  }
  r.marks.forEach((m, k) => {
    const share = m.painted ? m.top / m.painted : 0;
    if (share < (m.behind ? MIN_BEHIND : MIN_SHOWN)) out.push(`${m.id} ${m.tag} #${k}: ${(100 * share).toFixed(0)}% on top`);
  });
  return out.map(p => `${file}: ${p}`);
}

test('F3 golden SVGs in Chromium: true size, text widths, no overlaps, must-see marks on top', { skip: !chromium && 'playwright not installed' }, async () => {
  const browser = await chromium.launch();
  const { text } = load();
  try {
    const page = await browser.newPage();
    const all = [];
    const files = goldenFiles();
    assert.ok(files.length >= 16, `${files.length} golden files`);
    for (const file of files) {
      const svg = fs.readFileSync(path.join(GOLDEN, file), 'utf8');
      const r = await checkSvg(page, svg);
      assert.ok(r.marks.length > 0 || /graph-(violin)/.test(file), `${file}: no must-see mark found`);
      if (process.env.VERBOSE) for (const m of r.marks) console.log(file, m.id, m.tag, m.behind ? 'behind' : '', m.top + '/' + m.painted);
      all.push(...problems(file, svg, r, text));
      if (process.env.SHOT) await page.screenshot({ path: path.join(process.env.SHOT, file.replace('.svg', '.png')), clip: { x: 0, y: 0, width: r.w, height: r.h } });
    }
    assert.deepEqual(all.filter(p => !KNOWN.includes(p)), []);
    assert.deepEqual(KNOWN.filter(p => !all.includes(p)), [], 'a known finding is gone: remove it from KNOWN');
  } finally { await browser.close(); }
});

test('the check itself finds a hidden mark, overlapping labels, a label outside and a wrong scale', { skip: !chromium && 'playwright not installed' }, async () => {
  const browser = await chromium.launch();
  const { text } = load();
  try {
    const page = await browser.newPage();
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="50mm" height="40mm" viewBox="0 0 100 100" font-family="\'Inter\', Arial, sans-serif">'
      + '<g data-el="summary"><line x1="10" y1="50" x2="40" y2="50" stroke="#000" stroke-width="2"/></g>'
      + '<g data-el="points"><rect x="5" y="40" width="40" height="20" fill="#0072b2"/></g>'
      + '<text x="60" y="20" font-size="8">Alpha</text><text x="62" y="22" font-size="8">Beta</text><text x="95" y="90" font-size="8">Outside</text></svg>';
    const r = await checkSvg(page, svg);
    const p = problems('t.svg', svg, r, text);
    assert.ok(p.includes('t.svg: summary line #0: 0% on top'), p.join('\n'));
    assert.ok(p.includes('t.svg: "Alpha" overlaps "Beta"'), p.join('\n'));
    assert.ok(p.includes('t.svg: "Outside" leaves the figure'), p.join('\n'));
    assert.ok(p.includes('t.svg: one user unit is not one point'), p.join('\n'));   // a 100-unit viewBox on 50 mm
  } finally { await browser.close(); }
});
