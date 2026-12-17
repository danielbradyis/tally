// Checks the NLS module against the R and SciPy reference cases (refs-rules.json,
// refs-rules-2.json; numbers only) and against constructed exact problems. Run: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { createNls, STATE } from '../nls.mjs';
import { MODELS, edModel } from '../models.mjs';
import { loadDist } from '../boost-dist.mjs';

const here = p => new URL(p, import.meta.url);
const refDir = '../../../docs/research/2026-11-16 R reference values/';
const load = f => JSON.parse(readFileSync(here(refDir + f), 'utf8')).cases;
const byId = (cases, id) => (Array.isArray(cases) ? cases.find(c => c.id === id) : cases[id]);
const rules = load('refs-rules.json'), rules2 = load('refs-rules-2.json');
const la = await loadLinalg(readFileSync(here('../../linalg/pkg/tally_linalg.wasm')));
const { tInv, fInv } = await loadDist();
const nls = createNls({ la, tInv, fInv });

const rel = (got, ref) => Math.abs(got - ref) / Math.max(Math.abs(ref), 1e-300);
function close(got, ref, tol, what) {
  assert.ok(Number.isFinite(got), `${what}: got ${got}`);
  assert.ok(rel(got, ref) <= tol, `${what}: got ${got}, reference ${ref}, relative difference ${rel(got, ref).toExponential(2)} > ${tol}`);
}
// A profile limit against a reference that is a number or the open-limit text.
function limit(got, ref, tol, what) {
  if (typeof ref === 'string') assert.equal(got.state, STATE.OPEN, `${what}: reference is "${ref}", got ${JSON.stringify(got)}`);
  else { assert.equal(got.state, STATE.VALUE, `${what}: ${JSON.stringify(got)}`); close(got.value, ref, tol, what); }
}

// ---- 4PL cases: fly, ryegrass, ryegrass with b < 0 ----
function fourPL(id, xKey, yKey) {
  const c = byId(rules, id), e = c.expect, x = c.inputs[xKey], y = c.inputs[yKey], tol = c.tol.rel, ptol = c.tol['profile.rel'];
  const f = nls.fit('LL4', x, y);
  assert.equal(f.status, 'ok', f.reason);
  assert.equal(f.n, e.n); assert.equal(f.df, e.df);
  close(f.rss, e.rss, tol, 'rss'); close(f.sigma, e.sigma, tol, 'sigma');
  for (const nm of ['b', 'c', 'd', 'e']) {
    close(f.estimates[nm], e[nm], tol, nm); close(f.se[nm], e[nm + '.se'], tol, nm + '.se');
    close(f.wald[nm].lo, e[nm + '.lo'], tol, nm + '.lo'); close(f.wald[nm].hi, e[nm + '.hi'], tol, nm + '.hi');
    close(f.wald[nm].t, e[nm + '.t'], tol, nm + '.t');
  }
  const names = ['b', 'c', 'd', 'e'];
  for (let a = 0; a < 4; a++) for (let b = a; b < 4; b++) close(f.cov[a][b], e['vcov.' + names[a] + names[b]], tol, 'vcov.' + names[a] + names[b]);
  close(Math.log(f.estimates.e), e['logE.est'], tol, 'logE.est'); close(f.wald.e.logSe, e['logE.se'], tol, 'logE.se');
  let cutoff;
  for (const nm of names) {
    const pr = nls.profile(f, nm); cutoff = pr.cutoffRss;
    limit(pr.lo, e[`profile.${nm}.lo`], ptol, `profile.${nm}.lo`); limit(pr.hi, e[`profile.${nm}.hi`], ptol, `profile.${nm}.hi`);
  }
  close(cutoff, e['profile.cutoffRSS'], tol, 'profile.cutoffRSS');
  for (const p of [10, 50, 90]) {
    const d = nls.ed(f, p), k = 'ED' + p;
    assert.equal(d.status, 'ok', d.reason);
    assert.equal(d.countedFrom, e.b > 0 ? 'd' : 'c');
    close(d.estimate, e[k + '.est'], tol, k + '.est'); close(d.se, e[k + '.se'], tol, k + '.se');
    close(d.wald.lo, e[k + '.nat.lo'], tol, k + '.nat.lo'); close(d.wald.hi, e[k + '.nat.hi'], tol, k + '.nat.hi');
    close(d.wald.logLo, e[k + '.log.lo'], tol, k + '.log.lo'); close(d.wald.logHi, e[k + '.log.hi'], tol, k + '.log.hi');
    if (`profile.${k}.lo` in e) { limit(d.profile.lo, e[`profile.${k}.lo`], ptol, `profile.${k}.lo`); limit(d.profile.hi, e[`profile.${k}.hi`], ptol, `profile.${k}.hi`); }
  }
  return { c, f, x, y };
}
test('G3.fit4pl.fly.1: estimates, Gauss-Newton SEs, Wald, ED, profile limits (b upper open)', () => { fourPL('G3.fit4pl.fly.1', 'dose_uM', 'index'); });
test('G3.ryegrass.1: 4PL with ED10 and ED50 profiled by reparameterisation', () => { fourPL('G3.ryegrass.1', 'conc', 'rootl'); });
test('G3.ryegrass.bneg.1: increasing curve, b < 0, p counted from c', () => { fourPL('G3.ryegrass.bneg.1', 'conc', 'rootl'); });

