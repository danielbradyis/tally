// Statistics wording check (tally/docs/2026-11-12 Methods and lesson text check.md): the corrected sentences
// are present and the wrong ones are gone. Plain string checks on the source files, so no browser is needed.
// Run from tally/:  node --test tests/text.test.mjs   (part of npm test)
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const web = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'source', 'web');
const read = f => fs.readFileSync(path.join(web, f), 'utf8');
const L = JSON.parse(read('lessons.json')), Q = JSON.parse(read('questions.json'));
const wiz = read('wizard.js') + read('test-chooser.js'), learn = read('learn.js'), stats = read('stats.js');

test('every assumption a test lists has its text', () => {
  for (const [id, t] of Object.entries(L.tests)) for (const a of t.assumptions || []) assert.ok(L.assumptions[a], `${id}: ${a}`);
});

test('corrected sentences are present', () => {
  const A = L.assumptions, T = L.tests;
  assert.match(A['symmetric-differences'].formal, /symmetric about its median θ/);
  assert.match(A['symmetric-differences'].check, /cannot judge this for you/);
  assert.match(A['normal-pairs'].check, /^Shapiro-Wilk for each measurement/);
  assert.match(A['paired-units'].check, /by row in a wide table/);
  assert.deepEqual(T.fourpl.assumptions.includes('paired-units'), false);
  assert.ok(T.fourpl.assumptions.includes('independent-points'));
  assert.match(A.sphericity.title, /equally variable/);
  assert.match(T.mannwhitney.formal, /99,999 random relabellings/);
  assert.match(T.wkappa.plain, /score values used/);
  assert.match(T.fourpl.formal, /offers, and recommends, profile-likelihood/);
  assert.match(T.kaplanmeier.formal, /falls below 0\.5/);
  assert.match(T.twoway.formal, /car::Anova\(type = 3\)/);
  assert.match(T.kappa.plain, /below 0 means worse than chance/);
  for (const id of ['kruskal', 'friedman', 'cochranq']) assert.match(T[id].methods, /\(chi-square approximation\)/, id);
  assert.match(wiz, /counting ties as half/);
  assert.match(wiz, /P\(larger\), ties as half/);
  assert.match(wiz, /log-rank test \(chi-square approximation\)/);
  assert.match(wiz, /not of zero/);
  assert.match(T.wilcoxon1.answers, /mostly above or mostly below/);
  assert.match(learn, /a tie counts as half/);
  assert.match(stats, /offers, and\s+recommends, profile-likelihood/);
  assert.match(Q.effects.hazard_ratio.meaning, /among those still at risk/);
});

test('wrong sentences are gone', () => {
  const all = read('lessons.json') + wiz + learn + stats + read('questions.json');
  for (const bad of ['never by row order', 'ups and downs should be roughly mirror images', 'Under the null hypothesis the within-pair',
    'dot plot of the differences, shown', 'Q-Q plots of both measurements', 'equally correlated', 'reports profile-likelihood intervals by default',
    'defaults to\n     profile-likelihood', 'tend to go one way', 'tend to lie above or below', 'equally correlated', 'full width of a 0 to 5 scale', 'times faster the event'])
    assert.ok(!all.includes(bad), bad);
  for (const [id, t] of Object.entries(Q.tests)) assert.ok(!/normality|\bnormal\b/.test(t.why || ''), `questions.json ${id}`);
});

// prototype/words/<screen>.json: no key appears twice in a file or across files and seal/words.json (JSON.parse keeps
// only the last, so a merge can silently change words); loadWords is what the build uses and throws on either.
test('prototype words files have no duplicate keys', async () => {
  const { loadWords, screenFiles, rawKeys } = await import('../prototype/i18n/words.mjs');
  let n = 0;
  for (const f of screenFiles()) {
    const src = fs.readFileSync(path.join(web, '..', '..', 'prototype', 'words', f), 'utf8'), keys = rawKeys(src);
    assert.equal(keys.length, Object.keys(JSON.parse(src)).length, `${f}: a key is typed twice`); n += keys.length;
  }
  assert.equal(Object.keys(loadWords().tally).length, n, 'every key counted once');
});
