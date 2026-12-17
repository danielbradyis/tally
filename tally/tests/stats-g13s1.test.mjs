// Job stats-g13-s1 (10 Dec 2026): result screens for rows 13.5, 13.9, 13.13 and 13.16 of docs/STATS-PROGRESS.md, node part: the hand-over and the
// engine adapter's run of each test held against the references the engine tests of those rows read, and against the engine called directly on the
// same input; the unit is what the engine counts (one pair, one rating pair, one row per unit); refusals in words; the list, the chooser, the
// picks whitelist and the refusal words wired. References:
//   13.13 paired_proportion_difference  docs/jobs/partly-finish/b/refs-13.13.json (R 4.3.3 ratesci 1.1.1; Tango also PropCIs)
//   13.9  symmetry                      engine/results/test/refs-sb1.json symmetry (statsmodels 0.15 SquareTable)
//   13.5  poissonrate                   engine/results/test/refs-batch3.json C24.1 incidenceRate (R 4.3.3 poisson.test)
//   13.16 reri                          engine/results/test/refs-sb2.json reri (statsmodels 0.15 Logit; delta method in NumPy)
// The page part is tests/stats-g13s1-page.test.mjs. Run from tally/: node --test tests/stats-g13s1.test.mjs. MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { load } from '../engine/results/index.mjs';
const require = createRequire(import.meta.url);
const H = require('../source/web/handover.js');
const Reg = require('../source/web/families/registry.js');
const E = require('../source/web/engine-adapter.js');
const L = require('../source/web/test-list.js');
const C = require('../source/web/test-chooser.js');
const A = await load();
const json = p => JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8'));
const PP = json('../docs/jobs/partly-finish/b/refs-13.13.json').cases.filter(c => c.level === 0.95 && c.n > 0);
const SYM = json('../engine/results/test/refs-sb1.json').symmetry;
const RATE = json('../engine/results/test/refs-batch3.json').cases.filter(c => c.fn === 'incidenceRate' && c.args.conf === 0.95);
const RERI = json('../engine/results/test/refs-sb2.json').reri;
const tr = (s, v) => String(s).replace(/\{(\w+)\}/g, (m, k) => (v && k in v ? String(v[k]) : m));
const near = (got, want, tol, what) => assert.ok(Number.isFinite(got) && Math.abs(got - want) <= tol * Math.max(1, Math.abs(want)), `${what}: ${got} against ${want}`);
const nearAll = (got, want, tol, what) => { assert.ok(Array.isArray(got), what + ': no interval'); assert.equal(got.length, want.length); want.forEach((w, i) => near(got[i], w, tol, `${what} ${i}`)); };
const plain = v => JSON.parse(JSON.stringify(v));
const IDS = ['paired_proportion_difference', 'symmetry', 'poissonrate', 'reri'];
const LONG = { layout: 'long', differs: 'given', together: false };
const ids = (n, p = 'S') => Array.from({ length: n }, (_, i) => p + String(i + 1).padStart(3, '0'));
const build = (s, chosen = {}) => H.build({ cols: s.cols, labels: { cols: s.roles, sheet: s.sheet }, chosen: Object.assign({ id: s.id, factors: 'one', k: s.order ? s.order.length : 0 }, s.picks || {}, chosen),
  options: { order: s.order || [] }, engine: A });
const run = async b => { assert.equal(b.ok, true, b.reason + ' ' + JSON.stringify(b.detail || '')); const r = await E.run(A, b); assert.equal(r.ok, true, r.reason); assert.equal(r.primary.result.ok, true, r.primary.result.reason); return plain(r); };
const said = (b, re) => { assert.equal(b.ok, false); const w = E.stopWords(b, tr, { one: 'subject', many: 'subjects' }); assert.ok(/^No test was run: /.test(w) && !/_|undefined/.test(w), w); assert.match(w, re); };

