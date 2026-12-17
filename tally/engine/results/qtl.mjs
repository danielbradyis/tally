// Tally engine, results: QTL mapping in a backcross or F2 (catalogue row 19.10, part; statistics batch 13, 8 Dec 2026).
// Plain JavaScript. MIT, Copyright (c) 2026 Daniel Brady.
//
//   qtlScan({ genotypes, phenotype, chromosome, positions, markers, cross }, { step, permutations, seed, alpha })
//
// genotypes: one row per individual, one code per marker, null for missing. cross 'backcross': 0 = AA (the recurrent
// parent's homozygote), 1 = AB. cross 'f2': 0 = AA, 1 = AB, 2 = BB. Markers are codominant. positions: centiMorgans on
// their chromosome (non-decreasing within a chromosome as listed, at most 1000 cM). Individuals without a phenotype are left out.
//
// Single-marker regression: at each marker, the individuals typed there; y on the genotype (backcross: 1 + indicator of AB;
// F2: 1 + additive (-1, 0, 1) + dominance (AB) codes); LOD = (n_j / 2) log10(RSS0 / RSS1) and the F test P.
// Interval mapping by Haley-Knott regression (Haley and Knott 1992, Heredity 69: 315-324): at every marker and every `step` cM
// from the first to the last marker of each chromosome (default 1; R/qtl's grid), the QTL genotype probabilities given the
// markers under the Haldane map function (r = (1 - exp(-2d / 100)) / 2, no interference). With codominant markers the
// genotypes form a Markov chain along the chromosome, so the probabilities given all markers are those given the nearest
// typed marker on each side: P(g | a, b) proportional to T(a, g; r1) T(g, b; r2), T the one-step transition of the cross.
// y is regressed on the expected genotype codes (backcross: P(AB); F2: P(BB) - P(AA) and P(AB)); LOD = (n / 2) log10(RSS0 / RSS1).
// Genome-wide threshold (Churchill and Doerge 1994, Genetics 138: 963-971): the phenotype is permuted (seeded) and the
// largest interval-mapping LOD over the genome kept each time; the threshold is the (1 - alpha) quantile of those maxima
// (linear interpolation, Hyndman and Fan type 7) and each peak's genome-wide P is the share of maxima at or above it (the
// observed scan counted). Default permutations: 1000 for alpha >= 0.05, 10000 below (as the catalogue). Conditional
// thresholds for further QTL (Doerge and Churchill 1996) are not built.
//
// Refusals: genotypes_missing, bad_genotypes, bad_genotype, bad_cross, bad_chromosome, bad_positions, positions_not_sorted,
// bad_markers, duplicate_markers, phenotype_missing, bad_phenotype, too_few_individuals, phenotype_no_spread, bad_step,
// bad_permutations, seed_needed, bad_seed, bad_alpha, too_large.
import { refuse, plain, isList, fin } from './sbkit.mjs';
import { readNames, readSeed, isMissing } from './sb10kit.mjs';
import { makeRng } from '../ranks/core.mjs';

const MAX_N = 5000, MAX_POS = 20000, MAX_MEM = 2e7, MAX_WORK = 6e9, MAX_CM = 1000;
const haldane = d => 0.5 * (1 - Math.exp(-2 * d / 100));
// one-step transitions; states 0..k-1
const TBC = r => [[1 - r, r], [r, 1 - r]];
const TF2 = r => { const s = 1 - r; return [[s * s, 2 * r * s, r * r], [r * s, s * s + r * r, r * s], [r * r, 2 * r * s, s * s]]; };
const PRIOR = { backcross: [0.5, 0.5], f2: [0.25, 0.5, 0.25] };

// least squares of y on an intercept and the columns cols (each Float64Array n), by Gram-Schmidt -> { Q (orthonormal
// columns besides the centred intercept), rank }
function basis(cols, n) {
  const Q = [], one = new Float64Array(n).fill(1 / Math.sqrt(n));
  for (const c of cols) {
    const v = Float64Array.from(c); let s0 = 0; for (const t of v) s0 += t * t; s0 = Math.sqrt(s0);
    for (let pass = 0; pass < 2; pass++) for (const q of [one, ...Q]) { let d = 0; for (let i = 0; i < n; i++) d += q[i] * v[i]; for (let i = 0; i < n; i++) v[i] -= d * q[i]; }
    let s = 0; for (const t of v) s += t * t; s = Math.sqrt(s);
    if (s > 1e-9 * Math.max(s0, 1e-300)) { for (let i = 0; i < n; i++) v[i] /= s; Q.push(v); }
  }
  return Q;
}
// explained sum of squares of centred y on the basis
const explained = (Q, y) => { let e = 0; for (const q of Q) { let d = 0; for (let i = 0; i < y.length; i++) d += q[i] * y[i]; e += d * d; } return e; };

