// The block-diagonal path (one grouping factor) against the dense path, to 1e-10 relative, on
// synthetic seeded data: unbalanced levels, random intercepts, slopes with unstructured and with
// diagonal covariance, two slopes, two random entries on one grouping, a combined grouping, REML and ML.
// The dense path is the one checked against R (mixed.test.mjs); this file checks that the fast
// algebra gives the same numbers. Run: npm test (from tally/engine/mixed).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { createMixed } from '../mixed.mjs';

const here = p => new URL(p, import.meta.url);
const la = await loadLinalg(readFileSync(here('../../linalg/pkg/tally_linalg.wasm')));
const mixed = createMixed({ la, dist: await loadDist() });
const TOL = 1e-10;

function data(seed, nl) {
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const norm = () => Math.sqrt(-2 * Math.log(rnd())) * Math.cos(2 * Math.PI * rnd());
  const d = { y: [], g: [], h: [], arm: [], t: [], x: [] };
  for (let l = 0; l < nl; l++) {
    const rows = 2 + Math.floor(rnd() * 7), u0 = norm(), u1 = 0.4 * norm(), u2 = 0.3 * norm(), arm = ['a', 'b', 'c'][l % 3];
    for (let r = 0; r < rows; r++) {
      const t = r + 0.3 * rnd(), x = norm();
      d.g.push('g' + l); d.h.push(rnd() < 0.5 ? 'p' : 'q'); d.arm.push(arm); d.t.push(t); d.x.push(x);
      d.y.push(1 + (arm === 'b') - 0.5 * (arm === 'c') + 0.3 * t + 0.2 * x + u0 + u1 * t + u2 * x + 0.8 * norm());
    }
  }
  return d;
}
const cases = [
  ['intercepts', { terms: ['arm', 't'], random: [{ group: 'g' }] }],
  ['slopes, unstructured', { terms: ['arm', 't'], random: [{ group: 'g', slopes: ['t'] }] }],
  ['slopes, diagonal', { terms: ['arm', 't'], random: [{ group: 'g', slopes: ['t'], covariance: 'diagonal' }] }],
  ['two slopes, unstructured', { terms: ['arm', 't', 'x'], random: [{ group: 'g', slopes: ['t', 'x'] }] }],
  ['two entries on one grouping', { terms: ['arm', 't', 'x'], random: [{ group: 'g', slopes: ['t'] }, { group: 'g', intercept: false, slopes: ['x'] }] }],
  ['combined grouping g:h', { terms: ['arm', 't'], random: [{ group: ['g', 'h'], slopes: ['t'] }] }],
];

function compare(label, a, b) {
  const miss = []; let count = 0;
  const walk = (path, x, y) => {
    if (typeof x === 'number') {
      count++;
      if (Number.isNaN(x) && Number.isNaN(y)) return;
      if (x === Infinity || y === Infinity || x === -Infinity || y === -Infinity) { if (x !== y) miss.push(`${path}: ${x} vs ${y}`); return; }
      if (!(Math.abs(x - y) <= TOL * Math.max(1, Math.abs(y)))) miss.push(`${path}: block ${x}, dense ${y}`);
    } else if (Array.isArray(x)) { if (x.length !== y.length) miss.push(path + ': length'); else x.forEach((v, i) => walk(path + '[' + i + ']', v, y[i])); }
    else if (x && typeof x === 'object') { if (!y || typeof y !== 'object') { miss.push(path + ': missing'); return; } for (const k of new Set([...Object.keys(x), ...Object.keys(y)])) walk(path + '.' + k, x[k], y[k]); }
    else if (x !== y) miss.push(`${path}: ${x} vs ${y}`);
  };
  walk(label, a, b);
  assert.deepEqual(miss.slice(0, 10), []);
  return count;
}
const strip = f => { const { size, convergence, ...rest } = f; return rest; }; // differ by design (algebra name, evaluation count)

