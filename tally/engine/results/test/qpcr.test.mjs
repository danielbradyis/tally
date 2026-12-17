// Catalogue 11.7 (batch D, 25 Nov 2026): qPCR amplification efficiency and reference-gene normalisation, ../qpcr.mjs.
// Reference answers: R 4.3.3 stats (lm, confint, t.test, oneway.test), tally/docs/jobs/partly-finish/d/refs-qpcr.json,
// made by make_refs_qpcr.R beside it. Tolerance 1e-9 relative: every number is a closed form in double arithmetic on
// well-conditioned data (Cq of 14 to 32, 5 to 17 points), so R's QR least squares and the centred sums used here agree
// to rounding; p values and t quantiles come from the engine's distribution module (1e-8).
// Run: node --test tally/engine/results/test/qpcr.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { load } from '../qpcr.mjs';

const Q = await load();
const REF = JSON.parse(await readFile(new URL('../../../docs/jobs/partly-finish/d/refs-qpcr.json', import.meta.url), 'utf8'));
const C = REF.cases;
const close = (a, b, m, tol = 1e-9) => { assert.equal(typeof a, 'number', m + ' is not a number: ' + a); assert.ok(Math.abs(a - b) <= tol * Math.max(Math.abs(b), 1e-300), `${m}: ${a} vs ${b}`); };
const WELLS = REF.wells, THIRD = REF.third;
const input = (wells, extra = {}) => ({ wells, target: 'target', references: ['ref1', 'ref2'], control: 'ctrl', ...extra });
const finiteDeep = (v, path = 'result') => {
  if (typeof v === 'number') assert.ok(Number.isFinite(v), path + ' is ' + v);
  else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) finiteDeep(x, path + '.' + k);
};

test('efficiency: slope, intercept, standard errors, interval, R squared, E and its interval match R lm', () => {
  for (const id of ['efficiency.target', 'efficiency.ref1', 'efficiency.ref2', 'efficiency.trip', 'efficiency.target.level90']) {
    const c = C[id], e = c.expected;
    const r = Q.efficiency({ log10Quantity: c.data.log10q, cq: c.data.cq }, c.level ? { level: c.level } : {});
    assert.equal(r.ok, true, id + ' ' + r.reason);
    assert.equal(r.analysis, 'qpcr_efficiency');
    assert.equal(r.n, e.n); assert.equal(r.df, e.df);
    for (const k of ['slope', 'intercept', 'slopeSe', 'interceptSe', 'r2', 'residualSd', 'E', 'percent']) close(r[k], e[k], id + ' ' + k);
    close(r.slopeCi[0], e.slopeCi[0], id + ' slopeCi lower', 1e-8); close(r.slopeCi[1], e.slopeCi[1], id + ' slopeCi upper', 1e-8);
    close(r.ECi[0], e.ECi[0], id + ' ECi lower', 1e-8); close(r.ECi[1], e.ECi[1], id + ' ECi upper', 1e-8);
    assert.ok(r.ECi[0] < r.E && r.E < r.ECi[1], id);
    finiteDeep(r);
  }
});

test('efficiency: quantity (copies) and log10Quantity give the same answer; stored G5.pfaffl.1 values', () => {
  const d = C['efficiency.trip'].data;
  assert.deepEqual(Q.efficiency({ quantity: d.quantity, cq: d.cq }), Q.efficiency({ log10Quantity: d.quantity.map(Math.log10), cq: d.cq }));
  const t = Q.efficiency({ log10Quantity: C['efficiency.target'].data.log10q, cq: C['efficiency.target'].data.cq });
  close(t.slope, -3.419, 'slope', 1e-9); close(t.E, 1.961025, 'E', 1e-6);
});

test('efficiency rules that always hold: the unit of quantity does not change slope or E; exact data return the E they were made with', () => {
  const d = C['efficiency.trip'].data, a = Q.efficiency({ quantity: d.quantity, cq: d.cq }), b = Q.efficiency({ quantity: d.quantity.map(v => v * 1000), cq: d.cq });
  close(b.slope, a.slope, 'slope', 1e-12); close(b.E, a.E, 'E', 1e-12); close(b.intercept, a.intercept - 3 * a.slope, 'intercept', 1e-12);
  for (const E of [1.8, 1.95, 2, 2.08]) {
    const lq = [5, 4, 3, 2, 1, 0], cq = lq.map(x => 35 - x / Math.log10(E));
    const r = Q.efficiency({ log10Quantity: lq, cq });
    assert.equal(r.ok, true); close(r.E, E, 'E round trip', 1e-10); close(r.percent, 100 * (E - 1), 'percent', 1e-8);
    finiteDeep(r);
  }
  const shuffled = [3, 0, 4, 1, 2].map(i => [C['efficiency.target'].data.log10q[i], C['efficiency.target'].data.cq[i]]);
  close(Q.efficiency({ log10Quantity: shuffled.map(p => p[0]), cq: shuffled.map(p => p[1]) }).slope, C['efficiency.target'].expected.slope, 'order', 1e-12);
});

