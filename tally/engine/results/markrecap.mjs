// Tally engine, results: open-population mark-recapture (catalogue row 18.8): Cormack-Jolly-Seber survival and recapture by
// maximum likelihood from capture histories, and the Lincoln-Petersen estimate in Chapman's form with its variance.
// MIT, Copyright (c) 2026 Daniel Brady. Clean-room, from Lebreton, Burnham, Clobert and Anderson (1992) Ecol Monogr 62:67-118
// (the m-array likelihood), Burnham et al. (1987) Monograph 5, Chapman (1951) and Seber (1970, 1982); formulas only.
//
// CJS: the histories (strings of 0 and 1, or lists of 0 and 1; one per animal, or per row with `frequencies`) give the
//   m-array: m_ij animals released at i and next seen at j, and R_i - sum_j m_ij never seen again. Every capture is assumed
//   released (losses on capture are not taken). With phi_h survival from h to h + 1 and p_j recapture at j:
//     pi_ij = prod_{h=i}^{j-1} phi_h prod_{h=i+1}^{j-1} (1 - p_h) p_j, chi_i = 1 - sum_j pi_ij,
//     log L = sum_i [ log R_i! - sum_j log m_ij! - log (R_i - r_i)! + sum_j m_ij log pi_ij + (R_i - r_i) log chi_i ].
//   model 'constant': phi(.) p(.); model 'time': phi(t) p(t), where the last survival and the last recapture are not separately
//   identifiable and only their product beta = phi_{k-1} p_k is estimated (Lebreton et al. 1992). Logit links; maximum
//   likelihood by BFGS from several starts (./mlkit.mjs, convergence stated in each result); standard errors from the
//   finite-difference Hessian, by the delta method on the real scale; intervals on the logit scale, back-transformed.
//   A model that does not converge is refused (not_converged), never returned. Parameters whose logit estimate is beyond
//   +/- 12 are at a boundary: their standard errors are null and a warning names them.
// Lincoln-Petersen (Chapman 1951): N = (n1 + 1)(n2 + 1) / (m2 + 1) - 1;
//   Var(N) = (n1 + 1)(n2 + 1)(n1 - m2)(n2 - m2) / ((m2 + 1)^2 (m2 + 2)) (Seber 1970); interval N -/+ z SE, the lower end no
//   lower than n1 + n2 - m2 (the animals known).
// createMarkRecap({ dist }).cjs({ histories, frequencies }, { model, level }); .lincolnPetersen({ n1, n2, m2 }, { level })
// Refusals { ok: false, analysis, reason }: histories_missing, bad_history, histories_differ_in_length, too_few_occasions (3),
// too_large (more than 40 occasions or 1e6 histories), bad_frequency, frequencies_length_differs, no_releases, no_recaptures,
// not_converged, bad_model, bad_level; n1, n2, m2: counts_missing, counts_not_whole_numbers, bad_counts, values_too_large.
import { refuse, isList, fin, plain, lgamma } from './sbkit.mjs';
import { minimise, covariance, expit, logit, CONVERGENCE } from './mlkit.mjs';

const CJS = 'cormack_jolly_seber', LP = 'lincoln_petersen', MAX_OCC = 40, MAX_HIST = 1e6, MAX_COUNT = 1e9, EDGE = 12;
const missing = v => v === null || v === undefined || (typeof v === 'number' && Number.isNaN(v));

