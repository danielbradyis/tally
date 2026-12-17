// Statistics batch 7 (8 Dec 2026, ecology). References: refs-sb7.json, made by make_refs_sb7.py (scikit-bio 0.7.4, NumPy,
// SciPy; formulas written there from the papers, never from Tally's code).
// 18.3: bias-corrected Chao1 and its EstimateS interval, classic Chao1, ACE, observed Hill numbers equal scikit-bio (1e-10 relative);
//   the classic Chao1 interval (Chao 1987 variance; scikit-bio 0.7.4 has 0.24 r^4 in place of r^4 / 4), jackknives, incidence estimators, asymptotic Hill numbers and coverage equal the published formulas (1e-10; the
//   asymptotic q = 1 1e-9, a long series).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load } from '../index.mjs';

const REF = JSON.parse(readFileSync(new URL('./refs-sb7.json', import.meta.url), 'utf8'));
const near = (got, want, tol, what) => assert.ok(Number.isFinite(got) && Math.abs(got - want) <= tol * Math.max(1, Math.abs(want)), `${what}: ${got} vs ${want}`);
const nearAll = (got, want, tol, what) => want.forEach((w, i) => near(got[i], w, tol, `${what} ${i}`));
const A = await load();

test('18.3 richness estimators, Hill numbers and coverage equal scikit-bio and the published formulas', () => {
  const R = REF.richness, g = A.richness_estimators({ counts: R.map(r => r.counts) });
  assert.equal(g.ok, true, JSON.stringify(g));
  R.forEach((r, i) => {
    const s = g.sites[i], w = 'site ' + (i + 1);
    assert.equal(s.observed, r.S);
    near(s.chao1BiasCorrected.estimate, r.chao1bc, 1e-10, w + ' chao1 bc');
    if (r.chao1bcCi) nearAll(s.chao1BiasCorrected.interval, r.chao1bcCi, 1e-10, w + ' chao1 bc ci'); else assert.equal(s.chao1BiasCorrected.interval, null);
    if (r.chao1 !== undefined && s.singletons > 0) { near(s.chao1.estimate, r.chao1, 1e-10, w + ' chao1'); nearAll(s.chao1.interval, r.chao1Ci, 1e-10, w + ' chao1 ci'); }
    if (r.ace !== null) near(s.ace.estimate, r.ace, 1e-10, w + ' ace');
    near(s.jackknife1, r.jack1, 1e-10, w + ' jack1'); near(s.jackknife2, r.jack2, 1e-10, w + ' jack2');
    nearAll([s.hill.observed.q0, s.hill.observed.q1, s.hill.observed.q2], r.hill, 1e-10, w + ' hill');
    nearAll([s.hill.observed.q1, s.hill.observed.q2], REF.richnessHillSkbio[i], 1e-10, w + ' hill skbio');
    near(s.hill.asymptotic.q0, r.hillAsy[0], 1e-10, w + ' q0 asy'); near(s.hill.asymptotic.q1, r.hillAsy[1], 1e-9, w + ' q1 asy');
    near(s.hill.asymptotic.q2, r.hillAsy[2], 1e-10, w + ' q2 asy'); near(s.coverage, r.coverage, 1e-10, w + ' coverage');
    assert.equal(s.chao1BiasCorrected.label, 'lower_bound');
  });
  const I = REF.incidence, h = A.richness_estimators({ incidence: I.Y }).incidence;
  assert.equal(h.observed, I.S);
  near(h.chao2.estimate, I.chao2, 1e-10, 'chao2'); near(h.chao2BiasCorrected.estimate, I.chao2bc, 1e-10, 'chao2 bc');
  near(h.ice.estimate, I.ice, 1e-10, 'ice'); near(h.jackknife1, I.jack1, 1e-10, 'jack1 inc'); near(h.jackknife2, I.jack2, 1e-10, 'jack2 inc');
  assert.equal(A.richness_estimators({ counts: [1, 2.5] }).reason, 'counts_not_whole_numbers');
  assert.equal(A.richness_estimators({ counts: [1, 2] }, { level: 2 }).reason, 'bad_level');
  assert.equal(A.richness_estimators({ counts: [1, 2] }, { rareThreshold: 0 }).reason, 'bad_rare_threshold');
  assert.equal(A.richness_estimators({ counts: [[1, 2]], sites: ['__proto__'] }).reason, 'bad_name');
  assert.equal(A.richness_estimators({ incidence: [[0, 2], [1, 0]] }).reason, 'incidence_not_0_or_1');
  assert.equal(A.richness_estimators({ counts: [1e8, 1] }).reason, 'too_large');
  const t0 = Date.now(), big = A.richness_estimators({ counts: [9999999, 1] });
  assert.equal(big.ok, true); assert.ok(Date.now() - t0 < 5000);
});

