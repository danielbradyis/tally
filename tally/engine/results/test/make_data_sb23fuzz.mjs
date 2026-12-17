// Data for the synthetic control fuzz test (statistics batch 23, fix round 3, 9 Dec 2026): writes sc-fuzz-sb23.json.
// MIT, Copyright (c) 2026 Daniel Brady. Run: node make_data_sb23fuzz.mjs
// Set 0: case23 of the round 2 science review (sc-case23-sb23.json, base units). Sets 1 to 30: seeded random panels
// (6 to 10 units, 20 periods, 15 before treatment; outcomes from two unit factors and noise; 1 to 3 covariates from the
// same factors and noise; outcome predictors 'mean', a list of pre-period columns or 'none').
import { readFileSync, writeFileSync } from 'node:fs';

const case23 = JSON.parse(readFileSync(new URL('./sc-case23-sb23.json', import.meta.url), 'utf8')).base;
const sets = [case23];
for (let it = 1; it <= 30; it++) {
  let s = 7919 * it + 13;
  const rnd = () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; };
  const N = 6 + it % 5, Kc = 1 + it % 3;
  const f = Array.from({ length: N }, () => [rnd() - 0.5, rnd() - 0.5, rnd() - 0.5]);
  const outcomes = f.map(h => Array.from({ length: 20 }, (_, t) => 10 + h[0] * t * 0.3 + h[1] * Math.sin(t) + h[2] * Math.cos(0.7 * t) + 0.3 * rnd()));
  const covariates = Object.fromEntries(Array.from({ length: Kc }, (_, k) => ['c' + k, f.map(h => h[k % 3] * (k + 1) + 0.2 * rnd())]));
  const set = { outcomes, treated: 'unit ' + (1 + it % N), prePeriods: 15, covariates };
  if (it % 4 === 1) set.outcomePredictors = [0, 7, 14];
  else if (it % 7 === 3 && Kc > 1) set.outcomePredictors = 'none';
  sets.push(set);
}
writeFileSync(new URL('./sc-fuzz-sb23.json', import.meta.url), JSON.stringify({ madeBy: 'make_data_sb23fuzz.mjs', sets }));
