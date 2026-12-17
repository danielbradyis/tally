// Statistics batch 24 (9 Dec 2026): the operational model, biphasic and bell-shaped dose-response (10.7), benchmark dose model
// averaging and the hybrid BMR (10.15), conjoint AMCE (9.14), serial mediators and second-stage moderated mediation (8.23).
// References: refs-sb24-*.json, made by make_refs_sb24_*.py (NumPy 2.5.5, SciPy 1.18.1, statsmodels 0.15.0) from the published
// formulas, on tally/docs/jobs/stats-batch-24-2026-12-09/data-sb24-*.json. The engine's answers were saved there first
// (engine-answers-sb24-*.json) before any reference was written.
// MIT, Copyright (c) 2026 Daniel Brady.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load } from '../index.mjs';

const J = f => JSON.parse(readFileSync(new URL(f, import.meta.url), 'utf8'));
const DD = J('../../../docs/jobs/stats-batch-24-2026-12-09/data-sb24-dose.json'), RD = J('./refs-sb24-dose.json');
const near = (got, want, tol, what) => assert.ok(Number.isFinite(got) && Math.abs(got - want) <= tol * Math.max(1, Math.abs(want)), `${what}: ${got} vs ${want}`);
const rel = (got, want, tol, what) => assert.ok(Number.isFinite(got) && Math.abs(got - want) <= tol * Math.abs(want), `${what}: ${got} vs ${want}`);
const A = await load();
const timed = f => { const t = Date.now(); const r = f(); return [r, Date.now() - t]; };
const no = (r, reason, what) => { assert.equal(r.ok, false, what); assert.equal(r.reason, reason, `${what}: ${r.reason}`); };

