// Batch 4 (24 Nov 2026). Part 1 (step 0, written before any new code): how the existing fitter reports convergence,
// failed starts and a model that is not in MODELS (a model with a kink can only enter through MODELS).
// Part 2 (step 5): the linear-plateau and quadratic-plateau models against R 4.3.3 stats::nls (refs-batch4.json,
// copied from tally/docs/jobs/batch4/refs-batch4.json, cases 10.17.plateau.*). Run: node --test engine/nls/test/batch4.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { createNls } from '../nls.mjs';
import { MODELS, PLATEAU, plateauProfile } from '../models.mjs';
import { loadDist } from '../boost-dist.mjs';

const here = p => new URL(p, import.meta.url);
const REF = new Map(JSON.parse(readFileSync(here('./refs-batch4.json'), 'utf8')).cases.map(c => [c.id, c]));
const la = await loadLinalg(readFileSync(here('../../linalg/pkg/tally_linalg.wasm')));
const { tInv, fInv } = await loadDist();
const nls = createNls({ la, tInv, fInv });
const rel = (got, ref) => Math.abs(got - ref) / Math.max(Math.abs(ref), 1e-300);
function close(got, ref, tol, what) {
  assert.ok(Number.isFinite(got), `${what}: got ${got}`);
  assert.ok(rel(got, ref) <= tol, `${what}: got ${got}, reference ${ref}, relative difference ${rel(got, ref).toExponential(2)} > ${tol}`);
}

// ---------------------------------------------------------------- part 1: the existing fitter
test('existing fitter: every start is reported (ok, reason, rss, iterations) and the lowest RSS is the answer', () => {
  const x = [0, 1, 2, 3, 4, 5, 6, 8, 10, 12], y = x.map((v, i) => 2 + 5 * Math.exp(-0.4 * v) + 0.05 * Math.sin(7 * i));
  const f = nls.fit('EXP3', x, y);
  assert.equal(f.status, 'ok', f.reason); assert.ok(f.runs.length >= 1);
  for (const r of f.runs) { assert.equal(typeof r.ok, 'boolean'); if (r.ok) { assert.ok(Number.isFinite(r.rss)); assert.ok(r.rss >= f.rss * (1 - 1e-12)); assert.ok(Number.isInteger(r.iterations)); } else assert.equal(typeof r.reason, 'string'); }
  assert.ok(Number.isInteger(f.iterations) && f.iterations > 0);
  // one iteration allowed: the failure is named, never a half-fitted answer
  const g = nls.fit('EXP3', x, y, { control: { maxIter: 1 } });
  assert.equal(g.status, 'failed'); assert.equal(g.reason, 'notConverged'); assert.equal(g.estimates, undefined);
  // a start that is not a number is reported as a bad start
  const h = nls.fit('EXP3', x, y, { starts: [{ a: 5, k: NaN, c: 2 }] });
  assert.equal(h.status, 'failed'); assert.equal(h.runs[0].reason, 'badStart');
});

test('existing fitter: a model object that is not in MODELS is refused (unknownModel), so a kinked model must be a MODELS entry', () => {
  const kink = { names: ['a', 'b', 'c'], positive: [], dose: [], f(x, [a, b, c], g) { const t = Math.min(x, c); g[0] = 1; g[1] = t; g[2] = x < c ? 0 : b; return a + b * t; }, starts: () => [{ a: 0, b: 1, c: 2 }] };
  const f = nls.fit(kink, [0, 1, 2, 3, 4, 5], [0, 1, 2, 2, 2, 2.1]);
  assert.deepEqual(f, { status: 'failed', reason: 'unknownModel' });
  assert.equal(nls.fit('NOT_A_MODEL', [1, 2, 3], [1, 2, 3]).reason, 'unknownModel');
});

// ---------------------------------------------------------------- part 2: the plateau models
const PL = [...REF.values()].filter(c => c.fn === 'plateauFits');
const KEYS = [['LINPLAT', 'linearPlateau', 'linear', 'profileLinearPlateau'], ['QUADPLAT', 'quadraticPlateau', 'quadratic', 'profileQuadraticPlateau']];
const aicOf = f => f.n * (Math.log(2 * Math.PI) + Math.log(f.rss / f.n) + 1) + 2 * (f.p + 1);

