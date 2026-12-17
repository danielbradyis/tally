// Multivariate methods against reference numbers (test/refs.json: SciPy, scikit-learn,
// statsmodels, NumPy; numbers only), identities, the tie rule and deliberate errors.
// Run: npm test. Eigenvector signs are normalised on both sides before comparison.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { createMultivariate, euclidean, HCLUST_MAX } from '../multivariate.mjs';
import { fixSigns, createMat, crossprod, transpose } from '../mat.mjs';

const here = p => new URL(p, import.meta.url);
const refs = JSON.parse(readFileSync(here('./refs.json'), 'utf8'));
const cases = new Map(refs.cases.map(c => [c.id, c]));
const la = await loadLinalg(readFileSync(here('../../linalg/pkg/tally_linalg.wasm')));
const mv = createMultivariate({ la, dist: await loadDist() });
const used = new Set();
const ref = id => { used.add(id); return cases.get(id); };

function near(got, want, tol, what) {
  if (Array.isArray(want)) {
    assert.equal(got.length, want.length, what + ': length');
    want.forEach((w, i) => near(got[i], w, tol, what + '[' + i + ']'));
  } else {
    assert.ok(Number.isFinite(got) && Math.abs(got - want) <= tol.abs + tol.rel * Math.abs(want), `${what}: got ${got}, expected ${want}`);
  }
}
const signed = M => fixSigns(M).V;
const abs = M => M.map(r => r.map(Math.abs));
const firstCols = (M, k) => M.map(r => r.slice(0, k));
const stat = (got, want, tol, what) => { for (const key of ['value', 'F', 'df1', 'df2', 'p']) near(got[key], want[key], tol, what + '.' + key); };

for (const id of ['MV.pca.cov', 'MV.pca.cor', 'MV.pca.wide']) test(id, () => {
  const c = ref(id), e = c.expect, r = mv.pca(c.args.X, { scale: c.args.scale });
  near(r.variances, e.variances, c.tol, 'variances');
  if (e.proportion) near(r.proportion, e.proportion, c.tol, 'proportion');
  // Loadings and scores of a component with a clear eigenvalue gap; tolerance loosened by the gap.
  const tol = { rel: 1e-7, abs: 1e-7 };
  near(signed(r.loadings), e.loadings, tol, 'loadings');
  near(signed(r.scores), e.scores, tol, 'scores');
  if (e.loadingsEigh) near(signed(r.loadings), e.loadingsEigh, tol, 'loadings (eigh)');
  // Stated sign rule: the largest |loading| of each component is positive.
  for (let j = 0; j < r.k; j++) { const col = r.loadings.map(row => row[j]); assert.ok(col[col.map(Math.abs).indexOf(Math.max(...col.map(Math.abs)))] > 0); }
  near(r.variances.reduce((s, v) => s + v, 0), r.totalVariance, { rel: 1e-10, abs: 1e-12 }, 'total variance');
});

test('MV.hotelling.one', () => {
  const c = ref('MV.hotelling.one'), r = mv.hotellingOne(c.args.X, c.args.mu);
  for (const k of Object.keys(c.expect)) near(r[k], c.expect[k], c.tol, k);
  assert.equal(r.exact, true);
});
test('MV.hotelling.two', () => {
  const c = ref('MV.hotelling.two'), r = mv.hotellingTwo(c.args.X1, c.args.X2);
  for (const k of Object.keys(c.expect)) near(r[k], c.expect[k], c.tol, k);
});
test('Hotelling with one column is the t test squared', () => {
  const x = [1.2, 0.4, -0.3, 2.2, 1.9, 0.7, 1.1], n = x.length, m = x.reduce((s, v) => s + v, 0) / n;
  const s2 = x.reduce((s, v) => s + (v - m) ** 2, 0) / (n - 1);
  near(mv.hotellingOne(x.map(v => [v])).T2, n * m * m / s2, { rel: 1e-12, abs: 0 }, 'T2');
});

