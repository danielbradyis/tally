// R cross-check, set 4: repeated-measures MANOVA (car::Anova idata/idesign), QDA and leave-one-out
// classification (MASS qda, lda CV = TRUE), hclust (single, complete, average, ward.D2), prcomp,
// cmdscale and the Hotelling T-squared chart (qcc::mqcc). References: r_mv4.json from make_r_mv4.R.
// Vectors and coordinates compared in absolute value (the sign is arbitrary).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { createMultivariate } from '../multivariate.mjs';
import { createRepeated } from '../repeated.mjs';
import { createClassify } from '../classify.mjs';
import { createChart } from '../chart.mjs';

const here = p => new URL(p, import.meta.url);
const ref = JSON.parse(readFileSync(here('r_mv4.json'), 'utf8'));
const la = await loadLinalg(readFileSync(here('../../linalg/pkg/tally_linalg.wasm')));
const dist = await loadDist();
const mv = createMultivariate({ la, dist }), rm = createRepeated({ la, dist }), cl = createClassify({ la }), ch = createChart({ la, dist });

let count = 0;
const near = (got, want, tol, what, out) => {
  if (Array.isArray(want)) { want.forEach((w, i) => near(got?.[i], w, tol, `${what}[${i}]`, out)); return; }
  count++;
  const floor = /(^|[ .])p( |$)/.test(what) ? 1e-300 : 1; // P values purely relative, so small P are checked too
  if (typeof want === 'string') { if (got !== want) out.push(`${what}: got ${got}, want ${want}`); return; }
  if (!(typeof got === 'number' && Math.abs(got - want) <= tol * Math.max(Math.abs(want), floor))) out.push(`${what}: got ${got}, want ${want}`);
};
const abs = M => M.map(r => (Array.isArray(r) ? r.map(Math.abs) : Math.abs(r)));

function cophenetic(h) {
  const n = h.n, C = Array.from({ length: n }, () => new Array(n).fill(0)), members = [];
  for (let i = 0; i < n; i++) members[i] = [i];
  h.merges.forEach((m, t) => {
    for (const a of members[m.a]) for (const b of members[m.b]) C[a][b] = C[b][a] = m.height;
    members[n + t] = members[m.a].concat(members[m.b]);
  });
  return C;
}

