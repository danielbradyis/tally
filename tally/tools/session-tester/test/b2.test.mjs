// Tester B2 (19 November 2026; chooser audit A, item 2): three or more amounts of what is given are compared as
// unordered groups (the engine has no trend test for a few ordered amounts). That is never silent: every such route
// carries the caution doses_compared_as_groups (time and category routes included); other things given, combinations
// with a second thing, and refused routes do not (QUESTIONS.md, "B2"; review round 1 FAIL, rows 1 to 3 and 7).
// Run from tally/: node --test tools/session-tester/test/b2.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { load } from './load.mjs';
import { G, PAIRED_FIXED, facts, skip } from './grid.mjs';

const C = load().C;
const base = { kind: 'number', amounts: 'one', sexQ: undefined, second: 'no', lineQ: null, when: 'end', course: 'last', unit: 'subject', several: false, again: 'nd', recognisable: 'nd' };
const pick = o => C.choose(facts(Object.assign({}, base, o)));
const hasCaution = ch => (ch.cautions || []).some(c => /compared as separate groups, not in their order/.test(c) && /does not mean the amount has no effect/.test(c));

test('three amounts: each against the side without it, with the doses_compared_as_groups caution', () => {
  for (const kind of ['number', 'score', 'count', 'yesno']) {
    const ch = pick({ amounts: 'amounts', kind });
    assert.ok(ch.id, kind + ' has a test');
    assert.equal(ch.k, 3, kind);
    assert.ok(hasCaution(ch), kind + ' ' + ch.id);
  }
  assert.equal(pick({ amounts: 'amounts' }).follow, 'control');
});

test('other things given, or one amount: no dose caution', () => {
  assert.ok(!hasCaution(pick({ amounts: 'others' })));
  assert.ok(!hasCaution(pick({ amounts: 'one' })));
});

test('whole grid (and before and after, matched): the caution iff 3 or more amounts reach a test', () => {
  const keys = Object.keys(G); let hit = 0, n = 0;
  for (const cv of [...G.cross, ...PAIRED_FIXED]) (function walk(i, a) {
    if (i < keys.length) { for (const v of (keys[i] === 'cross' ? [cv] : G[keys[i]])) walk(i + 1, Object.assign({}, a, { [keys[i]]: v })); return; }
    if (skip(a)) return;
    const ch = C.choose(facts(a)), want = a.amounts === 'amounts' && !!ch.id && !ch.unsupported && ch.k > 2;
    assert.equal(hasCaution(ch), want, JSON.stringify(a) + ' ' + (ch.id || 'refused'));
    n++; if (want) hit++;
  })(0, {});
  assert.ok(hit > 1000 && n > hit, hit + ' of ' + n);
});

test('only some combinations with a second thing (3 groups that are not amounts): no dose caution', () => {
  const fx = facts(Object.assign({}, base, { amounts: 'amounts', second: 'yes' }));
  fx.secondInfo = Object.assign({}, fx.secondInfo, { crossed: 'no' });
  const ch = C.choose(fx);
  assert.equal(ch.k, 3);
  assert.ok(!hasCaution(ch), ch.id);
});

test('refused because a thing is tied to one side: no dose caution (review round 2)', () => {
  const fx = facts(Object.assign({}, base, { amounts: 'amounts' }));
  fx.tied = [{ label: 'the batch', col: 'batch' }];
  const ch = C.choose(fx);
  assert.equal(ch.id, null);
  assert.ok(ch.unsupported);
  assert.ok(!hasCaution(ch));
});
