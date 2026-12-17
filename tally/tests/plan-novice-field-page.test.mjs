// Job plan-novice D2 (10 Dec 2026): field walks. Each has fixed facts, an expected n from an independent reference
// (engine/results/test/walk-refs.py, SciPy; output walk-refs.json) and reaches the D1 end (sample size, allocation list, layout,
// measuring order, codes, seal). NOT in `npm test` until lanes L1 to L5 have landed.
// Run from tally/ after node build.mjs:  node --test tests/plan-novice-field-page.test.mjs     (one walk: WALK_ONLY=qPCR)
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium, openPlan, walkQuestions } from './plan-novice-walk-lib.mjs';
import { finishPlan, readEnd, endFailures } from './plan-novice-walk-end.mjs';
import { BASE, WALKS, REFS, emptySheet } from './plan-novice-walks.mjs';

const only = process.env.WALK_ONLY || '';
const LANE = { groups: 'L2', paired: 'L2', holders: 'L2', one: 'L2', proportions: 'L2', survival: 'L2', correlation: 'L2' };
for (const w of WALKS.filter(w => !only || w.name.includes(only))) {
  test(`field walk: ${w.name}`, { skip: !chromium && 'playwright not installed', timeout: 240000 }, async () => {
    const b = await chromium.launch();
    try {
      const p = await openPlan(b, w.pack);   // a walk may name its field (the classroom walk: education, whose holder is a class)
      if (w.emptySheet) await emptySheet(p);
      const q = await walkQuestions(p, { ...BASE, ...(w.steer || {}) });
      if (w.place) await p.evaluate(word => { const pr = window.TallyProjects.project('p-silk'); pr.plan.answers.placeWord = word; window.TallyProjects.save(); }, w.place);
      const log = await finishPlan(p, { paperEntry: w.paperEntry });
      const end = await readEnd(p);
      const lane = LANE[w.design] || (['anova', 'many_vs_control', 'factorial', 'interaction', 'repeated', 'crossover', 'nested', 'three_level', 'regression', 'partial_cor', 'log_ratio', 'variance'].includes(w.design) ? 'L3a' : 'L3b');
      const f = [];
      for (const id of q.missing) f.push(`[L4] screen ${id} has no "Not sure" or valid default that settles it (none is offered, or the part is still listed as unfinished after it)`);
      if (!q.ended) f.push('[L4] the question flow never reached its end');
      if (q.noTest) f.push('[L4] the flow ends with no test, so no sample size: ' + q.noTest);
      const ref = w.ref ? REFS.walks[w.ref] : null;
      f.push(...endFailures(end, { design: w.design, designLane: lane, ref }, log));
      const z = end.answers.sizing || {};
      if (w.designEffect && !(z.assumes || []).some(x => /design.?effect|icc/i.test(typeof x === 'string' ? x : x && typeof x === 'object' ? `${x.id} ${x.label}` : ''))   /* l3h: assumes holds { id, label, value } objects */) f.push('[L3b] a.sizing.assumes does not name the design effect');
      if (w.paper) {
        const r = REFS.paper[w.paper];
        const sd = z.sdSource && z.sdSource.sd !== undefined ? z.sdSource.sd : (end.answers.sd !== undefined ? Number(end.answers.sd) : NaN);
        if (!(Math.abs(sd - r.sd) < 0.01)) f.push(`[L2] SD from the paper is ${sd}, reference ${r.sd} (${r.how})`);
        if (z.perGroup !== r.perGroup) f.push(`[L2] n per group from the paper is ${z.perGroup}, reference ${r.perGroup}`);
      }
      const L = end.answers.allocation;
      if (/qPCR/.test(w.name)) {
        /* l6h: the list holds the units to start with (sizing.totalFinal, after the loss allowance), one per biological sample, never a well */
        const units = L && L.list ? L.list.flatMap(x => (x.units && x.units.length ? x.units : [x.id])) : [];
        if (z.unit === 'wells' || (L && L.list && (units.length !== z.totalFinal || units.some(u => /\bwells?\b/i.test(String(u)))))) f.push('[L1] the allocation list counts wells, not biological samples');
        if (!/block|run/i.test(JSON.stringify((L || {}).blocks || []))) f.push('[L1] runs are not recorded as blocks');
      }
      if (/classroom/.test(w.name)) {
        if (!L || L.unitLevel !== 'holders') f.push('[L1] classes are not randomised as whole holders (a.allocation.unitLevel)');
        if (L && L.list && L.list.some(u => !u.holder)) f.push('[L1] a pupil is on the list without its class');
        if (!/class/i.test(end.planText + end.reportText)) f.push('[L4] the word "class" never appears');
      }
      if (/batch study/.test(w.name) && !/batch/i.test(JSON.stringify((L || {}).blocks || [])) ) f.push('[L1] batches are not recorded as blocks');
      if (w.place === 'fume hood') {
        const all = [end.planText, end.sealText, end.sealed, end.reportText, JSON.stringify(end.answers.allocation || {})].join(' ');
        const hit = all.match(/.{0,40}\b(cages?|shel(f|ves))\b.{0,40}/i);
        if (hit) f.push('[L5] "cage" or "shelf" leaked into the page, seal or report: ' + hit[0]);
        if (!/fume hood/i.test(all)) f.push('[L5] the place word "fume hood" never appears');
      }
      assert.deepEqual(p.errors, [], 'page errors');
      assert.deepEqual(f, [], `${w.name}:\n` + f.join('\n'));
    } finally { await b.close(); }
  });
}
