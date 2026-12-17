// Playwright walk for the fixes to the Tally app audit of 12 November 2026 (C1, C2, H1 to H6).
// Build first (node build.mjs), then from tally/:  node tests/walks/audit-fixes.mjs
// Exits non-zero on any failure. MIT License, Copyright (c) 2026 Daniel Brady.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');   /* installed globally in cloud sessions */
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const url = pathToFileURL(path.resolve('Tally.html')).href;
const browser = await chromium.launch();
const fails = [], errors = [];
const check = (ok, what) => { console.log((ok ? 'PASS ' : 'FAIL ') + what); if (!ok) fails.push(what); };
async function open(w = 1366, h = 689, scheme = 'light') {
  const page = await browser.newPage({ viewport: { width: w, height: h }, colorScheme: scheme });
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(url); await page.waitForFunction(() => !!window.TallyApp);
  return page;
}
const example = async page => { await page.evaluate(() => TallyApp.loadExample()); await page.waitForFunction(() => TallyApp.table() && TallyApp.table().rows === 96 && Wizard.state.question === 'compare'); };
const text = page => page.evaluate(() => document.querySelector('#analyse').innerText);
/* set the wizard state with column names, so the walk does not depend on positions */
const preset = (page, s) => page.evaluate(s => {
  const t = TallyApp.table(), c = n => t.cols.findIndex(x => x.name === n), st = Wizard.state;
  for (const k of ['value', 'group', 'subject', 'x', 'y', 'factorB']) if (k in s) s[k] = s[k] == null ? null : c(s[k]);
  if (s.filters) s.filters = s.filters.map(([n, v]) => ({ col: c(n), value: v }));
  Object.assign(st, { question: null, design: null, layout: null, value: null, group: null, subject: null, filters: [], levels: null, wide: [], x: null, y: null, average: true, kind: null, growth: null, focus: null, chosen: null, factorB: null, ownRows: null, repeats: null }, s);
  Wizard.render();
}, s);

