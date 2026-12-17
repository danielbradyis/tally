// Tally survival engine: discrete-time event-history analysis (STATS-LIST row 24.4).
// Plain JavaScript; takes `dist` from ../lm/boost-dist.mjs (chi2Sf, normInv, normSf); imports nothing.
// Written from Allison (1982, Sociological Methodology 13:61), Singer and Willett (1993, J Educ Stat
// 18:155; 2003, Applied Longitudinal Data Analysis, ch. 10-12), Prentice and Gloeckler (1978,
// Biometrics 34:57, the grouped-PH cloglog model) and McCullagh and Nelder (1989, Fisher scoring).
// Checked against statsmodels GLM Binomial (logit, cloglog) on person-period data and R glm
// (refs-interval.json G6.icPh.fly); numbers only, no code from either.
// The grid case of ic.ph in interval.mjs is the same cloglog model with fixed covariates and observed-
// information SEs (tested in test/discrete-s0.test.mjs); this file adds the person-period expansion,
// time-varying covariates, the logit link, smooth time and the per-period hazard and survival outputs.
//
//   const dt = createDiscrete({ dist });  // data may also carry `cluster` (see conventions)
//   dt.expand(data)                         // person-period rows and the life table
//   dt.fit(data, { link, time, level, at }) // binomial GLM on the person-period rows
//
// data, subject form: { time, event, x }  time[i] a positive whole number, the last period subject i was
//   observed in; event[i] 1 if the event happened in that period, 0 if the subject was still event-free
//   at its end (censored: counted at risk in period time[i], as Singer and Willett). x (optional): named
//   numeric columns, one value per subject (fixed covariates).
// data, long form (time-varying covariates, late entry): { id, period, event, x }  one row per subject and
//   period at risk, x one value per row. Each subject's periods must be consecutive, with the event (if
//   any) in its last row.
// fit options: link 'logit' (default; exp(coef) an odds ratio of the per-period hazard) or 'cloglog'
//   (exp(coef) the hazard ratio of the grouped continuous-time proportional hazards model); time
//   'dummies' (default; one intercept per period) or 'linear' | 'quadratic' | 'cubic' (a polynomial in
//   the period, on u = (period - centre) / scale with centre and scale reported in `timeBasis`);
//   level (0.95); at (covariate profile for the hazards and survival curve; default 0 for every column).
//
// Conventions (each tested):
// - Person-period rows: subject i contributes periods entry..time[i] (entry 1 in the subject form); y = 1
//   only in the period of the event. Row count = sum of periods at risk.
// - Periods run from the first to the last period anyone is at risk; the life table gives per period the
//   number at risk, events, censored (last period without event) and hazard events / at risk.
// - Fit: Fisher scoring (IRLS) with step halving, from the life-table hazards and zero slopes; stops when
//   the log-likelihood changes by less than 1e-13 relative and no parameter moves more than 1e-9.
//   SE from the inverse expected information (as R glm and statsmodels GLM; for the logit link it
//   equals the observed information). Wald intervals for coefficients; for hazards on the linear
//   predictor; for survival on log(-log S) by the delta method.
// - With time 'dummies', a period with no event has hazard 0 and one where everyone at risk has the event
//   hazard 1 (its intercept is -/+Infinity): its rows carry no information on the other terms and are left
//   out of the fit, as R glm returns in the limit. They are listed in `boundaryPeriods`; their hazard has
//   no interval. With a polynomial time term every row is fitted.
// - n is the number of subjects, not the number of person-period rows. Optional `cluster` (subject form:
//   one label per subject; long form: one per row, the same in all rows of a subject) names a higher
//   experimental unit (larvae in cages): subjects sharing one are still fitted as independent, so the
//   result carries nClusters and the warning 'rows_within_clusters_treated_as_independent' (no
//   cluster-robust SE yet).
// - AIC = -2 logLik + 2 k, k (`parameters`) counting every period dummy, boundary ones too, as R glm and
//   statsmodels on the full design.
// Refusals ({ ok: false, reason }): no-rows; nonpositive-time (a time or period at or below 0);
// non-integer-time; event-after-end (long form: a row after the subject's event, or two events);
// duplicate-period; period-gap (long form: a missing period inside a subject's run); empty-period (a
// period inside the range with no one at risk); no-events; no-information (dummies: no period has both an
// event and a survivor); collinear (`term` names the column);
// separation (a fitted hazard within 1e-10 of 0 or 1: some coefficient has no finite estimate);
// not-converged. Wrong types (non-numbers, event not 0 or 1, ragged columns) are a TypeError.

