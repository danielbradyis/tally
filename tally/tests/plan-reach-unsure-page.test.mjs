// Job plan-novice L4d: "Not sure" on o_reach counts each holder as one (tally/QUESTIONS.md, 10 Dec 2026): the holder is the unit,
// n is counted in holders, whole holders are allocated, the plan says the consequence once, and too few holders is said plainly.
// Run from tally/ after a build: node build.mjs && node --test tests/plan-reach-unsure-page.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { dashFirst } from './start-dashboard.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { pickField } from './field-pick.mjs';
import { play } from './question-flow-walk.mjs';
import { seedSilk } from './silk-seed.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const PAGE = pathToFileURL(path.join(here, '..', 'Tally.html')).href;
const silk = (boxes, n, reach = 'nd') => ({
  o_line: { tap: '#main [data-opt=l2]' }, o_measures: { fill: { '[data-typed]': 'Silk productivity' } },
  o_form: { tap: '#main [data-opt=diet]' }, o_given: { fill: { '#t-in': 'Blend' } },
  o_usual: { tap: '#main [data-opt=u1]', fill2: { '[data-typein]': 'Leaf' } },
  o_amounts: { tap: '#main [data-opt=others]', fill2: { '[data-typein=others]': 'Pellet' } },
  o_when: { tap: '#main [data-opt=end]' }, q_allow: { tap: '#main [data-opt=none]' },
  o_per_holder: { fill: { '#n-in': 3 } }, s_holders: { fill: { '#n-in': boxes } },
  o_reach: { tap: `#main [data-opt=${reach}]` }, o_about: { fill: { '[data-f=n]': n } }, r_smallest: { fill: { '#n-in': 2 } },
});
const LINE = 'Each rearing box counts as one, so n is the number of rearing boxes; if each larva had its own portion, change this answer for more power.';
let chromium = null;
try { chromium = createRequire(import.meta.url)('playwright').chromium; } catch { /* no browser here */ }

async function walk(b, boxes, n, reach = 'nd') {
  const p = await (await b.newContext({ viewport: { width: 1366, height: 768 } })).newPage();
  const errors = [];
  p.on('pageerror', e => errors.push(String(e)));
  await seedSilk(p); await p.addInitScript(() => { window.TALLY_FIELD_QUESTION = true; window.TALLY_LABELS_MORE = true; }); await (await dashFirst(p)).goto(PAGE);
  const click = sel => p.locator(sel).first().click({ timeout: 10000 });
  await click('[data-project="p-silk"]'); await click('#home .projpage a.c-experiment'); await click('#rail .nv:has-text("Plan")'); await pickField(p, 'silkworms'); await click('#qf-pack .btn.primary');
  await play(p, silk(boxes, n, reach));
  await p.locator('#plan .sec[data-row="groups"] .ln').waitFor({ timeout: 15000 });
  return { p, click, errors };
}

test('o_reach Not sure: the holder is the unit, n in holders, whole holders allocated, the consequence said once', { skip: !chromium && 'playwright not installed', timeout: 240000 }, async () => {
  const b = await chromium.launch();
  try {
    const { p, click, errors } = await walk(b, 6, 18);
    const a = await p.evaluate(() => JSON.parse(JSON.stringify(TallyProjects.project('p-silk').plan.answers)));
    assert.equal(a.flow.answers.o_reach.id, 'nd');
    assert.equal(await p.evaluate(a => TallyPlan.unitIsHolder(a), a), true, 'unitIsHolder');
    const text = (await p.locator('#plan').innerText()).replace(/\s+/g, ' ');
    assert.match(text, /You will have 2 rearing boxes in each group/, 'n counted in holders');
    assert.equal(text.split(LINE).length - 1, 1, 'the consequence line once');
    assert.ok(!/Not decided yet: how/.test(text), 'not listed as undecided');
    assert.ok(!/too few/i.test(text));
    await click('#plan .alloc summary');
    await p.locator('#plan .alloc [data-act=allocate]').scrollIntoViewIfNeeded();
    await click('#plan .alloc [data-act=allocate]');
    await p.locator('#plan .alsum').waitFor({ timeout: 15000 });
    const al = await p.evaluate(() => JSON.parse(JSON.stringify(TallyProjects.project('p-silk').plan.answers.allocation)));
    assert.ok(al.list.length > 0);
    assert.ok(al.list.every(x => Array.isArray(x.units) && x.units.length === 3), 'each box keeps its three larvae together');
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('o_reach Not sure with one holder a group: the plan says too few, never falls back to subjects', { skip: !chromium && 'playwright not installed', timeout: 240000 }, async () => {
  const b = await chromium.launch();
  try {
    const { p, errors } = await walk(b, 3, 9);
    const text = (await p.locator('#plan').innerText()).replace(/\s+/g, ' ');
    assert.match(text, /1 rearing box in each group/);
    assert.match(text, /too few rearing boxes to compare/);
    assert.ok(!/3 larvae in each group/.test(text), 'never counted in subjects');
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('o_reach "share it" with one holder a group: the plan says too few, without the Not sure line', { skip: !chromium && 'playwright not installed', timeout: 240000 }, async () => {
  const b = await chromium.launch();
  try {
    const { p, errors } = await walk(b, 3, 9, 'shared');
    const text = (await p.locator('#plan').innerText()).replace(/\s+/g, ' ');
    assert.match(text, /too few rearing boxes to compare/);
    assert.ok(!text.includes(LINE), 'the Not sure consequence line is not shown');
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

/* plan-allocation.js perGroup reads a.total, the number of larvae (18), as boxes, so 18 boxes of 3 are listed in place of 6; the same for
   "share it" (fixed in plan-allocation.js perGroup, job L1f). */
test('o_reach Not sure: the allocation lists the 6 boxes there are', { skip: !chromium && 'playwright not installed', timeout: 240000 }, async () => {
  const b = await chromium.launch();
  try {
    const { p, click } = await walk(b, 6, 18);
    await click('#plan .alloc summary');
    await p.locator('#plan .alloc [data-act=allocate]').scrollIntoViewIfNeeded();
    await click('#plan .alloc [data-act=allocate]');
    await p.locator('#plan .alsum').waitFor({ timeout: 15000 });
    const al = await p.evaluate(() => JSON.parse(JSON.stringify(TallyProjects.project('p-silk').plan.answers.allocation)));
    assert.equal(al.list.length, 6);
  } finally { await b.close(); }
});
