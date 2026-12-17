// QC part 7: run-rule ARL, SDRL and run-length percentiles by Markov chain (arl.runs), and seeded simulation
// (arl.runsSimulate). Reference numbers: refs-qc6.json from make_refs_qc6.R (R 4.3.3, Matrix 1.6.5): an independent
// chain built from one automaton per rule (Champ and Woodall 1987), and vectorised seeded simulations of 1e6 runs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load } from '../../distributions/module/tally_dist.mjs';
import { createQc } from '../index.mjs';

const R = JSON.parse(readFileSync(new URL('refs-qc6.json', import.meta.url), 'utf8'));
const qc = createQc({ dist: await load() });
const near = (got, want, rel, label) => assert.ok(Number.isFinite(got) && Math.abs(got - want) <= rel * Math.abs(want), `${label}: got ${got}, expected ${want}`);

test('chain ARL, SDRL and percentiles against the independent R chain (1e-10; percentiles exact)', () => {
  let n = 0;
  for (const [name, set] of Object.entries(R.chain)) {
    for (const c of set.cases) {
      const r = qc.arl.runs({ ruleIds: [].concat(set.ruleIds), shift: c.shift, history: set.history });
      const lab = `${name} shift ${c.shift}`;
      near(r.arl, c.arl, 1e-10, `${lab} ARL`); near(r.sdrl, c.sdrl, 1e-10, `${lab} SDRL`);
      for (const [p, t] of Object.entries(c.percentiles)) assert.equal(r.percentiles[p], t, `${lab} percentile ${p}`);
      n += 2 + Object.keys(c.percentiles).length;
    }
  }
  assert.ok(n > 500, `${n} values`);
});

test('chain and engine simulation against the R simulations (1e6 runs) within 3 standard errors', () => {
  for (const s of R.sim) {
    const lab = `${s.ruleIds.join(',')} shift ${s.shift}`;
    const zone = !s.ruleIds.some(id => id === 'N3' || id === 'N4');
    if (zone) {
      const r = qc.arl.runs({ ruleIds: s.ruleIds, shift: s.shift });
      assert.ok(Math.abs(r.arl - s.arl) < 3 * s.se, `${lab}: chain ARL ${r.arl} vs ${s.arl} +/- ${s.se}`);
      assert.ok(Math.abs(r.sdrl - s.sdrl) < 3 * s.sdrlSe, `${lab}: chain SDRL ${r.sdrl} vs ${s.sdrl} +/- ${s.sdrlSe}`);
    } else {
      assert.equal(qc.arl.runs({ ruleIds: s.ruleIds, shift: s.shift }).error, 'rule_not_zone_based');
      const e = qc.arl.runsSimulate({ ruleIds: s.ruleIds, shift: s.shift, runs: 20000, seed: s.seed });
      const se = Math.hypot(e.se, s.se);
      assert.ok(Math.abs(e.arl - s.arl) < 3 * se, `${lab}: engine simulation ${e.arl} vs R ${s.arl} +/- ${se}`);
    }
  }
});

test('engine simulation agrees with the chain on zone sets; seed reproducible; refusals', () => {
  for (const [ids, shift] of [[['WE1', 'WE2', 'WE3', 'WE4'], 0], [['1_3s', '2_2s', 'R_4s', '4_1s', '10_x'], 1], [['N1', 'N2', 'N5', 'N6', 'N7', 'N8'], 0.5]]) {
    for (const history of ['in-control', 'none']) {
      const c = qc.arl.runs({ ruleIds: ids, shift, history }), s = qc.arl.runsSimulate({ ruleIds: ids, shift, history, runs: 20000, seed: 11 });
      assert.ok(Math.abs(c.arl - s.arl) < 3 * s.se, `${ids} ${shift} ${history}: ${c.arl} vs ${s.arl} +/- ${s.se}`);
    }
  }
  const a = qc.arl.runsSimulate({ ruleSet: 'nelson', runs: 500, seed: 3 }), b = qc.arl.runsSimulate({ ruleSet: 'nelson', runs: 500, seed: 3 });
  assert.equal(a.arl, b.arl); assert.equal(a.method, 'simulation'); assert.equal(a.ruleIds.length, 8);
  // rule 1 alone: geometric run length, exact SDRL and percentiles in closed form
  const p = qc.arl.shewhart({}).p, r1 = qc.arl.runs({ ruleSet: 'rule1' });
  near(r1.sdrl, Math.sqrt(1 - p) / p, 1e-10, 'rule 1 SDRL');
  for (const q of [0.05, 0.5, 0.99]) assert.equal(r1.percentiles[q], Math.ceil(Math.log(1 - q) / Math.log(1 - p)), `rule 1 percentile ${q}`);
  // symmetry: a shift of -mu gives the same run length as +mu for the symmetric rule sets
  near(qc.arl.runs({ shift: -1.3 }).arl, qc.arl.runs({ shift: 1.3 }).arl, 1e-12, 'symmetry');
  assert.equal(Math.round(qc.arl.runs({}).arl * 100) / 100, 91.75); // Champ and Woodall 1987, as before
  assert.equal(qc.arl.runs({ percentiles: [0] }).error, 'parameter_invalid');
  const lim = qc.arl.runs({ ruleSet: 'rule1', maxSteps: 10 });
  assert.equal(lim.warning, 'percentile_steps_exceeded'); assert.equal(lim.percentiles, null); assert.ok(lim.arl > 370);
  assert.equal(qc.arl.runsSimulate({ maxLength: NaN }).error, 'parameter_invalid');
  assert.equal(qc.arl.runsSimulate({ ruleIds: ['X'] }).error, 'rule_set_unknown');
  assert.equal(qc.arl.runsSimulate({ runs: 1 }).error, 'parameter_invalid');
  assert.deepEqual(qc.arl.runs({ ruleSet: 'rule1', percentiles: [] }).percentiles, {});
});