for (const [name, spec] of cases) for (const method of ['REML', 'ML']) {
  test(`block equals dense: ${name}, ${method}`, () => {
    const d = data(name.length * 977 + (method === 'ML' ? 1 : 0), 37), model = { response: 'y', method, ...spec };
    const fb = mixed.fit({ ...model, algebra: 'block' }, d), fd = mixed.fit({ ...model, algebra: 'dense' }, d);
    assert.equal(fb.ok, true, fb.reason); assert.equal(fd.ok, true, fd.reason);
    assert.equal(fb.size.algebra, 'block'); assert.equal(fd.size.algebra, 'dense'); assert.equal(fb.size.slow, false);
    assert.equal(mixed.fit(model, d).size.algebra, 'block'); // the default picks the block path here
    let n = compare('fit', strip(fb), strip(fd));
    // The algebra itself at a fixed point away from the optimum: criterion, gradient, Hessian, information.
    const psi = psiOf(fd).map((v, i) => v * (1 + 0.1 * ((i % 3) - 1)) + (v === 0 ? 0.05 : 0));
    const eb = mixed.evaluate(fb, psi), ed = mixed.evaluate(fd, psi);
    for (const k of ['crit', 'yPy', 'beta', 'Phi', 'a', 'b', 'u', 'g', 'H', 'info', 'T', 'U']) n += compare('evaluate.' + k, eb[k], ed[k]);
    n += compare('ranef', mixed.ranef(fb), mixed.ranef(fd));
    if (method === 'REML') {
      const rows = [fb.names.map((_, j) => (j === 1 ? 1 : 0)), fb.names.map((_, j) => (j === 2 ? 1 : 0))];
      n += compare('kr', mixed.test(fb, rows), mixed.test(fd, rows));
      n += compare('sat', mixed.test(fb, rows, { df: 'satterthwaite' }), mixed.test(fd, rows, { df: 'satterthwaite' }));
      n += compare('anova', mixed.anova(fb), mixed.anova(fd));
    }
    console.log(`  ${name}, ${method}: ${n} values`);
  });
}
// psi of a fit: entries of each G (lower triangle, by column) then sigma, as evaluate takes them
function psiOf(f) {
  const psi = [];
  for (const v of f.varcomp) { const q = v.theta.length; for (let b = 0; b < q; b++) for (let a = b; a < q; a++) psi.push(v.theta[a][b] * f.sigma); }
  return [...psi, f.sigma];
}

test('block equals dense: profile limits (slopes, REML)', () => {
  const d = data(4242, 25), model = { response: 'y', terms: ['arm', 't'], random: [{ group: 'g', slopes: ['t'] }] };
  const pb = mixed.profile(mixed.fit({ ...model, algebra: 'block' }, d)), pd = mixed.profile(mixed.fit({ ...model, algebra: 'dense' }, d));
  // limits come from a root search on top of the optimiser: same to 1e-8
  for (let i = 0; i < pb.length; i++) for (const k of ['sdLower', 'sdUpper']) assert.ok(Math.abs(pb[i][k] - pd[i][k]) <= 1e-8 * Math.max(1, Math.abs(pd[i][k])), `${i} ${k}: ${pb[i][k]} vs ${pd[i][k]}`);
});

test('crossed and nested designs keep the dense path; "block" is refused for them', () => {
  const d = data(99, 20), model = { response: 'y', terms: ['arm'], random: [{ group: 'g' }, { group: 'h' }] };
  assert.equal(mixed.fit(model, d).size.algebra, 'dense');
  assert.throws(() => mixed.fit({ ...model, algebra: 'block' }, d), /same grouping/);
  assert.equal(mixed.fit({ ...model, random: [{ group: 'g' }, { group: ['g', 'h'] }] }, d).size.algebra, 'dense');
  assert.throws(() => mixed.fit({ ...model, algebra: 'sparse' }, d), TypeError);
});
