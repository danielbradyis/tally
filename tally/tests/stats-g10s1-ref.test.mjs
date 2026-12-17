// Job stats-g10-s1 (rows 10.6 and 10.7): the stored engine answers agree with the independent reference (SciPy, statsmodels, written from the published formulas),
// and the engine today still gives the stored answers. Decisions: docs/jobs/g10-s1/DECISIONS.md.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { load } from '../engine/results/index.mjs';
const J = f => JSON.parse(readFileSync(new URL('../docs/jobs/g10-s1/' + f, import.meta.url), 'utf8'));
const E = J('engine-answers.json'), R = J('reference-answers.json'), D = J('datasets.json'), A = await load();
test('every quantity on screen agrees with the reference (compare.mjs exits 0: no material difference)', () => {
  const o = execFileSync(process.execPath, [new URL('../docs/jobs/g10-s1/compare.mjs', import.meta.url).pathname], { encoding: 'utf8' });
  assert.match(o, /\d+ checks, 0 differences/);
});
test('the reference covers every saved answer', () => { for (const k of Object.keys(E)) if (!/_one_phase$/.test(k)) assert.ok(R[k], 'reference for ' + k); });
const near = (a, b, tol, w) => assert.ok(Math.abs(a - b) <= tol * Math.max(Math.abs(b), 1e-9), `${w}: ${a} vs ${b}`);
test('the engine today reproduces the stored answers', () => {
  near(A.binding_saturation(D.sat_specific, { model: 'specific', level: 0.95 }).estimates.Kd, E.saturation_specific.estimates.Kd, 1e-9, 'Kd');
  near(A.binding_saturation(D.sat_total, { model: 'total', level: 0.95 }).estimates.NS, E.saturation_total.estimates.NS, 1e-9, 'NS');
  near(A.binding_competitive({ ...D.competitive, radioligand: 2, kd: 0.8 }, { level: 0.95 }).Ki, E.competitive_ki.Ki, 1e-9, 'Ki');
  near(A.binding_association({ ...D.association, ligand: 5, koff: 0.05 }, { level: 0.95 }).kon, E.association_kon.kon, 1e-9, 'kon');
  near(A.binding_dissociation(D.dissociation, { level: 0.95 }).halfLife, E.dissociation.halfLife, 1e-9, 'half-life');
  near(A.schild(D.schild_ratio, { level: 0.95 }).pA2, E.schild_ratio.pA2, 1e-9, 'pA2');
  near(A.operational_model(D.operational, { level: 0.95 }).parameters[2].estimate, E.operational_three.parameters[2].estimate, 1e-9, 'logKA');
  near(A.dose_biphasic(D.biphasic, { level: 0.95 }).parameters[3].estimate, E.biphasic.parameters[3].estimate, 1e-9, 'logEC50_1');
  near(A.dose_bell(D.bell, { level: 0.95 }).parameters[5].estimate, E.bell.parameters[5].estimate, 1e-9, 'logEC50_2');
  for (const [id, f] of [['dose_biphasic', 'biphasic_one_phase'], ['dose_bell', 'bell_one_phase']]) { const r = A[id](D.onephase, { level: 0.95 }); assert.equal(r.reason, 'not_identifiable'); assert.equal(E[f].reason, 'not_identifiable'); }
});
