// Register, blocks of ten: seeded bad-input sweep at the front door over the thirteen new ids (fixed hostile inputs, random ones,
// and good inputs with one field or cell made bad). None may throw, none may come back internal_error (a throw caught by
// index.mjs), and no ok result may hold NaN; Infinity only as the open end of a one-sided interval.
// Run: node --test engine/results/test/register-blocks10-sweep.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { load } from '../index.mjs';

const A = await load();
const IDS = ['two_variances', 'one_variance', 'yuen', 'z_one_sample', 'compare_correlations', 'benjamini_hochberg', 'hochberg', 'hommel', 'fixed_sequence',
  'benjamini_yekutieli', 'benjamini_krieger_yekutieli', 'storey_q', 'partial_correlation'];
let seed = 20261126;
const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
const ATOMS = [null, undefined, 0, -0, -1, 1e308, -1e308, 5e-324, NaN, Infinity, -Infinity, '', 'abc', '1', true, [], {}, [[]], [null], [NaN], ['a', 'b'], () => 1, new Float64Array(3)];
const atom = () => ATOMS[Math.floor(rnd() * ATOMS.length)];
const nums = (n, bad) => Array.from({ length: n }, () => (bad && rnd() < 0.2 ? atom() : Math.round(rnd() * 100) / 100));
const proto = () => JSON.parse('{"__proto__": {"polluted": 1}, "constructor": {"prototype": {"x": 1}}}');
const KEYS = ['x', 'y', 'z', 'values', 'holders', 'p', 'subject', 'level', 'r1', 'n1', 'r2', 'n2', 'x1', 'y1', 'x2', 'y2', 'holders1', 'holders2',
  'r12', 'r13', 'r23', 'n', 'j', 'k', 'h', 'family'];
function value(depth = 0) {
  const r = rnd();
  if (r < 0.25 || depth > 2) return atom();
  if (r < 0.5) return nums(Math.floor(rnd() * 25), true);
  if (r < 0.55) return proto();
  const o = {}; const k = 1 + Math.floor(rnd() * 5);
  for (let i = 0; i < k; i++) o[KEYS[Math.floor(rnd() * KEYS.length)]] = value(depth + 1);
  return o;
}
const FIXED = [null, undefined, [], {}, 'abc', NaN, Infinity, 42, [NaN, 1, 2], [Infinity, 1, 2], [1e308, -1e308, 1e308], [5e-324, 1e-320, 2], proto(),
  { x: [1e308, 1e308, -1e308], y: [1, 2, 3] }, { x: [1, 1, 1, 1, 1], y: [2, 2, 2, 2, 2] }, { values: [1, 2, 3], holders: ['a', 'a', 'b'] },
  { r1: 1, n1: 10, r2: -1, n2: 10 }, { r1: 0.5, n1: 3.5, r2: 0.2, n2: 1e9 }, { r12: 0.9, r13: 0.9, r23: -0.99, n: 10 }, { j: [1, 2, 3, 4], k: [1, 2, 3, 4], h: [4, 3, 2, 1] },
  { p: [0, 0, 0] }, { p: [1, 1, 1] }, { p: [-0, 1] }, { p: new Array(5000).fill(0.5) }, { x: [1, 2, 3, 4, 5], y: [1, 2, 3, 4, 5], z: [[1, 2, 3, 4, 5]] },
  { x: [1, 2, 3, 4, 5], y: [5, 4, 3, 2, 1], z: [[1, 0, 1, 0, 1], [2, 0, 2, 0, 2]] }, { x: [1, 2], y: [1, 2], subject: [{}, []] }];
const OPTS = [{}, { family: 'screening' }, { alpha: 0 }, { alpha: 1 }, { alpha: NaN }, { level: 2 }, { level: 1e-300 }, { alternative: 'both' }, { ratio: -1 }, { ratio: 1e308 },
  { variance: 0 }, { sd: 1e200 }, { variance: 1, sd: 1 }, { trim: 0.5 }, { trim: -0.1 }, { delta: Infinity }, { sigma: 5e-324 }, { mu: 1e308 }, { family: 'screening', alpha: 0.999999 }, proto(), { unknown: 1 }];
