// Tally engine, results: stability statistics for genotype x environment trials (catalogue row 3.26), descriptive, on request.
// MIT, Copyright (c) 2026 Daniel Brady. Clean-room, from Finlay and Wilkinson (1963) Aust J Agric Res 14:742 (regression on
// the environment mean), Eberhart and Russell (1966) Crop Sci 6:36 (slope on the environment index and the deviation
// variance S2d = sum delta^2 / (e - 2) - s2e / r), Shukla (1972) Heredity 29:237 (stability variance), Wricke (1962)
// Z Pflanzenzuecht 47:92 (ecovalence) and Purchase, Hatting and van Deventer (2000) S Afr J Plant Soil 17:101 (the AMMI
// stability value ASV = sqrt((SS1 / SS2 * IPCA1)^2 + IPCA2^2)).
//
// stabilityStatistics({ genotype, environment, y })
//   One row per plot (or per cell mean). Every genotype must be seen in every environment (else missing_cells, naming one);
//   the cell means drive every statistic. With 2 or more values in a cell the pooled within-cell mean square s2e (df the
//   sum of n - 1) and r, the harmonic mean of the cell counts (equal to the count when balanced), give the Eberhart-Russell
//   correction and its F test (deviation mean square / (s2e / r) on e - 2 and the error df); without replicates S2d is
//   withheld (null, s2dReason 'no_replicates') and devMs is shown.
//   Environment index I_j = mean of environment j - grand mean. Per genotype: mean; Finlay-Wilkinson slope b and intercept
//   on the environment mean, with R^2; Eberhart-Russell slope (the same b), its SE sqrt(devMs / sum I^2), t for b = 1 and
//   its two-sided P on e - 2 df; Wricke's W = sum (y_ij - y_i. - y_.j + y_..)^2 and its share of the sum; Shukla's
//   sigma^2 = g / ((g - 2)(e - 1)) W_i - sum W / ((g - 1)(g - 2)(e - 1)) (on the cell-mean scale; may be negative);
//   AMMI IPCA1 and IPCA2 genotype scores u_k sqrt(lambda_k) from the singular value decomposition of the interaction
//   matrix (the sign of each axis is arbitrary; ASV does not depend on it) and ASV. ipca lists each axis's singular value
//   squared (its sum of squares on the cell-mean scale) and share.
// Deviations or an interaction that are only rounding (zerotest.mjs) count as none: t and P null (tReason
// 'no_deviation_from_line'); W 0 and its share null (ecovalenceReason 'no_interaction').
// Needs 3 or more genotypes and 3 or more environments. WAASB (BLUP-based) is not built.
// Work: up to 1,000,000 rows, 100,000 cells and 2,000 genotypes or environments (the smaller side; too_large).
// Reference: test/refs-sb14.json (make_refs_sb14.py: NumPy lstsq and SVD).
// Refusals { ok: false, analysis: 'stability_statistics', reason }: data_missing, lengths_differ, bad_label (row),
// missing_values, values_not_numbers, values_too_large, too_few_genotypes, too_few_environments, missing_cells, too_large,
// no_environment_spread.
import { refuse, isList, plain, fin, MAX_SIZE } from './sbkit.mjs';
import { rssIsZero, sumSquares } from './zerotest.mjs';
import { symEigen } from './sb10kit.mjs';

const ID = 'stability_statistics';

// labels -> { codes, names } with names in order of first appearance; strings or finite numbers; '__proto__' refused
export function readLabels(id, v, n) {
  const codes = new Int32Array(n), map = new Map(), names = [];
  for (let i = 0; i < n; i++) {
    const s = v[i];
    if (!((typeof s === 'string' && s.length > 0 && s.length <= 200 && s !== '__proto__') || fin(s))) return refuse(id, 'bad_label', { row: i });
    let c = map.get(s);
    if (c === undefined) { c = names.length; map.set(s, c); names.push(s); }
    codes[i] = c;
  }
  return { codes, names };
}