// ---- Deliberate error: the observed-Hessian covariance (drc's), computed here in the test, must fail
// the reference tolerances that the module's Gauss-Newton SEs pass (so the references tell the two apart) ----
function hessianSe(model, th, x, y, s2) {
  const p = th.length, H = Array.from({ length: p }, () => new Array(p).fill(0)), g = new Array(p), gp = new Array(p), gm = new Array(p);
  for (let i = 0; i < x.length; i++) {
    const r = y[i] - model.f(x[i], th, g);
    for (let a = 0; a < p; a++) for (let b = 0; b < p; b++) H[a][b] += g[a] * g[b];
    for (let b = 0; b < p; b++) {
      const h = 1e-5 * Math.max(1, Math.abs(th[b])), tp = th.slice(), tm = th.slice();
      tp[b] += h; tm[b] -= h; model.f(x[i], tp, gp); model.f(x[i], tm, gm);
      for (let a = 0; a < p; a++) H[a][b] -= r * (gp[a] - gm[a]) / (2 * h);
    }
  }
  for (let a = 0; a < p; a++) for (let b = 0; b < a; b++) H[a][b] = H[b][a] = (H[a][b] + H[b][a]) / 2;
  const d = H.map(row => Math.sqrt(Math.abs(row[row.indexOf(Math.max(...row.map(Math.abs)))])) || 1).map((_, a) => Math.sqrt(Math.abs(H[a][a])));
  const Hs = H.map((row, a) => row.map((v, b) => v / (d[a] * d[b])));
  return d.map((_, a) => {
    const unit = new Array(p).fill(0); unit[a] = 1;
    return Math.sqrt(s2 * la.lstsq(Hs, unit).coefficients[a]) / d[a];
  });
}
for (const [id, xk, yk] of [['G3.fit4pl.fly.1', 'dose_uM', 'index'], ['G3.ryegrass.1', 'conc', 'rootl'], ['G3.ryegrass.bneg.1', 'conc', 'rootl']]) {
  test(`deliberate error, ${id}: a Hessian covariance (test helper) fails the reference the module passes`, () => {
    const c = byId(rules, id), e = c.expect, x = c.inputs[xk], y = c.inputs[yk];
    const f = nls.fit('LL4', x, y), th = ['b', 'c', 'd', 'e'].map(n => f.estimates[n]);
    const se = hessianSe(MODELS.LL4, th, x, y, f.rss / f.df);
    ['b', 'c', 'd', 'e'].forEach((nm, k) => {
      assert.ok(rel(se[k], e[nm + '.se']) > 1e-3, `${nm}: the Hessian SE ${se[k]} would pass against ${e[nm + '.se']}`);
      close(se[k], c.info['drc.se.' + nm], c.tol['info.rel'], `Hessian SE of ${nm} against drc (information)`);
    });
  });
}

