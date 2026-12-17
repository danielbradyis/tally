// Job qpcr (26 Nov 2026), catalogue row 11.7: the uncertainty of the amplification efficiency carried into the fold change
// (Hellemans et al. 2007) and the paired layout. Reference: tally/docs/jobs/qpcr/refs-qpcr634p.json, made by
// make_refs_qpcr634p.py beside it (hand formulas in Python with NumPy, SciPy ttest_ind, ttest_rel, t.ppf; Monte Carlo draws).
// Run: node --test tally/engine/results/test/qpcr-634p.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { load } from '../qpcr.mjs';
import { load as loadIndex } from '../index.mjs';

const Q = await load();
const OLD = JSON.parse(await readFile(new URL('../../../docs/jobs/partly-finish/d/refs-qpcr.json', import.meta.url), 'utf8'));
const REF = JSON.parse(await readFile(new URL('../../../docs/jobs/qpcr/refs-qpcr634p.json', import.meta.url), 'utf8'));
const close = (a, b, m, tol = 1e-9) => { assert.equal(typeof a, 'number', m + ' is not a number: ' + a); assert.ok(Math.abs(a - b) <= tol * Math.max(Math.abs(b), 1e-300), `${m}: ${a} vs ${b}`); };
const finiteDeep = (v, path = 'result') => {
  if (typeof v === 'number') assert.ok(Number.isFinite(v), path + ' is ' + v);
  else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) finiteDeep(x, path + '.' + k);
};
const GENES = ['target', 'ref1', 'ref2'], TWO = REF.cases.twoGroups, PAIRED = REF.cases.paired;
const base = (wells, extra = {}) => ({ wells, target: 'target', references: ['ref1', 'ref2'], control: 'ctrl', efficiencies: TWO.efficiencies, ...extra });
const withSe = (wells, extra = {}) => base(wells, { efficiencySe: TWO.efficiencySe, efficiencyDf: TWO.efficiencyDf, ...extra });
const sameCarried = (u, e, m) => {
  for (const k of ['log2FoldChange', 'se', 'seBiological', 'seEfficiency', 'df', 't']) close(u[k], e[k], m + ' ' + k);
  for (const g of GENES) close(u.seEfficiencyByGene[g], e.seEfficiencyByGene[g], m + ' by gene ' + g);
  close(u.p, e.p, m + ' p', 1e-8);
  for (const k of [0, 1]) { close(u.log2Ci[k], e.log2Ci[k], m + ' log2Ci', 1e-8); close(u.foldCi[k], 2 ** e.log2Ci[k], m + ' foldCi', 1e-8); }
  close(u.foldChange, 2 ** e.log2FoldChange, m + ' fold');
};

test('efficiency: ESe is the delta-method standard error of E (hand formula on SciPy linregress) and agrees with a Monte Carlo draw of the slope', () => {
  for (const g of GENES) {
    const d = OLD.cases['efficiency.' + g].data, r = Q.efficiency({ log10Quantity: d.log10q, cq: d.cq }), e = REF.efficiency[g];
    close(r.E, e.E, g + ' E'); close(r.ESe, e.ESe, g + ' ESe'); assert.equal(r.df, e.df);
    close(r.ESe, e.monteCarloSdOfE, g + ' Monte Carlo', 0.01);
    assert.ok(r.ECi[0] < r.E - r.ESe && r.E + r.ESe < r.ECi[1], 'the 95 per cent interval is wider than one SE each side');
  }
});

test('two groups: the efficiency uncertainty carried into the fold change matches the hand formula; the Monte Carlo SD agrees', () => {
  const r = Q.normalise(withSe(OLD.wells)), c = r.comparison, u = c.withEfficiencyUncertainty, e = TWO.expected.groups.trt;
  assert.equal(r.ok, true, r.reason);
  sameCarried(u, e, 'two groups');
  close(u.seEfficiency, e.monteCarloSeEfficiency, 'Monte Carlo', 0.01);
  assert.equal(u.method, 'delta_method_welch_satterthwaite');
  assert.deepEqual(r.efficiencySe, TWO.efficiencySe); assert.deepEqual(r.efficiencyDf, TWO.efficiencyDf);
  assert.match(r.conventions.efficiencyUncertainty, /Hellemans/);
  finiteDeep(r);
  // the plain result beside it is exactly what it was without the option
  const plain = Q.normalise(base(OLD.wells));
  const { withEfficiencyUncertainty, ...rest } = c;
  assert.deepEqual(rest, plain.comparison);
  assert.equal(plain.comparison.withEfficiencyUncertainty, undefined); assert.equal(plain.efficiencySe, undefined);
  assert.equal(plain.samples[0].log2RelativeSe, undefined);
  close(c.t, e.plain.t, 'plain t'); close(c.df, e.plain.df, 'plain df'); close(c.p, e.plain.p, 'plain p', 1e-8);
});

