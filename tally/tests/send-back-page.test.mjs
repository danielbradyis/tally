// Job send-back (2 Dec 2026), the built trial page in Chromium at 1366 x 768: the Suggestion button under Attention opens the suggestion window (the
// comment band in its other mode); only screens seen and questions reached are listed; a suggestion is kept; the dashboard offers the send-back file once
// a result exists; the file holds no sheet values or names; the email names tallytrial@oscail.app; the version 1 build has none of it.
// Run from tally/ after node build.mjs: node --test tests/send-back-page.test.mjs      Pictures: SHOTS=<folder>
// MIT License, Copyright (c) 2026 Daniel Brady.
import { dashFirst } from './start-dashboard.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
let chromium = null;
try { chromium = createRequire(import.meta.url)('playwright').chromium; } catch { /* no browser here */ }
const SHOTS = process.env.SHOTS || '';
const PAGE = pathToFileURL(path.join(here, '..', 'Tally.html')).href;
async function open(b, trial) {
  const p = await b.newPage({ viewport: { width: 1366, height: 768 }, acceptDownloads: true });
  p.errors = []; p.on('pageerror', e => p.errors.push(String(e)));
  if (trial) await p.addInitScript(() => { window.TALLY_TRIAL = true; });
  await p.addInitScript(() => { window.TALLY_FIELD_QUESTION = true; window.TALLY_LABELS_MORE = true; }); await (await dashFirst(p)).goto(PAGE);
  return p;
}
const go = (p, v) => p.evaluate(x => window.TallyShell.openProject(window.__pid, x), v);
const answer = async (p, re) => { await p.evaluate(r => { const e = [...document.querySelectorAll('#main [data-opt]')].find(x => new RegExp(r).test(x.textContent)); e.click(); }, re.source); await p.waitForTimeout(150); await p.evaluate(() => document.querySelector('#main [data-act=next]').click()); await p.waitForTimeout(250); };

