// Batch 2 (24 Nov 2026): logistic growth and the enzyme inhibition models against R 4.3.3 stats::nls
// (refs-batch2.json, copied from tally/docs/jobs/batch2/refs-batch2.json; numbers only) and, for
// G3.logisticGrowth.1, SciPy with R as a second source. Run: node --test engine/nls/test/batch2.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { createNls, STATE } from '../nls.mjs';
import { MODELS, INHIBITION, inhibitionModel } from '../models.mjs';
import { loadDist } from '../boost-dist.mjs';

const here = p => new URL(p, import.meta.url);
const REF = new Map(JSON.parse(readFileSync(here('./refs-batch2.json'), 'utf8')).cases.map(c => [c.id, c]));
const la = await loadLinalg(readFileSync(here('../../linalg/pkg/tally_linalg.wasm')));
const { tInv, fInv } = await loadDist();
const nls = createNls({ la, tInv, fInv });

const rel = (got, ref) => Math.abs(got - ref) / Math.max(Math.abs(ref), 1e-300);
function close(got, ref, tol, what) {
  assert.ok(Number.isFinite(got), `${what}: got ${got}`);
  assert.ok(rel(got, ref) <= tol, `${what}: got ${got}, reference ${ref}, relative difference ${rel(got, ref).toExponential(2)} > ${tol}`);
}
const Z975 = 1.959963984540054;   // R's confint.default uses the normal quantile; the engine's own Wald line uses t
// R's AIC for nls: the Gaussian likelihood at sigma^2 = RSS/n, sigma counted as a parameter.
const aicOf = f => f.n * (Math.log(2 * Math.PI) + Math.log(f.rss / f.n) + 1) + 2 * (f.p + 1);
// MASS::confint walks the profile on a grid and interpolates with a spline, where the engine solves the
// root of the same profile itself: the two agree to about 3e-6 on these cases, tested at 1e-4.
const PROFILE_TOL = 1e-4;

// One fit against an R block { est, se, sigma, df, AIC, wald95, profile95 }.
// tol: for what the optimum fixes (RSS, sigma, AIC, BIC); estTol: for estimates, SEs and Wald limits.
function againstR(f, e, tol, names, { profiles = names, estTol = tol, profileTol = PROFILE_TOL } = {}) {
  assert.equal(f.status, 'ok', f.reason);
  assert.equal(f.df, e.df);
  close(f.sigma, e.sigma, tol, 'sigma');
  if ('rss' in e) close(f.rss, e.rss, tol, 'rss');
  close(aicOf(f), e.AIC, tol, 'AIC');
  const info = nls.information(f);
  close(info.aic, e.AIC, tol, 'information().aic'); if ('BIC' in e) close(info.bic, e.BIC, tol, 'information().bic');
  if ('aic' in f) { assert.equal(f.aic, info.aic); assert.equal(f.bic, info.bic); assert.equal(f.logLik, info.logLik); }
  const tc = tInv(0.975, f.df);
  for (const nm of names) {
    close(f.estimates[nm], e.est[nm], estTol, nm); close(f.se[nm], e.se[nm], estTol, nm + '.se');
    const wtol = estTol * Math.max(1, Math.abs(e.est[nm]) / Math.abs(e.wald95[nm][0]), tc * e.se[nm] / Math.abs(e.wald95[nm][0]));   // a limit near 0 is a difference of two larger numbers
    close(f.estimates[nm] - Z975 * f.se[nm], e.wald95[nm][0], wtol, nm + '.wald.lo (z)'); close(f.estimates[nm] + Z975 * f.se[nm], e.wald95[nm][1], estTol, nm + '.wald.hi (z)');
    close(f.wald[nm].lo, e.est[nm] - tc * e.se[nm], wtol, nm + '.wald.lo (t)'); close(f.wald[nm].hi, e.est[nm] + tc * e.se[nm], estTol, nm + '.wald.hi (t)');
  }
  for (const nm of profiles) {
    const pr = nls.profile(f, nm);
    assert.equal(pr.lo.state, STATE.VALUE, `${nm} profile lo: ${JSON.stringify(pr.lo)}`); assert.equal(pr.hi.state, STATE.VALUE, `${nm} profile hi: ${JSON.stringify(pr.hi)}`);
    close(pr.lo.value, e.profile95[nm][0], profileTol, nm + '.profile.lo'); close(pr.hi.value, e.profile95[nm][1], profileTol, nm + '.profile.hi');
    // the rule the limit must obey exactly: the profile RSS at the limit is the cutoff RSS (1 + F/df)
    close(pr.cutoffRss, f.rss * (1 + fInv(0.95, 1, f.df) / f.df), 1e-12, 'cutoff');
  }
}

