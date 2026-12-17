// Tests of TallyFigures.equationLibrary (tally/source/web/figures/equation-library.js): every ready-made equation
// is read and drawn by equation.js; every curve that the engine fits has the engine's own form and parameter
// names (tally/engine/nls/models.mjs), checked by working both out at fixed values; the equation of a fitted
// curve carries the reference answers of the engine's own tests, rounded as stated.
// The small evaluator below walks the checked tree (no eval, no Function); it exists only in this test.
// Run from tally/:  npm test   (or: node --test tests/figures/equation-library.test.mjs)
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { tally, src } from './load.mjs';
import { MODELS } from '../../engine/nls/models.mjs';

const ctx = {};
vm.createContext(ctx);
for (const f of ['font-metrics.js', 'core.js', 'equation.js', 'equation-library.js']) vm.runInContext(fs.readFileSync(path.join(src, f), 'utf8'), ctx, { filename: f });
const F = ctx.TallyFigures, L = F.equationLibrary;
const plain = v => JSON.parse(JSON.stringify(v));
const SRC = fs.readFileSync(path.join(src, 'equation-library.js'), 'utf8');

/* The value of a checked tree at named values. Only what the library's lines use. */
function value(n, env) {
  switch (n.t) {
    case 'num': return Number(n.v);
    case 'col': assert.ok(Object.hasOwn(env, n.name), 'no value for ' + n.name); return env[n.name];
    case 'neg': return -value(n.a, env);
    case 'pow': return Math.pow(value(n.a, env), value(n.b, env));
    case 'root': return n.n ? Math.pow(value(n.a, env), 1 / value(n.n, env)) : Math.sqrt(value(n.a, env));
    case 'op': { const a = value(n.a, env), b = value(n.b, env); return n.op === '+' ? a + b : n.op === '-' ? a - b : n.op === '*' ? a * b : a / b; }
    case 'fn': { const a = n.args.map(x => value(x, env)); if (n.name === 'exp') return Math.exp(a[0]); if (n.name === 'ln') return Math.log(a[0]); if (n.name === 'log') return Math.log(a[0]) / Math.log(a[1] === undefined ? 10 : a[1]); }
    // falls through
    default: throw new Error('the test evaluator does not know ' + JSON.stringify(n).slice(0, 60));
  }
}
const same = (got, want, what) => assert.ok(Math.abs(got - want) <= 1e-12 * Math.max(1, Math.abs(want)), `${what}: typed line ${got}, engine ${want}`);
/* every name used in a tree */
function names(n, out = new Set()) { if (n.t === 'col') out.add(n.name); for (const k of ['a', 'b', 'n']) if (n[k] && typeof n[k] === 'object') names(n[k], out); if (n.args) n.args.forEach(a => names(a, out)); return out; }

test('library: the entries asked for are there, each with a name, a typed line and parameter names', () => {
  const list = plain(L.list());
  assert.deepEqual(list.map(e => e.id), ['mean-sd', 'mean-sem', 'fold-ddcq', 'ratio-efficiency', 'michaelis-menten', 'hill', 'logistic-3', 'logistic-4', 'logistic-5', 'exponential', 'exponential-plateau', 'rise', 'logistic-growth', 'gompertz', 'linear', 'quadratic', 'cubic']);
  assert.equal(new Set(list.map(e => e.name)).size, list.length, 'no two entries share a name');
  for (const e of list) {
    assert.ok(typeof e.name === 'string' && e.name.length > 2 && e.name === L.NAMES[e.id], e.id);
    assert.ok(typeof e.line === 'string' && e.line.includes('='), e.id);
    assert.ok(Array.isArray(e.params) && e.params.every(p => typeof p === 'string'), e.id);
    assert.ok(L.GROUPS.includes(e.group) && typeof L.GROUP_NAMES[e.group] === 'string', e.id);
    assert.deepEqual(plain(L.get(e.id)), e);
  }
  assert.match(L.NAMES['fold-ddcq'], /older view/);
  assert.equal(L.get('nothing'), null); assert.equal(L.get(null), null); assert.equal(L.forModel('toString'), null);
  const got = L.list(); got[0].line = 'changed'; got[4].params.push('z');
  assert.notEqual(L.list()[0].line, 'changed', 'a list handed out cannot change the library');
  assert.deepEqual(plain(L.list()[4].params), ['Vm', 'K']);
});

