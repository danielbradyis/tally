// S1: 5.5 Benjamini-Hochberg, 5.6 Hochberg and Hommel against statsmodels multipletests (fdr_bh, simes-hochberg,
// hommel; the algorithms of R p.adjust), with the invariants and the refusals. Run: node --test test/*.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { benjaminiHochberg, hochberg, hommel, adjustP } from '../index.mjs';
import { ref, maxDiff, families, invariantFaults, BAD_INPUTS } from './common.mjs';

const TOL = 1e-12;
const RUN = {
  fdr_bh: (p) => benjaminiHochberg(p, { family: 'screening' }),
  'simes-hochberg': (p) => hochberg(p),
  hommel: (p) => hommel(p),
};
const worst = {};
for (const c of ref.cases.filter((c) => c.method in RUN)) {
  test(`${c.id} matches statsmodels`, () => {
    const out = RUN[c.method](c.p);
    assert.equal(out.ok, true);
    const d = maxDiff(out.adjusted, c.adjusted);
    worst[c.method] = Math.max(worst[c.method] || 0, d);
    assert.ok(d <= TOL, `max diff ${d}`);
    assert.deepEqual(out.reject, c.reject05);
  });
}

test('Benjamini-Hochberg says it controls the false discovery rate, for a screening family only', () => {
  const out = benjaminiHochberg([0.01, 0.04, 0.3], { family: 'screening' });
  assert.equal(out.controls, 'false discovery rate');
  assert.equal(out.family, 'screening');
  assert.equal(out.readAs, 'leads to confirm');
  for (const options of [{}, { family: 'confirmatory' }, { family: 'Screening' }]) {
    assert.deepEqual(benjaminiHochberg([0.01, 0.04], options), { ok: false, analysis: 'benjaminiHochberg', reason: 'fdr_needs_screening_family' });
  }
  assert.equal(hochberg([0.01]).controls, 'family-wise error rate');
  assert.equal(hommel([0.01]).controls, 'family-wise error rate');
});

test('invariants on 400 random families: [0, 1], monotone, >= raw; Hommel <= Hochberg <= Holm; BH <= Hochberg', () => {
  const faults = [];
  for (const p of families(400)) {
    const bh = RUN.fdr_bh(p).adjusted, hc = hochberg(p).adjusted, hm = hommel(p).adjusted, holm = adjustP(p, 'holm');
    for (const [name, a] of [['BH', bh], ['Hochberg', hc], ['Hommel', hm]]) faults.push(...invariantFaults(p, a).map((f) => `${name}: ${f}`));
    p.forEach((_, i) => {
      if (hm[i] > hc[i] + 1e-15) faults.push(`Hommel ${hm[i]} > Hochberg ${hc[i]}`);
      if (hc[i] > holm[i] + 1e-15) faults.push(`Hochberg ${hc[i]} > Holm ${holm[i]}`);
      if (bh[i] > hc[i] + 1e-15) faults.push(`BH ${bh[i]} > Hochberg ${hc[i]}`);
    });
  }
  assert.deepEqual(faults.slice(0, 5), []);
});

test('ties get equal adjusted values; p = 0 stays 0; p = 1 stays 1', () => {
  for (const f of Object.values(RUN)) {
    const a = f([0.02, 0.02, 0.02, 0, 1]).adjusted;
    assert.equal(a[0], a[1]); assert.equal(a[1], a[2]);
    assert.equal(a[3], 0); assert.equal(a[4], 1);
  }
});

test('bad input is refused, never thrown', () => {
  for (const [name, f] of Object.entries(RUN)) {
    for (const [p, reason] of BAD_INPUTS) {
      let out; assert.doesNotThrow(() => { out = f(p); }, name);
      assert.equal(out.ok, false); assert.equal(out.reason, reason, `${name} ${JSON.stringify(p)}`);
    }
    for (const alpha of [0, 1, -0.1, NaN, '0.05']) {
      const out = name === 'fdr_bh' ? benjaminiHochberg([0.1], { family: 'screening', alpha }) : (name === 'hommel' ? hommel : hochberg)([0.1], { alpha });
      assert.equal(out.reason, 'bad_alpha');
    }
  }
  for (const f of [hochberg, hommel, benjaminiHochberg]) for (const o of [null, 5, 'x']) assert.doesNotThrow(() => f([0.1], o));
});

test('largest differences from statsmodels', () => { console.log('S1 max |diff|', JSON.stringify(worst)); });
