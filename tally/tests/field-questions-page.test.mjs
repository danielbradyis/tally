// Job chooser-b, steps 4 to 7 (1 Dec 2026; API-BRIEF.md): in the built page (Tally.html), the field question of the right panel (the full two-level chooser,
// collapsed), the ticks made there (the project's own; the Labels bar's chip names them), the question "What are you studying?" (n_kind: only when no ticked
// field has a word list; Animals asks the end-point questions), species and strain as label rows only where Daniel's rule says, and the sealed plan's record.
// A test for each of his words of 29 Nov to 1 Dec: two levels, several ticks (the first is primary and its study's words win), Copy to all and Copy to
// selected stay, no ERC code on screen, lists alphabetical, nothing greyed out, every visible word through tr(), no red line about the user's choices.
// Run from tally/: node build.mjs && node --test tests/field-questions-page.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
// The guided panel opens by default here (TALLY_GUIDE_DEFAULT, quick.js): since 8 Dec 2026 it opens from "Check which test to use".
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
const TABLE = 'Plant\tFeed\tHeight (cm)\nP01\tA\t4.8\nP02\tA\t5.2\nP03\tA\t4.5\nP04\tB\t5.1\nP05\tB\t4.7\nP06\tB\t5.3';
const END = ['o_live', 'r_leave', 's_checks', 'r_ordered', 'r3_one', 'r3_replace', 'r3_reduce', 'r3_refine'];   // D2 "end": the end-point and welfare questions
const CONSENT = ['h_concept', 'h_age', 'h_form', 'h_seen', 'o_chosen', 'r_aware', 'r_stop'];