for (const id of ['MV.manova.oneway', 'MV.manova.additive', 'MV.manova.interaction']) test(id, () => {
  const c = ref(id), ps = mv.manova(c.args.model, c.args.data, { type: c.args.type });
  const mk = mv.manova(c.args.model, c.args.data, { type: c.args.type, hotellingLawley: 'mckeon' });
  assert.equal(ps.residual.df, c.expect.residualDf);
  for (const [label, e] of Object.entries(c.expect)) {
    if (label === 'residualDf') continue;
    const row = ps.row(label);
    assert.equal(row.df, e.df, label + ' df');
    near(row.eigenvalues, e.eigenvalues, c.tol, label + ' eigenvalues');
    stat(row.wilks, e.wilks, c.tol, label + ' wilks');
    stat(row.pillai, e.pillai, c.tol, label + ' pillai');
    stat(row.roy, e.roy, c.tol, label + ' roy');
    stat(row.hotellingLawley, e.hl, c.tol, label + ' hl (Pillai-Samson)');
    stat(mk.row(label).hotellingLawley, e.hlMckeon, c.tol, label + ' hl (McKeon)');
    assert.equal(row.roy.bound, row.s === 1 ? 'exact' : 'upper');
  }
});
for (const id of ['MV.manova.type3', 'MV.manova.type3.unbalanced']) test(id, () => {
  const c = ref(id), mk = mv.manova(c.args.model, c.args.data, { type: 3, hotellingLawley: 'mckeon' });
  for (const [label, e] of Object.entries(c.expect)) {
    stat(mk.row(label).wilks, e.wilks, c.tol, label + ' wilks');
    stat(mk.row(label).pillai, e.pillai, c.tol, label + ' pillai');
    stat(mk.row(label).roy, e.roy, c.tol, label + ' roy');
    stat(mk.row(label).hotellingLawley, e.hlMckeon, c.tol, label + ' hl (McKeon)');
  }
});
test('MV.manova.type1.unbalanced', () => {
  const c = ref('MV.manova.type1.unbalanced'), r = mv.manova(c.args.model, c.args.data, { type: 1 });
  for (const [label, e] of Object.entries(c.expect)) {
    near(r.row(label).wilks.value, e.wilksValue, c.tol, label + ' wilks');
    near(r.row(label).pillai.value, e.pillaiValue, c.tol, label + ' pillai');
  }
  // In unbalanced data the three types differ for the first main effect.
  const t2 = mv.manova(c.args.model, c.args.data, { type: 2 }), t3 = mv.manova(c.args.model, c.args.data, { type: 3 });
  assert.ok(Math.abs(r.row('g').wilks.value - t2.row('g').wilks.value) > 1e-6);
  assert.ok(Math.abs(t2.row('g').wilks.value - t3.row('g').wilks.value) > 1e-6);
  near(t2.row('g:h').wilks.value, t3.row('g:h').wilks.value, { rel: 1e-9, abs: 0 }, 'interaction, types 2 and 3');
});
test('MV.manova.twogroups: all four statistics equal the two-sample Hotelling test', () => {
  const c = ref('MV.manova.twogroups'), e = c.expect, row = mv.manova(c.args.model, c.args.data).row('g');
  for (const s of [row.wilks, row.pillai, row.hotellingLawley, row.roy]) {
    near(s.F, e.F, c.tol, 'F'); near(s.df1, e.df1, c.tol, 'df1'); near(s.df2, e.df2, c.tol, 'df2'); near(s.p, e.p, c.tol, 'p');
    assert.equal(s.exact, true);
  }
  near(row.hotellingLawley.value, e.hl, c.tol, 'trace');
});
test('MANOVA with one response is the univariate F test', () => {
  const c = cases.get('MV.manova.oneway'), d = c.args.data;
  const r = mv.manova({ responses: ['y1'], terms: ['g'] }, d).row('g');
  const groups = {}; d.g.forEach((g, i) => (groups[g] ??= []).push(d.y1[i]));
  const all = d.y1, gm = all.reduce((s, v) => s + v, 0) / all.length;
  let ssb = 0, ssw = 0;
  for (const ys of Object.values(groups)) { const m = ys.reduce((s, v) => s + v, 0) / ys.length; ssb += ys.length * (m - gm) ** 2; for (const y of ys) ssw += (y - m) ** 2; }
  const F = ssb / 2 / (ssw / (all.length - 3));
  for (const s of [r.wilks, r.pillai, r.hotellingLawley, r.roy]) near(s.F, F, { rel: 1e-10, abs: 0 }, 'F');
});

