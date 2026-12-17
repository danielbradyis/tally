// Register 634P-2 (26 Nov 2026) at the front door (index.mjs): the methods merged on 26 Nov after register 634P.
// For each id: it is registered and loads; the front door gives the file's own result (built here straight from the engine
// file on the same input), with `analysis` set to the id; a misspelt option, field or nested key is refused, never dropped.
// The numbers themselves are checked against references in each file's own tests (named in tally/docs/jobs/register-2/REPORT.md).
// Run: node --test engine/results/test/register-634p2-ids.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load, META } from '../index.mjs';
import { dixonRatio } from '../dixon.mjs';
import { load as loadNoec } from '../noec.mjs';
import { clusterG, coxIndex } from '../clusterg.mjs';
import { allelicRichness } from '../allelicrich.mjs';
import { createGenorm } from '../genorm.mjs';
import { load as loadBoost } from '../../distributions/module/tally_dist.mjs';
import { createGenerateNested } from '../../resampling/generatenested.mjs';
import { createGenerateCorrelated } from '../../resampling/generatecorrelated.mjs';
import { createGenerateSurvival } from '../../resampling/generatesurvival.mjs';

const json = p => JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8'));
const A = await load();
const N = await loadNoec(), G = createGenorm(), boost = await loadBoost();
const GN2 = createGenerateNested({ dist: boost }), GC = createGenerateCorrelated({ dist: boost }), GS = createGenerateSurvival();

// the file's result as the front door gives it: function fields left out, `analysis` the id, ok true unless refused
const asFront = (id, r) => { const o = { ok: true }; for (const [k, v] of Object.entries(r)) if (typeof v !== 'function') o[k] = v; return { ...o, analysis: id }; };
const same = (id, input, opt, direct) => {
  const got = A[id](input, opt), want = asFront(id, direct);
  assert.equal(got.ok, true, `${id}: ${got.reason} ${got.detail || got.message || ''}`);
  assert.equal(got.analysis, id);
  assert.deepEqual(got, want, id);
  return got;
};
const refused = (id, input, opt, reason, name) => {
  const r = A[id](input, opt);
  assert.equal(r.ok, false, id + ' accepted ' + name); assert.equal(r.analysis, id); assert.equal(r.reason, reason, id + ': ' + r.reason);
  if (name !== undefined) assert.equal(r.option ?? r.field, name, id);
  return r;
};

// ---- the data, one case per id, from the files' own tests
const DIX = json('./refs-dixon.json').cases;
const NOEC = json('./refs-noec.json').cases, noecIn = c => c.concentrations.map((x, i) => ({ concentration: x, values: c.groups[i] }));
const CG = json('../../../docs/jobs/hedges-allelic/refs-clusterg.json');
const AL = json('../../../docs/jobs/hedges-allelic/refs-allelic.json').tables[0];
const GN = json('../../../docs/jobs/qpcr/refs-genorm.json').cases;
// rows of a cluster trial: 4 cages a side, larvae measured (made up, deterministic)
const ROWS = { values: [], arm: [], cluster: [] };
[[6, 4, 7, 5], [5, 8, 3, 6]].forEach((sizes, a) => sizes.forEach((n, c) => { for (let i = 0; i < n; i++) {
  ROWS.values.push(10 + 2 * (1 - a) + 0.4 * c + Math.sin(ROWS.values.length * 1.7)); ROWS.arm.push(a ? 'control' : 'treated'); ROWS.cluster.push((a ? 'c' : 't') + c); } }));

const IDS = ['dixon_ratio', 'noec', 'cluster_hedges_g', 'cox_index', 'allelic_richness', 'qpcr_genorm',
  'generate_nested', 'generate_repeated', 'generate_correlated', 'generate_correlated_binary', 'generate_survival'];

test('register 634P-2: every id is in META, loads and is not unavailable', () => {
  for (const id of IDS) { assert.ok(id in META, id); assert.equal(typeof A[id], 'function', id); assert.ok(!A.unavailable.includes(id), id); }
});

