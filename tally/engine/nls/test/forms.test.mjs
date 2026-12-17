// Catalogue 8.27: named curve forms beyond the dose-response and growth curves already in models.mjs.
// Reference numbers: R 4.3.3 stats::nls and stats::lm (numbers only), made by
// tally/docs/jobs/partly-finish/c/refs/make-forms-refs.R -> refs-forms.json.
// Tolerances: forms linear in their parameters are closed form in R (lm): estimates 1e-8, SE 1e-7 relative.
// Nonlinear forms: R's nls stops at a relative offset of 1e-6 (its numerical derivatives allow no tighter), so
// estimates are held to 1e-6 of their value plus 1e-5 of their SE, SE to 1e-5, RSS (flat at the optimum) to 1e-9.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { createNls } from '../nls.mjs';
import { loadDist } from '../boost-dist.mjs';
import { MODELS } from '../models.mjs';
import { createForms, FORMS, GAS_CONSTANT } from '../forms.mjs';

const here = p => new URL(p, import.meta.url);
const la = await loadLinalg(readFileSync(here('../../linalg/pkg/tally_linalg.wasm')));
const nls = createNls({ la, ...(await loadDist()) });
const dist = await loadDist();
const forms = createForms({ nls, dist });
const R = JSON.parse(readFileSync(here('../../../docs/jobs/partly-finish/c/refs/refs-forms.json'), 'utf8'));
const LINEAR = new Set(['LINE', 'QUAD', 'CUBIC', 'LOGX', 'INVERSE']);
const NEW = ['LINE', 'QUAD', 'CUBIC', 'LOGX', 'POWER', 'INVERSE', 'HILL', 'EXP2', 'GAUSS', 'ARRHENIUS'];
const near = (got, want, tol, what) => assert.ok(Number.isFinite(got) && Math.abs(got - want) <= tol, `${what}: got ${got}, expected ${want}, difference ${Math.abs(got - want)} > ${tol}`);
const noNaN = (o, path = 'result') => {
  if (typeof o === 'number') assert.ok(!Number.isNaN(o), `${path} is NaN`);
  else if (Array.isArray(o)) o.forEach((v, i) => noNaN(v, `${path}[${i}]`));
  else if (o && typeof o === 'object') for (const k of Object.keys(o)) if (k !== 'fit') noNaN(o[k], `${path}.${k}`);
};

test('8.27 the ten forms are the ones named, each with its equation, and the existing models are untouched', () => {
  assert.deepEqual(Object.keys(FORMS).slice(0, NEW.length), NEW);   // the batch 4 forms follow (sb4.test.mjs)
  const list = forms.list();
  for (const k of NEW) { const e = list.find(f => f.form === k); assert.ok(e && typeof e.equation === 'string' && e.equation.startsWith('y = '), k); assert.deepEqual(e.parameters, FORMS[k].names); }
  for (const k of ['LL4', 'LL3', 'LL5', 'MM', 'EXP', 'EXP3', 'RISE', 'GOMPERTZ', 'LOGISTIC']) assert.ok(list.some(f => f.form === k && f.equation.startsWith('y = ')), k + ' listed');
  assert.equal(new Set(list.map(f => f.form)).size, list.length);
  assert.equal(GAS_CONSTANT, R.tool.gasConstant);
  for (const k of NEW) assert.equal(MODELS[k], FORMS[k]); // registered under their names, nothing replaced
});

for (const form of NEW) test(`8.27 ${form}: estimates, standard errors, residual sum of squares and df match R`, () => {
  const c = R.cases[form], r = forms.fit(form, c.x, c.y);
  assert.equal(r.ok, true, r.reason); assert.equal(r.analysis, 'curve-form'); assert.equal(r.form, form); assert.equal(r.n, c.x.length); assert.equal(r.df, c.df);
  const lin = LINEAR.has(form);
  for (const name of FORMS[form].names) {
    const e = c.estimates[name], se = c.se[name];
    near(r.estimates[name], e, lin ? 1e-8 * Math.abs(e) + 1e-10 : 1e-6 * Math.abs(e) + 1e-5 * se, `${form} ${name}`);
    near(r.se[name], se, (lin ? 1e-7 : 1e-5) * se, `${form} se ${name}`);
  }
  near(r.rss, c.rss, 1e-9 * c.rss, form + ' rss'); near(r.sigma, c.sigma, 1e-8 * c.sigma, form + ' sigma');
  assert.equal(r.validated, 'reference'); assert.equal(r.method, lin ? 'linear-least-squares' : 'nonlinear-least-squares');
  noNaN(r);
});

test('8.27 rule: every analytic derivative equals the central finite difference of its curve', () => {
  for (const form of NEW) {
    const c = R.cases[form], m = FORMS[form], th = m.names.map(n => c.estimates[n]);
    for (const x of c.x) {
      const g = new Array(th.length).fill(0), f0 = m.f(x, th, g);
      assert.ok(Number.isFinite(f0), `${form} f(${x})`);
      th.forEach((v, j) => {
        const h = 1e-6 * Math.max(Math.abs(v), 1e-3), up = th.slice(), dn = th.slice(); up[j] += h; dn[j] -= h;
        const fd = (m.f(x, up, []) - m.f(x, dn, [])) / (2 * h);
        assert.ok(Math.abs(g[j] - fd) <= 1e-6 * Math.max(Math.abs(fd), Math.abs(g[j])) + 1e-9, `${form} d/d${m.names[j]} at x=${x}: analytic ${g[j]}, numeric ${fd}`);
      });
    }
  }
});

