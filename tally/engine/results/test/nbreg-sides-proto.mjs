// WIP prototype, job engine-nbreg-sides S3: candidate side tests on nbreg data (cur = shipped; sd3 = HC3 sandwich Wald, t on a per-side Satterthwaite df; c3g = theta per side, 2 se down when under 1, Pearson-scaled F on n - p - K; max_* / mx_* = the larger P). Not part of npm test.
// node test/nbreg-sides-proto.mjs <cells JSON> <reps> <seed>; MIT, Copyright (c) 2026 Daniel Brady.
const ROOT = new URL('../../', import.meta.url).href;
const { load } = await import(ROOT + 'results/groups.mjs');
const { loadDist } = await import(ROOT + 'lm/boost-dist.mjs');
const { loadLinalg } = await import(ROOT + 'linalg/linalg.mjs');
const { createGlm } = await import(ROOT + 'glm/glm.mjs');
const fs = await import('node:fs');
const NK = await import('./nbreg-sides-nbk.mjs');
const G = await load(), dist = await loadDist();
const la = await loadLinalg(fs.readFileSync(new URL('linalg/pkg/tally_linalg.wasm', ROOT)));
const glm = createGlm({ la, dist });
function rng(seed) { let a = seed >>> 0; const u = () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const norm = () => { let x, y, s; do { x = 2 * u() - 1; y = 2 * u() - 1; s = x * x + y * y; } while (s >= 1 || s === 0); return x * Math.sqrt(-2 * Math.log(s) / s); };
  const gamma = k => { if (k < 1) return gamma(k + 1) * Math.pow(u() || 1e-300, 1 / k); const d = k - 1 / 3, c = 1 / Math.sqrt(9 * d); for (;;) { let x, v; do { x = norm(); v = 1 + c * x; } while (v <= 0); v = v * v * v; const w = u(); if (w < 1 - 0.0331 * x * x * x * x || Math.log(w) < 0.5 * x * x + d * (1 - v + Math.log(v))) return d * v; } };
  const pois = mu => { if (mu > 500) return Math.max(0, Math.round(mu + Math.sqrt(mu) * norm())); let k = 0, p = Math.exp(-mu), s = p; const w = u(); while (w > s && k < 5000) { k++; p *= mu / k; s += p; } return k; };
  const nb = (mu, theta) => pois(theta === Infinity ? mu : mu * gamma(theta) / theta);
  return { u, norm, gamma, pois, nb };
}
function inv(M) { const n = M.length, A = M.map((r, i) => [...r, ...r.map((_, j) => (i === j ? 1 : 0))]);
  for (let c = 0; c < n; c++) { let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r; [A[c], A[p]] = [A[p], A[c]]; const d = A[c][c]; if (!(Math.abs(d) > 1e-300)) return null;
    for (let j = 0; j < 2 * n; j++) A[c][j] /= d; for (let r = 0; r < n; r++) if (r !== c) { const f = A[r][c]; if (f) for (let j = 0; j < 2 * n; j++) A[r][j] -= f * A[c][j]; } }
  return A.map(r => r.slice(n)); }
