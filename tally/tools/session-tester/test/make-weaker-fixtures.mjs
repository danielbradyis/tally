// Cases for the labelled weaker comparison, from the tester's own generator. Run from tally/:
//   node tools/session-tester/test/make-weaker-fixtures.mjs
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { load } from './load.mjs';
const { D, A } = load(), sides = ['side A', 'side B'], out = {};
const mk = (name, spec, ch) => { const d = D.make(Object.assign({ kind: 'number', start: true, sides, typical: 50, sd: 8, rho: 0.6, digits: 6 }, spec)); const U = A.units(d, sides, ch, null); out[name] = { g0: U[0].map(o => ({ x: o.x, y: o.y })), g1: U[1].map(o => ({ x: o.x, y: o.y })) }; };
mk('people', { seed: 501, effects: [0, 4], sizes: [18, 22] }, { start: true });
mk('small', { seed: 502, effects: [0, -3], sizes: [3, 4] }, { start: true });
mk('holders', { seed: 503, effects: [0, 5], holders: [5, 6], per: 4, icc: 0.1 }, { start: true, summary: 'mean' });
writeFileSync(resolve(import.meta.dirname, 'fixtures', 'weaker-cases.json'), JSON.stringify(out, null, 1) + '\n');
console.log('wrote weaker-cases.json');