test('18.4 Jaccard, Sorensen and Bray-Curtis equal SciPy; the Baselga partition equals a set-based reference and a worked case', () => {
  const r = REF.beta, g = A.beta_diversity({ matrix: r.X });
  assert.equal(g.ok, true, JSON.stringify(g));
  for (const [k, w] of [['jaccard', 'jaccard'], ['sorensen', 'sorensen'], ['brayCurtis', 'bray'], ['turnover', 'turnover'], ['nestedness', 'nestedness']])
    r[w].forEach((row, i) => nearAll(g[k][i], row, 1e-12, k + ' ' + i));
  nearAll([g.multiSite.turnover, g.multiSite.nestedness, g.multiSite.sorensen], r.multi, 1e-12, 'multi-site');
  // Baselga 2010 Fig. 1: perfectly nested sites have no turnover; sites with no species in common and equal richness, no nestedness
  const nest = A.beta_diversity([[1, 1, 1, 1], [1, 1, 0, 0], [1, 0, 0, 0]]);
  assert.equal(nest.multiSite.turnover, 0); assert.ok(nest.multiSite.nestedness > 0);
  const turn = A.beta_diversity([[1, 1, 0, 0], [0, 0, 1, 1]]);
  assert.equal(turn.multiSite.turnover, 1); assert.equal(turn.multiSite.nestedness, 0);
  assert.equal(A.beta_diversity([[1, 0], [0, 0]]).reason, 'site_has_no_species');
  assert.equal(A.beta_diversity([[1, 0]]).reason, 'too_few_rows');
  assert.equal(A.beta_diversity({ matrix: [[1, 0], [0, 1]], species: ['a', '__proto__'] }).reason, 'bad_name');
  assert.equal(A.beta_diversity({ matrix: Array.from({ length: 1001 }, () => [1]) }).reason, 'too_large');
});

