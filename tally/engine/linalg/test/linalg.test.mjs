// Checks the engine against mpmath (50 digits, test/refs.json). Run: npm test
// Digits are normwise: -log10(max|got - ref| / max|ref|), capped at 15.95 (a double).
// REPORT=1 npm test also writes the table of correct digits to results/digits.md.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { loadLinalg } from '../linalg.mjs';

const here = p => new URL(p, import.meta.url);
const refs = JSON.parse(readFileSync(here('./refs.json'), 'utf8'));
const la = await loadLinalg(readFileSync(here('../pkg/tally_linalg.wasm')));

const CAP = 15.95, EPS = 2 ** -52;
const flat = m => (Array.isArray(m[0]) ? m.flat() : m);
const maxAbs = m => flat(m).reduce((s, v) => Math.max(s, Math.abs(v)), 0);
function digits(got, ref, scale) {
  const g = flat(got), r = flat(ref);
  if (g.length !== r.length || g.some(v => !Number.isFinite(v))) return -Infinity;
  let err = 0;
  for (let i = 0; i < g.length; i++) err = Math.max(err, Math.abs(g[i] - r[i]));
  const s = scale ?? maxAbs(r);
  return err === 0 ? CAP : Math.min(CAP, -Math.log10(err / s));
}
const T = m => m[0].map((_, j) => m.map(r => r[j]));
const mul = (a, b) => a.map(r => b[0].map((_, j) => r.reduce((s, v, k) => s + v * b[k][j], 0)));
const eye = n => Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => +(i === j)));
const diag = d => d.map((v, i) => d.map((_, j) => (i === j ? v : 0)));
// Digits a backward-stable method owes at condition number c, with a factor 100 of slack.
const owed = c => Math.max(0, 15.65 - 2 - Math.log10(c));
const BACKWARD = 13; // digits owed by any reconstruction or orthogonality check

// One rectangular case through any engine with the loader's interface: { name: digits }.
function rectDigits(e, eng) {
  const { x, y } = e, n = x.length, p = x[0].length, k = Math.min(n, p), d = {};
  const fit = eng.lstsq(x, y), qr = eng.qr(x), sv = eng.svd(x);
  d.rank = fit.rank === e.rank && qr.rank === e.rank && fit.aliased.length === p - e.rank ? CAP : -Infinity;
  // Backward-stable scale for residuals: |y| + |X| |beta| (beta is huge when X is near singular).
  const beta = (e.coefficients ?? fit.coefficients).filter(v => !Number.isNaN(v));
  const yScale = maxAbs(y) + maxAbs(x) * (beta.length ? maxAbs(beta) : 0);
  d.residuals = digits(fit.residuals, e.residuals, yScale);
  d.rss = digits([fit.rss], [e.rss], yScale * yScale * n);
  // R: R'R must rebuild X'X in the pivot order whatever the pivots; compared entry by entry when the pivots match mpmath's.
  const xtxP = qr.pivot.map(i => qr.pivot.map(j => e.xtx[i][j]));
  d.rtr = digits(mul(T(qr.R), qr.R), xtxP);
  d.rUpper = qr.R.every((r, i) => r.every((v, j) => j >= i || v === 0)) ? CAP : -Infinity;
  if (qr.pivot.every((v, j) => v === e.pivot[j])) {
    const rows = e.rank;
    d.R = digits(qr.R.slice(0, rows).map(r => r.map(Math.abs)), e.absR.slice(0, rows), maxAbs(e.absR));
  }
  if (e.rank === p) {
    d.coefficients = digits(fit.coefficients, e.coefficients);
    d.xtxInv = digits(fit.xtxInv, e.xtxInv);
  } else {
    // Aliased columns are NaN; the kept block times its X'X block must be the identity (small integers: well conditioned).
    const keep = fit.pivot.slice(0, e.rank), gone = new Set(fit.aliased);
    d.aliasedNaN = fit.coefficients.every((v, j) => Number.isNaN(v) === gone.has(j)) &&
      fit.xtxInv.every((r, i) => r.every((v, j) => Number.isNaN(v) === (gone.has(i) || gone.has(j)))) ? CAP : -Infinity;
    const inv = keep.map(i => keep.map(j => fit.xtxInv[i][j])), g = keep.map(i => keep.map(j => e.xtx[i][j]));
    d.xtxInvIdentity = digits(mul(inv, g), eye(e.rank), 1);
  }
  d.s = digits(sv.s, e.s, e.s[0]);
  d.svdRebuild = digits(mul(mul(sv.U, diag(sv.s)), T(sv.V)), x);
  d.svdOrthogonal = Math.min(digits(mul(T(sv.U), sv.U), eye(k), 1), digits(mul(T(sv.V), sv.V), eye(k), 1));
  return d;
}
function rectOwed(e) {
  const c = owed(e.cond);
  return { rank: CAP, residuals: BACKWARD, rss: BACKWARD, rtr: BACKWARD, rUpper: CAP, R: c, coefficients: c, xtxInv: c,
    aliasedNaN: CAP, xtxInvIdentity: 12, s: 14, svdRebuild: BACKWARD, svdOrthogonal: BACKWARD };
}
function symDigits(e, eng) {
  const a = e.a, n = a.length, d = {};
  const eg = eng.eigSym(a), ch = eng.cholesky(a), scale = maxAbs(e.values);
  d.values = digits(eg.values, e.values, scale);
  d.ascending = eg.values.every((v, i) => i === 0 || v >= eg.values[i - 1]) ? CAP : -Infinity;
  d.eigRebuild = digits(mul(mul(eg.vectors, diag(eg.values)), T(eg.vectors)), a);
  d.eigOrthogonal = digits(mul(T(eg.vectors), eg.vectors), eye(n), 1);
  // The failure flag is owed only where the answer is clear in doubles.
  const clear = !e.pd || (e.cond !== null && e.cond < 1e14);
  if (clear) d.choleskyFlag = ch.ok === e.pd ? CAP : -Infinity;
  if (ch.ok && e.pd) {
    d.L = digits(ch.L, e.L);
    d.cholRebuild = digits(mul(ch.L, T(ch.L)), a);
  }
  return d;
}
function symOwed(e) {
  return { values: 14, ascending: CAP, eigRebuild: BACKWARD, eigOrthogonal: BACKWARD, choleskyFlag: CAP,
    L: e.cond === null ? 0 : owed(e.cond), cholRebuild: BACKWARD };
}
const failures = (d, need) => Object.keys(d).filter(k => !(d[k] >= need[k]));

