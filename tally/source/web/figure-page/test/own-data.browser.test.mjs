// Tally.html: Figures draws the open project's own datasheet; the example study only for the untouched example;
// an empty sheet gives one plain line; nested data give one dot per unit. Builds Tally.html first.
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
const tally = path.join(here, '..', '..', '..');
const SILK = /silk|cocoon|larva|leaf|blend|pellet|reared/i;

/* plants in pots: 2 feeds x 3 pots x 4 plants, the feed given to the whole pot (the pot is the unit: n = 6, never 24) */
function plants() {
  const rows = [['Plant', 'Feed', 'Pot', 'Height (cm)', 'Leaves']];
  ['None', 'Nitrate'].forEach((feed, d) => { for (let c = 0; c < 3; c++) for (let i = 0; i < 4; i++) rows.push([`${feed[0]}${c + 1}-${i + 1}`, feed, `${feed[0]}${c + 1}`, String(30 + 6 * d + 2 * c + ((i * 5 + c * 3 + d) % 4) * 0.5), String(8 + 2 * d + ((i + c) % 3))]); });
  return rows.map(r => r.join(',')).join('\n');
}
const project = (id, name, sheet) => ({ id, folder: null, name, title: name, example: null, plan: { answers: {}, sealed: null }, sheet, result: null, at: 1 });
const POTS_META = { cols: [{}, {}, {}, { unit: 'cm' }, {}], marks: {},
  labels: { sheet: { layout: 'long', together: true, reached: 'holder' }, cols: [{ role: 'id' }, { role: 'given' }, { role: 'holder' }, { role: 'measure', unit: 'cm' }, { role: 'measure' }] } };
const STORE = {
  v: 1, folders: [{ id: 'f-diets', name: 'Diet studies', open: true }],
  projects: [
    { id: 'p-silk', folder: 'f-diets', name: 'Silkworm diets', title: 'Diets and silk productivity', example: 'silkdiets', plan: { answers: {}, sealed: null }, sheet: null, result: null, at: 3 },
    project('p-pots', 'Nitrate and height', { csv: plants(), meta: POTS_META }),
    project('p-empty', 'Nothing yet', { csv: '' }),
    /* one cell of Leaves is not a number */
    project('p-bad', 'One bad cell', { csv: plants().split('\n').map((l, i) => (i === 5 ? l.replace(/,[^,]*$/, ',n/a') : l)).join('\n'), meta: POTS_META }),
    /* the second feed has one pot only */
    project('p-one', 'One pot', { csv: plants().split('\n').slice(0, 17).join('\n'), meta: POTS_META }),
  ],
};

