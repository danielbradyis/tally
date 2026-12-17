// Job plan-novice, lane l4l (10 Dec 2026): two measures on the same subjects (nothing given on purpose) and one more thing written down
// as a number for each subject that could move both (n_allow): the correlation allowing for it (Pearson's partial correlation), which
// the Plan sizes as partial_cor with one covariate (plan-routing.js: pearson with blocks). Nothing named, or "Not sure": the plain
// correlation, as before. QUESTIONS.md, "2026-12-10 plan-novice l4l: one thing to allow for between two measures".
// Run from tally/: node --test tools/session-tester/test/partial-route.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { load } from './load.mjs';

const { C } = load();
const W = { subjects: 'mice', subject: 'mouse', holder: 'cage', holders: 'cages' };
const obs = o => Object.assign({ route: 'relate', kind: 'number', kind2: 'number', set: 'both', labelA: 'height', labelB: 'mass', holders: { grouped: false } }, o);
const pick = o => C.choose({ differs: 'no', words: W, obs: obs(o), kind: 'number' });

test('two numbers and one thing to allow for: the partial correlation, with that thing as a covariate', () => {
  const ch = pick({ allow: 'Temperature' });
  assert.equal(ch.id, 'pearson');
  assert.equal((ch.blocks || []).length, 1);
  assert.deepEqual({ ...ch.blocks[0] }, { col: 'other', label: 'Temperature', covariate: true });
  assert.match(ch.name, /partial correlation/i); assert.match(ch.name, /Temperature/);
});

test('nothing to allow for, or not sure: the plain correlation, as before', () => {
  for (const allow of [undefined, '', '   ']) { const ch = pick({ allow }); assert.equal(ch.id, 'pearson'); assert.equal((ch.blocks || []).length, 0, String(allow)); }
});

test('a score, ranks: the rank correlation, and the thing named is said not to be allowed for', () => {
  const ch = pick({ kind2: 'score', allow: 'Temperature' });
  assert.equal(ch.id, 'spearman'); assert.equal((ch.blocks || []).length, 0);
  assert.ok((ch.cautions || []).some(t => /Temperature/.test(t) && /not allowed for/.test(t)), (ch.cautions || []).join(' | '));
});

test('the typed name is cleaned and kept short (it is shown on the page and in the plan)', () => {
  const ch = pick({ allow: '  Soil\n  temperature  ' + 'x'.repeat(200) });
  assert.ok(ch.blocks[0].label.length <= 60); assert.ok(!/\s{2}|\n/.test(ch.blocks[0].label));
});
