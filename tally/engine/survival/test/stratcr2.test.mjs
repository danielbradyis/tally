// cluster.small with strata: the stored simulation (stratcr2-sim.json, made by stratcr2-sim.mjs; QUESTIONS.md
// 19 November 2026, "stratified CR2: risk-set centring"). One cell is re-run from its seed; the table is checked:
// the rule does not reject above 0.055 at 0.05 in any null cell (strata or none, 2 x 2 interaction, crossover), the rule
// before it did, the 95% intervals cover, very unequal holders are refused.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { engine } from './fewcluster-sim.mjs';
import { cell, specs } from './stratcr2-sim.mjs';

const SIM = JSON.parse(readFileSync(new URL('stratcr2-sim.json', import.meta.url), 'utf8'));
const { sv, dist } = await engine();
const id = (c) => `${c.kind} ${c.name} ${c.design || ''} k${c.k} h${c.h}`;

test('stored simulation: one cell re-run from its seed gives the stored cell', () => {
  const spec = specs().find((x) => x.kind === 'null' && x.name === 'censored' && x.design === 'imbalanced' && x.k === 2 && x.h === 5);
  const c = SIM.cells.find((x) => x.seed === spec.seed);
  assert.deepEqual(JSON.parse(JSON.stringify(cell(sv, dist, spec, c.reps))), c);
});

test('stored simulation: every cell is there, 4,000 reps; refused: 2 groups x 3 holders in 2 strata (design df under 3) and very unequal holders', () => {
  assert.deepEqual(SIM.cells.map((c) => c.seed), specs().map((s) => s.seed)); assert.ok(SIM.cells.every((c) => c.reps >= 4000));
  for (const c of SIM.cells) if ((c.kind === 'null' || c.kind === 'hr2') && c.design !== 'none' && c.k === 2 && c.h === 3) assert.equal(c.tests, 0, id(c));
  for (const c of SIM.cells) if (c.design === 'veryUnequal' || (c.design === 'big13' && c.h === 4)) assert.equal(c.tests, 0, id(c)); // sizeRatio under 0.7
});

test('stored simulation, null cells: the rule at most 0.055 (single contrast and Bonferroni family); the rule before it up to 0.07', () => {
  const nulls = SIM.cells.filter((c) => c.kind !== 'hr2' && c.tests >= 1000);
  assert.ok(nulls.length >= 100);
  for (const c of nulls) {
    assert.ok(c.new <= 0.055, `${id(c)}: ${c.new}`); assert.ok(c.coverage >= 0.945, `${id(c)}: cover ${c.coverage}`);
    if (c.familywise != null) assert.ok(c.familywise <= 0.055, `${id(c)}: family ${c.familywise}`);
    if (c.old != null) assert.ok(c.old > c.new, `${id(c)}: old ${c.old}, new ${c.new}`);
  }
  const olds = nulls.filter((c) => c.old != null && c.kind === 'null' && c.design !== 'none').map((c) => c.old); // with strata
  assert.ok(Math.max(...olds) > 0.07 && olds.filter((v) => v > 0.055).length > olds.length / 2, 'the rule before was liberal in most stratified cells');
  const audit = SIM.cells.filter((c) => c.name.startsWith('lognormal')); // no strata, log-normal holder effect (the cluster audit's cells)
  assert.equal(audit.length, 4); assert.ok(Math.max(...audit.map((c) => c.old)) > 0.07 && Math.max(...audit.map((c) => c.new)) < 0.05);
});

test('stored simulation, hazard ratio 2: the 95% interval covers 2 in 0.94 or more of the data sets', () => {
  const cells = SIM.cells.filter((c) => c.kind === 'hr2' && c.tests >= 1000);
  assert.ok(cells.length >= 12);
  for (const c of cells) assert.ok(c.coverage >= 0.94 && c.coverage <= 0.985, `${id(c)}: cover ${c.coverage}`);
});