test('efficiency warnings: few levels, narrow range, efficiency outside 90 to 110 per cent, low R squared', () => {
  const w = r => r.warnings.map(x => x.code);
  assert.deepEqual(w(Q.efficiency({ log10Quantity: C['efficiency.target'].data.log10q, cq: C['efficiency.target'].data.cq })), []);
  const few = Q.efficiency({ log10Quantity: [0, 0, -1, -1, -2, -2], cq: [18, 18.1, 21.3, 21.4, 24.7, 24.8] });
  assert.equal(few.ok, true); assert.ok(w(few).includes('fewer_than_5_dilution_levels')); assert.ok(w(few).includes('range_under_3_log10'));
  assert.equal(few.levels, 3);
  const low = Q.efficiency({ log10Quantity: [0, -1, -2, -3, -4], cq: [18, 22, 26, 30, 34] });   // slope -4, E 1.778
  assert.ok(w(low).includes('efficiency_outside_90_110'));
  const noisy = Q.efficiency({ log10Quantity: [0, -1, -2, -3, -4], cq: [18, 23, 24, 29, 31] });
  assert.ok(w(noisy).includes('r2_below_0_98'));
});

test('efficiency bad input: a refusal { ok: false, analysis, reason }, never a throw, never NaN', () => {
  const bad = [
    [undefined, 'input_missing'], [{}, 'cq_missing'], [{ cq: [1, 2, 3] }, 'quantity_missing'],
    [{ log10Quantity: [0, -1, -2], cq: [18, 21] }, 'lengths_differ'],
    [{ log10Quantity: [0, -1], cq: [18, 21] }, 'fewer_than_3_points'],
    [{ log10Quantity: [0, -1, 'x', -3], cq: [18, 21, 24, 27] }, 'values_not_numbers'],
    [{ log10Quantity: [0, -1, -2, -3], cq: [18, null, 24, 27] }, 'values_not_numbers'],
    [{ log10Quantity: [0, -1, -2, NaN], cq: [18, 21, 24, 27] }, 'values_not_numbers'],
    [{ quantity: [100, 10, 0, 1], cq: [18, 21, 24, 27] }, 'quantity_not_positive'],
    [{ log10Quantity: [1, 1, 1, 1], cq: [18, 21, 24, 27] }, 'quantity_constant'],
    [{ log10Quantity: [0, -1, -2, -3], cq: [20, 20, 20, 20] }, 'slope_not_negative'],
    [{ log10Quantity: [0, -1, -2, -3], cq: [27, 24, 21, 18] }, 'slope_not_negative'],
    [{ log10Quantity: [0, -1, -2, -3], cq: [18, 21, 24, 27], quantity: [1, 0.1, 0.01, 0.001] }, 'quantity_given_twice'],
  ];
  for (const [inp, reason] of bad) { const r = Q.efficiency(inp); assert.deepEqual([r.ok, r.analysis, r.reason], [false, 'qpcr_efficiency', reason], JSON.stringify(inp)); }
  assert.equal(Q.efficiency({ log10Quantity: [0, -1, -2, -3], cq: [18, 21, 24, 27] }, { level: 1.2 }).reason, 'bad_level');
  // two distinct quantities, three wells: a line can be fitted but the levels warning must show
  const two = Q.efficiency({ log10Quantity: [0, 0, -3], cq: [18, 18.2, 28.1] }); assert.equal(two.ok, true); finiteDeep(two);
  // a perfect line: standard error 0, interval of zero width, nothing NaN
  const perfect = Q.efficiency({ log10Quantity: [0, -1, -2, -3, -4], cq: [18, 21.25, 24.5, 27.75, 31] }); assert.equal(perfect.ok, true); finiteDeep(perfect);
  // slope interval reaching 0: E has no finite upper limit; the limit is null with a reason, never Infinity
  const wide = Q.efficiency({ log10Quantity: [0, -1, -2], cq: [18, 25, 22] }); assert.equal(wide.ok, true); finiteDeep(wide);
  assert.equal(wide.ECi, null); assert.equal(wide.ECiReason, 'slope_interval_reaches_zero');
});

