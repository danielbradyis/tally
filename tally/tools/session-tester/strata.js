/* Tally session tester: stratified tests (job N, 12 November 2026; coverage rows 62 and 63, audit item 6). Sex or a
   block allowed for, without being tested, when the main result is a count, a score, a yes or no, a category or a
   time until: the comparison is made inside each stratum (each combination of the levels of what is allowed for) and
   the strata are added up. Nothing here is in Tally itself (stats.js is used, never changed).
   - cmh2: the Cochran-Mantel-Haenszel test for 2 x 2 tables, the Mantel-Haenszel common odds ratio and the
     Robins-Breslow-Greenland interval (Mantel and Haenszel 1959; Robins, Breslow and Greenland 1986).
   - gcmh: the generalised CMH statistics of Landis, Heyman and Koch 1978 (Int Stat Rev 46:237): "general
     association" (df (rows-1)(columns-1)) and "row mean scores differ" with modified ridit scores (df rows-1), which
     is van Elteren's stratified rank test (van Elteren 1960) and its extension to three or more sides (SAS PROC FREQ
     documentation, CMH statistics; Koch and others 1990).
   - stratLogRank: the log-rank test summed over strata (Peto and Peto 1972; as R survdiff with strata()).
   Checked against statsmodels 0.15.0 and an independent NumPy implementation in test/strata.test.mjs.
   MIT License, Copyright (c) 2026 Daniel Brady. */
