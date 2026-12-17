// factorial.mjs (threeWay, repeated) against statsmodels 0.15.0 (Type III with Sum contrasts, Type II, cell-means
// t and F tests), pingouin 0.7.0 (repeated-measures F, Greenhouse-Geisser and Huynh-Feldt epsilons, Mauchly) and
// SciPy (paired t): refs-factorial.json, made by make_refs_factorial.py. R was not available (install refused).
// The data are invented examples.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load } from '../factorial.mjs';

const REF = JSON.parse(readFileSync(new URL('./refs-factorial.json', import.meta.url)));
const X = await load();
const near = (got, want, rel, what) => assert.ok(Math.abs(got - want) <= rel * Math.max(1e-12, Math.abs(want)), `${what}: ${got} vs ${want}`);
const cols = r => ({ y: r.data.y, A: r.data.A, B: r.data.B, C: r.data.G, K: r.data.K });
const opt = { response: 'y', factor: 'A', by: ['B', 'C'], control: 'ctl' };
const CONTRACT = ['ok', 'analysis', 'scale', 'cells', 'test', 'interaction', 'effect', 'checks', 'sensitivity', 'counts'];

function checkTable(rows, want, what) {
  for (const [term, [F, p]] of Object.entries(want)) {
    const r = rows.find(x => x.term === term);
    assert.ok(r, what + ' missing ' + term); near(r.F, F, 1e-8, `${what} ${term} F`); near(r.p, p, 1e-6, `${what} ${term} p`);
  }
}
// Each contrast against the statsmodels cell-means t test at the same averaging (estimate, se, unadjusted p).
function checkContrasts(res, ref, log) {
  const at = res.effect.at, table = at.length === 2 ? ref.cells : !at.length ? ref.main : at[0] === 'B' ? ref.byB : ref.byC;
  for (const c of res.effect.contrasts) {
    const key = [c.of[0], ...at.map(f => c.at[f])].join('|'), [e, se, p] = table[key];
    near(log ? Math.log(c.estimate) : c.estimate, e, 1e-8, key + ' estimate'); near(c.se, se, 1e-8, key + ' se'); near(c.p, p, 1e-6, key + ' p');
  }
  return table;
}
const holmOf = ps => { const o = ps.map((p, i) => [p, i]).sort((a, b) => a[0] - b[0]), out = []; let run = 0;
  o.forEach(([p, i], r) => { run = Math.max(run, Math.min(1, (ps.length - r) * p)); out[i] = run; }); return out; };

test('threeWay balanced: Type III table, highest order first; three-way present gives cell simple effects and simple interactions', () => {
  const ref = REF.balanced, r = X.threeWay(cols(ref), opt);
  assert.ok(r.ok, r.reason); CONTRACT.forEach(k => assert.ok(k in r, 'missing ' + k));
  checkTable(r.test.rows, ref.type3, 'type 3');
  assert.deepEqual(r.test.rows.map(x => x.term).slice(0, 4), ['A:B:C', 'A:B', 'A:C', 'B:C']);
  near(r.test.sigma, ref.sigma, 1e-10, 'sigma'); assert.equal(r.test.residualDf, ref.dfResid);
  assert.equal(r.interaction.present, true); assert.equal(r.effect.reason, 'three_way_interaction_present');
  assert.deepEqual(r.effect.at, ['B', 'C']); assert.equal(r.effect.contrasts.length, 8);
  checkContrasts(r, ref, false);
  const want = holmOf(r.effect.contrasts.map(c => c.p));
  r.effect.contrasts.forEach((c, i) => near(c.pHolm, want[i], 1e-12, 'Holm'));
  for (const s of r.effect.simpleInteractions) { const [F, p] = ref.simpleAB[s.at.C]; near(s.F, F, 1e-8, 'simple A:B F ' + s.at.C); near(s.p, p, 1e-6, 'simple A:B p'); }
  assert.equal(r.sensitivity.id, null);
});

