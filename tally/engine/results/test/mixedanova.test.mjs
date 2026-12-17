// mixedAnova (factorial.mjs; front-door id mixedanova) against R: afex::aov_car with its car::Anova summary (table,
// Greenhouse-Geisser and Huynh-Feldt epsilons, Mauchly), emmeans (the groups at each occasion), t.test (cell means),
// pf with ncp (partial eta squared intervals) and shapiro.test. References and data: mixedanova-refs.json, made by
// mixedanova-refs.R (the versions of R and the packages are in the file). Every number to 1e-6.
// Seven simulated data sets: balanced and one unit missing a day; 2 and 3 groups; 4 and 7 occasions; one with
// sphericity clearly violated; one with unequal groups where the Huynh-Feldt epsilon passes 1 and is capped.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load } from '../index.mjs';

const REF = JSON.parse(readFileSync(new URL('./mixedanova-refs.json', import.meta.url)));
const A = await load();
const TOL = 1e-6;
const near = (got, want, what) => assert.ok(Number.isFinite(got) && Math.abs(got - want) <= TOL * Math.max(1, Math.abs(want)), `${what}: ${got} vs ${want}`);
const run = id => A.mixedanova(REF.sets[id].data, { occasions: REF.sets[id].occasions });
const row = (r, term) => r.test.rows.find(x => x.term === term);
const holmOf = ps => { const o = ps.map((p, i) => [p, i]).sort((a, b) => a[0] - b[0]), out = []; let top = 0;
  o.forEach(([p, i], k) => { top = Math.max(top, Math.min(1, (ps.length - k) * p)); out[i] = top; }); return out; };
const IDS = Object.keys(REF.sets);

test('the reference file holds the seven designs the brief asks for', () => {
  assert.deepEqual(IDS, ['bal_2g_4t', 'bal_3g_4t', 'bal_2g_7t', 'miss_2g_7t', 'miss_3g_7t', 'nonspher_2g_4t', 'spher_3g_4t']);
  assert.match(REF.R, /^R version/);
  for (const p of ['afex', 'car', 'emmeans', 'lme4', 'lmerTest']) assert.match(REF.packages[p], /^\d+\.\d+/, p);
});

