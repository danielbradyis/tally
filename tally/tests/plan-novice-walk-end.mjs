// Job plan-novice, lane L6: the end of a novice walk. finishPlan drives the sizing page with "Not sure" and seals the plan;
// endFailures reads the project's answers (CONTRACTS.md shapes) and lists everything missing, each tagged with the lane that owns it.
// Not a test file. MIT License, Copyright (c) 2026 Daniel Brady.
import { readFileSync } from 'node:fs';
import { flat } from './plan-novice-walk-lib.mjs';

const clickIf = async (p, sel, log, what, timeout = 4000) => {
  try { await p.locator(sel).first().click({ timeout }); log.push(what); return true; } catch { log.push('MISSING ' + what); return false; }
};

const vis = async loc => (await loc.count()) > 0 && await loc.first().isVisible().catch(() => false);

/** Open the sizing page and size the plan as a novice would (L6c, 10 Dec 2026, to the pages after L7 to L9): "Not sure" on every
 *  number Tally offers it for (the routed page of plan-routing.js: each [data-ns] whose box is empty; the two-group page of
 *  plan-seal.js: the spread card's "Not sure: show me some choices" and the page's "Not sure" links), Tally's marked planning value
 *  wherever a table offers one ("Use the planning value"), then the number Tally says is needed. With `paperEntry` the paper's numbers
 *  go into the paper card instead of "Not sure" on the spread. Then the allocation, the Key saved and read back, and the seal.
 *  Returns the steps taken; a step Tally does not offer is logged as MISSING. */
export async function finishPlan(p, { paperEntry = null } = {}) {
  const log = [];
  if (!(await clickIf(p, '#plan .sec[data-row="size"] .pen', log, 'open sample size', 15000))) return log;
  if (!(await size(p, log, paperEntry))) return log;
  await allocate(p, log);
  await clickIf(p, '#plan [data-act=seal]', log, 'seal', 6000);
  await clickIf(p, '.sealdlg .btn.primary', log, 'confirm seal', 3000);
  await p.locator('#plan .sl').waitFor({ timeout: 8000 }).catch(() => log.push('MISSING sealed plan page'));
  return log;
}

/** The sizing pages, step by step until the page goes back to the plan. Returns true when a size was taken. */
async function size(p, log, paperEntry) {
  const SIZE = '#plan .pg.plan.size', tapped = new Set();
  let paperDone = false;
  for (let step = 0; step < 30; step++) {
    await p.waitForTimeout(300);
    if (!(await p.locator(SIZE).count())) return true;
    const outside = p.locator('#plan [data-outside]');
    if (await outside.count()) { log.push('MISSING sample size shown (' + flat(await outside.first().innerText()) + ')'); return false; }
    const routed = (await p.locator(SIZE + '[data-route]').count()) > 0;
    /* a table of planning values: Tally's recommendation is its marked row (on a routed page the table stays after the pick: once) */
    if (await vis(p.locator('#plan [data-act=use-convention]')) && !(routed && tapped.has('convention'))) {
      tapped.add('convention'); await p.locator('#plan [data-act=use-convention]').first().click(); log.push('planning value'); continue;
    }
    /* the routed page (plan-routing.js) */
    if (routed) {
      const keys = await p.$$eval('#plan .szp [data-ns][aria-pressed="false"]', es => es.map(e => e.dataset.ns));
      for (const key of keys) {
        if (tapped.has('ns ' + key)) continue;
        const v = await p.locator(`#plan .szp .sz[data-key="${key}"]`).first().inputValue().catch(() => '');
        if (v.trim()) continue;   /* a number the Plan already holds */
        tapped.add('ns ' + key); await p.locator(`#plan .szp [data-ns="${key}"]`).first().click(); log.push('not sure ' + key);
      }
      const use = p.locator('#plan [data-act="route-use"]');
      try { await use.waitFor({ state: 'visible', timeout: 90000 }); } catch { log.push('MISSING sample size shown'); return false; }
      await p.waitForTimeout(1000);
      if (!tapped.has('convention') && await vis(p.locator('#plan [data-act=use-convention]'))) continue;
      try { await use.waitFor({ state: 'visible', timeout: 90000 }); } catch { log.push('MISSING sample size shown'); return false; }
      log.push(flat(await use.innerText())); await use.click(); continue;
    }
    /* the spread card of the two-group page (plan-seal.js spreadCard) */
    if (await p.locator('#plan [data-act=ns-spread]').count()) {
      if (paperEntry && !paperDone) { paperDone = true; if (!(await paper(p, log, paperEntry))) return false; continue; }
      if (tapped.has('ns-spread')) { log.push('MISSING planning value table after "Not sure" on the spread'); return false; }
      tapped.add('ns-spread'); await p.locator('#plan [data-act=ns-spread]').click(); log.push('not sure spread');
      await p.locator('#plan [data-act=use-convention]').waitFor({ timeout: 30000 }).catch(() => {});
      continue;
    }
    /* the two-group page: its "Not sure" links, then the number needed */
    let hit = false;
    for (const act of ['ns-smallest', 'ns-share', 'ns-loss', 'ns-icc']) {
      if (tapped.has(act) || !(await vis(p.locator(`#plan [data-act="${act}"]`)))) continue;
      tapped.add(act); await p.locator(`#plan [data-act="${act}"]`).first().click(); log.push('not sure ' + act.slice(3)); hit = true;
      await p.waitForTimeout(500);
      break;
    }
    if (hit) continue;
    if (await vis(p.locator('#plan [data-act=use-needed]'))) { log.push(flat(await p.locator('#plan [data-act=use-needed]').innerText())); await p.locator('#plan [data-act=use-needed]').click(); continue; }
    const use = p.locator(SIZE + ' .szp > .btn.primary');
    try { await use.first().waitFor({ state: 'visible', timeout: 30000 }); } catch { log.push('MISSING sample size shown'); return false; }
    await p.waitForTimeout(800);
    if (await vis(p.locator('#plan [data-act=use-needed]'))) continue;
    log.push(flat(await use.first().innerText())); await use.first().click();
  }
  log.push('MISSING a way off the sizing page'); return false;
}

