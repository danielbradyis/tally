// Helper of offset.test.mjs (job mixed-offset): every number a fit returns, and the comparison of a fit on
// moved data (y' = a + b y, a covariate x' = x + shift) with the fit on the data as they were, mapped forward.
// The model is the same model in other units, so every number must agree after the mapping:
//   coefficients  beta' = b M beta + a e0 (M: intercept' = intercept - shift x slope), covariances b^2 M V M'
//   variances     Sigma' = b^2 A Sigma A' (A as M, on the random intercept and slope), sigma'^2 = b^2 sigma^2
//   criterion     + 2 (n - p) log b for REML, + 2 n log b for ML; BLUPs b A u; fitted a + b f; residuals b r
// Tolerance 1e-9 relative. A number that sits on the offset (intercept, fitted values) is held to 1e-9 of its
// own SE or of the residual SD, plus 2^-50 |a| (a few last places of a double of that size: nothing can do better).
export const REL = 1e-9;

export function collect(mixed, model, data, { profile = false } = {}) {
  const f = mixed.fit(model, data);
  if (!f.ok) return { ok: false, reason: f.reason };
  const reml = f.method === 'REML', unit = j => f.names.map((_, i) => (i === j ? 1 : 0));
  const out = {
    ok: true, method: f.method, names: f.names, n: f.n, p: f.p, npar: f.npar, dfResidual: f.dfResidual, algebra: f.size.algebra,
    coefficients: f.coefficients, se: f.se, vcov: f.vcov, seAdj: f.seAdj, vcovAdj: f.vcovAdj, sigma2: f.sigma2, sigma: f.sigma,
    criterion: f.criterion, logLik: f.logLik, aic: f.aic, bic: f.bic, fitted: f.fitted, residuals: f.residuals, singular: f.singular,
    varcomp: f.varcomp.map(v => ({ label: v.label, effects: v.effects, levels: v.levels, cov: v.cov, sd: v.sd, corr: v.corr, theta: v.theta, zeroVariance: v.zeroVariance, singular: v.singular })),
    tests: f.tests, ranef: mixed.ranef(f),
    anova: reml ? mixed.anova(f) : null, sat: reml ? f.names.map((_, j) => mixed.test(f, [unit(j)], { df: 'satterthwaite' })) : null,
  };
  if (profile) out.profile = mixed.profile(f);
  return out;
}

const tmul = (A, B) => A.map(r => B[0].map((_, j) => r.reduce((s, v, k) => s + v * B[k][j], 0)));
const tt = A => A[0].map((_, j) => A.map(r => r[j]));
const ident = n => Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => (i === j ? 1 : 0)));

