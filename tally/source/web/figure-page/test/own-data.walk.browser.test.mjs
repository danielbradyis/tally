// The real page (Tally.html) start to finish on a sheet that is not the example: a new project, the plant sheet
// pasted, the right panel's questions answered by clicking (20 plants, some sharing pots: 12 pots), then Figures.
// The figure counts what the labels say is counted: 6 pots per feed, never 10 plants.
// With FIG_SHOTS=1 the screen is saved beside the round 20 picture G-1 in docs/jobs/trial-figures/.
// Run from tally/: node --test source/web/figure-page/test/own-data.walk.browser.test.mjs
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
import { pickField } from '../../../../tests/field-pick.mjs';

let chromium = null;
for (const from of [import.meta.url, '/opt/node-tools/x.js']) { try { ({ chromium } = createRequire(from)('playwright')); break; } catch { /* next */ } }
const tally = path.join(here, '..', '..', '..'), repo = path.join(tally, '..');
const d = JSON.parse(fs.readFileSync(path.join(tally, 'docs', 'jobs', 'right-panel-pictures', 'panel.json'), 'utf8')).data;
const PLANTS = [d.columns.join('\t'), ...d.plant.map((p, i) => [p, d.feed[i], d.h1[i], d.h2[i] ?? '', d.h3[i] ?? ''].join('\t'))].join('\n');
const SHOTS = process.env.FIG_SHOTS ? path.join(tally, 'docs', 'jobs', 'trial-figures') : null;
const OTHER = /silk|cocoon|larva|pellet|reared|\b(mouse|mice|cages?)\b/i;

/* the panel as it is now (as tests/right-panel-walk.test.mjs reads it) */
const now = p => p.evaluate(() => {
  const T = window.TrialPlayer, id = T.flow()[T.state().at], main = document.querySelector('#rpanel #main');
  return { view: ['data', 'analyse', 'questions', 'plan'].find(v => !document.getElementById(v).hidden), id, inPanel: !!main, opts: main ? [...main.querySelectorAll('.ans')].map(e => e.dataset.opt) : [], text: !!(main && main.querySelector('#t-in')), num: !!(main && main.querySelector('#n-in')), pill: !!(main && main.querySelector('.pill')) };
});
const col = p => p.evaluate(() => { const c = document.querySelector('#rpanel .rp-cq'), vis = e => !!(e && (e.offsetWidth || e.offsetHeight)); return { on: vis(c), id: c.dataset.card, h: vis(c) ? c.querySelector('h1').textContent : null }; });
async function answer(p, s, pick) {
  if (s.text) await p.fill('#rpanel #main #t-in', pick[s.id] || 'Feed');
  else if (s.num) { await p.fill('#rpanel #main #n-in', '5'); if (s.pill) await p.click('#rpanel #main .pill'); }
  else await p.click(`#rpanel #main .ans[data-opt="${pick[s.id] || s.opts[0]}"]`);
  await p.click('#rpanel #main [data-act=next]');
}
/* the ID question (C4) no longer moves on by a click alone: the column clicked is highlighted, then Next (changed 5 Dec 2026 on Daniel's words, design/raw/2026-12-05-daniel-preview-2-good-to-go-session_01UZiJVCuHyTSv8Uu18GMX1r.txt: "Preview 2 is good to go") */
const onC4 = p => p.evaluate(() => { const q = document.querySelector('#rpanel .rp-cq'); return !!q && (q.offsetWidth > 0 || q.offsetHeight > 0) && q.dataset.card === 'C4'; });
const head = async (p, c) => { const was = await onC4(p); await p.click(`#data .gh[data-c="${c}"] .n`); if (was && await onC4(p)) await p.click('#rpanel .rp-cq .btn[data-act="Next"]'); };
const rowNo = (p, r, opt) => p.click(`#data .grow[aria-rowindex="${r + 2}"] .gn`, opt || {});
/* changed 6 Dec 2026 on Daniel's words (design/raw/2026-12-06-daniel-build-v4-cell-bold-italic-underline-strike-session_01UZiJVCuHyTSv8Uu18GMX1r.txt: "build v4"): once the read-back is right, the panel asks whether the figure's labels are right (C18); where a test answered the read-back Yes, the labels are taken as they come ("Looks right") */
const pickAns = async (p, text) => { const was = await p.evaluate(() => { const q = document.querySelector('#rpanel .rp-cq'); return q && (q.offsetWidth || q.offsetHeight) ? q.dataset.card : null; }); await p.click(`#rpanel .rp-cq .ans >> text="${text}"`);
  if (was === 'C17' && text === 'Yes' && await p.evaluate(() => { const q = document.querySelector('#rpanel .rp-cq'); return !!q && (q.offsetWidth > 0 || q.offsetHeight > 0) && q.dataset.card === 'C18'; })) await p.click('#rpanel .rp-cq .btn >> text="Looks right"'); };