test('threeWay unbalanced: Type III primary, Type II sensitivity (statsmodels)', () => {
  const ref = REF.unbalanced, r = X.threeWay(cols(ref), opt);
  assert.ok(r.ok, r.reason);
  checkTable(r.test.rows, ref.type3, 'type 3');
  assert.equal(r.sensitivity.id, 'type_2'); checkTable(r.sensitivity.result.rows, ref.type2, 'type 2');
  // engine-fix-2 (29 Nov 2026, round 1): the same class when type 2 gives the same report layout: A:B:C agrees and, when
  // neither type finds it, the two-way terms holding the factor point to the same layout (not A:B:C alone, as before)
  const gateTerms = r.test.rows.map(x => x.term).filter(t => t.split(':').length === 2 && t.split(':').includes(r.factors.factor));
  assert.equal(gateTerms.length, 2);
  const layoutOf = tab => (tab['A:B:C'][1] < 0.05 ? 'three' : gateTerms.map(t => (tab[t][1] < 0.05 ? 1 : 0)).join(''));
  assert.equal(r.sensitivity.sameClass, layoutOf(ref.type2) === layoutOf(ref.type3));
  checkContrasts(r, ref, false);
  assert.equal(r.checks.find(c => c.id === 'units_per_cell').outcome, 'unequal_cells');
});

test('threeWay on logs: ratios, Type II before raw scale when cells are unequal', () => {
  const ref = REF.unbalanced_log, r = X.threeWay(cols(ref), { ...opt, log: true });
  assert.ok(r.ok, r.reason); assert.equal(r.scale, 'log'); assert.equal(r.effect.kind, 'ratio');
  checkTable(r.test.rows, ref.type3, 'type 3 log');
  checkContrasts(r, ref, true);
  assert.equal(r.sensitivity.id, 'type_2'); assert.equal(r.sensitivity.precedence, 'type_2_before_raw_scale');
});

test('threeWay without interactions: main effect averaged over the other two; eachLevel forces cells', () => {
  const ref = REF.no_interaction, r = X.threeWay(cols(ref), opt);
  assert.ok(r.ok, r.reason); checkTable(r.test.rows, ref.type3, 'type 3');
  assert.equal(r.effect.report, 'main_effect'); assert.equal(r.effect.reason, 'no_interaction'); assert.equal(r.effect.contrasts.length, 2);
  checkContrasts(r, ref, false); assert.ok(!('simpleInteractions' in r.effect));
  const e = X.threeWay(cols(ref), { ...opt, eachLevel: true });
  assert.equal(e.effect.reason, 'asked_each_level'); checkContrasts(e, ref, false);
  for (const s of e.effect.simpleInteractions) near(s.F, ref.simpleAB[s.at.C][0], 1e-8, 'simple A:B F');
});

test('threeWay with only the factor x by[0] interaction: simple effects at each level of by[0], averaged over by[1]', () => {
  const ref = REF.ab_only, r = X.threeWay(cols(ref), opt);
  assert.ok(r.ok, r.reason); checkTable(r.test.rows, ref.type3, 'type 3');
  const ab = ref.type3['A:B'][1] < 0.05, ac = ref.type3['A:C'][1] < 0.05, three = ref.type3['A:B:C'][1] < 0.05;
  assert.ok(ab && !ac && !three, 'reference data should have A:B only');
  assert.deepEqual(r.effect.at, ['B']); assert.equal(r.effect.reason, 'interaction_present'); assert.equal(r.effect.contrasts.length, 4);
  checkContrasts(r, ref, false);
});

test('threeWay with a block: block row in the Type III table', () => {
  const ref = REF.balanced_block, r = X.threeWay(cols(ref), { ...opt, block: 'K' });
  assert.ok(r.ok, r.reason);
  checkTable(r.test.rows.map(x => ({ ...x, term: x.term === 'K' ? 'block' : x.term })), ref.type3, 'type 3 block');
});