for (const id of IDS) {
  const ref = REF.sets[id].ref;
  test(`${id}: the table (sums of squares, F, uncorrected, Huynh-Feldt and Greenhouse-Geisser P), the epsilons and Mauchly match R`, () => {
    const r = run(id);
    assert.equal(r.ok, true, r.reason);
    assert.deepEqual(r.test.rows.map(x => x.term), ['group:occasion', 'group', 'occasion']);
    const hf = Math.min(1, ref.epsHF);
    near(r.test.epsilonUncapped, ref.epsHF, 'HF epsilon as R gives it'); near(r.test.epsilon, hf, 'HF epsilon, capped'); near(r.sensitivity.result.epsilon, ref.epsGG, 'GG epsilon');
    assert.equal(r.test.correction, 'huynh_feldt_lecoutre');
    const g = row(r, 'group');
    near(g.ss, ref.group.ss, 'group SS'); near(g.ssError, ref.group.ssError, 'group error SS'); near(g.F, ref.group.F, 'group F'); near(g.p, ref.group.pUncorrected, 'group P');
    assert.deepEqual(g.df, [ref.group.df1, ref.group.df2]); assert.equal(g.stratum, 'between');
    for (const [term, key] of [['occasion', 'occasion'], ['group:occasion', 'interaction']]) {
      const x = row(r, term), w = ref[key];
      near(x.ss, w.ss, term + ' SS'); near(x.ssError, w.ssError, term + ' error SS'); near(x.F, w.F, term + ' F');
      assert.deepEqual(x.dfUncorrected, [w.df1, w.df2]); assert.equal(x.stratum, 'within');
      near(x.df[0], hf * w.df1, term + ' HF df1'); near(x.df[1], hf * w.df2, term + ' HF df2');
      near(x.p, w.pHF, term + ' HF P (the P of the test)'); near(x.pUncorrected, w.pUncorrected, term + ' uncorrected P'); near(x.pGreenhouseGeisser, w.pGG, term + ' GG P');
      const s = r.sensitivity.result.rows.find(q => q.term === term);
      near(s.p, w.pGG, term + ' GG P in the sensitivity'); near(s.df[0], ref.epsGG * w.df1, term + ' GG df1'); near(s.df[1], ref.epsGG * w.df2, term + ' GG df2');
    }
    assert.deepEqual([r.interaction.term, r.interaction.p, r.interaction.present], ['group:occasion', row(r, 'group:occasion').p, row(r, 'group:occasion').p < 0.05]);
    const m = r.checks.find(c => c.id === 'sphericity');
    near(m.value, ref.mauchlyW, 'Mauchly W'); near(m.p, ref.mauchlyP, 'Mauchly P'); assert.equal(m.switchesTest, false);
  });

  test(`${id}: cell means with their intervals, and the groups at each occasion (emmeans; Holm over the whole family)`, () => {
    const r = run(id);
    assert.equal(r.cells.length, ref.cells.length);
    ref.cells.forEach((w, i) => { const c = r.cells[i]; assert.deepEqual([c.group, c.occasion, c.n], [w.group, w.occasion, w.n]);
      near(c.mean, w.mean, 'cell mean'); near(c.sd, w.sd, 'cell SD'); near(c.ci[0], w.lower, 'cell lower'); near(c.ci[1], w.upper, 'cell upper'); });
    const cs = r.effect.contrasts;
    assert.equal(cs.length, ref.contrasts.length);
    assert.deepEqual([r.effect.report, r.effect.family.adjustment, r.effect.family.size, r.effect.family.error], ['groups_at_each_occasion', 'holm', cs.length, 'pooled_within_occasion']);
    for (const w of ref.contrasts) {
      const c = cs.find(x => x.occasion === w.occasion && `${x.names[0]} - ${x.names[1]}` === w.contrast);
      assert.ok(c, `${w.contrast} at ${w.occasion}`);
      near(c.estimate, w.estimate, 'estimate'); near(c.se, w.se, 'se'); near(c.t, w.t, 't'); assert.equal(c.df, w.df); near(c.p, w.p, 'p');
      near(c.ci[0], w.lower, 'lower'); near(c.ci[1], w.upper, 'upper'); near(c.pHolm, w.pHolm, 'Holm P');
    }
    holmOf(cs.map(c => c.p)).forEach((p, i) => near(cs[i].pHolm, p, 'Holm P, recomputed here'));
  });

  test(`${id}: partial eta squared of the three terms with the noncentral-F intervals; counts and the units left out`, () => {
    const r = run(id), v = r.variance, N = ref.units, k = REF.sets[id].occasions.length, hf = Math.min(1, ref.epsHF);
    near(v.group.partialEtaSquared, ref.group.eta, 'group eta'); near(v.group.ci[0], ref.group.etaCi[0], 'group eta lower'); near(v.group.ci[1], ref.group.etaCi[1], 'group eta upper');
    for (const key of ['occasion', 'interaction']) {
      near(v[key].partialEtaSquared, ref[key].eta, key + ' eta'); near(v[key].ci[0], ref[key].etaCiGG[0], key + ' eta lower (GG df)'); near(v[key].ci[1], ref[key].etaCiGG[1], key + ' eta upper (GG df)');
      assert.deepEqual([v[key].correction, v[key].approximate, v[key].dfDiffersFromTest], ['greenhouse_geisser', true, true]);
      near(v[key].conversionN, ref.epsGG * N * (k - 1), key + ' conversion n');
      const s = r.sensitivity.result.variance[key];
      near(s.ci[0], ref[key].etaCiHF[0], key + ' eta lower (HF df)'); near(s.ci[1], ref[key].etaCiHF[1], key + ' eta upper (HF df)'); near(s.epsilon, hf, key + ' HF epsilon');
    }
    assert.deepEqual([r.counts.units, r.counts.byGroup, r.counts.occasions, r.counts.readings], [N, ref.byGroup, k, N * k]);
    assert.deepEqual(r.counts.leftOut, { units: ref.leftOut.length, ids: ref.leftOut, reason: 'missing_occasion' });
    assert.equal(r.counts.entered, N + ref.leftOut.length);
  });
}

