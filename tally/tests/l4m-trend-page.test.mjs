// Plan-novice l4m (review of l4l, 11 Dec 2026): q_trend (a straight line over the amounts, with the side without it at 0) is asked only when
// the others really get none of what is given (o_usual); with something else typed for them ("Leaf") it is not asked and no line is chosen.
// Run from tally/ after node build.mjs:  node --test tests/l4m-trend-page.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium, openPlan, walkQuestions } from './plan-novice-walk-lib.mjs';
import { BASE } from './plan-novice-walks.mjs';

const tap = o => ({ tap: `#main [data-opt=${o}]` });
const tapType = (o, sel, v) => ({ tap: `#main [data-opt=${o}]`, fill2: { [sel]: v } });
const amounts = { o_amounts: tapType('amounts', '[data-typein]', '0, 10, 20 and 40 g'), q_trend: tap('line') };
const chosen = p => p.evaluate(() => { const c = window.TallyQuestions.planFields().flow.choice; return c ? c.id : null; });

for (const [name, usual, asked, id] of [
  ['the others get the same with nothing added: q_trend is asked and the line chosen', {}, true, 'pearson'],
  ['the others get something else ("Leaf"): q_trend is not asked and the amounts stay groups', { o_usual: tapType('u1', '[data-typein]', 'Leaf') }, false, null],
]) {
  test(name, { skip: !chromium && 'playwright not installed', timeout: 240000 }, async () => {
    const b = await chromium.launch();
    try {
      const p = await openPlan(b);
      const q = await walkQuestions(p, { ...BASE, ...amounts, ...usual });
      assert.equal(q.screens.some(s => s.id === 'q_trend'), asked);
      const c = await chosen(p);
      if (id) assert.equal(c, id); else assert.notEqual(c, 'pearson');
      assert.deepEqual(p.errors, []);
    } finally { await b.close(); }
  });
}
