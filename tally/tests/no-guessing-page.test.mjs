// No guessing (job no-guessing, 4 Dec 2026), in the built page: a risky fact left "Not decided yet" holds the end of its
// part with a list of what is still to answer, each a link back to its question; the part is done only once each is
// answered; the facts the chooser gets carry what is open, so no test is chosen meanwhile; an answer the sheet
// contradicts is shown at the end of the part, its cell text as text. No red, no words about what an answer will do.
// Run from tally/: node build.mjs && node --test tests/no-guessing-page.test.mjs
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
const M = '#questions #main';
const UNSURE = ['nd', 'ns', 'dk', 'unsure'];

async function open(pack, answers) {
  const b = await chromium.launch(), c = await b.newContext({ viewport: { width: 1440, height: 900 } }), p = await c.newPage();
  const errors = []; p.on('pageerror', e => errors.push(String(e)));
  await (await dashFirst(p)).goto(PAGE);
  await p.evaluate(([pack, answers]) => {
    const at = window.TrialPlayer.flow().indexOf('dash_s1');   /* a place in today's flow, so the run says so (flowV, engine.js remap; 8 Dec 2026) */
    const pr = window.TallyProjects.addProject('Any study', null); window.TallyShell.openProject(pr.id, 'data');
    localStorage.setItem('tally.questions.v1.p.' + pr.id, JSON.stringify({ pack, visits: [], at, history: [at - 1], answers, flowV: 1 }));
    window.TallyQuestions.open();
  }, [pack, answers]);
  await p.waitForSelector(M + ' .dash');
  return { b, p, errors };
}
const links = (p, sel) => p.$$eval(`${M} ${sel} [data-goto]`, e => e.map(x => x.dataset.goto));
const reds = p => p.evaluate(m => [...document.querySelectorAll(m + ' *')].filter(e => { const x = /rgba?\((\d+), (\d+), (\d+)/.exec(getComputedStyle(e).color); return x && +x[1] > 150 && +x[2] < 90 && +x[3] < 90; }).length, M);
/* answer the question a link opens with its first answer that is not "Not sure" or "Not decided yet", then go back */
async function answer(p, id) {
  await p.click(`${M} [data-goto="${id}"]`);
  await p.waitForSelector(`${M} .ans`);
  const opt = await p.$$eval(`${M} .ans[data-opt]`, (e, U) => e.map(x => x.dataset.opt).find(o => !U.includes(o)), UNSURE);
  await p.click(`${M} .ans[data-opt="${opt}"]`);
  const ti = await p.$(`${M} [data-typein]`); if (ti) await ti.fill('20 mg');
  await p.click(`${M} [data-act=return]`);
  await p.waitForSelector(M + ' .dash');
}

test('a risky fact not decided holds the end of the part: listed as a link, no way on, the chooser gets it as open and picks no test', async () => {
  const { b, p, errors } = await open('neutral', { g_data: { id: 'plan' }, o_differs: { id: 'yes' }, o_amounts: { id: 'nd' } });
  try {
    assert.equal(await p.textContent(M + ' h1'), 'Before this part is done');
    const open = await links(p, '[data-open]');
    assert.ok(open.includes('o_amounts'), open.join());
    assert.equal(await p.$(`${M} [data-act=next]`), null, 'no Go on while something is open');
    const facts = await p.evaluate(() => { const f = window.TrialPlayer.outsideFacts(); return { open: f.open.map(o => o.screen), ch: window.TrialChoice.choose(f) }; });
    assert.ok(facts.open.includes('o_amounts')); assert.equal(facts.ch.id, null); assert.match(facts.ch.unsupported, /^Not answered yet/);
    const words = await p.textContent(M);
    assert.equal(/taken as|assum|will (give|use)|would (give|use)|wrong|error|mistake/i.test(words), false, 'no words about what an answer does, no judging words');
    assert.equal(await reds(p), 0, 'no red');
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('answering the listed question, from its link, lets the part finish; the answer is kept, asked once', async () => {
  const { b, p, errors } = await open('neutral', { g_data: { id: 'plan' }, o_differs: { id: 'yes' }, o_amounts: { id: 'nd' }, o_cross: { id: 'one' }, q_aim: { id: 'own', text: 'Does the diet change weight?' } });
  try {
    assert.deepEqual(await links(p, '[data-open]'), ['o_amounts']);
    await answer(p, 'o_amounts');
    assert.equal(await p.$(`${M} [data-hold]`), null, 'the part is done');
    assert.match(await p.textContent(M), /Your project is done\./);
    assert.ok(await p.$(`${M} [data-act=next]`), 'Go on is back');
    const a = await p.evaluate(() => window.TrialPlayer.state().answers.o_amounts.id); assert.notEqual(a, 'nd');
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('an answer the sheet contradicts is shown at the end of its part, with the sheet\'s cell text as text, and holds it', async () => {
  const { b, p, errors } = await open('psychology', { g_data: { id: 'collected' }, o_differs: { id: 'yes' }, o_amounts: { id: 'one' }, o_cross: { id: 'one' } });
  try {
    const stubbed = await p.evaluate(() => {
      const t = { rows: 4, cols: [{ name: 'Person', cells: ['<b>P1</b>', 'P2', 'P3', '<b>P1</b>'] }, { name: 'Task', cells: ['A', 'A', 'B', 'B'] }, { name: 'Score', cells: ['1', '2', '3', '4'] }],
        meta: { labels: { sheet: { layout: 'long', together: false }, cols: [{ role: 'id' }, { role: 'given' }, { role: 'measure' }] } } };
      try { window.TallyApp.table = () => t; } catch (e) { return false; }
      return window.TallyApp.table() === t;
    });
    assert.ok(stubbed, 'the sheet stands in for a pasted one');
    await p.evaluate(() => window.TrialPlayer.redraw());
    await p.waitForSelector(`${M} [data-clash]`);
    assert.deepEqual(await links(p, '[data-clash]'), ['o_cross']);
    const t = await p.textContent(`${M} [data-clash]`);
    assert.match(t, /same .+ is in more than one group/); assert.match(t, /<b>P1<\/b>/, 'the ID as text');
    assert.equal(await p.$(`${M} [data-clash] b`), null, 'no markup from the sheet');
    assert.equal(await p.$(`${M} [data-act=next]`), null, 'held until the answer or the sheet is changed');
    assert.equal(await reds(p), 0, 'no red');
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});