// ---- logistic growth ----
// The references write K / (1 + exp(-r (t - tm))); the engine names the same three A, k, m (as Gompertz).
const LG = { A: 'K', k: 'r', m: 'tm' };
const rekey = o => Object.fromEntries(Object.entries(LG).map(([mine, theirs]) => [mine, o[theirs]]));
test('G3.logisticGrowth.2: plateau, rate and midpoint (R: K, r, tm), SEs, sigma, df, AIC, Wald and profile limits against R nls', () => {
  const c = REF.get('G3.logisticGrowth.2'), f = nls.fit('LOGISTIC', c.args.t, c.args.y);
  const e = { ...c.expect, est: rekey(c.expect.est), se: rekey(c.expect.se), wald95: rekey(c.expect.wald95), profile95: rekey(c.expect.profile95) };
  assert.deepEqual(f.names, ['A', 'k', 'm']);
  againstR(f, e, c.tol.rel, ['A', 'k', 'm']);
  assert.equal(f.validated, 'reference');
  assert.equal(f.caution, null);
});
test('G3.logisticGrowth.1: estimates and SEs against SciPy least_squares, and R nls as a second source', () => {
  const c = REF.get('G3.logisticGrowth.1'), [t, y] = c.args, f = nls.fit('LOGISTIC', t, y);
  assert.equal(f.status, 'ok', f.reason);
  assert.equal(f.df, t.length - 3);
  for (const src of [c.expect, c.checks[0].values]) for (const [nm, theirs] of Object.entries(LG)) { close(f.estimates[nm], src[theirs], 1e-6, theirs); close(f.se[nm], src['se.' + theirs], 1e-6, 'se.' + theirs); }
});
test('logistic growth: an exact curve is recovered from the self-start, rising or falling, whatever the units of x', () => {
  for (const [K, r, tm, scale] of [[2.5, 0.8, 6, 1], [140, -0.02, 300, 1], [0.9, 3e3, 2e-3, 1], [7, 0.5, -4, 1], [1e-4, 1.2, 10, 1]]) {
    const x = Array.from({ length: 15 }, (_, i) => tm + (i - 6.5) * 1.1 / Math.abs(r) * scale), y = x.map(v => K / (1 + Math.exp(-r * (v - tm))));
    const f = nls.fit('LOGISTIC', x, y);
    assert.ok(f.status === 'ok' || f.status === 'boundary', `K ${K} r ${r}: ${f.reason}`);
    close(f.estimates.A, K, 1e-7, 'K'); close(f.estimates.k, r, 1e-7, 'r'); assert.ok(Math.abs(f.estimates.m - tm) <= 1e-7 * Math.max(1, Math.abs(tm), 1 / Math.abs(r)), 'tm');
  }
});
test('logistic growth: the value at tm is K/2, the slope there is K r / 4, and far ends are 0 and K (no overflow)', () => {
  const g = new Array(3), M = MODELS.LOGISTIC;
  close(M.f(9, [1.2, 0.35, 9], g), 0.6, 1e-15, 'half');
  close((M.f(9 + 1e-6, [1.2, 0.35, 9], g) - M.f(9 - 1e-6, [1.2, 0.35, 9], g)) / 2e-6, 1.2 * 0.35 / 4, 1e-8, 'slope');
  assert.equal(M.f(-1e6, [1.2, 0.35, 9], g), 0); assert.ok(g.every(Number.isFinite));
  assert.equal(M.f(1e6, [1.2, 0.35, 9], g), 1.2); assert.ok(g.every(Number.isFinite));
});
test('information(): no AIC for a failed or exact fit; a weighted fit has R\'s (engine-fix-3c)', () => {
  const c = REF.get('G3.logisticGrowth.2'), { t, y } = c.args;
  assert.deepEqual(nls.information(nls.fit('LOGISTIC', [1, 2, 3], [0.1, 0.5, 0.9])), { aic: null, bic: null, logLik: null });
  assert.deepEqual(nls.information(null), { aic: null, bic: null, logLik: null });
  // engine-fix-3c: weighted fits have logLik.nls's value (was null). Equal weights change nothing: the AIC is that of the unweighted fit.
  const same = nls.information(nls.fit('LOGISTIC', t, y, { weights: t.map(() => 2) })).aic, plain = nls.information(nls.fit('LOGISTIC', t, y)).aic;
  assert.ok(Number.isFinite(same) && Math.abs(same - plain) < 1e-7 * Math.abs(plain), same + ' against ' + plain);
  const exact = nls.information(nls.fit('LOGISTIC', t, t.map(v => 1.2 / (1 + Math.exp(-0.35 * (v - 9))))));
  assert.equal(exact.aic, null); assert.equal(exact.exact, true);
});
test('logistic growth: too few points, flat data and bad values fail safely', () => {
  assert.deepEqual(nls.fit('LOGISTIC', [1, 2, 3], [0.1, 0.5, 0.9]).reason, 'noResidualDf');
  assert.equal(nls.fit('LOGISTIC', [1, 2, 3, 4], [0.1, NaN, 0.9, 1]).reason, 'badData');
  assert.equal(nls.fit('LOGISTIC', [1, 2, 3], [0.1, 0.5]).reason, 'badData');
  const flat = nls.fit('LOGISTIC', [1, 2, 3, 4, 5, 6], [2, 2, 2, 2, 2, 2]);
  assert.notEqual(flat.status, 'ok', 'a flat line has no rate or midpoint');
  const same = nls.fit('LOGISTIC', [3, 3, 3, 3, 3], [1, 1.1, 0.9, 1, 1.05]);
  assert.notEqual(same.status, 'ok', 'one time point cannot give a curve');
});