(function () {
  'use strict';
  const G = typeof window !== 'undefined' ? window : globalThis;
  const S = G.Stats;
  // Solves M x = b by Gaussian elimination with partial pivoting; null when M is singular (relative pivot 1e-12).
  function solve(M, b) {
    const n = b.length, A = M.map((r, i) => r.slice().concat([b[i]]));
    const scale = Math.max(1e-300, ...M.map(r => Math.max(...r.map(Math.abs))));
    for (let c = 0; c < n; c++) {
      let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
      if (Math.abs(A[p][c]) <= 1e-12 * scale) return null;
      [A[c], A[p]] = [A[p], A[c]];
      for (let r = 0; r < n; r++) if (r !== c) { const f = A[r][c] / A[c][c]; if (f) for (let k = c; k <= n; k++) A[r][k] -= f * A[c][k]; }
    }
    return A.map((r, i) => r[n] / r[i]);
  }
  const quad = (u, V) => { const x = solve(V, u); return x ? u.reduce((a, v, i) => a + v * x[i], 0) : NaN; };
  // A stratum's table: rows are the sides, columns the outcomes (or the distinct values, for scores), all counts.
  /* gcmh(tables, type): tables is a list of r x c tables of counts with the same rows (sides) in every stratum; the
     columns may differ between strata for 'meanscore' (the distinct values found there, in increasing order), and
     must be the same outcomes for 'general'. Strata with fewer than 2 in all add nothing (their variance is 0).
     Returns { ok, Q, df, p, strata (used) }. */
  function gcmh(tables, type) {
    const r = tables[0].length, used = tables.filter(t => sum2(t) >= 2);
    if (r < 2) return { ok: false, message: 'Fewer than two sides.' };
    if (!used.length) return { ok: false, message: 'No stratum holds 2 or more.' };
    if (type === 'general') {
      // an outcome found in no stratum is dropped, so the df counts only the outcomes seen (security review, polish)
      const seen = tables[0][0].map((_, j) => used.some(t => t.some(x => x[j] > 0)));
      if (seen.some(v => !v)) return gcmh(tables.map(t => t.map(x => x.filter((_, j) => seen[j]))), type);
      const c = tables[0][0].length;
      if (c < 2) return { ok: false, message: 'Only one outcome is found, so there is nothing to compare.' };
      const dim = (r - 1) * (c - 1), u = new Array(dim).fill(0), V = Array.from({ length: dim }, () => new Array(dim).fill(0));
      for (const t of used) {
        const N = sum2(t), pr = t.map(x => sumA(x) / N), pc = t[0].map((_, j) => t.reduce((a, x) => a + x[j], 0) / N), k = N * N / (N - 1);
        for (let i = 0; i < r - 1; i++) for (let j = 0; j < c - 1; j++) {
          u[i * (c - 1) + j] += t[i][j] - N * pr[i] * pc[j];
          for (let i2 = 0; i2 < r - 1; i2++) for (let j2 = 0; j2 < c - 1; j2++)
            V[i * (c - 1) + j][i2 * (c - 1) + j2] += k * ((i === i2 ? pr[i] : 0) - pr[i] * pr[i2]) * ((j === j2 ? pc[j] : 0) - pc[j] * pc[j2]);
        }
      }
      const Q = quad(u, V);
      if (!(Q >= 0)) return { ok: false, message: 'The strata hold no information to compare: an outcome or a side occurs only in strata that add nothing (a stratum adds nothing when it has one side or one outcome only).' };
      return { ok: true, Q, df: dim, p: S.chi2Sf(Q, dim), strata: used.length };
    }
    // row mean scores differ, modified ridit scores inside each stratum: van Elteren (two sides) and its extension
    const dim = r - 1, u = new Array(dim).fill(0), V = Array.from({ length: dim }, () => new Array(dim).fill(0));
    for (const t of used) {
      const N = sum2(t), c = t[0].length, pr = t.map(x => sumA(x) / N), nc = t[0].map((_, j) => t.reduce((a, x) => a + x[j], 0));
      let below = 0; const a = nc.map(n => { const s = (below + (n + 1) / 2) / (N + 1); below += n; return s; });
      const mu = a.reduce((s, v, j) => s + v * nc[j] / N, 0), v = a.reduce((s, x, j) => s + (x - mu) ** 2 * nc[j] / N, 0), k = N * N / (N - 1) * v;
      for (let i = 0; i < dim; i++) {
        u[i] += t[i].reduce((s, n, j) => s + a[j] * n, 0) - N * pr[i] * mu;
        for (let i2 = 0; i2 < dim; i2++) V[i][i2] += k * ((i === i2 ? pr[i] : 0) - pr[i] * pr[i2]);
      }
    }
    const Q = quad(u, V);
    if (!(Q >= 0)) return { ok: false, message: 'The strata hold no information to compare: a side or a value occurs only in strata that add nothing (a stratum adds nothing when it has one side or one value only).' };
    return { ok: true, Q, df: dim, p: S.chi2Sf(Q, dim), strata: used.length, u };
  }
  const sumA = a => a.reduce((s, v) => s + v, 0), sum2 = t => t.reduce((s, x) => s + sumA(x), 0);
  /* cmh2(tables): 2 x 2 tables [[a, b], [c, d]] (rows: the side given, then the other; columns: yes, no).
     Returns the CMH chi-square (no continuity correction: agreed by two independent subagents), its p, the Mantel-Haenszel
     common odds ratio and the Robins-Breslow-Greenland 95% interval. */
  function cmh2(tables) {
    const used = tables.filter(t => sum2(t) >= 2);
    if (!used.length) return { ok: false, message: 'No stratum holds 2 or more.' };
    let O = 0, E = 0, Vr = 0, R = 0, Sm = 0, PR = 0, PSQR = 0, QS = 0;
    for (const t of used) {
      const [[a, b], [c, d]] = t, N = a + b + c + d, n1 = a + b, n2 = c + d, m1 = a + c, m2 = b + d;
      O += a; E += n1 * m1 / N; Vr += N > 1 ? n1 * n2 * m1 * m2 / (N * N * (N - 1)) : 0;
      const Rh = a * d / N, Sh = b * c / N, P = (a + d) / N, Q = (b + c) / N;
      R += Rh; Sm += Sh; PR += P * Rh; PSQR += P * Sh + Q * Rh; QS += Q * Sh;
    }
    if (!(Vr > 0)) return { ok: false, message: 'The strata hold no information to compare: an outcome or a side occurs only in strata that add nothing (a stratum adds nothing when it has one side or one outcome only).' };
    const chi2 = (O - E) ** 2 / Vr;
    const or = R > 0 && Sm > 0 ? R / Sm : NaN, se = R > 0 && Sm > 0 ? Math.sqrt(PR / (2 * R * R) + PSQR / (2 * R * Sm) + QS / (2 * Sm * Sm)) : NaN;
    return { ok: true, chi2, df: 1, p: S.chi2Sf(chi2, 1), or, ci: or > 0 ? [or * Math.exp(-1.959963984540054 * se), or * Math.exp(1.959963984540054 * se)] : [NaN, NaN], seLog: se, strata: used.length };
  }
  /* stratLogRank(strata): each stratum is a list of groups (the sides, in the same order), each { times, events }.
     Returns { ok, chi2, df, p, observed, expected } (observed and expected events by side, summed over the strata). */
  function stratLogRank(strata) {
    const k = strata[0].length, U = new Array(k).fill(0), O = new Array(k).fill(0), E = new Array(k).fill(0), V = Array.from({ length: k }, () => new Array(k).fill(0));
    for (const gs of strata) {
      // sorted once and swept from the latest time down, so each stratum costs n log n (security review, polish)
      const all = []; gs.forEach((g, i) => g.times.forEach((t, j) => all.push({ t, e: g.events[j] ? 1 : 0, g: i })));
      all.sort((x, y) => y.t - x.t);
      const at = new Array(k).fill(0), steps = [];
      for (let p = 0; p < all.length;) {
        const t = all[p].t, dg = new Array(k).fill(0);
        for (; p < all.length && all[p].t === t; p++) { at[all[p].g]++; if (all[p].e) dg[all[p].g]++; }
        if (dg.some(Boolean)) steps.push({ at: at.slice(), dg });
      }
      for (const { at: a, dg } of steps) {
        const n = sumA(a), d = sumA(dg);
        for (let i = 0; i < k; i++) {
          O[i] += dg[i]; E[i] += d * a[i] / n; U[i] += dg[i] - d * a[i] / n;
          if (n > 1) for (let j = 0; j < k; j++) V[i][j] += d * (n - d) / (n - 1) * a[i] / n * ((i === j ? 1 : 0) - a[j] / n);
        }
      }
    }
    const u = U.slice(0, k - 1), W = V.slice(0, k - 1).map(r => r.slice(0, k - 1)), chi2 = quad(u, W);
    if (!(chi2 >= 0)) return { ok: false, message: 'No events, or the strata hold no information to compare (a side has events or time at risk only in strata that add nothing).' };
    return { ok: true, chi2, df: k - 1, p: S.chi2Sf(chi2, k - 1), observed: O, expected: E };
  }
  /* Gap 9 (counts over unequal time, area or volume): negative binomial (NB2) regression by maximum likelihood with
     log(exposure) as an offset (Hilbe 2011; Ver Hoef and Boveng 2007), agreed by two independent subagents. The
     variance is mu + alpha mu^2. For a given alpha, beta by iteratively reweighted least squares; alpha by maximising
     the profile log-likelihood over log(alpha) (golden section; the profile maximum is the joint maximum). Standard errors from the observed information of (beta, alpha) together, as
     statsmodels NegativeBinomial. alpha at the lower edge (1e-8) means no extra spread: the model is then Poisson. */
  const LG = x => S.lnGamma(x);
  // Above 50, a count's sums would cost as much as the count itself (security review, round 2), so lnGamma, digamma and
  // trigamma differences are used; at or below 50 the exact finite sums, which do not cancel when r is large.
  const BIG = 50;
  function digamma(x) { let r = 0; while (x < 6) { r -= 1 / x; x += 1; } const f = 1 / (x * x); return r + Math.log(x) - 0.5 / x - f * (1 / 12 - f * (1 / 120 - f * (1 / 252 - f * (1 / 240 - f / 132)))); }
  function trigamma(x) { let r = 0; while (x < 6) { r += 1 / (x * x); x += 1; } const f = 1 / (x * x); return r + 1 / x + f / 2 + f / x * (1 / 6 - f * (1 / 30 - f * (1 / 42 - f / 30))); }
  function nbLogLik(y, mu, a) {
    let ll = 0;
    for (let i = 0; i < y.length; i++) {
      if (a < 1e-10) { ll += y[i] * Math.log(mu[i]) - mu[i] - LG(y[i] + 1); continue; }
      // lnGamma(y + r) - lnGamma(r) as the finite sum of log(r + j), j < y (y is a whole number): no cancellation for large r
      const r = 1 / a; let lg = 0; if (y[i] > BIG) lg = LG(y[i] + r) - LG(r); else for (let j = 0; j < y[i]; j++) lg += Math.log(r + j);
      ll += lg - LG(y[i] + 1) - r * Math.log1p(mu[i] / r) + y[i] * (Math.log(mu[i]) - Math.log(r + mu[i]));
    }
    return ll;
  }
  // beta for a fixed alpha (IRLS, log link, offset); X rows, y counts, off offsets. Returns { beta, mu, ll } or null.
  function nbBeta(X, y, off, a, start) {
    const p = X[0].length; let beta = start ? start.slice() : null;
    if (!beta) { const m = y.reduce((s, v) => s + v, 0) / y.reduce((s, _, i) => s + Math.exp(off[i]), 0); beta = new Array(p).fill(0); beta[0] = Math.log(Math.max(m, 1e-8)); }
    let ll = -Infinity, mu;
    for (let it = 0; it < 200; it++) {
      const eta = X.map((r, i) => off[i] + r.reduce((s, v, j) => s + v * beta[j], 0)); mu = eta.map(Math.exp);
      const w = mu.map(m => m / (1 + a * m)), z = eta.map((e, i) => e - off[i] + (y[i] - mu[i]) / mu[i]);
      const M = Array.from({ length: p }, (_, j) => Array.from({ length: p }, (_, k) => X.reduce((s, r, i) => s + w[i] * r[j] * r[k], 0)));
      const b = Array.from({ length: p }, (_, j) => X.reduce((s, r, i) => s + w[i] * r[j] * z[i], 0));
      const nb = solve(M, b); if (!nb || nb.some(v => !isFinite(v))) return null;
      const delta = Math.max(...nb.map((v, j) => Math.abs(v - beta[j]))); beta = nb;
      if (delta < 1e-11) break;
    }
    mu = X.map((r, i) => Math.exp(off[i] + r.reduce((s, v, j) => s + v * beta[j], 0))); ll = nbLogLik(y, mu, a);
    return { beta, mu, ll };
  }
  function nbFit(X, y, off) {
    const prof = la => { const f = nbBeta(X, y, off, Math.exp(la)); return f ? f.ll : -Infinity; };
    let lo = Math.log(1e-8), hi = Math.log(1e3); const g = (Math.sqrt(5) - 1) / 2;
    let c = hi - g * (hi - lo), d = lo + g * (hi - lo), fc = prof(c), fd = prof(d);
    for (let it = 0; it < 200 && hi - lo > 1e-10; it++) { if (fc > fd) { hi = d; d = c; fd = fc; c = hi - g * (hi - lo); fc = prof(c); } else { lo = c; c = d; fc = fd; d = lo + g * (hi - lo); fd = prof(d); } }
    // the profile is flat as alpha nears zero, so the edge is found by comparison: when the Poisson fit (alpha 0) is as
    // good as the best alpha found, to 1e-9 in the log-likelihood, there is no extra spread and the model is Poisson
    let a = Math.exp((lo + hi) / 2); const p0 = nbBeta(X, y, off, 0), pa = nbBeta(X, y, off, a);
    const edge = !!p0 && (!pa || p0.ll >= pa.ll - 1e-9);
    if (edge) a = 0;
    const f = edge ? p0 : pa; if (!f) return null;
    return Object.assign(f, { alpha: a, poisson: edge });
  }
  // The observed information of (beta, alpha) at the fit, inverted; the beta block gives the standard errors.
  function nbCov(X, y, f) {
    const p = X[0].length, a = f.alpha, n = p + (f.poisson ? 0 : 1), H = Array.from({ length: n }, () => new Array(n).fill(0));
    for (let i = 0; i < y.length; i++) {
      const m = f.mu[i], yy = y[i], den = 1 + a * m, hee = -m * (1 + a * yy) / (den * den);
      for (let j = 0; j < p; j++) for (let k = 0; k < p; k++) H[j][k] += hee * X[i][j] * X[i][k];
      if (!f.poisson) {
        // digamma(y + r) - digamma(r) and trigamma(y + r) - trigamma(r) as finite sums over j < y, as in nbLogLik
        const r = 1 / a; let dg = 0, tg = 0; if (yy > BIG) { dg = digamma(yy + r) - digamma(r); tg = trigamma(yy + r) - trigamma(r); } else for (let j = 0; j < yy; j++) { dg += 1 / (r + j); tg -= 1 / ((r + j) * (r + j)); }
        const lr = dg - Math.log1p(m / r) + (m - yy) / (r + m);
        const lrr = tg + 1 / r - 1 / (r + m) - (m - yy) / ((r + m) * (r + m));
        const haa = lrr / (a ** 4) + lr * 2 / (a ** 3), hea = -(yy - m) * m / (den * den);
        H[p][p] += haa; for (let j = 0; j < p; j++) { H[j][p] += hea * X[i][j]; H[p][j] += hea * X[i][j]; }
      }
    }
    return Array.from({ length: n }, (_, c) => solve(H.map(r => r.map(v => -v)), Array.from({ length: n }, (_, i) => (i === c ? 1 : 0))));
  }
  /* nbCompare(rows): rows { y, exposure, side (0, 1, ...), b: { col: level } }; cols: the terms allowed for. The
     likelihood-ratio test for the sides (each model with its own alpha), the rate ratio of each side against the
     first with a Wald 95% interval. */
  function nbCompare(rows, k, cols) {
    const terms = (cols || []).map(c => ({ col: c, levels: [...new Set(rows.map(o => o.b[c]))].sort() })).filter(t => t.levels.length > 1);
    const z = o => [1, ...terms.flatMap(t => t.levels.slice(1).map(l => (o.b[t.col] === l ? 1 : 0)))];
    const X = rows.map(o => [...z(o), ...Array.from({ length: k - 1 }, (_, j) => (o.side === j + 1 ? 1 : 0))]), Z = rows.map(z);
    const y = rows.map(o => o.y), off = rows.map(o => Math.log(o.exposure));
    if (rows.some(o => !(o.exposure > 0) || !Number.isFinite(o.exposure) || !(o.y >= 0) || Math.round(o.y) !== o.y)) return { ok: false, message: 'Every count must be a whole number of 0 or more, with an exposure above zero.' };
    // security review: the log-likelihood sums over every count, so a huge count would freeze the page
    if (rows.some(o => o.y > 1e6)) return { ok: false, message: 'A count above 1,000,000 is outside what this count model handles here, so no result is given.' };
    // security review: a side with no counts at all carries no rate to compare
    for (let j = 0; j < k; j++) if (!rows.some(o => o.side === j && o.y > 0)) return { ok: false, message: 'Every count on one side is 0, so there is no rate to compare and no result is given.' };
    if (rows.length <= X[0].length + 1) return { ok: false, message: 'Too few values for the count model.' };
    const full = nbFit(X, y, off), red = nbFit(Z, y, off);
    if (!full || !red) return { ok: false, message: 'The count model did not converge on these data, so no result is given.' };
    const lr = Math.max(0, 2 * (full.ll - red.ll)), cov = nbCov(X, y, full), p0 = X[0].length - (k - 1);
    if (cov.some(c => !c)) return { ok: false, message: 'The count model has no estimate of its precision on these data (the information matrix is singular).' };
    if (Array.from({ length: k - 1 }, (_, j) => cov[p0 + j][p0 + j]).some(v => !(v > 0) || !(Math.sqrt(v) < 1e6))) return { ok: false, message: 'The count model has no usable estimate of its precision on these data, so no result is given.' };
    const ratios = Array.from({ length: k - 1 }, (_, j) => { const b = full.beta[p0 + j], se = Math.sqrt(cov[p0 + j][p0 + j]); return { rr: Math.exp(b), ci: [Math.exp(b - 1.959963984540054 * se), Math.exp(b + 1.959963984540054 * se)], se, z: b / se }; });
    return { ok: true, lr, df: k - 1, p: S.chi2Sf(lr, k - 1), ratios, alpha: full.alpha, poisson: full.poisson, llFull: full.ll, llReduced: red.ll, terms: terms.map(t => t.col) };
  }
  /* Gap 8: three or more conditions given in turn, a number. The model with the individual, the period and the
     condition (Jones and Kenward 2014; Senn 2002): F for the condition from the residual sums of squares, the model
     without it against the full model (Type II: adjusted for individual and period). rows: { id, period, cond, y }. */
  function crossoverModel(rows, k) {
    if (!rows.length) return { ok: false, message: 'No individual has a reading under every condition, so the model cannot be fitted.' };   // job J code review, round 12
    const ids = [...new Set(rows.map(r => r.id))], per = [...new Set(rows.map(r => r.period))].sort((a, b) => a - b);
    const dz = (v, lv) => lv.slice(1).map(l => (v === l ? 1 : 0));
    const base = r => [1, ...dz(r.id, ids), ...dz(r.period, per)], X = rows.map(r => [...base(r), ...Array.from({ length: k - 1 }, (_, j) => (r.cond === j + 1 ? 1 : 0))]), Z = rows.map(base), y = rows.map(r => r.y);
    const df2 = rows.length - X[0].length, df1 = k - 1;
    if (df2 < 1) return { ok: false, message: 'Too few readings for the model with the individual, the period and the condition.' };
    const ssf = S.residualSS(X, y), ssr = S.residualSS(Z, y);
    if (ssf === null || ssr === null) return { ok: false, message: 'The model cannot be fitted: the condition cannot be told apart from the individual and the period in these data.' };
    if (!(ssf > 0)) return { ok: false, message: 'The model fits these readings exactly, so there is no spread to test against.' };
    const mse = ssf / df2, F = ((ssr - ssf) / df1) / mse;
    return { ok: true, F, df1, df2, p: S.fSf(F, df1, df2), mse, subjects: ids.length, periods: per.length };
  }
  const api = { gcmh, cmh2, stratLogRank, nbCompare, nbFit, crossoverModel, solve };
  if (typeof window !== 'undefined') window.TrialStrata = api;
  if (typeof globalThis !== 'undefined') globalThis.TrialStrata = api;
})();
