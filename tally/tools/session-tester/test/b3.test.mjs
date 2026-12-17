// Tester B3 (19 November 2026; chooser audit B, item 3): a plain before and after study (the same ones measured before
// and after, one fixed order) and matched pairs (littermates, left and right) had no route; answered as "each has both,
// one after the other", they reached the crossover analyses, which the engine refuses when every one has the same
// order. Facts cross 'before' and 'matched' now go to the paired tests: paired t (or on log values) for a number,
// Wilcoxon signed-rank for scores and counts, McNemar for a yes or no; a time or a category is refused with the
// existing paired_time and in_turn_category words (QUESTIONS.md, "B3").
// Run from tally/: node --test tools/session-tester/test/b3.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { load } from './load.mjs';
import { G, PAIRED_FIXED, facts, outcome, skip, openPath } from './grid.mjs';

const C = load().C, keys = Object.keys(G), XO = ['xover', 'logxover', 'xoverrank', 'mainlandgart', 'crossover3', 'crossovertime', 'gcmh', 'clusteredcat'];
function each(cv, fn) {
  (function walk(i, a) {
    if (i < keys.length) { for (const v of (keys[i] === 'cross' ? [cv] : G[keys[i]])) walk(i + 1, Object.assign({}, a, { [keys[i]]: v })); return; }
    if (!skip(a)) fn(a);
  })(0, {});
}

test('grid: before and after, and matched pairs, never reach a crossover or in-turn analysis, and every path ends in a test or a worded block', () => {
  for (const cv of PAIRED_FIXED) {
    const tests = {}, codes = {};
    each(cv, a => {
      const ch = C.choose(facts(a)), where = JSON.stringify(a), o = outcome(ch);
      assert.notEqual(o, 'empty', where);
      // job no-guessing (Daniel, 4 Dec 2026, "we don't guess"): the course "Not sure" holds as not_answered, and no other path does
      assert.equal(o === 'blocked' && ch.blockers.code === 'not_answered', openPath(a), where);
      if (o === 'test') { assert.ok(!XO.includes(ch.id), where + ' ' + ch.id); tests[ch.id] = (tests[ch.id] || 0) + 1; }
      else codes[ch.blockers.code] = (codes[ch.blockers.code] || 0) + 1;
      if (a.kind === 'time') assert.equal(o === 'blocked' && ['paired_time', 'pooled_turn', 'not_answered'].includes(ch.blockers.code), true, where + ' ' + (ch.id || ch.blockers.code));
    });
    // the independent-sides tests are never the answer for the same ones measured twice
    for (const id of ['welch', 'mannwhitney', 'fisher', 'kaplanmeier', 'twoway', 'additive', 'ancova']) assert.ok(!tests[id], cv + ' ' + id);
    assert.ok(tests.pairedt > 0 && tests.wilcoxon > 0 && tests.mcnemar > 0, cv + ' ' + JSON.stringify(tests));
  }
});

const base = { kind: 'number', amounts: 'one', sexQ: undefined, second: 'no', lineQ: null, when: 'end', course: 'last', unit: 'subject', several: false, again: 'nd', recognisable: 'nd' };
const pick = (o) => C.choose(facts(Object.assign({}, base, o)));

test('routes: number to paired t, score and count to Wilcoxon, yes or no to McNemar; time and category refused', () => {
  for (const cross of PAIRED_FIXED) {
    assert.equal(pick({ cross }).id, 'pairedt');
    assert.equal(pick({ cross, kind: 'score' }).id, 'wilcoxon');
    assert.equal(pick({ cross, kind: 'count' }).id, 'wilcoxon');
    assert.equal(pick({ cross, kind: 'yesno' }).id, 'mcnemar');
    const t = pick({ cross, kind: 'time' }); assert.equal(t.id, null); assert.equal(t.blockers.code, 'paired_time');
    const c = pick({ cross, kind: 'category' }); assert.equal(c.id, null); assert.equal(c.blockers.code, 'in_turn_category');
    // shared holders: one value per holder under each condition, then the paired test
    assert.equal(pick({ cross, unit: 'shared' }).id, 'pairedt');
    assert.equal(pick({ cross, unit: 'shared', kind: 'yesno' }).id, 'pairedt');
    const sc = pick({ cross, unit: 'shared', kind: 'category' }); assert.equal(sc.id, null); assert.equal(sc.blockers.code, 'in_turn_category');
    // three conditions (before and two later times, or matched sets of 3): the paired tests for 3, no period term
    const m = pick({ cross, amounts: 'amounts' }); assert.equal(m.id, 'rmanova'); assert.equal(m.k, 3);
    assert.equal(pick({ cross, amounts: 'amounts', kind: 'score' }).id, 'friedman');
    assert.equal(pick({ cross, amounts: 'amounts', kind: 'yesno' }).id, 'cochranq');
  }
});