// ---- Michaelis-Menten and the open limits ----
function twoParam(id, model, xk, yk, names) {
  const c = rules2[id], py = c.python, r = c.r, x = c.input[xk], y = c.input[yk];
  const f = nls.fit(model, x, y);
  assert.equal(f.status, 'ok', f.reason);
  assert.equal(f.n, py.n); assert.equal(f.df, py.df);
  close(f.rss, py.rss, 1e-5, 'rss'); close(f.sigma, py.sigma, 1e-5, 'sigma');
  for (const nm of names) {
    close(f.estimates[nm], py[nm], 1e-5, nm); close(f.se[nm], py[nm + '.se'], 1e-5, nm + '.se');
    close(f.wald[nm].lo, py[nm + '.wald.lo'], 1e-5, nm + '.wald.lo'); close(f.wald[nm].hi, py[nm + '.wald.hi'], 1e-5, nm + '.wald.hi');
    const pr = nls.profile(f, nm);
    close(pr.cutoffRss, py['profile.cutoffRSS'], 1e-5, 'cutoff');
    for (const s of ['lo', 'hi']) {
      limit(pr[s], py[`${nm}.${s}`], 1e-5, `${nm}.${s} (SciPy profile)`);
      limit(pr[s], r[`direct.${nm}.${s}`], 1e-6, `${nm}.${s} (R refit and root)`);
    }
  }
}
test('G3.puromycin.profile.1: Michaelis-Menten, profile limits against SciPy and R', () => twoParam('G3.puromycin.profile.1', 'MM', 'conc', 'rate', ['Vm', 'K']));
test('G3.bod.open.1: A upper and k lower are not bounded by the data; A lower and k upper are found', () => twoParam('G3.bod.open.1', 'RISE', 'time', 'demand', ['A', 'k']));

// ---- Analytic derivatives against 4th-order central differences ----
test('nls.jacobian: every model, 20 random points, analytic against numerical derivatives (1e-8)', () => {
  let seed = 12345;
  const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  const list = { ...MODELS, ED10: edModel(MODELS.LL4, 10), ED90of3: edModel(MODELS.LL3, 90), ED10of5: edModel(MODELS.LL5, 10), ED75of5: edModel(MODELS.LL5, 75) };
  for (const [name, m] of Object.entries(list)) for (let k = 0; k < 20; k++) {
    const th = m.names.map(nm => (m.positive.includes(nm) ? 0.3 + 3 * rnd() : (rnd() < 0.5 ? -1 : 1) * (0.4 + 2 * rnd())));
    const x = 0.2 + 4 * rnd(), g = new Array(th.length), junk = new Array(th.length);
    m.f(x, th, g);
    const scale = Math.max(...g.map(Math.abs), 1e-3);
    th.forEach((v, j) => {
      const at = d => { const t = th.slice(); t[j] += d; return m.f(x, t, junk); };
      const h = 2e-3 * Math.abs(v), d1 = (at(h) - at(-h)) / (2 * h), d2 = (at(h / 2) - at(-h / 2)) / h;
      const num = (4 * d2 - d1) / 3;
      assert.ok(Math.abs(num - g[j]) <= 1e-8 * scale, `${name}, d/d${m.names[j]} at ${JSON.stringify(th)}, x ${x}: analytic ${g[j]}, numerical ${num}`);
    });
  }
});

// ---- Constructed exact problems: every model recovers known parameters from its own starts ----
const xs = [0, 0.1, 0.3, 1, 3, 10, 30, 100, 0.2, 0.6, 2, 6, 20, 60];
const exact = {
  LL4: { b: 1.4, c: 2, d: 90, e: 4.5 }, LL3: { b: -1.2, d: 50, e: 7 }, LL5: { b: 1.7, c: 5, d: 80, e: 3, f: 0.6 },
  MM: { Vm: 200, K: 6 }, EXP: { a: 12, k: -0.04 }, EXP3: { a: 30, k: -0.07, c: 4 }, RISE: { A: 40, k: 0.05 }, GOMPERTZ: { A: 9, k: 0.08, m: 25 },
};
for (const [name, truth] of Object.entries(exact)) {
  test(`exact data, ${name}: parameters recovered to 1e-7 from the model's own starting sets`, () => {
    const m = MODELS[name], th = m.names.map(n => truth[n]), g = [];
    const y = xs.map(x => m.f(x, th, g));
    const f = nls.fit(name, xs, y);
    assert.equal(f.status, 'ok', f.reason);
    for (const n of m.names) close(f.estimates[n], truth[n], 1e-7, n);
  });
}
test('both slope signs: a rising 4PL comes back with b < 0 and c < d', () => {
  const th = [-2, 1, 9, 3], g = [], y = xs.map(x => MODELS.LL4.f(x, th, g) + 0.05 * Math.sin(7 * x));
  const f = nls.fit('LL4', xs, y);
  assert.equal(f.status, 'ok'); assert.ok(f.estimates.b < 0 && f.estimates.c < f.estimates.d);
});