for (const c of PL) for (const [name, key, , profKey] of KEYS) if (c.expect[key].converged && !c.expect[profKey].joinBeyondLargestX) test(`${c.id} ${name}: estimates, SEs, sigma, RSS and AIC as R nls; the same as R's profile route`, () => {
  const e = c.expect[key], f = nls.fit(name, c.args.x, c.args.y, { level: c.args.conf });
  assert.equal(f.status, 'ok', f.reason); assert.equal(f.validated, 'reference'); assert.equal(f.n, e.n); assert.equal(f.df, e.df); assert.equal(f.caution, null);
  // R's quadratic-plateau fit stops at its 1e-6 criterion (REFS-NOTES: a tighter one stalls), so its estimates carry about
  // 1e-6 of slack; the engine's RSS is never above R's
  const tol = name === 'QUADPLAT' ? 2e-6 : 1e-6;
  for (const k of Object.keys(e.estimates)) { close(f.estimates[k], e.estimates[k], tol, k); close(f.se[k], e.se[k], tol, 'se ' + k); close(f.wald[k].lo, e.ci95[k].lower, tol, 'lower ' + k); close(f.wald[k].hi, e.ci95[k].upper, tol, 'upper ' + k); }
  close(f.rss, e.rss, 1e-9, 'rss'); assert.ok(f.rss <= e.rss * (1 + 1e-12), 'RSS not above R'); close(f.sigma, e.sigma, 1e-9, 'sigma');
  const info = nls.information(f); close(info.aic, e.aic, 1e-9, 'AIC'); close(info.bic, e.bic, 1e-9, 'BIC'); close(info.logLik, e.logLik, 1e-9, 'logLik'); close(aicOf(f), e.aic, 1e-9, 'AIC formula');
  // R's second route (profile least squares over the join point, asserted there to 1e-5)
  const p = c.expect[profKey]; close(f.rss, p.rss, 1e-9, 'profile rss'); close(f.estimates.a, p.a, 1e-5, 'profile a'); close(f.estimates.b, p.b, 1e-5, 'profile b');
  close(name === 'LINPLAT' ? f.estimates.c : -f.estimates.b / (2 * f.estimates.q), p.c, 1e-5, 'profile join');
  // a stationary point: the gradient of the RSS is 0 in every parameter
  const g = [], grad = [0, 0, 0];
  for (let i = 0; i < f.n; i++) { const r = c.args.y[i] - PLATEAU[name].f(c.args.x[i], f.theta, g); for (let j = 0; j < 3; j++) grad[j] += -2 * r * g[j]; }
  const size = [1, 100, name === 'LINPLAT' ? Math.abs(f.estimates.b) : 1e4];
  grad.forEach((v, j) => assert.ok(Math.abs(v) <= 1e-6 * f.rss * size[j], `gradient ${j}: ${v}`));
});

for (const c of PL) for (const [name, key] of KEYS) test(`${c.id} ${name}: never above the RSS R reached from its analyst and rough starts (a single start can end in a worse fit)`, () => {
  const f = nls.fit(name, c.args.x, c.args.y);
  for (const k of [key + 'AnalystStart', key + 'RoughStart']) {
    const o = c.expect[k] && c.expect[k].result;
    if (o && o.converged && f.status === 'ok') assert.ok(f.rss <= o.rss * (1 + 1e-9), `${k}: ${f.rss} vs ${o.rss}`);
  }
});
test('10.17.plateau.clear: R from a rough start ends at join 60.2 with a higher RSS and no warning; the engine starts from the best join point', () => {
  const c = REF.get('10.17.plateau.clear'), rough = c.expect.linearPlateauRoughStart.result, f = nls.fit('LINPLAT', c.args.x, c.args.y);
  assert.ok(rough.rss > c.expect.linearPlateau.rss * 1.1); close(f.estimates.c, c.expect.linearPlateau.estimates.c, 1e-6, 'join'); assert.ok(f.rss < rough.rss);
  // that other end point is a true local minimum of the sum of squares (one per gap between measured x): the profile's choice is the lower one
  const p = plateauProfile('linear', c.args.x, c.args.y); assert.equal(p.status, 'ok'); close(p.rss, c.expect.profileLinearPlateau.rss, 1e-9, 'profile rss'); close(p.c, c.expect.profileLinearPlateau.c, 1e-6, 'profile join');
});

