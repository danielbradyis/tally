// Tally engine, results (agreement): the numbers of Fleiss' kappa and Krippendorff's alpha (catalogue 16.7).
// MIT, Copyright (c) 2026 Daniel Brady. Plain arithmetic, no dependency; the wiring (input checks, result shape, P)
// is in assoc.mjs (`fleiss`, `krippendorff`), beside Cohen's kappa.
// Written from the published formulas: Fleiss (1971) Psychological Bulletin 76, 378-382 (kappa, kappa per category);
// Fleiss, Nee and Landis (1979) Psychological Bulletin 86, 974-977 (standard errors under no agreement beyond chance);
// Krippendorff (2011) "Computing Krippendorff's alpha-reliability" (coincidence matrix, the four difference functions).
// A SECOND COPY of these formulas is in tally/emmi/stats/agreement.js (a classic browser script that cannot import a
// module); test/agreement.test.mjs holds the two equal on every reference case.

// sheet: rows = units, each a complete row of m category indices (0 .. K - 1); every category index occurs.
// -> { kappa, se0, z, observed (P bar), expected (P bar e), share[], kappaByCategory[], seCategory, units, raters }
// kappa null when one category holds every rating (expected agreement 1).
export function fleissCore(sheet, K) {
  const N = sheet.length, m = sheet[0].length, p = new Array(K).fill(0), disagree = new Array(K).fill(0);
  let Pbar = 0;
  for (const row of sheet) {
    const cnt = new Array(K).fill(0); for (const c of row) cnt[c]++;
    let s = 0; for (let j = 0; j < K; j++) { s += cnt[j] * (cnt[j] - 1); p[j] += cnt[j]; disagree[j] += cnt[j] * (m - cnt[j]); }
    Pbar += s / (m * (m - 1));
  }
  Pbar /= N; for (let j = 0; j < K; j++) p[j] /= N * m;
  let Pe = 0, spq = 0, spqqp = 0;
  for (let j = 0; j < K; j++) { const q = 1 - p[j]; Pe += p[j] * p[j]; spq += p[j] * q; spqqp += p[j] * q * (q - p[j]); }
  const base = { observed: Pbar, expected: Pe, share: p, units: N, raters: m };
  if (!(Pe < 1 - 1e-15)) return { ...base, kappa: null };
  const kappa = (Pbar - Pe) / (1 - Pe);
  // Fleiss, Nee and Landis (1979): Var0(kappa) = 2 [(sum pq)^2 - sum pq (q - p)] / [N m (m - 1) (sum pq)^2]; Var0(kappa_j) = 2 / [N m (m - 1)]
  const se0 = Math.SQRT2 / (spq * Math.sqrt(N * m * (m - 1))) * Math.sqrt(Math.max(0, spq * spq - spqqp));
  const seCategory = Math.sqrt(2 / (N * m * (m - 1)));
  // Fleiss (1971): kappa_j = 1 - sum_i n_ij (m - n_ij) / [N m (m - 1) p_j q_j]
  const kappaByCategory = p.map((pj, j) => 1 - disagree[j] / (N * m * (m - 1) * pj * (1 - pj)));
  return { ...base, kappa, se0, z: kappa / se0, kappaByCategory, seCategory };
}

// Squared difference between categories c and k (indices into values, in order); n: the category totals of the coincidence matrix.
function delta(level, values, n, c, k) {
  if (c === k) return 0;
  if (level === 'nominal') return 1;
  if (level === 'ordinal') { const lo = Math.min(c, k), hi = Math.max(c, k); let s = 0; for (let g = lo; g <= hi; g++) s += n[g]; return (s - (n[c] + n[k]) / 2) ** 2; }
  if (level === 'interval') return (values[c] - values[k]) ** 2;
  const a = values[c], b = values[k]; return a + b === 0 ? 0 : ((a - b) / (a + b)) ** 2;   // ratio
}

// sheet: rows = units, each a list of category indices (0 .. K - 1) of the ratings present (any number; units with
// fewer than 2 carry no pairs and are not counted). values: the K category values in order (numbers for interval, ratio).
// -> { alpha, observed (D_o), expected (D_e), values (pairable ratings n), units (with 2 or more ratings) }; alpha null
// when nothing varies (D_e = 0) or no unit has 2 ratings.
export function krippendorffCore(sheet, K, level, values) {
  const o = Array.from({ length: K }, () => new Array(K).fill(0));
  let units = 0;
  for (const row of sheet) {
    const m = row.length; if (m < 2) continue;
    units++;
    const cnt = new Array(K).fill(0); for (const c of row) cnt[c]++;
    for (let c = 0; c < K; c++) { if (!cnt[c]) continue; for (let k = 0; k < K; k++) if (cnt[k]) o[c][k] += cnt[c] * (k === c ? cnt[c] - 1 : cnt[k]) / (m - 1); }
  }
  const n = o.map(r => r.reduce((a, b) => a + b, 0)), total = n.reduce((a, b) => a + b, 0);
  let Do = 0, De = 0;
  for (let c = 0; c < K; c++) for (let k = 0; k < K; k++) { const d = delta(level, values, n, c, k); Do += o[c][k] * d; De += n[c] * n[k] * d; }
  if (!(De > 0) || total < 2) return { alpha: null, values: total, units };
  return { alpha: 1 - (total - 1) * Do / De, observed: Do / total, expected: De / (total * (total - 1)), values: total, units };
}
