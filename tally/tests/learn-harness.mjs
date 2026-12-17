// Shared by the Learn number tests (job learn-engine, 1 Dec 2026): opens each Learn lesson in the built page (Tally.html),
// with Math.random fixed so a lesson's own start is the same every time, and reads the numbers the page shows.
// MIT License, Copyright (c) 2026 Daniel Brady.
import { dashFirst } from './start-dashboard.mjs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
export const PAGE = pathToFileURL(path.join(here, '..', 'Tally.html')).href;
export const IDS = ['generate', 'pictures', 'threed', 'param', 'squares', 'pvalue', 'independence', 'normality', 'variance', 'outliers'];
const { chromium } = createRequire(import.meta.url)('playwright');

export async function openPage() {
  const b = await chromium.launch(), c = await b.newContext({ viewport: { width: 1366, height: 768 } }), p = await c.newPage();
  const errors = []; p.on('pageerror', e => errors.push(String(e)));
  await c.addInitScript(() => { Math.random = () => 0.5; });
  await (await dashFirst(p)).goto(PAGE);
  await p.waitForFunction(() => window.TallyApp && window.Learn && window.TallyEngine);
  await p.evaluate(() => window.TallyEngine.ready);
  return { b, p, errors };
}
/* the numbers a lesson shows now: every readout, the progress note, and the data-tip of every bar of a rate chart */
export const shown = p => p.evaluate(() => {
  const L = document.querySelector('#learn');
  const clean = s => s.replace(/\s+/g, ' ').trim();
  return {
    readouts: [...L.querySelectorAll('.readout')].map(n => clean(n.innerText)),
    notes: [...L.querySelectorAll('p.note[aria-live]')].map(n => clean(n.innerText)).filter(Boolean),
    tips: [...L.querySelectorAll('rect[data-tip]')].map(n => n.getAttribute('data-tip')).filter(t => /\d+ of \d+ \(/.test(t)),
  };
});
export async function openLesson(p, id) {
  await p.evaluate(id => window.TallyApp.openLesson(id), id);
  await p.waitForSelector('#learn article.lesson .figure svg', { state: 'attached', timeout: 20000 });
  await p.waitForTimeout(400);
}
/* lessons 6 to 9 have a run button: click it and wait until the progress note no longer says "Running" */
export const RUNS = { pvalue: 'Shuffle 1,000', independence: 'Run 1,000 experiments', normality: 'Run 1,000 samples', variance: 'Run 2,000 experiments' };
export async function runIt(p, id) {
  await p.getByRole('button', { name: RUNS[id], exact: true }).click();
  if (id === 'pvalue') { await p.waitForTimeout(500); return; }
  await p.waitForFunction(() => { const n = document.querySelector('#learn p.note[aria-live]'); return n && n.textContent && !/^Running/.test(n.textContent); }, null, { timeout: 170000 });
  await p.waitForTimeout(300);
}
export async function allLessons() {
  const { b, p, errors } = await openPage(), out = {};
  try {
    for (const id of IDS) {
      await openLesson(p, id);
      out[id] = { start: await shown(p) };
      if (RUNS[id]) { await runIt(p, id); out[id].after = await shown(p); }
    }
  } finally { await b.close(); }
  if (errors.length) out.errors = errors;
  return out;
}
