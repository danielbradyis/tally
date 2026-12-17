// Job stats-g3-s3 (10 Dec 2026): the screens of rows 3.14 (mixture model, robust parameter design) and 3.21 (optimal designs) on the real page, each
// from the dashboard (start-dashboard.mjs dashFirst) with no plan from the questions: the sheet as entered (a mixture: a run code, the component
// columns, the measurement; a robust design and an optimal design: no measurement column at all), the list reached under the reason, the test
// picked, its columns ticked on the "You chose" page (errors as check rows tied to their boxes, nothing crossed before anything is picked), Run test,
// the Result page, All the details, the Report and the Word file. Every number is the referenced one (tests/stats-g3s3-data.mjs), as the page rounds
// it. Pictures at 1366 x 768 when STATS_G3S3_SHOTS names a folder. Run from tally/: node build.mjs && node --test tests/stats-g3s3-page.test.mjs.
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import fs from 'node:fs';
import { chromium, PAGE } from './wire-three-page.mjs';
import { dashFirst } from './start-dashboard.mjs';
import { REF, COMPONENTS, RPD_FACTORS, RPD_RESULTS, sig, mixSheet, robustSheet, optSheet } from './stats-g3s3-data.mjs';
const SHOTS = process.env.STATS_G3S3_SHOTS || '';
const shot = async (p, n) => { if (SHOTS) await p.screenshot({ path: path.join(SHOTS, n + '.png') }); };
const flat = s => s.replace(/[\u00a0\u202f\u2009]/g, ' ').replace(/−/g, '-');
const fsig = (v, k) => flat(sig(v, k));
const csvOf = c => [c.cols.map(x => x.name).join(',')].concat(c.cols[0].cells.map((_, r) => c.cols.map(x => x.cells[r] === undefined ? '' : x.cells[r]).join(','))).join('\n') + '\n';
const text = p => p.evaluate(() => document.querySelector('#result').innerText).then(flat);
const hideMsg = p => p.evaluate(() => { const m = document.getElementById('msg'); if (m) m.hidden = true; });
const toList = async p => { await p.evaluate(() => { TallyResult.openList(); TallyApp.show('result'); }); await p.waitForSelector('#result .trow'); await hideMsg(p); };
const openNa = p => p.evaluate(() => { const t = document.querySelector('#result .tier.tgl'); if (t && t.getAttribute('aria-expanded') !== 'true') t.click(); });
/* a column ticked on the "You chose" page (field designFactors or designResponses): the box's change, as the user's; the page is drawn again after each */
const tick = (p, field, name, on = true) => p.evaluate(([f, n, on]) => { const e = [...document.querySelectorAll(`#result input[data-field="${f}"]`)].find(x => x.getAttribute('data-col') === n); if (!e) throw new Error('no box ' + n); e.checked = on; e.dispatchEvent(new Event('change', { bubbles: true })); }, [field, name, on]);
const pick = (p, field, v) => p.evaluate(([f, v]) => { const e = document.querySelector('#result [data-field="' + f + '"]'); if (!e) throw new Error('no field ' + f); e.value = v; e.dispatchEvent(new Event('change', { bubbles: true })); }, [field, v]);
/* the form's state: the crossed check rows, and each field marked invalid with the check row it points to (that row's class and words) */
const form = p => p.evaluate(() => ({ crossed: document.querySelectorAll('#result .conds li.bad').length,
  invalid: [...document.querySelectorAll('#result [aria-invalid="true"]')].map(e => { const r = document.getElementById(e.getAttribute('aria-describedby') || ''); return [e.getAttribute('data-col') || e.getAttribute('data-field'), r ? r.className : null, r ? r.textContent : null]; }) }));

const NO_GROUP = 'A designed experiment needs no group column: pick one of these tests. To compare groups, mark a group column in the datasheet.';
/* the page with no group (or no measurement) column: the list before "Go to the datasheet", which is secondary; the names listed before the toggle of the tests that do not apply */
const canRun = p => p.evaluate(() => { const r = document.querySelector('#result .pg'), t = r.querySelector('.tests'), b = [...r.querySelectorAll('button')].find(x => x.textContent === 'Go to the datasheet');
  const can = []; for (const e of t.querySelectorAll('.trow, .tier.tgl')) { if (e.classList.contains('tgl')) break; can.push(e.querySelector('.tn') ? e.querySelector('.tn').textContent : ''); }
  return { listFirst: !!(t && b && (t.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING)), secondary: !!b && !b.classList.contains('primary'), can }; });
