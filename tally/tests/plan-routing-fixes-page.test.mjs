// Plan-novice L3f (10 Dec 2026): sizing fixes found by the novice walks (QUESTIONS.md, 2026-12-10 plan-novice, L3f). Each design's walk answers only
// "Not sure"; the recorded sizing must be the number of engine/results/test/walk-refs.json, in the unit the reference names.
// Run from tally/ after node build.mjs: node --test tests/plan-routing-fixes-page.test.mjs   MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium, openPlan, walkQuestions } from './plan-novice-walk-lib.mjs';
import { finishPlan, readEnd } from './plan-novice-walk-end.mjs';
import { BASE, FAMILIES, REFS, emptySheet } from './plan-novice-walks.mjs';

async function walked(design) {
  const fam = FAMILIES.find(f => f.design === design), b = await chromium.launch();
  try {
    const p = await openPlan(b);
    if (fam.emptySheet) await emptySheet(p);
    await walkQuestions(p, { ...BASE, ...fam.steer });
    await finishPlan(p);
    const end = await readEnd(p);
    assert.deepEqual(p.errors, [], 'page errors');
    return end.answers.sizing;
  } finally { await b.close(); }
}
const T = { skip: !chromium && 'playwright not installed', timeout: 240000 };
const same = (z, ref, what) => { assert.ok(z, what + ': a sizing'); assert.ok(Math.abs(z.perGroup - ref.perGroup) <= (ref.tol || 0), `${what}: n ${z.perGroup}, reference ${ref.perGroup}`); assert.equal(z.unit, ref.unit); };

test('crossover: the number is the subjects in all, as the reference (not the subjects per sequence)', T, async () => {
  const z = await walked('crossover'), ref = REFS.walks.crossover;
  same(z, ref, 'crossover');
  assert.ok(Math.abs(z.perGroupFinal - ref.perGroupFinal) <= 1, `with losses ${z.perGroupFinal}, reference ${ref.perGroupFinal}`);
});

test('many against one control: the walk names a control and two treatments (3 groups); the reference sizes that design with Dunnett', T, async () => {
  const z = await walked('many_vs_control'), ref = REFS.walks.many_vs_control;
  assert.match(ref.note, /2 treatments/);
  same(z, ref, 'many_vs_control');
});

test('correlation: the exact power of r (not the Fisher z approximation) gives the same n as the page', T, async () => {
  const z = await walked('correlation'), ref = REFS.walks.correlation;
  assert.match(ref.note, /exact/);
  same(z, ref, 'correlation');
});

test('log ratio: "Not sure" on the ratio sizes the standardised difference of the engine and records no spread that was not used', T, async () => {
  const z = await walked('log_ratio'), ref = REFS.walks.log_ratio;
  assert.match(ref.note, /ratio .*Not sure/i);
  same(z, ref, 'log_ratio');
  assert.ok(!(z.conventions && z.conventions.cv), 'the spread is not recorded as a planning value when the ratio is left to the engine');
  assert.ok(!z.assumes.some(x => x.id === 'cv'), 'nor shown among the assumptions');
});

test('three levels: the reference is the Teerenstra three-level design effect with the page\'s own planning values', T, async () => {
  const z = await walked('three_level'), ref = REFS.walks.three_level;
  assert.match(ref.note, /Teerenstra/);
  same(z, ref, 'three_level');
});

test('repeated measures: the walk names two groups and the "Not sure" 3 times; the reference sizes that design', T, async () => {
  const z = await walked('repeated'), ref = REFS.walks.repeated;
  assert.match(ref.note, /2 groups, 3 occasions/);
  same(z, ref, 'repeated');
});
