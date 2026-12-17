// Tests for samplesize-means.mjs (L3a). Reference: samplesize-means.ref.py (SciPy noncentral t and F, Monte Carlo of the test itself,
// simulated Dunnett quantile); numbers in samplesize-means.ref.json, log in samplesize-means.ref.out. The engine's own answers were
// committed first (samplesize-means.engine.json); the test compares the live engine with the reference, whole n for whole n.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadPower } from '../../power/power.mjs';
import { createSizer, DESIGNS } from '../samplesize-means.mjs';
import { CASES } from './samplesize-means.cases.mjs';

const here = (f) => new URL(f, import.meta.url);
const REF = JSON.parse(readFileSync(here('./samplesize-means.ref.json'), 'utf8'));
const P = await loadPower();
const S = createSizer(P, null);

test('every case: perGroup and total equal the reference', () => {
  assert.equal(CASES.length, Object.keys(REF).length);
  for (const c of CASES) {
    const r = S.size(c.plan);
    assert.ok(r.ok, `${c.id}: ${r.reason}`);
    assert.equal(r.perGroup, REF[c.id].perGroup, `${c.id} perGroup`);
    assert.equal(r.total, REF[c.id].total, `${c.id} total`);
  }
});

test('every design id is covered by a case and returns the contract shape', () => {
  for (const d of DESIGNS) assert.ok(CASES.some((c) => c.plan.design === d), `no case for ${d}`);
  for (const c of CASES) {
    const r = S.size(c.plan);
    assert.equal(r.analysis, 'samplesize'); assert.equal(r.design, c.plan.design);
    assert.ok(['subjects', 'holders'].includes(r.unit)); assert.equal(typeof r.method, 'string');
    assert.ok(Array.isArray(r.assumes) && r.assumes.length); assert.ok(Array.isArray(r.notes));
    assert.ok(r.convention === null || (r.convention.what && r.convention.value !== undefined && r.convention.ref));
    assert.ok(Number.isInteger(r.perGroup) && r.perGroup >= 2); assert.ok(r.total >= r.perGroup);
  }
});

test('holders: unit holders, subjects counted, and a note when few', () => {
  const r = S.size({ design: 'nested', k: 2, m: 5, icc: 0.2, d: 0.5 });
  assert.equal(r.unit, 'holders'); assert.equal(r.subjectsPerGroup, r.perGroup * 5); assert.equal(r.totalSubjects, r.total * 5);
  const few = S.size({ design: 'nested', k: 2, m: 50, icc: 0.5, d: 2 });
  assert.ok(few.notes.includes('few_holders'));
  assert.equal(S.size({ design: 'anova', k: 3, f: 0.25 }).unit, 'subjects');
  assert.equal(S.size({ design: 'anova', k: 3, f: 0.25, unit: 'holders', m: 5, icc: 0.2 }).unit, 'holders');
});

test('design effect: the Eldridge formula equals the engine designEffect (cv 0.4 via sizes) and three levels use designEffect3', () => {
  const m = 10, icc = 0.1, cv = 0.4;
  const direct = P.designEffect({ sizes: [m * (1 - cv), m * (1 + cv)], icc }).deff;
  assert.ok(Math.abs(direct - (1 + ((cv * cv + 1) * m - 1) * icc)) < 1e-12);
  const r = S.size({ design: 'three_level', unitsPerSubcluster: 4, subclustersPerCluster: 3, iccSameSubcluster: 0.2, iccSameCluster: 0.1, d: 0.5 });
  assert.equal(r.designEffect, P.designEffect3({ unitsPerSubcluster: 4, subclustersPerCluster: 3, iccSameSubcluster: 0.2, iccSameClusterOnly: 0.1 }).deff);
});

test('nested two groups: the smallest effect at the planned n from mdesCluster is the planned d (within 4%)', () => {
  const r = S.size({ design: 'nested', k: 2, m: 5, icc: 0.2, d: 0.5 });
  const mdes = P.mdesCluster({ J: 2 * r.perGroup, n: 5, icc: 0.2 }).mdes;
  assert.ok(Math.abs(mdes - 0.5) / 0.5 < 0.04, `mdes ${mdes}`);
});

