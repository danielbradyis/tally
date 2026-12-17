// Tests for assoc.mjs, series.mjs, blocks.mjs and strata.mjs.
// References: r_ranks2.json (make_r_ranks2.R, R 4.3.3 and epiR) and reference2.json (make_reference2.py:
// SciPy 1.18.1, statsmodels 0.15.0, brute force with exact fractions).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load, RanksError } from '../index.mjs';
import { inversionDist, kendallExactP } from '../assoc.mjs';
import { within } from './timing.mjs';

const R = await load();
const read = (f) => JSON.parse(readFileSync(new URL(f, import.meta.url), 'utf8'));
const get = (o, path) => path.split('.').reduce((v, k) => (v == null ? undefined : v[k]), o);
const close = (g, w, tol) => typeof g === 'number' && (g === w || Math.abs(g - w) <= tol * Math.max(1, Math.abs(w)));
// These references are the normal (R, SciPy) and approximate (formula) P values; with ties Tally's auto is now exact
// below 50 values (r_ties4.test.mjs checks that path), so the normal or approximate path is asked for by name.
function call(c) {
  const a = c.args, nm = /ties/.test(c.id) ? { method: 'normal' } : {};
  switch (c.fn) {
    case 'kendallTauB': return R.kendallTauB(a.x, a.y, nm);
    case 'ordinalAssociation': return R.ordinalAssociation(a.table, nm);
    case 'mannKendall': return R.mannKendall(a.y, nm);
    case 'theilSen': return R.theilSen(a.y, { conf: a.conf });
    case 'pettitt': return R.pettitt(a.y, { method: 'approximate' });
    case 'quade': return R.quade(a.data);
    case 'friedmanExact': return R.friedmanExact(a.data);
    case 'friedmanPosthoc': return R.friedmanPosthoc(a.data, a.options);
    case 'breslowDay': return R.breslowDay(a.strata);
    default: throw new Error(c.fn);
  }
}
// Names in the R file that differ from Tally's output fields
const alias = { bOR: 'chi2', 'p.bOR': 'p' }; // epiR's bOR.homog is Breslow-Day without Tarone's term
const field = (out, k, fn) => {
  if (fn === 'friedmanPosthoc') return out.pairs.map((p) => p[k]);
  if (k === 'ci.0') return out.ci[0];
  if (k === 'ci.1') return out.ci[1];
  return get(out, alias[k] || k);
};
for (const [file, src] of [['r_ranks2.json', 'kind'], ['reference2.json', 'source']]) {
  for (const c of read(file).cases) {
    test(`${c.id} (${c[src]})`, () => {
      const out = call(c);
      for (const [k, want] of Object.entries(c.expect)) {
        const got = field(out, k, c.fn), w = [].concat(want), g = [].concat(got);
        assert.equal(g.length, w.length, k);
        w.forEach((v, i) => assert.ok(close(g[i], v, c.tol), `${k}[${i}]: got ${g[i]}, want ${v}`));
      }
    });
  }
}

test('inversion distribution: sums to 1 and equals brute force for n = 1 .. 7', () => {
  for (let n = 1; n <= 7; n++) {
    const p = inversionDist(n), count = new Array(p.length).fill(0);
    const perm = (a, k) => { if (k === a.length) { let inv = 0; for (let i = 0; i < a.length; i++) for (let j = i + 1; j < a.length; j++) if (a[i] > a[j]) inv++; count[inv]++; return; }
      for (let i = k; i < a.length; i++) { [a[k], a[i]] = [a[i], a[k]]; perm(a, k + 1); [a[k], a[i]] = [a[i], a[k]]; } };
    perm(Array.from({ length: n }, (_, i) => i), 0);
    const tot = count.reduce((a, b) => a + b, 0);
    count.forEach((c, i) => assert.ok(Math.abs(p[i] - c / tot) < 1e-15));
  }
  assert.equal(kendallExactP(0, 4).p, 1);
});

test('Nemenyi critical difference: q(0.05, k = 4, Inf) / sqrt(2) = 2.569 (Demsar 2006, table 5)', async () => {
  // the P at |R_i - R_j| / sqrt(b k (k+1) / 12) = 2.569 is 0.05 to the table's three digits
  const mvt = await (await import('../../distributions/module/tally_mvt.mjs')).load();
  assert.ok(Math.abs(mvt.tukey_sf(2.569 * Math.SQRT2, 4, Infinity) - 0.05) < 2e-4);
});

test('Mann-Kendall: exact and normal agree in direction; one-sided tails', () => {
  const y = [1, 3, 2, 5, 4, 7, 6, 9, 8, 10, 12, 11];
  const e = R.mannKendall(y), n = R.mannKendall(y, { method: 'normal' });
  assert.equal(e.method, 'exact'); assert.ok(e.pGreater < 0.001 && n.pGreater < 0.001 && e.pLess > 0.99);
  assert.equal(R.mannKendall([1, 1, 2, 3], { method: 'exact' }).conditional, true); // ties: conditional exact
  assert.throws(() => R.mannKendall([1, 1, 2, 3], { method: 'bad' }), RanksError);
});