for (const c of ref.cases) {
  test(`R ${c.id}`, () => {
    const out = [], e = c.expect, a = c.args;
    if (c.fn === 'repeatedMeasures') {
      const r = rm.repeatedMeasures(a.data, a.design, { type: a.type });
      for (const [term, w] of Object.entries(e.multivariate)) {
        const row = r.multivariate.find(u => u.term === term);
        if (!row) { // a between term (or the between intercept): one column, the univariate F
          const b = r.between.find(u => u.term === term);
          if (!b) { out.push(`no row ${term}`); continue; }
          near(b.F, w.wilks.F, c.tol, `${term} between F`, out);
          near(b.p, w.wilks.p, c.tol, `${term} between p`, out);
          continue;
        }
        for (const k of ['wilks', 'pillai', 'hotellingLawley', 'roy']) for (const f of ['value', 'F', 'df1', 'df2', 'p']) near(row[k][f], w[k][f], c.tol, `${term} ${k}.${f}`, out);
      }
      for (const [term, w] of Object.entries(e.univariate)) {
        const row = r.univariate.find(u => u.term === term) ?? r.between.find(u => u.term === term);
        if (!row) { out.push(`no univariate row ${term}`); continue; }
        for (const f of ['SS', 'SSE', 'df1', 'df2', 'F', 'p']) near(row[f], w[f], c.tol, `${term} univariate ${f}`, out);
      }
      for (const [term, w] of Object.entries(e.corrections)) {
        const row = r.univariate.find(u => u.term === term);
        near(row.gg.epsilon, w.gg, c.tol, `${term} GG epsilon`, out); near(row.gg.p, w.ggP, c.tol, `${term} GG p`, out);
        near(row.hf.raw, w.hf, c.tol, `${term} HF epsilon`, out); near(row.hf.p, w.hfP, c.tol, `${term} HF p`, out);
      }
      for (const [term, w] of Object.entries(e.sphericity)) { // car repeats the test on every row of a within term
        const within = r.univariate.find(u => u.term === term).within, row = r.sphericity.find(u => u.within === within);
        near(row.W, w.W, c.tol, `${term} Mauchly W`, out); near(row.p, w.p, c.tol, `${term} Mauchly p (R)`, out); // R's second-order term (3 p), every q (stats-finish-1)
        if (w.q < 3) near(row.p, w.pAnderson, c.tol, `${term} Mauchly p (Anderson)`, out); // the second-order term is 0 when q < 3, so R and Anderson agree
      }
    } else if (c.fn === 'classify') {
      const q = cl.qda(a.X, a.groups, { priors: a.priors ?? undefined }).predict(a.new);
      near(q.posterior, e.qda.posterior, c.tol, 'qda posterior', out); near(q.classes, e.qda.classes, c.tol, 'qda class', out);
      for (const [key, method] of [['qdaCV', 'qda'], ['ldaCV', 'lda']]) {
        const v = cl.crossValidate(a.X, a.groups, { method, priors: a.priors ?? undefined });
        near(v.posterior, e[key].posterior, c.tol, `${key} posterior`, out); near(v.classes, e[key].classes, c.tol, `${key} class`, out);
      }
    } else if (c.fn === 'hclust') {
      const h = mv.hclust(a.D, a.method);
      near(h.merges.map(m => m.height).sort((x, y) => x - y), e.heights, c.tol, 'heights', out);
      near(cophenetic(h), e.cophenetic, c.tol, 'cophenetic', out);
      near(h.cut(3), e.cut3, 0, 'cut(3)', out);
    } else if (c.fn === 'pca') {
      const r = mv.pca(a.X, { scale: a.scale });
      near(r.sdev, e.sdev, c.tol, 'sdev', out); near(abs(r.loadings), e.rotation, c.tol, 'rotation', out); near(abs(r.scores), e.x, c.tol, 'x', out);
    } else if (c.fn === 'cmdscale') {
      const r = mv.cmdscale(a.D, { k: a.k });
      near(abs(r.points), e.points, c.tol, 'points', out); near(r.eigenvalues.map(u => u / r.eigenvalues[0]), e.eig.map(u => u / e.eig[0]), c.tol, 'eig / largest', out); // zero eigenvalues are rounding noise
      near(r.gof, e.gof, c.tol, 'gof', out);
    } else if (c.fn === 'hotellingChart') {
      const r = ch.hotellingChart(a.X, { size: a.size, alpha: a.alpha, newData: a.newData });
      near(r.phase1.T2, e.T2, c.tol, 'T2', out); near(r.phase1.ucl, e.ucl1, c.tol, 'UCL Phase I', out);
      assert.equal(typeof e.ucl2, 'number', 'Phase II limit missing from the reference'); near(r.phase2.T2, e.T2new, c.tol, 'T2 Phase II', out); near(r.phase2.ucl, e.ucl2, c.tol, 'UCL Phase II', out);
    }
    assert.deepEqual(out, [], out.slice(0, 8).join('\n'));
  });
}
test('mv4 compared values', t => { t.diagnostic(count + ' values compared with R'); assert.ok(count > 4000, `only ${count} values compared`); });

