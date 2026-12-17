// Register, last nine: bad-input sweep at the front door. Every id of the nine statistics gets many bad inputs (fixed list plus
// seeded random ones) with bad options; none may throw, none may come back internal_error (a throw caught by index.mjs), and
// no ok: true result may hold NaN or Infinity. Run: node --test engine/results/test/register-last9-sweep.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { load } from '../index.mjs';

const A = await load();
const IDS = ['frequency_table', 'histogram', 'ecdf', 'density', 'bandwidth', 'generalised_esd', 'auc_difference', 'partial_auc', 'precision_recall',
  'mixed-slopes-ladder', 'mixed-fallback-ladder', 'cluster-summary', 'curve-form', 'ic50-rules', 'ic50-relative', 'ic50-absolute', 'ic50-across-runs',
  'parametric-survival', 'parametric-survival-quantile', 'probability-plot-positions', 'likelihood-ratio-test', 'likelihood-ratio-sequence', 'significance'];
let seed = 12345;
const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
const ATOMS = [null, undefined, 0, -1, 1e308, -1e308, NaN, Infinity, -Infinity, '', 'abc', '1', true, [], {}, [[]], [null], [NaN], ['a', 'b'], () => 1];
const atom = () => ATOMS[Math.floor(rnd() * ATOMS.length)];
const nums = (n, bad) => Array.from({ length: n }, () => (bad && rnd() < 0.2 ? atom() : Math.round((rnd() * 20 - 5) * 100) / 100));
const proto = () => JSON.parse('{"__proto__": {"polluted": 1}, "constructor": {"prototype": {"x": 1}}}');
function value(depth = 0) {
  const r = rnd();
  if (r < 0.25 || depth > 2) return atom();
  if (r < 0.45) return nums(Math.floor(rnd() * 30), true);
  if (r < 0.5) return proto();
  const keys = ['values', 'x', 'y', 'score', 'score1', 'score2', 'outcome', 'units', 'sampleA', 'sampleB', 'model', 'data', 'form', 'times', 'events',
    'small', 'big', 'models', 'p', 'sigma', 'rule', 'time', 'event', 'response', 'terms', 'random', 'group', 'logLik', 'npar', 'n', 'cluster', 'weights'];
  const o = {}; const k = 1 + Math.floor(rnd() * 5);
  for (let i = 0; i < k; i++) o[keys[Math.floor(rnd() * keys.length)]] = value(depth + 1);
  return o;
}
const FIXED = [null, undefined, [], {}, 'abc', NaN, Infinity, 42, [NaN, 1, 2], [Infinity, 1, 2], [1e308, -1e308, 1e308], proto(),
  { model: 'LL4', x: [1, 2, 3], y: [1, 2] }, { model: '__proto__', x: [1, 2, 3, 4, 5], y: [5, 4, 3, 2, 1] }, { model: 'constructor', x: [1, 2], y: [1, 2] },
  { form: '__proto__', x: [1, 2, 3], y: [1, 2, 3] }, { form: 'toString', x: [1, 2, 3], y: [1, 2, 3] },
  { model: { response: 'y', terms: ['__proto__'], random: [{ group: 'g' }] }, data: { y: [1, 2, 3, 4], g: ['a', 'a', 'b', 'b'] } },
  { model: { response: 'y', terms: [], random: [{ group: 'g', slopes: ['x'] }] }, data: { y: [1, 1, 1, 1], g: ['a', 'a', 'b', 'b'], x: [1, 1, 1, 1] } },
  { model: { response: 'y', terms: ['x'], random: 'g' }, data: { y: [1, 2], x: [1, 2] } },
  { time: [1, 2, 3, -4], event: [1, 1, 0, 1] }, { time: [0, 0, 0], event: [0, 0, 0] }, { small: { logLik: NaN, npar: 1, n: 5 }, big: { logLik: 1, npar: 0, n: 5 } },
  { models: [{ logLik: 1e308, npar: 1e9, n: -1 }] }, { p: -0 }, { p: 1 }, { sigma: -Infinity }, { values: [0, 0, 0] }, { values: [1e-320, 1e320] },
  { score1: [1, 2], score2: [1], outcome: [1, 0] }, { sampleA: {}, sampleB: null }, { score: [1, 2, 3], outcome: ['a', 'a', 'a'] }];