// ---- Weights, fixed parameters, bounds, multi-start, failure states ----
const pur = rules2['G3.puromycin.profile.1'].input;
test('weights: a weight of 2 equals the row entered twice', () => {
  const w = pur.conc.map((_, i) => (i % 3 === 0 ? 2 : 1));
  const x2 = [], y2 = [];
  pur.conc.forEach((v, i) => { for (let k = 0; k < w[i]; k++) { x2.push(v); y2.push(pur.rate[i]); } });
  const a = nls.fit('MM', pur.conc, pur.rate, { weights: w }), b = nls.fit('MM', x2, y2);
  close(a.rss, b.rss, 1e-9, 'rss'); close(a.estimates.Vm, b.estimates.Vm, 1e-9, 'Vm'); close(a.estimates.K, b.estimates.K, 1e-9, 'K');
  close(a.se.K * Math.sqrt(a.df / b.df), b.se.K, 1e-8, 'SE up to the degrees of freedom');
  assert.equal(nls.fit('MM', pur.conc, pur.rate, { weights: w.map(() => -1) }).reason, 'badWeights');
});
test('fixed parameter: 4PL with c fixed at 0 equals 3PL', () => {
  const c = byId(rules, 'G3.ryegrass.1'), x = c.inputs.conc, y = c.inputs.rootl;
  const a = nls.fit('LL4', x, y, { fixed: { c: 0 } }), b = nls.fit('LL3', x, y);
  assert.equal(a.p, 3); close(a.rss, b.rss, 1e-9, 'rss'); close(a.estimates.e, b.estimates.e, 1e-8, 'e'); close(a.se.b, b.se.b, 1e-7, 'se b');
});
test('bounds by transformation: a slack range changes nothing; a binding one keeps the estimate inside', () => {
  const free = nls.fit('MM', pur.conc, pur.rate);
  const slack = nls.fit('MM', pur.conc, pur.rate, { bounds: { Vm: { lower: 100, upper: 400 }, K: { upper: 1 } } });
  close(slack.estimates.Vm, free.estimates.Vm, 1e-8, 'Vm'); close(slack.se.K, free.se.K, 1e-7, 'se K');
  const tight = nls.fit('MM', pur.conc, pur.rate, { bounds: { Vm: { upper: 200 } } });
  if (tight.status === 'ok') assert.ok(tight.estimates.Vm < 200 && tight.rss > free.rss);
  else assert.ok(typeof tight.reason === 'string');
  assert.equal(nls.fit('MM', pur.conc, pur.rate, { starts: [{ Vm: 500, K: 0.1 }], bounds: { Vm: { upper: 200 } } }).status, 'failed');
});
test('multi-start: supplied sets are all run, the lowest RSS wins, bad sets are reported', () => {
  const f = nls.fit('MM', pur.conc, pur.rate, { starts: [{ Vm: 1, K: 50 }, { Vm: NaN, K: 1 }, { Vm: 300, K: 0.01 }] });
  assert.equal(f.status, 'ok'); assert.equal(f.runs.length, 3); assert.equal(f.runs[1].reason, 'badStart');
  close(f.estimates.K, rules2['G3.puromycin.profile.1'].python.K, 1e-6, 'K');
});
test('failures show no estimate, only the reason', () => {
  assert.equal(nls.fit('nope', [1, 2], [1, 2]).reason, 'unknownModel');
  assert.equal(nls.fit('constructor', [1, 2], [1, 2]).reason, 'unknownModel');
  assert.equal(nls.fit({ names: ['a'], positive: [], dose: [], f: () => 1, starts: () => [{ a: 1 }] }, [1, 2], [1, 2]).reason, 'unknownModel');
  assert.equal(nls.fit('MM', [1, 2, NaN], [1, 2, 3]).reason, 'badData');
  const flat = nls.fit('LL4', [1, 2, 3, 4, 5, 6], [5, 5, 5, 5, 5, 5]);
  assert.equal(flat.status, 'failed'); assert.ok(!('estimates' in flat));
  const small = nls.fit('LL4', [1, 2, 3], [1, 2, 3]);
  assert.equal(small.status, 'failed'); assert.equal(small.reason, 'noResidualDf');
  assert.equal(nls.fit('LL4', [-1, 2, 3, 4, 5, 6], [1, 2, 3, 4, 5, 6]).reason, 'badData');
  const none = nls.profile(flat, 'e');
  assert.equal(none.lo.state, STATE.NOT_COMPUTED); assert.equal(none.hi.state, STATE.NOT_COMPUTED);
  assert.equal(nls.ed(nls.fit('MM', pur.conc, pur.rate), 50).reason, 'notAvailable');
});
test('hostile input fails safely', () => {
  const ok = nls.fit('MM', pur.conc, pur.rate);
  for (const nm of ['constructor', '__proto__', 'toString', 'nope', 5, null]) assert.equal(nls.profile(ok, nm).lo.state, STATE.NOT_COMPUTED);
  for (const o of [{ fixed: 'Vm' }, { fixed: { constructor: 1 } }, { fixed: { Vm: '3' } }, { starts: [null] }, { starts: 7 }, { starts: [, {}] }, { control: 3 }, { control: { lambda0: -1 } }, { control: { maxIter: 'x' } }, { control: { nope: 1 } }, 'x'])
    assert.equal(nls.fit('MM', pur.conc, pur.rate, o).reason, 'badOptions', JSON.stringify(o));
  for (const b of [{ K: { lower: '0' } }, { K: { upper: NaN } }, { K: { lower: 2, upper: 1 } }, { nope: {} }, { K: 3 }, []])
    assert.equal(nls.fit('MM', pur.conc, pur.rate, { bounds: b }).reason, 'badBounds', JSON.stringify(b));
  assert.equal(nls.fit('MM', pur.conc, pur.rate, { starts: [{ __proto__: { Vm: 200, K: 0.1 } }] }).status, 'failed');
  assert.equal(nls.profile({ status: 'ok', se: { e: 1 } }, 'e').lo.state, STATE.NOT_COMPUTED);
  for (const o of [{ control: { lambda0: -1 } }, { control: { lambda0: NaN } }, { control: 5 }, { control: { nope: 1 } }, { level: 2 }, { level: 'x' }])
    assert.equal(nls.profile(ok, 'K', o).hi.state, STATE.NOT_COMPUTED, JSON.stringify(o));
  assert.equal(nls.profile(ok, 'K', { control: { maxIter: 300 }, level: 0.9 }).hi.state, STATE.VALUE);
  assert.equal(nls.ed(ok, 50, { control: { lambda0: -1 } }).status, 'failed');
  const c = byId(rules, 'G3.ryegrass.1');
  assert.equal(nls.ed(nls.fit('LL4', c.inputs.conc, c.inputs.rootl, { bounds: { e: { upper: 50 } } }), 50).reason, 'notAvailable');
});
test('large data: 200,000 rows fit from the self-starts without overflowing the stack', () => {
  const n = 200000, x = Array.from({ length: n }, (_, i) => 0.01 + (i % 500) / 50), g = [];
  const y = x.map((v, i) => MODELS.MM.f(v, [100, 2], g) + Math.sin(i));
  const f = nls.fit('MM', x, y);
  assert.equal(f.status, 'ok'); assert.ok(Math.abs(f.estimates.Vm - 100) < 1);
  assert.equal(nls.profile(f, 'K').lo.state, STATE.VALUE);
});
test('validated flag: reference-checked models and self-only models are told apart', () => {
  assert.equal(nls.fit('MM', pur.conc, pur.rate).validated, 'reference');
  const g = [], y = xs.map(x => MODELS.GOMPERTZ.f(x, [9, 0.08, 25], g) + 0.01 * Math.cos(x));
  assert.equal(nls.fit('GOMPERTZ', xs, y).validated, 'reference'); // wired to G3.gompertz.1 below
  assert.equal(nls.fit('LL5', xs, xs.map(x => MODELS.LL5.f(x, [1.7, 5, 80, 3, 0.6], [])), {}).validated, 'reference'); // G3.fit5pl.2
});

