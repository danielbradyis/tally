// Job figure-edit (fix round 3 Dec 2026), fault 6 of docs/jobs/trial-walk/FAULTS.md: a y title typed on the Figures
// page goes to the sheet and the host draws the page again (shell.js showFigures). The page must stay on the Axes tab
// and Undo must take the title back, in the sheet too. Built page (Tally.html) in Chromium at 1366 x 768; the host here
// redraws as shell.js does (carry, unmount, mount). Run from tally/: node build.mjs && node --test tests/figure-edit-page.test.mjs
// FE_SHOT=<file>: saves a picture after the title is typed.
// MIT License, Copyright (c) 2026 Daniel Brady.
import { dashFirst } from './start-dashboard.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const PAGE = pathToFileURL(path.join(here, '..', 'Tally.html')).href;
const { chromium } = createRequire(import.meta.url)('playwright');

test('fault 6: after a y title is typed the Axes tab stays open, Undo takes the title back in the sheet, Redo puts it again', { timeout: 120000 }, async () => {
  const b = await chromium.launch(), p = await (await b.newContext({ viewport: { width: 1366, height: 768 } })).newPage();
  const errors = []; p.on('pageerror', e => errors.push(String(e)));
  try {
    await (await dashFirst(p)).goto(PAGE);
    await p.evaluate(async () => {
      const eng = window.TallyEngine && await window.TallyEngine.ready;
      if (!window.TallyFigures.make.preset && window.TALLY_FIGURE_PRESET) window.TallyFigures.make.preset = window.TALLY_FIGURE_PRESET;   // as shell.js
      const csv = ['Plant,Group,Height (cm)', 'P1,Control,10.1', 'P2,Control,10.9', 'P3,Control,9.8', 'P4,Control,11.2', 'P5,Control,10.4', 'P6,Control,10.2',
        'P7,Fertiliser,12.9', 'P8,Fertiliser,13.8', 'P9,Fertiliser,12.2', 'P10,Fertiliser,13.1', 'P11,Fertiliser,12.5', 'P12,Fertiliser,13.0'].join('\n');
      const t = window.TallyData.tableFromText(csv, 'Plants');
      window.TallySheet.applyMeta(t, { cols: [{ holds: 'Animal code' }, { holds: 'Group' }, { holds: 'Measurement', unit: 'cm' }], marks: {},
        labels: { sheet: { layout: 'long', readings: 'one', together: false }, cols: [{ role: 'id' }, { role: 'given' }, { role: 'measure', unit: 'cm', sort: 'number' }] } });
      const study = () => window.TallyFigurePage.study.forProject({ id: 'p', title: 'Plants' }, t, eng);
      const sheet = { get titles() { return t.cols.map(c => c.name); } };
      const el = document.createElement('div'); el.id = 'figures'; document.body.replaceChildren(el);
      let page = null, state = null;
      /* as shell.js: the name goes to the sheet, then the page is drawn again from it with what it carried */
      const redraw = () => { const carry = page.carry ? page.carry() : null; page.unmount(); mount(carry); };
      const names = { title(col, text) { if (window.TallyNames.setTitle(t, col, text)) window.__said.push([col, text]); redraw(); }, group() {} };
      const mount = carry => { page = window.TallyFigurePage.mount(el, { study: study(), names, state, carry, onChange: st => { state = st; } }); };
      window.__said = []; window.__sheet = sheet;
      mount(null);
    });
    const state = () => p.evaluate(() => ({ tab: [...document.querySelectorAll('#figures .tabs button.on')].map(x => x.textContent).join(), undo: !document.evaluate('//button[normalize-space()="Undo"]', document).iterateNext().disabled, redo: !document.evaluate('//button[normalize-space()="Redo"]', document).iterateNext().disabled, title: window.__sheet.titles[2], svg: (document.querySelector('#figures .fig svg') || { innerHTML: document.querySelector('#figures').textContent.slice(0, 300) }).innerHTML }));
    /* fault 7: Box and dots is captioned as a box, with no bracket beside the dots */
    await p.click('#figures [data-graph="box"]');   // the graph picker replaced the Graph list (job figure-fix, 5 Dec 2026)
    const cap = await p.evaluate(() => document.querySelector('#figures').textContent);
    assert.match(cap, /Line in the box: median\. Box: quartiles\./); assert.doesNotMatch(cap, /Bracket: mean and 95% CI/);
    await p.click('#figures .tabs button:has-text("Axes")');
    if (!(await p.locator('#figures input[aria-label="y title"]').count())) await p.click('#figures button:has-text("Y axis")');
    await p.fill('#figures input[aria-label="y title"]', 'Plant height (cm)'); await p.keyboard.press('Enter');
    const after = await state();
    if (process.env.FE_SHOT) await p.screenshot({ path: process.env.FE_SHOT });
    assert.equal(after.tab, 'Axes & Labels', 'the Axes tab stays open');
    assert.equal(after.undo, true, 'Undo is on');
    assert.equal(after.title, 'Plant height (cm)');
    assert.match(after.svg, />Plant height \(cm\)</);
    await p.click('#figures button:has-text("Undo")');
    const undone = await state();
    assert.equal(undone.title, 'Height (cm)', 'Undo writes the old title back to the sheet');
    assert.match(undone.svg, />Height \(cm\)</);
    assert.equal(undone.tab, 'Axes & Labels');
    assert.equal(undone.redo, true, 'Redo is on');
    await p.click('#figures button:has-text("Redo")');
    assert.equal((await state()).title, 'Plant height (cm)', 'Redo writes the new title again');
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});
