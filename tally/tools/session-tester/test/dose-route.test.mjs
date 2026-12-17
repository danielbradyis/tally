// Job dose-route (3 December 2026): the questions' route to the dose-response curve. Step 0 (TALLY-RULES, Checking
// work 12): what the chooser does today with several amounts of what is given, before any change.
// Run from tally/: node --test tools/session-tester/test/dose-route.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { load } from './load.mjs';
import { facts } from './grid.mjs';

const C = load().C;
const base = { kind: 'number', amounts: 'amounts', sexQ: undefined, second: 'no', lineQ: null, when: 'end', course: 'last', unit: 'subject', cross: 'no', several: false, again: 'nd', recognisable: 'nd' };
const pick = (o, extra) => C.choose(Object.assign(facts(Object.assign({}, base, o)), extra || {}));
const hasCaution = ch => (ch.cautions || []).some(c => /compared as separate groups, not in their order/.test(c));

test('existing: several amounts with no amounts given as numbers are compared as groups, each against the side without it', () => {
  const ch = pick({});
  assert.equal(ch.id, 'welchanova'); assert.equal(ch.k, 3); assert.equal(ch.follow, 'control'); assert.ok(hasCaution(ch));
  assert.equal(pick({ kind: 'score' }).id, 'kruskal');
  assert.equal(pick({ kind: 'time' }).id, 'kaplanmeier');
});

test('existing: one amount is two groups, with no caution about amounts', () => {
  const ch = pick({ amounts: 'one' });
  assert.equal(ch.id, 'welch'); assert.ok(!hasCaution(ch));
});

test('existing: the test names hold the curve', () => {
  assert.equal(C.TEST_NAMES.fourpl, 'Four-parameter logistic curve');
});

// ---- the route to the curve (job dose-route). The rule, from best statistical practice:
// an amount given as a number at 5 or more levels is modelled as a number, by a curve over the amounts, not cut into
// unordered groups (Ruberg 1995, J Biopharm Stat 5:1 and 5:15; Bretz, Pinheiro and Branson 2005, Biometrics 61:738;
// Lazic 2008, BMC Physiol 8:16; ICH E4 1994); the four-parameter curve has four numbers to estimate, so fewer than 5
// amounts leave nothing to check it against (Sebaugh 2011, Pharm Stat 10:128; the engine refuses fewer_than_5_doses,
// engine/results/ancova.mjs). With fewer amounts, or amounts not given as numbers, the amounts stay groups, each
// against the side without it, with the caution of B2.
const five = [1, 3, 10, 30, 100];
const curve = (o, levels) => pick(o, { amountLevels: levels === undefined ? five : levels });

test('amountLevels: the amounts typed on "Which amounts?" as numbers, or null', () => {
  const L = t => { const r = C.amountLevels(t); return r && Array.from(r); };   // a plain array of this realm (the files run in a sandbox)
  assert.deepEqual(L('1, 3, 10, 30 and 100 mg/kg'), [1, 3, 10, 30, 100]);
  assert.deepEqual(L('0.1; 1; 10; 100; 1000 nM'), [0.1, 1, 10, 100, 1000]);
  assert.deepEqual(L('0 µM, 5 µM, 10 µM, 20 µM, 40 µM'), [0, 5, 10, 20, 40]);
  assert.deepEqual(L('10\n20\n40'), [10, 20, 40]);
  assert.deepEqual(L('5 10 20 40 80'), [5, 10, 20, 40, 80]);
  assert.deepEqual(L('1e-9, 1e-8, 1e-7 M'), [1e-9, 1e-8, 1e-7]);
  assert.deepEqual(L('100, 10, 10, 1'), [1, 10, 100], 'sorted, each amount once');
  assert.deepEqual(L('0.5 mg kg-1, 1 mg kg-1'), [0.5, 1]);
  for (const t of ['low, medium and high', '1 to 100 mg', '1-100', '10 mg, 20 mg, 5 g', 'about 5, 10', '1,000, 2,000, 5,000', '', '   ', null, undefined, 5, '-1, 1, 2', '1, 2, lots'])
    assert.equal(L(t), null, JSON.stringify(t));
  // a temperature has no true zero, which the curve needs: never an amount
  assert.equal(L('10 °C, 15 °C, 20 °C, 25 °C, 30 °C'), null); assert.equal(L('10, 15, 20, 25, 30 °C'), null);
  // where the screen says "version", bare numbers may be names: they count only with a unit
  const U = t => { const r = C.amountLevels(t, true); return r && Array.from(r); };
  assert.equal(U('1, 2, 3, 4, 5'), null); assert.deepEqual(U('1, 2, 3, 4 and 5 g'), [1, 2, 3, 4, 5]); assert.deepEqual(U('1 g, 2 g, 3 g'), [1, 2, 3]);
});

