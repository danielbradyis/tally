// Linear inequality constraints between parameters (TA-E-5, nls-5): fit(model, x, y, { constraints })
// with constraints = [{ coef: { name: number, ... }, lower } or { coef, upper }], each meaning
// sum(coef[name] * theta[name]) >= lower (or <= upper). Example, ordered upper asymptotes of a shared
// fit: { coef: { 'd.1': 1, 'd.2': -1 }, upper: 0 } (d.1 <= d.2).
// Method (active set, clean-room): the fit without constraints; if it meets every constraint
// (within 1e-8 of max(1, |terms|)) it is the answer, unchanged. Otherwise every non-empty subset S of
// the constraints (at most 6 constraints, so at most 63 subsets) is tried as equalities: the
// constraint rows (unit norm) are solved for |S| parameters (Gaussian elimination, partial
// pivoting), which are then linear in the rest, and the rest refitted by the ordinary fit (a
// reduced model; starts: the unconstrained estimate and every supplied start, projected onto S).
// A subset counts when the refit is 'ok', every other constraint holds and the Kuhn-Tucker
// conditions hold: grad RSS = A_S' mu with every multiplier mu_i >= 0, tested as
// mu_i size_i / RSS >= -1e-6 (unit-norm rows; size_i = max(|b_i|, sum_j |a_ij theta_j|), else 1:
// the RSS change of moving the constraint by its own size, relative to the RSS).
// Subsets of as many constraints as free parameters (a vertex) are not tried: constraintsNotMet.
// A solved-out dose parameter leaves the runaway check (the result is 'boundary' in any case). The lowest RSS wins (ties: the
// smaller subset, tried first). The result is a fit() result with status 'boundary',
// reason 'atConstraint', active [{ constraint, coef, lower | upper, multiplier }], estimates of all
// parameters, df = n - (free parameters - |S|), cov/covNames/se/wald of the parameters left free and
// se of the solved ones by the delta method (exact: they are linear in the free ones); all SEs are
// conditional on the active constraints holding with equality (label them so: they understate the
// uncertainty unless the constraint is known to hold). validated 'selfOnly'; ed, edRatio, profile,
// bootstrap and diagnostics refuse it (status is not 'ok'). An unconstrained fit that meets the
// constraints keeps status 'ok' and gains constraints: { active: [], values }.
// Refusals: badConstraints, tooManyConstraints (> 6), constraintsWithBoundsOrFixed, constraintsNotMet
// (no subset passed; tried lists each). Never combined with bounds or fixed parameters.

const fin = v => typeof v === 'number' && Number.isFinite(v);
const plain = o => o !== null && typeof o === 'object' && !Array.isArray(o);
const MAX = 6;