test('8.27 rule: changing the unit of x changes the parameters as the algebra says and leaves the fit the same', () => {
  const c = R.cases.POWER, a = forms.fit('POWER', c.x, c.y), b = forms.fit('POWER', c.x.map(v => v * 1000), c.y);
  near(b.estimates.b, a.estimates.b, 1e-7, 'power exponent'); near(b.estimates.a, a.estimates.a * 1000 ** -a.estimates.b, 1e-7 * a.estimates.a, 'power coefficient'); near(b.rss, a.rss, 1e-9 * a.rss, 'rss');
  const g = R.cases.GAUSS, g1 = forms.fit('GAUSS', g.x, g.y), g2 = forms.fit('GAUSS', g.x.map(v => 60 * v + 5), g.y);
  near(g2.estimates.m, 60 * g1.estimates.m + 5, 1e-5, 'gauss centre'); near(g2.estimates.s, 60 * g1.estimates.s, 1e-5, 'gauss width'); near(g2.estimates.A, g1.estimates.A, 1e-6, 'gauss height');
  const l = R.cases.LINE, l1 = forms.fit('LINE', l.x, l.y), l2 = forms.fit('LINE', l.x.map(v => v + 1e4), l.y);
  near(l2.estimates.b, l1.estimates.b, 1e-8, 'slope after a shift'); near(l2.estimates.a, l1.estimates.a - 1e4 * l1.estimates.b, 1e-6, 'intercept after a shift');
  // two-phase decay: the fast phase is always reported first, whichever start found it
  const e = R.cases.EXP2, e1 = forms.fit('EXP2', e.x, e.y, { starts: [{ a1: 25, k1: 0.08, a2: 50, k2: 1, c: 4 }] });
  assert.equal(e1.ok, true, e1.reason); assert.ok(e1.estimates.k1 > e1.estimates.k2); near(e1.estimates.k1, e.estimates.k1, 1e-5, 'k1 from swapped starts');
});

test('8.27 bad input: a refusal in the common shape, never a throw, never NaN', () => {
  const c = R.cases.LINE;
  const refused = (r, reason) => { assert.equal(r.ok, false, JSON.stringify(r).slice(0, 200)); assert.equal(r.analysis, 'curve-form'); assert.equal(r.reason, reason); noNaN(r); };
  refused(forms.fit('SPLINE', c.x, c.y), 'unknown-form');
  refused(forms.fit(null, c.x, c.y), 'unknown-form');
  refused(forms.fit('LINE', null, c.y), 'bad-data');
  refused(forms.fit('LINE', c.x, c.y.slice(1)), 'bad-data');
  refused(forms.fit('LINE', c.x, c.y.map((v, i) => (i === 2 ? null : v))), 'missing-values');
  refused(forms.fit('LINE', c.x.map((v, i) => (i === 4 ? NaN : v)), c.y), 'missing-values');
  refused(forms.fit('LINE', c.x, c.y.map((v, i) => (i === 1 ? 'high' : v))), 'not-numeric');
  refused(forms.fit('QUAD', [1, 2, 3], [1, 4, 9]), 'too-few-values');
  refused(forms.fit('LINE', c.x.map(() => 3), c.y), 'x-constant');
  refused(forms.fit('CUBIC', [1, 1, 2, 2, 3, 3, 1, 2], [1, 2, 3, 4, 5, 6, 7, 8]), 'too-few-x-values');
  refused(forms.fit('LINE', c.x, c.y.map(() => 5)), 'y-constant');
  refused(forms.fit('LOGX', c.x, c.y), 'x-not-positive'); // x holds 0
  refused(forms.fit('POWER', c.x.map(v => v - 3), c.y), 'x-not-positive');
  refused(forms.fit('INVERSE', c.x, c.y), 'x-zero');
  refused(forms.fit('HILL', c.x.map(v => v - 3), c.y), 'x-negative');
  refused(forms.fit('ARRHENIUS', c.x, c.y), 'x-not-positive');
  refused(forms.fit('LINE', c.x, c.y, 5), 'bad-option');
  assert.equal(forms.fit('LINE', c.x, c.y, null).ok, true);
});

