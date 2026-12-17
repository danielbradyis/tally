// Job survival extras (5 Dec 2026): the Cox model with an interaction (coxinteraction) and the times of units sharing holders
// (vialfrailty), from the sheet to the Result page. The numbers on the page equal their independent references:
// coxinteraction: tests/refs-survextra/refs-coxinteraction.json (statsmodels 0.15.0 PHReg, Efron ties, profile limits; the data of
// refs-threefactor.json times[0] without Diet); vialfrailty: engine/results/test/refs-holderscore.json "plain" (R 4.3.3: lm on the
// holder means of coxph martingale residuals, uniroot limits).
// Run from tally/: node build.mjs && node --test tests/wire-survextra.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { dashFirst } from './start-dashboard.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, PAGE, num, sig2, says, ratio } from './wire-three-page.mjs';
const here = path.dirname(fileURLToPath(import.meta.url));
const read = (...p) => JSON.parse(fs.readFileSync(path.join(here, ...p), 'utf8'));
const ids = (n, p) => Array.from({ length: n }, (_, i) => p + String(i + 1).padStart(3, '0'));
const s = v => v.map(String);
/* the Result page of a test with holders draws its list once more while the holders are counted, so the shared opener (wire-three-page.mjs)
   can click a row just replaced; this one is the same steps with locators, which find the row again (never a weaker check) */
const quote = v => (/[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v);
const csvOf = c => [c.cols.map(x => quote(x.name)).join(',')].concat(c.cols[0].cells.map((_, r) => c.cols.map(x => quote(x.cells[r])).join(','))).join('\n') + '\n';
async function open(b, c) {
  const ctx = await b.newContext({ viewport: { width: 1366, height: 900 } }), p = await ctx.newPage(), errors = [];
  p.on('pageerror', e => errors.push(String(e))); p.on('dialog', d => d.accept());
  await (await dashFirst(p)).goto(PAGE);
  await p.setInputFiles('#fileIn', { name: c.id + '.csv', mimeType: 'text/csv', buffer: Buffer.from(csvOf(c)) });
  await p.waitForFunction(() => !document.getElementById('msg').hidden, null, { timeout: 20000 });
  await p.evaluate(() => document.querySelector('#rpanel [data-act="confirm"]')?.click());
  await p.evaluate(a => { const t = TallyApp.table(); t.meta.labels = { cols: a.roles, sheet: a.sheet || { layout: 'long', differs: 'given', together: false } };
    a.units.forEach((u, j) => { if (u) t.meta.cols[j].unit = u; }); TallyApp.changed();
    const an = TallyProjects.project().plan.answers; an.groups = a.order; an.measure = '';
    an.flow = { rows: [['Test', a.id]], choice: Object.assign({ id: a.id, name: TrialChoice.TEST_NAMES[a.id], factors: 'one', k: a.order.length || 1 }, a.choice) };
    TallyProjects.save(); TallyApp.show('plan'); }, { id: c.id, roles: c.roles, sheet: c.sheet || null, order: c.order, choice: c.choice, units: c.cols.map(x => (/\(([^)]*)\)\s*$/.exec(x.name) || ['', ''])[1]) });
  await p.evaluate(() => TallyApp.show('result'));
  let after = '', details = '', alert = '';
  if (await p.locator('#result .trow').count()) {
    await p.locator('#result .trow').first().click();
    await p.locator('#result .btn.primary').first().click();
    await p.waitForFunction(() => document.querySelector('#result .rcols') || (document.querySelector('#result [role=alert]') || {}).textContent || document.querySelector('#result .why, #result .warnline'), null, { timeout: 60000 }).catch(() => {});
    await p.evaluate(() => { const m = document.getElementById('msg'); if (m) m.hidden = true; });
    alert = await p.evaluate(() => (document.querySelector('#result [role=alert]') || {}).textContent || '');
    after = await p.evaluate(() => document.querySelector('#result').innerText);
    if (await p.locator('#result details.alld > summary').count()) { await p.locator('#result details.alld > summary').first().click(); details = await p.evaluate(() => document.querySelector('#result').innerText); }
  }
  const figure = await p.evaluate(() => { const f = document.querySelector('#result .rfig'); return f ? { svgs: f.querySelectorAll('svg').length, caption: (f.querySelector('figcaption') || {}).textContent || '', error: (f.querySelector('.qerr') || {}).textContent || '' } : null; });
  const result = await p.evaluate(() => JSON.parse(JSON.stringify((TallyProjects.project() || {}).result || null)));
  await ctx.close();
  return { after, details, result, errors, alert, figure };
}

