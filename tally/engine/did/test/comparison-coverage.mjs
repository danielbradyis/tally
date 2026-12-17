// did-12: seeded coverage of Callaway-Sant'Anna inference with few comparison units (never-treated, or not-yet-treated with
// ':notyet'). Design 'c<C>' (test/band-coverage.mjs): C never-treated units, the rest in cohorts at 3 and 5, 6 periods,
// dynamic aggregate, 999 multiplier draws. Methods: before = R did 2.5.1 (smallSample: false); jackknife = forced CV3 + t
// (smallSample: 'jackknife'); after = the engine default at the time of the run. Writes one JSON row per line; the rows are
// stored in test/comparison-grid.json and rerun lightly by test/comparison.test.mjs. The stored rows were run at commit 65ffe1ea
// (engine before did-12) and their 'after' column renamed 'did11'; run now, 'after' is the did-12 default.
// Usage: node test/comparison-coverage.mjs <reps> <sizes e.g. 20,50> <C values e.g. 1,2,3> [nevertreated|notyet|both]
import { coverage } from './band-coverage.mjs';
const [reps, sizes, cs, cg = 'both'] = process.argv.slice(2);
for (const n of sizes.split(',').map(Number)) for (const c of cs.split(',').map(Number)) {
  if (n - c < 6) continue;
  for (const k of cg === 'both' ? ['', ':notyet'] : [cg === 'notyet' ? ':notyet' : ''])
    console.log(JSON.stringify({ C: c, ...coverage(n, 'c' + c + k, +reps, 999, ['before', 'jackknife', 'after']) }));
}