/** A paper's numbers typed into the paper card: the form is chosen from the boxes given (mean and SE, an interval, a median and
 *  quartiles), then Tally's "Use" button. */
async function paper(p, log, entry) {
  const card = p.locator('#plan .pdpaper').first();
  if (!(await card.count())) { log.push('MISSING paper card'); return false; }
  const form = entry.se ? 'pm' : entry.lo ? 'ci' : entry.median ? 'median_iqr' : 'pm';
  await card.locator('select[aria-label="What the paper gives"]').selectOption(form);
  if (entry.se) await card.locator('select[aria-label="What the ± is"]').selectOption('se');
  for (const [k, v] of Object.entries(entry)) {
    const box = card.locator(`[data-paper="${k}"]`).first();
    if (await box.count()) { await box.fill(v); await box.dispatchEvent('change'); log.push('paper ' + k); } else { log.push('MISSING paper box ' + k); return false; }
  }
  const use = card.locator('[data-act=paper-use]').first();
  /* the card works each box out as it changes: the button of the last box typed is the one to press */
  for (let i = 0; i < 3; i++) {
    await p.waitForTimeout(1500);
    try { await use.waitFor({ timeout: 30000 }); } catch { log.push('MISSING paper spread shown'); return false; }
    const what = flat(await use.innerText().catch(() => ''));
    await use.click({ timeout: 3000 }).catch(() => {});
    if (await p.locator('#plan [data-act=ns-spread]').waitFor({ state: 'detached', timeout: 5000 }).then(() => true, () => false)) { log.push(what); return true; }
  }
  log.push('MISSING the paper\'s spread taken'); return false;
}

/** Press the allocation button (the wrapper class may be renamed, so the button is found by data-act), then save the key file when the
 *  page asks (a step that comes before sealing; if no key button exists the log says so and the end checks fail on keySaved). */
