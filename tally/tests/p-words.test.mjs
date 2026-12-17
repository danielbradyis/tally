// Job stats-jobs-3 (3 Dec 2026): the P value in plain words (source/web/p-words.js). Daniel's example sentence, the
// frequency in words for P across the scale, one sentence for every test family Tally runs, none for a test without a P.
// Run from tally/: node --test tests/p-words.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const W = require('../source/web/p-words.js');

const clean = s => s.replace(/\u00a0/g, ' ');
test("Daniel's example shape: Welch's ANOVA, three catalysts, P .0023", () => {
  const s = clean(W.pMeaning('welchanova', { p: 0.0023, shown: '0.0023' }, { groups: ['A', 'B', 'C'], measure: 'yield' }));
  assert.equal(s, 'If A, B and C truly had the same average yield, differences between the averages at least this large would be expected by chance in about 2 in 1,000 experiments (P = 0.0023).');
});
test('the sentence for two groups, and a P below 0.001 says the same bound as the headline', () => {
  assert.equal(clean(W.pMeaning('welch', { p: 0.5, shown: '0.5' }, { groups: ['males', 'females'], measure: 'age at death' })),
    'If males and females truly had the same average age at death, a difference in averages at least this large in either direction would be expected by chance about 50% of the time (P = 0.50).');
  for (const r of [{ p: 2.4e-9, shown: '2.4e-9' }, { p: 0.00042, shown: '0.00042' }]) {
    const s = clean(W.pMeaning('welch', r, { groups: ['Control', 'Treated'], measure: 'weight' }));
    assert.match(s, /in fewer than 1 in 1,000 experiments \(P < 0\.001\)\.$/);
    assert.doesNotMatch(s, /1,000,000|100,000|10,000 |e-9/);
  }
});
test('how often, in words, across the scale', () => {
  const t = (p, want) => assert.equal(W.often(p, (s, o) => s.replace(/\{(\w+)\}/g, (m, k) => o[k])), want, String(p));
  t(0.0023, 'in about 2 in 1,000 experiments');
  t(0.0052, 'in about 5 in 1,000 experiments');
  t(0.04, 'about 4% of the time');
  t(0.11, 'about 11% of the time');
  t(0.5, 'about 50% of the time');
  t(0.00004, 'in fewer than 1 in 1,000 experiments');
  t(0.000999, 'in fewer than 1 in 1,000 experiments');
  t(0.001, 'in about 1 in 1,000 experiments');
  t(0.997, 'in almost every experiment');
  t(0.949, 'about 95% of the time');
});
test('the P as shown, and in brackets as a paper writes it', () => {
  assert.equal(W.pShown({ p: 0.0123, shown: '0.012' }), 'of 0.012');
  assert.match(W.pShown({ p: 1e-16, shown: '1e-15', belowFloor: true }), /^below.0\.001$/);
  assert.equal(clean(W.pEq({ p: 0.0123 })), 'P = 0.012'); assert.equal(clean(W.pEq({ p: 0.5 })), 'P = 0.50');
  assert.equal(clean(W.pEq({ p: 1e-16, belowFloor: true })), 'P < 0.001'); assert.equal(clean(W.pEq({ p: 0.999 })), 'P > 0.99');
});
test('every test family has its own sentence, and a test without a P has none', () => {
  const ids = ['welch', 'student', 'welchanova', 'anova', 'logwelch', 'logwelchanova', 'mannwhitney', 'kruskal', 'pairedt', 'logpairedt', 'rmanova', 'logrmanova', 'wilcoxon', 'friedman',
    'onesample', 'logonesample', 'wilcoxon1', 'fisher', 'chisq', 'mcnemar', 'cochranq', 'binomial', 'chisqgof', 'pearson', 'spearman', 'kaplanmeier', 'kappa', 'wkappa', 'blandaltman'];
  const seen = new Set();
  for (const id of ids) {
    const s = clean(W.pMeaning(id, { p: 0.03, shown: '0.03' }, { groups: ['Control', 'Fertiliser'], measure: 'height', value: 100 }));
    assert.match(s, /^If .+ would be expected by chance about 3% of the time \(P = 0\.030\)\.$/, id);
    assert.doesNotMatch(s, /\{|undefined|NaN|turn up|this large or larger|probability that|due to chance/, id);
    seen.add(s.replace(/Control and Fertiliser|height|100/g, ''));
  }
  assert.ok(seen.size >= 18, 'families share wording they should not: ' + seen.size);
  assert.equal(W.pMeaning('fourpl', { p: 0.03 }, {}), '');
  assert.equal(W.pMeaning('welch', null, {}), '');
});
test('two-way and mixed ANOVA: one sentence for each line, the interaction in its own words', () => {
  const s = clean(W.pMeaning('twoway', { rows: [{ term: 'genotype', p: 0.036, shown: '0.036' }, { term: 'genotype:diet', p: 0.41, shown: '0.41' }] }, { measure: 'weight' }));
  assert.match(s, /^If genotype made no difference to weight on average across diet, a difference at least this large would be expected by chance about 4% of the time \(P = 0\.036\)\./);
  assert.match(s, /If the effect of genotype were the same at every level of diet, an interaction at least this large would be expected by chance about 41% of the time \(P = 0\.41\)\.$/);
  assert.equal(W.pMeaning('twoway', { rows: [{ term: 'a:b:c', p: 0.2, shown: '0.2' }] }, {}), '', 'a three-way term gets no sentence (science review)');
});

/* polish of job dead-paths-3b: the engine's term names are judged before the user's names are put in, so a user's factor called "x" or "block1"
   keeps its sentence, while the engine's start value (x) and things allowed for (block1) still get none */
test('a user factor called x or block1 keeps its sentence; the engine\'s start value and blocks get none', () => {
  const test0 = { rows: [{ term: 'factor', p: 0.01, shown: '.010' }, { term: 'by', p: 0.2, shown: '.20' }, { term: 'factor:by', p: 0.5, shown: '.50' }, { term: 'x', p: 1e-6, shown: '1.0e-6' }, { term: 'block1', p: 0.03, shown: '.030' }] };
  const s = W.pMeaning('twoway', W.named(test0, ['x', 'block1']), { measure: 'mass', factors: ['x', 'block1'] });
  assert.match(s, /If x made no difference to mass on average across block1/); assert.match(s, /If block1 made no difference to mass on average across x/); assert.match(s, /If the effect of x were the same at every level of block1/);
  assert.equal((s.match(/would be expected by chance/g) || []).length, 3, 'three sentences: the two factors and their interaction, none for the start value or the block');
  const t2 = W.pMeaning('twoway', W.named(test0, ['diet', 'sex']), { measure: 'mass', factors: ['diet', 'sex'] });
  assert.doesNotMatch(t2, /If (x|block1) truly made/);
});

/* below 0.001 the sentence closes with the bound in brackets, never e-notation */
test('a P below 0.001 reads "(P < 0.001)", never in e-notation', () => {
  const s = clean(W.pMeaning('welchanova', { p: 2.8e-8, shown: '2.8e-8' }, { groups: ['A', 'B', 'C'], measure: 'yield' }));
  assert.match(s, /^If A, B and C truly had the same average yield/); assert.match(s, /\(P < 0\.001\)\.$/); assert.doesNotMatch(s, /e-8/);
});