test('degrees of freedom of an efficiency not given: counted as infinite; given as Infinity is the same', () => {
  const e = REF.cases['twoGroups.dfNotGiven'].expected.groups.trt;
  const r = Q.normalise(base(OLD.wells, { efficiencySe: TWO.efficiencySe }));
  sameCarried(r.comparison.withEfficiencyUncertainty, e, 'df not given');
  assert.deepEqual(r.efficiencyDf, { target: null, ref1: null, ref2: null });
  const inf = Q.normalise(base(OLD.wells, { efficiencySe: TWO.efficiencySe, efficiencyDf: { target: Infinity, ref1: Infinity, ref2: Infinity } }));
  assert.deepEqual(inf.comparison, r.comparison);
  finiteDeep(inf);
});

test('three groups: each comparison with the control carries the uncertainty; Holm over the family', () => {
  const r = Q.normalise(withSe(OLD.wells.concat(OLD.third))), e = REF.cases.threeGroups.expected.groups;
  assert.equal(r.ok, true, r.reason); assert.equal(r.comparison.pairs.length, 2);
  for (const q of r.comparison.pairs) {
    sameCarried(q.withEfficiencyUncertainty, e[q.of[0]], q.of[0]);
    close(q.withEfficiencyUncertainty.pHolm, e[q.of[0]].pHolm, q.of[0] + ' pHolm', 1e-8);
    close(q.withEfficiencyUncertainty.seEfficiency, e[q.of[0]].monteCarloSeEfficiency, q.of[0] + ' Monte Carlo', 0.01);
  }
  finiteDeep(r);
});

test('each sample: SE of its log2 relative quantity, efficiency part and technical-well part (Hellemans 2007 by hand)', () => {
  const r = Q.normalise(withSe(OLD.wells)), e = TWO.expected.samples;
  assert.equal(r.samples.length, Object.keys(e).length);
  for (const s of r.samples) for (const k of ['efficiency', 'technical', 'total']) close(s.log2RelativeSe[k], e[s.sample][k], s.sample + ' ' + k);
  // one well per sample and gene: the technical part is not known and is not given as 0
  const single = OLD.wells.filter((w, i, a) => a.findIndex(x => x.sample === w.sample && x.gene === w.gene) === i);
  const one = Q.normalise(withSe(single));
  for (const s of one.samples) { assert.equal(s.log2RelativeSe.technical, null); assert.equal(s.log2RelativeSe.total, null); assert.ok(s.log2RelativeSe.efficiency >= 0); }
});

test('rules that always hold: SE 0 changes nothing; the interval only widens; a larger SE gives a wider interval; the shared error does not shrink with more samples', () => {
  const zero = Q.normalise(base(OLD.wells, { efficiencySe: { target: 0, ref1: 0, ref2: 0 } })), z = zero.comparison.withEfficiencyUncertainty, c = zero.comparison;
  close(z.se, c.se, 'se', 1e-12); close(z.df, c.df, 'df', 1e-12); close(z.p, c.p, 'p', 1e-9); assert.equal(z.seEfficiency, 0);
  // The SE always grows. The interval is NOT always wider: with few biological df a small added error of many df raises the
  // Welch-Satterthwaite df, and the t quantile falls faster than the SE grows (seen here at SE 0.01: a hair narrower). The
  // simulation in make_refs_qpcr634p.py shows the interval still holds the true value at least 95 per cent of the time.
  const plainWidth = c.log2Ci[1] - c.log2Ci[0];
  let lastSe = c.se, width = 0;
  for (const k of [0.01, 0.03, 0.06, 0.12]) {
    const r = Q.normalise(base(OLD.wells, { efficiencySe: { target: k, ref1: k, ref2: k }, efficiencyDf: { target: 3, ref1: 3, ref2: 3 } })), u = r.comparison.withEfficiencyUncertainty;
    assert.ok(u.se > lastSe, 'larger SE at ' + k); assert.ok(u.se > u.seBiological);
    close(u.se ** 2, u.seBiological ** 2 + u.seEfficiency ** 2, 'variances add', 1e-12);
    lastSe = u.se; width = u.log2Ci[1] - u.log2Ci[0];
    finiteDeep(r);
  }
  assert.ok(width > plainWidth, 'a large efficiency error widens the interval');
  const small = Q.normalise(base(OLD.wells, { efficiencySe: { target: 0.01, ref1: 0.01, ref2: 0.01 } })).comparison.withEfficiencyUncertainty;
  assert.ok(small.df > c.df && small.log2Ci[1] - small.log2Ci[0] < plainWidth && small.log2Ci[1] - small.log2Ci[0] > 0.99 * plainWidth, 'the known small narrowing, under 1 per cent');
  // the same samples entered twice under new names: the biological SE falls, the efficiency part stays exactly the same
  const twice = OLD.wells.concat(OLD.wells.map(w => ({ ...w, sample: w.sample + 'b' })));
  const a = Q.normalise(withSe(OLD.wells)).comparison.withEfficiencyUncertainty, b = Q.normalise(withSe(twice)).comparison.withEfficiencyUncertainty;
  close(b.seEfficiency, a.seEfficiency, 'shared error', 1e-12); assert.ok(b.seBiological < a.seBiological);
});

