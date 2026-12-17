// Pre-trial polish (5 Dec 2026) in the real page (Tally.html), Chromium: Copy to all and Copy to selected right beside the
// ticks that choose what is copied, and the Species box italic when it holds a Latin name. Daniel, 5 Dec 2026
// (design/raw/2026-12-05-daniel-merge-both-p-value-choice-species-italics-polish-job-session_01UZiJVCuHyTSv8Uu18GMX1r.txt):
// "move the Copy / Copy selected buttons right beside the toggle ticks that choose what is copied (they are still far apart)";
// "Default the Species box in the title row to italics". Run from tally/: node build.mjs && node --test tests/polish-page.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
// The guided panel opens by default here (TALLY_GUIDE_DEFAULT, quick.js): since 8 Dec 2026 it opens from "Check which test to use".
import { dashFirst } from './start-dashboard.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const PAGE = pathToFileURL(path.join(here, '..', 'Tally.html')).href;
const { chromium } = createRequire(import.meta.url)('playwright');
const MICE = 'Mouse\tDiet\tWeight (g)\tLength (cm)\nM1\tChow\t21\t9.1\nM2\tChow\t22\t9.3\nM3\tFat\t27\t9.6\nM4\tFat\t28\t9.8';

async function open(pack = 'mice') {
  const b = await chromium.launch(), p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  const errors = []; p.on('pageerror', e => errors.push(String(e)));
  await p.addInitScript(() => { window.TALLY_GUIDE_DEFAULT = true; window.TALLY_FIELD_QUESTION = true; window.TALLY_LABELS_MORE = true; }); await (await dashFirst(p)).goto(PAGE);
  if (pack) await p.evaluate(pk => { let id = null; for (const d of window.OSCAIL_FIELD_TREE.domains) for (const q of d.panels) for (const x of q.studies) if (!id && (x.pack || x.id) === pk) id = x.id; window.TallyField.setFields([id]); }, pack);
  await p.evaluate(() => { const pr = window.TallyProjects.addProject('Mouse diets', null); window.TallyShell.openProject(pr.id, 'data'); });
  await p.waitForSelector('#rpanel .rp-card');
  await p.evaluate(t => (window.Grid.paste(t), window.document.querySelector('#rpanel [data-act="confirm"]')?.click()), MICE);
  await p.waitForSelector(pack === 'mice' || pack === 'plants' ? '#data .glab .lrow[data-k="species"]' : '#data .glab .lrow[data-k="one"]');
  return { b, p, errors };
}

