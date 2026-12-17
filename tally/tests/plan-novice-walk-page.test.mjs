// Job plan-novice D1 (10 Dec 2026, Daniel: "Every aspect of experimental design has to be made functioning for someone who doesn't know
// what they're doing."). A novice walk of every Plan screen, once per design family: only "Not sure", "Not decided yet" or Tally's
// recommendation is answered (plus the facts the scenario names). A screen with neither fails with its id; the end must hold a sample
// size with its convention, an allocation list, a layout, a measuring order, codes and a seal, stated in the seal and the report.
// NOT in `npm test` (it fails until lanes L1 to L5 land): the manager adds it to the gate once they have.
// Run from tally/ after node build.mjs:  node --test tests/plan-novice-walk-page.test.mjs     (one family: WALK_ONLY=holders)
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium, openPlan, walkQuestions } from './plan-novice-walk-lib.mjs';
import { finishPlan, readEnd, endFailures } from './plan-novice-walk-end.mjs';
import { BASE, FAMILIES, REFS, emptySheet } from './plan-novice-walks.mjs';

const only = process.env.WALK_ONLY || '';
for (const fam of FAMILIES.filter(f => !only || f.design === only)) {
  test(`novice walk: ${fam.design}`, { skip: !chromium && 'playwright not installed', timeout: 240000 }, async () => {
    const b = await chromium.launch();
    try {
      const p = await openPlan(b);
      if (fam.emptySheet) await emptySheet(p);
      const q = await walkQuestions(p, { ...BASE, ...fam.steer });
      const log = await finishPlan(p);
      const end = await readEnd(p);
      const f = [];
      for (const id of q.missing) f.push(`[L4] screen ${id} has no "Not sure" or valid default that settles it (none is offered, or the part is still listed as unfinished after it)`);
      if (q.stuck) f.push(`[L4] the walk is stuck on screen ${q.stuck}`);
      if (!q.ended) f.push('[L4] the question flow never reached its end');
      if (q.noTest) f.push('[L4] the flow ends with no test, so no sample size: ' + q.noTest);
      f.push(...endFailures(end, { design: fam.design, designLane: fam.lane, ref: REFS.walks[fam.design] || null }, log));
      assert.deepEqual(p.errors, [], 'page errors');
      assert.deepEqual(f, [], `${fam.design}:\n` + f.join('\n'));
    } finally { await b.close(); }
  });
}