test('the designs differ as planned: missing units counted, the Huynh-Feldt cap, sphericity clearly violated', () => {
  assert.deepEqual(run('bal_2g_7t').counts.leftOut.ids, []);
  assert.deepEqual(run('miss_2g_7t').counts.leftOut.ids, ['B03']);
  assert.deepEqual([run('miss_2g_7t').counts.byGroup, run('miss_3g_7t').counts.byGroup, run('miss_3g_7t').counts.leftOut.ids], [[8, 7], [5, 5, 7], ['A02']]);
  const s = run('spher_3g_4t'), n = run('nonspher_2g_4t');
  assert.ok(REF.sets.spher_3g_4t.ref.epsHF > 1 && s.test.epsilon === 1 && s.test.epsilonUncapped > 1, 'R gives an epsilon above 1; the engine uses 1');
  assert.ok(REF.sets.nonspher_2g_4t.ref.mauchlyP < 0.001 && n.sensitivity.result.epsilon < 0.6, 'sphericity clearly violated');
  assert.equal(n.checks.find(c => c.id === 'sphericity').outcome, 'departure');
  assert.ok(row(n, 'occasion').p > row(n, 'occasion').pUncorrected, 'the correction is applied whatever Mauchly says');
});

test('residual checks follow normrule.mjs: not run below its sizes, Shapiro-Wilk as R above them', () => {
  const small = run('bal_2g_4t').checks.filter(c => c.id === 'residual_shape');
  assert.deepEqual(small.map(c => [c.on, c.outcome, c.reason, c.rule]), [['unit_means', 'not_run', 'too_few_to_judge', 'pooled_smallest_4_df_24'], ['model_residuals', 'not_run', 'too_few_to_judge', 'table_df_40']]);
  assert.deepEqual([small[1].n, small[1].k, small[1].dfRes], [12, 4, 30]);   // (12 - 2)(4 - 1): the residual df of the within tests
  const big = run('nonspher_2g_4t').checks.filter(c => c.id === 'residual_shape'), ref = REF.sets.nonspher_2g_4t.ref;
  assert.deepEqual(big.map(c => [c.on, c.method, c.n]), [['unit_means', 'shapiro_wilk', 28], ['model_residuals', 'shapiro_wilk', 112]]);
  near(big[0].value, ref.swUnitMeans.W, 'W, unit means'); near(big[0].p, ref.swUnitMeans.p, 'P, unit means');
  near(big[1].value, ref.swWithin.W, 'W, within residuals'); near(big[1].p, ref.swWithin.p, 'P, within residuals');
  for (const c of [...small, ...big]) assert.equal(c.switchesTest, false);
});

test('the order of the rows does not matter; the order of groups and occasions can be given', () => {
  const s = REF.sets.miss_3g_7t, d = s.data, n = d.response.length, idx = Array.from({ length: n }, (_, i) => (i * 37) % n);
  assert.equal(new Set(idx).size, n);
  const shuffled = Object.fromEntries(Object.keys(d).map(k => [k, idx.map(i => d[k][i])]));
  const a = run('miss_3g_7t'), b = A.mixedanova(shuffled, { occasions: s.occasions });
  for (const t of ['group', 'occasion', 'group:occasion']) { near(row(b, t).F, row(a, t).F, t + ' F'); near(row(b, t).p, row(a, t).p, t + ' P'); }
  const c = A.mixedanova(d, { occasions: s.occasions, order: ['g3', 'g1', 'g2'] });
  assert.deepEqual([c.levels.group, c.groups.map(g => g.n)], [['g3', 'g1', 'g2'], [7, 5, 5]]);
  near(row(c, 'group:occasion').F, row(a, 'group:occasion').F, 'interaction F, groups reordered');
  assert.deepEqual(c.effect.contrasts[0].names, ['g1', 'g3']);
  near(c.effect.contrasts[0].estimate, -a.effect.contrasts.find(x => x.occasion === 'd1' && x.names.join() === 'g3,g1').estimate, 'the first pair, the other way round');
});