test('the question engine gives the amounts only where they are amounts: not for a level of a setting, and for a "version" only with a unit', async () => {
  const { readFileSync } = await import('node:fs');
  const src = readFileSync(new URL('../engine.js', import.meta.url), 'utf8');
  assert.ok(src.includes("amountLevels: am0 === 'amounts' && slot('amount_word') !== 'level' ? window.TrialChoice.amountLevels((A('o_amounts') || {}).text, slot('amount_word') !== 'amount') : null"));
});

test('5 or more amounts given as numbers, a number measured once on different ones: the four-parameter curve', () => {
  const ch = curve({});
  assert.equal(ch.id, 'fourpl'); assert.equal(ch.name, C.TEST_NAMES.fourpl);
  assert.equal(ch.unsupported, ''); assert.ok(!ch.describe); assert.equal(ch.follow, null); assert.equal(ch.factors, 'one');
  assert.ok(!hasCaution(ch), 'the amounts are not compared as groups');
  assert.ok(!ch.summary && !ch.start && !(ch.blocks || []).length && !ch.sexWithin && !ch.log && !ch.reps && !ch.period && !ch.mixed && !ch.family && !ch.slope, 'the page can run it (families/fourpl.js plans)');
  assert.match(ch.why, /Sebaugh 2011/); assert.match(ch.why, /Ruberg 1995/);
  assert.ok(ch.assumed.some(t => /5 amounts given as numbers/.test(t)), ch.assumed.join(' | '));
  assert.ok(ch.cautions.some(t => /as a number/.test(t) && /\b0\b/.test(t)), 'says how the amounts go into the datasheet');
  assert.equal(curve({}, [0, 1, 10, 100, 1000]).id, 'fourpl', 'an amount of zero counts, as in the engine (drc LL.4)');
  assert.equal(curve({}, [1, 2, 4, 8, 16, 32, 64]).id, 'fourpl');
});

test('fewer than 5 amounts, or amounts not given as numbers: groups, each against the side without it, as before', () => {
  for (const lv of [null, [], [1, 10], [1, 3, 10, 30], [1, 1, 3, 10, 30], [1, 3, 10, 30, NaN], [-1, 1, 3, 10, 30], 'five']) {
    const ch = curve({}, lv);
    assert.equal(ch.id, 'welchanova', JSON.stringify(lv)); assert.equal(ch.follow, 'control'); assert.ok(hasCaution(ch));
  }
});

test('the curve is for a number only: every other kind of result keeps its comparison of groups', () => {
  for (const kind of ['score', 'count', 'yesno', 'category', 'time']) {
    const ch = curve({ kind }), was = pick({ kind });
    assert.ok(was.id, kind); assert.equal(ch.id, was.id, kind); assert.notEqual(ch.id, 'fourpl'); assert.ok(hasCaution(ch), kind);
  }
});

test('the curve is for the plain design only: anything else keeps what it had', () => {
  const same = (o, extra) => { const now = C.choose(Object.assign(facts(Object.assign({}, base, o)), { amountLevels: five }, extra || {})), was = C.choose(Object.assign(facts(Object.assign({}, base, o)), extra || {}));
    assert.notEqual(now.id, 'fourpl', JSON.stringify([o, extra])); assert.equal(now.id, was.id, JSON.stringify([o, extra])); assert.equal(now.name, was.name); assert.equal(now.unsupported, was.unsupported); };
  same({ amounts: 'others' }); same({ amounts: 'one' });
  same({ cross: 'both' }); same({ cross: 'before' }); same({ cross: 'matched' });
  same({ unit: 'shared' }); same({ unit: 'pool' });
  same({ sexQ: 'yes' }); same({ second: 'yes' }); same({ lineQ: 'yes' });
  same({ when: 'startend' }); same({ when: 'daily', course: 'speed' });
  same({ several: true });
  same({}, { blocks: [{ col: 'delivery', label: 'the delivery' }] });
  same({}, { scale: 'log' });
  same({}, { reps: { n: 3, min: 2 } });
  same({}, { tied: [{ col: 'day', label: 'the measuring day' }] });
});

test('the tester computes no result and no power for the curve itself: the statistics engine does', () => {
  const T = load();
  assert.ok(T.C.ENGINE_ONLY.includes('fourpl')); assert.deepEqual([...T.A.ENGINE_ONLY].sort(), [...T.C.ENGINE_ONLY].sort());
  const a = T.A.run({ cols: ['id', 'side', 'value'], rows: [] }, ['side A', 'side B', 'side C'], Object.assign({}, curve({}), { id: 'fourpl' }));
  assert.equal(a.ok, false); assert.ok(a.engineOnly);
});