// ---------------------------------------------------------------- 10.7
function sameCurve(r, w, what) {
  assert.equal(r.ok, true, `${what}: ${r.reason}`);
  near(r.rss, w.rss, 1e-9, what + ' rss');
  r.parameters.forEach((p, i) => { near(p.estimate, w.estimate[i], 1e-6, `${what} ${p.name}`); rel(p.se, w.se[i], 1e-5, `${what} se ${p.name}`); });
  assert.ok(r.startsAgreeing >= 2, what + ' starts');
}
test('10.7 biphasic and bell-shaped curves equal a global reference (differential evolution, then least squares)', () => {
  sameCurve(A.dose_biphasic(DD.biphasic), RD.biphasic, 'biphasic');
  sameCurve(A.dose_bell(DD.bell), RD.bell, 'bell');
  sameCurve(A.dose_bell(DD.bell2), RD.bell2, 'inverted bell');
});
test('10.7 operational model: shared KA, Em, n with tau per curve, and Em held fixed for one partial agonist', () => {
  for (const [r, w, what] of [[A.operational_model(DD.operational), RD.operational, 'three curves'],
    [A.operational_model({ curves: DD.partial.curves }, { em: DD.partial.em }), RD.partial, 'partial agonist']]) {
    sameCurve(r, w, what);
    r.curves.forEach((c, j) => {
      for (const k of ['logEC50', 'emax', 'logTauOverKA']) { near(c[k].estimate, w.curves[j][k][0], 1e-6, `${what} ${k}`); rel(c[k].se, w.curves[j][k][1], 1e-5, `${what} se ${k}`); }
    });
  }
});
test('10.7 the answer does not depend on the units of dose or response', () => {
  const base = A.dose_bell(DD.bell);
  const r = A.dose_bell({ x: DD.bell.x.map(v => v * 1e6), y: DD.bell.y.map(v => v * 1e-6 + 1e6) });
  assert.equal(r.ok, true, r.reason);
  near(r.parameters[3].estimate, base.parameters[3].estimate + 6, 1e-6, 'logEC50_1 moves by 6');
  rel(r.parameters[4].estimate, base.parameters[4].estimate, 1e-6, 'hill1');
  rel(r.parameters[1].estimate - 1e6, base.parameters[1].estimate * 1e-6, 1e-4, 'peak');
  const o = A.operational_model({ curves: DD.operational.curves.map(c => ({ ...c, x: c.x.map(v => v * 1e-3), y: c.y.map(v => v + 1e6) })) });
  near(o.parameters[2].estimate, A.operational_model(DD.operational).parameters[2].estimate - 3, 1e-6, 'logKA moves by -3');
});
test('10.7 refusals', () => {
  const x = DD.bell.x;
  no(A.dose_bell({ x, y: x.map(() => 0.1).map((v, i) => (i % 2 ? 0.3 - 0.2 : v)) }), 'y_constant', 'rounding-constant y');
  assert.equal(A.dose_bell({ x, y: DD.bell.y.map(v => 1e6 + v * 1e-3) }).ok, true, 'large mean, small spread');
  no(A.dose_bell({ x: x.slice(0, 5), y: DD.bell.y.slice(0, 5) }), 'too_few_doses', 'five doses');
  no(A.dose_bell({ x: [...x.slice(0, -1), -1], y: DD.bell.y }), 'bad_dose', 'negative dose');
  no(A.dose_bell({ x: [...x.slice(0, -2), 0.1, 0.3 - 0.2], y: DD.bell.y }), 'doses_differ_only_by_rounding', 'near-tied doses');
  no(A.dose_biphasic({ x, y: DD.bell.y.slice(1) }), 'lengths_differ', 'lengths');
  no(A.operational_model({ curves: [DD.operational.curves[0]] }), 'em_needed_for_one_curve', 'one curve, Em free');
  no(A.operational_model({ curves: [{ ...DD.operational.curves[0], name: '__proto__' }, DD.operational.curves[1]] }), 'bad_curve_name', '__proto__');
  no(A.operational_model({ curves: [DD.operational.curves[0], { ...DD.operational.curves[1], name: 'c0' }] }), 'bad_curve_name', 'repeated name');
  no(A.operational_model(DD.operational, { em: 'x' }), 'bad_em', 'em');
  no(A.dose_bell(DD.bell, { level: 2 }), 'bad_level', 'level');
  const big = Array.from({ length: 5001 }, (_, i) => 10 ** (-9 + 5 * i / 5000));
  no(A.dose_bell({ x: big, y: big.map((v, i) => i % 7) }), 'too_large', 'rows');
});
test('10.7 slowest allowed cases, timed alone', () => {
  let s = 3; const rn = () => { s = (s * 16807) % 2147483647; return s / 2147483647 - 0.5; };
  const op = (a, tau) => 2 + 98 * (tau * a) ** 1.2 / ((a + 1e-6) ** 1.2 + (tau * a) ** 1.2);
  const curves = Array.from({ length: 10 }, (_, j) => { const x = Array.from({ length: 100 }, (_, i) => 10 ** (-10 + 6 * (i % 50) / 49 + j * 1e-4 + i * 1e-7)); return { name: 'c' + j, x, y: x.map(a => op(a, 10 ** (2 - j * 0.3)) + 3 * rn()) }; });
  const [r, ms] = timed(() => A.operational_model({ curves }));
  assert.equal(r.ok, true, r.reason); assert.ok(ms < 3000, `operational model, 10 curves, 1000 rows: ${ms} ms`);
  const x = Array.from({ length: 5000 }, (_, i) => 10 ** (-10 + 6 * i / 4999)), y = x.map(v => 10 + 80 / (1 + 10 ** ((-7.5 - Math.log10(v)) * 1.3)) - 70 / (1 + 10 ** ((-5 - Math.log10(v)) * 1.1)) + 4 * rn());
  const [r2, ms2] = timed(() => A.dose_bell({ x, y }));
  assert.equal(r2.ok, true, r2.reason); assert.ok(ms2 < 3000, `bell, 5000 rows: ${ms2} ms`);
  const [, ms3] = timed(() => A.dose_biphasic({ x, y }));
  assert.ok(ms3 < 3000, `biphasic, 5000 rows: ${ms3} ms`);
  console.log(`# timings: operational ${ms} ms, bell ${ms2} ms, biphasic ${ms3} ms`);
});
