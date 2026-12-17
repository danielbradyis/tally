// Plan-novice l4l (10 Dec 2026): qflow.js planFields sets a.per (the {many} in one {holder} or in one mixed sample, which the seal and
// the allocation read) from the person's own answer: o_per_holder when answered, else s_pool_n for mixed samples with no holders;
// before, it came from n / holders or the pack's default 4 alone. QUESTIONS.md, "2026-12-10 plan-novice l4l: the number in one holder".
// Run from tally/ after node build.mjs:  node --test tests/l4l-per-page.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium, openPlan, walkQuestions } from './plan-novice-walk-lib.mjs';
import { BASE } from './plan-novice-walks.mjs';

const tap = o => ({ tap: `#main [data-opt=${o}]` });
const num = v => ({ fill: { '#n-in': v } });
const per = p => p.evaluate(() => window.TallyQuestions.planFields().per);

test('a.per is the number typed for one holder (o_per_holder), not n / holders', { skip: !chromium && 'playwright not installed', timeout: 240000 }, async () => {
  const b = await chromium.launch();
  try {
    const p = await openPlan(b);
    await walkQuestions(p, { ...BASE, o_form: tap('shared'), o_together: tap('together'), o_per_holder: num(5), s_holders: num(30), o_reach: tap('shared') });
    assert.equal(await per(p), '5');
    assert.deepEqual(p.errors, []);
  } finally { await b.close(); }
});

test('a.per is the number mixed into one sample (s_pool_n) when no holders are named', { skip: !chromium && 'playwright not installed', timeout: 240000 }, async () => {
  const b = await chromium.launch();
  try {
    const p = await openPlan(b);
    await walkQuestions(p, { ...BASE, o_measures: { fill: { '#main [data-typed]': 'Expression' } }, o_kind: tap('number'), q_aim: tap('m_typed0'), s_sample: tap('typed0'), s_pool_any: tap('yes'), s_pool_n: num(3) });
    assert.equal(await per(p), '3');
    assert.deepEqual(p.errors, []);
  } finally { await b.close(); }
});