export async function allocate(p, log) {
  /* L1h: with one group (o_differs "no") the allocation box holds one sentence and no button; nothing is allocated */
  const one = p.locator('#plan [data-act=one-group]').first();
  if (await one.count()) { log.push('one group sentence seen: ' + flat(await one.innerText().catch(() => ''))); return true; }
  const btn = p.locator('#plan [data-act=allocate]').first();
  if (!(await btn.count())) { log.push('MISSING allocation button'); return false; }
  if (!(await btn.isVisible())) {
    const box = p.locator('#plan details:has([data-act=allocate])').first();
    if (await box.count()) await box.locator('summary').first().click().catch(() => {});
  }
  try { await btn.scrollIntoViewIfNeeded(); await btn.click({ timeout: 4000 }); log.push('allocate'); } catch { log.push('MISSING allocation button usable'); return false; }
  if (!(await p.locator('#plan .alsum').first().waitFor({ timeout: 15000 }).then(() => true, () => false))) {
    const say = flat(await p.locator('#plan .alloc .almsg').first().innerText({ timeout: 1000 }).catch(() => ''));
    log.push('MISSING allocation list shown' + (say ? ' (Tally says: ' + say + ')' : '')); return false;
  }
  /* the page's note after allocating (it is replaced by the next draw, so it is read now and logged for the end checks) */
  log.push('allocation message: ' + flat(await p.locator('#plan .alloc .almsg').first().innerText({ timeout: 1000 }).catch(() => '')));
  /* L1b: "Download key file", then that file chosen again in the Key box, before the plan can be sealed */
  const key = p.locator('#plan [data-act=key-save]').first();
  if (!(await key.count())) { log.push('MISSING Download key file'); return false; }
  const [dl] = await Promise.all([p.waitForEvent('download', { timeout: 8000 }).catch(() => null), key.click({ timeout: 3000 }).catch(() => {})]);
  if (!dl) { log.push('MISSING key file download'); return false; }
  const text = readFileSync(await dl.path(), 'utf8');
  log.push('key saved');
  await p.locator('#plan input[data-act=key-file]').setInputFiles({ name: 'key.json', mimeType: 'application/json', buffer: Buffer.from(text) });
  await p.locator('#plan .alkeystate[data-key-saved=yes]').waitFor({ timeout: 8000 }).then(() => log.push('key read back'), () => log.push('MISSING key accepted after reading it back'));
  return true;
}

/** Everything the walk can read afterwards. */
export async function readEnd(p) {
  const st = await p.evaluate(() => {
    const pr = window.TallyProjects.project('p-silk');
    return { answers: pr.plan.answers || {}, layoutShape: !!pr.plan.layoutShape, sealed: pr.plan.sealed ? JSON.stringify(pr.plan.sealed) : '' };
  });
  const planText = flat(await p.locator('#plan').innerText().catch(() => ''));
  let reportText = '';
  try { await p.locator('#rail .nv:has-text("Report")').first().click({ timeout: 3000 }); await p.waitForTimeout(800); reportText = flat(await p.locator('#report').first().innerText().catch(() => '')); } catch { /* no report page */ }
  return { ...st, planText, reportText, sealText: flat(await p.locator('#plan .srec').innerText().catch(() => '')) };
}

