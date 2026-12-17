// Writes test/fixtures/conduct-cases.json: made-up datasets with losses and a planned look, and Tally's results on
// them (conduct.js, build job F). Then python3 -I test/make_conduct_refs.py writes test/fixtures/conduct-refs.json.
// Run from tally/: node tools/session-tester/test/make-conduct-fixtures.mjs && python3 -I tools/session-tester/test/make_conduct_refs.py
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { load } from './load.mjs';
const { C, D, CD } = load(), out = resolve(import.meta.dirname, 'fixtures');
const W = { subjects: 'mice', subject: 'mouse', holder: 'cage', holders: 'cages' }, two = ['side A', 'side B'];
const base = { differs: 'yes', cross: 'one', amounts: 'one', when: 'end', words: W };
// [name, facts for choice.js, spec for dummy.js, lost per side, a look (true), the smallest difference]
export const CONDUCT_CASES = [
  ['welch-lost', { kind: 'number' }, { kind: 'number', sides: two, effects: [0, 1.5], sizes: [12, 12], typical: 20, sd: 2 }, [1, 2], false, 2],
  ['welch-look', { kind: 'number' }, { kind: 'number', sides: two, effects: [0, 2], sizes: [10, 10], typical: 20, sd: 2 }, null, true, 2],
  ['welch-look-lost', { kind: 'number' }, { kind: 'number', sides: two, effects: [0, 1.2], sizes: [13, 11], typical: 20, sd: 2 }, [1, 1], true, 1],
  ['fisher-lost', { kind: 'yesno' }, { kind: 'yesno', sides: two, effects: [0, 30], sizes: [20, 22], typical: 30 }, [2, 1], false, 0],
  ['mannwhitney-lost', { kind: 'score' }, { kind: 'score', sides: two, effects: [0, 1], sizes: [15, 14], typical: 3, sd: 1, lowest: 1, highest: 5 }, [1, 1], false, 0],
  ['logrank-lost', { kind: 'time' }, { kind: 'time', sides: two, effects: [0, 6], sizes: [20, 20], typical: 10, followUp: 20 }, [3, 3], false, 0],
  ['xoverrank-lost', { kind: 'score', cross: 'both' }, { kind: 'score', cross: true, sides: two, effects: [0, 0.6], sizes: [20], typical: 4, sd: 1.5, lowest: 1, highest: 7, rho: 0.5 }, [2], false, 0],
  ['xover-look-lost', { kind: 'number', cross: 'both' }, { kind: 'number', cross: true, sides: two, effects: [0, 1], sizes: [16], typical: 50, sd: 5, rho: 0.6 }, [1], true, 2],
  ['holders-lost', { kind: 'number', holders: { shared: true, perSide: 5, per: 4 } }, { kind: 'number', sides: two, effects: [0, 1], holders: [5, 5], per: 4, typical: 10, sd: 2, icc: 0.2 }, [2, 1], true, 1.5],
  ['ancova-lost', { kind: 'number', when: 'startend' }, { kind: 'number', start: true, sides: two, effects: [0, 2], sizes: [12, 12], typical: 25, sd: 2, rho: 0.6 }, [1, 1], false, 1],
].map(([name, facts, spec, lost, look, smallest], i) => ({ name, facts: { ...base, ...facts }, spec: { seed: 3000 + i, ...spec }, lost, look, smallest }));
export function runCase(c) {
  const ch = C.choose(c.facts), sp = { ...c.spec };
  const units = sp.cross ? [sp.sizes[0]] : sp.holders ? sp.holders.slice() : sp.sizes.slice();
  const rule = c.look ? CD.lookRule({ look: 'stop' }, ch, units) : null;
  sp.conduct = { lost: c.lost, look: rule && rule.kind === 'sequential' ? rule : null };
  const d = CD.prepare(D.make(sp), sp), r = CD.analyse({ d, sides: sp.sides, ch, f2: 'second', rule, linked: true, smallest: c.smallest, sd: sp.sd, spec: sp });
  return { ch, d, r, rule };
}
if (process.argv[1] && process.argv[1].endsWith('make-conduct-fixtures.mjs')) {
  const cases = CONDUCT_CASES.map(c => { const { ch, d, r, rule } = runCase(c); return { name: c.name, test: ch.id, summary: ch.summary, sides: c.spec.sides, dataset: d, rule, smallest: c.smallest, tally: { primary: r.primary.lines, lines: r.lines } }; });
  writeFileSync(resolve(out, 'conduct-cases.json'), JSON.stringify({ made_by: 'test/make-conduct-fixtures.mjs', date: '2026-11-12', cases }, null, 1));
  console.log('wrote', cases.length, 'cases');
}
