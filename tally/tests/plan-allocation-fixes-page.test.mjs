// Job plan-novice L1b: checkpoint A review items S1 to S3, C1 to C3, R8, U1 on the Plan page. Run from tally/ after a build:
//   node build.mjs && node --test tests/plan-allocation-fixes-page.test.mjs ; SHOTS=<folder> saves 1366x768 screenshots (l1b-*.png).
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

test('allocation storage and safety: no group or seed in the plan, the Key saved and checked before sealing, confirmations, a cap', { skip: !chromium && 'playwright not installed', timeout: 300000 }, async () => {
  const b = await chromium.launch();
  try {
    const ctx = await b.newContext({ viewport: { width: 1366, height: 768 }, acceptDownloads: true });
    const p = await ctx.newPage();
    const errors = [], dialogs = []; let answer = true;
    p.on('pageerror', e => errors.push(String(e)));
    p.on('dialog', d => { dialogs.push(d.message()); (answer ? d.accept() : d.dismiss()); });
    await seedSilk(p); await p.addInitScript(() => { window.TALLY_FIELD_QUESTION = true; window.TALLY_LABELS_MORE = true; }); await (await dashFirst(p)).goto(PAGE);
    const click = sel => p.locator(sel).first().click({ timeout: 10000 });
    await click('[data-project="p-silk"]'); await click('#home .projpage a.c-experiment'); await click('#rail .nv:has-text("Plan")'); await pickField(p, 'silkworms'); await click('#qf-pack .btn.primary');
    await play(p, SILK);
    await p.locator('#plan .sec[data-row="groups"] .ln').waitFor({ timeout: 15000 });
    const get = () => p.evaluate(a => JSON.parse(JSON.stringify(eval(a))), ANS);
    const allocate = async () => { await p.locator('#plan .alloc [data-act=allocate]').scrollIntoViewIfNeeded(); await p.locator('#plan .alloc [data-act=allocate]').click(); await p.waitForTimeout(700); };
    await click('#plan .alloc summary');

    /* R8: the Plan has no second randomiser */
    assert.ok(!/Randomise/.test(await p.locator('#plan').innerText()), 'no Randomise button on the Plan');

    /* C3: refused above 5000 units, nothing changes */
    await p.evaluate(a => { const x = eval(a); x.sizing = Object.assign(x.sizing || {}, { perGroupFinal: 3000 }); }, ANS);
    await allocate();
    assert.match(await p.locator('#plan .alloc .almsg').first().innerText(), /more than 5000/);
    assert.ok(!(await get()).allocation, 'nothing allocated');
    await p.evaluate(a => { const x = eval(a); x.sizing.perGroupFinal = 9; }, ANS);

    /* C1: a hasher that throws leaves no half-set record */
    await p.evaluate(() => { window.__fp = TallySeal.fingerprint; TallySeal.fingerprint = async () => { throw new Error('no hash'); }; });
    await allocate();
    const a0 = await get();
    assert.ok(!a0.allocation && !a0.measureOrder && !a0.codes, 'a failed fingerprint changes nothing');
    await p.evaluate(() => { TallySeal.fingerprint = window.__fp; });

    /* S1: the plan holds no group and no seed; the Key holds them */
    await allocate();
    await p.locator('#plan .alsum').waitFor({ timeout: 15000 });
    const a1 = await get();
    const text = JSON.stringify([a1.allocation, a1.measureOrder, a1.codes]);
    assert.ok(!/"group"|"seed"|"groupCodes"/.test(text), 'no group and no seed in the plan');
    assert.ok(a1.allocation.list.length > 0 && a1.allocation.keySaved === false && /^[0-9a-f]{64}$/.test(a1.allocation.keyFingerprint));
    assert.ok(a1.allocation.list.every(x => !('group' in x)));
    /* L1e C1: a new allocation asks first even before the Key is saved; no keeps the one there is */
    answer = false; dialogs.length = 0;
    await allocate();
    assert.ok(dialogs.some(m => /replaces the allocation/.test(m)), 'asked before the Key is saved');
    assert.equal((await get()).allocation.keyFingerprint, a1.allocation.keyFingerprint, 'kept when refused');
    answer = true;
    /* the picture of the layout, when there is one, shows codes and no group (checked in the layout run below) */

    /* C2 and U1: tables have no empty column; one Print all; no Print under each block */
    const shape = await p.evaluate(() => [...document.querySelectorAll('#plan .altab table')].map(t => ({ heads: [...t.querySelectorAll('th')].map(x => x.textContent), cols: [...t.querySelectorAll('tr')].map(r => r.children.length) })));
    assert.ok(shape.length >= 2);
    for (const t of shape) { assert.ok(t.heads.every(h => h.trim()), 'no empty heading ' + JSON.stringify(t.heads)); assert.ok(t.cols.every(c => c === t.heads.length), 'same number of cells in every row'); }
    assert.equal(await p.locator('#plan .alloc [data-act=print-all]').count(), 1);
    assert.equal(await p.locator('#plan .alloc button:text-is("Print")').count(), 0);
    if (SHOTS) { await p.locator('#plan .alloc').scrollIntoViewIfNeeded(); await p.screenshot({ path: path.join(SHOTS, 'l1b-allocation.png') }); }

    /* S2: sealing refused until the Key is saved and read back */
    await click('#plan [data-act=seal]');
    await p.locator('.sealdlg').waitFor({ timeout: 8000 }).catch(() => {});
    if (await p.locator('.sealdlg').count()) {
      await p.locator('.sealdlg .btn.primary').click();
      await p.waitForTimeout(500);
      assert.match(await p.locator('.sealdlg .qerr').innerText(), /Save the Key first/);
      assert.ok(!(await get()).sealed && !(await p.evaluate(() => !!TallyProjects.project('p-silk').plan.sealed)), 'not sealed');
      await p.locator('.sealdlg .lnk').click();
    }
    assert.match(await p.evaluate(a => TallyPlanAllocation.sealBlock(eval(a)), ANS), /Save the Key first/);
    const keyBox = await p.locator('#plan .alloc .alkey').innerText();
    assert.match(keyBox, /The Key shows which group each code is in: keep it private until measuring is finished, in two copies/);
    assert.equal((keyBox.match(/\./g) || []).length, 2, 'one sentence, then the state');   /* L1h: one sentence; "not saved" only in the state line */
    assert.equal((await p.locator('#plan').innerText()).match(/not saved/gi).length, 1, '"not saved" shown once');
    const [dl] = await Promise.all([p.waitForEvent('download'), p.locator('#plan [data-act=key-save]').click()]);
    const keyPath = path.join(here, '..', '..', 'tmp-key-test.json');
    await dl.saveAs(keyPath);
    const keyText = fs.readFileSync(keyPath, 'utf8'); fs.unlinkSync(keyPath);
    const key = JSON.parse(keyText);
    assert.ok(key.rows.length >= 18);
    assert.match(key.salt, /^[0-9a-f]{32}$/); assert.ok(Number.isInteger(key.seed) && key.rows.every(r => r.group));
    /* a changed Key is refused */
    const bad = JSON.parse(keyText); bad.rows[0].group = bad.rows[0].group === bad.groups[0] ? bad.groups[1] : bad.groups[0];
    await p.locator('#plan input[data-act=key-file]').setInputFiles({ name: 'key.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(bad)) });
    await p.waitForTimeout(500);
    assert.match(await p.locator('#plan .alloc').innerText(), /This key does not match this plan/);
    assert.equal((await get()).allocation.keySaved, false);
    await p.locator('#plan input[data-act=key-file]').setInputFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('not a key') });
    await p.waitForTimeout(500);
    assert.match(await p.locator('#plan .alloc').innerText(), /not a Tally Key file/);
    /* the real Key is accepted */
    await p.locator('#plan input[data-act=key-file]').setInputFiles({ name: 'key.json', mimeType: 'application/json', buffer: Buffer.from(keyText) });
    await p.locator('#plan .alkeystate[data-key-saved=yes]').waitFor({ timeout: 8000 });
    assert.equal((await get()).allocation.keySaved, true);
    assert.equal(await p.evaluate(a => TallyPlanAllocation.sealBlock(eval(a)), ANS), '');
    assert.ok(await p.locator('#plan [data-act=key-second]').count() === 1, 'a second copy is offered');
    if (SHOTS) { await p.locator('#plan .alkey').scrollIntoViewIfNeeded(); await p.screenshot({ path: path.join(SHOTS, 'l1b-key.png') }); }
    const line = await p.evaluate(a => JSON.stringify(TallyPlanAllocation.sealItems(eval(a))), ANS);
    assert.ok(/Key/.test(line) && line.includes(a1.allocation.keyFingerprint.slice(0, 12)) && !/seed/.test(line));
    /* analysis: any key that matches is accepted, in the sealed words */
    const ok = await p.evaluate(async ([a, t]) => TallyPlanAllocation.keyCheck(eval(a), t, true), [ANS, keyText]);
    assert.equal(ok.ok, true); assert.equal(ok.message, 'Key matches the sealed plan');
    const no = await p.evaluate(async ([a, t]) => TallyPlanAllocation.keyCheck(eval(a), t, true), [ANS, JSON.stringify(bad)]);
    assert.equal(no.ok, false); assert.equal(no.message, 'This key does not match the sealed plan');

    /* C1: a new allocation, once the Key is saved, asks first; no keeps the old one, yes replaces it */
    const before = (await get()).allocation.keyFingerprint;
    answer = false; dialogs.length = 0;
    await allocate();
    assert.ok(dialogs.some(m => /replaces the allocation/.test(m)), 'asked in plain words');
    assert.equal((await get()).allocation.keyFingerprint, before, 'kept');
    answer = true;
    await allocate();
    assert.notEqual((await get()).allocation.keyFingerprint, before, 'replaced');
    assert.equal((await get()).allocation.keySaved, false);

    /* C1: Clear saved layout asks first when groups are placed on it */
    await p.evaluate(a => { const x = eval(a); const g = TallyPlan.layoutGroups(x)[0].id; x.layout = { layers: 1, rows: 3, cols: 4, groups: TallyPlan.layoutGroups(x), cells: { '0,0,0': { group: g } } }; }, ANS);
    await click('#rail .nv:has-text("Data")'); await click('#rail .nv:has-text("Plan")');
    const clear = p.locator('#plan button:text-is("Clear saved layout")');
    answer = false; dialogs.length = 0;
    await clear.evaluate(b => b.click()); await p.waitForTimeout(400);
    assert.ok(dialogs.some(m => /clear the groups you have placed/.test(m)));
    assert.ok((await get()).layout, 'kept when refused');
    answer = true;
    await clear.evaluate(b => b.click()); await p.waitForTimeout(400);
    assert.ok(!(await get()).layout, 'cleared when agreed');
    /* R2: only the first varying factor is balanced, its levels are asked; the others are listed as not balanced and are blocks too (l1i, M4) */
    await p.evaluate(a => { const x = eval(a); x.flow.answers.s_runs = { id: 'more', text: '3' }; x.flow.answers.s_batch = { id: 'more' }; delete x.layout; }, ANS);
    await click('#rail .nv:has-text("Data")'); await click('#rail .nv:has-text("Plan")');
    if (!(await p.locator('#plan details.alloc[open]').count())) await p.locator('#plan .alloc summary').click();
    await p.locator('#plan .alloc input[type=checkbox]').nth(1).uncheck();
    assert.equal(await p.locator('#plan .alloc input[type=number]').inputValue(), '3', 'the typed number of runs is the default');
    await p.locator('#plan .alloc input[type=number]').fill('4'); await p.locator('#plan .alloc input[type=number]').dispatchEvent('change');
    await allocate();
    const r2 = (await get()).allocation;
    assert.deepEqual(r2.blocks, ['run', 'batch']); assert.deepEqual(r2.varies, ['batch']); assert.equal(r2.placeWord, 'run');
    assert.deepEqual([...new Set(r2.list.map(x => x.place))].sort(), ['Run 1', 'Run 2', 'Run 3', 'Run 4']);
    assert.ok(!(await get()).allocation.list.some(x => 'group' in x));
    assert.match(await p.locator('#plan .alloc').innerText(), /Batch varies and is not balanced: include it in the analysis/);
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

/* WCAG relative luminance and contrast of two #rrggbb or rgb() colours */
const lum = c => {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(c), r = m ? m.slice(1).map(h => parseInt(h, 16)) : (c.match(/\d+(\.\d+)?/g) || []).slice(0, 3).map(Number);
  const [R, G, B] = r.map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * R + 0.7152 * G + 0.0722 * B;
};
const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

test('L1e screens: seal refused shown before pressing, method never cut, whole rows, buttons, toast clear of the seal, layout codes and contrast, crossover in orders', { skip: !chromium && 'playwright not installed', timeout: 300000 }, async () => {
  const b = await chromium.launch();
  try {
    const p = await (await b.newContext({ viewport: { width: 1366, height: 768 }, acceptDownloads: true })).newPage();
    const errors = [];
    p.on('pageerror', e => errors.push(String(e)));
    p.on('dialog', d => d.accept());
    await seedSilk(p); await p.addInitScript(() => { window.TALLY_FIELD_QUESTION = true; window.TALLY_LABELS_MORE = true; }); await (await dashFirst(p)).goto(PAGE);
    const click = sel => p.locator(sel).first().click({ timeout: 10000 });
    const shot = async (sel, name) => { if (!SHOTS) return; await p.locator(sel).first().scrollIntoViewIfNeeded(); await p.screenshot({ path: path.join(SHOTS, name) }); };
    const allocate = async () => { await p.locator('#plan .alloc [data-act=allocate]').scrollIntoViewIfNeeded(); await p.locator('#plan .alloc [data-act=allocate]').click(); await p.waitForTimeout(700); };
    await click('[data-project="p-silk"]'); await click('#home .projpage a.c-experiment'); await click('#rail .nv:has-text("Plan")'); await pickField(p, 'silkworms'); await click('#qf-pack .btn.primary');
    await play(p, SILK);
    await p.locator('#plan .sec[data-row="groups"] .ln').waitFor({ timeout: 15000 });
    await click('#plan .alloc summary');

    /* U4: every method's words fit the select, in every state */
    const cut = await p.evaluate(() => {
      const s = document.querySelector('#plan .alloc select'), cs = getComputedStyle(s), cx = document.createElement('canvas').getContext('2d');
      cx.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
      const room = s.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight) - 24;   /* 24 px for the arrow */
      return [...s.options].filter(o => cx.measureText(o.text).width > room).map(o => o.text);
    });
    assert.deepEqual(cut, [], 'method words cut');
    /* U3: no grey help, no repeated sentence */
    const opt = await p.locator('#plan .alloc').innerText();
    assert.doesNotMatch(opt, /The plan will hold|1:1 is equal groups|The units are spread/);
    assert.equal(await p.locator('#plan .alloc .alhelp').count(), 0);
    await shot('#plan .alloc .alform', 'l1e-options.png');

    await allocate();
    await p.locator('#plan .alsum').waitFor({ timeout: 15000 });
    /* U1: the reason sealing is refused is beside "Review and seal" before it is pressed */
    assert.equal(await p.locator('#plan .acts .seal-why').innerText(), 'Save the Key first.');
    if (SHOTS) { await p.locator('#plan .acts .seal-why').scrollIntoViewIfNeeded(); await p.locator('#plan .acts').first().screenshot({ path: path.join(SHOTS, 'l1e-seal-blocked.png') }); }
    /* U7: no links among the allocation's actions; every button at least 24 px each way */
    assert.equal(await p.locator('#plan .alloc button.lnk').count(), 0);
    const small = await p.evaluate(() => [...document.querySelectorAll('#plan .alloc button')].filter(x => x.offsetParent).map(x => [x.textContent || x.getAttribute('aria-label'), x.getBoundingClientRect()]).filter(([, r]) => r.width < 24 || r.height < 24).map(([t]) => t));
    assert.deepEqual(small, [], 'buttons smaller than 24 px');
    /* U6: a scrolling list shows whole rows only */
    const half = await p.evaluate(() => [...document.querySelectorAll('#plan .altab')].filter(t => t.scrollHeight > t.clientHeight + 1).flatMap(t => {
      const top = t.getBoundingClientRect().top + t.clientTop, bottom = top + t.clientHeight;
      return [...t.querySelectorAll('tbody tr')].map(r => r.getBoundingClientRect()).filter(r => r.top < bottom - 1 && r.bottom > bottom + 1).map(r => [r.top, r.bottom, bottom]);
    }));
    const geo = await p.evaluate(() => [...document.querySelectorAll('#plan .altab')].map(t => [t.getBoundingClientRect().top, t.clientTop, t.clientHeight, t.querySelector('thead').getBoundingClientRect().height, ...[...t.querySelectorAll('tbody tr')].slice(0, 3).map(r => r.getBoundingClientRect().height), getComputedStyle(document.documentElement).fontSize]));
    assert.deepEqual(half, [], 'a row cut mid-line ' + JSON.stringify(geo));
    await shot('#plan .alloc .alsum', 'l1e-allocation.png');
    await shot('#plan .alkey', 'l1e-key.png');
    /* U8: the message bar never sits over "Review and seal", scrolled to the foot of the page */
    await p.locator('#plan .alloc button:text-is("Download spreadsheet (CSV)")').first().click();
    await p.locator('#msg:not([hidden])').waitFor({ timeout: 5000 });
    await p.evaluate(() => { const s = document.scrollingElement; s.scrollTop = s.scrollHeight; document.querySelectorAll('*').forEach(e => { if (e.scrollHeight > e.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(e).overflowY)) e.scrollTop = e.scrollHeight; }); });
    const over = await p.evaluate(() => { const a = document.querySelector('#msg').getBoundingClientRect(), s = document.querySelector('#plan [data-act=seal]').getBoundingClientRect(); return a.left < s.right && s.left < a.right && a.top < s.bottom && s.top < a.bottom; });
    assert.equal(over, false, 'the message bar covers Review and seal');

    /* U5: the layout picture shows codes only, and an empty cell's edge has at least 3:1 contrast */
    await p.locator('#plan .alloc input[type=checkbox]').nth(1).check();
    await allocate();
    await p.locator('#plan .alsvg svg').waitFor({ timeout: 15000 });
    const svg = await p.evaluate(() => { const s = document.querySelector('#plan .alsvg svg'); return { rects: [...s.querySelectorAll('rect')].map(r => [r.getAttribute('fill'), r.getAttribute('stroke'), r.getAttribute('fill-opacity')]), cellText: [...s.querySelectorAll('text[fill="#334155"]')].map(t => t.textContent) }; });
    const empty = svg.rects.filter(r => r[0] === '#f8fafc');
    assert.ok(empty.length > 0 && empty.every(r => contrast(r[1], r[0]) >= 3), 'empty cell edge contrast ' + JSON.stringify(empty[0]));
    assert.ok(svg.cellText.length > 0 && svg.cellText.every(t => /^[A-HJKMNP-Z]{2,4}$/.test(t)), 'codes only in the cells: ' + svg.cellText.slice(0, 5).join());
    assert.doesNotMatch(await p.locator('#plan .alsvg').innerText().catch(() => ''), /Leaf|Blend|Pellet/);
    const domCells = await p.evaluate(() => [...document.querySelectorAll('#plan .olg-cell')].filter(c => !c.style.background).map(c => [c.textContent.trim(), getComputedStyle(c).borderTopColor, getComputedStyle(c).backgroundColor]));
    assert.ok(domCells.every(([t]) => t === ''), 'an empty cell on the layout shows no text');
    assert.ok(domCells.every(([, line, bg]) => contrast(line, bg) >= 3), 'empty cell edge contrast on the layout');
    await shot('#plan .alsvg', 'l1e-layout.png');

    /* crossover: orders and treatments, never groups */
    await p.evaluate(() => { const a = TallyProjects.project('p-silk').plan.answers; a.flow.choice = Object.assign({}, a.flow.choice, { id: 'xover', period: true }); });
    await click('#rail .nv:has-text("Data")'); await click('#rail .nv:has-text("Plan")');
    if (!(await p.locator('#plan details.alloc[open]').count())) await p.locator('#plan .alloc summary').click();
    assert.equal(await p.locator('#plan .alloc select').first().inputValue(), 'crossover');
    await allocate();
    const sum = await p.locator('#plan .alsum').innerText();
    assert.match(sum, /^\d+, each given all 3 treatments in 6 balanced orders/);
    assert.doesNotMatch(sum, /groups/);
    await shot('#plan .alloc .alform', 'l1e-crossover.png');
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});