// ---- refs-nls.json: every "ok" case at its stored tolerance (R nls, SciPy; simulated data for the models
// with no published answer). b.lo etc. are profile limits (profile.rel); everything else is rel. ----
const refsNls = load('refs-nls.json').filter(c => c.status === 'ok');
const MODEL_OF = { 'G3.fit4pl.1': 'LL4', 'G3.fit5pl.1': 'LL5', 'G3.ll3.1': 'LL3', 'G3.ll5.edp.1': 'LL5', 'G3.expdecay.1': 'EXP', 'G3.expgrowth.1': 'EXP', 'G3.exp3.1': 'EXP3', 'G3.rise.1': 'RISE', 'G3.gompertz.1': 'GOMPERTZ' };
// G3.fit5pl.1 is superseded by G3.fit5pl.2 (refs-nls-5pl-rebuilt.json): it is a local minimum, the least-squares
// answer on the b > 0 branch only. It stays as the expected answer when the slope is bounded to b > 0, run
// from the self-starts and from the case's own starts (decision of 18 November 2026, QUESTIONS.md).
const B_POS = { b: { lower: 0 } };
const runs = [];
for (const c of refsNls) {
  if (c.id !== 'G3.fit5pl.1') { runs.push([c, null, ' (self-starts)', {}]); continue; }
  runs.push([c, null, ' (self-starts, slope bounded to b > 0)', { bounds: B_POS }]);
  runs.push([c, c.inputs.starts.map(s => Object.fromEntries(MODELS.LL5.names.map((n, i) => [n, s[i]]))), ' (its own starts, b > 0)', { bounds: B_POS }]);
}
for (const [c, starts, label, extra] of runs) test(`${c.id}${label}: ${MODEL_OF[c.id]} against refs-nls.json (rel ${c.tol.rel}, profile ${c.tol['profile.rel']})`, () => {
  const e = c.expect, tol = c.tol.rel, ptol = c.tol['profile.rel'], mname = MODEL_OF[c.id], names = MODELS[mname].names;
  const f = nls.fit(mname, c.inputs.x, c.inputs.y, { ...(starts ? { starts } : {}), ...extra });
  assert.equal(f.status, 'ok', f.reason);
  assert.equal(f.n, e.n); assert.equal(f.df, e.df);
  close(f.rss, e.rss, tol, 'rss'); close(f.sigma, e.sigma, tol, 'sigma');
  names.forEach((nm, a) => {
    close(f.estimates[nm], e[nm], tol, nm); close(f.se[nm], e[nm + '.se'], tol, nm + '.se');
    for (let b = a; b < names.length; b++) close(f.cov[a][b], e['vcov.' + nm + names[b]], tol, 'vcov.' + nm + names[b]);
    const pr = nls.profile(f, nm);
    close(pr.lo.value, e[nm + '.lo'], ptol, nm + '.lo (profile)'); close(pr.hi.value, e[nm + '.hi'], ptol, nm + '.hi (profile)');
  });
  if ('absIC50' in e) { // absolute x where the response is 50; LL4 has f = 1
    const p = f.estimates, z = mname === 'LL5' ? p.f : 1;
    close(p.e * (((50 - p.c) / (p.d - p.c)) ** (-1 / z) - 1) ** (1 / p.b), e.absIC50, tol, 'absIC50');
  }
  for (const k of [10, 50, 90]) if (`ED${k}` in e && (mname === 'LL3' || mname === 'LL5')) {
    const d = nls.ed(f, k);
    assert.equal(d.status, 'ok', d.reason);
    close(d.estimate, e[`ED${k}`], tol, `ED${k}`); close(d.se, e[`ED${k}.se`], tol, `ED${k}.se`);
    close(d.profile.lo.value, e[`ED${k}.lo`], ptol, `ED${k}.lo`); close(d.profile.hi.value, e[`ED${k}.hi`], ptol, `ED${k}.hi`);
  }
});

