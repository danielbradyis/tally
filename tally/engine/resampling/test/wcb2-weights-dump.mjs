// Writes the seeded weight vectors the engine draws (test/wcb2-weights.json), so that the R
// script wcb2.R refits exactly those vectors ("shared weights"). Order as in wildcluster.mjs:
// draw by draw, cluster 1 to G; Rademacher and Webb by rng.below(base), Mammen by one uniform.
// Each draw is one string of point indices (0-based into the sorted points of the scheme).
import { writeFileSync } from 'node:fs';
import { createRng } from '../rng.mjs';
import { MAMMEN_P } from '../wildcluster.mjs';

const cases = [
  { id: 'shared.G20.rademacher', G: 20, weights: 'rademacher', seed: 20261119, draws: 999 },
  { id: 'shared.G30.mammen', G: 30, weights: 'mammen', seed: 7, draws: 999 },
  { id: 'shared.G15.webb', G: 15, weights: 'webb', seed: 424242, draws: 999 },
];
for (const c of cases) {
  const rng = createRng(c.seed), base = c.weights === 'webb' ? 6 : 2, rows = [];
  for (let d = 0; d < c.draws; d++) {
    let s = '';
    for (let g = 0; g < c.G; g++) s += c.weights === 'mammen' ? (rng.uniform() < MAMMEN_P ? 0 : 1) : rng.below(base);
    rows.push(s);
  }
  c.draw = rows;
}
writeFileSync(new URL('wcb2-weights.json', import.meta.url), JSON.stringify({ note: 'written by wcb2-weights-dump.mjs', cases }) + '\n');