/* the sheet, labelled as the right panel would, with no plan; then the list, the pick, the columns, Run test and every page after it */
async function viaList(b, c, name, shotName, ticks, { bad = null, more = [] } = {}) {
  const ctx = await b.newContext({ viewport: { width: 1366, height: 768 }, acceptDownloads: true }), p = await ctx.newPage(), errors = [], out = {};
  p.on('pageerror', e => errors.push(String(e))); p.on('dialog', d => d.accept());
  try {
    await p.addInitScript(() => { window.TALLY_GUIDE_DEFAULT = true; window.TALLY_FIELD_QUESTION = true; window.TALLY_LABELS_MORE = true; }); await (await dashFirst(p)).goto(PAGE);
    await p.setInputFiles('#fileIn', { name: 'data.csv', mimeType: 'text/csv', buffer: Buffer.from(csvOf(c)) });
    await p.waitForFunction(() => !document.getElementById('msg').hidden, null, { timeout: 20000 });
    await p.evaluate(() => document.querySelector('#rpanel [data-act="confirm"]')?.click());
    await p.evaluate(a => { const t = TallyApp.table(); t.meta.labels = { cols: a.roles, sheet: a.sheet }; const j = a.roles.findIndex(r => r.role === 'measure'); if (j >= 0) t.meta.cols[j].unit = a.roles[j].unit; TallyApp.changed();
      const an = TallyProjects.project().plan.answers; an.measure = ''; delete an.flow; TallyProjects.save(); }, { roles: c.roles, sheet: c.sheet });
    await toList(p);
    out.noGroup = await text(p); out.noGroupOrder = await canRun(p); await shot(p, shotName + '-no-group');
    await openNa(p);
    await p.locator('#result .trow', { hasText: name }).first().click();
    assert.ok(await p.isDisabled('#result .btn.primary'), name + ': no run before the columns are picked');
    const empty = await form(p);
    assert.deepEqual([empty.crossed, empty.invalid], [0, []], name + ': nothing crossed or marked before anything is picked');
    await shot(p, shotName + '-form-empty');
    if (bad) {   /* a column that does not fit: the error beside its box, the box marked and pointing to it, the row an alert */
      for (const [f, n] of bad.ticks) await tick(p, f, n);
      const f = await form(p);
      assert.ok(f.invalid.length >= 1, name + ': the wrong field is marked');
      assert.ok(f.invalid.every(q => q[1] === 'bad'), name + ': each marked field points to a crossed check row');
      assert.ok(f.invalid.some(q => bad.re.test(flat(q[2] || ''))), name + ': ' + JSON.stringify(f.invalid));
      if (bad.both) assert.equal(f.invalid.filter(q => q[0] === bad.both && bad.re.test(flat(q[2] || ''))).length, 2, name + ': both boxes of ' + bad.both + ' marked: ' + JSON.stringify(f.invalid));
      assert.equal(await p.evaluate(() => [...document.querySelectorAll('#result .conds li.bad[role=alert]')].length >= 1), true, name + ': the row that turned bad is an alert');
      assert.ok(await p.isDisabled('#result .btn.primary'), name + ': no run while a column does not fit');
      await shot(p, shotName + '-form-error');
      for (const [f, n] of bad.ticks.slice().reverse()) await tick(p, f, n, false);
    }
    for (const [f, n] of ticks) await tick(p, f, n);
    for (const [field, v] of more) await pick(p, field, v);
    out.chose = await text(p); await shot(p, shotName + '-form');
    assert.deepEqual((await form(p)).invalid, [], name + ': nothing marked once the columns fit');
    assert.ok(!(await p.isDisabled('#result .btn.primary')), name + ': Run test once the columns are picked');
    await p.locator('#result .btn.primary').click();
    await p.waitForSelector('#result .rcols', { timeout: 60000 }); await hideMsg(p);
    out.after = await text(p); await shot(p, shotName);
    out.figure = await p.evaluate(() => { const s = document.querySelector('#result .rfig svg'); if (!s) return null; const v = s.getBoundingClientRect();
      const ts = [...s.querySelectorAll('text')], inside = ts.every(t => { const b = t.getBoundingClientRect(); return b.left >= v.left - 1 && b.right <= v.right + 1 && b.top >= v.top - 1 && b.bottom <= v.bottom + 1; });
      const scale = v.width / (s.viewBox.baseVal.width || v.width), small = ts.filter(t => parseFloat(getComputedStyle(t).fontSize) * scale < 11 - 0.01).map(t => t.textContent);
      /* contour labels (fix round 1): none over another label or over the triangle's edge line */
      const box = e => { const b = e.getBoundingClientRect(); return { l: b.left, r: b.right, t: b.top, b: b.bottom }; }, hit = (a, c) => a.l < c.r && c.l < a.r && a.t < c.b && c.t < a.b;
      const cl = [...s.querySelectorAll('text.clab')].map(box), others = ts.filter(t => !t.classList.contains('clab')).map(box);
      const tri = s.querySelector('path.tri'), M = tri ? tri.getScreenCTM() : null, edge = [];
      if (tri) { const L = tri.getTotalLength(); for (let i = 0; i <= 600; i++) { const q = tri.getPointAtLength(L * i / 600); edge.push([M.a * q.x + M.c * q.y + M.e, M.b * q.x + M.d * q.y + M.f]); } }
      const clash = cl.filter((a, i) => cl.some((c, j) => j !== i && hit(a, c)) || others.some(c => hit(a, c)) || edge.some(([px, py]) => px > a.l && px < a.r && py > a.t && py < a.b)).length;
      return { inside, small, texts: ts.map(t => t.textContent), contourLabels: cl.length, clash }; });
    out.tableFits = await p.evaluate(() => [...document.querySelectorAll('#result .rtab')].slice(0, 1).every(t => t.scrollWidth <= t.parentElement.clientWidth + 1 && t.getBoundingClientRect().right <= (document.querySelector('#result .rfig') || { getBoundingClientRect: () => ({ left: 1e9 }) }).getBoundingClientRect().left + 1));
    await p.click('#result details.alld > summary'); out.details = await text(p);
    await shot(p, shotName + '-details');
    out.result = await p.evaluate(() => JSON.parse(JSON.stringify(TallyProjects.project().result)));
    await p.evaluate(() => TallyApp.show('report'));
    await p.waitForFunction(() => { const r = document.querySelector('#report'); return r && r.innerText.length > 200 && !/Working…/.test(r.innerText); }, null, { timeout: 30000 });
    out.report = flat(await p.evaluate(() => document.querySelector('#report').innerText)); await shot(p, shotName + '-report');
    await p.evaluate(() => [...document.querySelectorAll('#report button, #report [role=tab]')].find(x => x.textContent.trim() === 'Supplementary information')?.click());
    out.si = flat(await p.evaluate(() => document.querySelector('#report').innerText));
    await p.evaluate(() => [...document.querySelectorAll('#report button, #report [role=tab]')].find(x => x.textContent.trim() === 'Report')?.click());
    await p.locator('#report button', { hasText: 'Export' }).first().click();
    const [d] = await Promise.all([p.waitForEvent('download'), p.locator('#report button', { hasText: 'Word (.docx)' }).first().click()]);
    out.word = flat(fs.readFileSync(await d.path(), 'utf8').replace(/<[^>]+>/g, '').replace(/&apos;/g, "'").replace(/&amp;/g, '&').replace(/&quot;/g, '"'));
  } finally { await ctx.close(); }
  assert.deepEqual(errors, [], name + ': no page errors');
  /* no plan and no group column: the reason stays, the list is below it */
  assert.ok(out.noGroup.includes(NO_GROUP) && out.noGroup.includes('Tests that do not apply'), name + ': the list under the reason: ' + out.noGroup.slice(0, 400));
  assert.deepEqual([out.noGroupOrder.listFirst, out.noGroupOrder.secondary], [true, true], name + ': the list first, "Go to the datasheet" secondary under it');
  assert.ok(out.noGroupOrder.can.includes(name), name + ': with the tests that can run, as the next page asks for the columns: ' + out.noGroupOrder.can.join(' | '));
  for (const t of [out.after, out.report, out.si, out.word]) assert.doesNotMatch(t, /would have chosen|Tally's choice/, name + ': picked from the list, never set against Tally\'s choice');
  /* n is counted in runs, never in subjects */
  assert.match(out.details, /Units counted\n\d+ runs/, name); assert.match(out.details, /Unit\nRun/, name);
  for (const t of [out.after, out.details, out.report, out.si]) { assert.doesNotMatch(t, /\bsubjects?\b/, name + ': runs, not subjects'); assert.doesNotMatch(t, /[a-z]_[a-z]|undefined|NaN/, name + ': no code names'); }
  assert.equal(out.figure && out.figure.inside, true, name + ': no text past the figure edge');
  assert.deepEqual(out.figure.small, [], name + ': every label at least 11 px');
  return out;
}
/* every caution the Result page lists under Checks is in the Report too, word for word */
const cautions = (o, name) => { const m = /Checks\n([\s\S]*?)\n(?:Run again|Figure 1\.)/.exec(o.after); const lines = m ? m[1].split('\n').filter(Boolean) : [];
  for (const l of lines) assert.ok(o.report.includes(l) || o.si.includes(l), name + ': the Report holds "' + l + '"'); return lines; };