{ /* C1: no Individuals column, all four days: the test waits, never a silent tick */
  const page = await open();
  await example(page);
  await preset(page, { question: 'compare', design: 'independent', layout: 'long', value: 'weight_mg', group: 'diet', subject: null, kind: 'continuous', growth: 'no', focus: 'means' });
  let t = await text(page);
  check(t.includes('Values in subject repeat') && !(await page.$('#analyse .stat')), 'C1 compare groups, no ID: names "subject" and does not run');
  await preset(page, { question: 'multi', design: 'independent', value: 'weight_mg', group: 'diet', factorB: 'sex', subject: null, kind: 'continuous', growth: 'no', focus: 'means' });
  t = await text(page);
  check(t.includes('Values in subject repeat') && !(await page.$('#analyse .stat')), 'C1 two factors, no ID: does not run');
  /* one day, one row per larva: runs, with a caution (not a tick) until the user ticks */
  await preset(page, { question: 'compare', design: 'independent', layout: 'long', value: 'weight_mg', group: 'diet', subject: null, filters: [['day', '12'], ['sex', 'Male']], kind: 'continuous', growth: 'no', focus: 'means' });
  t = await text(page);
  check(!!(await page.$('#analyse .stat')) && t.includes('Tally cannot tell whether each row is a different individual'), 'C1 one row per larva, no ID: runs with a caution, not a tick');
  await page.getByLabel('Each row is a different individual').check();
  t = await text(page);
  check(t.includes('You ticked that each row is a different individual'), 'C1 the tick turns the caution into a confirmed check');
  /* proportions: 80 rows from 40 plants, no ID */
  await page.evaluate(() => { const rows = []; for (let p = 1; p <= 40; p++) for (const tm of ['before', 'after']) rows.push([`P${p}`, p <= 20 ? 'Sprayed' : 'Control', tm, (p * 7 + (tm === 'after' ? 3 : 0)) % 3 ? 'no' : 'yes']);
    TallyApp.setTable({ name: 'plants', rows: rows.length, cols: ['plant', 'group', 'time', 'infected'].map((n, j) => ({ name: n, cells: rows.map(r => r[j]) })) }, 'new'); });
  await preset(page, { question: 'prop', design: 'independent', layout: 'long', value: 'infected', group: 'group', subject: null });
  t = await text(page);
  check(t.includes('Values in plant repeat') && !(await page.$('#analyse .stat')), 'C1 proportions, 80 rows from 40 plants, no ID: does not run');
  await page.close();
}
{ /* C2: relate across repeats is refused; "as you said" is gone */
  const page = await open();
  await example(page);
  await preset(page, { question: 'relate', x: 'day', y: 'weight_mg', subject: 'subject', kind: 'continuous', focus: 'means' });
  let t = await text(page);
  check(t.includes('not separate individuals') && !(await page.$('#analyse .stat')) && !t.includes('as you said'), 'C2 relate day and weight with ID: refused, no "as you said"');
  await preset(page, { question: 'relate', x: 'day', y: 'weight_mg', subject: null, kind: 'continuous', focus: 'means' });
  t = await text(page);
  check(t.includes('Values in subject repeat') && !(await page.$('#analyse .stat')), 'C2 relate with no ID: names "subject" and does not run');
  await page.close();
}
{ /* H4: averaging across days is never the default; the user is asked */
  const page = await open();
  await example(page);
  await preset(page, { question: 'compare', design: 'independent', layout: 'long', value: 'weight_mg', group: 'diet', subject: 'subject', kind: 'continuous', growth: 'no', focus: 'means' });
  let t = await text(page);
  check(t.includes('their rows differ in day') && !t.includes('(recommended)') && !(await page.$('#analyse .stat')), 'H4 repeats over days: asked, not averaged, nothing run');
  await page.getByText('Separate readings, one for each day').click();
  t = await text(page);
  check(t.includes('Averaging would merge readings') && !(await page.$('#analyse .stat')), 'H4 "separate readings": refused with a way forward');
  /* repeat readings of one sample (rows the same apart from the value): averaged by default */
  await page.evaluate(() => { const rows = []; for (let s = 1; s <= 8; s++) for (let r = 0; r < 3; r++) rows.push([`S${s}`, s <= 4 ? 'A' : 'B', String(10 + s + r * 0.1)]);
    TallyApp.setTable({ name: 'reps', rows: rows.length, cols: ['sample', 'group', 'od'].map((n, j) => ({ name: n, cells: rows.map(x => x[j]) })) }, 'new'); });
  await preset(page, { question: 'compare', design: 'independent', layout: 'long', value: 'od', group: 'group', subject: 'sample', kind: 'continuous', growth: 'no', focus: 'means' });
  t = await text(page);
  check(t.includes('look like repeat readings') && t.includes('n = 4 per group') && !!(await page.$('#analyse .stat')), 'H4 technical repeats: averaged by default, n = 4 per group');
  await page.close();
}
{ /* H1: inserting or deleting a column keeps every answer on its own column */
  const page = await open();
  await example(page); await page.evaluate(() => Wizard.presetSilkworm());
  const names = () => page.evaluate(() => { const t = TallyApp.table(), s = Wizard.state, n = j => (j == null ? null : t.cols[j].name); return { value: n(s.value), group: n(s.group), subject: n(s.subject), filters: s.filters.map(f => n(f.col) + '=' + f.value) }; });
  const before = JSON.stringify(await names());
  await page.evaluate(() => { const t = TallyApp.table(); t.cols.splice(0, 0, { name: 'new', cells: new Array(t.rows).fill('') }); TallyApp.columnsChanged ? TallyApp.columnsChanged() : Wizard.tableChanged(); });
  check(JSON.stringify(await names()) === before, 'H1 insert a column before "subject": answers unchanged ' + JSON.stringify(await names()));
  await page.evaluate(() => { const t = TallyApp.table(); t.cols.splice(t.cols.findIndex(c => c.name === 'sex'), 1); Wizard.tableChanged(); });
  const after = await names();
  check(after.value === 'weight_mg' && after.group === 'diet' && after.filters.join() === 'day=12', 'H1 delete "sex": its filter goes, nothing moves ' + JSON.stringify(after));
  await page.close();
}
{ /* H2: the keyboard can always leave the table; M2: the column menu by keyboard */
  const page = await open();
  await example(page); await page.evaluate(() => document.querySelector('[data-view="data"]').click());
  await page.focus('.gwrap');
  await page.keyboard.press('Escape'); await page.keyboard.press('Tab');
  check(await page.evaluate(() => !document.activeElement.closest('.gwrap')), 'H2 Escape then Tab leaves the table');
  await page.focus('.gwrap'); await page.keyboard.press('Shift+F10');
  check(await page.evaluate(() => document.activeElement && document.activeElement.getAttribute('role') === 'menuitem' && document.activeElement.textContent === 'Rename column'), 'M2 Shift+F10 opens the column menu');
  await page.keyboard.press('Escape');
  check(await page.evaluate(() => !!document.activeElement.closest('.gwrap')), 'H6 Escape returns focus to the table');
  /* Tab at the last column leaves */
  await page.evaluate(() => { for (let i = 0; i < 10; i++) document.querySelector('.gwrap').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })); });
  await page.keyboard.press('Tab');
  check(await page.evaluate(() => !document.activeElement.closest('.gwrap')), 'H2 Tab at the last column leaves the table');
  /* H6: Save opened by keyboard sits under the button; arrows move; Escape returns focus */
  await page.focus('#bSave'); await page.keyboard.press('Enter');
  const pos = await page.evaluate(() => { const m = document.querySelector('.popmenu').getBoundingClientRect(), b = document.getElementById('bSave').getBoundingClientRect(); return [Math.round(m.top - b.bottom), Math.round(m.left - b.left)]; });
  check(Math.abs(pos[0] - 2) <= 1 && Math.abs(pos[1]) <= 120, 'H6 Save menu by keyboard opens under the button ' + pos);
  await page.keyboard.press('ArrowDown');
  check(await page.evaluate(() => document.activeElement.textContent.startsWith('Save as')), 'H6 ArrowDown moves to the next item');
  await page.keyboard.press('Escape');
  check(await page.evaluate(() => document.activeElement.id === 'bSave'), 'H6 Escape returns focus to Save');
  await page.close();
}
/* H3: at 390 px every header control is on screen and the page does not scroll sideways, in Day and Night */
for (const scheme of ['light', 'dark']) {
  const page = await open(390, 844, scheme);
  await example(page);
  const r = await page.evaluate(() => { const out = []; for (const b of document.querySelectorAll('#bar button')) { const x = b.getBoundingClientRect(); if (x.width && (x.right > innerWidth || x.left < 0)) out.push(b.textContent.trim()); } return { off: out, wide: document.documentElement.scrollWidth > innerWidth }; });
  check(!r.off.length && !r.wide, `H3 390 px ${scheme}: header fits ${JSON.stringify(r)}`);
  await page.click('#bTheme'); await page.click('#bMore');
  check(await page.evaluate(() => !!document.querySelector('.popmenu')), `H3 390 px ${scheme}: Night/Day and More can be pressed`);
  await page.close();
}
{ /* H5: white text on primary buttons, badges and row numbers reaches 4.5:1 in Day */
  const page = await open();
  const lum = `const L = c => { const v = c.match(/\\d+(\\.\\d+)?/g).slice(0, 3).map(x => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
    const bgOf = e => { for (let n = e; n; n = n.parentElement) { const b = getComputedStyle(n).backgroundColor; if (!/rgba\\(0, 0, 0, 0\\)|transparent/.test(b)) return b; } return 'rgb(255,255,255)'; };
    const cr = e => { const a = L(getComputedStyle(e).color), b = L(bgOf(e)); return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05); };`;
  const worst = sel => page.evaluate(`(() => { ${lum} const es = [...document.querySelectorAll(${JSON.stringify(sel)})].filter(e => e.offsetWidth); return es.length ? Math.min(...es.map(cr)).toFixed(2) : 'none'; })()`);
  let v = await worst('button.primary'); check(v === 'none' || +v >= 4.5, 'H5 start: primary buttons ' + v);
  await example(page); await page.evaluate(() => document.querySelector('[data-view="data"]').click());
  v = await worst('.gn'); check(+v >= 4.5, 'H5 row numbers ' + v);
  v = await worst('.gh.numbers .gbadge'); check(+v >= 4.5, 'H5 "Numbers" badge ' + v);
  await page.evaluate(() => { document.querySelector('[data-view="analyse"]').click(); Object.assign(Wizard.state, { kind: 'continuous', growth: 'no', focus: 'means' }); Wizard.render(); });
  v = await worst('.badge.parametric'); check(+v >= 4.5, 'H5 Parametric badge ' + v);
  await page.evaluate(() => TallyApp.openLesson('pvalue'));
  v = await worst('button.primary'); check(+v >= 4.5, 'H5 lesson primary buttons ' + v);
  await page.close();
}
{ /* M7 and L1: rank results read as sentences; no "p = <" */
  const page = await open();
  await example(page);
  await preset(page, { question: 'compare', design: 'independent', layout: 'long', value: 'weight_mg', group: 'day', subject: null, filters: [['sex', 'Male'], ['diet', 'Control']], kind: 'continuous', growth: 'no', focus: 'ranks' });
  await page.getByLabel('Each row is a different individual').check();
  const t = await text(page);
  check(t.includes('Kruskal') && !t.includes('than others differ') && !/: If there/.test(t), 'M7 Kruskal-Wallis sentence reads correctly');
  check(!t.includes('p = <'), 'L1 no "p = <" in the result or the checks');
  await page.close();
}
{ /* science review round 1: the gaps it found */
  const page = await open();
  const table = (name, cols, rows) => page.evaluate(([name, cols, rows]) => TallyApp.setTable({ name, rows: rows.length, cols: cols.map((n, j) => ({ name: n, cells: rows.map(r => String(r[j])) })) }, 'new'), [name, cols, rows]);
  /* 1. wide paired, 4 samples on 3 rows each, no ID: waits */
  const wide = []; for (let s = 1; s <= 4; s++) for (let r = 0; r < 3; r++) wide.push([`S${s}`, 10 + s + r * 0.01, 12 + s + r * 0.02]);
  await table('wide', ['sample', 'before', 'after'], wide);
  await page.evaluate(() => { Object.assign(Wizard.state, { question: 'compare', design: 'paired', layout: 'wide', wide: [1, 2], value: null, group: null, subject: null, filters: [], levels: null, kind: 'continuous', growth: 'no', focus: 'means', chosen: null, ownRows: null, repeats: null }); Wizard.render(); });
  let t = await text(page);
  check(t.includes('Values in "sample" repeat') && !(await page.$('#analyse .stat')), 'R1 wide paired with repeated rows, no ID: waits');
  /* 2. IDs reused in each group, averaging unticked: stops before the shared-ID caution */
  const reuse = []; for (const g of ['A', 'B']) for (let m = 1; m <= 4; m++) for (let r = 0; r < 3; r++) reuse.push([m, g, (g === 'A' ? 10 : 11) + m * 0.3 + r * 0.01]);
  await table('reuse', ['mouse', 'group', 'od'], reuse);
  await preset(page, { question: 'compare', design: 'independent', layout: 'long', value: 'od', group: 'group', subject: 'mouse', average: false, kind: 'continuous', growth: 'no', focus: 'means' });
  t = await text(page);
  check(!(await page.$('#analyse .stat')) && t.includes('counted as a separate individual'), 'R2 repeats counted separately stop, even with IDs reused across groups');
  /* 3. proportions without an ID: no "counted once" tick */
  const plants = []; for (let p = 1; p <= 20; p++) for (const g of ['Sprayed', 'Control']) for (const tm of ['early', 'late']) plants.push([p, g, tm, (p + tm.length) % 3 ? 'no' : 'yes']);
  await table('plants', ['plant', 'group', 'time', 'infected'], plants);
  await preset(page, { question: 'prop', design: 'independent', layout: 'long', value: 'infected', group: 'group', subject: null });
  check(!(await page.$$eval('#analyse li.check.ok', ls => ls.some(l => l.textContent.includes('counted once')))), 'R3 proportions without an ID: no "counted once" tick');
  /* 4. the tick does not survive a change of filter */
  await example(page);
  await preset(page, { question: 'compare', design: 'independent', layout: 'long', value: 'weight_mg', group: 'diet', subject: null, filters: [['day', '12']], kind: 'continuous', growth: 'no', focus: 'means' });
  await page.getByLabel('Each row is a different individual').check();
  await page.getByRole('button', { name: 'Remove' }).click();
  t = await text(page);
  check(!(await page.$('#analyse .stat')) && t.includes('Values in "subject" repeat'), 'R4 removing the day filter withdraws the tick; the test waits again');
  /* 5. dose: replicates are not ticked */
  const dose = []; for (const c of [0.01, 0.1, 1, 10, 100, 1000]) for (let r = 0; r < 3; r++) dose.push([c, 5 + 95 / (1 + (10 / c)) + r]);
  await table('dose', ['conc', 'resp'], dose);
  await page.evaluate(() => { Object.assign(Wizard.state, { question: 'dose', x: 0, y: 1, filters: [], chosen: null }); Wizard.render(); });
  check(!(await page.$$eval('#analyse li.check.ok', ls => ls.some(l => l.textContent.includes('replicate')))), 'R5 dose: the replicate check is information, not a tick');
  /* round 2: an edit that makes "subject" repeat withdraws the tick; counts layout gives no yes-or-no tick */
  await example(page);
  await preset(page, { question: 'compare', design: 'independent', layout: 'long', value: 'weight_mg', group: 'diet', subject: null, filters: [['day', '12']], kind: 'continuous', growth: 'no', focus: 'means' });
  await page.getByLabel('Each row is a different individual').check();
  await page.evaluate(() => { const t = TallyApp.table(), d = t.cols.find(c => c.name === 'day'); d.cells = d.cells.map(() => '12'); Wizard.render(); });
  check(!(await page.$('#analyse .stat')), 'R6 an edit that makes "subject" repeat withdraws the tick');
  await table('counts', ['group', 'yes', 'no'], [['Sprayed', 5, 15], ['Control', 12, 8]]);
  await page.evaluate(() => { Object.assign(Wizard.state, { question: 'prop', design: 'independent', layout: 'counts', group: 0, wide: [1, 2], value: null, subject: null, filters: [], levels: null, chosen: null, ownRows: null }); Wizard.render(); });
  check(!!(await page.$('#analyse .stat')) && !(await page.$$eval('#analyse li.check.ok', ls => ls.some(l => l.textContent.includes('counted once')))), 'R7 counts layout: runs, with no "counted once" tick');
  await page.close();
}
await browser.close();
if (errors.length) { fails.push(...errors.map(e => 'page error: ' + e)); console.log(errors.join('\n')); }
console.log(fails.length ? `FAILED ${fails.length}` : 'PASSED');
process.exit(fails.length ? 1 : 0);