const press = (p, text) => p.click(`#rpanel .rp-cq .btn >> text="${text}"`);

test('the real page, start to finish: a pasted plant sheet, the panel’s questions, then Figures draws that sheet with one dot per pot', { skip: chromium ? false : 'Playwright is not installed', timeout: 240000 }, async () => {
  execFileSync(process.execPath, [path.join(tally, 'build.mjs')], { stdio: 'ignore', cwd: tally });
  const b = await chromium.launch();
  try {
    const p = await b.newPage({ viewport: { width: 1440, height: 900 } }), errors = [];
    p.on('pageerror', e => errors.push(String(e)));
    await p.addInitScript(() => { window.TALLY_FIELD_QUESTION = true; window.TALLY_GUIDE_DEFAULT = true; });   /* the guided panel and its field question, as before 8 Dec 2026 */
    await (await dashFirst(p)).goto(pathToFileURL(path.join(tally, 'Tally.html')).href);
    /* a new project and the paste */
    await p.evaluate(() => { const pr = window.TallyProjects.addProject('Plant growth', null); window.TallyShell.openProject(pr.id, 'data'); });
    await p.waitForSelector('#rpanel .rp-card', { state: 'attached' });
    /* new data wait for the user to confirm the column names (panel.js, job paste-in): confirmed as the user would */
    await p.evaluate(t => (window.Grid.paste(t), window.document.querySelector('#rpanel [data-act="confirm"]').click()), PLANTS);
    /* Changed 1 Dec 2026 on Daniel's words: the right-panel field question must not list word lists as answers (raw/2026-11-30-daniel-different-ways-to-sort-opus-look-show-me-the-12-packs-issue-session_01UZiJV8yRecQrCntw4tzGwP.txt, WORDS.md row 12) */
    await pickField(p, 'plants', '#rpanel #qf-pack'); await p.click('#rpanel #qf-pack .btn.primary');
    /* the questions: the measurement column, the engine's own, how the study was run, who shared a pot, the IDs */
    await head(p, 2); await press(p, 'Done');
    for (let i = 0; i < 40; i++) { const s = await now(p); if (!s.inPanel || s.view !== 'data' || (await col(p)).on) break; await answer(p, s, { g_data: 'collected', o_differs: 'yes', o_given: 'Feed' }); await p.waitForTimeout(30); }
    const say = { C20: 'No', C21: 'Yes', C22: 'Yes', C23: 'Yes', C24: 'Yes, a random design', C28: 'Yes' };
    for (let i = 0; i < 8; i++) { const c = await col(p); if (!c.on || !say[c.id]) break; await pickAns(p, say[c.id]); }
    await pickAns(p, 'Yes');
    await head(p, 0);
    for (const pot of d.pots.filter(x => x.length > 1)) { await rowNo(p, pot[0] - 1); for (const n of pot.slice(1)) await rowNo(p, n - 1, { modifiers: ['Control'] }); await press(p, 'Next pot'); }
    await press(p, 'Done');
    await pickAns(p, 'No');
    assert.equal((await col(p)).h, '20 plants in 12 pots. 6 pots got Feed A and 6 pots got Feed B. Is this correct?');
    await pickAns(p, 'Yes');
    await p.waitForTimeout(600);

    /* Figures: this sheet, with the pots counted */
    await p.evaluate(() => window.TallyShell.go('data'));
    await p.locator('#rail .nv:has-text("Figures")').click();
    await p.locator('#figures .fig svg.g').waitFor({ timeout: 20000 });
    const cap = await p.locator('#figures .cap').textContent();
    /* changed 6 Dec 2026 on Daniel's words (design/raw/2026-12-06-daniel-build-v4-cell-bold-italic-underline-strike-session_01UZiJVCuHyTSv8Uu18GMX1r.txt: "build v4"): the legend's first sentence is the title checked in the panel after the read-back (here as offered, from the answers: the measure, the plants, the feed) */
    assert.match(cap, /^Figure 1\. Height of plants by Feed\. Each dot is one pot, the mean of its rows \(n = 6 per group\)\./);
    assert.doesNotMatch(await p.locator('#figures').innerText(), OTHER, 'no word of the example or of another field');
    const svg = await p.locator('#figures .fig').innerHTML();
    assert.match(svg, /Height 3 Mar \(cm\)/); assert.match(svg, />A</); assert.match(svg, />B</);
    await p.click('#figures .tbar >> text=Table');
    assert.deepEqual(await p.locator('#figures table.nums tbody tr:not(.sub) td:first-of-type').allTextContents(), ['6', '6'], 'the table counts pots');
    /* the mean of Feed A is the mean of its 6 pot means, not of its 10 plants */
    const pots = d.pots.filter(x => d.feed[x[0] - 1] === 'A').map(x => x.reduce((s, n) => s + d.h1[n - 1], 0) / x.length), mean = pots.reduce((s, v) => s + v, 0) / pots.length;
    assert.equal(await p.locator('#figures table.nums tbody tr:not(.sub) td:nth-of-type(2)').first().textContent(), mean.toFixed(2));
    await p.click('#figures .tabs >> text=Graph');
    /* nothing spills: the page does not scroll sideways and the figure sits between the list and the right panel */
    assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
    const rail = await p.locator('#rail').boundingBox(), card = await p.locator('#figures .card').boundingBox(), fig = await p.locator('#figures .fig').boundingBox();
    assert.ok(rail.x < fig.x && fig.x + fig.width <= card.x, 'list, figure, right panel from left to right');
    /* a download works on the user's figure */
    await p.click('#figures .tbar .dl');
    const [dl] = await Promise.all([p.waitForEvent('download', { timeout: 60000 }), p.click('#figures .dlmenu >> text="SVG"')]);
    assert.equal(dl.suggestedFilename(), 'Figure-1.svg');
    const file = fs.readFileSync(await dl.path(), 'utf8');
    assert.match(file, /Height 3 Mar \(cm\)/); assert.doesNotMatch(file, OTHER);
    assert.deepEqual(errors, []);

    if (SHOTS) {
      /* the screen beside the agreed picture, laid out as tools/design-check/shoot-vs-design.mjs lays it (its command
         line opens a page and cannot click through the questions, so its own functions find the picture here) */
      const { findDesignPicture } = await import(pathToFileURL(path.join(repo, 'tools', 'design-check', 'shoot-vs-design.mjs')).href);
      /* this branch's index, as the tool's --index takes it: the round20 line is on this branch, not on the branch the tool reads by default */
      const design = findDesignPicture(fs.readFileSync(path.join(tally, 'docs', 'DESIGN-INDEX.md'), 'utf8'), 'round20', 'G-1-figure-alone-1366');
      await p.reload(); await p.evaluate(() => document.fonts && document.fonts.ready);
      await p.evaluate(() => { const pr = window.TallyProjects.load().projects.find(x => x.name === 'Plant growth'); window.TallyShell.openProject(pr.id, 'data'); });
      await p.locator('#rail .nv:has-text("Figures")').click();
      await p.locator('#figures .fig svg.g').waitFor({ timeout: 20000 });
      assert.match(await p.locator('#figures .cap').textContent(), /Each dot is one pot, the mean of its rows \(n = 6 per group\)/, 'the same figure after the page is opened again');
      const shot = await p.screenshot();
      fs.mkdirSync(SHOTS, { recursive: true });
      fs.writeFileSync(path.join(SHOTS, 'figures-own-data-1440.png'), shot);
      const img = (src, label) => `<figure><figcaption>${label}</figcaption><img src="${src}"></figure>`;
      const html = '<style>body{margin:0;background:#888;display:flex;gap:10px;padding:10px;font:14px sans-serif}figure{margin:0;width:1440px}figcaption{color:#fff;margin-bottom:4px}img{width:1440px;display:block}</style>' +
        img('data:image/png;base64,' + shot.toString('base64'), 'Build: Tally.html, Figures, a pasted plant sheet (20 plants in 12 pots)') + img('data:image/png;base64,' + fs.readFileSync(design).toString('base64'), 'Design (round20): ' + path.relative(repo, design));
      const out = path.join(SHOTS, 'figures-own-data-vs-G-1.png');
      for (const k of [1, 0.75, 0.55, 0.4, 0.3]) {
        const c = await b.newPage({ viewport: { width: Math.round(2890 * k), height: Math.round(960 * k) } });
        await c.setContent(html.replace('<style>', `<style>body{zoom:${k}}`));
        await c.screenshot({ path: out, fullPage: true });
        await c.close();
        if (fs.statSync(out).size <= 300 * 1024) break;
      }
    }
  } finally { await b.close(); }
});
