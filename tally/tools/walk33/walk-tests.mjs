#!/usr/bin/env node
// walk-tests.mjs: one table-driven Playwright walk of the 33 tests of job walk-33 (brief: tally/docs/jobs/walk-33/BRIEF.md), with ancova, additive and cox3 added by job wiring-followups (36 cases),
// from the real questions to the Word file, one table row per test. Written from walk-binomial.mjs (the trial, binomial only).
// It fixes nothing in Tally: a test that fails or is blocked is reported with its answers, the last step reached and the exact
// on-screen message.
//
//   TALLY_ROOT=/path/to/repo node walk-tests.mjs [--out DIR] [--ids a,b,c | a b c] [--jobs N] [--page FILE] [--limit SECONDS]
//
//   TALLY_ROOT    the folder that holds tally/ (default /workspace)
//   TALLY_ENGINE  the engine folder (default <TALLY_ROOT>/tally/engine); the engine call is results/index.mjs load()
//   PLAYWRIGHT_ROOT  optional: a folder whose node_modules holds playwright (else tally/, the working folder, this folder)
//   --out    output folder (default ./walk-out): results.json, engine-<id>.json, <id>-NN-<step>.png, <id>-word.docx
//   --ids    test ids to walk (default all 33)       --jobs   walks in parallel (default: the processor cores)
//   --page   the built page (default <TALLY_ROOT>/tally/Tally.html; build it first: node build.mjs in tally/)
//   --limit  seconds allowed to one walk (default 300)
// A row's "waits" (a reason) marks a test known to wait for later work: it is still walked and printed (WAITING), results.json keeps the
// reason, and walk33-check.mjs counts it apart from the runnable tests (never skipped silently).
// A row's "details" (a regex) replaces the generic second word list of the All the details step, for a test whose details name their
// numbers in their own words (cox3: "Hazard ratios"); the step still needs the significance level and 150 characters.
// Order of work: (1) every engine call is made and saved to <out>/engine-<id>.json BEFORE the page is opened (Daniel's rule 14);
// (2) the walks run in parallel; (3) results.json is written in the format walk33-check.mjs reads (steps result, sentence, table,
// figure, details, report, a4, word; evidence; pageText; numbers) with the seal step beside them (it is not one of the checked steps).
// Rows: each entry of ROWS holds id, family, pack (the field pack the questions are answered in), answers (to the real questions, found by walking the
// page so that the chooser names the test), sheet (datasheet columns and the right-panel labels), engine { input, options } and source (the data set: an
// engine fixture of engine/results/test/ or a page test of tests/). The test the chooser names is read from the page (the plan's "Your analysis" row and
// the choice the page keeps), never from the engine. A test the questions never name (student, anova: the row's "unreachable" is the
// test the chooser names instead) is switched to as a user would: on the Result page its row is clicked in the list of all tests (the stats-switch
// feature; "Tests that do not apply" opened first if it is there), then Run test; "switched" in results.json records the chooser's test, the test
// picked, the part of the list it was in and the test the page ran, and the walk is judged like any other (Daniel, 3 Dec 2026:
// tally/docs/design/raw/2026-12-03-daniel-start-walk-switch-and-not-sealed-jobs-session_01UZiJVALG4mbL1ZXM2x1WTC.txt).
// A chooser that names neither the test nor the row's "unreachable" test fails the walk at the questions.
// Seal: BLOCKED by design in every walk ("seal" in results.json, beside steps, so walk33-check.mjs does not count it).
// Each walk also writes a 1366 px picture per step: <id>-NN-<step>.png (datasheet, questions-aim, questions-study, plan, seal, result, figure, details, report, a4, after-word).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { execFileSync } from 'node:child_process';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const { pickField } = await import(pathToFileURL(path.join(HERE, '..', '..', 'tests', 'field-pick.mjs')).href);
const ROOT = process.env.TALLY_ROOT || path.resolve(HERE, '..', '..', '..');
const TALLY = path.join(ROOT, 'tally');
const ENGINE = process.env.TALLY_ENGINE || path.join(TALLY, 'engine');
const args = process.argv.slice(2);
const opt = (name, dflt) => { const i = args.indexOf('--' + name); return i >= 0 ? args[i + 1] : dflt; };
const OUT = path.resolve(opt('out', 'walk-out'));
const PAGE_FILE = path.resolve(opt('page', path.join(TALLY, 'Tally.html')));
const JOBS = Math.max(1, Number(opt('jobs', os.cpus().length)) || 1);
const LIMIT = (Number(opt('limit', 300)) || 300) * 1000;
const flagged = new Set(['--out', '--jobs', '--page', '--limit', '--ids']);
const idArg = (opt('ids', '') + ' ' + args.filter((a, i) => !a.startsWith('--') && !flagged.has(args[i - 1])).join(' ')).split(/[\s,]+/).filter(Boolean);

/* ---------- Playwright: found through PLAYWRIGHT_ROOT, tally/, the working folder or this folder ---------- */
function loadPlaywright() {
  for (const dir of [process.env.PLAYWRIGHT_ROOT, TALLY, process.cwd(), HERE].filter(Boolean)) {
    try { return createRequire(path.join(path.resolve(dir), 'x.js'))('playwright'); } catch { /* next */ }
  }
  throw new Error('playwright is not installed: npm i playwright && npx playwright install chromium (or set PLAYWRIGHT_ROOT)');
}

/* ---------- the data sets: each is named by its source in the table row ---------- */
const FIX = path.join(ENGINE, 'results', 'test');          // the engine's own fixtures
const TESTS = path.join(TALLY, 'tests');                   // the page tests
const readJson = f => JSON.parse(fs.readFileSync(f, 'utf8'));
const RB = readJson(path.join(FIX, 'refs-basic.json')), DB = RB.data;
const C4 = readJson(path.join(TESTS, 'fam-4-cases.json'));
// engine/results/test/index.test.mjs (the SMOKE table), copied literally: g2 and g3 (lines 107 and 108)
const g2 = [{ name: 'A', values: [5.1, 4.8, 6.2, 5.5, 7.0, 6.1, 5.9, 4.4, 6.6, 5.2] }, { name: 'B', values: [5.9, 5.0, 7.1, 5.4, 7.9, 6.8, 6.6, 5.6, 7.0, 6.3] }];
const g3 = [...g2, { name: 'C', values: [6.5, 6.9, 7.7, 6.1, 8.2, 7.4, 7.1, 6.0, 7.9, 6.6] }];
const col = (yes, no) => [...Array(yes).fill('yes'), ...Array(no).fill('no')];
// index.test.mjs line 115 (pairs of yes and no: 8 yes/yes, 6 no/yes, 2 yes/no, 9 no/no)
const PAIRS = [...Array(8).fill(['yes', 'yes']), ...Array(6).fill(['no', 'yes']), ...Array(2).fill(['yes', 'no']), ...Array(9).fill(['no', 'no'])];
// engine/results/test/assoc.test.mjs lines 15 and 16
const X = [2.1, 3.4, 1.9, 5.6, 4.4, 3.3, 6.1, 2.8, 4.9, 5.2, 3.9, 4.1], Y = [1.8, 3.9, 2.5, 5.1, 4.9, 2.9, 6.6, 3.3, 4.2, 5.8, 3.5, 4.6];
// index.test.mjs lines 121 to 123 (the fly table for the two-way test; the batch column is left out, rounded to 3 decimals)
const r = i => ((i * 2654435761) % 1000) / 1000;
const FLY = { response: [], genotype: [], sex: [] };
for (let i = 0; i < 48; i++) { const gt = i % 3, sex = Math.floor(i / 3) % 2; FLY.response.push(Number((2 + gt * 0.3 + sex * 0.5 + r(i)).toFixed(3))); FLY.genotype.push(['c', 'x', 'y'][gt]); FLY.sex.push(['F', 'M'][sex]); }
// tests/fam-counts.test.mjs (SPEC2 and CAT3)
const SPEC2 = [['Vehicle', col(9, 12)], ['Drug', col(3, 12)]];
const CAT3 = [['A', ['x', 'x', 'x', 'y', 'z', 'x']], ['B', ['y', 'y', 'z', 'y', 'x', 'y']], ['C', ['z', 'z', 'z', 'x', 'z', 'y']]];
// tests/fam-binomial-page.test.mjs and tests/fam-chisqgof-page.test.mjs
const BINOM = Array.from({ length: 81 }, (_, i) => (i < 58 ? 'yes' : i < 80 ? 'no' : ''));
const KINDS = [['round yellow', 94], ['round green', 29], ['wrinkled yellow', 27], ['wrinkled green', 10]];   // the page test's counts, in the order of the parts 9:3:3:1
// source/web/examples/silkworm-sex-days.csv (the example of tests/mixed-route-page.test.mjs)
const SEXDAYS = fs.readFileSync(path.join(TALLY, 'source', 'web', 'examples', 'silkworm-sex-days.csv'), 'utf8').trim().split(/\r?\n/).map(l => l.split(','));

