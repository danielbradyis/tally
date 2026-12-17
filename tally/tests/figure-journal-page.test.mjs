// Part A step 5 (4 Dec 2026), the Journal list clicked through in the real built Tally.html in Chromium: Nature, MDPI, Wiley,
// then Tally default; the figure changes each time. Daniel, 4 Dec 2026: "automatic switching of the design to meet the journals
// requirments. so it should offer whiley, NPG mdpi etc". Run from tally/: node build.mjs && node --test tests/figure-journal-page.test.mjs
// SHOTS=<folder>: also writes 02-figure-page.png and 03-page-looks.png (1440 x 900, scale 2). MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const PAGE = pathToFileURL(path.join(here, '..', 'Tally.html')).href;
let chromium = null;
for (const from of [import.meta.url, '/opt/node-tools/x.js']) { try { ({ chromium } = createRequire(from)('playwright')); break; } catch { /* next */ } }
const skip = chromium ? false : 'Playwright is not installed';

test('Journal list in the built page: Nature, MDPI, Wiley, back to Tally default each change the figure; several figures follow', { skip, timeout: 120000 }, async () => {
  const shots = process.env.SHOTS;
  const b = await chromium.launch(), p = await (await b.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: shots ? 2 : 1 })).newPage();
  const errors = []; p.on('pageerror', e => errors.push(String(e)));
  try {
    await p.goto(PAGE);
    await p.evaluate(async () => {
      const eng = window.TallyEngine && await window.TallyEngine.ready;
      if (!window.TallyFigures.make.preset && window.TALLY_FIGURE_PRESET) window.TallyFigures.make.preset = window.TALLY_FIGURE_PRESET;
      const rows = ['Plant,Group,Height (cm),Mass (g)'];
      const A = [10.1, 10.9, 9.8, 11.2, 10.4, 10.2], B = [12.9, 13.8, 12.2, 13.1, 12.5, 13.0];
      A.forEach((v, i) => rows.push(`P${i + 1},Control,${v},${(v * 1.7).toFixed(1)}`)); B.forEach((v, i) => rows.push(`P${i + 7},Fertiliser,${v},${(v * 1.7).toFixed(1)}`));
      const t = window.TallyData.tableFromText(rows.join('\n'), 'Plants');
      window.TallySheet.applyMeta(t, { cols: [{ holds: 'Animal code' }, { holds: 'Group' }, { holds: 'Measurement', unit: 'cm' }, { holds: 'Measurement', unit: 'g' }], marks: {},
        labels: { sheet: { layout: 'long', readings: 'one', together: false }, cols: [{ role: 'id' }, { role: 'given' }, { role: 'measure', unit: 'cm', sort: 'number' }, { role: 'measure', unit: 'g', sort: 'number' }] } });
      const el = document.createElement('div'); el.id = 'figures'; document.body.replaceChildren(el);
      window.__page = window.TallyFigurePage.mount(el, { study: window.TallyFigurePage.study.forProject({ id: 'p', title: 'Plants' }, t, eng), names: { title() {}, group() {} }, state: null, onChange: st => { window.__state = st; } });
    });
    const snap = () => p.evaluate(() => { const s = document.querySelector('#figures .fig svg'); const v = s.getAttribute('viewBox'); return { w: v ? Number(v.split(/\s+/)[2]) * 25.4 / 72 : null, svg: s.outerHTML, journal: (window.__state && window.__state.figures[0].journal) || '' }; });
    const sizes = svg => [...new Set([...svg.matchAll(/<text[^>]* font-size="([\d.]+)"/g)].map(m => Number(m[1])))].sort((a, c) => a - c);
    if (shots) { await p.click('#figures .tabs button:text-is("Graph & Stats")'); await p.screenshot({ path: path.join(shots, '02-figure-page.png') }); }
    await p.click('#figures .tabs button:text-is("Page & Looks")');
    const pick = async v => { await p.selectOption('#figures select[aria-label="Journal"]', v); };
    const start = await snap();
    const seen = [start];
    for (const j of ['nature', 'mdpi', 'wiley', '']) {
      await pick(j);
      const s = await snap(); assert.equal(s.journal, j, 'journal ' + j);
      assert.notEqual(s.svg, seen[seen.length - 1].svg, 'the figure changes for ' + (j || 'Tally default'));
      seen.push(s);
    }
    const [, nat, mdpi, wiley, back] = seen;
    assert.ok(Math.max(...sizes(nat.svg)) <= 8 && sizes(nat.svg).filter(z => z > 7).length <= 1, 'Nature: text 7 pt or less, one larger size for the panel letters: ' + sizes(nat.svg));
    assert.ok(Math.abs(nat.w - 89) < 2 && Math.abs(mdpi.w - 84) < 2 && Math.abs(wiley.w - 84) < 2, `widths ${nat.w} ${mdpi.w} ${wiley.w}`);
    assert.equal(back.svg, start.svg, 'Tally default restores the first drawing');
    assert.deepEqual(sizes(back.svg).filter(z => z >= 9), sizes(start.svg).filter(z => z >= 9));
    assert.equal(await p.locator('#figures button:text-is("Save as my default")').count(), 1);
    // a second figure: the choice shows, and one journal change reaches both
    await p.click('#figures button[aria-label="More"]');
    await p.click('#figures [role=menuitem]:has-text("New figure"), #figures button:text-is("New figure")');
    await p.waitForFunction(() => window.__state && window.__state.figures.length === 2, null, { timeout: 5000 });
    await p.click('#figures .tabs button:text-is("Page & Looks")');
    assert.equal(await p.locator('#figures button:text-is("All figures")').count(), 1);
    await pick('mdpi');
    const st = await p.evaluate(() => window.__state.figures.map(f => [f.journal, f.layout.width]));
    assert.deepEqual(st, [['mdpi', 84], ['mdpi', 84]], 'one change reaches both figures');
    if (shots) { await pick(''); await p.screenshot({ path: path.join(shots, '03-page-looks.png') }); }
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});