// ---- G3.fit5pl.2 (refs-nls-5pl-rebuilt.json): the rebuilt 5PL case. Several minima: the least-squares answer
// (b < 0) is reported, the b > 0 minimum is the alternative, inside the 95% region, so the region has two
// pieces and each piece is profiled with the cutoff from the lowest RSS. ----
const r5 = load('refs-nls-5pl-rebuilt.json').find(c => c.id === 'G3.fit5pl.2');
const N5 = MODELS.LL5.names;
for (const [label, opts] of [['self-starts', {}], ['its own starts', { starts: r5.inputs.starts.map(s => Object.fromEntries(N5.map((n, i) => [n, s[i]]))) }]])
  test(`G3.fit5pl.2 (${label}): global minimum, alternative and both pieces of the region (rel ${r5.tol.rel}, alternative ${r5.tol['alternative.rel']})`, () => {
    const e = r5.expect, a = e.alternative, tol = r5.tol.rel, ptol = r5.tol['profile.rel'];
    const f = nls.fit('LL5', r5.inputs.x, r5.inputs.y, opts);
    assert.equal(f.status, 'ok', f.reason); assert.equal(f.validated, 'reference');
    assert.equal(f.n, e.n); assert.equal(f.df, e.df);
    close(f.rss, e.rss, tol, 'rss'); close(f.sigma, e.sigma, tol, 'sigma');
    assert.equal(f.caution, 'severalMinima');
    N5.forEach((nm, i) => {
      close(f.estimates[nm], e[nm], tol, nm); close(f.se[nm], e[nm + '.se'], tol, nm + '.se');
      for (let j = i; j < 5; j++) close(f.cov[i][j], e['vcov.' + nm + N5[j]], tol, 'vcov.' + nm + N5[j]);
      const pr = nls.profile(f, nm);
      assert.equal(pr.otherPiece, true); close(pr.cutoffRss, e.cutoffRss, 1e-9, 'cutoff');
      close(pr.lo.value, e[nm + '.lo'], ptol, nm + '.lo'); close(pr.hi.value, e[nm + '.hi'], ptol, nm + '.hi');
    });
    const p = f.estimates;
    close(p.e * (((50 - p.c) / (p.d - p.c)) ** (-1 / p.f) - 1) ** (1 / p.b), e.absIC50, tol, 'absIC50');
    const A = f.alternative;
    assert.equal(A.status, 'ok', A.reason); assert.equal(A.indistinguishable, a.indistinguishable);
    close(A.rss, a.rss, tol, 'alt rss'); close(A.deltaRss, a.deltaRss, 1e-4, 'alt deltaRss'); close(A.rssMin, e.rss, tol, 'alt rssMin');
    N5.forEach(nm => {
      close(A.estimates[nm], a[nm], r5.tol['alternative.rel'], 'alt ' + nm); close(A.se[nm], a[nm + '.se'], r5.tol['alternative.rel'], 'alt ' + nm + '.se');
      const pr = nls.profile(A, nm);
      assert.equal(pr.otherPiece, true); close(pr.cutoffRss, e.cutoffRss, 1e-9, 'alt cutoff');
      close(pr.lo.value, a[nm + '.lo'], ptol, 'alt ' + nm + '.lo'); close(pr.hi.value, a[nm + '.hi'], ptol, 'alt ' + nm + '.hi');
    });
  });
