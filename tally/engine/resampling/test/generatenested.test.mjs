// Catalogue 26.5 a (26 Nov 2026): nested data and repeated measurements, ../generatenested.mjs.
// Reference: NumPy 2.5.3 and SciPy 1.18.1 on Tally's own seeded values (tally/docs/jobs/generators/refs-nested.json,
// made by refs_nested.py through dump.mjs): group and cell means, balanced nested ANOVA variance components,
// covariances, Kolmogorov-Smirnov tests against the stated normal distribution and against NumPy's own draws.
// Tolerances. (1) The same statistic computed here and by NumPy or SciPy on the same values: 1e-9 relative (sums of up
//   to 180,000 doubles in a different order). (2) A statistic against the value the model states: 4 standard errors, the
//   standard error from the model (mean: sd/sqrt(n); mean square: E sqrt(2/df); covariance: sqrt((s_ii s_jj + s_ij^2)/(N - 1))).
//   Seeds are fixed, so each check passes or fails the same way on every run; 4 SE leaves 6 in 100,000 for one honest
//   check, about 1 in 100 over the 150 or so here, and sizes are set so that every SE is under 2% of its variance component (asserted), so a generator wrong by 5% in any sd
//   (10% in its variance, over 5 SE) fails (review 26 Nov 2026; shown by deliberate 5% faults, docs/jobs/generators/REVIEW.md).
// (3) Kolmogorov-Smirnov: SciPy's p above 0.001 (39 tests: 4 in 100 that an honest generator fails one; none did).
// No check depends on time. Run: node --test tally/engine/resampling/test/generatenested.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { load } from '../generatenested.mjs';
import { load as loadGenerate } from '../generate.mjs';
import { load as loadDist } from '../../distributions/module/tally_dist.mjs';

const N = await load(), dist = await loadDist();
const REF = JSON.parse(await readFile(new URL('../../../docs/jobs/generators/refs-nested.json', import.meta.url), 'utf8'));
const close = (a, b, m, tol = 1e-9) => { assert.equal(typeof a, 'number', m); assert.ok(Math.abs(a - b) <= tol * Math.abs(b) + 1e-12, `${m}: ${a} vs ${b}`); };
const within = (a, expected, se, m, k = 4) => assert.ok(Math.abs(a - expected) <= k * se, `${m}: ${a} vs ${expected}, ${((a - expected) / se).toFixed(2)} SE`);
const ksNormal = (x, sd) => { const s = x.slice().sort((a, b) => a - b), n = s.length; let D = 0; s.forEach((v, i) => { const F = dist.norm_cdf(v / sd); D = Math.max(D, (i + 1) / n - F, F - i / n); }); return D; };
const P_MIN = 0.001;
const mean = a => a.reduce((s, v) => s + v, 0) / a.length;

// balanced nested ANOVA from the id columns: mean squares, df and variance components, top level first
function nestedAnova(r, input) {
  const c = r.columns, y = c.value, Lv = input.levels, rows = y.length;
  const meansBy = key => { const sum = new Map(), cnt = new Map(); key.forEach((k, i) => { sum.set(k, (sum.get(k) || 0) + y[i]); cnt.set(k, (cnt.get(k) || 0) + 1); }); const m = new Map(); for (const [k, s] of sum) m.set(k, s / cnt.get(k)); return { m, units: sum.size, sizes: new Set(cnt.values()) }; };
  const g = meansBy(c.group);
  let prev = c.group.map(k => g.m.get(k)), parents = g.units;
  const ms = [], df = [];
  for (let l = 0; l < Lv.length - 1; l++) {
    const u = meansBy(c[Lv[l].name]); assert.equal(u.sizes.size, 1, 'balanced');
    const cur = c[Lv[l].name].map(k => u.m.get(k)); let ss = 0;
    for (let i = 0; i < rows; i++) ss += (cur[i] - prev[i]) ** 2;
    df.push(u.units - parents); ms.push(ss / (u.units - parents)); prev = cur; parents = u.units;
  }
  let ss = 0; for (let i = 0; i < rows; i++) ss += (y[i] - prev[i]) ** 2;
  df.push(rows - parents); ms.push(ss / (rows - parents));
  const perGroup = Lv.reduce((p, l) => p * l.count, 1), inside = []; let u = 1;
  for (const l of Lv) { u *= l.count; inside.push(perGroup / u); }
  const comp = ms.map((v, l) => (l === ms.length - 1 ? v : (v - ms[l + 1]) / inside[l]));
  return { ms, df, comp, inside, groupMeans: g.m };
}