export function coxinteractionCase() {
  const d = read('..', 'engine', 'results', 'test', 'refs-threefactor.json').times[0].data, n = d.t.length;
  return { id: 'coxinteraction', ref: read('refs-survextra', 'refs-coxinteraction.json'), order: ['ctl', 'trt'],
    cols: [{ name: 'Fly', cells: ids(n, 'F') }, { name: 'Treatment', cells: d.A.slice() }, { name: 'Sex', cells: d.B.slice() }, { name: 'Survival (days)', cells: s(d.t) }, { name: 'Died', cells: d.e.map(v => (v ? 'yes' : 'no')) }],
    roles: [{ role: 'id' }, { role: 'given' }, { role: 'given' }, { role: 'measure', sort: 'time', unit: 'days' }, { role: 'event', sort: 'yesno' }],
    choice: { factors: 'two', k: 2, f2: 'sex', name: 'Cox model with what is given, sex and their interaction (ratio of hazard ratios)' } };
}
export function vialfrailtyCase() {
  const h = read('..', 'engine', 'results', 'test', 'refs-holderscore.json').plain, d = h.data, n = d.time.length, g = d.x.map(v => (v ? 'infected' : 'sham'));
  return { id: 'vialfrailty', ref: h.ref, order: ['sham', 'infected'],
    cols: [{ name: 'Fly', cells: ids(n, 'F') }, { name: 'Vial', cells: d.cluster.map(v => 'V' + v) }, { name: 'Treatment', cells: g }, { name: 'Survival (hours)', cells: s(d.time) }, { name: 'Died', cells: d.event.map(v => (v ? 'yes' : 'no')) }],
    roles: [{ role: 'id' }, { role: 'holder' }, { role: 'given' }, { role: 'measure', sort: 'time', unit: 'hours' }, { role: 'event', sort: 'yesno' }],
    sheet: { layout: 'long', differs: 'given', together: true }, choice: { factors: 'one', k: 2, cluster: true } };
}

export function clusteredcatCase() {
  const c = read('..', 'engine', 'results', 'test', 'refs-clusteredcat-between.json').cases.find(q => q.id === 'two-groups-4cat'), d = c.data, n = d.y.length;
  return { id: 'clusteredcat', ref: c, order: c.groups.slice(),
    cols: [{ name: 'Fly', cells: ids(n, 'F') }, { name: 'Vial', cells: d.holder.map(String) }, { name: 'Treatment', cells: d.g.slice() }, { name: 'Wing shape', cells: d.y.slice() }],
    roles: [{ role: 'id' }, { role: 'holder' }, { role: 'given' }, { role: 'measure', sort: 'category' }],
    sheet: { layout: 'long', differs: 'given', together: true }, choice: { factors: 'one', k: 2, cluster: true } };
}

export function catslopeCase() {
  const c = read('..', 'engine', 'results', 'test', 'refs-catslope.json').cases.find(q => q.id === 'two-groups-3cat'), d = c.data;
  return { id: 'catslope', ref: c, order: c.groups.slice(),
    cols: [{ name: 'Mouse', cells: d.id.slice() }, { name: 'Group', cells: d.g.slice() }, { name: 'Week', cells: s(d.t) }, { name: 'Coat', cells: d.y.slice() }],
    roles: [{ role: 'id' }, { role: 'given' }, { role: 'date' }, { role: 'measure', sort: 'category' }], choice: { factors: 'one', k: 2, slope: true } };
}

test('page: Cox model with an interaction (statsmodels): the ratio of hazard ratios, its interval, LR test and each hazard ratio with Holm P', { skip: !chromium && 'no browser' }, async () => {
  const c = coxinteractionCase(), e = c.ref, b = await chromium.launch();
  try {
    const r = await open(b, c);
    assert.deepEqual(r.errors, []); assert.equal(r.alert, '');
    assert.equal(r.result && r.result.primary && r.result.primary.test, 'coxinteraction');
    const i = e.interaction;
    /* plain words (job plain-words, 6 Dec 2026): the ratio with its CI and P on the page, the LR χ² in All the details */
    says(assert, r.after, `ratio of hazard ratios ${ratio(i.hr)}, 95% CI ${ratio(i.lower)} to ${ratio(i.upper)}; P = ${sig2(i.p)})`, 'interaction'); says(assert, r.details, `LR χ²(1) = ${num(i.lr, 2)}`, 'LR χ² in All the details');
    for (const k of ['f', 'm']) { const q = e.treatmentIn[k];
      says(assert, r.after, `Within ${k}, the hazard `, 'subgroup ' + k); says(assert, r.after, `(hazard ratio ${ratio(q.hr)}, 95% CI ${ratio(q.lower)} to ${ratio(q.upper)}; adjusted P = ${sig2(q.pHolm)})`, 'hazard ratio in ' + k); }
    says(assert, r.details, 'Analysed 160', 'n');
    assert.ok(r.figure && r.figure.svgs === 2 && !r.figure.error, 'the figure: a panel for each sex');
    says(assert, r.figure.caption, 'per group', 'n in the legend');
  } finally { await b.close(); }
});