test('Tally.html: Figures draws the open project’s own data, the example only for the example, and says why for an empty sheet', { skip: chromium ? false : 'Playwright is not installed', timeout: 180000 }, async () => {
  execFileSync(process.execPath, [path.join(tally, 'build.mjs')], { stdio: 'ignore', cwd: tally });
  const b = await chromium.launch();
  try {
    const c = await b.newContext({ viewport: { width: 1366, height: 768 } });
    await c.addInitScript(s => { if (!sessionStorage.getItem('own-set')) { sessionStorage.setItem('own-set', '1'); localStorage.setItem('tally.projects', s); } }, JSON.stringify(STORE));
    const p = await c.newPage(), errors = [];
    p.on('pageerror', e => errors.push(String(e))); p.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    await (await dashFirst(p)).goto(pathToFileURL(path.join(tally, 'Tally.html')).href);
    const open = async id => { await p.evaluate(i => window.TallyShell.openProject(i, 'data'), id); await p.locator('#rail .nv:has-text("Figures")').click(); };
    const cap = () => p.locator('#figures .cap').textContent();

    /* the user's own nested sheet: its labels, one dot per pot */
    await open('p-pots');
    await p.locator('#figures .fig svg.g').waitFor({ timeout: 20000 });
    assert.match(await cap(), /^Figure 1\. Height \(A\) and Leaves \(B\) by Feed\. Each dot is one pot, the mean of its rows \(n = 3 per group\)\./);
    assert.doesNotMatch(await p.locator('#figures').innerText(), SILK, 'no word of the example on the user’s figure');
    assert.equal(await p.locator('#figures .stat').count(), 0, 'a first visit carries no line about settings');
    const svg = await p.locator('#figures .fig').innerHTML();
    assert.match(svg, /Height \(cm\)/); assert.match(svg, />None</); assert.match(svg, />Nitrate</);
    assert.equal(await p.locator('#figures .fig [data-el="figure"]').count(), 2);
    /* the Table beside it counts the pots */
    await p.click('#figures .tbar >> text=Table');
    assert.deepEqual(await p.locator('#figures table.nums tbody tr:not(.sub) td:first-of-type').allTextContents(), ['3', '3', '3', '3']);
    assert.deepEqual(await p.locator('#figures table.nums tbody tr.sub').allTextContents(), ['A  Height (cm)', 'B  Leaves']);
    /* the measure menu holds the sheet's measures */
    await p.click('#figures .tabs >> text=Graph');
    assert.deepEqual(await p.locator('#figures select[aria-label="Measure"] option').allTextContents(), ['Height', 'Leaves']);

    /* a setting of the figure is kept while the user looks at another page of the project */
    await p.selectOption('#figures select[aria-label="Measure"]', { label: 'Leaves' });
    await p.locator('#rail .nv:has-text("Datasheet")').click();
    await p.locator('#rail .nv:has-text("Figures")').click();
    await p.locator('#figures .fig svg.g').waitFor({ timeout: 20000 });
    assert.match(await cap(), /^Figure 1\. Leaves \(A\) and Leaves \(B\) by Feed\./);
    assert.equal(await p.locator('#figures .tfp').count(), 1, 'one figure page, not one per visit');

    /* a change in the datasheet is drawn at the next visit: the four plants of the first pot now have 99 leaves */
    await p.evaluate(() => { const t = window.TallyApp.table(); for (let r = 0; r < 4; r++) t.cols[4].cells[r] = '99'; });
    await p.locator('#rail .nv:has-text("Datasheet")').click();
    await p.locator('#rail .nv:has-text("Figures")').click();
    await p.locator('#figures .fig svg.g').waitFor({ timeout: 20000 });
    await p.click('#figures .tbar >> text=Table');
    assert.match((await p.locator('#figures table.nums').innerText()).replace(/\s+/g, ' '), /A Leaves None 3 39\.08/, 'the mean of the pot means 99, 9 and 9.25, from the sheet as it is now');

    /* the example project: the example study, as before */
    await open('p-silk');
    await p.locator('#figures .fig svg.g').waitFor({ timeout: 20000 });
    assert.match(await cap(), /^Figure 1\. Silk productivity \(A\) and cocoon weight \(B\) of silkworm larvae on three diets\./);
    assert.equal(await p.locator('#figures .tfp').count(), 1);

    /* an empty sheet: one plain line and nothing else */
    await open('p-empty');
    await p.locator('#figures .none').waitFor({ timeout: 20000 });
    assert.equal(await p.locator('#figures .none').textContent(), 'The datasheet has no values yet, so there is no figure to draw.');
    assert.equal(await p.locator('#figures svg.g').count(), 0);
    assert.equal(await p.locator('#figures .tfp').count(), 1);

    /* a measure column that cannot be read: the other is drawn, and a line names the column and the cell */
    await open('p-bad');
    await p.locator('#figures .fig svg.g').waitFor({ timeout: 20000 });
    /* "n/a" reads as a missing value: Leaves is drawn without that pot, the caption names both measures, and a line counts what was left out */
    assert.match(await cap(), /^Figure 1\. Height \(A\) and Leaves \(B\) by Feed\./);
    assert.match(await p.locator('#figures .skips').innerText(), /^"Leaves": 1 \w+ left out: a value is missing \(1 'n\/a'\)\.$/);
    assert.equal(await p.locator('#figures .skips').isVisible(), true);

    /* a group with one pot: no figure, and the page says why for each column: never a blank */
    await open('p-one');
    await p.locator('#figures .none').waitFor({ timeout: 20000 });
    assert.deepEqual(await p.locator('#figures .none p').allTextContents(), ['"Height (cm)" is not drawn: "Nitrate" has only 1 to count, and a comparison needs at least 2 in each group.', '"Leaves" is not drawn: "Nitrate" has only 1 to count, and a comparison needs at least 2 in each group.']);
    assert.equal(await p.locator('#figures svg.g').count(), 0);

    /* back to the user's own project: its figure again, never the last one shown */
    await open('p-pots');
    await p.locator('#figures .fig svg.g').waitFor({ timeout: 20000 });
    assert.match(await cap(), /by Feed\. Each dot is one pot, the mean of its rows/);

    /* the example once its datasheet is changed is the user's data: drawn from the sheet, not from the example study */
    await p.evaluate(() => window.TallyShell.openProject('p-silk', 'data'));
    await p.evaluate(() => { window.TallyApp.table().cols[2].cells[0] = '9.5'; });
    await p.locator('#rail .nv:has-text("Figures")').click();
    await p.locator('#figures .fig svg.g').waitFor({ timeout: 20000 });
    assert.doesNotMatch(await cap(), /of silkworm larvae on three diets/);
    /* the settings kept for this project drew the example's measures, which this sheet's figure does not have: said in one line, not dropped without a word */
    assert.equal((await p.locator('#figures .stat').innerText()).trim(), 'Your figure settings no longer fit this datasheet, so the figure starts afresh.');
    /* said once: the fresh figure's settings fit at the next visit */
    await p.locator('#rail .nv:has-text("Datasheet")').click();
    await p.locator('#rail .nv:has-text("Figures")').click();
    await p.locator('#figures .fig svg.g').waitFor({ timeout: 20000 });
    assert.equal(await p.locator('#figures .stat').count(), 0);
    await p.click('#figures .tbar >> text=Table');
    assert.match(await p.locator('#figures table.nums').innerText(), /3\.0[0-9]/, 'the changed cocoon weight moves its group’s mean');
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});
