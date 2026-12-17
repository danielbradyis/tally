// Control charts: formulas from Montgomery, Introduction to Statistical Quality Control, ch. 6 and 7,
// and ISO 7870-2. Plain result objects: numbers, arrays, and a `phase` of 'I' (limits from these data).
// Bad input gives { error: <code> }; nothing throws and no word is meant for a screen.
// Limits are 3 sigma. Lower limits of range, SD, moving-range and count charts are cut at 0; the p chart
// is cut to [0, 1]. Within-subgroup sigma, named in `sigmaMethod`:
//   'R-bar/d2'   equal subgroups of 2 to 9
//   's-bar/c4'   equal subgroups of 10 or more (the minimum-variance weighting below, which for equal
//                sizes is s-bar/c4)
//   'MVLUE-SD'   unequal sizes: sigma = sum(h_i s_i / c4(n_i)) / sum(h_i), h_i = c4^2 / (1 - c4^2)
//   'MR-bar/d2'  individuals, moving range of 2, d2(2) = 2/sqrt(pi)
// X-bar centre for unequal sizes is the mean weighted by n_i.

const K = 3;
const sum = a => a.reduce((s, v) => s + v, 0);
const mean = a => sum(a) / a.length;
const fin = a => Array.isArray(a) && a.length > 0 && a.every(Number.isFinite);
const err = code => ({ error: code });
const sd = a => { const m = mean(a); return Math.sqrt(sum(a.map(v => (v - m) ** 2)) / (a.length - 1)); };