test('threeWay refusals', () => {
  const d = cols(REF.balanced);
  const drop = pred => { const k = d.y.map((_, i) => i).filter(i => !pred(i)); return Object.fromEntries(Object.entries(d).map(([c, v]) => [c, k.map(i => v[i])])); };
  const cell = i => d.A[i] === 'm1' && d.B[i] === 'F' && d.C[i] === 'lo';
  assert.equal(X.threeWay(drop(cell), opt).reason, 'empty_cell');
  let seen = 0; assert.equal(X.threeWay(drop(i => cell(i) && seen++ < 2), opt).reason, 'fewer_than_2_per_cell');
  assert.equal(X.threeWay(drop(i => d.C[i] === 'lo'), opt).reason, 'a_factor_has_one_level');
  assert.equal(X.threeWay(d, { ...opt, control: 'none' }).reason, 'bad_control');
  assert.equal(X.threeWay({ ...d, K: d.K.map(() => 'k0') }, { ...opt, block: 'K' }).reason, 'a_factor_has_one_level');
  assert.equal(X.threeWay(d, { ...opt, by: ['B'] }).reason, 'bad_columns');
  assert.equal(X.threeWay(d, { ...opt, by: ['B', 'A'] }).reason, 'bad_columns');
  assert.equal(X.threeWay({ ...d, y: d.y.map((v, i) => (i ? v : 'x')) }, opt).reason, 'values_not_numbers');
  assert.equal(X.threeWay({ ...d, y: d.y.map((v, i) => (i ? v : -1)) }, { ...opt, log: true }).reason, 'log_needs_positive_values');
  assert.equal(X.threeWay({ ...d, B: d.B.map((v, i) => (i ? v : '')) }, opt).reason, 'missing_values');
});

const RM = REF.repeated, G = RM.values.map((v, j) => ({ name: 'c' + j, values: v }));
test('repeated: F, Huynh-Feldt (Lecoutre) and Greenhouse-Geisser epsilons and P, Mauchly (pingouin, statsmodels)', () => {
  const r = X.repeated(G);
  assert.ok(r.ok, r.reason);
  near(r.test.value, RM.F, 1e-10, 'F'); near(r.test.value, RM.F_pingouin, 1e-10, 'F pingouin');
  near(r.test.epsilon, RM.hf, 1e-10, 'HF epsilon'); near(r.test.p, RM.pHF, 1e-8, 'HF p');
  near(r.sensitivity.result.epsilon, RM.gg, 1e-10, 'GG epsilon'); near(r.sensitivity.result.p, RM.pGG, 1e-8, 'GG p');
  near(r.checks.find(c => c.id === 'uncorrected_f').p, RM.pUncorrected, 1e-8, 'uncorrected p');
  const m = r.checks.find(c => c.id === 'sphericity'); near(m.value, RM.mauchlyW, 1e-8, 'Mauchly W'); near(m.p, RM.mauchlyP, 1e-6, 'Mauchly p');
  assert.equal(m.switchesTest, false); assert.equal(r.test.correction, 'huynh_feldt_lecoutre');
});

test('repeated: paired t per pair (SciPy), Holm across all pairs, Bonferroni simultaneous interval', () => {
  const r = X.repeated(G);
  assert.equal(r.effect.pairs.length, 6); assert.equal(r.effect.family.of, 'all_pairs');
  for (const q of r.effect.pairs) {
    const [e, t, p, lo, hi, blo, bhi] = RM.pairs[q.of.join('-')];
    near(q.estimate, e, 1e-10, 'diff'); near(q.t, t, 1e-9, 't'); near(q.p, p, 1e-8, 'p'); near(q.ci[0], lo, 1e-9, 'lo'); near(q.ci[1], hi, 1e-9, 'hi');
    near(q.simultaneousCi[0], blo, 1e-9, 'Bonferroni lo'); near(q.simultaneousCi[1], bhi, 1e-9, 'Bonferroni hi');
  }
  const want = holmOf(r.effect.pairs.map(q => q.p));
  r.effect.pairs.forEach((q, i) => near(q.pHolm, want[i], 1e-12, 'Holm'));
  const c = X.repeated(G, { control: 0 });
  assert.equal(c.effect.pairs.length, 3); assert.deepEqual(c.effect.pairs.map(q => q.of), [[1, 0], [2, 0], [3, 0]]);
});

