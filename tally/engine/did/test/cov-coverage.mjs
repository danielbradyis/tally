// did-14: coverage of the fast covariate jackknife at sizes above the old 200-unit ceiling (dynamic aggregate, true
// effects 1 + 0.5 e from e = 0, 0 before). Panels from cov-data.mjs with trend: true (x1 shifts the trend and is
// related to treatment), two covariates, never-treated controls. Usage:
//   node test/cov-coverage.mjs <reps> <reg|dr> <design> <sizes, comma-separated> [draws=999]
import { did } from './ref.mjs';
import { covData } from './cov-data.mjs';
const truth = (e) => (e >= 0 ? 1 + 0.5 * e : 0);
const [reps, estMethod, design, sizes, draws] = [+process.argv[2], process.argv[3], process.argv[4], process.argv[5].split(',').map(Number), +(process.argv[6] ?? 999)];
for (const n of sizes) {
  let pw = 0, pwN = 0, band = 0, bandN = 0, withheld = 0;
  const t0 = performance.now();
  for (let r = 0; r < reps; r++) {
    const fit = did.attGt(covData(n, design, 31 * n + r, { trend: true }), { controlGroup: 'nevertreated', estMethod });
    const a = fit.ok === false ? null : did.aggregate(fit, 'dynamic', { draws, seed: r + 1 });
    if (!a || a.ok === false || a.overall.lower === null || a.inference.method !== 'jackknife-t') { withheld++; continue; }
    for (const it of a.items) { pwN++; if (it.lower <= truth(it.e) && truth(it.e) <= it.upper) pw++; }
    if (a.band && Number.isFinite(a.band.crit) && a.items[0].bandLower !== null) { bandN++; if (a.items.every((it) => it.bandLower <= truth(it.e) && truth(it.e) <= it.bandUpper)) band++; }
  }
  const f = (c, m) => (m ? +(c / m).toFixed(3) : null);
  console.log(JSON.stringify({ estMethod, design, n, reps, pointwise: f(pw, pwN), simultaneous: f(band, bandN), withheld, msPerRep: Math.round((performance.now() - t0) / reps) }));
}