test('dixon_ratio (1.13): the file\'s result, from a list, { values, holders } and options; misspelt keys refused', () => {
  const x = DIX.one_high_n3.data;
  same('dixon_ratio', x, {}, dixonRatio(x, {}));
  same('dixon_ratio', x, { ratio: 'r10', alpha: 0.01 }, dixonRatio(x, { ratio: 'r10', alpha: 0.01 }));
  const h = { values: [1, 1.2, 2, 2.1, 3, 3.3, 9, 9.4], holders: ['a', 'a', 'b', 'b', 'c', 'c', 'd', 'd'] };
  const r = same('dixon_ratio', h, {}, dixonRatio(h, {}));
  assert.equal(r.n, 4); assert.equal(r.unit, 'holder_means');
  same('dixon_ratio', [h], {}, dixonRatio([h], {}));
  refused('dixon_ratio', x, { Ratio: 'r11' }, 'option_not_taken', 'Ratio');
  refused('dixon_ratio', { values: x, holder_s: [] }, {}, 'field_not_taken', 'holder_s');
  refused('dixon_ratio', [{ values: x, cages: [1, 2, 3] }], {}, 'field_not_taken', 'values.cages');
});

test('noec (18.17): the file\'s result for Dunnett and the step-down trend test; a Monte Carlo draw needs a stated seed', () => {
  const g = noecIn(NOEC.reproduction_falls);
  same('noec', g, {}, N.noec(g, {}));
  same('noec', { groups: g }, { direction: 'decrease' }, N.noec(g, { direction: 'decrease' }));
  const jt = { method: 'jonckheere_step_down', trend: { method: 'normal' } };
  same('noec', g, jt, N.noec(g, jt));
  const tied = noecIn(NOEC.counts_with_ties), mc = { method: 'jonckheere_step_down', trend: { B: 2000 } };
  assert.ok(N.noec(tied, mc).steps.some(s => s.pMethod === 'montecarlo'), 'the tied case draws');
  refused('noec', tied, mc, 'seed_needed');
  const seeded = { method: 'jonckheere_step_down', trend: { B: 2000, seed: 7 } };
  same('noec', tied, seeded, { ...N.noec(tied, seeded), seed: 7 });   // the front door adds the seed it used
  refused('noec', g, { Method: 'dunnett' }, 'option_not_taken', 'Method');
  refused('noec', g, { trend: { seeds: 1 } }, 'option_not_taken', 'trend.seeds');
  refused('noec', g.map((r, i) => (i === 1 ? { ...r, vessel: [1, 2, 3, 4] } : r)), {}, 'field_not_taken', 'groups.vessel');
  refused('noec', { groups: g, alpha: 0.1 }, {}, 'field_not_taken', 'alpha');
});

test('cluster_hedges_g and cox_index (6.9): the file\'s results, summaries and rows; misspelt keys refused', () => {
  const c = CG.cluster[0], s = { difference: c.difference, sd: c.sd, treatment: { clusterSizes: c.sizesT }, control: { clusterSizes: c.sizesC }, icc: c.icc };
  same('cluster_hedges_g', s, {}, clusterG(s, {}));
  const rows = { ...ROWS, order: ['treated', 'control'] };
  same('cluster_hedges_g', rows, { icc: 0.2 }, clusterG(rows, { icc: 0.2 }));
  refused('cluster_hedges_g', { ...s, ICC: 0.1 }, {}, 'field_not_taken', 'ICC');
  refused('cluster_hedges_g', { ...s, treatment: { clustersizes: c.sizesT } }, {}, 'field_not_taken', 'treatment.clustersizes');
  refused('cluster_hedges_g', s, { iccs: 0.1 }, 'option_not_taken', 'iccs');
  const x = CG.cox[0], b = { treatment: { events: x.events[0], n: x.n[0] }, control: { events: x.events[1], n: x.n[1] } };
  same('cox_index', b, {}, coxIndex(b, {}));
  const cl = { cluster: { icc: 0.1, clusters: 10 } };
  same('cox_index', b, cl, coxIndex(b, cl));
  refused('cox_index', b, { cluster: { icc: 0.1, cluster: 10 } }, 'option_not_taken', 'cluster.cluster');
  refused('cox_index', { ...b, control: { event: 3, n: 20 } }, {}, 'field_not_taken', 'control.event');
  assert.equal(A.cox_index(b, { clustered: true }).reason, 'icc_missing');
});