for (const id of ['MV.lda.proportional', 'MV.lda.given']) test(id, () => {
  const c = ref(id), e = c.expect, r = mv.lda(c.args.X, c.args.groups, c.args.priors ? { priors: c.args.priors } : {});
  const pr = r.predict(c.args.new);
  near(pr.posterior, e.posterior, c.tol, 'posterior');
  assert.deepEqual(pr.classes, e.classes);
  near(r.predict(c.args.X).posterior, e.posteriorTrain, c.tol, 'training posterior');
  const ml = mv.lda(c.args.X, c.args.groups, { covariance: 'ml', ...(c.args.priors ? { priors: c.args.priors } : {}) });
  near(ml.predict(c.args.new).posterior, e.posteriorMl, c.tol, 'posterior (scikit-learn)');
  near(ml.predict(c.args.X).posterior, e.posteriorTrainMl, c.tol, 'training posterior (scikit-learn)');
  assert.deepEqual(ml.predict(c.args.new).classes, e.classesMl);
  near(r.eigenvalues, e.eigenvalues, c.tol, 'eigenvalues');
  near(signed(r.scaling), e.scaling, c.tol, 'scaling');
  near(r.scores, e.scores, c.tol, 'scores');
  near(pr.scores, e.newScores, c.tol, 'new scores');
  if (e.proportion) near(r.proportion, e.proportion, c.tol, 'proportion of trace');
  if (e.absScoresSklearn) near(abs(r.scores), e.absScoresSklearn, c.tol, '|scores| (scikit-learn)');
  // a' S a = 1 for each discriminant vector.
  const aSa = crossprod(r.scaling, r.pooled.map(row => r.scaling[0].map((_, j) => row.reduce((s, v, k) => s + v * r.scaling[k][j], 0))));
  near(aSa, [[1, 0], [0, 1]], { rel: 1e-9, abs: 1e-9 }, 'scaling normalisation');
});

for (const id of ['MV.cmdscale.euclid', 'MV.cmdscale.manhattan']) test(id, () => {
  const c = ref(id), e = c.expect, r = mv.cmdscale(c.args.D, { k: c.args.k ?? c.expect.k }); // engine-fix-2: the default is now 2 (R); the reference keeps every positive eigenvalue, so k is given
  assert.equal(r.k, e.k);
  near(r.eigenvalues, e.eigenvalues, { rel: 1e-8, abs: 1e-8 }, 'eigenvalues');
  near(signed(r.points), e.points, c.tol, 'points');
  near(r.gof, e.gof, c.tol, 'gof');
  if (e.pointsSklearn) near(signed(r.points), e.pointsSklearn, c.tol, 'points (scikit-learn)');
  if (e.pcaScores) near(signed(r.points), e.pcaScores, c.tol, 'points = PCA scores');
  if (e.negative) assert.equal(r.eigenvalues.filter(l => l < -1e-9).length, e.negative);
  if (id === 'MV.cmdscale.euclid') near(euclidean(r.points), c.args.D, c.tol, 'distances recovered');
});

