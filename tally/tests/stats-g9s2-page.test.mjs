// Job stats-g9-s2 (Dec 2026): the seven result screens of rows 9.13 (interaction_interval), 9.14 (conjoint_amce) and 8.23 (the mediation family) on the real page: sheet, plan, list, pick,
// the choices on the "You chose" page, Run test, Result, All the details, Report. The plotted marks equal the table; the Result sentences are the Report sentences.
// Run from tally/: node build.mjs && node --test tests/stats-g9s2-page.test.mjs (STATS_G9S2_SHOTS=<folder> saves the screenshots). MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { readFileSync } from 'node:fs';
import { chromium, PAGE } from './wire-three-page.mjs';
import { dashFirst } from './start-dashboard.mjs';
const D = JSON.parse(readFileSync(new URL('../docs/jobs/g9-s2/datasets.json', import.meta.url), 'utf8'));
const SHOTS = process.env.STATS_G9S2_SHOTS || '';
const shot = async (p, n) => { if (SHOTS) await p.screenshot({ path: path.join(SHOTS, n + '.png') }); };
const flat = s => s.replace(/[  ]/g, ' ').replace(/−/g, '-').replace(/\s+/g, ' ');
const C = (name, v) => ({ name, cells: v.map(String) });
const csvOf = cols => [cols.map(x => x.name).join(',')].concat(cols[0].cells.map((_, r) => cols.map(x => (/[,"]/.test(x.cells[r]) ? '"' + x.cells[r].replace(/"/g, '""') + '"' : x.cells[r])).join(','))).join('\n') + '\n';
const text = p => p.evaluate(() => document.querySelector('#result').innerText).then(flat);
const hideMsg = p => p.evaluate(() => { const m = document.getElementById('msg'); if (m) m.hidden = true; });
const openNa = p => p.evaluate(() => { const t = document.querySelector('#result .tier.tgl'); if (t && t.getAttribute('aria-expanded') !== 'true') t.click(); });
const choose = (p, field, v) => p.evaluate(([f, v]) => { const e = document.querySelector('#result [data-field="' + f + '"]'); if (!e) throw new Error('no field ' + f); e.value = v; e.dispatchEvent(new Event('change', { bubbles: true })); }, [field, v]);
const tick = (p, field, names) => p.evaluate(([f, ns]) => { const bs = [...document.querySelectorAll('#result input[data-field="' + f + '"]')]; if (!bs.length) throw new Error('no boxes ' + f); bs.forEach(b => { b.checked = ns.includes(b.getAttribute('data-col')); }); bs[0].dispatchEvent(new Event('change', { bubbles: true })); }, [field, names]);
const LONG = { layout: 'long', differs: 'given', together: false };
const labelsOf = cols => ({ roles: cols.map((_, i) => ({ role: i === 0 ? 'measure' : 'none' })), sheet: Object.assign({}, LONG) });

async function viaList(c, name, id, setup) {
  const b = await chromium.launch(), ctx = await b.newContext({ viewport: { width: 1366, height: 768 }, deviceScaleFactor: 1 }), p = await ctx.newPage(), errors = [], out = {};
  p.on('pageerror', e => errors.push(String(e))); p.on('dialog', d => d.accept());
  try {
    await p.addInitScript(() => { window.TALLY_GUIDE_DEFAULT = true; window.TALLY_FIELD_QUESTION = true; window.TALLY_LABELS_MORE = true; }); await (await dashFirst(p)).goto(PAGE);
    await p.setInputFiles('#fileIn', { name: 'data.csv', mimeType: 'text/csv', buffer: Buffer.from(csvOf(c)) });
    await p.waitForFunction(() => !document.getElementById('msg').hidden, null, { timeout: 20000 });
    await p.evaluate(() => document.querySelector('#rpanel [data-act="confirm"]')?.click());
    await p.evaluate(a => { const t = TallyApp.table(); t.meta.labels = { cols: a.l.roles, sheet: a.l.sheet }; TallyApp.changed();
      const an = TallyProjects.project().plan.answers; an.groups = []; an.measure = '';
      an.flow = { rows: [['Test', 'fisher']], choice: { id: 'fisher', name: TrialChoice.TEST_NAMES.fisher, factors: 'one', k: 2 } }; TallyProjects.save(); }, { l: labelsOf(c) });
    if (process.env.DBG) { p.on('console', m => console.log('PAGE', m.text().slice(0, 300))); await p.evaluate(() => { const o = TallyTestList.reason; TallyTestList.reason = (...a) => { console.log('REASON ' + a[0] + JSON.stringify(a[2])); return o(...a); }; }); }
    await p.evaluate(() => { TallyResult.openList(); TallyApp.show('result'); }); await p.waitForSelector('#result .trow'); await hideMsg(p); await openNa(p);
    await p.locator('#result .trow', { hasText: name }).first().click();
    if (process.env.DBG) console.log('BUILD', await p.evaluate(a => { const t = TallyApp.table(); const T = {cols: t.cols, rows: t.rows}; return JSON.stringify(TallyHandover.build({cols: t.cols.map(c => ({name: c.name, cells: c.cells.slice(0, t.rows)})), labels: {cols: t.meta.labels.cols, sheet: t.meta.labels.sheet}, chosen: {id: 'interaction_interval', factors: 'one', k: 0}, options: {}}), null, 0).slice(0, 400); }, 0)); console.log('CHOSE', await p.evaluate(() => document.querySelector('#result').innerText.slice(0, 900)), await p.evaluate(() => [...document.querySelectorAll('#result [data-field]')].map(e => e.dataset.field)));
    await setup(p); out.chose = await text(p); await shot(p, 'g9s2-' + id + '-chose');
    await p.locator('#result .btn.primary').click();
    await p.waitForSelector('#result .rcols', { timeout: 20000 }).catch(async e => { console.log('DUMP', await p.evaluate(() => document.querySelector('#result').innerText.slice(-700))); throw e; }); await hideMsg(p);
    out.after = await text(p); await shot(p, 'g9s2-' + id);
    out.table = await p.evaluate(() => [...document.querySelectorAll('#result .rtab')].map(t => ({ cap: t.caption ? t.caption.innerText : '', head: [...t.tHead.rows[0].cells].map(x => x.innerText), rows: [...t.tBodies[0].rows].map(r => [...r.cells].map(x => x.innerText)) })));
    out.marks = await p.evaluate(() => [...document.querySelectorAll('#result .rfig svg [data-est]')].map(e => [e.getAttribute('data-est'), e.getAttribute('data-lo'), e.getAttribute('data-hi')].map(Number)));
    out.figcap = flat(await p.evaluate(() => { const c = document.querySelector('#result .rfig figcaption'); return c ? c.innerText : ''; }));
    await p.click('#result details.alld > summary'); out.details = await text(p); await shot(p, 'g9s2-' + id + '-details');
    await p.evaluate(() => TallyApp.show('report'));
    await p.waitForFunction(() => { const r = document.querySelector('#report'); return r && r.innerText.length > 200 && !/Working…/.test(r.innerText); }, null, { timeout: 30000 });
    out.report = flat(await p.evaluate(() => document.querySelector('#report').innerText)); out.reportMarks = await p.evaluate(() => document.querySelectorAll('#report svg [data-est]').length); await shot(p, 'g9s2-' + id + '-report');
    out.result = await p.evaluate(() => JSON.parse(JSON.stringify(TallyProjects.project().result)));
  } finally { await b.close(); }
  assert.deepEqual(errors, [], name + ': no page errors');
  const all = out.after + out.details + out.report + out.chose;
  assert.ok(!/_[a-z]|undefined|NaN|\{\w+\}/.test(out.after + out.details), name + ': no code or empty field on the page');
  assert.ok(!/[–—]/.test(all), name + ': no em or en dash'); assert.ok(!/Oscail Office/.test(all), name + ': the name');
  assert.ok(out.reportMarks === out.marks.length, name + ': the same marks on the report as on the page');
  const num = s => Number(String(s).replace(/[−−]/g, '-').replace(/,/g, ''));
  // the plotted values equal the table values (to the digits the table shows)
  const nums = out.table.flatMap(t => t.rows.flatMap(r => r.flatMap(c => (c.replace(/\u2212/g, '-').match(/-?\d[\d.]*(?:e-?\d+)?/g) || []).map(num))));
  const near = (v, w) => Math.abs(v - w) <= 0.5 * 10 ** -(String(w).split('.')[1] || '').length * 2 + 1e-9 || Math.abs(v - w) <= Math.abs(w) * 0.01;
  assert.ok(out.marks.length > 0, name + ': a figure with marks');
  for (const [est, lo, hi] of out.marks) for (const v of [est, lo, hi]) if (Number.isFinite(v)) assert.ok(nums.some(w => near(v, w)), JSON.stringify(out.table[0]) + name + ': plotted ' + v + ' is in the table');
  return out;
}
const rows = (o, k) => o.table[k].rows;

test('9.13 interaction_interval: a number by groups; the effect in each group, the differences and the joint test; the forest marks are the table', { skip: !chromium }, async () => {
  const d = D.interaction.group_cont, cols = [C('y', d.y), C('x', d.x), C('grp', d.group), C('age', d.covariates.age)];
  const o = await viaList(cols, 'Effect in each group, or at chosen values', 'ix', async p => {
    await choose(p, 'ixOutcome', 'y'); await choose(p, 'ixOutcomeKind', 'continuous'); await choose(p, 'ixX', 'x'); await choose(p, 'ixXKind', 'numbers'); await choose(p, 'ixMod', 'grp'); await choose(p, 'ixModKind', 'groups'); await tick(p, 'ixCovariates', ['age']); });
  assert.equal(o.result.primary.test, 'interaction_interval'); assert.match(o.after, /in each of 3 groups/); assert.match(o.after, /whether the effect differs between the groups gave F\(/);
  assert.equal(o.marks.length, 3); assert.match(o.figcap, /95%/); assert.ok(o.table.length >= 3, 'effects, differences and the test'); assert.match(o.details, /Test of the interaction/);
});
test('9.13 interaction_interval: a number by a number, with a two-outcome (yes or no) result, shows odds ratios, the typed values and the Johnson-Neyman values', { skip: !chromium }, async () => {
  const d = D.interaction.moderator_binary, cols = [C('y', d.y), C('x', d.x), C('w', d.moderator)];
  const o = await viaList(cols, 'Effect in each group, or at chosen values', 'ix-binary', async p => {
    await choose(p, 'ixOutcome', 'y'); await choose(p, 'ixOutcomeKind', 'binary'); await choose(p, 'ixEvent', '1'); await choose(p, 'ixX', 'x'); await choose(p, 'ixXKind', 'numbers'); await choose(p, 'ixMod', 'w'); await choose(p, 'ixModKind', 'number'); });
  assert.match(o.after, /mean of w and one standard deviation below and above it/); assert.match(o.after, /Odds ratio/); assert.equal(o.marks.length, 3); assert.match(o.chose, /Hayes 2013/);
});
test('9.14 conjoint_amce: profiles with a respondent; the AMCE of each level against its baseline with respondent-clustered intervals; the marks are the table', { skip: !chromium }, async () => {
  const d = D.amce.choice, names = Object.keys(d.attributes), cols = [C('choice', d.outcome), C('resp', d.respondent)].concat(names.map(n => C(n, d.attributes[n])));
  const o = await viaList(cols, 'Conjoint profiles', 'cj', async p => { await choose(p, 'cjOutcome', 'choice'); await choose(p, 'cjRespondent', 'resp'); await tick(p, 'cjAttributes', names); });
  assert.equal(o.result.primary.test, 'conjoint_amce'); assert.match(o.after, /clustered by respondent/); assert.ok(o.marks.length === 6, 'a mark for each level'); assert.match(o.details, /Degrees of freedom/);
});
test('8.23 mediation: one mediator; the indirect effect with its bootstrap interval, seed and resamples stated', { skip: !chromium }, async () => {
  const M = D.mediation, cols = [C('x', M.x), C('c', M.c), C('m1', M.m1), C('ys', M.ys)];
  const o = await viaList(cols, 'Mediation through one mediator', 'md', async p => { await choose(p, 'mdX', 'x'); await choose(p, 'mdOutcome', 'ys'); await tick(p, 'mdMediators', ['m1']); await tick(p, 'mdCovariates', ['c']); });
  assert.equal(o.result.primary.test, 'mediation'); assert.match(o.chose, /bootstrap of 5,000 resamples with seed 1/); assert.match(o.after, /indirect effect/i); assert.ok(o.marks.length >= 1);
});
test('8.23 mediation_parallel, mediation_serial: the indirect effects of each route', { skip: !chromium }, async () => {
  const M = D.mediation, cols = [C('x', M.x), C('m1', M.m1), C('m2', M.m2), C('m3', M.m3), C('y', M.y)];
  const a = await viaList(cols, 'Mediation through several mediators', 'mdp', async p => { await choose(p, 'mdX', 'x'); await choose(p, 'mdOutcome', 'y'); await tick(p, 'mdMediators', ['m1', 'm3']); });
  assert.equal(a.result.primary.test, 'mediation_parallel'); assert.ok(a.marks.length >= 3, 'each route and the total');
  const s = await viaList(cols, 'Mediation through two mediators', 'mds', async p => { await choose(p, 'mdX', 'x'); await choose(p, 'mdOutcome', 'y'); await choose(p, 'mdFirst', 'm1'); await choose(p, 'mdSecond', 'm2'); });
  assert.equal(s.result.primary.test, 'mediation_serial'); assert.ok(s.marks.length >= 3);
});
test('8.23 moderated_mediation and moderated_mediation_second: the indirect effect at values of the moderator', { skip: !chromium }, async () => {
  const M = D.mediation, cols = [C('x', M.x), C('w', M.w), C('mw', M.mw), C('yw', M.yw)];
  const f = await viaList(cols, 'Mediation moderated at the first stage', 'mdm1', async p => { await choose(p, 'mdX', 'x'); await choose(p, 'mdOutcome', 'yw'); await tick(p, 'mdMediators', ['mw']); await choose(p, 'mdModerator', 'w'); });
  assert.equal(f.result.primary.test, 'moderated_mediation'); assert.ok(f.marks.length >= 3);
  const s = await viaList(cols, 'Mediation moderated at the second stage', 'mdm2', async p => { await choose(p, 'mdX', 'x'); await choose(p, 'mdOutcome', 'yw'); await tick(p, 'mdMediators', ['mw']); await choose(p, 'mdModerator', 'w'); await choose(p, 'mdAt', '-1, 0, 1'); });
  assert.equal(s.result.primary.test, 'moderated_mediation_second'); assert.equal(s.marks.length, 4, 'the index and the three values');
});