export function createQtl({ dist }) {
  function qtlScan(input, options = {}) {
    const id = 'qtl_mapping', q = plain(input) ? input : {}, o = plain(options) ? options : {};
    const cross = q.cross;
    if (cross !== 'backcross' && cross !== 'f2') return refuse(id, 'bad_cross', { allowed: ['backcross', 'f2'] });
    const k = cross === 'f2' ? 3 : 2, T = cross === 'f2' ? TF2 : TBC, prior = PRIOR[cross];
    const step = o.step === undefined ? 1 : o.step;
    if (!(fin(step) && step >= 0.1 && step <= 100)) return refuse(id, 'bad_step', { min: 0.1, max: 100 });
    const alpha = o.alpha === undefined ? 0.05 : o.alpha;
    if (!(fin(alpha) && alpha > 0 && alpha < 0.5)) return refuse(id, 'bad_alpha');
    const B = o.permutations === undefined ? (alpha >= 0.05 ? 1000 : 10000) : o.permutations;
    if (!(Number.isInteger(B) && (B === 0 || (B >= 99 && B <= 100000)))) return refuse(id, 'bad_permutations', { allowed: '0 or 99 to 100000' });
    let seed = null;
    if (B > 0 || o.seed !== undefined) { const s = readSeed(id, o.seed); if (s.ok === false) return s; seed = s.seed; }
    const G = q.genotypes;
    if (!isList(G) || G.length < 2 || !isList(G[0])) return refuse(id, 'genotypes_missing');
    const n0 = G.length, m = G[0].length;
    if (m < 1) return refuse(id, 'bad_genotypes');
    if (m > MAX_POS) return refuse(id, 'too_large', { markers: m, max: MAX_POS });
    if (n0 > MAX_N || n0 * m > 2e7) return refuse(id, 'too_large', { individuals: n0, max: MAX_N });
    if (!isList(q.chromosome) || q.chromosome.length !== m) return refuse(id, 'bad_chromosome', { needed: m });
    if (!isList(q.positions) || q.positions.length !== m) return refuse(id, 'bad_positions', { needed: m });
    let markers = null;
    if (q.markers !== undefined) { const r = readNames(id, q.markers, m, 'markers'); if (r.ok === false) return r; markers = r.names; }
    // chromosomes in order of first appearance; markers of one chromosome must be listed together, positions non-decreasing
    const chroms = [], seen = new Map();
    for (let j = 0; j < m; j++) {
      const c = q.chromosome[j], x = q.positions[j];
      if (!((typeof c === 'string' && c.length > 0 && c.length <= 50 && c !== '__proto__') || (Number.isInteger(c) && c >= 0 && c < 1e6))) return refuse(id, 'bad_chromosome', { marker: j + 1 });
      if (!(fin(x) && x >= 0 && x <= MAX_CM)) return refuse(id, 'bad_positions', { marker: j + 1, max: MAX_CM });
      const key = typeof c + ':' + c;
      if (!seen.has(key)) { seen.set(key, chroms.length); chroms.push({ name: c, markers: [] }); }
      else if (seen.get(key) !== chroms.length - 1) return refuse(id, 'bad_chromosome', { marker: j + 1, why: 'markers_of_a_chromosome_not_together' });
      const ch = chroms[chroms.length - 1];
      if (ch.markers.length && x < q.positions[ch.markers[ch.markers.length - 1]]) return refuse(id, 'positions_not_sorted', { marker: j + 1 });
      ch.markers.push(j);
    }
    const y0 = q.phenotype;
    if (!isList(y0)) return refuse(id, 'phenotype_missing');
    if (y0.length !== n0) return refuse(id, 'bad_phenotype', { needed: n0 });
    const use = [];
    for (let i = 0; i < n0; i++) { const v = y0[i]; if (isMissing(v)) continue; if (!fin(v) || Math.abs(v) > 1e100) return refuse(id, 'bad_phenotype', { row: i + 1 }); use.push(i); }
    const n = use.length;
    if (n < k + 3) return refuse(id, 'too_few_individuals', { min: k + 3 });
    // genotypes of the individuals used: Int8Array per marker, -1 for missing
    const geno = Array.from({ length: m }, () => new Int8Array(n));
    for (let t = 0; t < n; t++) {
      const r = G[use[t]];
      if (!isList(r) || r.length !== m) return refuse(id, 'bad_genotypes', { row: use[t] + 1 });
      for (let j = 0; j < m; j++) { const v = r[j]; if (isMissing(v)) { geno[j][t] = -1; continue; }
        if (!Number.isInteger(v) || v < 0 || v >= k) return refuse(id, 'bad_genotype', { row: use[t] + 1, marker: j + 1 }); geno[j][t] = v; }
    }
    const y = Float64Array.from(use, i => y0[i]);
    let ym = 0; for (const v of y) ym += v; ym /= n;
    const yc = Float64Array.from(y, v => v - ym); let tss = 0; for (const v of yc) tss += v * v;
    if (!(tss > 1e-24 * Math.max(1, ym * ym) * n)) return refuse(id, 'phenotype_no_spread');
    // scan positions
    const pos = [];
    for (const ch of chroms) {
      const xs = ch.markers.map(j => q.positions[j]), lo = xs[0], hi = xs[xs.length - 1], pts = [];
      ch.markers.forEach(j => pts.push({ x: q.positions[j], marker: j }));
      let w = 0;   // xs is sorted: one pointer finds a marker at the same place
      for (let s = 1; lo + s * step < hi - 1e-9; s++) { const x = lo + s * step; while (w < xs.length && xs[w] < x - 1e-9) w++;
        if (!(w < xs.length && Math.abs(xs[w] - x) < 1e-9)) pts.push({ x, marker: null }); if (pts.length > MAX_POS) break; }
      pts.sort((a, b) => a.x - b.x || (a.marker === null) - (b.marker === null));
      for (const p of pts) pos.push({ chrom: ch, ...p });
      if (pos.length > MAX_POS) return refuse(id, 'too_large', { positions: pos.length, max: MAX_POS });
    }
    const P = pos.length, df1 = k - 1;
    if (P * n * df1 > MAX_MEM) return refuse(id, 'too_large', { memory: P * n * df1, max: MAX_MEM });
    const work = (B + 1) * P * n * df1 * 2 + (P + m) * n * 600;   // the second term: probabilities, bases and effects, timed at about 1 microsecond per position and individual
    if (work > MAX_WORK) return refuse(id, 'too_large', { work, max: MAX_WORK });
    // probabilities: per chromosome, per individual, the nearest typed marker to the left and right of each position
    const lod = new Float64Array(P), bases = new Array(P), effects = new Array(P);
    let pi = 0;
    for (const ch of chroms) {
      const cp = []; while (pi + cp.length < P && pos[pi + cp.length].chrom === ch) cp.push(pos[pi + cp.length]);
      const mk = ch.markers, mx = mk.map(j => q.positions[j]);
      const probs = cp.map(() => Array.from({ length: k }, () => new Float64Array(n)));
      for (let t = 0; t < n; t++) {
        let left = -1, a = 0;   // index into mk of the nearest typed marker at or before the position
        // typed markers of this individual in order
        const typed = []; for (let u = 0; u < mk.length; u++) if (geno[mk[u]][t] >= 0) typed.push(u);
        for (let c = 0; c < cp.length; c++) {
          const x = cp[c].x;
          while (a < typed.length && mx[typed[a]] <= x + 1e-12) { left = typed[a]; a++; }
          const right = a < typed.length ? typed[a] : -1;
          const w = new Float64Array(k), TL = left < 0 ? null : T(haldane(x - mx[left])), TR = right < 0 ? null : T(haldane(mx[right] - x));
          for (let g = 0; g < k; g++) w[g] = (TL ? TL[geno[mk[left]][t]][g] : prior[g]) * (TR ? TR[g][geno[mk[right]][t]] : 1);
          let s = 0; for (const v of w) s += v;
          for (let g = 0; g < k; g++) probs[c][g][t] = w[g] / s;
        }
      }
      for (let c = 0; c < cp.length; c++) {
        const pr = probs[c], cols = k === 2 ? [pr[1]] : [Float64Array.from(pr[2], (v, t) => v - pr[0][t]), pr[1]];
        const Q = basis(cols, n), ess = explained(Q, yc), rss1 = Math.max(tss - ess, 0);
        lod[pi + c] = (n / 2) * Math.log10(tss / Math.max(rss1, 1e-300 * tss));
        bases[pi + c] = Q;
        // effects: least squares of y on 1 and the codes
        effects[pi + c] = hkEffects(cols, y, n);
      }
      pi += cp.length;
    }
    // single-marker regression
    const single = [];
    for (let j = 0; j < m; j++) {
      const idx = []; for (let t = 0; t < n; t++) if (geno[j][t] >= 0) idx.push(t);
      const nj = idx.length;
      if (nj < k + 2) { single.push({ marker: markers ? markers[j] : j + 1, n: nj, lod: null, f: null, p: null, notTested: 'too_few_typed' }); continue; }
      const cols = k === 2 ? [Float64Array.from(idx, t => (geno[j][t] === 1 ? 1 : 0))] : [Float64Array.from(idx, t => geno[j][t] - 1), Float64Array.from(idx, t => (geno[j][t] === 1 ? 1 : 0))];
      const yj = Float64Array.from(idx, t => y[t]); let mj = 0; for (const v of yj) mj += v; mj /= nj;
      for (let i = 0; i < nj; i++) yj[i] -= mj;
      let t0 = 0; for (const v of yj) t0 += v * v;
      const Q = basis(cols, nj), r1 = Math.max(t0 - explained(Q, yj), 0), d1 = Q.length, d2 = nj - 1 - d1;
      if (!d1 || !(t0 > 0) || d2 < 1) { single.push({ marker: markers ? markers[j] : j + 1, n: nj, lod: null, f: null, p: null, notTested: 'no_variation' }); continue; }
      const f = ((t0 - r1) / d1) / (r1 / d2);
      single.push({ marker: markers ? markers[j] : j + 1, chromosome: q.chromosome[j], position: q.positions[j], n: nj, lod: (nj / 2) * Math.log10(t0 / Math.max(r1, 1e-300 * t0)), f, df: [d1, d2], p: dist.fSf(f, d1, d2) });
    }
    // permutation of the phenotype: genome-wide maxima
    let threshold = null, maxima = null;
    if (B > 0) {
      const rng = makeRng(seed), yp = Float64Array.from(yc);
      maxima = new Float64Array(B);
      for (let b = 0; b < B; b++) {
        for (let i = n - 1; i > 0; i--) { const j = rng.below(i + 1); const t = yp[i]; yp[i] = yp[j]; yp[j] = t; }
        let best = 0; for (let c = 0; c < P; c++) { const e = explained(bases[c], yp); if (e > best) best = e; }
        maxima[b] = (n / 2) * Math.log10(tss / Math.max(tss - best, 1e-300 * tss));
      }
      const s = Float64Array.from(maxima).sort(), h = (B - 1) * (1 - alpha), lo = Math.floor(h);
      threshold = s[lo] + (h - lo) * ((s[Math.min(lo + 1, B - 1)]) - s[lo]);
    }
    const scan = pos.map((p, c) => ({ chromosome: p.chrom.name, position: p.x, marker: p.marker === null ? null : (markers ? markers[p.marker] : p.marker + 1), lod: lod[c], ...effects[c] }));
    // the peak of each chromosome
    const peaks = chroms.map(ch => { let best = null; scan.forEach(s => { if (s.chromosome === ch.name && (best === null || s.lod > best.lod)) best = s; });
      if (!best || maxima === null) return best;
      let hits = 1; for (const v of maxima) if (v >= best.lod - 1e-12) hits++;
      return { ...best, genomeWideP: hits / (B + 1), aboveThreshold: best.lod > threshold }; });
    return {
      method: 'haley_knott_regression', cross, mapFunction: 'haldane', step, individuals: n, individualsLeftOut: n0 - n,
      scan, peaks, singleMarker: single,
      permutation: B > 0 ? { permutations: B, seed, alpha, threshold, quantile: 'type_7' } : null,
      notBuilt: ['conditional_thresholds_for_further_qtl'],
    };
  }
  // HK effects: backcross { effect: AB - AA }; F2 { additive, dominance }
  function hkEffects(cols, y, n) {
    const p = cols.length + 1, XtX = Array.from({ length: p }, () => new Float64Array(p)), Xty = new Float64Array(p);
    for (let i = 0; i < n; i++) {
      const r = [1, ...cols.map(c => c[i])];
      for (let a = 0; a < p; a++) { Xty[a] += r[a] * y[i]; for (let b = 0; b < p; b++) XtX[a][b] += r[a] * r[b]; }
    }
    const b = solve(XtX, Xty);
    if (!b) return p === 2 ? { effect: null } : { additive: null, dominance: null };
    return p === 2 ? { effect: b[1] } : { additive: b[1], dominance: b[2] };
  }
  return { qtlScan };
}
// small dense solve by Gaussian elimination with partial pivoting, or null when singular
function solve(A, b) {
  const n = b.length, M = A.map((r, i) => [...r, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    if (!(Math.abs(M[p][c]) > 1e-12 * Math.max(1, Math.abs(M[c][c])))) return null;
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = c + 1; r < n; r++) { const f = M[r][c] / M[c][c]; for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k]; }
  }
  const x = new Array(n);
  for (let r = n - 1; r >= 0; r--) { let s = M[r][n]; for (let k = r + 1; k < n; k++) s -= M[r][k] * x[k]; x[r] = s / M[r][r]; }
  return x;
}