for (const id of ['MV.hclust.ward', 'MV.hclust.average', 'MV.hclust.complete']) test(id, () => {
  const c = ref(id), e = c.expect, r = mv.hclust(c.args.D, c.args.method), n = r.n;
  near(r.merges.map(m => m.height), e.heights, c.tol, 'heights');
  assert.deepEqual(r.merges.map(m => m.size), e.sizes);
  for (const [k, want] of Object.entries(e.cut)) assert.deepEqual(r.cut(Number(k)), want, 'cut ' + k);
  // Cophenetic distances rebuilt from the merges.
  const members = Array.from({ length: n }, (_, i) => [i]), coph = Array.from({ length: n }, () => new Array(n).fill(0));
  r.merges.forEach((m, t) => {
    for (const i of members[m.a]) for (const j of members[m.b]) coph[i][j] = coph[j][i] = m.height;
    members[n + t] = members[m.a].concat(members[m.b]);
  });
  near(coph, e.cophenetic, c.tol, 'cophenetic');
  assert.deepEqual(r.order.slice().sort((a, b) => a - b), Array.from({ length: n }, (_, i) => i));
});
test('hclust tie rule: the pair holding the lowest-numbered observation merges first', () => {
  // Points on a line at 0, 1, 2, 3: three pairs tie at distance 1.
  const D = euclidean([[0], [1], [2], [3]]);
  const r = mv.hclust(D, 'complete');
  assert.deepEqual(r.merges.map(m => [m.a, m.b, m.height, m.size]), [[0, 1, 1, 2], [2, 3, 1, 2], [4, 5, 3, 4]]);
  assert.deepEqual(r.order, [0, 1, 2, 3]);
  assert.deepEqual(r.cut(2), [1, 1, 2, 2]);
  const a = mv.hclust(D, 'average');
  assert.deepEqual(a.merges.map(m => [m.a, m.b, m.height]), [[0, 1, 1], [2, 3, 1], [4, 5, 2]]);
  // An equilateral triangle: all three pairs tie; 0 and 1 merge, then 2 joins.
  const t = mv.hclust([[0, 2, 2], [2, 0, 2], [2, 2, 0]], 'average');
  assert.deepEqual(t.merges.map(m => [m.a, m.b, m.height]), [[0, 1, 2], [3, 2, 2]]);
  // Same data, observations relabelled: the rule follows the numbers, not the positions.
  const w = mv.hclust(euclidean([[3], [2], [1], [0]]), 'ward');
  assert.deepEqual(w.merges.slice(0, 2).map(m => [m.a, m.b]), [[0, 1], [2, 3]]);
});
test('hclust: Ward heights on two tight pairs (hand value)', () => {
  // Pairs {0,1} at (0,0),(0,2) and {2,3} at (4,0),(4,2): Ward height^2 = 2 n1 n2/(n1+n2) |c1-c2|^2 = 2*1*16 = 32.
  const r = mv.hclust(euclidean([[0, 0], [0, 2], [4, 0], [4, 2]]), 'ward');
  near(r.merges[2].height, Math.sqrt(32), { rel: 1e-12, abs: 0 }, 'height');
});

test('mat: generalised eigenproblem satisfies its definition', () => {
  const mat = createMat(la);
  const A = [[4, 1, 0], [1, 3, 1], [0, 1, 2]], B = [[2, 0.5, 0], [0.5, 1, 0.2], [0, 0.2, 3]];
  const e = mat.eigGen(A, B), V = e.vectors;
  for (let j = 0; j < 3; j++) {
    const v = V.map(r => r[j]);
    const Av = A.map(r => r.reduce((s, a, k) => s + a * v[k], 0)), Bv = B.map(r => r.reduce((s, a, k) => s + a * v[k], 0));
    near(Av, Bv.map(u => u * e.values[j]), { rel: 1e-10, abs: 1e-10 }, 'A v = lambda B v');
    near(v.reduce((s, u, k) => s + u * Bv[k], 0), 1, { rel: 1e-10, abs: 0 }, "v' B v");
  }
  assert.ok(e.values[0] >= e.values[1] && e.values[1] >= e.values[2]);
  assert.equal(mat.eigGen(A, [[1, 1, 0], [1, 1, 0], [0, 0, 1]]), null); // B singular
  assert.deepEqual(transpose([[1, 2], [3, 4]]), [[1, 3], [2, 4]]);
});

