// Job J (11 November 2026): logs, repeats at one go, one rate per subject and the crossover with the period.
// Writes test/fixtures/jobj-cases.json (the datasets and Tally's results) and jobj-power.json (Tally's power by
// simulation). Then python3 -I test/make_jobj_refs.py writes jobj-refs.json from SciPy, statsmodels and NumPy.
// Run from tally/: node tools/session-tester/test/make-jobj-fixtures.mjs && python3 -I tools/session-tester/test/make_jobj_refs.py
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { load } from './load.mjs';
const { C, D, A, PW } = load(), out = resolve(import.meta.dirname, 'fixtures');
const W = { subjects: 'mice', subject: 'mouse', holder: 'cage', holders: 'cages', measure: 'the measure' };
const two = ['side A', 'side B'], three = ['side A', 'side B', 'side C'];
const R3 = { n: 3, fail: 0.05, tech: 0.2 }, SL = { times: [0, 7, 14, 21], unit: 'days' };
export const JCASES = [
  ['logwelch', { kind: 'number', scale: 'log' }, { kind: 'number', log: true, sides: two, effects: [0, Math.log(1.3)], sizes: [11, 13], typical: 5, sd: 0.3 }],
  ['logwelchanova', { kind: 'number', scale: 'log', amounts: 'amounts' }, { kind: 'number', log: true, sides: three, effects: [0, 0.15, 0.3], sizes: [9, 10, 9], typical: 5, sd: 0.3 }],
  ['log-c38', { kind: 'number', scale: 'log', holders: { shared: true, perSide: 5, per: 3 } }, { kind: 'number', log: true, sides: two, effects: [0, 0.25], holders: [5, 5], per: 3, icc: 0.2, typical: 40, sd: 0.25 }],
  ['log-ancova', { kind: 'number', scale: 'log', when: 'startend' }, { kind: 'number', log: true, start: true, sides: two, effects: [0, 0.2], sizes: [12, 12], typical: 20, sd: 0.2, rho: 0.6 }],
  ['log-additive', { kind: 'number', scale: 'log', sexQ: 'allow' }, { kind: 'number', log: true, sexes: true, sexShare: 0.2, sides: two, effects: [0, 0.2], sizes: [12, 12], typical: 20, sd: 0.2 }],
  ['reps', { kind: 'number', reps: { n: 3, min: 2 } }, { kind: 'number', reps: R3, sides: two, effects: [0, 1.5], sizes: [12, 12], typical: 20, sd: 2 }],
  ['reps-log', { kind: 'number', scale: 'log', reps: { n: 3, min: 3 } }, { kind: 'number', log: true, reps: { n: 3, fail: 0.1, tech: 0.3 }, sides: two, effects: [0, 0.2], sizes: [12, 12], typical: 2, sd: 0.25 }],
  ['reps-c38', { kind: 'number', reps: { n: 2, min: 1 }, holders: { shared: true, perSide: 4, per: 3 } }, { kind: 'number', reps: { n: 2, fail: 0.1, tech: 0.2 }, sides: two, effects: [0, 1.5], holders: [4, 4], per: 3, icc: 0.2, typical: 20, sd: 2 }],
  ['slope', { kind: 'number', when: 'weekly', course: 'speed' }, { kind: 'number', slope: SL, sides: two, effects: [0, 0.1], sizes: [9, 10], typical: 20, sd: 2 }],
  ['slope-log', { kind: 'number', scale: 'log', when: 'daily', course: 'speed' }, { kind: 'number', log: true, slope: SL, sides: two, effects: [0, 0.01], sizes: [9, 9], typical: 20, sd: 0.2 }],
  ['slope-c38-reps', { kind: 'number', when: 'weekly', course: 'speed', reps: { n: 2, min: 1 }, holders: { shared: true, perSide: 4, per: 3 } }, { kind: 'number', reps: { n: 2, fail: 0.1, tech: 0.2 }, slope: { times: [0, 1, 2, 3, 4], unit: 'weeks' }, sides: two, effects: [0, 0.5], holders: [4, 4], per: 3, icc: 0.2, typical: 20, sd: 2 }],
  ['slope-3', { kind: 'number', when: 'weekly', course: 'speed', amounts: 'amounts' }, { kind: 'number', slope: SL, sides: three, effects: [0, 0.05, 0.1], sizes: [8, 8, 8], typical: 20, sd: 2 }],
  ['xover', { kind: 'number', cross: 'both', order: 'tally' }, { kind: 'number', cross: true, sides: two, effects: [0, 1], sizes: [14], typical: 50, sd: 5, rho: 0.6, period: 0.5 }],
  ['xover-odd', { kind: 'number', cross: 'both', order: 'tally' }, { kind: 'number', cross: true, sides: two, effects: [0, 1], sizes: [13], typical: 50, sd: 5, rho: 0.6, period: 0.8 }],
  ['logxover-reps', { kind: 'number', cross: 'both', scale: 'log', reps: { n: 2, min: 1 } }, { kind: 'number', log: true, cross: true, reps: { n: 2, fail: 0.1, tech: 0.2 }, sides: two, effects: [0, 0.15], sizes: [16], typical: 20, sd: 0.2, rho: 0.5, period: 0.3 }],
  ['xoverrank', { kind: 'score', cross: 'both' }, { kind: 'score', cross: true, sides: two, effects: [0, 0.8], sizes: [20], typical: 4, sd: 1.5, lowest: 1, highest: 7, rho: 0.5, period: 0.3 }],
  ['xoverrank-count', { kind: 'count', cross: 'both' }, { kind: 'count', cross: true, sides: two, effects: [0, 4], sizes: [30], typical: 20, sd: 6, rho: 0.5 }],
  ['mainlandgart', { kind: 'yesno', cross: 'both' }, { kind: 'yesno', cross: true, sides: two, effects: [0, 25], sizes: [40], typical: 40, rho: 0.5, period: 0.3 }],
].map(([name, facts, spec], i) => ({ name, facts: { differs: 'yes', amounts: 'one', words: W, ...facts }, spec: { seed: 900 + i, ...spec } }));
if (import.meta.url === `file://${process.argv[1]}`) {
  const cases = JCASES.map(c => { const ch = C.choose(c.facts), d = D.make(c.spec); return { name: c.name, choice: { label: ch.label, id: ch.id, log: ch.log, slope: ch.slope, reps: ch.reps, period: ch.period, summary: ch.summary, start: ch.start, blocks: ch.blocks }, sides: c.spec.sides, dataset: d, tally: A.run(d, c.spec.sides, ch) }; });
  writeFileSync(resolve(out, 'jobj-cases.json'), JSON.stringify({ made_by: 'test/make-jobj-fixtures.mjs', date: '2026-11-11', cases }, null, 1));
  // power: Tally's simulation at fixed sizes, 2,000 studies, for an independent NumPy simulation of the same model
  const PC = [
    ['logwelch', { kind: 'number', scale: 'log' }, { kind: 'number', log: true, sides: two, effects: [0, Math.log(1.25)], sizes: [10, 10], typical: 5, sd: 0.25, digits: 6 }],
    ['reps', { kind: 'number', reps: { n: 3, min: 2 } }, { kind: 'number', reps: R3, sides: two, effects: [0, 1.6], sizes: [10, 10], typical: 20, sd: 2, digits: 6 }],
    ['slope', { kind: 'number', when: 'weekly', course: 'speed' }, { kind: 'number', slope: SL, sides: two, effects: [0, 0.08], sizes: [10, 10], typical: 20, sd: 2, digits: 6 }],
    ['xover', { kind: 'number', cross: 'both', order: 'tally' }, { kind: 'number', cross: true, sides: two, effects: [0, 1.6], sizes: [12], typical: 50, sd: 2, rho: 0.5, period: 0.5, digits: 6 }],
  ];
  const power = PC.map(([name, f, spec]) => {
    const ch = C.choose({ differs: 'yes', amounts: 'one', words: W, ...f }), runs = 2000;
    const a = PW.share({ seed: 4242, ...spec }, spec.sides, ch, null, runs, 77), z = PW.share({ seed: 4242, ...spec, effects: spec.effects.map(() => 0) }, spec.sides, ch, null, runs, 78);
    return { name, spec, runs, power: a.power, null: z.power, failed: a.failed + z.failed };
  });
  writeFileSync(resolve(out, 'jobj-power.json'), JSON.stringify({ made_by: 'test/make-jobj-fixtures.mjs', power }, null, 1));
  console.log('wrote', cases.length, 'cases and', power.length, 'power figures');
}
