// The supernodal (sparse Cholesky) path for crossed and nested random terms against the dense path,
// to 1e-10 relative, on synthetic seeded data: two and three crossed factors, unbalanced, slopes with
// unstructured and diagonal covariance, two- and three-level nesting, REML and ML. Every fit field, the
// algebra at a fixed point (criterion, gradient at levels 1 and 2, Hessian, information, T, U), BLUPs,
// Kenward-Roger, Satterthwaite, anova; profile limits to 1e-8. The dense path is the one checked against
// R (mixed.test.mjs); a large crossed case beyond the dense limit is checked against lme4 in
// sparse-r.test.mjs. Run: npm test (from tally/engine/mixed).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { createMixed, DENSE_MAX, SPARSE_MAX } from '../mixed.mjs';
import { crossed, nested } from './sparse-data.mjs';

const here = p => new URL(p, import.meta.url);
const la = await loadLinalg(readFileSync(here('../../linalg/pkg/tally_linalg.wasm')));
const mixed = createMixed({ la, dist: await loadDist() });
const TOL = 1e-10;

function compare(label, a, b) {
  const miss = []; let count = 0;
  const walk = (path, x, y) => {
    if (typeof x === 'number') {
      count++;
      if (Number.isNaN(x) && Number.isNaN(y)) return;
      if (x === Infinity || y === Infinity || x === -Infinity || y === -Infinity) { if (x !== y) miss.push(`${path}: ${x} vs ${y}`); return; }
      if (!(Math.abs(x - y) <= TOL * Math.max(1, Math.abs(y)))) miss.push(`${path}: supernodal ${x}, dense ${y}`);
    } else if (Array.isArray(x)) { if (!Array.isArray(y) || x.length !== y.length) miss.push(path + ': length'); else x.forEach((v, i) => walk(path + '[' + i + ']', v, y[i])); }
    else if (x && typeof x === 'object') { if (!y || typeof y !== 'object') { miss.push(path + ': missing'); return; } for (const k of new Set([...Object.keys(x), ...Object.keys(y)])) walk(path + '.' + k, x[k], y[k]); }
    else if (x !== y) miss.push(`${path}: ${x} vs ${y}`);
  };
  walk(label, a, b);
  assert.deepEqual(miss.slice(0, 10), []);
  return count;
}
const strip = f => { const { size, convergence, ...rest } = f; return rest; };
function psiOf(f) {
  const psi = [];
  for (const v of f.varcomp) { const q = v.theta.length; for (let b = 0; b < q; b++) for (let a = b; a < q; a++) psi.push(v.theta[a][b] * f.sigma); }
  return [...psi, f.sigma];
}
const C = seed => crossed(seed, 40, 15, 360), N = seed => nested(seed, 9);
const cases = [
  ['crossed intercepts', C, { terms: ['arm', 't'], random: [{ group: 'g' }, { group: 'h' }] }],
  ['crossed, slope on g (unstructured)', C, { terms: ['arm', 't'], random: [{ group: 'g', slopes: ['t'] }, { group: 'h' }] }],
  ['crossed, slope on g (diagonal)', C, { terms: ['arm', 't'], random: [{ group: 'g', slopes: ['t'], covariance: 'diagonal' }, { group: 'h' }] }],
  ['three crossed factors', C, { terms: ['arm', 't'], random: [{ group: 'g' }, { group: 'h' }, { group: 'w' }] }],
  ['nested b / b:p', N, { terms: ['arm', 't'], random: [{ group: 'b' }, { group: ['b', 'p'] }] }],
  ['nested b / b:p / b:p:s, slope on b', N, { terms: ['arm', 't'], random: [{ group: 'b', slopes: ['t'] }, { group: ['b', 'p'] }, { group: ['b', 'p', 's'] }] }],
];
for (const [name, gen, spec] of cases) for (const method of ['REML', 'ML']) {
  test(`supernodal equals dense: ${name}, ${method}`, () => {
    const d = gen(name.length * 131 + (method === 'ML' ? 7 : 0)), model = { response: 'y', method, ...spec };
    const fs = mixed.fit({ ...model, algebra: 'supernodal' }, d), fd = mixed.fit({ ...model, algebra: 'dense' }, d);
    assert.equal(fs.ok, true, fs.reason); assert.equal(fd.ok, true, fd.reason);
    assert.equal(fs.size.algebra, 'supernodal'); assert.equal(fd.size.algebra, 'dense');
    let n = compare('fit', strip(fs), strip(fd));
    const psi = psiOf(fd).map((v, i) => v * (1 + 0.1 * ((i % 3) - 1)) + (v === 0 ? 0.05 : 0));
    const es = mixed.evaluate(fs, psi), ed = mixed.evaluate(fd, psi);
    for (const k of ['crit', 'yPy', 'beta', 'Phi', 'a', 'b', 'u', 'g', 'H', 'info', 'T', 'U']) n += compare('evaluate.' + k, es[k], ed[k]);
    n += compare('evaluate1.g', mixed.evaluate(fs, psi, 1).g, mixed.evaluate(fd, psi, 1).g); // level 1: J'a from the selected inverse
    n += compare('evaluate0.crit', mixed.evaluate(fs, psi, 0).crit, ed.crit);
    n += compare('ranef', mixed.ranef(fs), mixed.ranef(fd));
    if (method === 'REML') {
      const rows = [fs.names.map((_, j) => (j === 1 ? 1 : 0)), fs.names.map((_, j) => (j === 2 ? 1 : 0))];
      n += compare('kr', mixed.test(fs, rows), mixed.test(fd, rows));
      n += compare('sat', mixed.test(fs, rows, { df: 'satterthwaite' }), mixed.test(fd, rows, { df: 'satterthwaite' }));
      n += compare('anova', mixed.anova(fs), mixed.anova(fd));
    }
    console.log(`  ${name}, ${method}: ${n} values`);
  });
}
test('supernodal equals dense: profile limits (crossed, slope on g, REML)', () => {
  const d = crossed(77, 25, 10, 220), model = { response: 'y', terms: ['arm', 't'], random: [{ group: 'g', slopes: ['t'] }, { group: 'h' }] };
  const ps = mixed.profile(mixed.fit({ ...model, algebra: 'supernodal' }, d)), pd = mixed.profile(mixed.fit({ ...model, algebra: 'dense' }, d));
  for (let i = 0; i < ps.length; i++) for (const k of ['sdLower', 'sdUpper']) assert.ok(Math.abs(ps[i][k] - pd[i][k]) <= 1e-8 * Math.max(1, Math.abs(pd[i][k])), `${i} ${k}: ${ps[i][k]} vs ${pd[i][k]}`);
});
test('a variance at zero (factor z with no effect in the data): supernodal equals dense', () => {
  const d = crossed(5, 30, 12, 300); let seed = 1;
  d.z = d.y.map(() => { seed = (seed * 16807) % 2147483647; return 'z' + Math.floor(seed / 2147483647 * 6); });
  const model = { response: 'y', terms: ['arm', 't'], random: [{ group: 'g' }, { group: 'h' }, { group: 'z' }] };
  for (const method of ['REML', 'ML']) {
    const fs = mixed.fit({ ...model, method, algebra: 'supernodal' }, d), fd = mixed.fit({ ...model, method, algebra: 'dense' }, d);
    assert.equal(fd.varcomp[2].zeroVariance[0], true);
    compare('fit', strip(fs), strip(fd)); compare('ranef', mixed.ranef(fs), mixed.ranef(fd));
  }
});
test('auto: dense below 200 random columns, supernodal where estimated faster; refusals say why', () => {
  const small = crossed(11, 40, 15, 360);
  assert.equal(mixed.fit({ response: 'y', terms: ['arm'], random: [{ group: 'g' }, { group: 'h' }] }, small).size.algebra, 'dense');
  const big = crossed(12, 400, 20, 2000), mb = { response: 'y', terms: ['arm'], random: [{ group: 'g' }, { group: 'h' }] };
  const fb = mixed.fit(mb, big);
  assert.equal(fb.ok, true); assert.equal(fb.size.algebra, 'supernodal'); assert.ok(fb.size.factorEntries > 0);
  // The dense path cannot hold more than DENSE_MAX random columns: it refuses with the reason, and 'auto' goes sparse.
  const huge = crossed(13, 2000, 10, 4000), mh = { response: 'y', terms: ['arm'], random: [{ group: 'g' }, { group: 'h' }] };
  const rd = mixed.fit({ ...mh, algebra: 'dense' }, huge);
  assert.equal(rd.ok, false); assert.equal(rd.reason, 'too-many-random-columns'); assert.ok(rd.detail.q > DENSE_MAX);
  // (that 'auto' then fits such a design with the sparse factor is sparse-r.test.mjs, against lme4)
  // No path: over DENSE_MAX columns and a sparse factor over SPARSE_MAX entries (two crossed factors of 9,000 and 8,000 levels).
  const none = mixed.fit(mh, crossed(14, 9000, 8000, 40000));
  assert.equal(none.ok, false); assert.equal(none.reason, 'too-many-random-columns');
  assert.ok(none.detail.q > DENSE_MAX && none.detail.factorEntries > SPARSE_MAX, JSON.stringify(none.detail));
  assert.equal(mixed.fit({ ...mh, algebra: 'supernodal' }, crossed(14, 9000, 8000, 40000)).reason, 'too-many-random-columns');
  assert.throws(() => mixed.fit({ ...mb, algebra: 'sparse' }, big), TypeError);
});