// Identities and deliberate errors for the new modules.
test('leave-one-out LDA equals lda refitted without each row (priors fixed)', () => {
  const c = ref.cases.find(u => u.id === 'class.sim.priors'), { X, groups, priors } = c.args;
  const v = cl.crossValidate(X, groups, { priors });
  X.forEach((x, i) => {
    const keep = X.filter((_, j) => j !== i), g = groups.filter((_, j) => j !== i);
    const post = mv.lda(keep, g, { priors }).predict([x]).posterior[0];
    post.forEach((u, k) => assert.ok(Math.abs(u - v.posterior[i][k]) < 1e-12, `row ${i}`));
  });
  assert.equal(v.correct, v.confusion.reduce((s, r, k) => s + r[k], 0));
  assert.equal(v.correct, v.classes.filter((u, i) => u === groups[i]).length);
});
test('Phase I individual T-squared values sum to (m - 1) p', () => {
  const c = ref.cases.find(u => u.id.startsWith('chart.temps')), r = ch.hotellingChart(c.args.X);
  assert.ok(Math.abs(r.phase1.T2.reduce((s, u) => s + u, 0) - 19 * 8) < 1e-9);
});
test('two within levels: the four statistics equal the univariate F', () => {
  const data = { g: ['a', 'a', 'a', 'b', 'b', 'b', 'b'], x: [1, 2, 4, 3, 5, 4, 6], y: [2, 2.5, 5, 5, 6.5, 4.2, 8] };
  const r = rm.repeatedMeasures(data, { responses: ['x', 'y'], within: { t: [1, 2] }, between: { terms: ['g'] } });
  for (const row of r.multivariate) {
    const u = r.univariate.find(w => w.term === row.term);
    for (const k of ['wilks', 'pillai', 'hotellingLawley', 'roy']) assert.ok(Math.abs(row[k].F - u.F) < 1e-9 * u.F, row.term + ' ' + k);
  }
});
test('new modules refuse bad input with a clear message', () => {
  const X = [[1, 2], [2, 1], [3, 4], [4, 3], [5, 7], [6, 5], [2, 2], [3, 1]];
  const g = ['a', 'a', 'a', 'a', 'b', 'b', 'b', 'b'];
  assert.throws(() => cl.qda(X.slice(0, 5), ['a', 'a', 'a', 'a', 'b']), /^TypeError: classify: qda: group "b" has 1 rows/);
  assert.throws(() => cl.qda(X, g.map((u, i) => (i === 0 ? null : u))), /label is missing/);
  assert.throws(() => cl.crossValidate(X, ['a', 'a', 'a', 'a', 'a', 'a', 'a', 'b']), /one row/);
  assert.throws(() => cl.crossValidate(X.slice(0, 6), g.slice(0, 2).concat(['b', 'b', 'b', 'b']), { method: 'qda' }), /held out/);
  assert.throws(() => cl.crossValidate(X, g, { method: 'knn' }), /method/);
  assert.throws(() => cl.crossValidate(X, g, { method: 'qda', covariance: 'ml' }), /applies to "lda" only/);
  assert.throws(() => cl.qda(X, g, { priors: { a: 0.5, b: 0.6 } }), /priors/);
  assert.throws(() => cl.qda(X.map(r => [r[0], 2 * r[0]]), g), /singular/);
  const data = { g: ['a', 'a', 'b', 'b', 'b'], x: [1, 2, 3, 4, 5], y: [2, 3, 3, 5, 6], z: [1, 1, 2, 2, 4], w: [3, 2, 1, 1, 2] };
  assert.throws(() => rm.repeatedMeasures(data, { responses: ['x', 'y', 'z'], within: { t: [1, 1, 2] } }), /exactly once/);
  assert.throws(() => rm.repeatedMeasures(data, { responses: ['x', 'y', 'z', 'w'], within: { a: [1, 1, 2, 2], b: [1, 2, 1, 1] } }), /exactly once/);
  assert.throws(() => rm.repeatedMeasures(data, { responses: ['x'], within: { t: [1] } }), /at least two/);
  assert.throws(() => rm.repeatedMeasures(data, { responses: ['x', 'y'], within: { t: [1, 2] }, between: { terms: ['t'] } }), /within factor/);
  assert.throws(() => rm.repeatedMeasures(data, { responses: ['x', 'y'], within: { t: [1, 2] }, between: { intercept: false } }), /intercept/);
  assert.throws(() => rm.repeatedMeasures(data, { responses: ['x', 'q'], within: { t: [1, 2] } }), /"q" is missing/);
  assert.throws(() => rm.repeatedMeasures(data, { responses: ['x', 'y'], within: { t: [1, 2] } }, { type: 4 }), /type/);
  assert.throws(() => rm.repeatedMeasures(data, { responses: ['x', 'y', 'z', 'w'], within: { a: [1, 1, 2, 2], b: [1, 2, 1, 2] }, withinTerms: ['a', 'a'] }), /overlap/);
  assert.throws(() => rm.repeatedMeasures({ ...data, x: [1, 2, NaN, 4, 5] }, { responses: ['x', 'y'], within: { t: [1, 2] } }), /finite/);
  assert.throws(() => ch.hotellingChart(X, { size: 3 }), /multiple/);
  assert.throws(() => ch.hotellingChart(X.slice(0, 3)), /more than p \+ 1/);
  assert.throws(() => ch.hotellingChart(X, { alpha: 0 }), /alpha/);
  assert.throws(() => ch.hotellingChart(X, { newData: [[1, 2, 3]] }), /columns/);
  assert.throws(() => ch.hotellingChart(X.map(r => [r[0], 2 * r[0]])), /singular/);
});