test('Pettitt: change point found, 20,000 values in well under a second', () => {
  const y = Array.from({ length: 40 }, (_, i) => (i < 25 ? i % 3 : 10 + (i % 3)));
  assert.equal(R.pettitt(y).changePoint, 25);
  const big = Array.from({ length: 20000 }, (_, i) => Math.sin(i) + (i > 12000 ? 0.5 : 0));
  const t = performance.now(), out = R.pettitt(big);
  within(assert, performance.now() - t, 1000, 'pettitt 20000'); assert.ok(Math.abs(out.changePoint - 12001) < 50);
});

test('exact Friedman: guard refuses large tables; agrees with chi-squared in a large-ish case', () => {
  const big = Array.from({ length: 30 }, (_, i) => [i % 5, (i * 7) % 5, (i * 3) % 5, (i * 2) % 5, 4 - (i % 5), (i * 11) % 6]);
  assert.throws(() => R.friedmanExact(big), (e) => e.code === 'too_large_for_exact');
  const mid = Array.from({ length: 14 }, (_, i) => [Math.sin(i), Math.cos(i) + 0.3, Math.sin(2 * i) + 0.6]);
  const o = R.friedmanExact(mid);
  assert.ok(Math.abs(o.p - o.pChi2) < 0.03, `${o.p} ${o.pChi2}`);
});

test('Breslow-Day: identical strata give 0; bad input refused', () => {
  const s = [[[10, 5], [4, 12]], [[10, 5], [4, 12]], [[20, 10], [8, 24]]];
  const o = R.breslowDay(s);
  assert.ok(o.chi2 < 1e-20 && o.p > 0.999999);
  assert.throws(() => R.breslowDay([[[1, 2], [3, 4]]]), (e) => e.code === 'too_few_strata');
  assert.throws(() => R.breslowDay([[[1, 2], [3]]]), RanksError);
});

test('ordinal association: perfect order gives 1, reversed gives -1, symmetry of Somers d', () => {
  const t = [[5, 0, 0], [0, 4, 0], [0, 0, 6]];
  const o = R.ordinalAssociation(t);
  assert.equal(o.gamma.estimate, 1); assert.ok(Math.abs(o.tauB.estimate - 1) < 1e-15);
  const r = R.ordinalAssociation(t.map((row) => row.slice().reverse()));
  assert.equal(r.gamma.estimate, -1);
  const a = R.ordinalAssociation([[3, 2, 1], [1, 4, 2]]), b = R.ordinalAssociation([[3, 1], [2, 4], [1, 2]]);
  assert.ok(Math.abs(a.somersD.colGivenRow.estimate - b.somersD.rowGivenCol.estimate) < 1e-15);
  assert.ok(Math.abs(a.somersD.colGivenRow.ase1 - b.somersD.rowGivenCol.ase1) < 1e-15);
  assert.throws(() => R.ordinalAssociation([[1.5, 2]]), RanksError);
});

test('Theil-Sen: exact line gives its slope and a zero-width interval', () => {
  const y = Array.from({ length: 12 }, (_, i) => 3 + 0.5 * (i + 1));
  const o = R.theilSen(y);
  assert.equal(o.slope, 0.5); assert.equal(o.intercept, 3); assert.deepEqual(o.ci, [0.5, 0.5]);
});

test('Nemenyi against Demsar (2006): P < 0.05 exactly when the mean-rank gap passes CD = 2.569 sqrt(k(k+1)/(6b))', () => {
  // Demsar's critical difference is independent of the code's formula; 200 random 20 x 4 tables
  const rng = (() => { let z = 7; return () => ((z = (z * 1103515245 + 12345) % 2147483648) / 2147483648); })();
  let near = 0, checked = 0;
  for (let t = 0; t < 200; t++) {
    const data = Array.from({ length: 20 }, () => [rng(), rng() + 0.3, rng() + 0.5, rng()]);
    const o = R.friedmanPosthoc(data), cd = 2.569 * Math.sqrt(4 * 5 / (6 * 20));
    for (const p of o.pairs) {
      const gap = Math.abs(p.diff) / 20;
      if (Math.abs(gap - cd) < 0.0005) { near++; continue; } // the table gives three digits (CD +- 0.0002)
      assert.equal(p.p < 0.05, gap > cd, `gap ${gap} cd ${cd} p ${p.p}`); checked++;
    }
  }
  assert.ok(checked > 1150, `checked ${checked}, near ${near}`);
});

test('size guards: exact Friedman with k = 11 and Conover single-step with k = 13 refuse at once', () => {
  const t = performance.now();
  const row = Array.from({ length: 11 }, (_, i) => i);
  assert.throws(() => R.friedmanExact([row, row.slice().reverse()]), (e) => e.code === 'too_large_for_exact');
  const wide = Array.from({ length: 5 }, (_, i) => Array.from({ length: 13 }, (_, j) => Math.sin(i * 13 + j)));
  assert.throws(() => R.friedmanPosthoc(wide, { method: 'conover' }), (e) => e.code === 'too_large');
  assert.equal(R.friedmanPosthoc(wide, { method: 'conover', adjust: 'holm' }).pairs.length, 78);
  within(assert, performance.now() - t, 500, 'size guards');
});
