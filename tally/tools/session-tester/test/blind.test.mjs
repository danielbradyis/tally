// Prompt 1 is blind: checked on every example pair in examples/, on every fixed case with its power, and on every pair
// a walk wrote to FILESDIR (walk.mjs with FILES=dir). Run from tally/: node --test tools/session-tester/test/blind.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { load, CASES, FAMILY } from './load.mjs';
import { leaks, figures } from './blind.mjs';
const { C, D, A, P, N, PW } = load();
function pairs(dir) {
  return readdirSync(dir).filter(f => /^tally-.*-prompt2\.txt$/.test(f)).map(f => [f.replace('-prompt2', ''), f]).filter(([o]) => existsSync(resolve(dir, o)))
    .map(([o, t]) => [o, readFileSync(resolve(dir, o), 'utf8'), readFileSync(resolve(dir, t), 'utf8')]);
}
test('every example pair: prompt 1 holds nothing of prompt 2', () => {
  const ex = pairs(resolve(import.meta.dirname, '..', 'examples'));
  assert.ok(ex.length >= 15, 'too few example pairs');
  for (const [name, one, two] of ex) assert.deepEqual(leaks(one, two), [], `${name}: prompt 1 is not blind`);
});
test('every fixed case, with its power: prompt 1 holds nothing of prompt 2', () => {
  for (const c of CASES) {
    const ch = C.choose(c.facts), d = D.make(c.spec), n = { ...N.resolve(c.spec.kind, {}, () => undefined), illustrative: false };
    const x = { code: 'P07', date: '2026-11-12', packName: 'Mice', plan: ['You will buy 24 mice.'], measure: { label: 'Body weight', unit: 'g', kind: c.spec.kind }, sides: c.spec.sides, choice: ch, numbers: n, dataset: d, datasetNotes: [], table: D.table(d), analysis: A.run(d, c.spec.sides, ch, c.f2), recording: 'participant,screen\r\nP07,q_main\r\n' };
    x.sim = { spec: c.spec, f2: c.f2, icc: [0.05, 0.5], rho: [0.2, 0.9], unit: 'g' };
    x.power = PW.run(PW.plan({ spec: c.spec, sides: x.sides, choice: ch, f2: c.f2, illustrative: false, analysisOk: x.analysis.ok, icc: x.sim.icc, rho: x.sim.rho, sims: 40 }));
    const two = P.prompt2(x);
    assert.ok(figures(two).length > 0 || !x.analysis.ok, `${c.name}: no figures found in prompt 2`);
    assert.deepEqual(leaks(P.prompt1(x), two), [], `${c.name}: prompt 1 is not blind`);
  }
});
test('the check catches a leak', () => {
  const two = 'Row: C38 then row 4\n1. p: 0.0123456\nP1. Power: 81.2%\n';
  assert.deepEqual(leaks('Study\n- 81.2% of mice\n==== IGNORE\n81.2%', two), ['figure 81.2%']);
  assert.ok(leaks('Use row 4 here, p 0.0123456\n==== IGNORE', two).length >= 2);
  assert.ok(leaks('C38: one value per cage, then a Welch t test\n', two).length >= 3);
});
test('pairs a walk wrote (FILESDIR) are blind', { skip: !process.env.FILESDIR }, () => {
  for (const [name, one, two] of pairs(process.env.FILESDIR)) assert.deepEqual(leaks(one, two), [], `${name}: prompt 1 is not blind`);
});
