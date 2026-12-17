// did-13: seeded coverage of the default (fast exact jackknife) at 10,000 and 50,000 units, few treated (k<K>one) or few
// comparison (c<C>, ':notyet') units; 'after' only (R's method is known to under-cover). Rows stored in test/large-grid.json
// (1,000 reps at 10,000 units, 500 at 50,000); checked by test/fast-jackknife.test.mjs. Usage: node test/large-coverage.mjs <reps> <sizes> <designs>
const { coverage } = await import('./band-coverage.mjs');
const [reps, sizes, specs] = process.argv.slice(2);
for (const n of sizes.split(',').map(Number)) for (const s of specs.split(',')) console.log(JSON.stringify(coverage(n, s, +reps, 999, ['after'])));