// sandwich on the fit at theta th (Infinity = Poisson); X rows [1, side dummies, covs]; returns per side {b, se2, se3, dfBM, dfSide} and joint
function sandwich(y, X, mu, th, side, K, kth) {
  const n = y.length, p = X[0].length, w = mu.map(m => (th === Infinity ? m : m / (1 + m / th)));
  const Xt = X.map((r, i) => r.map(v => v * Math.sqrt(w[i])));
  const XtX = Array.from({ length: p }, (_, a) => Array.from({ length: p }, (_, b) => Xt.reduce((s, r) => s + r[a] * r[b], 0)));
  const A = inv(XtX); if (!A) return null;
  const AX = Xt.map(r => A.map(row => row.reduce((s, v, b) => s + v * r[b], 0))); // n x p: A x~_i
  const h = Xt.map((r, i) => r.reduce((s, v, a) => s + v * AX[i][a], 0));
  if (h.some(v => !(1 - v > 1e-10))) return null;
  const e = y.map((v, i) => (v - mu[i]) / Math.sqrt(th === Infinity ? mu[i] : mu[i] + mu[i] * mu[i] / th));
  const Mij = (i, j) => (i === j ? 1 : 0) - Xt[i].reduce((s, v, a) => s + v * AX[j][a], 0);
  const M = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => Mij(i, j)));
  // per-side working variance (HC2-adjusted squared residuals averaged by side)
  const sv = Array.from({ length: K }, (_, k) => { let s = 0, c = 0; for (let i = 0; i < n; i++) if (side[i] === k) { s += e[i] * e[i] / (1 - h[i]); c++; } return s / c; });
  const df = (a, om) => { // (tr D M Om M)^2 / tr((D M Om M)^2), D = diag(a^2)
    const B = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => { let s = 0; for (let k = 0; k < n; k++) s += M[i][k] * om[k] * M[k][j]; return a[i] * a[j] * s; }));
    let t1 = 0, t2 = 0; for (let i = 0; i < n; i++) { t1 += B[i][i]; for (let j = 0; j < n; j++) t2 += B[i][j] * B[j][i]; } return t1 * t1 / t2; };
  const sides = [];
  for (let j = 1; j < K; j++) {
    const g = AX.map(r => r[j]);
    const se2 = Math.sqrt(g.reduce((s, v, i) => s + v * v * e[i] * e[i] / (1 - h[i]), 0));
    const se3 = Math.sqrt(g.reduce((s, v, i) => s + v * v * e[i] * e[i] / ((1 - h[i]) ** 2), 0));
    const a = g.map((v, i) => v / Math.sqrt(1 - h[i]));
    const om = side.map(k => sv[k]);
    const dfK = (thK) => { // Satterthwaite with fourth cumulants: Var(e'Be) = 2 tr(BOBO) + sum kappa_i om_i^2 B_ii^2, B = M D M
      const kap = mu.map((m, i) => { const t = thK[side[i]]; return t === Infinity ? 1 / m : 6 / t + t / (m * (t + m)); });
      const MD = M.map((row, i) => row.map((v, j) => v * a[j] * a[j]));
      const B = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => { let t = 0; for (let k = 0; k < n; k++) t += MD[i][k] * M[k][j]; return t; }));
      let ev = 0, v2 = 0, v4 = 0; for (let i = 0; i < n; i++) { ev += B[i][i] * om[i]; v4 += kap[i] * om[i] * om[i] * B[i][i] * B[i][i]; for (let j = 0; j < n; j++) v2 += B[i][j] * om[j] * B[j][i] * om[i]; }
      return 2 * ev * ev / (2 * v2 + v4); };
    sides.push({ se2, se3, dfBM: df(a, new Array(n).fill(1)), dfSide: df(a, om), dfKa: dfK(new Array(K).fill(th)), dfKb: kth ? dfK(kth) : NaN });
  }
  // joint HC2 covariance of side coefficients
  const q = K - 1, V = Array.from({ length: q }, (_, a) => Array.from({ length: q }, (_, b) => AX.reduce((s, r, i) => s + r[a + 1] * r[b + 1] * e[i] * e[i] / (1 - h[i]), 0)));
  // per-side Pearson dispersion: X2 of the side over its residual df (sum of 1 - h, less the theta share)
  const thetaShare = th === Infinity ? 0 : 1;
  const phi = Array.from({ length: K }, (_, k) => { let x2 = 0, d = 0, nk = 0; for (let i = 0; i < n; i++) if (side[i] === k) { x2 += e[i] * e[i]; d += 1 - h[i]; nk++; } d -= thetaShare * nk / n; return { phi: x2 / d, df: d }; });
  const rs = []; // per side contrast: scale s and Satterthwaite df
  for (let j = 1; j < K; j++) { const ck = new Array(K).fill(0); for (let i = 0; i < n; i++) ck[side[i]] += AX[i][j] ** 2;
    const num = ck.reduce((t, c, k) => t + c * phi[k].phi, 0), den = ck.reduce((t, c) => t + c, 0);
    const nu = num * num / ck.reduce((t, c, k) => t + (c * phi[k].phi) ** 2 / phi[k].df, 0); rs.push({ s: num / den, nu }); }
  // joint: mean eigenvalue of Vmodel^-1 Vside and Satterthwaite df on the traces
  const qq = K - 1, Vm = Array.from({ length: qq }, (_, a) => Array.from({ length: qq }, (_, b) => A[a + 1][b + 1])), Vmi = inv(Vm);
  const trk = new Array(K).fill(0); for (let i = 0; i < n; i++) { const G = AX[i].slice(1, K); let t = 0; for (let a = 0; a < qq; a++) for (let b = 0; b < qq; b++) t += Vmi[a][b] * G[a] * G[b]; trk[side[i]] += t; }
  const jn = trk.reduce((t, c, k) => t + c * phi[k].phi, 0), jnu = jn * jn / trk.reduce((t, c, k) => t + (c * phi[k].phi) ** 2 / phi[k].df, 0);
  return { sides, V, rs, joint: { s: jn / qq, nu: jnu } };
}
const cells = JSON.parse(process.argv[2]), reps = +process.argv[3], seed0 = +process.argv[4] || 1;
const T = ['cur', 'sd3', 'c3g', 'c3p', 'c3q', 'mx_all', 'mx_p', 'mx_q', 'mx_p2'];
for (const c of cells) {
  const r = rng(seed0 + 7919 * c.id), ns = c.n, K = ns.length, rate = c.rate ?? 3;
  const R = { id: c.id, n: ns, thetaBySide: c.thetaBySide, theta: c.theta, rr: c.rr, ok: 0, held: 0, nos: 0, rej: Object.fromEntries(T.map(t => [t, 0])), side: Object.fromEntries(T.map(t => [t, 0])) };
  for (let s = 0; s < reps; s++) {
    const y = [], e = [], side = [], x = [];
    ns.forEach((m, k) => { for (let i = 0; i < m; i++) { const ex = 0.5 + 2.5 * r.u(), xv = r.norm(), x2v = r.u() < 0.5 ? 1 : 0; e.push(ex); x.push(xv); side.push(k);
      const th = c.thetaBySide ? c.thetaBySide[k] : c.theta; y.push(r.nb(rate * (c.cov ? Math.exp(c.cov * xv) : 1) * ex * (k === 1 ? (c.rr || 1) : 1), th == null ? Infinity : th)); } });
    const o = G.nbreg({ sides: ns.map((_, k) => 's' + k), y, exposure: e, side, ...(c.cov != null ? { covariates: { x } } : {}) });
    if (!o.ok) continue; R.ok++;
    if (!o.test) { R.held++; continue; }
    const th = o.family === 'poisson' ? Infinity : o.test.thetaUsed;
    const d = { y, off: e.map(Math.log), side: side.map(k => 'L' + k), ...(c.cov != null ? { x } : {}) };
    const f = glm.fit({ response: 'y', terms: ['side', ...(c.cov != null ? ['x'] : [])], family: th === Infinity ? 'poisson' : 'negativeBinomial', offset: 'off', ...(th === Infinity ? {} : { theta: th }) }, d);
    const X = y.map((_, i) => [1, ...Array.from({ length: K - 1 }, (_, j) => (side[i] === j + 1 ? 1 : 0)), ...(c.cov != null ? [x[i]] : [])]);
    let kth = null; if (f.ok) { kth = Array.from({ length: K }, (_, k) => { const ii = y.map((_, i) => i).filter(i => side[i] === k); return Math.min(th, NK.thetaML(ii.map(i => y[i]), ii.map(i => f.fitted[i])).theta); }); }
    const sw = f.ok ? sandwich(y, X, f.fitted, th, side, K, kth) : null;
    if (!sw) { R.nos++; continue; }
    const b = o.effect.ratios.map(q => q.logEstimate), q = K - 1;
    const pside = (k, se, df) => dist.tTwoSided(b[k] / se, df);
    const joint = (dfs) => { if (q === 1) return null; const Vi = inv(sw.V); const W = b.reduce((s, bi, a) => s + bi * b.reduce((t, bj, c2) => t + Vi[a][c2] * bj, 0), 0); const nu = Math.min(...dfs); if (!(nu > q - 1)) return 1; return dist.fSf((nu - q + 1) / (nu * q) * W, q, nu - q + 1); };
    const holm = ps => { const o2 = ps.map((p, i) => [p, i]).sort((a, c2) => a[0] - c2[0]); let m = 0; const out = []; o2.forEach(([p, i], k) => { m = Math.max(m, Math.min(1, p * (ps.length - k))); out[i] = m; }); return out; };
    const mk = (seK, dfK) => { const ps = sw.sides.map((sd, k) => pside(k, sd[seK], sd[dfK])); return { side: K > 2 ? holm(ps) : ps, all: q === 1 ? ps[0] : joint(sw.sides.map(sd => sd[dfK])) }; };
    const cur = { side: o.effect.ratios.map(q2 => (K > 2 ? q2.pHolm : q2.p)), all: o.test.p };
    const P = { cur, bm2: mk('se2', 'dfBM'), sd2: mk('se2', 'dfSide'), sd3: mk('se3', 'dfSide'), k3a: mk('se3', 'dfKa'), k3b: mk('se3', 'dfKb'), k2a: mk('se2', 'dfKa'), k2b: mk('se2', 'dfKb') };
    const dfr = o.test.referenceDf, sc = o.test.scale;
    const rsP = (floor) => { const ps = o.effect.ratios.map((q2, k) => { const lr = q2.value * sc, a = sw.rs[k], s2 = Math.max(floor, a.s); return dist.fSf(lr / s2, 1, Math.min(dfr, a.nu)); });
      const s2 = Math.max(floor, sw.joint.s); return { side: K > 2 ? holm(ps) : ps, all: dist.fSf(o.test.lr / (K - 1) / s2, K - 1, Math.min(dfr, sw.joint.nu)) }; };
    P.rsA = rsP(1); P.rsB = rsP(sc);
    { // C3: theta per side, each no larger than the common theta used by the test (lower limit when under 1)
      const thc = th, f0 = NK.fitK(y, X, d.off, y.map(() => thc));
      const tkAll = Array.from({ length: K }, (_, k) => { const ii = y.map((_, i) => i).filter(i => side[i] === k); const m = NK.thetaML(ii.map(i => y[i]), ii.map(i => f0.mu[i]));
        let t = m.theta; if (Number.isFinite(t) && t < 1 && m.se > 0) t = t * Math.exp(-m.se / t); const pl = NK.thetaLowerProfile(ii.map(i => y[i]), ii.map(i => f0.mu[i])), pl1 = NK.thetaLowerProfile(ii.map(i => y[i]), ii.map(i => f0.mu[i]), 1);
        return [pl, pl1, m.theta, Number.isFinite(t) ? t : thc, Number.isFinite(m.theta) && m.theta < 1 && m.se > 0 ? m.theta * Math.exp(-2 * m.se / m.theta) : Number.isFinite(t) ? t : thc]; });
      for (const [key, col] of [['c3p', 0], ['c3q', 1], ['c3g', 4]]) { const tk = tkAll.map(v => v[col]);
      const tvec = side.map(k => tk[k]), full = NK.fitK(y, X, d.off, tvec);
      const drop = cols => NK.fitK(y, X.map(r => r.filter((_, a) => !cols.includes(a))), d.off, tvec);
      const nFin = tk.filter(Number.isFinite).length, p0 = X[0].length;
      const lrs = Array.from({ length: K - 1 }, (_, j) => Math.max(0, 2 * (full.logLik - drop([j + 1]).logLik)));
      const lrAll = Math.max(0, 2 * (full.logLik - drop(Array.from({ length: K - 1 }, (_, j) => j + 1)).logLik));
      const mkC = (dfr, floorScale) => { const sc2 = Math.max(floorScale, full.X2 / dfr); const ps = lrs.map(l => dist.fSf(l / sc2, 1, dfr)); return { side: K > 2 ? holm(ps) : ps, all: dist.fSf(lrAll / (K - 1) / sc2, K - 1, dfr) }; };
      const dfr0 = o.test.referenceDf, dfrK = y.length - p0 - nFin;
      P[key] = dfrK > 0 ? mkC(dfrK, 1) : { side: new Array(K - 1).fill(1), all: 1 }; }
    }
    { // robust (generalized) score test, Boos 1992: null fit at the common theta, residualised side columns
      const thc = th, p0 = X[0].length;
      const scoreTest = (cols, hcType) => {
        const keep = X[0].map((_, a) => a).filter(a => !cols.includes(a)), Xn = X.map(r => keep.map(a => r[a]));
        const f = NK.fitK(y, Xn, d.off, y.map(() => thc)); if (!f.ok) return null;
        const w = f.mu.map(m => (thc === Infinity ? m : m / (1 + m / thc))), sres = y.map((v, i) => (v - f.mu[i]) / (thc === Infinity ? 1 : 1 + f.mu[i] / thc));
        const pn = keep.length, Inn = Array.from({ length: pn }, (_, a) => Array.from({ length: pn }, (_, b) => Xn.reduce((t, r, i) => t + w[i] * r[a] * r[b], 0)));
        const C = cols.map(j => { const Isn = keep.map(a => X.reduce((t, r, i) => t + w[i] * r[j] * r[a], 0)), gam = NK.solve(Inn, Isn); return X.map((r, i) => r[j] - keep.reduce((t, a, m) => t + gam[m] * r[a], 0)); });
        const Inv = inv(Inn), h = Xn.map((r, i) => w[i] * r.reduce((t, v, a) => t + v * r.reduce((u, v2, b) => u + Inv[a][b] * v2, 0), 0));
        const adj = i => (hcType === 2 ? 1 / (1 - h[i]) : hcType === 1 ? y.length / (y.length - pn) : 1);
        const q = cols.length, U = C.map(c => c.reduce((t, v, i) => t + v * sres[i], 0));
        const V = C.map(ca => C.map(cb => ca.reduce((t, v, i) => t + v * cb[i] * sres[i] * sres[i] * adj(i), 0)));
        // Satterthwaite df with per-side pooled variance of the score residuals: contribution of side k to the variance
        const sv = Array.from({ length: K }, (_, k) => { let a = 0, c2 = 0; for (let i = 0; i < y.length; i++) if (side[i] === k) { a += sres[i] * sres[i] * adj(i); c2++; } return { v: a / c2, n: c2 }; });
        const Vi = inv(V); if (!Vi) return null;
        const tk = new Array(K).fill(0); for (let i = 0; i < y.length; i++) { let t = 0; for (let a = 0; a < q; a++) for (let b = 0; b < q; b++) t += Vi[a][b] * C[a][i] * C[b][i]; tk[side[i]] += t * sv[side[i]].v; }
        const nu = Math.min(y.length - p0, tk.reduce((a, b) => a + b, 0) ** 2 / tk.reduce((a, t, k) => a + t * t / Math.max(1, sv[k].n - 1), 0));
        const T2 = U.reduce((t, u, a) => t + u * U.reduce((s2, u2, b) => s2 + Vi[a][b] * u2, 0), 0);
        if (!(nu > q - 1)) return 1; return dist.fSf((nu - q + 1) / (nu * q) * T2, q, nu - q + 1);
      };
      const mkS = hc => { const ps = Array.from({ length: K - 1 }, (_, j) => scoreTest([j + 1], hc) ?? 1); return { side: K > 2 ? holm(ps) : ps, all: K > 2 ? (scoreTest(Array.from({ length: K - 1 }, (_, j) => j + 1), hc) ?? 1) : ps[0] }; };
      
    }
    for (const t of ['bm2', 'sd2', 'sd3', 'k3b']) P['max_' + t] = { side: cur.side.map((v, k) => Math.max(v, P[t].side[k])), all: Math.max(cur.all, P[t].all) };
    const mx = ks => ({ side: cur.side.map((_, k) => Math.max(...ks.map(t => P[t].side[k]))), all: Math.max(...ks.map(t => P[t].all)) });
    P.mx_all = mx(['cur', 'sd3', 'c3g']); P.mx_p = mx(['cur', 'sd3', 'c3p']); P.mx_q = mx(['cur', 'sd3', 'c3q']); P.mx_p2 = mx(['cur', 'c3p']);
    for (const t of T) { if (P[t].all < 0.05) R.rej[t]++; if (P[t].side.some(v => v < 0.05)) R.side[t]++; }
  }
  const den = R.ok - R.held - R.nos;
  R.pct = Object.fromEntries(T.map(t => [t, +(100 * R.rej[t] / den).toFixed(1)]));
  console.log(JSON.stringify(R));
}
