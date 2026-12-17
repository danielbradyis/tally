// Catalogue 11.7, permanent tests from review round 1 (tally/docs/jobs/partly-finish/d/REVIEW-11.7.md, 25 Nov 2026).
// Each test names the finding it pins. Run: node --test tally/engine/results/test/qpcr-review.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { load } from '../qpcr.mjs';

const Q = await load();
const REF = JSON.parse(await readFile(new URL('../../../docs/jobs/partly-finish/d/refs-qpcr.json', import.meta.url), 'utf8'));
const WELLS = REF.wells, E2 = { target: 2, ref1: 2, ref2: 2 };
const close = (a, b, m, tol = 1e-9) => { assert.equal(typeof a, 'number', m + ': ' + a); assert.ok(Math.abs(a - b) <= tol * Math.abs(b), `${m}: ${a} vs ${b}`); };
const input = (wells, extra = {}) => ({ wells, target: 'target', references: ['ref1', 'ref2'], control: 'ctrl', efficiencies: E2, ...extra });
const base = Q.normalise(input(WELLS));
const codes = r => r.warnings.map(w => w.code);

test('finding 1: stray spaces or a different Unicode form in a name never make a new sample, group or gene (n stays 3 and 3)', () => {
  const spaced = WELLS.map((w, i) => ({ ...w, sample: w.sample + ' '.repeat(i % 3), group: (i % 2 ? ' ' : '') + w.group, gene: w.gene + (i % 4 ? '' : '\t') }));
  const r = Q.normalise(input(spaced, { target: ' target ', references: ['ref1 ', ' ref2'], control: ' ctrl', efficiencies: { ' target': 2, 'ref1 ': 2, ref2: 2 } }));
  assert.equal(r.ok, true, r.reason); assert.deepEqual(r.n, base.n); assert.deepEqual(r.n.byGroup, { ctrl: 3, trt: 3 });
  close(r.comparison.df, base.comparison.df, 'df', 1e-12); close(r.comparison.p, base.comparison.p, 'p', 1e-12);
  const nfd = WELLS.map(w => ({ ...w, sample: (w.sample + 'é').normalize(w.cq * 100 % 2 < 1 ? 'NFC' : 'NFD') }));
  assert.deepEqual(Q.normalise(input(nfd)).n.byGroup, { ctrl: 3, trt: 3 });
  // two keys of efficiencies that are the same name after trimming: refused, never one chosen silently
  assert.equal(Q.normalise(input(WELLS, { efficiencies: { ...E2, 'ref1 ': 1.9 } })).reason, 'efficiency_given_twice');
});

test('finding 1, round 2: runs of spaces inside a name and invisible characters never make a new sample; capitals still do', () => {
  const inner = WELLS.map((w, i) => ({ ...w, sample: 'mouse' + ' '.repeat(1 + i % 3) + w.sample }));
  const a = Q.normalise(input(inner)); assert.equal(a.ok, true, a.reason); assert.deepEqual(a.n.byGroup, { ctrl: 3, trt: 3 }); close(a.comparison.p, base.comparison.p, 'p', 1e-12);
  assert.equal(a.samples[0].sample, 'mouse ctrl1');
  const hidden = ['\u200B', '\u200C', '\u200D', '\u2060', '\uFEFF', '\u00AD', '\u00A0'];
  const zw = WELLS.map((w, i) => ({ ...w, sample: w.sample + (i % 3 === 0 ? hidden[i % hidden.length] : ''), group: (i % 5 === 0 ? '\uFEFF' : '') + w.group, gene: w.gene + (i % 7 === 0 ? '\u200B' : '') }));
  const b = Q.normalise(input(zw)); assert.equal(b.ok, true, b.reason); assert.deepEqual(b.n, base.n); close(b.comparison.df, base.comparison.df, 'df', 1e-12);
  // a name that is only invisible characters is no name
  assert.equal(Q.normalise(input(WELLS.map((w, i) => (i === 3 ? { ...w, sample: '\u200B \uFEFF' } : w)))).reason, 'well_without_sample');
  // capitals are a difference the user can see: not folded
  const caps = Q.normalise(input(WELLS.map((w, i) => (i % 2 ? { ...w, sample: w.sample.toUpperCase() } : w))));
  assert.equal(caps.ok === false || caps.n.samples > 6, true);
});

test('finding 2: an efficiency that cannot be an amplification factor (a per cent, a fraction) is refused', () => {
  for (const e of [95, 100, 10, 3.01, 1.49, 1.0000001, 0.95, 1, 0, -2, 1e308]) {
    const r = Q.normalise(input(WELLS, { efficiencies: { ...E2, target: e } }));
    assert.deepEqual([r.ok, r.reason], [false, e > 1 && Number.isFinite(e) ? 'efficiency_not_an_amplification_factor' : 'bad_efficiency'], 'E ' + e);
  }
  for (const e of [1.5, 1.8, 2.2, 3]) assert.equal(Q.normalise(input(WELLS, { efficiencies: { ...E2, target: e } })).ok, true, 'E ' + e);
});

test('finding 3: a very long dilution series does not throw', () => {
  const n = 200000, lq = Array.from({ length: n }, (_, i) => -(i % 6)), cq = lq.map((x, i) => 18 - 3.33 * x + 0.05 * Math.sin(i));
  const r = Q.efficiency({ log10Quantity: lq, cq });
  assert.equal(r.ok, true); assert.equal(r.dynamicRangeLog10, 5); assert.equal(r.levels, 6);
});