test('refusals: codes only, never a number from a design this test is not for', () => {
  const d = REF.sets.bal_2g_4t.data, o = { occasions: REF.sets.bal_2g_4t.occasions };
  const keep = f => Object.fromEntries(Object.keys(d).map(k => [k, d[k].filter((_, i) => f(i))]));
  assert.equal(A.mixedanova(null).reason, 'bad_columns');
  assert.equal(A.mixedanova({ ...d, unit: d.unit.slice(1) }).reason, 'columns_differ_in_length');
  assert.equal(A.mixedanova({ ...d, group: d.group.map((g, i) => (i ? g : '')) }).reason, 'missing_values');
  assert.equal(A.mixedanova({ ...d, response: d.response.map((y, i) => (i ? y : 'high')) }).reason, 'values_not_numbers');
  assert.equal(A.mixedanova(keep(i => d.group[i] === 'g1'), o).reason, 'wrong_number_of_groups');
  assert.equal(A.mixedanova(keep(i => d.occasion[i] !== 'd1' && d.occasion[i] !== 'd2')).reason, 'wrong_number_of_occasions');
  assert.equal(A.mixedanova({ ...d, group: d.group.map((g, i) => (i ? g : 'g2')) }, o).reason, 'unit_in_more_than_one_group');
  assert.equal(A.mixedanova({ ...d, occasion: d.occasion.map((t, i) => (i === 1 ? 'd1' : t)) }, o).reason, 'units_repeated');
  assert.equal(A.mixedanova(d, { occasions: ['d1', 'd2'] }).reason, 'order_not_the_levels');
  assert.equal(A.mixedanova(d, { order: ['g1', 'g1'] }).reason, 'order_not_the_levels');
  // every unit of one group but one misses a reading: that group has one complete unit left
  const few = A.mixedanova({ ...d, response: d.response.map((y, i) => (d.group[i] === 'g2' && d.unit[i] !== 'B01' && d.occasion[i] === 'd4' ? null : y)) }, o);
  assert.deepEqual([few.reason, few.resultClass, few.counts.byGroup, few.counts.leftOut.units], ['fewer_than_2_units_per_group', 'C7', [6, 1], 5]);
  assert.equal(A.mixedanova({ ...d, response: d.response.map(() => 3) }, o).reason, 'no_spread');
  assert.equal(A.mixedanova({ ...d, response: d.response.map((y, i) => (i ? y : 1e200)) }, o).reason, 'values_too_large');
});

// Fewer units than the occasions need (N - g < k - 1): the pooled covariance of the k - 1 contrasts is rank deficient,
// so R (car, afex) gives no Huynh-Feldt or Greenhouse-Geisser epsilon (NA) and a null simulation of Tally's numbers
// rejected the interaction 7 to 9 % of the time at 5 %. Tally refuses. At N - g = k - 1 R gives finite epsilons:
// R 4.3.3, afex 1.3.1, car 3.1.2 on the same data (y as below, rounded to 6 places), aov_car(y ~ g * occ + Error(unit / occ)).
const design = (per, k) => { const d = { response: [], group: [], occasion: [], unit: [] };
  for (let u = 1; u <= 2 * per; u++) for (let t = 1; t <= k; t++) {
    const g2 = u > per;
    d.response.push(Math.round((10 + Math.sin(u * 1.7 + t * 0.9) * 3 + Math.cos(u * t * 0.37) * 2 + (g2 ? t * 0.3 : 0)) * 1e6) / 1e6);
    d.group.push(g2 ? 'g2' : 'g1'); d.occasion.push('d' + t); d.unit.push('U' + u); }
  return [d, { occasions: Array.from({ length: k }, (_, i) => 'd' + (i + 1)) }]; };

test('too few units for the occasions (N - g < k - 1): refused whole with the counts, as R gives no epsilon', () => {
  for (const [per, k] of [[2, 10], [3, 7]]) {
    const r = A.mixedanova(...design(per, k));
    assert.equal(r.ok, false); assert.equal(r.reason, 'too_few_units_for_occasions', `${per}+${per} x ${k}`);
    assert.deepEqual([r.counts.units, r.counts.byGroup, r.counts.occasions, r.counts.groups, r.counts.unitsNeeded], [2 * per, [per, per], k, 2, k + 1]);
  }
  // units left out for a missing reading count: 3 + 3 x 5 runs, but not with one unit left out
  const [d, o] = design(3, 5), r = A.mixedanova({ ...d, response: d.response.map((y, i) => (i === 7 ? null : y)) }, o);
  assert.deepEqual([r.reason, r.counts.units, r.counts.leftOut.units], ['too_few_units_for_occasions', 5, 1]);
});

