// Engine answers for the synthetic control fuzz test (statistics batch 23, fix round 3, 9 Dec 2026), saved and committed
// before refs-sb23fuzz.json was made: every data set of sc-fuzz-sb23.json in four unit systems (covariates x1; x1e5;
// x1e-6 + 5; x1.8 + 32), each fit's pre-RMSPE and ratio, rank and P; and the main fit alone (placebo false).
// MIT, Copyright (c) 2026 Daniel Brady. Run: node make_answers_sb23fuzz.mjs   (writes engine-answers-sb23fuzz.json)
import { readFileSync, writeFileSync } from 'node:fs';
import { syntheticControl } from '../synthcontrol.mjs';

export const UNITS = [[1, 0], [1e5, 0], [1e-6, 5], [1.8, 32]];
export const inUnits = (d, a, b) => ({ ...d, covariates: Object.fromEntries(Object.entries(d.covariates).map(([k, c]) => [k, c.map(v => a * v + b)])) });
export const run = (d, a, b, placebo = true) => { const { outcomePredictors, ...x } = d;
  return syntheticControl(inUnits(x, a, b), { placebo, ...(outcomePredictors ? { outcomePredictors } : {}) }); };

if (import.meta.url === `file://${process.argv[1]}`) {
  const sets = JSON.parse(readFileSync(new URL('./sc-fuzz-sb23.json', import.meta.url), 'utf8')).sets, out = {};
  sets.forEach((d, i) => {
    out[i] = UNITS.map(([a, b]) => { const r = run(d, a, b), m = run(d, a, b, false);
      return { units: [a, b], fits: r.placebo.ratios.map(p => ({ unit: p.unit, preRmspe: p.preRmspe, ratio: p.ratio })), rank: r.placebo.rank, p: r.placebo.p,
        mainAlone: { preRmspe: m.preRmspe, ratio: m.ratio } }; });
  });
  writeFileSync(new URL('./engine-answers-sb23fuzz.json', import.meta.url), JSON.stringify(out));
}
