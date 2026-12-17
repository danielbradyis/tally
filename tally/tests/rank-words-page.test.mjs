// The Result page words which group is higher in a rank test from the ranks, as the report does (job rank-words,
// 29 Nov 2026): Mann-Whitney from the probability of superiority, Kruskal-Wallis from the sign of Dunn's z, never from
// the sign of the typical (Hodges-Lehmann) difference, which is 0 with these tied values (report-test LOG-writer.md).
// Run from tally/: node build.mjs && node --test tests/rank-words-page.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { dashFirst } from './start-dashboard.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { seedSilk } from './silk-seed.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const PAGE = pathToFileURL(path.join(here, '..', 'Tally.html')).href;
const { chromium } = createRequire(import.meta.url)('playwright');
const TIED = JSON.parse(fs.readFileSync(path.join(here, 'refs-report-test.json'), 'utf8')).tied;   /* SciPy 1.18.1 */

/* the example's sheet with its cocoon weights swapped for the tied values, then the plan's test, as the question flow writes it */
async function runTied(p, id, groups) {
  await seedSilk(p); await (await dashFirst(p)).goto(PAGE);
  await p.evaluate(() => window.TallyShell.openProject('p-silk', 'data'));
  await p.evaluate(([groups, values]) => {
    const t = window.TallyApp.table(), col = re => t.cols.find(c => re.test(c.name));
    const diet = groups.flatMap(g => values[g].map(() => g)), cocoon = groups.flatMap(g => values[g].map(v => v.toFixed(2)));
    for (const c of t.cols) c.cells = diet.map((_, i) => c.cells[i % t.rows]);
    t.rows = diet.length; col(/^Diet/).cells = diet; col(/^Cocoon/).cells = cocoon;
    const w = t.cols.find(c => /^Worm/.test(c.name)); if (w) w.cells = diet.map((_, i) => 'T' + String(i + 1).padStart(2, '0'));
    window.TallyApp.changed();
  }, [groups, TIED.groups]);
  await p.waitForTimeout(600);
  await p.evaluate(([id, groups]) => { const a = window.TallyProjects.project().plan.answers; a.groups = groups;
    a.flow = { rows: [['Test', id]], choice: { id, name: window.TrialChoice.TEST_NAMES[id], factors: 'one', k: groups.length } }; window.TallyProjects.save(); window.TallyApp.show('result'); }, [id, groups]);
  await p.click('#result .trow'); await p.click('#result .btn.primary');
  await p.waitForFunction(() => !!window.TallyProjects.project().result && !!document.querySelector('#result .rcols'), null, { timeout: 30000 });
  return p.evaluate(() => ({ test: window.TallyProjects.project().result.primary.test, pr: window.TallyProjects.project().result.primary.result, text: document.querySelector('#result').innerText }));
}

test('rank tests with tied values: the Result page says "higher on Blend", from the ranks, as the report does', async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = []; p.on('pageerror', e => errors.push(String(e)));
  try {
    /* Mann-Whitney, Leaf 12 x 1.70 against Blend 7 x 1.70 and 5 x 1.80: typical difference 0, P < 0.05 */
    const mw = await runTied(p, 'mannwhitney', ['Leaf', 'Blend']);
    assert.equal(mw.test, 'mannwhitney'); assert.equal(mw.pr.effect.estimate, 0); assert.ok(mw.pr.test.p < 0.05);
    assert.ok(Math.abs(mw.pr.test.p - TIED.mannwhitney.p) < 1e-6, 'P as SciPy');
    /* no design: nothing is known to be given, so "in" (persona fixes, 9 Dec 2026, item 4); "on" only for a treatment the plan names */
    assert.match(mw.text, /higher in the Blend group than in the Leaf group/);
    assert.doesNotMatch(mw.text, /lower in (the )?Blend|higher in (the )?Leaf/);
    /* Kruskal-Wallis, every pair: Blend ranks above Leaf and above Pellet (Dunn's z), each typical difference 0 */
    const kw = await runTied(p, 'kruskal', ['Leaf', 'Blend', 'Pellet']);
    assert.equal(kw.test, 'kruskal'); assert.ok(Math.abs(kw.pr.test.value - TIED.kruskal.H) < 1e-6, 'H as SciPy');
    assert.match(kw.text, /higher in the Blend group than in the Leaf group/);
    assert.match(kw.text, /lower in the Pellet group than in the Blend group/);   /* the page names the pair later group first */
    assert.doesNotMatch(kw.text, /lower in (the )?Blend|higher in (the )?Leaf|higher in (the )?Pellet|lower in (the )?Leaf( group)? than in (the )?Blend/);
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});
