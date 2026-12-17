// Register, blocks of ten (26 Nov 2026) at the front door (index.mjs): ten statistics built and reviewed in two engine folders.
//   two_variances (1.18, F test and Bonett), one_variance (1.19), yuen (2.13), z_one_sample (2.14), compare_correlations (8.34)
//                                  ../../basictests: { x, y } (each a list or { values, holders }); a list or { values, holders };
//                                  compare_correlations takes the file's own input forms
//   benjamini_hochberg (5.5), hochberg, hommel (5.6), fixed_sequence (5.7), benjamini_yekutieli, benjamini_krieger_yekutieli,
//   storey_q (5.8)                 ../../multiplicity/adjust.mjs: a list of P values or { p }; options family, alpha. The FDR
//                                  methods (5.5, 5.8) run only with options.family 'screening'.
//   partial_correlation (8.4)      ../../multiplicity/partial.mjs: { x, y, z, subject }; option level
// Here: registration (fails before it), that the front door gives the direct call's result with `analysis` set to the id, the
// stored reference answers (SciPy and statsmodels for basictests; statsmodels and numpy for multiplicity), refusals, and
// that repeated experimental units stay refused. Run: node --test engine/results/test/register-blocks10-ids.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { load, META } from '../index.mjs';

export const BASIC_IDS = ['two_variances', 'one_variance', 'yuen', 'z_one_sample', 'compare_correlations'];
export const MULT_IDS = ['benjamini_hochberg', 'hochberg', 'hommel', 'fixed_sequence', 'benjamini_yekutieli', 'benjamini_krieger_yekutieli', 'storey_q', 'partial_correlation'];

test('the thirteen ids of the ten statistics are registered and load', async () => {
  for (const id of [...BASIC_IDS, ...MULT_IDS]) assert.ok(id in META, id + ' not in META');
  const A = await load();
  assert.deepEqual(A.unavailable, []);
  for (const id of [...BASIC_IDS, ...MULT_IDS]) assert.equal(typeof A[id], 'function', id);
});

// ---- S1: the five basictests ids ----
import { readFileSync } from 'node:fs';
import { load as loadBasic } from '../../basictests/index.mjs';
import { misses } from '../../basictests/test/check.mjs';
const A = await load(), T = await loadBasic();
const refOf = f => JSON.parse(readFileSync(new URL('../../basictests/test/' + f, import.meta.url), 'utf8')).cases;
const BASIC_REF = [...refOf('reference_variances.json'), ...refOf('reference_means.json'), ...refOf('reference_correlations.json')];
const FN_ID = { twoVariances: 'two_variances', oneVariance: 'one_variance', yuen: 'yuen', zTest: 'z_one_sample', compareCorrelations: 'compare_correlations' };
// the front door's input for a reference case: two samples as { x, y }, one sample or a correlation input as given
const frontInput = c => (c.args.length === 2 ? { x: c.args[0], y: c.args[1] } : c.args[0]);
const vx = [9.251819, 9.488732, 11.876837, 12.784223, 7.167126, 10.144971, 13.758425, 11.765997, 6.581489, 12.224726];
const vy = [11.193523, 10.256428, 8.981891, 14.203449, 11.975804, 9.365759, 10.574548, 7.19905, 9.292555, 12.01671, 12.146833];

test('basictests: every stored reference case matches through the front door (SciPy, statsmodels; tolerance as the folder, 1e-9)', () => {
  let compared = 0; const bad = [];
  for (const c of BASIC_REF) {
    const id = FN_ID[c.fn]; assert.ok(id, c.fn);
    const r = A[id](frontInput(c), c.options);
    assert.equal(r.ok, true, c.id + ': ' + r.reason); assert.equal(r.analysis, id);
    const m = misses(r, c.expect, 1e-9); bad.push(...m.bad.map(b => c.id + ' ' + b)); compared += Object.keys(c.expect).length;
  }
  console.log(`# basictests reference: ${BASIC_REF.length} cases, ${compared} comparisons`);
  assert.deepEqual(bad, []); assert.ok(compared >= 600, 'only ' + compared);
});