test('inside the engine: 2 x 2 interaction equals factorialN with f = D / (4 sd); repeated k = 2 equals the paired t; crossover 2 equals tN', () => {
  assert.equal(S.size({ design: 'interaction', difference: 1, sd: 1 }).perGroup, P.factorialN({ levels: [2, 2], term: [0, 1], f: 0.25 }).n);
  const rep = S.size({ design: 'repeated', times: 2, r: 0.6, difference: 0.5, sd: 1, multiplicity: 'bonferroni' }).perGroup;
  assert.equal(rep, P.tN({ design: 'paired', d: 0.5 / Math.sqrt(2 * 0.4) }).n);
  assert.equal(S.size({ design: 'crossover', difference: 0.5, sdDiff: Math.SQRT2 }).perGroup, P.tN({ design: 'two-sample', d: 0.5 * Math.SQRT2 }).n);
});

test('conventions: used only when the plan leaves the effect out, and recorded', () => {
  const a = S.size({ design: 'anova', k: 3 });
  assert.deepEqual(a.convention, { what: 'f', value: 0.25, ref: 'Cohen 1988' });
  assert.equal(S.size({ design: 'anova', k: 3, f: 0.25 }).convention, null);
  const i = S.size({ design: 'interaction' });
  assert.equal(i.convention.value, 0.5); assert.ok(i.notes.includes('interaction_four_times'));
  assert.ok(i.perGroup >= 3.5 * S.size({ design: 'factorial', levels: [2, 2], difference: 1, sd: 1 }).perGroup * 0.99); // about four times the main effect n
  assert.equal(S.size({ design: 'regression', p: 2 }).convention.value, 0.15);
  assert.equal(S.size({ design: 'partial_cor', q: 1 }).convention.value, 0.3);
  const r = S.size({ design: 'repeated', times: 3, f: 0.25 });
  assert.equal(r.convention.what, 'paired_r'); assert.equal(r.convention.value, 0.5);
  const h = S.size({ design: 'nested', k: 2, m: 4, d: 0.5 });
  assert.equal(h.convention.what, 'icc'); assert.equal(h.convention.value, 0.2);
  assert.equal(S.size({ design: 'nested', k: 2, m: 4, icc: 0.2, sizesVary: true, d: 0.5 }).conventions.at(-1).value, 0.4);
});

test('multiplicity is recorded and changes the method', () => {
  assert.equal(S.size({ design: 'many_vs_control', k: 4, d: 1 }).multiplicity, 'dunnett');
  assert.equal(S.size({ design: 'many_vs_control', k: 4, d: 1, multiplicity: 'each' }).multiplicity, 'each');
  const h = S.size({ design: 'anova', k: 4, difference: 1, sd: 1, multiplicity: 'holm' });
  assert.equal(h.multiplicity, 'holm'); assert.ok(h.notes.includes('sized_at_bonferroni'));
  assert.ok(S.size({ design: 'anova', k: 4, difference: 1, sd: 1, multiplicity: 'bonferroni' }).perGroup > S.size({ design: 'anova', k: 4, difference: 1, sd: 1 }).perGroup);
  assert.equal(S.size({ design: 'anova', k: 3, f: 0.25, multiplicity: 'nonsense' }).reason, 'multiplicity');
});

test('refusals are plain codes and nothing throws on bad input', () => {
  for (const bad of [null, 5, [], {}, { design: 'x' }, { design: 'anova' }, { design: 'anova', k: 1 }, { design: 'anova', k: 3, f: -1 }, { design: 'anova', k: 3, alpha: 2 },
    { design: 'anova', k: 3, power: 0.01 }, { design: 'nested', m: 0 }, { design: 'log_ratio', ratio: 1.5 }, { design: 'regression', p: 0 }, { design: 'partial_cor', r: 1 },
    { design: 'crossover', treatments: 1 }, { design: 'repeated', times: 1 }, { design: 'variance', varianceRatio: 1 }, { design: 'many_vs_control', k: 1 }]) {
    const r = S.size(bad);
    assert.equal(r.ok, false); assert.equal(typeof r.reason, 'string');
  }
});

test('a deliberate error is caught: a wrong reference n would fail', () => {
  assert.notEqual(S.size({ design: 'anova', k: 3, f: 0.25 }).perGroup, REF.anova_f.perGroup + 1);
});
