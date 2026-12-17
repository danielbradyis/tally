// did-9: writes test/webb-band-input.json (influence functions of the 5- and 11-unit panels of webb-band.test.mjs, the
// seeded Webb draws and Tally's critical value) for test/webb-band.R. Usage: node test/webb-band-export.mjs (output not committed)
import { writeFileSync } from 'node:fs';
import { did } from './ref.mjs';
import { createRng } from '../../resampling/rng.mjs';
import { panel } from './webb-band-lib.mjs';
import { WEBB } from '../did.mjs';
const out = [5, 11].map((n) => {
  const fit = did.attGt(panel(n), { controlGroup: 'nevertreated', estMethod: 'reg' }), draws = 499, seed = 42;
  const rng = createRng(seed), W = Array.from({ length: draws }, () => Array.from({ length: n }, () => WEBB[rng.below(6)]));
  return { n, inf: fit.inf.map((f) => Array.from(f)), W, tally: did.groupTime(fit, { draws, seed, weights: 'webb' }).band.crit };
});
writeFileSync(new URL('./webb-band-input.json', import.meta.url), JSON.stringify(out));
