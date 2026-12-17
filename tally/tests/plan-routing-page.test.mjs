// Plan-novice L7 (10 Dec 2026): every design the Plan can describe reaches its sizing design, asks only its own fields, and a user who
// answers only "Not sure" gets the number of engine/results/test/walk-refs.json where it has one (within its tol).
// Run from tally/ after node build.mjs: node --test tests/plan-routing-page.test.mjs   (SHOTS=<folder> writes 1366 x 768 pictures l7-*.png)
// MIT License, Copyright (c) 2026 Daniel Brady.
import { dashFirst } from './start-dashboard.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
const PAGE = pathToFileURL(path.join(here, '..', 'Tally.html')).href;
const SHOTS = process.env.SHOTS || '';
const FIX = JSON.parse(fs.readFileSync(path.join(here, 'fixtures', 'field-words-plants-plan.json'), 'utf8'));
const REFS = JSON.parse(fs.readFileSync(path.join(here, '..', 'engine', 'results', 'test', 'walk-refs.json'), 'utf8')).walks;
let chromium = null;
try { chromium = createRequire(import.meta.url)('playwright').chromium; } catch { /* no browser here */ }
const names = k => Array.from({ length: k }, (_, i) => 'G' + (i + 1));
const BASE = { ...FIX.answers, org: 'Plants', subject: 'plant', subjects: 'plants', measure: 'Height', unit: 'Height (cm)', goal: 'Does fertiliser change height?', power: '90', share: 'no', whole: 'no', per: '' };
const flow = (id, k, extra = {}, answers = {}) => ({ ...FIX.answers.flow, choice: { ...FIX.answers.flow.choice, id, name: id, k, ...extra }, answers: { ...(FIX.answers.flow.answers || {}), ...answers } });
const hold = { share: 'yes', whole: 'yes', per: '4' };
/* design, the Plan's answers, the walk-refs entry where there is one */
const CASES = [
  ['anova', { groups: names(3), flow: flow('anova', 3) }, { ref: 'anova' }],
  /* L3c: groups with blocks and no interaction are sized as the comparison of the treatment factor (QUESTIONS.md, 2026-12-10 plan-novice) */
  /* l3h: two groups with blocks (additive) are sized by plan-seal.js as 'groups', no longer routed here: see the routeOf test at the end */
  ['many_vs_control', { groups: names(3), flow: flow('welchanova', 3, { follow: 'control', controlNamed: true }) }, { ref: 'many_vs_control' }],
  ['factorial', { groups: names(4), flow: flow('twoway', 4, { factors: 'two' }, { q_second_n: { v: '2' }, q_line: { id: 'no' } }) }, { ref: 'factorial' }],
  ['interaction', { groups: names(4), flow: flow('twoway', 4, { factors: 'two' }, { q_second_n: { v: '2' }, q_line: { id: 'yes' } }) }, { ref: 'interaction' }],
  ['repeated', { groups: names(4), flow: flow('rmanova', 4) }, { ref: 'repeated_one' }],
  ['crossover', { groups: names(2), flow: flow('xover', 2) }, { ref: 'crossover', total: true }],
  ['three_level', { groups: names(2), ...hold, flow: flow('welch', 2, { reps: true }) }, {}],
  ['regression', { groups: names(2), flow: flow('pearson', 2, {}, { o_amounts: { id: 'amounts' } }) }, { ref: 'regression' }],
  ['partial_cor', { groups: names(2), flow: flow('pearson', 2, { blocks: 1 }) }, {}],
  ['log_ratio', { groups: names(2), flow: flow('logwelch', 2) }, {}],
  ['rank2', { groups: names(2), flow: flow('mannwhitney', 2) }, {}],
  ['spearman', { groups: names(2), flow: flow('spearman', 2) }, {}],
  ['counts', { groups: names(2), flow: flow('nbreg', 2) }, { ref: 'counts' }],
  ['chisq', { groups: names(3), flow: flow('chisq', 3) }, {}],
  ['survival_k', { groups: names(3), flow: flow('kaplanmeier', 3) }, { ref: 'survival_k' }],
  ['survival_accrual', { groups: names(2), flow: flow('kaplanmeier', 2, {}, { s_start: { id: 'several' } }) }, { ref: 'survival_accrual' }],
  ['equivalence', { groups: names(2), flow: flow('welch', 2, {}, { q_purpose: { id: 'equivalence' } }) }, { ref: 'equivalence' }],
  /* L3g: an equivalence study of a crossover layout is sized within subject, and the number given is the subjects in all (equal to the total) */
  ['equivalence', { groups: names(2), flow: flow('xover', 2, {}, { q_purpose: { id: 'equivalence' } }) }, { same: true }],
  ['noninferiority', { groups: names(2), flow: flow('welch', 2, {}, { q_purpose: { id: 'noninferiority' } }) }, {}],
  /* answers set directly: the questions q_purpose, q_nph and s_pool_any are added to questions.json by lane L4b */
  ['variance', { groups: names(2), flow: flow('welch', 2, {}, { q_purpose: { id: 'variance' } }) }, {}],
  ['survival_nph', { groups: names(2), flow: flow('kaplanmeier', 2, {}, { q_nph: { id: 'yes' } }) }, { ref: 'survival_nph', total: true }],
  ['three_level', { groups: names(2), ...hold, flow: flow('welch', 2, {}, { s_pool_any: { id: 'yes' } }) }, {}],
  ['kappa', { groups: names(2), flow: flow('kappa', 2) }, { ref: 'kappa' }],
  ['cluster_counts', { groups: names(2), ...hold, flow: flow('nbreg', 2) }, {}],
  /* l3h (QUESTIONS.md, 2026-12-10 plan-novice l3h): whole holders and a yes or no outcome (one share per holder); mixed samples of 4 */
  ['cluster_prop', { groups: names(2), ...hold, per: '25', flow: flow('welch', 2, { summary: 'share' }) }, { ref: 'cluster_prop' }],
  ['nested', { groups: names(2), flow: flow('welch', 2, {}, { s_pool_any: { id: 'yes' }, s_pool_n: { v: '4' } }) }, { ref: 'nested' }],
];
const SHOT_OF = ['anova', 'factorial', 'repeated', 'counts', 'equivalence', 'survival_accrual'];