const OPTS = [{}, { rule: 'x' }, { bins: -1 }, { bins: 1e9 }, { level: 2 }, { alpha: NaN }, { maxOutliers: 1e9 }, { positive: '__proto__' }, { range: [1, 0] },
  { family: 'gamma' }, { p: 2, at: 'x' }, { time: 'nope', event: 'nope' }, { fit: [] }, { fit: { weights: [NaN] } }, { response: Infinity }, { sides: 3 },
  { weights: 'both' }, { cluster: '__proto__' }, { boundary: 'x' }, { unit: {} }, { bandwidth: -1, at: [NaN] }, proto()];

const xs = [0.01, 0.03, 0.1, 0.3, 1, 3, 10, 30, 100, 300], ys = [99, 97, 92, 80, 55, 28, 12, 5, 2, 1], v10 = [4.1, 5.3, 2.2, 6.8, 5.0, 3.9, 4.4, 7.1, 5.6, 4.8];
const sc = [0.9, 0.8, 0.75, 0.6, 0.55, 0.4, 0.35, 0.3, 0.2, 0.1], oc = [1, 1, 1, 0, 1, 0, 1, 0, 0, 0];
const cages = { model: { response: 'y', terms: ['trt'], random: [{ group: 'cage' }] }, data: { cage: [...'aaabbbcccdddeeefffggghhh'], trt: [...'cccccccccccctttttttttttt'],
  y: [5.1, 5.6, 4.9, 6.0, 6.4, 5.8, 4.7, 5.0, 5.3, 5.9, 5.4, 6.2, 7.0, 7.4, 6.8, 6.2, 6.9, 6.5, 7.8, 7.1, 7.5, 6.6, 7.2, 6.9] } };
const surv = [{ time: [5, 8, 12, 3, 9, 15, 7, 11, 4, 14, 6, 10], event: [1, 1, 0, 1, 1, 0, 1, 1, 1, 0, 1, 1], x: [0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1] },
  { time: 'time', event: 'event', terms: ['x'], family: 'weibull', p: 0.5, at: { x: 0 } }];
const GOOD = { frequency_table: [{ values: v10 }, {}], histogram: [{ values: v10 }, {}], ecdf: [{ values: v10 }, {}], density: [{ values: v10 }, {}], bandwidth: [{ values: v10, rule: 'silverman' }, {}],
  generalised_esd: [{ values: [10.1, 9.8, 10.3, 9.9, 10.0, 10.2, 9.7, 10.4, 9.6, 10.1, 15.2, 10.0, 9.9, 10.2, 10.05, 9.85] }, { maxOutliers: 2 }],
  auc_difference: [{ score1: sc, score2: [0.7, 0.9, 0.5, 0.65, 0.3, 0.45, 0.6, 0.2, 0.25, 0.15], outcome: oc }, { positive: 1 }],
  partial_auc: [{ score: sc, outcome: oc }, { positive: 1, focus: 'specificity', range: [0.8, 1] }], precision_recall: [{ score: sc, outcome: oc }, { positive: 1 }],
  'mixed-slopes-ladder': [{ model: { response: 'y', terms: ['x'], random: [{ group: 's', slopes: ['x'] }] }, data: { s: [...'aaaabbbbccccddddeeeeffff'], x: Array.from({ length: 24 }, (_, i) => i % 4),
    y: [1.0, 2.1, 2.9, 4.2, 1.5, 2.2, 3.4, 4.1, 0.8, 1.6, 2.7, 3.3, 1.9, 3.2, 4.4, 5.6, 1.2, 1.9, 2.4, 3.2, 1.4, 2.6, 3.9, 4.8] } }, {}],
  'mixed-fallback-ladder': [cages, {}], 'cluster-summary': [cages, { weights: 'size' }],
  'curve-form': [{ form: 'POWER', x: [1, 2, 3, 4, 5, 6], y: [2.1, 7.9, 18.2, 31.8, 50.3, 71.9] }, {}],
  'ic50-rules': [{ model: 'LL4', x: xs, y: ys }, {}], 'ic50-relative': [{ model: 'LL4', x: xs, y: ys }, {}], 'ic50-absolute': [{ model: 'LL4', x: xs, y: ys }, {}],
  'ic50-across-runs': [{ values: [0.5, 0.8, 0.6] }, { unit: 'uM' }], 'parametric-survival': surv, 'parametric-survival-quantile': surv,
  'probability-plot-positions': [{ times: [41, 12, 77, 30, 55, 19], events: [1, 0, 1, 1, 0, 1] }, {}],
  'likelihood-ratio-test': [{ small: { logLik: -120.4, npar: 2, n: 50 }, big: { logLik: -115.1, npar: 4, n: 50 } }, {}],
  'likelihood-ratio-sequence': [{ models: [{ logLik: -120.4, npar: 2, n: 50 }, { logLik: -115.1, npar: 4, n: 50 }] }, {}], significance: [{ p: 0.001 }, {}] };