function checkNormalise(id, r) {
  const e = C[id].expected;
  assert.equal(r.ok, true, id + ' ' + r.reason);
  assert.equal(r.analysis, 'qpcr_normalise'); assert.equal(r.unit, 'biological_sample');
  assert.deepEqual(r.samples.map(s => s.sample), e.samples); assert.deepEqual(r.samples.map(s => s.group), e.groups);
  r.samples.forEach((s, i) => {
    close(s.meanCq.target, e.meanCqTarget[i], id + ' meanCq ' + i); close(s.normalisationFactor, e.normalisationFactor[i], id + ' NF ' + i);
    close(s.nrq, e.nrq[i], id + ' nrq ' + i); close(s.log2nrq, e.log2nrq[i], id + ' log2nrq ' + i); close(s.relative, e.relative[i], id + ' relative ' + i);
  });
  for (const g of r.groups) { assert.equal(g.n, e.groupN[g.name], id + ' n ' + g.name); close(g.meanLog2, e.groupMeanLog2[g.name], id + ' mean ' + g.name); close(g.sdLog2, e.groupSdLog2[g.name], id + ' sd ' + g.name); }
  finiteDeep({ samples: r.samples, groups: r.groups });
  return e;
}
function checkWelch(id, r, e) {
  const w = e.welch, c = r.comparison;
  assert.equal(c.ok, true, id + ' ' + c.reason); assert.equal(c.method, 'welch_t_on_log2_normalised_quantity');
  close(c.log2FoldChange, w.log2FoldChange, id + ' log2FC'); close(c.foldChange, w.foldChange, id + ' fold');
  for (const i of [0, 1]) { close(c.log2Ci[i], w.log2Ci[i], id + ' log2Ci', 1e-8); close(c.foldCi[i], w.foldCi[i], id + ' foldCi', 1e-8); }
  close(c.t, w.t, id + ' t'); close(c.df, w.df, id + ' df'); close(c.p, w.p, id + ' p', 1e-8); close(c.se, w.se, id + ' se');
  assert.deepEqual(c.of, ['trt', 'ctrl']);
}

test('normalise, efficiency 2 for every gene: quantities, normalisation factor, log2 values and Welch t match R; fold is the stored G5.ddcq.1', () => {
  const r = Q.normalise(input(WELLS, { efficiencies: C['normalise.E2'].efficiencies }));
  checkWelch('normalise.E2', r, checkNormalise('normalise.E2', r));
  close(r.comparison.foldChange, 3.44088, 'stored fold', 1e-6); close(Math.abs(r.comparison.t), 17.36727, 'stored t', 1e-6); close(r.comparison.df, 3.80557, 'stored df', 1e-6);
  assert.deepEqual(r.n, { samples: 6, wells: 54, byGroup: { ctrl: 3, trt: 3 } });
});

test('normalise with measured efficiencies, with one reference gene, and with lost wells: match R', () => {
  for (const [id, wells, extra] of [['normalise.measuredE', WELLS, {}], ['normalise.oneReference', WELLS, { references: ['ref1'] }],
    ['normalise.unbalanced', WELLS.filter((_, i) => !REF.unbalancedDropped.includes(i + 1)), {}]]) {
    const r = Q.normalise(input(wells, { efficiencies: C[id].efficiencies, ...extra }));
    checkWelch(id, r, checkNormalise(id, r));
    assert.equal(r.warnings.some(w => w.code === 'one_reference_gene'), id === 'normalise.oneReference', id);
  }
});

test('normalise, three groups: Welch one-way test on log2 values matches R oneway.test; n is samples (3, 3, 4), not wells', () => {
  const r = Q.normalise(input(WELLS.concat(THIRD), { efficiencies: C['normalise.threeGroups'].efficiencies }));
  const e = checkNormalise('normalise.threeGroups', r), a = e.welchAnova, c = r.comparison;
  assert.equal(c.ok, true, c.reason); assert.equal(c.method, 'welch_anova_on_log2_normalised_quantity');
  close(c.F, a.F, 'F'); close(c.df1, a.df1, 'df1'); close(c.df2, a.df2, 'df2'); close(c.p, a.p, 'p', 1e-8);
  assert.deepEqual(r.n.byGroup, { ctrl: 3, trt: 3, high: 4 }); assert.equal(r.n.wells, 90);
  assert.equal(c.pairs.length, 2); assert.equal(c.family.size, 2);
  e.pairs.forEach((q, i) => {
    const m = c.pairs[i]; assert.deepEqual(m.of, [q.group, 'ctrl']);
    close(m.log2FoldChange, q.log2FoldChange, q.group + ' log2FC'); close(m.foldChange, 2 ** q.log2FoldChange, q.group + ' fold');
    close(m.log2Ci[0], q.log2Ci[0], q.group + ' ci', 1e-8); close(m.log2Ci[1], q.log2Ci[1], q.group + ' ci', 1e-8);
    close(m.t, q.t, q.group + ' t'); close(m.df, q.df, q.group + ' df'); close(m.p, q.p, q.group + ' p', 1e-8); close(m.pHolm, q.pHolm, q.group + ' pHolm', 1e-8);
  });
});

