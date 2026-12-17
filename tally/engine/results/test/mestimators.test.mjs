// Batch 4, group 3 (24 Nov 2026): M-estimates of location against R 4.3.3 MASS (huber, hubers, rlm; the stored values
// are the fully converged ones) and astropy biweight_location (refs-batch4.json cases 1.5.mest.*).
// Run: node --test engine/results/test/mestimators.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load } from '../describe.mjs';

const D = await load();
const REF = new Map(JSON.parse(readFileSync(new URL('./refs-batch4.json', import.meta.url), 'utf8')).cases.map(c => [c.id, c]));
const near = (got, want, tol, what) => assert.ok(Number.isFinite(got) && Math.abs(got - want) <= tol.abs + tol.rel * Math.abs(want), `${what}: ${got} vs ${want}`);
const T = { rel: 1e-8, abs: 1e-10 };
const sound = (r, what) => {
  const scan = (v, path) => { if (typeof v === 'number') assert.ok(Number.isFinite(v), `${what}${path} = ${v}`); else if (v && typeof v === 'object') for (const k of Object.keys(v)) scan(v[k], path + '.' + k); };
  scan(r, ''); assert.deepEqual(JSON.parse(JSON.stringify(r)), r, what + ': JSON round trip');
};

for (const id of ['1.5.mest.clean', '1.5.mest.outliers']) test(id + ': Huber (MASS::huber, hubers), Tukey biweight and Huber by rlm with SEs, one-step biweight (astropy)', () => {
  const c = REF.get(id), e = c.expect, r = D.mEstimators(c.args.y);
  assert.equal(r.ok, true, r.reason); assert.equal(r.n, e.n); near(r.median, e.median, c.tol, 'median'); near(r.madScaled, e.madR, c.tol, 'MAD');
  assert.equal(r.huber.method, 'huber_k_1.5_mad_scale_as_mass_huber'); near(r.huber.location, e.huberK15.mu, c.tol, 'huber mu'); near(r.huber.scale, e.huberK15.s, c.tol, 'huber s'); assert.equal(r.huber.converged, true);
  assert.equal(r.huberProposal2.method, 'huber_proposal_2_k_1.5_as_mass_hubers'); near(r.huberProposal2.location, e.hubersK15.mu, c.tol, 'hubers mu'); near(r.huberProposal2.scale, e.hubersK15.s, c.tol, 'hubers s');
  assert.equal(r.biweight.method, 'tukey_biweight_c_4.685_as_mass_rlm_psi_bisquare'); near(r.biweight.location, e.rlmBisquareC4685.mu, c.tol, 'biweight mu'); near(r.biweight.scale, e.rlmBisquareC4685.scale, c.tol, 'biweight scale');
  near(r.biweight.se, e.rlmBisquareC4685.se, c.tol, 'biweight SE'); assert.equal(r.biweight.df, e.rlmBisquareC4685.residualDf); assert.equal(r.biweight.converged, true);
  near(r.biweight.location / r.biweight.se, e.rlmBisquareC4685.tValue, c.tol, 'biweight t');
  near(r.huberRlm.location, e.rlmHuberK1345.mu, c.tol, 'rlm huber mu'); near(r.huberRlm.scale, e.rlmHuberK1345.scale, c.tol, 'rlm huber scale'); near(r.huberRlm.se, e.rlmHuberK1345.se, c.tol, 'rlm huber SE');
  near(r.biweightOneStep.location, e.biweightC6, c.tol, 'one-step biweight');
  // R's default stopping rules give other digits: the converged value is the one returned (the notes say so)
  assert.ok(Math.abs(r.biweight.location - e.rlmBisquareC4685.rlmDefault.mu) > 1e-6 * Math.abs(r.biweight.location), 'not the rlm default');
  assert.ok(r.notes.includes('r_rlm_default_stops_at_1e-4_and_differs_in_5th_digit')); assert.deepEqual(r.warnings, []); sound(r, id);
  // the estimating equations hold at the answers: sum psi((y - mu) / s) = 0
  const y = c.args.y, psiH = (u, k) => Math.max(-k, Math.min(k, u)), psiB = u => (Math.abs(u) < 4.685 ? u * (1 - (u / 4.685) ** 2) ** 2 : 0);
  const sumPsi = (mu, s, f) => y.reduce((t, v) => t + f((v - mu) / s), 0);
  assert.ok(Math.abs(sumPsi(r.huber.location, r.huber.scale, u => psiH(u, 1.5))) < 1e-8, 'huber root');
  assert.ok(Math.abs(sumPsi(r.huberProposal2.location, r.huberProposal2.scale, u => psiH(u, 1.5))) < 1e-8, 'proposal 2 root');
  assert.ok(Math.abs(sumPsi(r.biweight.location, r.biweight.scale, psiB)) < 1e-7, 'biweight root');
  assert.ok(Math.abs(sumPsi(r.huberRlm.location, r.huberRlm.scale, u => psiH(u, 1.345))) < 1e-7, 'rlm huber root');
});