/* ---------- sheets: columns of text, the labels of the right panel (as the fam-* tests give them) ---------- */
const q = v => (/[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v);
const csvOf = cols => [cols.map(c => q(c.name)).join(','), ...cols[0].cells.map((_, i) => cols.map(c => q(String(c.cells[i]))).join(','))].join('\n') + '\n';
const ids = (n, p = 'U') => Array.from({ length: n }, (_, i) => p + String(i + 1).padStart(2, '0'));
const LONG = { layout: 'long', differs: 'what', together: false, readings: 'one' };
// long, one group column: groups [{ name, values }] -> Unit, Group, Value
function longGroups(groups, names, sort) {
  const gs = [], vs = [];
  for (const g of groups) for (const v of g.values) { gs.push(g.name); vs.push(v); }
  return { cols: [{ name: names[0], cells: ids(vs.length) }, { name: names[1], cells: gs }, { name: names[2], cells: vs }], labels: { cols: [{ role: 'id' }, { role: 'given' }, { role: 'measure', ...(sort ? { sort } : {}) }], sheet: LONG } };
}
// wide, one column per condition, one row per unit (paired and repeated designs)
function wideConds(groups, idName, sort) {
  return { cols: [{ name: idName, cells: ids(groups[0].values.length) }, ...groups.map(g => ({ name: g.name, cells: g.values }))],
    labels: { cols: [{ role: 'id' }, ...groups.map(() => ({ role: 'measure', ...(sort ? { sort } : {}) }))], sheet: { layout: 'wide', paired: true, differs: 'given', together: false } } };
}
// one measure column per unit (one-sample, binomial, goodness of fit)
const oneColumn = (values, names, sort) => ({ cols: [{ name: names[0], cells: ids(values.length, 'P') }, { name: names[1], cells: values }], labels: { cols: [{ role: 'id' }, { role: 'measure', ...(sort ? { sort } : {}) }], sheet: { layout: 'long', readings: 'one', together: false } } });
// two measures on the same units (correlation, agreement)
const twoMeasures = (a, b, names, sort) => ({ cols: [{ name: names[0], cells: ids(a.length) }, { name: names[1], cells: a }, { name: names[2], cells: b }],
  labels: { cols: [{ role: 'id' }, { role: 'measure', ...(sort ? { sort } : {}) }, { role: 'measure', ...(sort ? { sort } : {}) }], sheet: { layout: 'long', differs: 'what', together: false } } });
const fromCase = c => ({ cols: c.cols.map(x => ({ name: x.name, cells: x.cells })), labels: { cols: c.roles, sheet: LONG } });
const colOf = (c, j) => c.cols[j].cells;

/* ---------- the questions: answers to the real questions that make the chooser name the test (found by walking the page; see the notes) ---------- */
const N = n => ({ o_about: { fill: { 'input[data-f=n]': String(n) } } });
const BASE = { g_data: 'collected', o_together: 'alone', o_length_done: { num: 7 }, o_per_holder: { num: 1 } };
/* the required questions and, for each, the answer the chooser's old default stood for (job no-guessing, 4 Dec 2026) */
const REQUIRED = new Set(JSON.parse(fs.readFileSync(path.join(TALLY, 'tools', 'session-tester', 'questions.json'), 'utf8')).screens.filter(q => q.required).map(q => q.id));
const UNSURE = ['ns', 'nd', 'dk', 'unsure'];
const SAME = { q_zero: 'yes', o_when: 'end', q_second: 'no', q_sex: 'allow', q_line: 'allow', o_cross: 'one', o_amounts: 'one', q_course: 'last', o_together: 'alone', o_reach: 'each',
  s_parent: 'self', s_pool_any: 'no', s_groupmeas: 'each', s_runs: 'once', s_runs_done: 'once', s_start: 'one', s_start_done: 'one', s_place: 'one', s_place_done: 'one', s_delivery: 'one',
  s_delivery_done: 'one', o_who: 'one', s_mday: 'one', s_mday_done: 'one', s_mplace: 'one', s_mplace_done: 'one', s_mtime: 'same', s_mtime_done: 'yes', s_amount: 'same', q_second_mix: 'yes', o_again: 'no', o_recognise: 'no' };
const LOG = { q_zero: 'no', q_zero_what: 'neither' };                         // "always above zero, none of the listed kinds"
const given = (form, what) => ({ o_differs: 'yes', o_form: form, o_given: { fill: { '#t-in': what } } });
const PLANT_GROUPS = (o = {}) => ({ ...BASE, o_measures: 'ht', ...given('feed', 'fertiliser'), q_aim: 'm_ht', o_amounts: 'one', ...o });
const PSY_GROUPS = (m, o = {}) => ({ ...BASE, o_measures: m, ...given('cond', 'condition'), q_aim: 'm_' + m, ...o });
const PSY_BEFORE = (m, amounts, o = {}) => PSY_GROUPS(m, { o_amounts: amounts, o_cross: 'before', o_when: 'beforeafter', ...o });
const PAIR_OF = (pack, measures, main, other, same) => ({ ...BASE, o_measures: measures, q_main: main, o_differs: 'no', q_aim: 'pair', n_pair: other, n_same: same, o_when: 'end' });
const RATER = m => ({ ...BASE, o_measures: m, o_differs: 'no', q_aim: 'pair', n_pair: 'rate', o_when: 'end' });
const SKILL_YN = o => ({ ...BASE, o_measures: 'skill', o_kind: 'yesno', ...given('prog', 'programme'), q_aim: 'm_skill', o_cross: 'before', o_when: 'beforeafter', ...o });

/* the engine call: the engine's number for the same data, from the data, by hand (never through the page's hand-over) */
const pairsOf = (a, b) => [{ name: 'first', values: a }, { name: 'second', values: b }];
const xy = (a, b) => pairsOf(a, b);

const ROWS = [];
const row = o => ROWS.push(o);
/* independent groups */
{
  const two = DB.two, three = DB.three;
  const D2 = [{ name: 'A', values: two.a }, { name: 'B', values: two.b }], D3 = ['A', 'B', 'C'].map(n => ({ name: n, values: three[n] }));
  row({ id: 'student', family: 'independent', pack: 'plants', answers: PLANT_GROUPS(N(13)), unreachable: 'welch', source: 'engine/results/test/refs-basic.json data.two (a, b), the engine SMOKE input of student; answers as the welch row (the chooser never names Student by design)',
    sheet: longGroups(D2, ['Plant', 'Feed', 'Height (cm)']), engine: { input: D2, options: {} } });
  row({ id: 'welch', family: 'independent', pack: 'plants', answers: PLANT_GROUPS(N(20)), source: 'engine/results/test/index.test.mjs g2 (SMOKE input of welch)',
    sheet: longGroups(g2, ['Plant', 'Feed', 'Height (cm)']), engine: { input: g2, options: {} } });
  row({ id: 'logwelch', family: 'independent', pack: 'plants', answers: PLANT_GROUPS({ ...LOG, ...N(20) }), source: 'engine/results/test/index.test.mjs g2 (SMOKE input of logwelch)',
    sheet: longGroups(g2, ['Plant', 'Feed', 'Height (cm)']), engine: { input: g2, options: {} } });
  row({ id: 'mannwhitney', family: 'independent', pack: 'psychology', answers: PSY_GROUPS('rating', { o_amounts: 'one', ...N(20) }), source: 'engine/results/test/index.test.mjs g2 (SMOKE input of mannwhitney)',
    sheet: longGroups(g2, ['Participant', 'Condition', 'Rating']), engine: { input: g2, options: {} } });
  row({ id: 'anova', family: 'independent', pack: 'plants', answers: PLANT_GROUPS({ o_amounts: 'others', ...N(15) }), unreachable: 'welchanova', source: 'engine/results/test/refs-basic.json data.three (A, B, C), the engine SMOKE input of anova; answers as the welchanova row (the chooser never names the classical ANOVA by design)',
    sheet: longGroups(D3, ['Plant', 'Feed', 'Height (cm)']), engine: { input: D3, options: {} } });
  row({ id: 'welchanova', family: 'independent', pack: 'plants', answers: PLANT_GROUPS({ o_amounts: 'others', ...N(30) }), source: 'engine/results/test/index.test.mjs g3 (SMOKE input of welchanova)',
    sheet: longGroups(g3, ['Plant', 'Feed', 'Height (cm)']), engine: { input: g3, options: {} } });
  row({ id: 'logwelchanova', family: 'independent', pack: 'plants', answers: PLANT_GROUPS({ o_amounts: 'others', ...LOG, ...N(30) }), source: 'engine/results/test/index.test.mjs g3 (SMOKE input of logwelchanova)',
    sheet: longGroups(g3, ['Plant', 'Feed', 'Height (cm)']), engine: { input: g3, options: {} } });
  row({ id: 'kruskal', family: 'independent', pack: 'psychology', answers: PSY_GROUPS('rating', { o_amounts: 'others', ...N(30) }), source: 'engine/results/test/index.test.mjs g3 (SMOKE input of kruskal)',
    sheet: longGroups(g3, ['Participant', 'Condition', 'Rating']), engine: { input: g3, options: {} } });
}
/* paired and repeated */
{
  row({ id: 'pairedt', family: 'paired', pack: 'psychology', answers: PSY_BEFORE('total', 'one', N(10)), source: 'engine/results/test/index.test.mjs g2 (SMOKE input of pairedt), ten pairs',
    sheet: wideConds(g2.map((g, i) => ({ name: ['Before', 'After'][i], values: g.values })), 'Participant'), engine: { input: g2, options: {} } });
  row({ id: 'logpairedt', family: 'paired', pack: 'psychology', answers: PSY_BEFORE('total', 'one', { ...LOG, ...N(10) }), source: 'engine/results/test/index.test.mjs g2 (SMOKE input of logpairedt), ten pairs',
    sheet: wideConds(g2.map((g, i) => ({ name: ['Before', 'After'][i], values: g.values })), 'Participant'), engine: { input: g2, options: {} } });
  row({ id: 'wilcoxon', family: 'paired', pack: 'psychology', answers: PSY_BEFORE('rating', 'one', N(10)), source: 'engine/results/test/index.test.mjs g2 (SMOKE input of wilcoxon), ten pairs',
    sheet: wideConds(g2.map((g, i) => ({ name: ['Before', 'After'][i], values: g.values })), 'Participant'), engine: { input: g2, options: {} } });
  const three = g3.map((g, i) => ({ name: ['Before', 'After 1 week', 'After 2 weeks'][i], values: g.values }));
  row({ id: 'friedman', family: 'paired', pack: 'psychology', answers: PSY_BEFORE('rating', 'others', N(10)), source: 'engine/results/test/index.test.mjs g3 (SMOKE input of friedman), ten units, three times',
    sheet: wideConds(three, 'Participant'), engine: { input: g3, options: {} } });
  row({ id: 'rmanova', family: 'paired', pack: 'psychology', answers: PSY_BEFORE('total', 'others', N(10)), source: 'engine/results/test/index.test.mjs g3 (SMOKE input of rmanova), ten units, three times',
    sheet: wideConds(three, 'Participant'), engine: { input: g3, options: {} } });
  row({ id: 'logrmanova', family: 'paired', pack: 'psychology', answers: PSY_BEFORE('total', 'others', { ...LOG, ...N(10) }), source: 'engine/results/test/index.test.mjs g3 (SMOKE input of logrmanova), ten units, three times',
    sheet: wideConds(three, 'Participant'), engine: { input: g3, options: {} } });
  // the sex by day example of tests/mixed-route-page.test.mjs: Larva, Sex, Day, Weight (mg)
  const rows = SEXDAYS.slice(1), mx = { response: rows.map(x => Number(x[3])), group: rows.map(x => x[1]), occasion: rows.map(x => 'Day ' + x[2]), unit: rows.map(x => x[0]) };
  row({ id: 'mixedanova', family: 'paired', pack: 'silkworms', answers: { g_data: 'collected', o_measures: 'lw', o_differs: 'no', q_aim: 'groups', n_groups: { opt: 'other', fill: { 'input[data-typein=other]': 'Female, Male' } }, o_length_done: { num: 7 }, o_when: 'daily', q_course: 'course', o_per_holder: { num: 1 }, ...N(16) },
    source: 'tests/mixed-route-page.test.mjs answers; data source/web/examples/silkworm-sex-days.csv (16 larvae, 7 days); engine input as engine/results/test/index.test.mjs mixedanova (response, group, occasion, unit)',
    sheet: { cols: SEXDAYS[0].map((name, j) => ({ name, cells: rows.map(x => x[j]) })), labels: { sheet: { layout: 'long', readings: 'one', together: false }, cols: [{ role: 'id' }, { role: 'kind' }, { role: 'date' }, { role: 'measure', unit: 'mg' }] } },
    engine: { input: mx, options: {} } });
}
/* two factors */
{
  const keep = FLY.genotype.map((g, i) => (g === 'y' ? -1 : i)).filter(i => i >= 0), pick = a => keep.map(i => a[i]);   // genotypes c and x only: the plan compares two groups
  const data = { response: pick(FLY.response), genotype: pick(FLY.genotype), sex: pick(FLY.sex) };
  const sheet = { cols: [{ name: 'Fly', cells: ids(keep.length, 'F') }, { name: 'Genotype', cells: data.genotype }, { name: 'Sex', cells: data.sex }, { name: 'Response', cells: data.response }], labels: { cols: ['id', 'given', 'kind', 'measure'].map(role => ({ role })), sheet: LONG } };
  row({ id: 'twoway', family: 'factors', pack: 'plants', answers: PLANT_GROUPS({ q_second: 'yes', ...N(32) }), source: 'engine/results/test/index.test.mjs fly (SMOKE input of twoway: genotype by sex, the 32 flies of genotypes c and x, response rounded to 3 decimals, no batch column)', sheet, engine: { input: data, options: { response: 'response', factor: 'genotype', by: 'sex' } } });
  row({ id: 'logtwoway', family: 'factors', pack: 'plants', answers: PLANT_GROUPS({ q_second: 'yes', ...LOG, ...N(32) }), source: 'engine/results/test/index.test.mjs fly (SMOKE input of logtwoway: genotype by sex, the 32 flies of genotypes c and x, response rounded to 3 decimals, no batch column)', sheet, engine: { input: data, options: { response: 'response', factor: 'genotype', by: 'sex' } } });
}
/* correlation */
row({ id: 'pearson', family: 'correlation', pack: 'plants', answers: PAIR_OF('plants', ['ht', 'fw'], 'ht', 'p_fw', 'diff'), source: 'engine/results/test/assoc.test.mjs X and Y (SMOKE input of pearson), twelve plants', sheet: twoMeasures(X, Y, ['Plant', 'Height (cm)', 'Fresh weight (g)']), engine: { input: xy(X, Y), options: {} } });
row({ id: 'spearman', family: 'correlation', pack: 'psychology', answers: PAIR_OF('psychology', ['rating', 'total'], 'rating', 'p_total', 'diff'), source: 'engine/results/test/assoc.test.mjs X and Y (SMOKE input of spearman), twelve participants', sheet: twoMeasures(X, Y, ['Participant', 'Rating', 'Questionnaire total']), engine: { input: xy(X, Y), options: {} } });
/* counts */
{
  const sp = SPEC2.map(([name, values]) => ({ name, values })), cat = CAT3.map(([name, values]) => ({ name, values }));
  row({ id: 'chisq', family: 'counts', pack: 'psychology', answers: { ...BASE, o_measures: 'choice', ...given('cond', 'condition'), q_aim: 'm_choice', o_amounts: 'others', o_when: 'end', ...N(18) }, source: 'tests/fam-counts.test.mjs CAT3 (three groups of six, three outcomes)',
    sheet: longGroups(cat, ['Participant', 'Condition', 'Choice'], 'category'), engine: { input: cat, options: {} } });
  row({ id: 'fisher', family: 'counts', pack: 'plants', answers: { ...BASE, o_measures: 'surv', ...given('feed', 'fertiliser'), q_aim: 'm_surv', o_amounts: 'one', o_when: 'end', ...N(24) }, source: 'tests/fam-counts.test.mjs SPEC2 (Vehicle 9 of 12, Drug 3 of 12)',
    sheet: longGroups(sp, ['Plant', 'Treatment', 'Survived'], 'yesno'), engine: { input: sp, options: {} } });
  const mc = [{ name: 'first', values: PAIRS.map(p => p[0]) }, { name: 'second', values: PAIRS.map(p => p[1]) }];
  row({ id: 'mcnemar', family: 'counts', pack: 'sports', answers: SKILL_YN({ o_amounts: 'one', ...N(25) }), source: 'engine/results/test/index.test.mjs pairs (SMOKE input of mcnemar, 25 pairs)',
    sheet: wideConds([{ name: 'Before', values: mc[0].values }, { name: 'After', values: mc[1].values }], 'Athlete', 'yesno'), engine: { input: mc, options: {} } });
  const cq = [0, 1, 2].map(j => ({ name: 'c' + j, values: PAIRS.map(p => p[j % 2]) }));
  row({ id: 'cochranq', family: 'counts', pack: 'sports', answers: SKILL_YN({ o_amounts: 'others', ...N(25) }), source: 'engine/results/test/index.test.mjs pairs (SMOKE input of cochranq, 25 units, three times)',
    sheet: wideConds([{ name: 'Before', values: cq[0].values }, { name: 'After 1 week', values: cq[1].values }, { name: 'After 2 weeks', values: cq[2].values }], 'Athlete', 'yesno'), engine: { input: cq, options: {} } });
  row({ id: 'binomial', family: 'counts', pack: 'plants', answers: { g_data: 'collected', o_measures: 'surv', o_differs: 'no', q_aim: 'm_surv', n_share: { opt: 'yes', fill: { 'input[data-typein=yes]': '3 to 1' } }, n_share_nod: 'right', o_together: 'alone', o_length_done: { num: 7 }, o_when: 'end', o_per_holder: { num: 1 }, ...N(81) },
    source: 'tests/fam-binomial-page.test.mjs (81 plants: 58 yes, 22 no, 1 blank; expected share 3 to 1); engine input as the SMOKE input of binomial (successes, trials, p0)',
    sheet: oneColumn(BINOM, ['Plant', 'Survived'], 'yesno'), engine: { input: { successes: 58, trials: 80 }, options: { p0: 0.75 } } });
  const kinds = KINDS.flatMap(([k, n]) => Array(n).fill(k));
  row({ id: 'chisqgof', family: 'counts', pack: 'plants', answers: { g_data: 'collected', o_measures: { fill: { 'input[data-typed="1"]': 'Seed type' } }, o_kind: 'category', o_differs: 'no', q_aim: 'm_*', n_share: { opt: 'yes', fill: { 'input[data-typein=yes]': '9:3:3:1' } }, o_together: 'alone', o_length_done: { num: 7 }, o_when: 'end', o_per_holder: { num: 1 }, ...N(160) },
    source: 'tests/fam-chisqgof-page.test.mjs (seed type against 9:3:3:1; the page test\'s counts 94, 29, 27, 10 with the kinds listed in the order of the parts, no blank rows); engine input as the SMOKE input of chisqgof (counts, expected)',
    sheet: oneColumn(kinds, ['Plant', 'Seed type'], 'category'), engine: { input: { counts: KINDS.map(k => k[1]) }, options: { expected: [9, 3, 3, 1] } } });
}
/* one sample */
{
  row({ id: 'onesample', family: 'one-sample', pack: 'plants', answers: { ...BASE, o_measures: 'ht', o_differs: 'no', q_aim: 'm_ht', n_fixed: { opt: 'yes', fill: { 'input[data-typein=yes]': '100' } }, o_when: 'end', ...N(8) }, source: 'engine/results/test/refs-basic.json data.one (SMOKE input of onesample, value 100)',
    sheet: oneColumn(DB.one, ['Plant', 'Height (cm)']), engine: { input: [{ name: 'x', values: DB.one }], options: { value: 100 } } });
  row({ id: 'logonesample', family: 'one-sample', pack: 'plants', answers: { ...BASE, o_measures: 'ht', o_differs: 'no', q_aim: 'm_ht', n_fixed: { opt: 'yes', fill: { 'input[data-typein=yes]': '2' } }, o_when: 'end', ...LOG, ...N(7) }, source: 'engine/results/test/refs-basic.json data.onelog (SMOKE input of logonesample, value 2); answers as the onesample row plus the log answers (always above zero, none of the listed kinds), which pick it since job stats-jobs-2 (3 Dec 2026)',
    sheet: oneColumn(DB.onelog, ['Plant', 'Height (cm)']), engine: { input: [{ name: 'x', values: DB.onelog }], options: { value: 2 } } });
  row({ id: 'wilcoxon1', family: 'one-sample', pack: 'psychology', answers: { ...BASE, o_measures: 'rating', o_differs: 'no', q_aim: 'm_rating', n_fixed: { opt: 'yes', fill: { 'input[data-typein=yes]': '5' } }, o_when: 'end', ...N(9) }, source: 'engine/results/test/refs-basic.json data.w1 (SMOKE input of wilcoxon1, value 5)',
    sheet: oneColumn(DB.w1, ['Participant', 'Rating']), engine: { input: [{ name: 'x', values: DB.w1 }], options: { value: 5 } } });
}
/* agreement, curves and survival */
{
  const ba = C4.blandaltman[0], kp = C4.kappa[1], wk = C4.wkappa[1], fp = C4.fourpl[0], km = C4.kaplanmeier[0];
  row({ id: 'kappa', family: 'agreement-curves-survival', pack: 'plants', answers: { ...RATER('surv'), ...N(30) }, source: 'tests/fam-4-cases.json kappa "yes-or-no-30-units" (two pathologists)', sheet: fromCase(kp), engine: { input: pairsOf(colOf(kp, 1), colOf(kp, 2)), options: {} } });
  row({ id: 'wkappa', family: 'agreement-curves-survival', pack: 'psychology', answers: { ...RATER('rating'), ...N(30) }, source: 'tests/fam-4-cases.json wkappa "scores-0-to-3" (two scorers)', sheet: fromCase(wk), engine: { input: pairsOf(colOf(wk, 1).map(Number), colOf(wk, 2).map(Number)), options: {} } });
  row({ id: 'blandaltman', family: 'agreement-curves-survival', pack: 'plants', answers: { ...RATER('ht'), ...N(12) }, source: 'tests/fam-4-cases.json blandaltman "glucose-meter-against-lab" (12 mice)', sheet: fromCase(ba), engine: { input: pairsOf(colOf(ba, 1).map(Number), colOf(ba, 2).map(Number)), options: {} } });
  row({ id: 'fourpl', family: 'agreement-curves-survival', pack: 'plants', answers: PLANT_GROUPS({ o_amounts: { opt: 'amounts', fill: { 'input[data-typein=amounts]': '0.1, 0.3, 1, 3, 10, 30, 100 nM' } }, ...N(14) }), primary: { name: 'EC50', re: /\(EC50[^:]*: ([0-9.]+) \S+/, value: e => e.effect.estimate }, source: 'tests/fam-4-cases.json fourpl "rising-seven-doses" (14 wells); answers: more than one amount, the seven doses typed as a user would (the dose route, PR 1707, picks the curve from 5 or more amounts)',
    sheet: fromCase(fp), engine: { input: { dose: colOf(fp, 1).map(Number), y: colOf(fp, 2).map(Number) }, options: {} } });
  const ev = colOf(km, 3).map(v => (v === 'yes' ? 1 : 0));
  row({ id: 'kaplanmeier', family: 'agreement-curves-survival', pack: 'mice', answers: { ...BASE, o_measures: 'surv', ...given('food', 'diet'), q_aim: 'm_surv', o_amounts: 'one', o_when: 'end', ...N(42) }, source: 'tests/fam-4-cases.json kaplanmeier "remission-two-groups" (42 patients, 6-MP against placebo)',
    sheet: fromCase(km), engine: { input: { time: colOf(km, 2).map(Number), event: ev, group: colOf(km, 1) }, options: { order: km.order } } });
}
/* the three wired on 5 Dec 2026 (job wire-three, PR 1820; walk cases added by job wiring-followups): the data sets of tests/wire-three-data.mjs,
   each the data of an engine test's own reference (G7.ancova.1, REF.additive, refs-threefactor.json times[0]) */
{
  const { CASES, G7, REF, COX } = await import(pathToFileURL(path.join(TESTS, 'wire-three-data.mjs')).href);
  const sh = c => ({ cols: c.cols, labels: { cols: c.roles, sheet: c.sheet || { layout: 'long', differs: 'given', together: false } } });
  const sexes = (sex, f, m) => { const n = a => sex.filter(v => v === a).length; return { o_about: { fill: { 'input[data-f=nf]': String(n(f)), 'input[data-f=nm]': String(n(m)) } } }; };   // both sexes: how many of each
  const usual = (opt, name) => ({ o_usual: { opt, fill: { ['input[data-typein=' + opt + ']']: name } } });   // the control: "Something else (type it)", typed as the datasheet names it
  const MICE = o => ({ ...BASE, o_measures: 'bw', ...given('mixed', 'diet'), ...usual('u0', 'A'), q_aim: 'm_bw', o_amounts: { opt: 'others', fill: { 'input[data-typein=others]': 'B, C' } }, o_when: 'startend', q_course: 'last', ...o });
  row({ id: 'ancova', family: 'adjusted', pack: 'mice', answers: MICE(N(G7.args[0].y.length)), source: 'tests/wire-three-data.mjs ancovaCase (refs-2.json G7.ancova.1, R car and emmeans); engine input as engine/results/test/ancova.test.mjs (group g)',
    sheet: sh(CASES.ancova()), engine: { input: G7.args[0], options: { group: 'g' } } });
  /* additive: no longer waiting (job allow-for, 6 Dec 2026): sheet.js keeps compare: 'allow', adjusted.js names the flow's additive plans */
  row({ id: 'additive', family: 'adjusted', pack: 'mice', answers: MICE({ o_sex: 'both', q_sex: 'allow', s_runs_done: 'both', ...sexes(REF.additive.data.sex, 'F', 'M') }), source: 'tests/wire-three-data.mjs additiveCase (REF.additive of engine/results/test/ancova.test.mjs, statsmodels 0.15.0); engine input and options as that test (blocks sex and batch, start value)',
    sheet: sh(CASES.additive()), engine: { input: REF.additive.data, options: { blocks: ['sex', 'batch'], start: 'start' } } });
  const d = COX.data;
  row({ id: 'cox3', family: 'adjusted', pack: 'flies', answers: { ...BASE, o_measures: 'life', ...given('mixed', 'treatment'), ...usual('u1', COX.control), q_aim: 'm_life', o_amounts: 'one', o_when: 'end', o_sex: 'both', q_sex: 'yes', q_second: 'yes', ...sexes(d.B, 'f', 'm') },
    source: 'tests/wire-three-data.mjs cox3Case (engine/results/test/refs-threefactor.json times[0], R survival::coxph); engine input and options as engine/results/test/threefactor.test.mjs',
    details: /Hazard ratios/, sheet: sh(CASES.cox3()), engine: { input: { A: d.A, B: d.B, C: d.C, y: d.t, e: d.e }, options: { response: 'y', factor: 'A', by: ['B', 'C'], control: COX.control, eachLevel: !!COX.eachLevel, event: 'e' } } });
}

/* three questions by the engine, the cox3 route of choice.js for counts, scores and yes or no (job three-way-flow, 5 Dec 2026; wired by job dead-ends,
   families/threefactors.js, so no waiting mark): the data of
   engine/results/test/refs-threefactor.json (R MASS::glm.nb, ordinal::clm, glm; threefactor.test.mjs), as the engine test calls them */
{
  const R3 = readJson(path.join(FIX, 'refs-threefactor.json'));
  const three = (d, yName, yRole) => { const n = d.data.y.length, p = yName === 'Pain' ? 'P' : 'F';
    return { cols: [{ name: yName === 'Pain' ? 'Patient' : 'Fly', cells: ids(n, p) }, { name: 'Treatment', cells: d.data.A.slice() }, { name: 'Sex', cells: d.data.B.slice() }, { name: 'Diet', cells: d.data.C.slice() }, { name: yName, cells: d.data.y.map(String) }],
      labels: { cols: [{ role: 'id' }, { role: 'given' }, { role: 'given' }, { role: 'given' }, yRole], sheet: { layout: 'long', differs: 'given', together: false } } }; };
  const cols3 = d => ({ A: d.data.A, B: d.data.B, C: d.data.C, y: d.data.y });
  const opts3 = (d, extra = {}) => ({ response: 'y', factor: 'A', by: ['B', 'C'], control: d.control, eachLevel: !!d.eachLevel, ...extra });
  const typed = (opt, name) => ({ o_usual: { opt, fill: { ['input[data-typein=' + opt + ']']: name } } });
  const sexN = (d, f, m) => ({ o_about: { fill: { 'input[data-f=nf]': String(d.data.B.filter(v => v === f).length), 'input[data-f=nm]': String(d.data.B.filter(v => v === m).length) } } });
  const FLY3 = (m, d) => ({ ...BASE, o_measures: m, ...given('mixed', 'treatment'), ...typed('u1', d.control), q_aim: 'm_' + m, o_amounts: 'one', o_when: 'end', o_sex: 'both', q_sex: 'yes', q_second: 'yes', ...sexN(d, 'f', 'm') });
  const nb = R3.counts[0], ord = R3.scores[0], bin = R3.yesno[0];
  row({ id: 'nbthreeway', details: /Rate ratios/, primary: { name: 'rate ratio in the first combination (the engine withholds every P)', re: /\(above 1: more\) was ([0-9.]+) in/, value: e => e.effect.contrasts[0].estimate }, family: 'three-factor', pack: 'flies', answers: FLY3('eggs', nb), source: 'engine/results/test/refs-threefactor.json counts[0] (R MASS::glm.nb), no exposure column; engine call as threefactor.test.mjs',
    sheet: three(nb, 'Eggs laid', { role: 'measure', sort: 'number' }), engine: { input: cols3(nb), options: opts3(nb) } });
  row({ id: 'ordinal3', details: /Cumulative odds ratios/, family: 'three-factor', pack: 'medicine', answers: { ...BASE, o_measures: 'pain', ...given('dose', 'treatment'), ...typed('u2', ord.control), q_aim: 'm_pain', o_amounts: 'one', o_when: 'end', o_sex: 'both', q_sex: 'yes', q_second: 'yes', ...sexN(ord, 'f', 'm') },
    source: 'engine/results/test/refs-threefactor.json scores[0] (R ordinal::clm, levels none to severe); engine call as threefactor.test.mjs',
    /* the scores typed as 0 to 3 (none to severe, in that order): the sheet keeps no order for scores typed as words (sheet.js cleanLabels drops
       `order` on save; found by job dead-ends, 5 Dec 2026), and the engine orders numbers itself, so the model and its numbers are the same */
    sheet: (s => { s.cols[4].cells = ord.data.y.map(v => String(ord.scoreLevels.indexOf(v))); return s; })(three(ord, 'Pain', { role: 'measure', sort: 'score' })), engine: { input: cols3(ord), options: opts3(ord, { levels: ord.scoreLevels }) } });
  row({ id: 'logit3', details: /Odds ratios/, family: 'three-factor', pack: 'flies', answers: FLY3('climb', bin), source: 'engine/results/test/refs-threefactor.json yesno[0] (R glm binomial); engine call as threefactor.test.mjs',
    sheet: (s => { s.cols[4].cells = bin.data.y.map(v => (v ? 'yes' : 'no')); return s; })(three(bin, 'Climbed', { role: 'measure', sort: 'yesno' })), engine: { input: cols3(bin), options: opts3(bin) } });
}

/* two questions by the engine (choice.js: sex asked, no second thing; job dead-ends, 5 Dec 2026, families/factormodels.js): the same data sets
   without the third column (Diet), the engine called as the hand-over calls it (factor and one `by`) */
{
  const R3 = readJson(path.join(FIX, 'refs-threefactor.json'));
  const two = (d, yName, yRole, y) => { const n = d.data.y.length;
    return { cols: [{ name: 'Subject', cells: ids(n, 'S') }, { name: 'Treatment', cells: d.data.A.slice() }, { name: 'Sex', cells: d.data.B.slice() }, { name: yName, cells: y || d.data.y.map(String) }],
      labels: { cols: [{ role: 'id' }, { role: 'given' }, { role: 'given' }, yRole], sheet: { layout: 'long', differs: 'given', together: false } } }; };
  const cols2 = (d, y) => ({ A: d.data.A, B: d.data.B, y: y || d.data.y });
  const opts2 = (d, extra = {}) => ({ response: 'y', factor: 'A', by: 'B', control: d.control, ...extra });
  const typed = (opt, name) => ({ o_usual: { opt, fill: { ['input[data-typein=' + opt + ']']: name } } });
  const sexN = (d, f, m) => ({ o_about: { fill: { 'input[data-f=nf]': String(d.data.B.filter(v => v === f).length), 'input[data-f=nm]': String(d.data.B.filter(v => v === m).length) } } });
  const FLY2 = (m, d) => ({ ...BASE, o_measures: m, ...given('mixed', 'treatment'), ...typed('u1', d.control), q_aim: 'm_' + m, o_amounts: 'one', o_when: 'end', o_sex: 'both', q_sex: 'yes', q_second: 'no', ...sexN(d, 'f', 'm') });
  const nb = R3.counts[0], ord = R3.scores[0], bin = R3.yesno[0], codes = ord.data.y.map(v => ord.scoreLevels.indexOf(v));
  row({ id: 'nbtwoway', details: /Rate ratios/, primary: { name: 'rate ratio at the first level (the engine withholds every P)', re: /\(above 1: more\) was ([0-9.]+) in/, value: e => e.effect.contrasts[0].estimate }, family: 'two-factor', pack: 'flies', answers: FLY2('eggs', nb),
    source: 'engine/results/test/refs-threefactor.json counts[0] without Diet; engine call as the hand-over makes it', sheet: two(nb, 'Eggs laid', { role: 'measure', sort: 'count' }), engine: { input: cols2(nb), options: opts2(nb) } });
  row({ id: 'ordinal2', details: /Cumulative odds ratios/, family: 'two-factor', pack: 'medicine', answers: { ...BASE, o_measures: 'pain', ...given('dose', 'treatment'), ...typed('u2', ord.control), q_aim: 'm_pain', o_amounts: 'one', o_when: 'end', o_sex: 'both', q_sex: 'yes', q_second: 'no', ...sexN(ord, 'f', 'm') },
    source: 'engine/results/test/refs-threefactor.json scores[0] without Diet, the scores typed 0 to 3 (none to severe); engine call as the hand-over makes it',
    sheet: two(ord, 'Pain', { role: 'measure', sort: 'score' }, codes.map(String)), engine: { input: cols2(ord, codes), options: opts2(ord) } });
  row({ id: 'logit2', details: /Odds ratios/, family: 'two-factor', pack: 'flies', answers: FLY2('climb', bin), source: 'engine/results/test/refs-threefactor.json yesno[0] without Diet; engine call as the hand-over makes it',
    sheet: two(bin, 'Climbed', { role: 'measure', sort: 'yesno' }, bin.data.y.map(v => (v ? 'yes' : 'no'))), engine: { input: cols2(bin), options: opts2(bin) } });
}

/* survival extras (job survival extras, 5 Dec 2026, families/survivalextra.js): coxinteraction from the sex route of choice.js (a time, sex asked,
   no second thing: "F8, by the engine"), the data of refs-threefactor.json times[0] without Diet (independent reference
   tests/refs-survextra/refs-coxinteraction.json, statsmodels PHReg); engine call as the hand-over makes it */
{
  const d = readJson(path.join(FIX, 'refs-threefactor.json')).times[0].data, n = d.t.length;
  const sexN = { o_about: { fill: { 'input[data-f=nf]': String(d.B.filter(v => v === 'f').length), 'input[data-f=nm]': String(d.B.filter(v => v === 'm').length) } } };
  row({ id: 'coxinteraction', details: /Ratio of hazard ratios/, family: 'survival-extras', pack: 'flies',
    answers: { ...BASE, o_measures: 'life', ...given('mixed', 'treatment'), o_usual: { opt: 'u1', fill: { 'input[data-typein=u1]': 'ctl' } }, q_aim: 'm_life', o_amounts: 'one', o_when: 'end', o_sex: 'both', q_sex: 'yes', q_second: 'no', ...sexN },
    source: 'engine/results/test/refs-threefactor.json times[0] without Diet; reference tests/refs-survextra/refs-coxinteraction.json (statsmodels 0.15.0 PHReg, Efron, profile limits)',
    sheet: { cols: [{ name: 'Fly', cells: ids(n, 'F') }, { name: 'Treatment', cells: d.A.slice() }, { name: 'Sex', cells: d.B.slice() }, { name: 'Survival (days)', cells: d.t.map(String) }, { name: 'Died', cells: d.e.map(v => (v ? 'yes' : 'no')) }],
      labels: { cols: [{ role: 'id' }, { role: 'given' }, { role: 'given' }, { role: 'measure', sort: 'time', unit: 'days' }, { role: 'event', sort: 'yesno' }], sheet: { layout: 'long', differs: 'given', together: false } } },
    engine: { input: { time: d.t, event: d.e, treatment: d.A, within: d.B }, options: { treatmentLevels: ['ctl', 'trt'], withinLevels: ['f', 'm'] } } });
}

/* icluster (job allow-for, 6 Dec 2026; QUESTIONS.md 6 Dec, A): a named line against its control, flies sharing vials checked once a day; the R reference
   case daily_20vials of engine/results/test/refs-icluster.json (refs-icluster-cr2-r.json, clubSandwich); a fly still alive has "Found dead" empty with
   the reason "Still alive at the end" */
{
  const { icCase, IC } = await import(pathToFileURL(path.join(TESTS, 'wire-icluster-data.mjs')).href);
  const c = icCase(), n = c.cols[0].cells.length;
  row({ id: 'icluster', details: /Effect sizes/, family: 'survival-extras', pack: 'flies',
    answers: { ...BASE, o_together: 'together', o_per_holder: { num: 10 }, o_measures: 'life', ...given('mixed', 'food'), o_usual: { opt: 'u1', fill: { 'input[data-typein=u1]': 'std' } }, q_aim: 'm_life', o_amounts: 'one',
      o_line: ['l0', 'l3'], o_line_name: { fill: { '#t-in': 'mut' } }, q_line: 'yes', o_reach: 'shared', o_when_event: 'daily', o_sex: 'male', o_mated: 'mated', ...N(n) },
    source: 'tests/wire-icluster-data.mjs (engine/results/test/refs-icluster.json daily_20vials; R clubSandwich refs-icluster-cr2-r.json)',
    sheet: { cols: c.cols, labels: { cols: c.roles, sheet: c.sheet } }, engine: { input: IC.data, options: { withinLevels: ['wt', 'mut'], treatmentLevels: ['std', 'yeast'] } } });
}
/* the five that compare the groups inside each stratum (job allow-for, 6 Dec 2026): the chooser names each when the flow says to take a repeat of
   the experiment into account ("Repeated, with and without ... in every repeat"); the column taken into account is labelled compare: 'allow' (the
   panel's C31); the data of tests/wire-strata-data.mjs, each an engine test's own reference */
{
  const { CASES: SC } = await import(pathToFileURL(path.join(TESTS, 'wire-strata-data.mjs')).href);
  const sh = c => ({ cols: c.cols, labels: { cols: c.roles, sheet: { layout: 'long', differs: 'given', together: false } } });
  const strataOf = (c, f = v => v) => { const g = c.cols[1].cells, k = c.cols[2].cells, y = c.cols[3].cells, keys = [...new Set(k)];
    return keys.map(key => ({ key, groups: c.order.map(name => ({ name, values: y.filter((_, i) => g[i] === name && k[i] === key).map(f) })) })); };
  const REP = { s_runs_done: 'both' };
  const cm = SC.cmh(), gc = SC.gcmh(), v2 = SC.vanelteren(), v3 = SC.vanelteren3(), sl = SC.stratlogrank();
  row({ id: 'cmh', family: 'strata', pack: 'plants', answers: { ...BASE, o_measures: 'surv', ...given('feed', 'fertiliser'), q_aim: 'm_surv', o_amounts: 'one', o_when: 'end', ...REP, ...N(cm.cols[0].cells.length) },
    source: 'tests/wire-strata-data.mjs cmhCase (engine/results/test/tables.test.mjs REF.cmh: R mantelhaen.test, statsmodels)', sheet: sh(cm), engine: { input: strataOf(cm), options: {} } });
  row({ id: 'gcmh', family: 'strata', pack: 'psychology', answers: { ...BASE, o_measures: 'choice', ...given('cond', 'condition'), q_aim: 'm_choice', o_amounts: 'others', o_when: 'end', ...REP, ...N(gc.cols[0].cells.length) },
    source: 'tests/wire-strata-data.mjs gcmhCase (tables.test.mjs REF.gcmh: R mantelhaen.test, 3 x 3 x 3)', sheet: sh(gc), engine: { input: strataOf(gc), options: {} },
    engineExtra: [{ name: 'Ba', test: 'cmh', input: strataOf(gc).map(t => ({ key: t.key, groups: [t.groups[0], t.groups[1]].map(g => ({ name: g.name, values: g.values.map(v => (v === 'a' ? 'yes' : 'no')) })) })) }] });
  row({ id: 'vanelteren', family: 'strata', pack: 'psychology', answers: PSY_GROUPS('rating', { o_amounts: 'one', ...REP, ...N(v2.cols[0].cells.length) }),
    source: 'tests/wire-strata-data.mjs vanelteren (tables.test.mjs REF.vanelteren strata2; refs-vanelteren-py.json)', sheet: sh(v2), engine: { input: strataOf(v2, Number), options: {} } });
  row({ id: 'vanelteren3', family: 'strata', pack: 'psychology', answers: PSY_GROUPS('rating', { o_amounts: 'others', ...REP, ...N(v3.cols[0].cells.length) }),
    source: 'tests/wire-strata-data.mjs vanelteren3 (tables.test.mjs REF.vanelteren strata3)', sheet: sh(v3), engine: { input: strataOf(v3, Number), options: {} },
    engineExtra: [{ name: 'B', test: 'vanelteren', input: strataOf(v3, Number).map(t => ({ key: t.key, groups: [t.groups[0], t.groups[1]] })) }] });
  row({ id: 'stratlogrank', family: 'survival', pack: 'mice', answers: { ...BASE, o_measures: 'surv', ...given('food', 'diet'), q_aim: 'm_surv', o_amounts: 'one', o_when: 'end', ...REP, ...N(sl.cols[0].cells.length) },
    source: 'tests/wire-strata-data.mjs stratlogrankCase (the fly infection example of engine/results/test/survival.test.mjs: R survdiff with strata, coxph)', sheet: sh(sl),
    engine: { input: { time: sl.cols[3].cells.map(Number), event: sl.cols[4].cells.map(v => (v === 'yes' ? 1 : 0)), group: sl.cols[1].cells, strata: sl.cols[2].cells }, options: { order: sl.order } } });
}
/* vialfrailty from choice.js "C38 (times, shared holders)": flies kept 8 to a vial, what is given reaching the whole vial, nothing else asked; the data of
   engine/results/test/refs-holderscore.json "plain" (R 4.3.3, the holder-level score t test: lm on holder means of coxph martingale residuals) */
{
  const h = readJson(path.join(FIX, 'refs-holderscore.json')).plain.data, n = h.time.length, g = h.x.map(v => (v ? 'infected' : 'sham'));
  row({ id: 'vialfrailty', details: /Effect sizes/, family: 'survival-extras', pack: 'flies',
    answers: { ...BASE, o_together: 'together', o_per_holder: { num: 8 }, o_measures: 'life', ...given('mixed', 'treatment'), o_usual: { opt: 'u1', fill: { 'input[data-typein=u1]': 'sham' } }, q_aim: 'm_life', o_amounts: 'one', o_when: 'end', o_sex: 'male', o_mated: 'mated', ...N(n) },
    source: 'engine/results/test/refs-holderscore.json plain (R 4.3.3 holder-level score t test); engine call as the hand-over makes it',
    sheet: { cols: [{ name: 'Fly', cells: ids(n, 'F') }, { name: 'Vial', cells: h.cluster.map(v => 'V' + v) }, { name: 'Treatment', cells: g }, { name: 'Survival (hours)', cells: h.time.map(String) }, { name: 'Died', cells: h.event.map(v => (v ? 'yes' : 'no')) }],
      labels: { cols: [{ role: 'id' }, { role: 'holder' }, { role: 'given' }, { role: 'measure', sort: 'time', unit: 'hours' }, { role: 'event', sort: 'yesno' }], sheet: { layout: 'long', differs: 'given', together: true } } },
    engine: { input: { time: h.time, event: h.event, group: g, cluster: h.cluster.map(v => 'V' + v) }, options: { order: ['sham', 'infected'] } } });
}

/* clusteredcat from choice.js "C38 (categories, shared holders)": a category typed in, flies kept in vials, what is given reaching the whole vial;
   the data of engine/results/test/refs-clusteredcat-between.json two-groups-4cat (R 4.3.3 nnet, clubSandwich CR2) */
{
  const c = readJson(path.join(FIX, 'refs-clusteredcat-between.json')).cases.find(q => q.id === 'two-groups-4cat'), d = c.data, n = d.y.length;
  row({ id: 'clusteredcat', details: /Effect sizes/, family: 'survival-extras', pack: 'flies',
    answers: { ...BASE, o_together: 'together', o_per_holder: { num: 9 }, o_measures: { fill: { 'input[data-typed="1"]': 'Wing shape' } }, o_kind: 'category', ...given('mixed', 'treatment'), o_usual: { opt: 'u1', fill: { 'input[data-typein=u1]': 'ctrl' } }, q_aim: 'm_*', o_amounts: 'one', o_when: 'end', o_sex: 'male', ...N(n) },
    source: 'engine/results/test/refs-clusteredcat-between.json two-groups-4cat (R 4.3.3 nnet, sandwich, clubSandwich CR2); engine call as the hand-over makes it',
    sheet: { cols: [{ name: 'Fly', cells: ids(n, 'F') }, { name: 'Vial', cells: d.holder.map(String) }, { name: 'Treatment', cells: d.g.slice() }, { name: 'Wing shape', cells: d.y.slice() }],
      labels: { cols: [{ role: 'id' }, { role: 'holder' }, { role: 'given' }, { role: 'measure', sort: 'category' }], sheet: { layout: 'long', differs: 'given', together: true } } },
    engine: { input: { group: d.g, holder: d.holder.map(String), outcome: d.y }, options: { group: 'group', holder: 'holder', outcome: 'outcome', control: 'ctrl' } } });
}

/* catslope from choice.js "C40 for a category (category over time)": a category typed in, read every week, how fast it changes asked; the data of
   engine/results/test/refs-catslope.json two-groups-3cat (R 4.3.3 nnet, clubSandwich CR2), 18 mice read in weeks 0 to 3 */
{
  const c = readJson(path.join(FIX, 'refs-catslope.json')).cases.find(q => q.id === 'two-groups-3cat'), d = c.data, n = d.y.length;
  row({ id: 'catslope', details: /Effect sizes/, family: 'survival-extras', pack: 'mice',
    answers: { ...BASE, o_measures: { fill: { 'input[data-typed="1"]': 'Coat' } }, o_kind: 'category', ...given('mixed', 'diet'), o_usual: { opt: 'u0', fill: { 'input[data-typein=u0]': 'A' } }, q_aim: 'm_*', o_amounts: 'one', o_when: 'weekly', q_course: 'speed', o_sex: 'male', ...N(new Set(d.id).size) },
    source: 'engine/results/test/refs-catslope.json two-groups-3cat (R 4.3.3 nnet, sandwich, clubSandwich CR2); engine call as the hand-over makes it',
    sheet: { cols: [{ name: 'Mouse', cells: d.id.slice() }, { name: 'Diet', cells: d.g.slice() }, { name: 'Week', cells: d.t.map(String) }, { name: 'Coat', cells: d.y.slice() }],
      labels: { cols: [{ role: 'id' }, { role: 'given' }, { role: 'date' }, { role: 'measure', sort: 'category' }], sheet: { layout: 'long', differs: 'given', together: false } } },
    engine: { input: { group: d.g, time: d.t, outcome: d.y, subject: d.id }, options: { group: 'group', time: 'time', outcome: 'outcome', subject: 'subject', control: 'A' } } });
}

/* ---- crossover set (job dead-ends, crossover builder, 5 Dec 2026; families/crossover.js): each one had every condition in turn; the data and
   reference numbers of engine/results/test/paired.test.mjs (its REF: statsmodels OLS and SciPy), laid out by tests/crossover-cases.mjs (shared with
   tests/wire-crossover.test.mjs); the engine call from the sheet by hand (engineOf), never through the hand-over ---- */
{
  const XC = await import(pathToFileURL(path.join(TESTS, 'crossover-cases.mjs')).href);
  const sheetOf = c => ({ cols: c.cols, labels: { cols: c.roles, sheet: { layout: 'long', differs: 'given', together: false } } });
  const TURN = (m, o = {}) => PSY_GROUPS(m, { o_amounts: 'one', o_cross: 'both', ...o });
  const SRC = 'engine/results/test/paired.test.mjs REF.';
  const xr = (id, answers, c, src) => row({ id, family: 'crossover', pack: answers.pack || 'psychology', answers, source: SRC + src, sheet: sheetOf(c), engine: XC.engineOf(c) });
  xr('xover', TURN('total', N(11)), XC.xoverCase('xover'), 'xover (statsmodels OLS with unit, period and treatment), measured scale');
  xr('logxover', TURN('total', { ...LOG, ...N(11) }), XC.xoverCase('logxover'), 'xover (statsmodels OLS on log values)');
  xr('xoverrank', TURN('rating', N(11)), XC.rankCase(), 'xoverrank (SciPy permutation test on the period differences)');
  row({ id: 'mainlandgart', family: 'crossover', pack: 'sports', answers: { ...BASE, o_measures: 'skill', o_kind: 'yesno', ...given('prog', 'programme'), q_aim: 'm_skill', o_amounts: 'one', o_cross: 'both', ...N(26) },
    source: SRC + 'mainland (SciPy Fisher on the changed answers)', sheet: sheetOf(XC.mgCase()), engine: XC.engineOf(XC.mgCase()) });
  xr('crossover3', TURN('total', { o_amounts: 'others', ...N(12) }), XC.c3Case(), 'crossover3 (statsmodels OLS with unit, period and condition)');
  /* the time to an event that can happen again, each player timed under both programmes (sports pack: tools/session-tester/test/sports-again-yes.json) */
  const tc = XC.timeCase();
  row({ id: 'crossovertime', details: /Hazard ratios/, family: 'crossovertime', pack: 'sports', answers: { ...BASE, o_measures: 'skill', o_kind: 'time', ...given('prog', 'programme'), q_aim: 'm_skill', o_amounts: 'one', o_cross: 'both', o_again: 'yes', ...N(30) },
    source: 'engine/results/test/refs-survival3.json two (R survival coxph, strata by subject)', sheet: sheetOf(tc), engine: XC.timeEngine() });
  /* splitsex: pupils in classes, both sexes in a class, the teaching given to whole classes (education pack: housing always, sexes not apart) */
  const sc = XC.splitCase();
  row({ id: 'splitsex', family: 'splitsex', pack: 'education', answers: { g_data: 'collected', o_length_done: { num: 7 }, o_per_holder: { num: 5 }, o_measures: 'test', ...given('teach', 'teaching'),
    o_usual: 'u0', o_reach: 'shared', q_aim: 'm_test', o_amounts: 'one', o_when: 'end', o_sex: 'both', q_sex: 'yes', q_second: 'no', o_about: { fill: { 'input[data-f=nf]': String(sc.cols[3].cells.filter(v => v === 'F').length), 'input[data-f=nm]': String(sc.cols[3].cells.filter(v => v === 'M').length) } } },
    source: 'engine/results/test/refs-groups.json splitsex (independent Welch reference on the class values)', sheet: { cols: sc.cols, labels: { cols: sc.roles, sheet: sc.sheet } }, engine: XC.splitEngine() });
}

/* a second number from the sentence, per test, where the page prints it plainly: [name, regex on the Result page, the engine's number] */
const SP = '[\\s\u00a0]*=[\\s\u00a0]*([−-]?[0-9.]+)';
const EXTRA = {
  pearson: [{ name: 'correlation r', re: new RegExp('\\br' + SP), value: e => e.effect.estimate }],
  spearman: [{ name: 'correlation rho', re: new RegExp('ρ' + SP), value: e => e.effect.estimate }],
  kappa: [{ name: 'kappa', re: new RegExp('κ' + SP), value: e => e.effect.estimate }],
  wkappa: [{ name: 'weighted kappa', re: new RegExp('κ' + SP), value: e => e.effect.estimate }],
  binomial: [{ name: 'proportion yes (per cent)', re: /([0-9.]+)% \(95% CI/, value: e => e.proportion.estimate * 100 }, { name: 'CI lower end (per cent)', re: /CI ([0-9.]+)% to/, value: e => e.proportion.ci[0] * 100 },
    { name: 'CI upper end (per cent)', re: /% to ([0-9.]+)%\)?;/, value: e => e.proportion.ci[1] * 100 }],
  catslope: [{ name: 'ratio per week, k3 against k1', re: /; k3 ([0-9.]+) \(95%/, value: e => e.effect.contrasts[1].estimate }],
  clusteredcat: [{ name: 'relative risk ratio, c against a', re: /; c ([0-9.]+) \(95%/, value: e => e.effect.contrasts[1].estimate }],
  icluster: [{ name: 'ratio of hazard ratios', re: /ratio of hazard ratios ([0-9.]+) \(95%/, value: e => e.effect.estimate }],
  gcmh: [{ name: 'Mantel-Haenszel odds ratio of a, B against A', re: /against A \(95% CIs not adjusted\): B, a ([0-9.]+) \(/, value: e => e.extra.Ba.effect.estimate }],
  vanelteren3: [{ name: 'probability of a higher value, B against A', re: /than in A \(95% CIs not adjusted\): B ([0-9.]+) \(/, value: e => e.extra.B.effect.estimate }],
  cmh: [{ name: 'Mantel-Haenszel odds ratio', re: /odds ratio Treated against Control ([0-9.]+),/, value: e => e.effect.estimate }],
  vanelteren: [{ name: 'probability of a higher value', re: /probability of a higher value in B ([0-9.]+),/, value: e => e.effect.estimate }],
  stratlogrank: [{ name: 'stratified hazard ratio', re: /against w1118: ([0-9.]+) \(95%/, value: e => e.effect.estimate }],
  vialfrailty: [{ name: 'hazard ratio', re: /infected against sham ([0-9.]+) \(95%/, value: e => e.effect.estimate }],
  coxinteraction: [{ name: 'ratio of hazard ratios', re: /ratio of hazard ratios ([0-9.]+) \(95%/, value: e => e.effect.estimate }],
  cox3: [{ name: 'LR chi-square of the three-way term', re: /×\s[^:\n]+\s×\s[^:\n]+:\sLR\sχ²\(1\)\s=\s([0-9.]+)/, value: e => e.test.rows[0].value }],
};
for (const w of ROWS) w.extra = EXTRA[w.id] || [];

/* ====================================================================================================================
   Phase 1: the engine calls, made and saved BEFORE the page is opened (rule 14)
   ==================================================================================================================== */
const engineOf = {};
async function phaseEngine(rows) {
  const { load } = await import(pathToFileURL(path.join(ENGINE, 'results', 'index.mjs')).href);
  const A = await load();
  for (const w of rows) {
    let res;
    try { res = A[w.id](w.engine.input, w.engine.options); } catch (e) { res = { ok: false, reason: 'threw', detail: String(e && e.message || e) }; }
    /* a row's engineExtra: further engine calls on the same data (each group against the first, where the test itself gives no single effect),
       made here before the page too; their results ride on the saved record as res.extra[name] */
    if (res && w.engineExtra) { res.extra = {}; for (const x of w.engineExtra) { try { res.extra[x.name] = A[x.test](x.input, x.options || {}); } catch (e) { res.extra[x.name] = { ok: false, reason: 'threw' }; } } }
    engineOf[w.id] = res;
    fs.writeFileSync(path.join(OUT, 'engine-' + w.id + '.json'), JSON.stringify({ id: w.id, savedBeforePageOpened: true, source: w.source, options: w.engine.options, input: w.engine.input, result: res }, null, 1));
  }
}

/* ====================================================================================================================
   Phase 2: one walk per test
   ==================================================================================================================== */
const STEPS = ['result', 'sentence', 'table', 'figure', 'details', 'report', 'a4', 'word'];
const MAXPNG = 400 * 1024;
const fmtNum = s => String(s).replace(/−/g, '-');
const SUP = { '⁰': '0', '¹': '1', '²': '2', '³': '3', '⁴': '4', '⁵': '5', '⁶': '6', '⁷': '7', '⁸': '8', '⁹': '9', '⁻': '-', '−': '-' };
const normSci = s => String(s).replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹⁻−]/g, c => SUP[c]).replace(/\s+/g, '');
// a number as the page prints it: "0.093", "< 0.001" or "1.3 × 10⁻⁵" (given back as the plain decimal it stands for, to the digits shown)
const NUM = '([0-9]*\\.?[0-9]+)(?:\\s*×\\s*10\\s*([⁻−-]?[⁰¹²³⁴⁵⁶⁷⁸⁹]+|[−-]?\\d+))?';
const plain = (mant, exp) => { if (!exp) return mant; const e = Number(normSci(exp)), dp = (mant.split('.')[1] || '').length; return (Number(mant) * 10 ** e).toFixed(Math.max(0, dp - e)); };
const firstP = text => { const m = String(text).match(new RegExp('\\bP\\s*([=<])\\s*' + NUM)); return m ? { shown: (m[1] === '<' ? '< ' : '') + plain(m[2], m[3]), op: m[1], raw: m[0] } : null; };
// the P that follows the test statistic in a sentence ("F(2, 17.92) = 7.17, P = 0.0052"), else the first P
const headlineP = text => { const m = String(text).match(new RegExp('(?:\\b(?:t|F|U|V|H|Q|S|z|χ²)\\s*(?:\\([^)]*\\))?\\s*=\\s*[−-]?[0-9.]+,?\\s*(?:two-sided\\s*)?)P\\s*([=<])\\s*' + NUM)); return m ? { shown: (m[1] === '<' ? '< ' : '') + plain(m[2], m[3]), op: m[1], raw: m[0] } : firstP(text); };
// every P value a text gives, in its context: "P = 0.093", "P < 0.0001", "P (Holm) = ..." and a table column whose header ends in P
function pTokens(text) {
  const out = [], t = String(text);
  for (const m of t.matchAll(new RegExp('\\bP(?:\\s*\\([^)]*\\))?\\s*([=<])\\s*' + NUM, 'g'))) out.push({ raw: m[0], num: m[0].replace(/^[^=<]*[=<]\s*/, ''), mant: m[2], exp: m[3] || '', op: m[1], shown: plain(m[2], m[3]) });
  const lines = t.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const cells = lines[i].split('\t');
    if (cells.length > 1 && /(^|[, ])P( \([^)]*\))?$/.test(cells[cells.length - 1].trim())) {
      for (let j = i + 1; j < lines.length; j++) {
        const c = lines[j].split('\t'), v = c[c.length - 1].trim(), m = v.match(new RegExp('^([<=]\\s*)?' + NUM + '$'));
        if (c.length > 1 && m) out.push({ raw: v, num: v.replace(/^[<=]\s*/, ''), mant: m[2], exp: m[3] || '', op: m[1] && m[1].trim() === '<' ? '<' : '=', shown: plain(m[2], m[3]) }); else break;
      }
    }
  }
  return out;
}
const agreesP = (tok, v) => { if (typeof v !== 'number' || !Number.isFinite(v)) return false; const x = Number(tok.shown), dp = (tok.shown.split('.')[1] || '').length; return tok.op === '<' ? v < x : Math.abs(x - v) <= 0.5 * 10 ** -dp * (1 + 1e-9); };
// every P-like number of an engine result (keys p, pHolm, pAdjusted ...)
function engineLeaves(o, out = []) { if (o && typeof o === 'object') for (const [k, v] of Object.entries(o)) { if (typeof v === 'number' && /^p([A-Z_]|$)/.test(k) && v >= 0 && v <= 1) out.push(v); else if (v && typeof v === 'object') engineLeaves(v, out); } return out; }
// the headline test of an engine result: test.p, or for a table of terms (two-way, mixed) the interaction row
function headline(eng) {
  if (eng && !eng.test && eng.main && eng.main.test) eng = eng.main;   /* splitsex keeps its test under main (the Welch test on the holder values) */
  if (!eng || !eng.test) return null;
  if (typeof eng.test.p === 'number') return { p: eng.test.p, statistic: eng.test.statistic, value: eng.test.value, method: eng.test.method };
  const rows = eng.test.rows || [], r0 = rows.find(x => /:|interaction/i.test(String(x.term))) || rows[0];
  return r0 ? { p: r0.p, statistic: 'F', value: r0.F, method: 'type_3_' + r0.term } : null;
}
// the report's P: a P of its context that agrees with the engine's headline P, else with any other P the engine gives (the pairs)
function reportToken(text, eng) {
  const toks = pTokens(text), h = headline(eng), all = engineLeaves(eng);
  const agree = toks.filter(k => (h && agreesP(k, h.p)) || all.some(v => agreesP(k, v)));
  return agree.length ? Object.assign({}, agree[0], { all: agree }) : null;
}
// a text holds the P value if it holds its number (as a whole number, not inside a longer one)
const holds = (doc, tok) => { const d = normSci(doc), n = normSci(tok.num || tok.raw); let i = d.indexOf(n); while (i >= 0) { const before = d[i - 1] || '', after = d[i + n.length] || ''; if (!/[0-9.]/.test(before) && !/[0-9]/.test(after)) return true; i = d.indexOf(n, i + 1); } if (!tok.exp && /^[0-9.]+$/.test(n) && new RegExp('(^|[^0-9.])' + n.replace(/[.]/g, '\\.') + '(?![0-9])').test(String(doc))) return true; return !!tok.exp && d.includes(tok.mant + '×10'); };
// the test statistic as the page prints it, per engine statistic (page text -> the number as shown)
const STAT_RE = {
  t: /\bt\(\s*[0-9.]+\s*\)\s*=\s*([−-]?[0-9.]+)/, F: /\bF\(\s*[0-9.]+(?:,\s*[0-9.]+)?\s*\)\s*=\s*([−-]?[0-9.]+)/, U: /\bU\s*=\s*([−-]?[0-9.]+)/, H: /\bH\s*(?:\([^)]*\))?\s*=\s*([−-]?[0-9.]+)/,
  chi2: /χ²\s*(?:\([^)]*\))?\s*=\s*([−-]?[0-9.]+)/, V: /\bV\s*=\s*([−-]?[0-9.]+)/,
  chi_squared: /χ²\s*(?:\([^)]*\))?\s*=\s*([−-]?[0-9.]+)/, Q: /\bQ\s*\([^)]*\)\s*=\s*([−-]?[0-9.]+)/, z: /\bz\s*=\s*([−-]?[0-9.]+)/, S: /\bS\s*=\s*([−-]?[0-9.]+)/,
};

function pageStatistic(row, eng, sentence) {
  const hd = headline(eng), st = hd && hd.statistic, re = row.stat || STAT_RE[st];
  if (!re || !hd || typeof hd.value !== 'number') return null;
  const m = String(sentence).match(re);
  return m ? { name: 'test statistic ' + st, page: fmtNum(m[1]), engine: hd.value } : { name: 'test statistic ' + st, page: '(not found on the Result page)', engine: hd.value };
}

async function walk(browser, row) {
  const eng = engineOf[row.id];
  const R = { id: row.id, family: row.family, pack: row.pack, answers: row.answers, source: row.source, lastStep: 'none', message: '', steps: {}, evidence: {}, pageText: {}, numbers: [], seal: null,
    chooser: null, engineFile: 'engine-' + row.id + '.json', wordFile: null, pageErrors: [], notes: [] };
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 }, deviceScaleFactor: Number(process.env.WALK_SCALE) || 1, acceptDownloads: true });
  const p = await ctx.newPage();
  p.setDefaultTimeout(30000);
  p.on('dialog', d => d.accept());
  p.on('pageerror', e => R.pageErrors.push(String(e)));
  let nshot = 0, step = 'start';
  const shot = async (name, stepKey, o = {}) => {
    const f = row.id + '-' + String(++nshot).padStart(2, '0') + '-' + name + '.png', fp = path.join(OUT, f);
    const target = o.el ? p.locator(o.el).first() : p;
    const take = full => (o.el ? target.screenshot({ path: fp }) : p.screenshot({ path: fp, fullPage: full }));
    await take(!!o.full);
    if (fs.statSync(fp).size > MAXPNG && o.full && !o.el) { await take(false); R.notes.push(f + ': full-page picture over 400 kB, the first 900 px kept'); }
    if (fs.statSync(fp).size > MAXPNG) R.notes.push(f + ': picture over 400 kB (' + fs.statSync(fp).size + ' bytes)');
    (R.evidence[stepKey || name] ||= []).push(f);
    return f;
  };
  const text = (sel) => p.evaluate(s => { const e = document.querySelector(s); return e ? e.innerText : ''; }, sel);
  const screen = () => p.evaluate(() => {
    const vis = e => !!(e && (e.offsetWidth || e.offsetHeight)), main = document.querySelector('#questions #main'), T = window.TrialPlayer;
    if (vis(document.querySelector('#questions #qf-pack'))) return { id: 'pack' };
    if (!main || !vis(main) || document.getElementById('questions').hidden) return { id: null };
    const fl = T.flow(), at = T.state().at;
    return { id: fl[at], last: fl[at + 1] === 'end', opts: [...main.querySelectorAll('.ans')].map(e => e.dataset.opt).filter(Boolean), num: !!main.querySelector('#n-in'), typein: [...main.querySelectorAll('input')].map(e => e.getAttribute('data-typein') || e.id || e.getAttribute('data-f')).filter(Boolean) };
  });
  const fail = (st, msg) => { R.steps[st] = 'FAIL'; R.message = R.message || msg; };
  let switched = null;
  try {
    /* 1. the datasheet, planted in the project as the binomial trial did (title row, labels of the right panel) */
    step = 'datasheet';
    await p.addInitScript(() => { window.TALLY_START_DASHBOARD = true; });   /* the walk plants its own project: start where Tally used to, without the Start window (job ux-clean-launch) */
    await p.goto(pathToFileURL(PAGE_FILE).href);
    const sheet = row.sheet, csv = csvOf(sheet.cols);
    await p.evaluate(([csv, labels, names, title, pack]) => {
      const P = window.TallyProjects, x = P.addProject(title, null);
      /* the row's field pack, set as a link with field= sets it (panel.js): the field is no longer asked on screen (job stats-first-ui, 8 Dec 2026) */
      if (pack) try { localStorage.setItem('tally.questions.v1.p.' + x.id, JSON.stringify({ visits: [], pack, at: 1 })); } catch { /* no storage */ }
      x.title = title;
      x.sheet = { csv, meta: { cols: names.map(n => { const u = /\(([^)]*)\)\s*$/.exec(n); return u ? { unit: u[1] } : {}; }), marks: {}, labels } };   // a unit in brackets after the name is the column's unit, as tests/fam-4-page.test.mjs sets it
      P.save(); window.TallyShell.openProject(x.id, 'data');
    }, [csv, sheet.labels, sheet.cols.map(c => c.name), 'Walk 33: ' + row.id, row.pack || null]);
    await p.waitForTimeout(300);
    R.pageText.datasheet = (await text('body')).slice(0, 1500);
    await shot('datasheet', 'datasheet');

    /* 2. the real questions: the answers of the table; any other screen its safest answer (not sure, not decided, none) else the first */
    step = 'questions';
    await p.evaluate(() => window.TallyApp.show('questions'));
    const seen = [];
    for (let i = 0; i < 120; i++) {
      const s = await screen();
      if (!s.id) break;
      s.opts = s.opts || []; s.typein = s.typein || [];
      seen.push(s.id);
      if (s.id === 'pack') { await pickField(p, row.pack, '#questions #qf-pack'); await p.click('#questions #qf-pack .btn.primary'); continue; }
      /* the screens as the user sees them, once they have settled and before they are answered: the question that decides the test, and the last one asked about the study (the read-back after it is the plan page itself) */
      if (s.id === 'q_aim' || s.id === 'o_about') { await p.waitForTimeout(600); const t = (await text('#questions')).replace(/\n{2,}/g, '\n').slice(0, 900); R.pageText.questions = (R.pageText.questions ? R.pageText.questions + ' || ' : '') + '[' + s.id + '] ' + t; await shot(s.id === 'q_aim' ? 'questions-aim' : 'questions-study', 'questions'); }
      let a = row.answers[s.id];
      if (typeof a === 'string' && a.endsWith('*')) a = s.opts.find(o => o.startsWith(a.slice(0, -1))) || s.opts[0];
      if (s.num && !(a && a.fill)) { await p.fill('#questions #main #n-in', String((a && a.num) || 5)); const pill = await p.$('#questions #main .pill'); if (pill) await pill.click(); }
      else if (Array.isArray(a)) for (const o of a) await p.click('#questions #main .ans[data-opt="' + o + '"]');
      else if (typeof a === 'string' || (a && a.opt)) await p.click('#questions #main .ans[data-opt="' + (typeof a === 'string' ? a : a.opt) + '"]');
      else if (!a && s.opts.length) {
        /* a required question (questions.json "required": a fact that can change the test) is never answered "Not sure": Tally holds the part until it
           is answered (job no-guessing; Daniel, 4 Dec 2026, "we don't guess": tally/docs/design/raw/2026-12-04-daniel-deceiving-guessing-not-allowed-
           required-answers-flag-mismatch-no-test-change-goal-cost-session_01UZiJV9uT4U253dB2MhvW5g.txt). The walk gives the answer the old default stood
           for (SAME), else the first real answer; every other question keeps "Not sure" first, as before. */
        const real = s.opts.filter(x => !UNSURE.includes(x));
        const pref = REQUIRED.has(s.id) ? (s.opts.includes(SAME[s.id]) ? SAME[s.id] : real[0]) : (['ns', 'nd', 'none'].find(x => s.opts.includes(x)) || s.opts[0]); await p.click('#questions #main .ans[data-opt="' + pref + '"]'); }
      if (!a && s.typein.length) for (const t of s.typein) await p.fill('#questions #main ' + (t === 't-in' ? '#t-in' : t === 'n-in' ? '#n-in' : '[data-typein=' + t + '],[data-f=' + t + ']'), 'x').catch(() => {});
      if (a && a.fill) for (const [sel, v] of Object.entries(a.fill)) await p.fill('#questions #main ' + sel, v);
      await p.click('#questions #main [data-act=next]');
      await p.waitForTimeout(30);
    }
    R.questionsSeen = seen;
    if (!R.evidence.questions) R.notes.push('no question screen was shot (q_aim and o_about not asked)');
    let choice = await p.evaluate(() => { const a = window.TallyProjects.project().plan.answers; return a.flow && a.flow.choice; });
    R.lastStep = 'questions';

    /* 3. the plan: the test is read from the page (the plan's own "Your analysis" row and the chooser's choice kept in the project) */
    step = 'plan';
    await p.evaluate(() => window.TallyShell.openProject(window.TallyProjects.project().id, 'plan'));
    await p.waitForTimeout(400);
    const planRow = await p.evaluate(() => { const e = document.querySelector('.pg.plan [data-row=analysis]'); return e ? e.innerText.replace(/\s+/g, ' ').trim() : ''; });
    choice = await p.evaluate(() => { const a = window.TallyProjects.project().plan.answers; return a.flow && a.flow.choice; });
    R.pageText.plan = (await text('body')).slice(0, 1800);
    await shot('plan', 'plan');
    R.chooser = { id: choice ? choice.id : null, name: choice ? choice.name : null, unsupported: choice ? choice.unsupported : null, planRow };
    R.lastStep = 'plan';
    R.questions = { status: choice && choice.id === row.id ? 'PASS' : row.unreachable && choice && choice.id === row.unreachable ? 'SWITCHED' : 'FAIL', chosenByPage: choice ? choice.id : null, answersGiven: Object.keys(row.answers).length, screensSeen: R.questionsSeen.length };
    if (!choice || choice.id !== row.id) {
      const said = choice && choice.id ? 'the chooser names ' + (choice.name || choice.id) + ' (' + choice.id + ')' : 'the chooser names no test' + (choice && choice.unsupported ? ': ' + choice.unsupported : '');
      R.questionsMessage = said + '; plan page, Your analysis: ' + planRow;
      if (!row.unreachable || !choice || choice.id !== row.unreachable) { fail('result', 'questions: ' + R.questionsMessage); throw Object.assign(new Error(R.questionsMessage), { stopped: true }); }
      /* a test the questions never name: the user switches to it on the Result page (step 5) */
      switched = { chooser: choice.id, chooserName: choice.name || null, to: row.id };
      R.notes.push('switch: ' + R.questionsMessage + '; on the Result page the walk picks ' + row.id + ' from the list of all tests');
    }

    /* 4. the seal: blocked by design in the trial */
    step = 'seal';
    const sealBtn = p.getByRole('button', { name: /Review and seal|Seal the plan/ }).first();
    let sealScreen;
    if (await sealBtn.count()) { await sealBtn.click(); await p.waitForTimeout(300); sealScreen = 'the seal dialog opened by the Review and seal button'; }
    else { const pen = p.locator('.pg.plan [data-row=size] button.pen').first(); if (await pen.count()) { await pen.click(); await p.waitForTimeout(400); sealScreen = 'no Review and seal button on the plan page: the page the Sample size pencil opens'; } else sealScreen = 'no Review and seal button and no Sample size pencil on the plan page'; }
    const sealText = (await text('body')).replace(/\n{2,}/g, '\n').slice(0, 1500);
    await shot('seal', 'seal');
    R.seal = { status: 'BLOCKED', reason: 'by design: the trial seals nothing', screen: sealScreen, pageText: sealText, planPageSealButton: !!(await sealBtn.count()),
      messageOnScreen: /This trial seals nothing/.test(sealText) ? 'This trial seals nothing.' : null,
      designMessage: 'This trial seals nothing.', designMessageFrom: 'tools/session-tester/engine.js, closing screen of the trial player ("In the program you seal it here, before the study starts: the plan is fixed with its date, and the stamp shows on your dashboard. This trial seals nothing."), brief of job walk-33' };
    R.lastStep = 'seal';
    await p.keyboard.press('Escape');
    if (await p.locator('dialog[open]').count()) await p.locator('dialog[open] button', { hasText: /Cancel|Close|Not now|Back/ }).first().click().catch(() => {});

    /* 5. Run: the Result page */
    step = 'result';
    await p.evaluate(() => window.TallyApp.show('result'));
    await p.waitForTimeout(300);
    R.pageBefore = (await text('#result')).slice(0, 800);
    /* a switch: a plan the data do not fit stops the planned test with a reason and a "See all tests" link; the user follows it to the list */
    if (switched) { const all = p.locator('#result button', { hasText: 'See all tests' }).first(); if (await all.count()) { switched.stopShown = (await text('#result [data-stop]')).replace(/\s+/g, ' ').trim(); await shot('result-stop', 'switch', { full: true }); await all.click(); await p.waitForTimeout(300); } }
    const stopMsg = await p.evaluate(() => { const e = document.querySelector('#result .warnline, #result .qerr, #result [data-stop], #result p.wait'); return !document.querySelector('#result .acard') && !document.querySelector('#result .trow') && e ? e.innerText : ''; });
    if (stopMsg) { R.pageText.result = (await text('#result')).slice(0, 1500); await shot('result-refused', 'result', { full: true }); R.lastStep = 'result page (Run not offered)'; fail('result', stopMsg.replace(/\s+/g, ' ').trim()); throw Object.assign(new Error(stopMsg), { stopped: true }); }
    if (switched) {
      /* the stats-switch: the test's row in the list of all tests, by its name as the page shows it; the part that cannot run is opened first if needed */
      await p.waitForSelector('#result .tests .trow');
      const name = await p.evaluate(id => window.TallyResultFamilies.name(id), row.id);
      switched.toName = name;
      const rowOf = () => p.locator('#result .tests .trow').filter({ has: p.locator('.tn', { hasText: new RegExp('^' + name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$') }) }).first();
      switched.listPart = (await rowOf().count()) && (await rowOf().isVisible()) ? ((await rowOf().getAttribute('class')).includes('na') ? 'Tests that do not apply' : 'Tests that can run') : null;
      if (!switched.listPart) { const tgl = p.locator('#result .tests .tier.tgl').first(); if (await tgl.count()) { await tgl.click(); await p.waitForTimeout(200); if (await rowOf().isVisible()) switched.listPart = 'Tests that do not apply (opened)'; } }
      if (!switched.listPart) { R.pageText.result = (await text('#result')).slice(0, 1500); await shot('result-no-switch', 'result', { full: true }); fail('result', 'switch: no row named "' + name + '" in the list of tests'); throw Object.assign(new Error('no row'), { stopped: true }); }
      await shot('result-list', 'switch', { full: true });
      await rowOf().click();
      await p.waitForTimeout(200);
      const cant = await p.evaluate(() => { const e = document.querySelector('#result [data-cannot]'); return e ? e.innerText : ''; });
      if (cant) { R.pageText.result = (await text('#result')).slice(0, 1500); await shot('result-refused', 'result', { full: true }); fail('result', 'switch to ' + name + ': ' + cant.replace(/\s+/g, ' ').trim()); throw Object.assign(new Error(cant), { stopped: true }); }
    } else {
      const card = p.locator('#result .acard').first();
      if (await card.count()) await card.click(); else await p.locator('#result .trow').first().click();
      await p.waitForTimeout(200);
    }
    const runBtn = p.locator('#result .btn.primary').first();
    if (await runBtn.isDisabled()) { fail('result', 'Run test is disabled: ' + (await text('#result')).replace(/\s+/g, ' ').slice(0, 400)); throw Object.assign(new Error('stopped'), { stopped: true }); }
    await runBtn.click();
    await p.waitForFunction(() => document.querySelector('#result .rcols') || (document.querySelector('#result [role=alert]') || {}).textContent, null, { timeout: 90000 });
    if (!(await p.$('#result .rcols'))) { const al = await p.evaluate(() => document.querySelector('#result [role=alert]').innerText); R.pageText.result = (await text('#result')).slice(0, 3000); await shot('result-refused', 'result', { full: true }); fail('result', al.replace(/\s+/g, ' ').trim()); throw Object.assign(new Error(al), { stopped: true }); }
    await p.waitForTimeout(300);
    const ran = await p.evaluate(() => { const r = window.TallyProjects.project().result; return r && r.primary ? r.primary.test : null; });
    R.ran = ran;
    if (switched) switched.ran = ran;
    if (ran !== row.id) { R.pageText.result = (await text('#result')).slice(0, 1500); await shot('result-wrong-test', 'result', { full: true }); fail('result', 'the page ran ' + ran + ', not ' + row.id); throw Object.assign(new Error('wrong test'), { stopped: true }); }
    const res = await text('#result');
    R.pageText.result = res.slice(0, 3000);
    await shot('result', 'result', { full: true });
    R.steps.result = 'PASS'; R.lastStep = 'result';

    step = 'sentence';
    const sentence = await text('#result .rtext');
    const pv = row.primary ? (m => (m ? { shown: m[1], op: '=', raw: m[0] } : null))(sentence.match(row.primary.re)) : headlineP(sentence);
    if (sentence.trim() && pv) { R.steps.sentence = 'PASS'; R.pageText.sentence = sentence.replace(/\s+/g, ' ').trim().slice(0, 1200); R.evidence.sentence = [R.evidence.result[0]]; }
    else fail('sentence', 'the result sentence has no ' + (row.primary ? row.primary.name : 'P value') + ': ' + sentence.replace(/\s+/g, ' ').slice(0, 300));
    R.lastStep = 'sentence';

    step = 'table';
    const tbl = await p.evaluate(() => [...document.querySelectorAll('#result .rtext table, #result table')].slice(0, 3).map(t => t.innerText.replace(/\s+/g, ' ')));
    if (tbl.length) { R.steps.table = 'PASS'; R.pageText.table = tbl.join(' || ').slice(0, 1200); R.evidence.table = [R.evidence.result[0]]; } else fail('table', 'no table on the Result page');
    R.lastStep = 'table';

    step = 'figure';
    const figs = await p.evaluate(() => [...document.querySelectorAll('#result figure.rfig')].map(f => ({ svg: f.querySelectorAll('svg').length, cap: (f.querySelector('figcaption') || f).innerText.replace(/\s+/g, ' ').slice(0, 400) })));
    if (figs.length && figs[0].svg > 0) { await shot('figure', 'figure', { el: '#result figure.rfig' }); R.steps.figure = 'PASS'; R.pageText.figure = figs[0].cap + ' [svg elements: ' + figs[0].svg + ']'; } else fail('figure', 'no figure (svg) on the Result page');
    R.lastStep = 'figure';

    step = 'details';
    const sum = p.locator('#result details.alld > summary').first();
    if (await sum.count()) await sum.click();
    await p.waitForTimeout(200);
    const det = await text('#result details.alld');
    R.pageText.details = det.replace(/\n{2,}/g, '\n').slice(0, 3000);
    if (await p.locator('#result details.alld').count()) await shot('details', 'details', { el: '#result details.alld' });
    if (/Significance level|P value|EC50/.test(det) && (row.details || /Descriptives|Counts|Number|Statistic|Estimate/).test(det) && det.length > 150) R.steps.details = 'PASS'; else fail('details', 'All the details missing or too short: ' + det.replace(/\s+/g, ' ').slice(0, 300));
    R.lastStep = 'details';

    /* numbers: the page as shown against the engine's number for the same data (the Result page with All the details open) */
    const full = await text('#result');
    const nums = [];
    if (pv && row.primary) nums.push({ name: row.primary.name, page: pv.shown, engine: row.primary.value(eng) });
    else if (pv) { const hd = headline(eng); nums.push({ name: 'P value (' + (hd && hd.method || 'engine') + ')', page: pv.shown, engine: hd ? hd.p : null }); }
    const sp = row.primary ? null : pageStatistic(row, eng, sentence + ' ' + full); if (sp) nums.push(sp);
    for (const e of row.extra || []) { const m = (e.where === 'sentence' ? sentence : full).match(e.re); nums.push({ name: e.name, page: m ? fmtNum(m[1]) : '(not found on the Result page)', engine: e.value(eng) }); }
    R.numbers = nums;

    step = 'report';
    await p.evaluate(() => window.TallyShell.openProject(window.TallyProjects.project().id, 'report'));
    await p.waitForFunction(() => { const r = document.querySelector('#report'); return r && (r.innerText.includes('Figure 1.') || /is not written|has no wording yet|cannot/.test(r.innerText)); }, null, { timeout: 60000 }).catch(() => {});
    const rep = await text('#report');
    R.pageText.report = rep.replace(/\n{2,}/g, '\n').slice(0, 3000);
    const hgt = await p.evaluate(() => Math.max(900, ...[...document.querySelectorAll('#report, #report *')].map(e => e.scrollHeight)));
    await p.setViewportSize({ width: 1366, height: Math.min(hgt + 40, 12000) }); await p.waitForTimeout(300);
    await shot('report', 'report');
    await p.setViewportSize({ width: 1366, height: 900 });
    const BAD = /Could not draw the figure|is not written|has no wording yet|cannot run this test|engine did not run/;
    const repTok = row.primary ? (pv && holds(rep, { num: pv.shown, raw: pv.shown, exp: '' }) ? { raw: pv.shown, num: pv.shown, all: [{ raw: pv.shown, num: pv.shown, mant: pv.shown, exp: '' }] } : null) : reportToken(rep, eng);
    if (/Figure 1\./.test(rep) && !BAD.test(rep) && repTok) R.steps.report = 'PASS';
    else fail('report', BAD.test(rep) ? 'Report: ' + (rep.match(new RegExp('[^\\n]*(' + BAD.source + ')[^\\n]*'))[0]) : !/Figure 1\./.test(rep) ? 'Report has no Figure 1: ' + rep.replace(/\s+/g, ' ').slice(0, 300) : (row.primary ? 'Report does not hold the ' + row.primary.name + ' of the Result page' : 'Report holds no P value that agrees with the engine (headline P ' + (headline(eng) && headline(eng).p) + ')'));
    if (repTok) R.reportP = repTok.all.map(k => k.raw).join(' | ');
    R.lastStep = 'report';

    step = 'a4';
    await p.getByRole('button', { name: 'Export', exact: true }).first().click();
    await p.waitForFunction(() => /A4 · Page 1 of/.test(document.body.innerText), null, { timeout: 60000 });
    await p.waitForTimeout(300);
    const a4 = await text('#report');
    R.pageText.a4 = a4.replace(/\n{2,}/g, '\n').slice(0, 3000);
    await shot('a4', 'a4', { full: true });
    if (/A4 · Page 1 of/.test(await text('body')) && repTok && repTok.all.some(k => holds(a4, k)) && !BAD.test(a4)) R.steps.a4 = 'PASS';
    else fail('a4', BAD.test(a4) ? 'A4: ' + a4.match(new RegExp('[^\\n]*(' + BAD.source + ')[^\\n]*'))[0] : 'A4 pages lack the page marker or the P value of the report (' + (repTok ? repTok.raw : 'none') + ')');
    R.lastStep = 'a4';

    step = 'word';
    const [dl] = await Promise.all([p.waitForEvent('download', { timeout: 60000 }), p.getByRole('button', { name: 'Word (.docx)' }).first().click()]);
    R.wordFile = row.id + '-word.docx';
    await dl.saveAs(path.join(OUT, R.wordFile));
    R.suggestedWordFile = dl.suggestedFilename();
    (R.evidence.word ||= []).push(R.wordFile);
    await shot('after-word', 'word');
    const xml = execFileSync('unzip', ['-p', path.join(OUT, R.wordFile), 'word/document.xml'], { maxBuffer: 50e6 }).toString('utf8');
    const doc = xml.replace(/<[^>]+>/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').replace(/\s+/g, ' ');
    R.pageText.word = doc.slice(0, 1500);
    if (repTok && repTok.all.some(k => holds(doc, k))) R.steps.word = 'PASS'; else fail('word', 'Word file lacks the P value of the report (' + (repTok ? repTok.raw : 'none found') + ')');
    R.lastStep = 'word';
    /* optional, after every checked step (WALK_EDITFIG=1): the Figures page ("Edit figure") of the project, one picture; never changes a verdict */
    if (process.env.WALK_EDITFIG) { try { await p.getByRole('button', { name: /^Figures/ }).first().click().catch(() => p.evaluate(() => window.TallyShell && window.TallyShell.go && window.TallyShell.go('figures'))); await p.waitForTimeout(2500); await shot('editfig', 'editfig', { full: true }); } catch (e) { R.notes.push('editfig: ' + String(e && e.message || e).split('\n')[0]); } }
  } catch (e) {
    if (!e.stopped) { R.message = R.message || step + ': ' + String(e && e.message || e).split('\n')[0]; if (!R.steps[step] && STEPS.includes(step)) R.steps[step] = 'FAIL'; else if (!STEPS.includes(step) && !R.steps.result) R.steps.result = 'FAIL'; await shot('error-at-' + step, 'error', { full: false }).catch(() => {}); }
  } finally {
    R.pageErrors = R.pageErrors.slice(0, 5);
    await ctx.close().catch(() => {});
  }
  if (switched) R.switched = switched;
  if (!R.steps.result) R.steps.result = 'FAIL';
  return R;
}

/* ====================================================================================================================
   main
   ==================================================================================================================== */
async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const rows = idArg.length ? ROWS.filter(w => idArg.includes(w.id)) : ROWS;
  const unknown = idArg.filter(i => !ROWS.some(w => w.id === i));
  if (unknown.length) throw new Error('unknown test ids: ' + unknown.join(', '));
  if (!fs.existsSync(PAGE_FILE)) throw new Error('the built page is missing: ' + PAGE_FILE + ' (node build.mjs in tally/)');
  await phaseEngine(rows);
  console.log('engine calls saved for ' + rows.length + ' tests, before the page is opened');
  const { chromium } = loadPlaywright();
  const browser = await chromium.launch();
  const out = new Array(rows.length);
  let next = 0;
  const save = () => fs.writeFileSync(path.join(OUT, 'results.json'), JSON.stringify(out.filter(Boolean), null, 1));
  const worker = async () => {
    while (next < rows.length) {
      const i = next++, w = rows[i], t0 = Date.now();
      let timer;
      const limit = new Promise(res => { timer = setTimeout(() => res('limit'), LIMIT); });
      const got = await Promise.race([walk(browser, w), limit]);
      clearTimeout(timer);
      if (got === 'limit') out[i] = { id: w.id, family: w.family, pack: w.pack, answers: w.answers, source: w.source, lastStep: 'unknown', message: 'time limit of ' + LIMIT / 1000 + ' s passed', steps: { result: 'FAIL' }, evidence: {}, pageText: {}, numbers: [], seal: null };
      else out[i] = got;
      if (w.waits) out[i].waits = w.waits;
      save();
      const o = out[i];
      console.log((w.waits ? 'WAITING ' : '') + w.id.padEnd(14), Object.values(o.steps).join(',').padEnd(40), 'last ' + o.lastStep, ((Date.now() - t0) / 1000).toFixed(0) + ' s', o.message ? '| ' + o.message.slice(0, 140) : '');
    }
  };
  await Promise.all(Array.from({ length: Math.min(JOBS, rows.length) }, worker));
  await browser.close();
  save();
  console.log('results.json written to ' + OUT);
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
