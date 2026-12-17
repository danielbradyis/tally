// Job plan-novice, lane l4l (10 Dec 2026): amounts given as numbers and a question about a steady rise or fall (q_trend 'line') are
// analysed as a straight line over the amounts (linear regression of the result on the amount; Pearson's test of the slope), which the
// Plan sizes as a regression with one predictor (plan-routing.js: pearson with o_amounts). "Not sure" and "each against none" keep
// the earlier routes: groups each against the side without it (fewer than 5 amounts) or the curve (5 or more).
// The rule and its evidence: tally/QUESTIONS.md, "2026-12-10 plan-novice l4l: a straight line over amounts given as numbers".
// Run from tally/: node --test tools/session-tester/test/trend-route.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { load } from './load.mjs';
import { facts } from './grid.mjs';

const C = load().C;
const base = { kind: 'number', amounts: 'amounts', sexQ: undefined, second: 'no', lineQ: null, when: 'end', course: 'last', unit: 'subject', cross: 'no', several: false, again: 'nd', recognisable: 'nd' };
const pick = (o, extra) => C.choose(Object.assign(facts(Object.assign({}, base, o)), extra || {}));
const four = [0, 10, 20, 40], five = [1, 3, 10, 30, 100];

test('four amounts as numbers and a question about a steady rise or fall: a straight line over the amounts', () => {
  const ch = pick({}, { amountLevels: four, trend: 'line' });
  assert.equal(ch.id, 'pearson'); assert.equal((ch.blocks || []).length, 0);
  assert.match(ch.name, /straight line/i);
  assert.ok((ch.assumed || []).every(t => !/^How many amounts/.test(t)));
});

test('five or more amounts and a straight line asked for: the line, not the curve', () => {
  assert.equal(pick({}, { amountLevels: five, trend: 'line' }).id, 'pearson');
});

test('not sure, or each against none: the earlier routes are unchanged', () => {
  for (const t of ['ns', 'each', undefined]) assert.equal(pick({}, { amountLevels: four, trend: t }).id, 'welchanova', String(t));
  assert.equal(pick({}, { amountLevels: five, trend: 'ns' }).id, 'fourpl');
  assert.equal(pick({}, { amountLevels: five }).id, 'fourpl');
  assert.equal(pick({}, { amountLevels: five, trend: 'each' }).id, 'welchanova');
});

test('a straight line is never taken where it does not fit: amounts not numbers, a score, given in turn, shared holders', () => {
  assert.equal(pick({}, { amountLevels: null, trend: 'line' }).id, 'welchanova');
  assert.equal(pick({ kind: 'score' }, { amountLevels: four, trend: 'line' }).id, 'kruskal');
  assert.notEqual(pick({ unit: 'shared' }, { amountLevels: four, trend: 'line' }).id, 'pearson');
  const ch = pick({ unit: 'shared' }, { amountLevels: four, trend: 'line' });
  assert.ok((ch.assumed || []).some(t => /straight line/i.test(t)), 'says the line was not used');
});

// l4m (review of l4l): the side without it sits at 0 only when it really gets none of what is given (f.noneSide from o_usual)
test('the other side gets something else (o_usual typed, for example "Leaf"): no straight line and no curve, the amounts stay groups', () => {
  assert.equal(pick({}, { amountLevels: four, trend: 'line', noneSide: false }).id, 'welchanova');
  assert.equal(pick({}, { amountLevels: four, trend: 'line', noneSide: true }).id, 'pearson');
  assert.equal(pick({}, { amountLevels: five, noneSide: true }).id, 'fourpl');
  assert.equal(pick({}, { amountLevels: [0, 1, 3, 10, 30], noneSide: false }).id, 'welchanova');
});

// Ruling (STATS-DECISIONS 11 Dec 2026): five positive typed amounts are a curve even when the other side gets something else
test('five positive amounts with the other side given something else: the curve, with a caution that does not say 0', () => {
  const ch = pick({}, { amountLevels: five, noneSide: false });
  assert.equal(ch.id, 'fourpl');
  const cs = (ch.cautions || []).join(' ');
  assert.doesNotMatch(cs, /0 for those given none/);
  assert.match(cs, /left off the curve/);
  assert.match((ch.assumed || []).join(' '), /5 amounts/);
  assert.equal(pick({}, { amountLevels: [0, 1, 3, 10, 30, 100], noneSide: false }).id, 'fourpl');
  assert.equal(pick({}, { amountLevels: [0, 1, 3, 10], noneSide: false }).id, 'welchanova');
  assert.match((pick({}, { amountLevels: five, noneSide: true }).cautions || []).join(' '), /0 for those given none/);
});

test('amountLevels: a decimal comma or commas mixed with semicolons are not read as amounts (not asked)', () => {
  const L = t => { const r = C.amountLevels(t); return r && Array.from(r); };
  assert.equal(L('0,5; 1; 2'), null);
  assert.equal(L('0,5, 1, 2 g'), null);
  assert.equal(L('1; 2, 3'), null);
  assert.equal(L('2,5 mg'), null);
  assert.deepEqual(L('0, 10, 20 and 40 g'), [0, 10, 20, 40]);
  assert.deepEqual(L('0.5; 1; 2'), [0.5, 1, 2]);
});