/* ---- sheets ---- */
/* 13.13: the same units answered yes or no under two conditions, one column each (a wide paired sheet); table [a, b, c, d] as the reference gives it:
   a yes both, b yes under the second only, c yes under the first only, d no both */
function ppSheet(t, { blankLast = false } = {}) {
  const [a, b, c, d] = t, rows = [...Array(a).fill(['yes', 'yes']), ...Array(b).fill(['no', 'yes']), ...Array(c).fill(['yes', 'no']), ...Array(d).fill(['no', 'no'])];
  if (blankLast) rows.push(['yes', '']);
  return { id: 'paired_proportion_difference', order: ['Before', 'After'], cols: [{ name: 'Subject', cells: ids(rows.length) }, { name: 'Before', cells: rows.map(r => r[0]) }, { name: 'After', cells: rows.map(r => r[1]) }],
    roles: [{ role: 'id' }, { role: 'measure', sort: 'yesno' }, { role: 'measure', sort: 'yesno' }], sheet: { layout: 'wide', differs: 'given', paired: true, together: false } };
}
/* 13.9: two rating columns from a k x k table (rows the first rating); categories named by letters */
function symSheet(T, { repeat = false } = {}) {
  const k = T.length, cat = i => String.fromCharCode(65 + i), r1 = [], r2 = [];
  T.forEach((row, i) => row.forEach((n, j) => { for (let q = 0; q < n; q++) { r1.push(cat(i)); r2.push(cat(j)); } }));
  const id = ids(r1.length); if (repeat) id[1] = id[0];
  return { id: 'symmetry', cols: [{ name: 'Subject', cells: id }, { name: 'Grade 1', cells: r1 }, { name: 'Grade 2', cells: r2 }],
    roles: [{ role: 'id' }, { role: 'measure', sort: 'category' }, { role: 'measure', sort: 'category' }], sheet: Object.assign({}, LONG), k };
}
/* 13.5: the count split over two rows, the amount observed split the same way, so the totals are the reference's */
function rateSheet(c, { holder = false, bad = null } = {}) {
  const e = c.args.events, t = c.args.personTime, e1 = Math.floor(e / 2), cnt = [String(e1), String(e - e1)], amt = [String(t / 2), String(t / 2)];
  if (bad === 'count') cnt[0] = '2.5';
  if (bad === 'amount') amt[1] = '0';
  return { id: 'poissonrate', cols: [{ name: 'Site', cells: holder ? ['A', 'A'] : ['A', 'B'] }, { name: 'Hours (h)', cells: amt }, { name: 'Events', cells: cnt }],
    roles: [{ role: 'id' }, { role: 'none' }, { role: 'measure', sort: 'count' }], sheet: Object.assign({}, LONG), picks: { designTime: 'Hours (h)' } };
}
/* 13.16: outcome, the two exposures and the covariate of the reference, one row per unit */
function reriSheet({ repeat = false, covariate = true } = {}) {
  const n = RERI.outcome.length, id = ids(n); if (repeat) id[1] = id[0];
  const yn = v => (v ? 'yes' : 'no');
  return { id: 'reri', cols: [{ name: 'Subject', cells: id }, { name: 'Smoker', cells: RERI.a.map(String) }, { name: 'Exposed', cells: RERI.b.map(String) }, { name: 'Age (y)', cells: RERI.age.map(String) },
    { name: 'Disease', cells: RERI.outcome.map(yn) }], roles: [{ role: 'id' }, { role: 'none' }, { role: 'none' }, { role: 'none' }, { role: 'measure', sort: 'yesno' }], sheet: Object.assign({}, LONG),
    picks: Object.assign({ designFactors: ['Smoker', 'Exposed'] }, covariate ? { reriCovariates: ['Age (y)'] } : {}) };
}

