// Job figure-fix, part 1 (5 Dec 2026), done as a person would see it: in Tally.html, four projects with a result
// (two groups of numbers, paired before and after, skewed data with a rank test, a dose curve) open Figures with four
// tabs and the right graph chosen; hovering a graph previews it; a graph that does not fit asks once and leaves a note
// that can be deleted. With FIX_SHOTS=1 the screens are saved in docs/jobs/figure-fix-2026-12-05/ at both window sizes.
// Run from tally/: node --test source/web/figure-page/test/figure-fix.walk.browser.test.mjs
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
const tally = path.join(here, '..', '..', '..');
const SHOTS = process.env.FIX_SHOTS ? path.join(tally, 'docs', 'jobs', 'figure-fix-2026-12-05') : null;
const csv = rows => rows.map(r => r.join(',')).join('\n');
const meta = roles => ({ cols: roles.map(() => ({})), marks: {}, labels: { sheet: { layout: 'long', together: false }, cols: roles.map(role => ({ role })) } });
const v = (n, a, s, k = 7) => Array.from({ length: n }, (_, i) => (a + s * ((i * k) % n) / n).toFixed(1));
/* (a) two groups of numbers, Welch */
const two = [['Mouse', 'Diet', 'Weight (g)'], ...v(10, 20, 6).map((x, i) => ['M' + (i + 1), 'Chow', x]), ...v(10, 23, 6, 3).map((x, i) => ['M' + (i + 11), 'Fat', x])];
/* (b) paired: each person with both drinks */
const f0 = v(8, 150, 20), paired = [['Person', 'Drink', 'Force (N)'], ...f0.map((x, i) => ['P' + (i + 1), 'Placebo', x]), ...f0.map((x, i) => ['P' + (i + 1), 'Caffeine', (+x + 4 + (i % 3)).toFixed(1)])];
/* (c) skewed, rank test */
const sk = (n, b) => Array.from({ length: n }, (_, i) => (b * Math.exp(((i * 5) % n) / 4)).toFixed(1));
const skewed = [['Plot', 'Field', 'Worms per m2'], ...sk(12, 2).map((x, i) => ['A' + (i + 1), 'Grazed', x]), ...sk(12, 3).map((x, i) => ['B' + (i + 1), 'Ungrazed', x])];
/* (d) a dose curve: four-parameter logistic, bottom 2, top 10, EC50 1 µM */
const doses = [0.01, 0.03, 0.1, 0.3, 1, 3, 10, 30, 100], dose = [['Well', 'Dose (µM)', 'Signal'], ...doses.flatMap((c, j) => [0, 1, 2].map(k => ['W' + (j * 3 + k + 1), String(c), (2 + 8 / (1 + 1 / c) + (k - 1) * 0.2).toFixed(2)]))];
const project = (id, name, rows, planned) => ({ id, folder: null, name, title: name, example: null, plan: { answers: {}, sealed: null }, sheet: { csv: csv(rows), meta: meta(['id', 'given', 'measure']) }, result: { planned: { id: planned } }, at: 1 });
const STORE = { v: 1, folders: [], projects: [project('p-two', 'Mouse weight', two, 'welch'), project('p-pair', 'Caffeine and grip', paired, 'pairedt'), project('p-skew', 'Worms in fields', skewed, 'mannwhitney'), project('p-dose', 'Dose and signal', dose, 'fourpl')] };
const CASES = [['p-two', 'a-two-groups', 'dots'], ['p-pair', 'b-paired', 'lines'], ['p-skew', 'c-skewed-ranks', 'median'], ['p-dose', 'd-dose-curve', 'curve']];
const SIZES = [[1366, 689], [1280, 641]];

test('Tally.html: four tabs; each design opens with its best graph; hover previews; Does not fit asks and leaves a deletable note', { skip: chromium ? false : 'Playwright is not installed', timeout: 300000 }, async () => {
  execFileSync(process.execPath, [path.join(tally, 'build.mjs')], { stdio: 'ignore', cwd: tally });
  const b = await chromium.launch();
  try {
    for (const [w, hgt] of SIZES) {
      const c = await b.newContext({ viewport: { width: w, height: hgt }, deviceScaleFactor: SHOTS ? 2 : 1 });
      await c.addInitScript(s => { if (!sessionStorage.getItem('fix-set')) { sessionStorage.setItem('fix-set', '1'); localStorage.setItem('tally.projects', s); } }, JSON.stringify(STORE));
      const p = await c.newPage(), errors = [];
      p.on('pageerror', e => errors.push(String(e))); p.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
      await (await dashFirst(p)).goto(pathToFileURL(path.join(tally, 'Tally.html')).href);
      const shot = async name => { if (SHOTS) await p.screenshot({ path: path.join(SHOTS, `${name}-${w}x${hgt}.png`) }); };
      for (const [id, name, best] of CASES) {
        await p.evaluate(i => window.TallyShell.openProject(i, 'data'), id);
        await p.locator('#rail .nv:has-text("Figures")').click();
        await p.locator('#figures .fig svg.g').waitFor({ timeout: 20000 });
        assert.deepEqual(await p.locator('#figures .tabs [role=tab]').allTextContents(), ['Graph & Stats', 'Points & Lines', 'Axes & Labels', 'Page & Looks'], name);
        await p.click('#figures .tabs >> text=Graph & Stats');
        assert.equal(await p.locator('#figures .gt.on').getAttribute('data-graph'), best, name + ': the best graph is chosen');
        await shot(name);
        /* hover: the figure shows the other graph, nothing is changed */
        const other = p.locator('#figures .gts .gt:not(.on):not(:disabled)').first();
        if (await other.count()) {
          const svg0 = await p.locator('#figures .stage').innerHTML();
          await other.hover(); await p.waitForTimeout(150);
          assert.notEqual(await p.locator('#figures .stage').innerHTML(), svg0, name + ': hover previews');
          if (id === 'p-two') await shot(name + '-hover');
          await p.mouse.move(5, 5); await p.waitForTimeout(100);
          assert.equal(await p.locator('#figures .gt.on').getAttribute('data-graph'), best, name + ': hover changed nothing');
        }
      }
      /* Does not fit, on the two-group project: asks once, then a note that Delete removes */
      await p.evaluate(() => window.TallyShell.openProject('p-two', 'data'));
      await p.locator('#rail .nv:has-text("Figures")').click();
      await p.locator('#figures .fig svg.g').waitFor({ timeout: 20000 });
      await p.click('#figures .tabs >> text=Graph & Stats');
      await p.click('#figures [data-graph="pairs"]');
      assert.match(await p.locator('#figures .dlg h3').textContent(), /does not fit these data/);
      await shot('e-does-not-fit-ask');
      await p.click('#figures .dlg .acts button:last-child');
      await p.locator('#figures .fig [data-el="note"]').waitFor();
      await shot('f-note-on-figure');
      await p.click('#figures .fig [data-el="note"] text');
      await p.keyboard.press('Delete');
      assert.equal(await p.locator('#figures .fig [data-el="note"]').count(), 0, 'the note is deleted');
      assert.deepEqual(errors, []);
      await c.close();
    }
  } finally { await b.close(); }
});