// histories -> { k, m (k x k), never (k), R (k), n (caught per occasion), animals, rows ([captures, frequency]) } or a refusal
export function readHistories(id, q) {
  const H = q.histories;
  if (!isList(H) || !H.length) return refuse(id, 'histories_missing');
  if (H.length > MAX_HIST) return refuse(id, 'too_large', { histories: H.length, max: MAX_HIST });
  const F = q.frequencies;
  if (F !== undefined && F !== null && (!isList(F) || F.length !== H.length)) return refuse(id, 'frequencies_length_differs');
  let k = -1, animals = 0;
  const rows = [];
  for (let a = 0; a < H.length; a++) {
    const h = H[a];
    let caps;
    if (typeof h === 'string') { if (!/^[01]+$/.test(h)) return refuse(id, 'bad_history', { row: a + 1 }); caps = Array.from(h, c => c === '1' ? 1 : 0); }
    else if (isList(h)) { caps = Array.from(h); if (!caps.every(c => c === 0 || c === 1)) return refuse(id, 'bad_history', { row: a + 1 }); }
    else return refuse(id, 'bad_history', { row: a + 1 });
    if (k < 0) { k = caps.length; if (k > MAX_OCC) return refuse(id, 'too_large', { occasions: k, max: MAX_OCC }); }
    if (caps.length !== k) return refuse(id, 'histories_differ_in_length', { row: a + 1 });
    const f = F === undefined || F === null ? 1 : F[a];
    if (missing(f) || !Number.isInteger(f) || f < 0 || f > MAX_COUNT) return refuse(id, 'bad_frequency', { row: a + 1 });
    rows.push([caps, f]); animals += f;
  }
  const m = Array.from({ length: k }, () => new Array(k).fill(0)), never = new Array(k).fill(0), n = new Array(k).fill(0);
  for (const [caps, f] of rows) {
    if (!f) continue;
    let last = -1;
    for (let j = 0; j < k; j++) if (caps[j]) { n[j] += f; if (last >= 0) m[last][j] += f; last = j; }
    if (last >= 0) never[last] += f;
  }
  const R = never.map((v, i) => v + m[i].reduce((s, x) => s + x, 0));
  return { k, m, never, R, n, animals, rows };
}