test('library: every entry is read and drawn by equation.js, and its plain text reads back to the same tree', () => {
  for (const e of L.list()) {
    const r = F.equation(e.line);
    assert.equal(r.ok, true, `${e.id}: ${r.message}`);
    assert.ok(r.svg.startsWith('<svg') && r.w > 0 && r.h > 0 && r.latex.length > 0, e.id);
    assert.ok(plain(r.boxes).every(b => b.kind !== 'text' || b.size >= F.equation.MIN_PT), e.id + ': no text under 6 pt');
    assert.deepEqual(plain(F.equation.read(r.text)), plain(F.equation.read(e.line)), e.id + ': round trip');
    const used = names(plain(r.tree.expr));
    for (const p of e.params) assert.ok(used.has(p), `${e.id}: parameter ${p} is in the line`);
    for (const size of [6, 8, 20]) assert.equal(F.equation(e.line, { size }).ok, true, `${e.id} at ${size} pt`);
  }
});

test('library: every curve the engine fits has an entry with the engine\'s parameter names, in its order', () => {
  for (const key of Object.keys(MODELS)) {
    const e = L.forModel(key);
    assert.ok(e, 'no entry for the engine model ' + key);
    assert.deepEqual(plain(e.params), MODELS[key].names, key);
    const used = names(plain(F.equation.read(e.line).expr));
    assert.deepEqual([...used].sort(), [...MODELS[key].names, 'x'].sort(), key + ': the line holds x and the parameters only');
  }
  for (const e of L.list()) if (e.model !== null) assert.ok(Object.hasOwn(MODELS, e.model), e.id + ': ' + e.model);
});

/* Fixed values: both slope signs, both asymmetries, c above and below d, growth and decay, x = 0 where allowed. */
const CASES = {
  LL3: { th: [[1.3, 101.4, 7.46], [-2.1, 50, 0.8], [0.4, -12.5, 300]], x: [0, 1e-6, 0.03, 0.8, 7.46, 55, 4e4] },
  LL4: { th: [[1.04, 3.17, 100.9, 2.1], [-1.7, 3.17, 100.9, 2.1], [2.5, 80, -4, 0.02], [0.3, 0, 1, 1e3]], x: [0, 1e-6, 0.03, 0.8, 2.1, 55, 4e4] },
  LL5: { th: [[0.955, 0.14, 98.07, 0.997, 0.406], [-1.64, 3.41, 99.67, 2.81, 2.3], [3, 10, -10, 40, 1], [0.5, 0, 1, 1e-3, 5]], x: [0, 1e-6, 0.03, 0.8, 2.81, 55, 4e4] },
  MM: { th: [[212.7, 0.0641], [1, 1], [-3.5, 40]], x: [0, 0.02, 0.0641, 1.1, 80, 1e5] },
  EXP: { th: [[50.83, -0.3357], [1.969, 0.2816], [-4, 0.01]], x: [-3, 0, 0.5, 2, 10.25, 40] },
  EXP3: { th: [[39.53, -0.4713, 9.657], [-2, 0.3, 100], [7, -5, -1]], x: [-3, 0, 0.5, 2, 10.25, 40] },
  RISE: { th: [[19.94, 0.3629], [-5, 2], [1, 1e-3]], x: [-1, 0, 0.5, 2, 10.25, 400] },
  GOMPERTZ: { th: [[102.07, 0.3864, 6.085], [1, 2, -3], [-40, 0.05, 100]], x: [-20, 0, 0.5, 6.085, 10.25, 60] },
  LOGISTIC: { th: [[1.187, 0.3572, 9.004], [1, 2, -3], [-40, -0.05, 100]], x: [-20, 0, 0.5, 9.004, 10.25, 60] },
};
test('library: each curve line gives the engine\'s own values (models.mjs), to 1e-12', () => {
  assert.deepEqual(Object.keys(CASES).sort(), Object.keys(MODELS).sort(), 'a case for every engine model');
  let n = 0;
  for (const [key, c] of Object.entries(CASES)) {
    const e = L.forModel(key), expr = plain(F.equation.read(e.line).expr), m = MODELS[key];
    for (const th of c.th) for (const x of c.x) {
      const env = { x }; m.names.forEach((nm, j) => { env[nm] = th[j]; });
      const want = m.f(x, th, []), got = value(expr, env);
      assert.ok(Number.isFinite(want), `${key} at x = ${x}, ${th}: the engine gives ${want}`);
      same(got, want, `${key} at x = ${x}, parameters ${th}`); n++;
    }
  }
  assert.ok(n > 120, 'points compared: ' + n);
});

test('library: a wrong form would be caught (the same check on a changed line fails)', () => {
  const m = MODELS.LL4, th = [1.04, 3.17, 100.9, 2.1], env = { x: 0.8, b: th[0], c: th[1], d: th[2], e: th[3] };
  const wrong = plain(F.equation.read('y = d + (c - d) / (1 + (x / e)^b)').expr);
  assert.ok(Math.abs(value(wrong, env) - m.f(0.8, th, [])) > 1, 'c and d exchanged is a different curve');
  const right = plain(F.equation.read(L.forModel('LL4').line).expr);
  same(value(right, env), m.f(0.8, th, []), 'LL4');
});