// Misses of got (fit on the moved data) against base (fit on the data as they were) under tr = { a, b, xs: { column: shift } }.
export function misses(got, base, tr, { profileRel = 1e-6 } = {}) {
  const out = [], a = tr.a || 0, b = tr.b == null ? 1 : tr.b, xs = tr.xs || {}, moved = Object.keys(xs).length > 0, loc = Math.abs(a) * 2 ** -50;
  const near = (name, g, w, floor = 0, extra = 0, rel = REL) => {
    if (w === null || w === undefined || (typeof w === 'number' && Number.isNaN(w))) { if (!(g === w || (Number.isNaN(g) && Number.isNaN(w)))) out.push(`${name}: got ${g}, expected ${w}`); return; }
    if (!(Number.isFinite(g) && Math.abs(g - w) <= rel * Math.max(Math.abs(w), floor) + extra)) out.push(`${name}: got ${g}, expected ${w} (difference ${Math.abs(g - w).toExponential(2)})`);
  };
  const same = (name, g, w) => { if (JSON.stringify(g) !== JSON.stringify(w)) out.push(`${name}: got ${JSON.stringify(g)}, expected ${JSON.stringify(w)}`); };
  if (!got.ok || !base.ok) { out.push(`no fit: moved ${got.ok ? 'ok' : got.reason}, as they were ${base.ok ? 'ok' : base.reason}`); return out; }
  for (const k of ['method', 'names', 'n', 'p', 'npar', 'dfResidual', 'algebra', 'singular']) same(k, got[k], base[k]);
  const names = base.names, P = names.length, i0 = names.indexOf('(Intercept)');
  // a column that holds the moved covariate once (x, or f2:x) gives -shift times its coefficient to the column without it
  const M = ident(P); names.forEach((nm, j) => { for (const [xn, sh] of Object.entries(xs)) { const parts = nm.split(':'); if (parts.filter(q => q === xn).length !== 1) continue; const rest = parts.filter(q => q !== xn).join(':'), row = rest === '' ? i0 : names.indexOf(rest); if (row >= 0) M[row][j] = -sh; } });
  const mixedRow = M.map((r, j) => r.some((v, k) => k !== j && v !== 0)); // its hypothesis is another one once the covariate is moved
  const sigmaW = b * base.sigma;
  // fixed effects
  const mapV = V => (V ? tmul(tmul(M, V), tt(M)).map(r => r.map(v => v * b * b)) : null);
  const coefW = M.map((r, i) => b * r.reduce((s, v, j) => s + v * base.coefficients[j], 0) + (i === i0 ? a : 0));
  for (const [vk, sk] of [['vcov', 'se'], ['vcovAdj', 'seAdj']]) {
    const W = mapV(base[vk]);
    if (!W) { same(vk, got[vk], null); same(sk, got[sk], null); continue; }
    if (!got[vk] || !got[sk]) { out.push(`${vk}: got none, expected a matrix`); continue; }
    W.forEach((r, i) => { near(`${sk}[${i}]`, got[sk][i], Math.sqrt(W[i][i])); r.forEach((v, j) => near(`${vk}[${i}][${j}]`, got[vk][i][j], v, Math.sqrt(W[i][i] * W[j][j]))); });
  }
  const seW = mapV(base.vcov).map((r, i) => Math.sqrt(r[i]));
  // the intercept with the offset taken off both sides, so that 1e-9 is of the intercept as it was, not of the offset
  coefW.forEach((w, i) => near(`coefficients[${i}] ${names[i]}`, got.coefficients[i] - (i === i0 ? a : 0), w - (i === i0 ? a : 0), seW[i], i === i0 ? loc : 0));
  // variances
  near('sigma2', got.sigma2, b * b * base.sigma2); near('sigma', got.sigma, sigmaW);
  const dof = base.method === 'REML' ? base.n - base.p : base.n, shiftC = 2 * dof * Math.log(b);
  near('criterion', got.criterion, base.criterion + shiftC, 1); near('logLik', got.logLik, base.logLik - shiftC / 2, 1);
  if (base.aic !== undefined) { near('aic', got.aic, base.aic + shiftC, 1); near('bic', got.bic, base.bic + shiftC, 1); }
  const As = base.varcomp.map(v => { const A = ident(v.effects.length), e0 = v.effects.indexOf('(Intercept)'); v.effects.forEach((nm, e) => { if (xs[nm] && e0 >= 0) A[e0][e] = -xs[nm]; }); return { A, e0, moved: v.effects.some(nm => xs[nm]) }; });
  base.varcomp.forEach((v, k) => {
    const g = got.varcomp[k], { A, moved: mv } = As[k], W = tmul(tmul(A, v.cov), tt(A)).map(r => r.map(x => x * b * b));
    for (const key of ['label', 'effects', 'levels', 'zeroVariance', 'singular']) same(`varcomp[${k}].${key}`, g[key], v[key]);
    W.forEach((r, i) => {
      const sd = Math.sqrt(Math.max(0, W[i][i])); near(`varcomp[${k}].sd[${i}]`, g.sd[i], sd);
      r.forEach((x, j) => {
        const sj = Math.sqrt(Math.max(0, W[j][j])); near(`varcomp[${k}].cov[${i}][${j}]`, g.cov[i][j], x, sd * sj);
        near(`varcomp[${k}].corr[${i}][${j}]`, g.corr[i][j], sd > 0 && sj > 0 ? x / (sd * sj) : NaN, 1);
        if (!mv) near(`varcomp[${k}].theta[${i}][${j}]`, g.theta[i][j], v.theta[i][j], 1);
      });
    });
  });
  // fitted values, residuals
  base.fitted.forEach((f, i) => { near(`fitted[${i}]`, got.fitted[i] - a, b * f, sigmaW, loc); near(`residuals[${i}]`, got.residuals[i], b * base.residuals[i], sigmaW); });
  // one row per coefficient: estimate, SE, limits always; t, df and P where the hypothesis is the same one
  base.tests.forEach((t, j) => {
    const g = got.tests[j], isInt = j === i0, sameH = !mixedRow[j] && (!isInt || a === 0);
    same(`tests[${j}].ok`, g.ok, t.ok); if (!t.ok) { same(`tests[${j}].reason`, g.reason, t.reason); return; }
    same(`tests[${j}].method`, g.method, t.method);
    const seJ = Math.sqrt(mapV(t.method === 'kenward-roger' ? base.vcovAdj : base.vcov)[j][j]);
    near(`tests[${j}].se`, g.se, seJ);
    near(`tests[${j}].estimate`, g.estimate - (isInt ? a : 0), coefW[j] - (isInt ? a : 0), seJ, isInt ? loc : 0);
    if (!mixedRow[j]) { near(`tests[${j}].df`, g.df, t.df); const half = b * (t.upper - t.lower) / 2; near(`tests[${j}].lower`, g.lower - (isInt ? a : 0), coefW[j] - (isInt ? a : 0) - half, seJ, isInt ? loc : 0); near(`tests[${j}].upper`, g.upper - (isInt ? a : 0), coefW[j] - (isInt ? a : 0) + half, seJ, isInt ? loc : 0); }
    if (sameH) { near(`tests[${j}].t`, g.t, t.t, 1); near(`tests[${j}].p`, g.p, t.p, 1e-12); }
  });
  // Satterthwaite rows: whatever the units, F is (estimate / SE)^2, the intercept's included (it tests intercept = 0)
  if (base.sat) base.sat.forEach((t, j) => {
    const g = got.sat[j], sameH = !mixedRow[j] && (j !== i0 || a === 0);
    same(`sat[${j}].ok`, g.ok, t.ok); if (!t.ok || !g.ok) return;
    near(`sat[${j}].F = (estimate / SE)^2`, g.F, (got.coefficients[j] / got.se[j]) ** 2, 1e-12);
    if (!mixedRow[j]) near(`sat[${j}].ddf`, g.ddf, t.ddf);
    if (sameH) { near(`sat[${j}].F`, g.F, t.F, 1e-12); near(`sat[${j}].p`, g.p, t.p, 1e-12); }
  });
  if (base.anova) base.anova.forEach((t, j) => {
    const g = got.anova[j]; same(`anova[${j}].term`, g.term, t.term); same(`anova[${j}].ok`, g.ok, t.ok); if (!t.ok) return;
    // a term below an interaction with the moved covariate (f under f:x) is the effect at covariate 0: another hypothesis
    const key = l => l.split(':').sort().join(':');
    if (Object.keys(xs).some(xn => base.anova.some(o => key(o.term) === key(t.term + ':' + xn)))) return;
    same(`anova[${j}].method`, g.method, t.method); near(`anova[${j}].F`, g.F, t.F, 1e-12); near(`anova[${j}].ddf`, g.ddf, t.ddf); near(`anova[${j}].p`, g.p, t.p, 1e-12);
  });
  // BLUPs and their SDs
  base.ranef.forEach((r, k) => {
    const g = got.ranef[k], { A, e0, moved: mv } = As[k];
    same(`ranef[${k}].levels`, g.levels, r.levels);
    const W = r.values.map(u => A.map(row => b * row.reduce((s, v, j) => s + v * u[j], 0)));
    const top = r.effects.map((_, e) => Math.max(...W.map(u => Math.abs(u[e]))));
    W.forEach((u, l) => u.forEach((w, e) => {
      near(`ranef[${k}].values[${l}][${e}]`, g.values[l][e], w, top[e]);
      if (mv && e === e0) return;
      near(`ranef[${k}].condSd[${l}][${e}]`, g.condSd[l][e], b * r.condSd[l][e]); near(`ranef[${k}].predSd[${l}][${e}]`, g.predSd[l][e], b * r.predSd[l][e]);
    }));
  });
  if (base.profile) base.profile.forEach((pr, i) => {
    const g = got.profile[i], k = pr.term;
    for (const key of ['term', 'label', 'effect', 'level', 'criterion', 'lowerAtZero', 'upperUnbounded']) same(`profile[${i}].${key}`, g[key], pr[key]);
    if (k !== null && As[k].moved && As[k].e0 >= 0 && pr.effect === '(Intercept)') return; // another quantity once the covariate is moved
    for (const key of ['sd', 'sdLower', 'sdUpper']) { if (Number.isFinite(pr[key])) near(`profile[${i}].${key}`, g[key], b * pr[key], 0, 0, profileRel); else same(`profile[${i}].${key}`, g[key], pr[key]); }
    for (const key of ['variance', 'lower', 'upper']) { if (Number.isFinite(pr[key])) near(`profile[${i}].${key}`, g[key], b * b * pr[key], 0, 0, profileRel); else same(`profile[${i}].${key}`, g[key], pr[key]); }
  });
  return out;
}

// Largest relative difference between two collected fits (same data, two versions of the code), for the job report.
export function largestChange(x, y, path = '', worst = { rel: 0, at: '' }) {
  if (typeof x === 'number' && typeof y === 'number') {
    if (Number.isFinite(x) && Number.isFinite(y)) { const d = Math.abs(x - y) / Math.max(Math.abs(x), Math.abs(y), 1e-300); if (x !== y && d > worst.rel) { worst.rel = d; worst.at = `${path}: ${x} -> ${y}`; } }
    return worst;
  }
  if (x && y && typeof x === 'object') for (const k of Object.keys(x)) largestChange(x[k], y[k], path + '.' + k, worst);
  return worst;
}
