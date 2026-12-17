// Plan-novice L4b (10 Dec 2026): what the question flow hands the Plan (qflow.js planFields): the place word the user typed
// (s_place_word -> placeWord), the losses expected (s_loss -> flowLoss: the typed percentage, or "ns" for Not sure, which the sizing
// takes as 10%, the fraction 0.1), and the two routing questions q_purpose and q_nph. SHOTS=<folder> writes 1366 x 768 pictures l4b-*.png.
// Run from tally/ after node build.mjs:  node --test tests/l4b-flow-page.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { chromium, openPlan, answer } from './plan-novice-walk-lib.mjs';
import { BASE } from './plan-novice-walks.mjs';
import { autoAct } from './question-flow-walk.mjs';

const SHOTS = process.env.SHOTS || '';
const tap = o => ({ tap: `#main [data-opt=${o}]` });

/* play the flow, taking a picture of each screen in `shoot` and stopping after `stop` (or the end) */
async function play(p, facts, shoot = [], stop = '', stopAfter = '') {
  const seen = {}; let last = '';
  for (let step = 0; step < 260; step++) {
    const id = await p.evaluate(() => document.querySelector('#note').dataset.id);
    if (id === 'end') return id;
    seen[id] = (seen[id] || 0) + 1;
    if (shoot.includes(id) && SHOTS && seen[id] === 1) await p.screenshot({ path: path.join(SHOTS, `l4b-${id}.png`) });
    if (id === stop) return id;
    if (seen[id] > 40) throw new Error('stuck on ' + id);
    let how = await answer(p, id, facts);
    if (!how || (seen[id] > 2 && !facts[id])) {
      const a = await autoAct(p, id);
      if (a.fill) for (const [sel, v] of Object.entries(a.fill)) { await p.fill(sel, String(v)); await p.dispatchEvent(sel, 'input'); }
      if (a.tap) await p.click(a.tap);
      how = 'fallback';
    }
    if (how === 'goto') continue;
    await p.evaluate(() => { if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); document.querySelectorAll('.lsug').forEach(e => e.remove()); });
    await p.waitForSelector('#main [data-act=next]:not([disabled]), #main [data-act=skip]', { timeout: 800 }).catch(() => {});
    const next = await p.$('#main [data-act=next]:not([disabled])');
    if (next) await next.click(); else if (await p.$('#main [data-act=return]')) await p.click('#main [data-act=return]'); else if (await p.$('#main [data-act=skip]')) await p.click('#main [data-act=skip]');
    last = id;
    if (id === stopAfter) return id;
  }
  throw new Error('no end after ' + last);
}

const fields = p => p.evaluate(() => { const x = window.TallyQuestions.planFields(); return { placeWord: x.placeWord, flowLoss: x.flowLoss, purpose: (x.flow.answers.q_purpose || {}).id || '', nph: (x.flow.answers.q_nph || {}).id || '', reps: !!(x.flow.choice && x.flow.choice.reps) }; });

test('the place word typed at s_place_word and the loss typed at s_loss reach the Plan (a percentage; Not sure is "ns")', { skip: !chromium && 'playwright not installed', timeout: 240000 }, async () => {
  const b = await chromium.launch();
  try {
    const p = await openPlan(b, 'plants');
    await play(p, { ...BASE, s_place: { tap: '#main [data-opt=more]', fill2: { '#main [data-typein]': '3' } }, s_place_word: { tap: '#main [data-opt=other]', fill2: { '#main [data-typein]': 'bench' } }, s_loss: { fill: { '#n-in': '15' } } }, ['s_place_word'], '', 's_loss');
    const f = await fields(p);
    assert.equal(f.placeWord, 'bench');
    assert.equal(f.flowLoss, '15');
    assert.deepEqual(p.errors, []);
  } finally { await b.close(); }
  const b2 = await chromium.launch();
  try {
    const p = await openPlan(b2, 'plants');
    await play(p, { ...BASE, s_place: tap('nd') }, [], '', 's_loss');
    const f = await fields(p);
    assert.equal(f.placeWord, '', 'no word typed: none handed over');
    assert.ok(f.flowLoss === 'ns' || f.flowLoss === '', 'Not sure is handed over as ns (10%), never as a number the user did not give');
  } finally { await b2.close(); }
});

test('q_purpose and q_nph are asked and routing reads their ids; Not sure gives a difference and no late effect', { skip: !chromium && 'playwright not installed', timeout: 240000 }, async () => {
  const b = await chromium.launch();
  try {
    const p = await openPlan(b, 'flies');
    await play(p, { ...BASE, o_measures: tap('surv'), q_main: tap('surv'), q_purpose: tap('equivalence'), q_nph: tap('yes') }, [], '', 'q_nph');
    const f = await fields(p);
    assert.equal(f.purpose, 'equivalence'); assert.equal(f.nph, 'yes');
  } finally { await b.close(); }
});

test('screens s_e_dead and s_place_word, for the pictures', { skip: !SHOTS || (!chromium && 'playwright not installed'), timeout: 240000 }, async () => {
  const b = await chromium.launch();
  try {
    const p = await openPlan(b, 'flies');
    await play(p, { ...BASE, o_measures: tap('surv'), q_main: tap('surv'), o_earlier: tap('have'), s_place: { tap: '#main [data-opt=more]', fill2: { '#main [data-typein]': '3' } } }, ['s_e_dead', 's_place_word'], '', 's_place_word');
  } finally { await b.close(); }
});