const isNum = v => typeof v === 'number' && Number.isFinite(v) && v > 0;
/** The failures of one walk, each "[lane] what". `want` = { design, designLane, ref?, ... }. Empty list means the walk is complete. */
export function endFailures(end, want, log = []) {
  const f = [], a = end.answers, z = a.sizing, L = a.allocation;
  const all = end.planText + ' ' + end.sealText + ' ' + end.sealed + ' ' + end.reportText;
  for (const l of log) if (l.startsWith('MISSING')) f.push('[L2] sizing/seal page: ' + l);
  if (!z) f.push('[L2] a.sizing is missing: no sample size reached the plan answers');
  else {
    if (z.design !== want.design) f.push(`[${want.designLane}] a.sizing.design is "${z.design}", expected "${want.design}"`);
    if (!isNum(z.perGroup) || !isNum(z.total)) f.push(`[${want.designLane}] a.sizing has no number (perGroup ${z.perGroup}, total ${z.total})`);
    if (!z.convention || !z.convention.what) f.push('[L2] a.sizing.convention is empty although every planning value was "Not sure"');
    if (!(z.loss > 0) || !isNum(z.totalFinal)) f.push('[L2] a.sizing has no loss allowance (loss, perGroupFinal, totalFinal)');
    if (want.ref) {
      const r = want.ref, tol = r.tol || 0;
      if (isNum(z.perGroup) && Math.abs(z.perGroup - r.perGroup) > tol) f.push(`[${want.designLane}] n per ${r.unit.replace(/s$/, '')} is ${z.perGroup}, reference ${r.perGroup} (${r.note})`);
      if (isNum(z.perGroupFinal) && Math.abs(z.perGroupFinal - r.perGroupFinal) > tol + 1) f.push(`[L2] n with 10% losses per group is ${z.perGroupFinal}, reference ${r.perGroupFinal}`);
      if (r.unit && z.unit && z.unit !== r.unit) f.push(`[${want.designLane}] a.sizing.unit is "${z.unit}", expected "${r.unit}"`);
    }
  }
  if (!/convention/i.test(end.sealText + ' ' + end.sealed)) f.push('[L2] the seal does not say a convention was used');
  if (!/convention/i.test(end.reportText)) f.push('[L5] the report does not say a convention was used');
  /* L1h: one group (o_differs "no") has nothing to share out, so no allocation, order or codes exist; the page says so in one sentence */
  const oneGroup = !!(a.flow && a.flow.answers && a.flow.answers.o_differs && a.flow.answers.o_differs.id === 'no');
  const seenOne = log.some(l => l.startsWith('one group sentence seen: ') && l.length > 'one group sentence seen: '.length) || /nothing to share out between groups/i.test(end.planText);
  if (oneGroup) {
    if (!seenOne) f.push('[L1] one group: the page did not show the one-group sentence');
    if (L && Array.isArray(L.list) && L.list.length) f.push('[L1] one group but an allocation list with ' + L.list.length + ' entries was written');
    /* an allocation that exists must still not unblind, whatever the answer was */
    if (L && (('seed' in L) || (Array.isArray(L.list) && L.list.some(u => 'seed' in u || 'group' in u)) || JSON.stringify(L).match(/"(seed|group)"\s*:/))) f.push('[L1] one group: a.allocation holds a seed or group');
  }
  else if (!L || !L.list || !L.list.length) f.push('[L1] a.allocation.list is missing or empty');
  else {
    if (!L.keyFingerprint || L.prng !== 'mulberry32') f.push('[L1] a.allocation lacks keyFingerprint or prng');
    if (L.keySaved !== true) f.push('[L1] the key file was not saved (a.allocation.keySaved is not true)');
    /* the shareable plan must not unblind: no group and no seed anywhere in the allocation */
    if ('seed' in L || L.list.some(u => 'seed' in u)) f.push('[L1] a.allocation holds a seed: the plan could be unblinded (the seed belongs in the key file)');
    if (L.list.some(u => 'group' in u)) f.push('[L1] a.allocation.list holds a group per unit: the plan could be unblinded (code to group belongs in the key file)');
    if (JSON.stringify(L).match(/"(seed|group)"\s*:/)) f.push('[L1] "seed" or "group" appears in a.allocation');
    /* L1h: more units than a layout holds (240 on the shelf) are allocated without one, with a note that says so */
    if (L.list.length <= 240 && !L.list.some(u => u.place != null)) f.push('[L1] no layout: no unit has a place');
    /* the room note exists only where a saved layout was asked for (plan-allocation.js: inside useLayout); without one nothing is dropped, so none is owed */
    if (L.list.length > 240 && end.layoutShape && !log.some(l => /room for \d+ in a layout/i.test(l)) && !/room for \d+ in a layout/i.test(end.planText)) f.push('[L1] over 240 units without a layout but the page shows no room note');
    if (!L.list.some(u => u.order != null)) f.push('[L1] no measuring order on the allocation list');
    if (!L.list.some(u => u.code)) f.push('[L1] no blinding codes on the allocation list');
  }
  if (oneGroup) { /* no measuring order or codes */ }
  else if (!a.measureOrder || !(a.measureOrder.list || []).length) f.push('[L1] a.measureOrder.list is missing');
  if (!oneGroup && (!a.codes || a.codes.perUnit !== true || !a.codes.keyFile)) f.push('[L1] a.codes is missing, not one per unit, or has no separate key file');
  if (!end.sealed) f.push('[L2] the plan was not sealed');
  if (/\ballocated by Tally\b/i.test(end.reportText) && !(L && L.list && L.list.length)) f.push('[L5] the report says Tally allocated, but no list exists');
  return f;
}