test('allelic_richness (19.2): the file\'s result, options or fields; misspelt keys refused', () => {
  const opt = { ploidy: AL.ploidy, ...(AL.g_option === null ? {} : { g: AL.g_option }) };
  same('allelic_richness', { genotypes: AL.genotypes, population: AL.population }, opt, allelicRichness(AL.genotypes, AL.population, opt));
  const ind = AL.population.map((_, i) => 'i' + i);
  same('allelic_richness', { genotypes: AL.genotypes, population: AL.population, individual: ind }, opt, allelicRichness(AL.genotypes, AL.population, { ...opt, individual: ind }));
  refused('allelic_richness', { genotypes: AL.genotypes, populations: AL.population }, {}, 'field_not_taken', 'populations');
  refused('allelic_richness', { genotypes: AL.genotypes, population: AL.population }, { Ploidy: 2 }, 'option_not_taken', 'Ploidy');
});

test('qpcr_genorm (11.7): the file\'s result from wells and from quantities; misspelt keys refused', () => {
  const w = { wells: GN.wells.wells, efficiencies: GN.wells.efficiencies };
  same('qpcr_genorm', w, {}, G.stability(w));
  const q = { quantities: GN.quantities.quantities };
  same('qpcr_genorm', q, undefined, G.stability(q));
  refused('qpcr_genorm', { wells: GN.wells.wells.map((r, i) => (i ? r : { ...r, Cq: r.cq })) }, {}, 'field_not_taken', 'wells.Cq');
  refused('qpcr_genorm', { ...w, efficiency: {} }, {}, 'field_not_taken', 'efficiency');
  refused('qpcr_genorm', w, { level: 0.95 }, 'option_not_taken', 'level');
});

test('register 634P-2: options that are not an object are refused; a refusal keeps the file\'s reason', () => {
  for (const id of IDS) assert.equal(A[id]({}, 5).reason, 'bad-option', id);
  assert.equal(A.dixon_ratio([1, 2]).reason, 'fewer_than_3_values');
  assert.equal(A.noec([{ concentration: 1, values: [1, 2] }, { concentration: 2, values: [1, 2] }]).reason, 'no_control_group');
  assert.equal(A.qpcr_genorm({}).reason, 'wells_missing');
});

// the generators (26.5): made-up plans; the seed with the data or as an option (the data win), never assumed
const NEST = { groups: [{ name: 'a', mean: 0 }, { name: 'b', mean: 2 }], levels: [{ name: 'cage', count: 3, sd: 1 }, { name: 'larva', count: 4, sd: 0.5 }] };
const REP = { groups: [{ name: 'a', n: 4, means: [1, 2, 3] }, { name: 'b', n: 3, means: [1, 1, 1] }], sdBetween: 1, sdWithin: 0.5, structure: 'ar1', rho: 0.4 };
const COR = { variables: [{ name: 'x', mean: 0, sd: 1 }, { name: 'y', mean: 5, sd: 2 }], correlation: [[1, 0.6], [0.6, 1]], n: 20 };
const BIN = { variables: [{ name: 'x', p: 0.3 }, { name: 'y', p: 0.5 }], correlation: [[1, 0.2], [0.2, 1]], n: 30 };
const SUR = { groups: [{ name: 'a', n: 10, dist: 'weibull', parameters: { shape: 1.5, median: 10 } }, { name: 'b', n: 10, dist: 'exponential', parameters: { rate: 0.1 } }], censoring: { proportion: 0.3 } };
const GENS = [['generate_nested', NEST, GN2.generateNested, 'levels', 'levels.SD'], ['generate_repeated', REP, GN2.generateRepeated, 'groups', 'groups.mean'],
  ['generate_correlated', COR, GC.generateCorrelated, 'variables', 'variables.SD'], ['generate_correlated_binary', BIN, GC.generateCorrelatedBinary, 'variables', 'variables.prob'],
  ['generate_survival', SUR, GS.generateSurvival, 'groups', 'groups.distribution']];