test('3.14 Scheffe quadratic mixture model on Cornell Table 2.3: coefficients as statsmodels, the simplex plot, n = 15 runs; a column of words marked beside its box', { skip: !chromium }, async () => {
  const b = await chromium.launch();
  try {
    const x = REF.cornell.quadratic, s = mixSheet();
    s.cols.splice(4, 0, { name: 'Operator', cells: s.cols[0].cells.map((_, i) => ['Ann', 'Bo', 'Cy'][i % 3]) }); s.roles.splice(4, 0, { role: 'none' });
    const o = await viaList(b, s, 'Mixture model', 'mixture_fit', COMPONENTS.map(n => ['designFactors', n]),
      { bad: { ticks: [['designFactors', COMPONENTS[0]], ['designFactors', 'Operator']], re: /Operator has proportions that are not numbers\./ }, more: [['designModel', 'quadratic']] });
    assert.equal(o.result.primary.test, 'mixture_fit'); assert.equal(o.result.handover.unit.n, 15);
    assert.ok(o.chose.includes('Components: Polyethylene, Polystyrene, Polypropylene'), o.chose);
    assert.match(o.after, /Term\tCoefficient \(mm\)\tSE \(mm\)\tt\tP\nPolyethylene\t/);
    assert.ok(o.after.includes(`Polyethylene × Polystyrene gave a higher elongation than the components alone predict (coefficient ${fsig(x.coef[3])} mm, P < 0.001).`), o.after);
    assert.ok(o.after.includes('(n = 15 runs).'), 'n in the legend');
    for (const n of COMPONENTS) assert.ok(o.figure.texts.includes(n), 'each corner named: ' + n);
    assert.ok(o.figure.contourLabels >= 2, 'contours labelled'); assert.equal(o.figure.clash, 0, 'no contour label over another label or the edge');
    assert.ok(o.after.includes('Contours of the fitted elongation (mm)'), 'the unit in the caption');
    assert.ok(o.report.includes('quadratic Scheffé canonical polynomial for mixtures') && o.report.includes('(Scheffé 1958; Cornell 2002)'), o.report);
    assert.ok(o.word.includes('Scheffé') && o.word.includes('gave a higher elongation'), 'the Word file has the Methods and Results sentences');
    const ck = cautions(o, 'mixture');
    assert.ok(ck.some(l => /not tested against zero/.test(l)), 'the note on the components alone, on the page and in the Report');
  } finally { await b.close(); }
});