/* ---- 13.13 ---- */
test('13.13 the difference of two paired shares: Newcombe (reported), Tango and Bonett-Price as R ratesci; the page path equals the engine; n = units', async () => {
  assert.ok(PP.length >= 4, 'cases: ' + PP.length);
  for (const c of PP.slice(0, 6)) {
    const b = build(ppSheet(c.table)), r = await run(b), pr = r.primary.result, what = '[' + c.table + ']';
    assert.equal(b.unit.n, c.n, what + ' n = units'); assert.equal(pr.n, c.n);
    near(pr.difference, c.difference, 1e-12, what + ' difference');
    assert.equal(pr.effect.method, 'newcombe'); nearAll(pr.effect.ci, c.newcombe, 1e-10, what + ' Newcombe');
    nearAll(pr.intervals.tango.ci, c.tango, 1e-7, what + ' Tango'); nearAll(pr.intervals.bonett_price.ci, c.bonett_price, 1e-10, what + ' Bonett-Price');
    const [a, bb, cc, d] = c.table;
    assert.deepEqual(plain(pr), plain(A.paired_proportion_difference({ bothYes: a, yesOnlySecond: bb, yesOnlyFirst: cc, bothNo: d }, { level: 0.95 })), what + ' the page path equals the engine');
    assert.ok(!(pr.warnings || []).includes('assumes_each_pair_is_a_separate_unit'), 'no caution about the unit: the hand-over gives one pair per unit');
  }
});
test('13.13 a unit with one answer is left out and counted; a holder\'s answers are never summarised', async () => {
  const c = PP[0], b = build(ppSheet(c.table, { blankLast: true }));
  assert.equal(b.unit.n, c.n); assert.equal(b.unit.leftMissing, 1);
  const s = ppSheet(c.table); s.cols.splice(1, 0, { name: 'Cage', cells: s.cols[0].cells.map((_, i) => 'C' + Math.floor(i / 2)) }); s.roles.splice(1, 0, { role: 'holder' });
  s.sheet = Object.assign({}, s.sheet, { together: true, reached: 'holder' });
  const h = build(s); assert.equal(h.ok, false); assert.equal(h.reason, 'unit_summary_not_in_engine');
});

/* ---- 13.9 ---- */
test('13.9 Stuart-Maxwell and Bowker on the table of two ratings: statistic, df and P as statsmodels; the table the page shows is the reference table', async () => {
  for (const x of SYM) {
    const b = build(symSheet(x.table)), r = await run(b), pr = r.primary.result, what = JSON.stringify(x.table);
    assert.deepEqual(pr.table, x.table, what + ' table'); assert.equal(pr.n, x.table.flat().reduce((s, v) => s + v, 0)); assert.equal(b.unit.n, pr.n, 'n = units');
    near(pr.bowker.statistic, x.bowker, 1e-9, what + ' Bowker'); near(pr.bowker.p, x.bowkerP, 1e-9, what + ' Bowker P'); assert.equal(pr.bowker.df, x.bowkerDf);
    near(pr.stuartMaxwell.statistic, x.sm, 1e-9, what + ' SM'); near(pr.stuartMaxwell.p, x.smP, 1e-9, what + ' SM P'); assert.equal(pr.stuartMaxwell.df, x.smDf);
    const direct = A.symmetry({ table: x.table }); assert.equal(direct.bowker.statistic, pr.bowker.statistic); assert.equal(direct.stuartMaxwell.statistic, pr.stuartMaxwell.statistic);
  }
});
test('13.9 refusals: several rows of one unit; no unit changed category (sym_no_change, in words)', async () => {
  const h = build(symSheet(SYM[0].table, { repeat: true })); assert.equal(h.ok, false); assert.equal(h.reason, 'unit_summary_not_in_engine');
  const r = await E.run(A, build(symSheet([[3, 0], [0, 4]])));
  assert.equal(r.primary.result.ok, false); assert.equal(r.primary.result.reason, 'sym_no_change'); assert.equal(r.primary.result.engineReason, 'no_pairs_off_the_diagonal');
  assert.match(E.reasonSentence('sym_no_change', tr, { one: 'subject', many: 'subjects' }), /^No test was run: every subject was in the same category/);
});

