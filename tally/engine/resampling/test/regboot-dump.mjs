import { writeFileSync } from 'node:fs';
// Writes the raw draws (row numbers or wild weights) that test/regboot.py needs: node regboot-dump.mjs <out.json>
// Replays the generator in the same order as regboot.mjs (n draws per resample).
const { createRng } = await import('../rng.mjs');
export const CASES = [
  { id: 'residual', scheme: 'residual', seed: 5 },
  { id: 'wildRadHC2', scheme: 'wild', weights: 'rademacher', transform: 'HC2', hc: 'HC3', seed: 6 },
  { id: 'wildMammen', scheme: 'wild', weights: 'mammen', transform: 'none', hc: 'HC1', seed: 7 },
  { id: 'wildRadHC3', scheme: 'wild', weights: 'rademacher', transform: 'HC3', hc: 'HC0', seed: 8 },
];
const n = 30, R = 400, SQ5 = Math.sqrt(5);
const out = CASES.map(c => {
  const rng = createRng(c.seed), draws = [];
  for (let k = 0; k < R; k++) draws.push(Array.from({ length: n }, () => c.scheme === 'residual' ? rng.below(n) : c.weights === 'rademacher' ? (rng.below(2) ? 1 : -1) : (rng.uniform() < (SQ5 + 1) / (2 * SQ5) ? (1 - SQ5) / 2 : (1 + SQ5) / 2)));
  return { ...c, R, draws };
});
writeFileSync(process.argv[2], JSON.stringify(out));
