// Set 5 against R (test/r_mv5.json, made by make_r_mv5.R: R 4.3.3, vegan 2.6.4, ca 0.72,
// FactoMineR 2.9; numbers only): RDA and CCA tests by term, margin and axis and scaled scores;
// MCA supplementary variables and individuals; PERMDISP by spatial median. Permutation P values
// are compared exactly: vegan is handed Tally's permutations. Also identities and errors.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { createConstrained } from '../constrained.mjs';
import { createMca } from '../mca.mjs';
import { createDistanceTests, brayCurtis, euclideanDistances } from '../distance-tests.mjs';

const here = p => new URL(p, import.meta.url);
const ref = JSON.parse(readFileSync(here('r_mv5.json'), 'utf8'));
const la = await loadLinalg(readFileSync(here('../../linalg/pkg/tally_linalg.wasm')));
const dist = await loadDist();
const co = createConstrained({ la, dist }), mc = createMca({ la }), dt = createDistanceTests({ la, dist });

const flat = a => (Array.isArray(a) ? a.flat(Infinity) : [a]);
function near(got, want, what, tol = 1e-10) {
  const G = flat(got), W = flat(want);
  assert.equal(G.length, W.length, what + ': length');
  W.forEach((w, i) => assert.ok(Number.isFinite(G[i]) && Math.abs(G[i] - w) <= tol * Math.max(Math.abs(w), 1), `${what}[${i}]: got ${G[i]}, want ${w}`));
}
// Flip the columns of each matrix in list by the signs that make A agree with B column by column.
const signsOf = (A, B) => A[0].map((_, j) => (A.reduce((s, r, i) => s + r[j] * B[i][j], 0) < 0 ? -1 : 1));
const flip = (M, s) => M.map(r => r.map((v, j) => v * s[j]));
const cols = (M, k) => M.map(r => r.slice(0, k));

for (const c of ref.cases.filter(c => c.fn === 'rda' || c.fn === 'cca')) {
  test(`${c.fn} by term, margin, axis and scores: ${c.id}`, () => {
    const model = { terms: c.terms, conditions: c.conditions };
    const e = c.expect;
    for (const by of ['terms', 'margin', 'axis']) {
      const r = co[c.fn](c.Y, model, c.data, { scale: c.scale, by, permutations: c.B, seed: c.seed });
      const w = e[by], k = w.df.length - 1, a = r.anova;
      assert.equal(a.by, by); assert.equal(a.rows.length, k, by + ': rows');
      assert.deepEqual(a.rows.map(x => x.df).concat(a.residual.df), w.df, by + ': df');
      near(a.rows.map(x => x.inertia).concat(a.residual.inertia), w.inertia, by + ': inertia');
      near(a.rows.map(x => x.F), w.F.slice(0, k), by + ': F');
      near(a.rows.map(x => x.p), w.p.slice(0, k), by + ': p (same permutations)', 1e-12);
      assert.equal(a.permutations, c.B);
    }
    if (!e.scaling1) return;
    const r = co[c.fn](c.Y, model, c.data, { scale: c.scale, permutations: 0 });
    const s = signsOf(r.siteConstraints, e.u);
    for (const sc of [1, 2, 3]) {
      const g = co.scores(r, { scaling: sc }), w = e['scaling' + sc];
      near(g.constant, w.const, 'const');
      near(flip(g.species, s), w.species, sc + ' species'); near(flip(g.sites, s), w.sites, sc + ' sites');
      near(flip(g.siteConstraints, s), w.constraints, sc + ' constraints'); near(flip(g.biplot, s), w.biplot, sc + ' biplot');
    }
  });
}