test('rules that always hold: order of wells; the same shift of every Cq when all efficiencies are equal; no efficiencies means 2 with a warning', () => {
  const E2 = C['normalise.E2'].efficiencies, base = Q.normalise(input(WELLS, { efficiencies: E2 }));
  const rev = Q.normalise(input(WELLS.slice().reverse(), { efficiencies: E2 }));
  const by = r => Object.fromEntries(r.samples.map(s => [s.sample, s.log2nrq]));
  for (const k of Object.keys(by(base))) close(by(rev)[k], by(base)[k], 'reversed ' + k, 1e-12);
  close(rev.comparison.p, base.comparison.p, 'reversed p', 1e-10); assert.deepEqual(rev.comparison.of, ['trt', 'ctrl']);
  const shifted = Q.normalise(input(WELLS.map(w => ({ ...w, cq: w.cq + 2.5 })), { efficiencies: E2 }));
  for (const k of Object.keys(by(base))) close(by(shifted)[k], by(base)[k], 'shifted ' + k, 1e-10);
  const none = Q.normalise(input(WELLS));
  assert.equal(none.ok, true); assert.ok(none.warnings.some(w => w.code === 'efficiency_assumed_2'));
  close(none.comparison.foldChange, base.comparison.foldChange, 'assumed 2', 1e-12);
  assert.equal(base.warnings.some(w => w.code === 'efficiency_assumed_2'), false);
  // swapping the control turns the fold change upside down
  const sw = Q.normalise(input(WELLS, { efficiencies: E2, control: 'trt' }));
  close(sw.comparison.foldChange, 1 / base.comparison.foldChange, 'swap', 1e-10); assert.deepEqual(sw.comparison.of, ['ctrl', 'trt']);
  // the geometric mean of the control group's relative quantities is 1
  close(base.groups.find(g => g.name === 'ctrl').geometricMeanRelative, 1, 'control = 1', 1e-12);
});

test('experimental units: technical wells are never n', () => {
  // nested data: 2 biological samples per group, 9 wells per gene each (27 wells a sample): n is 2 and 2, df at most 2
  const wells = [];
  const base = { ctrl: [24.1, 23.8], trt: [22.3, 22.8] };
  for (const g of ['ctrl', 'trt']) for (let s = 0; s < 2; s++) for (const gene of ['target', 'ref1', 'ref2']) for (let k = 0; k < 9; k++)
    wells.push({ sample: g + s, group: g, gene, cq: (gene === 'target' ? base[g][s] : gene === 'ref1' ? 18 + 0.1 * s : 20.5 - 0.1 * s) + 0.02 * ((k * 7) % 5 - 2) });
  const r = Q.normalise(input(wells));
  assert.equal(r.ok, true, r.reason); assert.deepEqual(r.n, { samples: 4, wells: 108, byGroup: { ctrl: 2, trt: 2 } });
  assert.equal(r.comparison.ok, true); assert.ok(r.comparison.df <= 2 + 1e-9, 'df ' + r.comparison.df);
  assert.equal(r.samples[0].wells.target, 9);
  // one biological sample per group, however many wells: quantities are given, the comparison is refused
  const one = Q.normalise(input(wells.filter(w => w.sample.endsWith('0'))));
  assert.equal(one.ok, true); assert.equal(one.samples.length, 2);
  assert.deepEqual([one.comparison.ok, one.comparison.reason], [false, 'fewer_than_2_biological_samples_in_a_group']);
  assert.ok(one.warnings.some(w => w.code === 'technical_wells_are_not_n'));
  // the same sample name in two groups: the unit is unclear, refused
  const mixed = Q.normalise(input(wells.map(w => (w.sample === 'trt0' ? { ...w, sample: 'ctrl0' } : w))));
  assert.deepEqual([mixed.ok, mixed.reason], [false, 'sample_in_two_groups']);
  // a single group: quantities only
  const single = Q.normalise(input(wells.filter(w => w.group === 'ctrl')));
  assert.equal(single.ok, true); assert.deepEqual([single.comparison.ok, single.comparison.reason], [false, 'one_group']);
});