// 18.6: ANOSIM R equals scikit-bio (1e-12); its P equals R recomputed in the reference on the same 199 permutations (exact),
// and with 9999 seeded permutations lies within 4 Monte Carlo SE of scikit-bio's P from 999 (a distribution check).
// SIMPER averages and SDs, IndVal values, groups and P (same permutations) equal NumPy from the papers (1e-12).
test('18.6 ANOSIM, SIMPER and IndVal equal scikit-bio and the published formulas', () => {
  const r = REF.community, base = { matrix: r.C, groups: r.groups };
  const g = A.anosim(base, { permutationMatrix: r.perms });
  assert.equal(g.ok, true, JSON.stringify(g));
  near(g.r, r.Rskbio, 1e-12, 'R skbio'); near(g.r, r.R, 1e-12, 'R'); assert.equal(g.p, r.pR);
  const g2 = A.anosim({ matrix: r.C, groups: REF.community2.groups }, { permutationMatrix: r.perms });
  near(g2.r, REF.community2.R, 1e-12, 'R no effect'); assert.equal(g2.p, REF.community2.pR);
  assert.ok(g.labels.includes('anosim_responds_to_differences_in_dispersion_more_than_any_other_test'));
  const s = A.anosim(base, { seed: 7 }), se = Math.sqrt(r.pSkbio999 * (1 - r.pSkbio999) / 999) + Math.sqrt(s.p * (1 - s.p) / 9999);
  assert.ok(Math.abs(s.p - r.pSkbio999) <= 4 * se + 1 / 1000, `P ${s.p} vs ${r.pSkbio999}`);
  assert.equal(A.anosim(base).reason, 'seed_needed'); assert.equal(A.anosim(base, { seed: -1 }).reason, 'bad_seed');
  assert.equal(A.anosim(base, { seed: 1.5 }).reason, 'bad_seed'); assert.equal(A.anosim(base, { seed: 1, permutations: 0 }).reason, 'bad_permutations');
  assert.equal(A.anosim(base, { seed: 1, distance: 'chord' }).reason, 'bad_distance');
  assert.equal(A.anosim({ matrix: r.C, groups: r.groups.map(() => '__proto__') }, { seed: 1 }).reason, 'bad_name');
  assert.equal(A.anosim({ matrix: r.C, groups: r.groups.map((_, i) => 'g' + i) }, { seed: 1 }).reason, 'no_within_group_pairs');
  const big = Array.from({ length: 400 }, (_, i) => [i % 7 + 1, i % 3, 1]);
  assert.equal(A.anosim({ matrix: big, groups: big.map((_, i) => i % 2) }, { seed: 1, permutations: 99999 }).reason, 'too_large');
  const t0 = Date.now(); assert.equal(A.anosim({ matrix: big, groups: big.map((_, i) => i % 2) }, { seed: 1, permutations: 999 }).ok, true);
  assert.ok(Date.now() - t0 < 5000, 'anosim time');
  const sp = A.simper(base);
  assert.equal(sp.ok, true);
  for (const [k, c] of [['ab', 0], ['ac', 1], ['bc', 2]]) {
    const cmp = sp.comparisons[c], ref = r.simper[k];
    near(cmp.averageDissimilarity, ref.overall, 1e-12, 'simper overall ' + k);
    for (const row of cmp.species) { const j = Number(row.species.split(' ')[1]) - 1; near(row.average, ref.avg[j], 1e-12, 'simper ' + k); near(row.sd, ref.sd[j], 1e-12, 'simper sd ' + k); }
  }
  const iv = A.indicator_species(base, { permutationMatrix: r.perms });
  assert.equal(iv.ok, true);
  iv.species.forEach((row, j) => { near(row.indval, r.indval[j], 1e-12, 'indval ' + j); assert.equal(row.group, r.indvalGroup[j]); near(row.p, r.pIndval[j], 1e-12, 'indval p ' + j); });
  assert.equal(A.indicator_species(base).reason, 'seed_needed');
  assert.equal(A.indicator_species(base, { permutationMatrix: [[0, 0]] }).reason, 'bad_permutation_matrix');
});

// 18.16: SMA and MA slopes equal closed forms and numpy's eigenvector (1e-10); slope intervals equal the numerical inversion
// of the residual-correlation test (1e-8, brentq); slope and elevation tests equal scipy (1e-10); elevation intervals equal
// Warton et al. (2006) in NumPy (1e-10), whose coverage the reference checks by simulation (0.93 to 0.97 required).
test('18.16 SMA and MA slopes, intervals and tests equal SciPy and NumPy', () => {
  const chk = (ref, opt, x, y) => {
    const g = A.model_ii_regression({ x, y }, opt);
    assert.equal(g.ok, true, JSON.stringify(g));
    near(g.r, ref.r, 1e-10, 'r');
    for (const f of g.fits) {
      const R = ref[f.method], w = f.method;
      near(f.slope, R.slope, 1e-10, w + ' slope'); nearAll(f.slopeInterval, R.ci, 1e-8, w + ' slope ci');
      near(f.elevation, R.elevation, 1e-10, w + ' elevation'); nearAll(f.elevationInterval, R.eci, 1e-10, w + ' elevation ci');
      near(f.slopeTest.r, R.test[0], 1e-10, w + ' slope test r'); near(f.slopeTest.p, R.test[1], 1e-9, w + ' slope test p');
      near(f.elevationTest.t, R.etest[0], 1e-10, w + ' elev t'); near(f.elevationTest.p, R.etest[1], 1e-9, w + ' elev p');
    }
  };
  const m = REF.modelii; chk(m.fit, { method: 'both', log: 'log10', slope: 0.75, elevation: 0 }, m.x, m.y);
  const m2 = REF.modelii2; chk(m2.fit, { method: 'both', slope: -1, elevation: 1, level: 0.9 }, m2.x, m2.y);
  for (const k of ['sma', 'ma']) assert.ok(REF.modeliiCoverage[k] > 0.93 && REF.modeliiCoverage[k] < 0.97, k + ' coverage ' + REF.modeliiCoverage[k]);
  assert.equal(A.model_ii_regression({ x: m.x, y: m.y }).names.sma, 'standardised_major_axis_also_called_reduced_major_axis');
  assert.equal(A.model_ii_regression({ x: [1, 2, -3], y: [1, 2, 3] }, { log: 'log10' }).reason, 'values_not_positive');
  assert.equal(A.model_ii_regression({ x: [1, 2, 3], y: [1, 2, 3] }, { method: 'ols' }).reason, 'bad_method');
  assert.equal(A.model_ii_regression({ x: [1, 2, 3], y: [5, 5, 5] }).reason, 'no_spread');
  assert.equal(A.model_ii_regression({ x: [1, 2, 3], y: [1, 2, 3] }, { slope: 'one' }).reason, 'bad_slope_value');
  assert.equal(A.model_ii_regression({ x: [1, 2, 3, 4], y: [1, 3, 2, 4] }, { slope: 0 }).fits[0].slopeTest.reason, 'sma_slope_test_needs_a_value_not_0');
  assert.equal(A.model_ii_regression({ x: [1, 2, 3, 4], y: [2, 4, 6, 8] }, { elevation: 0 }).fits[0].elevationTest.reason, 'points_on_one_line');
});

