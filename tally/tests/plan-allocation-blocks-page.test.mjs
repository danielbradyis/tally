// Job plan-novice lane l1i (10 Dec 2026): blocking factors recorded as blocks (START-PROMPT M4), the list counts biological units and never
// technical wells (M0), and the "room for" note kept after the Key is saved and the Plan is drawn again. Run from tally/ after a build:
//   node build.mjs && node --test tests/plan-allocation-blocks-page.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { dashFirst } from './start-dashboard.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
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
const ANS = "TallyProjects.project('p-silk').plan.answers";

test('l1i: every blocking factor is a block, the list counts biological units, the room note survives saving the Key', { skip: !chromium && 'playwright not installed', timeout: 300000 }, async () => {
  const b = await chromium.launch();
  try {
    const ctx = await b.newContext({ viewport: { width: 1366, height: 768 }, acceptDownloads: true });
    const p = await ctx.newPage();
    const errors = [];
    p.on('pageerror', e => errors.push(String(e)));
    p.on('dialog', d => d.accept());
    await seedSilk(p); await p.addInitScript(() => { window.TALLY_FIELD_QUESTION = true; window.TALLY_LABELS_MORE = true; }); await (await dashFirst(p)).goto(PAGE);
    const click = sel => p.locator(sel).first().click({ timeout: 10000 });
    await click('[data-project="p-silk"]'); await click('#home .projpage a.c-experiment'); await click('#rail .nv:has-text("Plan")'); await pickField(p, 'silkworms'); await click('#qf-pack .btn.primary');
    await play(p, SILK);
    await p.locator('#plan .sec[data-row="groups"] .ln').waitFor({ timeout: 15000 });
    const get = () => p.evaluate(a => JSON.parse(JSON.stringify(eval(a))), ANS);
    const redraw = async () => { await click('#rail .nv:has-text("Data")'); await click('#rail .nv:has-text("Plan")'); if (!(await p.locator('#plan details.alloc[open]').count())) await p.locator('#plan .alloc summary').click(); };
    const allocate = async () => { await p.locator('#plan .alloc [data-act=allocate]').scrollIntoViewIfNeeded(); await p.locator('#plan .alloc [data-act=allocate]').click(); await p.locator('#plan .alsum').waitFor({ timeout: 15000 }); await p.waitForTimeout(300); };
    const set = fn => p.evaluate(([a, f]) => { const x = eval(a); (0, eval)('(' + f + ')')(x); }, [ANS, String(fn)]);

    /* 1. runs, batches and measuring days all vary: run is balanced (first), batch and day are recorded as blocks too, and listed as not balanced */
    await set(x => { delete x.layout; x.sizing = Object.assign(x.sizing || {}, { perGroupFinal: 6 }); Object.assign(x.flow.answers, { s_runs: { id: 'more', text: '3' }, s_batch: { id: 'more' }, s_mday: { id: 'several', text: '2' } }); });
    await redraw(); await allocate();
    const a1 = (await get()).allocation;
    assert.deepEqual(a1.blocks, ['run', 'batch', 'day'], 'every blocking factor is a block; the balanced one first');
    assert.deepEqual(a1.varies, ['batch', 'day'], 'the ones not balanced are still named');
    assert.deepEqual([...new Set(a1.list.map(x => x.place))].sort(), ['Run 1', 'Run 2', 'Run 3']);
    assert.match(await p.locator('#plan .alloc').innerText(), /Batch and day vary and are not balanced: include them in the analysis/);
    if (SHOTS) { await p.locator('#plan .alsum').scrollIntoViewIfNeeded(); await p.screenshot({ path: path.join(SHOTS, 'l1i-blocks.png') }); }

    /* 2. measuring over several days alone: the days are the blocks, every group in each day */
    await set(x => { delete x.flow.answers.s_runs; delete x.flow.answers.s_batch; x.flow.answers.s_mday = { id: 'several', text: '3' }; });
    await redraw(); await allocate();
    const a2 = (await get()).allocation;
    assert.deepEqual(a2.blocks, ['day']); assert.deepEqual(a2.varies, []);
    assert.deepEqual([...new Set(a2.list.map(x => x.place))].sort(), ['Day 1', 'Day 2', 'Day 3']);

    /* 3. a batch that is not the treatment unit, with the units on a saved layout: the places are balanced and the batch is a block too */
    await set(x => { delete x.flow.answers.s_mday; x.flow.answers.s_batch = { id: 'more' }; const G = TallyPlan.layoutGroups(x); x.layout = { layers: 1, rows: 3, cols: 4, groups: G, cells: {} }; });
    await redraw();
    await p.locator('#plan .alloc input[type=checkbox]').nth(1).check().catch(() => {});
    await allocate();
    const a3 = (await get()).allocation;
    assert.ok(a3.blocks.includes('batch'), 'batch is a block: ' + JSON.stringify(a3.blocks));
    assert.ok(a3.varies.includes('batch'));

    /* 4. three technical wells per sample: averaged per sample, so the list holds the biological units only (n per group x groups) */
    await set(x => { delete x.layout; delete x.flow.answers.s_batch; Object.assign(x.flow.answers, { s_sample: { ids: ['m0'] }, s_repeat_any: { id: 'yes' }, s_repeat_n: { id: 'three' } }); x.sizing.perGroupFinal = 5; });
    await redraw(); await allocate();
    const a4 = await get();
    const groups = a4.allocation.groups.length;
    assert.equal(a4.allocation.list.length, 5 * groups, 'one entry per biological unit, never per well');
    assert.equal(a4.allocation.n, 5 * groups);
    assert.ok(!a4.allocation.list.some(x => /well/i.test(JSON.stringify(x))));

    /* 5. more than a layout can hold: the room note is shown, and is still there after the Key is saved, read back and the Plan drawn again */
    await set(x => { delete x.flow.answers.s_sample; delete x.flow.answers.s_repeat_any; delete x.flow.answers.s_repeat_n; x.sizing.perGroupFinal = 90; });
    await redraw(); await allocate();
    const room = /There is room for 240 in a layout, so these 270 are allocated without one\./;
    assert.match(await p.locator('#plan .alloc').innerText(), room, 'shown after allocating');
    /* l1j: the status line (the first note in the box, the one read straight after allocating) carries it, not only a later paragraph */
    assert.match(await p.locator('#plan .alloc .almsg').first().innerText(), room, 'in the status line after allocating');
    const [dl] = await Promise.all([p.waitForEvent('download', { timeout: 8000 }), p.locator('#plan [data-act=key-save]').first().click()]);
    const text = fs.readFileSync(await dl.path(), 'utf8');
    await p.locator('#plan input[data-act=key-file]').setInputFiles({ name: 'key.json', mimeType: 'application/json', buffer: Buffer.from(text) });
    await p.locator('#plan .alkeystate[data-key-saved=yes]').waitFor({ timeout: 8000 });
    assert.match(await p.locator('#plan .alloc').innerText(), room, 'kept after the Key is saved');
    await redraw();
    assert.match(await p.locator('#plan .alloc').innerText(), room, 'kept after the Plan is drawn again');
    assert.match(await p.locator('#plan .alloc .almsg').first().innerText(), room, 'in the status line after the Plan is drawn again');
    assert.equal((await get()).allocation.layoutRoom.capacity, 240);
    if (SHOTS) { await p.locator('#plan .alloc').scrollIntoViewIfNeeded(); await p.screenshot({ path: path.join(SHOTS, 'l1i-room-note.png') }); }
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});