test('undetermined wells (no Cq) are left out and counted; a sample left with no well of a gene is a refusal', () => {
  const some = WELLS.map((w, i) => (i === 0 ? { ...w, cq: null } : i === 30 ? { ...w, cq: 'Undetermined' } : i === 31 ? { ...w, cq: '' } : w));
  const r = Q.normalise(input(some));
  assert.equal(r.ok, true, r.reason); assert.equal(r.n.wells, 51); assert.equal(r.undetermined, 3);
  assert.ok(r.warnings.some(w => w.code === 'undetermined_wells_left_out'));
  const gone = Q.normalise(input(WELLS.map(w => (w.sample === 'ctrl1' && w.gene === 'ref2' ? { ...w, cq: null } : w))));
  assert.deepEqual([gone.ok, gone.analysis, gone.reason], [false, 'qpcr_normalise', 'sample_without_gene']);
  assert.deepEqual(gone.detail, { sample: 'ctrl1', gene: 'ref2' });
});

test('normalise bad input: a refusal { ok: false, analysis, reason }, never a throw, never NaN', () => {
  const E = { target: 2, ref1: 2, ref2: 2 };
  const bad = [
    [undefined, 'input_missing'], [{}, 'wells_missing'], [{ wells: [] }, 'wells_missing'], [{ wells: 'x' }, 'wells_missing'],
    [{ wells: WELLS, references: ['ref1'] }, 'target_missing'], [{ wells: WELLS, target: 'target' }, 'references_missing'],
    [{ wells: WELLS, target: 'target', references: [] }, 'references_missing'],
    [input(WELLS, { references: ['ref1', 'target'] }), 'target_is_a_reference'],
    [input(WELLS, { references: ['ref1', 'ref1'] }), 'reference_listed_twice'],
    [input(WELLS, { target: 'nothere' }), 'gene_not_in_wells'], [input(WELLS, { references: ['ref1', 'nothere'] }), 'gene_not_in_wells'],
    [input(WELLS, { control: 'nothere' }), 'control_not_a_group'],
    [input(WELLS.concat(THIRD), { control: undefined }), 'control_missing'],
    [input(WELLS.map((w, i) => (i === 3 ? { ...w, cq: 'abc' } : w))), 'cq_not_a_number'],
    [input(WELLS.map((w, i) => (i === 3 ? { ...w, cq: -1 } : w))), 'cq_not_positive'],
    [input(WELLS.map((w, i) => (i === 3 ? { ...w, cq: Infinity } : w))), 'cq_not_a_number'],
    [input(WELLS.map((w, i) => (i === 3 ? { ...w, sample: '' } : w))), 'well_without_sample'],
    [input(WELLS.map((w, i) => (i === 3 ? { ...w, group: null } : w))), 'well_without_group'],
    [input(WELLS.map((w, i) => (i === 3 ? { ...w, gene: undefined } : w))), 'well_without_gene'],
    [input(WELLS.concat([null])), 'bad_well'],
    [input(WELLS, { efficiencies: { ...E, ref1: 1 } }), 'bad_efficiency'], [input(WELLS, { efficiencies: { ...E, ref1: 'two' } }), 'bad_efficiency'],
    [input(WELLS, { efficiencies: { target: 2, ref1: 2 } }), 'efficiency_missing_for_gene'],
    [input(WELLS, { efficiencies: { ...E, ref2: NaN } }), 'bad_efficiency'],
  ];
  for (const [inp, reason] of bad) { const r = Q.normalise(inp); assert.deepEqual([r.ok, r.analysis, r.reason], [false, 'qpcr_normalise', reason], reason); }
  // constant data: every sample identical. Quantities are given; the comparison is refused, nothing is NaN
  const flat = Q.normalise(input(WELLS.map(w => ({ ...w, cq: w.gene === 'target' ? 24 : 18 }))));
  assert.equal(flat.ok, true); assert.deepEqual([flat.comparison.ok, flat.comparison.reason], [false, 'no_spread']); finiteDeep(flat);
  // an efficiency outside 90 to 110 per cent is used but warned
  const odd = Q.normalise(input(WELLS, { efficiencies: { ...E, target: 1.7 } }));
  assert.equal(odd.ok, true); assert.ok(odd.warnings.some(w => w.code === 'efficiency_outside_90_110' && w.gene === 'target'));
  // two groups and no control named: the first group met is the control
  const first = Q.normalise({ wells: WELLS, target: 'target', references: ['ref1', 'ref2'] });
  assert.equal(first.ok, true); assert.equal(first.control, 'ctrl'); assert.ok(first.warnings.some(w => w.code === 'control_taken_as_first_group'));
});