for (const [design, ans, opt] of CASES) {
  test(`routing: ${design} reaches its sizing design and "Not sure" gives a number`, { skip: !chromium && 'playwright not installed', timeout: 120000 }, async () => {
    const b = await chromium.launch();
    try {
      const ctx = await b.newContext({ viewport: { width: 1366, height: 768 } }), p = await ctx.newPage();
      p.errors = []; p.on('pageerror', e => p.errors.push(String(e)));
      await (await dashFirst(p)).goto(PAGE);
      await p.evaluate(({ run, answers }) => {
        const pr = window.TallyProjects.addProject('Size', null);
        localStorage.setItem('tally.questions.v1.p.' + pr.id, JSON.stringify(run));
        pr.plan.answers = answers; window.TallyProjects.save(); window.pid = pr.id;
        window.TallyShell.openProject(pr.id, 'plan');
      }, { run: JSON.parse(JSON.stringify(FIX.run)), answers: { ...BASE, ...ans } });
      await p.locator('#plan .sec[data-row="size"] .pen').first().click({ timeout: 15000 });
      await p.locator(`#plan [data-route="${design}"]`).waitFor({ timeout: 15000 });
      for (const k of await p.locator('#plan [data-ns]').evaluateAll(n => n.map(x => x.dataset.ns))) await p.locator(`#plan [data-ns="${k}"]`).click();
      await p.waitForFunction(() => !!document.querySelector('#plan .szsay [data-route-n]'), null, { timeout: 30000 });
      const n = Number(await p.locator('#plan [data-route-n]').getAttribute(opt.total ? 'data-route-total' : 'data-route-n'));
      assert.ok(n >= 2, `${design}: a number is given`);
      if (opt.same) assert.equal(n, Number(await p.locator('#plan [data-route-n]').getAttribute('data-route-total')), `${design}: subjects in all`);
      if (opt.n !== undefined) assert.equal(n, opt.n, `${design}: ${n} against ${opt.n}`);
      if (opt.ref) { const r = REFS[opt.ref]; assert.ok(Math.abs(n - (opt.total ? r.total : r.perGroup)) <= (r.tol || 0), `${design}: ${n} against ${r.perGroup}`); }
      if (SHOTS && SHOT_OF.includes(design)) await p.screenshot({ path: path.join(SHOTS, `l7-${design}.png`), fullPage: true });
      await p.locator('#plan [data-act="route-use"]').click();
      const a = await p.evaluate(() => window.TallyProjects.project(window.pid).plan.answers);
      assert.equal(a.sizing.design, design); assert.ok(a.sizing.perGroupFinal >= a.sizing.perGroup); assert.equal(a.sizing.loss, 0.1);
      assert.ok(a.sizing.convention && a.sizing.convention.what, 'a convention is recorded');
      /* every convention used is recorded and shown in the seal in words, never as a code name */
      const cv = Object.values(a.conventions || {}).filter(c => c.what !== 'loss'), sealed = await p.evaluate(() => window.TallyPlanSeal.items(window.TallyProjects.project(window.pid)).filter(x => x[0] === 'Convention used').map(x => x[1]).join(' '));
      assert.equal(Object.keys(a.sizing.conventions || {}).length, Object.keys(a.conventions || {}).length, 'the sizing record keeps every convention');
      if (cv.length) { assert.match(sealed, /Convention used|convention/i); for (const c of cv) assert.ok(sealed.includes(String(c.value)), `${design}: the seal shows ${c.what} ${c.value}`); }
      assert.doesNotMatch(sealed, /\b(cv|rate1|cols|kappa1|controlMedian|accrual|duration|unitsPerSubcluster|times)\b/, `${design}: words, not codes`);
      assert.deepEqual(p.errors, []);
    } finally { await b.close(); }
  });
}

