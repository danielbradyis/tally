// Tally repeated-measures MANOVA (profile analysis): each subject is one row with p measurements
// laid out by one or more within-subject factors; between-subject terms follow ../lm models.
// Multivariate tests of every within term and its interactions with the between terms, the
// univariate (split-plot) tests with the Greenhouse-Geisser and Huynh-Feldt corrections, and
// Mauchly's sphericity test. Plain JavaScript, no page, no dependency.
//
// Written from formulas only (no code read from any package):
//   Rencher (2002) Methods of Multivariate Analysis, 2nd ed.: 6.9 (repeated measures, profile
//     analysis), 7.2.3 (sphericity).
//   Johnson and Wichern (2007) Applied Multivariate Statistical Analysis, 6th ed.: 6.4 and 6.8.
//   O'Brien and Kaiser (1985) Psychological Bulletin 97, 316-333 (the multivariate approach).
//   Greenhouse and Geisser (1959); Huynh and Feldt (1976) with Lecoutre's (1991) correction;
//   Mauchly (1940); the chi-square approximation with its second-order term from Anderson (2003) 10.7,
//     written as R's mauchly.test writes it (3 p in place of 3 q, p the number of measurements).
//
// Each within term W has an orthonormal contrast basis P_W (p by q_W, built from sum-to-zero codes
// of the within factors, orthonormalised within the term). The transformed data Y P_W are analysed
// by ./multivariate.mjs manova on the between model: a between term T gives the row T:W. The
// within main effect is the test of the mean of Y P_W: types 1 and 2 test the weighted grand mean
// (H = n m m'), type 3 the intercept of the sum-to-zero model (the unweighted mean of the cell
// means). The between-subject table is the same analysis of the subjects' means (P = 1/sqrt(p)).
// These rules are those of car::Anova with idata and idesign (checked: test/r_mv4.json).

import { designMatrix, RANK_TOL } from '../lm/lm.mjs';
import { createMultivariate } from './multivariate.mjs';
import { crossprod, transpose, mul } from './mat.mjs';

const bad = message => { throw new TypeError('repeated: ' + message); };