export function createGxeStability({ dist }) {
  function stabilityStatistics(input) {
    const q = plain(input) ? input : {};
    const { genotype: G, environment: E, y: Y } = q;
    if (!isList(G) || !isList(E) || !isList(Y)) return refuse(ID, 'data_missing');
    const n = Y.length;
    if (G.length !== n || E.length !== n) return refuse(ID, 'lengths_differ');
    if (n > 1e6) return refuse(ID, 'too_large');
    for (let i = 0; i < n; i++) {
      const v = Y[i];
      if (v === null || v === undefined || (typeof v === 'number' && Number.isNaN(v))) return refuse(ID, 'missing_values', { row: i });
      if (!fin(v)) return refuse(ID, 'values_not_numbers', { row: i });
      if (Math.abs(v) > MAX_SIZE) return refuse(ID, 'values_too_large', { row: i });
    }
    const gl = readLabels(ID, G, n); if (!gl.codes) return gl;
    const el = readLabels(ID, E, n); if (!el.codes) return el;
    const g = gl.names.length, e = el.names.length;
    if (g < 3) return refuse(ID, 'too_few_genotypes', { min: 3 });
    if (e < 3) return refuse(ID, 'too_few_environments', { min: 3 });
    if (g * e > 1e5 || Math.min(g, e) > 2000) return refuse(ID, 'too_large');
    const cnt = new Float64Array(g * e), tot = new Float64Array(g * e);
    for (let i = 0; i < n; i++) { const c = gl.codes[i] * e + el.codes[i]; cnt[c]++; tot[c] += Y[i]; }
    for (let c = 0; c < g * e; c++) if (!cnt[c]) return refuse(ID, 'missing_cells', { genotype: gl.names[Math.floor(c / e)], environment: el.names[c % e] });
    const M = Array.from({ length: g }, (_, i) => Float64Array.from({ length: e }, (_, j) => tot[i * e + j] / cnt[i * e + j]));
    // pooled within-cell error
    let sse = 0, dfe = 0, inv = 0;
    for (let i = 0; i < n; i++) { const c = gl.codes[i] * e + el.codes[i], d = Y[i] - tot[c] / cnt[c]; sse += d * d; }
    for (let c = 0; c < g * e; c++) { dfe += cnt[c] - 1; inv += 1 / cnt[c]; }
    const r = g * e / inv, s2e = dfe > 0 ? sse / dfe : null;
    const gm = new Float64Array(g), em = new Float64Array(e);
    let grand = 0;
    for (let i = 0; i < g; i++) for (let j = 0; j < e; j++) { gm[i] += M[i][j] / e; em[j] += M[i][j] / g; grand += M[i][j] / (g * e); }
    const I = Float64Array.from(em, v => v - grand);
    let sI2 = 0; for (const v of I) sI2 += v * v;
    if (!(sI2 > 1e-24 * (1 + grand * grand) * e)) return refuse(ID, 'no_environment_spread');
    // interaction matrix and Wricke's W
    const Z = M.map((row, i) => Float64Array.from(row, (v, j) => v - gm[i] - em[j] + grand));
    let tssM = 0; for (const row of M) for (const v of row) tssM += (v - grand) ** 2;
    // relative test (zerotest.mjs rssIsZero): an interaction that is only rounding (exactly additive data) is set to 0
    let sZ = 0; for (const row of Z) for (const v of row) sZ += v * v;
    const additive = rssIsZero(sZ, tssM, M.reduce((s, row) => s + sumSquares(row), 0));   // with the magnitude floor
    if (additive) for (const row of Z) row.fill(0);
    const W = Z.map(row => { let s = 0; for (const v of row) s += v * v; return s; });
    let sW = 0; for (const w of W) sW += w;
    // AMMI: eigen of the smaller cross-product
    const small = g <= e, k = small ? g : e;
    const C = Array.from({ length: k }, (_, a) => Array.from({ length: k }, (_, b) => {
      let s = 0;
      if (small) for (let j = 0; j < e; j++) s += Z[a][j] * Z[b][j]; else for (let i = 0; i < g; i++) s += Z[i][a] * Z[i][b];
      return s;
    }));
    const eig = symEigen(C, true);
    const lam = eig.values.map(v => Math.max(0, v));   // singular values squared
    let sLam = 0; for (const v of lam) sLam += v;
    // genotype scores u_k sqrt(lambda_k): u_k directly (small) or Z v_k / lambda_k (else)
    const score = kk => {
      const s = Math.sqrt(lam[kk]);
      if (!(lam[kk] > 1e-24 * (1 + sLam))) return new Float64Array(g);
      if (small) return Float64Array.from({ length: g }, (_, i) => eig.vectors[i][kk] * Math.sqrt(s));
      return Float64Array.from({ length: g }, (_, i) => { let t = 0; for (let j = 0; j < e; j++) t += Z[i][j] * eig.vectors[j][kk]; return t / s * Math.sqrt(s); });
    };
    const p1 = score(0), p2 = score(1), ratio = lam[1] > 1e-24 * (1 + sLam) ? lam[0] / lam[1] : null;
    const df = e - 2;
    const genotypes = gl.names.map((name, i) => {
      let sxy = 0, ssy = 0;
      for (let j = 0; j < e; j++) { sxy += I[j] * (M[i][j] - gm[i]); ssy += (M[i][j] - gm[i]) ** 2; }
      const b = sxy / sI2;
      let dev = 0; for (let j = 0; j < e; j++) { const d = M[i][j] - gm[i] - b * I[j]; dev += d * d; }
      // relative test: deviations from the line that are only rounding count as none (t withheld)
      const noDev = rssIsZero(dev, ssy, sumSquares(M[i]));
      const devMs = noDev ? 0 : dev / df, se = Math.sqrt(devMs / sI2), t = noDev ? null : (b - 1) / se;
      const s2d = s2e === null ? null : devMs - s2e / r;
      const F = s2e === null || !(s2e > 0) ? null : devMs / (s2e / r);
      return {
        genotype: name, mean: gm[i],
        slope: b, interceptOnEnvironmentMean: gm[i] - b * (grand), r2: ssy > 0 ? (b * b * sI2) / ssy : null,
        seSlope: se, tSlopeIs1: t, pSlopeIs1: t === null ? null : dist.tTwoSided(t, df), tReason: noDev ? 'no_deviation_from_line' : undefined,
        devMs, s2d, s2dReason: s2e === null ? 'no_replicates' : undefined,
        devF: F, devP: F === null ? null : dist.fSf(F, df, dfe),
        ecovalence: W[i], ecovalenceShare: additive ? null : W[i] / sW, ecovalenceReason: additive ? 'no_interaction' : undefined,
        shukla: g / ((g - 2) * (e - 1)) * W[i] - sW / ((g - 1) * (g - 2) * (e - 1)),
        ipca1: p1[i], ipca2: p2[i], asv: ratio === null ? null : Math.sqrt((ratio * p1[i]) ** 2 + p2[i] ** 2),
      };
    });
    for (const x of genotypes) for (const key of ['s2dReason', 'tReason', 'ecovalenceReason']) if (x[key] === undefined) delete x[key];
    return {
      genotypes, environments: el.names.map((name, j) => ({ environment: name, mean: em[j], index: I[j] })), grandMean: grand,
      slopeDf: df, errorMs: s2e, errorDf: dfe, replicates: r, cellMeans: M.map(row => Array.from(row)),
      ipca: lam.slice(0, Math.min(g - 1, e - 1)).map(v => ({ ss: v, share: sLam > 0 ? v / sLam : null })),
      method: 'cell means; Finlay-Wilkinson and Eberhart-Russell regression on the environment index; Wricke W; Shukla sigma^2; AMMI ASV',
    };
  }
  return { stabilityStatistics };
}