test('deliberate errors are refused with a clear message', () => {
  const X = [[1, 2], [2, 1], [3, 5], [4, 3]];
  const refuses = (fn, pattern) => assert.throws(fn, e => e instanceof TypeError && /^multivariate: /.test(e.message) && pattern.test(e.message));
  refuses(() => mv.pca([[1, NaN], [2, 3]]), /finite/);
  refuses(() => mv.pca([[1, 2], [2]]), /differ in length/);
  refuses(() => mv.pca([[1, 2]]), /two rows/);
  refuses(() => mv.pca([[1, 2], [1, 3], [1, 4]], { scale: true }), /constant/);
  refuses(() => mv.pca('x'), /array of rows/);
  refuses(() => mv.hotellingOne([[1, 2], [2, 3]]), /more rows/);
  refuses(() => mv.hotellingOne(X, [0]), /mu/);
  refuses(() => mv.hotellingOne([[1, 2], [2, 4], [3, 6], [4, 8]]), /singular/);
  refuses(() => mv.hotellingTwo(X, [[1, 2, 3], [2, 3, 4]]), /columns/);
  refuses(() => mv.hotellingTwo([[1, 2]], [[2, 3]]), /too few/);
  const d = { y1: [1, 2, 3, 4, 5, 6], y2: [2, 1, 4, 3, 6, 5.5], g: ['a', 'a', 'b', 'b', 'c', 'c'] };
  refuses(() => mv.manova({ responses: [], terms: ['g'] }, d), /responses/);
  refuses(() => mv.manova({ responses: ['y1', 'y1'], terms: ['g'] }, d), /twice/);
  refuses(() => mv.manova({ responses: ['y1', 'nope'], terms: ['g'] }, d), /missing/);
  refuses(() => mv.manova({ responses: ['y1', 'y2'], terms: ['g'] }, d, { type: 4 }), /type/);
  refuses(() => mv.manova({ responses: ['y1', 'y2'], terms: ['g'], weights: [1, 1, 1, 1, 1, 1] }, d), /weights/);
  refuses(() => mv.manova({ responses: ['y1', 'y2'], terms: ['g'] }, { ...d, y2: d.y1.map(v => 2 * v + 1) }), /singular/);
  refuses(() => mv.manova({ responses: ['y1', 'y2'], terms: ['g'] }, { ...d, y2: [1, 2, 3, 4, 5, Infinity] }), /finite/);
  refuses(() => mv.manova({ responses: ['y1', 'y2'], terms: ['g'] }, { y1: [1, 2, 3], y2: [2, 1, 4], g: ['a', 'b', 'c'] }), /too few/);
  refuses(() => mv.lda(X, ['a', 'a', 'a', 'a']), /two groups/);
  refuses(() => mv.lda(X, ['a', 'b']), /label per row/);
  refuses(() => mv.lda(X, ['a', 'a', 'b', null]), /missing/);
  refuses(() => mv.lda([[1, 2], [2, 4], [3, 6], [5, 10], [6, 12], [8, 16]], ['a', 'a', 'a', 'b', 'b', 'b']), /singular/);
  const X6 = [[1, 2], [2, 1], [3, 5], [4, 3], [6, 2], [5, 7]], g6 = ['a', 'a', 'a', 'b', 'b', 'b'];
  refuses(() => mv.lda(X6, g6, { priors: { a: 0.9, b: 0.3 } }), /priors/);
  refuses(() => mv.lda(X6, g6).predict([[1, 2, 3]]), /columns/);
  refuses(() => mv.lda(X6, g6, { covariance: 'x' }), /covariance/);
  refuses(() => mv.lda(X6, [1, 1, 1, '1', 'b', 'b']), /mixture/);
  refuses(() => mv.cmdscale([[0, 0, 0], [0, 0, 0], [0, 0, 0]]), /zero/);
  refuses(() => mv.cmdscale([[0, 1], [2, 0]]), /symmetric/);
  refuses(() => mv.cmdscale([[0, -1], [-1, 0]]), /negative/);
  refuses(() => mv.cmdscale([[1, 1], [1, 0]]), /diagonal/);
  refuses(() => mv.cmdscale([[0, 1, 2], [1, 0, 1]]), /square/);
  refuses(() => mv.cmdscale([[0, 1], [1, 0]], { k: 5 }), /positive eigenvalue/);
  const big = Array.from({ length: 1449 }, () => new Array(1449).fill(0));
  refuses(() => mv.cmdscale(big), /too large/);
  refuses(() => mv.hclust([[0, 1], [1, 0]], 'centroid'), /method/);
  refuses(() => mv.hclust([[0]], 'ward'), /two objects/);
  refuses(() => mv.hclust([[0, 1], [1, 0]]).cut(3), /whole number/);
  refuses(() => mv.hclust(Array.from({ length: HCLUST_MAX + 1 }, () => new Array(HCLUST_MAX + 1).fill(0))), /at most/);
});