// 18.20: clr after multiplicative replacement equals scikit-bio multi_replace and clr (1e-12); Aitchison distance equals
// SciPy's Euclidean distance between those clr rows (1e-12).
test('18.20 clr and Aitchison distance equal scikit-bio and SciPy', () => {
  const r = REF.clr;
  const c = A.clr_transform({ matrix: r.X }, { zeros: 'multiplicative', delta: r.delta });
  assert.equal(c.ok, true, JSON.stringify(c));
  r.clr.forEach((row, i) => nearAll(c.clr[i], row, 1e-12, 'clr ' + i));
  assert.equal(c.rarefied, false); assert.equal(c.zeroHandling, 'multiplicative');
  const d = A.aitchison_distance({ matrix: r.X }, { zeros: 'multiplicative', delta: r.delta });
  r.dist.forEach((row, i) => nearAll(d.distances[i], row, 1e-12, 'aitchison ' + i));
  const p = A.clr_transform(r.Xp);
  r.clrp.forEach((row, i) => nearAll(p.clr[i], row, 1e-12, 'clr no zeros ' + i));
  assert.equal(A.clr_transform({ matrix: r.X }).reason, 'zeros_present');
  assert.equal(A.clr_transform({ matrix: r.X }, { zeros: 'multiplicative' }).reason, 'delta_needed');
  assert.equal(A.clr_transform({ matrix: r.X }, { zeros: 'multiplicative', delta: 0.5 }).reason, 'bad_delta');
  assert.equal(A.clr_transform({ matrix: r.X }, { zeros: 'pseudocount' }).reason, 'bad_zeros');
  assert.equal(A.clr_transform([[0, 0]]).reason, 'row_all_zero');
  assert.equal(A.aitchison_distance({ matrix: Array.from({ length: 1001 }, () => [1, 2]) }).reason, 'too_large');
});

test('batch 7 fix round (code review): work caps, identical sites in SIMPER', () => {
  assert.equal(A.simper({ matrix: Array.from({ length: 202 }, (_, i) => [i % 7 + 1, 1]), groups: Array.from({ length: 202 }, (_, i) => 'g' + i % 101) }).reason, 'too_many_groups');
  assert.equal(A.richness_estimators({ counts: Array.from({ length: 300 }, () => [1e7 - 2, 1, 1]) }).reason, 'too_large');
  assert.equal(A.indicator_species({ matrix: Array.from({ length: 300 }, (_, i) => [i % 3, 1]), groups: Array.from({ length: 300 }, (_, i) => 'g' + i % 201) }, { seed: 1 }).reason, 'too_many_groups');
  const s = A.simper({ matrix: [[1, 2], [1, 2], [1, 2], [1, 2]], groups: ['a', 'a', 'b', 'b'] });
  assert.equal(s.ok, true); assert.equal(s.comparisons[0].species[0].share, null);
});
