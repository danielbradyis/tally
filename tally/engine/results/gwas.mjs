// Tally engine, results: genome-wide association by a mixed model (catalogue row 19.9, part; statistics batch 13, 8 Dec 2026).
// Plain JavaScript. MIT, Copyright (c) 2026 Daniel Brady.
//
//   createGwas({ dist }).gwas({ genotypes, phenotype, covariates, chromosome, markers, individuals }, { loco, threshold, kinship })
//
// Model: y = X b + x_j beta_j + g + e, g ~ N(0, K sigma_g^2), e ~ N(0, I sigma_e^2); X is the intercept and the covariates
// (for example principal components from genotype_pca). EMMAX (Kang et al. 2010, Nat Genet 42: 348-354): the variance
// components are estimated once, under the null (no marker), by REML (grm.mjs remlDelta, the EMMA spectral form), then each
// marker is tested by generalised least squares with V = K + delta I held fixed: y, X and x_j are whitened by the Cholesky
// factor of V and beta_j is tested by t on n - p - 1 df with the residual scale re-estimated (the EMMAX F test, F = t^2).
// K: VanRaden (2008) method 1 over the individuals analysed, with their own allele frequencies; markers whose typed genotypes
// are all the same among them are not tested (null) and left out of K. Missing genotypes: set to 2p (the same mean imputation as K).
// Leave one chromosome out (options.loco, default true when `chromosome` is given; Yang et al. 2014, Nat Genet 46: 100-106):
// markers on chromosome c are tested against K built from the markers on the other chromosomes (scaled by their own
// sum 2p(1 - p)), with delta from the REML fit on the full K (the EMMAX once-only estimate; GCTA re-fits per chromosome).
// Genomic control lambda (Devlin and Roeder 1999): median of the 1-df chi-square equivalents of the P values (chi^2 =
// z(P/2)^2) / 0.4549364; reported with the number of individuals and markers, and the caveat that with many individuals a
// polygenic trait inflates lambda without any confounding (Yang et al. 2011). options.threshold: the genome-wide P
// threshold, default 5e-8 (common variants, European-ancestry designs; Fadista et al. 2016); give a stricter one for rare
// variants, sequence data or African-ancestry samples.
// options.kinship false: no kinship term (V = I), ordinary least squares with the covariates, for designs where the mixed
// model is unsuitable (ascertained case-control samples, no relatives): give principal components (genotype_pca) as covariates.
// Individuals without a phenotype (null) or with any covariate missing are left out of everything.
//
// Refusals: genotypes_missing, bad_genotypes, bad_genotype, too_few_loci, bad_individuals, duplicate_individuals,
// bad_markers, duplicate_markers, phenotype_missing, bad_phenotype, bad_covariates, too_few_individuals, phenotype_no_spread,
// covariates_collinear, bad_chromosome, loco_needs_two_chromosomes, chromosome_needed, bad_loco, bad_kinship, loco_needs_kinship, bad_threshold,
// no_marker_varies, not_positive_definite, reml_failed, too_large.
import { refuse, plain, isList, fin, leastSquares } from './sbkit.mjs';
import { readGenotypes, readNames, isMissing, cholesky } from './sb10kit.mjs';
import { remlDelta } from './grm.mjs';

const MAX_N = 2000, MAX_COV = 20, MAX_CHROM = 200, MAX_WORK = 2.5e9, CHI_MEDIAN = 0.454936423119572;