test('results do not depend on the units of the columns', () => {
  const c = cases.get('MV.hotelling.one'), X = c.args.X, big = X.map(r => [r[0] * 1e9, r[1], r[2] * 1e-9]);
  const a = mv.hotellingOne(X), b = mv.hotellingOne(big);
  near(b.T2, a.T2, { rel: 1e-9, abs: 0 }, 'T2 after rescaling');
  const m = cases.get('MV.manova.oneway'), d = m.args.data, d2 = { ...d, y1: d.y1.map(v => v * 1e9), y3: d.y3.map(v => v * 1e-9) };
  near(mv.manova(m.args.model, d2).row('g').wilks.value, mv.manova(m.args.model, d).row('g').wilks.value, { rel: 1e-9, abs: 0 }, 'Wilks after rescaling');
  const l = cases.get('MV.lda.proportional'), XL = l.args.X.map(r => [r[0] * 1e9, r[1], r[2], r[3] * 1e-9]);
  near(mv.lda(XL, l.args.groups).eigenvalues, mv.lda(l.args.X, l.args.groups).eigenvalues, { rel: 1e-8, abs: 0 }, 'lda after rescaling');
  const tiny = mv.pca([[1e-12, 2], [2e-12, 3], [3e-12, 5]], { scale: true }), same = mv.pca([[1, 2], [2, 3], [3, 5]], { scale: true });
  near(tiny.variances, same.variances, { rel: 1e-9, abs: 0 }, 'correlation PCA of a small-valued column');
});
test('MANOVA marks terms that lose df (empty cell, aliased columns)', () => {
  const a = [], b = [], y1 = [], y2 = [];
  let s = 7; const rnd = () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648;
  for (const u of ['a0', 'a1']) for (const w of ['b0', 'b1', 'b2']) if (!(u === 'a0' && w === 'b0')) for (let r = 0; r < 4; r++) { a.push(u); b.push(w); y1.push(rnd()); y2.push(rnd()); }
  const r3 = mv.manova({ responses: ['y1', 'y2'], terms: ['a', 'b', 'a:b'] }, { a, b, y1, y2 }, { type: 3 });
  assert.equal(r3.row('a').df, 0); assert.equal(r3.row('a').reduced, true); assert.equal(r3.row('a').wilks, null);
  assert.equal(r3.row('a:b').df, 1); assert.equal(r3.row('a:b').reduced, true);
  const r2 = mv.manova({ responses: ['y1', 'y2'], terms: ['a', 'b', 'a:b'] }, { a, b, y1, y2 }, { type: 2 });
  assert.equal(r2.row('a').df, 1); assert.equal(r2.row('a').reduced, false);
  assert.equal(r2.residual.df, 20 - 5);
});

test('without the distributions module every p is NaN and nothing throws', () => {
  const bare = createMultivariate({ la }), c = cases.get('MV.hotelling.one');
  const r = bare.hotellingOne(c.args.X);
  assert.ok(Number.isNaN(r.p) && Number.isFinite(r.F));
});

test('every reference case is used', () => {
  assert.deepEqual([...cases.keys()].filter(id => !used.has(id)), []);
});