async function open(store) {
  const b = await chromium.launch(), c = await b.newContext({ viewport: { width: 1440, height: 900 } }), p = await c.newPage();
  const errors = []; p.on('pageerror', e => errors.push(String(e)));
  if (store) await c.addInitScript(s => { if (!sessionStorage.getItem('fq-set')) { sessionStorage.setItem('fq-set', '1'); for (const [k, v] of Object.entries(s)) localStorage.setItem(k, v); } }, store);
  await p.addInitScript(() => { window.TALLY_GUIDE_DEFAULT = true; }); await p.addInitScript(() => { window.TALLY_FIELD_QUESTION = true; window.TALLY_LABELS_MORE = true; }); await (await dashFirst(p)).goto(PAGE);
  return { b, c, p, errors };
}
/* a project with no pack yet, and its field question; `run` is a run record to start from (a pack, answers) */
async function ask(p, run) {
  return p.evaluate(r => {
    const pr = window.TallyProjects.addProject('Any study', null); window.TallyShell.openProject(pr.id, 'data');
    if (r) localStorage.setItem('tally.questions.v1.p.' + pr.id, JSON.stringify(Object.assign({ visits: [], at: 1 }, r)));
    window.TallyQuestions.open(); return pr.id;
  }, run || null).then(async id => { await p.waitForSelector(run && run.pack ? '#questions #main' : '#qf-pack:not([hidden])'); return id; });
}
/* the same question as the right panel asks it beside a pasted sheet */
const askPanel = async p => { await p.evaluate(() => { const pr = window.TallyProjects.addProject('Any study', null); window.TallyShell.openProject(pr.id, 'data'); }); await p.evaluate(t => (window.Grid.paste(t), window.document.querySelector('#rpanel [data-act="confirm"]')?.click()), TABLE); await p.waitForSelector('#rpanel #qf-pack:not([hidden])'); };
/* the opening screen of the questions, then the first question */
const begin = async p => { await p.waitForSelector('#questions #main [data-act=next]'); await p.click('#questions #main [data-act=next]'); await p.waitForSelector('#questions #main .ans[data-opt=plan]'); };
const run = (p, id) => p.evaluate(i => JSON.parse(localStorage.getItem('tally.questions.v1.p.' + i)), id);
const flow = p => p.evaluate(() => { const T = window.TrialPlayer; return { ids: T.shownIds(), at: T.flow()[T.state().at], pack: T.state().pack, flow: T.flow() }; });
const names = (p, ids) => p.evaluate(ids => { const N = {}; for (const d of window.OSCAIL_FIELD_TREE.domains) { N[d.id] = d.name; for (const q of d.panels) { N[q.id] = q.name; for (const s of q.studies) N[s.id] = s.name; } } return ids.map(i => N[i]); }, ids);
const sheet = async p => { await p.evaluate(t => (window.Grid.paste(t), window.document.querySelector('#rpanel [data-act="confirm"]')?.click()), TABLE); await p.waitForSelector('#data .glbar [data-act=field]', { state: 'attached' }); };
const chip = p => p.textContent('#data .glbar [data-act=field]');
const RED = c => { const m = /rgba?\((\d+), (\d+), (\d+)/.exec(c); return !!m && +m[1] > 150 && +m[2] < 90 && +m[3] < 90; };
const redIn = (p, sel) => p.evaluate(([s, src]) => { const red = new Function('c', 'return (' + src + ')(c)'); return [...document.querySelector(s).querySelectorAll('*')].filter(e => (e.offsetWidth || e.offsetHeight) && [e].some(x => { const cs = getComputedStyle(x); return red(cs.color) || red(cs.backgroundColor) || red(cs.borderTopColor); })).map(e => e.className); }, [sel, RED.toString()]);

test('the field question of the right panel is the full chooser, collapsed: three domains, the search box, Something else; no word list is an answer, no ERC code, nothing greyed, no red, it fits', async () => {
  const { b, p, errors } = await open();
  try {
    await askPanel(p);
    assert.equal(await p.textContent('#qf-pack h1'), 'What do you work with?');
    assert.deepEqual(await p.locator('#qf-pack [data-fieldpack]').evaluateAll(e => e.map(x => x.dataset.fieldpack)), ['neutral'], 'no word list as an answer (Daniel, 30 Nov)');
    assert.deepEqual(await p.locator('#qf-pack [role=treeitem] > .frow .nm').allTextContents(), ['Life Sciences', 'Physical Sciences and Engineering', 'Social Sciences and Humanities', 'Something else']);
    assert.equal(await p.locator('#qf-pack input.fq').count(), 1, 'the search box');
    const m = await p.evaluate(() => { const e = document.getElementById('qf-pack'), r = e.getBoundingClientRect(); return { text: e.innerText, fits: document.querySelector('#rpanel .rp-body').scrollHeight <= document.querySelector('#rpanel .rp-body').clientHeight + 1 && r.bottom <= innerHeight, faded: [...e.querySelectorAll('.fchooser *')].filter(x => (x.offsetWidth || x.offsetHeight) && getComputedStyle(x).opacity !== '1' && !x.matches('.fq')).length, grey: e.querySelectorAll('[aria-disabled=true], .fn[disabled]').length }; });
    assert.equal(/\b(LS|PE|SH)\d+\b/.test(m.text), false, 'no ERC code on screen'); assert.equal(m.fits, true, 'the question fits the panel'); assert.equal(m.faded, 0, 'nothing faded'); assert.equal(m.grey, 0, 'no greyed-out row');
    assert.deepEqual(await redIn(p, '#qf-pack'), [], 'no red');
    assert.equal(await p.locator('#qf-pack .btn.primary').isDisabled(), true, 'Next waits for a tick');
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('the collapsed chooser opens to two levels, domain then panel, then the study; every list is alphabetical (the domains keep their order); no ERC code appears', async () => {
  const { b, p, errors } = await open();
  try {
    await ask(p);
    for (const id of ['LS', 'PE', 'SH']) await p.locator('#qf-pack [data-id="' + id + '"] > .frow .nm').click();
    const lists = await p.evaluate(() => [...document.querySelectorAll('#qf-pack .fkids')].map(k => [...k.children].map(c => c.querySelector('.nm').textContent)));
    assert.ok(lists.length >= 3, 'each open domain lists its panels');
    for (const l of lists) assert.deepEqual(l, l.slice().sort((a, c) => a.localeCompare(c)), 'alphabetical: ' + l.join(' | '));
    const panel = await p.locator('#qf-pack [aria-level="2"]').count(); assert.equal(panel, 28, 'three domains hold the 28 panels');
    await p.locator('#qf-pack [data-id="LS5"] > .frow .nm').click().catch(() => {});
    assert.equal(/\b(LS|PE|SH)\d+\b/.test(await p.evaluate(() => document.getElementById('qf-pack').innerText)), false);
    await p.fill('#qf-pack input.fq', 'glycobiology'); assert.equal(await p.textContent('#qf-pack .fcount'), '1 result', 'the search finds a hidden ERC group name and leads to its panel');
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

/* removed 8 Dec 2026 (job stats-first-ui): the Field chip and the field window are gone */

/* removed 8 Dec 2026 (job stats-first-ui): the Field chip and the field window are gone */

/* removed 8 Dec 2026 (job stats-first-ui): the Field chip and the field window are gone */

/* removed 8 Dec 2026 (job stats-first-ui): the Field chip and the field window are gone (Daniel, 8 Dec 2026) */

/* removed 8 Dec 2026 (job stats-first-ui): the Field chip and the field window are gone (Daniel, 8 Dec 2026) */

/* removed 8 Dec 2026 (job stats-first-ui): the Field chip and the field window are gone (Daniel, 8 Dec 2026) */

/* the plain words ask what is studied */
const KINDS = ['Animals', 'Cells or tissue', 'People', 'Plants', 'Things or materials', 'Something else'];
const neutral = (p, answers) => ask(p, { pack: 'neutral', answers: Object.assign({ g_data: { id: 'plan' } }, answers || {}) });

test('"What are you studying?" comes straight after the first question, with Animals, Cells or tissue, People, Plants, Things or materials and Something else last; one answer', async () => {
  const { b, p, errors } = await open();
  try {
    await ask(p); await p.click('#qf-pack .ans[data-fieldpack=neutral]'); await p.click('#qf-pack .btn.primary');
    await begin(p); await p.click('#questions #main .ans[data-opt=plan]'); await p.click('#questions #main [data-act=next]');
    assert.equal(await p.textContent('#questions #main h1'), 'What are you studying?');
    assert.deepEqual(await p.locator('#questions #main .ans').allTextContents(), KINDS);
    assert.equal(await p.locator('#questions #main .ans[aria-pressed=true], #questions #main .ans.on').count(), 0, 'nothing chosen in advance');
    assert.equal(await p.locator('#questions #main input[type=checkbox]').count(), 0, 'one answer only (Daniel, 1 Dec)');
    assert.deepEqual(await redIn(p, '#questions #main'), [], 'no red line about the user\'s choice');
    assert.equal(await p.locator('#questions #main .soft, #questions #main .hint').count(), 0, 'no grey help text on n_kind');
    await p.click('#questions #main .ans[data-opt=animals]'); await p.click('#questions #main [data-act=next]');
    assert.notEqual((await flow(p)).at, 'n_kind', 'asked once: the next screen follows');
    assert.deepEqual((await p.evaluate(() => window.TallyQuestions.state().answers.n_kind)), { id: 'animals' }, 'the answer is stored with the other answers');
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('"What are you studying?" is asked only when no ticked field has a word list: never with a word list; the answer is kept when a word list takes the sheet', async () => {
  const { b, p, errors } = await open();
  try {
    for (const pack of ['mice', 'flies', 'silkworms', 'plants', 'cells', 'education', 'psychology', 'sports', 'silk-materials']) {
      await ask(p, { pack, answers: { g_data: { id: 'plan' } } });
      assert.equal((await flow(p)).ids.includes('n_kind'), false, pack + ': a word list, not asked');
    }
    await neutral(p); assert.equal((await flow(p)).ids.includes('n_kind'), true, 'plain words: asked');
    const id = await neutral(p, { n_kind: { id: 'animals' } });
    await p.evaluate(() => { window.TallyField.setFields(['mice']); window.TallyField.setSheet(window.TallyProjects.currentId()); });
    const r = await run(p, id); assert.equal(r.pack, 'mice'); assert.deepEqual(r.answers.n_kind, { id: 'animals' }, 'kept, whatever is ticked later');
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('the answer picks the switches of the nearest word list: Animals asks the end-point and welfare questions, People the consent questions, the others neither', async () => {
  const { b, p, errors } = await open();
  try {
    const got = {};
    for (const k of [null, 'animals', 'cells', 'people', 'plants', 'things', 'else']) {
      await neutral(p, k ? { n_kind: { id: k } } : {}); const f = await flow(p);
      got[k] = [END.filter(x => f.ids.includes(x)).length, CONSENT.filter(x => f.ids.includes(x)).length, f.ids.length];
    }
    assert.ok(got.animals[0] >= 6, 'Animals: the end-point and welfare questions ' + got.animals);   /* 6 since 8 Dec 2026: the trial's second 3Rs page (r3_one) is not shown in Tally (Daniel: "one clean 3Rs check") */ for (const k of ['null', 'cells', 'people', 'plants', 'things', 'else']) assert.equal(got[k][0], 0, k + ' asks none of the end-point questions');
    assert.ok(got.people[1] >= 3, 'People: consent'); for (const k of ['null', 'animals', 'cells', 'plants', 'things', 'else']) assert.equal(got[k][1], 0, k + ' asks no consent question');
    assert.equal(got.things[2], got.else[2], 'Things or materials and Something else ask the same'); assert.equal(got.else[2], got.null[2], 'and as many as the plain words did');
    assert.ok(got.animals[2] > got.cells[2] && got.cells[2] > got.else[2]);
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

/* removed 8 Dec 2026 (job stats-first-ui): the Field chip and the field window are gone (Daniel, 8 Dec 2026) */

/* removed 8 Dec 2026 (job stats-first-ui): the Field chip and the field window are gone (Daniel, 8 Dec 2026) */

test('the sealed plan names the word list and its version, and the answer to "What are you studying?" is in its answers', async () => {
  const { b, p, errors } = await open();
  try {
    await neutral(p, { n_kind: { id: 'cells' } });
    const rec = await p.evaluate(() => { window.TallyQuestions.handOver(); const P = window.TallyProjects.project(); return JSON.parse(JSON.stringify(window.TallyPlanSeal.recordOf(P, [], 0))); });
    assert.deepEqual(rec.pack, { id: 'neutral', version: 1 }, 'the word list the questions used');
    assert.deepEqual(rec.answers.flow.answers.n_kind, { id: 'cells' }, 'the plan can name what was studied');
    assert.equal(JSON.stringify(rec).includes('"fields"'), false, 'no tick list in the sealed plan');
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

/* removed 8 Dec 2026 (job stats-first-ui): the Field chip and the field window are gone (Daniel, 8 Dec 2026) */
