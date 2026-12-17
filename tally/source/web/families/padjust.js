// Adjusting a family of P values (job stats-g5-s1, 10 Dec 2026; rows 5.1, 5.5, 5.6, 5.7 and 5.8 of docs/STATS-PROGRESS.md). One row of the sheet is
// one test of the family: its P value in the column marked as the measurement, its name in the id column (else its row number). Each test id is
// the engine's own front-door id (engine/results/index.mjs; engine/multiplicity/adjust.mjs):
//   holm, bonferroni, sidak (5.1), hochberg, hommel (5.6), fixed_sequence (5.7): the family-wise error rate, the chance of even one false
//     positive in the family; fixed_sequence tests in the order of the rows, each at the full alpha, and stops at the first test not rejected
//   benjamini_hochberg (5.5), benjamini_yekutieli, benjamini_krieger_yekutieli, storey_q (5.8): the false discovery rate, the expected share of
//     false positives among the tests called discoveries, read as leads to confirm. They run only for a family the sealed plan marked as
//     screening (policy TA-G1-4; the mark, pFamily, is set on the "You chose" page before the plan is sealed and read from the sealed record)
// The hand-over (handover.js padjRun) reads the column and passes the plan's alpha; every number is the engine's. MIT License, Copyright (c) 2026 Daniel Brady.
(function (root) {
  'use strict';
  const R = root.TallyResultFamilies || (typeof module === 'object' && module.exports && typeof require === 'function' ? require('./registry.js') : null);
  if (!R) return;
  const FWER = ['holm', 'bonferroni', 'sidak', 'hochberg', 'hommel', 'fixed_sequence'];
  const FDR = ['benjamini_hochberg', 'benjamini_yekutieli', 'benjamini_krieger_yekutieli', 'storey_q'];
  const IDS = FWER.concat(FDR);
  const V = { input: { kind: 'variables' }, extra: [], report: true };
  const TESTS = Object.fromEntries(IDS.map(id => [id, V]));
  const NAMES = { holm: 'Holm adjustment', bonferroni: 'Bonferroni adjustment', sidak: 'Sidak adjustment', hochberg: 'Hochberg adjustment', hommel: 'Hommel adjustment',
    fixed_sequence: 'Fixed-sequence testing', benjamini_hochberg: 'Benjamini-Hochberg false discovery rate', benjamini_yekutieli: 'Benjamini-Yekutieli false discovery rate',
    benjamini_krieger_yekutieli: 'Two-stage Benjamini-Krieger-Yekutieli false discovery rate', storey_q: 'Storey q-values' };
  const fin = v => typeof v === 'number' && Number.isFinite(v);
  const rec = v => v !== null && typeof v === 'object' && !Array.isArray(v);
  const NUMERIC = /^\s*[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?\s*$/;
  const MISSING = /^(na|n\/a|#n\/a|nan|-|\.)$/i;   /* as handover.js MISSING_TEXT: left out and counted */
  const isFdr = id => FDR.includes(id);
  const joinNames = (xs, tr) => (xs.length < 2 ? xs.join('') : xs.slice(0, -1).join(', ') + ' ' + tr('and') + ' ' + xs[xs.length - 1]);

  /* ---------------- the plan's mark and level ---------------- */
  /* the mark of a screening family as sealed (plan-seal.js keeps the answers as they were sealed); a mark set after sealing does not count */
  const sealedChoice = sealed => (sealed && sealed.record && sealed.record.answers && sealed.record.answers.flow && sealed.record.answers.flow.choice) || null;
  /* fix round 1: the sealed record counts only when it still matches its fingerprint (as trusted-time.js stampPlan checks it): a file with a
     made-up sha256, or a record changed after sealing, marks nothing. The check is async (WebCrypto), so it is made once per record where a run
     or a page starts (checkSeal: result.js render and run, report-page.js docs) and kept here; until it is made, nothing is unlocked */
  const CHECKED = new Map();
  const sealKey = s => (rec(s) && typeof s.sha256 === 'string' ? s.sha256 + '\u0000' + JSON.stringify(s.record === undefined ? null : s.record) : null);
  async function verify(s) {
    const k = sealKey(s); if (!k) return false;
    if (CHECKED.has(k)) return CHECKED.get(k);
    let ok = false;
    try { ok = !!root.TallySeal && rec(s.record) && (await root.TallySeal.fingerprint(s.record)).sha256 === s.sha256; } catch { ok = false; }
    if (CHECKED.size > 50) CHECKED.clear();
    CHECKED.set(k, ok);
    return ok;
  }
  /* null when there is nothing to check or it was checked; else the check, to wait for */
  const checkSeal = p => { const s = p && p.plan && p.plan.sealed, k = sealKey(s); return !k || CHECKED.has(k) ? null : verify(s); };
  /* what the sealed plan says of the family: { sealed, screening, issue } (issue: '' | 'unchecked' | 'fingerprint' | 'after_data'). A plan
     sealed when the datasheet already held values (record.dataEntered, as report-writer.js afterData) cannot mark a family as screening
     (science review of fix round 1: the mark must come before the data are seen) */
  function sealState(s) {
    if (!s) return { sealed: false, screening: false, issue: '' };
    const k = sealKey(s), ok = k && CHECKED.has(k) ? CHECKED.get(k) : k ? null : false;
    if (ok === null) return { sealed: true, screening: false, issue: 'unchecked' };
    if (!ok) return { sealed: true, screening: false, issue: 'fingerprint' };
    const c = sealedChoice(s);
    if (s.record.dataEntered) return { sealed: true, screening: false, issue: 'after_data' };
    return { sealed: true, screening: !!c && c.pFamily === 'screening', issue: '' };
  }
  function buildOptions(p) {
    const P = root.TallyPlan, a = p && p.plan && p.plan.answers, an = P && P.analysis && a && a.flow ? P.analysis(a) : null;
    const st = sealState(p && p.plan && p.plan.sealed);
    return { alpha: an && fin(an.alpha) && an.alpha > 0 && an.alpha < 1 ? an.alpha : 0.05, sealed: st.sealed, screening: st.screening, sealIssue: st.issue };
  }

  /* ---------------- the engine ---------------- */
  async function runs(A, id, input, options, unit, call) {
    const o = options || {}, opt = isFdr(id) ? { alpha: o.alpha, family: o.family } : { alpha: o.alpha };
    /* the engine takes the P values only; the names and rows stay with the hand-over's input */
    const primary = Object.assign(await call(A, id, { p: input.p.slice() }, opt), { test: id });
    return { primary, robustness: [], power: null, means: [] };
  }
  /* a fixed sequence stopped at a row with no P value may test only its first (handover.js padjRun counts the family, at least 2) */
  const fits = (id, input) => (rec(input) && Array.isArray(input.p) && input.p.length >= (id === 'fixed_sequence' ? 1 : 2) ? null : 'test_not_in_adapter');
  /* what the adapter's result keeps: the P values as one set (the Result page counts them); each test's name and row go with the unit (handover.js padjRun) */
  function input(b) { const q = b.input; return { groups: [{ name: q.measure, values: q.p.slice() }], missing: [{ name: q.measure, count: 0 }] }; }
  const plans = c => !c.family && !c.slope && !c.reps;
  /* chosen from the list, never by the questions: the choice's own name passes plan.js's name check (as families/doe.js) */
  const named = (id, c) => [String((c && c.name) || '')];
  const nameOf = (id, tr) => (NAMES[id] ? tr(NAMES[id]) : '');
  const planWords = (id, o, tr) => nameOf(id, tr);
  const planCompares = () => ({ control: '', pairs: 1 });
  const planCount = (id, { alpha }, tr) => (isFdr(id) ? { level: tr('False discovery rate {a}, across the family', { a: alpha }), comparisons: tr('The family of P values') }
    : { level: tr('Family-wise error rate {a}, across the family', { a: alpha }), comparisons: tr('The family of P values') });
  /* what the "You chose" page shows and checks itself: the screening mark asked for before the plan is sealed, and the values, whose check row names
     the first row that is not a P value (so that page, not a reason alone, says which row to fix); a group column or a plan sealed without the mark is a reason */
  const ASKS = ['padj_not_screening', 'padj_not_number', 'padj_outside_0_1', 'padj_too_few'];
  const asks = code => ASKS.includes(code);
  const plannedAs = (an, pr) => !!pr && pr.ok === true && !!an && pr.analysis === an.id;

  /* ---------------- the datasheet: one column of P values ---------------- */
  const choiceOf = a => (a && a.flow && a.flow.choice) || {};
  function gather({ t, X, a, labels, picks, sealed, test }, { tr, PL, root: W }) {
    const cols = t.cols.map(c => ({ name: c.name, cells: c.cells.slice(0, t.rows) })), named0 = String(a.measure || '').trim();
    let w = W.TallyHandover.find({ cols, labels, options: named0 ? { measure: named0 } : {} });
    if (!w.ok && w.reason === 'measure_not_found') w = W.TallyHandover.find({ cols, labels, options: {} });
    if (!w.ok) return { reason: tr('Mark the column of P values as the measurement in the datasheet.') };
    const y = w.measure, idc = w.id, cell = (j, r) => String(t.cols[j].cells[r] == null ? '' : t.cols[j].cells[r]).trim(), rows = [];
    /* a fixed sequence stops at the first row it cannot test (handover.js padjRun): the rows after it are shown, not used */
    let stopped = false;
    for (let r = 0; r < t.rows; r++) {
      const v = cell(y, r), mk0 = X.mark(t, r, y) || (idc >= 0 ? X.mark(t, r, idc) : null);
      if (!v && !(idc >= 0 && cell(idc, r))) continue;   /* no P value and no name: skipped, marked or not, as handover.js padjRun does (fix round 2) */
      const lab = (labels.sheet.left || []).find(q => q.row === r && (q.col === undefined || q.col === y || (idc >= 0 && q.col === idc)));
      const mk = mk0 || (lab ? { kind: 'out', text: lab.text || '' } : null);
      const q = { row: r, id: idc >= 0 ? cell(idc, r) : String(r + 1), name: idc >= 0 ? cell(idc, r) : '', group: '', value: MISSING.test(v) ? '' : v, holder: '', mark: mk && (mk.kind === 'out' || mk.kind === 'died') ? mk : null };
      if (stopped) q.unused = true;
      if (test === 'fixed_sequence' && (q.mark || q.value === '')) stopped = true;
      rows.push(q);
    }
    const st = sealState(sealed);
    const head = X.header(t, y), c = Object.assign({}, picks || {}, choiceOf(a));
    return { sheet: { cols, labels }, rows, order: [], measure: head[0], unit: head[3], unitShort: '', groupCol: '', measureCol: t.cols[y].name, decimals: 4, others: [], holder: '',
      grouped: w.group >= 0 || !!w.wide, named: idc >= 0, pFamily: c.pFamily === 'screening' ? 'screening' : 'confirmatory', sealed: st.sealed, screening: st.screening, sealIssue: st.issue, test: test || '' };
  }

  /* ---------------- the "You chose" page ---------------- */
  /* the first value that is not a P value, with its row: one sentence naming the row (as engine-adapter.js words the hand-over's refusal) */
  function firstBad(d, tr) {
    const q = d.rows.find(r => !r.mark && r.value !== '' && !(NUMERIC.test(r.value) && Number(r.value) >= 0 && Number(r.value) <= 1));
    if (!q) return '';
    const v = { r: q.row + 1, n: q.name, v: q.value };
    return q.name ? tr('Row {r} ({n}) holds "{v}", which is not a P value from 0 to 1.', v) : tr('Row {r} holds "{v}", which is not a P value from 0 to 1.', v);
  }
  /* the check row of the screening mark (FDR methods only): its id is named by the field's aria-describedby; result.js makes a row that turns bad an alert */
  const FAMILY_ROW = 'padj-chk-family', VALUES_ROW = 'padj-chk-values', COUNT_ROW = 'padj-chk-count';
  /* fix round 1: the row short ("Family: ..."), the field beside it, and what to do said once below them */
  function familyCheck(d, tr) {
    if (d.screening) return [true, tr('Marked as a screening family in the sealed plan'), FAMILY_ROW];
    if (d.sealIssue === 'fingerprint') return [false, tr('The sealed plan does not match its fingerprint, so it cannot mark this family as screening.'), FAMILY_ROW];
    if (d.sealIssue === 'after_data') return [false, tr('The plan was sealed after the data were entered, so it cannot mark this family as screening; use a familywise method such as Holm.'), FAMILY_ROW];
    if (d.sealIssue === 'unchecked') return [false, tr('Checking the sealed plan against its fingerprint'), FAMILY_ROW];
    if (d.sealed) return [false, tr('The sealed plan did not mark this family as screening, so this method cannot run.'), FAMILY_ROW];
    return [false, d.pFamily === 'screening' ? tr('Family: marked as screening, plan not sealed') : tr('Family: not marked as screening'), FAMILY_ROW];
  }
  /* the pages a refusal of the screening mark leads to (result.js: a link beside "Choose another test"): the plan, where it is sealed */
  const SEAL_CODES = ['padj_not_screening', 'padj_sealed_not_screening', 'padj_seal_mismatch', 'padj_sealed_after_data', 'padj_seal_unchecked'];
  const links = code => (SEAL_CODES.includes(code) ? ['plan'] : []);
  function screen(d, an, { tr, el }) {
    const id = (an && an.id) || d.test, live = d.rows.filter(r => !r.mark && r.value !== ''), out = d.rows.filter(r => r.mark).length + d.rows.filter(r => !r.mark && r.value === '').length;
    const bad = firstBad(d, tr), fam = isFdr(id) ? familyCheck(d, tr) : null;
    /* the mark is set before sealing only: once sealed, the plan stands (no field, the check row says what was sealed) */
    const more = isFdr(id) && !d.sealed ? save => el('div', { 'data-padjust': '1', class: 'padj-fam' }, el('label', {}, el('span', { text: tr('Family of tests') }), ' ',
      el('select', { 'data-field': 'pFamily', 'aria-label': tr('Family of tests'), ...(fam && !fam[0] ? { 'aria-invalid': 'true', 'aria-describedby': FAMILY_ROW } : {}),
        onchange: e => save({ pFamily: e.currentTarget.value === 'screening' ? 'screening' : 'confirmatory' }) },
      el('option', { value: 'confirmatory', text: tr('Confirmatory'), selected: d.pFamily === 'screening' ? null : true }),
      el('option', { value: 'screening', text: tr('Screening'), selected: d.pFamily === 'screening' ? true : null }))),
      el('p', { class: 'padj-do', text: d.pFamily === 'screening' ? tr('Seal the plan before the data are entered.') : tr('Mark the family as screening, then seal the plan before the data are entered.') })) : null;
    /* the way out beside "Choose another test" (fix round 1): the datasheet when a value is wrong, the plan when the mark is wanting */
    const go = (bad ? ['data'] : []).concat(fam && !fam[0] ? ['plan'] : []);
    return { card: nameOf(id, tr), title: nameOf(id, tr), heads: [tr('Column'), tr('P values'), tr('Left out')], cells: [d.measureCol, String(live.length), String(out)], more, links: go,
      /* the count is in the table above: a row of its own only when there are too few (each fact once); a group column never reaches this page (a reason) */
      checks: (live.length >= 2 ? [] : [[false, tr('Adjusting needs at least 2 P values.'), COUNT_ROW]])
        .concat([[!bad, bad || tr('Each P value a number from 0 to 1'), VALUES_ROW, 'alert']])   /* a bad value is announced on first view too (result.js) */
        .concat(id === 'fixed_sequence' ? [[true, tr('Tested in the order of the rows, top to bottom')]] : [])
        .concat(fam ? [fam] : []) };
  }

  /* ---------------- the facts of a result ---------------- */
  const famOf = unit => (unit && rec(unit.family) ? unit.family : {});
  function read(p) {
    const Rs = p.result, g = Rs.data && Rs.data.groups && Rs.data.groups[0];
    return facts(Rs.primary.result, Rs.primary.test, g ? g.values : [], famOf(Rs.handover && Rs.handover.unit));
  }
  /* fix round 1: a fixed sequence stopped at a row it could not test (fam.gap, handover.js padjRun) has that row, then the rows after it
     (fam.after), as items with no adjusted P; the stop is the engine's first test not significant, else the gap */
  function facts(pr, T, values, fam) {
    const p = Array.isArray(values) ? values : [], names = Array.isArray(fam.names) ? fam.names : [], rows = Array.isArray(fam.rows) ? fam.rows : [];
    const items = p.map((v, i) => ({ i, p: v, adj: pr.adjusted[i], reject: pr.reject[i] === true, name: names[i] || '', row: fin(rows[i]) ? rows[i] + 1 : i + 1 }));
    const tested = items.length, gap = T === 'fixed_sequence' && rec(fam.gap) && fin(fam.gap.row) ? fam.gap : null;
    if (gap) {
      items.push({ i: tested, p: null, adj: null, reject: false, gap: true, name: String(gap.name || ''), row: gap.row + 1 });
      const af = rec(fam.after) ? fam.after : {}, ap = Array.isArray(af.p) ? af.p : [];
      ap.forEach((v, j) => items.push({ i: tested + 1 + j, p: v, adj: null, reject: false, name: (Array.isArray(af.names) && af.names[j]) || '', row: Array.isArray(af.rows) && fin(af.rows[j]) ? af.rows[j] + 1 : tested + 2 + j }));
    }
    const stop = T === 'fixed_sequence' && fin(pr.stoppedAt) ? pr.stoppedAt : gap ? tested : null;
    return { pr, T, items, m: items.filter(q => !q.gap).length, tested, alpha: pr.alpha, fdr: isFdr(T), stop, k: items.filter(q => q.reject).length };
  }
  const label = (q, tr) => q.name || tr('Row {r}', { r: q.row });
  /* the names of the tests rejected, at most five; the table holds every one */
  function listed(x, tr) {
    const names = x.items.filter(q => q.reject).map(q => label(q, tr));
    return names.length <= 5 ? joinNames(names, tr) : tr('{list} and {n} more', { list: names.slice(0, 5).join(', '), n: names.length - 5 });
  }
  const decision = (x, q, tr) => (x.stop !== null && q.i > x.stop ? tr('Not tested') : q.gap ? tr('Stopped: no P value') : x.fdr ? (q.reject ? tr('Discovery') : tr('Not a discovery')) : q.reject ? tr('Significant') : tr('Not significant'));

  /* ---------------- the words, one sentence for the page and the report ---------------- */
  /* the method as a sentence names it, with its article (the list's names add what it controls, which the sentence says itself) */
  const SAY = { holm: 'the Holm adjustment', bonferroni: 'the Bonferroni adjustment', sidak: 'the Sidak adjustment', hochberg: 'the Hochberg adjustment', hommel: 'the Hommel adjustment',
    benjamini_hochberg: 'the Benjamini-Hochberg method', benjamini_yekutieli: 'the Benjamini-Yekutieli method', benjamini_krieger_yekutieli: 'the two-stage Benjamini-Krieger-Yekutieli method',
    storey_q: "Storey's q-values" };
  function wordsOf(x, tr) {
    const v = { m: x.m, k: x.k, a: x.alpha, list: listed(x, tr), method: SAY[x.T] ? tr(SAY[x.T]) : nameOf(x.T, tr) };
    if (x.T === 'fixed_sequence') {
      if (x.stop === null) return tr('In the fixed sequence, all {m} tests were significant at α = {a}.', v);
      /* every listed row is counted, as the table and the details row "Tests" count them: a row with no P value is a test of the sequence (fix round 2) */
      const s = x.items[x.stop], after = x.items.length - x.stop - 1, w = Object.assign(v, { at: label(s, tr), r: after, m: x.items.length });
      /* stopped at a row with no P value (fix round 1) */
      if (s.gap) return after ? (x.k === 1 ? tr('In the fixed sequence, the first test was significant at α = {a}; the sequence stopped at {at}, which has no P value, so the {r} tests after it were not tested.', w)
        : tr('In the fixed sequence, the first {k} tests were significant at α = {a}; the sequence stopped at {at}, which has no P value, so the {r} tests after it were not tested.', w))
        : x.k === 1 ? tr('In the fixed sequence, the first test was significant at α = {a}; the sequence stopped at {at}, which has no P value.', w)
          : tr('In the fixed sequence, the first {k} tests were significant at α = {a}; the sequence stopped at {at}, which has no P value.', w);
      if (x.stop === 0) return tr('In the fixed sequence, the first test, {at}, was not significant at α = {a}, so the sequence stopped and the other {r} tests were not tested.', w);
      return after ? tr('In the fixed sequence, the first {k} of {m} tests were significant at α = {a}; the sequence stopped at {at}, so the {r} tests after it were not tested.', w)
        : tr('In the fixed sequence, the first {k} of {m} tests were significant at α = {a}; the last test, {at}, was not.', w);
    }
    if (x.fdr) return x.k ? tr('With {method}, {k} of {m} tests were discoveries at a false discovery rate of {a}: {list}; read them as leads to confirm.', v)
      : tr('With {method}, none of the {m} tests was a discovery at a false discovery rate of {a}.', v);
    return x.k ? tr('With {method}, {k} of {m} tests were significant at a family-wise α of {a}: {list}.', v)
      : tr('With {method}, none of the {m} tests was significant at a family-wise α of {a}.', v);
  }
  /* what the method assumes, one sentence each; none for a method that holds under any dependence (Holm, Bonferroni, Benjamini-Yekutieli) */
  const ASSUME = {
    sidak: 'The Sidak adjustment assumes the tests are independent; for tests that may depend on each other, Holm holds under any dependence.',
    hochberg: "Hochberg's method assumes the tests are independent or positively dependent; for other dependence, Holm holds under any dependence.",
    hommel: "Hommel's method assumes the tests are independent or positively dependent; for other dependence, Holm holds under any dependence.",
    fixed_sequence: 'The tests were taken in the order of the rows, which the authors state was fixed before the data were seen.',
    benjamini_hochberg: 'The Benjamini-Hochberg method assumes the tests are independent or positively dependent; for other dependence, Benjamini-Yekutieli holds under any dependence.',
    benjamini_krieger_yekutieli: 'The two-stage method assumes the tests are independent, and simulations show it also holds under positive dependence.',
    storey_q: 'Storey q-values assume the tests are independent or weakly dependent, and the share of tests whose null hypothesis is true is estimated from the P values of 0.5 or more.',
  };
  const noteLines = (x, tr) => (ASSUME[x.T] ? [tr(ASSUME[x.T])] : []);
  function tableOf(x, tr, cell) {
    const c = v => (fin(v) ? cell(v) : '');   /* a row with no P value, or not tested: no number */
    return { head: [tr('Test'), 'P', x.T === 'storey_q' ? 'q' : tr('Adjusted P'), tr('Decision')], rows: x.items.map(q => [label(q, tr), c(q.p), c(q.adj), decision(x, q, tr)]) };
  }
  const tableEl = (el, t) => el('table', { class: 'rtab' }, el('thead', {}, el('tr', {}, t.head.map(h => el('th', { text: h })))), el('tbody', {}, t.rows.map(r => el('tr', {}, r.map((c, i) => el(i ? 'td' : 'th', { text: c }))))));
  const two = v => R.P.two(v, '', false);

  /* ---------------- the figure: each adjusted P, the line at alpha ---------------- */
  const r1 = v => Math.round(v * 10) / 10;
  const FLOOR = 1e-16;
  const lg = v => -Math.log10(Math.max(FLOOR, v));
  function capOf(x, tr) {
    /* n is the tests drawn (a fixed sequence draws those it tested); non-breaking spaces keep "n = 15 tests" on one line (fix round 1) */
    const v = { m: x.tested, t: x.tested === 1 ? tr('test') : tr('tests'), a: x.alpha, q: x.T === 'storey_q' ? 'q' : tr('adjusted P') };
    return x.T === 'fixed_sequence' ? tr('The adjusted P of each test in the order of the sequence (n\u00a0=\u00a0{m}\u00a0{t}). The dashed line is α = {a}; tests above it were significant.', v)
      : x.fdr ? tr('The {q} of each test, smallest P first (n\u00a0=\u00a0{m}\u00a0{t}). The dashed line is a false discovery rate of {a}; tests above it were discoveries.', v)
        : tr('The {q} of each test, smallest P first (n\u00a0=\u00a0{m}\u00a0{t}). The dashed line is α = {a}; tests above it were significant.', v);
  }
  function figureOf(x, tr, C, th, w, h) {
    if (!C) return { error: tr('The figure code is not in this page.') };
    const drawn = x.items.filter(q => fin(q.adj)), order = x.T === 'fixed_sequence' ? drawn : drawn.slice().sort((a, b) => a.p - b.p || a.i - b.i);
    const pts = order.map((q, k) => ({ x: k + 1, y: lg(q.adj), color: q.reject ? th.series[0] : th.muted, tip: label(q, tr) + ': ' + two(q.adj) }));
    const ymax = Math.max(lg(x.alpha), ...pts.map(q => q.y)) * 1.1 || 1;
    const r = C.scatter(pts, th, w, h, { xDomain: [0, x.m + 1], yDomain: [0, ymax], xTitle: x.T === 'fixed_sequence' ? tr('Order in the sequence') : tr('Rank of P'),
      yTitle: x.T === 'storey_q' ? '−log₁₀ q' : tr('−log₁₀ adjusted P'), margin: { l: 60 } });
    const ya = r.y(lg(x.alpha)), x0 = r.x(0), x1 = r.x(x.m + 1);
    const s = `<line x1="${r1(x0)}" x2="${r1(x1)}" y1="${r1(ya)}" y2="${r1(ya)}" stroke="${th.muted}" stroke-width="1.2" stroke-dasharray="4 3"/>`;
    return { svg: r.svg.replace(/<\/svg>\s*$/, s + '</svg>'), caption: capOf(x, tr) };
  }
  const chartTheme = (kit, light) => { const C = kit.root.Charts, dark = !light && !!(kit.root.document && kit.root.document.documentElement.dataset.theme === 'dark'); return { C, th: C ? C.THEMES[dark ? 'dark' : 'light'] : null }; };
  function figure(x, kit) {
    const { el, tr } = kit, { C, th } = chartTheme(kit), r = figureOf(x, tr, C, th, 420, 300);
    if (r.error) return el('div', { class: 'rfig' }, el('p', { class: 'later-note', text: r.error }));
    return el('figure', { class: 'rfig' }, el('div', { class: 'svgbox', svg: r.svg }), el('figcaption', {}, el('b', { text: tr('Figure 1.') + ' ' }), r.caption), kit.editLink ? kit.editLink() : null);
  }

  /* ---------------- the Result page ---------------- */
  function view(p, kit) {
    const { el, tr } = kit, x = read(p), ck = noteLines(x, tr);
    return { words: [wordsOf(x, tr)], table: el('div', {}, tableEl(el, tableOf(x, tr, two)), ck.length ? el('h3', { class: 'ckh', text: tr('Checks') }) : null, ck.length ? el('ul', { class: 'chk' }, ck.map(t => el('li', { text: t }))) : null), figure: figure(x, kit) };
  }
  /* what the method controls, in plain words (the Test column of All the details and the Report) */
  const controls = (x, tr) => (x.fdr ? tr('The false discovery rate: the expected share of false positives among the tests called discoveries')
    : tr('The family-wise error rate: the chance of even one false positive among the tests'));
  const HOW = {
    holm: 'Holm step-down adjustment (Holm 1979)', bonferroni: 'Bonferroni adjustment: each P times the number of tests', sidak: 'Sidak adjustment: 1 − (1 − P) to the power of the number of tests (Sidak 1967)',
    hochberg: 'Hochberg step-up adjustment (Hochberg 1988)', hommel: 'Hommel adjustment (Hommel 1988)',
    fixed_sequence: 'Fixed-sequence testing: each test at the full α in the order of the rows, stopping at the first test not significant or with no P value (Maurer, Hothorn and Lehmacher 1995)',
    benjamini_hochberg: 'Benjamini-Hochberg step-up procedure (Benjamini and Hochberg 1995)', benjamini_yekutieli: 'Benjamini-Yekutieli procedure, valid under any dependence (Benjamini and Yekutieli 2001)',
    benjamini_krieger_yekutieli: 'Two-stage Benjamini-Krieger-Yekutieli procedure (Benjamini, Krieger and Yekutieli 2006)',
    storey_q: 'Storey q-values, the share of tests whose null hypothesis is true estimated at λ = 0.5 (Storey 2002)' };
  const how = (x, tr) => tr(HOW[x.T] || NAMES[x.T] || x.T);
  function details(p, kit) {
    const { el, tr, trn, kv } = kit, x = read(p), pr = x.pr, rows = [[tr('Method'), how(x, tr)], [tr('Controls'), controls(x, tr)]];
    rows.push([x.fdr ? tr('False discovery rate') : tr('Significance level'), String(x.alpha)]);
    if (x.T === 'storey_q' && fin(pr.pi0)) rows.push([tr('Share of true null hypotheses (π₀)'), String(Number(pr.pi0.toPrecision(4)))]);
    if (x.T === 'benjamini_krieger_yekutieli' && fin(pr.m0Estimate)) rows.push([tr('True null hypotheses, estimated at the first stage'), String(pr.m0Estimate)]);
    if (x.stop !== null) rows.push([tr('Stopped at'), x.items[x.stop].gap ? tr('{t}, which has no P value', { t: label(x.items[x.stop], tr) }) : label(x.items[x.stop], tr)]);
    rows.push([tr('Tests'), String(x.items.length)]);   /* every row of the table, a fixed sequence's row with no P value too (fix round 2) */
    const exact = v => R.P.exact(v, '', false), t = tableOf(x, tr, exact);
    return { data: [el('h3', { text: tr('P values') }), tableEl(el, t)], test: [el('h3', { text: tr('Test') }), kv(rows)],
      entered: trn(p.result.data.entered || x.m, '1 test', '{n} tests'), analysed: trn(x.tested, '1 test', '{n} tests'), unit: tr('Test') };
  }

  /* ---------------- the report (families/registry.js reportDoc) ---------------- */
  function ofReport(c, kit) {
    const m = c.measures[0], r = kit.R(c, m), g = r.input && r.input.groups && r.input.groups[0], x = facts(r.primary.result, c.test, g ? g.values : [], famOf(r.unit));
    x.mm = m; x.left = r.unit && fin(r.unit.leftMissing) ? r.unit.leftMissing : 0;
    return x;
  }
  const METHOD = {
    holm: 'the Holm step-down method (Holm 1979), which controls the family-wise error rate under any dependence between the tests',
    bonferroni: 'the Bonferroni method, which controls the family-wise error rate under any dependence between the tests',
    sidak: 'the Sidak method (Sidak 1967), which controls the family-wise error rate for independent tests',
    hochberg: 'the Hochberg step-up method (Hochberg 1988), which controls the family-wise error rate for independent or positively dependent tests',
    hommel: 'the Hommel method (Hommel 1988), which controls the family-wise error rate for independent or positively dependent tests',
    fixed_sequence: 'fixed-sequence testing (Maurer, Hothorn and Lehmacher 1995) in the order of the rows, which the authors state was fixed before the data were seen, each test at the full α and stopping at the first test not significant or with no P value, which controls the family-wise error rate',
    benjamini_hochberg: 'the Benjamini-Hochberg procedure (Benjamini and Hochberg 1995), which controls the false discovery rate for independent or positively dependent tests',
    benjamini_yekutieli: 'the Benjamini-Yekutieli procedure (Benjamini and Yekutieli 2001), which controls the false discovery rate under any dependence',
    benjamini_krieger_yekutieli: 'the two-stage Benjamini-Krieger-Yekutieli procedure (Benjamini, Krieger and Yekutieli 2006), which controls the false discovery rate for independent tests',
    storey_q: 'Storey q-values (Storey 2002), with the share of tests whose null hypothesis is true estimated at λ = 0.5, which estimate and, for many tests, control the false discovery rate (Storey, Taylor and Siegmund 2004)',
  };
  const reportDoc = {
    results(c, kit) {
      const { tr } = kit, x = ofReport(c, kit), t = tableOf(x, tr, v => R.P.cell(v, '', false));
      const body = [wordsOf(x, tr)].concat(noteLines(x, tr), x.left ? [tr('{k} rows were left out because the P value was missing.', { k: x.left })] : []).join(' ');
      return { tables: [{ columns: t.head, rows: t.rows }], paragraphs: [body, tr('How the test was chosen, the checks and the methods are in the supplementary information.')], screenOnly: [1] };
    },
    methodsFirst(c, kit) {
      const { rich } = kit, x = ofReport(c, kit);
      return rich(x.fdr ? 'A family of {n} P values, marked as screening in the sealed plan, was adjusted together. ' : 'A family of {n} P values was adjusted together. ', { n: x.m + x.left });
    },
    methodSentence(c, kit, version) {
      const x = ofReport(c, kit), v = { m: kit.tr(METHOD[x.T] || NAMES[x.T]), a: x.alpha, t: version };
      return version ? kit.tr('The P values were adjusted with {m}, at α = {a}, in Tally {t}.', v) : kit.tr('The P values were adjusted with {m}, at α = {a}, in Tally.', v);
    },
    usedSentence(c, kit) {
      const { tr } = kit, x = ofReport(c, kit);
      if (x.T === 'fixed_sequence' && x.items.some(q => q.gap)) return tr('{used} of {all} tests were tested before the sequence stopped.', { used: x.tested, all: x.m + x.left });
      return x.left ? tr('{used} of {all} tests had a P value and were used.', { used: x.m, all: x.m + x.left }) : '';   /* all used: the count is said once, in the first sentence (no clutter) */
    },
    figure(c, kit) { return { label: kit.tr('Figure 1.'), caption: capOf(ofReport(c, kit), kit.tr) }; },
    unitSentence(c, kit) { return kit.tr('Each row was one test of the family.'); },
    groupsUnit(c, kit) { return kit.tr('{n} tests, the test the unit.', { n: ofReport(c, kit).m }); },
    unitWords(c, kit) { return { one: kit.tr('test'), many: kit.tr('tests') }; },
    methodName(c, kit) { return kit.tr(METHOD[c.test] || NAMES[c.test] || c.test); },
    testRow(c, kit) { const x = ofReport(c, kit); return how(x, kit.tr) + '. ' + controls(x, kit.tr); },
    checkRows(c, kit) {
      const { tr, row } = kit, x = ofReport(c, kit), notes = noteLines(x, tr);
      return [row(tr('Dependence between the tests'), notes.length ? notes.join(' ') : tr('This method holds under any dependence between the tests'))];
    },
    effectRows(c, kit) {
      const { tr, row } = kit, x = ofReport(c, kit), pr = x.pr;
      if (x.T === 'storey_q' && fin(pr.pi0)) return [row(tr('Share of true null hypotheses (π₀)'), String(Number(pr.pi0.toPrecision(4))))];
      return [];
    },
    draw(inp, pageW, kit) {
      const { tr } = kit, m = inp.plan.measures[0], r = m && inp.results[m.key], pr = r && r.primary && r.primary.result;
      if (!pr || !pr.ok) return { ok: false, none: true, reason: tr('no figure is drawn for this test') };
      const g = r.input && r.input.groups && r.input.groups[0], x = facts(pr, r.primary.test, g ? g.values : [], famOf(r.unit)), { C, th } = chartTheme(kit, true), w = Math.min(pageW, 120), h = Math.round(w * 300 / 420 * 10) / 10, fg = C ? figureOf(x, tr, C, th, 420, 300) : null;
      if (!fg || fg.error) return { ok: false, none: true, reason: tr('no figure is drawn for this test') };
      return { ok: true, svg: fg.svg.replace('<svg ', `<svg width="${w}mm" height="${h}mm" `).replace(/ width="420" height="300"/, ''), page: { w, h } };
    },
  };

  R.register({ id: 'padjust', tests: TESTS, names: NAMES, fits, runs, view, details, input, plans, named, planWords, planCompares, planCount, plannedAs, asks, gather, screen, reportDoc, noteLines,
    buildOptions, listOnly: true, idHead: 'Test', checkSeal, links });
})(typeof window !== 'undefined' ? window : globalThis);