test('library: curves the engine does not fit under that name are the standard forms', () => {
  const at = (id, env) => value(plain(F.equation.read(L.get(id).line).expr), env);
  same(at('hill', { x: 3, V_max: 10, K: 2, n: 1.5 }), 10 * 3 ** 1.5 / (2 ** 1.5 + 3 ** 1.5), 'Hill');
  same(at('hill', { x: 3, V_max: 10, K: 2, n: 1 }), MODELS.MM.f(3, [10, 2], []), 'Hill with n = 1 is Michaelis-Menten');
  same(at('logistic-growth', { x: 4, A: 100, k: 0.7, m: 6 }), 100 / (1 + Math.exp(-0.7 * (4 - 6))), 'logistic growth');
  same(at('logistic-growth', { x: 6, A: 100, k: 0.7, m: 6 }), 50, 'logistic growth is half of A at m');
  same(at('linear', { x: 4, a: 1.5, b: -2 }), -6.5, 'line');
  same(at('quadratic', { x: 4, a: 1.5, b: -2, c: 0.25 }), -2.5, 'second order');
  same(at('cubic', { x: 4, a: 1.5, b: -2, c: 0.25, d: 0.5 }), 29.5, 'third order');
  same(at('fold-ddcq', { 'ΔΔCq': -3 }), 8, 'fold change');
  same(at('ratio-efficiency', { E_target: 1.9, E_ref: 2, 'ΔCq_target': 3, 'ΔCq_ref': 1 }), 1.9 ** 3 / 2, 'efficiency-corrected ratio');
});