test('experimental units: more technical wells are never more n, with the efficiency uncertainty and in the paired layout', () => {
  const triple = wells => wells.flatMap(w => [w, w, w]);
  const a = Q.normalise(withSe(OLD.wells)), b = Q.normalise(withSe(triple(OLD.wells)));
  assert.deepEqual(b.n.byGroup, a.n.byGroup); assert.equal(b.n.samples, a.n.samples); assert.equal(b.n.wells, 3 * a.n.wells);
  for (const k of ['se', 'df', 'p', 'seEfficiency']) close(b.comparison.withEfficiencyUncertainty[k], a.comparison.withEfficiencyUncertainty[k], k, 1e-9);
  const inp = { wells: PAIRED.wells, target: 'target', references: ['ref1', 'ref2'], control: 'before', paired: true };
  const p = Q.normalise(inp), p3 = Q.normalise({ ...inp, wells: triple(PAIRED.wells) });
  assert.equal(p3.n.pairs, p.n.pairs); assert.equal(p3.comparison.df, p.comparison.df); assert.equal(p3.n.wells, 3 * p.n.wells);
  close(p3.comparison.p, p.comparison.p, 'paired p', 1e-9); close(p3.comparison.se, p.comparison.se, 'paired se', 1e-9);
});

test('paired layout: paired t on the within-sample differences matches SciPy ttest_rel; n is the number of samples with both conditions', () => {
  const e = PAIRED.expected;
  const r = Q.normalise({ wells: PAIRED.wells, target: 'target', references: ['ref1', 'ref2'], control: 'before', paired: true, efficiencies: TWO.efficiencies, efficiencySe: TWO.efficiencySe, efficiencyDf: PAIRED.efficiencyDf });
  assert.equal(r.ok, true, r.reason);
  const c = r.comparison;
  assert.equal(r.design, 'paired'); assert.equal(c.method, 'paired_t_on_log2_normalised_quantity'); assert.deepEqual(c.of, ['after', 'before']);
  assert.equal(c.pairs, e.pairs); assert.equal(r.n.pairs, e.pairs); assert.equal(r.n.samples, e.pairs); assert.deepEqual(r.n.byGroup, { before: e.pairs, after: e.pairs });
  assert.equal(c.df, e.df); assert.equal(r.n.wells, e.wellsUsed); assert.equal(r.undetermined, 1);
  assert.equal(r.samples.length, 2 * e.pairs);
  c.differences.forEach((d, i) => close(d, e.differences[i], 'difference ' + i));
  for (const k of ['log2FoldChange', 'sdDifference', 'se', 't']) close(c[k], e[k], k);
  close(c.p, e.p, 'p', 1e-8);
  for (const k of [0, 1]) { close(c.log2Ci[k], e.log2Ci[k], 'log2Ci', 1e-8); close(c.foldCi[k], 2 ** e.log2Ci[k], 'foldCi', 1e-8); }
  close(c.foldChange, 2 ** e.log2FoldChange, 'fold');
  sameCarried(c.withEfficiencyUncertainty, e.withEfficiencyUncertainty, 'paired carried');
  // the animal measured once is left out and named, never used as an unpaired sample
  const w = r.warnings.find(x => x.code === 'sample_without_pair_left_out');
  assert.deepEqual([w.count, w.samples], [1, ['a7']]);
  assert.ok(!r.samples.some(s => s.sample === 'a7'));
  assert.match(r.conventions.paired, /within each sample/);
  // pairing matters here: the unpaired Welch p of the same numbers is far larger (reference value), and is not what is returned
  assert.ok(e.unpairedWelchP > 100 * c.p);
  finiteDeep(r);
});

