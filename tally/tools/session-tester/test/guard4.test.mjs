// Tester guard 4 (19 November 2026; Fable review of the wiring 4a merge): two ways to a wrong number, closed. A pooled
// category given in turn (3 or more conditions) reached gcmh, and a pooled time given in turn (the event able to
// happen again) reached crossovertime, each on the pool's one value as if it were one subject. Neither has a built
// test on the right unit (QUESTIONS.md, "guard 4"), so both end in the pooled_turn block, as a pooled yes or no does.
// Run from tally/: node --test tools/session-tester/test/guard4.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { load } from './load.mjs';
import { G, facts, outcome, skip, openPath } from './grid.mjs';

const C = load().C, keys = Object.keys(G);
const ids = ch => [ch.id, ch.planned].concat(ch.family ? ch.family.items.map(it => it.choice && it.choice.id) : []).filter(Boolean);
function each(fn) {
  (function walk(i, a) {
    if (i < keys.length) { for (const v of G[keys[i]]) walk(i + 1, Object.assign({}, a, { [keys[i]]: v })); return; }
    if (!skip(a)) fn(a);
  })(0, {});
}

test('grid: no pooled category or pooled time given in turn reaches gcmh or crossovertime', () => {
  const codes = {};
  each(a => {
    if (a.unit !== 'pool' || a.cross !== 'both' || (a.kind !== 'category' && a.kind !== 'time')) return;
    const ch = C.choose(facts(a)), where = JSON.stringify(a);
    assert.ok(!ids(ch).some(x => x === 'gcmh' || x === 'crossovertime'), where);
    assert.equal(outcome(ch), 'blocked', where);
    assert.equal(ch.blockers.code === 'not_answered', openPath(a), JSON.stringify(a));
    codes[ch.blockers.code] = (codes[ch.blockers.code] || 0) + 1;
  });
  // category: two conditions keep in_turn_category (guard 2), three or more are pooled_turn (504 with the main result
  // alone or with a number beside it); time: once only or not answered keep paired_time, again yes is pooled_turn (756)
  // job no-guessing (Daniel, 4 Dec 2026, "we don't guess"): a path with a fact not decided or not sure now holds as not_answered, never a guessed route; the total is unchanged (3024)
  assert.deepEqual(codes, { in_turn_category: 180, pooled_turn: 900, paired_time: 540, not_answered: 1404 });
});

test('the same results read on each one, or on shared holders, keep their routes', () => {
  const base = { sexQ: undefined, second: 'no', lineQ: null, when: 'end', course: 'last', cross: 'both', several: false, again: 'nd', recognisable: 'nd' };
  assert.equal(C.choose(facts(Object.assign({}, base, { kind: 'category', amounts: 'amounts', unit: 'subject' }))).id, 'gcmh');
  assert.equal(C.choose(facts(Object.assign({}, base, { kind: 'time', amounts: 'one', unit: 'subject', again: 'yes' }))).id, 'crossovertime');
  assert.equal(C.choose(facts(Object.assign({}, base, { kind: 'time', amounts: 'one', unit: 'shared', again: 'yes', recognisable: 'yes' }))).id, 'crossovertime');
  // a pooled number in turn stays on the pool mean (the pool is the unit)
  assert.equal(C.choose(facts(Object.assign({}, base, { kind: 'number', amounts: 'amounts', unit: 'pool' }))).id, 'crossover3');
});

test('a pooled category or time as the second main result also blocks the whole result', () => {
  const base = { sexQ: undefined, second: 'no', lineQ: null, when: 'end', course: 'last', cross: 'both', several: false, again: 'yes', recognisable: 'nd', amounts: 'amounts', unit: 'pool', kind: 'number' };
  for (const kind of ['category', 'time']) {
    const f = facts(base);
    f.several = { rule: 'one', items: [{ label: 'result 1', kind: 'number', role: 'main' }, { label: 'result 2', kind, role: 'main' }] };
    const ch = C.choose(f);
    assert.equal(outcome(ch), 'blocked', kind);
    assert.equal(ch.blockers.code, 'pooled_turn', kind);
  }
});
