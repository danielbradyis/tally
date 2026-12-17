// Engine answers of poissondispersion on data-poissondispersion.json, written before the reference values were computed
// (job stats-g13-s1, 10 Dec 2026). Usage: node engine/results/test/make_answers_poissondispersion.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { load } from '../basic.mjs';
const B = await load(), D = JSON.parse(readFileSync(new URL('./data-poissondispersion.json', import.meta.url), 'utf8'));
const cases = D.cases.map(c => { const r = B.poissondispersion({ events: c.events, time: c.time }); return { id: c.id, chi2: r.test.value, df: r.test.df, p: r.test.p, rate: r.rate }; });
writeFileSync(new URL('./engine-answers-poissondispersion.json', import.meta.url), JSON.stringify({ about: 'engine answers before the reference values', cases }, null, 1) + '\n');