test('finding 4: technical wells that disagree, and late Cq values, are warned (information only, numbers unchanged)', () => {
  assert.deepEqual(codes(base), []);
  const off = WELLS.map((w, i) => (i === 0 ? { ...w, cq: 31 } : w)), r = Q.normalise(input(off));
  const w = r.warnings.find(x => x.code === 'technical_wells_disagree');
  assert.ok(w); assert.deepEqual(w.where.map(x => [x.sample, x.gene]), [['ctrl1', 'target']]); assert.ok(w.where[0].sd > 3.9); assert.equal(w.threshold, 0.5);
  assert.equal(r.ok, true);
  const late = Q.normalise(input(WELLS.map(x => ({ ...x, cq: x.cq + 12 }))));
  const l = late.warnings.find(x => x.code === 'cq_above_35'); assert.ok(l); assert.equal(l.count, 9);   // the 9 control target wells (about 24 + 12); treated target wells reach about 34.3
  close(late.comparison.foldChange, base.comparison.foldChange, 'fold unchanged', 1e-9);
});

test('finding 5: fewer than 3 biological samples in a group is warned', () => {
  const two = Q.normalise(input(WELLS.filter(w => !w.sample.endsWith('3'))));
  assert.equal(two.comparison.ok, true); assert.ok(codes(two).includes('fewer_than_3_biological_samples_in_a_group')); assert.equal(codes(base).includes('fewer_than_3_biological_samples_in_a_group'), false);
});

test('finding 6: three groups: which intervals are adjusted is stated, and the simultaneous (Bonferroni) intervals match R', () => {
  const r = Q.normalise(input(WELLS.concat(REF.third), { efficiencies: REF.cases['normalise.threeGroups'].efficiencies })), c = r.comparison;
  assert.equal(c.family.intervals, 'log2Ci and foldCi unadjusted; log2CiSimultaneous and foldCiSimultaneous Bonferroni over the family'); assert.equal(c.family.pAdjustment, 'holm');
  REF.cases['normalise.threeGroups'].expected.pairs.forEach((q, i) => {
    for (const k of [0, 1]) { close(c.pairs[i].log2CiSimultaneous[k], q.log2CiSimultaneous[k], q.group + ' simultaneous', 1e-8); close(c.pairs[i].foldCiSimultaneous[k], 2 ** q.log2CiSimultaneous[k], q.group, 1e-8); }
  });
  assert.ok(typeof r.conventions.notIncluded === 'string' && /efficiency/.test(r.conventions.notIncluded) && /stability/.test(r.conventions.notIncluded));
});

test('finding 7: odd names, numeric text, more ways to write "no Cq", unused genes, and the reason for a paired layout', () => {
  const proto = Q.normalise(input(WELLS.map(w => ({ ...w, gene: w.gene === 'target' ? '__proto__' : w.gene, sample: w.sample === 'ctrl1' ? 'constructor' : w.sample })), { target: '__proto__', efficiencies: undefined }));
  assert.equal(proto.ok, true, proto.reason); close(proto.comparison.foldChange, base.comparison.foldChange, '__proto__ gene', 1e-12);
  assert.equal(Object.keys(proto.samples[0].meanCq).includes('__proto__'), true);
  const text = Q.normalise(input(WELLS.map(w => ({ ...w, cq: String(w.cq) }))));
  assert.equal(text.ok, true, text.reason); assert.deepEqual(text.samples, base.samples);
  const marks = ['No Ct', 'no cq', 'UNDETERMINED', ' n/a ', '-', 'NaN'];
  const und = Q.normalise(input(WELLS.map((w, i) => (i % 9 === 0 ? { ...w, cq: marks[(i / 9) % marks.length] } : w))));
  assert.equal(und.ok, true, und.reason); assert.equal(und.undetermined, 6);
  for (const t of ['abc', '24,1', '0x18', '1e', '24.1.2', true, [24], {}]) assert.equal(Q.normalise(input(WELLS.map((w, i) => (i === 3 ? { ...w, cq: t } : w)))).reason, 'cq_not_a_number', String(t));
  // a bad Cq in a gene that is not used does not stop the analysis; it is counted
  const other = Q.normalise(input(WELLS.concat([{ sample: 'ctrl1', group: 'ctrl', gene: 'spare', cq: 'abc' }, { sample: 'x9', group: 'elsewhere', gene: 'spare', cq: 20 }])));
  assert.equal(other.ok, true, other.reason); assert.equal(other.otherGeneWells, 2); assert.deepEqual(other.n, base.n);
  // the same sample in both groups (a paired layout) is still refused, and the refusal says where
  const paired = Q.normalise(input(WELLS.map(w => ({ ...w, sample: w.sample.replace(/ctrl|trt/, 's') }))));
  assert.deepEqual([paired.ok, paired.reason, paired.detail.sample], [false, 'sample_in_two_groups', 's1']);
});

test('not covered before (reviewer): three reference genes and efficiencies far from 2 match R', () => {
  const c = REF.cases['normalise.threeReferences'], e = c.expected;
  const r = Q.normalise({ wells: WELLS.concat(REF.ref3), target: 'target', references: ['ref1', 'ref2', 'ref3'], control: 'ctrl', efficiencies: c.efficiencies });
  assert.equal(r.ok, true, r.reason);
  r.samples.forEach((s, i) => { close(s.normalisationFactor, e.normalisationFactor[i], 'NF ' + i); close(s.log2nrq, e.log2nrq[i], 'log2nrq ' + i); close(s.relative, e.relative[i], 'relative ' + i); });
  close(r.comparison.foldChange, e.welch.foldChange, 'fold'); close(r.comparison.t, e.welch.t, 't'); close(r.comparison.df, e.welch.df, 'df'); close(r.comparison.p, e.welch.p, 'p', 1e-8);
  assert.ok(codes(r).includes('efficiency_outside_90_110'));
});