test('3.14 robust parameter design, no measurement column: the ln variance model as statsmodels, the effects plot, n = 8 runs of 4 results', { skip: !chromium }, async () => {
  const b = await chromium.launch();
  try {
    const x = REF.robust, ticks = RPD_FACTORS.map(n => ['designFactors', n]).concat(RPD_RESULTS.map(n => ['designResponses', n]));
    const o = await viaList(b, robustSheet(), 'Robust parameter design', 'robust_parameter_design', ticks,
      { bad: { ticks: [['designFactors', RPD_FACTORS[0]], ['designResponses', RPD_RESULTS[0]], ['designResponses', RPD_FACTORS[0]]], re: /Temperature is chosen both as a factor and as a result\./, both: RPD_FACTORS[0] }, more: [['designSnr', 'nominal']] });
    assert.equal(o.result.primary.test, 'robust_parameter_design'); assert.equal(o.result.handover.unit.n, 8);
    assert.ok(o.after.includes('Speed significantly changed its spread'), o.after);
    assert.ok(o.after.includes(`Speed on log variance: ${fsig(x.lnVarCoef[3])} per unit`), o.after);
    assert.match(o.after, /Factor\tEffect on the mean per unit of the setting\tP, mean\tEffect on log variance per unit of the setting\tP, log variance\n/);
    assert.match(o.after, /Signal-to-noise ratio\nFactor\tEffect on S\/N per unit of the setting \(dB\)\tP, S\/N\n/, 'the S/N effects on Result');
    assert.match(o.details, /Signal-to-noise ratio\nFactor\tEffect on S\/N per unit of the setting \(dB\)\tP, S\/N\n/);
    for (const t of [o.after, o.details, o.report, o.si]) assert.doesNotMatch(t, /\bln\b/, 'log variance, never ln');
    assert.equal(o.tableFits, true, 'the effects table fits its column at 1366 wide');
    assert.ok(o.after.includes('(n = 8 runs, 4 results each)'), 'n in the legend');
    assert.ok(o.details.includes('Signal-to-noise ratio\nnominal is best'), o.details);
    assert.ok(o.report.includes("Taguchi's signal-to-noise ratio (nominal is best) (Montgomery 2017, chapter 12)"), o.report);
    assert.ok(o.word.includes('changed its spread'), 'the Word file has the Results');
    cautions(o, 'robust');
  } finally { await b.close(); }
});