test('the boundary N - g = k - 1 (3 + 3 units x 5 occasions) still runs, with the epsilons R gives', () => {
  const [d, o] = design(3, 5);
  assert.deepEqual(d.response.slice(0, 6), [13.411159, 10.424587, 8.034517, 7.684541, 9.199551, 8.728439]);
  const r = A.mixedanova(d, o);
  assert.equal(r.ok, true, r.reason);
  near(r.sensitivity.result.epsilon, 0.320827477748, 'GG epsilon'); near(r.test.epsilonUncapped, 0.406427436537, 'HF epsilon');
  near(row(r, 'group:occasion').p, 0.5599712429, 'interaction HF P');
});

// A reading that follows exactly from another (d2 = d1 + 1 for every unit, 5 + 5 units x 4 occasions): N - g >= k - 1
// but the pooled covariance of the contrasts is singular; R 4.3.3, afex 1.3.1, car 3.1.2 give NA epsilons (car's rank
// check). Tally refuses whole. With noise (d2 = d1 + 1 + N(0, 0.05), rounded to 6 places) it is full rank and R gives
// finite epsilons, which Tally matches.
const sing = [13.411159, 14.411159, 8.034517, 7.684541, 8.728439, 9.728439, 8.244408, 10.003845, 10.051077, 11.051077, 11.031022, 11.450841, 13.145848, 14.145848, 9.23648, 9.386061, 9.523146, 10.523146, 8.54856, 9.528152, 6.107238, 7.107238, 13.742106, 12.320602, 9.291148, 10.291148, 13.752139, 10.632123, 11.137571, 12.137571, 7.515358, 9.704479, 6.918126, 7.918126, 6.958099, 12.809688, 6.164329, 7.164329, 13.363192, 12.921015];
const tenUnits = y => ({ response: y, group: y.map((_, i) => (i < 20 ? 'g1' : 'g2')), occasion: y.map((_, i) => 'd' + (i % 4 + 1)), unit: y.map((_, i) => 'U' + ((i >> 2) + 1)) });
const occ4 = { occasions: ['d1', 'd2', 'd3', 'd4'] };
test('a singular pooled covariance (d2 = d1 + 1) is refused whole as covariance_singular, as R gives NA', () => {
  const r = A.mixedanova(tenUnits(sing), occ4);
  assert.equal(r.ok, false); assert.equal(r.reason, 'covariance_singular');
  assert.deepEqual([r.counts.units, r.counts.byGroup, r.counts.occasions], [10, [5, 5], 4]);
  assert.equal(A.mixedanova(tenUnits(sing.map(v => v * 1e6)), occ4).reason, 'covariance_singular');   // relative rule: scale free
});
test('near-singular but full rank still runs, with the epsilons and P R gives', () => {
  const d2 = [14.438875, 9.714425, 11.139835, 14.155214, 10.580272, 7.128014, 10.352623, 12.149405, 7.899857, 7.219586];
  const r = A.mixedanova(tenUnits(sing.map((v, i) => (i % 4 === 1 ? d2[i >> 2] : v))), occ4);
  assert.equal(r.ok, true, r.reason);
  near(r.sensitivity.result.epsilon, 0.494397627238887, 'GG epsilon'); near(r.test.epsilonUncapped, 0.580485490796575, 'HF epsilon');
  near(row(r, 'occasion').F, 0.571137592424491, 'occasion F'); near(row(r, 'group:occasion').F, 4.35304621821418, 'interaction F');
  near(row(r, 'occasion').p, 0.554712674978399, 'occasion HF P'); near(row(r, 'group:occasion').p, 0.038205956154557, 'interaction HF P');
  near(row(r, 'group:occasion').pGreenhouseGeisser, 0.0472384233097408, 'interaction GG P');
});