/* ---- 13.5 ---- */
test('13.5 the rate of events: the total count over the total amount observed, Garwood limits as R poisson.test; the page path equals the engine', async () => {
  assert.ok(RATE.length >= 4, 'cases: ' + RATE.length);
  for (const c of RATE) {
    const b = build(rateSheet(c)), r = await run(b), pr = r.primary.result, what = c.id;
    assert.equal(b.input.events, c.args.events); near(b.input.time, c.args.personTime, 1e-12, what + ' amount');
    near(pr.rate.estimate, c.expect.rate, 1e-9, what + ' rate'); near(pr.rate.ci[0], c.expect.lower, 1e-9, what + ' lower'); near(pr.rate.ci[1], c.expect.upper, 1e-9, what + ' upper');
    const { dispersion, ...rate } = pr;   /* 2 units: the dispersion test rides with the rate (phase 2), checked against the engine too */
    assert.deepEqual(rate, plain(A.poissonrate(b.input.units.length >= 2 ? { events: b.input.units.map(u => u.events), time: b.input.units.map(u => u.time) } : { events: b.input.events, time: b.input.time }, { level: 0.95 })), what + ' the page path equals the engine (2 units or more: the unit lists, G13-E1, so the overdispersed intervals ride along)');
    if (dispersion && dispersion.ok) assert.deepEqual(dispersion, plain(A.poissondispersion({ events: b.input.units.map(u => u.events), time: b.input.units.map(u => u.time) })), what + ' dispersion');
    assert.equal(pr.assumes, 'independent_events_constant_rate', 'the caution the page says');
  }
});
test('13.5 the rows of one unit are added up first (n = units, said as a warning); refusals: no amount column, a count not whole, an amount of 0', async () => {
  const c = RATE[0], b = build(rateSheet(c, { holder: true }));
  assert.equal(b.ok, true, b.reason); assert.equal(b.unit.n, 1); assert.equal(b.unit.rows, 2); assert.ok(b.warnings.includes('rate_rows_added_within_units'));
  assert.ok(Object.prototype.hasOwnProperty.call(E.warningWords, 'rate_rows_added_within_units'));
  assert.equal(Reg.of('poissonrate').perUnit('poissonrate', b.input), 2, 'the page never averages the added rows again');
  said(build(rateSheet(c), { designTime: null }), /amount observed/);
  said(build(rateSheet(c, { bad: 'count' })), /row 1 holds "2.5"/);
  said(build(rateSheet(c, { bad: 'amount' })), /row 2 holds "0"/);
  assert.equal(Reg.of('poissonrate').asks('rate_amount_missing'), true, 'the "You chose" page asks for the column');
});

/* ---- 13.16 ---- */
test('13.16 RERI, AP and S with the covariate, as statsmodels Logit and the delta method; the page path equals the engine; n per exposure group', async () => {
  const b = build(reriSheet()), r = await run(b), pr = r.primary.result;
  assert.equal(b.unit.n, RERI.outcome.length);
  near(pr.reri.estimate, RERI.reri, 1e-6, 'RERI'); nearAll(pr.reri.interval, RERI.reriCi, 1e-5, 'RERI CI');
  near(pr.ap.estimate, RERI.ap, 1e-6, 'AP'); nearAll(pr.ap.interval, RERI.apCi, 1e-5, 'AP CI');
  near(pr.synergy.estimate, RERI.s, 1e-6, 'S'); nearAll(pr.synergy.interval, RERI.sCi, 1e-5, 'S CI');
  assert.deepEqual(plain(pr), plain(A.reri({ outcome: RERI.outcome, a: RERI.a, b: RERI.b, covariates: { 'Age (y)': RERI.age } }, { level: 0.95 })), 'the page path equals the engine');
  assert.ok(pr.warnings.includes('odds_ratios_used'), 'the caution the page says');
  const cells = b.unit.design.cells; assert.equal(cells.reduce((s, q) => s + q.n, 0), RERI.outcome.length);
  for (const q of cells) assert.equal(q.n, RERI.a.filter((v, i) => v === q.a && RERI.b[i] === q.b).length, 'n of group ' + q.a + q.b);
});
test('13.16 refusals: rows that share a unit; one exposure; a covariate repeated as an exposure', async () => {
  said(build(reriSheet({ repeat: true })), /more than one row/);
  said(build(reriSheet(), { designFactors: ['Smoker'] }), /exactly 2 exposure/);
  const b = build(reriSheet(), { reriCovariates: ['Smoker'] }); assert.equal(b.ok, false); assert.equal(b.reason, 'design_roles_repeat');
  assert.equal(Reg.of('reri').asks('reri_two_exposures'), true);
});