test('3.21 D-optimal design, no measurement column: the exhaustive optimum, the design in the sheet\'s settings, D, G and A said; too few runs marked beside the field', { skip: !chromium }, async () => {
  const b = await chromium.launch();
  try {
    const s = optSheet(), o = await viaList(b, s, 'Optimal design', 'd_optimal_design', s.factors.map(n => ['designFactors', n]), { more: [['designRuns', '8']] });
    const pr = o.result.primary.result;
    assert.equal(o.result.primary.test, 'd_optimal_design'); assert.ok(Math.abs(pr.logDetXtX - REF.dopt.best) <= 1e-9 * Math.max(1, REF.dopt.best), 'log det at the exhaustive optimum');
    assert.ok(o.after.includes('8 runs were chosen from 9 candidate runs for a quadratic model in Temperature and Time.'), o.after);
    assert.ok(o.after.includes(`D-efficiency ${fsig(pr.dEfficiency)}%, G-efficiency ${fsig(pr.gEfficiency)}% (closer to 100% is better); average variance of the coefficients ${fsig(pr.aTrace)}, average prediction variance over the factors' ranges ${fsig(pr.iValue)} (lower is better)`), o.after);
    // fix round 1: what to do with the design, and its runs to copy
    assert.match(o.after, /\nRun the rows in random order, then enter the results in the datasheet\.\n+Copy runs\n/);
    assert.ok(o.details.includes('Settings read\n3 rows'), o.details);
    assert.ok(o.details.includes(`Efficiency (closer to 100% is better)\nD ${fsig(pr.dEfficiency)}%, G ${fsig(pr.gEfficiency)}%`), o.details);
    assert.ok(o.details.includes('Average variance of the coefficients (lower is better)\n' + fsig(pr.aTrace)), o.details);
    assert.doesNotMatch(o.report, /The design has 8 runs\.|random starts|seed 1/, 'the run count once; the search in the supplementary information');
    assert.match(o.si, /Search\s+10 random starts, seed 1/); assert.ok(o.si.includes('closer to 100% is better') && o.si.includes('lower is better'), 'plain meanings in the supplementary information');
    assert.match(o.after, /Run\tTemperature \(°C\)\tTime \(h\)\n1\t(20|30|40)\t(1|2|3)\n/);
    assert.ok(o.after.includes('(n = 8 runs in the design)'), 'n in the legend');
    assert.ok(o.report.includes('D-optimal design by the modified Fedorov exchange (Cook and Nachtsheim 1980; Atkinson, Donev and Tobias 2007)'), o.report);
    assert.ok(o.word.includes('D-efficiency'), 'the Word file has the design');
  } finally { await b.close(); }
});