test('no plateau in the data: refused with the reason, never a fit (R: an error, or estimates with the join beyond the data)', () => {
  const np = REF.get('10.17.plateau.noplateau'), al = REF.get('10.17.plateau.alllow');
  const q = nls.fit('QUADPLAT', np.args.x, np.args.y);
  assert.equal(q.status, 'failed'); assert.equal(q.reason, 'noPlateau'); assert.equal(q.estimates, undefined);
  // the join point R reports there (131.6, beyond the largest dose 100) is the turning point of the plain quadratic
  close(q.detail.joinPoint, np.expect.quadraticPlateau.derived.joinPoint.estimate, 1e-6, 'join beyond the data'); close(q.detail.joinPoint, np.expect.quadratic.optimumX, 1e-9, 'plain quadratic optimum');
  assert.equal(np.expect.profileQuadraticPlateau.joinBeyondLargestX, true);
  for (const name of ['LINPLAT', 'QUADPLAT']) { const f = nls.fit(name, al.args.x, al.args.y); assert.equal(f.status, 'failed'); assert.equal(f.reason, 'noPlateau', name); assert.equal(al.expect[name === 'LINPLAT' ? 'linearPlateau' : 'quadraticPlateau'].converged, false); }
  // exact straight line, a flat line, a curve that still bends upward
  const x = [0, 0, 1, 1, 2, 2, 3, 3, 4, 4];
  for (const y of [x.map(v => 2 + 3 * v), x.map(() => 5), x.map(v => v * v), x.map((v, i) => 1 + 2 * v + 0.01 * (i % 2))]) for (const name of ['LINPLAT', 'QUADPLAT']) {
    const f = nls.fit(name, x, y); assert.equal(f.status, 'failed', name + ' ' + y); assert.equal(f.reason, 'noPlateau', name + ' ' + y);
  }
  // fewer than 3 different x
  assert.equal(nls.fit('LINPLAT', [0, 0, 1, 1, 1], [1, 2, 3, 4, 5]).reason, 'tooFewLevels'); assert.equal(nls.fit('QUADPLAT', [0, 1, 1], [1, 2, 3]).reason, 'tooFewLevels');
});

test('linear plateau with the best join exactly on a measured x: refused (joinAtMeasuredX), the corner checked by a fine scan', () => {
  // the line through the two lowest levels meets the plateau exactly at x = 2
  const x = [0, 0, 1, 1, 2, 2, 3, 3, 4, 4], y = [0.1, -0.1, 1.05, 0.95, 2.1, 1.9, 2.05, 1.95, 2.02, 1.98];
  const f = nls.fit('LINPLAT', x, y);
  assert.equal(f.status, 'failed'); assert.equal(f.reason, 'joinAtMeasuredX'); assert.equal(f.detail.joinPoint, 2);
  // brute force: the profile RSS over a fine grid of join points is lowest at 2
  const rssAt = c => { const u = x.map(v => Math.min(v, c)), mu = u.reduce((s, v) => s + v, 0) / 10, my = y.reduce((s, v) => s + v, 0) / 10; let suu = 0, suy = 0, syy = 0; u.forEach((v, i) => { suu += (v - mu) ** 2; suy += (v - mu) * (y[i] - my); syy += (y[i] - my) ** 2; }); return syy - suy * suy / suu; };
  const at2 = rssAt(2);
  for (let c = 1.01; c < 4; c += 0.01) if (Math.abs(c - 2) > 1e-9) assert.ok(rssAt(c) > at2, 'join ' + c);
  // the quadratic plateau has a smooth join and fits the same data
  assert.equal(nls.fit('QUADPLAT', x, y).status, 'ok');
});

test('rules that always hold: row order changes nothing; units of x and y rescale the estimates as they should', () => {
  for (const id of ['10.17.plateau.clear', '10.17.plateau.noisy']) for (const [name] of KEYS) {
    const { x, y } = REF.get(id).args, f = nls.fit(name, x, y), idx = x.map((_, i) => (i * 7) % x.length);
    const o = nls.fit(name, idx.map(i => x[i]), idx.map(i => y[i]));
    for (const k of f.names) { close(o.estimates[k], f.estimates[k], 1e-8, 'order ' + k); close(o.se[k], f.se[k], 1e-7, 'order se ' + k); }
    const kx = 0.001, my = 250, d = -40, s = nls.fit(name, x.map(v => kx * v), y.map(v => my * v + d));
    assert.equal(s.status, 'ok', s.reason);
    const want = name === 'LINPLAT' ? { a: my * f.estimates.a + d, b: my * f.estimates.b / kx, c: kx * f.estimates.c } : { a: my * f.estimates.a + d, b: my * f.estimates.b / kx, q: my * f.estimates.q / (kx * kx) };
    const seWant = name === 'LINPLAT' ? { a: my * f.se.a, b: my * f.se.b / kx, c: kx * f.se.c } : { a: my * f.se.a, b: my * f.se.b / kx, q: my * f.se.q / (kx * kx) };
    for (const k of f.names) { close(s.estimates[k], want[k], 1e-7, 'units ' + k); close(s.se[k], seWant[k], 1e-6, 'units se ' + k); }
    close(s.rss, my * my * f.rss, 1e-8, 'units rss');
    // a shift of x moves the join point with it
    const sh = nls.fit(name, x.map(v => v + 500), y), join = g => (name === 'LINPLAT' ? g.estimates.c : -g.estimates.b / (2 * g.estimates.q));
    close(join(sh), join(f) + 500, 1e-7, 'shifted join'); close(sh.rss, f.rss, 1e-8, 'shifted rss');
  }
});