export function createGwas({ dist }) {
  function gwas(input, options = {}) {
    const id = 'gwas_mixed_model', q = plain(input) ? input : {}, o = plain(options) ? options : {};
    const threshold = o.threshold === undefined ? 5e-8 : o.threshold;
    if (!(fin(threshold) && threshold > 0 && threshold < 0.05)) return refuse(id, 'bad_threshold');
    if (o.loco !== undefined && typeof o.loco !== 'boolean') return refuse(id, 'bad_loco');
    if (o.kinship !== undefined && typeof o.kinship !== 'boolean') return refuse(id, 'bad_kinship');
    const kin = o.kinship !== false;
    if (!kin && o.loco === true) return refuse(id, 'loco_needs_kinship');
    const g = readGenotypes(id, q.genotypes, { minRows: 2, maxCells: 2e7 }); if (g.ok === false) return g;
    const { G, n, m } = g;
    let names = null, markers = null;
    if (q.individuals !== undefined) { const r = readNames(id, q.individuals, n, 'individuals'); if (r.ok === false) return r; names = r.names; }
    if (q.markers !== undefined) { const r = readNames(id, q.markers, m, 'markers'); if (r.ok === false) return r; markers = r.names; }
    // chromosomes: one label (a string or a whole number) per marker
    let chrom = null, chromList = [];
    if (q.chromosome !== undefined) {
      if (!isList(q.chromosome) || q.chromosome.length !== m) return refuse(id, 'bad_chromosome', { needed: m });
      const index = new Map(); chrom = new Int32Array(m);
      for (let j = 0; j < m; j++) {
        const c = q.chromosome[j];
        if (!((typeof c === 'string' && c.length > 0 && c.length <= 50 && c !== '__proto__') || (Number.isInteger(c) && c >= 0 && c < 1e6))) return refuse(id, 'bad_chromosome', { marker: j + 1 });
        const key = typeof c + ':' + c;
        if (!index.has(key)) { if (index.size >= MAX_CHROM) return refuse(id, 'too_large', { chromosomes: index.size + 1, max: MAX_CHROM }); index.set(key, index.size); chromList.push(c); }
        chrom[j] = index.get(key);
      }
    }
    const loco = kin && (o.loco === undefined ? chrom !== null : o.loco);
    if (loco && chrom === null) return refuse(id, 'chromosome_needed');
    if (loco && chromList.length < 2) return refuse(id, 'loco_needs_two_chromosomes');
    // phenotype and covariates
    const y = q.phenotype;
    if (!isList(y)) return refuse(id, 'phenotype_missing');
    if (y.length !== n) return refuse(id, 'bad_phenotype', { needed: n });
    let C = null, nc = 0;
    if (q.covariates !== undefined) {
      if (!isList(q.covariates) || q.covariates.length !== n || !isList(q.covariates[0])) return refuse(id, 'bad_covariates', { needed: n });
      nc = q.covariates[0].length;
      if (nc < 1 || nc > MAX_COV) return refuse(id, 'bad_covariates', { min: 1, max: MAX_COV });
      C = q.covariates;
    }
    const use = [];
    for (let i = 0; i < n; i++) {
      const v = y[i]; if (isMissing(v)) continue;
      if (!fin(v) || Math.abs(v) > 1e100) return refuse(id, 'bad_phenotype', { row: i + 1 });
      if (C) { const r = C[i]; if (!isList(r) || r.length !== nc) return refuse(id, 'bad_covariates', { row: i + 1 });
        let miss = false; for (const c of r) { if (isMissing(c)) { miss = true; break; } if (!fin(c) || Math.abs(c) > 1e100) return refuse(id, 'bad_covariates', { row: i + 1 }); }
        if (miss) continue; }
      use.push(i);
    }
    const nt = use.length, p = 1 + nc;
    if (nt < Math.max(10, p + 5)) return refuse(id, 'too_few_individuals', { min: Math.max(10, p + 5) });
    if (nt > MAX_N) return refuse(id, 'too_large', { individuals: nt, max: MAX_N });
    const yt = Float64Array.from(use, i => y[i]);
    let ym = 0; for (const v of yt) ym += v; ym /= nt;
    let ss = 0; for (const v of yt) ss += (v - ym) ** 2;
    if (!(ss > 1e-24 * Math.max(1, ym * ym) * nt)) return refuse(id, 'phenotype_no_spread');
    const X = use.map(i => (C ? [1, ...Array.from(C[i])] : [1]));
    // allele frequencies among the individuals analysed
    const af = new Float64Array(m), keep = [];
    for (let j = 0; j < m; j++) {
      let s = 0, c = 0, first = NaN, varies = false;
      for (const i of use) { const v = G[i][j]; if (!Number.isNaN(v)) { s += v; c++; if (Number.isNaN(first)) first = v; else if (v !== first) varies = true; } }
      af[j] = c ? s / (2 * c) : NaN; if (varies) keep.push(j);
    }
    if (!keep.length) return refuse(id, 'no_marker_varies');
    const mk = keep.length, nG = loco ? chromList.length : 1;
    // work: K (and the per-chromosome parts) nt^2 mk, REML eigen 9 nt^3, one Cholesky nt^3 / 3 per chromosome, nt^2 / 2 per marker
    const work = !kin ? mk * (nt * nt / 2 + nt * (p + 1) * 2) : nt * nt * mk * (loco ? 1 : 0.5) + 9 * nt ** 3 + nG * nt ** 3 / 3 + mk * (nt * nt / 2 + nt * (p + 1) * 2);
    if (work > MAX_WORK) return refuse(id, 'too_large', { work, max: MAX_WORK });
    // centred genotypes by marker (columns), missing as 0
    const Z = keep.map(j => { const z = new Float64Array(nt), c = 2 * af[j]; for (let t = 0; t < nt; t++) { const v = G[use[t]][j]; z[t] = Number.isNaN(v) ? 0 : v - c; } return z; });
    const crossInto = (Knum, cols) => { for (const z of cols) for (let i = 0; i < nt; i++) { const zi = z[i]; if (zi === 0) continue; const Ki = Knum[i]; for (let k = 0; k <= i; k++) Ki[k] += zi * z[k]; } };
    const fill = (Knum, sc) => { for (let i = 0; i < nt; i++) for (let k = 0; k <= i; k++) Knum[k][i] = (Knum[i][k] /= sc); return Knum; };
    const newMat = () => Array.from({ length: nt }, () => new Float64Array(nt));
    let scale = 0; for (const j of keep) scale += 2 * af[j] * (1 - af[j]);
    if (leastSquares(X, Array.from(yt)).rank < p) return refuse(id, 'covariates_collinear');
    let Knum = null, K = null, reml = null, delta = 0;
    if (kin) {
      Knum = newMat(); crossInto(Knum, Z);
      K = fill(Knum.map(r => Float64Array.from(r)), scale);
      reml = remlDelta(K, yt, X);
      if (!reml) return refuse(id, 'reml_failed');
      delta = reml.delta;
    }
    // per group of markers (all, or one chromosome): Cholesky of V, whiten, test
    const out = new Array(m).fill(null);
    const groups = loco ? chromList.map(() => []) : [[]];
    keep.forEach((j, t) => groups[loco ? chrom[j] : 0].push([j, t]));
    for (let gi = 0; gi < groups.length; gi++) {
      const grp = groups[gi]; if (!grp.length) continue;
      let V;
      if (loco) {   // K without this chromosome, built in place: (Knum - its own part) / its own scale, then + delta I
        V = newMat(); crossInto(V, grp.map(([, t]) => Z[t]));
        let sc = scale; for (const [j] of grp) sc -= 2 * af[j] * (1 - af[j]);
        if (!(sc > 1e-12 * scale)) return refuse(id, 'loco_needs_two_chromosomes');
        for (let i = 0; i < nt; i++) for (let k = 0; k <= i; k++) V[i][k] = V[k][i] = (Knum[i][k] - V[i][k]) / sc + (i === k ? delta : 0);
      } else if (kin) V = K.map((r, i) => { const s = Float64Array.from(r); s[i] += delta; return s; });
      else V = Array.from({ length: nt }, (_, i) => { const s = new Float64Array(nt); s[i] = 1; return s; });
      const L = cholesky(V); if (!L) return refuse(id, 'not_positive_definite');
      const fwd = b => { const z = new Float64Array(nt); for (let i = 0; i < nt; i++) { let s = b[i]; const Li = L[i]; for (let k = 0; k < i; k++) s -= Li[k] * z[k]; z[i] = s / Li[i]; } return z; };
      // orthonormal basis of the whitened X; residuals of whitened y on it
      const Qw = [];
      for (let a = 0; a < p; a++) {
        const v = fwd(Float64Array.from(X, r => r[a])); let s0 = 0; for (const t of v) s0 += t * t; s0 = Math.sqrt(s0);
        for (let pass = 0; pass < 2; pass++) for (const qq of Qw) { let d = 0; for (let i = 0; i < nt; i++) d += qq[i] * v[i]; for (let i = 0; i < nt; i++) v[i] -= d * qq[i]; }
        let s = 0; for (const t of v) s += t * t; s = Math.sqrt(s);
        if (!(s > 1e-9 * s0)) return refuse(id, 'covariates_collinear');
        for (let i = 0; i < nt; i++) v[i] /= s; Qw.push(v);
      }
      const resid = v => { for (let pass = 0; pass < 2; pass++) for (const qq of Qw) { let d = 0; for (let i = 0; i < nt; i++) d += qq[i] * v[i]; for (let i = 0; i < nt; i++) v[i] -= d * qq[i]; } return v; };
      const ry = resid(fwd(yt)); let ryy = 0; for (const t of ry) ryy += t * t;
      const df = nt - p - 1;
      for (const [j, t] of grp) {
        const xw = fwd(Z[t]); let x0 = 0; for (const v of xw) x0 += v * v;
        const rx = resid(xw); let rxx = 0, rxy = 0; for (let i = 0; i < nt; i++) { rxx += rx[i] * rx[i]; rxy += rx[i] * ry[i]; }
        if (!(rxx > 1e-10 * x0)) { out[j] = { tested: false, reason: 'collinear_with_covariates' }; continue; }
        const beta = rxy / rxx, rss = Math.max(ryy - beta * rxy, 0), se = Math.sqrt(rss / df / rxx), tt = beta / se, pv = dist.tTwoSided(tt, df);
        out[j] = { tested: true, beta, se, t: tt, p: pv };
      }
    }
    const res = out.map((r, j) => ({ marker: markers ? markers[j] : j + 1, ...(chrom ? { chromosome: chromList[chrom[j]] } : {}), alleleFrequency: Number.isNaN(af[j]) ? null : af[j],
      ...(r && r.tested ? { beta: r.beta, se: r.se, t: r.t, p: r.p } : { beta: null, se: null, t: null, p: null, notTested: r ? r.reason : 'no_variation' }) }));
    const chis = [];
    for (const r of out) if (r && r.tested) { const z = r.p > 1e-300 ? dist.normInv(r.p / 2) : null; chis.push(z === null || !Number.isFinite(z) ? r.t * r.t : z * z); }
    chis.sort((a, b) => a - b);
    const k = chis.length, med = k ? (k % 2 ? chis[(k - 1) / 2] : (chis[k / 2 - 1] + chis[k / 2]) / 2) : null;
    const significant = res.filter(r => r.p !== null && r.p < threshold).map(r => r.marker);
    return {
      method: kin ? 'emmax_reml_gls' : 'least_squares_with_covariates', kinship: kin ? 'vanraden_2008_method_1' : null, loco, individuals: nt, individualsLeftOut: n - nt,
      individualNames: names ? use.map(i => names[i]) : null, markersTested: k, markersNotTested: m - k,
      variance: kin ? { sigmaG2: reml.sigmaG2, sigmaE2: reml.sigmaE2, h2: reml.h2, delta } : null, fixedEffects: p, df: nt - p - 1,
      lambda: k ? med / CHI_MEDIAN : null, lambdaNote: 'lambda_inflated_by_polygenicity_in_large_samples', threshold, significant,
      results: res, warnings: reml && reml.atBoundary ? [reml.atBoundary] : [],
    };
  }
  return { gwas };
}