test('suggestions: button, window, reached-only list, kept, send-back file', { skip: !chromium }, async () => {
  const b = await chromium.launch();
  try {
    const p = await open(b, true);
    await p.evaluate(() => {
      const pr = window.TallyProjects.addProject('Zebra-Mice-77', null); window.__pid = pr.id;
      pr.sheet = { csv: 'Weight (g),Group\n7391.55,Zebra-Control\n8842.31,Zebra-Treated\n', complete: true };
      pr.runs = [{ test: 'welch', name: "Welch's t test", at: new Date().toISOString(), p: 0.01734, dataSha: 'abc' }];
      window.TallyProjects.save();
    });
    await go(p, 'questions'); await p.waitForTimeout(600);
    await p.evaluate(() => [...document.querySelectorAll('#main [data-pack], #main .pill, #main .ans, #main button')].find(x => /Plants/.test(x.textContent)).click()); await p.waitForTimeout(400);
    await p.evaluate(() => document.querySelector('#main [data-act=next]').click()); await p.waitForTimeout(300);
    await answer(p, /planning/); await answer(p, /Seedlings/);   // two questions answered; the third is on view
    await go(p, 'data'); await p.waitForTimeout(300);
    const btn = p.locator('.railfoot .sugg');
    assert.equal(await btn.count(), 1, 'the Suggestion button sits in the rail foot');
    const order = await p.evaluate(() => { const f = document.querySelector('.railfoot'), a = [...f.children]; return [a.findIndex(x => /Attention/.test(x.textContent) && x.classList.contains('drop')), a.findIndex(x => x.classList.contains('sugg'))]; });
    assert.ok(order[1] >= 0 && order[1] > order[0], 'after Attention, which shows only when something needs it (8 Dec 2026)');
    await btn.click();
    assert.ok(await p.evaluate(() => document.getElementById('band').classList.contains('sg-on')), 'the band is now the suggestion window');
    const topics = await p.$$eval('.sg-topic option', o => o.map(x => [x.value, x.textContent]));
    const refs = topics.map(t => t[0]);
    assert.ok(refs.includes('screen:data') && !refs.includes('screen:report') && !refs.includes('screen:result'), 'screens seen only: ' + refs);
    const qs = refs.filter(r => r.startsWith('q:'));
    assert.ok(qs.length >= 3 && qs.length <= 4, 'questions reached only: ' + qs);
    assert.equal(await p.inputValue('.sg-topic'), 'screen:data', 'about the screen on view');
    await p.fill('#sg-text', 'Let me paste a whole column.'); await p.click('.sg-add');
    await p.selectOption('.sg-topic', qs[1]);
    assert.match(await p.textContent('.sg-list ~ *, .sg-list') || '', /Written so far/);
    await p.fill('#sg-text', 'Did the seedlings share a tray?'); await p.click('.sg-add');
    assert.equal(await p.locator('.sg-list li').count(), 2);
    if (SHOTS) await p.screenshot({ path: path.join(SHOTS, 'suggestion-panel-1366.png') });
    await p.keyboard.press('Escape');
    assert.ok(!(await p.evaluate(() => document.getElementById('band').classList.contains('sg-on'))), 'Escape closes and keeps the text');
    assert.equal(await p.evaluate(() => window.TallySendBack.load(window.__pid).items.length), 2);
    // the dashboard: offered once the analysis is finished
    await p.evaluate(() => { window.TallyDash.show(window.__pid); window.TallyApp.show('home'); }); await p.waitForTimeout(500);
    const box = p.locator('.sendback'); assert.equal(await box.count(), 1, 'the send-back action is on the project dashboard');
    assert.match(await box.innerText(), /tallytrial@oscail\.app/);
    assert.match(await box.innerText(), /review and update the features/);
    assert.ok(!/Action for you/.test(await box.innerText()), 'one plain sentence, no prefix (clutter rule, 2 Dec)');
    const href = await box.locator('a.btn').getAttribute('href'); assert.ok(href.startsWith('mailto:tallytrial@oscail.app'), href);
    if (SHOTS) await p.screenshot({ path: path.join(SHOTS, 'dashboard-send-back-1366.png') });
    const text = await p.evaluate(() => { const T = window.TrialPlayer, st = T.state(); const S = window.TallySendBack, pr = window.TallyProjects.project();
      return S.fileText({ version: window.TALLY_VERSION, date: 'd', tests: S.testsOf(pr), questions: S.reached(T.flow(), st.history, st.at, st.answers, window.TRIAL_QUESTIONS.screens, st.pack), suggestions: S.load(pr.id).items }); });
    for (const bad of ['7391.55', '8842.31', 'Zebra', '0.01734', 'abc']) assert.ok(!text.includes(bad), 'the file must not hold ' + bad);
    assert.match(text, /^Tally trial suggestions\. No data\./); assert.match(text, /Tests run: Welch's t test/);
    assert.match(text, /Suggestion on screen Datasheet: Let me paste a whole column\./); assert.match(text, /Suggestion on question \d: Did the seedlings share a tray\?/);
    const dl = p.waitForEvent('download'); await box.locator('button.btn').click(); const d = await dl;
    assert.match(d.suggestedFilename(), /^tally-suggestions-\d{4}-\d\d-\d\d-\d{4}\.txt$/);
    assert.deepEqual(p.errors, []);
  } finally { await b.close(); }
});

test('polish: the panel never covers the side menu, the key is not shown, the grey line meets 4.5:1', { skip: !chromium }, async () => {
  const b = await chromium.launch();
  try {
    for (const [w, h] of [[1366, 768], [1280, 641]]) {
      const p = await b.newPage({ viewport: { width: w, height: h } }); await p.addInitScript(() => { window.TALLY_TRIAL = true; });
      await p.addInitScript(() => { window.TALLY_FIELD_QUESTION = true; window.TALLY_LABELS_MORE = true; }); await (await dashFirst(p)).goto(PAGE);
      await p.evaluate(() => { const pr = window.TallyProjects.addProject('P', null); window.__pid = pr.id; window.TallyShell.openProject(pr.id, 'data'); });
      await p.waitForTimeout(400);
      assert.ok(!(await p.evaluate(() => { const s = document.querySelector('.band-h small'); return s && s.offsetParent !== null; })), 'the internal key is hidden from the user');
      for (let i = 0; i < 6; i++) await p.evaluate(i => window.TallySendBack.add(window.__pid, 'screen:data', 'Entry number ' + i + ' with some words'), i);
      await p.click('.railfoot .sugg'); await p.waitForTimeout(300);
      const g = await p.evaluate(() => {
        const bd = document.getElementById('band').getBoundingClientRect();
        const rail = [...document.querySelectorAll('.rail button, .railfoot button, .railfoot .drop, #rail button')].filter(e => e.offsetParent).map(e => e.getBoundingClientRect());
        const hit = rail.filter(r => r.left < bd.right && r.right > bd.left && r.top < bd.bottom && r.bottom > bd.top).length;
        const ul = document.querySelector('.sg-list ul'), el = document.querySelector('.sg-row small'), bg = getComputedStyle(document.getElementById('band')).backgroundColor;
        const lum = c => { const m = c.match(/[\d.]+/g).map(Number).slice(0, 3).map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * m[0] + 0.7152 * m[1] + 0.0722 * m[2]; };
        const sm = el ? getComputedStyle(el).color : null, a = sm && lum(sm), c = lum(bg);
        return { n: rail.length, hit, top: bd.top, h: innerHeight, listScrolls: ul.scrollHeight > ul.clientHeight, ratio: sm ? (Math.max(a, c) + 0.05) / (Math.min(a, c) + 0.05) : 99 };
      });
      assert.ok(g.n >= 3, 'the rail buttons were found');
      assert.equal(g.hit, 0, 'the open panel covers no rail item at ' + w + 'x' + h);
      assert.ok(g.top >= 0, 'the panel is inside the window');
      assert.ok(g.listScrolls, 'the Written so far list scrolls');
      assert.ok(g.ratio >= 4.5, 'contrast ' + g.ratio);
      if (SHOTS) await p.screenshot({ path: path.join(SHOTS, 'suggestion-panel-' + w + 'x' + h + '.png') });
      await p.close();
    }
  } finally { await b.close(); }
});

test('the version 1 build has no Suggestion button, window or send-back action', { skip: !chromium }, async () => {
  const b = await chromium.launch();
  try {
    const p = await open(b, false);
    await p.evaluate(() => { const pr = window.TallyProjects.addProject('V1', null); window.__pid = pr.id; pr.runs = [{ test: 'welch', name: 'W', at: new Date().toISOString() }]; window.TallyProjects.save(); });
    await go(p, 'data'); await p.waitForTimeout(300);
    assert.equal(await p.locator('.railfoot .sugg').count(), 0);
    assert.equal(await p.locator('#band').count(), 0);
    await p.evaluate(() => { window.TallyDash.show(window.__pid); window.TallyApp.show('home'); }); await p.waitForTimeout(400);
    assert.equal(await p.locator('.sendback').count(), 0);
    assert.deepEqual(p.errors, []);
  } finally { await b.close(); }
});

/* fix round 3 Dec 2026 (trial walk faults 3 and 11): the Save file button on the project page, reached from the list of projects with no project
   open, writes the questions reached and the suggestion written about a question; the suggestion list words a finished study's questions as asked */
test('fault 3 and 11: the saved file from the project page, and the past tense', { skip: !chromium }, async () => {
  const b = await chromium.launch();
  try {
    const p = await open(b, true);
    await p.evaluate(() => {
      const pr = window.TallyProjects.addProject('Zebra-Plants-77', null); window.__pid = pr.id;
      pr.sheet = { csv: 'Height (cm),Group\n10.1,Zebra-Control\n13.8,Zebra-Fertiliser\n', complete: true };
      pr.runs = [{ test: 'welch', name: "Welch's t-test, two-sided", at: new Date().toISOString(), p: 0.000024, dataSha: 'abc' }];
      window.TallyProjects.save();
      const f = window.TrialPlayer.flow(), at = f.indexOf('o_measures');
      localStorage.setItem('tally.questions.v1.p.' + pr.id, JSON.stringify({ visits: [], pack: 'plants', at, history: [f.indexOf('g_data')], answers: { g_data: { id: 'seen' } }, notes: {} }));
    });
    await go(p, 'questions'); await p.waitForTimeout(600);
    await p.click('.railfoot .sugg'); await p.waitForTimeout(300);
    const topics = await p.$$eval('.sg-topic option', o => o.map(x => [x.value, x.textContent]));
    const m = topics.find(t => t[0] === 'q:o_measures');
    assert.ok(m, 'o_measures is offered: ' + JSON.stringify(topics));
    assert.match(m[1], /what did you measure\?/, 'asked in the past tense: ' + m[1]);
    assert.ok(!/will you measure/.test(m[1]));
    await p.selectOption('.sg-topic', 'q:o_measures');
    await p.fill('#sg-text', 'Let me type two measurements at once.'); await p.click('.sg-add');
    if (SHOTS) await p.screenshot({ path: path.join(SHOTS, 'suggestion-past-tense-1366.png') });
    await p.keyboard.press('Escape');
    /* the list of projects, no project open, then the project page */
    await p.evaluate(() => { window.TallyProjects.open(null); window.TallyDash.show(window.__pid); window.TallyApp.show('home'); }); await p.waitForTimeout(500);
    const box = p.locator('.sendback'); assert.equal(await box.count(), 1);
    const dl = p.waitForEvent('download'); await box.locator('button.btn').click(); const d = await dl;
    const txt = fs.readFileSync(await d.path(), 'utf8');
    assert.match(txt, /Question 1: First: have you collected any results for this study yet\?\nAnswer: Yes, and I have looked at them/);
    assert.match(txt, /Question 2: From each \[your word for the subject\], what did you measure\?/);
    assert.match(txt, /Suggestion on question 2: Let me type two measurements at once\./);
    for (const bad of ['10.1', '13.8', 'Zebra', 'Fertiliser', '0.000024', 'abc', 'Height']) assert.ok(!txt.includes(bad), 'the file must not hold ' + bad);
    const href = decodeURIComponent(await box.locator('a.btn').getAttribute('href'));
    assert.match(href, /Suggestion on question 2: Let me type two measurements at once\./, 'the email holds the same text');
    if (SHOTS) await p.screenshot({ path: path.join(SHOTS, 'dashboard-send-back-fix-1366.png') });
    assert.deepEqual(p.errors, []);
  } finally { await b.close(); }
});
