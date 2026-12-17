// Set 6 against R (test/r_mv6.json, made by make_r_mv6.R: R 4.3.3, vegan 2.6.4, permute 0.9.7;
// numbers only): RDA and CCA scores with every vegan scaling (0 to 3, negative = correlation for
// RDA and Hill for CCA, the names) and factor centroids, 1e-10; tests by term, margin, axis and
// overall with permutations restricted to strata, statistics 1e-10 and P exactly equal on the
// same permutations. Also identities and errors.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { createConstrained } from '../constrained.mjs';
import { permutations } from '../distance-tests.mjs';

const here = p => new URL(p, import.meta.url);
const ref = JSON.parse(readFileSync(here('r_mv6.json'), 'utf8'));
const la = await loadLinalg(readFileSync(here('../../linalg/pkg/tally_linalg.wasm')));
const dist = await loadDist();
const co = createConstrained({ la, dist });

const flat = a => (Array.isArray(a) ? a.flat(Infinity) : [a]);
function near(got, want, what, tol = 1e-10) {
  const G = flat(got), W = flat(want);
  assert.equal(G.length, W.length, what + ': length');
  W.forEach((w, i) => assert.ok(Number.isFinite(G[i]) && Math.abs(G[i] - w) <= tol * Math.max(Math.abs(w), 1), `${what}[${i}]: got ${G[i]}, want ${w}`));
}
const signsOf = (A, B) => A[0].map((_, j) => (A.reduce((s, r, i) => s + r[j] * B[i][j], 0) < 0 ? -1 : 1));
const flip = (M, s) => M.map(r => r.map((v, j) => v * s[j]));

for (const c of ref.cases.filter(x => x.kind === 'scores')) {
  test(`${c.fn} scores, every scaling, centroids: ${c.id}`, () => {
    const r = co[c.fn](c.Y, { terms: c.terms, conditions: c.conditions }, c.data, { scale: c.scale, permutations: 0 });
    const s = signsOf(r.siteConstraints, c.u);
    for (const w of c.expect) {
      const g = co.scores(r, { scaling: w.scaling }), at = c.id + ' scaling ' + w.scaling;
      near(flip(g.species, s), w.species, at + ' species'); near(flip(g.sites, s), w.sites, at + ' sites');
      near(flip(g.siteConstraints, s), w.constraints, at + ' constraints'); near(flip(g.biplot, s), w.biplot, at + ' biplot');
      near(flip(g.centroids, s), w.centroids, at + ' centroids');
      assert.deepEqual(g.centroidNames, w.centroidNames, at + ' centroid names');
    }
  });
}

for (const c of ref.cases.filter(x => x.kind === 'strata')) {
  test(`${c.fn} tests by term, margin, axis with strata: ${c.id}`, () => {
    const model = { terms: c.terms, conditions: c.conditions }, opt = { permutations: c.B, seed: c.seed, strata: c.strata };
    for (const by of ['terms', 'margin', 'axis']) {
      const a = co[c.fn](c.Y, model, c.data, { ...opt, by }).anova, w = c.expect[by], k = w.df.length - 1;
      assert.equal(a.rows.length, k, by + ': rows'); assert.equal(a.strata, true);
      assert.deepEqual(a.rows.map(x => x.df).concat(a.residual.df), w.df, by + ': df');
      near(a.rows.map(x => x.inertia).concat(a.residual.inertia), w.inertia, by + ': inertia');
      near(a.rows.map(x => x.F), w.F.slice(0, k), by + ': F');
      near(a.rows.map(x => x.p), w.p.slice(0, k), by + ': p (same permutations)', 1e-12);
    }
    const t = co[c.fn](c.Y, model, c.data, opt).test, w = c.expect.overall;
    near(t.F, w.F[0], 'overall F'); near(t.p, w.p[0], 'overall p', 1e-12);
    // The same permutations handed over as a matrix give the same P.
    const P = permutations(c.Y.length, c.B, c.seed, c.strata);
    const m = co[c.fn](c.Y, model, c.data, { permutationMatrix: P.map(p => Array.from(p)), strata: c.strata, by: 'margin' }).anova;
    near(m.rows.map(x => x.p), c.expect.margin.p.slice(0, m.rows.length), 'matrix margin p', 1e-12);
  });
}

test('scores: names equal their numbers; Hill and correlation flags; scaling 0 is raw; errors', () => {
  const c = ref.cases.find(x => x.id === 'cca.A1+Management'), d = ref.cases.find(x => x.id === 'rda.A1+Management');
  const model = { terms: c.terms };
  const rc = co.cca(c.Y, model, c.data, { permutations: 0 }), rr = co.rda(d.Y, model, d.data, { permutations: 0 });
  for (const [name, num] of [['none', 0], ['sites', 1], ['species', 2], ['symmetric', 3]]) assert.deepEqual(co.scores(rr, { scaling: name }), co.scores(rr, { scaling: num }));
  assert.deepEqual(co.scores(rc, { scaling: 1, hill: true }), co.scores(rc, { scaling: -1 }));
  assert.deepEqual(co.scores(rr, { scaling: 'symmetric', correlation: true }), co.scores(rr, { scaling: -3 }));
  const z = co.scores(rr, { scaling: 0 });
  assert.equal(z.constant, 1); assert.deepEqual(z.sites, rr.sites); assert.deepEqual(z.species, rr.species);
  assert.equal(co.scores(rc, { scaling: -2 }).hill, true); assert.equal(co.scores(rr, { scaling: -2 }).correlation, true);
  // Hill on axis a multiplies sites and species by 1 / sqrt(1 - lambda_a), the biplot not at all.
  const h = co.scores(rc, { scaling: 2, hill: true }), p = co.scores(rc, { scaling: 2 });
  rc.eigenvalues.forEach((e, a) => near(h.sites[0][a] / p.sites[0][a], 1 / Math.sqrt(1 - e), 'hill factor'));
  near(h.biplot, p.biplot, 'hill biplot');
  assert.throws(() => co.scores(rr, { scaling: 'hill' }), /scaling must be 0 to 3/);
  assert.throws(() => co.scores(rr, { scaling: -4 }), /scaling must be 0 to 3/);
  assert.throws(() => co.scores(rr, { hill: true }), /hill applies to cca/);
  assert.throws(() => co.scores(rc, { correlation: true }), /correlation applies to rda/);
  assert.throws(() => co.scores(rr, { scaling: 0, correlation: true }), /scaling 0/);
  assert.throws(() => co.scores(rr, { scaling: 0, constant: 2 }), /takes no constant/);
  assert.throws(() => co.scores(rr, { correlation: 'yes' }), /must be true or false/);
  assert.throws(() => co.rda(d.Y, model, d.data, { strata: d.data.Management, permutationMatrix: [Array.from({ length: 20 }, (_, i) => 19 - i)] }), /out of its stratum/);
  // A numeric-only model has no centroids.
  assert.deepEqual(co.scores(co.rda(d.Y, { terms: ['A1', 'z'] }, d.data, { permutations: 0 })).centroids, []);
});

test('RDA biplot: aliased constraint columns (empty interaction cells) get no row, as vegan', () => {
  const c = ref.cases.find(x => x.id === 'rda.Management*Use');
  const r = co.rda(c.Y, { terms: c.terms }, c.data, { permutations: 0 });
  assert.ok(r.aliasedConstraints.length > 0);
  assert.equal(r.biplot.length, r.constraintNames.length);
  assert.equal(r.biplot.length, c.expect[0].biplot.length);
});
