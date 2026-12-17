// Competing risks (cif.mjs) against R cmprsk 2.2.12 (G6.cif.1 and test/cif-checks.json) and lifelines.
// Run: npm test (from tally/engine/survival). Remake the checks: Rscript test/make-cif-checks.R, then
// python3 test/make-cif-lifelines.py (both from test/).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { createCompetingRisks } from '../cif.mjs';

const here = (p) => new URL(p, import.meta.url);
const json = (p) => JSON.parse(readFileSync(here(p), 'utf8'));
const RV = '../../../docs/research/2026-11-16 R reference values/';
const G6 = json(RV + 'refs-glmm-surv-svy-causal.json').cases.find((c) => c.id === 'G6.cif.1');
const CK = json('cif-checks.json');
const la = await loadLinalg(readFileSync(here('../../linalg/pkg/tally_linalg.wasm')));
const dist = await loadDist();
const cr = createCompetingRisks({ la, dist });

const rel = (a, b) => Math.abs(a - b) / Math.max(Math.abs(b), 1e-300);
const near = (what, a, b, tol) => assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${what}: ${a} vs ${b}`);
const nearRel = (what, a, b, tol) => assert.ok(rel(a, b) <= tol || Math.abs(a - b) < 1e-15, `${what}: ${a} vs ${b} (rel ${rel(a, b)})`);
const G6data = { time: G6.args[0].time, status: G6.args[0].status, group: G6.args[0].group };
const E = G6.expect;
// cuminc keys are "group cause"; its curves repeat each time (step plot) and start at 0.
// Compared at cuminc's own times (the times of that cause's events), reading our curve as a step function.
const arr = (v) => (Array.isArray(v) ? v : [v]);
const rPoints = (curves, key) => { const c = curves.find((k) => k.key === key); return arr(c.time).map((t, j) => [t, arr(c.est)[j], arr(c.var)[j], c.lower ? arr(c.lower)[j] : undefined, c.lower ? arr(c.upper)[j] : undefined]).filter(([t], j, all) => t > 0 && (j + 1 === all.length || all[j + 1][0] !== t)); }; // the value after each jump
const stepAt = (c, t) => { let k = -1; for (let j = 0; j < c.time.length && c.time[j] <= t; j++) k = j; return k < 0 ? [0, 0, NaN, NaN] : [c.estimate[k], c.variance[k], c.lower[k], c.upper[k]]; };
const sameLimit = (what, a, r) => (r === 'NA' || r == null ? assert.ok(Number.isNaN(a), what + ': ' + a + ' vs NA') : nearRel(what, a, r, 1e-9));

test('G6.cif.1: cumulative incidence and its SE at 2 to 12 days, both groups and causes (cmprsk cuminc, 1e-9)', () => {
  const r = cr.cuminc(G6data, { at: G6.args[1].times });
  assert.equal(r.ok, true);
  assert.deepEqual(r.causes, [1, 2]); assert.deepEqual(r.groups, ['A', 'B']);
  let n = 0;
  for (const c of r.curves) for (const a of c.at) {
    nearRel(`cif ${c.group} ${c.cause} t${a.time}`, a.estimate, E[`cif.${c.group}.cause${c.cause}.t${a.time}`], 1e-9);
    nearRel(`se ${c.group} ${c.cause} t${a.time}`, a.se, E[`cifSe.${c.group}.cause${c.cause}.t${a.time}`], 1e-9);
    n += 2;
  }
  assert.equal(n, 48);
});

test('cumulative incidence, variance and log(-log) limits (formula computed again in R from cuminc output) at every step: 5 random cases, 2 to 4 groups, 2 and 3 causes, ties, censoring (cmprsk, 1e-9)', () => {
  let n = 0;
  for (const k of CK.cases) {
    const d = k.data, r = cr.cuminc({ time: d.time, status: d.status, group: d.group });
    for (const c of r.curves) {
      for (const [t, e, v, lo, hi] of rPoints(k.curves, `${c.group} ${c.cause}`)) {
        const [a, b, l, u] = stepAt(c, t); nearRel('estimate', a, e, 1e-9); near('variance', b, v, 1e-12);
        sameLimit('lower', l, lo); sameLimit('upper', u, hi); n++;
      }
    }
  }
  assert.ok(n > 150, 'checked ' + n);
});

test('untied case: R cuminc and lifelines AalenJohansenFitter agree with the estimate; one group (no group column)', () => {
  const u = CK.untied, r = cr.cuminc({ time: u.data.time, status: u.data.status });
  assert.equal(r.groups, null); assert.equal(r.tests, null);
  for (const c of r.curves) {
    for (const [t, e, v] of rPoints(u.curves, `1 ${c.cause}`)) { const [a, b] = stepAt(c, t); nearRel('R estimate', a, e, 1e-9); near('R variance', b, v, 1e-12); }
    const L = u.lifelines.curves[String(c.cause)];
    L.time.forEach((t, j) => nearRel('lifelines estimate', stepAt(c, t)[0], L.est[j], 1e-9));
  }
});

test('cumulative incidence by hand: one step is the binomial with n - 1; a last subject alone; log(-log) limits; reading times', () => {
  // n = 10: 2 of cause 1 and 1 of cause 2 at t = 1, the rest censored at 2: var F1 = 0.2 x 0.8 / 9 (cuminc gives 0.0177777...).
  const r = cr.cuminc({ time: [1, 1, 1, 2, 2, 2, 2, 2, 2, 2], status: [1, 1, 2, 0, 0, 0, 0, 0, 0, 0] }, { at: [0.5, 1, 5] });
  const c1 = r.curves.find((c) => c.cause === 1);
  near('F1', c1.estimate[0], 0.2, 1e-15); near('var', c1.variance[0], 0.16 / 9, 1e-15);
  const z = dist.normInv(0.975), m = (z * Math.sqrt(0.16 / 9)) / (0.2 * Math.log(0.2));
  near('lower', c1.lower[0], 0.2 ** Math.exp(-m), 1e-15); near('upper', c1.upper[0], 0.2 ** Math.exp(m), 1e-15);
  assert.ok(c1.lower[0] < 0.2 && c1.upper[0] > 0.2);
  // engine-fix-3b: at t = 5, past the last follow-up time 2, was 0.2; now NaN with beyondFollowUp (cmprsk timepoints: NA)
  assert.deepEqual(c1.at.map((a) => a.estimate), [0, 0.2, NaN]); assert.equal(c1.at[2].beyondFollowUp, true);
  assert.ok(Number.isNaN(c1.at[0].lower));
  // The last subject alone at risk: the variance gains S(t-)^2 (cuminc, 0.0397439955844512 at t = 6).
  const t = [1, 1, 1, 1, 2, 2, 3, 3, 3, 4, 5, 5, 6], s = [1, 2, 2, 0, 1, 2, 1, 1, 2, 0, 2, 1, 1];
  const last = cr.cuminc({ time: t, status: s }).curves.find((c) => c.cause === 1);
  nearRel('var at 6', last.variance.at(-1), 0.039743995584451186, 1e-12);
  nearRel('var at 2 (two causes tied, no covariance)', last.variance[1], 0.012114349721187327, 1e-12);
});

test('G6.cif.1: Gray\'s test for each cause (cmprsk, 1e-8)', () => {
  const r = cr.cuminc(G6data);
  for (const k of [1, 2]) {
    const t = r.tests.find((x) => x.cause === k);
    nearRel('stat ' + k, t.statistic, E[`gray.cause${k}.stat`], 1e-8);
    assert.equal(t.df, E[`gray.cause${k}.df`]);
    nearRel('p ' + k, t.p, E[`gray.cause${k}.p`], 1e-7);
  }
});

test('Gray\'s test: 5 random cases with 2 to 4 groups, 2 and 3 causes, plain and stratified (cmprsk, 1e-8)', () => {
  for (const k of CK.cases) {
    const d = k.data;
    k.gray.cause.forEach((cs, j) => {
      const cause = Number(cs);
      const a = cr.gray({ time: d.time, status: d.status, group: d.group }, { cause });
      nearRel('stat', a.statistic, k.gray.stat[j], 1e-8); assert.equal(a.df, k.gray.df[j]); nearRel('p', a.p, k.gray.p[j], 1e-7);
      const b = cr.gray({ time: d.time, status: d.status, group: d.group, strata: d.strata }, { cause });
      nearRel('stratified stat', b.statistic, k.grayStrata.stat[j], 1e-8); nearRel('stratified p', b.p, k.grayStrata.p[j], 1e-7);
    });
  }
});

test('G6.cif.1: Fine-Gray for cause 1, group B against A (cmprsk crr)', () => {
  const f = cr.crr({ time: G6data.time, status: G6data.status, x: { groupB: G6data.group.map((g) => (g === 'B' ? 1 : 0)) } }, { cause: 1 });
  assert.equal(f.ok, true);
  // The stored crr ran with its default convergence (gtol 1e-6): coefficient and P agree to 1e-5 (the stored tolerance).
  nearRel('coef (stored)', f.coef[0], E['fineGray.coef'], G6.tol.relFineGray);
  nearRel('shr (stored)', f.shr[0], E['fineGray.shr'], G6.tol.relFineGray);
  nearRel('z (stored)', f.z[0], E['fineGray.z'], G6.tol.relFineGray);
  nearRel('p (stored)', f.p[0], E['fineGray.p'], 2e-5);
  nearRel('se (stored)', f.se[0], E['fineGray.se'], G6.tol.relFineGray);
  nearRel('log pseudo-likelihood', f.logPseudoLik, E['fineGray.logPseudoLik'], 1e-10);
  // Refitted in R with gtol 1e-12: everything to 1e-9.
  nearRel('coef (tight)', f.coef[0], CK.storedTight.coef, 1e-9);
  nearRel('se (tight)', f.se[0], CK.storedTight.se, 1e-9);
  assert.ok(rel(f.coef[0], CK.storedTight.coef) < rel(f.coef[0], E['fineGray.coef']));
});

test('Fine-Gray: 5 random cases, two covariates for cause 1 and one for cause 2; full sandwich covariance (cmprsk crr, gtol 1e-12)', () => {
  for (const k of CK.cases) {
    const d = k.data;
    const f = cr.crr({ time: d.time, status: d.status, x: { x1: d.x1, x2: d.x2 } }, { cause: 1 });
    f.coef.forEach((b, a) => nearRel('coef', b, k.crr.coef[a], 1e-8));
    f.vcov.flat().forEach((v, a) => nearRel('vcov', v, k.crr.var[a], 1e-8)); // symmetric, so the order does not matter
    nearRel('loglik', f.logPseudoLik, k.crr.loglik, 1e-10); nearRel('null loglik', f.logPseudoLikNull, k.crr['loglik.null'], 1e-10);
    const g = cr.crr({ time: d.time, status: d.status, x: { x1: d.x1 } }, { cause: 2 });
    nearRel('cause 2 coef', g.coef[0], arr(k.crr2.coef)[0], 1e-8); nearRel('cause 2 var', g.vcov[0][0], arr(k.crr2.var)[0], 1e-8);
  }
});

test('Fine-Gray: row order, a shifted covariate, no censoring (cmprsk crr), a hard start', () => {
  const d = CK.cases[0].data, n = d.time.length;
  const base = cr.crr({ time: d.time, status: d.status, x: { x1: d.x1 } }, { cause: 1 });
  const perm = Array.from({ length: n }, (_, i) => (i * 7) % n);
  const re = cr.crr({ time: perm.map((i) => d.time[i]), status: perm.map((i) => d.status[i]), x: { x1: perm.map((i) => d.x1[i] + 3) } }, { cause: 1 });
  near('coef', re.coef[0], base.coef[0], 1e-10); near('se', re.se[0], base.se[0], 1e-10);
  // No censoring: every weight is 1 and the G term is 0; a cause-2 row stays in every later risk set (crr, gtol 1e-12).
  // (Random case 5 of cif-checks.json has no censoring either.)
  const t = [1, 2, 2, 3, 4, 5, 6, 6, 7, 8], s = [1, 2, 1, 1, 2, 1, 2, 1, 1, 2], x = [0, 1, 1, 0, 1, 0, 1, 1, 0, 0];
  const f = cr.crr({ time: t, status: s, x: { x } }, { cause: 1 });
  nearRel('coef', f.coef[0], CK.noCensoring.coef, 1e-9); nearRel('se', f.se[0], CK.noCensoring.se, 1e-9);
  // Step halving: a covariate on a large scale with early events (the first Newton step overshoots).
  const big = cr.crr({ time: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], status: [1, 1, 2, 1, 0, 1, 2, 1, 0, 1], x: { z: [9, 8, 1, 7, -2, 3, 0, -5, 2, -9] } }, { cause: 1 });
  assert.equal(big.ok, true); assert.ok(big.logPseudoLik >= big.logPseudoLikNull);
});

test('refusals and bad input', () => {
  assert.deepEqual(cr.cuminc({ time: [1, 2], status: [0, 0] }), { ok: false, reason: 'no-events' });
  assert.equal(cr.crr({ time: [1, 2, 3], status: [2, 0, 2], x: { a: [1, 2, 3] } }, { cause: 1 }).reason, 'no-events');
  assert.equal(cr.crr({ time: [1, 2, 3, 4], status: [1, 1, 2, 0], x: { a: [1, 1, 1, 1] } }, { cause: 1 }).reason, 'rank-lost');
  assert.throws(() => cr.cuminc({ time: [1, NaN], status: [1, 0] }), TypeError);
  assert.throws(() => cr.cuminc({ time: [1, 2], status: [1, null] }), TypeError);
  assert.throws(() => cr.cuminc({ time: [1, 2], status: [1, 0], group: ['a'] }), TypeError);
  assert.throws(() => cr.crr({ time: [1, 2], status: [1, 0], x: { a: [1, NaN] } }), TypeError);
  assert.throws(() => createCompetingRisks({}), TypeError);
  // String cause codes and another censoring code.
  const r = cr.cuminc({ time: [1, 2, 3, 4], status: ['relapse', 'death', 'cens', 'relapse'] }, { censored: 'cens' });
  assert.deepEqual(r.causes, ['death', 'relapse']);
  // A group whose subjects all leave before any event: cmprsk reports stat -1, pv 1 (no information).
  assert.equal(cr.gray({ time: [3, 4, 5, 1, 1], status: [1, 2, 1, 0, 0], group: ['a', 'a', 'a', 'b', 'b'] }, { cause: 1 }).reason, 'variance-singular');
  // A group with only censored rows but at risk at event times: a usable test (cuminc 0.4, P 0.527089256865538).
  const cen = cr.gray({ time: [1, 2, 3, 4, 5, 1, 2], status: [1, 2, 1, 2, 1, 0, 0], group: ['a', 'a', 'a', 'a', 'a', 'b', 'b'] }, { cause: 1 });
  nearRel('censored-only group', cen.statistic, 0.4, 1e-12); nearRel('its P', cen.p, 0.527089256865538, 1e-12);
  const one = cr.gray({ time: [1, 2, 3], status: [1, 1, 0], group: ['a', 'a', 'a'] }, { cause: 1 });
  assert.equal(one.reason, 'one-group');
});
