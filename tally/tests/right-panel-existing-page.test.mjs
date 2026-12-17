// Job right-panel-build, step 0 (test what exists first, 26 Nov 2026): the question hooks the right panel builds on,
// in the built page (Tally.html) in Chromium: window.TRIAL_HOST (source/web/qflow.js:55) and
// TallyQuestions.open, goto and onShown (qflow.js:178-182); and that text pasted into the sheet reaches the page as text.
// Run from tally/: node build.mjs && node --test tests/right-panel-existing-page.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
// Since 29 Nov 2026 new data wait for the user to confirm the column names in the right panel (panel.js drawArrive):
// each paste here is confirmed with the panel's own Confirm button, as the user would.
// The field question is shown here (TALLY_FIELD_QUESTION, qflow.js): since 8 Dec 2026 Tally no longer asks it on screen.
import { dashFirst } from './start-dashboard.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { pickField } from './field-pick.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const PAGE = pathToFileURL(path.join(here, '..', 'Tally.html')).href;
const { chromium } = createRequire(import.meta.url)('playwright');

/* a new project, opened on the page named */
async function open(view = 'data') {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = []; p.on('pageerror', e => errors.push(String(e)));
  await p.addInitScript(() => { window.TALLY_FIELD_QUESTION = true; window.TALLY_LABELS_MORE = true; window.TALLY_GUIDE_DEFAULT = true; }); await (await dashFirst(p)).goto(PAGE);
  await p.evaluate(v => { const pr = window.TallyProjects.addProject('Plant growth', null); window.TallyShell.openProject(pr.id, v); }, view);
  return { b, p, errors };
}

test('TRIAL_HOST gives the engine load, save, shown and tr; load() is a run named Tally that starts after the trial screen', async () => {
  const { b, p, errors } = await open();
  try {
    const r = await p.evaluate(() => { const H = window.TRIAL_HOST, o = JSON.parse(H.load()); return { kinds: ['load', 'save', 'shown', 'tr'].map(k => typeof H[k]), who: o.participant, at: o.at, visits: Array.isArray(o.visits), tr: H.tr('Next') }; });
    assert.deepEqual(r, { kinds: ['function', 'function', 'function', 'function'], who: 'Tally', at: 1, visits: true, tr: 'Next' });
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('TallyQuestions.open shows the questions page; with no field chosen it asks "What do you work with?" first', async () => {
  const { b, p, errors } = await open();
  try {
    const r = await p.evaluate(() => { window.TallyQuestions.open(); const q = document.getElementById('questions'), pk = document.getElementById('qf-pack'); return { shown: !q.hidden, data: document.getElementById('data').hidden, pack: !pk.hidden, h: pk.querySelector('h1').textContent, main: document.getElementById('main').hidden, started: window.TallyQuestions.started() }; });
    assert.deepEqual(r, { shown: true, data: true, pack: true, h: 'What do you work with?', main: true, started: false });
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('after the field is chosen the engine draws its own screen in #main, and onShown tells a listener each screen', async () => {
  const { b, p, errors } = await open();
  try {
    await p.evaluate(() => { window.__seen = []; window.TallyQuestions.onShown((q, st) => window.__seen.push([q && q.id, st.pack])); window.TallyQuestions.open(); });
    /* Changed 1 Dec 2026 on Daniel's words: the right-panel field question must not list word lists as answers (raw/2026-11-30-daniel-different-ways-to-sort-opus-look-show-me-the-12-packs-issue-session_01UZiJV8yRecQrCntw4tzGwP.txt, WORDS.md row 12) */
    await pickField(p, 'mice');
    await p.click('#qf-pack .btn.primary');
    const r = await p.evaluate(() => ({ pack: document.getElementById('qf-pack').hidden, main: document.getElementById('main').hidden, text: document.getElementById('main').textContent.trim().length > 0, seen: window.__seen, st: window.TallyQuestions.state().pack, started: window.TallyQuestions.started() }));
    assert.equal(r.pack, true); assert.equal(r.main, false); assert.ok(r.text, 'the engine drew a screen');
    assert.equal(r.st, 'mice'); assert.equal(r.started, true);
    assert.ok(r.seen.length >= 2 && r.seen[r.seen.length - 1][1] === 'mice', JSON.stringify(r.seen));
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('TallyQuestions.goto(id) opens that question on the questions page; an unknown id opens the page and moves nothing', async () => {
  const { b, p, errors } = await open();
  try {
    await p.evaluate(() => window.TallyQuestions.open());
    /* Changed 1 Dec 2026 on Daniel's words: the right-panel field question must not list word lists as answers (raw/2026-11-30-daniel-different-ways-to-sort-opus-look-show-me-the-12-packs-issue-session_01UZiJV8yRecQrCntw4tzGwP.txt, WORDS.md row 12) */
    await pickField(p, 'mice');
    await p.click('#qf-pack .btn.primary');
    const r = await p.evaluate(() => {
      const T = window.TrialPlayer, flow = T.flow(), out = {};
      window.TallyApp.show('data');
      window.TallyQuestions.goto('o_org');
      out.view = !document.getElementById('questions').hidden; out.at = flow[T.state().at];
      out.words = document.getElementById('main').textContent.includes(T.shown('o_org').text);
      const at = T.state().at;
      window.TallyApp.show('data');
      window.TallyQuestions.goto('no_such_question');
      out.view2 = !document.getElementById('questions').hidden; out.same = T.state().at === at;
      return out;
    });
    assert.deepEqual(r, { view: true, at: 'o_org', words: true, view2: true, same: true });
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('text pasted into the sheet reaches the page as text: no element is made from it', async () => {
  const { b, p, errors } = await open();
  try {
    const r = await p.evaluate(() => {
      window.Grid.paste('<img id="x1" src=x onerror="window.__hit=1">\t<b id="x2">bold</b>\n1\t2');
      return new Promise(done => setTimeout(() => done({ made: !!document.getElementById('x1') || !!document.getElementById('x2'), hit: !!window.__hit, seen: document.getElementById('data').textContent.includes('<b id="x2">bold</b>') }), 100));
    });
    assert.deepEqual(r, { made: false, hit: false, seen: true });
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});