test('page: Cox model with the holder as the unit (R): the holder-level score t test and the hazard ratio with its interval', { skip: !chromium && 'no browser' }, async () => {
  const c = vialfrailtyCase(), e = c.ref, b = await chromium.launch();
  try {
    const r = await open(b, c);
    assert.deepEqual(r.errors, []); assert.equal(r.alert, '');
    assert.equal(r.result && r.result.primary && r.result.primary.test, 'vialfrailty');
    says(assert, r.after, `(P = ${sig2(e.p)})`, 'the P'); says(assert, r.details, `t(${e.df}) = ${num(e.t, 2)}`, 'the score t test in All the details');
    says(assert, r.after, `(hazard ratio ${ratio(Math.exp(e.coef))}, 95% CI ${ratio(Math.exp(e.lower))} to ${ratio(Math.exp(e.upper))})`, 'the hazard ratio');
    says(assert, r.details, 'Analysed 80', 'n');
    assert.ok(r.figure && r.figure.svgs === 1 && !r.figure.error, 'the figure');
    says(assert, r.figure.caption, 'in 5 vials', 'the vials in the legend');
  } finally { await b.close(); }
});

test('page: multinomial model with a robust variance by holder (R nnet, clubSandwich CR2): each relative risk ratio, its interval and Holm P', { skip: !chromium && 'no browser' }, async () => {
  const c = clusteredcatCase(), e = c.ref, b = await chromium.launch();
  try {
    const r = await open(b, c);
    assert.deepEqual(r.errors, []); assert.equal(r.alert, '');
    assert.equal(r.result && r.result.primary && r.result.primary.test, 'clusteredcat');
    const ps = e.coef.map((row, k) => { const se = e.seCr2[k][0], df = e.df[k][0], t = row[0] / se; return { k, b: row[0], se, df, t }; });
    const dist = await import('../engine/lm/boost-dist.mjs').then(m => m.loadDist());
    const p = ps.map(q => dist.tTwoSided(q.t, q.df)), adj = (o => { const out = []; let run = 0; o.forEach(([v, i], r) => { run = Math.max(run, Math.min(1, (p.length - r) * v)); out[i] = run; }); return out; })(p.map((v, i) => [v, i]).sort((a, b) => a[0] - b[0]));
    ps.forEach((q, i) => { const tq = dist.tInv(0.975, q.df), lev = e.levels[q.k + 1];
      says(assert, r.after, `${ratio(Math.exp(q.b))} (95% CI ${ratio(Math.exp(q.b - tq * q.se))} to ${ratio(Math.exp(q.b + tq * q.se))}; adjusted P = ${adj[i] >= 1 ? '1.0' : sig2(adj[i])}) for ${lev} versus ${e.levels[0]}`, 'ratio ' + lev); });
    says(assert, r.after, `(smallest adjusted P = ${sig2(Math.min(...adj))})`, 'the main P');
    says(assert, r.details, 'Analysed 116', 'n');
    assert.ok(r.figure && r.figure.svgs === 1 && !r.figure.error, 'the figure');
    says(assert, r.figure.caption, 'in 7 vials', 'the vials in the legend');
  } finally { await b.close(); }
});

test('page: multinomial model of the change over time (R nnet, clubSandwich CR2): each ratio per unit of time, its interval and Holm P', { skip: !chromium && 'no browser' }, async () => {
  const c = catslopeCase(), e = c.ref, b = await chromium.launch();
  try {
    const r = await open(b, c);
    assert.deepEqual(r.errors, []); assert.equal(r.alert, '');
    assert.equal(r.result && r.result.primary && r.result.primary.test, 'catslope');
    const dist = await import('../engine/lm/boost-dist.mjs').then(m => m.loadDist());
    const qs = e.coef.map((row, k) => { const b0 = [].concat(row)[0], se = [].concat(e.seCr2[k])[0], df = [].concat(e.df[k])[0]; return { k, b: b0, se, df, p: dist.tTwoSided(b0 / se, df) }; });
    const p = qs.map(q => q.p), adj = (o => { const out = []; let run = 0; o.forEach(([v, i], r) => { run = Math.max(run, Math.min(1, (p.length - r) * v)); out[i] = run; }); return out; })(p.map((v, i) => [v, i]).sort((a, b) => a[0] - b[0]));
    qs.forEach((q, i) => { const tq = dist.tInv(0.975, q.df), lev = e.levels[q.k + 1];
      says(assert, r.after, `${ratio(Math.exp(q.b))} (95% CI ${ratio(Math.exp(q.b - tq * q.se))} to ${ratio(Math.exp(q.b + tq * q.se))}; adjusted P = ${adj[i] >= 1 ? '1.0' : sig2(adj[i])}) for ${lev} versus ${e.levels[0]}`, 'ratio ' + lev); });
    says(assert, r.after, `(smallest adjusted P = ${sig2(Math.min(...adj))})`, 'the main P');
    says(assert, r.details, 'Analysed 72', 'n');
    assert.ok(r.figure && r.figure.svgs === 1 && !r.figure.error, 'the figure');
  } finally { await b.close(); }
});