test('grid words: no period, order, carry-over or in-turn talk anywhere for before and after, or matched pairs (except the reused blocker words)', () => {
  const bad = /carry-over|\bperiod|drawn at random by Tally|half one way|alternates|Williams|given in turn|every condition, one after the other/i, ownMatched = /measured twice on the same (?!matched (pair|set))|same individuals/i;
  for (const cv of PAIRED_FIXED) each(cv, a => {
    const ch = C.choose(facts(a)), where = JSON.stringify(a);
    const text = [].concat(ch.cautions || [], ch.assumed || [], ch.why || '', ch.unsupported || '', ch.label || '').join(' ');
    assert.ok(!bad.test(text), where + ' ' + (text.match(bad) || [])[0]);
    if (cv === 'matched') assert.ok(!ownMatched.test(text), where + ' ' + (text.match(ownMatched) || [])[0]);
    // three conditions: no "twice" alone, no "two conditions" alone, no "pair" for matched sets
    if (a.amounts !== 'one') {
      assert.ok(!/measured twice on the same [^,]*\)|before and the after|two conditions in turn,/.test(text), where + ' k3 ' + text.slice(0, 200));
      if (cv === 'matched') assert.ok(!/\bpairs?\b/.test(text.replace(/\(or every pair\)|differences within pairs/g, '')), where + ' sets ' + (text.match(/.{60}\bpairs?\b.{20}/) || [''])[0]);
      if (cv === 'before') assert.ok(!/before and after/i.test(text), where + ' times ' + (text.match(/.{60}before and after.{20}/i) || [''])[0]);
    }
  });
});

test('small numbers of holders: matched holders count in pairs, three conditions need 3', () => {
  const at = (o, H) => { const g = facts(Object.assign({}, base, { unit: 'shared' }, o)); g.holders = { shared: true, H, perSide: H / 2, per: 4 }; return C.choose(g); };
  assert.equal(at({ cross: 'matched', kind: 'score' }, 10).id, null);   // 5 pairs: Wilcoxon cannot reach 0.05
  assert.equal(at({ cross: 'matched', kind: 'score' }, 12).id, 'wilcoxon');
  assert.equal(at({ cross: 'matched' }, 4).id, null);                     // 2 pairs
  assert.equal(at({ cross: 'matched' }, 6).id, 'pairedt');
  assert.equal(at({ cross: 'before', amounts: 'amounts' }, 2).id, null);  // 2 holders, 3 times
  assert.equal(at({ cross: 'before', amounts: 'amounts' }, 4).id, 'rmanova');
  assert.equal(at({ cross: 'matched', amounts: 'amounts' }, 6).id, null); // 2 sets of 3
  assert.equal(at({ cross: 'matched', amounts: 'amounts' }, 9).id, 'rmanova');
  assert.equal(at({ cross: 'before' }, 4).id, 'pairedt');                 // before: holders are the units, as for the crossover
});

test('words: no period, order or carry-over talk; the right caution for each design', () => {
  const b = pick({ cross: 'before' }), m = pick({ cross: 'matched' });
  for (const ch of [b, m]) {
    const all = ch.cautions.concat(ch.assumed).join(' ');
    assert.ok(!/carry-over|drawn at random by Tally, half in each order|period/i.test(all), all);
    assert.ok(!ch.period);
  }
  assert.ok(b.cautions.some(c => /changes with time alone/.test(c)), b.cautions.join(' | '));
  assert.ok(m.cautions.some(c => /pairs must be formed before/.test(c)), m.cautions.join(' | '));
  assert.ok(m.assumed.some(c => /drawn at random within each pair/.test(c)), m.assumed.join(' | '));
  assert.ok(/Each pair was matched/.test(m.why), m.why);
  assert.ok(pick({ cross: 'before', when: 'startend' }).assumed.some(c => /start and the reading at the end are the before/.test(c)));
  // the crossover is unchanged
  assert.equal(pick({ cross: 'both' }).id, 'xover');
});