const bad = (m) => { throw new TypeError(m); };

// Solve A x = b for symmetric positive definite A by Cholesky; null when a pivot fails.
function cholInverse(A) {
  const n = A.length, L = A.map((r) => r.slice());
  for (let j = 0; j < n; j++) {
    let d = L[j][j];
    for (let k = 0; k < j; k++) d -= L[j][k] * L[j][k];
    if (!(d > 0)) return null;
    d = Math.sqrt(d); L[j][j] = d;
    for (let i = j + 1; i < n; i++) { let s = L[i][j]; for (let k = 0; k < j; k++) s -= L[i][k] * L[j][k]; L[i][j] = s / d; }
    for (let i = 0; i < j; i++) L[i][j] = 0;
  }
  const inv = Array.from({ length: n }, () => new Array(n).fill(0));
  for (let c = 0; c < n; c++) {
    const y = new Array(n).fill(0);
    for (let i = 0; i < n; i++) { let s = i === c ? 1 : 0; for (let k = 0; k < i; k++) s -= L[i][k] * y[k]; y[i] = s / L[i][i]; }
    for (let i = n - 1; i >= 0; i--) { let s = y[i]; for (let k = i + 1; k < n; k++) s -= L[k][i] * inv[k][c]; inv[i][c] = s / L[i][i]; }
  }
  return inv;
}

// Links: mean, d mean / d eta, log mean, log(1 - mean), all stable in the tails.
const softplus = (x) => (x > 0 ? x + Math.log1p(Math.exp(-x)) : Math.log1p(Math.exp(x)));
const LINKS = {
  logit: {
    mu: (e) => 1 / (1 + Math.exp(-e)),
    dmu: (e) => { const m = 1 / (1 + Math.exp(-e)); return m * (1 - m); },
    logMu: (e) => -softplus(-e), log1mMu: (e) => -softplus(e),
    eta: (h) => Math.log(h / (1 - h)), ratioKind: 'odds-ratio',
  },
  cloglog: {
    mu: (e) => -Math.expm1(-Math.exp(e)),
    dmu: (e) => Math.exp(e - Math.exp(e)),
    logMu: (e) => Math.log(-Math.expm1(-Math.exp(e))), log1mMu: (e) => -Math.exp(e),
    eta: (h) => Math.log(-Math.log1p(-h)), ratioKind: 'hazard-ratio',
  },
};
const POLY = { linear: 1, quadratic: 2, cubic: 3 };