test('3.21 optimal design form: a run count below the model\'s terms is marked beside the field with its reason, and Run test waits; the I criterion gives the I value', { skip: !chromium }, async () => {
  const b = await chromium.launch();
  try {
    const s = optSheet();
    const ctx = await b.newContext({ viewport: { width: 1366, height: 768 }, permissions: ['clipboard-read', 'clipboard-write'] }), p = await ctx.newPage(), errors = [];
    p.on('pageerror', e => errors.push(String(e))); p.on('dialog', d => d.accept());
    try {
      await p.addInitScript(() => { window.TALLY_GUIDE_DEFAULT = true; window.TALLY_FIELD_QUESTION = true; window.TALLY_LABELS_MORE = true; }); await (await dashFirst(p)).goto(PAGE);
      await p.setInputFiles('#fileIn', { name: 'data.csv', mimeType: 'text/csv', buffer: Buffer.from(csvOf(s)) });
      await p.waitForFunction(() => !document.getElementById('msg').hidden, null, { timeout: 20000 });
      await p.evaluate(() => document.querySelector('#rpanel [data-act="confirm"]')?.click());
      await p.evaluate(a => { const t = TallyApp.table(); t.meta.labels = { cols: a.roles, sheet: a.sheet }; TallyApp.changed(); const an = TallyProjects.project().plan.answers; an.measure = ''; delete an.flow; TallyProjects.save(); }, { roles: s.roles, sheet: s.sheet });
      await toList(p); await openNa(p);
      await p.locator('#result .trow', { hasText: 'Optimal design' }).first().click();
      for (const n of s.factors) await tick(p, 'designFactors', n);
      await pick(p, 'designRuns', '4');
      const f = await form(p);
      assert.deepEqual(f.invalid.map(q => [q[0], q[1]]), [['designRuns', 'bad']], 'only the runs field is marked, pointing to a crossed row');
      assert.match(flat(f.invalid[0][2]), /This model has 6 terms, so the design needs at least 6 runs\./);
      assert.ok(await p.isDisabled('#result .btn.primary'), 'no run with too few runs');
      await shot(p, 'd_optimal_design-runs-error');
      // fix round 1 (UI 2): one field per row, its label over it; boxes and the Runs box 24 px at least; a run count of 8.6 saved as 9
      const lay = await p.evaluate(() => ({ over: [...document.querySelectorAll('#result [data-design="optimal"] .doeo')].every(l => { const a = l.querySelector('span').getBoundingClientRect(), c = l.querySelector('select, input').getBoundingClientRect(); return c.top >= a.bottom - 0.5; }),
        rows: [...document.querySelectorAll('#result [data-design="optimal"] .doef, #result [data-design="optimal"] .doeo')].map(e => Math.round(e.getBoundingClientRect().top)),
        small: [...document.querySelectorAll('#result [data-design="optimal"] input')].map(e => e.getBoundingClientRect()).filter(r => r.width < 24 || r.height < 24).length }));
      assert.equal(lay.over, true, 'each label over its control'); assert.equal(lay.small, 0, 'boxes and the Runs box 24 px at least');
      assert.ok(lay.rows.every((y, i) => !i || y > lay.rows[i - 1]), 'one field per row: ' + lay.rows.join(','));
      await shot(p, 'd_optimal_design-form-layout');
      await pick(p, 'designRuns', '8.6');
      assert.equal(await p.evaluate(() => document.querySelector('#result [data-field="designRuns"]').value), '9', 'a run count that is not whole is rounded before it is kept');
      await pick(p, 'designRuns', '8'); await pick(p, 'designCriterion', 'I');
      await p.locator('#result .btn.primary').click();
      await p.waitForSelector('#result .rcols', { timeout: 60000 }); await hideMsg(p);
      const after = await text(p), pr = await p.evaluate(() => TallyProjects.project().result.primary.result);
      assert.equal(pr.analysis, 'optimal_design'); assert.ok(Math.abs(pr.iValue - REF.opt.I.I) <= 1e-9, 'I value as NumPy');
      assert.ok(after.includes(`average prediction variance over the factors' ranges ${fsig(REF.opt.I.I)}`), after);
      await shot(p, 'd_optimal_design-I');
      // Copy runs, reached by the keyboard: the table as tab-separated text, and said
      let on = false; for (let i = 0; i < 80 && !on; i++) { await p.keyboard.press('Tab'); on = await p.evaluate(() => !!(document.activeElement && document.activeElement.hasAttribute('data-copy-runs'))); }
      assert.ok(on, 'Copy runs is reached with Tab'); await p.keyboard.press('Enter');
      await p.waitForFunction(() => /Copied/.test(document.querySelector('#result .copied').textContent), null, { timeout: 5000 });
      const clip = await p.evaluate(() => navigator.clipboard.readText());
      assert.match(clip, /^Run\tTemperature \(°C\)\tTime \(h\)\n1\t(20|30|40)\t(1|2|3)\n/); assert.equal(clip.split('\n').length, 9, 'the header and 8 runs');
      assert.deepEqual(errors, []);
    } finally { await ctx.close(); }
  } finally { await b.close(); }
});