test('RDA by axis: the axis inertias sum to the constrained inertia; terms sum to it too', () => {
  const c = ref.cases.find(x => x.id === 'rda.A1+Management');
  const model = { terms: c.terms }, opt = { permutations: 19 };
  const t = co.rda(c.Y, model, c.data, { ...opt, by: 'terms' }), x = co.rda(c.Y, model, c.data, { ...opt, by: 'axis' });
  near(t.anova.rows.reduce((s, r) => s + r.inertia, 0), t.constrained, 'terms sum');
  near(x.anova.rows.reduce((s, r) => s + r.inertia, 0), x.constrained, 'axes sum');
  near(t.anova.rows.reduce((s, r) => s + r.df, 0), t.rank.constraints, 'terms df');
  // One term: by terms and by margin both equal the overall test.
  const one = co.rda(c.Y, { terms: ['A1'] }, c.data, { by: 'margin', permutations: 99, seed: 3 });
  near(one.anova.rows[0].F, one.test.F, 'F'); near(one.anova.rows[0].p, one.test.p, 'p', 1e-12);
});

test('RDA by term: an aliased term gets df 0 and no test; scores refuse bad input', () => {
  const c = ref.cases.find(x => x.id === 'rda.A1+Management');
  const data = { ...c.data, A2: c.data.A1.map(v => 2 * v) };
  const r = co.rda(c.Y, { terms: ['A1', 'A2', 'Management'] }, data, { by: 'terms', permutations: 19 });
  assert.equal(r.anova.rows[1].df, 0); assert.ok(r.anova.rows[1].reduced); assert.ok(Number.isNaN(r.anova.rows[1].p));
  assert.throws(() => co.rda(c.Y, { terms: ['A1'] }, c.data, { by: 'axes' }), /constrained: rda: by must be/);
  assert.throws(() => co.scores({}, {}), /constrained: scores: expected/);
  assert.throws(() => co.scores(r, { scaling: 4 }), /scaling must be 0 to 3/);
  assert.throws(() => co.scores(r, { constant: -1 }), /constant must be a positive number/);
  assert.equal(co.rda(c.Y, { terms: ['A1'] }, c.data, { by: 'terms', permutations: 0 }).anova, null);
});

const AGE = { Age: ['young', 'mid', 'old'] }; // R's factor order
// MCA: Tally's categories sort levels by code point, as R factors here.
for (const c of ref.cases.filter(c => c.fn.startsWith('mca'))) {
  test(`MCA supplementary points: ${c.id}`, () => {
    const e = c.expect;
    if (c.fn === 'mcaSupCol') {
      const r = mc.mca(c.columns, { lambda: c.lambda, supColumns: c.sup, levels: AGE });
      const k = r.eigenvalues.length, s = signsOf(r.colStandard, cols(e.activeStandard, k));
      assert.deepEqual(r.supCategories.map(x => x.variable + ':' + x.level), e.levels);
      near(flip(r.supColStandard, s), cols(e.supStandard, k), 'sup standard');
      if (e.supPrincipal) near(flip(r.supColPrincipal, s), cols(e.supPrincipal, k), 'sup principal');
    } else if (c.fn === 'mcaSupColFM') {
      const r = mc.mca(c.columns, { lambda: 'indicator', supColumns: c.sup, levels: AGE });
      const k = 12, s = signsOf(cols(r.colPrincipal, k), e.activePrincipal);
      near(r.singularValues.slice(0, k), e.sv, 'sv');
      near(flip(cols(r.supColPrincipal, k), s), e.supPrincipal, 'sup principal');
    } else {
      const take = (rows, keep) => Object.fromEntries(Object.entries(c.columns).map(([n, v]) => [n, v.filter((_, i) => keep(i + 1))]));
      const sup = take(c.columns, i => c.supRows.includes(i)), active = take(c.columns, i => !c.supRows.includes(i));
      const r = mc.mca(active, { lambda: 'indicator', supRows: sup });
      const k = 12, s = signsOf(cols(r.colPrincipal, k), e.activePrincipal);
      near(r.singularValues.slice(0, k), e.sv, 'sv');
      near(flip(cols(r.supRowPrincipal, k), s), e.supPrincipal, 'sup individuals');
    }
  });
}