test('several minima: no alternative when every run ends at one minimum; an alternative outside the region is not a piece', () => {
  const f = nls.fit('LL4', xs, xs.map(x => MODELS.LL4.f(x, [1.2, 2, 90, 4], []) + 0.3 * Math.sin(3 * x)));
  assert.equal(f.status, 'ok'); assert.equal(f.caution, null); assert.equal(f.alternative, undefined);
  assert.equal(nls.profile(f, 'b').otherPiece, false);
  // At level 0.5 the cutoff is 47.93 (1 + F(0.5; 1, 31)/31) = 48.6 < 51.08: the alternative is distinguishable.
  const g = nls.fit('LL5', r5.inputs.x, r5.inputs.y, { level: 0.5 });
  assert.equal(g.alternative.indistinguishable, false);
  assert.equal(nls.profile(g, 'b').otherPiece, false);
  const pa = nls.profile(g.alternative, 'b');
  assert.equal(pa.lo.state, STATE.NOT_COMPUTED); assert.equal(pa.otherPiece, false);
  // A forged rssMin above the fit's own RSS, or not a number, is ignored.
  const h = nls.fit('LL5', r5.inputs.x, r5.inputs.y);
  for (const bad of [1e9, -1, NaN, '1']) {
    const forged = Object.create(Object.getPrototypeOf(h.alternative));
    Object.defineProperties(forged, Object.getOwnPropertyDescriptors(h.alternative)); forged.rssMin = bad;
    const pr = nls.profile(forged, 'f');
    close(pr.cutoffRss, h.alternative.rss * (1 + fInv(0.95, 1, 31) / 31), 1e-12, 'forged cutoff');
  }
});

