// Job field-packs-g (28 Nov 2026; docs/jobs/hard-to-change/BEFORE-BUILD.md item 6): the field packs in the built
// page (Tally.html) in Chromium: a pack that is missing or broken never stops the questions; the plain neutral
// pack is used instead.
// Run from tally/: node build.mjs && node --test tests/field-packs-page.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
// The field question is shown here (TALLY_FIELD_QUESTION, qflow.js): since 8 Dec 2026 Tally no longer asks it on screen.
import { dashFirst } from './start-dashboard.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';
import vm from 'node:vm';
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { fieldName } from './field-pick.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const PAGE = pathToFileURL(path.join(here, '..', 'Tally.html')).href;
const { chromium } = createRequire(import.meta.url)('playwright');

/* The page, with its packs damaged in the way named as they arrive (once, before any script of Tally reads them),
   and a project whose questions already use the pack `pack`. -> what the questions show. */
async function open(damage, pack) {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = []; p.on('pageerror', e => errors.push(String(e)));
  await p.addInitScript(how => {
    let v, done = false;
    Object.defineProperty(window, 'TRIAL_PACKS', { configurable: true, get: () => v, set: x => {
      v = x; if (done || !how) return; done = true;
      if (how === 'no-words') delete x.mice.words;
      if (how === 'no-subject') delete x.mice.words.subject;
      if (how === 'text') x.mice = 'mice';
      if (how === 'gone') delete x.mice;
      if (how === 'newer') x.mice.format = 2;
      if (how === 'wrong-id') x.mice.id = 'flies';
      if (how === 'markup') x.mice.words.subjects = { toString: 1 };
      if (how === 'nothing') v = undefined;
      if (how === 'all-broken') for (const k of Object.keys(x)) x[k] = { id: k };
    } });
  }, damage);
  await p.addInitScript(() => { window.TALLY_FIELD_QUESTION = true; window.TALLY_LABELS_MORE = true; }); await (await dashFirst(p)).goto(PAGE);
  /* a page that cannot start is a result too (the browser is always closed) */
  const r = await p.evaluate(pk => {
    const pr = window.TallyProjects.addProject('Any study', null);
    if (pk) localStorage.setItem('tally.questions.v1.p.' + pr.id, JSON.stringify({ visits: [], pack: pk, at: 1 }));
    window.TallyShell.openProject(pr.id, 'data');
    window.TallyQuestions.open();
    const pkEl = document.getElementById('qf-pack'), main = document.getElementById('main');
    return { asked: !pkEl.hidden, choices: [...pkEl.querySelectorAll('[data-fieldpack]')].map(e => e.dataset.fieldpack), main: main.hidden ? '' : main.innerText, pack: window.TallyQuestions.state().pack, q: window.TallyQuestions.state().pack ? window.TrialPlayer.shown('o_measures').text : '', used: window.TallyField.used(), known: Object.keys(window.TRIAL_PACKS || {}) };
  }, pack || null).catch(e => { errors.push('the page could not show the questions: ' + String(e).split('\n')[0]); return { asked: false, choices: [], main: '', pack: null, q: '', used: null, known: [] }; });
  return { b, p, errors, r };
}
const sound = r => { assert.equal(r.asked, false, 'the field is not asked again'); assert.ok(r.main.trim().length > 20, 'a question is shown'); assert.doesNotMatch(r.main, /undefined|\{[A-Za-z0-9_]+\}|\[object/, 'every word is filled'); };

test('step 0: with sound packs, a sheet of the mice pack shows its question in the mice words', async () => {
  const { b, errors, r } = await open(null, 'mice');
  try { sound(r); assert.equal(r.pack, 'mice'); assert.equal(r.q, 'From each mouse, what will you measure?'); assert.deepEqual(errors, []); } finally { await b.close(); }
});

/* Found in step 0 (28 Nov 2026), on main at f3dd87229: a pack with a part missing stopped the page with a script
   error or showed "undefined" in a question; a pack that was gone sent the user back to "What do you work with?".
   Permanent tests: each now falls back to the neutral pack, with no error. */
for (const how of ['no-words', 'no-subject', 'text', 'gone', 'newer', 'wrong-id', 'markup', 'all-broken']) {
  test(`a sheet whose pack is missing or broken (${how}) falls back to the neutral pack: no script error, a whole question in plain words`, async () => {
    const { b, errors, r } = await open(how, 'mice');
    try { assert.deepEqual(errors, []); sound(r); assert.equal(r.pack, 'neutral'); assert.equal(r.q, 'From each subject, what will you measure?'); assert.equal(r.known.includes('mice'), false, 'the broken pack is not offered');
      assert.deepEqual([r.used.pack, r.used.version, r.used.asked, r.used.words.subject], ['neutral', 1, 'mice', 'subject'], 'the words used, and the pack the sheet named, are on record'); } finally { await b.close(); }
  });
}

test('with no packs at all, the questions still start, in the neutral words', async () => {
  const { b, errors, r } = await open('nothing', 'mice');
  try { assert.deepEqual(errors, []); sound(r); assert.equal(r.pack, 'neutral'); assert.equal(r.q, 'From each subject, what will you measure?'); assert.deepEqual(r.known, ['neutral']); } finally { await b.close(); }
});

/* Changed 1 Dec 2026 (chooser-b step 6) on Daniel's words: the right-panel field question must not list word lists as answers (raw/2026-11-30-daniel-different-ways-to-sort-opus-look-show-me-the-12-packs-issue-session_01UZiJV8yRecQrCntw4tzGwP.txt, WORDS.md row 12: "right-panel question that asks what field you work in lists the word lists as answers. With 12 instead of 9 - show me this issue dont build anything new"). The nine word lists are no longer rows on the screen; each is found by searching its name. */
test('"What do you work with?" lists no word list: only Something else is a row, the twelve packs are found by search; nothing is chosen in advance; choosing it words the questions plainly', async () => {
  const { b, p, errors, r } = await open(null, null);
  try {
    assert.equal(r.asked, true);
    assert.deepEqual(r.choices, ['neutral'], 'the word lists are not listed as answers'); assert.equal(r.used, null, 'no words are on record before a pack is chosen');
    for (const pk of ['cells', 'chemistry', 'education', 'flies', 'medicine', 'mice', 'physics', 'plants', 'psychology', 'silk-materials', 'silkworms', 'sports']) {
      await p.fill('#qf-pack input.fq', await fieldName(p, pk)); assert.ok(await p.locator('#qf-pack [data-fieldpack="' + pk + '"]').count() >= 1, pk + ' is found by its name');
    }
    await p.fill('#qf-pack input.fq', '');
    assert.equal(await p.locator('#qf-pack .ans.on').count(), 0);
    assert.deepEqual(await p.locator('#qf-pack .ans[data-fieldpack="neutral"] span').allTextContents(), ['Something else', 'In plain words']);
    await p.click('#qf-pack .ans[data-fieldpack="neutral"]'); await p.click('#qf-pack .btn.primary');
    const now = await p.evaluate(() => ({ pack: window.TallyQuestions.state().pack, q: window.TrialPlayer.shown('o_measures').text, used: window.TallyField.used(), org: window.TallyQuestions.planFields().org, bar: window.TallyField.label() }));
    assert.deepEqual([now.pack, now.q, now.used.pack, now.used.version, now.used.asked], ['neutral', 'From each subject, what will you measure?', 'neutral', 1, null]);
    assert.deepEqual([now.org, now.bar], ['', ''], 'the neutral pack is not named as what the user works with, nor as a field');
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

/* Found 29 Nov 2026 in this job, before it was reported: an edit to qflow.js planFields left "subject" and "subjects"
   out of the plan. Permanent test. */
test('the plan still gets the pack\'s name and its words for one and for several (planFields): mice, and the neutral pack', async () => {
  for (const [pack, want] of [['mice', ['Mice', 'mouse', 'mice']], ['neutral', ['', 'subject', 'subjects']]]) {
    const { b, p, errors } = await open(null, pack);
    try {
      const f = await p.evaluate(() => { const x = window.TallyQuestions.planFields(); return [x.org, x.subject, x.subjects, x.flow.pack]; });
      assert.deepEqual(f, want.concat(pack)); assert.deepEqual(errors, []);
    } finally { await b.close(); }
  }
});

test('the pack id and version used are given for a sound pack too, in the page', async () => {
  const { b, errors, r } = await open(null, 'flies');
  try { assert.deepEqual([r.used.format, r.used.pack, r.used.version, r.used.asked, r.used.words.subject], [1, 'flies', 1, null, 'fly']); assert.deepEqual(errors, []); } finally { await b.close(); }
});

test('the neutral pack always works: the question engine walks a whole study in it, start to end, every word filled, no script error', { timeout: 280000 }, () => {
  /* the session tester's own page and walker (tools/session-tester/test/walk.mjs: every screen answered like a plain
     user, no unfilled {slot}, no script error), with the neutral pack put among its packs as guard() puts it in Tally.
     The walker reads the pack beside itself, so it runs from a copy in a folder of its own; nothing in the tester changes. */
  const T = path.join(here, '..', 'tools', 'session-tester'), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'field-packs-')), page = path.join(dir, 'trial.html');
  const neutral = vm.runInNewContext(fs.readFileSync(path.join(here, '..', 'source', 'web', 'field.js'), 'utf8') + '; JSON.stringify(TallyField.neutral())', { console });
  execFileSync(process.execPath, [path.join(T, 'build.mjs'), page]);
  /* the page lets each of its scripts run by its fingerprint (its content security policy), so the script that holds
     the packs gets its new fingerprint with the pack */
  const html = fs.readFileSync(page, 'utf8'), mark = 'window.TRIAL_PACKS={', at = html.indexOf(mark), from = html.lastIndexOf('<script>', at) + 8, to = html.indexOf('</script>', at);
  assert.ok(at > 0 && html.indexOf(mark, at + 1) < 0, 'the tester page has its packs in one place');
  const was = html.slice(from, to), now = was.replace(mark, () => mark + '"neutral":' + neutral.replace(/</g, '\\u003c') + ','), print = t => "'sha256-" + createHash('sha256').update(t, 'utf8').digest('base64') + "'";
  assert.equal(html.split(print(was)).length, 2, 'the fingerprint of the packs script is in the policy once');
  fs.writeFileSync(page, html.slice(0, from).replace(print(was), () => print(now)) + now + html.slice(to));
  fs.mkdirSync(path.join(dir, 'test')); fs.mkdirSync(path.join(dir, 'packs')); fs.writeFileSync(path.join(dir, 'packs', 'neutral.json'), neutral);
  for (const f of ['walk.mjs', 'known.mjs']) fs.copyFileSync(path.join(T, 'test', f), path.join(dir, 'test', f));
  const r = spawnSync(process.execPath, [path.join(dir, 'test', 'walk.mjs'), 'neutral'], { env: { ...process.env, TRIAL_PAGE: page, NODE_PATH: [path.resolve(path.dirname(createRequire(import.meta.url).resolve('playwright')), '..'), process.env.NODE_PATH].filter(Boolean).join(path.delimiter) }, encoding: 'utf8', timeout: 250000 });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /neutral: \d+ screens: .* end\n/); assert.match(r.stdout, /no problems/);
});