test('bad-input sweep over the nine: 0 throws, 0 internal_error, 0 ok results with NaN or Infinity', () => {
  let calls = 0, reached = 0, throws = 0, internal = 0, badOk = 0, slow = 0; const seen = [];
  const inputs = [...FIXED, ...Array.from({ length: 60 }, () => value())];
  for (const id of IDS) for (const input of inputs) for (const opt of OPTS) {
    if (rnd() < 0.6 && !FIXED.includes(input)) continue;   // the random inputs: a sample of the options each
    calls += 1; const t0 = Date.now(); let r;
    try { r = A[id](input, opt); } catch (e) { throws += 1; seen.push(id + ' threw ' + e); continue; }
    if (Date.now() - t0 > 2000) { slow += 1; seen.push(id + ' slow'); }
    if (!r || typeof r !== 'object' || typeof r.ok !== 'boolean') { throws += 1; seen.push(id + ' no result'); continue; }
    if (r.reason === 'internal_error') { internal += 1; seen.push(id + ': ' + r.detail); }
    if (r.ok) { let bad = false; JSON.stringify(r, (k, v) => { if (typeof v === 'number' && !Number.isFinite(v)) bad = true; return v; }); if (bad) { badOk += 1; seen.push(id + ' ok with NaN'); } }
  }
  // valid inputs with one field or one cell made bad: these reach the fits, not only the first shape check
  for (const [id, [good, opt]] of Object.entries(GOOD)) for (let k = 0; k < 120; k++) {
    const input = JSON.parse(JSON.stringify(good)), path = [];
    let o = input; while (o && typeof o === 'object') { const ks = Object.keys(o); if (!ks.length) break; const key = ks[Math.floor(rnd() * ks.length)]; path.push(key); if (typeof o[key] !== 'object' || o[key] === null || rnd() < 0.3) { o[key] = rnd() < 0.5 ? atom() : value(); break; } o = o[key]; }
    calls += 1; const t0 = Date.now(); let r;
    try { r = A[id](input, rnd() < 0.7 ? opt : OPTS[Math.floor(rnd() * OPTS.length)]); } catch (e) { throws += 1; seen.push(id + ' threw ' + e + ' at ' + path); continue; }
    if (Date.now() - t0 > 2000) { slow += 1; seen.push(id + ' slow at ' + path); }
    if (!r || typeof r !== 'object' || typeof r.ok !== 'boolean') { throws += 1; seen.push(id + ' no result'); continue; }
    if (r.reason === 'internal_error') { internal += 1; seen.push(id + ' at ' + path + ': ' + r.detail); }
    if (r.ok) { reached += 1; let bad = false; JSON.stringify(r, (k2, v) => { if (typeof v === 'number' && !Number.isFinite(v)) bad = true; return v; }); if (bad) { badOk += 1; seen.push(id + ' ok with NaN at ' + path); } }
  }
  console.log(`# sweep: ${reached} corrupted inputs still fitted;`);
  console.log(`# sweep: ${calls} calls, ${throws} throws, ${internal} internal_error, ${badOk} ok with NaN or Infinity, ${slow} over 2 s`);
  assert.ok(calls > 3000, 'only ' + calls + ' calls');
  assert.deepEqual(seen.slice(0, 20), []);
});
