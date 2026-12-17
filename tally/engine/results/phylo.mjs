// Tally engine, results: phylogenetic signal (Blomberg's K, Pagel's lambda) and PGLS (catalogue row 18.12; statistics
// batch 10, 8 Dec 2026). Plain JavaScript. MIT, Copyright (c) 2026 Daniel Brady.
//
//   createPhylo({ dist }).phylogeneticSignal({ tree, species, y }, { seed, permutations })
//   createPhylo({ dist }).pgls({ tree, species, y, x, xNames }, { lambda, level })
//   parseNewick(text) -> { tips: [{ name, depth }], C (tip covariance) } or { reason }
//
// The tree: a Newick string with a length on every branch below the root (Felsenstein's format; quoted labels with '' for a
// quote, [comments] skipped, internal labels read and ignored, the root's own length ignored). Read by a scanner, never
// evaluated; at most 2e6 characters, 1000 tips and nesting 5000 deep. Under Brownian motion the covariance of two tips is
// the length from the root to their most recent common ancestor, the variance of a tip its length from the root (the tree
// need not be ultrametric). Tips without data are dropped (for Brownian motion the same as pruning the tree); species named
// in the data but not in the tree are refused. Names are matched exactly (underscores kept).
//
// Blomberg SP, Garland T, Ives AR (2003) Testing for phylogenetic signal in comparative data. Evolution 57: 717-745:
// K = [(y - a)'(y - a) / (y - a)'C^-1(y - a)] / [(tr C - n / 1'C^-1 1) / (n - 1)], a the GLS mean; P = share of tip
// permutations of y (the observed order included) with K at least the observed (every arrangement when n! <= permutations +
// 1, else options.permutations random ones, seeded). Pagel M (1999) Nature 401: 877-884: lambda multiplies every
// off-diagonal entry of C; estimated by maximum likelihood on [0, 1] (grid of 40 and Brent's method, on one eigen
// decomposition of the correlation form of C), the mean and sigma^2
// profiled out (sigma^2 = r'C_lambda^-1 r / n); likelihood-ratio tests against lambda = 0 and lambda = 1 (chi-square, 1 df;
// a boundary test, so conservative). With fewer than 20 species both are flagged (Muenkemueller et al. 2012), and the result
// carries the caution that phylogenetic signal does not by itself mean niche conservatism (Losos 2008).
// PGLS (Grafen 1989; Martins and Hansen 1997): generalised least squares with covariance C_lambda; coefficients, standard
// errors from sigma^2 = r'C^-1 r / (n - p), t tests on n - p df and intervals at options.level. options.lambda: 1 (Brownian,
// the default), a number in [0, 1], or 'ml' (estimated jointly with the coefficients by maximum likelihood, as above).
//
// Refusals: tree_missing, bad_tree (with why), tree_too_large, branch_length_missing, negative_branch_length,
// duplicate_tip, bad_tip_name, bad_species, duplicate_species, species_not_in_tree, y_missing, bad_y, bad_x, bad_x_names,
// too_few_species, tip_at_root, not_positive_definite, no_spread, x_collinear, seed_needed, bad_seed, bad_permutations,
// bad_lambda, bad_level, too_large.
import { refuse, plain, isList, fin, leastSquares } from './sbkit.mjs';
import { readNames, readSeed, readWhole, permutations, cholesky, cholSolve, cholLogDet, gls, gridBrent, symEigen } from './sb10kit.mjs';

const MAX_CHARS = 2e6, MAX_TIPS = 1000, MAX_DEPTH = 5000, MAX_N = 500, MAX_PERM_WORK = 1e9;
const NUM = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/;
const bad = why => ({ reason: 'bad_tree', why });