test('the models: derivatives match finite differences away from the join; the curve is continuous at the join', () => {
  const cases = [['LINPLAT', [2, 0.1, 55]], ['LINPLAT', [10, -0.5, 3]], ['QUADPLAT', [1.8, 0.135, -0.00078]], ['QUADPLAT', [9, -0.4, 0.01]]];
  for (const [name, th] of cases) {
    const m = PLATEAU[name], join = name === 'LINPLAT' ? th[2] : -th[1] / (2 * th[2]), g = [], g2 = [];
    for (const x of [join - 30, join - 1, join + 1, join + 40]) {
      m.f(x, th, g);
      for (let j = 0; j < 3; j++) { const h = 1e-6 * Math.max(1e-3, Math.abs(th[j])), up = th.slice(), dn = th.slice(); up[j] += h; dn[j] -= h; const fd = (m.f(x, up, g2) - m.f(x, dn, g2)) / (2 * h); assert.ok(Math.abs(fd - g[j]) <= 1e-5 * Math.max(1, Math.abs(g[j])), `${name} d/d${m.names[j]} at ${x}: ${g[j]} vs ${fd}`); }
    }
    close(m.f(join - 1e-9, th, g), m.f(join + 1e-9, th, g), 1e-9, name + ' continuous'); close(m.f(join + 5, th, g), m.f(join + 500, th, g), 1e-14, name + ' level after the join');
  }
  // the plateau models are fitted by name, and are not in MODELS (the list the figure equation library mirrors)
  assert.equal(Object.hasOwn(MODELS, 'LINPLAT'), false); assert.deepEqual(Object.keys(PLATEAU), ['LINPLAT', 'QUADPLAT']);
});

// Review fix 3 (24 Nov 2026): the search for the join point must not take time quadratic in the number of different x.
for (const [name, truth] of [['LINPLAT', 55], ['QUADPLAT', 60]]) test(`speed: ${name} with 10,000 different x is fitted in under 5 seconds, the join near the truth`, () => {
  const n = 10000, x = [], y = [];
  for (let i = 0; i < n; i++) {
    const v = i / 100, noise = 0.3 * Math.sin(12.9898 * (i + 1)) * Math.cos(78.233 * i);
    x.push(v); y.push((name === 'LINPLAT' ? 2 + 0.1 * Math.min(v, 55.005) : 2 + 0.2 * Math.min(v, 60) - (0.2 / 120) * Math.min(v, 60) ** 2) + noise);
  }
  const t0 = performance.now(), f = nls.fit(name, x, y), ms = performance.now() - t0;
  assert.ok(ms < 5000, `took ${Math.round(ms)} ms`);
  // with one value at each of 10,000 x the best linear-plateau join can fall exactly on a measured x, which this fitter
  // (nls.fit) reports as joinAtMeasuredX; results/fits.mjs plateauCorner then returns that fit (no standard error for
  // the join). Here the join the fitter names is checked instead
  if (name === 'LINPLAT' && f.status !== 'ok') { assert.equal(f.reason, 'joinAtMeasuredX'); assert.ok(Math.abs(f.detail.joinPoint - truth) < 2, 'join ' + f.detail.joinPoint); return; }
  assert.equal(f.status, 'ok', f.reason);
  const join = name === 'LINPLAT' ? f.estimates.c : -f.estimates.b / (2 * f.estimates.q);
  assert.ok(Math.abs(join - truth) < 2, 'join ' + join);
});