test('basictests: the front door gives the direct call with analysis set to the id; Bonett unlabelled', () => {
  const cases = [['two_variances', { x: vx, y: vy }, { alternative: 'greater', level: 0.9, ratio: 1.5 }, T.twoVariances(vx, vy, { alternative: 'greater', level: 0.9, ratio: 1.5 })],
    ['one_variance', { values: vx }, { sd: 2 }, T.oneVariance(vx, { sd: 2 })], ['yuen', { x: vx, y: vy }, { trim: 0.1, delta: 0.5 }, T.yuen(vx, vy, { trim: 0.1, delta: 0.5 })],
    ['z_one_sample', vx, { sigma: 2, mu: 10 }, T.zTest(vx, { sigma: 2, mu: 10 })],
    ['compare_correlations', { r1: 0.6, n1: 40, r2: 0.3, n2: 50 }, { alternative: 'less' }, T.compareCorrelations({ r1: 0.6, n1: 40, r2: 0.3, n2: 50 }, { alternative: 'less' })]];
  for (const [id, input, opt, direct] of cases) {
    const r = A[id](input, opt); assert.equal(direct.ok, true, id);
    // batch 16 (9 Dec 2026): the Bonett interval is checked against independent references, so it carries no label
    assert.deepEqual(r, { ...direct, analysis: id });
    if (id === 'two_variances') { assert.equal('label' in r.bonett, false); assert.ok(!r.warnings.some(w => w.includes('not_yet_validated'))); }
  }
  // fewer than 5 values: no Bonett interval (the F test alone)
  const small = A.two_variances({ x: [1, 2, 4], y: [2, 5, 3, 9] });
  assert.equal(small.ok, true); assert.equal(small.bonett, null);
});

test('basictests: rules that always hold (two-sided P = 2 min of the one-sided, at most 1; the interval holds the estimate)', () => {
  for (const [id, input, est, opt] of [['two_variances', { x: vx, y: vy }, r => r.ratio, {}], ['yuen', { x: vx, y: vy }, r => r.difference, {}],
    ['z_one_sample', vx, r => r.mean, { sigma: 2, mu: 10 }], ['one_variance', vx, r => r.variance, { variance: 3 }], ['compare_correlations', { r1: 0.6, n1: 40, r2: 0.3, n2: 50 }, r => r.difference, {}]]) {
    const two = A[id](input, opt), lo = A[id](input, { ...opt, alternative: 'less' }), hi = A[id](input, { ...opt, alternative: 'greater' });
    const p = x => (id === 'two_variances' ? x.f.p : x.p), ci = x => (id === 'two_variances' ? x.f.ci : x.ci);
    assert.ok(Math.abs(p(two) - Math.min(1, 2 * Math.min(p(lo), p(hi)))) < 1e-12, id);
    assert.ok(ci(two)[0] <= est(two) && est(two) <= ci(two)[1], id);
  }
});