export function parseNewick(text) {
  if (typeof text !== 'string' || !text.trim()) return { reason: 'tree_missing' };
  if (text.length > MAX_CHARS) return { reason: 'tree_too_large', max: MAX_CHARS };
  const parent = [-1], len = [null], name = [null], kids = [[]];
  let cur = 0, depth = 0, i = 0, done = false, last = 0;   // last: the node a label or length belongs to
  const n = text.length, delim = '()[]\':;,';
  const skip = () => { for (;;) { while (i < n && /\s/.test(text[i])) i++; if (text[i] !== '[') return null;
    const e = text.indexOf(']', i); if (e < 0) return bad('comment_not_closed'); i = e + 1; } };
  const readLabel = () => {
    if (text[i] === "'") { let s = ''; i++; for (;;) { if (i >= n) return { err: bad('quote_not_closed') };
      if (text[i] === "'") { if (text[i + 1] === "'") { s += "'"; i += 2; continue; } i++; return { s }; } s += text[i++]; } }
    const st = i; while (i < n && !delim.includes(text[i]) && !/\s/.test(text[i])) i++; return { s: text.slice(st, i) };
  };
  const newNode = p => { parent.push(p); len.push(null); name.push(null); kids.push([]); kids[p].push(parent.length - 1); return parent.length - 1; };
  let e = skip(); if (e) return e;
  if (text[i] !== '(') return bad('tree_must_start_with_bracket');
  i++; depth = 1; last = cur = 0;
  let expectNode = true;
  while (i < n && !done) {
    e = skip(); if (e) return e;
    const ch = text[i];
    if (expectNode) {
      if (ch === '(') { if (++depth > MAX_DEPTH) return { reason: 'tree_too_large', why: 'nesting' }; cur = newNode(cur); i++; continue; }
      if (ch === ')' || ch === ',' || ch === ';' || ch === ':') return bad('empty_tip_at_' + i);
      const t = newNode(cur), r = readLabel(); if (r.err) return r.err;
      if (!r.s) return bad('empty_tip_at_' + i);
      name[t] = r.s; last = t; expectNode = false;
      if (parent.length > 2 * MAX_TIPS + MAX_DEPTH) return { reason: 'tree_too_large', max: MAX_TIPS };
      continue;
    }
    if (ch === ':') {
      i++; e = skip(); if (e) return e;
      const st = i; while (i < n && /[0-9eE.+-]/.test(text[i])) i++;
      const s = text.slice(st, i); if (!NUM.test(s)) return bad('bad_branch_length_at_' + st);
      if (len[last] !== null) return bad('two_lengths_at_' + st);
      len[last] = Number(s); continue;
    }
    if (ch === ',') { if (cur === -1) return bad('text_after_root'); i++; expectNode = true; continue; }
    if (ch === ')') { if (cur < 0 || depth < 1) return bad('unbalanced_brackets'); if (!kids[cur].length) return bad('empty_group');
      last = cur; cur = parent[cur]; depth--; i++;
      e = skip(); if (e) return e;
      if (i < n && !delim.includes(text[i])) { const r = readLabel(); if (r.err) return r.err; }   // internal label, ignored
      else if (text[i] === "'") { const r = readLabel(); if (r.err) return r.err; }
      continue;
    }
    if (ch === ';') { if (depth !== 0) return bad('unbalanced_brackets'); done = true; i++; continue; }
    return bad('unexpected_character_at_' + i);
  }
  if (!done) return bad(depth ? 'unbalanced_brackets' : 'missing_semicolon');
  e = skip(); if (e) return e;
  if (i < n) return bad('text_after_semicolon');
  // the root is node 0; every other node needs a length
  const N = parent.length, dep = new Float64Array(N), tips = [], seen = new Map();
  for (let v = 1; v < N; v++) {
    if (len[v] === null) return { reason: 'branch_length_missing', node: name[v] ?? 'internal' };
    if (!(len[v] >= 0) || !Number.isFinite(len[v])) return { reason: 'negative_branch_length', node: name[v] ?? 'internal' };
    dep[v] = dep[parent[v]] + len[v];   // parents are created before their children
    if (!kids[v].length) {
      const nm = name[v];
      if (nm === null || nm === '__proto__' || nm.length > 200) return { reason: 'bad_tip_name', name: nm };
      if (seen.has(nm)) return { reason: 'duplicate_tip', name: nm };
      seen.set(nm, tips.length); tips.push(v);
    }
  }
  if (tips.length > MAX_TIPS) return { reason: 'tree_too_large', max: MAX_TIPS };
  if (tips.length < 2) return bad('fewer_than_two_tips');
  // covariance: for each internal node, tips in different child subtrees share the path to it
  const m = tips.length, C = Array.from({ length: m }, () => new Float64Array(m)), under = new Array(N);
  const tipIndex = new Int32Array(N).fill(-1); tips.forEach((v, k) => { tipIndex[v] = k; C[k][k] = dep[v]; });
  for (let v = N - 1; v >= 0; v--) {
    if (!kids[v].length) { under[v] = [tipIndex[v]]; continue; }
    const groups = kids[v].map(c => under[c]);
    for (let a = 0; a < groups.length; a++) for (let b = a + 1; b < groups.length; b++)
      for (const s of groups[a]) for (const t of groups[b]) C[s][t] = C[t][s] = dep[v];
    under[v] = [].concat(...groups); for (const c of kids[v]) under[c] = null;
  }
  return { tips: tips.map(v => ({ name: name[v], depth: dep[v] })), index: seen, C, nodes: { parent, len, kids, name } };
}

