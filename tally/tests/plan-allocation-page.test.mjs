// Job plan-novice L1: one button on the Plan makes the allocation list, layout, measuring order and code sheet; the seal lists its fingerprint.
// Run from tally/ after a build: node build.mjs && node --test tests/plan-allocation-page.test.mjs ; SHOTS=<folder> saves 1366x768 screenshots.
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
const SILK = {
  o_line: { tap: '#main [data-opt=l2]' }, o_measures: { fill: { '[data-typed]': 'Silk productivity' } },
  o_form: { tap: '#main [data-opt=diet]' }, o_given: { fill: { '#t-in': 'Blend' } },
  o_usual: { tap: '#main [data-opt=u1]', fill2: { '[data-typein]': 'Leaf' } },
  o_amounts: { tap: '#main [data-opt=others]', fill2: { '[data-typein=others]': 'Pellet' } },
  o_when: { tap: '#main [data-opt=end]' }, q_allow: { tap: '#main [data-opt=none]' },
  o_per_holder: { fill: { '#n-in': 1 } }, s_holders: { fill: { '#n-in': 18 } },
  o_reach: { tap: '#main [data-opt=each]' }, o_about: { fill: { '[data-f=n]': 18 } }, r_smallest: { fill: { '#n-in': 2 } },
};
let chromium = null;
try { chromium = createRequire(import.meta.url)('playwright').chromium; } catch { /* no browser here */ }
const SHOTS = process.env.SHOTS || '';

test('allocation on the Plan: one press, four outputs, key apart, seal lists the fingerprint', { skip: !chromium && 'playwright not installed', timeout: 240000 }, async () => {
  const b = await chromium.launch();
  try {
    const p = await (await b.newContext({ viewport: { width: 1366, height: 768 } })).newPage();
    const errors = [];
    p.on('pageerror', e => errors.push(String(e)));
    p.on('dialog', d => d.accept());   /* L1e C1: a new allocation now asks first whenever there is one; yes */
    await seedSilk(p); await p.addInitScript(() => { window.TALLY_FIELD_QUESTION = true; window.TALLY_LABELS_MORE = true; }); await (await dashFirst(p)).goto(PAGE);
    const click = sel => p.locator(sel).first().click({ timeout: 10000 });
    await click('[data-project="p-silk"]'); await click('#home .projpage a.c-experiment'); await click('#rail .nv:has-text("Plan")'); await pickField(p, 'silkworms'); await click('#qf-pack .btn.primary');
    await play(p, SILK);
    await p.locator('#plan .sec[data-row="groups"] .ln').waitFor({ timeout: 15000 });
    await click('#plan .alloc summary');
    await p.locator('#plan .alloc [data-act=allocate]').scrollIntoViewIfNeeded();
    if (SHOTS) await p.screenshot({ path: path.join(SHOTS, 'l1-options.png') });
    await click('#plan .alloc [data-act=allocate]');
    await p.locator('#plan .alsum').waitFor({ timeout: 15000 });
    const a = await p.evaluate(() => JSON.parse(JSON.stringify(TallyProjects.project('p-silk').plan.answers)));
    assert.ok(a.allocation && a.allocation.list.length > 0, 'a list');
    assert.equal(a.allocation.prng, 'mulberry32');
    assert.match(a.allocation.fingerprint, /^[0-9a-f]{64}$/);
    assert.equal(a.measureOrder.list.length, a.allocation.list.length);
    assert.ok(a.allocation.list.every(x => /^[A-HJKMN-NP-Z]{2}$/.test(x.code || '') || x.unitCodes));
    const text = await p.locator('#plan .alloc').innerText();
    assert.ok(/Allocation list/.test(text) && /Measuring order/.test(text) && /Code sheet/.test(text) && /Download key file/.test(text));
    assert.ok(!/Download key file[\s\S]*Control/.test(text));
    if (SHOTS) { await p.locator('#plan .alloc').scrollIntoViewIfNeeded(); await p.screenshot({ path: path.join(SHOTS, 'l1-allocation.png') }); }
    /* with a layout */
    /* L1h: there is no "Use the layout above" switch; a saved layout is used, so one is saved and the Plan opened again */
    await p.evaluate(() => { TallyProjects.project('p-silk').plan.layoutShape = { layers: 1, rows: 3, cols: 4, rowStyle: 'letters', layerPrefix: 'Shelf' }; });
    await click('#rail .nv:has-text("Report")'); await click('#rail .nv:has-text("Plan")'); await p.evaluate(() => { document.querySelector('#plan .alloc').open = true; });
    await click('#plan .alloc [data-act=allocate]');
    await p.locator('#plan .alsvg svg').waitFor({ timeout: 15000 });
    const b2 = await p.evaluate(() => JSON.parse(JSON.stringify(TallyProjects.project('p-silk').plan.answers)));
    assert.ok(b2.allocation.list.every(x => x.place && x.position), 'every unit has a place and position');
    if (SHOTS) { await p.locator('#plan .alsvg').scrollIntoViewIfNeeded(); await p.screenshot({ path: path.join(SHOTS, 'l1-layout.png') }); }
    /* runs recorded in the plan become the block the units are balanced across */
    await p.evaluate(() => { const a = TallyProjects.project('p-silk').plan.answers; a.flow.answers.s_runs = { id: 'more', text: '2' }; delete a.layout; });
    await p.evaluate(() => { delete TallyProjects.project('p-silk').plan.layoutShape; });
    await click('#rail .nv:has-text("Report")'); await click('#rail .nv:has-text("Plan")'); await p.evaluate(() => { document.querySelector('#plan .alloc').open = true; });
    await click('#plan .alloc [data-act=allocate]');
    await p.waitForTimeout(800);
    const b3 = await p.evaluate(() => JSON.parse(JSON.stringify(TallyProjects.project('p-silk').plan.answers.allocation)));
    assert.deepEqual(b3.blocks, ['run']);
    assert.deepEqual([...new Set(b3.list.map(x => x.place))].sort(), ['Run 1', 'Run 2']);
    /* the seal lists it */
    const line = await p.evaluate(() => JSON.stringify(TallyPlanAllocation.sealItems(TallyProjects.project('p-silk').plan.answers)));
    assert.ok(line.includes(b3.fingerprint.slice(0, 12)), 'the seal items hold the fingerprint');
    assert.ok(!line.includes('cage') && !line.includes('shelf'), 'no hard-coded place word');
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});