export function createDiscrete({ dist } = {}) {
  if (!dist || typeof dist.normInv !== 'function' || typeof dist.chi2Sf !== 'function') bad('createDiscrete needs dist from lm/boost-dist.mjs');

  const numCols = (x, n, what) => {
    if (x === undefined || x === null) return {};
    if (typeof x !== 'object' || Array.isArray(x)) bad('x must be an object of named numeric columns');
    for (const [k, c] of Object.entries(x)) {
      if (!Array.isArray(c) || c.length !== n || !c.every((v) => typeof v === 'number' && Number.isFinite(v))) bad(`x.${k} must hold one finite number per ${what}`);
    }
    return x;
  };
  const labels = (c, n, what) => { // cluster labels: text or numbers, one kind, one per subject or row
    if (c === undefined || c === null) return null;
    if (!Array.isArray(c) || c.length !== n) bad(`cluster must hold one label per ${what}`);
    const kind = typeof c[0];
    if (!c.every((v) => (typeof v === 'string' || (typeof v === 'number' && Number.isFinite(v))) && typeof v === kind)) bad('cluster labels must be all text or all numbers');
    return c;
  };
  const ev01 = (e) => {
    if (e === true || e === 1) return 1;
    if (e === false || e === 0) return 0;
    return bad('event must be 0 or 1');
  };

  // Person-period rows, sorted by subject (first appearance) then period, and the life table.
  function expand(data) {
    if (!data || typeof data !== 'object') bad('data must be an object');
    const long = data.id !== undefined;
    let ids, per, ys, X, names, clusterOf = null;
    if (!long) {
      const { time, event } = data;
      if (!Array.isArray(time) || !Array.isArray(event) || time.length !== event.length) bad('time and event must be arrays of equal length');
      const n = time.length;
      if (!time.every((t) => typeof t === 'number' && !Number.isNaN(t))) bad('time must hold numbers');
      const ev = event.map(ev01);
      const x = numCols(data.x, n, 'subject');
      names = Object.keys(x);
      clusterOf = labels(data.cluster, n, 'subject');
      if (n === 0) return { ok: false, reason: 'no-rows' };
      if (time.some((t) => !(t > 0))) return { ok: false, reason: 'nonpositive-time' };
      if (time.some((t) => !Number.isInteger(t))) return { ok: false, reason: 'non-integer-time' };
      ids = []; per = []; ys = []; X = names.map(() => []);
      for (let i = 0; i < n; i++) {
        for (let j = 1; j <= time[i]; j++) {
          ids.push(i); per.push(j); ys.push(ev[i] && j === time[i] ? 1 : 0);
          names.forEach((k, c) => X[c].push(x[k][i]));
        }
      }
    } else {
      const { id, period, event } = data;
      if (!Array.isArray(id) || !Array.isArray(period) || !Array.isArray(event) || id.length !== period.length || id.length !== event.length) bad('id, period and event must be arrays of equal length');
      const m = id.length;
      if (!period.every((t) => typeof t === 'number' && !Number.isNaN(t))) bad('period must hold numbers');
      if (!id.every((v) => typeof v === 'string' || (typeof v === 'number' && Number.isFinite(v)))) bad('id must hold strings or numbers');
      const ev = event.map(ev01);
      const x = numCols(data.x, m, 'row');
      names = Object.keys(x);
      const cl = labels(data.cluster, m, 'row');
      if (m === 0) return { ok: false, reason: 'no-rows' };
      if (period.some((t) => !(t > 0))) return { ok: false, reason: 'nonpositive-time' };
      if (period.some((t) => !Number.isInteger(t))) return { ok: false, reason: 'non-integer-time' };
      const order = new Map();
      id.forEach((v) => { const k = typeof v + ':' + v; if (!order.has(k)) order.set(k, order.size); });
      const sid = id.map((v) => order.get(typeof v + ':' + v));
      const idx = Array.from({ length: m }, (_, r) => r).sort((a, b) => sid[a] - sid[b] || period[a] - period[b]);
      for (let q = 1; q < m; q++) {
        const a = idx[q - 1], b = idx[q];
        if (sid[a] !== sid[b]) continue;
        if (period[a] === period[b]) return { ok: false, reason: 'duplicate-period', id: id[b], period: period[b] };
        if (ev[a]) return { ok: false, reason: 'event-after-end', id: id[b], period: period[b] };
        if (period[b] !== period[a] + 1) return { ok: false, reason: 'period-gap', id: id[b], period: period[a] + 1 };
      }
      if (cl) { // one cluster per subject
        const seen = new Map();
        for (let r = 0; r < m; r++) {
          if (!seen.has(sid[r])) seen.set(sid[r], cl[r]);
          else if (seen.get(sid[r]) !== cl[r]) bad(`cluster must be the same in every row of subject ${id[r]}`);
        }
        clusterOf = Array.from({ length: order.size }, (_, i) => seen.get(i));
      }
      ids = idx.map((r) => sid[r]); per = idx.map((r) => period[r]); ys = idx.map((r) => ev[r]);
      X = names.map((k) => idx.map((r) => x[k][r]));
    }
    let first = Infinity, last = -Infinity; for (const v of per) { if (v < first) first = v; if (v > last) last = v; } // a loop: Math.min(...per) overflows the call stack on long columns
    const lifeTable = [];
    for (let p = first; p <= last; p++) lifeTable.push({ period: p, atRisk: 0, events: 0, censored: 0, hazard: 0 });
    for (let r = 0; r < per.length; r++) {
      const L = lifeTable[per[r] - first];
      L.atRisk++; L.events += ys[r];
      const end = r === per.length - 1 || ids[r + 1] !== ids[r];
      if (end && !ys[r]) L.censored++;
    }
    const empty = lifeTable.find((L) => L.atRisk === 0);
    if (empty) return { ok: false, reason: 'empty-period', period: empty.period };
    for (const L of lifeTable) L.hazard = L.events / L.atRisk;
    const subjects = new Set(ids).size;
    // experimental units (as logrank-trend.mjs): subjects sharing a cluster are still fitted as independent
    const nClusters = clusterOf ? new Set(clusterOf).size : undefined;
    const warnings = nClusters !== undefined && nClusters < subjects ? ['rows_within_clusters_treated_as_independent'] : [];
    return { ok: true, form: long ? 'long' : 'subject', subjects, rows: { id: ids, period: per, y: ys, x: Object.fromEntries(names.map((k, c) => [k, X[c]])) },
      ...(nClusters !== undefined ? { nClusters } : {}), warnings,
      personPeriods: per.length, events: ys.reduce((s, v) => s + v, 0), firstPeriod: first, lastPeriod: last, lifeTable };
  }

  function fit(data, { link = 'logit', time = 'dummies', level = 0.95, at } = {}) {
    const Lk = LINKS[link];
    if (!Lk) bad("link must be 'logit' or 'cloglog'");
    if (time !== 'dummies' && !POLY[time]) bad("time must be 'dummies', 'linear', 'quadratic' or 'cubic'");
    if (!(level > 0 && level < 1)) bad('level must be between 0 and 1');
    const E = expand(data);
    if (!E.ok) return E;
    if (E.events === 0) return { ok: false, reason: 'no-events' };
    const names = Object.keys(E.rows.x);
    const prof = names.map((k) => {
      const v = at && at[k] !== undefined ? at[k] : 0;
      if (typeof v !== 'number' || !Number.isFinite(v)) bad(`at.${k} must be a finite number`);
      return v;
    });
    if (at) for (const k of Object.keys(at)) if (!names.includes(k)) bad(`at.${k} is not a column of x`);
    const { lifeTable: LT, firstPeriod: first, lastPeriod: last } = E;
    const per = E.rows.period, y = E.rows.y, N = per.length;

    // time part of the design
    let tCols, tNames, rowT, keep, basis = null, boundary = [];
    if (time === 'dummies') {
      const fitted = LT.filter((L) => L.events > 0 && L.events < L.atRisk).map((L) => L.period);
      boundary = LT.filter((L) => !(L.events > 0 && L.events < L.atRisk)).map((L) => ({ period: L.period, hazard: L.events === 0 ? 0 : 1 }));
      const col = new Map(fitted.map((p, c) => [p, c]));
      tCols = fitted.length; tNames = fitted.map((p) => `period ${p}`);
      rowT = (p) => { const v = new Array(tCols).fill(0); if (col.has(p)) v[col.get(p)] = 1; return v; };
      keep = per.map((p) => col.has(p));
      if (!tCols) return { ok: false, reason: 'no-information' };
    } else {
      const deg = POLY[time], centre = (first + last) / 2, scale = Math.max(1, (last - first) / 2);
      basis = { centre, scale, degree: deg };
      tCols = deg + 1; tNames = ['(intercept)', ...['u', 'u^2', 'u^3'].slice(0, deg)];
      rowT = (p) => { const u = (p - centre) / scale; return Array.from({ length: deg + 1 }, (_, k) => u ** k); };
      keep = per.map(() => true);
    }
    const terms = [...tNames, ...names], P = terms.length;
    const Xr = [], yr = [];
    for (let r = 0; r < N; r++) if (keep[r]) { Xr.push([...rowT(per[r]), ...names.map((k) => E.rows.x[k][r])]); yr.push(y[r]); }
    const M = Xr.length;

    // collinearity: Cholesky of the scaled cross-product, a pivot below 1e-10 of its diagonal
    {
      const sc = terms.map((_, j) => Math.max(1e-300, Math.sqrt(Xr.reduce((s, r) => s + r[j] * r[j], 0) / M)));
      const G = terms.map(() => new Array(P).fill(0));
      for (const r of Xr) for (let u = 0; u < P; u++) if (r[u]) for (let v = 0; v < P; v++) G[u][v] += r[u] * r[v] / (sc[u] * sc[v] * M);
      for (let u = 0; u < P; u++) {
        let d = G[u][u];
        for (let t = 0; t < u; t++) d -= G[u][t] * G[u][t];
        if (!(d > 1e-10 * G[u][u])) return { ok: false, reason: 'collinear', term: terms[u] };
        d = Math.sqrt(d); G[u][u] = d;
        for (let v = u + 1; v < P; v++) { let s = G[v][u]; for (let t = 0; t < u; t++) s -= G[v][t] * G[u][t]; G[v][u] = s / d; }
      }
    }

    const etaOf = (b, r) => { let e = 0; for (let j = 0; j < P; j++) e += Xr[r][j] * b[j]; return e; };
    const llOf = (b) => { let s = 0; for (let r = 0; r < M; r++) { const e = etaOf(b, r); s += yr[r] ? Lk.logMu(e) : Lk.log1mMu(e); } return s; };
    const info = (b) => { // expected information X'WX and score X'(y - mu) dmu / (mu(1-mu))
      const I = terms.map(() => new Array(P).fill(0)), U = new Array(P).fill(0);
      for (let r = 0; r < M; r++) {
        const e = etaOf(b, r), mu = Lk.mu(e), d = Lk.dmu(e), v = mu * (1 - mu);
        const w = v > 0 ? d * d / v : 0, s = v > 0 ? (yr[r] - mu) * d / v : 0, x = Xr[r];
        for (let u = 0; u < P; u++) { if (!x[u]) continue; U[u] += s * x[u]; for (let q = 0; q < P; q++) I[u][q] += w * x[u] * x[q]; }
      }
      return { I, U };
    };
    // start: life-table hazards on the link scale (dummies) or the pooled hazard (polynomial), slopes 0
    let b = new Array(P).fill(0);
    if (time === 'dummies') LT.forEach((L) => { const c = tNames.indexOf(`period ${L.period}`); if (c >= 0) b[c] = Lk.eta(L.hazard); });
    else b[0] = Lk.eta(E.events / N);
    // separation: the likelihood rises toward a fitted hazard of 0 or 1 for some rows
    const extreme = (bb) => { for (let r = 0; r < M; r++) { const m = Lk.mu(etaOf(bb, r)); if (m < 1e-10 || m > 1 - 1e-10) return true; } return false; };
    const failed = (bb) => ({ ok: false, reason: extreme(bb) ? 'separation' : 'not-converged' });
    let ll = llOf(b), converged = false, it = 0, Iinv = null;
    for (; it < 200; it++) {
      const { I, U } = info(b);
      Iinv = cholInverse(I);
      if (!Iinv) return failed(b);
      const step = Iinv.map((row) => row.reduce((s, v, q) => s + v * U[q], 0));
      let t = 1, b2, ll2;
      for (let h = 0; h < 60; h++, t /= 2) {
        b2 = b.map((v, j) => v + t * step[j]); ll2 = llOf(b2);
        if (ll2 >= ll - 1e-12 * Math.abs(ll)) break;
      }
      const moved = Math.max(...step.map((s, j) => Math.abs(t * s) / Math.max(1, Math.abs(b[j]))));
      const dll = ll2 - ll; b = b2; ll = ll2;
      if (Math.abs(dll) <= 1e-13 * Math.max(1, Math.abs(ll)) && moved <= 1e-9) { converged = true; break; }
    }
    if (!converged) return failed(b);
    Iinv = cholInverse(info(b).I);
    // A converged fit with a fitted hazard near 0 or 1 is not separation (a row far out on a predictor has such a
    // hazard at a finite estimate; glm fits it): separation is the fit that does not settle, refused above.
    if (!Iinv) return failed(b);

    // time-only model for the likelihood-ratio test (dummies: closed form at the life-table hazards)
    let ll0 = null;
    if (names.length) {
      if (time === 'dummies') {
        ll0 = 0;
        for (const L of LT) if (L.events > 0 && L.events < L.atRisk) ll0 += L.events * Math.log(L.hazard) + (L.atRisk - L.events) * Math.log1p(-L.hazard);
      } else {
        const sub = fit({ id: E.rows.id, period: per, event: y }, { link, time, level });
        if (!sub.ok) return { ok: false, reason: sub.reason };
        ll0 = sub.logLik;
      }
    } else ll0 = ll;

    const z = dist.normInv(1 - (1 - level) / 2);
    const term = (j) => {
      const se = Math.sqrt(Iinv[j][j]), c = b[j];
      return { term: terms[j], coef: c, se, z: c / se, p: 2 * dist.normSf(Math.abs(c / se)) };
    };
    const coefficients = names.map((_, i) => {
      const t = term(tCols + i);
      return { ...t, ratio: Math.exp(t.coef), lower: Math.exp(t.coef - z * t.se), upper: Math.exp(t.coef + z * t.se) };
    });
    const timeTerms = tNames.map((_, j) => term(j));
    const quad = (g) => { let s = 0; for (let u = 0; u < P; u++) if (g[u]) for (let v = 0; v < P; v++) s += g[u] * Iinv[u][v] * g[v]; return s; };

    // hazards and survival at the profile
    const g = new Array(P).fill(0);
    let S = 1;
    const periods = LT.map((L) => {
      const out = { period: L.period, atRisk: L.atRisk, events: L.events, censored: L.censored, lifeTableHazard: L.hazard };
      const bd = boundary.find((q) => q.period === L.period);
      if (bd) { out.hazard = bd.hazard; out.hazardLower = null; out.hazardUpper = null; out.boundary = true; S *= 1 - bd.hazard; }
      else {
        const row = [...rowT(L.period), ...prof];
        const e = row.reduce((s, v, j) => s + v * b[j], 0), se = Math.sqrt(quad(row));
        out.hazard = Lk.mu(e); out.hazardLower = Lk.mu(e - z * se); out.hazardUpper = Lk.mu(e + z * se);
        const d = link === 'logit' ? -out.hazard : -Math.exp(e); // d log(1 - h) / d eta
        row.forEach((v, j) => { g[j] += d * v; });
        S *= 1 - out.hazard;
      }
      out.survival = S;
      if (S > 0 && S < 1 && g.some((v) => v !== 0)) {
        const lS = Math.log(S), sev = Math.sqrt(quad(g)) / Math.abs(lS), v = Math.log(-lS);
        out.survivalLower = Math.exp(-Math.exp(v + z * sev)); out.survivalUpper = Math.exp(-Math.exp(v - z * sev));
      } else { out.survivalLower = null; out.survivalUpper = null; }
      return out;
    });
    const df = names.length, lr = df ? 2 * (ll - ll0) : null;
    return { ok: true, model: 'discrete-time', link, ratioKind: Lk.ratioKind, time, timeBasis: basis, level, at: Object.fromEntries(names.map((k, i) => [k, prof[i]])),
      n: E.subjects, ...(E.nClusters !== undefined ? { nClusters: E.nClusters } : {}), warnings: E.warnings, personPeriods: E.personPeriods, rowsFitted: M, events: E.events, coefficients, timeTerms, periods,
      boundaryPeriods: boundary.map((q) => q.period), logLik: ll, logLik0: ll0, deviance: -2 * ll, aic: -2 * ll + 2 * (P + boundary.length), parameters: P + boundary.length,
      lr: df ? { statistic: lr, df, p: dist.chi2Sf(Math.max(0, lr), df) } : null,
      vcov: names.map((_, r) => names.map((__, c) => Iinv[tCols + r][tCols + c])), se: 'expected-information', iterations: it + 1 };
  }

  return { expand, fit };
}
