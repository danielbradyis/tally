/* Tally Analyse and Result (Oscail Institute), design analyse A2 (released 22 Nov 2026): A-1 what would you like to do (the
   data, the planned test, the extra checks), A-2 the chosen test and its conditions, A-3 the result (text on the left,
   figure and legend on the right, Daniel's Round 19 layout) and A-3b all the details.
   The test is the planned one (TallyPlan.analysis: from the question flow, the test the flow's own chooser picked). It
   is run exactly as planned (test, significance level, two-sided, Holm, every pair or each group against one), or,
   where this trial version cannot run it, the page says so in one line and runs nothing in its place (Daniel's
   manager, 22 Nov 2026; pipeline/tally-v2/QUESTIONS.md). Numbers come only from the engine (window.TallyEngine through
   TallyEngineAdapter: welchanova, welch, kruskal or mannwhitney; permutation and the rank test as extra checks;
   onesample for each mean); the figure from the figure code (TallyFigures.make). Nothing is computed here except
   counting rows. At Run the data are fingerprinted with the seal's canonical form (TallySeal).
   Extra checks are labelled "Extra checks, not planned in advance" (Round 21). MIT License, Copyright (c) 2026 Daniel Brady. */
(function (root) {
  'use strict';
  /* the test the engine ran is the planned one: the same id, or the engine's id the hand-over maps the chooser's to (two-way ANOVA with a start
     value runs as the two-way ANCOVA, ancova2; handover.js factorsFamily; job dead-paths-3b, 6 Dec 2026) */
  const RUNS_AS = { twoway: ['ancova2'] };
  const { el } = root.UI, { tr, trn } = root.TALLY_T, I = root.TallyIcons;
  const ic = (n, cls) => el('span', { class: 'i' + (cls ? ' ' + cls : ''), svg: I.svg(n) });
  const PL = () => root.TallyPlan;
  /* the small (i) that opens a test's one-page sheet (one-pager.js, job info-symbol); null where the page has no sheet for it */
  /* note: the one sentence on what this result's P value means (pMeaningText), shown inside the (i) sheet, never in the Result or the Report */
  const infoBtn = (id, note) => (root.TallyOnePager ? root.TallyOnePager.button(id, NAME(id), note || '') : null);
  let state = { pid: null, step: 'pick', details: false };
  /* the list of tests opened from outside the page ("Choose test" in the right panel): shown at the next render, even where a result is */
  let listNext = false;
  /* each test's words, its view and its details come from its family file (families/registry.js) */
  const decimalsOf = (X, t, j) => (root.TallyResultFamilies && root.TallyResultFamilies.places ? root.TallyResultFamilies.places(X, t, j) : X.decimals(t, j));   /* counts 4e-3 as 3 decimals (registry.js; trial-gaps c) */
  const lowName = t => (root.TallyResultFamilies && root.TallyResultFamilies.lowName ? root.TallyResultFamilies.lowName(t) : String(t).toLowerCase());
  const fams = () => root.TallyResultFamilies || null, NAME = id => { const R = fams(); return R ? R.name(id) : null; };
  /* the test for a plan from before the question flow, by the number of groups (the Welch family): its family's */
  const oldPlan = k => { const R = fams(); return R ? R.oldPlan(k) : null; };
  /* how many values each unit gives for a test (its family's perUnit: 2 for a paired test, else 1) */
  /* one rate per unit (handover.js rateRun, job dead-paths-3a): what the test compared is each one's rate, in the measure's unit per time unit
     (never the measure's own unit); on the log scale, in log units per time unit, read as a percentage change 100(e^b - 1) */
  const rateData = b => {
    const q = b && b.rate; if (!q) return {};
    const u = q.log ? tr('log units per {t}', { t: q.time }) : q.unit ? tr('{u} per {t}', { u: q.unit, t: q.time }) : tr('per {t}', { t: q.time });
    return { measure: tr('{m} rate', { m: q.of }), unit: u, unitShort: u, rate: Object.assign({}, q) };
  };
  const ratePairs = pr => root.TallySeveral.ratePairs(pr);   /* several.js: the Result page's and the report's one reader */
  /* a test only ever picked from the list (families/blocks.js listOnly: the block designs) is never set against Tally's choice (fix round 1 of job stats-g3-s1) */
  const listOnly = id => { const R = fams(), F = R && R.of(id); return !!(F && F.listOnly); };
  const perUnit = (id, input) => { const R = fams(), F = R && R.of(id); return F && F.perUnit ? F.perUnit(id, input) : 1; };
  /* the test the engine ran is the planned one: the same id, or the engine id of a route the planned test runs by (a share of yes per holder:
     the GEE logistic model, families/registry.js routes; job dead-paths-e2, 6 Dec 2026) */
  const ranAs = (test, an) => test === an.id || (RUNS_AS[an.id] || []).includes(test) || (!!an.via && an.via === test && !!fams() && fams().ranFor(test, an.id, 'share'));   /* a route only when the plan runs by it (plan.js via: a share per holder) */
  /* the kind of input a test takes (groups, paired, one, repeated, factors, variables, table), from its family's entry */
  const isKind = (id, kind) => { const R = fams(), T = R && R.test(id); return !!T && T.input.kind === kind; };
  /* a number with d decimals; one that is not zero is never shown as 0.00: it gets enough decimals for 2 significant figures
     (a mean of 0.0045 typed as 4e-3 and 5e-3; trial-gaps c, 5 Dec 2026, as sheet.js cellDecimals does in the sheet) */
  /* a value below 1e-10 in size is rounding noise of a sum (a Friedman pair of 0.000000000000; review of job dead-paths-e2): d places, never 12 */
  const placesFor = (v, d) => (v !== 0 && Math.abs(v) >= 1e-10 && Math.abs(v) < 0.5 * Math.pow(10, -d) ? Math.min(12, Math.max(d, 1 - Math.floor(Math.log10(Math.abs(v))))) : d);
  const f = (v, d = 2) => (typeof v === 'number' && Number.isFinite(v) ? v.toFixed(placesFor(v, d)) : '');
  /* below 0.001 the sentence form, "< 0.001 (0.000099)" (job figure-words, 5 Dec 2026; registry.js P.text); the words are bounded where drawn (PB) */
  const pTxt = (p, shown) => (Number.isFinite(p) && p < 0.001 && root.TallyResultFamilies ? root.TallyResultFamilies.P.text(p, shown) : shown ? shown : f(p, 4));
  const PB = w => (typeof w === 'string' && root.TallyResultFamilies ? root.TallyResultFamilies.P.main(w) : w);

  /* the data for the analysis, from the datasheet and the plan: rows of [id, group, value, mark]. id: the test picked from the
     list of tests (test-list.js), whose family may read the sheet its own way; left out, the plan's test */
  function gather(p, want) {
    const t = root.TallyApp.table(), X = root.TallySheet; if (!t || !t.meta) return { reason: tr('The datasheet has no column details.') };
    if (X.pending && X.pending(t)) return { reason: tr('Confirm the column names first.'), pending: true };   /* new data, not yet confirmed in the right panel (sheet.js arrive) */
    const a = p.plan.answers, groupNames = PL().groupsOf(a);
    /* a test whose data are not groups in rows (two variables, a table) reads the sheet itself: its family's gather(ctx, kit) gives the same record */
    const an0 = want ? { id: want } : a.flow ? PL().analysis(a) : null, Fm = an0 && an0.id && fams() ? fams().of(an0.id) : null;
    /* own: the family counts its own columns (two variables are not two groups), so the plan's number of groups is not checked against them (blocked) */
    if (Fm && Fm.gather) { const g = Fm.gather({ t, X, a, labels: root.TallyHandover.forSheet(t.meta), groupNames, sealed: p.plan.sealed || null, test: an0.id, picks: picksOf(p, an0.id) }, kit()); if (!g.reason) g.own = true; return g; }
    /* which columns are read is the hand-over's rule (handover.js), the same for the result and the report */
    const sheet = { cols: t.cols.map(c => ({ name: c.name, cells: c.cells.slice(0, t.rows) })), labels: root.TallyHandover.forSheet(t.meta) };   /* the right panel's labels once it has labelled the sheet (pots, cages), else the sheet's old record */
    /* two factors: the second one's column as the user labelled it, never by its name (handover.js withSecond) */
    const ch0 = a.flow && a.flow.choice, two = want ? isKind(want, 'factors') : ch0 && ch0.factors === 'two';
    if (two) sheet.labels = root.TallyHandover.withSecond(sheet.labels, t.meta);
    /* the plan's measure is a name the user typed in the questions: when no column carries it, the first measure column is shown, as before */
    const named = String(a.measure || '').trim();
    let w = root.TallyHandover.find({ cols: sheet.cols, labels: sheet.labels, options: named ? { order: groupNames, measure: named } : { order: groupNames } });
    if (!w.ok && w.reason === 'measure_not_found') w = root.TallyHandover.find({ cols: sheet.cols, labels: sheet.labels, options: { order: groupNames } });
    /* a paired or repeated sheet with one column per condition (Before, After; T0, T1, T2): each column is a condition, each row one unit (step 3, 29 Nov 2026) */
    if (w.ok && w.wide && sheet.labels.sheet.paired === true && (w.measures || []).length >= 2) return gatherWide(t, X, w, sheet, named, groupNames, true);
    /* one column for each group, the units in one column not those in the next (the hand-over reads it so: handover.js build, "the columns are the groups"; fix round, 3 Dec 2026) */
    if (w.ok && w.wide && (w.measures || []).length >= 2) return gatherWide(t, X, w, sheet, named, groupNames, false);
    /* a measurement and no group column: the reason stays, and the tests that read their own columns (a designed experiment: its factors) are
       still listed below it (pickPage, job stats-g3-s2) */
    if (w.ok && w.group < 0 && !w.wide) return { reason: tr('Mark a group column and a measurement column in the datasheet.'), noGroup: true, sheet, rows: [], order: [], holder: '', measureCol: t.cols[w.measure].name };
    /* no measurement column but factor columns with values (2 at least): the tests that need none (an optimal design, a robust parameter design) are
       still listed (job stats-g3-s3); one column alone keeps the plain page with its way to the datasheet (J6 point 110) */
    if (!w.ok && t.cols.filter(c => String(c.name == null ? '' : c.name).trim() && c.cells.slice(0, t.rows).some(v => String(v == null ? '' : v).trim())).length >= 2) return { reason: tr('Mark a group column and a measurement column in the datasheet.'), noGroup: true, sheet, rows: [], order: [], holder: '', measureCol: '' };
    if (!w.ok || w.group < 0) return { reason: tr('Mark a group column and a measurement column in the datasheet.') };
    /* several measurement columns and none named by the plan: this page analyses one. The same measurement on
       several dates is never analysed for one date alone (the dates belong to the same ones measured); with
       different measurements, the ones not analysed are named on the page */
    const others = named && t.cols[w.measure] && String(t.cols[w.measure].name).trim() === named ? [] : (w.measures || []).filter(j => j !== w.measure).map(j => t.cols[j].name);
    if ((w.measures || []).length > 1 && sheet.labels.sheet.differs === 'when') return { reason: tr('The datasheet holds the same measurement on {n} dates ({cols}). A result for one date alone would leave the others out, so nothing is run here.', { n: w.measures.length, cols: w.measures.map(j => t.cols[j].name).join(', ') }) };
    const id = w.id, g = w.group, y = w.measure;
    /* the labels say they shared a holder (a pot, a cage) and a column says which: the holder is what is counted
       here, as the hand-over counts it (the right panel's questions; Checking work 4) */
    const hc = sheet.labels.sheet.together === true && w.holder >= 0 ? w.holder : -1;
    const rows = [];
    for (let r = 0; r < t.rows; r++) {
      const grp = String(t.cols[g].cells[r] || '').trim(), v = String(t.cols[y].cells[r] || '').trim();
      if (!grp && !v) continue;
      /* a row the labels leave out (the panel's "Yes, remove it from the analysis") is shown as left out, as a mark is */
      const lab = (sheet.labels.sheet.left || []).find(x => x.row === r && (x.col === undefined || x.col === y || (id >= 0 && x.col === id)));
      const mk = X.mark(t, r, y) || (id >= 0 ? X.mark(t, r, id) : null) || (lab ? { kind: 'out', text: lab.text || '' } : null);
      rows.push({ row: r, id: id >= 0 ? String(t.cols[id].cells[r] || '') : String(r + 1), group: grp, value: v, holder: hc >= 0 ? String(t.cols[hc].cells[r] || '').trim() : '', mark: mk && (mk.kind === 'out' || mk.kind === 'died') ? mk : null });
    }
    const order = groupNames.length && groupNames.every(n => rows.some(x => x.group === n)) && rows.every(x => groupNames.includes(x.group)) ? groupNames : [...new Set(rows.map(x => x.group))];
    const head = X.header(t, y);
    const nm = root.TallyNames ? root.TallyNames.measure(t, y) : null;   /* the title row's name and unit (names.js), as every page shows them */
    return { sheet, rows, order, measure: nm && nm.name ? nm.name : head[0], unit: head[3], unitShort: nm ? nm.unit : PL().unitShort(head[3]), groupCol: t.cols[g].name, measureCol: t.cols[y].name, decimals: decimalsOf(X, t, y), others, holder: hc >= 0 ? String(t.cols[hc].name).replace(/\s*\([^)]*\)\s*$/, '') : '' };
  }
  /* paired: a row is one unit, measured under every column. Not paired: every filled cell is a unit of its own, so it has its own id (the
     column's name and the row), a shorter column is a smaller group, and no id or holder column is read, as the hand-over reads none */
  function gatherWide(t, X, w, sheet, named, groupNames, paired) {
    const js = w.measures, names = js.map(j => String(t.cols[j].name).trim()), id = paired ? w.id : -1, rows = [];
    for (let r = 0; r < t.rows; r++) {
      if (js.every(j => !String(t.cols[j].cells[r] || '').trim())) continue;
      const lab = (sheet.labels.sheet.left || []).find(x => x.row === r && (x.col === undefined || js.includes(x.col) || (id >= 0 && x.col === id)));
      for (const j of js) {
        const own = paired ? null : (sheet.labels.sheet.left || []).find(x => x.row === r && (x.col === undefined || x.col === j));
        const mk = X.mark(t, r, j) || (id >= 0 ? X.mark(t, r, id) : null) || ((paired ? lab : own) ? { kind: 'out', text: (paired ? lab : own).text || '' } : null);
        const value = String(t.cols[j].cells[r] || '').trim(), group = String(t.cols[j].name).trim();
        if (!paired && !value && !mk) continue;
        rows.push({ row: r, id: !paired ? group + ' ' + (r + 1) : id >= 0 ? String(t.cols[id].cells[r] || '') : String(r + 1), group, value, holder: '', mark: mk && (mk.kind === 'out' || mk.kind === 'died') ? mk : null });
      }
    }
    const head = X.header(t, js[0]), order = groupNames.length === names.length && groupNames.every(n => names.includes(n)) ? groupNames : names;
    return { sheet, rows, order, wide: true, paired, measure: named || tr('Measurement'), unit: head[3], unitShort: PL().unitShort(head[3]), groupCol: paired ? tr('Condition') : tr('Group'), measureCol: named || tr('Measurement'), decimals: decimalsOf(X, t, js[0]), others: [], holder: '' };
  }
  /* (a family that reads the sheet itself marks a row its test does not use: a unit without a value on every occasion, families/mixed.js) */
  const used = d => d.rows.filter(x => !x.mark && !x.unused && x.value !== '');

  /* the planned analysis for these data. From the question flow it is the plan's own; a plan from before the flow
     takes the Welch family for the groups in the datasheet, as it always did. */
  /* Until the questions are finished the plan has no test: the Welch family it would take for the groups ignores a
     pairing or repeats, so none is offered (walk, 29 Nov 2026, problem 8). */
  const repeated = l => { const sh = l && l.sheet; if (!sh) return false; const dd = [].concat(sh.differs || [], sh.differsAll || []); return dd.includes('when') || dd.includes('measurements') || sh.readings === 'several' || (sh.layout !== 'wide' && (l.cols || []).some(c => c && c.role === 'date')) || (sh.layout === 'wide' && sh.paired !== false && (l.cols || []).filter(c => c && c.role === 'measure').length > 1); };   /* columns marked as independent groups (paired: false, the test bar's quick.js) are not repeats (8 Dec 2026) */
  const waiting = p => { const Q = root.TallyQuestions; const t = root.TallyApp && root.TallyApp.table(); return !!(Q && Q.finished && t && t.meta && repeated(t.meta.labels) && !p.plan.answers.flow && !Q.finished(p.id)); };   /* only a sheet the right panel has labelled as before and after, over time or repeated: a plan from before the flow keeps its table */
  const planned = (p, d) => {
    const a = p.plan.answers;
    if (p.mode === 'plan' && waiting(p)) return null;
    if (a.flow) return PL().analysis(a);
    const L = d && d.sheet && d.sheet.labels, cols = d && d.sheet && d.sheet.cols;
    const k = (d.order || PL().groupsOf(a) || []).length;
    if (L && L.sheet && L.sheet.layout === 'wide' && L.sheet.paired === true && k >= 2) {
      const mCols = Array.isArray(L.cols) ? L.cols.map((c, j) => (c && c.role === 'measure' ? j : -1)).filter(j => j >= 0) : [];
      const pairedBinary = mCols.length >= 2 && (
        mCols.every(j => L.cols[j] && L.cols[j].sort === 'yesno') ||
        (Array.isArray(cols) && mCols.every(j => {
          const vs = cols[j] && Array.isArray(cols[j].cells) ? cols[j].cells.map(v => String(v == null ? '' : v).trim().toLowerCase()).filter(Boolean) : [];
          return vs.length >= 2 && vs.every(v => /^(yes|no|y|n|true|false|t|f|1|0)$/.test(v));
        }))
      );
      if (pairedBinary) {
        return k === 2 ? { id: 'mcnemar', test: NAME('mcnemar') || "McNemar's exact test", alpha: 0.05, canRun: true, k }
          : { id: 'cochranq', test: NAME('cochranq') || "Cochran's Q test", alpha: 0.05, canRun: true, k };
      }
      return k === 2 ? { id: 'pairedt', test: NAME('pairedt') || 'Paired t-test', alpha: 0.05, canRun: true, k }
        : { id: 'rmanova', test: NAME('rmanova') || 'Repeated-measures ANOVA', alpha: 0.05, canRun: true, k };
    }
    if (L && L.sheet && L.sheet.together === true && Array.isArray(L.cols) && L.cols.some(c => c && c.role === 'holder') && k >= 2) {
      return k === 2 ? { id: 'nestedt', test: NAME('nestedt') || 'Nested t-test', alpha: 0.05, canRun: true, k }
        : { id: 'nestedanova', test: NAME('nestedanova') || 'Nested ANOVA', alpha: 0.05, canRun: true, k };
    }
    if (L && Array.isArray(L.cols) && k >= 2) {
      if (L.cols.some(c => c && c.role === 'covariate')) {
        return { id: 'ancova', test: NAME('ancova') || 'Analysis of covariance (ANCOVA)', alpha: 0.05, canRun: true, k };
      }
      if (L.cols.some(c => c && c.role === 'given') && L.cols.some(c => c && c.role === 'date')) {
        return { id: 'mixedanova', test: NAME('mixedanova') || 'Mixed between-within ANOVA', alpha: 0.05, canRun: true, k };
      }
      if (L.cols.some(c => c && c.role === 'given') && L.cols.some(c => c && c.role === 'start')) {
        return { id: 'additive', test: NAME('additive') || 'Additive model (a general linear model with no interaction)', alpha: 0.05, canRun: true, k };
      }
      const nFac = L.cols.filter(c => c && (c.role === 'given' || (c.role === 'kind' && c.compare !== 'allow'))).length;
      if (L.cols.some(c => c && c.role === 'event')) {
        if (nFac >= 2) return { id: 'coxinteraction', test: NAME('coxinteraction') || 'Cox proportional-hazards model with two factors and their interaction', alpha: 0.05, canRun: true, k };
        return { id: 'kaplanmeier', test: NAME('kaplanmeier') || 'Kaplan-Meier curves and the log-rank test', alpha: 0.05, canRun: true, k };
      }
      if (nFac >= 2) {
        const mc = L.cols.find(c => c && c.role === 'measure');
        if (mc && mc.sort === 'order') return { id: 'ordinal2', test: NAME('ordinal2') || 'Proportional-odds model with both questions and their interaction (cumulative odds ratios)', alpha: 0.05, canRun: true, k };
        if (mc && mc.sort === 'yesno') return { id: 'logit2', test: NAME('logit2') || 'Logistic model with both questions and their interaction (odds ratios)', alpha: 0.05, canRun: true, k };
        if (mc && mc.sort === 'count') return { id: 'nbtwoway', test: NAME('nbtwoway') || 'Negative binomial model with both questions and their interaction (rate ratios)', alpha: 0.05, canRun: true, k };
        return { id: 'twoway', test: NAME('twoway') || 'Two-way ANOVA', alpha: 0.05, canRun: true, k };
      }
    }
    if (L && Array.isArray(L.cols) && Array.isArray(cols)) {
      const mIdx = L.cols.findIndex(c => c && c.role === 'measure');
      const mCol = mIdx >= 0 ? L.cols[mIdx] : null;
      const vals = mIdx >= 0 && cols[mIdx] && Array.isArray(cols[mIdx].cells)
        ? cols[mIdx].cells.map(v => String(v == null ? '' : v).trim()).filter(Boolean)
        : [];
      const uniq = [...new Set(vals.map(v => v.toLowerCase()))];
      const isBinary = (mCol && mCol.sort === 'yesno') || (uniq.length === 2 && uniq.every(v => /^(yes|no|y|n|true|false|t|f|1|0|present|absent|alive|dead|pass|fail|positive|negative|\+|-)$/.test(v)));
      const isCatText = (mCol && mCol.sort === 'category') || (uniq.length >= 2 && uniq.length <= 8 && vals.some(v => Number.isNaN(Number(v))));
      if (isBinary && k === 2) return { id: 'fisher', test: NAME('fisher') || "Fisher's exact test", alpha: 0.05, canRun: true, k };
      if ((isBinary && k > 2) || isCatText) return { id: 'chisq', test: NAME('chisq') || 'Pearson chi-square test', alpha: 0.05, canRun: true, k };
    }
    return PL().analysis(Object.assign({}, a, { groups: d.order || PL().groupsOf(a) }));
  };
  /* the datasheet's group the plan's control names: the same name, capitals and spaces aside (the user typed it in the questions; two groups never
     differ in capitals alone, handover.js names_differ_only_in_case), else '' */
  const sheetGroup = (c, order) => { const k = s => String(s).replace(/\s+/g, ' ').trim().toLowerCase(); return (order || []).find(g => k(g) === k(c)) || ''; };
  /* why the planned test is not run, in one line; null when it can be run. Nothing else is ever run in its place. */
  function blocked(p, d, an) {
    if (!p.plan.answers.flow) return null;
    if (!an) return tr('Your plan names no test yet, so Tally runs none.');
    if (an.none) return an.describe ? tr('No test was planned: your plan describes the values.') : tr('No test was planned for your answers, so Tally runs none.');
    if (!an.canRun) return tr('Your planned test is: {t}. This version of Tally cannot run it yet, and it runs no other test in its place.', { t: an.test });
    if (d.own) return null;
    if (d.order.length !== an.k) return tr('Your plan compares {k} groups and the datasheet has {n}. Tally runs only the planned test, so it runs none.', { k: an.k, n: d.order.length });
    if (an.control && !sheetGroup(an.control, d.order)) return tr('Your plan compares each group with {c}, and the datasheet has no group of that name. Tally runs only the planned test, so it runs none.', { c: an.control });
    return null;
  }

  /* The test picked from the list (test-list.js) while it is being chosen: the plan's choice with that test in place of its own, so the
     plan's own rules (plan.js analysis: can this version run it as chosen) say whether it can be run, and the hand-over reads the plan's
     other answers as it does for the planned test. A plan with no choice (a plan from before the question flow) gives the bare choice. */
  /* the fields of the "You chose" page kept on the project by test (p.picks; keepPicks below) when there is no plan's choice to keep them on (job stats-g3-s2) */
  const picksOf = (p, id) => { const q = p && p.picks && typeof p.picks === 'object' && !Array.isArray(p.picks) && Object.prototype.hasOwnProperty.call(p.picks, id) ? p.picks[id] : null; return q && typeof q === 'object' ? q : {}; };
  /* the plan's choice wins: picks are only a starting point for a field the plan does not hold (fix round 1 of job stats-g3-s2) */
  function choiceFor(p, id, k) { return Object.assign({}, picksOf(p, id), choiceBase(p, id, k)); }
  function choiceBase(p, id, k) {
    const c = p.plan.answers.flow && p.plan.answers.flow.choice;
    if (c && c.id === id) return c.family && c.several && c.several.items[0] && c.several.items[0].choice ? c.several.items[0].choice : c;   /* several results: the main result's own choice (qflow.js several) */
    const N = (root.TrialChoice && root.TrialChoice.TEST_NAMES) || {};
    /* k: how many groups or conditions the datasheet holds, which is what the picked test is run on */
    const GROUPED_VARS = ['ancova', 'additive', 'kaplanmeier', 'stratlogrank', 'coxinteraction', 'vialfrailty', 'icluster', 'clusteredcat', 'catslope', 'typical_error', 'cox3', 'logit2', 'logit3', 'ordinal2', 'ordinal3', 'nbtwoway', 'nbthreeway'];
    const counts = ['groups', 'paired', 'repeated', 'factors', 'table'].some(x => isKind(id, x)) || GROUPED_VARS.includes(id);   /* grouped variables tests (ANCOVA, survival, multi-factor GLMs) need their group count k */
    /* no plan from the questions (a quick analysis): the picked test as the chooser names it, on the groups the datasheet holds, nothing added,
       so the plan's own rule (plan.js analysis: the chooser's name, the family's plans) can say yes to a test that fits (fix round, 3 Dec 2026) */
    const o = Object.assign({}, c || {}, { id, name: N[id] || '', factors: isKind(id, 'factors') ? 'two' : 'one', log: /^log(?!rank|isticgrowth)/.test(id), unsupported: '', describe: false }, counts ? { k } : isKind(id, 'variables') ? { k: 0 } : {});
    /* a test of groups of different ones (Welch, Student, Mann-Whitney, ANOVA ...) allows for nothing: the plan's columns to allow for (start
       batch, sex) and its covariate are the plan's own test's, never a reason to refuse these (Daniel, 8 Dec 2026: independent groups across
       start batches are not repeated measures; Welch, Student and Mann-Whitney stay enabled). What is counted (holders) is kept */
    if (isKind(id, 'groups')) { delete o.blocks; delete o.blockRoles; delete o.start; }
    return o;
  }
  /* the analysis for a test: the plan's own when it is that test, else the plan's rules applied to the picked one */
  function analysisOf(p, d, id) {
    const a = p.plan.answers, an = planned(p, d);
    if (!id || (an && an.id === id)) return an;
    const GROUPED_VARS = ['ancova', 'additive', 'kaplanmeier', 'stratlogrank', 'coxinteraction', 'vialfrailty', 'icluster', 'clusteredcat', 'catslope', 'typical_error', 'cox3', 'logit2', 'logit3', 'ordinal2', 'ordinal3', 'nbtwoway', 'nbthreeway'];
    const keepGroups = !isKind(id, 'variables') || GROUPED_VARS.includes(id);
    return PL().analysis(Object.assign({}, a, { groups: keepGroups ? d.order : [], flow: Object.assign({ rows: [] }, a.flow, { choice: choiceFor(p, id, d.order.length) }) }));
  }
  /* what the hand-over gives for a test on these data (run uses it, and so does the list: a test is offered as one that can run only
     when the hand-over can set it up and its family says the input fits) */
  function handoverFor(p, d, an, id) {
    const fo = famOptions(p, id);
    return { fo, b: root.TallyHandover.build({ cols: d.sheet.cols, labels: d.sheet.labels, chosen: choiceFor(p, id, d.order.length),
      options: Object.assign({ order: d.order, measure: d.wide ? undefined : d.measureCol, control: an && an.control ? sheetGroup(an.control, d.order) || an.control : undefined }, fo) }) };
  }
  /* Can this test run on these data? { can: true } or { can: false, reason } in one plain line (test-list.js reason). The hand-over and the
     family's fits() decide; nothing is guessed from the test's name. engine: false when the hand-over could not say yet (the engine is loading). */
  function fit(p, id, dGroups) {
    const Lst = root.TallyTestList, R = fams(), T = R.test(id), F = R.of(id), s = PL().subj(p.plan.answers);
    let d = dGroups;
    if (F.gather) { try { d = gather(p, id); } catch (e) { d = { reason: tr('The datasheet could not be read for this test.') }; } }
    const labels = (d && d.sheet && d.sheet.labels) || (root.TallyApp.table() && root.TallyHandover.forSheet(root.TallyApp.table().meta)) || { cols: [] };
    const u = d && d.rows ? used(d).map(x => Number(x.value)).filter(Number.isFinite) : [];
    const measures = ((labels && labels.cols) || []).filter(c => c && c.role === 'measure').length, sh = (labels && labels.sheet) || {};
    /* one column for each group, the units of one column not those of the next (the hand-over's own test of it: handover.js locate, and paired) */
    const apart = sh.layout === 'wide' && sh.paired !== true && [undefined, 'given', 'kind'].includes(sh.differs) && measures >= 2;
    const facts = { many: s.many, one: s.one, k: d && d.order ? d.order.length : undefined, wide: !!(d && d.wide), apart, measures, positive: u.length ? u.every(x => x > 0) : undefined };
    const no = (code, b) => ({ can: false, code, reason: Lst.reason(id, T, Object.assign(facts, { code }, b && b.detail && typeof b.detail === 'object' ? { group: b.detail.group, units: b.detail.units, ucol: b.detail.column } : {}, b && typeof b.detail === 'string' ? { detail: b.detail } : {}), tr) });
    /* two measurements on each one (a correlation, agreement) are never read from two columns of different ones */
    if (apart && T.input.kind === 'variables' && id !== 'bartlett_box') return no('columns_hold_different_units');   /* Bartlett-Box F compares the columns as groups (job stats-g1-s2, 10 Dec 2026) */
    if (!d || d.reason) return no('');
    const an = analysisOf(p, d, id);
    if (d.sheet) {
      let h; try { h = handoverFor(p, d, an, id); } catch (e) { return no('error'); }
      if (!h.b.ok) return h.b.reason === 'engine_needed' ? (an && an.canRun ? { can: true, engine: false } : no('')) : no(h.b.reason, h.b);
      const miss = F.fits(id, h.b.input); if (miss) return no(miss);
      if (/^log(?!rank|isticgrowth)/.test(id) && facts.positive === false) return no('not_positive');
    }
    /* the sheet fits the test: the plan's own rules say whether this version can run it as the study was set up */
    return an && an.canRun ? { can: true } : { can: false, reason: tr('Tally cannot run this test for your study yet.') };
  }

  function render(host, ctx) {
    const p = ctx.project; if (!p) return;
    if (state.pid !== p.id) state = { pid: p.id, step: 'pick', details: false };
    const asked = listNext; listNext = false;
    /* a sealed plan is checked against its fingerprint before a family reads its marks (families/padjust.js checkSeal); the page is drawn again,
       as asked (the list stays the list), once it is */
    { const w = sealWait(p); if (w) w.then(() => { if (ctx.project !== p) return; if (asked) listNext = true; render(host, ctx); }); }
    if (asked) { state.step = 'pick'; state.browsed = true; }
    const d = gather(p);
    /* new data not yet confirmed (sheet.js arrive): no stored result, no test, only the reason (29 Nov 2026) */
    if (d.pending) return reasonPage(host, p, d.reason);
    /* Descriptives (descriptives.js): chosen in the test bar, or the plan names no test and describes the values; a test picked since takes the page back */
    const DS = root.TallyDescriptives;
    if (DS && !asked && state.step !== 'confirm' && !d.reason && DS.active(p)) return DS.resultPage(host, ctx);
    /* a datasheet check (sheet-checks.js) chosen in the bar: it reads the sheet itself, so a plan's reason does not stop it */
    const SC = root.TallySheetChecks;
    if (SC && !asked && state.step !== 'confirm' && SC.active(p)) return SC.resultPage(host, ctx);
    const an = d.reason ? null : planned(p, d), stop = d.reason ? null : blocked(p, d, an);
    /* a test picked from the list (the result says so: tallysChoice) stays shown while Tally's choice is what it was when it was run */
    const R = p.result, picked = !!(R && R.ok && ((R.tallysChoice && (R.tallysChoice.id || null) === (an ? an.id || null : null)) || (typeof R.listPick === 'string' && R.listPick === JSON.stringify((p.plan && p.plan.answers) || {}))));   // a list pick: while the plan's answers are what they were
    /* a test was just run and the plan has changed since: the planned test waits to be run, its page is the one shown (as before the list) */
    if (state.after && !asked && R && R.ok && !picked && !(d.reason || !an || ranAs(R.primary.test, an))) { state.step = 'confirm'; state.test = null; }
    if (picked && !asked && state.step !== 'confirm') return resultPage(host, ctx);
    /* a factor wholly tied to what is compared: the described page before anything else (J6 point 6) */
    if (!d.reason && !picked) { const tie = tiedOf(p, d, an); if (tie) return describePage(host, ctx, d, tie); }
    if (stop && !state.browsed) return host.replaceChildren(el('div', { class: 'pg res' }, el('h1', { class: 'big', text: tr('Result') }), el('h2', { class: 'rt', text: p.title }), el('p', { class: 'warnline', 'data-stop': '1', text: stop }),
      el('button', { type: 'button', class: 'lnk', text: tr('See all tests'), onclick: () => { state.browsed = true; state.step = 'pick'; render(host, ctx); } })));
    if (state.step === 'confirm' && !asked) return confirmPage(host, ctx);
    /* a result is shown only while it is the planned test's (a plan changed since then asks for a new run) */
    if (!asked && p.result && p.result.ok && (d.reason || !an || ranAs(p.result.primary.test, an))) return resultPage(host, ctx);
    return pickPage(host, ctx);
  }
  /* the page is shown from outside (the project list, the right panel): a test picked and then left alone does not hide the result that is there */
  function enter(host, ctx) {
    const p = ctx.project;
    if (p && state.pid === p.id && state.step === 'confirm' && p.result && p.result.ok && !listNext) state.step = 'pick';
    render(host, ctx);
    if (p && root.TallyPlanSeal && root.TallyPlanSeal.remind && !gather(p).reason) root.TallyPlanSeal.remind(host, ctx, () => render(host, ctx));
  }
  /* "Choose test" in the right panel (TS-W-9: always in reach): the list of tests at the next time the page is shown */
  const openList = () => { listNext = true; };
  /* what the "You chose" page's own fields set: on the plan's choice when the plan has one (as before: other families read it there), else on the
     project by test (picksOf), so a project with no plan from the questions keeps them too (job stats-g3-s2) */
  /* with a plan's choice, the picks kept before it are moved onto it (a field it already holds wins) and dropped from the project, so a stale pick
     can never override the plan (fix round 1 of job stats-g3-s2) */
  const BAD_KEY = new Set(['__proto__', 'constructor', 'prototype']);
  const keepPicks = (p, id, fields) => {
    if (BAD_KEY.has(id)) return;
    const c = p.plan.answers.flow && p.plan.answers.flow.choice, old = picksOf(p, id);
    if (c) {
      for (const k of Object.keys(old)) if (!BAD_KEY.has(k) && !Object.prototype.hasOwnProperty.call(c, k)) c[k] = old[k];
      Object.assign(c, fields);
      if (p.picks && typeof p.picks === 'object' && Object.prototype.hasOwnProperty.call(p.picks, id)) { delete p.picks[id]; if (!Object.keys(p.picks).length) delete p.picks; }
      return;
    }
    p.picks = Object.assign({}, p.picks && typeof p.picks === 'object' && !Array.isArray(p.picks) ? p.picks : {}); p.picks[id] = Object.assign({}, old, fields); };

  /* A-1 */
  function pickPage(host, ctx) {
    const p = ctx.project, d = gather(p), a = p.plan.answers, s = PL().subj(a), an = d.reason ? null : planned(p, d);
    /* nothing to run yet: the reason in plain words, and a way on to the datasheet (J6 point 110, Daniel's trial of
       3 Dec 2026: a red line and nothing else, "I've hit a dead end") */
    const toData = cls => el('button', { type: 'button', class: cls, text: tr('Go to the datasheet'), onclick: () => { if (ctx.go) ctx.go('data'); else if (root.TallyShell && root.TallyShell.go) root.TallyShell.go('data'); } });
    /* a measurement and no group column (a designed experiment's factors are not groups): the list first, those tests that read their own columns
       can run; the way to the datasheet is secondary, under it (job stats-g3-s2, fix round 1) */
    /* the list page only when at least one listed test can run on the sheet; otherwise the plain page below (J6 point 110) */
    const ng = d.reason && d.noGroup ? listNodes(host, ctx, d, null, s, !!p.plan.sealed, id => { state.step = 'confirm'; state.test = id; state.after = false; render(host, ctx); }, true) : null;
    if (ng && state.listRunnable) return host.replaceChildren(el('div', { class: 'pg res' }, el('h1', { class: 'big', text: tr('What would you like to do?') }),
      el('p', { class: 'why', text: state.listDesign ? tr('A designed experiment needs no group column: pick one of these tests. To compare groups, mark a group column in the datasheet.')
        : tr('These tests need no group column: pick one. To compare groups, mark a group column in the datasheet.') }),
      el('div', { class: 'tests' }, ...ng),
      el('p', {}, toData('btn'))));
    if (d.reason) return host.replaceChildren(el('div', { class: 'pg res' }, el('h1', { class: 'big', text: tr('What would you like to do?') }), el('p', { class: 'why', text: d.reason }), toData('btn primary')));
    { const tie = tiedOf(p, d, an); if (tie) return describePage(host, ctx, d, tie); }
    const live = g => d.rows.filter(x => x.group === g && !x.mark && x.value !== '');
    const counts = d.order.map(g => (d.holder ? new Set(live(g).filter(x => x.holder).map(x => x.holder)).size : live(g).length));
    const out = d.rows.filter(x => x.mark && x.mark.kind === 'out').length, died = d.rows.filter(x => x.mark && x.mark.kind === 'died').length;
    const unitWord = d.holder || (PL().unitIsHolder(a) ? tr('Cages') : cap(s.many));
    const SC = screenOf(an, d);   /* a family with its own screens (two variables): its words and its table */
    const lost = [out ? trn(out, '1 left out', '{n} left out') : '', died ? trn(died, '1 died', '{n} died') : ''].filter(Boolean).join(', ') || tr('None');
    const sealed = !!p.plan.sealed;
    const pickTest = id => { state.step = 'confirm'; state.test = id; state.after = false; render(host, ctx); };
    /* Tally's choice, then the other tests that can run, then the ones that cannot, each with its reason and still selectable (test-list.js) */
    /* while the questions wait Tally names no test of its own, and every test is still listed (Daniel, 8 Dec 2026: "things need to be there and available"); the line shows only when no list can be drawn */
    const tlist = listNodes(host, ctx, d, an, s, sealed, pickTest);
    const compare = el('div', { class: 'tests' }, !an && waiting(p) && !tlist.length ? el('p', { class: 'wait', 'data-wait': '1', text: tr('Answer the questions first') }) : null, ...tlist);
    host.replaceChildren(el('div', { class: 'pg res' },
      el('h1', { class: 'big', text: tr('What would you like to do?') }),
      /* no line about the user's own choices, such as which columns are analysed (Daniel, 30 Nov 2026: "no red line in the figures or results ... it's the users choice") */
      el('h2', { class: 'yd', text: tr('Your data') }),
      SC && SC.heads ? el('table', { class: 'ydata' }, el('thead', {}, el('tr', {}, SC.heads.map(x => el('th', { text: x })))), el('tbody', {}, el('tr', {}, SC.cells.map(x => el('td', { text: x })))))
      : el('table', { class: 'ydata' }, el('thead', {}, el('tr', {}, [tr('Columns'), tr('Groups'), d.holder ? tr('{u}: how many per group', { u: unitWord }) : tr('{u} per group', { u: unitWord }), tr('Values'), tr('Left out or died')].map(x => el('th', { text: x })))),
        el('tbody', {}, el('tr', {}, el('td', { text: `${d.groupCol}, ${d.measureCol}` + allowNote(d) }), el('td', { text: d.order.join(', ') }), el('td', { text: list(counts.map(String)) }), el('td', { text: an && fams() && fams().test(an.id) && fams().test(an.id).input.kind === 'table' ? tr('Answers') : tr('Numbers') }), el('td', { text: lost })))),
      el('div', { class: 'cards2' },
        el('button', { type: 'button', class: 'acard', onclick: () => { if (waiting(p)) return; if (!state.first && tlist.length) { state.openNa = true; return pickPage(host, ctx); } state.step = 'confirm'; state.test = state.first || (an && an.id); render(host, ctx); } }, el('span', { class: 'pic', svg: PIC_COMPARE }), el('b', { text: SC && SC.card ? SC.card : tr('Compare groups') }))),
      compare,
      null));
  }
  /* the planned test cannot run because the sheet's labels do not fit the plan (the hand-over's "The datasheet and your plan do not fit
     together"): it is then not Tally's choice and "Compare groups" never opens it (Daniel's four-persona test, 9 Dec 2026, item 1). Any other
     reason (a pairing set on the confirm page, too few in a group, a holder the sheet no longer names) is said by the run, as before. */
  const unfit = x => !!x && x.can === false && x.code === 'labels_and_choice_disagree';
  /* Were the groups compared given something (a diet, a drug), or are they what the ones measured were (sex, strain, site)? (Daniel's
     four-persona test, 9 Dec 2026, item 4: "on Female" -> "in Female"). From the column's role and the design, never from its title: a column
     of what they were (role kind) is not given; with a design, the groups are given only when the plan names something given and at least one of the
     sheet's groups is one of the plan's groups or that thing itself; with no design, nothing is known to be given. -> true or false (the words say "on" only when true) */
  function groupsGiven(p, d) {
    const L = d.sheet && d.sheet.labels, cols = (d.sheet && d.sheet.cols) || [], j = cols.findIndex(c => c.name === d.groupCol);
    const role = L && Array.isArray(L.cols) && j >= 0 && L.cols[j] ? L.cols[j].role : '';
    if (role === 'kind') return false;
    const a = (p.plan && p.plan.answers) || {}, given = typeof a.given === 'string' && a.given.trim() !== '';
    if (!given) return false;
    const low = x => String(x).replace(/\s+/g, ' ').trim().toLowerCase(), named = (Array.isArray(a.groups) ? a.groups : []).concat(a.given).map(low);
    return (d.order || []).some(g => named.includes(low(g)));   /* a control the sheet names otherwise ("Control" for "Untreated") is still the plan's comparison */
  }
  /* the column allowed for (a start batch, a block), when the test opened by "Compare groups" takes it: "; allowing for Batch" (item 1, 9 Dec 2026) */
  function allowNote(d) {
    const L = d.sheet && d.sheet.labels, cols = d.sheet && d.sheet.cols; if (!L || !Array.isArray(L.cols) || !cols || !state.first || isKind(state.first, 'groups')) return '';
    const js = L.cols.map((c, j) => (c && (c.role === 'start' || c.role === 'source' || (c.compare === 'allow' && ['given', 'kind'].includes(c.role))) ? j : -1)).filter(j => j >= 0 && cols[j]);
    return js.length ? tr('; allowing for {c}', { c: list(js.map(j => String(cols[j].name || '').trim()).filter(Boolean)) }) : '';
  }
  /* A factor wholly tied to what is compared (J6 point 6, 4 Dec 2026; Daniel's rule of that day, design/raw/2026-12-04-daniel-
     confounded-refusal-never-dead-end-descriptive-output-*): no test and no P value, never a dead end. The page says why in
     one plain sentence, then describes each group (n, mean, SD, median, IQR, min, max) and shows every value with no
     marks, labelled preliminary, with one sentence on the set-up next time. From the hand-over (rooms, places, people,
     start days: handover.js tie) or from the plan's choice (choice.js: tied to one side). -> null or { why, fix } */
  function tiedOf(p, d, an) {
    const A = root.TallyEngineAdapter, H = root.TallyHandover;
    const h = H && H.tie && d.sheet ? H.tie({ cols: d.sheet.cols, labels: d.sheet.labels, options: { order: d.order } }) : null;
    if (h && A) return { why: A.reasonSentence(h.reason, tr), fix: A.tieFix && A.tieFix[h.reason] ? tr(A.tieFix[h.reason]) : '' };
    if (an && an.none && an.describe && Array.isArray(an.tied) && an.tied.length) {
      const f = list(an.tied.map(String)), each = String(an.tied[0]).replace(/^the /, '');
      return { why: tr('No test was run: {f} went with one group only, so a difference between the groups cannot be told from a difference in {f}.', { f }), fix: tr('Next time, put some of every group with each {x}.', { x: each }) };
    }
    return null;
  }
  function describePage(host, ctx, d, tie) {
    const S = root.Stats, C = root.Charts, dec = Number.isInteger(d.decimals) ? d.decimals : 2;
    /* x.num: a family whose value cell holds more than the number (families/coxfactors.js: the time and the event) gives the number itself */
    const numOf = x => Number(x.num !== undefined ? x.num : x.value);
    const live = g => d.rows.filter(x => x.group === g && !x.mark && x.value !== '' && Number.isFinite(numOf(x)));
    const vals = g => live(g).map(numOf);
    /* shared holders: the holder is the unit, so the table describes the mean of each holder (n = holders); the figure shows every value */
    const units = g => { if (!d.holder) return vals(g); const m = new Map(); for (const x of live(g)) { if (!x.holder) continue; if (!m.has(x.holder)) m.set(x.holder, []); m.get(x.holder).push(numOf(x)); } return [...m.values()].map(v => S.mean(v)); };
    const f = (v, k) => (v === null || v === undefined || !Number.isFinite(v) ? '' : v.toFixed(k));
    const groups = d.order.map(g => ({ name: g, values: vals(g) })).filter(g => g.values.length);
    /* time to an event (d.timeToEvent, families/coxfactors.js): a mean or median of times mixes events with censored follow-up, so each group's
       n, events and censored only, and no figure of the times (science review, wire-three, 5 Dec 2026) */
    if (d.timeToEvent) {
      const ev = g => d.rows.filter(x => x.group === g && !x.mark && x.value !== '');
      return host.replaceChildren(el('div', { class: 'pg res tied' }, el('h1', { class: 'big', text: tr('Your data, described') }), el('p', { class: 'why', text: tie.why }), el('p', { class: 'prelim', text: tr('Preliminary') }),
        el('table', { class: 'ydata desc' }, el('thead', {}, el('tr', {}, [tr('Group'), 'n', tr('Events'), tr('Censored')].map(x => el('th', { text: x })))),
          el('tbody', {}, d.order.map(g => { const r = ev(g), e = r.filter(x => x.event).length; return el('tr', {}, [g, String(r.length), String(e), String(r.length - e)].map(x => el('td', { text: x }))); }))),
        tie.fix ? el('p', { class: 'fix', text: tie.fix }) : null,
        el('button', { type: 'button', class: 'btn', text: tr('Go to the datasheet'), onclick: () => { if (ctx.go) ctx.go('data'); else if (root.TallyShell && root.TallyShell.go) root.TallyShell.go('data'); } })));
    }
    const rows = groups.map(g => { const x = S.describe(units(g.name)); return [g.name, String(x.n), f(x.mean, dec + 1), x.n > 1 ? f(x.sd, dec + 1) : '', f(x.median, dec), x.n > 1 ? `${f(x.q1, dec)} to ${f(x.q3, dec)}` : '', f(x.min, dec), f(x.max, dec)]; });
    const yTitle = `${d.measure}${d.unitShort ? ` (${d.unitShort})` : ''}`;
    const dark = !!(root.document && root.document.documentElement.dataset.theme === 'dark');
    const fig = C && groups.length ? C.dotPlot(groups, C.THEMES[dark ? 'dark' : 'light'], 420, 300, { yTitle, unit: d.unitShort || '', label: tr('Every value') }) : null;
    host.replaceChildren(el('div', { class: 'pg res tied' },
      el('h1', { class: 'big', text: tr('Your data, described') }),
      el('p', { class: 'why', text: tie.why }),
      el('p', { class: 'prelim', text: tr('Preliminary') }),
      el('table', { class: 'ydata desc' }, el('caption', { text: d.holder ? tr('{m}, the mean of each {h}', { m: yTitle, h: d.holder.toLowerCase() }) : yTitle }),
        el('thead', {}, el('tr', {}, [tr('Group'), 'n', tr('Mean'), 'SD', tr('Median'), 'IQR', tr('Min'), tr('Max')].map(x => el('th', { text: x })))),
        el('tbody', {}, rows.map(r => el('tr', {}, r.map(x => el('td', { text: x })))))),
      fig ? el('figure', { class: 'rfig' }, el('div', { class: 'svgbox', svg: fig.svg }), el('figcaption', { text: d.holder ? tr('Each dot is one value; the table counts each {h} once.', { h: d.holder.toLowerCase() }) : tr('Every value, by group.') })) : null,
      tie.fix ? el('p', { class: 'fix', text: tie.fix }) : null,
      el('button', { type: 'button', class: 'btn', text: tr('Go to the datasheet'), onclick: () => { if (ctx.go) ctx.go('data'); else if (root.TallyShell && root.TallyShell.go) root.TallyShell.go('data'); } })));
  }
  /* the list of tests as nodes. Where the list code or the families are not in the page, Tally's choice alone. */
  let engineWait = 0;
  /* asked: a test whose only want is what its "You chose" page asks (families' asks: the factors of a designed experiment) is listed with those
     that can run, as the page that follows fills it in (the page with no group column only; fix round 1 of job stats-g3-s2) */
  /* the families of designed experiments, listed first on the page with no group (or no measurement) column (doe.js; mixture.js, job stats-g3-s3) */
  const DESIGN_FAMS = ['doe', 'mixture', 'trialplan', /* job stats-g3-s5 */ 'pickedcols'];   /* trialplan: layouts of trials, job stats-g3-s4 phase 2 */
  /* a column with data and no part marked (not the id, holder, group or a measurement): a second factor can be chosen on the next page */
  const otherCol = d => { const tb = root.TallyApp && root.TallyApp.table && root.TallyApp.table(), L = (d.sheet && d.sheet.labels) || (tb && root.TallyHandover ? root.TallyHandover.forSheet(tb.meta) : null);
    const roles = ((L && L.cols) || []).map(c => (c && c.role) || 'none');
    return ((d.sheet && d.sheet.cols) || []).some((x, j) => { const n = String(x.name == null ? '' : x.name).trim();
      return n && (roles[j] || 'none') === 'none' && n !== d.groupCol && n !== d.measureCol && (x.cells || []).some(v => String(v == null ? '' : v).trim()); }); };
  function listNodes(host, ctx, d, an, s, sealed, pick, asked) {
    /* Tally's choice only when it can run on the sheet as labelled (Daniel's four-persona test, 9 Dec 2026, item 1: the additive model was named
       and "Compare groups" ran it with no column to allow for); otherwise it is listed with the tests that cannot run, with its reason */
    const p = ctx.project, L = root.TallyTestList, R = fams(), planOk = an && an.id && an.canRun && !blocked(p, d, an), best = planOk && (!L || !R || !R.of(an.id) || !unfit(fit(p, an.id, d))) ? an.id : '';
    state.first = best;
    if (!L || !R) return an && best ? [el('button', { type: 'button', class: 'trow', onclick: () => pick(best) }, el('span', { text: tr(NAME(best) || best) }), el('em', { text: sealed ? tr('Matches your plan') : tr("Tally's choice") }))] : [];
    let loading = false;
    const rows = L.ORDER.filter(id => R.of(id) && id !== best).map(id => { const x = fit(p, id, d); if (x.engine === false) loading = true;
      if (asked && !x.can && x.code && R.of(id).asks && R.of(id).asks(x.code)) return { id, can: true, asked: true, later: !DESIGN_FAMS.includes(R.of(id).id) };
      if (!asked && !x.can && x.code === 'design_roles_missing' && R.of(id).id === 'groupmeans' && otherCol(d)) return { id, can: true, later: true };   /* Tukey's second factor: chosen on the next page (review 1 of job stats-g3-s5) */
      return Object.assign({ id }, x); });
    const sp = L.parts(rows, best);
    /* the page with no group column: the designed experiments first, then the other tests that can run; those whose next page asks for typing under a
       heading of their own (polish of job stats-g3-s2) */
    const later = sp.others.filter(r => r.later);
    sp.others = sp.others.filter(r => !r.later);
    /* a column of P values that an adjustment runs on as they are (not only asked for): the adjustments first, and a neutral lead (job stats-g5-s1 phase 2) */
    const pv = r => !r.asked && !!R.of(r.id) && R.of(r.id).id === 'padjust', pvals = asked && sp.others.some(pv);
    if (asked) { const doe = id => !!R.of(id) && DESIGN_FAMS.includes(R.of(id).id), rank = r => (pvals ? (pv(r) ? 2 : 0) : 0) + (doe(r.id) ? 1 : 0);
      sp.others.sort((a, b) => rank(b) - rank(a)); }
    state.first = best || (sp.others[0] && sp.others[0].id) || '';   /* what "Compare groups" opens: a test that can run, never one that will refuse */
    state.listRunnable = !!state.first;   /* the page with no group column is drawn only when a listed test can run (J6 point 110) */
    state.listDesign = !pvals;   /* the lead names designed experiments unless the column holds P values (a test only asked for, such as Holm on yields, does not count) */
    const open = !!state.openNa;
    const model = { best: best ? { id: best } : null, note: sealed ? tr('Matches your plan') : tr("Tally's choice"), also: best ? (an.robustness || []).map(id => tr(NAME(id) || id)) : [], others: sp.others, later, cannot: sp.cannot, open, many: s.many, one: s.one, k: d.order.length };
    /* the engine is still loading: the list is drawn again when it is there, so no test is shown as one that cannot run for want of it */
    if (loading && root.TallyEngine && root.TallyEngine.ready) { const turn = ++engineWait; Promise.resolve(root.TallyEngine.ready).then(() => { if (turn === engineWait && state.step === 'pick' && host.querySelector('.tests')) pickPage(host, ctx); }, () => {}); }
    return L.draw({ el, tr, ic, name: NAME, info: infoBtn }, model, pick, () => { state.openNa = !state.openNa; pickPage(host, ctx); });
  }
  /* the family's own screens for the planned test, if it has them: { card, title, heads, cells, checks: [[ok, text]] } (families/registry.js screen) */
  /* a planned test that runs by a route (plan.js via: a share of yes per holder as the GEE logistic model) has the route's screens */
  const screenOf = (an, d) => { const F = an && an.id && fams() ? fams().of(an.via || an.id) : null; return F && F.screen ? F.screen(d, an, kit()) : null; };
  const cap = w => w.charAt(0).toUpperCase() + w.slice(1);
  const list = xs => xs.length < 2 ? xs.join('') : xs.slice(0, -1).join(', ') + ' ' + tr('and') + ' ' + xs[xs.length - 1];
  const PIC_COMPARE = '<svg viewBox="0 0 120 80" aria-hidden="true"><path d="M30 18V10H90V18" fill="none" stroke="#1d2b3a" stroke-width="3"/><g fill="#0072B2"><circle cx="24" cy="54" r="6"/><circle cx="34" cy="46" r="6"/><circle cx="40" cy="57" r="6"/><circle cx="30" cy="64" r="6"/></g><g fill="#D55E00"><rect x="78" y="30" width="10" height="10"/><rect x="90" y="40" width="10" height="10"/><rect x="80" y="50" width="10" height="10"/><rect x="92" y="26" width="10" height="10"/></g></svg>';

  /* the checks of the sealed plan that families make before they read it (families/padjust.js checkSeal): a promise, or null when none is pending */
  function sealWait(p) {
    const R = fams(); if (!R || !p || !p.plan || !p.plan.sealed) return null;
    const seen = new Set(), ws = [];
    for (const id of R.ids()) { const F = R.of(id); if (F && !seen.has(F)) { seen.add(F); const w = typeof F.checkSeal === 'function' ? F.checkSeal(p) : null; if (w) ws.push(w); } }
    return ws.length ? Promise.all(ws) : null;
  }
  /* the pages a family's refusal or check leads to, as links beside "Choose another test" (families/padjust.js links; fix round 1 of job stats-g5-s1) */
  const goLinks = (ctx, ks) => (ks || []).filter(k => k === 'plan' || k === 'data').map(k => el('button', { type: 'button', class: 'lnk', text: k === 'plan' ? tr('Open the plan') : tr('Go to the datasheet'),
    onclick: () => { if (ctx.go) ctx.go(k); else if (root.TallyShell && root.TallyShell.go) root.TallyShell.go(k); } }));
  /* the page with only a reason why nothing is offered */
  /* a whole-page refusal is an alert and takes the focus, so a screen reader says it when the page is drawn (fix round 2 of job stats-g5-s1) */
  const focusOn = (host, sel) => { const e = host && typeof host.querySelector === 'function' ? host.querySelector(sel) : null; if (e && typeof e.focus === 'function') e.focus(); };
  /* a family's own class on the "You chose" box (families/mixedmore.js pageClass: its check rows wrap, its failing row in plain ink, its refusal
     page without the gap above; fix round 1 of job stats-g7-s2), so the shared style of other families is unchanged */
  const pageCls = id => { const F = id && fams() ? fams().of(id) : null; return F && typeof F.pageClass === 'string' && /^[a-z]+$/.test(F.pageClass) ? ' ' + F.pageClass : ''; };
  const reasonPage = (host, p, why) => { host.replaceChildren(el('div', { class: 'pg res' }, el('h1', { class: 'big', text: tr('Result') }), el('h2', { class: 'rt', text: p.title }), el('p', { class: 'warnline', 'data-stop': '1', role: 'alert', tabindex: '-1', text: why }))); focusOn(host, '[data-stop]'); };
  /* A-2 */
  function confirmPage(host, ctx) {
    const p = ctx.project, a = p.plan.answers, pk = state.test || null, d0 = gather(p, pk);
    /* a test picked from the list that is not Tally's choice: if it cannot run, only the choice and the reason why (Daniel, 29 Nov 2026: "if you cant run the test, there is nothing to report only the choice and reason why") */
    const plan0 = d0.reason ? (a.flow ? PL().analysis(a) : null) : planned(p, d0), other = !!pk && !!fams() && !!fams().of(pk) && (!plan0 || plan0.id !== pk);
    /* the planned test too, when the sheet's labels do not fit the plan: its reason, never a "Run test" that refuses (item 1, 9 Dec 2026) */
    const mine = !!pk && !other && !!fams() && !!fams().of(pk) && !d0.reason;
    let x = other && root.TallyTestList ? fit(p, pk, d0.reason ? null : d0) : null;
    if (mine && root.TallyTestList) { const y = fit(p, pk, d0); if (unfit(y)) x = y; }
    /* a test whose missing numbers are typed on this page (families/knownsd.js, families/summary.js: asks) shows its form, never the reason alone (job stats-g2-s2) */
    const F = pk && fams() ? fams().of(pk) : null;
    if (x && !x.can && F && typeof F.asks === 'function' && F.asks(x.code)) x = null;
    if (x && !x.can) { host.replaceChildren(el('div', { class: 'pg res' }, el('h1', { class: 'big', text: tr('Result') }), el('h2', { class: 'rt', text: p.title }),
      el('div', { class: 'chosen cantpg' + pageCls(pk) }, el('h2', {}, tr('You chose: {t}', { t: tr(NAME(pk) || pk) }), infoBtn(pk)), el('p', { class: 'cant', 'data-cannot': '1', role: 'alert', tabindex: '-1', text: x.reason }),
        el('div', { class: 'nextrow' }, goLinks(ctx, F && typeof F.links === 'function' ? F.links(x.code) : []), el('button', { type: 'button', class: 'lnk', text: tr('Choose another test'), onclick: () => { state.step = 'pick'; render(host, ctx); } })))));
      return focusOn(host, '[data-cannot]'); }
    if (d0.reason) return reasonPage(host, p, d0.reason);
    const d = d0, s = PL().subj(a), k = d.order.length, id = pk || (plan0 && plan0.id) || oldPlan(k), an = analysisOf(p, d, id);
    const u = used(d), ids = u.map(x => x.id), unique = new Set(ids).size === ids.length;
    const counts = !!(fams() && fams().test(id) && fams().test(id).input.kind === 'table');
    const fc = a.flow && a.flow.choice, shareYN = !!fc && fc.summary === 'share' && !!an && an.id === id && !counts;
    const numeric = u.every(x => /^\s*[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?\s*$/.test(x.value));
    /* a test that takes several values from each unit (a paired test: one under each condition): an id may then repeat, as often as that */
    const per = perUnit(id, d.order), most = Math.max(0, ...u.map(x => u.filter(y => y.id === x.id && y.group === x.group).length));
    const checks = [
      /* repeats under one condition are averaged by the hand-over, so they pass; the page says so (and the result page says how many) */
      /* one rate per unit (job dead-paths-3a): each one's readings over time give its slope, so an id repeats by design */
      a.flow && a.flow.choice && a.flow.choice.slope && !a.flow.choice.reps ? [true, tr('One rate per {one}: the slope of its readings over time', { one: s.one })] :
      per > 1 ? [true, most > 1 ? tr('Several readings of one {one} under one condition: averaged', { one: s.one }) : tr('One value per {one} under each condition', { one: s.one })]
      : d.holder ? [true, tr('One value per {one}: the mean of its rows', { one: d.holder.toLowerCase() })] : [unique, PL().unitIsHolder(a) ? tr('One value per cage') : tr('One value per {one}', { one: s.one })],
      [k >= 2, [tr('One group'), tr('Two groups'), tr('Three groups'), tr('Four groups'), tr('Five groups')][k - 1] || tr('{n} groups', { n: k })],
      /* a family that counts answers (input kind table) reads yes or no, or categories, not numbers */
      /* a share of yes per holder given to a test of numbers (job dead-paths-e2): answers yes or no, which the hand-over turns into each holder's share */
      shareYN ? [u.length > 0 && u.every(x => /^(yes|no|y|n|true|false|1|0)$/i.test(String(x.value).trim())), tr('Answers yes or no: the share with a yes per {h}', { h: (d.holder || tr('holder')).toLowerCase() })]
        : [counts || numeric, counts ? tr('Answers to count') : tr('Numeric values')]];
    const SC = screenOf(an, d), shownChecks = SC && SC.checks ? SC.checks : checks;   /* a screen with no checks of its own (families/posthoc.js Dunnett's control) keeps the page's */
    const badKey = p.id + ':' + id, wasBad = state.badKey === badKey ? state.bad : null;
    state.badKey = badKey; state.bad = new Set(shownChecks.filter(c => !c[0] && c[2]).map(c => c[2]));
    const err = el('p', { class: 'qerr', role: 'alert' });
    /* a family's screen may hold Run test back with nothing crossed, until its form is filled in (families/doe.js ready; job stats-g3-s2) */
    const ok = shownChecks.every(c => c[0]) && !(SC && SC.ready === false);
    /* a result was seen before: the reason for this run may be written down; it goes with the run, as text */
    const prev = runs(p), last = prev[prev.length - 1];
    const why = last ? el('label', { class: 'why' }, el('span', { text: last.test === id ? tr('Reason for running again (optional)') : tr('Reason for changing the test (optional)') }), ' ',
      el('input', { type: 'text', size: '40', maxlength: '300', value: state.reason || '', oninput: e => { state.reason = e.currentTarget.value; } })) : null;
    host.replaceChildren(el('div', { class: 'pg res' },
      /* a family title that is only the test's name is not drawn twice: "You chose" names it */
      SC && SC.title && SC.title === (NAME(an && an.via && an.id === id ? an.via : id) || id) ? null : el('h1', { class: 'big', text: SC && SC.title ? SC.title : tr('Compare groups') }),
      el('div', { class: 'chosen' + pageCls(id) },
        el('h2', {}, tr('You chose: {t}', { t: NAME(an && an.via && an.id === id ? an.via : id) || id }), infoBtn(id)),
        /* a check row may carry an id (families/blocks.js screen), which the field it is about names in its aria-describedby; a row with an id
           that has just turned bad (it was good, or not shown, when this page was last drawn for this test) is an alert, so a screen reader
           hears it once: the page is drawn anew after each choice, and the rows bad from the start are not announced (polish, job stats-g3-s1).
           A row the family flags 'alert' (families/padjust.js: a value that is not a P value) is an alert on first view too (fix round 1 of job stats-g5-s1) */
        el('ul', { class: 'conds' }, shownChecks.map(([good, t, cid, how]) => el('li', { class: good ? '' : 'bad', id: cid || null, role: !good && cid && (wasBad ? !wasBad.has(cid) : how === 'alert') ? 'alert' : null }, ic(good ? 'tick' : 'close'), el('span', { text: t })))),
        /* a family's own part of this page (the chi-square goodness-of-fit test: each kind paired with its expected part), which keeps
           what is typed on the plan's choice: save draws the page again, hold only keeps */
        SC && SC.more ? SC.more(fields => { keepPicks(p, id, fields); ctx.save(); render(host, ctx); }, fields => { keepPicks(p, id, fields); ctx.save(); }) : null,
        why, err,
        el('div', { class: 'nextrow' },
          el('button', { type: 'button', class: 'btn primary big', text: tr('Run test'), disabled: ok ? null : true, onclick: async e => { const btn = e.currentTarget; btn.disabled = true; try { await run(p, d, an, state.reason); state.reason = ''; state.step = 'pick'; state.after = true; ctx.save(); render(host, ctx); } catch (x) { if (x && x.stale) { render(host, ctx); const a = host.querySelector('[role=alert]'); if (a) a.textContent = x.message; return; } err.textContent = x && x.said ? x.message : tr('Could not run the test: {m}', { m: x && x.message || x }); btn.disabled = false; } } }),   /* a reason this page words in full (explain) is said as it is, never wrapped (polish-1, 28 Nov 2026: "Could not run the test: No test was run: ...") */   /* the button is kept in hand: after the wait the event no longer names it (found 28 Nov 2026: a run that could not be made threw here and left the button off) */
          goLinks(ctx, SC && SC.links),
          el('button', { type: 'button', class: 'lnk', text: tr('Choose another test'), onclick: () => { state.step = 'pick'; render(host, ctx); } })))));
  }

  /* why the hand-over's answer cannot be run as shown, in words; null when it can. b: what TallyHandover.build gave;
     shown: the rows this page shows as used ({ row } the sheet row of each value), or their count. The refusal words are the
     adapter's (engine-adapter.js stopWords), shared with the report. Cell text and names are data: they reach the page as text only. */
  function explain(b, shown) {
    const stop = root.TallyEngineAdapter.stopWords(b, tr);
    if (stop) return stop;
    /* a unit without a reading under every condition (paired, repeated) is left out whole by the hand-over (handover.js 'incomplete', which names
       sheet rows: a reading's row on a long sheet, the unit's one row on a wide sheet): the values this page shows in those rows are not read, so
       they are not counted against it (results-r-1 rounds 2 and 3; the page says how many units were left out). 'no_date' is for a crossover
       test, not on this page yet: count it here when one is */
    const gone = new Set(((b && b.left) || []).filter(x => x.why === 'incomplete').flatMap(x => x.rows || []));
    const read = Array.isArray(shown) ? shown.filter(x => !(Number.isInteger(x.row) && gone.has(x.row))).length : shown;   /* a count alone: as given */
    /* one rate per unit (handover.js rateRun): the test has a row per unit, made from every reading read */
    if (/^(cfu_count|mpn|cell_counts|od_calibration|plate_quality|b_score|qpcr_efficiency|qpcr_normalise|interaction_interval|conjoint_amce|mediation|mediation_parallel|mediation_serial|moderated_mediation|moderated_mediation_second|binding_saturation|binding_competitive|binding_association|binding_dissociation|schild|operational_model|dose_biphasic|dose_bell|inhibition|logisticgrowth|curve-form|user_equation_fit|linearplateau|quadraticplateau|von_bertalanffy|doseresponse|ic50-rules|ic50-relative|ic50-absolute|ic50-across-runs|curve-parameter-test|curve_residual_tests|curve_robust|curve_poisson|plate_normalise|standard_curve_interpolation|curve_area|curve_smooth|curve_derivative|benchmark_dose|parallelline|sloperatio|drug_synergy)$/.test(b.id)) return null;   /* these read their own columns or the rows typed on this page, never the plan's measure, so no shown row is counted against them (job stats-g11-s1) */
    return (b.rate ? b.rate.read : b.unit.rows) !== read ? tr('the rows read for the test are not the rows shown') : null;
  }

  /* What the data fingerprint is taken of: exactly the rows analysed. Version 1: [id, group, value, mark, mark text]
     per row. Version 2 (27 Nov 2026, a change of data format): when holders are counted (pots, cages), the holder
     column's name and each row's holder as well, since moving one to another holder changes the result. A sheet
     without holders keeps version 1, field for field, so its fingerprints do not change. This is the only place
     the record is built (plan-seal.js fingerprints the plan, not the data). */
  function dataRecord(p, d0) {
    const d = d0 || gather(p); if (!d || d.reason) return null;
    const row = x => [x.id, x.group, x.value, x.mark ? x.mark.kind : '', x.mark ? x.mark.text : ''];
    return d.holder ? { kind: 'tally-data', version: 2, measure: d.measureCol, group: d.groupCol, holder: d.holder, rows: d.rows.map(x => row(x).concat(x.holder)) }
      : { kind: 'tally-data', version: 1, measure: d.measureCol, group: d.groupCol, rows: d.rows.map(row) };
  }
  /* Every run of the test is kept, oldest first, in the project's small list p.runs (job run-again-b, 28 Nov 2026;
     Daniel, 28 Nov: "When a result is run again or the test changed, the report says so in one line; the full list
     stays in the project"). A record is never changed or removed here: a run adds one. The shown result (p.result) is
     the last run's. A project saved before the list existed has its shown result as its first record. */
  function record(R, reason) {
    const pr = R.primary && R.primary.result, t = pr && pr.ok && pr.test ? pr.test : null, pl = R.planned || {};
    return { at: R.at, test: R.primary.test, name: pl.test || NAME(R.primary.test) || R.primary.test, alpha: Number.isFinite(pl.alpha) ? pl.alpha : t && Number.isFinite(t.alpha) ? t.alpha : null,
      control: pl.control || '', pairs: Number.isFinite(pl.pairs) ? pl.pairs : null, p: t && Number.isFinite(t.p) ? t.p : null, shown: t && typeof t.shown === 'string' ? t.shown : '',
      dataSha: R.dataSha || null, planSha: R.planSha || null, reason: String(reason || '').trim().slice(0, 300),
      /* the expected parts and which kind got which part, when the test had them (families/share.js; fix round, 30 Nov 2026) */
      ...(R.used ? JSON.parse(JSON.stringify(R.used)) : {}) };
  }
  const runs = p => (Array.isArray(p.runs) && p.runs.length ? p.runs : p.result && p.result.ok && p.result.primary && p.result.at ? [record(p.result, '')] : []);
  /* at most 1000 runs are kept: the first run and the latest 999 */
  const keepRuns = rs => (rs.length > 1000 ? [rs[0], ...rs.slice(-999)] : rs);
  /* the test of a run in words, made when the page is drawn so that it follows the language: a name kept with the run goes through tr(), a record with the test id only is worded from its family's names; v is the writer's own wording, kept as the last resort */
  const testWords = (r, v) => (r && r.name ? tr(String(r.name)) : r && NAME(r.test) ? tr(NAME(r.test)) : v);
  /* the options a family adds for the hand-over from the project (families/registry.js buildOptions; the binomial test's expected share) */
  const famOptions = (p, id) => { const F = id && fams() ? fams().of(id) : null; return F && F.buildOptions ? F.buildOptions(p) || {} : {}; };
  /* Run: the engine, and a fingerprint of exactly the rows analysed */
  async function run(p, d, an, reason) {
    if (root.TallyDescriptives) root.TallyDescriptives.use(p, null);   /* a test run: the pages show its result, not the description */
    if (root.TallySheetChecks) root.TallySheetChecks.use(p, null);
    const A = await root.TallyEngine.ready, u = used(d);
    { const w = sealWait(p); if (w) await w; }   /* the sealed plan checked against its fingerprint before the run reads it */
    /* the engine's input comes from the hand-over (handover.js): the labelled columns plus the planned test */
    const c = p.plan.answers.flow && p.plan.answers.flow.choice, id = an ? an.id : oldPlan(d.order.length);
    const { fo, b } = handoverFor(p, d, an, id);
    /* what a later reader needs to see exactly what ran: the parts used and, for kinds, which kind got which part */
    const usedParts = Array.isArray(fo.expected) ? { parts: fo.expected.slice(), expectedMatch: (fo.levels || []).map((name, i) => ({ name, part: fo.expected[i] })) }
      : fo.value !== undefined && c && Array.isArray(c.expectedParts) ? { parts: c.expectedParts.slice() } : null;
    const stop = explain(b, u);
    if (stop) throw Object.assign(new Error(stop), { said: true });
    const r = await root.TallyEngineAdapter.run(A, b);
    if (!r.ok) throw Object.assign(new Error(root.TallyEngineAdapter.reasonSentence(r.reason, tr)), { said: true });
    /* too few complete units once those with a missing value are left out (repeated measures): said in words, with how many were left out,
       and nothing is kept; the page offers another test (results-r-1 round 3) */
    const pr0 = r.primary && r.primary.result;
    if (pr0 && pr0.ok === false && ['fewer_than_3_units', 'too_few_units_for_occasions', 'too_few_units_for_conditions', 'covariance_singular'].includes(pr0.reason)) throw Object.assign(new Error(root.TallyEngineAdapter.noResultWords(b, r, PL().subj(p.plan.answers), tr, trn)), { said: true });   /* the words: engine-adapter.js, shared with the report */
    /* the engine's own record of what it ran must be the plan's: level, sides, correction and which comparisons */
    const pr = r.primary.result, fam = pr && pr.ok ? (pr.effect && pr.effect.family) || pr.follow || null : null;
    if (an && p.plan.answers.flow && pr && pr.ok) {
      /* a family whose tests have no two sides or no follow-up comparisons says itself whether its test ran as planned (plannedAs) */
      const own = fams() && fams().of(r.primary.test), mine = own && own.plannedAs;
      const famOk = an.k < 3 || (!!fam && /^holm/.test(String(fam.adjustment)) && (an.control ? fam.control === d.order.indexOf(an.control) : fam.control == null) && (fam.pairs || pr.effect.pairs).length === an.pairs);
      if (!ranAs(r.primary.test, an) || (mine ? !mine(an, pr) : (pr.test.alpha !== an.alpha || pr.test.sided !== 'two' || !famOk))) throw new Error(tr('the engine did not run the test as planned'));
    }
    /* what the figure and the counts show is what the test counted: with several rows in one unit (a cage, a pot),
       the unit's mean, the engine's own (unitRows), never the rows (a figure of rows would show a P of its own) */
    let groups = r.input.groups;
    const per = perUnit(b.id, b.input);
    /* a test that takes several values per unit has them as one value per unit and condition from the hand-over (handover.js averages repeats): nothing to average again */
    /* a test that reads no unit (Student's t-test, one-way ANOVA) was given those unit means by the hand-over already (handover.js rule 3,
       unit.averaged, no unit named beside the values): kept as they are, and only when there are as many as the hand-over counted units */
    const meant = b.unit.averaged === true && groups.every(x => !Array.isArray(x.holders)) && groups.reduce((s, x) => s + x.values.length, 0) === b.unit.n;
    if (per === 1 && b.unit.n < b.unit.rows && !meant && !/^(cfu_count|mpn|cell_counts|od_calibration|plate_quality|b_score|qpcr_efficiency|qpcr_normalise|interaction_interval|conjoint_amce|mediation|mediation_parallel|mediation_serial|moderated_mediation|moderated_mediation_second|binding_saturation|binding_competitive|binding_association|binding_dissociation|schild|operational_model|dose_biphasic|dose_bell|inhibition|logisticgrowth|curve-form|user_equation_fit|linearplateau|quadraticplateau|von_bertalanffy|doseresponse|ic50-rules|ic50-relative|ic50-absolute|ic50-across-runs|curve-parameter-test|curve_residual_tests|curve_robust|curve_poisson|plate_normalise|standard_curve_interpolation|curve_area|curve_smooth|curve_derivative|benchmark_dose|parallelline|sloperatio|drug_synergy)$/.test(b.id)) {   /* these count tubes, squares or standards beside their rows: nothing to average (job stats-g11-s1) */
      const m = typeof A.unitRows === 'function' && groups.every(x => Array.isArray(x.holders)) ? groups.map(x => A.unitRows(x.holders, 'average', [{ values: x.values, how: 'mean' }])) : null;
      if (!m || m.some(q => q.reason)) throw new Error(tr('the values of each unit could not be averaged'));
      /* a family that draws by the parts of each unit keeps the unit of each mean and the parts it names (families/blocks.js keepHolders: the
         per-value fields of its groups, each the same within a unit, kept by the engine's own unitRows 'same'; the split- and strip-plot figure) */
      const F0 = fams() && fams().of(r.primary.test), keep = F0 && Array.isArray(F0.keepHolders) ? F0.keepHolders : null;
      groups = groups.map((x, i) => { const g = { name: x.name, values: m[i].cols[0] };
        if (!keep || !Array.isArray(m[i].labels)) return g;
        g.holders = m[i].labels;
        const ks = keep.filter(k => Array.isArray(x[k]) && x[k].length === x.holders.length), u = ks.length ? A.unitRows(x.holders, 'average', ks.map(k => ({ values: x[k].map(String), how: 'same' }))) : null;
        if (u && !u.reason) ks.forEach((k, j) => { g[k] = u.cols[j]; });
        return g; });
    }
    /* several results (plan.js severalPlan): each other result by its own test on its own measure, then the rule across them (several.js) */
    const several = an && an.several && root.TallySeveral && pr && pr.ok ? await root.TallySeveral.runAll(A, root.TallyEngineAdapter, an.several.rule, an.several.items, pr,
      it => root.TallySeveral.buildFor(root.TallyHandover, d.sheet, an.several.items, an.several.items.indexOf(it), d.measureCol, Object.assign({ order: d.order }, famOptions(p, it.choice.id))), d.measureCol) : null;
    let dataSha = null;
    if (root.TallySeal) {
      const fp = await root.TallySeal.fingerprint(dataRecord(p, d));
      dataSha = fp.sha256;
    }
    /* the sheet edited while the test ran: no result from the rows it no longer has (polish-2, 28 Nov 2026) */
    if (JSON.stringify(dataRecord(p, gather(p, id))) !== JSON.stringify(dataRecord(p, d))) throw Object.assign(new Error(tr('The sheet changed while the test ran; run it again.')), { said: true, stale: true });
    const before = runs(p).slice();
    /* columns by place, for a later rename; only a sheet of groups in one column with the measure in another (a side-by-side sheet names its groups by its titles) */
    const keyed = (() => { const N = root.TallyNames, t = root.TallyApp && root.TallyApp.table ? root.TallyApp.table() : null; if (!N || !t || d.wide || d.own) return null;
      const at = n => (typeof n === 'string' && n ? t.cols.findIndex(c => c.name === n) : -1), y = at(d.measureCol), g = at(d.groupCol);
      return y >= 0 && g >= 0 && y !== g ? { key: N.contentKey(t), y, g } : null; })();
    const DIAG_TESTS = new Set(['one_variance', 'distribution_fit', 'bartlett_box', 'mardia', 'box_m', 'coxinteraction', 'cox3', 'ordinal2', 'ordinal3', 'nbtwoway', 'nbthreeway', 'logit2', 'logit3']);
    const skipChoice = DIAG_TESTS.has(an && an.id) || listOnly(an && an.id);
    // Tally's choice as the Result page reads it (the whole sheet, not this test's view of it), so a list pick stays shown (route sweep, 16 Dec 2026)
    const d0 = skipChoice ? null : gather(p), tc = skipChoice || !d0 || d0.reason || d0.pending ? null : planned(p, d0), tcId = tc && tc.id ? tc.id : null, tallysChoice = skipChoice ? null : ((an ? an.id : null) !== tcId ? { id: tcId, name: tcId ? NAME(tcId) || tcId : '' } : null);
    p.result = JSON.parse(JSON.stringify({
      ok: true, at: new Date().toISOString(), dataSha, planSha: p.plan.sealed ? p.plan.sealed.sha256 : null,
      /* what this run read, all but the words (names.js): a later rename of a title or a group keeps it (shell.js tableChanged) */
      ...(keyed ? { sheetKey: keyed.key } : {}),
      data: { measure: d.measure, unit: d.unit, unitShort: d.unitShort, ...rateData(b), measureCol: d.measureCol, groupCol: d.groupCol, order: d.order, decimals: b.rate && Number.isInteger(b.rate.decimals) ? Math.max(b.rate.decimals, Number.isInteger(d.decimals) ? d.decimals : 0) : d.decimals, ...(keyed ? { measureAt: keyed.y, groupAt: keyed.g } : {}),
        entered: per > 1 ? new Set(d.rows.map(x => x.id)).size : d.rows.length, out: d.rows.filter(x => x.mark && x.mark.kind === 'out').map(x => [x.id, x.mark.text]), died: d.rows.filter(x => x.mark && x.mark.kind === 'died').map(x => [x.id, x.mark.text]),
        groups, others: d.others, given: groupsGiven(p, d),
        /* what was counted, for the table, the figure and the details: the holder's column, or, where the room is the
           unit (the hand-over's level 'bigger'), the column the hand-over counted (the page said "Animals" for rooms; fixed 28 Nov 2026) */
        holder: b.unit.level === 'holder' ? d.holder : b.unit.level === 'bigger' && b.unit.column ? String(b.unit.column).replace(/\s*\([^)]*\)\s*$/, '') : '' },
      planned: an ? { id: an.id, test: an.test, alpha: an.alpha, pairs: an.pairs, control: an.control || '' } : null,
      /* a test picked from the list that is not Tally's choice for the plan: what Tally's choice was (id: null when there was none), so the page and the
         report can say so in one line and a plan changed since asks for a new run; absent when the test run is Tally's choice (stored with the result, not in runs) */
      ...(tallysChoice ? { tallysChoice } : {}),
      ...(skipChoice && an && an.id ? { listPick: JSON.stringify((p.plan && p.plan.answers) || {}) } : {}),   // a list-only or check test: Tally never plans it, so its result stays shown (route sweep, 16 Dec 2026)
      primary: r.primary, robustness: r.robustness, means: r.means, ...(several ? { several } : {}),
      handover: { unit: r.unit, left: r.left, notes: r.notes, warnings: r.warnings },
      ...(usedParts ? { used: usedParts } : {}),
    }));
    /* the places of the other measure columns and of the holder column, for a later rename (names.js retitle); a title not found: no key, so any change clears the result */
    if (keyed) {
      const t = root.TallyApp.table(), D0 = p.result.data, at = n => t.cols.findIndex(c => c.name === n), bare = n => String(n).replace(/\s*\([^)]*\)\s*$/, '');
      D0.othersAt = (D0.others || []).map(at);
      if (D0.holder) D0.holderAt = t.cols.findIndex(c => bare(c.name) === D0.holder);
      if (D0.othersAt.some(i => i < 0) || (D0.holder && D0.holderAt < 0)) { delete p.result.sheetKey; delete D0.measureAt; delete D0.groupAt; delete D0.othersAt; delete D0.holderAt; }
    }
    p.runs = keepRuns(before.concat([record(p.result, reason)]));
  }

  /* A-3 and A-3b */
  /* the result as shown: the labels of the one source (names.js), read when the page is drawn, so a title or a group
     renamed later shows here too; the kept record (p.result) is never changed, and no number is touched */
  function shown(p) {
    const N = root.TallyNames, t = root.TallyApp && root.TallyApp.table ? root.TallyApp.table() : null, R = p.result;
    if (!N || !t || !t.cols || !R || !R.ok || !R.data) return p;
    const at = name => (typeof name === 'string' && name ? t.cols.findIndex(c => c && c.name === name) : -1);
    const g = at(R.data.groupCol), y = at(R.data.measureCol);
    const map = N.groupMap(t, g, R.data.order, N.controlOf(p.plan && p.plan.answers));
    const out = N.relabel(R, map);
    if (y >= 0) { const m = N.measure(t, y); out.data = Object.assign({}, out.data, { measure: m.name, unitShort: m.unit }, R.data.rate ? rateData({ rate: Object.assign({}, R.data.rate, { of: m.name }) }) : {}); }   /* a rate keeps its own words (rateData) */
    return Object.assign({}, p, { result: out });
  }
  /* the P value in plain words, from the real P and the real test (p-words.js; job stats-jobs-3, 3 Dec 2026) */
  /* a derived comparison ("Fertiliser minus Control") explained once, after the words where it first appears (registry.js minusNote) */
  function minusLine(words) {
    const F = root.TallyResultFamilies; if (!F || !F.minusNote) return null;
    const textOf = w => (typeof w === 'string' ? w : !w ? '' : typeof w.textContent === 'string' ? w.textContent : w.attrs && w.attrs.text != null ? String(w.attrs.text) : (w.kids || []).map(textOf).join(''));
    const said = (words || []).map(textOf).join(' '), note = F.minusNote(said, tr);
    return note ? (/\s$/.test(said) ? '' : ' ') + note : null;
  }
  /* the words of a Result page as one paragraph: the family's words, the note on "B minus A" after them, then the last V.after words (an effect
     size), so the note's "it" follows the difference it explains (job stats-g6-s1, fix round 1). V: { words, after? } */
  function wordsOf(V) {
    const w = V.words, k = Number.isInteger(V.after) && V.after > 0 ? Math.min(V.after, w.length) : 0, head = w.slice(0, w.length - k), tail = w.slice(w.length - k), note = minusLine(head);
    if (w.every(x => typeof x === 'string')) return PB([head.join(' '), note, ...tail.map(x => ' ' + x)].filter(Boolean).join(''));
    return [...head.map(PB).flatMap((x, i) => (i ? [' ', x] : [x])), note, ...tail.map(PB).flatMap(x => [' ', x])];
  }
  /* the P value in plain words as a string for the (i) sheet ('' when the test has none); p-words.js */
  function pMeaningText(R, D, pr) {
    const PW = root.TallyPWords; if (!PW || !pr || !pr.test) return '';
    const names = D && Array.isArray(D.order) && D.order.length ? D.order : (Array.isArray(pr.groups) ? pr.groups.map(g => g && g.name).filter(Boolean) : []);
    const fixed = pr.effect && typeof pr.effect.fixedValue === 'number' ? pr.effect.fixedValue : undefined;
    const factors = D && Array.isArray(D.groups) && D.groups[0] && Array.isArray(D.groups[0].fac) ? D.groups[0].fac.map(x => lowName(String(x).replace(/\s*\([^)]*\)\s*$/, ''))) : undefined;
    /* two factors: the rows carry the user's own names (sex, diet), never the engine's "factor" and "by" (p-words.js named) */
    const test = PW.named ? PW.named(pr.test, factors) : pr.test;
    return PW.pMeaning(R.primary.test, test, { groups: names.map(String), measure: D && D.measure ? lowName(D.measure) : '', value: fixed, factors }, tr) || '';
  }
  function resultPage(host, ctx) {
    const p = shown(ctx.project), R = p.result, D = R.data, pr = R.primary.result;
    /* a family whose refusal is never a dead end (registry.js describeRefusal; Daniel's rule of 4 Dec 2026, J6): the reason in one sentence, then the data described */
    if ((!pr || !pr.ok) && fams() && fams().of(R.primary.test) && fams().of(R.primary.test).describeRefusal) {
      const d = gather(ctx.project, R.primary.test);
      if (d && !d.reason) return describePage(host, ctx, d, { why: root.TallyEngineAdapter.reasonSentence((pr && pr.reason) || R.primary.reason || '', tr, PL().subj((p.plan && p.plan.answers) || {})), fix: '' });
    }
    /* a refusal: the reason read out, and a way back to the list, never a dead end (review 1 of job stats-g3-s5) */
    /* job stats-g7-s1: the words of the adapter's noResultWords, which name the counts where the engine gives them (the averaging check of 7.17: how many
       holders hold more than one group) and are the reason sentence otherwise; the alert takes the focus, as the other whole-page refusals do */
    /* G7-S1 fix round 1: drawn as the list's own refusal (the [data-cannot] page): the test named as the title, plain ink at a readable width, no red;
       the class qerr stays as the hook older tests find it by, its red overridden in result.css (#result .cant.qerr) */
    if (!pr || !pr.ok) { const tid = R.primary && R.primary.test; host.replaceChildren(el('div', { class: 'pg res' }, el('h1', { class: 'big', text: tr('Result') }), p.title ? el('h2', { class: 'rt', text: p.title }) : null,
      el('div', { class: 'chosen cantpg' + pageCls(tid) }, el('h2', {}, tr('You chose: {t}', { t: tr(NAME(tid) || tid || '') })),
        el('p', { class: 'cant qerr', role: 'alert', tabindex: '-1', 'data-refused': '1',
          text: root.TallyEngineAdapter.noResultWords(R.handover || {}, { ok: true, primary: R.primary }, PL().subj((p.plan && p.plan.answers) || {}), tr, trn) }),
        el('div', { class: 'nextrow' }, el('button', { type: 'button', class: 'lnk', text: tr('Choose another test'), onclick: () => { listNext = true; render(host, ctx); } })))));
      return focusOn(host, '[data-refused]'); }
    const F = fams() && fams().of(R.primary.test);
    if (!F) return host.replaceChildren(el('div', { class: 'pg res' }, el('h1', { class: 'big', text: tr('Result') }), el('p', { class: 'qerr', text: tr('Tally has no result page for this test ({test}).', { test: String(R.primary.test).slice(0, 40) }) })));
    const V = F.view(p, kit());
    const lay = layoutChoice(ctx.project, R, host, ctx) || looksChoice(ctx.project, R, host, ctx);
    /* run again, or the test changed: one plain line with the result, and every run in All the details; the words are
       the report writer's, so the page and the report say the same */
    const W = root.TallyReportWriter, all = runs(p), again = W && W.runsLine ? W.runsLine(all) : '', every = W && W.runsTable ? W.runsTable(all) : null, listed = all.filter(r => r && typeof r === 'object' && typeof r.test === 'string' && r.test);
    const details = el('details', { class: 'alld', open: state.details ? true : null }, el('summary', {}, ic('chevd'), tr('All the details')), detailsGrid(p),
      every ? el('div', { class: 'runs' }, el('h3', { text: every.heading }), el('table', { class: 'rtab' }, el('thead', {}, el('tr', {}, every.columns.map(t => el('th', { text: t })))),
        el('tbody', {}, every.rows.map((r, i) => el('tr', {}, r.map((v, j) => el('td', { text: j === 2 ? testWords(listed[i], v) : v }))))))) : null);
    details.addEventListener('toggle', () => { state.details = details.open; });
    host.replaceChildren(el('div', { class: 'pg res' },
      el('h1', { class: 'big', text: tr('Result') }),
      el('h2', { class: 'rt', text: p.title }),
      /* what the hand-over warns of how the study was run (rooms, start days, who measured; reviews of 28 Nov 2026):
         one plain line for each, once, with the result; a code without words here is not shown */
      ...[...new Set(R.handover && Array.isArray(R.handover.warnings) ? R.handover.warnings : [])].filter(c => Object.prototype.hasOwnProperty.call(root.TallyEngineAdapter.warningWords, c))
        .map(c => el('p', { class: 'warnline', 'data-warn': c, text: tr(root.TallyEngineAdapter.warningWords[c], PL().subj((p.plan && p.plan.answers) || {})) })),   /* {one}, {many}: the plan's noun (G13-S1 fix round 1) */
      /* then its notes that belong with the result (placing not known, several people measured, room conditions not known; job polish-1) */
      /* a share of yes per holder is said in All the details, not above the result (job share-figure-build, 6 Dec 2026) */
      ...[...new Set(R.handover && Array.isArray(R.handover.notes) ? R.handover.notes.map(x => x && x.code) : [])].filter(c => c !== 'values_are_holder_shares' && Object.prototype.hasOwnProperty.call(root.TallyEngineAdapter.noteWords || {}, c))
        .map(c => el('p', { class: 'noteline', 'data-note': c, text: tr(root.TallyEngineAdapter.noteWords[c]) })),
      /* ids used by more than one row of a side-by-side sheet (handover.js duplicate_ids) */
      ...(R.handover && Array.isArray(R.handover.notes) ? R.handover.notes.filter(x => x && x.code === 'duplicate_ids' && Array.isArray(x.value)).flatMap(x => x.value.slice(0, 5)) : [])
        .map(d => el('p', { class: 'noteline', 'data-note': 'duplicate_ids', text: d.count === 2 ? tr('{id} appears twice', { id: String(d.id).slice(0, 40) }) : tr('{id} appears {n} times', { id: String(d.id).slice(0, 40), n: d.count }) })),
      /* repeated readings of one unit under one condition, averaged by the hand-over for a test that takes one value per unit and condition */
      R.handover && R.handover.unit && R.handover.unit.averaged && !shareNote(R) && perUnit(R.primary.test, R.data.order) > 1 && R.handover.unit.rows > R.handover.unit.n * perUnit(R.primary.test, R.data.order)
        ? el('p', { class: 'noteline', 'data-averaged': '1', text: tr('Several readings of one unit under one condition were averaged: {rows} readings gave {n} values.', { rows: R.handover.unit.rows, n: R.handover.unit.n * perUnit(R.primary.test, R.data.order) }) }) : null,
      /* one rate per unit (job dead-paths-3a): how many readings gave how many rates, the ones left out for fewer than 2 distinct times, and the log scale read as a percentage */
      D.rate ? (() => { const q = D.rate, s = PL().subj(p.plan.answers);
        return el('p', { class: 'noteline', 'data-rate': String(q.units), text: [tr('{r} readings over time gave {n} rates, one per {one}: the slope of a straight line through its readings.', { r: q.readings, n: q.units, one: s.one }),
          q.dropped ? trn(q.dropped, '{n} {one} left out: fewer than 2 distinct times.', '{n} {many} left out: fewer than 2 distinct times.', { n: q.dropped, one: s.one, many: s.many }) : '',
          q.log ? tr('The slopes are of log values: a rate b is a change of 100(e^b − 1)% per {t}.', { t: q.time }) : ''].filter(Boolean).join(' ') }); })() : null,
      /* a log rate: each difference of log slopes as a relative percentage change per time unit, with its 95% CI (science review, 6 Dec 2026) */
      D.rate && D.rate.log && root.TallySeveral ? (() => { const items = ratePairs(pr); return items.length ? el('p', { class: 'noteline', 'data-ratepct': '1', text: items.map(e => root.TallySeveral.rateWords(e, D.rate.time, tr)).join('; ') + '.' }) : null; })() : null,
      /* the units left out because a value is missing, counted (a unit with a missing value is left out of the test that cannot use it, never refused) */
      R.handover && R.handover.unit && R.handover.unit.leftMissing > 0 ? (() => { const s = PL().subj(p.plan.answers), n = R.handover.unit.leftMissing, one = D.holder ? D.holder.toLowerCase() : s.one, many = D.holder ? D.holder.toLowerCase() : s.many;
        const tx = Array.isArray(R.handover.unit.leftMissingText) ? R.handover.unit.leftMissingText : [], empty = n - tx.reduce((a, x) => a + x.count, 0);
        const parts = [empty > 0 ? tr('{n} empty', { n: empty }) : '', ...tx.map(x => tr("{n} '{text}'", { n: x.count, text: String(x.text).slice(0, 20) }))].filter(Boolean).join(', ');
        return el('p', { class: 'noteline', 'data-missing': String(n), text: trn(n, '{n} {units} left out: a value is missing', '{n} {units} left out: a value is missing', { units: n === 1 ? one : many }) + (tx.length ? ' (' + parts + ')' : '') }); })() : null,
      (() => { const w = root.TallyPlannedN ? root.TallyPlannedN.line(p, R, D, tr, PL().subj) : ''; return w ? el('p', { class: 'noteline', 'data-planned-n': '1', text: w }) : null; })(),
      again ? el('p', { class: 'noteline', 'data-runs': String(all.length), text: again }) : null,
      /* a test picked from the list that is not Tally's choice: what Tally would have chosen and why; the user can remove it (the report then leaves it out) */
      (() => { const tc = R.tallysChoice, TL = root.TallyTestList; if (R.noteOff || !tc || !tc.id || !TL || !TL.weakerNote || listOnly(R.primary.test)) return null;
        const sj = PL().subj(p.plan.answers), w = TL.weakerNote(tc.id, tc.name, { many: sj.many, one: sj.one, k: R.data && R.data.order ? R.data.order.length : undefined }, tr);
        return w ? el('p', { class: 'noteline weakernote', 'data-weaker': '1' }, el('span', { text: w }), ' ',
          el('button', { type: 'button', class: 'lnk', 'data-weaker-remove': '1', text: tr('Remove this note'), onclick: () => { R.noteOff = true; ctx.save(); render(host, ctx); } })) : null; })(),
      el('div', { class: 'rcols' },
        el('div', { class: 'rtext' }, el('p', {}, wordsOf(V), infoBtn(R.primary.test, pMeaningText(R, D, pr))), V.table,
          el('button', { type: 'button', class: 'lnk', text: tr('Run again'), onclick: () => { const q = ctx.project; q.runs = keepRuns(runs(q)); q.result = null; state.step = 'pick'; ctx.save(); render(host, ctx); } })),
        lay ? el('button', { type: 'button', class: 'figbtn', 'aria-haspopup': 'dialog', 'aria-label': tr('Other layouts'), onclick: lay.open }, lay.node || V.figure) : V.figure),
      severalBlock(R),
      details));
  }

  /* several results (several.js): each result by its own test and the rule across them, one table (job dead-paths, 6 Dec 2026) */
  function severalBlock(R) {
    if (!R.several || !root.TallySeveral || !Array.isArray(R.several.items)) return null;
    const RF = fams(), w = root.TallySeveral.words(R.several, tr, p => (RF && RF.P ? RF.P.cell(p) : String(p)));
    return el('div', { class: 'several', 'data-several': String(R.several.items.length) },
      el('h3', { text: tr('Several results') }),
      el('table', { class: 'rtab' }, el('thead', {}, el('tr', {}, w.columns.map(t => el('th', { text: t })))), el('tbody', {}, w.rows.map(r => el('tr', {}, r.map(v => el('td', { text: v })))))),
      ...w.lines.map(t => el('p', { class: 'noteline', text: t })));
  }
  /* the helpers a family file draws with (families/registry.js): text reaches the page only through el's text */
  /* The Result figure's layouts (figure-layouts.js, design FL-1): where the data's columns allow more than the test's own grouping, the figure
     is a button that opens the layouts as thumbnails; the one chosen is saved with the project (p.figures.layout) and drawn here, in the
     report and in the Word file. null: nothing else is offered, the family's own figure stays as it was. */
  function layoutChoice(p, R, host, ctx) {
    const FL = root.TallyFigureLayouts, F = root.TallyFigures, T = root.TallyApp && root.TallyApp.table && root.TallyApp.table();
    if (!FL || !F || !F.make || !T || !T.meta || !isKind(R.primary.test, 'groups') || !root.TallyHandover || !root.TallySheet) return null;
    let all;
    try {
      if (!F.make.preset && root.TALLY_FIGURE_PRESET) F.make.preset = root.TALLY_FIGURE_PRESET;
      const res = FL.resolve({ t: T, X: root.TallySheet, H: root.TallyHandover, labels: root.TallyHandover.forSheet(T.meta), order: R.data.order, named: p.plan.answers.measure });
      all = FL.layouts(res, R.data.groups);
    } catch (e) { return null; }
    if (all.length < 2) return null;
    const cur = FL.pick(all, p.figures && p.figures.layout), D = R.data, s = PL().subj(p.plan.answers);
    const yTitle = `${D.measure}${D.unitShort ? ` (${D.unitShort})` : ''}`;
    const one = PL().unitIsHolder(p.plan.answers) ? tr('cage') : s.one, many = PL().unitIsHolder(p.plan.answers) ? tr('cages') : s.many;
    const draw = l => FL.draw(l, F, yTitle);
    const close = () => { const x = host.querySelector('.flpop'); if (x) x.remove(); if (root.document) root.document.removeEventListener('keydown', esc); };
    const esc = e => { if (e.key === 'Escape') close(); };
    const choose = l => { p.figures = Object.assign({}, p.figures, { layout: l.id }); close(); ctx.save(); resultPage(host, ctx); };
    const open = () => {
      close();
      const card = l => { const r = draw(l); return el('button', { type: 'button', class: 'flc' + (l === cur ? ' on' : ''), 'data-layout': l.id, 'aria-pressed': l === cur ? 'true' : 'false', onclick: () => choose(l) },
        r.ok ? el('span', { class: 'svgbox', svg: r.svg }) : el('span', { class: 'qerr', text: root.TallyResultFamilies.figureWords(r.reason, tr) }), el('span', { class: 'fll', text: l.label })); };
      host.appendChild(el('div', { class: 'flpop', onclick: e => { if (e.target === e.currentTarget) close(); } },
        el('div', { class: 'flbox', role: 'dialog', 'aria-modal': 'true', 'aria-label': tr('Other layouts') },
          el('div', { class: 'flhd' }, el('h2', { text: tr('Other layouts') }), el('button', { type: 'button', class: 'flx', 'aria-label': tr('Close'), onclick: close }, ic('close'))),
          el('div', { class: 'flrow' }, all.map(card)))));
      if (root.document) root.document.addEventListener('keydown', esc);
    };
    const r = draw(cur);
    const fig = cur.id === 'group' ? null : el('figure', { class: 'rfig' }, r.ok ? el('div', { class: 'svgbox', svg: r.svg }) : el('p', { class: 'qerr', text: root.TallyResultFamilies.figureWords(r.reason, tr) }),
      el('figcaption', {}, el('b', { text: tr('Figure 1.') + ' ' }), FL.caption(cur, yTitle, one, many)));
    return { __layoutButton: true, node: fig, open };
  }
  /* a family that draws its figure in more than one way (families/factors.js looks: the levels side by side, one graph per level, means
     joined by lines; job figure-words, 6 Dec 2026, Daniel: "all three will be available for the user to chose ... your explanations are also
     required"): the figure is a button that opens the ways as thumbnails, each with its name and its plain reason; the one chosen is kept
     with the project (p.figures.twoLayout) and drawn here and in the report */
  function looksChoice(p, R, host, ctx) {
    const fam = fams() && fams().of(R.primary.test);
    if (!fam || typeof fam.looks !== 'function' || !R.primary.result || !R.primary.result.ok) return null;
    let L; try { L = fam.looks(p, kit()); } catch (e) { return null; }
    if (!L || !Array.isArray(L.list) || L.list.length < 2) return null;
    const close = () => { const x = host.querySelector('.flpop'); if (x) x.remove(); if (root.document) root.document.removeEventListener('keydown', esc); };
    const esc = e => { if (e.key === 'Escape') close(); };
    const choose = l => { p.figures = Object.assign({}, p.figures, { twoLayout: l.id }); close(); ctx.save(); resultPage(host, ctx); };
    const open = () => {
      close();
      const card = l => el('button', { type: 'button', class: 'flc' + (l.id === L.current ? ' on' : ''), 'data-layout': l.id, 'aria-pressed': l.id === L.current ? 'true' : 'false', onclick: () => choose(l) },
        l.svg ? el('span', { class: 'svgbox', svg: l.svg }) : null, el('span', { class: 'fll', text: l.label }), el('span', { class: 'flwhy', text: l.reason }));
      host.appendChild(el('div', { class: 'flpop', onclick: e => { if (e.target === e.currentTarget) close(); } },
        el('div', { class: 'flbox', role: 'dialog', 'aria-modal': 'true', 'aria-label': tr('Other layouts') },
          el('div', { class: 'flhd' }, el('h2', { text: tr('Other layouts') }), el('button', { type: 'button', class: 'flx', 'aria-label': tr('Close'), onclick: close }, ic('close'))),
          el('div', { class: 'flrow' }, L.list.map(card)))));
      if (root.document) root.document.addEventListener('keydown', esc);
    };
    return { __layoutButton: true, node: null, open };
  }
  const kv = rows => el('dl', { class: 'srec kv' }, rows.filter(Boolean).map(([k, v]) => [el('dt', { text: k }), el('dd', { text: v })]).flat());
  /* the small link under a Result figure: opens the Figures page (side menu "Figures"), which draws the project's own sheet */
  const editLink = () => el('button', { type: 'button', class: 'lnk figedit', text: tr('Edit figure'), onclick: () => { if (root.TallyShell && root.TallyShell.go) root.TallyShell.go('figures'); } });
  const kit = () => ({ el, tr, trn, ic, PL, f, pTxt, list, cap, kv, name: NAME, root, editLink });

  function detailsGrid(p) {
    const R = p.result, D = R.data, a = p.plan.answers, s = PL().subj(a), G = fams().of(R.primary.test).details(p, kit());
    const analysed = D.groups.reduce((t, g) => t + g.values.length, 0);
    const names = l => l.map(([id, why]) => why ? `${id}, ${why}` : id).join('; ');
    const col1 = el('div', {},
      el('h3', { text: tr('Your data') }),
      kv([[typeof G.enteredLabel === 'string' ? G.enteredLabel : tr('Entered'), typeof G.entered === 'string' ? G.entered : trn(D.entered, '1 {one}', '{n} {many}', { one: s.one, many: s.many })],   /* a family with no values (summary numbers) words what was entered itself */
        [tr('Left out'), D.out.length ? `${D.out.length} (${names(D.out)}), ${tr('this value only')}` : tr('None')],
        G.died === false ? null : [tr('Died'), D.died.length ? `${D.died.length} (${names(D.died)}), ${tr('no value from then on')}` : tr('None')],
        [tr('Analysed'), typeof G.analysed === 'string' ? G.analysed : trn(analysed, '1 value', '{n} values')],   /* a family counting pairs, not values, words it itself (details: { analysed }) */
        [tr('Unit'), typeof G.unit === 'string' ? G.unit : D.holder || (PL().unitIsHolder(a) ? tr('Cage') : cap(s.one))],   /* a family whose unit is not the subject words it (families/doe.js: the run) */
        /* a share of yes per holder (hand-over note values_are_holder_shares; job share-figure-build): what one value is, and the conditions it met */
        shareNote(R) ? (() => { const u = fams().unitWords(p, tr, s); return [tr('Value'), tr('One per {one}: its {y}, in %. Each {one} held at least 2, the largest no more than twice the smallest, and no share was 0% or 100%.', { one: u.one, y: lowName(u.yTitle) })]; })() : null]),
      ...G.data);
    const col2 = el('div', {}, ...G.test);
    const S = p.plan.sealed, rec = S && S.record && S.record.plan ? S.record.plan : null;
    const col3 = el('div', {},
      el('h3', { text: tr('Plan') }),
      kv([S ? [tr('Status'), S.record && S.record.dataEntered ? root.TallyPlanSeal.writtenOn(S.at) : tr('Sealed before data')] : null,   /* no stamped plan: no row (Daniel, ROAD D8) */
        rec ? [tr('Measure'), rec['Primary measure'] || ''] : null,
        rec ? [tr('Alpha'), rec['Significance level'] || ''] : null,
        rec ? [tr('Smallest difference'), rec['Smallest difference that matters'] || ''] : null,
        S ? [tr('Plan fingerprint'), shortFp(S.sha256)] : null,
        R.dataSha ? [tr('Data fingerprint'), shortFp(R.dataSha)] : null]));
    return el('div', { class: 'dgrid' }, col1, col2, col3);
  }
  const shareNote = R => !!(R && R.handover && Array.isArray(R.handover.notes) && R.handover.notes.some(x => x && x.code === 'values_are_holder_shares'));
  const shortFp = h => String(h || '').slice(0, 12).toUpperCase().replace(/(.{4})(?=.)/g, '$1 ');

  /* The live pane beside the datasheet (quick.js; Daniel, 8 Dec 2026: "click the button, paste the groups, compare two groups"): a test picked
     from the bar above the sheet is run at once by the same path as Run test above (gather, fit, run), so every number is the engine's, and
     its result is drawn small with the Result page's own words, table and figure (the family's view). Nothing is computed here. */
  async function quick(p, id) {
    const d = gather(p, id);
    if (d.reason) return { ok: false, reason: d.reason };
    /* a factor wholly tied to the groups (a start batch holding one group only): no test, the reason and how to set it up next time */
    { const tie = tiedOf(p, d, null); if (tie) return { ok: false, reason: [tie.why, tie.fix].filter(Boolean).join(' ') }; }
    if (root.TallyTestList && fams() && fams().of(id)) { const x = fit(p, id, d); if (!x.can) return { ok: false, reason: x.reason }; }
    try { await run(p, d, analysisOf(p, d, id), ''); }
    catch (x) { return { ok: false, reason: x && x.said ? x.message : tr('Could not run the test: {m}', { m: x && x.message || x }) }; }
    return { ok: true };
  }
  /* -> { id, name, info, words, meaning, table, figure, notes, weaker } for the result kept with the project, { reason } when the engine
     refused, null when there is none */
  function brief(p0) {
    if (!p0 || !p0.result || !p0.result.ok) return null;
    const p = shown(p0), R = p.result, D = R.data, pr = R.primary.result;
    if (!pr || !pr.ok) return { reason: root.TallyEngineAdapter.reasonSentence((pr && pr.reason) || R.primary.reason || '', tr, PL().subj((p.plan && p.plan.answers) || {})) };
    const F = fams() && fams().of(R.primary.test); if (!F) return { reason: tr('Tally has no result page for this test ({test}).', { test: String(R.primary.test).slice(0, 40) }) };
    const V = F.view(p, kit());
    const words = el('p', { class: 'qwords' }, wordsOf(V));
    const AD = root.TallyEngineAdapter, H = R.handover || {};
    const notes = [...new Set(Array.isArray(H.warnings) ? H.warnings : [])].filter(c => Object.prototype.hasOwnProperty.call(AD.warningWords, c)).map(c => tr(AD.warningWords[c], PL().subj((p.plan && p.plan.answers) || {})))
      .concat([...new Set(Array.isArray(H.notes) ? H.notes.map(x => x && x.code) : [])].filter(c => c !== 'values_are_holder_shares' && Object.prototype.hasOwnProperty.call(AD.noteWords || {}, c)).map(c => tr(AD.noteWords[c])));
    const tc = R.tallysChoice, TL = root.TallyTestList, sj = PL().subj(p.plan.answers);
    const weaker = !R.noteOff && tc && tc.id && TL && TL.weakerNote && !listOnly(R.primary.test) ? TL.weakerNote(tc.id, tc.name, { many: sj.many, one: sj.one, k: D && D.order ? D.order.length : undefined }, tr) : '';
    return { id: R.primary.test, name: tr(NAME(R.primary.test) || R.primary.test), info: infoBtn(R.primary.test, pMeaningText(R, D, pr)), words, effect: effectLine(pr, D), stat: statLine(pr), meaning: null, table: V.table, figure: V.figure, notes, weaker: weaker || '' };
  }
  /* the test statistic, its degrees of freedom and the exact P, as the engine gives them (SAMPL: "t = 8.21, df = 8.60, P = 0.000024"); '' when the
     record has none. Only formatting: the P is the engine's own shown text. */
  /* the difference of two means with its 95% CI, labelled, as the engine gives it (SAMPL; UI review, 8 Dec 2026); '' for any other effect */
  function effectLine(pr, D) {
    const e = pr && pr.effect, g = pr && pr.groups;
    if (!e || e.kind !== 'difference' || !Array.isArray(e.ci) || !Array.isArray(e.of) || e.of.length !== 2 || !Array.isArray(g) || !g[e.of[0]] || !g[e.of[1]]) return '';
    if (![e.estimate, ...e.ci].every(v => typeof v === 'number' && Number.isFinite(v))) return '';
    const d = D && Number.isInteger(D.decimals) ? D.decimals : 2, lv = Math.round((e.level || 0.95) * 100);
    return tr('{a} minus {b}: {d} ({lv}% CI {lo} to {hi})', { a: String(g[e.of[0]].name), b: String(g[e.of[1]].name), d: f(e.estimate, d), lv, lo: f(e.ci[0], d), hi: f(e.ci[1], d) });
  }
  function statLine(pr) {
    const T = pr && pr.test; if (!T || typeof T.p !== 'number' || !Number.isFinite(T.p)) return '';
    const SYM = { t: 't', F: 'F', f: 'F', chi2: 'χ²', chisq: 'χ²', X2: 'χ²', chi_squared: 'χ²', lr_chi2: 'χ²', LR: 'χ²', z: 'z', U: 'U', W: 'W', H: 'H', V: 'V', Q: 'Q', S: 'S' };   /* a name not listed (changed pairs, k) is left out: the P stands alone, as for Fisher's test (science review) */
    const df = v => (Number.isInteger(v) ? String(v) : f(v, 2)), parts = [];
    if (typeof T.statistic === 'string' && SYM[T.statistic] && typeof T.value === 'number' && Number.isFinite(T.value)) parts.push(`${SYM[T.statistic]} = ${Number.isInteger(T.value) ? String(T.value) : f(T.value, 2)}`);
    if (Array.isArray(T.df) && T.df.every(x => typeof x === 'number' && Number.isFinite(x))) parts.push(`df = ${T.df.map(df).join(', ')}`);
    else if (typeof T.df === 'number' && Number.isFinite(T.df)) parts.push(`df = ${df(T.df)}`);
    /* the P as on every main line of the Result page (registry P.eq; docs/DECISIONS.md 7 Dec 2026): "P < 0.001" below 0.001, else 2 significant
       figures; the engine's exact digits stay in All the details */
    const RF = fams(); parts.push(RF && RF.P && RF.P.eq ? RF.P.eq(T.p, T.shown, T.belowFloor) : `P = ${f(T.p, 4)}`);
    return parts.join(', ');
  }
  root.TallyResult = { dataRecord, sealWait, render: enter, gather, explain, runs, openList, choiceFor, picksOf, shown, quick, brief, name: id => NAME(id), kind: id => { const R = fams(), T = R && R.test(id); return T ? T.input.kind : null; } };
})(typeof globalThis !== 'undefined' ? globalThis : this);