for (const ref of REF.nested) {
  test(`nested, ${ref.name}: variance components recovered by the nested ANOVA estimator; NumPy and SciPy agree`, () => {
    const input = ref.input, r = N.generateNested(input);
    assert.equal(r.ok, true, r.reason); assert.equal(r.rows, ref.rows);
    const a = nestedAnova(r, input), Lv = input.levels, K = Lv.length;
    a.ms.forEach((v, l) => close(v, ref.meanSquares[l], `mean square ${l}`)); assert.deepEqual(a.df, ref.df);
    a.comp.forEach((v, l) => close(v, ref.components[l], `component ${l}`, 1e-7));
    // expected mean square of level l: sum over l and below of rows-inside x variance
    const ems = Lv.map((_, l) => Lv.slice(l).reduce((s, lv, j) => s + a.inside[l + j] * lv.sd ** 2, 0));
    const varMs = ems.map((e, l) => 2 * e * e / a.df[l]);
    for (let l = 0; l < K; l++) {
      const se = l === K - 1 ? Math.sqrt(varMs[l]) : Math.sqrt(varMs[l] + varMs[l + 1]) / a.inside[l];
      within(a.comp[l], Lv[l].sd ** 2, se, `variance of ${Lv[l].name}`);
      assert.ok(se < 0.02 * Lv[l].sd ** 2, 'the check is sharp: SE under 2% of the component');
    }
    for (const g of input.groups) { close(a.groupMeans.get(g.name), ref.groupMeans[g.name], 'group mean'); within(a.groupMeans.get(g.name), g.mean, ref.unitMeanSd / Math.sqrt(Lv[0].count), `mean of ${g.name}`); }
    // Kolmogorov-Smirnov on the top unit means and on the first row of every top unit
    const c = r.columns, given = new Map(input.groups.map(g => [g.name, g.mean])), sum = new Map(), first = [];
    c[Lv[0].name].forEach((id, i) => { if (!sum.has(id)) { sum.set(id, 0); first.push(c.value[i] - given.get(c.group[i])); } sum.set(id, sum.get(id) + c.value[i] - given.get(c.group[i])); });
    const dev = [...sum.values()].map(s => s / a.inside[0]);
    close(ksNormal(dev, ref.unitMeanSd), ref.ksUnitMeans.D, 'KS D of unit means', 1e-8);
    close(ksNormal(first, r.expected.sd), ref.ksFirstRows.D, 'KS D of first rows', 1e-8);
    for (const k of ['ksUnitMeans', 'ksFirstRows', 'ks2NumPy']) assert.ok(ref[k].p > P_MIN, `${k} p ${ref[k].p}`);
    // what the result states
    close(r.expected.variance, Lv.reduce((s, l) => s + l.sd ** 2, 0), 'total variance');
    assert.deepEqual(r.unit, { level: Lv[0].name, perGroup: Lv[0].count, n: Lv[0].count * input.groups.length, rowsPerUnit: a.inside[0] });
    assert.equal(sum.size, r.unit.n, 'the experimental units are the top level units, not the rows');
  });
}

test('nested: every unit has its own number, lower units sit inside one upper unit, layout as stated', () => {
  const input = { groups: [{ name: 'control', mean: 1 }, { name: 'treated', mean: 2 }], levels: [{ name: 'cage', count: 3, sd: 1 }, { name: 'animal', count: 4, sd: 1 }, { name: 'measurement', count: 2, sd: 1 }], seed: 1 };
  const r = N.generateNested(input), c = r.columns;
  assert.equal(r.rows, 48); assert.deepEqual(Object.keys(c), ['group', 'cage', 'animal', 'measurement', 'value']);
  assert.equal(new Set(c.cage).size, 6); assert.equal(new Set(c.animal).size, 24); assert.equal(new Set(c.measurement).size, 48);
  const parent = (child, par) => { const m = new Map(); c[child].forEach((id, i) => { if (m.has(id)) assert.equal(m.get(id), c[par][i]); else m.set(id, c[par][i]); }); };
  parent('measurement', 'animal'); parent('animal', 'cage'); parent('cage', 'group');
  assert.deepEqual(r.unit, { level: 'cage', perGroup: 3, n: 6, rowsPerUnit: 8 });   // 6 cages, not 48 rows
  assert.deepEqual(r.levels.map(l => l.units), [6, 24, 48]);
  close(r.levels[0].correlationWithin, 1 / 3, 'same cage, different animal'); close(r.levels[1].correlationWithin, 2 / 3, 'same animal'); assert.equal(r.levels[2].correlationWithin, 1);
});