// ---- enzyme inhibition: v against S and I together ----
// R's nls stops at a relative-offset of 1e-5, so its estimates and SEs sit within a few 1e-6 of the
// optimum (worst here 3.6e-6); the engine iterates to 1e-10. What the optimum fixes is tested at the
// reference tolerance (1e-6; observed 1e-10): RSS, sigma, AIC, BIC. Estimates, SEs and Wald limits
// are tested at 1e-5, and each engine answer must be a stationary point with an RSS no higher than R's.
const EST_TOL = 1e-5, INH_PROFILE_TOL = 1e-3;   // MASS's interpolated limits are within 2e-4 of the engine's roots here
const PURE = ['competitive', 'uncompetitive', 'noncompetitive'];
// largest |cos| between the residuals and a gradient column: 0 at a least-squares solution
function stationarity(f) {
  const { r, J } = f.pb.at(f.theta, false), rn = Math.sqrt(r.reduce((s, v) => s + v * v, 0));
  let worst = 0;
  for (let k = 0; k < J[0].length; k++) { let g = 0, n = 0; for (let i = 0; i < r.length; i++) { g += J[i][k] * r[i]; n += J[i][k] ** 2; } worst = Math.max(worst, Math.abs(g) / (Math.sqrt(n) * rn)); }
  return worst;
}
for (const id of ['enzymeInhibition.1', 'enzymeInhibition.2']) {
  const c = REF.get(id), { S, I, v } = c.args, e = c.expect;
  for (const kind of PURE) test(`${id} ${kind}: Vmax, Km, Ki, SEs, sigma, df, RSS, AIC, BIC, Wald and profile limits against R nls`, () => {
    const f = nls.fitInhibition(kind, S, I, v);
    againstR(f, e[kind], c.tol.rel, ['Vmax', 'Km', 'Ki'], { estTol: EST_TOL, profileTol: INH_PROFILE_TOL });
    assert.ok(f.rss <= e[kind].rss * (1 + 1e-12), 'RSS no higher than R');
    assert.ok(stationarity(f) < 1e-8, `stationary: ${stationarity(f)}`);
    assert.equal(f.validated, 'reference'); assert.equal(f.caution, null); assert.deepEqual(f.weak, []); assert.equal(f.kind, kind);
  });
  test(`${id} mixed: same optimum as R (port); Vmax and Km tight, the weakly identified Ki and alpha loose and flagged`, () => {
    const f = nls.fitInhibition('mixed', S, I, v), m = e.mixed;
    // RSS, sigma, AIC at 1e-6; estimates and SEs at 1e-4 (REFS-NOTES: alpha and Ki are weakly identified); no profile here
    againstR(f, m, c.tol.rel, ['Vmax', 'Km', 'Ki', 'alpha'], { estTol: 1e-4, profiles: [] });
    for (const nm of ['Vmax', 'Km']) { close(f.estimates[nm], m.est[nm], EST_TOL, nm); close(f.se[nm], m.se[nm], EST_TOL, nm + '.se'); }
    assert.ok(f.rss <= m.rss * (1 + 1e-12)); assert.ok(stationarity(f) < 1e-8, `stationary: ${stationarity(f)}`);
    assert.equal(f.caution, null, 'every start ends at the one minimum');
    assert.ok(f.weak.includes('alpha'), 'alpha is flagged as not pinned down');
    assert.ok(f.se.alpha > Math.abs(f.estimates.alpha), 'the SE of alpha is larger than alpha itself');
  });
  test(`${id}: the four models ranked by AIC as in R, with the same AIC differences`, () => {
    const cmp = nls.compareInhibition(S, I, v);
    assert.equal(cmp.status, 'ok'); assert.equal(cmp.best, e.bestByAIC); assert.equal(cmp.table[0].kind, e.bestByAIC); assert.equal(cmp.table[0].deltaAic, 0);
    assert.equal(cmp.table.length, 4);
    for (const r of cmp.table) { close(r.aic, e[r.kind].AIC, c.tol.rel, r.kind + ' AIC'); assert.ok(Math.abs(r.deltaAic - (e[r.kind].AIC - e[e.bestByAIC].AIC)) < 1e-6, r.kind + ' delta AIC'); }
    assert.deepEqual(cmp.table.map(r => r.aic), cmp.table.map(r => r.aic).slice().sort((a, b) => a - b));
    assert.ok(cmp.table.find(r => r.kind === 'mixed').weak.includes('alpha'), 'the table carries the weak flag');
  });
}
test('enzymeInhibition mixed, truth a pure mechanism: the open side of each profile is reported open, never a number', () => {
  // .1 truth competitive (mixed tends to it as alpha grows): alpha has a lower limit only.
  let c = REF.get('enzymeInhibition.1'), f = nls.fitInhibition('mixed', c.args.S, c.args.I, c.args.v), pr = nls.profile(f, 'alpha');
  assert.equal(pr.hi.state, STATE.OPEN); assert.equal(pr.hi.value, null);
  assert.equal(pr.lo.state, STATE.VALUE); assert.ok(pr.lo.value > 1 && pr.lo.value < f.estimates.alpha, `alpha lower ${pr.lo.value}`);   // pure non-competitive (alpha 1) is excluded
  // the limits of the other constants where the data bound them: R's values
  for (const nm of ['Vmax', 'Km', 'Ki']) {
    const p = nls.profile(f, nm);
    assert.equal(p.hi.state, STATE.VALUE); close(p.hi.value, c.expect.mixed.profile95[nm][1], INH_PROFILE_TOL, nm + ' upper');
    // the lower side runs along alpha -> infinity: a number only if it agrees with R, otherwise said not computed
    if (p.lo.state === STATE.VALUE) close(p.lo.value, c.expect.mixed.profile95[nm][0], INH_PROFILE_TOL, nm + ' lower'); else assert.equal(p.lo.state, STATE.NOT_COMPUTED);
  }
  // .2 truth uncompetitive (alpha -> 0 with alpha Ki held): alpha has an upper limit only (R: NA, 0.13496), Ki a lower limit only.
  c = REF.get('enzymeInhibition.2'); f = nls.fitInhibition('mixed', c.args.S, c.args.I, c.args.v); pr = nls.profile(f, 'alpha');
  assert.equal(c.expect.mixed.profile95.alpha[0], 'NA');
  assert.equal(pr.lo.state, STATE.OPEN); assert.equal(pr.hi.state, STATE.VALUE); close(pr.hi.value, c.expect.mixed.profile95.alpha[1], INH_PROFILE_TOL, 'alpha upper');
  assert.ok(pr.hi.value < 1, 'pure non-competitive is excluded');
  const pk = nls.profile(f, 'Ki');
  assert.equal(pk.hi.state, STATE.OPEN); assert.equal(pk.lo.state, STATE.VALUE); assert.ok(pk.lo.value < f.estimates.Ki);
  assert.deepEqual(f.weak, ['Ki', 'alpha']);
  for (const nm of ['Vmax', 'Km']) { const p = nls.profile(f, nm); close(p.lo.value, c.expect.mixed.profile95[nm][0], INH_PROFILE_TOL, nm + ' lower'); close(p.hi.value, c.expect.mixed.profile95[nm][1], INH_PROFILE_TOL, nm + ' upper'); }
  // the product alpha Ki (the uncompetitive constant) is what the data fix: close to the uncompetitive fit's Ki
  const u = nls.fitInhibition('uncompetitive', c.args.S, c.args.I, c.args.v);
  close(f.estimates.alpha * f.estimates.Ki, u.estimates.Ki, 0.05, 'alpha Ki');
});
test('enzyme inhibition: a profile limit is exact, the refit with the constant held there has the cutoff RSS', () => {
  for (const [id, kind, nm] of [['enzymeInhibition.1', 'competitive', 'Ki'], ['enzymeInhibition.2', 'uncompetitive', 'Km'], ['enzymeInhibition.2', 'mixed', 'Vmax']]) {
    const c = REF.get(id), { S, I, v } = c.args, f = nls.fitInhibition(kind, S, I, v), pr = nls.profile(f, nm);
    for (const side of ['lo', 'hi']) {
      const start = { ...f.estimates }; delete start[nm];
      const g = nls.fitInhibition(kind, S, I, v, { fixed: { [nm]: pr[side].value }, starts: [start] });
      assert.ok(g.status === 'ok' || g.status === 'boundary', g.reason); assert.equal(g.df, f.df + 1);
      close(g.rss, pr.cutoffRss, 1e-8, `${id} ${kind} ${nm} ${side}`);
    }
  }
});
test('enzyme inhibition: analytic derivatives against central differences, all four models', () => {
  let seed = 4242;
  const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  for (const [kind, M] of Object.entries(INHIBITION)) for (let k = 0; k < 20; k++) {
    const th = M.names.map(() => 0.2 + 5 * rnd()), S = 0.1 + 8 * rnd(), I = k % 4 === 0 ? 0 : 10 * rnd(), g = new Array(th.length), junk = new Array(th.length);
    M.f(S, I, th, g);
    th.forEach((t, j) => {
      const h = 1e-5 * t, at = d => { const u = th.slice(); u[j] = t + d; return M.f(S, I, u, junk); };
      const num = (-at(2 * h) + 8 * at(h) - 8 * at(-h) + at(-2 * h)) / (12 * h);
      assert.ok(Math.abs(g[j] - num) <= 1e-8 * Math.max(1, Math.abs(num)), `${kind} d/d${M.names[j]}: ${g[j]} against ${num}`);
    });
  }
});
test('enzyme inhibition: the textbook relations between the four rate laws hold', () => {
  const g = [], f = (kind, S, I, th) => INHIBITION[kind].f(S, I, th, g);
  for (const S of [0.3, 2, 40]) {
    for (const kind of PURE) close(f(kind, S, 0, [10, 2, 3]), 10 * S / (2 + S), 1e-14, kind + ' at I = 0 is Michaelis-Menten');
    close(f('mixed', S, 0, [10, 2, 3, 7]), 10 * S / (2 + S), 1e-14, 'mixed at I = 0');
    for (const I of [0.5, 4]) {
      close(f('mixed', S, I, [10, 2, 3, 1]), f('noncompetitive', S, I, [10, 2, 3]), 1e-14, 'mixed at alpha 1 is pure non-competitive');
      close(f('mixed', S, I, [10, 2, 3, 1e13]), f('competitive', S, I, [10, 2, 3]), 1e-11, 'mixed at large alpha is competitive');
      close(f('mixed', S, I, [10, 2, 3e13, 1e-13]), f('uncompetitive', S, I, [10, 2, 3]), 1e-11, 'mixed at alpha -> 0, alpha Ki held, is uncompetitive');
      // apparent constants: competitive raises Km only; uncompetitive divides Vmax and Km alike; non-competitive lowers Vmax only
      const a = 1 + I / 3;
      close(f('competitive', S, I, [10, 2, 3]), 10 * S / (2 * a + S), 1e-14, 'competitive');
      close(f('uncompetitive', S, I, [10, 2, 3]), (10 / a) * S / (2 / a + S), 1e-14, 'uncompetitive');
      close(f('noncompetitive', S, I, [10, 2, 3]), (10 / a) * S / (2 + S), 1e-14, 'noncompetitive');
    }
  }
});
test('enzyme inhibition: units and row order do not change the answer', () => {
  const c = REF.get('enzymeInhibition.1'), { S, I, v } = c.args;
  for (const kind of ['competitive', 'mixed']) {
    const f = nls.fitInhibition(kind, S, I, v);
    const g = nls.fitInhibition(kind, S.map(x => x * 1e-6), I.map(x => x * 1e3), v.map(x => x * 60));
    assert.equal(g.status, 'ok', g.reason);
    close(g.estimates.Vmax, 60 * f.estimates.Vmax, 1e-7, 'Vmax'); close(g.estimates.Km, 1e-6 * f.estimates.Km, 1e-7, 'Km'); close(g.estimates.Ki, 1e3 * f.estimates.Ki, kind === 'mixed' ? 1e-5 : 1e-7, 'Ki');
    close(g.se.Km / g.estimates.Km, f.se.Km / f.estimates.Km, 1e-6, 'relative SE of Km');
    assert.deepEqual(g.weak, f.weak);
    const order = S.map((_, i) => i).sort((a, b) => ((a * 17) % 40) - ((b * 17) % 40)), pick = a => order.map(i => a[i]);
    const h = nls.fitInhibition(kind, pick(S), pick(I), pick(v));
    close(h.rss, f.rss, 1e-10, 'rss'); close(h.estimates.Ki, f.estimates.Ki, kind === 'mixed' ? 1e-5 : 1e-8, 'Ki'); close(h.aic, f.aic, 1e-10, 'aic');
  }
});
// Found while building (24 Nov 2026): on exact competitive data the mixed fit ended 'ok' with alpha 2.8e15 and
// SE 1.3e15 (a confident nonsense constant), and the exact fits were ranked by an AIC that was rounding noise.
test('enzyme inhibition: a constant that runs off the scale of the data is refused, never given as a confident number', () => {
  const S = [], I = [];
  for (const s of [0.5, 1, 2, 4, 8]) for (const i of [0, 1, 3, 10]) { S.push(s); I.push(i); }
  const comp = S.map((s, k) => 10 * s / (2 * (1 + I[k] / 3) + s)), unc = S.map((s, k) => 10 * s / (2 + s * (1 + I[k] / 3)));
  // Review finding (24 Nov 2026): an exact fit has no residual to measure uncertainty from, so it is refused outright
  for (const v of [comp, unc]) {
    const f = nls.fitInhibition('mixed', S, I, v);
    assert.equal(f.status, 'failed', 'mixed on exact pure data');
    assert.ok(['exactFit', 'rankDeficient', 'notConverged', 'noProgress'].includes(f.reason), f.reason);
    assert.equal(f.estimates, undefined); assert.equal(f.se, undefined); assert.ok(f.aic == null);
    const pr = nls.profile(f, 'alpha'); assert.equal(pr.lo.state, STATE.NOT_COMPUTED); assert.equal(pr.hi.state, STATE.NOT_COMPUTED);
  }
  // the true model on exact data is refused too: no SE or interval from rounding noise
  const t = nls.fitInhibition('competitive', S, I, comp);
  assert.equal(t.status, 'failed'); assert.equal(t.reason, 'exactFit'); assert.equal(t.estimates, undefined); assert.equal(t.se, undefined); assert.equal(t.wald, undefined);
  const cmp = nls.compareInhibition(S, I, comp);
  assert.equal(cmp.status, 'failed'); assert.equal(cmp.reason, 'exactFit'); assert.equal(cmp.best, null); assert.ok(cmp.table.every(r => r.aic === null && r.deltaAic === null));
  // the runaway rule itself, on data that are nearly but not exactly competitive
  const near = nls.fitInhibition('mixed', S, I, comp.map((x, i) => x + 1e-7 * Math.sin(3 * i)));
  assert.notEqual(near.status, 'ok'); if (near.status === 'boundary') assert.deepEqual(near.identifiability, { kind: 'runaway', parameters: ['alpha'] });
  // an inhibitor that does nothing: Ki runs to infinity in every model
  const none = S.map((s, i) => 10 * s / (2 + s) + 0.05 * Math.sin(7 * i));
  for (const kind of nls.inhibitionModels) {
    const f = nls.fitInhibition(kind, S, I, none);
    assert.notEqual(f.status, 'ok', kind + ' with no inhibition');
    if (f.status === 'boundary') { assert.equal(f.reason, 'notIdentifiable'); assert.ok(f.identifiability.parameters.includes('Ki')); assert.equal(f.aic, null); }
  }
  const cn = nls.compareInhibition(S, I, none);
  assert.equal(cn.status, 'failed'); assert.equal(cn.reason, 'noModelFitted'); assert.equal(cn.best, null);
});
test('enzyme inhibition: invalid input fails safely with its reason', () => {
  const S = [1, 2, 4, 1, 2, 4, 1, 2, 4], I = [0, 0, 0, 2, 2, 2, 5, 5, 5], v = [3.3, 5, 6.6, 2.2, 3.6, 5.2, 1.5, 2.6, 4.1];
  const r = (...a) => { const f = nls.fitInhibition(...a); assert.equal(f.status, 'failed'); assert.equal(f.estimates, undefined); return f.reason; };
  assert.equal(r('competitive', [0, 2, 4, 1, 2, 4, 1, 2, 4], I, v), 'nonPositiveSubstrate');
  assert.equal(r('competitive', [-1, 2, 4, 1, 2, 4, 1, 2, 4], I, v), 'nonPositiveSubstrate');
  assert.equal(r('competitive', S, [0, 0, 0, 2, 2, 2, 5, 5, -5], v), 'negativeInhibitor');
  assert.equal(r('competitive', S, S.map(() => 0), v), 'noInhibitorLevels');
  assert.equal(r('mixed', S, S.map(() => 2), v), 'noInhibitorLevels');
  assert.equal(r('competitive', S.map(() => 2), I, v), 'noSubstrateLevels');
  assert.equal(r('competitive', [1, 2, 4], [0, 1, 2], [3, 4, 5]), 'tooFewPoints');
  assert.equal(r('mixed', [1, 2, 4, 8], [0, 1, 2, 3], [3, 4, 5, 6]), 'tooFewPoints');
  assert.equal(r('competitive', S, I, v.slice(1)), 'badData');
  assert.equal(r('competitive', S, I, v.map((x, i) => (i === 3 ? NaN : x))), 'badData');
  assert.equal(r('competitive', S, I.map((x, i) => (i === 3 ? Infinity : x)), v), 'badData');
  assert.equal(r('competitive', S.map(String), I, v), 'badData');
  assert.equal(r('competitive', [], [], []), 'badData');
  assert.equal(r('competitive', null, I, v), 'badData');
  assert.equal(r('lineweaver', S, I, v), 'unknownModel');
  assert.equal(r('constructor', S, I, v), 'unknownModel');
  assert.equal(r('competitive', S, I, v, 7), 'badOptions');
  assert.equal(r('competitive', S, I, v, { level: 2 }), 'badLevel');
  assert.equal(r('competitive', S, I, v, { fixed: { nope: 1 } }), 'badOptions');
  assert.equal(nls.compareInhibition(S, S.map(() => 0), v).reason, 'noInhibitorLevels');
  assert.equal(nls.compareInhibition([0, ...S.slice(1)], I, v).reason, 'nonPositiveSubstrate');
  // the general fit() takes an inhibition model only from inhibitionModel(); a look-alike is refused
  assert.equal(nls.fit({ names: ['Vmax'], positive: [], dose: [], f: () => 1, starts: () => [] }, [0, 1], [1, 2]).reason, 'unknownModel');
  assert.equal(inhibitionModel('nope', S, I), null);
  // a small valid design still fits
  const ok = nls.fitInhibition('competitive', S, I, v);
  assert.ok(ok.status === 'ok' || ok.status === 'boundary', ok.reason); assert.equal(ok.n, 9); assert.equal(ok.df, 6);
});
test('enzyme inhibition: negative rates give no model (nonPositiveVmax); a stray negative rate does not', () => {
  const { S, I, v } = REF.get('enzymeInhibition.1').args;
  for (const kind of nls.inhibitionModels) { const f = nls.fitInhibition(kind, S, I, v.map(x => -x)); assert.equal(f.status, 'failed', kind); assert.equal(f.reason, 'nonPositiveVmax', kind); assert.equal(f.estimates, undefined); }
  assert.equal(nls.compareInhibition(S, I, v.map(x => -x)).reason, 'modelNotFitted');
  assert.equal(nls.fitInhibition('competitive', S, I, v.map((x, i) => (i === 38 ? -0.01 : x))).status, 'ok');
});
// Review finding, round 2 (24 Nov 2026): on competitive data rounded to 9 or 10 decimals the competitive and mixed
// fits stopped with noProgress, and the comparison still came back ok with best = noncompetitive (RSS 3.3), no
// warning. A comparison in which any model has failed to fit is refused: the missing model may be the right one.
test('compareInhibition: if any model fails to fit, no model is called best (modelNotFitted)', () => {
  const S = [], I = [];
  for (let d = 0; d < 2; d++) for (const s of [0.5, 1, 2, 4, 8]) for (const i of [0, 1, 3, 10]) { S.push(s); I.push(i); }
  const truths = { competitive: (s, i) => 10 * s / (2 * (1 + i / 3) + s), mixed: (s, i) => 10 * s / (2 * (1 + i / 3) + s * (1 + i / (2.5 * 3))) };
  for (const [truth, f] of Object.entries(truths)) for (const dec of [9, 10]) {
    const v = S.map((s, k) => Number(f(s, I[k]).toFixed(dec))), cmp = nls.compareInhibition(S, I, v);
    const failed = nls.inhibitionModels.filter(k => cmp.fits[k].status === 'failed');
    if (failed.length) {
      assert.equal(cmp.status, 'failed', `${truth}, ${dec} decimals`); assert.equal(cmp.best, null);
      assert.ok(['modelNotFitted', 'exactFit'].includes(cmp.reason), cmp.reason);
      if (cmp.reason === 'modelNotFitted') assert.deepEqual(cmp.failed.map(x => x.kind), failed);
      assert.ok(cmp.table.every(r => r.deltaAic === null));
    } else { assert.equal(cmp.status, 'ok'); assert.ok([truth, 'mixed'].includes(cmp.best), `${truth}, ${dec} decimals: best ${cmp.best}`); }
  }
  // the reviewer's input does have failed models (else this test would prove nothing)
  const v9 = S.map((s, k) => Number(truths.competitive(s, I[k]).toFixed(9))), c9 = nls.compareInhibition(S, I, v9);
  assert.equal(c9.status, 'failed'); assert.equal(c9.reason, 'modelNotFitted'); assert.ok(c9.failed.length >= 1 && c9.failed.every(x => typeof x.reason === 'string'));
});