test('the page with no measurement column: the same reason and order as the page with no group column, the design tests first, and each test listed there reaches its form', { skip: !chromium }, async () => {
  const b = await chromium.launch(), ctx = await b.newContext({ viewport: { width: 1366, height: 768 } }), p = await ctx.newPage(), errors = [];
  p.on('pageerror', e => errors.push(String(e))); p.on('dialog', d => d.accept());
  try {
    const s = robustSheet();
    await p.addInitScript(() => { window.TALLY_GUIDE_DEFAULT = true; window.TALLY_FIELD_QUESTION = true; window.TALLY_LABELS_MORE = true; }); await (await dashFirst(p)).goto(PAGE);
    await p.setInputFiles('#fileIn', { name: 'data.csv', mimeType: 'text/csv', buffer: Buffer.from(csvOf(s)) });
    await p.waitForFunction(() => !document.getElementById('msg').hidden, null, { timeout: 20000 });
    await p.evaluate(() => document.querySelector('#rpanel [data-act="confirm"]')?.click());
    await p.evaluate(a => { const t = TallyApp.table(); t.meta.labels = { cols: a.roles, sheet: a.sheet }; TallyApp.changed(); const an = TallyProjects.project().plan.answers; an.measure = ''; delete an.flow; TallyProjects.save(); }, { roles: s.roles, sheet: s.sheet });
    await toList(p);
    const page = await text(p), o = await canRun(p);
    await shot(p, 'no-measurement-column');
    assert.ok(page.includes(NO_GROUP) && page.includes('Tests that do not apply'), page.slice(0, 400));
    assert.deepEqual([o.listFirst, o.secondary], [true, true], 'the list first, "Go to the datasheet" secondary under it');
    assert.deepEqual(o.can.slice(0, 2), ['Robust parameter design', 'Optimal design'], 'the design tests that need no measurement first: ' + o.can.join(' | '));
    for (const name of o.can.filter(Boolean)) {
      await toList(p);
      await p.locator('#result .trow', { hasText: name }).first().click();
      await p.waitForSelector('#result .btn.primary');
      const f = await p.evaluate(() => ({ title: document.querySelector('#result').innerText.slice(0, 300), form: !!document.querySelector('#result fieldset, #result [data-field]'), run: !!document.querySelector('#result .btn.primary') }));
      assert.ok(f.run && f.form, name + ': reaches its "You chose" page with its form: ' + f.title);
    }
    assert.deepEqual(errors, []);
  } finally { await ctx.close(); await b.close(); }
});