test('basictests: experimental units stay refused through the front door; misspelt options and fields are refused', () => {
  const R = (id, input, opt, reason) => { const r = A[id](input, opt); assert.equal(r.ok, false, id); assert.equal(r.reason, reason, id + ' ' + JSON.stringify(r)); assert.equal(r.analysis, id); };
  const s = (v, h) => ({ values: v, holders: h });
  R('two_variances', { x: s([1, 2, 3, 4, 5], ['a', 'b', 'c', 'a', 'e']), y: [2, 3, 5, 4, 1] }, {}, 'repeated_units');
  R('two_variances', { x: s([1, 2, 3, 4, 5], ['a', 'b', 'c', 'd', 'e']), y: s([2, 3, 5, 4, 1], ['f', 'g', 'h', 'i', 'a']) }, {}, 'same_unit_in_both_groups');
  R('yuen', { x: s([1, 2, 3, 4, 5], [1, 2, 3, 4, 1]), y: [2, 3, 5, 4, 1] }, {}, 'repeated_units');
  R('yuen', { x: s([1, 2, 3, 4, 5], [1, 2, 3, 4, 5]), y: s([2, 3, 5, 4, 1], [6, 7, 8, 9, 5]) }, {}, 'same_unit_in_both_groups');
  R('one_variance', s([1, 2, 3, 4], ['m1', 'm1', 'm2', 'm3']), { sd: 1 }, 'repeated_units');
  R('z_one_sample', s([1, 2, 3, 4], ['m1', 'm2', 'm2', 'm3']), { sigma: 1 }, 'repeated_units');
  R('compare_correlations', { j: [1, 2, 3, 4, 5], k: [2, 1, 4, 3, 5], h: [5, 3, 4, 1, 2], holders: ['a', 'b', 'c', 'd', 'a'] }, {}, 'repeated_units');
  R('compare_correlations', { x1: [1, 2, 3, 4, 5], y1: [2, 1, 4, 3, 5], holders1: [1, 2, 3, 4, 5], x2: [1, 2, 3, 4, 5], y2: [5, 3, 4, 1, 2], holders2: [6, 7, 8, 9, 1] }, {}, 'same_unit_in_both_groups');
  // a misspelt holders would drop the unit check: refused, not dropped
  R('one_variance', { values: [1, 2, 3, 4], holder: ['m1', 'm1', 'm2', 'm3'] }, { sd: 1 }, 'field_not_taken');
  R('two_variances', { x: [1, 2, 3], y: [2, 3, 5], holders: [1, 2, 3] }, {}, 'field_not_taken');
  R('compare_correlations', { j: [1, 2, 3, 4, 5], k: [2, 1, 4, 3, 5], h: [5, 3, 4, 1, 2], holders1: [1, 2, 3, 4, 1] }, {}, 'field_not_taken');
  R('compare_correlations', { r1: 0.6, n1: 40, r2: 0.3, n2: 50, holders1: [1, 2] }, {}, 'field_not_taken');
  R('yuen', { x: vx, y: vy }, { trimm: 0.1 }, 'option_not_taken');
  R('z_one_sample', vx, { sd: 2 }, 'option_not_taken');
  R('one_variance', vx, { sigma: 2 }, 'option_not_taken');
  R('two_variances', { x: vx, y: vy }, { alpha: 0.1 }, 'option_not_taken');
  R('compare_correlations', { r1: 0.6, n1: 40, r2: 0.3, n2: 50 }, { method: 'zou' }, 'option_not_taken');
  R('z_one_sample', vx, {}, 'no_sigma'); R('yuen', [vx, vy], {}, 'not_a_list');
});

// ---- S2: the eight multiplicity ids ----
import * as Mu from '../../multiplicity/index.mjs';
const MREF = JSON.parse(readFileSync(new URL('../../multiplicity/test/reference.json', import.meta.url), 'utf8'));
const SCREEN = { family: 'screening' };
const md = (got, want) => want.reduce((w, v, i) => Math.max(w, Math.abs(got[i] - v)), 0);
const PF = [0.0001, 0.0004, 0.0019, 0.0095, 0.0201, 0.0278, 0.0298, 0.0344, 0.0459, 0.324, 0.4262, 0.5719, 0.6528, 0.759, 1];

test('multiplicity: every stored reference case matches through the front door (statsmodels, numpy; 1e-12)', () => {
  const ADJ = { 'simes-hochberg': 'hochberg', hommel: 'hommel', fdr_bh: 'benjamini_hochberg', fdr_by: 'benjamini_yekutieli' };
  let compared = 0; const bad = [];
  const near = (what, got, want, tol = 1e-12) => { compared += 1; if (!(Math.abs(got - want) <= tol)) bad.push(`${what}: ${got} vs ${want}`); };
  for (const c of MREF.cases) {
    let id, opt = SCREEN;
    if (c.kind === 'adjust') { id = ADJ[c.method]; if (!id) continue; }
    else id = { bky: 'benjamini_krieger_yekutieli', storey: 'storey_q', fixed: 'fixed_sequence' }[c.kind];
    if (c.kind === 'bky') opt = { ...SCREEN, alpha: c.alpha };
    if (id === 'hochberg' || id === 'hommel' || id === 'fixed_sequence') opt = {};
    const r = A[id](c.kind === 'storey' ? { p: c.p } : c.p, opt);
    // pi0 = 0 (no P value at or above 0.5): refused, as qvalue does
    if (c.kind === 'storey' && c.pi0 === 0) { assert.equal(r.reason, 'pi0_zero', c.id); compared += 1; continue; }
    assert.equal(r.ok, true, c.id + ': ' + r.reason); assert.equal(r.analysis, id);
    const want = c.kind === 'storey' ? c.q : c.adjusted;
    want.forEach((v, i) => near(c.id + '[' + i + ']', (c.kind === 'storey' ? r.q : r.adjusted)[i], v));
    if (c.reject05) assert.deepEqual(r.reject, c.reject05, c.id);
    if (c.reject) assert.deepEqual(r.reject, c.reject, c.id);
    if (c.kind === 'storey') near(c.id + ' pi0', r.pi0, c.pi0);
    if (c.kind === 'bky') assert.equal(c.p.length - r.reject.filter(Boolean).length, c.m0, c.id);
  }
  for (const c of MREF.partial) {
    const r = A.partial_correlation({ x: c.x, y: c.y, z: c.z });
    assert.equal(r.ok, true, c.id + ': ' + r.reason);
    for (const part of ['partial', 'semipartial']) {
      near(c.id + ' ' + part + '.r', r[part].r, c[part].r); near(c.id + ' ' + part + '.p', r[part].p, c[part].p, 1e-12 + 1e-9 * c[part].p);
      near(c.id + ' ' + part + '.t', r[part].t, c[part].t, 1e-9 * Math.max(1, Math.abs(c[part].t)));
      if (r[part].ci) { near(c.id + ' ci0', r[part].ci[0], c[part].ci[0]); near(c.id + ' ci1', r[part].ci[1], c[part].ci[1]); }
    }
  }
  console.log(`# multiplicity reference: ${compared} comparisons`);
  assert.deepEqual(bad.slice(0, 10), []); assert.ok(compared >= 800, 'only ' + compared);
});

