// Cases for job 2c (one sex more variable), from the tester's own generator. Run from tally/:
//   node tools/session-tester/test/make-sexsd-fixtures.mjs
// Each case: the four cells (side by sex) of a made-up dataset, for make_sexsd_refs.py.
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { load } from './load.mjs';
const { D, PW } = load(), sides = ['side A', 'side B'], out = {};
const mk = (name, spec) => {
  const d = D.make(Object.assign({ kind: 'number', sides, sexes: true, typical: 30, sd: 3, digits: 6 }, spec));
  const si = d.columns.indexOf('side'), xi = d.columns.indexOf('sex'), vi = d.columns.indexOf('value');
  out[name] = { cells: sides.map(s => ['female', 'male'].map(x => d.rows.filter(r => r[si] === s && r[xi] === x).map(r => r[vi]))) };
};
mk('held-8', { seed: 701, effects: [0, 2], sizes: [8, 8], sexShare: 0.2, sexSd: PW.sexSdOf(1.73, true, 'female') });
mk('raised-odd', { seed: 702, effects: [0, 1.5], sizes: [5, 7], sexSd: PW.sexSdOf(1.73, false, 'male') });
mk('held-15', { seed: 703, effects: [0, -1], sizes: [15, 14], sexShare: 0.2, sexSd: PW.sexSdOf(1.44, true, 'male') });
// Job X (12 November 2026): two results analysed as a family, each with a spread for each sex; the cells of each
// result become a case of their own, and the dataset is kept for runSeveral (sexsd.test.mjs)
const outcomes = ['body weight', 'fat mass'].map((col, i) => ({ col, role: 'main', kind: 'number', typical: 30, sd: 3, effects: [0, i ? 1.5 : 2] }));
const sev = D.makeSeveral({ kind: 'number', sides, effects: [0, 2], sizes: [9, 9], sexes: true, typical: 30, sd: 3, digits: 6, seed: 704, rOut: 0.5, outcomes, sexSd: PW.sexSdOf(1.73, true, 'female') });
outcomes.forEach((o, j) => {
  const d = D.view(sev, j), si = d.columns.indexOf('side'), xi = d.columns.indexOf('sex'), vi = d.columns.indexOf('value');
  out['several-r' + (j + 1)] = { cells: sides.map(s => ['female', 'male'].map(x => d.rows.filter(r => r[si] === s && r[xi] === x).map(r => r[vi]))) };
});
writeFileSync(resolve(import.meta.dirname, 'fixtures', 'sexsd-several.json'), JSON.stringify({ made_by: 'test/make-sexsd-fixtures.mjs', dataset: sev }, null, 1) + '\n');
writeFileSync(resolve(import.meta.dirname, 'fixtures', 'sexsd-cases.json'), JSON.stringify(out, null, 1) + '\n');
console.log('wrote sexsd-cases.json');
