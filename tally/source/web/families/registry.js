// The result families: window.TallyResultFamilies (jobs result-registry and registry-2, 29 Nov 2026). Each family of
// tests is one file in this folder that registers its tests once. The plan (plan.js), the engine adapter
// (engine-adapter.js), the Result page (result.js), the report writer (report-writer.js) and the Report page
// (report-page.js) hold no list of tests: they look a test up here, so a new family is a new file and no shared file changes.
// A family file calls TallyResultFamilies.register({
//   id:     'independent', its name (one registration per id)
//   tests:  { <test id>: { input, extra, report } }, every planned test it runs; a test id belongs to one family only.
//           input: the data the test takes, one of
//             { kind: 'groups', groups: 2 }   exactly two independent groups (groups: 3, three or more)
//             { kind: 'paired' }              two measurements of each unit
//             { kind: 'one' }                 one sample
//             { kind: 'repeated' }            units x conditions (each unit measured under every condition)
//             { kind: 'factors', factors: 2 } two (or 3) factors crossed
//             { kind: 'variables' }           two variables measured on each unit (correlation, agreement)
//             { kind: 'table' }               counts in a table
//           extra: the extra checks the plan lists for it (test ids; default none). report: true when the report
//           writer has words for it (default false: the report says it has none and the Result page shows it)
//   names:  { <id>: 'Display name' }: the words for its tests and its extra checks (given through tr() where shown)
//   fits(id, input): null when the hand-over's input fits the test, else a refusal code (fewer_than_2_groups, ...)
//   runs(A, id, input, options, unit, call): { primary, robustness, power, means }, from the engine only; call(A, test,
//           input, options) is the adapter's own call of the engine's front door
//   view(p, kit): { words: [sentences], table, figure } for the Result page; details(p, kit): { data: [nodes under
//           "Your data"], test: [nodes of the Test column] } for All the details. kit holds the page's helpers
//           (el, tr, trn, ic, PL, f, pTxt, list, cap, kv, name, root): a family builds nodes with kit.el only, so every
//           text from a file reaches the page as text
//   and, optional:
//   describeRefusal: true when an engine refusal of its tests shows the data described (result.js describePage: the reason, then
//           n, mean, SD, median, IQR, min, max and every value, labelled preliminary) in place of a line alone (job wire-three, 5 Dec 2026)
//   holderMeans: true when its tests compare groups of holders (cages, pots) on the hand-over's holder means, as a test of groups does,
//           though its input kind is not groups (ANCOVA, the additive model): the report is then written on the holders, n = holders
//           (report-page.js nested), never refused as several in one container (job wire-three, 5 Dec 2026)
//   ownCluster: true when its tests take the holder (or subject) as a cluster in their own model and analyse each row (families/survivalextra.js
//           vialfrailty and coxinteraction with holders; families/clustered.js clusteredcat and catslope): the report is written on the rows, with the holders named, not refused as several in one container (job survival extras, 5 Dec 2026)
//   listOnly: true when its tests are only ever picked from the list (families/blocks.js): the Result page and the Report never set them against
//           Tally's choice (no "Tally would have chosen", no "The list put"; fix round 1 of job stats-g3-s1, 10 Dec 2026)
//   plans(choice, groups): true when the plan can run this choice of the question flow exactly as chosen (plan.js
//           canRun, after the name check); left out, never
//   named(id, choice): the other names the question flow's chooser gives the test when it runs it exactly as chosen (one sample: "the
//           one-sample t test against the fixed value"), which pass plan.js's name check beside the chooser's TEST_NAMES; left out, none
//   planWords(id, { control, on }, tr): the planned test in words, for the plan and the seal
//   perUnit(id, input): how many values each unit gives (2 for paired: both readings); left out, 1. The Result page counts a
//           unit's rows by it, so the readings of one unit are not mistaken for several rows averaged into one
//   asks(code): true when the hand-over's refusal code is for numbers this family's screen asks for on the "You chose" page (screen more: the known SD,
//           the summary numbers; job stats-g2-s2, 10 Dec 2026), so that page shows the form, not the reason alone; left out, never
//   buildOptions(p): the options the hand-over is given beside the page's own, from the project p (result.js run, report-page.js oneInputs;
//           the exact binomial test: the expected share from the plan's parts); left out, none
//   oldPlan(k): the test for a plan made before the question flow with k groups (one family only)
//   plannedAs(an, pr): true when the engine's own record pr of the primary result is the plan an's (result.js run); the Result page
//           asks it where a family's result has another shape (counts: no two sides; two factors: no single P, no `sided`); left out,
//           the record of a test of groups (level, two-sided, Holm, which comparisons) is checked
//   planCompares(c, groups, k, canRun): { control, pairs }, the planned comparisons the plan and the seal count
//   planCount(id, { alpha }, tr): { level, comparisons }, the plan's words for a test that is one comparison in count only (two factors: each factor and
//           their interaction; a correlation; a table test), in place of "Significance level {a}, one comparison" and "One comparison" (plan.js finish); null keeps them
//   gather(ctx, kit): for a test whose data are not groups in rows (two variables, a table): reads the datasheet itself and gives
//           the Result page's data record (result.js gather: { sheet, rows: [{ id, group, value, holder, mark }], order, measure, unit,
//           unitShort, groupCol, measureCol, decimals, others, holder }) or { reason }; ctx { t, X, a, labels, groupNames }
//   screen(d, an, kit): { card, title, heads, cells, checks: [[ok, text]] }, the words of the pages before the run (the card, the
//           "You chose" page and its conditions, the table of the data); left out, the groups' own
//   input(b): what the adapter's result keeps of the hand-over's input; left out, { groups, missing }
//   reportDoc: { results, figure, testRow, checkRows, effectRows, draw }, for a family whose result is not means and pairs of
//           groups (counts): the whole report in six functions, each given (c, kit) with c the writer's context and kit its helpers (as
//           report below): results(c, kit) { tables, paragraphs, screenOnly? } the Results section; figure(c, kit) { label, caption };
//           testRow(c, kit) the Test row of "How the test was chosen"; checkRows(c, kit) the rows of the checks; effectRows(c, kit) the rows of
//           "Effect sizes"; draw(c, pageW, kit) { ok, svg, page: { w, h } } (mm) Figure 1 for the screen, A4 and Word. A family with
//           reportDoc needs no report; a test with report: true then has the writer's own sections, no extra checks, no ARRIVE words.
//           Optional, each a function: methodsFirst(c, kit) the runs of the first sentence of Methods; usedSentence(c, kit) its sentence on
//           the values used; tableTitle(c, kit, { rows, what }) the title of Table S1 (for a family whose rows are not units: families/mixed.js).
//           unitSentence(c, kit) the Methods sentence on the unit, and groupsUnit(c, kit) the "Groups and unit" row, for a family whose unit is not
//           said by housing (families/clusteredyn.js: the holder the model's cluster); question(c, kit) the "Question" row; methodName(c, kit) the method's name in Methods.
//   report: the report's words (report-writer.js, report-page.js), each a function, kit the writer's helpers (tr, rich,
//           merge, bound, P, fixed, fmtP, NK, row, R, inText, own, norm): about(tid, prim, groups, kit) { rank, control,
//           testThe, testName, ownShape (optional: true when shapeRow words the checks' "Shape of the data" row for a test that is not a rank test, with effectRows the same way; units (optional): the number of units when the values are of one unit each under every condition) }; pairs(entry, names, kit) the pairs of its test or an extra check, each kit.norm(...);
//           rankWay(test, res, q, names); overall(c, kit), the rank test's statistic sentence; testRow(c, nP, kit);
//           shapeRow(c, kit); effectRows(c, kit); checkName(id, c, kit), checkShort(id, kit), checkOverall(entry, kit)
//           for its extra checks; figure({ id, control }) { rank, welchPairs } for Figure 1. Left out, the report says it
//           has no words for the test (with report: true on a test, the family must give them)
//           Optional report words, each a function: checkRows(c, kit) (here, or in reportDoc: one hook, reportDoc's first) the rows of "Assumption
//           checks" in place of independence, spread, shape and several pairs (give your own independence row; the missing-values row follows); effectExtra(c, kit) the rows that close "Effect
//           sizes" in place of the Welch family's and the rank test's own; methodsFirst(c, kit) the runs of the first sentence
//           of Methods; resultsText(c, kit) the runs of the Results paragraph; figureCaption(c, kit) the text of Figure 1's
//           caption; names(c, kit) { fOne, fMany } what a "group" is called for the test (two factors: each combination of the two);
//           section(id, c, kit) the section to use in place of the built one (id: methods, results, figure, checks, robust, effect or data), or null to
//           keep it (reportDoc, for a whole family, wins for results and figure); how(c, kit) { question, unit: [label, value] } the first two rows
//           of "How the test was chosen" for a test whose data are not groups (a correlation); draw(c, pageW, kit) Figure 1 drawn by the family
//           ({ ok, svg, page: { w, h } } in mm, or { ok: false, reason }), as reportDoc.draw: a test whose input is not groups needs it (two
//           factors: the interaction plot of the Result page; a correlation: its scatter plot), else the report draws no Figure 1 figure() may also give median: true, for the dots graph with the median and its quartiles in place of the box graph, and pairs: true, for the 'pairs' graph (a line joins the two readings of each unit; no family uses it since 29 Nov 2026)
// }). register refuses (throws) a family without its parts, a second family of the same id, a test id already
// registered, an input it does not know and a name already given other words. of(id) is the family of a test and
// test(id) its entry, or null for an unknown test.
// In Node, requiring this file loads every family file beside it; in the page, build.mjs packs this file first and
// then each family file. MIT License, Copyright (c) 2026 Daniel Brady.
(function (root) {
  'use strict';
  if (root.TallyResultFamilies) { if (typeof module === 'object' && module.exports) module.exports = root.TallyResultFamilies; return; }
  const families = new Map(), tests = new Map(), names = new Map(), runsAs = new Map(), routes = new Map();
  let old = null;
  const NEEDS = ['fits', 'runs', 'view', 'details'], MAY = ['plans', 'named', 'planWords', 'planCompares', 'planCount', 'oldPlan', 'input', 'gather', 'screen', 'plannedAs', 'perUnit', 'buildOptions', 'looks', 'asks'];
  /* the report's words, all of them when there are any (report-writer.js and report-page.js call each one) */
  const DOC = ['results', 'figure', 'testRow', 'checkRows', 'effectRows', 'draw'];
  const REPORT_MAY = ['pairStat', 'checkRows', 'effectExtra', 'methodsFirst', 'resultsText', 'figureCaption', 'names', 'section', 'how', 'draw'];
  const REPORT = ['about', 'pairs', 'rankWay', 'overall', 'testRow', 'shapeRow', 'effectRows', 'checkName', 'checkShort', 'checkOverall', 'figure'];
  /* each kind of input and its one count, if it has one: the values that count may take */
  const KINDS = { groups: ['groups', [2, 3]], paired: null, one: null, repeated: null, factors: ['factors', [2, 3]], variables: null, table: null };
  const isRec = v => v !== null && typeof v === 'object' && !Array.isArray(v);
  const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  const fault = (code, what) => { throw new Error(code + (what ? ': ' + what : '')); };
  function checkTest(id, t) {
    if (!isRec(t) || !isRec(t.input) || typeof t.input.kind !== 'string' || !own(KINDS, t.input.kind)) fault('test_without_input', id);
    const n = KINDS[t.input.kind];
    if (n && !n[1].includes(t.input[n[0]])) fault('test_without_' + n[0], id);
    if (t.extra !== undefined && (!Array.isArray(t.extra) || !t.extra.every(x => typeof x === 'string' && x))) fault('extra_not_test_ids', id);
    if (t.report !== undefined && typeof t.report !== 'boolean') fault('report_not_true_or_false', id);
  }
  function register(fam) {
    if (!isRec(fam) || typeof fam.id !== 'string' || !fam.id) fault('family_without_id');
    if (families.has(fam.id)) fault('family_registered_twice', fam.id);
    for (const k of NEEDS) if (typeof fam[k] !== 'function') fault('family_lacks_' + k, fam.id);
    for (const k of MAY) if (fam[k] !== undefined && typeof fam[k] !== 'function') fault('family_' + k + '_not_a_function', fam.id);
    if (fam.report !== undefined) {
      if (!isRec(fam.report)) fault('family_report_not_words', fam.id);
      for (const k of REPORT) if (typeof fam.report[k] !== 'function') fault('family_report_lacks_' + k, fam.id);
      for (const k of REPORT_MAY) if (fam.report[k] !== undefined && typeof fam.report[k] !== 'function') fault('family_report_' + k + '_not_a_function', fam.id);
    }
    if (fam.reportDoc !== undefined) {
      if (!isRec(fam.reportDoc)) fault('family_reportDoc_not_words', fam.id);
      for (const k of DOC) if (typeof fam.reportDoc[k] !== 'function') fault('family_reportDoc_lacks_' + k, fam.id);
    }
    if (fam.report === undefined && fam.reportDoc === undefined && isRec(fam.tests) && Object.values(fam.tests).some(t => isRec(t) && t.report === true)) fault('family_report_lacks_words', fam.id);
    if (fam.oldPlan && old) fault('old_plans_registered_twice', fam.id);
    /* routes: { engineId: { input, report, of: [test ids] } }, an engine id the hand-over runs in place of another family's planned test when the
       chooser's summary asks for it (a share of yes per holder: the GEE logistic model for Welch, Welch ANOVA and the additive model; job
       dead-paths-e2, 6 Dec 2026). Its result is this family's; it is no test of its own in the lists (ids), and the plan's test stays the chooser's */
    const rts = fam.routes === undefined ? [] : isRec(fam.routes) ? Object.entries(fam.routes) : fault('family_routes_not_a_record', fam.id);
    for (const [eid, t] of rts) { checkTest(eid, t); if (tests.has(eid) || routes.has(eid) || !Array.isArray(t.of) || !t.of.length || !t.of.every(x => typeof x === 'string' && x)) fault('route_not_valid', eid); }
    if (!isRec(fam.tests) || (!Object.keys(fam.tests).length && !rts.length)) fault('family_without_tests', fam.id);
    const ids = Object.keys(fam.tests), said = isRec(fam.names) ? Object.entries(fam.names) : [];
    for (const id of ids) {
      if (tests.has(id)) fault('test_registered_twice', id);
      checkTest(id, fam.tests[id]);
    }
    for (const [id, words] of said) {
      if (typeof words !== 'string' || !words) fault('name_without_words', id);
      if (names.has(id) && names.get(id) !== words) fault('name_given_twice', id);
    }
    const frozen = Object.fromEntries(ids.map(id => { const t = fam.tests[id];
      return [id, Object.freeze({ input: Object.freeze(Object.assign({}, t.input)), extra: Object.freeze((t.extra || []).slice()), report: t.report === true })]; }));
    const f = Object.freeze(Object.assign({}, fam, { tests: Object.freeze(frozen) }));
    families.set(f.id, f);
    for (const id of ids) tests.set(id, f);
    /* runsAs: { engineId: testId }, an engine id the hand-over may run one of the family's tests as (two-way ANOVA with a start value runs as
       the engine's ancova2; job dead-paths-3b, 6 Dec 2026): its result is the family's, it is no test of its own in the lists (ids) */
    if (fam.runsAs !== undefined) {
      if (!isRec(fam.runsAs)) fault('family_runsAs_not_a_record', fam.id);
      for (const [eid, tid] of Object.entries(fam.runsAs)) { if (tests.has(eid) || runsAs.has(eid) || !ids.includes(tid)) fault('runsAs_not_a_test_of_the_family', eid); runsAs.set(eid, { f, tid }); }
    }
    for (const [eid, t] of rts) routes.set(eid, { f, spec: Object.freeze({ input: Object.freeze(Object.assign({}, t.input)), extra: Object.freeze([]), report: t.report === true }), of: Object.freeze(t.of.slice()) });
    for (const [id, words] of said) names.set(id, words);
    if (f.oldPlan) old = f;
    return f;
  }
  const of = id => (typeof id === 'string' && tests.has(id) ? tests.get(id) : typeof id === 'string' && runsAs.has(id) ? runsAs.get(id).f : typeof id === 'string' && routes.has(id) ? routes.get(id).f : null);
  const test = id => { const f = of(id); return !f ? null : f.tests[id] || (runsAs.has(id) ? f.tests[runsAs.get(id).tid] : routes.has(id) ? routes.get(id).spec : null); };
  /* the engine id a planned test runs as by a route (null when none), and whether a result of engine id `ran` is the planned test `id` */
  const routeOf = id => { for (const [eid, r] of routes) if (r.of.includes(id)) return eid; return null; };
  /* summary: the plan's (a route runs only for a share of yes per holder); left out, any */
  const ranFor = (ran, id, summary) => ran === id || (routes.has(ran) && routes.get(ran).of.includes(id) && (summary === undefined || summary === 'share'));
  const name = id => (typeof id === 'string' && names.has(id) ? names.get(id) : null);
  /* the name of a planned test only (never of an extra check) */
  const testName = id => (of(id) ? name(id) : null);
  const oldPlan = k => (old ? old.oldPlan(k) : null);
  /* The Hodges-Lehmann interval of a rank test is exact and its level is what the sample allows (Hollander, Wolfe and Chicken 2014, sections 3.3 and 4.3):
     5 pairs give 93.75%, 3 pairs 75%, 3 against 3 values 90%. Where that is under 95% it is not shown as a "95% CI": the estimate stands alone in the
     95% CI places (sentence, table), and the details and the report give the interval with its true level and why 95% cannot be reached (29 Nov 2026). */
  const interval = Object.freeze({
    short: e => !!e && /hodges_lehmann/.test(String(e.method || '')) && Array.isArray(e.ci) && e.ci.length === 2 && Number.isFinite(e.achievedLevel) && e.achievedLevel < 0.95 - 1e-9,
    level: e => String(Math.round(e.achievedLevel * 10000) / 100),
    /* the interval for a place that says "95% CI": itself, or null when it is a shorter-level interval */
    ci95: e => (e && Array.isArray(e.ci) && !interval.short(e) ? e.ci : null),
    /* "93.75% CI 3.0 to 5.6; 95% cannot be reached with 5 pairs": fmt formats a number, reach is the words ("5 pairs") */
    words: (e, fmt, reach, tr) => tr('{lvl}% CI {lo} to {hi}; 95% cannot be reached with {reach}', { lvl: interval.level(e), lo: fmt(e.ci[0]), hi: fmt(e.ci[1]), reach }),
  });
  /* P as every Result page writes it (results-r-1, 29 Nov 2026; findings N2, N3, N9): the engine's shown digits, an e-notation
     "9.1e-8" as 9.1 × 10⁻⁸ with a real minus sign; below the engine's floor (belowFloor, or the shown '1e-15' its pDisplay gives a
     Holm P there) a bound, "< 1 × 10⁻¹⁵" (no-break spaces, as the families had them). text(p, shown, below) is the value alone (a table cell); bound(s) turns "P = < 1" in a
     sentence into "P < 1" */
  const SUP = { '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹', '-': '⁻' };
  const sciOf = t => { const m = /^(\d+(?:\.\d+)?)e([-+]?\d+)$/i.exec(String(t)); return m ? `${m[1]}\u00a0×\u00a010${String(Number(m[2])).replace(/./g, c => SUP[c])}` : String(t); };
  /* a P of 0 or below (an engine that underflows) is also under the floor, never "0.0 × 10⁰" */
  /* a shown value written out below 0.0001 ("0.0000030") in powers of ten, as the rest: 3.0 × 10⁻⁶ */
  const sciSmall = t => (/^0\.0000\d*$/.test(String(t)) && Number(t) > 0 ? Number(t).toExponential(1) : t);
  const exactOf = (p, shown, below) => (below === true || shown === '1e-15' || (typeof p === 'number' && p <= 0) ? '<\u00a01\u00a0×\u00a010⁻¹⁵'
    : sciOf(typeof shown === 'string' && shown ? sciSmall(shown) : Number.isFinite(p) ? (p < 0.001 ? p.toExponential(1) : p.toFixed(4)) : ''));
  /* below 0.001 (job figure-words, 5 Dec 2026; Daniel: "i think it is standard to not report P values if it is less than 0.001 ...
     you can give the < 0.001 in the main and the actual number in brackets"): APA 7th ed. 6.36 and most journals print P < .001
     in tables and figures; in a sentence the exact value follows in brackets, "P < 0.001 (0.00042)". cell() is the table form. */
  const tiny = (p, shown, below) => below === true || shown === '1e-15' || (typeof p === 'number' ? p < 0.001 : (typeof shown === 'string' && Number(shown) < 0.001 && shown.trim() !== ''));
  /* a value just under 0.001 whose two digits round up (0.000998 shown 0.0010) gets a third digit, so the bracket never reads 0.0010 */
  const under = p => { for (let k = 2; k <= 8; k++) { const v = Number(p.toPrecision(k)); if (v < 0.001) return String(v); } return String(p); };   /* 0.0009999, never 0.001 */
  const pText = (p, shown, below) => (tiny(p, shown, below) ? `<\u00a00.001 (${typeof p === 'number' && p >= 1e-4 && below !== true && !(typeof shown === 'string' && shown !== '' && Number(shown) < 0.001) ? under(p) : exactOf(p, shown, below)})` : exactOf(p, shown, below));
  const pCell = (p, shown, below) => (tiny(p, shown, below) ? '<\u00a00.001' : exactOf(p, shown, below));
  /* "P = < 0.001" -> "P < 0.001"; a bracket inside brackets is square (APA 7th ed. 6.47): "(95% CI 1 to 2; P < 0.001 [0.00042])" */
  const deep = (s, at) => { let d = 0; for (let i = 0; i < at; i++) { if (s[i] === '(') d++; else if (s[i] === ')') d = Math.max(0, d - 1); } return d; };
  const bound = s => String(s).replace(/=([ \u00a0])(?=[<>])/g, '').replace(/<([ \u00a0])0\.001 \(([^()]*)\)/g, (m, sp, x, at, all) => (deep(all, at) ? `<${sp}0.001 [${x}]` : m));
  /* the Result page's main line (wording job, 7 Dec 2026; SAMPL 2015, ASA 2019; Daniel: show P < 0.001 there and keep the exact tiny value in All the details):
     bound() first, then the exact value after "< 0.001" is dropped, in square or round brackets */
  const main = s => bound(s).replace(/(<\u00a00\.001) ?(?:\[[^\]]*\]|\([^()]*\))/g, '$1');
  /* a P on the Result page to 2 significant figures ("0.0017", "0.11", "0.95"), "< 0.001" below that (SAMPL 2015); the engine's own digits stay in All the details */
  const two = (p, shown, below) => (Number.isFinite(p) && p >= 0.001 && below !== true ? (p >= 0.995 ? '> 0.99' : p.toPrecision(2)) : pCell(p, shown, below));
  /* the same with its "P": "P = 0.017", "P < 0.001", "P > 0.99"; '' when there is no P. One formatter for every check line on the Result page. */
  const eq = (p, shown, below) => { if (!Number.isFinite(p)) return ''; const v = two(p, shown, below); return /^[<>]/.test(v) ? `P\u00a0${v.replace(' ', '\u00a0')}` : `P\u00a0=\u00a0${v}`; };
  const P = Object.freeze({ sci: sciOf, text: pText, cell: pCell, exact: exactOf, tiny, bound, main, two, eq });
  /* a derived comparison ("Fertiliser minus Control") explained once, where it first appears (job figure-words, 5 Dec 2026; Daniel:
     "fertiliser minus control is not explained what it is or why you did it"): what it is and why it is shown. text: the words
     where it first appears; '' when they hold none. Used by the Result page (result.js) and the report (report-writer.js). */
  const MINUS_RE = /(?:^|[.:;,(]\s+)([^\s.;:,()\u0001\u0002][^.;:,()\u0001\u0002]*?) minus ([^.;:,()\u0001\u0002]+?)(?=:|\s\(|, Holm|$)/;
  function minusNote(text, tr) {
    const m = MINUS_RE.exec(String(text || ''));
    if (!m) return '';
    /* a share (a proportion) needs no note: the sentence names its direction */
    if (/\bshare\b/i.test(String(text))) return '';
    /* "mean difference, Blend minus Leaf: ..." or "Hodges-Lehmann shift, After minus Before: ..." already says what it is: no note */
    if (/(?:difference|shift),\s*$/i.test(String(text).slice(0, m.index + m[0].indexOf(m[1])))) return '';
    const v = { b: m[1].trim(), a: m[2].trim() };
    const isHL = /Hodges-Lehmann/i.test(String(text));
    const isTypical = !isHL && /typical difference/i.test(String(text));
    const t = /\bshare\b/i.test(String(text)) ? tr('{b} minus {a} is the difference between the two shares; it shows the size and direction of the effect.', v)
      : isHL ? tr('{b} minus {a} is the Hodges-Lehmann shift (a median-based estimate of the difference); it shows the size and direction of the effect.', v)
      : isTypical ? tr('{b} minus {a} is the typical difference (Hodges-Lehmann estimate); it shows the size and direction of the effect.', v)
      : tr('{b} minus {a} is the difference between the two means; it shows the size and direction of the effect.', v);
    return t.charAt(0).toUpperCase() + t.slice(1);
  }
  /* no sentence starts with a numeral (job figure-words, 5 Dec 2026; Daniel: "don't start sentences with numbers"; APA 7th ed. 6.33):
     a whole number up to 99 is written as a word ("Forty fruit flies"), a larger one after "In total," ("In total, 2,829 flies").
     Works on a string or on runs (strings and italic runs); a run's start counts as a sentence start only after . ! ? or at the start. */
  const ONES = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
  const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
  const inWords = n => (n < 20 ? ONES[n] : TENS[Math.floor(n / 10)] + (n % 10 ? '-' + ONES[n % 10] : ''));
  function startWords(x, tr) {
    tr = tr || ((s, o) => String(s).replace(/\{(\w+)\}/g, (m, k) => (o && k in o ? o[k] : m)));
    const fix = (s, atStart) => String(s).replace(/(^|[.!?]\s+)(\d{1,3}(?:,\d{3})+|\d{3,}) of (\d[\d,]*) ([A-Za-z]+)(?= )/g, (m, pre, a, b, w, at) => (at === 0 && !pre && !atStart ? m
      : Number(a.replace(/,/g, '')) > 99 ? pre + tr('Of the {b} {w}, {a}', { a, b, w }) : m)).replace(/(^|[.!?]\s+)(\d{1,3}(?:,\d{3})*|\d+)(?=\s+[A-Za-z(])/g, (m, pre, num, at) => {
      if (at === 0 && !pre && !atStart) return m;
      const n = Number(num.replace(/,/g, '')), w = n <= 99 ? inWords(n) : '';
      return pre + (w ? tr(w).charAt(0).toUpperCase() + tr(w).slice(1) : tr('In total,') + ' ' + num);
    });
    if (typeof x === 'string') return fix(x, true);
    if (!Array.isArray(x)) return x;
    let before = '';
    return x.map(r => { if (typeof r !== 'string') { before += String(r && (r.text != null ? r.text : r.italic) || ''); return r; }
      const out = fix(r, !before.trim() || /[.!?]\s*$/.test(before)); before += r; return out; });
  }
  /* a heading or label of a measure with no unit has no empty parentheses: "Mean", not "Mean ()" (results-r-1 N11) */
  /* the figure code's refusals, in words */
  const FIGURE_WORDS = Object.freeze({ 'no-data': 'there are no values to draw', 'no-measure': 'there is no measure to draw', 'too-many-groups': 'there are too many groups to draw', 'too-many-values': 'there are too many values to draw',
    'bad-input': 'the values could not be read', 'not-finite': 'a value is not a finite number', 'log-not-above-zero': 'a log axis needs values above zero', 'no-dose-above-zero': 'there is no dose above zero to draw', 'bad-page': 'the page size does not fit the figure' });
    /* the figure code's refusal as a phrase ("there are no values to draw"), never the code */
  const figureReason = (code, tr) => tr(FIGURE_WORDS[code] || 'the figure could not be made from these data');
  const figureWords = (code, tr) => tr('Could not draw the figure: {r}.', { r: figureReason(code, tr) });
  /* a reason typed for a unit left out is the person's own words; a code (left_out, not_measured) is never shown */
  const reasonOf = (q, tr) => { const t = typeof q === 'string' ? q.trim() : ''; return t && !/^[a-z0-9]+(_[a-z0-9]+)+$/.test(t) ? t : tr('not known'); };
  /* Daniel's rule (30 Nov 2026, raw/2026-11-30-daniel-results-must-be-scientific-summary-sentence-first-then-scientific-*): a plain
     summary sentence first, then the scientific line (the test, the quantity and which way it was taken, the interval, the
     statistic, P) as a sentence of its own. plain: no full stop; sci: the line without its capital or full stop. */
  const cap1 = s => String(s).charAt(0).toUpperCase() + String(s).slice(1);
  /* a name from the sheet in a sentence, in lower case, but a month stays capitalised ("weight on 3 Mar", never "3 mar") and an
     abbreviation stays as typed ("TG", "BMI") (trial-gaps b, 5 Dec 2026) */
  const MONTH = /^(jan(uary)?|feb(ruary)?|mar(ch)?|apr(il)?|may|june?|july?|aug(ust)?|sep(t(ember)?)?|oct(ober)?|nov(ember)?|dec(ember)?)[.,;:]?$/i;
  const lowName = t => String(t === undefined || t === null ? '' : t).split(/(\s+)/).map(w => (MONTH.test(w) ? w.charAt(0).toUpperCase() + w.slice(1).toLowerCase() : /[A-Z]/.test(w) && w === w.toUpperCase() && /[A-Z].*[A-Z0-9]|[A-Z][0-9]/.test(w) ? w : w.toLowerCase())).join('');
  /* the decimals of a column, counting a number typed with a power of ten: 4e-3 has 3, 4.1e-3 has 4 (sheet.js decimals reads
     only plain decimals; trial-gaps c, 5 Dec 2026). X: TallySheet, t: the datasheet, j: the column */
  const expPlaces = v => { const m = /^\s*[-+]?\d*(?:\.(\d+))?[eE]([-+]?\d+)\s*$/.exec(String(v === undefined || v === null ? '' : v)); return m ? Math.max(0, Math.min(10, (m[1] || '').length - Number(m[2]))) : 0; };
  const places = (X, t, j) => { const d = X.decimals(t, j), cells = t && t.cols && t.cols[j] && Array.isArray(t.cols[j].cells) ? t.cols[j].cells : []; let e = 0; for (const v of cells) { const k = expPlaces(v); if (k > e) e = k; } return Math.max(d, e); };
  /* the most decimals a Result page shows: 3, or more for small values, so that the middle value keeps 2 significant figures
     (seed masses of 0.0042 g are never 0.004; trial-gaps c). Never more than were typed: the caller takes the smaller. */
  const decimalsCap = D => { const xs = []; for (const g of (D && Array.isArray(D.groups) ? D.groups : [])) for (const v of (g && Array.isArray(g.values) ? g.values : [])) if (typeof v === 'number' && Number.isFinite(v) && v !== 0) xs.push(Math.abs(v));
    /* a log rate keeps the places its hand-over set (3 significant figures of the typical rate; handover.js rate.decimals, job report-routes) */
    const own = D && D.rate && Number.isInteger(D.rate.decimals) ? D.rate.decimals : 0;
    if (!xs.length) return Math.max(3, own); xs.sort((a, b) => a - b); return Math.max(own, 3, Math.min(10, 1 - Math.floor(Math.log10(xs[Math.floor(xs.length / 2)])))); };
  /* the species and the unit word, said once (trial-gaps, 5 Dec 2026): "20 plants", never "20 plants plants"; and a species
     whose last word is the unit word ("fruit flies", "fruit fly", "cell cultures") gives that word once, in the form asked:
     "fruit flies", never "fruit flies flies". word: the form to say (many unless given) */
  const who = (species, one, many, word) => {
    const w = word === undefined || word === null ? String(many || '') : String(word), sp = String(species || '').trim(), low = x => String(x || '').trim().toLowerCase();
    if (!sp) return w;
    const units = [low(one), low(many)].filter(Boolean);
    if (units.includes(low(sp))) return w;
    const parts = sp.split(/\s+/);
    return units.includes(low(parts[parts.length - 1])) ? parts.slice(0, -1).concat(w).join(' ') : [sp, w].filter(Boolean).join(' ');
  };
  /* what one value of the figure is (job dead-paths-e2, review round 1): a holder's mean or share when the hand-over counted holders (the holder's
     own word, "vial"), else the subject; with a share of yes per holder (hand-over note values_are_holder_shares) the measure reads "share of
     flies that climbed" (0 to 1). p: the project, subj: { one, many } of the subjects. -> { share, held, one, many, y, yTitle } */
  /* a rank test's group summary, SAMPL 2015: the median with the 25th to 75th percentiles (type 7, as stats.js describe), "6.4 (5.7 to 7.1)".
     medHead is its column heading, the unit in brackets, none when there is no unit */
  const quartiles = vals => { const s = (vals || []).filter(Number.isFinite).sort((a, b) => a - b), n = s.length; if (!n) return null;
    const q = pr => { const h = (n - 1) * pr, lo = Math.floor(h); return s[lo] + (h - lo) * ((s[Math.min(lo + 1, n - 1)]) - s[lo]); }; return [q(0.25), q(0.75)]; };
  const medCell = (median, vals, fmt, tr) => { const q = quartiles(vals); return q && Number.isFinite(median) ? `${fmt(median)} (${fmt(q[0])} ${tr('to')} ${fmt(q[1])})` : fmt(median); };
  const medHead = (u, tr) => noEmpty(tr('Median, 25th to 75th percentile ({u})', { u }));
  const unitWords = (p, tr, subj) => {
    const R0 = (p && p.result) || {}, D = R0.data || {}, notes = (R0.handover && R0.handover.notes) || [], share = notes.some(n => n && n.code === 'values_are_holder_shares');
    const h = D.holder ? lowName(String(D.holder).replace(/\s*\([^)]*\)\s*$/, '').trim()) : '', W = root.TallySheet;
    const y = lowName(String(D.measure || '').replace(/\s*\([^)]*\)\s*$/, '').trim());
    const yTitle = share ? cap1(tr(/ed$/.test(y) ? 'share of {many} that {y}' : 'share of {many} with {y}', { many: subj.many, y })) : '';
    return { share, held: !!h, one: h || subj.one, many: h ? (W && W.plural ? W.plural(h) : h + 's') : subj.many, y, yTitle };
  };
  /* the plain sentence and its numbers as one sentence: a `sci` that starts with a bracket is the numbers of the sentence, "plain (numbers).", the form
     of a paper's Results ("Age at death did not differ significantly between the sexes (mean difference 2 d, 95% CI -3 to 7 d, P = 0.50)."); any other
     `sci` stays a sentence of its own, "Plain. Sci." (the families move to the bracket form one by one) */
  const sciLine = (plain, sci) => {
    const p = String(plain).replace(/[.\s]+$/, ''), q = String(sci).replace(/[.\s]+$/, '');
    return q.charAt(0) === '(' ? `${p} ${q}.` : `${p}. ${cap1(q)}.`;
  };
  /* a very large value (1e6 or more, for example colony counts) as "2.0 × 10⁷": the real multiplication sign, a no-break space each side, superscript
     digits; `digits` is the decimals of the first number (default 1). null for any smaller or non-finite value, so a family writes `R.big(v, 1) || fmt(v)`.
     Only the shown text: the raw data never change. Never for a P value. */
  const big = (value, digits) => {
    const v = Number(value);
    if (!Number.isFinite(v) || Math.abs(v) < 1e6) return null;
    const d = Number.isInteger(digits) && digits >= 0 ? digits : 1;
    let e = Math.floor(Math.log10(Math.abs(v))), m = v / Math.pow(10, e);
    if (Math.abs(Number(m.toFixed(d))) >= 10) { e += 1; m = v / Math.pow(10, e); }
    return `${m.toFixed(d).replace(/^-/, '\u2212')}\u00a0×\u00a010${String(e).replace(/./g, c => SUP[c])}`;
  };
  /* how the engine says an interval was checked, and a caution on it (superiority.mjs `validation`, `caution`), in plain words; a code without words
     here adds nothing (job stats-g6-s1, fix round 1). ivNotes(e, tr) -> the words of e's validation and caution, in that order */
  const VALIDATION_WORDS = Object.freeze({ interval_validated_by_simulation_only: 'interval checked by simulation only', fewer_than_15_pairs_interval_may_cover_less: 'with fewer than 15 pairs the interval may cover less' });
  const ivNotes = (e, tr) => (e && typeof e === 'object' ? [e.validation, e.caution] : []).filter(k => typeof k === 'string' && Object.prototype.hasOwnProperty.call(VALIDATION_WORDS, k)).map(k => tr(VALIDATION_WORDS[k]));
  const noEmpty = s => String(s).replace(/\s*\(\s*\)/g, '');
  /* the look of every figure that joins each unit's readings (paired, repeated, crossover; Weissgerber 2015, Ho 2019; Daniel 7 Dec 2026): points exactly over their
     condition, only tied values side by side, a bold mean (median) mark over them and no interval on a condition; the paired difference has its own panel */
  const joinedLook = (rank, names, log) => ({ size: { groupWidth: Math.max(17, Math.min(40, 1.9 * Math.max(0, ...(names || []).map(x => String(x).length)) + 5)) },
    graph: 'dots', key: { show: false }, comparisons: 'none', points: { spread: 'ties' }, intervals: 'none', interval: { shape: 'caps', place: 'over' }, unitLines: true, ...(rank ? { average: 'median' } : log ? { average: 'geometric', yAxis: { scale: 'log' } } : {}) });
  /* the one plural of the result pages: the datasheet's own (sheet.js plural: mouse, mice; batch, batches) */
  const plural = w => (root.TallySheet && typeof root.TallySheet.plural === 'function' ? root.TallySheet.plural(w) : String(w == null ? '' : w));
  const api = Object.freeze({ VALIDATION_WORDS, ivNotes, plural, joinedLook, unitWords, interval, P, quartiles, medCell, medHead, minusNote, startWords, noEmpty, figureWords, figureReason, reasonOf, sciLine, big, cap1, lowName, places, decimalsCap, who, register, of, test, routeOf, ranFor, name, testName, oldPlan, ids: () => [...tests.keys()], families: () => [...families.keys()], kinds: () => Object.keys(KINDS) });
  root.TallyResultFamilies = api;
  if (typeof module === 'object' && module.exports && typeof require === 'function') {
    module.exports = api;
    const fs = require('fs'), path = require('path');
    for (const f of fs.readdirSync(__dirname).filter(x => x.endsWith('.js') && x !== 'registry.js').sort()) require(path.join(__dirname, f));
  }
})(typeof window !== 'undefined' ? window : globalThis);