const misspell = (key, rec) => ({ ...rec, [key.split('.')[1]]: 1 });

test('generators (26.5): the file\'s result with the seed in the data or as an option; no seed refused; misspelt keys refused', () => {
  for (const [id, plan, f, list, bad] of GENS) {
    const a = same(id, { ...plan, seed: 42 }, {}, f({ ...plan, seed: 42 }));
    const b = same(id, plan, { seed: 42 }, f({ ...plan, seed: 42 }));
    assert.deepEqual(a, b, id + ': seed as option');
    same(id, { ...plan, seed: 7 }, { seed: 42 }, f({ ...plan, seed: 7 }));   // the data win
    refused(id, plan, {}, 'bad_seed');
    refused(id, plan, { seed: null }, 'bad_seed');
    refused(id, { ...plan, seed: 1, Seed: 2 }, {}, 'field_not_taken', 'Seed');
    refused(id, plan, { seed: 1, stream: 3 }, 'option_not_taken', 'stream');
    refused(id, { ...plan, seed: 1, [list]: plan[list].map((r, i) => (i ? r : misspell(bad, r))) }, {}, 'field_not_taken', bad);
  }
});

test('generators: the experimental unit is the top level or the subject, never the row', () => {
  const r = A.generate_nested({ ...NEST, seed: 1 });
  assert.equal(r.columns.value.length, 2 * 3 * 4);
  assert.equal(r.unit.n, 2 * 3);
  const q = A.generate_repeated({ ...REP, seed: 1 });
  assert.equal(q.unit.n, 7); assert.equal(q.unit.level, 'subject');
});

// review a9a6b886d18250e77 (26 Nov 2026), finding 1: a seed that is not a whole number from 0 to 2^32 - 1 ran silently as seed 1
// (engine/ranks/core.mjs makeRng); every seed gate of the front door now refuses it (bad_seed), and noec reports the seed it used.
const BAD_SEEDS = ['abc', 'xyz', '7', 1.5, -1, 2 ** 32, NaN, Infinity, {}, [], true];
test('seed gates: a seed that is not a whole number 0 to 2^32 - 1 is refused (bad_seed), never run as seed 1', () => {
  const tied = noecIn(NOEC.counts_with_ties), mc = s => ({ method: 'jonckheere_step_down', trend: { B: 2000, seed: s } });
  for (const s of BAD_SEEDS) refused('noec', tied, mc(s), 'bad_seed', undefined);
  const r = A.noec(tied, mc(7));
  assert.equal(r.ok, true); assert.equal(r.seed, 7, 'noec reports the seed used');
  assert.equal(A.noec(tied, mc(2 ** 32 - 1)).ok, true);
  assert.equal(A.noec(tied, mc(0)).ok, true);
  // a stated bad seed is refused even where no step draws
  refused('noec', noecIn(NOEC.reproduction_falls), { trend: { seed: 'abc' } }, 'bad_seed', undefined);
  assert.equal(A.noec(noecIn(NOEC.reproduction_falls), {}).seed, undefined, 'no draw, no seed');
  const rows = json('../../../docs/jobs/partly-b3-psychometrics/data-omega.json').one.rows;
  for (const s of BAD_SEEDS) {
    refused('omega_interval', rows, { resamples: 100, seed: s, method: 'percentile' }, 'bad_seed', undefined);
    assert.equal(A.parallel_analysis(rows, { seed: s }).reason, 'bad_seed', 'parallel_analysis ' + String(s));
    assert.equal(A.factor_analysis(rows, { seed: s }).reason, 'bad_seed', 'factor_analysis ' + String(s));
    assert.equal(A.factor_analysis(rows, { parallel: { seed: s } }).reason, 'bad_seed', 'factor_analysis parallel.seed ' + String(s));
  }
});

test('noec: the number of Monte Carlo draws (trend.B) must be a whole number of at least 1', () => {
  const tied = noecIn(NOEC.counts_with_ties);
  for (const B of ['abc', 1.5, 0, -5, null]) assert.equal(A.noec(tied, { method: 'jonckheere_step_down', trend: { B, seed: 3 } }).reason, 'trend_test_bad_draws', String(B));
});