const x10 = [9.25, 9.49, 11.88, 12.78, 7.17, 10.14, 13.76, 11.77, 6.58, 12.22], y10 = [11.19, 10.26, 8.98, 14.2, 11.98, 9.37, 10.57, 7.2, 9.29, 12.02];
const P = [0.001, 0.008, 0.039, 0.041, 0.6, 0.74, 0.2, 0.05];
const GOOD = { two_variances: [{ x: x10, y: y10 }, {}], one_variance: [{ values: x10, holders: x10.map((_, i) => 'u' + i) }, { sd: 2 }], yuen: [{ x: x10, y: y10 }, {}],
  z_one_sample: [{ values: x10 }, { sigma: 2, mu: 10 }], compare_correlations: [{ j: x10, k: y10, h: x10.map((v, i) => v * y10[i] % 7) }, {}],
  ...Object.fromEntries(['benjamini_hochberg', 'hochberg', 'hommel', 'fixed_sequence', 'benjamini_yekutieli', 'benjamini_krieger_yekutieli', 'storey_q'].map(id => [id, [{ p: P }, { family: 'screening' }]])),
  partial_correlation: [{ x: x10, y: y10, z: [x10.map((v, i) => (v + y10[i]) % 5)], subject: x10.map((_, i) => i) }, {}] };
GOOD.hochberg[1] = GOOD.hommel[1] = GOOD.fixed_sequence[1] = {};

// NaN anywhere is a fault; Infinity only as the open end of a one-sided interval (ci, ciSD) or a refused fit's detail
function badNumbers(r) { let bad = null;
  const walk = (v, key, parent) => {
    if (typeof v === 'number' && !Number.isFinite(v)) { if (Number.isNaN(v) || !(Array.isArray(parent) && /^ci/.test(key) && r.alternative && r.alternative !== 'two-sided')) bad = key; return; }
    if (v && typeof v === 'object') for (const [k, u] of Object.entries(v)) walk(u, Array.isArray(v) ? key : k, v);
  };
  walk(r, '', null); return bad; }

test('bad-input sweep over the thirteen new ids: 0 throws, 0 internal_error, 0 ok results with NaN', () => {
  let calls = 0, reached = 0, throws = 0, internal = 0, badOk = 0; const seen = [];
  const run = (id, input, opt, where) => {
    calls += 1; let r;
    try { r = A[id](input, opt); } catch (e) { throws += 1; seen.push(id + ' threw ' + e + where); return; }
    if (!r || typeof r !== 'object' || typeof r.ok !== 'boolean') { throws += 1; seen.push(id + ' no result' + where); return; }
    if (r.analysis !== id) seen.push(id + ' analysis ' + r.analysis + where);
    if (r.reason === 'internal_error') { internal += 1; seen.push(id + ': ' + r.detail + where); }
    if (r.ok) { reached += 1; const b = badNumbers(r); if (b !== null) { badOk += 1; seen.push(id + ' ok with a bad number at ' + b + where); } }
  };
  const inputs = [...FIXED, ...Array.from({ length: 80 }, () => value())];
  for (const id of IDS) for (const input of inputs) for (const opt of OPTS) { if (!FIXED.includes(input) && rnd() < 0.6) continue; run(id, input, opt, ''); }
  for (const [id, [good, opt]] of Object.entries(GOOD)) for (let k = 0; k < 200; k++) {
    const input = JSON.parse(JSON.stringify(good)), path = [];
    let o = input; while (o && typeof o === 'object') { const ks = Object.keys(o); if (!ks.length) break; const key = ks[Math.floor(rnd() * ks.length)]; path.push(key);
      if (typeof o[key] !== 'object' || o[key] === null || rnd() < 0.3) { o[key] = rnd() < 0.6 ? atom() : value(); break; } o = o[key]; }
    run(id, input, rnd() < 0.7 ? opt : { ...opt, ...OPTS[Math.floor(rnd() * OPTS.length)] }, ' at ' + path.join('.'));
  }
  console.log(`# sweep: ${calls} calls, ${throws} throws, ${internal} internal_error, ${badOk} ok with NaN, ${reached} ok`);
  assert.ok(calls > 3000, 'only ' + calls + ' calls'); assert.ok(reached > 100, 'only ' + reached + ' ok');
  assert.deepEqual(seen.slice(0, 20), []); assert.equal(throws, 0);
});