test('8.27 a fit that does not converge is said so, with the fitter\'s reason, and an existing model can be fitted through the same door', () => {
  // a straight line offered to a two-phase decay: no two rates in the data
  const x = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9], y = x.map(v => 3 + 2 * v + (v % 2 ? 0.01 : -0.01));
  const r = forms.fit('EXP2', x, y);
  if (!r.ok) { assert.equal(r.analysis, 'curve-form'); assert.equal(typeof r.reason, 'string'); } else noNaN(r);
  // the fitter's own failure, whatever it is, comes back as a refusal with its reason
  const failed = createForms({ nls: { fit: () => ({ status: 'failed', reason: 'noConvergence' }) } }).fit('POWER', [1, 2, 3, 4, 5], [1, 3, 2, 5, 4]);
  assert.equal(failed.ok, false); assert.equal(failed.reason, 'not-fitted'); assert.equal(failed.detail, 'noConvergence');
  const threw = createForms({ nls: { fit: () => { throw new Error('boom'); } } }).fit('POWER', [1, 2, 3, 4, 5], [1, 3, 2, 5, 4]);
  assert.equal(threw.ok, false); assert.equal(threw.reason, 'not-fitted');
  const mm = forms.fit('MM', [0.5, 1, 2, 4, 8, 16, 32], [1.9, 3.4, 5.1, 6.6, 8.1, 8.8, 9.4]);
  assert.equal(mm.ok, true, mm.reason); assert.equal(mm.form, 'MM'); assert.ok(mm.estimates.Vm > 9 && mm.estimates.Vm < 11);
});

// ---- added after review round 1 (REVIEW-8.27.md) ----
const X = JSON.parse(readFileSync(here('../../../docs/jobs/partly-finish/c/refs/refs-forms-shifted.json'), 'utf8')).cases;

for (const id of Object.keys(X)) test(`8.27 review 1: ${id}: a form that is linear in its parameters fits x far from zero (exact rational reference)`, () => {
  const c = X[id], form = id.split('.')[0], r = forms.fit(form, c.x, c.y);
  assert.equal(r.ok, true, r.reason + ' ' + (r.detail ?? '')); assert.equal(r.method, 'linear-least-squares'); assert.equal(r.df, c.df);
  for (const name of FORMS[form].names) {
    near(r.estimates[name], c.estimates[name], 1e-7 * Math.abs(c.estimates[name]) + 1e-6 * c.se[name], `${id} ${name}`);
    near(r.se[name], c.se[name], 1e-6 * c.se[name], `${id} se ${name}`);
  }
  near(r.rss, c.rss, 1e-8 * c.rss, id + ' rss');
  noNaN(r);
});

test('8.27 review 1: linear forms carry exact t limits; the same curve through x and through x + 2010 is the same curve', () => {
  const c = R.cases.QUAD, a = forms.fit('QUAD', c.x, c.y), b = forms.fit('QUAD', c.x.map(v => v + 2010), c.y);
  near(b.rss, a.rss, 1e-9 * a.rss, 'rss'); near(b.estimates.c, a.estimates.c, 1e-8 * Math.abs(a.estimates.c), 'curvature'); near(b.se.c, a.se.c, 1e-7 * a.se.c, 'se of curvature');
  const tq = dist.tInv(0.975, a.df);
  for (const n of ['a', 'b', 'c']) { near(a.intervals[n].lower, a.estimates[n] - tq * a.se[n], 1e-12, n + ' lower'); near(a.intervals[n].upper, a.estimates[n] + tq * a.se[n], 1e-12, n + ' upper'); }
  assert.equal(forms.fit('QUAD', c.x, c.y, { level: 2 }).reason, 'bad-level');
  // weights and fixed values are not offered for the closed-form route: said, not ignored
  assert.equal(forms.fit('LINE', R.cases.LINE.x, R.cases.LINE.y, { weights: R.cases.LINE.x.map(() => 1) }).reason, 'option-not-available');
});

for (const id of ['POWER.negative', 'GAUSS.dip', 'HILL.negative', 'EXP2.risefall']) test(`8.27 review 2 and 6: ${id} matches R`, () => {
  const c = R.extra[id], form = id.split('.')[0], r = forms.fit(form, c.x, c.y);
  assert.equal(r.ok, true, r.reason + ' ' + (r.detail ?? ''));
  for (const name of FORMS[form].names) { near(r.estimates[name], c.estimates[name], 1e-6 * Math.abs(c.estimates[name]) + 1e-5 * c.se[name], `${id} ${name}`); near(r.se[name], c.se[name], 1e-5 * c.se[name], `${id} se ${name}`); }
  near(r.rss, c.rss, 1e-9 * c.rss, id + ' rss');
});

test('8.27 review 11: temperatures that look like Celsius carry a warning; a caution from the fitter is surfaced', () => {
  const a = R.cases.ARRHENIUS, ok = forms.fit('ARRHENIUS', a.x, a.y);
  assert.ok(!ok.warnings.includes('arrhenius_needs_kelvin_values_look_like_celsius'));
  const cel = forms.fit('ARRHENIUS', a.x.map(v => v - 273.15), a.y);
  if (cel.ok) assert.ok(cel.warnings.includes('arrhenius_needs_kelvin_values_look_like_celsius'));
  const noted = createForms({ nls: { fit: (...args) => ({ ...nls.fit(...args), caution: 'severalMinima' }) } }).fit('POWER', R.cases.POWER.x, R.cases.POWER.y);
  assert.ok(noted.warnings.includes('several_minima'));
});