test('1.5.mest.tied: MAD = 0 is refused as scale_zero (R: huber stops, hubers returns the median with s = 0, rlm returns 5.00018, all without a warning)', () => {
  const c = REF.get('1.5.mest.tied'), r = D.mEstimators(c.args.y);
  assert.equal(r.ok, false); assert.equal(r.reason, 'scale_zero'); assert.equal(r.huber, undefined); assert.equal(r.biweight, undefined); assert.equal(r.n, 11);
  assert.equal(D.mEstimators([3, 3, 3, 3]).reason, 'scale_zero'); assert.equal(D.mEstimators([1, 2]).reason, 'fewer_than_3_values');
});

test('rules that always hold: every location moves with a shift and a factor, every scale only with the factor; row order changes nothing', () => {
  const y = REF.get('1.5.mest.outliers').args.y, r = D.mEstimators(y);
  for (const [a, b] of [[2.5, 40], [-3, 7], [0.001, -5]]) {
    const m = D.mEstimators(y.map(v => a * v + b));
    for (const k of ['huber', 'huberProposal2', 'biweight', 'huberRlm', 'biweightOneStep']) {
      near(m[k].location, a * r[k].location + b, T, `${k} location (${a}, ${b})`);
      if (r[k].scale !== undefined) near(m[k].scale, Math.abs(a) * r[k].scale, T, `${k} scale`);
      if (r[k].se !== undefined) near(m[k].se, Math.abs(a) * r[k].se, T, `${k} SE`);
    }
  }
  const rev = D.mEstimators([...y].reverse());
  for (const k of ['huber', 'huberProposal2', 'biweight', 'huberRlm', 'biweightOneStep']) near(rev[k].location, r[k].location, T, k + ' order');
  // the two far values (12) pull the mean, not the M-estimates: each lies nearer the median than the mean does
  const e = REF.get('1.5.mest.outliers').expect;
  for (const k of ['huber', 'huberProposal2', 'biweight', 'huberRlm']) assert.ok(Math.abs(r[k].location - e.median) < Math.abs(e.mean - e.median), k);
  // symmetric data: every estimate is the centre
  const s = D.mEstimators([-9, -4, -2, -1, 0, 1, 2, 4, 9].map(v => v + 50));
  for (const k of ['huber', 'huberProposal2', 'biweight', 'huberRlm', 'biweightOneStep']) near(s[k].location, 50, T, k + ' symmetric');
});

test('awkward inputs: a result with finite numbers, or a refusal with a reason; a missing SE is null with a reason', () => {
  const sets = [[1, 2, 3], [1, 2, 3, 1e9], [0, 0, 1, 1, 5], [1, 1, 2, 2, 3, 3, 100, 100], [1e-300, 2e-300, 3e-300, 5e-300], [1e70, 2e70, 4e70, -3e70], [-1, 0, 1, 1000, -1000, 2, -2], [1, 2, 2, 2, 3], [5, 5, 5, 6, 7, 8, 9],
    [0, 1, 1, 1, 1, 2, 50, 51, 52, 53]];
  for (const y of sets) {
    const r = D.mEstimators(y), what = JSON.stringify(y);
    sound(r, what);
    if (!r.ok) { assert.equal(typeof r.reason, 'string'); continue; }
    for (const k of ['huber', 'huberProposal2', 'huberRlm']) assert.ok(r[k].location >= Math.min(...y) && r[k].location <= Math.max(...y), what + ' ' + k);
    for (const k of ['biweight', 'huberRlm']) if (r[k]) { if (r[k].se === null) assert.equal(typeof r[k].seReason, 'string', what); else assert.ok(r[k].se > 0, what + ' ' + k + ' se'); }
    if (r.biweight === null) assert.equal(typeof r.biweightReason, 'string');
    for (const k of ['huber', 'huberProposal2', 'biweight', 'huberRlm']) if (r[k] && !r[k].converged) assert.ok(r.warnings.includes(k + '_not_converged'), what);
  }
});