test('Copy to all and Copy to selected sit right beside the tick for all, stacked, above the column of ticks; nothing cut', async () => {
  const { b, p, errors } = await open();
  try {
    const r = await p.evaluate(() => {
      const box = e => e.getBoundingClientRect(), all = document.getElementById('lb-all'), cell = document.querySelector('#data .gcorner');
      const a = document.querySelector('#data .lall [data-act=all]'), s = document.querySelector('#data .lall [data-act=selected]'), ticks = [...document.querySelectorAll('#data .glab [data-tick]')];
      return { gapAll: box(a).left - box(all).right, gapSel: box(s).left - box(all).right, sameRow: box(s).top >= box(a).bottom - 0.5 && box(s).top - box(a).bottom < 10 && Math.abs(box(s).left - box(a).left) < 1,   /* stacked, right beside the tick */
        aboveTicks: ticks.length > 0 && ticks.every(t => Math.abs(box(t).left - box(all).left) < 2 && box(t).top > box(all).bottom),
        inside: [a, s].every(e => box(e).right <= box(cell).right + 0.5 && e.scrollWidth <= e.clientWidth + 1), inBar: !!document.querySelector('#data .glbar [data-act=all], #data .glbar [data-act=selected]'),
        off: s.disabled, px: Math.min(parseFloat(getComputedStyle(a).fontSize), parseFloat(getComputedStyle(s).fontSize)) };
    });
    assert.ok(r.gapAll >= 0 && r.gapAll <= 16 && r.gapSel >= 0 && r.gapSel <= 16, `beside: ${r.gapAll}, ${r.gapSel} px`);
    assert.deepEqual([r.sameRow, r.aboveTicks, r.inside, r.inBar, r.off], [true, true, true, false, true]);
    assert.ok(r.px >= 13, `${r.px} px`);
    await p.click('#data .gh[data-c="2"] .n', { modifiers: ['Control'] });
    assert.equal(await p.evaluate(() => document.querySelector('#data .lall [data-act=selected]').disabled), false, 'a column selected: Copy to selected is on');
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('the Species box: a Latin name shows italic while not typed in (never stored so); copied to other columns, only its Latin parts are italic', async () => {
  const { b, p, errors } = await open();
  try {
    const box = '#data .glab .lc.open [data-k="species"]';
    await p.fill(box, 'Mus musculus C57BL/6J'); await p.keyboard.press('Tab'); await p.waitForTimeout(80);
    assert.equal(await p.evaluate(s => getComputedStyle(document.querySelector(s)).fontStyle, box), 'italic');
    await p.focus(box);
    assert.equal(await p.evaluate(s => getComputedStyle(document.querySelector(s)).fontStyle, box), 'normal', 'plain while typed in');
    await p.keyboard.press('Tab');
    assert.equal(await p.evaluate(() => window.TallySheet.labelValue(window.TallyApp.table(), 0, 'species')), 'Mus musculus C57BL/6J', 'stored as typed');
    await p.click('#data .lall [data-act=all]'); await p.waitForTimeout(80);
    const shown = await p.evaluate(() => { const c = document.querySelector('#data .glab .lrow[data-k="species"] .lc[data-c="2"] .lv'); return c ? [c.textContent, [...c.querySelectorAll('i')].map(i => i.textContent)] : null; });
    assert.deepEqual(shown, ['Mus musculus C57BL/6J', ['Mus musculus']]);
    await p.fill(box, 'mouse'); await p.keyboard.press('Tab'); await p.waitForTimeout(80);
    assert.equal(await p.evaluate(s => getComputedStyle(document.querySelector(s)).fontStyle, box), 'normal', 'a common name stays plain');
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

/* review of the polish screenshots (5 Dec 2026): in the report's figure panel A was drawn smaller than panel B (numbers 8 and 12 pt).
   Every panel of a report figure uses the same text sizes, the figure's style; Print and Word draw the same figure (report-page.js figure1). */
test('the report\'s figure: every panel at the same text sizes (numbers, titles, group names)', async () => {
  const b = await chromium.launch(), p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  const errors = []; p.on('pageerror', e => errors.push(String(e)));
  try {
    await p.addInitScript(() => { window.TALLY_GUIDE_DEFAULT = true; window.TALLY_FIELD_QUESTION = true; window.TALLY_LABELS_MORE = true; }); await (await dashFirst(p)).goto(PAGE + '#example=silkworm-diets&page=report');
    await p.waitForFunction(() => window.TallyProjects.load().projects.some(x => x.example === 'silkdiets'), null, { timeout: 60000 });
    await p.waitForSelector('.rp-report [data-el="y-labels"] text', { timeout: 30000 });
    const r = await p.evaluate(() => Object.fromEntries(['y-labels', 'y-title', 'x-labels'].map(k => [k, [...document.querySelectorAll('.rp-report [data-el="' + k + '"]')].map(g => g.querySelector('text').getAttribute('font-size'))])));
    for (const [k, v] of Object.entries(r)) { assert.equal(v.length, 2, k + ': two panels'); assert.equal(v[0], v[1], k + ' sizes ' + v.join(', ')); }
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

/* round 3 (5 Dec 2026): "One is called" said "Such as mouse" on a plant sheet; its example follows the kind of sheet */
test('"One is called": the example follows the kind of sheet (plants, samples, people, animals, none)', async () => {
  for (const [pack, want] of [['plants', 'Such as plant'], ['chemistry', 'Such as sample'], ['medicine', 'Such as participant'], ['mice', 'Such as mouse'], [null, 'Such as subject']]) {
    const { b, p, errors } = await open(pack);
    try {
      assert.equal(await p.getAttribute('#data .glab .lc.open [data-k="one"]', 'placeholder'), want, String(pack));
      assert.deepEqual(errors, []);
    } finally { await b.close(); }
  }
});