const table = [];
for (const e of refs.rect) test('rectangular: ' + e.name, () => {
  const d = rectDigits(e, la);
  table.push([e.name, e.cond, d]);
  assert.deepEqual(failures(d, rectOwed(e)), [], JSON.stringify(d));
});
for (const e of refs.sym) test('symmetric: ' + e.name, () => {
  const d = symDigits(e, la);
  table.push([e.name, e.cond, d]);
  assert.deepEqual(failures(d, symOwed(e)), [], JSON.stringify(d));
});

test('deliberate error: an adapter that passes the transpose fails the same checks', () => {
  const wrong = { ...la, lstsq: (x, y) => la.lstsq(T(x), y), qr: x => la.qr(T(x)), svd: x => la.svd(T(x)),
    cholesky: a => { const r = la.cholesky(a); return r.ok ? { ok: true, L: T(r.L) } : r; },
    eigSym: a => { const r = la.eigSym(a); return { values: r.values, vectors: T(r.vectors) }; } };
  for (const name of ['random-8x8', 'hilbert-4']) {
    const e = refs.rect.find(r => r.name === name);
    if (name === 'hilbert-4') { // symmetric: the transpose is the same matrix, so the check must still pass
      assert.deepEqual(failures(rectDigits(e, wrong), rectOwed(e)), []);
    } else {
      const bad = failures(rectDigits(e, wrong), rectOwed(e));
      // a square system has zero residuals either way, so those cannot tell
      for (const k of ['coefficients', 'xtxInv', 'rtr', 'svdRebuild']) assert.ok(bad.includes(k), k + ' should fail: ' + bad);
    }
  }
  for (const name of ['sym-spd-5', 'sym-indefinite-6']) {
    const e = refs.sym.find(r => r.name === name), bad = failures(symDigits(e, wrong), symOwed(e));
    assert.ok(bad.includes('eigRebuild'), 'eigRebuild should fail: ' + bad);
    if (e.pd) assert.ok(bad.includes('L') && bad.includes('cholRebuild'), 'L should fail: ' + bad);
  }
});

