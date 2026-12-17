// Job stats-g3-s2 (10 Dec 2026): the screens of rows 3.11 (2^k effects, half-normal plot), 3.12 (fractional factorial, Plackett-Burman), 3.13
// (response surface) and 3.23 (Lenth's pseudo standard error) on the real page, each from the dashboard (start-dashboard.mjs dashFirst): the sheet as a
// designed experiment is entered (a run code, factor columns with no label, the measurement) and no plan from the questions, so the list is reached
// with no group column; the design picked from the list, its factors ticked on the "You chose" page (errors as check rows tied to their boxes, nothing
// crossed before anything is picked) and kept on the project; Run test, the Result page, All the details, the Report and the Word file. One case also
// has a plan (Welch's t-test on a factor labelled as given), which stays Tally's choice with no "would have chosen"; and the block designs of job
// stats-g3-s1 keep their picked parts with no plan. Every number is the referenced one (tests/stats-g3s2-data.mjs), as the page rounds it. Pictures at 1366 x 768 when STATS_G3S2_SHOTS
// names a folder. Run from tally/: node build.mjs && node --test tests/stats-g3s2-page.test.mjs. MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import fs from 'node:fs';
import { chromium, PAGE } from './wire-three-page.mjs';
import { dashFirst } from './start-dashboard.mjs';
import { REF, NAMES, sig, rep23Sheet, effects4Sheet, frac26Sheet, pbSheet, ccdSheet, saddleSheet } from './stats-g3s2-data.mjs';
import { rcbdSheet } from './stats-g3s1-data.mjs';
const SHOTS = process.env.STATS_G3S2_SHOTS || '';
const shot = async (p, n) => { if (SHOTS) await p.screenshot({ path: path.join(SHOTS, n + '.png') }); };
const flat = s => s.replace(/[  ]/g, ' ').replace(/−/g, '-');
const fsig = (v, k) => flat(sig(v, k));
const pTwo = p => (p < 0.001 ? 'P < 0.001' : 'P = ' + p.toPrecision(2));
const csvOf = c => [c.cols.map(x => x.name).join(',')].concat(c.cols[0].cells.map((_, r) => c.cols.map(x => x.cells[r]).join(','))).join('\n') + '\n';
const text = p => p.evaluate(() => document.querySelector('#result').innerText).then(flat);
const hideMsg = p => p.evaluate(() => { const m = document.getElementById('msg'); if (m) m.hidden = true; });
const toList = async p => { await p.evaluate(() => { TallyResult.openList(); TallyApp.show('result'); }); await p.waitForSelector('#result .trow'); await hideMsg(p); };
const openNa = p => p.evaluate(() => { const t = document.querySelector('#result .tier.tgl'); if (t && t.getAttribute('aria-expanded') !== 'true') t.click(); });
/* a factor ticked or unticked on the "You chose" page: the box's change, as the user's; the page is drawn again after each */
const tick = (p, name, on = true) => p.evaluate(([n, on]) => { const e = [...document.querySelectorAll('#result input[data-field="designFactors"]')].find(x => x.getAttribute('data-col') === n); if (!e) throw new Error('no box ' + n); e.checked = on; e.dispatchEvent(new Event('change', { bubbles: true })); }, [name, on]);
const pick = (p, field, v) => p.evaluate(([f, v]) => { const e = document.querySelector('#result [data-field="' + f + '"]'); if (!e) throw new Error('no box ' + f); e.value = v; e.dispatchEvent(new Event('change', { bubbles: true })); }, [field, v]);
/* the form's state: the crossed check rows, and each box marked invalid with the check row it points to (that row's class and words) */
const form = p => p.evaluate(() => ({ crossed: document.querySelectorAll('#result .conds li.bad').length,
  invalid: [...document.querySelectorAll('#result input[aria-invalid="true"]')].map(e => { const r = document.getElementById(e.getAttribute('aria-describedby') || ''); return [e.getAttribute('data-col'), r ? r.className : null, r ? r.textContent : null]; }) }));