test('MCA: a supplementary copy of an active variable, or of the active rows, lands on them (all three forms)', () => {
  const c = ref.cases.find(x => x.fn === 'mcaSupCol');
  for (const lambda of ['indicator', 'Burt', 'adjusted']) {
    const r = mc.mca(c.columns, { lambda, supColumns: { copy: c.columns.B }, supRows: c.columns });
    near(r.supColStandard, r.colStandard.slice(5, 10), lambda + ' standard', 1e-10);
    near(r.supColPrincipal, r.colPrincipal.slice(5, 10), lambda + ' principal', 1e-10);
    near(r.supRowPrincipal, r.rowPrincipal, lambda + ' rows', 1e-10);
  }
  const arr = mc.mca([c.columns.A, c.columns.B, c.columns.C, c.columns.D], { supRows: [['1'], ['2'], ['3'], ['4']] });
  assert.equal(arr.supRowPrincipal.length, 1);
  assert.equal(mc.mca(c.columns).supColStandard, null);
  assert.throws(() => mc.mca(c.columns, { supRows: { A: ['1'], B: ['1'], C: ['1'] } }), /mca: supRows: variable D is missing/);
  assert.throws(() => mc.mca(c.columns, { supRows: { A: ['9'], B: ['1'], C: ['1'], D: ['1'] } }), /not one of the active levels/);
  assert.throws(() => mc.mca(c.columns, { supColumns: { s: ['a'] } }), /wrong length/);
  assert.throws(() => mc.mca(c.columns, { supColumns: { s: c.columns.A.map(() => 'x') } }), /only one level/);
  assert.throws(() => mc.mca(c.columns, { supRows: [['1']] }), /expected 4 columns/);
});

for (const c of ref.cases.filter(c => c.fn === 'permdisp')) {
  test(`PERMDISP by spatial median: ${c.id}`, () => {
    const D = c.dist === 'bray' ? brayCurtis(c.Y) : euclideanDistances(c.Y);
    const r = dt.permdisp(D, c.groups, { type: 'median', biasAdjust: c.biasAdjust, permutations: c.B, seed: c.seed });
    const e = c.expect;
    assert.equal(r.type, 'median'); assert.equal(r.medianConverged, true); assert.equal(r.negativeSquared, 0);
    if (c.dist === 'bray') assert.ok(e.negativeAxes > 0, 'the Bray case has negative eigenvalues');
    // Against the spatial median polished by Newton's method in R.
    near(r.distances, e.distances, 'distances', 1e-9); near(r.F, e.F, 'F', 1e-9); near(r.pF, e.pF, 'pF', 1e-7);
    // Against vegan itself: its BFGS stops early, so distances agree to about 1e-4 only; P is
    // the same on the same permutations.
    near(r.distances, e.vegan.distances, 'vegan distances', 1e-3); near(r.F, e.vegan.F, 'vegan F', 1e-3);
    near(r.p, e.vegan.p, 'vegan p (same permutations)', 1e-12);
  });
}

test('PERMDISP median: Euclidean points; one group a shifted, rotated copy of another; errors', () => {
  const a = [[0, 0], [4, 0], [0, 3], [1, 1], [5, 2]];
  const t = 0.4, b = a.map(([x, y]) => [x * Math.cos(t) - y * Math.sin(t) + 10, x * Math.sin(t) + y * Math.cos(t) - 3]);
  const r = dt.permdisp(euclideanDistances(a.concat(b)), ['a', 'a', 'a', 'a', 'a', 'b', 'b', 'b', 'b', 'b'], { type: 'median', permutations: 99 });
  near(r.distances.slice(0, 5), r.distances.slice(5), 'distances', 1e-9);
  // [1, 1] is the spatial median of a (the unit vectors to the other four sum to length < 1).
  near(r.distances[3], 0, 'a data point as median', 1e-9);
  assert.throws(() => dt.permdisp(euclideanDistances(a.concat(b)), ['a', 'a', 'a', 'a', 'a', 'b', 'b', 'b', 'b', 'b'], { type: 'mode' }), /permdisp: type must be/);
  // Collinear odd group: the median is the middle point.
  const line = [[0, 0], [1, 0], [5, 0], [0, 1], [0, 2], [0, 9]];
  const m = dt.permdisp(euclideanDistances(line), ['x', 'x', 'x', 'y', 'y', 'y'], { type: 'median', permutations: 9 });
  near(m.distances, [1, 0, 4, 1, 0, 7], 'collinear', 1e-9);
});