for (const [name, alloc, want] of [['no allocation list: the user\'s own answer', undefined, /^You plan to pick at random which plants go in each group\./], ['an allocation list: Tally says it', { method: 'simple', groups: ['G1', 'G2'], ratio: [1, 1], unitLevel: 'subjects', blocks: [], list: [{ id: 1, group: 'G1' }] }, /^Tally picks at random which plants go in each group\./]]) {
  test(`groups row, "picks at random": ${name}`, { skip: !chromium && 'playwright not installed', timeout: 60000 }, async () => {
    const b = await chromium.launch();
    try {
      const p = await (await b.newContext({ viewport: { width: 1366, height: 768 } })).newPage();
      await (await dashFirst(p)).goto(PAGE);
      const fl = JSON.parse(JSON.stringify(FIX.answers.flow)); fl.rows.groups = [['Tally picks at random which plants go in each group.', 'r_pick']];
      await p.evaluate(({ run, answers }) => {
        const pr = window.TallyProjects.addProject('Size', null);
        localStorage.setItem('tally.questions.v1.p.' + pr.id, JSON.stringify(run));
        pr.plan.answers = answers; window.TallyProjects.save(); window.TallyShell.openProject(pr.id, 'plan');
      }, { run: JSON.parse(JSON.stringify(FIX.run)), answers: { ...BASE, groups: names(2), flow: fl, ...(alloc ? { allocation: alloc } : {}) } });
      const t = await p.locator('#plan .sec[data-row="groups"]').first().innerText();
      assert.match(t.split('\n').find(l => /at random/.test(l)) || '', want);
    } finally { await b.close(); }
  });
}