test('repeated on logs and refusals', () => {
  const r = X.repeated(G, { log: true });
  assert.ok(r.ok); assert.equal(r.effect.kind, 'ratio');
  const d = G[1].values.map((v, i) => Math.log(v) - Math.log(G[0].values[i])), md = d.reduce((s, v) => s + v, 0) / d.length;
  near(r.effect.pairs.find(q => q.of.join() === '1,0').estimate, Math.exp(md), 1e-12, 'ratio');
  assert.equal(X.repeated(G.slice(0, 2)).reason, 'wrong_number_of_groups');
  assert.equal(X.repeated([G[0], G[1], { name: 'x', values: G[2].values.slice(1) }]).reason, 'units_differ_in_length');
  assert.equal(X.repeated(G.map(g => ({ ...g, values: g.values.slice(0, 2) }))).reason, 'fewer_than_3_units');
  assert.equal(X.repeated(G, { control: 9 }).reason, 'bad_control');
  assert.equal(X.repeated(G.map(g => ({ ...g, values: [1, 2, 3] }))).reason, 'no_spread');
  // Fewer units than conditions (n - 1 < k - 1): refused whole (below), also on logs.
  const few = X.repeated(G.map(g => ({ ...g, values: g.values.slice(0, 3) })), { log: true });
  assert.equal(few.reason, 'too_few_units_for_conditions');
});

// Sphericity cannot be judged (R 4.3.3, afex 1.3.1, car 3.1.2: aov_car(y ~ occ + Error(unit / occ)) gives NA epsilons)
// when n - 1 < k - 1 (the covariance of the k - 1 contrasts has rank at most n - 1) or when one condition follows
// exactly from the others (rank deficient however many units). Tally refuses whole rather than a capped epsilon.
const byUnit = (y, k) => Array.from({ length: k }, (_, j) => ({ name: 'c' + (j + 1), values: y.filter((_, i) => i % k === j) }));
test('repeated: 4 units x 7 conditions refused with the counts (R: NA epsilons)', () => {
  const y = [8.076, 9.415, 10.518, 7.696, 10.392, 10.06, 10.171, 12.233, 7.562, 12.535, 8.51, 7.738, 8.567, 10.505, 10.304, 9.385, 8.094, 8.704, 12.449, 10.4, 8.843, 8.115, 9.593, 6.667, 9.031, 8.518, 12.321, 12.024];
  for (const log of [false, true]) {
    const r = X.repeated(byUnit(y, 7), { log });
    assert.equal(r.ok, false); assert.equal(r.reason, 'too_few_units_for_conditions');
    assert.deepEqual([r.counts.total, r.counts.conditions, r.counts.unitsNeeded], [4, 7, 7]);
  }
});
test('repeated: a condition that follows exactly from another (c3 = c1 + 2) is refused as covariance_singular (R: NA)', () => {
  const y = [7.039, 13.154, 9.039, 8.16, 6.005, 9.455, 8.005, 8.743, 9.787, 10.856, 11.787, 7.412, 8.441, 10.024, 10.441, 8.593, 12.378, 10.681, 14.378, 9.413, 10.447, 14.014, 12.447, 9.395];
  assert.equal(X.repeated(byUnit(y, 4)).reason, 'covariance_singular');
  assert.equal(X.repeated(byUnit(y, 4), { log: true }).ok, true);   // on logs c1 + 2 is no longer exact; c3 = 2 c1 is
  assert.equal(X.repeated(byUnit(y.map((v, i) => (i % 4 === 2 ? 2 * y[i - 2] : v)), 4), { log: true }).reason, 'covariance_singular');
  // scale does not matter: the rule is relative
  assert.equal(X.repeated(byUnit(y.map(v => v * 1e-9), 4)).reason, 'covariance_singular');
});
test('repeated: the boundary n - 1 = k - 1 (4 units x 4 conditions) still runs, as R', () => {
  const y = [8.818, 10.053, 6.967, 7.275, 12.357, 8.132, 12.647, 11.25, 9.909, 7.992, 8.343, 9.303, 6.923, 9.489, 7.7, 10.025];
  const r = X.repeated(byUnit(y, 4));
  assert.equal(r.ok, true, r.reason);
  near(r.test.value, 0.14640808597016, 1e-6, 'F'); near(r.sensitivity.result.epsilon, 0.545905625651177, 1e-6, 'GG epsilon');
  near(r.test.epsilonUncapped, 1.11353932987563, 1e-6, 'HF epsilon'); near(r.test.p, 0.92940347230698, 1e-6, 'HF P (capped at 1)');
  near(r.sensitivity.result.p, 0.829661686351555, 1e-6, 'GG P');
});