test('rank tolerance: default keeps a 1e-11 near-dependence, 1e-7 (R) drops it', () => {
  const e = refs.rect.find(r => r.name === 'near-deficient-1e-11');
  assert.equal(la.qr(e.x).rank, 3);
  assert.equal(la.qr(e.x, { tol: 1e-7 }).rank, 2);
  assert.equal(la.lstsq(e.x, e.y, { tol: 1e-7 }).aliased.length, 1);
});

test('rank tolerance depends on column scale: scale columns before a fit (documented limit)', () => {
  const e = refs.rect.find(r => r.name === 'random-30x6'), scale = [1e-8, 1, 1e8, 1e4, 1, 1];
  const x = e.x.map(r => r.map((v, j) => v * scale[j]));
  assert.ok(la.lstsq(x, e.y).rank < 6); // a column 1e16 times smaller than the largest reads as dependent
  const norms = x[0].map((_, j) => Math.hypot(...x.map(r => r[j])));
  const fit = la.lstsq(x.map(r => r.map((v, j) => v / norms[j])), e.y);
  assert.equal(fit.rank, 6);
  const back = fit.coefficients.map((b, j) => b / norms[j] * scale[j]); // back to the units of e.x
  assert.ok(digits(back, e.coefficients) > 12);
});

test('bad input is refused with an error, never a wrong answer', () => {
  for (const bad of [[], [[]], [[1, 2], [3]], [[1, NaN]], [[1, Infinity]], [['1']], 'x', null, [null]]) {
    assert.throws(() => la.qr(bad), TypeError);
    assert.throws(() => la.svd(bad), TypeError);
  }
  assert.throws(() => la.lstsq([[1], [2]], [1]), TypeError);
  assert.throws(() => la.lstsq([[1], [2]], [1, NaN]), TypeError);
  assert.throws(() => la.cholesky([[1, 2, 3], [4, 5, 6]]), TypeError);
  assert.throws(() => la.cholesky([[1, 2], [3, 4]]), TypeError); // not symmetric
  assert.throws(() => la.eigSym([[1, 2], [3, 4]]), TypeError);
  assert.deepEqual(la.cholesky([[1, 2], [2, 1]]), { ok: false, L: null });
  assert.deepEqual(la.cholesky([[0]]), { ok: false, L: null });
  for (let i = 0; i < 2000; i++) la.svd([[1, 2], [3, 4]]); // buffers are freed: memory does not grow without bound
  assert.equal(la.lstsq([[0], [0]], [1, 2]).rank, 0);
  const zero = la.lstsq([[0, 0], [0, 0]], [1, 2]); // all-zero matrix: rank 0, R exact zeros, residuals = y
  assert.deepEqual([zero.rank, zero.R, zero.residuals, zero.rss], [0, [[0, 0], [0, 0]], [1, 2], 5]);
  // Sizes that would wrap a 32-bit length are refused before any buffer is touched (reviewer finding, 18 November).
  const wide = [Array.from({ length: 65536 }, () => 1)];
  assert.throws(() => la.lstsq(wide, [1]), RangeError);
  assert.throws(() => la.lstsq([Array.from({ length: 1449 }, () => 1)], [1]), RangeError);
  assert.equal(la.qr(wide).rank, 1); // still fine where no p*p buffer is needed
  assert.throws(() => la.svd(Array.from({ length: 2049 }, () => new Float64Array(1024).fill(1))), RangeError);
});

test('report', () => {
  if (!process.env.REPORT) return;
  const cols = [...new Set(table.flatMap(r => Object.keys(r[2])))].filter(k => !['rank', 'rUpper', 'aliasedNaN', 'ascending', 'choleskyFlag'].includes(k));
  const f = v => (v === undefined ? '' : v === -Infinity ? 'FAIL' : v.toFixed(1));
  const lines = ['| matrix | log10 cond | ' + cols.join(' | ') + ' |', '|' + '---|'.repeat(cols.length + 2),
    ...table.map(([name, c, d]) => `| ${name} | ${c === null ? 'singular' : Math.log10(c).toFixed(1)} | ${cols.map(k => f(d[k])).join(' | ')} |`)];
  mkdirSync(here('../results/'), { recursive: true });
  writeFileSync(here('../results/digits.md'), '# Correct digits against mpmath (50 digits)\n\nNormwise, capped at 15.95. Blank: not applicable (rank-deficient, not positive definite, or pivots differ from the reference).\n\n' + lines.join('\n') + '\n');
});