const picksOf = p => p.evaluate(() => ({ picks: TallyProjects.project().picks || null, stored: Object.keys(localStorage).some(k => { const v = localStorage.getItem(k) || ''; return v.includes('"picks"') && v.includes('designFactors'); }) }));

/* the sheet, labelled as the right panel would, with no plan (or, plan: a plan whose test is Welch's t-test); then the list, the pick, the factors,
   Run test and every page after it */
async function viaList(b, c, name, shotName, factors, { bad = null, more = [], plan = false } = {}) {
  /* STATS_G3S2_VIEW, such as 1280x641, takes the pictures at another window size */
  const [vw, vh] = (process.env.STATS_G3S2_VIEW || '1366x768').split('x').map(Number);
  const ctx = await b.newContext({ viewport: { width: vw, height: vh }, acceptDownloads: true }), p = await ctx.newPage(), errors = [], out = {};
  p.on('pageerror', e => errors.push(String(e))); p.on('dialog', d => d.accept());
  try {
    await p.addInitScript(() => { window.TALLY_GUIDE_DEFAULT = true; window.TALLY_FIELD_QUESTION = true; window.TALLY_LABELS_MORE = true; }); await (await dashFirst(p)).goto(PAGE);
    await p.setInputFiles('#fileIn', { name: 'data.csv', mimeType: 'text/csv', buffer: Buffer.from(csvOf(c)) });
    await p.waitForFunction(() => !document.getElementById('msg').hidden, null, { timeout: 20000 });
    await p.evaluate(() => document.querySelector('#rpanel [data-act="confirm"]')?.click());
    await p.evaluate(a => { const t = TallyApp.table(); t.meta.labels = { cols: a.roles, sheet: a.sheet }; const j = a.roles.findIndex(r => r.role === 'measure'); t.meta.cols[j].unit = a.roles[j].unit; TallyApp.changed();
      const an = TallyProjects.project().plan.answers; an.measure = '';
      if (a.plan) { an.groups = a.order; an.flow = { rows: [['Test', 'welch']], choice: { id: 'welch', name: TrialChoice.TEST_NAMES.welch, factors: 'one', k: 2 } }; } else delete an.flow;
      TallyProjects.save(); },
    { roles: c.roles, sheet: c.sheet, order: c.order, plan });
    await toList(p);
    if (!plan) { out.noGroup = await text(p); out.noGroupOrder = await p.evaluate(() => { const r = document.querySelector('#result .pg'), t = r.querySelector('.tests'), b = [...r.querySelectorAll('button')].find(x => x.textContent === 'Go to the datasheet');
      const can = []; for (const e of t.querySelectorAll('.trow, .tier.tgl')) { if (e.classList.contains('tgl')) break; can.push(e.querySelector('.tn') ? e.querySelector('.tn').textContent : ''); }
      return { listFirst: !!(t && b && (t.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING)), secondary: !!b && !b.classList.contains('primary'), can }; }); await shot(p, 'no-group-column'); }
    await openNa(p);
    await p.locator('#result .trow', { hasText: name }).first().click();
    out.list = await text(p);
    assert.ok(await p.isDisabled('#result .btn.primary'), name + ': no run before the factors are picked');
    const empty = await form(p);
    assert.deepEqual([empty.crossed, empty.invalid], [0, []], name + ': nothing crossed or marked before anything is picked');
    await shot(p, shotName + '-form-empty');
    /* fix round 1, item 8: until two factors are ticked the legend asks for them, with no cross; each box and the Model select a 24 px target */
    const legend = () => p.evaluate(() => document.querySelector('#result [data-design="doe"] legend').textContent);
    assert.equal(await legend(), 'Choose at least 2 factors', name);
    assert.ok(await p.evaluate(() => [...document.querySelectorAll('#result [data-design="doe"] label, #result [data-design="doe"] select')].every(e => e.getBoundingClientRect().height >= 24)), name + ': 24 px targets');
    if (bad) {   /* a column that does not fit: the error beside its box, the box marked and pointing to it */
      await tick(p, bad.col); const f = await form(p);
      assert.equal(f.invalid.length, 1, name + ': only the wrong box is marked'); assert.equal(f.invalid[0][0], bad.col); assert.equal(f.invalid[0][1], 'bad', name + ': it points to a crossed check row');
      assert.match(flat(f.invalid[0][2]), bad.re);
      assert.equal(await p.evaluate(() => [...document.querySelectorAll('#result .conds li.bad[role=alert]')].length >= 1), true, name + ': the row that turned bad is an alert');
      assert.ok(await p.isDisabled('#result .btn.primary'), name + ': no run while a factor does not fit');
      await shot(p, shotName + '-form-error');
      await tick(p, bad.col, false);
    }
    await tick(p, factors[0]);
    assert.equal(await legend(), 'Choose at least 2 factors', name + ': one factor ticked');
    assert.equal((await form(p)).crossed, 0, name + ': no cross with one factor ticked');
    for (const n of factors.slice(1)) await tick(p, n);
    assert.equal(await legend(), 'Factors', name);
    for (const [field, v] of more) await pick(p, field, v);
    out.chose = await text(p); await shot(p, shotName + '-form');
    assert.deepEqual((await form(p)).invalid, [], name + ': nothing marked once the factors fit');
    assert.ok(!(await p.isDisabled('#result .btn.primary')), name + ': Run test once the factors are picked');
    await p.locator('#result .btn.primary').click();
    await p.waitForSelector('#result .rcols', { timeout: 60000 }); await hideMsg(p);
    out.after = await text(p); await shot(p, shotName);
    out.figure = await p.evaluate(() => { const s = document.querySelector('#result .rfig svg'); if (!s) return null; const v = s.getBoundingClientRect(), inside = [...s.querySelectorAll('text')].every(t => { const b = t.getBoundingClientRect(); return b.left >= v.left - 1 && b.top >= v.top - 1 && b.right <= v.right + 1 && b.bottom <= v.bottom + 1; });
      /* the contour labels (fix round 1, item 11): none overlaps another, a dot or the axis (the dots span the plot area) */
      const lab = [...s.querySelectorAll('text[font-size="10.5"]')].map(t => t.getBBox()), dots = [...s.querySelectorAll('circle')].map(c => [+c.getAttribute('cx'), +c.getAttribute('cy'), +c.getAttribute('r') + 1]);
      const hit = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
      const hitDot = (a, [cx, cy, r]) => cx + r > a.x && cx - r < a.x + a.width && cy + r > a.y && cy - r < a.y + a.height;
      const xs = dots.map(d => d[0]), ys = dots.map(d => d[1]), area = dots.length ? { x: Math.min(...xs), y: Math.min(...ys), r: Math.max(...xs), b: Math.max(...ys) } : null;
      const clash = lab.some((a, i) => lab.some((b, j) => j > i && hit(a, b)) || dots.some(d => hitDot(a, d)) || (area && (a.x < area.x || a.x + a.width > area.r || a.y < area.y || a.y + a.height > area.b)));
      return { inside, clash, labels: lab.length, texts: [...s.querySelectorAll('text')].map(t => t.textContent) }; });
    await p.click('#result details.alld > summary'); out.details = await text(p);
    await p.evaluate(() => { const h = [...document.querySelectorAll('#result details.alld h3')].find(x => x.textContent === 'Test'); if (h) h.scrollIntoView(); }); await shot(p, shotName + '-details');
    out.result = await p.evaluate(() => JSON.parse(JSON.stringify(TallyProjects.project().result)));
    out.picks = await picksOf(p);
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
  /* picked from the list: the plan's test stays Tally's choice, and no "would have chosen" is shown for a test whose runs it does not fit */
  if (plan) assert.equal(out.result.tallysChoice && out.result.tallysChoice.id, 'welch', name + ': Tally\'s choice is kept, never the test picked');
  else {   /* no plan and no group column: the reason stays, the list is below it; the factors ticked are kept on the project, and stored */
    assert.ok(out.noGroup.includes('A designed experiment needs no group column: pick one of these tests. To compare groups, mark a group column in the datasheet.') && out.noGroup.includes('Tests that do not apply'), name + ': the list under the reason: ' + out.noGroup.slice(0, 400));
    assert.deepEqual([out.noGroupOrder.listFirst, out.noGroupOrder.secondary], [true, true], name + ': the list first, "Go to the datasheet" secondary under it');
    assert.ok(out.noGroupOrder.can.includes(name), name + ': with the tests that can run, as the next page asks for the factors: ' + out.noGroupOrder.can.join(' | '));
    assert.deepEqual(out.picks.picks && Object.values(out.picks.picks).map(q => q.designFactors).filter(Boolean)[0], factors, name + ': the factors kept on the project');
    assert.equal(out.picks.stored, true, name + ': and stored');
  }
  for (const t of [out.after, out.report, out.si, out.word]) assert.doesNotMatch(t, /would have chosen/, name + ': no "Tally would have chosen" for a designed experiment');
  /* n is counted in runs, never in subjects */
  assert.match(out.details, /Units counted\n\d+ runs/, name); assert.match(out.details, /Unit\nRun/, name);
  for (const t of [out.after, out.details, out.report, out.si]) assert.doesNotMatch(t, /\bsubjects?\b/, name + ': runs, not subjects');
  assert.equal(out.figure && out.figure.inside, true, name + ': no text past the figure edge');
  return out;
}
/* every caution the Result page lists under Checks is in the Report too, word for word */
const cautions = (o, name) => { const m = /Checks\n([\s\S]*?)\n(?:Run again|Figure 1\.)/.exec(o.after); const lines = m ? m[1].split('\n').filter(Boolean) : [];
  for (const l of lines) assert.ok(o.report.includes(l) || o.si.includes(l), name + ': the Report holds "' + l + '"'); return lines; };

test('3.11 replicated 2^3: effects with t tests on 8 df as R lm, the half-normal plot, n = 16 runs; a factor with 3 settings marked beside its box', { skip: !chromium }, async () => {
  const b = await chromium.launch();
  try {
    const x = REF.rep23, s = rep23Sheet({ given: true });
    s.cols.splice(4, 0, { name: 'Operator', cells: s.cols[0].cells.map((_, i) => ['Ann', 'Bo', 'Cy'][i % 3]) }); s.roles.splice(4, 0, { role: 'none' });
    const o = await viaList(b, s, 'Two-level factorial effects', 'factorial_effects', NAMES.slice(0, 3), { bad: { col: 'Operator', re: /Operator has 3 settings; each factor of a two-level design needs exactly 2\./ }, plan: true });
    assert.equal(o.result.primary.test, 'factorial_effects'); assert.equal(o.result.handover.unit.n, 16);
    assert.ok(o.chose.includes('Factors: Temperature, Time, Pressure'), o.chose);
    assert.ok(o.after.includes(`Temperature: effect ${fsig(x.effect.A)} g, t(8) = ${fsig(x.t.A, 3)}, P < 0.001`), o.after);
    assert.match(o.after, /Effect\tEstimate \(g\)\tSE \(g\)\tt\tP\nTemperature\t/);
    assert.ok(o.after.includes('Half-normal plot of the 7 effects on yield (n = 16 runs).'), 'n in the legend');
    assert.ok(!o.after.includes('Dashed lines'), 'no Lenth margins where the replicates give the test');
    assert.ok(o.report.includes('analysed with a two-level factorial model of every effect and interaction, tested on the error of the replicate runs (Montgomery 2017) in Tally'), o.report);
    assert.ok(o.word.includes('two-level factorial model') && o.word.includes('changed the mean of yield'), 'the Word file has the Methods and Results sentences');
    cautions(o, 'factorial');
  } finally { await b.close(); }
});

test('3.23 Lenth on an unreplicated 2^4: PSE, ME and SME as R, the four effects beyond the SME named, the margins drawn and labelled once', { skip: !chromium }, async () => {
  const b = await chromium.launch();
  try {
    const x = REF.effects4.expect, o = await viaList(b, effects4Sheet(), "Lenth's test of effects", 'lenth', NAMES.slice(0, 4));
    assert.equal(o.result.primary.test, 'lenth'); assert.equal(o.result.handover.unit.n, 16);
    assert.ok(o.after.includes('Temperature, Time, Pressure and Temperature × Time stood out from the other effects on yield ('), o.after);
    assert.ok(o.after.includes(`Lenth's pseudo standard error ${fsig(x['lenth.pse'])} g; margin of error ${fsig(x['lenth.me'])} g, simultaneous margin of error ${fsig(x['lenth.sme'])} g, 95%)`), o.after);
    assert.deepEqual(o.figure.texts.filter(t => t === 'ME' || t === 'SME'), ['ME', 'SME'], 'each margin named once');
    assert.ok(o.after.includes("Dashed lines: Lenth's margin of error (ME) and simultaneous margin of error (SME), 95%."), 'the margins in the legend');
    assert.ok(o.details.includes('Pseudo standard error (PSE)\n' + fsig(x['lenth.pse']) + ' g'), o.details);
    /* fix round 1, item 9: no coding row for settings already -1 and +1; one line saying what an effect is; "Stands out", never an empty cell */
    assert.doesNotMatch(o.details, /A, Temperature\n/, 'no coding row for -1 and +1');
    assert.ok(o.details.includes('Effect\nMean at +1 minus mean at -1 (twice the regression coefficient)'), o.details);
    assert.match(o.after, /Effect\tEstimate \(g\)\tStands out\n/);
    assert.ok(o.report.includes("analysed with Lenth's method for two-level designs with no repeated runs (Lenth 1989)"), o.report);
    assert.ok(o.word.includes("Lenth's method"), 'the Word file names the method');
  } finally { await b.close(); }
});

test('3.12 fractional factorial 2^(6-2): main effects and P as R, resolution IV said on the page and in the Report', { skip: !chromium }, async () => {
  const b = await chromium.launch();
  try {
    const x = REF.frac26, o = await viaList(b, frac26Sheet(), 'Fractional factorial effects', 'fractional_factorial', NAMES);
    assert.equal(o.result.primary.result.resolution, 4);
    assert.ok(o.after.includes(`Temperature: effect ${fsig(x.effect.A)} g, t(9) = `) && o.after.includes(pTwo(x.p.A)), o.after);
    const res = 'The design is of resolution IV: the main effects are not mixed with two-factor interactions, which are mixed with each other.';
    assert.ok(o.after.includes(res) && o.report.includes(res), 'resolution on the page and in the Report');
    assert.ok(o.details.includes('Resolution\nIV'), o.details);
    assert.doesNotMatch(o.details, /Defining words/, 'no unexplained defining words row');
    assert.ok(cautions(o, 'fractional').includes(res));
  } finally { await b.close(); }
});

test('3.12 Plackett-Burman: main effects and P as R on 5 df; the partial aliasing on the page and in the Report', { skip: !chromium }, async () => {
  const b = await chromium.launch();
  try {
    const x = REF.pb.expect, o = await viaList(b, pbSheet(), 'Plackett-Burman screening', 'plackett_burman', NAMES);
    assert.equal(o.result.handover.unit.n, 12);
    assert.ok(o.after.includes(`Temperature: effect ${fsig(x['effect.A'])} g, t(5) = `) || /could be shown/.test(o.after), o.after);
    const part = 'Some main effects are partly mixed with two-factor interactions, so a large interaction can shift them.';
    assert.ok(o.after.includes(part) && o.report.includes(part), 'partial aliasing said on the page and in the Report');
    cautions(o, 'Plackett-Burman');
    assert.ok(o.report.includes('(Plackett and Burman 1946)'), o.report);
  } finally { await b.close(); }
});

test('3.13 response surface, rotatable CCD in 3 factors: a maximum at the stationary point as R, the contour plot, the model chosen on the form', { skip: !chromium }, async () => {
  const b = await chromium.launch();
  try {
    const x = REF.ccd.expect, o = await viaList(b, ccdSheet(), 'Response surface', 'response_surface', NAMES.slice(0, 3), { more: [['designOrder', '2']] });
    assert.equal(o.result.primary.result.canonical.nature, 'maximum');
    const at = ['x1', 'x2', 'x3'].map((k, i) => NAMES[i] + ' ' + fsig(x['stationary.' + k])).join(', ');
    assert.ok(o.after.includes(`The fitted surface of yield has a maximum at ${at}, where yield is predicted to be ${fsig(x['stationary.yhat'])} g (`), o.after);
    assert.ok(o.after.includes('Each dot is one run (n = 18 runs). The cross marks the stationary point.'), 'n in the legend');
    assert.equal(o.figure.clash, false, 'no contour label over another, a dot or the axis'); assert.ok(o.figure.labels >= 2, 'some contours still labelled');
    assert.match(o.after, /Term\tCoefficient\tSE\tt\tP\nIntercept\t/);
    assert.ok(o.details.includes('Stationary point\n' + at), o.details);
    assert.ok(o.report.includes('analysed with a second-order response surface model by least squares, with its canonical analysis (Box and Wilson 1951; Box and Draper 2007) in Tally'), o.report);
    cautions(o, 'surface');
  } finally { await b.close(); }
});

test('3.13 response surface: a factor of words is marked beside its box, with the reason, and Run test waits', { skip: !chromium }, async () => {
  const b = await chromium.launch();
  try {
    const s = ccdSheet(); s.cols.splice(4, 0, { name: 'Supplier', cells: s.cols[0].cells.map((_, i) => (i % 2 ? 'North' : 'South')) }); s.roles.splice(4, 0, { role: 'none' });
    await viaList(b, s, 'Response surface', 'response_surface-error', NAMES.slice(0, 2), { bad: { col: 'Supplier', re: /Supplier has settings that are not numbers\./ } });
  } finally { await b.close(); }
});

test('the block designs of job stats-g3-s1 with no plan from the questions: the block picked on the "You chose" page is kept, and the test runs', { skip: !chromium }, async () => {
  const b = await chromium.launch(), ctx = await b.newContext({ viewport: { width: 1366, height: 768 } }), p = await ctx.newPage(), errors = [];
  p.on('pageerror', e => errors.push(String(e))); p.on('dialog', d => d.accept());
  try {
    const c = rcbdSheet();
    await p.addInitScript(() => { window.TALLY_GUIDE_DEFAULT = true; window.TALLY_FIELD_QUESTION = true; window.TALLY_LABELS_MORE = true; }); await (await dashFirst(p)).goto(PAGE);
    await p.setInputFiles('#fileIn', { name: 'data.csv', mimeType: 'text/csv', buffer: Buffer.from(csvOf(c)) });
    await p.waitForFunction(() => !document.getElementById('msg').hidden, null, { timeout: 20000 });
    await p.evaluate(() => document.querySelector('#rpanel [data-act="confirm"]')?.click());
    await p.evaluate(a => { const t = TallyApp.table(); t.meta.labels = { cols: a.roles, sheet: a.sheet }; const j = a.roles.findIndex(r => r.role === 'measure'); t.meta.cols[j].unit = a.roles[j].unit; TallyApp.changed();
      const an = TallyProjects.project().plan.answers; an.measure = ''; delete an.flow; TallyProjects.save(); }, { roles: c.roles, sheet: c.sheet });
    await toList(p); await openNa(p);
    await p.locator('#result .trow', { hasText: 'Randomised block ANOVA' }).first().click();
    assert.ok(await p.isDisabled('#result .btn.primary'), 'no run before the block is picked');
    await pick(p, 'designBlock', 'Block');
    assert.equal(await p.evaluate(() => document.querySelector('#result [data-field="designBlock"]').value), 'Block', 'the pick is shown after the page is drawn again');
    assert.deepEqual((await picksOf(p)).picks, { rcbd: { designBlock: 'Block' } }, 'kept on the project, with no plan');
    assert.ok(!(await p.isDisabled('#result .btn.primary')), 'Run test once the block is picked');
    await p.locator('#result .btn.primary').click();
    await p.waitForSelector('#result .rcols', { timeout: 60000 });
    assert.equal(await p.evaluate(() => TallyProjects.project().result.primary.test), 'rcbd');
    assert.ok(await p.evaluate(() => Object.keys(localStorage).some(k => (localStorage.getItem(k) || '').includes('"designBlock":"Block"'))), 'the block pick is stored');
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

/* fix round 1, item 1 (10 Dec 2026): parts picked with no plan are only a starting point; once a plan exists its choice wins, and the first change
   moves them onto it, so a stale pick never overrides the plan (doe and the block designs) */
async function pickThenPlan(b, c, row, before, change, read) {
  const ctx = await b.newContext({ viewport: { width: 1366, height: 768 } }), p = await ctx.newPage(), errors = [];
  p.on('pageerror', e => errors.push(String(e))); p.on('dialog', d => d.accept());
  try {
    await p.addInitScript(() => { window.TALLY_GUIDE_DEFAULT = true; window.TALLY_FIELD_QUESTION = true; window.TALLY_LABELS_MORE = true; }); await (await dashFirst(p)).goto(PAGE);
    await p.setInputFiles('#fileIn', { name: 'data.csv', mimeType: 'text/csv', buffer: Buffer.from(csvOf(c)) });
    await p.waitForFunction(() => !document.getElementById('msg').hidden, null, { timeout: 20000 });
    await p.evaluate(() => document.querySelector('#rpanel [data-act="confirm"]')?.click());
    await p.evaluate(a => { const t = TallyApp.table(); t.meta.labels = { cols: a.roles, sheet: a.sheet }; const j = a.roles.findIndex(r => r.role === 'measure'); t.meta.cols[j].unit = a.roles[j].unit; TallyApp.changed();
      const an = TallyProjects.project().plan.answers; an.measure = ''; delete an.flow; TallyProjects.save(); }, { roles: c.roles, sheet: c.sheet });
    await toList(p); await openNa(p);
    await p.locator('#result .trow', { hasText: row }).first().click();
    await before(p);
    assert.ok(await p.evaluate(id => !!(TallyProjects.project().picks || {})[id], c.id), 'kept on the project with no plan');
    await p.evaluate(o => { const an = TallyProjects.project().plan.answers; an.groups = o; an.flow = { rows: [['Test', 'welch']], choice: { id: 'welch', name: TrialChoice.TEST_NAMES.welch, factors: 'one', k: 2 } }; TallyProjects.save(); }, c.order);
    await toList(p); await openNa(p);
    await p.locator('#result .trow', { hasText: row }).first().click();
    await change(p);
    const st = await p.evaluate(id => ({ picks: (TallyProjects.project().picks || {})[id] || null, choice: TallyProjects.project().plan.answers.flow.choice }), c.id);
    assert.equal(st.picks, null, 'the stale pick is gone once the plan holds the parts');
    await read(p, st.choice);
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
}

test('fix 1: a pick with no plan, then a plan, then a change of factors: the new factors win (doe)', { skip: !chromium }, async () => {
  const s = rep23Sheet({ given: true }); s.order = ['-1', '1'];
  await pickThenPlan(await chromium.launch(), s, 'Two-level factorial effects',
    async p => { await tick(p, 'Temperature'); await tick(p, 'Time'); },
    async p => { assert.ok((await text(p)).includes('Factors: Temperature, Time'), 'the earlier pick is the starting point'); await tick(p, 'Time', false); await tick(p, 'Pressure'); },
    async (p, ch) => { assert.deepEqual(ch.designFactors, ['Temperature', 'Pressure']); const t = await text(p); assert.ok(t.includes('Factors: Temperature, Pressure'), t); });
});

test('fix 1: a pick with no plan, then a plan, then a change of block: the new block wins (blocks)', { skip: !chromium }, async () => {
  const s = rcbdSheet(); s.cols.splice(3, 0, { name: 'Bench', cells: s.cols[2].cells.slice() }); s.roles.splice(3, 0, { role: 'none' });
  await pickThenPlan(await chromium.launch(), s, 'Randomised block ANOVA',
    async p => { await pick(p, 'designBlock', 'Block'); },
    async p => { assert.equal(await p.evaluate(() => document.querySelector('#result [data-field="designBlock"]').value), 'Block'); await pick(p, 'designBlock', 'Bench'); },
    async (p, ch) => { assert.equal(ch.designBlock, 'Bench'); assert.equal(await p.evaluate(() => document.querySelector('#result [data-field="designBlock"]').value), 'Bench'); });
});

test('fix 11: the contour labels of a saddle surface skip places where they would cover each other, a dot or the axis', { skip: !chromium }, async () => {
  const b = await chromium.launch();
  try {
    const o = await viaList(b, saddleSheet(), 'Response surface', 'response_surface-saddle', NAMES.slice(0, 2), { more: [['designOrder', '2']] });
    assert.equal(o.figure.clash, false, 'no clash'); assert.ok(o.figure.labels >= 2, 'some contours still labelled: ' + o.figure.labels);
  } finally { await b.close(); }
});

test('polish: the page with no group column lists the designed experiments first; the tests that ask for typing are under their own heading and each reaches its form', { skip: !chromium }, async () => {
  const b = await chromium.launch();
  try {
    const c = rep23Sheet();
    for (const [row, sel] of [['One-sample z-test with a known SD', '[data-zknown]'], ['Tests from summary statistics', 'input[data-field]']]) {
      const ctx = await b.newContext({ viewport: { width: 1366, height: 768 } }), p = await ctx.newPage(), errors = [];
      p.on('pageerror', e => errors.push(String(e))); p.on('dialog', d => d.accept());
      await p.addInitScript(() => { window.TALLY_GUIDE_DEFAULT = true; window.TALLY_FIELD_QUESTION = true; window.TALLY_LABELS_MORE = true; }); await (await dashFirst(p)).goto(PAGE);
      await p.setInputFiles('#fileIn', { name: 'data.csv', mimeType: 'text/csv', buffer: Buffer.from(csvOf(c)) });
      await p.waitForFunction(() => !document.getElementById('msg').hidden, null, { timeout: 20000 });
      await p.evaluate(() => document.querySelector('#rpanel [data-act="confirm"]')?.click());
      await p.evaluate(a => { const t = TallyApp.table(); t.meta.labels = { cols: a.roles, sheet: a.sheet }; const j = a.roles.findIndex(r => r.role === 'measure'); t.meta.cols[j].unit = a.roles[j].unit; TallyApp.changed();
        const an = TallyProjects.project().plan.answers; an.measure = ''; delete an.flow; TallyProjects.save(); }, { roles: c.roles, sheet: c.sheet });
      await toList(p);
      const order = await p.evaluate(() => [...document.querySelectorAll('#result .tests .trow .tn, #result .tests h3.tier, #result .tests .tier.tgl')].map(e => e.textContent));
      const i = n => order.findIndex(o => o === n || (n === 'Tests that do not apply' && o.startsWith(n))), later = 'Tests that ask for more on the next page';
      assert.equal(i('Two-level factorial effects'), 1, order.join(' | '));
      assert.ok(i('Response surface') < i('Distribution fit') && i('Distribution fit') < i(later) && i(later) < i(row) && i(row) < i('Tests that do not apply'), order.join(' | '));
      await p.locator('#result .trow', { hasText: row }).first().click();
      await p.waitForSelector('#result .chosen ' + sel, { timeout: 10000 });
      assert.match(await text(p), new RegExp('You chose: ' + row.replace(/[()]/g, '.')), row + ': its form, no dead end');
      assert.deepEqual(errors, []);
      await ctx.close();
    }
  } finally { await b.close(); }
});