// ---- Identifiability (statistics manager, 19 Nov): runaway or singular fits are never 'ok' or 'reference' ----
test('notIdentifiable: a near-singular fit is status boundary (kept for display), never reference; ed and profile refuse it', () => {
  let s = 11; const r = () => ((s = (s * 69069 + 1) % 4294967296) / 4294967296 - 0.5);
  const xs = [1, 2, 3, 4, 5, 6, 8, 10, 1, 2, 3, 4, 5, 6, 8, 10];
  const y = xs.map(v => 5 + 95 / (1 + (v / 5e4)) + 0.5 * r());     // LL3 with e far beyond the doses
  const f = nls.fit('LL3', xs, y);
  assert.equal(f.status, 'boundary'); assert.equal(f.reason, 'notIdentifiable'); assert.equal(f.identifiability.kind, 'singular');
  assert.ok(f.identifiability.vif > 1e10); assert.equal(f.validated, 'selfOnly');
  assert.ok(Number.isFinite(f.estimates.e) && Number.isFinite(f.se.e));
  assert.equal(nls.ed(f, 50).reason, 'notIdentifiable');
  assert.equal(nls.profile(f, 'e').lo.state, STATE.NOT_COMPUTED);
  const flat = nls.fit('LL4', xs, xs.map(() => 50 + r()));
  assert.equal(flat.status === 'ok', false, 'a flat response is not an ok 4PL fit');
});
test('notIdentifiable: a dose parameter beyond 3 decades of the doses is runaway', () => {
  const xs = [1, 2, 4, 8, 16, 32, 64], y = xs.map((v, i) => 100 / (1 + (v / 1e5) ** 0.8) + (i % 2 ? 1e-3 : -1e-3));
  const f = nls.fit('LL4', xs, y, { fixed: { c: 0, d: 100 }, starts: [{ b: 0.8, e: 1e5 }] });   // e near 1e5, doses up to 64
  assert.equal(f.status, 'boundary'); assert.equal(f.identifiability.kind, 'runaway'); assert.deepEqual(f.identifiability.parameters, ['e']);
  assert.equal(f.validated, 'selfOnly');
});
test('validated: weighted, fixed-parameter and binding-bound fits are selfOnly; a slack bound stays reference', () => {
  const ok = nls.fit('MM', pur.conc, pur.rate);
  assert.equal(ok.validated, 'reference');
  assert.equal(nls.fit('MM', pur.conc, pur.rate, { weights: pur.conc.map(() => 2) }).validated, 'selfOnly');
  assert.equal(nls.fit('MM', pur.conc, pur.rate, { fixed: { K: ok.estimates.K } }).validated, 'selfOnly');
  assert.equal(nls.fit('MM', pur.conc, pur.rate, { bounds: { K: { upper: 0.03 } }, starts: [{ Vm: 200, K: 0.02 }] }).validated, 'selfOnly');   // binds (K about 0.058)
  assert.equal(nls.fit('MM', pur.conc, pur.rate, { bounds: { K: { upper: 10 } } }).validated, 'reference');   // slack
});
test('review round 2: an extrapolated EDp is reported (extrapolated: true), not refused; molar doses with a slack bound stay reference; a bound on b is honoured', () => {
  let s = 5; const r = () => ((s = (s * 69069 + 1) % 4294967296) / 4294967296 - 0.5);
  const xs = [1, 2, 4, 8, 16, 32, 64, 128].flatMap(v => [v, v, v]);
  const y = xs.map(v => 10 + 90 / (1 + (v / 16) ** 0.5) + 2 * r());
  const f = nls.fit('LL4', xs, y);
  assert.equal(f.status, 'ok', f.reason);
  const e99 = nls.ed(f, 99), e1 = nls.ed(f, 1), e50 = nls.ed(f, 50);
  assert.equal(e99.status, 'ok', e99.reason); assert.equal(e99.extrapolated, true); assert.ok(e99.estimate > 128);
  assert.equal(e1.status, 'ok', e1.reason); assert.equal(e1.extrapolated, true);
  assert.equal(e50.extrapolated, false);
  const xm = xs.map(v => v * 1e-9);
  const fm = nls.fit('LL4', xm, y), fmb = nls.fit('LL4', xm, y, { bounds: { e: { lower: 0 } } });
  assert.equal(fm.validated, 'reference'); assert.equal(fmb.validated, 'reference');
  const fb = nls.fit('LL4', xs, y, { bounds: { b: { upper: 0.5 } }, starts: [{ b: 0.3, c: 100, d: 10, e: 16 }] });
  assert.ok(fb.status !== 'ok' || fb.estimates.b <= 0.5, `b ${fb.estimates && fb.estimates.b} breaks the bound`);
});
