// Daniel's live test of main ca76cce0 (8 Dec 2026), item 4, in the built page (Tally.html), Chromium:
//  (a) an all-unique ID column (Animal) is never taken as the group; a text column with a few repeated values (Sex) is;
//  (d) the Q-Q points have a thin ring, and the histogram panels share one count scale;
//  (e) at 1366, 1024, 900 and 800 wide every top tab is wholly in view and left of Save, and the sheet keeps at least 400 px beside the pane.
// Screenshots (LIVE_SHOTS=1): docs/jobs/live-fixes-b-2026-12-08/shots/.
// Run from tally/: node build.mjs && node --test tests/live-fixes-b-page.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { dashFirst } from './start-dashboard.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const PAGE = pathToFileURL(path.join(here, '..', 'Tally.html')).href;
const SHOTS = path.join(here, '..', 'docs', 'jobs', 'live-fixes-b-2026-12-08', 'shots');
const { chromium } = createRequire(import.meta.url)('playwright');
const ROWS = ['Animal\tSex\tWeight (g)'];
for (let i = 0; i < 319; i++) ROWS.push(`A${String(i + 1).padStart(3, '0')}\t${i % 2 ? 'Male' : 'Female'}\t${(20 + ((i * 7) % 11) * 0.5 + (i % 2) * 3).toFixed(1)}`);
const shot = (p, name) => (process.env.LIVE_SHOTS === '1' ? p.screenshot({ path: path.join(SHOTS, name) }) : null);

async function open(width) {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width, height: 768 } });
  const errors = []; p.on('pageerror', e => errors.push(String(e)));
  await (await dashFirst(p)).goto(PAGE);
  await p.getByRole('button', { name: 'New Analysis' }).click();
  await p.waitForSelector('#data:not([hidden]) .tq-bar');
  await p.evaluate(t => window.Grid.paste(t), ROWS.join('\n'));
  return { b, p, errors };
}
const descriptives = async p => { await p.click('.tq-fam[data-fam="desc"]'); await p.getByRole('menuitem', { name: 'Summary table', exact: true }).click(); await p.waitForSelector('#qpane .ds-table'); };

test('(a) Animal (319 different values) is never the group; Sex is', async () => {
  const { b, p, errors } = await open(1366);
  try {
    await descriptives(p);
    assert.deepEqual(await p.evaluate(() => [...document.querySelectorAll('#qpane .ds-table thead th')].map(x => x.textContent)), ['', 'Female', 'Male']);
    assert.equal(await p.evaluate(() => { const s = document.querySelector('#qpane .qp-sel select'); return s && s.selectedOptions[0].textContent; }), 'Sex');
    await shot(p, 'a-group-sex-1366.png');
    await p.click('.tq-fam[data-fam="two"]'); await p.getByRole('menuitem', { name: "Welch's t-test", exact: true }).click();
    await p.waitForSelector('#qpane .qp-stat', { timeout: 20000 });
    const g = await p.evaluate(() => window.TallyProjects.project().result.primary.result.groups.map(x => [x.name, x.n]));
    assert.deepEqual(g, [['Female', 160], ['Male', 159]]);
    /* (c) the plain-words P follows the headline's P < 0.001 */
    const words = await p.evaluate(() => document.getElementById('qpane').innerText.replace(/ /g, ' '));
    if (/P < 0\.001/.test(words)) assert.doesNotMatch(words, /1,000,000|100,000|10,000 experiments/);
    await shot(p, 'c-welch-1366.png');
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('(d) Q-Q points with a thin ring; histogram panels on one count scale', async () => {
  const { b, p, errors } = await open(1366);
  try {
    await descriptives(p);
    await p.evaluate(() => window.TallyShell.go('figures'));
    await p.click('#figures [data-fig="qq"]'); await p.waitForSelector('#figures .ds-fig[data-kind="qq"] svg');
    const rings = await p.evaluate(() => [...document.querySelectorAll('#figures .ds-fig svg circle[r="3.5"]')].map(c => c.getAttribute('stroke-width')));
    assert.ok(rings.length >= 300 && rings.every(w => w === '0.5'), 'every Q-Q point has a 0.5 px ring');
    await shot(p, 'd-qq-1366.png');
    await p.click('#figures [data-fig="hist"]'); await p.waitForSelector('#figures .ds-fig[data-kind="hist"] svg');
    const ticks = await p.evaluate(() => [...document.querySelectorAll('#figures .ds-fig > .svgbox > svg > svg')].map(s => [...s.querySelectorAll('text[text-anchor="end"]')].map(t => t.textContent).join(',')));
    assert.equal(ticks.length, 2); assert.equal(ticks[0], ticks[1], 'the same count ticks on both panels');
    await shot(p, 'd-hist-1366.png');
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

for (const width of [1366, 1024, 900, 800]) {
  test(`(e) ${width} wide: every top tab in view beside Save, the sheet not crushed by the pane`, async () => {
    const { b, p, errors } = await open(width);
    try {
      await descriptives(p);
      const m = await p.evaluate(() => {
        const ul = document.querySelector('#rail ul.tabs').getBoundingClientRect(), save = document.querySelector('#rail .file').getBoundingClientRect();
        const tabs = [...document.querySelectorAll('#rail ul.tabs .nv')].map(e => { const r = e.getBoundingClientRect(); return { t: e.textContent.trim(), ok: r.left >= ul.left - 0.5 && r.right <= ul.right + 0.5 && r.right <= save.left }; });
        const grid = document.querySelector('#data > .gwrap').getBoundingClientRect(), pane = document.getElementById('qpane').getBoundingClientRect();
        return { tabs, grid: Math.round(grid.width), pane: Math.round(pane.width), overlap: grid.right > pane.left + 0.5, wide: document.documentElement.scrollWidth <= innerWidth + 1 };
      });
      assert.ok(m.tabs.length >= 5 && m.tabs.every(x => x.ok), JSON.stringify(m.tabs));
      assert.ok(m.grid >= 400, `the sheet is ${m.grid} px wide`); assert.equal(m.overlap, false); assert.equal(m.wide, true, 'no sideways page scroll');
      await shot(p, `e-data-${width}.png`);
      await p.evaluate(() => window.TallyShell.go('result')); await p.waitForSelector('#result .ds-table');
      await shot(p, `e-result-${width}.png`);
      assert.deepEqual(errors, []);
    } finally { await b.close(); }
  });
}

test('(a) two values in each group (A, A, B, B) is still read as grouped', async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1366, height: 768 } });
  try {
    await (await dashFirst(p)).goto(PAGE); await p.getByRole('button', { name: 'New Analysis' }).click(); await p.waitForSelector('#data:not([hidden]) .tq-bar');
    await p.evaluate(t => window.Grid.paste(t), 'Group\tValue\nA\t1.2\nA\t1.4\nB\t2.1\nB\t2.5');
    await descriptives(p);
    assert.deepEqual(await p.evaluate(() => [...document.querySelectorAll('#qpane .ds-table thead th')].map(x => x.textContent)), ['', 'A', 'B']);
  } finally { await b.close(); }
});