test('nested: reproducible; a group, a mean or an sd changed leaves the other effects alone', () => {
  const base = { groups: [{ name: 'a', mean: 0 }, { name: 'b', mean: 5 }], levels: [{ name: 'cage', count: 4, sd: 2 }, { name: 'animal', count: 3, sd: 1 }], seed: 42 };
  const r = N.generateNested(base), again = N.generateNested(structuredClone(base));
  assert.deepEqual(again, r);
  assert.notDeepEqual(N.generateNested({ ...base, seed: 43 }).columns.value, r.columns.value);
  const moved = N.generateNested({ ...base, groups: [{ name: 'a', mean: 0 }, { name: 'b', mean: 7 }, { name: 'c', mean: 1 }] });
  assert.deepEqual(moved.columns.value.slice(0, 12), r.columns.value.slice(0, 12));
  moved.columns.value.slice(12, 24).forEach((v, i) => close(v - 2, r.columns.value[12 + i], 'only the mean moved', 1e-12));
  // no cage effect: what is left is the animal effect of the same seed, so value - (value with cage) is constant inside a cage
  const flat = N.generateNested({ ...base, levels: [{ name: 'cage', count: 4, sd: 0 }, { name: 'animal', count: 3, sd: 1 }] });
  for (let k = 0; k < 8; k++) { const d = [0, 1, 2].map(i => r.columns.value[3 * k + i] - flat.columns.value[3 * k + i]); close(d[1], d[0], 'cage effect', 1e-9); close(d[2], d[0], 'cage effect', 1e-9); }
  // the first group's top effects are the normal values of generate.mjs on stream 6000, the animals' on stream 6001
  return loadGenerate().then(G => {
    const cage = G.generate({ dist: 'normal', parameters: { mean: 0, sd: 2 }, n: 4, seed: 42, stream: 6000 }).values, animal = G.generate({ dist: 'normal', parameters: { mean: 0, sd: 1 }, n: 12, seed: 42, stream: 6001 }).values;
    r.columns.value.slice(0, 12).forEach((v, i) => close(v, cage[Math.floor(i / 3)] + animal[i], 'value ' + i, 1e-12));
  });
});

for (const ref of REF.repeated) {
  test(`repeated, ${ref.name}: means, covariance and variance components; NumPy and SciPy agree`, () => {
    const input = ref.input, r = N.generateRepeated(input);
    assert.equal(r.ok, true, r.reason); assert.equal(r.rows, ref.rows);
    const T = input.groups[0].means.length, y = r.columns.value, Nsub = r.unit.n;
    assert.equal(Nsub, input.groups.reduce((s, g) => s + g.n, 0)); assert.equal(new Set(r.columns.subject).size, Nsub);
    const vb = input.sdBetween ** 2, vw = input.sdWithin ** 2, ar1 = input.structure === 'ar1', rho = ar1 ? input.rho : 0;
    const cov = Array.from({ length: T }, (_, i) => Array.from({ length: T }, (_, j) => vb + (i === j ? vw : ar1 ? vw * rho ** Math.abs(i - j) : 0)));
    cov.forEach((row, i) => row.forEach((v, j) => { close(v, ref.expectedCovariance[i][j], 'stated covariance'); close(r.expected.correlation[i][j], v / (vb + vw), 'stated correlation'); }));
    // errors about the means given, one row per subject
    const E = []; let row = 0;
    input.groups.forEach((g, gi) => {
      const cell = new Array(T).fill(0);
      for (let s = 0; s < g.n; s++) { const e = []; for (let t = 0; t < T; t++) { assert.equal(r.columns.group[row], g.name); cell[t] += y[row] / g.n; e.push(y[row] - g.means[t]); row += 1; } E.push(e); }
      cell.forEach((m, t) => { close(m, ref.cellMeans[gi][t], 'cell mean'); within(m, g.means[t], Math.sqrt((vb + vw) / g.n), `mean of ${g.name} at time ${t + 1}`); });
    });
    const m = Array.from({ length: T }, (_, t) => mean(E.map(e => e[t])));
    for (let i = 0; i < T; i++) for (let j = 0; j <= i; j++) {
      let s = 0; for (const e of E) s += (e[i] - m[i]) * (e[j] - m[j]);
      const sij = s / (Nsub - 1);
      close(sij, ref.covariance[i][j], `covariance ${i} ${j}`, 1e-7);
      within(sij, cov[i][j], Math.sqrt((cov[i][i] * cov[j][j] + cov[i][j] ** 2) / (Nsub - 1)), `covariance ${i} ${j}`);
    }
    // one-way ANOVA estimator on the residuals about the cell means found (subjects within groups)
    const G = input.groups.length; let ssb = 0, ssw = 0; row = 0;
    input.groups.forEach((g, gi) => { for (let s = 0; s < g.n; s++) { const res = []; for (let t = 0; t < T; t++) { res.push(y[row] - ref.cellMeans[gi][t]); row += 1; } const sm = mean(res); ssb += T * sm * sm; for (const v of res) ssw += (v - sm) ** 2; } });
    const dfb = Nsub - G, msb = ssb / dfb, msw = ssw / (dfb * (T - 1));
    close(msb, ref.msBetween, 'MS between', 1e-7); close(msw, ref.msWithin, 'MS within', 1e-7);
    const total = cov.flat().reduce((s, v) => s + v, 0), eMsb = total / T, eMsw = (T * (vb + vw) - total / T) / (T - 1);
    within(msb, eMsb, eMsb * Math.sqrt(2 / dfb), 'MS between against its expectation');
    if (!ar1) {   // compound symmetry: the estimator recovers the two components (under ar1 the mean squares mix them; the covariances above carry that check)
      within(msw, vw, vw * Math.sqrt(2 / (dfb * (T - 1))), 'within variance');
      within((msb - msw) / T, vb, Math.sqrt(2 * eMsb ** 2 / dfb + 2 * vw ** 2 / (dfb * (T - 1))) / T, 'between variance');
      close(r.expected.icc, vb / (vb + vw), 'icc');
    } else close(msw, eMsw, 'MS within against its expectation under ar1', 0.03);   // not chi-square under ar1: 3%, about 3 SE at these sizes
    for (let t = 0; t < T; t++) { close(ksNormal(E.map(e => e[t]), Math.sqrt(vb + vw)), ref.ksTimes[t].D, 'KS D time ' + t, 1e-8); assert.ok(ref.ksTimes[t].p > P_MIN); assert.ok(ref.ks2NumPy[t].p > P_MIN); }
    close(ksNormal(E.map(mean), ref.subjectMeanSd), ref.ksSubjectMeans.D, 'KS D subject means', 1e-8);
    assert.ok(ref.ksSubjectMeans.p > P_MIN); assert.ok(ref.ks2NumPyLastMinusFirst.p > P_MIN);
  });
}

