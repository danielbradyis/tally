// Job stats-g10-s2 (rows 10.4, 10.5, 10.8, 10.9, 10.17, 10.18, 10.20): the stored engine answers agree with the independent reference (SciPy, written from the published formulas),
// and the engine today still gives the stored answers. Decisions: docs/jobs/g10-s2/DECISIONS.md.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { load } from '../engine/results/index.mjs';
const J = f => JSON.parse(readFileSync(new URL('../docs/jobs/g10-s2/' + f, import.meta.url), 'utf8'));
const E = J('engine-answers.json'), R = J('reference-answers.json'), D = J('datasets.json'), A = await load();
test('every quantity on screen agrees with the reference (compare.mjs exits 0: no material difference)', () => {
  const o = execFileSync(process.execPath, [new URL('../docs/jobs/g10-s2/compare.mjs', import.meta.url).pathname], { encoding: 'utf8' });
  assert.match(o, /\d+ checks, 0 differences/);
});
test('the reference covers every saved answer', () => { for (const k of Object.keys(E)) assert.ok(R[k], 'reference for ' + k); for (const f of Object.keys(E.forms)) assert.ok(R.forms[f], f); });
const near = (a, b, tol, w) => assert.ok(Math.abs(a - b) <= tol * Math.max(Math.abs(b), 1e-9), `${w}: ${a} vs ${b}`);
test('the engine today reproduces the stored answers', () => {
  near(A.inhibition(D.inh_competitive, { level: 0.95 }).models[0].parameters[2].estimate, E.inh_competitive.models[0].parameters[2].estimate, 1e-9, 'Ki');
  near(A.logisticgrowth(D.logistic, { level: 0.95 }).parameters[1].estimate, E.logistic.parameters[1].estimate, 1e-9, 'k');
  for (const f of Object.keys(D.forms)) near(A['curve-form']({ form: f, ...D.forms[f] }, { level: 0.95 }).rss, E.forms[f].rss, 1e-9, f);
  near(A.user_equation_fit({ equation: D.user_decay.equation, x: D.user_decay.x, y: D.user_decay.y }, { starts: D.user_decay.starts }).estimates.k, E.user_decay.estimates.k, 1e-9, 'k');
  near(A.linearplateau(D.linplat, { level: 0.95 }).derived.plateau.estimate, E.linplat.derived.plateau.estimate, 1e-9, 'plateau');
  near(A.quadraticplateau(D.quadplat, { level: 0.95 }).derived.joinPoint.estimate, E.quadplat.derived.joinPoint.estimate, 1e-9, 'join');
  near(A.von_bertalanffy(D.vonb, { level: 0.95 }).estimates.Linf, E.vonb.estimates.Linf, 1e-9, 'Linf');
  near(A.doseresponse(D.doseresp, {}).effect.estimate, E.doseresp.effect.estimate, 1e-9, 'ED50');
});