/* ---- wiring ---- */
test('the four tests: registered, chosen from the list only, in the chooser and the tester ids, with list words and no line with the word block', () => {
  require('../tools/session-tester/choice.js'); const T = globalThis.TrialChoice;   /* the tester sets a global, exports nothing */
  for (const id of IDS) {
    assert.ok(Reg.of(id), id); assert.equal(Reg.of(id).listOnly, true, id + ' listOnly');
    assert.ok(C.BUILT.has(id), id + ' chooser'); assert.ok(T.BUILT.has(id), id + ' tester');
    assert.ok(L.ORDER.includes(id), id + ' order'); assert.equal(L.WORDS[id].length, 3);
    for (const w of L.WORDS[id]) assert.doesNotMatch(w, /\bblock|plant|patient|mouse|mice\b/i, w);
  }
});
test('every new refusal code has its own words, once in REASON_WORDS', () => {
  const src = readFileSync(new URL('../source/web/engine-adapter.js', import.meta.url), 'utf8');
  const codes = ['pp_no_pairs', 'pp_not_yes_no', 'pp_bad_level', 'sym_no_change', 'sym_one_category', 'sym_layout', 'rate_amount_missing', 'rate_count_not_whole', 'rate_amount_not_positive', 'rate_no_rows',
    'rate_count_too_large', 'reri_two_exposures', 'reri_covariate_missing', 'reri_too_many_covariates', 'reri_rows_share_units', 'reri_no_rows', 'reri_not_yes_no', 'reri_cell_empty', 'reri_separation', 'reri_not_converged', 'reri_too_few_rows', 'more_than_12_categories', 'rate_amount_too_large', 'reri_covariate_few_values'];
  for (const c of codes) {
    assert.equal((src.match(new RegExp('^\\s*' + c + ': ', 'gm')) || []).length, 1, c + ' once');
    const w = E.reasonSentence(c, tr, { one: 'subject', many: 'subjects' }); assert.match(w, /^No test was run: /, c); assert.doesNotMatch(w, /_|\{|undefined/, c);
  }
});
test('picks whitelist (project.js cleanPicks): the covariates of RERI kept as a list of names, at most 20; anything else dropped; an id with a hyphen keeps none', () => {
  const src = readFileSync(new URL('../source/web/project.js', import.meta.url), 'utf8'), from = src.indexOf('  const PICK_BAD'), to = src.indexOf('  function cleanFigures');
  const clean = vm.runInNewContext(`const isRec = v => v !== null && typeof v === 'object' && !Array.isArray(v);\n${src.slice(from, to)}\ncleanPicks`);
  assert.deepEqual(plain(clean({ reri: { designFactors: ['Smoker', 'Exposed'], reriCovariates: ['Age (y)'], extra: 1 } })), { reri: { designFactors: ['Smoker', 'Exposed'], reriCovariates: ['Age (y)'] } });
  assert.equal(clean({ reri: { reriCovariates: 'Age' } }), null);
  assert.equal(clean({ reri: { reriCovariates: Array.from({ length: 21 }, (_, i) => 'c' + i) } }), null);
  assert.equal(clean({ reri: { reriCovariates: [1, 2] } }), null);
  assert.equal(clean({ reri: { reriCovariates: ['x'.repeat(201)] } }), null);
  assert.equal(clean({ 'paired-proportion': { reriCovariates: ['Age'] } }), null);
  assert.deepEqual(plain(clean({ poissonrate: { designTime: 'Hours (h)' } })), { poissonrate: { designTime: 'Hours (h)' } });
});

/* ---- phase 2: the ruling of 10 Dec 2026 (docs/STATS-DECISIONS.md, "G13-S1 rates, symmetry, paired shares and RERI") ---- */
const spread = (counts, time) => ({ id: 'poissonrate', cols: [{ name: 'Site', cells: counts.map((_, i) => 'S' + i) }, { name: 'Hours (h)', cells: time.map(String) }, { name: 'Events', cells: counts.map(String) }],
  roles: [{ role: 'id' }, { role: 'none' }, { role: 'measure', sort: 'count' }], sheet: Object.assign({}, LONG), picks: { designTime: 'Hours (h)' } });
test('point 6: with 2 or more units the rate carries the engine\'s dispersion test on the unit totals (the reviewer\'s example: X2 23.8 on 3 df); one unit carries none', async () => {
  const r = await run(build(spread([2, 15, 3, 20], [1, 1, 1, 1]))), d = r.primary.result.dispersion;
  assert.equal(d.ok, true); near(d.test.value, 23.8, 1e-12, 'X2'); assert.equal(d.test.df, 3); assert.ok(d.test.p > 2e-5 && d.test.p < 4e-5, String(d.test.p));
  assert.deepEqual(d, plain(A.poissondispersion({ events: [2, 15, 3, 20], time: [1, 1, 1, 1] })), 'the page path equals the engine');
  const one = await run(build(rateSheet(RATE[0], { holder: true }))); assert.equal(one.primary.result.dispersion, undefined, 'one unit: no test');
  const none = await run(build(spread([0, 0, 0], [1, 2, 3]))); assert.equal(none.primary.result.dispersion.ok, false); assert.equal(none.primary.result.dispersion.reason, 'no_events');
});
test('rate_count_too_large: refused above 1e8 events in total, as its words say', () => {
  const b = build(spread([60000000, 60000000], [1, 1])); assert.equal(b.reason, 'rate_count_too_large');
  assert.match(E.reasonSentence('rate_count_too_large', tr, {}), /above 100 million/);
  assert.equal(build(spread([50000000, 50000000], [1, 1])).ok, true, '1e8 exactly is checked');
});
test('RERI: a whole-number covariate of 3 to 10 values refused, named; two columns with one heading refused before the family; 2 values or more than 10 kept', () => {
  const withCol = (name, cells) => { const q = reriSheet(); q.cols.splice(4, 0, { name, cells }); q.roles.splice(4, 0, { role: 'none' }); return q; };
  const few = withCol('Grade', RERI.age.map((_, i) => String(1 + (i % 4))));
  const b = build(few, { reriCovariates: ['Age (y)', 'Grade'] }); assert.equal(b.reason, 'reri_covariate_few_values'); assert.equal(b.detail.column, 'Grade'); assert.equal(b.detail.distinct, 4);
  said(b, /Grade holds only 4 different whole numbers/);
  assert.equal(build(withCol('Sex', RERI.age.map((_, i) => String(i % 2))), { reriCovariates: ['Sex'] }).ok, true, 'a 0 or 1 covariate is kept');
  const dup = withCol('Age (y)', RERI.age.map(v => String(v * 2)));
  assert.equal(build(dup).reason, 'duplicate_column_names', 'refused before the family, so one covariate never overwrites the other');
});
test('symmetry: categories counted with a Set, reading stops past 12 (refused in words); a tab inside a category is kept as text', async () => {
  const F = Reg.of('symmetry'), many = Array.from({ length: 13 }, (_, i) => 'c' + i);
  assert.equal(F.fits('symmetry', [{ name: 'a', values: many }, { name: 'b', values: many.slice().reverse() }]), 'more_than_12_categories');
  assert.match(E.reasonSentence('more_than_12_categories', tr, {}), /more than 12 categories/);
  const r = await F.runs(A, 'symmetry', [{ name: 'a', values: ['x\ty', 'z', 'z'] }, { name: 'b', values: ['z', 'x\ty', 'z'] }], undefined, null, async (AA, t, i, o) => ({ test: t, result: AA[t](i, o) }));
  assert.deepEqual(r.primary.result.levels, ['x\ty', 'z']); assert.deepEqual(r.primary.result.table, [[0, 1], [1, 1]]);
});

/* ---- fix round 1 of the reviews (11 Dec 2026) ---- */
test('fix 9: RERI with a covariate of one value is refused in its own words, naming the column (never as separation); the "You chose" page flags it at its box', () => {
  const q = reriSheet(); q.cols.splice(4, 0, { name: 'Batch', cells: RERI.age.map(() => '3') }); q.roles.splice(4, 0, { role: 'none' });
  const b = build(q, { reriCovariates: ['Age (y)', 'Batch'] }); assert.equal(b.reason, 'reri_covariate_one_value'); assert.equal(b.detail.column, 'Batch');
  said(b, /Batch has the same value in every row/);
  const el = (tag, attrs, ...kids) => ({ tag, attrs, kids }), F = Reg.of('reri');
  const d = { rows: [{ row: 0, id: '1', value: 'yes', mark: null }, { row: 1, id: '2', value: 'no', mark: null }], measureCol: 'Disease', unitCol: '', chosen: ['Smoker', 'Exposed'], covariates: ['Batch'],
    factors: [{ name: 'Smoker', levels: ['0', '1'], numeric: true, yn: true }, { name: 'Exposed', levels: ['0', '1'], numeric: true, yn: true }, { name: 'Batch', levels: ['3'], numeric: true, yn: false }] };
  const sc = F.screen(d, { id: 'reri' }, { tr, el }), bad = sc.checks.filter(c => c[0] === false);
  assert.ok(bad.some(c => /Batch has the same value in every row/.test(c[1]) && c[2]), JSON.stringify(sc.checks));
});
test('fix 14: rows with no unit column are each their own unit, keyed by row number (a number never equals a unit\'s name, so "r:1" cannot collide)', () => {
  const s = { id: 'poissonrate', cols: [{ name: 'Hours (h)', cells: ['2', '3', '4'] }, { name: 'Events', cells: ['4', '5', '6'] }],
    roles: [{ role: 'none' }, { role: 'measure', sort: 'count' }], sheet: Object.assign({}, LONG), picks: { designTime: 'Hours (h)' } };
  const b = build(Object.assign(s, { id: 'poissonrate' }));
  assert.equal(b.ok, true, b.reason); assert.equal(b.input.units.length, 3); assert.equal(b.input.events, 15);
  const src = readFileSync(new URL('../source/web/handover.js', import.meta.url), 'utf8'), body = src.slice(src.indexOf('function g13Rate'), src.indexOf('function g13Reri'));
  assert.doesNotMatch(body, /'r:' \+/, 'no string key built from the row number');
});
test('fix 6: the rate\'s rows in the report (effectRows): a number per row, units in the label, "subjects sharing one rate" with 2 units or more', async () => {
  const b = build(rateSheet(RATE[0])), r = await run(b), F = Reg.of('poissonrate');
  const kit = { tr, R: () => ({ primary: r.primary, unit: b.unit, input: r.input }), row: (k, v) => [k, v] };
  const rows = F.reportDoc.effectRows({ measures: [{ name: 'Events', key: 'm' }], one: 'subject', many: 'subjects' }, kit);
  assert.deepEqual(rows.map(x => x[0]), ['Events', 'Events, 95% CI', 'Amount observed (h)', 'Rate (per h), subjects sharing one rate', 'Rate, 95% CI (per h), subjects sharing one rate']);
  assert.ok(rows.every(x => !/, 95% CI/.test(x[1])), JSON.stringify(rows));
});