test('repeated: layout, times, reproducible, groups independent, compound and ar1 share the first time', () => {
  const base = { groups: [{ name: 'a', n: 3, means: [1, 2, 3] }, { name: 'b', n: 2, means: [0, 0, 0] }], times: ['day 0', 'day 7', 'day 14'], sdBetween: 1, sdWithin: 0.5, seed: 9 };
  const r = N.generateRepeated(base);
  assert.equal(r.ok, true); assert.equal(r.rows, 15);
  assert.deepEqual(r.columns.subject, [1, 1, 1, 2, 2, 2, 3, 3, 3, 4, 4, 4, 5, 5, 5]);
  assert.deepEqual(r.columns.time.slice(0, 4), ['day 0', 'day 7', 'day 14', 'day 0']);
  assert.deepEqual(r.unit, { level: 'subject', n: 5, rowsPerUnit: 3 });   // 5 subjects, not 15 rows
  assert.deepEqual(N.generateRepeated(structuredClone(base)), r);
  const more = N.generateRepeated({ ...base, groups: [{ name: 'a', n: 3, means: [1, 2, 3] }, { name: 'b', n: 4, means: [0, 0, 0] }] });
  assert.deepEqual(more.columns.value.slice(0, 15), r.columns.value);
  const ar = N.generateRepeated({ ...base, structure: 'ar1', rho: 0 });
  ar.columns.value.forEach((v, i) => close(v, r.columns.value[i], 'ar1 with rho 0 is compound symmetry', 1e-12));
  assert.deepEqual(N.generateRepeated({ ...base, times: undefined }).times, [1, 2, 3]);
});