export function createPhylo({ dist }) {
  // tree + species + y -> { C (rows of the data's species), y, n } or a refusal
  function prepare(id, q, minN) {
    const t = parseNewick(q.tree);
    if (t.reason) return refuse(id, t.reason, Object.fromEntries(Object.entries(t).filter(([k]) => k !== 'reason')));
    const sp = readNames(id, q.species, isList(q.species) ? q.species.length : -1, 'species'); if (sp.ok === false) return sp;
    const names = sp.names, n = names.length;
    if (n < minN) return refuse(id, 'too_few_species', { min: minN });
    if (n > MAX_N) return refuse(id, 'too_large', { species: n, max: MAX_N });
    const at = names.map(s => t.index.get(s));
    const miss = at.findIndex(v => v === undefined); if (miss >= 0) return refuse(id, 'species_not_in_tree', { species: names[miss] });
    if (!isList(q.y)) return refuse(id, 'y_missing');
    if (q.y.length !== n || !Array.from(q.y).every(v => fin(v) && Math.abs(v) <= 1e100)) return refuse(id, 'bad_y', { needed: n });
    const C = at.map(a => Float64Array.from(at, b => t.C[a][b]));
    if (at.some(a => !(t.C[a][a] > 0))) return refuse(id, 'tip_at_root');
    const warnings = [];
    if (t.tips.length > n) warnings.push('tips_without_data_dropped');
    if (n < 20) warnings.push('fewer_than_20_species_signal_estimates_unreliable');
    return { C, y: Array.from(q.y), n, names, warnings, dropped: t.tips.length - n };
  }
  const withLambda = (C, lam) => C.map((r, i) => Float64Array.from(r, (v, j) => (i === j ? v : lam * v)));
  // profile log-likelihood of a GLS fit with covariance C_lambda (ML; sigma^2 = rss / n)
  function profile(C, X, y, lam) {
    const L = cholesky(withLambda(C, lam)); if (!L) return null;
    const f = gls(L, X, y); if (!f) return null;
    const n = y.length, s2 = f.rss / n;
    return { f, L, s2, logLik: -0.5 * n * Math.log(2 * Math.PI * s2) - 0.5 * cholLogDet(L) - n / 2 };
  }
  // Pagel's lambda by maximum likelihood. With D the diagonal of C and R = D^-1/2 C D^-1/2 = U diag(w) U', C_lambda =
  // D^1/2 U diag(lambda w + 1 - lambda) U' D^1/2: one eigen decomposition, then each likelihood is O(n p^2).
  function lambdaMl(C, X, y) {
    const n = y.length, p = X[0].length, dh = C.map((r, i) => Math.sqrt(r[i]));
    const e = symEigen(C.map((r, i) => r.map((v, j) => v / (dh[i] * dh[j])))); if (!e) return null;
    let sumLogD = 0; for (let i = 0; i < n; i++) sumLogD += 2 * Math.log(dh[i]);
    const U = e.vectors, w = e.values;
    const yt = new Float64Array(n), Xt = Array.from({ length: n }, () => new Float64Array(p));
    for (let k = 0; k < n; k++) { let s = 0; for (let i = 0; i < n; i++) s += U[i][k] * y[i] / dh[i]; yt[k] = s;
      for (let j = 0; j < p; j++) { let t = 0; for (let i = 0; i < n; i++) t += U[i][k] * X[i][j] / dh[i]; Xt[k][j] = t; } }
    const wmax = Math.max(w[0], 1);
    const nll = lam => {
      const ev = w.map(v => lam * v + 1 - lam);
      if (ev.some(v => !(v > 1e-12 * wmax))) return Infinity;
      const A = Array.from({ length: p }, () => new Array(p).fill(0)), b = new Array(p).fill(0);
      let logdet = sumLogD;
      for (let k = 0; k < n; k++) { const iv = 1 / ev[k], xk = Xt[k]; logdet += Math.log(ev[k]);
        for (let a = 0; a < p; a++) { b[a] += xk[a] * yt[k] * iv; for (let c = 0; c <= a; c++) A[a][c] += xk[a] * xk[c] * iv; } }
      for (let a = 0; a < p; a++) for (let c = 0; c < a; c++) A[c][a] = A[a][c];
      const L = cholesky(A); if (!L) return Infinity;
      const coef = cholSolve(L, b);
      let rss = 0; for (let k = 0; k < n; k++) { let f = 0; for (let a = 0; a < p; a++) f += Xt[k][a] * coef[a]; rss += (yt[k] - f) ** 2 / ev[k]; }
      if (!(rss > 0)) return Infinity;
      return 0.5 * n * Math.log(2 * Math.PI * rss / n) + 0.5 * logdet + n / 2;
    };
    const r = gridBrent(nll, 0, 1, 40);
    return Number.isFinite(r.f) ? r.x : null;
  }

  function phylogeneticSignal(input, options = {}) {
    const id = 'phylogenetic_signal', q = plain(input) ? input : {}, o = plain(options) ? options : {};
    const sd = readSeed(id, o.seed); if (sd.ok === false) return sd;
    const pq = readWhole(id, o.permutations, 999, 99, 99999, 'bad_permutations'); if (pq.ok === false) return pq;
    const P = prepare(id, q, 3); if (P.ok === false) return P;
    const { C, y, n } = P;
    if (Math.min(pq.value + 1, 1e18) * n * n > MAX_PERM_WORK) return refuse(id, 'too_large', { work: (pq.value + 1) * n * n, max: MAX_PERM_WORK });
    const L = cholesky(C); if (!L) return refuse(id, 'not_positive_definite');
    const Ci = Array.from({ length: n }, (_, j) => { const e = new Float64Array(n); e[j] = 1; return cholSolve(L, e); });
    const Ci1 = new Float64Array(n); let s11 = 0;
    for (let i = 0; i < n; i++) { let s = 0; for (let j = 0; j < n; j++) s += Ci[i][j]; Ci1[i] = s; s11 += s; }
    let trC = 0; for (let i = 0; i < n; i++) trC += C[i][i];
    const expected = (trC - n / s11) / (n - 1);
    const Kof = v => {
      let a = 0; for (let i = 0; i < n; i++) a += Ci1[i] * v[i]; a /= s11;
      let ss = 0, sc = 0;
      for (let i = 0; i < n; i++) { const ri = v[i] - a; ss += ri * ri; let t = 0; const Cr = Ci[i]; for (let j = 0; j < n; j++) t += Cr[j] * (v[j] - a); sc += ri * t; }
      return sc > 0 ? ss / sc / expected : null;
    };
    const K = Kof(y);
    if (K === null) return refuse(id, 'no_spread');
    const tol = 1e-12 * Math.max(1, K), yp = new Float64Array(n);
    let hits = 0;
    const run = permutations(n, pq.value, sd.seed, p => { for (let i = 0; i < n; i++) yp[i] = y[p[i]]; const k = Kof(yp); if (k !== null && k >= K - tol) hits++; });
    // Pagel's lambda
    const X = y.map(() => [1]);
    const lam = lambdaMl(C, X, y);
    let lambda = null;
    if (lam !== null) {
      const p = profile(C, X, y, lam), p0 = profile(C, X, y, 0), p1 = profile(C, X, y, 1);
      const lr0 = p0 ? Math.max(0, 2 * (p.logLik - p0.logLik)) : null, lr1 = p1 ? Math.max(0, 2 * (p.logLik - p1.logLik)) : null;
      lambda = { lambda: lam, logLikelihood: p.logLik, sigma2: p.s2, mean: p.f.coef[0],
        testZero: lr0 === null ? null : { statistic: lr0, p: dist.chi2Sf(lr0, 1) }, testOne: lr1 === null ? null : { statistic: lr1, p: dist.chi2Sf(lr1, 1) } };
    }
    return {
      species: n, tipsDropped: P.dropped,
      blombergK: { K, p: hits / run.count, exact: run.exact, permutations: run.count - 1, seed: sd.seed, expectedMse: expected },
      pagelLambda: lambda, warnings: P.warnings.concat(lambda ? [] : ['pagel_lambda_not_estimated']),
      caution: 'phylogenetic_signal_does_not_imply_niche_conservatism',
    };
  }

  function pgls(input, options = {}) {
    const id = 'pgls', q = plain(input) ? input : {}, o = plain(options) ? options : {};
    const lo = o.lambda === undefined ? 1 : o.lambda;
    if (lo !== 'ml' && !(fin(lo) && lo >= 0 && lo <= 1)) return refuse(id, 'bad_lambda');
    const level = o.level === undefined ? 0.95 : o.level;
    if (!fin(level) || level < 0.5 || level >= 1) return refuse(id, 'bad_level');
    if (!isList(q.x)) return refuse(id, 'bad_x');
    const cols = q.x.length && fin(q.x[0]) ? [q.x] : Array.from(q.x);
    if (!cols.length || cols.length > 20) return refuse(id, 'bad_x', { maxColumns: 20 });
    const P = prepare(id, q, cols.length + 3); if (P.ok === false) return P;
    const { C, y, n } = P, p = cols.length + 1;
    for (const c of cols) if (!isList(c) || c.length !== n || !Array.from(c).every(v => fin(v) && Math.abs(v) <= 1e100)) return refuse(id, 'bad_x', { needed: n });
    let names = cols.map((_, j) => 'x' + (j + 1));
    if (q.xNames !== undefined) { const r = readNames(id, q.xNames, cols.length, 'x_names'); if (r.ok === false) return r; names = r.names; }
    const X = y.map((_, i) => [1, ...cols.map(c => c[i])]);
    if (leastSquares(X, y).rank < p) return refuse(id, 'x_collinear');   // a constant or repeated column (code review of batch 10)
    let lam = lo;
    if (lo === 'ml') { lam = lambdaMl(C, X, y); if (lam === null) return refuse(id, 'not_positive_definite'); }
    const pr = profile(C, X, y, lam);
    if (!pr) return refuse(id, 'not_positive_definite');
    const { f } = pr, df = n - p;
    // rank check: the coefficient covariance must be finite and positive on the diagonal
    if (f.cov.some((r, j) => !(r[j] > 0) || !Number.isFinite(r[j]))) return refuse(id, 'x_collinear');
    const s2 = f.rss / df, tq = Math.abs(dist.tInv((1 - level) / 2, df));
    const coefficients = ['intercept', ...names].map((nm, j) => {
      const se = Math.sqrt(s2 * f.cov[j][j]), t = f.coef[j] / se;
      return { term: nm, estimate: f.coef[j], se, t, df, p: dist.tTwoSided(t, df), lower: f.coef[j] - tq * se, upper: f.coef[j] + tq * se };
    });
    return {
      species: n, tipsDropped: P.dropped, lambda: lam, lambdaSource: lo === 'ml' ? 'ml' : (lo === 1 ? 'brownian_motion' : 'given'),
      coefficients, sigma2: s2, logLikelihood: pr.logLik, level, residuals: f.resid, warnings: P.warnings,
    };
  }
  // Phylogenetically independent contrasts (statistics batch 13, 8 Dec 2026): independentContrasts({ tree, species, y, x }, { level }).
  // Felsenstein J (1985) Phylogenies and the comparative method. Am Nat 125: 1-15. The tree is pruned to the species with
  // data (a node left with one child is joined to it, the branch lengths added; a root left with one child gives way to
  // it); every remaining internal node must have two children (tree_not_bifurcating otherwise, as the method needs). Up
  // the tree, at a node with children i, j (values x_i, x_j, branch lengths v_i, v_j as corrected so far): raw contrast
  // x_i - x_j (first child minus second, in Newick order), standardised contrast (x_i - x_j) / sqrt(v_i + v_j), the node's
  // value (x_i / v_i + x_j / v_j) / (1 / v_i + 1 / v_j), and its branch lengthened by v_i v_j / (v_i + v_j). n species give
  // n - 1 contrasts; the root value is the generalised least squares estimate of the ancestral state. With x: the
  // contrasts of y are regressed on those of x through the origin (Garland, Harvey and Ives 1992, Syst Biol 41: 18-32; signs
  // set so every x contrast is positive, which does not change the slope): slope, its t test on n - 2 df and interval,
  // and the correlation through the origin; the slope equals the Brownian-motion PGLS slope. Diagnostic (Garland et al.
  // 1992): the correlation of the absolute standardised contrasts with their standard deviations sqrt(v_i + v_j), one per
  // trait; a clear trend means the branch lengths do not standardise the contrasts.
  // Refusals: as pgls, plus tree_not_bifurcating, zero_branch_sum, bad_x (lengths), too_few_species (3).
  function independentContrasts(input, options = {}) {
    const id = 'independent_contrasts', q = plain(input) ? input : {}, o = plain(options) ? options : {};
    const level = o.level === undefined ? 0.95 : o.level;
    if (!fin(level) || level < 0.5 || level >= 1) return refuse(id, 'bad_level');
    const t = parseNewick(q.tree);
    if (t.reason) return refuse(id, t.reason, Object.fromEntries(Object.entries(t).filter(([k]) => k !== 'reason')));
    const sp = readNames(id, q.species, isList(q.species) ? q.species.length : -1, 'species'); if (sp.ok === false) return sp;
    const names = sp.names, n = names.length;
    if (n < 3) return refuse(id, 'too_few_species', { min: 3 });
    if (n > MAX_N) return refuse(id, 'too_large', { species: n, max: MAX_N });
    const row = new Map(); names.forEach((s, i) => row.set(s, i));
    for (const s of names) if (!t.index.has(s)) return refuse(id, 'species_not_in_tree', { species: s });
    const trait = v => (isList(v) && v.length === n && Array.from(v).every(z => fin(z) && Math.abs(z) <= 1e100) ? Array.from(v) : null);
    if (!isList(q.y)) return refuse(id, 'y_missing');
    const Y = trait(q.y); if (!Y) return refuse(id, 'bad_y', { needed: n });
    let X = null; if (q.x !== undefined) { X = trait(q.x); if (!X) return refuse(id, 'bad_x', { needed: n }); }
    // prune: res[v] = null or { k (new node), len }
    const { parent, len, kids, name } = t.nodes, N = parent.length, res = new Array(N).fill(null);
    const nk = [], tipOf = [];   // new nodes, children before parents
    for (let v = N - 1; v >= 0; v--) {
      const ln = v === 0 ? 0 : len[v];
      if (!kids[v].length) { if (row.has(name[v])) { nk.push(null); tipOf.push(row.get(name[v])); res[v] = { k: nk.length - 1, len: ln }; } continue; }
      const kept = kids[v].map(c => res[c]).filter(Boolean);
      for (const c of kids[v]) res[c] = null;
      if (!kept.length) continue;
      if (kept.length === 1) { res[v] = { k: kept[0].k, len: kept[0].len + ln }; continue; }
      if (kept.length > 2) return refuse(id, 'tree_not_bifurcating');
      nk.push(kept); tipOf.push(-1); res[v] = { k: nk.length - 1, len: ln };
    }
    const root = res[0].k;
    // node values per trait, corrected lengths, contrasts
    const traits = X ? [Y, X] : [Y], M = nk.length;
    const val = traits.map(() => new Float64Array(M)), vlen = new Float64Array(M), tipsUnder = new Array(M);
    // branch length of each new node: from its { k, len } record in its parent's list
    const blen = new Float64Array(M);
    for (let k = 0; k < M; k++) if (nk[k]) for (const c of nk[k]) blen[c.k] = c.len;
    const out = [];
    for (let k = 0; k < M; k++) {
      if (!nk[k]) { traits.forEach((tr, a) => { val[a][k] = tr[tipOf[k]]; }); vlen[k] = blen[k]; tipsUnder[k] = [names[tipOf[k]]]; continue; }
      const [i, j] = nk[k].map(c => c.k), vi = vlen[i], vj = vlen[j], s = vi + vj;
      if (!(s > 0)) return refuse(id, 'zero_branch_sum', { tips: tipsUnder[i].concat(tipsUnder[j]).slice(0, 10) });
      const c = traits.map((_, a) => val[a][i] - val[a][j]);
      traits.forEach((_, a) => { val[a][k] = vi === 0 ? val[a][i] : vj === 0 ? val[a][j] : (val[a][i] / vi + val[a][j] / vj) / (1 / vi + 1 / vj); });
      vlen[k] = (k === root ? 0 : blen[k]) + vi * vj / s;
      tipsUnder[k] = tipsUnder[i].concat(tipsUnder[j]);
      out.push({ tips: [tipsUnder[i], tipsUnder[j]], variance: s, raw: c, standardised: c.map(v => v / Math.sqrt(s)) });
      tipsUnder[i] = tipsUnder[j] = null;
    }
    const m = out.length;   // n - 1
    const corr = (a, b) => { let ma = 0, mb = 0; for (let i = 0; i < a.length; i++) { ma += a[i]; mb += b[i]; } ma /= a.length; mb /= b.length;
      let sab = 0, saa = 0, sbb = 0; for (let i = 0; i < a.length; i++) { sab += (a[i] - ma) * (b[i] - mb); saa += (a[i] - ma) ** 2; sbb += (b[i] - mb) ** 2; }
      return saa > 0 && sbb > 0 ? sab / Math.sqrt(saa * sbb) : null; };
    const sds = out.map(c => Math.sqrt(c.variance));
    const diagnostics = traits.map((_, a) => ({ trait: a === 0 ? 'y' : 'x', correlationAbsContrastWithSd: corr(out.map(c => Math.abs(c.standardised[a])), sds) }));
    let regression = null;
    if (X) {
      let sxy = 0, sxx = 0, syy = 0;
      for (const c of out) { const [cy, cx] = c.standardised, sg = cx < 0 ? -1 : 1; sxy += sg * cy * sg * cx; sxx += cx * cx; syy += cy * cy; }
      if (!(sxx > 0)) return refuse(id, 'bad_x', { why: 'no_spread_in_x_contrasts' });
      const b = sxy / sxx; let rss = 0; for (const c of out) rss += (c.standardised[0] - b * c.standardised[1]) ** 2;
      const df = m - 1, se = Math.sqrt(rss / df / sxx), tt = b / se, tq = Math.abs(dist.tInv((1 - level) / 2, df));
      regression = { slope: b, se, t: tt, df, p: dist.tTwoSided(tt, df), lower: b - tq * se, upper: b + tq * se, level,
        correlationThroughOrigin: syy > 0 ? sxy / Math.sqrt(sxx * syy) : null, through: 'origin', xContrastsPositivised: true };
    }
    return {
      species: n, tipsDropped: t.tips.length - n, contrasts: out.map(c => ({ tips: c.tips, variance: c.variance,
        y: { raw: c.raw[0], standardised: c.standardised[0] }, ...(X ? { x: { raw: c.raw[1], standardised: c.standardised[1] } } : {}) })),
      rootValue: { y: val[0][root], ...(X ? { x: val[1][root] } : {}) }, rootVariance: vlen[root],
      regression, diagnostics, warnings: [...(t.tips.length > n ? ['tips_without_data_dropped'] : []), ...(n < 20 ? ['fewer_than_20_species'] : [])],
    };
  }
  return { phylogeneticSignal, pgls, independentContrasts };
}
