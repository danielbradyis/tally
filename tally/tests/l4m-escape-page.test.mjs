// Plan-novice l4m (review of l4l, 11 Dec 2026): the thing typed on n_allow reaches the chooser's name ("Pearson's partial correlation,
// allowing for ...") and the plan; typed text is shown as text, never run as markup.
// Run from tally/ after node build.mjs:  node --test tests/l4m-escape-page.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium, openPlan, walkQuestions } from './plan-novice-walk-lib.mjs';
import { BASE } from './plan-novice-walks.mjs';

const tap = o => ({ tap: `#main [data-opt=${o}]` });
const BAD = '<img src=x onerror="window.__l4m=1">';
const pair = { o_differs: tap('no'), o_measures: { tap: ['#main [data-opt=amount]', '#main [data-opt=amount2]'] }, q_main: tap('amount'), q_aim: tap('pair'), n_pair: tap('p_amount2'), n_same: tap('diff') };

test('a typed name on n_allow is shown as text on the plan, never as markup', { skip: !chromium && 'playwright not installed', timeout: 240000 }, async () => {
  const b = await chromium.launch();
  try {
    const p = await openPlan(b);
    await walkQuestions(p, { ...BASE, ...pair, n_allow: { tap: '#main [data-opt=one]', fill2: { '#main [data-typein]': BAD } } });
    const name = await p.evaluate(() => window.TallyQuestions.planFields().flow.choice.name);
    assert.ok(name.includes(BAD.slice(0, 60).replace(/\s+/g, ' ').trim()), name);
    await p.evaluate(() => window.TallyApp.show('plan'));
    await p.waitForTimeout(500);
    const r = await p.evaluate(() => ({ ran: window.__l4m === 1, imgs: document.querySelectorAll('#plan img[src="x"], #main img[src="x"]').length, text: document.body.innerText.includes('<img src=x') }));
    assert.equal(r.ran, false); assert.equal(r.imgs, 0); assert.equal(r.text, true, 'the typed text is shown literally');
    assert.deepEqual(p.errors, []);
  } finally { await b.close(); }
});
