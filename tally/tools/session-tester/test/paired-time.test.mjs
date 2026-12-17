// A time result measured twice on the same subject is not analysed yet (guard, 19 November 2026, statistics manager 7):
// decide() ignores design 'paired' for 'surv', so these paths ran an unpaired log-rank test on paired data. Every grid
// path with conditions in turn and a time result must end in a worded block, never in a survival test.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { load } from './load.mjs';
import { G, facts, outcome, skip, openPath } from './grid.mjs';

const SURV = ['kaplanmeier', 'stratlogrank', 'coxinteraction', 'vialfrailty', 'icluster'];

test('conditions in turn with a time result: every grid path is blocked, none reaches a survival test', () => {
  const { C } = load(), keys = Object.keys(G), codes = {};
  let n = 0;
  (function walk(i, a) {
    if (i < keys.length) { for (const v of G[keys[i]]) walk(i + 1, Object.assign({}, a, { [keys[i]]: v })); return; }
    if (skip(a)) return;
    if (a.kind !== 'time' || a.cross !== 'both' || a.again !== 'nd') return;   // tester wiring 4a: not answered (wiring4a.test.mjs covers yes and no)
    n++;
    const ch = C.choose(facts(a)), where = JSON.stringify(a);
    assert.equal(outcome(ch), 'blocked', where);
    assert.ok(!SURV.includes(ch.id) && !SURV.includes(ch.planned), where);
    assert.equal(ch.blockers.code === 'not_answered', openPath(a), where);
    codes[ch.blockers.code] = (codes[ch.blockers.code] || 0) + 1;
  })(0, {});
  assert.equal(n, 2268);
  // individuals or pools, two conditions: the new block; three or more: in_turn_three; shared holders: cross_time
  // job no-guessing (Daniel, 4 Dec 2026, "we don't guess"): a path with a fact not decided or not sure now holds as not_answered, never a guessed route: every path here has "whether it can happen again" not decided, so all 2268 hold (before: paired_time 1512, cross_time 756)
  assert.deepEqual(codes, { not_answered: 2268 });   // tester wiring 4a: three or more in turn take the paired-time block
});

test('the same study with different ones on each side still gets the log-rank test', () => {
  const { C } = load();
  const a = { kind: 'time', amounts: 'one', sexQ: undefined, second: 'no', lineQ: null, when: 'end', course: 'last', unit: 'subject', several: false };
  assert.equal(C.choose(facts(Object.assign({}, a, { cross: 'no' }))).id, 'kaplanmeier');
  const ch = C.choose(facts(Object.assign({}, a, { cross: 'both' })));
  assert.equal(ch.id, null);
  assert.equal(ch.blockers.code, 'paired_time');
  assert.ok(ch.blockers.answers.some(x => x.key === 'cross' && /Kaplan-Meier/.test(x.test)));
});
