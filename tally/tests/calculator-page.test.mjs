// Job calculator (2 Dec 2026), page part: the calculator panel opens from root.TallyCalc.open(), shows the engine's answers for
// two distributions that match the stored SciPy reference answers (engine/results/test/refs-calculator-1-21.json), and closes.
// Needs the built page: it runs in a segment after `node build.mjs`. Run: node build.mjs && node --test tests/calculator-page.test.mjs
import { dashFirst } from './start-dashboard.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PAGE, chromium } from './browse-helpers.mjs';
const refs = JSON.parse(readFileSync(new URL('../engine/results/test/refs-calculator-1-21.json', import.meta.url), 'utf8')).cases;
const ref = (dist, x) => refs.find(c => c.kind === 'probability' && c.dist === dist && c.x === x);
const near = (got, want) => assert.ok(Math.abs(got - want) <= 1e-9 * Math.max(1, Math.abs(want)) + 1e-15, got + ' vs ' + want);

test('page: open, two distributions against the stored references, close', async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1366, height: 768 } });
  const errs = []; p.on('pageerror', e => errs.push(String(e)));
  try {
    await (await dashFirst(p)).goto(PAGE); await p.evaluate(() => TallyEngine.ready);
    assert.equal(await p.evaluate(() => !!document.querySelector('.tc-panel')), false);
    await p.evaluate(() => TallyCalc.open());
    assert.equal(await p.evaluate(() => !!document.querySelector('.tc-panel')), true);
    await p.click('.tc-panel button.tab:nth-of-type(2)');
    const read = () => p.evaluate(() => [...document.querySelectorAll('.tc-table tr')].map(r => [r.children[0].textContent, Number(r.children[1].textContent)]));
    const fill = async (labels) => { for (const [l, v] of Object.entries(labels)) await p.fill(`.tc-panel input[aria-label="${l}"]`, String(v)); };
    // normal(mean 1, sd 2) at x = 2.3
    await p.selectOption('.tc-panel select', 'normal');
    await fill({ mean: 1, sd: 2, 'Value x': 2.3 });
    let rows = await read(), r = ref('normal', 2.3);
    near(rows[0][1], r.density); near(rows[1][1], r.lower); near(rows[2][1], r.upper);
    // t(df 5) at x = -1.4
    await p.selectOption('.tc-panel select', 't');
    await fill({ df: 5, 'Value x': -1.4 });
    rows = await read(); r = ref('t', -1.4);
    near(rows[0][1], r.density); near(rows[1][1], r.lower); near(rows[2][1], r.upper);
    // a quantile (stored reference: normal(1, 2) p = 0.9 gives 3.5631031310892007)
    await p.selectOption('.tc-panel select', 'normal');
    await fill({ mean: 1, sd: 2, 'Probability p': 0.9 });
    rows = await read(); near(rows[rows.length - 1][1], 3.5631031310892007);
    await p.click('.tc-panel .close');
    assert.equal(await p.evaluate(() => !!document.querySelector('.tc-panel')), false);
    assert.deepEqual(errs, []);
  } finally { await b.close(); }
});
