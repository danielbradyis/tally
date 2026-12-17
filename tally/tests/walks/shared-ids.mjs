// Playwright walk: the same ID in more than one group of an independent comparison (12 November 2026).
// The test waits for one question: the same individuals (Tally moves to "The same individuals in each
// condition") or different individuals that share a label (the test runs). Rule: pipeline/tally-v1/QUESTIONS.md.
// Build first (node build.mjs), then from tally/:  node tests/walks/shared-ids.mjs
// Exits non-zero on any failure. MIT License, Copyright (c) 2026 Daniel Brady.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');   /* installed globally in cloud sessions */
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const url = pathToFileURL(path.resolve('Tally.html')).href;
const browser = await chromium.launch();
const fails = [], errors = [];
const check = (ok, what) => { console.log((ok ? 'PASS ' : 'FAIL ') + what); if (!ok) fails.push(what); };
const page = await browser.newPage({ viewport: { width: 1366, height: 800 } });
page.on('pageerror', e => errors.push(e.message));
await page.goto(url); await page.waitForFunction(() => !!window.TallyApp);
const text = () => page.evaluate(() => document.querySelector('#analyse').innerText);
const ran = async () => !!(await page.$('#analyse .stat'));
const answer = v => page.click(`#analyse input[name="sh"][value="${v}"]`);
const design = () => page.evaluate(() => Wizard.state.design);
const preset = s => page.evaluate(s => {
  const t = TallyApp.table(), c = n => t.cols.findIndex(x => x.name === n), st = Wizard.state;
  for (const k of ['value', 'group', 'subject', 'factorB']) if (k in s) s[k] = s[k] == null ? null : c(s[k]);
  if (s.filters) s.filters = s.filters.map(([n, v]) => ({ col: c(n), value: v }));
  Object.assign(st, { question: null, design: null, layout: null, value: null, group: null, subject: null, filters: [], levels: null, wide: [], x: null, y: null, average: true, kind: null, growth: null, focus: null, chosen: null, factorB: null, ownRows: null, repeats: null, shared: null }, s);
  Wizard.render();
}, s);
const table = (name, cols, rows) => page.evaluate(([name, cols, rows]) => TallyApp.setTable({ name, rows: rows.length, cols: cols.map((n, j) => ({ name: n, cells: rows.map(r => r[j]) })) }, 'new'), [name, cols, rows]);

/* 1. compare groups: the same larvae weighed on four days, chosen as independent groups */
await page.evaluate(() => TallyApp.loadExample());
await page.waitForFunction(() => TallyApp.table() && TallyApp.table().rows === 96);
const days = { question: 'compare', design: 'independent', layout: 'long', value: 'weight_mg', group: 'day', subject: 'subject', filters: [['sex', 'Male'], ['diet', 'Control']], kind: 'continuous', growth: 'no', focus: 'means' };
await preset(days);
let t = await text();
check(!(await ran()) && /\d+ IDs \(for example "[^"]+"\) appear in more than one group/.test(t) && t.includes('Different individuals that share a label'), 'compare: shared IDs stop the test and ask the question');
await answer('same');
t = await text();
check((await design()) === 'paired' && await ran(), '"The same individual measured again" moves to the same individuals in each condition, and the test runs');
await page.evaluate(() => { Wizard.state.design = 'independent'; Wizard.state.chosen = null; Wizard.render(); });
check(!(await ran()) && (await text()).includes('Different individuals that share a label'), 'back to different individuals: the question is asked again');
await answer('different');
t = await text();
check(await ran() && t.includes('label different individuals'), '"Different individuals that share a label": the test runs and the check says what the user said');
await page.evaluate(() => { Wizard.state.filters[0].value = 'Female'; Wizard.state.chosen = null; Wizard.render(); });
check(!(await ran()), 'the answer holds only for the selection it was given on (another filter asks again)');

/* 2. two factors: the same larvae on several days; "the same" leads to the mixed-model explanation */
await preset({ question: 'multi', design: 'independent', layout: 'long', value: 'weight_mg', group: 'diet', factorB: 'day', subject: 'subject', filters: [['sex', 'Male']], kind: 'continuous', growth: 'no', focus: 'means' });
t = await text();
check(!(await ran()) && t.includes('in more than one combination'), 'two factors: shared IDs stop the test and ask the question');
await answer('same');
check((await design()) === 'paired' && (await text()).includes('mixed model') && !(await ran()), 'two factors, "the same": no test, a mixed model is explained');

/* 3. proportions: the same plants scored before and after, chosen as independent groups */
const rows = []; for (let p = 1; p <= 30; p++) for (const tm of ['before', 'after']) rows.push([`P${p}`, tm, (p * 7 + (tm === 'after' ? 3 : 0)) % 3 ? 'no' : 'yes']);
await table('plants', ['plant', 'time', 'infected'], rows);
await preset({ question: 'prop', design: 'independent', layout: 'long', value: 'infected', group: 'time', subject: 'plant' });
t = await text();
check(!(await ran()) && t.includes('30 IDs (for example "P1") appear in more than one group'), 'proportions: 30 shared IDs stop the test and ask the question');
await answer('same');
check((await design()) === 'paired' && (await text()).includes('McNemar'), 'proportions, "the same": McNemar\'s test');

/* 4. proportions: one ID in three groups counts as one ID, not two */
await table('three', ['id', 'group', 'outcome'], [['X', 'A', 'yes'], ['X', 'B', 'no'], ['X', 'C', 'yes'], ...Array.from({ length: 24 }, (_, i) => [`U${i}`, 'ABC'[i % 3], i % 2 ? 'yes' : 'no'])]);
await preset({ question: 'prop', design: 'independent', layout: 'long', value: 'outcome', group: 'group', subject: 'id' });
t = await text();
check(t.includes('1 ID (for example "X") appears in more than one group'), 'proportions: an ID in three groups is counted once');
await answer('different');
check(await ran(), 'proportions, "different individuals": the test runs');

check(errors.length === 0, 'no page errors' + (errors.length ? ': ' + errors.join('; ') : ''));
await browser.close();
console.log(fails.length ? `FAILED ${fails.length}` : 'ALL PASS');
process.exit(fails.length ? 1 : 0);
