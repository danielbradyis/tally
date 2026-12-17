// Cases for job L (12 November 2026): strains, covariates, the named second thing with several levels, two things
// with a start value (gap 7), and unequal numbers of females and males, made by the tester's own generator.
// Run from tally/:  node tools/session-tester/test/make-l-fixtures.mjs   (then make_l_refs.py)
// Each case: the facts for choice.js, the dataset, the side names, the column of the second thing and the flags.
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { load } from './load.mjs';
const { D, PW } = load(), two = ['side A', 'side B'], W = { subjects: 'mice', subject: 'mouse', holder: 'cage', holders: 'cages', line_one: 'strain' };
const out = {};
const base = { differs: 'yes', cross: 'one', amounts: 'one', when: 'end', words: W, kind: 'number' };
const mk = (name, facts, spec, f2 = 'second', flags = {}) => {
  const d = D.make(Object.assign({ kind: 'number', sides: two, typical: 30, sd: 3, digits: 6 }, spec));
  out[name] = { facts: Object.assign({}, base, facts), columns: d.columns, rows: d.rows, sides: spec.sides || two, f2, flags };
};
const strain3 = [{ col: 'strain', share: 0.2, levels: 3 }], age = [{ col: 'age', share: 0.1 }];
mk('strain-allow', { lines: { count: 3, q: 'allow' }, sexQ: 'allow', covariates: [{ col: 'age', label: 'age' }] },
  { seed: 801, effects: [0, 2], sizes: [14, 16], sexes: true, sexShare: 0.2, sexCounts: [10, 20], blocks: strain3, covariates: age });
mk('strain-allow-start', { lines: { count: 4, q: 'allow' },   // job no-guessing (Daniel, 4 Dec 2026, "we don't guess"): was 'ns', which now holds; the answer the old default stood for keeps the case's test and data
 when: 'startend', covariates: [{ col: 'age', label: 'age' }] },
  { seed: 802, effects: [0, 1.5], sizes: [16, 16], start: true, rho: 0.5, blocks: [{ col: 'strain', share: 0.2, levels: 4 }], covariates: age });
mk('strain-holders-age', { lines: { count: 3, q: 'allow' }, sexQ: 'allow', sexApart: true, covariates: [{ col: 'age', label: 'age' }], holders: { shared: true, perSide: 8, per: 3 } },
  { seed: 803, effects: [0, 2], holders: [8, 8], per: 3, icc: 0.2, sexes: true, sexesApart: true, sexShare: 0.2, sexCounts: [18, 30], blocks: strain3, covariates: age });
mk('age-dropped', { covariates: [{ col: 'age', label: 'age' }], holders: { shared: true, perSide: 3, per: 4 } },
  { seed: 804, effects: [0, 2], holders: [3, 3], per: 4, icc: 0.2, covariates: age });
mk('strain-yes', { lines: { count: 3, q: 'yes' } }, { seed: 805, effects: [0, 2], sizes: [15, 15], factor2: ['strain 1', 'strain 2', 'strain 3'], factor2col: 'strain' }, 'strain');
mk('second3-start', { second: 'yes', secondInfo: { name: 'room temperature', levels: 3, crossed: 'yes' }, when: 'startend' },
  { seed: 806, effects: [0, 2], sizes: [18, 18], start: true, rho: 0.6, factor2: ['level 1', 'level 2', 'level 3'] });
mk('second2-start', { second: 'yes', secondInfo: { name: 'time of day', levels: 2, crossed: 'yes' }, when: 'startend' },
  { seed: 807, effects: [0, 1.5], sizes: [13, 15], start: true, rho: 0.5, factor2: ['level 1', 'level 2'] });
mk('sex-start-spread', { sexQ: 'yes', when: 'startend' },
  { seed: 808, effects: [0, 2], sizes: [12, 14], start: true, rho: 0.5, sexes: true, sexCounts: [10, 16], factor2: null, sexSd: PW.sexSdOf(1.73, true, 'female') }, 'sex', { sexSpread: true });
mk('sex-start-pooled', { sexQ: 'yes', when: 'startend' },
  { seed: 809, effects: [0, 2], sizes: [12, 12], start: true, rho: 0.5, sexes: true }, 'sex');
mk('second3-holders', { second: 'yes', secondInfo: { name: 'room temperature', levels: 3, crossed: 'yes' }, holders: { shared: true, perSide: 6, per: 3 } },
  { seed: 810, effects: [0, 2], holders: [6, 6], per: 3, icc: 0.2, factor2: ['level 1', 'level 2', 'level 3'] });
writeFileSync(resolve(import.meta.dirname, 'fixtures', 'l-cases.json'), JSON.stringify(out) + '\n');
console.log('wrote l-cases.json:', Object.keys(out).join(', '));
