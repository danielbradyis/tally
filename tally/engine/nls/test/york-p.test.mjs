// York chi-square probability of fit, pFit = P(chi^2_(n-2) >= S), and the chi2Sf adapter in ../boost-dist.mjs.
// References: test/refs-york-p.json from test/make-york-p-refs.R (R 4.3.3 pchisq(lower.tail = FALSE)), on the
// York cases of test/refs-deming.json (S checked there against an own R Gauss-Newton fit at 1e-8).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createDeming } from '../deming.mjs';
import { loadDist } from '../boost-dist.mjs';

const read = f => JSON.parse(readFileSync(new URL(f, import.meta.url), 'utf8'));
const ref = read('./refs-deming.json'), P = read('./refs-york-p.json');
const { d1, d3 } = ref.data;
const { tInv, chi2Sf } = await loadDist();
const dm = createDeming({ tInv, chi2Sf });
const rel = (g, r) => (r === 0 ? Math.abs(g) : Math.abs(g - r) / Math.abs(r));

test('chi2Sf equals R pchisq(lower.tail = FALSE), including tails near 1e-300 and fractional df (1e-10 relative)', () => {
  for (const { x, df, p } of P.direct) {
    const g = chi2Sf(x, df);
    if (p === 0) { assert.equal(g, 0, `x ${x} df ${df}: underflow`); continue; }   // x 2000, df 3: true p about 1e-433
    assert.ok(rel(g, p) <= 1e-10, `x ${x} df ${df}: ${g} vs R ${p}`);
  }
});

test('chi2Sf refuses bad input with NaN', () => {
  for (const [x, df] of [[-1, 3], [1, 0], [1, -2], [NaN, 3], [1, NaN], [1, Infinity], ['1', 3]]) assert.ok(Number.isNaN(chi2Sf(x, df)), `${x}, ${df}`);
});

const cases = { 'york.r0': [d3, 0], 'york.r04': [d3, 0.4], 'york.rvec': [d3, d3.r] };
for (const [key, [d, r]] of Object.entries(cases)) test(`${key}: pFit equals R pchisq(S, n - 2, lower.tail = FALSE) (1e-8)`, () => {
  const f = dm.york(d.x, d.y, d.sx, d.sy, { r }), c = P.york[key];
  assert.equal(f.status, 'ok');
  assert.equal(d.x.length - 2, c.df);
  assert.ok(rel(f.S, c.S) <= 1e-8, 'S');
  assert.ok(rel(f.pFit, c.p) <= 1e-8, `pFit ${f.pFit} vs R ${c.p}`);
});

test('york.equal: pFit with n = 40 equals R (1e-8)', () => {
  const n = d1.x.length, f = dm.york(d1.x, d1.y, Array(n).fill(0.5), Array(n).fill(0.6)), c = P.york['york.equal'];
  assert.equal(n - 2, c.df);
  assert.ok(rel(f.pFit, c.p) <= 1e-8, `pFit ${f.pFit} vs R ${c.p}`);
});

test('understated errors give a tiny pFit; the same data with the true errors give a moderate one', () => {
  const n = d3.x.length, small = dm.york(d3.x, d3.y, d3.sx.map(s => s / 10), d3.sy.map(s => s / 10));
  assert.equal(small.status, 'ok');
  assert.ok(small.pFit < 1e-10 && small.pFit > 0, `pFit ${small.pFit}`);
  assert.ok(rel(small.pFit, chi2Sf(small.S, n - 2)) === 0);
  const ok = dm.york(d3.x, d3.y, d3.sx, d3.sy);
  assert.ok(ok.pFit > 0.05 && ok.pFit < 1);
});

test('pFit is null when chi2Sf is not given; a non-function chi2Sf is refused', () => {
  const plain = createDeming({ tInv });
  assert.equal(plain.york(d3.x, d3.y, d3.sx, d3.sy).pFit, null);
  assert.equal(dm.deming(d1.x, d1.y).pFit, undefined);   // only York has S
  assert.throws(() => createDeming({ tInv, chi2Sf: 1 }), TypeError);
});