test('non-inferiority and equivalence come only from q_purpose, never from a one-sided direction', { skip: !chromium && 'playwright not installed', timeout: 60000 }, async () => {
  const b = await chromium.launch();
  try {
    const p = await (await b.newContext({ viewport: { width: 1366, height: 768 } })).newPage();
    await (await dashFirst(p)).goto(PAGE);
    const r = await p.evaluate(({ base, f2, f3 }) => {
      const R = window.TallyRouting.routeOf, an = { id: 'welch', k: 2 };
      return [R({ ...base, groups: ['A', 'B'], flow: f2, purpose: 'noninferiority', direction: 'one', oneSided: true }, an), R({ ...base, groups: ['A', 'B'], flow: f3 }, an)];
    }, { base: BASE, f2: flow('welch', 2, {}, { q_dir: { id: 'one' } }), f3: flow('welch', 2, {}, { q_purpose: { id: 'noninferiority' } }) });
    assert.equal(r[0], null); assert.equal(r[1].design, 'noninferiority');
  } finally { await b.close(); }
});

/* l3h: two groups with blocks are not routed (plan-seal.js sizes them as 'groups'); a count with whole holders and a rank test is cluster_counts */
test('routing l3h: additive with two groups is sized as groups; a count in holders is cluster_counts', { skip: !chromium && 'playwright not installed', timeout: 60000 }, async () => {
  const b = await chromium.launch();
  try {
    const p = await (await b.newContext({ viewport: { width: 1366, height: 768 } })).newPage();
    await (await dashFirst(p)).goto(PAGE);
    const got = await p.evaluate(({ base, f2, f3, fc }) => {
      const R = window.TallyRouting.routeOf, an = (id, k) => ({ id, k });
      return [R({ ...base, flow: f2 }, an('additive', 2)), R({ ...base, flow: f3 }, an('additive', 3)), R({ ...base, share: 'yes', whole: 'yes', per: '10', flow: fc }, an('mannwhitney', 2))];
    }, { base: BASE, f2: flow('additive', 2, { blocks: 1 }), f3: flow('additive', 3, { blocks: 1 }), fc: flow('mannwhitney', 2, {}, { o_kind: { id: 'count' }, o_measures: { ids: [], text: 'Eggs laid' }, q_aim: { id: 'm_typed0' } }) });
    assert.equal(got[0], null);
    assert.equal(got[1].design, 'anova');
    assert.equal(got[2].design, 'cluster_counts');
  } finally { await b.close(); }
});

/* l3h round 2: two groups with blocks reach plan-seal.js's 'groups' sizing and its number is the groups reference (d 0.5: SD 1, smallest 0.5) */
test('routing l3h: additive with two groups is sized by the plan as groups, at the groups reference', { skip: !chromium && 'playwright not installed', timeout: 60000 }, async () => {
  const b = await chromium.launch();
  try {
    const p = await (await b.newContext({ viewport: { width: 1366, height: 768 } })).newPage();
    await (await dashFirst(p)).goto(PAGE);
    const got = await p.evaluate(async ({ a }) => {
      const S = window.TallyPlanSeal, z = S.sizingOf(a), o = S.planOf(z, { ...a, sd: '1', smallest: '0.5' });
      const r = o ? await window.TallySizing.call('samplesize', o) : null;
      return { design: z.design, routed: !!z.routed, n: r && r.ok ? r.perGroup : null };
    }, { a: { ...BASE, groups: names(2), flow: flow('additive', 2, { blocks: 1 }) } });
    assert.equal(got.routed, false); assert.equal(got.design, 'groups');
    assert.ok(Math.abs(got.n - REFS.groups.perGroup) <= (REFS.groups.tol || 0), `additive k 2: ${got.n} against ${REFS.groups.perGroup}`);
  } finally { await b.close(); }
});
