// Job Y (12 November 2026): is Tally's simulated power biased high? Job G2's outside checkers found the published P1
// of education, education-places, sports-mixed and mice-m 1.2 to 2.5 Monte Carlo SEs above their own. Four
// independent subagents agreed it was seed-set luck, not bias: every example file shares one dataset seed (T01), so
// one base seed and the same 1,000 made-up studies; that block runs high, and Tally's own code on other seeds gives
// the outside figures (checks/log.md, "Job Y"). This larger-run check keeps it that way: 10,000 studies per figure,
// on a base seed that is not the examples' one, against an independent 400,000-run NumPy simulation written from the
// prompt text only (test/make_lean_refs.py, fixtures/power-lean-refs.json). Three combined SEs here are about 1.5
// points, so a bias of the size seen would fail: 2.4 to 4.1 points almost always, mice-m's 1.5 points about 83% of the
// time. The four rows share one base, so their deviations move together (science review, job Y).
// Run from tally/: node --test tools/session-tester/test/power-lean.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { load } from './load.mjs';
const { C, PW } = load();
const REF = JSON.parse(readFileSync(resolve(import.meta.dirname, 'fixtures', 'power-lean-refs.json'), 'utf8'));
const N = 10000, BASE = PW.baseSeed(20261112), two = ['side A', 'side B'];
const facts = { differs: 'yes', cross: 'one', amounts: 'one', when: 'end', words: { subjects: 'x', subject: 'x', holder: 'holder', holders: 'holders' }, kind: 'number' };
const pc = x => (100 * x).toFixed(1);
function build(c) {
  if (c.pack === 'mice-m') return [C.choose({ ...facts, when: 'startend', holders: { shared: true, perSide: c.H, per: c.per } }), { kind: 'number', sides: two, effects: [0, 2], holders: [c.H, c.H], per: c.per, start: true, icc: c.icc, rho: 0.5, sd: 2.45403, typical: 25, seed: 1, digits: 2 }, 'ancova'];
  return [C.choose({ ...facts, sexQ: 'allow', holders: { shared: true, perSide: c.H, per: c.per } }), { kind: 'number', sides: two, effects: [0, 6], holders: [c.H, c.H], per: c.per, sexes: true, sexShare: 0.2, icc: c.icc, sd: 5, typical: 25, seed: 1, digits: 2 }, 'welch'];
}
for (const c of REF.cases) {
  test(`power with 10,000 studies, ${c.pack}: no lean against an independent 400,000-run simulation`, () => {
    const [ch, spec, id] = build(c);
    assert.equal(ch.id, id); assert.equal(ch.summary, 'mean');
    const se = (a, b) => Math.sqrt(a * (1 - a) / N + b * (1 - b) / REF.runs);
    const r = PW.share(spec, two, ch, null, N, BASE), z = PW.share({ ...spec, effects: [0, 0] }, two, ch, null, N, BASE);
    assert.equal(r.failed, 0); assert.equal(z.failed, 0);
    assert.ok(Math.abs(r.power - c.power) <= 3 * se(r.power, c.power), `power: Tally ${pc(r.power)}%, NumPy ${pc(c.power)}%`);
    assert.ok(Math.abs(z.power - c.null) <= 3 * se(z.power, c.null), `no effect: Tally ${pc(z.power)}%, NumPy ${pc(c.null)}%`);
    console.log(`  ${c.pack}: Tally ${pc(r.power)}% (SE ${pc(r.se)}), NumPy ${pc(c.power)}%; no effect ${pc(z.power)}% v ${pc(c.null)}%; published (1,000 studies, the examples' seed) ${pc(c.published)}%`);
  });
}