test('multiplicity: the front door gives the direct call with analysis set to the id', () => {
  const s = { ...SCREEN, alpha: 0.1 };
  for (const [id, f, opt] of [['benjamini_hochberg', Mu.benjaminiHochberg, s], ['hochberg', Mu.hochberg, { alpha: 0.1 }], ['hommel', Mu.hommel, {}],
    ['fixed_sequence', Mu.fixedSequence, { alpha: 0.03 }], ['benjamini_yekutieli', Mu.benjaminiYekutieli, s], ['benjamini_krieger_yekutieli', Mu.benjaminiKriegerYekutieli, s],
    ['storey_q', Mu.storeyQ, s]]) {
    assert.deepEqual(A[id](PF, opt), { ...f(PF, opt), analysis: id }, id);
    assert.deepEqual(A[id]({ p: PF }, opt), { ...f(PF, opt), analysis: id }, id + ' { p }');
  }
  const pc = { x: [1, 2, 3, 4, 5, 6, 7, 8], y: [2, 1, 4, 3, 6, 5, 8, 9], z: [[1, 1, 2, 2, 3, 4, 3, 5]], subject: ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'] };
  assert.deepEqual(A.partial_correlation(pc, { level: 0.9 }), { ...Mu.partialCorrelation({ ...pc, level: 0.9 }), analysis: 'partial_correlation' });
  assert.equal(A.partial_correlation({ ...pc, level: 0.8 }, { level: 0.9 }).level, 0.8);   // the data's level wins
});

test('multiplicity: the FDR methods stay refused unless the family is screening; family-wise ones need no mark', () => {
  for (const id of ['benjamini_hochberg', 'benjamini_yekutieli', 'benjamini_krieger_yekutieli', 'storey_q']) {
    for (const opt of [undefined, {}, { family: 'confirmatory' }, { family: 'Screening' }, { family: true }, { alpha: 0.05 }]) {
      const r = A[id](PF, opt); assert.equal(r.ok, false, id); assert.equal(r.reason, 'fdr_needs_screening_family', id); assert.equal(r.analysis, id);
    }
    // the mark put in the data is not taken (refused, never read as screening)
    const d = A[id]({ p: PF, family: 'screening' }); assert.equal(d.ok, false); assert.equal(d.reason, 'field_not_taken');
    const ok = A[id](PF, SCREEN); assert.equal(ok.ok, true, id); assert.equal(ok.controls, 'false discovery rate'); assert.equal(ok.readAs, 'leads to confirm');
  }
  for (const id of ['hochberg', 'hommel', 'fixed_sequence']) { const r = A[id](PF); assert.equal(r.ok, true, id); assert.equal(r.controls, 'family-wise error rate'); }
});

test('multiplicity: rules that always hold (adjusted >= raw, at most 1; Hommel <= Hochberg; BH <= BY; fixed sequence stops at the first miss)', () => {
  const bh = A.benjamini_hochberg(PF, SCREEN).adjusted, by = A.benjamini_yekutieli(PF, SCREEN).adjusted, hc = A.hochberg(PF).adjusted, hm = A.hommel(PF).adjusted;
  PF.forEach((p, i) => { for (const a of [bh, by, hc, hm]) assert.ok(a[i] >= p - 1e-15 && a[i] <= 1); assert.ok(hm[i] <= hc[i] + 1e-15); assert.ok(bh[i] <= by[i] + 1e-15); });
  const fs = A.fixed_sequence([0.01, 0.02, 0.2, 0.001]); assert.equal(fs.stoppedAt, 2); assert.deepEqual(fs.reject, [true, true, false, false]);
});

test('multiplicity: repeated subjects stay refused through the front door; misspelt options and fields are refused', () => {
  const R = (id, input, opt, reason) => { const r = A[id](input, opt); assert.equal(r.ok, false, id); assert.equal(r.reason, reason, id + ' ' + JSON.stringify(r)); assert.equal(r.analysis, id); };
  const x = [1, 2, 3, 4, 5, 6, 7, 8], y = [2, 1, 4, 3, 6, 5, 8, 9], z = [[1, 1, 2, 2, 3, 4, 3, 5]];
  R('partial_correlation', { x, y, z, subject: ['a', 'b', 'c', 'd', 'a', 'f', 'g', 'h'] }, {}, 'repeated_subjects');
  R('partial_correlation', { x, y, z, subject: [1, 2, 3, 4, 5, 6, 7, 7] }, {}, 'repeated_subjects');
  R('partial_correlation', { x, y, z, subjects: ['a', 'a', 'c', 'd', 'e', 'f', 'g', 'h'] }, {}, 'field_not_taken');
  R('partial_correlation', { x, y, covariates: z }, {}, 'field_not_taken');
  R('partial_correlation', { x, y, z }, { alpha: 0.05 }, 'option_not_taken');
  R('benjamini_hochberg', PF, { familly: 'screening' }, 'option_not_taken');
  R('hochberg', PF, { level: 0.95 }, 'option_not_taken');
  R('hommel', { pvalues: PF }, {}, 'field_not_taken');
  R('fixed_sequence', [0.1, 1.2], {}, 'p_outside_0_1'); R('storey_q', [0.01, 0.02], SCREEN, 'pi0_zero'); R('hochberg', [], {}, 'p_empty');
  const noSubject = A.partial_correlation({ x, y, z }); assert.ok(noSubject.notes.includes('rows_taken_as_independent_subjects'));
});

// ---- Review round 1 (blocking): a misspelt nested key of x or y ({ values, holder }) must not drop the holders ----
test('review 1: a misspelt key inside x or y is refused (two_variances, yuen, ftest_variances), never read as no holders', () => {
  const g1 = { values: [1, 2, 3, 4, 5], holders: ['m1', 'm2', 'm3', 'm4', 'm5'] };
  for (const id of ['two_variances', 'yuen', 'ftest_variances']) for (const [side, bad] of [['y', 'holder'], ['y', 'holdrs'], ['x', 'Holders']]) {
    const other = { values: [2, 3, 5, 4, 1], [bad]: ['m1', 'm6', 'm7', 'm8', 'm9'] };
    const input = side === 'y' ? { x: g1, y: other } : { x: other, y: g1 };
    const r = A[id](input, {});
    assert.equal(r.ok, false, id + ' ' + bad); assert.equal(r.reason, 'field_not_taken', id + ' ' + JSON.stringify(r)); assert.equal(r.field, side + '.' + bad);
  }
  // spelt right, the shared unit is still refused
  assert.equal(A.ftest_variances({ x: g1, y: { values: [2, 3, 5, 4, 1], holders: ['m1', 'm6', 'm7', 'm8', 'm9'] } }).reason, 'same_unit_in_both_groups');
});

test('review 1 polish 9: options that are not an object are refused as bad-option (null and undefined are no options)', () => {
  for (const id of [...BASIC_IDS, ...MULT_IDS]) for (const o of [5, 'screening', true, [], [{ family: 'screening' }], () => 1]) {
    const r = A[id]([0.01, 0.2], o); assert.equal(r.ok, false, id); assert.equal(r.reason, 'bad-option', id + ' ' + JSON.stringify(r)); assert.equal(r.analysis, id);
  }
  assert.equal(A.hochberg([0.01, 0.2], null).ok, true); assert.equal(A.hochberg([0.01, 0.2]).ok, true);
});