test('refusals: bad input is refused with a reason, never thrown, never NaN', () => {
  const lv = [{ name: 'cage', count: 2, sd: 1 }, { name: 'animal', count: 2, sd: 1 }], gr = [{ name: 'a', mean: 0 }];
  const nested = [[null, 'input_missing'], [{ levels: lv, seed: 1 }, 'groups_missing'], [{ groups: [{ name: 'a', mean: NaN }], levels: lv, seed: 1 }, 'bad_mean'],
    [{ groups: [{ name: 'a', mean: 0 }, { name: ' a ', mean: 1 }], levels: lv, seed: 1 }, 'group_named_twice'], [{ groups: [{ name: '', mean: 0 }], levels: lv, seed: 1 }, 'group_without_name'],
    [{ groups: gr, levels: [lv[0]], seed: 1 }, 'levels_missing'], [{ groups: gr, levels: [lv[0], lv[0]], seed: 1 }, 'level_named_twice'], [{ groups: gr, levels: [lv[0], { name: 'value', count: 2, sd: 1 }], seed: 1 }, 'level_named_twice'],
    [{ groups: gr, levels: [lv[0], { name: 'x', count: 0, sd: 1 }], seed: 1 }, 'bad_count'], [{ groups: gr, levels: [lv[0], { name: 'x', count: 2.5, sd: 1 }], seed: 1 }, 'bad_count'],
    [{ groups: gr, levels: [lv[0], { name: 'x', count: 2, sd: -1 }], seed: 1 }, 'bad_sd'], [{ groups: gr, levels: [lv[0], { name: 'x', count: 2, sd: Infinity }], seed: 1 }, 'bad_sd'],
    [{ groups: gr, levels: [{ name: 'c', count: 1001, sd: 1 }, { name: 'x', count: 1000, sd: 1 }], seed: 1 }, 'total_n_too_large'], [{ groups: gr, levels: [...lv, ...'wxyz'.split('').map(name => ({ name, count: 1, sd: 1 }))], seed: 1 }, 'too_many_levels'],
    [{ groups: gr, levels: lv }, 'bad_seed'], [{ groups: gr, levels: lv, seed: -1 }, 'bad_seed'], [{ groups: gr, levels: lv, seed: 2 ** 32 }, 'bad_seed'],
    [{ groups: [{ name: 'a', mean: 1e308 }], levels: [{ name: 'c', count: 2, sd: 1e308 }, { name: 'x', count: 2, sd: 1e308 }], seed: 1 }, 'value_out_of_range']];
  for (const [input, reason] of nested) { const r = N.generateNested(input); assert.equal(r.ok, false); assert.equal(r.reason, reason); assert.equal(r.analysis, 'generate_nested'); }
  const g = [{ name: 'a', n: 2, means: [0, 1] }];
  const repeated = [[undefined, 'input_missing'], [{ groups: [], sdBetween: 1, sdWithin: 1, seed: 1 }, 'groups_missing'], [{ groups: [{ name: 'a', n: 0, means: [0, 1] }], sdBetween: 1, sdWithin: 1, seed: 1 }, 'bad_n'],
    [{ groups: [{ name: 'a', n: 2, means: [0, 'x'] }], sdBetween: 1, sdWithin: 1, seed: 1 }, 'bad_means'], [{ groups: [...g, { name: 'b', n: 2, means: [0] }], sdBetween: 1, sdWithin: 1, seed: 1 }, 'means_of_unequal_length'],
    [{ groups: g, times: [1], sdBetween: 1, sdWithin: 1, seed: 1 }, 'times_do_not_match_means'], [{ groups: g, times: [1, 1], sdBetween: 1, sdWithin: 1, seed: 1 }, 'time_named_twice'],
    [{ groups: g, sdBetween: -1, sdWithin: 1, seed: 1 }, 'bad_sd'], [{ groups: g, sdBetween: 1, seed: 1 }, 'bad_sd'], [{ groups: g, sdBetween: 1, sdWithin: 1, structure: 'toeplitz', seed: 1 }, 'unknown_structure'],
    [{ groups: g, sdBetween: 1, sdWithin: 1, structure: 'ar1', rho: 1, seed: 1 }, 'bad_rho'], [{ groups: g, sdBetween: 1, sdWithin: 1, structure: 'ar1', seed: 1 }, 'bad_rho'], [{ groups: g, sdBetween: 1, sdWithin: 1, rho: 0.5, seed: 1 }, 'rho_without_ar1'],
    [{ groups: g, sdBetween: 1, sdWithin: 1, seed: 1.5 }, 'bad_seed'], [{ groups: [{ name: 'a', n: 1001, means: new Array(1000).fill(0) }], sdBetween: 1, sdWithin: 1, seed: 1 }, 'total_n_too_large']];
  for (const [input, reason] of repeated) { const r = N.generateRepeated(input); assert.equal(r.ok, false); assert.equal(r.reason, reason); assert.equal(r.analysis, 'generate_repeated'); }
  const thrower = { get groups() { throw new Error('x'); } };
  assert.equal(N.generateNested(thrower).reason, 'bad_input'); assert.equal(N.generateRepeated(thrower).reason, 'bad_input');
  // sd 0 everywhere: every value is its mean
  assert.deepEqual(N.generateNested({ groups: [{ name: 'a', mean: 3 }], levels: [{ name: 'c', count: 2, sd: 0 }, { name: 'x', count: 2, sd: 0 }], seed: 1 }).columns.value.map(v => v + 0), [3, 3, 3, 3]);
});