test('no eval path: the library source has no eval, Function, import or timers, and reads nothing from the page', () => {
  for (const word of [/\beval\s*\(/, /\bFunction\s*\(/, /\bnew\s+Function\b/, /\bimport\s*\(/, /\bsetTimeout\b/, /\bsetInterval\b/, /\bdocument\b/, /\bwindow\b/, /\binnerHTML\b/, /\bfetch\b/, /\brequire\s*\(/])
    assert.equal(word.test(SRC.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '')), false, String(word));
  for (const e of L.list()) for (const s of [e.name, e.line, ...e.params]) assert.equal(/[<>&"'`]/.test(s), false, e.id + ': no markup characters in the library text');
});

/* ---------- the equation of a fitted curve ---------- */
const REFS = JSON.parse(fs.readFileSync(path.join(tally, 'docs', 'research', '2026-11-16 R reference values', 'refs-nls.json'), 'utf8')).cases;
const ref = id => REFS.find(c => c.id === id).expect;
/* the reference answers as the engine's fit hands them over: { status, names, estimates } */
const fitOf = (key, id) => ({ status: 'ok', names: MODELS[key].names.slice(), estimates: Object.fromEntries(MODELS[key].names.map(n => [n, ref(id)[n]])) });
const FITS = [
  ['LL4', 'G3.fit4pl.1', 'y = 3.17 + (101 - 3.17) / (1 + (x / 2.10)^1.04)'],
  ['EXP', 'G3.expdecay.1', 'y = 50.8 * exp(-0.336 * x)'],
  ['GOMPERTZ', 'G3.gompertz.1', 'y = 102 * exp(-exp(-0.386 * (x - 6.09)))'],
  ['LL5', 'G3.ll5.edp.1', 'y = 3.41 + (99.7 - 3.41) / (1 + (x / 2.81)^1.64)^0.536'],
  ['RISE', 'G3.rise.1', 'y = 19.9 * (1 - exp(-0.363 * x))'],
];
test('fitted: the reference fits of the engine tests give the typed line with the numbers in, at 3 significant digits', () => {
  for (const [key, id, want] of FITS) {
    const fit = fitOf(key, id), r = L.fitted(key, fit);
    assert.equal(r.ok, true, `${id}: ${r.message}`);
    assert.equal(r.line, want, id);
    assert.equal(r.entry.model, key);
    for (const n of MODELS[key].names) {
      const v = fit.estimates[n], half = 0.5 * 10 ** (Math.floor(Math.log10(Math.abs(v))) - 2);
      assert.ok(Math.abs(Number(r.values[n]) - v) <= half * (1 + 1e-9), `${id} ${n}: ${r.values[n]} against ${v}`);
      assert.equal(r.values[n].replace(/^-/, '').replace('.', '').replace(/^0+/, '').length, 3, `${id} ${n}: three significant digits in ${r.values[n]}`);
    }
    const d = F.equation(r.line);
    assert.equal(d.ok, true, `${id}: ${d.message}`);
    assert.ok(d.svg.startsWith('<svg') && d.latex.length > 0);
    assert.deepEqual([...names(plain(d.tree.expr))], ['x'], id + ': only x is left as a name');
    // the line with numbers is the engine curve at the rounded values
    const th = MODELS[key].names.map(n => Number(r.values[n]));
    for (const x of [0.5, 2, 9.75]) same(value(plain(d.tree.expr), { x }), MODELS[key].f(x, th, []), `${id} at x = ${x}`);
    assert.deepEqual(plain(L.fitted(key, fit.estimates)), plain(r), id + ': the estimates alone give the same answer');
  }
});

test('fitted: the number of digits, the names of y and x, and units', () => {
  const fit = fitOf('LL4', 'G3.fit4pl.1');
  assert.equal(L.fitted('LL4', fit, { digits: 5 }).line, 'y = 3.1658 + (100.86 - 3.1658) / (1 + (x / 2.0983)^1.0399)');
  assert.equal(L.fitted('LL4', fit, { digits: 1 }).line, 'y = 3 + (100 - 3) / (1 + (x / 2)^1)');
  const named = L.fitted('MM', { Vm: 212.68, K: 0.064121 }, { y: 'Rate', x: 'Substrate (mM)', units: 'µmol/min' });
  assert.equal(named.ok, true, named.message);
  assert.equal(named.line, 'Rate (µmol/min) = 213 * [Substrate (mM)] / (0.0641 + [Substrate (mM)])');
  assert.equal(F.equation(named.line).ok, true);
  assert.equal(L.fitted('EXP', { a: 1.969372449039984, k: 0.2815589723607299 }).line, 'y = 1.97 * exp(0.282 * x)');
});

test('fitted: rounding keeps significant zeros and writes very small and very large values with a power of ten', () => {
  const pairs = [[2.0983, '2.10'], [100.857, '101'], [-0.33566, '-0.336'], [1234.5, '1230'], [999.96, '1000'], [0.000123456, '0.000123'], [0.0000123456, '1.23e-5'], [4.5e6, '4.50e+6'], [-7.25e-9, '-7.25e-9'], [0, '0'], [-0, '0'], [1, '1.00'], [999999.4, '1.00e+6']];
  for (const [v, want] of pairs) assert.equal(L.rounded(v), want, String(v));
  assert.equal(L.rounded(2.0983, 12), '2.09830000000');
  for (const bad of [NaN, Infinity, -Infinity, '3', null, undefined, {}]) assert.equal(L.rounded(bad), null, String(bad));
  const r = L.fitted('EXP', { a: 2.5e7, k: -3.21e-6 });
  assert.equal(r.ok, true, r.message);
  assert.equal(r.line, 'y = 2.50 * 10^7 * exp(-(3.21 * 10^-6) * x)');
  const d = F.equation(r.line);
  assert.equal(d.ok, true, d.message);
  same(value(plain(d.tree.expr), { x: 1e5 }), MODELS.EXP.f(1e5, [2.5e7, -3.21e-6], []), 'the powers of ten read back as the same numbers');
});

test('fitted: what cannot be written is refused with one plain sentence, never thrown', () => {
  const est = fitOf('LL4', 'G3.fit4pl.1').estimates;
  const cases = [
    [['nothing', est], 'model'], [['toString', est], 'model'], [[null, est], 'model'], [[MODELS.LL4, est], 'model'],
    [['LL4', null], 'fit'], [['LL4', 12], 'fit'], [['LL4', []], 'fit'],
    [['LL4', { b: 1, c: 2, d: 3 }], 'value'], [['LL4', { ...est, e: NaN }], 'value'], [['LL4', { ...est, c: '3' }], 'value'], [['LL4', { ...est, d: Infinity }], 'value'],
    [['LL4', { b: 1, c: 2, d: 3, ED: 4 }], 'value'],   // a fit with the dose for p percent in place of e is not this line
    [['LL4', est, { digits: 0 }], 'digits'], [['LL4', est, { digits: 2.5 }], 'digits'], [['LL4', est, { digits: 13 }], 'digits'],
    [['LL4', est, { units: '<b>' }], 'units'], [['LL4', est, { y: 'a = b' }], 'name'], [['LL4', est, { x: 'a]' }], 'name'],
  ];
  for (const [args, reason] of cases) {
    const r = L.fitted(...args);
    assert.equal(r.ok, false, JSON.stringify(args).slice(0, 80));
    assert.equal(r.reason, reason, JSON.stringify(args).slice(0, 80));
    assert.ok(typeof r.message === 'string' && /^[A-Z].*\.$/.test(r.message) && !/undefined|\[object/.test(r.message), r.message);
  }
  assert.equal(L.fitted('LL4', est, 'not options').ok, true);
});