test('paired layout rules: the order of the wells and of the conditions does not matter; swapping the control flips the sign', () => {
  const inp = { wells: PAIRED.wells, target: 'target', references: ['ref1', 'ref2'], control: 'before', paired: true };
  const a = Q.normalise(inp).comparison, b = Q.normalise({ ...inp, wells: PAIRED.wells.slice().reverse() }).comparison, s = Q.normalise({ ...inp, control: 'after' }).comparison;
  close(b.log2FoldChange, a.log2FoldChange, 'reversed', 1e-12); close(b.p, a.p, 'reversed p', 1e-9);
  close(s.log2FoldChange, -a.log2FoldChange, 'swapped', 1e-12); close(s.p, a.p, 'swapped p', 1e-9); close(s.foldChange, 1 / a.foldChange, 'swapped fold', 1e-12);
  assert.deepEqual(s.of, ['before', 'after']);
});

test('paired layout refusals and the unchanged refusal without paired: true', () => {
  const inp = { wells: PAIRED.wells, target: 'target', references: ['ref1', 'ref2'], control: 'before' };
  assert.equal(Q.normalise(inp).reason, 'sample_in_two_groups');
  assert.equal(Q.normalise({ ...inp, paired: false }).reason, 'sample_in_two_groups');
  assert.equal(Q.normalise({ ...inp, paired: 'yes' }).reason, 'bad_paired');
  assert.equal(Q.normalise({ ...inp, paired: true, control: undefined, wells: PAIRED.wells.concat(PAIRED.wells.map(w => ({ ...w, group: 'later' }))) }).reason, 'paired_with_more_than_two_conditions_not_built');
  assert.equal(Q.normalise({ ...inp, paired: true, control: undefined, wells: PAIRED.wells.filter(w => w.group === 'before') }).reason, 'paired_needs_two_conditions');
  // unpaired data given as paired: no sample is in both conditions
  assert.equal(Q.normalise({ wells: OLD.wells, target: 'target', references: ['ref1', 'ref2'], control: 'ctrl', paired: true }).reason, 'no_sample_in_both_conditions');
  // one pair only: no test, and a warning that wells are not n
  const one = Q.normalise({ ...inp, paired: true, wells: PAIRED.wells.filter(w => w.sample === 'a1' || w.sample === 'a7') });
  assert.equal(one.ok, true); assert.deepEqual(one.comparison, { ok: false, reason: 'fewer_than_2_pairs' });
  assert.ok(one.warnings.some(w => w.code === 'technical_wells_are_not_n'));
  // a paired sample with no well of a gene in one condition is refused
  const gap = Q.normalise({ ...inp, paired: true, wells: PAIRED.wells.filter(w => !(w.sample === 'a2' && w.group === 'after' && w.gene === 'ref2')) });
  assert.equal(gap.reason, 'sample_without_gene');
});

test('efficiency uncertainty refusals', () => {
  const r = (extra, drop) => { const i = withSe(OLD.wells, extra); if (drop) delete i[drop]; return Q.normalise(i).reason; };
  assert.equal(r({}, 'efficiencies'), 'efficiency_se_without_efficiency');
  assert.equal(r({ efficiencySe: { target: 0.01, ref1: 0.01 } }), 'efficiency_se_missing_for_gene');
  assert.equal(r({ efficiencySe: { target: -0.01, ref1: 0.01, ref2: 0.01 } }), 'bad_efficiency_se');
  assert.equal(r({ efficiencySe: { target: NaN, ref1: 0.01, ref2: 0.01 } }), 'bad_efficiency_se');
  assert.equal(r({ efficiencySe: [0.01, 0.01, 0.01] }), 'bad_efficiency_se');
  assert.equal(r({ efficiencySe: { target: 3, ref1: 0.01, ref2: 0.01 } }), 'efficiency_se_too_large');
  assert.equal(r({ efficiencyDf: { target: 0, ref1: 3, ref2: 3 } }), 'bad_efficiency_df');
  assert.equal(r({ efficiencyDf: { target: '3' } }), 'bad_efficiency_df');
  assert.equal(r({}, 'efficiencySe'), 'efficiency_df_without_efficiency_se');
});

test('the registered ids qpcr_efficiency and qpcr_normalise pass the new options through', async () => {
  const A = await loadIndex();
  const d = OLD.cases['efficiency.target'].data;
  close(A.qpcr_efficiency({ log10Quantity: d.log10q, cq: d.cq }).ESe, REF.efficiency.target.ESe, 'ESe');
  const r = A.qpcr_normalise(withSe(OLD.wells));
  sameCarried(r.comparison.withEfficiencyUncertainty, TWO.expected.groups.trt, 'registered');
  const p = A.qpcr_normalise({ wells: PAIRED.wells, target: 'target', references: ['ref1', 'ref2'], control: 'before', paired: true, efficiencies: TWO.efficiencies });
  close(p.comparison.p, PAIRED.expected.p, 'registered paired p', 1e-8);
});