export function createMarkRecap({ dist }) {
  function cjsFit(D, model, z) {
    const { k, m, never, R } = D;
    // parameter vector -> phi (k - 1) and p (k; p_0 unused); 'time': the last phi is beta and the last p is fixed at 1
    const unpack = x => {
      if (model === 'constant') return { phi: new Array(k - 1).fill(expit(x[0])), p: new Array(k).fill(expit(x[1])) };
      const phi = x.slice(0, k - 1).map(expit), p = [0, ...x.slice(k - 1).map(expit), 1];
      return { phi, p };
    };
    let cst = 0;
    for (let i = 0; i < k - 1; i++) { cst += lgamma(R[i] + 1) - lgamma(never[i] + 1); for (let j = i + 1; j < k; j++) cst -= lgamma(m[i][j] + 1); }
    const nll = x => {
      if (!x.every(v => Math.abs(v) < 50)) return Infinity;
      const { phi, p } = unpack(x);
      let ll = 0;
      for (let i = 0; i < k - 1; i++) {
        if (!R[i]) continue;
        let reach = 1, tot = 0;
        for (let j = i + 1; j < k; j++) {
          reach *= phi[j - 1];
          const pij = reach * p[j]; tot += pij;
          if (m[i][j]) ll += m[i][j] * Math.log(pij);
          reach *= 1 - p[j];
        }
        if (never[i]) ll += never[i] * Math.log(Math.max(1 - tot, 0));
      }
      return Number.isFinite(ll) ? -ll : Infinity;
    };
    const np = model === 'constant' ? 2 : 2 * k - 3;
    const starts = [[0, 0], [1.4, -0.8], [-0.8, 1.4], [1.4, 1.4]].map(([a, b]) => model === 'constant' ? [a, b] : [...new Array(k - 1).fill(a), ...new Array(k - 2).fill(b)]);
    const M = minimise(nll, starts);
    if (!M.converged) return refuse(CJS, 'not_converged', { model, starts: M.starts });
    const V = covariance(nll, M.x), edge = [];
    const names = model === 'constant' ? ['phi', 'p'] : [...Array.from({ length: k - 2 }, (_, i) => 'phi' + (i + 1)), 'beta' + (k - 1),
      ...Array.from({ length: k - 2 }, (_, i) => 'p' + (i + 2))];
    const parameters = M.x.map((b, i) => {
      const est = expit(b), atEdge = Math.abs(b) > EDGE; if (atEdge) edge.push(names[i]);
      const seB = V && !atEdge && V[i][i] > 0 ? Math.sqrt(V[i][i]) : null;
      return { name: names[i], estimate: est, se: seB === null ? null : seB * est * (1 - est), logit: b, logitSe: seB,
        interval: seB === null ? null : [expit(b - z * seB), expit(b + z * seB)] };
    });
    const logLik = -(M.value) + cst;
    return { model: model === 'constant' ? 'phi(.) p(.)' : 'phi(t) p(t)', parameters, logLik, parametersCount: np, aic: -2 * logLik + 2 * np,
      convergence: { ...M.starts, rule: CONVERGENCE }, warnings: [...(V ? [] : ['standard_errors_unavailable']), ...(edge.length ? [{ atBoundary: edge }] : [])],
      ...(model === 'time' ? { note: 'beta is the product of the last survival and the last recapture probability, which are not separately estimable' } : {}) };
  }

  function cjs(input, options = {}) {
    const q = plain(input) ? input : isList(input) ? { histories: input } : {}, o = plain(options) ? options : {};
    const model = o.model === undefined || o.model === null ? 'both' : o.model;
    if (!['both', 'constant', 'time'].includes(model)) return refuse(CJS, 'bad_model');
    const level = o.level === undefined || o.level === null ? 0.95 : o.level;
    if (!fin(level) || level <= 0 || level >= 1) return refuse(CJS, 'bad_level');
    const D = readHistories(CJS, q); if (D.ok === false) return D;
    if (D.k < 3) return refuse(CJS, 'too_few_occasions', { min: 3 });
    const releases = D.R.slice(0, D.k - 1).reduce((s, x) => s + x, 0);
    if (!releases) return refuse(CJS, 'no_releases');
    let rec = 0; for (const r of D.m) for (const x of r) rec += x;
    if (!rec) return refuse(CJS, 'no_recaptures');
    const z = -dist.normInv((1 - level) / 2), models = [];
    for (const md of model === 'both' ? ['constant', 'time'] : [model]) { const r = cjsFit(D, md, z); if (r.ok === false) return r; models.push(r); }
    return { ok: true, occasions: D.k, animals: D.animals, mArray: D.m.slice(0, D.k - 1).map(r => r.slice()), neverRecaptured: D.never.slice(0, D.k - 1),
      released: D.R.slice(0, D.k - 1), level, models, assumptions: 'every capture released; no test of fit (RELEASE tests 2 and 3, c-hat) is made' };
  }

  function lincolnPetersen(input, options = {}) {
    const q = plain(input) ? input : {}, o = plain(options) ? options : {};
    const level = o.level === undefined || o.level === null ? 0.95 : o.level;
    if (!fin(level) || level <= 0 || level >= 1) return refuse(LP, 'bad_level');
    const { n1, n2, m2 } = q;
    if ([n1, n2, m2].some(missing)) return refuse(LP, 'counts_missing');
    if (![n1, n2, m2].every(Number.isInteger)) return refuse(LP, 'counts_not_whole_numbers');
    if ([n1, n2, m2].some(v => v > MAX_COUNT)) return refuse(LP, 'values_too_large');
    if (n1 < 1 || n2 < 1 || m2 < 0 || m2 > Math.min(n1, n2)) return refuse(LP, 'bad_counts');
    const N = (n1 + 1) * (n2 + 1) / (m2 + 1) - 1, v = (n1 + 1) * (n2 + 1) * (n1 - m2) * (n2 - m2) / ((m2 + 1) ** 2 * (m2 + 2)), se = Math.sqrt(v);
    const z = -dist.normInv((1 - level) / 2), known = n1 + n2 - m2;
    return { ok: true, n1, n2, m2, estimate: N, variance: v, se, level, interval: [Math.max(known, N - z * se), N + z * se], knownAnimals: known,
      method: "Chapman (1951) with Seber's (1970) variance; normal interval, lower end no lower than the animals known",
      warnings: m2 < 7 ? ['few_recaptures'] : [] };
  }
  return { cjs, lincolnPetersen };
}