export function createRepeated({ la, dist } = {}) {
  if (!la) bad('the linear algebra module is needed');
  const mv = createMultivariate({ la, dist });
  const fSf = (F, d1, d2) => (dist && d1 > 0 && d2 > 0 && Number.isFinite(F) ? dist.fSf(F, d1, d2) : NaN);
  const chi2Sf = (x, df) => (dist && df > 0 && Number.isFinite(x) ? dist.chi2Sf(x, df) : NaN);

  // Sum-to-zero codes for a factor with levels L at each measurement: L - 1 columns.
  const sumCodes = (index, L) => index.map(i => Array.from({ length: L - 1 }, (_, c) => (i === c ? 1 : i === L - 1 ? -1 : 0)));
  // Gram-Schmidt on the columns of A (p by q), twice for accuracy.
  function orthonormal(A) {
    const p = A.length, q = A[0].length, Q = [];
    for (let c = 0; c < q; c++) {
      let v = A.map(r => r[c]);
      for (let pass = 0; pass < 2; pass++) for (const u of Q) { const d = u.reduce((s, x, i) => s + x * v[i], 0); v = v.map((x, i) => x - d * u[i]); }
      const norm = Math.hypot(...v);
      if (!(norm > 1e-10)) bad('the within-subject design is not a complete crossing of its factors');
      Q.push(v.map(x => x / norm));
    }
    return Array.from({ length: p }, (_, i) => Q.map(u => u[i]));
  }
  const trace = M => M.reduce((s, r, i) => s + r[i], 0);

  /**
   * Repeated-measures MANOVA.
   * data: { name: array } with one row per subject.
   * design.responses: the p measurement columns, in any order.
   * design.within: { factor: [level of each response] }: every combination of levels exactly once
   *   (one factor: p levels). design.withinTerms: the within terms (default: the full factorial,
   *   e.g. ['phase', 'hour', 'phase:hour']).
   * design.between: { terms, factors, intercept } as in ../lm (default: no between terms).
   * options.type: 1, 2 (default, as car::Anova) or 3 (sum-to-zero coding of the between terms).
   * options.hotellingLawley as manova.
   * Returns { type, n, p, multivariate: [rows], univariate: [rows], between: [rows], sphericity: [rows] }.
   *   multivariate row: { term, within, between, df (between df), q (within df), s, wilks, pillai,
   *     hotellingLawley, roy } as manova's rows.
   *   univariate row: { term, df1, df2, SS, SSE, F, p, gg: { epsilon, p }, hf: { epsilon (capped at 1),
   *     raw (uncapped), p } }; between row: { term, df1, df2, SS, SSE, F, p }.
   *   sphericity row: { within, W, chi2, df, p } (within terms with q > 1).
   */
  function repeatedMeasures(data, design, options = {}) {
    if (data == null || design == null) bad('data and a design are needed');
    const type = options.type ?? 2;
    if (![1, 2, 3].includes(type)) bad('type must be 1, 2 or 3');
    const responses = design.responses;
    if (!Array.isArray(responses) || responses.length < 2) bad('responses must list at least two measurement columns');
    if (new Set(responses).size !== responses.length) bad('a response is named twice');
    const p = responses.length;
    const within = design.within;
    if (within == null || typeof within !== 'object' || Object.keys(within).length === 0) bad('within must name at least one within-subject factor');
    const wnames = Object.keys(within);
    const windex = {};
    for (const f of wnames) {
      const col = within[f];
      if (!Array.isArray(col) || col.length !== p) bad('the within factor "' + f + '" must give one level per response');
      const levels = Array.from(new Set(col.map(String)));
      if (levels.length < 2) bad('the within factor "' + f + '" has fewer than two levels');
      windex[f] = { L: levels.length, index: col.map(v => levels.indexOf(String(v))) };
    }
    const cells = wnames.reduce((s, f) => s * windex[f].L, 1);
    const seen = new Set(responses.map((_, i) => wnames.map(f => windex[f].index[i]).join(',')));
    if (cells !== p || seen.size !== p) bad('every combination of the within factor levels must occur exactly once');
    // Within terms: full factorial by default, in order of size.
    let wterms = design.withinTerms;
    if (wterms == null) {
      wterms = [];
      for (let mask = 1; mask < 1 << wnames.length; mask++) wterms.push(wnames.filter((_, i) => mask & (1 << i)).join(':'));
      wterms.sort((a, b) => a.split(':').length - b.split(':').length);
    }
    if (!Array.isArray(wterms) || wterms.length === 0) bad('withinTerms must list at least one term');
    // Contrast basis of each within term: products of the sum codes of its factors.
    const basis = wterms.map(label => {
      const fs = String(label).split(':');
      if (fs.some(f => !windex[f]) || new Set(fs).size !== fs.length) bad('the within term "' + label + '" names an unknown or repeated factor');
      let cols = responses.map(() => [1]);
      for (const f of fs) {
        const codes = sumCodes(windex[f].index, windex[f].L);
        cols = cols.map((r, i) => r.flatMap(u => codes[i].map(v => u * v)));
      }
      return { label, P: orthonormal(cols) };
    });
    // Different terms must be orthogonal (true for any complete crossing).
    for (let a = 0; a < basis.length; a++) for (let b = 0; b < a; b++) {
      const C = crossprod(basis[a].P, basis[b].P);
      if (C.some(r => r.some(u => Math.abs(u) > 1e-9))) bad('the within terms "' + basis[a].label + '" and "' + basis[b].label + '" overlap (list each term once)');
    }
    // Responses: finite numbers, one per subject.
    const first = data[responses[0]];
    if (!first || !(first.length >= 1)) bad('the response "' + responses[0] + '" is missing');
    const n = first.length;
    const Y = Array.from({ length: n }, () => new Array(p));
    responses.forEach((name, j) => {
      const col = data[name];
      if (!col || col.length !== n) bad('the response "' + name + '" is missing or differs in length');
      for (let i = 0; i < n; i++) { if (typeof col[i] !== 'number' || !Number.isFinite(col[i])) bad('the response "' + name + '" must be finite numbers (row ' + (i + 1) + ')'); Y[i][j] = col[i]; }
    });
    const between = design.between ?? {};
    if (between.intercept === false) bad('the between model needs its intercept (the within main effects are tests of it)');
    const bterms = between.terms ?? [];
    for (const t of bterms) if (String(t).split(':').some(f => windex[f])) bad('the between term "' + t + '" uses a within factor');
    const work = { ...data };
    const addColumns = (P, tag) => { const Z = mul(Y, P); const names = P[0].map((_, c) => '\u0000' + tag + c); names.forEach((nm, c) => { work[nm] = Z.map(r => r[c]); }); return { Z, names }; };

    // Columns divided by their Euclidean norms (a zero column is left as it is).
    const unitColumns = X => { const k = X[0].length, nr = new Array(k).fill(0); for (const r of X) for (let j = 0; j < k; j++) nr[j] += r[j] * r[j]; return X.map(r => r.map((u, j) => (nr[j] > 0 ? u / Math.sqrt(nr[j]) : u))); };
    // Intercept test of the transformed data Z: H = n m m' (types 1, 2) or the sum-to-zero intercept
    // (type 3). Returns { H, root } with H = root' root, root from the data (no difference of cross-products).
    const meanH = Z => { const q = Z[0].length, m = Array.from({ length: q }, (_, j) => Z.reduce((s, r) => s + r[j], 0) / n), root = [m.map(u => Math.sqrt(n) * u)]; return { H: crossprod(root), root }; };
    function interceptH(Z, Rfull, names) {
      if (type !== 3) return meanH(Z);
      let d;
      try { d = designMatrix({ ...between, terms: bterms, response: names[0], contrasts: 'sum' }, work); } catch (e) { return bad(e.message.replace(/^lm: /, '')); }
      const X0 = d.X.map(r => r.slice(1));
      if (X0[0].length === 0) return meanH(Z);
      // Columns scaled to unit length before the rank decision (the ../linalg rank rule); the
      // residuals do not depend on the column scale, so nothing is transformed back.
      const X0s = unitColumns(X0);
      const R = transpose(Z).map(z => la.lstsq(X0s, z, { tol: RANK_TOL }).residuals);
      const D = transpose(R).map((r, i) => r.map((u, j) => u - Rfull[i][j])); // nested fits: H = D'D
      return { H: crossprod(D), root: mv.mat.rootOf(D) };
    }
    // One analysis: the between model on Y P; rows named by the between term joined to `tag`.
    const warnings = []; // 'near_collinear_accuracy' from any of the MANOVA fits
    function analyse(P, wlabel) {
      const { Z, names } = addColumns(P, wlabel ?? '');
      const fit = mv.manova({ ...between, terms: bterms, responses: names }, work, { type, hotellingLawley: options.hotellingLawley });
      const E = fit.residual.E, v = fit.residual.df, q = P[0].length;
      const H0 = interceptH(Z, fit.residual.residuals, names), factor = fit.residual.factor;
      const join = t => (wlabel == null ? t : t + ':' + wlabel);
      const multi = [], uni = [];
      const add = (term, btm, H, root, df) => {
        const SS = trace(H), SSE = trace(E);
        uni.push({ term, within: wlabel, between: btm, H, df1: df * q, df2: v * q, SS, SSE });
        if (wlabel != null && df > 0) {
          const ev = mv.mat.eigGenData(root, factor).values.slice(0, Math.min(q, df));
          multi.push({ term, within: wlabel, between: btm, df, q, ...fourStats(ev, q, df, v) });
        }
      };
      add(wlabel ?? '(Intercept)', null, H0.H, H0.root, 1);
      for (const r of fit.rows) add(join(r.term), r.term, r.H, r.hRoot, r.df);
      for (const w of fit.warnings) if (!warnings.includes(w)) warnings.push(w);
      return { E, v, q, multi, uni };
    }
    // The four statistics through manova's own code: one-row MANOVA rebuilt from eigenvalues.
    const fourStats = (ev, q, df, v) => mv.fourStatistics(ev, q, df, v, options.hotellingLawley ?? 'pillai-samson');

    const one = responses.map(() => [1 / Math.sqrt(p)]);
    const bres = analyse(one, null);
    const betweenRows = bres.uni.map(u => {
      const F = (u.SS / u.df1) / (u.SSE / u.df2);
      return { term: u.term, df1: u.df1, df2: u.df2, SS: u.SS, SSE: u.SSE, F: u.df1 > 0 ? F : NaN, p: fSf(F, u.df1, u.df2) };
    });
    const multivariate = [], univariate = [], sphericity = [];
    for (const { label, P } of basis) {
      const r = analyse(P, label), q = r.q, v = r.v;
      multivariate.push(...r.multi);
      // Sphericity of the orthonormal contrasts: epsilons and Mauchly's test from E.
      let gg = 1, hfRaw = 1;
      if (q > 1) {
        const E2 = crossprod(r.E, r.E), tr = trace(r.E);
        gg = tr * tr / (q * trace(E2));
        hfRaw = ((v + 1) * q * gg - 2) / (q * (v - q * gg));
        const L = mv.mat.chol(r.E);
        let logDet = 0;
        for (let j = 0; j < q; j++) logDet += 2 * Math.log(L[j][j]);
        const logW = logDet - q * Math.log(tr / q), df = q * (q + 1) / 2 - 1;
        // Anderson (2003) 10.7: z = -v rho log W, P(z > x) = P(chi2_f > x) + omega2 (P(chi2_f+4 > x) - P(chi2_f > x)).
        // omega2 as R's mauchly.test and car write it: 3 p, p the number of measurements, where Anderson has 3 q
        // (stats-finish-1, 30 Nov 2026: neither is closer to the exact null, so Tally agrees with R and with rmanova).
        const rho = 1 - (2 * q * q + q + 2) / (6 * q * v), chi2 = -v * rho * logW;
        const omega2 = (q + 2) * (q - 1) * (q - 2) * (2 * q ** 3 + 6 * q * q + 3 * p + 2) / (288 * q * q * v * v * rho * rho);
        const p0 = chi2Sf(chi2, df);
        sphericity.push({ within: label, W: Math.exp(logW), chi2, df, p: p0 + omega2 * (chi2Sf(chi2, df + 4) - p0) });
      }
      const hf = Math.min(hfRaw, 1);
      for (const u of r.uni) {
        if (u.df1 === 0) { univariate.push({ term: u.term, within: label, between: u.between, df1: 0, df2: u.df2, SS: u.SS, SSE: u.SSE, F: NaN, p: NaN, gg: { epsilon: gg, p: NaN }, hf: { epsilon: hf, raw: hfRaw, p: NaN } }); continue; }
        const F = (u.SS / u.df1) / (u.SSE / u.df2);
        univariate.push({
          term: u.term, within: label, between: u.between, df1: u.df1, df2: u.df2, SS: u.SS, SSE: u.SSE, F, p: fSf(F, u.df1, u.df2),
          gg: { epsilon: gg, p: fSf(F, gg * u.df1, gg * u.df2) }, hf: { epsilon: hf, raw: hfRaw, p: fSf(F, hf * u.df1, hf * u.df2) },
        });
      }
    }
    return { type, n, p, withinTerms: wterms.slice(), multivariate, univariate, between: betweenRows, sphericity, warnings };
  }

  return Object.freeze({ repeatedMeasures });
}