export function createCharts(constants) {
  const { d2, d3, c4 } = constants;

  function subgroups(data, minSize) {
    if (!Array.isArray(data) || data.length < 2 || !data.every(fin)) return null;
    if (data.some(s => s.length < minSize)) return null;
    return data;
  }

  function xbarR(data) {
    const g = subgroups(data, 2);
    if (!g) return err('subgroups_invalid');
    const n = g[0].length;
    if (g.some(s => s.length !== n)) return err('sizes_unequal');
    if (n > 25) return err('size_too_large');
    const xbar = g.map(mean), R = g.map(s => Math.max(...s) - Math.min(...s));
    const xbarbar = mean(xbar), Rbar = mean(R), D2 = d2(n), D3 = d3(n), sigma = Rbar / D2;
    const w = K * sigma / Math.sqrt(n);
    return {
      phase: 'I', sigmaMethod: 'R-bar/d2', n, subgroups: g.length, d2: D2, d3: D3, xbarbar, Rbar, sigma,
      xbar: { values: xbar, center: xbarbar, lcl: xbarbar - w, ucl: xbarbar + w },
      range: { values: R, center: Rbar, lcl: Math.max(0, Rbar - K * D3 * sigma), ucl: Rbar + K * D3 * sigma },
      warnings: n > 10 ? ['range_chart_large_subgroup'] : [],
    };
  }

  function xbarS(data) {
    const g = subgroups(data, 2);
    if (!g) return err('subgroups_invalid');
    if (g.length > 0 && g.some(s => s.length > 200)) return err('size_too_large');
    const sizes = g.map(s => s.length), equal = sizes.every(v => v === sizes[0]);
    const xbar = g.map(mean), s = g.map(sd), c = sizes.map(c4);
    const h = c.map(v => v * v / (1 - v * v));
    const sigma = sum(s.map((v, i) => h[i] * v / c[i])) / sum(h);
    const xbarbar = sum(g.map((x, i) => sum(x))) / sum(sizes);
    const xb = sizes.map(m => K * sigma / Math.sqrt(m));
    const centre = c.map(v => v * sigma), half = c.map(v => K * sigma * Math.sqrt(1 - v * v));
    return {
      phase: 'I', sigmaMethod: equal ? 's-bar/c4' : 'MVLUE-SD', equalSizes: equal, sizes, subgroups: g.length,
      xbarbar, sigma,
      xbar: { values: xbar, center: xbarbar, lcl: xb.map(w => xbarbar - w), ucl: xb.map(w => xbarbar + w) },
      sd: { values: s, center: centre, lcl: centre.map((v, i) => Math.max(0, v - half[i])), ucl: centre.map((v, i) => v + half[i]) },
    };
  }

  function imr(x) {
    if (!fin(x) || x.length < 3) return err('values_invalid');
    const mr = x.slice(1).map((v, i) => Math.abs(v - x[i]));
    const MRbar = mean(mr), center = mean(x), sigma = MRbar / d2(2);
    return {
      phase: 'I', sigmaMethod: 'MR-bar/d2', span: 2, sigma,
      individuals: { values: x, center, lcl: center - K * sigma, ucl: center + K * sigma },
      movingRange: { values: mr, center: MRbar, lcl: 0, ucl: MRbar + K * d3(2) * sigma },
    };
  }

  const countsOk = (d, n) => fin(d) && d.every(v => v >= 0) &&
    (Array.isArray(n) ? n.length === d.length && fin(n) && n.every(v => v > 0) : Number.isFinite(n) && n > 0);
  const sizesOf = (d, n) => (Array.isArray(n) ? n : d.map(() => n));

  function pChart(d, n) {
    if (!countsOk(d, n)) return err('counts_invalid');
    const sizes = sizesOf(d, n);
    if (d.some((v, i) => v > sizes[i])) return err('count_above_size');
    const pbar = sum(d) / sum(sizes), q = Math.sqrt(pbar * (1 - pbar));
    return {
      phase: 'I', center: pbar, values: d.map((v, i) => v / sizes[i]), sizes,
      lcl: sizes.map(m => Math.max(0, pbar - K * q / Math.sqrt(m))),
      ucl: sizes.map(m => Math.min(1, pbar + K * q / Math.sqrt(m))),
    };
  }

  function npChart(d, n) {
    if (!countsOk(d, n) || Array.isArray(n)) return err('counts_invalid'); // np needs one size
    if (d.some(v => v > n)) return err('count_above_size');
    const pbar = sum(d) / (n * d.length), w = K * Math.sqrt(n * pbar * (1 - pbar));
    return { phase: 'I', center: n * pbar, values: d, lcl: Math.max(0, n * pbar - w), ucl: Math.min(n, n * pbar + w) };
  }

  function cChart(c) {
    if (!fin(c) || c.some(v => v < 0)) return err('counts_invalid');
    const cbar = mean(c), w = K * Math.sqrt(cbar);
    return { phase: 'I', center: cbar, values: c, lcl: Math.max(0, cbar - w), ucl: cbar + w };
  }

  function uChart(c, n) {
    if (!countsOk(c, n)) return err('counts_invalid');
    const units = sizesOf(c, n), ubar = sum(c) / sum(units);
    return {
      phase: 'I', center: ubar, values: c.map((v, i) => v / units[i]), sizes: units,
      lcl: units.map(m => Math.max(0, ubar - K * Math.sqrt(ubar / m))),
      ucl: units.map(m => ubar + K * Math.sqrt(ubar / m)),
    };
  }

  // Laney p' (Laney 2002): z_i standardised by the binomial sigma; sigma_z = mean|z_i - z_(i-1)| / d2(2).
  // `ratio` is sigma_z, the overdispersion ratio. options.d2 replaces d2(2) = 2/sqrt(pi) (qicharts2 uses 1.128).
  function laneyP(d, n, options = {}) {
    if (!countsOk(d, n) || d.length < 3) return err('counts_invalid');
    const sizes = sizesOf(d, n);
    if (d.some((v, i) => v > sizes[i])) return err('count_above_size');
    const pbar = sum(d) / sum(sizes), q = Math.sqrt(pbar * (1 - pbar));
    if (!(q > 0)) return err('counts_degenerate');
    if (options.d2 !== undefined && !(Number.isFinite(options.d2) && options.d2 > 0)) return err('option_invalid');
    const z = d.map((v, i) => (v / sizes[i] - pbar) / (q / Math.sqrt(sizes[i])));
    const MRbar = mean(z.slice(1).map((v, i) => Math.abs(v - z[i])));
    const sigmaZ = MRbar / (options.d2 ?? d2(2));
    return {
      phase: 'I', center: pbar, mrBarZ: MRbar, ratio: sigmaZ, sigmaZ, values: d.map((v, i) => v / sizes[i]), sizes,
      lcl: sizes.map(m => Math.max(0, pbar - K * sigmaZ * q / Math.sqrt(m))),
      ucl: sizes.map(m => Math.min(1, pbar + K * sigmaZ * q / Math.sqrt(m))),
    };
  }

  return { xbarR, xbarS, imr, pChart, npChart, cChart, uChart, laneyP, sigmaWithin };

  // Within-subgroup sigma for capability (subgroups of any size, or individuals as arrays of length 1).
  function sigmaWithin(data) {
    const g = subgroups(data, 1);
    if (!g) return null;
    const sizes = g.map(s => s.length), equal = sizes.every(v => v === sizes[0]), n = sizes[0];
    if (n === 1 && equal) {
      const x = g.map(s => s[0]);
      if (x.length < 3) return null;
      return { sigma: mean(x.slice(1).map((v, i) => Math.abs(v - x[i]))) / d2(2), method: 'MR-bar/d2', subgroups: x.length, n: 1 };
    }
    if (sizes.some(v => v < 2)) return null;
    if (equal && n <= 9) return { sigma: mean(g.map(s => Math.max(...s) - Math.min(...s))) / d2(n), method: 'R-bar/d2', subgroups: g.length, n };
    const r = xbarS(g);
    return { sigma: r.sigma, method: equal ? 's-bar/c4' : 'MVLUE-SD', subgroups: g.length, n: equal ? n : null };
  }
}