export function addConstraints({ fit }) {
  function parse(model, cs) {
    if (!Array.isArray(cs) || !cs.length) return null;
    const rows = [];
    for (const c of cs) {
      if (!plain(c) || !plain(c.coef)) return null;
      const hasL = c.lower != null, hasU = c.upper != null;
      if (hasL === hasU || !fin(hasL ? c.lower : c.upper)) return null;
      const a = new Array(model.names.length).fill(0);
      const keys = Object.keys(c.coef);
      if (!keys.length) return null;
      for (const k of keys) {
        const j = model.names.indexOf(k);
        if (j < 0 || !fin(c.coef[k])) return null;
        a[j] += c.coef[k];
      }
      const sg = hasL ? 1 : -1, nrm = Math.hypot(...a);
      if (!(nrm > 0)) return null;
      // stored as a.theta >= b with unit-norm a
      const row = { a: a.map(v => sg * v / nrm), b: sg * (hasL ? c.lower : c.upper) / nrm, src: c };
      if (!(nrm < Infinity) || !fin(row.b) || !row.a.every(fin)) return null;   // overflow in the normalisation: never a silent pass
      rows.push(row);
    }
    return rows;
  }
  const slack = (r, th) => r.a.reduce((s, v, j) => s + v * th[j], 0) - r.b;
  // relative to the constraint's own terms (no floor of 1: a bound of 1e-9 was "active" anywhere within 1e-8 of it)
  const tolOf = (r, th) => { const size = Math.max(Math.abs(r.b), r.a.reduce((s, v, j) => s + Math.abs(v * th[j]), 0)); return 1e-8 * (size > 0 ? size : 1); };
// size of the constraint's terms at th (its own units), for the Kuhn-Tucker test; 1 when all are zero
const sizeOf = (r, th) => { const v = Math.max(Math.abs(r.b), r.a.reduce((s, x, j) => s + Math.abs(x * th[j]), 0)); return v > 0 ? v : 1; };

  // Solve rows S for |S| parameters: theta_E = c + M theta_F. null when the rows are dependent.
  function eliminate(rows, P) {
    const k = rows.length, A = rows.map(r => r.a.slice()), b = rows.map(r => r.b), piv = [];
    for (let i = 0; i < k; i++) {
      let best = -1, bv = 1e-10;
      for (let j = 0; j < P; j++) if (!piv.includes(j) && Math.abs(A[i][j]) > bv) { bv = Math.abs(A[i][j]); best = j; }
      if (best < 0) return null;
      piv.push(best);
      const d = A[i][best];
      for (let j = 0; j < P; j++) A[i][j] /= d;
      b[i] /= d;
      for (let r = 0; r < k; r++) if (r !== i) {
        const fct = A[r][best];
        if (fct !== 0) { for (let j = 0; j < P; j++) A[r][j] -= fct * A[i][j]; b[r] -= fct * b[i]; }
      }
    }
    const F = [];
    for (let j = 0; j < P; j++) if (!piv.includes(j)) F.push(j);
    // row i: theta[piv[i]] + sum_F A[i][f] theta[f] = b[i]
    return { E: piv, F, c: b, M: A.map(row => F.map(f => -row[f])) };
  }

  function reduced(model, el) {
    const P = model.names.length, th = new Array(P), g = new Array(P), names = el.F.map(j => model.names[j]);
    const fill = u => {
      el.F.forEach((j, q) => { th[j] = u[q]; });
      el.E.forEach((j, i) => { let v = el.c[i]; el.F.forEach((_, q) => { v += el.M[i][q] * u[q]; }); th[j] = v; });
      return th;
    };
    const root = model.sharedOf || model.edOf || model.ratioOf || model.constrainedOf || model;
    return {
      names, positive: names.filter(n => model.positive.includes(n)), dose: names.filter(n => (model.dose || []).includes(n)),
      xNonNegative: model.xNonNegative, reference: false, constrainedOf: root, full: model, fill,
      f(x, u, gu) {
        const v = model.f(x, fill(u), g);
        el.F.forEach((j, q) => { let s = g[j]; el.E.forEach((e, i) => { s += el.M[i][q] * g[e]; }); gu[q] = s; });
        return v;
      },
      starts: () => [],
    };
  }

  function project(rows, th) {
    // th - A'(AA')^-1 (A th - b): the nearest point (Euclidean) meeting rows as equalities
    const k = rows.length, G = rows.map(r => rows.map(s => r.a.reduce((acc, v, j) => acc + v * s.a[j], 0)));
    const rhs = rows.map(r => -slack(r, th));
    // solve G z = rhs (small, symmetric positive definite when rows independent)
    const A = G.map((row, i) => row.concat(rhs[i]));
    for (let i = 0; i < k; i++) {
      let p = i;
      for (let r = i + 1; r < k; r++) if (Math.abs(A[r][i]) > Math.abs(A[p][i])) p = r;
      [A[i], A[p]] = [A[p], A[i]];
      if (!(Math.abs(A[i][i]) > 1e-14)) return null;
      for (let r = 0; r < k; r++) if (r !== i) { const f = A[r][i] / A[i][i]; for (let j = i; j <= k; j++) A[r][j] -= f * A[i][j]; }
    }
    const z = A.map((row, i) => row[k] / row[i]);
    return th.map((v, j) => v + rows.reduce((s, r, i) => s + r.a[j] * z[i], 0));
  }

  return function constrained(modelName, x, y, options) {
    const { constraints, ...rest } = options;
    const unc = fit(modelName, x, y, rest);
    if (!unc.pb && unc.status === 'failed' && (unc.reason === 'unknownModel' || unc.reason === 'badOptions')) return unc;
    const model = unc.pb ? unc.pb.model : null;
    if (!model) return unc;
    if (rest.fixed != null || rest.bounds != null) return { status: 'failed', reason: 'constraintsWithBoundsOrFixed' };
    if (Array.isArray(constraints) && constraints.length > MAX) return { status: 'failed', reason: 'tooManyConstraints' };
    const rows = parse(model, constraints);
    if (!rows) return { status: 'failed', reason: 'badConstraints' };
    if (unc.status === 'failed') return unc;
    const th0 = unc.theta;
    if (rows.every(r => slack(r, th0) >= -tolOf(r, th0))) {
      unc.constraints = { active: [], slack: rows.map(r => slack(r, th0)) };
      return unc;
    }
    const P = model.names.length, m = rows.length, tried = [];
    const seeds = [th0];
    if (Array.isArray(rest.starts)) for (const s of rest.starts) if (plain(s)) { const t = model.names.map(n => s[n]); if (t.every(fin)) seeds.push(t); }
    let best = null;
    const subsets = [];
    for (let mask = 1; mask < (1 << m); mask++) subsets.push(mask);
    subsets.sort((a, b) => popcount(a) - popcount(b) || a - b);
    for (const mask of subsets) {
      const S = [];
      for (let i = 0; i < m; i++) if (mask & (1 << i)) S.push(i);
      const rs = S.map(i => rows[i]);
      const el = S.length < P ? eliminate(rs, P) : null;
      if (!el) { tried.push({ active: S, status: 'skipped' }); continue; }
      const red = reduced(model, el);
      const starts = [];
      for (const t of seeds) { const pr = project(rs, t); if (pr) starts.push(Object.fromEntries(el.F.map(j => [model.names[j], pr[j]]))); }
      const g = fit(red, x, y, { weights: rest.weights, starts, level: rest.level, control: rest.control });
      if (g.status !== 'ok' || !g.cov) { tried.push({ active: S, status: g.status, reason: g.reason }); continue; }
      const th = red.fill(g.theta).slice();
      const feasible = rows.every((r, i) => S.includes(i) || slack(r, th) >= -tolOf(r, th));
      // gradient of the RSS at th
      const q = new Array(P), grad = new Array(P).fill(0), w = rest.weights;
      for (let i = 0; i < x.length; i++) {
        const f = model.f(x[i], th, q), wi = w ? w[i] : 1;
        for (let j = 0; j < P; j++) grad[j] += -2 * wi * (y[i] - f) * q[j];
      }
      const mu = multipliers(rs, grad), rss = g.rss > 0 ? g.rss : 1;
      const kt = mu && S.every((i, k) => mu[k] * sizeOf(rows[i], th) / rss >= -1e-6);
      tried.push({ active: S, status: 'ok', rss: g.rss, feasible, kuhnTucker: !!kt });
      if (feasible && kt && (!best || g.rss < best.g.rss * (1 - 1e-12))) best = { g, th, S, mu, el, red };
    }
    if (!best) return { status: 'failed', reason: 'constraintsNotMet', tried, unconstrained: { rss: unc.rss, estimates: unc.estimates } };
    const { g, th, S, mu, el } = best;
    const out = { ...g };
    Object.defineProperty(out, 'pb', { value: g.pb });   // the reduced problem (kept hidden, as fit() does)
    out.status = 'boundary'; out.reason = 'atConstraint'; out.validated = 'selfOnly';
    out.names = model.names.slice(); out.se = { ...g.se };
    out.estimates = Object.fromEntries(model.names.map((n, j) => [n, th[j]]));
    // delta SE of the solved parameters: theta_E = c + M u, var = M C M'
    el.E.forEach((j, i) => {
      let v = 0;
      for (let a = 0; a < el.F.length; a++) for (let b = 0; b < el.F.length; b++) v += el.M[i][a] * g.cov[a][b] * el.M[i][b];
      out.se[model.names[j]] = Math.sqrt(Math.max(v, 0));
    });
    out.active = S.map((i, k) => ({ constraint: i, coef: { ...rows[i].src.coef }, ...(rows[i].src.lower != null ? { lower: rows[i].src.lower } : { upper: rows[i].src.upper }), multiplier: mu[k] }));
    out.conditionalOn = 'activeConstraints';
    out.tried = tried;
    delete out.alternative;
    Object.defineProperty(out, 'theta', { value: th.slice() });
    return out;
  };

  function popcount(v) { let c = 0; while (v) { c += v & 1; v >>= 1; } return c; }
  // least squares A_S' mu = grad (exact at a constrained stationary point); mu for unit-norm rows
  function multipliers(rs, grad) {
    const k = rs.length, G = rs.map(r => rs.map(s => r.a.reduce((acc, v, j) => acc + v * s.a[j], 0)));
    const h = rs.map(r => r.a.reduce((acc, v, j) => acc + v * grad[j], 0));
    const A = G.map((row, i) => row.concat(h[i]));
    for (let i = 0; i < k; i++) {
      let p = i;
      for (let r = i + 1; r < k; r++) if (Math.abs(A[r][i]) > Math.abs(A[p][i])) p = r;
      [A[i], A[p]] = [A[p], A[i]];
      if (!(Math.abs(A[i][i]) > 1e-14)) return null;
      for (let r = 0; r < k; r++) if (r !== i) { const f = A[r][i] / A[i][i]; for (let j = i; j <= k; j++) A[r][j] -= f * A[i][j]; }
    }
    return A.map((row, i) => row[k] / row[i]);
  }
}
